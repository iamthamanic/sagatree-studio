-- Issue #1550 Phase 1: Owner-scoped .stmod registry and saga mod activations.
-- Module ownership: mods → mods.

CREATE TABLE IF NOT EXISTS installed_mods (
  id TEXT NOT NULL PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  manifest_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('look', 'assets', 'rules', 'extension', 'bundle')),
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  author TEXT NOT NULL,
  license TEXT NOT NULL,
  provenance TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('local-stmod', 'look-profile', 'homebrew', 'builtin')),
  status TEXT NOT NULL CHECK (status IN ('active', 'disabled', 'archived')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  manifest_json TEXT NOT NULL,
  payload_json TEXT,
  archive_sha256 TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_user_id, manifest_id, version)
) STRICT;

CREATE INDEX IF NOT EXISTS installed_mods_owner_idx ON installed_mods (owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS installed_mods_kind_idx ON installed_mods (owner_user_id, kind);

CREATE TABLE IF NOT EXISTS mod_saga_activations (
  id TEXT NOT NULL PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  saga_project_id TEXT NOT NULL,
  mod_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  updated_by_user_id TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (saga_project_id, mod_id),
  FOREIGN KEY (mod_id) REFERENCES installed_mods (id) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS mod_saga_activations_project_idx ON mod_saga_activations (saga_project_id, updated_at DESC);
