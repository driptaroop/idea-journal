package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"example.com/idea-journal/internal/api"
	"github.com/google/uuid"
)

func taskSummary(before, after api.ResearchTasks) string {
	old := map[uuid.UUID]int{}
	for j, t := range before {
		old[t.Id] = j
	}
	var changes []string
	for _, t := range after {
		index, found := old[t.Id]
		switch {
		case !found:
			changes = append(changes, "Added "+t.Title)
		case before[index].Title != t.Title:
			changes = append(changes, "Renamed "+before[index].Title+" to "+t.Title)
		case t.Done != before[index].Done:
			if t.Done {
				changes = append(changes, "Completed "+t.Title)
			} else {
				changes = append(changes, "Reopened "+t.Title)
			}
		}
		delete(old, t.Id)
	}
	for _, j := range old {
		changes = append(changes, "Removed "+before[j].Title)
	}
	if len(changes) == 0 {
		return "Updated research checklist"
	}
	return strings.Join(changes, ", ")
}

const eventColumns = "e.id,e.idea,e.occurred,e.actor_kind,e.actor_name,e.verb,e.resource,e.resource_id,e.fields,coalesce(t.summary,(SELECT document->>'title' FROM ideas WHERE id=e.idea))"

func readActivity(rows *sql.Rows) (api.Activity, error) {
	var event api.Activity
	var stamp int64
	var fields string
	err := rows.Scan(&event.Id, &event.IdeaId, &stamp, &event.Actor.Kind, &event.Actor.Name, &event.Action, &event.Resource, &event.ResourceId, &fields, &event.Summary)
	if err != nil {
		return event, err
	}
	event.OccurredAt = time.Unix(stamp, 0).UTC()
	return event, json.Unmarshal([]byte(fields), &event.ChangedFields)
}

func (s *server) ListActivity(w http.ResponseWriter, r *http.Request, p api.ListActivityParams) {
	page, size, ok := pageBounds(w, p.Page, p.Size)
	if !ok {
		return
	}
	out := api.ActivityPage{Items: []api.Activity{}, Page: page, Size: size}
	from := " FROM events e LEFT JOIN task_history t ON e.id=t.event WHERE 1=1"
	var args []any
	if p.IdeaId != nil {
		from += " AND e.idea=?"
		args = append(args, *p.IdeaId)
	}
	if p.Since != nil {
		from += " AND e.occurred>=?"
		stamp := p.Since.Unix()
		if p.Since.Nanosecond() > 0 {
			stamp++
		}
		args = append(args, stamp)
	}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if err := tx.QueryRow("SELECT count(*)"+from, args...).Scan(&out.Total); err != nil {
			return err
		}
		rows, err := tx.Query("SELECT "+eventColumns+from+" ORDER BY e.occurred DESC,e.rowid DESC LIMIT ? OFFSET ?", append(args, size, (page-1)*size)...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			event, err := readActivity(rows)
			if err != nil {
				return err
			}
			out.Items = append(out.Items, event)
		}
		return rows.Err()
	})
	reply(w, 200, out, err)
}

func (s *server) ListUpdates(w http.ResponseWriter, r *http.Request, p api.ListUpdatesParams) {
	page, size, ok := pageBounds(w, p.Page, p.Size)
	if !ok {
		return
	}
	out := api.UpdateGroupPage{Page: page, Size: size, Items: []api.UpdateGroup{}}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		const pending = " FROM events e JOIN ideas i ON i.id=e.idea WHERE e.unseen=1 AND i.document->>'trashedAt' IS NULL"
		if err := tx.QueryRow("SELECT count(DISTINCT e.idea),count(*)"+pending).Scan(&out.Total, &out.TotalEdits); err != nil {
			return err
		}
		// Page by Idea first so no group is cut in half.
		rows, err := tx.Query("SELECT i.id,i.document->>'title',i.document->>'icon'"+pending+" GROUP BY i.id ORDER BY max(e.seq) DESC LIMIT ? OFFSET ?", size, (page-1)*size)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var group api.UpdateGroup
			if err = rows.Scan(&group.IdeaId, &group.Title, &group.Icon); err != nil {
				return err
			}
			out.Items = append(out.Items, group)
		}
		if err = rows.Err(); err != nil {
			return err
		}
		for i := range out.Items {
			group := &out.Items[i]
			changes, err := tx.Query("SELECT "+eventColumns+" FROM events e LEFT JOIN task_history t ON t.event=e.id WHERE e.idea=? AND e.unseen=1 ORDER BY e.seq DESC", group.IdeaId)
			if err != nil {
				return err
			}
			for changes.Next() {
				event, err := readActivity(changes)
				if err != nil {
					changes.Close()
					return err
				}
				group.Activities = append(group.Activities, event)
			}
			if err = changes.Err(); err != nil {
				return err
			}
			group.UnseenCount = len(group.Activities)
			group.Through = group.Activities[0].Id
			group.LatestAt = group.Activities[0].OccurredAt
		}
		return nil
	})
	reply(w, 200, out, err)
}

func (s *server) AcknowledgeUpdates(w http.ResponseWriter, r *http.Request, id uuid.UUID, _ api.AcknowledgeUpdatesParams) {
	var input api.SeenThrough
	if _, ok := read(w, r, "SeenThrough", &input); !ok {
		return
	}
	err := transact(r.Context(), s.db, func(tx *sql.Tx) error {
		if _, err := loadIdea(tx, id); err != nil {
			return err
		}
		var seq int64
		err := tx.QueryRow("SELECT seq FROM events WHERE id=? AND idea=?", input.Through, id).Scan(&seq)
		if err == sql.ErrNoRows {
			return problem(409, "This activity is not a snapshot of this Idea.")
		}
		if err != nil {
			return err
		}
		// Sequence, not wall time, orders concurrent saves within the same second.
		if _, err = tx.Exec("UPDATE events SET unseen=0 WHERE idea=? AND unseen=1 AND seq<=?", id, seq); err != nil {
			return err
		}
		_, err = tx.Exec("UPDATE ideas SET document=json_set(document,'$.unseen',json('false')) WHERE id=? AND document->>'unseen'=1 AND NOT EXISTS (SELECT 1 FROM events WHERE idea=? AND unseen=1)", id, id)
		return err
	})
	reply(w, 204, nil, err)
}

func allocate[T any](items *[]T, n int) { *items = make([]T, n) }

func (s *server) GetActivitySummary(w http.ResponseWriter, r *http.Request, p api.GetActivitySummaryParams) {
	days := int(value(p.Days, 7))
	zone := value(p.TimeZone, "UTC")
	loc, err := time.LoadLocation(zone)
	if err != nil || zone == "Local" || zone == "" || len(zone) > 128 || (days != 7 && days != 14) {
		fail(w, 422, "Choose 7 or 14 days and a valid time zone.")
		return
	}
	now := s.now().In(loc)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	start := today.AddDate(0, 0, 1-days)
	out := api.ActivitySummary{TimeZone: zone}
	allocate(&out.Days, days)
	allocate(&out.ByStatus, 0)
	index := map[string]int{}
	for j := range out.Days {
		day := start.AddDate(0, 0, j)
		out.Days[j].Date.Time = day
		index[day.Format(time.DateOnly)] = j
	}
	err = transact(r.Context(), s.db, func(tx *sql.Tx) error {
		rows, err := tx.Query("SELECT occurred,action FROM (SELECT occurred,action FROM events UNION ALL SELECT occurred,action FROM anonymous_activity) WHERE occurred>=? AND occurred<? AND action IN ('created','edited','status','research','attachment','trashed')", start.Unix(), today.AddDate(0, 0, 1).Unix())
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var stamp int64
			var action string
			if err = rows.Scan(&stamp, &action); err != nil {
				return err
			}
			day := &out.Days[index[time.Unix(stamp, 0).In(loc).Format(time.DateOnly)]]
			switch action {
			case "created":
				day.Created++
			case "trashed":
				day.Deleted++
			default:
				day.Edited++
			}
		}
		if err = rows.Err(); err != nil {
			return err
		}
		groups, err := tx.Query("SELECT document->>'status',count(*) FROM ideas WHERE document->>'trashedAt' IS NULL GROUP BY 1 ORDER BY 1")
		if err != nil {
			return err
		}
		defer groups.Close()
		for groups.Next() {
			out.ByStatus = append(out.ByStatus, struct {
				Count  int        `json:"count"`
				Status api.Status `json:"status"`
			}{})
			group := &out.ByStatus[len(out.ByStatus)-1]
			if err = groups.Scan(&group.Status, &group.Count); err != nil {
				return err
			}
		}
		return groups.Err()
	})
	reply(w, 200, out, err)
}
