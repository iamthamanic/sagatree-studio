/**
 * terra-cona-heightfield-migration — Lossless, idempotent migration of legacy Terra Cona
 * heightfields (v1 pre-1.55x and v2 square-1.55x) onto the v3 `1.281:1` world projection.
 * Location: src/domains/world/terra-cona/terra-cona-heightfield-migration.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs.
 * - v1 legacy `deltaMode` grids (`-1200..+2200`, span `3400`): `(x * 1.55, 170 + z * 1.21)`.
 *   Expands target grid symmetrically (`-1860..+3410`) when outer islands exceed `-1450..+3000`.
 * - v1 legacy seeded `[0..1000]` biome-mask grids: forward-splat every nonzero painted cell.
 * - v2 square `1.55×` `deltaMode` grids (`-1450..+3000`, span `4450`, no `projectionVersion: 3`):
 *   `(x, 170 + (z / 1.55) * 1.21)` with inverse sampling + peak-preserving forward splat.
 */
import {
  clampAtlasHeight,
  heightfieldIndex,
  sampleHeightfield,
  type AtlasHeightfield,
} from '../atlas/atlas-heightfield';
import {
  TERRA_CONA_MAP_Z_OFFSET_WU,
  TERRA_CONA_MAP_Z_SPAN_WU,
  TERRA_CONA_WORLD_SCALE,
} from './terra-cona-hydrology';

export const TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION = 3 as const;

const LEGACY_V1_DELTA_ORIGIN = -1200;
const LEGACY_V1_DELTA_SPAN = 3400;
const LEGACY_V1_SEEDED_SPAN = 1000;
const LEGACY_V2_DELTA_ORIGIN = -1450;
const LEGACY_V2_DELTA_SPAN = 4450;
const EXPANDED_DELTA_ORIGIN = -1860;
const EXPANDED_DELTA_SPAN = 5270;

type LegacyGridKind = 'v1-delta' | 'v1-seeded-biome' | 'v2-delta';

const migratedCache = new WeakMap<AtlasHeightfield, AtlasHeightfield>();

function round2(v: number): number {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}

function classifyLegacyTerraConaHeightfield(
  hf: AtlasHeightfield | null | undefined,
): LegacyGridKind | null {
  if (!hf || hf.cols < 2 || hf.rows < 2) return null;
  if ((hf.projectionVersion ?? 0) >= TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION) return null;
  const spanX = hf.cellSize * (hf.cols - 1);
  const spanZ = hf.cellSize * (hf.rows - 1);
  if (
    hf.deltaMode === true &&
    Math.abs(hf.originX - LEGACY_V1_DELTA_ORIGIN) < 1 &&
    Math.abs(hf.originZ - LEGACY_V1_DELTA_ORIGIN) < 1 &&
    Math.abs(spanX - LEGACY_V1_DELTA_SPAN) < 2 &&
    Math.abs(spanZ - LEGACY_V1_DELTA_SPAN) < 2
  ) {
    return 'v1-delta';
  }
  if (
    hf.deltaMode !== true &&
    Boolean(hf.biomeMask) &&
    Math.abs(hf.originX) < 1 &&
    Math.abs(hf.originZ) < 1 &&
    Math.abs(spanX - LEGACY_V1_SEEDED_SPAN) < 2 &&
    Math.abs(spanZ - LEGACY_V1_SEEDED_SPAN) < 2
  ) {
    return 'v1-seeded-biome';
  }
  if (
    hf.deltaMode === true &&
    Math.abs(hf.originX - LEGACY_V2_DELTA_ORIGIN) < 1 &&
    Math.abs(hf.originZ - LEGACY_V2_DELTA_ORIGIN) < 1 &&
    Math.abs(spanX - LEGACY_V2_DELTA_SPAN) < 2 &&
    Math.abs(spanZ - LEGACY_V2_DELTA_SPAN) < 2
  ) {
    return 'v2-delta';
  }
  return null;
}

export function isLegacyTerraConaHeightfield(
  hf: AtlasHeightfield | null | undefined,
): hf is AtlasHeightfield {
  return classifyLegacyTerraConaHeightfield(hf) !== null;
}

export function migrateLegacyTerraConaHeightfield(
  hf: AtlasHeightfield | null | undefined,
  targetTemplate: AtlasHeightfield,
  scale = TERRA_CONA_WORLD_SCALE,
): AtlasHeightfield | null | undefined {
  if (!hf) return hf;
  const kind = classifyLegacyTerraConaHeightfield(hf);
  if (!kind) return hf;
  const cached = migratedCache.get(hf);
  if (cached) return cached;

  const sz = TERRA_CONA_MAP_Z_SPAN_WU / 1000;
  const forwardX = kind === 'v2-delta' ? (ox: number) => ox : (ox: number) => ox * scale;
  const forwardZ =
    kind === 'v2-delta'
      ? (oz: number) => TERRA_CONA_MAP_Z_OFFSET_WU + (oz / scale) * sz
      : (oz: number) => TERRA_CONA_MAP_Z_OFFSET_WU + oz * sz;
  const inverseX = kind === 'v2-delta' ? (wx: number) => wx : (wx: number) => wx / scale;
  const inverseZ =
    kind === 'v2-delta'
      ? (wz: number) => ((wz - TERRA_CONA_MAP_Z_OFFSET_WU) / sz) * scale
      : (wz: number) => (wz - TERRA_CONA_MAP_Z_OFFSET_WU) / sz;

  const oldLen = hf.cols * hf.rows;
  const oldMask = hf.biomeMask;
  const oldWeights = hf.biomeWeights;
  const hasMask = Array.isArray(oldMask) && oldMask.length === oldLen;
  const hasWeights = hasMask && Array.isArray(oldWeights) && oldWeights.length === oldLen;
  const isDelta = kind !== 'v1-seeded-biome';

  // Expand frame symmetrically if any v1 outer island/edit exceeds targetTemplate bounds.
  let outOriginX = targetTemplate.originX;
  let outOriginZ = targetTemplate.originZ;
  let outCellSize = targetTemplate.cellSize;
  const outCols = targetTemplate.cols;
  const outRows = targetTemplate.rows;
  if (kind === 'v1-delta') {
    const tMaxX = targetTemplate.originX + (outCols - 1) * targetTemplate.cellSize;
    const tMaxZ = targetTemplate.originZ + (outRows - 1) * targetTemplate.cellSize;
    let needsExpand = false;
    for (let or = 0; or < hf.rows && !needsExpand; or += 1) {
      const wz = forwardZ(hf.originZ + or * hf.cellSize);
      for (let oc = 0; oc < hf.cols; oc += 1) {
        const idx = heightfieldIndex(hf.cols, oc, or);
        const active = (hf.heights[idx] ?? 0) !== 0 || (hasMask && (oldMask[idx] ?? 0) > 0);
        if (!active) continue;
        const wx = forwardX(hf.originX + oc * hf.cellSize);
        if (wx < targetTemplate.originX || wx > tMaxX || wz < targetTemplate.originZ || wz > tMaxZ) {
          needsExpand = true;
          break;
        }
      }
    }
    if (needsExpand) {
      outOriginX = EXPANDED_DELTA_ORIGIN;
      outOriginZ = EXPANDED_DELTA_ORIGIN;
      outCellSize = EXPANDED_DELTA_SPAN / (outCols - 1);
    }
  }

  const total = outCols * outRows;
  const heights = new Array<number>(total).fill(0);
  const nextMask = hasMask ? new Array<number>(total).fill(0) : undefined;
  const nextWeights = hasMask ? new Array<number>(total).fill(0) : undefined;
  let anyMask = false;

  // 1) Inverse-sample heights (for deltaMode grids) + nearest-fill biome masks (zero holes).
  if (isDelta) {
    for (let tr = 0; tr < outRows; tr += 1) {
      const wz = outOriginZ + tr * outCellSize;
      const oldZ = inverseZ(wz);
      for (let tc = 0; tc < outCols; tc += 1) {
        const wx = outOriginX + tc * outCellSize;
        const oldX = inverseX(wx);
        const val = round2(clampAtlasHeight(sampleHeightfield(hf, oldX, oldZ)));
        heights[heightfieldIndex(outCols, tc, tr)] = val;
      }
    }
  }

  // 2) Forward-splat nonzero heights (peak-preserving) & nonzero biome strokes (zero dropped strokes).
  for (let or = 0; or < hf.rows; or += 1) {
    const oldZ = hf.originZ + (isDelta ? or : or + 0.5) * hf.cellSize;
    const wz = forwardZ(oldZ);
    const trFloat = (wz - outOriginZ) / outCellSize;
    const tr = Math.max(0, Math.min(outRows - 1, isDelta ? Math.round(trFloat) : Math.floor(trFloat)));
    for (let oc = 0; oc < hf.cols; oc += 1) {
      const oIdx = heightfieldIndex(hf.cols, oc, or);
      const oldX = hf.originX + (isDelta ? oc : oc + 0.5) * hf.cellSize;
      const wx = forwardX(oldX);
      const tcFloat = (wx - outOriginX) / outCellSize;
      const tc = Math.max(0, Math.min(outCols - 1, isDelta ? Math.round(tcFloat) : Math.floor(tcFloat)));
      const tIdx = heightfieldIndex(outCols, tc, tr);
      if (isDelta) {
        const srcH = round2(clampAtlasHeight(hf.heights[oIdx] ?? 0));
        if (Math.abs(srcH) > Math.abs(heights[tIdx] ?? 0)) {
          heights[tIdx] = srcH;
        }
      }
      if (nextMask && nextWeights && oldMask) {
        const code = oldMask[oIdx] ?? 0;
        if (code <= 0) continue;
        const weight = hasWeights && oldWeights ? (oldWeights[oIdx] ?? 0) : 100;
        if (weight <= 0) continue;
        if (weight >= (nextWeights[tIdx] ?? 0)) {
          nextMask[tIdx] = code;
          nextWeights[tIdx] = weight;
          anyMask = true;
        }
      }
    }
  }

  // Fill any remaining zero-weight gaps inside large contiguous biome regions by inverse nearest.
  if (isDelta && anyMask && nextMask && nextWeights && oldMask) {
    for (let tr = 0; tr < outRows; tr += 1) {
      const oldZ = inverseZ(outOriginZ + tr * outCellSize);
      const or = Math.round((oldZ - hf.originZ) / hf.cellSize);
      if (or < 0 || or >= hf.rows) continue;
      for (let tc = 0; tc < outCols; tc += 1) {
        const tIdx = heightfieldIndex(outCols, tc, tr);
        if ((nextWeights[tIdx] ?? 0) > 0) continue;
        const oldX = inverseX(outOriginX + tc * outCellSize);
        const oc = Math.round((oldX - hf.originX) / hf.cellSize);
        if (oc < 0 || oc >= hf.cols) continue;
        const oIdx = heightfieldIndex(hf.cols, oc, or);
        const code = oldMask[oIdx] ?? 0;
        if (code <= 0) continue;
        const weight = hasWeights && oldWeights ? (oldWeights[oIdx] ?? 0) : 100;
        if (weight <= 0) continue;
        nextMask[tIdx] = code;
        nextWeights[tIdx] = weight;
      }
    }
  }

  const migrated: AtlasHeightfield = {
    ...targetTemplate,
    assetRef: hf.assetRef,
    waterLevel: hf.waterLevel,
    originX: outOriginX,
    originZ: outOriginZ,
    cellSize: outCellSize,
    cols: outCols,
    rows: outRows,
    heights,
    deltaMode: true,
    projectionVersion: TERRA_CONA_HEIGHTFIELD_PROJECTION_VERSION,
    ...(hf.biomeSeed !== undefined ? { biomeSeed: hf.biomeSeed } : {}),
    ...(anyMask && nextMask ? { biomeMask: nextMask } : {}),
    ...(anyMask && nextWeights ? { biomeWeights: nextWeights } : {}),
  };
  migratedCache.set(hf, migrated);
  return migrated;
}
