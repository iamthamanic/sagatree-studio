/**
 * aiberto-tools idempotency — actor-scoped replay ledger for create writes.
 * Location: server/src/application/aiberto-tools/idempotency.ts
 *
 * Same key + same payload hash → return stored result (no second create).
 * Same key + different payload → IDEMPOTENCY_CONFLICT.
 */
import { createHash } from 'node:crypto';

export type AibertoIdempotencyRecord = {
  readonly payloadHash: string;
  readonly resultJson: string;
  readonly createdAt: string;
};

export type AibertoIdempotencyStore = {
  readonly get: (
    actorId: string,
    toolId: string,
    key: string,
  ) => AibertoIdempotencyRecord | null;
  readonly put: (
    actorId: string,
    toolId: string,
    key: string,
    record: AibertoIdempotencyRecord,
  ) => 'stored' | 'conflict';
};

function mapKey(actorId: string, toolId: string, key: string): string {
  return `${actorId}\0${toolId}\0${key}`;
}

/** Stable hash of tool args excluding the idempotencyKey field. */
export function hashAibertoToolPayload(args: Readonly<Record<string, unknown>>): string {
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (k === 'idempotencyKey') continue;
    clone[k] = v;
  }
  const canonical = JSON.stringify(clone, (_key, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(value as Record<string, unknown>).sort()) {
        sorted[key] = (value as Record<string, unknown>)[key];
      }
      return sorted;
    }
    return value;
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function createMemoryAibertoIdempotencyStore(): AibertoIdempotencyStore {
  const map = new Map<string, AibertoIdempotencyRecord>();
  return {
    get(actorId, toolId, key) {
      const k = key.trim();
      if (!k) return null;
      return map.get(mapKey(actorId, toolId, k)) ?? null;
    },
    put(actorId, toolId, key, record) {
      const k = key.trim();
      if (!k) return 'conflict';
      const id = mapKey(actorId, toolId, k);
      const existing = map.get(id);
      if (existing) {
        if (existing.payloadHash !== record.payloadHash) return 'conflict';
        return 'stored';
      }
      map.set(id, record);
      return 'stored';
    },
  };
}

export function readIdempotencyKey(args: Readonly<Record<string, unknown>>): string | null {
  if (typeof args.idempotencyKey !== 'string') return null;
  const key = args.idempotencyKey.trim();
  if (!key || key.length > 128) return null;
  return key;
}
