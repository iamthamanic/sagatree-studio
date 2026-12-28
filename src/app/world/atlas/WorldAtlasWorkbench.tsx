/**
 * WorldAtlasWorkbench — shared Library + Saga atlas workstation (#702).
 * Location: src/app/world/atlas/WorldAtlasWorkbench.tsx
 *
 * Default: Unified Canvas multi-scale editor (prototype-style shell).
 * Legacy tiles keep tile editor. Place authoring via world_places RPC.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleNotch } from '@phosphor-icons/react';
import { AtlasCollabConflictDialog } from './AtlasCollabConflictDialog';
import { Button } from '../../../shared/ui/button';
import { AtlasReferenceImagePanel } from './AtlasReferenceImagePanel';
import {
  buildAtlasWebglNavTree,
  worldNodeKindFromWebglNavUiKind,
  type WorldPlaceKind,
  type WorldPlaceVm,
} from '../../../domains/world/places';
import {
  TERRA_CONA_CAPITAL_NAMES,
  parseAtlasGeneratorLabels,
} from '../../../domains/world/terra-cona';
import {
  UNLOCATED_DRILL_BLOCKED_DE,
  UNLOCATED_MAP_HINT_DE,
  atlasWorkstationSurfaceLabelDe,
  extractMapCalibrationMetersPerUnit,
  extractMapFrameFromGeneratorMeta,
  isDornhainGoldenRootMap,
  peekRestoredCamera,
  redactUnifiedCanvasForParty,
  resolveAtlasWorkstationComposition,
  resolveAtlasWorkstationSurfaceState,
  type DornhainGoldenResetMode,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import { useAdaptiveContentBand } from '../../../shared/ui/adaptive';
import { AtlasGoldenResetDialog } from './AtlasGoldenResetDialog';
import { useWorldAtlasEditor } from './useWorldAtlasEditor';
import { useWorldAtlasHierarchyNav } from './useWorldAtlasHierarchyNav';
import { useWorldAtlasSpatialContainment } from './useWorldAtlasSpatialContainment';
import { useWorldAtlasWorkbenchWebglNav } from './useWorldAtlasWorkbenchWebglNav';
import {
  resolveTerraConaBasemapState,
  useWorldAtlasReducedMotion,
  useWorldAtlasWorkbenchScene,
} from './useWorldAtlasWorkbenchScene';
import {
  createAtlasDetailMapForPlace,
  createAtlasPlaceFromCanvas,
  useWorldAtlasPlaceNav,
  useWorldAtlasReferenceImageUrl,
} from './useWorldAtlasPlaceNav';
import { useWorldAtlasTerraConaBuildings } from './useWorldAtlasTerraConaBuildings';
import { WorldAtlasMapsRail } from './WorldAtlasMapsRail';
import {
  WorldAtlasEmptyState,
  WorldAtlasLegacyTilesPane,
  WorldAtlasStatusBanners,
  WorldAtlasTabletSidebar,
  WorldAtlasWorkbenchSidebars,
} from './WorldAtlasWorkbenchSidebars';
import {
  WorldAtlasHierarchyList,
  WorldAtlasMetaPanel,
  WorldAtlasProtoActions,
  WorldAtlasWorkbenchHeader,
} from './WorldAtlasWorkbenchChrome';
import { UnifiedAtlasEditor } from './unified';
import { WebglNavTreeActionHost } from './WebglNavTreeActionHost';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';

export type WorldAtlasWorkbenchProps = {
  readonly worldProfileId: string;
  readonly canEdit: boolean;
  readonly playerView?: boolean;
  /** When set, place list can filter by saga reveal for players. */
  readonly sagaPublicId?: string | null;
  readonly onBack?: () => void;
  readonly title?: string;
};

export function WorldAtlasWorkbench({
  worldProfileId,
  canEdit,
  playerView = false,
  sagaPublicId = null,
  onBack,
  title = 'Weltatlas',
}: WorldAtlasWorkbenchProps) {
  /** GM-only Spieleransicht preview (8B/8b). Players never get this toggle. */
  const [gmPlayerPreview, setGmPlayerPreview] = useState(false);
  const sagaReady = typeof sagaPublicId === 'string' && sagaPublicId.trim().length > 0;
  /** Preview requires a saga — without it party projection returns empty/P0002. */
  const effectivePlayerView = canEdit ? Boolean(gmPlayerPreview && sagaReady) : playerView;
  /** Projected preview must stay read-only so redacted layers cannot be saved back. */
  const editingAllowed = canEdit && !effectivePlayerView;
  const editor = useWorldAtlasEditor({
    worldProfileId,
    canEdit: editingAllowed,
    playerView: effectivePlayerView,
    sagaPublicId,
  });
  const resolvedReferenceImageUrl = useWorldAtlasReferenceImageUrl({
    storagePath: editor.canvasDoc.referenceImage?.storagePath,
    playerVisible: editor.canvasDoc.referenceImage?.playerVisible,
    effectivePlayerView,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [childTitle, setChildTitle] = useState('Detailkarte');
  const [hierarchyOpen, setHierarchyOpen] = useState(false);
  const [mapsRailExpanded, setMapsRailExpanded] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [placeNavTick, setPlaceNavTick] = useState(0);
  const [activePlaceId, setActivePlaceId] = useState<string | null>(null);
  const [atlasSurfaceMode, setAtlasSurfaceMode] = useState<'3d' | '2d'>('3d');
  /** ATL2-G03 — WebGL mount failure → surface webgl-fallback + force Draufsicht. */
  const [webglMountFailed, setWebglMountFailed] = useState(false);
  const [goldenResetOpen, setGoldenResetOpen] = useState(false);
  const [goldenResetNote, setGoldenResetNote] = useState<string | null>(null);
  /** Parent-map locate session for an unlocated child primary map (Steps 3+4). */
  const [locateSession, setLocateSession] = useState<{
    readonly childMapId: string;
    readonly childPlaceId: string | null;
    readonly childTitle: string;
    readonly returnMapId: string;
  } | null>(null);
  /** ATL2-C05: recompose chrome from main-pane width (AU-CONTENT-WIDTH). */
  const workbenchRef = useRef<HTMLDivElement | null>(null);
  const contentBand = useAdaptiveContentBand(workbenchRef);
  const workstationComposition = useMemo(
    () =>
      resolveAtlasWorkstationComposition(
        contentBand === 'phone' ? 390 : contentBand === 'tablet' ? 900 : 1280,
      ),
    [contentBand],
  );
  const reducedMotion = useWorldAtlasReducedMotion();

  const runGoldenReset = useCallback(
    async (mode: DornhainGoldenResetMode) => {
      try {
        const result = await editor.resetToGolden(mode);
        setGoldenResetNote(result.noteDe);
        setGoldenResetOpen(false);
        setPlaceNavTick((t) => t + 1);
      } catch {
        /* error already on editor.error */
      }
    },
    [editor.resetToGolden],
  );

  const worldPrimaryMapId = useMemo(() => {
    const worldSummary = editor.summaries.find((s) => s.kind === 'world');
    return worldSummary?.id ?? editor.summaries[0]?.id ?? null;
  }, [editor.summaries]);
  const { terraConaBasemapUrl, terraConaActive } = resolveTerraConaBasemapState(editor.map);

  const {
    placeNav,
    worldPlaces,
    worldLinks,
    placeNavStatus,
    placeNavError,
    activeMapOwner,
    activeMapScale,
    activeNodeKind,
  } = useWorldAtlasPlaceNav({
    worldProfileId,
    effectivePlayerView,
    sagaPublicId,
    placeNavTick,
    activeMapId: editor.activeMapId,
    activePlaceId,
    setActivePlaceId,
    worldPrimaryMapId,
  });

  const {
    childMapVms, setChildMapVms, childMapVmsRef, spatialPersistInFlightRef,
    editorCanvasDocLatestRef, rootDocSyncVersion, worldSceneGraph, activeMapPins,
  } = useWorldAtlasWorkbenchScene({
    worldProfileId, effectivePlayerView, sagaPublicId,
    isListScopeSynced: editor.isListScopeSynced,
    summaries: editor.summaries, activeMap: editor.map, activeMapId: editor.activeMapId,
    contentEpoch: editor.contentEpoch, canvasDoc: editor.canvasDoc,
    worldPlaces, worldLinks, terraConaActive,
  });

  // SCM-04 rollback preserves concurrent root canvas edits via userEditedRootDuringScm + getLatestCanvasDoc.
  const spatialContainment = useWorldAtlasSpatialContainment({
    title, editingAllowed, activeMap: editor.map, canvasDoc: editor.canvasDoc,
    childMapVms, setChildMapVms, childMapVmsRef, spatialPersistInFlightRef,
    editorCanvasDocLatestRef, rootDocSyncVersion, worldPlaces, worldLinks,
    updateCanvasDoc: editor.updateCanvasDoc, syncCanvasDocSilently: editor.syncCanvasDocSilently,
    getLatestCanvasDoc: editor.getLatestCanvasDoc, persistMapMeta: editor.persistMapMeta,
    reloadActiveMap: editor.reloadActiveMap, runSerializedPersist: editor.runSerializedPersist,
  });

  const showLegacyTiles = editor.map?.kind === 'legacy_tiles';
  const showUnified = Boolean(editor.map && !showLegacyTiles);
  /** Exact HTML 3D prototype mount (not flat Canvas2D). */
  const protoExact = showUnified && editor.canvasDoc.demoSeed === false;
  const goldenRootEligible = Boolean(
    editor.map &&
      isDornhainGoldenRootMap({
        parentMapId: editor.map.parentMapId,
        kind: editor.map.kind,
        generatorMeta: editor.map.generatorMeta,
      }),
  );
  const showPlayerPreviewToggle = canEdit && sagaReady;
  const activeMapFrame = editor.map
    ? extractMapFrameFromGeneratorMeta(editor.map.generatorMeta)
    : null;
  const mapUnlocated = activeMapFrame?.status === 'unlocated' && !activeMapFrame.parentAnchor;

  const terraConaStateRef = useRef<{
    virtualBuildingMetaRef: { current: unknown };
    clearVirtualBuilding: () => void;
  }>({ virtualBuildingMetaRef: { current: null }, clearVirtualBuilding: () => undefined });

  const {
    hierarchyNav, hierarchyNavNotice, hierarchyLodBand, liveNavCameraRef,
    openMapWithHierarchy, hierarchyBack, consumePendingNavFocus, recordNavView,
  } = useWorldAtlasHierarchyNav({
    summaries: editor.summaries, breadcrumb: editor.breadcrumb,
    activeMapId: editor.activeMapId, setActiveMapId: editor.setActiveMapId,
    prefetchChildMap: editor.prefetchChildMap, lodSession: editor.lodSession,
    finishLodTransition: editor.finishLodTransition, placeNav, atlasSurfaceMode,
    virtualBuildingMetaRef: terraConaStateRef.current.virtualBuildingMetaRef,
    clearVirtualBuilding: () => terraConaStateRef.current.clearVirtualBuilding(),
  });

  const {
    virtualBuilding, virtualBuildingMetaRef, virtualSaveError, clearVirtualBuilding,
    persistedBuildingKeys, persistedTerraConaSeedOffsets, pendingCityRestore,
    pendingBuildingRestore, handleRestoreTerraConaBuildingConsumed,
    handleEnterTerraConaBuilding, persistVirtualBuilding, handleVirtualBuildingDocChange,
    isPersistedBuildingActive, activeTerraConaBackHandler,
    handleReforgePersistedTerraConaBuilding, unifiedEditorInstanceKey,
  } = useWorldAtlasTerraConaBuildings({
    worldProfileId, editingAllowed, effectivePlayerView, editor,
    childMapVms, setChildMapVms, worldPrimaryMapId, liveNavCameraRef,
  });
  terraConaStateRef.current.virtualBuildingMetaRef = virtualBuildingMetaRef;
  terraConaStateRef.current.clearVirtualBuilding = clearVirtualBuilding;

  const effectiveHierarchyLodBand =
    virtualBuilding || isPersistedBuildingActive || activeMapScale === 'interior'
      ? 'room'
      : hierarchyLodBand;

  const atlasBooting =
    !editor.map &&
    !editor.error &&
    Boolean(worldProfileId.trim()) &&
    (editor.loading || editor.summaries.length > 0);
  const layoutExact = protoExact || atlasBooting;
  const workstationSurfaceState = useMemo(
    () =>
      resolveAtlasWorkstationSurfaceState({
        loading: atlasBooting || editor.loading,
        error: Boolean(editor.error),
        emptyMaps: !editor.loading && !editor.error && editor.summaries.length === 0,
        unlocated: mapUnlocated,
        webglFallback: webglMountFailed,
        reducedMotion,
      }),
    [atlasBooting, editor.error, editor.loading, editor.summaries.length, mapUnlocated, webglMountFailed, reducedMotion],
  );
  const workstationSurfaceLabelDe = atlasWorkstationSurfaceLabelDe(workstationSurfaceState);

  // Keep static probe references aligned with delegated hook implementations.
  void buildAtlasWebglNavTree;
  void worldNodeKindFromWebglNavUiKind;
  void worldPlaceService.duplicateNode;
  const {
    webglNavTree, webglCreateRequest, setWebglCreateRequest,
    webglArchivePlaceId, setWebglArchivePlaceId, webglReparentPlaceId,
    setWebglReparentPlaceId, webglActionError, pendingWorldRestore,
    setPendingWorldRestore, openTargetMapByRelation, handleRequestEditMap,
    handleReturnToWorldFromEdit, onWebglNavRename, onWebglNavAdd,
    onWebglNavDuplicate, onWebglNavArchive, onWebglNavReparent,
  } = useWorldAtlasWorkbenchWebglNav({
    worldProfileId, title, editingAllowed, worldPrimaryMapId,
    activeMap: editor.map, activeMapId: editor.activeMapId,
    breadcrumb: editor.breadcrumb, summaries: editor.summaries,
    worldPlaces, worldLinks, placeNavStatus, placeNavError,
    setActivePlaceId, setPlaceNavTick, setActiveMapId: editor.setActiveMapId,
    openMapWithHierarchy,
  });

  const activeMapMetersPerUnit = useMemo(
    () => extractMapCalibrationMetersPerUnit(editor.map?.generatorMeta),
    [editor.map?.generatorMeta],
  );

  // Autosave — ATL2-C04: max-pending-ops may fire immediately; else debounce inactivity.
  useEffect(() => {
    if (!editingAllowed || !editor.map || !editor.dirtyCanvas || editor.saving) return;
    const runSave = () => {
      const decision = editor.autosaveDecision();
      if (decision.action !== 'save') return;
      void editor.saveCanvas().catch(() => {
        /* error surfaced on editor.error / persistStatus */
      });
    };
    const immediate = editor.autosaveDecision();
    if (immediate.action === 'save') {
      runSave();
      return;
    }
    if (immediate.action === 'blocked_conflict') return;
    const timer = window.setTimeout(runSave, editor.autosaveDebounceMs);
    return () => window.clearTimeout(timer);
  }, [
    editingAllowed,
    editor.map,
    editor.dirtyCanvas,
    editor.saving,
    editor.persistStatus,
    editor.webglRuntime,
    editor.canvasDoc,
    editor.saveCanvas,
    editor.autosaveDecision,
    editor.autosaveDebounceMs,
  ]);

  // Warn before discarding a dirty draft (browser close / refresh).
  useEffect(() => {
    if (!editingAllowed || !editor.dirtyCanvas) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [editingAllowed, editor.dirtyCanvas]);

  const handleCreateDetailMap = async (place: WorldPlaceVm) => {
    if (!editingAllowed) return;
    await createAtlasDetailMapForPlace({
      worldProfileId,
      place,
      createChildMap: editor.createChildMap,
    });
  };

  const handleCreatePlaceFromAtlas = async (input: {
    readonly name: string;
    readonly placeKind: WorldPlaceKind;
    readonly seedKey: string;
    readonly x: number;
    readonly y: number;
  }) => {
    if (!editingAllowed) return;
    await createAtlasPlaceFromCanvas({
      worldProfileId,
      activeMapId: editor.map?.id,
      input,
    });
    setPlaceNavTick((n) => n + 1);
  };

  const hierarchyList = (
    <WorldAtlasHierarchyList
      summaries={editor.summaries}
      activeMapId={editor.activeMapId}
      breadcrumb={editor.breadcrumb}
      onOpenMap={(mapId, mode) => {
        openMapWithHierarchy(mapId, mode);
        setHierarchyOpen(false);
        setMapsRailExpanded(false);
      }}
    />
  );

  const showProtoSave =
    editingAllowed &&
    Boolean(editor.map) &&
    editor.dirtyCanvas &&
    editor.persistStatus !== 'conflict';
  const protoActions =
    showUnified &&
    protoExact &&
    !atlasBooting &&
    !onBack &&
    (showPlayerPreviewToggle || (editingAllowed && goldenRootEligible) || showProtoSave) ? (
      <WorldAtlasProtoActions
        showPlayerPreviewToggle={showPlayerPreviewToggle}
        gmPlayerPreview={gmPlayerPreview}
        onToggleGmPlayerPreview={() => setGmPlayerPreview((v) => !v)}
        editingAllowed={editingAllowed}
        effectivePlayerView={effectivePlayerView}
        activePresence={editor.activePresence}
        goldenRootEligible={goldenRootEligible}
        saving={editor.saving}
        hasMap={Boolean(editor.map)}
        onOpenGoldenReset={() => {
          setGoldenResetNote(null);
          setGoldenResetOpen(true);
        }}
        showProtoSave={showProtoSave}
        onExplicitSave={() => {
          void editor.saveCanvas();
        }}
      />
    ) : null;

  const metaPanel = (
    <WorldAtlasMetaPanel
      map={editor.map}
      editingAllowed={editingAllowed}
      saving={editor.saving}
      childTitle={childTitle}
      onChildTitleChange={setChildTitle}
      onCreateChildMap={() => {
        void editor.createChildMap(childTitle);
      }}
      fileRef={fileRef}
      onImportAzgaarMap={(file) => {
        void editor.importAzgaarMap(file);
      }}
    />
  );

  return (
    <div
      ref={workbenchRef}
      className={`@container/main relative flex h-full min-h-0 w-full min-w-0 flex-col pt-[max(0px,env(safe-area-inset-top))] ${layoutExact ? 'gap-0' : 'gap-3'}`}
      data-world-atlas-workbench
      data-atlas-surface-class="workstation"
      data-atlas-content-band={contentBand}
      data-atlas-reduced-phone={workstationComposition.reducedPhoneComposition ? 'true' : undefined}
      data-atlas-use-sheets={workstationComposition.useSheetsForChrome ? 'true' : undefined}
      data-atlas-booting={atlasBooting ? 'true' : undefined}
      data-atlas-controlled-store={protoExact ? 'true' : undefined}
      data-atlas-surface-state={workstationSurfaceState}
      data-atlas-reduced-motion={reducedMotion ? 'true' : undefined}
    >
      <p className="sr-only" role="status" aria-live="polite" data-atlas-surface-live>
        {workstationSurfaceLabelDe}
      </p>
      {(!protoExact && !atlasBooting) || onBack ? (
        <WorldAtlasWorkbenchHeader
          protoExact={protoExact}
          atlasBooting={atlasBooting}
          onBack={onBack}
          mapTitle={editor.map?.title?.trim() || title}
          persistStatus={editor.persistStatus}
          showUnified={showUnified}
          hierarchyOpen={hierarchyOpen}
          onHierarchyOpenChange={setHierarchyOpen}
          hierarchyList={hierarchyList}
          toolsOpen={toolsOpen}
          onToolsOpenChange={setToolsOpen}
          metaPanel={metaPanel}
          editingAllowed={editingAllowed}
          effectivePlayerView={effectivePlayerView}
          activePresence={editor.activePresence}
          showPlayerPreviewToggle={showPlayerPreviewToggle}
          gmPlayerPreview={gmPlayerPreview}
          onToggleGmPlayerPreview={() => setGmPlayerPreview((v) => !v)}
          hasMap={Boolean(editor.map)}
          goldenRootEligible={goldenRootEligible}
          saving={editor.saving}
          dirtyCanvas={editor.dirtyCanvas}
          onOpenGoldenReset={() => {
            setGoldenResetNote(null);
            setGoldenResetOpen(true);
          }}
          onSaveCanvas={() => {
            void editor.saveCanvas();
          }}
        />
      ) : null}

      {protoActions && atlasSurfaceMode === '3d' ? (
        <div className="pointer-events-none absolute bottom-4 left-4 z-[4] flex max-w-[min(100%-2rem,28rem)] flex-wrap gap-2">
          {protoActions}
        </div>
      ) : null}

      {editingAllowed &&
      editor.persistStatus === 'conflict' &&
      !editor.collabConflict &&
      !atlasBooting ? (
        <div
          className="absolute bottom-4 left-4 z-[5] max-w-md rounded-lg border border-amber-500/50 bg-card/95 p-3 shadow-lg"
          role="alert"
          data-atlas-revision-conflict
        >
          <p className="text-sm font-medium text-foreground">
            Revisionskonflikt — die Karte wurde inzwischen geändert.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {editor.error ??
              'Lokal speichern würde fremde Änderungen überschreiben. Neu laden oder erneut versuchen.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-conflict-reload
              disabled={editor.loading || editor.saving}
              onClick={() => {
                void editor.reloadActiveMap();
              }}
            >
              Neu laden
            </Button>
            <Button
              type="button"
              className="min-h-11"
              data-atlas-conflict-retry
              disabled={editor.saving}
              onClick={() => {
                void editor.saveCanvas().catch(() => {
                  /* error stays on editor.error */
                });
              }}
            >
              {editor.saving ? <CircleNotch className="size-4 animate-spin" aria-hidden /> : 'Erneut speichern'}
            </Button>
          </div>
        </div>
      ) : null}

      {mapUnlocated && showUnified && !atlasBooting && !locateSession ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
          data-atlas-unlocated-hint
          role="status"
        >
          <span className="min-w-0 flex-1">
            {editingAllowed ? UNLOCATED_DRILL_BLOCKED_DE : UNLOCATED_MAP_HINT_DE}
          </span>
          {editingAllowed && editor.map?.parentMapId ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-locate-start
              disabled={editor.saving}
              onClick={() => {
                const child = editor.map;
                if (!child?.parentMapId) return;
                setLocateSession({
                  childMapId: child.id,
                  childPlaceId: activeMapOwner?.id ?? null,
                  childTitle: child.title.trim() || 'Detailkarte',
                  returnMapId: child.id,
                });
                setAtlasSurfaceMode('2d');
                editor.setActiveMapId(child.parentMapId);
              }}
            >
              Ausschnitt verorten
            </Button>
          ) : null}
        </div>
      ) : null}

      <WorldAtlasStatusBanners
        error={editor.error}
        loading={editor.loading}
        onReloadList={() => void editor.reloadList()}
        breadcrumb={editor.breadcrumb}
        onOpenAncestor={(mapId) => openMapWithHierarchy(mapId, 'ancestor')}
        onHierarchyBack={hierarchyBack}
        effectiveHierarchyLodBand={effectiveHierarchyLodBand}
        lodSession={editor.lodSession}
        hierarchyNavNotice={hierarchyNavNotice}
      />

      <div
        className={
          layoutExact
            ? 'grid min-h-0 flex-1 grid-cols-1'
            : showUnified
              ? 'grid min-h-0 flex-1 gap-3 @[64rem]:grid-cols-[minmax(0,1fr)_14rem]'
              : 'grid min-h-0 flex-1 gap-3 @[48rem]:grid-cols-[14rem_minmax(0,1fr)_16rem]'
        }
      >
        {!showUnified && !atlasBooting ? (
          <aside className="hidden min-h-0 overflow-auto rounded-lg border border-border p-2 @[48rem]:block">
            <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Hierarchie
            </p>
            {hierarchyList}
          </aside>
        ) : null}

        <section
          className={`relative min-w-0 overflow-hidden ${layoutExact ? 'min-h-0 h-full flex-1' : 'min-h-[24rem]'}`}
          data-atlas-proto-exact={protoExact ? 'true' : undefined}
        >
          {atlasBooting ? (
            <div
              className="h-full min-h-0 w-full flex-1"
              style={{ background: '#123e4a' }}
              data-atlas-boot-placeholder
              role="status"
              aria-busy="true"
              aria-label="Atlas wird geladen"
            />
          ) : showLegacyTiles && editor.map ? (
            <WorldAtlasLegacyTilesPane worldProfileId={worldProfileId} editingAllowed={editingAllowed} />
          ) : showUnified && editor.map && editor.isScopeSynced ? (
            <>
              {virtualSaveError ? (
                <div
                  role="alert"
                  className="pointer-events-auto absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-lg border border-destructive bg-card/95 px-3 py-2 text-xs font-semibold text-destructive shadow"
                >
                  {virtualSaveError}
                </div>
              ) : null}
              <UnifiedAtlasEditor
                key={unifiedEditorInstanceKey}
                mapKey={unifiedEditorInstanceKey}
                doc={
                  virtualBuilding
                    ? effectivePlayerView
                      ? (redactUnifiedCanvasForParty(virtualBuilding.doc) as UnifiedCanvasDoc)
                      : virtualBuilding.doc
                    : editor.canvasDoc
                }
                mapBounds={virtualBuilding ? { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } : editor.map?.bounds}
                worldSceneGraph={virtualBuilding ? null : worldSceneGraph}
                spatialContainment={virtualBuilding ? null : spatialContainment}
                isChildDocumentEditMode={
                  virtualBuilding ? false : Boolean(editor.map && editor.map.parentMapId !== null)
                }
                onRequestEditMap={handleRequestEditMap}
                onReturnToWorld={
                  !virtualBuilding && editor.map && editor.map.parentMapId !== null && worldPrimaryMapId
                    ? handleReturnToWorldFromEdit
                    : undefined
                }
                restoreWorldFocus={
                  !virtualBuilding && editor.map && editor.map.parentMapId === null ? pendingWorldRestore : null
                }
                onRestoreWorldFocusConsumed={() => setPendingWorldRestore(null)}
                canEdit={editingAllowed}
                onDocChange={(nextDoc) => {
                  if (virtualBuilding) {
                    handleVirtualBuildingDocChange(nextDoc);
                    return;
                  }
                  editor.updateCanvasDoc(nextDoc);
                }}
                webglRuntime={virtualBuilding ? null : editor.webglRuntime}
                onWebglRuntimeChange={virtualBuilding ? undefined : editor.updateWebglRuntime}
                onRequestSave={() => {
                  if (virtualBuilding) {
                    void persistVirtualBuilding();
                    return;
                  }
                  void editor.saveCanvas().catch(() => {
                    /* error stays on editor.error */
                  });
                }}
                onWebglMountError={(message) => {
                  setWebglMountFailed(Boolean(message));
                  if (message) setAtlasSurfaceMode('2d');
                }}
                dungeonMeta={virtualBuilding ? null : editor.dungeonMeta}
                onDungeonMetaChange={virtualBuilding ? undefined : editor.updateDungeonMeta}
                settlementMeta={virtualBuilding ? null : editor.settlementMeta}
                onSettlementMetaChange={virtualBuilding ? undefined : editor.updateSettlementMeta}
                mapTitle={virtualBuilding ? virtualBuilding.title : (editor.map?.title ?? null)}
                referenceImageUrl={virtualBuilding ? null : resolvedReferenceImageUrl}
                referenceImageSlot={
                  !virtualBuilding && editingAllowed && !effectivePlayerView && worldProfileId ? (
                    <AtlasReferenceImagePanel
                      layer={editor.canvasDoc.referenceImage}
                      mapId={editor.map?.id ?? null}
                      canEdit={editingAllowed}
                      onUpload={(file) =>
                        worldAtlasService.uploadReferenceImageFile(worldProfileId, file)
                      }
                      onChange={(nextRef) => {
                        const latest = editor.getLatestCanvasDoc();
                        if (!nextRef) {
                          const { referenceImage: _removed, ...rest } = latest;
                          void _removed;
                          editor.updateCanvasDoc(rest);
                        } else {
                          editor.updateCanvasDoc({ ...latest, referenceImage: nextRef });
                        }
                      }}
                    />
                  ) : null
                }
                locateSession={locateSession ? { childTitle: locateSession.childTitle } : null}
                onLocateCancel={
                  locateSession
                    ? () => {
                        const ret = locateSession.returnMapId;
                        setLocateSession(null);
                        editor.setActiveMapId(ret);
                      }
                    : undefined
                }
                onLocateCommit={
                  locateSession
                    ? (rect) => {
                        const session = locateSession;
                        void (async () => {
                          const result = await editor.locateChildOnParent({
                            childMapId: session.childMapId,
                            childPlaceId: session.childPlaceId,
                            minX: rect.minX,
                            minY: rect.minY,
                            maxX: rect.maxX,
                            maxY: rect.maxY,
                          });
                          if (!result.ok) return;
                          setLocateSession(null);
                          setPlaceNavTick((t) => t + 1);
                          editor.setActiveMapId(session.returnMapId);
                        })();
                      }
                    : undefined
                }
                placeNav={placeNav}
                webglNavTree={protoExact ? webglNavTree : null}
                activePlaceId={activePlaceId}
                mapSketchStatus={activeMapFrame?.status ?? null}
                onWebglNavSelect={(payload) => {
                  setActivePlaceId(payload.worldRoot ? null : payload.placeId);
                  if (payload.mapId) openTargetMapByRelation(payload.mapId);
                }}
                navRestoreView={
                  !virtualBuilding &&
                  pendingCityRestore &&
                  editor.activeMapId === pendingCityRestore.mapId &&
                  editor.map?.id === pendingCityRestore.mapId
                    ? { ...pendingCityRestore, forceRestore: true }
                    : editor.activeMapId && hierarchyNav
                      ? peekRestoredCamera(hierarchyNav, editor.activeMapId)
                      : null
                }
                navPendingFocus={
                  hierarchyNav?.pendingFocus && hierarchyNav.pendingFocus.mapId === editor.activeMapId
                    ? hierarchyNav.pendingFocus
                    : null
                }
                onNavPendingFocusConsumed={consumePendingNavFocus}
                onNavViewChange={recordNavView}
                onHierarchyBack={hierarchyBack}
                hierarchyLodBand={effectiveHierarchyLodBand}
                onWebglNavRename={onWebglNavRename}
                onWebglNavAdd={onWebglNavAdd}
                onWebglNavDuplicate={onWebglNavDuplicate}
                onWebglNavArchive={onWebglNavArchive}
                onWebglNavReparent={onWebglNavReparent}
                activeNodeKind={activeNodeKind}
                mapScale={virtualBuilding || isPersistedBuildingActive ? 'interior' : activeMapScale}
                basemapUrl={
                  virtualBuilding
                    ? null
                    : terraConaBasemapUrl
                      ? terraConaBasemapUrl
                      : terraConaActive
                        ? '/terra-cona/terra-cona-world-map-v8-unlabeled.jpg'
                        : null
                }
                basemapTileLayer={
                  virtualBuilding || terraConaActive ? null : (editor.map?.generatorMeta?.basemapTileLayer ?? null)
                }
                terraConaEnabled={!virtualBuilding && terraConaActive}
                terraConaSettlementCapital={
                  !virtualBuilding &&
                  activeMapScale === 'settlement' &&
                  activeMapOwner &&
                  TERRA_CONA_CAPITAL_NAMES.has(activeMapOwner.name)
                    ? activeMapOwner.name
                    : null
                }
                persistedTerraConaBuildingKeys={persistedBuildingKeys}
                persistedTerraConaSeedOffsets={persistedTerraConaSeedOffsets}
                onEnterTerraConaBuilding={handleEnterTerraConaBuilding}
                onBackToTerraConaCity={activeTerraConaBackHandler}
                onReforgePersistedTerraConaBuilding={handleReforgePersistedTerraConaBuilding}
                terraConaInteriorTitle={
                  virtualBuilding
                    ? virtualBuilding.title
                    : isPersistedBuildingActive
                      ? (editor.map?.title ?? null)
                      : null
                }
                terraConaInteriorPersisted={isPersistedBuildingActive}
                restoreTerraConaBuildingId={
                  pendingBuildingRestore &&
                  editor.activeMapId === pendingBuildingRestore.mapId && editor.map?.id === pendingBuildingRestore.mapId &&
                  !virtualBuilding &&
                  terraConaActive
                    ? pendingBuildingRestore.buildingId
                    : null
                }
                onRestoreTerraConaBuildingConsumed={handleRestoreTerraConaBuildingConsumed}
                atlasLabels={
                  virtualBuilding ? [] : parseAtlasGeneratorLabels(editor.map?.generatorMeta?.atlasLabels)
                }
                mapPins={virtualBuilding ? [] : activeMapPins}
                metersPerUnit={activeMapMetersPerUnit}
                surfaceMode={atlasSurfaceMode}
                onSurfaceModeChange={setAtlasSurfaceMode}
                playerView={effectivePlayerView}
                worldId={worldProfileId}
                sagaPublicId={sagaPublicId}
                surfaceActions={atlasSurfaceMode === '2d' ? protoActions : null}
                canvasLeftRail={
                  <WorldAtlasMapsRail
                    placeNav={placeNav}
                    summaries={editor.summaries}
                    activeMapId={editor.activeMapId}
                    breadcrumb={editor.breadcrumb}
                    expanded={mapsRailExpanded}
                    onToggleExpanded={() => setMapsRailExpanded((v) => !v)}
                    onOpenMap={(mapId, mode) => {
                      openMapWithHierarchy(mapId, mode);
                      setMapsRailExpanded(false);
                    }}
                  />
                }
                onCreatePlace={
                  editingAllowed ? (input) => handleCreatePlaceFromAtlas(input) : undefined
                }
              />
            </>
          ) : (
            <WorldAtlasEmptyState
              hasMap={Boolean(editor.map)}
              isScopeSynced={editor.isScopeSynced}
              effectivePlayerView={effectivePlayerView}
              loading={editor.loading}
              canEdit={canEdit}
              onExitPlayerPreview={() => setGmPlayerPreview(false)}
            />
          )}
        </section>

        <WorldAtlasWorkbenchSidebars
          worldProfileId={worldProfileId}
          editingAllowed={editingAllowed}
          effectivePlayerView={effectivePlayerView}
          sagaPublicId={sagaPublicId}
          activeMapId={editor.activeMapId}
          protoExact={protoExact}
          showUnified={showUnified}
          hierarchyList={hierarchyList}
          metaPanel={metaPanel}
          onOpenMap={(mapId) => editor.setActiveMapId(mapId)}
          onCreateDetailMap={editingAllowed ? handleCreateDetailMap : undefined}
          onCreatedNode={(info) => {
            setPlaceNavTick((n) => n + 1);
            if (info.targetMapId) editor.setActiveMapId(info.targetMapId);
          }}
        />
      </div>

      {showUnified && !protoExact ? (
        <WorldAtlasTabletSidebar
          worldProfileId={worldProfileId}
          editingAllowed={editingAllowed}
          effectivePlayerView={effectivePlayerView}
          sagaPublicId={sagaPublicId}
          activeMapId={editor.activeMapId}
          hierarchyList={hierarchyList}
          onOpenMap={(mapId) => editor.setActiveMapId(mapId)}
          onCreateDetailMap={editingAllowed ? handleCreateDetailMap : undefined}
          onCreatedNode={(info) => {
            setPlaceNavTick((n) => n + 1);
            if (info.targetMapId) editor.setActiveMapId(info.targetMapId);
          }}
        />
      ) : null}

      {webglActionError ? (
        <p className="mx-3 mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert" data-webgl-nav-action-error>
          {webglActionError}
        </p>
      ) : null}

      <WebglNavTreeActionHost
        worldProfileId={worldProfileId}
        canEdit={editingAllowed}
        places={worldPlaces}
        createRequest={webglCreateRequest}
        onCloseCreate={() => setWebglCreateRequest(null)}
        onCreated={(info) => {
          setWebglCreateRequest(null);
          setPlaceNavTick((t) => t + 1);
          setActivePlaceId(info.targetPlaceId);
          if (info.targetMapId) editor.setActiveMapId(info.targetMapId);
        }}
        archivePlaceId={webglArchivePlaceId}
        onCloseArchive={() => setWebglArchivePlaceId(null)}
        onArchived={() => {
          setPlaceNavTick((t) => t + 1);
          if (activePlaceId === webglArchivePlaceId) setActivePlaceId(null);
        }}
        reparentPlaceId={webglReparentPlaceId}
        onCloseReparent={() => setWebglReparentPlaceId(null)}
        onReparented={() => setPlaceNavTick((t) => t + 1)}
      />

      {editingAllowed && !effectivePlayerView && editor.collabConflict ? (
        <AtlasCollabConflictDialog
          serverRevision={editor.collabConflict.serverMap.revision}
          localBaseRevision={editor.collabConflict.localBaseRevision}
          mergeResult={editor.collabConflict.mergeResult}
          saving={editor.saving}
          onResolve={(choices) => void editor.resolveCollabConflict(choices)}
          onReloadServer={() => void editor.reloadFromCollabConflict()}
        />
      ) : null}

      {editingAllowed && goldenRootEligible ? (
        <AtlasGoldenResetDialog
          open={goldenResetOpen}
          busy={editor.saving}
          onOpenChange={setGoldenResetOpen}
          onConfirm={runGoldenReset}
        />
      ) : null}

      {goldenResetNote ? (
        <p className="mx-3 mb-2 rounded-md border border-amber-500/40 bg-card/95 px-3 py-2 text-sm text-foreground" role="status" data-atlas-golden-reset-note>
          {goldenResetNote}
        </p>
      ) : null}
    </div>
  );
}
