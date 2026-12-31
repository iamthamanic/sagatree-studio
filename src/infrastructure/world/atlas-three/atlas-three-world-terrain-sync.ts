/**
 * atlas-three-world-terrain-sync — Incremental quadtree chunk sync, height-texture rebuild & fallback masks.
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts
 */
import * as THREE from 'three';
import {
  ATLAS_TERRAIN_CHUNK_MAX_LOD,
  buildAtlasTerrainTileCacheKey,
  computeChunkEdgeStitchFlags,
  computeDirtyTerrainChunkIds,
  planMultiRegionTerrainChunks,
  planWorldTerrainChunks,
  sampleCatalogWorldHeight,
  sampleWorldHeight,
  type AtlasGraphicsPresetId,
  type AtlasMultiRegionTerrainChunkPlan,
  type AtlasStreamingPresetBudget,
  type AtlasTerrainChunkDescriptor,
  type AtlasTerrainRegionCatalog,
  type AtlasWorldCameraState,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
  type AtlasWorldTerrainChunkPlan,
  type AtlasWorldTerrainChunkPlanConfig,
} from '../../../domains/world/atlas';
import { TERRA_CONA_RELIEF_WORLD_EXTENT } from '../../../domains/world/terra-cona';
import type { AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import type { AtlasThreeTerrainTileCache } from './atlas-three-tile-cache';
import {
  bakeWorldHeightTexDerivedChannels,
  worldBoundsToDirtyPixelRect,
  type TerrainHeightTexBakeStats,
} from './atlas-three-terrain-bake';
import { getActiveCityWorldCarver } from './atlas-three-city-world-carver-state';
import {
  HEIGHT_TEX_MAX,
  HEIGHT_TEX_MIN,
  HEIGHT_TEX_RES,
  MAX_FALLBACK_REFINEMENTS,
  TERRAIN_LOD_LIFT_STEP,
  buildTerrainChunkGeometry,
  type TerraConaTerrainUniforms,
  type TerrainChunkNode,
  type TerrainFallbackMask,
} from './atlas-three-world-terrain-geometry';

export type WorldTerrainSyncInput = {
  readonly camera: AtlasWorldCameraState;
  readonly viewportPx: { readonly width: number; readonly height: number };
  readonly config?: Partial<AtlasWorldTerrainChunkPlanConfig>;
  readonly authScopeKey?: string;
  readonly streamingBudget?: AtlasStreamingPresetBudget;
};

export type WorldTerrainSyncContext = {
  readonly rootGroup: THREE.Group;
  readonly chunks: Map<string, TerrainChunkNode>;
  readonly stitchSignatures: Map<string, string>;
  readonly tileCache: AtlasThreeTerrainTileCache;
  readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry;
  readonly getTerrainMaterial: () => THREE.Material;
  readonly source: AtlasWorldHeightfieldSource | null;
  readonly catalog: AtlasTerrainRegionCatalog | null;
  readonly presetId: AtlasGraphicsPresetId;
  readonly streamingBudget: AtlasStreamingPresetBudget | null;
  readonly terraConaUniforms: TerraConaTerrainUniforms | null;
  readonly fallbackHeightTexture: { value: THREE.DataTexture | null };
  readonly fallbackHeightBounds: { value: THREE.Vector4 };
  readonly applyStreamingBudget: (budget: AtlasStreamingPresetBudget) => void;
  readonly setAuthScope: (authScopeKey: string, force?: boolean) => number;
  readonly ensureHeightTexture?: () => void;
  readonly resolveSourceForChunk: (desc: AtlasTerrainChunkDescriptor) => AtlasWorldHeightfieldSource | null;
  readonly resolveChunkMaterial: () => THREE.Material;
  readonly disposeChunkNode: (node: TerrainChunkNode) => void;
  readonly disposeChunkMaterial: (node: TerrainChunkNode) => void;
  readonly enhanceMaterial: (
    baseMaterial: THREE.MeshStandardMaterial,
    fallbackMask: TerrainFallbackMask,
    presetId: AtlasGraphicsPresetId,
    terraConaUniforms?: TerraConaTerrainUniforms,
    contourLinesUniform?: { value: number },
  ) => THREE.MeshStandardMaterial;
  readonly contourLinesUniform?: { value: number };
  readonly syncFallbackMasks: () => void;
  readonly dirtyChunkInvalidations: Set<string>;
  dirtyRemeshCount: number;
  incrementalSyncCount: number;
  lastActiveRegionIds: readonly string[];
  lastPlan: AtlasWorldTerrainChunkPlan | null;
  forceFullRemesh: boolean;
  preserveCacheOnNextSync: boolean;
  preserveNonDirtyOnRevisionChange: boolean;
};

export type WorldTerrainHeightTexContext = {
  heightTex: THREE.DataTexture | null;
  heightTexBounds: AtlasWorldTerrainBounds | null;
  heightTexRevision: string;
  heightTexWaterLevel?: number | null;
  readonly fallbackHeightTexture: { value: THREE.DataTexture | null };
  readonly fallbackHeightBounds: { value: THREE.Vector4 };
  lastBakeStats?: TerrainHeightTexBakeStats | null;
};

export function rebuildWorldTerrainHeightTexture(
  ctx: WorldTerrainHeightTexContext,
  bounds: AtlasWorldTerrainBounds,
  revisionKey: string,
  sample: (wx: number, wz: number) => number,
  options?: {
    readonly waterLevel?: number;
    readonly dirtyWorldBounds?: AtlasWorldTerrainBounds | null;
  },
): void {
  const waterLevel = options?.waterLevel ?? 0;
  const sameWaterLevel =
    ctx.heightTexWaterLevel != null && Math.abs(ctx.heightTexWaterLevel - waterLevel) <= 1e-4;
  if (ctx.heightTex && ctx.heightTexRevision === revisionKey && sameWaterLevel) return;
  const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1e-3, bounds.maxZ - bounds.minZ);
  const stepX = spanX / HEIGHT_TEX_RES;
  const stepZ = spanZ / HEIGHT_TEX_RES;
  const prevBounds = ctx.heightTexBounds;
  const sameBounds =
    prevBounds != null &&
    Math.abs(prevBounds.minX - bounds.minX) <= 1e-3 &&
    Math.abs(prevBounds.minZ - bounds.minZ) <= 1e-3 &&
    Math.abs(prevBounds.maxX - bounds.maxX) <= 1e-3 &&
    Math.abs(prevBounds.maxZ - bounds.maxZ) <= 1e-3;
  const texExists =
    ctx.heightTex &&
    ctx.heightTex.image.data instanceof Uint16Array &&
    ctx.heightTex.image.data.length === HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4;
  const data = texExists
    ? (ctx.heightTex!.image.data as Uint16Array)
    : new Uint16Array(HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4);
  const invRange = 1 / (HEIGHT_TEX_MAX - HEIGHT_TEX_MIN);
  const alphaHalf = THREE.DataUtils.toHalfFloat(1);
  const wantsIncremental = Boolean(texExists && sameBounds && sameWaterLevel && options?.dirtyWorldBounds);
  const dirtyRect = wantsIncremental
    ? worldBoundsToDirtyPixelRect({
        dirtyWorldBounds: options!.dirtyWorldBounds!,
        textureBounds: bounds,
        width: HEIGHT_TEX_RES,
        height: HEIGHT_TEX_RES,
        haloTexels: 2,
      })
    : null;
  // If dirtyWorldBounds fell completely outside textureBounds on an existing texture, nothing to rebake.
  if (wantsIncremental && !dirtyRect) {
    ctx.heightTexRevision = revisionKey;
    return;
  }
  const minR = dirtyRect?.minRow ?? 0;
  const maxR = dirtyRect?.maxRow ?? HEIGHT_TEX_RES - 1;
  const minC = dirtyRect?.minCol ?? 0;
  const maxC = dirtyRect?.maxCol ?? HEIGHT_TEX_RES - 1;
  for (let r = minR; r <= maxR; r += 1) {
    const wz = bounds.minZ + ((r + 0.5) / HEIGHT_TEX_RES) * spanZ;
    for (let c = minC; c <= maxC; c += 1) {
      const wx = bounds.minX + ((c + 0.5) / HEIGHT_TEX_RES) * spanX;
      const h = sample(wx, wz);
      const norm = Math.max(0, Math.min(1, (h - HEIGHT_TEX_MIN) * invRange));
      const off = (r * HEIGHT_TEX_RES + c) * 4;
      data[off] = THREE.DataUtils.toHalfFloat(norm);
      data[off + 3] = alphaHalf;
    }
  }
  ctx.lastBakeStats = bakeWorldHeightTexDerivedChannels({
    rgba: data,
    width: HEIGHT_TEX_RES,
    height: HEIGHT_TEX_RES,
    heightMin: HEIGHT_TEX_MIN,
    heightMax: HEIGHT_TEX_MAX,
    waterLevel,
    stepX,
    stepZ,
    dirtyRect,
  });
  if (texExists) {
    ctx.heightTex!.needsUpdate = true;
    ctx.fallbackHeightTexture.value = ctx.heightTex;
    ctx.heightTexRevision = revisionKey;
    ctx.heightTexBounds = bounds;
    ctx.heightTexWaterLevel = waterLevel;
    ctx.fallbackHeightBounds.value.set(bounds.minX, bounds.minZ, spanX, spanZ);
    return;
  }
  if (ctx.heightTex) {
    ctx.heightTex.dispose();
    ctx.heightTex = null;
  }
  const tex = new THREE.DataTexture(
    data,
    HEIGHT_TEX_RES,
    HEIGHT_TEX_RES,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.needsUpdate = true;
  ctx.heightTex = tex;
  ctx.fallbackHeightTexture.value = tex;
  ctx.fallbackHeightBounds.value.set(bounds.minX, bounds.minZ, spanX, spanZ);
  ctx.heightTexRevision = revisionKey;
  ctx.heightTexBounds = bounds;
  ctx.heightTexWaterLevel = waterLevel;
}


export function syncWorldTerrainFallbackMasks(ctx: {
  readonly chunks: Map<string, TerrainChunkNode>;
}): void {
    for (const fallback of ctx.chunks.values()) {
      const mask = fallback.fallbackMask;
      if (!mask) continue;
      const refinements: TerrainChunkNode[] = [];
      for (const candidate of ctx.chunks.values()) {
        if (candidate.descriptor.lodLevel === 0 || candidate.regionId !== fallback.regionId) continue;
        refinements.push(candidate);
      }
      // Prioritize finest-detail refinements if caller exceeds MAX_FALLBACK_REFINEMENTS.
      refinements.sort((left, right) => right.descriptor.lodLevel - left.descriptor.lodLevel);
      const count = Math.min(refinements.length, MAX_FALLBACK_REFINEMENTS);
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (let index = 0; index < count; index += 1) {
        const bounds = refinements[index]!.descriptor.boundsWorld;
        mask.bounds.value[index]!.set(bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ);
        if (bounds.minX < minX) minX = bounds.minX;
        if (bounds.minZ < minZ) minZ = bounds.minZ;
        if (bounds.maxX > maxX) maxX = bounds.maxX;
        if (bounds.maxZ > maxZ) maxZ = bounds.maxZ;
      }
      mask.count.value = count;
      if (count > 0) {
        mask.unionBounds.value.set(minX, minZ, maxX, maxZ);
      } else {
        mask.unionBounds.value.set(1, 1, -1, -1);
      }
    }
  }

export function syncWorldTerrainChunks(
  ctx: WorldTerrainSyncContext,
  input: WorldTerrainSyncInput,
): AtlasWorldTerrainChunkPlan | null {
    if (!ctx.catalog && !ctx.source) return null;
    if (input.authScopeKey !== undefined) {
      ctx.setAuthScope(input.authScopeKey);
    }
    if (!ctx.catalog && !ctx.source) return null;
    ctx.ensureHeightTexture?.();
    if (input.streamingBudget) {
      ctx.applyStreamingBudget(input.streamingBudget);
    }
    const activeBudget = input.streamingBudget ?? ctx.streamingBudget;
    const activeCarver = getActiveCityWorldCarver();
    const boostCityLod =
      activeCarver !== null &&
      ctx.presetId !== 'lite' &&
      input.camera.span <= 210 &&
      input.camera.focusWorld.x >= activeCarver.boundsMinX - 80 &&
      input.camera.focusWorld.x <= activeCarver.boundsMaxX + 80 &&
      input.camera.focusWorld.y >= activeCarver.boundsMinZ - 80 &&
      input.camera.focusWorld.y <= activeCarver.boundsMaxZ + 80;
    const effectiveConfig: Partial<AtlasWorldTerrainChunkPlanConfig> & {
      readonly maxActiveRegions?: number;
    } = {
      ...(activeBudget
        ? {
            maxChunks: activeBudget.maxTerrainChunks,
            maxLodLevel: activeBudget.maxTerrainLod,
            chunkResolution: activeBudget.terrainChunkResolution,
            splitScreenPx: activeBudget.terrainSplitScreenPx,
          }
        : {}),
      ...(input.config ?? {}),
      ...(boostCityLod
        ? {
            maxLodLevel: Math.max(
              activeBudget?.maxTerrainLod ?? 5,
              ctx.presetId === 'high' ? 7 : 6,
            ),
            chunkResolution: Math.max(
              activeBudget?.terrainChunkResolution ?? 32,
              ctx.presetId === 'high' ? 48 : 36,
            ),
          }
        : {}),
    };
    ctx.incrementalSyncCount += 1;

    const plan = ctx.catalog
      ? planMultiRegionTerrainChunks({
          catalog: ctx.catalog,
          camera: input.camera,
          viewportPx: input.viewportPx,
          config: effectiveConfig,
          maxActiveRegions: effectiveConfig.maxActiveRegions,
        })
      : planWorldTerrainChunks({
          source: ctx.source!,
          camera: input.camera,
          viewportPx: input.viewportPx,
          config: effectiveConfig,
        });
    ctx.lastPlan = plan;
    if (ctx.catalog) {
      ctx.lastActiveRegionIds = (plan as AtlasMultiRegionTerrainChunkPlan).activeRegionIds;
    } else if (ctx.source?.regionId) {
      ctx.lastActiveRegionIds = [ctx.source.regionId];
    } else {
      ctx.lastActiveRegionIds = [];
    }

    const planRevision = ctx.catalog?.revisionKey ?? ctx.source!.revisionKey;
    const currentAuthScopeKey = ctx.tileCache.getStats().authScopeKey;
    const wantedIds = new Set(plan.chunks.map((c) => c.chunkId));
    const stitchByChunk = computeChunkEdgeStitchFlags(plan.chunks);
    const keepUnmodifiedChunks = ctx.preserveNonDirtyOnRevisionChange && !ctx.forceFullRemesh;
    const preserveCache = ctx.preserveCacheOnNextSync;
    ctx.preserveNonDirtyOnRevisionChange = false;
    ctx.preserveCacheOnNextSync = false;
    ctx.forceFullRemesh = false;

    for (const [id, node] of [...ctx.chunks.entries()]) {
      const evicted = !wantedIds.has(id);
      const fullRevisionFlush = node.revisionKey !== planRevision && !keepUnmodifiedChunks;
      const dirtyEvictFlush = ctx.dirtyChunkInvalidations.has(id);
      if (fullRevisionFlush || (evicted && dirtyEvictFlush)) {
        ctx.disposeChunkNode(node);
        ctx.chunks.delete(id);
        ctx.stitchSignatures.delete(id);
      } else if (evicted) {
        ctx.rootGroup.remove(node.mesh);
        ctx.disposeChunkMaterial(node);
        ctx.tileCache.put({
          key: node.cacheKey,
          authScopeKey: currentAuthScopeKey,
          terrainSourceKey: node.revisionKey,
          chunkId: node.chunkId,
          chunkResolution: node.descriptor.resolution,
          geometry: node.geometry,
          worldBounds: node.descriptor.boundsWorld,
        });
        ctx.chunks.delete(id);
        ctx.stitchSignatures.delete(id);
      }
    }

    const material = ctx.resolveChunkMaterial();
    for (const desc of plan.chunks) {
      const stitch = stitchByChunk.get(desc.chunkId) ?? {
        north: false,
        south: false,
        west: false,
        east: false,
      };
      const stitchMaskBits =
        (stitch.north ? 1 : 0) |
        (stitch.south ? 2 : 0) |
        (stitch.west ? 4 : 0) |
        (stitch.east ? 8 : 0);
      const stitchSig = `${stitch.north ? 1 : 0}${stitch.south ? 1 : 0}${stitch.west ? 1 : 0}${stitch.east ? 1 : 0}`;
      const cacheKey = buildAtlasTerrainTileCacheKey({
        authScopeKey: currentAuthScopeKey,
        terrainSourceKey: planRevision,
        chunkId: desc.chunkId,
        chunkResolution: desc.resolution,
        edgeStitchMask: stitchMaskBits,
      });
      const existing = ctx.chunks.get(desc.chunkId);
      const isDirty = ctx.dirtyChunkInvalidations.has(desc.chunkId);
      const prevStitchSig = ctx.stitchSignatures.get(desc.chunkId);
      const prevB = existing?.descriptor.boundsWorld;
      const sameBounds =
        prevB != null &&
        Math.abs(prevB.minX - desc.boundsWorld.minX) <= 1e-4 &&
        Math.abs(prevB.minZ - desc.boundsWorld.minZ) <= 1e-4 &&
        Math.abs(prevB.maxX - desc.boundsWorld.maxX) <= 1e-4 &&
        Math.abs(prevB.maxZ - desc.boundsWorld.maxZ) <= 1e-4;
      if (
        existing &&
        !isDirty &&
        sameBounds &&
        existing.descriptor.resolution === desc.resolution &&
        prevStitchSig === stitchSig
      ) {
        existing.revisionKey = planRevision;
        existing.cacheKey = cacheKey;
        continue;
      }
      if (existing) {
        if (!isDirty && (existing.revisionKey === planRevision || preserveCache)) {
          ctx.rootGroup.remove(existing.mesh);
          ctx.disposeChunkMaterial(existing);
          ctx.tileCache.put({
            key: existing.cacheKey,
            authScopeKey: currentAuthScopeKey,
            terrainSourceKey: existing.revisionKey,
            chunkId: existing.chunkId,
            chunkResolution: existing.descriptor.resolution,
            geometry: existing.geometry,
            worldBounds: existing.descriptor.boundsWorld,
          });
        } else {
          ctx.disposeChunkNode(existing);
        }
        ctx.chunks.delete(desc.chunkId);
        ctx.stitchSignatures.delete(desc.chunkId);
      }
      let geometry: THREE.BufferGeometry | null = !isDirty
        ? ctx.tileCache.take(cacheKey, currentAuthScopeKey)
        : null;
      let triangleCount = 0;
      if (geometry) {
        const idxCount = geometry.getIndex()?.count ?? geometry.getAttribute('position')?.count ?? 0;
        triangleCount = Math.floor(idxCount / 3);
      } else {
        const chunkSource = ctx.resolveSourceForChunk(desc);
        if (!chunkSource) continue;
        const built = buildTerrainChunkGeometry(chunkSource, desc, stitch);
        geometry = built.geometry;
        triangleCount = built.triangleCount;
      }
      if (isDirty) {
        ctx.dirtyRemeshCount += 1;
      }
      let fallbackMask: TerrainFallbackMask | null = null;
      let chunkMaterial = material;
      const baseTerrainMaterial = ctx.getTerrainMaterial();
      if (
        desc.isCoarseBase &&
        desc.lodLevel === 0 &&
        baseTerrainMaterial instanceof THREE.MeshStandardMaterial
      ) {
        fallbackMask = {
          count: { value: 0 },
          unionBounds: { value: new THREE.Vector4(1, 1, -1, -1) },
          bounds: { value: Array.from({ length: MAX_FALLBACK_REFINEMENTS }, () => new THREE.Vector4()) },
          heightTexture: ctx.fallbackHeightTexture,
          heightBounds: ctx.fallbackHeightBounds,
        };
        const enhancedL0 = ctx.enhanceMaterial(
          baseTerrainMaterial,
          fallbackMask,
          ctx.presetId,
          ctx.terraConaUniforms.active.value > 0.5 ? ctx.terraConaUniforms : undefined,
          ctx.contourLinesUniform,
        );
        if (enhancedL0 !== baseTerrainMaterial) {
          ctx.cloneRegistry?.register(baseTerrainMaterial, enhancedL0);
        }
        chunkMaterial = enhancedL0;
      }
      const mesh = new THREE.Mesh(geometry, chunkMaterial);
      mesh.castShadow = desc.lodLevel >= 1;
      mesh.receiveShadow = true;
      mesh.name = `atlas3:terrain-chunk:${desc.chunkId}`;
      mesh.userData.chunkId = desc.chunkId;
      mesh.userData.lodLevel = desc.lodLevel;
      mesh.userData.regionId = desc.regionId ?? null;
      mesh.renderOrder = desc.isCoarseBase && desc.lodLevel === 0 ? 0 : 1;
      ctx.rootGroup.add(mesh);
      ctx.stitchSignatures.set(desc.chunkId, stitchSig);
      ctx.chunks.set(desc.chunkId, {
        chunkId: desc.chunkId,
        revisionKey: planRevision,
        cacheKey,
        regionId: desc.regionId ?? null,
        descriptor: desc,
        mesh,
        geometry,
        triangleCount,
        fallbackMask,
      });
    }
    ctx.syncFallbackMasks();
    ctx.dirtyChunkInvalidations.clear();

    return plan;
  }
