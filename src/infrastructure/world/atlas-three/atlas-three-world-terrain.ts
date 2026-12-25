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
  TERRA_CONA_POLITICAL_MAP_SIZE,
  TERRA_CONA_RELIEF_REVISION_KEY,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  buildTerraConaPoliticalMapBuffer,
  type TerraConaMapStyle,
} from '../../../domains/world/auenwelt';
import { blendTerrainVertexColor, terrainColorAt } from './atlas-three-scene';
import { type AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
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
  readonly political: { value: number };
  readonly politicalMap: { value: THREE.DataTexture | null };
  readonly politicalReady: { value: number };
  readonly pbrGrass: { value: THREE.Texture | null };
  readonly pbrForest: { value: THREE.Texture | null };
  readonly pbrSand: { value: THREE.Texture | null };
  readonly pbrRock: { value: THREE.Texture | null };
  readonly pbrSnow: { value: THREE.Texture | null };
  readonly pbrGroundNor: { value: THREE.Texture | null };
  readonly pbrRockNor: { value: THREE.Texture | null };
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

const HEIGHT_TEX_RES = 512;
const HEIGHT_TEX_MIN = -16;
const HEIGHT_TEX_MAX = 72;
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
  if (terraCona) {
    // Pure 3D procedural PBR terrain: drop grass map/normalMap/roughnessMap so vertex biome
    // colors stay uncontaminated (no muddy brown/green tint on snow, sand, rock or meadows!).
    mat.map = null;
    mat.normalMap = null;
    mat.roughnessMap = null;
  }
  mat.roughness = 0.90;
  mat.metalness = 0.0;
  if (!enableDetailShader && !fallbackMask && !terraCona) {
    return mat;
  }
  mat.onBeforeCompile = (shader) => {
    if (terraCona) {
      shader.uniforms.uTerraConaActive = terraCona.active;
      shader.uniforms.uTerraConaSpan = terraCona.span;
      shader.uniforms.uTerraConaCityHub = terraCona.cityHub;
      shader.uniforms.uTerraConaPolitical = terraCona.political;
      shader.uniforms.uTerraConaPoliticalMap = terraCona.politicalMap;
      shader.uniforms.uTerraConaPoliticalReady = terraCona.politicalReady;
      shader.uniforms.uPbrGrass = terraCona.pbrGrass;
      shader.uniforms.uPbrForest = terraCona.pbrForest;
      shader.uniforms.uPbrSand = terraCona.pbrSand;
      shader.uniforms.uPbrRock = terraCona.pbrRock;
      shader.uniforms.uPbrSnow = terraCona.pbrSnow;
      shader.uniforms.uPbrGroundNor = terraCona.pbrGroundNor;
      shader.uniforms.uPbrRockNor = terraCona.pbrRockNor;
      shader.uniforms.uPbrReady = terraCona.pbrReady;
    }
    if (enableDetailShader || terraCona) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 atlasWp = modelMatrix * vec4(transformed, 1.0);
vAtlasWorldPos = atlasWp.xyz;
vAtlasWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
#ifdef USE_COLOR
vAtlasVertColor = color.rgb;
#else
vAtlasVertColor = vec3(1.0);
#endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAtlasWorldPos;
varying vec3 vAtlasWorldNormal;
varying vec3 vAtlasVertColor;
${terraCona ? `uniform float uTerraConaActive;
uniform float uTerraConaSpan;
uniform vec4 uTerraConaCityHub;
uniform float uTerraConaPolitical;
uniform sampler2D uTerraConaPoliticalMap;
uniform float uTerraConaPoliticalReady;
uniform sampler2D uPbrGrass;
uniform sampler2D uPbrForest;
uniform sampler2D uPbrSand;
uniform sampler2D uPbrRock;
uniform sampler2D uPbrSnow;
uniform sampler2D uPbrGroundNor;
uniform sampler2D uPbrRockNor;
uniform float uPbrReady;` : ''}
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
const mat2 ATLAS_ROT = mat2(0.80, 0.60, -0.60, 0.80);
float atlasRotFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    v += a * atlasVNoise(q);
    q = ATLAS_ROT * q * 2.07 + vec2(13.7, -7.3);
    a *= 0.48;
  }
  return v;
}
vec3 sampleDualScale(sampler2D tex, vec2 wp, float freq, float mixFactor) {
  vec3 a = texture2D(tex, wp * freq).rgb;
  vec3 b = texture2D(tex, (ATLAS_ROT * wp) * (freq * 0.43) + vec2(0.37, 0.61)).rgb;
  return mix(a, b, clamp(mixFactor, 0.0, 1.0));
}
vec3 sampleTriplanar(sampler2D tex, vec3 wpos, vec3 wnorm, float freq) {
  vec3 w = pow(abs(wnorm), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-4);
  vec3 sx = texture2D(tex, wpos.zy * freq).rgb;
  vec3 sy = texture2D(tex, wpos.xz * freq).rgb;
  vec3 sz = texture2D(tex, wpos.xy * freq).rgb;
  return sx * w.x + sy * w.y + sz * w.z;
}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  vec2 wp = vAtlasWorldPos.xz;
  float wy = vAtlasWorldPos.y;
  float slopeAmt = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);

  ${!enableDetailShader && terraCona ? `if (uTerraConaActive > 0.5) {
    if (uTerraConaPolitical > 0.5 && uTerraConaPoliticalReady > 0.5) {
      if (wy <= 0.015) {
        diffuseColor.rgb = vec3(0.13, 0.30, 0.44);
      } else if (wp.x >= 0.0 && wp.x <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)} && wp.y >= 0.0 && wp.y <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}) {
        vec2 pUv = (clamp(wp / ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}, 0.0, 1.0) * (${(TERRA_CONA_POLITICAL_MAP_SIZE - 1).toFixed(1)} / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)})) + (0.5 / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)});
        diffuseColor.rgb = texture2D(uTerraConaPoliticalMap, pUv).rgb * (0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0));
      } else {
        float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
        diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
      }
    } else {
      // Lightweight pure 3D biome PBR path for lite preset (no baked 2D map, no fbm loops).
      float coastBandL = 1.0 - smoothstep(0.0, 1.35, wy);
      float cliffMaskL = smoothstep(0.20, 0.46, slopeAmt);
      float isTomarakL = 1.0 - smoothstep(80.0, 125.0, length(wp - vec2(670.0, 362.0)));
      float snowMaskL = smoothstep(26.0, 38.0, wy) * (1.0 - smoothstep(0.26, 0.44, slopeAmt)) * (1.0 - isTomarakL);
      vec3 colL = vAtlasVertColor;
      colL = mix(colL, vec3(0.32, 0.34, 0.34), cliffMaskL * 0.72);
      colL = mix(colL, vec3(0.11, 0.10, 0.095), isTomarakL * smoothstep(10.0, 26.0, wy) * 0.96);
      colL = mix(colL, vec3(0.84, 0.89, 0.94), snowMaskL * 0.88);
      colL = mix(colL, vec3(0.68, 0.58, 0.38), coastBandL * 0.55 * step(-0.05, wy));
      diffuseColor.rgb = colL;
    }
  }` : enableDetailShader ? `
  ${terraCona ? `if (uTerraConaActive > 0.5 && uTerraConaPolitical > 0.5 && uTerraConaPoliticalReady > 0.5) {
    if (wy <= 0.015) {
      diffuseColor.rgb = vec3(0.13, 0.30, 0.44);
    } else if (wp.x >= 0.0 && wp.x <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)} && wp.y >= 0.0 && wp.y <= ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}) {
      vec2 pUv = (clamp(wp / ${TERRA_CONA_RELIEF_WORLD_EXTENT.toFixed(1)}, 0.0, 1.0) * (${(TERRA_CONA_POLITICAL_MAP_SIZE - 1).toFixed(1)} / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)})) + (0.5 / ${TERRA_CONA_POLITICAL_MAP_SIZE.toFixed(1)});
      vec3 polCol = texture2D(uTerraConaPoliticalMap, pUv).rgb;
      float hill = 0.86 + 0.14 * clamp(vAtlasWorldNormal.y, 0.0, 1.0);
      diffuseColor.rgb = polCol * hill;
    } else {
      float inkEdge = 1.0 - smoothstep(0.0, 1.6, wy);
      diffuseColor.rgb = mix(vec3(0.56, 0.52, 0.39), vec3(0.08, 0.13, 0.19), inkEdge * 0.68);
    }
  } else` : ""}
  {
  // Rotated domain-warped multi-scale FBM: ZERO square tile repetition at ANY zoom level!
  vec2 warp = vec2(atlasVNoise(wp * 0.019 + vec2(1.3, 4.7)), atlasVNoise(wp * 0.019 + vec2(6.2, -3.1))) - 0.5;
  vec2 wpW = wp + warp * 18.0;
  float macro = atlasRotFbm(wpW * 0.012 + vec2(3.7, -2.1));
  float mid = atlasRotFbm(ATLAS_ROT * wpW * 0.078 + vec2(-5.2, 8.4));
  float micro = atlasRotFbm(ATLAS_ROT * wp * 0.82 + warp * 2.2);
  ${terraCona ? `if (uTerraConaActive > 0.5) {
    // Pure 3D PBR Terra Cona terrain driven by exact LINEAR vertex biome colors (ZERO grass map tint!)
    if (wy <= -0.05) {
      diffuseColor.rgb = vec3(0.02, 0.11, 0.18) * (0.86 + 0.18 * macro);
    } else {
      float fine = atlasVNoise(ATLAS_ROT * wp * 3.8 + vec2(-3.1, 7.2));
      float fbmMed = mid;
      float fbmFine = micro;
      float fbmMacro = macro;

      // Exact linear-space biome classification from raw vertex color (sRGB->linear converted by Three.js)
      vec3 vCol = vAtlasVertColor;
      float vLum = dot(vCol, vec3(0.299, 0.587, 0.114));
      float vChroma = max(vCol.r, max(vCol.g, vCol.b)) - min(vCol.r, min(vCol.g, vCol.b));

      float isForest = smoothstep(0.005, 0.055, vCol.g - max(vCol.r, vCol.b)) * (1.0 - smoothstep(0.14, 0.28, vLum));
      float isMeadow = smoothstep(0.015, 0.10, vCol.g - max(vCol.r * 0.95, vCol.b)) * smoothstep(0.12, 0.28, vLum);
      float isSand = smoothstep(0.04, 0.22, vCol.r - vCol.b) * smoothstep(0.20, 0.44, vCol.g) * smoothstep(0.28, 0.50, vLum);
      float isSoil = smoothstep(0.04, 0.16, vCol.r - vCol.b) * (1.0 - smoothstep(0.20, 0.38, vLum));
      float isSwamp = smoothstep(0.005, 0.05, vCol.g - vCol.b) * (1.0 - smoothstep(0.09, 0.18, vLum)) * (1.0 - smoothstep(3.0, 10.0, wy));
      float isPaintedRock = (1.0 - smoothstep(0.03, 0.09, vChroma)) * smoothstep(0.15, 0.22, vLum) * (1.0 - smoothstep(0.30, 0.42, vLum));
      float isCliff = smoothstep(0.13, 0.34, slopeAmt);
      float isRock = clamp(max(isCliff + smoothstep(18.0, 28.0, wy) * 0.72, isPaintedRock), 0.0, 1.0);

      // Dark volcanic rock detection + radial Tomarak massif mask precede snow so Tomarak Vulkangebirge stays craggy basalt/ash
      float isDarkVolc = isSoil * (1.0 - smoothstep(0.14, 0.26, vLum));
      float isTomarak = 1.0 - smoothstep(80.0, 125.0, length(wp - vec2(670.0, 362.0)));
      float isVolcZone = clamp(max(isDarkVolc, isTomarak), 0.0, 1.0);

      // Sharp alpine peaks with ridged noise breakup (zero smooth white pillows, zero snow on Tomarak volcano!)
      float snowNoise = fbmMacro * 0.58 + fbmMed * 0.42;
      float altSnow = smoothstep(26.0, 36.0, wy + (snowNoise - 0.5) * 9.0) * (1.0 - smoothstep(0.24, 0.44, slopeAmt)) * (1.0 - isVolcZone);
      float isPaintedSnow = smoothstep(0.58, 0.76, vLum) * (1.0 - smoothstep(0.08, 0.18, vChroma));
      float isSnow = clamp(max(altSnow, isPaintedSnow * (1.0 - isVolcZone)), 0.0, 1.0) * (1.0 - isVolcZone);

      // Lush, rich, high-contrast procedural PBR surfaces (linear space)
      vec3 meadowDark = vec3(0.075, 0.205, 0.042);
      vec3 meadowSun = vec3(0.215, 0.385, 0.088);
      vec3 grassPbr = mix(meadowDark, meadowSun, smoothstep(0.20, 0.80, fbmMed * 0.56 + fbmMacro * 0.44));
      grassPbr = mix(grassPbr, vec3(0.275, 0.435, 0.105), smoothstep(0.54, 0.88, micro) * 0.34);

      vec3 forestPbr = mix(vec3(0.028, 0.098, 0.024), vec3(0.078, 0.185, 0.044), fbmMed * 0.60 + fine * 0.40);
      vec3 soilPbr = mix(vec3(0.17, 0.105, 0.052), vec3(0.31, 0.20, 0.105), fbmMed * 0.55 + fbmFine * 0.45);
      vec3 swampPbr = mix(vec3(0.06, 0.085, 0.042), vec3(0.12, 0.145, 0.072), fbmMed * 0.6 + micro * 0.4);

      float duneWave = 0.5 + 0.5 * sin(wp.x * 0.32 + wp.y * 0.14 + fbmMacro * 5.8);
      vec3 sandPbr = mix(vec3(0.50, 0.37, 0.17), vec3(0.72, 0.57, 0.30), duneWave * 0.48 + fbmFine * 0.52);
      vec3 beachSand = vec3(0.62, 0.53, 0.34) * (0.88 + 0.20 * micro);

      // Triplanar-style subtle stone strata for vertical bay cliffs & steep peaks
      float cliffFbm = atlasVNoise(vec2((wp.x + wp.y) * 0.14, wy * 0.42));
      float strata = 0.84 + 0.18 * sin(wy * 0.95 + cliffFbm * 4.8);
      vec3 alpineRock = vec3(0.26, 0.27, 0.275) * strata * (0.80 + 0.38 * fbmFine);
      vec3 darkBasalt = vec3(0.09, 0.082, 0.078) * strata * (0.78 + 0.40 * fbmFine);
      vec3 rockPbr = mix(alpineRock, darkBasalt, clamp(isVolcZone * 0.92, 0.0, 0.95));
      vec3 snowPbr = vec3(0.78, 0.84, 0.90) * (0.90 + 0.16 * fbmFine);

      float sandBand = (1.0 - smoothstep(0.0, 1.35, wy)) * (1.0 - smoothstep(0.26, 0.48, slopeAmt));
      if (uPbrReady > 0.5 && wy > -0.35) {
        float dualMix = smoothstep(0.22, 0.78, fbmMacro);
        if (isRock < 0.96 && isSnow < 0.96) {
          vec3 grassTex = sampleDualScale(uPbrGrass, wp, 0.085, dualMix);
          grassPbr = mix(grassPbr, grassTex * vec3(0.86, 1.02, 0.74), 0.68);
        }
        if (isForest > 0.01) {
          vec3 forestTex = sampleDualScale(uPbrForest, wp, 0.11, dualMix);
          forestPbr = mix(forestPbr, forestTex * vec3(0.58, 0.76, 0.50), 0.70);
        }
        if (isSand > 0.01 || sandBand > 0.01) {
          vec3 sandTex = sampleDualScale(uPbrSand, wp, 0.075, dualMix);
          sandPbr = mix(sandPbr, sandTex * vec3(1.06, 0.96, 0.78), 0.72);
          beachSand = mix(beachSand, sandTex * vec3(1.02, 0.96, 0.84), 0.64);
        }
        if (isRock > 0.01) {
          vec3 rockTri = sampleTriplanar(uPbrRock, vAtlasWorldPos, vAtlasWorldNormal, 0.13);
          vec3 rockTriLit = rockTri * strata * (0.88 + 0.24 * fbmFine);
          rockPbr = mix(rockTriLit, rockTriLit * vec3(0.38, 0.35, 0.34), clamp(isVolcZone * 0.92, 0.0, 0.95));
        }
        if (isSnow > 0.01) {
          vec3 snowTex = sampleDualScale(uPbrSnow, wp, 0.065, dualMix);
          snowPbr = mix(snowPbr, snowTex * vec3(0.95, 0.99, 1.04), 0.70);
        }
      }

      vec3 pbrGround = grassPbr;
      pbrGround = mix(pbrGround, forestPbr, clamp(isForest * 0.92, 0.0, 0.95));
      pbrGround = mix(pbrGround, soilPbr, clamp(isSoil * 0.85, 0.0, 0.90));
      pbrGround = mix(pbrGround, swampPbr, clamp(isSwamp * 0.72, 0.0, 0.78));
      pbrGround = mix(pbrGround, grassPbr, clamp(isMeadow * 0.75, 0.0, 0.80));
      pbrGround = mix(pbrGround, sandPbr, clamp(isSand * 0.94, 0.0, 0.96));
      pbrGround = mix(pbrGround, rockPbr, isRock * 0.92);
      pbrGround = mix(pbrGround, snowPbr, isSnow * 0.94);

      // Warm damp sandy shore meeting the ONE animated 3D ocean cleanly
      pbrGround = mix(pbrGround, beachSand, sandBand * 0.76);

      // Break up residual biome transitions smoothly in world space (suppressed on Tomarak basalt so painted snow doesn't bleed white)
      pbrGround = mix(pbrGround, vCol * (0.92 + 0.16 * (fbmFine - 0.5)), 0.18 * (1.0 - isVolcZone));

      // Soft organic stone-cobble / earth blend inside the nearest visible capital hub
      if (uTerraConaCityHub.w > 0.5) {
        float cityDist = length(wp - uTerraConaCityHub.xy);
        float hubR = max(uTerraConaCityHub.z, 0.001);
        float cityMask = 1.0 - smoothstep(hubR * 0.34, hubR * 0.94, cityDist);
        float cobbleGrain = atlasVNoise(wp * 2.4) * 0.5 + atlasVNoise(ATLAS_ROT * wp * 5.2) * 0.5;
        vec3 cobbleCol = mix(vec3(0.22, 0.19, 0.14), vec3(0.32, 0.28, 0.22), cobbleGrain);
        vec3 earthCol = mix(vec3(0.20, 0.16, 0.09), vec3(0.11, 0.18, 0.06), smoothstep(0.25, 0.78, fbmMed));
        pbrGround = mix(pbrGround, mix(earthCol, cobbleCol, cityMask * 0.65), cityMask * 0.44 * (1.0 - isRock));
      }

      // Subtle biome-tinted atmospheric haze (#1429 #10 light) for oblique/close views only
      float hazeDist = length(vAtlasWorldPos.xz - cameraPosition.xz);
      float hazeAmt = smoothstep(uTerraConaSpan * 1.15, uTerraConaSpan * 3.4, hazeDist)
        * (1.0 - smoothstep(260.0, 620.0, uTerraConaSpan)) * 0.26;
      vec3 coolMist = vec3(0.58, 0.69, 0.76);
      vec3 warmDust = vec3(0.76, 0.68, 0.54);
      vec3 hazeCol = mix(coolMist, warmDust, clamp(isSand + isSoil * 0.6, 0.0, 1.0));
      pbrGround = mix(pbrGround, hazeCol, hazeAmt);

      diffuseColor.rgb = pbrGround * (0.92 + 0.16 * (fine - 0.5) + 0.10 * (mid - 0.5));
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
  }
  }` : ''}
}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
${enableDetailShader && terraCona ? `{
  if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5 && vAtlasWorldPos.y > -0.05) {
    vec2 nWp = vAtlasWorldPos.xz;
    float slopeN = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
    float distFadeN = mix(1.0, 0.25, smoothstep(120.0, 480.0, uTerraConaSpan));
    vec3 worldPerturb;
    if (uPbrReady > 0.5) {
      float rockMaskN = smoothstep(0.12, 0.34, slopeN);
      vec3 gNor = vec3(0.0, 0.0, 1.0);
      if (rockMaskN < 0.98) {
        gNor = sampleDualScale(uPbrGroundNor, nWp, 0.085, 0.5) * 2.0 - 1.0;
      }
      vec3 rNor = vec3(0.0, 0.0, 1.0);
      if (rockMaskN > 0.02) {
        rNor = sampleTriplanar(uPbrRockNor, vAtlasWorldPos, vAtlasWorldNormal, 0.13) * 2.0 - 1.0;
      }
      vec3 mixedNor = mix(gNor, rNor, rockMaskN);
      float bumpStr = mix(0.42, 0.92, rockMaskN) * distFadeN;
      worldPerturb = vec3(mixedNor.x * bumpStr, mixedNor.y * bumpStr * 0.25, mixedNor.z * bumpStr);
    } else {
      float epsN = 0.45;
      float h0 = atlasVNoise(ATLAS_ROT * nWp * 0.55) * 0.65 + atlasVNoise(nWp * 1.9) * 0.35;
      float hx = atlasVNoise(ATLAS_ROT * (nWp + vec2(epsN, 0.0)) * 0.55) * 0.65 + atlasVNoise((nWp + vec2(epsN, 0.0)) * 1.9) * 0.35;
      float hz = atlasVNoise(ATLAS_ROT * (nWp + vec2(0.0, epsN)) * 0.55) * 0.65 + atlasVNoise((nWp + vec2(0.0, epsN)) * 1.9) * 0.35;
      float bumpStr = mix(0.18, 0.55, smoothstep(0.08, 0.35, slopeN)) * distFadeN;
      worldPerturb = vec3((h0 - hx) * bumpStr, 0.0, (h0 - hz) * bumpStr);
    }
    normal = normalize(normal + mat3(viewMatrix) * worldPerturb);
  }
}` : ''}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
{
  ${terraCona ? 'if (uTerraConaActive > 0.5 && uTerraConaPolitical < 0.5) {' : ''}
  float wyR = vAtlasWorldPos.y;
  float slopeR = 1.0 - clamp(vAtlasWorldNormal.y, 0.0, 1.0);
  float wetShore = 1.0 - smoothstep(-0.2, 0.95, wyR);
  float rockR = smoothstep(0.14, 0.36, slopeR + max(0.0, wyR - 16.0) * 0.014);
  float isTomarakR = 1.0 - smoothstep(80.0, 125.0, length(vAtlasWorldPos.xz - vec2(670.0, 362.0)));
  float snowR = smoothstep(26.0, 36.0, wyR) * (1.0 - smoothstep(0.28, 0.48, slopeR)) * (1.0 - isTomarakR);
  float microRough = 0.0;
  ${enableDetailShader && terraCona ? 'if (uPbrReady > 0.5 && wyR > -0.35) { microRough = length(texture2D(uPbrGroundNor, vAtlasWorldPos.xz * 0.085).xy - vec2(0.5)) * 0.34 - 0.04; }' : ''}
  roughnessFactor = clamp(mix(0.90, 0.72, rockR) + microRough, 0.22, 0.98);
  roughnessFactor = mix(roughnessFactor, 0.44, snowR);
  roughnessFactor = mix(roughnessFactor, 0.24, wetShore * 0.74);
  ${terraCona ? '} else if (uTerraConaActive > 0.5) { roughnessFactor = 0.96; }' : ''}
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
    `${enableDetailShader ? 'atlas-world-terrain-triscale' : 'atlas-world-terrain-lite'}${fallbackMask ? '-masked' : ''}${terraCona ? '-tc' : ''}-v10`;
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
  private lastDirtyBounds: {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null = null;
  private preserveNonDirtyOnRevisionChange = false;
  private preserveCacheOnNextSync = false;
  private forceFullRemesh = false;
  private enhancedMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly fallbackHeightTexture = { value: null as THREE.DataTexture | null };
  private readonly fallbackHeightBounds = { value: new THREE.Vector4() };
  private readonly placeholderWhiteTex = createPlaceholder1x1Texture(255, 255, 255, true);
  private readonly placeholderNormalTex = createPlaceholder1x1Texture(128, 128, 255, false);
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private pbrMapsRequested = false;
  private disposed = false;
  private readonly terraConaUniforms: TerraConaTerrainUniforms = {
    active: { value: 0 },
    map: { value: null },
    mapReady: { value: 0 },
    span: { value: 1200 },
    cityHub: { value: new THREE.Vector4(0, 0, 0, 0) },
    political: { value: 0 },
    politicalMap: { value: null },
    politicalReady: { value: 0 },
    pbrGrass: { value: this.placeholderWhiteTex },
    pbrForest: { value: this.placeholderWhiteTex },
    pbrSand: { value: this.placeholderWhiteTex },
    pbrRock: { value: this.placeholderWhiteTex },
    pbrSnow: { value: this.placeholderWhiteTex },
    pbrGroundNor: { value: this.placeholderNormalTex },
    pbrRockNor: { value: this.placeholderNormalTex },
    pbrReady: { value: 0 },
  };
  private terraConaTexture: THREE.Texture | null = null;
  private terraConaPoliticalTex: THREE.DataTexture | null = null;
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
    this.lastDirtyBounds = null;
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
    this.lastDirtyBounds = null;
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
    this.lastDirtyBounds = null;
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
    if (this.terraConaPoliticalTex) {
      this.terraConaPoliticalTex.needsUpdate = true;
    }
  }

  hasTerraConaTexture(): boolean {
    return this.terraConaPoliticalTex !== null || this.terraConaUniforms.mapReady.value > 0.5;
  }

  private ensureTerraConaPoliticalTexture(): void {
    if (this.terraConaPoliticalTex) return;
    const buf = buildTerraConaPoliticalMapBuffer();
    const copy = new Uint8Array(buf.data);
    const tex = new THREE.DataTexture(copy, buf.width, buf.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    this.terraConaPoliticalTex = tex;
    this.terraConaUniforms.politicalMap.value = tex;
    this.terraConaUniforms.politicalReady.value = 1;
  }

  /** Toggle Terra Cona surface instantaneously between political `Karte` and 3D PBR `Satellit`. */
  setTerraConaMapStyle(style: TerraConaMapStyle): void {
    const isPolitical = style === 'political';
    if (isPolitical) {
      this.ensureTerraConaPoliticalTexture();
    }
    this.terraConaUniforms.political.value = isPolitical ? 1 : 0;
  }

  private ensureTerraConaPbrMaps(onReady?: () => void): void {
    if (this.pbrMapsRequested) return;
    if (!resolveAtlasMaterialQualityTier(this.presetId).enableTerrainDetailShader) return;
    this.pbrMapsRequested = true;
    const kinds = ['grass', 'forest', 'sand', 'rock', 'snow'] as const;
    let remaining = kinds.length;
    const token = this.terraConaLoadToken;
    const markReady = (): void => {
      if (this.disposed || token !== this.terraConaLoadToken) return;
      remaining -= 1;
      if (remaining <= 0) {
        this.terraConaUniforms.pbrReady.value = 1;
        onReady?.();
      }
    };
    const grass = this.pbrMapCache.loadSet('grass', markReady);
    const forest = this.pbrMapCache.loadSet('forest', markReady);
    const sand = this.pbrMapCache.loadSet('sand', markReady);
    const rock = this.pbrMapCache.loadSet('rock', markReady);
    const snow = this.pbrMapCache.loadSet('snow', markReady);
    if (!grass || !forest || !sand || !rock || !snow) return;
    this.terraConaUniforms.pbrGrass.value = grass.diff;
    this.terraConaUniforms.pbrForest.value = forest.diff;
    this.terraConaUniforms.pbrSand.value = sand.diff;
    this.terraConaUniforms.pbrRock.value = rock.diff;
    this.terraConaUniforms.pbrSnow.value = snow.diff;
    this.terraConaUniforms.pbrGroundNor.value = grass.nor;
    this.terraConaUniforms.pbrRockNor.value = rock.nor;
  }

  /** Activate or disable the unified Terra Cona 3D relief + political atlas shader. */
  setTerraConaEnabled(enabled: boolean, onTextureReady?: () => void): void {
    const prevActive = this.terraConaUniforms.active.value > 0.5;
    this.terraConaUniforms.active.value = enabled ? 1 : 0;
    if (prevActive !== enabled) {
      this.invalidateMaterial();
    }
    if (!enabled) {
      this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
      this.terraConaUniforms.political.value = 0;
      return;
    }
    this.ensureTerraConaPoliticalTexture();
    this.ensureTerraConaPbrMaps(onTextureReady);
    this.terraConaUniforms.mapReady.value = 1;
    onTextureReady?.();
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
    const prevRevKey = this.catalog?.revisionKey ?? this.source?.revisionKey ?? '';
    if (source && (this.catalog !== null || this.source)) {
      const effectiveDirty = this.catalog !== null ? null : dirtyWorldBounds;
      this.markDirtyBounds(effectiveDirty, opts);
      this.lastDirtyBounds =
        effectiveDirty && !this.forceFullRemesh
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
      this.dirtyChunkInvalidations.clear();
      this.lastDirtyBounds = null;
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
    const prevRevKey = this.catalog?.revisionKey ?? this.source?.revisionKey ?? '';
    if (catalog && (this.catalog || this.source)) {
      const effectiveDirty = this.catalog ? dirtyWorldBounds : null;
      this.markDirtyBounds(effectiveDirty, opts);
      this.lastDirtyBounds =
        effectiveDirty && !this.forceFullRemesh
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
      this.dirtyChunkInvalidations.clear();
      this.lastDirtyBounds = null;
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

  /** Last incremental dirty world rect associated with the current revisionKey (null on full reset). */
  getLastDirtyBounds(): {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null {
    return this.lastDirtyBounds ? { ...this.lastDirtyBounds } : null;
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
    const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1e-3, bounds.maxZ - bounds.minZ);
    const texExists =
      this.heightTex &&
      this.heightTex.image.data instanceof Uint8Array &&
      this.heightTex.image.data.length === HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4;
    const data = texExists
      ? (this.heightTex!.image.data as Uint8Array)
      : new Uint8Array(HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4);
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
    if (texExists) {
      this.heightTex!.needsUpdate = true;
      this.fallbackHeightTexture.value = this.heightTex;
      this.heightTexRevision = revisionKey;
      this.heightTexBounds = bounds;
      this.fallbackHeightBounds.value.set(bounds.minX, bounds.minZ, spanX, spanZ);
      return;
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
        const enhancedL0 = enhanceWorldTerrainMaterial(
          baseTerrainMaterial,
          fallbackMask,
          this.presetId,
          this.terraConaUniforms.active.value > 0.5 ? this.terraConaUniforms : undefined,
        );
        if (enhancedL0 !== baseTerrainMaterial) {
          this.cloneRegistry?.register(baseTerrainMaterial, enhancedL0);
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

  releaseSceneResources(): void {
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.lastDirtyBounds = null;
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
    this.terraConaLoadToken += 1;
    this.terraConaLoading = false;
    this.terraConaUniforms.political.value = 0;
    this.terraConaUniforms.politicalMap.value = null;
    this.terraConaUniforms.politicalReady.value = 0;
    this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (this.terraConaTexture) {
      this.terraConaTexture.dispose();
      this.terraConaTexture = null;
    }
    if (this.terraConaPoliticalTex) {
      this.terraConaPoliticalTex.dispose();
      this.terraConaPoliticalTex = null;
    }
    this.lastPlan = null;
    this.lastActiveRegionIds = [];
    this.regionSources.clear();
    this.terraConaUniforms.pbrReady.value = 0;
    this.pbrMapsRequested = false;
    this.disposeEnhancedMaterial();
    this.catalog = null;
    this.source = null;
  }

  dispose(): void {
    this.disposed = true;
    this.tileCache.dispose();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.lastDirtyBounds = null;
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
    this.terraConaUniforms.political.value = 0;
    this.terraConaUniforms.politicalMap.value = null;
    this.terraConaUniforms.politicalReady.value = 0;
    this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
    if (this.terraConaTexture) {
      this.terraConaTexture.dispose();
      this.terraConaTexture = null;
    }
    if (this.terraConaPoliticalTex) {
      this.terraConaPoliticalTex.dispose();
      this.terraConaPoliticalTex = null;
    }
    this.pbrMapCache.dispose();
    this.placeholderWhiteTex.dispose();
    this.placeholderNormalTex.dispose();
    this.terraConaUniforms.pbrReady.value = 0;
    this.pbrMapsRequested = false;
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
    if (node.fallbackMask) {
      if (node.mesh.material instanceof THREE.MeshStandardMaterial) {
        this.cloneRegistry?.unregister(node.mesh.material);
      }
      node.mesh.material.dispose();
    }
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
