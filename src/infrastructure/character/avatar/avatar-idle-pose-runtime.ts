/**
 * avatar-idle-pose-runtime — Procedural 5-pose idle stances + breathing + blinking (CC-02).
 * Location: src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts
 *
 * Pure Three.js runtime (no React). Captures bone rest quaternions once on bind and applies
 * smooth pose offsets, sinusoidal breathing, and natural periodic blinking.
 * Honors `prefers-reduced-motion` and cleanly yields whenever AnimationMixer clips,
 * LiveAct face tracking, or Face Mapping authoring are active.
 */

import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type {
  AvatarIdlePoseId,
  AvatarRigAnalysisResult,
  SagaTreeHumanoidBoneId,
} from '../../../domains/character/avatar';

type EulerXYZ = readonly [number, number, number];
type PoseOffsets = Readonly<Partial<Record<SagaTreeHumanoidBoneId, EulerXYZ>>>;

const POSE_DEFINITIONS: Readonly<Record<AvatarIdlePoseId, PoseOffsets>> = {
  relaxed: {
    // Upright plumb-line neutral stance: Ear -> Shoulder -> Hip -> Ankle aligned,
    // arms resting naturally beside torso with relaxed straight-down forearms (no forward scoop).
    hips: [0.0, 0.02, 0.008],
    spine: [0.0, -0.008, -0.004],
    chest: [-0.006, -0.012, -0.004],
    neck: [0.0, 0.0, 0.0],
    head: [0.006, -0.01, 0.0],
    leftUpperArm: [0.0, 0.01, -0.64],
    leftLowerArm: [0.01, 0.02, -0.01],
    rightUpperArm: [0.0, -0.01, 0.64],
    rightLowerArm: [0.01, -0.02, 0.01],
    leftUpperLeg: [0.0, 0.01, 0.016],
    rightUpperLeg: [0.0, -0.01, -0.016],
  },
  proud: {
    hips: [0.0, -0.06, 0.0],
    spine: [-0.04, 0.0, 0.0],
    chest: [-0.08, 0.05, 0.0],
    neck: [0.03, 0.0, 0.0],
    head: [-0.05, 0.04, 0.0],
    leftUpperArm: [0.10, 0.16, -0.66],
    leftLowerArm: [-0.64, 0.18, -0.22],
    rightUpperArm: [0.10, -0.16, 0.66],
    rightLowerArm: [-0.64, -0.18, 0.22],
    leftUpperLeg: [-0.03, 0.0, 0.04],
    rightUpperLeg: [-0.03, 0.0, -0.04],
  },
  combat_ready: {
    hips: [0.1, -0.22, 0.0],
    spine: [0.12, 0.08, 0.0],
    chest: [0.08, 0.14, 0.0],
    head: [-0.14, 0.1, 0.0],
    leftUpperArm: [-0.55, 0.28, -0.52],
    leftLowerArm: [-1.1, 0.18, -0.12],
    rightUpperArm: [-0.68, -0.22, 0.56],
    rightLowerArm: [-1.18, -0.16, 0.14],
    leftUpperLeg: [-0.26, 0.0, 0.06],
    rightUpperLeg: [0.18, 0.0, -0.06],
  },
  stealth: {
    hips: [0.24, 0.14, 0.0],
    spine: [0.22, -0.05, 0.0],
    chest: [0.18, -0.08, 0.0],
    neck: [-0.16, 0.0, 0.0],
    head: [-0.22, -0.06, 0.0],
    leftUpperArm: [-0.34, 0.16, -0.48],
    leftLowerArm: [-0.78, 0.1, -0.1],
    rightUpperArm: [0.22, -0.16, 0.44],
    rightLowerArm: [-0.64, -0.12, 0.08],
    leftUpperLeg: [-0.34, 0.0, 0.06],
    rightUpperLeg: [-0.16, 0.0, -0.06],
  },
  arcane: {
    hips: [0.0, 0.12, 0.0],
    spine: [-0.04, -0.04, 0.0],
    chest: [-0.08, -0.08, 0.0],
    head: [-0.03, 0.06, 0.02],
    leftUpperArm: [-0.82, 0.24, -0.32],
    leftLowerArm: [-0.88, 0.12, -0.18],
    rightUpperArm: [-0.42, -0.2, 0.42],
    rightLowerArm: [-0.94, -0.12, 0.16],
    leftUpperLeg: [-0.04, 0.0, 0.03],
    rightUpperLeg: [0.05, 0.0, -0.03],
  },
};

const POSED_BONES: readonly SagaTreeHumanoidBoneId[] = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'rightUpperArm',
  'rightLowerArm',
  'leftUpperLeg',
  'rightUpperLeg',
];

interface BoundBone {
  node: THREE.Object3D;
  restQuat: THREE.Quaternion;
  currentOffset: THREE.Quaternion;
}

interface BlinkTarget {
  influences: number[];
  idx: number;
}

function findBoneNode(
  root: THREE.Object3D,
  vrm: VRM | undefined,
  rigAnalysis: AvatarRigAnalysisResult | undefined,
  boneId: SagaTreeHumanoidBoneId,
): THREE.Object3D | null {
  const humanoid = vrm?.humanoid as
    | {
        getNormalizedBoneNode?: (name: string) => THREE.Object3D | null;
        getRawBoneNode?: (name: string) => THREE.Object3D | null;
      }
    | undefined;
  if (humanoid) {
    // Prefer normalized bones so VRMHumanoid.update() propagates poses faithfully every frame.
    const node = humanoid.getNormalizedBoneNode?.(boneId) ?? humanoid.getRawBoneNode?.(boneId);
    if (node) return node;
  }
  const sourceName = rigAnalysis?.rig.bones[boneId];
  if (!sourceName) return null;
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && obj.name === sourceName) found = obj;
  });
  return found;
}

export class AvatarIdlePoseRuntime {
  private readonly bones = new Map<SagaTreeHumanoidBoneId, BoundBone>();
  private readonly blinkTargets: BlinkTarget[] = [];
  private vrm?: VRM;
  private activePose: AvatarIdlePoseId = 'relaxed';
  private prefersReducedMotion = false;
  private elapsed = 0;
  private nextBlinkAt = 2.8;
  private blinkTimer = -1;
  private idleBlinkActive = false;
  private hasVrmSplitBlink = false;
  private hasVrmMergedBlink = false;
  private wasYielded = false;
  private forceEyesClosed = false;
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly identity = new THREE.Quaternion();
  private readonly targetPoseQuat = new THREE.Quaternion();

  bind(
    root: THREE.Object3D,
    vrm: VRM | undefined,
    rigAnalysis: AvatarRigAnalysisResult | undefined,
  ): void {
    this.unbind();
    this.vrm = vrm;
    for (const boneId of POSED_BONES) {
      const node = findBoneNode(root, vrm, rigAnalysis, boneId);
      if (!node) continue;
      this.bones.set(boneId, {
        node,
        restQuat: node.quaternion.clone(),
        currentOffset: new THREE.Quaternion(),
      });
    }
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const dict = obj.morphTargetDictionary;
      const infl = obj.morphTargetInfluences;
      if (!dict || !infl) return;
      for (const name of ['eyeBlinkLeft', 'eyeBlinkRight']) {
        if (Object.prototype.hasOwnProperty.call(dict, name)) {
          const idx = dict[name];
          if (typeof idx === 'number' && idx >= 0 && idx < infl.length) {
            this.blinkTargets.push({ influences: infl, idx });
          }
        }
      }
    });
    const em = vrm?.expressionManager as
      | { getExpression?: (name: string) => unknown }
      | undefined;
    this.hasVrmSplitBlink = Boolean(em?.getExpression?.('blinkLeft') && em?.getExpression?.('blinkRight'));
    this.hasVrmMergedBlink = Boolean(em?.getExpression?.('blink'));
    this.elapsed = 0;
    this.nextBlinkAt = 2.8;
    this.blinkTimer = -1;
    this.idleBlinkActive = false;
    this.wasYielded = false;
  }

  setPose(poseId: AvatarIdlePoseId): void {
    this.activePose = poseId;
  }

  getPose(): AvatarIdlePoseId {
    return this.activePose;
  }

  setPrefersReducedMotion(reduced: boolean): void {
    this.prefersReducedMotion = reduced;
  }

  /** Snap the current idle pose immediately (used in tests and reduced-motion mode). */
  applyImmediate(): void {
    const def = POSE_DEFINITIONS[this.activePose];
    for (const [boneId, entry] of this.bones.entries()) {
      const euler = def[boneId];
      if (euler) {
        this.tmpEuler.set(euler[0], euler[1], euler[2], 'YXZ');
        entry.currentOffset.setFromEuler(this.tmpEuler);
      } else {
        entry.currentOffset.copy(this.identity);
      }
      entry.node.quaternion.copy(entry.restQuat).multiply(entry.currentOffset);
    }
    this.setBlinkWeight(0);
  }

  setForceEyesClosed(closed: boolean): void {
    if (this.forceEyesClosed === closed) return;
    this.forceEyesClosed = closed;
    this.idleBlinkActive = closed;
    this.setBlinkWeight(closed ? 1 : 0);
  }

  update(delta: number, shouldYield: boolean): void {
    if (this.bones.size === 0) return;

    if (shouldYield) {
      if (!this.wasYielded) {
        this.restoreRest(false);
        this.wasYielded = true;
      }
      return;
    }
    this.wasYielded = false;

    const safeDelta = Math.min(0.1, Math.max(0, delta));
    if (!this.prefersReducedMotion) {
      this.elapsed += safeDelta;
    }
    const def = POSE_DEFINITIONS[this.activePose];
    const blend = this.prefersReducedMotion ? 1 : 1 - Math.exp(-7.5 * safeDelta);
    const breathPhase = this.prefersReducedMotion ? 0 : Math.sin(this.elapsed * 1.9);
    const swayPhase = this.prefersReducedMotion ? 0 : Math.sin(this.elapsed * 0.95);

    for (const [boneId, entry] of this.bones.entries()) {
      const base = def[boneId] ?? [0, 0, 0];
      let bx = base[0];
      let by = base[1];
      let bz = base[2];

      if (!this.prefersReducedMotion) {
        if (boneId === 'spine') {
          bx += breathPhase * 0.018;
        } else if (boneId === 'chest') {
          bx -= breathPhase * 0.022;
          by += swayPhase * 0.012;
        } else if (boneId === 'head') {
          bx += breathPhase * 0.009;
          by -= swayPhase * 0.014;
        } else if (boneId === 'leftUpperArm') {
          bz += breathPhase * 0.018;
        } else if (boneId === 'rightUpperArm') {
          bz -= breathPhase * 0.018;
        }
      }

      this.tmpEuler.set(bx, by, bz, 'YXZ');
      this.targetPoseQuat.setFromEuler(this.tmpEuler);
      if (blend >= 1) {
        entry.currentOffset.copy(this.targetPoseQuat);
      } else {
        entry.currentOffset.slerp(this.targetPoseQuat, blend);
      }
      this.tmpQuat.copy(entry.restQuat).multiply(entry.currentOffset);
      entry.node.quaternion.copy(this.tmpQuat);
    }

    if (this.forceEyesClosed) {
      this.setBlinkWeight(1);
      this.idleBlinkActive = true;
      return;
    }

    if (this.prefersReducedMotion) {
      if (this.idleBlinkActive) {
        this.setBlinkWeight(0);
        this.idleBlinkActive = false;
      }
      return;
    }

    // Periodic gentle blink (~160ms close/open every 3.4..5.6s).
    if (this.blinkTimer < 0) {
      if (this.elapsed >= this.nextBlinkAt) {
        this.blinkTimer = 0;
      }
    } else {
      this.blinkTimer += safeDelta;
      const dur = 0.16;
      if (this.blinkTimer >= dur) {
        this.blinkTimer = -1;
        this.nextBlinkAt = this.elapsed + 3.4 + ((Math.sin(this.elapsed * 3.1) + 1) * 1.1);
        if (this.idleBlinkActive) {
          this.setBlinkWeight(0);
          this.idleBlinkActive = false;
        }
      } else {
        const w = Math.sin((this.blinkTimer / dur) * Math.PI);
        this.idleBlinkActive = true;
        this.setBlinkWeight(w);
      }
    }
  }

  private setBlinkWeight(weight: number): void {
    const w = Math.max(0, Math.min(1, weight));
    const em = this.vrm?.expressionManager;
    if (em && this.hasVrmSplitBlink) {
      em.setValue('blinkLeft', w);
      em.setValue('blinkRight', w);
      return;
    }
    if (em && this.hasVrmMergedBlink) {
      em.setValue('blink', w);
      return;
    }
    for (const target of this.blinkTargets) {
      target.influences[target.idx] = w;
    }
  }

  restoreRest(clearBlink = true): void {
    for (const entry of this.bones.values()) {
      entry.node.quaternion.copy(entry.restQuat);
      entry.currentOffset.copy(this.identity);
    }
    if (clearBlink && this.idleBlinkActive) {
      this.setBlinkWeight(0);
      this.idleBlinkActive = false;
    }
  }

  unbind(): void {
    this.restoreRest();
    this.bones.clear();
    this.blinkTargets.length = 0;
    this.vrm = undefined;
    this.wasYielded = false;
    this.forceEyesClosed = false;
  }

  dispose(): void {
    this.unbind();
  }
}
