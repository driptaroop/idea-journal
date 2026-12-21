CREATE TABLE owner (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  username TEXT NOT NULL,
  salt BLOB NOT NULL,
  hash BLOB NOT NULL
);
CREATE TABLE sessions (
  digest BLOB PRIMARY KEY NOT NULL,
  csrf TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  folded TEXT NOT NULL UNIQUE,
  color TEXT,
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE library (revision INTEGER NOT NULL);
INSERT INTO library VALUES (1);
CREATE TABLE ideas (
  id TEXT PRIMARY KEY NOT NULL,
  position INTEGER NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document))
);
CREATE INDEX manual_order ON ideas(position);
CREATE TABLE idea_tags (
  idea TEXT REFERENCES ideas(id) ON DELETE CASCADE,
  tag TEXT REFERENCES tags(id),
  PRIMARY KEY (idea, tag)
);
CREATE INDEX tagged_ideas ON idea_tags(tag);
CREATE TABLE events (
  id TEXT PRIMARY KEY NOT NULL,
  idea TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  occurred INTEGER NOT NULL,
  action TEXT NOT NULL,
  decision TEXT
);
CREATE INDEX idea_events ON events(idea, occurred);
CREATE VIRTUAL TABLE search USING fts5(idea UNINDEXED, title, content);
CREATE TABLE requests (
  key TEXT PRIMARY KEY NOT NULL,
  digest BLOB NOT NULL,
  response TEXT NOT NULL
);
PRAGMA user_version = 1;
