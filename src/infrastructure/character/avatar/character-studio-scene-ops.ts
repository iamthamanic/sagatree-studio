/**
 * character-studio-scene-ops — Appearance helpers, look restore, face-tracking drive,
 * portrait capture & disposal helpers for CharacterStudioRuntime.
 * Location: src/infrastructure/character/avatar/character-studio-scene-ops.ts
 */
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fitRegionCamera, type AvatarCameraFrameId } from './character-studio-camera';
import type { FacialCanonicalKey } from '../../../domains/character/avatar/facial-contract';
import type { FaceTrackingDrive } from '../../../domains/character/avatar/face-tracking-contract';
import type { LookProfileVersion, LookExecutionMode } from '../../../domains/look/types';
import type { LookRuntime } from '../../look/look-runtime';
import type { LookRuntimeApplyResult, LookPostFxController } from '../../look/look-runtime-types';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import type { CharacterStudioPostFx } from './character-studio-postfx';
import type { CharacterStudioSolavisLookController } from './character-studio-solavis-look';
import type { StudioEnvironmentIblManager } from './character-studio-lighting';
import type { MaterialStyleSnapshot, MtoonStyleLights } from './mtoon-style-applier';
import type { AvatarFacialRuntime } from './avatar-facial-runtime';
import { materialsOf } from './character-studio-model-helpers';

export function emptyLookApplyResult(
  profileId: string | null,
  version: number | null,
  executionMode: LookExecutionMode | null,
): LookRuntimeApplyResult {
  return {
    status: 'unsupported',
    providerId: 'none',
    profileId,
    version,
    executionMode,
    capabilities: [],
    noticeDe: 'Kein Avatar geladen.',
  };
}

export function restorePbrNeutralLookHelper(args: {
  lookRuntime: LookRuntime;
  root: THREE.Object3D;
  scene: THREE.Scene;
  styleLights: MtoonStyleLights;
  materialSnapshots: MaterialStyleSnapshot[];
  postFx?: LookPostFxController | null;
  isImportModel: boolean;
}): LookRuntimeApplyResult {
  return args.lookRuntime.restorePbrNeutral({
    root: args.root,
    scene: args.scene,
    styleLights: args.styleLights,
    materialSnapshots: args.materialSnapshots,
    postFx: args.postFx ?? null,
    isImportModel: args.isImportModel,
    colors: {},
  });
}

export function applyFaceTrackingDriveHelper(args: {
  drive: FaceTrackingDrive;
  headBone: THREE.Object3D | null;
  headRestQuaternion: THREE.Quaternion;
  headScratchEuler: THREE.Euler;
  headScratchQuaternion: THREE.Quaternion;
  vrm: VRM | undefined;
  eyeLookTarget: THREE.Vector3;
  facialRuntime: AvatarFacialRuntime;
}): void {
  if (args.headBone) {
    args.headScratchEuler.set(args.drive.head.pitch, args.drive.head.yaw, args.drive.head.roll, 'YXZ');
    args.headScratchQuaternion.setFromEuler(args.headScratchEuler);
    args.headBone.quaternion.copy(args.headRestQuaternion).multiply(args.headScratchQuaternion);
  }
  if (args.vrm?.lookAt) {
    args.eyeLookTarget.set(args.drive.eyeLookX * 0.35, 1.55 + args.drive.eyeLookY * 0.2, 1.2);
    args.vrm.lookAt.lookAt(args.eyeLookTarget);
  }
  const batch: Partial<Record<FacialCanonicalKey, number>> = {};
  for (const [key, weight] of Object.entries(args.drive.facialWeights)) {
    batch[key as FacialCanonicalKey] = weight ?? 0;
  }
  args.facialRuntime.applyWeightsBatch(batch);
}

export function applyStudioCameraFrameHelper(args: {
  frame: AvatarCameraFrameId;
  modelContainer: THREE.Object3D;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  headBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
  fitFull: () => void;
  fitPortrait: () => void;
}): void {
  if (args.frame === 'full') return args.fitFull();
  if (args.frame === 'portrait') return args.fitPortrait();
  if (args.frame === 'face') {
    fitRegionCamera(args.modelContainer, args.camera, args.controls, {
      bandMin: 0.78,
      bandMax: 1,
      heightScale: 0.70,
      preferBone: args.headBone,
      boneYBias: 0.01,
    });
    return;
  }
  fitRegionCamera(args.modelContainer, args.camera, args.controls, {
    bandMin: 0,
    bandMax: 0.18,
    heightScale: 0.5,
    preferBone: args.leftFootBone ?? args.rightFootBone,
    boneYBias: 0.06,
  });
}

export function stepCameraTween(args: {
  tween: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  delta: number;
  prefersReducedMotion: boolean;
}): { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null {
  if (!args.tween) return null;
  const lerpAlpha = args.prefersReducedMotion ? 1 : 1 - Math.exp(-6.5 * args.delta);
  args.camera.position.lerp(args.tween.targetPos, lerpAlpha);
  args.controls.target.lerp(args.tween.targetLook, lerpAlpha);
  if (
    args.camera.position.distanceTo(args.tween.targetPos) < 0.008 &&
    args.controls.target.distanceTo(args.tween.targetLook) < 0.008
  ) {
    args.camera.position.copy(args.tween.targetPos);
    args.controls.target.copy(args.tween.targetLook);
    return null;
  }
  return args.tween;
}

export function withPreservedPortraitCamera<T>(args: {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  fitPortrait: () => void;
  render: () => void;
  capture: () => T;
}): T {
  const prevTarget = args.controls.target.clone();
  const prevPosition = args.camera.position.clone();
  const prevNear = args.camera.near;
  const prevFar = args.camera.far;
  const prevMinDistance = args.controls.minDistance;
  try {
    args.controls.minDistance = 0.2;
    args.fitPortrait();
    return args.capture();
  } finally {
    args.controls.minDistance = prevMinDistance;
    args.controls.target.copy(prevTarget);
    args.camera.position.copy(prevPosition);
    args.camera.near = prevNear;
    args.camera.far = prevFar;
    args.camera.updateProjectionMatrix();
    args.controls.update();
    args.render();
  }
}

export function disposeStudioSceneResources(
  scene: THREE.Scene,
  styleLights: MtoonStyleLights,
): void {
  scene.environment = null;
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of materialsOf(object)) {
      if (object.name === 'studio-contact-shadow' && 'map' in material) {
        const tex = (material as THREE.MeshBasicMaterial).map;
        tex?.dispose();
      }
      material.dispose();
    }
  });
  styleLights.hemisphere.dispose();
  styleLights.key.dispose();
  styleLights.fill.dispose();
  styleLights.rim.dispose();
}

export function isLookApplySupported(result: LookRuntimeApplyResult): boolean {
  return result.status === 'applied' || result.status === 'partial';
}

export function renderStudioFrame(args: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  postFx: CharacterStudioPostFx;
  mode: AvatarLightingModeId;
  prefersReducedMotion: boolean;
  qualityAllowsPostFx?: boolean;
  look?: CharacterStudioSolavisLookController;
}): void {
  const el = args.renderer.domElement;
  const dpr = Math.max(1, args.renderer.getPixelRatio());
  args.postFx.sync({
    camera: args.camera,
    mode: args.mode,
    prefersReducedMotion: args.prefersReducedMotion,
    qualityAllowsPostFx: args.qualityAllowsPostFx,
    width: el.clientWidth > 0 ? el.clientWidth : Math.floor((el.width || 0) / dpr),
    height: el.clientHeight > 0 ? el.clientHeight : Math.floor((el.height || 0) / dpr),
  });
  if (!args.postFx.render()) {
    args.renderer.render(args.scene, args.camera);
  }
  args.look?.recordFrame(args.renderer.info, args.postFx.getActiveSamples());
}

export function attachStudioContextLossHandlers(args: {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  iblManager: StudioEnvironmentIblManager;
  postFx: CharacterStudioPostFx;
  getLightingMode: () => AvatarLightingModeId;
  onRestored: () => void;
}): () => void {
  const onLost = (e: Event) => {
    e.preventDefault();
    args.postFx.handleContextLost();
  };
  const onRestored = () => {
    args.postFx.handleContextRestored();
    args.iblManager.resetForContextRestore(args.scene);
    args.iblManager.apply(args.scene, args.getLightingMode());
    args.onRestored();
  };
  args.canvas.addEventListener('webglcontextlost', onLost, false);
  args.canvas.addEventListener('webglcontextrestored', onRestored, false);
  return () => {
    args.canvas.removeEventListener('webglcontextlost', onLost, false);
    args.canvas.removeEventListener('webglcontextrestored', onRestored, false);
  };
}

export type { LookProfileVersion };
