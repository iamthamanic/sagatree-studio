/**
 * terra-cona-world-rules — Thin Terra Cona adapter binding the 207 calibrated blueprint
 * settlements, 6 canonical rivers, 3 multi-lobe lakes, and 1.281:1 relief onto the
 * world-agnostic `world-rules` road, bridge, farmland, and ecology scatter engines.
 * Location: src/domains/world/terra-cona/terra-cona-world-rules.ts
 *
 * Pure domain — NO React, NO Three.js, NO HTTP SDKs.
 */
import {
  buildWorldEcologyScatter,
  buildWorldRoadNetwork,
  type WorldEcologyScatterResult,
  type WorldExclusionCircle,
  type WorldRiverPolyline,
  type WorldRoadNetwork,
  type WorldSettlementNode,
} from '../atlas/world-rules';
import { listTerraConaBlueprintPlaces } from './terra-cona-city-blueprint-places';
import {
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_CANONICAL_RIVERS,
  TERRA_CONA_WORLD_SCALE,
  isInTerraConaWaterOrBuffer,
  terraConaMapX,
  terraConaMapZ,
} from './terra-cona-hydrology';
import type { TerraConaTreeKind } from './terra-cona-metropolis';
import {
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaReliefElevation,
} from './terra-cona-v8-relief';
import { listTerraConaWorldSites } from './terra-cona-world-pois';

let cachedRoadNetwork: WorldRoadNetwork | null = null;
let cachedExclusions: readonly WorldExclusionCircle[] | null = null;

function isInTerraConaLakeWater(x: number, z: number, bufferWu = 2.0): boolean {
  for (let i = 0; i < TERRA_CONA_CANONICAL_LAKES.length; i += 1) {
    const lake = TERRA_CONA_CANONICAL_LAKES[i]!;
    let hit = false;
    for (let j = 0; j < lake.lobes.length; j += 1) {
      const lb = lake.lobes[j]!;
      const nx = (x - lb.cx) / (lb.rx + bufferWu);
      const nz = (z - lb.cz) / (lb.rz + bufferWu);
      if (nx * nx + nz * nz < 0.96) {
        hit = true;
        break;
      }
    }
    if (!hit) continue;
    if (lake.island && Math.hypot(x - lake.island.cx, z - lake.island.cz) < Math.max(0.5, lake.island.radius * 0.85 - bufferWu)) {
      continue;
    }
    if (lake.isMarshLagoon) {
      let onMarsh = false;
      for (const mi of lake.marshIslands) {
        const mx = (x - mi.cx) / Math.max(0.5, mi.rx * 0.85 - bufferWu);
        const mz = (z - mi.cz) / Math.max(0.5, mi.rz * 0.85 - bufferWu);
        if (mx * mx + mz * mz < 1) {
          onMarsh = true;
          break;
        }
      }
      if (onMarsh) continue;
    }
    return true;
  }
  return false;
}

/** Deterministic, cached Terra Cona overland road network, stone river bridges, farmland & sightlines. */
export function getTerraConaWorldRoadNetwork(): WorldRoadNetwork {
  if (cachedRoadNetwork) return cachedRoadNetwork;

  const places = listTerraConaBlueprintPlaces();
  const settlements: WorldSettlementNode[] = places.map((p) => ({
    id: p.slug,
    name: p.name,
    realmId: p.realmId,
    tier: p.tier,
    x: p.x,
    z: p.z,
    radiusWu: p.worldRadiusWu,
  }));

  const rivers: WorldRiverPolyline[] = TERRA_CONA_CANONICAL_RIVERS.map((r) => ({
    id: r.id,
    name: r.name,
    halfWidthWu: r.halfWidthWu,
    sourceWidthFactor: r.sourceWidthFactor,
    mouthWidthFactor: r.mouthWidthFactor,
    points: r.points,
  }));

  const extraExclusions = listTerraConaWorldSites().map((s) => ({
    x: s.x,
    z: s.z,
    radiusWu: s.radiusWu + 2.0,
  }));

  cachedRoadNetwork = buildWorldRoadNetwork({
    settlements,
    rivers,
    extraExclusions,
    worldExtentWu: TERRA_CONA_RELIEF_WORLD_EXTENT,
    sampleElevation: sampleTerraConaReliefElevation,
    isWaterOrBuffer: isInTerraConaWaterOrBuffer,
    isLakeWater: isInTerraConaLakeWater,
    maxSlope: 0.36,
    maxOceanGapWu: 3.5,
    maxInterRealmDistWu: 310,
  });
  return cachedRoadNetwork;
}

/** Deterministic tree species resolver matching Terra Cona's regional climates & biomes. */
export function resolveTerraConaTreeKind(
  wx: number,
  wz: number,
  pick: number,
  _biomeCode?: number,
): TerraConaTreeKind {
  const s = TERRA_CONA_WORLD_SCALE;
  const distTomarak = Math.hypot(wx - terraConaMapX(670), wz - terraConaMapZ(362));
  const distMarosan = Math.hypot(wx - terraConaMapX(920), wz - terraConaMapZ(420));
  if (distTomarak < 120 * s) {
    return pick > 0.3 ? 'volcanic' : 'pine';
  }
  if (distMarosan < 95 * s) {
    return pick > 0.42 ? 'cherry' : pick > 0.16 ? 'pine' : 'broadleaf';
  }
  if (wz > terraConaMapZ(660) && wx > terraConaMapX(610)) {
    return pick > 0.35 ? 'palm' : 'cypress';
  }
  if (wz > terraConaMapZ(680) && wx > terraConaMapX(340)) {
    return pick > 0.36 ? 'cypress' : 'broadleaf';
  }
  if (wz < terraConaMapZ(260)) {
    return pick > 0.25 ? 'pine' : 'broadleaf';
  }
  return pick > 0.56 ? 'pine' : pick > 0.16 ? 'broadleaf' : 'autumn';
}

export function getTerraConaEcologyExclusions(): readonly WorldExclusionCircle[] {
  if (cachedExclusions) return cachedExclusions;
  const places = listTerraConaBlueprintPlaces();
  const sites = listTerraConaWorldSites();
  const out: WorldExclusionCircle[] = [];
  for (let i = 0; i < places.length; i += 1) {
    const p = places[i]!;
    out.push({
      x: p.x,
      z: p.z,
      radiusWu: p.worldRadiusWu + (p.tier === 'capital' ? 4.5 : 2.8),
    });
  }
  for (let i = 0; i < sites.length; i += 1) {
    const s = sites[i]!;
    out.push({
      x: s.x,
      z: s.z,
      radiusWu: s.radiusWu + 3.0,
    });
  }
  cachedExclusions = out;
  return cachedExclusions;
}

export function buildTerraConaEcologyScatter(input: {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly reachWu: number;
  readonly maxTrees: number;
  readonly maxShrubs?: number;
  readonly maxBoulders?: number;
  readonly sampleElevation?: (x: number, z: number) => number;
}): WorldEcologyScatterResult<TerraConaTreeKind> {
  return buildWorldEcologyScatter<TerraConaTreeKind>({
    cameraX: input.cameraX,
    cameraZ: input.cameraZ,
    reachWu: input.reachWu,
    maxTrees: input.maxTrees,
    maxShrubs: input.maxShrubs,
    maxBoulders: input.maxBoulders,
    roadNetwork: getTerraConaWorldRoadNetwork(),
    exclusions: getTerraConaEcologyExclusions(),
    sampleElevation: input.sampleElevation ?? sampleTerraConaReliefElevation,
    sampleBiomeCode: sampleTerraConaCanonicalBiomeCode,
    isWaterOrBuffer: isInTerraConaWaterOrBuffer,
    resolveTreeKind: resolveTerraConaTreeKind,
    minElevationWu: 0.75,
    maxElevationWu: 18.5,
    maxSlope: 0.34,
    waterBufferWu: 2.6,
    roadBufferWu: 1.85,
  });
}
