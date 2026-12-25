/**
 * atlas-three-runtime — Productive interactive Three.js Atlas engine (ADR-ST-11 / V7-V17).
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime.ts
 *
 * Features:
 *  - Camera-following INFINITE Ocean / Meadow / Cavern horizon planes + Atmospheric Sky Dome
 *    + exponential FogExp2 so ZERO square edges ever appear at any zoom level.
 *  - Silky Google-Maps inertia zoom & pan with cursor-pinned logarithmic scaling and
 *    automatic zoom-based Diorama pitch curve.
 *  - V7/V8 Dornhain visual craft: procedural PBR textures, PCFShadowMap, ACES Filmic,
 *    ground contact AO discs, animated chimney smoke, alpine peak mist, warm lanterns/torches,
 *    multi-cluster instanced trees/mountains, and PBR / Illustrativ / Cel style presets.
 *  - Interactive 3D Tactical Battle Grid, 3D raycast picking, Cyan/Gold Transform Gizmo,
 *    WebGL context-loss recovery, and screen-projected HTML Place Pins.
 */
import * as THREE from 'three';
import {
  atlasGeometryLodRank,
  buildAtlasStreamingAuthScopeKey,
  buildAtlasWorldScenePlan,
  createAtlasWorldCameraState,
  resolveAtlasGeometryLodTier,
  resolveAtlasStreamingBudget,
  type AtlasAtmosphereState,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
  type AtlasMapPin,
  type TerraConaBuildingEditsState,
  type AtlasMapScale,
  type AtlasReferenceImageLayer,
  type AtlasWorldCameraState,
  type AtlasWorldSceneMapInput,
  type AtlasWorldScenePlan,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import {
  AtlasThreeMultiMapGraph,
  type AtlasThreeMultiMapStats,
  type AtlasThreeWorldMapSource,
} from './atlas-three-multimap';
import { AtlasThreeReferenceImageLayer } from './atlas-three-reference-image';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import {
  autoAtlasThreePitchForSpan,
  buildAtlasThreeCameraRig,
  clampAtlasThreePitch,
  dampAtlasThreeView,
  interpolateAtlasThreeView,
  type AtlasThreeCameraMode,
  type AtlasThreeCameraView,
} from './atlas-three-camera';
import {
  ATLAS_THREE_SURFACES,
  buildAtlasThreeScenePlan,
  type AtlasThreeLook,
  type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey,
} from './atlas-three-scene';
import type { AtlasThreeFogOverlayHandle } from './atlas-three-play-objects';
import { AtlasThreeRainSystem } from './atlas-three-atmosphere';
import {
  AtlasThreeMaterialKit,
  type AtlasThreeMaterialKitStats,
} from './atlas-three-material-kit';
import {
  buildTerraConaWorldHeightfieldSource,
  sampleTerraConaReliefElevation,
  type TerraConaMapStyle,
} from '../../../domains/world/auenwelt';
import type {
  AtlasThreeTerraConaLayer,
  AtlasThreeTerraConaStats,
  TerraConaBuildingPickHit,
} from './atlas-three-terra-cona';

import {
  EMPTY_TERRA_CONA_STATS,
  SURFACE_SPEC_BY_KEY,
  createProceduralWarmEnvMap,
  type AtlasThreeLightingMode,
  type AtlasThreeProjectedPin,
  type AtlasThreeRuntimeConfig,
  type AtlasThreeStyleMode,
} from './atlas-three-runtime-shaders';
import {
  createAtlasThreeEnvironmentRig,
  disposeAtlasThreeEnvironmentRig,
  type AtlasThreeEnvironmentRig,
} from './atlas-three-environment-rig';
import {
  mountAtlasThreeSingleDocScene,
  type AtlasThreeScatterTierMesh,
  type AtlasThreeSmokePuff,
  type AtlasThreeTorchLight,
} from './atlas-three-single-scene-builder';
import { updateAtlasThreeSelectionGizmo } from './atlas-three-gizmo';
import {
  applyAtlasThreeStyleToMaterialKit,
  stepAtlasThreeTerraConaSync,
  syncAtlasThreeLightingAndSurfaces,
  type LightingSyncCache,
} from './atlas-three-lighting-sync';
import {
  pickAtlasThreeWorldPointAtScreen,
  projectAtlasThreePins,
  solveAtlasThreeZoomByFactor,
  type AtlasThreeZoomAnchor,
} from './atlas-three-camera-ops';
import {
  buildAtlasThreeAtmosphereStats,
  buildAtlasThreeStreamingStats,
  readAtlasThreeRendererInfo,
  type AtlasThreeAtmosphereStats,
  type AtlasThreeRendererInfo,
  type AtlasThreeStreamingStats,
} from './atlas-three-runtime-stats';
import {
  pickAtlasThreeCanonicalId,
  projectAtlasThreeFeatureIdToScreen,
} from './atlas-three-picking';

export type {
  AtlasThreeLightingMode,
  AtlasThreeProjectedPin,
  AtlasThreeRuntimeConfig,
  AtlasThreeStyleMode,
};

export class AtlasThreeRuntime {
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
  private envMap: THREE.Texture;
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
    x: 500,
    z: 500,
    span: 430,
    yawRad: 0.42,
    pitchRad: autoAtlasThreePitchForSpan('diorama-oblique', 430),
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

    this.renderer = new THREE.WebGLRenderer({
      canvas: config.canvas,
      antialias: config.presetId !== 'lite',
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.applyQualityProfile(config.presetId);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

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
    this.envMap = createProceduralWarmEnvMap(this.renderer);
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.58;

    this.envRig = createAtlasThreeEnvironmentRig();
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
      this.envRig.gizmoGroup,
      this.envRig.placementGhostGroup,
    );

    this.onContextLostListener = (ev: Event) => {
      ev.preventDefault();
      this.contextLost = true;
      this.rainSystem.handleContextLost();
      this.referenceImageLayer.handleContextLost();
      this.onContextLostChange?.(true);
    };
    this.onContextRestoredListener = () => {
      if (this.disposed) return;
      this.contextLost = false;
      this.envMap.dispose();
      this.envMap = createProceduralWarmEnvMap(this.renderer);
      this.scene.environment = this.envMap;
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
  private applyScaleQualityHints(forceIndoor = false): void {
    const indoor =
      forceIndoor ||
      this.deepIndoorFocus ||
      this.look === 'indoor' ||
      this.mapScale === 'interior';
    const presetId = this.presetId;
    const maxDpr = indoor
      ? presetId === 'high'
        ? 1.5
        : presetId === 'balanced'
          ? 1.25
          : 1
      : presetId === 'high'
        ? 2
        : presetId === 'balanced'
          ? 1.5
          : 1;
    const targetDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (targetDpr !== this.renderer.getPixelRatio()) {
      this.renderer.setPixelRatio(targetDpr);
    }
  }

  setSceneState(input: {
    readonly doc: UnifiedCanvasDoc;
    readonly mapScale: AtlasMapScale;
    readonly look: AtlasThreeLook;
    readonly seed: string;
    readonly hideRoofs: boolean;
    /** Explore/play (Hand tool): hide path/border wire ribbons. */
    readonly hideRoads?: boolean;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly atmosphere?: AtlasAtmosphereState | null;
    readonly styleMode?: AtlasThreeStyleMode;
    readonly showGrid?: boolean;
    readonly pins: readonly AtlasMapPin[];
    readonly selectedId: string | null;
    readonly gizmoVisible: boolean;
    readonly activeFloorLevel?: number | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (this.disposed) return;
    const docChanged = this.doc !== input.doc;
    const scaleChanged = this.mapScale !== input.mapScale;
    const lookChanged = this.look !== input.look;
    const seedChanged = this.seed !== input.seed;
    const roofChanged = this.hideRoofs !== input.hideRoofs;
    const nextHideRoads = Boolean(input.hideRoads);
    const roadsChanged = this.hideRoads !== nextHideRoads;
    const nextFloorLevel = input.activeFloorLevel === undefined ? this.activeFloorLevel : input.activeFloorLevel;
    const floorChanged = this.activeFloorLevel !== nextFloorLevel;
    const nextLightingMode: AtlasThreeLightingMode = input.atmosphere?.timeOfDay ?? input.doc.atmosphere?.timeOfDay ?? input.lightingMode;
    const lightChanged = this.lightingMode !== nextLightingMode;
    const nextStyle = input.styleMode ?? this.styleMode;
    const styleChanged = this.styleMode !== nextStyle;
    const nextPlayerView =
      input.isPlayerView !== undefined ? Boolean(input.isPlayerView) : this.isPlayerView;
    const playerViewChanged = this.isPlayerView !== nextPlayerView;
    const prevHf = this.doc?.heightfield;
    this.doc = input.doc;
    const hf = input.doc?.heightfield;
    if (hf !== prevHf) {
      let maxElev = 0;
      if (hf && !hf.biomeOnly) {
        for (const hv of hf.heights) {
          if (Number.isFinite(hv) && hv > maxElev) maxElev = hv;
        }
      }
      this.singleDocMaxElevation = maxElev;
    }
    this.mapScale = input.mapScale;
    this.look = input.look;
    this.seed = input.seed;
    this.hideRoofs = input.hideRoofs;
    this.hideRoads = nextHideRoads;
    this.activeFloorLevel = nextFloorLevel;
    this.lightingMode = nextLightingMode;
    this.atmosphereState = input.atmosphere ?? input.doc.atmosphere ?? null;
    this.lightingCache.lastAtmosphereKey = '';
    this.styleMode = nextStyle;
    this.isPlayerView = nextPlayerView;
    this.materialKit.setSeed(input.seed);
    this.updateStreamingAuthScopeKey();
    this.showGrid = Boolean(input.showGrid);
    this.envRig.gridMesh.visible = this.showGrid;
    this.pins = input.pins;
    this.selectedId = input.selectedId;
    this.gizmoVisible = input.gizmoVisible;
    if (scaleChanged || lookChanged) {
      this.applyScaleQualityHints();
    }
    if (scaleChanged || hf !== prevHf) {
      this.applyTerraConaWorldOverride();
    }
    if (styleChanged) {
      this.applyStyleToMaterials();
    }
    this.renderDirty = true;
    if (
      docChanged ||
      scaleChanged ||
      lookChanged ||
      seedChanged ||
      roofChanged ||
      roadsChanged ||
      floorChanged ||
      lightChanged ||
      playerViewChanged
    ) {
      this.docRevision += 1;
      this.sceneKey = '';
    }
    this.updateSelectionGizmo();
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
    const matCount = this.materialKit.getLiveMaterialCount();
    const mutationVersion = this.materialKit.getMutationVersion();
    const multiMapGroups = applyToMultiMap ? this.multiMap.getGroupCount() : 0;
    if (
      this.lastAppliedStyleMode === this.styleMode &&
      this.lastAppliedStyleLook === this.look &&
      this.lastAppliedMaterialCount === matCount &&
      this.lastAppliedMaterialMutationVersion === mutationVersion &&
      this.lastAppliedMultiMapGroupCount === multiMapGroups
    ) {
      return;
    }
    this.lastAppliedStyleMode = this.styleMode;
    this.lastAppliedStyleLook = this.look;
    this.lastAppliedMaterialCount = matCount;
    this.lastAppliedMaterialMutationVersion = mutationVersion;
    this.lastAppliedMultiMapGroupCount = multiMapGroups;
    applyAtlasThreeStyleToMaterialKit({
      materialKit: this.materialKit,
      surfaceSpecByKey: SURFACE_SPEC_BY_KEY,
      styleMode: this.styleMode,
      applyToMultiMap,
      multiMap: this.multiMap,
    });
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
    const worldOverride = this.terraConaEnabled && this.mapScale === 'world';
    const userHf = worldOverride ? (this.doc?.heightfield ?? null) : null;
    this.multiMap.setTerraConaHeightfieldOverride(
      worldOverride ? buildTerraConaWorldHeightfieldSource(userHf) : null,
      userHf,
    );
    this.multiMap.worldTerrain.setTerraConaEnabled(worldOverride, () => {
      this.renderDirty = true;
    });
    if (worldOverride) {
      this.multiMap.worldTerrain.setTerraConaMapStyle(this.terraConaMapStyle);
    }
  }

  setTerraConaPresentation(input: {
    readonly enabled: boolean;
    readonly settlementCapital?: string | null;
    readonly buildingEdits?: TerraConaBuildingEditsState | null;
  }): void {
    if (this.disposed) return;
    this.terraConaEnabled = Boolean(input.enabled);
    this.terraConaSettlementCapital = input.settlementCapital ?? null;
    if (input.buildingEdits !== undefined) {
      this.terraConaBuildingEdits = input.buildingEdits;
      this.terraConaSyncAt = 0;
    }
    this.applyTerraConaWorldOverride();
    if (this.terraConaEnabled) this.ensureTerraConaLayer();
    else {
      this.selectedTerraConaBuildingId = null;
      this.setActiveGizmoAxis(null);
      this.updateSelectionGizmo();
    }
    this.renderDirty = true;
  }

  getTerraConaBuildingCanvasTransform(
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingCanvasTransform(buildingId);
  }

  terraConaCanvasPointToWorld(canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } {
    if (!this.terraCona) return { x: canvasX, z: canvasZ };
    return this.terraCona.canvasPointToWorld(canvasX, canvasZ);
  }

  getTerraConaBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    return this.terraCona.getBuildingHitById(buildingId);
  }

  setReferenceImagePresentation(input: {
    readonly layer: AtlasReferenceImageLayer | null | undefined;
    readonly resolvedUrl: string | null;
  }): void {
    if (this.disposed) return;
    this.referenceImageState = input.layer ?? null;
    this.referenceImageUrl = input.resolvedUrl;
    if (this.contextLost) return;
    this.referenceImageLayer.sync({
      layer: this.referenceImageState,
      resolvedUrl: this.referenceImageUrl,
      isPlayerView: this.isPlayerView,
      isSatelliteTopDown: this.view.mode === 'ortho-topdown',
    });
    this.renderDirty = true;
  }

  setTerraConaMapStyle(style: TerraConaMapStyle): void {
    if (this.disposed) return;
    if (this.terraConaMapStyle === style) return;
    this.terraConaMapStyle = style;
    if (this.terraConaEnabled && this.mapScale === 'world') {
      this.multiMap.worldTerrain.setTerraConaMapStyle(style);
    }
    this.terraConaSyncAt = 0;
    this.renderDirty = true;
  }

  getTerraConaMapStyle(): TerraConaMapStyle {
    return this.terraConaMapStyle;
  }

  /** Batch projection of world points to screen pixels for Terra Cona map labels (reuses scratch vector). */
  projectWorldPoints(
    points: readonly { readonly id: string; readonly x: number; readonly z: number }[],
  ): Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> {
    if (this.disposed) return [];
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const pad = 48;
    const out: Array<{ readonly id: string; readonly left: number; readonly top: number; readonly visible: boolean }> = [];
    this.camera.updateMatrixWorld();
    const v = this.scratchProjVec;
    const isWorld = this.mapScale === 'world' && this.worldMaps.length > 0;
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i]!;
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) continue;
      const rawElev = isWorld
        ? this.multiMap.worldTerrain.sampleElevation(pt.x, pt.z)
        : this.mapScale === 'world'
          ? sampleTerraConaReliefElevation(pt.x, pt.z)
          : 0;
      const y = Number.isFinite(rawElev) ? Math.max(0.6, rawElev + 1.2) : 1.0;
      v.set(pt.x, y, pt.z).project(this.camera);
      const left = ((v.x + 1) * 0.5) * w;
      const top = ((1 - v.y) * 0.5) * h;
      const visible =
        v.z >= -1 && v.z <= 1 && left >= -pad && left <= w + pad && top >= -pad && top <= h + pad;
      out.push({ id: pt.id, left, top, visible });
    }
    return out;
  }

  getTerraConaStats(): AtlasThreeTerraConaStats {
    return this.terraCona?.getStats() ?? EMPTY_TERRA_CONA_STATS;
  }

  pickTerraConaBuildingAtScreen(px: number, py: number): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.terraCona.pickBuilding(this.raycaster);
  }

  setTerraConaBuildingHighlight(
    kind: 'hover' | 'selected',
    hit: TerraConaBuildingPickHit | null,
  ): void {
    if (this.disposed) return;
    if (kind === 'selected') {
      this.selectedTerraConaBuildingId = hit?.buildingId ?? null;
      if (!hit) this.setActiveGizmoAxis(null);
      this.updateSelectionGizmo();
    }
    if (!this.terraCona) return;
    if (kind === 'hover') this.terraCona.setHoveredBuilding(hit);
    else this.terraCona.setSelectedBuilding(hit);
    this.renderDirty = true;
  }

  listTerraConaBuildings(capital?: string): readonly TerraConaBuildingPickHit[] {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return [];
    return this.terraCona.listRenderedBuildings(capital);
  }

  projectTerraConaBuildingToScreen(
    buildingId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } | null {
    if (this.disposed || !this.terraConaEnabled || !this.terraCona) return null;
    const hit = this.terraCona.getBuildingHitById(buildingId);
    if (!hit) return null;
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const projected = new THREE.Vector3(hit.worldX, hit.worldY + 1.2, hit.worldZ).project(
      this.camera,
    );
    const px = ((projected.x + 1) * 0.5) * w;
    const py = ((1 - projected.y) * 0.5) * h;
    const visible =
      projected.z >= -1 && projected.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h;
    return { px, py, visible };
  }

  /** Dornhain and other non-Terra-Cona maps must not pay Meshopt/GLTF setup on mount. */
  private ensureTerraConaLayer(): void {
    if (this.disposed || this.terraCona || this.terraConaLoad) return;
    this.terraConaLoad = import('./atlas-three-terra-cona')
      .then(({ AtlasThreeTerraConaLayer }) => {
        if (this.disposed || this.terraCona) return;
        const layer = new AtlasThreeTerraConaLayer();
        this.terraCona = layer;
        this.scene.add(layer.group);
        this.renderDirty = true;
      })
      .finally(() => {
        this.terraConaLoad = null;
      });
  }

  setWorldSceneGraph(input: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  }): void {
    if (this.disposed) return;
    const nextTopologySig = input.maps
      .map((m) => {
        const a = m.parentAnchor;
        const aKey = a
          ? `${a.parentMapId}:${a.centerX},${a.centerY},${a.extentX},${a.extentY},${a.rotationRad}`
          : 'root';
        return `${m.id}:${m.status ?? ''}:${aKey}`;
      })
      .join('|');
    this.worldMaps = input.maps;
    this.worldSources = new Map(input.sources.map((s) => [s.mapId, s] as const));
    this.renderDirty = true;
    // Leaving the world graph (standalone map) must clear indoor SWS latch so outdoor
    // ocean/meadow + quality profile restore without remounting the runtime.
    if (input.maps.length === 0 && this.deepIndoorFocus) {
      this.deepIndoorFocus = false;
      this.applyScaleQualityHints(false);
    }
    if (nextTopologySig !== this.worldMapsTopologySig) {
      this.worldMapsTopologySig = nextTopologySig;
      this.worldScenePlan = null;
      this.lastReportedEditorMapId = undefined;
    }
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

  /** Two-finger trackpad scroll / drag pan in screen pixels (respects camera yaw). */
  panByScreenDelta(deltaPxX: number, deltaPxY: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaPxX) || !Number.isFinite(deltaPxY)) {
      return { ...this.targetView };
    }
    this.flight = null;
    this.zoomAnchor = null;
    this.focusTargetMapId = null;
    const h = Math.max(1, this.config.canvas.clientHeight || 800);
    const worldPerPx = (this.targetView.span * 2) / h;
    const dx = deltaPxX * worldPerPx;
    const dy = deltaPxY * worldPerPx;
    const cos = Math.cos(this.targetView.yawRad);
    const sin = Math.sin(this.targetView.yawRad);
    this.targetView = {
      ...this.targetView,
      x: this.targetView.x + (dx * cos + dy * sin),
      z: this.targetView.z + (-dx * sin + dy * cos),
    };
    this.renderDirty = true;
    return { ...this.targetView };
  }

  /** Incremental yaw/pitch orbit delta (Shift+Wheel / Trackpad orbit). */
  orbitByDelta(deltaYawRad: number, deltaPitchRad: number): AtlasThreeCameraView {
    if (!Number.isFinite(deltaYawRad) || !Number.isFinite(deltaPitchRad)) {
      return { ...this.targetView };
    }
    this.flight = null;
    this.zoomAnchor = null;
    const nextMode: AtlasThreeCameraMode =
      this.targetView.mode === 'ortho-topdown' ? 'diorama-oblique' : this.targetView.mode;
    this.manualPitchOverride = true;
    this.targetView = {
      ...this.targetView,
      mode: nextMode,
      yawRad: this.targetView.yawRad + deltaYawRad,
      pitchRad: clampAtlasThreePitch(nextMode, this.targetView.pitchRad + deltaPitchRad),
    };
    this.renderDirty = true;
    return { ...this.targetView };
  }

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
    opts?: {
      readonly manualPitch?: boolean;
      readonly preserveMinSpan?: boolean;
      readonly durationMs?: number;
    },
  ): void {
    this.zoomAnchor = null;
    const targetMode: AtlasThreeCameraMode = next.mode ?? this.targetView.mode;
    const minSpan = this.worldMaps.length > 0 || opts?.preserveMinSpan ? 0.08 : 16;
    const maxSpan = this.terraConaEnabled && this.mapScale === 'world' ? 3600 : 2400;
    const rawSpan =
      next.span !== undefined && Number.isFinite(next.span) ? next.span : this.targetView.span;
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, rawSpan));
    if (opts?.manualPitch) {
      this.manualPitchOverride = true;
    } else if (next.mode) {
      this.manualPitchOverride = false;
    }
    const pitch =
      next.pitchRad !== undefined && Number.isFinite(next.pitchRad)
        ? clampAtlasThreePitch(targetMode, next.pitchRad)
        : next.mode || !this.manualPitchOverride
          ? autoAtlasThreePitchForSpan(targetMode, nextSpan)
          : this.targetView.pitchRad;
    const target: AtlasThreeCameraView = {
      mode: targetMode,
      x: next.x !== undefined && Number.isFinite(next.x) ? next.x : this.targetView.x,
      z: next.z !== undefined && Number.isFinite(next.z) ? next.z : this.targetView.z,
      y:
        next.y !== undefined && Number.isFinite(next.y)
          ? next.y
          : this.targetView.y,
      span: nextSpan,
      yawRad:
        next.yawRad !== undefined && Number.isFinite(next.yawRad)
          ? next.yawRad
          : this.targetView.yawRad,
      pitchRad: pitch,
    };
      if (animate) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      this.targetView = target;
      const durationMs = Math.max(120, Math.min(600, opts?.durationMs ?? 420));
      this.flight = reduced
        ? null
        : { from: { ...this.view }, to: target, startMs: performance.now(), durationMs };
      if (!this.flight) {
        this.view = target;
        this.syncActiveCamera(
          Math.max(1, this.config.canvas.clientWidth || 1),
          Math.max(1, this.config.canvas.clientHeight || 1),
        );
        this.onCameraChange?.(this.view);
      }
    } else {
      this.flight = null;
      this.targetView = target;
      this.view = target;
      this.syncActiveCamera(
        Math.max(1, this.config.canvas.clientWidth || 1),
        Math.max(1, this.config.canvas.clientHeight || 1),
      );
      this.onCameraChange?.(this.view);
    }
    this.renderDirty = true;
  }

  /**
   * True 3D surface/terrain raycast under canvas pixel `(px, py)` (Phase A):
   * hits rendered terrain chunks and buildings/plazas first, with a clean heightfield-corrected
   * ground-plane fallback over open ocean or empty space.
   */
  pickWorldPointAtScreen(
    px: number,
    py: number,
  ): {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly hitKind: 'surface' | 'terrain' | 'plane';
  } | null {
    return pickAtlasThreeWorldPointAtScreen({
      px,
      py,
      clientWidth: this.config.canvas.clientWidth,
      clientHeight: this.config.canvas.clientHeight,
      raycaster: this.raycaster,
      camera: this.camera,
      groundPlane: this.groundPlane,
      hasWorldMaps: this.worldMaps.length > 0,
      multiMap: this.multiMap,
      activePickables: this.getActivePickables(),
    });
  }

  zoomByFactorAtScreen(factor: number, px: number, py: number): AtlasThreeCameraView {
    this.flight = null;
    const { nextTargetView, nextZoomAnchor } = solveAtlasThreeZoomByFactor({
      factor,
      px,
      py,
      clientWidth: this.config.canvas.clientWidth,
      clientHeight: this.config.canvas.clientHeight,
      targetView: this.targetView,
      currentZoomAnchor: this.zoomAnchor,
      hasWorldMaps: this.worldMaps.length > 0,
      terraConaEnabled: this.terraConaEnabled,
      mapScale: this.mapScale,
      manualPitchOverride: this.manualPitchOverride,
      pickWorldPoint: (x, y) => this.pickWorldPointAtScreen(x, y),
      sampleFocusElevation:
        this.worldMaps.length > 0
          ? (wx, wz) => this.multiMap.getActiveEditorElevationY(wx, wz)
          : undefined,
    });
    this.targetView = nextTargetView;
    this.zoomAnchor = nextZoomAnchor;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      this.view = { ...this.targetView };
      this.zoomAnchor = null;
      this.onCameraChange?.(this.view);
    }
    this.renderDirty = true;
    return { ...this.targetView };
  }

  zoomAtScreen(deltaY: number, px: number, py: number): AtlasThreeCameraView {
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

  /** Smooth arrival glide onto the newly loaded map's exact content center. */
  frameContentBounds(opts?: { readonly animateFrom?: 'in' | 'out' | null }): void {
    this.ensureScene();
    const bounds =
      this.terraConaEnabled && this.mapScale === 'world'
        ? { centerX: 500, centerZ: 500, fitSpan: 560 }
        : (this.plan?.contentBounds ?? {
            centerX: this.mapScale === 'settlement' ? 370 : 500,
            centerZ: this.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              this.mapScale === 'world' ? 430 : this.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = this.targetView.mode;
    const targetSpan = bounds.fitSpan;
    // SWS-05 (E2): preserve current yaw orientation across mode/map framing.
    const targetYaw = this.targetView.yawRad;
    const targetPitch = autoAtlasThreePitchForSpan(mode, targetSpan);
    this.manualPitchOverride = false;

    if (opts?.animateFrom) {
      const startSpan =
        opts.animateFrom === 'in'
          ? Math.min(3600, targetSpan * 1.48)
          : Math.max(48, targetSpan * 0.68);
      this.view = {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: startSpan,
        yawRad: targetYaw,
        pitchRad: autoAtlasThreePitchForSpan(mode, startSpan),
      };
      this.targetView = { ...this.view };
      this.setView(
        {
          mode,
          x: bounds.centerX,
          z: bounds.centerZ,
          span: targetSpan,
          yawRad: targetYaw,
          pitchRad: targetPitch,
        },
        true,
      );
      return;
    }

    this.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: targetSpan,
        yawRad: targetYaw,
        pitchRad: targetPitch,
      },
      false,
    );
  }

  resetCamera(): void {
    this.ensureScene();
    const bounds =
      this.terraConaEnabled && this.mapScale === 'world'
        ? { centerX: 500, centerZ: 500, fitSpan: 560 }
        : (this.plan?.contentBounds ?? {
            centerX: this.mapScale === 'settlement' ? 370 : 500,
            centerZ: this.mapScale === 'settlement' ? 485 : 500,
            fitSpan:
              this.mapScale === 'world' ? 430 : this.mapScale === 'settlement' ? 195 : 130,
          });
    const mode = this.targetView.mode;
    this.manualPitchOverride = false;
    this.setView(
      {
        mode,
        x: bounds.centerX,
        z: bounds.centerZ,
        span: bounds.fitSpan,
        yawRad: mode === 'ortho-topdown' ? 0 : 0.42,
        pitchRad: autoAtlasThreePitchForSpan(mode, bounds.fitSpan),
      },
      true,
    );
  }

  /** Show or hide translucent 3D placement ghost indicator at snapped ground coords (#1313). */
  setPlacementPreview(
    preview: {
      readonly x: number;
      readonly z: number;
      readonly y?: number;
      readonly radius: number;
      readonly angleDeg: number;
      readonly widthScale?: number;
      readonly width?: number;
      readonly depth?: number;
    } | null,
  ): void {
    if (!preview || !Number.isFinite(preview.x) || !Number.isFinite(preview.z)) {
      if (this.envRig.placementGhostGroup.visible) {
        this.envRig.placementGhostGroup.visible = false;
        this.renderDirty = true;
      }
      return;
    }
    const r = Math.max(4, preview.radius);
    const wScale = Math.max(0.4, Math.min(2.5, preview.widthScale ?? 1));
    const width =
      typeof preview.width === 'number' && Number.isFinite(preview.width) && preview.width > 0
        ? preview.width
        : r * 1.4 * wScale;
    const depth =
      typeof preview.depth === 'number' && Number.isFinite(preview.depth) && preview.depth > 0
        ? preview.depth
        : r * 1.4;
    const groundY =
      typeof preview.y === 'number' && Number.isFinite(preview.y)
        ? preview.y
        : this.worldMaps.length > 0
          ? this.multiMap.getActiveEditorElevationY(preview.x, preview.z)
          : 0;
    this.envRig.placementGhostGroup.position.set(preview.x, groundY + 0.35, preview.z);
    this.envRig.placementGhostGroup.rotation.set(0, (preview.angleDeg * Math.PI) / 180, 0);
    this.envRig.placementGhostRing.scale.set(width * 0.62, 1, depth * 0.62);
    this.envRig.placementGhostFootprint.scale.set(width, 1, depth);
    const arrowScale = Math.max(6, Math.min(28, Math.min(width, depth) * 0.45));
    this.envRig.placementGhostArrow.scale.set(arrowScale, arrowScale, arrowScale);
    this.envRig.placementGhostArrow.position.set(0, 0.28, depth * 0.5 + arrowScale * 0.45 + 2);
    this.envRig.placementGhostGroup.visible = true;
    this.renderDirty = true;
  }

  /** Raycast screen coordinates (px relative to canvas) to ground or elevated floor plane (x, z). */
  screenToGround(px: number, py: number, elevationY?: number): { readonly x: number; readonly z: number } | null {
    const w = this.config.canvas.clientWidth || 1;
    const h = this.config.canvas.clientHeight || 1;
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    const plane =
      typeof elevationY === 'number' && Number.isFinite(elevationY)
        ? this.editPlane.set(this.editPlaneNormal, -elevationY)
        : this.groundPlane;
    if (!this.raycaster.ray.intersectPlane(plane, out)) return null;
    return { x: out.x, z: out.z };
  }

  /** Read-only projection from World Space (x, y, z) to canvas pixels (px, py). */
  projectWorldPointToScreen(
    x: number,
    z: number,
    y?: number,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } {
    const w = Math.max(1, this.config.canvas.clientWidth || 1);
    const h = Math.max(1, this.config.canvas.clientHeight || 1);
    const pyWorld = y ?? (this.worldMaps.length > 0 ? this.multiMap.getActiveEditorElevationY(x, z) : 0);
    const v = new THREE.Vector3(x, pyWorld, z).project(this.camera);
    const px = ((v.x + 1) * 0.5) * w;
    const py = ((1 - v.y) * 0.5) * h;
    return {
      px: Math.round(px * 100) / 100,
      py: Math.round(py * 100) / 100,
      visible: v.z >= -1 && v.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h,
    };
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
    const nextKey = buildAtlasStreamingAuthScopeKey({
      worldId: this.worldId,
      isPlayerView: this.isPlayerView,
      sagaPublicId: this.sagaPublicId,
    });
    const materialPurged = this.materialKit.setAuthScope({
      worldId: this.worldId,
      ownerId: this.ownerId,
      visibility: this.isPlayerView ? 'player' : 'gm',
      sagaPublicId: this.sagaPublicId,
    });
    if (nextKey === this.streamingAuthScopeKey && !materialPurged) return;
    this.streamingAuthScopeKey = nextKey;
    this.multiMap.setAuthScope(nextKey, materialPurged);
    this.lastAppliedStyleMode = null;
    this.sceneKey = '';
    this.clearRoot();
    this.renderDirty = true;
  }

  /** Enforce AuthZ isolation across world/role/saga switches (#1301/#1319). */
  setStreamingAuthScope(input: {
    readonly worldId?: string;
    readonly ownerId?: string | null;
    readonly sagaPublicId?: string | null;
    readonly isPlayerView?: boolean;
  }): void {
    if (this.disposed) return;
    if (input.worldId !== undefined) {
      this.worldId = input.worldId.trim() || 'default';
    }
    if (input.ownerId !== undefined) {
      this.ownerId = input.ownerId;
    }
    if (input.sagaPublicId !== undefined) {
      this.sagaPublicId = input.sagaPublicId;
    }
    if (input.isPlayerView !== undefined) {
      this.isPlayerView = input.isPlayerView;
    }
    this.updateStreamingAuthScopeKey();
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

  private getMaterial(
    key: AtlasThreeSurfaceKey,
    seedOverride?: string,
  ): THREE.MeshStandardMaterial {
    if (this.presetId !== 'lite') {
      const cc0Kind =
        key === 'floor-wood'
          ? 'wood'
          : key === 'floor-stone' ||
              key === 'floor-cobble' ||
              key === 'floor-dungeon-moss' ||
              key === 'floor-dungeon-basalt' ||
              key === 'floor-dungeon-frost'
            ? 'cobble'
            : null;
      if (cc0Kind) {
        const cached = this.interiorPbrMaterials.get(key);
        if (cached) return cached;
        const maps = this.interiorPbrCache.loadSet(cc0Kind, () => {
          this.renderDirty = true;
        });
        if (maps) {
          const spec = ATLAS_THREE_SURFACES[key];
          const mat = new THREE.MeshStandardMaterial({
            map: maps.diff,
            normalMap: maps.nor,
            roughnessMap: maps.rough,
            normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
            color: key === 'floor-wood' ? '#d8b48c' : spec.color,
            roughness: spec.roughness,
            metalness: 0.0,
          });
          this.interiorPbrMaterials.set(key, mat);
          return mat;
        }
      }
    }
    return this.materialKit.getSurfaceMaterial(key, ATLAS_THREE_SURFACES[key], {
      seed: seedOverride ?? this.seed,
    });
  }

  private clearRoot(): void {
    if (this.fogOverlayHandle) {
      this.fogOverlayHandle.dispose();
      this.fogOverlayHandle = null;
    }
    if (this.root.children.length > 0) {
      this.clearRootCount += 1;
    }
    const disposeGroupChildren = (group: THREE.Group): void => {
      for (const child of [...group.children]) {
        group.remove(child);
        if (child instanceof THREE.Group) {
          disposeGroupChildren(child);
          continue;
        }
        if (child instanceof THREE.InstancedMesh) {
          child.dispose();
        }
        if (child instanceof THREE.Mesh) child.geometry.dispose();
        if (child instanceof THREE.PointLight) child.dispose();
      }
    };
    disposeGroupChildren(this.root);
    this.smokePuffs.length = 0;
    this.torchLights.length = 0;
    this.pickables.length = 0;
    this.scatterTierMeshes.length = 0;
    this.scatterInstanceCount = 0;
    this.plan = null;
  }

  private computeEffectiveLodSpan(): { readonly span: number; readonly scale: AtlasMapScale } {
    if (this.worldMaps.length > 0 && this.worldScenePlan?.activeEditorMapId) {
      const activeId = this.worldScenePlan.activeEditorMapId;
      const activeSrc = this.worldSources.get(activeId);
      const activeEntry = this.worldScenePlan.entries.find((e) => e.mapId === activeId);
      if (activeSrc) {
        const scaleX = activeEntry?.worldTransform.scaleX;
        if (typeof scaleX === 'number' && Number.isFinite(scaleX) && scaleX > 1e-4) {
          return { span: Math.max(24, this.view.span / scaleX), scale: activeSrc.mapScale };
        }
        const b = activeSrc.bounds;
        const extent = b ? Math.max(b.maxX - b.minX, b.maxY - b.minY) : 1000;
        const localSpan =
          extent > 0 && extent < 999 ? this.view.span * (1000 / extent) : this.view.span;
        return { span: localSpan, scale: activeSrc.mapScale };
      }
    }
    return { span: this.view.span, scale: this.mapScale };
  }

  private applyLodTierVisibility(): void {
    const rank = atlasGeometryLodRank(this.lodTier);
    const showMid = rank >= 1;
    const showNear = rank >= 2;
    this.midDetailGroup.visible = showMid;
    this.nearDetailGroup.visible = showNear;
    for (const child of this.midDetailGroup.children) child.visible = showMid;
    for (const child of this.nearDetailGroup.children) child.visible = showNear;
    for (const item of this.scatterTierMeshes) {
      item.mesh.visible = item.exactLodTier
        ? this.lodTier === item.exactLodTier
        : rank >= atlasGeometryLodRank(item.minLodTier);
    }
    if (this.worldMaps.length > 0) {
      this.multiMap.setLodTier(this.lodTier);
    }
  }

  private ensureScene(dtSec?: number): void {
    if (this.worldMaps.length > 0) {
      // SWS-04 + Phase 1/2 Multi-Map Scene Graph: shared chunked world terrain +
      // smooth `detailWeight` crossfade with ZERO clearRoot() calls during zoom/navigation.
      this.root.visible = false;
      this.multiMap.rootGroup.visible = true;
      if (this.needReapplyTerraConaOverride) {
        this.needReapplyTerraConaOverride = false;
        this.applyTerraConaWorldOverride();
      }
      const w = Math.max(1, this.config.canvas.clientWidth || 1280);
      const h = Math.max(1, this.config.canvas.clientHeight || 800);
      const camState = this.getWorldCameraState();
      const streamingBudget = resolveAtlasStreamingBudget(this.presetId, this.worldMaps.length);
      const nextPlan = buildAtlasWorldScenePlan({
        maps: this.worldMaps,
        camera: camState,
        viewportPx: { width: w, height: h },
        previousPlan: this.worldScenePlan,
        focusTargetMapId: this.focusTargetMapId,
        config: {
          maxActiveMaps: streamingBudget.maxActiveMaps,
          sseRefinePx: streamingBudget.sseRefinePx,
          sseCoarsenPx: streamingBudget.sseCoarsenPx,
          sseReplaceParentPx: streamingBudget.sseReplaceParentPx,
        },
      });
      this.worldScenePlan = nextPlan;
      if (nextPlan.activeEditorMapId !== this.lastReportedEditorMapId) {
        this.lastReportedEditorMapId = nextPlan.activeEditorMapId;
        this.config.onActiveEditorMapChange?.(nextPlan.activeEditorMapId);
      }
      // Editor look/scale may stay outdoor/world while SWS focuses an indoor child map —
      // derive indoor from the active editor source (Gastraum path).
      const activeSrc = nextPlan.activeEditorMapId
        ? this.worldSources.get(nextPlan.activeEditorMapId)
        : undefined;
      const indoorFocus =
        activeSrc?.look === 'indoor' ||
        activeSrc?.mapScale === 'interior' ||
        this.look === 'indoor' ||
        this.mapScale === 'interior';
      if (this.deepIndoorFocus !== indoorFocus) {
        this.deepIndoorFocus = indoorFocus;
        this.applyScaleQualityHints(indoorFocus);
      } else if (indoorFocus) {
        this.deepIndoorFocus = true;
      }
      const lodCtx = this.computeEffectiveLodSpan();
      this.lodTier = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, this.presetId, this.lodTier);
      this.multiMap.sync({
        scenePlan: nextPlan,
        sources: this.worldSources,
        presetId: this.presetId,
        hideRoofs: this.hideRoofs,
        hideRoads: this.hideRoads,
        viewSpan: this.view.span,
        camera: camState,
        viewportPx: { width: w, height: h },
        dtSec,
        // Pause Visumaxx chunk rebuilds + hide landmass while fully indoors (FPS).
        suspendWorldTerrain: indoorFocus,
        activeFloorLevel: this.activeFloorLevel,
        lodTier: this.lodTier,
        isPlayerView: this.isPlayerView,
        authScopeKey: this.streamingAuthScopeKey,
        streamingBudget,
      });
      this.applyStyleToMaterials(true);
      this.updateSelectionGizmo();
      return;
    }

    this.root.visible = true;
    this.multiMap.rootGroup.visible = false;
    const mmStats = this.multiMap.getStats();
    if (
      mmStats.groupCount > 0 ||
      mmStats.terrain.enabled ||
      mmStats.terrain.chunkCount > 0 ||
      mmStats.terrain.cache.cachedCount > 0
    ) {
      this.rainSystem.releaseGpuResources();
      this.multiMap.releaseSceneResources();
      this.needReapplyTerraConaOverride = true;
    }
    // Non-multimap branch never derives indoor from SWS — drop any stale latch.
    if (this.deepIndoorFocus) {
      this.deepIndoorFocus = false;
      this.applyScaleQualityHints(false);
    }
    if (!this.doc) return;
    // Automatic smooth roof cutaway when zoomed deep into a settlement building.
    const autoCutaway = this.mapScale === 'settlement' && this.view.span < 58;
    const effectiveHideRoofs = this.hideRoofs || autoCutaway;
    // SWS-04 (D2): do NOT key on zoom lodBucket — zooming never triggers clearRoot()!
    const key = `${this.docRevision}|${this.presetId}|${effectiveHideRoofs ? 'cut' : 'full'}|f${this.activeFloorLevel ?? 'all'}|p${this.isPlayerView ? 1 : 0}|${this.streamingAuthScopeKey}`;
    if (key === this.sceneKey && this.plan) return;

    this.clearRoot();
    const warmWindows = true;
    const plan = buildAtlasThreeScenePlan(this.doc, {
      mapScale: this.mapScale,
      look: this.look,
      span: this.view.span,
      presetId: this.presetId,
      seed: this.seed,
      hideRoofs: effectiveHideRoofs,
      hideRoads: this.hideRoads,
      warmWindows,
      activeFloorLevel: this.mapScale === 'interior' ? this.activeFloorLevel : null,
      isPlayerView: this.isPlayerView,
    });

    const mounted = mountAtlasThreeSingleDocScene({
      plan,
      root: this.root,
      midDetailGroup: this.midDetailGroup,
      nearDetailGroup: this.nearDetailGroup,
      pickables: this.pickables,
      scatterTierMeshes: this.scatterTierMeshes,
      smokePuffs: this.smokePuffs,
      torchLights: this.torchLights,
      getMaterial: (surfaceKey) => this.getMaterial(surfaceKey),
      waterMat: this.envRig.waterMat,
      aoMat: this.envRig.aoMat,
      mistMat: this.envRig.mistMat,
      haloMat: this.envRig.haloMat,
      presetId: this.presetId,
      deepIndoorFocus: this.deepIndoorFocus,
      look: this.look,
      lightingMode: this.lightingMode,
      isPlayerView: this.isPlayerView,
    });
    this.lodTier = resolveAtlasGeometryLodTier(this.view.span, this.mapScale, this.presetId, this.lodTier);
    this.scatterInstanceCount += mounted.scatterInstanceCount;
    this.applyLodTierVisibility();
    this.plan = plan;
    this.fogOverlayHandle = mounted.fogOverlayHandle;
    this.sceneKey = key;
    this.applyStyleToMaterials();
    this.updateSelectionGizmo();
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

  private syncActiveCamera(w: number, h: number): {
    readonly rig: ReturnType<typeof buildAtlasThreeCameraRig>;
  } {
    const aspect = w / Math.max(1, h);
    const sampledY =
      this.worldMaps.length > 0 ? this.multiMap.getActiveEditorElevationY(this.view.x, this.view.z) : 0;
    const activeY =
      this.zoomAnchor && Number.isFinite(this.view.y) ? this.view.y! : sampledY;
    this.groundPlane.constant = -activeY;
    const rig = buildAtlasThreeCameraRig({ ...this.view, y: activeY }, aspect);
    if (rig.perspective) {
      const cam =
        this.camera instanceof THREE.PerspectiveCamera
          ? this.camera
          : new THREE.PerspectiveCamera();
      cam.fov = rig.fovYDeg;
      cam.aspect = aspect;
      cam.near = rig.near;
      cam.far = rig.far;
      this.camera = cam;
    } else {
      const cam =
        this.camera instanceof THREE.OrthographicCamera
          ? this.camera
          : new THREE.OrthographicCamera();
      cam.left = -rig.halfWidth;
      cam.right = rig.halfWidth;
      cam.top = rig.halfHeight;
      cam.bottom = -rig.halfHeight;
      cam.near = rig.near;
      cam.far = rig.far;
      this.camera = cam;
    }
    this.camera.position.set(rig.eye[0], rig.eye[1], rig.eye[2]);
    this.camera.up.set(rig.up[0], rig.up[1], rig.up[2]);
    this.camera.lookAt(rig.at[0], rig.at[1], rig.at[2]);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    return { rig };
  }

  private syncCameraAndLighting(w: number, h: number, elapsedSec: number): void {
    const { rig } = this.syncActiveCamera(w, h);
    const lodCtx = this.computeEffectiveLodSpan();
    const nextLod = resolveAtlasGeometryLodTier(lodCtx.span, lodCtx.scale, this.presetId, this.lodTier);
    if (nextLod !== this.lodTier) {
      this.lodTier = nextLod;
      this.applyLodTierVisibility();
      this.renderDirty = true;
    }
    const indoor = this.deepIndoorFocus || this.look === 'indoor' || this.mapScale === 'interior';
    const { rainDirty } = syncAtlasThreeLightingAndSurfaces({
      w,
      h,
      elapsedSec,
      rigAt: rig.at,
      rigEye: rig.eye,
      rigDistance: rig.distance,
      view: this.view,
      hasWorldMaps: this.worldMaps.length > 0,
      doc: this.doc,
      singleDocMaxElevation: this.singleDocMaxElevation,
      multiMap: this.multiMap,
      plan: this.plan,
      indoor,
      look: this.look,
      mapScale: this.mapScale,
      showGrid: this.showGrid,
      lightingMode: this.lightingMode,
      styleMode: this.styleMode,
      presetId: this.presetId,
      seed: this.seed,
      atmosphereState: this.atmosphereState,
      referenceImageState: this.referenceImageState,
      referenceImageUrl: this.referenceImageUrl,
      isPlayerView: this.isPlayerView,
      terraConaEnabled: this.terraConaEnabled,
      terraConaMapStyle: this.terraConaMapStyle,
      scene: this.scene,
      renderer: this.renderer,
      sceneBg: this.sceneBg,
      sceneFog: this.sceneFog,
      tmpHorizon: this.tmpHorizon,
      tmpMist: this.tmpMist,
      skyDome: this.envRig.skyDome,
      skyMat: this.envRig.skyMat,
      infiniteOcean: this.envRig.infiniteOcean,
      infiniteMeadow: this.envRig.infiniteMeadow,
      meadowMat: this.envRig.meadowMat,
      gridMesh: this.envRig.gridMesh,
      gridMat: this.envRig.gridMat,
      waterMat: this.envRig.waterMat,
      hemi: this.hemi,
      sun: this.sun,
      fill: this.fill,
      rainSystem: this.rainSystem,
      referenceImageLayer: this.referenceImageLayer,
      smokePuffs: this.smokePuffs,
      torchLights: this.torchLights,
      cache: this.lightingCache,
    });
    if (rainDirty) this.renderDirty = true;
  }

  private emitProjectedPins(w: number, h: number): void {
    if (!this.onProjectedPins) return;
    if (this.pins.length === 0) {
      if (this.lastPinEmitKey !== '') {
        this.lastPinEmitKey = '';
        this.onProjectedPins([]);
      }
      return;
    }
    const { projected, key } = projectAtlasThreePins({
      pins: this.pins,
      w,
      h,
      camera: this.camera,
      viewSpan: this.view.span,
      isWorldMode: this.worldMaps.length > 0,
      multiMap: this.multiMap,
    });
    if (key !== this.lastPinEmitKey) {
      this.lastPinEmitKey = key;
      this.onProjectedPins(projected);
    }
  }

  private startLoop(): void {
    const IDLE_RENDER_INTERVAL_MS = 250;
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);
      if (this.contextLost || !this.doc) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;

      const w = this.config.canvas.clientWidth;
      const h = this.config.canvas.clientHeight;
      if (w < 8 || h < 8) return;
      let resized = false;
      const dpr = this.renderer.getPixelRatio();
      if (
        this.config.canvas.width !== Math.floor(w * dpr) ||
        this.config.canvas.height !== Math.floor(h * dpr)
      ) {
        this.renderer.setSize(w, h, false);
        resized = true;
      }

      let cameraActive = false;
      if (this.flight) {
        cameraActive = true;
        const t = (now - this.flight.startMs) / this.flight.durationMs;
        this.view = interpolateAtlasThreeView(this.flight.from, this.flight.to, t);
        if (t >= 1) {
          this.view = this.flight.to;
          this.targetView = { ...this.view };
          this.flight = null;
          this.onCameraChange?.(this.view);
        } else if (now - this.lastCameraNotifyMs > 48) {
          this.lastCameraNotifyMs = now;
          this.onCameraChange?.(this.view);
        }
      } else {
        const aspect = w / Math.max(1, h);
        const anchorCtx = this.zoomAnchor
          ? {
              anchorWorld: this.zoomAnchor.anchorWorld,
              targetNdcX: this.zoomAnchor.targetNdcX,
              targetNdcY: this.zoomAnchor.targetNdcY,
              aspect,
              sampleFocusElevation:
                this.worldMaps.length > 0
                  ? (wx: number, wz: number) => this.multiMap.getActiveEditorElevationY(wx, wz)
                  : undefined,
            }
          : null;
        const damped = dampAtlasThreeView(this.view, this.targetView, dtSec, 12.5, anchorCtx);
        if (!damped.settled) {
          cameraActive = true;
          this.view = damped.next;
          if (now - this.lastCameraNotifyMs > 48) {
            this.lastCameraNotifyMs = now;
            this.onCameraChange?.(this.view);
          }
        } else {
          const changed =
            this.view.x !== damped.next.x ||
            this.view.z !== damped.next.z ||
            (this.view.y ?? 0) !== (damped.next.y ?? 0) ||
            this.view.span !== damped.next.span ||
            this.view.yawRad !== damped.next.yawRad ||
            this.view.pitchRad !== damped.next.pitchRad;
          // Always finalize both `view` and `targetView` to `damped.next` BEFORE clearing
          // `zoomAnchor` so the next frame never re-damps unanchored or suffers a Y jump!
          this.view = damped.next;
          this.targetView = { ...damped.next };
          this.zoomAnchor = null;
          if (changed) {
            cameraActive = true;
            this.onCameraChange?.(this.view);
          }
        }
      }

      const needsFullRate =
        cameraActive ||
        resized ||
        this.renderDirty ||
        this.multiMap.hasPendingOpacityTransition();
      if (!needsFullRate && now - this.lastIdleRenderMs < IDLE_RENDER_INTERVAL_MS) {
        return;
      }
      this.renderDirty = false;
      this.lastIdleRenderMs = now;

      this.ensureScene(dtSec);
      this.syncCameraAndLighting(w, h, (now - this.startTime) * 0.001);
      this.terraConaSyncAt = stepAtlasThreeTerraConaSync({
        now,
        lastSyncAt: this.terraConaSyncAt,
        terraConaEnabled: this.terraConaEnabled,
        terraCona: this.terraCona,
        mapScale: this.mapScale,
        view: this.view,
        presetId: this.presetId,
        terraConaSettlementCapital: this.terraConaSettlementCapital,
        terraConaBuildingEdits: this.terraConaBuildingEdits,
        terraConaMapStyle: this.terraConaMapStyle,
        hasWorldMaps: this.worldMaps.length > 0,
        multiMap: this.multiMap,
        sampleReliefElevation: (x, z) => sampleTerraConaReliefElevation(x, z),
        ensureTerraConaLayer: () => this.ensureTerraConaLayer(),
        isDisposed: () => this.disposed,
        onChanged: (gizmoRefresh) => {
          if (gizmoRefresh) this.updateSelectionGizmo();
          this.renderDirty = true;
        },
      });
      this.renderer.render(this.scene, this.camera);
      if (this.lastRenderAtMs > 0) {
        const dt = now - this.lastRenderAtMs;
        if (dt > 0 && dt < 250) {
          this.fpsSamples.push(1000 / dt);
          if (this.fpsSamples.length > 45) this.fpsSamples.shift();
          let sum = 0;
          for (const s of this.fpsSamples) sum += s;
          this.lastFps = Math.round((sum / this.fpsSamples.length) * 10) / 10;
        }
      }
      this.lastRenderAtMs = now;
      this.emitProjectedPins(w, h);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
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
    this.materialKit.dispose();
    this.scene.environment = null;
    this.envMap.dispose();
    disposeAtlasThreeEnvironmentRig(this.envRig);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.dispose();
    this.hemi.dispose();
    this.fill.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
