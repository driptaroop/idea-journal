package server

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
	"github.com/oapi-codegen/nullable"
)

func match(header string, revision int) error {
	if header != fmt.Sprintf(`"%d"`, revision) {
		p := problem(412, "This changed since you opened it. Reload before saving.")
		p.CurrentRevision = &revision
		return p
	}
	return nil
}

// Store the original result with the mutation, so a retry after a lost response
// neither repeats the mutation nor observes an unrelated later edit.
func (s *server) create(w http.ResponseWriter, r *http.Request, key uuid.UUID, status int, raw []byte, fn func(*sql.Tx) (any, error)) error {
	var result json.RawMessage
	scope := ""
	if a := current(r).agent; a != nil {
		scope = a.Id.String() + "\n"
	}
	sum := digest(scope + r.URL.Path + "\n" + string(raw))
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var prior []byte
		var response string
		err := tx.QueryRow("SELECT digest,response FROM requests WHERE key=?", key).Scan(&prior, &response)
		if err == nil {
			if response == "" {
				return problem(409, "This operation involved a permanently deleted record.")
			}
			if !bytes.Equal(sum, prior) {
				return problem(409, "This key was used for a different request.")
			}
			result = json.RawMessage(response)
			return nil
		}
		if err != sql.ErrNoRows {
			return err
		}
		value, err := fn(tx)
		if err != nil {
			return err
		}
		result, err = json.Marshal(value)
		if err != nil {
			return err
		}
		_, err = tx.Exec("INSERT INTO requests VALUES(?,?,?)", key, sum, string(result))
		return err
	})
	reply(w, status, result, err)
	return err
}

func (s *server) CreateIdea(w http.ResponseWriter, r *http.Request, p api.CreateIdeaParams) {
	var idea api.Idea
	raw, ok := read(w, r, "NewIdea", &idea)
	if !ok {
		return
	}
	s.create(w, r, p.IdempotencyKey, 201, raw, func(tx *sql.Tx) (any, error) {
		now := s.now()
		idea.Id = uuid.New()
		idea.CreatedAt = now
		idea.Status = "initial"
		if idea.TagIds == nil {
			idea.TagIds = api.Ids{}
		}
		if idea.Icon == nil {
			icon := api.IdeaIcon("document")
			idea.Icon = &icon
		}
		if idea.ResearchTasks == nil {
			idea.ResearchTasks = api.ResearchTasks{}
		}
		idea.Findings = []api.Finding{}
		idea.Competition = []api.CompetitionEntry{}
		idea.Sections = []api.Section{}
		idea.Observations = []api.Observation{}
		idea.Relationships = []api.Relationship{}
		idea.Attachments = []api.Attachment{}
		if _, err := tx.Exec("INSERT INTO ideas SELECT ?,coalesce(min(position),1)-1,'{}' FROM ideas", idea.Id); err != nil {
			return nil, err
		}
		if _, err := tx.Exec("UPDATE library SET revision=revision+1"); err != nil {
			return nil, err
		}
		err := save(tx, &idea, now, "created", nil, change(r, "created", "idea", idea.Id, keys(raw)...))
		return idea, err
	})
}

func loadIdea(tx *sql.Tx, id uuid.UUID) (api.Idea, error) {
	var idea api.Idea
	var data string
	if err := tx.QueryRow("SELECT document FROM ideas WHERE id=?", id).Scan(&data); err != nil {
		return idea, err
	}
	if err := json.Unmarshal([]byte(data), &idea); err != nil {
		return idea, err
	}
	return idea, nil
}

func (s *server) GetIdea(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	var idea api.Idea
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var err error
		idea, err = loadIdea(tx, id)
		if err != nil {
			return err
		}
		return countEdits(tx, &idea, s.now())
	})
	reply(w, 200, idea, err)
}

const editsQuery = "SELECT count(*) FROM events WHERE idea=ideas.id AND occurred>=? AND action IN ('created','edited','status','research','attachment')"

func countEdits(tx *sql.Tx, idea *api.Idea, now time.Time) error {
	return tx.QueryRow("SELECT ("+editsQuery+") FROM ideas WHERE id=?", now.AddDate(0, 0, -30).Unix(), idea.Id).Scan(&idea.Edits30d)
}

func save(tx *sql.Tx, idea *api.Idea, now time.Time, action string, decision *api.Decision, info changeInfo) error {
	ids := map[uuid.UUID]bool{}
	for _, task := range idea.ResearchTasks {
		if ids[task.Id] {
			return problem(422, "Duplicate research task.")
		}
		ids[task.Id] = true
	}
	if err := deriveResearch(idea); err != nil {
		return err
	}
	if action == "research" {
		idea.ResearchedAt.Set(now)
	}
	idea.Revision++
	idea.UpdatedAt = now
	if action != "metadata" && action != "trashed" && action != "restored" {
		idea.LastWorkedAt = now
	}
	idea.LatestActivityId = uuid.New()
	var note any
	if decision != nil {
		data, err := json.Marshal(decision)
		if err != nil {
			return err
		}
		note = string(data)
	}
	idea.Unseen = idea.Unseen || info.qualifies(action)
	if err := info.record(tx, idea.LatestActivityId, &idea.Id, now, action, note); err != nil {
		return err
	}
	return persistIdea(tx, idea, now)
}

func persistIdea(tx *sql.Tx, idea *api.Idea, now time.Time) error {
	if err := countEdits(tx, idea, now); err != nil {
		return err
	}
	if _, err := tx.Exec("DELETE FROM idea_tags WHERE idea=?", idea.Id); err != nil {
		return err
	}
	for _, id := range idea.TagIds {
		res, err := tx.Exec("INSERT INTO idea_tags SELECT ?,id FROM tags WHERE id=?", idea.Id, id)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return problem(422, "Unknown tag.")
		}
	}
	data, err := json.Marshal(idea)
	if err != nil {
		return err
	}
	if _, err = tx.Exec("UPDATE ideas SET document=? WHERE id=?", string(data), idea.Id); err != nil {
		return err
	}
	return indexIdea(tx, *idea, data)
}

func indexIdea(tx *sql.Tx, idea api.Idea, data []byte) error {
	var fields map[string]any
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	var parts []string
	var collect func(any)
	collect = func(value any) {
		switch v := value.(type) {
		case string:
			parts = append(parts, v)
		case []any:
			for _, item := range v {
				collect(item)
			}
		case map[string]any:
			for k, item := range v {
				if k != "id" {
					collect(item)
				}
			}
		}
	}
	for _, k := range []string{"summary", "description", "notes", "audience", "solution", "problem", "gap", "risks", "whyBuild", "whyNotBuild", "differentiation", "purpose", "sources", "implementation", "researchTasks", "competition", "sections", "findings", "observations", "attachments", "status", "priority"} {
		collect(fields[k])
	}
	var tags, notes string
	if err := tx.QueryRow(`SELECT
  coalesce((SELECT group_concat(name,' ') FROM tags JOIN idea_tags ON tag=id WHERE idea=?),''),
  coalesce((SELECT group_concat(json_extract(decision,'$.note'),' ') FROM events WHERE idea=?),'')`, idea.Id, idea.Id).Scan(&tags, &notes); err != nil {
		return err
	}
	if _, err := tx.Exec("DELETE FROM search WHERE idea=?", idea.Id); err != nil {
		return err
	}
	_, err := tx.Exec("INSERT INTO search VALUES(?,?,?)", idea.Id, idea.Title, strings.Join(append(parts, tags, notes), " "))
	return err
}

func (s *server) EditIdea(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.EditIdeaParams) {
	var fields map[string]json.RawMessage
	if _, ok := read(w, r, "EditIdea", &fields); !ok {
		return
	}
	var result api.Idea
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var data string
		if err := tx.QueryRow("SELECT document FROM ideas WHERE id=? AND document->>'trashedAt' IS NULL", id).Scan(&data); err != nil {
			return err
		}
		var previous api.ResearchTasks
		var doc map[string]json.RawMessage
		if err := json.Unmarshal([]byte(data), &doc); err != nil {
			return err
		}
		if _, ok := fields["researchTasks"]; ok {
			if err := json.Unmarshal(doc["researchTasks"], &previous); err != nil {
				return err
			}
		}
		// Scores are independent. Clearing a dimension must not erase the others.
		if incoming, ok := fields["scores"]; ok {
			var scores, changes patch
			if doc["scores"] != nil {
				if err := json.Unmarshal(doc["scores"], &scores); err != nil {
					return err
				}
			}
			if scores == nil {
				scores = patch{}
			}
			if err := json.Unmarshal(incoming, &changes); err != nil {
				return err
			}
			for key, score := range changes {
				if string(score) == "null" {
					delete(scores, key)
				} else {
					scores[key] = score
				}
			}
			mergedScores, err := json.Marshal(scores)
			if err != nil {
				return err
			}
			fields["scores"] = mergedScores
		}
		// Replace supplied lists in full, preserving all omitted fields.
		for k, v := range fields {
			doc[k] = v
		}
		var before api.Idea
		if err := json.Unmarshal([]byte(data), &before); err != nil {
			return err
		}

		merged, err := json.Marshal(doc)
		if err != nil {
			return err
		}
		if err = json.Unmarshal(merged, &result); err != nil {
			return problem(422, "Invalid edit.")
		}
		if err = match(p.IfMatch, result.Revision); err != nil {
			return err
		}
		changes := differences(before, result)
		action := "metadata"
		for _, k := range changes {
			if k != "icon" && k != "favorite" && k != "reviewDate" && k != "tagIds" && k != "priority" && k != "coverAttachmentId" {
				action = "edited"
			}
		}
		if err := save(tx, &result, s.now(), action, nil, change(r, "updated", "idea", id, changes...)); err != nil {
			return err
		}
		if previous != nil {
			_, err = tx.Exec("INSERT INTO task_history VALUES(?,?)", result.LatestActivityId, taskSummary(previous, result.ResearchTasks))
		}
		return err
	})
	reply(w, 200, result, err)
}

func (s *server) ChangeStatus(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.ChangeStatusParams) {
	var change api.ChangeStatus
	raw, ok := read(w, r, "ChangeStatus", &change)
	if !ok {
		return
	}
	s.create(w, r, p.IdempotencyKey, 200, raw, func(tx *sql.Tx) (any, error) {
		idea, err := activeIdea(tx, id)
		if err != nil {
			return nil, err
		}
		if err = match(p.IfMatch, idea.Revision); err != nil {
			return nil, err
		}
		now := s.now()
		d := api.Decision{Id: uuid.New(), IdeaId: id, Previous: idea.Status, Status: change.Status, ChangedAt: now, Actor: actor(r), Note: nullable.NewNullNullable[string]()}
		if change.Note != nil {
			d.Note.Set(*change.Note)
		}
		idea.Status = change.Status
		if change.ReviewDate.IsSpecified() {
			idea.ReviewDate = change.ReviewDate
		}
		err = save(tx, &idea, now, "status", &d, changeInfo{actor(r), "changed", "status", d.Id, keys(raw)})
		return idea, err
	})

}
