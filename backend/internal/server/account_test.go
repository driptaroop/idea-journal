package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const credentials = `{"username":"Tester","password":"one test password"}`

type client struct {
	db      *sql.DB
	handler http.Handler
	cookie  *http.Cookie
	csrf    string
}

func start(t *testing.T, dir string) *client {
	t.Helper()
	db, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	h, err := New(db, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	return &client{db: db, handler: h}
}

func (c *client) send(method, path, body string, headers ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "https://localhost"+base+path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if c.cookie != nil {
		r.AddCookie(c.cookie)
	}
	r.Header.Set("X-CSRF-Token", c.csrf)
	for i := 0; i < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	c.handler.ServeHTTP(w, r)
	return w
}

func (c *client) check(t *testing.T, code int, method, path, body string, headers ...string) string {
	t.Helper()
	w := c.send(method, path, body, headers...)
	if w.Code != code {
		t.Fatalf("%s %s: got %d, want %d: %s", method, path, w.Code, code, w.Body.String())
	}
	if (code == 201 && path == "/setup") || (code == 200 && path == "/session" && method == "POST") {
		var info struct{ CsrfToken string }
		if err := json.Unmarshal(w.Body.Bytes(), &info); err != nil {
			t.Fatal(err)
		}
		c.csrf = info.CsrfToken
		c.cookie = w.Result().Cookies()[0]
		if !c.cookie.HttpOnly || !c.cookie.Secure || c.cookie.SameSite != http.SameSiteStrictMode || c.csrf == "" {
			t.Fatal("missing session protections")
		}
	}
	return w.Body.String()
}

func TestOwner(t *testing.T) {
	dir := t.TempDir()
	c := start(t, dir)
	c.check(t, 401, "GET", "/ideas", "")
	c.check(t, 403, "POST", "/setup", credentials, "Sec-Fetch-Site", "cross-site")
	c.check(t, 422, "POST", "/setup", `{"username":"x"}`)
	c.check(t, 422, "POST", "/setup", `{"username":"x","password":"","extra":true}`)
	c.check(t, 201, "POST", "/setup", credentials)
	c.check(t, 409, "POST", "/setup", credentials)
	c.check(t, 200, "GET", "/session", "")
	c.check(t, 403, "DELETE", "/session", "", "X-CSRF-Token", "wrong")
	c.check(t, 403, "POST", "/ideas", `{"title":"demo"}`, "X-CSRF-Token", "")
	c.check(t, 204, "DELETE", "/session", "")
	c.check(t, 401, "GET", "/session", "")
	c.db.Close()
	c = start(t, dir)
	c.check(t, 409, "POST", "/setup", credentials)
	c.check(t, 401, "POST", "/session", strings.Replace(credentials, "one", "wrong", 1))
	c.check(t, 200, "POST", "/session", credentials)
	if _, err := c.db.Exec("UPDATE sessions SET expires=0"); err != nil {
		t.Fatal(err)
	}
	c.check(t, 401, "GET", "/session", "")
	c.check(t, 200, "POST", "/session", credentials)
	if err := ResetPassword(c.db, "replacement"); err != nil {
		t.Fatal(err)
	}
	c.check(t, 401, "GET", "/session", "")
	c.check(t, 401, "POST", "/session", credentials)
	c.check(t, 200, "POST", "/session", `{"username":"Tester","password":"replacement"}`)
}

func TestSignInThrottle(t *testing.T) {
	var a loginAttempts
	now := time.Now()
	for range 10 {
		if a.blocked(now) {
			t.Fatal("blocked prematurely")
		}
		a.record(false)
	}
	if !a.blocked(now) || a.blocked(now.Add(time.Minute)) {
		t.Fatal("unexpected cooldown")
	}
}

func TestConcurrentSetup(t *testing.T) {
	dir := t.TempDir()
	a, b := start(t, dir), start(t, dir)
	results := make(chan int, 2)
	for _, c := range []*client{a, b} {
		go func() { results <- c.send("POST", "/setup", credentials).Code }()
	}
	codes := map[int]int{}
	for range 2 {
		codes[<-results]++
	}
	if codes[201] != 1 || codes[409] != 1 {
		t.Fatal(codes)
	}
}
