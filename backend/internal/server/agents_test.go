package server

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

// Seed the actual pre-M4 event layout. Current handlers require the new schema.
func seedLegacyIdea(t *testing.T, db *sql.DB, title string, withFinding bool) api.Idea {
	t.Helper()
	now := time.Now().UTC()
	quote := "Original text"
	i := api.Idea{Id: uuid.New(), Revision: 1, LatestActivityId: uuid.New(), Title: title, Status: "initial", CreatedAt: now, UpdatedAt: now, LastWorkedAt: now, TagIds: api.Ids{}, ResearchTasks: api.ResearchTasks{}, Findings: []api.Finding{}, Sections: []api.Section{}, Competition: []api.CompetitionEntry{}, Attachments: []api.Attachment{}, Relationships: []api.Relationship{}, Observations: []api.Observation{}, Sources: &[]api.Source{{Quote: &quote}}}
	if withFinding {
		i.Findings = append(i.Findings, api.Finding{Id: uuid.New(), IdeaId: i.Id, Revision: 1, Content: "Field work", CreatedAt: now, UpdatedAt: now, Actor: api.Actor{Kind: "owner", Name: "Tester"}})
	}
	data, err := json.Marshal(i)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("INSERT INTO ideas VALUES(?,0,?)", i.Id, string(data)); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("INSERT INTO events VALUES(?,?,?,'created',NULL)", i.LatestActivityId, i.Id, now.Unix()); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("INSERT INTO search VALUES(?,?,?)", i.Id, title, quote); err != nil {
		t.Fatal(err)
	}
	return i
}
func TestAgentBoundaries(t *testing.T) {
	dir := t.TempDir()
	c := start(t, dir)
	c.check(t, 201, "POST", "/setup", credentials)
	const request = `{"name":"Notebook","permissions":["read","append"]}`
	c.check(t, 403, "POST", "/tokens", request, "X-CSRF-Token", "")
	issued := decode[api.IssuedToken](t, c.check(t, 201, "POST", "/tokens", request))
	data, err := os.ReadFile(filepath.Join(dir, "idea-journal.db"))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte(issued.Secret)) {
		t.Fatal("secret persisted in database")
	}
	c.check(t, 401, "GET", "/ideas", "", "Authorization", "Bearer invalid")
	auth := []string{"Authorization", "Bearer " + issued.Secret}
	c.check(t, 403, "GET", "/tokens", "", auth...)
	agent := client{handler: c.handler}
	agent.check(t, 200, "GET", "/ideas", "", auth...)
	if _, err = c.db.Exec("UPDATE agent_tokens SET document=json_set(document,'$.expiresAt','2000-01-01T00:00:00Z')"); err != nil {
		t.Fatal(err)
	}
	agent.check(t, 401, "GET", "/ideas", "", auth...)
	c.check(t, 204, "DELETE", "/tokens/"+issued.Token.Id.String(), "", "If-Match", `"1"`)
	// A request authenticated before revocation may still be reading its body.
	ctx := context.WithValue(context.Background(), sessionKey{}, session{agent: &issued.Token})
	if err = transact(ctx, c.db, func(*sql.Tx) error { t.Fatal("revoked agent reached write transaction"); return nil }); err == nil {
		t.Fatal("missing denial")
	}
	c.db.Close()
	after := start(t, dir)
	after.check(t, 401, "GET", "/ideas", "", auth...)
}

func TestM3HistoryUpgrade(t *testing.T) {
	dir := t.TempDir()
	db, err := sql.Open("sqlite", filepath.Join(dir, "idea-journal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(initial + "\n" + research + "\n" + evaluation); err != nil {
		t.Fatal(err)
	}
	handler, err := New(db, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	old := client{db: db, handler: handler}
	old.check(t, 201, "POST", "/setup", credentials)
	idea := seedLegacyIdea(t, db, "Notebook", true)
	if _, err = db.Exec("INSERT INTO task_history VALUES(?,?)", idea.LatestActivityId, "Completed interviews"); err != nil {
		t.Fatal(err)
	}
	db.Close()
	c := start(t, dir)
	c.cookie, c.csrf = old.cookie, old.csrf
	c.check(t, 200, "GET", "/session", "")
	log := decode[api.ActivityPage](t, c.check(t, 200, "GET", "/activity", ""))
	if len(log.Items) != 1 {
		t.Fatal("missing history")
	}
	e := log.Items[0]
	if e.Id != idea.LatestActivityId || e.Actor.Name != "Tester" || e.Actor.Kind != "owner" || !slices.Contains(e.ChangedFields, "researchTasks") || e.Summary == nil || *e.Summary != "Completed interviews" {
		t.Fatalf("incorrect legacy task history: %+v", e)
	}
	if decode[api.UpdateGroupPage](t, c.check(t, 200, "GET", "/updates", "")).Total != 0 {
		t.Fatal("legacy history marked unseen")
	}
}
