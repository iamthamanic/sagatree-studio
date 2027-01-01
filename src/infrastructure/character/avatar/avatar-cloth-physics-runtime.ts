/**
 * avatar-cloth-physics-runtime — CC-12 Slice 2 live XPBD hybrid cloth & 55-bone capsule runtime.
 * Location: src/infrastructure/character/avatar/avatar-cloth-physics-runtime.ts
 *
 * Consumes `SolavisHybridClothSolver` and `SolavisClothCapsuleRig` strictly via `../../solavis-engine`.
 * Clones geometry per cloth-enabled slot before solving so shared LRU templates stay immutable.
 */
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { AvatarRigAnalysisResult } from '../../../domains/character/avatar';
import {
  SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE,
  SolavisClothCapsuleRig,
  SolavisHybridClothSolver,
  extractSolavisClothMaxDistanceMask,
  resolveSolavisClothTierMode,
  type SolavisClothSimulationStats,
  type SolavisClothSpringBoneManagerLike,
  type SolavisQualityTier,
} from '../../solavis-engine';

interface ClothMeshBinding {
  readonly mesh: THREE.SkinnedMesh;
  readonly originalGeometry: THREE.BufferGeometry;
  readonly clonedGeometry: THREE.BufferGeometry;
  readonly solver: SolavisHybridClothSolver;
}

interface ClothSlotBinding {
  readonly root: THREE.Object3D;
  readonly bindings: readonly ClothMeshBinding[];
}

export interface AvatarClothPhysicsStats {
  readonly activeSlots: number;
  readonly activeSolvers: number;
  readonly lastTotalStepMs: number;
  readonly maxSingleStepMs: number;
  readonly totalCollisionsResolved: number;
}

function readClothMeta(root: THREE.Object3D): { maxDistanceScaleM: number } | null {
  const ud = root.userData?.sagatree as { clothSim?: { enabled?: boolean; maxDistanceScaleM?: number } } | undefined;
  const spec = ud?.clothSim;
  if (!spec?.enabled) return null;
  const scale = typeof spec.maxDistanceScaleM === 'number' && Number.isFinite(spec.maxDistanceScaleM)
    ? Math.max(0.02, Math.min(0.45, spec.maxDistanceScaleM))
    : 0.16;
  return { maxDistanceScaleM: scale };
}

function hasClothMaxDistAttribute(geometry: THREE.BufferGeometry): boolean {
  return Boolean(
    geometry.getAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE)
    ?? geometry.getAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE.toLowerCase()),
  );
}


export class AvatarClothPhysicsRuntime {
  private readonly slots = new Map<THREE.Object3D, ClothSlotBinding>();
  private capsuleRig: SolavisClothCapsuleRig | null = null;
  private springBoneManager: SolavisClothSpringBoneManagerLike | undefined;
  private lastTotalStepMs = 0;
  private maxSingleStepMs = 0;
  private totalCollisionsResolved = 0;
  private disposed = false;

  bindAvatar(root: THREE.Object3D, vrm?: VRM, _rigAnalysis?: AvatarRigAnalysisResult): void {
    this.unbind();
    if (this.disposed) return;
    this.springBoneManager = (vrm as unknown as { springBoneManager?: SolavisClothSpringBoneManagerLike } | undefined)
      ?.springBoneManager;
    const rig = new SolavisClothCapsuleRig();
    rig.bind(root);
    this.capsuleRig = rig;
  }

  /**
   * Attempt to attach XPBD cloth solvers to a mounted modular slot.
   * Returns true if at least one mesh carried `_SAGATREE_CLOTH_MAXDIST` with movable vertices.
   */
  registerSlot(root: THREE.Object3D): boolean {
    if (this.disposed) return false;
    this.unregisterSlot(root);
    const clothMeta = readClothMeta(root);
    const meshBindings: ClothMeshBinding[] = [];
    const seen = new Set<THREE.SkinnedMesh>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.SkinnedMesh) || seen.has(obj)) return;
      if ((obj.userData as { solavisOutline?: boolean } | undefined)?.solavisOutline) return;
      if (!hasClothMaxDistAttribute(obj.geometry)) return;
      seen.add(obj);

      const mask = extractSolavisClothMaxDistanceMask(obj.geometry);
      let hasMovable = false;
      for (let i = 0; i < mask.length; i += 1) {
        if (mask[i] > 1e-4) {
          hasMovable = true;
          break;
        }
      }
      if (!hasMovable) return;

      const origGeo = obj.geometry;
      const clonedGeo = origGeo.clone();
      obj.geometry = clonedGeo;
      (obj.userData as Record<string, unknown>).solavisClothOwnedGeometry = clonedGeo;
      const solver = new SolavisHybridClothSolver(obj, {
        maxDistanceMask: mask,
        config: {
          maxDistanceScaleM: clothMeta?.maxDistanceScaleM ?? 0.16,
        },
        springBoneManager: this.springBoneManager,
      });
      meshBindings.push({
        mesh: obj,
        originalGeometry: origGeo,
        clonedGeometry: clonedGeo,
        solver,
      });
    });

    if (meshBindings.length === 0) return false;
    this.slots.set(root, { root, bindings: meshBindings });
    return true;
  }

  unregisterSlot(root: THREE.Object3D): void {
    const existing = this.slots.get(root);
    if (!existing) return;
    for (const b of existing.bindings) {
      b.solver.dispose();
      delete (b.mesh.userData as Record<string, unknown>).solavisClothOwnedGeometry;
      b.mesh.geometry = b.originalGeometry;
      b.clonedGeometry.dispose();
    }
    this.slots.delete(root);
  }

  hasSlot(root: THREE.Object3D): boolean {
    return this.slots.has(root);
  }

  update(dtSec: number, quality: SolavisQualityTier, prefersReducedMotion: boolean): SolavisClothSimulationStats | null {
    if (this.disposed || this.slots.size === 0) {
      this.lastTotalStepMs = 0;
      return null;
    }
    const mode = resolveSolavisClothTierMode(quality, prefersReducedMotion);
    let capsules: readonly import('../../solavis-engine').SolavisClothCapsule[] | undefined;
    if (mode === 'xpbd' && this.capsuleRig) {
      this.capsuleRig.updateWorldCapsules();
      capsules = this.capsuleRig.getActiveCapsules();
    }
    let totalMs = 0;
    let maxMs = 0;
    let collisions = 0;
    let lastStats: SolavisClothSimulationStats | null = null;

    for (const slot of this.slots.values()) {
      if (!slot.root.visible) continue;
      for (const b of slot.bindings) {
        if (!b.mesh.visible) continue;
        const stats = b.solver.step({
          dtSec,
          quality,
          prefersReducedMotion,
          capsules,
        });
        lastStats = stats;
        totalMs += stats.lastStepMs;
        if (stats.lastStepMs > maxMs) maxMs = stats.lastStepMs;
        collisions += stats.capsuleCollisionsResolved;
      }
    }
    this.lastTotalStepMs = totalMs;
    this.maxSingleStepMs = Math.max(this.maxSingleStepMs, maxMs);
    this.totalCollisionsResolved = collisions;
    return lastStats;
  }

  resetAll(): void {
    for (const slot of this.slots.values()) {
      for (const b of slot.bindings) {
        b.solver.reset();
      }
    }
  }

  getStats(): AvatarClothPhysicsStats {
    let activeSolvers = 0;
    for (const slot of this.slots.values()) {
      activeSolvers += slot.bindings.length;
    }
    return {
      activeSlots: this.slots.size,
      activeSolvers,
      lastTotalStepMs: this.lastTotalStepMs,
      maxSingleStepMs: this.maxSingleStepMs,
      totalCollisionsResolved: this.totalCollisionsResolved,
    };
  }

  unbind(): void {
    for (const root of [...this.slots.keys()]) {
      this.unregisterSlot(root);
    }
    this.capsuleRig = null;
    this.springBoneManager = undefined;
    this.lastTotalStepMs = 0;
    this.maxSingleStepMs = 0;
    this.totalCollisionsResolved = 0;
  }

  dispose(): void {
    this.disposed = true;
    this.unbind();
  }
}
