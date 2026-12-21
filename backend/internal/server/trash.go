package server

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
	"github.com/oapi-codegen/nullable"
)

func trashed(i api.Idea) bool { return i.TrashedAt.IsSpecified() && !i.TrashedAt.IsNull() }

func moveTrash(tx *sql.Tx, r *http.Request, i *api.Idea, remove bool, now time.Time) error {
	if trashed(*i) == remove {
		return problem(409, "The Idea is already in that location.")
	}
	verb := "restored"
	i.TrashedAt = nil
	if remove {
		verb = "trashed"
		i.TrashedAt.Set(now)
	}
	if _, err := tx.Exec("UPDATE library SET revision=revision+1"); err != nil {
		return err
	}
	return save(tx, i, now, verb, nil, change(r, verb, "idea", i.Id, "trashedAt"))
}
func checkedIdea(tx *sql.Tx, id uuid.UUID, rev string) (api.Idea, error) {
	i, err := loadIdea(tx, id)
	if err == nil {
		err = match(rev, i.Revision)
	}
	return i, err
}
func (s *server) TrashIdea(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.TrashIdeaParams) {
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		i, err := checkedIdea(tx, id, p.IfMatch)
		if err != nil {
			return err
		}
		return moveTrash(tx, r, &i, true, s.now())
	})
	reply(w, 204, nil, err)
}
func (s *server) RestoreIdea(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.RestoreIdeaParams) {
	s.create(w, r, p.IdempotencyKey, 200, []byte(p.IfMatch), func(tx *sql.Tx) (any, error) {
		i, err := checkedIdea(tx, id, p.IfMatch)
		if err != nil {
			return nil, err
		}
		err = moveTrash(tx, r, &i, false, s.now())
		return i, err
	})
}

func (s *server) PurgeIdea(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.PurgeIdeaParams) {
	if p.Confirm != "permanent" {
		fail(w, 422, "Confirm permanent deletion.")
		return
	}
	var files []uuid.UUID
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		i, err := checkedIdea(tx, id, p.IfMatch)
		if err != nil {
			return err
		}
		if !trashed(i) {
			return problem(409, "Move this Idea to Trash first.")
		}
		for _, a := range i.Attachments {
			if a.Filename != nil {
				files = append(files, a.Id)
			}
		}
		for _, edge := range i.Relationships {
			other := edge.TargetId
			if other == id {
				other = edge.IdeaId
			}
			peer, err := loadIdea(tx, other)
			if err != nil {
				return err
			}
			peer.Relationships = slices.DeleteFunc(peer.Relationships, func(v api.Relationship) bool { return v.Id == edge.Id })
			if err = save(tx, &peer, s.now(), "metadata", nil, change(r, "updated", "idea", other, "relationships")); err != nil {
				return err
			}
		}
		// Erase the response but reserve the key so a delayed creation retry
		// cannot bring a permanently deleted Idea back.
		for _, q := range []string{
			"INSERT INTO anonymous_activity SELECT occurred,action FROM events WHERE idea=? AND action IN ('created','edited','status','research','attachment','trashed')",
			"UPDATE requests SET response='',digest=x'' WHERE instr(response,?)>0",
			"DELETE FROM search WHERE idea=?",
			"DELETE FROM ideas WHERE id=?",
		} {
			if _, err = tx.Exec(q, id.String()); err != nil {
				return err
			}
		}
		_, err = tx.Exec("DELETE FROM import_previews; UPDATE library SET revision=revision+1")
		return err
	})
	if err == nil {
		for _, id := range files {
			s.unlink(id)
		}
	}
	reply(w, 204, nil, err)
}

func (s *server) BulkEdit(w http.ResponseWriter, r *http.Request, p api.BulkEditParams) {
	s.bulk(w, r, p.IdempotencyKey, "BulkEdit")
}
func (s *server) BulkTrash(w http.ResponseWriter, r *http.Request, p api.BulkTrashParams) {
	s.bulk(w, r, p.IdempotencyKey, "BulkTrash")
}
func (s *server) BulkRestore(w http.ResponseWriter, r *http.Request, p api.BulkRestoreParams) {
	s.bulk(w, r, p.IdempotencyKey, "BulkRestore")
}

func (s *server) bulk(w http.ResponseWriter, r *http.Request, key uuid.UUID, schema string) {
	var input api.BulkEdit
	raw, ok := read(w, r, schema, &input)
	if !ok {
		return
	}
	seen := map[uuid.UUID]bool{}
	for _, t := range input.Targets {
		if seen[t.Id] {
			fail(w, 422, "Choose each Idea once.")
			return
		}
		seen[t.Id] = true
	}
	s.create(w, r, key, 200, raw, func(tx *sql.Tx) (any, error) {
		out := make([]api.BulkResult, len(input.Targets))
		for j, t := range input.Targets {
			if _, err := tx.Exec("SAVEPOINT item"); err != nil {
				return nil, err
			}
			i, err := checkedIdea(tx, t.Id, fmt.Sprintf("\"%d\"", t.Revision))
			if err == nil {
				if schema == "BulkEdit" {
					err = editOne(tx, r, &i, input, s.now())
				} else {
					err = moveTrash(tx, r, &i, schema == "BulkTrash", s.now())
				}
			}
			out[j].Id = t.Id
			if err != nil {
				var e failure
				if errors.Is(err, sql.ErrNoRows) {
					e = problem(404, "Idea not found.")
				} else if !errors.As(err, &e) {
					return nil, err
				}
				if _, err = tx.Exec("ROLLBACK TO item"); err != nil {
					return nil, err
				}
				out[j].Error = (*api.Problem)(&e)
			} else {
				out[j].Revision = &i.Revision
			}
			if _, err = tx.Exec("RELEASE item"); err != nil {
				return nil, err
			}
		}
		return out, nil
	})
}

func editOne(tx *sql.Tx, r *http.Request, i *api.Idea, in api.BulkEdit, now time.Time) error {
	if trashed(*i) {
		return problem(409, "Restore the Idea before editing.")
	}
	field := string(in.Action)
	switch in.Action {
	case "status":
		d := api.Decision{Id: uuid.New(), IdeaId: i.Id, Previous: i.Status, Status: *in.Status, ChangedAt: now, Actor: actor(r), Note: nullable.NewNullNullable[string]()}
		if in.Note != nil {
			d.Note.Set(*in.Note)
		}
		i.Status = *in.Status
		return save(tx, i, now, "status", &d, change(r, "changed", "status", d.Id, "status"))
	case "priority":
		i.Priority = nil
		if v, err := in.Priority.Get(); err == nil {
			i.Priority = &v
		}
	case "favorite":
		i.Favorite = *in.Favorite
	case "add_tags", "remove_tags":
		field = "tagIds"
		for _, tag := range *in.TagIds {
			if in.Action == "remove_tags" {
				i.TagIds = slices.DeleteFunc(i.TagIds, func(v uuid.UUID) bool { return v == tag })
			} else if !slices.Contains(i.TagIds, tag) {
				i.TagIds = append(i.TagIds, tag)
			}
		}
	}
	return save(tx, i, now, "metadata", nil, change(r, "updated", "idea", i.Id, field))
}
