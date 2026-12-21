CREATE TABLE agent_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  folded TEXT UNIQUE NOT NULL,
  digest BLOB UNIQUE NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document))
);

-- Preserve the event order even for edits in the same second. Global changes
-- (e.g. creating a template) don't need a synthetic parent Idea.
CREATE TABLE events_v4 (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  idea TEXT REFERENCES ideas(id) ON DELETE CASCADE,
  occurred INTEGER NOT NULL,
  action TEXT NOT NULL,
  decision TEXT,
  actor_kind TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  fields TEXT NOT NULL CHECK(json_valid(fields)),
  verb TEXT NOT NULL,
  unseen INTEGER NOT NULL DEFAULT 0
);
INSERT INTO events_v4
SELECT e.rowid,e.id,e.idea,e.occurred,e.action,e.decision,'owner',o.username,
       'idea',e.idea,CASE WHEN t.event IS NULL THEN '[]' ELSE '["researchTasks"]' END,e.action,0
FROM events e CROSS JOIN owner o LEFT JOIN task_history t ON t.event=e.id ORDER BY e.rowid;
CREATE TEMP TABLE saved_tasks AS SELECT * FROM task_history;
DROP TABLE task_history;
DROP TABLE events;
ALTER TABLE events_v4 RENAME TO events;
CREATE INDEX idea_events ON events(idea,occurred);
CREATE INDEX recent_events ON events(occurred,seq);
CREATE INDEX pending_events ON events(idea,seq) WHERE unseen=1;
CREATE TABLE task_history (event TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE, summary TEXT NOT NULL);
INSERT INTO task_history SELECT * FROM saved_tasks;
DROP TABLE saved_tasks;
PRAGMA user_version=4;
