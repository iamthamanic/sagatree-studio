/**
 * atlas-default-world-heightfield — Procedural shared world heightfield synthesizer for Donalu.
 * Location: src/domains/world/atlas/atlas-default-world-heightfield.ts
 *
 * Pure domain — no React / Three.js / Host / Node built-ins.
 */
import {
  ATLAS_HEIGHTFIELD_FORMAT,
  ATLAS_HEIGHTFIELD_VERSION,
  type AtlasHeightfield,
} from './atlas-heightfield';
import type { UnifiedCanvasMaterial, UnifiedCanvasStroke } from './unified-canvas-doc';


function worldHash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function worldValueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = worldHash2D(ix, iz, seed);
  const b = worldHash2D(ix + 1, iz, seed);
  const c = worldHash2D(ix, iz + 1, seed);
  const d = worldHash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function worldFbm(x: number, z: number, seed: number): number {
  let acc = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i += 1) {
    acc += worldValueNoise(x * freq, z * freq, seed + i * 37) * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return acc;
}

function pointInWorldPoly(x: number, y: number, poly: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]![0];
    const yi = poly[i]![1];
    const xj = poly[j]![0];
    const yj = poly[j]![1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPtToSeg2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 <= 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * Build the ONE authoritative shared World Heightfield for the default world (Phase 1.1/1.2).
 * Continents (`Westmark` & `Ostmark`) rise smoothly above `waterLevel = 0`; ocean floor sits
 * cleanly below `waterLevel = 0` in the exact same raster — ONE physical coastline, zero
 * separate per-country/per-place floating islands.
 */
function buildSharedWorldHeightfieldFromRegions(input: {
  readonly continentPolys: readonly (readonly (readonly [number, number])[])[];
  readonly countryRegions: readonly {
    readonly material: UnifiedCanvasMaterial;
    readonly poly: readonly (readonly [number, number])[];
  }[];
  readonly rivers: readonly UnifiedCanvasStroke[];
  readonly settlementCenters: readonly (readonly [number, number])[];
}): AtlasHeightfield {
  const cols = 81;
  const rows = 81;
  const cellSize = 1000 / (cols - 1);
  const raw = new Float32Array(cols * rows);
  const seed = 4219;

  for (let r = 0; r < rows; r += 1) {
    const z = r * cellSize;
    for (let c = 0; c < cols; c += 1) {
      const x = c * cellSize;
      // Organic coastal warp so straight continent hulls read as natural bays & peninsulas
      const wx = x + (worldFbm(x * 0.0085, z * 0.0085, seed + 17) - 0.5) * 32;
      const wz = z + (worldFbm(x * 0.0085 + 19, z * 0.0085 + 11, seed + 53) - 0.5) * 32;
      const onContinent = input.continentPolys.some((poly) => pointInWorldPoly(wx, wz, poly));
      const idx = r * cols + c;
      if (!onContinent) {
        const shelf = worldFbm(x * 0.006, z * 0.006, seed + 7);
        raw[idx] = -6.5 - shelf * 5.5;
        continue;
      }

      let regionMat: UnifiedCanvasMaterial = 'gras';
      for (const reg of input.countryRegions) {
        if (pointInWorldPoly(wx, wz, reg.poly)) {
          regionMat = reg.material;
        }
      }
      const n = worldFbm(x * 0.011, z * 0.011, seed);
      const ridge = 1 - Math.abs(worldFbm(x * 0.017 + 7, z * 0.017 - 5, seed + 99) * 2 - 1);
      if (regionMat === 'stein') {
        // Eisengrat alpine highlands
        raw[idx] = 17 + n * 14 + ridge * ridge * 20;
      } else if (regionMat === 'sand') {
        // Sonnenküste warm coastal lowlands
        raw[idx] = 2.6 + n * 4.2;
      } else if (regionMat === 'erde') {
        // Südmark rolling hills & moors
        raw[idx] = 7.5 + n * 9.5 + ridge * 4.5;
      } else {
        // Nordreich fertile meadows & wooded hills
        raw[idx] = 5.4 + n * 8.6 + ridge * 3.4;
      }
    }
  }

  // Smooth coastal shelves & biome transitions (2 weighted box-filter passes)
  const smooth = new Float32Array(raw);
  const tmp = new Float32Array(raw.length);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        let acc = 0;
        let wSum = 0;
        for (let dr = -1; dr <= 1; dr += 1) {
          const rr = Math.max(0, Math.min(rows - 1, r + dr));
          for (let dc = -1; dc <= 1; dc += 1) {
            const cc = Math.max(0, Math.min(cols - 1, c + dc));
            const w = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
            acc += smooth[rr * cols + cc]! * w;
            wSum += w;
          }
        }
        tmp[r * cols + c] = acc / wSum;
      }
    }
    smooth.set(tmp);
  }

  // Carve river valleys slightly, keep settlements gently dry above water, taper outer world rim
  const heights: number[] = new Array(cols * rows);
  for (let r = 0; r < rows; r += 1) {
    const z = r * cellSize;
    for (let c = 0; c < cols; c += 1) {
      const x = c * cellSize;
      let h = smooth[r * cols + c]!;

      for (const rv of input.rivers) {
        let bestD = Infinity;
        for (let i = 0; i + 1 < rv.points.length; i += 1) {
          const a = rv.points[i]!;
          const b = rv.points[i + 1]!;
          bestD = Math.min(bestD, distPtToSeg2D(x, z, a[0], a[1], b[0], b[1]));
        }
        const riverW = Math.max(7, rv.width * 1.15);
        if (bestD < riverW * 1.8 && h > 0.5) {
          const t = Math.max(0, 1 - bestD / (riverW * 1.8));
          h = h * (1 - t * t * 0.55) + 0.6 * (t * t * 0.55);
        }
      }

      for (const [sx, sz] of input.settlementCenters) {
        const d = Math.hypot(x - sx, z - sz);
        if (d < 22) {
          const t = 1 - d / 22;
          const plateau = Math.max(4.8, Math.min(11, h));
          h = h * (1 - t * 0.6) + plateau * (t * 0.6);
        }
      }

      const edgeDist = Math.min(x, 1000 - x, z, 1000 - z);
      if (edgeDist < 45) {
        const et = Math.max(0, edgeDist / 45);
        const smoothEdge = et * et * (3 - 2 * et);
        h = -12 * (1 - smoothEdge) + h * smoothEdge;
      }

      heights[r * cols + c] = Math.round(h * 10) / 10;
    }
  }

  return {
    format: ATLAS_HEIGHTFIELD_FORMAT,
    version: ATLAS_HEIGHTFIELD_VERSION,
    assetRef: { kind: 'inline', version: ATLAS_HEIGHTFIELD_VERSION },
    originX: 0,
    originZ: 0,
    cellSize,
    cols,
    rows,
    heights,
    waterLevel: 0,
  };
}

export { buildSharedWorldHeightfieldFromRegions };
