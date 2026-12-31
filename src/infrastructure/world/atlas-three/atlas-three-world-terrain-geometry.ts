/**
 * atlas-three-world-terrain-geometry — Chunk geometry builder, skirts, fallback height sampling & shared types.
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts
 */
import * as THREE from 'three';
import {
  ATLAS_HEIGHT_MAX,
  ATLAS_HEIGHT_MIN,
  ATLAS_STREAMING_PRESET_BUDGETS,
  sampleWorldBiomeBlend,
  sampleWorldChunkHeightGrid,
  sampleWorldHeight,
  stitchChunkGridBoundaryHeights,
  type AtlasTerrainChunkDescriptor,
  type AtlasTerrainChunkEdgeStitch,
  type AtlasWorldHeightfieldSource,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_RELIEF_REVISION_KEY,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
} from '../../../domains/world/terra-cona';
import { blendTerrainVertexColor, terrainColorAt } from './atlas-three-scene';
import { applyUrbanCoreTerracing } from './atlas-three-city-ground-palettes';
import { sampleActiveCitySurfaceWeights } from './atlas-three-city-world-carver-state';
import { bakeTerrainChunkSurfaceChannels } from './atlas-three-terrain-bake';
import type { AtlasThreeTileCacheStats } from './atlas-three-tile-cache';

export const HEIGHT_TEX_RES = 512;
export const HEIGHT_TEX_MIN = ATLAS_HEIGHT_MIN;
export const HEIGHT_TEX_MAX = ATLAS_HEIGHT_MAX;
export const FALLBACK_HEIGHT_TOLERANCE = 0.6;

export type TerrainSkirtVertexMeta = {
  readonly srcIdx: number;
  readonly botIdx: number;
  readonly drop: number;
  readonly edgeTint: number;
};

const MAX_FALLBACK_REFINEMENTS = Math.max(
  ...Object.values(ATLAS_STREAMING_PRESET_BUDGETS).map((budget) => budget.maxTerrainChunks),
);

type TerrainFallbackMask = {
  readonly count: { value: number };
  readonly unionBounds: { value: THREE.Vector4 };
  readonly bounds: { value: THREE.Vector4[] };
  readonly heightTexture: { value: THREE.DataTexture | null };
  readonly heightBounds: { value: THREE.Vector4 };
};

export type TerraConaTerrainUniforms = {
  readonly active: { value: number };
  readonly map: { value: THREE.Texture | null };
  readonly mapReady: { value: number };
  readonly span: { value: number };
  readonly cityHub: { value: THREE.Vector4 };
  readonly cityGroundTint: { value: THREE.Color };
  readonly political: { value: number };
  readonly politicalMap: { value: THREE.DataTexture | null };
  readonly politicalReady: { value: number };
  readonly pbrGrass: { value: THREE.Texture | null };
  readonly pbrForest: { value: THREE.Texture | null };
  readonly pbrSand: { value: THREE.Texture | null };
  readonly pbrRock: { value: THREE.Texture | null };
  readonly pbrCobble: { value: THREE.Texture | null };
  readonly pbrGroundNor: { value: THREE.Texture | null };
  readonly pbrRockNor: { value: THREE.Texture | null };
  readonly pbrGroundRough: { value: THREE.Texture | null };
  readonly sunDir: { value: THREE.Vector3 };
  readonly rimColor: { value: THREE.Color };
  readonly pbrReady: { value: number };
};

function createPlaceholder1x1Texture(r: number, g: number, b: number, srgb: boolean): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

type TerrainChunkNode = {
  readonly chunkId: string;
  revisionKey: string;
  cacheKey: string;
  readonly regionId: string | null;
  readonly descriptor: AtlasTerrainChunkDescriptor;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  readonly geometry: THREE.BufferGeometry;
  readonly triangleCount: number;
  readonly fallbackMask: TerrainFallbackMask | null;
};

export type AtlasThreeWorldTerrainStats = {
  readonly enabled: boolean;
  readonly revisionKey: string | null;
  readonly chunkCount: number;
  readonly maxActiveLod: number;
  readonly coarseBaseCount: number;
  readonly totalTriangles: number;
  readonly liveGeometryCount: number;
  readonly incrementalSyncCount: number;
  readonly dirtyRemeshCount: number;
  readonly chunkDisposeCount: number;
  readonly liveInPlaceUpdateCount: number;
  readonly activeRegionIds: readonly string[];
  readonly chunks: readonly AtlasTerrainChunkDescriptor[];
  readonly cache: AtlasThreeTileCacheStats;
};

/** Internal LOD T-junction skirts stay shallow; world AABB skirts drop under the ocean. */
const SKIRT_DROP_INTERNAL = 1.6;
const SKIRT_DROP_WORLD_EDGE = 14.0;
const TERRAIN_LOD_LIFT_STEP = 0.002;

/**
 * Build a vertex-colored Three.js `BufferGeometry` for a single terrain chunk
 * including 4 downward skirts along outer borders so coarse/fine neighbors never crack.
 */
export function buildTerrainChunkGeometry(
  source: AtlasWorldHeightfieldSource,
  descriptor: AtlasTerrainChunkDescriptor,
  stitch?: AtlasTerrainChunkEdgeStitch,
): { readonly geometry: THREE.BufferGeometry; readonly triangleCount: number } {
  const { resolution: res, heights } = sampleWorldChunkHeightGrid(source, descriptor);
  const stride = res + 1;
  const { minX, minZ, maxX, maxZ } = descriptor.boundsWorld;
  const stepX = (maxX - minX) / res;
  const stepZ = (maxZ - minZ) / res;
  if (source.baseRelief) {
    for (let r = 0; r <= res; r += 1) {
      const wz = minZ + r * stepZ;
      for (let c = 0; c <= res; c += 1) {
        const idx = r * stride + c;
        heights[idx] = applyUrbanCoreTerracing(source, minX + c * stepX, wz, heights[idx] ?? 0);
      }
    }
  }
  if (stitch) {
    stitchChunkGridBoundaryHeights(heights, res, stitch);
  }
  // Subtle monotonic lift by LOD level so finer chunks always win depth over L0 coarse base
  // without burying fine settlement architecture (~0.18 wu tall at Dornhain scale).
  const lodLift = descriptor.lodLevel * TERRAIN_LOD_LIFT_STEP;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const bakes: number[] = [];
  const citySurfaces: number[] = [];
  const citySurfaceScratch: [number, number, number, number] = [0, 0, 0, 0];

  const hAt = (c: number, r: number): number => {
    if (c >= 0 && c <= res && r >= 0 && r <= res) {
      return heights[r * stride + c] ?? 0;
    }
    const wx = minX + c * stepX;
    const wz = minZ + r * stepZ;
    return applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz));
  };

  // Pre-bake hillshade/horizon AO (.x), signed coastline distance (.y), and cavity (.z)
  const chunkBake = bakeTerrainChunkSurfaceChannels({
    heights,
    resolution: res,
    stepX,
    stepZ,
    waterLevel: source.waterLevel,
    sampleOutside: hAt,
  });

  for (let r = 0; r <= res; r += 1) {
    const wz = minZ + r * stepZ;
    for (let c = 0; c <= res; c += 1) {
      const wx = minX + c * stepX;
      let elev = hAt(c, r);
      const hL = hAt(c - 1, r);
      const hR = hAt(c + 1, r);
      const hU = hAt(c, r - 1);
      const hD = hAt(c, r + 1);
      // Continuous cross-chunk analytical normal (eliminates chunk border seams & skirt normal bleed!)
      const nx = hL - hR;
      const ny = Math.max(0.25, stepX + stepZ);
      const nz = hU - hD;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const slope = Math.hypot(nx, nz) / ny;
      // Smooth coastline intersection: let sloped bathymetry intersect the ONE opaque ocean plane
      // for natural curved shorelines (no stair-step cliffs). Only keep legacy deep bury far below water.
      const isTerraCona =
        Boolean(source.baseRelief) || source.revisionKey.startsWith(TERRA_CONA_RELIEF_REVISION_KEY);
      const submerged = elev < source.waterLevel + 0.05;
      if (submerged && !isTerraCona) {
        elev = source.waterLevel - 14;
      }
      const baseCol = submerged
        ? new THREE.Color('#0c3548')
        : terrainColorAt(elev, source.waterLevel, slope);
      const col = submerged
        ? baseCol
        : blendTerrainVertexColor(baseCol, sampleWorldBiomeBlend(source, wx, wz));
      positions.push(wx, elev + lodLift, wz);
      normals.push(nx / nLen, ny / nLen, nz / nLen);
      uvs.push(wx / 74, wz / 74);
      colors.push(col.r, col.g, col.b);
      const bIdx = (r * stride + c) * 3;
      bakes.push(chunkBake[bIdx]!, chunkBake[bIdx + 1]!, chunkBake[bIdx + 2]!);
      sampleActiveCitySurfaceWeights(wx, wz, citySurfaceScratch);
      citySurfaces.push(citySurfaceScratch[0], citySurfaceScratch[1], citySurfaceScratch[2], citySurfaceScratch[3]);
    }
  }

  // Smooth odd border vertices' normals & colors when stitched to a coarser neighbor so
  // shading transitions cleanly without LOD normal bands (#1311).
  if (stitch && (stitch.north || stitch.south || stitch.west || stitch.east)) {
    const blendPair = (idxOut: number, idxA: number, idxB: number): void => {
      const p = idxOut * 3;
      const pa = idxA * 3;
      const pb = idxB * 3;
      const nx = 0.5 * ((normals[pa] ?? 0) + (normals[pb] ?? 0));
      const ny = 0.5 * ((normals[pa + 1] ?? 1) + (normals[pb + 1] ?? 1));
      const nz = 0.5 * ((normals[pa + 2] ?? 0) + (normals[pb + 2] ?? 0));
      const nLen = Math.hypot(nx, ny, nz) || 1;
      normals[p] = nx / nLen;
      normals[p + 1] = ny / nLen;
      normals[p + 2] = nz / nLen;
      colors[p] = 0.5 * ((colors[pa] ?? 0) + (colors[pb] ?? 0));
      colors[p + 1] = 0.5 * ((colors[pa + 1] ?? 0) + (colors[pb + 1] ?? 0));
      colors[p + 2] = 0.5 * ((colors[pa + 2] ?? 0) + (colors[pb + 2] ?? 0));
      bakes[p] = 0.5 * ((bakes[pa] ?? 1) + (bakes[pb] ?? 1));
      bakes[p + 1] = 0.5 * ((bakes[pa + 1] ?? 0) + (bakes[pb + 1] ?? 0));
      bakes[p + 2] = 0.5 * ((bakes[pa + 2] ?? 0.5) + (bakes[pb + 2] ?? 0.5));
    };
    if (stitch.north) {
      for (let c = 1; c < res; c += 2) blendPair(c, c - 1, c + 1);
    }
    if (stitch.south) {
      const base = res * stride;
      for (let c = 1; c < res; c += 2) blendPair(base + c, base + c - 1, base + c + 1);
    }
    if (stitch.west) {
      for (let r = 1; r < res; r += 2) blendPair(r * stride, (r - 1) * stride, (r + 1) * stride);
    }
    if (stitch.east) {
      for (let r = 1; r < res; r += 2) {
        blendPair(r * stride + res, (r - 1) * stride + res, (r + 1) * stride + res);
      }
    }
  }

  const index: number[] = [];
  for (let r = 0; r < res; r += 1) {
    for (let c = 0; c < res; c += 1) {
      const i00 = r * stride + c;
      const i10 = r * stride + c + 1;
      const i01 = (r + 1) * stride + c;
      const i11 = (r + 1) * stride + c + 1;
      index.push(i00, i11, i10, i00, i01, i11);
    }
  }

  // Append downward skirts along chunk borders using copied surface normals
  // so skirts hide T-junction cracks without bleeding vertical normals into chunk edges!
  const skirtMeta: TerrainSkirtVertexMeta[] = [];
  const appendSkirtEdge = (edgeIndices: readonly number[], drop: number) => {
    const baseStart = positions.length / 3;
    const edgeTint = drop > SKIRT_DROP_INTERNAL + 0.01 ? 0.35 : 0.94;
    for (let k = 0; k < edgeIndices.length; k += 1) {
      const srcIdx = edgeIndices[k]!;
      const p3 = srcIdx * 3;
      const p2 = srcIdx * 2;
      const botIdx = baseStart + k;
      skirtMeta.push({ srcIdx, botIdx, drop, edgeTint });
      positions.push(positions[p3]!, positions[p3 + 1]! - drop, positions[p3 + 2]!);
      normals.push(normals[p3]!, normals[p3 + 1]!, normals[p3 + 2]!);
      uvs.push(uvs[p2]!, uvs[p2 + 1]!);
      // Deep ocean-edge skirts match bathymetry tint so the HF AABB never reads as a plate.
      colors.push(colors[p3]! * edgeTint, colors[p3 + 1]! * edgeTint, colors[p3 + 2]! * edgeTint);
      bakes.push(bakes[p3]!, bakes[p3 + 1]!, bakes[p3 + 2]!);
      const p4 = srcIdx * 4;
      citySurfaces.push(citySurfaces[p4]!, citySurfaces[p4 + 1]!, citySurfaces[p4 + 2]!, citySurfaces[p4 + 3]!);
    }
    for (let k = 0; k + 1 < edgeIndices.length; k += 1) {
      const top0 = edgeIndices[k]!;
      const top1 = edgeIndices[k + 1]!;
      const bot0 = baseStart + k;
      const bot1 = baseStart + k + 1;
      index.push(top0, bot1, top1, top0, bot0, bot1);
    }
  };

  {
    const wb = source.worldBounds;
    const eps = source.rootHeightfield.cellSize * 0.51;
    const onNorth = Math.abs(minZ - wb.minZ) <= eps;
    const onSouth = Math.abs(maxZ - wb.maxZ) <= eps;
    const onWest = Math.abs(minX - wb.minX) <= eps;
    const onEast = Math.abs(maxX - wb.maxX) <= eps;
    // LOD>0: all four edges get T-junction skirts. L0: only world AABB edges (kill plate).
    const skirtAllInternal = descriptor.lodLevel > 0;
    if (skirtAllInternal || onNorth || onSouth || onWest || onEast) {
      const north: number[] = [];
      const south: number[] = [];
      const west: number[] = [];
      const east: number[] = [];
      for (let i = 0; i <= res; i += 1) {
        north.push(i);
        south.push(res * stride + (res - i));
        west.push((res - i) * stride);
        east.push(i * stride + res);
      }
      if (skirtAllInternal || onNorth) {
        appendSkirtEdge(north, onNorth ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
      if (skirtAllInternal || onSouth) {
        appendSkirtEdge(south, onSouth ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
      if (skirtAllInternal || onWest) {
        appendSkirtEdge(west, onWest ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
      if (skirtAllInternal || onEast) {
        appendSkirtEdge(east, onEast ? SKIRT_DROP_WORLD_EDGE : SKIRT_DROP_INTERNAL);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aTerrainBake', new THREE.Float32BufferAttribute(bakes, 3));
  geometry.setAttribute('aCitySurface', new THREE.Float32BufferAttribute(citySurfaces, 4));
  geometry.setIndex(index);
  geometry.userData.skirtMeta = skirtMeta;
  geometry.userData.stitch = stitch ?? null;
  geometry.computeBoundingSphere();
  return { geometry, triangleCount: index.length / 3 };
}

function sampleFallbackHeight(
  mask: TerrainFallbackMask,
  worldX: number,
  worldZ: number,
): number | null {
  const data = mask.heightTexture.value?.image.data;
  const isHalf = data instanceof Uint16Array;
  const isByte = data instanceof Uint8Array;
  if (!isHalf && !isByte) return null;
  const bounds = mask.heightBounds.value;
  const texelX = (worldX - bounds.x) / bounds.z * HEIGHT_TEX_RES - 0.5;
  const texelZ = (worldZ - bounds.y) / bounds.w * HEIGHT_TEX_RES - 0.5;
  const col = Math.floor(texelX);
  const row = Math.floor(texelZ);
  const read = (sampleCol: number, sampleRow: number): number => {
    const clampedCol = THREE.MathUtils.clamp(sampleCol, 0, HEIGHT_TEX_RES - 1);
    const clampedRow = THREE.MathUtils.clamp(sampleRow, 0, HEIGHT_TEX_RES - 1);
    const raw = data[(clampedRow * HEIGHT_TEX_RES + clampedCol) * 4] ?? 0;
    return isHalf ? THREE.DataUtils.fromHalfFloat(raw) : raw / 255;
  };
  const north = THREE.MathUtils.lerp(read(col, row), read(col + 1, row), texelX - col);
  const south = THREE.MathUtils.lerp(read(col, row + 1), read(col + 1, row + 1), texelX - col);
  const height = THREE.MathUtils.lerp(north, south, texelZ - row);
  return height > 0 && height < 1 ? THREE.MathUtils.lerp(HEIGHT_TEX_MIN, HEIGHT_TEX_MAX, height) : null;
}

export {
  MAX_FALLBACK_REFINEMENTS,
  SKIRT_DROP_INTERNAL,
  SKIRT_DROP_WORLD_EDGE,
  TERRAIN_LOD_LIFT_STEP,
  createPlaceholder1x1Texture,
  sampleFallbackHeight,
  type TerrainFallbackMask,
  type TerrainChunkNode,
};
