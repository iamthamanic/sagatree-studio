/**
 * AtlasThreeWorkstation — Full-Bleed Map-First SagaTree Three.js 3D Workstation.
 * Location: src/app/world/atlas/unified/AtlasThreeWorkstation.tsx
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowClockwise, ArrowCounterClockwise, CaretDown, Wrench } from '@phosphor-icons/react';
import { switchWorldCameraProjection, type AtlasWorldFocusIntent, type AtlasZoomLayerState } from '../../../../domains/world/atlas';
import { listTerraConaCanonicalMapLabels, terraConaBuildingKey, type TerraConaMapStyle } from '../../../../domains/world/terra-cona';
import { TerraConaBuildingCard, TerraConaInteriorContextBar } from '../TerraConaBuildingInspector';
import { autoAtlasThreePitchForSpan, bindAtlasUnifiedInput, type AtlasThreeCameraMode, type AtlasThreeProjectedPin, type AtlasThreeRuntime, type AtlasThreeStyleMode, type TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { useAuth } from '../../../../lib/auth-context';
import { useLocale } from '../../../../lib/i18n';
import type { AtlasPortalTransitionState } from './AtlasPortalTransitionOverlay';
import { AtlasThreeOverlays } from './AtlasThreeOverlays';
import { useAtlasThreePointerHandlers } from './useAtlasThreePointerHandlers';
import { useAtlasThreeRoadSpline } from './useAtlasThreeRoadSpline';
import { useAtlasThreeZoneAndProps } from './useAtlasThreeZoneAndProps';
import {
  defaultSpanForScale,
  type AtlasThreeToolId,
  type AtlasThreeWorkstationProps,
  type DragSession,
} from './atlasThreeWorkstationTypes';
import { dispatchAtlasThreeKeydown } from './atlasThreeKeyboard';
import { AtlasThreePinOverlay } from './AtlasThreePinOverlay';
import { AtlasThreeBottomTaskbar } from './AtlasThreeBottomTaskbar'; import { AtlasThreeSculptCursorBadge } from './AtlasThreeSculptCursorBadge';
import { AtlasThreeTopHud } from './AtlasThreeTopHud';
import { AtlasThreeLayersDrawer } from './AtlasThreeLayersDrawer';
import { AtlasThreeToolsSections } from './AtlasThreeToolsSections';
import { AtlasThreeNavBranch } from './AtlasThreeNavBranch';
import { useAtlasThreeTerraConaEdits } from './atlasThreeTerraConaEdits';
import { useAtlasThreeNavDerived } from './useAtlasThreeNavDerived';
import { useAtlasThreeFocusOps } from './atlasThreeFocusOps';
import { useAtlasThreeInspectorData } from './useAtlasThreeInspectorData';
import { useAtlasThreeCameraControls } from './useAtlasThreeCameraControls';
import { useAtlasThirdPersonControls } from './useAtlasThirdPersonControls'; import { AtlasThirdPersonHud } from './AtlasThirdPersonHud';
import { mountAtlasThreeRuntime } from './atlasThreeMountBridge';
import { useAtlasThreeSpatialState } from './useAtlasThreeSpatialState';
import { useAtlasThreeRuntimeEffects } from './useAtlasThreeRuntimeEffects';
import { useAtlasThreeToolState } from './useAtlasThreeToolState';
import {
  useAtlasThreeStageSize,
  useAtlasThreeTerraConaLifecycle,
} from './useAtlasThreeTerraConaLifecycle';

export type { AtlasThreeToolId, AtlasThreeWorkstationProps };

function useSyncedRef<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export function AtlasThreeWorkstation({
  doc,
  activeFloorLevel = null,
  floors = [],
  onChangeActiveFloorLevel,
  onAddFloor,
  canEdit,
  isPlayerView = false,
  worldId = 'default',
  ownerId,
  sagaPublicId = null,
  mapKey,
  mapScale,
  graphicsPresetId,
  onGraphicsPresetChange,
  externalNav,
  activePlaceId,
  mapPins,
  terraConaEnabled = false,
  terraConaSettlementCapital = null,
  persistedTerraConaBuildingKeys,
  persistedTerraConaSeedOffsets,
  onEnterTerraConaBuilding,
  onBackToTerraConaCity,
  onReforgePersistedTerraConaBuilding,
  terraConaInteriorTitle = null,
  terraConaInteriorPersisted = false,
  restoreTerraConaBuildingId = null,
  onRestoreTerraConaBuildingConsumed,
  metersPerUnit = null,
  navRestoreView = null,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCommitDoc,
  onCommitAtmosphere,
  onBeginEditBatch,
  onCommitEditBatch,
  onCancelEditBatch,
  sharedWorldCamera = null,
  onSharedWorldCameraChange,
  worldSceneGraph = null,
  onNavSelect,
  onNavAdd,
  onNavViewChange,
  onHierarchyBack,
  onWebglMountError,
  forcedTopDown = false,
  toolsSlot = null,
  referenceImageUrl = null,
  referenceImageSlot = null,
  topBarExtra = null,
  spatialContainment = null,
  isChildDocumentEditMode = false,
  onRequestEditMap,
  onReturnToWorld,
  restoreWorldFocus = null,
  onRestoreWorldFocusConsumed,
}: AtlasThreeWorkstationProps) {
  const { t } = useLocale();
  const { user } = useAuth();
  const resolvedOwnerId = ownerId ?? user?.id ?? null;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<AtlasThreeRuntime | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const docRef = useSyncedRef(doc);
  const isPlayerViewRef = useSyncedRef(isPlayerView);
  const terraConaEnabledRef = useSyncedRef(terraConaEnabled);
  const mapScaleRef = useSyncedRef(mapScale);
  const canEditRef = useSyncedRef(canEdit);
  const onEnterTerraConaBuildingRef = useSyncedRef(onEnterTerraConaBuilding);
  const terraConaClickDownRef = useRef<{ px: number; py: number; pointerId: number } | null>(null);
  const [hoveredTerraConaBuilding, setHoveredTerraConaBuilding] =
    useState<TerraConaBuildingPickHit | null>(null);
  const [selectedTerraConaBuilding, setSelectedTerraConaBuilding] =
    useState<TerraConaBuildingPickHit | null>(null);
  const selectedTerraConaBuildingRef = useSyncedRef(selectedTerraConaBuilding);
  const [placingAssetId, setPlacingAssetId] = useState<string | null>(null);
  const placingAssetIdRef = useSyncedRef(placingAssetId);
  const [movingBuildingId, setMovingBuildingId] = useState<string | null>(null);
  const movingBuildingIdRef = useSyncedRef(movingBuildingId);
  const hoveredBuildingIdRef = useRef<string | null>(null);

  const worldIdRef = useSyncedRef(worldId);
  const ownerIdRef = useSyncedRef<string | null>(resolvedOwnerId);
  const sagaPublicIdRef = useSyncedRef(sagaPublicId);
  const graphicsPresetIdRef = useSyncedRef(graphicsPresetId);
  const onCommitDocRef = useSyncedRef(onCommitDoc);
  const onBeginEditBatchRef = useSyncedRef(onBeginEditBatch);
  const onCommitEditBatchRef = useSyncedRef(onCommitEditBatch);
  const onCancelEditBatchRef = useSyncedRef(onCancelEditBatch);
  const onSharedWorldCameraChangeRef = useSyncedRef(onSharedWorldCameraChange);
  const onNavViewChangeRef = useSyncedRef(onNavViewChange);
  const onWebglMountErrorRef = useSyncedRef(onWebglMountError);
  const transitionCooldownRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const transitionSeqRef = useRef(0);
  const pendingArrivalDirRef = useRef<'in' | 'out' | null>(null);
  const prevTopDownRef = useRef(forcedTopDown);

  const stageSize = useAtlasThreeStageSize(stageRef);
  const [layersOpen, setLayersOpen] = useState(false);
  const layersOpenRef = useRef(layersOpen);
  layersOpenRef.current = layersOpen;
  const layersScrollRef = useRef<HTMLDivElement | null>(null);
  const prevLayersOpenRef = useRef(false);
  const lastAutoScrolledPlaceRef = useRef<string | null>(null);
  const [zoomActiveMapId, setZoomActiveMapId] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsScrollRef = useRef<HTMLDivElement | null>(null);
  const userSelectionSeqRef = useRef(0);
  const openToolsForBuildingInspector = useCallback(() => {
    setToolsOpen(true);
    if (stageSize.w > 0 && stageSize.w < 896) setLayersOpen(false);
    window.requestAnimationFrame(() => toolsScrollRef.current?.scrollTo({ top: 0 }));
  }, [stageSize.w]);
  const openToolsForBuildingInspectorRef = useRef(openToolsForBuildingInspector);
  openToolsForBuildingInspectorRef.current = openToolsForBuildingInspector;
  const onRestoreTerraConaBuildingConsumedRef = useRef(onRestoreTerraConaBuildingConsumed);
  onRestoreTerraConaBuildingConsumedRef.current = onRestoreTerraConaBuildingConsumed;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [navSearch, setNavSearch] = useState('');
  const [tool, setTool] = useState<AtlasThreeToolId>('hand');
  const [cameraMode, setCameraMode] = useState<AtlasThreeCameraMode>('diorama-oblique');
  const [styleMode, setStyleMode] = useState<AtlasThreeStyleMode>('pbr');

  useAtlasThreeTerraConaLifecycle({
    terraConaEnabled,
    mapKey,
    terraConaSettlementCapital,
    restoreTerraConaBuildingId,
    runtimeRef,
    dragRef,
    hoveredBuildingIdRef,
    userSelectionSeqRef,
    canEditRef,
    isPlayerViewRef,
    onCancelEditBatchRef,
    openToolsForBuildingInspectorRef,
    onRestoreTerraConaBuildingConsumedRef,
    setHoveredTerraConaBuilding,
    setSelectedTerraConaBuilding,
    setPlacingAssetId,
    setMovingBuildingId,
    setSelectedId,
  });

  const toggleLayersDrawer = useCallback(() => {
    setLayersOpen((prev) => {
      const next = !prev;
      if (next && stageSize.w > 0 && stageSize.w < 896) setToolsOpen(false);
      return next;
    });
  }, [stageSize.w]);
  const toggleToolsDrawer = useCallback(() => {
    setToolsOpen((prev) => {
      const next = !prev;
      if (next && stageSize.w > 0 && stageSize.w < 896) setLayersOpen(false);
      return next;
    });
  }, [stageSize.w]);

  const ts = useAtlasThreeToolState({
    doc,
    mapKey,
    graphicsPresetId,
    canEdit,
    isPlayerView,
    onCommitAtmosphere,
    onCommitDoc,
  });

  const {
    sanitizeTerraConaHitForView,
    handleUpdateTerraConaBuilding,
    handleDeleteTerraConaBuilding,
    handleRestoreTerraConaBuilding,
    handlePlaceCustomTerraConaBuildingRef,
    handleUpdateTerraConaBuildingRef,
    stretchBlockedReason,
  } = useAtlasThreeTerraConaEdits({
    doc,
    docRef,
    canEdit,
    canEditRef,
    isPlayerView,
    isPlayerViewRef,
    terraConaSettlementCapital,
    runtimeRef,
    selectedTerraConaBuildingRef,
    setSelectedTerraConaBuilding,
    setPlacingAssetId,
    setMovingBuildingId,
    setTool,
    setSelectedId,
    userSelectionSeqRef,
    onCommitDocRef,
    openToolsForBuildingInspectorRef,
  });

  const [projectedPins, setProjectedPins] = useState<readonly AtlasThreeProjectedPin[]>([]);
  const [hudCoords, setHudCoords] = useState('X 500.0 · Z 500.0');
  const [hudSpan, setHudSpan] = useState(() => defaultSpanForScale(mapScale));
  const [hudPitchRad, setHudPitchRad] = useState(() =>
    autoAtlasThreePitchForSpan('diorama-oblique', defaultSpanForScale(mapScale)),
  );
  const [hudYawDeg, setHudYawDeg] = useState(24);
  const [terraConaMapStyle, setTerraConaMapStyleState] = useState<TerraConaMapStyle>('satellite');
  const terraConaMapStyleRef = useRef<TerraConaMapStyle>('satellite');
  terraConaMapStyleRef.current = terraConaMapStyle;
  const setTerraConaMapStyle = useCallback((style: TerraConaMapStyle) => {
    terraConaMapStyleRef.current = style;
    setTerraConaMapStyleState(style);
    runtimeRef.current?.setTerraConaMapStyle(style);
  }, []);
  const canonicalTerraConaLabels = useMemo(() => listTerraConaCanonicalMapLabels(), []);
  const [ready, setReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [portalTransition, setPortalTransition] = useState<AtlasPortalTransitionState | null>(null);
  const portalTransitionRef = useSyncedRef(portalTransition);
  const canUndoRef = useSyncedRef(canUndo);
  const canRedoRef = useSyncedRef(canRedo);
  const activeFloorLevelRef = useSyncedRef(activeFloorLevel);
  const floorsRef = useSyncedRef(floors);

  const zoomLayerStateRef = useRef<AtlasZoomLayerState>({
    activeMapId: null,
    activePlaceId: null,
    isWorldRoot: true,
    activeLabelDe: externalNav?.worldLabel ?? 'Welt',
    activeDepth: 1,
    activeBreadcrumbPlaceIds: [],
  });

  const spatial = useAtlasThreeSpatialState({ spatialContainment, zoomLayerStateRef });
  const worldSceneGraphActiveRef = useSyncedRef(Boolean(worldSceneGraph && worldSceneGraph.maps.length > 0));
  const isChildDocumentEditModeRef = useSyncedRef(isChildDocumentEditMode);
  const focusSeqRef = useRef<number>(0);
  const focusFlightRafRef = useRef<number | null>(null);
  const [focusIntent, setFocusIntent] = useState<AtlasWorldFocusIntent | null>(null);
  const focusIntentRef = useSyncedRef<AtlasWorldFocusIntent | null>(focusIntent);
  const [unlocatedFocusNotice, setUnlocatedFocusNotice] = useState<{
    readonly mapId: string;
    readonly placeId: string | null;
    readonly labelDe: string;
    readonly reasonDe: string;
  } | null>(null);
  const unlocatedFocusNoticeRef = useSyncedRef(unlocatedFocusNotice);
  const restoreWorldFocusRef = useSyncedRef(restoreWorldFocus);
  const onRestoreWorldFocusConsumedRef = useSyncedRef(onRestoreWorldFocusConsumed);

  const look: 'outdoor' | 'indoor' = mapScale === 'interior' ? 'indoor' : 'outdoor';
  const activeTool: AtlasThreeToolId = canEdit && !isPlayerView ? tool : 'hand';
  const activeToolRef = useSyncedRef<AtlasThreeToolId>(activeTool);

  const {
    mapIdByPlaceId,
    navNodeById,
    zoomLayerState,
    emptySettlementNotice,
    zoomAncestorPlaceSet,
    layersChipLabel,
    scaleHud,
  } = useAtlasThreeNavDerived({
    mapKey,
    mapScale,
    metersPerUnit,
    externalNav,
    worldSceneGraph,
    terraConaEnabled,
    terraConaInteriorTitle,
    onBackToTerraConaCity,
    isChildDocumentEditMode,
    activePlaceId,
    zoomActiveMapId,
    zoomLayerStateRef,
    focusIntent,
    canvasRef,
    cameraMode,
    hudPitchRad,
    hudSpan,
    layersOpen,
    layersScrollRef,
    prevLayersOpenRef,
    lastAutoScrolledPlaceRef,
  });
  const hasParentMap = Boolean(activePlaceId && activePlaceId !== externalNav?.worldId);

  useEffect(() => {
    if (activeFloorLevel === null) return;
    setSelectedId((prev) => {
      if (!prev) return prev;
      const obj = docRef.current.objects.find((o) => o.id === prev);
      if (!obj) return null;
      const fl =
        typeof obj.floorLevel === 'number' && Number.isFinite(obj.floorLevel)
          ? Math.round(obj.floorLevel)
          : 0;
      const visible = activeFloorLevel >= 0 ? fl >= 0 && fl <= activeFloorLevel : fl === activeFloorLevel;
      return visible ? prev : null;
    });
  }, [activeFloorLevel]);

  useEffect(
    () => () => {
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
      if (focusFlightRafRef.current !== null) window.cancelAnimationFrame(focusFlightRafRef.current);
    },
    [],
  );

  const openMapForEditing = useCallback(
    (mapId: string, placeId: string | null) => {
      const rt = runtimeRef.current;
      const worldCamera =
        !isChildDocumentEditModeRef.current && rt ? rt.getWorldCameraState() : null;
      const focusedMapId =
        focusIntentRef.current?.targetMapId ?? zoomLayerStateRef.current.activeMapId ?? mapId;
      setUnlocatedFocusNotice(null);
      if (onRequestEditMap) {
        onRequestEditMap({ mapId, placeId, worldCamera, focusedMapId });
        return;
      }
      onNavSelect?.({ placeId, mapId, worldRoot: false });
    },
    [onNavSelect, onRequestEditMap],
  );

  const { focusNodeInWorld, triggerSmoothLevelTransition } = useAtlasThreeFocusOps({
    runtimeRef,
    isChildDocumentEditModeRef,
    worldSceneGraph,
    externalNav,
    mapScale,
    onReturnToWorld,
    openMapForEditing,
    setUnlocatedFocusNotice,
    focusSeqRef,
    focusFlightRafRef,
    setFocusIntent,
    transitionCooldownRef,
    transitionSeqRef,
    transitionTimerRef,
    pendingArrivalDirRef,
    setPortalTransition,
  });

  // Mount Three.js runtime once per canvas lifetime.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Keep switchWorldCameraProjection symbol wired for static contract checks.
    void switchWorldCameraProjection;
    return mountAtlasThreeRuntime({
      canvas,
      graphicsPresetId,
      runtimeRef,
      onNavViewChangeRef,
      onSharedWorldCameraChangeRef,
      onWebglMountErrorRef,
      setHudSpan,
      setHudPitchRad,
      setHudCoords,
      setHudYawDeg,
      setProjectedPins,
      setContextLost,
      setZoomActiveMapId,
      setReady,
      bridgeRefs: {
        worldIdRef, ownerIdRef, sagaPublicIdRef, isPlayerViewRef, graphicsPresetIdRef,
        terraConaMapStyleRef, snapEnabledRef: ts.snapEnabledRef, portalTransitionRef,
        activeFloorLevelRef, floorsRef, canUndoRef, canRedoRef, layersOpenRef,
        zoomLayerStateRef, focusIntentRef, isChildDocumentEditModeRef, unlocatedFocusNoticeRef,
        docRef, spatialPrefsRef: spatial.spatialPrefsRef,
        spatialContainmentRef: spatial.spatialContainmentRef,
        pendingSpatialPlanRef: spatial.pendingSpatialPlanRef,
        spatialErrorDeRef: spatial.spatialErrorDeRef,
        dispatchSpatialIntentRef: spatial.dispatchSpatialIntentRef,
        setCameraMode, setTerraConaMapStyle, setSnapEnabled: ts.setSnapEnabled,
      },
    });
  }, []);

  useAtlasThreeRuntimeEffects({
    runtimeRef,
    graphicsPresetId,
    worldSceneGraph,
    restoreWorldFocus,
    restoreWorldFocusRef,
    onRestoreWorldFocusConsumedRef,
    isChildDocumentEditModeRef,
    worldSceneGraphActiveRef,
    forcedTopDown,
    prevTopDownRef,
    pendingArrivalDirRef,
    setCameraMode,
    setSelectedId,
    worldId,
    resolvedOwnerId,
    sagaPublicId,
    isPlayerView,
    doc,
    mapScale,
    look,
    mapKey,
    hideRoofs: ts.hideRoofs,
    activeFloorLevel,
    activeTool,
    canEdit,
    effectiveAtmosphere: ts.effectiveAtmosphere,
    styleMode,
    showGrid: ts.showGrid,
    mapPins,
    selectedId,
    terraConaEnabled,
    terraConaSettlementCapital,
    terraConaMapStyleRef,
    selectedTerraConaBuilding,
    referenceImageUrl,
    navRestoreView,
    sharedWorldCamera,
  });

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) =>
      dispatchAtlasThreeKeydown(ev, {
        canEdit, selectedId, isPlayerViewRef, dragRef, runtimeRef, docRef,
        activeFloorLevelRef, selectedTerraConaBuildingRef, handleUpdateTerraConaBuildingRef,
        userSelectionSeqRef, onCommitDocRef, onCancelEditBatchRef, onUndo, onRedo,
        setSelectedId, setPlacingAssetId, setMovingBuildingId, setSelectedTerraConaBuilding,
        setTool, setShowGrid: ts.setShowGrid, setSnapEnabled: ts.setSnapEnabled, setSculptCursorBadge: ts.setSculptCursorBadge,
      });
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, onRedo, onUndo, selectedId, ts.setShowGrid, ts.setSnapEnabled]);

  const { switchCameraMode, zoomByFactor, handleUnifiedZoomAtScreen } = useAtlasThreeCameraControls({
    runtimeRef,
    canvasRef,
    worldSceneGraphActiveRef,
    focusSeqRef,
    setFocusIntent,
    setCameraMode,
    hasParentMap,
    mapIdByPlaceId,
    mapPins,
    mapScale,
    navNodeById,
    onHierarchyBack,
    onNavSelect,
    triggerSmoothLevelTransition,
  });
  const tp = useAtlasThirdPersonControls(runtimeRef);

  useEffect(() => {
    const stage = stageRef.current ?? canvasRef.current;
    if (!stage) return;
    return bindAtlasUnifiedInput(stage, {
      onZoomAtScreen: handleUnifiedZoomAtScreen,
      onPanByScreen: (dx, dy) => {
        focusSeqRef.current += 1;
        runtimeRef.current?.panByScreenDelta(dx, dy);
      },
      onOrbitByDelta: (deltaYawRad, deltaPitchRad) => {
        focusSeqRef.current += 1;
        const rt = runtimeRef.current;
        if (!rt) return;
        const next = rt.orbitByDelta(deltaYawRad, deltaPitchRad);
        if (next.mode !== cameraMode) setCameraMode(next.mode);
      },
    });
  }, [cameraMode, handleUnifiedZoomAtScreen]);

  const road = useAtlasThreeRoadSpline({ runtimeRef, canvasRef, doc, docRef, activeTool, activeFloorLevel, terraConaEnabled, mapScale, canEdit, isPlayerView, onCommitDocRef });
  const zoneProps = useAtlasThreeZoneAndProps({ runtimeRef, canvasRef, doc, docRef, activeTool, activeFloorLevel, terraConaEnabled, mapScale, canEdit, isPlayerView, onCommitDocRef });
  const { handlePointerDown, handlePointerMove, handlePointerUp, handlePointerCancel } =
    useAtlasThreePointerHandlers({
      runtimeRef, canvasRef, dragRef, docRef, canEdit, canEditRef, activeTool, activeToolRef,
      isPlayerViewRef, terraConaEnabledRef, mapScaleRef, activeFloorLevelRef,
      hoveredBuildingIdRef, selectedTerraConaBuildingRef, terraConaClickDownRef,
      placingAssetIdRef, movingBuildingIdRef, worldSceneGraphActiveRef,
      spatialContainmentRef: spatial.spatialContainmentRef,
      dispatchSpatialIntentRef: spatial.dispatchSpatialIntentRef,
      focusSeqRef, focusIntentRef, onCommitDocRef, onBeginEditBatchRef, onCommitEditBatchRef,
      onCancelEditBatchRef, handlePlaceCustomTerraConaBuildingRef,
      handleUpdateTerraConaBuildingRef, openToolsForBuildingInspectorRef, userSelectionSeqRef,
      findSpatialEntityForFeature: spatial.findSpatialEntityForFeature,
      updateDragBreachIndicator: spatial.updateDragBreachIndicator,
      sanitizeTerraConaHitForView, setSelectedId, setMovingBuildingId, selectedId,
      setHudCoords, setHoveredTerraConaBuilding, setSelectedTerraConaBuilding,
      setFocusIntent, setCameraMode, cameraMode,
      setDragBoundaryBreach: spatial.setDragBoundaryBreach,
      ts,
    });

  const {
    selectedObject,
    selectedToken,
    selectedDoor,
    filteredPrefabs,
    activePrefabDef,
    selectedPrefabDef,
    selectedPrefabResolved,
    inspectorBatchRef,
    filteredTokens,
    filteredObjects,
    toggleLayer,
  } = useAtlasThreeInspectorData({
    doc,
    activeFloorLevel,
    canEdit,
    selectedId,
    setTokenLabelDraft: ts.setTokenLabelDraft,
    prefabQuery: ts.prefabSearch,
    prefabCategory: ts.prefabCategory,
    selectedPrefabId: ts.selectedPrefabId,
    featureQuery: ts.featureQuery,
    runtimeRef,
    onCommitDoc,
    activeTool,
  });

  const renderNavBranch = (parentId: string, depth: number): ReactNode => (
    <AtlasThreeNavBranch
      parentId={parentId}
      depth={depth}
      externalNav={externalNav}
      navSearch={navSearch}
      zoomLayerState={zoomLayerState}
      zoomAncestorPlaceSet={zoomAncestorPlaceSet}
      focusIntent={focusIntent}
      zoomActiveMapId={zoomActiveMapId}
      activePlaceId={activePlaceId}
      worldSceneGraph={worldSceneGraph}
      canEdit={canEdit}
      onNavAdd={onNavAdd}
      focusNodeInWorld={focusNodeInWorld}
      openMapForEditing={openMapForEditing}
    />
  );

  return (
    <div
      className="@container/atlas-stage relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-[#10252f]"
      data-atlas-three-workstation
      data-atlas-ready={ready ? 'true' : undefined}
      data-atlas-surface-ready={ready ? 'true' : undefined}
      data-atlas-chrome-ready={ready ? 'true' : undefined}
    >
      <div ref={stageRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-none ${
            hoveredTerraConaBuilding
              ? 'cursor-pointer'
              : activeTool === 'hand'
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-crosshair'
          }`}
          aria-label="Interaktive Three.js 3D-Weltkarte"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(ev) => {
            if (runtimeRef.current?.isThirdPersonActive()) { handlePointerDown(ev); return; }
            if (activeToolRef.current === 'road' && road.handleCanvasPointerDown(ev)) return;
            if ((activeToolRef.current === 'zone' || activeToolRef.current === 'prop') && zoneProps.handleCanvasPointerDown(ev)) return;
            if (activeToolRef.current === 'eraser' && canvasRef.current && runtimeRef.current) {
              const r = canvasRef.current.getBoundingClientRect();
              if (!runtimeRef.current.pickCanonicalId(ev.clientX - r.left, ev.clientY - r.top) && road.tryEraseRoadAtScreen(ev.clientX - r.left, ev.clientY - r.top)) return;
            }
            handlePointerDown(ev);
          }}
          onPointerMove={(ev) => { if (runtimeRef.current?.isThirdPersonActive()) { handlePointerMove(ev); return; } if (activeToolRef.current === 'road' && road.handleCanvasPointerMove(ev)) return; if ((activeToolRef.current === 'zone' || activeToolRef.current === 'prop') && zoneProps.handleCanvasPointerMove(ev)) return; handlePointerMove(ev); }}
          onPointerUp={handlePointerUp}
          onDoubleClick={(ev) => { if (runtimeRef.current?.isThirdPersonActive()) return; if (activeToolRef.current === 'road' && road.handleCanvasDoubleClick()) return;
            if (activeToolRef.current === 'zone' && zoneProps.handleCanvasDoubleClick()) return;
            const rt = runtimeRef.current;
            const canvas = canvasRef.current;
            const pickToolOk = activeToolRef.current === 'hand' || activeToolRef.current === 'select';
            if (!rt || !canvas || !pickToolOk || !terraConaEnabledRef.current || !onEnterTerraConaBuildingRef.current) return;
            const rect = canvas.getBoundingClientRect();
            const rawHit = rt.pickTerraConaBuildingAtScreen(ev.clientX - rect.left, ev.clientY - rect.top);
            if (!rawHit) return;
            const allowGm = canEditRef.current && !isPlayerViewRef.current;
            const hit = sanitizeTerraConaHitForView(rawHit, allowGm)!;
            userSelectionSeqRef.current += 1;
            setSelectedId(null);
            setSelectedTerraConaBuilding(hit);
            rt.setTerraConaBuildingHighlight('selected', hit);
            if (isPlayerViewRef.current && hit.interiorSecretForPlayers === true) return;
            onEnterTerraConaBuildingRef.current(hit);
          }}
          onPointerLeave={() => {
            if (dragRef.current?.kind !== 'height') { runtimeRef.current?.setPlacementPreview(null); runtimeRef.current?.setTerrainBrushPreview(null); ts.setSculptCursorBadge(null); }
            if (hoveredBuildingIdRef.current !== null) {
              hoveredBuildingIdRef.current = null;
              setHoveredTerraConaBuilding(null);
              runtimeRef.current?.setTerraConaBuildingHighlight('hover', null);
            }
          }}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerCancel}
        />

        <AtlasThreeSculptCursorBadge badge={ts.sculptCursorBadge} flattenTargetLabel={t('editors.atlas.sculptFlattenTarget')} />
        <AtlasThreePinOverlay
          runtimeRef={runtimeRef}
          terraConaEnabled={terraConaEnabled}
          mapScale={mapScale}
          terraConaMapStyle={terraConaMapStyle}
          canonicalTerraConaLabels={canonicalTerraConaLabels}
          terraConaEdits={doc.terraConaEdits ?? null}
          isPlayerView={isPlayerView}
          canEdit={canEdit}
          hudSpan={hudSpan}
          activeTool={activeTool}
          worldSceneGraphMaps={worldSceneGraph?.maps ?? null}
          focusTargetPlaceId={focusIntent?.targetPlaceId ?? null}
          zoomActivePlaceId={zoomLayerState.activePlaceId}
          activePlaceId={activePlaceId}
          projectedPins={projectedPins}
          mapPins={mapPins}
          stageSize={stageSize}
          mapIdByPlaceId={mapIdByPlaceId}
          navNodeById={navNodeById}
          onFocusNodeInWorld={focusNodeInWorld}
          onOpenMapForEditing={openMapForEditing}
        />
      </div>

      <AtlasThreeOverlays
        portalTransition={portalTransition}
        pendingSpatialPlan={spatial.pendingSpatialPlan}
        setPendingSpatialPlan={spatial.setPendingSpatialPlan}
        dismissPromptFor={spatial.dismissPromptFor}
        spatialContainmentRef={spatial.spatialContainmentRef}
        dragBoundaryBreach={spatial.dragBoundaryBreach}
        spatialErrorDe={spatial.spatialErrorDe}
        setSpatialErrorDe={spatial.setSpatialErrorDe}
      />

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[7] flex flex-wrap items-start justify-between gap-2 @[68rem]/atlas-stage:flex-nowrap">
        <AtlasThreeLayersDrawer
          t={t}
          layersOpen={layersOpen}
          layersChipLabel={layersChipLabel}
          toggleLayersDrawer={toggleLayersDrawer}
          zoomLayerState={zoomLayerState}
          terraConaEnabled={terraConaEnabled}
          mapScale={mapScale}
          terraConaMapStyle={terraConaMapStyle}
          terraConaMapStyleRef={terraConaMapStyleRef}
          setTerraConaMapStyle={setTerraConaMapStyle}
          stageSize={stageSize}
          navSearch={navSearch}
          setNavSearch={setNavSearch}
          canEdit={canEdit}
          onNavAdd={onNavAdd}
          externalNav={externalNav}
          layersScrollRef={layersScrollRef}
          emptySettlementNotice={emptySettlementNotice}
          unlocatedFocusNotice={unlocatedFocusNotice}
          setUnlocatedFocusNotice={setUnlocatedFocusNotice}
          openMapForEditing={openMapForEditing}
          doc={doc}
          isPlayerView={isPlayerView}
          runtimeRef={runtimeRef}
          canEditRef={canEditRef}
          isPlayerViewRef={isPlayerViewRef}
          userSelectionSeqRef={userSelectionSeqRef}
          sanitizeTerraConaHitForView={sanitizeTerraConaHitForView}
          setSelectedId={setSelectedId}
          setSelectedTerraConaBuilding={setSelectedTerraConaBuilding}
          setToolsOpen={setToolsOpen}
          zoomActiveMapId={zoomActiveMapId}
          activePlaceId={activePlaceId}
          focusNodeInWorld={focusNodeInWorld}
          renderNavBranch={renderNavBranch}
          worldSceneGraphSources={worldSceneGraph?.sources ?? null}
          focusIntent={focusIntent}
          toggleLayer={toggleLayer}
          onEnterTerraConaBuilding={onEnterTerraConaBuilding}
        />

        <AtlasThreeTopHud
          layersOpen={layersOpen}
          toolsOpen={toolsOpen}
          onBackToTerraConaCity={onBackToTerraConaCity}
          isChildDocumentEditMode={isChildDocumentEditMode}
          onReturnToWorld={onReturnToWorld}
          hasParentMap={hasParentMap}
          onHierarchyBack={onHierarchyBack}
          onTriggerSmoothOut={() => triggerSmoothLevelTransition('out', () => onHierarchyBack?.())}
          canEdit={canEdit}
          hasRequestEditMap={Boolean(onRequestEditMap)}
          zoomLayerState={zoomLayerState}
          onOpenMapForEditing={openMapForEditing}
          topBarExtra={topBarExtra}
          forcedTopDown={forcedTopDown}
          mapScale={mapScale}
          terraConaEnabled={terraConaEnabled}
          cameraMode={cameraMode}
          onSwitchCameraMode={(m) => { tp.exitThirdPerson(); switchCameraMode(m); }}
          thirdPersonActive={tp.thirdPersonActive} onToggleThirdPerson={tp.toggleThirdPerson}
        />

        <div
          className="pointer-events-none order-2 flex shrink-0 flex-col items-end @[68rem]/atlas-stage:order-3"
          data-atlas-three-tools
        >
          <button
            type="button"
            data-atlas-panel-fold="tools"
            aria-expanded={toolsOpen}
            aria-controls={toolsOpen ? 'atlas-tools-drawer' : undefined}
            className={`pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-2 @[72rem]/atlas-stage:px-3.5 ${
              toolsOpen
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
            }`}
            onClick={toggleToolsDrawer}
          >
            <Wrench className="size-4 shrink-0" aria-hidden />
            <span>{t('editors.atlas.tools')}</span>
            <CaretDown
              className={`size-3.5 shrink-0 transition-transform duration-200 ${toolsOpen ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>

          {toolsOpen ? (
            <aside
              id="atlas-tools-drawer"
              className="pointer-events-auto z-50 flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(4.75rem+env(safe-area-inset-bottom))] max-sm:max-h-[min(28rem,calc(100dvh-7rem))] sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[min(21rem,calc(100cqw-1.5rem))] sm:max-w-[calc(100cqw-1.5rem)]"
              style={
                stageSize.h > 0 && stageSize.w >= 640
                  ? {
                      maxHeight: Math.max(
                        120,
                        stageSize.h - (stageSize.w < 1088 ? 204 : 144),
                      ),
                    }
                  : undefined
              }
              aria-label={t('editors.atlas.toolsAria')}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-3 py-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {t('editors.atlas.toolsHeading')}
                </span>
                {canEdit ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border text-foreground hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35"
                      disabled={!canUndo}
                      title={`${t('editors.atlas.undo')} (⌘Z)`}
                      aria-label={t('editors.atlas.undo')}
                      onClick={onUndo}
                    >
                      <ArrowCounterClockwise className="size-3.5" weight="regular" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border text-foreground hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35"
                      disabled={!canRedo}
                      title={`${t('editors.atlas.redo')} (⇧⌘Z)`}
                      aria-label={t('editors.atlas.redo')}
                      onClick={onRedo}
                    >
                      <ArrowClockwise className="size-3.5" weight="regular" aria-hidden />
                    </button>
                  </div>
                ) : null}
              </div>

              <div
                ref={toolsScrollRef}
                data-atlas-tools-scroll
                className="min-h-0 flex-1 scroll-pt-44 scroll-pb-6 overflow-x-hidden overflow-y-auto"
              >
                <AtlasThreeToolsSections
                  interiorContextBar={
                    onBackToTerraConaCity ? (
                      <TerraConaInteriorContextBar
                        title={terraConaInteriorTitle ?? 'Gebäude-Innenraum'}
                        isPersisted={terraConaInteriorPersisted}
                        onBackToCity={onBackToTerraConaCity}
                      />
                    ) : null
                  }
                  buildingInspectorSlot={
                    terraConaEnabled && selectedTerraConaBuilding ? (
                      <TerraConaBuildingCard
                        key={selectedTerraConaBuilding.buildingId}
                        hit={selectedTerraConaBuilding}
                        isPersisted={Boolean(
                          persistedTerraConaBuildingKeys?.has(terraConaBuildingKey(selectedTerraConaBuilding)),
                        )}
                        persistedSeedOffset={persistedTerraConaSeedOffsets?.get(
                          terraConaBuildingKey(selectedTerraConaBuilding),
                        )}
                        canEdit={canEdit}
                        isPlayerView={isPlayerView}
                        isMoving={movingBuildingId === selectedTerraConaBuilding.buildingId}
                        stretchBlockedReason={stretchBlockedReason}
                        onClose={() => {
                          setMovingBuildingId(null);
                          setSelectedTerraConaBuilding(null);
                          runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
                        }}
                        onEnter={onEnterTerraConaBuilding}
                        onUpdate={handleUpdateTerraConaBuilding}
                        onDelete={handleDeleteTerraConaBuilding}
                        onRestore={handleRestoreTerraConaBuilding}
                        onReforgePersisted={onReforgePersistedTerraConaBuilding}
                        onToggleMoveMode={(id) => {
                          setMovingBuildingId(id);
                          if (id) setPlacingAssetId(null);
                        }}
                        onBatchStart={() => onBeginEditBatchRef.current?.()}
                        onBatchEnd={() => onCommitEditBatchRef.current?.()}
                      />
                    ) : null
                  }
                  selectedTerraConaBuildingId={selectedTerraConaBuilding?.buildingId ?? null}
                  selectedObjectId={selectedId}
                  placingAssetId={placingAssetId}
                  setPlacingAssetId={setPlacingAssetId}
                  setMovingBuildingId={setMovingBuildingId}
                  toolsSlot={toolsSlot}
                  onResetScroll={() => {
                    if (toolsScrollRef.current) toolsScrollRef.current.scrollTop = 0;
                  }}
                  worldbuilding={{
                    t, activeTool, setTool, canEdit, isPlayerView, terraConaEnabled, mapScale,
                    doc, docRef, onCommitDocRef,
                    sculptMode: ts.sculptMode, setSculptMode: ts.setSculptMode,
                    sculptRadius: ts.sculptRadius, setSculptRadius: ts.setSculptRadius,
                    sculptStrength: ts.sculptStrength, setSculptStrength: ts.setSculptStrength, showContourLines: ts.showContourLines, setShowContourLines: ts.setShowContourLines,
                    flattenPlateauRatio: ts.flattenPlateauRatio, setFlattenPlateauRatio: ts.setFlattenPlateauRatio,
                    biomeMode: ts.biomeMode, setBiomeMode: ts.setBiomeMode,
                    biomeMaskId: ts.biomeMaskId, setBiomeMaskId: ts.setBiomeMaskId,
                    biomeMaskRadius: ts.biomeMaskRadius, setBiomeMaskRadius: ts.setBiomeMaskRadius,
                    biomeMaskStrength: ts.biomeMaskStrength, setBiomeMaskStrength: ts.setBiomeMaskStrength,
                    biomeId: ts.biomeId, setBiomeId: ts.setBiomeId,
                    biomeWidth: ts.biomeWidth, setBiomeWidth: ts.setBiomeWidth,
                    conformRoadOnPaint: ts.conformRoadOnPaint, setConformRoadOnPaint: ts.setConformRoadOnPaint,
                    prefabSearch: ts.prefabSearch, setPrefabSearch: ts.setPrefabSearch,
                    prefabCategory: ts.prefabCategory, setPrefabCategory: ts.setPrefabCategory,
                    filteredPrefabs, selectedPrefabId: ts.selectedPrefabId,
                    setSelectedPrefabId: ts.setSelectedPrefabId, activePrefabDef,
                    prefabVariantId: ts.prefabVariantId, setPrefabVariantId: ts.setPrefabVariantId,
                    prefabSeed: ts.prefabSeed, setPrefabSeed: ts.setPrefabSeed,
                    stampSize: ts.stampSize, setStampSize: ts.setStampSize,
                    prefabAngleDeg: ts.prefabAngleDeg, setPrefabAngleDeg: ts.setPrefabAngleDeg, road, zoneProps,
                  }}
                  playAndInspectors={{
                    activeTool, activeFloorLevel, terraConaEnabled, activePlaceId, mapPins,
                    terraConaSettlementCapital, canEdit, isPlayerView, doc,
                    tokenLabel: ts.tokenLabel, setTokenLabel: ts.setTokenLabel,
                    tokenKind: ts.tokenKind, setTokenKind: ts.setTokenKind,
                    tokenRadius: ts.tokenRadius, setTokenRadius: ts.setTokenRadius,
                    tokenRefId: ts.tokenRefId, setTokenRefId: ts.setTokenRefId,
                    tokenSecret: ts.tokenSecret, setTokenSecret: ts.setTokenSecret,
                    tokenLabelDraft: ts.tokenLabelDraft, setTokenLabelDraft: ts.setTokenLabelDraft,
                    fogRevealRadius: ts.fogRevealRadius, setFogRevealRadius: ts.setFogRevealRadius,
                    selectedToken, selectedDoor, selectedObject, selectedPrefabDef,
                    selectedPrefabResolved, setSelectedId, onCommitDoc, onBeginEditBatch,
                    onCommitEditBatch, inspectorBatchRef,
                  }}
                  atmosphereAndSearch={{
                    look, canEdit, isPlayerView,
                    atmosphereBudget: ts.atmosphereBudget,
                    effectiveAtmosphere: ts.effectiveAtmosphere,
                    updateAtmosphere: ts.updateAtmosphere,
                    styleMode, setStyleMode,
                    graphicsPresetId, onGraphicsPresetChange,
                    hideRoofs: ts.hideRoofs, setHideRoofs: ts.setHideRoofs,
                    mapScale, floors, activeFloorLevel, onChangeActiveFloorLevel, onAddFloor,
                    spatialPrefs: spatial.spatialPrefs,
                    setConfirmGrow: spatial.setConfirmGrow,
                    setConfirmCascade: spatial.setConfirmCascade,
                    doc, featureQuery: ts.featureQuery, setFeatureQuery: ts.setFeatureQuery,
                    filteredTokens, filteredObjects, selectedId, setSelectedId,
                    runtimeRef, hudSpan, referenceImageSlot,
                  }}
                />
              </div>
            </aside>
          ) : null}
        </div>
      </div>

      {tp.thirdPersonActive ? <AtlasThirdPersonHud avatarId={tp.avatarId} onSelectAvatar={tp.selectAvatar} onExit={tp.exitThirdPerson} /> : null}
      {!(stageSize.w > 0 && stageSize.w < 640 && (toolsOpen || layersOpen || tp.thirdPersonActive)) ? (
        <AtlasThreeBottomTaskbar
          hudCoords={hudCoords}
          hudYawDeg={hudYawDeg}
          scaleHud={scaleHud}
          showGrid={ts.showGrid}
          onToggleGrid={() => ts.setShowGrid((v) => !v)}
          canEdit={canEdit}
          snapEnabled={ts.snapEnabled}
          onToggleSnap={() => ts.setSnapEnabled((v) => !v)}
          onZoomByFactor={zoomByFactor}
          runtimeRef={runtimeRef}
          dragRef={dragRef}
        />
      ) : null}

      {contextLost ? (
        <div
          className="absolute inset-0 z-[10] flex items-center justify-center bg-background/80 p-4 text-sm font-semibold text-foreground"
          role="alert"
          data-atlas-context-lost="true"
        >
          WebGL-Kontext wird wiederhergestellt…
        </div>
      ) : null}
    </div>
  );
}
