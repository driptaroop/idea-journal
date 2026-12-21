package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const base = "/api/v1"

type server struct {
	files        string
	secureCookie bool
	api.Unimplemented
	db        *sql.DB
	now       func() time.Time
	passwords chan struct{}
	attempts  loginAttempts
}

func New(db *sql.DB, assets fs.FS, dataDir string) (http.Handler, error) {
	return NewWithOptions(db, assets, dataDir, Options{})
}

type Options struct {
	SecureCookie bool
}

func NewWithOptions(db *sql.DB, assets fs.FS, dataDir string, opts Options) (http.Handler, error) {
	if err := api.Prepare(); err != nil {
		return nil, err
	}
	s := &server{db: db, now: func() time.Time { return time.Now().UTC() }, passwords: make(chan struct{}, 2)}
	s.secureCookie = opts.SecureCookie
	s.files = filepath.Join(dataDir, "uploads")
	if err := os.MkdirAll(s.files, 0700); err != nil {
		return nil, err
	}
	grants, err := api.AgentGrants()
	if err != nil {
		return nil, err
	}
	routes := chi.NewRouter()
	routes.Use(middleware.Recoverer, s.authorize)
	api.HandlerWithOptions(s, api.ChiServerOptions{BaseURL: base, BaseRouter: routes, Middlewares: []api.MiddlewareFunc{checkGrant(grants)},
		ErrorHandlerFunc: func(w http.ResponseWriter, r *http.Request, err error) {
			var missing *api.RequiredHeaderError
			if errors.As(err, &missing) && missing.ParamName == "If-Match" {
				fail(w, 428, "Supply the current revision in If-Match.")
				return
			}
			fail(w, 422, "Check the path, query and required headers.")
		}})
	mux := http.NewServeMux()
	mux.Handle(base+"/", http.NewCrossOriginProtection().Handler(routes))
	if assets != nil {
		files := http.FileServerFS(assets)
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != "GET" && r.Method != "HEAD" {
				http.Error(w, "Method not allowed", 405)
				return
			}
			switch r.URL.Path {
			case "/agents", "/changes", "/activity", "/compare", "/browse", "/about", "/trash", "/transfer":
				r.URL.Path = "/"
			}
			if strings.HasPrefix(r.URL.Path, "/ideas/") {
				r.URL.Path = "/"
			}
			if strings.HasSuffix(r.URL.Path, "/") && r.URL.Path != "/" && r.URL.Path != "/api/" {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			name := strings.TrimPrefix(r.URL.Path, "/")
			if strings.HasPrefix(name, "assets/") {
				if info, err := fs.Stat(assets, name); err == nil && info.Mode().IsRegular() {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
			}
			if typ, ok := compressedTypes[path.Ext(name)]; ok {
				w.Header().Set("Content-Type", typ)
				w.Header().Add("Vary", "Accept-Encoding")
				if r.Header.Get("Range") == "" && acceptsGzip(r.Header.Get("Accept-Encoding")) {
					if _, err := fs.Stat(assets, name+".gz"); err == nil {
						w.Header().Set("Content-Encoding", "gzip")
						r.URL.Path += ".gz"
					}
				}
			}
			files.ServeHTTP(w, r)
		})
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Referrer-Policy", "no-referrer")
		mux.ServeHTTP(w, r)
	}), nil
}

type failure api.Problem

func (e failure) Error() string { return e.Detail }

func problem(code int, msg string) failure {
	return failure{Title: http.StatusText(code), Status: code, Detail: msg}
}

func fail(w http.ResponseWriter, status int, msg string) { reply(w, 0, nil, problem(status, msg)) }

func reply(w http.ResponseWriter, status int, result any, err error) {
	if err != nil {
		var p failure
		if errors.Is(err, sql.ErrNoRows) {
			p = problem(404, "Record not found.")
		} else if !errors.As(err, &p) {
			log.Printf("request failed: %v", err)
			p = problem(500, "Could not complete the request.")
		}
		w.Header().Set("Content-Type", "application/problem+json")
		status, result = p.Status, p
	} else if status != 204 {
		w.Header().Set("Content-Type", "application/json")
	}
	w.WriteHeader(status)
	if status != 204 {
		if err := json.NewEncoder(w).Encode(result); err != nil {
			log.Printf("write response: %v", err)
		}
	}
}

func read(w http.ResponseWriter, r *http.Request, name string, into any) ([]byte, bool) {
	typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if typ != "application/json" {
		fail(w, 422, "Send a JSON request.")
		return nil, false
	}
	data, err := api.Decode(name, http.MaxBytesReader(w, r.Body, 2<<20), into)
	if err != nil {
		fail(w, 422, "Check the fields in your request.")
		return nil, false
	}
	return data, true
}

func transact(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// An upload can outlive its grant. Recheck under the same lock as
	// the write, after the request body has been received.
	if c, ok := ctx.Value(sessionKey{}).(session); ok && c.agent != nil {
		var exists bool
		if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM agent_tokens WHERE id=?)", c.agent.Id).Scan(&exists); err != nil {
			return err
		}
		if expires, e := c.agent.ExpiresAt.Get(); !exists || (e == nil && !time.Now().Before(expires)) {
			return problem(401, "Invalid or expired agent token.")
		}
	}
	if err = fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// Only negotiate precompressed build assets, never private API responses.
var compressedTypes = map[string]string{
	".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml", ".json": "application/json",
}

func acceptsGzip(header string) bool {
	for token := range strings.SplitSeq(header, ",") {
		encoding, params, err := mime.ParseMediaType(strings.TrimSpace(token))
		if err != nil || encoding != "gzip" {
			continue
		}
		q, ok := params["q"]
		if !ok {
			return true
		}
		weight, err := strconv.ParseFloat(q, 64)
		return err == nil && weight > 0 && weight <= 1
	}
	return false
}
