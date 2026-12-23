/**
 * terra-cona-metropolis — Organic asymmetric capital blueprints + zoom LOD.
 * Location: src/domains/world/auenwelt/terra-cona-metropolis.ts
 *
 * Pure domain — no React / Three.js / Host SDKs.
 * Each capital gets a deterministic, historically grown street fabric (no rigid grid)
 * from its style-pack assets. Runtime instances those blueprints with InstancedMesh.
 */

import type { AtlasGraphicsPresetId } from '../atlas/atlas-renderer-target';
import {
  TERRA_CONA_REALMS,
  terraConaRealmByCapital,
  type TerraConaRealm,
} from './terra-cona-canonical-world';

export type TerraConaLodBand = 'hidden' | 'lod1' | 'game';

export type TerraConaBuildingInstance = {
  readonly id: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly scale: number;
};

export type TerraConaCityBlueprint = {
  readonly capital: string;
  readonly realm: string;
  readonly seed: number;
  readonly radius: number;
  readonly instances: readonly TerraConaBuildingInstance[];
};

export const TERRA_CONA_CITY_LOD = {
  /** World-span below which nearby capitals start drawing lod1 fabric. */
  worldRevealSpan: 240,
  /** World-span below which game-glb replaces lod1. */
  worldGameSpan: 92,
  /** Settlement maps always draw the capital; game-glb under this span. */
  settlementGameSpan: 180,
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
  if (presetId === 'lite') return 90;
  if (presetId === 'high') return 220;
  return 150;
}

/**
 * Organic growth: civic core + irregular spines + jittered parcels.
 * Intentionally not a symmetric grid — left/right counts and angles drift.
 */
export function buildTerraConaCityBlueprint(input: {
  readonly capital: string;
  readonly radius: number;
  readonly maxInstances: number;
}): TerraConaCityBlueprint | null {
  const realm = terraConaRealmByCapital(input.capital);
  if (!realm) return null;
  const radius = Math.max(8, input.radius);
  const maxInstances = Math.max(24, Math.floor(input.maxInstances));
  const seed = hashSeed(`terra-cona-city-v1:${realm.capital}`);
  const rng = mulberry32(seed);
  const instances: TerraConaBuildingInstance[] = [];

  const push = (
    assetId: string,
    x: number,
    z: number,
    rotationRad: number,
    scale: number,
    landmark: boolean,
  ): void => {
    if (instances.length >= maxInstances) return;
    instances.push({
      id: `${realm.capital}:${instances.length}`,
      assetId,
      landmark,
      x,
      z,
      rotationRad,
      scale,
    });
  };

  // Signature landmarks around an off-center civic heart.
  const heartX = (rng() - 0.42) * radius * 0.18;
  const heartZ = (rng() - 0.55) * radius * 0.16;
  realm.landmarkIds.forEach((assetId, index) => {
    const angle = rng() * Math.PI * 2;
    const dist = index === 0 ? 0 : radius * (0.08 + rng() * 0.16);
    push(
      assetId,
      heartX + Math.cos(angle) * dist,
      heartZ + Math.sin(angle) * dist,
      rng() * Math.PI * 2,
      1.15 + rng() * 0.25,
      true,
    );
  });

  const spineCount = 5 + Math.floor(rng() * 4);
  for (let s = 0; s < spineCount; s += 1) {
    const heading = rng() * Math.PI * 2;
    const curve = (rng() - 0.5) * 0.9;
    const steps = 7 + Math.floor(rng() * 8);
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const dist = radius * (0.12 + t * 0.82);
      const bend = heading + curve * t * t;
      const side = (rng() - 0.5) * radius * 0.16;
      const nx = Math.cos(bend) * dist + Math.cos(bend + Math.PI / 2) * side;
      const nz = Math.sin(bend) * dist + Math.sin(bend + Math.PI / 2) * side;
      if (nx * nx + nz * nz > radius * radius) continue;
      const fabric = pick(rng, realm.fabricIds);
      push(
        fabric,
        heartX + nx,
        heartZ + nz,
        bend + (rng() - 0.5) * 0.7,
        0.82 + rng() * 0.38,
        false,
      );
      if (rng() > 0.55) {
        const ox = nx + (rng() - 0.5) * radius * 0.12;
        const oz = nz + (rng() - 0.5) * radius * 0.12;
        if (ox * ox + oz * oz <= radius * radius) {
          push(
            pick(rng, realm.fabricIds),
            heartX + ox,
            heartZ + oz,
            bend + (rng() - 0.5) * 1.1,
            0.74 + rng() * 0.34,
            false,
          );
        }
      }
    }
  }

  // Outer fringe — uneven parcels so the silhouette stays asymmetric.
  const fringe = Math.floor(maxInstances * 0.22);
  for (let i = 0; i < fringe; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = radius * (0.62 + rng() * 0.36);
    push(
      pick(rng, realm.fabricIds),
      heartX + Math.cos(angle) * dist,
      heartZ + Math.sin(angle) * dist * (0.78 + rng() * 0.4),
      rng() * Math.PI * 2,
      0.7 + rng() * 0.3,
      false,
    );
  }

  return {
    capital: realm.capital,
    realm: realm.name,
    seed,
    radius,
    instances,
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

/** True when the layout is not a mirrored/grid-like stamp (used by self-tests). */
export function terraConaBlueprintIsAsymmetric(blueprint: TerraConaCityBlueprint): boolean {
  if (blueprint.instances.length < 20) return false;
  let left = 0;
  let right = 0;
  let axisAligned = 0;
  for (const inst of blueprint.instances) {
    if (inst.x < 0) left += 1;
    else right += 1;
    const deg = ((inst.rotationRad * 180) / Math.PI) % 90;
    if (Math.abs(deg) < 6 || Math.abs(deg - 90) < 6) axisAligned += 1;
  }
  const imbalance = Math.abs(left - right) / blueprint.instances.length;
  const alignedRatio = axisAligned / blueprint.instances.length;
  return imbalance > 0.04 && alignedRatio < 0.55;
}
