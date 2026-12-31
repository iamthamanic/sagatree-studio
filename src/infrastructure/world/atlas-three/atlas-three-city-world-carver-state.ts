/**
 * atlas-three-city-world-carver-state — Lightweight module state bridging the active
 * `CityWorldCarver` between `AtlasThreeCityBlueprintLayer`, chunked world terrain
 * carving (`sampleElevation`), `aCitySurface`, and the animated Solavis water shader (`uCityWaterHeightTex`).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-world-carver-state.ts
 */

import * as THREE from 'three';
import {
  applyCityWorldCarverToBaseElevation,
  sampleCityWorldSurfaceWeights,
  sampleCityWorldWaterMask,
  type CityWorldCarver,
} from '../../../domains/world/city-blueprint';

let activeCarver: CityWorldCarver | null = null;
let carverRevision = 0;
let cityWaterTex: THREE.DataTexture | null = null;
let cityWaterTexRevision = -1;
let cityWaterTexMin = NaN;
let cityWaterTexMax = NaN;
const carverListeners = new Set<(carver: CityWorldCarver | null, revision: number) => void>();

export function setActiveCityWorldCarver(next: CityWorldCarver | null): void {
  if (activeCarver === next) return;
  if (
    activeCarver &&
    next &&
    activeCarver.slug === next.slug &&
    activeCarver.anchorX === next.anchorX &&
    activeCarver.anchorZ === next.anchorZ &&
    activeCarver.worldDiameter === next.worldDiameter &&
    activeCarver.resolution === next.resolution &&
    activeCarver.waterLevel === next.waterLevel &&
    activeCarver.urbanY === next.urbanY &&
    activeCarver.lakeCells === next.lakeCells &&
    activeCarver.canalCells === next.canalCells &&
    activeCarver.islandCells === next.islandCells &&
    activeCarver.bridgeSpans.length === next.bridgeSpans.length
  ) {
    return;
  }
  activeCarver = next;
  carverRevision += 1;
  for (const listener of carverListeners) {
    listener(activeCarver, carverRevision);
  }
}

export function getActiveCityWorldCarver(): CityWorldCarver | null {
  return activeCarver;
}

export function getActiveCityWorldCarverRevision(): number {
  return carverRevision;
}

export function onActiveCityWorldCarverChange(
  listener: (carver: CityWorldCarver | null, revision: number) => void,
): () => void {
  carverListeners.add(listener);
  return () => {
    carverListeners.delete(listener);
  };
}

export function applyActiveCityCarverToElevation(
  baseElev: number,
  wx: number,
  wz: number,
): number {
  return applyCityWorldCarverToBaseElevation(activeCarver, baseElev, wx, wz);
}

export function sampleActiveCityMicroDetailMask(wx: number, wz: number): number {
  if (!activeCarver) return 1;
  if (
    wx < activeCarver.boundsMinX ||
    wx > activeCarver.boundsMaxX ||
    wz < activeCarver.boundsMinZ ||
    wz > activeCarver.boundsMaxZ
  ) {
    return 1;
  }
  // Suppress terrain micro-bumps cleanly inside carved city footprint.
  return 0.08;
}

export function sampleActiveCityWaterMask(wx: number, wz: number): 0 | 1 | 2 | 3 {
  return sampleCityWorldWaterMask(activeCarver, wx, wz);
}

export function sampleActiveCitySurfaceWeights(
  wx: number,
  wz: number,
  out: [number, number, number, number],
): [number, number, number, number] {
  return sampleCityWorldSurfaceWeights(activeCarver, wx, wz, out);
}

/**
 * Returns or updates the `256×256` local carved-city height DataTexture bound to
 * `uCityWaterHeightTex` inside `WATER_FRAGMENT` so the ONE animated Solavis water shader
 * displays crisp depth, foam, and caustics through Silvesse, Edal See & canals!
 */
export function syncActiveCityWaterHeightTexture(
  heightMin: number,
  heightMax: number,
): {
  readonly texture: THREE.DataTexture | null;
  readonly active: boolean;
  readonly bounds: readonly [number, number, number, number];
} {
  if (!activeCarver) {
    return { texture: cityWaterTex, active: false, bounds: [0, 0, 0, 0] };
  }
  const c = activeCarver;
  const bounds: readonly [number, number, number, number] = [
    c.boundsMinX,
    c.boundsMinZ,
    c.boundsMaxX - c.boundsMinX,
    c.boundsMaxZ - c.boundsMinZ,
  ];
  if (
    cityWaterTex &&
    cityWaterTexRevision === carverRevision &&
    cityWaterTexMin === heightMin &&
    cityWaterTexMax === heightMax
  ) {
    return { texture: cityWaterTex, active: true, bounds };
  }

  const res = c.resolution;
  const count = res * res;
  const invRange = 1 / Math.max(1e-3, heightMax - heightMin);
  const rgba = new Uint16Array(count * 4);
  const alphaHalf = THREE.DataUtils.toHalfFloat(1);
  // Fast 2-pass Chamfer signed distance-to-shore (world units): <0 water, >0 dry land.
  const cellX = (c.boundsMaxX - c.boundsMinX) / Math.max(1, res - 1);
  const cellZ = (c.boundsMaxZ - c.boundsMinZ) / Math.max(1, res - 1);
  const stepOrtho = 0.5 * (cellX + cellZ);
  const stepDiag = Math.hypot(cellX, cellZ);
  const INF_DIST = 1e6;
  const distToDry = new Float32Array(count);
  const distToWater = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const isWater = (c.waterMask[i] === 1 || c.waterMask[i] === 2) && c.blendWeights[i]! > 0.05;
    distToDry[i] = isWater ? INF_DIST : 0;
    distToWater[i] = isWater ? 0 : INF_DIST;
  }
  const relaxChamfer = (dist: Float32Array): void => {
    for (let z = 0; z < res; z += 1) {
      const row = z * res;
      for (let x = 0; x < res; x += 1) {
        const i = row + x;
        let d = dist[i]!;
        if (x > 0 && dist[i - 1]! + stepOrtho < d) d = dist[i - 1]! + stepOrtho;
        if (z > 0) {
          const prevRow = i - res;
          if (dist[prevRow]! + stepOrtho < d) d = dist[prevRow]! + stepOrtho;
          if (x > 0 && dist[prevRow - 1]! + stepDiag < d) d = dist[prevRow - 1]! + stepDiag;
          if (x < res - 1 && dist[prevRow + 1]! + stepDiag < d) d = dist[prevRow + 1]! + stepDiag;
        }
        dist[i] = d;
      }
    }
    for (let z = res - 1; z >= 0; z -= 1) {
      const row = z * res;
      for (let x = res - 1; x >= 0; x -= 1) {
        const i = row + x;
        let d = dist[i]!;
        if (x < res - 1 && dist[i + 1]! + stepOrtho < d) d = dist[i + 1]! + stepOrtho;
        if (z < res - 1) {
          const nextRow = i + res;
          if (dist[nextRow]! + stepOrtho < d) d = dist[nextRow]! + stepOrtho;
          if (x > 0 && dist[nextRow - 1]! + stepDiag < d) d = dist[nextRow - 1]! + stepDiag;
          if (x < res - 1 && dist[nextRow + 1]! + stepDiag < d) d = dist[nextRow + 1]! + stepDiag;
        }
        dist[i] = d;
      }
    }
  };
  relaxChamfer(distToDry);
  relaxChamfer(distToWater);

  // Pack R=normHeight, G=signed shore SDF (matches WATER_FRAGMENT ±24 wu), B=organic carver weight.
  for (let i = 0; i < count; i += 1) {
    const h = c.targetHeights[i]!;
    const bw = c.blendWeights[i]!;
    const normH = Math.max(0, Math.min(1, (h - heightMin) * invRange));
    const isWater = (c.waterMask[i] === 1 || c.waterMask[i] === 2) && bw > 0.05;
    const coastDistWu = isWater ? -Math.min(24, distToDry[i]!) : Math.min(24, distToWater[i]!);
    const sdfNorm = Math.max(0, Math.min(1, 0.5 + coastDistWu / 48.0));
    const nearCarvedWater = isWater || c.waterMask[i] === 3 || distToWater[i]! <= 3.5;
    const off = i * 4;
    rgba[off] = THREE.DataUtils.toHalfFloat(normH);
    rgba[off + 1] = THREE.DataUtils.toHalfFloat(sdfNorm);
    rgba[off + 2] = THREE.DataUtils.toHalfFloat(nearCarvedWater ? bw : 0);
    rgba[off + 3] = alphaHalf;
  }

  if (cityWaterTex) {
    cityWaterTex.dispose();
  }
  const tex = new THREE.DataTexture(rgba, res, res, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.needsUpdate = true;
  cityWaterTex = tex;
  cityWaterTexRevision = carverRevision;
  cityWaterTexMin = heightMin;
  cityWaterTexMax = heightMax;
  return { texture: tex, active: true, bounds };
}

export function disposeActiveCityWaterHeightTexture(): void {
  if (cityWaterTex) {
    cityWaterTex.dispose();
    cityWaterTex = null;
  }
  cityWaterTexRevision = -1;
  cityWaterTexMin = NaN;
  cityWaterTexMax = NaN;
}
