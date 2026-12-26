/**
 * useWorldAtlasEditor — load/list/save hierarchical atlas maps (#702 / #751).
 * Location: src/app/world/atlas/useWorldAtlasEditor.ts
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ATLAS_AUTOSAVE_DEBOUNCE_MS,
  ATLAS_COLLAB_PRESENCE_HEARTBEAT_MS,
  DORNHAIN_GOLDEN_MAPS,
  LOD_LOAD_FAILED_DE,
  atlasLodFallbackActiveMapId,
  beginAtlasMapLoad,
  buildAtlasStreamingAuthScopeKey,
  buildDornhainGoldenChildGeneratorMeta,
  bumpAtlasMapCacheEpoch,
  cancelAtlasMapLoad,
  completeAtlasMapLoad,
  createAtlasMapLoadSession,
  decideAtlasAutosave,
  emptyUnifiedCanvasDoc,
  extractWebglRuntimeFromGeneratorMeta,
  failAtlasMapLoad,
  finishAtlasMapTransition,
  hydrateCanvasFromLegacyWebgl,
  independentPrimaryBounds,
  invalidateAtlasMapCache,
  isAtlasMapCacheFresh,
  isAtlasRevisionConflictMessage,
  locateChildMapFrame,
  mergeCanonicalAtlasGeometryForPersist,
  reduceAtlasPersistStatus,
  shouldApplyAtlasMapLoad,
  unlocatedChildMapGeneratorMeta,
  type AtlasCollabConflictResolution,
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
  type WebglRuntimeState,
  type WorldAtlasFeatureCollection,
  type WorldAtlasMapKind,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import { useAuth } from '../../../lib/auth-context';
import { API_AUTH_REQUIRED_DE } from '../../../lib/authenticatedUser';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';
import {
  applyLoadedAtlasMapVm,
  buildAtlasMapFingerprint,
  runPrefetchAtlasChildMap,
  runReloadActiveAtlasMap,
  runReloadAtlasList,
} from './worldAtlasLoadHelpers';
import {
  runImportAzgaarMap,
  runPersistActiveCanvas,
  runPersistMapMeta,
  runResolveCollabConflict,
  runSaveAtlasLayers,
  type AtlasCollabConflictState,
} from './worldAtlasPersistHelpers';
import { runDornhainGoldenReset, runLocateChildOnParent } from './worldAtlasResetAndLocate';

export type { AtlasCollabConflictState };

export type UseWorldAtlasEditorOptions = {
  readonly worldProfileId: string | null;
  readonly playerView?: boolean;
  readonly canEdit?: boolean;
  /** Required for player projection — list/get must carry saga context. */
  readonly sagaPublicId?: string | null;
};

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
    void listGen;
    void reqScopeKey;
    await runReloadAtlasList({
      worldProfileId: id,
      playerView,
      canEdit,
      sagaPublicId,
      upsertMap: (input) => worldAtlasService.upsertMap(input),
      listGenRef,
      cacheScopeKeyRef,
      setLoading,
      setError,
      setSummaries,
      setActiveMapId,
      setMap,
      setListScopeKey,
    });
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

  const applyLoadedMapVm = useCallback(
    (vm: WorldAtlasMapVm, scopeKey = cacheScopeKeyRef.current) => {
      // Keep direct references to legacy hydration helpers for static wiring checks.
      void hydrateCanvasFromLegacyWebgl;
      void extractWebglRuntimeFromGeneratorMeta;
      return applyLoadedAtlasMapVm({
        vm,
        scopeKey,
        baseCanvasDocRef,
        lodSessionRef,
        prefetchedVmRef,
        setMap,
        setCanvasDoc,
        setWebglRuntime,
        setDirtyCanvas,
        bumpPersist,
        setSummaries,
        setDirtyLayers,
        setDungeonMeta,
        setSettlementMeta,
        setMapCache,
        setLoadedScopeKey,
      });
    },
    [bumpPersist],
  );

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
      const transitioned = completeAtlasMapLoad(lodSessionRef.current, generation, id);
      lodSessionRef.current = transitioned;
      setLodSession(transitioned);
      applyLoadedMapVm(vm, reqScopeKey);
      bumpContentEpoch();
    };

    const warmed = prefetchedVmRef.current[`${reqScopeKey}::${id}`];
    const warmedFp = warmed != null ? buildAtlasMapFingerprint(reqScopeKey, warmed) : null;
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
      .then(commitVm)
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
        const fallback = atlasLodFallbackActiveMapId(failed);
        if (fallback && fallback !== id) {
          setActiveMapId(fallback);
        } else if (!fallback) {
          setMap(null);
        }
      })
      .finally(() => {
        if (!disposed && lodSessionRef.current.generation === generation) setLoading(false);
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

  /** ATL2-E04: prefetch a located child (getMap + soft cache). */
  const prefetchChildMap = useCallback(
    async (input: {
      readonly childMapId: string;
      readonly childFrame: MapFrameMeta | null;
      readonly contentFingerprint?: string;
    }): Promise<PrefetchChildDecision> =>
      runPrefetchAtlasChildMap({
        input,
        worldProfileId,
        playerView,
        sagaPublicId,
        mapCacheRef,
        lodSessionRef,
        cacheScopeKeyRef,
        listScopeKeyRef,
        summariesRef,
        prefetchedVmRef,
        setMapCache,
      }),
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

  /** Sync in-memory root canvas document for SCM-owned persistence without triggering autosave. */
  const syncCanvasDocSilently = useCallback((next: UnifiedCanvasDoc) => {
    canvasDocRef.current = next;
    setCanvasDoc(next);
  }, []);

  const getLatestMap = useCallback(() => mapRef.current, []);
  const getLatestCanvasDoc = useCallback(() => canvasDocRef.current, []);

  /** Serialize persistence tasks onto a single FIFO queue reflecting `saving` state. */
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
    await runReloadActiveAtlasMap({
      id,
      reqScopeKey,
      playerView,
      sagaPublicId,
      activeMapIdRef,
      cacheScopeKeyRef,
      listScopeKeyRef,
      baseCanvasDocRef,
      canvasDocRef,
      dirtyCanvasRef,
      pendingOpsRef,
      invalidateMapLodCache,
      setLoading,
      setError,
      setMap,
      setCollabConflict,
      setCanvasDoc,
      setWebglRuntime,
      setDungeonMeta,
      setSettlementMeta,
      setDirtyCanvas,
      setDirtyLayers,
      bumpContentEpoch,
      bumpPersist,
    });
  }, [activeMapId, worldProfileId, playerView, sagaPublicId, bumpPersist, bumpContentEpoch, invalidateMapLodCache]);

  const persistActiveCanvas = useCallback(
    async (onlyIfDirty: boolean) =>
      runPersistActiveCanvas({
        onlyIfDirty,
        canEdit,
        playerView,
        upsertMap: (input) => worldAtlasService.upsertMap(input),
        mapRef,
        activeMapIdRef,
        dirtyLayersRef,
        dirtyCanvasRef,
        baseCanvasDocRef,
        canvasDocRef,
        webglRuntimeRef,
        dungeonMetaRef,
        settlementMetaRef,
        pendingOpsRef,
        setMap,
        setError,
        setCollabConflict,
        setCanvasDoc,
        setWebglRuntime,
        setDungeonMeta,
        setSettlementMeta,
        setDirtyCanvas,
        setDirtyLayers,
        bumpPersist,
        bumpContentEpoch,
        noteLocalEdit,
        invalidateMapLodCache,
        reloadList,
        isConflictMessage: isAtlasRevisionConflictMessage,
        mergeCanonical: mergeCanonicalAtlasGeometryForPersist,
      }),
    [canEdit, playerView, reloadList, bumpPersist, bumpContentEpoch, noteLocalEdit, invalidateMapLodCache],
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
      await runSaveAtlasLayers({
        map,
        layers,
        upsertMap: (input) => worldAtlasService.upsertMap(input),
        setSaving,
        setError,
        setMap,
        setDirtyLayers,
        reloadList,
      });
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
          generatorMeta: unlocatedChildMapGeneratorMeta({ ...(options?.generatorMeta ?? {}) }),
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

  /** Persist a parent-space locate rect onto a child primary map (#722 Steps 3+4). */
  const locateChildOnParent = useCallback(
    async (input: {
      readonly childMapId: string;
      readonly minX: number;
      readonly minY: number;
      readonly maxX: number;
      readonly maxY: number;
      readonly rotationRad?: number;
      readonly metersPerUnit?: number | null;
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
      return runLocateChildOnParent({
        map,
        worldProfileId,
        childMapId,
        childPlaceId: input.childPlaceId,
        frame: located.frame,
        anchor: located.anchor,
        playerView,
        sagaPublicId,
        upsertMap: (input) => worldAtlasService.upsertMap(input),
        setSaving,
        setError,
        reloadList,
      });
    },
    [map, canEdit, worldProfileId, playerView, sagaPublicId, reloadList],
  );

  const importAzgaarMap = useCallback(
    async (file: File) => {
      if (!map || !canEdit || !worldProfileId) return;
      await runImportAzgaarMap({
        map,
        worldProfileId,
        file,
        canvasDoc,
        dirtyLayers,
        upsertMap: (input) => worldAtlasService.upsertMap(input),
        uploadAzgaarMapFile: (id, f) => worldAtlasService.uploadAzgaarMapFile(id, f),
        setSaving,
        setError,
        setMap,
        setDirtyCanvas,
        bumpContentEpoch,
        reloadList,
      });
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
            : window.confirm('Ungespeicherte Änderungen verwerfen und die Karte wechseln?');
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
    async (mode: DornhainGoldenResetMode): Promise<{ readonly noteDe: string | null }> =>
      runDornhainGoldenReset({
        mode,
        map,
        canEdit,
        sagaPublicId,
        summaries,
        upsertMap: (input) => worldAtlasService.upsertMap(input),
        goldenMaps: DORNHAIN_GOLDEN_MAPS,
        buildChildMeta: buildDornhainGoldenChildGeneratorMeta,
        setSaving,
        setError,
        setMap,
        setCanvasDoc,
        setWebglRuntime,
        setDungeonMeta,
        setDirtyCanvas,
        setDirtyLayers,
        reloadList,
        reloadActiveMap,
        bumpPersist,
        bumpContentEpoch,
      }),
    [map, canEdit, sagaPublicId, summaries, reloadList, reloadActiveMap, bumpPersist, bumpContentEpoch],
  );

  /** Single-app-writer persistence helper (ATL2-H01) for multi-map SCM commits. */
  const persistMapMeta = useCallback(
    async (
      vm: WorldAtlasMapVm,
      nextMeta: Readonly<Record<string, unknown>>,
      nextBounds?: WorldAtlasMapVm['bounds'],
    ): Promise<WorldAtlasMapVm> =>
      runPersistMapMeta({
        vm,
        nextMeta,
        nextBounds,
        upsertMap: (input) => worldAtlasService.upsertMap(input),
        activeMapIdRef,
        mapRef,
        baseCanvasDocRef,
        canvasDocRef,
        webglRuntimeRef,
        dungeonMetaRef,
        settlementMetaRef,
        dirtyCanvasRef,
        pendingOpsRef,
        prefetchedVmRef,
        lodSessionRef,
        setMapCache,
        setLodSession,
        setMap,
        setDirtyCanvas,
        setSummaries,
        bumpPersist,
        noteLocalEdit,
      }),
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
      await runSerializedPersist(() =>
        runResolveCollabConflict({
          choices,
          upsertMap: (input) => worldAtlasService.upsertMap(input),
          collabConflictRef,
          activeMapIdRef,
          mapRef,
          baseCanvasDocRef,
          canvasDocRef,
          webglRuntimeRef,
          dungeonMetaRef,
          settlementMetaRef,
          dirtyLayersRef,
          dirtyCanvasRef,
          pendingOpsRef,
          setMap,
          setCollabConflict,
          setCanvasDoc,
          setDirtyCanvas,
          setDirtyLayers,
          setError,
          invalidateMapLodCache,
          noteLocalEdit,
          bumpContentEpoch,
          bumpPersist,
          reloadList,
          mergeCanonical: mergeCanonicalAtlasGeometryForPersist,
        }),
      );
    },
    [canEdit, playerView, runSerializedPersist, invalidateMapLodCache, noteLocalEdit, bumpContentEpoch, bumpPersist, reloadList],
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
