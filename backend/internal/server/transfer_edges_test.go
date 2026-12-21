package server

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"testing"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestImportFormats(t *testing.T) {
	for _, tc := range []struct{ name, format, body string }{
		{"wrong version", "json", `{"version":2,"ideas":[]}`},
		{"bad history", "json", `{"version":1,"ideas":[],"history":[{}]}`},
		{"extra document", "json", `{"version":1,"ideas":[]}{}`},
		{"malformed archive", "zip", "no archive"},
		{"unknown format", "text", "title"},
		{"missing title", "csv", "id,status\n1,initial"},
		{"duplicate header", "csv", "title,title\na,b"},
		{"unknown header", "csv", "title,code\na,b"},
		{"unterminated row", "csv", "title\n\"unfinished"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := parseImport(tc.format, []byte(tc.body), uuid.New(), time.Now(), portable{}); err == nil {
				t.Fatal("unexpectedly accepted import")
			}
		})
	}
	for _, names := range [][]string{{"library.json", "library.json"}, {"files/" + uuid.NewString()}, {"library.json", "folder/"}} {
		var b bytes.Buffer
		zipOut := zip.NewWriter(&b)
		for _, name := range names {
			if _, err := zipOut.Create(name); err != nil {
				t.Fatal(err)
			}
		}
		if err := zipOut.Close(); err != nil {
			t.Fatal(err)
		}
		if _, _, err := unpack(b.Bytes()); err == nil {
			t.Fatalf("accepted entries %v", names)
		}
	}
}

func TestCSVPreviewKeepsRowNumbersAndIdentity(t *testing.T) {
	csv := []byte("\ufeffid,title,favorite,priority\nbad,Wrong ID,true,high\n,Wrong flag,nope,low\n,Short\n,Valid,true,urgent\n")
	seed := uuid.New()
	now := time.Now().UTC()
	for i := 0; i < 2; i++ {
		in, err := parseImport("csv", csv, seed, now, portable{})
		if err != nil {
			t.Fatal(err)
		}
		rows := in.plan(portable{})
		if len(rows) != 4 {
			t.Fatalf("got %d rows", len(rows))
		}
		for _, r := range rows[:3] {
			if r.Outcome != "invalid" {
				t.Fatalf("invalid row got %s", r.Outcome)
			}
		}
		last := rows[3]
		got := decode[api.Idea](t, string(last.doc))
		if last.Key != "idea-4" || last.Outcome != "new" || got.Id != uuid.NewSHA1(seed, []byte("3")) || !got.Favorite || value(got.Priority, "") != "urgent" {
			t.Fatalf("wrong valid row %+v", last)
		}
	}
}

func TestPreviewRejectsBrokenReferences(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	raw := c.check(t, 201, "POST", "/ideas", `{"title":"Local"}`, "Idempotency-Key", uuid.NewString())
	idea := decode[api.Idea](t, raw)
	id := uuid.New()
	wrong := uuid.New()
	duplicate := api.ResearchTasks{{Id: id}, {Id: id}}
	for _, tc := range []struct {
		name string
		set  func(*api.Idea)
	}{
		{"duplicate task", func(i *api.Idea) { i.ResearchTasks = duplicate }},
		{"section owner", func(i *api.Idea) { i.Sections = []api.Section{{Id: id, IdeaId: wrong}} }},
		{"observation owner", func(i *api.Idea) { i.Observations = []api.Observation{{Id: id, IdeaId: wrong}} }},
		{"competition owner", func(i *api.Idea) { i.Competition = []api.CompetitionEntry{{Id: id, IdeaId: wrong}} }},
		{"missing link ID", func(i *api.Idea) { i.Relationships = []api.Relationship{{}} }},
		{"wrong attachment owner", func(i *api.Idea) { i.Attachments = []api.Attachment{{Id: id, IdeaId: wrong}} }},
		{"invalid filename", func(i *api.Idea) {
			name := "foo/bar"
			i.Attachments = []api.Attachment{{Id: id, IdeaId: i.Id, Filename: &name}}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			i := idea
			tc.set(&i)
			if consistentChildren(&i, nil) {
				t.Fatal("invalid nested record accepted")
			}
		})
	}
	for _, tc := range []struct {
		name string
		set  func(*api.Idea)
	}{
		{"tag", func(i *api.Idea) { i.TagIds = api.Ids{id} }},
		{"template", func(i *api.Idea) { i.Sections = []api.Section{{TemplateId: &id}} }},
		{"alternative", func(i *api.Idea) { i.Competition = []api.CompetitionEntry{{Alternative: api.Alternative{Id: id}}} }},
		{"relationship", func(i *api.Idea) { i.Relationships = []api.Relationship{{IdeaId: i.Id, TargetId: id}} }},
		{"missing link", func(i *api.Idea) { i.Attachments = []api.Attachment{{Id: id}} }},
		{"missing file", func(i *api.Idea) { name := "receipt"; i.Attachments = []api.Attachment{{Id: id, Filename: &name}} }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			i := idea
			tc.set(&i)
			if (incoming{files: map[uuid.UUID][]byte{}}).references(i, idea, nil) == "" {
				t.Fatal("invalid reference accepted")
			}
		})
	}
	// A view whose filter references a deleted tag must not match everything.
	view, err := json.Marshal(api.SavedView{Id: uuid.New(), Name: "Lost tag", Revision: 1, Filters: api.Filters{Tag: &api.Ids{id}}})
	if err != nil {
		t.Fatal(err)
	}
	rows := (incoming{portable: portable{Views: documents{view}}}).plan(portable{})
	if rows[0].Outcome != "missing_reference" {
		t.Fatalf("view: %+v", rows[0])
	}
}
