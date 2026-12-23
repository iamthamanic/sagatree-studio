/**
 * aiberto-tools write proposal store + 90-day metadata-only audit log (AIB-07 / #1130).
 * Location: server/src/application/aiberto-tools/write-proposals.ts
 *
 * Security invariants:
 * - Proposal TTL: 15 minutes.
 * - Audit retention: 90 days; zero chat text, zero prompts, zero secrets.
 * - Nonces & idempotency keys are stored SHA-256 hashed only (plaintext never persisted).
 * - Proposals are bound to actorId AND sessionId (for remote-account actors).
 * - Write flag + allowlist default OFF (fail-closed).
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { HostDatabase } from '../../persistence/open-database.ts';

export const AIBERTO_PROPOSAL_TTL_MS = 15 * 60 * 1000;
export const AIBERTO_PROPOSAL_RETENTION_MS = 24 * 60 * 60 * 1000;
export const AIBERTO_AUDIT_RETENTION_DAYS = 90;
const AIBERTO_AUDIT_RETENTION_MS = AIBERTO_AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type AibertoProposalStatus =
  | 'pending'
  | 'applied'
  | 'dismissed'
  | 'expired'
  | 'stale';

export type AibertoAuditAction =
  | 'proposed'
  | 'confirmed'
  | 'replayed'
  | 'dismissed'
  | 'denied'
  | 'stale'
  | 'expired'
  | 'failed';

export type AibertoWriteProposalRecord = {
  readonly id: string;
  readonly actorId: string;
  readonly sessionId: string | null;
  readonly toolId: string;
  readonly argsJson: string;
  readonly argsHash: string;
  readonly expectedRevision: string;
  readonly nonceHash: string;
  readonly summaryDe: string;
  readonly previewJson: string;
  readonly status: AibertoProposalStatus;
  readonly confirmIdempotencyKeyHash: string | null;
  readonly resultJson: string | null;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type AibertoToolAuditRecord = {
  readonly id: string;
  readonly proposalId: string | null;
  readonly actorId: string;
  readonly toolId: string;
  readonly action: AibertoAuditAction;
  readonly argsHash: string;
  readonly targetResourceType: string | null;
  readonly targetResourceId: string | null;
  readonly outcomeCode: string;
  readonly createdAt: string;
  readonly retainUntil: string;
};

export function isAibertoToolsWriteEnabled(
  envGet: (key: string) => string | undefined,
): boolean {
  const raw = (envGet('AIBERTO_TOOLS_WRITE_ENABLED') || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

export function resolveAibertoWriteAllowlist(
  envGet: (key: string) => string | undefined,
): ReadonlySet<string> {
  const raw = (envGet('AIBERTO_TOOLS_WRITE_ALLOWLIST') || '').trim();
  if (!raw) return new Set<string>();
  const out = new Set<string>();
  for (const part of raw.split(',')) {
    const id = part.trim();
    if (id) out.add(id);
  }
  return out;
}

export function isWriteToolAllowed(
  toolId: string,
  envGet: (key: string) => string | undefined,
): boolean {
  if (!isAibertoToolsWriteEnabled(envGet)) return false;
  return resolveAibertoWriteAllowlist(envGet).has(toolId);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Buf(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortJsonValue(item));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(record).sort()) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (record[key] === undefined) continue;
      sorted[key] = sortJsonValue(record[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalizeArgs(args: Record<string, unknown>): string {
  return JSON.stringify(sortJsonValue(args));
}

export function computeArgsHash(toolId: string, canonicalArgs: string): string {
  return sha256Hex(`${toolId}\0${canonicalArgs}`);
}

/**
 * Deterministic optimistic-concurrency revision hash for an inventory row.
 * Never swallows corrupt JSON into `{}` — corrupt blobs hash their raw text.
 */
export function computeInventoryRevision(row: {
  readonly schemaVersion: number;
  readonly inventoryJson: string;
  readonly updatedAt: string;
}): string {
  const trimmed = (row.inventoryJson ?? '').trim();
  let canonical: string;
  if (row.schemaVersion === 0 && (trimmed === '' || trimmed === '{}')) {
    canonical = '{}';
  } else {
    try {
      const parsed: unknown = JSON.parse(trimmed || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        canonical = canonicalizeArgs(parsed as Record<string, unknown>);
      } else {
        canonical = `raw:${row.inventoryJson}`;
      }
    } catch {
      canonical = `raw:${row.inventoryJson}`;
    }
  }
  return sha256Hex(`${row.schemaVersion}\0${row.updatedAt}\0${canonical}`);
}

export function generateProposalNonce(): string {
  return randomBytes(32).toString('hex');
}

/** Constant-time string compare over SHA-256 digests (zero length-timing leak). */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqual(sha256Buf(a), sha256Buf(b));
}

export function computeAuditRetainUntil(nowMs: number): string {
  return new Date(nowMs + AIBERTO_AUDIT_RETENTION_MS).toISOString();
}

export type CreateProposalInput = {
  readonly actorId: string;
  readonly sessionId: string | null;
  readonly toolId: string;
  readonly argsJson: string;
  readonly argsHash: string;
  readonly expectedRevision: string;
  readonly summaryDe: string;
  readonly previewJson: string;
  readonly targetResourceType: string | null;
  readonly targetResourceId: string | null;
  readonly nowMs: number;
};

export type CreatedProposal = {
  readonly record: AibertoWriteProposalRecord;
  /** Returned ONCE to caller; only its SHA-256 hash is persisted. */
  readonly plaintextNonce: string;
};

export type RecordAuditInput = {
  readonly proposalId: string | null;
  readonly actorId: string;
  readonly toolId: string;
  readonly action: AibertoAuditAction;
  readonly argsHash: string;
  readonly targetResourceType: string | null;
  readonly targetResourceId: string | null;
  readonly outcomeCode: string;
  readonly nowMs: number;
};

export type AibertoWriteProposalStore = {
  readonly createProposal: (input: CreateProposalInput) => CreatedProposal;
  readonly getProposal: (proposalId: string) => AibertoWriteProposalRecord | null;
  readonly markApplied: (
    proposalId: string,
    idempotencyKeyHash: string | null,
    resultJson: string,
    nowIso: string,
  ) => boolean;
  readonly markStatus: (
    proposalId: string,
    status: Exclude<AibertoProposalStatus, 'pending' | 'applied'>,
    nowIso: string,
  ) => boolean;
  readonly recordAudit: (input: RecordAuditInput) => AibertoToolAuditRecord;
  readonly listAuditForActor: (actorId: string, limit?: number) => readonly AibertoToolAuditRecord[];
  readonly purgeExpiredAudit: (nowIso: string) => number;
  readonly purgeExpiredProposals: (nowIso: string) => number;
};

type ProposalRow = {
  id: string;
  actor_id: string;
  session_id: string | null;
  tool_id: string;
  args_json: string;
  args_hash: string;
  expected_revision: string;
  nonce_hash: string;
  summary_de: string;
  preview_json: string;
  status: string;
  confirm_idempotency_key_hash: string | null;
  result_json: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
};

type AuditRow = {
  id: string;
  proposal_id: string | null;
  actor_id: string;
  tool_id: string;
  action: string;
  args_hash: string;
  target_resource_type: string | null;
  target_resource_id: string | null;
  outcome_code: string;
  created_at: string;
  retain_until: string;
};

function mapProposal(row: ProposalRow): AibertoWriteProposalRecord {
  return {
    id: row.id,
    actorId: row.actor_id,
    sessionId: row.session_id,
    toolId: row.tool_id,
    argsJson: row.args_json,
    argsHash: row.args_hash,
    expectedRevision: row.expected_revision,
    nonceHash: row.nonce_hash,
    summaryDe: row.summary_de,
    previewJson: row.preview_json,
    status: row.status as AibertoProposalStatus,
    confirmIdempotencyKeyHash: row.confirm_idempotency_key_hash,
    resultJson: row.result_json,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAudit(row: AuditRow): AibertoToolAuditRecord {
  return {
    id: row.id,
    proposalId: row.proposal_id,
    actorId: row.actor_id,
    toolId: row.tool_id,
    action: row.action as AibertoAuditAction,
    argsHash: row.args_hash,
    targetResourceType: row.target_resource_type,
    targetResourceId: row.target_resource_id,
    outcomeCode: row.outcome_code,
    createdAt: row.created_at,
    retainUntil: row.retain_until,
  };
}

export function createSqliteAibertoWriteProposalStore(
  db: HostDatabase,
): AibertoWriteProposalStore {
  function purgeExpiredAudit(nowIso: string): number {
    const res = db
      .prepare(`DELETE FROM aiberto_tool_audit_log WHERE retain_until < ?`)
      .run(nowIso);
    return Number(res.changes ?? 0);
  }

  function purgeExpiredProposals(nowIso: string): number {
    const nowMs = Date.parse(nowIso);
    if (!Number.isFinite(nowMs)) return 0;
    const cutoffIso = new Date(nowMs - AIBERTO_PROPOSAL_RETENTION_MS).toISOString();
    const res = db
      .prepare(
        `DELETE FROM aiberto_write_proposals
          WHERE (status != 'pending' AND updated_at < ?)
             OR (expires_at < ?)`,
      )
      .run(cutoffIso, cutoffIso);
    return Number(res.changes ?? 0);
  }

  function recordAudit(input: RecordAuditInput): AibertoToolAuditRecord {
    const id = randomUUID();
    const createdAt = new Date(input.nowMs).toISOString();
    const retainUntil = computeAuditRetainUntil(input.nowMs);
    db.prepare(
      `INSERT INTO aiberto_tool_audit_log (
         id, proposal_id, actor_id, tool_id, action, args_hash,
         target_resource_type, target_resource_id, outcome_code, created_at, retain_until
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.proposalId,
      input.actorId,
      input.toolId,
      input.action,
      input.argsHash,
      input.targetResourceType,
      input.targetResourceId,
      input.outcomeCode,
      createdAt,
      retainUntil,
    );
    return {
      id,
      proposalId: input.proposalId,
      actorId: input.actorId,
      toolId: input.toolId,
      action: input.action,
      argsHash: input.argsHash,
      targetResourceType: input.targetResourceType,
      targetResourceId: input.targetResourceId,
      outcomeCode: input.outcomeCode,
      createdAt,
      retainUntil,
    };
  }

  return {
    createProposal(input) {
      const id = randomUUID();
      const plaintextNonce = generateProposalNonce();
      const nonceHash = sha256Hex(plaintextNonce);
      const createdAt = new Date(input.nowMs).toISOString();
      const expiresAt = new Date(input.nowMs + AIBERTO_PROPOSAL_TTL_MS).toISOString();
      purgeExpiredAudit(createdAt);
      purgeExpiredProposals(createdAt);
      db.prepare(
        `INSERT INTO aiberto_write_proposals (
           id, actor_id, session_id, tool_id, args_json, args_hash, expected_revision, nonce_hash,
           summary_de, preview_json, status, confirm_idempotency_key_hash, result_json,
           expires_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, ?, ?)`,
      ).run(
        id,
        input.actorId,
        input.sessionId,
        input.toolId,
        input.argsJson,
        input.argsHash,
        input.expectedRevision,
        nonceHash,
        input.summaryDe,
        input.previewJson,
        expiresAt,
        createdAt,
        createdAt,
      );
      recordAudit({
        proposalId: id,
        actorId: input.actorId,
        toolId: input.toolId,
        action: 'proposed',
        argsHash: input.argsHash,
        targetResourceType: input.targetResourceType,
        targetResourceId: input.targetResourceId,
        outcomeCode: 'PROPOSED',
        nowMs: input.nowMs,
      });
      return {
        plaintextNonce,
        record: {
          id,
          actorId: input.actorId,
          sessionId: input.sessionId,
          toolId: input.toolId,
          argsJson: input.argsJson,
          argsHash: input.argsHash,
          expectedRevision: input.expectedRevision,
          nonceHash,
          summaryDe: input.summaryDe,
          previewJson: input.previewJson,
          status: 'pending',
          confirmIdempotencyKeyHash: null,
          resultJson: null,
          expiresAt,
          createdAt,
          updatedAt: createdAt,
        },
      };
    },
    getProposal(proposalId) {
      const row = db
        .prepare(`SELECT * FROM aiberto_write_proposals WHERE id = ? LIMIT 1`)
        .get(proposalId) as ProposalRow | undefined;
      return row ? mapProposal(row) : null;
    },
    markApplied(proposalId, idempotencyKeyHash, resultJson, nowIso) {
      const res = db
        .prepare(
          `UPDATE aiberto_write_proposals
              SET status = 'applied',
                  confirm_idempotency_key_hash = ?,
                  result_json = ?,
                  updated_at = ?
            WHERE id = ? AND status = 'pending'`,
        )
        .run(idempotencyKeyHash, resultJson, nowIso, proposalId);
      return Number(res.changes ?? 0) === 1;
    },
    markStatus(proposalId, status, nowIso) {
      const res = db
        .prepare(
          `UPDATE aiberto_write_proposals
              SET status = ?, updated_at = ?
            WHERE id = ? AND status = 'pending'`,
        )
        .run(status, nowIso, proposalId);
      return Number(res.changes ?? 0) === 1;
    },
    recordAudit,
    listAuditForActor(actorId, limit = 100) {
      const bounded = Math.min(Math.max(1, Math.floor(limit)), 500);
      const rows = db
        .prepare(
          `SELECT * FROM aiberto_tool_audit_log
            WHERE actor_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ?`,
        )
        .all(actorId, bounded) as AuditRow[];
      return rows.map(mapAudit);
    },
    purgeExpiredAudit,
    purgeExpiredProposals,
  };
}
