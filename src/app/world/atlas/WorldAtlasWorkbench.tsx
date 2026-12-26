/**
 * WorldAtlasWorkbench — shared Library + Saga atlas workstation (#702).
 * Location: src/app/world/atlas/WorldAtlasWorkbench.tsx
 *
 * Default: Unified Canvas multi-scale editor (prototype-style shell).
 * Legacy tiles keep tile editor. Place authoring via world_places RPC.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  CircleNotch,
  MapTrifold as MapIcon,
} from '@phosphor-icons/react';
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
  tryNodeKindFromPlaceKind,
  type WorldNodeKind,
} from '../../../domains/world/hierarchy';
import {
  TERRA_CONA_CAPITAL_NAMES,
  TERRA_CONA_REALM_NAMES,
  isTerraConaBasemapUrl,
  parseAtlasGeneratorLabels,
} from '../../../domains/world/auenwelt';
import {
  HIERARCHY_NAV_BACK_DE,
  LOD_TRANSITION_BUSY_DE,
  UNLOCATED_DRILL_BLOCKED_DE,
  UNLOCATED_MAP_HINT_DE,
  buildAtlasMapPins,
  buildAtlasWorldPins,
  buildSpatialWorldFromMapSources,
  canRedoSpatialWorld,
  canUndoSpatialWorld,
  createAtlasHierarchyNavState,
  defaultAtlasNavCameraView,
  emptySpatialWorldHistory,
  enterChildMap,
  executeSpatialWorldOperation,
  extractMapCalibrationMetersPerUnit,
  extractMapFrameFromGeneratorMeta,
  isDornhainGoldenRootMap,
  lodBandFromBreadcrumbDepth,
  navigateBack,
  navigateToAncestor,
  redactUnifiedCanvasForParty,
  peekRestoredCamera,
  planPropagation,
  redoSpatialWorldOperation,
  atlasWorkstationSurfaceLabelDe,
  resolveAtlasWorkstationComposition,
  resolveAtlasWorkstationSurfaceState,
  undoSpatialWorldOperation,
  type AtlasHierarchyMapRef,
  type AtlasHierarchyNavState,
  type AtlasNavCameraView,
  type AtlasWorldCameraState,
  type DornhainGoldenResetMode,
  type SpatialEditIntent,
  type SpatialMapPersistSnapshot,
  type SpatialWorldModel,
  type SpatialWorldTransactionHistory,
  type UnifiedCanvasDoc,
  type WorldAtlasMapVm,
  type WorldOperationPlan,
} from '../../../domains/world/atlas';
import type {
  AtlasThreeWorldMapSource,
} from '../../../infrastructure/world/atlas-three';
import { useAdaptiveContentBand } from '../../../shared/ui/adaptive';
import { WorldMapEditorScreen } from '../map';
import { WorldPlacesPanel } from '../places/WorldPlacesPanel';
import { AtlasGoldenResetDialog } from './AtlasGoldenResetDialog';
import { useWorldAtlasEditor } from './useWorldAtlasEditor';
import { useWorldAtlasChildSceneMaps } from './useWorldAtlasChildSceneMaps';
import {
  createAtlasDetailMapForPlace,
  createAtlasPlaceFromCanvas,
  useWorldAtlasPlaceNav,
  useWorldAtlasReferenceImageUrl,
} from './useWorldAtlasPlaceNav';
import {
  buildSpatialWorldSourceInputs,
  captureWorldAtlasMapSnapshots,
  buildChildLocateFrame,
  prepareSpatialMapMutations,
  rollbackCommittedSpatialMaps,
} from './worldAtlasSpatialHelpers';
import { useWorldAtlasTerraConaBuildings } from './useWorldAtlasTerraConaBuildings';
import {
  WorldAtlasHierarchyList,
  WorldAtlasMetaPanel,
  WorldAtlasProtoActions,
  WorldAtlasWorkbenchHeader,
} from './WorldAtlasWorkbenchChrome';
import { UnifiedAtlasEditor, type AtlasSpatialContainmentAdapter } from './unified';
import {
  WebglNavTreeActionHost,
  type WebglNavCreateRequest,
} from './WebglNavTreeActionHost';
import { API_AUTH_REQUIRED_DE } from '../../../lib/authenticatedUser';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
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
  const sagaReady =
    typeof sagaPublicId === 'string' && sagaPublicId.trim().length > 0;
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
  /** Once true, do not re-force Draufsicht if the user later picks 3D. */
  /** ATL2-G03 — WebGL mount failure → surface webgl-fallback + force Draufsicht. */
  const [webglMountFailed, setWebglMountFailed] = useState(false);
  const [webglCreateRequest, setWebglCreateRequest] = useState<WebglNavCreateRequest | null>(
    null,
  );
  const [webglArchivePlaceId, setWebglArchivePlaceId] = useState<string | null>(null);
  const [webglReparentPlaceId, setWebglReparentPlaceId] = useState<string | null>(null);
  const [webglActionError, setWebglActionError] = useState<string | null>(null);
  const [goldenResetOpen, setGoldenResetOpen] = useState(false);
  const [goldenResetNote, setGoldenResetNote] = useState<string | null>(null);
  /** Parent-map locate session for an unlocated child primary map (Steps 3+4). */
  const [locateSession, setLocateSession] = useState<{
    readonly childMapId: string;
    readonly childPlaceId: string | null;
    readonly childTitle: string;
    readonly returnMapId: string;
  } | null>(null);
  /** ATL2-E03: per-map camera snapshots + pending fly-to. */
  const [hierarchyNav, setHierarchyNav] = useState<AtlasHierarchyNavState | null>(null);
  const [hierarchyNavNotice, setHierarchyNavNotice] = useState<string | null>(null);
  const liveNavCameraRef = useRef<AtlasNavCameraView>(defaultAtlasNavCameraView());
  /** After parent-space fly-to completes, commit the child nav state. */
  const pendingAfterFlyRef = useRef<{
    readonly state: AtlasHierarchyNavState;
    readonly noticeDe: string | null;
  } | null>(null);
  /** Saved world camera snapshot before explicitly opening a child map for editing (Journey 4). */
  const savedWorldReturnRef = useRef<{
    readonly camera: AtlasWorldCameraState;
    readonly focusedMapId: string | null;
    readonly focusedPlaceId: string | null;
  } | null>(null);
  const [pendingWorldRestore, setPendingWorldRestore] = useState<{
    readonly camera: AtlasWorldCameraState;
    readonly focusedMapId: string | null;
    readonly focusedPlaceId: string | null;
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
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Unified Atlas mandate: 3D-first play path. Basemap/Draufsicht remains optional authoring —
  // do not auto-force 2D when a cartographic basemap URL is present (Terra Cona / Azgaar).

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

  const hierarchyMapRefs: readonly AtlasHierarchyMapRef[] = useMemo(
    () =>
      editor.summaries.map((s) => ({
        id: s.id,
        title: s.title,
        parentMapId: s.parentMapId,
      })),
    [editor.summaries],
  );

  /** ATL2-E04: semantic LOD band from active breadcrumb depth. */
  const hierarchyLodBand = useMemo(() => {
    const depth = Math.max(1, editor.breadcrumb.length || 1);
    return lodBandFromBreadcrumbDepth(depth);
  }, [editor.breadcrumb.length]);

  useEffect(() => {
    const id = editor.activeMapId?.trim();
    if (!id) {
      setHierarchyNav(null);
      return;
    }
    setHierarchyNav((prev) => {
      if (prev && prev.activeMapId === id) return prev;
      if (prev && prev.snapshots[id]) {
        return { ...prev, activeMapId: id, pendingFocus: prev.pendingFocus?.mapId === id ? prev.pendingFocus : null };
      }
      return createAtlasHierarchyNavState(id, liveNavCameraRef.current);
    });
  }, [editor.activeMapId]);

  const worldPrimaryMapId = useMemo(() => {
    const worldSummary = editor.summaries.find((s) => s.kind === 'world');
    return worldSummary?.id ?? editor.summaries[0]?.id ?? null;
  }, [editor.summaries]);
  const rawTerraConaBasemapUrl =
    typeof editor.map?.generatorMeta?.basemapPublicUrl === 'string'
      ? editor.map.generatorMeta.basemapPublicUrl
      : null;
  const terraConaBasemapUrl = rawTerraConaBasemapUrl?.startsWith('/auenwelt/')
    ? rawTerraConaBasemapUrl.replace(/^\/auenwelt\//, '/terra-cona/')
    : rawTerraConaBasemapUrl;
  const terraConaActive =
    isTerraConaBasemapUrl(terraConaBasemapUrl) || editor.map?.generatorMeta?.auenwelt === true;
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

  const openMapWithHierarchy = useCallback(
    (nextMapId: string, mode: 'child' | 'ancestor' | 'raw') => {
      if (virtualBuildingMetaRef.current) {
        clearVirtualBuilding();
      }
      const camera = liveNavCameraRef.current;
      const base =
        hierarchyNav ??
        createAtlasHierarchyNavState(editor.activeMapId ?? nextMapId, camera);
      if (mode === 'raw' || !editor.activeMapId) {
        if (!editor.setActiveMapId(nextMapId)) return;
        setHierarchyNav(createAtlasHierarchyNavState(nextMapId, camera));
        setHierarchyNavNotice(null);
        pendingAfterFlyRef.current = null;
        return;
      }
      if (mode === 'ancestor') {
        const result = navigateToAncestor({
          state: base,
          maps: hierarchyMapRefs,
          targetMapId: nextMapId,
          currentCamera: camera,
        });
        if (result.ok === false) {
          setHierarchyNavNotice(result.reasonDe);
          return;
        }
        if (!editor.setActiveMapId(result.state.activeMapId)) return;
        setHierarchyNav(result.state);
        setHierarchyNavNotice(null);
        pendingAfterFlyRef.current = null;
        return;
      }
      const parentId = editor.activeMapId;
      const childSummary = editor.summaries.find((s) => s.id === nextMapId);
      const childParentMapId = childSummary?.parentMapId ?? null;
      const childFrame = buildChildLocateFrame({ parentId, nextMapId, childParentMapId, placeNav });
      const result = enterChildMap({
        state: base,
        childMapId: nextMapId,
        parentCamera: camera,
        childFrame,
        childParentMapId,
        allowUnlocatedOpen: true,
      });
      if (result.ok === false) {
        setHierarchyNavNotice(result.reasonDe);
        return;
      }
      // ATL2-E04: prefetch located children (getMap + soft cache) before/alongside switch.
      void editor.prefetchChildMap({
        childMapId: nextMapId,
        childFrame,
        contentFingerprint: nextMapId,
      });
      // Parent-space fly-to on the current map, then switch (Codex P1).
      if (result.parentFlyTo && atlasSurfaceMode === '2d') {
        pendingAfterFlyRef.current = {
          state: result.state,
          noticeDe: result.noticeDe,
        };
        setHierarchyNav({
          activeMapId: parentId,
          snapshots: result.state.snapshots,
          pendingFocus: { mapId: parentId, ...result.parentFlyTo },
        });
        setHierarchyNavNotice(null);
        return;
      }
      if (!editor.setActiveMapId(result.state.activeMapId)) return;
      setHierarchyNav(result.state);
      setHierarchyNavNotice(result.noticeDe);
      pendingAfterFlyRef.current = null;
    },
    [
      hierarchyNav,
      hierarchyMapRefs,
      placeNav,
      editor.activeMapId,
      editor.summaries,
      editor.setActiveMapId,
      editor.prefetchChildMap,
      atlasSurfaceMode,
    ],
  );

  // ATL2-E04: keep lodSession in `transitioning` until fade completes (Codex P2).
  useEffect(() => {
    if (editor.lodSession.phase !== 'transitioning') return;
    const generation = editor.lodSession.generation;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ms = reduced ? 0 : 280;
    const timer = window.setTimeout(() => {
      editor.finishLodTransition(generation);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [
    editor.lodSession.phase,
    editor.lodSession.generation,
    editor.finishLodTransition,
  ]);

  const hierarchyBack = useCallback(() => {
    const base =
      hierarchyNav ??
      (editor.activeMapId
        ? createAtlasHierarchyNavState(editor.activeMapId, liveNavCameraRef.current)
        : null);
    if (!base) return;
    const result = navigateBack({
      state: base,
      maps: hierarchyMapRefs,
      currentCamera: liveNavCameraRef.current,
    });
    if (result.ok === false) {
      setHierarchyNavNotice(result.reasonDe);
      return;
    }
    if (!editor.setActiveMapId(result.state.activeMapId)) return;
    setHierarchyNav(result.state);
    setHierarchyNavNotice(null);
    pendingAfterFlyRef.current = null;
  }, [hierarchyNav, hierarchyMapRefs, editor.activeMapId, editor.setActiveMapId]);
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

  // SWS-04: Hydrate located child maps for Multi-Map World-Space rendering and keep them warm
  // across temporary single-map child edits so "Zurück zur Welt" renders the shared World Scene Graph
  // on Frame 1 with zero refetch delay and zero ocean flash.
  const [childMapVms, setChildMapVms] = useState<readonly WorldAtlasMapVm[]>([]);
  const worldRootSummaryId = useMemo(
    () =>
      editor.summaries.find(
        (s) => s.parentMapId === null && (s.kind === 'world' || s.kind === 'legacy_tiles'),
      )?.id ??
      editor.summaries.find((s) => s.parentMapId === null)?.id ??
      null,
    [editor.summaries],
  );
  const childSummaryKey = useMemo(
    () =>
      worldRootSummaryId
        ? editor.summaries
          .filter((s) => s.id !== worldRootSummaryId)
          .map((s) => `${s.id}:${s.revision}`)
          .sort()
          .join('|')
        : '',
    [worldRootSummaryId, editor.summaries],
  );
  const childMapVmsRef = useRef<readonly WorldAtlasMapVm[]>(childMapVms);
  const spatialPersistInFlightRef = useRef(false);
  if (!spatialPersistInFlightRef.current) {
    childMapVmsRef.current = childMapVms;
  }
  const { editorCanvasDocLatestRef, rootDocSyncVersion, worldSceneGraph } =
    useWorldAtlasChildSceneMaps({
      worldProfileId,
      effectivePlayerView,
      sagaPublicId,
      isListScopeSynced: editor.isListScopeSynced,
      worldRootSummaryId,
      childSummaryKey,
      summaries: editor.summaries,
      activeMap: editor.map,
      contentEpoch: editor.contentEpoch,
      canvasDoc: editor.canvasDoc,
      childMapVms,
      setChildMapVms,
      childMapVmsRef,
      worldPlaces,
      worldLinks,
    });

  const activeMapPins = useMemo(() => {
    const pins =
      worldSceneGraph && editor.map?.parentMapId === null
        ? buildAtlasWorldPins({
            maps: worldSceneGraph.maps,
            places: worldPlaces,
            links: worldLinks,
            rootMapId: editor.map.id,
          })
        : buildAtlasMapPins({ mapId: editor.activeMapId, places: worldPlaces, links: worldLinks });
    if (!terraConaActive || editor.map?.parentMapId !== null) return pins;
    return pins.filter(
      (pin) =>
        pin.kind === 'continent' ||
        pin.kind === 'country' ||
        TERRA_CONA_CAPITAL_NAMES.has(pin.label) ||
        TERRA_CONA_REALM_NAMES.has(pin.label),
    );
  }, [editor.activeMapId, editor.map?.id, editor.map?.parentMapId, terraConaActive, worldLinks, worldPlaces, worldSceneGraph]);

  // SCM-04: Minimal Multi-Map Commit Adapter (rules live strictly in `src/domains/world/atlas/`).
  const [spatialWorld, setSpatialWorld] = useState<SpatialWorldModel | null>(null);
  const [spatialHistory, setSpatialHistory] = useState<SpatialWorldTransactionHistory>(() =>
    emptySpatialWorldHistory(),
  );
  const spatialWorldRef = useRef<SpatialWorldModel | null>(spatialWorld);
  spatialWorldRef.current = spatialWorld;
  const spatialHistoryRef = useRef<SpatialWorldTransactionHistory>(spatialHistory);
  spatialHistoryRef.current = spatialHistory;
  const spatialHydrationStateRef = useRef<{
    rootId: string;
    rootRevision: number;
    rootDoc: UnifiedCanvasDoc;
    children: readonly WorldAtlasMapVm[];
  } | null>(null);
  const editorMapRef = useRef<WorldAtlasMapVm | null>(editor.map);
  editorMapRef.current = editor.map;
  const editorCanvasDocRef = useRef<UnifiedCanvasDoc>(editor.canvasDoc);
  editorCanvasDocRef.current = editor.canvasDoc;
  const persistChainRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!editor.map || editor.map.parentMapId !== null || childMapVms.length === 0) {
      spatialHydrationStateRef.current = null;
      setSpatialWorld(null);
      return;
    }
    if (spatialPersistInFlightRef.current && spatialWorldRef.current !== null) {
      return;
    }
    const prevHydrated = spatialHydrationStateRef.current;
    const childrenMatch =
      prevHydrated !== null &&
      prevHydrated.children.length === childMapVms.length &&
      prevHydrated.children.every((prevVm, idx) => {
        const curVm = childMapVms[idx];
        return (
          curVm !== undefined &&
          prevVm.id === curVm.id &&
          prevVm.revision === curVm.revision &&
          prevVm.updatedAt === curVm.updatedAt
        );
      });
    const currentRootDoc = editorCanvasDocLatestRef.current;
    if (
      prevHydrated !== null &&
      spatialWorldRef.current !== null &&
      prevHydrated.rootId === editor.map.id &&
      prevHydrated.rootRevision === editor.map.revision &&
      prevHydrated.rootDoc === currentRootDoc &&
      childrenMatch
    ) {
      return;
    }
    const inputs = buildSpatialWorldSourceInputs({
      rootMap: editor.map,
      rootTitle: title,
      rootDoc: currentRootDoc,
      childMapVms,
      worldPlaces,
      worldLinks,
    });
    const built = buildSpatialWorldFromMapSources(inputs);
    if (built) {
      spatialHydrationStateRef.current = {
        rootId: editor.map.id,
        rootRevision: editor.map.revision,
        rootDoc: editorCanvasDocLatestRef.current,
        children: childMapVms,
      };
      setSpatialWorld(built);
      setSpatialHistory(emptySpatialWorldHistory());
    }
  }, [childMapVms, editor.map, rootDocSyncVersion, title, worldLinks, worldPlaces]);

  const captureMapSnapshots = useCallback(
    (mapIds: readonly string[]): Readonly<Record<string, SpatialMapPersistSnapshot>> =>
      captureWorldAtlasMapSnapshots({
        rootMap: editorMapRef.current,
        rootDoc: editorCanvasDocRef.current,
        childMapVms: childMapVmsRef.current,
        mapIds,
      }),
    [],
  );

  const persistProjectedMapUpdates = useCallback(
    async (
      nextWorld: SpatialWorldModel,
      plan: WorldOperationPlan,
      explicitSnapshots?: Readonly<Record<string, SpatialMapPersistSnapshot>>,
    ): Promise<{ readonly ok: true } | { readonly ok: false; readonly reasonDe: string }> => {
      const rootMap = editorMapRef.current;
      if (!rootMap) return { ok: true };
      const prevRootVm = rootMap;
      const prevRootDoc = editorCanvasDocRef.current;
      const prevChildren = childMapVmsRef.current;

      const { nextRootDoc, updatedChildMap, prepared } = prepareSpatialMapMutations({
        rootMap,
        prevRootDoc,
        prevChildren,
        nextWorld,
        plan,
        explicitSnapshots,
      });
      if (nextRootDoc !== prevRootDoc) {
        editorCanvasDocRef.current = nextRootDoc;
        editor.updateCanvasDoc(nextRootDoc);
      }

      // Sync ref before async HTTP persistence so rapid back-to-back Undo/Redo captures the latest doc/anchor
      let activeChildren = prevChildren;
      if (updatedChildMap.size > 0) {
        activeChildren = prevChildren.map((vm) => updatedChildMap.get(vm.id) ?? vm);
        childMapVmsRef.current = activeChildren;
        setChildMapVms(activeChildren);
      }
      // Keep spatialHistory intact across our own optimistic root/child update.
      spatialHydrationStateRef.current = {
        rootId: prevRootVm.id,
        rootRevision: prevRootVm.revision,
        rootDoc: nextRootDoc,
        children: activeChildren,
      };

      if (editingAllowed && isHostLibraryEnabled()) {
        spatialPersistInFlightRef.current = true;
        const committed: Array<{
          readonly mapId: string;
          readonly prevVm: WorldAtlasMapVm;
          readonly savedVm: WorldAtlasMapVm;
        }> = [];
        let latestRootVm = prevRootVm;
        const savedChildMap = new Map<string, WorldAtlasMapVm>(updatedChildMap);
        try {
          for (const item of prepared) {
            const saved = await editor.persistMapMeta(item.vm, item.nextMeta, item.nextBounds);
            committed.push({ mapId: item.mapId, prevVm: item.vm, savedVm: saved });
            if (item.mapId === rootMap.id) {
              latestRootVm = saved;
              editorMapRef.current = saved;
            } else {
              savedChildMap.set(item.mapId, saved);
              childMapVmsRef.current = prevChildren.map((vm) => savedChildMap.get(vm.id) ?? vm);
            }
            spatialHydrationStateRef.current = {
              rootId: latestRootVm.id,
              rootRevision: latestRootVm.revision,
              rootDoc: nextRootDoc,
              children: childMapVmsRef.current,
            };
          }
          let finalChildren = activeChildren;
          if (savedChildMap.size > 0) {
            finalChildren = prevChildren.map((vm) => savedChildMap.get(vm.id) ?? vm);
            childMapVmsRef.current = finalChildren;
            setChildMapVms(finalChildren);
          }
          spatialHydrationStateRef.current = {
            rootId: latestRootVm.id,
            rootRevision: latestRootVm.revision,
            rootDoc: nextRootDoc,
            children: finalChildren,
          };
          return { ok: true };
        } catch (err) {
          console.warn('[atlas] SCM multi-map upsert failed — rolling back transaction:', err);
          const { restoredById, rollbackFailed } = await rollbackCommittedSpatialMaps({
            committed,
            rootMapId: rootMap.id,
            persistMapMeta: editor.persistMapMeta,
            onRootRestored: (restored) => {
              editorMapRef.current = restored;
            },
          });
          // Restore local root & child state to pre-operation snapshots (with updated server revisions),
          // preserving any concurrent user canvas edit made while the failed SCM save was in flight.
          const restoredRoot = restoredById.get(rootMap.id) ?? prevRootVm;
          editorMapRef.current = restoredRoot;
          const latestRootDoc = editor.getLatestCanvasDoc();
          const userEditedRootDuringScm = latestRootDoc !== nextRootDoc;
          if (nextRootDoc !== prevRootDoc && !userEditedRootDuringScm) {
            editorCanvasDocRef.current = prevRootDoc;
            editor.syncCanvasDocSilently(prevRootDoc);
          }
          const restoredChildren = prevChildren.map((vm) => restoredById.get(vm.id) ?? vm);
          childMapVmsRef.current = restoredChildren;
          setChildMapVms(restoredChildren);
          if (rollbackFailed) {
            spatialHydrationStateRef.current = null;
            void editor.reloadActiveMap();
          } else if (userEditedRootDuringScm) {
            spatialHydrationStateRef.current = null;
          } else {
            spatialHydrationStateRef.current = {
              rootId: restoredRoot.id,
              rootRevision: restoredRoot.revision,
              rootDoc: prevRootDoc,
              children: restoredChildren,
            };
          }
          const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
          return {
            ok: false,
            reasonDe: rollbackFailed
              ? `Mehrkarten-Speicherung fehlgeschlagen und Rücksetzung unvollständig${detail}. Karte wird neu geladen.`
              : `Mehrkarten-Speicherung fehlgeschlagen — alle Änderungen wurden zurückgesetzt${detail}.`,
          };
        } finally {
          spatialPersistInFlightRef.current = false;
        }
      }
      return { ok: true };
    },
    [editingAllowed, editor],
  );

  const enqueuePersist = useCallback(
    <T,>(task: () => Promise<T>): Promise<T> => {
      // Share the editor single-writer FIFO so autosave never overlaps SCM upserts.
      const next = editor.runSerializedPersist(task);
      persistChainRef.current = next;
      return next;
    },
    [editor],
  );

  const spatialContainment: AtlasSpatialContainmentAdapter | null = useMemo(() => {
    if (!spatialWorld) return null;
    return {
      world: spatialWorld,
      canUndo: canUndoSpatialWorld(spatialHistory),
      canRedo: canRedoSpatialWorld(spatialHistory),
      planIntent: (intent: SpatialEditIntent) =>
        planPropagation(spatialWorldRef.current ?? spatialWorld, intent),
      // All SCM mutations apply against the *current* world/history inside the shared
      // editor FIFO (no pre-queue content/history snapshot). Prior FIFO ops naturally
      // compose; executeSpatialWorldOperation / undo / redo fail closed if inapplicable.
      commitPlan: async (plan: WorldOperationPlan) => {
        return enqueuePersist(async () => {
          const curWorld = spatialWorldRef.current ?? spatialWorld;
          const curHistory = spatialHistoryRef.current;
          const preSnapshots = captureMapSnapshots(plan.affectedMapIds);
          const exec = executeSpatialWorldOperation(curWorld, curHistory, plan, preSnapshots);
          if (!exec.ok) return exec;
          const rollbackWorld = curWorld;
          const rollbackHistory = curHistory;
          spatialWorldRef.current = exec.world;
          spatialHistoryRef.current = exec.history;
          setSpatialWorld(exec.world);
          setSpatialHistory(exec.history);
          const persistRes = await persistProjectedMapUpdates(exec.world, plan);
          if ('reasonDe' in persistRes) {
            spatialWorldRef.current = rollbackWorld;
            spatialHistoryRef.current = rollbackHistory;
            setSpatialWorld(rollbackWorld);
            setSpatialHistory(rollbackHistory);
            return {
              ok: false as const,
              world: rollbackWorld,
              history: rollbackHistory,
              code: 'persist_failed' as const,
              violations: [],
              reasonDe: persistRes.reasonDe,
            };
          }
          return exec;
        });
      },
      undo: async () => {
        return enqueuePersist(async () => {
          const curWorld = spatialWorldRef.current ?? spatialWorld;
          const curHist = spatialHistoryRef.current;
          const lastEntry = curHist.past[curHist.past.length - 1];
          if (!lastEntry) return false;
          const currentSnapshots = captureMapSnapshots(lastEntry.affectedMapIds);
          const undone = undoSpatialWorldOperation(curWorld, curHist, currentSnapshots);
          if (!undone) return false;
          spatialWorldRef.current = undone.world;
          spatialHistoryRef.current = undone.history;
          setSpatialWorld(undone.world);
          setSpatialHistory(undone.history);
          const persistRes = await persistProjectedMapUpdates(
            undone.world,
            undone.plan,
            undone.mapSnapshots,
          );
          if (!persistRes.ok) {
            spatialWorldRef.current = curWorld;
            spatialHistoryRef.current = curHist;
            setSpatialWorld(curWorld);
            setSpatialHistory(curHist);
            return false;
          }
          return true;
        });
      },
      redo: async () => {
        return enqueuePersist(async () => {
          const curWorld = spatialWorldRef.current ?? spatialWorld;
          const curHist = spatialHistoryRef.current;
          const nextEntry = curHist.future[curHist.future.length - 1];
          if (!nextEntry) return false;
          const currentSnapshots = captureMapSnapshots(nextEntry.affectedMapIds);
          const redone = redoSpatialWorldOperation(curWorld, curHist, currentSnapshots);
          if (!redone) return false;
          spatialWorldRef.current = redone.world;
          spatialHistoryRef.current = redone.history;
          setSpatialWorld(redone.world);
          setSpatialHistory(redone.history);
          const persistRes = await persistProjectedMapUpdates(
            redone.world,
            redone.plan,
            redone.mapSnapshots,
          );
          if (!persistRes.ok) {
            spatialWorldRef.current = curWorld;
            spatialHistoryRef.current = curHist;
            setSpatialWorld(curWorld);
            setSpatialHistory(curHist);
            return false;
          }
          return true;
        });
      },
    };
  }, [
    captureMapSnapshots,
    enqueuePersist,
    persistProjectedMapUpdates,
    spatialHistory,
    spatialWorld,
  ]);
  /**
   * Boot: map not ready yet — ocean placeholder, no prototype title/rail chrome.
   * loading starts true when worldProfileId is set (see useWorldAtlasEditor) so the first
   * React commit never paints non-protoExact chrome before useEffect runs.
   */
  const atlasBooting =
    !editor.map &&
    !editor.error &&
    Boolean(worldProfileId.trim()) &&
    (editor.loading || editor.summaries.length > 0);
  const layoutExact = protoExact || atlasBooting;
  /** ATL2-G03 — adaptive surface state for aria/live + band chrome. */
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
    [
      atlasBooting,
      editor.error,
      editor.loading,
      editor.summaries.length,
      mapUnlocated,
      webglMountFailed,
      reducedMotion,
    ],
  );
  const workstationSurfaceLabelDe = atlasWorkstationSurfaceLabelDe(workstationSurfaceState);

  const handleRequestEditMap = useCallback(
    (payload: {
      readonly mapId: string;
      readonly placeId: string | null;
      readonly worldCamera: AtlasWorldCameraState | null;
      readonly focusedMapId: string | null;
    }) => {
      if (editor.map?.parentMapId === null && payload.worldCamera) {
        savedWorldReturnRef.current = {
          camera: payload.worldCamera,
          focusedMapId: payload.focusedMapId ?? payload.mapId,
          focusedPlaceId: payload.placeId,
        };
      }
      if (payload.placeId) {
        setActivePlaceId(payload.placeId);
      }
      const crumb = editor.breadcrumb.some((c) => c.id === payload.mapId);
      const summary = editor.summaries.find((s) => s.id === payload.mapId);
      const isDirect = !!editor.activeMapId && summary?.parentMapId === editor.activeMapId;
      openMapWithHierarchy(payload.mapId, crumb ? 'ancestor' : isDirect ? 'child' : 'raw');
    },
    [editor.activeMapId, editor.breadcrumb, editor.map?.parentMapId, editor.summaries, openMapWithHierarchy],
  );

  const handleReturnToWorldFromEdit = useCallback(() => {
    if (!worldPrimaryMapId) return;
    const saved = savedWorldReturnRef.current;
    savedWorldReturnRef.current = null;
    if (saved) {
      setPendingWorldRestore(saved);
    }
    setActivePlaceId(saved?.focusedPlaceId ?? null);
    if (editor.activeMapId !== worldPrimaryMapId) {
      openMapWithHierarchy(worldPrimaryMapId, 'ancestor');
    }
  }, [editor.activeMapId, openMapWithHierarchy, worldPrimaryMapId]);

  const webglNavTree = useMemo(
    () =>
      buildAtlasWebglNavTree({
        worldProfileId,
        worldLabel: title,
        worldPrimaryMapId,
        places: worldPlaces,
        links: worldLinks,
        status: placeNavStatus,
        errorMessage: placeNavError,
      }),
    [
      worldProfileId,
      title,
      worldPrimaryMapId,
      worldPlaces,
      worldLinks,
      placeNavStatus,
      placeNavError,
    ],
  );

  const activeMapMetersPerUnit = useMemo(
    () => extractMapCalibrationMetersPerUnit(editor.map?.generatorMeta),
    [editor.map?.generatorMeta],
  );

  const {
    virtualBuilding,
    virtualBuildingMetaRef,
    virtualSaveError,
    clearVirtualBuilding,
    persistedBuildingKeys,
    persistedTerraConaSeedOffsets,
    pendingCityRestore,
    pendingBuildingRestore,
    handleRestoreTerraConaBuildingConsumed,
    handleEnterTerraConaBuilding,
    persistVirtualBuilding,
    handleVirtualBuildingDocChange,
    isPersistedBuildingActive,
    activeTerraConaBackHandler,
    handleReforgePersistedTerraConaBuilding,
    unifiedEditorInstanceKey,
  } = useWorldAtlasTerraConaBuildings({
    worldProfileId,
    editingAllowed,
    effectivePlayerView,
    editor,
    childMapVms,
    setChildMapVms,
    worldPrimaryMapId,
    liveNavCameraRef,
  });
  const effectiveHierarchyLodBand =
    virtualBuilding || isPersistedBuildingActive || activeMapScale === 'interior'
      ? 'room'
      : hierarchyLodBand;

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
    // Evaluate immediately so ATLAS_AUTOSAVE_MAX_PENDING_OPS can fire mid-gesture.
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

  // 3D floats these over the canvas; the Draufsicht shows them in its surface bar (left rail).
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
      className={`@container/main relative flex h-full min-h-0 w-full min-w-0 flex-col pt-[max(0px,env(safe-area-inset-top))] ${layoutExact ? 'gap-0' : 'gap-3'
        }`}
      data-world-atlas-workbench
      data-atlas-surface-class="workstation"
      data-atlas-content-band={contentBand}
      data-atlas-reduced-phone={
        workstationComposition.reducedPhoneComposition ? 'true' : undefined
      }
      data-atlas-use-sheets={workstationComposition.useSheetsForChrome ? 'true' : undefined}
      data-atlas-booting={atlasBooting ? 'true' : undefined}
      data-atlas-controlled-store={protoExact ? 'true' : undefined}
      data-atlas-surface-state={workstationSurfaceState}
      data-atlas-reduced-motion={reducedMotion ? 'true' : undefined}
    >
      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        data-atlas-surface-live
      >
        {workstationSurfaceLabelDe}
      </p>
      {/* Skip title/rail chrome while booting — avoids <1s menu flash before 3D map. */}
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
              {editor.saving ? (
                <CircleNotch className="size-4 animate-spin" aria-hidden />
              ) : (
                'Erneut speichern'
              )}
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

      {editor.error ? (
        <div
          className="space-y-2 rounded-lg border border-destructive bg-destructive/10 p-3"
          role="alert"
        >
          <p className="text-sm text-destructive">{editor.error}</p>
          {!isHostLibraryEnabled() &&
            (editor.error === API_AUTH_REQUIRED_DE || editor.error.includes('API-Anmeldung')) ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-api-reconnect
              disabled={editor.loading}
              onClick={() => {
                void editor.reloadList();
              }}
            >
              {editor.loading ? (
                <CircleNotch className="size-4 animate-spin" aria-hidden />
              ) : null}
              API verbinden
            </Button>
          ) : null}
        </div>
      ) : null}

      {editor.breadcrumb.length > 1 ? (
        <nav
          className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"
          aria-label="Kartennavigation"
          data-world-atlas-breadcrumb
        >
          {editor.breadcrumb.map((crumb, index) => (
            <span key={crumb.id} className="inline-flex items-center gap-1">
              {index > 0 ? <CaretRight className="size-3.5 shrink-0" aria-hidden /> : null}
              <button
                type="button"
                className="min-h-11 rounded px-1 text-foreground underline-offset-2 hover:underline"
                onClick={() => openMapWithHierarchy(crumb.id, 'ancestor')}
              >
                {crumb.title}
              </button>
            </span>
          ))}
          <button
            type="button"
            className="ml-2 min-h-11 rounded border border-border px-2 text-foreground hover:border-accent"
            onClick={hierarchyBack}
            data-world-atlas-hierarchy-back
            aria-label={HIERARCHY_NAV_BACK_DE}
          >
            {HIERARCHY_NAV_BACK_DE}
          </button>
        </nav>
      ) : null}
      <span className="sr-only" data-world-atlas-lod-band={effectiveHierarchyLodBand}>
        {effectiveHierarchyLodBand}
      </span>
      {editor.lodSession.phase === 'loading' || editor.lodSession.phase === 'transitioning' ? (
        <p className="text-sm text-muted-foreground" data-world-atlas-lod-transition role="status">
          {LOD_TRANSITION_BUSY_DE}
        </p>
      ) : null}
      {editor.lodSession.phase === 'error' && editor.lodSession.errorDe ? (
        <p className="text-sm text-destructive" data-world-atlas-lod-error role="alert">
          {editor.lodSession.errorDe}
        </p>
      ) : null}
      {hierarchyNavNotice ? (
        <p className="text-sm text-muted-foreground" data-world-atlas-hierarchy-notice role="status">
          {hierarchyNavNotice}
        </p>
      ) : null}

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
          className={`relative min-w-0 overflow-hidden ${layoutExact ? 'min-h-0 h-full flex-1' : 'min-h-[24rem]'
            }`}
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
            <div className="flex h-full min-h-0 flex-col gap-2" data-world-atlas-legacy-tiles>
              <p className="text-sm text-muted-foreground">
                Legacy-Kachelkarte — bestehende Pins und Terrain bleiben erhalten. Für den Unified
                Atlas die Karte „Weltkarte (Unified)“ in der Hierarchie wählen.
              </p>
              <div className="min-h-0 flex-1 overflow-auto">
                {editingAllowed ? (
                  <WorldMapEditorScreen worldProfileId={worldProfileId} embedded />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Ansicht nur für Bearbeiter mit Kachel-Editor.
                  </p>
                )}
              </div>
            </div>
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
                // Allow concurrent root canvas edits during SCM persist; rollback preserves them
                // via getLatestCanvasDoc() !== nextRootDoc (Codex P1 / Kody High).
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
              locateSession={
                locateSession
                  ? { childTitle: locateSession.childTitle }
                  : null
              }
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
                if (payload.worldRoot) {
                  setActivePlaceId(null);
                } else {
                  setActivePlaceId(payload.placeId);
                }
                // Open primary map for authoring even when unlocated; LOD/hotspots stay gated (#752).
                if (payload.mapId) {
                  const crumb = editor.breadcrumb.some((c) => c.id === payload.mapId);
                  const summary = editor.summaries.find((s) => s.id === payload.mapId);
                  const isDirect =
                    !!editor.activeMapId &&
                    summary?.parentMapId === editor.activeMapId;
                  openMapWithHierarchy(
                    payload.mapId,
                    crumb ? 'ancestor' : isDirect ? 'child' : 'raw',
                  );
                }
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
                hierarchyNav?.pendingFocus &&
                  hierarchyNav.pendingFocus.mapId === editor.activeMapId
                  ? hierarchyNav.pendingFocus
                  : null
              }
              onNavPendingFocusConsumed={() => {
                setHierarchyNav((prev) =>
                  prev ? { ...prev, pendingFocus: null } : prev,
                );
                const pending = pendingAfterFlyRef.current;
                if (!pending) return;
                pendingAfterFlyRef.current = null;
                if (!editor.setActiveMapId(pending.state.activeMapId)) return;
                setHierarchyNav(pending.state);
                setHierarchyNavNotice(pending.noticeDe);
              }}
              onNavViewChange={(view) => {
                liveNavCameraRef.current = view;
                setHierarchyNav((prev) => {
                  if (!prev || !editor.activeMapId) return prev;
                  return {
                    ...prev,
                    snapshots: { ...prev.snapshots, [editor.activeMapId]: view },
                  };
                });
              }}
              onHierarchyBack={hierarchyBack}
              hierarchyLodBand={effectiveHierarchyLodBand}
              onWebglNavRename={
                editingAllowed
                  ? async ({ placeId, label }) => {
                    try {
                      setWebglActionError(null);
                      await worldPlaceService.renameNode({
                        worldProfileId,
                        placeId,
                        name: label,
                      });
                      setPlaceNavTick((t) => t + 1);
                    } catch (err) {
                      console.error('[atlas] rename from WebGL nav:', err);
                      setWebglActionError(
                        err instanceof Error ? err.message : 'Umbenennen fehlgeschlagen.',
                      );
                    }
                  }
                  : undefined
              }
              onWebglNavAdd={
                editingAllowed
                  ? ({ uiKind, parentId }) => {
                    const childKind = worldNodeKindFromWebglNavUiKind(uiKind);
                    if (!childKind) {
                      setWebglActionError('Dieser Typ kann hier nicht angelegt werden.');
                      return;
                    }
                    const worldRootId =
                      webglNavTree?.worldId ?? `world:${worldProfileId.trim()}`;
                    let parentPlaceId: string | null = null;
                    let parentKind: WorldNodeKind | null = null;
                    if (parentId && parentId !== worldRootId && parentId !== 'atlas') {
                      parentPlaceId = parentId;
                      parentKind =
                        tryNodeKindFromPlaceKind(
                          worldPlaces.find((p) => p.id === parentId)?.kind ?? '',
                        ) ?? null;
                    }
                    setWebglActionError(null);
                    setWebglCreateRequest({ childKind, parentPlaceId, parentKind });
                  }
                  : undefined
              }
              onWebglNavDuplicate={
                editingAllowed
                  ? ({ placeId }) => {
                    setWebglActionError(null);
                    void worldPlaceService
                      .duplicateNode({ worldProfileId, placeId, deep: false })
                      .then((result) => {
                        setPlaceNavTick((t) => t + 1);
                        const newPlaceId = String(result.targetPlaceId ?? result.placeId ?? '');
                        const newMapId =
                          result.targetMapId == null && result.primaryMapId == null
                            ? null
                            : String(result.targetMapId ?? result.primaryMapId);
                        if (newPlaceId) setActivePlaceId(newPlaceId);
                        if (newMapId) editor.setActiveMapId(newMapId);
                      })
                      .catch((err) => {
                        console.error('[atlas] duplicate from WebGL nav:', err);
                        setWebglActionError(
                          err instanceof Error ? err.message : 'Duplizieren fehlgeschlagen.',
                        );
                      });
                  }
                  : undefined
              }
              onWebglNavArchive={
                editingAllowed
                  ? ({ placeId }) => {
                    setWebglActionError(null);
                    setWebglArchivePlaceId(placeId);
                  }
                  : undefined
              }
              onWebglNavReparent={
                editingAllowed
                  ? ({ placeId }) => {
                    setWebglActionError(null);
                    setWebglReparentPlaceId(placeId);
                  }
                  : undefined
              }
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
                editor.activeMapId === pendingBuildingRestore.mapId &&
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
                <div
                  className="absolute left-3 top-3 z-[2] flex max-h-[min(75%,32rem)] flex-col gap-1 overflow-hidden rounded-lg border border-border bg-card/95 p-1 shadow"
                  data-unified-chrome
                  data-atlas-maps-rail
                  data-atlas-maps-expanded={mapsRailExpanded ? 'true' : 'false'}
                  role="navigation"
                  aria-label={placeNav.length > 0 ? 'Weltstruktur' : 'Karten'}
                >
                  <button
                    type="button"
                    className="flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md hover:bg-muted"
                    aria-expanded={mapsRailExpanded}
                    aria-controls="atlas-maps-rail-list"
                    data-atlas-maps-toggle
                    title={mapsRailExpanded ? 'Weltstruktur einklappen' : 'Weltstruktur ausklappen'}
                    onClick={() => setMapsRailExpanded((v) => !v)}
                  >
                    <MapIcon className="size-4" aria-hidden />
                    <CaretDown
                      className={`size-3.5 text-muted-foreground transition-transform duration-300 ease-in-out motion-reduce:transition-none ${mapsRailExpanded ? 'rotate-180' : 'rotate-0'
                        }`}
                      aria-hidden
                    />
                    <span className="sr-only">
                      {mapsRailExpanded ? 'Weltstruktur einklappen' : 'Weltstruktur ausklappen'}
                    </span>
                  </button>
                  <div
                    id="atlas-maps-rail-list"
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${mapsRailExpanded
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'pointer-events-none grid-rows-[0fr] opacity-0'
                      }`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div
                        className={`flex w-[11rem] flex-col gap-1 border-t border-border pt-1 transition-transform duration-300 ease-in-out motion-reduce:transition-none ${mapsRailExpanded ? 'translate-y-0' : '-translate-y-1'
                          }`}
                      >
                        <p className="px-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {placeNav.length > 0 ? 'Weltstruktur' : 'Karten'}
                        </p>
                        <ul
                          className="max-h-[min(60%,24rem)] space-y-0.5 overflow-auto"
                          data-world-atlas-hierarchy
                          data-atlas-weltstruktur={placeNav.length > 0 ? 'true' : 'false'}
                        >
                          {placeNav.length > 0
                            ? placeNav.map((item) => (
                              <li key={item.placeId}>
                                <button
                                  type="button"
                                  tabIndex={mapsRailExpanded ? 0 : -1}
                                  className={`flex min-h-11 w-full items-center rounded-md px-2 text-left text-xs font-semibold ${item.mapId && item.mapId === editor.activeMapId
                                    ? 'bg-primary text-primary-foreground'
                                    : 'hover:bg-muted'
                                    }`}
                                  data-atlas-place-nav={item.placeId}
                                  onClick={() => {
                                    if (item.mapId) {
                                      const crumb = editor.breadcrumb.some(
                                        (c) => c.id === item.mapId,
                                      );
                                      const summary = editor.summaries.find(
                                        (s) => s.id === item.mapId,
                                      );
                                      const isDirect =
                                        !!editor.activeMapId &&
                                        summary?.parentMapId === editor.activeMapId;
                                      openMapWithHierarchy(
                                        item.mapId,
                                        crumb ? 'ancestor' : isDirect ? 'child' : 'raw',
                                      );
                                      setMapsRailExpanded(false);
                                    }
                                  }}
                                >
                                  <span className="truncate">{item.name}</span>
                                  {!item.located ? (
                                    <span className="ml-1 shrink-0 text-[10px] font-normal opacity-80">
                                      unverortet
                                    </span>
                                  ) : null}
                                </button>
                              </li>
                            ))
                            : editor.summaries.map((item) => (
                              <li key={item.id}>
                                <button
                                  type="button"
                                  tabIndex={mapsRailExpanded ? 0 : -1}
                                  className={`flex min-h-11 w-full items-center rounded-md px-2 text-left text-xs font-semibold ${item.id === editor.activeMapId
                                    ? 'bg-primary text-primary-foreground'
                                    : 'hover:bg-muted'
                                    }`}
                                  onClick={() => {
                                    const crumb = editor.breadcrumb.some((c) => c.id === item.id);
                                    const isDirect =
                                      !!editor.activeMapId &&
                                      item.parentMapId === editor.activeMapId;
                                    openMapWithHierarchy(
                                      item.id,
                                      crumb ? 'ancestor' : isDirect ? 'child' : 'raw',
                                    );
                                    setMapsRailExpanded(false);
                                  }}
                                >
                                  <span className="truncate">{item.title}</span>
                                </button>
                              </li>
                            ))}
                          {placeNav.length === 0 && editor.summaries.length === 0 ? (
                            <li className="px-2 py-2 text-xs text-muted-foreground">Keine Karte.</li>
                          ) : null}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              }
              onCreatePlace={
                editingAllowed
                  ? async (input) => {
                    await handleCreatePlaceFromAtlas({
                      name: input.name,
                      placeKind: input.placeKind,
                      seedKey: input.seedKey,
                      x: input.x,
                      y: input.y,
                    });
                  }
                  : undefined
              }
            />
            </>
          ) : (
            <div className="flex h-full min-h-[24rem] flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted-foreground">
              {editor.map && !editor.isScopeSynced ? (
                <p role="status">Ansicht wird aktualisiert…</p>
              ) : effectivePlayerView && !editor.map && !editor.loading ? (
                <>
                  <p role="status" className="font-medium text-foreground">
                    Noch keine Karte für Spieler freigegeben.
                  </p>
                  <p className="max-w-md text-xs text-muted-foreground">
                    Gib in der GM-Ansicht mindestens einen Ort oder eine Karte für die Gruppe frei,
                    um die Spieleransicht in der Vorschau zu sehen.
                  </p>
                  {canEdit ? (
                    <Button
                      type="button"
                      className="min-h-11"
                      onClick={() => setGmPlayerPreview(false)}
                    >
                      Zurück zur GM-Ansicht
                    </Button>
                  ) : null}
                </>
              ) : (
                <p>Keine Karte ausgewählt.</p>
              )}
            </div>
          )}
        </section>

        <aside
          className={`min-h-0 space-y-4 overflow-auto rounded-lg border border-border p-3 ${protoExact
            ? 'hidden'
            : showUnified
              ? 'hidden @[64rem]:block'
              : 'hidden @[48rem]:block'
            }`}
        >
          {!showUnified ? (
            <>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Gespeicherte Karten
              </p>
              {hierarchyList}
            </>
          ) : null}
          <WorldPlacesPanel
            worldProfileId={worldProfileId}
            canEdit={editingAllowed}
            playerView={effectivePlayerView}
            sagaPublicId={sagaPublicId}
            activeMapId={editor.activeMapId}
            onOpenMap={(mapId) => editor.setActiveMapId(mapId)}
            onCreateDetailMap={editingAllowed ? handleCreateDetailMap : undefined}
            onCreatedNode={(info) => {
              setPlaceNavTick((n) => n + 1);
              if (info.targetMapId) editor.setActiveMapId(info.targetMapId);
            }}
          />
          {metaPanel}
        </aside>
      </div>

      {showUnified && !protoExact ? (
        <aside className="hidden rounded-lg border border-border p-2 @[48rem]:block @[64rem]:hidden">
          <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gespeicherte Karten</p>
          <p className="mb-2 px-2 text-[11px] text-muted-foreground">Persistierte DB-Karten (Demo-Eldoria ist nicht kanonisch).</p>
          {hierarchyList}
          <div className="mt-3 border-t border-border pt-2">
            <WorldPlacesPanel
              worldProfileId={worldProfileId}
              canEdit={editingAllowed}
              playerView={effectivePlayerView}
              sagaPublicId={sagaPublicId}
              activeMapId={editor.activeMapId}
              onOpenMap={(mapId) => editor.setActiveMapId(mapId)}
              onCreateDetailMap={editingAllowed ? handleCreateDetailMap : undefined}
              onCreatedNode={(info) => { setPlaceNavTick((n) => n + 1); if (info.targetMapId) editor.setActiveMapId(info.targetMapId); }}
            />
          </div>
        </aside>
      ) : null}

      {webglActionError ? (
        <p
          className="mx-3 mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
          data-webgl-nav-action-error
        >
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
          onResolve={(choices) => {
            void editor.resolveCollabConflict(choices);
          }}
          onReloadServer={() => {
            void editor.reloadFromCollabConflict();
          }}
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
        <p
          className="mx-3 mb-2 rounded-md border border-amber-500/40 bg-card/95 px-3 py-2 text-sm text-foreground"
          role="status"
          data-atlas-golden-reset-note
        >
          {goldenResetNote}
        </p>
      ) : null}
    </div>
  );
}
