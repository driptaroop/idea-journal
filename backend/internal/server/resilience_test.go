package server

import (
	"database/sql"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestUpgradeM4AndPurge(t *testing.T) {
	dir := t.TempDir()
	db, err := sql.Open("sqlite", filepath.Join(dir, "idea-journal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(strings.Join([]string{initial, research, evaluation, agents}, "\n")); err != nil {
		t.Fatal(err)
	}
	handler, err := New(db, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	old := client{db: db, handler: handler}
	old.check(t, 201, "POST", "/setup", credentials)
	issued := decode[api.IssuedToken](t, old.check(t, 201, "POST", "/tokens", `{"name":"Bookworm","permissions":["read","append"]}`))
	key := uuid.NewString()
	const capture = `{"title":"Notebook to remove"}`
	item := decode[api.Idea](t, old.check(t, 201, "POST", "/ideas", capture, "Idempotency-Key", key))
	path := "/ideas/" + item.Id.String()
	auth := []string{"Authorization", "Bearer " + issued.Secret}
	old.check(t, 201, "POST", path+"/findings", `{"content":"Private observation"}`, "Idempotency-Key", uuid.NewString(), auth[0], auth[1])
	db.Close()
	c := start(t, dir)
	c.cookie, c.csrf = old.cookie, old.csrf
	c.check(t, 200, "GET", "/session", "")
	agent := client{handler: c.handler}
	got := decode[api.Idea](t, agent.check(t, 200, "GET", path, "", auth...))
	if !got.Unseen || len(got.Findings) != 1 || got.Findings[0].Actor.Name != "Bookworm" {
		t.Fatal("upgrade lost unread agent work")
	}
	agent.check(t, 403, "POST", "/exports", `{"format":"json"}`, auth...)
	agent.check(t, 403, "DELETE", path, "", "If-Match", `"2"`, auth[0], auth[1])
	c.check(t, 204, "DELETE", path, "", "If-Match", `"2"`)
	if decode[api.UpdateGroupPage](t, c.check(t, 200, "GET", "/updates", "")).Total != 0 {
		t.Fatal("Trash appeared in updates")
	}
	c.check(t, 404, "PATCH", path, `{"title":"Hidden edit"}`, "If-Match", `"3"`)
	c.check(t, 204, "DELETE", path+"/permanent?confirm=permanent", "", "If-Match", `"3"`)
	c.check(t, 409, "POST", "/ideas", capture, "Idempotency-Key", key)
	for _, q := range []string{"SELECT count(*) FROM ideas", "SELECT count(*) FROM search", "SELECT count(*) FROM events", "SELECT count(*) FROM requests WHERE response LIKE '%Private observation%' OR response LIKE '%Notebook to remove%'"} {
		var n int
		if err = c.db.QueryRow(q).Scan(&n); err != nil || n != 0 {
			t.Fatalf("purge left data for %s (%d, %v)", q, n, err)
		}
	}
	var n int
	if err = c.db.QueryRow("SELECT count(*) FROM anonymous_activity").Scan(&n); err != nil || n != 3 {
		t.Fatal("lost activity counts")
	}
}

func TestImportValidation(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	create := func(path, body string) string {
		return c.check(t, 201, "POST", path, body, "Idempotency-Key", uuid.NewString())
	}
	create("/tags", `{"name":"Unrelated"}`)
	create("/templates", `{"name":"Unrelated","topic":"custom"}`)
	i := decode[api.Idea](t, create("/ideas", `{"title":"=Example"}`))
	create("/ideas/"+i.Id.String()+"/findings", `{"content":"Notes"}`)
	body := `{"format":"json","ideaIds":["` + i.Id.String() + `"]}`
	raw := c.check(t, 200, "POST", "/exports", body)
	if strings.Contains(raw, "Unrelated") {
		t.Fatal("selected export includes unrelated catalog data")
	}
	p := decode[api.PortableLibrary](t, raw)
	p.Ideas[0].Findings[0].IdeaId = uuid.New()
	b, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	in, err := parseImport("json", b, uuid.New(), time.Now(), portable{})
	if err != nil {
		t.Fatal(err)
	}
	if rows := in.plan(portable{}); len(rows) != 1 || rows[0].Outcome != "invalid" {
		t.Fatal("accepted child with a different parent")
	}
	data := c.check(t, 200, "POST", "/exports", `{"format":"csv"}`)
	if !strings.Contains(data, "'=Example") {
		t.Fatal("unescaped formula in export")
	}
	docs, err := parseCSV([]byte(data), uuid.New(), time.Now(), portable{})
	if err != nil {
		t.Fatal(err)
	}
	if len(docs) != 1 || decode[api.Idea](t, string(docs[0])).Title != "=Example" {
		t.Fatal("CSV did not round-trip")
	}
}
