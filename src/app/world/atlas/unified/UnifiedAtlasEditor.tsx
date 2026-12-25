/**
 * UnifiedAtlasEditor — multi-scale Canvas atlas (HTML prototype parity).
 * Location: src/app/world/atlas/unified/UnifiedAtlasEditor.tsx
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import {
  Wall,
  Door,
  CaretDown,
  Eraser,
  Hand,
  Cursor,
  PaintBrush,
  Mountains,
  Path,
  Polygon,
  Square,
  Stamp,
  type IconProps
} from '@phosphor-icons/react';
import {
  applyMapEdit,
  shouldRenderReferenceImageLayer,
  atlasMapPinFocusSpan,
  atlasProductBrushWidth,
  atlasProductStampSize,
  atlasSpanFromScale,
  atlasToolsForKind,
  buildDungeonGeneratorMeta,
  commitDungeonFeaturesToDoc,
  dungeonNeedsReforgeConfirm,
  isAtlasToolAllowed,
  mergeDungeonPreviewIntoDoc,
  type DungeonCommitPayload,
  type DungeonGenerateResult,
  type DungeonRasterizeResult,
  type DungeonThemeKey,
  emptyWebglRuntime,
  parseWebglRuntimeState,
  atlasInteractionModeLabelDe,
  resolveAtlasGestureDisambiguation,
  ATLAS_EDIT_HISTORY_LIMIT,
  beginAtlasEditBatch,
  createAtlasWorldCameraState,
  type AtlasWorldCameraState,
  cancelAtlasEditBatch,
  canAtlasRedo,
  canAtlasUndo,
  canEditFeatureKind,
  clampAtlasBrushUi,
  commitAtlasEditBatch,
  emptyAtlasEditHistory,
  isLayerLocked,
  pushAtlasEdit,
  redoAtlasEdit,
  undoAtlasEdit,
  type AtlasEditHistory,
  readLegacyWebglLocalStorage,
  setLayerLock,
  toggleSelection,
  syncCanvasDocIntoWebglRuntime,
  addFloorToDoc,
  MAX_BUILDING_FLOOR_LEVEL,
  buildHerbergeMultiFloorTemplate,
  filterDocForActiveFloor,
  generateSettlementExterior,
  isHerbergeInteriorContext,
  mergeSettlementPreviewIntoDoc,
  resolveDocFloors,
  type SettlementBiomeKind,
  type SettlementGenerateResult,
  type SettlementGeneratorMeta,
  type SettlementProfileId,
  type UnifiedCanvasDoc,
  type UnifiedCanvasLayerId,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasStampType,
  type UnifiedCanvasTool,
  type WebglRuntimeState,
  atlasHierarchyLodLayerFlags,
  wheelRequestsHierarchyBack,
} from '../../../../domains/world/atlas';
import {
  parseTerraConaTileLayer,
} from '../../../../domains/world/auenwelt';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import type { WorldNodeKind } from '../../../../domains/world/hierarchy';
import {
  atlasFitCamera,
  atlasScreenToWorld,
  atlasZoomAt,
  type AtlasCamera,
  type AtlasRect,
} from '../../../../domains/world/map';
import { Button } from '../../../../shared/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../../../../shared/ui/sheet';
import {
  placeKindForAuthor,
  seedKeyForAuthor,
  stampSizeForAuthor,
} from '../../../../domains/world/places';
import {
  CITY_RECT,
  ELDORIA_NODES,
  INN_RECT,
  NORTH_RECT,
  REGION_RECT,
  WORLD_RECT,
  demoSeedObjects,
  pointInRect,
} from './eldoria-scene';
import { getEldoriaArt } from './procedural-eldoria';
import {
  type AtlasDefinePlaceRequest,
} from './AtlasDefinePlacePanel';
import { AtlasNative3dEditor } from './AtlasNative3dEditor';
import type { AtlasThreeWorldMapSource } from '../../../../infrastructure/world/atlas-three';
import { AtlasSplit2dCanvas } from './AtlasSplit2dCanvas';
import { useAtlasGraphicsPreset } from './useAtlasGraphicsPreset';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';
import {
  PAINT_HEIGHT,
  PRODUCT_WORLD_RECT,
  easing,
  fingerprintSettlementHeightfield,
  stageAt,
  uid,
  type DragState,
  type UnifiedAtlasCreatePlaceInput,
  type UnifiedAtlasEditorProps,
} from './unifiedAtlasTypes';
import { drawUnifiedAtlasCanvas2d } from './unifiedAtlasCanvasDraw';
import {
  handleUnifiedAtlasDoubleClick,
  handleUnifiedAtlasPointerDown,
  handleUnifiedAtlasPointerMove,
  handleUnifiedAtlasPointerUp,
  type UnifiedAtlasPointerCtx,
} from './unifiedAtlasPointerOps';
import {
  UnifiedAtlasDungeonForgePanel,
  UnifiedAtlasFloorSwitcherPanel,
  UnifiedAtlasSettlementForgePanel,
} from './UnifiedAtlasForges';
import { UnifiedAtlasInspector2d } from './UnifiedAtlasInspector2d';
import { UnifiedAtlasLayersChrome2d } from './UnifiedAtlasLayersChrome2d';
import { UnifiedAtlas3dSurfaceControls } from './UnifiedAtlas3dSurfaceControls';
import { mergeWebglRuntimeIntoCanvasDoc } from './unifiedAtlasWebglPersist';
import {
  UnifiedAtlasToolRail2d,
  UnifiedAtlasZoomRail2d,
} from './UnifiedAtlasToolAndZoomRails2d';
import { dispatchUnifiedAtlasKeydown } from './unifiedAtlasKeyboard';
import {
  buildDungeonPreviewResult,
  buildSettlementPreviewResult,
  commitSettlementPreviewOutcome,
} from './unifiedAtlasForgeOps';

export type { UnifiedAtlasCreatePlaceInput, UnifiedAtlasEditorProps };

export function UnifiedAtlasEditor({
  doc,
  mapBounds,
  canEdit,
  onDocChange: onDocChangeProp,
  dungeonMeta = null,
  onDungeonMetaChange,
  settlementMeta = null,
  onSettlementMetaChange,
  onCreatePlace,
  placeNav = [],
  webglNavTree = null,
  activePlaceId = null,
  onWebglNavSelect,
  onWebglNavRename,
  onWebglNavAdd,
  onWebglNavDuplicate,
  onWebglNavArchive,
  onWebglNavReparent,
  activeNodeKind = null,
  mapSketchStatus = null,
  mapScale = 'world',
  basemapUrl = null,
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
  basemapTileLayer = null,
  atlasLabels = null,
  mapPins = null,
  metersPerUnit = null,
  surfaceMode: surfaceModeProp,
  onSurfaceModeChange,
  onRequestSave,
  onWebglMountError,
  surfaceActions = null,
  playerView = false,
  worldId,
  sagaPublicId = null,
  canvasLeftRail = null,
  mapKey = 'map',
  mapTitle = null,
  webglRuntime = null,
  onWebglRuntimeChange,
  locateSession = null,
  onLocateCommit,
  onLocateCancel,
  navRestoreView = null,
  navPendingFocus = null,
  onNavPendingFocusConsumed,
  onNavViewChange,
  onHierarchyBack,
  hierarchyLodBand = null,
  worldSceneGraph = null,
  spatialContainment = null,
  isChildDocumentEditMode = false,
  onRequestEditMap,
  onReturnToWorld,
  restoreWorldFocus = null,
  onRestoreWorldFocusConsumed,
  referenceImageUrl = null,
  referenceImageSlot = null,
}: UnifiedAtlasEditorProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef<AtlasCamera>({ center: { x: 720, y: 450 }, pixelsPerUnit: 1 });
  const fitRef = useRef(1);
  const dragRef = useRef<DragState>(null);
  const animRef = useRef<number | null>(null);
  // A pin click can switch maps (remount) while a camera flight is still running.
  useEffect(
    () => () => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
    },
    [],
  );
  const docRef = useRef(doc);
  docRef.current = doc;
  const dungeonMetaRef = useRef(dungeonMeta);
  dungeonMetaRef.current = dungeonMeta;
  const placeNavRef = useRef(placeNav);
  placeNavRef.current = placeNav;
  const webglRuntimeRef = useRef(webglRuntime);
  webglRuntimeRef.current = webglRuntime;
  const pinArmedRef = useRef(false);
  const marqueeArmedRef = useRef(false);
  const legacySeedRef = useRef<WebglRuntimeState | null | undefined>(undefined);
  if (legacySeedRef.current === undefined) {
    legacySeedRef.current = webglRuntime ? null : readLegacyWebglLocalStorage();
  }

  /** 2D doc mutations refresh in-memory webglRuntime for 3D remount (#749); persist strips sidecar geometry (ATL2-B04). */
  const onDocChange = useCallback(
    (next: UnifiedCanvasDoc) => {
      onDocChangeProp(next);
      if (!onWebglRuntimeChange || next.demoSeed !== false) return;
      const nextRuntime = syncCanvasDocIntoWebglRuntime(
        webglRuntimeRef.current ?? emptyWebglRuntime(),
        next,
      );
      webglRuntimeRef.current = nextRuntime;
      onWebglRuntimeChange(nextRuntime);
    },
    [onDocChangeProp, onWebglRuntimeChange],
  );
  const [localSurfaceMode, setLocalSurfaceMode] = useState<'3d' | '2d'>('3d');
  const [splitView, setSplitView] = useState(false);
  const [topDownSurface, setTopDownSurface] = useState(false);
  const surfaceMode = surfaceModeProp ?? localSurfaceMode;
  const setSurfaceMode = useCallback(
    (mode: '3d' | '2d') => {
      if (mode === '2d') setSplitView(false);
      setLocalSurfaceMode(mode);
      onSurfaceModeChange?.(mode);
    },
    [onSurfaceModeChange],
  );

  const [tool, setTool] = useState<UnifiedCanvasTool>('hand');
  /** ATL2-G03 — pan vs draw touch-action for adaptive gesture disambiguation. */
  const gesture = useMemo(
    () =>
      resolveAtlasGestureDisambiguation({
        tool,
        pointerType: 'touch',
        band: 'phone',
      }),
    [tool],
  );
  const [material, setMaterial] = useState<UnifiedCanvasMaterial>('gras');
  const [areaDraft, setAreaDraft] = useState<readonly (readonly [number, number])[]>([]);
  const areaDraftRef = useRef(areaDraft);
  areaDraftRef.current = areaDraft;
  const [areaHint, setAreaHint] = useState<string | null>(null);
  const [stamp, setStamp] = useState<UnifiedCanvasStampType>('baum');
  const [brushSize, setBrushSize] = useState(() => clampAtlasBrushUi(45));
  const [objectSize, setObjectSize] = useState(1);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = (id: string | null) => {
    setSelectedIds(id ? [id] : []);
  };
  const selectFeature = (id: string, additive: boolean) => {
    setSelectedIds((prev) => toggleSelection(prev, id, additive));
  };
  /* ATL3-V01 (#1295): device-local 3D quality switch (high / balanced / lite). */
  const { presetId: graphicsPresetId, setPresetId: setGraphicsPresetId } = useAtlasGraphicsPreset();
  const [dungeonSeed, setDungeonSeed] = useState('4242');
  const [dungeonRooms, setDungeonRooms] = useState(16);
  const [dungeonTheme, setDungeonTheme] = useState<DungeonThemeKey>('ancient');
  const [dungeonPreview, setDungeonPreview] = useState<{
    generate: DungeonGenerateResult;
    raster: DungeonRasterizeResult;
    payload: DungeonCommitPayload;
  } | null>(null);
  const dungeonPreviewRef = useRef(dungeonPreview);
  dungeonPreviewRef.current = dungeonPreview;
  const [dungeonError, setDungeonError] = useState<string | null>(null);
  const [activeFloorLevel, setActiveFloorLevel] = useState<number | null>(null);
  const activeFloorLevelRef = useRef(activeFloorLevel);
  activeFloorLevelRef.current = activeFloorLevel;
  const [threeMountFailed, setThreeMountFailed] = useState(false);
  const [settlementProfile, setSettlementProfile] = useState<SettlementProfileId>(
    () => settlementMeta?.profile ?? 'village',
  );
  const [settlementSeed, setSettlementSeed] = useState(() =>
    String(settlementMeta?.seed ?? 1604),
  );
  const [settlementBiome, setSettlementBiome] = useState<SettlementBiomeKind>(
    () => (settlementMeta?.profile === 'vlonvhel' ? 'temperate' : (settlementMeta?.biome ?? 'temperate')),
  );
  const effectiveSettlementBiome: SettlementBiomeKind =
    settlementProfile === 'vlonvhel' ? 'temperate' : settlementBiome;
  const [settlementPreview, setSettlementPreview] = useState<SettlementGenerateResult | null>(null);
  const [settlementPreviewBiome, setSettlementPreviewBiome] =
    useState<SettlementBiomeKind>('temperate');
  const settlementPreviewRef = useRef(settlementPreview);
  settlementPreviewRef.current = settlementPreview;
  const settlementPreviewHeightfieldRef = useRef<string>('none');
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [settlementSummaryDe, setSettlementSummaryDe] = useState<string | null>(null);
  const [settlementSectionOpen, setSettlementSectionOpen] = useState(false);
  const settlementMetaRef = useRef(settlementMeta);
  settlementMetaRef.current = settlementMeta;
  const settlementMetaHistoryRef = useRef<{
    past: (SettlementGeneratorMeta | null)[];
    future: (SettlementGeneratorMeta | null)[];
    batchStart: SettlementGeneratorMeta | null;
    batchActive: boolean;
  }>({ past: [], future: [], batchStart: null, batchActive: false });
  useEffect(() => {
    setActiveFloorLevel(null);
    setThreeMountFailed(false);
    setSettlementPreview(null);
    setSettlementError(null);
    setSettlementSummaryDe(null);
    settlementMetaHistoryRef.current = {
      past: [],
      future: [],
      batchStart: null,
      batchActive: false,
    };
  }, [mapKey]);
  const settlementMetaProfile = settlementMeta?.profile ?? null;
  const settlementMetaSeed = settlementMeta?.seed ?? null;
  const settlementMetaBiome = settlementMeta?.biome ?? null;
  useEffect(() => {
    if (settlementMetaProfile !== null && settlementMetaSeed !== null) {
      setSettlementProfile(settlementMetaProfile);
      setSettlementSeed(String(settlementMetaSeed));
      setSettlementBiome(
        settlementMetaProfile === 'vlonvhel'
          ? 'temperate'
          : (settlementMetaBiome ?? 'temperate'),
      );
    } else {
      setSettlementProfile('village');
      setSettlementSeed('1604');
      setSettlementBiome('temperate');
    }
  }, [settlementMetaProfile, settlementMetaSeed, settlementMetaBiome, mapKey]);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const [pinArmed, setPinArmed] = useState(false);
  const [marqueeArmed, setMarqueeArmed] = useState(false);
  const [placePin, setPlacePin] = useState<{ x: number; y: number } | null>(null);
  const [marqueeLive, setMarqueeLive] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [coords, setCoords] = useState('X 0 · Y 0');
  const [zoomPct, setZoomPct] = useState('100%');
  const [level, setLevel] = useState('WELT');
  const [crumb, setCrumb] = useState('Welt');
  const [pinScreen, setPinScreen] = useState<
    readonly { id: string; label: string; left: number; top: number; selected: boolean }[]
  >([]);
  const [viewport, setViewport] = useState({ width: 800, height: 500 });
  // SWS-05 (E1): shared World Camera state synced across 2D and 3D views.
  const [sharedWorldCamera, setSharedWorldCamera] = useState<AtlasWorldCameraState>(() =>
    createAtlasWorldCameraState(),
  );
  const [editHistory, setEditHistory] = useState<AtlasEditHistory>(() => emptyAtlasEditHistory());
  const editHistoryRef = useRef(editHistory);
  editHistoryRef.current = editHistory;
  const [historyLive, setHistoryLive] = useState('');
  const [layersSheetOpen, setLayersSheetOpen] = useState(false);
  const [, bump] = useState(0);
  const basemapImageRef = useRef<HTMLImageElement | null>(null);
  const [basemapReady, setBasemapReady] = useState(false);
  const basemapTileSpec = useMemo(
    () => parseTerraConaTileLayer(basemapTileLayer),
    [basemapTileLayer],
  );
  const basemapTileCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const basemapTileFailedAtRef = useRef<Map<string, number>>(new Map());
  const basemapTileInflightRef = useRef<Set<string>>(new Set());
  const basemapTileRetryTimerRef = useRef<number | null>(null);
  const [basemapTileEpoch, setBasemapTileEpoch] = useState(0);
  pinArmedRef.current = pinArmed;
  marqueeArmedRef.current = marqueeArmed;
  const scheduleBasemapTileRetry = useCallback((delayMs: number) => {
    if (typeof window === 'undefined' || basemapTileRetryTimerRef.current !== null) return;
    basemapTileRetryTimerRef.current = window.setTimeout(() => {
      basemapTileRetryTimerRef.current = null;
      setBasemapTileEpoch((n) => n + 1);
    }, Math.max(50, delayMs));
  }, []);
  const refresh = useCallback(() => {
    bump((n) => n + 1);
  }, []);

  useEffect(() => {
    const url = typeof basemapUrl === 'string' ? basemapUrl.trim() : '';
    if (!url) {
      basemapImageRef.current = null;
      setBasemapReady(false);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      basemapImageRef.current = img;
      setBasemapReady(true);
      refresh();
    };
    img.onerror = () => {
      if (cancelled) return;
      basemapImageRef.current = null;
      setBasemapReady(false);
      refresh();
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [basemapUrl, refresh]);

  useEffect(() => {
    basemapTileCacheRef.current.clear();
    basemapTileFailedAtRef.current.clear();
    basemapTileInflightRef.current.clear();
    if (basemapTileRetryTimerRef.current !== null) {
      window.clearTimeout(basemapTileRetryTimerRef.current);
      basemapTileRetryTimerRef.current = null;
    }
    setBasemapTileEpoch((n) => n + 1);
    return () => {
      if (basemapTileRetryTimerRef.current !== null) {
        window.clearTimeout(basemapTileRetryTimerRef.current);
        basemapTileRetryTimerRef.current = null;
      }
    };
  }, [basemapTileSpec]);

  const workingDoc = useMemo(() => {
    if (doc.objects.length > 0 || doc.strokes.length > 0 || !doc.demoSeed) return doc;
    return { ...doc, objects: demoSeedObjects() };
  }, [doc]);

  const refImgElRef = useRef<HTMLImageElement | null>(null);
  const [refImgEpoch, setRefImgEpoch] = useState(0);
  const refShouldFetch2d =
    surfaceMode !== '3d' &&
    Boolean(referenceImageUrl?.trim()) &&
    shouldRenderReferenceImageLayer({
      layer: workingDoc.referenceImage,
      isPlayerView: playerView,
      isSatelliteTopDown: false,
    });
  useEffect(() => {
    const url = refShouldFetch2d ? referenceImageUrl?.trim() || null : null;
    refImgElRef.current = null;
    setRefImgEpoch((n) => n + 1);
    if (!url) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'use-credentials';
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      refImgElRef.current = img;
      setRefImgEpoch((n) => n + 1);
    };
    img.onerror = () => {
      if (cancelled) return;
      refImgElRef.current = null;
      setRefImgEpoch((n) => n + 1);
    };
    img.src = url;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      refImgElRef.current = null;
    };
  }, [refShouldFetch2d, referenceImageUrl]);

  useEffect(() => {
    if (
      settlementPreview &&
      settlementPreviewHeightfieldRef.current !==
        fingerprintSettlementHeightfield(workingDoc.heightfield)
    ) {
      setSettlementPreview(null);
    }
  }, [settlementPreview, workingDoc.heightfield]);

  const docFloors = useMemo(() => resolveDocFloors(workingDoc), [workingDoc]);

  /** #1315 active-floor projection for 2D hit testing, snapping & marquee (mutations still write to `workingDoc`). */
  const activeFloorWorkingDoc = useMemo(
    () =>
      activeFloorLevel !== null
        ? filterDocForActiveFloor(workingDoc, activeFloorLevel, 'active-only')
        : workingDoc,
    [activeFloorLevel, workingDoc],
  );

  const settlementBaselineSignatures = settlementMeta?.baselineSignatures ?? null;

  const settlementBaseline = useMemo(
    () =>
      settlementMeta && !settlementMeta.baselineSignatures
        ? generateSettlementExterior({
            seed: settlementMeta.seed,
            profile: settlementMeta.profile,
            biome: settlementMeta.biome ?? 'temperate',
            ...(settlementMeta.population !== undefined
              ? { population: settlementMeta.population }
              : {}),
            heightfield: workingDoc.heightfield ?? null,
          })
        : null,
    [settlementMeta, workingDoc.heightfield],
  );

  const settlementKnownGeneratedIds = useMemo(
    () => (settlementMeta?.generatedIds ? new Set(settlementMeta.generatedIds) : null),
    [settlementMeta?.generatedIds],
  );

  /** Preview overlay — non-canonical until Bestätigen. */
  const forgeDisplayDoc = useMemo(() => {
    let next = workingDoc;
    if (dungeonPreview?.payload) {
      next = mergeDungeonPreviewIntoDoc(next, dungeonPreview.payload);
    }
    if (settlementPreview) {
      next = mergeSettlementPreviewIntoDoc(next, settlementPreview, {
        baseline: settlementBaseline,
        protectedIds: new Set(settlementMeta?.lockedIds ?? []),
        knownGeneratedIds: settlementKnownGeneratedIds,
        baselineSignatures: settlementBaselineSignatures,
      });
    }
    return next;
  }, [
    workingDoc,
    dungeonPreview,
    settlementPreview,
    settlementBaseline,
    settlementMeta?.lockedIds,
    settlementKnownGeneratedIds,
    settlementBaselineSignatures,
  ]);

  const forgePreviewActive = Boolean(dungeonPreview?.payload || settlementPreview);
  const effective3dCanEdit = canEdit && !forgePreviewActive;

  /**
   * ATL2-E04: semantic LOD ∧ editor layers for both 2D paint and 3D controlledSeed
   * (Codex P2 — hierarchyLodBand must affect 3D, not only Draufsicht).
   */
  const lodAwareDisplayDoc = useMemo(() => {
    if (!hierarchyLodBand) return forgeDisplayDoc;
    const lodFlags = atlasHierarchyLodLayerFlags(hierarchyLodBand, {
      terrain: forgeDisplayDoc.layers.terrain,
      region: forgeDisplayDoc.layers.region,
      city: forgeDisplayDoc.layers.city,
      interior: forgeDisplayDoc.layers.interior,
      objects: forgeDisplayDoc.layers.objects,
      grid: forgeDisplayDoc.layers.grid,
    });
    return {
      ...forgeDisplayDoc,
      layers: { ...forgeDisplayDoc.layers, ...lodFlags },
    };
  }, [forgeDisplayDoc, hierarchyLodBand]);

  const pushHistory = useCallback((prev: UnifiedCanvasDoc) => {
    const nextHistory = pushAtlasEdit(editHistoryRef.current, prev);
    editHistoryRef.current = nextHistory;
    setEditHistory(nextHistory);
    const metaHist = settlementMetaHistoryRef.current;
    if (metaHist.batchActive || nextHistory.batchBase !== null) {
      metaHist.future = [];
      return;
    }
    metaHist.past = [...metaHist.past, settlementMetaRef.current ?? null].slice(
      -ATLAS_EDIT_HISTORY_LIMIT,
    );
    metaHist.future = [];
  }, []);

  const startEditBatch = useCallback(() => {
    const metaHist = settlementMetaHistoryRef.current;
    if (!metaHist.batchActive && editHistoryRef.current.batchBase === null) {
      metaHist.batchStart = settlementMetaRef.current ?? null;
    }
    metaHist.batchActive = true;
    const nextHistory = beginAtlasEditBatch(editHistoryRef.current, docRef.current);
    editHistoryRef.current = nextHistory;
    setEditHistory(nextHistory);
  }, []);

  const endEditBatch = useCallback(() => {
    const prev = editHistoryRef.current;
    const committed = commitAtlasEditBatch(prev, docRef.current);
    editHistoryRef.current = committed;
    setEditHistory(committed);
    const metaHist = settlementMetaHistoryRef.current;
    if (committed.past.length > prev.past.length) {
      metaHist.past = [...metaHist.past, metaHist.batchStart].slice(-ATLAS_EDIT_HISTORY_LIMIT);
      metaHist.future = [];
    }
    metaHist.batchActive = false;
    metaHist.batchStart = null;
  }, []);

  const abortEditBatch = useCallback(() => {
    const metaHist = settlementMetaHistoryRef.current;
    const batchStart = metaHist.batchStart;
    metaHist.batchActive = false;
    metaHist.batchStart = null;
    const cancelled = cancelAtlasEditBatch(editHistoryRef.current);
    if (!cancelled) return;
    editHistoryRef.current = cancelled.history;
    setEditHistory(cancelled.history);
    onDocChange(cancelled.doc);
    if (batchStart !== (settlementMetaRef.current ?? null)) {
      settlementMetaRef.current = batchStart;
      onSettlementMetaChange?.(batchStart);
    }
  }, [onDocChange, onSettlementMetaChange]);

  const commit = useCallback(
    (next: UnifiedCanvasDoc, recordHistory: boolean) => {
      const prev = docRef.current;
      const stamped: UnifiedCanvasDoc = {
        ...next,
        demoSeed:
          next.demoSeed === false ? false : next.strokes.length === 0 && next.objects.length === 0,
      };
      if (recordHistory) {
        pushHistory(prev);
        const meta = dungeonMetaRef.current;
        if (meta?.confirmed && !meta.manualDirty) {
          onDungeonMetaChange?.({ ...meta, manualDirty: true });
        }
      }
      // Update docRef synchronously so rapid pointerDown->pointerMove->pointerUp never read stale state or drop Undo entries!
      docRef.current = stamped;
      onDocChange(stamped);
    },
    [onDocChange, onDungeonMetaChange, pushHistory],
  );

  const commitAtmosphere = useCallback(
    (atmosphere: NonNullable<UnifiedCanvasDoc['atmosphere']>) => {
      commit({ ...docRef.current, atmosphere }, true);
    },
    [commit],
  );

  const undo = useCallback(() => {
    const current = docRef.current;
    const stepped = undoAtlasEdit(editHistoryRef.current, current);
    if (!stepped) return;
    setEditHistory(stepped.history);
    // Keep non-canonical referenceImage outside canonical geometry undo/redo snapshots.
    const nextDoc = (() => {
      if (current.referenceImage !== undefined) {
        return { ...stepped.doc, referenceImage: current.referenceImage };
      }
      if (stepped.doc.referenceImage !== undefined) {
        const { referenceImage: _drop, ...rest } = stepped.doc;
        void _drop;
        return rest;
      }
      return stepped.doc;
    })();
    onDocChange(nextDoc);
    const metaHist = settlementMetaHistoryRef.current;
    if (metaHist.past.length > 0) {
      const prevMeta = metaHist.past[metaHist.past.length - 1] ?? null;
      metaHist.past = metaHist.past.slice(0, -1);
      metaHist.future = [settlementMetaRef.current ?? null, ...metaHist.future].slice(
        0,
        ATLAS_EDIT_HISTORY_LIMIT,
      );
      if (prevMeta !== (settlementMetaRef.current ?? null)) {
        settlementMetaRef.current = prevMeta;
        onSettlementMetaChange?.(prevMeta);
      }
    }
    setHistoryLive('Rückgängig ausgeführt');
  }, [onDocChange, onSettlementMetaChange]);

  const redo = useCallback(() => {
    const current = docRef.current;
    const stepped = redoAtlasEdit(editHistoryRef.current, current);
    if (!stepped) return;
    setEditHistory(stepped.history);
    const nextDoc = (() => {
      if (current.referenceImage !== undefined) {
        return { ...stepped.doc, referenceImage: current.referenceImage };
      }
      if (stepped.doc.referenceImage !== undefined) {
        const { referenceImage: _drop, ...rest } = stepped.doc;
        void _drop;
        return rest;
      }
      return stepped.doc;
    })();
    onDocChange(nextDoc);
    const metaHist = settlementMetaHistoryRef.current;
    if (metaHist.future.length > 0) {
      const nextMeta = metaHist.future[0] ?? null;
      metaHist.future = metaHist.future.slice(1);
      metaHist.past = [...metaHist.past, settlementMetaRef.current ?? null].slice(
        -ATLAS_EDIT_HISTORY_LIMIT,
      );
      if (nextMeta !== (settlementMetaRef.current ?? null)) {
        settlementMetaRef.current = nextMeta;
        onSettlementMetaChange?.(nextMeta);
      }
    }
    setHistoryLive('Wiederherstellen ausgeführt');
  }, [onDocChange, onSettlementMetaChange]);

  /** Min scale (max zoom-out). Basemap worlds may go wider than fit so ~1100 WE overview is reachable. */
  const minPixelsPerUnit = useCallback(() => {
    const fit = Math.max(0.05, fitRef.current);
    if (typeof basemapUrl === 'string' && basemapUrl.trim()) {
      const overview = viewport.height > 0 ? viewport.height / (2 * 1100) : fit * 0.45;
      return Math.min(fit * 0.55, Math.max(0.05, overview));
    }
    return fit * 0.7;
  }, [basemapUrl, viewport.height]);

  const goToRect = useCallback(
    (rect: AtlasRect, duration = 650, onComplete?: () => void) => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
      // Recompute fit from the target rect — never floor with a stale inflated fitRef
      // (that clamped Terra Cona "Zur Weltkarte" to ~350 WE instead of full overview).
      const computed = Math.min(
        (viewport.width - 120) / Math.max(1, rect.width),
        (viewport.height - 115) / Math.max(1, rect.height),
      );
      const targetScale = Math.min(Math.max(computed, minPixelsPerUnit()), 320);
      const start = {
        x: camRef.current.center.x,
        y: camRef.current.center.y,
        s: camRef.current.pixelsPerUnit,
        t: performance.now(),
      };
      const dest = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const ms = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : duration;
      const frame = (now: number) => {
        const t = ms > 0 ? easing(Math.min(1, (now - start.t) / ms)) : 1;
        camRef.current = {
          center: {
            x: start.x + (dest.x - start.x) * t,
            y: start.y + (dest.y - start.y) * t,
          },
          pixelsPerUnit: Math.exp(Math.log(start.s) + (Math.log(targetScale) - Math.log(start.s)) * t),
        };
        refresh();
        if (t < 1) animRef.current = requestAnimationFrame(frame);
        else {
          animRef.current = null;
          onComplete?.();
        }
      };
      animRef.current = requestAnimationFrame(frame);
    },
    [viewport.height, viewport.width, refresh, minPixelsPerUnit],
  );

  const onNavViewChangeRef = useRef(onNavViewChange);
  onNavViewChangeRef.current = onNavViewChange;

  const reportNavView = useCallback(() => {
    // 3D surface reports via AtlasNative3dEditor — do not overwrite with idle 2D camRef.
    if (surfaceMode === '3d') return;
    if (!onNavViewChangeRef.current || viewport.height <= 0) return;
    onNavViewChangeRef.current({
      centerX: camRef.current.center.x,
      centerY: camRef.current.center.y,
      span: atlasSpanFromScale(camRef.current.pixelsPerUnit, viewport.height),
      mode: 'ortho-topdown',
    });
  }, [viewport.height, surfaceMode]);

  useEffect(() => {
    if (!navRestoreView || viewport.height <= 0) return;
    const ppu = Math.max(
      minPixelsPerUnit(),
      Math.min(320, viewport.height / (2 * Math.max(0.5, navRestoreView.span))),
    );
    camRef.current = {
      center: { x: navRestoreView.centerX, y: navRestoreView.centerY },
      pixelsPerUnit: ppu,
    };
    refresh();
  }, [mapKey, navRestoreView, viewport.height, refresh, minPixelsPerUnit]);

  useEffect(() => {
    if (!navPendingFocus) return;
    // Consume only after the fly finishes so parent-space focus plays before a map switch (ATL2-E03).
    goToRect(
      {
        x: navPendingFocus.x,
        y: navPendingFocus.y,
        width: navPendingFocus.width,
        height: navPendingFocus.height,
      },
      650,
      () => {
        onNavPendingFocusConsumed?.();
      },
    );
  }, [navPendingFocus, goToRect, onNavPendingFocusConsumed]);

  useEffect(() => {
    reportNavView();
    return () => {
      reportNavView();
    };
  }, [mapKey, reportNavView]);

  const mapWorldRect =
    workingDoc.demoSeed !== false ? WORLD_RECT : PRODUCT_WORLD_RECT;

  // The stage only exists in the Draufsicht branch; re-attach when the surface flips.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const width = Math.max(220, r.width);
      const height = Math.max(220, r.height);
      setViewport({ width, height });
      const bounds = docRef.current.demoSeed !== false ? WORLD_RECT : PRODUCT_WORLD_RECT;
      const fit = atlasFitCamera(bounds, { width, height }, 48);
      const prevFit = fitRef.current;
      fitRef.current = fit.pixelsPerUnit;
      // Always open on the full world map; only preserve relative zoom after first fit.
      if (camRef.current.pixelsPerUnit <= 1.01 || prevFit <= 0) {
        camRef.current = fit;
      } else {
        camRef.current = {
          ...camRef.current,
          pixelsPerUnit: camRef.current.pixelsPerUnit * (fit.pixelsPerUnit / prevFit),
        };
      }
      refresh();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [refresh, surfaceMode]);

  const productWorldFitDoneRef = useRef(false);
  useEffect(() => {
    productWorldFitDoneRef.current = false;
  }, [workingDoc.demoSeed, mapKey]);
  // Product maps: one-shot snap to full world extents once the stage has a real size.
  // Hierarchy restore owns the camera when navRestoreView is present (Codex P1).
  useEffect(() => {
    if (workingDoc.demoSeed !== false) return;
    if (productWorldFitDoneRef.current) return;
    if (viewport.width < 220 || viewport.height < 220) return;
    if (navRestoreView) {
      productWorldFitDoneRef.current = true;
      return;
    }
    const fit = atlasFitCamera(PRODUCT_WORLD_RECT, viewport, 48);
    fitRef.current = fit.pixelsPerUnit;
    // Terra Cona / Azgaar: open slightly wider than tight fit so state labels breathe (Maps OUT).
    if (typeof basemapUrl === 'string' && basemapUrl.trim() && viewport.height > 0) {
      const overviewPpu = Math.min(fit.pixelsPerUnit, viewport.height / (2 * 1000));
      camRef.current = {
        center: { x: PRODUCT_WORLD_RECT.x + PRODUCT_WORLD_RECT.width / 2, y: PRODUCT_WORLD_RECT.y + PRODUCT_WORLD_RECT.height / 2 },
        pixelsPerUnit: Math.max(0.05, overviewPpu),
      };
    } else {
      camRef.current = fit;
    }
    productWorldFitDoneRef.current = true;
    refresh();
  }, [workingDoc.demoSeed, viewport.width, viewport.height, refresh, navRestoreView, basemapUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    void basemapTileEpoch;
    void refImgEpoch;
    drawUnifiedAtlasCanvas2d({
      canvas,
      viewport,
      cam: camRef.current,
      fitScale: fitRef.current,
      lodAwareDisplayDoc,
      workingDoc,
      activeFloorLevel,
      mapScale,
      mapBounds,
      playerView,
      selectedId,
      areaDraft,
      marqueeLive,
      placePin,
      dungeonPreviewActive: dungeonPreview != null,
      basemapReady,
      basemapImage: basemapImageRef.current,
      basemapTileSpec,
      basemapTileCacheRef,
      basemapTileFailedAtRef,
      basemapTileInflightRef,
      scheduleBasemapTileRetry,
      setBasemapTileEpoch,
      refImgEl: refImgElRef.current,
      atlasLabels,
      mapPins,
      activePlaceId,
      placeNav: placeNavRef.current,
      setLevel,
      setCrumb,
      setZoomPct,
      setPinScreen,
    });
  });

  const worldFromClient = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, px: 0, py: 0 };
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const w = atlasScreenToWorld(
      { x: px, y: py },
      camRef.current,
      { width: viewport.width, height: viewport.height },
    );
    return { ...w, px, py };
  };

  const worldFromEvent = (e: { clientX: number; clientY: number }) =>
    worldFromClient(e.clientX, e.clientY);

  const currentSpan = () => atlasSpanFromScale(camRef.current.pixelsPerUnit, viewport.height);

  const brushWidth = () => {
    if (workingDoc.demoSeed === false) {
      return atlasProductBrushWidth(currentSpan(), brushSize);
    }
    const st = stageAt(camRef.current, camRef.current.pixelsPerUnit);
    return PAINT_HEIGHT[st] * (brushSize / 45);
  };

  const stampSizeNow = () => {
    if (workingDoc.demoSeed === false) {
      return atlasProductStampSize(currentSpan(), objectSize);
    }
    const st = stageAt(camRef.current, camRef.current.pixelsPerUnit);
    const base = { world: 25, north: 11, region: 7, city: 3, inn: 0.95 }[st] ?? 5;
    return base * objectSize;
  };

  /** Same as a 3D pin click: fly to the pin and select the place (opens its own map when it has one). */
  const focusMapPin = (id: string) => {
    const pin = mapPins?.find((p) => p.id === id);
    if (!pin) return;
    const span = atlasMapPinFocusSpan(pin, mapScale, currentSpan());
    const halfW = span * (viewport.width / Math.max(1, viewport.height));
    goToRect({ x: pin.x - halfW, y: pin.y - span, width: halfW * 2, height: span * 2 });
    const node = webglNavTree?.nodes.find((n) => n.id === id) ?? null;
    const mapId = node?.primaryMapId ?? null;
    onWebglNavSelect?.({
      placeId: id,
      mapId,
      worldRoot: false,
      located: node?.located === true,
      drillAllowed: !!mapId && node?.located === true,
    });
  };

  const pointerCtx: UnifiedAtlasPointerCtx = {
    stageRef, animRef, dragRef, camRef, pinArmedRef, marqueeArmedRef, areaDraftRef,
    workingDoc, activeFloorWorkingDoc, activeFloorLevel, canEdit, locateSession, tool, stamp, material,
    worldFromEvent, brushWidth, stampSizeNow, canEditFeatureKind, commit, onDocChange,
    startEditBatch, endEditBatch, selectFeature, setSelectedIds, setCoords, setMarqueeLive,
    setPlacePin, setPinArmed, setMarqueeArmed, setPlaceError, setAreaDraft, setAreaHint,
    onLocateCommit, refresh,
  };
  const onPointerDown = (e: React.PointerEvent) => handleUnifiedAtlasPointerDown(e, pointerCtx);
  const onPointerMove = (e: React.PointerEvent) => handleUnifiedAtlasPointerMove(e, pointerCtx);
  const onPointerUp = (e: React.PointerEvent) => handleUnifiedAtlasPointerUp(e, pointerCtx);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const minPpu = minPixelsPerUnit();
    const atMinSpan = camRef.current.pixelsPerUnit <= minPpu * 1.02;
    if (
      onHierarchyBack &&
      wheelRequestsHierarchyBack({ deltaY: e.deltaY, atMinSpan })
    ) {
      onHierarchyBack();
      return;
    }
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const next = atlasZoomAt(
      camRef.current,
      { width: viewport.width, height: viewport.height },
      cursor,
      camRef.current.pixelsPerUnit * Math.exp(-e.deltaY * 0.0019),
      minPpu,
      320,
    );
    camRef.current = next;
    refresh();
  };

  const setLayer = (id: UnifiedCanvasLayerId, on: boolean) => {
    commit({ ...workingDoc, layers: { ...workingDoc.layers, [id]: on } }, false);
  };

  const setLayerLocked = (id: UnifiedCanvasLayerId, locked: boolean) => {
    commit(
      {
        ...workingDoc,
        layerLocks: setLayerLock(workingDoc.layerLocks ?? {}, id, locked),
      },
      false,
    );
  };

  const layerLocked = (id: UnifiedCanvasLayerId) =>
    isLayerLocked(workingDoc.layerLocks, id);

  const toolIcons: Record<UnifiedCanvasTool, ComponentType<IconProps>> = {
    hand: Hand,
    select: Cursor,
    brush: PaintBrush,
    height: Mountains,
    area: Polygon,
    road: Path,
    room: Square,
    wall: Wall,
    door: Door,
    stamp: Stamp,
    erase: Eraser,
  };
  const tools = atlasToolsForKind(activeNodeKind ?? null).map((t) => ({
    id: t.id,
    label: t.labelDe,
    Icon: toolIcons[t.id],
  }));

  useEffect(() => {
    if (!isAtlasToolAllowed(tool, activeNodeKind ?? null)) {
      setTool('hand');
      setAreaDraft([]);
      setAreaHint(null);
    }
  }, [activeNodeKind, tool]);

  useEffect(() => {
    if (tool !== 'area') {
      setAreaDraft([]);
      setAreaHint(null);
    }
  }, [tool]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) =>
      dispatchUnifiedAtlasKeydown(ev, {
        locateSession,
        tool,
        canEdit,
        material,
        activeFloorLevel,
        docRef,
        areaDraftRef,
        dragRef,
        setMarqueeLive,
        setAreaDraft,
        setAreaHint,
        setTool,
        commit,
        refresh,
        onLocateCancel,
        onHierarchyBack,
        undo,
        redo,
        onRequestSave,
      });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    tool,
    canEdit,
    material,
    commit,
    refresh,
    locateSession,
    onLocateCancel,
    onHierarchyBack,
    undo,
    redo,
    onRequestSave,
  ]);

  const handleDefinePlace = async (req: AtlasDefinePlaceRequest) => {
    if (!onCreatePlace || !canEdit) return;
    if (!placePin) { setPlaceError('Zuerst auf der Karte markieren (Pin oder Rahmen).'); return; }
    const input = { authorKind: req.authorKind, name: req.name, settlementPresetId: req.settlementPresetId, x: placePin.x, y: placePin.y, stampSize: stampSizeForAuthor(req.authorKind, req.settlementPresetId), seedKey: seedKeyForAuthor(req.authorKind, req.settlementPresetId), placeKind: placeKindForAuthor(req.authorKind) };
    setPlaceBusy(true); setPlaceError(null);
    try {
      await onCreatePlace(input);
      if (canEditFeatureKind(workingDoc, 'object')) {
        commit(applyMapEdit(workingDoc, { op: 'add_object', object: { id: uid(), type: 'haus', x: input.x, y: input.y, size: input.stampSize, height: req.authorKind === 'building' ? 1.2 : req.authorKind === 'settlement' ? 2.4 : 0.4 } }), true);
      }
      setPlacePin(null); setMarqueeLive(null); setPinArmed(false); setMarqueeArmed(false);
    } catch (err) {
      setPlaceError(err instanceof Error ? err.message : 'Ort konnte nicht angelegt werden.');
    } finally { setPlaceBusy(false); }
  };

  const isDemo = workingDoc.demoSeed !== false;
  const isWorldStarter = workingDoc.rooms.some((r) => r.id === 'w.ocean');

  const DUNGEON_THEME_LABELS: Record<DungeonThemeKey, string> = {
    ancient: 'Antik',
    molten: 'Magma',
    frost: 'Frost',
    grim: 'Düster',
    verdant: 'Grün',
  };

  const runDungeonGenerate = useCallback(() => {
    setDungeonError(null);
    if (dungeonNeedsReforgeConfirm(dungeonMeta)) {
      if (
        !window.confirm(
          'Dungeon neu generieren? Bestätigte oder manuell geänderte Generator-Geometrie wird erst beim Bestätigen ersetzt — handgezeichnete Räume bleiben.',
        )
      ) {
        return;
      }
    }
    const built = buildDungeonPreviewResult({
      seedRaw: dungeonSeed,
      roomCount: dungeonRooms,
      themeKey: dungeonTheme,
    });
    if (built.ok === false) {
      setDungeonPreview(null);
      setDungeonError(built.errorDe);
      return;
    }
    setDungeonPreview({ generate: built.generate, raster: built.raster, payload: built.payload });
  }, [dungeonMeta, dungeonRooms, dungeonSeed, dungeonTheme]);

  const cancelDungeonPreview = useCallback(() => {
    setDungeonPreview(null);
    setDungeonError(null);
  }, []);

  const commitDungeonPreview = useCallback(() => {
    if (!dungeonPreview?.payload || !dungeonPreview.generate.valid) return;
    if (
      !window.confirm(
        'Dungeon als editierbare Räume/Wände/Türen übernehmen? Vorherige Generator-Geometrie wird ersetzt; handgezeichnete Features bleiben.',
      )
    ) {
      return;
    }
    const meta = buildDungeonGeneratorMeta(dungeonPreview.generate, true);
    onDungeonMetaChange?.(meta);
    pushHistory(docRef.current);
    const next = commitDungeonFeaturesToDoc(workingDoc, dungeonPreview.payload, true);
    onDocChange(next);
    setDungeonPreview(null);
    setDungeonError(null);
    if (surfaceMode === '2d') {
      goToRect({
        x: CITY_RECT.x + 4,
        y: CITY_RECT.y + CITY_RECT.height,
        width: 48,
        height: 36,
      });
    }
  }, [
    dungeonPreview,
    goToRect,
    onDocChange,
    onDungeonMetaChange,
    pushHistory,
    surfaceMode,
    workingDoc,
  ]);

  const dungeonForgePanel = canEdit ? (
    <UnifiedAtlasDungeonForgePanel
      dungeonSeed={dungeonSeed}
      onDungeonSeedChange={setDungeonSeed}
      dungeonTheme={dungeonTheme}
      onDungeonThemeChange={setDungeonTheme}
      dungeonRooms={dungeonRooms}
      onDungeonRoomsChange={setDungeonRooms}
      dungeonMeta={dungeonMeta}
      dungeonError={dungeonError}
      previewStats={
        dungeonPreview?.payload
          ? {
              roomCount: dungeonPreview.generate.stats.roomCount,
              doorwayCount: dungeonPreview.raster.doorwayCount,
              genMs: dungeonPreview.generate.stats.genMs,
            }
          : null
      }
      onGenerate={runDungeonGenerate}
      onCommit={commitDungeonPreview}
      onCancel={cancelDungeonPreview}
    />
  ) : null;

  const maxFloorLevel = useMemo(
    () => (docFloors.length > 0 ? Math.max(...docFloors.map((f) => f.level)) : 0),
    [docFloors],
  );
  const canAddNextFloor = maxFloorLevel < MAX_BUILDING_FLOOR_LEVEL;

  const handleSelectFloorLevel = useCallback((nextLevel: number | null) => {
    setActiveFloorLevel(nextLevel);
    if (nextLevel === null) return;
    const filtered = filterDocForActiveFloor(docRef.current, nextLevel, 'active-only');
    const visibleIds = new Set<string>([
      ...filtered.rooms.map((r) => r.id),
      ...filtered.walls.map((w) => w.id),
      ...(filtered.doors ?? []).map((d) => d.id),
      ...filtered.strokes.map((s) => s.id),
      ...filtered.objects.map((o) => o.id),
      ...(filtered.tokens ?? []).map((t) => t.id),
    ]);
    setSelectedIds((prev) => prev.filter((id) => visibleIds.has(id)));
  }, []);

  const handleAddNextFloor = useCallback(() => {
    if (!canEdit || !canAddNextFloor) return;
    const current = workingDoc;
    const nextLevel = Math.min(MAX_BUILDING_FLOOR_LEVEL, maxFloorLevel + 1);
    const next =
      nextLevel === 1 &&
      mapScale === 'interior' &&
      !current.rooms.some((r) => (r.floorLevel ?? 0) === 1) &&
      isHerbergeInteriorContext(current, mapTitle)
        ? buildHerbergeMultiFloorTemplate(current)
        : addFloorToDoc(current, {
            level: nextLevel,
            clonePerimeterFromLevel: Math.max(0, maxFloorLevel),
            addStairFromLevel: Math.max(0, maxFloorLevel),
          });
    commit(next, true);
    handleSelectFloorLevel(nextLevel);
  }, [
    canAddNextFloor,
    canEdit,
    commit,
    handleSelectFloorLevel,
    mapScale,
    mapTitle,
    maxFloorLevel,
    workingDoc,
  ]);

  const floorSwitcherPanel =
    mapScale === 'interior' || docFloors.length > 1 ? (
      <UnifiedAtlasFloorSwitcherPanel
        docFloors={docFloors}
        activeFloorLevel={activeFloorLevel}
        canEdit={canEdit}
        canAddNextFloor={canAddNextFloor}
        onSelectFloorLevel={handleSelectFloorLevel}
        onAddNextFloor={handleAddNextFloor}
      />
    ) : null;

  const runSettlementPreview = useCallback(() => {
    setSettlementError(null);
    setSettlementSummaryDe(null);
    const built = buildSettlementPreviewResult({
      seedRaw: settlementSeed,
      profile: settlementProfile,
      biome: effectiveSettlementBiome,
      population: settlementMeta?.population,
      heightfield: workingDoc.heightfield,
    });
    if (built.ok === false) {
      setSettlementPreview(null);
      setSettlementError(built.errorDe);
      return;
    }
    settlementPreviewHeightfieldRef.current = fingerprintSettlementHeightfield(workingDoc.heightfield);
    setSettlementPreview(built.result);
    setSettlementPreviewBiome(effectiveSettlementBiome);
  }, [
    effectiveSettlementBiome,
    settlementMeta?.population,
    settlementProfile,
    settlementSeed,
    workingDoc.heightfield,
  ]);

  const cancelSettlementPreview = useCallback(() => {
    setSettlementPreview(null);
    setSettlementError(null);
  }, []);

  const commitSettlementPreview = useCallback(() => {
    if (!settlementPreview) return;
    const { nextDoc, nextMeta, summaryDe } = commitSettlementPreviewOutcome({
      workingDoc,
      settlementPreview,
      settlementPreviewBiome,
      settlementMeta,
      settlementBaseline,
      settlementKnownGeneratedIds,
      settlementBaselineSignatures,
    });
    pushHistory(docRef.current);
    settlementMetaRef.current = nextMeta;
    onSettlementMetaChange?.(nextMeta);
    onDocChange(nextDoc);
    setSettlementPreview(null);
    setSettlementError(null);
    setSettlementSummaryDe(summaryDe);
  }, [
    onDocChange,
    onSettlementMetaChange,
    pushHistory,
    settlementBaseline,
    settlementBaselineSignatures,
    settlementKnownGeneratedIds,
    settlementMeta,
    settlementPreview,
    settlementPreviewBiome,
    workingDoc,
  ]);

  const settlementForgePanel =
    canEdit && mapScale === 'settlement' ? (
      <UnifiedAtlasSettlementForgePanel
        settlementProfile={settlementProfile}
        onProfileChange={(next) => {
          setSettlementProfile(next);
          if (next === 'vlonvhel') setSettlementBiome('temperate');
          setSettlementPreview(null);
          setSettlementError(null);
        }}
        effectiveSettlementBiome={effectiveSettlementBiome}
        onBiomeChange={(next) => {
          setSettlementBiome(next);
          setSettlementPreview(null);
          setSettlementError(null);
        }}
        settlementSeed={settlementSeed}
        onSeedChange={(value) => {
          setSettlementSeed(value);
          setSettlementPreview(null);
          setSettlementError(null);
        }}
        settlementMeta={settlementMeta}
        settlementError={settlementError}
        settlementSummaryDe={settlementSummaryDe}
        settlementPreview={settlementPreview}
        onGenerate={runSettlementPreview}
        onCommit={commitSettlementPreview}
        onCancel={cancelSettlementPreview}
      />
    ) : null;

  /** #1315 active-floor projection for legacy 2.5D WebGL seedState so stories never overlap. */
  const legacy3dFloorDoc = useMemo(
    () =>
      activeFloorLevel !== null
        ? filterDocForActiveFloor(lodAwareDisplayDoc, activeFloorLevel, 'active-only')
        : lodAwareDisplayDoc,
    [activeFloorLevel, lodAwareDisplayDoc],
  );

  /** Always re-project from display doc so 2D deletes + forge preview survive 3D remount. */
  const controlledSeed = useMemo(
    () =>
      syncCanvasDocIntoWebglRuntime(
        webglRuntime ?? legacySeedRef.current ?? emptyWebglRuntime(),
        legacy3dFloorDoc,
      ),
    [webglRuntime, legacy3dFloorDoc],
  );

  /** Remount 3D when preview appears/clears (or legacy host changes floor) so seedState is applied. */
  const forge3dMapKey = useMemo(() => {
    const legacyFloorSuffix =
      (graphicsPresetId === 'lite' || threeMountFailed) && activeFloorLevel !== null
        ? `:floor:${activeFloorLevel}`
        : '';
    if (settlementPreview) {
      return `${mapKey}${legacyFloorSuffix}:settle-preview:${settlementPreview.fingerprint}:${settlementPreviewBiome}:${settlementPreview.rooms.length}:${settlementPreview.objects.length}`;
    }
    if (!dungeonPreview?.payload) return `${mapKey}${legacyFloorSuffix}`;
    const gen = dungeonPreview.generate;
    return `${mapKey}${legacyFloorSuffix}:forge-preview:${gen.seed}:${dungeonPreview.payload.rooms.length}:${dungeonPreview.raster.doorwayCount}`;
  }, [mapKey, graphicsPresetId, threeMountFailed, activeFloorLevel, dungeonPreview, settlementPreview, settlementPreviewBiome]);

  const handleWebglPersist = useCallback(
    (state: WebglRuntimeState) => {
      if (dungeonPreviewRef.current?.payload || settlementPreviewRef.current) return;
      const parsed = parseWebglRuntimeState(state);
      if (!parsed) return;
      webglRuntimeRef.current = parsed;
      onWebglRuntimeChange?.(parsed);
      const synced = mergeWebglRuntimeIntoCanvasDoc(docRef.current, parsed, activeFloorLevelRef.current);
      pushHistory(docRef.current);
      docRef.current = synced;
      onDocChangeProp(synced);
    },
    [onDocChangeProp, onWebglRuntimeChange, pushHistory],
  );

  // Product maps: controlled 3D workstation (Three.js PBR on high/balanced, Lite fallback on lite) + Split 2D+3D / Draufsicht.
  if (!isDemo && surfaceMode === '3d') {
    const isLiteFallback = graphicsPresetId === 'lite';
    const surfaceControls = (
      <UnifiedAtlas3dSurfaceControls
        canEdit={canEdit}
        isLiteFallback={isLiteFallback}
        splitView={splitView}
        topDownSurface={topDownSurface}
        graphicsPresetId={graphicsPresetId}
        onSelect3d={() => { setSplitView(false); setTopDownSurface(false); }}
        onToggleSplit={() => { setTopDownSurface(false); setSplitView((v) => !v); }}
        onSelectTopDown={() => {
          if (isLiteFallback) { setSplitView(false); setTopDownSurface(false); setSurfaceMode('2d'); return; }
          setSplitView(false);
          setTopDownSurface(true);
        }}
        onGraphicsPresetChange={setGraphicsPresetId}
        surfaceActions={surfaceActions}
      />
    );

    return (
      <div
        className="relative flex h-full min-h-0 w-full min-w-0 flex-col pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        data-unified-atlas-editor
        data-atlas-demo="false"
        data-atlas-world-starter={isWorldStarter ? 'true' : undefined}
        data-atlas-proto-exact="true"
        data-atlas-surface-mode="3d"
        data-atlas-split-view={splitView ? 'true' : undefined}
        data-atlas-surface-class="workstation"
      >
        {isLiteFallback ? (
          <div className="pointer-events-none absolute left-1/2 top-3 z-[3] flex -translate-x-1/2 items-center gap-2">
            <div className="pointer-events-auto rounded-lg border border-border bg-card/95 p-1 shadow">
              {surfaceControls}
            </div>
          </div>
        ) : null}
        {dungeonPreview?.payload || settlementPreview ? (
          <p className="pointer-events-none absolute left-1/2 top-16 z-[3] -translate-x-1/2 rounded-md border border-primary/50 bg-card/95 px-3 py-1 text-xs font-semibold text-primary shadow" data-atlas-dungeon-preview-badge role="status">
            {settlementPreview ? `Siedlungs-Vorschau · ${settlementPreview.meta.buildingCount} Gebäude (nicht gespeichert)` : 'Dungeon-Vorschau (nicht gespeichert)'}
          </p>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {splitView ? (
            <div className="flex min-h-0 min-w-0 flex-1 border-b border-border lg:border-b-0">
              <AtlasSplit2dCanvas
                doc={filterDocForActiveFloor(lodAwareDisplayDoc, activeFloorLevel, 'active-only')}
                mapScale={mapScale}
                mapBounds={mapBounds}
                mapPins={mapPins ?? []}
                activePlaceId={activePlaceId}
                activeFloorLevel={activeFloorLevel}
                isPlayerView={playerView}
                onSelectPin={(pin) => {
                  const navNode = webglNavTree?.nodes.find((n) => n.id === pin.id) ?? null;
                  onWebglNavSelect?.({ placeId: pin.id, mapId: navNode?.primaryMapId ?? null, worldRoot: false });
                }}
              />
            </div>
          ) : null}
          <div className="flex min-h-0 min-w-0 flex-1">
            <AtlasNative3dEditor
              mapKey={forge3dMapKey}
              controlled
              seedState={controlledSeed}
              onPersist={effective3dCanEdit ? handleWebglPersist : undefined}
              doc={lodAwareDisplayDoc}
              activeFloorLevel={activeFloorLevel}
              floors={docFloors}
              onChangeActiveFloorLevel={handleSelectFloorLevel}
              onAddFloor={effective3dCanEdit ? handleAddNextFloor : undefined}
              canUndo={effective3dCanEdit && canAtlasUndo(editHistory)}
              canRedo={effective3dCanEdit && canAtlasRedo(editHistory)}
              onUndo={effective3dCanEdit ? undo : undefined}
              onRedo={effective3dCanEdit ? redo : undefined}
              onCommitDoc={effective3dCanEdit ? commit : undefined}
              onCommitAtmosphere={effective3dCanEdit ? commitAtmosphere : undefined}
              onBeginEditBatch={effective3dCanEdit ? startEditBatch : undefined}
              onCommitEditBatch={effective3dCanEdit ? endEditBatch : undefined}
              onCancelEditBatch={effective3dCanEdit ? abortEditBatch : undefined}
              sharedWorldCamera={sharedWorldCamera}
              onSharedWorldCameraChange={setSharedWorldCamera}
              worldSceneGraph={worldSceneGraph}
              spatialContainment={spatialContainment}
              isChildDocumentEditMode={isChildDocumentEditMode}
              onRequestEditMap={onRequestEditMap}
              onReturnToWorld={onReturnToWorld}
              restoreWorldFocus={restoreWorldFocus}
              onRestoreWorldFocusConsumed={onRestoreWorldFocusConsumed}
              onHierarchyBack={onHierarchyBack}
              forcedTopDown={topDownSurface}
              topBarExtra={isLiteFallback ? null : surfaceControls}
              externalNav={webglNavTree}
              activePlaceId={activePlaceId}
              activeNodeKind={activeNodeKind ?? null}
              canEdit={canEdit}
              playerView={playerView}
              worldId={worldId}
              sagaPublicId={sagaPublicId}
              previewLocked={forgePreviewActive}
              mapSketchStatus={mapSketchStatus ?? null}
              mapScale={mapScale}
              mapPins={mapPins}
              terraConaEnabled={terraConaEnabled || (typeof basemapUrl === 'string' && basemapUrl.includes('terra-cona'))}
              terraConaSettlementCapital={terraConaSettlementCapital}
              persistedTerraConaBuildingKeys={persistedTerraConaBuildingKeys}
              persistedTerraConaSeedOffsets={persistedTerraConaSeedOffsets}
              onEnterTerraConaBuilding={onEnterTerraConaBuilding}
              onBackToTerraConaCity={onBackToTerraConaCity}
              onReforgePersistedTerraConaBuilding={onReforgePersistedTerraConaBuilding}
              terraConaInteriorTitle={terraConaInteriorTitle}
              terraConaInteriorPersisted={terraConaInteriorPersisted}
              restoreTerraConaBuildingId={restoreTerraConaBuildingId}
              onRestoreTerraConaBuildingConsumed={onRestoreTerraConaBuildingConsumed}
              metersPerUnit={metersPerUnit}
              graphicsPresetId={graphicsPresetId}
              dungeonThemeKey={dungeonPreview ? dungeonPreview.generate.params.themeKey : (dungeonMeta?.themeKey ?? dungeonTheme)}
              dungeonLookDoc={forgeDisplayDoc}
              navRestoreView={navRestoreView}
              onNavViewChange={onNavViewChange}
              onNavSelect={onWebglNavSelect}
              onNavRename={canEdit ? onWebglNavRename : undefined}
              onNavAdd={canEdit ? onWebglNavAdd : undefined}
              onNavDuplicate={canEdit ? onWebglNavDuplicate : undefined}
              onNavArchive={canEdit ? onWebglNavArchive : undefined}
              onNavReparent={canEdit ? onWebglNavReparent : undefined}
              onWebglMountError={(msg) => { if (msg) setThreeMountFailed(true); onWebglMountError?.(msg); }}
              referenceImageUrl={referenceImageUrl}
              referenceImageSlot={referenceImageSlot}
              toolsSlot={canEdit ? (
                <div className="mt-3 space-y-3 border-t border-border pt-3" data-atlas-dungeon-forge-3d>
                  {settlementForgePanel ? (
                    <details className="group" open={settlementSectionOpen || Boolean(settlementPreview)} onToggle={(e) => setSettlementSectionOpen(e.currentTarget.open)}>
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md px-2 text-xs font-semibold text-foreground hover:bg-muted">
                        <span>Siedlungs-Generator</span>
                        <CaretDown className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="pt-2">{settlementForgePanel}</div>
                    </details>
                  ) : null}
                  <details className="group" open={mapScale === 'interior' || Boolean(dungeonPreview)}>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md px-2 text-xs font-semibold text-foreground hover:bg-muted">
                      <span>Dungeon-Generator</span>
                      <CaretDown className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="pt-2">{dungeonForgePanel}</div>
                  </details>
                </div>
              ) : null}
            />
          </div>
        </div>
      </div>
    );
  }

  const renderLayersChrome = () => (
    <UnifiedAtlasLayersChrome2d
      isDemo={isDemo}
      mapScale={mapScale}
      mapWorldRect={mapWorldRect}
      mapPins={mapPins}
      activePlaceId={activePlaceId}
      workingDoc={workingDoc}
      canEdit={canEdit}
      onGoToRect={goToRect}
      onFocusMapPin={focusMapPin}
      onSetLayer={setLayer}
      onSetLayerLocked={setLayerLocked}
      isLayerLocked={layerLocked}
    />
  );

  return (
    <div
      className="@container/atlas flex h-full min-h-0 w-full min-w-0 flex-col gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      data-unified-atlas-editor
      data-atlas-demo={isDemo ? 'true' : 'false'}
      data-atlas-world-starter={isWorldStarter ? 'true' : undefined}
      data-atlas-surface-mode={!isDemo ? '2d' : undefined}
      data-atlas-surface-class="workstation"
    >
      <p className="sr-only" role="status" aria-live="polite" data-atlas-history-live>
        {historyLive}
      </p>
      <div
        className="flex flex-wrap items-center gap-2 @[48rem]:hidden"
        data-atlas-interaction-hint
      >
        <p className="min-w-0 flex-1 text-[11px] text-muted-foreground">
          {atlasInteractionModeLabelDe('touch')} · Werkzeuge oben rechts.
        </p>
        <Sheet open={layersSheetOpen} onOpenChange={setLayersSheetOpen}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-layers-sheet-trigger
            >
              Ebenen
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-[min(100%,20rem)] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader>
              <SheetTitle>Ebenen & Orte</SheetTitle>
            </SheetHeader>
            <div className="mt-4" data-atlas-layers-sheet data-unified-chrome>
              {renderLayersChrome()}
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {!isDemo ? (
        <div className="flex flex-wrap items-center gap-2" data-atlas-surface-bar>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            data-atlas-surface-toggle
            aria-label="Zur 3D-Ansicht wechseln"
            onClick={() => setSurfaceMode('3d')}
          >
            3D-Ansicht
          </Button>
          <p className="text-xs text-muted-foreground">
            Draufsicht — dieselben Objekt-IDs wie in 3D (gespeicherter Edit-Store).
          </p>
          {surfaceActions ? (
            <div className="ml-auto flex flex-wrap items-center gap-2" data-atlas-surface-actions>
              {surfaceActions}
            </div>
          ) : null}
        </div>
      ) : null}
      {isDemo && workingDoc.strokes.length === 0 ? (
        <div
          className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground"
          data-unified-atlas-demo-badge
          role="status"
        >
          Beispielwelt / Demo — Eldoria → Dornhain → Kupferlaterne (nicht kanonisch). Zeichnungen
          speichern überschreibt den Demo-Hinweis.
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-2 @[48rem]:grid-cols-[12rem_minmax(0,1fr)_14rem]">
        <aside
          className="hidden min-h-0 space-y-3 overflow-auto rounded-lg border border-border p-2 @[48rem]:block"
          data-unified-chrome
        >
          {renderLayersChrome()}
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-sm">
            <div className="min-w-0 truncate text-muted-foreground">
              {isDemo ? 'Eldoria' : 'Welt'} ›{' '}
              <strong className="text-foreground">{crumb}</strong>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[10px] font-bold tracking-wide text-primary"
                data-atlas-level={level}
              >
                {level}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground" data-atlas-zoom-pct>
                {zoomPct}
              </span>
            </div>
          </div>
          <div
            ref={stageRef}
            className={`relative min-h-[min(70vh,40rem)] flex-1 overflow-hidden rounded-lg border border-border bg-[#10212a] ${gesture.mode === 'pan' || gesture.mode === 'navigate' ? '' : 'touch-none'
              } ${locateSession || pinArmed || marqueeArmed ? 'cursor-crosshair' : ''}`}
            style={{ touchAction: gesture.touchActionCss }}
            data-unified-atlas-viewport
            data-atlas-gesture-mode={gesture.mode}
            data-tool={
              locateSession ? 'locate' : pinArmed ? 'pin' : marqueeArmed ? 'marquee' : tool
            }
            data-atlas-locate-mode={locateSession ? 'true' : undefined}
            data-view-mode="2d"
            data-pin-armed={pinArmed ? 'true' : undefined}
            data-marquee-armed={marqueeArmed ? 'true' : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={(e) => {
              // Interrupted gestures restore batchBase instead of committing a partial edit.
              abortEditBatch();
              dragRef.current = null;
              setMarqueeLive(null);
              try {
                stageRef.current?.releasePointerCapture(e.pointerId);
              } catch {
                /* ignore */
              }
              refresh();
            }}
            onWheel={onWheel}
            onDoubleClick={(e) => {
              const p = worldFromEvent(e);
              handleUnifiedAtlasDoubleClick({
                px: p.px,
                py: p.py,
                x: p.x,
                y: p.y,
                isDemo,
                tool,
                camPixelsPerUnit: camRef.current.pixelsPerUnit,
                placeNav,
                mapWorldRect,
                zoomInAt: (px, py, nextPpu) => {
                  camRef.current = atlasZoomAt(camRef.current, viewport, { x: px, y: py }, nextPpu, minPixelsPerUnit(), 320);
                  refresh();
                },
                goToRect,
                demoFallbackRect: (x, y) =>
                  pointInRect({ x, y }, INN_RECT)
                    ? ELDORIA_NODES[5].area
                    : pointInRect({ x, y }, CITY_RECT)
                      ? INN_RECT
                      : pointInRect({ x, y }, REGION_RECT)
                        ? CITY_RECT
                        : pointInRect({ x, y }, NORTH_RECT)
                          ? REGION_RECT
                          : NORTH_RECT,
              });
            }}
          >
            <canvas ref={canvasRef} className="block h-full w-full" aria-label="Interaktive Weltkarte" />
            {canvasLeftRail}
            {!isDemo
              ? pinScreen.map((pin) => (
                <button
                  key={pin.id}
                  type="button"
                  className={`absolute z-[5] min-h-11 -translate-x-1/2 -translate-y-full rounded-md border px-2.5 text-sm font-semibold shadow ${pin.selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card/90 text-foreground hover:border-accent'
                    }`}
                  style={{ left: pin.left, top: pin.top }}
                  data-atlas-map-pin={pin.id}
                  data-unified-chrome
                  aria-label={`${pin.label} öffnen`}
                  aria-pressed={pin.selected}
                  onClick={() => focusMapPin(pin.id)}
                >
                  {pin.label}
                </button>
              ))
              : null}
            {(level === 'INNENRAUM' || level === 'GEBÄUDE') && workingDoc.rooms.length === 0 ? (
              <div
                className="pointer-events-none absolute inset-x-4 top-16 z-[3] rounded-lg border border-border bg-card/95 p-3 text-sm shadow"
                data-atlas-missing-detail
                role="status"
              >
                Für diesen Ort ist noch keine Detailkarte festgelegt. Zoomen endet hier absichtlich ohne
                erfundene Innenraum-Kunst (Imagination-First). Als GM kannst du Räume, Wände oder den
                Dungeon-Generator nutzen.
              </div>
            ) : null}
            <UnifiedAtlasToolRail2d
              toolsExpanded={toolsExpanded}
              onToggleExpanded={() => setToolsExpanded((v) => !v)}
              tools={tools}
              activeTool={tool}
              canEdit={canEdit}
              onSelectTool={setTool}
            />
            <div className="pointer-events-none absolute bottom-3 left-3 z-[2] rounded border border-border bg-card/90 px-2 py-1 text-[10px] text-muted-foreground">
              Mausrad: zoomen · Ziehen: verschieben
            </div>
            <UnifiedAtlasZoomRail2d
              zoomPct={zoomPct}
              onZoomOut={() => {
                camRef.current = atlasZoomAt(camRef.current, viewport, { x: viewport.width / 2, y: viewport.height / 2 }, camRef.current.pixelsPerUnit / 1.5, minPixelsPerUnit(), 320);
                refresh();
              }}
              onZoomIn={() => {
                camRef.current = atlasZoomAt(camRef.current, viewport, { x: viewport.width / 2, y: viewport.height / 2 }, camRef.current.pixelsPerUnit * 1.5, minPixelsPerUnit(), 320);
                refresh();
              }}
              onFitWorld={() => goToRect(mapWorldRect)}
            />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-[10px] text-muted-foreground">
            <span>{coords}</span>
            <span>
              Eine Kamera · <strong className="text-foreground">Welt → Land → Stadt → Innenraum</strong>
            </span>
          </div>
        </section>

        <UnifiedAtlasInspector2d
          tool={tool}
          onToolChange={(next) => setTool(next as UnifiedCanvasTool)}
          canEdit={canEdit}
          selectedId={selectedId}
          selectedIds={selectedIds}
          onClearSelectedId={() => setSelectedId(null)}
          locateSession={locateSession}
          onCancelLocate={
            onLocateCancel
              ? () => {
                  setMarqueeLive(null);
                  dragRef.current = null;
                  onLocateCancel();
                }
              : undefined
          }
          areaHint={areaHint}
          showDefinePlace={Boolean(canEdit && onCreatePlace)}
          placeBusy={placeBusy}
          placeError={placeError}
          placePin={placePin}
          pinArmed={pinArmed}
          marqueeArmed={marqueeArmed}
          onArmPin={() => {
            setPinArmed(true);
            setMarqueeArmed(false);
            setPlaceError(null);
          }}
          onArmMarquee={() => {
            setMarqueeArmed(true);
            setPinArmed(false);
            setPlaceError(null);
          }}
          onClearPin={() => {
            setPlacePin(null);
            setMarqueeLive(null);
            setPinArmed(false);
            setMarqueeArmed(false);
          }}
          onDefinePlace={handleDefinePlace}
          canUndo={canAtlasUndo(editHistory)}
          canRedo={canAtlasRedo(editHistory)}
          onUndo={undo}
          onRedo={redo}
          workingDoc={workingDoc}
          canEditFeatureKind={canEditFeatureKind}
          commit={commit}
          floorSwitcherPanel={floorSwitcherPanel}
          settlementForgePanel={settlementForgePanel}
          dungeonForgePanel={dungeonForgePanel}
          material={material}
          onMaterialChange={setMaterial}
          brushSize={brushSize}
          onBrushSizeChange={setBrushSize}
          stamp={stamp}
          onStampChange={setStamp}
          objectSize={objectSize}
          onObjectSizeChange={setObjectSize}
        />
      </div>
    </div>
  );
}
