/**
 * useWorldAtlasEditor — load/list/save hierarchical atlas maps (#702 / #751).
 * Location: src/app/world/atlas/useWorldAtlasEditor.ts
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ATLAS_BOUNDS,
  DORNHAIN_GOLDEN_MAPS,
  DORNHAIN_GOLDEN_PLACES,
  DORNHAIN_WORLD_LAYER_TITLE,
  DORNHAIN_WORLD_MAP_SEED,
  buildDornhainGoldenChildGeneratorMeta,
  buildDornhainUnifiedGeneratorMeta,
  emptyUnifiedCanvasDoc,
  extractWebglRuntimeFromGeneratorMeta,
  type WebglRuntimeState,
  extractDungeonMetaFromGeneratorMeta,
  extractSettlementGeneratorMeta,
  extractUnifiedCanvasFromGeneratorMeta,
  SETTLEMENT_META_KEY,
  hydrateCanvasFromLegacyWebgl,
  independentPrimaryBounds,
  ATLAS_AUTOSAVE_DEBOUNCE_MS,
  ATLAS_COLLAB_PRESENCE_HEARTBEAT_MS,
  ATLAS_REVISION_CONFLICT_DE,
  decideAtlasAutosave,
  isAtlasRevisionConflictMessage,
  isDornhainGoldenRootMap,
  locateChildMapFrame,
  mergeCanonicalAtlasGeometryForPersist,
  mergeDungeonMetaIntoGeneratorMeta,
  mergeMapFrameIntoGeneratorMeta,
  mergeSettlementMetaIntoGeneratorMeta,
  mergeUnifiedCanvasDocs3Way,
  mergeUnifiedCanvasIntoGeneratorMeta,
  normalizeDornhainWorldLayerTitle,
  planDornhainGoldenReset,
  reduceAtlasPersistStatus,
  resolveAtlasCollabConflicts,
  shouldUpgradeDornhainUnifiedToWorld,
  unlocatedChildMapGeneratorMeta,
  atlasLodFallbackActiveMapId,
  beginAtlasMapLoad,
  buildAtlasStreamingAuthScopeKey,
  bumpAtlasMapCacheEpoch,
  cancelAtlasMapLoad,
  completeAtlasMapLoad,
  createAtlasMapLoadSession,
  decidePrefetchChildMap,
  failAtlasMapLoad,
  finishAtlasMapTransition,
  invalidateAtlasMapCache,
  isAtlasMapCacheFresh,
  putAtlasMapCacheEntry,
  shouldApplyAtlasMapLoad,
  LOD_LOAD_FAILED_DE,
  type AtlasCollabConflictResolution,
  type AtlasCollabMergeResult,
  type AtlasCollabPresenceEntry,
  type AtlasMapCacheStore,
  type AtlasMapLoadSession,
  type AtlasPersistStatus,
  type DornhainGoldenResetMode,
  type DungeonGeneratorMeta,
  type MapFrameMeta,
  type PrefetchChildDecision,
  type SettlementGeneratorMeta,
  type UnifiedCanvasDoc,
  type WorldAtlasFeatureCollection,
  type WorldAtlasMapKind,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import { useAuth } from '../../../lib/auth-context';
import { API_AUTH_REQUIRED_DE } from '../../../lib/authenticatedUser';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
import {
  AtlasRevisionConflictError,
  worldAtlasService,
} from '../../../infrastructure/world/world-atlas-service';
import { worldPlaceService } from '../../../infrastructure/world/world-place-service';

export type AtlasCollabConflictState = {
  readonly serverMap: WorldAtlasMapVm;
  readonly localBaseRevision: number;
  readonly baseDoc: UnifiedCanvasDoc;
  readonly localDoc: UnifiedCanvasDoc;
  readonly mergeResult: AtlasCollabMergeResult;
};

export type UseWorldAtlasEditorOptions = {
  readonly worldProfileId: string | null;
  readonly playerView?: boolean;
  readonly canEdit?: boolean;
  /** Required for player projection — list/get must carry saga context. */
  readonly sagaPublicId?: string | null;
};

function pickDefaultMapId(list: readonly WorldAtlasMapSummary[], prev: string | null): string | null {
  if (prev && list.some((m) => m.id === prev)) return prev;
  const world = list.find((m) => m.kind === 'world');
  if (world) return world.id;
  const legacy = list.find((m) => m.kind === 'legacy_tiles');
  return legacy?.id ?? list[0]?.id ?? null;
}

export function useWorldAtlasEditor({
  worldProfileId,
  playerView = false,
  canEdit = false,
  sagaPublicId = null,
}: UseWorldAtlasEditorOptions) {
  const { hasJwtSession, ensureJwtSession, isLoading: authLoading } = useAuth();
  const [summaries, setSummaries] = useState<WorldAtlasMapSummary[]>([]);
  const [activeMapId, setActiveMapId] = useState<string | null>(null);
  const [map, setMap] = useState<WorldAtlasMapVm | null>(null);
  // True on first paint when a world id is present — avoids one commit of non-protoExact chrome.
  const [loading, setLoading] = useState(() => Boolean(worldProfileId?.trim()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [persistStatus, setPersistStatus] = useState<AtlasPersistStatus>('clean');
  const [dirtyLayers, setDirtyLayers] = useState<WorldAtlasFeatureCollection | null>(null);
  const [canvasDoc, setCanvasDoc] = useState<UnifiedCanvasDoc>(emptyUnifiedCanvasDoc(true));
  const [webglRuntime, setWebglRuntime] = useState<WebglRuntimeState | null>(null);
  const [dirtyCanvas, setDirtyCanvas] = useState(false);
  const [dungeonMeta, setDungeonMeta] = useState<DungeonGeneratorMeta | null>(null);
  const [settlementMeta, setSettlementMeta] = useState<SettlementGeneratorMeta | null>(null);
  const [collabConflict, setCollabConflict] = useState<AtlasCollabConflictState | null>(null);
  const collabConflictRef = useRef<AtlasCollabConflictState | null>(null);
  collabConflictRef.current = collabConflict;
  const [activePresence, setActivePresence] = useState<readonly AtlasCollabPresenceEntry[]>([]);
  const baseCanvasDocRef = useRef<UnifiedCanvasDoc>(emptyUnifiedCanvasDoc(true));
  const presenceClientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `atlas-${Math.random().toString(36).slice(2, 10)}`,
  );
  /**
   * Bumps only when map content is replaced from outside the editor (load, reload, reset,
   * import). Own autosaves keep it stable so editors are not remounted mid-session.
   */
  const [contentEpoch, setContentEpoch] = useState(0);
  const bumpContentEpoch = useCallback(() => setContentEpoch((n) => n + 1), []);
  /** ATL2-E04: hierarchy LOD load session + soft map cache. */
  const [lodSession, setLodSession] = useState<AtlasMapLoadSession>(() =>
    createAtlasMapLoadSession(null),
  );
  const [mapCache, setMapCache] = useState<AtlasMapCacheStore>({});
  const mapRef = useRef(map);
  mapRef.current = map;
  const dirtyLayersRef = useRef(dirtyLayers);
  dirtyLayersRef.current = dirtyLayers;
  const dirtyCanvasRef = useRef(dirtyCanvas);
  dirtyCanvasRef.current = dirtyCanvas;
  const canvasDocRef = useRef(canvasDoc);
  canvasDocRef.current = canvasDoc;
  const webglRuntimeRef = useRef(webglRuntime);
  webglRuntimeRef.current = webglRuntime;
  const dungeonMetaRef = useRef(dungeonMeta);
  dungeonMetaRef.current = dungeonMeta;
  const settlementMetaRef = useRef(settlementMeta);
  settlementMetaRef.current = settlementMeta;
  const lodSessionRef = useRef(lodSession);
  lodSessionRef.current = lodSession;
  const mapCacheRef = useRef(mapCache);
  mapCacheRef.current = mapCache;
  /** Warm VMs from ATL2-E04 prefetch — strictly scoped by `cacheScopeKey::mapId`. */
  const cacheScopeKey = buildAtlasStreamingAuthScopeKey({
    worldId: worldProfileId ?? '',
    isPlayerView: playerView,
    sagaPublicId,
  });
  const cacheScopeKeyRef = useRef(cacheScopeKey);
  cacheScopeKeyRef.current = cacheScopeKey;
  const [loadedScopeKey, setLoadedScopeKey] = useState<string | null>(null);
  const [listScopeKey, setListScopeKey] = useState<string | null>(null);
  const listScopeKeyRef = useRef<string | null>(null);
  listScopeKeyRef.current = listScopeKey;
  const summariesRef = useRef<readonly WorldAtlasMapSummary[]>(summaries);
  summariesRef.current = summaries;
  const prefetchedVmRef = useRef<Record<string, WorldAtlasMapVm>>({});
  const listGenRef = useRef(0);
  const activeMapIdRef = useRef(activeMapId);
  activeMapIdRef.current = activeMapId;
  const saveInFlightRef = useRef(false);
  /** Shared write queue serializing regular canvas autosave/save with multi-map SCM persistence. */
  const writeQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const persistStatusRef = useRef<AtlasPersistStatus>('clean');
  persistStatusRef.current = persistStatus;
  const pendingOpsRef = useRef(0);
  const lastEditAtRef = useRef(0);

  const bumpPersist = useCallback((event: Parameters<typeof reduceAtlasPersistStatus>[1]) => {
    setPersistStatus((prev) => reduceAtlasPersistStatus(prev, event));
  }, []);

  const noteLocalEdit = useCallback(() => {
    pendingOpsRef.current += 1;
    lastEditAtRef.current = Date.now();
    bumpPersist({ type: 'edit' });
  }, [bumpPersist]);

  const reloadList = useCallback(async () => {
    const id = worldProfileId?.trim() ?? '';
    if (!id) {
      setSummaries([]);
      setActiveMapId(null);
      setMap(null);
      return;
    }
    if (authLoading) return;
    // FE-HOST-07: host library uses Better Auth cookies — no GoTrue JWT reconnect.
    if (!isHostLibraryEnabled() && !hasJwtSession) {
      const ok = await ensureJwtSession();
      if (!ok) {
        setError(API_AUTH_REQUIRED_DE);
        setSummaries([]);
        return;
      }
    }
    const listGen = ++listGenRef.current;
    const reqScopeKey = cacheScopeKeyRef.current;
    setLoading(true);
    setError(null);
    try {
      const listOpts = { playerView, sagaPublicId };
      let list =
        canEdit && !playerView
          ? await worldAtlasService.ensureRoot(id)
          : await worldAtlasService.listMaps(id, listOpts);
      if (listGen !== listGenRef.current || reqScopeKey !== cacheScopeKeyRef.current) return;

      // Ensure a non-legacy world root so Unified Canvas is the default path.
      // Dornhain geometry comes from DB seed (098); here only a blank non-demo canvas.
      if (canEdit && !playerView && !list.some((m) => m.kind === 'world')) {
        await worldAtlasService.upsertMap({
          worldProfileId: id,
          mapId: null,
          parentMapId: null,
          kind: 'world',
          title: DORNHAIN_WORLD_LAYER_TITLE,
          bounds: DEFAULT_ATLAS_BOUNDS,
          layers: { type: 'FeatureCollection', features: [] },
          generatorMeta: {
            engine: 'unified_canvas',
            unifiedCanvas: emptyUnifiedCanvasDoc(false),
          },
        });
        list = await worldAtlasService.listMaps(id, listOpts);
        if (listGen !== listGenRef.current || reqScopeKey !== cacheScopeKeyRef.current) return;
      }

      setSummaries(
        list.map((m) =>
          m.kind === 'world' ? { ...m, title: normalizeDornhainWorldLayerTitle(m.title) } : m,
        ),
      );
      if (list.length === 0) {
        setActiveMapId(null);
        setMap(null);
        setError(null);
      } else {
        setActiveMapId((prev) => pickDefaultMapId(list, prev));
      }
      setListScopeKey(reqScopeKey);
    } catch (err) {
      if (listGen !== listGenRef.current || reqScopeKey !== cacheScopeKeyRef.current) return;
      setError(err instanceof Error ? err.message : 'Atlas konnte nicht geladen werden.');
      setSummaries([]);
    } finally {
      if (listGen === listGenRef.current) {
        setLoading(false);
      }
    }
  }, [worldProfileId, canEdit, playerView, sagaPublicId, hasJwtSession, ensureJwtSession, authLoading]);

  useEffect(() => {
    prefetchedVmRef.current = {};
    mapCacheRef.current = {};
    setMapCache({});
    const nextSession = bumpAtlasMapCacheEpoch(lodSessionRef.current);
    lodSessionRef.current = nextSession;
    setLodSession(nextSession);
    setLoadedScopeKey(null);
    setListScopeKey(null);
  }, [cacheScopeKey]);

  useEffect(() => {
    void reloadList();
  }, [reloadList]);

  const applyLoadedMapVm = useCallback((vm: WorldAtlasMapVm, scopeKey = cacheScopeKeyRef.current) => {
    const parsed = extractUnifiedCanvasFromGeneratorMeta(vm.generatorMeta);
    const upgrade = shouldUpgradeDornhainUnifiedToWorld(vm.generatorMeta, parsed);
    const nextTitle = normalizeDornhainWorldLayerTitle(vm.title);
    const titleChanged = nextTitle !== vm.title;
    const fingerprint = `${scopeKey}:${vm.id}:${String(vm.updatedAt ?? '')}:${upgrade ? 'up' : 'ok'}`;
    if (upgrade) {
      const worldMeta = buildDornhainUnifiedGeneratorMeta();
      const worldDoc =
        extractUnifiedCanvasFromGeneratorMeta(worldMeta) ?? emptyUnifiedCanvasDoc(false);
      setMap({ ...vm, title: nextTitle, generatorMeta: { ...vm.generatorMeta, ...worldMeta } });
      baseCanvasDocRef.current = worldDoc;
      setCanvasDoc(worldDoc);
      setWebglRuntime(extractWebglRuntimeFromGeneratorMeta(worldMeta));
      setDirtyCanvas(true);
      setPersistStatus((prev) => reduceAtlasPersistStatus(prev, { type: 'edit' }));
    } else if (titleChanged) {
      const hydrated = hydrateCanvasFromLegacyWebgl(vm.generatorMeta, true);
      setMap({ ...vm, title: nextTitle });
      baseCanvasDocRef.current = hydrated.canvas;
      setCanvasDoc(hydrated.canvas);
      setWebglRuntime(hydrated.runtime);
      setDirtyCanvas(true);
      setPersistStatus((prev) => reduceAtlasPersistStatus(prev, { type: 'edit' }));
    } else {
      const hydrated = hydrateCanvasFromLegacyWebgl(vm.generatorMeta, true);
      setMap(vm);
      baseCanvasDocRef.current = hydrated.canvas;
      setCanvasDoc(hydrated.canvas);
      setWebglRuntime(hydrated.runtime);
      if (hydrated.migrated) {
        setDirtyCanvas(true);
        setPersistStatus((prev) => reduceAtlasPersistStatus(prev, { type: 'edit' }));
      } else {
        setDirtyCanvas(false);
        setPersistStatus((prev) => reduceAtlasPersistStatus(prev, { type: 'reload' }));
      }
    }
    if (upgrade || titleChanged) {
      setSummaries((prev) =>
        prev.map((s) => (s.id === vm.id ? { ...s, title: nextTitle } : s)),
      );
    }
    setDirtyLayers(null);
    setDungeonMeta(extractDungeonMetaFromGeneratorMeta(vm.generatorMeta));
    setSettlementMeta(extractSettlementGeneratorMeta(vm.generatorMeta));
    setMapCache((prev) =>
      putAtlasMapCacheEntry(prev, {
        mapId: vm.id,
        contentFingerprint: fingerprint,
        cachedAtEpoch: lodSessionRef.current.cacheEpoch,
      }),
    );
    prefetchedVmRef.current[`${scopeKey}::${vm.id}`] = vm;
    setLoadedScopeKey(scopeKey);
    return fingerprint;
  }, []);

  const activeSummaryListed = Boolean(activeMapId && summaries.some((s) => s.id === activeMapId));

  useEffect(() => {
    const id = activeMapId;
    if (!id) {
      setMap(null);
      setCollabConflict(null);
      baseCanvasDocRef.current = emptyUnifiedCanvasDoc(true);
      setDirtyLayers(null);
      setCanvasDoc(emptyUnifiedCanvasDoc(true));
      setWebglRuntime(null);
      setDirtyCanvas(false);
      setDungeonMeta(null);
      setSettlementMeta(null);
      setLodSession((prev) => cancelAtlasMapLoad(prev));
      return;
    }
    // Never fetch a map with a stale GM activeMapId while playerView/scope list is reloading.
    if (listScopeKey !== cacheScopeKey) {
      return;
    }
    if (playerView && !activeSummaryListed) {
      setMap(null);
      setError(null);
      setLoading(false);
      return;
    }
    const reqScopeKey = cacheScopeKey;
    // ATL2-E04: generation token cancels stale loads on rapid hierarchy drill.
    const started = beginAtlasMapLoad(lodSessionRef.current, id, 'loading');
    const generation = started.generation;
    lodSessionRef.current = started;
    setLodSession(started);
    setLoading(true);
    setError(null);
    let disposed = false;

    const commitVm = (vm: WorldAtlasMapVm) => {
      if (disposed || reqScopeKey !== cacheScopeKeyRef.current) return;
      if (!shouldApplyAtlasMapLoad(lodSessionRef.current, generation, id)) return;
      // Stay in `transitioning` until the workbench fade completes (Codex P2).
      const transitioned = completeAtlasMapLoad(lodSessionRef.current, generation, id);
      lodSessionRef.current = transitioned;
      setLodSession(transitioned);
      applyLoadedMapVm(vm, reqScopeKey);
      bumpContentEpoch();
    };

    const warmed = prefetchedVmRef.current[`${reqScopeKey}::${id}`];
    const warmedFp =
      warmed != null
        ? `${reqScopeKey}:${warmed.id}:${String(warmed.updatedAt ?? '')}:${
            shouldUpgradeDornhainUnifiedToWorld(
              warmed.generatorMeta,
              extractUnifiedCanvasFromGeneratorMeta(warmed.generatorMeta),
            )
              ? 'up'
              : 'ok'
          }`
        : null;
    if (
      warmed &&
      warmedFp &&
      isAtlasMapCacheFresh(mapCacheRef.current, id, warmedFp, lodSessionRef.current.cacheEpoch)
    ) {
      commitVm(warmed);
      if (!disposed && lodSessionRef.current.generation === generation) setLoading(false);
      return () => {
        disposed = true;
      };
    }

    void worldAtlasService
      .getMap(id, playerView, sagaPublicId)
      .then((vm) => {
        commitVm(vm);
      })
      .catch((err: unknown) => {
        if (disposed) return;
        if (!shouldApplyAtlasMapLoad(lodSessionRef.current, generation, id)) return;
        const failed = failAtlasMapLoad(
          lodSessionRef.current,
          generation,
          err instanceof Error ? err.message : LOD_LOAD_FAILED_DE,
        );
        lodSessionRef.current = failed;
        setLodSession(failed);
        setError(err instanceof Error ? err.message : LOD_LOAD_FAILED_DE);
        // Keep previous map mounted; roll React activeMapId back to last ready tip.
        const fallback = atlasLodFallbackActiveMapId(failed);
        if (fallback && fallback !== id) {
          setActiveMapId(fallback);
        } else if (!fallback) {
          setMap(null);
        }
      })
      .finally(() => {
        if (disposed) return;
        if (lodSessionRef.current.generation === generation) setLoading(false);
      });
    return () => {
      disposed = true;
      if (
        lodSessionRef.current.generation === generation &&
        (lodSessionRef.current.phase === 'loading' ||
          lodSessionRef.current.phase === 'prefetching')
      ) {
        const cancelled = cancelAtlasMapLoad(lodSessionRef.current);
        lodSessionRef.current = cancelled;
        setLodSession(cancelled);
      }
    };
  }, [activeMapId, activeSummaryListed, playerView, sagaPublicId, cacheScopeKey, listScopeKey, bumpContentEpoch, applyLoadedMapVm]);

  /** ATL2-E04: finish parent→child fade once UI animation completes. */
  const finishLodTransition = useCallback((generation: number) => {
    const next = finishAtlasMapTransition(lodSessionRef.current, generation);
    lodSessionRef.current = next;
    setLodSession(next);
  }, []);

  /**
   * ATL2-E04: actually prefetch a located child (getMap + soft cache).
   * Does not bump the active load generation (avoids cancelling an in-flight tip).
   */
  const prefetchChildMap = useCallback(
    async (input: {
      readonly childMapId: string;
      readonly childFrame: MapFrameMeta | null;
      readonly contentFingerprint?: string;
    }): Promise<PrefetchChildDecision> => {
      const id = input.childMapId.trim();
      const reqScopeKey = buildAtlasStreamingAuthScopeKey({
        worldId: worldProfileId ?? '',
        isPlayerView: playerView,
        sagaPublicId,
      });
      const prefetchKey = `${reqScopeKey}::${id}`;
      const fingerprintHint = `${reqScopeKey}:${(input.contentFingerprint ?? id).trim() || id}`;
      const decision = decidePrefetchChildMap({
        childMapId: id,
        childFrame: input.childFrame,
        cache: mapCacheRef.current,
        contentFingerprint: fingerprintHint,
        cacheEpoch: lodSessionRef.current.cacheEpoch,
      });
      if (!decision.ok) return decision;
      if (
        reqScopeKey !== cacheScopeKeyRef.current ||
        listScopeKeyRef.current !== reqScopeKey ||
        !summariesRef.current.some((s) => s.id === id)
      ) {
        return { ok: false, reasonDe: LOD_LOAD_FAILED_DE };
      }
      if (decision.reason === 'cache-hit' && prefetchedVmRef.current[prefetchKey]) {
        return decision;
      }
      try {
        const vm = await worldAtlasService.getMap(id, playerView, sagaPublicId);
        if (reqScopeKey !== cacheScopeKeyRef.current || listScopeKeyRef.current !== reqScopeKey) {
          return { ok: false, reasonDe: LOD_LOAD_FAILED_DE };
        }
        const fingerprint = `${reqScopeKey}:${vm.id}:${String(vm.updatedAt ?? '')}:${
          shouldUpgradeDornhainUnifiedToWorld(
            vm.generatorMeta,
            extractUnifiedCanvasFromGeneratorMeta(vm.generatorMeta),
          )
            ? 'up'
            : 'ok'
        }`;
        prefetchedVmRef.current[prefetchKey] = vm;
        setMapCache((prev) =>
          putAtlasMapCacheEntry(prev, {
            mapId: id,
            contentFingerprint: fingerprint,
            cachedAtEpoch: lodSessionRef.current.cacheEpoch,
          }),
        );
        return { ok: true, reason: 'prefetch' };
      } catch {
        return { ok: false, reasonDe: LOD_LOAD_FAILED_DE };
      }
    },
    [worldProfileId, playerView, sagaPublicId],
  );

  const updateCanvasDoc = useCallback(
    (next: UnifiedCanvasDoc) => {
      canvasDocRef.current = next;
      setCanvasDoc(next);
      dirtyCanvasRef.current = true;
      setDirtyCanvas(true);
      noteLocalEdit();
    },
    [noteLocalEdit],
  );

  /**
   * Sync the in-memory root canvas document for SCM-owned multi-map persistence without
   * marking `dirtyCanvas` or triggering the independent regular autosave timer.
   */
  const syncCanvasDocSilently = useCallback((next: UnifiedCanvasDoc) => {
    canvasDocRef.current = next;
    setCanvasDoc(next);
  }, []);

  const getLatestMap = useCallback(() => mapRef.current, []);
  const getLatestCanvasDoc = useCallback(() => canvasDocRef.current, []);

  /**
   * Serialize any persistence task (regular `saveCanvas` or multi-map SCM transaction)
   * onto a single FIFO queue and reflect `saving` state so autosave never overlaps SCM writes.
   */
  const runSerializedPersist = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = async (): Promise<T> => {
      saveInFlightRef.current = true;
      setSaving(true);
      try {
        return await task();
      } finally {
        saveInFlightRef.current = false;
        setSaving(false);
      }
    };
    const next = writeQueueRef.current.then(run, run);
    writeQueueRef.current = next;
    return next;
  }, []);

  const updateDungeonMeta = useCallback(
    (next: DungeonGeneratorMeta | null) => {
      setDungeonMeta(next);
      setDirtyCanvas(true);
      noteLocalEdit();
    },
    [noteLocalEdit],
  );

  const updateSettlementMeta = useCallback(
    (next: SettlementGeneratorMeta | null) => {
      setSettlementMeta(next);
      setDirtyCanvas(true);
      noteLocalEdit();
    },
    [noteLocalEdit],
  );

  const updateWebglRuntime = useCallback(
    (next: WebglRuntimeState | null) => {
      setWebglRuntime(next);
      setDirtyCanvas(true);
      noteLocalEdit();
    },
    [noteLocalEdit],
  );

  const invalidateMapLodCache = useCallback((mapId: string) => {
    const scope = cacheScopeKeyRef.current;
    delete prefetchedVmRef.current[`${scope}::${mapId}`];
    setMapCache((prev) => invalidateAtlasMapCache(prev, mapId));
    setLodSession((prev) => {
      const nextSession = bumpAtlasMapCacheEpoch(prev);
      lodSessionRef.current = nextSession;
      return nextSession;
    });
  }, []);

  const reloadActiveMap = useCallback(async () => {
    const id = activeMapId?.trim();
    if (!id) return;
    const reqScopeKey = buildAtlasStreamingAuthScopeKey({
      worldId: worldProfileId ?? '',
      isPlayerView: playerView,
      sagaPublicId,
    });
    if (reqScopeKey !== cacheScopeKeyRef.current || listScopeKeyRef.current !== reqScopeKey) return;
    setLoading(true);
    setError(null);
    try {
      const next = await worldAtlasService.getMap(id, playerView, sagaPublicId);
      if (
        activeMapIdRef.current !== id ||
        reqScopeKey !== cacheScopeKeyRef.current ||
        listScopeKeyRef.current !== reqScopeKey
      ) {
        return;
      }
      invalidateMapLodCache(id);
      setMap(next);
      setCollabConflict(null);
      const hydrated = hydrateCanvasFromLegacyWebgl(next.generatorMeta, true);
      baseCanvasDocRef.current = hydrated.canvas;
      canvasDocRef.current = hydrated.canvas;
      setCanvasDoc(hydrated.canvas);
      setWebglRuntime(hydrated.runtime);
      setDungeonMeta(extractDungeonMetaFromGeneratorMeta(next.generatorMeta));
      setSettlementMeta(extractSettlementGeneratorMeta(next.generatorMeta));
      dirtyCanvasRef.current = hydrated.migrated;
      setDirtyCanvas(hydrated.migrated);
      pendingOpsRef.current = 0;
      setDirtyLayers(null);
      bumpContentEpoch();
      bumpPersist({ type: hydrated.migrated ? 'edit' : 'reload' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Karte konnte nicht neu geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [activeMapId, worldProfileId, playerView, sagaPublicId, bumpPersist, bumpContentEpoch]);

  const persistActiveCanvas = useCallback(
    async (onlyIfDirty: boolean) => {
      const currentMap = mapRef.current;
      if (!currentMap || !canEdit) return;
      if (onlyIfDirty && !dirtyCanvasRef.current && dirtyLayersRef.current === null) {
        return;
      }
      setError(null);
      bumpPersist({ type: 'save_start' });
      const sentDoc = canvasDocRef.current;
      const sentRuntime = webglRuntimeRef.current;
      const dungeonMeta = dungeonMetaRef.current;
      const settlementMeta = settlementMetaRef.current;
      const sentLayers = dirtyLayersRef.current;
      try {
        // ATL2-B04: persist geometry only via unifiedCanvas; strip webglRuntimeV3 geometry shadow.
        let generatorMeta = mergeCanonicalAtlasGeometryForPersist(
          currentMap.generatorMeta,
          sentDoc,
          sentRuntime,
        );
        if (dungeonMeta) {
          generatorMeta = mergeDungeonMetaIntoGeneratorMeta(generatorMeta, dungeonMeta);
        }
        if (settlementMeta) {
          generatorMeta = mergeSettlementMetaIntoGeneratorMeta(generatorMeta, settlementMeta);
        } else if (SETTLEMENT_META_KEY in generatorMeta) {
          const nextMeta = { ...generatorMeta };
          delete nextMeta[SETTLEMENT_META_KEY];
          generatorMeta = nextMeta;
        }
        const next = await worldAtlasService.upsertMap({
          worldProfileId: currentMap.worldProfileId,
          mapId: currentMap.id,
          parentMapId: currentMap.parentMapId,
          kind: currentMap.kind === 'legacy_tiles' ? 'world' : currentMap.kind,
          title: currentMap.title,
          sortOrder: currentMap.sortOrder,
          bounds: currentMap.bounds,
          layers: sentLayers ?? currentMap.layers,
          basemapStoragePath: currentMap.basemapStoragePath,
          azgaarMapStoragePath: currentMap.azgaarMapStoragePath,
          generatorMeta,
          expectedRevision: currentMap.revision,
        });
        if (activeMapIdRef.current !== currentMap.id) return;
        mapRef.current = next;
        setMap(next);
        setCollabConflict(null);
        // Edits made while the request was in flight stay dirty for the next autosave.
        const editedDuringSave =
          canvasDocRef.current !== sentDoc ||
          webglRuntimeRef.current !== sentRuntime ||
          dungeonMetaRef.current !== dungeonMeta ||
          settlementMetaRef.current !== settlementMeta ||
          dirtyLayersRef.current !== sentLayers;
        if (!editedDuringSave) {
          const parsed = extractUnifiedCanvasFromGeneratorMeta(next.generatorMeta);
          const resolvedDoc = parsed ?? sentDoc;
          baseCanvasDocRef.current = resolvedDoc;
          canvasDocRef.current = resolvedDoc;
          setCanvasDoc(resolvedDoc);
          setWebglRuntime(extractWebglRuntimeFromGeneratorMeta(next.generatorMeta));
          setDungeonMeta(extractDungeonMetaFromGeneratorMeta(next.generatorMeta));
          setSettlementMeta(extractSettlementGeneratorMeta(next.generatorMeta));
          dirtyCanvasRef.current = false;
          setDirtyCanvas(false);
          if (sentLayers !== null) setDirtyLayers(null);
          pendingOpsRef.current = 0;
        } else {
          baseCanvasDocRef.current =
            extractUnifiedCanvasFromGeneratorMeta(next.generatorMeta) ?? sentDoc;
        }
        bumpPersist({ type: 'save_ok' });
        invalidateMapLodCache(currentMap.id);
        if (editedDuringSave) {
          noteLocalEdit();
        }
        await reloadList();
      } catch (err) {
        if (activeMapIdRef.current !== currentMap.id) return;
        if (!playerView && err instanceof AtlasRevisionConflictError && err.serverMap) {
          const remoteMap = err.serverMap;
          const remoteDoc =
            extractUnifiedCanvasFromGeneratorMeta(remoteMap.generatorMeta) ??
            emptyUnifiedCanvasDoc(false);
          const mergeResult = mergeUnifiedCanvasDocs3Way(
            baseCanvasDocRef.current,
            sentDoc,
            remoteDoc,
          );
          if (mergeResult.conflicts.length === 0) {
            try {
              let mergedMeta = mergeCanonicalAtlasGeometryForPersist(
                remoteMap.generatorMeta,
                mergeResult.merged,
                sentRuntime,
              );
              if (dungeonMeta) {
                mergedMeta = mergeDungeonMetaIntoGeneratorMeta(mergedMeta, dungeonMeta);
              }
              if (settlementMeta) {
                mergedMeta = mergeSettlementMetaIntoGeneratorMeta(mergedMeta, settlementMeta);
              } else if (SETTLEMENT_META_KEY in mergedMeta) {
                const nextMeta = { ...mergedMeta };
                delete nextMeta[SETTLEMENT_META_KEY];
                mergedMeta = nextMeta;
              }
              const retried = await worldAtlasService.upsertMap({
                worldProfileId: remoteMap.worldProfileId,
                mapId: remoteMap.id,
                parentMapId: remoteMap.parentMapId,
                kind: remoteMap.kind === 'legacy_tiles' ? 'world' : remoteMap.kind,
                title: remoteMap.title,
                sortOrder: remoteMap.sortOrder,
                bounds: remoteMap.bounds,
                layers: sentLayers ?? remoteMap.layers,
                basemapStoragePath: remoteMap.basemapStoragePath,
                azgaarMapStoragePath: remoteMap.azgaarMapStoragePath,
                generatorMeta: mergedMeta,
                expectedRevision: remoteMap.revision,
              });
              if (activeMapIdRef.current !== currentMap.id) return;
              const resolvedDoc =
                extractUnifiedCanvasFromGeneratorMeta(retried.generatorMeta) ?? mergeResult.merged;
              mapRef.current = retried;
              setMap(retried);
              baseCanvasDocRef.current = resolvedDoc;
              setCollabConflict(null);
              invalidateMapLodCache(currentMap.id);
              const editedDuringRetry =
                canvasDocRef.current !== sentDoc ||
                webglRuntimeRef.current !== sentRuntime ||
                dungeonMetaRef.current !== dungeonMeta ||
                settlementMetaRef.current !== settlementMeta ||
                dirtyLayersRef.current !== sentLayers;
              if (!editedDuringRetry) {
                canvasDocRef.current = resolvedDoc;
                setCanvasDoc(resolvedDoc);
                dirtyCanvasRef.current = false;
                setDirtyCanvas(false);
                if (sentLayers !== null) setDirtyLayers(null);
                pendingOpsRef.current = 0;
                bumpContentEpoch();
              } else {
                noteLocalEdit();
              }
              bumpPersist({ type: 'save_ok' });
              await reloadList();
              return;
            } catch (retryErr) {
              if (activeMapIdRef.current !== currentMap.id) return;
              if (retryErr instanceof AtlasRevisionConflictError && retryErr.serverMap) {
                const retryRemoteDoc =
                  extractUnifiedCanvasFromGeneratorMeta(retryErr.serverMap.generatorMeta) ??
                  emptyUnifiedCanvasDoc(false);
                const latestLocalDoc =
                  canvasDocRef.current !== sentDoc ? canvasDocRef.current : sentDoc;
                const retryMerge = mergeUnifiedCanvasDocs3Way(
                  baseCanvasDocRef.current,
                  latestLocalDoc,
                  retryRemoteDoc,
                );
                setCollabConflict({
                  serverMap: retryErr.serverMap,
                  localBaseRevision: currentMap.revision,
                  baseDoc: baseCanvasDocRef.current,
                  localDoc: latestLocalDoc,
                  mergeResult: retryMerge,
                });
                setError(ATLAS_REVISION_CONFLICT_DE);
                bumpPersist({ type: 'save_fail', conflict: true });
                throw retryErr;
              }
              const retryMsg =
                retryErr instanceof Error ? retryErr.message : 'Speichern fehlgeschlagen.';
              setError(retryMsg);
              bumpPersist({
                type: 'save_fail',
                conflict: isAtlasRevisionConflictMessage(retryMsg),
              });
              throw retryErr;
            }
          }
          const latestLocalDoc = canvasDocRef.current !== sentDoc ? canvasDocRef.current : sentDoc;
          const activeMerge =
            latestLocalDoc !== sentDoc
              ? mergeUnifiedCanvasDocs3Way(baseCanvasDocRef.current, latestLocalDoc, remoteDoc)
              : mergeResult;
          setCollabConflict({
            serverMap: remoteMap,
            localBaseRevision: currentMap.revision,
            baseDoc: baseCanvasDocRef.current,
            localDoc: latestLocalDoc,
            mergeResult: activeMerge,
          });
          setError(ATLAS_REVISION_CONFLICT_DE);
          bumpPersist({ type: 'save_fail', conflict: true });
          throw err;
        }
        const message = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
        const conflict = isAtlasRevisionConflictMessage(message);
        setError(message);
        bumpPersist({ type: 'save_fail', conflict });
        throw err;
      }
    },
    [canEdit, reloadList, bumpPersist, noteLocalEdit],
  );

  const saveCanvas = useCallback(async () => {
    if (!map || !canEdit) return;
    await runSerializedPersist(() => persistActiveCanvas(false));
  }, [map, canEdit, runSerializedPersist, persistActiveCanvas]);

  const autosaveCanvas = useCallback(async () => {
    if (!mapRef.current || !canEdit) return;
    await runSerializedPersist(() => persistActiveCanvas(true));
  }, [canEdit, runSerializedPersist, persistActiveCanvas]);

  const saveLayers = useCallback(
    async (layers: WorldAtlasFeatureCollection) => {
      if (!map || !canEdit) return;
      setSaving(true);
      setError(null);
      try {
        const next = await worldAtlasService.upsertMap({
          worldProfileId: map.worldProfileId,
          mapId: map.id,
          parentMapId: map.parentMapId,
          kind: map.kind,
          title: map.title,
          sortOrder: map.sortOrder,
          bounds: map.bounds,
          layers,
          basemapStoragePath: map.basemapStoragePath,
          azgaarMapStoragePath: map.azgaarMapStoragePath,
          generatorMeta: map.generatorMeta,
          expectedRevision: map.revision,
        });
        setMap(next);
        setDirtyLayers(null);
        await reloadList();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [map, canEdit, reloadList],
  );

  const createChildMap = useCallback(
    async (
      title: string,
      options?: {
        readonly kind?: WorldAtlasMapKind;
        readonly generatorMeta?: Readonly<Record<string, unknown>>;
      },
    ): Promise<WorldAtlasMapVm | null> => {
      if (!map || !canEdit || !worldProfileId) return null;
      setSaving(true);
      setError(null);
      try {
        const kind = options?.kind && options.kind !== 'legacy_tiles' ? options.kind : 'region';
        // #722: own local frame — never clone parent bounds.
        const next = await worldAtlasService.upsertMap({
          worldProfileId,
          mapId: null,
          parentMapId: map.id,
          kind,
          title: title.trim() || 'Detailkarte',
          bounds: independentPrimaryBounds(),
          layers: { type: 'FeatureCollection', features: [] },
          generatorMeta: unlocatedChildMapGeneratorMeta({
            ...(options?.generatorMeta ?? {}),
          }),
        });
        await reloadList();
        setActiveMapId(next.id);
        return next;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Detailkarte fehlgeschlagen.');
        return null;
      } finally {
        setSaving(false);
      }
    },
    [map, canEdit, worldProfileId, reloadList],
  );

  /**
   * Persist a parent-space locate rect onto a child primary map (#722 Steps 3+4).
   * Call while the parent map is active; does not invent meters.
   */
  const locateChildOnParent = useCallback(
    async (input: {
      readonly childMapId: string;
      readonly minX: number;
      readonly minY: number;
      readonly maxX: number;
      readonly maxY: number;
      readonly rotationRad?: number;
      readonly metersPerUnit?: number | null;
      /** When set, also upsert an overview pin on the parent map. */
      readonly childPlaceId?: string | null;
    }): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }> => {
      if (!map || !canEdit || !worldProfileId) {
        return { ok: false, reason: 'Keine Bearbeitungsrechte oder keine Elternkarte.' };
      }
      const childMapId = input.childMapId.trim();
      if (!childMapId || childMapId === map.id) {
        return { ok: false, reason: 'Kindkarte fehlt oder ist die aktuelle Karte.' };
      }
      const located = locateChildMapFrame({
        parentMapId: map.id,
        minX: input.minX,
        minY: input.minY,
        maxX: input.maxX,
        maxY: input.maxY,
        rotationRad: input.rotationRad,
        metersPerUnit: input.metersPerUnit,
      });
      if (located.ok === false) {
        setError(located.reason);
        return { ok: false, reason: located.reason };
      }
      setSaving(true);
      setError(null);
      try {
        const child = await worldAtlasService.getMap(childMapId, playerView, sagaPublicId);
        if (child.parentMapId && child.parentMapId !== map.id) {
          const reason = 'Kindkarte gehört nicht zur aktuellen Elternkarte.';
          setError(reason);
          return { ok: false, reason };
        }
        const generatorMeta = mergeMapFrameIntoGeneratorMeta(child.generatorMeta, located.frame);
        await worldAtlasService.upsertMap({
          worldProfileId: child.worldProfileId,
          mapId: child.id,
          parentMapId: child.parentMapId ?? map.id,
          kind: child.kind === 'legacy_tiles' ? 'region' : child.kind,
          title: child.title,
          sortOrder: child.sortOrder,
          bounds: child.bounds,
          layers: child.layers,
          basemapStoragePath: child.basemapStoragePath,
          azgaarMapStoragePath: child.azgaarMapStoragePath,
          generatorMeta,
          expectedRevision: child.revision,
        });
        const placeId = input.childPlaceId?.trim();
        if (placeId) {
          await worldPlaceService.linkMap({
            worldProfileId,
            placeId,
            mapId: map.id,
            usage: 'overview',
            anchor: {
              x: located.anchor.centerX,
              y: located.anchor.centerY,
              extentX: located.anchor.extentX,
              extentY: located.anchor.extentY,
            },
          });
        }
        await reloadList();
        return { ok: true };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Verorten fehlgeschlagen.';
        setError(reason);
        return { ok: false, reason };
      } finally {
        setSaving(false);
      }
    },
    [map, canEdit, worldProfileId, playerView, sagaPublicId, reloadList],
  );

  const importAzgaarMap = useCallback(
    async (file: File) => {
      if (!map || !canEdit || !worldProfileId) return;
      setSaving(true);
      setError(null);
      try {
        const path = await worldAtlasService.uploadAzgaarMapFile(worldProfileId, file);
        const generatorMeta = mergeUnifiedCanvasIntoGeneratorMeta(
          { ...map.generatorMeta, engine: 'azgaar', importedAt: new Date().toISOString() },
          canvasDoc,
        );
        const next = await worldAtlasService.upsertMap({
          worldProfileId,
          mapId: map.id,
          parentMapId: map.parentMapId,
          kind: map.kind === 'legacy_tiles' ? 'world' : map.kind,
          title: map.title,
          sortOrder: map.sortOrder,
          bounds: map.bounds,
          layers: dirtyLayers ?? map.layers,
          basemapStoragePath: map.basemapStoragePath,
          azgaarMapStoragePath: path,
          generatorMeta,
          expectedRevision: map.revision,
        });
        setMap(next);
        setDirtyCanvas(false);
        bumpContentEpoch();
        await reloadList();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Azgaar-Import fehlgeschlagen.');
      } finally {
        setSaving(false);
      }
    },
    [map, canEdit, worldProfileId, dirtyLayers, canvasDoc, reloadList, bumpContentEpoch],
  );

  const breadcrumb = (() => {
    if (!map) return [] as WorldAtlasMapSummary[];
    const byId = new Map(summaries.map((s) => [s.id, s]));
    const chain: WorldAtlasMapSummary[] = [];
    let cur: WorldAtlasMapSummary | undefined = byId.get(map.id);
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentMapId ? byId.get(cur.parentMapId) : undefined;
    }
    return chain;
  })();

  /** Returns false when the user cancels an unsaved-change confirm (ATL2-E03). */
  const setActiveMapIdGuarded = useCallback(
    (nextId: string | null): boolean => {
      if (
        dirtyCanvas &&
        persistStatusRef.current !== 'clean' &&
        persistStatusRef.current !== 'saved' &&
        nextId !== activeMapId
      ) {
        const ok =
          typeof window === 'undefined'
            ? true
            : window.confirm(
                'Ungespeicherte Änderungen verwerfen und die Karte wechseln?',
              );
        if (!ok) return false;
      }
      setActiveMapId(nextId);
      if (nextId !== activeMapId) {
        setCollabConflict(null);
        setDirtyCanvas(false);
        bumpPersist({ type: 'reload' });
      }
      return true;
    },
    [activeMapId, dirtyCanvas, bumpPersist],
  );
  const resetToGolden = useCallback(
    async (mode: DornhainGoldenResetMode): Promise<{ readonly noteDe: string | null }> => {
      if (!map || !canEdit) {
        throw new Error('Keine Bearbeitungsrechte für Reset auf Golden.');
      }
      if (
        !isDornhainGoldenRootMap({
          parentMapId: map.parentMapId,
          kind: map.kind,
          generatorMeta: map.generatorMeta,
        })
      ) {
        throw new Error(
          'Reset auf Golden ist nur für die Dornhain-Weltwurzelkarte verfügbar — nicht für Detailkarten oder andere Welten.',
        );
      }
      const plan = planDornhainGoldenReset(mode, { sessionProgressResetAvailable: false });
      setSaving(true);
      setError(null);
      bumpPersist({ type: 'save_start' });
      try {
        const worldRootId = map.parentMapId
          ? (summaries.find((s) => s.kind === 'world')?.id ?? map.id)
          : map.id;

        if (plan.restoreCanvas) {
          const worldMeta = buildDornhainUnifiedGeneratorMeta();
          const worldDoc =
            extractUnifiedCanvasFromGeneratorMeta(worldMeta) ?? emptyUnifiedCanvasDoc(false);
          const rootSummary = summaries.find((s) => s.id === worldRootId) ?? null;
          const rootVm =
            map.id === worldRootId
              ? map
              : await worldAtlasService.getMap(worldRootId, false, sagaPublicId);
          const nextRoot = await worldAtlasService.upsertMap({
            worldProfileId: rootVm.worldProfileId,
            mapId: rootVm.id,
            parentMapId: rootVm.parentMapId,
            kind: rootVm.kind === 'legacy_tiles' ? 'world' : rootVm.kind,
            title:
              normalizeDornhainWorldLayerTitle(rootVm.title) || DORNHAIN_WORLD_LAYER_TITLE,
            sortOrder: rootVm.sortOrder,
            bounds: rootVm.bounds,
            layers: rootVm.layers,
            basemapStoragePath: rootVm.basemapStoragePath,
            azgaarMapStoragePath: rootVm.azgaarMapStoragePath,
            generatorMeta: {
              ...rootVm.generatorMeta,
              ...worldMeta,
              seed: DORNHAIN_WORLD_MAP_SEED,
            },
            expectedRevision: rootVm.revision,
          });
          void rootSummary;

          const listed = await worldAtlasService.listMaps(map.worldProfileId, {
            playerView: false,
            sagaPublicId,
          });
          const mapsBySeed = new Map<string, Awaited<ReturnType<typeof worldAtlasService.getMap>>>();
          mapsBySeed.set(DORNHAIN_WORLD_MAP_SEED, nextRoot);
          for (const summary of listed) {
            if (summary.id === nextRoot.id) continue;
            const vm = await worldAtlasService.getMap(summary.id, false, sagaPublicId);
            const seed = typeof vm.generatorMeta.seed === 'string' ? vm.generatorMeta.seed : null;
            if (seed) mapsBySeed.set(seed, vm);
          }

          for (const childSpec of DORNHAIN_GOLDEN_MAPS) {
            const parentSeed = childSpec.parentMapSeedKey ?? DORNHAIN_WORLD_MAP_SEED;
            const parentVm = mapsBySeed.get(parentSeed);
            if (!parentVm) {
              throw new Error(`Golden-Elternkarte fehlt: ${parentSeed}`);
            }
            const generatorMeta = buildDornhainGoldenChildGeneratorMeta(childSpec, parentVm.id);
            const prev = mapsBySeed.get(childSpec.seedKey) ?? null;
            const saved = await worldAtlasService.upsertMap({
              worldProfileId: map.worldProfileId,
              mapId: prev?.id ?? null,
              parentMapId: parentVm.id,
              kind: childSpec.kind,
              title: childSpec.title,
              sortOrder: prev?.sortOrder ?? 0,
              bounds: prev?.bounds ?? parentVm.bounds,
              layers: prev?.layers ?? { type: 'FeatureCollection', features: [] },
              basemapStoragePath: prev?.basemapStoragePath ?? null,
              azgaarMapStoragePath: prev?.azgaarMapStoragePath ?? null,
              generatorMeta: prev
                ? { ...prev.generatorMeta, ...generatorMeta }
                : generatorMeta,
              expectedRevision: prev?.revision ?? null,
            });
            mapsBySeed.set(childSpec.seedKey, saved);
          }

          if (map.id === nextRoot.id) {
            setMap(nextRoot);
            setCanvasDoc(
              extractUnifiedCanvasFromGeneratorMeta(nextRoot.generatorMeta) ?? worldDoc,
            );
            setWebglRuntime(extractWebglRuntimeFromGeneratorMeta(nextRoot.generatorMeta));
            setDungeonMeta(extractDungeonMetaFromGeneratorMeta(nextRoot.generatorMeta));
          } else {
            await reloadActiveMap();
          }
          setDirtyCanvas(false);
          setDirtyLayers(null);
          bumpContentEpoch();
        }

        if (plan.restoreGoldenPlaces) {
          const existing = await worldPlaceService.listPlaces(map.worldProfileId, {
            playerView: false,
            sagaPublicId,
          });
          const bySeed = new Map(
            existing
              .filter((p) => typeof p.seedKey === 'string' && p.seedKey.length > 0)
              .map((p) => [p.seedKey as string, p]),
          );
          const listedAfter = await worldAtlasService.listMaps(map.worldProfileId, {
            playerView: false,
            sagaPublicId,
          });
          const mapsBySeed = new Map<string, string>();
          mapsBySeed.set(DORNHAIN_WORLD_MAP_SEED, worldRootId);
          for (const summary of listedAfter) {
            const vm = await worldAtlasService.getMap(summary.id, false, sagaPublicId);
            const seed = typeof vm.generatorMeta.seed === 'string' ? vm.generatorMeta.seed : null;
            if (seed) mapsBySeed.set(seed, vm.id);
          }
          for (const spec of DORNHAIN_GOLDEN_PLACES) {
            const parentId = spec.parentSeedKey
              ? (bySeed.get(spec.parentSeedKey)?.id ?? null)
              : null;
            const prev = bySeed.get(spec.seedKey);
            const saved = await worldPlaceService.upsertPlace({
              worldProfileId: map.worldProfileId,
              placeId: prev?.id ?? null,
              parentPlaceId: parentId,
              kind: spec.kind,
              name: spec.name,
              description: spec.description,
              status: 'canonical',
              seedKey: spec.seedKey,
              sortOrder: spec.sortOrder,
            });
            bySeed.set(spec.seedKey, saved);
            const mapSpec = DORNHAIN_GOLDEN_MAPS.find((m) => m.placeSeedKey === spec.seedKey);
            const childMapId = mapSpec ? mapsBySeed.get(mapSpec.seedKey) : null;
            if (childMapId) {
              await worldPlaceService.linkMap({
                worldProfileId: map.worldProfileId,
                placeId: saved.id,
                mapId: childMapId,
                usage: 'primary',
                featureId: saved.id,
                anchor: {},
              });
            }
            if (spec.anchor) {
              const parentMapId = mapSpec?.parentMapSeedKey
                ? (mapsBySeed.get(mapSpec.parentMapSeedKey) ?? worldRootId)
                : worldRootId;
              await worldPlaceService.linkMap({
                worldProfileId: map.worldProfileId,
                placeId: saved.id,
                mapId: parentMapId,
                usage: 'overview',
                featureId: saved.id,
                anchor: { x: spec.anchor.x, y: spec.anchor.y, source: DORNHAIN_WORLD_MAP_SEED },
              });
            }
          }
        }

        bumpPersist({ type: 'save_ok' });
        await reloadList();
        return { noteDe: plan.sessionProgressNoteDe };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Reset auf Golden fehlgeschlagen.';
        const conflict = isAtlasRevisionConflictMessage(message);
        setError(message);
        bumpPersist({ type: 'save_fail', conflict });
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [
      map,
      canEdit,
      sagaPublicId,
      summaries,
      reloadList,
      reloadActiveMap,
      bumpPersist,
      bumpContentEpoch,
    ],
  );

  /**
   * SCM-04 / M-2: Single-app-writer persistence helper (ATL2-H01) for multi-map SCM
   * commits, undos, and redos — persists an updated `generatorMeta` snapshot for any
   * map in the current world via `worldAtlasService.upsertMap` (preserving SWS-01 guards)
   * and synchronizes local revision state so follow-up Undo/Redo never hits 409 conflicts.
   */
  const persistMapMeta = useCallback(
    async (
      vm: WorldAtlasMapVm,
      nextMeta: Readonly<Record<string, unknown>>,
      nextBounds?: WorldAtlasMapVm['bounds'],
    ): Promise<WorldAtlasMapVm> => {
      const sentDoc = canvasDocRef.current;
      const sentRuntime = webglRuntimeRef.current;
      const sentDungeon = dungeonMetaRef.current;
      const sentSettlement = settlementMetaRef.current;
      let effectiveMeta = nextMeta;
      if (vm.id === activeMapIdRef.current) {
        if (sentDungeon) {
          effectiveMeta = mergeDungeonMetaIntoGeneratorMeta(effectiveMeta, sentDungeon);
        }
        if (sentSettlement) {
          effectiveMeta = mergeSettlementMetaIntoGeneratorMeta(effectiveMeta, sentSettlement);
        } else if (SETTLEMENT_META_KEY in effectiveMeta) {
          const rest = { ...effectiveMeta };
          delete rest[SETTLEMENT_META_KEY];
          effectiveMeta = rest;
        }
      }
      const saved = await worldAtlasService.upsertMap({
        worldProfileId: vm.worldProfileId,
        mapId: vm.id,
        parentMapId: vm.parentMapId,
        kind: vm.kind,
        title: vm.title,
        sortOrder: vm.sortOrder,
        bounds: nextBounds ?? vm.bounds,
        layers: vm.layers,
        basemapStoragePath: vm.basemapStoragePath,
        azgaarMapStoragePath: vm.azgaarMapStoragePath,
        generatorMeta: effectiveMeta,
        expectedRevision: vm.revision,
      });
      for (const k of Object.keys(prefetchedVmRef.current)) {
        if (k === saved.id || k.endsWith(`::${saved.id}`)) {
          delete prefetchedVmRef.current[k];
        }
      }
      setMapCache((prev) => invalidateAtlasMapCache(prev, saved.id));
      setLodSession((prev) => {
        const next = bumpAtlasMapCacheEpoch(prev);
        lodSessionRef.current = next;
        return next;
      });
      if (saved.id === activeMapIdRef.current) {
        mapRef.current = saved;
        setMap(saved);
        const editedDuringSave =
          canvasDocRef.current !== sentDoc ||
          webglRuntimeRef.current !== sentRuntime ||
          dungeonMetaRef.current !== sentDungeon ||
          settlementMetaRef.current !== sentSettlement;
        if (!editedDuringSave) {
          dirtyCanvasRef.current = false;
          setDirtyCanvas(false);
          pendingOpsRef.current = 0;
        }
        bumpPersist({ type: 'save_ok' });
        const nextDoc = extractUnifiedCanvasFromGeneratorMeta(saved.generatorMeta);
        if (nextDoc && activeMapIdRef.current === saved.id) {
          baseCanvasDocRef.current = nextDoc;
        }
        if (editedDuringSave) {
          noteLocalEdit();
        }
      }
      setSummaries((prev) =>
        prev.map((s) => (s.id === saved.id ? { ...s, revision: saved.revision } : s)),
      );
      return saved;
    },
    [bumpPersist, noteLocalEdit],
  );

  /** ATL2-C04: contract-driven autosave decision (never save while conflicted). */
  const autosaveDecision = useCallback(() => {
    return decideAtlasAutosave({
      status: persistStatusRef.current,
      pendingOps: pendingOpsRef.current,
      msSinceLastEdit: Math.max(0, Date.now() - lastEditAtRef.current),
    });
  }, []);

  /** ATL4-C01 — ephemeral owner/GM-only TTL presence heartbeat on the active map. */
  const presenceMapId = canEdit && !playerView && worldProfileId ? (map?.id ?? null) : null;
  useEffect(() => {
    if (!presenceMapId || !worldProfileId || !canEdit || playerView || !isHostLibraryEnabled()) {
      setActivePresence([]);
      return;
    }
    let cancelled = false;
    const clientId = presenceClientIdRef.current;
    const sendBeat = async () => {
      try {
        const list = await worldAtlasService.heartbeatPresence({
          worldProfileId,
          mapId: presenceMapId,
          clientId,
          displayName: 'GM',
          activeTool: 'edit',
          selectedEntityId: null,
        });
        if (!cancelled) setActivePresence(list);
      } catch {
        // Ephemeral presence must never interrupt authoring or poison editor.error.
      }
    };
    void sendBeat();
    const timer = window.setInterval(() => {
      void sendBeat();
    }, ATLAS_COLLAB_PRESENCE_HEARTBEAT_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [presenceMapId, worldProfileId, canEdit, playerView]);

  const resolveCollabConflict = useCallback(
    async (choices: Readonly<Record<string, AtlasCollabConflictResolution>>) => {
      if (!canEdit || playerView) return;
      await runSerializedPersist(async () => {
        const current = collabConflictRef.current;
        if (!current) return;
        const sentDoc = canvasDocRef.current;
        const sentRuntime = webglRuntimeRef.current;
        const sentDungeonMeta = dungeonMetaRef.current;
        const sentSettlementMeta = settlementMetaRef.current;
        const sentLayers = dirtyLayersRef.current;
        const resolvedDoc = resolveAtlasCollabConflicts(current.mergeResult, choices);
        let generatorMeta = mergeCanonicalAtlasGeometryForPersist(
          current.serverMap.generatorMeta,
          resolvedDoc,
          sentRuntime,
        );
        if (sentDungeonMeta) {
          generatorMeta = mergeDungeonMetaIntoGeneratorMeta(generatorMeta, sentDungeonMeta);
        }
        if (sentSettlementMeta) {
          generatorMeta = mergeSettlementMetaIntoGeneratorMeta(generatorMeta, sentSettlementMeta);
        } else if (SETTLEMENT_META_KEY in generatorMeta) {
          const nextMeta = { ...generatorMeta };
          delete nextMeta[SETTLEMENT_META_KEY];
          generatorMeta = nextMeta;
        }
        try {
          const saved = await worldAtlasService.upsertMap({
            worldProfileId: current.serverMap.worldProfileId,
            mapId: current.serverMap.id,
            parentMapId: current.serverMap.parentMapId,
            kind: current.serverMap.kind === 'legacy_tiles' ? 'world' : current.serverMap.kind,
            title: current.serverMap.title,
            sortOrder: current.serverMap.sortOrder,
            bounds: current.serverMap.bounds,
            layers: sentLayers ?? current.serverMap.layers,
            basemapStoragePath: current.serverMap.basemapStoragePath,
            azgaarMapStoragePath: current.serverMap.azgaarMapStoragePath,
            generatorMeta,
            expectedRevision: current.serverMap.revision,
          });
          if (activeMapIdRef.current !== current.serverMap.id) return;
          const nextDoc =
            extractUnifiedCanvasFromGeneratorMeta(saved.generatorMeta) ?? resolvedDoc;
          mapRef.current = saved;
          setMap(saved);
          baseCanvasDocRef.current = nextDoc;
          setCollabConflict(null);
          invalidateMapLodCache(current.serverMap.id);
          const editedDuringResolve =
            canvasDocRef.current !== sentDoc ||
            webglRuntimeRef.current !== sentRuntime ||
            dungeonMetaRef.current !== sentDungeonMeta ||
            settlementMetaRef.current !== sentSettlementMeta ||
            dirtyLayersRef.current !== sentLayers;
          if (!editedDuringResolve) {
            canvasDocRef.current = nextDoc;
            setCanvasDoc(nextDoc);
            dirtyCanvasRef.current = false;
            setDirtyCanvas(false);
            if (sentLayers !== null) setDirtyLayers(null);
            pendingOpsRef.current = 0;
            bumpContentEpoch();
          } else {
            noteLocalEdit();
          }
          setError(null);
          bumpPersist({ type: 'save_ok' });
          await reloadList();
        } catch (err) {
          if (activeMapIdRef.current !== current.serverMap.id) return;
          if (err instanceof AtlasRevisionConflictError && err.serverMap) {
            const currentServerDoc =
              extractUnifiedCanvasFromGeneratorMeta(current.serverMap.generatorMeta) ??
              emptyUnifiedCanvasDoc(false);
            const nextRemoteDoc =
              extractUnifiedCanvasFromGeneratorMeta(err.serverMap.generatorMeta) ??
              emptyUnifiedCanvasDoc(false);
            setCollabConflict({
              serverMap: err.serverMap,
              localBaseRevision: current.serverMap.revision,
              baseDoc: currentServerDoc,
              localDoc: resolvedDoc,
              mergeResult: mergeUnifiedCanvasDocs3Way(currentServerDoc, resolvedDoc, nextRemoteDoc),
            });
            setError(ATLAS_REVISION_CONFLICT_DE);
            bumpPersist({ type: 'save_fail', conflict: true });
            return;
          }
          setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
          bumpPersist({ type: 'save_fail', conflict: false });
        }
      });
    },
    [
      canEdit,
      playerView,
      runSerializedPersist,
      invalidateMapLodCache,
      noteLocalEdit,
      bumpContentEpoch,
      bumpPersist,
      reloadList,
    ],
  );

  const reloadFromCollabConflict = useCallback(async () => {
    await reloadActiveMap();
  }, [reloadActiveMap]);

  /** Single canonical app writer hook for lazy on-demand Terra Cona building interiors. */
  const upsertBuildingInteriorMap = useCallback(
    async (input: Parameters<typeof worldAtlasService.upsertMap>[0]) => {
      return worldAtlasService.upsertMap(input);
    },
    [],
  );
  return {
    summaries,
    activeMapId,
    setActiveMapId: setActiveMapIdGuarded,
    map,
    loading,
    saving,
    error,
    persistStatus,
    dirtyLayers,
    setDirtyLayers,
    canvasDoc,
    updateCanvasDoc,
    syncCanvasDocSilently,
    getLatestMap,
    getLatestCanvasDoc,
    runSerializedPersist,
    webglRuntime,
    updateWebglRuntime,
    dirtyCanvas,
    dungeonMeta,
    updateDungeonMeta,
    settlementMeta,
    updateSettlementMeta,
    upsertBuildingInteriorMap,
    saveCanvas,
    autosaveCanvas,
    saveLayers,
    createChildMap,
    locateChildOnParent,
    importAzgaarMap,
    reloadActiveMap,
    breadcrumb,
    reloadList,
    resetToGolden,
    contentEpoch,
    autosaveDecision,
    autosaveDebounceMs: ATLAS_AUTOSAVE_DEBOUNCE_MS,
    lodSession,
    mapCache,
    finishLodTransition,
    prefetchChildMap,
    persistMapMeta,
    isScopeSynced: loadedScopeKey === cacheScopeKey,
    isListScopeSynced: listScopeKey === cacheScopeKey,
    collabConflict,
    activePresence,
    resolveCollabConflict,
    reloadFromCollabConflict,
  };
}
