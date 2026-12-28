/**
 * terra-cona-heightfield-migration — Lossless, idempotent migration of legacy pre-1.55x
 * Terra Cona heightfields onto the scaled world coordinate frame.
 * Location: src/domains/world/terra-cona/terra-cona-heightfield-migration.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs.
 * - Legacy `deltaMode` grids (`-1200..+2200`, span `3400`): exact affine transform
 *   (`originX/Z * 1.55`, `cellSize * 1.55`) preserving 100% of every cell and outer island.
 * - Legacy seeded `[0..1000]` biome-mask grids: forward-map (splat) every nonzero painted
 *   cell onto the target template keeping the highest weight so small strokes survive.
 */
import {
  heightfieldIndex,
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

  // 1) Legacy deltaMode grid: lossless exact affine transform (preserves every cell & edge island).
  if (hf.deltaMode === true) {
    const migrated: AtlasHeightfield = {
      ...hf,
      originX: hf.originX * scale,
      originZ: hf.originZ * scale,
      cellSize: hf.cellSize * scale,
    };
    migratedCache.set(hf, migrated);
    return migrated;
  }

  // 2) Legacy seeded [0..1000] biome-mask grid: forward-splat every nonzero cell onto targetTemplate.
  const total = targetTemplate.cols * targetTemplate.rows;
  const heights = new Array<number>(total).fill(0);
  const oldMask = hf.biomeMask;
  const oldWeights = hf.biomeWeights;
  const oldLen = hf.cols * hf.rows;
  const hasMask = Array.isArray(oldMask) && oldMask.length === oldLen;
  const hasWeights = hasMask && Array.isArray(oldWeights) && oldWeights.length === oldLen;
  const nextMask = hasMask ? new Array<number>(total).fill(0) : undefined;
  const nextWeights = hasMask ? new Array<number>(total).fill(0) : undefined;
  let anyMask = false;

  if (nextMask && nextWeights && oldMask) {
    for (let or = 0; or < hf.rows; or += 1) {
      const oldZ = hf.originZ + (or + 0.5) * hf.cellSize;
      const wz = oldZ * scale;
      const tr = Math.max(
        0,
        Math.min(targetTemplate.rows - 1, Math.floor((wz - targetTemplate.originZ) / targetTemplate.cellSize)),
      );
      for (let oc = 0; oc < hf.cols; oc += 1) {
        const oIdx = heightfieldIndex(hf.cols, oc, or);
        const code = oldMask[oIdx] ?? 0;
        if (code <= 0) continue;
        const weight = hasWeights && oldWeights ? (oldWeights[oIdx] ?? 0) : 100;
        if (weight <= 0) continue;
        const oldX = hf.originX + (oc + 0.5) * hf.cellSize;
        const wx = oldX * scale;
        const tc = Math.max(
          0,
          Math.min(targetTemplate.cols - 1, Math.floor((wx - targetTemplate.originX) / targetTemplate.cellSize)),
        );
        const tIdx = heightfieldIndex(targetTemplate.cols, tc, tr);
        if (weight >= (nextWeights[tIdx] ?? 0)) {
          nextMask[tIdx] = code;
          nextWeights[tIdx] = weight;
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
