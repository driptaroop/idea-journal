package server

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

const tokenPrefix = "idea_journal_"

func actor(r *http.Request) api.Actor {
	c := current(r)
	if c.agent != nil {
		return api.Actor{Kind: "agent", Name: c.agent.Name}
	}
	return api.Actor{Kind: "owner", Name: c.Username}
}

// Authentication precedes parameter binding. A supplied bearer credential
// never falls back to a possibly more powerful browser session.
func (s *server) authenticateAgent(w http.ResponseWriter, r *http.Request, next http.Handler) {
	headers := r.Header.Values("Authorization")
	scheme, secret, ok := strings.Cut(headers[0], " ")
	if len(headers) != 1 || !ok || !strings.EqualFold(scheme, "Bearer") || !strings.HasPrefix(secret, tokenPrefix) {
		fail(w, 401, "Invalid agent token.")
		return
	}
	var token api.AgentToken
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var doc string
		err := tx.QueryRow("SELECT document FROM agent_tokens WHERE digest=?", digest(secret)).Scan(&doc)
		if err == sql.ErrNoRows {
			return problem(401, "Invalid agent token.")
		}
		if err != nil {
			return err
		}
		if err = json.Unmarshal([]byte(doc), &token); err != nil {
			return err
		}
		now := s.now()
		if expires, err := token.ExpiresAt.Get(); err == nil && !now.Before(expires) {
			return problem(401, "Expired agent token.")
		}
		_, err = tx.Exec("UPDATE agent_tokens SET document=json_set(document,'$.lastUsedAt',?) WHERE id=?", now.Format(time.RFC3339Nano), token.Id)
		return err
	})
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	ctx := context.WithValue(r.Context(), sessionKey{}, session{agent: &token})
	next.ServeHTTP(w, r.WithContext(ctx))
}

// Handler middleware runs after Chi selects the exact route. Deny by default.
func checkGrant(grants map[string][]api.Permission) api.MiddlewareFunc {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if c, ok := r.Context().Value(sessionKey{}).(session); ok && c.agent != nil {
				pattern := chi.RouteContext(r.Context()).RoutePattern()
				required := grants[r.Method+" "+strings.TrimPrefix(pattern, base)]
				if !slices.ContainsFunc(required, func(p api.Permission) bool { return slices.Contains(c.agent.Permissions, p) }) {
					fail(w, 403, "This agent does not have permission for this operation.")
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func (s *server) IssueToken(w http.ResponseWriter, r *http.Request, _ api.IssueTokenParams) {
	var input api.IssueToken
	if _, ok := read(w, r, "IssueToken", &input); !ok {
		return
	}
	now := s.now()
	if expires, err := input.ExpiresAt.Get(); err == nil && !expires.After(now) {
		fail(w, 422, "Choose a future expiration.")
		return
	}
	token := api.AgentToken{Id: uuid.New(), Revision: 1, Name: strings.TrimSpace(input.Name), CreatedAt: now, ExpiresAt: input.ExpiresAt, Permissions: value(input.Permissions, []api.Permission{"read"})}
	// Issuance deliberately bypasses the idempotency response cache.
	secret := tokenPrefix + rand.Text() + rand.Text()
	doc, err := json.Marshal(token)
	if err != nil {
		reply(w, 0, nil, err)
		return
	}
	err = transact(r.Context(), s.db, func(tx *sql.Tx) error {
		res, err := tx.Exec("INSERT INTO agent_tokens VALUES(?,?,?,?) ON CONFLICT(folded) DO NOTHING", token.Id, fold(token.Name), digest(secret), string(doc))
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return problem(409, "Choose a different token name.")
		}
		return nil
	})
	reply(w, 201, api.IssuedToken{Token: token, Secret: secret}, err)
}

func (s *server) ListTokens(w http.ResponseWriter, r *http.Request, p api.ListTokensParams) {
	page, size, ok := pageBounds(w, p.Page, p.Size)
	if !ok {
		return
	}
	out := api.AgentTokenPage{Page: page, Size: size, Items: []api.AgentToken{}}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if err := tx.QueryRow("SELECT count(*) FROM agent_tokens").Scan(&out.Total); err != nil {
			return err
		}
		rows, err := tx.Query("SELECT document FROM agent_tokens ORDER BY rowid DESC LIMIT ? OFFSET ?", size, (page-1)*size)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var doc string
			var token api.AgentToken
			if err = rows.Scan(&doc); err != nil {
				return err
			}
			if err = json.Unmarshal([]byte(doc), &token); err != nil {
				return err
			}
			out.Items = append(out.Items, token)
		}
		return rows.Err()
	})
	reply(w, 200, out, err)
}

func (s *server) RevokeToken(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.RevokeTokenParams) {
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		var revision int
		if err := tx.QueryRow("SELECT document->>'revision' FROM agent_tokens WHERE id=?", id).Scan(&revision); err != nil {
			return err
		}
		if err := match(p.IfMatch, revision); err != nil {
			return err
		}
		_, err := tx.Exec("DELETE FROM agent_tokens WHERE id=?", id)
		return err
	})
	reply(w, 204, nil, err)
}
