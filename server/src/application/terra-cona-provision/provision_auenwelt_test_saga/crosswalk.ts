/**
 * Durable Auenwelt sourceId → runtimeId crosswalk helpers.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/crosswalk.ts
 */
import type { HostDatabase } from '../../../persistence/index.ts';

export type AuenweltEntityKind =
  | 'world'
  | 'saga'
  | 'saga_version'
  | 'project'
  | 'place'
  | 'map'
  | 'place_map_link'
  | 'character'
  | 'npc_definition'
  | 'npc_instance'
  | 'item_definition'
  | 'monster_definition'
  | 'creature_definition'
  | 'creature_instance'
  | 'lore_category'
  | 'lore_article'
  | 'actor_placement';

export type CrosswalkRow = {
  readonly kind: AuenweltEntityKind;
  readonly sourceId: string;
  readonly runtimeId: string;
};

export function loadCrosswalk(
  db: HostDatabase,
  ownerUserId: string,
  packageId: string,
  dataVersion: string,
): Map<string, string> {
  const rows = db
    .prepare(
      `SELECT entity_kind, source_id, runtime_id FROM auenwelt_import_crosswalk
       WHERE owner_user_id = ? AND package_id = ? AND data_version = ?`,
    )
    .all(ownerUserId, packageId, dataVersion) as Array<{
    entity_kind: string;
    source_id: string;
    runtime_id: string;
  }>;
  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(`${row.entity_kind}:${row.source_id}`, row.runtime_id);
  }
  return map;
}

export function upsertCrosswalk(
  db: HostDatabase,
  ownerUserId: string,
  packageId: string,
  dataVersion: string,
  entry: CrosswalkRow,
  now: string,
): void {
  db.prepare(
    `INSERT INTO auenwelt_import_crosswalk
     (owner_user_id, package_id, data_version, entity_kind, source_id, runtime_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_user_id, package_id, data_version, entity_kind, source_id)
     DO UPDATE SET runtime_id = excluded.runtime_id, updated_at = excluded.updated_at`,
  ).run(
    ownerUserId,
    packageId,
    dataVersion,
    entry.kind,
    entry.sourceId,
    entry.runtimeId,
    now,
    now,
  );
}

export function crosswalkKey(kind: AuenweltEntityKind, sourceId: string): string {
  return `${kind}:${sourceId}`;
}

/**
 * Copy missing prior-version crosswalk rows onto the current version.
 * Existing current-version runtime IDs are preserved so a partial copy can resume.
 */
export function copyMissingCrosswalkVersion(
  db: HostDatabase,
  ownerUserId: string,
  packageId: string,
  fromVersion: string,
  toVersion: string,
  now: string,
): number {
  const current = loadCrosswalk(db, ownerUserId, packageId, toVersion);
  const rows = db
    .prepare(
      `SELECT entity_kind, source_id, runtime_id FROM auenwelt_import_crosswalk
       WHERE owner_user_id = ? AND package_id = ? AND data_version = ?`,
    )
    .all(ownerUserId, packageId, fromVersion) as Array<{
    entity_kind: string;
    source_id: string;
    runtime_id: string;
  }>;
  let copied = 0;
  for (const row of rows) {
    const kind = row.entity_kind as AuenweltEntityKind;
    if (current.has(crosswalkKey(kind, row.source_id))) continue;
    upsertCrosswalk(
      db,
      ownerUserId,
      packageId,
      toVersion,
      {
        kind,
        sourceId: row.source_id,
        runtimeId: row.runtime_id,
      },
      now,
    );
    copied += 1;
  }
  return copied;
}
