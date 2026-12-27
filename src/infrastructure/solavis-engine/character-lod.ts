/**
 * character-lod — Deterministic 3-tier Character-LOD manager (`#1465`).
 * Location: src/infrastructure/solavis-engine/character-lod.ts
 *
 * Tiers:
 * - `LOD0`: Close-up / active speaker — full VRM, 52 ARKit updates, full PBR materials + shadows.
 * - `LOD1`: Mid-distance — reduced material cost, no per-frame 52-ARKit updates.
 * - `LOD2`: Overview — compact miniature representation, castShadow off, simplified material state.
 *
 * Works both headlessly in Node self-tests and with live `THREE.Object3D` hierarchies.
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import type * as THREE from 'three';
import type { SolavisActorKind } from './actors';
import type { SolavisQualityTier } from './quality';

export type SolavisCharacterLodTier = 'LOD0' | 'LOD1' | 'LOD2';

export interface SolavisCharacterLodTierConfig {
  readonly lod0DistanceM: number;
  readonly lod1DistanceM: number;
  readonly hysteresisM: number;
  readonly maxLod0Actors: number;
  readonly maxLod1Actors: number;
}

export interface SolavisCharacterLodPolicy {
  readonly tier: SolavisCharacterLodTier;
  readonly updateArkitPerFrame: boolean;
  readonly fullMaterialQuality: boolean;
  readonly castShadow: boolean;
  readonly miniatureScaleBoost: number;
}

export interface SolavisCharacterLodActorInput {
  readonly actorId: string;
  readonly kind: SolavisActorKind;
  readonly distanceM: number;
  readonly isSpeaker?: boolean;
  readonly isFocused?: boolean;
}

export interface SolavisCharacterLodAssignment extends SolavisCharacterLodPolicy {
  readonly actorId: string;
  readonly kind: SolavisActorKind;
  readonly distanceM: number;
}

export const SOLAVIS_CHARACTER_LOD_CONFIG: Readonly<
  Record<SolavisQualityTier, SolavisCharacterLodTierConfig>
> = {
  high: {
    lod0DistanceM: 6,
    lod1DistanceM: 18,
    hysteresisM: 0.75,
    maxLod0Actors: 4,
    maxLod1Actors: 12,
  },
  balanced: {
    lod0DistanceM: 4,
    lod1DistanceM: 12,
    hysteresisM: 0.75,
    maxLod0Actors: 2,
    maxLod1Actors: 8,
  },
  lite: {
    lod0DistanceM: 2.5,
    lod1DistanceM: 8,
    hysteresisM: 0.6,
    maxLod0Actors: 1,
    maxLod1Actors: 4,
  },
};

export const SOLAVIS_CHARACTER_LOD_POLICIES: Readonly<
  Record<SolavisCharacterLodTier, SolavisCharacterLodPolicy>
> = {
  LOD0: {
    tier: 'LOD0',
    updateArkitPerFrame: true,
    fullMaterialQuality: true,
    castShadow: true,
    miniatureScaleBoost: 1,
  },
  LOD1: {
    tier: 'LOD1',
    updateArkitPerFrame: false,
    fullMaterialQuality: false,
    castShadow: true,
    miniatureScaleBoost: 1,
  },
  LOD2: {
    tier: 'LOD2',
    updateArkitPerFrame: false,
    fullMaterialQuality: false,
    castShadow: false,
    miniatureScaleBoost: 1,
  },
};

interface SavedMeshLodState {
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
  readonly envMapIntensity?: number;
  readonly roughness?: number;
  readonly hasEnvMapIntensity: boolean;
  readonly hasRoughness: boolean;
}

function tierRank(tier: SolavisCharacterLodTier): number {
  if (tier === 'LOD0') return 0;
  if (tier === 'LOD1') return 1;
  return 2;
}

function promoteTier(tier: SolavisCharacterLodTier): SolavisCharacterLodTier {
  if (tier === 'LOD2') return 'LOD1';
  return 'LOD0';
}

function demoteTier(tier: SolavisCharacterLodTier): SolavisCharacterLodTier {
  if (tier === 'LOD0') return 'LOD1';
  return 'LOD2';
}

/**
 * Resolve a single actor's LOD tier deterministically with hysteresis and
 * active speaker / focus priority boost.
 */
export function resolveSolavisCharacterLod(input: {
  readonly distanceM: number;
  readonly quality: SolavisQualityTier;
  readonly previousTier?: SolavisCharacterLodTier | null;
  readonly isSpeaker?: boolean;
  readonly isFocused?: boolean;
}): SolavisCharacterLodTier {
  const cfg = SOLAVIS_CHARACTER_LOD_CONFIG[input.quality];
  const dist = Number.isFinite(input.distanceM) ? Math.max(0, input.distanceM) : cfg.lod1DistanceM + 1;
  const h = cfg.hysteresisM;
  const prev = input.previousTier ?? null;

  let tier: SolavisCharacterLodTier;
  if (prev === 'LOD0') {
    if (dist <= cfg.lod0DistanceM + h) tier = 'LOD0';
    else if (dist <= cfg.lod1DistanceM + h) tier = 'LOD1';
    else tier = 'LOD2';
  } else if (prev === 'LOD1') {
    if (dist < cfg.lod0DistanceM - h) tier = 'LOD0';
    else if (dist <= cfg.lod1DistanceM + h) tier = 'LOD1';
    else tier = 'LOD2';
  } else if (prev === 'LOD2') {
    if (dist < cfg.lod0DistanceM - h) tier = 'LOD0';
    else if (dist < cfg.lod1DistanceM - h) tier = 'LOD1';
    else tier = 'LOD2';
  } else if (dist <= cfg.lod0DistanceM) {
    tier = 'LOD0';
  } else if (dist <= cfg.lod1DistanceM) {
    tier = 'LOD1';
  } else {
    tier = 'LOD2';
  }

  // Active speaker or focused actor receives a 1-tier promotion so reaction stays legible.
  if (input.isSpeaker || input.isFocused) {
    tier = promoteTier(tier);
  }
  return tier;
}

/**
 * Manages multi-actor LOD assignments across PCs, NPCs & creatures with quality caps
 * and idempotent `Object3D` material/shadow overrides.
 */
export class SolavisCharacterLodManager {
  private readonly lastTiers = new Map<string, SolavisCharacterLodTier>();
  private readonly savedMeshes = new WeakMap<THREE.Object3D, SavedMeshLodState>();
  private readonly appliedRoots = new Set<THREE.Object3D>();
  private disposed = false;

  evaluateAll(
    actors: readonly SolavisCharacterLodActorInput[],
    quality: SolavisQualityTier,
  ): SolavisCharacterLodAssignment[] {
    if (this.disposed) return [];
    const cfg = SOLAVIS_CHARACTER_LOD_CONFIG[quality];

    // Sort deterministically: speakers/focused first, then nearest distance, then actorId.
    const ranked = actors
      .map((actor) => ({
        actor,
        priority: actor.isSpeaker ? 2 : actor.isFocused ? 1 : 0,
        tier: resolveSolavisCharacterLod({
          distanceM: actor.distanceM,
          quality,
          previousTier: this.lastTiers.get(actor.actorId) ?? null,
          isSpeaker: actor.isSpeaker,
          isFocused: actor.isFocused,
        }),
      }))
      .sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority;
        const rDiff = tierRank(a.tier) - tierRank(b.tier);
        if (rDiff !== 0) return rDiff;
        const dDiff = a.actor.distanceM - b.actor.distanceM;
        if (dDiff !== 0) return dDiff;
        return a.actor.actorId.localeCompare(b.actor.actorId);
      });

    let lod0Used = 0;
    let lod1Used = 0;
    const byId = new Map<string, SolavisCharacterLodAssignment>();

    for (const entry of ranked) {
      let tier = entry.tier;
      if (tier === 'LOD0') {
        if (lod0Used < cfg.maxLod0Actors) lod0Used += 1;
        else tier = 'LOD1';
      }
      if (tier === 'LOD1') {
        if (lod1Used < cfg.maxLod1Actors) lod1Used += 1;
        else tier = demoteTier(tier);
      }
      this.lastTiers.set(entry.actor.actorId, tier);
      const policy = SOLAVIS_CHARACTER_LOD_POLICIES[tier];
      byId.set(entry.actor.actorId, {
        actorId: entry.actor.actorId,
        kind: entry.actor.kind,
        distanceM: entry.actor.distanceM,
        ...policy,
      });
    }

    return actors.map((actor) => byId.get(actor.actorId)!);
  }

  applyLodToObject3D(root: THREE.Object3D, tier: SolavisCharacterLodTier): void {
    if (this.disposed) return;
    const policy = SOLAVIS_CHARACTER_LOD_POLICIES[tier];
    this.appliedRoots.add(root);

    root.traverse((obj) => {
      if (!('isMesh' in obj) || !(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      let saved = this.savedMeshes.get(mesh);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const firstMat = materials[0] as
        | (THREE.Material & { envMapIntensity?: number; roughness?: number })
        | undefined;
      if (!saved) {
        saved = {
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          hasEnvMapIntensity: typeof firstMat?.envMapIntensity === 'number',
          envMapIntensity: firstMat?.envMapIntensity,
          hasRoughness: typeof firstMat?.roughness === 'number',
          roughness: firstMat?.roughness,
        };
        this.savedMeshes.set(mesh, saved);
      }

      if (tier === 'LOD0') {
        mesh.castShadow = saved.castShadow;
        mesh.receiveShadow = saved.receiveShadow;
        if (firstMat) {
          if (saved.hasEnvMapIntensity && saved.envMapIntensity !== undefined) {
            firstMat.envMapIntensity = saved.envMapIntensity;
          }
          if (saved.hasRoughness && saved.roughness !== undefined) {
            firstMat.roughness = saved.roughness;
          }
        }
      } else if (tier === 'LOD1') {
        mesh.castShadow = policy.castShadow;
        mesh.receiveShadow = saved.receiveShadow;
        if (firstMat && saved.hasEnvMapIntensity && saved.envMapIntensity !== undefined) {
          firstMat.envMapIntensity = saved.envMapIntensity * 0.72;
        }
      } else {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (firstMat) {
          if (saved.hasEnvMapIntensity && saved.envMapIntensity !== undefined) {
            firstMat.envMapIntensity = saved.envMapIntensity * 0.45;
          }
          if (saved.hasRoughness && saved.roughness !== undefined) {
            firstMat.roughness = Math.max(saved.roughness, 0.78);
          }
        }
      }
    });
  }

  restoreObject3D(root: THREE.Object3D): void {
    this.applyLodToObject3D(root, 'LOD0');
    this.appliedRoots.delete(root);
  }

  clearActor(actorId: string): void {
    this.lastTiers.delete(actorId);
  }

  dispose(): void {
    if (this.disposed) return;
    for (const root of this.appliedRoots) {
      this.applyLodToObject3D(root, 'LOD0');
    }
    this.appliedRoots.clear();
    this.lastTiers.clear();
    this.disposed = true;
  }
}
