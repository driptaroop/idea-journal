-- Unlinked records have no Idea to inherit them. Preserve them for manual
-- recovery outside the live catalog, without exposing them in new exports.
CREATE TABLE retired_competitors AS
SELECT document FROM catalog WHERE kind='alternative' AND id NOT IN (
  SELECT entry.value->'alternative'->>'id'
  FROM ideas, json_each(ideas.document, '$.competition') AS entry
  WHERE entry.value->'alternative'->>'id' IS NOT NULL
);

CREATE TABLE catalog_v6 (
  kind TEXT NOT NULL CHECK (kind IN ('template','view')),
  id TEXT NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document)),
  PRIMARY KEY (kind, id)
);
INSERT INTO catalog_v6 SELECT kind,id,document FROM catalog WHERE kind != 'alternative';
DROP TABLE catalog;
ALTER TABLE catalog_v6 RENAME TO catalog;
PRAGMA user_version=6;
