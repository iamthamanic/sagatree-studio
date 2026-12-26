/**
 * character-studio-runtime — Three.js / VRM avatar runtime (no React).
 * Location: src/infrastructure/character/avatar/character-studio-runtime.ts
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import {
  parseFaceAnchorsManifestV1,
  resolveEffectiveTraits,
  resolveFacePresetTargetWeights,
  validateAvatarCreatorStyle,
  type AvatarCreatorStyleV1,
  type AvatarIdlePoseId,
  type AvatarLightingModeId,
  type AvatarRigAnalysisResult,
  type AvatarTraitGroupId,
  type AvatarViewportOutfitMode,
  type BaseTraitSelection,
  type RuntimeTraitOverlay,
} from '../../../domains/character/avatar';
import { AvatarCreatorShaderRuntime } from './avatar-creator-shader-runtime';
import { AvatarIdlePoseRuntime } from './avatar-idle-pose-runtime';
import {
  AvatarModularTraitsRuntime,
  type ModularTraitLoadStateEvent,
} from './avatar-modular-traits-runtime';
import { resolveModularBodyVariantFromModelUrl } from './trait-asset-allowlist';
import { normalizeAvatarModelUrl } from '../../../domains/character/use-cases/avatar-presets';
import type { CharacterAvatarDto } from '../../../domains/character/domain/character.entity';
import type { AvatarAssetManifest } from './avatar-asset-manifests';
import {
  createTraitLifecycleThreeAdapter,
  type TraitLifecycleThreeAdapter,
} from './trait-lifecycle-three-adapter';
import { analyzeAvatarRigFromObject3D } from './rig-analyzer';
import {
  applyMtoonProfileToModel,
  applyMtoonProfileToRenderer,
  applyMtoonProfileToScene,
  applyNeutralPreviewLights,
  captureMaterialStyleSnapshots,
  capturePortraitFromRenderer,
  createMtoonStyleLights,
  restoreMaterialStyleSnapshots,
  type MaterialStyleSnapshot,
  type MtoonStyleLights,
} from './mtoon-style-applier';
import {
  createSagaTreeMToonProfileV1,
  type MtoonStyleCompatibility,
  type SagaTreeMToonProfileV1,
} from '../../../domains/character/avatar/mtoon-profile';
import {
  AvatarAnimationRuntime,
  type AvatarAnimationRuntimeState,
} from './avatar-animation-runtime';
import type { AvatarAnimationActionId } from '../../../domains/character/avatar/animation-contract';
import {
  AvatarFacialRuntime,
  type AvatarFacialRuntimeState,
} from './avatar-facial-runtime';
import type { FacialCanonicalKey } from '../../../domains/character/avatar/facial-contract';
import type { LookExecutionMode, LookProfileVersion } from '../../../domains/look/types';
import { createLookRuntime, type LookRuntime } from '../../look/look-runtime';
import type { LookRuntimeApplyResult } from '../../look/look-runtime-types';
import type { FaceTrackingDrive } from '../../../domains/character/avatar/face-tracking-contract';
import type { LiveActAvatarCapabilities } from '../../../domains/character/liveact';
import {
  createLiveActAvatarOutput,
  type LiveActAvatarOutput,
} from '../liveact/liveact-avatar-output';
import {
  createLiveActRigDebugController,
  type LiveActRigDebugController,
} from '../liveact/liveact-rig-debug';
import {
  createLiveActCharacterFaceDebugController,
  type LiveActCharacterFaceDebugController,
  type LiveActCharacterFaceDebugHandle,
} from '../liveact/liveact-character-face-debug';
import { listFaceAnchorsManifestUrlCandidates } from '../liveact/face-anchors-manifest-url';
import type {
  SagaTreeFaceAnchorId,
  SagaTreeFaceAnchorTriangleBinding,
  SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar/face-anchor-contract';
import {
  buildFaceAnchorNodeIndex,
  evaluateFaceAnchorWorldPosition,
} from './face-anchor-runtime';
import {
  listFaceMappingRaycastCandidates,
  raycastFaceMappingPointer,
  type FaceMappingRaycastCandidateV1,
  type FaceMappingRaycastHitV1,
} from './face-mapping-raycast';
import {
  computeFaceMappingFaceWidthWorld,
  selectFaceMappingSurfaceAwareCandidate,
} from '../../../domains/character/avatar/face-mapping-auto-surface-select-v1';

export type { LiveActCharacterFaceDebugHandle, FaceMappingRaycastHitV1 };
import type { AvatarEquipmentVisual } from '../../../domains/character/avatar';
import {
  AvatarRigidEquipmentRuntime,
  type ResolveRigidEquipmentUrl,
} from './avatar-rigid-equipment-runtime';
import {
  AvatarSkinnedWearableRuntime,
  type ResolveSkinnedWearableUrl,
} from './avatar-skinned-wearable-runtime';
import { beginFaceMappingBaseFaceCaptureVisibility } from './face-mapping-base-face-capture-visibility';

export type AvatarRuntimeState =
  | { status: 'loading'; message: string }
  | { status: 'ready'; message: string }
  | { status: 'error'; message: string };

/** Quick camera frames for the Character Editor 3D preview. */
export type AvatarCameraFrameId = 'full' | 'portrait' | 'face' | 'feet';

type RuntimeStateListener = (state: AvatarRuntimeState) => void;
type RigAnalysisListener = (analysis: AvatarRigAnalysisResult | null) => void;
type AnimationStateListener = (state: AvatarAnimationRuntimeState) => void;
type FacialStateListener = (state: AvatarFacialRuntimeState) => void;

function isFirstPartyMasterModelUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.split(/[?#]/)[0] ?? '';
  return /(^|\/)assets\/avatars\/species\/sagatree-master-[a-z0-9-]+-v\d+\.vrm$/i.test(clean);
}

function isInsideCc03Subtree(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name.startsWith('cc03-')) return true;
    cur = cur.parent;
  }
  return false;
}

function includesHint(value: string, hints: readonly string[]): boolean {
  const normalized = value.toLowerCase();
  return hints.some((hint) => normalized.includes(hint));
}

function clothingTint(clothing: string | undefined): string {
  switch (clothing) {
    case 'robe':
      return '#315985';
    case 'armor':
      return '#667586';
    case 'leather':
      return '#744B32';
    case 'noble':
      return '#71508C';
    default:
      return '#465A70';
  }
}

function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function prepareModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    object.frustumCulled = false;
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
}

function centerModel(root: THREE.Object3D): void {
  root.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= bounds.min.y;
  root.updateWorldMatrix(true, true);
}

function getVrm(gltfUserData: unknown): VRM | undefined {
  if (typeof gltfUserData !== 'object' || gltfUserData === null || !('vrm' in gltfUserData)) return undefined;
  const candidate = gltfUserData.vrm;
  return candidate instanceof VRM ? candidate : undefined;
}

class AvatarModelPrecheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarModelPrecheckError';
  }
}

function looksLikeHtmlPrefix(text: string): boolean {
  const trimmed = text.trimStart().toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

/**
 * Prevent Vite/SPA fallback HTML (`<!DOCTYPE html>`) from reaching GLTFLoader.
 * Falls back from HEAD to a ranged GET on 400/403/405/501 (presigned GET-only URLs / CDNs).
 * Network/CORS errors fall through so GLTFLoader handles them as before.
 */
async function assertAvatarModelResponseIsNotHtml(
  safeUrl: string,
  needsCredentials: boolean,
  signal: AbortSignal,
): Promise<void> {
  if (typeof fetch !== 'function') return;
  if (safeUrl.startsWith('blob:') || safeUrl.startsWith('data:')) return;

  const credentials: RequestCredentials = needsCredentials ? 'include' : 'same-origin';
  let response: Response;
  let usedRangeGet = false;
  try {
    response = await fetch(safeUrl, { method: 'HEAD', credentials, signal });
    if (
      response.status === 400 ||
      response.status === 403 ||
      response.status === 405 ||
      response.status === 501
    ) {
      usedRangeGet = true;
      response = await fetch(safeUrl, {
        method: 'GET',
        credentials,
        headers: { Range: 'bytes=0-63' },
        signal,
      });
    }
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      throw error;
    }
    return;
  }

  if (signal.aborted) {
    void response.body?.cancel().catch(() => undefined);
    throw new DOMException('Aborted', 'AbortError');
  }

  if (!response.ok && response.status !== 416) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 404 || response.status === 410) {
      throw new AvatarModelPrecheckError('Das 3D-Modell konnte nicht gefunden werden.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new AvatarModelPrecheckError('Kein Zugriff auf dieses 3D-Modell.');
    }
    throw new AvatarModelPrecheckError(
      `Das 3D-Modell konnte nicht geladen werden (HTTP ${response.status}).`,
    );
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    void response.body?.cancel().catch(() => undefined);
    throw new AvatarModelPrecheckError(
      'Das angeforderte 3D-Modell ist derzeit nicht verfügbar (ungültiges Dateiformat).',
    );
  }

  if (usedRangeGet && response.ok) {
    try {
      const sample = await response.text();
      if (looksLikeHtmlPrefix(sample)) {
        throw new AvatarModelPrecheckError(
          'Das angeforderte 3D-Modell ist derzeit nicht verfügbar (ungültiges Dateiformat).',
        );
      }
    } catch (error) {
      if (error instanceof AvatarModelPrecheckError || isAbortError(error) || signal.aborted) {
        throw error;
      }
    }
  } else {
    void response.body?.cancel().catch(() => undefined);
  }
}

export class CharacterStudioRuntime {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  private readonly controls: OrbitControls;
  private readonly loader = new GLTFLoader();
  private readonly modelContainer = new THREE.Group();
  private readonly overlaysGroup = new THREE.Group();
  private readonly clock = new THREE.Clock();
  private readonly traitLifecycle: TraitLifecycleThreeAdapter;
  private currentRoot?: THREE.Object3D;
  private currentVrm?: VRM;
  private currentAvatar?: CharacterAvatarDto;
  private currentManifest?: AvatarAssetManifest;
  private currentSpeciesId: string | null = null;
  private pendingMorph: {
    body: Readonly<Record<string, number>>;
    face: Readonly<Record<string, number>>;
    age?: number;
  } | null = null;
  private getSpeciesStatureScale(speciesId: string | null): number {
    switch (speciesId) {
      case 'dwarf':
        return 0.78;
      case 'halfling':
        return 0.68;
      case 'elf':
        return 1.02;
      case 'orc':
        return 1.05;
      case 'alien':
        return 1.05;
      default:
        return 1.0;
    }
  }

  private loadedModelIsFirstPartyMaster = false;

  private syncModelContainerScale(): void {
    const avatar = this.currentAvatar;
    const manifest = this.currentManifest;
    if (!avatar || !manifest) return;
    // Skip legacy container stretching only when the model has sculpted morphs AND morph state is active.
    const hasMorphState = Boolean(avatar.morph);
    const widthScale = this.hasNativeBuildMorph && hasMorphState ? 1 : 0.88 + avatar.body.size * 0.0024;
    const heightScale = this.hasNativeHeightMorph && hasMorphState ? 1 : 0.88 + avatar.body.height * 0.0024;
    // For first-party master VRMs, uniform species stature is the single source of truth
    // (ignore manifest.modelScale so non-human presets never double-scale).
    const baseScale = this.loadedModelIsFirstPartyMaster
      ? this.getSpeciesStatureScale(this.currentSpeciesId)
      : manifest.modelScale;
    this.modelContainer.scale.set(
      baseScale * widthScale,
      baseScale * heightScale,
      baseScale * widthScale,
    );
  }

  private lastFramedSpeciesId: string | null = null;
  private hasNativeHeightMorph = false;
  private hasNativeBuildMorph = false;
  /** Runtime-only overlays (equipment etc.) — never written to appearance.avatar.traits. */
  private runtimeOverlays: RuntimeTraitOverlay[] = [];
  private lastRigAnalysis?: AvatarRigAnalysisResult;
  private loadVersion = 0;
  private disposed = false;
  private readonly styleProfile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1();
  private readonly styleLights: MtoonStyleLights;
  private styleCompatibility: MtoonStyleCompatibility = {
    path: 'pbr-fallback',
    noticeDe: null,
  };
  /** Editor preview: SagaTree MToon profile on/off. Default off until loadModel sets VRM vs GLB. Not persisted. */
  private mtoonStyleEnabled = false;
  private materialStyleSnapshots: MaterialStyleSnapshot[] = [];
  private readonly cc03MaterialSnapshots = new Map<THREE.Object3D, MaterialStyleSnapshot[]>();
  /** Provider-neutral LookRuntime (#342) — ToonLab never imported here. */
  private readonly lookRuntime: LookRuntime = createLookRuntime();
  private lastLookApply: LookRuntimeApplyResult | null = null;
  private readonly animationRuntime: AvatarAnimationRuntime;
  private readonly facialRuntime: AvatarFacialRuntime;
  private readonly creatorShaderRuntime = new AvatarCreatorShaderRuntime();
  private readonly idlePoseRuntime = new AvatarIdlePoseRuntime();
  private readonly modularTraitsRuntime: AvatarModularTraitsRuntime;
  private readonly rigidEquipmentRuntime: AvatarRigidEquipmentRuntime;
  private readonly skinnedWearableRuntime: AvatarSkinnedWearableRuntime;
  private equippedArmorOutfitId: string | null = null;
  private readonly onToggleableOutfitsChange?: (hasOutfits: boolean) => void;
  private lightingMode: AvatarLightingModeId = 'daylight';
  private outfitMode: AvatarViewportOutfitMode = 'armor';
  private hasToggleableOutfits = false;
  private prefersReducedMotion = false;
  private floorMaterial?: THREE.MeshStandardMaterial;
  private floorRingMaterial?: THREE.MeshBasicMaterial;
  private readonly bgColorScratch = new THREE.Color('#0B1424');
  private readonly fogScratch = new THREE.Fog('#0B1424', 8, 24);
  private isModelLoading = false;
  private lastFaceTrackingDriveAt = -Infinity;
  private cameraTween: {
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  } | null = null;
  private readonly onCameraFrameChange?: (frame: AvatarCameraFrameId, inspectMode: boolean) => void;
  private readonly handleControlsStart = () => {
    // Cancel any smart auto-camera tween immediately so user orbit/zoom always wins.
    this.cameraTween = null;
  };
  private headBone: THREE.Object3D | null = null;
  private leftFootBone: THREE.Object3D | null = null;
  private rightFootBone: THREE.Object3D | null = null;
  private inspectMode = false;
  private readonly headRestQuaternion = new THREE.Quaternion();
  private readonly headScratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly headScratchQuaternion = new THREE.Quaternion();
  private readonly eyeLookTarget = new THREE.Vector3();
  private liveActAvatarOutput: LiveActAvatarOutput | null = null;
  private readonly liveActRigDebug: LiveActRigDebugController;
  private readonly liveActCharacterFaceDebug: LiveActCharacterFaceDebugController;
  private faceAnchorManifestLoadToken = 0;
  private loadAbortController: AbortController | null = null;
  /** Model URL whose anchors are bound; null until the current model is ready. */
  private faceAnchorsModelUrl: string | null = null;
  /** Last bound `avatar.face_anchors` reference — hydration can change it without a model reload. */
  private faceAnchorsOverrideSource: SagaTreeFaceAnchorsManifestV1 | null = null;
  /** When true, LiveAct drive application is suppressed for Face Setup (#420). */
  private faceMappingAuthoringActive = false;
  /** Nested base-face capture scopes (equipment hidden / masked bases revealed). */
  private faceMappingBaseFaceCaptureDepth = 0;
  private faceMappingBaseFaceCaptureRestore: (() => void) | null = null;
  /** Independent suspend reasons — either keeps procedural clips paused. */
  private liveActDriveSuspendReason = false;
  private faceMappingSuspendReason = false;
  private readonly faceMappingProjectScratch = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly onStateChange: RuntimeStateListener,
    private readonly onRigAnalysis?: RigAnalysisListener,
    private readonly onAnimationState?: AnimationStateListener,
    private readonly onFacialState?: FacialStateListener,
    onCameraFrameChange?: (frame: AvatarCameraFrameId, inspectMode: boolean) => void,
    onToggleableOutfitsChange?: (hasOutfits: boolean) => void,
    private readonly onModularTraitLoadState?: (event: ModularTraitLoadStateEvent) => void,
  ) {
    this.onCameraFrameChange = onCameraFrameChange;
    this.onToggleableOutfitsChange = onToggleableOutfitsChange;
    this.modularTraitsRuntime = new AvatarModularTraitsRuntime({
      onSlotMounted: (slotRoot) => {
        // Capture pristine baseline BEFORE hair shader / MToon mutates any material fields.
        const snaps = captureMaterialStyleSnapshots(slotRoot);
        this.cc03MaterialSnapshots.set(slotRoot, snaps);
        if (this.mtoonStyleEnabled && this.currentAvatar) {
          applyMtoonProfileToModel({
            root: slotRoot,
            profile: this.styleProfile,
            isImportModel: false,
            colors: {},
          });
        }
        this.renderNow();
      },
      onSlotUnmounted: (slotRoot) => {
        const snaps = this.cc03MaterialSnapshots.get(slotRoot);
        if (snaps) {
          // Restore cached template's shared material instances to pristine baseline.
          restoreMaterialStyleSnapshots(snaps);
          this.cc03MaterialSnapshots.delete(slotRoot);
        }
      },
      onSlotLoadStateChange: (event) => {
        this.onModularTraitLoadState?.(event);
      },
      onHairRootMounted: (hairRoot) => {
        this.creatorShaderRuntime.registerAdditionalMaterials(hairRoot);
        this.renderNow();
      },
      onHairRootUnmounted: (hairRoot) => {
        this.creatorShaderRuntime.unregisterAdditionalRoot(hairRoot);
      },
      onToggleableOutfitsChanged: (hasModular) => {
        const next = hasModular || this.overlaysGroup.children.length > 0;
        this.hasToggleableOutfits = next;
        this.onToggleableOutfitsChange?.(next);
        this.renderNow();
      },
    });
    this.animationRuntime = new AvatarAnimationRuntime(this.onAnimationState);
    this.facialRuntime = new AvatarFacialRuntime(this.onFacialState);
    this.rigidEquipmentRuntime = new AvatarRigidEquipmentRuntime();
    this.skinnedWearableRuntime = new AvatarSkinnedWearableRuntime();
    if (typeof window !== 'undefined' && window.matchMedia) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.prefersReducedMotion = reduced;
      this.animationRuntime.setPrefersReducedMotion(reduced);
      this.idlePoseRuntime.setPrefersReducedMotion(reduced);
    }
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    applyMtoonProfileToRenderer(this.renderer, this.styleProfile);

    this.modelContainer.add(this.overlaysGroup);
    this.scene.add(this.modelContainer);
    this.liveActRigDebug = createLiveActRigDebugController(this.scene);
    this.liveActCharacterFaceDebug = createLiveActCharacterFaceDebugController({
      camera: this.camera,
      getCanvasSize: () => {
        const canvas = this.renderer.domElement;
        return {
          width: Math.max(1, Math.round(canvas.clientWidth)),
          height: Math.max(1, Math.round(canvas.clientHeight)),
        };
      },
    });
    this.traitLifecycle = createTraitLifecycleThreeAdapter(this.overlaysGroup);

    this.styleLights = createMtoonStyleLights(this.styleProfile);
    this.scene.add(this.styleLights.hemisphere);
    this.scene.add(this.styleLights.key);
    this.scene.add(this.styleLights.fill);
    this.scene.add(this.styleLights.rim);
    applyMtoonProfileToScene(this.scene, this.styleLights, this.styleProfile);

    const floorMaterial = new THREE.MeshStandardMaterial({
      color: '#111C2E',
      roughness: 0.82,
      metalness: 0.12,
    });
    this.floorMaterial = floorMaterial;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.8, 64), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: '#3B82F6',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    this.floorRingMaterial = ringMaterial;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.57, 96), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    this.scene.add(ring);

    this.camera.position.set(0, 1.2, 4.2);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.addEventListener('start', this.handleControlsStart);
    this.applyOrbitLimits('default');
    this.controls.target.set(0, 1, 0);
    this.controls.update();

    this.loader.crossOrigin = 'anonymous';
    this.loader.register((parser) => new VRMLoaderPlugin(parser));

    this.renderer.setAnimationLoop(() => {
      if (this.disposed) return;
      const delta = Math.min(0.1, Math.max(0, this.clock.getDelta()));
      const faceDriveActive =
        typeof performance !== 'undefined' && performance.now() - this.lastFaceTrackingDriveAt < 1500;
      const shouldYieldIdle =
        this.animationRuntime.getActiveAction() !== null ||
        this.liveActDriveSuspendReason ||
        this.faceMappingSuspendReason ||
        this.faceMappingAuthoringActive ||
        faceDriveActive;
      // Pose normalized bones BEFORE AnimationMixer & VRMHumanoid.update() so clips win on yield
      // and zero 1-frame pose/blink lag reaches the renderer.
      this.idlePoseRuntime.update(delta, shouldYieldIdle);
      this.animationRuntime.update(delta);
      this.currentVrm?.update(delta);
      if (this.cameraTween) {
        const lerpAlpha = this.prefersReducedMotion ? 1 : 1 - Math.exp(-6.5 * delta);
        this.camera.position.lerp(this.cameraTween.targetPos, lerpAlpha);
        this.controls.target.lerp(this.cameraTween.targetLook, lerpAlpha);
        if (
          this.camera.position.distanceTo(this.cameraTween.targetPos) < 0.008 &&
          this.controls.target.distanceTo(this.cameraTween.targetLook) < 0.008
        ) {
          this.camera.position.copy(this.cameraTween.targetPos);
          this.controls.target.copy(this.cameraTween.targetLook);
          this.cameraTween = null;
        }
      }
      this.controls.update();
      this.resize();
      this.renderer.render(this.scene, this.camera);
    });
  }

  async loadModel(url: string, avatar: CharacterAvatarDto, manifest: AvatarAssetManifest): Promise<void> {
    if (this.disposed) return;

    const version = ++this.loadVersion;
    this.loadAbortController?.abort();
    const abortController = new AbortController();
    this.loadAbortController = abortController;
    this.isModelLoading = true;
    this.currentAvatar = avatar;
    this.currentManifest = manifest;
    // Anchors of the incoming model must not be bound onto the outgoing mesh mid-load.
    this.faceAnchorsModelUrl = null;

    const safeUrl = normalizeAvatarModelUrl(url);
    if (!safeUrl) {
      this.isModelLoading = false;
      this.removeCurrentModel();
      this.onStateChange({
        status: 'error',
        message: 'Die 3D-Modell-URL ist nicht zulässig. Erlaubt sind lokale oder HTTPS-VRM/GLB-Dateien.',
      });
      return;
    }

    this.lastRigAnalysis = undefined;
    this.onRigAnalysis?.(null);
    this.onStateChange({ status: 'loading', message: `Lade ${manifest.displayName} …` });

    try {
      // Host AssetPorts URLs need the Better Auth cookie on cross-origin absolute hosts.
      const needsCredentials = /\/api\/v1\/assets\//.test(safeUrl);
      await assertAvatarModelResponseIsNotHtml(safeUrl, needsCredentials, abortController.signal);
      if (this.disposed || version !== this.loadVersion || abortController.signal.aborted) return;

      this.loader.setWithCredentials(needsCredentials);
      const gltf = await this.loader.loadAsync(safeUrl);
      if (this.disposed || version !== this.loadVersion || abortController.signal.aborted) {
        const staleVrm = getVrm(gltf.userData as unknown);
        VRMUtils.deepDispose(staleVrm?.scene ?? gltf.scene);
        return;
      }

      const vrm = getVrm(gltf.userData as unknown);
      if (vrm) {
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        // CRITICAL (CC-01): VRMUtils.combineMorphs strips every morph target not registered
        // in VRMC_vrm.expressions (all sd_body_*, sd_face_*, sd_age, sd_species_*, eyeLook*).
        // Only run combineMorphs on external VRMs without SagaTree customization targets.
        let hasSagaTreeMorphs = false;
        gltf.scene.traverse((obj) => {
          if (hasSagaTreeMorphs || !(obj instanceof THREE.Mesh) || !obj.morphTargetDictionary) return;
          for (const key of Object.keys(obj.morphTargetDictionary)) {
            if (key.startsWith('sd_')) {
              hasSagaTreeMorphs = true;
              break;
            }
          }
        });
        if (!hasSagaTreeMorphs) {
          VRMUtils.combineMorphs(vrm);
        }
        VRMUtils.rotateVRM0(vrm);
      }

      const root = vrm?.scene ?? gltf.scene;
      prepareModel(root);
      centerModel(root);

      if (this.disposed || version !== this.loadVersion || abortController.signal.aborted) {
        VRMUtils.deepDispose(root);
        return;
      }

      // Preserve morphs/species queued during async fetch before clearing outgoing model state.
      const queuedPendingMorph = this.pendingMorph;
      const queuedSpeciesId = this.currentSpeciesId;
      this.removeCurrentModel();
      this.pendingMorph = queuedPendingMorph;
      this.currentSpeciesId = queuedSpeciesId;
      this.isModelLoading = false;
      this.currentRoot = root;
      this.currentVrm = vrm;
      this.modelContainer.add(root);
      // VRM ships MToon materials — enable profile by default.
      // Meshy/species GLBs are PBR: start with style off so authored maps/factors stay intact.
      this.mtoonStyleEnabled = Boolean(vrm);
      this.materialStyleSnapshots = captureMaterialStyleSnapshots(root);
      this.lastRigAnalysis = analyzeAvatarRigFromObject3D(root, { vrm });
      const morphSet = new Set(this.lastRigAnalysis.presentMorphTargetNames ?? []);
      this.hasNativeHeightMorph = morphSet.has('sd_body_height');
      this.hasNativeBuildMorph = morphSet.has('sd_body_build');
      const isMasterVrm = isFirstPartyMasterModelUrl(safeUrl);
      this.loadedModelIsFirstPartyMaster = isMasterVrm;
      if (isMasterVrm) {
        this.creatorShaderRuntime.bind(root, vrm);
        this.modularTraitsRuntime.bindAvatar(root, resolveModularBodyVariantFromModelUrl(safeUrl));
      } else {
        this.creatorShaderRuntime.unbind();
        this.modularTraitsRuntime.unbind();
      }
      // Capture true neutral rest bone quaternions BEFORE applying the default relaxed idle pose!
      this.bindHumanoidBones(vrm, this.lastRigAnalysis);
      this.rebuildLiveActAvatarOutput();
      this.idlePoseRuntime.bind(root, vrm, this.lastRigAnalysis);
      const faceDriveActive =
        typeof performance !== 'undefined' && performance.now() - this.lastFaceTrackingDriveAt < 1500;
      const shouldYieldIdle =
        this.liveActDriveSuspendReason ||
        this.faceMappingSuspendReason ||
        this.faceMappingAuthoringActive ||
        faceDriveActive;
      if (!shouldYieldIdle) {
        this.idlePoseRuntime.applyImmediate();
        this.currentVrm?.update(0);
      }
      const morphToApply = this.pendingMorph ?? this.currentAvatar?.morph ?? { body: {}, face: {}, age: 0 };
      const avatarWithAge = this.currentAvatar ?? avatar;
      this.currentAvatar =
        morphToApply?.age !== undefined && avatarWithAge.morph
          ? { ...avatarWithAge, morph: { ...avatarWithAge.morph, age: morphToApply.age } }
          : avatarWithAge;
      this.applyAppearance(this.currentAvatar ?? avatar, this.currentManifest ?? manifest);
      if (morphToApply || this.currentSpeciesId) {
        this.applyMorphState(morphToApply, this.currentSpeciesId);
      }
      this.setInspectMode(false);
      this.fitCamera();
      this.onRigAnalysis?.(this.lastRigAnalysis);
      this.animationRuntime.bind(root, this.lastRigAnalysis);
      this.facialRuntime.bind(vrm);
      this.liveActRigDebug.bindModelRoot(root);
      this.liveActCharacterFaceDebug.bindModelRoot(root);
      this.faceAnchorsModelUrl = safeUrl;
      this.syncCharacterFaceAnchors(this.currentAvatar ?? avatar, true);
      this.rigidEquipmentRuntime.bindAvatar(root, this.lastRigAnalysis);
      this.skinnedWearableRuntime.bindAvatar(root, this.lastRigAnalysis);
      this.onStateChange({
        status: 'ready',
        message: vrm ? `${manifest.displayName} · VRM` : `${manifest.displayName} · glTF`,
      });
    } catch (error) {
      if (this.disposed || version !== this.loadVersion || isAbortError(error)) return;
      this.isModelLoading = false;
      this.lastRigAnalysis = undefined;
      this.onRigAnalysis?.(null);
      if (error instanceof AvatarModelPrecheckError) {
        this.onStateChange({ status: 'error', message: error.message });
        return;
      }
      const detail = error instanceof Error ? error.message : 'Unbekannter Ladefehler';
      this.onStateChange({ status: 'error', message: `3D-Modell konnte nicht geladen werden: ${detail}` });
    }
  }

  /**
   * Replace runtime overlays (e.g. helmet that hides hair). Does not touch persisted base traits.
   */
  setRuntimeOverlays(overlays: readonly RuntimeTraitOverlay[]): void {
    this.runtimeOverlays = [...overlays];
    if (this.currentAvatar && this.currentManifest) {
      this.applyAppearance(this.currentAvatar, this.currentManifest);
    }
  }

  setRigidEquipmentUrlResolver(resolveUrl: ResolveRigidEquipmentUrl): void {
    this.rigidEquipmentRuntime.setUrlResolver(resolveUrl);
  }

  /** Apply #158 visual projection — rigid only; fail-soft; no inventory mutation. */
  async applyRigidEquipmentVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> {
    await this.rigidEquipmentRuntime.applyVisuals(visuals);
  }

  setSkinnedWearableUrlResolver(resolveUrl: ResolveSkinnedWearableUrl): void {
    this.skinnedWearableRuntime.setUrlResolver(resolveUrl);
  }

  async applySkinnedWearableVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> {
    await this.skinnedWearableRuntime.applyVisuals(visuals);
  }

  getRigidEquipmentRuntime(): AvatarRigidEquipmentRuntime {
    return this.rigidEquipmentRuntime;
  }

  getSkinnedWearableRuntime(): AvatarSkinnedWearableRuntime {
    return this.skinnedWearableRuntime;
  }

  getLastRigAnalysis(): AvatarRigAnalysisResult | undefined {
    return this.lastRigAnalysis;
  }

  getTraitLifecycle(): TraitLifecycleThreeAdapter {
    return this.traitLifecycle;
  }

  getStyleCompatibility(): MtoonStyleCompatibility {
    return this.styleCompatibility;
  }

  getStyleProfile(): SagaTreeMToonProfileV1 {
    return this.styleProfile;
  }

  /** Editor-only preview toggle — not written to appearance.avatar. */
  isMtoonStyleEnabled(): boolean {
    return this.mtoonStyleEnabled;
  }

  setMtoonStyleEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.mtoonStyleEnabled = enabled;
    if (this.currentAvatar && this.currentManifest) {
      this.applyAppearance(this.currentAvatar, this.currentManifest);
    }
  }

  /** Clear cached/failed desired URL for a modular trait slot and re-trigger loading. */
  retryModularTraitLoad(groupId: AvatarTraitGroupId, traitIdOverride?: string): void {
    if (this.disposed || this.isModelLoading || !this.currentRoot || !this.currentAvatar) return;
    this.modularTraitsRuntime.clearSlotDesiredUrl(groupId);
    const base: BaseTraitSelection = {
      head: this.currentAvatar.traits.head,
      ears: this.currentAvatar.traits.ears,
      hair: this.currentAvatar.traits.hair,
      clothing: this.currentAvatar.traits.clothing,
      accessory: this.currentAvatar.traits.accessory,
      ...(traitIdOverride ? { [groupId]: traitIdOverride } : {}),
    };
    const effective = resolveEffectiveTraits(base, this.runtimeOverlays);
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      equippedArmorOutfitId: this.equippedArmorOutfitId,
      enabled: this.loadedModelIsFirstPartyMaster,
    });
  }

  private getAllMaterialStyleSnapshots(): MaterialStyleSnapshot[] {
    if (this.cc03MaterialSnapshots.size === 0) return this.materialStyleSnapshots;
    const out = [...this.materialStyleSnapshots];
    for (const snaps of this.cc03MaterialSnapshots.values()) {
      for (const snap of snaps) out.push(snap);
    }
    return out;
  }

  getLookRuntime(): LookRuntime {
    return this.lookRuntime;
  }

  getLastLookApplyResult(): LookRuntimeApplyResult | null {
    return this.lastLookApply;
  }

  /**
   * Apply a LookProfileVersion via provider-neutral LookRuntime (#342).
   * Restores material baseline before apply; AvatarCanvas stays ToonLab-free.
   */
  applyLookProfile(
    version: LookProfileVersion,
    executionMode: LookExecutionMode = 'realtime',
  ): LookRuntimeApplyResult {
    if (this.disposed || !this.currentRoot || !this.currentAvatar) {
      const empty: LookRuntimeApplyResult = {
        status: 'unsupported',
        providerId: 'none',
        profileId: version.profileId,
        version: version.version,
        executionMode,
        capabilities: [],
        noticeDe: 'Kein Avatar geladen.',
      };
      this.lastLookApply = empty;
      return empty;
    }
    const clothingColor = clothingTint(this.currentAvatar.traits.clothing);
    const isFirstPartyMaster = this.loadedModelIsFirstPartyMaster;
    const isImportModel = Boolean(this.currentAvatar.model_url) && !isFirstPartyMaster;
    const result = this.lookRuntime.applyLookProfile(
      version,
      {
        root: this.currentRoot,
        scene: this.scene,
        styleLights: this.styleLights,
        materialSnapshots: this.getAllMaterialStyleSnapshots(),
        isImportModel,
        colors: {
          skin: this.currentAvatar.colors.skin,
          hair: this.currentAvatar.colors.hair,
          clothing: clothingColor,
          eyes: this.currentAvatar.colors.eyes,
        },
      },
      executionMode,
    );
    this.lastLookApply = result;
    this.mtoonStyleEnabled = result.status === 'applied' || result.status === 'partial';
    this.applyLightingRig(this.lightingMode);
    if (isFirstPartyMaster) {
      const creatorStyle: AvatarCreatorStyleV1 = validateAvatarCreatorStyle(
        this.currentAvatar.creator_style,
      );
      this.creatorShaderRuntime.invalidateDirtyKeys();
      this.creatorShaderRuntime.applyStyle({
        style: creatorStyle,
        skinColorHex: this.currentAvatar.colors.skin || '#F5E6D3',
        hairColorHex: this.currentAvatar.colors.hair || '#231D1A',
        age: this.pendingMorph?.age ?? this.currentAvatar.morph?.age ?? 0,
      });
    }
    this.renderNow();
    return result;
  }

  /** Restore load-time PBR Neutral baseline (#342). */
  restorePbrNeutralLook(): LookRuntimeApplyResult {
    if (this.disposed || !this.currentRoot) {
      const empty: LookRuntimeApplyResult = {
        status: 'unsupported',
        providerId: 'none',
        profileId: null,
        version: null,
        executionMode: null,
        capabilities: [],
        noticeDe: 'Kein Avatar geladen.',
      };
      this.lastLookApply = empty;
      return empty;
    }
    const result = this.lookRuntime.restorePbrNeutral({
      root: this.currentRoot,
      scene: this.scene,
      styleLights: this.styleLights,
      materialSnapshots: this.getAllMaterialStyleSnapshots(),
      isImportModel: Boolean(this.currentAvatar?.model_url),
      colors: {},
    });
    this.lastLookApply = result;
    this.mtoonStyleEnabled = false;
    if (this.currentAvatar && this.currentManifest) {
      this.applyAppearance(this.currentAvatar, this.currentManifest);
    } else {
      this.renderNow();
    }
    return result;
  }

  playAnimation(actionId: AvatarAnimationActionId): boolean {
    return this.animationRuntime.play(actionId);
  }

  getAnimationRuntime(): AvatarAnimationRuntime {
    return this.animationRuntime;
  }

  setPrefersReducedMotion(value: boolean): void {
    this.prefersReducedMotion = value;
    this.animationRuntime.setPrefersReducedMotion(value);
    this.idlePoseRuntime.setPrefersReducedMotion(value);
  }

  /** CC-02: Switch 3-point studio lighting mode (`Tageslicht` | `Taverne` | `Cyberpunk-Neon`). */
  setLightingMode(mode: AvatarLightingModeId): void {
    if (this.disposed) return;
    this.lightingMode = mode;
    this.applyLightingRig(mode);
    this.renderNow();
  }

  getLightingMode(): AvatarLightingModeId {
    return this.lightingMode;
  }

  private applyLightingRig(mode: AvatarLightingModeId): void {
    const applyBgAndFog = (hex: string, near: number, far: number) => {
      this.bgColorScratch.set(hex);
      this.scene.background = this.bgColorScratch;
      this.fogScratch.color.set(hex);
      this.fogScratch.near = near;
      this.fogScratch.far = far;
      this.scene.fog = this.fogScratch;
    };
    if (mode === 'tavern') {
      applyBgAndFog('#19110B', 7, 22);
      this.styleLights.hemisphere.color.set('#E2B57B');
      this.styleLights.hemisphere.groundColor.set('#2B190E');
      this.styleLights.hemisphere.intensity = 0.65;
      this.styleLights.key.color.set('#FFB766');
      this.styleLights.key.intensity = 2.15;
      this.styleLights.key.position.set(2.4, 3.1, 2.2);
      this.styleLights.fill.color.set('#8A5A3A');
      this.styleLights.fill.intensity = 0.72;
      this.styleLights.fill.position.set(-2.4, 2.1, 2.2);
      this.styleLights.rim.color.set('#F59E0B');
      this.styleLights.rim.intensity = 1.4;
      this.styleLights.rim.position.set(-2.2, 2.6, -3.2);
      this.floorMaterial?.color.set('#1F150E');
      this.floorRingMaterial?.color.set('#DBA038');
      this.renderer.toneMappingExposure = 1.06;
      return;
    }
    if (mode === 'cyberpunk_neon') {
      applyBgAndFog('#070614', 6, 20);
      this.styleLights.hemisphere.color.set('#4338CA');
      this.styleLights.hemisphere.groundColor.set('#180828');
      this.styleLights.hemisphere.intensity = 0.75;
      this.styleLights.key.color.set('#22D3EE');
      this.styleLights.key.intensity = 2.1;
      this.styleLights.key.position.set(-2.6, 2.8, 2.5);
      this.styleLights.fill.color.set('#F43F5E');
      this.styleLights.fill.intensity = 1.15;
      this.styleLights.fill.position.set(2.4, 2.1, 2.2);
      this.styleLights.rim.color.set('#E879F9');
      this.styleLights.rim.intensity = 2.1;
      this.styleLights.rim.position.set(2.2, 2.6, -3.2);
      this.floorMaterial?.color.set('#0B0A1F');
      this.floorRingMaterial?.color.set('#22D3EE');
      this.renderer.toneMappingExposure = 1.14;
      return;
    }
    // Default: daylight crisp portrait 3-point studio lighting (reusing scratch Color/Fog)
    applyBgAndFog('#0B1322', 8, 24);
    this.styleLights.hemisphere.color.set('#E8F0FA');
    this.styleLights.hemisphere.groundColor.set('#222A38');
    this.styleLights.hemisphere.intensity = 0.82;
    this.styleLights.key.color.set('#FFF7EC');
    this.styleLights.key.intensity = 2.05;
    this.styleLights.key.position.set(2.1, 3.3, 3.1);
    this.styleLights.fill.color.set('#B8CCE4');
    this.styleLights.fill.intensity = 0.85;
    this.styleLights.fill.position.set(-2.4, 2.1, 2.2);
    this.styleLights.rim.color.set('#7EC8E3');
    this.styleLights.rim.intensity = 1.3;
    this.styleLights.rim.position.set(-2.2, 2.6, -3.2);
    this.floorMaterial?.color.set('#111C2E');
    this.floorRingMaterial?.color.set('#097D92');
    this.renderer.toneMappingExposure = 1.04;
  }

  /** CC-02: Switch procedural idle stance (`Entspannt` | `Stolz` | `Kampfbereit` | `Schleichend` | `Arkan`). */
  setIdlePose(poseId: AvatarIdlePoseId): void {
    if (this.disposed) return;
    if (this.animationRuntime.getActiveAction() !== null) {
      this.animationRuntime.stopAll();
    }
    this.idlePoseRuntime.setPose(poseId);
    const faceDriveActive =
      typeof performance !== 'undefined' && performance.now() - this.lastFaceTrackingDriveAt < 1500;
    const shouldYield =
      this.animationRuntime.getActiveAction() !== null ||
      this.liveActDriveSuspendReason ||
      this.faceMappingSuspendReason ||
      this.faceMappingAuthoringActive ||
      faceDriveActive;
    if (!shouldYield) {
      this.idlePoseRuntime.applyImmediate();
      this.currentVrm?.update(0);
      this.renderNow();
    }
  }

  getIdlePose(): AvatarIdlePoseId {
    return this.idlePoseRuntime.getPose();
  }

  /** CC-03: Sync equipped Inventory-v2 armor onto the modular 3D wearable runtime (no shader rebuild). */
  setEquippedArmorOutfitId(outfitId: string | null): void {
    if (this.disposed) return;
    if (this.equippedArmorOutfitId === outfitId) return;
    this.equippedArmorOutfitId = outfitId;
    if (this.isModelLoading || !this.currentAvatar || !this.currentRoot) return;
    const base: BaseTraitSelection = {
      head: this.currentAvatar.traits.head,
      ears: this.currentAvatar.traits.ears,
      hair: this.currentAvatar.traits.hair,
      clothing: this.currentAvatar.traits.clothing,
      accessory: this.currentAvatar.traits.accessory,
    };
    const effective = resolveEffectiveTraits(base, this.runtimeOverlays);
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      equippedArmorOutfitId: this.equippedArmorOutfitId,
      enabled: this.loadedModelIsFirstPartyMaster,
    });
  }

  /** CC-02: BG3 viewport toggle (`Rüstung / Outfit` | `Alltag` | `Basis (Unterwäsche)`). */
  setViewportOutfitMode(mode: AvatarViewportOutfitMode): void {
    if (this.disposed) return;
    this.outfitMode = mode;
    this.applyViewportOutfitVisibility();
    this.renderNow();
  }

  hasToggleableOutfitMeshes(): boolean {
    return this.hasToggleableOutfits;
  }

  private applyViewportOutfitVisibility(): void {
    if (this.faceMappingBaseFaceCaptureDepth > 0) return;
    const showOverlays = this.outfitMode !== 'base_underwear';
    this.overlaysGroup.visible = showOverlays;
    let foundToggleable =
      this.overlaysGroup.children.length > 0 ||
      this.modularTraitsRuntime.hasToggleableOutfitMeshes();
    this.modularTraitsRuntime.setViewportOutfitMode(this.outfitMode);
    if (this.currentRoot) {
      this.currentRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (isInsideCc03Subtree(obj)) return;
        const lower = obj.name.toLowerCase();
        if (lower.includes('underwear')) {
          return; // Underwear_Base visibility is controlled by modularTraitsRuntime hideRegions.
        } else if (
          lower.includes('armor') ||
          lower.includes('outfit') ||
          lower.includes('wearable') ||
          lower.includes('robe') ||
          lower.includes('jacket') ||
          lower.includes('cloak') ||
          lower.includes('helmet')
        ) {
          foundToggleable = true;
          if (this.outfitMode === 'base_underwear') {
            obj.visible = false;
          } else if (this.outfitMode === 'casual') {
            obj.visible = !lower.includes('armor') && !lower.includes('helmet');
          } else {
            obj.visible = true;
          }
        }
      });
    }
    this.hasToggleableOutfits = foundToggleable;
  }

  /** CC-02: Smooth damped smart auto-camera (cancels immediately on manual orbit/zoom). */
  animateCameraToFrame(frame: AvatarCameraFrameId): void {
    if (this.disposed || !this.currentRoot) return;
    const prevPos = this.camera.position.clone();
    const prevTarget = this.controls.target.clone();
    this.applyCameraFrame(frame);
    const goalPos = this.camera.position.clone();
    const goalTarget = this.controls.target.clone();
    if (this.prefersReducedMotion) {
      this.cameraTween = null;
      return;
    }
    this.camera.position.copy(prevPos);
    this.controls.target.copy(prevTarget);
    this.controls.update();
    this.cameraTween = { targetPos: goalPos, targetLook: goalTarget };
  }

  setFacialWeight(key: FacialCanonicalKey, weight: number): boolean {
    return this.facialRuntime.setWeight(key, weight);
  }

  resetFacialToNeutral(): void {
    this.facialRuntime.resetToNeutral();
  }

  getFacialRuntime(): AvatarFacialRuntime {
    return this.facialRuntime;
  }

  /** LiveAct output adapter for the loaded model; null until ready. */
  getLiveActAvatarOutput(): LiveActAvatarOutput | null {
    if (this.faceMappingAuthoringActive) return null;
    return this.liveActAvatarOutput;
  }

  /** Procedural clips pause while LiveAct drives this runtime so they cannot overwrite the head pose. */
  setLiveActDriveActive(active: boolean): void {
    this.liveActDriveSuspendReason = active;
    this.syncAnimationSuspendReasons();
  }

  /**
   * Merge independent suspension reasons so LiveAct cleanup cannot resume clips
   * while Face Mapping authoring still needs a frozen pose.
   */
  private syncAnimationSuspendReasons(): void {
    this.animationRuntime.setSuspended(
      this.liveActDriveSuspendReason || this.faceMappingSuspendReason,
    );
  }

  /** Asset/bone/morph inventory only — compose with engine input in app (#381). */
  getLiveActAvatarCapabilities(): LiveActAvatarCapabilities | null {
    return this.liveActAvatarOutput?.getAvatarCapabilities() ?? null;
  }

  /** True when the loaded model exposes a skinned skeleton for debug overlay. */
  hasLiveActSkeleton(): boolean {
    return this.liveActRigDebug.hasSkeleton();
  }

  /** Ephemeral viewport debug — not persisted (#333). */
  setLiveActRigDebugEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.liveActRigDebug.setEnabled(enabled);
  }

  /** Deformed mesh face anchor overlay — not persisted (#400). */
  setLiveActCharacterFaceDebugEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.liveActCharacterFaceDebug.setEnabled(enabled);
  }

  /** True when face-anchors.json loaded and bound for the current model. */
  hasLiveActCharacterFaceMapping(): boolean {
    return this.liveActCharacterFaceDebug.isMappingAvailable();
  }

  /** Read-only handle for app-layer canvas overlay (no Three.js leaks). */
  getLiveActCharacterFaceDebugHandle(): LiveActCharacterFaceDebugHandle {
    return this.liveActCharacterFaceDebug.getHandle();
  }

  /** Bound SagaTreeFaceAnchorsV1 for the current model (may be null). */
  getFaceAnchorsManifest(): SagaTreeFaceAnchorsManifestV1 | null {
    return this.liveActCharacterFaceDebug.getManifest();
  }

  /**
   * Session-local rebind for Face Mapping „Übernehmen“ — does not write disk/network.
   */
  bindFaceAnchorsManifestSession(manifest: SagaTreeFaceAnchorsManifestV1 | null): void {
    if (this.disposed) return;
    this.liveActCharacterFaceDebug.bindManifest(manifest);
  }

  /** Face Setup authoring: neutralize pose, suppress LiveAct drive, frame face frontal. */
  setFaceMappingAuthoringActive(active: boolean): void {
    if (this.disposed) return;
    this.faceMappingAuthoringActive = active;
    // Independent of LiveAct drive — cleanup must not unsuspend while authoring.
    this.faceMappingSuspendReason = active;
    this.syncAnimationSuspendReasons();
    if (active) {
      this.cameraTween = null;
      this.resetLiveActPose();
      this.resetFaceTrackingPose();
      this.setLiveActCharacterFaceDebugEnabled(false);
      this.setLiveActRigDebugEnabled(false);
      this.applyCameraFrame('face');
      // Zoom/pan allowed for precise placement; rotate stays off so marker drag wins.
      this.applyFaceMappingOrbitMode(false);
    } else {
      this.controls.enableRotate = true;
      this.controls.enabled = true;
      this.applyOrbitLimits(this.inspectMode ? 'inspect' : 'default');
    }
  }

  isFaceMappingAuthoringActive(): boolean {
    return this.faceMappingAuthoringActive;
  }

  /**
   * During Face Mapping: disable rotate always; disable zoom/pan only while dragging a marker.
   * Outside Face Mapping: toggles OrbitControls.enabled (legacy #420).
   */
  setOrbitControlsEnabled(enabled: boolean): void {
    if (this.disposed) return;
    if (this.faceMappingAuthoringActive) {
      this.applyFaceMappingOrbitMode(!enabled);
      return;
    }
    this.controls.enabled = enabled;
  }

  /**
   * Scroll-wheel zoom while the marker overlay owns pointer events.
   * Positive deltaY = zoom out, negative = zoom in (browser wheel convention).
   */
  dollyFaceMappingCamera(deltaY: number): void {
    if (this.disposed || !this.faceMappingAuthoringActive) return;
    if (!Number.isFinite(deltaY) || deltaY === 0) return;

    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = offset.length();
    if (!(distance > 1e-6)) return;

    // ~10% per 100px wheel notch; clamp to face-mapping limits.
    const factor = Math.exp(deltaY * 0.0015);
    const minD = 0.06;
    const maxD = 2.5;
    const next = Math.min(maxD, Math.max(minD, distance * factor));
    offset.multiplyScalar(next / distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  /**
   * Screen-space pan (CSS pixels). Drag up → look higher on the face (Stirn).
   * Moves camera + orbit target together so framing stays frontal.
   */
  panFaceMappingCamera(deltaXPx: number, deltaYPx: number): void {
    if (this.disposed || !this.faceMappingAuthoringActive) return;
    if (!Number.isFinite(deltaXPx) || !Number.isFinite(deltaYPx)) return;
    if (deltaXPx === 0 && deltaYPx === 0) return;

    const canvas = this.renderer.domElement;
    const height = Math.max(1, canvas.clientHeight);
    const distance = this.camera.position.distanceTo(this.controls.target);
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const worldPerPixel = (2 * Math.tan(fov / 2) * distance) / height;

    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    right.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    up.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();

    // Drag right → content moves right (camera left); drag up (negative deltaY) → look higher.
    const move = right
      .multiplyScalar(-deltaXPx * worldPerPixel)
      .addScaledVector(up, -deltaYPx * worldPerPixel);

    this.camera.position.add(move);
    this.controls.target.add(move);
    this.controls.update();
  }

  /** Face-mapping camera: zoom + pan, no rotate. `draggingMarker` freezes camera. */
  private applyFaceMappingOrbitMode(draggingMarker: boolean): void {
    this.controls.enabled = true;
    this.controls.enableRotate = false;
    this.controls.enableZoom = !draggingMarker;
    this.controls.enablePan = !draggingMarker;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 0.06;
    this.controls.maxDistance = 2.5;
    this.controls.minPolarAngle = 0.05;
    this.controls.maxPolarAngle = Math.PI - 0.05;
    this.controls.update();
  }

  /**
   * Shared Face Mapping world scale (Manual + Auto): interocular distance between
   * anatomical outer canthi in world space.
   *
   * Prefer evaluated draft bindings; else first allowlisted ray hits at canvas points
   * (Auto MediaPipe outer-eye samples). Returns null when scale cannot be measured.
   */
  resolveFaceMappingFaceWidthWorld(input?: {
    readonly leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
    readonly rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
    readonly leftOuterCanvas?: { readonly x: number; readonly y: number } | null;
    readonly rightOuterCanvas?: { readonly x: number; readonly y: number } | null;
  }): number | null {
    if (this.disposed || !this.currentRoot) return null;

    const leftBinding = input?.leftOuterBinding ?? null;
    const rightBinding = input?.rightOuterBinding ?? null;
    if (leftBinding && rightBinding) {
      const lp = this.evaluateFaceMappingBindingWorld(leftBinding, 'eyeLeftOuter');
      const rp = this.evaluateFaceMappingBindingWorld(rightBinding, 'eyeRightOuter');
      const fromBindings = computeFaceMappingFaceWidthWorld(lp, rp);
      if (fromBindings != null) return fromBindings;
    }

    const leftCanvas = input?.leftOuterCanvas ?? null;
    const rightCanvas = input?.rightOuterCanvas ?? null;
    if (leftCanvas && rightCanvas) {
      const lHits = this.listFaceMappingRaycastCandidatesAtCanvas(leftCanvas.x, leftCanvas.y);
      const rHits = this.listFaceMappingRaycastCandidatesAtCanvas(rightCanvas.x, rightCanvas.y);
      const lp = lHits[0]?.worldPoint ?? null;
      const rp = rHits[0]?.worldPoint ?? null;
      return computeFaceMappingFaceWidthWorld(lp, rp);
    }

    return null;
  }

  /**
   * Raycast canvas-local pointer to a triangle binding on allowlisted avatar meshes.
   * Manual Mapping: same screen ray → scale-aware strict surface select (no screen-snap,
   * no expanded pass). When `anchorId` is omitted, falls back to nearest hit (legacy).
   */
  raycastFaceMappingAtCanvas(
    canvasX: number,
    canvasY: number,
    options?: {
      readonly anchorId?: SagaTreeFaceAnchorId;
      readonly faceWidthWorld?: number | null;
      /** Draft outer-eye bindings used when faceWidthWorld is omitted. */
      readonly leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
      readonly rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
    },
  ): FaceMappingRaycastHitV1 | null {
    if (this.disposed || !this.currentRoot) return null;
    const canvas = this.renderer.domElement;
    const width = Math.max(1, Math.round(canvas.clientWidth));
    const height = Math.max(1, Math.round(canvas.clientHeight));
    const anchorId = options?.anchorId;
    const faceWidthWorld =
      options?.faceWidthWorld !== undefined
        ? options.faceWidthWorld
        : this.resolveFaceMappingFaceWidthWorld({
            leftOuterBinding: options?.leftOuterBinding,
            rightOuterBinding: options?.rightOuterBinding,
          });
    return raycastFaceMappingPointer({
      camera: this.camera,
      root: this.currentRoot,
      canvasWidth: width,
      canvasHeight: height,
      canvasX,
      canvasY,
      selectCandidate: anchorId
        ? (candidates) => {
            const selection = selectFaceMappingSurfaceAwareCandidate(
              candidates.map((c) => ({
                order: c.order,
                distance: c.distance,
                nodeIdentity: c.nodeIdentity,
              })),
              anchorId,
              {
                faceWidthWorld,
                allowSameRayExpandedDepth: false,
              },
            );
            if (selection.selectedIndex == null) return null;
            return candidates[selection.selectedIndex] ?? null;
          }
        : undefined,
    });
  }

  /** Ordered allowlisted hits for Auto surface-aware selection (#421). */
  listFaceMappingRaycastCandidatesAtCanvas(
    canvasX: number,
    canvasY: number,
  ): FaceMappingRaycastCandidateV1[] {
    if (this.disposed || !this.currentRoot) return [];
    const canvas = this.renderer.domElement;
    const width = Math.max(1, Math.round(canvas.clientWidth));
    const height = Math.max(1, Math.round(canvas.clientHeight));
    return listFaceMappingRaycastCandidates({
      camera: this.camera,
      root: this.currentRoot,
      canvasWidth: width,
      canvasHeight: height,
      canvasX,
      canvasY,
    });
  }

  /** Project world point to canvas CSS pixels (null if behind camera). */
  projectWorldToFaceMappingCanvas(
    x: number,
    y: number,
    z: number,
  ): { x: number; y: number } | null {
    if (this.disposed) return null;
    const canvas = this.renderer.domElement;
    const width = Math.max(1, Math.round(canvas.clientWidth));
    const height = Math.max(1, Math.round(canvas.clientHeight));
    this.faceMappingProjectScratch.set(x, y, z).project(this.camera);
    if (
      !Number.isFinite(this.faceMappingProjectScratch.x) ||
      !Number.isFinite(this.faceMappingProjectScratch.y)
    ) {
      return null;
    }
    if (this.faceMappingProjectScratch.z > 1) return null;
    return {
      x: (this.faceMappingProjectScratch.x * 0.5 + 0.5) * width,
      y: (-this.faceMappingProjectScratch.y * 0.5 + 0.5) * height,
    };
  }

  /** Evaluate a draft binding to world coordinates (null if unavailable). */
  evaluateFaceMappingBindingWorld(
    binding: SagaTreeFaceAnchorTriangleBinding,
    anchorId: SagaTreeFaceAnchorId = 'noseTip',
  ): { x: number; y: number; z: number } | null {
    if (this.disposed || !this.currentRoot) return null;
    const index = buildFaceAnchorNodeIndex(this.currentRoot);
    const result = evaluateFaceAnchorWorldPosition(index, anchorId, binding);
    if (result.status !== 'available') return null;
    return { x: result.x, y: result.y, z: result.z };
  }

  getFaceMappingCanvasElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * Shared camera/pose state for Auto Mapping capture + GT screen freeze (#421).
   * Keeps reference and proposal projections on the same face frame.
   */
  applyFaceMappingAutoCameraState(): void {
    if (this.disposed) return;
    this.resetLiveActPose();
    this.resetFaceTrackingPose();
    this.applyCameraFrame('face');
    this.controls.update();
  }

  /**
   * Run fn with face-mapping-excluded equipment hidden and masked base surfaces revealed.
   * Nestable: visibility is restored only when the outermost scope exits (always in finally).
   * Use around MediaPipe capture AND subsequent Auto raycasts so 2D detection and 3D binding
   * see the same uncovered base face.
   */
  withFaceMappingBaseFaceCapture<T>(fn: () => T): T {
    this.beginFaceMappingBaseFaceCaptureScope();
    try {
      return fn();
    } finally {
      this.endFaceMappingBaseFaceCaptureScope();
    }
  }

  private beginFaceMappingBaseFaceCaptureScope(): void {
    if (this.faceMappingBaseFaceCaptureDepth === 0) {
      if (!this.currentRoot || this.disposed) {
        this.faceMappingBaseFaceCaptureRestore = () => undefined;
      } else {
        const restoreRigid = this.rigidEquipmentRuntime.beginFaceMappingBaseFaceCapture();
        const restoreSkinned = this.skinnedWearableRuntime.beginFaceMappingBaseFaceCapture();
        const restoreModular = this.modularTraitsRuntime.beginFaceMappingBaseFaceCapture();
        const restoreExcludedMarkers = this.beginFaceMappingExcludedMarkerCapture(this.currentRoot);
        this.faceMappingBaseFaceCaptureRestore = () => {
          restoreExcludedMarkers();
          restoreModular();
          restoreSkinned();
          restoreRigid();
        };
      }
    }
    this.faceMappingBaseFaceCaptureDepth += 1;
  }

  private endFaceMappingBaseFaceCaptureScope(): void {
    this.faceMappingBaseFaceCaptureDepth = Math.max(0, this.faceMappingBaseFaceCaptureDepth - 1);
    if (this.faceMappingBaseFaceCaptureDepth === 0 && this.faceMappingBaseFaceCaptureRestore) {
      const restore = this.faceMappingBaseFaceCaptureRestore;
      this.faceMappingBaseFaceCaptureRestore = null;
      restore();
    }
  }

  /**
   * Deterministic frontal capture for Auto Mapping (#421).
   * Neutral pose + face camera frame; returns a 2D canvas copy (no upload/persist).
   * CSS size matches Manual Mapping raycast coordinates.
   *
   * Opens a nestable base-face visibility scope for the render. Prefer wrapping the full
   * Auto Mapping capture+raycast flow in `withFaceMappingBaseFaceCapture` so raycasts still
   * see the uncovered face after this method returns.
   */
  captureFaceMappingAutoFrame(): {
    image: HTMLCanvasElement;
    canvasWidth: number;
    canvasHeight: number;
  } | null {
    if (this.disposed || !this.currentRoot) return null;

    return this.withFaceMappingBaseFaceCapture(() => {
      this.applyFaceMappingAutoCameraState();
      this.renderer.render(this.scene, this.camera);

      const src = this.renderer.domElement;
      const canvasWidth = Math.max(1, Math.round(src.clientWidth));
      const canvasHeight = Math.max(1, Math.round(src.clientHeight));
      if (!(src.width > 0) || !(src.height > 0)) return null;

      const image = document.createElement('canvas');
      image.width = src.width;
      image.height = src.height;
      const ctx = image.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(src, 0, 0);
      return { image, canvasWidth, canvasHeight };
    });
  }

  /**
   * Hide objects explicitly marked sagatreeExcludeFaceMapping for one capture frame.
   * Complements rigid/skinned runtime groups (same exclude contract as raycast).
   */
  private beginFaceMappingExcludedMarkerCapture(root: THREE.Object3D): () => void {
    const hide: THREE.Object3D[] = [];
    root.traverse((obj) => {
      if (obj.userData?.sagatreeExcludeFaceMapping === true) {
        hide.push(obj);
      }
    });
    if (hide.length === 0) {
      return () => undefined;
    }
    return beginFaceMappingBaseFaceCaptureVisibility({ hide, reveal: [] });
  }

  /**
   * Apply local face-tracking drive (#12) onto head bone + facial weights.
   * Ephemeral only — never written into appearance.avatar.
   */
  applyFaceTrackingDrive(drive: FaceTrackingDrive): void {
    if (this.disposed || this.faceMappingAuthoringActive) return;
    if (typeof performance !== 'undefined') {
      this.lastFaceTrackingDriveAt = performance.now();
    }
    if (this.headBone) {
      this.headScratchEuler.set(drive.head.pitch, drive.head.yaw, drive.head.roll, 'YXZ');
      this.headScratchQuaternion.setFromEuler(this.headScratchEuler);
      this.headBone.quaternion.copy(this.headRestQuaternion).multiply(this.headScratchQuaternion);
    }
    const lookAt = this.currentVrm?.lookAt;
    if (lookAt) {
      this.eyeLookTarget.set(
        drive.eyeLookX * 0.35,
        1.55 + drive.eyeLookY * 0.2,
        1.2,
      );
      lookAt.lookAt(this.eyeLookTarget);
    }
    const batch: Partial<Record<FacialCanonicalKey, number>> = {};
    for (const [key, weight] of Object.entries(drive.facialWeights)) {
      batch[key as FacialCanonicalKey] = weight ?? 0;
    }
    this.facialRuntime.applyWeightsBatch(batch);
  }

  resetFaceTrackingPose(): void {
    if (this.headBone) {
      this.headBone.quaternion.copy(this.headRestQuaternion);
    }
    this.facialRuntime.resetToNeutral();
  }

  resetLiveActPose(): void {
    this.liveActAvatarOutput?.resetLiveActPose();
  }

  /** True when a model is loaded and can be snapshotted. */
  isPortraitReady(): boolean {
    return !this.disposed && Boolean(this.currentRoot);
  }

  isInspectMode(): boolean {
    return this.inspectMode;
  }

  /**
   * Inspect mode: pan + closer zoom so users can look at face, shoes, etc.
   * Default mode keeps the locked full-body orbit from launch.
   */
  setInspectMode(enabled: boolean): void {
    if (this.disposed) return;
    this.inspectMode = enabled;
    this.applyOrbitLimits(enabled ? 'inspect' : 'default');
    this.controls.update();
  }

  /** Jump orbit target to a body region; close frames auto-enable inspect. */
  applyCameraFrame(frame: AvatarCameraFrameId): void {
    if (this.disposed || !this.currentRoot) return;
    this.cameraTween = null;
    if (frame === 'face' || frame === 'feet' || frame === 'portrait') {
      this.setInspectMode(true);
    }
    this.onCameraFrameChange?.(frame, this.inspectMode);
    if (frame === 'full') {
      this.fitCamera();
      return;
    }
    if (frame === 'portrait') {
      this.fitPortraitCamera();
      return;
    }
    if (frame === 'face') {
      this.fitRegionCamera({
        bandMin: 0.78,
        bandMax: 1,
        heightScale: 0.55,
        preferBone: this.headBone,
        boneYBias: -0.04,
      });
      return;
    }
    this.fitRegionCamera({
      bandMin: 0,
      bandMax: 0.18,
      heightScale: 0.5,
      preferBone: this.leftFootBone ?? this.rightFootBone,
      boneYBias: 0.06,
    });
  }

  /** Exit inspect limits and restore full-body framing. */
  resetCamera(): void {
    if (this.disposed) return;
    this.cameraTween = null;
    this.setInspectMode(false);
    this.onCameraFrameChange?.('full', false);
    this.fitCamera();
  }

  /**
   * Portrait capture — same renderer/style path as live preview.
   * Temporarily frames head + upper torso, then restores the live camera.
   */
  capturePortraitDataUrl(): string {
    this.cameraTween = null;
    const prevTarget = this.controls.target.clone();
    const prevPosition = this.camera.position.clone();
    const prevNear = this.camera.near;
    const prevFar = this.camera.far;
    const prevMinDistance = this.controls.minDistance;
    try {
      this.controls.minDistance = 0.2;
      this.fitPortraitCamera();
      return this.liveActCharacterFaceDebug.runWithoutSampling(() =>
        this.liveActRigDebug.runWithoutHelper(() => {
          this.renderNow();
          return capturePortraitFromRenderer(this.renderer);
        }),
      );
    } finally {
      this.controls.minDistance = prevMinDistance;
      this.controls.target.copy(prevTarget);
      this.camera.position.copy(prevPosition);
      this.camera.near = prevNear;
      this.camera.far = prevFar;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.renderNow();
    }
  }

  applyAppearance(avatar: CharacterAvatarDto, manifest: AvatarAssetManifest): void {
    if (this.disposed) return;
    this.currentAvatar = avatar;
    this.currentManifest = manifest;
    if (this.isModelLoading) return;
    this.syncCharacterFaceAnchors(avatar);
    const root = this.currentRoot;
    if (!root) return;

    const base: BaseTraitSelection = {
      head: avatar.traits.head,
      ears: avatar.traits.ears,
      hair: avatar.traits.hair,
      clothing: avatar.traits.clothing,
      accessory: avatar.traits.accessory,
    };
    const effective = resolveEffectiveTraits(base, this.runtimeOverlays);
    const hairHidden =
      effective.hiddenGroups.includes('hair') || effective.traits.hair === 'bald';

    this.syncModelContainerScale();

    const clothingColor = clothingTint(effective.traits.clothing ?? avatar.traits.clothing);
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const semanticName = `${object.name}`.toLowerCase();
      if (includesHint(semanticName, manifest.materialHints.hair)) {
        object.visible = !hairHidden;
      }
    });

    // Always restore load-time baseline before (re)applying profile — keeps toggle + re-tint stable.
    const allSnapshots = this.getAllMaterialStyleSnapshots();
    if (allSnapshots.length > 0) {
      restoreMaterialStyleSnapshots(allSnapshots);
    }

    const isFirstPartyMaster = this.loadedModelIsFirstPartyMaster;
    const isImportModel = Boolean(avatar.model_url) && !isFirstPartyMaster;
    if (this.mtoonStyleEnabled) {
      applyMtoonProfileToScene(this.scene, this.styleLights, this.styleProfile);
      const compat = applyMtoonProfileToModel({
        root,
        profile: this.styleProfile,
        isImportModel,
        colors: {
          skin: avatar.colors.skin,
          hair: avatar.colors.hair,
          clothing: clothingColor,
          eyes: avatar.colors.eyes,
        },
      });
      this.styleCompatibility = isFirstPartyMaster ? { ...compat, noticeDe: null } : compat;
      // Preserve active CC-02 studio lighting rig instead of snapping back to static MToon lights.
      this.applyLightingRig(this.lightingMode);
    } else {
      applyNeutralPreviewLights(this.scene, this.styleLights);
      if (this.lightingMode !== 'daylight') {
        this.applyLightingRig(this.lightingMode);
      }
      this.styleCompatibility = {
        path: 'pbr-fallback',
        noticeDe: null,
      };
    }

    // CC-02: Apply real-time Canvas2D skin/eye/hair creator style on top of baseline materials.
    // Force re-apply after restoreMaterialStyleSnapshots so cached dirty keys don't skip re-binding.
    if (isFirstPartyMaster) {
      const creatorStyle: AvatarCreatorStyleV1 = validateAvatarCreatorStyle(avatar.creator_style);
      this.creatorShaderRuntime.invalidateDirtyKeys();
      this.creatorShaderRuntime.applyStyle({
        style: creatorStyle,
        skinColorHex: avatar.colors.skin || '#F5E6D3',
        hairColorHex: avatar.colors.hair || '#231D1A',
        age: this.pendingMorph?.age ?? avatar.morph?.age ?? 0,
      });
    } else {
      this.creatorShaderRuntime.unbind();
    }
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      equippedArmorOutfitId: this.equippedArmorOutfitId,
      enabled: isFirstPartyMaster,
    });
    this.applyViewportOutfitVisibility();
  }

  renderNow(): void {
    if (this.disposed) return;
    this.resize();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Apply morph contract values, optional `sd_age` (0..1), and active `sd_species_<id>`
   * across all child meshes (`Body_Base`, `Underwear_Base`, `Orc_Tusks`, etc.) without reloading.
   * Supports both bipolar pairs (`sd_*_<key>` + `sd_*_<key>_neg`) and legacy single targets.
   */
  applyMorphState(
    morph: {
      body: Readonly<Record<string, number>>;
      face: Readonly<Record<string, number>>;
      age?: number;
    },
    speciesId?: string | null,
  ): void {
    if (this.disposed) return;
    this.pendingMorph = morph;
    const prevSpecies = this.currentSpeciesId;
    if (speciesId !== undefined) {
      this.currentSpeciesId = speciesId ? speciesId.trim().toLowerCase() : null;
    }
    if (this.isModelLoading) return;
    const root = this.currentRoot;
    if (!root) return;
    const speciesChanged =
      prevSpecies !== this.currentSpeciesId || this.lastFramedSpeciesId !== this.currentSpeciesId;

    const bipolar = new Map<string, number>();
    for (const [key, value] of Object.entries(morph.body)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        bipolar.set(`sd_body_${key}`, Math.max(-1, Math.min(1, value)));
      }
    }
    for (const [key, value] of Object.entries(morph.face)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        bipolar.set(`sd_face_${key}`, Math.max(-1, Math.min(1, value)));
      }
    }
    const ageWeight =
      typeof morph.age === 'number' && Number.isFinite(morph.age)
        ? Math.max(0, Math.min(1, morph.age))
        : 0;
    const activeSpeciesTarget =
      this.currentSpeciesId && this.currentSpeciesId !== 'human'
        ? `sd_species_${this.currentSpeciesId}`
        : null;
    // CC-02: Hoist 3-face morph triangle weights once outside `root.traverse`.
    const presetWeights = resolveFacePresetTargetWeights(
      this.currentAvatar?.creator_style?.faceTriangle,
    );

    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (isInsideCc03Subtree(object)) return;
      if (object.name === 'Orc_Tusks' || object.name.startsWith('Orc_Tusks')) {
        object.visible = activeSpeciesTarget === 'sd_species_orc';
      }
      const dictionary = object.morphTargetDictionary;
      const influences = object.morphTargetInfluences;
      if (!dictionary || !influences) return;

      // Reset omitted sd_body_* / sd_face_* keys so prior non-zero values never stick.
      for (const name of Object.keys(dictionary)) {
        if (
          (name.startsWith('sd_body_') || name.startsWith('sd_face_')) &&
          !name.startsWith('sd_face_preset_') &&
          !name.endsWith('_neg')
        ) {
          const val = bipolar.get(name) ?? 0;
          const negName = `${name}_neg`;
          const hasNeg = Object.prototype.hasOwnProperty.call(dictionary, negName);
          const posIdx = dictionary[name];
          if (hasNeg) {
            const negIdx = dictionary[negName];
            if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < influences.length) {
              influences[posIdx] = Math.max(0, val);
            }
            if (typeof negIdx === 'number' && negIdx >= 0 && negIdx < influences.length) {
              influences[negIdx] = Math.max(0, -val);
            }
          } else if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < influences.length) {
            // Single-target morph fallback: keep neutral 0 at 0 (no spurious 50% baseline deform).
            influences[posIdx] = Math.max(0, val);
          }
        }
      }

      if (Object.prototype.hasOwnProperty.call(dictionary, 'sd_age')) {
        const ageIdx = dictionary.sd_age;
        if (typeof ageIdx === 'number' && ageIdx >= 0 && ageIdx < influences.length) {
          influences[ageIdx] = ageWeight;
        }
      }

      for (const name of Object.keys(dictionary)) {
        if (!name.startsWith('sd_species_')) continue;
        const spIdx = dictionary[name];
        if (typeof spIdx === 'number' && spIdx >= 0 && spIdx < influences.length) {
          influences[spIdx] = activeSpeciesTarget === name ? 1 : 0;
        }
      }

      // CC-02: 3-face morph triangle weights -> `sd_face_preset_0..7`
      for (const [targetName, weight] of Object.entries(presetWeights)) {
        if (!Object.prototype.hasOwnProperty.call(dictionary, targetName)) continue;
        const pIdx = dictionary[targetName];
        if (typeof pIdx === 'number' && pIdx >= 0 && pIdx < influences.length) {
          influences[pIdx] = Math.max(0, Math.min(1, weight));
        }
      }
    });

    this.modularTraitsRuntime.syncMorphState(morph, this.currentSpeciesId);
    this.syncModelContainerScale();

    if (speciesChanged && !this.inspectMode && !this.faceMappingAuthoringActive) {
      this.lastFramedSpeciesId = this.currentSpeciesId;
      this.fitCamera();
    }
  }

  private fitCamera(): void {
    if (!this.currentRoot) return;
    this.cameraTween = null;
    this.modelContainer.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(this.modelContainer);
    if (bounds.isEmpty()) return;

    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    // modelContainer already applies uniform species stature scale, so bounds.size.y is exact!
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const distance = Math.max(1.4, (size.y * 0.62) / Math.tan(verticalFov / 2));
    this.controls.target.set(center.x, center.y * 0.96, center.z);
    this.camera.position.set(center.x, center.y * 0.98, center.z + distance * 1.1);
    this.camera.near = Math.max(0.01, distance / 100);
    this.camera.far = Math.max(30, distance * 8);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /**
   * Frame head + upper torso for portrait snapshots (Meshy/import and manual generate).
   * Prefers VRM head bone when present; otherwise uses the top ~55% of the model AABB.
   */
  private fitPortraitCamera(): void {
    this.fitRegionCamera({
      bandMin: 0.45,
      bandMax: 1,
      heightScale: 0.72,
      preferBone: this.headBone,
      boneYBias: -0.18,
      minDistance: 0.85,
    });
  }

  private fitRegionCamera(options: {
    bandMin: number;
    bandMax: number;
    heightScale: number;
    preferBone: THREE.Object3D | null;
    boneYBias: number;
    minDistance?: number;
  }): void {
    if (!this.currentRoot) return;
    this.modelContainer.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(this.modelContainer);
    if (bounds.isEmpty()) return;

    const size = bounds.getSize(new THREE.Vector3());
    const fullCenter = bounds.getCenter(new THREE.Vector3());
    const regionMinY = bounds.min.y + size.y * options.bandMin;
    const regionMaxY = bounds.min.y + size.y * options.bandMax;
    const regionHeight = Math.max(0.2, regionMaxY - regionMinY);
    const center = new THREE.Vector3(fullCenter.x, (regionMinY + regionMaxY) / 2, fullCenter.z);

    if (options.preferBone) {
      const boneWorld = new THREE.Vector3();
      options.preferBone.getWorldPosition(boneWorld);
      center.x = boneWorld.x;
      center.z = boneWorld.z;
      center.y = boneWorld.y + regionHeight * options.boneYBias;
    }

    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const distance = Math.max(
      options.minDistance ?? 0.45,
      (regionHeight * options.heightScale) / Math.tan(verticalFov / 2),
    );
    this.controls.target.copy(center);
    this.camera.position.set(center.x, center.y + regionHeight * 0.02, center.z + distance);
    this.camera.near = Math.max(0.01, distance / 100);
    this.camera.far = Math.max(30, distance * 8);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  private applyOrbitLimits(mode: 'default' | 'inspect'): void {
    if (mode === 'inspect') {
      this.controls.enablePan = true;
      this.controls.screenSpacePanning = true;
      this.controls.minDistance = 0.35;
      this.controls.maxDistance = 8;
      this.controls.minPolarAngle = 0.08;
      this.controls.maxPolarAngle = Math.PI - 0.08;
      return;
    }
    this.controls.enablePan = false;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 7;
    this.controls.minPolarAngle = Math.PI * 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.72;
  }

  private resize(): void {
    const canvas = this.renderer.domElement;
    const width = Math.max(1, Math.round(canvas.clientWidth));
    const height = Math.max(1, Math.round(canvas.clientHeight));
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const targetWidth = Math.round(width * pixelRatio);
    const targetHeight = Math.round(height * pixelRatio);
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      this.renderer.setPixelRatio(pixelRatio);
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Rebinds character anchors whenever `avatar.face_anchors` changes for the loaded model
   * (e.g. hydration of a draft whose model URL/manifest stayed the same).
   */
  private syncCharacterFaceAnchors(avatar: CharacterAvatarDto, force = false): void {
    const modelUrl = this.faceAnchorsModelUrl;
    if (!modelUrl) return;
    const override = avatar.face_anchors ?? null;
    if (!force && override === this.faceAnchorsOverrideSource) return;
    this.faceAnchorsOverrideSource = override;
    void this.loadFaceAnchorsManifestForModel(modelUrl, override);
  }

  private async loadFaceAnchorsManifestForModel(
    modelUrl: string,
    characterOverride: SagaTreeFaceAnchorsManifestV1 | null = null,
  ): Promise<void> {
    const token = ++this.faceAnchorManifestLoadToken;
    // Character-persisted anchors win over asset sidecar (#persist).
    if (characterOverride) {
      const parsed = parseFaceAnchorsManifestV1(characterOverride);
      if (parsed.ok && token === this.faceAnchorManifestLoadToken) {
        this.liveActCharacterFaceDebug.bindManifest(parsed.manifest);
        return;
      }
    }
    this.liveActCharacterFaceDebug.bindManifest(null);
    const candidates = listFaceAnchorsManifestUrlCandidates(modelUrl);
    if (!candidates.length) return;
    for (const manifestUrl of candidates) {
      try {
        const response = await fetch(manifestUrl);
        if (!response.ok || token !== this.faceAnchorManifestLoadToken) continue;
        const payload: unknown = await response.json();
        if (token !== this.faceAnchorManifestLoadToken) return;
        const parsed = parseFaceAnchorsManifestV1(payload);
        if (parsed.ok) {
          this.liveActCharacterFaceDebug.bindManifest(parsed.manifest);
          return;
        }
      } catch {
        // Try next candidate — mapping stays unavailable if all fail (#400).
      }
    }
  }

  private bindHumanoidBones(
    vrm: VRM | undefined,
    rigAnalysis: AvatarRigAnalysisResult | undefined,
  ): void {
    this.headBone = null;
    this.leftFootBone = null;
    this.rightFootBone = null;
    const humanoid = vrm?.humanoid as
      | {
          getNormalizedBoneNode?: (name: string) => THREE.Object3D | null;
          getRawBoneNode?: (name: string) => THREE.Object3D | null;
        }
      | undefined;
    if (humanoid) {
      const pick = (name: string): THREE.Object3D | null =>
        humanoid.getNormalizedBoneNode?.(name) ?? humanoid.getRawBoneNode?.(name) ?? null;
      const head = pick('head');
      if (head) {
        this.headBone = head;
        this.headRestQuaternion.copy(head.quaternion);
      }
      this.leftFootBone = pick('leftFoot') ?? pick('leftToes');
      this.rightFootBone = pick('rightFoot') ?? pick('rightToes');
      return;
    }

    const headBoneName = rigAnalysis?.rig.bones.head;
    if (headBoneName && this.currentRoot) {
      const head = this.currentRoot.getObjectByName(headBoneName);
      if (head) {
        this.headBone = head;
        this.headRestQuaternion.copy(head.quaternion);
      }
    }
  }

  private rebuildLiveActAvatarOutput(): void {
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = null;
    if (!this.currentRoot) return;
    this.liveActAvatarOutput = createLiveActAvatarOutput({
      root: this.currentRoot,
      vrm: this.currentVrm,
      headBone: this.headBone,
      headRestQuaternion: this.headRestQuaternion,
      headScratchEuler: this.headScratchEuler,
      headScratchQuaternion: this.headScratchQuaternion,
    });
  }

  private removeCurrentModel(): void {
    this.animationRuntime.stopAll();
    this.idlePoseRuntime.unbind();
    this.modularTraitsRuntime.unbind();
    this.creatorShaderRuntime.unbind();
    this.cameraTween = null;
    this.facialRuntime.resetToNeutral();
    this.liveActRigDebug.bindModelRoot(null);
    this.faceAnchorManifestLoadToken += 1;
    this.faceAnchorsModelUrl = null;
    this.faceAnchorsOverrideSource = null;
    this.liveActCharacterFaceDebug.bindModelRoot(null);
    this.liveActCharacterFaceDebug.bindManifest(null);
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = null;
    this.headBone = null;
    this.leftFootBone = null;
    this.rightFootBone = null;
    this.materialStyleSnapshots = [];
    this.cc03MaterialSnapshots.clear();
    this.hasNativeHeightMorph = false;
    this.hasNativeBuildMorph = false;
    this.loadedModelIsFirstPartyMaster = false;
    this.pendingMorph = null;
    this.currentSpeciesId = null;
    this.lastFramedSpeciesId = null;
    this.lastRigAnalysis = undefined;
    this.onRigAnalysis?.(null);
    this.rigidEquipmentRuntime.bindAvatar(null, null);
    this.skinnedWearableRuntime.bindAvatar(null, null);
    if (!this.currentRoot) return;
    this.modelContainer.remove(this.currentRoot);
    VRMUtils.deepDispose(this.currentRoot);
    this.currentRoot = undefined;
    this.currentVrm = undefined;
    this.modelContainer.scale.set(1, 1, 1);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadVersion += 1;
    this.loadAbortController?.abort();
    this.loadAbortController = null;
    this.renderer.setAnimationLoop(null);
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();
    this.animationRuntime.dispose();
    this.idlePoseRuntime.dispose();
    this.modularTraitsRuntime.dispose();
    this.creatorShaderRuntime.dispose();
    this.facialRuntime.dispose();
    this.rigidEquipmentRuntime.dispose();
    this.skinnedWearableRuntime.dispose();
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = null;
    this.liveActRigDebug.dispose();
    this.liveActCharacterFaceDebug.dispose();
    this.traitLifecycle.dispose();
    this.runtimeOverlays = [];
    this.headBone = null;
    this.removeCurrentModel();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      for (const material of materialsOf(object)) material.dispose();
    });
    if (this.styleLights) {
      this.styleLights.hemisphere.dispose();
      this.styleLights.key.dispose();
      this.styleLights.fill.dispose();
      this.styleLights.rim.dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
