/**
 * world-rules/road-features — Pure deterministic river-bridge detection (with dry-bank extension
 * and road-polyline alignment), farmland patchwork generation, and sightline landmark extraction.
 * Location: src/domains/world/atlas/world-rules/road-features.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs, NO Math.random().
 */
import type {
  WorldBridgePlacement,
  WorldFarmlandPatch,
  WorldFarmlandStyle,
  WorldRiverPolyline,
  WorldRoadNetwork,
  WorldRoadNetworkInput,
  WorldRoadQueryHit,
  WorldRoadSegment,
  WorldSettlementNode,
  WorldSightlineLandmark,
} from './types';

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hashUnit(seed: number, salt: number): number {
  let h = (Math.imul(seed, 374761393) + Math.imul(salt, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sampleSlope(
  sampleElevation: (x: number, z: number) => number,
  x: number,
  z: number,
  eps = 2.0,
): number {
  const safeEps = Math.max(0.25, eps);
  const dx = (sampleElevation(x + safeEps, z) - sampleElevation(x - safeEps, z)) / (2 * safeEps);
  const dz = (sampleElevation(x, z + safeEps) - sampleElevation(x, z - safeEps)) / (2 * safeEps);
  return Math.hypot(dx, dz);
}

function segmentIntersection2d(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): { readonly t: number; readonly u: number; readonly x: number; readonly z: number } | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-8) return null;
  const qpX = cx - ax;
  const qpZ = cz - az;
  const t = (qpX * sZ - qpZ * sX) / denom;
  const u = (qpX * rZ - qpZ * rX) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: ax + t * rX, z: az + t * rZ };
}

export function pointAtArcOffset(
  pts: readonly (readonly [number, number])[],
  segIdx: number,
  segT: number,
  offsetWu: number,
): readonly [number, number] {
  const ra = pts[segIdx]!;
  const rb = pts[segIdx + 1]!;
  let cx = ra[0] + (rb[0] - ra[0]) * segT;
  let cz = ra[1] + (rb[1] - ra[1]) * segT;
  if (offsetWu === 0) return [cx, cz];
  let rem = Math.abs(offsetWu);
  if (offsetWu < 0) {
    let i = segIdx;
    while (i >= 0) {
      const p = pts[i]!;
      const dx = p[0] - cx;
      const dz = p[1] - cz;
      const d = Math.hypot(dx, dz);
      if (d >= rem && d > 1e-6) return [cx + (dx / d) * rem, cz + (dz / d) * rem];
      rem -= d;
      cx = p[0];
      cz = p[1];
      i -= 1;
    }
    return [cx, cz];
  }
  let i = segIdx + 1;
  while (i < pts.length) {
    const p = pts[i]!;
    const dx = p[0] - cx;
    const dz = p[1] - cz;
    const d = Math.hypot(dx, dz);
    if (d >= rem && d > 1e-6) return [cx + (dx / d) * rem, cz + (dz / d) * rem];
    rem -= d;
    cx = p[0];
    cz = p[1];
    i += 1;
  }
  return [cx, cz];
}

export function isPointCoveredByBridge(
  bridges: readonly WorldBridgePlacement[],
  roadId: string,
  x: number,
  z: number,
  padWu = 0.85,
): boolean {
  for (let i = 0; i < bridges.length; i += 1) {
    const b = bridges[i]!;
    if (b.roadId !== roadId) continue;
    const dx = x - b.x;
    const dz = z - b.z;
    const ux = Math.cos(b.angleRad);
    const uz = Math.sin(b.angleRad);
    const along = Math.abs(dx * ux + dz * uz);
    const across = Math.abs(-dx * uz + dz * ux);
    if (along <= b.spanWu * 0.5 + padWu && across <= b.widthWu * 0.5 + padWu) {
      return true;
    }
  }
  return false;
}

export function detectRiverBridges(
  roads: readonly WorldRoadSegment[],
  rivers: readonly WorldRiverPolyline[],
  sampleElevation: (x: number, z: number) => number,
): { readonly bridges: WorldBridgePlacement[]; readonly rejectedRoadIds: Set<string> } {
  const bridges: WorldBridgePlacement[] = [];
  const rejectedRoadIds = new Set<string>();
  const maxExtendWu = 18;
  const maxSpanWu = 58;

  for (let ri = 0; ri < roads.length; ri += 1) {
    const road = roads[ri]!;
    const rPts = road.points;
    let roadRejected = false;
    for (let vi = 0; vi < rivers.length && !roadRejected; vi += 1) {
      const river = rivers[vi]!;
      const vPts = river.points;
      const vSegCount = Math.max(1, vPts.length - 1);
      for (let a = 0; a + 1 < rPts.length && !roadRejected; a += 1) {
        const ra = rPts[a]!;
        const rb = rPts[a + 1]!;
        for (let b = 0; b + 1 < vPts.length; b += 1) {
          const va = vPts[b]!;
          const vb = vPts[b + 1]!;
          const hit = segmentIntersection2d(ra[0], ra[1], rb[0], rb[1], va[0], va[1], vb[0], vb[1]);
          if (!hit) continue;
          const dup = bridges.some(
            (existing) =>
              existing.roadId === road.id &&
              existing.riverId === river.id &&
              Math.hypot(existing.x - hit.x, existing.z - hit.z) < 11,
          );
          if (dup) continue;
          const prog = (b + hit.u) / vSegCount;
          const halfW =
            river.halfWidthWu *
            (river.sourceWidthFactor + (river.mouthWidthFactor - river.sourceWidthFactor) * prog);
          const localAngle = Math.atan2(rb[1] - ra[1], rb[0] - ra[0]);
          const riverAngle = Math.atan2(vb[1] - va[1], vb[0] - va[0]);
          const sinCross = Math.max(0.45, Math.abs(Math.sin(localAngle - riverAngle)));
          const baseHalf = Math.max(8.5, (halfW * 2.55 + 4.4) / sinCross) * 0.5;

          // Walk each end independently along the road polyline until it reaches dry ground (>= 0.15 wu).
          let offA = baseHalf;
          let ptA = pointAtArcOffset(rPts, a, hit.t, -offA);
          let bankA = sampleElevation(ptA[0], ptA[1]);
          for (let ext = 2; ext <= maxExtendWu && bankA < 0.15; ext += 2) {
            offA = baseHalf + ext;
            ptA = pointAtArcOffset(rPts, a, hit.t, -offA);
            bankA = sampleElevation(ptA[0], ptA[1]);
          }
          let offB = baseHalf;
          let ptB = pointAtArcOffset(rPts, a, hit.t, offB);
          let bankB = sampleElevation(ptB[0], ptB[1]);
          for (let ext = 2; ext <= maxExtendWu && bankB < 0.15; ext += 2) {
            offB = baseHalf + ext;
            ptB = pointAtArcOffset(rPts, a, hit.t, offB);
            bankB = sampleElevation(ptB[0], ptB[1]);
          }

          const chordX = ptB[0] - ptA[0];
          const chordZ = ptB[1] - ptA[1];
          const chordLen = Math.hypot(chordX, chordZ);
          if (
            chordLen < 6.0 ||
            chordLen > maxSpanWu ||
            Math.min(bankA, bankB) < 0.05 ||
            Math.abs(bankA - bankB) / chordLen > 0.35
          ) {
            rejectedRoadIds.add(road.id);
            roadRejected = true;
            break;
          }
          const spanWu = round2(chordLen);
          const angleRad = Math.atan2(chordZ, chordX);
          const midX = (ptA[0] + ptB[0]) * 0.5;
          const midZ = (ptA[1] + ptB[1]) * 0.5;
          bridges.push({
            id: `bridge:${road.id}:${river.id}:${Math.round(hit.x)}_${Math.round(hit.z)}`,
            roadId: road.id,
            riverId: river.id,
            riverName: river.name,
            x: round2(midX),
            z: round2(midZ),
            angleRad: Math.round(angleRad * 1000) / 1000,
            spanWu,
            widthWu: round2(Math.max(2.0, road.widthWu * 1.18)),
          });
        }
      }
    }
  }
  const acceptedBridges = bridges.filter((br) => !rejectedRoadIds.has(br.roadId));
  return { bridges: acceptedBridges, rejectedRoadIds };
}

export function generateFarmlandPatches(
  settlements: readonly WorldSettlementNode[],
  roads: readonly WorldRoadSegment[],
  input: WorldRoadNetworkInput,
  queryRoad: (network: WorldRoadNetwork, x: number, z: number) => WorldRoadQueryHit,
): WorldFarmlandPatch[] {
  const styles: readonly WorldFarmlandStyle[] = ['wheat', 'pasture', 'orchard', 'terraced'];
  const patches: WorldFarmlandPatch[] = [];
  const tempNetwork: WorldRoadNetwork = { roads, bridges: [], farmlands: [], sightlines: [] };

  for (let i = 0; i < settlements.length; i += 1) {
    const s = settlements[i]!;
    if (s.tier === 'small') continue;
    const targetCount = s.tier === 'capital' ? 4 : 2;
    const seed = hashString(`farm:${s.id}`);
    let placed = 0;
    for (let attempt = 0; attempt < 28 && placed < targetCount; attempt += 1) {
      const angle = hashUnit(seed, attempt * 4 + 1) * Math.PI * 2;
      const rx = round2(5.0 + hashUnit(seed, attempt * 4 + 3) * 3.8);
      const rz = round2(3.4 + hashUnit(seed, attempt * 4 + 4) * 2.5);
      const maxR = Math.max(rx, rz);
      const dist = s.radiusWu + maxR + 5.5 + hashUnit(seed, attempt * 4 + 2) * (s.tier === 'capital' ? 14 : 9);
      const fx = s.x + Math.cos(angle) * dist;
      const fz = s.z + Math.sin(angle) * dist;
      const elev = input.sampleElevation(fx, fz);
      if (elev < 0.85 || elev > 8.4) continue;
      if (sampleSlope(input.sampleElevation, fx, fz, 2.5) > 0.14) continue;
      if (input.isWaterOrBuffer(fx, fz, maxR + 2.5)) continue;
      const roadHit = queryRoad(tempNetwork, fx, fz);
      if (roadHit.distance < roadHit.halfWidth + maxR + 1.8) continue;

      let overlaps = false;
      for (let k = 0; k < 4 && !overlaps; k += 1) {
        const a = angle + (k * Math.PI) / 2;
        const px = fx + Math.cos(a) * rx;
        const pz = fz + Math.sin(a) * rz;
        const pe = input.sampleElevation(px, pz);
        if (pe < 0.5 || pe > 9.5 || Math.abs(pe - elev) > 2.0) overlaps = true;
      }
      if (overlaps) continue;
      for (let j = 0; j < settlements.length; j += 1) {
        const other = settlements[j]!;
        if (Math.hypot(fx - other.x, fz - other.z) < other.radiusWu + maxR + 2.2) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      if (input.extraExclusions) {
        for (let j = 0; j < input.extraExclusions.length; j += 1) {
          const ex = input.extraExclusions[j]!;
          if (Math.hypot(fx - ex.x, fz - ex.z) < ex.radiusWu + maxR + 2.2) {
            overlaps = true;
            break;
          }
        }
      }
      if (overlaps) continue;
      for (let j = 0; j < patches.length; j += 1) {
        const prev = patches[j]!;
        if (Math.hypot(fx - prev.x, fz - prev.z) < Math.max(prev.rx, prev.rz) + maxR + 2.4) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const style = styles[(seed + placed) % styles.length]!;
      patches.push({
        id: `farm:${s.id}:${placed}`,
        settlementId: s.id,
        x: round2(fx),
        z: round2(fz),
        rx,
        rz,
        angleRad: Math.round((angle + Math.PI * 0.5) * 1000) / 1000,
        style,
      });
      placed += 1;
    }
  }
  return patches;
}

export function extractSightlineLandmarks(
  settlements: readonly WorldSettlementNode[],
  input: WorldRoadNetworkInput,
): WorldSightlineLandmark[] {
  const landmarks: WorldSightlineLandmark[] = [];
  for (let i = 0; i < settlements.length; i += 1) {
    const s = settlements[i]!;
    if (s.tier !== 'capital') continue;
    landmarks.push({
      id: `sight:citadel:${s.id}`,
      name: s.name,
      x: s.x,
      z: s.z,
      elevation: round2(input.sampleElevation(s.x, s.z)),
      kind: 'citadel',
      prominence: 0.85,
    });
  }

  const step = 32;
  const candidates: Array<{ x: number; z: number; elev: number }> = [];
  for (let z = 90; z <= input.worldExtentWu - 90; z += step) {
    for (let x = 90; x <= input.worldExtentWu - 90; x += step) {
      const e = input.sampleElevation(x, z);
      if (e >= 26) candidates.push({ x, z, elev: e });
    }
  }
  candidates.sort((a, b) => b.elev - a.elev);
  const pickedPeaks: Array<{ x: number; z: number; elev: number }> = [];
  for (let i = 0; i < candidates.length && pickedPeaks.length < 10; i += 1) {
    const c = candidates[i]!;
    if (pickedPeaks.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 92)) continue;
    pickedPeaks.push(c);
    landmarks.push({
      id: `sight:summit:${pickedPeaks.length}`,
      name: `Summit ${pickedPeaks.length}`,
      x: round2(c.x),
      z: round2(c.z),
      elevation: round2(c.elev),
      kind: 'summit',
      prominence: round2(Math.min(1, c.elev / 65)),
    });
  }
  return landmarks;
}
