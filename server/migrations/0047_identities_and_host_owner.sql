-- GRP-01 / #1606: identities skeleton, host_metadata (Host ≠ GM), and per-saga role normalization.
-- Additive only: preserves all existing projects, project_members, and session_invites rows.

CREATE TABLE IF NOT EXISTS identities (
  id TEXT NOT NULL PRIMARY KEY,
  public_key_ed25519 TEXT NOT NULL UNIQUE,
  key_fingerprint TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_asset_id TEXT,
  is_local_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_local_owner IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS host_metadata (
  singleton_id INTEGER NOT NULL PRIMARY KEY CHECK (singleton_id = 1),
  host_id TEXT NOT NULL UNIQUE,
  host_owner_user_id TEXT NOT NULL,
  host_owner_identity_id TEXT REFERENCES identities (id),
  auth_mode TEXT NOT NULL DEFAULT 'studio-local' CHECK (auth_mode IN ('studio-local', 'selfhost-internet')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

ALTER TABLE project_members ADD COLUMN identity_id TEXT REFERENCES identities (id);
ALTER TABLE project_members ADD COLUMN granted_by TEXT;
ALTER TABLE project_members ADD COLUMN granted_by_identity_id TEXT REFERENCES identities (id);

CREATE INDEX IF NOT EXISTS project_members_identity_id_idx
  ON project_members (identity_id)
  WHERE identity_id IS NOT NULL;

ALTER TABLE session_invites
  ADD COLUMN invited_role TEXT NOT NULL DEFAULT 'player' CHECK (invited_role IN ('player', 'spectator'));

-- Normalize legacy role strings in project_members to canonical SagaRole values.
UPDATE project_members
SET role = 'gm'
WHERE LOWER(TRIM(role)) = 'gamemaster';

UPDATE project_members
SET role = 'co_gm'
WHERE LOWER(TRIM(role)) IN ('co-gm', 'cogm');

UPDATE project_members
SET role = 'spectator'
WHERE LOWER(TRIM(role)) IN ('viewer', 'observer');

UPDATE project_members
SET role = 'player'
WHERE LOWER(TRIM(role)) = 'player' AND role <> 'player';

-- Upgrade an existing non-GM or inactive membership for projects.gm_user_id when the project has no active GM.
UPDATE project_members
SET role = 'gm', active = 1
WHERE EXISTS (
  SELECT 1 FROM projects p
  WHERE p.id = project_members.project_id
    AND p.gm_user_id = project_members.user_id
    AND TRIM(p.gm_user_id) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM project_members gm_row
      WHERE gm_row.project_id = p.id
        AND gm_row.active = 1
        AND LOWER(TRIM(gm_row.role)) = 'gm'
    )
);

-- Ensure every legacy project with gm_user_id and no active GM has a corresponding active gm membership row.
INSERT OR IGNORE INTO project_members (
  project_id, user_id, role, active, joined_at, id, character_id
)
SELECT p.id, p.gm_user_id, 'gm', 1, p.created_at, 'gm-' || p.id, NULL
FROM projects p
WHERE p.gm_user_id IS NOT NULL
  AND TRIM(p.gm_user_id) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM project_members gm_row
    WHERE gm_row.project_id = p.id
      AND gm_row.active = 1
      AND LOWER(TRIM(gm_row.role)) = 'gm'
  )
  AND NOT EXISTS (
    SELECT 1 FROM project_members pm
    WHERE pm.project_id = p.id AND pm.user_id = p.gm_user_id
  );
