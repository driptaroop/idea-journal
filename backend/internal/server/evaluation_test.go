package server

import (
	"database/sql"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestUpgradeAndEvaluation(t *testing.T) {
	dir := t.TempDir()
	db, err := sql.Open("sqlite", filepath.Join(dir, "idea-journal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(initial + "\n" + research); err != nil {
		t.Fatal(err)
	}
	handler, err := New(db, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	old := client{db: db, handler: handler}
	old.check(t, 201, "POST", "/setup", credentials)
	create := func(c *client, route, body string) string {
		return c.check(t, 201, "POST", route, body, "Idempotency-Key", uuid.NewString())
	}
	for kind, doc := range map[string]string{
		"template": `{"name":"Interview","topic":"user_feedback"}`, "alternative": `{"name":"Ledger","pricing":"Free"}`,
	} {
		id := uuid.New()
		if _, err = db.Exec("INSERT INTO catalog VALUES(?,?,json_set(?,'$.id',?,'$.revision',1))", kind, id, doc, id.String()); err != nil {
			t.Fatal(err)
		}
	}
	first := seedLegacyIdea(t, db, "Notebook", true)
	path := "/ideas/" + first.Id.String()
	db.Close()

	c := start(t, dir)
	c.check(t, 401, "GET", "/views", "")
	c.check(t, 401, "GET", "/ideas/random", "")
	c.cookie, c.csrf = old.cookie, old.csrf
	var archived string
	if err := c.db.QueryRow("SELECT document->>'name' FROM retired_competitors").Scan(&archived); err != nil || archived != "Ledger" {
		t.Fatalf("expected unlinked record to be recoverable, got %q (%v)", archived, err)
	}
	c.check(t, 200, "GET", "/session", "")
	for route, word := range map[string]string{"/templates": "Interview", path: "Field work"} {
		if !strings.Contains(c.check(t, 200, "GET", route, ""), word) {
			t.Errorf("upgrade lost %s", word)
		}
	}
	other := decode[api.Idea](t, create(c, "/ideas", `{"title":"Another"}`))
	link := `{"kind":"depends_on","targetId":"` + other.Id.String() + `"}`
	key := uuid.NewString()
	route := path + "/relationships"
	edge := c.check(t, 201, "POST", route, link, "Idempotency-Key", key)
	if c.check(t, 201, "POST", route, link, "Idempotency-Key", key) != edge {
		t.Fatal("duplicate retry")
	}
	c.check(t, 409, "POST", route, link, "Idempotency-Key", uuid.NewString())
	c.check(t, 422, "POST", "/views", `{"name":"Invalid","filters":{"interestMin":9}}`, "Idempotency-Key", uuid.NewString())
	tag := decode[api.Tag](t, create(c, "/tags", `{"name":"old"}`))
	dest := decode[api.Tag](t, create(c, "/tags", `{"name":"new"}`))
	view := decode[api.SavedView](t, create(c, "/views", `{"name":"Reading","filters":{"tag":["`+tag.Id.String()+`"],"interestMin":2},"display":{"compact":true}}`))
	c.check(t, 200, "POST", "/tags/"+tag.Id.String()+"/merge?confirm=permanent", `{"destinationId":"`+dest.Id.String()+`","destinationRevision":1}`, "If-Match", `"1"`, "Idempotency-Key", uuid.NewString())
	c.db.Close()
	after := start(t, dir)
	after.cookie, after.csrf = c.cookie, c.csrf
	saved := decode[api.SavedView](t, after.check(t, 200, "GET", "/views/"+view.Id.String(), ""))
	if saved.Revision != 2 || saved.Filters.Tag == nil || (*saved.Filters.Tag)[0] != dest.Id || (*saved.Display)["compact"] != true {
		t.Fatal(saved)
	}
	after.check(t, 204, "DELETE", "/tags/"+dest.Id.String()+"?confirm=permanent", "", "If-Match", `"2"`)
	saved = decode[api.SavedView](t, after.check(t, 200, "GET", "/views/"+view.Id.String(), ""))
	if saved.Filters.Tag != nil || saved.Revision != 3 {
		t.Fatal(saved)
	}
	for _, id := range []uuid.UUID{first.Id, other.Id} {
		i := decode[api.Idea](t, after.check(t, 200, "GET", "/ideas/"+id.String(), ""))
		if len(i.Relationships) != 1 || i.Relationships[0].IdeaId != first.Id {
			t.Fatal("link lost")
		}
	}
}

func TestReviewCalendar(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	today := time.Now().UTC()
	// UTC+14 and UTC-12 are always on different calendar dates.
	day := today.In(time.FixedZone("east", 14*3600)).Format(time.DateOnly)
	c.check(t, 201, "POST", "/ideas", `{"title":"Today"}`, "Idempotency-Key", uuid.NewString())
	item := decode[api.Idea](t, c.check(t, 200, "GET", "/ideas/random", ""))
	c.check(t, 200, "PATCH", "/ideas/"+item.Id.String(), `{"reviewDate":"`+day+`"}`, "If-Match", `"1"`)
	for q, want := range map[string]int{"reviewDue=true&timeZone=Pacific%2FKiritimati": 1, "reviewDue=true&timeZone=Etc%2FGMT%2B12": 0, "hasReviewDate=false": 0, "hasReviewDate=true": 1} {
		if page := decode[api.IdeaSummaryPage](t, c.check(t, 200, "GET", "/ideas?"+q, "")); page.Total != want {
			t.Errorf("%s matched %d", q, page.Total)
		}
	}
	c.check(t, 422, "GET", "/ideas?timeZone=Invalid", "")
}
