/**
 * terra-cona-political-map — Pure deterministic political atlas rasterizer for Terra Cona's
 * Google-Maps `Karte` view (`[0..1000]` world rect).
 * Location: src/domains/world/auenwelt/terra-cona-political-map.ts
 *
 * Pure domain — NO React, NO DOM, NO Three.js, NO Math.random.
 * Renders:
 *  - Distinct harmonious cartographic pastel fill colors for all 23 realms
 *    (connected-component island isolation so islands never bleed mainland ownership)
 *  - Crisp dark-slate borders between neighboring realms
 *  - Crisp coastline ink contour + shallow-sea bathymetry ring
 *  - Canonical lakes & rivers (Edal See, Sinobellen Seenplatte, Mora See, Astrom, Glastar,
 *    Silvesse, Elvenach, Zinn, Katamas)
 *  - Subtle ringed capital markers at every capital anchor
 */

import { TERRA_CONA_REALMS, type TerraConaRealm } from './terra-cona-canonical-world';
import {
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  sampleTerraConaReliefElevation,
} from './terra-cona-v8-relief';

export type TerraConaMapStyle = 'political' | 'satellite';

export const TERRA_CONA_POLITICAL_MAP_SIZE = 512 as const;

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

const OCEAN_DEEP: Rgb = [148, 186, 206];
const OCEAN_SHALLOW: Rgb = [184, 216, 228];
const COAST_INK: Rgb = [32, 54, 72];
const BORDER_INK: Rgb = [52, 46, 42];
const WATER_FEATURE: Rgb = [146, 194, 216];
const WATER_EDGE: Rgb = [76, 124, 152];
const CAPITAL_DOT: Rgb = [28, 36, 48];
const CAPITAL_RING: Rgb = [248, 250, 252];

type RiverPolyline = readonly (readonly [number, number])[];

/** Stylized canonical rivers calibrated to Terra Cona geography coordinates (0..1000). */
const CANONICAL_RIVERS: readonly RiverPolyline[] = [
  // Der Astrom (Damakul -> between Warnock/Osmokan -> NE sea)
  [
    [712, 690],
    [758, 610],
    [792, 540],
    [820, 468],
    [852, 412],
  ],
  // Der Glastar (Edal See -> Glastard -> N coast)
  [
    [408, 176],
    [468, 162],
    [530, 152],
    [594, 126],
    [622, 82],
  ],
  // Die Silvesse (Edal See -> Porasiam/Durgai -> central strait)
  [
    [400, 184],
    [398, 245],
    [386, 330],
    [372, 412],
    [354, 482],
  ],
  // Die Elvenach (Sinor -> Elvion fjord valleys)
  [
    [332, 405],
    [268, 452],
    [214, 518],
    [194, 588],
    [186, 650],
  ],
  // Der Zinn (Warnock/Ledir -> central strait)
  [
    [662, 560],
    [622, 514],
    [574, 496],
    [522, 474],
  ],
  // Der Katamas (Damakul -> Rhim/Turia -> S coast)
  [
    [694, 728],
    [734, 768],
    [762, 810],
    [776, 858],
  ],
];

type LakeEllipse = {
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
};

const CANONICAL_LAKES: readonly LakeEllipse[] = [
  { cx: 400, cz: 175, rx: 16, rz: 10 }, // Der Edal See
  { cx: 340, cz: 400, rx: 20, rz: 11 }, // Die Sinobellen Seenplatte
  { cx: 400, cz: 640, rx: 18, rz: 12 }, // Der Mora See
];

/** Fast pre-baked political territory color helper for pure domain tests & GPU upload. */
export function getTerraConaRealmPastelColor(realmId: number): Rgb {
  return TERRA_CONA_REALM_PASTEL_COLORS[realmId] ?? [212, 214, 200];
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const ex = px - (ax + dx * t);
  const ez = pz - (az + dz * t);
  return ex * ex + ez * ez;
}

function writeRgb(data: Uint8Array, idx: number, rgb: Rgb): void {
  data[idx] = rgb[0];
  data[idx + 1] = rgb[1];
  data[idx + 2] = rgb[2];
  data[idx + 3] = 255;
}

function blendRgb(data: Uint8Array, idx: number, rgb: Rgb, alpha: number): void {
  const inv = 1 - alpha;
  data[idx] = Math.round((data[idx] ?? 0) * inv + rgb[0] * alpha);
  data[idx + 1] = Math.round((data[idx + 1] ?? 0) * inv + rgb[1] * alpha);
  data[idx + 2] = Math.round((data[idx + 2] ?? 0) * inv + rgb[2] * alpha);
  data[idx + 3] = 255;
}

function stampCircle(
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
  const rCeil = Math.ceil(radiusPx);
  const x0 = Math.max(0, Math.floor(cx) - rCeil);
  const x1 = Math.min(size - 1, Math.ceil(cx) + rCeil);
  const z0 = Math.max(0, Math.floor(cz) - rCeil);
  const z1 = Math.min(size - 1, Math.ceil(cz) + rCeil);
  const rSq = radiusPx * radiusPx;
  for (let z = z0; z <= z1; z += 1) {
    const dz = z - cz;
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      if (dx * dx + dz * dz <= rSq) {
        const idx = (z * size + x) * 4;
        if (alpha >= 1) writeRgb(data, idx, rgb);
        else blendRgb(data, idx, rgb, alpha);
      }
    }
  }
}

let cachedPoliticalBuffer: TerraConaPoliticalMapBuffer | null = null;

/**
 * Generates (and caches at default size 512) the deterministic Terra Cona political map buffer.
 * Uses connected-component island isolation so every island realm (`Shadia`, `Leowin`, `Marosan`,
 * `Kostalan`, `Terra Lutei`, `Nimfalas`) stays cleanly colored by its own realm!
 */
export function buildTerraConaPoliticalMapBuffer(
  size: number = TERRA_CONA_POLITICAL_MAP_SIZE,
): TerraConaPoliticalMapBuffer {
  const safeSize = Number.isFinite(size) ? Math.floor(size) : TERRA_CONA_POLITICAL_MAP_SIZE;
  const clampedSize = Math.max(128, Math.min(1024, safeSize));
  if (clampedSize === TERRA_CONA_POLITICAL_MAP_SIZE && cachedPoliticalBuffer) {
    return {
      width: cachedPoliticalBuffer.width,
      height: cachedPoliticalBuffer.height,
      data: new Uint8Array(cachedPoliticalBuffer.data),
    };
  }

  const total = clampedSize * clampedSize;
  const land = new Uint8Array(total);
  const elev = new Float32Array(total);
  const scaleToWorld = TERRA_CONA_RELIEF_WORLD_EXTENT / (clampedSize - 1);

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

  // Connected-component labeling of dry land so isolated islands only compete among realms on that landmass.
  const compId = new Int32Array(total);
  const queue = new Int32Array(total);
  let nextComp = 1;
  for (let i = 0; i < total; i += 1) {
    if (land[i] === 0 || compId[i] !== 0) continue;
    let head = 0;
    let tail = 0;
    queue[tail] = i;
    tail += 1;
    compId[i] = nextComp;
    while (head < tail) {
      const cur = queue[head]!;
      head += 1;
      const cr = Math.floor(cur / clampedSize);
      const cc = cur - cr * clampedSize;
      if (cc > 0 && land[cur - 1] === 1 && compId[cur - 1] === 0) {
        compId[cur - 1] = nextComp;
        queue[tail] = cur - 1;
        tail += 1;
      }
      if (cc + 1 < clampedSize && land[cur + 1] === 1 && compId[cur + 1] === 0) {
        compId[cur + 1] = nextComp;
        queue[tail] = cur + 1;
        tail += 1;
      }
      if (cr > 0 && land[cur - clampedSize] === 1 && compId[cur - clampedSize] === 0) {
        compId[cur - clampedSize] = nextComp;
        queue[tail] = cur - clampedSize;
        tail += 1;
      }
      if (cr + 1 < clampedSize && land[cur + clampedSize] === 1 && compId[cur + clampedSize] === 0) {
        compId[cur + clampedSize] = nextComp;
        queue[tail] = cur + clampedSize;
        tail += 1;
      }
    }
    nextComp += 1;
  }

  // Map each connected landmass component to the realms whose anchor/capital lands on it.
  const realmsByComp = new Map<number, TerraConaRealm[]>();
  const findNearestLandComp = (wx: number, wz: number): number => {
    const cx = Math.max(0, Math.min(clampedSize - 1, Math.round(wx / scaleToWorld)));
    const cz = Math.max(0, Math.min(clampedSize - 1, Math.round(wz / scaleToWorld)));
    const direct = compId[cz * clampedSize + cx] ?? 0;
    if (direct > 0) return direct;
    for (let rad = 1; rad <= 20; rad += 1) {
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

  for (const realm of TERRA_CONA_REALMS) {
    const cid = findNearestLandComp(realm.realmX, realm.realmY) || findNearestLandComp(realm.capitalX, realm.capitalY);
    if (cid > 0) {
      const list = realmsByComp.get(cid) ?? [];
      list.push(realm);
      realmsByComp.set(cid, list);
    }
  }

  // Assign every dry-land pixel to the closest realm seed on its landmass (deterministic slight organic warp).
  const owner = new Uint8Array(total);
  for (let r = 0; r < clampedSize; r += 1) {
    const wz = r * scaleToWorld;
    const rowOff = r * clampedSize;
    for (let c = 0; c < clampedSize; c += 1) {
      const idx = rowOff + c;
      if (land[idx] === 0) continue;
      const cid = compId[idx] ?? 0;
      const candidates = realmsByComp.get(cid);
      if (!candidates || candidates.length === 0) {
        owner[idx] = 0; // Neutral unowned islet — never leak mainland realm onto isolated rock
        continue;
      }
      if (candidates.length === 1) {
        owner[idx] = candidates[0]!.id;
        continue;
      }
      const wx = c * scaleToWorld;
      const warpX = Math.sin(wz * 0.042 + wx * 0.017) * 8.5 + Math.sin(wz * 0.11) * 2.5;
      const warpZ = Math.cos(wx * 0.039 - wz * 0.019) * 8.5 + Math.cos(wx * 0.095) * 2.5;
      const px = wx + warpX;
      const pz = wz + warpZ;
      let bestId = candidates[0]!.id;
      let bestDistSq = Infinity;
      for (let k = 0; k < candidates.length; k += 1) {
        const rm = candidates[k]!;
        const dxR = px - rm.realmX;
        const dzR = pz - rm.realmY;
        const dR = dxR * dxR + dzR * dzR;
        const dxC = px - rm.capitalX;
        const dzC = pz - rm.capitalY;
        const dC = dxC * dxC + dzC * dzC;
        const d = Math.min(dR, dC * 1.15);
        if (d < bestDistSq) {
          bestDistSq = d;
          bestId = rm.id;
        }
      }
      owner[idx] = bestId;
    }
  }

  // Paint RGBA buffer: ocean bathymetry + pastel realm fills + coastline ink + country borders.
  const data = new Uint8Array(total * 4);
  for (let r = 0; r < clampedSize; r += 1) {
    const rowOff = r * clampedSize;
    for (let c = 0; c < clampedSize; c += 1) {
      const i = rowOff + c;
      const pxIdx = i * 4;
      if (land[i] === 0) {
        const e = elev[i] ?? -10;
        const shallowT = Math.max(0, Math.min(1, (e + 6.5) / 6.5));
        data[pxIdx] = Math.round(OCEAN_DEEP[0] + (OCEAN_SHALLOW[0] - OCEAN_DEEP[0]) * shallowT);
        data[pxIdx + 1] = Math.round(OCEAN_DEEP[1] + (OCEAN_SHALLOW[1] - OCEAN_DEEP[1]) * shallowT);
        data[pxIdx + 2] = Math.round(OCEAN_DEEP[2] + (OCEAN_SHALLOW[2] - OCEAN_DEEP[2]) * shallowT);
        data[pxIdx + 3] = 255;
        continue;
      }

      const myOwner = owner[i] ?? 1;
      const fill = getTerraConaRealmPastelColor(myOwner);
      // Subtle relief-tinted shading on pastel fills so mountain ranges stay gently legible
      const e = elev[i] ?? 0;
      const hillTint = e > 26 ? 0.90 : e > 16 ? 0.95 : 1.0;
      data[pxIdx] = Math.round(fill[0] * hillTint);
      data[pxIdx + 1] = Math.round(fill[1] * hillTint);
      data[pxIdx + 2] = Math.round(fill[2] * hillTint);
      data[pxIdx + 3] = 255;

      // Check 4-neighbors + 1px extra radius for crisp coastline ink & realm borders
      const hasWaterNeighbor =
        c === 0 ||
        r === 0 ||
        c + 1 === clampedSize ||
        r + 1 === clampedSize ||
        land[i - 1] === 0 ||
        land[i + 1] === 0 ||
        land[i - clampedSize] === 0 ||
        land[i + clampedSize] === 0;
      if (hasWaterNeighbor) {
        blendRgb(data, pxIdx, COAST_INK, 0.78);
        continue;
      }

      const isBorder =
        (owner[i - 1] ?? myOwner) !== myOwner ||
        (owner[i + 1] ?? myOwner) !== myOwner ||
        (owner[i - clampedSize] ?? myOwner) !== myOwner ||
        (owner[i + clampedSize] ?? myOwner) !== myOwner;
      if (isBorder) {
        blendRgb(data, pxIdx, BORDER_INK, 0.80);
      }
    }
  }

  // Draw canonical lakes cleanly over dry land
  for (const lake of CANONICAL_LAKES) {
    const cx = (lake.cx / TERRA_CONA_RELIEF_WORLD_EXTENT) * (clampedSize - 1);
    const cz = (lake.cz / TERRA_CONA_RELIEF_WORLD_EXTENT) * (clampedSize - 1);
    const rx = (lake.rx / TERRA_CONA_RELIEF_WORLD_EXTENT) * (clampedSize - 1);
    const rz = (lake.rz / TERRA_CONA_RELIEF_WORLD_EXTENT) * (clampedSize - 1);
    const x0 = Math.max(0, Math.floor(cx - rx - 2));
    const x1 = Math.min(clampedSize - 1, Math.ceil(cx + rx + 2));
    const z0 = Math.max(0, Math.floor(cz - rz - 2));
    const z1 = Math.min(clampedSize - 1, Math.ceil(cz + rz + 2));
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const nx = (x - cx) / rx;
        const nz = (z - cz) / rz;
        const d = nx * nx + nz * nz;
        const idx = (z * clampedSize + x) * 4;
        if (d <= 0.85) writeRgb(data, idx, WATER_FEATURE);
        else if (d <= 1.12) blendRgb(data, idx, WATER_EDGE, 0.68);
      }
    }
  }

  // Draw canonical rivers (soft slate-blue polylines)
  const riverHalfWidthWu = 2.6;
  const riverEdgeWidthWu = 4.0;
  const riverHalfSq = riverHalfWidthWu * riverHalfWidthWu;
  const riverEdgeSq = riverEdgeWidthWu * riverEdgeWidthWu;
  for (const poly of CANONICAL_RIVERS) {
    for (let s = 0; s + 1 < poly.length; s += 1) {
      const a = poly[s]!;
      const b = poly[s + 1]!;
      const minX = Math.max(0, Math.floor((Math.min(a[0], b[0]) - 6) / scaleToWorld));
      const maxX = Math.min(clampedSize - 1, Math.ceil((Math.max(a[0], b[0]) + 6) / scaleToWorld));
      const minZ = Math.max(0, Math.floor((Math.min(a[1], b[1]) - 6) / scaleToWorld));
      const maxZ = Math.min(clampedSize - 1, Math.ceil((Math.max(a[1], b[1]) + 6) / scaleToWorld));
      for (let z = minZ; z <= maxZ; z += 1) {
        const wz = z * scaleToWorld;
        for (let x = minX; x <= maxX; x += 1) {
          const wx = x * scaleToWorld;
          const dSq = pointToSegmentDistSq(wx, wz, a[0], a[1], b[0], b[1]);
          if (dSq > riverEdgeSq) continue;
          const cellIdx = z * clampedSize + x;
          if (land[cellIdx] === 0) continue; // Terminate rivers cleanly at coastline ink
          const idx = cellIdx * 4;
          if (dSq <= riverHalfSq) blendRgb(data, idx, WATER_FEATURE, 0.92);
          else blendRgb(data, idx, WATER_EDGE, 0.35);
        }
      }
    }
  }

  // Stamp subtle ringed capital markers (scaled relative to raster resolution)
  const dotScale = clampedSize / TERRA_CONA_POLITICAL_MAP_SIZE;
  for (const realm of TERRA_CONA_REALMS) {
    stampCircle(data, clampedSize, realm.capitalX, realm.capitalY, 3.3 * dotScale, CAPITAL_RING, 0.95);
    stampCircle(data, clampedSize, realm.capitalX, realm.capitalY, 2.0 * dotScale, CAPITAL_DOT, 1);
  }

  const buffer: TerraConaPoliticalMapBuffer = { width: clampedSize, height: clampedSize, data };
  if (clampedSize === TERRA_CONA_POLITICAL_MAP_SIZE) {
    cachedPoliticalBuffer = buffer;
    return { width: buffer.width, height: buffer.height, data: new Uint8Array(buffer.data) };
  }
  return buffer;
}
