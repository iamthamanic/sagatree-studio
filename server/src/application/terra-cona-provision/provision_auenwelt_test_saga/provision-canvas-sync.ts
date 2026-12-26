/**
 * World places, maps, canvas refresh checks, and obsolete row cleanup for Terra Cona provisioning.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/provision-canvas-sync.ts
 */
import type { HostDatabase } from '../../../persistence/index.ts';
import {
  AUENWELT_CANVAS_REVISION,
  AUENWELT_DATA_VERSION,
  AUENWELT_PACKAGE_ID,
} from './constants.ts';
import { crosswalkKey } from './crosswalk.ts';
import {
  buildMapGeneratorMeta,
  isRecord,
  loadCanvas,
  parseJsonUnknown,
  scopedId,
  stableJson,
  type MapSeed,
  type PlaceSeed,
  type ResolveOrCreateFn,
  type TerraConaHierarchy,
} from './provision-helpers.ts';

/** True when a null-canvas region map still carries a full Terra Cona world document. */
function needsStaleWorldCanvasClear(rawMeta: string | null | undefined): boolean {
  if (!rawMeta) return false;
  try {
    const meta = JSON.parse(rawMeta) as Record<string, unknown>;
    const canvas = meta.unifiedCanvas as Record<string, unknown> | undefined;
    if (!canvas || typeof canvas !== 'object') return false;
    if (canvas._auenweltHint) return false;
    const hf = canvas.heightfield as { cols?: number } | undefined;
    if ((hf?.cols ?? 0) >= 64) return true;
    const labels = meta.atlasLabels;
    return Array.isArray(labels) && labels.length >= 50;
  } catch {
    return false;
  }
}

function needsCanvasRefresh(rawMeta: string | null | undefined): boolean {
  if (!rawMeta) return true;
  try {
    const meta = JSON.parse(rawMeta) as Record<string, unknown>;
    const rev = typeof meta.canvasRevision === 'number' ? meta.canvasRevision : 0;
    if (rev < AUENWELT_CANVAS_REVISION) return true;
    const hier =
      typeof meta.hierarchyRevision === 'number'
        ? meta.hierarchyRevision
        : typeof meta.canvasRevision === 'number'
          ? meta.canvasRevision
          : 0;
    if (hier < AUENWELT_CANVAS_REVISION) return true;
    const canvas = meta.unifiedCanvas as Record<string, unknown> | undefined;
    if (!canvas || typeof canvas !== 'object') return true;
    if (canvas._auenweltHint) return true;
    const rooms = Array.isArray(canvas.rooms) ? canvas.rooms : [];
    // Legacy mega-grass stub from Phase B 1.0.0
    if (
      rooms.some(
        (r) =>
          r &&
          typeof r === 'object' &&
          (r as { id?: string }).id === 'g.land' &&
          (r as { material?: string }).material === 'gras',
      )
    ) {
      return true;
    }
    const seed = typeof meta.seed === 'string' ? meta.seed : '';
    // Dense atlasLabels belong on world/continent Terra Cona parents only — settlement /
    // indoor fixture maps intentionally omit them and must not force a full canvas rewrite.
    const expectsDenseAtlasLabels =
      seed.includes('auenwelt.v1.map.world') ||
      seed.includes('auenwelt.v1.map.continent.terra-cona');
    if (expectsDenseAtlasLabels) {
      const labels = meta.atlasLabels;
      if (!Array.isArray(labels) || labels.length < 50) return true;
      const basemap = typeof meta.basemapPublicUrl === 'string' ? meta.basemapPublicUrl : '';
      if (
        !basemap.includes('terra-cona-world-map-v8-unlabeled') &&
        !basemap.includes('terra-cona-basemap.png')
      ) {
        return true;
      }
      if (basemap.includes('terra-cona-basemap.png') && meta.canvasRevision !== AUENWELT_CANVAS_REVISION) {
        return true;
      }
    }
    // Integrations-Spike: world/continent Terra Cona canvases must carry heightfield.
    if (
      seed.includes('auenwelt.v1.map.world') ||
      seed.includes('auenwelt.v1.map.continent.terra-cona') ||
      seed.includes('auenwelt.v1.map.country.')
    ) {
      const hf = canvas.heightfield;
      if (!hf || typeof hf !== 'object' || !Array.isArray((hf as { heights?: unknown }).heights)) {
        return true;
      }
    }
    if (seed.includes('auenwelt.v1.map.place.burg.16')) {
      const src = typeof canvas._auenweltSource === 'string' ? canvas._auenweltSource : '';
      // Accept v1+ settlement stamps (v2 hand layout; v3+ UA-SETTLE-GEN).
      if (!src.startsWith('terra-cona-vlonvhel-settlement-v')) return true;
    }
    // Non-demo capital settlements must not reuse the world heightfield as a fake city.
    if (/auenwelt\.v1\.map\.place\.burg\.\d+/.test(seed) && !seed.includes('burg.16')) {
      const src = typeof canvas._auenweltSource === 'string' ? canvas._auenweltSource : '';
      const hf = canvas.heightfield as { cols?: number } | undefined;
      if (src.includes('terra-cona-azgaar') || src.includes('terra-cona-world') || (hf?.cols ?? 0) >= 64) {
        return true;
      }
      if (!src.includes('stamp-settlement-empty')) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function rewriteLegacyAuenweltBasemapUrls(
  meta: Record<string, unknown>,
): Record<string, unknown> | null {
  let changed = false;
  let next: Record<string, unknown> = meta;
  if (typeof meta.basemapPublicUrl === 'string' && meta.basemapPublicUrl.startsWith('/auenwelt/')) {
    next = {
      ...next,
      basemapPublicUrl: meta.basemapPublicUrl.replace(/^\/auenwelt\//, '/terra-cona/'),
    };
    changed = true;
  }
  if (isRecord(meta.basemapTileLayer)) {
    let tileChanged = false;
    const nextTile: Record<string, unknown> = { ...meta.basemapTileLayer };
    for (const [key, value] of Object.entries(nextTile)) {
      if (typeof value === 'string' && value.startsWith('/auenwelt/')) {
        nextTile[key] = value.replace(/^\/auenwelt\//, '/terra-cona/');
        tileChanged = true;
      }
    }
    if (tileChanged) {
      next = { ...next, basemapTileLayer: nextTile };
      changed = true;
    }
  }
  return changed ? next : null;
}

function atlasLabelsNeedRefresh(
  rawMeta: string | null | undefined,
  expectedLabels: unknown,
): Record<string, unknown> | null {
  if (!Array.isArray(expectedLabels) || expectedLabels.length === 0) return null;
  const parsed = parseJsonUnknown(rawMeta);
  if (!isRecord(parsed)) return null;
  const labelsMatch = stableJson(parsed.atlasLabels) === stableJson(expectedLabels);
  const versionMatch = parsed.dataVersion === AUENWELT_DATA_VERSION;
  if (labelsMatch && versionMatch) return null;
  return {
    ...parsed,
    atlasLabels: expectedLabels,
    dataVersion: AUENWELT_DATA_VERSION,
  };
}

export function syncPlacesAndMaps(params: {
  readonly db: HostDatabase;
  readonly dryRun: boolean;
  readonly ownerUserId: string;
  readonly worldId: string;
  readonly fixtureDir: string;
  readonly hierarchy: TerraConaHierarchy;
  readonly placeSeeds: readonly PlaceSeed[];
  readonly mapSeeds: readonly MapSeed[];
  readonly obsoleteSourceIds: ReadonlySet<string>;
  readonly existing: Map<string, string>;
  readonly byKind: Record<string, number>;
  readonly now: string;
  readonly resolveOrCreate: ResolveOrCreateFn;
}): { readonly placeIds: Map<string, string>; readonly upgradedHierarchyAnchors: boolean } {
  const {
    db,
    dryRun,
    ownerUserId,
    worldId,
    fixtureDir,
    hierarchy,
    placeSeeds,
    mapSeeds,
    obsoleteSourceIds,
    existing,
    byKind,
    now,
    resolveOrCreate,
  } = params;

  // Places (Terra Cona hierarchy — create + rename sync)
  const placeIds = new Map<string, string>();
  for (const place of placeSeeds) {
    const res = resolveOrCreate('place', place.sourceId, () => scopedId(ownerUserId, place.seedKey));
    placeIds.set(place.sourceId, res.id);
    placeIds.set(place.seedKey, res.id);
    if (!dryRun) {
      const parentId = place.parentSourceId ? placeIds.get(place.parentSourceId) ?? null : null;
      if (res.created) {
        db.prepare(
          `INSERT INTO world_places
           (id, world_profile_id, parent_place_id, kind, name, description, status,
            seed_key, sort_order, revision, subtype, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'canonical', ?, ?, 0, ?, ?, ?)`,
        ).run(
          res.id,
          worldId,
          parentId,
          place.kind,
          place.name,
          place.description,
          place.seedKey,
          place.sortOrder,
          place.subtype,
          now,
          now,
        );
      } else {
        db.prepare(
          `UPDATE world_places
           SET parent_place_id = ?, kind = ?, name = ?, description = ?, status = 'canonical',
               sort_order = ?, subtype = ?, updated_at = ?
           WHERE id = ? AND world_profile_id = ?`,
        ).run(
          parentId,
          place.kind,
          place.name,
          place.description,
          place.sortOrder,
          place.subtype,
          now,
          res.id,
          worldId,
        );
        byKind._placeSynced = (byKind._placeSynced ?? 0) + 1;
      }
    }
  }

  // Archive Phase-B fantasy placeholders (Westbogen / Lindenmark / Brückefurt …)
  if (!dryRun) {
    for (const obsoleteId of obsoleteSourceIds) {
      const key = crosswalkKey('place', obsoleteId);
      const runtimeId = existing.get(key);
      if (!runtimeId) continue;
      db.prepare(
        `UPDATE world_places
         SET status = 'archived', name = CASE
           WHEN name LIKE '(alt)%' THEN name
           ELSE '(alt) ' || name
         END, updated_at = ?
         WHERE id = ? AND world_profile_id = ? AND status != 'archived'`,
      ).run(now, runtimeId, worldId);
      byKind._obsoleteArchived = (byKind._obsoleteArchived ?? 0) + 1;
    }
  }

  // Maps + links (refresh Terra Cona parent canvases when revision lags)
  const mapIds = new Map<string, string>();
  let upgradedHierarchyAnchors = false;
  for (const map of mapSeeds) {
    const res = resolveOrCreate('map', map.sourceId, () => scopedId(ownerUserId, map.seedKey));
    mapIds.set(map.sourceId, res.id);
    if (!dryRun) {
      const parentMapId = map.parentMapSourceId
        ? mapIds.get(map.parentMapSourceId) ?? null
        : null;
      const canvas = loadCanvas(fixtureDir, map.canvasRelPath, map.title);
      const generatorMeta = buildMapGeneratorMeta({
        fixtureDir,
        map,
        parentMapId,
        canvas,
      });
      let refreshedMapRow = false;
      if (res.created) {
        db.prepare(
          `INSERT INTO world_atlas_maps (
             id, world_profile_id, parent_map_id, kind, title, sort_order,
             bounds, layers, generator_meta, revision, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          res.id,
          worldId,
          parentMapId,
          map.kind,
          map.title,
          map.sortOrder,
          JSON.stringify({ minX: 0, minY: 0, maxX: 1000, maxY: 1000 }),
          JSON.stringify({ type: 'FeatureCollection', features: [] }),
          JSON.stringify(generatorMeta),
          now,
          now,
        );
      } else {
        const existingMap = db
          .prepare(`SELECT generator_meta, revision, title FROM world_atlas_maps WHERE id = ?`)
          .get(res.id) as
          | { generator_meta: string | null; revision: number; title: string }
          | undefined;
        let existingHierRev = 0;
        try {
          const parsed = existingMap?.generator_meta
            ? (JSON.parse(existingMap.generator_meta) as Record<string, unknown>)
            : null;
          existingHierRev =
            typeof parsed?.hierarchyRevision === 'number'
              ? parsed.hierarchyRevision
              : typeof parsed?.canvasRevision === 'number'
                ? parsed.canvasRevision
                : 0;
        } catch {
          existingHierRev = 0;
        }
        // Refresh fixture-backed canvases when revision/heightfield/settlement lags, and
        // clear stale full-world docs or stale hierarchy revisions from state/burg maps.
        const refreshCanvas =
          existingMap &&
          ((Boolean(map.canvasRelPath) && needsCanvasRefresh(existingMap.generator_meta)) ||
            (!map.canvasRelPath &&
              (needsStaleWorldCanvasClear(existingMap.generator_meta) ||
                existingHierRev < AUENWELT_CANVAS_REVISION)));
        if (existingMap && existingHierRev < AUENWELT_CANVAS_REVISION) {
          upgradedHierarchyAnchors = true;
        }
        if (refreshCanvas) {
          refreshedMapRow = true;
          db.prepare(
            `UPDATE world_atlas_maps
             SET title = ?, parent_map_id = ?, sort_order = ?, generator_meta = ?,
                 revision = ?, updated_at = ?
             WHERE id = ?`,
          ).run(
            map.title,
            parentMapId,
            map.sortOrder,
            JSON.stringify(generatorMeta),
            (existingMap?.revision ?? 0) + 1,
            now,
            res.id,
          );
          byKind._canvasRefreshed = (byKind._canvasRefreshed ?? 0) + 1;
        } else if (existingMap) {
          const refreshedLabels = atlasLabelsNeedRefresh(
            existingMap.generator_meta,
            generatorMeta.atlasLabels,
          );
          const baseMeta = refreshedLabels ?? parseJsonUnknown(existingMap.generator_meta);
          const rewrittenBasemap = isRecord(baseMeta)
            ? rewriteLegacyAuenweltBasemapUrls(baseMeta)
            : null;
          const nextMeta = rewrittenBasemap ?? refreshedLabels;
          const titleChanged = existingMap.title !== map.title;
          if (nextMeta || titleChanged) {
            db.prepare(
              `UPDATE world_atlas_maps
               SET title = ?, parent_map_id = ?, sort_order = ?, generator_meta = ?,
                   revision = ?, updated_at = ?
               WHERE id = ?`,
            ).run(
              map.title,
              parentMapId,
              map.sortOrder,
              nextMeta ? JSON.stringify(nextMeta) : existingMap.generator_meta,
              existingMap.revision + 1,
              now,
              res.id,
            );
            if (refreshedLabels) {
              byKind._atlasLabelsRefreshed = (byKind._atlasLabelsRefreshed ?? 0) + 1;
            }
            if (rewrittenBasemap) {
              byKind._basemapUrlMigrated = (byKind._basemapUrlMigrated ?? 0) + 1;
            }
          }
        }
      }
      if (map.placeSeedKey) {
        const placeId = placeIds.get(map.placeSeedKey);
        if (placeId) {
          const linkSource = `link:${map.sourceId}`;
          const linkRes = resolveOrCreate('place_map_link', linkSource, () =>
            scopedId(ownerUserId, linkSource),
          );
          const linkAnchor =
            map.sourceId.startsWith('map:state:') || map.sourceId.startsWith('map:burg:')
              ? { x: 500, y: 500 }
              : { x: map.parentAnchor.centerX, y: map.parentAnchor.centerY };
          if (linkRes.created) {
            db.prepare(
              `INSERT INTO world_place_map_links
               (id, world_profile_id, place_id, map_id, usage, feature_id, anchor, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'primary', NULL, ?, ?, ?)`,
            ).run(
              linkRes.id,
              worldId,
              placeId,
              res.id,
              JSON.stringify(linkAnchor),
              now,
              now,
            );
          } else if (refreshedMapRow) {
            db.prepare(
              `UPDATE world_place_map_links
               SET anchor = ?, updated_at = ?
               WHERE id = ?`,
            ).run(JSON.stringify(linkAnchor), now, linkRes.id);
          }
        }
      }
    } else if (dryRun && map.placeSeedKey) {
      resolveOrCreate('place_map_link', `link:${map.sourceId}`, () =>
        scopedId(ownerUserId, `link:${map.sourceId}`),
      );
    }
  }

  // Remove obsolete Phase-B map rows (Lindenmark / Brückefurt). Maps have no archive
  // status column; listMaps returns every world row, so title-prefix was ineffective.
  if (!dryRun) {
    for (const obsoleteMap of hierarchy.obsoleteMapSourceIds ?? ['map:country', 'map:place']) {
      const key = crosswalkKey('map', obsoleteMap);
      const runtimeId = existing.get(key);
      if (!runtimeId) continue;
      const del = db
        .prepare(`DELETE FROM world_atlas_maps WHERE id = ? AND world_profile_id = ?`)
        .run(runtimeId, worldId);
      if (del.changes > 0) {
        db.prepare(
          `DELETE FROM auenwelt_import_crosswalk
           WHERE owner_user_id = ? AND package_id = ? AND data_version = ?
             AND entity_kind = 'map' AND source_id = ?`,
        ).run(ownerUserId, AUENWELT_PACKAGE_ID, AUENWELT_DATA_VERSION, obsoleteMap);
        existing.delete(key);
        byKind._obsoleteMapsDeleted = (byKind._obsoleteMapsDeleted ?? 0) + 1;
      }
    }
  }

  // Shared primary links (non-capital burgs → state map; place.anchor in state-local coords)
  for (const place of placeSeeds) {
    const mapSourceId = place.primaryMapSourceId;
    if (!mapSourceId) continue;
    // Capitals / states already linked via map.placeSeedKey — skip duplicate link source.
    if (mapSeeds.some((m) => m.sourceId === mapSourceId && m.placeSeedKey === place.seedKey)) {
      continue;
    }
    const placeId = placeIds.get(place.sourceId);
    const mapId = mapIds.get(mapSourceId);
    if (!placeId || !mapId) continue;
    const linkSource = `link:place:${place.sourceId}`;
    if (dryRun) {
      resolveOrCreate('place_map_link', linkSource, () => scopedId(ownerUserId, linkSource));
      continue;
    }
    const linkRes = resolveOrCreate('place_map_link', linkSource, () =>
      scopedId(ownerUserId, linkSource),
    );
    const anchorJson = JSON.stringify({
      x: place.anchor?.x ?? 500,
      y: place.anchor?.y ?? 500,
    });
    if (linkRes.created) {
      db.prepare(
        `INSERT INTO world_place_map_links
         (id, world_profile_id, place_id, map_id, usage, feature_id, anchor, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'primary', NULL, ?, ?, ?)`,
      ).run(
        linkRes.id,
        worldId,
        placeId,
        mapId,
        anchorJson,
        now,
        now,
      );
    } else if (upgradedHierarchyAnchors) {
      db.prepare(
        `UPDATE world_place_map_links
         SET anchor = ?, updated_at = ?
         WHERE id = ?`,
      ).run(anchorJson, now, linkRes.id);
    }
  }

  return { placeIds, upgradedHierarchyAnchors };
}
