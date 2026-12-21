-- Shared records have independent revisions. Per-Idea assessments and
-- editable copies of template content stay in the Idea document.
CREATE TABLE catalog (
  kind TEXT NOT NULL CHECK (kind IN ('template','alternative')),
  id TEXT NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document)),
  PRIMARY KEY (kind, id)
);
CREATE TABLE task_history (event TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE, summary TEXT NOT NULL);
PRAGMA user_version = 2;
