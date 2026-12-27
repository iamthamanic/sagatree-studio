/**
 * audio-types — Structural Web Audio interfaces and spatial listener sync helper
 * for Solavis Audio (`#1462`).
 * Location: src/infrastructure/solavis-engine/audio-types.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import type {
  SolavisAcousticPresetId,
  SolavisAudioBufferFactory,
  SolavisProceduralSoundId,
} from './audio-presets';
import type { SolavisQualityTier } from './quality';

export type SolavisAudioLayerRole = 'base' | 'env' | 'focal';

export interface SolavisAudioParamLike {
  value: number;
  setValueAtTime?(value: number, startTime: number): void;
  linearRampToValueAtTime?(value: number, endTime: number): void;
  setTargetAtTime?(target: number, startTime: number, timeConstant: number): void;
  cancelScheduledValues?(cancelTime: number): void;
}

export interface SolavisAudioNodeLike {
  connect(destination: unknown): unknown;
  disconnect(): void;
}

export interface SolavisGainNodeLike extends SolavisAudioNodeLike {
  readonly gain: SolavisAudioParamLike;
}

export interface SolavisFilterNodeLike extends SolavisAudioNodeLike {
  type: string;
  readonly frequency: SolavisAudioParamLike;
  readonly Q: SolavisAudioParamLike;
}

export interface SolavisPannerNodeLike extends SolavisAudioNodeLike {
  panningModel: string;
  distanceModel: string;
  refDistance: number;
  maxDistance: number;
  rolloffFactor: number;
  readonly positionX?: SolavisAudioParamLike;
  readonly positionY?: SolavisAudioParamLike;
  readonly positionZ?: SolavisAudioParamLike;
  setPosition?(x: number, y: number, z: number): void;
}

export interface SolavisConvolverNodeLike extends SolavisAudioNodeLike {
  buffer: unknown;
}

export interface SolavisBufferSourceNodeLike extends SolavisAudioNodeLike {
  buffer: unknown;
  loop: boolean;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface SolavisAudioContextLike extends SolavisAudioBufferFactory {
  readonly state: 'suspended' | 'running' | 'closed' | string;
  readonly currentTime: number;
  readonly destination: SolavisAudioNodeLike;
  createGain(): SolavisGainNodeLike;
  createBiquadFilter(): SolavisFilterNodeLike;
  createPanner?(): SolavisPannerNodeLike;
  createConvolver?(): SolavisConvolverNodeLike;
  createBufferSource(): SolavisBufferSourceNodeLike;
  resume(): Promise<void>;
  close(): Promise<void>;
}

export interface SolavisAudioLayerSpec {
  readonly id: string;
  readonly sound: SolavisProceduralSoundId;
  readonly volume?: number;
  readonly loop?: boolean;
  readonly fadeSec?: number;
  readonly occluded?: boolean;
  readonly position?: readonly [number, number, number];
}

export interface SolavisAudioConfig {
  readonly qualityTier?: SolavisQualityTier;
  readonly acousticPreset?: SolavisAcousticPresetId;
  readonly masterVolume?: number;
  readonly muted?: boolean;
  readonly muteOnHidden?: boolean;
  readonly duckDb?: number;
  readonly prefersReducedMotion?: boolean;
  readonly createAudioContext?: () => SolavisAudioContextLike | null;
}

export interface SolavisAudioSnapshot {
  readonly activeBaseId: string | null;
  readonly activeEnvIds: readonly string[];
  readonly activeFocalId: string | null;
  readonly layerCounts: {
    readonly base: number;
    readonly env: number;
    readonly focal: number;
    readonly total: number;
  };
  readonly acousticPreset: SolavisAcousticPresetId;
  readonly reverbActive: boolean;
  readonly pannerModel: 'HRTF' | 'equalpower';
  readonly duckingActive: boolean;
  readonly duckingGain: number;
  readonly masterVolume: number;
  readonly muted: boolean;
  readonly tabHidden: boolean;
  readonly unlocked: boolean;
  readonly qualityTier: SolavisQualityTier;
  readonly occlusionByLayerId: Readonly<Record<string, boolean>>;
  readonly disposed: boolean;
}

type AudioListenerLike = {
  positionX?: SolavisAudioParamLike;
  positionY?: SolavisAudioParamLike;
  positionZ?: SolavisAudioParamLike;
  forwardX?: SolavisAudioParamLike;
  forwardY?: SolavisAudioParamLike;
  forwardZ?: SolavisAudioParamLike;
  upX?: SolavisAudioParamLike;
  upY?: SolavisAudioParamLike;
  upZ?: SolavisAudioParamLike;
  setPosition?: (x: number, y: number, z: number) => void;
  setOrientation?: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
};

/**
 * Syncs world-space camera pose onto a Web Audio `AudioContext.listener`.
 */
export function syncSolavisAudioListenerFromCamera(
  ctx: SolavisAudioContextLike,
  camera: THREE.Camera,
): void {
  const rawListener = (ctx as unknown as { listener?: AudioListenerLike }).listener;
  if (!rawListener) return;
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  camera.getWorldPosition(pos);
  camera.getWorldDirection(dir);
  if (rawListener.positionX && rawListener.positionY && rawListener.positionZ) {
    rawListener.positionX.value = pos.x;
    rawListener.positionY.value = pos.y;
    rawListener.positionZ.value = pos.z;
  } else if (typeof rawListener.setPosition === 'function') {
    rawListener.setPosition(pos.x, pos.y, pos.z);
  }
  if (
    rawListener.forwardX &&
    rawListener.forwardY &&
    rawListener.forwardZ &&
    rawListener.upX &&
    rawListener.upY &&
    rawListener.upZ
  ) {
    rawListener.forwardX.value = dir.x;
    rawListener.forwardY.value = dir.y;
    rawListener.forwardZ.value = dir.z;
    rawListener.upX.value = camera.up.x;
    rawListener.upY.value = camera.up.y;
    rawListener.upZ.value = camera.up.z;
  } else if (typeof rawListener.setOrientation === 'function') {
    rawListener.setOrientation(dir.x, dir.y, dir.z, camera.up.x, camera.up.y, camera.up.z);
  }
}
