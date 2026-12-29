/**
 * obsolete-pregen-cleanup — Strictly owner-scoped non-destructive cleanup of obsolete starter defaults.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/obsolete-pregen-cleanup.ts
 *
 * Soft-deletes ONLY proven unmodified obsolete fixture characters belonging to `ownerUserId`.
 * NEVER deletes user-created characters (no fixture provenance), NEVER deletes user-edited
 * or user-renamed characters, and NEVER wipes crosswalk rows belonging to live preserved PCs.
 */
import type { HostDatabase } from '../../../persistence/index.ts';
import { AUENWELT_PACKAGE_ID } from './constants.ts';
import { AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS } from './legacy-fixture-ownership.ts';
import { isRecord, parseJsonUnknown } from './provision-helpers.ts';

export const OBSOLETE_FIXTURE_SOURCE_IDS = new Set([
  'tc-ch-mira-kell',
  'tc-ch-oren-vask',
  'tc-ch-selin-drae',
  'tc-ch-nima-holt',
  'dh-ch-warrior',
  'dh-ch-scout',
  'dh-ch-diplomat',
  'dh-ch-mystic',
  'pregen.warrior',
  'pregen.scout',
  'pregen.mystic',
  'pregen.diplomat',
]);

export const OBSOLETE_DEFAULT_DISPLAY_NAMES = new Set([
  'Mira Kell',
  'Oren Vask',
  'Selin Drae',
  'Nima Holt',
  'Kael Softstep',
  'Seris Vale',
  'Orrin Ashveil',
  'Brenna Sturmfaust',
  'Kael Schattenpfad',
  'Liora Mondschein',
  'Oskar Federkiel',
]);

const KNOWN_OBSOLETE_V12_DESCRIPTIONS: Readonly<Record<string, readonly string[]>> = {
  'tc-ch-mira-kell': [
    'Kartografin aus Dornell. Zeichnet Salzwege und Terrassen, nicht fremde Startwelten.',
  ],
  'tc-ch-oren-vask': [
    'Speerwächter aus Valyr. Kennt die Laternensteuer und die Hafenordnung.',
  ],
  'tc-ch-selin-drae': [
    'Gesandte zwischen Glastard und Dornell. Verhandelt Zölle, keine Throne.',
  ],
  'tc-ch-nima-holt': [
    'Herbergsgelehrte im Glockensteg. Liest Wachsbücher der Zwillinglaternen.',
  ],
};

const DORNHAIN_DEFAULT_DESCRIPTIONS = new Set(['warrior', 'scout', 'diplomat', 'mystic']);

type CandidateRow = {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly level: number;
  readonly portrait_storage_path: string | null;
  readonly sheet_json: string | null;
  readonly inventory_json: string | null;
};

function isEmptyInventoryColumn(raw: string | null): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  return trimmed === '' || trimmed === '{}' || trimmed === '[]' || trimmed === 'null';
}

function isKnownDefaultDescription(sourceId: string, description: string | null): boolean {
  const trimmed = (description ?? '').trim();
  if (!trimmed) return true;
  if (AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS[sourceId] === trimmed) return true;
  const v12 = KNOWN_OBSOLETE_V12_DESCRIPTIONS[sourceId];
  if (v12 && v12.includes(trimmed)) return true;
  if (DORNHAIN_DEFAULT_DESCRIPTIONS.has(trimmed)) return true;
  if (trimmed.startsWith('Dornhain-Starter · ')) return true;
  return false;
}

function isUnmodifiedObsoleteFixtureCharacter(
  row: CandidateRow,
  crosswalkSourceIdsByRuntimeId: ReadonlyMap<string, string>,
): string | null {
  // Never touch rows with a user-uploaded portrait.
  if (typeof row.portrait_storage_path === 'string' && row.portrait_storage_path.trim().length > 0) {
    return null;
  }

  // Never touch rows with user inventory items persisted in inventory_json.
  if (!isEmptyInventoryColumn(row.inventory_json)) {
    return null;
  }

  const sheet = parseJsonUnknown(row.sheet_json);
  const sheetObj = isRecord(sheet) ? sheet : {};
  const nativeSourceId =
    typeof sheetObj.nativeSourceId === 'string' ? sheetObj.nativeSourceId.trim() : '';
  const takenOverFrom =
    typeof sheetObj.takenOverFrom === 'string' ? sheetObj.takenOverFrom.trim() : '';
  const cwSourceId = crosswalkSourceIdsByRuntimeId.get(row.id) ?? '';
  const sourceId = nativeSourceId || cwSourceId;
  if (!sourceId || !OBSOLETE_FIXTURE_SOURCE_IDS.has(sourceId)) {
    return null;
  }

  // Never touch rows with user campaign notes or embedded v2 inventory.
  if (typeof sheetObj.notes === 'string' && sheetObj.notes.trim().length > 0) {
    return null;
  }
  if (isRecord(sheetObj.inventory_v2) && isRecord(sheetObj.inventory_v2.instances)) {
    if (Object.keys(sheetObj.inventory_v2.instances).length > 0) return null;
  }

  // Level guard: tc-ch-* / dh-ch-* defaults start at 1; pregen.* defaults started at <= 2.
  const isLegacyPregen = sourceId.startsWith('pregen.');
  if (isLegacyPregen ? row.level > 2 : row.level !== 1) {
    return null;
  }

  // Description must be empty or match an exact known historical fixture description.
  if (!isKnownDefaultDescription(sourceId, row.description)) {
    return null;
  }

  // Legacy Dornhain handover clone (`Brenna Steelsong` with `takenOverFrom: 'dornhain.whisper'`).
  if (
    sourceId === 'dh-ch-warrior' &&
    row.name === 'Brenna Steelsong' &&
    takenOverFrom === 'dornhain.whisper'
  ) {
    return sourceId;
  }

  // Legacy Dornhain placeholder rows only when name is still the untouched default name.
  if (OBSOLETE_DEFAULT_DISPLAY_NAMES.has(row.name)) {
    return sourceId;
  }

  return null;
}

/**
 * Caller must gate with `if (!dryRun)` (mutates DB).
 */
export function softDeleteUnmodifiedObsoleteFixtureCharacters(
  db: HostDatabase,
  ownerUserId: string,
  now: string,
): number {
  const cwRows = db
    .prepare(
      `SELECT source_id AS sourceId, runtime_id AS runtimeId, data_version AS dataVersion
       FROM auenwelt_import_crosswalk
       WHERE owner_user_id = ? AND package_id = ? AND entity_kind = 'character'`,
    )
    .all(ownerUserId, AUENWELT_PACKAGE_ID) as {
    sourceId: string;
    runtimeId: string;
    dataVersion: string;
  }[];

  const cwByRuntime = new Map<string, string>();
  for (const cw of cwRows) {
    if (OBSOLETE_FIXTURE_SOURCE_IDS.has(cw.sourceId)) {
      cwByRuntime.set(cw.runtimeId, cw.sourceId);
    }
  }

  const charRows = db
    .prepare(
      `SELECT id, name, description, level, portrait_storage_path, sheet_json, inventory_json
       FROM characters
       WHERE owner_user_id = ? AND deleted_at IS NULL AND character_type = 'pc'`,
    )
    .all(ownerUserId) as CandidateRow[];

  const liveCharIds = new Set(charRows.map((r) => r.id));
  const softDeletedIds = new Set<string>();
  let cleaned = 0;

  for (const row of charRows) {
    const matchedSourceId = isUnmodifiedObsoleteFixtureCharacter(row, cwByRuntime);
    if (!matchedSourceId) continue;

    // Soft-delete only the proven unmodified obsolete fixture row (never delete user-created rows).
    const res = db
      .prepare(
        `UPDATE characters SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
      )
      .run(now, now, row.id, ownerUserId);
    if (res.changes > 0) {
      cleaned += 1;
      softDeletedIds.add(row.id);
    }
  }

  // Delete obsolete crosswalk rows ONLY when their target runtime row was soft-deleted
  // or is already absent / deleted — never wipe provenance of a live preserved character.
  for (const cw of cwRows) {
    if (!OBSOLETE_FIXTURE_SOURCE_IDS.has(cw.sourceId)) continue;
    if (!softDeletedIds.has(cw.runtimeId) && liveCharIds.has(cw.runtimeId)) continue;
    db.prepare(
      `DELETE FROM auenwelt_import_crosswalk
       WHERE owner_user_id = ? AND package_id = ? AND data_version = ?
         AND entity_kind = 'character' AND source_id = ? AND runtime_id = ?`,
    ).run(ownerUserId, AUENWELT_PACKAGE_ID, cw.dataVersion, cw.sourceId, cw.runtimeId);
  }

  return cleaned;
}
