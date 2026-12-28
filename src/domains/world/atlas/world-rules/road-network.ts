/**
 * world-rules/road-network — Pure deterministic terrain-aware overland road network,
 * river crossing bridges, settlement farmland patchwork, and horizon sightline landmarks.
 * Location: src/domains/world/atlas/world-rules/road-network.ts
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
  WorldRoadTier,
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

function isNearAnyRiver(
  rivers: readonly WorldRiverPolyline[],
  x: number,
  z: number,
  padWu = 5.5,
): boolean {
  for (let i = 0; i < rivers.length; i += 1) {
    const rv = rivers[i]!;
    const pts = rv.points;
    const maxW = rv.halfWidthWu * rv.mouthWidthFactor * 2.2 + padWu;
    const maxWSq = maxW * maxW;
    for (let s = 0; s + 1 < pts.length; s += 1) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq)) : 0;
      const ex = x - (a[0] + dx * t);
      const ez = z - (a[1] + dz * t);
      if (ex * ex + ez * ez <= maxWSq) return true;
    }
  }
  return false;
}

function computeRoadBounds(points: readonly (readonly [number, number])[]): {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const [x, z] = points[i]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function hitsOtherSettlement(
  settlements: readonly { readonly id?: string; readonly x: number; readonly z: number; readonly radiusWu: number }[],
  fromId: string,
  toId: string,
  x: number,
  z: number,
  padWu: number,
): boolean {
  for (let i = 0; i < settlements.length; i += 1) {
    const s = settlements[i]!;
    if (s.id === fromId || s.id === toId) continue;
    const minDist = s.radiusWu + padWu;
    const dx = x - s.x;
    const dz = z - s.z;
    if (dx * dx + dz * dz < minDist * minDist) return true;
  }
  return false;
}

function deflectAroundOtherSettlements(
  inputPts: Array<[number, number]>,
  settlements: readonly { readonly id?: string; readonly x: number; readonly z: number; readonly radiusWu: number }[],
  fromId: string,
  toId: string,
  padWu: number,
  fallbackNx: number,
  fallbackNz: number,
): Array<[number, number]> {
  let pts = inputPts.map(([x, z]): [number, number] => [x, z]);
  for (let pass = 0; pass < 2; pass += 1) {
    // Pass 1: push interior waypoints radially outside any intervening settlement footprint.
    for (let i = 1; i < pts.length - 1; i += 1) {
      let [px, pz] = pts[i]!;
      for (let j = 0; j < settlements.length; j += 1) {
        const s = settlements[j]!;
        if (s.id === fromId || s.id === toId) continue;
        const minR = s.radiusWu + padWu;
        const dx = px - s.x;
        const dz = pz - s.z;
        const d = Math.hypot(dx, dz);
        if (d < minR) {
          const outR = minR + 1.2;
          if (d > 1e-4) {
            px = s.x + (dx / d) * outR;
            pz = s.z + (dz / d) * outR;
          } else {
            px = s.x + fallbackNx * outR;
            pz = s.z + fallbackNz * outR;
          }
        }
      }
      pts[i] = [px, pz];
    }

    // Pass 2: subdivide segments whose chord cuts through an intervening settlement.
    const next: Array<[number, number]> = [pts[0]!];
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const abX = b[0] - a[0];
      const abZ = b[1] - a[1];
      const lenSq = abX * abX + abZ * abZ;
      let hitDetour: [number, number] | null = null;
      if (lenSq > 1e-4) {
        for (let j = 0; j < settlements.length; j += 1) {
          const s = settlements[j]!;
          if (s.id === fromId || s.id === toId) continue;
          const minR = s.radiusWu + padWu;
          const t = Math.max(0, Math.min(1, ((s.x - a[0]) * abX + (s.z - a[1]) * abZ) / lenSq));
          if (t <= 0.02 || t >= 0.98) continue;
          const cx = a[0] + abX * t;
          const cz = a[1] + abZ * t;
          const dx = cx - s.x;
          const dz = cz - s.z;
          const d = Math.hypot(dx, dz);
          if (d < minR) {
            const outR = minR + 1.6;
            if (d > 1e-4) {
              hitDetour = [s.x + (dx / d) * outR, s.z + (dz / d) * outR];
            } else {
              const sLen = Math.sqrt(lenSq);
              hitDetour = [s.x + (-abZ / sLen) * outR, s.z + (abX / sLen) * outR];
            }
            break;
          }
        }
      }
      if (hitDetour) next.push(hitDetour);
      next.push(b);
    }
    pts = next;
  }
  return pts;
}

function routeOverlandRoad(
  id: string,
  tier: WorldRoadTier,
  from: WorldSettlementNode,
  to: WorldSettlementNode,
  widthWu: number,
  input: WorldRoadNetworkInput,
  maxSlope: number,
  maxOceanGapWu: number,
): WorldRoadSegment | null {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const totalDist = Math.hypot(dx, dz);
  if (totalDist < 6) return null;

  const trimStart = Math.min(from.radiusWu * 0.96, totalDist * 0.35);
  const trimEnd = Math.min(to.radiusWu * 0.96, totalDist * 0.35);
  const ux = dx / totalDist;
  const uz = dz / totalDist;
  const nx = -uz;
  const nz = ux;

  const startX = from.x + ux * trimStart;
  const startZ = from.z + uz * trimStart;
  const endX = to.x - ux * trimEnd;
  const endZ = to.z - uz * trimEnd;
  const effDist = Math.hypot(endX - startX, endZ - startZ);
  if (effDist < 5) return null;

  const stepWu = tier === 'imperial_trade' ? 9 : 8;
  const segCount = Math.max(3, Math.min(80, Math.round(effDist / stepWu)));
  const seed = hashString(id);
  const bendAmp = Math.min(18, effDist * 0.085) * (hashUnit(seed, 1) > 0.5 ? 1 : -1);
  const bendFreq = 1 + Math.floor(hashUnit(seed, 2) * 2);
  const obstacles: readonly { readonly id?: string; readonly x: number; readonly z: number; readonly radiusWu: number }[] =
    input.extraExclusions && input.extraExclusions.length > 0
      ? [...input.settlements, ...input.extraExclusions]
      : input.settlements;

  const offsets = [0, 8, -8, 16, -16, 26, -26, 38, -38, 52, -52, 68, -68];
  const rawPts: Array<[number, number]> = [[startX, startZ]];
  let prevX = startX;
  let prevZ = startZ;
  let prevElev = input.sampleElevation(startX, startZ);

  for (let i = 1; i < segCount; i += 1) {
    const t = i / segCount;
    const envelope = Math.sin(t * Math.PI);
    const detourScale = Math.max(0.45, envelope);
    const organicOff = Math.sin(t * Math.PI * bendFreq + hashUnit(seed, 3) * 1.4) * bendAmp * envelope;
    const baseX = startX + (endX - startX) * t + nx * organicOff;
    const baseZ = startZ + (endZ - startZ) * t + nz * organicOff;

    let bestX = baseX;
    let bestZ = baseZ;
    let bestElev = prevElev;
    let bestCost = Infinity;

    for (let o = 0; o < offsets.length; o += 1) {
      const off = offsets[o]! * detourScale;
      const cx = baseX + nx * off;
      const cz = baseZ + nz * off;
      const elev = input.sampleElevation(cx, cz);
      const slope = sampleSlope(input.sampleElevation, cx, cz);
      const stepDist = Math.max(0.5, Math.hypot(cx - prevX, cz - prevZ));
      const segGrade = Math.abs(elev - prevElev) / stepDist;
      const inLake = input.isLakeWater ? input.isLakeWater(cx, cz, 2.5) : false;
      const nearRiv = isNearAnyRiver(input.rivers, cx, cz, 5.5);
      const inOtherSettlement = hitsOtherSettlement(obstacles, from.id, to.id, cx, cz, widthWu * 0.5 + 2.5);

      let cost =
        Math.abs(off) * 0.08 +
        Math.max(0, slope - maxSlope * 0.65) * 65 +
        Math.max(0, segGrade - maxSlope * 0.7) * 140;
      if (inLake) cost += 260;
      if (inOtherSettlement) cost += 320;
      if (elev <= 0.12) {
        cost += nearRiv ? 10 : 240 + Math.abs(elev) * 25;
      } else if (elev > 16) {
        cost += (elev - 16) * 4.5;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestX = cx;
        bestZ = cz;
        bestElev = elev;
      }
      if (cost < 0.8) break;
    }
    rawPts.push([bestX, bestZ]);
    prevX = bestX;
    prevZ = bestZ;
    prevElev = bestElev;
  }
  rawPts.push([endX, endZ]);

  const avoidPad = widthWu * 0.5 + 1.5;
  let pts = deflectAroundOtherSettlements(rawPts, obstacles, from.id, to.id, avoidPad, nx, nz);
  for (let pass = 0; pass < 2; pass += 1) {
    const next: Array<[number, number]> = [pts[0]!];
    for (let i = 1; i < pts.length - 1; i += 1) {
      const prev = pts[i - 1]!;
      const cur = pts[i]!;
      const aft = pts[i + 1]!;
      const sx = prev[0] * 0.24 + cur[0] * 0.52 + aft[0] * 0.24;
      const sz = prev[1] * 0.24 + cur[1] * 0.52 + aft[1] * 0.24;
      const smElev = input.sampleElevation(sx, sz);
      const smLake = input.isLakeWater ? input.isLakeWater(sx, sz, 2.0) : false;
      const smSlope = sampleSlope(input.sampleElevation, sx, sz);
      const smOther = hitsOtherSettlement(obstacles, from.id, to.id, sx, sz, widthWu * 0.5 + 2.0);
      if (!smLake && !smOther && smElev > 0.18 && smSlope <= maxSlope * 1.15) {
        next.push([sx, sz]);
      } else {
        next.push(cur);
      }
    }
    next.push(pts[pts.length - 1]!);
    pts = next;
  }
  pts = deflectAroundOtherSettlements(pts, obstacles, from.id, to.id, avoidPad, nx, nz);

  let wetRunWu = 0;
  let maxWetRunWu = 0;
  let totalLakeWetWu = 0;
  const maxStepGrade = maxSlope * 1.85;
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const elevA = input.sampleElevation(a[0], a[1]);
    const elevB = input.sampleElevation(b[0], b[1]);
    const nearRivA = isNearAnyRiver(input.rivers, a[0], a[1], 5.2);
    const nearRivB = isNearAnyRiver(input.rivers, b[0], b[1], 5.2);
    if (segLen >= 0.5 && !nearRivA && !nearRivB && Math.abs(elevB - elevA) / segLen > maxSlope) {
      return null;
    }

    const subSteps = Math.max(2, Math.ceil(segLen / 2.5));
    const dStep = segLen / subSteps;
    let subPrevElev = elevA;
    let subPrevNearRiv = nearRivA;
    for (let s = 0; s < subSteps; s += 1) {
      const f = (s + 0.5) / subSteps;
      const mx = a[0] + (b[0] - a[0]) * f;
      const mz = a[1] + (b[1] - a[1]) * f;
      const elev = input.sampleElevation(mx, mz);
      const inLake = input.isLakeWater ? input.isLakeWater(mx, mz, 0.25) : false;
      if (hitsOtherSettlement(obstacles, from.id, to.id, mx, mz, widthWu * 0.5 + 1.5)) {
        return null;
      }
      const nearRiv = isNearAnyRiver(input.rivers, mx, mz, 5.2);
      if (inLake) {
        totalLakeWetWu += dStep;
        wetRunWu += dStep;
      } else if (elev < 0.05 && !nearRiv) {
        wetRunWu += dStep;
      } else {
        wetRunWu = 0;
      }
      if (wetRunWu > maxWetRunWu) maxWetRunWu = wetRunWu;

      const fx = (s + 1) / subSteps;
      const endXSub = a[0] + (b[0] - a[0]) * fx;
      const endZSub = a[1] + (b[1] - a[1]) * fx;
      const subEndElev = s + 1 === subSteps ? elevB : input.sampleElevation(endXSub, endZSub);
      const subEndNearRiv = s + 1 === subSteps ? nearRivB : isNearAnyRiver(input.rivers, endXSub, endZSub, 5.2);
      if (dStep >= 0.25 && !subPrevNearRiv && !subEndNearRiv && Math.abs(subEndElev - subPrevElev) / dStep > maxStepGrade) {
        return null;
      }
      subPrevElev = subEndElev;
      subPrevNearRiv = subEndNearRiv;
    }
  }
  if (maxWetRunWu > maxOceanGapWu || totalLakeWetWu > 0.5) {
    return null;
  }

  const rounded: Array<readonly [number, number]> = pts.map(([x, z]) => [round2(x), round2(z)]);
  const bounds = computeRoadBounds(rounded);
  return { id, tier, fromId: from.id, toId: to.id, widthWu, points: rounded, ...bounds };
}

function pointAtArcOffset(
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

function detectRiverBridges(
  roads: readonly WorldRoadSegment[],
  rivers: readonly WorldRiverPolyline[],
  sampleElevation: (x: number, z: number) => number,
): { readonly bridges: WorldBridgePlacement[]; readonly rejectedRoadIds: Set<string> } {
  const bridges: WorldBridgePlacement[] = [];
  const rejectedRoadIds = new Set<string>();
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
          // Only deduplicate multiple intersections of the SAME road with the same river within 11 wu.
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
          const baseSpanWu = Math.max(8.5, (halfW * 2.55 + 4.4) / sinCross);
          // Anchor bridge endpoints directly onto the road polyline at +/- baseSpan/2 arc-length
          // so approaches stay aligned with the road even when the crossing sits near a bend.
          const ptA = pointAtArcOffset(rPts, a, hit.t, -baseSpanWu * 0.5);
          const ptB = pointAtArcOffset(rPts, a, hit.t, baseSpanWu * 0.5);
          const chordX = ptB[0] - ptA[0];
          const chordZ = ptB[1] - ptA[1];
          const chordLen = Math.hypot(chordX, chordZ);
          if (chordLen < 6.0) {
            rejectedRoadIds.add(road.id);
            roadRejected = true;
            break;
          }
          const spanWu = round2(chordLen);
          const angleRad = Math.atan2(chordZ, chordX);
          const midX = (ptA[0] + ptB[0]) * 0.5;
          const midZ = (ptA[1] + ptB[1]) * 0.5;
          const bankA = sampleElevation(ptA[0], ptA[1]);
          const bankB = sampleElevation(ptB[0], ptB[1]);
          // Reject the entire road if any river crossing lacks dry banks or exceeds max bank grade.
          if (Math.max(bankA, bankB) < 0.05 || Math.abs(bankA - bankB) / spanWu > 0.35) {
            rejectedRoadIds.add(road.id);
            roadRejected = true;
            break;
          }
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

function generateFarmlandPatches(
  settlements: readonly WorldSettlementNode[],
  roads: readonly WorldRoadSegment[],
  input: WorldRoadNetworkInput,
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
      const roadHit = queryNearestWorldRoad(tempNetwork, fx, fz);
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

function extractSightlineLandmarks(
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

export function buildWorldRoadNetwork(input: WorldRoadNetworkInput): WorldRoadNetwork {
  const maxSlope = input.maxSlope ?? 0.36;
  const maxOceanGapWu = input.maxOceanGapWu ?? 14;
  const maxInterRealmDistWu = input.maxInterRealmDistWu ?? 310;

  const roads: WorldRoadSegment[] = [];
  const seenPairs = new Set<string>();
  const addEdge = (tier: WorldRoadTier, a: WorldSettlementNode, b: WorldSettlementNode, widthWu: number): void => {
    const key = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);
    const seg = routeOverlandRoad(`road:${tier}:${key}`, tier, a, b, widthWu, input, maxSlope, maxOceanGapWu);
    if (seg) roads.push(seg);
  };

  const capitals = input.settlements.filter((s) => s.tier === 'capital');
  const byRealm = new Map<number, WorldSettlementNode[]>();
  for (const s of input.settlements) {
    const list = byRealm.get(s.realmId) ?? [];
    list.push(s);
    byRealm.set(s.realmId, list);
  }

  for (const [, list] of byRealm) {
    const cap = list.find((s) => s.tier === 'capital');
    const mediums = list.filter((s) => s.tier === 'medium');
    const smalls = list.filter((s) => s.tier === 'small');
    if (cap) {
      for (const med of mediums) addEdge('realm_road', cap, med, 2.2);
    }
    const hubs = cap ? [cap, ...mediums] : mediums;
    for (const sm of smalls) {
      let bestHub: WorldSettlementNode | null = null;
      let bestDist = Infinity;
      for (const h of hubs) {
        const d = Math.hypot(sm.x - h.x, sm.z - h.z);
        if (d < bestDist) {
          bestDist = d;
          bestHub = h;
        }
      }
      if (bestHub) addEdge('village_track', bestHub, sm, 1.45);
    }
  }

  for (let i = 0; i < capitals.length; i += 1) {
    const cap = capitals[i]!;
    const neighbors = capitals
      .filter((other) => other.id !== cap.id)
      .map((other) => ({ other, d: Math.hypot(other.x - cap.x, other.z - cap.z) }))
      .filter((n) => n.d <= maxInterRealmDistWu)
      .sort((a, b) => a.d - b.d);

    let linked = roads.filter(
      (r) => r.tier === 'imperial_trade' && (r.fromId === cap.id || r.toId === cap.id),
    ).length;
    for (let n = 0; n < neighbors.length && linked < 2; n += 1) {
      const target = neighbors[n]!.other;
      const targetDeg = roads.filter(
        (r) => r.tier === 'imperial_trade' && (r.fromId === target.id || r.toId === target.id),
      ).length;
      if (targetDeg >= 2) continue;
      const before = roads.length;
      addEdge('imperial_trade', cap, target, 3.2);
      if (roads.length > before) linked += 1;
    }
  }

  const bridgeResult = detectRiverBridges(roads, input.rivers, input.sampleElevation);
  const acceptedRoads =
    bridgeResult.rejectedRoadIds.size > 0
      ? roads.filter((r) => !bridgeResult.rejectedRoadIds.has(r.id))
      : roads;
  const farmlands = generateFarmlandPatches(input.settlements, acceptedRoads, input);
  const sightlines = extractSightlineLandmarks(input.settlements, input);
  return { roads: acceptedRoads, bridges: bridgeResult.bridges, farmlands, sightlines };
}

/** Fast AABB-pruned shortest distance from `(x, z)` to any overland road segment. */
export function queryNearestWorldRoad(
  network: WorldRoadNetwork,
  x: number,
  z: number,
): WorldRoadQueryHit {
  let bestRoad: WorldRoadSegment | null = null;
  let bestDistSq = Infinity;
  let bestTx = 1;
  let bestTz = 0;

  const roads = network.roads;
  for (let i = 0; i < roads.length; i += 1) {
    const r = roads[i]!;
    const bestDist = bestDistSq < Infinity ? Math.sqrt(bestDistSq) : Infinity;
    if (
      bestDist < Infinity &&
      (x < r.minX - bestDist || x > r.maxX + bestDist || z < r.minZ - bestDist || z > r.maxZ + bestDist)
    ) {
      continue;
    }
    const pts = r.points;
    for (let s = 0; s + 1 < pts.length; s += 1) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq)) : 0;
      const ex = x - (a[0] + dx * t);
      const ez = z - (a[1] + dz * t);
      const dSq = ex * ex + ez * ez;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestRoad = r;
        const invLen = lenSq > 1e-6 ? 1 / Math.sqrt(lenSq) : 1;
        bestTx = dx * invLen;
        bestTz = dz * invLen;
      }
    }
  }

  return {
    road: bestRoad,
    distance: bestDistSq < Infinity ? Math.sqrt(bestDistSq) : Infinity,
    halfWidth: bestRoad ? bestRoad.widthWu * 0.5 : 0,
    tangentX: bestTx,
    tangentZ: bestTz,
  };
}

export function distanceToNearestWorldRoad(
  network: WorldRoadNetwork,
  x: number,
  z: number,
): number {
  return queryNearestWorldRoad(network, x, z).distance;
}
