package server

import (
	"bytes"
	"database/sql"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestUpgradeAndResearch(t *testing.T) {
	dir := t.TempDir()
	// Seed version 1 without running any later migrations.
	db, err := sql.Open("sqlite", filepath.Join(dir, "idea-journal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(initial); err != nil {
		t.Fatal(err)
	}
	handler, err := New(db, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	old := client{db: db, handler: handler}
	old.check(t, 201, "POST", "/setup", credentials)
	idea := seedLegacyIdea(t, db, "Existing notebook", false)
	path := "/ideas/" + idea.Id.String()
	db.Close()

	c := start(t, dir)
	c.cookie = old.cookie
	c.csrf = old.csrf
	c.check(t, 200, "GET", "/session", "")
	c.check(t, 409, "POST", "/setup", credentials)
	if got := c.check(t, 200, "GET", path, ""); !strings.Contains(got, "Original text") {
		t.Fatal(got)
	}
	create := func(resource, payload string) string {
		return c.check(t, 201, "POST", path+"/"+resource, payload, "Idempotency-Key", uuid.NewString())
	}
	section := decode[api.Section](t, create("sections", `{"topic":"user_feedback","name":"Calls"}`))
	body := `{"sectionId":"` + section.Id.String() + `","content":"Good fit","assessment":"supports","observedOn":"2026-09-10"}`
	one := decode[api.Finding](t, create("findings", body))
	two := decode[api.Finding](t, create("findings", `{"content":"Too expensive","assessment":"contradicts","topic":"Pricing","metrics":[{"label":"Fee","value":12.5,"unit":"month"}]}`))
	first := path + "/findings/" + one.Id.String()
	c.check(t, 200, "PATCH", first, `{"pinned":true,"observedOn":null}`, "If-Match", `"1"`)
	c.check(t, 412, "PATCH", first, `{"content":"Stale"}`, "If-Match", `"1"`)
	c.check(t, 200, "PATCH", path+"/findings/"+two.Id.String(), `{"content":"Alternative costs less"}`, "If-Match", `"1"`)
	other := decode[api.Idea](t, c.check(t, 201, "POST", "/ideas", `{"title":"Other"}`, "Idempotency-Key", uuid.NewString()))
	c.check(t, 409, "POST", "/ideas/"+other.Id.String()+"/findings", body, "Idempotency-Key", uuid.NewString())
	c.db.Close()

	c = start(t, dir)
	c.check(t, 200, "POST", "/session", credentials)
	result := decode[api.Idea](t, c.check(t, 200, "GET", path, ""))
	if len(result.Findings) != 2 || !result.Findings[0].Pinned || result.Findings[0].ObservedOn != nil || result.Findings[1].Content != "Alternative costs less" {
		t.Fatalf("findings after restart: %+v", result.Findings)
	}
	price := result.Findings[1]
	if value(price.Topic, "") != "Pricing" || len(value(price.Metrics, nil)) != 1 || (*price.Metrics)[0].Value != 12.5 {
		t.Fatalf("missing topic or metric: %+v", price)
	}
	cleared := decode[api.Finding](t, c.check(t, 200, "PATCH", path+"/findings/"+price.Id.String(), `{"topic":null,"metrics":[]}`, "If-Match", `"2"`))
	if cleared.Topic != nil || len(value(cleared.Metrics, nil)) != 0 {
		t.Fatal("failed to clear research fields")
	}
	page := decode[api.IdeaSummaryPage](t, c.check(t, 200, "GET", "/ideas?q=costs&hasResearch=true&sort=researchedAt", ""))
	if page.Total != 1 || page.Items[0].Id != idea.Id {
		t.Fatal(page)
	}
}

func TestUploadLifecycle(t *testing.T) {
	dir := t.TempDir()
	c := start(t, dir)
	c.check(t, 201, "POST", "/setup", credentials)
	idea := decode[api.Idea](t, c.check(t, 201, "POST", "/ideas", `{"title":"Files"}`, "Idempotency-Key", uuid.NewString()))
	path := "/ideas/" + idea.Id.String() + "/attachments"
	key := uuid.NewString()
	upload := func(body string, status int, mockup bool) string {
		t.Helper()
		var form bytes.Buffer
		w := multipart.NewWriter(&form)
		if mockup {
			if err := w.WriteField("mockup", "true"); err != nil {
				t.Fatal(err)
			}
		}
		file, err := w.CreateFormFile("file", "../note.html")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = file.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
		if err = w.Close(); err != nil {
			t.Fatal(err)
		}
		return c.check(t, status, "POST", path, form.String(), "Content-Type", w.FormDataContentType(), "Idempotency-Key", key)
	}
	upload("<p>not an image</p>", 422, true)
	original := upload("<p>example</p>", 201, false)
	if original != upload("<p>example</p>", 201, false) {
		t.Fatal("multipart retry changed the attachment")
	}
	upload("different", 409, false)
	file := decode[api.Attachment](t, original)
	entries, err := os.ReadDir(filepath.Join(dir, "uploads"))
	if err != nil || len(entries) != 1 || entries[0].Name() != file.Id.String() {
		t.Fatalf("unexpected files %v %v", entries, err)
	}
	item := path + "/" + file.Id.String()
	c.db.Close()
	c = start(t, dir)
	c.check(t, 401, "GET", item+"/content", "")
	c.check(t, 200, "POST", "/session", credentials)
	response := c.send("GET", item+"/content", "")
	if response.Code != 200 || response.Body.String() != "<p>example</p>" || response.Header().Get("Content-Type") != "application/octet-stream" || !strings.HasPrefix(response.Header().Get("Content-Disposition"), "attachment") {
		t.Fatal(response)
	}
	c.check(t, 412, "DELETE", item+"?confirm=permanent", "", "If-Match", `"2"`)
	c.check(t, 204, "DELETE", item+"?confirm=permanent", "", "If-Match", `"1"`)
	entries, err = os.ReadDir(filepath.Join(dir, "uploads"))
	if err != nil || len(entries) > 0 {
		t.Fatal("upload remained after removal")
	}
}

func TestNoUnauthenticatedFileRead(t *testing.T) {
	c := start(t, t.TempDir())
	req := httptest.NewRequest("GET", base+"/ideas/"+uuid.NewString()+"/attachments/"+uuid.NewString()+"/content", nil)
	res := httptest.NewRecorder()
	c.handler.ServeHTTP(res, req)
	if res.Code != 401 {
		t.Fatal(res.Code)
	}
}
