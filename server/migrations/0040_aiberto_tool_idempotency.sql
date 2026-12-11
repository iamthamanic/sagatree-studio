-- Aiberto 2.0 Phase 4: durable idempotency for tool create writes.
-- Actor-scoped; payload_hash detects same-key / different-args conflicts.
-- Rollback: DROP TABLE aiberto_tool_idempotency; (no FK into product entities).

CREATE TABLE IF NOT EXISTS aiberto_tool_idempotency (
  actor_id TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (actor_id, tool_id, idempotency_key)
) STRICT;

CREATE INDEX IF NOT EXISTS aiberto_tool_idempotency_actor_idx
  ON aiberto_tool_idempotency (actor_id, created_at);
