/**
 * aiberto-tools sqlite-idempotency — durable ledger on aiberto_tool_idempotency.
 * Location: server/src/application/aiberto-tools/sqlite-idempotency.ts
 */
import type { AibertoIdempotencyRecord, AibertoIdempotencyStore } from './idempotency.ts';

type SqliteLike = {
  readonly prepare: (sql: string) => {
    readonly get: (...params: unknown[]) => unknown;
    readonly run: (...params: unknown[]) => unknown;
  };
};

export function createSqliteAibertoIdempotencyStore(db: SqliteLike): AibertoIdempotencyStore {
  return {
    get(actorId, toolId, key) {
      const k = key.trim();
      if (!k) return null;
      const row = db
        .prepare(
          `SELECT payload_hash, result_json, created_at
           FROM aiberto_tool_idempotency
           WHERE actor_id = ? AND tool_id = ? AND idempotency_key = ?`,
        )
        .get(actorId, toolId, k) as
        | { payload_hash: string; result_json: string; created_at: string }
        | undefined;
      if (!row) return null;
      return {
        payloadHash: row.payload_hash,
        resultJson: row.result_json,
        createdAt: row.created_at,
      };
    },
    put(actorId, toolId, key, record) {
      const k = key.trim();
      if (!k) return 'conflict';
      const existing = this.get(actorId, toolId, k);
      if (existing) {
        return existing.payloadHash === record.payloadHash ? 'stored' : 'conflict';
      }
      try {
        db.prepare(
          `INSERT INTO aiberto_tool_idempotency
             (actor_id, tool_id, idempotency_key, payload_hash, result_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          actorId,
          toolId,
          k,
          record.payloadHash,
          record.resultJson,
          record.createdAt,
        );
        return 'stored';
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (/UNIQUE/i.test(message)) {
          const again = this.get(actorId, toolId, k);
          if (again && again.payloadHash === record.payloadHash) return 'stored';
          return 'conflict';
        }
        throw err;
      }
    },
  };
}

export type { AibertoIdempotencyRecord };
