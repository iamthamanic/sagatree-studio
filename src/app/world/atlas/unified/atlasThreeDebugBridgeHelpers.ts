/**
 * atlasThreeDebugBridgeHelpers — Pure snapshot builders for window.__sagatreeAtlas
 * extracted from AtlasThreeWorkstation.tsx.
 */
import {
  atlasTerrainBiomeFromCode,
  buildAtlasMaterialCacheScopeKey,
  buildAtlasStreamingAuthScopeKey,
  heightfieldContentFingerprint,
  resolveAtlasStreamingBudget,
  type AtlasGraphicsPresetId,
  type UnifiedCanvasDoc,
  type WorldOperationPlan,
} from '../../../../domains/world/atlas';
import type { AtlasThreeMultiMapStats } from '../../../../infrastructure/world/atlas-three';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';

export function buildAtlasPrefabSummary(doc: UnifiedCanvasDoc) {
  const objs = doc.objects;
  const instances = objs.map((o) => ({
    id: o.id,
    type: o.type,
    x: o.x,
    y: o.y,
    size: o.size,
    angle: o.angle ?? 0,
    secret: o.secret === true,
    prefabId: o.prefab?.prefabId ?? null,
    prefabVersion: o.prefab?.prefabVersion ?? null,
    variantId: o.prefab?.variantId ?? null,
    seed: o.prefab?.seed ?? null,
    roofStyle: o.prefab?.overrides?.roofStyle ?? null,
    heightScale: o.prefab?.overrides?.heightScale ?? null,
  }));
  return {
    totalObjects: objs.length,
    prefabCount: instances.filter((i) => i.prefabId !== null).length,
    instances,
  };
}

export function buildAtlasPlayStateSummary(doc: UnifiedCanvasDoc, isPlayerView: boolean) {
  return {
    tokenCount: (doc.tokens ?? []).length,
    tokens: (doc.tokens ?? []).map((t) => ({
      id: t.id,
      label: t.label,
      kind: t.kind,
      x: t.x,
      y: t.y,
      radius: t.radius,
      angle: t.angle ?? 0,
      floorLevel: t.floorLevel ?? 0,
      secret: t.secret === true,
    })),
    doorCount: (doc.doors ?? []).length,
    doors: (doc.doors ?? []).map((d) => ({
      id: d.id,
      wallId: d.wallId,
      doorState: d.doorState ?? 'closed',
      secret: d.secret === true,
    })),
    fogEnabled: doc.fogOfWar?.enabled === true,
    defaultHidden: doc.fogOfWar?.defaultHidden !== false,
    revealedZoneCount: doc.fogOfWar?.revealedZones.length ?? 0,
    isPlayerView,
  };
}

export function buildAtlasHeightfieldSummary(
  doc: UnifiedCanvasDoc,
  terrainStats: AtlasThreeMultiMapStats['terrain'] | undefined,
) {
  const hf = doc.heightfield;
  if (!hf) {
    return {
      present: false,
      version: 0,
      cols: 0,
      rows: 0,
      nonZeroHeights: 0,
      paintedBiomeCells: 0,
      biomeCounts: {},
      minH: 0,
      maxH: 0,
      fingerprint: heightfieldContentFingerprint(null),
      dirtyRemeshCount: terrainStats?.dirtyRemeshCount ?? 0,
      chunkCount: terrainStats?.chunkCount ?? 0,
      chunkDisposeCount: terrainStats?.chunkDisposeCount ?? 0,
      liveInPlaceUpdateCount: terrainStats?.liveInPlaceUpdateCount ?? 0,
    };
  }
  let nonZeroHeights = 0;
  let minH = Infinity;
  let maxH = -Infinity;
  for (const h of hf.heights) {
    if (Math.abs(h) > 1e-4) nonZeroHeights += 1;
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
  }
  let paintedBiomeCells = 0;
  const biomeCounts: Record<string, number> = {};
  if (hf.biomeMask && hf.biomeWeights) {
    for (let i = 0; i < hf.biomeMask.length; i += 1) {
      const code = hf.biomeMask[i] ?? 0;
      const weight = hf.biomeWeights[i] ?? 0;
      if (code > 0 && weight > 0) {
        paintedBiomeCells += 1;
        const bid = atlasTerrainBiomeFromCode(code);
        biomeCounts[bid] = (biomeCounts[bid] ?? 0) + 1;
      }
    }
  }
  return {
    present: true,
    version: hf.assetRef.version,
    cols: hf.cols,
    rows: hf.rows,
    nonZeroHeights,
    paintedBiomeCells,
    biomeCounts,
    minH: Number.isFinite(minH) ? minH : 0,
    maxH: Number.isFinite(maxH) ? maxH : 0,
    fingerprint: heightfieldContentFingerprint(hf),
    dirtyRemeshCount: terrainStats?.dirtyRemeshCount ?? 0,
    chunkCount: terrainStats?.chunkCount ?? 0,
    chunkDisposeCount: terrainStats?.chunkDisposeCount ?? 0,
    liveInPlaceUpdateCount: terrainStats?.liveInPlaceUpdateCount ?? 0,
  };
}

export function buildAtlasSpatialStateSnapshot(
  adapter: AtlasSpatialContainmentAdapter | null,
  pending: WorldOperationPlan | null,
  lastErrorDe: string | null,
) {
  if (!adapter) {
    return {
      ready: false,
      entityCount: 0,
      activeCount: 0,
      archivedCount: 0,
      canUndo: false,
      canRedo: false,
      pendingConfirmKind: pending?.requiresConfirmation ?? null,
      pendingSummaryDe: pending?.summaryDe ?? null,
      lastErrorDe,
      entities: {},
    };
  }
  const list = Object.values(adapter.world.entities);
  const entities: Record<
    string,
    {
      readonly id: string;
      readonly labelDe: string;
      readonly role: string;
      readonly status: string;
      readonly carrierId: string | null;
      readonly boundsWorld: {
        readonly minX: number;
        readonly minY: number;
        readonly maxX: number;
        readonly maxY: number;
      };
    }
  > = {};
  let activeCount = 0;
  let archivedCount = 0;
  for (const e of list) {
    if (e.status === 'archived') archivedCount += 1;
    else activeCount += 1;
    entities[e.id] = {
      id: e.id,
      labelDe: e.labelDe,
      role: e.role,
      status: e.status,
      carrierId: e.carrierId,
      boundsWorld: e.boundsWorld,
    };
  }
  return {
    ready: true,
    entityCount: list.length,
    activeCount,
    archivedCount,
    canUndo: adapter.canUndo,
    canRedo: adapter.canRedo,
    pendingConfirmKind: pending?.requiresConfirmation ?? null,
    pendingSummaryDe: pending?.summaryDe ?? null,
    lastErrorDe,
    entities,
  };
}

export function buildFallbackStreamingSummary(
  presetId: AtlasGraphicsPresetId,
  worldId: string,
  isPlayerView: boolean,
  sagaPublicId: string | null,
) {
  const fallbackScope = buildAtlasStreamingAuthScopeKey({ worldId, isPlayerView, sagaPublicId });
  const fallbackBudget = resolveAtlasStreamingBudget(presetId, 1);
  return {
    presetId,
    authScopeKey: fallbackScope,
    budget: fallbackBudget,
    activeMapCount: 1,
    activeChunkCount: 0,
    maxActiveLod: 0,
    scopePurgeCount: 0,
    excludedUnlocatedIds: [],
    totalTriangles: 0,
    terrainCache: {
      authScopeKey: fallbackScope,
      hits: 0,
      misses: 0,
      evictions: 0,
      scopePurges: 0,
      invalidations: 0,
      cachedCount: 0,
      estimatedBytes: 0,
      maxEntries: fallbackBudget.maxCachedTerrainTiles,
      maxBytes: fallbackBudget.maxCacheBytes,
    },
    withinBudget: true,
    warnings: [],
  };
}

export function buildFallbackMaterialSummary(
  presetId: AtlasGraphicsPresetId,
  worldId: string,
  ownerId: string | null,
  isPlayerView: boolean,
  sagaPublicId: string | null,
) {
  return {
    presetId,
    authScopeKey: buildAtlasMaterialCacheScopeKey({
      worldId,
      ownerId,
      visibility: isPlayerView ? 'player' : 'gm',
      sagaPublicId,
    }),
    fallbackActive: false,
    liveTextures: 0,
    liveMaterials: 0,
    scopePurges: 0,
    hits: 0,
    misses: 0,
  };
}
