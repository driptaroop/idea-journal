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
	"slices"
	"strconv"
	"strings"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

const maxImport = 128 << 20

type incoming struct {
	portable
	files map[uuid.UUID][]byte
	basic bool
}

func unpack(data []byte) ([]byte, map[uuid.UUID][]byte, error) {
	bad := problem(422, "Choose a valid library ZIP with library.json and files named by attachment ID.")
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) > 10001 {
		return nil, nil, bad
	}
	var manifest []byte
	files := map[uuid.UUID][]byte{}
	remaining := int64(2 * maxImport)
	for _, f := range z.File {
		var id uuid.UUID
		limit := int64(maxUpload)
		if f.Name == "library.json" {
			if manifest != nil {
				return nil, nil, bad
			}
			limit = maxImport
		} else {
			id, err = uuid.Parse(strings.TrimPrefix(f.Name, "files/"))
			if err != nil || f.Name != "files/"+id.String() || files[id] != nil {
				return nil, nil, bad
			}
		}
		limit = min(limit, remaining)
		if !f.Mode().IsRegular() || f.UncompressedSize64 > uint64(limit) {
			return nil, nil, bad
		}
		src, err := f.Open()
		if err != nil {
			return nil, nil, bad
		}
		b, err := io.ReadAll(io.LimitReader(src, limit+1))
		src.Close()
		if err != nil || int64(len(b)) > limit {
			return nil, nil, bad
		}
		remaining -= int64(len(b))
		if f.Name == "library.json" {
			manifest = b
		} else {
			files[id] = b
		}
	}
	if manifest == nil {
		return nil, nil, bad
	}
	return manifest, files, nil
}

func parseImport(format string, data []byte, id uuid.UUID, now time.Time, local portable) (incoming, error) {
	var in incoming
	var err error
	switch format {
	case "zip":
		data, in.files, err = unpack(data)
		if err != nil {
			return in, err
		}
	case "csv":
		in.basic = true
		in.Ideas, err = parseCSV(data, id, now, local)
		return in, err
	case "json":
	default:
		return in, problem(422, "Choose JSON, CSV or ZIP.")
	}
	reader := json.NewDecoder(bytes.NewReader(data))
	reader.DisallowUnknownFields()
	// Version 1 included an extra catalog. Every linked competitor was
	// also fully embedded in its Idea, including in selected exports.
	manifest := struct {
		*portable
		Legacy json.RawMessage `json:"alternatives"`
	}{portable: &in.portable}
	if reader.Decode(&manifest) != nil || reader.Decode(new(any)) != io.EOF || in.Ideas == nil ||
		(in.Version != 1 && in.Version != 2) || (in.Version == 2 && manifest.Legacy != nil) {
		return in, problem(422, "Choose a version 1 or 2 library export.")
	}
	if in.Version == 1 {
		for j, doc := range in.Ideas {
			// Leave invalid rows for the normal preview validation.
			if updated, err := localizeCompetition(doc); err == nil {
				in.Ideas[j] = updated
			}
		}
	}
	for _, h := range in.History {
		if !valid("Activity", h.Activity) || h.Decision != nil && (!valid("Decision", h.Decision) || h.Activity.IdeaId == nil || h.Decision.IdeaId != *h.Activity.IdeaId) {
			return in, problem(422, "Invalid activity history.")
		}
	}
	return in, nil
}
func valid(schema string, v any) bool {
	b, err := json.Marshal(v)
	if err != nil {
		return false
	}
	_, err = api.Decode(schema, bytes.NewReader(b), new(any))
	return err == nil
}

func parseCSV(data []byte, seed uuid.UUID, now time.Time, local portable) (documents, error) {
	reader := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))))
	reader.FieldsPerRecord = -1
	header, err := reader.Read()
	bad := problem(422, "Use a CSV header with title and optional id, summary, status, priority and favorite.")
	if err != nil || !slices.Contains(header, "title") {
		return nil, bad
	}
	for j, k := range header {
		if !slices.Contains(csvFields, k) || slices.Contains(header[:j], k) {
			return nil, bad
		}
	}
	existing := map[uuid.UUID]json.RawMessage{}
	for _, doc := range local.Ideas {
		var m metadata
		json.Unmarshal(doc, &m)
		existing[m.Id] = doc
	}
	out := documents{}
	for {
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, bad
		}
		if len(row) != len(header) {
			out = append(out, nil)
			continue
		}
		cells := map[string]string{}
		for j, k := range header {
			v := row[j]
			if strings.HasPrefix(v, "'") && csvSafe(v[1:]) == v {
				v = v[1:]
			}
			cells[k] = v
		}
		id := uuid.NewSHA1(seed, []byte(strconv.Itoa(len(out))))
		if cells["id"] != "" {
			id, err = uuid.Parse(cells["id"])
			if err != nil {
				out = append(out, nil)
				continue
			}
		}
		i := api.Idea{Id: id, Title: cells["title"], Revision: 1, Status: "initial", CreatedAt: now, UpdatedAt: now, LastWorkedAt: now, LatestActivityId: id, TagIds: api.Ids{}, ResearchTasks: api.ResearchTasks{}, Findings: []api.Finding{}, Sections: []api.Section{}, Competition: []api.CompetitionEntry{}, Attachments: []api.Attachment{}, Relationships: []api.Relationship{}, Observations: []api.Observation{}}
		if doc, ok := existing[id]; ok {
			if err = json.Unmarshal(doc, &i); err != nil {
				return nil, err
			}
		}
		i.Title = cells["title"]
		if v, ok := cells["summary"]; ok {
			if v != "" || i.Summary != nil {
				i.Summary = &v
			}
		}
		if v := cells["status"]; v != "" {
			i.Status = api.Status(v)
		}
		if v, ok := cells["priority"]; ok {
			i.Priority = nil
			if v != "" {
				p := api.Priority(v)
				i.Priority = &p
			}
		}
		if v := cells["favorite"]; v != "" {
			i.Favorite, err = strconv.ParseBool(v)
			if err != nil {
				out = append(out, nil)
				continue
			}
		}
		raw, err := json.Marshal(i)
		if err != nil {
			return nil, err
		}
		out = append(out, raw)
	}
	return out, nil
}

type metadata struct {
	Id          uuid.UUID
	Revision    int
	Title, Name string
}
type record struct {
	api.ImportRow
	doc     json.RawMessage
	current json.RawMessage
	schema  string
}

func (p portable) records() []record {
	var out []record
	for _, group := range []struct {
		kind, schema string
		docs         documents
	}{
		{"tag", "Tag", p.Tags}, {"template", "SectionTemplate", p.Templates}, {"view", "SavedView", p.Views}, {"idea", "Idea", p.Ideas},
	} {
		for j, doc := range group.docs {
			var m metadata
			json.Unmarshal(doc, &m)
			name := m.Name
			if group.kind == "idea" {
				name = m.Title
			}
			out = append(out, record{api.ImportRow{Key: fmt.Sprintf("%s-%d", group.kind, j+1), Resource: group.kind, Id: &m.Id, Message: &name, Outcome: "new"}, doc, nil, group.schema})
		}
	}
	return out
}
func (r *record) reject(outcome api.ImportRowOutcome, msg string) {
	r.Outcome = outcome
	if *r.Message != "" {
		msg = *r.Message + " · " + msg
	}
	r.Message = &msg
}

func (in incoming) plan(local portable) []record {
	rows := in.records()
	present := map[uuid.UUID]string{}
	current := map[uuid.UUID]record{}
	names := map[string]uuid.UUID{}
	for _, r := range local.records() {
		current[*r.Id] = r
		present[*r.Id] = r.Resource
		if r.Resource == "tag" {
			names[fold(*r.Message)] = *r.Id
		}
	}
	seen := map[uuid.UUID]bool{}
	for j := range rows {
		r := &rows[j]
		id := *r.Id
		old, ok := current[id]
		if _, err := api.Decode(r.schema, bytes.NewReader(r.doc), new(any)); err != nil || id == uuid.Nil || seen[id] || ok && old.Resource != r.Resource {
			r.reject("invalid", "Invalid record or duplicate ID")
			continue
		}
		seen[id] = true
		if r.Resource == "tag" {
			name := fold(*r.Message)
			if other, found := names[name]; found && other != id {
				r.reject("invalid", "Tag name already used with a different ID")
				continue
			}
			names[name] = id
		}
		present[id] = r.Resource
		if ok {
			r.current = old.doc
			r.Outcome = "existing"
			if fields := differences(old.doc, r.doc); len(fields) != 0 {
				r.ChangedFields = &fields
				r.Outcome = "conflict"
			}
		}
	}
	// A referenced Idea can itself have failed validation. Propagate that
	// result before the user commits any of the otherwise valid rows.
	linked := map[uuid.UUID][]int{}
	var unavailable []uuid.UUID
	for j := range rows {
		r := &rows[j]
		if r.Outcome == "invalid" {
			continue
		}
		if r.Resource == "view" {
			var v api.SavedView
			json.Unmarshal(r.doc, &v)
			for _, id := range append(value(v.Filters.Tag, nil), value(v.Filters.ExcludeTag, nil)...) {
				if present[id] != "tag" {
					r.reject("missing_reference", "Unknown filter tag")
					break
				}
			}
		}
		if r.Resource != "idea" {
			continue
		}
		var i, old api.Idea
		if json.Unmarshal(r.doc, &i) != nil || !consistentChildren(&i, present) {
			r.reject("invalid", "Invalid Idea")
			if r.current == nil {
				unavailable = append(unavailable, *r.Id)
			}
			continue
		}
		if r.current != nil {
			json.Unmarshal(r.current, &old)
		}
		if reason := in.references(i, old, present); reason != "" {
			r.reject("missing_reference", reason)
			if r.current == nil {
				unavailable = append(unavailable, *r.Id)
			}
			continue
		}
		for _, edge := range i.Relationships {
			peer := edge.IdeaId
			if peer == i.Id {
				peer = edge.TargetId
			}
			linked[peer] = append(linked[peer], j)
		}
	}
	for len(unavailable) > 0 {
		id := unavailable[0]
		unavailable = unavailable[1:]
		for _, j := range linked[id] {
			r := &rows[j]
			if r.Outcome == "missing_reference" {
				continue
			}
			r.reject("missing_reference", "A related Idea cannot be imported")
			if r.current == nil {
				unavailable = append(unavailable, *r.Id)
			}
		}
	}
	return rows
}

// Every child must belong to this Idea. A copy remaps these identifiers
// together, so even different child kinds must not reuse one identifier.
func consistentChildren(i *api.Idea, roots map[uuid.UUID]string) bool {
	seen := map[uuid.UUID]bool{}
	accept := func(id, parent uuid.UUID) bool {
		if id == uuid.Nil || seen[id] || roots[id] != "" || parent != i.Id {
			return false
		}
		seen[id] = true
		return true
	}
	for _, v := range i.ResearchTasks {
		if !accept(v.Id, i.Id) {
			return false
		}
	}
	for _, v := range i.Sections {
		if !accept(v.Id, v.IdeaId) {
			return false
		}
	}
	for _, v := range i.Observations {
		if !accept(v.Id, v.IdeaId) {
			return false
		}
	}
	for _, v := range i.Competition {
		if !accept(v.Id, v.IdeaId) {
			return false
		}
	}
	for _, v := range i.Findings {
		if !accept(v.Id, v.IdeaId) {
			return false
		}
	}
	for _, v := range i.Relationships {
		if !accept(v.Id, i.Id) {
			return false
		}
	}
	for _, v := range i.Attachments {
		if !accept(v.Id, v.IdeaId) {
			return false
		}
		if v.Filename != nil && (v.Url != nil || *v.Filename == "" || strings.ContainsAny(*v.Filename, "/\\\r\n\x00")) {
			return false
		}
	}
	return true
}

func (in incoming) references(i, old api.Idea, present map[uuid.UUID]string) string {
	for _, id := range i.TagIds {
		if present[id] != "tag" {
			return "Unknown tag"
		}
	}
	for _, v := range i.Sections {
		if v.TemplateId != nil && present[*v.TemplateId] != "template" {
			return "Unknown template"
		}
	}
	for _, v := range i.Relationships {
		if v.IdeaId == v.TargetId || v.IdeaId != i.Id && v.TargetId != i.Id || present[v.IdeaId] != "idea" || present[v.TargetId] != "idea" {
			return "Unknown relationship endpoint"
		}
	}
	for _, a := range i.Attachments {
		if a.Filename == nil {
			if a.Url == nil {
				return "Missing attachment link"
			}
			continue
		}
		if in.files == nil {
			prior, _ := attachments.find(&old, a.Id)
			if prior == nil || prior.Filename == nil || value(prior.Bytes, -1) != value(a.Bytes, -2) || value(prior.MediaType, "") != value(a.MediaType, "") {
				return "Missing attachment bytes. Use ZIP."
			}
		} else {
			data, ok := in.files[a.Id]
			if !ok || len(data) != value(a.Bytes, -1) || uploadType(data[:min(len(data), 512)]) != value(a.MediaType, "") {
				return "Missing or inconsistent attachment file"
			}
		}
	}
	if err := deriveResearch(&i); err != nil {
		return err.Error()
	}
	return ""
}

func principal(r *http.Request) string {
	if a := current(r).agent; a != nil {
		return a.Id.String()
	}
	return "owner"
}
func fingerprint(p portable) []byte { raw, _ := json.Marshal(p); return digest(string(raw)) }

func (s *server) PreviewImport(w http.ResponseWriter, r *http.Request, p api.PreviewImportParams) {
	r.Body = http.MaxBytesReader(w, r.Body, maxImport+(1<<20))
	if r.ParseMultipartForm(1<<20) != nil || r.MultipartForm == nil {
		fail(w, 422, "Send one import file up to 128 MiB.")
		return
	}
	form := r.MultipartForm
	defer form.RemoveAll()
	if len(form.File) != 1 || len(form.File["file"]) != 1 || len(form.Value["format"]) != 1 || form.File["file"][0].Size > maxImport {
		fail(w, 422, "Choose a file and format.")
		return
	}
	format := form.Value["format"][0]
	f, err := form.File["file"][0].Open()
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	defer f.Close()
	data, err := io.ReadAll(f)
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	s.create(w, r, p.IdempotencyKey, 201, append([]byte(format+"\n"), data...), func(tx *sql.Tx) (any, error) {
		now := s.now().Truncate(time.Second)
		preview := api.Preview{Id: uuid.New(), ExpiresAt: now.Add(30 * time.Minute), Rows: []api.ImportRow{}}
		local, err := snapshot(tx, nil)
		if err != nil {
			return nil, err
		}
		in, err := parseImport(format, data, preview.Id, now, local)
		if err != nil {
			return nil, err
		}
		for _, v := range in.plan(local) {
			preview.Rows = append(preview.Rows, v.ImportRow)
		}
		if _, err = tx.Exec("DELETE FROM import_previews WHERE expires<=?", now.Unix()); err != nil {
			return nil, err
		}
		var used int64
		if err = tx.QueryRow("SELECT coalesce(sum(length(payload)),0) FROM import_previews").Scan(&used); err != nil {
			return nil, err
		}
		if used+int64(len(data)) > 4*maxImport {
			return nil, problem(409, "Pending previews are full. Finish an import or wait 30 minutes.")
		}
		_, err = tx.Exec("INSERT INTO import_previews VALUES(?,?,?,?,?,?)", preview.Id, principal(r), preview.ExpiresAt.Unix(), fingerprint(local), format, data)
		return preview, err
	})
}
