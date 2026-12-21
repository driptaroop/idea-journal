package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func TestReleaseAssets(t *testing.T) {
	assets := fstest.MapFS{
		"index.html":          {Data: []byte("shell")},
		"assets/app-v1.js":    {Data: []byte("js")},
		"assets/app-v1.js.gz": {Data: []byte("precompressed")},
	}
	h, err := New(nil, assets, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	get := func(url, encoding string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, url, nil)
		r.Header.Set("Accept-Encoding", encoding)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, encoding := range []string{"br, gzip", "GZip;q=0.5"} {
		w := get("/assets/app-v1.js", encoding)
		if w.Body.String() != "precompressed" || w.Header().Get("Content-Encoding") != "gzip" || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") || !strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
			t.Fatal(w.Header(), w.Body.String())
		}
	}
	for _, encoding := range []string{"", "br", "gzip;q=0, br", "gzip;q=invalid"} {
		w := get("/assets/app-v1.js", encoding)
		if w.Body.String() != "js" || w.Header().Get("Content-Encoding") != "" || w.Header().Get("Vary") != "Accept-Encoding" {
			t.Fatal(w.Header())
		}
	}
	w := get("/ideas/abc", "gzip")
	if w.Body.String() != "shell" || w.Header().Get("Cache-Control") != "no-cache" || !strings.Contains(w.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'") || w.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal(w.Header())
	}
	w = get(base+"/ideas", "gzip")
	if w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Encoding") != "" {
		t.Fatal(w.Code, w.Header())
	}
}

func TestProxyCookie(t *testing.T) {
	for _, secure := range []bool{false, true} {
		s := server{secureCookie: secure}
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "http://localhost/", nil)
		r.Header.Set("X-Forwarded-Proto", "https")
		s.setCookie(w, r, "test", time.Now().Add(time.Hour), 3600)
		cookies := w.Result().Cookies()
		if len(cookies) != 1 || cookies[0].Secure != secure || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteStrictMode {
			t.Fatal(cookies)
		}
	}
}

func TestDatabaseURI(t *testing.T) {
	for path, want := range map[string]string{
		"C:/Local Data/#1/idea-journal.db": "file:///C:/Local%20Data/%231/idea-journal.db",
		"/data/idea-journal.db":            "file:///data/idea-journal.db",
	} {
		if got := databaseURI(path); got != want {
			t.Errorf("%s: got %s, want %s", path, got, want)
		}
	}
}

func TestExistingLibraryNeedsExplicitRename(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "previous.db"), nil, 0600); err != nil {
		t.Fatal(err)
	}
	if db, err := Open(dir); err == nil {
		db.Close()
		t.Fatal("created another database beside an existing library")
	}
	if _, err := os.Stat(filepath.Join(dir, "idea-journal.db")); !os.IsNotExist(err) {
		t.Fatal("unexpected database file")
	}
}
