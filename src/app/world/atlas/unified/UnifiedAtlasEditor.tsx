/**
 * UnifiedAtlasEditor — multi-scale Canvas atlas (HTML prototype parity).
 * Location: src/app/world/atlas/unified/UnifiedAtlasEditor.tsx
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { commit2dSplineRoad, use2dRoadSplineState } from './unifiedAtlasRoadSplineOps';
import {
  Cursor,
  Door,
  Eraser,
  Hand,
  Mountains,
  PaintBrush,
  Path,
  Polygon,
  Square,
  Stamp,
  Wall,
  type IconProps,
} from '@phosphor-icons/react';
import {
  applyMapEdit,
  atlasMapPinFocusSpan,
  atlasProductBrushWidth,
  atlasProductStampSize,
  atlasSpanFromScale,
  atlasToolsForKind,
  canEditFeatureKind,
  clampAtlasBrushUi,
  createAtlasWorldCameraState,
  emptyWebglRuntime,
  filterDocForActiveFloor,
  isAtlasToolAllowed,
  isLayerLocked,
  parseWebglRuntimeState,
  readLegacyWebglLocalStorage,
  resolveAtlasGestureDisambiguation,
  setLayerLock,
  syncCanvasDocIntoWebglRuntime,
  toggleSelection,
  type AtlasWorldCameraState,
  type UnifiedCanvasDoc,
  type UnifiedCanvasLayerId,
  type UnifiedCanvasMaterial,
  type UnifiedCanvasStampType,
  type UnifiedCanvasTool,
  type WebglRuntimeState,
} from '../../../../domains/world/atlas';
import {
  atlasScreenToWorld,
  atlasZoomAt,
  type AtlasCamera,
} from '../../../../domains/world/map';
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
import type { AtlasDefinePlaceRequest } from './AtlasDefinePlacePanel';
import { AtlasNative3dEditor } from './AtlasNative3dEditor';
import { AtlasSplit2dCanvas } from './AtlasSplit2dCanvas';
import { useAtlasGraphicsPreset } from './useAtlasGraphicsPreset';
import {
  PAINT_HEIGHT,
  PRODUCT_WORLD_RECT,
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
import { buildUnifiedAtlasForgePanels } from './UnifiedAtlasForgePanelGroup';
import { UnifiedAtlasInspector2d } from './UnifiedAtlasInspector2d';
import { UnifiedAtlasLayersChrome2d } from './UnifiedAtlasLayersChrome2d';
import { UnifiedAtlas3dSurfaceControls } from './UnifiedAtlas3dSurfaceControls';
import { AtlasCityBlueprintStage } from '../city-blueprint';
import { resolveTerraConaCityUnderCamera } from '../../../../domains/world/terra-cona';
import { mergeWebglRuntimeIntoCanvasDoc } from './unifiedAtlasWebglPersist';
import {
  UnifiedAtlasToolRail2d,
  UnifiedAtlasZoomRail2d,
} from './UnifiedAtlasToolAndZoomRails2d';
import { dispatchUnifiedAtlasKeydown } from './unifiedAtlasKeyboard';
import { useUnifiedAtlasEditHistory } from './useUnifiedAtlasEditHistory';
import { useUnifiedAtlasBasemapAssets } from './useUnifiedAtlasBasemapAssets';
import { useUnifiedAtlasForges } from './useUnifiedAtlasForges';
import { useUnifiedAtlas2dCamera } from './useUnifiedAtlas2dCamera';
import {
  UnifiedAtlas2dHeaderChrome,
  UnifiedAtlas2dPinButtons,
} from './UnifiedAtlas2dHeaderChrome';

export type { UnifiedAtlasCreatePlaceInput, UnifiedAtlasEditorProps };

const TOOL_ICONS: Record<UnifiedCanvasTool, ComponentType<IconProps>> = {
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
  useEffect(() => () => { if (animRef.current != null) cancelAnimationFrame(animRef.current); }, []);
  const docRef = useRef(doc);
  docRef.current = doc;
  const dungeonMetaRef = useRef(dungeonMeta);
  dungeonMetaRef.current = dungeonMeta;
  const settlementMetaRef = useRef(settlementMeta);
  settlementMetaRef.current = settlementMeta;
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
  const [cityBlueprintMode, setCityBlueprintMode] = useState(false);
  const [city3dMode, setCity3dMode] = useState(false); const [cityBlueprintSlug, setCityBlueprintSlug] = useState('16-dornell');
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
  const gesture = useMemo(
    () => resolveAtlasGestureDisambiguation({ tool, pointerType: 'touch', band: 'phone' }),
    [tool],
  );
  const [material, setMaterial] = useState<UnifiedCanvasMaterial>('gras');
  const [areaDraft, setAreaDraft] = useState<readonly (readonly [number, number])[]>([]);
  const areaDraftRef = useRef(areaDraft); areaDraftRef.current = areaDraft;
  const [areaHint, setAreaHint] = useState<string | null>(null);
  const roadPreviewRef = useRef<ReturnType<typeof use2dRoadSplineState>['preview']>(null);
  const roadPreviewWidthRef = useRef(8);
  const [stamp, setStamp] = useState<UnifiedCanvasStampType>('baum');
  const [brushSize, setBrushSize] = useState(() => clampAtlasBrushUi(45));
  const [objectSize, setObjectSize] = useState(1);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = (id: string | null) => setSelectedIds(id ? [id] : []);
  const selectFeature = (id: string, additive: boolean) =>
    setSelectedIds((prev) => toggleSelection(prev, id, additive));
  const { presetId: graphicsPresetId, setPresetId: setGraphicsPresetId } = useAtlasGraphicsPreset();
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const [pinArmed, setPinArmed] = useState(false);
  const [marqueeArmed, setMarqueeArmed] = useState(false);
  const [placePin, setPlacePin] = useState<{ x: number; y: number } | null>(null);
  const [marqueeLive, setMarqueeLive] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [coords, setCoords] = useState('X 0 · Y 0');
  const [zoomPct, setZoomPct] = useState('100%');
  const [level, setLevel] = useState('WELT');
  const [crumb, setCrumb] = useState('Welt');
  const [pinScreen, setPinScreen] = useState<
    readonly { id: string; label: string; left: number; top: number; selected: boolean }[]
  >([]);
  const [viewport, setViewport] = useState({ width: 800, height: 500 });
  const [sharedWorldCamera, setSharedWorldCamera] = useState<AtlasWorldCameraState>(() =>
    createAtlasWorldCameraState(),
  );
  const [layersSheetOpen, setLayersSheetOpen] = useState(false);
  const [, bump] = useState(0);
  const refresh = useCallback(() => bump((n) => n + 1), []);
  pinArmedRef.current = pinArmed;
  marqueeArmedRef.current = marqueeArmed;

  const workingDoc = useMemo(() => {
    if (doc.objects.length > 0 || doc.strokes.length > 0 || !doc.demoSeed) return doc;
    return { ...doc, objects: demoSeedObjects() };
  }, [doc]);

  const history = useUnifiedAtlasEditHistory({
    docRef,
    dungeonMetaRef,
    settlementMetaRef,
    onDocChange,
    onDungeonMetaChange,
    onSettlementMetaChange,
  });

  const assets = useUnifiedAtlasBasemapAssets({
    basemapUrl,
    basemapTileLayer,
    referenceImageUrl,
    referenceImageLayer: workingDoc.referenceImage,
    surfaceMode,
    playerView,
    refresh,
  });

  const { minPixelsPerUnit, goToRect, onWheel } = useUnifiedAtlas2dCamera({
    stageRef,
    camRef,
    fitRef,
    animRef,
    docRef,
    workingDoc,
    basemapUrl,
    mapKey,
    surfaceMode,
    viewport,
    setViewport,
    navRestoreView,
    navPendingFocus,
    onNavPendingFocusConsumed,
    onNavViewChange,
    onHierarchyBack,
    refresh,
  });

  const forges = useUnifiedAtlasForges({
    mapKey,
    mapScale,
    mapTitle,
    canEdit,
    workingDoc,
    docRef,
    dungeonMeta,
    settlementMeta,
    settlementMetaRef,
    hierarchyLodBand,
    surfaceMode,
    onDocChange,
    onDungeonMetaChange,
    onSettlementMetaChange,
    pushHistory: history.pushHistory,
    commit: history.commit,
    goToRect,
    setSelectedIds,
    resetSettlementMetaHistory: history.resetSettlementMetaHistory,
  });

  const effective3dCanEdit = canEdit && !forges.forgePreviewActive;
  const mapWorldRect = workingDoc.demoSeed !== false ? WORLD_RECT : PRODUCT_WORLD_RECT;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    void assets.basemapTileEpoch;
    void assets.refImgEpoch;
    drawUnifiedAtlasCanvas2d({
      canvas,
      viewport,
      cam: camRef.current,
      fitScale: fitRef.current,
      lodAwareDisplayDoc: forges.lodAwareDisplayDoc,
      workingDoc,
      activeFloorLevel: forges.activeFloorLevel,
      mapScale,
      mapBounds,
      playerView,
      selectedId, areaDraft, roadPreviewRef, roadPreviewWidthRef, marqueeLive, placePin,
      dungeonPreviewActive: forges.dungeonPreview != null,
      basemapReady: assets.basemapReady,
      basemapImage: assets.basemapImageRef.current,
      basemapTileSpec: assets.basemapTileSpec,
      basemapTileCacheRef: assets.basemapTileCacheRef,
      basemapTileFailedAtRef: assets.basemapTileFailedAtRef,
      basemapTileInflightRef: assets.basemapTileInflightRef,
      scheduleBasemapTileRetry: assets.scheduleBasemapTileRetry,
      setBasemapTileEpoch: assets.setBasemapTileEpoch,
      refImgEl: assets.refImgElRef.current,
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
  const worldFromEvent = (e: { clientX: number; clientY: number }) => worldFromClient(e.clientX, e.clientY);
  const currentSpan = () => atlasSpanFromScale(camRef.current.pixelsPerUnit, viewport.height);
  const brushWidth = () => {
    if (workingDoc.demoSeed === false) return atlasProductBrushWidth(currentSpan(), brushSize);
    const st = stageAt(camRef.current, camRef.current.pixelsPerUnit);
    return PAINT_HEIGHT[st] * (brushSize / 45);
  };
  const stampSizeNow = () => {
    if (workingDoc.demoSeed === false) return atlasProductStampSize(currentSpan(), objectSize);
    const st = stageAt(camRef.current, camRef.current.pixelsPerUnit);
    const base = { world: 25, north: 11, region: 7, city: 3, inn: 0.95 }[st] ?? 5;
    return base * objectSize;
  };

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

  const road2d = use2dRoadSplineState(tool, workingDoc, brushWidth(), (id, cps) => {
    if (!canEditFeatureKind(workingDoc, 'stroke')) return;
    history.commit(commit2dSplineRoad(workingDoc, id, cps, brushWidth(), forges.activeFloorLevel), true);
  });
  roadPreviewRef.current = road2d.preview;
  roadPreviewWidthRef.current = brushWidth();

  const pointerCtx: UnifiedAtlasPointerCtx = {
    stageRef, animRef, dragRef, camRef, pinArmedRef, marqueeArmedRef, areaDraftRef,
    workingDoc, activeFloorWorkingDoc: forges.activeFloorWorkingDoc,
    activeFloorLevel: forges.activeFloorLevel, canEdit, locateSession, tool, stamp, material,
    worldFromEvent, brushWidth, stampSizeNow, canEditFeatureKind,
    commit: history.commit, onDocChange,
    startEditBatch: history.startEditBatch, endEditBatch: history.endEditBatch,
    selectFeature, setSelectedIds, setCoords, setMarqueeLive,
    setPlacePin, setPinArmed, setMarqueeArmed, setPlaceError, setAreaDraft, setAreaHint,
    roadDraftRef: road2d.draftRef, setRoadDraft: road2d.setDraft, setRoadCursor: road2d.setCursor, onLocateCommit, refresh,
  };
  const onPointerDown = (e: React.PointerEvent) => handleUnifiedAtlasPointerDown(e, pointerCtx);
  const onPointerMove = (e: React.PointerEvent) => handleUnifiedAtlasPointerMove(e, pointerCtx);
  const onPointerUp = (e: React.PointerEvent) => handleUnifiedAtlasPointerUp(e, pointerCtx);

  const setLayer = (id: UnifiedCanvasLayerId, on: boolean) =>
    history.commit({ ...workingDoc, layers: { ...workingDoc.layers, [id]: on } }, false);
  const setLayerLocked = (id: UnifiedCanvasLayerId, locked: boolean) =>
    history.commit(
      { ...workingDoc, layerLocks: setLayerLock(workingDoc.layerLocks ?? {}, id, locked) },
      false,
    );
  const layerLocked = (id: UnifiedCanvasLayerId) => isLayerLocked(workingDoc.layerLocks, id);

  const tools = atlasToolsForKind(activeNodeKind ?? null).map((t) => ({
    id: t.id,
    label: t.labelDe,
    Icon: TOOL_ICONS[t.id],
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
        locateSession, tool, canEdit, material,
        activeFloorLevel: forges.activeFloorLevel,
        docRef, areaDraftRef, dragRef, setMarqueeLive, setAreaDraft, setAreaHint, setTool,
        commit: history.commit, refresh, onLocateCancel, onHierarchyBack,
        undo: history.undo, redo: history.redo, onRequestSave,
      });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, canEdit, material, history.commit, refresh, locateSession, onLocateCancel, onHierarchyBack, history.undo, history.redo, onRequestSave, forges.activeFloorLevel]);

  const handleDefinePlace = async (req: AtlasDefinePlaceRequest) => {
    if (!onCreatePlace || !canEdit) return;
    if (!placePin) { setPlaceError('Zuerst auf der Karte markieren (Pin oder Rahmen).'); return; }
    const input = {
      authorKind: req.authorKind,
      name: req.name,
      settlementPresetId: req.settlementPresetId,
      x: placePin.x,
      y: placePin.y,
      stampSize: stampSizeForAuthor(req.authorKind, req.settlementPresetId),
      seedKey: seedKeyForAuthor(req.authorKind, req.settlementPresetId),
      placeKind: placeKindForAuthor(req.authorKind),
    };
    setPlaceBusy(true);
    setPlaceError(null);
    try {
      await onCreatePlace(input);
      if (canEditFeatureKind(workingDoc, 'object')) {
        history.commit(
          applyMapEdit(workingDoc, {
            op: 'add_object',
            object: {
              id: uid(),
              type: 'haus',
              x: input.x,
              y: input.y,
              size: input.stampSize,
              height: req.authorKind === 'building' ? 1.2 : req.authorKind === 'settlement' ? 2.4 : 0.4,
            },
          }),
          true,
        );
      }
      setPlacePin(null);
      setMarqueeLive(null);
      setPinArmed(false);
      setMarqueeArmed(false);
    } catch (err) {
      setPlaceError(err instanceof Error ? err.message : 'Ort konnte nicht angelegt werden.');
    } finally {
      setPlaceBusy(false);
    }
  };

  const isDemo = workingDoc.demoSeed !== false;
  const isWorldStarter = workingDoc.rooms.some((r) => r.id === 'w.ocean');

  const { dungeonForgePanel, floorSwitcherPanel, settlementForgePanel, toolsSlot3d } =
    buildUnifiedAtlasForgePanels({ canEdit, mapScale, dungeonMeta, settlementMeta, forges });

  const legacy3dFloorDoc = useMemo(
    () =>
      forges.activeFloorLevel !== null
        ? filterDocForActiveFloor(forges.lodAwareDisplayDoc, forges.activeFloorLevel, 'active-only')
        : forges.lodAwareDisplayDoc,
    [forges.activeFloorLevel, forges.lodAwareDisplayDoc],
  );

  const controlledSeed = useMemo(
    () =>
      syncCanvasDocIntoWebglRuntime(
        webglRuntime ?? legacySeedRef.current ?? emptyWebglRuntime(),
        legacy3dFloorDoc,
      ),
    [webglRuntime, legacy3dFloorDoc],
  );

  const forge3dMapKey = useMemo(() => {
    const legacyFloorSuffix =
      (graphicsPresetId === 'lite' || forges.threeMountFailed) && forges.activeFloorLevel !== null
        ? `:floor:${forges.activeFloorLevel}`
        : '';
    if (forges.settlementPreview) {
      return `${mapKey}${legacyFloorSuffix}:settle-preview:${forges.settlementPreview.fingerprint}:${forges.settlementPreviewBiome}:${forges.settlementPreview.rooms.length}:${forges.settlementPreview.objects.length}`;
    }
    if (!forges.dungeonPreview?.payload) return `${mapKey}${legacyFloorSuffix}`;
    const gen = forges.dungeonPreview.generate;
    return `${mapKey}${legacyFloorSuffix}:forge-preview:${gen.seed}:${forges.dungeonPreview.payload.rooms.length}:${forges.dungeonPreview.raster.doorwayCount}`;
  }, [mapKey, graphicsPresetId, forges.threeMountFailed, forges.activeFloorLevel, forges.dungeonPreview, forges.settlementPreview, forges.settlementPreviewBiome]);

  const handleWebglPersist = useCallback(
    (state: WebglRuntimeState) => {
      if (forges.dungeonPreviewRef.current?.payload || forges.settlementPreviewRef.current) return;
      const parsed = parseWebglRuntimeState(state);
      if (!parsed) return;
      webglRuntimeRef.current = parsed;
      onWebglRuntimeChange?.(parsed);
      const synced = mergeWebglRuntimeIntoCanvasDoc(
        docRef.current,
        parsed,
        forges.activeFloorLevelRef.current,
      );
      history.pushHistory(docRef.current);
      docRef.current = synced;
      onDocChangeProp(synced);
    },
    [onDocChangeProp, onWebglRuntimeChange, history.pushHistory, forges.dungeonPreviewRef, forges.settlementPreviewRef, forges.activeFloorLevelRef],
  );

  if (!isDemo && surfaceMode === '3d') {
    const isLiteFallback = graphicsPresetId === 'lite';
    const isTerraConaBp = terraConaEnabled || (typeof basemapUrl === 'string' && basemapUrl.includes('terra-cona'));
    const surfaceControls = (
      <UnifiedAtlas3dSurfaceControls
        canEdit={canEdit} isLiteFallback={isLiteFallback} splitView={splitView} topDownSurface={topDownSurface}
        cityBlueprintActive={cityBlueprintMode} city3dActive={city3dMode} showCityBlueprintToggle={isTerraConaBp && mapScale !== 'interior'} graphicsPresetId={graphicsPresetId}
        onSelect3d={() => { setCityBlueprintMode(false); setCity3dMode(false); setSplitView(false); setTopDownSurface(false); }}
        onToggleSplit={() => { setCityBlueprintMode(false); setCity3dMode(false); setTopDownSurface(false); setSplitView((v) => !v); }}
        onSelectCityBlueprint={() => {
          // Auto-detect the city under the current 3D camera (e.g. Kapontano -> `18-kapontano`)!
          if (sharedWorldCamera) {
            const detected = resolveTerraConaCityUnderCamera(
              sharedWorldCamera.focusWorld.x,
              sharedWorldCamera.focusWorld.y,
              sharedWorldCamera.span,
            );
            if (detected) setCityBlueprintSlug(detected.slug);
          }
          setCity3dMode(false); setTopDownSurface(false); setCityBlueprintMode(false); setSplitView(true);
        }}
        onSelectTopDown={() => { setCityBlueprintMode(false); setCity3dMode(false); if (isLiteFallback) { setSplitView(false); setTopDownSurface(false); setSurfaceMode('2d'); return; } setSplitView(false); setTopDownSurface(true); }}
        onGraphicsPresetChange={setGraphicsPresetId} surfaceActions={surfaceActions}
      />
    );

    return (
      <div
        className="relative flex h-full min-h-0 w-full min-w-0 flex-col pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        data-unified-atlas-editor data-atlas-demo="false" data-atlas-world-starter={isWorldStarter ? 'true' : undefined}
        data-atlas-proto-exact="true" data-atlas-surface-mode="3d" data-atlas-city-blueprint-mode={cityBlueprintMode ? 'true' : undefined} data-atlas-city-3d-mode={city3dMode ? 'true' : undefined}
        data-atlas-split-view={splitView ? 'true' : undefined} data-atlas-surface-class="workstation"
      >
        {isLiteFallback && !cityBlueprintMode && !city3dMode ? (
          <div className="pointer-events-none absolute left-1/2 top-3 z-[3] flex -translate-x-1/2 items-center gap-2">
            <div className="pointer-events-auto rounded-lg border border-border bg-card/95 p-1 shadow">{surfaceControls}</div>
          </div>
        ) : null}
        {forges.dungeonPreview?.payload || forges.settlementPreview ? (
          <p className="pointer-events-none absolute left-1/2 top-16 z-[3] -translate-x-1/2 rounded-md border border-primary/50 bg-card/95 px-3 py-1 text-xs font-semibold text-primary shadow" data-atlas-dungeon-preview-badge role="status">
            {forges.settlementPreview ? `Siedlungs-Vorschau · ${forges.settlementPreview.meta.buildingCount} Gebäude (nicht gespeichert)` : 'Dungeon-Vorschau (nicht gespeichert)'}
          </p>
        ) : null}
        <AtlasCityBlueprintStage
          blueprintMode={cityBlueprintMode} city3dMode={city3dMode} splitView={splitView} showBlueprintSplit={isTerraConaBp} graphicsPresetId={graphicsPresetId}
          canEdit={canEdit} playerView={playerView} mapScale={mapScale} initialSlug={cityBlueprintSlug}
          originWorld={isTerraConaBp ? 'Terra Cona' : (mapTitle ?? 'Custom World')} toolbarLead={surfaceControls}
          onActiveSlugChange={setCityBlueprintSlug}
          onToggleExpand2d={() => { const next = !cityBlueprintMode; setCity3dMode(false); setCityBlueprintMode(next); setSplitView(!next); }}
          onEnterTerraConaBuilding={onEnterTerraConaBuilding}
          splitFallback={
            <AtlasSplit2dCanvas
              doc={filterDocForActiveFloor(forges.lodAwareDisplayDoc, forges.activeFloorLevel, 'active-only')}
              mapScale={mapScale} mapBounds={mapBounds} mapPins={mapPins ?? []} activePlaceId={activePlaceId}
              activeFloorLevel={forges.activeFloorLevel} isPlayerView={playerView}
              onSelectPin={(pin) => { const navNode = webglNavTree?.nodes.find((n) => n.id === pin.id) ?? null; onWebglNavSelect?.({ placeId: pin.id, mapId: navNode?.primaryMapId ?? null, worldRoot: false }); }}
            />
          }
        >
            <AtlasNative3dEditor
              mapKey={forge3dMapKey}
              controlled
              seedState={controlledSeed}
              onPersist={effective3dCanEdit ? handleWebglPersist : undefined}
              doc={forges.lodAwareDisplayDoc}
              activeFloorLevel={forges.activeFloorLevel}
              floors={forges.docFloors}
              onChangeActiveFloorLevel={forges.handleSelectFloorLevel}
              onAddFloor={effective3dCanEdit ? forges.handleAddNextFloor : undefined}
              canUndo={effective3dCanEdit && history.canUndo}
              canRedo={effective3dCanEdit && history.canRedo}
              onUndo={effective3dCanEdit ? history.undo : undefined}
              onRedo={effective3dCanEdit ? history.redo : undefined}
              onCommitDoc={effective3dCanEdit ? history.commit : undefined}
              onCommitAtmosphere={effective3dCanEdit ? history.commitAtmosphere : undefined}
              onBeginEditBatch={effective3dCanEdit ? history.startEditBatch : undefined}
              onCommitEditBatch={effective3dCanEdit ? history.endEditBatch : undefined}
              onCancelEditBatch={effective3dCanEdit ? history.abortEditBatch : undefined}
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
              previewLocked={forges.forgePreviewActive}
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
              onGraphicsPresetChange={setGraphicsPresetId}
              dungeonThemeKey={forges.dungeonPreview ? forges.dungeonPreview.generate.params.themeKey : (dungeonMeta?.themeKey ?? forges.dungeonTheme)}
              dungeonLookDoc={forges.forgeDisplayDoc}
              navRestoreView={navRestoreView}
              onNavViewChange={onNavViewChange}
              onNavSelect={onWebglNavSelect}
              onNavRename={canEdit ? onWebglNavRename : undefined}
              onNavAdd={canEdit ? onWebglNavAdd : undefined}
              onNavDuplicate={canEdit ? onWebglNavDuplicate : undefined}
              onNavArchive={canEdit ? onWebglNavArchive : undefined}
              onNavReparent={canEdit ? onWebglNavReparent : undefined}
              onWebglMountError={(msg) => { if (msg) forges.setThreeMountFailed(true); onWebglMountError?.(msg); }}
              referenceImageUrl={referenceImageUrl}
              referenceImageSlot={referenceImageSlot}
              toolsSlot={toolsSlot3d}
            />
        </AtlasCityBlueprintStage>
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
        {history.historyLive}
      </p>
      <UnifiedAtlas2dHeaderChrome
        isDemo={isDemo}
        showDemoBadge={isDemo && workingDoc.strokes.length === 0}
        layersSheetOpen={layersSheetOpen}
        setLayersSheetOpen={setLayersSheetOpen}
        renderLayersChrome={renderLayersChrome}
        onSwitchTo3d={() => setSurfaceMode('3d')}
        surfaceActions={surfaceActions}
      />

      <div className="grid min-h-0 flex-1 gap-2 @[48rem]:grid-cols-[12rem_minmax(0,1fr)_14rem]">
        <aside className="hidden min-h-0 space-y-3 overflow-auto rounded-lg border border-border p-2 @[48rem]:block" data-unified-chrome>
          {renderLayersChrome()}
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-sm">
            <div className="min-w-0 truncate text-muted-foreground">
              {isDemo ? 'Eldoria' : 'Welt'} › <strong className="text-foreground">{crumb}</strong>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[10px] font-bold tracking-wide text-primary" data-atlas-level={level}>
                {level}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground" data-atlas-zoom-pct>
                {zoomPct}
              </span>
            </div>
          </div>
          <div
            ref={stageRef}
            className={`relative min-h-[min(70vh,40rem)] flex-1 overflow-hidden rounded-lg border border-border bg-[#10212a] ${
              gesture.mode === 'pan' || gesture.mode === 'navigate' ? '' : 'touch-none'
            } ${locateSession || pinArmed || marqueeArmed ? 'cursor-crosshair' : ''}`}
            style={{ touchAction: gesture.touchActionCss }}
            data-unified-atlas-viewport
            data-atlas-gesture-mode={gesture.mode}
            data-tool={locateSession ? 'locate' : pinArmed ? 'pin' : marqueeArmed ? 'marquee' : tool}
            data-atlas-locate-mode={locateSession ? 'true' : undefined}
            data-view-mode="2d"
            data-pin-armed={pinArmed ? 'true' : undefined}
            data-marquee-armed={marqueeArmed ? 'true' : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={(e) => {
              history.abortEditBatch();
              dragRef.current = null;
              setMarqueeLive(null);
              try { stageRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
              refresh();
            }}
            onWheel={onWheel}
            onDoubleClick={(e) => {
              const p = worldFromEvent(e);
              handleUnifiedAtlasDoubleClick({
                px: p.px, py: p.py, x: p.x, y: p.y, isDemo, tool,
                camPixelsPerUnit: camRef.current.pixelsPerUnit,
                placeNav, mapWorldRect,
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
            {!isDemo ? <UnifiedAtlas2dPinButtons pins={pinScreen} onFocusPin={focusMapPin} /> : null}
            {(level === 'INNENRAUM' || level === 'GEBÄUDE') && workingDoc.rooms.length === 0 ? (
              <div className="pointer-events-none absolute inset-x-4 top-16 z-[3] rounded-lg border border-border bg-card/95 p-3 text-sm shadow" data-atlas-missing-detail role="status">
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
              ? () => { setMarqueeLive(null); dragRef.current = null; onLocateCancel(); }
              : undefined
          }
          areaHint={areaHint}
          showDefinePlace={Boolean(canEdit && onCreatePlace)}
          placeBusy={placeBusy}
          placeError={placeError}
          placePin={placePin}
          pinArmed={pinArmed}
          marqueeArmed={marqueeArmed}
          onArmPin={() => { setPinArmed(true); setMarqueeArmed(false); setPlaceError(null); }}
          onArmMarquee={() => { setMarqueeArmed(true); setPinArmed(false); setPlaceError(null); }}
          onClearPin={() => { setPlacePin(null); setMarqueeLive(null); setPinArmed(false); setMarqueeArmed(false); }}
          onDefinePlace={handleDefinePlace}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          workingDoc={workingDoc}
          canEditFeatureKind={canEditFeatureKind}
          commit={history.commit}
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
