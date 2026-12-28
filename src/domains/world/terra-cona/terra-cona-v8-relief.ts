/**
 * terra-cona-v8-relief — Deterministic 256x256 3D heightfield, land mask & canonical
 * biome grid projected at true 1.281:1 landscape proportions (`1550×1210 wu`, `z ∈ [170..1380]`).
 * Location: src/domains/world/terra-cona/terra-cona-v8-relief.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Regenerate with: `python3 scripts/generate-terra-cona-v8-relief.py`
 */
import {
  emptyAtlasHeightfield,
  heightfieldContentFingerprint,
  sampleHeightfield,
  type AtlasHeightfield,
} from '../atlas/atlas-heightfield';
import {
  ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
} from '../atlas/atlas-world-terrain-chunks';
import { TERRA_CONA_WORLD_SCALE, applyTerraConaHydrologyElevation } from './terra-cona-hydrology';
import { applyTerraConaVolcanoRelief } from './terra-cona-volcano-relief';
import {
  TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION,
  migrateLegacyTerraConaHeightfield,
} from './terra-cona-heightfield-migration';
import { TERRA_CONA_BIOME_BYTES_BASE64, TERRA_CONA_RELIEF_BYTES_BASE64 } from './terra-cona-v8-relief-data';

export { TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION, TERRA_CONA_WORLD_SCALE };

export const TERRA_CONA_RELIEF_GRID_SIZE = 256 as const;
export const TERRA_CONA_DELTA_GRID_SIZE = 128 as const;
export const TERRA_CONA_RELIEF_WORLD_EXTENT = 1550 as const;
export const TERRA_CONA_RELIEF_CELL_SIZE = TERRA_CONA_RELIEF_WORLD_EXTENT / (TERRA_CONA_RELIEF_GRID_SIZE - 1);
export const TERRA_CONA_RELIEF_WATER_LEVEL = 0 as const;
export const TERRA_CONA_RELIEF_WATER_BYTE = 25 as const;
export const TERRA_CONA_RELIEF_REVISION_KEY = 'terra-cona-v8-relief-6' as const;

export const TERRA_CONA_WORLD_BOUNDS: AtlasWorldTerrainBounds = {
  minX: -1450,
  minZ: -1450,
  maxX: 3000,
  maxZ: 3000,
} as const;
export const TERRA_CONA_WORLD_SPAN_EXTENT = 4450 as const;
export const TERRA_CONA_DEFAULT_OCEAN_ELEVATION = -10 as const;

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

let cachedBytes: Uint8Array | null = null;
let cachedBiomeBytes: Uint8Array | null = null;
let cachedHeightsF32: Float32Array | null = null;
let cachedHeights: number[] | null = null;
let cachedDefaultSource: AtlasWorldHeightfieldSource | null = null;

function byteToElevationWu(byte: number): number {
  if (byte < TERRA_CONA_RELIEF_WATER_BYTE) {
    return (byte - TERRA_CONA_RELIEF_WATER_BYTE) * 0.5;
  }
  if (byte === TERRA_CONA_RELIEF_WATER_BYTE) return 0;
  return (byte - TERRA_CONA_RELIEF_WATER_BYTE) * 0.22;
}

function reliefBytes(): Uint8Array {
  if (!cachedBytes) cachedBytes = decodeBase64(TERRA_CONA_RELIEF_BYTES_BASE64);
  return cachedBytes;
}

function biomeBytes(): Uint8Array {
  if (!cachedBiomeBytes) cachedBiomeBytes = decodeBase64(TERRA_CONA_BIOME_BYTES_BASE64);
  return cachedBiomeBytes;
}

function ensureReliefHeightsF32(): Float32Array {
  if (!cachedHeightsF32) {
    const bytes = reliefBytes();
    const out = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) out[i] = byteToElevationWu(bytes[i]!);
    cachedHeightsF32 = out;
  }
  return cachedHeightsF32;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function fastCoastWave(x: number, z: number): number {
  const sx = x / TERRA_CONA_WORLD_SCALE;
  const sz = z / TERRA_CONA_WORLD_SCALE;
  return (
    Math.sin(sx * 0.13 + sz * 0.087) * 0.22 +
    Math.cos(sx * 0.21 - sz * 0.173) * 0.14 +
    Math.sin(sx * 0.37 + sz * 0.29) * 0.06
  );
}

function mountainRidgeBoost(baseElev: number, x: number, z: number): number {
  if (baseElev <= 9.5) return 0;
  const sx = x / TERRA_CONA_WORLD_SCALE;
  const sz = z / TERRA_CONA_WORLD_SCALE;
  const maskT = Math.min(1, (baseElev - 9.5) / 14.0);
  const mask = maskT * maskT * (3 - 2 * maskT);
  const r1 = 1 - Math.abs(Math.sin(sx * 0.052 + Math.cos(sz * 0.041) * 1.15));
  const r2 = 1 - Math.abs(Math.sin(sz * 0.094 - sx * 0.073 + r1 * 1.1));
  const r3 = 1 - Math.abs(Math.cos((sx + sz) * 0.145 - r2 * 0.8));
  const ridge = r1 * r1 * 0.56 + r2 * r2 * 0.30 + r3 * r3 * 0.14;
  return mask * (6.0 + ridge * 21.0 + (baseElev - 9.5) * 0.38) * 1.12;
}

export function terraConaReliefHeights(): readonly number[] {
  if (!cachedHeights) {
    const f32 = ensureReliefHeightsF32();
    const out = new Array<number>(f32.length);
    for (let i = 0; i < f32.length; i += 1) out[i] = f32[i]!;
    cachedHeights = out;
  }
  return cachedHeights;
}

export function sampleTerraConaReliefElevation(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return -12;
  const max = TERRA_CONA_RELIEF_GRID_SIZE - 1;
  const s = TERRA_CONA_RELIEF_GRID_SIZE;
  const gx = Math.max(0, Math.min(max, (x / TERRA_CONA_RELIEF_WORLD_EXTENT) * max));
  const gz = Math.max(0, Math.min(max, (z / TERRA_CONA_RELIEF_WORLD_EXTENT) * max));
  const c1 = Math.floor(gx);
  const r1 = Math.floor(gz);
  const tx = gx - c1;
  const tz = gz - r1;
  const h = ensureReliefHeightsF32();
  const c0 = c1 > 0 ? c1 - 1 : 0;
  const c2 = c1 < max ? c1 + 1 : max;
  const c3 = c1 + 2 <= max ? c1 + 2 : max;
  const r0 = r1 > 0 ? r1 - 1 : 0;
  const r2 = r1 < max ? r1 + 1 : max;
  const r3 = r1 + 2 <= max ? r1 + 2 : max;
  const o0 = r0 * s;
  const o1 = r1 * s;
  const o2 = r2 * s;
  const o3 = r3 * s;
  const v0 = catmullRom(h[o0 + c0]!, h[o0 + c1]!, h[o0 + c2]!, h[o0 + c3]!, tx);
  const v1 = catmullRom(h[o1 + c0]!, h[o1 + c1]!, h[o1 + c2]!, h[o1 + c3]!, tx);
  const v2 = catmullRom(h[o2 + c0]!, h[o2 + c1]!, h[o2 + c2]!, h[o2 + c3]!, tx);
  const v3 = catmullRom(h[o3 + c0]!, h[o3 + c1]!, h[o3 + c2]!, h[o3 + c3]!, tx);
  let elev = catmullRom(v0, v1, v2, v3, tz);
  if (elev > -2.5 && elev < 3.5) {
    const shoreAmt = 1 - Math.min(1, Math.abs(elev) / 3.0);
    elev += fastCoastWave(x, z) * shoreAmt;
  }
  elev += mountainRidgeBoost(elev, x, z);
  return Math.max(-12.0, applyTerraConaVolcanoRelief(applyTerraConaHydrologyElevation(elev, x, z), x, z));
}

export function sampleTerraConaBaseElevation(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return TERRA_CONA_DEFAULT_OCEAN_ELEVATION;
  if (x < 0 || x > TERRA_CONA_RELIEF_WORLD_EXTENT || z < 0 || z > TERRA_CONA_RELIEF_WORLD_EXTENT) {
    return TERRA_CONA_DEFAULT_OCEAN_ELEVATION;
  }
  const edge = Math.min(x, TERRA_CONA_RELIEF_WORLD_EXTENT - x, z, TERRA_CONA_RELIEF_WORLD_EXTENT - z);
  const core = sampleTerraConaReliefElevation(x, z);
  const edgeFadeWu = 24 * TERRA_CONA_WORLD_SCALE;
  if (edge >= edgeFadeWu) return core;
  const t = Math.max(0, Math.min(1, edge / edgeFadeWu));
  const s = t * t * (3 - 2 * t);
  return TERRA_CONA_DEFAULT_OCEAN_ELEVATION * (1 - s) + core * s;
}

export function sampleTerraConaCanonicalBiomeCode(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 1;
  if (x < 0 || x > TERRA_CONA_RELIEF_WORLD_EXTENT || z < 0 || z > TERRA_CONA_RELIEF_WORLD_EXTENT) {
    return 1;
  }
  const max = TERRA_CONA_RELIEF_GRID_SIZE - 1;
  const col = Math.max(0, Math.min(max, Math.round((x / TERRA_CONA_RELIEF_WORLD_EXTENT) * max)));
  const row = Math.max(0, Math.min(max, Math.round((z / TERRA_CONA_RELIEF_WORLD_EXTENT) * max)));
  const code = biomeBytes()[row * TERRA_CONA_RELIEF_GRID_SIZE + col] ?? 1;
  return code >= 1 && code <= 7 ? code : 1;
}

export function emptyTerraConaDeltaHeightfield(): AtlasHeightfield {
  return emptyAtlasHeightfield({
    originX: TERRA_CONA_WORLD_BOUNDS.minX,
    originZ: TERRA_CONA_WORLD_BOUNDS.minZ,
    cols: TERRA_CONA_DELTA_GRID_SIZE,
    rows: TERRA_CONA_DELTA_GRID_SIZE,
    cellSize: TERRA_CONA_WORLD_SPAN_EXTENT / (TERRA_CONA_DELTA_GRID_SIZE - 1),
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    deltaMode: true,
    projectionVersion: TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION,
  });
}

export function sampleTerraConaCombinedElevation(
  userHf: AtlasHeightfield | null | undefined,
  x: number,
  z: number,
): number {
  const base = sampleTerraConaBaseElevation(x, z);
  if (!userHf || userHf.biomeOnly) return base;
  const eff = migrateLegacyTerraConaHeightfield(userHf, emptyTerraConaDeltaHeightfield()) ?? userHf;
  return eff.deltaMode ? base + sampleHeightfield(eff, x, z) : sampleHeightfield(eff, x, z);
}

export function isTerraConaLand(
  x: number,
  z: number,
  minClearanceWu = 0.25,
  footprintRadiusWu = 0,
): boolean {
  const margin = 20 * TERRA_CONA_WORLD_SCALE;
  const maxCoord = TERRA_CONA_RELIEF_WORLD_EXTENT - margin;
  if (x < margin || x > maxCoord || z < margin || z > maxCoord) return false;
  if (sampleTerraConaReliefElevation(x, z) < TERRA_CONA_RELIEF_WATER_LEVEL + minClearanceWu) return false;
  if (footprintRadiusWu <= 0) return true;
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    if (sampleTerraConaReliefElevation(x + Math.cos(a) * footprintRadiusWu, z + Math.sin(a) * footprintRadiusWu) < TERRA_CONA_RELIEF_WATER_LEVEL + minClearanceWu) {
      return false;
    }
  }
  return true;
}

export function findNearestTerraConaDryLand(
  x: number,
  z: number,
  maxSearchWu = 48 * TERRA_CONA_WORLD_SCALE,
  minClearanceWu = 0.35,
  footprintRadiusWu = 0,
): { readonly x: number; readonly z: number; readonly elevation: number } {
  if (isTerraConaLand(x, z, minClearanceWu, footprintRadiusWu)) {
    return { x, z, elevation: sampleTerraConaReliefElevation(x, z) };
  }
  for (let r = 2; r <= maxSearchWu; r += 2) {
    const steps = Math.max(12, Math.round(r * 2.2));
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      const sx = x + Math.cos(a) * r;
      const sz = z + Math.sin(a) * r;
      if (isTerraConaLand(sx, sz, minClearanceWu, footprintRadiusWu)) {
        return { x: sx, z: sz, elevation: sampleTerraConaReliefElevation(sx, sz) };
      }
    }
  }
  return { x, z, elevation: Math.max(0.25, sampleTerraConaReliefElevation(x, z)) };
}

export function buildTerraConaWorldHeightfieldSource(
  userHf?: AtlasHeightfield | null,
): AtlasWorldHeightfieldSource {
  const hasUserEdit = Boolean(userHf && (userHf.deltaMode || userHf.biomeMask));
  if (!hasUserEdit && cachedDefaultSource) return cachedDefaultSource;
  const tmpl = emptyTerraConaDeltaHeightfield();
  const eff = userHf && hasUserEdit ? (migrateLegacyTerraConaHeightfield(userHf, tmpl) ?? tmpl) : tmpl;
  const fp = hasUserEdit ? heightfieldContentFingerprint(eff) : 'base';
  const worldBounds: AtlasWorldTerrainBounds = hasUserEdit
    ? {
        minX: Math.min(TERRA_CONA_WORLD_BOUNDS.minX, eff.originX),
        minZ: Math.min(TERRA_CONA_WORLD_BOUNDS.minZ, eff.originZ),
        maxX: Math.max(TERRA_CONA_WORLD_BOUNDS.maxX, eff.originX + (eff.cols - 1) * eff.cellSize),
        maxZ: Math.max(TERRA_CONA_WORLD_BOUNDS.maxZ, eff.originZ + (eff.rows - 1) * eff.cellSize),
      }
    : TERRA_CONA_WORLD_BOUNDS;
  const source: AtlasWorldHeightfieldSource = {
    format: ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
    revisionKey: `${TERRA_CONA_RELIEF_REVISION_KEY}:${fp}`,
    worldBounds,
    rootHeightfield: eff,
    waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    detailSeed: 138608,
    overlays: [],
    baseRelief: {
      bounds: { minX: 0, minZ: 0, maxX: TERRA_CONA_RELIEF_WORLD_EXTENT, maxZ: TERRA_CONA_RELIEF_WORLD_EXTENT },
      sampleElevation: sampleTerraConaBaseElevation,
      sampleBiomeCode: sampleTerraConaCanonicalBiomeCode,
      defaultOceanElevation: TERRA_CONA_DEFAULT_OCEAN_ELEVATION,
    },
  };
  if (!hasUserEdit) cachedDefaultSource = source;
  return source;
}
