/**
 * atlas-three-third-person — Runtime controller for Atlas Third-Person walk mode (`Spaziergang`).
 * Mounts `SolavisThirdPersonActor` directly on the single unified world map, drives
 * damped over-the-shoulder chase camera, `WASD`/Arrows + `Shift` sprint, terrain/bridge
 * deck height following, and soft OBB sliding collision.
 * Location: src/infrastructure/world/atlas-three/atlas-three-third-person.ts
 */

import * as THREE from 'three';
import {
  THIRD_PERSON_DEFAULT_DIST,
  THIRD_PERSON_DEFAULT_PITCH,
  THIRD_PERSON_MAX_DIST,
  THIRD_PERSON_MIN_DIST,
  findNearestDryWalkSpawn,
  stepThirdPersonWalk,
  type ThirdPersonBridgeDeck,
  type ThirdPersonWalkInput,
  type ThirdPersonWalkState,
} from '../../../domains/world/atlas';
import type { OrientedBox2D } from '../../../domains/world/city-blueprint';
import {
  SolavisThirdPersonActor,
  type SolavisThirdPersonAvatarId,
} from '../../solavis-engine';

export type AtlasThreeThirdPersonSnapshot = {
  readonly active: boolean;
  readonly avatarId: SolavisThirdPersonAvatarId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad: number;
  readonly speed: number;
  readonly onBridge: boolean;
  readonly vrmLoaded: boolean;
};

export class AtlasThreeThirdPersonController {
  private readonly scene: THREE.Scene;
  private readonly onDirty?: () => void;
  private readonly softwareWebGl: boolean;
  private actor: SolavisThirdPersonActor | null = null;
  private state: ThirdPersonWalkState | null = null;
  private active = false;
  private avatarId: SolavisThirdPersonAvatarId = 'feminine';
  private input: ThirdPersonWalkInput = { forward: 0, right: 0, sprint: false };
  private readonly chaseCamTarget = new THREE.Vector3();
  private readonly chaseCamEye = new THREE.Vector3();
  private disposed = false;

  constructor(scene: THREE.Scene, onDirty?: () => void, softwareWebGl = false) {
    this.scene = scene;
    this.onDirty = onDirty;
    this.softwareWebGl = softwareWebGl;
  }

  hasActiveInput(): boolean {
    return this.input.forward !== 0 || this.input.right !== 0;
  }

  isActive(): boolean {
    return this.active && this.state !== null;
  }

  getAvatarId(): SolavisThirdPersonAvatarId {
    return this.avatarId;
  }

  getState(): ThirdPersonWalkState | null {
    return this.state ? { ...this.state } : null;
  }

  getSnapshot(): AtlasThreeThirdPersonSnapshot {
    return {
      active: this.isActive(),
      avatarId: this.avatarId,
      x: this.state?.x ?? 0,
      y: this.state?.y ?? 0,
      z: this.state?.z ?? 0,
      yawRad: this.state?.yawRad ?? 0,
      speed: this.state?.speed ?? 0,
      onBridge: this.state?.onBridge ?? false,
      vrmLoaded: this.actor?.isVrmLoaded() ?? false,
    };
  }

  enter(args: {
    readonly worldX: number;
    readonly worldZ: number;
    readonly initialYawRad: number;
    readonly avatarId?: SolavisThirdPersonAvatarId;
    readonly sampleGroundY: (x: number, z: number) => number;
    readonly waterLevel: number;
    readonly obstacleObbs: readonly OrientedBox2D[];
    readonly bridgeDecks: readonly ThirdPersonBridgeDeck[];
  }): ThirdPersonWalkState {
    if (this.disposed) {
      throw new Error('Cannot enter Third-Person after dispose');
    }
    const targetAvatar = args.avatarId ?? this.avatarId;
    this.avatarId = targetAvatar;

    const spawn = findNearestDryWalkSpawn({
      worldX: args.worldX,
      worldZ: args.worldZ,
      sampleGroundY: args.sampleGroundY,
      waterLevel: args.waterLevel,
      obstacleObbs: args.obstacleObbs,
      bridgeDecks: args.bridgeDecks,
    });

    this.state = {
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      yawRad: args.initialYawRad + Math.PI,
      speed: 0,
      cameraYawRad: args.initialYawRad,
      cameraPitchRad: THIRD_PERSON_DEFAULT_PITCH,
      cameraDist: THIRD_PERSON_DEFAULT_DIST,
      animPhase: 0,
      moving: false,
      sprinting: false,
      onBridge: spawn.onBridge,
    };
    this.active = true;
    this.input = { forward: 0, right: 0, sprint: false };

    if (!this.actor) {
      const stripActorShadows = (): void => {
        if (!this.softwareWebGl || !this.actor) return;
        this.actor.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.castShadow = false;
        });
      };
      this.actor = new SolavisThirdPersonActor({
        actorHeightScale: 0.42,
        onLoaded: () => {
          stripActorShadows();
          this.onDirty?.();
        },
      });
      stripActorShadows();
      this.scene.add(this.actor.group);
    }
    this.actor.group.visible = true;
    this.actor.applyPoseAndTransform({
      x: this.state.x,
      y: this.state.y,
      z: this.state.z,
      yawRad: this.state.yawRad,
      animPhase: 0,
      moving: false,
      sprinting: false,
      dtSec: 0,
    });
    if (!this.actor.isVrmLoaded() || this.actor.getAvatarId() !== targetAvatar) {
      void this.actor.loadAvatar(targetAvatar);
    }
    return { ...this.state };
  }

  setAvatar(avatarId: SolavisThirdPersonAvatarId): void {
    this.avatarId = avatarId;
    if (this.actor && this.active && this.actor.getAvatarId() !== avatarId) {
      void this.actor.loadAvatar(avatarId);
    }
  }

  setInput(input: ThirdPersonWalkInput): void {
    this.input = input;
  }

  orbitCamera(deltaYawRad: number, deltaPitchRad: number): void {
    if (!this.state) return;
    const nextPitch = Math.max(0.08, Math.min(1.18, this.state.cameraPitchRad + deltaPitchRad));
    this.state = {
      ...this.state,
      cameraYawRad: this.state.cameraYawRad + deltaYawRad,
      cameraPitchRad: nextPitch,
    };
  }

  zoomDistance(delta: number): void {
    if (!this.state) return;
    const nextDist = Math.max(
      THIRD_PERSON_MIN_DIST,
      Math.min(THIRD_PERSON_MAX_DIST, this.state.cameraDist + delta * 0.015),
    );
    this.state = { ...this.state, cameraDist: nextDist };
  }

  step(args: {
    readonly dtSec: number;
    readonly sampleGroundY: (x: number, z: number) => number;
    readonly waterLevel: number;
    readonly obstacleObbs: readonly OrientedBox2D[];
    readonly bridgeDecks: readonly ThirdPersonBridgeDeck[];
  }): ThirdPersonWalkState | null {
    if (!this.active || !this.state || this.disposed) return null;
    this.state = stepThirdPersonWalk({
      state: this.state,
      input: this.input,
      dtSec: args.dtSec,
      sampleGroundY: args.sampleGroundY,
      waterLevel: args.waterLevel,
      obstacleObbs: args.obstacleObbs,
      bridgeDecks: args.bridgeDecks,
    });
    this.actor?.applyPoseAndTransform({
      x: this.state.x,
      y: this.state.y,
      z: this.state.z,
      yawRad: this.state.yawRad,
      animPhase: this.state.animPhase,
      moving: this.state.moving,
      sprinting: this.state.sprinting,
      dtSec: args.dtSec,
    });
    return this.state;
  }

  applyChaseCamera(
    camera: THREE.PerspectiveCamera,
    sampleGroundY: (x: number, z: number) => number,
    obstacleObbs: readonly OrientedBox2D[] = [],
  ): void {
    if (!this.active || !this.state) return;
    const s = this.state;
    const lookY = s.y + 0.62;
    // Slight right-shoulder offset proportional to street scale.
    const shoulderX = Math.cos(s.cameraYawRad) * 0.24;
    const shoulderZ = -Math.sin(s.cameraYawRad) * 0.24;
    this.chaseCamTarget.set(s.x + shoulderX, lookY, s.z + shoulderZ);

    const pointBlockedByObb = (px: number, pz: number): boolean => {
      for (const obb of obstacleObbs) {
        const c = Math.cos(obb.rotRad);
        const sn = Math.sin(obb.rotRad);
        const dx = px - obb.wx;
        const dz = pz - obb.wz;
        const lx = dx * c - dz * sn;
        const lz = dx * sn + dz * c;
        if (Math.abs(lx) <= obb.halfW + 0.42 && Math.abs(lz) <= obb.halfD + 0.42) return true;
      }
      return false;
    };

    let effectiveDist = s.cameraDist;
    if (obstacleObbs.length > 0) {
      const cosP = Math.cos(s.cameraPitchRad);
      const dirX = Math.sin(s.cameraYawRad) * cosP;
      const dirZ = Math.cos(s.cameraYawRad) * cosP;
      const rightX = Math.cos(s.cameraYawRad);
      const rightZ = -Math.sin(s.cameraYawRad);
      for (let d = 0.5; d <= s.cameraDist; d += 0.28) {
        const cx = this.chaseCamTarget.x + dirX * d;
        const cz = this.chaseCamTarget.z + dirZ * d;
        if (
          pointBlockedByObb(cx, cz) ||
          pointBlockedByObb(cx + rightX * 0.3, cz + rightZ * 0.3) ||
          pointBlockedByObb(cx - rightX * 0.3, cz - rightZ * 0.3)
        ) {
          effectiveDist = Math.max(1.2, d - 0.32);
          break;
        }
      }
    }

    const horiz = Math.cos(s.cameraPitchRad) * effectiveDist;
    const vert = Math.sin(s.cameraPitchRad) * effectiveDist;
    const ex = this.chaseCamTarget.x + Math.sin(s.cameraYawRad) * horiz;
    const ez = this.chaseCamTarget.z + Math.cos(s.cameraYawRad) * horiz;
    const groundAtEye = sampleGroundY(ex, ez);
    const minEyeY = (Number.isFinite(groundAtEye) ? groundAtEye : 0) + 0.55;
    this.chaseCamEye.set(ex, Math.max(minEyeY, lookY + vert), ez);

    camera.position.copy(this.chaseCamEye);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.chaseCamTarget);
    camera.updateMatrixWorld(true);
  }

  exit(): { readonly x: number; readonly z: number; readonly y: number; readonly yawRad: number } | null {
    if (!this.active && !this.state) return null;
    const last = this.state
      ? { x: this.state.x, z: this.state.z, y: this.state.y, yawRad: this.state.cameraYawRad }
      : null;
    this.active = false;
    this.input = { forward: 0, right: 0, sprint: false };
    if (this.actor) {
      this.actor.group.visible = false;
    }
    this.state = null;
    return last;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.exit();
    if (this.actor) {
      this.scene.remove(this.actor.group);
      this.actor.dispose();
      this.actor = null;
    }
  }
}
