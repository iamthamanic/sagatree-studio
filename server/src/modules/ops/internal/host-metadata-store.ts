/**
 * host-metadata-store — persistent host device owner, strictly distinct from saga GM (GRP-01 / #1606).
 * Location: server/src/modules/ops/internal/host-metadata-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';

export type HostAuthMode = 'studio-local' | 'selfhost-internet';

export type HostMetadataRow = {
  readonly hostId: string;
  readonly hostOwnerUserId: string;
  readonly hostOwnerIdentityId: string | null;
  readonly authMode: HostAuthMode;
  readonly createdAt: string;
  readonly updatedAt: string;
};

type RawHostMetadata = {
  host_id: string;
  host_owner_user_id: string;
  host_owner_identity_id: string | null;
  auth_mode: string;
  created_at: string;
  updated_at: string;
};

function toRow(raw: RawHostMetadata): HostMetadataRow {
  return {
    hostId: raw.host_id,
    hostOwnerUserId: raw.host_owner_user_id,
    hostOwnerIdentityId: raw.host_owner_identity_id ?? null,
    authMode: raw.auth_mode === 'selfhost-internet' ? 'selfhost-internet' : 'studio-local',
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

export function getHostMetadata(db: HostDatabase): HostMetadataRow | null {
  const row = db
    .prepare(
      `SELECT host_id, host_owner_user_id, host_owner_identity_id, auth_mode, created_at, updated_at
       FROM host_metadata
       WHERE singleton_id = 1`,
    )
    .get() as RawHostMetadata | undefined;
  return row ? toRow(row) : null;
}

/**
 * Initialize singleton host_metadata once. Never overwrites an existing host owner on restart.
 */
export function ensureHostMetadata(
  db: HostDatabase,
  input: {
    readonly hostOwnerUserId: string;
    readonly authMode?: HostAuthMode;
  },
): HostMetadataRow {
  const existing = getHostMetadata(db);
  if (existing) return existing;

  const owner = input.hostOwnerUserId.trim();
  if (!owner) {
    throw new Error('host_metadata requires a non-empty hostOwnerUserId');
  }
  const now = new Date().toISOString();
  const hostId = randomUUID();
  const authMode: HostAuthMode =
    input.authMode === 'selfhost-internet' ? 'selfhost-internet' : 'studio-local';

  db.prepare(
    `INSERT OR IGNORE INTO host_metadata (
       singleton_id, host_id, host_owner_user_id, host_owner_identity_id,
       auth_mode, created_at, updated_at
     ) VALUES (1, ?, ?, NULL, ?, ?, ?)`,
  ).run(hostId, owner, authMode, now, now);

  const persisted = getHostMetadata(db);
  if (!persisted) {
    throw new Error('Failed to persist host_metadata singleton');
  }
  return persisted;
}

export function isHostOwnerActor(
  db: HostDatabase,
  actorIds: readonly string[],
): boolean {
  const row = getHostMetadata(db);
  if (!row || !row.hostOwnerUserId) return false;
  return actorIds.some((id) => typeof id === 'string' && id.length > 0 && id === row.hostOwnerUserId);
}

export function setHostOwnerForTests(db: HostDatabase, hostOwnerUserId: string): void {
  const owner = hostOwnerUserId.trim();
  if (!owner) throw new Error('hostOwnerUserId must be non-empty');
  const existing = getHostMetadata(db);
  if (!existing) {
    ensureHostMetadata(db, { hostOwnerUserId: owner, authMode: 'studio-local' });
    return;
  }
  db.prepare(
    `UPDATE host_metadata SET host_owner_user_id = ?, updated_at = ? WHERE singleton_id = 1`,
  ).run(owner, new Date().toISOString());
}
