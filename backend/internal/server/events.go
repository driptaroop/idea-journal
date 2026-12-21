package server

import (
	"database/sql"
	"encoding/json"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

type changeInfo struct {
	actor          api.Actor
	verb, resource string
	id             uuid.UUID
	fields         []string
}

func change(r *http.Request, verb, kind string, id uuid.UUID, fields ...string) changeInfo {
	return changeInfo{actor(r), verb, kind, id, fields}
}

func keys(raw []byte) []string {
	var fields patch
	json.Unmarshal(raw, &fields)
	return slices.Sorted(maps.Keys(fields))
}

// Compare public values rather than trusting every submitted key to represent
// an edit. Generated identifiers, attribution and revision timestamps are noise.
func differences(before, after any) []string {
	object := func(v any) map[string]any {
		data, _ := json.Marshal(v)
		var fields map[string]any
		json.Unmarshal(data, &fields)
		return fields
	}
	old, next := object(before), object(after)
	changed := map[string]bool{}
	for _, fields := range []map[string]any{old, next} {
		for key := range fields {
			switch key {
			case "id", "ideaId", "actor", "revision", "updatedAt", "createdAt", "uploadedAt", "edits30d", "unseen", "latestActivityId":
				continue
			}
			if !reflect.DeepEqual(old[key], next[key]) {
				changed[key] = true
			}
		}
	}
	return slices.Sorted(maps.Keys(changed))
}

func (c changeInfo) qualifies(category string) bool {
	if c.actor.Kind != "agent" {
		return false
	}
	switch category {
	case "created", "status":
		return true
	case "research", "edited":
		return c.verb == "removed" || len(c.fields) > 0
	case "attachment":
		return c.verb == "added"
	}
	return false
}

func (c changeInfo) record(tx *sql.Tx, id uuid.UUID, idea *uuid.UUID, now time.Time, category string, note any) error {
	if c.fields == nil {
		c.fields = []string{}
	}
	fields, err := json.Marshal(c.fields)
	if err != nil {
		return err
	}
	_, err = tx.Exec("INSERT INTO events(id,idea,occurred,action,decision,actor_kind,actor_name,resource,resource_id,fields,verb,unseen) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", id, idea, now.Unix(), category, note, c.actor.Kind, c.actor.Name, c.resource, c.id, string(fields), c.verb, c.qualifies(category))
	return err
}
func (c changeInfo) global(tx *sql.Tx, now time.Time) error {
	return c.record(tx, uuid.New(), nil, now, "metadata", nil)
}
