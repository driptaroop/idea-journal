package server

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

type remap map[uuid.UUID]uuid.UUID

func (m remap) get(id uuid.UUID) uuid.UUID {
	if v, ok := m[id]; ok {
		return v
	}
	return id
}
func (m remap) ref(id *uuid.UUID) {
	if id != nil {
		*id = m.get(*id)
	}
}
func (m remap) list(ids []uuid.UUID) {
	for j := range ids {
		m.ref(&ids[j])
	}
}

type importing struct {
	incoming
	ids               remap
	actions           map[uuid.UUID]string
	written, obsolete []uuid.UUID
}

func (s *server) CommitImport(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.CommitImportParams) {
	var options api.ImportOptions
	raw, ok := read(w, r, "ImportOptions", &options)
	if !ok {
		return
	}
	job := importing{ids: remap{}, actions: map[uuid.UUID]string{}}
	err := s.create(w, r, p.IdempotencyKey, 200, raw, func(tx *sql.Tx) (any, error) {
		var expiry int64
		var format string
		var hash, data []byte
		if err := tx.QueryRow("SELECT expires,format,snapshot,payload FROM import_previews WHERE id=? AND principal=?", id, principal(r)).Scan(&expiry, &format, &hash, &data); err != nil {
			return nil, err
		}
		if expiry <= s.now().Unix() {
			return nil, problem(409, "This preview expired. Preview the file again.")
		}
		local, err := snapshot(tx, nil)
		if err != nil {
			return nil, err
		}
		if !bytes.Equal(hash, fingerprint(local)) {
			return nil, problem(409, "The library changed. Preview the file again before importing.")
		}
		job.incoming, err = parseImport(format, data, id, time.Unix(expiry, 0).UTC().Add(-30*time.Minute), local)
		if err != nil {
			return nil, err
		}
		rows := job.plan(local)
		result, err := job.resolve(rows, options)
		if err != nil {
			return nil, err
		}
		if err = job.apply(s, tx, r, rows); err != nil {
			return nil, err
		}
		_, err = tx.Exec("DELETE FROM import_previews WHERE id=?", id)
		return result, err
	})
	cleanup := job.obsolete
	if err != nil {
		cleanup = job.written
	}
	for _, id := range cleanup {
		s.unlink(id)
	}
}

func (job *importing) resolve(rows []record, opts api.ImportOptions) (api.ImportResult, error) {
	var result api.ImportResult
	choices := map[string]string{}
	for _, v := range opts.Resolutions {
		if choices[v.Key] != "" {
			return result, problem(422, "Choose once per conflict.")
		}
		choices[v.Key] = string(v.Action)
	}
	for _, r := range rows {
		id := *r.Id
		switch r.Outcome {
		case "new":
			job.actions[id] = "new"
			result.Created++
		case "conflict":
			a := choices[r.Key]
			delete(choices, r.Key)
			switch a {
			case "copy":
				job.ids[id] = uuid.New()
				result.Created++
			case "skip":
				result.Skipped++
			case "update":
				result.Updated++
			default:
				return result, problem(409, "Resolve every conflict before importing.")
			}
			job.actions[id] = a
		default:
			result.Skipped++
		}
	}
	if len(choices) > 0 {
		return result, problem(422, "Unknown conflict. Preview the file again.")
	}
	return result, nil
}

func (job *importing) apply(s *server, tx *sql.Tx, r *http.Request, rows []record) error {
	now := s.now()
	ideas := map[uuid.UUID]*api.Idea{}
	originals := map[uuid.UUID]api.Idea{}
	var order []uuid.UUID
	for _, row := range rows {
		if row.Outcome != "new" && row.Outcome != "conflict" {
			continue
		}
		src := *row.Id
		act := job.actions[src]
		if act == "skip" {
			continue
		}
		if row.Resource != "idea" {
			if err := job.shared(s, tx, r, row, act); err != nil {
				return err
			}
			continue
		}
		var i, prev api.Idea
		if err := json.Unmarshal(row.doc, &i); err != nil {
			return err
		}
		if act == "update" {
			existing, err := loadIdea(tx, src)
			if err != nil {
				return err
			}
			prev = existing
			i.Revision = prev.Revision
			i.TrashedAt = prev.TrashedAt
		} else {
			i.Id = job.ids.get(src)
			if _, err := tx.Exec("INSERT INTO ideas SELECT ?,coalesce(max(position),0)+1,'{}' FROM ideas", i.Id); err != nil {
				return err
			}
		}
		if err := job.prepareIdea(s, tx, &i, &prev, act == "copy"); err != nil {
			return err
		}
		ideas[i.Id] = &i
		order = append(order, i.Id)
		originals[i.Id] = prev
	}
	// Keep both directions of imported links consistent. Never drop a local
	// relationship just because it was absent in a different installation.
	for _, id := range order {
		i := ideas[id]
		for _, e := range originals[id].Relationships {
			if v, _ := relationships.find(i, e.Id); v == nil {
				i.Relationships = append(i.Relationships, e)
			} else if *v != e {
				return problem(409, "Conflicting relationship. Import a copy.")
			}
		}
		for _, edge := range i.Relationships {
			other := edge.IdeaId
			if other == id {
				other = edge.TargetId
			}
			peer := ideas[other]
			if peer == nil {
				item, err := loadIdea(tx, other)
				if err != nil {
					return problem(409, "A related Idea is missing.")
				}
				peer = &item
			}
			if v, _ := relationships.find(peer, edge.Id); v != nil {
				if *v != edge {
					return problem(409, "Invalid relationship.")
				}
				continue
			}
			peer.Relationships = append(peer.Relationships, edge)
			if ideas[other] == nil {
				if err := save(tx, peer, now, "metadata", nil, change(r, "added", "relationship", edge.Id)); err != nil {
					return err
				}
			}
		}
	}
	if err := job.history(tx); err != nil {
		return err
	}
	for _, id := range order {
		i := ideas[id]
		prev := originals[id]
		i.Unseen = prev.Unseen
		if err := deriveResearch(i); err != nil {
			return err
		}
		if prev.Id == uuid.Nil && !job.basic {
			// Preserve the original work dates and event counts on transfer.
			i.LatestActivityId = uuid.New()
			if err := change(r, "imported", "idea", id, "title").record(tx, i.LatestActivityId, &id, now, "metadata", nil); err != nil {
				return err
			}
			if err := persistIdea(tx, i, now); err != nil {
				return err
			}
		} else {
			category := "edited"
			if prev.Id == uuid.Nil {
				category = "created"
				i.Revision = 0
			}
			if err := save(tx, i, now, category, nil, change(r, "imported", "idea", id, differences(prev, *i)...)); err != nil {
				return err
			}
		}
	}
	if len(order) > 0 {
		_, err := tx.Exec("UPDATE library SET revision=revision+1")
		return err
	}
	return nil
}

func (job *importing) shared(s *server, tx *sql.Tx, r *http.Request, row record, act string) error {
	id := job.ids.get(*row.Id)
	var m, old metadata
	json.Unmarshal(row.doc, &m)
	if act == "update" {
		json.Unmarshal(row.current, &old)
		m.Revision = old.Revision + 1
	}
	info := change(r, "imported", row.Resource, id, "name")
	if row.Resource == "tag" {
		var t api.Tag
		json.Unmarshal(row.doc, &t)
		if act == "copy" {
			t.Name = string([]rune(t.Name)[:min(226, len([]rune(t.Name)))]) + " · " + id.String()[:8]
		}
		_, err := tx.Exec("INSERT INTO tags(id,name,folded,color,revision) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,folded=excluded.folded,color=excluded.color,revision=excluded.revision", id, t.Name, fold(t.Name), t.Color, m.Revision)
		if err != nil {
			return problem(409, "A tag with this name exists.")
		}
		if act == "update" {
			if err = s.retag(tx, id, id, info); err != nil {
				return err
			}
		}
	} else {
		var fields map[string]any
		if err := json.Unmarshal(row.doc, &fields); err != nil {
			return err
		}
		fields["id"] = id
		fields["revision"] = m.Revision
		doc, err := json.Marshal(fields)
		if err != nil {
			return err
		}
		if row.Resource == "view" {
			var v api.SavedView
			if err = json.Unmarshal(doc, &v); err != nil {
				return err
			}
			job.ids.list(value(v.Filters.Tag, nil))
			job.ids.list(value(v.Filters.ExcludeTag, nil))
			doc, err = json.Marshal(v)
			if err != nil {
				return err
			}
		}
		if _, err = tx.Exec("INSERT INTO catalog VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET document=excluded.document", row.Resource, id, string(doc)); err != nil {
			return err
		}
		if row.Resource == "alternative" && act == "update" {
			var alt api.Alternative
			json.Unmarshal(doc, &alt)
			if err = s.references(tx, "alternative", id, &alt, info); err != nil {
				return err
			}
		}
	}
	return info.global(tx, s.now())
}

func (c collection[T]) remap(i, prev *api.Idea, ids remap, copying bool) {
	items := *c.rows(i)
	for j := range items {
		id, parent, revision := c.fields(&items[j])
		*parent = i.Id
		if copying {
			ids[*id] = uuid.New()
			ids.ref(id)
			*revision = 1
		} else if original, _ := c.find(prev, *id); original != nil {
			_, _, rev := c.fields(original)
			*revision = *rev + 1
		}
	}
}

func (job *importing) prepareIdea(s *server, tx *sql.Tx, i, prev *api.Idea, copying bool) error {
	ids := job.ids
	ids.list(i.TagIds)
	if copying {
		for j := range i.ResearchTasks {
			i.ResearchTasks[j].Id = uuid.New()
		}
	}
	sections.remap(i, prev, ids, copying)
	findings.remap(i, prev, ids, copying)
	observations.remap(i, prev, ids, copying)
	competition.remap(i, prev, ids, copying)
	for j := range i.Sections {
		ids.ref(i.Sections[j].TemplateId)
	}
	for j := range i.Findings {
		ids.ref(i.Findings[j].SectionId)
	}
	for j := range i.Competition {
		a := &i.Competition[j].Alternative
		altID := ids.get(a.Id)
		*a = api.Alternative{}
		if err := loadShared(tx, "alternative", altID, a); err != nil {
			return problem(409, "An Alternative is missing.")
		}
	}
	for j := range i.Relationships {
		edge := &i.Relationships[j]
		if ids.get(edge.IdeaId) != edge.IdeaId || ids.get(edge.TargetId) != edge.TargetId {
			if ids[edge.Id] == uuid.Nil {
				ids[edge.Id] = uuid.New()
			}
			ids.ref(&edge.Id)
			ids.ref(&edge.IdeaId)
			ids.ref(&edge.TargetId)
		}
	}
	for j := range i.Attachments {
		a := &i.Attachments[j]
		src := a.Id
		ids.ref(a.FindingId)
		a.IdeaId = i.Id
		prior, _ := attachments.find(prev, src)
		if prior != nil {
			a.Revision = prior.Revision + 1
		}
		if copying {
			ids[src] = uuid.New()
			a.Id = ids[src]
			a.Revision = 1
		}
		if a.Filename == nil {
			continue
		}
		data, ok := job.files[src]
		if !ok || prior != nil && prior.Filename != nil {
			existing, err := os.ReadFile(filepath.Join(s.files, src.String()))
			if err != nil {
				return problem(409, "A required attachment is missing.")
			}
			if !copying && (!ok || bytes.Equal(existing, data)) {
				continue
			}
			if !ok {
				data = existing
			}
			if !copying {
				ids[src] = uuid.New()
				a.Id = ids[src]
			}
		}
		file, err := os.OpenFile(filepath.Join(s.files, a.Id.String()), os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if err != nil {
			return problem(409, "Cannot create the imported attachment. Check storage or duplicate IDs.")
		}
		job.written = append(job.written, a.Id)
		_, err = file.Write(data)
		if e := file.Close(); err == nil {
			err = e
		}
		if err != nil {
			return err
		}
	}
	for _, a := range prev.Attachments {
		if a.Filename != nil {
			if next, _ := attachments.find(i, a.Id); next == nil || next.Filename == nil {
				job.obsolete = append(job.obsolete, a.Id)
			}
		}
	}
	if cover, err := i.CoverAttachmentId.Get(); err == nil {
		i.CoverAttachmentId.Set(ids.get(cover))
	}
	return nil
}

func (job *importing) history(tx *sql.Tx) error {
	for _, h := range job.History {
		e := h.Activity
		if e.IdeaId == nil {
			switch job.actions[e.ResourceId] {
			case "new", "update":
			case "copy":
				e.Id = uuid.New()
			default:
				continue
			}
		}
		if e.IdeaId != nil {
			action := job.actions[*e.IdeaId]
			if action == "" || action == "skip" {
				continue
			}
			if action == "copy" {
				e.Id = uuid.New()
				if h.Decision != nil {
					job.ids[h.Decision.Id] = uuid.New()
				}
			}
			job.ids.ref(e.IdeaId)
		}
		var exists bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM events WHERE id=?)", e.Id).Scan(&exists); err != nil {
			return err
		}
		if exists {
			continue
		}
		var note any
		if d := h.Decision; d != nil {
			job.ids.ref(&d.IdeaId)
			job.ids.ref(&d.Id)
			data, err := json.Marshal(d)
			if err != nil {
				return err
			}
			note = string(data)
		}
		info := changeInfo{e.Actor, e.Action, e.Resource, job.ids.get(e.ResourceId), e.ChangedFields}
		if err := info.record(tx, e.Id, e.IdeaId, e.OccurredAt, h.Category, note); err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE events SET unseen=0 WHERE id=?", e.Id); err != nil {
			return err
		}
		if e.Summary != nil && slices.Contains(e.ChangedFields, "researchTasks") {
			if _, err := tx.Exec("INSERT INTO task_history VALUES(?,?)", e.Id, *e.Summary); err != nil {
				return err
			}
		}
	}
	return nil
}
