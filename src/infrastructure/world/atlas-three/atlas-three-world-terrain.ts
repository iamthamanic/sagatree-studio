/**
 * atlas-three-world-terrain — Shared Chunked World Terrain Renderer (Phase 1.3).
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts
 *
 * Renders the ONE shared world heightfield as incrementally mounted, frustum-scoped
 * quadtree chunks with Visumaxx-ready `AtlasTerrainChunkDescriptor` metadata:
 *  - ZERO per-continent / per-country / per-place landmass island meshes.
 *  - Keep-coarse: level-0 base chunk always stays mounted beneath finer LOD chunks.
 *  - Downward border skirts eliminate T-junction cracks between adjacent LOD levels.
 *  - Zero `clearRoot()` calls; clean GPU geometry disposal on chunk eviction & teardown.
 */
import * as THREE from 'three';
import {
  ATLAS_STREAMING_PRESET_BUDGETS,
  ATLAS_TERRAIN_CHUNK_MAX_LOD,
  buildAtlasTerrainTileCacheKey,
  computeChunkEdgeStitchFlags,
  computeDirtyTerrainChunkIds,
  createRegionHeightfieldSource,
  planMultiRegionTerrainChunks,
  planWorldTerrainChunks,
  resolveAtlasMaterialQualityTier,
  sampleCatalogWorldHeight,
  sampleWorldBiomeBlend,
  sampleWorldChunkHeightGrid,
  sampleWorldHeight,
  stitchChunkGridBoundaryHeights,
  type AtlasGraphicsPresetId,
  type AtlasMultiRegionTerrainChunkPlan,
  type AtlasStreamingPresetBudget,
  type AtlasTerrainChunkDescriptor,
  type AtlasTerrainChunkEdgeStitch,
  type AtlasTerrainRegionCatalog,
  type AtlasWorldCameraState,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
  type AtlasWorldTerrainChunkPlan,
  type AtlasWorldTerrainChunkPlanConfig,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_BASEMAP_URL,
  TERRA_CONA_RELIEF_REVISION_KEY,
} from '../../../domains/world/auenwelt';
import { blendTerrainVertexColor, terrainColorAt } from './atlas-three-scene';
import { type AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import {
  AtlasThreeTerrainTileCache,
  type AtlasThreeTileCacheStats,
} from './atlas-three-tile-cache';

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
};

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
  if (stitch) {
    stitchChunkGridBoundaryHeights(heights, res, stitch);
  }
  const stride = res + 1;
  const { minX, minZ, maxX, maxZ } = descriptor.boundsWorld;
  const stepX = (maxX - minX) / res;
  const stepZ = (maxZ - minZ) / res;
  // Subtle monotonic lift by LOD level so finer chunks always win depth over L0 coarse base
  // without burying fine settlement architecture (~0.18 wu tall at Dornhain scale).
  const lodLift = descriptor.lodLevel * TERRAIN_LOD_LIFT_STEP;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  const hAt = (c: number, r: number): number => {
    if (c >= 0 && c <= res && r >= 0 && r <= res) {
      return heights[r * stride + c] ?? 0;
    }
    return sampleWorldHeight(source, minX + c * stepX, minZ + r * stepZ);
  };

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
      const submerged = elev < source.waterLevel + 0.05;
      if (submerged && source.revisionKey !== TERRA_CONA_RELIEF_REVISION_KEY) {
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
  const appendSkirtEdge = (edgeIndices: readonly number[], drop: number) => {
    const baseStart = positions.length / 3;
    for (let k = 0; k < edgeIndices.length; k += 1) {
      const srcIdx = edgeIndices[k]!;
      const p3 = srcIdx * 3;
      const p2 = srcIdx * 2;
      positions.push(positions[p3]!, positions[p3 + 1]! - drop, positions[p3 + 2]!);
      normals.push(normals[p3]!, normals[p3 + 1]!, normals[p3 + 2]!);
      uvs.push(uvs[p2]!, uvs[p2 + 1]!);
      // Deep ocean-edge skirts match bathymetry tint so the HF AABB never reads as a plate.
      const edgeTint = drop > SKIRT_DROP_INTERNAL + 0.01 ? 0.35 : 0.94;
      colors.push(colors[p3]! * edgeTint, colors[p3 + 1]! * edgeTint, colors[p3 + 2]! * edgeTint);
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
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return { geometry, triangleCount: index.length / 3 };
}

const HEIGHT_TEX_RES = 128;
const HEIGHT_TEX_MIN = -12;
const HEIGHT_TEX_MAX = 36;
const FALLBACK_HEIGHT_TOLERANCE = (HEIGHT_TEX_MAX - HEIGHT_TEX_MIN) / 255 * 1.5;

function sampleFallbackHeight(
  mask: TerrainFallbackMask,
  worldX: number,
  worldZ: number,
): number | null {
  const data = mask.heightTexture.value?.image.data;
  if (!(data instanceof Uint8Array)) return null;
  const bounds = mask.heightBounds.value;
  const texelX = (worldX - bounds.x) / bounds.z * HEIGHT_TEX_RES - 0.5;
  const texelZ = (worldZ - bounds.y) / bounds.w * HEIGHT_TEX_RES - 0.5;
  const col = Math.floor(texelX);
  const row = Math.floor(texelZ);
  const read = (sampleCol: number, sampleRow: number): number => {
    const clampedCol = THREE.MathUtils.clamp(sampleCol, 0, HEIGHT_TEX_RES - 1);
    const clampedRow = THREE.MathUtils.clamp(sampleRow, 0, HEIGHT_TEX_RES - 1);
    return data[(clampedRow * HEIGHT_TEX_RES + clampedCol) * 4]! / 255;
  };
  const north = THREE.MathUtils.lerp(read(col, row), read(col + 1, row), texelX - col);
  const south = THREE.MathUtils.lerp(read(col, row + 1), read(col + 1, row + 1), texelX - col);
  const height = THREE.MathUtils.lerp(north, south, texelZ - row);
  return height > 0 && height < 1 ? THREE.MathUtils.lerp(HEIGHT_TEX_MIN, HEIGHT_TEX_MAX, height) : null;
}

/**
 * Enhance a `MeshStandardMaterial` with world-space tri-scale procedural PBR detail
 * (macro biome warmth, mid meadow/earth grain, micro grass/pebble detail, steep cliff strata,
 * and coastal damp-sand band) while preserving 100% of Three.js PCF shadows, IBL, and ACES.
 * Zero extra textures or draw calls; completely deterministic in world space (ATL3-M01).
 */
export function enhanceWorldTerrainMaterial(
  base: THREE.MeshStandardMaterial,
  fallbackMask?: TerrainFallbackMask,
  presetId: AtlasGraphicsPresetId = 'balanced',
  terraCona?: TerraConaTerrainUniforms,
): THREE.MeshStandardMaterial {
  const mat = base.clone();
  mat.vertexColors = true;
  const enableDetailShader = resolveAtlasMaterialQualityTier(presetId).enableTerrainDetailShader;
  mat.roughness = 0.92;
  mat.metalness = 0.0;
  if (!enableDetailShader && !fallbackMask && !terraCona) {
    return mat;
  }
  mat.onBeforeCompile = (shader) => {
    if (terraCona) {
      shader.uniforms.uTerraConaActive = terraCona.active;
      shader.uniforms.uTerraConaMap = terraCona.map;
      shader.uniforms.uTerraConaMapReady = terraCona.mapReady;
      shader.uniforms.uTerraConaSpan = terraCona.span;
      shader.uniforms.uTerraConaCityHub = terraCona.cityHub;
    }
    if (enableDetailShader || terraCona) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;
vAtlasWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
${terraCona ? `uniform float uTerraConaActive;
uniform sampler2D uTerraConaMap;
uniform float uTerraConaMapReady;
uniform float uTerraConaSpan;
uniform vec4 uTerraConaCityHub;` : ''}
float atlasHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float atlasVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(atlasHash2(i), atlasHash2(i + vec2(1.0, 0.0)), u.x),
    mix(atlasHash2(i + vec2(0.0, 1.0)), atlasHash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float atlasFbm3(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    v += atlasVNoise(p) * a;
    p = p * 2.07 + vec2(4.3, -2.9);
    a *= 0.48;
  }
  return v;
}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  vec2 wp = vAtlasWorldPos.xz;
  float wy = vAtlasWorldPos.y;
  float slopeAmt = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);

  ${!enableDetailShader && terraCona ? `if (uTerraConaActive > 0.5 && uTerraConaMapReady > 0.5) {
    // Lightweight Terra Cona path for lite preset (no fbm/noise loops).
    vec2 tcUv = vec2(clamp(wp.x / 1000.0, 0.0, 1.0), clamp(1.0 - wp.y / 1000.0, 0.0, 1.0));
    vec3 v8 = texture2D(uTerraConaMap, tcUv).rgb;
    float blueDominance = v8.b - max(v8.r, v8.g * 0.90);
    float shoreHalo = smoothstep(-0.01, 0.14, blueDominance) * (1.0 - smoothstep(0.6, 2.8, wy));
    diffuseColor.rgb = mix(v8, vec3(0.68, 0.61, 0.43), clamp(shoreHalo * 0.92, 0.0, 1.0));
  }` : enableDetailShader ? `
  // Tri-scale world-space procedural variation: macro biome (90 wu), mid meadow (11 wu), micro blade/pebble (0.8 wu)
  float macro = atlasVNoise(wp * 0.011 + vec2(3.7, -2.1)) * 0.62 + atlasVNoise(wp * 0.029) * 0.38;
  float mid = atlasVNoise(wp * 0.095 + vec2(-5.2, 8.4)) * 0.6 + atlasVNoise(wp * 0.24) * 0.4;
  float micro = atlasVNoise(wp * 1.15) * 0.55 + atlasVNoise(wp * 2.85 + vec2(1.9, 4.3)) * 0.45;
  ${terraCona ? `if (uTerraConaActive > 0.5 && uTerraConaMapReady > 0.5) {
    // Single authoritative Terra Cona terrain: v8 albedo far away -> Google-Maps PBR crossfade up close!
    vec2 tcUv = vec2(clamp(wp.x / 1000.0, 0.0, 1.0), clamp(1.0 - wp.y / 1000.0, 0.0, 1.0));
    vec3 v8 = texture2D(uTerraConaMap, tcUv).rgb;
    float v8Lum = dot(v8, vec3(0.299, 0.587, 0.114));
    float v8Max = max(v8.r, max(v8.g, v8.b));
    float v8Min = min(v8.r, min(v8.g, v8.b));
    float v8Sat = v8Max - v8Min;

    // Strip any painted cyan/navy sea halo right near the coastline -> warm beach sand meeting the ONE 3D ocean.
    float blueDominance = v8.b - max(v8.r, v8.g * 0.90);
    float shoreHalo = smoothstep(-0.01, 0.14, blueDominance) * (1.0 - smoothstep(0.6, 2.8, wy));
    vec3 beachSand = vec3(0.68, 0.61, 0.43) * (0.86 + 0.24 * micro);
    vec3 v8Clean = mix(v8, beachSand, clamp(shoreHalo * 0.92, 0.0, 1.0));
    // Deep inland tiny blue pixel cleanup only at very low elevation
    float lowBlue = smoothstep(0.05, 0.22, blueDominance) * (1.0 - smoothstep(0.4, 2.2, wy));
    v8Clean = mix(v8Clean, vec3(0.22, 0.30, 0.18), lowBlue * 0.72);

    // Classify biome directly from v8 albedo + elevation + slope (zero mismatch with world map!)
    float isWarmDesert = smoothstep(0.08, 0.28, v8Clean.r - v8Clean.b) * smoothstep(0.02, 0.18, v8Clean.r - v8Clean.g * 0.96);
    float isForest = smoothstep(0.02, 0.16, v8Clean.g - max(v8Clean.r * 0.94, v8Clean.b));
    float isVolcanic = (1.0 - smoothstep(0.04, 0.14, v8Lum)) * smoothstep(4.0, 14.0, wy);
    float isAlpine = smoothstep(0.32, 0.60, v8Lum) * (1.0 - smoothstep(0.06, 0.24, v8Sat)) * smoothstep(10.0, 22.0, wy);
    float cliffMask = smoothstep(0.20, 0.46, slopeAmt);
    // Google-Maps smooth zoom crossfade: painted v8 map (>260 wu) -> crisp procedural PBR (<=42 wu)
    float closeMix = 1.0 - smoothstep(42.0, 260.0, uTerraConaSpan);
    vec3 macroLit = v8Clean * (0.94 + 0.12 * (mid - 0.5) + 0.08 * (micro - 0.5));
    float effectiveBlend = clamp(closeMix * 0.82 + cliffMask * 0.32, 0.0, 0.88);
    if (effectiveBlend <= 0.005 || wy <= -0.15) {
      diffuseColor.rgb = macroLit;
    } else {
      // High-resolution world-space procedural PBR surfaces (sharp even at 20-35 wu!)
      float fine = atlasVNoise(wp * 5.8 + vec2(-3.1, 7.2));
      float fbmMed = atlasFbm3(wp * 0.24);
      float fbmFine = atlasFbm3(wp * 1.55 + vec2(9.1, -4.4));
      float fbmMacro = atlasFbm3(wp * 0.042 + vec2(-7.3, 5.1));
      // Rich forest / sunlit meadow contrast anchored to painted v8 luminance (never flat lime!)
      vec3 deepForest = vec3(0.055, 0.115, 0.032);
      vec3 meadowDark = vec3(0.11, 0.19, 0.055);
      vec3 meadowSun = vec3(0.24, 0.30, 0.10);
      vec3 grassBase = mix(meadowDark, meadowSun, smoothstep(0.28, 0.78, fbmMed * 0.65 + fbmMacro * 0.35));
      vec3 grassBlade = mix(grassBase, vec3(0.32, 0.36, 0.12), smoothstep(0.52, 0.88, micro) * 0.45);
      vec3 richGrass = mix(grassBlade, deepForest, clamp(isForest * 0.58 + (1.0 - smoothstep(0.06, 0.20, v8Lum)) * 0.45, 0.0, 0.78));
      vec3 meadowSoil = mix(richGrass, vec3(0.27, 0.21, 0.12), smoothstep(0.62, 0.90, macro) * 0.38);

      float duneWave = 0.5 + 0.5 * sin(wp.x * 0.55 + wp.y * 0.22 + fbmMed * 5.0);
      vec3 desertPbr = mix(vec3(0.56, 0.40, 0.20), vec3(0.74, 0.57, 0.32), duneWave * 0.55 + fbmFine * 0.45);

      float basaltCrack = smoothstep(0.35, 0.68, abs(fbmFine - 0.5) * 2.4);
      vec3 basaltPbr = mix(vec3(0.09, 0.08, 0.075), vec3(0.24, 0.19, 0.15), basaltCrack * 0.65 + macro * 0.35);

      float rockStrata = 0.80 + 0.28 * sin(wy * 2.8 + fbmMed * 6.5);
      vec3 alpineRock = vec3(0.44, 0.44, 0.42) * rockStrata * (0.85 + 0.30 * fbmFine);
      vec3 snowCap = mix(alpineRock, vec3(0.86, 0.89, 0.92), smoothstep(0.42, 0.72, (1.0 - slopeAmt) * 0.8 + wy / 36.0));

      vec3 pbrGround = meadowSoil;
      pbrGround = mix(pbrGround, desertPbr, clamp(isWarmDesert, 0.0, 1.0));
      pbrGround = mix(pbrGround, basaltPbr, clamp(isVolcanic, 0.0, 1.0));
      pbrGround = mix(pbrGround, snowCap, clamp(isAlpine, 0.0, 1.0));
      // Steep cliff rock strata across all biomes
      pbrGround = mix(pbrGround, mix(alpineRock, basaltPbr, isVolcanic), cliffMask * 0.74);
      // Warm sunlit sandy shore right above the waterline
      float sandBand = 1.0 - smoothstep(0.0, 1.45, wy);
      pbrGround = mix(pbrGround, beachSand, sandBand * 0.78);

      // Soft organic packed-earth / meadow transition inside the nearest visible capital hub
      // (real cobblestone streets & plaza are rendered as dedicated terrain-conforming meshes — ZERO terrain grid!)
      if (uTerraConaCityHub.w > 0.5) {
        float cityDist = length(wp - uTerraConaCityHub.xy);
        float hubR = max(uTerraConaCityHub.z, 0.001);
        float cityMask = 1.0 - smoothstep(hubR * 0.45, hubR * 1.05, cityDist);
        vec3 earthCol = mix(vec3(0.28, 0.24, 0.15), vec3(0.20, 0.25, 0.12), smoothstep(0.25, 0.78, fbmMed));
        pbrGround = mix(pbrGround, earthCol, cityMask * 0.42 * (1.0 - cliffMask));
      }

      // Gently harmonize PBR tint with painted v8 color while keeping sharp micro detail
      vec3 harmonizedPbr = mix(pbrGround, pbrGround * clamp(v8Clean / max(0.06, v8Lum), vec3(0.55), vec3(1.55)), 0.46);
      diffuseColor.rgb = mix(macroLit, harmonizedPbr * (0.86 + 0.28 * (fine - 0.5)), effectiveBlend);
    }
  } else` : ''}
  {
    // Warm sunlit meadow vs rich forest soil variation (breaks flat green plastic look at ALL spans)
    vec3 warmEarth = vec3(0.56, 0.49, 0.34);
    vec3 sunGrass = vec3(0.60, 0.72, 0.38);
    vec3 cliffRock = vec3(0.47, 0.49, 0.46);
    vec3 wetSand = vec3(0.58, 0.55, 0.41);

    float earthPatch = smoothstep(0.54, 0.84, macro) * smoothstep(1.2, 4.0, wy) * (1.0 - smoothstep(10.0, 18.0, wy));
    diffuseColor.rgb = mix(diffuseColor.rgb, warmEarth, earthPatch * 0.28);
    diffuseColor.rgb = mix(diffuseColor.rgb, sunGrass, smoothstep(0.42, 0.78, mid) * 0.16 * (1.0 - slopeAmt));

    // Steep slope rock strata blending (only on real cliffs/ridges, never gentle rolling meadows)
    float rockMask = smoothstep(0.18, 0.44, slopeAmt);
    float strata = 0.88 + 0.20 * sin(wy * 2.6 + macro * 6.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, cliffRock * strata, rockMask * 0.65);

    // Coastal damp-sand & shoreline darkening near water level
    float coastBand = 1.0 - smoothstep(0.0, 1.8, abs(wy - 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, wetSand, coastBand * 0.32);

    // Multi-scale crisp luminance grain (stays readable from planet zoom down to tavern close-up!)
    float grain = (macro - 0.5) * 0.14 + (mid - 0.5) * 0.14 + (micro - 0.5) * 0.16;
    diffuseColor.rgb *= clamp(1.0 + grain, 0.74, 1.24);
  }` : ''}
}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
{
  float wyR = vAtlasWorldPos.y;
  float wetShore = 1.0 - smoothstep(-0.2, 0.85, wyR);
  roughnessFactor = mix(roughnessFactor, 0.42, wetShore * 0.55);
}`,
        );
    } else if (fallbackMask) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
varying vec3 vAtlasWorldPos;`,
      );
    }
    if (fallbackMask) {
      shader.uniforms.atlasFallbackCount = fallbackMask.count;
      shader.uniforms.atlasFallbackUnionBounds = fallbackMask.unionBounds;
      shader.uniforms.atlasFallbackBounds = fallbackMask.bounds;
      shader.uniforms.atlasFallbackHeight = fallbackMask.heightTexture;
      shader.uniforms.atlasFallbackHeightBounds = fallbackMask.heightBounds;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform int atlasFallbackCount;
uniform vec4 atlasFallbackUnionBounds;
uniform vec4 atlasFallbackBounds[${MAX_FALLBACK_REFINEMENTS}];
uniform sampler2D atlasFallbackHeight;
uniform vec4 atlasFallbackHeightBounds;`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
if (atlasFallbackCount > 0 &&
    all(greaterThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.xy)) &&
    all(lessThanEqual(vAtlasWorldPos.xz, atlasFallbackUnionBounds.zw))) {
  for (int index = 0; index < ${MAX_FALLBACK_REFINEMENTS}; index++) {
    if (index >= atlasFallbackCount) break;
    vec4 bounds = atlasFallbackBounds[index];
    if (all(greaterThanEqual(vAtlasWorldPos.xz, bounds.xy)) &&
        all(lessThanEqual(vAtlasWorldPos.xz, bounds.zw))) {
      vec2 uv = (vAtlasWorldPos.xz - atlasFallbackHeightBounds.xy) / atlasFallbackHeightBounds.zw;
      float normalizedY = texture2D(atlasFallbackHeight, uv).r;
      float heightY = mix(${HEIGHT_TEX_MIN.toFixed(1)}, ${HEIGHT_TEX_MAX.toFixed(1)}, normalizedY);
      if (normalizedY > 0.0 && normalizedY < 1.0 &&
          vAtlasWorldPos.y > heightY + ${FALLBACK_HEIGHT_TOLERANCE.toFixed(8)}) discard;
      break;
    }
  }
}`,
        );
    }
  };
  mat.customProgramCacheKey = () =>
    `${enableDetailShader ? 'atlas-world-terrain-triscale' : 'atlas-world-terrain-lite'}${fallbackMask ? '-masked' : ''}${terraCona ? '-tc' : ''}-v2`;
  mat.needsUpdate = true;
  return mat;
}

export class AtlasThreeWorldTerrain {
  readonly rootGroup = new THREE.Group();
  private readonly chunks = new Map<string, TerrainChunkNode>();
  private source: AtlasWorldHeightfieldSource | null = null;
  private catalog: AtlasTerrainRegionCatalog | null = null;
  private regionSources = new Map<string, AtlasWorldHeightfieldSource>();
  private lastPlan: AtlasWorldTerrainChunkPlan | null = null;
  private lastActiveRegionIds: readonly string[] = [];
  private incrementalSyncCount = 0;
  private dirtyRemeshCount = 0;
  private readonly stitchSignatures = new Map<string, string>();
  private readonly dirtyChunkInvalidations = new Set<string>();
  private preserveNonDirtyOnRevisionChange = false;
  private preserveCacheOnNextSync = false;
  private forceFullRemesh = false;
  private enhancedMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly fallbackHeightTexture = { value: null as THREE.DataTexture | null };
  private readonly fallbackHeightBounds = { value: new THREE.Vector4() };
  private readonly terraConaUniforms: TerraConaTerrainUniforms = {
    active: { value: 0 },
    map: { value: null },
    mapReady: { value: 0 },
    span: { value: 1200 },
    cityHub: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  private terraConaTexture: THREE.Texture | null = null;
  private terraConaLoading = false;
  private terraConaLoadToken = 0;
  private heightTex: THREE.DataTexture | null = null;
  private heightTexRevision = '';
  private heightTexBounds: AtlasWorldTerrainBounds | null = null;
  private readonly tileCache = new AtlasThreeTerrainTileCache();
  private streamingBudget: AtlasStreamingPresetBudget | null = null;
  private presetId: AtlasGraphicsPresetId = 'balanced';

  constructor(
    private readonly getTerrainMaterial: () => THREE.Material,
    private readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry,
  ) {
    this.rootGroup.name = 'atlas3:shared-world-terrain';
  }

  private disposeEnhancedMaterial(): void {
    if (!this.enhancedMaterial) return;
    this.cloneRegistry?.unregister(this.enhancedMaterial);
    this.enhancedMaterial.dispose();
    this.enhancedMaterial = null;
  }

  /** Clears cached terrain material and mounted chunk meshes so the next chunk sync rebuilds cleanly under the active world seed. */
  invalidateMaterial(): void {
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.forceFullRemesh = true;
  }

  /** Apply quality preset shader mode + dispose stale cloned textures cleanly across ALL preset changes. */
  setPresetId(nextPresetId: AtlasGraphicsPresetId): void {
    if (nextPresetId === this.presetId) return;
    this.presetId = nextPresetId;
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.forceFullRemesh = true;
  }

  /** Switch AuthZ tile cache scope; purges & disposes foreign-scope entries AND live chunks + enhancedMaterial immediately. */
  setAuthScope(authScopeKey: string, force = false): number {
    const prevScope = this.tileCache.getStats().authScopeKey;
    if (!force && prevScope === authScopeKey) {
      return 0;
    }
    const purged = this.tileCache.setAuthScope(authScopeKey, force);
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.disposeEnhancedMaterial();
    this.lastPlan = null;
    this.heightTexRevision = '';
    this.preserveNonDirtyOnRevisionChange = false;
    this.preserveCacheOnNextSync = false;
    this.forceFullRemesh = true;
    return purged;
  }

  handleContextRestored(): void {
    if (this.heightTex) {
      this.heightTex.needsUpdate = true;
    }
    if (this.terraConaTexture) {
      this.terraConaTexture.needsUpdate = true;
    }
  }

  hasTerraConaTexture(): boolean {
    return this.terraConaTexture !== null;
  }

  /** Activate or disable the unified Terra Cona v8 albedo + close-range PBR crossfade shader. */
  setTerraConaEnabled(enabled: boolean, onTextureReady?: () => void): void {
    const prevActive = this.terraConaUniforms.active.value > 0.5;
    this.terraConaUniforms.active.value = enabled ? 1 : 0;
    if (prevActive !== enabled) {
      this.invalidateMaterial();
    }
    if (!enabled) {
      this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
      return;
    }
    if (this.terraConaTexture || this.terraConaLoading) return;
    this.terraConaLoading = true;
    const token = ++this.terraConaLoadToken;
    const loader = new THREE.TextureLoader();
    loader.crossOrigin = 'anonymous';
    loader.load(
      TERRA_CONA_BASEMAP_URL,
      (tex) => {
        if (token !== this.terraConaLoadToken) {
          tex.dispose();
          return;
        }
        this.terraConaLoading = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        this.terraConaTexture = tex;
        this.terraConaUniforms.map.value = tex;
        this.terraConaUniforms.mapReady.value = 1;
        onTextureReady?.();
      },
      undefined,
      (err) => {
        if (token === this.terraConaLoadToken) this.terraConaLoading = false;
        console.error('[atlas] Terra Cona terrain albedo load failed', err);
      },
    );
  }

  /** Zero-alloc per-frame update of zoom span & nearest visible capital hub for urban PBR blend. */
  updateTerraConaFrame(
    span: number,
    cityHubX = 0,
    cityHubZ = 0,
    cityHubRadius = 0,
    cityHubActive = false,
  ): void {
    this.terraConaUniforms.span.value = Number.isFinite(span) ? span : 1200;
    this.terraConaUniforms.cityHub.value.set(
      cityHubX,
      cityHubZ,
      cityHubRadius,
      cityHubActive ? 1 : 0,
    );
  }

  /** Apply preset-scoped chunk & LRU cache limits (no-op if unchanged). */
  applyStreamingBudget(budget: AtlasStreamingPresetBudget): void {
    const prev = this.streamingBudget;
    if (
      prev &&
      prev.presetId === budget.presetId &&
      prev.maxCachedTerrainTiles === budget.maxCachedTerrainTiles &&
      prev.maxCacheBytes === budget.maxCacheBytes &&
      prev.maxTerrainChunks === budget.maxTerrainChunks &&
      prev.maxTerrainLod === budget.maxTerrainLod &&
      prev.terrainChunkResolution === budget.terrainChunkResolution &&
      prev.terrainSplitScreenPx === budget.terrainSplitScreenPx
    ) {
      return;
    }
    this.streamingBudget = budget;
    this.setPresetId(budget.presetId);
    this.tileCache.applyLimits(budget.maxCachedTerrainTiles, budget.maxCacheBytes);
  }

  private markDirtyBounds(
    dirtyWorldBounds: AtlasWorldTerrainBounds | null | undefined,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    const preserveCache = Boolean(opts?.preserveCache);
    this.preserveCacheOnNextSync = preserveCache;
    if (!dirtyWorldBounds || this.chunks.size === 0) {
      this.dirtyChunkInvalidations.clear();
      this.preserveNonDirtyOnRevisionChange = false;
      this.forceFullRemesh = true;
      if (!preserveCache) {
        this.tileCache.invalidateByTerrainSourceKeyNot('__flush_all__');
      }
      return;
    }
    if (!preserveCache) {
      this.tileCache.invalidateByWorldBounds(dirtyWorldBounds, 0.5);
    }
    if (this.forceFullRemesh) return;
    const activeDescs = [...this.chunks.values()].map((c) => c.descriptor);
    const dirtyIds = computeDirtyTerrainChunkIds(activeDescs, dirtyWorldBounds, 0.5);
    for (const id of dirtyIds) {
      this.dirtyChunkInvalidations.add(id);
    }
    if (!preserveCache) {
      this.tileCache.invalidateByChunkIds(dirtyIds);
    }
    this.preserveNonDirtyOnRevisionChange = true;
  }

  setSource(
    source: AtlasWorldHeightfieldSource | null,
    dirtyWorldBounds?: AtlasWorldTerrainBounds | null,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    if (
      !this.catalog &&
      this.source?.revisionKey === source?.revisionKey &&
      Boolean(this.source) === Boolean(source)
    ) {
      return;
    }
    if (source && (this.catalog !== null || this.source)) {
      this.markDirtyBounds(this.catalog !== null ? null : dirtyWorldBounds, opts);
    } else {
      this.dirtyChunkInvalidations.clear();
      this.preserveNonDirtyOnRevisionChange = false;
      this.preserveCacheOnNextSync = false;
      this.forceFullRemesh = false;
    }
    this.catalog = null;
    this.regionSources.clear();
    this.source = source;
    if (!source) {
      this.dispose();
    } else {
      if (source.regionId) this.regionSources.set(source.regionId, source);
      this.rebuildHeightTextureFromBounds(source.worldBounds, source.revisionKey, (wx, wz) =>
        sampleWorldHeight(source, wx, wz),
      );
    }
  }

  /**
   * Option A multi-region catalog. Streams per-region chunk plans; evicts GPU resources
   * for regions that leave the active set, and selectively remeshes only chunks intersecting
   * `dirtyWorldBounds` when provided (#1311).
   */
  setCatalog(
    catalog: AtlasTerrainRegionCatalog | null,
    dirtyWorldBounds?: AtlasWorldTerrainBounds | null,
    opts?: { readonly preserveCache?: boolean },
  ): void {
    if (this.catalog?.revisionKey === catalog?.revisionKey && Boolean(this.catalog) === Boolean(catalog)) {
      return;
    }
    if (catalog && (this.catalog || this.source)) {
      this.markDirtyBounds(this.catalog ? dirtyWorldBounds : null, opts);
    } else {
      this.dirtyChunkInvalidations.clear();
      this.preserveNonDirtyOnRevisionChange = false;
      this.preserveCacheOnNextSync = false;
      this.forceFullRemesh = false;
    }
    this.catalog = catalog;
    this.source = null;
    this.regionSources.clear();
    if (!catalog) {
      this.dispose();
      return;
    }
    for (const region of catalog.regions) {
      this.regionSources.set(region.regionId, createRegionHeightfieldSource(region));
    }
    const primary = catalog.regions[0]!;
    const primarySource = this.regionSources.get(primary.regionId)!;
    this.source = primarySource;
    let minX = primarySource.worldBounds.minX;
    let minZ = primarySource.worldBounds.minZ;
    let maxX = primarySource.worldBounds.maxX;
    let maxZ = primarySource.worldBounds.maxZ;
    for (const src of this.regionSources.values()) {
      if (src.worldBounds.minX < minX) minX = src.worldBounds.minX;
      if (src.worldBounds.minZ < minZ) minZ = src.worldBounds.minZ;
      if (src.worldBounds.maxX > maxX) maxX = src.worldBounds.maxX;
      if (src.worldBounds.maxZ > maxZ) maxZ = src.worldBounds.maxZ;
    }
    this.rebuildHeightTextureFromBounds(
      { minX, minZ, maxX, maxZ },
      catalog.revisionKey,
      (wx, wz) => sampleCatalogWorldHeight(catalog, wx, wz),
    );
  }

  getSource(): AtlasWorldHeightfieldSource | null {
    return this.source;
  }

  /** O(1) active terrain revision key for render-path caches without allocating getStats(). */
  getRevisionKey(): string | null {
    return this.catalog?.revisionKey ?? this.source?.revisionKey ?? null;
  }

  getCatalog(): AtlasTerrainRegionCatalog | null {
    return this.catalog;
  }

  /** Lightweight 128×128 normalized heightfield bathymetry texture for organic shoreline water shading. */
  getHeightFieldTexture(): {
    readonly texture: THREE.DataTexture | null;
    readonly minH: number;
    readonly maxH: number;
    readonly waterLevel: number;
    readonly worldMinX: number;
    readonly worldMinZ: number;
    readonly worldExtentX: number;
    readonly worldExtentZ: number;
  } {
    const b = this.heightTexBounds ?? this.source?.worldBounds ?? null;
    const extentX = b ? Math.max(1e-3, b.maxX - b.minX) : 1000;
    const extentZ = b ? Math.max(1e-3, b.maxZ - b.minZ) : 1000;
    return {
      texture: this.heightTex,
      minH: HEIGHT_TEX_MIN,
      maxH: HEIGHT_TEX_MAX,
      waterLevel: this.catalog?.waterLevel ?? this.source?.waterLevel ?? 0,
      worldMinX: b?.minX ?? 0,
      worldMinZ: b?.minZ ?? 0,
      worldExtentX: extentX,
      worldExtentZ: extentZ,
    };
  }

  private rebuildHeightTextureFromBounds(
    bounds: AtlasWorldTerrainBounds,
    revisionKey: string,
    sample: (wx: number, wz: number) => number,
  ): void {
    if (this.heightTex && this.heightTexRevision === revisionKey) return;
    if (this.heightTex) {
      this.heightTex.dispose();
      this.heightTex = null;
    }
    const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1e-3, bounds.maxZ - bounds.minZ);
    const data = new Uint8Array(HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4);
    const invRange = 1 / (HEIGHT_TEX_MAX - HEIGHT_TEX_MIN);
    for (let r = 0; r < HEIGHT_TEX_RES; r += 1) {
      const wz = bounds.minZ + ((r + 0.5) / HEIGHT_TEX_RES) * spanZ;
      for (let c = 0; c < HEIGHT_TEX_RES; c += 1) {
        const wx = bounds.minX + ((c + 0.5) / HEIGHT_TEX_RES) * spanX;
        const h = sample(wx, wz);
        const norm = Math.max(0, Math.min(1, (h - HEIGHT_TEX_MIN) * invRange));
        const byte = Math.round(norm * 255);
        const off = (r * HEIGHT_TEX_RES + c) * 4;
        data[off] = byte;
        data[off + 1] = byte;
        data[off + 2] = byte;
        data[off + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, HEIGHT_TEX_RES, HEIGHT_TEX_RES, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = false;
    tex.needsUpdate = true;
    this.heightTex = tex;
    this.fallbackHeightTexture.value = tex;
    this.fallbackHeightBounds.value.set(bounds.minX, bounds.minZ, spanX, spanZ);
    this.heightTexRevision = revisionKey;
    this.heightTexBounds = bounds;
  }

  private resolveSourceForChunk(desc: AtlasTerrainChunkDescriptor): AtlasWorldHeightfieldSource | null {
    if (desc.regionId) {
      return this.regionSources.get(desc.regionId) ?? this.source;
    }
    return this.source;
  }

  private resolveChunkMaterial(): THREE.Material {
    if (this.enhancedMaterial) return this.enhancedMaterial;
    const base = this.getTerrainMaterial();
    if (base instanceof THREE.MeshStandardMaterial) {
      this.enhancedMaterial = enhanceWorldTerrainMaterial(
        base,
        undefined,
        this.presetId,
        this.terraConaUniforms.active.value > 0.5 ? this.terraConaUniforms : undefined,
      );
      if (this.enhancedMaterial !== base) {
        this.cloneRegistry?.register(base, this.enhancedMaterial);
      }
      return this.enhancedMaterial;
    }
    return base;
  }

  /** Mounted terrain chunk meshes for accurate 3D raycast picking under cursor (Phase A). */
  getChunkMeshes(): readonly THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const node of this.chunks.values()) {
      out.push(node.mesh);
    }
    return out;
  }

  isTerrainHitVisible(object: THREE.Object3D, point: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    const node = this.chunks.get(object.userData.chunkId);
    if (node?.mesh !== object) return !object.name.startsWith('atlas3:terrain-chunk:');
    if (!this.rootGroup.visible || !object.visible) return false;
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

  sampleElevation(worldX: number, worldZ: number): number {
    if (this.catalog) {
      return (
        sampleCatalogWorldHeight(this.catalog, worldX, worldZ) +
        ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP
      );
    }
    if (!this.source) return 0;
    return sampleWorldHeight(this.source, worldX, worldZ) + ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP;
  }

  sync(input: {
    readonly camera: AtlasWorldCameraState;
    readonly viewportPx: { readonly width: number; readonly height: number };
    readonly config?: Partial<AtlasWorldTerrainChunkPlanConfig> & { readonly maxActiveRegions?: number };
    readonly authScopeKey?: string;
    readonly streamingBudget?: AtlasStreamingPresetBudget;
  }): AtlasWorldTerrainChunkPlan | null {
    if (!this.catalog && !this.source) return null;
    if (input.authScopeKey !== undefined) {
      this.setAuthScope(input.authScopeKey);
    }
    if (input.streamingBudget) {
      this.applyStreamingBudget(input.streamingBudget);
    }
    const activeBudget = input.streamingBudget ?? this.streamingBudget;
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
    };
    this.incrementalSyncCount += 1;

    const plan = this.catalog
      ? planMultiRegionTerrainChunks({
          catalog: this.catalog,
          camera: input.camera,
          viewportPx: input.viewportPx,
          config: effectiveConfig,
          maxActiveRegions: effectiveConfig.maxActiveRegions,
        })
      : planWorldTerrainChunks({
          source: this.source!,
          camera: input.camera,
          viewportPx: input.viewportPx,
          config: effectiveConfig,
        });
    this.lastPlan = plan;
    if (this.catalog) {
      this.lastActiveRegionIds = (plan as AtlasMultiRegionTerrainChunkPlan).activeRegionIds;
    } else if (this.source?.regionId) {
      this.lastActiveRegionIds = [this.source.regionId];
    } else {
      this.lastActiveRegionIds = [];
    }

    const planRevision = this.catalog?.revisionKey ?? this.source!.revisionKey;
    const currentAuthScopeKey = this.tileCache.getStats().authScopeKey;
    const wantedIds = new Set(plan.chunks.map((c) => c.chunkId));
    const stitchByChunk = computeChunkEdgeStitchFlags(plan.chunks);
    const keepUnmodifiedChunks = this.preserveNonDirtyOnRevisionChange && !this.forceFullRemesh;
    const preserveCache = this.preserveCacheOnNextSync;
    this.preserveNonDirtyOnRevisionChange = false;
    this.preserveCacheOnNextSync = false;
    this.forceFullRemesh = false;

    for (const [id, node] of [...this.chunks.entries()]) {
      const evicted = !wantedIds.has(id);
      const fullRevisionFlush = node.revisionKey !== planRevision && !keepUnmodifiedChunks;
      const dirtyEvictFlush = this.dirtyChunkInvalidations.has(id) && !preserveCache;
      if (fullRevisionFlush || (evicted && dirtyEvictFlush)) {
        this.disposeChunkNode(node);
        this.chunks.delete(id);
        this.stitchSignatures.delete(id);
      } else if (evicted) {
        this.rootGroup.remove(node.mesh);
        this.disposeChunkMaterial(node);
        this.tileCache.put({
          key: node.cacheKey,
          authScopeKey: currentAuthScopeKey,
          terrainSourceKey: node.revisionKey,
          chunkId: node.chunkId,
          chunkResolution: node.descriptor.resolution,
          geometry: node.geometry,
          worldBounds: node.descriptor.boundsWorld,
        });
        this.chunks.delete(id);
        this.stitchSignatures.delete(id);
      }
    }

    const material = this.resolveChunkMaterial();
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
      const existing = this.chunks.get(desc.chunkId);
      const isDirty = this.dirtyChunkInvalidations.has(desc.chunkId);
      const prevStitchSig = this.stitchSignatures.get(desc.chunkId);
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
          this.rootGroup.remove(existing.mesh);
          this.disposeChunkMaterial(existing);
          this.tileCache.put({
            key: existing.cacheKey,
            authScopeKey: currentAuthScopeKey,
            terrainSourceKey: existing.revisionKey,
            chunkId: existing.chunkId,
            chunkResolution: existing.descriptor.resolution,
            geometry: existing.geometry,
            worldBounds: existing.descriptor.boundsWorld,
          });
        } else {
          this.disposeChunkNode(existing);
        }
        this.chunks.delete(desc.chunkId);
        this.stitchSignatures.delete(desc.chunkId);
      }
      let geometry: THREE.BufferGeometry | null = !isDirty
        ? this.tileCache.take(cacheKey, currentAuthScopeKey)
        : null;
      let triangleCount = 0;
      if (geometry) {
        const idxCount = geometry.getIndex()?.count ?? geometry.getAttribute('position')?.count ?? 0;
        triangleCount = Math.floor(idxCount / 3);
      } else {
        const chunkSource = this.resolveSourceForChunk(desc);
        if (!chunkSource) continue;
        const built = buildTerrainChunkGeometry(chunkSource, desc, stitch);
        geometry = built.geometry;
        triangleCount = built.triangleCount;
      }
      if (isDirty) {
        this.dirtyRemeshCount += 1;
      }
      let fallbackMask: TerrainFallbackMask | null = null;
      let chunkMaterial = material;
      const baseTerrainMaterial = this.getTerrainMaterial();
      if (
        desc.isCoarseBase &&
        desc.lodLevel === 0 &&
        baseTerrainMaterial instanceof THREE.MeshStandardMaterial
      ) {
        fallbackMask = {
          count: { value: 0 },
          unionBounds: { value: new THREE.Vector4(1, 1, -1, -1) },
          bounds: { value: Array.from({ length: MAX_FALLBACK_REFINEMENTS }, () => new THREE.Vector4()) },
          heightTexture: this.fallbackHeightTexture,
          heightBounds: this.fallbackHeightBounds,
        };
        chunkMaterial = enhanceWorldTerrainMaterial(
          baseTerrainMaterial,
          fallbackMask,
          this.presetId,
          this.terraConaUniforms.active.value > 0.5 ? this.terraConaUniforms : undefined,
        );
      }
      const mesh = new THREE.Mesh(geometry, chunkMaterial);
      mesh.castShadow = desc.lodLevel >= 1;
      mesh.receiveShadow = true;
      mesh.name = `atlas3:terrain-chunk:${desc.chunkId}`;
      mesh.userData.chunkId = desc.chunkId;
      mesh.userData.lodLevel = desc.lodLevel;
      mesh.userData.regionId = desc.regionId ?? null;
      mesh.renderOrder = desc.isCoarseBase && desc.lodLevel === 0 ? 0 : 1;
      this.rootGroup.add(mesh);
      this.stitchSignatures.set(desc.chunkId, stitchSig);
      this.chunks.set(desc.chunkId, {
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
    this.syncFallbackMasks();
    this.dirtyChunkInvalidations.clear();

    return plan;
  }

  getStats(): AtlasThreeWorldTerrainStats {
    let totalTriangles = 0;
    for (const node of this.chunks.values()) {
      totalTriangles += node.triangleCount;
    }
    return {
      enabled: Boolean(this.catalog || this.source),
      revisionKey: this.catalog?.revisionKey ?? this.source?.revisionKey ?? null,
      chunkCount: this.chunks.size,
      maxActiveLod: this.lastPlan?.maxActiveLod ?? 0,
      coarseBaseCount: this.lastPlan?.coarseBaseCount ?? 0,
      totalTriangles,
      liveGeometryCount: this.chunks.size,
      incrementalSyncCount: this.incrementalSyncCount,
      dirtyRemeshCount: this.dirtyRemeshCount,
      activeRegionIds: this.lastActiveRegionIds,
      chunks: this.lastPlan?.chunks ?? [],
      cache: this.tileCache.getStats(),
    };
  }

  dispose(): void {
    this.tileCache.dispose();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.preserveCacheOnNextSync = false;
    this.preserveNonDirtyOnRevisionChange = false;
    this.forceFullRemesh = false;
    if (this.heightTex) {
      this.heightTex.dispose();
      this.heightTex = null;
      this.heightTexRevision = '';
      this.heightTexBounds = null;
    }
    this.fallbackHeightTexture.value = null;
    this.terraConaUniforms.map.value = null;
    this.terraConaUniforms.mapReady.value = 0;
    this.terraConaUniforms.active.value = 0;
    this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (this.terraConaTexture) {
      this.terraConaTexture.dispose();
      this.terraConaTexture = null;
    }
    this.terraConaLoadToken += 1;
    this.terraConaLoading = false;
    this.disposeEnhancedMaterial();
    this.lastPlan = null;
    this.lastActiveRegionIds = [];
    this.regionSources.clear();
    this.catalog = null;
    this.source = null;
  }

  private disposeChunkNode(node: TerrainChunkNode): void {
    this.rootGroup.remove(node.mesh);
    node.geometry.dispose();
    this.disposeChunkMaterial(node);
  }

  private disposeChunkMaterial(node: TerrainChunkNode): void {
    if (node.fallbackMask) node.mesh.material.dispose();
  }

  private syncFallbackMasks(): void {
    for (const fallback of this.chunks.values()) {
      const mask = fallback.fallbackMask;
      if (!mask) continue;
      const refinements: TerrainChunkNode[] = [];
      for (const candidate of this.chunks.values()) {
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
}
