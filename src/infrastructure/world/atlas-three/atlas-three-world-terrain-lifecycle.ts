/**
 * atlas-three-world-terrain-lifecycle — Source/catalog mutation, dirty-bounds tracking & GPU disposal helpers.
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts
 */
import * as THREE from 'three';
import {
  computeDirtyTerrainChunkIds,
  createRegionHeightfieldSource,
  sampleCatalogWorldHeight,
  sampleWorldHeight,
  type AtlasTerrainRegionCatalog,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
  type AtlasWorldTerrainChunkPlan,
  type AtlasMultiRegionTerrainChunkPlan,
} from '../../../domains/world/atlas';
import { TERRA_CONA_RELIEF_WORLD_EXTENT } from '../../../domains/world/terra-cona';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import type { AtlasThreeTerrainTileCache } from './atlas-three-tile-cache';
import type { AtlasStreamingPresetBudget } from '../../../domains/world/atlas';
import {
  TERRAIN_BAKE_CHUNK_COAST_MAX_WU,
  TERRAIN_BAKE_HORIZON_RADIUS_CELLS,
} from './atlas-three-terrain-bake';
import {
  type AtlasThreeWorldTerrainStats,
  HEIGHT_TEX_MAX,
  FALLBACK_HEIGHT_TOLERANCE,
  HEIGHT_TEX_MIN,
  sampleFallbackHeight,
  type TerraConaTerrainUniforms,
  TerrainChunkNode,
} from './atlas-three-world-terrain-geometry';
import { applyUrbanCoreTerracing } from './atlas-three-city-ground-palettes';

export type WorldTerrainLifecycleContext = {
  readonly rootGroup: THREE.Group;
  readonly chunks: Map<string, TerrainChunkNode>;
  readonly stitchSignatures: Map<string, string>;
  readonly tileCache: AtlasThreeTerrainTileCache;
  readonly pbrMapCache: AtlasThreePbrMapCache;
  readonly placeholderWhiteTex: THREE.DataTexture;
  readonly placeholderNormalTex: THREE.DataTexture;
  readonly terraConaUniforms: TerraConaTerrainUniforms;
  pbrMapsRequested: boolean;
  terraConaTexture: THREE.Texture | null;
  terraConaLoading: boolean;
  readonly dirtyChunkInvalidations: Set<string>;
  readonly regionSources: Map<string, AtlasWorldHeightfieldSource>;
  readonly disposeEnhancedMaterial: () => void;
  readonly disposeChunkNode: (node: TerrainChunkNode) => void;
  readonly dispose: () => void;
  readonly rebuildHeightTextureFromBounds: (
    bounds: AtlasWorldTerrainBounds,
    revisionKey: string,
    sampleFn: (wx: number, wz: number) => number,
    options?: {
      readonly waterLevel?: number;
      readonly dirtyWorldBounds?: AtlasWorldTerrainBounds | null;
    },
  ) => void;
  source: AtlasWorldHeightfieldSource | null;
  catalog: AtlasTerrainRegionCatalog | null;
  lastPlan: AtlasWorldTerrainChunkPlan | null;
  lastActiveRegionIds: readonly string[];
  lastDirtyBounds: {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  } | null;
  heightTex: THREE.DataTexture | null;
  heightTexBounds: AtlasWorldTerrainBounds | null;
  heightTexRevision: string;
  readonly fallbackHeightTexture: { value: THREE.DataTexture | null };
  readonly fallbackHeightBounds: { value: THREE.Vector4 };
  terraConaPoliticalTex: THREE.DataTexture | null;
  terraConaLoadToken: number;
  forceFullRemesh: boolean;
  preserveCacheOnNextSync: boolean;
  preserveNonDirtyOnRevisionChange: boolean;
  disposed: boolean;
};

  export function markTerrainDirtyBounds(
  ctx: WorldTerrainLifecycleContext,
    dirtyWorldBounds: AtlasWorldTerrainBounds | null | undefined,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    const preserveCache = Boolean(opts?.preserveCache);
    ctx.preserveCacheOnNextSync = preserveCache;
    if (!dirtyWorldBounds || ctx.chunks.size === 0) {
      ctx.dirtyChunkInvalidations.clear();
      ctx.preserveNonDirtyOnRevisionChange = false;
      ctx.forceFullRemesh = true;
      if (!preserveCache) {
        ctx.tileCache.invalidateByTerrainSourceKeyNot('__flush_all__');
      }
      return;
    }
    if (ctx.forceFullRemesh) return;
    const activeDescs = [...ctx.chunks.values()].map((c) => c.descriptor);
    let maxCellStep = 0;
    for (const d of activeDescs) {
      const res = Math.max(1, d.resolution);
      const sx = (d.boundsWorld.maxX - d.boundsWorld.minX) / res;
      const sz = (d.boundsWorld.maxZ - d.boundsWorld.minZ) / res;
      if (sx > maxCellStep) maxCellStep = sx;
      if (sz > maxCellStep) maxCellStep = sz;
    }
    const bakeMargin =
      Math.max(TERRAIN_BAKE_CHUNK_COAST_MAX_WU, maxCellStep * TERRAIN_BAKE_HORIZON_RADIUS_CELLS) +
      0.5;
    if (!preserveCache) {
      ctx.tileCache.invalidateByWorldBounds(dirtyWorldBounds, bakeMargin);
    }
    const dirtyIds = computeDirtyTerrainChunkIds(activeDescs, dirtyWorldBounds, bakeMargin);
    for (const id of dirtyIds) {
      ctx.dirtyChunkInvalidations.add(id);
    }
    if (!preserveCache) {
      ctx.tileCache.invalidateByChunkIds(dirtyIds);
    }
    ctx.preserveNonDirtyOnRevisionChange = true;
  }

export function setTerrainSource(
  ctx: WorldTerrainLifecycleContext,
    source: AtlasWorldHeightfieldSource | null,
    dirtyWorldBounds?: AtlasWorldTerrainBounds | null,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    if (ctx.disposed) return;
    if (
      !ctx.catalog &&
      ctx.source?.revisionKey === source?.revisionKey &&
      Boolean(ctx.source) === Boolean(source)
    ) {
      return;
    }
    const prevRevKey = ctx.catalog?.revisionKey ?? ctx.source?.revisionKey ?? '';
    if (source && (ctx.catalog !== null || ctx.source)) {
      const effectiveDirty = ctx.catalog !== null ? null : dirtyWorldBounds;
      markTerrainDirtyBounds(ctx, effectiveDirty, opts);
      ctx.lastDirtyBounds =
        effectiveDirty && !ctx.forceFullRemesh
          ? {
              prevRevisionKey: prevRevKey,
              revisionKey: source.revisionKey,
              minX: effectiveDirty.minX,
              minZ: effectiveDirty.minZ,
              maxX: effectiveDirty.maxX,
              maxZ: effectiveDirty.maxZ,
            }
          : null;
    } else {
      ctx.dirtyChunkInvalidations.clear();
      ctx.lastDirtyBounds = null;
      ctx.preserveNonDirtyOnRevisionChange = false;
      ctx.preserveCacheOnNextSync = false;
      ctx.forceFullRemesh = false;
    }
    ctx.catalog = null;
    ctx.regionSources.clear();
    ctx.source = source;
    if (!source) {
      releaseTerrainSceneResources(ctx);
    } else {
      if (source.regionId) ctx.regionSources.set(source.regionId, source);
      ctx.rebuildHeightTextureFromBounds(
        source.worldBounds,
        source.revisionKey,
        (wx, wz) => applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz)),
        { waterLevel: source.waterLevel, dirtyWorldBounds: ctx.lastDirtyBounds },
      );
    }
  }


export function setTerrainCatalog(
  ctx: WorldTerrainLifecycleContext,
    catalog: AtlasTerrainRegionCatalog | null,
    dirtyWorldBounds?: AtlasWorldTerrainBounds | null,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    if (ctx.disposed) return;
    if (ctx.catalog?.revisionKey === catalog?.revisionKey && Boolean(ctx.catalog) === Boolean(catalog)) {
      return;
    }
    const prevRevKey = ctx.catalog?.revisionKey ?? ctx.source?.revisionKey ?? '';
    if (catalog && (ctx.catalog || ctx.source)) {
      const effectiveDirty = ctx.catalog ? dirtyWorldBounds : null;
      markTerrainDirtyBounds(ctx, effectiveDirty, opts);
      ctx.lastDirtyBounds =
        effectiveDirty && !ctx.forceFullRemesh
          ? {
              prevRevisionKey: prevRevKey,
              revisionKey: catalog.revisionKey,
              minX: effectiveDirty.minX,
              minZ: effectiveDirty.minZ,
              maxX: effectiveDirty.maxX,
              maxZ: effectiveDirty.maxZ,
            }
          : null;
    } else {
      ctx.dirtyChunkInvalidations.clear();
      ctx.lastDirtyBounds = null;
      ctx.preserveNonDirtyOnRevisionChange = false;
      ctx.preserveCacheOnNextSync = false;
      ctx.forceFullRemesh = false;
    }
    ctx.catalog = catalog;
    ctx.source = null;
    ctx.regionSources.clear();
    if (!catalog) {
      releaseTerrainSceneResources(ctx);
      return;
    }
    for (const region of catalog.regions) {
      ctx.regionSources.set(region.regionId, createRegionHeightfieldSource(region));
    }
    const primary = catalog.regions[0]!;
    const primarySource = ctx.regionSources.get(primary.regionId)!;
    ctx.source = primarySource;
    let minX = primarySource.worldBounds.minX;
    let minZ = primarySource.worldBounds.minZ;
    let maxX = primarySource.worldBounds.maxX;
    let maxZ = primarySource.worldBounds.maxZ;
    for (const src of ctx.regionSources.values()) {
      if (src.worldBounds.minX < minX) minX = src.worldBounds.minX;
      if (src.worldBounds.minZ < minZ) minZ = src.worldBounds.minZ;
      if (src.worldBounds.maxX > maxX) maxX = src.worldBounds.maxX;
      if (src.worldBounds.maxZ > maxZ) maxZ = src.worldBounds.maxZ;
    }
    ctx.rebuildHeightTextureFromBounds(
      { minX, minZ, maxX, maxZ },
      catalog.revisionKey,
      (wx, wz) => {
        let src = primarySource;
        for (const candidate of ctx.regionSources.values()) {
          const b = candidate.worldBounds;
          if (wx >= b.minX && wx <= b.maxX && wz >= b.minZ && wz <= b.maxZ) {
            src = candidate;
            break;
          }
        }
        return applyUrbanCoreTerracing(src, wx, wz, sampleCatalogWorldHeight(catalog, wx, wz));
      },
      {
        waterLevel: catalog.waterLevel ?? primarySource.waterLevel,
        dirtyWorldBounds: ctx.lastDirtyBounds,
      },
    );
  }

export function releaseTerrainSceneResources(ctx: WorldTerrainLifecycleContext): void {
    if (ctx.disposed) return;
    ctx.tileCache.invalidateByTerrainSourceKeyNot('__flush_all__');
    for (const node of ctx.chunks.values()) {
      ctx.disposeChunkNode(node);
    }
    ctx.chunks.clear();
    ctx.stitchSignatures.clear();
    ctx.dirtyChunkInvalidations.clear();
    ctx.lastDirtyBounds = null;
    ctx.preserveCacheOnNextSync = false;
    ctx.preserveNonDirtyOnRevisionChange = false;
    ctx.forceFullRemesh = false;
    if (ctx.heightTex) {
      ctx.heightTex.dispose();
      ctx.heightTex = null;
      ctx.heightTexRevision = '';
      ctx.heightTexBounds = null;
    }
    ctx.fallbackHeightTexture.value = null;
    ctx.fallbackHeightBounds.value.set(0, 0, 0, 0);
    ctx.terraConaUniforms.map.value = null;
    ctx.terraConaUniforms.mapReady.value = 0;
    ctx.terraConaUniforms.active.value = 0;
    ctx.terraConaLoadToken += 1;
    ctx.terraConaLoading = false;
    ctx.terraConaUniforms.political.value = 0;
    ctx.terraConaUniforms.politicalMap.value = null;
    ctx.terraConaUniforms.politicalReady.value = 0;
    ctx.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (ctx.terraConaTexture) {
      ctx.terraConaTexture.dispose();
      ctx.terraConaTexture = null;
    }
    if (ctx.terraConaPoliticalTex) {
      ctx.terraConaPoliticalTex.dispose();
      ctx.terraConaPoliticalTex = null;
    }
    ctx.lastPlan = null;
    ctx.lastActiveRegionIds = [];
    ctx.regionSources.clear();
    ctx.terraConaUniforms.pbrGrass.value = ctx.placeholderWhiteTex;
    ctx.terraConaUniforms.pbrForest.value = ctx.placeholderWhiteTex;
    ctx.terraConaUniforms.pbrSand.value = ctx.placeholderWhiteTex;
    ctx.terraConaUniforms.pbrRock.value = ctx.placeholderWhiteTex;
    ctx.terraConaUniforms.pbrCobble.value = ctx.placeholderWhiteTex;
    ctx.terraConaUniforms.pbrGroundNor.value = ctx.placeholderNormalTex;
    ctx.terraConaUniforms.pbrRockNor.value = ctx.placeholderNormalTex;
    ctx.terraConaUniforms.pbrGroundRough.value = ctx.placeholderWhiteTex;
    ctx.terraConaUniforms.pbrReady.value = 0;
    ctx.pbrMapsRequested = false;
    ctx.disposeEnhancedMaterial();
    ctx.catalog = null;
    ctx.source = null;
  }

export function disposeTerrain(ctx: WorldTerrainLifecycleContext): void {
    ctx.disposed = true;
    ctx.tileCache.dispose();
    for (const node of ctx.chunks.values()) {
      ctx.disposeChunkNode(node);
    }
    ctx.chunks.clear();
    ctx.stitchSignatures.clear();
    ctx.dirtyChunkInvalidations.clear();
    ctx.lastDirtyBounds = null;
    ctx.preserveCacheOnNextSync = false;
    ctx.preserveNonDirtyOnRevisionChange = false;
    ctx.forceFullRemesh = false;
    if (ctx.heightTex) {
      ctx.heightTex.dispose();
      ctx.heightTex = null;
      ctx.heightTexRevision = '';
      ctx.heightTexBounds = null;
    }
    ctx.fallbackHeightTexture.value = null;
    ctx.fallbackHeightBounds.value.set(0, 0, 0, 0);
    ctx.terraConaUniforms.map.value = null;
    ctx.terraConaUniforms.mapReady.value = 0;
    ctx.terraConaUniforms.active.value = 0;
    ctx.terraConaUniforms.political.value = 0;
    ctx.terraConaUniforms.politicalMap.value = null;
    ctx.terraConaUniforms.politicalReady.value = 0;
    ctx.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (ctx.terraConaTexture) {
      ctx.terraConaTexture.dispose();
      ctx.terraConaTexture = null;
    }
    if (ctx.terraConaPoliticalTex) {
      ctx.terraConaPoliticalTex.dispose();
      ctx.terraConaPoliticalTex = null;
    }
    ctx.pbrMapCache.dispose();
    ctx.placeholderWhiteTex.dispose();
    ctx.placeholderNormalTex.dispose();
    ctx.terraConaUniforms.pbrGrass.value = null;
    ctx.terraConaUniforms.pbrForest.value = null;
    ctx.terraConaUniforms.pbrSand.value = null;
    ctx.terraConaUniforms.pbrRock.value = null;
    ctx.terraConaUniforms.pbrCobble.value = null;
    ctx.terraConaUniforms.pbrGroundNor.value = null;
    ctx.terraConaUniforms.pbrRockNor.value = null;
    ctx.terraConaUniforms.pbrGroundRough.value = null;
    ctx.terraConaUniforms.pbrReady.value = 0;
    ctx.pbrMapsRequested = false;
    ctx.terraConaLoadToken += 1;
    ctx.terraConaLoading = false;
    ctx.disposeEnhancedMaterial();
    ctx.lastPlan = null;
    ctx.lastActiveRegionIds = [];
    ctx.regionSources.clear();
    ctx.catalog = null;
    ctx.source = null;
  }

export function readTerrainHeightFieldTexture(
  heightTex: THREE.DataTexture | null,
  heightTexBounds: AtlasWorldTerrainBounds | null,
  source: AtlasWorldHeightfieldSource | null,
  catalog: AtlasTerrainRegionCatalog | null,
) {
  const b = heightTexBounds ?? source?.worldBounds ?? null;
  const extentX = b ? Math.max(1e-3, b.maxX - b.minX) : 1000;
  const extentZ = b ? Math.max(1e-3, b.maxZ - b.minZ) : 1000;
  return {
    texture: heightTex,
    minH: HEIGHT_TEX_MIN,
    maxH: HEIGHT_TEX_MAX,
    waterLevel: catalog?.waterLevel ?? source?.waterLevel ?? 0,
    worldMinX: b?.minX ?? 0,
    worldMinZ: b?.minZ ?? 0,
    worldExtentX: extentX,
    worldExtentZ: extentZ,
  };
}

export function checkTerrainHitVisible(
  chunks: Map<string, TerrainChunkNode>,
  rootVisible: boolean,
  fallbackHeightTexture: { value: THREE.DataTexture | null },
  fallbackHeightBounds: { value: THREE.Vector4 },
  object: THREE.Object3D, point: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    const node = chunks.get(object.userData.chunkId);
    if (node?.mesh !== object) return !object.name.startsWith('atlas3:terrain-chunk:');
    if (!rootVisible || !object.visible) return false;
    const mask = node.fallbackMask;
    if (!mask || mask.count.value === 0) return true;
    const ub = mask.unionBounds.value;
    if (point.x < ub.x || point.x > ub.z || point.z < ub.y || point.z > ub.w) {
      return true;
    }
    for (let index = 0; index < mask.count.value; index += 1) {
      const bounds = mask.bounds.value[index]!;
      if (point.x >= bounds.x && point.x <= bounds.z && point.z >= bounds.y && point.z <= bounds.w) {
        const height = sampleFallbackHeight(mask, point.x, point.z);
        return height === null || point.y <= height + FALLBACK_HEIGHT_TOLERANCE;
      }
    }
    return true;
  }

export function buildTerrainStats(
  chunks: Map<string, TerrainChunkNode>,
  lastPlan: AtlasWorldTerrainChunkPlan | null,
  lastActiveRegionIds: readonly string[],
  catalog: AtlasTerrainRegionCatalog | null,
  source: AtlasWorldHeightfieldSource | null,
  incrementalSyncCount: number,
  dirtyRemeshCount: number,
  chunkDisposeCount: number,
  liveInPlaceUpdateCount: number,
  tileCache: AtlasThreeTerrainTileCache,
): AtlasThreeWorldTerrainStats {
    let totalTriangles = 0;
    for (const node of chunks.values()) {
      totalTriangles += node.triangleCount;
    }
    return {
      enabled: Boolean(catalog || source),
      revisionKey: catalog?.revisionKey ?? source?.revisionKey ?? null,
      chunkCount: chunks.size,
      maxActiveLod: lastPlan?.maxActiveLod ?? 0,
      coarseBaseCount: lastPlan?.coarseBaseCount ?? 0,
      totalTriangles,
      liveGeometryCount: chunks.size,
      incrementalSyncCount,
      dirtyRemeshCount,
      chunkDisposeCount,
      liveInPlaceUpdateCount,
      activeRegionIds: lastActiveRegionIds,
      chunks: lastPlan?.chunks ?? [],
      cache: tileCache.getStats(),
    };
  }
