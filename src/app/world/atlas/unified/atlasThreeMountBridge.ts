/**
 * atlasThreeMountBridge — window.__sagatreeAtlas debug/E2E bridge builder
 * extracted from AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/atlasThreeMountBridge.ts
 */
import type { MutableRefObject } from 'react';
import {
  createAtlasWorldCameraState,
  switchWorldCameraProjection,
  type AtlasGeometryLodTier,
  type AtlasWorldFocusIntent,
  type AtlasZoomLayerState,
  type SpatialEditIntent,
  type SpatialEditPreferences,
  type UnifiedCanvasDoc,
  type WorldOperationPlan,
} from '../../../../domains/world/atlas';
import {
  terraConaBlueprintPlaceBySlug,
  type TerraConaMapStyle,
} from '../../../../domains/world/terra-cona';
import {
  defaultAtlasThreePitch,
  AtlasThreeRuntime,
  type AtlasThreeCameraMode,
  type AtlasThreeProjectedPin,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasPortalTransitionState } from './AtlasPortalTransitionOverlay';
import { sanitizeTerraConaHitForViewPure } from './atlasThreeTerraConaEdits';
import {
  buildAtlasHeightfieldSummary,
  buildAtlasPlayStateSummary,
  buildAtlasPrefabSummary,
  buildAtlasSpatialStateSnapshot,
  buildFallbackMaterialSummary,
  buildFallbackStreamingSummary,
} from './atlasThreeDebugBridgeHelpers';
import {
  buildEmptyAtlasWorldTerrainStats,
  buildFallbackAtlasMultiMapStats,
  pickAtlasDocObjectSummary,
  type AtlasThreeWindowBridge,
} from './atlasThreeWindowBridge';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';

export type AtlasThreeBridgeDeps = {
  readonly rt: AtlasThreeRuntime;
  readonly worldIdRef: MutableRefObject<string>;
  readonly ownerIdRef: MutableRefObject<string | null>;
  readonly sagaPublicIdRef: MutableRefObject<string | null>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly graphicsPresetIdRef: MutableRefObject<'high' | 'balanced' | 'lite' | undefined>;
  readonly terraConaMapStyleRef: MutableRefObject<TerraConaMapStyle>;
  readonly snapEnabledRef: MutableRefObject<boolean>;
  readonly portalTransitionRef: MutableRefObject<AtlasPortalTransitionState | null>;
  readonly activeFloorLevelRef: MutableRefObject<number | null>;
  readonly floorsRef: MutableRefObject<readonly { readonly level: number }[]>;
  readonly canUndoRef: MutableRefObject<boolean | undefined>;
  readonly canRedoRef: MutableRefObject<boolean | undefined>;
  readonly layersOpenRef: MutableRefObject<boolean>;
  readonly zoomLayerStateRef: MutableRefObject<AtlasZoomLayerState>;
  readonly focusIntentRef: MutableRefObject<AtlasWorldFocusIntent | null>;
  readonly isChildDocumentEditModeRef: MutableRefObject<boolean>;
  readonly unlocatedFocusNoticeRef: MutableRefObject<{
    readonly mapId: string;
    readonly placeId: string | null;
    readonly labelDe: string;
    readonly reasonDe: string;
  } | null>;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly spatialPrefsRef: MutableRefObject<SpatialEditPreferences>;
  readonly spatialContainmentRef: MutableRefObject<AtlasSpatialContainmentAdapter | null>;
  readonly pendingSpatialPlanRef: MutableRefObject<WorldOperationPlan | null>;
  readonly spatialErrorDeRef: MutableRefObject<string | null>;
  readonly dispatchSpatialIntentRef: MutableRefObject<
    (intent: SpatialEditIntent) => {
      readonly ok: boolean;
      readonly prompted: boolean;
      readonly reasonDe?: string;
      readonly plan?: WorldOperationPlan;
    }
  >;
  readonly setCameraMode: (mode: AtlasThreeCameraMode) => void;
  readonly setTerraConaMapStyle: (style: TerraConaMapStyle) => void;
  readonly setSnapEnabled: (enabled: boolean) => void;
};

export function createAtlasThreeWindowBridge(deps: AtlasThreeBridgeDeps): AtlasThreeWindowBridge {
  const { rt } = deps;
  return {
    getState: () => {
      const stats = rt?.getStats() ?? {
        calls: 0,
        triangles: 0,
        geometries: 0,
        textures: 0,
        contextLost: false,
        rooms: 0,
        clearRootCount: 0,
        activeMapCount: 0,
        lodTier: 'mid' as AtlasGeometryLodTier,
        scatterInstances: 0,
        cameraMode: 'diorama-oblique' as AtlasThreeCameraMode,
        pitchRad: defaultAtlasThreePitch('diorama-oblique'),
        yawRad: 0.42,
        fogExpDensity: 0,
        shadowHalf: 0,
        visibleGroundSpanWu: 0,
      };
      const emptyTerrain = buildEmptyAtlasWorldTerrainStats({
        worldId: deps.worldIdRef.current,
        isPlayerView: deps.isPlayerViewRef.current,
        sagaPublicId: deps.sagaPublicIdRef.current,
      });
      const multiMap = rt?.getMultiMapStats() ?? buildFallbackAtlasMultiMapStats(emptyTerrain);
      const view = rt?.getView() ?? {
        mode: 'diorama-oblique' as const,
        x: 775,
        z: 775,
        span: 660,
        yawRad: 0.42,
        pitchRad: 0.94,
      };
      return {
        mode: 'webgl',
        renderer: 'three-js',
        camera: view,
        worldCamera:
          rt?.getWorldCameraState() ??
          createAtlasWorldCameraState({
            focusWorld: { x: view.x, y: view.z, z: 0 },
            span: view.span,
            yawRad: view.yawRad,
            pitchRad: view.pitchRad,
            projection: view.mode,
          }),
        rooms: stats.rooms,
        calls: stats.calls,
        triangles: stats.triangles,
        geometries: stats.geometries,
        textures: stats.textures,
        contextLost: stats.contextLost,
        clearRootCount: stats.clearRootCount,
        activeMapCount: stats.activeMapCount,
        lodTier: stats.lodTier,
        scatterInstances: stats.scatterInstances,
        terraCona: {
          ...(rt?.getTerraConaStats() ?? {
            enabled: false,
            lod: 'hidden',
            visibleCities: 0,
            visibleSites: 0,
            customBuildingCount: 0,
            instanceCount: 0,
            roadCount: 0,
            treeCount: 0,
            loadedAssets: 0,
            mapReady: false,
            highlightDisposedCount: 0,
          }),
          mapStyle: deps.terraConaMapStyleRef.current,
        },
        cameraMode: stats.cameraMode,
        pitchRad: stats.pitchRad,
        yawRad: stats.yawRad,
        fogExpDensity: stats.fogExpDensity,
        atmosphere: rt?.getAtmosphereStats() ?? null,
        shadowHalf: stats.shadowHalf,
        visibleGroundSpanWu: stats.visibleGroundSpanWu,
        snapEnabled: deps.snapEnabledRef.current,
        multiMap,
        terrain: multiMap.terrain,
        portalTransitionVisible: Boolean(deps.portalTransitionRef.current),
        activeFloorLevel: deps.activeFloorLevelRef.current,
        floorLevels: deps.floorsRef.current.map((f) => f.level),
        canUndo: deps.canUndoRef.current,
        canRedo: deps.canRedoRef.current,
        layersOpen: deps.layersOpenRef.current,
        zoomLayer: deps.zoomLayerStateRef.current,
        focusIntent: deps.focusIntentRef.current,
        editMode: deps.isChildDocumentEditModeRef.current ? 'document-edit' : 'world-focus',
        unlocatedNotice: deps.unlocatedFocusNoticeRef.current,
        ids: rt?.getRenderedIds() ?? [],
        thirdPerson: rt?.getThirdPersonSnapshot() ?? null,
      };
    },
    enterThirdPerson: (avatarId) => rt?.enterThirdPerson(avatarId) ?? null,
    exitThirdPerson: () => rt?.exitThirdPerson() ?? null,
    setThirdPersonInput: (input) => rt?.setThirdPersonInput(input),
    setCameraMode: (m) => {
      deps.setCameraMode(m);
      const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), m, {
        pitchRad: defaultAtlasThreePitch(m),
      });
      rt.setWorldCameraState(nextCam, false);
    },
    setYaw: (rad) => {
      rt?.setView({ yawRad: rad }, false);
    },
    setView: (next, animate = false) => {
      if (next.mode) deps.setCameraMode(next.mode);
      rt?.setView(next, animate);
    },
    setFocusTargetMapId: (mapId) => {
      rt?.setFocusTargetMapId(mapId);
    },
    projectWorldToScreen: (x, z, y) =>
      rt?.projectWorldPointToScreen(x, z, y) ?? { px: 0, py: 0, visible: false },
    projectFeatureIdToScreen: (featureId) => rt?.projectFeatureIdToScreen(featureId) ?? null,
    pickWorldPointAtScreen: (px, py) => rt?.pickWorldPointAtScreen(px, py) ?? null,
    listTerraConaBuildings: (capital) => {
      const allowGm = !deps.isPlayerViewRef.current;
      return (rt?.listTerraConaBuildings(capital) ?? [])
        .map((hit) => sanitizeTerraConaHitForViewPure(hit, allowGm))
        .filter((h): h is NonNullable<typeof h> => h !== null);
    },
    focusTerraConaBlueprintPlace: (slug, span) => {
      const place = terraConaBlueprintPlaceBySlug(slug);
      if (!place || !rt) return false;
      deps.setTerraConaMapStyle('satellite');
      const targetSpan = span ?? (place.tier === 'capital' ? 68 : place.tier === 'medium' ? 42 : 28);
      rt.setView({ x: place.x, z: place.z, span: targetSpan }, false);
      return true;
    },
    getCityBlueprintStats: () => rt?.getTerraConaStats().cityBlueprint ?? null,
    setTerraConaMapStyle: (style) => deps.setTerraConaMapStyle(style),
    projectTerraConaBuildingToScreen: (buildingId) =>
      rt?.projectTerraConaBuildingToScreen(buildingId) ?? null,
    getStats: () =>
      rt?.getStats() ?? {
        calls: 0,
        triangles: 0,
        geometries: 0,
        textures: 0,
        contextLost: false,
        rooms: 0,
        clearRootCount: 0,
        activeMapCount: 0,
        lodTier: 'mid' as AtlasGeometryLodTier,
        scatterInstances: 0,
      },
    setSnapEnabled: (enabled) => deps.setSnapEnabled(enabled),
    pickAt: (px, py) => rt?.pickCanonicalId(px, py) ?? null,
    getRendererInfo: () =>
      rt?.getRendererInfo() ?? {
        webglRenderer: 'unknown',
        webglVendor: 'unknown',
        isSoftwareWebgl: true,
      },
    getDocObject: (id) => pickAtlasDocObjectSummary(deps.docRef.current, id),
    getPrefabSummary: () => buildAtlasPrefabSummary(deps.docRef.current),
    getPlayStateSummary: () =>
      buildAtlasPlayStateSummary(deps.docRef.current, deps.isPlayerViewRef.current),
    getHeightfieldSummary: () =>
      buildAtlasHeightfieldSummary(deps.docRef.current, rt?.getMultiMapStats().terrain),
    getSpatialPrefs: () => ({ ...deps.spatialPrefsRef.current }),
    getSpatialState: () =>
      buildAtlasSpatialStateSnapshot(
        deps.spatialContainmentRef.current,
        deps.pendingSpatialPlanRef.current,
        deps.spatialErrorDeRef.current,
      ),
    requestSpatialIntent: (intent) => deps.dispatchSpatialIntentRef.current(intent),
    undoSpatial: async () => (await deps.spatialContainmentRef.current?.undo()) ?? false,
    redoSpatial: async () => (await deps.spatialContainmentRef.current?.redo()) ?? false,
    getStreamingSummary: () =>
      rt
        ? rt.getStreamingStats()
        : buildFallbackStreamingSummary(
            deps.graphicsPresetIdRef.current,
            deps.worldIdRef.current,
            deps.isPlayerViewRef.current,
            deps.sagaPublicIdRef.current,
          ),
    getMaterialSummary: () =>
      rt
        ? rt.getMaterialKitStats()
        : buildFallbackMaterialSummary(
            deps.graphicsPresetIdRef.current,
            deps.worldIdRef.current,
            deps.ownerIdRef.current,
            deps.isPlayerViewRef.current,
            deps.sagaPublicIdRef.current,
          ),
  };
}

export function mountAtlasThreeRuntime(input: {
  readonly canvas: HTMLCanvasElement;
  readonly graphicsPresetId: 'high' | 'balanced' | 'lite' | undefined;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly onNavViewChangeRef: MutableRefObject<
    | ((v: {
        readonly centerX: number;
        readonly centerY: number;
        readonly span: number;
        readonly mode: AtlasThreeCameraMode;
      }) => void)
    | undefined
  >;
  readonly onSharedWorldCameraChangeRef: MutableRefObject<
    ((cam: ReturnType<typeof createAtlasWorldCameraState>) => void) | undefined
  >;
  readonly onWebglMountErrorRef: MutableRefObject<((msg: string | null) => void) | undefined>;
  readonly setHudSpan: (span: number) => void;
  readonly setHudPitchRad: (pitch: number) => void;
  readonly setHudCoords: (coords: string) => void;
  readonly setHudYawDeg: (deg: number) => void;
  readonly setProjectedPins: (pins: readonly AtlasThreeProjectedPin[]) => void;
  readonly setContextLost: (lost: boolean) => void;
  readonly setZoomActiveMapId: (id: string | null) => void;
  readonly setReady: (ready: boolean) => void;
  readonly bridgeRefs: Omit<AtlasThreeBridgeDeps, 'rt'>;
}): () => void {
  let rt: AtlasThreeRuntime | null = null;
  let unregisterBridge: (() => void) | null = null;
  try {
    rt = new AtlasThreeRuntime({
      canvas: input.canvas,
      presetId: input.graphicsPresetId,
      onCameraChange: (v) => {
        input.setHudSpan(v.span);
        input.setHudPitchRad(v.pitchRad);
        input.setHudCoords(`X ${v.x.toFixed(1)} · Z ${v.z.toFixed(1)}`);
        input.setHudYawDeg(((Math.round((v.yawRad * 180) / Math.PI) % 360) + 360) % 360);
        input.onNavViewChangeRef.current?.({
          centerX: v.x,
          centerY: v.z,
          span: v.span,
          mode: v.mode,
        });
        input.onSharedWorldCameraChangeRef.current?.(
          createAtlasWorldCameraState({
            focusWorld: { x: v.x, y: v.z, z: 0 },
            span: v.span,
            yawRad: v.yawRad,
            pitchRad: v.pitchRad,
            projection: v.mode,
          }),
        );
      },
      onProjectedPins: (pins) => input.setProjectedPins(pins),
      onContextLostChange: (lost) => input.setContextLost(lost),
      onActiveEditorMapChange: (mapId) => input.setZoomActiveMapId(mapId),
    });
    input.runtimeRef.current = rt;
    input.setReady(true);
    input.onWebglMountErrorRef.current?.(null);

    const win = window as Window & { __sagatreeAtlas?: AtlasThreeWindowBridge };
    win.__sagatreeAtlas = createAtlasThreeWindowBridge({ rt, ...input.bridgeRefs });
    const mountedBridge = win.__sagatreeAtlas;
    unregisterBridge = () => {
      if (win.__sagatreeAtlas === mountedBridge) delete win.__sagatreeAtlas;
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Three.js WebGL konnte nicht gestartet werden.';
    input.onWebglMountErrorRef.current?.(msg);
    input.setReady(false);
  }
  return () => {
    unregisterBridge?.();
    unregisterBridge = null;
    input.runtimeRef.current = null;
    rt?.dispose();
  };
}
