/**
 * useWorldAtlasHierarchyNav — hierarchy navigation state, fly-to sequencing, and
 * LOD transition completion extracted from WorldAtlasWorkbench.tsx.
 * Location: src/app/world/atlas/useWorldAtlasHierarchyNav.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  createAtlasHierarchyNavState,
  defaultAtlasNavCameraView,
  enterChildMap,
  lodBandFromBreadcrumbDepth,
  navigateBack,
  navigateToAncestor,
  type AtlasHierarchyMapRef,
  type AtlasHierarchyNavState,
  type AtlasMapLoadSession,
  type AtlasNavCameraView,
  type MapFrameMeta,
  type PrefetchChildDecision,
  type WorldAtlasMapSummary,
} from '../../../domains/world/atlas';
import type { AtlasPlaceNavItem } from '../../../domains/world/places';
import { buildChildLocateFrame } from './worldAtlasSpatialHelpers';

export type UseWorldAtlasHierarchyNavOptions = {
  readonly summaries: readonly WorldAtlasMapSummary[];
  readonly breadcrumb: readonly WorldAtlasMapSummary[];
  readonly activeMapId: string | null;
  readonly setActiveMapId: (id: string | null) => boolean;
  readonly prefetchChildMap: (input: {
    readonly childMapId: string;
    readonly childFrame: MapFrameMeta | null;
    readonly contentFingerprint?: string;
  }) => Promise<PrefetchChildDecision>;
  readonly lodSession: AtlasMapLoadSession;
  readonly finishLodTransition: (generation: number) => void;
  readonly placeNav: readonly AtlasPlaceNavItem[];
  readonly atlasSurfaceMode: '3d' | '2d';
  readonly virtualBuildingMetaRef: MutableRefObject<unknown>;
  readonly clearVirtualBuilding: () => void;
};

export function useWorldAtlasHierarchyNav({
  summaries,
  breadcrumb,
  activeMapId,
  setActiveMapId,
  prefetchChildMap,
  lodSession,
  finishLodTransition,
  placeNav,
  atlasSurfaceMode,
  virtualBuildingMetaRef,
  clearVirtualBuilding,
}: UseWorldAtlasHierarchyNavOptions) {
  const [hierarchyNav, setHierarchyNav] = useState<AtlasHierarchyNavState | null>(null);
  const [hierarchyNavNotice, setHierarchyNavNotice] = useState<string | null>(null);
  const liveNavCameraRef = useRef<AtlasNavCameraView>(defaultAtlasNavCameraView());
  const pendingAfterFlyRef = useRef<{
    readonly state: AtlasHierarchyNavState;
    readonly noticeDe: string | null;
  } | null>(null);

  const hierarchyMapRefs: readonly AtlasHierarchyMapRef[] = useMemo(
    () =>
      summaries.map((s) => ({
        id: s.id,
        title: s.title,
        parentMapId: s.parentMapId,
      })),
    [summaries],
  );

  const hierarchyLodBand = useMemo(() => {
    const depth = Math.max(1, breadcrumb.length || 1);
    return lodBandFromBreadcrumbDepth(depth);
  }, [breadcrumb.length]);

  useEffect(() => {
    const id = activeMapId?.trim();
    if (!id) {
      setHierarchyNav(null);
      return;
    }
    setHierarchyNav((prev) => {
      if (prev && prev.activeMapId === id) return prev;
      if (prev && prev.snapshots[id]) {
        return {
          ...prev,
          activeMapId: id,
          pendingFocus: prev.pendingFocus?.mapId === id ? prev.pendingFocus : null,
        };
      }
      return createAtlasHierarchyNavState(id, liveNavCameraRef.current);
    });
  }, [activeMapId]);

  const openMapWithHierarchy = useCallback(
    (nextMapId: string, mode: 'child' | 'ancestor' | 'raw') => {
      if (virtualBuildingMetaRef.current) {
        clearVirtualBuilding();
      }
      const camera = liveNavCameraRef.current;
      const base =
        hierarchyNav ?? createAtlasHierarchyNavState(activeMapId ?? nextMapId, camera);
      if (mode === 'raw' || !activeMapId) {
        if (!setActiveMapId(nextMapId)) return;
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
        if (!setActiveMapId(result.state.activeMapId)) return;
        setHierarchyNav(result.state);
        setHierarchyNavNotice(null);
        pendingAfterFlyRef.current = null;
        return;
      }
      const parentId = activeMapId;
      const childSummary = summaries.find((s) => s.id === nextMapId);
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
      void prefetchChildMap({
        childMapId: nextMapId,
        childFrame,
        contentFingerprint: nextMapId,
      });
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
      if (!setActiveMapId(result.state.activeMapId)) return;
      setHierarchyNav(result.state);
      setHierarchyNavNotice(result.noticeDe);
      pendingAfterFlyRef.current = null;
    },
    [
      activeMapId,
      atlasSurfaceMode,
      clearVirtualBuilding,
      hierarchyMapRefs,
      hierarchyNav,
      placeNav,
      prefetchChildMap,
      setActiveMapId,
      summaries,
      virtualBuildingMetaRef,
    ],
  );

  // ATL2-E04: keep lodSession in `transitioning` until fade completes.
  useEffect(() => {
    if (lodSession.phase !== 'transitioning') return;
    const generation = lodSession.generation;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ms = reduced ? 0 : 280;
    const timer = window.setTimeout(() => {
      finishLodTransition(generation);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [lodSession.phase, lodSession.generation, finishLodTransition]);

  const hierarchyBack = useCallback(() => {
    const base =
      hierarchyNav ??
      (activeMapId ? createAtlasHierarchyNavState(activeMapId, liveNavCameraRef.current) : null);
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
    if (!setActiveMapId(result.state.activeMapId)) return;
    setHierarchyNav(result.state);
    setHierarchyNavNotice(null);
    pendingAfterFlyRef.current = null;
  }, [hierarchyNav, hierarchyMapRefs, activeMapId, setActiveMapId]);

  const consumePendingNavFocus = useCallback(() => {
    setHierarchyNav((prev) => (prev ? { ...prev, pendingFocus: null } : prev));
    const pending = pendingAfterFlyRef.current;
    if (!pending) return;
    pendingAfterFlyRef.current = null;
    if (!setActiveMapId(pending.state.activeMapId)) return;
    setHierarchyNav(pending.state);
    setHierarchyNavNotice(pending.noticeDe);
  }, [setActiveMapId]);

  const recordNavView = useCallback(
    (view: AtlasNavCameraView) => {
      liveNavCameraRef.current = view;
      setHierarchyNav((prev) => {
        if (!prev || !activeMapId) return prev;
        return {
          ...prev,
          snapshots: { ...prev.snapshots, [activeMapId]: view },
        };
      });
    },
    [activeMapId],
  );

  return {
    hierarchyNav,
    hierarchyNavNotice,
    hierarchyLodBand,
    liveNavCameraRef,
    openMapWithHierarchy,
    hierarchyBack,
    consumePendingNavFocus,
    recordNavView,
  };
}
