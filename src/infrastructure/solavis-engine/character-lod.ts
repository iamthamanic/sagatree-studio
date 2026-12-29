/**
 * character-lod — Deterministic 3-tier Character-LOD manager (`#1465`, `SOLAVIS-05`).
 * Location: src/infrastructure/solavis-engine/character-lod.ts
 *
 * Tiers:
 * - `LOD0`: Close-up / active speaker — full VRM, 52 ARKit updates, full PBR materials + shadows.
 * - `LOD1`: Mid-distance — reduced envMap intensity, full base roughness restored, no per-frame 52-ARKit.
 * - `LOD2`: Overview — castShadow/receiveShadow off, reduced envMap intensity & elevated roughness.
 *
 * Ref-counts material overrides by highest-priority (lowest tier rank) active root so a distant
 * `LOD2` actor never degrades a close-up `LOD0` actor sharing the same material.
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import type { SolavisActorKind, SolavisVec3 } from './actors';
import type { SolavisQualityTier } from './quality';

export type SolavisCharacterLodTier = 'LOD0' | 'LOD1' | 'LOD2';

export interface SolavisCameraLike {
  readonly position: SolavisVec3;
  readonly fov?: number;
  readonly isOrthographicCamera?: boolean;
  readonly top?: number;
  readonly bottom?: number;
  readonly zoom?: number;
  getWorldPosition?: (target: THREE.Vector3) => THREE.Vector3;
}

export interface SolavisActorCameraMetrics {
  readonly distanceM: number;
  readonly effectiveDistanceM: number;
  readonly screenHeightFraction: number;
  readonly screenHeightPx: number;
}

export interface SolavisCharacterLodCameraActorInput {
  readonly actorId: string;
  readonly kind: SolavisActorKind;
  readonly root?: THREE.Object3D | null;
  readonly worldPos?: SolavisVec3;
  readonly actorHeightM?: number;
  readonly isSpeaker?: boolean;
  readonly isFocused?: boolean;
}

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
  readonly screenHeightFraction?: number;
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

interface SavedMeshShadowState {
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

interface SavedMaterialState {
  readonly envMapIntensity?: number;
  readonly roughness?: number;
  readonly hasEnvMapIntensity: boolean;
  readonly hasRoughness: boolean;
}

type MaterialWithLodScalars = THREE.Material & {
  envMapIntensity?: number;
  roughness?: number;
};

const REFERENCE_FOV_DEG = 45;
const REFERENCE_HALF_TAN = Math.tan((REFERENCE_FOV_DEG * Math.PI) / 360);
const DEFAULT_ACTOR_HEIGHT_M = 1.75;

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

function compareActorIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Compute camera-relative distance, FOV- and height-normalized effective distance
 * (45 deg FOV, 1.75 m reference actor), and projected screen-height ratio.
 */
export function computeSolavisActorCameraMetrics(input: {
  readonly actorWorldPos: SolavisVec3;
  readonly cameraWorldPos: SolavisVec3;
  readonly actorHeightM?: number;
  readonly cameraFovDeg?: number;
  readonly viewportHeightPx?: number;
  readonly orthoViewHeightM?: number;
}): SolavisActorCameraMetrics {
  const dx = input.actorWorldPos.x - input.cameraWorldPos.x;
  const dy = input.actorWorldPos.y - input.cameraWorldPos.y;
  const dz = input.actorWorldPos.z - input.cameraWorldPos.z;
  const rawDist = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(rawDist)) {
    return {
      distanceM: Number.POSITIVE_INFINITY,
      effectiveDistanceM: Number.POSITIVE_INFINITY,
      screenHeightFraction: 0,
      screenHeightPx: 0,
    };
  }
  const distanceM = Math.max(0, rawDist);
  const actorHeight =
    typeof input.actorHeightM === 'number' && Number.isFinite(input.actorHeightM)
      ? Math.max(0.1, input.actorHeightM)
      : DEFAULT_ACTOR_HEIGHT_M;
  const heightScale = DEFAULT_ACTOR_HEIGHT_M / actorHeight;
  const vpHeight =
    typeof input.viewportHeightPx === 'number' && Number.isFinite(input.viewportHeightPx)
      ? Math.max(1, input.viewportHeightPx)
      : 720;

  let viewSpan: number;
  let effectiveDistanceM: number;
  if (
    typeof input.orthoViewHeightM === 'number' &&
    Number.isFinite(input.orthoViewHeightM) &&
    input.orthoViewHeightM > 0
  ) {
    viewSpan = input.orthoViewHeightM;
    effectiveDistanceM = (viewSpan / (2 * REFERENCE_HALF_TAN)) * heightScale;
  } else {
    const fovDeg =
      typeof input.cameraFovDeg === 'number' && Number.isFinite(input.cameraFovDeg)
        ? Math.max(10, Math.min(130, input.cameraFovDeg))
        : REFERENCE_FOV_DEG;
    const halfTan = Math.tan((fovDeg * Math.PI) / 360);
    viewSpan = Math.max(0.01, 2 * distanceM * halfTan);
    effectiveDistanceM = distanceM * (halfTan / REFERENCE_HALF_TAN) * heightScale;
  }

  const screenHeightFraction = distanceM < 0.01 && !input.orthoViewHeightM
    ? 1
    : Math.min(1, actorHeight / viewSpan);

  return {
    distanceM,
    effectiveDistanceM,
    screenHeightFraction,
    screenHeightPx: screenHeightFraction * vpHeight,
  };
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

  if (input.isSpeaker || input.isFocused) {
    tier = promoteTier(tier);
  }
  return tier;
}

/**
 * Manages multi-actor LOD assignments across PCs, NPCs & creatures with quality caps,
 * per-material shared-owner ref-counting, and clean `Object3D` restore/dispose.
 */
export class SolavisCharacterLodManager {
  private readonly lastTiers = new Map<string, SolavisCharacterLodTier>();
  private readonly lastAppliedRootTiers = new WeakMap<THREE.Object3D, SolavisCharacterLodTier>();
  private readonly savedMeshes = new WeakMap<THREE.Object3D, SavedMeshShadowState>();
  private readonly savedMaterials = new WeakMap<THREE.Material, SavedMaterialState>();
  private readonly materialOwners = new Map<THREE.Material, Map<THREE.Object3D, SolavisCharacterLodTier>>();
  private readonly rootMaterials = new Map<THREE.Object3D, Set<THREE.Material>>();
  private readonly appliedRoots = new Set<THREE.Object3D>();
  private readonly cameraPosScratch = new THREE.Vector3();
  private readonly actorPosScratch = new THREE.Vector3();
  private readonly scratchScreenFractions = new Map<string, number>();
  private readonly scratchEvalInputs: SolavisCharacterLodActorInput[] = [];
  private disposed = false;

  evaluateForCamera(input: {
    readonly camera: SolavisCameraLike;
    readonly actors: readonly SolavisCharacterLodCameraActorInput[];
    readonly quality: SolavisQualityTier;
    readonly viewportHeightPx?: number;
    readonly applyToRoots?: boolean;
  }): SolavisCharacterLodAssignment[] {
    if (this.disposed) return [];
    const camPos = input.camera.getWorldPosition
      ? input.camera.getWorldPosition(this.cameraPosScratch)
      : this.cameraPosScratch.set(
          input.camera.position.x,
          input.camera.position.y,
          input.camera.position.z,
        );
    const orthoViewHeightM =
      input.camera.isOrthographicCamera &&
      typeof input.camera.top === 'number' &&
      typeof input.camera.bottom === 'number'
        ? Math.abs(input.camera.top - input.camera.bottom) / Math.max(0.01, input.camera.zoom ?? 1)
        : undefined;

    this.scratchScreenFractions.clear();
    this.scratchEvalInputs.length = 0;

    for (let i = 0; i < input.actors.length; i += 1) {
      const actor = input.actors[i];
      const worldPos = actor.root
        ? actor.root.getWorldPosition(this.actorPosScratch)
        : this.actorPosScratch.set(
            actor.worldPos?.x ?? 0,
            actor.worldPos?.y ?? 0,
            actor.worldPos?.z ?? 0,
          );
      const metrics = computeSolavisActorCameraMetrics({
        actorWorldPos: worldPos,
        cameraWorldPos: camPos,
        actorHeightM: actor.actorHeightM,
        cameraFovDeg: input.camera.fov,
        viewportHeightPx: input.viewportHeightPx,
        orthoViewHeightM,
      });
      this.scratchScreenFractions.set(actor.actorId, metrics.screenHeightFraction);
      this.scratchEvalInputs.push({
        actorId: actor.actorId,
        kind: actor.kind,
        distanceM: metrics.effectiveDistanceM,
        isSpeaker: actor.isSpeaker,
        isFocused: actor.isFocused,
      });
    }

    const assignments = this.evaluateAll(this.scratchEvalInputs, input.quality);
    if (input.applyToRoots) {
      for (let i = 0; i < input.actors.length; i += 1) {
        const root = input.actors[i].root;
        const asn = assignments[i];
        if (!root || !asn) continue;
        if (this.lastAppliedRootTiers.get(root) !== asn.tier) {
          this.applyLodToObject3D(root, asn.tier);
        }
      }
    }
    return assignments.map((asn) => ({
      ...asn,
      screenHeightFraction: this.scratchScreenFractions.get(asn.actorId),
    }));
  }

  evaluateAll(
    actors: readonly SolavisCharacterLodActorInput[],
    quality: SolavisQualityTier,
  ): SolavisCharacterLodAssignment[] {
    if (this.disposed) return [];
    const cfg = SOLAVIS_CHARACTER_LOD_CONFIG[quality];

    // Deduplicate by actorId (first entry wins) so quotas cannot be inflated.
    const seen = new Set<string>();
    const uniqueActors: SolavisCharacterLodActorInput[] = [];
    for (let i = 0; i < actors.length; i += 1) {
      const actor = actors[i];
      if (seen.has(actor.actorId)) continue;
      seen.add(actor.actorId);
      uniqueActors.push(actor);
    }

    const ranked = uniqueActors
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
        return compareActorIds(a.actor.actorId, b.actor.actorId);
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

    const result: SolavisCharacterLodAssignment[] = [];
    for (let i = 0; i < actors.length; i += 1) {
      const found = byId.get(actors[i].actorId);
      if (found) result.push(found);
    }
    return result;
  }

  private writeMaterialForEffectiveTier(mat: THREE.Material): void {
    const saved = this.savedMaterials.get(mat);
    if (!saved) return;
    const owners = this.materialOwners.get(mat);
    let bestTier: SolavisCharacterLodTier = 'LOD0';
    if (owners && owners.size > 0) {
      bestTier = 'LOD2';
      for (const t of owners.values()) {
        if (tierRank(t) < tierRank(bestTier)) bestTier = t;
      }
    }
    const target = mat as MaterialWithLodScalars;
    if (bestTier === 'LOD0') {
      if (saved.hasEnvMapIntensity && saved.envMapIntensity !== undefined) {
        target.envMapIntensity = saved.envMapIntensity;
      }
      if (saved.hasRoughness && saved.roughness !== undefined) {
        target.roughness = saved.roughness;
      }
    } else if (bestTier === 'LOD1') {
      if (saved.hasEnvMapIntensity && saved.envMapIntensity !== undefined) {
        target.envMapIntensity = saved.envMapIntensity * 0.72;
      }
      if (saved.hasRoughness && saved.roughness !== undefined) {
        target.roughness = saved.roughness;
      }
    } else {
      if (saved.hasEnvMapIntensity && saved.envMapIntensity !== undefined) {
        target.envMapIntensity = saved.envMapIntensity * 0.45;
      }
      if (saved.hasRoughness && saved.roughness !== undefined) {
        target.roughness = Math.max(saved.roughness, 0.78);
      }
    }
  }

  private releaseRootMaterials(root: THREE.Object3D): void {
    const prevMats = this.rootMaterials.get(root);
    if (!prevMats) return;
    for (const mat of prevMats) {
      const owners = this.materialOwners.get(mat);
      if (!owners) continue;
      owners.delete(root);
      this.writeMaterialForEffectiveTier(mat);
      if (owners.size === 0) this.materialOwners.delete(mat);
    }
    this.rootMaterials.delete(root);
  }

  applyLodToObject3D(root: THREE.Object3D, tier: SolavisCharacterLodTier): void {
    if (this.disposed) return;
    const policy = SOLAVIS_CHARACTER_LOD_POLICIES[tier];
    this.appliedRoots.add(root);
    this.lastAppliedRootTiers.set(root, tier);

    const nextMats = new Set<THREE.Material>();

    const handleMaterial = (mat: THREE.Material | undefined): void => {
      if (!mat) return;
      nextMats.add(mat);
      if (!this.savedMaterials.has(mat)) {
        const target = mat as MaterialWithLodScalars;
        this.savedMaterials.set(mat, {
          hasEnvMapIntensity: typeof target.envMapIntensity === 'number',
          envMapIntensity: target.envMapIntensity,
          hasRoughness: typeof target.roughness === 'number',
          roughness: target.roughness,
        });
      }
      let owners = this.materialOwners.get(mat);
      if (!owners) {
        owners = new Map();
        this.materialOwners.set(mat, owners);
      }
      owners.set(root, tier);
      this.writeMaterialForEffectiveTier(mat);
    };

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      let savedMesh = this.savedMeshes.get(obj);
      if (!savedMesh) {
        savedMesh = { castShadow: obj.castShadow, receiveShadow: obj.receiveShadow };
        this.savedMeshes.set(obj, savedMesh);
      }
      if (tier === 'LOD0') {
        obj.castShadow = savedMesh.castShadow;
        obj.receiveShadow = savedMesh.receiveShadow;
      } else if (tier === 'LOD1') {
        obj.castShadow = savedMesh.castShadow && policy.castShadow;
        obj.receiveShadow = savedMesh.receiveShadow;
      } else {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
      if (Array.isArray(obj.material)) {
        for (let i = 0; i < obj.material.length; i += 1) {
          handleMaterial(obj.material[i]);
        }
      } else {
        handleMaterial(obj.material);
      }
    });

    const prevMats = this.rootMaterials.get(root);
    if (prevMats) {
      for (const oldMat of prevMats) {
        if (nextMats.has(oldMat)) continue;
        const owners = this.materialOwners.get(oldMat);
        if (!owners) continue;
        owners.delete(root);
        this.writeMaterialForEffectiveTier(oldMat);
        if (owners.size === 0) this.materialOwners.delete(oldMat);
      }
    }
    this.rootMaterials.set(root, nextMats);
  }

  /** Re-apply the last resolved LOD tier after attaching child meshes or swapping materials. */
  reapplyRoot(root: THREE.Object3D): void {
    const tier = this.lastAppliedRootTiers.get(root);
    if (tier) this.applyLodToObject3D(root, tier);
  }

  restoreObject3D(root: THREE.Object3D): void {
    this.applyLodToObject3D(root, 'LOD0');
    this.releaseRootMaterials(root);
    this.appliedRoots.delete(root);
    this.lastAppliedRootTiers.delete(root);
  }

  clearActor(actorId: string): void {
    this.lastTiers.delete(actorId);
  }

  dispose(): void {
    if (this.disposed) return;
    for (const root of this.appliedRoots) {
      this.applyLodToObject3D(root, 'LOD0');
      this.releaseRootMaterials(root);
      this.lastAppliedRootTiers.delete(root);
    }
    this.appliedRoots.clear();
    this.materialOwners.clear();
    this.rootMaterials.clear();
    this.lastTiers.clear();
    this.disposed = true;
  }
}
