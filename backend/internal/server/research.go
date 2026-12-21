package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"slices"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

// Research resources have their own revisions. Always load the latest parent
// inside the transaction so edits to two different findings compose.
type collection[T any] struct {
	rows     func(*api.Idea) *[]T
	fields   func(*T) (id, ideaID *uuid.UUID, revision *int)
	action   string
	resource string
}

var sections = collection[api.Section]{
	func(i *api.Idea) *[]api.Section { return &i.Sections },
	func(v *api.Section) (*uuid.UUID, *uuid.UUID, *int) { return &v.Id, &v.IdeaId, &v.Revision }, "research", "section",
}
var findings = collection[api.Finding]{
	func(i *api.Idea) *[]api.Finding { return &i.Findings },
	func(v *api.Finding) (*uuid.UUID, *uuid.UUID, *int) { return &v.Id, &v.IdeaId, &v.Revision }, "research", "finding",
}
var observations = collection[api.Observation]{
	func(i *api.Idea) *[]api.Observation { return &i.Observations },
	func(v *api.Observation) (*uuid.UUID, *uuid.UUID, *int) { return &v.Id, &v.IdeaId, &v.Revision }, "research", "observation",
}
var competition = collection[api.CompetitionEntry]{
	func(i *api.Idea) *[]api.CompetitionEntry { return &i.Competition },
	func(v *api.CompetitionEntry) (*uuid.UUID, *uuid.UUID, *int) { return &v.Id, &v.IdeaId, &v.Revision }, "research", "competition",
}
var attachments = collection[api.Attachment]{
	func(i *api.Idea) *[]api.Attachment { return &i.Attachments },
	func(v *api.Attachment) (*uuid.UUID, *uuid.UUID, *int) { return &v.Id, &v.IdeaId, &v.Revision }, "attachment", "attachment",
}

func (c collection[T]) find(i *api.Idea, id uuid.UUID) (*T, int) {
	rows := *c.rows(i)
	for j := range rows {
		key, _, _ := c.fields(&rows[j])
		if *key == id {
			return &rows[j], j
		}
	}
	return nil, -1
}

func (c collection[T]) get(s *server, w http.ResponseWriter, r *http.Request, ideaID, id uuid.UUID) {
	var result *T
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		idea, err := loadIdea(tx, ideaID)
		if err != nil {
			return err
		}
		result, _ = c.find(&idea, id)
		if result == nil {
			return sql.ErrNoRows
		}
		return nil
	})
	reply(w, 200, result, err)
}

type results[T any] struct {
	Items []T `json:"items"`
	Page  int `json:"page"`
	Size  int `json:"size"`
	Total int `json:"total"`
}

func paginate[T any](items []T, page, size int) results[T] {
	start := min(len(items), (page-1)*size)
	return results[T]{items[start:min(start+size, len(items))], page, size, len(items)}
}
func (c collection[T]) list(s *server, w http.ResponseWriter, r *http.Request, ideaID uuid.UUID, p, n *int, accept func(T) bool) {
	page, size, ok := pageBounds(w, p, n)
	if !ok {
		return
	}
	items := []T{}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		idea, err := loadIdea(tx, ideaID)
		if err != nil {
			return err
		}
		for _, item := range *c.rows(&idea) {
			if accept == nil || accept(item) {
				items = append(items, item)
			}
		}
		return nil
	})
	reply(w, 200, paginate(items, page, size), err)
}

// Replace entire supplied lists, clear explicit nulls, preserve omitted fields.
type patch map[string]json.RawMessage

func merge[T any](dst *T, fields patch) error {
	raw, err := json.Marshal(dst)
	if err != nil {
		return err
	}
	var doc patch
	if err = json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	for key, v := range fields {
		doc[key] = v
	}
	raw, err = json.Marshal(doc)
	if err != nil {
		return err
	}
	var updated T
	if err = json.Unmarshal(raw, &updated); err != nil {
		return problem(422, "Check the supplied fields.")
	}
	*dst = updated
	return nil
}

func (c collection[T]) add(r *http.Request, tx *sql.Tx, ideaID uuid.UUID, item T, now time.Time) (any, error) {
	idea, err := activeIdea(tx, ideaID)
	if err != nil {
		return nil, err
	}
	id, parent, revision := c.fields(&item)
	if *id == uuid.Nil {
		*id = uuid.New()
	}
	*parent = ideaID
	*revision = 1
	rows := c.rows(&idea)
	*rows = append(*rows, item)
	return item, save(tx, &idea, now, c.action, nil, change(r, "added", c.resource, *id, differences(nil, item)...))
}
func (c collection[T]) create(s *server, w http.ResponseWriter, r *http.Request, ideaID, key uuid.UUID, schema string, prepare func(*sql.Tx, *T, []byte) error) {
	var item T
	raw, ok := read(w, r, schema, &item)
	if !ok {
		return
	}
	s.create(w, r, key, 201, raw, func(tx *sql.Tx) (any, error) {
		if prepare != nil {
			if err := prepare(tx, &item, raw); err != nil {
				return nil, err
			}
		}
		return c.add(r, tx, ideaID, item, s.now())
	})
}

func (c collection[T]) change(r *http.Request, tx *sql.Tx, ideaID, id uuid.UUID, rev string, now time.Time, action string, update func(*api.Idea, *T) error) (*T, error) {
	idea, err := activeIdea(tx, ideaID)
	if err != nil {
		return nil, err
	}
	item, index := c.find(&idea, id)
	if item == nil {
		return nil, sql.ErrNoRows
	}
	_, _, revision := c.fields(item)
	if err = match(rev, *revision); err != nil {
		return nil, err
	}
	info := change(r, "removed", c.resource, id)
	if update == nil {
		if _, ok := any(item).(*api.Attachment); ok {
			clearCover(&idea, id)
		}
		removed := *item
		rows := c.rows(&idea)
		*rows = slices.Delete(*rows, index, index+1)
		item = &removed
	} else {
		before := *item
		if err = update(&idea, item); err != nil {
			return nil, err
		}
		*revision++
		info = change(r, "updated", c.resource, id, differences(before, *item)...)
		if len(info.fields) == 0 || (len(info.fields) == 1 && info.fields[0] == "pinned") {
			action = "metadata"
		}
	}
	return item, save(tx, &idea, now, action, nil, info)
}
func (c collection[T]) edit(s *server, w http.ResponseWriter, r *http.Request, ideaID, id uuid.UUID, rev, schema string) {
	var fields patch
	if _, ok := read(w, r, schema, &fields); !ok {
		return
	}
	var result *T
	action := c.action
	if _, pin := fields["pinned"]; pin && len(fields) == 1 {
		action = "metadata"
	}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var err error
		result, err = c.change(r, tx, ideaID, id, rev, s.now(), action, func(idea *api.Idea, item *T) error {
			if err := merge(item, fields); err != nil {
				return err
			}
			switch v := any(item).(type) {
			case *api.Finding:
				if action != "metadata" {
					v.UpdatedAt = s.now()
					v.Actor = actor(r)
				}
			case *api.Attachment:
				if !v.Mockup {
					clearCover(idea, id)
				}
			}
			return nil
		})
		return err
	})
	reply(w, 200, result, err)
}
func (c collection[T]) remove(s *server, w http.ResponseWriter, r *http.Request, ideaID, id uuid.UUID, rev, confirm string) {
	if confirm != "permanent" {
		fail(w, 422, "Confirm permanent deletion.")
		return
	}
	var removed *T
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var err error
		removed, err = c.change(r, tx, ideaID, id, rev, s.now(), c.action, nil)
		return err
	})
	if err == nil {
		if a, ok := any(removed).(*api.Attachment); ok && a.Filename != nil {
			s.unlink(id)
		}
	}
	reply(w, 204, nil, err)
}

func clearCover(i *api.Idea, id uuid.UUID) {
	if cover, err := i.CoverAttachmentId.Get(); err == nil && cover == id {
		i.CoverAttachmentId.SetNull()
	}
}

// Validate references on the complete post-write snapshot. This also protects
// deletions and prevents linking a section or attachment across Ideas.
func deriveResearch(i *api.Idea) error {
	for _, f := range i.Findings {
		if f.SectionId != nil {
			if v, _ := sections.find(i, *f.SectionId); v == nil {
				return problem(409, "Choose a section on this Idea or move its findings first.")
			}
		}
	}
	seen := map[uuid.UUID]bool{}
	for _, entry := range i.Competition {
		if seen[entry.Alternative.Id] {
			return problem(409, "This Alternative is already linked.")
		}
		seen[entry.Alternative.Id] = true
	}
	for _, a := range i.Attachments {
		if a.FindingId != nil {
			if f, _ := findings.find(i, *a.FindingId); f == nil {
				return problem(409, "Choose a finding on this Idea or remove its attachments first.")
			}
			if a.Mockup {
				return problem(422, "A finding attachment cannot be a mockup.")
			}
		}
		if a.Mockup && !isImage(a) {
			return problem(422, "Choose an uploaded image for the mockup.")
		}
	}
	i.ThumbnailPath = nil
	if cover, err := i.CoverAttachmentId.Get(); err == nil {
		a, _ := attachments.find(i, cover)
		if a == nil || !a.Mockup {
			return problem(422, "Choose an existing mockup.")
		}
		path := base + "/ideas/" + i.Id.String() + "/attachments/" + cover.String() + "/content"
		i.ThumbnailPath = &path
	}
	i.MonthlySearches = nil
	if pair, err := i.PrimaryDemand.Get(); err == nil {
		var latest time.Time
		for _, o := range i.Observations {
			if fold(o.Keyword) == fold(pair.Keyword) && fold(o.Geography) == fold(pair.Geography) && !o.ObservedOn.Time.Before(latest) {
				latest = o.ObservedOn.Time
				i.MonthlySearches = &o.MonthlySearches
			}
		}
	}
	return nil
}
