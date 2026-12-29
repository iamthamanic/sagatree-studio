-- #1494 durable auth IP rate-limit and per-account sign-in lockout state.
-- Only SHA-256 hashes of client IPs and normalized emails are stored (no raw PII).
CREATE TABLE IF NOT EXISTS auth_ip_rate_limits (
  ip_hash TEXT NOT NULL PRIMARY KEY,
  window_started_at_ms INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  updated_at_ms INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_auth_ip_rate_limits_updated
  ON auth_ip_rate_limits (updated_at_ms);

CREATE TABLE IF NOT EXISTS auth_account_lockouts (
  account_hash TEXT NOT NULL PRIMARY KEY,
  failed_attempts INTEGER NOT NULL CHECK (failed_attempts >= 0),
  locked_until_ms INTEGER NOT NULL CHECK (locked_until_ms >= 0),
  last_failed_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_auth_account_lockouts_prune
  ON auth_account_lockouts (locked_until_ms, last_failed_at_ms);
