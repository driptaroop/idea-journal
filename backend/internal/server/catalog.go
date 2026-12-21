package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func loadShared(tx *sql.Tx, kind string, id uuid.UUID, out any) error {
	var document string
	if err := tx.QueryRow("SELECT document FROM catalog WHERE kind=? AND id=?", kind, id).Scan(&document); err != nil {
		return err
	}
	return json.Unmarshal([]byte(document), out)
}

func (s *server) listShared(w http.ResponseWriter, r *http.Request, kind, q string, p, n *int) {
	page, size, ok := pageBounds(w, p, n)
	if !ok {
		return
	}
	items := []json.RawMessage{}
	rows, err := s.db.QueryContext(r.Context(), "SELECT document FROM catalog WHERE kind=? ORDER BY document->>'name' COLLATE NOCASE,id", kind)
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var data string
		if err = rows.Scan(&data); err != nil {
			reply(w, 0, nil, err)
			return
		}
		if q != "" {
			var record struct{ Name string }
			if err = json.Unmarshal([]byte(data), &record); err != nil {
				reply(w, 0, nil, err)
				return
			}
			if !strings.Contains(fold(record.Name), fold(q)) {
				continue
			}
		}
		items = append(items, json.RawMessage(data))
	}
	reply(w, 200, paginate(items, page, size), rows.Err())
}

func (s *server) getShared(w http.ResponseWriter, r *http.Request, kind string, id uuid.UUID) {
	var doc string
	err := s.db.QueryRowContext(r.Context(), "SELECT document FROM catalog WHERE kind=? AND id=?", kind, id).Scan(&doc)
	reply(w, 200, json.RawMessage(doc), err)
}

func (s *server) newShared(w http.ResponseWriter, r *http.Request, key uuid.UUID, kind, schema string) {
	var input map[string]any
	raw, ok := read(w, r, schema, &input)
	if !ok {
		return
	}
	s.create(w, r, key, 201, raw, func(tx *sql.Tx) (any, error) {
		id := uuid.New()
		input["id"] = id
		input["revision"] = 1
		data, err := json.Marshal(input)
		if err != nil {
			return nil, err
		}
		_, err = tx.Exec("INSERT INTO catalog VALUES(?,?,?)", kind, id, string(data))
		if err != nil {
			return nil, err
		}
		return input, change(r, "created", kind, id, keys(raw)...).global(tx, s.now())
	})
}

// Alternatives are projected into each Idea for reads and full-text search.
// Refresh all linked projections in one transaction, retaining the local notes.
func (s *server) references(tx *sql.Tx, kind string, id uuid.UUID, replacement *api.Alternative, info changeInfo) error {
	if kind == "view" {
		return nil
	}
	query := "SELECT DISTINCT ideas.id FROM ideas,json_each(document,'$.competition') AS e WHERE e.value->'alternative'->>'id'=?"
	if kind == "template" {
		query = "SELECT DISTINCT ideas.id FROM ideas,json_each(document,'$.sections') AS e WHERE e.value->>'templateId'=?"
	}
	rows, err := tx.Query(query, id)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var key uuid.UUID
		if err = rows.Scan(&key); err != nil {
			return err
		}
		ids = append(ids, key)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if replacement == nil && len(ids) > 0 {
		return problem(409, "This record is still in use. Remove its references first.")
	}
	for _, key := range ids {
		i, err := loadIdea(tx, key)
		if err != nil {
			return err
		}
		for j := range i.Competition {
			if i.Competition[j].Alternative.Id == id {
				i.Competition[j].Alternative = *replacement
			}
		}
		if err = save(tx, &i, s.now(), "research", nil, info); err != nil {
			return err
		}
	}
	return nil
}

func (s *server) editShared(w http.ResponseWriter, r *http.Request, id uuid.UUID, kind, schema, rev string) {
	var fields patch
	if _, ok := read(w, r, schema, &fields); !ok {
		return
	}
	var result json.RawMessage
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var doc patch
		if err := loadShared(tx, kind, id, &doc); err != nil {
			return err
		}
		var revision int
		if err := json.Unmarshal(doc["revision"], &revision); err != nil {
			return err
		}
		if err := match(rev, revision); err != nil {
			return err
		}
		before, err := json.Marshal(doc)
		if err != nil {
			return err
		}
		for k, v := range fields {
			if string(v) == "null" {
				delete(doc, k)
			} else {
				doc[k] = v
			}
		}
		doc["revision"], _ = json.Marshal(revision + 1)
		data, err := json.Marshal(doc)
		if err != nil {
			return err
		}
		result = data
		if _, err = tx.Exec("UPDATE catalog SET document=? WHERE kind=? AND id=?", string(data), kind, id); err != nil {
			return err
		}
		info := change(r, "updated", kind, id, differences(json.RawMessage(before), doc)...)
		if err = info.global(tx, s.now()); err != nil {
			return err
		}
		if kind == "alternative" {
			var alt api.Alternative
			if err = json.Unmarshal(data, &alt); err != nil {
				return err
			}
			return s.references(tx, kind, id, &alt, info)
		}
		return nil
	})
	reply(w, 200, result, err)
}

func (s *server) deleteShared(w http.ResponseWriter, r *http.Request, id uuid.UUID, kind, rev, confirm string) {
	if confirm != "permanent" {
		fail(w, 422, "Confirm permanent deletion.")
		return
	}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var record struct{ Revision int }
		if err := loadShared(tx, kind, id, &record); err != nil {
			return err
		}
		if err := match(rev, record.Revision); err != nil {
			return err
		}
		info := change(r, "removed", kind, id)
		if err := s.references(tx, kind, id, nil, info); err != nil {
			return err
		}
		if _, err := tx.Exec("DELETE FROM catalog WHERE kind=? AND id=?", kind, id); err != nil {
			return err
		}
		return info.global(tx, s.now())
	})
	reply(w, 204, nil, err)
}

func apply(tx *sql.Tx, section *api.Section, id uuid.UUID, revision *int) error {
	var template api.SectionTemplate
	if err := loadShared(tx, "template", id, &template); err != nil {
		return err
	}
	if section.Topic != template.Topic || revision != nil && template.Revision != *revision {
		return problem(409, "Choose a template with the same topic and current revision.")
	}
	if section.TemplateId != nil && *section.TemplateId == id && section.TemplateRevision != nil && *section.TemplateRevision == template.Revision {
		return nil
	}
	section.TemplateId = &id
	section.TemplateRevision = &template.Revision
	if template.Content != nil && *template.Content != "" {
		text := value(section.Content, "")
		if text != "" {
			text += "\n\n"
		}
		text += *template.Content
		section.Content = &text
	}
	return nil
}

func (s *server) ApplyTemplate(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID, p api.ApplyTemplateParams) {
	var input api.ApplyTemplate
	raw, ok := read(w, r, "ApplyTemplate", &input)
	if !ok {
		return
	}
	s.create(w, r, p.IdempotencyKey, 200, raw, func(tx *sql.Tx) (any, error) {
		return sections.change(r, tx, idea, id, p.IfMatch, s.now(), "research", func(_ *api.Idea, section *api.Section) error {
			return apply(tx, section, input.TemplateId, &input.TemplateRevision)
		})
	})
}

func (s *server) ListAlternatives(w http.ResponseWriter, r *http.Request, p api.ListAlternativesParams) {
	s.listShared(w, r, "alternative", value(p.Q, ""), p.Page, p.Size)
}

func (s *server) GetAlternative(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	s.getShared(w, r, "alternative", id)
}

func (s *server) CreateAlternative(w http.ResponseWriter, r *http.Request, p api.CreateAlternativeParams) {
	s.newShared(w, r, p.IdempotencyKey, "alternative", "NewAlternative")
}

func (s *server) UpdateAlternative(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.UpdateAlternativeParams) {
	s.editShared(w, r, id, "alternative", "EditAlternative", p.IfMatch)
}

func (s *server) DeleteAlternative(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.DeleteAlternativeParams) {
	s.deleteShared(w, r, id, "alternative", p.IfMatch, string(p.Confirm))
}

func (s *server) ListTemplates(w http.ResponseWriter, r *http.Request, p api.ListTemplatesParams) {
	s.listShared(w, r, "template", "", p.Page, p.Size)
}

func (s *server) GetTemplate(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	s.getShared(w, r, "template", id)
}

func (s *server) CreateTemplate(w http.ResponseWriter, r *http.Request, p api.CreateTemplateParams) {
	s.newShared(w, r, p.IdempotencyKey, "template", "NewTemplate")
}

func (s *server) UpdateTemplate(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.UpdateTemplateParams) {
	s.editShared(w, r, id, "template", "EditTemplate", p.IfMatch)
}

func (s *server) DeleteTemplate(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.DeleteTemplateParams) {
	s.deleteShared(w, r, id, "template", p.IfMatch, string(p.Confirm))
}
