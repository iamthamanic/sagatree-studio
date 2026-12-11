-- Aiberto Local-First MCP: per-client connections + observable activity.
-- Tokens stored as SHA-256 only; plaintext returned once at create.
-- Rollback: DROP TABLE aiberto_mcp_activity; DROP TABLE aiberto_mcp_connections;

CREATE TABLE IF NOT EXISTS aiberto_mcp_connections (
  id TEXT NOT NULL PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  claimed_client_type TEXT NOT NULL DEFAULT 'unknown',
  transport TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  permissions_json TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  last_verified_at TEXT
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS aiberto_mcp_connections_token_hash_idx
  ON aiberto_mcp_connections (token_hash);

CREATE INDEX IF NOT EXISTS aiberto_mcp_connections_owner_idx
  ON aiberto_mcp_connections (owner_user_id, created_at);

CREATE TABLE IF NOT EXISTS aiberto_mcp_activity (
  event_id TEXT NOT NULL PRIMARY KEY,
  run_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  claimed_client_type TEXT NOT NULL,
  display_name TEXT NOT NULL,
  transport TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  status TEXT NOT NULL,
  entity_refs_json TEXT,
  summary TEXT,
  error_code TEXT,
  approval_status TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_ms INTEGER
) STRICT;

CREATE INDEX IF NOT EXISTS aiberto_mcp_activity_owner_started_idx
  ON aiberto_mcp_activity (owner_user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS aiberto_mcp_activity_connection_idx
  ON aiberto_mcp_activity (connection_id, started_at DESC);
