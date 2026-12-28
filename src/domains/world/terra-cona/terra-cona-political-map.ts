/**
 * terra-cona-political-map — High-resolution anti-aliased `Karte` (Google-Maps-style political atlas)
 * texture rasterizer for Terra Cona.
 * Location: src/domains/world/terra-cona/terra-cona-political-map.ts
 *
 * Pure domain — NO React, NO Three.js, NO Host SDKs.
 * Generates a deterministic 1024×1024 RGBA buffer with:
 *  - Smooth bathymetry shelf & smoothstep anti-aliased coastal ink lines (ZERO stair-steps)
 *  - Exact full-resolution connected-component island isolation (zero coarse-pooling bridges)
 *  - 23 harmonious distinct pastel realm fills (incl. owning-realm colors on lake sanctuary islands)
 *  - Continuous signed-distance (`d2 - d1`) anti-aliased country border strokes
 *  - Shared canonical lakes (with sanctuary islands) & rivers rendered crisply even inside carved troughs
 *  - Soft topographic hillshade tints on mountain ranges & anti-aliased capital rings
 */

import { TERRA_CONA_REALMS, type TerraConaRealm } from './terra-cona-canonical-world';
import {
  findTerraConaLakeIslandOwner,
  sampleTerraConaHydrologyMask,
} from './terra-cona-hydrology';
import {
  TERRA_CONA_RELIEF_REVISION_KEY,
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  sampleTerraConaReliefElevation,
} from './terra-cona-v8-relief';

export type TerraConaMapStyle = 'political' | 'satellite';

export const TERRA_CONA_POLITICAL_MAP_SIZE = 1024 as const;

export type TerraConaPoliticalMapBuffer = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
};

type Rgb = readonly [number, number, number];

/** 23 harmonious muted cartographic pastel fills (keyed by realm id 1..23). */
export const TERRA_CONA_REALM_PASTEL_COLORS: Readonly<Record<number, Rgb>> = {
  1: [237, 214, 168], // Turia — warm desert sand
  2: [186, 206, 224], // Raudanor — fjord slate blue
  3: [224, 210, 178], // Osmokan — steppe wheat
  4: [232, 190, 166], // Romika — sunlit terracotta
  5: [176, 210, 184], // Shadia — tropical sage
  6: [198, 220, 190], // Leowin — chalk meadow green
  7: [230, 198, 158], // Damakul — limestone ochre
  8: [168, 214, 196], // Elvion — emerald mist
  9: [214, 198, 220], // Beonis — coastal lilac
  10: [236, 196, 206], // Marosan — sakura rose
  11: [176, 202, 216], // Sinor — nordic lake blue
  12: [226, 216, 168], // Porasiam — grain gold
  13: [228, 188, 172], // Rossa — anatolian coral
  14: [178, 216, 164], // Ledir — lush green valley
  15: [216, 192, 156], // Rhim — savanna bronze
  16: [184, 206, 188], // Valyr — northern pine
  17: [204, 192, 222], // Glastard — imperial lavender
  18: [166, 204, 182], // Fontana — lagoon reed
  19: [194, 178, 176], // Warnock — ash basalt
  20: [234, 208, 166], // Kostalan — coastal amber
  21: [174, 214, 174], // Terra Lutei — jungle leaf
  22: [206, 220, 184], // Nimfalas — polder lime
  23: [234, 202, 176], // Servania — citrus apricot
};

const OCEAN_DEEP: Rgb = [142, 182, 204];
const OCEAN_SHALLOW: Rgb = [188, 220, 232];
const COAST_INK: Rgb = [32, 58, 78];
const BORDER_INK: Rgb = [52, 46, 42];
/** Rich cartographic lake/river blue so inland hydrology reads crisply on pastel `Karte`. */
const WATER_FEATURE: Rgb = [96, 166, 206];
const WATER_EDGE: Rgb = [46, 98, 132];
const CAPITAL_DOT: Rgb = [24, 34, 46];
const CAPITAL_RING: Rgb = [248, 250, 252];

function smooth01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Fast pre-baked political territory color helper for pure domain tests & GPU upload. */
export function getTerraConaRealmPastelColor(realmId: number): Rgb {
  return TERRA_CONA_REALM_PASTEL_COLORS[realmId] ?? [212, 214, 200];
}

function blendPixel(data: Uint8Array, idx: number, rgb: Rgb, alpha: number): void {
  if (alpha <= 0) return;
  const a = alpha >= 1 ? 1 : alpha;
  const inv = 1 - a;
  data[idx] = Math.round((data[idx] ?? 0) * inv + rgb[0] * a);
  data[idx + 1] = Math.round((data[idx + 1] ?? 0) * inv + rgb[1] * a);
  data[idx + 2] = Math.round((data[idx + 2] ?? 0) * inv + rgb[2] * a);
  data[idx + 3] = 255;
}

function stampCircleAA(
  data: Uint8Array,
  size: number,
  worldX: number,
  worldZ: number,
  radiusPx: number,
  rgb: Rgb,
  alpha = 1,
): void {
  const cx = (worldX / TERRA_CONA_RELIEF_WORLD_EXTENT) * (size - 1);
  const cz = (worldZ / TERRA_CONA_RELIEF_WORLD_EXTENT) * (size - 1);
  const rCeil = Math.ceil(radiusPx + 1.5);
  const x0 = Math.max(0, Math.floor(cx) - rCeil);
  const x1 = Math.min(size - 1, Math.ceil(cx) + rCeil);
  const z0 = Math.max(0, Math.floor(cz) - rCeil);
  const z1 = Math.min(size - 1, Math.ceil(cz) + rCeil);
  for (let z = z0; z <= z1; z += 1) {
    const dz = z - cz;
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dz);
      const cov = 1 - smooth01((dist - (radiusPx - 0.65)) / 1.3);
      if (cov > 0.005) {
        blendPixel(data, (z * size + x) * 4, rgb, cov * alpha);
      }
    }
  }
}

const cachedPoliticalBuffers = new Map<string, TerraConaPoliticalMapBuffer>();

/**
 * Generates (and caches per revision + resolution) the deterministic Terra Cona political map buffer.
 * Uses exact full-resolution BFS island isolation + continuous signed-distance smoothstep AA borders
 * & coastlines + shared canonical hydrology rendered even inside carved lake/river basins.
 */
export function buildTerraConaPoliticalMapBuffer(
  size: number = TERRA_CONA_POLITICAL_MAP_SIZE,
): TerraConaPoliticalMapBuffer {
  const safeSize = Number.isFinite(size) ? Math.floor(size) : TERRA_CONA_POLITICAL_MAP_SIZE;
  const clampedSize = Math.max(128, Math.min(2048, safeSize));
  const cacheKey = `${TERRA_CONA_RELIEF_REVISION_KEY}:${clampedSize}`;
  const cached = cachedPoliticalBuffers.get(cacheKey);
  if (cached) {
    return {
      width: cached.width,
      height: cached.height,
      data: new Uint8Array(cached.data),
    };
  }

  const total = clampedSize * clampedSize;
  const land = new Uint8Array(total);
  const elev = new Float32Array(total);
  const scaleToWorld = TERRA_CONA_RELIEF_WORLD_EXTENT / (clampedSize - 1);
  const aaWu = Math.max(0.85, scaleToWorld * 1.15);

  for (let r = 0; r < clampedSize; r += 1) {
    const wz = r * scaleToWorld;
    const rowOff = r * clampedSize;
    for (let c = 0; c < clampedSize; c += 1) {
      const wx = c * scaleToWorld;
      const e = sampleTerraConaReliefElevation(wx, wz);
      elev[rowOff + c] = e;
      if (e > 0.0) land[rowOff + c] = 1;
    }
  }

  // Exact full-resolution BFS connected-component labeling (zero coarse-pooling island bridges!).
  const compId = new Int32Array(total);
  const queue = new Int32Array(total);
  let nextComp = 1;
  for (let i = 0; i < total; i += 1) {
    if (land[i] === 0 || compId[i] !== 0) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    compId[i] = nextComp;
    while (head < tail) {
      const cur = queue[head++]!;
      const cr = Math.floor(cur / clampedSize);
      const cc = cur - cr * clampedSize;
      if (cc > 0 && land[cur - 1] === 1 && compId[cur - 1] === 0) {
        compId[cur - 1] = nextComp;
        queue[tail++] = cur - 1;
      }
      if (cc + 1 < clampedSize && land[cur + 1] === 1 && compId[cur + 1] === 0) {
        compId[cur + 1] = nextComp;
        queue[tail++] = cur + 1;
      }
      if (cr > 0 && land[cur - clampedSize] === 1 && compId[cur - clampedSize] === 0) {
        compId[cur - clampedSize] = nextComp;
        queue[tail++] = cur - clampedSize;
      }
      if (cr + 1 < clampedSize && land[cur + clampedSize] === 1 && compId[cur + clampedSize] === 0) {
        compId[cur + clampedSize] = nextComp;
        queue[tail++] = cur + clampedSize;
      }
    }
    nextComp += 1;
  }

  const findNearestLandComp = (wx: number, wz: number): number => {
    const cx = Math.max(0, Math.min(clampedSize - 1, Math.round(wx / scaleToWorld)));
    const cz = Math.max(0, Math.min(clampedSize - 1, Math.round(wz / scaleToWorld)));
    const direct = compId[cz * clampedSize + cx] ?? 0;
    if (direct > 0) return direct;
    const maxRad = Math.min(32, Math.ceil(28 / scaleToWorld));
    for (let rad = 1; rad <= maxRad; rad += 1) {
      for (let dz = -rad; dz <= rad; dz += 1) {
        const nz = cz + dz;
        if (nz < 0 || nz >= clampedSize) continue;
        for (let dx = -rad; dx <= rad; dx += 1) {
          const nx = cx + dx;
          if (nx < 0 || nx >= clampedSize) continue;
          const cid = compId[nz * clampedSize + nx] ?? 0;
          if (cid > 0) return cid;
        }
      }
    }
    return 0;
  };

  const realmsByComp = new Map<number, TerraConaRealm[]>();
  for (const realm of TERRA_CONA_REALMS) {
    const cid =
      findNearestLandComp(realm.realmX, realm.realmY) ||
      findNearestLandComp(realm.capitalX, realm.capitalY);
    if (cid > 0) {
      const list = realmsByComp.get(cid) ?? [];
      list.push(realm);
      realmsByComp.set(cid, list);
    }
  }

  const data = new Uint8Array(total * 4);
  const borderHalfWidthWu = Math.max(1.05, scaleToWorld * 0.95);

  for (let r = 0; r < clampedSize; r += 1) {
    const wz = r * scaleToWorld;
    const rowOff = r * clampedSize;
    for (let c = 0; c < clampedSize; c += 1) {
      const i = rowOff + c;
      const pxIdx = i * 4;
      const e = elev[i] ?? -10;
      const wx = c * scaleToWorld;

      const shallowT = smooth01((e + 7.5) / 7.5);
      const oceanR = OCEAN_DEEP[0] + (OCEAN_SHALLOW[0] - OCEAN_DEEP[0]) * shallowT;
      const oceanG = OCEAN_DEEP[1] + (OCEAN_SHALLOW[1] - OCEAN_DEEP[1]) * shallowT;
      const oceanB = OCEAN_DEEP[2] + (OCEAN_SHALLOW[2] - OCEAN_DEEP[2]) * shallowT;

      // Sample canonical inland hydrology BEFORE ocean early-exit so carved lakes/rivers always paint WATER_FEATURE!
      const hydro = sampleTerraConaHydrologyMask(wx, wz, aaWu);

      if (e <= -0.95 && hydro.waterBlend <= 0.004 && hydro.bankBlend <= 0.004) {
        data[pxIdx] = Math.round(oceanR);
        data[pxIdx + 1] = Math.round(oceanG);
        data[pxIdx + 2] = Math.round(oceanB);
        data[pxIdx + 3] = 255;
        continue;
      }

      const islandOwner = findTerraConaLakeIslandOwner(wx, wz);
      const cid = compId[i] ?? 0;
      const candidates = realmsByComp.get(cid);
      let fillR = 212;
      let fillG = 214;
      let fillB = 200;
      let borderCov = 0;

      if (islandOwner !== null && e > -0.35) {
        const fill = getTerraConaRealmPastelColor(islandOwner);
        fillR = fill[0];
        fillG = fill[1];
        fillB = fill[2];
      } else if (candidates && candidates.length > 0) {
        if (candidates.length === 1) {
          const fill = getTerraConaRealmPastelColor(candidates[0]!.id);
          fillR = fill[0];
          fillG = fill[1];
          fillB = fill[2];
        } else {
          const warpX = Math.sin(wz * 0.042 + wx * 0.017) * 8.5 + Math.sin(wz * 0.11) * 2.5;
          const warpZ = Math.cos(wx * 0.039 - wz * 0.019) * 8.5 + Math.cos(wx * 0.095) * 2.5;
          const px = wx + warpX;
          const pz = wz + warpZ;
          let bestId = candidates[0]!.id;
          let bestDist = Infinity;
          let secondDist = Infinity;
          for (let k = 0; k < candidates.length; k += 1) {
            const rm = candidates[k]!;
            const dxR = px - rm.realmX;
            const dzR = pz - rm.realmY;
            const dxC = px - rm.capitalX;
            const dzC = pz - rm.capitalY;
            const dSq = Math.min(dxR * dxR + dzR * dzR, (dxC * dxC + dzC * dzC) * 1.15);
            const d = Math.sqrt(dSq);
            if (d < bestDist) {
              secondDist = bestDist;
              bestDist = d;
              bestId = rm.id;
            } else if (d < secondDist) {
              secondDist = d;
            }
          }
          const fill = getTerraConaRealmPastelColor(bestId);
          fillR = fill[0];
          fillG = fill[1];
          fillB = fill[2];
          const gap = secondDist - bestDist;
          if (gap < borderHalfWidthWu * 2.2) {
            borderCov = 1 - smooth01((gap - borderHalfWidthWu * 0.45) / (borderHalfWidthWu * 1.35));
          }
        }
      } else if (e > -0.35) {
        // Assign tiny river/coast slivers to closest realm rather than neutral gray.
        let bestId = TERRA_CONA_REALMS[0]!.id;
        let bestSq = Infinity;
        for (let k = 0; k < TERRA_CONA_REALMS.length; k += 1) {
          const rm = TERRA_CONA_REALMS[k]!;
          const dx = wx - rm.realmX;
          const dz = wz - rm.realmY;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestSq) {
            bestSq = dSq;
            bestId = rm.id;
          }
        }
        const fill = getTerraConaRealmPastelColor(bestId);
        fillR = fill[0];
        fillG = fill[1];
        fillB = fill[2];
      }

      const hillTint = e > 34 ? 0.85 : e > 20 ? 0.91 : e > 10 ? 0.96 : 1.0;
      let landR = fillR * hillTint;
      let landG = fillG * hillTint;
      let landB = fillB * hillTint;

      if (borderCov > 0.004) {
        const ba = borderCov * 0.78;
        const invB = 1 - ba;
        landR = landR * invB + BORDER_INK[0] * ba;
        landG = landG * invB + BORDER_INK[1] * ba;
        landB = landB * invB + BORDER_INK[2] * ba;
      }

      const landCov = smooth01((e + 0.35) / 0.95);
      let outR = oceanR * (1 - landCov) + landR * landCov;
      let outG = oceanG * (1 - landCov) + landG * landCov;
      let outB = oceanB * (1 - landCov) + landB * landCov;

      // Apply ocean coastline ink ONLY outside inland hydrology features (avoid double-inking rivers/lakes).
      if (hydro.waterBlend < 0.25 && hydro.bankBlend < 0.25) {
        const coastInk = 1 - smooth01(Math.abs(e - 0.05) / 0.72);
        if (coastInk > 0.004) {
          const ca = coastInk * 0.68;
          const invC = 1 - ca;
          outR = outR * invC + COAST_INK[0] * ca;
          outG = outG * invC + COAST_INK[1] * ca;
          outB = outB * invC + COAST_INK[2] * ca;
        }
      }

      data[pxIdx] = Math.round(outR);
      data[pxIdx + 1] = Math.round(outG);
      data[pxIdx + 2] = Math.round(outB);
      data[pxIdx + 3] = 255;

      if (hydro.bankBlend > 0.004) {
        blendPixel(data, pxIdx, WATER_EDGE, hydro.bankBlend * 0.65);
      }
      if (hydro.waterBlend > 0.004) {
        blendPixel(data, pxIdx, WATER_FEATURE, hydro.waterBlend * 0.96);
      }
    }
  }

  const dotScale = clampedSize / 512;
  for (const realm of TERRA_CONA_REALMS) {
    stampCircleAA(data, clampedSize, realm.capitalX, realm.capitalY, 3.2 * dotScale, CAPITAL_RING, 0.95);
    stampCircleAA(data, clampedSize, realm.capitalX, realm.capitalY, 1.9 * dotScale, CAPITAL_DOT, 1);
  }

  const buffer: TerraConaPoliticalMapBuffer = { width: clampedSize, height: clampedSize, data };
  if (clampedSize === 512 || clampedSize === TERRA_CONA_POLITICAL_MAP_SIZE) {
    cachedPoliticalBuffers.set(cacheKey, {
      width: buffer.width,
      height: buffer.height,
      data: new Uint8Array(buffer.data),
    });
  }
  return buffer;
}
