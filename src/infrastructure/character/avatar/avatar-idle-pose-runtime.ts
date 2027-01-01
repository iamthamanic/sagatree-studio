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
  // VRM 1.0 normalized space (+Y up, +Z forward, +X left): LowerArm +X straightens down; -X raises forward.
  relaxed: {
    hips: [0.0, 0.02, 0.008],
    spine: [0.0, -0.008, -0.004],
    chest: [-0.006, -0.012, -0.004],
    neck: [0.0, 0.0, 0.0],
    head: [0.006, -0.01, 0.0],
    leftUpperArm: [0.06, 0.04, -0.52],
    leftLowerArm: [0.36, 0.08, 0.0],
    leftHand: [0.0, 0.0, 0.0],
    rightUpperArm: [0.06, -0.04, 0.52],
    rightLowerArm: [0.36, -0.08, 0.0],
    rightHand: [0.0, 0.0, 0.0],
    leftUpperLeg: [0.0, 0.01, 0.016],
    leftLowerLeg: [0.02, 0.0, 0.0],
    rightUpperLeg: [0.0, -0.01, -0.016],
    rightLowerLeg: [0.02, 0.0, 0.0],
  },
  proud: {
    hips: [0.0, -0.06, 0.0],
    spine: [-0.04, 0.0, 0.0],
    chest: [-0.08, 0.05, 0.0],
    neck: [0.03, 0.0, 0.0],
    head: [-0.05, 0.04, 0.0],
    leftUpperArm: [0.10, 0.14, -0.46],
    leftLowerArm: [-0.22, -0.08, 0.0],
    leftHand: [0.0, 0.04, 0.0],
    rightUpperArm: [0.10, -0.14, 0.46],
    rightLowerArm: [-0.22, 0.08, 0.0],
    rightHand: [0.0, -0.04, 0.0],
    leftUpperLeg: [-0.03, 0.0, 0.04],
    leftLowerLeg: [0.03, 0.0, 0.0],
    rightUpperLeg: [-0.03, 0.0, -0.04],
    rightLowerLeg: [0.03, 0.0, 0.0],
  },
  combat_ready: {
    hips: [0.08, -0.22, 0.0],
    spine: [0.10, 0.08, 0.0],
    chest: [0.06, 0.14, 0.0],
    neck: [-0.06, -0.08, 0.0],
    head: [-0.08, 0.08, 0.0],
    leftUpperArm: [-0.24, 0.06, -0.40],
    leftLowerArm: [-0.72, -0.14, 0.0],
    leftHand: [0.0, 0.06, 0.0],
    rightUpperArm: [-0.18, -0.08, 0.42],
    rightLowerArm: [-0.78, 0.14, 0.0],
    rightHand: [0.0, -0.06, 0.0],
    leftUpperLeg: [-0.28, 0.0, 0.06],
    leftLowerLeg: [0.34, 0.0, 0.0],
    rightUpperLeg: [0.16, 0.0, -0.06],
    rightLowerLeg: [0.18, 0.0, 0.0],
  },
  stealth: {
    hips: [0.22, 0.14, 0.0],
    spine: [0.20, -0.05, 0.0],
    chest: [0.16, -0.08, 0.0],
    neck: [-0.14, 0.0, 0.0],
    head: [-0.20, -0.06, 0.0],
    leftUpperArm: [0.12, 0.12, -0.44],
    leftLowerArm: [-0.46, -0.06, 0.0],
    leftHand: [0.0, 0.04, 0.0],
    rightUpperArm: [0.16, -0.12, 0.42],
    rightLowerArm: [-0.52, 0.06, 0.0],
    rightHand: [0.0, -0.04, 0.0],
    leftUpperLeg: [-0.42, 0.0, 0.06],
    leftLowerLeg: [0.52, 0.0, 0.0],
    rightUpperLeg: [-0.18, 0.0, -0.06],
    rightLowerLeg: [0.32, 0.0, 0.0],
  },
  arcane: {
    hips: [0.0, 0.12, 0.0],
    spine: [-0.04, -0.04, 0.0],
    chest: [-0.08, -0.08, 0.0],
    neck: [0.02, 0.0, 0.0],
    head: [-0.03, 0.06, 0.02],
    leftUpperArm: [-0.42, 0.12, -0.32],
    leftLowerArm: [-0.54, -0.10, 0.0],
    leftHand: [-0.12, 0.04, 0.0],
    rightUpperArm: [-0.20, -0.12, 0.36],
    rightLowerArm: [-0.62, 0.12, 0.0],
    rightHand: [-0.10, -0.04, 0.0],
    leftUpperLeg: [-0.04, 0.0, 0.03],
    leftLowerLeg: [0.04, 0.0, 0.0],
    rightUpperLeg: [0.05, 0.0, -0.03],
    rightLowerLeg: [0.04, 0.0, 0.0],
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
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'rightUpperLeg',
  'rightLowerLeg',
];

const FINGER_NAMES = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'] as const;
const THUMB_SEGMENTS = ['Metacarpal', 'Proximal', 'Distal'] as const;
const OTHER_SEGMENTS = ['Proximal', 'Intermediate', 'Distal'] as const;
type FingerName = (typeof FINGER_NAMES)[number];
type ThumbSeg = (typeof THUMB_SEGMENTS)[number];
type OtherSeg = (typeof OTHER_SEGMENTS)[number];
type NonThumbFinger = Exclude<FingerName, 'Thumb'>;
type FingerSeg = ThumbSeg | OtherSeg;
export type AnatomicalGripJointKey = `Thumb${ThumbSeg}` | `${NonThumbFinger}${OtherSeg}`;
type JointTuple = readonly [number, number, number];

/**
 * Calibrated 15-bone anatomical weapon grip `(flex, abduct, twist)` in radians,
 * solved against `right-hand-dagger-grip-meshy75.glb` (68.12° diagonal palm axis,
 * staggered Index→Little curl, ThumbMetacarpal CMC saddle opposition over IndexIntermediate).
 */
export const ANATOMICAL_GRIP_JOINTS: Readonly<Record<AnatomicalGripJointKey, JointTuple>> = {
  ThumbMetacarpal: [-0.55, 0.75, -0.5],
  ThumbProximal: [0.82, 0.0, 0.0],
  ThumbDistal: [0.76, 0.0, 0.0],
  IndexProximal: [1.02, -0.06, 0.0],
  IndexIntermediate: [1.16, 0.0, 0.0],
  IndexDistal: [0.68, 0.0, 0.0],
  MiddleProximal: [1.12, -0.02, 0.0],
  MiddleIntermediate: [1.22, 0.0, 0.0],
  MiddleDistal: [0.72, 0.0, 0.0],
  RingProximal: [1.2, 0.03, 0.0],
  RingIntermediate: [1.26, 0.0, 0.0],
  RingDistal: [0.76, 0.0, 0.0],
  LittleProximal: [1.28, 0.06, 0.0],
  LittleIntermediate: [1.32, 0.0, 0.0],
  LittleDistal: [0.8, 0.0, 0.0],
};

interface FingerBoneEntry {
  node: THREE.Object3D;
  restQuat: THREE.Quaternion;
  localFlexAxis: THREE.Vector3;
  localAbductAxis: THREE.Vector3;
  localTwistAxis: THREE.Vector3;
  side: 'left' | 'right';
  finger: FingerName;
  seg: FingerSeg;
  jointKey: AnatomicalGripJointKey;
}

function getSegmentsForFinger(finger: FingerName): readonly FingerSeg[] {
  return finger === 'Thumb' ? THUMB_SEGMENTS : OTHER_SEGMENTS;
}

function getBoneWorldPos(node: THREE.Object3D | null | undefined, out: THREE.Vector3): boolean {
  if (!node) return false;
  node.getWorldPosition(out);
  return true;
}

export interface HeldWeaponGripInput {
  readonly mainHand: { readonly held: boolean; readonly gripRadiusM?: number };
  readonly offHand: { readonly held: boolean; readonly gripRadiusM?: number };
}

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
  preferRaw = false,
): THREE.Object3D | null {
  const humanoid = vrm?.humanoid as
    | {
        getNormalizedBoneNode?: (name: string) => THREE.Object3D | null;
        getRawBoneNode?: (name: string) => THREE.Object3D | null;
      }
    | undefined;
  if (humanoid) {
    // Prefer normalized bones for posing; raw bones when computing raw finger palm frames.
    const node = preferRaw
      ? humanoid.getRawBoneNode?.(boneId)
      : humanoid.getNormalizedBoneNode?.(boneId) ?? humanoid.getRawBoneNode?.(boneId);
    if (node) return node;
  }
  const sourceName = rigAnalysis?.rig.bones[boneId];
  const candidateNames = sourceName ? [sourceName, boneId] : [boneId];
  let found: THREE.Object3D | null = null;
  let fallback: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found || !candidateNames.includes(obj.name)) return;
    if (preferRaw && obj.name.startsWith('Normalized_')) return;
    if (obj instanceof THREE.Bone) found = obj;
    else if (!fallback) fallback = obj;
  });
  return found ?? fallback;
}

export class AvatarIdlePoseRuntime {
  private readonly bones = new Map<SagaTreeHumanoidBoneId, BoundBone>();
  private readonly fingerBones: FingerBoneEntry[] = [];
  private readonly blinkTargets: BlinkTarget[] = [];
  private heldWeapons: HeldWeaponGripInput = {
    mainHand: { held: false },
    offHand: { held: false },
  };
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
  private readonly tmpQuatAbd = new THREE.Quaternion();
  private readonly tmpQuatTw = new THREE.Quaternion();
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
    root.updateWorldMatrix(true, true);
    this.fingerBones.length = 0;
    const pHand = new THREE.Vector3();
    const pIndex = new THREE.Vector3();
    const pMid = new THREE.Vector3();
    const pLittle = new THREE.Vector3();
    const handFwd = new THREE.Vector3();
    const radToUln = new THREE.Vector3();
    const radOrtho = new THREE.Vector3();
    const palmInward = new THREE.Vector3();
    const pCur = new THREE.Vector3();
    const pPrev = new THREE.Vector3();
    const pNext = new THREE.Vector3();
    const boneDir = new THREE.Vector3();
    const flexWorld = new THREE.Vector3();
    const abductWorld = new THREE.Vector3();
    const abductCross = new THREE.Vector3();
    const boneWorldQuat = new THREE.Quaternion();
    const poseWorldQuat = new THREE.Quaternion();

    for (const side of ['left', 'right'] as const) {
      // Finger bones in Master VRMs are raw bones (outside the 21 normalized humanBones), so always
      // compute the palm frame from the RAW hand bone — never mix normalized T-pose with raw A-pose.
      const handNode = findBoneNode(root, vrm, rigAnalysis, `${side}Hand` as SagaTreeHumanoidBoneId, true);
      const idxNode = findBoneNode(root, vrm, rigAnalysis, `${side}IndexProximal` as SagaTreeHumanoidBoneId, true);
      const midNode = findBoneNode(root, vrm, rigAnalysis, `${side}MiddleProximal` as SagaTreeHumanoidBoneId, true);
      const litNode = findBoneNode(root, vrm, rigAnalysis, `${side}LittleProximal` as SagaTreeHumanoidBoneId, true);

      const inwardSign = side === 'right' ? 1 : -1;
      const hasFrame =
        getBoneWorldPos(handNode, pHand) &&
        getBoneWorldPos(idxNode, pIndex) &&
        getBoneWorldPos(midNode, pMid) &&
        getBoneWorldPos(litNode, pLittle);

      if (hasFrame) {
        handFwd.subVectors(pMid, pHand);
        if (handFwd.lengthSq() > 1e-8) handFwd.normalize();
        else handFwd.set(0, -1, 0);
        radToUln.subVectors(pLittle, pIndex);
        if (radToUln.lengthSq() > 1e-8) radToUln.normalize();
        else radToUln.set(0, 0, -1);
        radOrtho.copy(radToUln).addScaledVector(handFwd, -radToUln.dot(handFwd));
        if (radOrtho.lengthSq() > 1e-8) radOrtho.normalize();
        else radOrtho.copy(radToUln);
        // Right-hand rule per side gives the anatomical palmar normal independent of world pose.
        if (side === 'right') palmInward.crossVectors(handFwd, radOrtho);
        else palmInward.crossVectors(radOrtho, handFwd);
        if (palmInward.lengthSq() > 1e-8) palmInward.normalize();
        else palmInward.set(inwardSign, 0, 0);
      } else {
        handFwd.set(0, -1, 0);
        radOrtho.set(0, 0, -1);
        palmInward.set(inwardSign, 0, 0);
      }

      for (const finger of FINGER_NAMES) {
        const segs = getSegmentsForFinger(finger);
        const segNodes: Array<THREE.Object3D | null> = segs.map((seg) =>
          findBoneNode(root, vrm, rigAnalysis, `${side}${finger}${seg}` as SagaTreeHumanoidBoneId, true),
        );
        for (let si = 0; si < segs.length; si += 1) {
          const seg = segs[si];
          const node = segNodes[si];
          if (!seg || !node) continue;

          node.getWorldPosition(pCur);
          node.getWorldQuaternion(boneWorldQuat);

          const nextNode = si + 1 < segNodes.length ? segNodes[si + 1] : null;
          const prevNode = si > 0 ? segNodes[si - 1] : null;
          if (nextNode) {
            nextNode.getWorldPosition(pNext);
            boneDir.subVectors(pNext, pCur);
          } else if (prevNode) {
            prevNode.getWorldPosition(pPrev);
            boneDir.subVectors(pCur, pPrev);
          } else {
            boneDir.copy(handFwd);
          }
          if (boneDir.lengthSq() > 1e-8) boneDir.normalize();
          else boneDir.copy(handFwd);

          // Orthonormal anatomical triad (flex into palm, abduct radial->ulnar, twist along bone).
          flexWorld.crossVectors(boneDir, palmInward);
          if (flexWorld.lengthSq() > 1e-8) {
            flexWorld.normalize();
          } else {
            flexWorld.copy(radOrtho).multiplyScalar(-inwardSign);
            if (flexWorld.lengthSq() > 1e-8) flexWorld.normalize();
            else flexWorld.set(0, 1, 0);
          }
          abductWorld.copy(palmInward).addScaledVector(boneDir, -palmInward.dot(boneDir));
          if (abductWorld.lengthSq() > 1e-8) {
            abductWorld.normalize();
          } else {
            abductWorld.crossVectors(boneDir, flexWorld);
            if (abductWorld.lengthSq() > 1e-8) abductWorld.normalize();
            else abductWorld.copy(palmInward);
          }
          abductCross.crossVectors(abductWorld, boneDir);
          if (abductCross.dot(radOrtho) < 0) abductWorld.negate();

          // Pose normalized finger bone when mapped so vrm.update(delta) preserves the grip
          // on fully mapped VRMs (e.g. VRoid); fall back to raw bone on unmapped Master VRMs.
          const boneId = `${side}${finger}${seg}` as SagaTreeHumanoidBoneId;
          const poseNode = findBoneNode(root, vrm, rigAnalysis, boneId, false) ?? node;
          let invQuat: THREE.Quaternion;
          if (poseNode !== node) {
            poseNode.updateWorldMatrix(true, false);
            poseNode.getWorldQuaternion(poseWorldQuat);
            invQuat = poseWorldQuat.invert();
          } else {
            invQuat = boneWorldQuat.clone().invert();
          }

          const jointKey = `${finger}${seg}` as AnatomicalGripJointKey;
          this.fingerBones.push({
            node: poseNode,
            restQuat: poseNode.quaternion.clone(),
            localFlexAxis: flexWorld.clone().applyQuaternion(invQuat).normalize(),
            localAbductAxis: abductWorld.clone().applyQuaternion(invQuat).normalize(),
            localTwistAxis: boneDir.clone().applyQuaternion(invQuat).normalize(),
            side,
            finger,
            seg,
            jointKey,
          });
        }
      }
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

  setHeldWeapons(state: HeldWeaponGripInput): void {
    this.heldWeapons = state;
    this.applyFingerGrips();
  }

  getBoundFingerBoneCount(): number {
    return this.fingerBones.length;
  }

  private applyFingerGrips(): void {
    for (const fb of this.fingerBones) {
      const hand = fb.side === 'right' ? this.heldWeapons.mainHand : this.heldWeapons.offHand;
      if (!hand.held) {
        fb.node.quaternion.copy(fb.restQuat);
        continue;
      }
      // Calibrate flexion inversely to handle radius; ease thumb CMC abduction identically.
      const radiusM = Math.max(0.011, Math.min(0.026, hand.gripRadiusM ?? 0.016));
      const tightness = Math.max(0.8, Math.min(1.04, 1.0 - (radiusM - 0.016) * 12));
      const [flex, abduct, twist] = ANATOMICAL_GRIP_JOINTS[fb.jointKey];
      const abdScale = fb.finger === 'Thumb' ? tightness : 1.0;
      const twSigned = fb.side === 'left' ? -twist : twist;
      // Local order matches solver & verifier: q_abd * q_tw * q_flex.
      this.tmpQuat.setFromAxisAngle(fb.localFlexAxis, flex * tightness);
      this.tmpQuatTw.setFromAxisAngle(fb.localTwistAxis, twSigned);
      this.tmpQuatAbd.setFromAxisAngle(fb.localAbductAxis, abduct * abdScale);
      fb.node.quaternion
        .copy(fb.restQuat)
        .multiply(this.tmpQuatAbd)
        .multiply(this.tmpQuatTw)
        .multiply(this.tmpQuat);
    }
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
    this.applyFingerGrips();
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
    this.applyFingerGrips();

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
    for (const fb of this.fingerBones) {
      fb.node.quaternion.copy(fb.restQuat);
    }
    if (clearBlink && this.idleBlinkActive) {
      this.setBlinkWeight(0);
      this.idleBlinkActive = false;
    }
  }

  unbind(): void {
    this.restoreRest();
    this.bones.clear();
    this.fingerBones.length = 0;
    this.heldWeapons = { mainHand: { held: false }, offHand: { held: false } };
    this.blinkTargets.length = 0;
    this.vrm = undefined;
    this.wasYielded = false;
    this.forceEyesClosed = false;
  }

  dispose(): void {
    this.unbind();
  }
}
