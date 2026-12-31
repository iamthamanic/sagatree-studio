/** atlas-three-runtime — Productive interactive Three.js Atlas engine (ADR-ST-11 / V7-V17). */
import * as THREE from 'three';
import { createSolavisRenderer, type SolavisEngine } from '../../solavis-engine';
import {
  buildAtlasStreamingAuthScopeKey, createAtlasWorldCameraState, sampleHeightfield, type AtlasAtmosphereState, type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId, type AtlasMapPin, type TerraConaBuildingEditsState, type AtlasMapScale,
  type AtlasReferenceImageLayer, type AtlasWorldCameraState, type AtlasWorldSceneMapInput, type AtlasWorldScenePlan,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import { AtlasThreeMultiMapGraph, type AtlasThreeMultiMapStats, type AtlasThreeWorldMapSource } from './atlas-three-multimap';
import { AtlasThreeReferenceImageLayer } from './atlas-three-reference-image';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { autoAtlasThreePitchForSpan, buildAtlasThreeCameraRig, type AtlasThreeCameraMode, type AtlasThreeCameraView } from './atlas-three-camera';
import { ATLAS_THREE_SURFACES, type AtlasThreeLook, type AtlasThreeScenePlan, type AtlasThreeSurfaceKey } from './atlas-three-scene';
import type { AtlasThreeFogOverlayHandle } from './atlas-three-play-objects';
import { AtlasThreeRainSystem } from './atlas-three-atmosphere';
import { AtlasThreeMaterialKit, type AtlasThreeMaterialKitStats } from './atlas-three-material-kit';
import { sampleTerraConaBaseElevation, sampleTerraConaReliefElevation, type TerraConaMapStyle } from '../../../domains/world/terra-cona';
import type { AtlasThreeTerraConaLayer, AtlasThreeTerraConaStats, TerraConaBuildingPickHit } from './atlas-three-terra-cona';
import {
  EMPTY_TERRA_CONA_STATS, type AtlasThreeLightingMode, type AtlasThreeProjectedPin,
  type AtlasThreeRuntimeConfig, type AtlasThreeStyleMode,
} from './atlas-three-runtime-shaders';
import { AtlasThreeRuntimeFx } from './atlas-three-runtime-fx';
import { AtlasThreeThirdPersonController } from './atlas-three-third-person';
import { disposeActiveCityWaterHeightTexture } from './atlas-three-city-world-carver-state';
import { createAtlasThreeEnvironmentRig, disposeAtlasThreeEnvironmentRig, type AtlasThreeEnvironmentRig } from './atlas-three-environment-rig';
import { type AtlasThreeScatterTierMesh, type AtlasThreeSmokePuff, type AtlasThreeTorchLight } from './atlas-three-single-scene-builder';
import { updateAtlasThreeSelectionGizmo } from './atlas-three-gizmo';
import { type LightingSyncCache } from './atlas-three-lighting-sync';
import { type AtlasThreeZoomAnchor } from './atlas-three-camera-ops';
import {
  buildAtlasThreeAtmosphereStats, buildAtlasThreeStreamingStats, readAtlasThreeRendererInfo, type AtlasThreeAtmosphereStats,
  type AtlasThreeRendererInfo, type AtlasThreeStreamingStats,
} from './atlas-three-runtime-stats';
import { pickAtlasThreeCanonicalId, projectAtlasThreeFeatureIdToScreen } from './atlas-three-picking';
import {
  applyRuntimeReferenceImage, applyRuntimeTerraConaMapStyle, ensureRuntimeTerraConaLayer, listRuntimeTerraConaBuildings,
  pickRuntimeTerraConaBuilding, projectRuntimeTerraConaBuilding, setRuntimeTerraConaHighlight,
} from './atlas-three-runtime-terra-cona';
import {
  applyRuntimeLodTierVisibility, applyRuntimeScaleQualityHints, applyRuntimeSceneState, applyRuntimeStreamingAuthScope,
  applyRuntimeStyleToMaterials, applyRuntimeTerraConaPresentation, applyRuntimeTerraConaWorldOverride, applyRuntimeWorldSceneGraph,
  applyRuntimeLiveTerrainSculpt, computeRuntimeEffectiveLodSpan, resolveRuntimeMaterial, updateRuntimeStreamingAuthScopeKey, type RuntimeStateSceneInput,
} from './atlas-three-runtime-state';
import {
  applyRuntimeView,
  frameRuntimeContentBounds,
  orbitRuntimeByDelta,
  panRuntimeByScreenDelta,
  pickRuntimeWorldPointAtScreen,
  projectRuntimeWorldPointToScreen,
  projectRuntimeWorldPoints,
  resetRuntimeCamera,
  screenToRuntimeGround,
  setRuntimePlacementPreview,
  setRuntimeRoadSplinePreview,
  setRuntimeTerrainBrushPreview,
  setRuntimeZonePropPreview,
  zoomRuntimeByFactorAtScreen,
} from './atlas-three-runtime-viewport';
import type { AtlasThreeTerrainBrushSpec } from './atlas-three-terrain-brush';
import type { AtlasThreeRoadSplinePreviewSpec } from './atlas-three-road-spline-preview';
import type { AtlasThreeZonePropPreviewSpec } from './atlas-three-zone-prop-preview';
import {
  clearRuntimeRoot,
  emitRuntimeProjectedPins,
  ensureRuntimeScene,
  hasRuntimeSharedWorldTerrain,
  syncRuntimeActiveCamera,
  syncRuntimeCameraAndLighting,
} from './atlas-three-runtime-scene-sync';
import {
  stepRuntimeFrame,
} from './atlas-three-runtime-loop';

export type {
  AtlasThreeLightingMode,
  AtlasThreeProjectedPin,
  AtlasThreeRuntimeConfig,
  AtlasThreeStyleMode,
};

export class AtlasThreeRuntime {
  private readonly solavisEngine: SolavisEngine;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly midDetailGroup = new THREE.Group();
  private readonly nearDetailGroup = new THREE.Group();
  private readonly multiMap: AtlasThreeMultiMapGraph;
  private worldMaps: readonly AtlasWorldSceneMapInput[] = [];
  private terraCona: AtlasThreeTerraConaLayer | null = null;
  private terraConaLoad: Promise<void> | null = null;
  private terraConaEnabled = false;
  private terraConaMapStyle: TerraConaMapStyle = 'satellite';
  private readonly scratchProjVec = new THREE.Vector3();
  private terraConaBuildingEdits: TerraConaBuildingEditsState | null = null;
  private terraConaSettlementCapital: string | null = null;
  private terraConaSyncAt = 0;
  private worldSources = new Map<string, AtlasThreeWorldMapSource>();
  private worldScenePlan: AtlasWorldScenePlan | null = null;
  private focusTargetMapId: string | null = null;
  private lastReportedEditorMapId: string | null | undefined = undefined;
  private clearRootCount = 0;
  private lodTier: AtlasGeometryLodTier = 'mid';
  private scatterInstanceCount = 0;
  private singleDocMaxElevation = 0;
  private readonly lightingCache: LightingSyncCache = {
    cachedWorldElevKey: '',
    cachedWorldFocusElev: 0,
    cachedWorldMaxElev: 0,
    lastAtmosphereKey: '',
    lastAtmosphereSpec: null,
    lastFogExpDensity: 0,
    lastShadowHalf: 0,
    lastVisibleGroundSpanWu: 0,
  };
  private readonly scatterTierMeshes: AtlasThreeScatterTierMesh[] = [];
  private activeGizmoAxis: 'x' | 'z' | null = null;
  private readonly envRig: AtlasThreeEnvironmentRig;
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.DirectionalLight();
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.OrthographicCamera();
  private readonly materialKit: AtlasThreeMaterialKit;
  private readonly smokePuffs: AtlasThreeSmokePuff[] = [];
  private readonly torchLights: AtlasThreeTorchLight[] = [];
  private readonly fx: AtlasThreeRuntimeFx;
  private readonly thirdPerson: AtlasThreeThirdPersonController;
  private readonly pickables: THREE.Mesh[] = [];
  private readonly interiorPbrCache = new AtlasThreePbrMapCache(4);
  private readonly interiorPbrMaterials = new Map<AtlasThreeSurfaceKey, THREE.MeshStandardMaterial>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly editPlaneNormal = new THREE.Vector3(0, 1, 0);
  private readonly editPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private presetId: AtlasGraphicsPresetId;
  private doc: UnifiedCanvasDoc | null = null;
  private mapScale: AtlasMapScale = 'world';
  private look: AtlasThreeLook = 'outdoor';
  /** True when SWS active editor (or local look) is indoor — drives meadow/terrain/shadow budgets. */
  private deepIndoorFocus = false;
  private needReapplyTerraConaOverride = false;
  private seed = 'dornhain.unified.v4';
  private hideRoofs = false;
  private hideRoads = false;
  private activeFloorLevel: number | null = null;
  private lightingMode: AtlasThreeLightingMode = 'day';
  private atmosphereState: AtlasAtmosphereState | null = null;
  private readonly tmpHorizon = new THREE.Color();
  private readonly tmpMist = new THREE.Color();
  private readonly sceneBg = new THREE.Color('#98bec3');
  private readonly sceneFog = new THREE.FogExp2('#98bec3', 0.0012);
  private readonly rainSystem: AtlasThreeRainSystem;
  private readonly referenceImageLayer = new AtlasThreeReferenceImageLayer({
    onReady: () => {
      this.renderDirty = true;
    },
  });
  private referenceImageState: AtlasReferenceImageLayer | null = null;
  private referenceImageUrl: string | null = null;
  private styleMode: AtlasThreeStyleMode = 'pbr';
  private showGrid = false;
  private pins: readonly AtlasMapPin[] = [];
  private selectedId: string | null = null;
  private selectedTerraConaBuildingId: string | null = null;
  private gizmoVisible = false;
  private isPlayerView = false;
  private worldId = 'default';
  private ownerId: string | null = null;
  private sagaPublicId: string | null = null;
  private streamingAuthScopeKey = buildAtlasStreamingAuthScopeKey({
    worldId: 'default',
    isPlayerView: false,
    sagaPublicId: null,
  });
  private lastAppliedStyleMode: AtlasThreeStyleMode | null = null;
  private lastAppliedStyleLook: AtlasThreeLook | null = null;
  private lastAppliedMaterialCount = -1;
  private lastAppliedMaterialMutationVersion = -1;
  private lastAppliedMultiMapGroupCount = -1;
  private fogOverlayHandle: AtlasThreeFogOverlayHandle | null = null;
  private plan: AtlasThreeScenePlan | null = null;
  private sceneKey = '';
  private docRevision = 0;
  private manualPitchOverride = false;
  private view: AtlasThreeCameraView = {
    mode: 'diorama-oblique',
    x: 775,
    z: 775,
    span: 660,
    yawRad: 0.42,
    pitchRad: autoAtlasThreePitchForSpan('diorama-oblique', 660),
  };
  private targetView: AtlasThreeCameraView = { ...this.view };
  /** Active cursor-pinned 3D world anchor maintained across every intermediate damped frame (Phase A). */
  private zoomAnchor: AtlasThreeZoomAnchor | null = null;
  private flight: {
    readonly from: AtlasThreeCameraView;
    readonly to: AtlasThreeCameraView;
    readonly startMs: number;
    readonly durationMs: number;
  } | null = null;
  private rafId = 0;
  private startTime = performance.now();
  private lastFrameMs = performance.now();
  private lastCameraNotifyMs = 0;
  private lastIdleRenderMs = 0;
  private renderDirty = true;
  /** Rolling full-rate render FPS (only samples frames that actually call renderer.render). */
  private fpsSamples: number[] = [];
  private lastRenderAtMs = 0;
  private lastFps = 0;
  private worldMapsTopologySig = '';
  private lastPinEmitKey = '';
  private disposed = false;
  private contextLost = false;
  private readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  private readonly onProjectedPins?: (pins: readonly AtlasThreeProjectedPin[]) => void;
  private readonly onContextLostChange?: (lost: boolean) => void;
  private readonly onContextLostListener: (ev: Event) => void;
  private readonly onContextRestoredListener: () => void;

  constructor(private readonly config: AtlasThreeRuntimeConfig) {
    this.presetId = config.presetId;
    this.onCameraChange = config.onCameraChange;
    this.onProjectedPins = config.onProjectedPins;
    this.onContextLostChange = config.onContextLostChange;

    this.solavisEngine = createSolavisRenderer({
      canvas: config.canvas,
      qualityTier: config.presetId,
      antialias: config.presetId !== 'lite',
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      shadowMapEnabled: true,
      shadowMapType: THREE.PCFShadowMap,
    });
    this.renderer = this.solavisEngine.renderer;
    this.applyQualityProfile(config.presetId);

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.materialKit = new AtlasThreeMaterialKit({
      presetId: config.presetId,
      maxAnisotropy: aniso,
      seed: this.seed,
      authScope: {
        worldId: this.worldId,
        ownerId: this.ownerId,
        visibility: this.isPlayerView ? 'player' : 'gm',
        sagaPublicId: this.sagaPublicId,
      },
    });
    this.envRig = createAtlasThreeEnvironmentRig();
    this.fx = new AtlasThreeRuntimeFx(this.renderer, this.scene, this.envRig, () => {
      this.renderDirty = true;
    });
    this.thirdPerson = new AtlasThreeThirdPersonController(this.scene, () => { this.renderDirty = true; }, this.fx.isSoftwareWebGl());
    this.sun.castShadow = true;
    this.scene.add(
      this.envRig.skyDome,
      this.envRig.infiniteOcean,
      this.envRig.infiniteMeadow,
      this.envRig.gridMesh,
      this.hemi,
      this.sun,
      this.sun.target,
      this.fill,
      this.fill.target,
      this.root,
      this.envRig.gizmoGroup, this.envRig.placementGhostGroup, this.envRig.terrainBrush.group, this.envRig.roadSplinePreview.group, this.envRig.committedSplineRoadsHost, this.envRig.zonePropPreview.group, this.envRig.committedStreetPropsHost,
    );

    this.onContextLostListener = (ev: Event) => {
      ev.preventDefault();
      this.contextLost = true;
      this.rainSystem.handleContextLost();
      this.fx.handleContextLost();
      this.referenceImageLayer.handleContextLost();
      this.onContextLostChange?.(true);
    };
    this.onContextRestoredListener = () => {
      if (this.disposed) return;
      this.contextLost = false;
      this.fx.handleContextRestored(() => {
        this.renderDirty = true;
      });
      this.envRig.haloTex.needsUpdate = true;
      this.envRig.aoTex.needsUpdate = true;
      this.envRig.mistTex.needsUpdate = true;
      this.materialKit.handleContextRestored();
      this.multiMap.worldTerrain.handleContextRestored();
      this.terraCona?.handleContextRestored();
      this.referenceImageLayer.handleContextRestored();
      this.lightingCache.lastAtmosphereSpec = null;
      this.lightingCache.lastAtmosphereKey = '';
      this.sceneKey = '';
      this.renderDirty = true;
      this.onContextLostChange?.(false);
    };
    this.rainSystem = new AtlasThreeRainSystem(this.scene);
    this.scene.add(this.referenceImageLayer.group);
    this.multiMap = new AtlasThreeMultiMapGraph(
      (key, seedOverride) => this.getMaterial(key, seedOverride),
      this.envRig.waterMat,
      this.envRig.aoMat,
      {
        register: (base, clone) => this.materialKit.registerMaterialClone(base, clone),
        unregister: (clone) => this.materialKit.unregisterMaterialClone(clone),
      },
    );
    this.multiMap.worldTerrain.setPresetId(this.presetId);
    this.scene.add(this.multiMap.rootGroup);
    config.canvas.addEventListener('webglcontextlost', this.onContextLostListener);
    config.canvas.addEventListener('webglcontextrestored', this.onContextRestoredListener);

    this.startLoop();
  }

  applyQualityProfile(presetId: AtlasGraphicsPresetId): void {
    if (this.disposed) return;
    this.presetId = presetId;
    this.applyScaleQualityHints();
    const shadowSize = presetId === 'high' ? 2048 : 1024;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.enabled = true;
    const prevShadow = this.sun.shadow.mapSize.x;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    if (prevShadow !== shadowSize && this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.radius = presetId === 'high' ? 3 : 1.5;
    this.sun.castShadow = true;
    this.materialKit?.applyPreset(presetId);
    this.multiMap?.worldTerrain.setPresetId(presetId);
    this.lastAppliedStyleMode = null;
    if (this.materialKit) {
      this.applyStyleToMaterials(true);
    }
    this.sceneKey = '';
    this.renderDirty = true;
  }

  /**
   * Indoor / settlement scale DPR cap without flipping shadow modes/targets
   * (avoiding SwiftShader full-scene shader recompilations during zoom transitions).
   */

  private ctx() {
    const s = this;
    return {
      config: s.config, renderer: s.renderer, scene: s.scene, root: s.root,
      midDetailGroup: s.midDetailGroup, nearDetailGroup: s.nearDetailGroup,
      multiMap: s.multiMap, thirdPerson: s.thirdPerson, envRig: s.envRig, fx: s.fx, hemi: s.hemi, sun: s.sun, fill: s.fill,
      rainSystem: s.rainSystem, referenceImageLayer: s.referenceImageLayer,
      lightingCache: s.lightingCache, groundPlane: s.groundPlane,
      editPlane: s.editPlane, editPlaneNormal: s.editPlaneNormal, raycaster: s.raycaster,
      scratchProjVec: s.scratchProjVec, tmpHorizon: s.tmpHorizon, tmpMist: s.tmpMist,
      sceneBg: s.sceneBg, sceneFog: s.sceneFog, materialKit: s.materialKit,
      interiorPbrCache: s.interiorPbrCache, interiorPbrMaterials: s.interiorPbrMaterials,
      pickables: s.pickables, scatterTierMeshes: s.scatterTierMeshes,
      smokePuffs: s.smokePuffs, torchLights: s.torchLights, presetId: s.presetId,
      startTime: s.startTime, onCameraChange: s.onCameraChange, onProjectedPins: s.onProjectedPins,
      getActivePickables: () => s.getActivePickables(),
      getMaterial: (k: AtlasThreeSurfaceKey, so?: string) => s.getMaterial(k, so),
      getWorldCameraState: () => s.getWorldCameraState(),
      setWorldCameraState: (n: AtlasWorldCameraState, a?: boolean, o?: { readonly preserveMinSpan?: boolean }) => s.setWorldCameraState(n, a, o),
      setActiveGizmoAxis: (a: 'x' | 'z' | null) => s.setActiveGizmoAxis(a),
      updateStreamingAuthScopeKey: () => s.updateStreamingAuthScopeKey(),
      applyScaleQualityHints: (fi?: boolean) => s.applyScaleQualityHints(fi),
      applyStyleToMaterials: (mm?: boolean) => s.applyStyleToMaterials(mm),
      applyTerraConaWorldOverride: () => s.applyTerraConaWorldOverride(),
      ensureTerraConaLayer: () => s.ensureTerraConaLayer(),
      ensureScene: (dt?: number) => s.ensureScene(dt),
      syncActiveCamera: (w: number, h: number) => s.syncActiveCamera(w, h),
      syncCameraAndLighting: (w: number, h: number, e: number) => s.syncCameraAndLighting(w, h, e),
      emitProjectedPins: (w: number, h: number) => s.emitProjectedPins(w, h),
      setView: (n: Partial<AtlasThreeCameraView>, a?: boolean, o?: { readonly manualPitch?: boolean; readonly preserveMinSpan?: boolean; readonly durationMs?: number }) => s.setView(n, a, o),
      pickWorldPointAtScreen: (px: number, py: number) => s.pickWorldPointAtScreen(px, py),
      zoomByFactorAtScreen: (f: number, px: number, py: number) => s.zoomByFactorAtScreen(f, px, py),
      computeEffectiveLodSpan: () => s.computeEffectiveLodSpan(),
      applyLodTierVisibility: () => s.applyLodTierVisibility(),
      updateSelectionGizmo: () => s.updateSelectionGizmo(),
      clearRoot: () => s.clearRoot(),
      get doc() { return s.doc; }, set doc(v) { s.doc = v; }, get docRevision() { return s.docRevision; }, set docRevision(v) { s.docRevision = v; }, get mapScale() { return s.mapScale; }, set mapScale(v) { s.mapScale = v; },
      get deepIndoorFocus() { return s.deepIndoorFocus; }, set deepIndoorFocus(v) { s.deepIndoorFocus = v; }, get look() { return s.look; }, set look(v) { s.look = v; }, get seed() { return s.seed; }, set seed(v) { s.seed = v; },
      get hideRoofs() { return s.hideRoofs; }, set hideRoofs(v) { s.hideRoofs = v; }, get hideRoads() { return s.hideRoads; }, set hideRoads(v) { s.hideRoads = v; }, get activeFloorLevel() { return s.activeFloorLevel; }, set activeFloorLevel(v) { s.activeFloorLevel = v; },
      get lightingMode() { return s.lightingMode; }, set lightingMode(v) { s.lightingMode = v; }, get atmosphereState() { return s.atmosphereState; }, set atmosphereState(v) { s.atmosphereState = v; }, get styleMode() { return s.styleMode; }, set styleMode(v) { s.styleMode = v; },
      get showGrid() { return s.showGrid; }, set showGrid(v) { s.showGrid = v; }, get pins() { return s.pins; }, set pins(v) { s.pins = v; }, get selectedId() { return s.selectedId; }, set selectedId(v) { s.selectedId = v; },
      get selectedTerraConaBuildingId() { return s.selectedTerraConaBuildingId; }, set selectedTerraConaBuildingId(v) { s.selectedTerraConaBuildingId = v; }, get gizmoVisible() { return s.gizmoVisible; }, set gizmoVisible(v) { s.gizmoVisible = v; }, get isPlayerView() { return s.isPlayerView; }, set isPlayerView(v) { s.isPlayerView = v; },
      get worldId() { return s.worldId; }, set worldId(v) { s.worldId = v; }, get ownerId() { return s.ownerId; }, set ownerId(v) { s.ownerId = v; }, get sagaPublicId() { return s.sagaPublicId; }, set sagaPublicId(v) { s.sagaPublicId = v; },
      get streamingAuthScopeKey() { return s.streamingAuthScopeKey; }, set streamingAuthScopeKey(v) { s.streamingAuthScopeKey = v; }, get lastAppliedStyleMode() { return s.lastAppliedStyleMode; }, set lastAppliedStyleMode(v) { s.lastAppliedStyleMode = v; }, get lastAppliedStyleLook() { return s.lastAppliedStyleLook; }, set lastAppliedStyleLook(v) { s.lastAppliedStyleLook = v; },
      get lastAppliedMaterialCount() { return s.lastAppliedMaterialCount; }, set lastAppliedMaterialCount(v) { s.lastAppliedMaterialCount = v; }, get lastAppliedMaterialMutationVersion() { return s.lastAppliedMaterialMutationVersion; }, set lastAppliedMaterialMutationVersion(v) { s.lastAppliedMaterialMutationVersion = v; }, get lastAppliedMultiMapGroupCount() { return s.lastAppliedMultiMapGroupCount; }, set lastAppliedMultiMapGroupCount(v) { s.lastAppliedMultiMapGroupCount = v; },
      get lastPinEmitKey() { return s.lastPinEmitKey; }, set lastPinEmitKey(v) { s.lastPinEmitKey = v; }, get renderDirty() { return s.renderDirty; }, set renderDirty(v) { s.renderDirty = v; }, get worldMaps() { return s.worldMaps; }, set worldMaps(v) { s.worldMaps = v; },
      get worldSources() { return s.worldSources; }, set worldSources(v) { s.worldSources = v; }, get worldMapsTopologySig() { return s.worldMapsTopologySig; }, set worldMapsTopologySig(v) { s.worldMapsTopologySig = v; }, get worldScenePlan() { return s.worldScenePlan; }, set worldScenePlan(v) { s.worldScenePlan = v; },
      get focusTargetMapId() { return s.focusTargetMapId; }, set focusTargetMapId(v) { s.focusTargetMapId = v; }, get lastReportedEditorMapId() { return s.lastReportedEditorMapId; }, set lastReportedEditorMapId(v) { s.lastReportedEditorMapId = v; }, get sceneKey() { return s.sceneKey; }, set sceneKey(v) { s.sceneKey = v; },
      get lodTier() { return s.lodTier; }, set lodTier(v) { s.lodTier = v; }, get terraCona() { return s.terraCona; }, set terraCona(v) { s.terraCona = v; }, get terraConaLoad() { return s.terraConaLoad; }, set terraConaLoad(v) { s.terraConaLoad = v; }, get terraConaEnabled() { return s.terraConaEnabled; }, set terraConaEnabled(v) { s.terraConaEnabled = v; },
      get terraConaMapStyle() { return s.terraConaMapStyle; }, set terraConaMapStyle(v) { s.terraConaMapStyle = v; }, get terraConaBuildingEdits() { return s.terraConaBuildingEdits; }, set terraConaBuildingEdits(v) { s.terraConaBuildingEdits = v; }, get terraConaSettlementCapital() { return s.terraConaSettlementCapital; }, set terraConaSettlementCapital(v) { s.terraConaSettlementCapital = v; },
      get terraConaSyncAt() { return s.terraConaSyncAt; }, set terraConaSyncAt(v) { s.terraConaSyncAt = v; }, get needReapplyTerraConaOverride() { return s.needReapplyTerraConaOverride; }, set needReapplyTerraConaOverride(v) { s.needReapplyTerraConaOverride = v; }, get referenceImageState() { return s.referenceImageState; }, set referenceImageState(v) { s.referenceImageState = v; },
      get referenceImageUrl() { return s.referenceImageUrl; }, set referenceImageUrl(v) { s.referenceImageUrl = v; }, get camera() { return s.camera; }, set camera(v) { s.camera = v; }, get fogOverlayHandle() { return s.fogOverlayHandle; }, set fogOverlayHandle(v) { s.fogOverlayHandle = v; },
      get plan() { return s.plan; }, set plan(v) { s.plan = v; }, get clearRootCount() { return s.clearRootCount; }, set clearRootCount(v) { s.clearRootCount = v; }, get scatterInstanceCount() { return s.scatterInstanceCount; }, set scatterInstanceCount(v) { s.scatterInstanceCount = v; },
      get singleDocMaxElevation() { return s.singleDocMaxElevation; }, set singleDocMaxElevation(v) { s.singleDocMaxElevation = v; }, get view() { return s.view; }, set view(v) { s.view = v; }, get targetView() { return s.targetView; }, set targetView(v) { s.targetView = v; },
      get zoomAnchor() { return s.zoomAnchor; }, set zoomAnchor(v) { s.zoomAnchor = v; }, get flight() { return s.flight; }, set flight(v) { s.flight = v; }, get manualPitchOverride() { return s.manualPitchOverride; }, set manualPitchOverride(v) { s.manualPitchOverride = v; },
      get disposed() { return s.disposed; }, get rafId() { return s.rafId; }, set rafId(v) { s.rafId = v; }, get contextLost() { return s.contextLost; }, get lastFrameMs() { return s.lastFrameMs; }, set lastFrameMs(v) { s.lastFrameMs = v; },
      get lastCameraNotifyMs() { return s.lastCameraNotifyMs; }, set lastCameraNotifyMs(v) { s.lastCameraNotifyMs = v; }, get lastIdleRenderMs() { return s.lastIdleRenderMs; }, set lastIdleRenderMs(v) { s.lastIdleRenderMs = v; }, get lastRenderAtMs() { return s.lastRenderAtMs; }, set lastRenderAtMs(v) { s.lastRenderAtMs = v; },
      get lastFps() { return s.lastFps; }, set lastFps(v) { s.lastFps = v; }, get fpsSamples() { return s.fpsSamples; }, set fpsSamples(v) { s.fpsSamples = v; },
    };
  }

  private applyScaleQualityHints(forceIndoor = false): void {
    applyRuntimeScaleQualityHints(this.ctx(), forceIndoor);
  }

  setSceneState(input: RuntimeStateSceneInput): void {
    applyRuntimeSceneState(this.ctx(), input);
  }

  setActiveFloorLevel(level: number | null): void {
    const normalized = level === null ? null : Math.round(level);
    if (this.activeFloorLevel === normalized) return;
    this.activeFloorLevel = normalized;
    this.docRevision += 1;
    this.sceneKey = '';
    this.renderDirty = true;
  }

  private applyStyleToMaterials(applyToMultiMap = false): void {
    applyRuntimeStyleToMaterials(this.ctx(), applyToMultiMap);
  }

  setFocusTargetMapId(mapId: string | null): void {
    this.focusTargetMapId = mapId;
    this.renderDirty = true;
  }

  isFlightActive(): boolean {
    return this.flight !== null;
  }

  getActiveScenePlan(): AtlasWorldScenePlan | null {
    return this.worldScenePlan;
  }

  private applyTerraConaWorldOverride(): void {
    applyRuntimeTerraConaWorldOverride(this.ctx());
  }

  setTerraConaPresentation(input: {
    readonly enabled: boolean;
    readonly settlementCapital?: string | null;
    readonly buildingEdits?: TerraConaBuildingEditsState | null;
  }): void {
    applyRuntimeTerraConaPresentation(this.ctx(), input);
  }

  getTerraConaBuildingCanvasTransform(
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingCanvasTransform(buildingId);
  }

  terraConaCanvasPointToWorld(canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } { return this.terraCona ? this.terraCona.canvasPointToWorld(canvasX, canvasZ) : { x: canvasX, z: canvasZ }; }
  getTerraConaSettlementTransform() { return this.terraCona?.getSettlementTransform() ?? null; }
  getTerrainWaterLevel(): number | null { const wt = hasRuntimeSharedWorldTerrain({ worldMaps: this.worldMaps, terraConaEnabled: this.terraConaEnabled, mapScale: this.mapScale, look: this.look, deepIndoorFocus: this.deepIndoorFocus }) ? this.multiMap.worldTerrain.getSource() : null; if (wt) return wt.waterLevel; const hf = this.doc?.heightfield && !this.doc.heightfield.biomeOnly ? this.doc.heightfield : null; if (hf) return hf.waterLevel; return this.terraConaEnabled && this.mapScale === 'world' ? 0 : null; }
  snapTerraConaWorldPointToStreet(worldX: number, worldZ: number) { return this.terraCona?.snapWorldPointToActiveStreet(worldX, worldZ) ?? null; }
  setTerrainBrushPreview(spec: AtlasThreeTerrainBrushSpec | null): void { setRuntimeTerrainBrushPreview(this.ctx(), spec); }
  setTerrainContourLines(enabled: boolean): void { this.multiMap.setTerrainContourLines(enabled); this.renderDirty = true; }
  applyLiveTerrainSculpt(hf: import('../../../domains/world/atlas').AtlasHeightfield, dirtyBounds: import('../../../domains/world/atlas').AtlasWorldTerrainBounds): number { return applyRuntimeLiveTerrainSculpt(this.ctx(), hf, dirtyBounds); }
  setRoadSplinePreview(spec: AtlasThreeRoadSplinePreviewSpec | null): void { setRuntimeRoadSplinePreview(this.ctx(), spec); }
  setZonePropPreview(spec: AtlasThreeZonePropPreviewSpec | null): void { setRuntimeZonePropPreview(this.ctx(), spec); }

  getTerraConaBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingHitById(buildingId);
  }

  setReferenceImagePresentation(input: { readonly layer: AtlasReferenceImageLayer | null | undefined; readonly resolvedUrl: string | null }): void { applyRuntimeReferenceImage(this.ctx(), input); }
  setTerraConaMapStyle(style: TerraConaMapStyle): void { applyRuntimeTerraConaMapStyle(this.ctx(), style); }
  getTerraConaMapStyle(): TerraConaMapStyle {
    return this.terraConaMapStyle;
  }



  projectWorldPoints(points: readonly { readonly id: string; readonly x: number; readonly z: number }[]) {
    return projectRuntimeWorldPoints(this.ctx(), points);
  }

  getTerraConaStats(): AtlasThreeTerraConaStats {
    return this.terraCona?.getStats() ?? EMPTY_TERRA_CONA_STATS;
  }

  pickTerraConaBuildingAtScreen(px: number, py: number): TerraConaBuildingPickHit | null { return pickRuntimeTerraConaBuilding(this.ctx(), px, py); }
  setTerraConaBuildingHighlight(kind: 'hover' | 'selected', hit: TerraConaBuildingPickHit | null): void { setRuntimeTerraConaHighlight(this.ctx(), kind, hit); }
  listTerraConaBuildings(capital?: string): readonly TerraConaBuildingPickHit[] { return listRuntimeTerraConaBuildings(this.ctx(), capital); }
  projectTerraConaBuildingToScreen(buildingId: string): { readonly px: number; readonly py: number; readonly visible: boolean } | null { return projectRuntimeTerraConaBuilding(this.ctx(), buildingId); }
  private ensureTerraConaLayer(): void { ensureRuntimeTerraConaLayer(this.ctx()); }
  setWorldSceneGraph(input: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  }): void {
    applyRuntimeWorldSceneGraph(this.ctx(), input);
  }

  getWorldCameraState(): AtlasWorldCameraState {
    return createAtlasWorldCameraState({
      focusWorld: { x: this.view.x, y: this.view.z, z: 0 },
      span: this.view.span,
      yawRad: this.view.yawRad,
      pitchRad: this.view.pitchRad,
      projection: this.view.mode,
    });
  }

  setWorldCameraState(
    state: AtlasWorldCameraState,
    animate = false,
    opts?: { readonly preserveMinSpan?: boolean },
  ): void {
    this.setView(
      {
        mode: state.projection,
        x: state.focusWorld.x,
        z: state.focusWorld.y,
        span: state.span,
        yawRad: state.yawRad,
        pitchRad: state.pitchRad,
      },
      animate,
      opts,
    );
  }


  panByScreenDelta(deltaPxX: number, deltaPxY: number): AtlasThreeCameraView {
    if (this.thirdPerson.isActive()) { this.thirdPerson.orbitCamera(-deltaPxX * 0.006, -deltaPxY * 0.004); this.renderDirty = true; return { ...this.view }; }
    return panRuntimeByScreenDelta(this.ctx(), deltaPxX, deltaPxY);
  }

  orbitByDelta(deltaYawRad: number, deltaPitchRad: number): AtlasThreeCameraView {
    if (this.thirdPerson.isActive()) { this.thirdPerson.orbitCamera(deltaYawRad, deltaPitchRad); this.renderDirty = true; return { ...this.view }; }
    return orbitRuntimeByDelta(this.ctx(), deltaYawRad, deltaPitchRad);
  }
  enterThirdPerson(avatarId?: 'feminine' | 'masculine' | 'neutral') {
    const col = this.terraCona?.getActiveCityCollisionData() ?? { obstacleObbs: [], bridgeDecks: [], waterLevel: 0 };
    const st = this.thirdPerson.enter({ worldX: this.view.x, worldZ: this.view.z, initialYawRad: this.view.yawRad, avatarId, sampleGroundY: (x, z) => this.sampleTerrainElevation(x, z), waterLevel: col.waterLevel, obstacleObbs: col.obstacleObbs, bridgeDecks: col.bridgeDecks });
    this.view = { ...this.view, mode: 'perspective', x: st.x, z: st.z, y: st.y, span: 14 };
    this.targetView = { ...this.view }; this.renderDirty = true; return this.thirdPerson.getSnapshot();
  }
  exitThirdPerson() {
    const last = this.thirdPerson.exit();
    if (last) { this.view = { ...this.view, mode: 'diorama-oblique', x: last.x, z: last.z, y: last.y, span: 28, yawRad: last.yawRad, pitchRad: 0.78 }; this.targetView = { ...this.view }; }
    this.renderDirty = true; return this.thirdPerson.getSnapshot();
  }
  setThirdPersonAvatar(id: 'feminine' | 'masculine' | 'neutral'): void { this.thirdPerson.setAvatar(id); this.renderDirty = true; }
  setThirdPersonInput(input: { readonly forward: number; readonly right: number; readonly sprint: boolean }): void { this.thirdPerson.setInput(input); if (input.forward !== 0 || input.right !== 0) this.renderDirty = true; }
  isThirdPersonActive(): boolean { return this.thirdPerson.isActive(); }
  getThirdPersonSnapshot() { return this.thirdPerson.getSnapshot(); }

  getMultiMapStats(): AtlasThreeMultiMapStats {
    const stats = this.multiMap.getStats();
    return {
      ...stats,
      clearRootCount: this.clearRootCount,
    };
  }

  getView(): AtlasThreeCameraView {
    return { ...this.view };
  }

  getTargetView(): AtlasThreeCameraView {
    return { ...this.targetView };
  }

  setView(
    next: Partial<AtlasThreeCameraView>,
    animate = false,
    opts?: { readonly manualPitch?: boolean; readonly preserveMinSpan?: boolean; readonly durationMs?: number },
  ): void {
    applyRuntimeView(this.ctx(), next, animate, opts);
  }

  pickWorldPointAtScreen(px: number, py: number) {
    return pickRuntimeWorldPointAtScreen(this.ctx(), px, py);
  }

  zoomByFactorAtScreen(factor: number, px: number, py: number): AtlasThreeCameraView {
    return zoomRuntimeByFactorAtScreen(this.ctx(), factor, px, py);
  }

  zoomAtScreen(deltaY: number, px: number, py: number): AtlasThreeCameraView {
    if (this.thirdPerson.isActive()) { this.thirdPerson.zoomDistance(deltaY); this.renderDirty = true; return { ...this.view }; }
    const clampedDelta = Math.max(-240, Math.min(240, Number.isFinite(deltaY) ? deltaY : 0));
    const factor = Math.exp(clampedDelta * 0.00125);
    return this.zoomByFactorAtScreen(factor, px, py);
  }

  /** Smoothly ease yaw (e.g. clicking the compass dial snaps smoothly back to 0° North). */
  setYawAnimated(yawRad: number): void {
    this.setView({ yawRad }, true);
  }

  flyTo(x: number, z: number, span: number): void {
    this.manualPitchOverride = false;
    this.setView(
      {
        x,
        z,
        span,
        pitchRad: autoAtlasThreePitchForSpan(this.targetView.mode, span),
      },
      true,
    );
  }

  /** Capture the current WebGL frame as a lightweight JPEG data URL for seamless flight transitions. */
  captureFrameDataUrl(): string | null {
    try {
      if (this.disposed || this.contextLost) return null;
      if (this.renderDirty || !this.sceneKey) {
        this.ensureScene();
      }
      const w = Math.max(1, this.config.canvas.clientWidth || 1);
      const h = Math.max(1, this.config.canvas.clientHeight || 1);
      this.syncActiveCamera(w, h);
      this.renderer.render(this.scene, this.camera);
      return this.config.canvas.toDataURL('image/jpeg', 0.84);
    } catch {
      return null;
    }
  }


  frameContentBounds(opts?: { readonly animateFrom?: 'in' | 'out' | null }): void {
    frameRuntimeContentBounds(this.ctx(), opts);
  }

  resetCamera(): void {
    resetRuntimeCamera(this.ctx());
  }

  setPlacementPreview(preview: { readonly x: number; readonly z: number; readonly y?: number; readonly radius: number; readonly angleDeg: number; readonly widthScale?: number; readonly width?: number; readonly depth?: number } | null): void {
    setRuntimePlacementPreview(this.ctx(), preview);
  }

  screenToGround(px: number, py: number, elevationY?: number) {
    return screenToRuntimeGround(this.ctx(), px, py, elevationY);
  }

  sampleTerrainElevation(wx: number, wz: number): number {
    if (hasRuntimeSharedWorldTerrain({ worldMaps: this.worldMaps, terraConaEnabled: this.terraConaEnabled, mapScale: this.mapScale, look: this.look, deepIndoorFocus: this.deepIndoorFocus }) && this.multiMap.worldTerrain.getSource()) return this.multiMap.worldTerrain.sampleElevation(wx, wz);
    const hf = this.doc?.heightfield && !this.doc.heightfield.biomeOnly ? this.doc.heightfield : null;
    if (this.terraConaEnabled && this.mapScale === 'world') return sampleTerraConaBaseElevation(wx, wz) + (hf?.deltaMode ? sampleHeightfield(hf, wx, wz) : 0);
    return hf ? sampleHeightfield(hf, wx, wz) : 0;
  }

  projectWorldPointToScreen(x: number, z: number, y?: number) {
    return projectRuntimeWorldPointToScreen(this.ctx(), x, z, y);
  }

  /** Read-only WebGL renderer identification (hardware vs software labelling, A.3). */
  getRendererInfo(): AtlasThreeRendererInfo {
    return readAtlasThreeRendererInfo({
      renderer: this.renderer,
      contextLost: this.contextLost,
      fps: this.lastFps,
      deepIndoorFocus: this.deepIndoorFocus,
      mapScale: this.mapScale,
      look: this.look,
    });
  }

  /** Raycast screen pointer against visible transform gizmo axis handles (`x` | `z`). */
  pickGizmoAxis(px: number, py: number): 'x' | 'z' | null {
    if (!this.envRig.gizmoGroup.visible || !this.gizmoVisible) return null;
    const w = this.config.canvas.clientWidth || 1;
    const h = this.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.envRig.gizmoGroup.updateMatrixWorld(true);
    const hits = this.raycaster.intersectObjects([this.envRig.gizmoAxisX, this.envRig.gizmoAxisZ], false);
    const first = hits[0]?.object;
    if (first === this.envRig.gizmoAxisX) return 'x';
    if (first === this.envRig.gizmoAxisZ) return 'z';
    return null;
  }

  /** Highlight active gizmo drag axis (`x` | `z` | null). */
  setActiveGizmoAxis(axis: 'x' | 'z' | null): void {
    if (this.activeGizmoAxis === axis) return;
    this.activeGizmoAxis = axis;
    const matX = this.envRig.gizmoAxisX.material;
    const matZ = this.envRig.gizmoAxisZ.material;
    if (matX instanceof THREE.MeshBasicMaterial) {
      matX.color.setHex(axis === 'x' ? 0xfbbf24 : 0xf59e0b);
      matX.opacity = axis === 'z' ? 0.45 : 0.96;
    }
    if (matZ instanceof THREE.MeshBasicMaterial) {
      matZ.color.setHex(axis === 'z' ? 0x22d3ee : 0x06b6d4);
      matZ.opacity = axis === 'x' ? 0.45 : 0.96;
    }
    this.renderDirty = true;
  }

  getLodTier(): AtlasGeometryLodTier {
    return this.lodTier;
  }

  private getActivePickables(): THREE.Object3D[] {
    if (this.worldMaps.length > 0) {
      return [...this.multiMap.getAllPickables()];
    }
    return this.pickables.filter((obj) => obj.visible);
  }

  /**
   * Project a live Multi-Map / local feature id to canvas pixels from its pickable
   * mesh/instance world center (not a flat ground estimate). Elevated indoor props
   * (e.g. `g.tav.table`) miss ground-plane projectWorldPointToScreen on software GL.
   */
  projectFeatureIdToScreen(
    featureId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean; readonly y: number } | null {
    return projectAtlasThreeFeatureIdToScreen({
      featureId,
      allPickables: this.getActivePickables(),
      projectWorldPointToScreen: (x, z, elevationY) => this.projectWorldPointToScreen(x, z, elevationY),
    });
  }

  /** Raycast screen coordinates to canonical feature ID (tokens -> doors -> objects -> terrain/floors). */
  pickCanonicalId(px: number, py: number): string | null {
    return pickAtlasThreeCanonicalId({
      px,
      py,
      clientWidth: this.config.canvas.clientWidth,
      clientHeight: this.config.canvas.clientHeight,
      raycaster: this.raycaster,
      camera: this.camera,
      allPickables: this.getActivePickables(),
      doc: this.doc,
      hasWorldMaps: this.worldMaps.length > 0,
      worldSources: this.worldSources,
    });
  }

  getRenderedIds(): string[] {
    if (this.worldMaps.length > 0) {
      return this.multiMap.getRenderedIds();
    }
    return [...(this.plan?.ids ?? [])].sort();
  }

  private updateStreamingAuthScopeKey(): void {
    updateRuntimeStreamingAuthScopeKey(this.ctx());
  }

  setStreamingAuthScope(input: {
    readonly worldId?: string;
    readonly ownerId?: string | null;
    readonly sagaPublicId?: string | null;
    readonly isPlayerView?: boolean;
  }): void {
    applyRuntimeStreamingAuthScope(this.ctx(), input);
  }

  getStats(): {
    readonly calls: number;
    readonly triangles: number;
    readonly geometries: number;
    readonly textures: number;
    readonly contextLost: boolean;
    readonly rooms: number;
    readonly clearRootCount: number;
    readonly activeMapCount: number;
    readonly lodTier: AtlasGeometryLodTier;
    readonly scatterInstances: number;
    readonly cameraMode: AtlasThreeCameraMode;
    readonly pitchRad: number;
    readonly yawRad: number;
    readonly fogExpDensity: number;
    readonly shadowHalf: number;
    readonly visibleGroundSpanWu: number;
  } {
    return {
      calls: this.contextLost ? 0 : this.renderer.info.render.calls,
      triangles: this.contextLost ? 0 : this.renderer.info.render.triangles,
      geometries: this.contextLost ? 0 : this.renderer.info.memory.geometries,
      textures: this.contextLost ? 0 : this.renderer.info.memory.textures,
      contextLost: this.contextLost,
      rooms: this.doc?.rooms.length ?? 0,
      clearRootCount: this.clearRootCount,
      activeMapCount: this.worldMaps.length > 0 ? this.multiMap.getStats().groupCount : 1,
      lodTier: this.lodTier,
      scatterInstances:
        this.worldMaps.length > 0 ? this.multiMap.getScatterCount() : this.scatterInstanceCount,
      cameraMode: this.view.mode,
      pitchRad: this.view.pitchRad,
      yawRad: this.view.yawRad,
      fogExpDensity: this.lightingCache.lastFogExpDensity,
      shadowHalf: this.lightingCache.lastShadowHalf,
      visibleGroundSpanWu: this.lightingCache.lastVisibleGroundSpanWu,
    };
  }

  getAtmosphereStats(): AtlasThreeAtmosphereStats {
    return buildAtlasThreeAtmosphereStats({
      cachedSpec: this.lightingCache.lastAtmosphereSpec,
      atmosphereState: this.atmosphereState,
      lightingMode: this.lightingMode,
      presetId: this.presetId,
      seed: this.seed,
      indoor: this.deepIndoorFocus || this.look === 'indoor' || this.mapScale === 'interior',
      isTopDown: this.view.mode === 'ortho-topdown',
      lastFogExpDensity: this.lightingCache.lastFogExpDensity,
      rain: this.rainSystem.getStats(),
    });
  }

  getStreamingStats(): AtlasThreeStreamingStats {
    return buildAtlasThreeStreamingStats({
      presetId: this.presetId,
      worldMapCount: this.worldMaps.length,
      authScopeKey: this.streamingAuthScopeKey,
      multiMapStats: this.multiMap.getStats(),
      contextLost: this.contextLost,
      renderTriangles: this.renderer.info.render.triangles,
    });
  }

  getMaterialKitStats(): AtlasThreeMaterialKitStats {
    return this.materialKit.getStats();
  }

  private getMaterial(key: AtlasThreeSurfaceKey, seedOverride?: string): THREE.Material {
    return resolveRuntimeMaterial(this.ctx(), key, seedOverride);
  }

  private clearRoot(): void {
    clearRuntimeRoot(this.ctx());
  }

  private computeEffectiveLodSpan() {
    return computeRuntimeEffectiveLodSpan(this.ctx());
  }

  private applyLodTierVisibility(): void {
    applyRuntimeLodTierVisibility(this.ctx());
  }

  private ensureScene(dtSec?: number): void {
    ensureRuntimeScene(this.ctx(), dtSec);
  }

  private updateSelectionGizmo(): void {
    updateAtlasThreeSelectionGizmo({
      gizmoGroup: this.envRig.gizmoGroup,
      selectionRing: this.envRig.selectionRing,
      gizmoAxisX: this.envRig.gizmoAxisX,
      gizmoAxisZ: this.envRig.gizmoAxisZ,
      gizmoVisible: this.gizmoVisible,
      selectedId: this.selectedId,
      terraConaEnabled: this.terraConaEnabled,
      selectedTerraConaBuildingId: this.selectedTerraConaBuildingId,
      terraCona: this.terraCona,
      doc: this.doc,
      activeFloorLevel: this.activeFloorLevel,
    });
  }

  private syncActiveCamera(w: number, h: number) {
    return syncRuntimeActiveCamera(this.ctx(), w, h);
  }

  private syncCameraAndLighting(w: number, h: number, elapsedSec: number): void {
    syncRuntimeCameraAndLighting(this.ctx(), w, h, elapsedSec);
  }

  private emitProjectedPins(w: number, h: number): void {
    emitRuntimeProjectedPins(this.ctx(), w, h);
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);
      stepRuntimeFrame(this.ctx(), now);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  setAudioMuted(muted: boolean): void { this.fx.setAudioMuted(muted); }
  setAudioMasterVolume(volume: number): void { this.fx.setAudioMasterVolume(volume); } getAudioState() { return this.fx.getAudioState(); }
  applySolavisStage(stage: import('../../solavis-engine').SolavisStageSnapshot): void { this.fx.applySolavisStage(stage, this.camera); }
  dispose(): void { if (this.disposed) return; this.disposed = true; window.cancelAnimationFrame(this.rafId);
    this.config.canvas.removeEventListener('webglcontextlost', this.onContextLostListener);
    this.config.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredListener);
    this.rainSystem.dispose();
    this.referenceImageLayer.dispose();
    this.scene.remove(this.referenceImageLayer.group);
    this.multiMap.dispose();
    if (this.terraCona) {
      this.scene.remove(this.terraCona.group);
      this.terraCona.dispose();
      this.terraConaBuildingEdits = null;
      this.terraCona = null;
    }
    this.selectedTerraConaBuildingId = null;
    this.setActiveGizmoAxis(null);
    this.envRig.gizmoGroup.visible = false;
    this.clearRoot();
    this.worldSources.clear();
    for (const mat of this.interiorPbrMaterials.values()) mat.dispose();
    this.interiorPbrMaterials.clear();
    this.interiorPbrCache.dispose();
    this.fx.dispose();
    this.thirdPerson.dispose();
    disposeActiveCityWaterHeightTexture();
    this.materialKit.dispose();
    disposeAtlasThreeEnvironmentRig(this.envRig);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.dispose();
    this.hemi.dispose();
    this.fill.dispose();
    this.solavisEngine.dispose({ forceContextLoss: true });
  }
}
