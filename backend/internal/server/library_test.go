package server

import (
	"encoding/json"
	"strings"
	"testing"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func decode[T any](t *testing.T, body string) T {
	t.Helper()
	var v T
	if err := json.Unmarshal([]byte(body), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestLibrary(t *testing.T) {
	dir := t.TempDir()
	c := start(t, dir)
	c.check(t, 201, "POST", "/setup", credentials)
	const key = "Idempotency-Key"
	const rev = "If-Match"
	newTag := func(name string) api.Tag {
		return decode[api.Tag](t, c.check(t, 201, "POST", "/tags", `{"name":"`+name+`"}`, key, uuid.NewString()))
	}
	tag := newTag("Rust")
	if newTag("rust").Id != tag.Id {
		t.Fatal("duplicate tag")
	}
	other := newTag("Trust")
	if got := decode[api.TagPage](t, c.check(t, 200, "GET", "/tags?q=rust&size=1", "")); got.Total != 2 || got.Items[0].Id != tag.Id {
		t.Fatal(got)
	}
	id := uuid.NewString()
	c.check(t, 422, "POST", "/ideas", `{"title":" ","icon":"foo"}`, key, id)
	c.check(t, 422, "POST", "/ideas", `{"title":"Test","tagIds":["`+uuid.NewString()+`"]}`, key, id)
	capture := `{"title":"Original","sources":[{"quote":"Blue skies","url":"https://example.org/a?q=1"}],"tagIds":["` + tag.Id.String() + `"]}`
	first := c.check(t, 201, "POST", "/ideas", capture, key, id)
	idea := decode[api.Idea](t, first)
	if idea.Status != "initial" || idea.Revision != 1 || c.check(t, 201, "POST", "/ideas", capture, key, id) != first {
		t.Fatal(first)
	}
	c.check(t, 409, "POST", "/ideas", `{"title":"Changed"}`, key, id)
	path := "/ideas/" + idea.Id.String()
	c.check(t, 428, "PATCH", path, `{"title":"Missing revision"}`)
	c.check(t, 422, "GET", "/ideas?status=unknown", "")
	c.check(t, 200, "PATCH", path, `{"title":"Renamed","reviewDate":"2020-01-02","priority":"high"}`, rev, `"1"`)
	c.check(t, 412, "PATCH", path, `{"title":"Conflict"}`, rev, `"1"`)
	c.check(t, 200, "POST", path+"/status", `{"status":"exploring","note":"Some evidence"}`, rev, `"2"`, key, uuid.NewString())
	history := decode[api.DecisionPage](t, c.check(t, 200, "GET", path+"/history", ""))
	if history.Total != 1 || history.Items[0].Previous != "initial" {
		t.Fatal(history)
	}
	c.db.Close()
	c = start(t, dir)
	c.check(t, 200, "POST", "/session", credentials)
	list := func(q string) api.IdeaSummaryPage {
		return decode[api.IdeaSummaryPage](t, c.check(t, 200, "GET", "/ideas?"+q, ""))
	}
	for _, q := range []string{"q=blue+ski", "q=evidence", "q=rust", "status=initial&status=exploring&reviewDue=true&priority=high&tag=" + tag.Id.String(), "tagMatch=any&tag=" + tag.Id.String() + "&tag=" + other.Id.String()} {
		if got := list(q); got.Total != 1 || got.Items[0].Title != "Renamed" {
			t.Errorf("%s: %+v", q, got)
		}
	}
	if list("tag="+tag.Id.String()+"&tag="+other.Id.String()).Total != 0 {
		t.Fatal("all tags")
	}
	next := decode[api.Idea](t, c.check(t, 200, "PATCH", path, `{"reviewDate":null,"priority":null}`, rev, `"3"`))
	if !next.ReviewDate.IsNull() || next.Priority != nil || *(*next.Sources)[0].Quote != "Blue skies" || list("reviewDue=true").Total != 0 {
		t.Fatal(next)
	}
	second := decode[api.Idea](t, c.check(t, 201, "POST", "/ideas", `{"title":"Second"}`, key, uuid.NewString()))
	move := `{"anchorId":"` + second.Id.String() + `","placement":"before"}`
	c.check(t, 200, "PUT", path+"/position", move, rev, `"3"`)
	c.check(t, 412, "PUT", path+"/position", move, rev, `"3"`)
	if got := list("sort=manual&order=asc"); got.Items[0].Id != idea.Id || got.OrderRevision != 4 {
		t.Fatal(got)
	}
	c.check(t, 200, "PATCH", "/tags/"+tag.Id.String(), `{"name":"Coding"}`, rev, `"1"`)
	if list("q=coding").Total != 1 {
		t.Fatal("stale tag index")
	}
	c.check(t, 204, "DELETE", "/tags/"+tag.Id.String()+"?confirm=permanent", "", rev, `"2"`)
	if strings.Contains(c.check(t, 200, "GET", path, ""), tag.Id.String()) {
		t.Fatal("stale tag")
	}
}
