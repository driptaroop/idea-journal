package server

import (
	"database/sql"
	_ "embed"
	"fmt"
	"net/url"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

//go:embed 001.sql
var initial string

//go:embed 002.sql
var research string

//go:embed 003.sql
var evaluation string

//go:embed 004.sql
var agents string

//go:embed 005.sql
var resilience string

//go:embed 006.sql
var competitors string

// A Windows drive letter belongs in the URI path, never the authority.
func databaseURI(file string) string {
	if len(file) >= 3 && file[1] == ':' && file[2] == '/' {
		file = "/" + file
	}
	u := url.URL{Scheme: "file", Path: file}
	return u.String()
}

func Open(dir string) (*sql.DB, error) {
	path, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	if err = os.MkdirAll(path, 0700); err != nil {
		return nil, err
	}
	file := filepath.Join(path, "idea-journal.db")
	// Opening a fresh library beside an existing database would expose setup
	// on an installation that already has an owner.
	if _, err := os.Stat(file); os.IsNotExist(err) {
		files, err := os.ReadDir(path)
		if err != nil {
			return nil, err
		}
		for _, entry := range files {
			if filepath.Ext(entry.Name()) == ".db" {
				return nil, fmt.Errorf("existing database in %s: stop the server, back up the directory and rename the library database to idea-journal.db", path)
			}
		}
	}
	f, err := os.OpenFile(file, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = f.Close(); err != nil {
		return nil, err
	}
	uri := databaseURI(filepath.ToSlash(file))
	db, err := sql.Open("sqlite", uri+"?_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	// One writer per installation. All multi-statement changes share a transaction.
	db.SetMaxOpenConns(1)
	if err = migrate(db); err != nil {
		db.Close()
		return nil, fmt.Errorf("migrate: %w", err)
	}
	return db, nil
}

func migrate(db *sql.DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var v int
	if err = tx.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return err
	}
	switch v {
	case 0:
		if _, err = tx.Exec(initial); err != nil {
			return err
		}
		fallthrough
	case 1:
		if _, err = tx.Exec(research); err != nil {
			return err
		}
		fallthrough
	case 2:
		if _, err = tx.Exec(evaluation); err != nil {
			return err
		}
		fallthrough
	case 3:
		if _, err = tx.Exec(agents); err != nil {
			return err
		}
		fallthrough
	case 4:
		if _, err = tx.Exec(resilience); err != nil {
			return err
		}
		fallthrough
	case 5:
		if err = migrateCompetitors(tx); err != nil {
			return err
		}
	case 6:
	default:
		return fmt.Errorf("unsupported database version %d", v)
	}
	// Access the virtual table on every boot, including after a binary upgrade.
	if _, err = tx.Exec("SELECT rowid FROM search LIMIT 1"); err != nil {
		return err
	}
	return tx.Commit()
}
