/**
 * WorldAtlasWorkbench — shared Library + Saga atlas workstation (#702).
 * Location: src/app/world/atlas/WorldAtlasWorkbench.tsx
 *
 * Default: Unified Canvas multi-scale editor (prototype-style shell).
 * Legacy tiles keep tile editor. Place authoring via world_places RPC.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretRight,
  DownloadSimple,
  CircleNotch,
  Eye,
  EyeSlash,
  MapTrifold as MapIcon,
  Plus,
  FloppyDisk,
  UploadSimple,
  Users,
} from '@phosphor-icons/react';
import { AtlasCollabConflictDialog } from './AtlasCollabConflictDialog';
import { Button } from '../../../shared/ui/button';
import { AtlasReferenceImagePanel } from './AtlasReferenceImagePanel';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../../../shared/ui/sheet';
import {
  buildAtlasPlaceNav,
  buildAtlasWebglNavTree,
  worldNodeKindFromWebglNavUiKind,
  type AtlasPlaceNavItem,
  type AtlasWebglNavTreeStatus,
  type WorldPlaceKind,
  type WorldPlaceMapLinkVm,
  type WorldPlaceVm,
} from '../../../domains/world/places';
import {
  tryNodeKindFromPlaceKind,
  type WorldNodeKind,
} from '../../../domains/world/hierarchy';
import {
  TERRA_CONA_CAPITAL_NAMES,
  TERRA_CONA_REALM_NAMES,
  buildTerraConaBuildingInteriorDoc,
  isTerraConaBasemapUrl,
  isValidTerraConaBuildingKey,
  parseAtlasGeneratorLabels,
  terraConaBuildingKey,
  type TerraConaBuildingRef,
} from '../../../domains/world/auenwelt';
import {
  HIERARCHY_NAV_BACK_DE,
  LOD_TRANSITION_BUSY_DE,
  UNLOCATED_DRILL_BLOCKED_DE,
  UNLOCATED_MAP_HINT_DE,
  atlasMapOwnerPlace,
  atlasMapScaleForKind,
  atlasPersistStatusLabelDe,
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
  extractSpatialArchiveFromGeneratorMeta,
  isDornhainGoldenRootMap,
  lodBandFromBreadcrumbDepth,
  mergeMapFrameIntoGeneratorMeta,
  mergeSpatialArchiveIntoGeneratorMeta,
  mergeUnifiedCanvasIntoGeneratorMeta,
  navigateBack,
  navigateToAncestor,
  nextTerraConaInteriorSeedOffset,
  parseUnifiedCanvasDoc,
  redactUnifiedCanvasForParty,
  peekRestoredCamera,
  planPropagation,
  projectSpatialOperationToMapUpdates,
  redoSpatialWorldOperation,
  atlasWorkstationSurfaceLabelDe,
  resolveAtlasWorkstationComposition,
  resolveAtlasWorkstationSurfaceState,
  undoSpatialWorldOperation,
  type AtlasHierarchyMapRef,
  type AtlasHierarchyNavState,
  type AtlasNavCameraView,
  type AtlasWorldCameraState,
  type AtlasWorldSceneMapInput,
  type AtlasWorldSpaceNode,
  type DornhainGoldenResetMode,
  type SpatialArchiveMeta,
  type SpatialEditIntent,
  type SpatialMapPersistSnapshot,
  type SpatialMapSourceInput,
  type SpatialStructureRole,
  type SpatialWorldModel,
  type SpatialWorldTransactionHistory,
  type UnifiedCanvasDoc,
  type WorldAtlasMapVm,
  type WorldOperationPlan,
} from '../../../domains/world/atlas';
import type {
  AtlasThreeWorldMapSource,
  TerraConaBuildingPickHit,
} from '../../../infrastructure/world/atlas-three';
import { useAdaptiveContentBand } from '../../../shared/ui/adaptive';
import { WorldMapEditorScreen } from '../map';
import { WorldPlacesPanel } from '../places/WorldPlacesPanel';
import { AtlasGoldenResetDialog } from './AtlasGoldenResetDialog';
import { useWorldAtlasEditor } from './useWorldAtlasEditor';
import { UnifiedAtlasEditor, type AtlasSpatialContainmentAdapter } from './unified';
import {
  WebglNavTreeActionHost,
  type WebglNavCreateRequest,
} from './WebglNavTreeActionHost';
import { API_AUTH_REQUIRED_DE } from '../../../lib/authenticatedUser';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';

function detailUsageForPlace(kind: WorldPlaceKind) {
  if (kind === 'dungeon') return 'dungeon' as const;
  if (kind === 'building' || kind === 'interior') return 'interior' as const;
  if (kind === 'settlement') return 'footprint' as const;
  return 'battlemap' as const;
}

function mapKindForPlace(kind: WorldPlaceKind) {
  if (kind === 'settlement') return 'settlement' as const;
  if (kind === 'region' || kind === 'area' || kind === 'realm') return 'region' as const;
  return 'scene' as const;
}

export type WorldAtlasWorkbenchProps = {
  readonly worldProfileId: string;
  readonly canEdit: boolean;
  readonly playerView?: boolean;
  /** When set, place list can filter by saga reveal for players. */
  readonly sagaPublicId?: string | null;
  readonly onBack?: () => void;
  readonly title?: string;
};

function readMapBuildingKey(
  meta: Readonly<Record<string, unknown>> | undefined,
  isPlayer: boolean,
): string | null {
  const raw = isPlayer ? meta?.partyBuildingKey : meta?.terraConaBuildingKey;
  return isValidTerraConaBuildingKey(raw) ? raw : null;
}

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
  const [resolvedReferenceImage, setResolvedReferenceImage] = useState<{
    readonly path: string;
    readonly url: string;
  } | null>(null);
  const activeRefLayer = editor.canvasDoc.referenceImage;
  const activeRefPath = activeRefLayer?.storagePath?.trim() ?? '';
  const activeRefAllowed =
    Boolean(activeRefPath) && (!effectivePlayerView || activeRefLayer?.playerVisible === true);
  useEffect(() => {
    if (!activeRefAllowed) {
      setResolvedReferenceImage(null);
      return;
    }
    let cancelled = false;
    setResolvedReferenceImage(null);
    void worldAtlasService
      .createSignedUrl(activeRefPath)
      .then((url) => {
        if (!cancelled) setResolvedReferenceImage({ path: activeRefPath, url });
      })
      .catch(() => {
        if (!cancelled) setResolvedReferenceImage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRefAllowed, activeRefPath]);
  const resolvedReferenceImageUrl =
    activeRefAllowed && resolvedReferenceImage?.path === activeRefPath
      ? resolvedReferenceImage.url
      : null;
  const fileRef = useRef<HTMLInputElement>(null);
  const [childTitle, setChildTitle] = useState('Detailkarte');
  const [hierarchyOpen, setHierarchyOpen] = useState(false);
  const [mapsRailExpanded, setMapsRailExpanded] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [placeNav, setPlaceNav] = useState<readonly AtlasPlaceNavItem[]>([]);
  const [worldPlaces, setWorldPlaces] = useState<readonly WorldPlaceVm[]>([]);
  const [worldLinks, setWorldLinks] = useState<readonly WorldPlaceMapLinkVm[]>([]);
  const [placeNavStatus, setPlaceNavStatus] = useState<AtlasWebglNavTreeStatus>('loading');
  const [placeNavError, setPlaceNavError] = useState<string | undefined>(undefined);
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

  const openMapWithHierarchy = useCallback(
    (nextMapId: string, mode: 'child' | 'ancestor' | 'raw') => {
      if (virtualBuildingMetaRef.current) {
        virtualBuildingDocRef.current = null;
        virtualBuildingMetaRef.current = null;
        transitioningBuildingSavedRef.current = null;
        setTransitioningBuildingMapId(null);
        setAdoptedBuildingTransition(null);
        setVirtualBuilding(null);
        setVirtualSaveError(null);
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
      // Only build a locate frame when the summary is a direct child — never rewrite parent.
      const navItem =
        childParentMapId === parentId
          ? placeNav.find((n) => n.mapId === nextMapId && n.located)
          : undefined;
      const childFrame = navItem
        ? {
          status: 'ready' as const,
          parentAnchor: {
            parentMapId: parentId,
            centerX: navItem.x,
            centerY: navItem.y,
            extentX: Math.max(1e-6, navItem.focusRect.width / 2),
            extentY: Math.max(1e-6, navItem.focusRect.height / 2),
            rotationRad: 0,
            metersPerUnit: null,
          },
        }
        : null;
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
  const childMapLoadContextRef = useRef<
    readonly [boolean, string | null | undefined, string | null, string] | null
  >(null);
  const childMapVmsRef = useRef<readonly WorldAtlasMapVm[]>(childMapVms);
  const spatialPersistInFlightRef = useRef(false);
  if (!spatialPersistInFlightRef.current) {
    childMapVmsRef.current = childMapVms;
  }
  const [childLoadRetryTick, setChildLoadRetryTick] = useState(0);
  const childLoadRetryCountRef = useRef(0);
  useEffect(() => {
    childLoadRetryCountRef.current = 0;
  }, [childSummaryKey, effectivePlayerView, sagaPublicId, worldRootSummaryId, worldProfileId]);
  useEffect(() => {
    if (!childSummaryKey || !worldRootSummaryId || !isHostLibraryEnabled()) {
      childMapLoadContextRef.current = null;
      setChildMapVms([]);
      return;
    }
    let cancelled = false;
    let retryTimer: number | null = null;
    const context = [effectivePlayerView, sagaPublicId, worldRootSummaryId, worldProfileId] as const;
    const prevCtx = childMapLoadContextRef.current;
    const contextChanged =
      !prevCtx ||
      prevCtx[0] !== context[0] ||
      prevCtx[1] !== context[1] ||
      prevCtx[2] !== context[2] ||
      prevCtx[3] !== context[3];
    childMapLoadContextRef.current = context;
    if (contextChanged) {
      setChildMapVms([]);
    }

    const otherSummaries = editor.summaries.filter((s) => s.id !== worldRootSummaryId);
    const wantedIds = new Set(otherSummaries.map((s) => s.id));
    const existingById = new Map(
      childMapVmsRef.current.map((vm) => [vm.id, vm] as const),
    );
    const idsToLoad = contextChanged
      ? otherSummaries.map((s) => s.id)
      : otherSummaries
        .filter((s) => {
          const existing = existingById.get(s.id);
          return !existing || String(existing.revision) !== String(s.revision);
        })
        .map((s) => s.id);

    if (idsToLoad.length === 0) {
      setChildMapVms((prev) => {
        const next = prev.filter((vm) => wantedIds.has(vm.id));
        return next.length === prev.length ? prev : next;
      });
      return;
    }

    void Promise.allSettled(
      idsToLoad.map((id) => worldAtlasService.getMap(id, effectivePlayerView, sagaPublicId)),
    ).then((results) => {
      if (cancelled) return;
      const loadedById = new Map<string, WorldAtlasMapVm>();
      let hadRejection = false;
      results.forEach((result, index) => {
        const id = idsToLoad[index];
        if (id && result.status === 'fulfilled' && wantedIds.has(id)) {
          loadedById.set(id, result.value);
        } else if (result.status === 'rejected') {
          hadRejection = true;
        }
      });
      setChildMapVms((prev) => {
        const nextById = new Map<string, WorldAtlasMapVm>();
        if (!contextChanged) {
          for (const vm of prev) {
            if (wantedIds.has(vm.id) && !loadedById.has(vm.id)) {
              nextById.set(vm.id, vm);
            }
          }
        }
        for (const [id, vm] of loadedById) {
          nextById.set(id, vm);
        }
        const next: WorldAtlasMapVm[] = [];
        for (const summary of otherSummaries) {
          const vm = nextById.get(summary.id);
          if (vm) next.push(vm);
        }
        return next;
      });
      if (hadRejection && childLoadRetryCountRef.current < 3) {
        childLoadRetryCountRef.current += 1;
        const delayMs = 1500 * Math.pow(2, childLoadRetryCountRef.current - 1);
        retryTimer = window.setTimeout(() => {
          if (!cancelled) setChildLoadRetryTick((t) => t + 1);
        }, delayMs);
      }
    });
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [childSummaryKey, childLoadRetryTick, effectivePlayerView, sagaPublicId, worldRootSummaryId, worldProfileId]);

  const childWorldSceneEntries = useMemo(() => {
    const resolveMapScale = (mapId: string, kind: WorldAtlasMapVm['kind']) => {
      const owner = atlasMapOwnerPlace(mapId, worldPlaces, worldLinks);
      if (owner) return atlasMapScaleForKind(tryNodeKindFromPlaceKind(owner.kind));
      if (kind === 'scene') return 'interior' as const;
      if (kind === 'settlement') return 'settlement' as const;
      return 'world' as const;
    };
    const maps: AtlasWorldSceneMapInput[] = [];
    const sources: AtlasThreeWorldMapSource[] = [];
    for (const vm of childMapVms) {
      const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
      const parsedDoc = parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas);
      const scale = resolveMapScale(vm.id, vm.kind);
      // Always register the map metadata (including unlocated / unsketched maps like `new type city`)
      // so `resolveWorldFocusTarget` and the Ebenen tree can surface honest `unlocated` state!
      maps.push({
        id: vm.id,
        parentAnchor: frame.parentAnchor,
        bounds: vm.bounds,
        status: frame.status,
      });
      if (!parsedDoc) continue;
      const anchorKey = frame.parentAnchor
        ? `${frame.parentAnchor.centerX},${frame.parentAnchor.centerY},${frame.parentAnchor.extentX},${frame.parentAnchor.extentY},${frame.parentAnchor.rotationRad}`
        : 'none';
      sources.push({
        mapId: vm.id,
        doc: parsedDoc,
        mapScale: scale,
        look: scale === 'interior' ? 'indoor' : 'outdoor',
        bounds: vm.bounds,
        revisionKey: `${vm.revision}:${String(vm.updatedAt ?? '')}:${vm.bounds.minX},${vm.bounds.minY},${vm.bounds.maxX},${vm.bounds.maxY}:${anchorKey}`,
      });
    }
    return { maps, sources };
  }, [childMapVms, worldLinks, worldPlaces]);

  const editorCanvasDocLatestRef = useRef<UnifiedCanvasDoc>(editor.canvasDoc);
  editorCanvasDocLatestRef.current = editor.canvasDoc;
  // Debounced root-doc revision: propagates live root edits into worldSceneGraph & SCM
  // without rebuilding all child scenes or wiping SCM history on every 60fps pointermove.
  const [rootDocSyncVersion, setRootDocSyncVersion] = useState(0);
  const lastSyncedRootDocRef = useRef<UnifiedCanvasDoc>(editor.canvasDoc);
  const worldSceneGraphBuiltDocRef = useRef<UnifiedCanvasDoc | null>(null);
  useEffect(() => {
    if (
      editor.canvasDoc === lastSyncedRootDocRef.current &&
      (worldSceneGraphBuiltDocRef.current === null ||
        worldSceneGraphBuiltDocRef.current === editor.canvasDoc)
    ) {
      return;
    }
    const handle = window.setTimeout(() => {
      lastSyncedRootDocRef.current = editor.canvasDoc;
      setRootDocSyncVersion((v) => v + 1);
    }, 120);
    return () => window.clearTimeout(handle);
  }, [editor.canvasDoc]);

  const worldSceneGraph = useMemo(() => {
    if (!editor.map || editor.map.parentMapId !== null || childWorldSceneEntries.maps.length === 0) {
      worldSceneGraphBuiltDocRef.current = null;
      return null;
    }
    worldSceneGraphBuiltDocRef.current = editorCanvasDocLatestRef.current;
    const owner = atlasMapOwnerPlace(editor.map.id, worldPlaces, worldLinks);
    const rootScale = owner
      ? atlasMapScaleForKind(tryNodeKindFromPlaceKind(owner.kind))
      : editor.map.kind === 'scene'
        ? ('interior' as const)
        : editor.map.kind === 'settlement'
          ? ('settlement' as const)
          : ('world' as const);
    const maps: AtlasWorldSceneMapInput[] = [
      {
        id: editor.map.id,
        parentAnchor: null,
        bounds: editor.map.bounds,
        status: 'ready',
      },
      ...childWorldSceneEntries.maps,
    ];
    const sources: AtlasThreeWorldMapSource[] = [
      {
        mapId: editor.map.id,
        doc: editorCanvasDocLatestRef.current,
        mapScale: rootScale,
        look: rootScale === 'interior' ? 'indoor' : 'outdoor',
        bounds: editor.map.bounds,
        revisionKey: `${editor.map.revision}:${editor.contentEpoch}:${rootDocSyncVersion}`,
      },
      ...childWorldSceneEntries.sources,
    ];
    return maps.length > 1 ? { maps, sources } : null;
  }, [childWorldSceneEntries, editor.contentEpoch, editor.map, rootDocSyncVersion, worldLinks, worldPlaces]);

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
    const roleForVm = (vm: WorldAtlasMapVm): SpatialStructureRole => {
      if (vm.parentMapId === null) return 'world';
      const owner = atlasMapOwnerPlace(vm.id, worldPlaces, worldLinks);
      const nk = owner ? tryNodeKindFromPlaceKind(owner.kind) : null;
      if (nk === 'continent') return 'continent';
      if (nk === 'country') return 'country';
      if (nk === 'place') return 'settlement';
      if (nk === 'building') return 'building';
      if (nk === 'room') return 'room';
      if (vm.kind === 'scene') return 'room';
      if (vm.kind === 'settlement') return 'settlement';
      return 'landmass';
    };
    const inputs: SpatialMapSourceInput[] = [
      {
        mapId: editor.map.id,
        title: editor.map.title || title,
        role: 'world',
        parentMapId: null,
        parentAnchor: null,
        bounds: editor.map.bounds,
        doc: currentRootDoc,
        spatialArchive: extractSpatialArchiveFromGeneratorMeta(editor.map.generatorMeta),
      },
    ];
    for (const vm of childMapVms) {
      const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
      const parsed = parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas);
      if (!parsed || !frame.parentAnchor) continue;
      inputs.push({
        mapId: vm.id,
        title: vm.title,
        role: roleForVm(vm),
        parentMapId: vm.parentMapId,
        parentAnchor: frame.parentAnchor,
        bounds: vm.bounds,
        doc: parsed,
        spatialArchive: extractSpatialArchiveFromGeneratorMeta(vm.generatorMeta),
      });
    }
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
    (mapIds: readonly string[]): Readonly<Record<string, SpatialMapPersistSnapshot>> => {
      const rootMap = editorMapRef.current;
      const out: Record<string, SpatialMapPersistSnapshot> = {};
      const byId = new Map<string, WorldAtlasMapVm>();
      if (rootMap) byId.set(rootMap.id, rootMap);
      for (const vm of childMapVmsRef.current) byId.set(vm.id, vm);
      for (const id of mapIds) {
        const vm = byId.get(id);
        if (!vm) continue;
        const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
        const doc =
          rootMap && vm.id === rootMap.id
            ? editorCanvasDocRef.current
            : (parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas) ?? editorCanvasDocRef.current);
        out[id] = {
          doc,
          parentAnchor: frame.parentAnchor,
          bounds: vm.bounds,
          spatialArchive: extractSpatialArchiveFromGeneratorMeta(vm.generatorMeta),
        };
      }
      return out;
    },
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

      const docsByMapId: Record<string, UnifiedCanvasDoc> = {
        [rootMap.id]: prevRootDoc,
      };
      const spatialArchiveByMapId: Record<string, SpatialArchiveMeta> = {
        [rootMap.id]: extractSpatialArchiveFromGeneratorMeta(rootMap.generatorMeta),
      };
      const mapNodes: Record<string, AtlasWorldSpaceNode> = {
        [rootMap.id]: {
          id: rootMap.id,
          parentAnchor: null,
          bounds: rootMap.bounds,
        },
      };
      const vmById = new Map<string, WorldAtlasMapVm>([[rootMap.id, rootMap]]);
      for (const vm of prevChildren) {
        vmById.set(vm.id, vm);
        const frame = extractMapFrameFromGeneratorMeta(vm.generatorMeta);
        const parsed = parseUnifiedCanvasDoc(vm.generatorMeta?.unifiedCanvas);
        if (parsed) docsByMapId[vm.id] = parsed;
        spatialArchiveByMapId[vm.id] = extractSpatialArchiveFromGeneratorMeta(vm.generatorMeta);
        mapNodes[vm.id] = {
          id: vm.id,
          parentAnchor: frame.parentAnchor,
          bounds: vm.bounds,
        };
      }

      const mutations = explicitSnapshots
        ? Object.entries(explicitSnapshots).map(([mapId, snap]) => ({
          mapId,
          nextDoc: snap.doc,
          nextParentAnchor: snap.parentAnchor,
          nextSpatialArchive: snap.spatialArchive,
          nextBounds: snap.bounds,
        }))
        : projectSpatialOperationToMapUpdates({
          world: nextWorld,
          plan,
          docsByMapId,
          mapNodes,
          spatialArchiveByMapId,
        });

      const updatedChildMap = new Map<string, WorldAtlasMapVm>();
      const prepared: Array<{
        readonly mapId: string;
        readonly vm: WorldAtlasMapVm;
        readonly nextMeta: Record<string, unknown>;
        readonly nextBounds: WorldAtlasMapVm['bounds'] | undefined;
      }> = [];
      let nextRootDoc = prevRootDoc;
      for (const m of mutations) {
        const vm = vmById.get(m.mapId);
        if (!vm) continue;
        if (m.mapId === rootMap.id) {
          nextRootDoc = m.nextDoc;
          editorCanvasDocRef.current = m.nextDoc;
          editor.updateCanvasDoc(m.nextDoc);
        }
        let nextMeta = mergeUnifiedCanvasIntoGeneratorMeta(vm.generatorMeta, m.nextDoc);
        if (m.nextParentAnchor !== undefined) {
          const prevFrame = extractMapFrameFromGeneratorMeta(nextMeta);
          nextMeta = mergeMapFrameIntoGeneratorMeta(nextMeta, {
            ...prevFrame,
            parentAnchor: m.nextParentAnchor,
          });
        }
        if (m.nextSpatialArchive !== undefined) {
          nextMeta = mergeSpatialArchiveIntoGeneratorMeta(nextMeta, m.nextSpatialArchive);
        }
        const nextBounds = m.nextBounds;
        const localUpdated: WorldAtlasMapVm = {
          ...vm,
          generatorMeta: nextMeta,
          ...(nextBounds ? { bounds: nextBounds } : {}),
        };
        if (m.mapId !== rootMap.id) {
          updatedChildMap.set(m.mapId, localUpdated);
        }
        prepared.push({ mapId: m.mapId, vm, nextMeta, nextBounds });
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
          // Compensating rollback for already-committed maps in reverse order
          const restoredById = new Map<string, WorldAtlasMapVm>();
          let rollbackFailed = false;
          for (let i = committed.length - 1; i >= 0; i -= 1) {
            const entry = committed[i]!;
            try {
              const restored = await editor.persistMapMeta(
                entry.savedVm,
                entry.prevVm.generatorMeta,
                entry.prevVm.bounds,
              );
              restoredById.set(entry.mapId, restored);
              if (entry.mapId === rootMap.id) {
                editorMapRef.current = restored;
              }
            } catch (rbErr) {
              rollbackFailed = true;
              console.warn('[atlas] SCM compensating rollback failed for map', entry.mapId, rbErr);
              restoredById.set(entry.mapId, entry.savedVm);
            }
          }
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

  const worldPrimaryMapId = useMemo(() => {
    const worldSummary = editor.summaries.find((s) => s.kind === 'world');
    return worldSummary?.id ?? editor.summaries[0]?.id ?? null;
  }, [editor.summaries]);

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

  const reloadPlaceNav = useCallback(async () => {
    const id = worldProfileId.trim();
    if (!id) {
      setPlaceNav([]);
      setWorldPlaces([]);
      setWorldLinks([]);
      setPlaceNavStatus('empty');
      setPlaceNavError(undefined);
      return;
    }
    setPlaceNavStatus('loading');
    setPlaceNavError(undefined);
    try {
      const listOpts = { playerView: effectivePlayerView, sagaPublicId };
      const [places, links] = await Promise.all([
        worldPlaceService.listPlaces(id, listOpts),
        worldPlaceService.listMapLinks(id, listOpts),
      ]);
      setWorldPlaces(places);
      setWorldLinks(links);
      setPlaceNav(buildAtlasPlaceNav(places, links));
      setPlaceNavStatus(places.some((p) => p.status !== 'archived') ? 'ready' : 'empty');
    } catch (err) {
      console.warn('[atlas] place nav:', err);
      setPlaceNav([]);
      setWorldPlaces([]);
      setWorldLinks([]);
      setPlaceNavStatus('error');
      setPlaceNavError(
        err instanceof Error ? err.message : 'Weltstruktur konnte nicht geladen werden.',
      );
    }
  }, [worldProfileId, effectivePlayerView, sagaPublicId, placeNavTick]);

  useEffect(() => {
    void reloadPlaceNav();
  }, [reloadPlaceNav, placeNavTick, editor.map?.id]);

  /** Place owning the active map via a primary link — null on the world root map. */
  const activeMapOwner = useMemo(
    () => atlasMapOwnerPlace(editor.activeMapId, worldPlaces, worldLinks),
    [editor.activeMapId, worldPlaces, worldLinks],
  );
  /** Rendering scale follows the map itself, never the tree selection. */
  const activeMapScale = atlasMapScaleForKind(
    activeMapOwner ? tryNodeKindFromPlaceKind(activeMapOwner.kind) : null,
  );
  /** Tool palette follows the selected node, else the map owner (world root → null). */
  const activeNodeKind = useMemo(() => {
    const selected = activePlaceId ? worldPlaces.find((p) => p.id === activePlaceId) : null;
    return tryNodeKindFromPlaceKind(selected?.kind ?? activeMapOwner?.kind ?? '');
  }, [activePlaceId, worldPlaces, activeMapOwner]);
  const terraConaBasemapUrl =
    typeof editor.map?.generatorMeta?.basemapPublicUrl === 'string'
      ? editor.map.generatorMeta.basemapPublicUrl
      : null;
  const terraConaActive =
    isTerraConaBasemapUrl(terraConaBasemapUrl) || editor.map?.generatorMeta?.auenwelt === true;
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
  }, [
    editor.activeMapId,
    editor.map?.id,
    editor.map?.parentMapId,
    terraConaActive,
    worldLinks,
    worldPlaces,
    worldSceneGraph,
  ]);

  const activeMapMetersPerUnit = useMemo(
    () => extractMapCalibrationMetersPerUnit(editor.map?.generatorMeta),
    [editor.map?.generatorMeta],
  );

  // Terra Cona on-demand city building interiors: ZERO pre-seeded SQLite rows;
  // persist lazily on the first GM edit (idempotent by `terraConaBuildingKey`).
  const [virtualBuilding, setVirtualBuilding] = useState<{
    readonly key: string;
    readonly ref: TerraConaBuildingRef;
    readonly title: string;
    readonly returnMapId: string;
    readonly doc: UnifiedCanvasDoc;
    readonly saving: boolean;
  } | null>(null);
  const virtualBuildingDocRef = useRef<UnifiedCanvasDoc | null>(null);
  const virtualBuildingMetaRef = useRef<{
    readonly key: string;
    readonly ref: TerraConaBuildingRef;
    readonly title: string;
    readonly returnMapId: string;
  } | null>(null);
  const virtualPersistInflightRef = useRef(false);
  const virtualEnterSessionIdRef = useRef(0);
  const [transitioningBuildingMapId, setTransitioningBuildingMapId] = useState<string | null>(null);
  const transitioningBuildingSavedRef = useRef<WorldAtlasMapVm | null>(null);
  const [adoptedBuildingTransition, setAdoptedBuildingTransition] = useState<{
    readonly key: string;
    readonly baseEpoch: number;
  } | null>(null);
  const [cityReturnSnapshot, setCityReturnSnapshot] = useState<{
    readonly mapId: string;
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
    readonly mode: AtlasNavCameraView['mode'];
    readonly selectedBuildingId?: string;
  } | null>(null);
  const [pendingCityRestore, setPendingCityRestore] = useState<{
    readonly mapId: string;
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
    readonly mode: AtlasNavCameraView['mode'];
    readonly selectedBuildingId?: string;
  } | null>(null);
  const [pendingBuildingRestore, setPendingBuildingRestore] = useState<{
    readonly mapId: string;
    readonly buildingId: string;
  } | null>(null);
  const reforgeInflightRef = useRef(false);
  const [virtualSaveError, setVirtualSaveError] = useState<string | null>(null);

  const persistedBuildingMapByKey = useMemo(() => {
    const map = new Map<string, WorldAtlasMapVm>();
    for (const vm of childMapVms) {
      const k = readMapBuildingKey(vm.generatorMeta, effectivePlayerView);
      if (k) {
        map.set(k, vm);
      }
    }
    return map;
  }, [childMapVms, effectivePlayerView]);

  const persistedBuildingKeys = useMemo(
    () => new Set(persistedBuildingMapByKey.keys()),
    [persistedBuildingMapByKey],
  );

  const persistedTerraConaSeedOffsets = useMemo(() => {
    const out = new Map<string, number>();
    if (effectivePlayerView) return out;
    for (const [k, vm] of persistedBuildingMapByKey.entries()) {
      const tc = vm.generatorMeta?.terraConaBuilding as Record<string, unknown> | undefined;
      const offset = tc?.interiorSeedOffset;
      if (typeof offset === 'number' && Number.isFinite(offset) && offset >= 0) {
        out.set(k, Math.round(offset));
      }
    }
    return out;
  }, [effectivePlayerView, persistedBuildingMapByKey]);

  const latestReforgeGuardRef = useRef({
    editingAllowed,
    effectivePlayerView,
    activeMapId: editor.activeMapId,
  });
  latestReforgeGuardRef.current = {
    editingAllowed,
    effectivePlayerView,
    activeMapId: editor.activeMapId,
  };

  // Fail-closed: if Player View turns ON while inside a virtual on-demand interior, clear immediately!
  useEffect(() => {
    if (!effectivePlayerView || !virtualBuilding) return;
    virtualEnterSessionIdRef.current += 1;
    virtualBuildingDocRef.current = null;
    virtualBuildingMetaRef.current = null;
    transitioningBuildingSavedRef.current = null;
    setTransitioningBuildingMapId(null);
    setAdoptedBuildingTransition(null);
    setVirtualBuilding(null);
    setVirtualSaveError(null);
  }, [effectivePlayerView, virtualBuilding]);

  const handleRestoreTerraConaBuildingConsumed = useCallback(() => {
    setPendingBuildingRestore(null);
  }, []);

  const handleEnterTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (effectivePlayerView && hit.interiorSecretForPlayers === true) return;
      const returnMapId = editor.activeMapId ?? worldPrimaryMapId;
      if (!returnMapId) return;
      const cam = liveNavCameraRef.current;
      const snapshot = {
        mapId: returnMapId,
        centerX: Number.isFinite(cam.centerX) ? cam.centerX : hit.worldX,
        centerY: Number.isFinite(cam.centerY) ? cam.centerY : hit.worldZ,
        span: Number.isFinite(cam.span) && cam.span > 0 ? cam.span : 55,
        mode: cam.mode,
        selectedBuildingId: hit.buildingId,
      };

      const ref: TerraConaBuildingRef = {
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        ...(hit.customName ? { customName: hit.customName } : {}),
        kind: hit.kind,
        ...(hit.siteName ? { siteName: hit.siteName } : {}),
        ...(hit.interiorUpperFloors !== undefined ? { interiorUpperFloors: hit.interiorUpperFloors } : {}),
        ...(hit.interiorHasCellar !== undefined ? { interiorHasCellar: hit.interiorHasCellar } : {}),
        ...(hit.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: hit.interiorHasSecretDungeon } : {}),
        ...(hit.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: hit.interiorDungeonTheme } : {}),
        ...(hit.interiorSeedOffset !== undefined ? { interiorSeedOffset: hit.interiorSeedOffset } : {}),
        ...(hit.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: hit.interiorSecretForPlayers } : {}),
      };
      const key = terraConaBuildingKey(ref);
      const existing = persistedBuildingMapByKey.get(key);
      // Fail-closed for Player View: players may ONLY enter server-revealed maps, NEVER client-synthesize unpersisted/unrevealed interiors!
      if (effectivePlayerView && !existing) return;
      if (existing) {
        if (!editor.setActiveMapId(existing.id)) return;
        setCityReturnSnapshot(snapshot);
        setPendingCityRestore(null);
        setPendingBuildingRestore(null);
        setVirtualSaveError(null);
        virtualEnterSessionIdRef.current += 1;
        transitioningBuildingSavedRef.current = null;
        setTransitioningBuildingMapId(null);
        setAdoptedBuildingTransition(null);
        virtualBuildingDocRef.current = null;
        virtualBuildingMetaRef.current = null;
        setVirtualBuilding(null);
        return;
      }

      setCityReturnSnapshot(snapshot);
      setPendingCityRestore(null);
      setPendingBuildingRestore(null);
      setVirtualSaveError(null);
      virtualEnterSessionIdRef.current += 1;
      transitioningBuildingSavedRef.current = null;
      setTransitioningBuildingMapId(null);
      setAdoptedBuildingTransition(null);

      const spec = buildTerraConaBuildingInteriorDoc(ref);
      const initialDoc = effectivePlayerView
        ? (redactUnifiedCanvasForParty(spec.doc) as UnifiedCanvasDoc)
        : spec.doc;
      // Never retain unredacted GM document inside player-view refs or state.
      virtualBuildingDocRef.current = effectivePlayerView ? null : spec.doc;
      virtualBuildingMetaRef.current = {
        key: spec.key,
        ref: spec.ref,
        title: spec.title,
        returnMapId,
      };
      setVirtualBuilding({
        key: spec.key,
        ref: spec.ref,
        title: spec.title,
        returnMapId,
        doc: initialDoc,
        saving: false,
      });
    },
    [editor, effectivePlayerView, persistedBuildingMapByKey, worldPrimaryMapId],
  );

  const persistVirtualBuilding = useCallback(async () => {
    const meta = virtualBuildingMetaRef.current;
    const latestDoc = virtualBuildingDocRef.current;
    if (!meta || !latestDoc || !editingAllowed || virtualPersistInflightRef.current) return;
    const sessionId = virtualEnterSessionIdRef.current;
    virtualPersistInflightRef.current = true;
    setVirtualSaveError(null);
    setVirtualBuilding((prev) => (prev ? { ...prev, saving: true } : prev));
    try {
      let lastSentDoc = latestDoc;
      const existingTransition = transitioningBuildingSavedRef.current;
      let saved = existingTransition
        ? await editor.upsertBuildingInteriorMap({
            worldProfileId,
            mapId: existingTransition.id,
            parentMapId: existingTransition.parentMapId,
            kind: existingTransition.kind === 'legacy_tiles' ? 'scene' : existingTransition.kind,
            title: existingTransition.title,
            sortOrder: existingTransition.sortOrder,
            bounds: existingTransition.bounds,
            layers: existingTransition.layers,
            basemapStoragePath: existingTransition.basemapStoragePath,
            azgaarMapStoragePath: existingTransition.azgaarMapStoragePath,
            generatorMeta: {
              ...existingTransition.generatorMeta,
              unifiedCanvas: lastSentDoc,
            },
            expectedRevision: existingTransition.revision,
          })
        : await editor.upsertBuildingInteriorMap({
            worldProfileId,
            mapId: null,
            parentMapId: meta.returnMapId,
            kind: 'scene',
            title: meta.title,
            sortOrder: null,
            bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
            layers: { type: 'FeatureCollection', features: [] },
            basemapStoragePath: null,
            azgaarMapStoragePath: null,
            generatorMeta: {
              engine: 'unified_canvas',
              auenwelt: false,
              terraConaBuildingKey: meta.key,
              terraConaBuilding: meta.ref,
              unifiedCanvas: lastSentDoc,
            },
            expectedRevision: null,
          });
      if (
        virtualEnterSessionIdRef.current === sessionId &&
        virtualBuildingMetaRef.current?.key === meta.key
      ) {
        transitioningBuildingSavedRef.current = saved;
      }
      // Flush all concurrent GM edits that landed while saves were in flight via CAS.
      while (
        virtualBuildingDocRef.current &&
        virtualBuildingDocRef.current !== lastSentDoc &&
        virtualEnterSessionIdRef.current === sessionId &&
        virtualBuildingMetaRef.current?.key === meta.key
      ) {
        lastSentDoc = virtualBuildingDocRef.current;
        saved = await editor.upsertBuildingInteriorMap({
          worldProfileId,
          mapId: saved.id,
          parentMapId: saved.parentMapId,
          kind: saved.kind === 'legacy_tiles' ? 'scene' : saved.kind,
          title: saved.title,
          sortOrder: saved.sortOrder,
          bounds: saved.bounds,
          layers: saved.layers,
          basemapStoragePath: saved.basemapStoragePath,
          azgaarMapStoragePath: saved.azgaarMapStoragePath,
          generatorMeta: {
            ...saved.generatorMeta,
            unifiedCanvas: lastSentDoc,
          },
          expectedRevision: saved.revision,
        });
        transitioningBuildingSavedRef.current = saved;
      }
      try {
        await editor.reloadList();
      } catch {
        // List refresh failure must not lose the already-persisted map handle.
      }
      if (
        virtualEnterSessionIdRef.current === sessionId &&
        virtualBuildingMetaRef.current?.key === meta.key
      ) {
        // Keep virtualBuilding mounted until editor.map?.id === saved.id so terraConaEnabled
        // does not flash true for 1 frame and detach [data-terra-cona-back-to-city].
        transitioningBuildingSavedRef.current = saved;
        setTransitioningBuildingMapId(saved.id);
        setVirtualBuilding((prev) => (prev ? { ...prev, saving: false } : prev));
        if (!editor.setActiveMapId(saved.id)) {
          transitioningBuildingSavedRef.current = null;
          setTransitioningBuildingMapId(null);
        }
      }
    } catch (err) {
      if (virtualEnterSessionIdRef.current === sessionId) {
        setVirtualSaveError(
          err instanceof Error ? err.message : 'Gebäude konnte nicht gespeichert werden.',
        );
        setVirtualBuilding((prev) => (prev ? { ...prev, saving: false } : prev));
      }
    } finally {
      virtualPersistInflightRef.current = false;
    }
  }, [editingAllowed, editor, worldProfileId]);

  const handleVirtualBuildingDocChange = useCallback(
    (nextDoc: UnifiedCanvasDoc) => {
      if (!editingAllowed || !virtualBuildingMetaRef.current) return;
      virtualBuildingDocRef.current = nextDoc;
      setVirtualBuilding((prev) => (prev ? { ...prev, doc: nextDoc } : prev));
      void persistVirtualBuilding();
    },
    [editingAllowed, persistVirtualBuilding],
  );

  const isPersistedBuildingActive =
    !virtualBuilding && readMapBuildingKey(editor.map?.generatorMeta, effectivePlayerView) !== null;
  const effectiveHierarchyLodBand =
    virtualBuilding || isPersistedBuildingActive || activeMapScale === 'interior'
      ? 'room'
      : hierarchyLodBand;

  useEffect(() => {
    if (!transitioningBuildingMapId) return;
    if (editor.map?.id !== transitioningBuildingMapId) return;
    const adoptedKey = virtualBuildingMetaRef.current?.key ?? null;
    virtualBuildingDocRef.current = null;
    virtualBuildingMetaRef.current = null;
    transitioningBuildingSavedRef.current = null;
    if (adoptedKey) {
      setAdoptedBuildingTransition({ key: adoptedKey, baseEpoch: editor.contentEpoch });
    }
    setVirtualBuilding(null);
    setTransitioningBuildingMapId(null);
  }, [editor.map?.id, editor.contentEpoch, transitioningBuildingMapId]);

  const handleBackToTerraConaCity = useCallback(() => {
    const targetMapId =
      cityReturnSnapshot?.mapId ??
      editor.map?.parentMapId ??
      worldPrimaryMapId;
    if (targetMapId && targetMapId !== editor.activeMapId && !editor.setActiveMapId(targetMapId)) {
      return;
    }
    virtualEnterSessionIdRef.current += 1;
    virtualBuildingDocRef.current = null;
    virtualBuildingMetaRef.current = null;
    transitioningBuildingSavedRef.current = null;
    setTransitioningBuildingMapId(null);
    setAdoptedBuildingTransition(null);
    setVirtualBuilding(null);
    setVirtualSaveError(null);
    if (cityReturnSnapshot && targetMapId === cityReturnSnapshot.mapId) {
      setPendingCityRestore(cityReturnSnapshot);
      setPendingBuildingRestore(
        cityReturnSnapshot.selectedBuildingId
          ? { mapId: cityReturnSnapshot.mapId, buildingId: cityReturnSnapshot.selectedBuildingId }
          : null,
      );
    } else {
      setPendingCityRestore(null);
      setPendingBuildingRestore(null);
    }
  }, [cityReturnSnapshot, editor, worldPrimaryMapId]);

  const handleReforgePersistedTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (!editingAllowed || effectivePlayerView || reforgeInflightRef.current) return;
      const returnMapId = editor.activeMapId ?? worldPrimaryMapId;
      if (!returnMapId) return;
      const key = terraConaBuildingKey({ capital: hit.capital, buildingId: hit.buildingId });
      const existing = persistedBuildingMapByKey.get(key);
      if (!existing) return;
      const existingTc = existing.generatorMeta?.terraConaBuilding as
        | Record<string, unknown>
        | undefined;
      const existingOffset =
        typeof existingTc?.interiorSeedOffset === 'number' &&
        Number.isFinite(existingTc.interiorSeedOffset)
          ? existingTc.interiorSeedOffset
          : 0;
      const nextSeedOffset = nextTerraConaInteriorSeedOffset(
        Math.max(existingOffset, hit.interiorSeedOffset ?? 0),
      );
      const cam = liveNavCameraRef.current;
      const snapshot = {
        mapId: returnMapId,
        centerX: Number.isFinite(cam.centerX) ? cam.centerX : hit.worldX,
        centerY: Number.isFinite(cam.centerY) ? cam.centerY : hit.worldZ,
        span: Number.isFinite(cam.span) && cam.span > 0 ? cam.span : 55,
        mode: cam.mode,
        selectedBuildingId: hit.buildingId,
      };
      const ref: TerraConaBuildingRef = {
        capital: hit.capital,
        buildingId: hit.buildingId,
        assetId: hit.assetId,
        landmark: hit.landmark,
        ...(hit.customName ? { customName: hit.customName } : {}),
        kind: hit.kind,
        ...(hit.siteName ? { siteName: hit.siteName } : {}),
        ...(hit.interiorUpperFloors !== undefined ? { interiorUpperFloors: hit.interiorUpperFloors } : {}),
        ...(hit.interiorHasCellar !== undefined ? { interiorHasCellar: hit.interiorHasCellar } : {}),
        ...(hit.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: hit.interiorHasSecretDungeon } : {}),
        ...(hit.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: hit.interiorDungeonTheme } : {}),
        interiorSeedOffset: nextSeedOffset,
        ...(hit.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: hit.interiorSecretForPlayers } : {}),
      };
      const spec = buildTerraConaBuildingInteriorDoc(ref);
      setVirtualSaveError(null);
      reforgeInflightRef.current = true;
      void editor
        .upsertBuildingInteriorMap({
          worldProfileId,
          mapId: existing.id,
          parentMapId: existing.parentMapId,
          kind: existing.kind === 'legacy_tiles' ? 'scene' : existing.kind,
          title: spec.title,
          sortOrder: existing.sortOrder,
          bounds: existing.bounds,
          layers: existing.layers,
          basemapStoragePath: existing.basemapStoragePath,
          azgaarMapStoragePath: existing.azgaarMapStoragePath,
          generatorMeta: {
            ...existing.generatorMeta,
            terraConaBuildingKey: spec.key,
            terraConaBuilding: spec.ref,
            unifiedCanvas: spec.doc,
          },
          expectedRevision: existing.revision,
        })
        .then(async (saved) => {
          setChildMapVms((prev) => prev.map((vm) => (vm.id === saved.id ? saved : vm)));
          await editor.reloadList().catch(() => {
            /* keep freshly saved VM handle */
          });
          const g = latestReforgeGuardRef.current;
          if (!g.editingAllowed || g.effectivePlayerView || g.activeMapId !== returnMapId) return;
          if (editor.setActiveMapId(saved.id)) {
            setCityReturnSnapshot(snapshot);
            setPendingCityRestore(null);
            setPendingBuildingRestore(null);
          }
        })
        .catch((err) => {
          setVirtualSaveError(
            err instanceof Error ? err.message : 'Innenraum konnte nicht neu generiert werden.',
          );
        })
        .finally(() => {
          reforgeInflightRef.current = false;
        });
    },
    [
      editingAllowed,
      effectivePlayerView,
      editor,
      persistedBuildingMapByKey,
      worldPrimaryMapId,
      worldProfileId,
    ],
  );

  const activeTerraConaBackHandler =
    virtualBuilding || isPersistedBuildingActive ? handleBackToTerraConaCity : undefined;

  const persistedMapBuildingKey = readMapBuildingKey(
    editor.map?.generatorMeta,
    effectivePlayerView,
  );
  const adoptedBuildingEpoch =
    !virtualBuilding &&
    persistedMapBuildingKey &&
    adoptedBuildingTransition?.key === persistedMapBuildingKey
      ? Math.max(0, editor.contentEpoch - adoptedBuildingTransition.baseEpoch)
      : null;
  const unifiedEditorInstanceKey = virtualBuilding
    ? `tc-building:${virtualBuilding.key}:0:${effectivePlayerView ? 'p' : 'gm'}`
    : adoptedBuildingEpoch !== null && persistedMapBuildingKey
      ? `tc-building:${persistedMapBuildingKey}:${adoptedBuildingEpoch}:${effectivePlayerView ? 'p' : 'gm'}`
      : `${editor.map?.id ?? 'none'}:${editor.contentEpoch}:${effectivePlayerView ? 'p' : 'gm'}`;

  useEffect(() => {
    if (!pendingCityRestore || virtualBuilding) return;
    if (
      editor.activeMapId === pendingCityRestore.mapId &&
      editor.map?.id === pendingCityRestore.mapId
    ) {
      const timer = window.setTimeout(() => setPendingCityRestore(null), 1200);
      return () => window.clearTimeout(timer);
    }
  }, [editor.activeMapId, editor.map?.id, pendingCityRestore, virtualBuilding]);

  // Keep WebGL nav highlight in sync with the active primary map's true shallowest owner
  // (never drift to a child landmark like Whisper Road / Marktplatz sharing the same map!).
  useEffect(() => {
    const mapId = editor.activeMapId;
    if (!mapId) return;
    const owner = atlasMapOwnerPlace(mapId, worldPlaces, worldLinks);
    if (owner) {
      setActivePlaceId(owner.id);
      return;
    }
    if (mapId === worldPrimaryMapId) {
      setActivePlaceId(null);
    }
  }, [editor.activeMapId, worldPlaces, worldLinks, worldPrimaryMapId]);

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
    const created = await editor.createChildMap(`${place.name} (Detail)`, {
      kind: mapKindForPlace(place.kind),
      generatorMeta: {
        placeId: place.id,
        placeSeedKey: place.seedKey,
        detailMissing: false,
      },
    });
    if (!created) return;
    try {
      await worldPlaceService.linkMap({
        worldProfileId,
        placeId: place.id,
        mapId: created.id,
        usage: detailUsageForPlace(place.kind),
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreatePlaceFromAtlas = async (input: {
    readonly name: string;
    readonly placeKind: WorldPlaceKind;
    readonly seedKey: string;
    readonly x: number;
    readonly y: number;
  }) => {
    if (!editingAllowed) return;
    const place = await worldPlaceService.upsertPlace({
      worldProfileId,
      kind: input.placeKind,
      name: input.name,
      seedKey: input.seedKey,
      description: `Atlas-Anker X=${Math.round(input.x)} Y=${Math.round(input.y)}`,
      status: 'draft',
    });
    if (editor.map?.id) {
      try {
        await worldPlaceService.linkMap({
          worldProfileId,
          placeId: place.id,
          mapId: editor.map.id,
          usage:
            input.placeKind === 'settlement'
              ? 'overview'
              : input.placeKind === 'building'
                ? 'footprint'
                : 'overview',
          anchor: { x: input.x, y: input.y, source: 'unified-atlas' },
        });
      } catch (err) {
        console.warn('[atlas] place map link:', err);
      }
    }
    setPlaceNavTick((n) => n + 1);
  };

  const hierarchyList = (
    <ul className="space-y-1" data-world-atlas-hierarchy>
      {editor.summaries.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className={`flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm ${item.id === editor.activeMapId
              ? 'bg-primary text-primary-foreground'
              : 'hover:bg-muted'
              }`}
            onClick={() => {
              const crumb = editor.breadcrumb.some((c) => c.id === item.id);
              const isDirect =
                !!editor.activeMapId && item.parentMapId === editor.activeMapId;
              openMapWithHierarchy(
                item.id,
                crumb ? 'ancestor' : isDirect ? 'child' : 'raw',
              );
              setHierarchyOpen(false);
              setMapsRailExpanded(false);
            }}
          >
            <span className="truncate">{item.title}</span>
            <span className="ml-auto shrink-0 text-xs opacity-70">{item.kind}</span>
          </button>
        </li>
      ))}
      {editor.summaries.length === 0 && (
        <li className="px-3 py-2 text-sm text-muted-foreground">Noch keine Karten.</li>
      )}
    </ul>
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
      <>
        {showPlayerPreviewToggle ? (
          <Button
            type="button"
            variant="outline"
            className="pointer-events-auto min-h-11 shadow-lg"
            data-atlas-view-toggle
            aria-pressed={gmPlayerPreview}
            aria-label={
              gmPlayerPreview ? 'Zur GM-Ansicht wechseln' : 'Zur Spieleransicht wechseln'
            }
            title={gmPlayerPreview ? 'Zur GM-Ansicht wechseln' : 'Zur Spieleransicht wechseln'}
            onClick={() => setGmPlayerPreview((v) => !v)}
          >
            {gmPlayerPreview ? (
              <EyeSlash className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )}
            {gmPlayerPreview ? 'Spieleransicht' : 'GM-Ansicht'}
          </Button>
        ) : null}
        {editingAllowed && !effectivePlayerView && editor.activePresence.length > 1 ? (
        <span
          data-atlas-collab-presence
          className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-primary/60 bg-card/95 px-3 text-xs font-semibold text-primary shadow-lg backdrop-blur-md"
          role="status"
          aria-live="polite"
          aria-label={`${editor.activePresence.length} aktive Editoren: ${editor.activePresence.map((p) => p.displayName).join(', ')}`}
        >
          <Users className="size-4 shrink-0" aria-hidden />
          {editor.activePresence.length} aktiv
        </span>
      ) : null}
      {editingAllowed && goldenRootEligible ? (
          <Button
            type="button"
            variant="outline"
            className="pointer-events-auto min-h-11 shadow-lg"
            data-atlas-golden-reset-open
            disabled={editor.saving || !editor.map}
            onClick={() => {
              setGoldenResetNote(null);
              setGoldenResetOpen(true);
            }}
          >
            <ArrowCounterClockwise className="size-4" aria-hidden />
            Golden
          </Button>
        ) : null}
        {showProtoSave ? (
          <Button
            type="button"
            className="pointer-events-auto min-h-11 shadow-lg"
            data-atlas-explicit-save
            disabled={editor.saving}
            onClick={() => {
              void editor.saveCanvas();
            }}
          >
            {editor.saving ? (
              <CircleNotch className="size-4 animate-spin" aria-hidden />
            ) : (
              <FloppyDisk className="size-4" aria-hidden />
            )}
            Speichern
          </Button>
        ) : null}
      </>
    ) : null;

  const metaPanel = (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Eigenschaften
        </p>
        {editor.map ? (
          <dl className="mt-2 space-y-1 text-sm">
            <div>
              <dt className="text-muted-foreground">Titel</dt>
              <dd className="font-medium">{editor.map.title}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Typ</dt>
              <dd>{editor.map.kind}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Revision</dt>
              <dd>{editor.map.revision}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Keine Auswahl.</p>
        )}
      </div>

      {editingAllowed ? (
        <div className="space-y-2 border-t border-border pt-3">
          <Label htmlFor="atlas-child-title">Detailkarte anlegen</Label>
          <Input
            id="atlas-child-title"
            className="min-h-11"
            value={childTitle}
            onChange={(e) => setChildTitle(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            disabled={editor.saving || !editor.map}
            onClick={() => void editor.createChildMap(childTitle)}
          >
            <Plus className="size-4" aria-hidden />
            Detailkarte verknüpfen
          </Button>
        </div>
      ) : null}

      {editingAllowed ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-medium">Azgaar Fantasy Map</p>
          <p className="text-xs text-muted-foreground">
            Speichert die native <code>.map</code>-Datei in Storage. Zum Weiterbearbeiten
            herunterladen und erneut importieren.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".map,.zip,application/octet-stream"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void editor.importAzgaarMap(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            disabled={editor.saving || !editor.map}
            onClick={() => fileRef.current?.click()}
          >
            <UploadSimple className="size-4" aria-hidden />
            .map importieren
          </Button>
          {editor.map?.azgaarMapStoragePath ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 w-full"
              onClick={() => {
                void worldAtlasService
                  .createSignedUrl(editor.map!.azgaarMapStoragePath!)
                  .then((url) => {
                    window.open(url, '_blank', 'noopener,noreferrer');
                  })
                  .catch((err: unknown) => {
                    console.error(err);
                  });
              }}
            >
              <DownloadSimple className="size-4" aria-hidden />
              .map herunterladen
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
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
        <header
          className={`flex flex-wrap items-center gap-2 px-[max(0px,env(safe-area-inset-left))] pr-[max(0px,env(safe-area-inset-right))] ${protoExact ? 'pb-2' : 'border-b border-border pb-3'
            }`}
          data-atlas-prototype-bar
        >
          {onBack ? (
            <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
              Zurück
            </Button>
          ) : null}
          {!protoExact && !atlasBooting ? (
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold leading-tight text-foreground">
                {editor.map?.title?.trim() || title}
              </h1>
              <p
                className="truncate text-xs text-muted-foreground"
                data-atlas-persist-status={editor.persistStatus}
              >
                {atlasPersistStatusLabelDe(editor.persistStatus)}
              </p>
            </div>
          ) : null}
          {!showUnified && !atlasBooting ? (
            <Sheet open={hierarchyOpen} onOpenChange={setHierarchyOpen}>
              <SheetTrigger asChild>
                <Button type="button" variant="outline" className="min-h-11 @[48rem]:hidden">
                  <MapIcon className="size-4" aria-hidden />
                  Karten
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[min(100%,20rem)]">
                <SheetHeader>
                  <SheetTitle>Kartenhierarchie</SheetTitle>
                </SheetHeader>
                <div className="mt-4">{hierarchyList}</div>
              </SheetContent>
            </Sheet>
          ) : null}
          {showUnified && !protoExact ? (
            <Sheet open={toolsOpen} onOpenChange={setToolsOpen}>
              <SheetTrigger asChild>
                <Button type="button" variant="outline" className="min-h-11 @[64rem]:hidden">
                  Meta
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[min(100%,20rem)]">
                <SheetHeader>
                  <SheetTitle>Atlas</SheetTitle>
                </SheetHeader>
                <div className="mt-4">{metaPanel}</div>
              </SheetContent>
            </Sheet>
          ) : null}
          {editingAllowed && !effectivePlayerView && editor.activePresence.length > 1 ? (
            <span
              data-atlas-collab-presence
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/50 bg-primary/15 px-2.5 text-xs font-semibold text-primary"
              title={`Aktive Bearbeiter: ${editor.activePresence.map((p) => p.displayName).join(', ')}`}
              role="status"
            >
              <Users className="size-3.5" aria-hidden />
              {editor.activePresence.length} GMs aktiv
            </span>
          ) : null}
          {showPlayerPreviewToggle ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-view-toggle
              aria-pressed={gmPlayerPreview}
              aria-label={
                gmPlayerPreview ? 'Zur GM-Ansicht wechseln' : 'Zur Spieleransicht wechseln'
              }
              title={gmPlayerPreview ? 'Zur GM-Ansicht wechseln' : 'Zur Spieleransicht wechseln'}
              onClick={() => setGmPlayerPreview((v) => !v)}
            >
              {gmPlayerPreview ? (
                <EyeSlash className="size-4" aria-hidden />
              ) : (
                <Eye className="size-4" aria-hidden />
              )}
              {gmPlayerPreview ? 'Spieleransicht' : 'GM-Ansicht'}
            </Button>
          ) : null}
          {editingAllowed && editor.map && showUnified && goldenRootEligible ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-golden-reset-open
              disabled={editor.saving}
              onClick={() => {
                setGoldenResetNote(null);
                setGoldenResetOpen(true);
              }}
            >
              <ArrowCounterClockwise className="size-4" aria-hidden />
              Golden
            </Button>
          ) : null}
          {editingAllowed && editor.map && showUnified && !protoExact ? (
            <Button
              type="button"
              className="min-h-11"
              disabled={editor.saving || !editor.dirtyCanvas}
              onClick={() => {
                void editor.saveCanvas();
              }}
            >
              {editor.saving ? (
                <CircleNotch className="size-4 animate-spin" aria-hidden />
              ) : (
                <FloppyDisk className="size-4" aria-hidden />
              )}
              Speichern
            </Button>
          ) : null}
          {editingAllowed &&
            editor.map &&
            showUnified &&
            protoExact &&
            editor.dirtyCanvas &&
            editor.persistStatus !== 'conflict' ? (
            <Button
              type="button"
              className="min-h-11"
              data-atlas-explicit-save
              disabled={editor.saving}
              onClick={() => {
                void editor.saveCanvas();
              }}
            >
              {editor.saving ? (
                <CircleNotch className="size-4 animate-spin" aria-hidden />
              ) : (
                <FloppyDisk className="size-4" aria-hidden />
              )}
              Speichern
            </Button>
          ) : null}
        </header>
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
                  : typeof editor.map?.generatorMeta?.basemapPublicUrl === 'string'
                    ? editor.map.generatorMeta.basemapPublicUrl
                    : terraConaActive
                      ? '/auenwelt/terra-cona-world-map-v8-unlabeled.jpg'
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
          <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Gespeicherte Karten
          </p>
          <p className="mb-2 px-2 text-[11px] text-muted-foreground">
            Persistierte DB-Karten (Demo-Eldoria ist nicht kanonisch).
          </p>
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
              onCreatedNode={(info) => {
                setPlaceNavTick((n) => n + 1);
                if (info.targetMapId) editor.setActiveMapId(info.targetMapId);
              }}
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
