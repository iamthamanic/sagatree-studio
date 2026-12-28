/**
 * world-rules/road-network — Pure deterministic terrain-aware overland road network,
 * river crossing bridges, settlement farmland patchwork, and horizon sightline landmarks.
 * Location: src/domains/world/atlas/world-rules/road-network.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs, NO Math.random().
 */
import {
  detectRiverBridges,
  extractSightlineLandmarks,
  generateFarmlandPatches,
  isPointCoveredByBridge,
} from './road-features';
import type {
  WorldRiverPolyline,
  WorldRoadNetwork,
  WorldRoadNetworkInput,
  WorldRoadQueryHit,
  WorldRoadSegment,
  WorldRoadTier,
  WorldSettlementNode,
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
  // Reject any road that still has wet terrain samples NOT covered by an accepted bridge footprint.
  const bridgeCheckRejected = new Set(bridgeResult.rejectedRoadIds);
  for (let ri = 0; ri < roads.length; ri += 1) {
    const road = roads[ri]!;
    if (bridgeCheckRejected.has(road.id)) continue;
    for (let i = 0; i + 1 < road.points.length && !bridgeCheckRejected.has(road.id); i += 1) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const subSteps = Math.max(2, Math.ceil(segLen / 2.0));
      for (let s = 0; s < subSteps; s += 1) {
        const f = (s + 0.5) / subSteps;
        const mx = a[0] + (b[0] - a[0]) * f;
        const mz = a[1] + (b[1] - a[1]) * f;
        const elev = input.sampleElevation(mx, mz);
        const inLake = input.isLakeWater ? input.isLakeWater(mx, mz, 0.0) : false;
        const wet = elev < 0.05 || inLake;
        if (wet && !isPointCoveredByBridge(bridgeResult.bridges, road.id, mx, mz, 0.85)) {
          bridgeCheckRejected.add(road.id);
          break;
        }
      }
    }
  }
  const acceptedRoads = roads.filter((r) => !bridgeCheckRejected.has(r.id));
  const acceptedBridges = bridgeResult.bridges.filter((br) => !bridgeCheckRejected.has(br.roadId));
  const farmlands = generateFarmlandPatches(input.settlements, acceptedRoads, input, queryNearestWorldRoad);
  const sightlines = extractSightlineLandmarks(input.settlements, input);
  return { roads: acceptedRoads, bridges: acceptedBridges, farmlands, sightlines };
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
