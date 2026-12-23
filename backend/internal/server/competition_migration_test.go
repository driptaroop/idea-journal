package server

import (
	"database/sql"
	"encoding/json"
	"path/filepath"
	"testing"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestUpgradeLocalCompetitors(t *testing.T) {
	dir := t.TempDir()
	db, err := sql.Open("sqlite", filepath.Join(dir, "idea-journal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.Exec(query, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(initial + research)
	handler, err := New(db, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	old := client{db: db, handler: handler}
	old.check(t, 201, "POST", "/setup", credentials)
	product := uuid.New()
	details := map[string]any{"id": product, "revision": 7, "name": "Binder", "website": "https://example.org", "pricing": "Annual", "description": "An existing tool"}
	data, _ := json.Marshal(details)
	exec("INSERT INTO catalog VALUES('alternative',?,?)", product, string(data))
	ids := []uuid.UUID{uuid.New(), uuid.New()}
	var paths []string
	var ideas []uuid.UUID
	for _, entry := range ids {
		idea := seedLegacyIdea(t, db, "Migration", false)
		ideas = append(ideas, idea.Id)
		paths = append(paths, "/ideas/"+idea.Id.String())
		local, _ := json.Marshal([]any{map[string]any{"id": entry, "revision": 2, "ideaId": idea.Id, "alternative": details, "notes": entry.String(), "sources": []any{map[string]string{"name": "Interview"}}}})
		exec("UPDATE ideas SET document=json_set(document,'$.competition',json(?)) WHERE id=?", string(local), idea.Id)
	}
	exec("UPDATE ideas SET document=json_set(document,'$.trashedAt','2026-03-10T00:00:00Z') WHERE id=?", ideas[1])
	exec("INSERT INTO requests SELECT id,zeroblob(32),document FROM ideas")
	db.Close()
	c := start(t, dir)
	c.cookie, c.csrf = old.cookie, old.csrf
	var retired int
	if err := c.db.QueryRow("SELECT count(*) FROM retired_competitors").Scan(&retired); err != nil || retired != 0 {
		t.Fatal("linked entry unexpectedly archived", err)
	}
	for j, entry := range ids {
		var stored, cached string
		if err := c.db.QueryRow(`SELECT document, response FROM ideas
			JOIN requests ON requests.key = ideas.id WHERE ideas.id = ?`, ideas[j]).Scan(&stored, &cached); err != nil {
			t.Fatal(err)
		}
		for _, doc := range []string{stored, cached, c.check(t, 200, "GET", paths[j], "")} {
			entries := decode[struct{ Competition []patch }](t, doc).Competition
			if len(entries) != 1 {
				t.Fatalf("expected one competitor after migration, got %d", len(entries))
			}
			if _, nested := entries[0]["alternative"]; nested {
				t.Fatal("legacy competitor still nested after migration")
			}
			got := decode[api.Idea](t, doc).Competition[0]
			if got.Id != entry || got.Revision != 2 || got.Name != "Binder" ||
				value(got.Website, "") != "https://example.org" || value(got.Description, "") != "An existing tool" ||
				value(got.Pricing, "") != "Annual" || value(got.Notes, "") != entry.String() ||
				got.Sources == nil || len(*got.Sources) != 1 {
				t.Fatalf("lost competitor details: %+v", got)
			}
		}
	}
	c.check(t, 200, "PATCH", paths[0]+"/competition/"+ids[0].String(), `{"pricing":"Monthly"}`, "If-Match", `"2"`)
	saved := decode[api.Idea](t, c.check(t, 200, "GET", paths[0], "")).Competition[0]
	if saved.Name != "Binder" || value(saved.Website, "") != "https://example.org" ||
		value(saved.Description, "") != "An existing tool" || value(saved.Pricing, "") != "Monthly" {
		t.Fatalf("lost competitor details after saving: %+v", saved)
	}
	other := decode[api.Idea](t, c.check(t, 200, "GET", paths[1], ""))
	if value(other.Competition[0].Pricing, "") != "Annual" {
		t.Fatal("edit changed another Idea")
	}
}
