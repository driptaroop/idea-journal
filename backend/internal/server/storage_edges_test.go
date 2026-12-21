package server

import (
	"bytes"
	"mime/multipart"
	"os"
	"path/filepath"
	"testing"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func TestAttachmentValidationAndStorageLoss(t *testing.T) {
	dir := t.TempDir()
	c := start(t, dir)
	c.check(t, 201, "POST", "/setup", credentials)
	i := decode[api.Idea](t, c.check(t, 201, "POST", "/ideas", `{"title":"Uploads"}`, "Idempotency-Key", uuid.NewString()))
	path := "/ideas/" + i.Id.String() + "/attachments"
	c.check(t, 422, "POST", path, "", "Idempotency-Key", uuid.NewString())
	upload := func(status int, filename string, fields ...string) string {
		t.Helper()
		var b bytes.Buffer
		writer := multipart.NewWriter(&b)
		for j := 0; j < len(fields); j += 2 {
			if err := writer.WriteField(fields[j], fields[j+1]); err != nil {
				t.Fatal(err)
			}
		}
		if filename != "" {
			file, err := writer.CreateFormFile("file", filename)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = file.Write([]byte("First draft")); err != nil {
				t.Fatal(err)
			}
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		return c.check(t, status, "POST", path, b.String(), "Content-Type", writer.FormDataContentType(), "Idempotency-Key", uuid.NewString())
	}
	upload(422, "", "caption", "No file")
	upload(422, "..")
	upload(422, "upload.txt", "mockup", "maybe")
	upload(422, "upload.txt", "findingId", "missing")
	upload(422, "upload.txt", "caption", "one", "caption", "two")
	upload(422, "upload.txt", "unknown", "ignored?")
	files := filepath.Join(dir, "uploads")
	if list, err := os.ReadDir(files); err != nil || len(list) != 0 {
		t.Fatal("rejected uploads left files", list, err)
	}
	a := decode[api.Attachment](t, upload(201, "receipt.txt", "caption", "Study notes", "mockup", "false"))
	if value(a.Caption, "") != "Study notes" {
		t.Fatal("caption did not persist")
	}
	if err := os.Remove(filepath.Join(files, a.Id.String())); err != nil {
		t.Fatal(err)
	}
	c.check(t, 404, "GET", path+"/"+a.Id.String()+"/content", "")
	c.check(t, 409, "POST", "/exports", `{"format":"zip"}`, "Idempotency-Key", uuid.NewString())
	// A missing file must not prevent recovery of the rest of the library.
	c.check(t, 200, "POST", "/exports", `{"format":"json"}`, "Idempotency-Key", uuid.NewString())
	if uploadType([]byte("\x00\x00\x00\x20ftypavif")) != "image/avif" {
		t.Fatal("AVIF not detected")
	}
}

func TestPasswordRecoveryInvalidatesBothSessions(t *testing.T) {
	c := start(t, t.TempDir())
	if ResetPassword(c.db, "unused") == nil {
		t.Fatal("created an owner via password reset")
	}
	c.check(t, 201, "POST", "/setup", credentials)
	second := client{handler: c.handler}
	second.check(t, 200, "POST", "/session", credentials)
	if ResetPassword(c.db, "") == nil {
		t.Fatal("accepted empty password")
	}
	c.check(t, 200, "GET", "/session", "")
	if err := ResetPassword(c.db, "new test password"); err != nil {
		t.Fatal(err)
	}
	c.check(t, 401, "GET", "/session", "")
	second.check(t, 401, "GET", "/session", "")
	c.check(t, 401, "POST", "/session", credentials)
	second.check(t, 200, "POST", "/session", `{"username":"Tester","password":"new test password"}`)
}

func TestTagMergeAndDeletePreserveViewFilters(t *testing.T) {
	c := start(t, t.TempDir())
	c.check(t, 201, "POST", "/setup", credentials)
	create := func(path, body string) string {
		return c.check(t, 201, "POST", path, body, "Idempotency-Key", uuid.NewString())
	}
	first := decode[api.Tag](t, create("/tags", `{"name":"Travel"}`))
	second := decode[api.Tag](t, create("/tags", `{"name":"Trip"}`))
	a, b := first.Id.String(), second.Id.String()
	path := "/tags/" + a
	c.check(t, 409, "PATCH", path, `{"name":"trip"}`, "If-Match", `"1"`)
	c.check(t, 412, "PATCH", path, `{"color":null}`, "If-Match", `"2"`)
	tinted := decode[api.Tag](t, c.check(t, 200, "PATCH", path, `{"color":"#010203"}`, "If-Match", `"1"`))
	if value(tinted.Color, "") != "#010203" {
		t.Fatal(tinted)
	}
	view := decode[api.SavedView](t, create("/views", `{"name":"Stay home","filters":{"excludeTag":["`+a+`"]}}`))
	get := func() api.SavedView {
		return decode[api.SavedView](t, c.check(t, 200, "GET", "/views/"+view.Id.String(), ""))
	}
	merge := func(code int, to, rev string) {
		t.Helper()
		c.check(t, code, "POST", path+"/merge?confirm=permanent", `{"destinationId":"`+to+`","destinationRevision":`+rev+`}`, "If-Match", `"2"`, "Idempotency-Key", uuid.NewString())
	}
	merge(422, a, "2")
	merge(412, b, "9")
	if get().Revision != 1 {
		t.Fatal("failed merge mutated saved view")
	}
	merge(200, b, "1")
	changed := get()
	if ids := value(changed.Filters.ExcludeTag, nil); len(ids) != 1 || ids[0] != second.Id || changed.Revision != 2 {
		t.Fatal(changed)
	}
	c.check(t, 412, "DELETE", "/tags/"+b+"?confirm=permanent", "", "If-Match", `"1"`)
	c.check(t, 204, "DELETE", "/tags/"+b+"?confirm=permanent", "", "If-Match", `"2"`)
	if got := get(); got.Filters.ExcludeTag != nil || got.Revision != 3 {
		t.Fatal("orphaned exclusion", got)
	}
}
