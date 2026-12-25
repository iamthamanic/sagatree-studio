/**
 * world_atlas_maps persistence (RPC-ATLAS-MAPS / #862).
 * Private — import only from world public API.
 * Location: server/src/modules/world/internal/world-atlas-store.ts
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  filterPartyLayers,
  redactPartyGeneratorMeta,
} from './party-map-projection.ts';
import type { HostDatabase } from '../../../persistence/open-database.ts';

const ParentAnchorSchema = z.object({
  parentMapId: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : null),
    z.string().min(1).nullable(),
  ),
  centerX: z.preprocess((v) => (v == null ? undefined : Number(v)), z.number().finite().optional()),
  centerY: z.preprocess((v) => (v == null ? undefined : Number(v)), z.number().finite().optional()),
  extentX: z.preprocess((value) => Number(value), z.number().finite().positive()),
  extentY: z.preprocess((value) => Number(value), z.number().finite().positive()),
  rotationRad: z.preprocess((value) => (value == null ? 0 : Number(value)), z.number().finite()),
});

const GeneratorMetaRecordSchema = z.record(z.string(), z.unknown());

const NonEmptyTrimmedIdSchema = z.string().trim().min(1);

const CycleParentLinkRawRowSchema = z.object({
  parentMapId: z.unknown().optional(),
  anchorParentMapId: z.unknown().optional(),
});

export type PartyRevealedAtlasMapIds = (
  worldProfileId: string,
  projectId: string,
) => readonly string[];

export type WorldAtlasMapKind =
  | 'world'
  | 'region'
  | 'settlement'
  | 'scene'
  | 'legacy_tiles';

export type WorldAtlasMapSummary = {
  readonly id: string;
  readonly worldProfileId: string;
  readonly parentMapId: string | null;
  readonly kind: WorldAtlasMapKind;
  readonly title: string;
  readonly sortOrder: number;
  readonly revision: number;
  readonly updatedAt: string | null;
  readonly hasAzgaarMap: boolean;
  readonly hasBasemap: boolean;
};

export type WorldAtlasMapVm = WorldAtlasMapSummary & {
  readonly bounds: Record<string, unknown>;
  readonly layers: Record<string, unknown>;
  readonly basemapStoragePath: string | null;
  readonly azgaarMapStoragePath: string | null;
  readonly generatorMeta: Record<string, unknown>;
};

export type WorldAtlasUpsertConflict = {
  readonly currentRevision: number;
  readonly currentMap: WorldAtlasMapVm;
};

export type WorldAtlasUpsertResult =
  | { readonly ok: true; readonly value: WorldAtlasMapVm }
  | { readonly ok: false; readonly error: string; readonly conflict?: WorldAtlasUpsertConflict };

export type UpsertWorldAtlasMapInput = {
  readonly worldProfileId: string;
  readonly mapId: string | null;
  readonly parentMapId: string | null;
  readonly kind: string | null;
  readonly title: string | null;
  readonly sortOrder: number | null;
  readonly bounds: Record<string, unknown> | null;
  readonly layers: Record<string, unknown> | null;
  readonly basemapStoragePath: string | null;
  readonly azgaarMapStoragePath: string | null;
  readonly generatorMeta: Record<string, unknown> | null;
  readonly expectedRevision: number | null;
};

const ALLOWED_KINDS: readonly WorldAtlasMapKind[] = [
  'world',
  'region',
  'settlement',
  'scene',
  'legacy_tiles',
];

const EMPTY_LAYERS: Record<string, unknown> = { type: 'FeatureCollection', features: [] };
const DEFAULT_BOUNDS: Record<string, unknown> = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };

type MapRow = {
  id: string;
  world_profile_id: string;
  parent_map_id: string | null;
  kind: string;
  title: string;
  sort_order: number;
  bounds: string;
  layers: string;
  basemap_storage_path: string | null;
  azgaar_map_storage_path: string | null;
  generator_meta: string;
  revision: number;
  updated_at: string | null;
};

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as unknown;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    /* fall through */
  }
  return {};
}

function isAllowedKind(kind: string): kind is WorldAtlasMapKind {
  return (ALLOWED_KINDS as readonly string[]).includes(kind);
}

function slugBuildingPartStrict(raw: string): string | null {
  const lowered = raw
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return lowered.length > 0 ? lowered : null;
}

function fnv1a32BuildingKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function deriveCanonicalBuildingKey(capital: string, buildingId: string): string | null {
  const cap = slugBuildingPartStrict(capital);
  const bldg = slugBuildingPartStrict(buildingId);
  if (!cap || !bldg) return null;
  const raw = `tc-bldg:${cap}:${bldg}`;
  if (raw.length <= 120) return raw;
  const suffix = fnv1a32BuildingKey(`${capital}\0${buildingId}`);
  const safeCap = cap.slice(0, 32).replace(/-+$/g, '') || 'cap';
  const maxBldgLen = Math.max(8, 120 - 'tc-bldg:'.length - safeCap.length - 10);
  const safeBldg = bldg.slice(0, maxBldgLen).replace(/-+$/g, '') || 'bldg';
  return `tc-bldg:${safeCap}:${safeBldg}-${suffix}`;
}

function isMalformedOrTrueSecretFlag(rec: Record<string, unknown>): 'secret' | 'public' | 'unset' {
  if (!Object.hasOwn(rec, 'interiorSecretForPlayers') || rec.interiorSecretForPlayers === undefined) {
    return 'unset';
  }
  if (rec.interiorSecretForPlayers === false) return 'public';
  // Fail closed on true AND any malformed non-boolean value ("true", 1, {}).
  return 'secret';
}

export class WorldAtlasStore {
  readonly #db: HostDatabase;
  readonly #canAccessWorld: (actorIds: readonly string[], worldId: string) => boolean;
  readonly #resolveSagaProject: (worldId: string, sagaPublicId: string) => string | null;
  readonly #isActiveProjectMember: (projectId: string, actorIds: readonly string[]) => boolean;
  readonly #partyRevealedMapIds: PartyRevealedAtlasMapIds;

  constructor(
    db: HostDatabase,
    deps: {
      readonly canAccessWorld: (actorIds: readonly string[], worldId: string) => boolean;
      readonly resolveSagaProject: (worldId: string, sagaPublicId: string) => string | null;
      readonly isActiveProjectMember: (projectId: string, actorIds: readonly string[]) => boolean;
      readonly partyRevealedMapIds: PartyRevealedAtlasMapIds;
    },
  ) {
    this.#db = db;
    this.#canAccessWorld = deps.canAccessWorld;
    this.#resolveSagaProject = deps.resolveSagaProject;
    this.#isActiveProjectMember = deps.isActiveProjectMember;
    this.#partyRevealedMapIds = deps.partyRevealedMapIds;
  }

  isWorldOwner(actorIds: readonly string[], worldId: string): boolean {
    const ids = actorIds.filter((id) => typeof id === 'string' && id.length > 0);
    if (ids.length === 0) return false;
    const placeholders = ids.map(() => '?').join(',');
    const row = this.#db
      .prepare(
        `SELECT 1 AS ok FROM worlds WHERE id = ? AND owner_user_id IN (${placeholders})`,
      )
      .get(worldId, ...ids) as { ok: number } | undefined;
    return Boolean(row);
  }

  canReadWorld(actorIds: readonly string[], worldId: string): boolean {
    if (this.isWorldOwner(actorIds, worldId)) return true;
    return this.#canAccessWorld(actorIds, worldId);
  }

  canEditWorld(actorIds: readonly string[], worldId: string): boolean {
    return this.isWorldOwner(actorIds, worldId);
  }

  worldExists(worldId: string): boolean {
    const row = this.#db.prepare(`SELECT 1 AS ok FROM worlds WHERE id = ?`).get(worldId) as
      | { ok: number }
      | undefined;
    return Boolean(row);
  }

  mapBelongsToWorld(worldId: string, mapId: string): boolean {
    const row = this.#db
      .prepare(`SELECT 1 AS ok FROM world_atlas_maps WHERE id = ? AND world_profile_id = ? LIMIT 1`)
      .get(mapId, worldId) as { ok: number } | undefined;
    return Boolean(row);
  }

  #loadRow(mapId: string): MapRow | null {
    return (
      (this.#db
        .prepare(
          `SELECT id, world_profile_id, parent_map_id, kind, title, sort_order,
                  bounds, layers, basemap_storage_path, azgaar_map_storage_path,
                  generator_meta, revision, updated_at
           FROM world_atlas_maps WHERE id = ?`,
        )
        .get(mapId) as MapRow | undefined) ?? null
    );
  }

  #toSummary(
    row: MapRow,
    partyOnly: boolean,
    allowed: ReadonlySet<string> | readonly string[],
  ): WorldAtlasMapSummary {
    const allowedSet = allowed instanceof Set ? allowed : new Set(allowed);
    let parentMapId = row.parent_map_id;
    if (partyOnly && parentMapId !== null && !allowedSet.has(parentMapId)) {
      parentMapId = null;
    }
    return {
      id: row.id,
      worldProfileId: row.world_profile_id,
      parentMapId,
      kind: isAllowedKind(row.kind) ? row.kind : 'world',
      title: row.title,
      sortOrder: row.sort_order,
      revision: row.revision,
      updatedAt: row.updated_at,
      hasAzgaarMap: partyOnly ? false : row.azgaar_map_storage_path !== null,
      hasBasemap: row.basemap_storage_path !== null,
    };
  }

  #toVm(row: MapRow, partyOnly: boolean, allowed: readonly string[]): WorldAtlasMapVm {
    const summary = this.#toSummary(row, partyOnly, allowed);
    let layers = parseJsonObject(row.layers);
    if (!layers.type) layers = { ...EMPTY_LAYERS };
    let meta = parseJsonObject(row.generator_meta);
    let parentMapId = summary.parentMapId;
    if (partyOnly) {
      layers = filterPartyLayers(layers);
      meta = redactPartyGeneratorMeta(meta);
    }
    return {
      ...summary,
      parentMapId,
      bounds: parseJsonObject(row.bounds),
      layers,
      basemapStoragePath: row.basemap_storage_path,
      azgaarMapStoragePath: partyOnly ? null : row.azgaar_map_storage_path,
      generatorMeta: meta,
    };
  }

  #resolveProjectForSaga(
    worldId: string,
    sagaPublicId: string | null | undefined,
    actorIds: readonly string[],
  ): { ok: true; projectId: string | null } | { ok: false; error: string } {
    const saga = typeof sagaPublicId === 'string' ? sagaPublicId.trim() : '';
    if (!saga) return { ok: true, projectId: null };
    const projectId = this.#resolveSagaProject(worldId, saga);
    if (!projectId) return { ok: false, error: '42501' };
    if (!this.#isActiveProjectMember(projectId, actorIds)) {
      return { ok: false, error: '42501' };
    }
    return { ok: true, projectId };
  }

  #collectWorldSecretBuildingState(worldId: string): {
    readonly idState: ReadonlyMap<string, 'secret' | 'public'>;
    readonly scopedKeys: ReadonlySet<string>;
    readonly bareSlugs: ReadonlySet<string>;
  } {
    const idState = new Map<string, 'secret' | 'public'>();
    const scopedKeys = new Set<string>();
    const bareSlugs = new Set<string>();
    // Scan ALL maps in the world that hold `terraConaEdits` (not only `parent_map_id IS NULL`).
    const rows = this.#db
      .prepare(
        `SELECT json_extract(generator_meta, '$.unifiedCanvas.terraConaEdits') AS tcEdits
         FROM world_atlas_maps
         WHERE world_profile_id = ?
           AND json_valid(generator_meta)
           AND json_type(generator_meta, '$.unifiedCanvas.terraConaEdits') = 'object'`,
      )
      .all(worldId) as { tcEdits: string }[];
    const recordEntry = (id: string, state: 'secret' | 'public', capital?: string) => {
      const prev = idState.get(id);
      // Any map declaring 'secret' wins over 'public' (fail-closed across multiple maps).
      if (state === 'secret' || prev === undefined) {
        idState.set(id, state);
      }
      if (state !== 'secret') return;
      if (capital) {
        const fullKey = deriveCanonicalBuildingKey(capital, id);
        if (fullKey) scopedKeys.add(fullKey);
      }
      const colonIdx = id.indexOf(':');
      if (colonIdx > 0) {
        const maybeCap = id.slice(0, colonIdx);
        if (maybeCap !== 'poi' && maybeCap !== 'sec' && maybeCap !== 'cust') {
          const fullKey = deriveCanonicalBuildingKey(maybeCap, id);
          if (fullKey) scopedKeys.add(fullKey);
        }
      }
      const strictSlug = slugBuildingPartStrict(id);
      if (strictSlug) bareSlugs.add(strictSlug);
    };
    for (const r of rows) {
      const tc = parseJsonObject(r.tcEdits);
      if (Object.hasOwn(tc, 'overrides') && tc.overrides && typeof tc.overrides === 'object' && !Array.isArray(tc.overrides)) {
        for (const [id, rawOv] of Object.entries(tc.overrides as Record<string, unknown>)) {
          if (!rawOv || typeof rawOv !== 'object' || Array.isArray(rawOv)) continue;
          const flag = isMalformedOrTrueSecretFlag(rawOv as Record<string, unknown>);
          if (flag !== 'unset') {
            recordEntry(id, flag);
          }
        }
      }
      if (Object.hasOwn(tc, 'customBuildings') && Array.isArray(tc.customBuildings)) {
        for (const rawCb of tc.customBuildings) {
          if (!rawCb || typeof rawCb !== 'object' || Array.isArray(rawCb)) continue;
          const cb = rawCb as Record<string, unknown>;
          if (typeof cb.id !== 'string' || !cb.id.trim()) continue;
          const flag = isMalformedOrTrueSecretFlag(cb);
          if (flag !== 'unset') {
            const cap = typeof cb.capital === 'string' ? cb.capital : undefined;
            recordEntry(cb.id, flag, cap);
          }
        }
      }
    }
    return { idState, scopedKeys, bareSlugs };
  }

  #isBuildingMapSecretForParty(
    parsedMeta: Record<string, unknown>,
    secrets: {
      readonly idState: ReadonlyMap<string, 'secret' | 'public'>;
      readonly scopedKeys: ReadonlySet<string>;
      readonly bareSlugs: ReadonlySet<string>;
    },
  ): boolean {
    const rawBuilding = Object.hasOwn(parsedMeta, 'terraConaBuilding')
      ? parsedMeta.terraConaBuilding
      : undefined;
    let buildingId: string | null = null;
    let childFlag: 'secret' | 'public' | 'unset' = 'unset';
    if (rawBuilding !== undefined && rawBuilding !== null) {
      if (typeof rawBuilding !== 'object' || Array.isArray(rawBuilding)) return true;
      const b = rawBuilding as Record<string, unknown>;
      childFlag = isMalformedOrTrueSecretFlag(b);
      if (typeof b.buildingId === 'string' && b.buildingId.trim()) {
        buildingId = b.buildingId;
      }
    }
    // Single source of truth: world-level `terraConaEdits` state takes precedence when present
    // so revoking secrecy on the root map cleanly unblocks the child building.
    if (buildingId) {
      const worldState = secrets.idState.get(buildingId);
      if (worldState === 'secret') return true;
      if (worldState === 'public') return false;
    }
    if (childFlag === 'secret') return true;
    const rawKey = Object.hasOwn(parsedMeta, 'terraConaBuildingKey')
      ? parsedMeta.terraConaBuildingKey
      : undefined;
    if (typeof rawKey === 'string') {
      if (secrets.scopedKeys.has(rawKey)) return true;
      // Only fall back to bare slug if no exact buildingId was present AND the key has no matching scoped entry.
      if (!buildingId) {
        const lastColon = rawKey.lastIndexOf(':');
        if (lastColon > 0) {
          const slug = rawKey.slice(lastColon + 1);
          if (secrets.bareSlugs.has(slug)) return true;
        }
      }
    }
    return false;
  }

  listMaps(
    actorIds: readonly string[],
    worldProfileId: string,
    playerView: boolean,
    sagaPublicId: string | null | undefined,
  ): { ok: true; value: readonly WorldAtlasMapSummary[] } | { ok: false; error: string } {
    const worldId = worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canReadWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const canEdit = this.canEditWorld(actorIds, worldId);
    const partyOnly = !canEdit || playerView === true;

    // Saga membership is only required for party projection. Editors/owners keep
    // the full catalog even when a foreign saga public id is supplied (Postgres list parity).
    if (partyOnly) {
      const sagaResolved = this.#resolveProjectForSaga(worldId, sagaPublicId, actorIds);
      if (!sagaResolved.ok) return sagaResolved;
      const projectId = sagaResolved.projectId;
      if (!projectId) return { ok: true, value: [] };
      const allowed = this.#partyRevealedMapIds(worldId, projectId);
      if (allowed.length === 0) return { ok: true, value: [] };
      const allowedSet = new Set(allowed);
      const placeholders = allowed.map(() => '?').join(',');
      const rows = this.#db
        .prepare(
          `SELECT id, world_profile_id, parent_map_id, kind, title, sort_order,
                  bounds, layers, basemap_storage_path, azgaar_map_storage_path,
                  generator_meta, revision, updated_at
           FROM world_atlas_maps
           WHERE world_profile_id = ? AND id IN (${placeholders})
           ORDER BY sort_order, title`,
        )
        .all(worldId, ...allowed) as MapRow[];
      if (rows.length === 0) return { ok: true, value: [] };
      const secrets = this.#collectWorldSecretBuildingState(worldId);
      const visibleRows = rows.filter((r) => !this.#isBuildingMapSecretForParty(parseJsonObject(r.generator_meta), secrets));
      return { ok: true, value: visibleRows.map((r) => this.#toSummary(r, true, allowedSet)) };
    }

    const rows = this.#db
      .prepare(
        `SELECT id, world_profile_id, parent_map_id, kind, title, sort_order,
                bounds, layers, basemap_storage_path, azgaar_map_storage_path,
                generator_meta, revision, updated_at
         FROM world_atlas_maps
         WHERE world_profile_id = ?
         ORDER BY sort_order, title`,
      )
      .all(worldId) as MapRow[];
    return { ok: true, value: rows.map((r) => this.#toSummary(r, false, [])) };
  }

  ensureRoot(
    actorIds: readonly string[],
    worldProfileId: string,
  ): { ok: true; value: readonly WorldAtlasMapSummary[] } | { ok: false; error: string } {
    const worldId = worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canEditWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const existing = this.#db
      .prepare(
        `SELECT id FROM world_atlas_maps
         WHERE world_profile_id = ? AND parent_map_id IS NULL
         ORDER BY CASE WHEN kind = 'legacy_tiles' THEN 0 ELSE 1 END, sort_order
         LIMIT 1`,
      )
      .get(worldId) as { id: string } | undefined;

    if (!existing) {
      const legacy = this.#db
        .prepare(`SELECT 1 AS ok FROM world_maps WHERE world_id = ?`)
        .get(worldId) as { ok: number } | undefined;
      const hasLegacy = Boolean(legacy);
      const now = new Date().toISOString();
      const id = randomUUID();
      const kind = hasLegacy ? 'legacy_tiles' : 'world';
      const title = hasLegacy ? 'Kachelkarte (Legacy)' : 'Weltkarte';
      const engine = hasLegacy ? 'legacy_tiles' : 'manual';
      this.#db
        .prepare(
          `INSERT INTO world_atlas_maps (
             id, world_profile_id, parent_map_id, kind, title, sort_order,
             bounds, layers, generator_meta, revision, created_at, updated_at
           ) VALUES (?, ?, NULL, ?, ?, 0, ?, ?, ?, 1, ?, ?)`,
        )
        .run(
          id,
          worldId,
          kind,
          title,
          JSON.stringify(DEFAULT_BOUNDS),
          JSON.stringify(EMPTY_LAYERS),
          JSON.stringify({ engine }),
          now,
          now,
        );
    }

    return this.listMaps(actorIds, worldId, false, null);
  }

  getMap(
    actorIds: readonly string[],
    mapId: string,
    playerView: boolean,
    sagaPublicId: string | null | undefined,
  ): { ok: true; value: WorldAtlasMapVm } | { ok: false; error: string } {
    const id = mapId.trim();
    if (!id) return { ok: false, error: '22023' };
    const row = this.#loadRow(id);
    if (!row) return { ok: false, error: 'P0002' };
    if (!this.canReadWorld(actorIds, row.world_profile_id)) {
      return { ok: false, error: '42501' };
    }

    const canEdit = this.canEditWorld(actorIds, row.world_profile_id);
    const partyOnly = !canEdit || playerView === true;
    let allowed: readonly string[] = [];
    let projectId: string | null = null;

    let rowForVm = row;
    if (partyOnly) {
      const saga = typeof sagaPublicId === 'string' ? sagaPublicId.trim() : '';
      if (saga) {
        const resolved = this.#resolveProjectForSaga(row.world_profile_id, saga, actorIds);
        if (!resolved.ok) return resolved;
        projectId = resolved.projectId;
        if (!projectId) return { ok: false, error: '42501' };
      } else {
        return { ok: false, error: 'P0002' };
      }
      allowed = this.#partyRevealedMapIds(row.world_profile_id, projectId);
      if (!new Set(allowed).has(id)) return { ok: false, error: 'P0002' };
      const parsedMeta = parseJsonObject(row.generator_meta);
      const secrets = this.#collectWorldSecretBuildingState(row.world_profile_id);
      if (this.#isBuildingMapSecretForParty(parsedMeta, secrets)) return { ok: false, error: 'P0002' };
      const rawB = Object.hasOwn(parsedMeta, 'terraConaBuilding') ? parsedMeta.terraConaBuilding : undefined;
      if (rawB && typeof rawB === 'object' && !Array.isArray(rawB)) {
        const b = rawB as Record<string, unknown>;
        if (typeof b.buildingId === 'string' && secrets.idState.get(b.buildingId) === 'public' && isMalformedOrTrueSecretFlag(b) === 'secret') {
          rowForVm = {
            ...row,
            generator_meta: JSON.stringify({
              ...parsedMeta,
              terraConaBuilding: { ...b, interiorSecretForPlayers: false },
            }),
          };
        }
      }
    }

    return { ok: true, value: this.#toVm(rowForVm, partyOnly, allowed) };
  }

  upsertMap(
    actorIds: readonly string[],
    input: UpsertWorldAtlasMapInput,
  ): WorldAtlasUpsertResult {
    const worldId = input.worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canEditWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const kindRaw = typeof input.kind === 'string' ? input.kind.trim() : '';
    const kind = kindRaw.length > 0 ? kindRaw : 'world';
    if (!isAllowedKind(kind)) return { ok: false, error: '22023' };

    const titleRaw = typeof input.title === 'string' ? input.title.trim() : '';
    const title = titleRaw.length > 0 ? titleRaw : 'Weltkarte';

    let layers: Record<string, unknown>;
    if (input.layers === null || input.layers === undefined) {
      layers = EMPTY_LAYERS;
    } else if (typeof input.layers === 'object' && !Array.isArray(input.layers)) {
      layers = input.layers;
    } else {
      return { ok: false, error: '22023' };
    }
    const layerJson = JSON.stringify(layers);
    if (Buffer.byteLength(layerJson, 'utf8') > 1_500_000) {
      return { ok: false, error: '22023' };
    }
    if (layers.type !== 'FeatureCollection') return { ok: false, error: '22023' };

    const bounds =
      input.bounds && typeof input.bounds === 'object' && !Array.isArray(input.bounds)
        ? input.bounds
        : DEFAULT_BOUNDS;
    const rawMeta =
      input.generatorMeta && typeof input.generatorMeta === 'object' && !Array.isArray(input.generatorMeta)
        ? input.generatorMeta
        : {};
    // `partyBuildingKey` is strictly server-derived during party projection — strip any client-supplied copy.
    const meta: Record<string, unknown> = { ...rawMeta };
    delete meta.partyBuildingKey;

    // Strict validation for optional on-demand Terra Cona building key (idempotency + safety).
    const rawBuildingKey = meta.terraConaBuildingKey;
    let validatedBuildingKey: string | null = null;
    if (rawBuildingKey !== undefined && rawBuildingKey !== null) {
      if (
        typeof rawBuildingKey !== 'string' ||
        rawBuildingKey.length > 120 ||
        !/^tc-bldg:[a-z0-9-]+:[a-z0-9-]+$/.test(rawBuildingKey)
      ) {
        return { ok: false, error: '22023' };
      }
      validatedBuildingKey = rawBuildingKey;
    }

    // SWS-01 write-side shear guard: rotated anchors must have uniform extents (ADR-SWS-01 §3.3).
    const anchorCheck = this.#validateGeneratorMetaAnchor(meta);
    if (!anchorCheck.ok) {
      return { ok: false, error: '23514' };
    }
    // Owner-scoped invariant: parentAnchor.parentMapId must resolve to a map inside the same worldId.
    if (anchorCheck.anchorParentMapId) {
      const anchorParent = this.#loadRow(anchorCheck.anchorParentMapId);
      if (!anchorParent || anchorParent.world_profile_id !== worldId) {
        return { ok: false, error: '22023' };
      }
    }

    let parentMapId =
      typeof input.parentMapId === 'string' && input.parentMapId.trim().length > 0
        ? input.parentMapId.trim()
        : null;
    if (parentMapId) {
      const parent = this.#loadRow(parentMapId);
      if (!parent || parent.world_profile_id !== worldId) {
        return { ok: false, error: '22023' };
      }
    }

    const now = new Date().toISOString();
    let mapId =
      typeof input.mapId === 'string' && input.mapId.trim().length > 0 ? input.mapId.trim() : null;
    let idempotentExpectedRevision: number | null = null;

    try {
      this.#db.exec('BEGIN IMMEDIATE');
      // Idempotent on-demand Terra Cona building persistence: reuse existing row in same world.
      if (!mapId && validatedBuildingKey) {
        const existingBuilding = this.#db
          .prepare(
            `SELECT id, revision, parent_map_id AS parentMapId FROM world_atlas_maps
             WHERE world_profile_id = ?
               AND json_valid(generator_meta)
               AND json_extract(generator_meta, '$.terraConaBuildingKey') = ?
             ORDER BY updated_at DESC LIMIT 1`,
          )
          .get(worldId, validatedBuildingKey) as
          | { id: string; revision: number; parentMapId: string | null }
          | undefined;
        if (existingBuilding) {
          // ATL2-B03 CAS: never overwrite an existing building row without an explicit matching expectedRevision.
          if (
            typeof input.expectedRevision !== 'number' ||
            !Number.isFinite(input.expectedRevision) ||
            input.expectedRevision !== existingBuilding.revision
          ) {
            this.#db.exec('ROLLBACK');
            return { ok: false, error: '40001' };
          }
          mapId = existingBuilding.id;
          idempotentExpectedRevision = existingBuilding.revision;
          if (!parentMapId && existingBuilding.parentMapId) {
            parentMapId = existingBuilding.parentMapId;
          }
        }
      }
      if (!mapId) {
        const newId = randomUUID();
        this.#db
          .prepare(
            `INSERT INTO world_atlas_maps (
               id, world_profile_id, parent_map_id, kind, title, sort_order,
               bounds, layers, basemap_storage_path, azgaar_map_storage_path,
               generator_meta, revision, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          )
          .run(
            newId,
            worldId,
            parentMapId,
            kind,
            title,
            input.sortOrder ?? 0,
            JSON.stringify(bounds),
            layerJson,
            input.basemapStoragePath,
            input.azgaarMapStoragePath,
            JSON.stringify(meta),
            now,
            now,
          );
        this.#db.exec('COMMIT');
        const created = this.#loadRow(newId);
        if (!created) return { ok: false, error: 'P0002' };
        return { ok: true, value: this.#toVm(created, false, []) };
      }

      const existing = this.#loadRow(mapId);
      if (!existing || existing.world_profile_id !== worldId) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '40001' };
      }
      // ATL2-B03: updates require explicit CAS revision — null must not overwrite.
      const expected = idempotentExpectedRevision ?? input.expectedRevision;
      if (typeof expected !== 'number' || !Number.isFinite(expected) || expected < 0) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '22023' };
      }
      if (existing.revision !== expected) {
        this.#db.exec('ROLLBACK');
        const fresh = this.#loadRow(mapId);
        const conflict =
          fresh && fresh.world_profile_id === worldId
            ? { currentRevision: fresh.revision, currentMap: this.#toVm(fresh, false, []) }
            : undefined;
        return { ok: false, error: '40001', ...(conflict ? { conflict } : {}) };
      }

      // ATL2-E01: primary-linked maps keep their hierarchy parent_map_id (no silent reparent).
      const primaryLink = this.#db
        .prepare(
          `SELECT place_id AS placeId FROM world_place_map_links
           WHERE map_id = ? AND usage = 'primary' LIMIT 1`,
        )
        .get(mapId) as { placeId: string } | undefined;
      if (primaryLink) {
        parentMapId = existing.parent_map_id;
      } else if (parentMapId === mapId) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      } else if (parentMapId && this.#mapWouldCycle(mapId, parentMapId)) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      // SWS-01 write-side cycle guard on parentAnchor.parentMapId as well.
      if (
        anchorCheck.anchorParentMapId &&
        (anchorCheck.anchorParentMapId === mapId ||
          this.#mapWouldCycle(mapId, anchorCheck.anchorParentMapId))
      ) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }

      const nextSort =
        input.sortOrder === null || input.sortOrder === undefined
          ? existing.sort_order
          : input.sortOrder;
      const basemap =
        input.basemapStoragePath === null || input.basemapStoragePath === undefined
          ? existing.basemap_storage_path
          : input.basemapStoragePath;
      const azgaar =
        input.azgaarMapStoragePath === null || input.azgaarMapStoragePath === undefined
          ? existing.azgaar_map_storage_path
          : input.azgaarMapStoragePath;

      const update = this.#db
        .prepare(
          `UPDATE world_atlas_maps SET
             parent_map_id = ?,
             kind = ?,
             title = ?,
             sort_order = ?,
             bounds = ?,
             layers = ?,
             basemap_storage_path = ?,
             azgaar_map_storage_path = ?,
             generator_meta = ?,
             revision = revision + 1,
             updated_at = ?
           WHERE id = ? AND world_profile_id = ? AND revision = ?`,
        )
        .run(
          parentMapId,
          kind,
          title,
          nextSort,
          JSON.stringify(bounds),
          layerJson,
          basemap,
          azgaar,
          JSON.stringify(meta),
          now,
          mapId,
          worldId,
          expected,
        );
      if (update.changes !== 1) {
        const latest = this.#loadRow(mapId);
        const conflict =
          latest && latest.world_profile_id === worldId
            ? { currentRevision: latest.revision, currentMap: this.#toVm(latest, false, []) }
            : undefined;
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '40001', ...(conflict ? { conflict } : {}) };
      }
      this.#db.exec('COMMIT');
      const updated = this.#loadRow(mapId);
      if (!updated) return { ok: false, error: 'P0002' };
      return { ok: true, value: this.#toVm(updated, false, []) };
    } catch {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      return { ok: false, error: 'P0001' };
    }
  }

  /**
   * Delete a non-primary atlas map (ATL2-E01).
   * Refuses world-root maps, primary-linked maps, and maps that still have children.
   */
  deleteMap(
    actorIds: readonly string[],
    worldProfileId: string,
    mapIdRaw: string,
  ): { ok: true; value: { readonly deletedMapId: string } } | { ok: false; error: string } {
    const worldId = worldProfileId.trim();
    const mapId = mapIdRaw.trim();
    if (!worldId || !mapId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canEditWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    try {
      this.#db.exec('BEGIN IMMEDIATE');
      const row = this.#loadRow(mapId);
      if (!row || row.world_profile_id !== worldId) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: 'P0002' };
      }
      if (row.parent_map_id == null) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      const primary = this.#db
        .prepare(
          `SELECT 1 AS ok FROM world_place_map_links
           WHERE map_id = ? AND usage = 'primary' LIMIT 1`,
        )
        .get(mapId) as { ok: number } | undefined;
      if (primary) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }
      const child = this.#db
        .prepare(
          `SELECT 1 AS ok
           FROM world_atlas_maps
           WHERE world_profile_id = ?
             AND id != ?
             AND (
               parent_map_id = ?
               OR (
                 CASE
                   WHEN json_valid(generator_meta)
                        AND json_type(generator_meta, '$.mapFrame') = 'object'
                        AND json_type(generator_meta, '$.mapFrame.parentAnchor') IS NOT NULL
                     THEN CASE
                       WHEN json_type(generator_meta, '$.mapFrame.parentAnchor') = 'object'
                         THEN json_extract(generator_meta, '$.mapFrame.parentAnchor.parentMapId')
                       ELSE NULL
                     END
                   WHEN json_valid(generator_meta)
                        AND json_type(generator_meta, '$.parentAnchor') = 'object'
                     THEN json_extract(generator_meta, '$.parentAnchor.parentMapId')
                   ELSE NULL
                 END
               ) = ?
             )
           LIMIT 1`,
        )
        .get(worldId, mapId, mapId, mapId) as { ok: number } | undefined;
      if (child) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '23514' };
      }

      this.#db
        .prepare(`DELETE FROM world_place_map_links WHERE map_id = ?`)
        .run(mapId);
      const del = this.#db.prepare(`DELETE FROM world_atlas_maps WHERE id = ?`).run(mapId);
      if (del.changes !== 1) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: 'P0001' };
      }
      this.#db.exec('COMMIT');
      return { ok: true, value: { deletedMapId: mapId } };
    } catch {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      return { ok: false, error: 'P0001' };
    }
  }

  /**
   * SWS-01 write-side shear + anchor validation (ADR-SWS-01 §3.3).
   * Mirrors domain `anchorHasShear` without importing FE code (architecture boundary).
   */
  #validateGeneratorMetaAnchor(
    meta: Record<string, unknown>,
  ): { readonly ok: true; readonly anchorParentMapId: string | null } | { readonly ok: false } {
    const parsedFrame = GeneratorMetaRecordSchema.safeParse(meta.mapFrame);
    const frame = parsedFrame.success ? parsedFrame.data : null;
    const rawAnchor =
      frame && Object.prototype.hasOwnProperty.call(frame, 'parentAnchor')
        ? frame.parentAnchor
        : meta.parentAnchor;
    if (rawAnchor == null) return { ok: true, anchorParentMapId: null };
    const parsedAnchor = ParentAnchorSchema.safeParse(rawAnchor);
    if (!parsedAnchor.success) return { ok: false };
    const { extentX, extentY, rotationRad, parentMapId } = parsedAnchor.data;
    const EPS = 1e-9;
    if (Math.abs(rotationRad) > EPS) {
      const rel =
        Math.abs(extentX - extentY) / Math.max(Math.abs(extentX), Math.abs(extentY), Number.EPSILON);
      if (rel > EPS) return { ok: false };
    }
    return { ok: true, anchorParentMapId: parentMapId };
  }

  /** True if setting mapId's parent/anchor = candidateParent would create a cycle via parent_map_id or parentAnchor links. */
  #mapWouldCycle(mapId: string, candidateParent: string): boolean {
    const stmt = this.#db.prepare(
      `SELECT
         parent_map_id AS parentMapId,
         CASE
           WHEN json_valid(generator_meta)
                AND json_type(generator_meta, '$.mapFrame') = 'object'
                AND json_type(generator_meta, '$.mapFrame.parentAnchor') IS NOT NULL
             THEN CASE
               WHEN json_type(generator_meta, '$.mapFrame.parentAnchor') = 'object'
                 THEN json_extract(generator_meta, '$.mapFrame.parentAnchor.parentMapId')
               ELSE NULL
             END
           WHEN json_valid(generator_meta)
                AND json_type(generator_meta, '$.parentAnchor') = 'object'
             THEN json_extract(generator_meta, '$.parentAnchor.parentMapId')
           ELSE NULL
         END AS anchorParentMapId
       FROM world_atlas_maps
       WHERE id = ?`,
    );
    const queue: string[] = [candidateParent];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const cursor = queue.shift()!;
      if (cursor === mapId) return true;
      if (seen.has(cursor)) continue;
      seen.add(cursor);
      const rawRow = stmt.get(cursor);
      if (!rawRow) continue;
      const parsedRow = CycleParentLinkRawRowSchema.safeParse(rawRow);
      if (!parsedRow.success) continue;
      const parsedParentId = NonEmptyTrimmedIdSchema.safeParse(parsedRow.data.parentMapId);
      if (parsedParentId.success) {
        queue.push(parsedParentId.data);
      }
      const parsedAnchorParentId = NonEmptyTrimmedIdSchema.safeParse(
        parsedRow.data.anchorParentMapId,
      );
      if (parsedAnchorParentId.success) {
        queue.push(parsedAnchorParentId.data);
      }
    }
    return false;
  }
}
