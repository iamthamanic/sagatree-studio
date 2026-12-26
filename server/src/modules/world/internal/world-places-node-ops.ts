/**
 * World node tree operations (create/rename/reparent/duplicate/preview/archive/delete).
 * Private — import only from world public API.
 * Location: server/src/modules/world/internal/world-places-node-ops.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  isCanonicalKind,
  isValidSubtypeForKind,
  missingAncestorChain,
  requiredParentKind,
  tipSatisfies,
} from './world-create-helpers.ts';
import {
  createPrimaryMap,
  descendantIds,
  ensureWorldRootMap,
  loadPlace,
  markMapUnlocated,
  nextPlaceholderName,
  previewConsequencesUnlocked,
  primaryMapId,
} from './world-places-db-helpers.ts';
import {
  mapConstraintError,
  toPlaceVm,
  type ArchiveWorldNodeSubtreeInput,
  type ArchiveWorldNodeSubtreeResult,
  type CreateWorldNodeCreatedEntry,
  type CreateWorldNodeInput,
  type CreateWorldNodeResult,
  type DeleteWorldNodeInput,
  type DeleteWorldNodeResult,
  type DuplicateWorldNodeCreatedEntry,
  type DuplicateWorldNodeInput,
  type DuplicateWorldNodeResult,
  type PreviewWorldNodeConsequencesInput,
  type PreviewWorldNodeConsequencesResult,
  type RenameWorldNodeInput,
  type ReparentWorldNodeInput,
  type ReparentWorldNodeResult,
  type WorldPlaceVm,
} from './world-places-types.ts';

export type WorldEditGuard = (actorIds: readonly string[], worldId: string) => boolean;

export function createWorldNodeWithMapsOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: CreateWorldNodeInput,
): { ok: true; value: CreateWorldNodeResult } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const kind = typeof input.kind === 'string' ? input.kind.trim() : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const key =
    typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (!worldId || !kind || !name || !key) return { ok: false, error: '22023' };
  if (!isCanonicalKind(kind)) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }

  const cached = db
    .prepare(
      `SELECT result FROM world_node_create_idempotency
       WHERE world_profile_id = ? AND idempotency_key = ?`,
    )
    .get(worldId, key) as { result: string } | undefined;
  if (cached) {
    try {
      const parsed = JSON.parse(cached.result) as CreateWorldNodeResult;
      return { ok: true, value: parsed };
    } catch {
      return { ok: false, error: 'P0001' };
    }
  }

  let parentId =
    typeof input.parentPlaceId === 'string' && input.parentPlaceId.trim().length > 0
      ? input.parentPlaceId.trim()
      : null;
  let parentKind: string | null = null;
  if (parentId) {
    const parent = loadPlace(db, parentId);
    if (!parent || parent.world_profile_id !== worldId) {
      return { ok: false, error: '23514' };
    }
    parentKind = parent.kind;
  }

  const chain = missingAncestorChain(kind, parentKind, parentId !== null);
  if (chain.length === 0) {
    const need = requiredParentKind(kind);
    if (!tipSatisfies(need, parentKind)) {
      return { ok: false, error: '23514' };
    }
  } else if (parentId !== null) {
    const needForTip = requiredParentKind(chain[0]!);
    if (!tipSatisfies(needForTip, parentKind)) {
      return { ok: false, error: '23514' };
    }
  }

  const subtypeRaw = typeof input.subtype === 'string' ? input.subtype.trim() : '';
  const subtype = subtypeRaw.length > 0 ? subtypeRaw : null;
  if (!isValidSubtypeForKind(kind, subtype)) {
    return { ok: false, error: '22023' };
  }
  const descriptionValue =
    typeof input.description === 'string'
      ? input.description.trim().length > 0
        ? input.description.trim()
        : null
      : null;

  const now = new Date().toISOString();
  const created: CreateWorldNodeCreatedEntry[] = [];

  try {
    db.exec('BEGIN IMMEDIATE');

    const cachedAgain = db
      .prepare(
        `SELECT result FROM world_node_create_idempotency
         WHERE world_profile_id = ? AND idempotency_key = ?`,
      )
      .get(worldId, key) as { result: string } | undefined;
    if (cachedAgain) {
      db.exec('COMMIT');
      return { ok: true, value: JSON.parse(cachedAgain.result) as CreateWorldNodeResult };
    }

    const rootMapId = ensureWorldRootMap(db, worldId, now);
    let parentMapId: string | null = parentId ? primaryMapId(db, parentId) : null;
    // Continent under world root uses the world map; deeper tips require parent primary.
    if (!parentMapId) {
      if (parentId != null) {
        db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      parentMapId = rootMapId;
    }

    for (const ancestorKind of chain) {
      const phName = nextPlaceholderName(db, worldId, parentId, ancestorKind);
      const placeId = randomUUID();
      db.prepare(
        `INSERT INTO world_places (
           id, world_profile_id, parent_place_id, kind, name, description,
           status, seed_key, sort_order, revision, subtype, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, NULL, 'placeholder', NULL, 0, 0, NULL, ?, ?)`,
      ).run(placeId, worldId, parentId, ancestorKind, phName, now, now);
      const mapId = createPrimaryMap(
        db,
        worldId,
        placeId,
        ancestorKind,
        `${phName} (Karte)`,
        parentMapId,
        now,
      );
      created.push({
        placeId,
        kind: ancestorKind,
        name: phName,
        status: 'placeholder',
        mapId,
        role: 'ancestor_placeholder',
      });
      parentId = placeId;
      parentKind = ancestorKind;
      parentMapId = mapId;
    }

    const targetId = randomUUID();
    db.prepare(
      `INSERT INTO world_places (
         id, world_profile_id, parent_place_id, kind, name, description,
         status, seed_key, sort_order, revision, subtype, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'draft', NULL, 0, 0, ?, ?, ?)`,
    ).run(
      targetId,
      worldId,
      parentId,
      kind,
      name,
      descriptionValue,
      subtype,
      now,
      now,
    );
    const targetMapId = createPrimaryMap(
      db,
      worldId,
      targetId,
      kind,
      `${name} (Karte)`,
      parentMapId,
      now,
    );
    created.push({
      placeId: targetId,
      kind,
      name,
      status: 'draft',
      mapId: targetMapId,
      role: 'target',
    });

    const result: CreateWorldNodeResult = {
      worldProfileId: worldId,
      worldRootMapId: rootMapId,
      targetPlaceId: targetId,
      targetMapId,
      created,
      idempotencyKey: key,
    };

    db.prepare(
      `INSERT INTO world_node_create_idempotency
         (world_profile_id, idempotency_key, result, created_at)
       VALUES (?, ?, ?, ?)`,
    ).run(worldId, key, JSON.stringify(result), now);

    db.exec('COMMIT');
    return { ok: true, value: result };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, error: mapConstraintError(err) };
  }
}

export function renameWorldNodeOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: RenameWorldNodeInput,
): { ok: true; value: WorldPlaceVm } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!worldId || !placeId || !name) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }

  const existing = loadPlace(db, placeId);
  if (!existing || existing.world_profile_id !== worldId) {
    return { ok: false, error: 'P0002' };
  }

  const now = new Date().toISOString();

  try {
    db.exec('BEGIN IMMEDIATE');
    const row = loadPlace(db, placeId);
    if (!row || row.world_profile_id !== worldId) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'P0002' };
    }
    const status = row.status === 'placeholder' ? 'draft' : row.status;
    db.prepare(
      `UPDATE world_places SET
         name = ?,
         status = ?,
         revision = revision + 1,
         updated_at = ?
       WHERE id = ? AND world_profile_id = ?`,
    ).run(name, status, now, placeId, worldId);
    db.exec('COMMIT');
    const updated = loadPlace(db, placeId);
    if (!updated) return { ok: false, error: 'P0002' };
    return { ok: true, value: toPlaceVm(updated) };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, error: mapConstraintError(err) };
  }
}

export function reparentWorldNodeOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: ReparentWorldNodeInput,
): { ok: true; value: ReparentWorldNodeResult } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
  if (!worldId || !placeId) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }
  if (input.confirmRelocate !== true) return { ok: false, error: '22023' };

  const newParentId =
    typeof input.newParentPlaceId === 'string' && input.newParentPlaceId.trim().length > 0
      ? input.newParentPlaceId.trim()
      : null;
  if (newParentId === placeId) return { ok: false, error: '23514' };

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    // Revalidate hierarchy under the write lock (Codex P2 / concurrent upsertPlace).
    const row = loadPlace(db, placeId);
    if (!row || row.world_profile_id !== worldId) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'P0002' };
    }
    if (!isCanonicalKind(row.kind)) {
      db.exec('ROLLBACK');
      return { ok: false, error: '22023' };
    }

    let parentKind: string | null = null;
    if (newParentId) {
      if (newParentId === placeId) {
        db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      const descendants = descendantIds(db, worldId, placeId);
      if (descendants.includes(newParentId)) {
        db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      const parent = loadPlace(db, newParentId);
      if (!parent || parent.world_profile_id !== worldId) {
        db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      parentKind = parent.kind;
    }

    const need = requiredParentKind(row.kind);
    if (!tipSatisfies(need, parentKind)) {
      db.exec('ROLLBACK');
      return { ok: false, error: '23514' };
    }

    const rootMapId = ensureWorldRootMap(db, worldId, now);
    let parentMapId = newParentId ? primaryMapId(db, newParentId) : null;
    if (!parentMapId) parentMapId = rootMapId;

    db.prepare(
      `UPDATE world_places SET
         parent_place_id = ?,
         revision = revision + 1,
         updated_at = ?
       WHERE id = ? AND world_profile_id = ?`,
    ).run(newParentId, now, placeId, worldId);

    const pMapId = primaryMapId(db, placeId);
    if (pMapId) {
      markMapUnlocated(db, pMapId, parentMapId, now);
    }

    db.exec('COMMIT');
    const updated = loadPlace(db, placeId);
    if (!updated) return { ok: false, error: 'P0002' };
    return {
      ok: true,
      value: {
        place: toPlaceVm(updated),
        primaryMapId: pMapId,
        parentMapId,
        relocated: true,
      },
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, error: mapConstraintError(err) };
  }
}

export function duplicateWorldNodeOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: DuplicateWorldNodeInput,
): { ok: true; value: DuplicateWorldNodeResult } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
  if (!worldId || !placeId) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }

  const deep = input.deep === true;
  const now = new Date().toISOString();
  const created: DuplicateWorldNodeCreatedEntry[] = [];
  const idMap = new Map<string, string>();

  try {
    db.exec('BEGIN IMMEDIATE');
    const src = loadPlace(db, placeId);
    if (!src || src.world_profile_id !== worldId) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'P0002' };
    }
    const rootMapId = ensureWorldRootMap(db, worldId, now);
    let parentMapId = src.parent_place_id ? primaryMapId(db, src.parent_place_id) : null;
    if (!parentMapId) parentMapId = rootMapId;

    const rootId = randomUUID();
    const copyName = `${src.name} (Kopie)`;
    const srcExtra = db
      .prepare(`SELECT subtype, description, sort_order FROM world_places WHERE id = ?`)
      .get(placeId) as
      | { subtype: string | null; description: string | null; sort_order: number }
      | undefined;

    db.prepare(
      `INSERT INTO world_places (
         id, world_profile_id, parent_place_id, kind, name, description,
         status, seed_key, sort_order, revision, subtype, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'draft', NULL, ?, 0, ?, ?, ?)`,
    ).run(
      rootId,
      worldId,
      src.parent_place_id,
      src.kind,
      copyName,
      srcExtra?.description ?? src.description,
      srcExtra?.sort_order ?? src.sort_order,
      srcExtra?.subtype ?? null,
      now,
      now,
    );
    const rootMap = createPrimaryMap(
      db,
      worldId,
      rootId,
      src.kind,
      `${copyName} (Karte)`,
      parentMapId,
      now,
    );
    created.push({
      placeId: rootId,
      mapId: rootMap,
      sourcePlaceId: placeId,
      role: 'root',
    });
    idMap.set(placeId, rootId);

    if (deep) {
      type TreeRow = {
        id: string;
        parent_place_id: string | null;
        kind: string;
        name: string;
        description: string | null;
        subtype: string | null;
        sort_order: number;
        depth: number;
      };
      // Cycle-safe BFS (seen set); parent-before-child by depth for idMap inserts.
      const byDepth: TreeRow[] = [];
      const seen = new Set<string>([placeId]);
      let frontier = db
        .prepare(
          `SELECT id, parent_place_id, kind, name, description, subtype, sort_order
           FROM world_places
           WHERE world_profile_id = ? AND parent_place_id = ?`,
        )
        .all(worldId, placeId) as Omit<TreeRow, 'depth'>[];
      let depth = 1;
      while (frontier.length > 0) {
        const next: Omit<TreeRow, 'depth'>[] = [];
        for (const row of frontier) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          byDepth.push({ ...row, depth });
          const kids = db
            .prepare(
              `SELECT id, parent_place_id, kind, name, description, subtype, sort_order
               FROM world_places
               WHERE world_profile_id = ? AND parent_place_id = ?`,
            )
            .all(worldId, row.id) as Omit<TreeRow, 'depth'>[];
          for (const k of kids) {
            if (!seen.has(k.id)) next.push(k);
          }
        }
        frontier = next;
        depth += 1;
      }

      for (const row of byDepth) {
        const newParent = row.parent_place_id ? idMap.get(row.parent_place_id) : undefined;
        if (!newParent) {
          db.exec('ROLLBACK');
          return { ok: false, error: 'P0001' };
        }
        const childId = randomUUID();
        db.prepare(
          `INSERT INTO world_places (
             id, world_profile_id, parent_place_id, kind, name, description,
             status, seed_key, sort_order, revision, subtype, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'draft', NULL, ?, 0, ?, ?, ?)`,
        ).run(
          childId,
          worldId,
          newParent,
          row.kind,
          row.name,
          row.description,
          row.sort_order,
          row.subtype,
          now,
          now,
        );
        let childParentMap = primaryMapId(db, newParent);
        if (!childParentMap) childParentMap = rootMapId;
        const childMap = createPrimaryMap(
          db,
          worldId,
          childId,
          row.kind,
          `${row.name} (Karte)`,
          childParentMap,
          now,
        );
        idMap.set(row.id, childId);
        created.push({
          placeId: childId,
          mapId: childMap,
          sourcePlaceId: row.id,
          role: 'deep_copy',
        });
      }
    }

    db.exec('COMMIT');
    return {
      ok: true,
      value: {
        rootPlaceId: rootId,
        rootMapId: rootMap,
        deep,
        created,
      },
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, error: mapConstraintError(err) };
  }
}

export function previewWorldNodeConsequencesOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: PreviewWorldNodeConsequencesInput,
): { ok: true; value: PreviewWorldNodeConsequencesResult } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
  if (!worldId || !placeId) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }
  const preview = previewConsequencesUnlocked(db, worldId, placeId);
  if (!preview) return { ok: false, error: 'P0002' };
  return { ok: true, value: preview };
}

export function archiveWorldNodeSubtreeOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: ArchiveWorldNodeSubtreeInput,
): { ok: true; value: ArchiveWorldNodeSubtreeResult } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
  if (!worldId || !placeId) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    const preview = previewConsequencesUnlocked(db, worldId, placeId);
    if (!preview) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'P0002' };
    }
    if (preview.requiresConfirm && input.confirm !== true) {
      db.exec('ROLLBACK');
      return { ok: false, error: '22023' };
    }
    const placeIds = [...preview.descendantIds, placeId];
    const placeholders = placeIds.map(() => '?').join(',');
    db.prepare(
      `UPDATE world_places SET
         status = 'archived',
         revision = revision + 1,
         updated_at = ?
       WHERE world_profile_id = ? AND id IN (${placeholders})`,
    ).run(now, worldId, ...placeIds);
    const countRow = db.prepare(`SELECT changes() AS n`).get() as { n: number };
    db.exec('COMMIT');
    return {
      ok: true,
      value: {
        archivedCount: Number(countRow?.n ?? placeIds.length),
        placeIds,
        consequences: preview,
      },
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, error: mapConstraintError(err) };
  }
}

export function deleteWorldNodeOp(
  db: HostDatabase,
  canEdit: WorldEditGuard,
  actorIds: readonly string[],
  input: DeleteWorldNodeInput,
): { ok: true; value: DeleteWorldNodeResult } | { ok: false; error: string } {
  const worldId =
    typeof input.worldProfileId === 'string' ? input.worldProfileId.trim() : '';
  const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
  if (!worldId || !placeId) return { ok: false, error: '22023' };
  if (!canEdit(actorIds, worldId)) {
    return { ok: false, error: '42501' };
  }

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    const preview = previewConsequencesUnlocked(db, worldId, placeId);
    if (!preview) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'P0002' };
    }
    if (preview.requiresConfirm && input.confirm !== true) {
      db.exec('ROLLBACK');
      return { ok: false, error: '22023' };
    }

    const placeIds = [...preview.descendantIds, placeId];
    const placePh = placeIds.map(() => '?').join(',');

    const mapRows = db
      .prepare(
        `SELECT DISTINCT map_id AS id FROM world_place_map_links
         WHERE world_profile_id = ? AND place_id IN (${placePh})`,
      )
      .all(worldId, ...placeIds) as { id: string }[];
    const candidateMaps = mapRows.map((r) => r.id);

    db.prepare(
      `UPDATE saga_asset_bindings
       SET world_place_id = NULL, updated_at = ?
       WHERE world_place_id IN (${placePh})`,
    ).run(now, ...placeIds);

    db.prepare(
      `DELETE FROM world_place_map_links
       WHERE world_profile_id = ? AND place_id IN (${placePh})`,
    ).run(worldId, ...placeIds);

    db.prepare(
      `DELETE FROM world_places
       WHERE world_profile_id = ? AND id IN (${placePh})`,
    ).run(worldId, ...placeIds);
    const deletedPlaces = db.prepare(`SELECT changes() AS n`).get() as { n: number };

    const deletedMapIds: string[] = [];
    const preservedSharedMapIds: string[] = [];
    for (const mapId of candidateMaps) {
      const kindRow = db
        .prepare(`SELECT kind FROM world_atlas_maps WHERE id = ? AND world_profile_id = ?`)
        .get(mapId, worldId) as { kind: string } | undefined;
      if (!kindRow || kindRow.kind === 'world') continue;
      const remaining = db
        .prepare(`SELECT COUNT(*) AS n FROM world_place_map_links WHERE map_id = ?`)
        .get(mapId) as { n: number };
      if (Number(remaining?.n ?? 0) > 0) {
        // Corrective vs legacy RPC-DATA-SHARED-MAP-DELETE: keep maps still linked outside subtree.
        preservedSharedMapIds.push(mapId);
        continue;
      }
      db.prepare(
        `DELETE FROM world_atlas_maps WHERE id = ? AND world_profile_id = ? AND kind <> 'world'`,
      ).run(mapId, worldId);
      deletedMapIds.push(mapId);
    }

    db.exec('COMMIT');
    return {
      ok: true,
      value: {
        deletedCount: Number(deletedPlaces?.n ?? placeIds.length),
        placeIds,
        consequences: preview,
        deletedMapIds,
        preservedSharedMapIds,
      },
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, error: mapConstraintError(err) };
  }
}
