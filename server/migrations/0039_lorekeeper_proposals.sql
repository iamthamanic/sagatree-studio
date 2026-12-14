-- Confirmed Aiberto write proposals for Lorekeeper (never auto-apply).

CREATE TABLE IF NOT EXISTS lore_ai_proposals (
  id TEXT NOT NULL PRIMARY KEY,
  project_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  kind TEXT NOT NULL
    CHECK (kind IN ('create_article', 'update_article', 'create_relationship', 'create_event', 'create_note')),
  target_id TEXT,
  before_json TEXT,
  after_json TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'applied', 'dismissed', 'stale')),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS lore_ai_proposals_project_idx
  ON lore_ai_proposals (project_id, status, created_at);
