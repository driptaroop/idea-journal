package server

import (
	"bytes"
	"database/sql"
	"encoding/json"
)

const legacyAlternativeKey = `"alternative"`

// Old Ideas already hold the complete competitor snapshot. Keep the local
// entry's ID, revision, sources and assessment, including for trashed Ideas.
func localizeCompetition(data json.RawMessage) (json.RawMessage, error) {
	if !bytes.Contains(data, []byte(legacyAlternativeKey)) {
		return data, nil
	}
	var doc patch
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, err
	}
	if doc["competition"] == nil {
		return data, nil
	}
	var entries []patch
	if err := json.Unmarshal(doc["competition"], &entries); err != nil {
		return nil, err
	}
	for _, entry := range entries {
		raw, ok := entry["alternative"]
		if !ok {
			continue
		}
		var details patch
		if err := json.Unmarshal(raw, &details); err != nil {
			return nil, err
		}
		for _, k := range []string{"name", "website", "pricing", "description"} {
			if v, ok := details[k]; ok {
				entry[k] = v
			}
		}
		delete(entry, "alternative")
	}
	updated, err := json.Marshal(entries)
	if err != nil {
		return nil, err
	}
	doc["competition"] = updated
	return json.Marshal(doc)
}

// Migrate cached Idea responses too, so retrying a status change or restore
// never returns the old API shape. The indexed searchable text is unchanged.
func migrateCompetitors(tx *sql.Tx) error {
	if _, err := tx.Exec(competitors); err != nil {
		return err
	}
	for _, target := range []struct{ table, field string }{{"ideas", "document"}, {"requests", "response"}} {
		rows, err := tx.Query("SELECT rowid, "+target.field+" FROM "+target.table+" WHERE instr("+target.field+", ?) > 0 ORDER BY rowid", legacyAlternativeKey)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id int64
			var raw string
			if err := rows.Scan(&id, &raw); err != nil {
				return err
			}
			data, err := localizeCompetition([]byte(raw))
			if err != nil {
				return err
			}
			if string(data) != raw {
				if _, err := tx.Exec("UPDATE "+target.table+" SET "+target.field+"=? WHERE rowid=?", string(data), id); err != nil {
					return err
				}
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}
	}
	return nil
}
