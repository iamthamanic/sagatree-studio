/**
 * AtlasThreeWorkstation — Full-Bleed Map-First SagaTree Three.js 3D Workstation.
 * Location: src/app/world/atlas/unified/AtlasThreeWorkstation.tsx
 *
 * Preserves SagaTree's original full-bleed Google-Maps / Figma spatial chrome:
 *  - 100 % full-bleed Three.js canvas with infinite ocean/meadow/sky & FogExp2
 *  - Top-left floating collapsible `Ebenen` glass chip → hierarchy + layer panel
 *    (starts collapsed; leaves bottom-left open for `Vollansicht` & `Golden`)
 *  - Top-center minimal floating glass pill (3D/Split/2D · Diorama/Satellit · Quality)
 *  - Top-right floating collapsible `Werkzeuge` glass chip → 3D tools, Darstellung
 *    (Tag/Abend/Nacht, PBR/Illustrativ/Cel, Dächer), Feature Search & Dungeon-Generator
 *  - Bottom-center floating Scale/HUD Taskbar (X · Z | − 100% + | ▦ Grid | ○ 0° Compass)
 *  - Butter-smooth Google-Maps inertia zoom with automatic cross-scale LOD transitions
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretDown,
  Hand,
  Wrench,
  X,
} from '@phosphor-icons/react';
import {
  ATLAS_ATMOSPHERE_BUDGETS,
  ATLAS_TOKEN_DEFAULT_RADIUS,
  defaultAtlasAtmosphereState,
  normalizeAtlasAtmosphere,
  resolveAtlasAtmosphereBudgetTier,
  checkContainment,
  createAtlasWorldCameraState,
  shouldPromptSpatialOperation,
  switchWorldCameraProjection,
  type AtlasAtmosphereState,
  type AtlasGeometryLodTier,
  type AtlasTerrainBiomeId,
  type AtlasWorldFocusIntent,
  type AtlasZoomLayerState,
  type SpatialBounds2D,
  type SpatialEditIntent,
  type SpatialEditPreferences,
  type WorldOperationPlan,
  type AtlasBiomeBrushId,
  type AtlasPrefabCategory,
  type AtlasTerrainSculptMode,
  type AtlasTokenKind,
} from '../../../../domains/world/atlas';

import {
  listTerraConaCanonicalMapLabels,
  terraConaBuildingKey,
  type TerraConaMapStyle,
} from '../../../../domains/world/auenwelt';

import {
  TerraConaBuildingCard,
  TerraConaInteriorContextBar,
} from '../TerraConaBuildingInspector';
import {
  AtlasThreeRuntime,
  autoAtlasThreePitchForSpan,
  bindAtlasUnifiedInput,
  defaultAtlasThreePitch,
  type AtlasThreeCameraMode,
  type AtlasThreeLightingMode,
  type AtlasThreeProjectedPin,
  type AtlasThreeStyleMode,
  type TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';

import {
  useAuth,
} from '../../../../lib/auth-context';
import {
  useLocale,
} from '../../../../lib/i18n';

import {
  AtlasPortalTransitionOverlay,
  type AtlasPortalTransitionState,
} from './AtlasPortalTransitionOverlay';
import {
  SpatialOperationConfirmDialog,
} from './SpatialOperationConfirmDialog';
import {
  defaultSpanForScale,
  type AtlasThreeToolId,
  type AtlasThreeWorkstationProps,
  type DragSession,
} from './atlasThreeWorkstationTypes';
import {
  dispatchAtlasThreeKeydown,
} from './atlasThreeKeyboard';
import {
  buildAtlasHeightfieldSummary,
  buildAtlasPlayStateSummary,
  buildAtlasPrefabSummary,
  buildAtlasSpatialStateSnapshot,
  buildFallbackMaterialSummary,
  buildFallbackStreamingSummary,
} from './atlasThreeDebugBridgeHelpers';
import {
  AtlasThreePinOverlay,
} from './AtlasThreePinOverlay';
import {
  AtlasThreeBottomTaskbar,
} from './AtlasThreeBottomTaskbar';
import {
  AtlasThreeTopHud,
} from './AtlasThreeTopHud';
import {
  AtlasThreeLayersDrawer,
} from './AtlasThreeLayersDrawer';
import {
  AtlasThreeAtmosphereAndSearch,
} from './AtlasThreeAtmosphereAndSearch';
import {
  AtlasThreeWorldbuildingPanels,
} from './AtlasThreeWorldbuildingPanels';
import {
  AtlasThreePlayAndInspectors,
} from './AtlasThreePlayAndInspectors';
import {
  AtlasThreeNavBranch,
} from './AtlasThreeNavBranch';
import {
  sanitizeTerraConaHitForViewPure,
  useAtlasThreeTerraConaEdits,
} from './atlasThreeTerraConaEdits';
import {
  useAtlasThreeNavDerived,
} from './useAtlasThreeNavDerived';
import {
  useAtlasThreeFocusOps,
} from './atlasThreeFocusOps';
import {
  useAtlasThreeInspectorData,
} from './useAtlasThreeInspectorData';
import { useAtlasThreeCameraControls } from './useAtlasThreeCameraControls';
import {
  runAtlasThreePointerDown,
} from './atlasThreePointerDown';
import {
  runAtlasThreePointerCancel,
  runAtlasThreePointerMove,
  runAtlasThreePointerUp,
} from './atlasThreePointerMoveUp';
import {
  buildEmptyAtlasWorldTerrainStats,
  buildFallbackAtlasMultiMapStats,
  pickAtlasDocObjectSummary,
  type AtlasThreeWindowBridge,
} from './atlasThreeWindowBridge';
import {
  useSpatialEditPreferences,
  type AtlasSpatialContainmentAdapter,
} from './useSpatialEditPreferences';

export type { AtlasThreeToolId, AtlasThreeWorkstationProps };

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
  const docRef = useRef(doc);
  docRef.current = doc;
  const isPlayerViewRef = useRef(isPlayerView);
  isPlayerViewRef.current = isPlayerView;
  const terraConaEnabledRef = useRef(terraConaEnabled);
  terraConaEnabledRef.current = terraConaEnabled;
  const mapScaleRef = useRef(mapScale);
  mapScaleRef.current = mapScale;
  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;
  const onEnterTerraConaBuildingRef = useRef(onEnterTerraConaBuilding);
  onEnterTerraConaBuildingRef.current = onEnterTerraConaBuilding;
  const terraConaClickDownRef = useRef<{ px: number; py: number; pointerId: number } | null>(null);
  const [hoveredTerraConaBuilding, setHoveredTerraConaBuilding] =
    useState<TerraConaBuildingPickHit | null>(null);
  const [selectedTerraConaBuilding, setSelectedTerraConaBuilding] =
    useState<TerraConaBuildingPickHit | null>(null);
  const selectedTerraConaBuildingRef = useRef(selectedTerraConaBuilding);
  selectedTerraConaBuildingRef.current = selectedTerraConaBuilding;
  const [placingAssetId, setPlacingAssetId] = useState<string | null>(null);
  const placingAssetIdRef = useRef(placingAssetId);
  placingAssetIdRef.current = placingAssetId;
  const [movingBuildingId, setMovingBuildingId] = useState<string | null>(null);
  const movingBuildingIdRef = useRef(movingBuildingId);
  movingBuildingIdRef.current = movingBuildingId;
  const hoveredBuildingIdRef = useRef<string | null>(null);
  useEffect(() => {
    hoveredBuildingIdRef.current = null;
    setHoveredTerraConaBuilding(null);
    setSelectedTerraConaBuilding(null);
    setPlacingAssetId(null);
    setMovingBuildingId(null);
    runtimeRef.current?.setTerraConaBuildingHighlight('hover', null);
    runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
  }, [terraConaEnabled, mapKey, terraConaSettlementCapital]);

  const worldIdRef = useRef(worldId);
  worldIdRef.current = worldId;
  const ownerIdRef = useRef<string | null>(resolvedOwnerId);
  ownerIdRef.current = resolvedOwnerId;
  const sagaPublicIdRef = useRef(sagaPublicId);
  sagaPublicIdRef.current = sagaPublicId;
  const graphicsPresetIdRef = useRef(graphicsPresetId);
  graphicsPresetIdRef.current = graphicsPresetId;
  const onCommitDocRef = useRef(onCommitDoc);
  onCommitDocRef.current = onCommitDoc;
  const onBeginEditBatchRef = useRef(onBeginEditBatch);
  onBeginEditBatchRef.current = onBeginEditBatch;
  const onCommitEditBatchRef = useRef(onCommitEditBatch);
  onCommitEditBatchRef.current = onCommitEditBatch;
  const onCancelEditBatchRef = useRef(onCancelEditBatch);
  onCancelEditBatchRef.current = onCancelEditBatch;
  const onSharedWorldCameraChangeRef = useRef(onSharedWorldCameraChange);
  onSharedWorldCameraChangeRef.current = onSharedWorldCameraChange;
  const onNavViewChangeRef = useRef(onNavViewChange);
  onNavViewChangeRef.current = onNavViewChange;
  const onWebglMountErrorRef = useRef(onWebglMountError);
  onWebglMountErrorRef.current = onWebglMountError;
  const transitionCooldownRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const transitionSeqRef = useRef(0);
  const pendingArrivalDirRef = useRef<'in' | 'out' | null>(null);
  const prevTopDownRef = useRef(forcedTopDown);

  // Map-First: both Ebenen & Werkzeuge start collapsed as floating frosted-glass chips!
  const [stageSize, setStageSize] = useState<{ readonly w: number; readonly h: number }>({
    w: 0,
    h: 0,
  });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = (): void => {
      const nextW = Math.round(el.clientWidth);
      const nextH = Math.round(el.clientHeight);
      setStageSize((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sync);
      return () => window.removeEventListener('resize', sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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
    if (stageSize.w > 0 && stageSize.w < 896) {
      setLayersOpen(false);
    }
    window.requestAnimationFrame(() => {
      toolsScrollRef.current?.scrollTo({ top: 0 });
    });
  }, [stageSize.w]);
  const openToolsForBuildingInspectorRef = useRef(openToolsForBuildingInspector);
  openToolsForBuildingInspectorRef.current = openToolsForBuildingInspector;
  const onRestoreTerraConaBuildingConsumedRef = useRef(onRestoreTerraConaBuildingConsumed);
  onRestoreTerraConaBuildingConsumedRef.current = onRestoreTerraConaBuildingConsumed;

  // Cancel any open edit batch if the workstation unmounts mid-drag.
  useEffect(() => {
    return () => {
      const drag = dragRef.current;
      if (
        drag &&
        (drag.kind === 'move-terra-cona-building' ||
          drag.kind === 'move-object' ||
          drag.kind === 'move-token' ||
          drag.kind === 'rotate-object' ||
          drag.kind === 'scale-object' ||
          drag.kind === 'height' ||
          drag.kind === 'biome')
      ) {
        dragRef.current = null;
        onCancelEditBatchRef.current?.();
      }
    };
  }, []);

  // Restore previously selected Terra Cona building after returning from its interior/dungeon.
  useEffect(() => {
    if (!restoreTerraConaBuildingId) return;
    if (!terraConaEnabled) {
      onRestoreTerraConaBuildingConsumedRef.current?.();
      return;
    }
    const startSeq = userSelectionSeqRef.current;
    let cancelled = false;
    let timerId: number | null = null;
    let attempts = 0;
    const tryRestore = () => {
      if (cancelled || userSelectionSeqRef.current !== startSeq) return;
      const rt = runtimeRef.current;
      const rawHit = rt?.getTerraConaBuildingHitById(restoreTerraConaBuildingId) ?? null;
      if (rawHit) {
        const hit = sanitizeTerraConaHitForViewPure(rawHit, canEditRef.current && !isPlayerViewRef.current);
        setSelectedId(null);
        setSelectedTerraConaBuilding(hit);
        rt?.setTerraConaBuildingHighlight('selected', hit);
        openToolsForBuildingInspectorRef.current();
        onRestoreTerraConaBuildingConsumedRef.current?.();
        return;
      }
      attempts += 1;
      if (attempts < 40) {
        timerId = window.setTimeout(tryRestore, 100);
      } else {
        onRestoreTerraConaBuildingConsumedRef.current?.();
      }
    };
    tryRestore();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [restoreTerraConaBuildingId, terraConaEnabled]);
  const toggleLayersDrawer = useCallback(() => {
    setLayersOpen((prev) => {
      const next = !prev;
      if (next && stageSize.w > 0 && stageSize.w < 896) {
        setToolsOpen(false);
      }
      return next;
    });
  }, [stageSize.w]);
  const toggleToolsDrawer = useCallback(() => {
    setToolsOpen((prev) => {
      const next = !prev;
      if (next && stageSize.w > 0 && stageSize.w < 896) {
        setLayersOpen(false);
      }
      return next;
    });
  }, [stageSize.w]);
  const [navSearch, setNavSearch] = useState('');
  const [tool, setTool] = useState<AtlasThreeToolId>('hand');
  const [cameraMode, setCameraMode] = useState<AtlasThreeCameraMode>('diorama-oblique');
  const [lightingMode, setLightingMode] = useState<AtlasThreeLightingMode>(
    doc.atmosphere?.timeOfDay ?? 'day',
  );
  useEffect(() => {
    setLightingMode(doc.atmosphere?.timeOfDay ?? 'day');
  }, [doc.atmosphere?.timeOfDay, mapKey]);
  const effectiveAtmosphere = useMemo<AtlasAtmosphereState>(
    () =>
      normalizeAtlasAtmosphere({
        ...(doc.atmosphere ?? defaultAtlasAtmosphereState()),
        timeOfDay: doc.atmosphere?.timeOfDay ?? lightingMode,
      }),
    [doc.atmosphere, lightingMode],
  );
  const latestAtmosphereRef = useRef<AtlasAtmosphereState>(effectiveAtmosphere);
  latestAtmosphereRef.current = effectiveAtmosphere;
  const atmosphereBudget = useMemo(
    () => ATLAS_ATMOSPHERE_BUDGETS[resolveAtlasAtmosphereBudgetTier(graphicsPresetId)],
    [graphicsPresetId],
  );
  const updateAtmosphere = useCallback(
    (patch: Partial<Omit<AtlasAtmosphereState, 'authority'>>) => {
      if (!canEdit || isPlayerView) return;
      const next = normalizeAtlasAtmosphere({
        ...latestAtmosphereRef.current,
        ...patch,
      });
      latestAtmosphereRef.current = next;
      setLightingMode(next.timeOfDay);
      if (onCommitAtmosphere) {
        onCommitAtmosphere(next);
      } else {
        onCommitDoc({ ...doc, atmosphere: next }, true);
      }
    },
    [canEdit, isPlayerView, doc, onCommitAtmosphere, onCommitDoc],
  );
  const [styleMode, setStyleMode] = useState<AtlasThreeStyleMode>('pbr');
  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(false);
  const snapEnabledRef = useRef(snapEnabled);
  snapEnabledRef.current = snapEnabled;
  const [hideRoofs, setHideRoofs] = useState(false);
  const [sculptMode, setSculptMode] = useState<AtlasTerrainSculptMode>('raise');
  const [sculptRadius, setSculptRadius] = useState(64);
  const [sculptStrength, setSculptStrength] = useState(3.2);
  const [flattenPlateauRatio, setFlattenPlateauRatio] = useState(0.5);
  const [biomeMode, setBiomeMode] = useState<'mask' | 'stroke'>('mask');
  const [biomeMaskId, setBiomeMaskId] = useState<AtlasTerrainBiomeId>('wald');
  const [biomeMaskRadius, setBiomeMaskRadius] = useState(60);
  const [biomeMaskStrength, setBiomeMaskStrength] = useState(0.85);
  const [biomeId, setBiomeId] = useState<AtlasBiomeBrushId>('gras');
  const [biomeWidth, setBiomeWidth] = useState(26);
  const [conformRoadOnPaint, setConformRoadOnPaint] = useState(true);
  const [prefabSearch, setPrefabSearch] = useState('');
  const [prefabCategory, setPrefabCategory] = useState<AtlasPrefabCategory | 'all'>('all');
  const [selectedPrefabId, setSelectedPrefabId] = useState<string>('house-fachwerk');
  const [prefabVariantId, setPrefabVariantId] = useState<string>('rot-giebel');
  const [prefabSeed, setPrefabSeed] = useState<number>(4101);
  const [prefabAngleDeg, setPrefabAngleDeg] = useState<number>(0);
  const [stampSize, setStampSize] = useState(0.72);
  const [tokenLabel, setTokenLabel] = useState('Held');
  const [tokenKind, setTokenKind] = useState<AtlasTokenKind>('pc');
  const [tokenRadius, setTokenRadius] = useState<number>(ATLAS_TOKEN_DEFAULT_RADIUS);
  const [tokenRefId, setTokenRefId] = useState('');
  const [tokenSecret, setTokenSecret] = useState(false);
  const [fogRevealRadius, setFogRevealRadius] = useState(85);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const {
    sanitizeTerraConaHitForView,
    applyTerraConaEdits,
    handleUpdateTerraConaBuilding,
    handleDeleteTerraConaBuilding,
    handleRestoreTerraConaBuilding,
    handlePlaceCustomTerraConaBuilding,
    handlePlaceCustomTerraConaBuildingRef,
    handleUpdateTerraConaBuildingRef,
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

  const [tokenLabelDraft, setTokenLabelDraft] = useState<string>('');
  const [featureQuery, setFeatureQuery] = useState('');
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
  const portalTransitionRef = useRef(portalTransition);
  portalTransitionRef.current = portalTransition;
  const canUndoRef = useRef(canUndo);
  canUndoRef.current = canUndo;
  const canRedoRef = useRef(canRedo);
  canRedoRef.current = canRedo;
  const activeFloorLevelRef = useRef(activeFloorLevel);
  activeFloorLevelRef.current = activeFloorLevel;
  const floorsRef = useRef(floors);
  floorsRef.current = floors;

  // SCM-04: Persistent spatial edit confirmation preferences (`spatialEdit.confirmGrow/Cascade`)
  const {
    prefs: spatialPrefs,
    setConfirmGrow,
    setConfirmCascade,
    dismissPromptFor,
  } = useSpatialEditPreferences();
  const spatialPrefsRef = useRef<SpatialEditPreferences>(spatialPrefs);
  spatialPrefsRef.current = spatialPrefs;
  const spatialContainmentRef = useRef<AtlasSpatialContainmentAdapter | null>(spatialContainment);
  spatialContainmentRef.current = spatialContainment;
  const [pendingSpatialPlan, setPendingSpatialPlan] = useState<WorldOperationPlan | null>(null);
  const pendingSpatialPlanRef = useRef<WorldOperationPlan | null>(pendingSpatialPlan);
  pendingSpatialPlanRef.current = pendingSpatialPlan;
  const [spatialErrorDe, setSpatialErrorDe] = useState<string | null>(null);
  const spatialErrorDeRef = useRef<string | null>(spatialErrorDe);
  spatialErrorDeRef.current = spatialErrorDe;
  const [dragBoundaryBreach, setDragBoundaryBreach] = useState<{
    readonly entityLabelDe: string;
    readonly carrierLabelDe: string;
  } | null>(null);
  const worldSceneGraphActiveRef = useRef<boolean>(false);
  worldSceneGraphActiveRef.current = Boolean(worldSceneGraph && worldSceneGraph.maps.length > 0);
  const isChildDocumentEditModeRef = useRef<boolean>(isChildDocumentEditMode);
  isChildDocumentEditModeRef.current = isChildDocumentEditMode;
  const focusSeqRef = useRef<number>(0);
  const focusFlightRafRef = useRef<number | null>(null);
  const [focusIntent, setFocusIntent] = useState<AtlasWorldFocusIntent | null>(null);
  const focusIntentRef = useRef<AtlasWorldFocusIntent | null>(focusIntent);
  focusIntentRef.current = focusIntent;
  const [unlocatedFocusNotice, setUnlocatedFocusNotice] = useState<{
    readonly mapId: string;
    readonly placeId: string | null;
    readonly labelDe: string;
    readonly reasonDe: string;
  } | null>(null);
  const unlocatedFocusNoticeRef = useRef(unlocatedFocusNotice);
  unlocatedFocusNoticeRef.current = unlocatedFocusNotice;
  const restoreWorldFocusRef = useRef(restoreWorldFocus);
  restoreWorldFocusRef.current = restoreWorldFocus;
  const onRestoreWorldFocusConsumedRef = useRef(onRestoreWorldFocusConsumed);
  onRestoreWorldFocusConsumedRef.current = onRestoreWorldFocusConsumed;

  const zoomLayerStateRef = useRef<AtlasZoomLayerState>({
    activeMapId: null,
    activePlaceId: null,
    isWorldRoot: true,
    activeLabelDe: externalNav?.worldLabel ?? 'Welt',
    activeDepth: 1,
    activeBreadcrumbPlaceIds: [],
  });

  const findSpatialEntityForFeature = useCallback((featureId: string) => {
    const adapter = spatialContainmentRef.current;
    if (!adapter) return null;
    const entities = Object.values(adapter.world.entities);
    const activeMap = zoomLayerStateRef.current.activeMapId;
    return (
      entities.find((e) => e.status === 'active' && e.featureId === featureId && e.mapId === activeMap) ??
      entities.find((e) => e.status === 'active' && e.featureId === featureId) ??
      null
    );
  }, []);

  const updateDragBreachIndicator = useCallback(
    (entityId: string | null | undefined, nextBounds: SpatialBounds2D | null) => {
      if (!entityId || !nextBounds) {
        setDragBoundaryBreach(null);
        return;
      }
      const adapter = spatialContainmentRef.current;
      if (!adapter) {
        setDragBoundaryBreach(null);
        return;
      }
      const check = checkContainment(adapter.world, entityId, nextBounds);
      if (check.fits) {
        setDragBoundaryBreach(null);
        return;
      }
      const ent = adapter.world.entities[entityId];
      const carrier = check.carrierId ? adapter.world.entities[check.carrierId] : null;
      setDragBoundaryBreach({
        entityLabelDe: ent?.labelDe ?? entityId,
        carrierLabelDe: carrier?.labelDe ?? 'Grenze',
      });
    },
    [],
  );

  const dispatchSpatialIntent = useCallback((intent: SpatialEditIntent) => {
    const adapter = spatialContainmentRef.current;
    if (!adapter) {
      return {
        ok: false,
        prompted: false,
        reasonDe: 'Kein aktives Spatial-Containment-Weltmodell geladen.',
      };
    }
    const planRes = adapter.planIntent(intent);
    if ('reasonDe' in planRes) {
      setSpatialErrorDe(planRes.reasonDe);
      return { ok: false, prompted: false, reasonDe: planRes.reasonDe };
    }
    setSpatialErrorDe(null);
    if (shouldPromptSpatialOperation(planRes.plan, spatialPrefsRef.current)) {
      setPendingSpatialPlan(planRes.plan);
      return { ok: true, prompted: true, plan: planRes.plan };
    }
    void adapter.commitPlan(planRes.plan).then((res) => {
      if ('reasonDe' in res) setSpatialErrorDe(res.reasonDe);
    });
    return { ok: true, prompted: false, plan: planRes.plan };
  }, []);
  const dispatchSpatialIntentRef = useRef(dispatchSpatialIntent);
  dispatchSpatialIntentRef.current = dispatchSpatialIntent;

  const look: 'outdoor' | 'indoor' = mapScale === 'interior' ? 'indoor' : 'outdoor';
  const activeTool: AtlasThreeToolId = canEdit && !isPlayerView ? tool : 'hand';
  const activeToolRef = useRef<AtlasThreeToolId>(activeTool);
  activeToolRef.current = activeTool;
  const {
    mapIdByPlaceId,
    navNodeById,
    activeDocMapId,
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
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (focusFlightRafRef.current !== null) {
        window.cancelAnimationFrame(focusFlightRafRef.current);
      }
    },
    [],
  );

  /** Open an explicit single-map document editor while saving the live world camera for clean return. */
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

  /**
   * Focus a hierarchy node inside the SAME continuous shared World Scene Graph:
   * - Computes real World-Space position & framing span strictly from ParentSpatialAnchors.
   * - Keeps canvas, Three.js runtime, shared world terrain, and focus chain intact (zero remount).
   * - Rejects unlocated maps honestly with a German notice + explicit "Karte bearbeiten" option.
   */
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
    let rt: AtlasThreeRuntime | null = null;
    let unregisterBridge: (() => void) | null = null;
    try {
      rt = new AtlasThreeRuntime({
        canvas,
        presetId: graphicsPresetId,
        onCameraChange: (v) => {
          setHudSpan(v.span);
          setHudPitchRad(v.pitchRad);
          setHudCoords(`X ${v.x.toFixed(1)} · Z ${v.z.toFixed(1)}`);
          const deg = ((Math.round((v.yawRad * 180) / Math.PI) % 360) + 360) % 360;
          setHudYawDeg(deg);
          onNavViewChangeRef.current?.({
            centerX: v.x,
            centerY: v.z,
            span: v.span,
            mode: v.mode,
          });
          onSharedWorldCameraChangeRef.current?.(
            createAtlasWorldCameraState({
              focusWorld: { x: v.x, y: v.z, z: 0 },
              span: v.span,
              yawRad: v.yawRad,
              pitchRad: v.pitchRad,
              projection: v.mode,
            }),
          );
        },
        onProjectedPins: (pins) => setProjectedPins(pins),
        onContextLostChange: (lost) => setContextLost(lost),
        onActiveEditorMapChange: (mapId) => setZoomActiveMapId(mapId),
      });
      runtimeRef.current = rt;
      setReady(true);
      onWebglMountErrorRef.current?.(null);

      const win = window as Window & { __sagatreeAtlas?: AtlasThreeWindowBridge };
      win.__sagatreeAtlas = {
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
          const emptyTerrain = buildEmptyAtlasWorldTerrainStats({ worldId: worldIdRef.current, isPlayerView: isPlayerViewRef.current, sagaPublicId: sagaPublicIdRef.current });
          const multiMap = rt?.getMultiMapStats() ?? buildFallbackAtlasMultiMapStats(emptyTerrain);
          const view = rt?.getView() ?? {
            mode: 'diorama-oblique' as const,
            x: 500,
            z: 500,
            span: 430,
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
              mapStyle: terraConaMapStyleRef.current,
            },
            cameraMode: stats.cameraMode,
            pitchRad: stats.pitchRad,
            yawRad: stats.yawRad,
            fogExpDensity: stats.fogExpDensity,
            atmosphere: rt?.getAtmosphereStats() ?? null,
            shadowHalf: stats.shadowHalf,
            visibleGroundSpanWu: stats.visibleGroundSpanWu,
            snapEnabled: snapEnabledRef.current,
            multiMap,
            terrain: multiMap.terrain,
            portalTransitionVisible: Boolean(portalTransitionRef.current),
            activeFloorLevel: activeFloorLevelRef.current,
            floorLevels: floorsRef.current.map((f) => f.level),
            canUndo: canUndoRef.current,
            canRedo: canRedoRef.current,
            layersOpen: layersOpenRef.current,
            zoomLayer: zoomLayerStateRef.current,
            focusIntent: focusIntentRef.current,
            editMode: isChildDocumentEditModeRef.current ? 'document-edit' : 'world-focus',
            unlocatedNotice: unlocatedFocusNoticeRef.current,
            ids: rt?.getRenderedIds() ?? [],
          };
        },
        setCameraMode: (m) => {
          setCameraMode(m);
          if (!rt) return;
          const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), m, {
            pitchRad: defaultAtlasThreePitch(m),
          });
          rt.setWorldCameraState(nextCam, false);
        },
        setYaw: (rad) => {
          rt?.setView({ yawRad: rad }, false);
        },
        setView: (next, animate = false) => {
          if (next.mode) setCameraMode(next.mode);
          rt?.setView(next, animate);
        },
        setFocusTargetMapId: (mapId) => {
          rt?.setFocusTargetMapId(mapId);
        },
        projectWorldToScreen: (x, z, y) =>
          rt?.projectWorldPointToScreen(x, z, y) ?? { px: 0, py: 0, visible: false },
        projectFeatureIdToScreen: (featureId) => rt?.projectFeatureIdToScreen(featureId) ?? null,
        pickWorldPointAtScreen: (px, py) => rt?.pickWorldPointAtScreen(px, py) ?? null,
        listTerraConaBuildings: (capital) => rt?.listTerraConaBuildings(capital) ?? [],
        setTerraConaMapStyle: (style) => setTerraConaMapStyle(style),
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
        setSnapEnabled: (enabled) => setSnapEnabled(enabled),
        pickAt: (px, py) => rt?.pickCanonicalId(px, py) ?? null,
        getRendererInfo: () =>
          rt?.getRendererInfo() ?? {
            webglRenderer: 'unknown',
            webglVendor: 'unknown',
            isSoftwareWebgl: true,
          },
        getDocObject: (id) => pickAtlasDocObjectSummary(docRef.current, id),
        getPrefabSummary: () => buildAtlasPrefabSummary(docRef.current),
        getPlayStateSummary: () => buildAtlasPlayStateSummary(docRef.current, isPlayerViewRef.current),
        getHeightfieldSummary: () => buildAtlasHeightfieldSummary(docRef.current, rt?.getMultiMapStats().terrain),
        getSpatialPrefs: () => ({ ...spatialPrefsRef.current }),
        getSpatialState: () =>
          buildAtlasSpatialStateSnapshot(
            spatialContainmentRef.current,
            pendingSpatialPlanRef.current,
            spatialErrorDeRef.current,
          ),
        requestSpatialIntent: (intent) => dispatchSpatialIntentRef.current(intent),
        undoSpatial: async () => (await spatialContainmentRef.current?.undo()) ?? false,
        redoSpatial: async () => (await spatialContainmentRef.current?.redo()) ?? false,
        getStreamingSummary: () =>
          rt
            ? rt.getStreamingStats()
            : buildFallbackStreamingSummary(graphicsPresetIdRef.current, worldIdRef.current, isPlayerViewRef.current, sagaPublicIdRef.current),
        getMaterialSummary: () =>
          rt
            ? rt.getMaterialKitStats()
            : buildFallbackMaterialSummary(graphicsPresetIdRef.current, worldIdRef.current, ownerIdRef.current, isPlayerViewRef.current, sagaPublicIdRef.current),
      };
      const mountedBridge = win.__sagatreeAtlas;
      unregisterBridge = () => {
        if (win.__sagatreeAtlas === mountedBridge) {
          delete win.__sagatreeAtlas;
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Three.js WebGL konnte nicht gestartet werden.';
      onWebglMountErrorRef.current?.(msg);
      setReady(false);
    }
    return () => {
      unregisterBridge?.();
      unregisterBridge = null;
      runtimeRef.current = null;
      rt?.dispose();
    };
  }, []);

  useEffect(() => {
    runtimeRef.current?.applyQualityProfile(graphicsPresetId);
  }, [graphicsPresetId]);

  // SWS-04: sync located world hierarchy into Multi-Map Scene Graph (incremental, zero clearRoot).
  // Also applies any pending post-edit world camera restore once the world scene graph is mounted!
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (worldSceneGraph && worldSceneGraph.maps.length > 0) {
      rt.setWorldSceneGraph(worldSceneGraph);
      const savedRestore = restoreWorldFocusRef.current;
      if (savedRestore && !isChildDocumentEditModeRef.current) {
        setCameraMode(savedRestore.camera.projection);
        rt.setFocusTargetMapId(savedRestore.focusedMapId);
        rt.setWorldCameraState(savedRestore.camera, false, { preserveMinSpan: true });
        onRestoreWorldFocusConsumedRef.current?.();
      }
    } else {
      rt.setWorldSceneGraph({ maps: [], sources: [] });
    }
  }, [worldSceneGraph, restoreWorldFocus]);

  // Unified Draufsicht toggle (SWS-05 E2): preserve focus, yawRad, and span across 2D ↔ 3D switch!
  useEffect(() => {
    if (prevTopDownRef.current === forcedTopDown) return;
    prevTopDownRef.current = forcedTopDown;
    const rt = runtimeRef.current;
    if (!rt) return;
    const nextMode: AtlasThreeCameraMode = forcedTopDown ? 'ortho-topdown' : 'diorama-oblique';
    const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), nextMode, {
      pitchRad: forcedTopDown
        ? Math.PI / 2
        : autoAtlasThreePitchForSpan('diorama-oblique', rt.getTargetView().span),
    });
    setCameraMode(nextMode);
    rt.setWorldCameraState(nextCam, true);
  }, [forcedTopDown]);

  // Push live canonical document + pins + visual modes into Three.js runtime.
  useEffect(() => {
    runtimeRef.current?.setStreamingAuthScope({
      worldId,
      ownerId: resolvedOwnerId,
      sagaPublicId,
      isPlayerView,
    });
    runtimeRef.current?.setSceneState({
      doc,
      mapScale,
      look,
      seed: mapKey,
      hideRoofs,
      activeFloorLevel,
      // Hand tool = play/explore: hide path/border wire clutter.
      hideRoads: activeTool === 'hand' || !canEdit,
      lightingMode: effectiveAtmosphere.timeOfDay,
      atmosphere: effectiveAtmosphere,
      styleMode,
      showGrid,
      pins: mapPins,
      selectedId,
      isPlayerView,
      gizmoVisible:
        canEdit &&
        !isPlayerView &&
        ((Boolean(selectedId) &&
          (activeTool === 'select' ||
            activeTool === 'move' ||
            activeTool === 'rotate' ||
            activeTool === 'scale')) ||
          (!selectedId &&
            terraConaEnabled &&
            Boolean(selectedTerraConaBuilding) &&
            (activeTool === 'select' || activeTool === 'move'))),
    });
    runtimeRef.current?.setTerraConaPresentation({
      enabled: terraConaEnabled,
      settlementCapital: terraConaSettlementCapital,
      buildingEdits: doc.terraConaEdits ?? null,
    });
    if (terraConaEnabled) {
      runtimeRef.current?.setTerraConaMapStyle(terraConaMapStyleRef.current);
    }
    runtimeRef.current?.setReferenceImagePresentation({
      layer: doc.referenceImage,
      resolvedUrl: referenceImageUrl ?? null,
    });
  }, [
    doc,
    mapScale,
    look,
    mapKey,
    hideRoofs,
    activeFloorLevel,
    effectiveAtmosphere,
    styleMode,
    showGrid,
    mapPins,
    selectedId,
    isPlayerView,
    referenceImageUrl,
    worldId,
    resolvedOwnerId,
    sagaPublicId,
    canEdit,
    activeTool,
    terraConaEnabled,
    terraConaSettlementCapital,
    selectedTerraConaBuilding,
  ]);

  // Smooth Google-Maps Flyover framing onto exact content center whenever active map changes!
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    setSelectedId(null);
    const arrivalDir = pendingArrivalDirRef.current;
    pendingArrivalDirRef.current = null;

    // Journey 4: when returning from single-map edit mode to the shared World Scene Graph,
    // restore the exact saved world camera + focus target instead of resetting to world overview!
    const savedRestore = restoreWorldFocusRef.current;
    if (savedRestore && !isChildDocumentEditModeRef.current) {
      setCameraMode(savedRestore.camera.projection);
      rt.setFocusTargetMapId(savedRestore.focusedMapId);
      rt.setWorldCameraState(savedRestore.camera, false, { preserveMinSpan: true });
      if (worldSceneGraphActiveRef.current) {
        onRestoreWorldFocusConsumedRef.current?.();
      }
      return;
    }

    if (forcedTopDown) {
      setCameraMode('ortho-topdown');
      rt.setView({ mode: 'ortho-topdown', pitchRad: Math.PI / 2 }, false);
      rt.frameContentBounds({ animateFrom: arrivalDir ?? 'in' });
      return;
    }

    // Always frame child single-document edit views cleanly onto their own local contentBounds
    // (never inherit a tiny world-space span like 3.5 onto a 0..1000 local settlement doc!).
    const isDefaultUnseenNavView =
      navRestoreView !== null &&
      navRestoreView.centerX === 500 &&
      navRestoreView.centerY === 500 &&
      navRestoreView.span === 530 &&
      navRestoreView.mode === 'ortho-topdown';
    if (
      (!isChildDocumentEditModeRef.current || navRestoreView?.forceRestore === true) &&
      navRestoreView &&
      !isDefaultUnseenNavView &&
      Number.isFinite(navRestoreView.centerX) &&
      Number.isFinite(navRestoreView.centerY) &&
      navRestoreView.span >= 0.08 &&
      navRestoreView.span <= 3600 &&
      !arrivalDir &&
      mapScale !== 'interior'
    ) {
      const targetMode: AtlasThreeCameraMode =
        navRestoreView.mode === 'perspective'
          ? 'perspective'
          : navRestoreView.mode === 'ortho-topdown'
            ? 'ortho-topdown'
            : 'diorama-oblique';
      setCameraMode(targetMode);
      const clampedSpan =
        navRestoreView.forceRestore === true
          ? Math.max(0.08, Math.min(navRestoreView.span, 3600))
          : Math.min(navRestoreView.span, defaultSpanForScale(mapScale) * 1.35);
      rt.setView(
        {
          mode: targetMode,
          x: navRestoreView.centerX,
          z: navRestoreView.centerY,
          span: clampedSpan,
          yawRad: sharedWorldCamera?.yawRad ?? rt.getTargetView().yawRad,
          pitchRad: autoAtlasThreePitchForSpan(targetMode, clampedSpan),
        },
        false,
      );
      return;
    }

    setCameraMode('diorama-oblique');
    rt.setView({ mode: 'diorama-oblique' }, false);
    rt.frameContentBounds({ animateFrom: arrivalDir ?? 'in' });
  }, [mapKey, mapScale]);

  // Explicit same-city return restore (e.g. exiting a Terra Cona building interior back to Dornell).
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !navRestoreView || navRestoreView.forceRestore !== true || mapScale === 'interior') {
      return;
    }
    if (
      !Number.isFinite(navRestoreView.centerX) ||
      !Number.isFinite(navRestoreView.centerY) ||
      !Number.isFinite(navRestoreView.span) ||
      navRestoreView.span < 0.08 ||
      navRestoreView.span >= 1200
    ) {
      return;
    }
    const targetMode: AtlasThreeCameraMode =
      navRestoreView.mode === 'perspective'
        ? 'perspective'
        : navRestoreView.mode === 'ortho-topdown'
          ? 'ortho-topdown'
          : 'diorama-oblique';
    const clampedSpan = Math.max(0.08, Math.min(navRestoreView.span, 1200));
    setCameraMode(targetMode);
    rt.setView(
      {
        mode: targetMode,
        x: navRestoreView.centerX,
        z: navRestoreView.centerY,
        span: clampedSpan,
        yawRad: sharedWorldCamera?.yawRad ?? rt.getTargetView().yawRad,
        pitchRad: autoAtlasThreePitchForSpan(targetMode, clampedSpan),
      },
      false,
    );
  }, [navRestoreView, mapScale, sharedWorldCamera?.yawRad]);

  // Keyboard shortcuts (W/E/T/Q, G=Grid, Cmd/Ctrl+Z, Escape, Delete)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) =>
      dispatchAtlasThreeKeydown(ev, {
        canEdit,
        selectedId,
        isPlayerViewRef,
        dragRef,
        runtimeRef,
        docRef,
        activeFloorLevelRef,
        userSelectionSeqRef,
        onCommitDocRef,
        onCancelEditBatchRef,
        onUndo,
        onRedo,
        setSelectedId,
        setPlacingAssetId,
        setMovingBuildingId,
        setSelectedTerraConaBuilding,
        setTool,
        setShowGrid,
        setSnapEnabled,
      });
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, onRedo, onUndo, selectedId]);

  // SWS-05 (E2): mode switch preserves focusWorld, yawRad, and span — NEVER resets yaw to 0!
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

  // SWS-06 (E3–E5): Non-passive wheel + Safari gesturestart/change/end listener for
  // MacBook Trackpad Pinch (ctrlKey+wheel / Safari gesture), Two-Finger Pan, Shift+Wheel Orbit,
  // and deltaMode normalization without browser-zoom conflicts.
  // Bound to `stageRef` (canvas + pin overlay layer) so wheel-zooming while hovering ANY map pin
  // label zooms straight into the 3D world like Google Maps (without intercepting drawer scroll!).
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

  const handlePointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerDown(ev, {
        runtimeRef,
        canvasRef,
        dragRef,
        docRef,
        canEdit,
        activeTool,
        isPlayerViewRef,
        terraConaEnabledRef,
        mapScaleRef,
        activeFloorLevelRef,
        snapEnabledRef,
        selectedTerraConaBuildingRef,
        terraConaClickDownRef,
        onBeginEditBatchRef,
        onCommitDocRef,
        findSpatialEntityForFeature,
        setSelectedId,
        setMovingBuildingId,
        selectedId,
        sculptMode,
        sculptRadius,
        sculptStrength,
        flattenPlateauRatio,
        biomeMode,
        biomeMaskId,
        biomeMaskRadius,
        biomeMaskStrength,
        biomeId,
        biomeWidth,
        selectedPrefabId,
        prefabVariantId,
        prefabSeed,
        prefabAngleDeg,
        stampSize,
        tokenLabel,
        tokenKind,
        tokenRadius,
        tokenRefId,
        tokenSecret,
        fogRevealRadius,
      }),
    [
      activeTool, biomeId, biomeMaskId, biomeMaskRadius, biomeMaskStrength, biomeMode,
      biomeWidth, canEdit, findSpatialEntityForFeature, flattenPlateauRatio, fogRevealRadius,
      prefabAngleDeg, prefabSeed, prefabVariantId, sculptMode, sculptRadius, sculptStrength,
      selectedId, selectedPrefabId, stampSize, tokenKind, tokenLabel, tokenRadius,
      tokenRefId, tokenSecret,
    ],
  );

  const handlePointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerMove(ev, {
        runtimeRef,
        canvasRef,
        dragRef,
        docRef,
        canEdit,
        canEditRef,
        activeTool,
        activeToolRef,
        isPlayerViewRef,
        terraConaEnabledRef,
        mapScaleRef,
        activeFloorLevelRef,
        snapEnabledRef,
        hoveredBuildingIdRef,
        selectedTerraConaBuildingRef,
        worldSceneGraphActiveRef,
        spatialContainmentRef,
        focusSeqRef,
        focusIntentRef,
        onCommitDocRef,
        handleUpdateTerraConaBuildingRef,
        updateDragBreachIndicator,
        setHudCoords,
        setHoveredTerraConaBuilding,
        setFocusIntent,
        setCameraMode,
        cameraMode,
        sculptMode,
        sculptRadius,
        sculptStrength,
        flattenPlateauRatio,
        biomeMaskId,
        biomeMaskRadius,
        biomeMaskStrength,
        selectedPrefabId,
        prefabVariantId,
        prefabSeed,
        prefabAngleDeg,
        stampSize,
        tokenRadius,
        fogRevealRadius,
      }),
    [
      activeTool, biomeMaskId, biomeMaskRadius, biomeMaskStrength, cameraMode, canEdit,
      flattenPlateauRatio, fogRevealRadius, prefabAngleDeg, prefabSeed, prefabVariantId,
      sculptMode, sculptRadius, sculptStrength, selectedPrefabId, stampSize, tokenRadius,
      updateDragBreachIndicator,
    ],
  );

  const handlePointerUp = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerUp(ev, {
        runtimeRef,
        canvasRef,
        dragRef,
        docRef,
        canEditRef,
        isPlayerViewRef,
        terraConaEnabledRef,
        terraConaClickDownRef,
        placingAssetIdRef,
        movingBuildingIdRef,
        selectedTerraConaBuildingRef,
        spatialContainmentRef,
        dispatchSpatialIntentRef,
        onCommitDocRef,
        onCommitEditBatchRef,
        onCancelEditBatchRef,
        handlePlaceCustomTerraConaBuildingRef,
        handleUpdateTerraConaBuildingRef,
        openToolsForBuildingInspectorRef,
        userSelectionSeqRef,
        conformRoadOnPaint,
        sanitizeTerraConaHitForView,
        setDragBoundaryBreach,
        setMovingBuildingId,
        setSelectedId,
        setSelectedTerraConaBuilding,
      }),
    [conformRoadOnPaint, sanitizeTerraConaHitForView],
  );

  const handlePointerCancel = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) =>
      runAtlasThreePointerCancel(ev, {
        runtimeRef,
        canvasRef,
        dragRef,
        terraConaClickDownRef,
        onCancelEditBatchRef,
        setDragBoundaryBreach,
      }),
    [],
  );
  const {
    isFloorVisible,
    visibleObjects,
    selectedObject,
    visibleTokens,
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
    setTokenLabelDraft,
    prefabQuery: prefabSearch,
    prefabCategory,
    selectedPrefabId,
    featureQuery,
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
      {/* 100% Full-Bleed Three.js Spatial Stage (canvas + map pin overlay share unified wheel/pinch input) */}
      <div ref={stageRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-none ${hoveredTerraConaBuilding
            ? 'cursor-pointer'
            : activeTool === 'hand'
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
            }`}
          aria-label="Interaktive Three.js 3D-Weltkarte"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={(ev) => {
            const rt = runtimeRef.current;
            const canvas = canvasRef.current;
            const pickToolOk = activeToolRef.current === 'hand' || activeToolRef.current === 'select';
            if (!rt || !canvas || !pickToolOk || !terraConaEnabledRef.current || !onEnterTerraConaBuildingRef.current) return;
            const rect = canvas.getBoundingClientRect();
            const rawHit = rt.pickTerraConaBuildingAtScreen(
              ev.clientX - rect.left,
              ev.clientY - rect.top,
            );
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
            runtimeRef.current?.setPlacementPreview(null);
            if (hoveredBuildingIdRef.current !== null) {
              hoveredBuildingIdRef.current = null;
              setHoveredTerraConaBuilding(null);
              runtimeRef.current?.setTerraConaBuildingHighlight('hover', null);
            }
          }}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerCancel}
        />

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

      {/* Thematic 3D Portal & Atmospheric Flight Overlay (Oak Tavern Doors, Crypt Portcullis, Google-Earth Flight) */}
      <AtlasPortalTransitionOverlay transition={portalTransition} />

      {/* SCM-04: German Confirmation Dialog for Auto-Grow & Soft-Cascade operations */}
      <SpatialOperationConfirmDialog
        plan={pendingSpatialPlan}
        onCancel={() => setPendingSpatialPlan(null)}
        onConfirm={({ dontAskAgain }) => {
          const plan = pendingSpatialPlan;
          setPendingSpatialPlan(null);
          if (!plan) return;
          if (dontAskAgain) {
            dismissPromptFor(plan.requiresConfirmation);
          }
          const adapter = spatialContainmentRef.current;
          if (!adapter) return;
          void adapter.commitPlan(plan).then((res) => {
            if ('reasonDe' in res) setSpatialErrorDe(res.reasonDe);
            else setSpatialErrorDe(null);
          });
        }}
      />

      {dragBoundaryBreach ? (
        <div
          role="status"
          data-atlas-scm-drag-breach
          className="pointer-events-none absolute top-16 left-1/2 z-[8] -translate-x-1/2 rounded-lg border border-accent bg-card/95 px-3 py-1.5 text-xs font-semibold text-accent shadow-xl backdrop-blur"
        >
          Überschreitet Grenze von „{dragBoundaryBreach.carrierLabelDe}“ — beim Loslassen bestätigen
        </div>
      ) : null}

      {spatialErrorDe ? (
        <div
          role="alert"
          data-atlas-scm-error
          className="pointer-events-auto absolute bottom-16 left-1/2 z-[8] flex max-w-md -translate-x-1/2 items-center gap-2 rounded-lg border border-destructive bg-card/95 px-3 py-2 text-xs text-destructive shadow-xl backdrop-blur"
        >
          <span>{spatialErrorDe}</span>
          <button
            type="button"
            className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded px-2.5 text-[11px] font-semibold text-foreground hover:text-accent"
            onClick={() => setSpatialErrorDe(null)}
          >
            Schließen
          </button>
        </div>
      ) : null}

      {/* TOP CHROME ROW: Non-overlapping flex layout keeps Ebenen, Topbar & Werkzeuge separated at every stage width */}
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
        onSwitchCameraMode={switchCameraMode}
      />

      {/* TOP-RIGHT Floating Collapsible `Werkzeuge` Chip & Frosted-Glass Drawer */}
      <div
        className="pointer-events-none order-2 flex shrink-0 flex-col items-end @[68rem]/atlas-stage:order-3"
        data-atlas-three-tools
      >
        <button
          type="button"
          data-atlas-panel-fold="tools"
          aria-expanded={toolsOpen}
          aria-controls={toolsOpen ? 'atlas-tools-drawer' : undefined}
          className={`pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold shadow-lg backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-2 @[72rem]/atlas-stage:px-3.5 ${toolsOpen
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border/90 bg-card/90 text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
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
            className="pointer-events-auto absolute right-0 top-full mt-2 flex min-h-0 w-[min(20rem,calc(100cqw-1.5rem))] max-w-[calc(100cqw-1.5rem)] flex-col overflow-hidden rounded-xl border border-border/90 bg-card/94 shadow-2xl backdrop-blur-md"
            style={
              stageSize.h > 0
                ? {
                    maxHeight: Math.max(
                      120,
                      stageSize.h - (stageSize.w < 640 ? 96 : stageSize.w < 1088 ? 204 : 144),
                    ),
                  }
                : undefined
            }
            aria-label={t('editors.atlas.toolsAria')}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border/80 px-3 py-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t('editors.atlas.toolsHeading')}
              </span>
              {canEdit ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border/80 text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35"
                    disabled={!canUndo}
                    title={`${t('editors.atlas.undo')} (⌘Z)`}
                    aria-label={t('editors.atlas.undo')}
                    onClick={onUndo}
                  >
                    <ArrowCounterClockwise className="size-3.5" weight="regular" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border/80 text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35"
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
              className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3"
            >
              {/* Interior/Dungeon Context Bar inside Werkzeuge while editing a Terra Cona building */}
              {onBackToTerraConaCity ? (
                <TerraConaInteriorContextBar
                  title={terraConaInteriorTitle ?? 'Gebäude-Innenraum'}
                  isPersisted={terraConaInteriorPersisted}
                  onBackToCity={onBackToTerraConaCity}
                />
              ) : null}

              {/* Embedded Terra Cona Building + Interior/Dungeon Context Inspector inside Werkzeuge */}
              {terraConaEnabled && selectedTerraConaBuilding ? (
                <TerraConaBuildingCard
                  key={selectedTerraConaBuilding.buildingId}
                  hit={selectedTerraConaBuilding}
                  isPersisted={Boolean(
                    persistedTerraConaBuildingKeys?.has(
                      terraConaBuildingKey(selectedTerraConaBuilding),
                    ),
                  )}
                  persistedSeedOffset={persistedTerraConaSeedOffsets?.get(
                    terraConaBuildingKey(selectedTerraConaBuilding),
                  )}
                  canEdit={canEdit}
                  isPlayerView={isPlayerView}
                  isMoving={movingBuildingId === selectedTerraConaBuilding.buildingId}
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
              ) : null}

              <AtlasThreeWorldbuildingPanels
                t={t}
                activeTool={activeTool}
                setTool={setTool}
                canEdit={canEdit}
                isPlayerView={isPlayerView}
                terraConaEnabled={terraConaEnabled}
                mapScale={mapScale}
                doc={doc}
                docRef={docRef}
                onCommitDocRef={onCommitDocRef}
                sculptMode={sculptMode}
                setSculptMode={setSculptMode}
                sculptRadius={sculptRadius}
                setSculptRadius={setSculptRadius}
                sculptStrength={sculptStrength}
                setSculptStrength={setSculptStrength}
                flattenPlateauRatio={flattenPlateauRatio}
                setFlattenPlateauRatio={setFlattenPlateauRatio}
                biomeMode={biomeMode}
                setBiomeMode={setBiomeMode}
                biomeMaskId={biomeMaskId}
                setBiomeMaskId={setBiomeMaskId}
                biomeMaskRadius={biomeMaskRadius}
                setBiomeMaskRadius={setBiomeMaskRadius}
                biomeMaskStrength={biomeMaskStrength}
                setBiomeMaskStrength={setBiomeMaskStrength}
                biomeId={biomeId}
                setBiomeId={setBiomeId}
                biomeWidth={biomeWidth}
                setBiomeWidth={setBiomeWidth}
                conformRoadOnPaint={conformRoadOnPaint}
                setConformRoadOnPaint={setConformRoadOnPaint}
                prefabSearch={prefabSearch}
                setPrefabSearch={setPrefabSearch}
                prefabCategory={prefabCategory}
                setPrefabCategory={setPrefabCategory}
                filteredPrefabs={filteredPrefabs}
                selectedPrefabId={selectedPrefabId}
                setSelectedPrefabId={setSelectedPrefabId}
                activePrefabDef={activePrefabDef}
                prefabVariantId={prefabVariantId}
                setPrefabVariantId={setPrefabVariantId}
                prefabSeed={prefabSeed}
                setPrefabSeed={setPrefabSeed}
                stampSize={stampSize}
                setStampSize={setStampSize}
                prefabAngleDeg={prefabAngleDeg}
                setPrefabAngleDeg={setPrefabAngleDeg}
              />
              <AtlasThreePlayAndInspectors
                activeTool={activeTool}
                activeFloorLevel={activeFloorLevel}
                terraConaEnabled={terraConaEnabled}
                activePlaceId={activePlaceId}
                mapPins={mapPins}
                terraConaSettlementCapital={terraConaSettlementCapital}
                canEdit={canEdit}
                isPlayerView={isPlayerView}
                doc={doc}
                tokenLabel={tokenLabel}
                setTokenLabel={setTokenLabel}
                tokenKind={tokenKind}
                setTokenKind={setTokenKind}
                tokenRadius={tokenRadius}
                setTokenRadius={setTokenRadius}
                tokenRefId={tokenRefId}
                setTokenRefId={setTokenRefId}
                tokenSecret={tokenSecret}
                setTokenSecret={setTokenSecret}
                tokenLabelDraft={tokenLabelDraft}
                setTokenLabelDraft={setTokenLabelDraft}
                fogRevealRadius={fogRevealRadius}
                setFogRevealRadius={setFogRevealRadius}
                selectedToken={selectedToken}
                selectedDoor={selectedDoor}
                selectedObject={selectedObject}
                selectedPrefabDef={selectedPrefabDef}
                selectedPrefabResolved={selectedPrefabResolved}
                setSelectedId={setSelectedId}
                onCommitDoc={onCommitDoc}
                onBeginEditBatch={onBeginEditBatch}
                onCommitEditBatch={onCommitEditBatch}
                inspectorBatchRef={inspectorBatchRef}
              />
              <AtlasThreeAtmosphereAndSearch
                look={look}
                canEdit={canEdit}
                isPlayerView={isPlayerView}
                atmosphereBudget={atmosphereBudget}
                effectiveAtmosphere={effectiveAtmosphere}
                updateAtmosphere={updateAtmosphere}
                styleMode={styleMode}
                setStyleMode={setStyleMode}
                hideRoofs={hideRoofs}
                setHideRoofs={setHideRoofs}
                mapScale={mapScale}
                floors={floors}
                activeFloorLevel={activeFloorLevel}
                onChangeActiveFloorLevel={onChangeActiveFloorLevel}
                onAddFloor={onAddFloor}
                spatialPrefs={spatialPrefs}
                setConfirmGrow={setConfirmGrow}
                setConfirmCascade={setConfirmCascade}
                doc={doc}
                featureQuery={featureQuery}
                setFeatureQuery={setFeatureQuery}
                filteredTokens={filteredTokens}
                filteredObjects={filteredObjects}
                selectedId={selectedId}
                setSelectedId={setSelectedId}
                runtimeRef={runtimeRef}
                hudSpan={hudSpan}
                terraConaEnabled={terraConaEnabled}
                placingAssetId={placingAssetId}
                setPlacingAssetId={setPlacingAssetId}
                setMovingBuildingId={setMovingBuildingId}
                setTool={setTool}
                toolsSlot={toolsSlot}
                referenceImageSlot={referenceImageSlot}
              />
            </div>
          </aside>
        ) : null}
      </div>
      </div>

      {!(stageSize.w > 0 && stageSize.w < 640 && (toolsOpen || layersOpen)) ? (
        <AtlasThreeBottomTaskbar
          hudCoords={hudCoords}
          hudYawDeg={hudYawDeg}
          scaleHud={scaleHud}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid((v) => !v)}
          canEdit={canEdit}
          snapEnabled={snapEnabled}
          onToggleSnap={() => setSnapEnabled((v) => !v)}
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
