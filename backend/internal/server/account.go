package server

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"errors"
	"net/http"
	"sync"
	"time"

	"example.com/idea-journal/internal/api"
	"golang.org/x/crypto/argon2"
)

const cookie = "idea_journal_session"
const lifetime = 24 * time.Hour

// Each installation has a single owner. Limit failed sign-ins across usernames
// and keep this short-lived counter independent of persistent sessions.
type loginAttempts struct {
	sync.Mutex
	until    time.Time
	failures int
}

func (a *loginAttempts) blocked(now time.Time) bool {
	a.Lock()
	defer a.Unlock()
	if !now.Before(a.until) {
		a.failures = 0
		a.until = now.Add(time.Minute)
	}
	return a.failures >= 10
}

func (a *loginAttempts) record(success bool) {
	a.Lock()
	defer a.Unlock()
	if success {
		a.failures = 0
	} else {
		a.failures++
	}
}

type sessionKey struct{}
type session struct {
	api.Session
	digest []byte
	agent  *api.AgentToken
}

func digest(token string) []byte { sum := sha256.Sum256([]byte(token)); return sum[:] }

func (s *server) authorize(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if len(r.Header.Values("Authorization")) > 0 {
			s.authenticateAgent(w, r, next)
			return
		}
		if r.URL.Path == base+"/setup" || (r.URL.Path == base+"/session" && r.Method == "POST") {
			next.ServeHTTP(w, r)
			return
		}
		token, err := r.Cookie(cookie)
		if err != nil {
			fail(w, 401, "Sign in to continue.")
			return
		}
		current := session{digest: digest(token.Value)}
		var expires int64
		err = s.db.QueryRowContext(r.Context(), "SELECT username,csrf,expires FROM sessions CROSS JOIN owner WHERE digest=? AND expires>?", current.digest, s.now().Unix()).Scan(&current.Username, &current.CsrfToken, &expires)
		if errors.Is(err, sql.ErrNoRows) {
			fail(w, 401, "Sign in to continue.")
			return
		}
		if err != nil {
			reply(w, 0, nil, err)
			return
		}
		current.ExpiresAt = time.Unix(expires, 0).UTC()
		if r.Method != "GET" && r.Method != "HEAD" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-CSRF-Token")), []byte(current.CsrfToken)) != 1 {
			fail(w, 403, "Refresh your session before saving.")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionKey{}, current)))
	})
}

func current(r *http.Request) session { return r.Context().Value(sessionKey{}).(session) }

func (s *server) GetSetup(w http.ResponseWriter, r *http.Request) {
	var state api.SetupState
	err := s.db.QueryRowContext(r.Context(), "SELECT NOT EXISTS(SELECT 1 FROM owner)").Scan(&state.SetupRequired)
	reply(w, 200, state, err)
}

func hash(password string, salt []byte) []byte {
	// Version 1 of the owner table uses Argon2id with a 64 MiB memory cost.
	return argon2.IDKey([]byte(password), salt, 3, 64*1024, 2, 32)
}

func (s *server) CreateOwner(w http.ResponseWriter, r *http.Request) { s.signIn(w, r, true) }

func (s *server) Login(w http.ResponseWriter, r *http.Request) { s.signIn(w, r, false) }

func (s *server) signIn(w http.ResponseWriter, r *http.Request, setup bool) {
	var creds api.Credentials
	if _, ok := read(w, r, "Credentials", &creds); !ok {
		return
	}
	// Bound concurrent memory use without holding the SQLite connection while hashing.
	select {
	case s.passwords <- struct{}{}:
		defer func() { <-s.passwords }()
	case <-r.Context().Done():
		return
	}
	var name string
	var salt, stored []byte
	err := s.db.QueryRowContext(r.Context(), "SELECT username,salt,hash FROM owner").Scan(&name, &salt, &stored)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		reply(w, 0, nil, err)
		return
	}
	if setup && err == nil {
		fail(w, 409, "An owner already exists.")
		return
	}
	if err != nil {
		salt = []byte(rand.Text())
	}
	if !setup && s.attempts.blocked(s.now()) {
		w.Header().Set("Retry-After", "60")
		fail(w, 429, "Too many sign-in attempts. Try again in one minute.")
		return
	}
	hashed := hash(*creds.Password, salt)
	if !setup && (subtle.ConstantTimeCompare(stored, hashed) != 1 || name != creds.Username) {
		s.attempts.record(false)
		fail(w, 401, "Incorrect username or password.")
		return
	}
	token := rand.Text()
	now := s.now().Truncate(time.Second)
	info := api.Session{Username: creds.Username, CsrfToken: rand.Text(), ExpiresAt: now.Add(lifetime)}
	status := 200
	err = transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if setup {
			status = 201
			result, err := tx.Exec("INSERT INTO owner VALUES(1,?,?,?) ON CONFLICT(id) DO NOTHING", creds.Username, salt, hashed)
			if err != nil {
				return err
			}
			if n, _ := result.RowsAffected(); n == 0 {
				return problem(409, "An owner already exists.")
			}
		}
		if _, err := tx.Exec("DELETE FROM sessions WHERE expires<=?", now.Unix()); err != nil {
			return err
		}
		result, err := tx.Exec("INSERT INTO sessions SELECT ?,?,? FROM owner WHERE hash=?", digest(token), info.CsrfToken, info.ExpiresAt.Unix(), hashed)
		if err != nil {
			return err
		}
		if n, _ := result.RowsAffected(); n != 1 {
			return problem(401, "Sign in again.")
		}
		return nil
	})
	if err == nil {
		s.attempts.record(true)
		s.setCookie(w, r, token, info.ExpiresAt, int(lifetime.Seconds()))
	}
	reply(w, status, info, err)
}

func (s *server) setCookie(w http.ResponseWriter, r *http.Request, token string, expires time.Time, age int) {
	http.SetCookie(w, &http.Cookie{Name: cookie, Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: s.secureCookie || r.TLS != nil, Expires: expires, MaxAge: age})
}

func (s *server) GetSession(w http.ResponseWriter, r *http.Request) {
	reply(w, 200, current(r).Session, nil)
}

func (s *server) Logout(w http.ResponseWriter, r *http.Request, _ api.LogoutParams) {
	_, err := s.db.ExecContext(r.Context(), "DELETE FROM sessions WHERE digest=?", current(r).digest)
	if err == nil {
		s.setCookie(w, r, "", time.Unix(1, 0), -1)
	}
	reply(w, 204, nil, err)
}

// ResetPassword is local-only. Revoke existing sessions in the same transaction.
func ResetPassword(db *sql.DB, password string) error {
	if password == "" {
		return errors.New("password cannot be empty")
	}
	salt := []byte(rand.Text())
	hashed := hash(password, salt)
	return transact(context.Background(), db, func(tx *sql.Tx) error {
		res, err := tx.Exec("UPDATE owner SET salt=?,hash=?", salt, hashed)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return errors.New("create an owner first")
		}
		_, err = tx.Exec("DELETE FROM sessions")
		return err
	})
}
