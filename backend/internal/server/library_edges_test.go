package server

import (
	"fmt"
	"testing"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestListValidationAndDateWindows(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	create := func(path, body string) string {
		return c.check(t, 201, "POST", path, body, "Idempotency-Key", uuid.NewString())
	}
	i := decode[api.Idea](t, create("/ideas", `{"title":"Cabin","purpose":["personal"]}`))
	item := "/ideas/" + i.Id.String()
	create(item+"/findings", `{"content":"Observation"}`)
	for _, path := range []string{"/ideas", "/tags", "/activity", "/updates", "/tokens", "/alternatives", item + "/findings", item + "/history"} {
		c.check(t, 422, "GET", path+"?page=0", "")
	}
	for _, query := range []string{"sort=bad", "tagMatch=other", "untouchedDays=0", "q=", "size=101", "order=bad", "purpose=invalid", "timeZone=Local"} {
		c.check(t, 422, "GET", "/ideas?"+query, "")
	}
	const before = "2000-01-01T00:00:00Z"
	const after = "2100-01-01T00:00:00Z"
	for query, want := range map[string]int{
		"purpose=personal&hasResearch=true&hasMockup=false": 1,
		"purpose=business": 0, "q=...": 0, "untouchedDays=90": 0,
		"createdFrom=" + before + "&createdUntil=" + after + "&updatedFrom=" + before + "&updatedUntil=" + after: 1,
		"researchedFrom=" + before + "&researchedUntil=" + after:                                                 1,
		"researchedUntil=" + before: 0, "monthlySearchesMax=50": 0,
	} {
		got := decode[api.IdeaSummaryPage](t, c.check(t, 200, "GET", "/ideas?"+query, ""))
		if got.Total != want {
			t.Errorf("%s returned %d, want %d", query, got.Total, want)
		}
	}
	create("/alternatives", `{"name":"Notebook"}`)
	create("/alternatives", `{"name":"Different"}`)
	matches := decode[api.AlternativePage](t, c.check(t, 200, "GET", "/alternatives?q=NOTE", ""))
	if matches.Total != 1 || matches.Items[0].Name != "Notebook" {
		t.Fatal(matches)
	}
	activity := decode[api.ActivityPage](t, c.check(t, 200, "GET", "/activity?since=2100-01-01T00:00:00.5Z", ""))
	if activity.Total != 0 {
		t.Fatal("future filter included prior changes")
	}
	c.check(t, 422, "GET", "/activity/summary?days=3", "")
	c.check(t, 404, "GET", "/ideas/"+uuid.NewString()+"/history", "")
}

func TestManualOrderConflicts(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	for _, title := range []string{"One", "Two", "Three"} {
		c.check(t, 201, "POST", "/ideas", `{"title":"`+title+`"}`, "Idempotency-Key", uuid.NewString())
	}
	list := func() api.IdeaSummaryPage {
		return decode[api.IdeaSummaryPage](t, c.check(t, 200, "GET", "/ideas?sort=manual&order=asc", ""))
	}
	before := list()
	a, b := before.Items[0].Id, before.Items[2].Id
	move := func(code int, id, anchor uuid.UUID) {
		t.Helper()
		c.check(t, code, "PUT", "/ideas/"+id.String()+"/position", `{"placement":"after","anchorId":"`+anchor.String()+`"}`, "If-Match", fmt.Sprintf(`"%d"`, before.OrderRevision))
	}
	move(422, a, a)
	move(404, a, uuid.New())
	move(404, uuid.New(), a)
	move(200, a, b)
	move(412, b, a)
	after := list()
	if after.Items[2].Id != a || after.OrderRevision != before.OrderRevision+1 {
		t.Fatal("stale reorder changed the library")
	}
	before = after
	move(200, a, b)
	if list().OrderRevision != after.OrderRevision {
		t.Fatal("no-op changed revision")
	}
}

func TestBatchIsolationAndPurge(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	post := func(code int, route, body string) string {
		t.Helper()
		return c.check(t, code, "POST", route, body, "Idempotency-Key", uuid.NewString())
	}
	create := func(title string) string {
		return "/ideas/" + decode[api.Idea](t, post(201, "/ideas", `{"title":"`+title+`"}`)).Id.String()
	}
	a, b, d := create("First"), create("Second"), create("Third")
	get := func(path string) api.Idea { return decode[api.Idea](t, c.check(t, 200, "GET", path, "")) }
	link := func(from, to string) {
		post(201, from+"/relationships", `{"targetId":"`+get(to).Id.String()+`","kind":"related_to"}`)
	}
	link(a, b)
	link(d, a)
	first, second := get(a), get(b)
	c.check(t, 204, "DELETE", a, "", "If-Match", fmt.Sprintf(`"%d"`, first.Revision))
	archived := get(a)
	rev := fmt.Sprintf(`"%d"`, archived.Revision)
	c.check(t, 409, "DELETE", a, "", "If-Match", rev)
	c.check(t, 412, "POST", a+"/restore", "", "If-Match", `"1"`, "Idempotency-Key", uuid.NewString())
	target := func(id uuid.UUID, rev int) string { return fmt.Sprintf(`{"id":"%s","revision":%d}`, id, rev) }
	live := target(second.Id, second.Revision)
	batch := func(code int, rows string) string {
		return post(code, "/ideas/bulk/edit", `{"action":"status","status":"built","note":"Released","targets":[`+rows+`]}`)
	}
	batch(422, live+","+live)
	results := decode[[]api.BulkResult](t, batch(200, live+","+target(archived.Id, archived.Revision)+","+target(uuid.New(), 1)))
	if len(results) != 3 || results[0].Revision == nil || results[1].Error == nil || results[2].Error == nil || results[1].Error.Status != 409 || results[2].Error.Status != 404 {
		t.Fatal(results)
	}
	if get(b).Status != "built" || get(a).Status != "initial" {
		t.Fatal("savepoint isolation failed")
	}
	c.check(t, 412, "DELETE", a+"/permanent?confirm=permanent", "", "If-Match", `"1"`)
	c.check(t, 204, "DELETE", a+"/permanent?confirm=permanent", "", "If-Match", rev)
	if len(get(b).Relationships) != 0 || len(get(d).Relationships) != 0 {
		t.Fatal("purged relationship retained")
	}
}
