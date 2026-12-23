-- AIB-08 (#1131): Scoped personal delegation tokens for the MCP facade.
-- Plaintext tokens are NEVER stored — only SHA-256 hex digest + short display prefix.

CREATE TABLE IF NOT EXISTS mcp_delegation_tokens (
  id TEXT NOT NULL PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('solo-local', 'remote-account')),
  label TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS mcp_delegation_tokens_actor_idx
  ON mcp_delegation_tokens (actor_id, created_at);

CREATE INDEX IF NOT EXISTS mcp_delegation_tokens_expires_idx
  ON mcp_delegation_tokens (expires_at);
