-- AIB-07 (#1130): Confirmed write tool proposals + 90-day metadata-only audit log.
-- Never store chat text, full prompts, secrets, or plaintext nonces/idempotency keys.

CREATE TABLE IF NOT EXISTS aiberto_write_proposals (
  id TEXT NOT NULL PRIMARY KEY,
  actor_id TEXT NOT NULL,
  session_id TEXT,
  tool_id TEXT NOT NULL,
  args_json TEXT NOT NULL,
  args_hash TEXT NOT NULL,
  expected_revision TEXT NOT NULL,
  nonce_hash TEXT NOT NULL,
  summary_de TEXT NOT NULL,
  preview_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'applied', 'dismissed', 'expired', 'stale')),
  confirm_idempotency_key_hash TEXT,
  result_json TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS aiberto_write_proposals_actor_idx
  ON aiberto_write_proposals (actor_id, status, created_at);

CREATE INDEX IF NOT EXISTS aiberto_write_proposals_expires_idx
  ON aiberto_write_proposals (expires_at);

CREATE INDEX IF NOT EXISTS aiberto_write_proposals_status_expires_idx
  ON aiberto_write_proposals (status, expires_at);

CREATE TABLE IF NOT EXISTS aiberto_tool_audit_log (
  id TEXT NOT NULL PRIMARY KEY,
  proposal_id TEXT,
  actor_id TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  action TEXT NOT NULL
    CHECK (action IN ('proposed', 'confirmed', 'replayed', 'dismissed', 'denied', 'stale', 'expired', 'failed')),
  args_hash TEXT NOT NULL,
  target_resource_type TEXT,
  target_resource_id TEXT,
  outcome_code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  retain_until TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS aiberto_tool_audit_log_actor_idx
  ON aiberto_tool_audit_log (actor_id, created_at);

CREATE INDEX IF NOT EXISTS aiberto_tool_audit_log_retain_idx
  ON aiberto_tool_audit_log (retain_until);
