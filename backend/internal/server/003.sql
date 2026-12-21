-- Widen the existing catalog constraint in the same migration transaction.
CREATE TABLE catalog_v3 (
  kind TEXT NOT NULL CHECK (kind IN ('template','alternative','view')),
  id TEXT NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document)),
  PRIMARY KEY (kind, id)
);
INSERT INTO catalog_v3 SELECT kind,id,document FROM catalog;
DROP TABLE catalog;
ALTER TABLE catalog_v3 RENAME TO catalog;
PRAGMA user_version = 3;
