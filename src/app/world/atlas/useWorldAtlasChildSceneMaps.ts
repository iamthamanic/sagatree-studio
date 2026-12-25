/**
 * useWorldAtlasChildSceneMaps — Loads child map VMs for the multi-map scene graph
 * with exponential retry and computes debounced `worldSceneGraph` inputs.
 */
import { useEffect, useMemo, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { tryNodeKindFromPlaceKind } from '../../../domains/world/hierarchy';
import type { WorldPlaceMapLinkVm, WorldPlaceVm } from '../../../domains/world/places';
import {
  atlasMapOwnerPlace,
  atlasMapScaleForKind,
  extractMapFrameFromGeneratorMeta,
  parseUnifiedCanvasDoc,
  type AtlasWorldSceneMapInput,
  type UnifiedCanvasDoc,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import type { AtlasThreeWorldMapSource } from '../../../infrastructure/world/atlas-three';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';

function isNonRetryableAtlasError(reason: unknown): boolean {
  if (reason && typeof reason === 'object' && 'status' in reason) {
    const status = (reason as { status?: unknown }).status;
    if (typeof status === 'number') {
      return status === 401 || status === 403 || status === 404;
    }
  }
  const msg = reason instanceof Error ? reason.message : String(reason ?? '');
  return /\b(42501|P0002|UNAUTHENTICATED|FORBIDDEN|not-authorized|map-not-found|world-not-found|missing-world)\b/i.test(
    msg,
  );
}

export function useWorldAtlasChildSceneMaps(params: {
  readonly worldProfileId: string;
  readonly effectivePlayerView: boolean;
  readonly sagaPublicId: string | null;
  readonly isListScopeSynced: boolean;
  readonly worldRootSummaryId: string | null;
  readonly childSummaryKey: string;
  readonly summaries: readonly { readonly id: string; readonly revision: number }[];
  readonly activeMap: WorldAtlasMapVm | null;
  readonly contentEpoch: number;
  readonly canvasDoc: UnifiedCanvasDoc;
  readonly childMapVms: readonly WorldAtlasMapVm[];
  readonly setChildMapVms: Dispatch<SetStateAction<readonly WorldAtlasMapVm[]>>;
  readonly childMapVmsRef: MutableRefObject<readonly WorldAtlasMapVm[]>;
  readonly worldPlaces: readonly WorldPlaceVm[];
  readonly worldLinks: readonly WorldPlaceMapLinkVm[];
}) {
  const {
    worldProfileId,
    effectivePlayerView,
    sagaPublicId,
    isListScopeSynced,
    worldRootSummaryId,
    childSummaryKey,
    summaries,
    activeMap,
    contentEpoch,
    canvasDoc,
    childMapVms,
    setChildMapVms,
    childMapVmsRef,
    worldPlaces,
    worldLinks,
  } = params;

  const childMapLoadContextRef = useRef<
    readonly [boolean, string | null | undefined, string | null, string] | null
  >(null);
  const [childLoadRetryTick, setChildLoadRetryTick] = useState(0);
  const childLoadRetryCountRef = useRef(0);
  const summariesRef = useRef(summaries);
  summariesRef.current = summaries;

  useEffect(() => {
    childLoadRetryCountRef.current = 0;
  }, [childSummaryKey, effectivePlayerView, sagaPublicId, isListScopeSynced, worldRootSummaryId, worldProfileId]);

  useEffect(() => {
    if (!isListScopeSynced || !childSummaryKey || !worldRootSummaryId || !isHostLibraryEnabled()) {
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

    const otherSummaries = summariesRef.current.filter((s) => s.id !== worldRootSummaryId);
    const wantedIds = new Set(otherSummaries.map((s) => s.id));
    const existingById = new Map(childMapVmsRef.current.map((vm) => [vm.id, vm] as const));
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
      const revokedIds = new Set<string>();
      let hadRetryableRejection = false;
      results.forEach((result, index) => {
        const id = idsToLoad[index];
        if (id && result.status === 'fulfilled' && wantedIds.has(id)) {
          loadedById.set(id, result.value);
        } else if (result.status === 'rejected') {
          if (isNonRetryableAtlasError(result.reason)) {
            if (id) revokedIds.add(id);
          } else {
            hadRetryableRejection = true;
          }
        }
      });
      setChildMapVms((prev) => {
        const nextById = new Map<string, WorldAtlasMapVm>();
        if (!contextChanged) {
          for (const vm of prev) {
            if (wantedIds.has(vm.id) && !loadedById.has(vm.id) && !revokedIds.has(vm.id)) {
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
      if (hadRetryableRejection && childLoadRetryCountRef.current < 3) {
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
  }, [
    childSummaryKey,
    childLoadRetryTick,
    effectivePlayerView,
    sagaPublicId,
    isListScopeSynced,
    worldRootSummaryId,
    worldProfileId,
    childMapVmsRef,
    setChildMapVms,
  ]);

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

  const editorCanvasDocLatestRef = useRef<UnifiedCanvasDoc>(canvasDoc);
  editorCanvasDocLatestRef.current = canvasDoc;
  const [rootDocSyncVersion, setRootDocSyncVersion] = useState(0);
  const lastSyncedRootDocRef = useRef<UnifiedCanvasDoc>(canvasDoc);
  const worldSceneGraphBuiltDocRef = useRef<UnifiedCanvasDoc | null>(null);

  useEffect(() => {
    if (
      canvasDoc === lastSyncedRootDocRef.current &&
      (worldSceneGraphBuiltDocRef.current === null ||
        worldSceneGraphBuiltDocRef.current === canvasDoc)
    ) {
      return;
    }
    const handle = window.setTimeout(() => {
      lastSyncedRootDocRef.current = canvasDoc;
      setRootDocSyncVersion((v) => v + 1);
    }, 120);
    return () => window.clearTimeout(handle);
  }, [canvasDoc]);

  const worldSceneGraph = useMemo(() => {
    if (!activeMap || activeMap.parentMapId !== null || childWorldSceneEntries.maps.length === 0) {
      worldSceneGraphBuiltDocRef.current = null;
      return null;
    }
    worldSceneGraphBuiltDocRef.current = editorCanvasDocLatestRef.current;
    const owner = atlasMapOwnerPlace(activeMap.id, worldPlaces, worldLinks);
    const rootScale = owner
      ? atlasMapScaleForKind(tryNodeKindFromPlaceKind(owner.kind))
      : activeMap.kind === 'scene'
        ? ('interior' as const)
        : activeMap.kind === 'settlement'
          ? ('settlement' as const)
          : ('world' as const);
    const maps: AtlasWorldSceneMapInput[] = [
      { id: activeMap.id, parentAnchor: null, bounds: activeMap.bounds, status: 'ready' },
      ...childWorldSceneEntries.maps,
    ];
    const sources: AtlasThreeWorldMapSource[] = [
      {
        mapId: activeMap.id,
        doc: editorCanvasDocLatestRef.current,
        mapScale: rootScale,
        look: rootScale === 'interior' ? 'indoor' : 'outdoor',
        bounds: activeMap.bounds,
        revisionKey: `${activeMap.revision}:${contentEpoch}:${rootDocSyncVersion}`,
      },
      ...childWorldSceneEntries.sources,
    ];
    return maps.length > 1 ? { maps, sources } : null;
  }, [childWorldSceneEntries, contentEpoch, activeMap, rootDocSyncVersion, worldLinks, worldPlaces]);

  return { editorCanvasDocLatestRef, rootDocSyncVersion, worldSceneGraph };
}
