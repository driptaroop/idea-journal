package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestChiRoutesMatchContract(t *testing.T) {
	data, err := os.ReadFile("../../../build/contract/openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Servers []struct{ URL string }
		Paths   map[string]map[string]json.RawMessage
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	if len(spec.Servers) != 1 || spec.Servers[0].URL != "/api/v1" {
		t.Fatalf("unexpected API base: %v", spec.Servers)
	}
	base := spec.Servers[0].URL
	expected := make(map[string]bool)
	for path, item := range spec.Paths {
		for method := range item {
			switch method {
			case "get", "put", "post", "delete", "options", "head", "patch", "trace":
				expected[strings.ToUpper(method)+" "+base+path] = true
			}
		}
	}
	count := len(expected)
	if count == 0 {
		t.Fatal("empty API contract")
	}

	router := chi.NewRouter()
	HandlerFromMuxWithBaseURL(Unimplemented{}, router, base)
	err = chi.Walk(router, func(method, path string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		key := method + " " + path
		if !expected[key] {
			t.Errorf("unexpected route: %s", key)
		}
		delete(expected, key)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for missing := range expected {
		t.Errorf("missing route: %s", missing)
	}
	t.Logf("checked %d operations across %d paths", count, len(spec.Paths))
}

// Capture the request after routing, header binding and strict JSON decoding.
type editRecorder struct {
	StrictServerInterface
	request EditIdeaRequestObject
}

func (s *editRecorder) EditIdea(_ context.Context, req EditIdeaRequestObject) (EditIdeaResponseObject, error) {
	s.request = req
	return EditIdea200JSONResponse{}, nil
}

func TestEditIdeaReviewDate(t *testing.T) {
	const id = "741569f6-3553-4f4a-a559-2736b1903ef0"
	for _, tc := range []struct {
		name, body      string
		specified, null bool
	}{
		{"preserve", `{"title":"Revised"}`, false, false},
		{"clear", `{"reviewDate":null}`, true, true},
		{"schedule", `{"reviewDate":"2027-01-02"}`, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := &editRecorder{}
			handler := HandlerFromMuxWithBaseURL(NewStrictHandler(server, nil), chi.NewRouter(), "/api/v1")
			req := httptest.NewRequest(http.MethodPatch, "/api/v1/ideas/"+id, strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("If-Match", `"3"`)
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			got := server.request
			if res.Code != http.StatusOK || got.Body == nil || got.IdeaId.String() != id || got.Params.IfMatch != `"3"` {
				t.Fatalf("unexpected binding: status %d, response %s, request %+v", res.Code, res.Body, got)
			}
			date := got.Body.ReviewDate
			if date.IsSpecified() != tc.specified || date.IsNull() != tc.null {
				t.Fatalf("unexpected reviewDate: %v", date)
			}
			if tc.specified && !tc.null && date.MustGet().Time.Format("2006-01-02") != "2027-01-02" {
				t.Fatalf("wrong calendar date: %v", date)
			}
		})
	}
}
