/**
 * city-placement-rules — Pure, world-agnostic spatial placement & exclusion rules
 * for CityBlueprintV1 3D mounting:
 *   - 0 buildings in water, lakes, canals, or steep banks (center + 4 corners + margin)
 *   - 0 streets or plazas under building footprints
 *   - Strict facade-parallel street/canal alignment & wall-to-wall OBB packing
 *   - 0 bridges on dry pavement (midpoint over rendered water, both abutments on dry land)
 *
 * Pure domain module: no React, Three.js, DOM, HTTP, or Host SDK imports.
 * Location: src/domains/world/city-blueprint/city-placement-rules.ts
 */

import type {
  CityBlueprintBridge,
  CityBlueprintPoint2D,
  CityBlueprintV1,
} from './types.ts';

const DEG2RAD = Math.PI / 180;

export const CITY_WATER_MARGIN_WU = 0.62;
export const CITY_STREET_CLEARANCE_WU = 0.14;
export const CITY_MAX_FOOTPRINT_SLOPE = 0.42;

type Seg2D = {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly halfW: number;
  readonly widthWu: number;
  readonly len: number;
  readonly tx: number;
  readonly tz: number;
  readonly edgeKey: string;
  readonly startDist: number;
};

type LakePoly = {
  readonly ring: ReadonlyArray<readonly [number, number]>;
  readonly islands: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

type PlazaEllipse = {
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
  readonly cosR: number;
  readonly sinR: number;
  readonly maxR: number;
};

export type CityPlacementExclusionIndex = {
  readonly canals: readonly Seg2D[];
  readonly lakes: readonly LakePoly[];
  readonly streets: readonly Seg2D[];
  readonly plazas: readonly PlazaEllipse[];
};

export type EdgeHit = {
  readonly dist: number;
  readonly halfWidth: number;
  readonly edgeDist: number;
  readonly tx: number;
  readonly tz: number;
  readonly closestX: number;
  readonly closestZ: number;
  readonly edgeKey: string;
  readonly distAlongEdge: number;
};

export type FootprintEvalResult = {
  readonly ok: boolean;
  readonly reason?: 'water' | 'canal' | 'lake' | 'slope' | 'street' | 'plaza';
  readonly minY: number;
  readonly maxY: number;
  readonly slope: number;
};

export type OrientedFootprint2D = {
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly halfW: number;
  readonly halfD: number;
};

function toWorld(
  bx: number,
  by: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): readonly [number, number] {
  const w = Math.max(1, bp.bounds.width);
  const h = Math.max(1, bp.bounds.height);
  return [
    anchorX + (bx / w - 0.5) * worldDiameter,
    anchorZ + (by / h - 0.5) * worldDiameter,
  ];
}

function buildSegments(
  lines: ReadonlyArray<{ readonly id: string; readonly points: readonly CityBlueprintPoint2D[]; readonly width: number }>,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
  widthScale: number,
  minWidthWu: number,
  kindPrefix: string,
): Seg2D[] {
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const out: Seg2D[] = [];
  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li]!;
    if (line.points.length < 2) continue;
    const widthWu = Math.max(minWidthWu, line.width * unitPerCu * widthScale);
    const halfW = widthWu * 0.5;
    let accum = 0;
    for (let i = 0; i < line.points.length - 1; i += 1) {
      const [ax, az] = toWorld(line.points[i]![0], line.points[i]![1], bp, anchorX, anchorZ, worldDiameter);
      const [bx, bz] = toWorld(line.points[i + 1]![0], line.points[i + 1]![1], bp, anchorX, anchorZ, worldDiameter);
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      out.push({
        ax,
        az,
        bx,
        bz,
        minX: ax < bx ? ax : bx,
        maxX: ax > bx ? ax : bx,
        minZ: az < bz ? az : bz,
        maxZ: az > bz ? az : bz,
        halfW,
        widthWu,
        len,
        tx: dx / len,
        tz: dz / len,
        edgeKey: `${kindPrefix}:${line.id || li}`,
        startDist: accum,
      });
      accum += len;
    }
  }
  return out;
}

function pointInRing(x: number, z: number, ring: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!;
    const [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function buildRing(
  pts: readonly CityBlueprintPoint2D[],
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): Array<readonly [number, number]> {
  return pts.map(([x, y]) => toWorld(x, y, bp, anchorX, anchorZ, worldDiameter));
}

export function buildCityPlacementExclusionIndex(args: {
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly streetWidthScale?: number;
  readonly minStreetWidthWu?: number;
  readonly canalWidthScale?: number;
  readonly minCanalWidthWu?: number;
}): CityPlacementExclusionIndex {
  const {
    bp,
    anchorX,
    anchorZ,
    worldDiameter,
    streetWidthScale = 1.0,
    minStreetWidthWu = 0.24,
    canalWidthScale = 0.68,
    minCanalWidthWu = 0.35,
  } = args;
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);

  const canals = buildSegments(bp.water.canals, bp, anchorX, anchorZ, worldDiameter, canalWidthScale, minCanalWidthWu, 'cn');
  const streets = buildSegments(bp.streets, bp, anchorX, anchorZ, worldDiameter, streetWidthScale, minStreetWidthWu, 'st');

  const lakes: LakePoly[] = [];
  for (const lake of bp.water.lakes) {
    if (lake.points.length < 3) continue;
    const ring = buildRing(lake.points, bp, anchorX, anchorZ, worldDiameter);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const islands = (lake.islands ?? [])
      .filter((isl) => isl.points.length >= 3)
      .map((isl) => buildRing(isl.points, bp, anchorX, anchorZ, worldDiameter));
    lakes.push({ ring, islands, minX, maxX, minZ, maxZ });
  }

  const plazas: PlazaEllipse[] = [];
  for (const pl of bp.plazas) {
    const [cx, cz] = toWorld(pl.cx, pl.cy, bp, anchorX, anchorZ, worldDiameter);
    const rx = Math.max(0.45, pl.rx * unitPerCu);
    const rz = Math.max(0.45, pl.ry * unitPerCu);
    const rotRad = -pl.rot * DEG2RAD;
    plazas.push({
      cx,
      cz,
      rx,
      rz,
      cosR: Math.cos(rotRad),
      sinR: Math.sin(rotRad),
      maxR: Math.max(rx, rz),
    });
  }

  return { canals, lakes, streets, plazas };
}

function queryNearestSeg(segs: readonly Seg2D[], wx: number, wz: number, maxEdgeDist: number): EdgeHit | null {
  let bestEdgeDist = maxEdgeDist;
  let best: EdgeHit | null = null;
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i]!;
    const boundPad = bestEdgeDist + s.halfW;
    if (wx < s.minX - boundPad || wx > s.maxX + boundPad || wz < s.minZ - boundPad || wz > s.maxZ + boundPad) {
      continue;
    }
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const t = Math.max(0, Math.min(1, ((wx - s.ax) * dx + (wz - s.az) * dz) / (s.len * s.len)));
    const cx = s.ax + dx * t;
    const cz = s.az + dz * t;
    const dist = Math.hypot(wx - cx, wz - cz);
    const edgeDist = dist - s.halfW;
    if (edgeDist < bestEdgeDist) {
      bestEdgeDist = edgeDist;
      best = {
        dist,
        halfWidth: s.halfW,
        edgeDist,
        tx: s.tx,
        tz: s.tz,
        closestX: cx,
        closestZ: cz,
        edgeKey: s.edgeKey,
        distAlongEdge: s.startDist + t * s.len,
      };
    }
  }
  return best;
}

export function isPointInCityLake(index: CityPlacementExclusionIndex, wx: number, wz: number): boolean {
  for (let i = 0; i < index.lakes.length; i += 1) {
    const l = index.lakes[i]!;
    if (wx < l.minX || wx > l.maxX || wz < l.minZ || wz > l.maxZ) continue;
    if (!pointInRing(wx, wz, l.ring)) continue;
    if (l.islands.some((isl) => pointInRing(wx, wz, isl))) continue;
    return true;
  }
  return false;
}

export function queryNearestCityCanal(
  index: CityPlacementExclusionIndex,
  wx: number,
  wz: number,
  maxEdgeDist = Infinity,
): EdgeHit | null {
  return queryNearestSeg(index.canals, wx, wz, maxEdgeDist);
}

export function queryNearestCityStreet(
  index: CityPlacementExclusionIndex,
  wx: number,
  wz: number,
  maxEdgeDist = Infinity,
): EdgeHit | null {
  return queryNearestSeg(index.streets, wx, wz, maxEdgeDist);
}

export function isPointInCityPlaza(
  index: CityPlacementExclusionIndex,
  wx: number,
  wz: number,
  marginWu = 0,
): boolean {
  for (let i = 0; i < index.plazas.length; i += 1) {
    const p = index.plazas[i]!;
    const dx = wx - p.cx;
    const dz = wz - p.cz;
    if (Math.abs(dx) > p.maxR + marginWu || Math.abs(dz) > p.maxR + marginWu) continue;
    const lx = dx * p.cosR - dz * p.sinR;
    const lz = dx * p.sinR + dz * p.cosR;
    const rx = p.rx + marginWu;
    const rz = p.rz + marginWu;
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1) return true;
  }
  return false;
}

function sampleFootprintPoints(
  wx: number,
  wz: number,
  rotRad: number,
  halfW: number,
  halfD: number,
): Array<readonly [number, number]> {
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const rotPt = (lx: number, lz: number): readonly [number, number] => [
    wx + lx * cos + lz * sin,
    wz - lx * sin + lz * cos,
  ];
  return [
    [wx, wz],
    rotPt(halfW, halfD),
    rotPt(halfW, -halfD),
    rotPt(-halfW, halfD),
    rotPt(-halfW, -halfD),
    rotPt(halfW, 0),
    rotPt(-halfW, 0),
    rotPt(0, halfD),
    rotPt(0, -halfD),
  ];
}

/**
 * Exact 2D Liang-Barsky test: does segment `(ax, az) -> (bx, bz)` intersect the
 * oriented box centered at `(wx, wz)` rotated by `rotRad` with expanded half-extents `(halfW+pad, halfD+pad)`?
 */
export function segmentIntersectsExpandedOBB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  wx: number,
  wz: number,
  rotRad: number,
  halfW: number,
  halfD: number,
  padWu: number,
): boolean {
  const ew = halfW + padWu;
  const ed = halfD + padWu;
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  // Inverse of R_y(rotRad) (matching sampleFootprintPoints: wx + lx*cos + lz*sin, wz - lx*sin + lz*cos)
  const dax = ax - wx;
  const daz = az - wz;
  const dbx = bx - wx;
  const dbz = bz - wz;
  const x0 = dax * cos - daz * sin;
  const z0 = dax * sin + daz * cos;
  const x1 = dbx * cos - dbz * sin;
  const z1 = dbx * sin + dbz * cos;
  const dx = x1 - x0;
  const dz = z1 - z0;

  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, x0 + ew) && clip(dx, ew - x0) && clip(-dz, z0 + ed) && clip(dz, ed - z0);
}

function anySegIntersectsOBB(
  segs: readonly Seg2D[],
  wx: number,
  wz: number,
  rotRad: number,
  halfW: number,
  halfD: number,
  clearanceWu: number,
): boolean {
  const diag = Math.hypot(halfW, halfD);
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i]!;
    const pad = s.halfW + clearanceWu;
    const bound = diag + pad;
    if (wx < s.minX - bound || wx > s.maxX + bound || wz < s.minZ - bound || wz > s.maxZ + bound) {
      continue;
    }
    if (segmentIntersectsExpandedOBB(s.ax, s.az, s.bx, s.bz, wx, wz, rotRad, halfW, halfD, pad)) {
      return true;
    }
  }
  return false;
}

function lakeIntersectsExpandedOBB(
  index: CityPlacementExclusionIndex,
  wx: number,
  wz: number,
  rotRad: number,
  halfW: number,
  halfD: number,
  marginWu: number,
): boolean {
  const bound = Math.hypot(halfW, halfD) + marginWu;
  for (let i = 0; i < index.lakes.length; i += 1) {
    const l = index.lakes[i]!;
    if (wx < l.minX - bound || wx > l.maxX + bound || wz < l.minZ - bound || wz > l.maxZ + bound) {
      continue;
    }
    const ring = l.ring;
    for (let k = 0; k < ring.length; k += 1) {
      const a = ring[k]!;
      const b = ring[(k + 1) % ring.length]!;
      if (segmentIntersectsExpandedOBB(a[0], a[1], b[0], b[1], wx, wz, rotRad, halfW, halfD, marginWu)) {
        return true;
      }
    }
  }
  return false;
}

export function evaluateBuildingFootprint(args: {
  readonly index: CityPlacementExclusionIndex;
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly dryMinY: number;
  readonly waterMarginWu?: number;
  readonly streetClearanceWu?: number;
  readonly maxSlope?: number;
  readonly allowPlazaEdge?: boolean;
}): FootprintEvalResult {
  const {
    index,
    wx,
    wz,
    rotRad,
    halfW,
    halfD,
    sampleY,
    dryMinY,
    waterMarginWu = CITY_WATER_MARGIN_WU,
    streetClearanceWu = CITY_STREET_CLEARANCE_WU,
    maxSlope = CITY_MAX_FOOTPRINT_SLOPE,
    allowPlazaEdge = false,
  } = args;

  const waterPts = sampleFootprintPoints(wx, wz, rotRad, halfW + waterMarginWu, halfD + waterMarginWu);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < waterPts.length; i += 1) {
    const [px, pz] = waterPts[i]!;
    const y = sampleY(px, pz);
    if (!Number.isFinite(y) || y <= dryMinY) {
      return { ok: false, reason: 'water', minY: y, maxY: y, slope: Infinity };
    }
    if (i < 5) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (isPointInCityLake(index, px, pz)) {
      return { ok: false, reason: 'lake', minY, maxY, slope: 0 };
    }
    if (queryNearestCityCanal(index, px, pz, 0.0) !== null) {
      return { ok: false, reason: 'canal', minY, maxY, slope: 0 };
    }
  }

  if (anySegIntersectsOBB(index.canals, wx, wz, rotRad, halfW, halfD, waterMarginWu)) {
    return { ok: false, reason: 'canal', minY, maxY, slope: 0 };
  }
  if (lakeIntersectsExpandedOBB(index, wx, wz, rotRad, halfW, halfD, waterMarginWu)) {
    return { ok: false, reason: 'lake', minY, maxY, slope: 0 };
  }

  const span = Math.max(0.5, 2 * (Math.max(halfW, halfD) + waterMarginWu));
  const slope = (maxY - minY) / span;
  if (slope > maxSlope) {
    return { ok: false, reason: 'slope', minY, maxY, slope };
  }

  if (anySegIntersectsOBB(index.streets, wx, wz, rotRad, halfW, halfD, streetClearanceWu)) {
    return { ok: false, reason: 'street', minY, maxY, slope };
  }
  if (!allowPlazaEdge) {
    const clearPts = sampleFootprintPoints(wx, wz, rotRad, halfW + streetClearanceWu, halfD + streetClearanceWu);
    for (let i = 0; i < clearPts.length; i += 1) {
      const [px, pz] = clearPts[i]!;
      if (isPointInCityPlaza(index, px, pz, streetClearanceWu * 0.5)) {
        return { ok: false, reason: 'plaza', minY, maxY, slope };
      }
    }
  }

  return { ok: true, minY, maxY, slope };
}

function alignToTangent(tx: number, tz: number, fallbackRotRad: number): number {
  const bestAngle = Math.atan2(-tz, tx);
  const diff = Math.atan2(Math.sin(fallbackRotRad - bestAngle), Math.cos(fallbackRotRad - bestAngle));
  return bestAngle + Math.round(diff / Math.PI) * Math.PI;
}

export type PlacedResidentialLot = {
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly edgeKind: 'street' | 'canal' | 'free';
  readonly edgeKey: string;
  readonly distAlongEdge: number;
  readonly edgeDist: number;
};

export function placeAndAlignResidentialLot(args: {
  readonly index: CityPlacementExclusionIndex;
  readonly rawX: number;
  readonly rawZ: number;
  readonly fallbackRotRad: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly dryMinY: number;
  readonly waterMarginWu?: number;
  readonly streetClearanceWu?: number;
  readonly maxSlope?: number;
  readonly maxSnapDistWu?: number;
}): PlacedResidentialLot | null {
  const {
    index,
    rawX,
    rawZ,
    fallbackRotRad,
    halfW,
    halfD,
    sampleY,
    dryMinY,
    waterMarginWu = CITY_WATER_MARGIN_WU,
    streetClearanceWu = CITY_STREET_CLEARANCE_WU,
    maxSlope = CITY_MAX_FOOTPRINT_SLOPE,
    maxSnapDistWu = 10,
  } = args;

  const streetHit = queryNearestCityStreet(index, rawX, rawZ, maxSnapDistWu);
  const canalHit = queryNearestCityCanal(index, rawX, rawZ, maxSnapDistWu);
  const preferCanal = canalHit !== null && (streetHit === null || canalHit.edgeDist < streetHit.edgeDist - 0.15);
  const edge = preferCanal ? canalHit : streetHit;
  const edgeKind: 'street' | 'canal' | 'free' = edge ? (preferCanal ? 'canal' : 'street') : 'free';
  const rotRad = edge ? alignToTangent(edge.tx, edge.tz, fallbackRotRad) : fallbackRotRad;

  const candidates: Array<readonly [number, number]> = [[rawX, rawZ]];
  if (edge) {
    const nx = -edge.tz;
    const nz = edge.tx;
    const sideDot = (rawX - edge.closestX) * nx + (rawZ - edge.closestZ) * nz;
    const sign = sideDot >= 0 ? 1 : -1;
    const minSetback =
      edge.halfWidth + halfD + (preferCanal ? waterMarginWu + 0.16 : streetClearanceWu + 0.14);
    for (const extra of [0.0, 0.35, 0.85, 1.45]) {
      const dist = minSetback + extra;
      candidates.push([edge.closestX + nx * sign * dist, edge.closestZ + nz * sign * dist]);
    }
    candidates.push([edge.closestX - nx * sign * minSetback, edge.closestZ - nz * sign * minSetback]);
  }

  for (const [cx, cz] of candidates) {
    const ev = evaluateBuildingFootprint({
      index,
      wx: cx,
      wz: cz,
      rotRad,
      halfW,
      halfD,
      sampleY,
      dryMinY,
      waterMarginWu,
      streetClearanceWu,
      maxSlope,
    });
    if (ev.ok) {
      return {
        wx: cx,
        wz: cz,
        rotRad,
        edgeKind,
        edgeKey: edge ? edge.edgeKey : 'free',
        distAlongEdge: edge ? edge.distAlongEdge : 0,
        edgeDist: edge ? Math.hypot(cx - edge.closestX, cz - edge.closestZ) - edge.halfWidth : Infinity,
      };
    }
  }
  return null;
}

/**
 * Exact 2D Separating Axis Theorem (SAT) overlap test between two oriented footprints.
 * `alongFactor` < 1 allows narrow brick houses & karree blocks to sit tightly wall-to-wall.
 */
export function footprintsOverlapOBB(
  a: OrientedFootprint2D,
  b: OrientedFootprint2D,
  alongFactor = 0.88,
  depthFactor = 0.92,
): boolean {
  const dx = b.wx - a.wx;
  const dz = b.wz - a.wz;
  const ahw = a.halfW * alongFactor;
  const ahd = a.halfD * depthFactor;
  const bhw = b.halfW * alongFactor;
  const bhd = b.halfD * depthFactor;
  const maxR = Math.hypot(ahw, ahd) + Math.hypot(bhw, bhd);
  if (dx * dx + dz * dz > maxR * maxR) return false;

  const ax0 = Math.cos(a.rotRad);
  const az0 = -Math.sin(a.rotRad);
  const ax1 = Math.sin(a.rotRad);
  const az1 = Math.cos(a.rotRad);
  const bx0 = Math.cos(b.rotRad);
  const bz0 = -Math.sin(b.rotRad);
  const bx1 = Math.sin(b.rotRad);
  const bz1 = Math.cos(b.rotRad);

  const axes: ReadonlyArray<readonly [number, number]> = [
    [ax0, az0],
    [ax1, az1],
    [bx0, bz0],
    [bx1, bz1],
  ];
  for (const [ux, uz] of axes) {
    const dist = Math.abs(dx * ux + dz * uz);
    const ra = ahw * Math.abs(ax0 * ux + az0 * uz) + ahd * Math.abs(ax1 * ux + az1 * uz);
    const rb = bhw * Math.abs(bx0 * ux + bz0 * uz) + bhd * Math.abs(bx1 * ux + bz1 * uz);
    if (dist >= ra + rb) return false;
  }
  return true;
}

export function findDryLandmarkSpot(args: {
  readonly index: CityPlacementExclusionIndex;
  readonly rawX: number;
  readonly rawZ: number;
  readonly rotRad: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly dryMinY: number;
  readonly waterMarginWu?: number;
  readonly streetClearanceWu?: number;
  readonly maxSlope?: number;
}): { readonly wx: number; readonly wz: number } | null {
  const { index, rawX, rawZ, rotRad, halfW, halfD, sampleY, dryMinY, waterMarginWu, streetClearanceWu, maxSlope } = args;
  const check = (x: number, z: number, allowPlazaEdge: boolean): boolean =>
    evaluateBuildingFootprint({
      index,
      wx: x,
      wz: z,
      rotRad,
      halfW,
      halfD,
      sampleY,
      dryMinY,
      waterMarginWu,
      streetClearanceWu,
      maxSlope,
      allowPlazaEdge,
    }).ok;

  if (check(rawX, rawZ, true)) return { wx: rawX, wz: rawZ };
  for (const radius of [0.9, 1.8, 2.9, 4.2, 5.6, 7.2, 8.8]) {
    const steps = radius < 2.5 ? 8 : radius < 6 ? 12 : 16;
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      const cx = rawX + Math.cos(a) * radius;
      const cz = rawZ + Math.sin(a) * radius;
      if (check(cx, cz, true)) return { wx: cx, wz: cz };
    }
  }
  return null;
}

export type ValidatedBridgePlacement = {
  readonly wx: number;
  readonly wz: number;
  readonly rotRad: number;
  readonly deckY: number;
  readonly spanWu: number;
};

/**
 * Validates that a bridge sits strictly over rendered water (terrain below water level, lake, or canal)
 * AND that both abutments touch dry land (outside water/canal/lake). Rejects dry-pavement bridges.
 */
export function validateBridgeOverRenderedWater(args: {
  readonly bridge: CityBlueprintBridge;
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly index: CityPlacementExclusionIndex;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly waterLevel: number;
}): ValidatedBridgePlacement | null {
  const { bridge, bp, anchorX, anchorZ, worldDiameter, index, sampleY, waterLevel } = args;
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const [wx, wz] = toWorld(bridge.x, bridge.y, bp, anchorX, anchorZ, worldDiameter);
  const midY = sampleY(wx, wz);
  const midInLake = isPointInCityLake(index, wx, wz);
  const midCanal = queryNearestCityCanal(index, wx, wz, 0.22);
  const midWetTerrain = Number.isFinite(midY) && midY <= waterLevel + 0.06;
  if (!midWetTerrain && !midInLake && midCanal === null) return null;

  const baseSpan = Math.max(1.6, bridge.len * unitPerCu);
  const baseRot = -bridge.rot * DEG2RAD;
  const rotCandidates: number[] = [];
  if (midCanal) {
    // Crossing axis perpendicular to canal tangent
    rotCandidates.push(Math.atan2(-midCanal.tx, -midCanal.tz));
    rotCandidates.push(Math.atan2(midCanal.tx, midCanal.tz));
  }
  rotCandidates.push(baseRot);
  rotCandidates.push(baseRot + Math.PI * 0.5);

  const isDryBank = (x: number, z: number): boolean => {
    const y = sampleY(x, z);
    if (!Number.isFinite(y) || y <= waterLevel + 0.10) return false;
    if (isPointInCityLake(index, x, z)) return false;
    if (queryNearestCityCanal(index, x, z, 0.05) !== null) return false;
    return true;
  };

  for (const spanMul of [1.0, 1.25, 1.5]) {
    const halfSpan = baseSpan * 0.5 * spanMul;
    for (const rotRad of rotCandidates) {
      const dx = Math.cos(rotRad) * halfSpan;
      const dz = -Math.sin(rotRad) * halfSpan;
      const ax = wx + dx;
      const az = wz + dz;
      const bx = wx - dx;
      const bz = wz - dz;
      if (isDryBank(ax, az) && isDryBank(bx, bz)) {
        const deckY = Math.max(waterLevel + 0.32, (sampleY(ax, az) + sampleY(bx, bz)) * 0.5 + 0.08);
        return { wx, wz, rotRad, deckY, spanWu: halfSpan * 2 };
      }
    }
  }
  return null;
}
