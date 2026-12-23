/**
 * terra-cona-metropolis — Land-checked structured capital blueprints + zoom LOD.
 * Location: src/domains/world/auenwelt/terra-cona-metropolis.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Every one of the 23 capitals gets:
 *  - Dry-land anchored central Market Plaza (no harbor city submerged in water)
 *  - Gently curving cobblestone radial avenues + inner ring street (trimmed at shoreline)
 *  - Road-aligned, non-overlapping buildings facing the street/plaza (zero water houses!)
 *  - Biome-matched 3D trees in plaza pockets & greenbelts
 */

import type { AtlasGraphicsPresetId } from '../atlas/atlas-renderer-target';
import {
  TERRA_CONA_REALMS,
  terraConaRealmByCapital,
  type TerraConaRealm,
  type TerraConaStylePackId,
} from './terra-cona-canonical-world';
import { findNearestTerraConaDryLand, isTerraConaLand } from './terra-cona-v8-relief';

export type TerraConaLodBand = 'hidden' | 'lod1' | 'game';

export type TerraConaTreeKind = 'broadleaf' | 'autumn' | 'pine' | 'palm' | 'cherry' | 'cypress';

export type TerraConaRoadPoint = {
  readonly x: number;
  readonly z: number;
};

export type TerraConaRoadSegment = {
  readonly id: string;
  readonly width: number;
  readonly kind: 'avenue' | 'ring';
  readonly points: readonly TerraConaRoadPoint[];
};

export type TerraConaCityPlaza = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
};

export type TerraConaTreeInstance = {
  readonly id: string;
  readonly kind: TerraConaTreeKind;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
};

export type TerraConaBuildingInstance = {
  readonly id: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly scale: number;
  readonly footprintRadius: number;
};

export type TerraConaCityBlueprint = {
  readonly capital: string;
  readonly realm: string;
  readonly seed: number;
  readonly radius: number;
  /** World-space anchor guaranteed to sit on dry land near `(realm.capitalX, realm.capitalY)`. */
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly plaza: TerraConaCityPlaza;
  readonly roads: readonly TerraConaRoadSegment[];
  readonly instances: readonly TerraConaBuildingInstance[];
  readonly trees: readonly TerraConaTreeInstance[];
};

export const TERRA_CONA_CITY_LOD = {
  /** World-span below which nearby capitals start drawing lod1 fabric + streets. */
  worldRevealSpan: 240,
  /** World-span below which game-glb replaces lod1. */
  worldGameSpan: 110,
  /** Settlement maps always draw the capital; game-glb under this span. */
  settlementGameSpan: 160,
} as const;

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

function treePaletteForStyle(stylePack: TerraConaStylePackId): readonly TerraConaTreeKind[] {
  switch (stylePack) {
    case 'desert-gulf':
    case 'west-africa':
    case 'latam-colonial':
      return ['palm', 'broadleaf'];
    case 'mediterranean':
      return ['cypress', 'broadleaf'];
    case 'euro-canal':
      return ['autumn', 'pine', 'broadleaf'];
    case 'japan-harbor':
      return ['cherry', 'pine'];
    case 'elven-paris':
      return ['broadleaf', 'autumn'];
    case 'nordic-lakes':
    case 'steppe-slavic':
      return ['pine', 'broadleaf'];
    case 'orkland':
      return ['pine'];
    default:
      return ['broadleaf', 'pine'];
  }
}

export function resolveTerraConaCityLod(input: {
  readonly span: number;
  readonly mapScale: 'world' | 'settlement' | 'interior';
}): TerraConaLodBand {
  const span = Number.isFinite(input.span) ? input.span : 1200;
  if (input.mapScale === 'interior') return 'hidden';
  if (input.mapScale === 'settlement') {
    return span <= TERRA_CONA_CITY_LOD.settlementGameSpan ? 'game' : 'lod1';
  }
  if (span > TERRA_CONA_CITY_LOD.worldRevealSpan) return 'hidden';
  if (span > TERRA_CONA_CITY_LOD.worldGameSpan) return 'lod1';
  return 'game';
}

export function terraConaCityInstanceBudget(presetId: AtlasGraphicsPresetId): number {
  if (presetId === 'lite') return 48;
  if (presetId === 'high') return 96;
  return 72;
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
  for (const road of roads) {
    for (let i = 0; i + 1 < road.points.length; i += 1) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const d = pointToSegmentDist(x, z, a.x, a.z, b.x, b.z) - road.width * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * Land-checked structured urban growth:
 *  - Plaza on verified dry land
 *  - Curving radial avenues + ring street trimmed before shorelines
 *  - Landmarks around the plaza facing inward
 *  - Fabric houses aligned neatly along BOTH sides of every avenue with strict non-overlap
 *  - Biome-matched trees in green pockets and outskirts
 */
export function buildTerraConaCityBlueprint(input: {
  readonly capital: string;
  readonly radius: number;
  readonly maxInstances: number;
  /** World-space scale factor for footprints (1.0 in world map, <1 in scaled settlement). */
  readonly skipWorldLandCheck?: boolean;
}): TerraConaCityBlueprint | null {
  const realm = terraConaRealmByCapital(input.capital);
  if (!realm) return null;

  const radius = Math.max(12, input.radius);
  const maxInstances = Math.max(16, Math.floor(input.maxInstances));
  const seed = hashSeed(`terra-cona-city-v2:${realm.capital}`);
  const rng = mulberry32(seed);
  const checkLand = !input.skipWorldLandCheck;

  const plazaRadius = Math.max(3.6, Math.min(6.4, radius * 0.16));
  const dryAnchor = checkLand
    ? findNearestTerraConaDryLand(realm.capitalX, realm.capitalY, 54, 0.35, plazaRadius)
    : { x: realm.capitalX, z: realm.capitalY, elevation: 2 };
  const anchorX = dryAnchor.x;
  const anchorZ = dryAnchor.z;

  const onDryLand = (lx: number, lz: number, fp: number): boolean => {
    if (!checkLand) return true;
    return isTerraConaLand(anchorX + lx, anchorZ + lz, 0.28, fp);
  };

  const plaza: TerraConaCityPlaza = { x: 0, z: 0, radius: plazaRadius };
  const roads: TerraConaRoadSegment[] = [];

  // 4 to 5 asymmetric curving radial avenues radiating from the central plaza
  const avenueCount = 4 + Math.floor(rng() * 2);
  const baseHeading = rng() * Math.PI * 2;
  const aveHeadings: number[] = [];
  for (let a = 0; a < avenueCount; a += 1) {
    const heading = baseHeading + (a / avenueCount) * Math.PI * 2 + (rng() - 0.5) * 0.38;
    aveHeadings.push(heading);
    const curve = (rng() - 0.5) * 0.52;
    const width = a < 2 ? Math.max(2.1, radius * 0.068) : Math.max(1.65, radius * 0.052);
    const pts: TerraConaRoadPoint[] = [];
    const steps = 9;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const dist = plazaRadius * 0.72 + t * (radius * 0.92 - plazaRadius * 0.72);
      const ang = heading + curve * t * t;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist;
      if (s > 1 && !onDryLand(px, pz, width * 0.65)) break;
      pts.push({ x: px, z: pz });
    }
    if (pts.length >= 3) {
      roads.push({
        id: `${realm.capital}:ave:${a}`,
        width,
        kind: 'avenue',
        points: pts,
      });
    }
  }

  // Organic inner ring street connecting dry avenues
  const ringR = plazaRadius + Math.max(5.8, radius * 0.32);
  const ringSegPoints: TerraConaRoadPoint[] = [];
  const flushRing = (segIdx: number): void => {
    if (ringSegPoints.length >= 3) {
      roads.push({
        id: `${realm.capital}:ring:${segIdx}`,
        width: Math.max(1.5, radius * 0.048),
        kind: 'ring',
        points: [...ringSegPoints],
      });
    }
    ringSegPoints.length = 0;
  };
  const ringSteps = 20;
  let ringIdx = 0;
  for (let i = 0; i <= ringSteps; i += 1) {
    const a = (i / ringSteps) * Math.PI * 2;
    const wobble = 1 + 0.09 * Math.sin(a * 3 + seed * 0.001) + 0.05 * Math.cos(a * 2);
    const px = Math.cos(a) * ringR * wobble;
    const pz = Math.sin(a) * ringR * wobble;
    if (onDryLand(px, pz, 1.4)) {
      ringSegPoints.push({ x: px, z: pz });
    } else {
      flushRing(ringIdx);
      ringIdx += 1;
    }
  }
  flushRing(ringIdx);

  const instances: TerraConaBuildingInstance[] = [];
  const trees: TerraConaTreeInstance[] = [];
  const treePalette = treePaletteForStyle(realm.stylePack);

  const overlapsBuilding = (x: number, z: number, fp: number, pad = 0.55): boolean => {
    for (const existing of instances) {
      const minD = fp + existing.footprintRadius + pad;
      const dx = x - existing.x;
      const dz = z - existing.z;
      if (dx * dx + dz * dz < minD * minD) return true;
    }
    return false;
  };

  const canPlaceBuilding = (
    x: number,
    z: number,
    fp: number,
    allowPlazaEdge = false,
  ): boolean => {
    if (Math.hypot(x, z) > radius * 0.96) return false;
    const distPlaza = Math.hypot(x, z);
    const minPlaza = allowPlazaEdge ? plaza.radius + fp * 0.68 : plaza.radius + fp + 0.55;
    if (distPlaza < minPlaza) return false;
    if (distanceToRoads(x, z, roads) < fp * 0.62) return false;
    if (overlapsBuilding(x, z, fp, 0.5)) return false;
    if (!onDryLand(x, z, fp * 0.85)) return false;
    return true;
  };

  // 1) Civic Landmarks framing the Market Plaza facing inward (exclude waterfront piers/bridges on dry land)
  const WATERFRONT_INFRA_ASSET_IDS = new Set([
    'infra-city-bridge-arch',
    'infra-quay-wall-stone',
    'p2-jp-harbor-pier',
    'p4-la-lagoon-causeway',
    'p5-af-tropical-pier',
  ]);
  const civicLandmarks = realm.landmarkIds.filter((id) => !WATERFRONT_INFRA_ASSET_IDS.has(id));
  const plazaLandmarks = civicLandmarks.length > 0 ? civicLandmarks : realm.landmarkIds;
  const lmCount = plazaLandmarks.length;
  for (let i = 0; i < lmCount && instances.length < maxInstances; i += 1) {
    const assetId = plazaLandmarks[i]!;
    const scale = 1.05 + rng() * 0.14;
    const fp = 1.75 * scale;
    // Place between avenues along plaza edge
    let placed = false;
    for (let attempt = 0; attempt < 24 && !placed; attempt += 1) {
      const angle =
        aveHeadings[i % aveHeadings.length]! +
        (attempt === 0 ? 0.55 : (rng() - 0.5) * Math.PI * 2);
      const dist = plaza.radius + fp * 0.9 + 0.8 + (attempt > 8 ? attempt * 0.22 : 0);
      const lx = Math.cos(angle) * dist;
      const lz = Math.sin(angle) * dist;
      if (!canPlaceBuilding(lx, lz, fp, true)) continue;
      instances.push({
        id: `${realm.capital}:${instances.length}`,
        assetId,
        landmark: true,
        x: lx,
        z: lz,
        // Face inward toward the central Market Plaza
        rotationRad: Math.atan2(-lx, -lz),
        scale,
        footprintRadius: fp,
      });
      placed = true;
    }
  }

  // 2) Fabric houses aligned neatly along BOTH sides of every avenue & ring road
  const roadOrder = [...roads.filter((r) => r.kind === 'avenue'), ...roads.filter((r) => r.kind === 'ring')];
  for (const road of roadOrder) {
    if (instances.length >= maxInstances) break;
    for (let i = 0; i + 1 < road.points.length && instances.length < maxInstances; i += 1) {
      const a = road.points[i]!;
      const b = road.points[i + 1]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 2.2) continue;
      const tx = dx / segLen;
      const tz = dz / segLen;
      const nx = -tz;
      const nz = tx;
      const roadAngle = Math.atan2(dx, dz);

      const slots = Math.max(1, Math.floor(segLen / 2.9));
      for (let s = 0; s < slots && instances.length < maxInstances; s += 1) {
        const u = (s + 0.5) / slots;
        const bx = a.x + dx * u;
        const bz = a.z + dz * u;
        for (const side of [-1, 1] as const) {
          if (instances.length >= maxInstances) break;
          if (rng() < 0.08) continue; // natural courtyards / alley gaps
          const scale = 0.78 + rng() * 0.28;
          const fp = 1.24 * scale;
          const offset = road.width * 0.5 + fp + 0.46 + rng() * 0.32;
          const lx = bx + nx * side * offset;
          const lz = bz + nz * side * offset;
          if (!canPlaceBuilding(lx, lz, fp)) continue;
          const facing = roadAngle + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          instances.push({
            id: `${realm.capital}:${instances.length}`,
            assetId: pick(rng, realm.fabricIds),
            landmark: false,
            x: lx,
            z: lz,
            rotationRad: facing + (rng() - 0.5) * 0.12,
            scale,
            footprintRadius: fp,
          });
        }
      }
    }
  }

  // 3) Biome-matched stylized 3D trees framing the town, parks & peri-urban forest belt (zero overlap)
  const isSparseBiome = realm.stylePack === 'orkland' || realm.stylePack === 'desert-gulf';
  const targetTrees = isSparseBiome
    ? Math.min(44, Math.max(16, Math.floor(maxInstances * 0.55)))
    : Math.min(112, Math.max(40, Math.floor(maxInstances * 1.25)));
  const maxTreeAttempts = targetTrees * 8;
  for (let attempt = 0; attempt < maxTreeAttempts && trees.length < targetTrees; attempt += 1) {
    const isInnerPark = attempt < targetTrees * 2;
    const angle = rng() * Math.PI * 2;
    const dist = isInnerPark
      ? plaza.radius + 1.8 + rng() * (radius * 0.78)
      : radius * (0.65 + rng() * 0.62);
    const lx = Math.cos(angle) * dist;
    const lz = Math.sin(angle) * dist;
    if (Math.hypot(lx, lz) < plaza.radius + 0.9) continue;
    if (distanceToRoads(lx, lz, roads) < 0.95) continue;
    if (overlapsBuilding(lx, lz, 0.85, 0.35)) continue;
    if (!onDryLand(lx, lz, 0.75)) continue;
    const treeOverlap = trees.some(
      (t) => Math.hypot(t.x - lx, t.z - lz) < 1.65,
    );
    if (treeOverlap) continue;
    trees.push({
      id: `${realm.capital}:tree:${trees.length}`,
      kind: pick(rng, treePalette),
      x: lx,
      z: lz,
      scale: 0.78 + rng() * 0.68,
    });
  }

  return {
    capital: realm.capital,
    realm: realm.name,
    seed,
    radius,
    anchorX,
    anchorZ,
    plaza,
    roads,
    instances,
    trees,
  };
}

export function buildAllTerraConaCityBlueprints(
  presetId: AtlasGraphicsPresetId,
  radiusFor: (realm: TerraConaRealm) => number,
): readonly TerraConaCityBlueprint[] {
  const budget = terraConaCityInstanceBudget(presetId);
  return TERRA_CONA_REALMS.map((realm) =>
    buildTerraConaCityBlueprint({
      capital: realm.capital,
      radius: radiusFor(realm),
      maxInstances: budget,
    }),
  ).filter((bp): bp is TerraConaCityBlueprint => bp !== null);
}

/** True when the layout is organic/asymmetric (used by self-tests). */
export function terraConaBlueprintIsAsymmetric(blueprint: TerraConaCityBlueprint): boolean {
  if (blueprint.instances.length < 12) return false;
  let left = 0;
  let right = 0;
  let axisAligned = 0;
  for (const inst of blueprint.instances) {
    if (inst.x < 0) left += 1;
    else right += 1;
    const deg = ((inst.rotationRad * 180) / Math.PI) % 90;
    const absDeg = Math.abs(deg);
    if (absDeg < 6 || absDeg > 84) axisAligned += 1;
  }
  const imbalance = Math.abs(left - right) / blueprint.instances.length;
  const alignedRatio = axisAligned / blueprint.instances.length;
  return imbalance > 0.02 && alignedRatio < 0.65;
}
