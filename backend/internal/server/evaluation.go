package server

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"slices"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func (s *server) ListViews(w http.ResponseWriter, r *http.Request, p api.ListViewsParams) {
	s.listShared(w, r, "view", "", p.Page, p.Size)
}
func (s *server) GetView(w http.ResponseWriter, r *http.Request, id uuid.UUID) {
	s.getShared(w, r, "view", id)
}
func (s *server) CreateView(w http.ResponseWriter, r *http.Request, p api.CreateViewParams) {
	s.newShared(w, r, p.IdempotencyKey, "view", "NewView")
}
func (s *server) UpdateView(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.UpdateViewParams) {
	s.editShared(w, r, id, "view", "EditView", p.IfMatch)
}
func (s *server) DeleteView(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.DeleteViewParams) {
	s.deleteShared(w, r, id, "view", p.IfMatch, string(p.Confirm))
}

func (s *server) RandomIdea(w http.ResponseWriter, r *http.Request) {
	var doc string
	var result api.IdeaSummary
	var edits int
	err := s.db.QueryRowContext(r.Context(), "SELECT document,("+editsQuery+") FROM ideas WHERE document->>'trashedAt' IS NULL ORDER BY random() LIMIT 1", s.now().AddDate(0, 0, -30).Unix()).Scan(&doc, &edits)
	if err == nil {
		err = json.Unmarshal([]byte(doc), &result)
		result.Edits30d = edits
	}
	reply(w, 200, result, err)
}

func activeIdea(tx *sql.Tx, id uuid.UUID) (api.Idea, error) {
	idea, err := loadIdea(tx, id)
	if idea.TrashedAt.IsSpecified() && !idea.TrashedAt.IsNull() {
		return api.Idea{}, sql.ErrNoRows
	}
	return idea, err
}

func (s *server) CompareIdeas(w http.ResponseWriter, r *http.Request, p api.CompareIdeasParams) {
	if len(p.Ids) < 2 || len(p.Ids) > 4 {
		fail(w, 422, "Compare two to four Ideas.")
		return
	}
	items := make([]api.Idea, 0, len(p.Ids))
	now := s.now()
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		for i, id := range p.Ids {
			if slices.Contains(p.Ids[:i], id) {
				return problem(422, "Choose distinct Ideas.")
			}
			idea, err := activeIdea(tx, id)
			if err != nil {
				return err
			}
			if err = countEdits(tx, &idea, now); err != nil {
				return err
			}
			// Keep the full set so the reader can expand either side independently.
			slices.SortFunc(idea.Findings, func(a, b api.Finding) int {
				if diff := b.UpdatedAt.Compare(a.UpdatedAt); diff != 0 {
					return diff
				}
				return bytes.Compare(a.Id[:], b.Id[:])
			})
			items = append(items, idea)
		}
		return nil
	})
	reply(w, 200, items, err)
}

var relationships = collection[api.Relationship]{
	func(i *api.Idea) *[]api.Relationship { return &i.Relationships },
	func(v *api.Relationship) (*uuid.UUID, *uuid.UUID, *int) { return &v.Id, &v.IdeaId, &v.Revision }, "metadata", "relationship",
}

func (s *server) ListRelationships(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.ListRelationshipsParams) {
	relationships.list(s, w, r, id, p.Page, p.Size, nil)
}
func (s *server) GetRelationship(w http.ResponseWriter, r *http.Request, idea, id uuid.UUID) {
	relationships.get(s, w, r, idea, id)
}

// Both Idea documents hold the same oriented edge. Commit both revisions together.
func (s *server) CreateRelationship(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.CreateRelationshipParams) {
	var input api.NewRelationship
	raw, ok := read(w, r, "NewRelationship", &input)
	if !ok {
		return
	}
	s.create(w, r, p.IdempotencyKey, 201, raw, func(tx *sql.Tx) (any, error) {
		if id == input.TargetId {
			return nil, problem(422, "Choose another Idea.")
		}
		source, err := activeIdea(tx, id)
		if err != nil {
			return nil, err
		}
		target, err := activeIdea(tx, input.TargetId)
		if err != nil {
			return nil, err
		}
		edge := api.Relationship{Id: uuid.New(), Revision: 1, IdeaId: id, TargetId: target.Id, Kind: api.RelationshipKind(input.Kind)}
		for _, old := range source.Relationships {
			symmetric := edge.Kind == "related_to" || edge.Kind == "alternative_to"
			if old.Kind == edge.Kind && (old.TargetId == target.Id || (symmetric && old.IdeaId == target.Id)) {
				return nil, problem(409, "These Ideas already have this link.")
			}
		}
		now := s.now()
		for _, idea := range []*api.Idea{&source, &target} {
			idea.Relationships = append(idea.Relationships, edge)
			if err = save(tx, idea, now, "metadata", nil, change(r, "added", "relationship", edge.Id, "kind", "targetId")); err != nil {
				return nil, err
			}
		}
		return edge, nil
	})
}

func (s *server) DeleteRelationship(w http.ResponseWriter, r *http.Request, ideaID, id uuid.UUID, p api.DeleteRelationshipParams) {
	if p.Confirm != "permanent" {
		fail(w, 422, "Confirm removal of this link.")
		return
	}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		first, err := loadIdea(tx, ideaID)
		if err != nil {
			return err
		}
		edge, index := relationships.find(&first, id)
		if edge == nil {
			return sql.ErrNoRows
		}
		if err = match(p.IfMatch, edge.Revision); err != nil {
			return err
		}
		other := edge.TargetId
		if other == ideaID {
			other = edge.IdeaId
		}
		second, err := loadIdea(tx, other)
		if err != nil {
			return err
		}
		_, j := relationships.find(&second, id)
		if j < 0 {
			return sql.ErrNoRows
		}
		first.Relationships = slices.Delete(first.Relationships, index, index+1)
		second.Relationships = slices.Delete(second.Relationships, j, j+1)
		now := s.now()
		if err = save(tx, &first, now, "metadata", nil, change(r, "removed", "relationship", id)); err != nil {
			return err
		}
		return save(tx, &second, now, "metadata", nil, change(r, "removed", "relationship", id))
	})
	reply(w, 204, nil, err)
}
