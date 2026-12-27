/**
 * actors — Unified actor rig controller for PCs, NPCs & creatures (`#1465`).
 * Location: src/infrastructure/solavis-engine/actors.ts
 *
 * Provides:
 * - Social Gaze targeting (`leftEye`/`rightEye` LookAt + damped head yaw/pitch)
 * - Audio-driven Lip-Sync fallback (`jawOpen`, strictly yields when LiveAct webcam is active)
 * - Secondary motion quality/reduced-motion gate (`lite` & `prefersReducedMotion` -> disabled)
 * - Lightweight analytic 2-bone IK solver (hand-to-weapon/item & foot-to-ground contact)
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 * Never mutates VRM-1.0 bone topology (55 bones / 21 humanoid), shape keys, 52 ARKit,
 * or `gazeMode: "bones"`.
 */
import type { SolavisQualityTier } from './quality';

export type SolavisActorKind = 'pc' | 'npc' | 'creature';

export interface SolavisVec3 {
  x: number;
  y: number;
  z: number;
}

export interface SolavisEulerAngles {
  yawRad: number;
  pitchRad: number;
}

export interface SolavisGazeTarget {
  readonly targetWorldPos: SolavisVec3;
  readonly speakerId?: string | null;
}

export interface SolavisGazeOutput {
  readonly head: SolavisEulerAngles;
  readonly leftEye: SolavisEulerAngles;
  readonly rightEye: SolavisEulerAngles;
  readonly active: boolean;
}

export interface SolavisTwoBoneIkInput {
  readonly root: SolavisVec3;
  readonly target: SolavisVec3;
  readonly pole: SolavisVec3;
  readonly upperLength: number;
  readonly lowerLength: number;
}

export interface SolavisTwoBoneIkOutput {
  readonly root: SolavisVec3;
  readonly joint: SolavisVec3;
  readonly effector: SolavisVec3;
  readonly reached: boolean;
  readonly distance: number;
}

export interface SolavisActorTickInput {
  readonly dtSec: number;
  readonly selfWorldPos: SolavisVec3;
  readonly forwardYawRad?: number;
  readonly gazeTarget?: SolavisGazeTarget | null;
  readonly audioLevel?: number;
  readonly liveActWebcamActive?: boolean;
  readonly quality: SolavisQualityTier;
  readonly prefersReducedMotion: boolean;
}

export interface SolavisActorFrame {
  readonly actorId: string;
  readonly kind: SolavisActorKind;
  readonly gaze: SolavisGazeOutput;
  readonly jawOpen: number;
  readonly lipSyncSource: 'webcam' | 'audio' | 'none';
  readonly secondaryMotionEnabled: boolean;
}

export interface SolavisVrmLike {
  readonly humanoid?: {
    getNormalizedBoneNode?: (name: string) => {
      rotation: { x: number; y: number; z: number };
    } | null;
  } | null;
  readonly expressionManager?: {
    setValue?: (name: string, value: number) => void;
  } | null;
}

const HEAD_MAX_YAW_RAD = 0.55;
const HEAD_MAX_PITCH_RAD = 0.35;
const EYE_MAX_YAW_RAD = 0.28;
const EYE_MAX_PITCH_RAD = 0.2;
const HEAD_SHARE = 0.65;
const EYE_SHARE = 0.35;
const GAZE_DAMP_LAMBDA = 6.5;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function wrapAngleRad(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampFactor(dtSec: number, lambda: number): number {
  const safeDt = clamp(dtSec, 0, 0.25);
  return 1 - Math.exp(-lambda * safeDt);
}

/**
 * Secondary cloth/hair spring motion gate (`#1429` #17).
 * Strictly disabled on `lite` quality or when `prefers-reduced-motion: reduce` is active.
 */
export function resolveSolavisSecondaryMotionEnabled(
  quality: SolavisQualityTier,
  prefersReducedMotion: boolean,
): boolean {
  return quality !== 'lite' && !prefersReducedMotion;
}

/**
 * Subtle Social Gaze targeting for LiveKit active speakers or focus objects.
 * Splits horizontal/vertical look across damped head + eyes (`leftEye`/`rightEye`).
 * Zeroes smoothly (or immediately when `prefersReducedMotion: true`) when no target
 * exists or when the actor itself is the speaker.
 */
export class SolavisSocialGazeController {
  private readonly actorId: string;
  private headYaw = 0;
  private headPitch = 0;
  private eyeYaw = 0;
  private eyePitch = 0;
  private active = false;

  constructor(actorId: string) {
    this.actorId = actorId;
  }

  update(input: {
    readonly dtSec: number;
    readonly selfWorldPos: SolavisVec3;
    readonly forwardYawRad?: number;
    readonly target?: SolavisGazeTarget | null;
    readonly prefersReducedMotion: boolean;
  }): SolavisGazeOutput {
    if (input.prefersReducedMotion) {
      this.reset();
      return this.snapshot();
    }

    const target = input.target;
    const isSelf =
      target?.speakerId !== undefined &&
      target.speakerId !== null &&
      target.speakerId === this.actorId;

    let desiredHeadYaw = 0;
    let desiredHeadPitch = 0;
    let desiredEyeYaw = 0;
    let desiredEyePitch = 0;
    let hasTarget = false;

    if (target && !isSelf) {
      const dx = target.targetWorldPos.x - input.selfWorldPos.x;
      const dy = target.targetWorldPos.y - input.selfWorldPos.y;
      const dz = target.targetWorldPos.z - input.selfWorldPos.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > 0.05 || Math.abs(dy) > 0.05) {
        const worldYaw = Math.atan2(dx, dz);
        const relYaw = wrapAngleRad(worldYaw - (input.forwardYawRad ?? 0));
        const pitch = Math.atan2(-dy, Math.max(0.05, horizDist));
        desiredHeadYaw = clamp(relYaw * HEAD_SHARE, -HEAD_MAX_YAW_RAD, HEAD_MAX_YAW_RAD);
        desiredHeadPitch = clamp(pitch * HEAD_SHARE, -HEAD_MAX_PITCH_RAD, HEAD_MAX_PITCH_RAD);
        desiredEyeYaw = clamp(relYaw * EYE_SHARE, -EYE_MAX_YAW_RAD, EYE_MAX_YAW_RAD);
        desiredEyePitch = clamp(pitch * EYE_SHARE, -EYE_MAX_PITCH_RAD, EYE_MAX_PITCH_RAD);
        hasTarget = true;
      }
    }

    const k = dampFactor(input.dtSec, GAZE_DAMP_LAMBDA);
    this.headYaw += (desiredHeadYaw - this.headYaw) * k;
    this.headPitch += (desiredHeadPitch - this.headPitch) * k;
    this.eyeYaw += (desiredEyeYaw - this.eyeYaw) * k;
    this.eyePitch += (desiredEyePitch - this.eyePitch) * k;
    this.active = hasTarget;
    return this.snapshot();
  }

  snapshot(): SolavisGazeOutput {
    return {
      head: { yawRad: this.headYaw, pitchRad: this.headPitch },
      leftEye: { yawRad: this.eyeYaw, pitchRad: this.eyePitch },
      rightEye: { yawRad: this.eyeYaw, pitchRad: this.eyePitch },
      active: this.active,
    };
  }

  reset(): void {
    this.headYaw = 0;
    this.headPitch = 0;
    this.eyeYaw = 0;
    this.eyePitch = 0;
    this.active = false;
  }
}

/**
 * Audio-driven `jawOpen` fallback driven by loose LiveKit audio levels (`0..1`).
 * Uses a noise gate + asymmetric attack/release smoothing to avoid chatter.
 * Strictly yields (`0`, no expression write) whenever `liveActWebcamActive === true`.
 */
export class SolavisAudioLipSyncController {
  private readonly noiseGate: number;
  private readonly attackLambda: number;
  private readonly releaseLambda: number;
  private readonly maxJawOpen: number;
  private jawOpen = 0;

  constructor(options?: {
    readonly noiseGate?: number;
    readonly attackLambda?: number;
    readonly releaseLambda?: number;
    readonly maxJawOpen?: number;
  }) {
    this.noiseGate = clamp(options?.noiseGate ?? 0.06, 0, 0.5);
    this.attackLambda = clamp(options?.attackLambda ?? 20, 1, 60);
    this.releaseLambda = clamp(options?.releaseLambda ?? 11, 1, 60);
    this.maxJawOpen = clamp(options?.maxJawOpen ?? 0.72, 0.1, 1);
  }

  update(input: {
    readonly dtSec: number;
    readonly audioLevel: number;
    readonly liveActWebcamActive: boolean;
    readonly prefersReducedMotion: boolean;
  }): { readonly jawOpen: number; readonly source: 'webcam' | 'audio' | 'none' } {
    if (input.liveActWebcamActive) {
      this.jawOpen = 0;
      return { jawOpen: 0, source: 'webcam' };
    }
    if (input.prefersReducedMotion) {
      this.jawOpen = 0;
      return { jawOpen: 0, source: 'none' };
    }
    const clampedLevel = clamp(input.audioLevel, 0, 1);
    const normalized =
      clampedLevel <= this.noiseGate
        ? 0
        : (clampedLevel - this.noiseGate) / Math.max(0.01, 1 - this.noiseGate);
    const target = clamp(normalized * this.maxJawOpen, 0, this.maxJawOpen);
    const lambda = target > this.jawOpen ? this.attackLambda : this.releaseLambda;
    this.jawOpen += (target - this.jawOpen) * dampFactor(input.dtSec, lambda);
    if (this.jawOpen < 0.002 && target === 0) this.jawOpen = 0;
    return { jawOpen: this.jawOpen, source: this.jawOpen > 0 ? 'audio' : 'none' };
  }

  reset(): void {
    this.jawOpen = 0;
  }
}

/**
 * Lightweight analytic 2-bone IK solver (`#1429` #22).
 * Handles hand-to-weapon/prop targets and foot-to-ground contact without a physics engine.
 */
export function solveSolavisTwoBoneIk(
  input: SolavisTwoBoneIkInput,
  out?: {
    joint: SolavisVec3;
    effector: SolavisVec3;
  },
): SolavisTwoBoneIkOutput {
  const L1 = Math.max(0.001, input.upperLength);
  const L2 = Math.max(0.001, input.lowerLength);
  const maxReach = L1 + L2 - 1e-4;
  const minReach = Math.abs(L1 - L2) + 1e-4;

  const toTargetX = input.target.x - input.root.x;
  const toTargetY = input.target.y - input.root.y;
  const toTargetZ = input.target.z - input.root.z;
  const rawDist = Math.hypot(toTargetX, toTargetY, toTargetZ);
  const safeRawDist = rawDist > 1e-6 ? rawDist : 1e-6;
  const dist = clamp(rawDist, minReach, maxReach);

  const dirX = rawDist > 1e-6 ? toTargetX / safeRawDist : 0;
  const dirY = rawDist > 1e-6 ? toTargetY / safeRawDist : -1;
  const dirZ = rawDist > 1e-6 ? toTargetZ / safeRawDist : 0;

  // Law of cosines for shoulder/hip angle toward joint.
  const cosAngle = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Project pole vector perpendicular to root→target direction.
  const pX = input.pole.x - input.root.x;
  const pY = input.pole.y - input.root.y;
  const pZ = input.pole.z - input.root.z;
  const poleDot = pX * dirX + pY * dirY + pZ * dirZ;
  let perpX = pX - dirX * poleDot;
  let perpY = pY - dirY * poleDot;
  let perpZ = pZ - dirZ * poleDot;
  let perpLen = Math.hypot(perpX, perpY, perpZ);

  if (perpLen < 1e-5) {
    // Fallback orthogonal basis when pole aligns with limb axis.
    const refX = Math.abs(dirY) < 0.9 ? 0 : 1;
    const refY = Math.abs(dirY) < 0.9 ? 1 : 0;
    const refZ = 0;
    perpX = dirY * refZ - dirZ * refY;
    perpY = dirZ * refX - dirX * refZ;
    perpZ = dirX * refY - dirY * refX;
    perpLen = Math.hypot(perpX, perpY, perpZ) || 1;
  }
  perpX /= perpLen;
  perpY /= perpLen;
  perpZ /= perpLen;

  const jointX = input.root.x + dirX * (L1 * cosAngle) + perpX * (L1 * sinAngle);
  const jointY = input.root.y + dirY * (L1 * cosAngle) + perpY * (L1 * sinAngle);
  const jointZ = input.root.z + dirZ * (L1 * cosAngle) + perpZ * (L1 * sinAngle);

  const effX = input.root.x + dirX * dist;
  const effY = input.root.y + dirY * dist;
  const effZ = input.root.z + dirZ * dist;

  const joint = out ? out.joint : { x: 0, y: 0, z: 0 };
  const effector = out ? out.effector : { x: 0, y: 0, z: 0 };
  joint.x = jointX;
  joint.y = jointY;
  joint.z = jointZ;
  effector.x = effX;
  effector.y = effY;
  effector.z = effZ;

  return {
    root: { x: input.root.x, y: input.root.y, z: input.root.z },
    joint,
    effector,
    reached: rawDist >= minReach && rawDist <= maxReach,
    distance: dist,
  };
}

/**
 * Unified actor controller shared across PCs, NPCs & creatures.
 * Never overrides active LiveAct webcam tracking or `gazeMode: "bones"` contracts.
 */
export class SolavisActorRigController {
  readonly actorId: string;
  readonly kind: SolavisActorKind;
  readonly gaze: SolavisSocialGazeController;
  readonly lipSync: SolavisAudioLipSyncController;

  constructor(actorId: string, kind: SolavisActorKind = 'pc') {
    this.actorId = actorId;
    this.kind = kind;
    this.gaze = new SolavisSocialGazeController(actorId);
    this.lipSync = new SolavisAudioLipSyncController();
  }

  step(input: SolavisActorTickInput): SolavisActorFrame {
    const gaze = this.gaze.update({
      dtSec: input.dtSec,
      selfWorldPos: input.selfWorldPos,
      forwardYawRad: input.forwardYawRad,
      target: input.liveActWebcamActive ? null : input.gazeTarget,
      prefersReducedMotion: input.prefersReducedMotion,
    });
    const lip = this.lipSync.update({
      dtSec: input.dtSec,
      audioLevel: input.audioLevel ?? 0,
      liveActWebcamActive: Boolean(input.liveActWebcamActive),
      prefersReducedMotion: input.prefersReducedMotion,
    });
    return {
      actorId: this.actorId,
      kind: this.kind,
      gaze,
      jawOpen: lip.jawOpen,
      lipSyncSource: lip.source,
      secondaryMotionEnabled: resolveSolavisSecondaryMotionEnabled(
        input.quality,
        input.prefersReducedMotion,
      ),
    };
  }

  /**
   * Optional additive application to a VRM-compatible rig.
   * Skips all writes while LiveAct webcam tracking owns the face/head.
   */
  applyToVrm(vrm: SolavisVrmLike | null | undefined, frame: SolavisActorFrame): void {
    if (!vrm || frame.lipSyncSource === 'webcam') return;
    const humanoid = vrm.humanoid;
    if (humanoid?.getNormalizedBoneNode) {
      const leftEye = humanoid.getNormalizedBoneNode('leftEye');
      const rightEye = humanoid.getNormalizedBoneNode('rightEye');
      if (leftEye) {
        leftEye.rotation.y = frame.gaze.leftEye.yawRad;
        leftEye.rotation.x = frame.gaze.leftEye.pitchRad;
      }
      if (rightEye) {
        rightEye.rotation.y = frame.gaze.rightEye.yawRad;
        rightEye.rotation.x = frame.gaze.rightEye.pitchRad;
      }
      if (frame.gaze.active) {
        const head = humanoid.getNormalizedBoneNode('head');
        if (head) {
          head.rotation.y = frame.gaze.head.yawRad;
          head.rotation.x = frame.gaze.head.pitchRad;
        }
      }
    }
    if (frame.lipSyncSource === 'audio' && vrm.expressionManager?.setValue) {
      vrm.expressionManager.setValue('aa', frame.jawOpen);
    }
  }

  reset(): void {
    this.gaze.reset();
    this.lipSync.reset();
  }
}
