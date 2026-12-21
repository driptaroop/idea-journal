-- Retain only the time and broad chart category after permanent deletion.
CREATE TABLE anonymous_activity (occurred INTEGER NOT NULL, action TEXT NOT NULL);
CREATE INDEX anonymous_time ON anonymous_activity(occurred);
CREATE TABLE import_previews (
 id TEXT PRIMARY KEY NOT NULL,
 principal TEXT NOT NULL,
 expires INTEGER NOT NULL,
 snapshot BLOB NOT NULL,
 format TEXT NOT NULL,
 payload BLOB NOT NULL
);
PRAGMA user_version=5;
