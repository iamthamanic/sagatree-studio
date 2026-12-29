-- HB-01 Homebrew packs, immutable releases, and saga release bindings (host SQLite).
-- Module ownership: rulesets → rulesets.

CREATE TABLE IF NOT EXISTS homebrew_packs (
  id TEXT NOT NULL PRIMARY KEY,
  public_id TEXT NOT NULL UNIQUE,
  owner_user_id TEXT NOT NULL,
  ruleset_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  draft_version INTEGER NOT NULL DEFAULT 1 CHECK (draft_version >= 1),
  draft_manifest_json TEXT NOT NULL,
  draft_entries_json TEXT NOT NULL,
  latest_release_version INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS homebrew_packs_owner_idx ON homebrew_packs (owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS homebrew_packs_ruleset_idx ON homebrew_packs (ruleset_key);

-- Strictly append-only immutable released versions (V1, V2, ...).
CREATE TABLE IF NOT EXISTS homebrew_pack_releases (
  id TEXT NOT NULL PRIMARY KEY,
  pack_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  manifest_json TEXT NOT NULL,
  entries_json TEXT NOT NULL,
  checksum TEXT NOT NULL,
  release_notes TEXT NOT NULL DEFAULT '',
  released_by_user_id TEXT NOT NULL,
  released_at TEXT NOT NULL,
  UNIQUE (pack_id, version),
  FOREIGN KEY (pack_id) REFERENCES homebrew_packs (id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS homebrew_pack_releases_pack_idx ON homebrew_pack_releases (pack_id, version DESC);

-- Saga-scoped release approval binding (pinned to a specific immutable version).
CREATE TABLE IF NOT EXISTS homebrew_saga_releases (
  id TEXT NOT NULL PRIMARY KEY,
  saga_project_id TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  release_version INTEGER NOT NULL CHECK (release_version >= 1),
  status TEXT NOT NULL CHECK (status IN ('proposed', 'approved', 'rejected', 'revoked')),
  decision_note TEXT NOT NULL DEFAULT '',
  proposed_by_user_id TEXT NOT NULL,
  decided_by_user_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (saga_project_id, pack_id),
  FOREIGN KEY (pack_id) REFERENCES homebrew_packs (id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS homebrew_saga_releases_project_idx ON homebrew_saga_releases (saga_project_id, updated_at DESC);
