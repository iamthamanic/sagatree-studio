/**
 * atlas-three-city-ground-streets — Culture-calibrated city ground/plinth palettes,
 * deterministic urban-core terracing, merged terrain-conforming street/canal ribbons,
 * radial-grid plazas, gate-to-overland road connectors, street-parallel lot alignment &
 * chamfered stone foundation plinths (strictly typed, zero box primitives).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-ground-streets.ts
 */

import * as THREE from 'three';
import {
  queryNearestWorldRoad,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_RELIEF_WATER_LEVEL,
  getTerraConaWorldRoadNetwork,
  type TerraConaBlueprintPlace,
} from '../../../domains/world/terra-cona';
import type {
  CityBlueprintLot,
  CityBlueprintPlaza,
  CityBlueprintPoint2D,
  CityBlueprintStreet,
  CityBlueprintV1,
} from '../../../domains/world/city-blueprint';
export {
  applyUrbanCoreTerracing,
  resolveCityGroundTintHex,
  resolveCityPlinthColorHex,
} from './atlas-three-city-ground-palettes';

const DEG2RAD = Math.PI / 180;
const UV_TILE_RATE = 0.28;
const MAX_RIBBON_SEG_WU = 1.2;
const MAX_PLAZA_RING_WU = 1.5;

function bpToWorld(
  bx: number,
  by: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): { readonly wx: number; readonly wz: number } {
  return {
    wx: anchorX + (bx / Math.max(1, bp.bounds.width) - 0.5) * worldDiameter,
    wz: anchorZ + (by / Math.max(1, bp.bounds.height) - 0.5) * worldDiameter,
  };
}

function subdivideWorldPolyline(
  worldPts: ReadonlyArray<readonly [number, number]>,
  maxSegWu = MAX_RIBBON_SEG_WU,
): Array<readonly [number, number]> {
  const finite = worldPts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (finite.length < 2) return [];
  const out: Array<readonly [number, number]> = [finite[0]!];
  for (let i = 0; i < finite.length - 1; i += 1) {
    const a = finite[i]!;
    const b = finite[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!Number.isFinite(len) || len < 0.02) continue;
    const steps = Math.max(1, Math.ceil(len / maxSegWu));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export type TerrainRibbonSpec = {
  readonly worldPoints: ReadonlyArray<readonly [number, number]>;
  readonly widthWu: number;
};

/**
 * Merges polylines into ONE terrain-conforming BufferGeometry (`[skirtL, curbL, center, curbR, skirtR]`),
 * <= 1.2 wu steps, loop-wrapped + foldback-safe tangents, upward-biased normals (`avgNormalY > 0.85`).
 */
export function buildMergedTerrainConformingRibbons(args: {
  readonly ribbons: readonly TerrainRibbonSpec[];
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly centerYOffset?: number;
  readonly curbYOffset?: number;
  readonly skirtDrop?: number;
  readonly maxSegWu?: number;
  readonly uvTileRate?: number;
  readonly clipWaterY?: number;
}): THREE.BufferGeometry | null {
  const {
    ribbons, anchorX, anchorZ, sampleY,
    centerYOffset = 0.082, curbYOffset = 0.068, skirtDrop = 0.2,
    maxSegWu = MAX_RIBBON_SEG_WU, uvTileRate = UV_TILE_RATE, clipWaterY,
  } = args;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const r of ribbons) {
    if (!Number.isFinite(r.widthWu) || r.widthWu <= 0) continue;
    const pts = subdivideWorldPolyline(r.worldPoints, maxSegWu);
    if (pts.length < 2) continue;
    const nPts = pts.length;
    const isClosed = nPts >= 3 && Math.hypot(pts[0]![0] - pts[nPts - 1]![0], pts[0]![1] - pts[nPts - 1]![1]) < 0.05;
    const halfW = Math.max(0.08, r.widthWu * 0.5);
    const skirtW = halfW + 0.14;
    const baseOffset = positions.length / 3;
    let accumLen = 0;
    let lastTx = 1;
    let lastTz = 0;
    const dryFlags: boolean[] = [];

    for (let i = 0; i < nPts; i += 1) {
      const curr = pts[i]!;
      if (i > 0) accumLen += Math.hypot(curr[0] - pts[i - 1]![0], curr[1] - pts[i - 1]![1]);
      const prevPt = i === 0 ? (isClosed ? pts[nPts - 2]! : curr) : pts[i - 1]!;
      const nextPt = i === nPts - 1 ? (isClosed ? pts[1]! : curr) : pts[i + 1]!;
      let tx = nextPt[0] - prevPt[0];
      let tz = nextPt[1] - prevPt[1];
      let len = Math.hypot(tx, tz);
      // Foldback/180° hairpin fallback so cross-section never collapses to zero width.
      if (len < 1e-4) {
        tx = curr[0] - prevPt[0]; tz = curr[1] - prevPt[1]; len = Math.hypot(tx, tz);
        if (len < 1e-4) { tx = nextPt[0] - curr[0]; tz = nextPt[1] - curr[1]; len = Math.hypot(tx, tz); }
        if (len < 1e-4) { tx = lastTx; tz = lastTz; len = 1; }
      }
      tx /= len; tz /= len; lastTx = tx; lastTz = tz;
      const nx = -tz; const nz = tx;

      const lx = curr[0] + nx * halfW; const lz = curr[1] + nz * halfW;
      const rx = curr[0] - nx * halfW; const rz = curr[1] - nz * halfW;
      const slx = curr[0] + nx * skirtW; const slz = curr[1] + nz * skirtW;
      const srx = curr[0] - nx * skirtW; const srz = curr[1] - nz * skirtW;
      const yC = sampleY(curr[0], curr[1]);
      const safeYC = Number.isFinite(yC) ? yC : 0;
      const safeYL = Number.isFinite(sampleY(lx, lz)) ? sampleY(lx, lz) : safeYC;
      const safeYR = Number.isFinite(sampleY(rx, rz)) ? sampleY(rx, rz) : safeYC;
      const safeYSL = Number.isFinite(sampleY(slx, slz)) ? sampleY(slx, slz) : safeYL;
      const safeYSR = Number.isFinite(sampleY(srx, srz)) ? sampleY(srx, srz) : safeYR;

      positions.push(
        slx - anchorX, safeYSL - skirtDrop, slz - anchorZ,
        lx - anchorX, safeYL + curbYOffset, lz - anchorZ,
        curr[0] - anchorX, safeYC + centerYOffset, curr[1] - anchorZ,
        rx - anchorX, safeYR + curbYOffset, rz - anchorZ,
        srx - anchorX, safeYSR - skirtDrop, srz - anchorZ,
      );
      normals.push(nx * 0.28, 0.96, nz * 0.28, 0, 1, 0, 0, 1, 0, 0, 1, 0, -nx * 0.28, 0.96, -nz * 0.28);
      const u = accumLen * uvTileRate;
      const vSpan = halfW * 2 * uvTileRate;
      uvs.push(u, -0.22 * uvTileRate, u, 0, u, vSpan * 0.5, u, vSpan, u, vSpan + 0.22 * uvTileRate);
      dryFlags.push(clipWaterY === undefined || (safeYC > clipWaterY && safeYL > clipWaterY && safeYR > clipWaterY));
      if (i > 0 && dryFlags[i - 1] && dryFlags[i]) {
        const a = baseOffset + (i - 1) * 5;
        const b = a + 5;
        for (let c = 0; c < 4; c += 1) {
          indices.push(a + c, b + c, a + c + 1, a + c + 1, b + c, b + c + 1);
        }
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function convertBlueprintPolylineRibbons(
  lines: ReadonlyArray<{ readonly points: readonly CityBlueprintPoint2D[]; readonly width: number }>,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
  widthScale: number,
  minWidthWu: number,
): TerrainRibbonSpec[] {
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const out: TerrainRibbonSpec[] = [];
  for (const line of lines) {
    if (line.points.length < 2) continue;
    const worldPoints = line.points.map((pt) => {
      const p = bpToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
      return [p.wx, p.wz] as const;
    });
    out.push({ worldPoints, widthWu: Math.max(minWidthWu, line.width * unitPerCu * widthScale) });
  }
  return out;
}

/** Finely tessellated radial-grid elliptical plaza with every vertex conforming to sampleY. */
export function buildTerrainConformingPlazaGeometry(args: {
  readonly plaza: CityBlueprintPlaza;
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly yOffset?: number;
}): THREE.BufferGeometry {
  const { plaza, bp, anchorX, anchorZ, worldDiameter, sampleY, yOffset = 0.065 } = args;
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const center = bpToWorld(plaza.cx, plaza.cy, bp, anchorX, anchorZ, worldDiameter);
  const rx = Math.max(0.45, plaza.rx * unitPerCu);
  const ry = Math.max(0.45, plaza.ry * unitPerCu);
  const rings = Math.max(4, Math.ceil(Math.max(rx, ry) / MAX_PLAZA_RING_WU));
  const segs = 28;
  const rotRad = -plaza.rot * DEG2RAD;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushVert = (dx: number, dz: number): void => {
    const lx = dx * cosR + dz * sinR;
    const lz = -dx * sinR + dz * cosR;
    const wx = center.wx + lx;
    const wz = center.wz + lz;
    const y = sampleY(wx, wz);
    positions.push(wx - anchorX, (Number.isFinite(y) ? y : 0) + yOffset, wz - anchorZ);
    normals.push(0, 1, 0);
    uvs.push(wx * UV_TILE_RATE, wz * UV_TILE_RATE);
  };

  pushVert(0, 0);
  for (let ri = 1; ri <= rings; ri += 1) {
    const f = ri / rings;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      pushVert(Math.cos(a) * rx * f, Math.sin(a) * ry * f);
    }
  }

  for (let si = 0; si < segs; si += 1) {
    const next = (si + 1) % segs;
    indices.push(0, 1 + next, 1 + si);
  }
  for (let ri = 1; ri < rings; ri += 1) {
    const inner = 1 + (ri - 1) * segs;
    const outer = inner + segs;
    for (let si = 0; si < segs; si += 1) {
      const next = (si + 1) % segs;
      indices.push(inner + si, inner + next, outer + si);
      indices.push(inner + next, outer + next, outer + si);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function closestPointOnRoad(
  pts: ReadonlyArray<readonly [number, number]>,
  x: number,
  z: number,
): readonly [number, number] | null {
  let bestDistSq = Infinity;
  let bestX = 0;
  let bestZ = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq)) : 0;
    const px = a[0] + dx * t;
    const pz = a[1] + dz * t;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = px;
      bestZ = pz;
    }
  }
  return bestDistSq < Infinity ? [bestX, bestZ] : null;
}

/**
 * Connects wall gates AND up to 4 outermost directional street endpoints (essential for
 * gate-less capitals like Shima Bay, Al-Dakar & Palier) to the Terra Cona overland road network.
 */
export function buildGateToOverlandConnectors(args: {
  readonly bp: CityBlueprintV1;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
}): THREE.BufferGeometry | null {
  const { bp, anchorX, anchorZ, worldDiameter, sampleY } = args;
  const network = getTerraConaWorldRoadNetwork();
  if (network.roads.length === 0) return null;

  const origins: Array<readonly [number, number]> = [];
  for (const wall of bp.walls) {
    for (const gt of wall.gates ?? []) {
      const p = bpToWorld(gt.x, gt.y, bp, anchorX, anchorZ, worldDiameter);
      origins.push([p.wx, p.wz]);
    }
  }

  // Always include up to 4 outermost cardinal street endpoints so gate-less cities connect cleanly.
  const dirs: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of dirs) {
    let bestScore = -Infinity;
    let bestPt: readonly [number, number] | null = null;
    for (const st of bp.streets) {
      if (st.points.length < 2) continue;
      for (const endIdx of [0, st.points.length - 1]) {
        const ep = bpToWorld(st.points[endIdx]![0], st.points[endIdx]![1], bp, anchorX, anchorZ, worldDiameter);
        const score = (ep.wx - anchorX) * dx + (ep.wz - anchorZ) * dz;
        if (score > bestScore) {
          bestScore = score;
          bestPt = [ep.wx, ep.wz];
        }
      }
    }
    if (bestPt && !origins.some((o) => Math.hypot(o[0] - bestPt![0], o[1] - bestPt![1]) < 4.5)) {
      origins.push(bestPt);
    }
  }

  // Cap connector length strictly so cities never shoot ruler-straight bars across distant plains/rivers.
  const maxReach = Math.min(28, worldDiameter * 0.42);
  const minDryY = TERRA_CONA_RELIEF_WATER_LEVEL + 0.14;
  const ribbons: TerrainRibbonSpec[] = [];
  for (const origin of origins) {
    const hit = queryNearestWorldRoad(network, origin[0], origin[1]);
    if (!hit.road || hit.distance > maxReach || hit.distance < 0.5) continue;
    const target = closestPointOnRoad(hit.road.points, origin[0], origin[1]);
    if (!target) continue;
    const segLen = Math.hypot(target[0] - origin[0], target[1] - origin[1]);
    const steps = Math.max(8, Math.ceil(segLen / 2.0));
    let submerged = false;
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const y = sampleY(origin[0] + (target[0] - origin[0]) * t, origin[1] + (target[1] - origin[1]) * t);
      if (!Number.isFinite(y) || y <= minDryY) {
        submerged = true;
        break;
      }
    }
    if (submerged) continue;
    ribbons.push({
      worldPoints: [origin, target],
      widthWu: Math.max(0.65, Math.min(1.45, hit.halfWidth * 1.35)),
    });
  }

  if (ribbons.length === 0) return null;
  return buildMergedTerrainConformingRibbons({
    ribbons, anchorX, anchorZ, sampleY,
    centerYOffset: 0.072, curbYOffset: 0.058, skirtDrop: 0.22,
  });
}

/**
 * Deterministically aligns a non-overridden lot yaw parallel to its nearest street segment
 * within `maxDistCu` (bucket-indexed for fast builds across 3,200-lot capitals).
 */
export function alignLotRotationToStreet(
  lot: Pick<CityBlueprintLot, 'x' | 'y'>,
  streets: readonly CityBlueprintStreet[],
  fallbackRotRad: number,
  maxDistCu = 110,
): number {
  let bestDistSq = maxDistCu * maxDistCu;
  let bestDx = 0;
  let bestDy = 0;
  let found = false;

  for (let i = 0; i < streets.length; i += 1) {
    const pts = streets[i]!.points;
    for (let s = 0; s < pts.length - 1; s += 1) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) continue;
      const minX = a[0] < b[0] ? a[0] : b[0];
      const maxX = a[0] > b[0] ? a[0] : b[0];
      const minY = a[1] < b[1] ? a[1] : b[1];
      const maxY = a[1] > b[1] ? a[1] : b[1];
      if (lot.x < minX - maxDistCu || lot.x > maxX + maxDistCu || lot.y < minY - maxDistCu || lot.y > maxY + maxDistCu) continue;
      const t = Math.max(0, Math.min(1, ((lot.x - a[0]) * dx + (lot.y - a[1]) * dy) / lenSq));
      const ex = lot.x - (a[0] + dx * t);
      const ey = lot.y - (a[1] + dy * t);
      const dSq = ex * ex + ey * ey;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestDx = dx;
        bestDy = dy;
        found = true;
      }
    }
  }
  if (!found) return fallbackRotRad;

  const bestAngle = Math.atan2(-bestDy, bestDx);
  const diff = Math.atan2(Math.sin(fallbackRotRad - bestAngle), Math.cos(fallbackRotRad - bestAngle));
  return bestAngle + Math.round(diff / Math.PI) * Math.PI;
}

/**
 * Chamfered 8-sided tapered stone foundation plinth (`top y = 0.0`, `bottom y = -1.0`,
 * zero BoxGeometry) sized to cover square Meshy building corners cleanly.
 */
export function createChamferedPlinthGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.76, 0.88, 1.0, 8, 1);
  geo.rotateY(Math.PI / 8);
  geo.translate(0, -0.5, 0);
  // Keep analytical CylinderGeometry normals (computeVertexNormals skews indexed seam normals).
  geo.computeBoundingSphere();
  return geo;
}

export type PlinthPlacement = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly radiusWu: number;
  readonly depthWu: number;
  readonly scaleX?: number;
  readonly scaleZ?: number;
  readonly stylePack?: string;
};

export function mountCityFoundationPlinths(args: {
  readonly group: THREE.Group;
  readonly name: string;
  readonly plinthGeo: THREE.BufferGeometry;
  readonly plinthMat: THREE.Material;
  readonly placements: readonly PlinthPlacement[];
}): THREE.InstancedMesh | null {
  const { group, name, plinthGeo, plinthMat, placements } = args;
  if (placements.length === 0) return null;
  const mesh = new THREE.InstancedMesh(plinthGeo, plinthMat, placements.length);
  mesh.name = name;
  mesh.userData.isBlueprintSharedGeo = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i]!;
    const r = Math.max(0.65, p.radiusWu * 1.18);
    const d = Math.max(1.8, p.depthWu);
    dummy.position.set(p.x, p.y - 0.01, p.z);
    dummy.rotation.set(0, p.rotationRad, 0);
    dummy.scale.set(r * (p.scaleX ?? 1), d, r * (p.scaleZ ?? 1));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

export type { TerraConaBlueprintPlace };
