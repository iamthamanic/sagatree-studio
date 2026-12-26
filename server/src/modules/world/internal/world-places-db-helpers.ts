/**
 * Low-level SQLite helpers for world_places and linked primary atlas maps.
 * Private — import only from world public API.
 * Location: server/src/modules/world/internal/world-places-db-helpers.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import { mapKindForNode, placeholderStem } from './world-create-helpers.ts';
import {
  DEFAULT_MAP_BOUNDS,
  EMPTY_LAYERS,
  type LinkRow,
  type PlaceRow,
  type PreviewWorldNodeConsequencesResult,
} from './world-places-types.ts';

export function loadPlace(db: HostDatabase, placeId: string): PlaceRow | null {
  return (
    (db
      .prepare(
        `SELECT id, world_profile_id, parent_place_id, kind, name, description,
                status, seed_key, sort_order, revision, naming_style_tags_json
         FROM world_places WHERE id = ?`,
      )
      .get(placeId) as PlaceRow | undefined) ?? null
  );
}

export function loadLink(db: HostDatabase, linkId: string): LinkRow | null {
  return (
    (db
      .prepare(
        `SELECT id, world_profile_id, place_id, map_id, usage, feature_id, anchor
         FROM world_place_map_links WHERE id = ?`,
      )
      .get(linkId) as LinkRow | undefined) ?? null
  );
}

export function wouldCreateCycle(
  db: HostDatabase,
  placeId: string,
  parentPlaceId: string | null,
): boolean {
  if (!parentPlaceId) return false;
  if (parentPlaceId === placeId) return true;
  let current: string | null = parentPlaceId;
  const seen = new Set<string>();
  while (current) {
    if (current === placeId) return true;
    if (seen.has(current)) return true;
    seen.add(current);
    const row = loadPlace(db, current);
    current = row?.parent_place_id ?? null;
  }
  return false;
}

/**
 * Parity with trg_world_places_same_world + parent_not_self; host also rejects cycles
 * (worldbuilder 104 cycle ERRCODE) before committing.
 */
export function enforceParentEdge(
  db: HostDatabase,
  worldId: string,
  placeId: string | null,
  parentPlaceId: string | null,
): { ok: true } | { ok: false; error: string } {
  if (!parentPlaceId) return { ok: true };
  if (placeId && parentPlaceId === placeId) return { ok: false, error: '23514' };
  const parent = loadPlace(db, parentPlaceId);
  if (!parent || parent.world_profile_id !== worldId) {
    return { ok: false, error: '23514' };
  }
  if (placeId && wouldCreateCycle(db, placeId, parentPlaceId)) {
    return { ok: false, error: '23514' };
  }
  return { ok: true };
}

export function ensureWorldRootMap(db: HostDatabase, worldId: string, now: string): string {
  const existing = db
    .prepare(
      `SELECT id FROM world_atlas_maps
       WHERE world_profile_id = ?
         AND kind = 'world'
         AND parent_map_id IS NULL
       ORDER BY sort_order ASC, created_at ASC
       LIMIT 1`,
    )
    .get(worldId) as { id: string } | undefined;
  if (existing) return existing.id;

  const id = randomUUID();
  db.prepare(
    `INSERT INTO world_atlas_maps (
       id, world_profile_id, parent_map_id, kind, title, sort_order,
       bounds, layers, generator_meta, revision, created_at, updated_at
     ) VALUES (?, ?, NULL, 'world', 'Weltkarte', 0, ?, ?, ?, 0, ?, ?)`,
  ).run(
    id,
    worldId,
    DEFAULT_MAP_BOUNDS,
    EMPTY_LAYERS,
    JSON.stringify({ engine: 'unified_canvas', mapStatus: 'unsketched' }),
    now,
    now,
  );
  return id;
}

export function primaryMapId(db: HostDatabase, placeId: string): string | null {
  const row = db
    .prepare(
      `SELECT map_id AS id FROM world_place_map_links
       WHERE place_id = ? AND usage = 'primary'
       LIMIT 1`,
    )
    .get(placeId) as { id: string } | undefined;
  return row?.id ?? null;
}

export function nextPlaceholderName(
  db: HostDatabase,
  worldId: string,
  parentId: string | null,
  kind: string,
): string {
  const stem = placeholderStem(kind);
  const row = db
    .prepare(
      parentId === null
        ? `SELECT COUNT(*) AS n FROM world_places
           WHERE world_profile_id = ? AND kind = ? AND status = 'placeholder'
             AND parent_place_id IS NULL`
        : `SELECT COUNT(*) AS n FROM world_places
           WHERE world_profile_id = ? AND kind = ? AND status = 'placeholder'
             AND parent_place_id = ?`,
    )
    .get(...(parentId === null ? [worldId, kind] : [worldId, kind, parentId])) as { n: number };
  return `${stem} ${Number(row.n) + 1}`;
}

export function createPrimaryMap(
  db: HostDatabase,
  worldId: string,
  placeId: string,
  kind: string,
  title: string,
  parentMapId: string,
  now: string,
): string {
  const mapId = randomUUID();
  const mapKind = mapKindForNode(kind);
  db.prepare(
    `INSERT INTO world_atlas_maps (
       id, world_profile_id, parent_map_id, kind, title, sort_order,
       bounds, layers, generator_meta, revision, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, ?)`,
  ).run(
    mapId,
    worldId,
    parentMapId,
    mapKind,
    title,
    DEFAULT_MAP_BOUNDS,
    EMPTY_LAYERS,
    JSON.stringify({
      engine: 'unified_canvas',
      mapStatus: 'unlocated',
      placeId,
    }),
    now,
    now,
  );
  const linkId = randomUUID();
  db.prepare(
    `INSERT INTO world_place_map_links (
       id, world_profile_id, place_id, map_id, usage, feature_id, anchor,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'primary', NULL, '{}', ?, ?)`,
  ).run(linkId, worldId, placeId, mapId, now, now);
  return mapId;
}

export function descendantIds(db: HostDatabase, worldId: string, rootPlaceId: string): string[] {
  // Single recursive CTE under the write lock (UNION dedupes cycles).
  const rows = db
    .prepare(
      `WITH RECURSIVE tree(id) AS (
         SELECT id FROM world_places
         WHERE world_profile_id = ? AND parent_place_id = ?
         UNION
         SELECT p.id FROM world_places p
         INNER JOIN tree t ON p.parent_place_id = t.id
         WHERE p.world_profile_id = ?
       )
       SELECT id FROM tree`,
    )
    .all(worldId, rootPlaceId, worldId) as { id: string }[];
  return rows.map((r) => r.id);
}

export function markMapUnlocated(
  db: HostDatabase,
  mapId: string,
  parentMapId: string,
  now: string,
): void {
  const row = db
    .prepare(`SELECT generator_meta FROM world_atlas_maps WHERE id = ?`)
    .get(mapId) as { generator_meta: string } | undefined;
  let meta: Record<string, unknown> = {};
  if (row?.generator_meta) {
    try {
      const parsed: unknown = JSON.parse(row.generator_meta);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        meta = { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      meta = {};
    }
  }
  meta.mapStatus = 'unlocated';
  db.prepare(
    `UPDATE world_atlas_maps SET
       parent_map_id = ?,
       generator_meta = ?,
       revision = revision + 1,
       updated_at = ?
     WHERE id = ?`,
  ).run(parentMapId, JSON.stringify(meta), now, mapId);
}

export function previewConsequencesUnlocked(
  db: HostDatabase,
  worldId: string,
  placeId: string,
): PreviewWorldNodeConsequencesResult | null {
  const row = loadPlace(db, placeId);
  if (!row || row.world_profile_id !== worldId) return null;
  const descendants = descendantIds(db, worldId, placeId);
  const childCount = descendants.length;
  const placeholders = [placeId, ...descendants].map(() => '?').join(',');
  const bindRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM saga_asset_bindings
       WHERE world_place_id IN (${placeholders})`,
    )
    .get(placeId, ...descendants) as { n: number };
  const sagaBindingCount = Number(bindRow?.n ?? 0);
  return {
    placeId,
    childCount,
    sagaBindingCount,
    requiresConfirm: childCount > 0 || sagaBindingCount > 0,
    descendantIds: descendants,
  };
}
