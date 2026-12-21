package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func value[T any](p *T, fallback T) T {
	if p != nil {
		return *p
	}
	return fallback
}

func pageBounds(w http.ResponseWriter, p, n *int) (int, int, bool) {
	page, size := value(p, 1), value(n, 30)
	if page < 1 || size < 1 || size > 100 || page-1 > int(^uint(0)>>1)/size {
		fail(w, 422, "Check the page and size.")
		return 0, 0, false
	}
	return page, size, true
}

type filters struct {
	conditions []string
	args       []any
}

func (f *filters) add(expr string, args ...any) {
	f.conditions = append(f.conditions, expr)
	f.args = append(f.args, args...)
}

func (f *filters) in(column string, options any) {
	data, _ := json.Marshal(options)
	if string(data) != "null" {
		f.add(column+" IN (SELECT value FROM json_each(?))", string(data))
	}
}

func validOptions[T interface{ Valid() bool }](v []T) bool {
	for _, item := range v {
		if !item.Valid() {
			return false
		}
	}
	return true
}

func (s *server) ListIdeas(w http.ResponseWriter, r *http.Request, p api.ListIdeasParams) {
	page, size, ok := pageBounds(w, p.Page, p.Size)
	if !ok {
		return
	}
	if !validOptions(value(p.Status, nil)) || !validOptions(value(p.Priority, nil)) || !validOptions(value(p.Purpose, nil)) {
		fail(w, 422, "Check the selected filters.")
		return
	}
	result := api.IdeaSummaryPage{Page: page, Size: size, Items: []api.IdeaSummary{}}
	now := s.now()
	f := filters{}
	f.add("(document->>'trashedAt' IS NOT NULL)=?", value(p.Trashed, false))
	f.in("document->>'status'", p.Status)
	f.in("document->>'priority'", p.Priority)
	if p.Purpose != nil {
		data, _ := json.Marshal(p.Purpose)
		f.add("EXISTS (SELECT 1 FROM json_each(document,'$.purpose') WHERE value IN (SELECT value FROM json_each(?)))", string(data))
	}
	if p.Favorite != nil {
		f.add("document->>'favorite'=?", *p.Favorite)
	}
	if p.Q != nil && *p.Q == "" {
		fail(w, 422, "Enter search text.")
		return
	}
	if p.HasReviewDate != nil {
		f.add("(document->>'reviewDate' IS NOT NULL)=?", *p.HasReviewDate)
	}
	reviewClock := now
	if p.TimeZone != nil {
		loc, err := time.LoadLocation(*p.TimeZone)
		if err != nil || *p.TimeZone == "" || *p.TimeZone == "Local" || len(*p.TimeZone) > 128 {
			fail(w, 422, "Choose a valid time zone.")
			return
		}
		reviewClock = now.In(loc)
	}
	if p.ReviewDue != nil {
		f.add("coalesce(document->>'reviewDate' <= ?,0)=?", reviewClock.Format(time.DateOnly), *p.ReviewDue)
	}
	if p.UntouchedDays != nil {
		if *p.UntouchedDays < 1 {
			fail(w, 422, "Choose a positive inactivity period.")
			return
		}
		f.add("julianday(document->>'lastWorkedAt')<=julianday(?)-?", now.Format(time.RFC3339Nano), *p.UntouchedDays)
	}
	for _, bound := range []struct {
		expr string
		t    *time.Time
	}{
		{"julianday(document->>'createdAt')>=", p.CreatedFrom}, {"julianday(document->>'createdAt')<", p.CreatedUntil},
		{"julianday(document->>'updatedAt')>=", p.UpdatedFrom}, {"julianday(document->>'updatedAt')<", p.UpdatedUntil},
	} {
		if bound.t != nil {
			f.add(bound.expr+"julianday(?)", bound.t.Format(time.RFC3339Nano))
		}
	}
	if p.HasMockup != nil {
		f.add("EXISTS (SELECT 1 FROM json_each(document,'$.attachments') WHERE value->>'mockup'=1)=?", *p.HasMockup)
	}
	if p.HasResearch != nil {
		f.add("(json_array_length(document,'$.findings')+json_array_length(document,'$.sections')+json_array_length(document,'$.observations')>0)=?", *p.HasResearch)
	}
	if p.HasCompetition != nil {
		f.add("(json_array_length(document,'$.competition')>0)=?", *p.HasCompetition)
	}
	if p.ResearchedFrom != nil {
		f.add("julianday(document->>'researchedAt')>=julianday(?)", p.ResearchedFrom.Format(time.RFC3339Nano))
	}
	if p.ResearchedUntil != nil {
		f.add("julianday(document->>'researchedAt')<julianday(?)", p.ResearchedUntil.Format(time.RFC3339Nano))
	}
	if p.MonthlySearchesMin != nil {
		f.add("document->>'monthlySearches'>=?", *p.MonthlySearchesMin)
	}
	if p.MonthlySearchesMax != nil {
		f.add("document->>'monthlySearches'<=?", *p.MonthlySearchesMax)
	}
	if p.Unseen != nil {
		f.add("document->>'unseen'=?", *p.Unseen)
	}
	for _, bound := range []struct {
		field    string
		min, max *int
	}{
		{"interest", p.InterestMin, p.InterestMax},
		{"severity", p.SeverityMin, p.SeverityMax},
		{"feasibility", p.FeasibilityMin, p.FeasibilityMax},
		{"impact", p.ImpactMin, p.ImpactMax},
		{"confidence", p.ConfidenceMin, p.ConfidenceMax},
		{"effort", p.EffortMin, p.EffortMax},
	} {
		if value(bound.min, 1) < 1 || value(bound.max, 5) > 5 || value(bound.min, 1) > value(bound.max, 5) {
			fail(w, 422, "Choose an increasing score range from 1 to 5.")
			return
		}
		expr := "json_extract(document,'$.scores." + bound.field + "')"
		if bound.min != nil {
			f.add(expr+">=?", *bound.min)
		}
		if bound.max != nil {
			f.add(expr+"<=?", *bound.max)
		}
	}
	if p.TagMatch != nil && *p.TagMatch != "any" && *p.TagMatch != "all" {
		fail(w, 422, "Choose any or all tags.")
		return
	}
	if p.Tag != nil {
		data, _ := json.Marshal(p.Tag)
		clause := "SELECT value FROM json_each(?)"
		if value(p.TagMatch, "all") == "all" {
			f.add("NOT EXISTS ("+clause+" EXCEPT SELECT tag FROM idea_tags WHERE idea=ideas.id)", string(data))
		} else {
			f.add("EXISTS (SELECT 1 FROM idea_tags WHERE idea=ideas.id AND tag IN ("+clause+"))", string(data))
		}
	}
	if p.ExcludeTag != nil {
		data, _ := json.Marshal(p.ExcludeTag)
		f.add("NOT EXISTS (SELECT 1 FROM idea_tags WHERE idea=ideas.id AND tag IN (SELECT value FROM json_each(?)))", string(data))
	}
	from := " FROM ideas"
	hit := "NULL,NULL"
	if p.Q != nil {
		words := strings.FieldsFunc(*p.Q, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) })
		if len(words) == 0 {
			f.add("0")
		} else {
			for i, word := range words {
				words[i] = `"` + word + `"*`
			}
			from += " JOIN search ON search.idea=ideas.id"
			f.add("search MATCH ?", strings.Join(words, " AND "))
			hit = "snippet(search,1,'[',']','…',14),snippet(search,2,'[',']','…',14)"
		}
	}
	sort := value(p.Sort, "updatedAt")
	column := map[api.ListIdeasParamsSort]string{
		"manual":          "position",
		"title":           "document->>'title' COLLATE NOCASE",
		"priority":        "CASE document->>'priority' WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 WHEN 'urgent' THEN 4 END",
		"createdAt":       "document->>'createdAt'",
		"updatedAt":       "document->>'updatedAt'",
		"lastWorkedAt":    "document->>'lastWorkedAt'",
		"edits30d":        "edits",
		"researchedAt":    "document->>'researchedAt'",
		"monthlySearches": "document->>'monthlySearches'",
		"interest":        "json_extract(document,'$.scores.interest')",
		"severity":        "json_extract(document,'$.scores.severity')",
		"confidence":      "json_extract(document,'$.scores.confidence')",
		"effort":          "json_extract(document,'$.scores.effort')",
		"feasibility":     "json_extract(document,'$.scores.feasibility')",
		"impact":          "json_extract(document,'$.scores.impact')",
	}[sort]
	order := value(p.Order, "desc")
	if column == "" || (order != "asc" && order != "desc") {
		fail(w, 422, "Check the sort order.")
		return
	}
	from += " WHERE " + strings.Join(f.conditions, " AND ")
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if err := tx.QueryRow("SELECT revision FROM library").Scan(&result.OrderRevision); err != nil {
			return err
		}
		if err := tx.QueryRow("SELECT count(*)"+from, f.args...).Scan(&result.Total); err != nil {
			return err
		}
		args := append([]any{now.AddDate(0, 0, -30).Unix()}, f.args...)
		query := "SELECT document,(" + editsQuery + ") AS edits," + hit + from +
			" ORDER BY " + column + " " + string(order) + " NULLS LAST,ideas.id LIMIT ? OFFSET ?"
		rows, err := tx.Query(query, append(args, size, (page-1)*size)...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var doc string
			var title, content sql.NullString
			var count int
			if err = rows.Scan(&doc, &count, &title, &content); err != nil {
				return err
			}
			var item api.IdeaSummary
			if err = json.Unmarshal([]byte(doc), &item); err != nil {
				return err
			}
			item.Edits30d = count
			if title.Valid {
				matches := []api.SearchMatch{}
				for _, m := range []api.SearchMatch{{Field: "title", Excerpt: title.String}, {Field: "content", Excerpt: content.String}} {
					if strings.Contains(m.Excerpt, "[") {
						matches = append(matches, m)
					}
				}
				item.Matches = &matches
			}
			result.Items = append(result.Items, item)
		}
		return rows.Err()
	})
	reply(w, 200, result, err)
}

func (s *server) ListDecisions(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.ListDecisionsParams) {
	page, size, ok := pageBounds(w, p.Page, p.Size)
	if !ok {
		return
	}
	out := api.DecisionPage{Page: page, Size: size, Items: []api.Decision{}}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if _, err := loadIdea(tx, id); err != nil {
			return err
		}
		const from = " FROM events WHERE idea=? AND decision IS NOT NULL"
		if err := tx.QueryRow("SELECT count(*)"+from, id).Scan(&out.Total); err != nil {
			return err
		}
		rows, err := tx.Query("SELECT decision"+from+" ORDER BY rowid LIMIT ? OFFSET ?", id, size, (page-1)*size)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d api.Decision
			var data string
			if err = rows.Scan(&data); err != nil {
				return err
			}
			if err = json.Unmarshal([]byte(data), &d); err != nil {
				return err
			}
			out.Items = append(out.Items, d)
		}
		return rows.Err()
	})
	reply(w, 200, out, err)
}

func (s *server) MoveIdea(w http.ResponseWriter, r *http.Request, id uuid.UUID, p api.MoveIdeaParams) {
	var move api.MoveIdea
	if _, ok := read(w, r, "MoveIdea", &move); !ok {
		return
	}
	if id == move.AnchorId {
		fail(w, 422, "Choose a different anchor.")
		return
	}
	var revision int
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if err := tx.QueryRow("SELECT revision FROM library").Scan(&revision); err != nil {
			return err
		}
		if err := match(p.IfMatch, revision); err != nil {
			return err
		}
		var start, target int
		const get = "SELECT position FROM ideas WHERE id=? AND document->>'trashedAt' IS NULL"
		if err := tx.QueryRow(get, id).Scan(&start); err != nil {
			return err
		}
		if err := tx.QueryRow(get, move.AnchorId).Scan(&target); err != nil {
			return err
		}
		if start < target {
			target--
		}
		if move.Placement == "after" {
			target++
		}
		if target == start {
			return nil
		}
		shift := 1
		if start < target {
			shift = -1
		}
		if _, err := tx.Exec("UPDATE ideas SET position=position+? WHERE position BETWEEN ? AND ?", shift, min(start, target), max(start, target)); err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE ideas SET position=? WHERE id=?", target, id); err != nil {
			return err
		}
		if err := change(r, "moved", "idea", id, "position").record(tx, uuid.New(), &id, s.now(), "moved", nil); err != nil {
			return err
		}
		return tx.QueryRow("UPDATE library SET revision=revision+1 RETURNING revision").Scan(&revision)
	})
	reply(w, 200, revision, err)
}
