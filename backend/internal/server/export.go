package server

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

// Explicit allowlist. No installation settings, sessions, tokens or request caches.
type historyEntry struct {
	Activity api.Activity  `json:"activity"`
	Category string        `json:"category"`
	Decision *api.Decision `json:"decision,omitempty"`
}
type documents = []json.RawMessage
type portable struct {
	Version   int            `json:"version"`
	Ideas     documents      `json:"ideas"`
	Tags      documents      `json:"tags"`
	Templates documents      `json:"templates"`
	Views     documents      `json:"views"`
	History   []historyEntry `json:"history"`
}

func snapshot(tx *sql.Tx, ids *[]uuid.UUID) (portable, error) {
	p := portable{Version: 2, Ideas: documents{}, Tags: documents{}, Templates: documents{}, Views: documents{}, History: []historyEntry{}}
	shared := map[uuid.UUID]bool{}
	rows, err := tx.Query("SELECT id,document FROM ideas ORDER BY position,id")
	if err != nil {
		return p, err
	}
	defer rows.Close()
	include := func(id uuid.UUID) bool { return ids == nil || slices.Contains(*ids, id) }
	for rows.Next() {
		var id uuid.UUID
		var doc string
		if err = rows.Scan(&id, &doc); err != nil {
			return p, err
		}
		if include(id) {
			if ids != nil {
				var idea api.Idea
				if err = json.Unmarshal([]byte(doc), &idea); err != nil {
					return p, err
				}
				for _, tag := range idea.TagIds {
					shared[tag] = true
				}
				for _, v := range idea.Sections {
					if v.TemplateId != nil {
						shared[*v.TemplateId] = true
					}
				}
				idea.Relationships = slices.DeleteFunc(idea.Relationships, func(edge api.Relationship) bool { return !include(edge.IdeaId) || !include(edge.TargetId) })
				raw, err := json.Marshal(idea)
				if err != nil {
					return p, err
				}
				doc = string(raw)
			}
			p.Ideas = append(p.Ideas, json.RawMessage(doc))
		}
	}
	if err = rows.Err(); err != nil {
		return p, err
	}
	if ids != nil && len(*ids) != len(p.Ideas) {
		return p, problem(422, "Choose existing Ideas.")
	}
	rows, err = tx.Query(tagQuery + " ORDER BY id")
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		t, err := scanTag(rows)
		if err != nil {
			return p, err
		}
		if ids != nil && !shared[t.Id] {
			continue
		}
		raw, err := json.Marshal(t)
		if err != nil {
			return p, err
		}
		p.Tags = append(p.Tags, raw)
	}
	if err = rows.Err(); err != nil {
		return p, err
	}
	rows, err = tx.Query("SELECT kind,id,document FROM catalog ORDER BY id")
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		var k, doc string
		var id uuid.UUID
		if err = rows.Scan(&k, &id, &doc); err != nil {
			return p, err
		}
		if ids != nil && !shared[id] {
			continue
		}
		switch k {
		case "template":
			p.Templates = append(p.Templates, json.RawMessage(doc))
		case "view":
			if ids == nil {
				p.Views = append(p.Views, json.RawMessage(doc))
			}
		}
	}
	if err = rows.Err(); err != nil {
		return p, err
	}
	rows, err = tx.Query("SELECT e.id,e.idea,e.occurred,e.actor_kind,e.actor_name,e.verb,e.resource,e.resource_id,e.fields,t.summary,e.action,e.decision FROM events e LEFT JOIN task_history t ON t.event=e.id ORDER BY e.seq")
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		var h historyEntry
		e := &h.Activity
		var stamp int64
		var fields string
		var note *string
		if err = rows.Scan(&e.Id, &e.IdeaId, &stamp, &e.Actor.Kind, &e.Actor.Name, &e.Action, &e.Resource, &e.ResourceId, &fields, &e.Summary, &h.Category, &note); err != nil {
			return p, err
		}
		if ids != nil && (e.IdeaId == nil || !include(*e.IdeaId)) {
			continue
		}
		e.OccurredAt = time.Unix(stamp, 0).UTC()
		if err = json.Unmarshal([]byte(fields), &e.ChangedFields); err != nil {
			return p, err
		}
		if note != nil {
			if err = json.Unmarshal([]byte(*note), &h.Decision); err != nil {
				return p, err
			}
		}
		p.History = append(p.History, h)
	}
	return p, rows.Err()
}

func (s *server) ExportData(w http.ResponseWriter, r *http.Request, _ api.ExportDataParams) {
	var opts api.ExportOptions
	if _, ok := read(w, r, "ExportOptions", &opts); !ok {
		return
	}
	if opts.Format == "markdown" && (opts.IdeaIds == nil || len(*opts.IdeaIds) != 1) {
		fail(w, 422, "Choose one Idea for Markdown.")
		return
	}
	if opts.Format == "zip" && opts.IdeaIds != nil {
		fail(w, 422, "ZIP includes the whole library.")
		return
	}
	var buf bytes.Buffer
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		p, err := snapshot(tx, opts.IdeaIds)
		if err != nil {
			return err
		}
		switch opts.Format {
		case "json":
			return json.NewEncoder(&buf).Encode(p)
		case "zip":
			return s.bundle(&buf, p)
		case "csv":
			cw := csv.NewWriter(&buf)
			if err = cw.Write(csvFields); err != nil {
				return err
			}
			for _, doc := range p.Ideas {
				var i api.Idea
				if err = json.Unmarshal(doc, &i); err != nil {
					return err
				}
				if err = cw.Write([]string{i.Id.String(), csvSafe(i.Title), csvSafe(value(i.Summary, "")), string(i.Status), string(value(i.Priority, "")), strconv.FormatBool(i.Favorite)}); err != nil {
					return err
				}
			}
			cw.Flush()
			return cw.Error()
		case "markdown":
			var i api.Idea
			if err = json.Unmarshal(p.Ideas[0], &i); err != nil {
				return err
			}
			markdown(&buf, i, p.History)
		}
		return nil
	})
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	typ := map[api.ExportOptionsFormat]string{"json": "application/json", "zip": "application/zip", "csv": "text/csv", "markdown": "text/markdown"}
	ext := string(opts.Format)
	if ext == "markdown" {
		ext = "md"
	}
	w.Header().Set("Content-Type", typ[opts.Format])
	w.Header().Set("Content-Disposition", "attachment; filename=library."+ext)
	w.Write(buf.Bytes())
}

var csvFields = []string{"id", "title", "summary", "status", "priority", "favorite"}

func csvSafe(v string) string {
	if strings.HasPrefix(v, "'") || strings.ContainsAny(leading(v), "=+-@\t\r\n") {
		return "'" + v
	}
	return v
}
func leading(v string) string { v = strings.TrimLeft(v, " "); return v[:min(len(v), 1)] }

func markdown(w io.Writer, i api.Idea, history []historyEntry) {
	fmt.Fprintf(w, "# %s\n\n%s · %s\n\n", i.Title, i.Status, value(i.Summary, ""))
	sources := func(list *[]api.Source) {
		for _, s := range value(list, nil) {
			fmt.Fprintf(w, "- %s %s %s\n", value(s.Name, ""), value(s.Url, ""), value(s.Quote, ""))
		}
	}
	sources(i.Sources)
	section := func(label string, body *string) {
		if body != nil {
			fmt.Fprintf(w, "\n## %s\n\n%s\n", label, *body)
		}
	}
	section("Description", i.Description)
	section("Problem", i.Problem)
	section("Audience", i.Audience)
	section("Solution", i.Solution)
	section("Gap", i.Gap)
	section("Differentiation", i.Differentiation)
	section("Risks", i.Risks)
	section("Reasons to build", i.WhyBuild)
	section("Reasons to reconsider", i.WhyNotBuild)
	section("Notes", i.Notes)
	metrics := func(items *[]api.Metric) {
		for _, m := range value(items, nil) {
			fmt.Fprintf(w, "- %s · %g %s %s %s", m.Label, m.Value, m.Unit, value(m.Currency, ""), value(m.Period, ""))
			if m.AsOf != nil {
				fmt.Fprintf(w, " · %s", m.AsOf.String())
			}
			fmt.Fprintln(w)
			if m.Source != nil {
				sources(&[]api.Source{*m.Source})
			}
		}
	}
	for _, s := range i.Sections {
		fmt.Fprintf(w, "\n## %s\n\n%s\n", s.Name, value(s.Content, ""))
		metrics(s.Metrics)
	}
	for _, f := range i.Findings {
		fmt.Fprintf(w, "\n### %s · %s\n\n%s\n\n%s\n", value(f.Title, "Finding"), f.Actor.Name, f.Content, value(f.Assessment, ""))
		if f.Topic != nil {
			fmt.Fprintf(w, "Topic · %s\n", *f.Topic)
		}
		metrics(f.Metrics)
		sources(f.Sources)
	}
	for _, a := range i.Competition {
		fmt.Fprintf(w, "\n## %s\n", a.Name)
		for _, field := range []struct{ label, text string }{
			{"Website", value(a.Website, "")}, {"Description", value(a.Description, "")},
			{"Pricing", value(a.Pricing, "")}, {"Strengths", value(a.Strengths, "")},
			{"Weaknesses", value(a.Weaknesses, "")}, {"Differentiation", value(a.Differentiation, "")},
			{"Notes", value(a.Notes, "")},
		} {
			if field.text != "" {
				fmt.Fprintf(w, "\n**%s** %s\n", field.label, field.text)
			}
		}
		sources(a.Sources)
	}
	for _, o := range i.Observations {
		fmt.Fprintf(w, "\n- %s · %s · %d searches/month · %s\n", o.Keyword, o.Geography, o.MonthlySearches, o.ObservedOn.String())
		if o.Source != nil {
			sources(&[]api.Source{*o.Source})
		}
	}
	for _, a := range i.Attachments {
		fmt.Fprintf(w, "\n- %s %s\n", value(a.Filename, value(a.Url, "")), value(a.Caption, ""))
	}
	for _, t := range i.ResearchTasks {
		mark := " "
		if t.Done {
			mark = "x"
		}
		fmt.Fprintf(w, "\n- [%s] %s\n", mark, t.Title)
	}
	for _, h := range history {
		if d := h.Decision; d != nil {
			note, _ := d.Note.Get()
			fmt.Fprintf(w, "\n- %s · %s · %s\n", d.ChangedAt.Format(time.DateOnly), d.Status, note)
		}
	}
}

func (s *server) bundle(w io.Writer, p portable) error {
	z := zip.NewWriter(w)
	manifest, err := z.Create("library.json")
	if err != nil {
		return err
	}
	if err = json.NewEncoder(manifest).Encode(p); err != nil {
		return err
	}
	for _, doc := range p.Ideas {
		var i api.Idea
		if err = json.Unmarshal(doc, &i); err != nil {
			return err
		}
		for _, a := range i.Attachments {
			if a.Filename == nil {
				continue
			}
			part, err := z.Create("files/" + a.Id.String())
			if err != nil {
				return err
			}
			f, err := os.Open(filepath.Join(s.files, a.Id.String()))
			if err != nil {
				return problem(409, "An attachment is missing. Check the uploads directory.")
			}
			_, err = io.Copy(part, f)
			f.Close()
			if err != nil {
				return err
			}
		}
	}
	return z.Close()
}
