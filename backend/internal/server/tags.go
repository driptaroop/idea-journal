package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"slices"
	"strings"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
	"golang.org/x/text/cases"
)

const tagQuery = "SELECT id,name,color,revision,(SELECT count(*) FROM idea_tags WHERE tag=tags.id) FROM tags"

func scanTag(row interface{ Scan(...any) error }) (api.Tag, error) {
	var tag api.Tag
	err := row.Scan(&tag.Id, &tag.Name, &tag.Color, &tag.Revision, &tag.UsageCount)
	return tag, err
}

func fold(name string) string { return cases.Fold().String(strings.TrimSpace(name)) }

func (s *server) ListTags(w http.ResponseWriter, r *http.Request, p api.ListTagsParams) {
	page, size, ok := pageBounds(w, p.Page, p.Size)
	if !ok {
		return
	}
	q := fold(value(p.Q, ""))
	out := api.TagPage{Items: []api.Tag{}, Page: page, Size: size}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		const where = " WHERE instr(folded,?)>0"
		if err := tx.QueryRow("SELECT count(*) FROM tags"+where, q).Scan(&out.Total); err != nil {
			return err
		}
		rows, err := tx.Query(tagQuery+where+" ORDER BY folded=? DESC,instr(folded,?)=1 DESC,folded LIMIT ? OFFSET ?", q, q, q, size, (page-1)*size)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			tag, err := scanTag(rows)
			if err != nil {
				return err
			}
			out.Items = append(out.Items, tag)
		}
		return rows.Err()
	})
	reply(w, 200, out, err)
}

func (s *server) GetTag(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	tag, err := scanTag(s.db.QueryRowContext(r.Context(), tagQuery+" WHERE id=?", id))
	reply(w, 200, tag, err)
}

func (s *server) CreateTag(w http.ResponseWriter, r *http.Request, p api.CreateTagParams) {
	var input api.NewTag
	raw, ok := read(w, r, "NewTag", &input)
	if !ok {
		return
	}
	s.create(w, r, p.IdempotencyKey, 201, raw, func(tx *sql.Tx) (any, error) {
		name := strings.TrimSpace(input.Name)
		res, err := tx.Exec("INSERT INTO tags(id,name,folded,color) VALUES(?,?,?,?) ON CONFLICT(folded) DO NOTHING", uuid.New(), name, fold(name), input.Color)
		if err != nil {
			return nil, err
		}
		tag, err := scanTag(tx.QueryRow(tagQuery+" WHERE folded=?", fold(name)))
		if n, _ := res.RowsAffected(); n > 0 && err == nil {
			err = change(r, "created", "tag", tag.Id, keys(raw)...).global(tx, s.now())
		}
		return tag, err
	})
}

func tagWithRevision(tx *sql.Tx, id uuid.UUID, rev string) (api.Tag, error) {
	tag, err := scanTag(tx.QueryRow(tagQuery+" WHERE id=?", id))
	if err != nil {
		return tag, err
	}
	return tag, match(rev, tag.Revision)
}

func (s *server) UpdateTag(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.UpdateTagParams) {
	var input api.EditTag
	if _, ok := read(w, r, "EditTag", &input); !ok {
		return
	}
	var tag api.Tag
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var err error
		tag, err = tagWithRevision(tx, id, p.IfMatch)
		if err != nil {
			return err
		}
		before := tag
		tag.Name = strings.TrimSpace(value(input.Name, tag.Name))
		if input.Color.IsSpecified() {
			tag.Color = nil
			if !input.Color.IsNull() {
				color := input.Color.MustGet()
				tag.Color = &color
			}
		}
		tag.Revision++
		res, err := tx.Exec("UPDATE OR IGNORE tags SET name=?,folded=?,color=?,revision=? WHERE id=?", tag.Name, fold(tag.Name), tag.Color, tag.Revision, id)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return problem(409, "This tag already exists.")
		}
		return s.retag(tx, id, id, change(r, "updated", "tag", id, differences(before, tag)...))
	})
	reply(w, 200, tag, err)
}

func (s *server) retag(tx *sql.Tx, id, dest uuid.UUID, info changeInfo) error {
	rows, err := tx.Query("SELECT idea FROM idea_tags WHERE tag=?", id)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var key uuid.UUID
		if err := rows.Scan(&key); err != nil {
			return err
		}
		ids = append(ids, key)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for _, key := range ids {
		idea, err := loadIdea(tx, key)
		if err != nil {
			return err
		}
		if id != dest {
			idea.TagIds = slices.DeleteFunc(idea.TagIds, func(v uuid.UUID) bool { return v == id })
			if dest != uuid.Nil && !slices.Contains(idea.TagIds, dest) {
				idea.TagIds = append(idea.TagIds, dest)
			}
		}
		if err = save(tx, &idea, s.now(), "metadata", nil, info); err != nil {
			return err
		}
	}
	if id != dest {
		if err = retagViews(tx, id, dest); err != nil {
			return err
		}
		_, err = tx.Exec("DELETE FROM tags WHERE id=?", id)
	}
	if err != nil {
		return err
	}
	return info.global(tx, s.now())
}

func (s *server) DeleteTag(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.DeleteTagParams) {
	if p.Confirm != "permanent" {
		fail(w, 422, "Confirm permanent deletion.")
		return
	}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if _, err := tagWithRevision(tx, id, p.IfMatch); err != nil {
			return err
		}
		return s.retag(tx, id, uuid.Nil, change(r, "removed", "tag", id))
	})
	reply(w, 204, nil, err)
}

func (s *server) MergeTags(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.MergeTagsParams) {
	var input api.MergeTags
	raw, ok := read(w, r, "MergeTags", &input)
	if !ok {
		return
	}
	if p.Confirm != "permanent" || id == input.DestinationId {
		fail(w, 422, "Confirm a different destination tag.")
		return
	}
	s.create(w, r, p.IdempotencyKey, 200, raw, func(tx *sql.Tx) (any, error) {
		if _, err := tagWithRevision(tx, id, p.IfMatch); err != nil {
			return nil, err
		}
		if err := tx.QueryRow("UPDATE tags SET revision=revision+1 WHERE id=? AND revision=? RETURNING id", input.DestinationId, input.DestinationRevision).Scan(&input.DestinationId); err != nil {
			if err == sql.ErrNoRows {
				return nil, problem(412, "Check the destination revision.")
			}
			return nil, err
		}
		if err := s.retag(tx, id, input.DestinationId, change(r, "merged", "tag", id, "destinationId")); err != nil {
			return nil, err
		}
		return scanTag(tx.QueryRow(tagQuery+" WHERE id=?", input.DestinationId))
	})
}

// A saved filter follows merged tags. Remove a deleted ID from both lists
// so an invisible tag cannot keep a view permanently empty.
func retagViews(tx *sql.Tx, id, dest uuid.UUID) error {
	rows, err := tx.Query("SELECT document FROM catalog WHERE kind='view'")
	if err != nil {
		return err
	}
	defer rows.Close()
	var changed []api.SavedView
	for rows.Next() {
		var raw string
		if err = rows.Scan(&raw); err != nil {
			return err
		}
		var v api.SavedView
		if err = json.Unmarshal([]byte(raw), &v); err != nil {
			return err
		}
		dirty := false
		for _, field := range []**api.Ids{&v.Filters.Tag, &v.Filters.ExcludeTag} {
			if *field == nil || !slices.Contains(**field, id) {
				continue
			}
			dirty = true
			ids := slices.DeleteFunc(**field, func(x uuid.UUID) bool { return x == id })
			if dest != uuid.Nil && !slices.Contains(ids, dest) {
				ids = append(ids, dest)
			}
			if len(ids) == 0 {
				*field = nil
			} else {
				*field = &ids
			}
		}
		if dirty {
			v.Revision++
			changed = append(changed, v)
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for _, v := range changed {
		data, err := json.Marshal(v)
		if err != nil {
			return err
		}
		if _, err = tx.Exec("UPDATE catalog SET document=? WHERE kind='view' AND id=?", string(data), v.Id); err != nil {
			return err
		}
	}
	return nil
}
