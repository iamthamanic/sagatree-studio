/**
 * character-studio-solavis-actors — Sibling bridge binding Solavis Engine Actors,
 * Character-LOD, Secondary Motion & pooled causality VFX (`#1465`) into CharacterStudioRuntime.
 * Location: src/infrastructure/character/avatar/character-studio-solavis-actors.ts
 *
 * Keeps `character-studio-runtime.ts` within its LOC ratchet cap while routing
 * secondary motion, Social Gaze, Audio Lip-Sync fallback, 3-tier LOD, and VFX
 * through the public `src/infrastructure/solavis-engine` barrel.
 */
import type * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import {
  SolavisActorRigController,
  SolavisCharacterLodManager,
  SolavisVfxPool,
  resolveSolavisSecondaryMotionEnabled,
  type SolavisActorKind,
  type SolavisCharacterLodTier,
  type SolavisCoreOutcomeEvent,
  type SolavisGazeTarget,
  type SolavisQualityTier,
  type SolavisVfxPoolSnapshot,
} from '../../solavis-engine';
import { AvatarSecondaryMotionRuntime } from './avatar-secondary-motion-runtime';

export interface CharacterStudioSolavisActorsSnapshot {
  readonly quality: SolavisQualityTier;
  readonly lodTier: SolavisCharacterLodTier;
  readonly secondaryMotionEnabled: boolean;
  readonly jawOpen: number;
  readonly lipSyncSource: 'webcam' | 'audio' | 'none';
  readonly gazeActive: boolean;
  readonly vfx: SolavisVfxPoolSnapshot;
}

export class CharacterStudioSolavisActorsBridge {
  private readonly secondaryMotion = new AvatarSecondaryMotionRuntime();
  private readonly actorRig: SolavisActorRigController;
  private readonly lodManager = new SolavisCharacterLodManager();
  private readonly vfxPool = new SolavisVfxPool({ quality: 'high', prefersReducedMotion: false });
  private readonly boundRoots = new Set<THREE.Object3D>();
  private lastQuality: SolavisQualityTier = 'high';
  private lastLodTier: SolavisCharacterLodTier = 'LOD0';
  private lastAppliedLodTier: SolavisCharacterLodTier | null = null;
  private lastDistanceM = 2;
  private lastGazeTarget: SolavisGazeTarget | null = null;
  private lastAudioLevel = 0;
  private lastSecondaryEnabled = true;
  private lastJawOpen = 0;
  private lastLipSyncSource: 'webcam' | 'audio' | 'none' = 'none';
  private lastGazeActive = false;
  private disposed = false;

  constructor(actorId = 'studio-avatar', kind: SolavisActorKind = 'pc') {
    this.actorRig = new SolavisActorRigController(actorId, kind);
  }

  attachVfxToScene(scene: THREE.Scene): void {
    if (this.disposed) return;
    this.vfxPool.attachToScene(scene);
  }

  registerSlot(root: THREE.Object3D, assetUrlOrName: string): void {
    if (this.disposed) return;
    this.boundRoots.add(root);
    this.secondaryMotion.registerSlot(root, assetUrlOrName);
    if (this.lastLodTier !== 'LOD0') {
      this.lodManager.applyLodToObject3D(root, this.lastLodTier);
    }
  }

  unregisterSlot(root: THREE.Object3D): void {
    if (this.disposed) return;
    this.secondaryMotion.unregisterSlot(root);
    this.lodManager.restoreObject3D(root);
    this.boundRoots.delete(root);
  }

  setSocialGazeTarget(target: SolavisGazeTarget | null): void {
    this.lastGazeTarget = target;
  }

  setAudioLipSyncLevel(level: number): void {
    this.lastAudioLevel = Number.isFinite(level) ? level : 0;
  }

  setLodDistance(distanceM: number): void {
    if (Number.isFinite(distanceM)) this.lastDistanceM = Math.max(0, distanceM);
  }

  triggerCoreOutcomeVfx(outcome: SolavisCoreOutcomeEvent): number {
    if (this.disposed) return 0;
    return this.vfxPool.spawnFromCoreOutcome(outcome);
  }

  update(
    delta: number,
    quality: SolavisQualityTier,
    prefersReducedMotion: boolean,
    orbitAzimuthRad: number,
    vrm?: VRM,
    liveActWebcamActive = false,
  ): void {
    if (this.disposed) return;
    this.lastQuality = quality;
    const secondaryEnabled = resolveSolavisSecondaryMotionEnabled(quality, prefersReducedMotion);
    this.lastSecondaryEnabled = secondaryEnabled;
    this.secondaryMotion.update(delta, !secondaryEnabled, orbitAzimuthRad);

    const assignment = this.lodManager.evaluateAll(
      [
        {
          actorId: this.actorRig.actorId,
          kind: this.actorRig.kind,
          distanceM: this.lastDistanceM,
          isSpeaker: this.lastAudioLevel > 0.08,
          isFocused: true,
        },
      ],
      quality,
    )[0];
    if (assignment) {
      this.lastLodTier = assignment.tier;
      if (this.lastAppliedLodTier !== assignment.tier) {
        this.lastAppliedLodTier = assignment.tier;
        for (const root of this.boundRoots) {
          if (assignment.tier !== 'LOD0') {
            this.lodManager.applyLodToObject3D(root, assignment.tier);
          } else {
            this.lodManager.restoreObject3D(root);
          }
        }
      }
    }

    const prevJawOpen = this.lastJawOpen;
    const frame = this.actorRig.step({
      dtSec: delta,
      selfWorldPos: { x: 0, y: 1.5, z: 0 },
      gazeTarget: this.lastGazeTarget,
      audioLevel: this.lastAudioLevel,
      liveActWebcamActive,
      quality,
      prefersReducedMotion,
    });
    this.lastJawOpen = frame.jawOpen;
    this.lastLipSyncSource = frame.lipSyncSource;
    this.lastGazeActive = frame.gaze.active;

    if (
      assignment?.updateArkitPerFrame &&
      (this.lastGazeTarget !== null || this.lastAudioLevel > 0 || frame.jawOpen > 0 || prevJawOpen > 0)
    ) {
      this.actorRig.applyToVrm(vrm, frame);
    }

    this.vfxPool.setMode(quality, prefersReducedMotion);
    this.vfxPool.step(delta);
  }

  getSnapshot(): CharacterStudioSolavisActorsSnapshot {
    return {
      quality: this.lastQuality,
      lodTier: this.lastLodTier,
      secondaryMotionEnabled: this.lastSecondaryEnabled,
      jawOpen: this.lastJawOpen,
      lipSyncSource: this.lastLipSyncSource,
      gazeActive: this.lastGazeActive,
      vfx: this.vfxPool.snapshot(),
    };
  }

  unbind(): void {
    for (const root of this.boundRoots) {
      this.lodManager.restoreObject3D(root);
    }
    this.boundRoots.clear();
    this.lastAppliedLodTier = null;
    this.secondaryMotion.unbind();
    this.actorRig.reset();
    this.vfxPool.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.boundRoots.clear();
    this.lastAppliedLodTier = null;
    this.secondaryMotion.dispose();
    this.lodManager.dispose();
    this.vfxPool.dispose();
  }
}
