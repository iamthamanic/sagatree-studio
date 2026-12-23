/**
 * MCP scoped personal delegation token store (AIB-08 / #1131).
 * Location: server/src/application/mcp/token-store.ts
 *
 * Security invariants:
 * - Feature flag SAGATREE_MCP_ENABLED defaults OFF (fail-closed).
 * - Plaintext tokens (`st_mcp_...`) are returned ONCE at creation and NEVER persisted.
 * - Only SHA-256 hex digest + 12-char prefix are stored in SQLite.
 * - Scopes are strictly validated against AIBERTO_TOOL_REGISTRY excluding browser-only `nav`.
 * - Zero duplicate tool catalog; zero cookie passthrough.
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { HostDatabase } from '../../persistence/index.ts';
import type { Actor } from '../../modules/identity/index.ts';
import {
  AIBERTO_TOOL_REGISTRY,
  type AibertoToolId,
} from '../aiberto-tools/index.ts';

export const MCP_TOKEN_PREFIX = 'st_mcp_';
export const MCP_DEFAULT_TOKEN_TTL_DAYS = 30;
export const MCP_MAX_TOKEN_TTL_DAYS = 90;
export const MCP_MAX_LABEL_LENGTH = 80;
export const MCP_MAX_TOKENS_PER_ACTOR = 25;
const LAST_USED_THROTTLE_MS = 60_000;

export function isMcpFacadeEnabled(
  envGet: (key: string) => string | undefined,
): boolean {
  const raw = (envGet('SAGATREE_MCP_ENABLED') || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

/** Exposable MCP tool IDs derived dynamically from the single AIBERTO_TOOL_REGISTRY (no nav). */
export function getMcpExposableToolIds(): readonly AibertoToolId[] {
  return AIBERTO_TOOL_REGISTRY.filter((t) => t.kind !== 'nav').map((t) => t.id);
}

export function isMcpExposableToolId(toolId: string): toolId is AibertoToolId {
  return AIBERTO_TOOL_REGISTRY.some((t) => t.kind !== 'nav' && t.id === toolId);
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Buf(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export type McpTokenPublicRecord = {
  readonly id: string;
  readonly actorId: string;
  readonly actorKind: 'solo-local' | 'remote-account';
  readonly label: string;
  readonly tokenPrefix: string;
  readonly scopes: readonly AibertoToolId[];
  readonly expiresAt: string;
  readonly revokedAt: string | null;
  readonly lastUsedAt: string | null;
  readonly createdAt: string;
};

export type McpAuthenticatedToken = {
  readonly tokenId: string;
  readonly actorId: string;
  readonly actorKind: 'solo-local' | 'remote-account';
  readonly scopes: readonly AibertoToolId[];
};

export type McpCreateTokenResult =
  | {
      readonly ok: true;
      readonly record: McpTokenPublicRecord;
      readonly plaintextToken: string;
    }
  | {
      readonly ok: false;
      readonly code: 'INVALID_ARGS' | 'LIMIT_EXCEEDED' | 'INTERNAL';
      readonly message: string;
      readonly httpStatus: number;
    };

export type McpDelegationTokenStore = {
  readonly createToken: (
    actor: Actor,
    input: { readonly label: unknown; readonly scopes: unknown; readonly ttlDays?: unknown },
    nowMs: number,
  ) => McpCreateTokenResult;
  readonly listTokensForActor: (actorId: string) => readonly McpTokenPublicRecord[];
  readonly revokeToken: (actorId: string, tokenId: string, nowIso: string) => boolean;
  readonly authenticateBearerToken: (
    rawToken: string,
    nowMs: number,
  ) => McpAuthenticatedToken | null;
  readonly touchLastUsed: (tokenId: string, nowMs: number) => void;
};

type TokenRow = {
  id: string;
  actor_id: string;
  actor_kind: string;
  label: string;
  token_prefix: string;
  token_hash: string;
  scopes_json: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
};

function parseScopesJson(raw: string): readonly AibertoToolId[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const allowed = new Set<string>(getMcpExposableToolIds());
    const out: AibertoToolId[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && allowed.has(item) && !out.includes(item as AibertoToolId)) {
        out.push(item as AibertoToolId);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function mapPublicRow(row: TokenRow): McpTokenPublicRecord {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorKind: row.actor_kind === 'solo-local' ? 'solo-local' : 'remote-account',
    label: row.label,
    tokenPrefix: row.token_prefix,
    scopes: parseScopesJson(row.scopes_json),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

export function createSqliteMcpDelegationTokenStore(
  db: HostDatabase,
): McpDelegationTokenStore {
  return {
    createToken(actor, input, nowMs) {
      if (!Number.isFinite(nowMs)) {
        return {
          ok: false,
          code: 'INTERNAL',
          message: 'Ungültige Systemzeit.',
          httpStatus: 500,
        };
      }
      const label = typeof input.label === 'string' ? input.label.trim() : '';
      if (!label || label.length > MCP_MAX_LABEL_LENGTH || hasControlChars(label)) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: `label muss zwischen 1 und ${MCP_MAX_LABEL_LENGTH} Zeichen lang sein und darf keine Steuerzeichen enthalten.`,
          httpStatus: 400,
        };
      }
      if (!Array.isArray(input.scopes) || input.scopes.length === 0) {
        return {
          ok: false,
          code: 'INVALID_ARGS',
          message: 'scopes muss mindestens ein gültiges Tool enthalten.',
          httpStatus: 400,
        };
      }
      const allowed = new Set<string>(getMcpExposableToolIds());
      const scopes: AibertoToolId[] = [];
      for (const raw of input.scopes) {
        if (typeof raw !== 'string') {
          return {
            ok: false,
            code: 'INVALID_ARGS',
            message: 'Alle scopes müssen Strings sein.',
            httpStatus: 400,
          };
        }
        const scope = raw.trim();
        if (!allowed.has(scope)) {
          return {
            ok: false,
            code: 'INVALID_ARGS',
            message: 'Mindestens ein angeforderter Tool-Scope ist für MCP nicht erlaubt.',
            httpStatus: 400,
          };
        }
        if (!scopes.includes(scope as AibertoToolId)) {
          scopes.push(scope as AibertoToolId);
        }
      }
      let ttlDays = MCP_DEFAULT_TOKEN_TTL_DAYS;
      if (input.ttlDays !== undefined && input.ttlDays !== null) {
        if (
          typeof input.ttlDays !== 'number' ||
          !Number.isInteger(input.ttlDays) ||
          input.ttlDays < 1 ||
          input.ttlDays > MCP_MAX_TOKEN_TTL_DAYS
        ) {
          return {
            ok: false,
            code: 'INVALID_ARGS',
            message: `ttlDays muss eine ganze Zahl zwischen 1 und ${MCP_MAX_TOKEN_TTL_DAYS} sein.`,
            httpStatus: 400,
          };
        }
        ttlDays = input.ttlDays;
      }

      const id = randomUUID();
      const plaintextToken = `${MCP_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
      const tokenHash = sha256Hex(plaintextToken);
      const tokenPrefix = plaintextToken.slice(0, 12);
      const createdAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + ttlDays * 24 * 60 * 60 * 1000).toISOString();
      const actorKind = actor.kind === 'solo-local' ? 'solo-local' : 'remote-account';
      const scopesJson = JSON.stringify(scopes);

      let inTx = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        inTx = true;
        // Count only active (non-revoked AND non-expired) tokens atomically under write lock.
        const activeCountRow = db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM mcp_delegation_tokens
              WHERE actor_id = ? AND revoked_at IS NULL AND expires_at > ?`,
          )
          .get(actor.actorId, createdAt) as { cnt: number } | undefined;
        if (Number(activeCountRow?.cnt ?? 0) >= MCP_MAX_TOKENS_PER_ACTOR) {
          db.exec('ROLLBACK');
          inTx = false;
          return {
            ok: false,
            code: 'LIMIT_EXCEEDED',
            message: `Maximal ${MCP_MAX_TOKENS_PER_ACTOR} aktive MCP-Tokens pro Konto.`,
            httpStatus: 409,
          };
        }
        db.prepare(
          `INSERT INTO mcp_delegation_tokens (
             id, actor_id, actor_kind, label, token_prefix, token_hash,
             scopes_json, expires_at, revoked_at, last_used_at, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
        ).run(
          id,
          actor.actorId,
          actorKind,
          label,
          tokenPrefix,
          tokenHash,
          scopesJson,
          expiresAt,
          createdAt,
        );
        db.exec('COMMIT');
        inTx = false;
      } catch {
        if (inTx) {
          try {
            db.exec('ROLLBACK');
          } catch {
            /* ignore */
          }
        }
        return {
          ok: false,
          code: 'INTERNAL',
          message: 'MCP-Token konnte nicht gespeichert werden.',
          httpStatus: 500,
        };
      }

      return {
        ok: true,
        plaintextToken,
        record: {
          id,
          actorId: actor.actorId,
          actorKind,
          label,
          tokenPrefix,
          scopes,
          expiresAt,
          revokedAt: null,
          lastUsedAt: null,
          createdAt,
        },
      };
    },

    listTokensForActor(actorId) {
      // Prioritize active (non-revoked) tokens so older active tokens are never hidden behind 100 revoked rows.
      const rows = db
        .prepare(
          `SELECT * FROM mcp_delegation_tokens
            WHERE actor_id = ?
            ORDER BY (revoked_at IS NOT NULL) ASC, created_at DESC, id DESC
            LIMIT 100`,
        )
        .all(actorId) as TokenRow[];
      return rows.map(mapPublicRow);
    },

    revokeToken(actorId, tokenId, nowIso) {
      const res = db
        .prepare(
          `UPDATE mcp_delegation_tokens
              SET revoked_at = ?
            WHERE id = ? AND actor_id = ? AND revoked_at IS NULL`,
        )
        .run(nowIso, tokenId, actorId);
      return Number(res.changes ?? 0) === 1;
    },

    authenticateBearerToken(rawToken, nowMs) {
      if (!Number.isFinite(nowMs) || typeof rawToken !== 'string') return null;
      const trimmed = rawToken.trim();
      if (!trimmed.startsWith(MCP_TOKEN_PREFIX) || trimmed.length < 24 || trimmed.length > 256) {
        return null;
      }
      const presentedHash = sha256Hex(trimmed);
      const row = db
        .prepare(`SELECT * FROM mcp_delegation_tokens WHERE token_hash = ? LIMIT 1`)
        .get(presentedHash) as TokenRow | undefined;
      if (!row) return null;
      if (!timingSafeEqual(sha256Buf(presentedHash), sha256Buf(row.token_hash))) {
        return null;
      }
      if (row.revoked_at !== null) return null;
      const expMs = Date.parse(row.expires_at);
      if (!Number.isFinite(expMs) || nowMs >= expMs) return null;

      return {
        tokenId: row.id,
        actorId: row.actor_id,
        actorKind: row.actor_kind === 'solo-local' ? 'solo-local' : 'remote-account',
        scopes: parseScopesJson(row.scopes_json),
      };
    },

    touchLastUsed(tokenId, nowMs) {
      if (!Number.isFinite(nowMs)) return;
      const nowIso = new Date(nowMs).toISOString();
      const throttleBeforeIso = new Date(nowMs - LAST_USED_THROTTLE_MS).toISOString();
      try {
        db.prepare(
          `UPDATE mcp_delegation_tokens
              SET last_used_at = ?
            WHERE id = ?
              AND revoked_at IS NULL
              AND (last_used_at IS NULL OR last_used_at < ?)`,
        ).run(nowIso, tokenId, throttleBeforeIso);
      } catch {
        /* non-fatal audit metadata */
      }
    },
  };
}
