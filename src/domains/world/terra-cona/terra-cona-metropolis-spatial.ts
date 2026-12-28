/**
 * terra-cona-metropolis-spatial — Deterministic PRNG, spatial hash grid & distance helpers.
 * Location: src/domains/world/terra-cona/terra-cona-metropolis-spatial.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 */

import { TERRA_CONA_CANONICAL_LAKES } from './terra-cona-hydrology';
import type {
  TerraConaBuildingInstance,
  TerraConaCanalSegment,
  TerraConaRoadSegment,
} from './terra-cona-metropolis-profiles';

const SPATIAL_CELL_SIZE = 4.0;

function isOnLakeSanctuaryIsland(wx: number, wz: number, extraPad = 0): boolean {
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const isl = TERRA_CONA_CANONICAL_LAKES[i]!.island;
    if (!isl) continue;
    const dx = wx - isl.cx;
    const dz = wz - isl.cz;
    const limit = isl.radius + 3.0 + extraPad;
    if (dx * dx + dz * dz < limit * limit) return true;
  }
  return false;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length) % list.length]!;
}

class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<number, TerraConaBuildingInstance[]>();
  private maxRadius = 0;

  constructor(cellSize = SPATIAL_CELL_SIZE) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cz: number): number {
    const safeX = Number.isFinite(cx) ? Math.max(-32767, Math.min(32767, cx)) : 0;
    const safeZ = Number.isFinite(cz) ? Math.max(-32767, Math.min(32767, cz)) : 0;
    return (safeX + 32768) * 65536 + (safeZ + 32768);
  }

  insert(item: TerraConaBuildingInstance): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cz = Math.floor(item.z / this.cellSize);
    const k = this.key(cx, cz);
    const bucket = this.cells.get(k);
    if (bucket) bucket.push(item);
    else this.cells.set(k, [item]);
    if (item.footprintRadius > this.maxRadius) this.maxRadius = item.footprintRadius;
  }

  overlaps(x: number, z: number, fp: number, pad: number): boolean {
    const searchR = fp + this.maxRadius + pad;
    const minCx = Math.floor((x - searchR) / this.cellSize);
    const maxCx = Math.floor((x + searchR) / this.cellSize);
    const minCz = Math.floor((z - searchR) / this.cellSize);
    const maxCz = Math.floor((z + searchR) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(this.key(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const existing = bucket[i]!;
          const minD = fp + existing.footprintRadius + pad;
          const dx = x - existing.x;
          const dz = z - existing.z;
          if (dx * dx + dz * dz < minD * minD) return true;
        }
      }
    }
    return false;
  }
}

function pointToSegmentDist(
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
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distanceToRoads(
  x: number,
  z: number,
  roads: readonly TerraConaRoadSegment[],
): number {
  let best = Infinity;
  for (let ri = 0; ri < roads.length; ri += 1) {
    const road = roads[ri]!;
    const pts = road.points;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const d = pointToSegmentDist(x, z, a.x, a.z, b.x, b.z) - road.width * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

function distanceToCanals(
  x: number,
  z: number,
  canals: readonly TerraConaCanalSegment[],
): number {
  let best = Infinity;
  for (let ci = 0; ci < canals.length; ci += 1) {
    const canal = canals[ci]!;
    const pts = canal.points;
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const d = pointToSegmentDist(x, z, a.x, a.z, b.x, b.z) - canal.width * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export {
  SPATIAL_CELL_SIZE,
  isOnLakeSanctuaryIsland,
  hashSeed,
  mulberry32,
  pick,
  SpatialHashGrid,
  pointToSegmentDist,
  distanceToRoads,
  distanceToCanals,
  normalizeAngleDiff,
};
