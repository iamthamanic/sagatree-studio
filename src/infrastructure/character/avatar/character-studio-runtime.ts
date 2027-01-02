/**
 * character-studio-runtime — Three.js / VRM avatar runtime (no React).
 * Location: src/infrastructure/character/avatar/character-studio-runtime.ts
 */
import * as THREE from 'three';
import { createSolavisRenderer, stepSolavisClampedDelta, type SolavisEngine, type SolavisQualityTier } from '../../solavis-engine';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { resolveEffectiveAvatarPiercings, resolveEffectiveTraits, validateAvatarCreatorStyle, type AvatarEquipmentVisual, type AvatarIdlePoseId, type AvatarLightingModeId, type AvatarRigAnalysisResult, type AvatarTraitGroupId, type AvatarViewportOutfitMode, type RuntimeTraitOverlay } from '../../../domains/character/avatar';
import { AvatarCreatorShaderRuntime } from './avatar-creator-shader-runtime';
import { extractMuscleWeightsFromBody, inferMasterVariantFromUrl } from './avatar-creator-shader-muscle';
import { AvatarIdlePoseRuntime } from './avatar-idle-pose-runtime'; import { CharacterStudioSolavisActorsBridge } from './character-studio-solavis-actors'; import { AvatarPiercingRuntime } from './avatar-piercing-runtime';
import { AvatarClothPhysicsRuntime } from './avatar-cloth-physics-runtime';
import { CharacterStudioPostFx } from './character-studio-postfx'; import { CharacterStudioSolavisLookController } from './character-studio-solavis-look';
import { AvatarModularTraitsRuntime, type ModularTraitLoadStateEvent } from './avatar-modular-traits-runtime';
import { resolveModularBodyVariantFromModelUrl } from './trait-asset-allowlist';
import { normalizeAvatarModelUrl } from '../../../domains/character/use-cases/avatar-presets';
import type { CharacterAvatarDto } from '../../../domains/character/domain/character.entity';
import type { AvatarAssetManifest } from './avatar-asset-manifests';
import { createTraitLifecycleThreeAdapter, type TraitLifecycleThreeAdapter } from './trait-lifecycle-three-adapter';
import { analyzeAvatarRigFromObject3D } from './rig-analyzer';
import { applyMtoonProfileToModel, applyMtoonProfileToRenderer, applyMtoonProfileToScene, applyNeutralPreviewLights, captureMaterialStyleSnapshots, capturePortraitFromRenderer, createMtoonStyleLights, restoreMaterialStyleSnapshots, type MaterialStyleSnapshot, type MtoonStyleLights } from './mtoon-style-applier';
import { createSagaTreeMToonProfileV1, type MtoonStyleCompatibility, type SagaTreeMToonProfileV1 } from '../../../domains/character/avatar/mtoon-profile';
import { AvatarAnimationRuntime, type AvatarAnimationRuntimeState } from './avatar-animation-runtime';
import type { AvatarAnimationActionId } from '../../../domains/character/avatar/animation-contract';
import { AvatarFacialRuntime, type AvatarFacialRuntimeState } from './avatar-facial-runtime';
import type { FacialCanonicalKey } from '../../../domains/character/avatar/facial-contract';
import type { LookExecutionMode, LookProfileVersion } from '../../../domains/look/types';
import { createLookRuntime, type LookRuntime } from '../../look/look-runtime';
import type { LookRuntimeApplyResult } from '../../look/look-runtime-types';
import type { FaceTrackingDrive } from '../../../domains/character/avatar/face-tracking-contract';
import type { LiveActAvatarCapabilities } from '../../../domains/character/liveact';
import { createLiveActAvatarOutput, type LiveActAvatarOutput } from '../liveact/liveact-avatar-output';
import { createLiveActRigDebugController, type LiveActRigDebugController } from '../liveact/liveact-rig-debug';
import {
  createLiveActCharacterFaceDebugController,
  type LiveActCharacterFaceDebugController,
  type LiveActCharacterFaceDebugHandle,
} from '../liveact/liveact-character-face-debug';
import type {
  SagaTreeFaceAnchorId,
  SagaTreeFaceAnchorTriangleBinding,
  SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar/face-anchor-contract';
import type { FaceMappingRaycastCandidateV1, FaceMappingRaycastHitV1 } from './face-mapping-raycast';
import { applyShowcaseMaterialsToRoot, resolveShowcaseTierForStudio, restoreShowcaseMaterialsFromRoot } from './avatar-showcase-materials';
import { AvatarRigidEquipmentRuntime, type ResolveRigidEquipmentUrl } from './avatar-rigid-equipment-runtime';
import { AvatarSkinnedWearableRuntime, type ResolveSkinnedWearableUrl } from './avatar-skinned-wearable-runtime';
import { applyMorphStateToRoot, hideOrcTusksIfNonOrc, applyStudioLookProfileHelper, applyViewportOutfitVisibilityToRoot, assertAvatarModelResponseIsNotHtml, AvatarModelPrecheckError, clothingTint, computeAvatarStatureScale, getSpeciesStatureScale, fetchAndPrepareAvatarModel, includesHint, isAbortError, isFirstPartyMasterModelUrl, resolveHumanoidBones } from './character-studio-model-helpers';
import { applyStudioLightingRig, createStudioFloorAndRing, StudioEnvironmentIblManager } from './character-studio-lighting';
import { applyFaceMappingOrbitLimits, applyStudioOrbitLimits, dollyCameraForFaceMapping, fitFullBodyCamera, fitRegionCamera, panCameraForFaceMapping, resizeStudioRenderer, type AvatarCameraFrameId } from './character-studio-camera';
import { beginExcludedMarkerCapture, captureCanvasFrameFromRenderer, evaluateBindingWorld, fetchFaceAnchorsManifestForModel, listRaycastCandidatesAtCanvas, projectWorldPointToCanvas, raycastFaceMappingAtCanvasHelper, resolveFaceWidthWorldHelper } from './character-studio-face-mapping';
import { applyFaceTrackingDriveHelper, applyStudioCameraFrameHelper, attachStudioContextLossHandlers, disposeStudioSceneResources, emptyLookApplyResult, isLookApplySupported, renderStudioFrame, restorePbrNeutralLookHelper, stepCameraTween, withPreservedPortraitCamera } from './character-studio-scene-ops';

export type { LiveActCharacterFaceDebugHandle, FaceMappingRaycastHitV1, AvatarCameraFrameId };

export type AvatarRuntimeState =
  | { status: 'loading'; message: string }
  | { status: 'ready'; message: string }
  | { status: 'error'; message: string };

type RuntimeStateListener = (state: AvatarRuntimeState) => void;
type RigAnalysisListener = (analysis: AvatarRigAnalysisResult | null) => void;
type AnimationStateListener = (state: AvatarAnimationRuntimeState) => void;
type FacialStateListener = (state: AvatarFacialRuntimeState) => void;
type MorphInput = { body: Readonly<Record<string, number>>; face: Readonly<Record<string, number>>; age?: number; ageYears?: number; heightMeters?: number };
type OuterBindings = {
  readonly leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  readonly rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
};

export class CharacterStudioRuntime {
  private readonly solavisEngine: SolavisEngine;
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
  private pendingMorph: MorphInput | null = null;
  private loadedModelIsFirstPartyMaster = false;
  private lastFramedSpeciesId: string | null = null; private lastFramedScaleY = 1; private loadedModelBaseHeight = 1.75;
  private hasNativeHeightMorph = false; private hasNativeBuildMorph = false;
  private runtimeOverlays: RuntimeTraitOverlay[] = [];
  private lastRigAnalysis?: AvatarRigAnalysisResult; private loadVersion = 0; private disposed = false;
  private readonly styleProfile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1();
  private readonly styleLights: MtoonStyleLights;
  private readonly iblManager: StudioEnvironmentIblManager;
  private readonly postFx: CharacterStudioPostFx;
  private readonly secondaryMotion = new CharacterStudioSolavisActorsBridge(); private readonly clothPhysics = new AvatarClothPhysicsRuntime(); private readonly solavisLook = new CharacterStudioSolavisLookController();
  private readonly detachContextLoss: () => void;
  private styleCompatibility: MtoonStyleCompatibility = { path: 'pbr-fallback', noticeDe: null };
  private mtoonStyleEnabled = false;
  private materialStyleSnapshots: MaterialStyleSnapshot[] = [];
  private readonly cc03MaterialSnapshots = new Map<THREE.Object3D, MaterialStyleSnapshot[]>();
  private readonly lookRuntime: LookRuntime = createLookRuntime();
  private lastLookApply: LookRuntimeApplyResult | null = null;
  private readonly animationRuntime: AvatarAnimationRuntime;
  private readonly facialRuntime: AvatarFacialRuntime;
  private readonly creatorShaderRuntime = new AvatarCreatorShaderRuntime();
  private readonly idlePoseRuntime = new AvatarIdlePoseRuntime();
  private readonly modularTraitsRuntime: AvatarModularTraitsRuntime;
  private readonly rigidEquipmentRuntime: AvatarRigidEquipmentRuntime; private readonly piercingRuntime = new AvatarPiercingRuntime();
  private readonly skinnedWearableRuntime = new AvatarSkinnedWearableRuntime();
  private readonly controlMode: 'editor' | 'live';
  private themeMode: 'dark' | 'light';
  private readonly showcaseTier: SolavisQualityTier;
  private equippedArmorOutfitId: string | null = null;
  private readonly onToggleableOutfitsChange?: (hasOutfits: boolean) => void;
  private lightingMode: AvatarLightingModeId = 'daylight';
  private outfitMode: AvatarViewportOutfitMode = 'armor';
  private hasToggleableOutfits = false;
  private prefersReducedMotion = false;
  private floorMaterial?: THREE.MeshStandardMaterial;
  private floorRingMaterial?: THREE.MeshBasicMaterial;
  private contactShadowMaterial?: THREE.MeshBasicMaterial;
  private readonly bgColorScratch = new THREE.Color('#0B1424');
  private readonly fogScratch = new THREE.Fog('#0B1424', 8, 24);
  private isModelLoading = false;
  private lastFaceTrackingDriveAt = -Infinity;
  private cameraTween: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null = null;
  private readonly onCameraFrameChange?: (frame: AvatarCameraFrameId, inspectMode: boolean) => void;
  private readonly handleControlsStart = () => { this.cameraTween = null; };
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
  private faceAnchorsModelUrl: string | null = null;
  private faceAnchorsOverrideSource: SagaTreeFaceAnchorsManifestV1 | null = null;
  private faceMappingAuthoringActive = false;
  private faceMappingBaseFaceCaptureDepth = 0;
  private faceMappingBaseFaceCaptureRestore: (() => void) | null = null;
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
    options?: { readonly controlMode?: 'editor' | 'live'; readonly themeMode?: 'dark' | 'light' },
  ) {
    this.onCameraFrameChange = onCameraFrameChange;
    this.onToggleableOutfitsChange = onToggleableOutfitsChange;
    this.controlMode = options?.controlMode ?? 'editor';
    this.themeMode = options?.themeMode ?? 'dark';
    this.solavisEngine = createSolavisRenderer({
      canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    this.renderer = this.solavisEngine.renderer;
    this.showcaseTier = resolveShowcaseTierForStudio(this.solavisEngine.getQualityTier(), this.controlMode);
    this.rigidEquipmentRuntime = new AvatarRigidEquipmentRuntime(() => null, {
      onAttached: (r, url) => { applyShowcaseMaterialsToRoot(r, url, this.showcaseTier); }, onDetached: (r) => { restoreShowcaseMaterialsFromRoot(r); },
      onHeldWeaponsChange: (state) => { this.idlePoseRuntime.setHeldWeapons(state); this.renderNow(); },
    });
    this.modularTraitsRuntime = new AvatarModularTraitsRuntime({
      onSlotMounted: (slotRoot, _layerKind, assetUrl) => {
        applyShowcaseMaterialsToRoot(slotRoot, assetUrl, this.showcaseTier); this.cc03MaterialSnapshots.set(slotRoot, captureMaterialStyleSnapshots(slotRoot));
        if (this.mtoonStyleEnabled && this.currentAvatar) applyMtoonProfileToModel({ root: slotRoot, profile: this.styleProfile, isImportModel: false, colors: {} });
        if (!this.clothPhysics.registerSlot(slotRoot) && assetUrl) this.secondaryMotion.registerSlot(slotRoot, assetUrl);
        this.solavisLook.attachSlot(slotRoot, this.lookOpts()); this.renderNow();
      },
      onSlotUnmounted: (slotRoot) => {
        this.clothPhysics.unregisterSlot(slotRoot); this.secondaryMotion.unregisterSlot(slotRoot); this.solavisLook.detachSlot(slotRoot);
        const snaps = this.cc03MaterialSnapshots.get(slotRoot); if (snaps) { restoreMaterialStyleSnapshots(snaps); this.cc03MaterialSnapshots.delete(slotRoot); }
        restoreShowcaseMaterialsFromRoot(slotRoot);
      },
      onSlotLoadStateChange: (event) => this.onModularTraitLoadState?.(event),
      onHairRootMounted: (hairRoot) => { this.creatorShaderRuntime.registerAdditionalMaterials(hairRoot); this.solavisLook.syncVisibility(); this.renderNow(); },
      onHairRootUnmounted: (hairRoot) => this.creatorShaderRuntime.unregisterAdditionalRoot(hairRoot),
      onToggleableOutfitsChanged: (hasModular) => { const next = hasModular || this.overlaysGroup.children.length > 0; this.hasToggleableOutfits = next; this.onToggleableOutfitsChange?.(next); this.renderNow(); },
    });
    this.animationRuntime = new AvatarAnimationRuntime(this.onAnimationState);
    this.facialRuntime = new AvatarFacialRuntime(this.onFacialState);
    if (typeof window !== 'undefined' && window.matchMedia) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.prefersReducedMotion = reduced;
      this.animationRuntime.setPrefersReducedMotion(reduced);
      this.idlePoseRuntime.setPrefersReducedMotion(reduced);
    }
    this.modularTraitsRuntime.setShowcaseEnabled(this.showcaseTier !== 'lite');
    const isLiteShowcase = this.showcaseTier === 'lite';
    const dprCap = isLiteShowcase ? 1 : this.solavisEngine.getQualityProfile().maxPixelRatio;
    applyMtoonProfileToRenderer(this.renderer, this.styleProfile, undefined, dprCap, isLiteShowcase ? false : undefined);
    this.iblManager = new StudioEnvironmentIblManager(this.renderer);
    this.postFx = new CharacterStudioPostFx(this.renderer, this.scene); this.secondaryMotion.attachVfxToScene(this.scene);
    this.detachContextLoss = attachStudioContextLossHandlers({ canvas, scene: this.scene, iblManager: this.iblManager, postFx: this.postFx, getLightingMode: () => this.lightingMode, onRestored: () => this.renderNow() });
    this.modelContainer.add(this.overlaysGroup);
    this.scene.add(this.modelContainer);
    this.liveActRigDebug = createLiveActRigDebugController(this.scene);
    this.liveActCharacterFaceDebug = createLiveActCharacterFaceDebugController({
      camera: this.camera,
      getCanvasSize: () => ({
        width: Math.max(1, Math.round(this.renderer.domElement.clientWidth)),
        height: Math.max(1, Math.round(this.renderer.domElement.clientHeight)),
      }),
    });
    this.traitLifecycle = createTraitLifecycleThreeAdapter(this.overlaysGroup);
    this.styleLights = createMtoonStyleLights(this.styleProfile);
    this.scene.add(this.styleLights.hemisphere, this.styleLights.key, this.styleLights.fill, this.styleLights.rim);
    applyMtoonProfileToScene(this.scene, this.styleLights, this.styleProfile, undefined, this.showcaseTier === 'high' ? 2048 : 1024);
    this.solavisEngine.applySoftwareShadowGuard(this.styleLights.key);
    const floor = createStudioFloorAndRing(this.scene);
    this.floorMaterial = floor.floorMaterial;
    this.floorRingMaterial = floor.floorRingMaterial;
    this.contactShadowMaterial = floor.contactShadowMaterial;
    this.applyLightingRig(this.lightingMode);
    this.camera.position.set(0, 1.2, 4.2);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.addEventListener('start', this.handleControlsStart);
    applyStudioOrbitLimits(this.controls, 'default');
    this.controls.target.set(0, 1, 0);
    this.controls.update();
    this.loader.crossOrigin = 'anonymous';
    this.loader.register((parser) => new VRMLoaderPlugin(parser));
    this.renderer.setAnimationLoop(this.tickFrame);
  }

  private resize(): void {
    const cap = this.showcaseTier === 'lite' ? 1 : this.solavisEngine.getQualityProfile().maxPixelRatio;
    resizeStudioRenderer(this.renderer, this.camera, cap);
  }

  private readonly tickFrame = (): void => {
    if (this.disposed || (!this.cameraTween && !this.solavisEngine.shouldRenderContinuousFrame())) return;
    stepSolavisClampedDelta(this.clock.getDelta(), (delta) => {
      this.idlePoseRuntime.update(delta, this.shouldYieldIdlePose());
      this.animationRuntime.update(delta);
      this.secondaryMotion.update(delta, this.solavisEngine.getQualityTier(), this.prefersReducedMotion, this.controls.getAzimuthalAngle(), this.currentVrm, this.shouldYieldIdlePose(false));
      this.currentVrm?.update(delta);
      this.clothPhysics.update(delta, this.solavisEngine.getQualityTier(), this.prefersReducedMotion);
      this.piercingRuntime.update();
      this.cameraTween = stepCameraTween({ tween: this.cameraTween, camera: this.camera, controls: this.controls, delta, prefersReducedMotion: this.prefersReducedMotion });
    });
    this.controls.update();
    this.resize();
    renderStudioFrame({ renderer: this.renderer, scene: this.scene, camera: this.camera, postFx: this.postFx, mode: this.lightingMode, prefersReducedMotion: this.prefersReducedMotion, qualityAllowsPostFx: this.showcaseTier !== 'lite' && this.solavisEngine.getQualityProfile().enablePostFx, look: this.solavisLook });
  };

  private shouldYieldIdlePose(includeActiveAction = true): boolean {
    const faceDriveActive = typeof performance !== 'undefined' && performance.now() - this.lastFaceTrackingDriveAt < 1500;
    return (
      (includeActiveAction && this.animationRuntime.getActiveAction() !== null) ||
      this.liveActDriveSuspendReason ||
      this.faceMappingSuspendReason ||
      this.faceMappingAuthoringActive ||
      faceDriveActive
    );
  }

  getImplicitHeightMeters(speciesId?: string | null): number | undefined { return this.loadedModelIsFirstPartyMaster ? Math.round(this.loadedModelBaseHeight * getSpeciesStatureScale(speciesId ?? this.currentSpeciesId) * 100) / 100 : undefined; }
  private syncModelContainerScale(): void {
    const avatar = this.currentAvatar; const manifest = this.currentManifest;
    if (!avatar || !manifest) return;
    const s = computeAvatarStatureScale({
      heightMeters: this.pendingMorph?.heightMeters ?? avatar.morph?.heightMeters, referenceHeightMeters: this.loadedModelBaseHeight, speciesId: this.currentSpeciesId,
      hasNativeHeightMorph: this.hasNativeHeightMorph, hasNativeBuildMorph: this.hasNativeBuildMorph,
      hasMorphState: Boolean(avatar.morph), legacyHeightSlider: avatar.body.height,
      legacySizeSlider: avatar.body.size, isFirstPartyMaster: this.loadedModelIsFirstPartyMaster,
      manifestScale: manifest.modelScale,
    });
    this.modelContainer.scale.set(s.scaleX, s.scaleY, s.scaleZ); this.modelContainer.updateMatrixWorld(true);
    if (this.currentRoot && Math.abs(s.scaleY - this.lastFramedScaleY) > 0.06) this.applyCameraFrame(this.lastCameraFrame);
  }

  async loadModel(
    url: string,
    avatar: CharacterAvatarDto,
    manifest: AvatarAssetManifest,
    initialRigidVisuals?: readonly AvatarEquipmentVisual[],
  ): Promise<void> {
    if (this.disposed) return;
    const version = ++this.loadVersion; this.loadAbortController?.abort();
    const abortController = new AbortController(); this.loadAbortController = abortController;
    this.isModelLoading = true; this.lastCameraFrame = 'full';
    this.currentAvatar = avatar;
    this.currentManifest = manifest;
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
      const loaded = await fetchAndPrepareAvatarModel({
        loader: this.loader,
        safeUrl,
        needsCredentials: /\/api\/v1\/assets\//.test(safeUrl),
        signal: abortController.signal,
        isStale: () => this.disposed || version !== this.loadVersion,
        precheck: assertAvatarModelResponseIsNotHtml,
        rotateVrm0: (vrm) => VRMUtils.rotateVRM0(vrm),
      });
      if (!loaded) return;
      await this.mountLoadedModel(loaded.root, loaded.vrm, safeUrl, avatar, manifest, version, initialRigidVisuals);
    } catch (error) {
      if (this.disposed || version !== this.loadVersion || isAbortError(error)) return;
      this.isModelLoading = false;
      this.lastRigAnalysis = undefined;
      this.onRigAnalysis?.(null);
      const message = error instanceof AvatarModelPrecheckError
        ? error.message
        : `3D-Modell konnte nicht geladen werden: ${error instanceof Error ? error.message : 'Unbekannter Ladefehler'}`;
      this.onStateChange({ status: 'error', message });
    }
  }

  private async mountLoadedModel(
    root: THREE.Object3D,
    vrm: VRM | undefined,
    safeUrl: string,
    avatar: CharacterAvatarDto,
    manifest: AvatarAssetManifest,
    version: number,
    initialRigidVisuals?: readonly AvatarEquipmentVisual[],
  ): Promise<void> {
    const queuedPendingMorph = this.pendingMorph;
    const queuedSpeciesId = this.currentSpeciesId;
    this.removeCurrentModel();
    this.pendingMorph = queuedPendingMorph;
    this.currentSpeciesId = queuedSpeciesId;
    this.isModelLoading = false;
    this.currentRoot = root;
    this.currentVrm = vrm;
    // Zero-Underwear-Pop-In: keep avatar hidden until VRM + all modular slots + bodyHideMask + rigid gear resolve.
    this.modelContainer.visible = false;
    hideOrcTusksIfNonOrc(root, this.currentSpeciesId);
    this.modelContainer.scale.set(1, 1, 1); this.modelContainer.add(root); this.modelContainer.updateWorldMatrix(true, true); const bb = new THREE.Box3().setFromObject(root.getObjectByName('Body_Base') ?? root); this.loadedModelBaseHeight = bb.max.y - bb.min.y > 0.2 ? bb.max.y - bb.min.y : 1.75;
    this.mtoonStyleEnabled = Boolean(vrm);
    this.lastRigAnalysis = analyzeAvatarRigFromObject3D(root, { vrm });
    const morphSet = new Set(this.lastRigAnalysis.presentMorphTargetNames ?? []);
    this.hasNativeHeightMorph = morphSet.has('sd_body_height');
    this.hasNativeBuildMorph = morphSet.has('sd_body_build');
    const isMasterVrm = isFirstPartyMasterModelUrl(safeUrl);
    this.loadedModelIsFirstPartyMaster = isMasterVrm;
    if (isMasterVrm) {
      this.creatorShaderRuntime.bind(root, vrm); // Bind before snapshot so snapshots track MeshPhysicalMaterials.
      this.creatorShaderRuntime.setOnAsyncTextureReady(() => { if (!this.disposed && this.loadedModelIsFirstPartyMaster && this.currentAvatar) { this.applyCreatorStyle(this.currentAvatar); this.solavisEngine.requestImmediateFrame(); } });
      this.modularTraitsRuntime.bindAvatar(root, resolveModularBodyVariantFromModelUrl(safeUrl)); this.piercingRuntime.bindAvatar(root);
      this.clothPhysics.bindAvatar(root, vrm, this.lastRigAnalysis);
    } else {
      this.creatorShaderRuntime.unbind(); this.modularTraitsRuntime.unbind(); this.piercingRuntime.unbind(); this.clothPhysics.unbind();
    }
    this.materialStyleSnapshots = captureMaterialStyleSnapshots(root);
    this.bindHumanoidBones(vrm, this.lastRigAnalysis);
    this.rebuildLiveActAvatarOutput();
    this.idlePoseRuntime.bind(root, vrm, this.lastRigAnalysis);
    if (!this.shouldYieldIdlePose(false)) {
      this.idlePoseRuntime.applyImmediate();
      this.currentVrm?.update(0);
    }
    const morphToApply = this.pendingMorph ?? this.currentAvatar?.morph ?? { body: {}, face: {}, age: 0 };
    const avatarWithAge = this.currentAvatar ?? avatar;
    this.currentAvatar =
      morphToApply.age !== undefined && avatarWithAge.morph
        ? { ...avatarWithAge, morph: { ...avatarWithAge.morph, age: morphToApply.age } }
        : avatarWithAge;
    this.rigidEquipmentRuntime.bindAvatar(root, this.lastRigAnalysis);
    this.skinnedWearableRuntime.bindAvatar(root, this.lastRigAnalysis);
    try {
      const appearanceTask = this.applyAppearance(this.currentAvatar ?? avatar, this.currentManifest ?? manifest);
      const rigidTask = initialRigidVisuals?.length
        ? this.rigidEquipmentRuntime.applyVisuals(initialRigidVisuals)
        : Promise.resolve();
      await Promise.all([appearanceTask, rigidTask]);
    } finally {
      if (!this.disposed && version === this.loadVersion) {
        this.modelContainer.visible = true;
      }
    }
    if (this.disposed || version !== this.loadVersion) return;
    this.solavisLook.attachModel(root, this.lookOpts());
    this.applyMorphState(morphToApply, this.currentSpeciesId);
    this.idlePoseRuntime.setHeldWeapons(this.rigidEquipmentRuntime.getHeldWeaponState());
    if (!this.shouldYieldIdlePose(false)) { this.idlePoseRuntime.applyImmediate(); this.currentVrm?.update(0); }
    this.setInspectMode(false);
    this.fitCamera();
    this.onRigAnalysis?.(this.lastRigAnalysis);
    this.animationRuntime.bind(root, this.lastRigAnalysis); this.facialRuntime.bind(vrm);
    this.liveActRigDebug.bindModelRoot(root); this.liveActCharacterFaceDebug.bindModelRoot(root);
    this.faceAnchorsModelUrl = safeUrl; this.syncCharacterFaceAnchors(this.currentAvatar ?? avatar, true);
    this.onStateChange({ status: 'ready', message: vrm ? `${manifest.displayName} · VRM` : `${manifest.displayName} · glTF` });
  }

  setRuntimeOverlays(overlays: readonly RuntimeTraitOverlay[]): void {
    this.runtimeOverlays = [...overlays];
    if (this.currentAvatar && this.currentManifest) this.applyAppearance(this.currentAvatar, this.currentManifest);
  }
  setRigidEquipmentUrlResolver(resolveUrl: ResolveRigidEquipmentUrl): void { this.rigidEquipmentRuntime.setUrlResolver(resolveUrl); }
  async applyRigidEquipmentVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> { await this.rigidEquipmentRuntime.applyVisuals(visuals); }
  setSkinnedWearableUrlResolver(resolveUrl: ResolveSkinnedWearableUrl): void { this.skinnedWearableRuntime.setUrlResolver(resolveUrl); }
  async applySkinnedWearableVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> { await this.skinnedWearableRuntime.applyVisuals(visuals); }
  getRigidEquipmentRuntime(): AvatarRigidEquipmentRuntime { return this.rigidEquipmentRuntime; }
  getSkinnedWearableRuntime(): AvatarSkinnedWearableRuntime { return this.skinnedWearableRuntime; }
  getLastRigAnalysis(): AvatarRigAnalysisResult | undefined { return this.lastRigAnalysis; }
  getTraitLifecycle(): TraitLifecycleThreeAdapter { return this.traitLifecycle; }
  getStyleCompatibility(): MtoonStyleCompatibility { return this.styleCompatibility; }
  getStyleProfile(): SagaTreeMToonProfileV1 { return this.styleProfile; }
  isMtoonStyleEnabled(): boolean { return this.mtoonStyleEnabled; }
  getLookRuntime(): LookRuntime { return this.lookRuntime; }
  getLastLookApplyResult(): LookRuntimeApplyResult | null { return this.lastLookApply; }
  getAnimationRuntime(): AvatarAnimationRuntime { return this.animationRuntime; }
  getLightingMode(): AvatarLightingModeId { return this.lightingMode; }
  getShowcaseRuntimeInfo() { return { qualityTier: this.solavisEngine.getQualityTier(), showcaseTier: this.showcaseTier, controlMode: this.controlMode, themeMode: this.themeMode, pixelRatio: this.renderer.getPixelRatio(), shadowMapSize: this.styleLights.key.shadow.mapSize.x, postFxEnabled: this.postFx.isEnabled() }; }
  getTelemetrySnapshot() { return this.solavisLook.getTelemetrySnapshot(); } getSolavisLookState() { return this.solavisLook.getState(); } private lookOpts() { return { enabled: this.mtoonStyleEnabled, lightingMode: this.lightingMode, qualityTier: this.solavisEngine.getQualityTier() }; }
  getIdlePose(): AvatarIdlePoseId { return this.idlePoseRuntime.getPose(); }
  hasToggleableOutfitMeshes(): boolean { return this.hasToggleableOutfits; }
  getFacialRuntime(): AvatarFacialRuntime { return this.facialRuntime; }
  playAnimation(actionId: AvatarAnimationActionId): boolean { return this.animationRuntime.play(actionId); }
  setFacialWeight(key: FacialCanonicalKey, weight: number): boolean { return this.facialRuntime.setWeight(key, weight); }
  resetFacialToNeutral(): void { this.facialRuntime.resetToNeutral(); }
  getLiveActAvatarCapabilities(): LiveActAvatarCapabilities | null { return this.liveActAvatarOutput?.getAvatarCapabilities() ?? null; }
  hasLiveActSkeleton(): boolean { return this.liveActRigDebug.hasSkeleton(); }
  hasLiveActCharacterFaceMapping(): boolean { return this.liveActCharacterFaceDebug.isMappingAvailable(); }
  getLiveActCharacterFaceDebugHandle(): LiveActCharacterFaceDebugHandle { return this.liveActCharacterFaceDebug.getHandle(); }
  getFaceAnchorsManifest(): SagaTreeFaceAnchorsManifestV1 | null { return this.liveActCharacterFaceDebug.getManifest(); }
  isFaceMappingAuthoringActive(): boolean { return this.faceMappingAuthoringActive; }
  getFaceMappingCanvasElement(): HTMLCanvasElement { return this.renderer.domElement; }
  isPortraitReady(): boolean { return !this.disposed && Boolean(this.currentRoot) && this.modelContainer.visible; }
  isInspectMode(): boolean { return this.inspectMode; }
  resetLiveActPose(): void { this.liveActAvatarOutput?.resetLiveActPose(); }
  setLiveActRigDebugEnabled(enabled: boolean): void { if (!this.disposed) this.liveActRigDebug.setEnabled(enabled); }
  setLiveActCharacterFaceDebugEnabled(enabled: boolean): void { if (!this.disposed) this.liveActCharacterFaceDebug.setEnabled(enabled); }
  bindFaceAnchorsManifestSession(manifest: SagaTreeFaceAnchorsManifestV1 | null): void { if (!this.disposed) this.liveActCharacterFaceDebug.bindManifest(manifest); }
  getLiveActAvatarOutput(): LiveActAvatarOutput | null { return this.faceMappingAuthoringActive ? null : this.liveActAvatarOutput; }
  setLiveActDriveActive(active: boolean): void { this.liveActDriveSuspendReason = active; this.syncAnimationSuspendReasons(); }
  private syncAnimationSuspendReasons(): void { this.animationRuntime.setSuspended(this.liveActDriveSuspendReason || this.faceMappingSuspendReason); }

  setMtoonStyleEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.mtoonStyleEnabled = enabled;
    if (this.currentAvatar && this.currentManifest) { this.creatorShaderRuntime.invalidateDirtyKeys(); this.applyAppearance(this.currentAvatar, this.currentManifest); }
  }

  retryModularTraitLoad(groupId: AvatarTraitGroupId, traitIdOverride?: string): void {
    if (this.disposed || this.isModelLoading || !this.currentRoot || !this.currentAvatar) return;
    this.modularTraitsRuntime.clearSlotDesiredUrl(groupId);
    const effective = resolveEffectiveTraits(
      { ...this.currentAvatar.traits, ...(traitIdOverride ? { [groupId]: traitIdOverride } : {}) },
      this.runtimeOverlays,
    );
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      beardTraitId: this.currentAvatar?.creator_style?.hair.beardTraitId ?? null, eyebrowTraitId: this.currentAvatar?.creator_style?.hair.eyebrowTraitId ?? null, hornTraitId: this.currentAvatar?.creator_style?.horns?.traitId ?? null,
      equippedArmorOutfitId: this.equippedArmorOutfitId, wardrobe: this.currentAvatar?.creator_style?.wardrobe,
      enabled: this.loadedModelIsFirstPartyMaster,
    });
  }

  private getAllMaterialStyleSnapshots(): MaterialStyleSnapshot[] {
    if (this.cc03MaterialSnapshots.size === 0) return this.materialStyleSnapshots;
    const out = [...this.materialStyleSnapshots];
    for (const snaps of this.cc03MaterialSnapshots.values()) out.push(...snaps);
    return out;
  }

  applyLookProfile(version: LookProfileVersion, executionMode: LookExecutionMode = 'realtime'): LookRuntimeApplyResult {
    if (this.disposed || !this.currentRoot || !this.currentAvatar) {
      return (this.lastLookApply = emptyLookApplyResult(version.profileId, version.version, executionMode));
    }
    const result = applyStudioLookProfileHelper({
      lookRuntime: this.lookRuntime,
      version,
      executionMode,
      root: this.currentRoot,
      scene: this.scene,
      styleLights: this.styleLights,
      materialSnapshots: this.getAllMaterialStyleSnapshots(),
      postFx: this.postFx,
      avatar: this.currentAvatar,
      isFirstPartyMaster: this.loadedModelIsFirstPartyMaster,
    });
    this.lastLookApply = result;
    this.mtoonStyleEnabled = isLookApplySupported(result);
    this.applyLightingRig(this.lightingMode); this.solavisLook.syncModeAndLighting(this.lookOpts());
    if (this.loadedModelIsFirstPartyMaster) this.applyCreatorStyle(this.currentAvatar, true);
    this.renderNow();
    return result;
  }

  restorePbrNeutralLook(): LookRuntimeApplyResult {
    if (this.disposed || !this.currentRoot) return (this.lastLookApply = emptyLookApplyResult(null, null, null));
    const result = restorePbrNeutralLookHelper({
      lookRuntime: this.lookRuntime,
      root: this.currentRoot,
      scene: this.scene,
      styleLights: this.styleLights,
      materialSnapshots: this.getAllMaterialStyleSnapshots(),
      postFx: this.postFx,
      isImportModel: Boolean(this.currentAvatar?.model_url),
    });
    this.lastLookApply = result;
    this.mtoonStyleEnabled = false; this.solavisLook.syncModeAndLighting(this.lookOpts());
    if (this.currentAvatar && this.currentManifest) { this.creatorShaderRuntime.invalidateDirtyKeys(); this.applyAppearance(this.currentAvatar, this.currentManifest); }
    else this.renderNow();
    return result;
  }

  setPrefersReducedMotion(value: boolean): void {
    this.prefersReducedMotion = value;
    this.animationRuntime.setPrefersReducedMotion(value);
    this.idlePoseRuntime.setPrefersReducedMotion(value);
  }

  setLightingMode(mode: AvatarLightingModeId): void {
    if (this.disposed) return;
    this.lightingMode = mode;
    this.applyLightingRig(mode); this.creatorShaderRuntime.setHairLook(this.mtoonStyleEnabled, mode); this.solavisLook.syncModeAndLighting(this.lookOpts());
    this.renderNow();
  }

  setThemeMode(themeMode: 'dark' | 'light'): void {
    if (this.disposed || this.themeMode === themeMode) return;
    this.themeMode = themeMode;
    this.applyLightingRig(this.lightingMode);
    this.renderNow();
  }

  private applyLightingRig(mode: AvatarLightingModeId): void {
    applyStudioLightingRig({ mode, themeMode: this.themeMode, qualityTier: this.showcaseTier, scene: this.scene, renderer: this.renderer, styleLights: this.styleLights, iblManager: this.iblManager, floorMaterial: this.floorMaterial, floorRingMaterial: this.floorRingMaterial, contactShadowMaterial: this.contactShadowMaterial, bgColorScratch: this.bgColorScratch, fogScratch: this.fogScratch });
  }

  setIdlePose(poseId: AvatarIdlePoseId): void {
    if (this.disposed) return;
    if (this.animationRuntime.getActiveAction() !== null) this.animationRuntime.stopAll();
    this.idlePoseRuntime.setPose(poseId);
    if (!this.shouldYieldIdlePose()) {
      this.idlePoseRuntime.applyImmediate();
      this.currentVrm?.update(0);
      this.renderNow();
    }
  }

  setEquippedArmorOutfitId(outfitId: string | null): void {
    if (this.disposed || this.equippedArmorOutfitId === outfitId) return;
    this.equippedArmorOutfitId = outfitId;
    if (this.isModelLoading || !this.currentAvatar || !this.currentRoot) return;
    const effective = resolveEffectiveTraits(this.currentAvatar.traits, this.runtimeOverlays);
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      beardTraitId: this.currentAvatar?.creator_style?.hair.beardTraitId ?? null, eyebrowTraitId: this.currentAvatar?.creator_style?.hair.eyebrowTraitId ?? null, hornTraitId: this.currentAvatar?.creator_style?.horns?.traitId ?? null,
      equippedArmorOutfitId: this.equippedArmorOutfitId, wardrobe: this.currentAvatar?.creator_style?.wardrobe,
      enabled: this.loadedModelIsFirstPartyMaster,
    });
  }

  setViewportOutfitMode(mode: AvatarViewportOutfitMode): void { if (this.disposed) return; this.outfitMode = mode; this.applyViewportOutfitVisibility(); this.renderNow(); }
  setShowWeapons(visible: boolean): void { if (!this.disposed) { this.rigidEquipmentRuntime.setWeaponsVisible(visible); this.renderNow(); } }
  getShowWeapons(): boolean { return this.rigidEquipmentRuntime.getWeaponsVisible(); }
  getClothPhysicsStats() { return this.clothPhysics.getStats(); }
  getLayeredGarmentMaskStats() { return this.modularTraitsRuntime.getLayeredGarmentMaskStats(); }

  private applyViewportOutfitVisibility(): void {
    if (this.faceMappingBaseFaceCaptureDepth > 0) return;
    this.overlaysGroup.visible = this.outfitMode !== 'base_underwear';
    const initial = this.overlaysGroup.children.length > 0 || this.modularTraitsRuntime.hasToggleableOutfitMeshes();
    this.modularTraitsRuntime.setViewportOutfitMode(this.outfitMode);
    this.hasToggleableOutfits = applyViewportOutfitVisibilityToRoot(this.currentRoot, this.outfitMode, initial); this.solavisLook.syncModeAndLighting(this.lookOpts());
  }

  animateCameraToFrame(frame: AvatarCameraFrameId): void {
    if (this.disposed || !this.currentRoot) return;
    const prevPos = this.camera.position.clone();
    const prevTarget = this.controls.target.clone();
    this.applyCameraFrame(frame);
    const goalPos = this.camera.position.clone();
    const goalTarget = this.controls.target.clone();
    if (this.prefersReducedMotion) { this.cameraTween = null; return; }
    this.camera.position.copy(prevPos);
    this.controls.target.copy(prevTarget);
    this.controls.update();
    this.cameraTween = { targetPos: goalPos, targetLook: goalTarget };
  }

  private applyFaceMappingOrbitMode(draggingMarker: boolean): void {
    this.controls.enableRotate = false;
    applyFaceMappingOrbitLimits(this.controls, draggingMarker);
  }

  setFaceMappingAuthoringActive(active: boolean): void {
    if (this.disposed) return;
    this.faceMappingAuthoringActive = active;
    this.faceMappingSuspendReason = active;
    this.syncAnimationSuspendReasons();
    if (active) {
      this.cameraTween = null;
      this.resetLiveActPose();
      this.resetFaceTrackingPose();
      this.setLiveActCharacterFaceDebugEnabled(false);
      this.setLiveActRigDebugEnabled(false);
      this.applyCameraFrame('face');
      this.applyFaceMappingOrbitMode(false);
    } else {
      this.controls.enableRotate = true;
      this.controls.enabled = true;
      applyStudioOrbitLimits(this.controls, this.inspectMode ? 'inspect' : 'default');
    }
  }

  setOrbitControlsEnabled(enabled: boolean): void {
    if (this.disposed) return;
    if (this.faceMappingAuthoringActive) { this.applyFaceMappingOrbitMode(!enabled); return; }
    this.controls.enabled = enabled;
  }

  dollyFaceMappingCamera(deltaY: number): void {
    if (!this.disposed && this.faceMappingAuthoringActive) dollyCameraForFaceMapping(this.camera, this.controls, deltaY);
  }
  panFaceMappingCamera(deltaXPx: number, deltaYPx: number): void {
    if (!this.disposed && this.faceMappingAuthoringActive) panCameraForFaceMapping(this.camera, this.controls, this.renderer.domElement, deltaXPx, deltaYPx);
  }
  resolveFaceMappingFaceWidthWorld(
    input?: OuterBindings & { readonly leftOuterCanvas?: { readonly x: number; readonly y: number } | null; readonly rightOuterCanvas?: { readonly x: number; readonly y: number } | null },
  ): number | null {
    return this.disposed || !this.currentRoot ? null : resolveFaceWidthWorldHelper({ camera: this.camera, root: this.currentRoot, canvas: this.renderer.domElement, ...input });
  }
  raycastFaceMappingAtCanvas(
    canvasX: number,
    canvasY: number,
    options?: OuterBindings & { readonly anchorId?: SagaTreeFaceAnchorId; readonly faceWidthWorld?: number | null },
  ): FaceMappingRaycastHitV1 | null {
    return this.disposed || !this.currentRoot ? null : raycastFaceMappingAtCanvasHelper({ camera: this.camera, root: this.currentRoot, canvas: this.renderer.domElement, canvasX, canvasY, ...options });
  }
  listFaceMappingRaycastCandidatesAtCanvas(canvasX: number, canvasY: number): FaceMappingRaycastCandidateV1[] {
    return this.disposed || !this.currentRoot ? [] : listRaycastCandidatesAtCanvas({ camera: this.camera, root: this.currentRoot, canvas: this.renderer.domElement, canvasX, canvasY });
  }
  projectWorldToFaceMappingCanvas(x: number, y: number, z: number): { x: number; y: number } | null {
    return this.disposed ? null : projectWorldPointToCanvas(this.faceMappingProjectScratch, this.camera, this.renderer.domElement, x, y, z);
  }
  evaluateFaceMappingBindingWorld(binding: SagaTreeFaceAnchorTriangleBinding, anchorId: SagaTreeFaceAnchorId = 'noseTip'): { x: number; y: number; z: number } | null {
    return this.disposed || !this.currentRoot ? null : evaluateBindingWorld(this.currentRoot, binding, anchorId);
  }
  applyFaceMappingAutoCameraState(): void {
    if (this.disposed) return;
    this.resetLiveActPose();
    this.resetFaceTrackingPose();
    this.applyCameraFrame('face');
    this.controls.update();
  }

  private endFaceMappingBaseFaceCaptureScope(): void {
    this.faceMappingBaseFaceCaptureDepth = Math.max(0, this.faceMappingBaseFaceCaptureDepth - 1);
    if (this.faceMappingBaseFaceCaptureDepth === 0 && this.faceMappingBaseFaceCaptureRestore) {
      const restore = this.faceMappingBaseFaceCaptureRestore;
      this.faceMappingBaseFaceCaptureRestore = null;
      restore();
    }
  }

  withFaceMappingBaseFaceCapture<T>(fn: () => T): T {
    if (this.faceMappingBaseFaceCaptureDepth === 0) {
      if (!this.currentRoot || this.disposed) {
        this.faceMappingBaseFaceCaptureRestore = () => undefined;
      } else {
        const restoreRigid = this.rigidEquipmentRuntime.beginFaceMappingBaseFaceCapture();
        const restoreSkinned = this.skinnedWearableRuntime.beginFaceMappingBaseFaceCapture();
        const restoreModular = this.modularTraitsRuntime.beginFaceMappingBaseFaceCapture(); const restorePiercing = this.piercingRuntime.beginFaceMappingBaseFaceCapture();
        const restoreExcluded = beginExcludedMarkerCapture(this.currentRoot); this.solavisLook.setCaptureSuspended(true);
        this.faceMappingBaseFaceCaptureRestore = () => { restoreExcluded(); restorePiercing(); restoreModular(); restoreSkinned(); restoreRigid(); this.solavisLook.setCaptureSuspended(false); };
      }
    }
    this.faceMappingBaseFaceCaptureDepth += 1;
    try { return fn(); } finally { this.endFaceMappingBaseFaceCaptureScope(); }
  }

  captureFaceMappingAutoFrame(): { image: HTMLCanvasElement; canvasWidth: number; canvasHeight: number } | null {
    if (this.disposed || !this.currentRoot) return null;
    return this.withFaceMappingBaseFaceCapture(() => {
      this.applyFaceMappingAutoCameraState();
      return captureCanvasFrameFromRenderer(this.renderer, this.scene, this.camera);
    });
  }

  applyFaceTrackingDrive(drive: FaceTrackingDrive): void {
    if (this.disposed || this.faceMappingAuthoringActive) return;
    if (typeof performance !== 'undefined') this.lastFaceTrackingDriveAt = performance.now();
    applyFaceTrackingDriveHelper({
      drive,
      headBone: this.headBone,
      headRestQuaternion: this.headRestQuaternion,
      headScratchEuler: this.headScratchEuler,
      headScratchQuaternion: this.headScratchQuaternion,
      vrm: this.currentVrm,
      eyeLookTarget: this.eyeLookTarget,
      facialRuntime: this.facialRuntime,
    });
  }

  resetFaceTrackingPose(): void {
    if (this.headBone) this.headBone.quaternion.copy(this.headRestQuaternion);
    this.facialRuntime.resetToNeutral();
  }

  setEyesClosedPreview(closed: boolean): void { if (this.disposed) return; this.idlePoseRuntime.setForceEyesClosed(closed); this.solavisEngine.requestImmediateFrame(); }
  setInspectMode(enabled: boolean): void {
    if (this.disposed) return;
    this.inspectMode = enabled;
    applyStudioOrbitLimits(this.controls, enabled ? 'inspect' : 'default');
    this.controls.update();
  }

  private lastCameraFrame: AvatarCameraFrameId = 'full';
  applyCameraFrame(frame: AvatarCameraFrameId): void {
    if (this.disposed || !this.currentRoot) return;
    this.lastCameraFrame = frame; this.lastFramedScaleY = this.modelContainer.scale.y; this.cameraTween = null;
    if (frame === 'face' || frame === 'feet' || frame === 'portrait') this.setInspectMode(true);
    this.onCameraFrameChange?.(frame, this.inspectMode);
    applyStudioCameraFrameHelper({
      frame,
      modelContainer: this.modelContainer,
      camera: this.camera,
      controls: this.controls,
      headBone: this.headBone,
      leftFootBone: this.leftFootBone,
      rightFootBone: this.rightFootBone,
      fitFull: () => this.fitCamera(),
      fitPortrait: () => this.fitPortraitCamera(),
    });
  }

  resetCamera(): void {
    if (this.disposed) return;
    this.lastCameraFrame = 'full'; this.cameraTween = null;
    this.setInspectMode(false);
    this.onCameraFrameChange?.('full', false);
    this.fitCamera();
  }

  capturePortraitDataUrl(): string {
    this.cameraTween = null;
    return withPreservedPortraitCamera({
      camera: this.camera,
      controls: this.controls,
      fitPortrait: () => this.fitPortraitCamera(),
      render: () => this.renderNow(),
      capture: () =>
        this.liveActCharacterFaceDebug.runWithoutSampling(() =>
          this.liveActRigDebug.runWithoutHelper(() => {
            this.renderNow();
            return capturePortraitFromRenderer(this.renderer);
          }),
        ),
    });
  }

  private applyCreatorStyle(avatar: CharacterAvatarDto, forceInvalidate = false): void {
    if (forceInvalidate) this.creatorShaderRuntime.invalidateDirtyKeys(); this.creatorShaderRuntime.setHairLook(this.mtoonStyleEnabled, this.lightingMode);
    this.creatorShaderRuntime.applyStyle({
      style: validateAvatarCreatorStyle(avatar.creator_style),
      skinColorHex: avatar.colors.skin || '#F5E6D3', hairColorHex: avatar.colors.hair || '#231D1A', hairTraitId: avatar.traits.hair ?? null,
      age: this.pendingMorph?.age ?? avatar.morph?.age ?? 0, renderMode: this.mtoonStyleEnabled ? 'mtoon' : 'pbr',
      muscleWeights: extractMuscleWeightsFromBody(this.pendingMorph?.body ?? avatar.morph?.body),
      masterVariant: inferMasterVariantFromUrl(this.faceAnchorsModelUrl ?? avatar.model_url),
      qualityTier: this.solavisEngine.getQualityTier(),
    });
  }

  applyAppearance(avatar: CharacterAvatarDto, manifest: AvatarAssetManifest): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.currentAvatar = avatar;
    this.currentManifest = manifest;
    if (this.isModelLoading) return Promise.resolve();
    this.syncCharacterFaceAnchors(avatar);
    const root = this.currentRoot;
    if (!root) return Promise.resolve();
    const effective = resolveEffectiveTraits(avatar.traits, this.runtimeOverlays);
    const hairHidden = effective.hiddenGroups.includes('hair') || effective.traits.hair === 'bald';
    this.syncModelContainerScale();
    root.traverse((object) => {
      if (object instanceof THREE.Mesh && includesHint(`${object.name}`.toLowerCase(), manifest.materialHints.hair)) {
        object.visible = !hairHidden;
      }
    });
    const allSnapshots = this.getAllMaterialStyleSnapshots();
    if (allSnapshots.length > 0) restoreMaterialStyleSnapshots(allSnapshots);
    const isFirstPartyMaster = this.loadedModelIsFirstPartyMaster;
    const isImportModel = Boolean(avatar.model_url) && !isFirstPartyMaster;
    if (this.mtoonStyleEnabled) {
      applyMtoonProfileToScene(this.scene, this.styleLights, this.styleProfile, undefined, this.showcaseTier === 'high' ? 2048 : 1024);
      this.solavisEngine.applySoftwareShadowGuard(this.styleLights.key);
      const compat = applyMtoonProfileToModel({
        root,
        profile: this.styleProfile,
        isImportModel,
        colors: { skin: avatar.colors.skin, hair: avatar.colors.hair, clothing: clothingTint(effective.traits.clothing ?? avatar.traits.clothing), eyes: avatar.colors.eyes },
      });
      this.styleCompatibility = isFirstPartyMaster ? { ...compat, noticeDe: null } : compat;
      this.applyLightingRig(this.lightingMode);
    } else {
      if (this.lightingMode !== 'daylight' || this.themeMode === 'light') {
        this.applyLightingRig(this.lightingMode);
      } else {
        applyNeutralPreviewLights(this.scene, this.styleLights);
        this.renderer.toneMappingExposure = 0.98;
        this.iblManager.apply(this.scene, 'daylight', 0.75);
      }
      this.styleCompatibility = { path: 'pbr-fallback', noticeDe: null };
    }
    if (isFirstPartyMaster) this.applyCreatorStyle(avatar);
    else this.creatorShaderRuntime.unbind();
    this.modularTraitsRuntime.syncHornStyle(avatar.creator_style?.horns);
    this.piercingRuntime.syncPiercings(isFirstPartyMaster ? resolveEffectiveAvatarPiercings(avatar.creator_style?.piercings, effective.traits.accessory ?? avatar.traits.accessory) : []);
    const modPromise = this.modularTraitsRuntime.syncDesiredTraits({ traits: effective.traits, beardTraitId: avatar.creator_style?.hair.beardTraitId ?? null, eyebrowTraitId: avatar.creator_style?.hair.eyebrowTraitId ?? null, hornTraitId: avatar.creator_style?.horns?.traitId ?? null, equippedArmorOutfitId: this.equippedArmorOutfitId, wardrobe: avatar.creator_style?.wardrobe, enabled: isFirstPartyMaster });
    if (isFirstPartyMaster) { applyMorphStateToRoot({ root, morph: this.pendingMorph ?? avatar.morph ?? { body: {}, face: {}, age: 0 }, speciesId: this.currentSpeciesId, earsTraitId: effective.traits.ears ?? avatar.traits.ears ?? null, faceTriangle: avatar.creator_style?.faceTriangle, suppressBodyHeight: true }); this.modularTraitsRuntime.syncMorphState(this.pendingMorph ?? avatar.morph ?? { body: {}, face: {}, age: 0 }, this.currentSpeciesId, avatar.creator_style?.faceTriangle); this.piercingRuntime.update(); }
    this.applyViewportOutfitVisibility(); this.solavisLook.syncModeAndLighting(this.lookOpts());
    return modPromise;
  }

  renderNow(): void {
    if (this.disposed) return;
    this.resize();
    this.controls.update();
    renderStudioFrame({ renderer: this.renderer, scene: this.scene, camera: this.camera, postFx: this.postFx, mode: this.lightingMode, prefersReducedMotion: this.prefersReducedMotion, qualityAllowsPostFx: this.showcaseTier !== 'lite' && this.solavisEngine.getQualityProfile().enablePostFx, look: this.solavisLook });
    this.solavisEngine.noteRenderedFrame();
  }

  applyMorphState(morph: MorphInput, speciesId?: string | null): void {
    if (this.disposed) return;
    this.pendingMorph = morph;
    const prevSpecies = this.currentSpeciesId;
    if (speciesId !== undefined) this.currentSpeciesId = speciesId ? speciesId.trim().toLowerCase() : null;
    if (this.isModelLoading || !this.currentRoot) return;
    const speciesChanged = prevSpecies !== this.currentSpeciesId || this.lastFramedSpeciesId !== this.currentSpeciesId;
    const earsTraitId = this.currentAvatar ? (resolveEffectiveTraits(this.currentAvatar.traits, this.runtimeOverlays).traits.ears ?? this.currentAvatar.traits.ears ?? null) : null;
    applyMorphStateToRoot({ root: this.currentRoot, morph, speciesId: this.currentSpeciesId, earsTraitId, faceTriangle: this.currentAvatar?.creator_style?.faceTriangle, suppressBodyHeight: this.loadedModelIsFirstPartyMaster }); this.solavisLook.syncVisibility();
    this.modularTraitsRuntime.syncMorphState(morph, this.currentSpeciesId, this.currentAvatar?.creator_style?.faceTriangle); this.piercingRuntime.update();
    if (this.loadedModelIsFirstPartyMaster && this.currentAvatar) this.applyCreatorStyle(this.currentAvatar); this.syncModelContainerScale();
    if (speciesChanged && !this.inspectMode && !this.faceMappingAuthoringActive) {
      this.lastFramedSpeciesId = this.currentSpeciesId; this.lastCameraFrame = 'full';
      this.fitCamera();
    }
    this.solavisEngine.requestImmediateFrame();
  }

  private fitCamera(): void {
    if (!this.currentRoot) return;
    this.lastFramedScaleY = this.modelContainer.scale.y; this.cameraTween = null;
    fitFullBodyCamera(this.modelContainer, this.camera, this.controls);
  }

  private fitPortraitCamera(): void {
    if (!this.currentRoot) return;
    fitRegionCamera(this.modelContainer, this.camera, this.controls, {
      bandMin: 0.45, bandMax: 1, heightScale: 0.72, preferBone: this.headBone, boneYBias: -0.18, minDistance: 0.85,
    });
  }

  private syncCharacterFaceAnchors(avatar: CharacterAvatarDto, force = false): void {
    const modelUrl = this.faceAnchorsModelUrl;
    if (!modelUrl) return;
    const override = avatar.face_anchors ?? null;
    if (!force && override === this.faceAnchorsOverrideSource) return;
    this.faceAnchorsOverrideSource = override;
    const token = ++this.faceAnchorManifestLoadToken;
    void fetchFaceAnchorsManifestForModel({
      modelUrl,
      characterOverride: override,
      isCurrent: () => token === this.faceAnchorManifestLoadToken,
      onBind: (manifest) => { this.liveActCharacterFaceDebug.bindManifest(manifest); this.piercingRuntime.setFaceAnchorsManifest(manifest); },
    });
  }

  private bindHumanoidBones(vrm: VRM | undefined, rigAnalysis: AvatarRigAnalysisResult | undefined): void {
    const bones = resolveHumanoidBones(this.currentRoot, vrm, rigAnalysis);
    const head = bones.headBone;
    this.headBone = head;
    this.leftFootBone = bones.leftFootBone;
    this.rightFootBone = bones.rightFootBone;
    if (head) this.headRestQuaternion.copy(head.quaternion);
  }

  private rebuildLiveActAvatarOutput(): void {
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = this.currentRoot
      ? createLiveActAvatarOutput({
          root: this.currentRoot,
          vrm: this.currentVrm,
          headBone: this.headBone,
          headRestQuaternion: this.headRestQuaternion,
          headScratchEuler: this.headScratchEuler,
          headScratchQuaternion: this.headScratchQuaternion,
        })
      : null;
  }

  private removeCurrentModel(): void {
    this.animationRuntime.stopAll();
    this.idlePoseRuntime.unbind();
    this.clothPhysics.unbind();
    this.modularTraitsRuntime.unbind(); this.piercingRuntime.unbind();
    this.secondaryMotion.unbind();
    if (this.currentRoot) this.solavisLook.detachModel(this.currentRoot);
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
    this.headBone = this.leftFootBone = this.rightFootBone = null;
    this.materialStyleSnapshots = [];
    this.cc03MaterialSnapshots.clear();
    this.hasNativeHeightMorph = this.hasNativeBuildMorph = this.loadedModelIsFirstPartyMaster = false;
    this.pendingMorph = null;
    this.currentSpeciesId = this.lastFramedSpeciesId = null;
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
    this.clothPhysics.dispose();
    this.modularTraitsRuntime.dispose(); this.piercingRuntime.dispose();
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
    this.detachContextLoss();
    this.secondaryMotion.dispose(); this.solavisLook.dispose();
    this.postFx.dispose();
    this.iblManager.dispose(this.scene);
    disposeStudioSceneResources(this.scene, this.styleLights);
    this.solavisEngine.dispose({ forceContextLoss: true });
  }
}
