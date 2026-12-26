/**
 * terra-cona-heightfield-migration — One-time, idempotent resampling of legacy pre-1.55x
 * Terra Cona heightfields onto the scaled `-1450..+3000` (4450 wu) delta heightfield grid.
 * Location: src/domains/world/auenwelt/terra-cona-heightfield-migration.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs.
 */
import {
  heightfieldIndex,
  sampleHeightfield,
  type AtlasHeightfield,
} from '../atlas/atlas-heightfield';
import { TERRA_CONA_WORLD_SCALE } from './terra-cona-hydrology';

const LEGACY_DELTA_ORIGIN = -1200;
const LEGACY_DELTA_SPAN = 3400;
const LEGACY_SEEDED_SPAN = 1000;

const migratedCache = new WeakMap<AtlasHeightfield, AtlasHeightfield>();

export function isLegacyTerraConaHeightfield(
  hf: AtlasHeightfield | null | undefined,
): hf is AtlasHeightfield {
  if (!hf || hf.cols < 2 || hf.rows < 2) return false;
  const spanX = hf.cellSize * (hf.cols - 1);
  const spanZ = hf.cellSize * (hf.rows - 1);
  const isLegacyDelta =
    hf.deltaMode === true &&
    Math.abs(hf.originX - LEGACY_DELTA_ORIGIN) < 1 &&
    Math.abs(hf.originZ - LEGACY_DELTA_ORIGIN) < 1 &&
    Math.abs(spanX - LEGACY_DELTA_SPAN) < 2 &&
    Math.abs(spanZ - LEGACY_DELTA_SPAN) < 2;
  const isLegacySeededBiome =
    hf.deltaMode !== true &&
    Boolean(hf.biomeMask) &&
    Math.abs(hf.originX) < 1 &&
    Math.abs(hf.originZ) < 1 &&
    Math.abs(spanX - LEGACY_SEEDED_SPAN) < 2 &&
    Math.abs(spanZ - LEGACY_SEEDED_SPAN) < 2;
  return isLegacyDelta || isLegacySeededBiome;
}

export function migrateLegacyTerraConaHeightfield(
  hf: AtlasHeightfield | null | undefined,
  targetTemplate: AtlasHeightfield,
  scale = TERRA_CONA_WORLD_SCALE,
): AtlasHeightfield | null | undefined {
  if (!hf || !isLegacyTerraConaHeightfield(hf)) return hf;
  const cached = migratedCache.get(hf);
  if (cached) return cached;

  const total = targetTemplate.cols * targetTemplate.rows;
  const heights = new Array<number>(total).fill(0);
  const legacySpanX = hf.cellSize * (hf.cols - 1);
  const legacySpanZ = hf.cellSize * (hf.rows - 1);
  const legacyMaxX = hf.originX + legacySpanX;
  const legacyMaxZ = hf.originZ + legacySpanZ;
  const oldMask = hf.biomeMask;
  const oldWeights = hf.biomeWeights;
  const hasMask =
    Array.isArray(oldMask) &&
    oldMask.length === hf.cols * hf.rows &&
    (!oldWeights || oldWeights.length === hf.cols * hf.rows);
  const nextMask = hasMask ? new Array<number>(total).fill(0) : undefined;
  const nextWeights = hasMask && oldWeights ? new Array<number>(total).fill(0) : undefined;
  let anyMask = false;

  for (let r = 0; r < targetTemplate.rows; r += 1) {
    const wz = targetTemplate.originZ + r * targetTemplate.cellSize;
    const oldZ = wz / scale;
    if (oldZ < hf.originZ || oldZ > legacyMaxZ) continue;
    for (let c = 0; c < targetTemplate.cols; c += 1) {
      const wx = targetTemplate.originX + c * targetTemplate.cellSize;
      const oldX = wx / scale;
      if (oldX < hf.originX || oldX > legacyMaxX) continue;
      const idx = heightfieldIndex(targetTemplate.cols, c, r);
      if (hf.deltaMode === true) {
        const val = sampleHeightfield(hf, oldX, oldZ);
        heights[idx] = val === 0 ? 0 : Math.round(val * 1000) / 1000;
      }
      if (nextMask && oldMask) {
        const oc = Math.max(0, Math.min(hf.cols - 1, Math.round((oldX - hf.originX) / hf.cellSize)));
        const or = Math.max(0, Math.min(hf.rows - 1, Math.round((oldZ - hf.originZ) / hf.cellSize)));
        const oIdx = heightfieldIndex(hf.cols, oc, or);
        const code = oldMask[oIdx] ?? 0;
        if (code > 0) {
          nextMask[idx] = code;
          if (nextWeights && oldWeights) nextWeights[idx] = oldWeights[oIdx] ?? 1;
          anyMask = true;
        }
      }
    }
  }

  const migrated: AtlasHeightfield = {
    ...targetTemplate,
    assetRef: hf.assetRef,
    heights,
    ...(anyMask && nextMask ? { biomeMask: nextMask } : {}),
    ...(anyMask && nextWeights ? { biomeWeights: nextWeights } : {}),
  };
  migratedCache.set(hf, migrated);
  return migrated;
}
