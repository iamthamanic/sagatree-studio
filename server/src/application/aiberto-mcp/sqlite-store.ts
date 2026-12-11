/**
 * aiberto-mcp sqlite-store — durable MCP connections + activity.
 * Location: server/src/application/aiberto-mcp/sqlite-store.ts
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type {
  AibertoMcpActivityEvent,
  AibertoMcpActivityStatus,
  AibertoMcpConnectionRecord,
  AibertoMcpPermissions,
  AibertoMcpTransport,
} from './types.ts';
import { DEFAULT_MCP_PERMISSIONS } from './types.ts';

type SqliteLike = {
  readonly prepare: (sql: string) => {
    readonly get: (...params: unknown[]) => unknown;
    readonly run: (...params: unknown[]) => unknown;
    readonly all: (...params: unknown[]) => unknown;
  };
};

export type CreateConnectionInput = {
  readonly ownerUserId: string;
  readonly displayName: string;
  readonly claimedClientType?: string;
  readonly transport: AibertoMcpTransport;
  readonly permissions?: AibertoMcpPermissions;
};

export type AibertoMcpStore = {
  readonly createConnection: (
    input: CreateConnectionInput,
  ) => { connection: AibertoMcpConnectionRecord; tokenPlaintext: string };
  readonly listConnections: (ownerUserId: string) => AibertoMcpConnectionRecord[];
  readonly getConnection: (id: string) => AibertoMcpConnectionRecord | null;
  readonly findByToken: (tokenPlaintext: string) => AibertoMcpConnectionRecord | null;
  readonly setEnabled: (ownerUserId: string, id: string, enabled: boolean) => boolean;
  readonly revoke: (ownerUserId: string, id: string) => boolean;
  readonly updatePermissions: (
    ownerUserId: string,
    id: string,
    permissions: AibertoMcpPermissions,
  ) => boolean;
  readonly touchSeen: (id: string) => void;
  readonly markVerified: (id: string) => void;
  readonly insertActivity: (event: AibertoMcpActivityEvent) => void;
  readonly updateActivityStatus: (input: {
    eventId: string;
    status: AibertoMcpActivityStatus;
    summary?: string | null;
    errorCode?: string | null;
    endedAt?: string;
    durationMs?: number;
  }) => void;
  readonly listActivity: (
    ownerUserId: string,
    limit?: number,
  ) => AibertoMcpActivityEvent[];
};

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function parsePermissions(raw: string): AibertoMcpPermissions {
  try {
    const parsed = JSON.parse(raw) as Partial<AibertoMcpPermissions>;
    const mode =
      parsed.mode === 'write' || parsed.mode === 'write-with-approval' || parsed.mode === 'read'
        ? parsed.mode
        : 'read';
    const projectIds = Array.isArray(parsed.projectIds)
      ? parsed.projectIds.filter((x): x is string => typeof x === 'string')
      : [];
    return { mode, projectIds };
  } catch {
    return DEFAULT_MCP_PERMISSIONS;
  }
}

function mapConnection(row: Record<string, unknown>): AibertoMcpConnectionRecord {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    displayName: String(row.display_name),
    claimedClientType: String(row.claimed_client_type ?? 'unknown'),
    transport: row.transport as AibertoMcpTransport,
    permissions: parsePermissions(String(row.permissions_json ?? '{}')),
    enabled: Number(row.enabled) === 1,
    revokedAt: row.revoked_at == null ? null : String(row.revoked_at),
    createdAt: String(row.created_at),
    lastSeenAt: row.last_seen_at == null ? null : String(row.last_seen_at),
    lastVerifiedAt: row.last_verified_at == null ? null : String(row.last_verified_at),
  };
}

function mapActivity(row: Record<string, unknown>): AibertoMcpActivityEvent {
  let entityRefs: string[] = [];
  try {
    const parsed = JSON.parse(String(row.entity_refs_json ?? '[]')) as unknown;
    if (Array.isArray(parsed)) {
      entityRefs = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    entityRefs = [];
  }
  return {
    eventId: String(row.event_id),
    runId: String(row.run_id),
    ownerUserId: String(row.owner_user_id),
    connectionId: String(row.connection_id),
    claimedClientType: String(row.claimed_client_type),
    displayName: String(row.display_name),
    transport: row.transport as AibertoMcpTransport,
    toolId: String(row.tool_id),
    status: row.status as AibertoMcpActivityStatus,
    entityRefs,
    summary: row.summary == null ? null : String(row.summary),
    errorCode: row.error_code == null ? null : String(row.error_code),
    approvalStatus: row.approval_status == null ? null : String(row.approval_status),
    startedAt: String(row.started_at),
    endedAt: row.ended_at == null ? null : String(row.ended_at),
    durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
  };
}

export function createSqliteAibertoMcpStore(db: SqliteLike): AibertoMcpStore {
  return {
    createConnection(input) {
      const id = randomUUID();
      const tokenPlaintext = randomBytes(32).toString('base64url');
      const now = new Date().toISOString();
      const permissions = input.permissions ?? DEFAULT_MCP_PERMISSIONS;
      db.prepare(
        `INSERT INTO aiberto_mcp_connections
           (id, owner_user_id, display_name, claimed_client_type, transport, token_hash,
            permissions_json, enabled, revoked_at, created_at, last_seen_at, last_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, NULL, NULL)`,
      ).run(
        id,
        input.ownerUserId,
        input.displayName.trim() || 'Externer MCP-Client',
        (input.claimedClientType ?? 'unknown').trim() || 'unknown',
        input.transport,
        hashToken(tokenPlaintext),
        JSON.stringify(permissions),
        now,
      );
      const connection = this.getConnection(id);
      if (!connection) throw new Error('mcp-connection-create-failed');
      return { connection, tokenPlaintext };
    },

    listConnections(ownerUserId) {
      const rows = db
        .prepare(
          `SELECT * FROM aiberto_mcp_connections
           WHERE owner_user_id = ?
           ORDER BY created_at DESC`,
        )
        .all(ownerUserId) as Record<string, unknown>[];
      return rows.map(mapConnection);
    },

    getConnection(id) {
      const row = db
        .prepare(`SELECT * FROM aiberto_mcp_connections WHERE id = ?`)
        .get(id) as Record<string, unknown> | undefined;
      return row ? mapConnection(row) : null;
    },

    findByToken(tokenPlaintext) {
      const row = db
        .prepare(
          `SELECT * FROM aiberto_mcp_connections
           WHERE token_hash = ? AND revoked_at IS NULL AND enabled = 1`,
        )
        .get(hashToken(tokenPlaintext)) as Record<string, unknown> | undefined;
      return row ? mapConnection(row) : null;
    },

    setEnabled(ownerUserId, id, enabled) {
      const result = db
        .prepare(
          `UPDATE aiberto_mcp_connections SET enabled = ?
           WHERE id = ? AND owner_user_id = ? AND revoked_at IS NULL`,
        )
        .run(enabled ? 1 : 0, id, ownerUserId) as { changes?: number };
      return (result.changes ?? 0) > 0;
    },

    revoke(ownerUserId, id) {
      const now = new Date().toISOString();
      const result = db
        .prepare(
          `UPDATE aiberto_mcp_connections
           SET revoked_at = ?, enabled = 0, token_hash = ?
           WHERE id = ? AND owner_user_id = ? AND revoked_at IS NULL`,
        )
        .run(now, hashToken(randomBytes(32).toString('hex')), id, ownerUserId) as {
        changes?: number;
      };
      return (result.changes ?? 0) > 0;
    },

    updatePermissions(ownerUserId, id, permissions) {
      const result = db
        .prepare(
          `UPDATE aiberto_mcp_connections SET permissions_json = ?
           WHERE id = ? AND owner_user_id = ? AND revoked_at IS NULL`,
        )
        .run(JSON.stringify(permissions), id, ownerUserId) as { changes?: number };
      return (result.changes ?? 0) > 0;
    },

    touchSeen(id) {
      db.prepare(
        `UPDATE aiberto_mcp_connections SET last_seen_at = ? WHERE id = ?`,
      ).run(new Date().toISOString(), id);
    },

    markVerified(id) {
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE aiberto_mcp_connections
         SET last_verified_at = ?, last_seen_at = ?
         WHERE id = ?`,
      ).run(now, now, id);
    },

    insertActivity(event) {
      db.prepare(
        `INSERT INTO aiberto_mcp_activity
           (event_id, run_id, owner_user_id, connection_id, claimed_client_type, display_name,
            transport, tool_id, status, entity_refs_json, summary, error_code, approval_status,
            started_at, ended_at, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        event.eventId,
        event.runId,
        event.ownerUserId,
        event.connectionId,
        event.claimedClientType,
        event.displayName,
        event.transport,
        event.toolId,
        event.status,
        JSON.stringify(event.entityRefs),
        event.summary,
        event.errorCode,
        event.approvalStatus,
        event.startedAt,
        event.endedAt,
        event.durationMs,
      );
    },

    updateActivityStatus(input) {
      db.prepare(
        `UPDATE aiberto_mcp_activity
         SET status = ?,
             summary = COALESCE(?, summary),
             error_code = COALESCE(?, error_code),
             ended_at = COALESCE(?, ended_at),
             duration_ms = COALESCE(?, duration_ms)
         WHERE event_id = ?`,
      ).run(
        input.status,
        input.summary ?? null,
        input.errorCode ?? null,
        input.endedAt ?? null,
        input.durationMs ?? null,
        input.eventId,
      );
    },

    listActivity(ownerUserId, limit = 50) {
      const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
      const rows = db
        .prepare(
          `SELECT * FROM aiberto_mcp_activity
           WHERE owner_user_id = ?
           ORDER BY started_at DESC
           LIMIT ?`,
        )
        .all(ownerUserId, safeLimit) as Record<string, unknown>[];
      return rows.map(mapActivity);
    },
  };
}
