/**
 * Persistent SQLite-backed auth IP rate-limit and per-account lockout store (#1494).
 * Falls back to an in-memory bounded map when no HostDatabase is supplied (unit tests).
 * Stores only SHA-256 digests of client IPs and normalized account emails (no raw PII).
 * Location: server/src/auth/auth-rate-limit-store.ts
 */
import { createHash } from 'node:crypto';
import type { HostDatabase } from '../persistence/open-database.ts';

export const AUTH_RATE_WINDOW_MS = 60_000;
export const AUTH_LOCKOUT_THRESHOLD = 5;
export const AUTH_LOCKOUT_BASE_MS = 30_000;
export const AUTH_LOCKOUT_MAX_MS = 15 * 60_000;
export const AUTH_LOCKOUT_IDLE_RESET_MS = 15 * 60_000;
const AUTH_RATE_MAX_BUCKETS = 2000;
const AUTH_SQLITE_MAX_ROWS = 5000;
const PRUNE_INTERVAL_OPS = 200;

export type RateLimitDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly retryAfterSec: number };

export type AuthRateLimitStore = {
  readonly checkAndConsumeIp: (ip: string, maxPerWindow: number, nowMs: number) => RateLimitDecision;
  readonly checkAndConsumeBucket: (
    namespace: string,
    key: string,
    maxPerWindow: number,
    windowMs: number,
    nowMs: number,
  ) => RateLimitDecision;
  readonly checkAccountLockout: (email: string, nowMs: number) => RateLimitDecision;
  readonly recordAccountFailure: (email: string, nowMs: number) => void;
  readonly resetAccountFailures: (email: string) => void;
};

export type AuthRateLimitStoreOptions = {
  readonly db?: HostDatabase | null;
  readonly windowMs?: number;
  readonly lockoutThreshold?: number;
  readonly baseLockoutMs?: number;
  readonly maxLockoutMs?: number;
  readonly idleResetMs?: number;
};

function hashKey(prefix: string, raw: string): string {
  return createHash('sha256').update(`${prefix}:${raw}`).digest('hex');
}

export function normalizeAuthAccountKey(rawEmail: unknown): string | null {
  if (typeof rawEmail !== 'string') return null;
  const normalized = rawEmail.trim().toLowerCase();
  if (normalized.length === 0 || normalized.length > 320) return null;
  return normalized;
}

function computeLockoutDurationMs(
  failedAttempts: number,
  threshold: number,
  baseLockoutMs: number,
  maxLockoutMs: number,
): number {
  if (failedAttempts < threshold) return 0;
  const step = Math.min(failedAttempts - threshold, 10);
  return Math.min(maxLockoutMs, baseLockoutMs * 2 ** step);
}

function createInMemoryAuthRateLimitStore(opts: {
  windowMs: number;
  lockoutThreshold: number;
  baseLockoutMs: number;
  maxLockoutMs: number;
  idleResetMs: number;
}): AuthRateLimitStore {
  const ipBuckets = new Map<string, number[]>();
  let maxSeenWindowMs = opts.windowMs;
  const accountState = new Map<
    string,
    { failedAttempts: number; lockedUntilMs: number; lastFailedAtMs: number }
  >();

  function pruneIp(nowMs: number): void {
    const pruneCutoff = nowMs - maxSeenWindowMs;
    for (const [k, timestamps] of ipBuckets) {
      const active = timestamps.filter((t) => t > pruneCutoff);
      if (active.length === 0) ipBuckets.delete(k);
      else if (active.length !== timestamps.length) ipBuckets.set(k, active);
    }
  }

  function pruneAccounts(nowMs: number): void {
    for (const [k, row] of accountState) {
      if (row.lockedUntilMs <= nowMs && nowMs - row.lastFailedAtMs > opts.idleResetMs) {
        accountState.delete(k);
      }
    }
  }

  function consumeBucket(
    namespace: string,
    rawKey: string,
    maxPerWindow: number,
    windowMs: number,
    nowMs: number,
  ): RateLimitDecision {
    if (maxPerWindow <= 0) return { allowed: false, retryAfterSec: Math.ceil(windowMs / 1000) };
    if (windowMs > maxSeenWindowMs) maxSeenWindowMs = windowMs;
    const key = hashKey(namespace, rawKey || 'unknown');
    const cutoff = nowMs - windowMs;
    const existing = ipBuckets.get(key) ?? [];
    const active = existing.filter((t) => t > cutoff);
    if (active.length >= maxPerWindow) {
      ipBuckets.delete(key);
      ipBuckets.set(key, active);
      const oldest = active[0] ?? nowMs;
      const retryAfterMs = Math.max(1_000, oldest + windowMs - nowMs);
      return { allowed: false, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
    }
    if (!ipBuckets.has(key) && ipBuckets.size >= AUTH_RATE_MAX_BUCKETS) {
      pruneIp(nowMs);
      if (ipBuckets.size >= AUTH_RATE_MAX_BUCKETS) {
        const oldestKey = ipBuckets.keys().next().value;
        if (oldestKey !== undefined) ipBuckets.delete(oldestKey);
      }
    }
    active.push(nowMs);
    ipBuckets.delete(key);
    ipBuckets.set(key, active);
    return { allowed: true };
  }

  return {
    checkAndConsumeIp(ip, maxPerWindow, nowMs) {
      return consumeBucket('ip', ip || 'unknown', maxPerWindow, opts.windowMs, nowMs);
    },

    checkAndConsumeBucket(namespace, key, maxPerWindow, windowMs, nowMs) {
      return consumeBucket(namespace, key, maxPerWindow, windowMs, nowMs);
    },

    checkAccountLockout(email, nowMs) {
      const normalized = normalizeAuthAccountKey(email);
      if (!normalized) return { allowed: true };
      const key = hashKey('acct', normalized);
      const row = accountState.get(key);
      if (!row) return { allowed: true };
      if (row.lockedUntilMs > nowMs) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((row.lockedUntilMs - nowMs) / 1000)),
        };
      }
      if (nowMs - row.lastFailedAtMs > opts.idleResetMs) {
        accountState.delete(key);
      }
      return { allowed: true };
    },

    recordAccountFailure(email, nowMs) {
      const normalized = normalizeAuthAccountKey(email);
      if (!normalized) return;
      const key = hashKey('acct', normalized);
      const existing = accountState.get(key);
      const baseAttempts =
        existing && nowMs - existing.lastFailedAtMs <= opts.idleResetMs
          ? existing.failedAttempts
          : 0;
      const failedAttempts = baseAttempts + 1;
      const lockMs = computeLockoutDurationMs(
        failedAttempts,
        opts.lockoutThreshold,
        opts.baseLockoutMs,
        opts.maxLockoutMs,
      );
      const lockedUntilMs = lockMs > 0 ? nowMs + lockMs : Math.max(0, existing?.lockedUntilMs ?? 0);
      if (!accountState.has(key) && accountState.size >= AUTH_RATE_MAX_BUCKETS) {
        pruneAccounts(nowMs);
        if (accountState.size >= AUTH_RATE_MAX_BUCKETS) {
          const oldestKey = accountState.keys().next().value;
          if (oldestKey !== undefined) accountState.delete(oldestKey);
        }
      }
      accountState.delete(key);
      accountState.set(key, { failedAttempts, lockedUntilMs, lastFailedAtMs: nowMs });
    },

    resetAccountFailures(email) {
      const normalized = normalizeAuthAccountKey(email);
      if (!normalized) return;
      accountState.delete(hashKey('acct', normalized));
    },
  };
}

export function createAuthRateLimitStore(
  options: AuthRateLimitStoreOptions = {},
): AuthRateLimitStore {
  const opts = {
    windowMs: options.windowMs ?? AUTH_RATE_WINDOW_MS,
    lockoutThreshold: options.lockoutThreshold ?? AUTH_LOCKOUT_THRESHOLD,
    baseLockoutMs: options.baseLockoutMs ?? AUTH_LOCKOUT_BASE_MS,
    maxLockoutMs: options.maxLockoutMs ?? AUTH_LOCKOUT_MAX_MS,
    idleResetMs: options.idleResetMs ?? AUTH_LOCKOUT_IDLE_RESET_MS,
  };
  const db = options.db ?? null;
  if (!db) return createInMemoryAuthRateLimitStore(opts);

  let opsSincePrune = 0;
  let maxSeenWindowMs = opts.windowMs;

  function maybePrune(nowMs: number): void {
    opsSincePrune += 1;
    if (opsSincePrune < PRUNE_INTERVAL_OPS) return;
    opsSincePrune = 0;
    try {
      db.prepare('DELETE FROM auth_ip_rate_limits WHERE updated_at_ms < ?').run(
        nowMs - maxSeenWindowMs * 2,
      );
      db.prepare(
        'DELETE FROM auth_account_lockouts WHERE locked_until_ms <= ? AND last_failed_at_ms < ?',
      ).run(nowMs, nowMs - opts.idleResetMs);

      // Bound table growth against disk-exhaustion DoS with rotating fake IPs/emails (#1494).
      const ipCount = (
        db.prepare('SELECT COUNT(*) AS n FROM auth_ip_rate_limits').get() as { n: number } | undefined
      )?.n ?? 0;
      if (ipCount > AUTH_SQLITE_MAX_ROWS) {
        db.prepare(
          'DELETE FROM auth_ip_rate_limits WHERE ip_hash IN (SELECT ip_hash FROM auth_ip_rate_limits ORDER BY updated_at_ms ASC LIMIT ?)',
        ).run(ipCount - AUTH_SQLITE_MAX_ROWS);
      }
      const acctCount = (
        db.prepare('SELECT COUNT(*) AS n FROM auth_account_lockouts').get() as { n: number } | undefined
      )?.n ?? 0;
      if (acctCount > AUTH_SQLITE_MAX_ROWS) {
        db.prepare(
          'DELETE FROM auth_account_lockouts WHERE account_hash IN (SELECT account_hash FROM auth_account_lockouts ORDER BY updated_at_ms ASC LIMIT ?)',
        ).run(acctCount - AUTH_SQLITE_MAX_ROWS);
      }
    } catch {
      // Best-effort pruning; never fail auth flow on cleanup errors.
    }
  }

  function runInImmediateTx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore rollback failure */
      }
      throw error;
    }
  }

  function consumeSqliteBucket(
    namespace: string,
    rawKey: string,
    maxPerWindow: number,
    windowMs: number,
    nowMs: number,
  ): RateLimitDecision {
    if (maxPerWindow <= 0) {
      return { allowed: false, retryAfterSec: Math.ceil(windowMs / 1000) };
    }
    if (windowMs > maxSeenWindowMs) maxSeenWindowMs = windowMs;
    const bucketHash = hashKey(namespace, rawKey || 'unknown');
    const cutoff = nowMs - windowMs;
    const decision = runInImmediateTx<RateLimitDecision>(() => {
      const row = db
        .prepare(
          'SELECT window_started_at_ms, request_count FROM auth_ip_rate_limits WHERE ip_hash = ?',
        )
        .get(bucketHash) as
        | { window_started_at_ms: number; request_count: number }
        | undefined;

      if (!row || row.window_started_at_ms <= cutoff) {
        db.prepare(
          `INSERT INTO auth_ip_rate_limits (ip_hash, window_started_at_ms, request_count, updated_at_ms)
           VALUES (?, ?, 1, ?)
           ON CONFLICT(ip_hash) DO UPDATE SET
             window_started_at_ms = excluded.window_started_at_ms,
             request_count = 1,
             updated_at_ms = excluded.updated_at_ms`,
        ).run(bucketHash, nowMs, nowMs);
        return { allowed: true };
      }

      if (row.request_count >= maxPerWindow) {
        const retryAfterMs = Math.max(1_000, row.window_started_at_ms + windowMs - nowMs);
        return { allowed: false, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
      }

      db.prepare(
        'UPDATE auth_ip_rate_limits SET request_count = request_count + 1, updated_at_ms = ? WHERE ip_hash = ?',
      ).run(nowMs, bucketHash);
      return { allowed: true };
    });
    maybePrune(nowMs);
    return decision;
  }

  return {
    checkAndConsumeIp(ip, maxPerWindow, nowMs) {
      return consumeSqliteBucket('ip', ip || 'unknown', maxPerWindow, opts.windowMs, nowMs);
    },

    checkAndConsumeBucket(namespace, key, maxPerWindow, windowMs, nowMs) {
      return consumeSqliteBucket(namespace, key, maxPerWindow, windowMs, nowMs);
    },

    checkAccountLockout(email, nowMs) {
      const normalized = normalizeAuthAccountKey(email);
      if (!normalized) return { allowed: true };
      const accountHash = hashKey('acct', normalized);
      const row = db
        .prepare(
          'SELECT failed_attempts, locked_until_ms, last_failed_at_ms FROM auth_account_lockouts WHERE account_hash = ?',
        )
        .get(accountHash) as
        | { failed_attempts: number; locked_until_ms: number; last_failed_at_ms: number }
        | undefined;
      if (!row) return { allowed: true };
      if (row.locked_until_ms > nowMs) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((row.locked_until_ms - nowMs) / 1000)),
        };
      }
      if (nowMs - row.last_failed_at_ms > opts.idleResetMs) {
        try {
          db.prepare('DELETE FROM auth_account_lockouts WHERE account_hash = ?').run(accountHash);
        } catch {
          /* ignore */
        }
      }
      return { allowed: true };
    },

    recordAccountFailure(email, nowMs) {
      const normalized = normalizeAuthAccountKey(email);
      if (!normalized) return;
      const accountHash = hashKey('acct', normalized);
      runInImmediateTx(() => {
        const row = db
          .prepare(
            'SELECT failed_attempts, locked_until_ms, last_failed_at_ms FROM auth_account_lockouts WHERE account_hash = ?',
          )
          .get(accountHash) as
          | { failed_attempts: number; locked_until_ms: number; last_failed_at_ms: number }
          | undefined;
        const baseAttempts =
          row && nowMs - row.last_failed_at_ms <= opts.idleResetMs ? row.failed_attempts : 0;
        const failedAttempts = baseAttempts + 1;
        const lockMs = computeLockoutDurationMs(
          failedAttempts,
          opts.lockoutThreshold,
          opts.baseLockoutMs,
          opts.maxLockoutMs,
        );
        const lockedUntilMs = lockMs > 0 ? nowMs + lockMs : Math.max(0, row?.locked_until_ms ?? 0);
        db.prepare(
          `INSERT INTO auth_account_lockouts (account_hash, failed_attempts, locked_until_ms, last_failed_at_ms, updated_at_ms)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(account_hash) DO UPDATE SET
             failed_attempts = excluded.failed_attempts,
             locked_until_ms = excluded.locked_until_ms,
             last_failed_at_ms = excluded.last_failed_at_ms,
             updated_at_ms = excluded.updated_at_ms`,
        ).run(accountHash, failedAttempts, lockedUntilMs, nowMs, nowMs);
      });
      maybePrune(nowMs);
    },

    resetAccountFailures(email) {
      const normalized = normalizeAuthAccountKey(email);
      if (!normalized) return;
      const accountHash = hashKey('acct', normalized);
      db.prepare('DELETE FROM auth_account_lockouts WHERE account_hash = ?').run(accountHash);
    },
  };
}
