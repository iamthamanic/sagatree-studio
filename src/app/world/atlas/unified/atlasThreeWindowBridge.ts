import {
  buildAtlasStreamingAuthScopeKey,
  type AtlasGeometryLodTier,
  type AtlasWorldCameraState,
  type AtlasWorldFocusIntent,
  type AtlasZoomLayerState,
  type SpatialEditIntent,
  type SpatialEditPreferences,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import type { TerraConaMapStyle } from '../../../../domains/world/terra-cona';
import type {
  AtlasThreeCameraMode,
  AtlasThreeCameraView,
  AtlasThreeCityBlueprintStats,
  AtlasThreeMultiMapStats,
  AtlasThreeRuntime,
  AtlasThreeWorldTerrainStats,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import {
  buildAtlasHeightfieldSummary,
  buildAtlasPlayStateSummary,
  buildAtlasPrefabSummary,
  buildAtlasSpatialStateSnapshot,
  buildFallbackMaterialSummary,
  buildFallbackStreamingSummary,
} from './atlasThreeDebugBridgeHelpers';

export interface AtlasThreeWindowBridge {
  getState: () => {
    mode: 'webgl';
    renderer: 'three-js';
    camera: AtlasThreeCameraView;
    worldCamera: AtlasWorldCameraState;
    rooms: number;
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    contextLost: boolean;
    clearRootCount: number;
    activeMapCount: number;
    lodTier: AtlasGeometryLodTier;
    scatterInstances: number;
    cameraMode: AtlasThreeCameraMode;
    pitchRad: number;
    yawRad: number;
    fogExpDensity: number;
    atmosphere: ReturnType<AtlasThreeRuntime['getAtmosphereStats']> | null;
    shadowHalf: number;
    visibleGroundSpanWu: number;
    snapEnabled: boolean;
    multiMap: AtlasThreeMultiMapStats;
    terrain: AtlasThreeWorldTerrainStats;
    portalTransitionVisible: boolean;
    activeFloorLevel: number | null;
    floorLevels: readonly number[];
    canUndo: boolean;
    canRedo: boolean;
    layersOpen: boolean;
    zoomLayer: AtlasZoomLayerState;
    focusIntent: AtlasWorldFocusIntent | null;
    editMode: 'world-focus' | 'document-edit';
    unlocatedNotice: {
      readonly mapId: string;
      readonly placeId: string | null;
      readonly labelDe: string;
      readonly reasonDe: string;
    } | null;
    ids: string[];
    terraCona: ReturnType<AtlasThreeRuntime['getTerraConaStats']> & { mapStyle: TerraConaMapStyle };
    thirdPerson: ReturnType<AtlasThreeRuntime['getThirdPersonSnapshot']> | null;
  };
  enterThirdPerson: (avatarId?: 'feminine' | 'masculine' | 'neutral') => ReturnType<AtlasThreeRuntime['getThirdPersonSnapshot']> | null;
  exitThirdPerson: () => ReturnType<AtlasThreeRuntime['getThirdPersonSnapshot']> | null;
  setThirdPersonInput: (input: { readonly forward: number; readonly right: number; readonly sprint: boolean }) => void;
  setCameraMode: (m: AtlasThreeCameraMode) => void;
  setYaw: (rad: number) => void;
  setView: (next: Partial<AtlasThreeCameraView>, animate?: boolean) => void;
  setFocusTargetMapId: (mapId: string | null) => void;
  projectWorldToScreen: (
    x: number,
    z: number,
    y?: number,
  ) => { readonly px: number; readonly py: number; readonly visible: boolean };
  projectFeatureIdToScreen: (
    featureId: string,
  ) => {
    readonly px: number;
    readonly py: number;
    readonly visible: boolean;
    readonly y: number;
  } | null;
  pickWorldPointAtScreen: (
    px: number,
    py: number,
  ) => {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly hitKind: 'surface' | 'terrain' | 'plane';
  } | null;
  listTerraConaBuildings: (capital?: string) => readonly TerraConaBuildingPickHit[];
  focusTerraConaBlueprintPlace: (slug: string, span?: number) => boolean;
  getCityBlueprintStats: () => AtlasThreeCityBlueprintStats | null;
  setTerraConaMapStyle: (style: TerraConaMapStyle) => void;
  projectTerraConaBuildingToScreen: (
    buildingId: string,
  ) => { readonly px: number; readonly py: number; readonly visible: boolean } | null;
  getStats: () => ReturnType<AtlasThreeRuntime['getStats']> | {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    contextLost: boolean;
    rooms: number;
    clearRootCount: number;
    activeMapCount: number;
    lodTier: AtlasGeometryLodTier;
    scatterInstances: number;
    cameraMode?: AtlasThreeCameraMode;
    pitchRad?: number;
    yawRad?: number;
    fogExpDensity?: number;
    shadowHalf?: number;
    visibleGroundSpanWu?: number;
  };
  setSnapEnabled: (enabled: boolean) => void;
  pickAt: (px: number, py: number) => string | null;
  getRendererInfo: () => {
    readonly webglRenderer: string;
    readonly webglVendor: string;
    readonly isSoftwareWebgl: boolean;
  };
  getDocObject: (id: string) => Record<string, unknown> | null;
  getPrefabSummary: () => ReturnType<typeof buildAtlasPrefabSummary>;
  getPlayStateSummary: () => ReturnType<typeof buildAtlasPlayStateSummary>;
  getHeightfieldSummary: () => ReturnType<typeof buildAtlasHeightfieldSummary>;
  getSpatialPrefs: () => SpatialEditPreferences;
  getSpatialState: () => ReturnType<typeof buildAtlasSpatialStateSnapshot>;
  requestSpatialIntent: (intent: SpatialEditIntent) => void;
  undoSpatial: () => Promise<boolean>;
  redoSpatial: () => Promise<boolean>;
  getStreamingSummary: () => ReturnType<AtlasThreeRuntime['getStreamingStats']> | ReturnType<typeof buildFallbackStreamingSummary>;
  getMaterialSummary: () => ReturnType<AtlasThreeRuntime['getMaterialKitStats']> | ReturnType<typeof buildFallbackMaterialSummary>;
}

export function buildEmptyAtlasWorldTerrainStats(args: {
  worldId: string | null | undefined;
  isPlayerView: boolean;
  sagaPublicId: string | null | undefined;
}): AtlasThreeWorldTerrainStats {
  return {
    enabled: false,
    revisionKey: null,
    chunkCount: 0,
    maxActiveLod: 0,
    coarseBaseCount: 0,
    totalTriangles: 0,
    liveGeometryCount: 0,
    incrementalSyncCount: 0,
    dirtyRemeshCount: 0,
    chunkDisposeCount: 0,
    liveInPlaceUpdateCount: 0,
    activeRegionIds: [],
    chunks: [],
    cache: {
      authScopeKey: buildAtlasStreamingAuthScopeKey({
        worldId: args.worldId,
        isPlayerView: args.isPlayerView,
        sagaPublicId: args.sagaPublicId,
      }),
      hits: 0,
      misses: 0,
      evictions: 0,
      scopePurges: 0,
      invalidations: 0,
      cachedCount: 0,
      estimatedBytes: 0,
      maxEntries: 40,
      maxBytes: 48 * 1024 * 1024,
    },
  };
}

export function buildFallbackAtlasMultiMapStats(
  emptyTerrain: AtlasThreeWorldTerrainStats,
): AtlasThreeMultiMapStats {
  return {
    activeMapIds: [],
    activeEditorMapId: null,
    groupCount: 0,
    liveGeometryCount: 0,
    clearRootCount: 0,
    incrementalSyncCount: 0,
    ownPerMapTerrainCount: 0,
    terrain: emptyTerrain,
    groupOpacities: {},
    authScopeKey: emptyTerrain.cache.authScopeKey,
    scopePurgeCount: 0,
    excludedUnlocatedIds: [],
  };
}

export function pickAtlasDocObjectSummary(doc: UnifiedCanvasDoc, id: string): Record<string, unknown> | null {
  const hit = doc.objects.find((o) => o.id === id);
  if (!hit) return null;
  return {
    id: hit.id,
    type: hit.type,
    x: hit.x,
    y: hit.y,
    size: hit.size,
    angle: hit.angle,
    prefabId: hit.prefab?.prefabId,
    variantId: hit.prefab?.variantId,
    seed: hit.prefab?.seed,
  };
}
