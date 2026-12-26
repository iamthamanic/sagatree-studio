/**
 * worldAtlasLoadHelpers — map list/load/prefetch/reload helpers extracted from
 * useWorldAtlasEditor.ts.
 * Location: src/app/world/atlas/worldAtlasLoadHelpers.ts
 */
import type { MutableRefObject } from 'react';
import {
  DEFAULT_ATLAS_BOUNDS,
  DORNHAIN_WORLD_LAYER_TITLE,
  LOD_LOAD_FAILED_DE,
  buildAtlasStreamingAuthScopeKey,
  buildDornhainUnifiedGeneratorMeta,
  decidePrefetchChildMap,
  emptyUnifiedCanvasDoc,
  extractDungeonMetaFromGeneratorMeta,
  extractSettlementGeneratorMeta,
  extractUnifiedCanvasFromGeneratorMeta,
  extractWebglRuntimeFromGeneratorMeta,
  hydrateCanvasFromLegacyWebgl,
  normalizeDornhainWorldLayerTitle,
  putAtlasMapCacheEntry,
  reduceAtlasPersistStatus,
  shouldUpgradeDornhainUnifiedToWorld,
  type AtlasMapCacheStore,
  type AtlasMapLoadSession,
  type DungeonGeneratorMeta,
  type MapFrameMeta,
  type PrefetchChildDecision,
  type SettlementGeneratorMeta,
  type UnifiedCanvasDoc,
  type WebglRuntimeState,
  type WorldAtlasFeatureCollection,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import { worldAtlasService } from '../../../infrastructure/world/world-atlas-service';
import type { AtlasCollabConflictState } from './worldAtlasPersistHelpers';

type PersistEvent = Parameters<typeof reduceAtlasPersistStatus>[1];

export function pickDefaultAtlasMapId(
  list: readonly WorldAtlasMapSummary[],
  prev: string | null,
): string | null {
  if (prev && list.some((m) => m.id === prev)) return prev;
  const world = list.find((m) => m.kind === 'world');
  if (world) return world.id;
  const legacy = list.find((m) => m.kind === 'legacy_tiles');
  return legacy?.id ?? list[0]?.id ?? null;
}

export function buildAtlasMapFingerprint(scopeKey: string, vm: WorldAtlasMapVm): string {
  const upgrade = shouldUpgradeDornhainUnifiedToWorld(
    vm.generatorMeta,
    extractUnifiedCanvasFromGeneratorMeta(vm.generatorMeta),
  );
  return `${scopeKey}:${vm.id}:${String(vm.updatedAt ?? '')}:${upgrade ? 'up' : 'ok'}`;
}

export async function runReloadAtlasList(deps: {
  readonly worldProfileId: string;
  readonly playerView: boolean;
  readonly canEdit: boolean;
  readonly sagaPublicId: string | null;
  readonly upsertMap: typeof worldAtlasService.upsertMap;
  readonly listGenRef: MutableRefObject<number>;
  readonly cacheScopeKeyRef: MutableRefObject<string>;
  readonly setLoading: (loading: boolean) => void;
  readonly setError: (err: string | null) => void;
  readonly setSummaries: (list: WorldAtlasMapSummary[]) => void;
  readonly setActiveMapId: (
    updater: string | null | ((prev: string | null) => string | null),
  ) => void;
  readonly setMap: (vm: WorldAtlasMapVm | null) => void;
  readonly setListScopeKey: (key: string) => void;
}): Promise<void> {
  const listGen = ++deps.listGenRef.current;
  const reqScopeKey = deps.cacheScopeKeyRef.current;
  deps.setLoading(true);
  deps.setError(null);
  try {
    const listOpts = { playerView: deps.playerView, sagaPublicId: deps.sagaPublicId };
    let list =
      deps.canEdit && !deps.playerView
        ? await worldAtlasService.ensureRoot(deps.worldProfileId)
        : await worldAtlasService.listMaps(deps.worldProfileId, listOpts);
    if (listGen !== deps.listGenRef.current || reqScopeKey !== deps.cacheScopeKeyRef.current) return;

    // Ensure a non-legacy world root so Unified Canvas is the default path.
    if (deps.canEdit && !deps.playerView && !list.some((m) => m.kind === 'world')) {
      await deps.upsertMap({
        worldProfileId: deps.worldProfileId,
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
      list = await worldAtlasService.listMaps(deps.worldProfileId, listOpts);
      if (listGen !== deps.listGenRef.current || reqScopeKey !== deps.cacheScopeKeyRef.current) {
        return;
      }
    }

    deps.setSummaries(
      list.map((m) =>
        m.kind === 'world' ? { ...m, title: normalizeDornhainWorldLayerTitle(m.title) } : m,
      ),
    );
    if (list.length === 0) {
      deps.setActiveMapId(null);
      deps.setMap(null);
      deps.setError(null);
    } else {
      deps.setActiveMapId((prev) => pickDefaultAtlasMapId(list, prev));
    }
    deps.setListScopeKey(reqScopeKey);
  } catch (err) {
    if (listGen !== deps.listGenRef.current || reqScopeKey !== deps.cacheScopeKeyRef.current) return;
    deps.setError(err instanceof Error ? err.message : 'Atlas konnte nicht geladen werden.');
    deps.setSummaries([]);
  } finally {
    if (listGen === deps.listGenRef.current) {
      deps.setLoading(false);
    }
  }
}

export function applyLoadedAtlasMapVm(deps: {
  readonly vm: WorldAtlasMapVm;
  readonly scopeKey: string;
  readonly baseCanvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly lodSessionRef: MutableRefObject<AtlasMapLoadSession>;
  readonly prefetchedVmRef: MutableRefObject<Record<string, WorldAtlasMapVm>>;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setCanvasDoc: (doc: UnifiedCanvasDoc) => void;
  readonly setWebglRuntime: (rt: WebglRuntimeState | null) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly bumpPersist: (event: PersistEvent) => void;
  readonly setSummaries: (
    updater: (prev: WorldAtlasMapSummary[]) => WorldAtlasMapSummary[],
  ) => void;
  readonly setDirtyLayers: (layers: WorldAtlasFeatureCollection | null) => void;
  readonly setDungeonMeta: (meta: DungeonGeneratorMeta | null) => void;
  readonly setSettlementMeta: (meta: SettlementGeneratorMeta | null) => void;
  readonly setMapCache: (updater: (prev: AtlasMapCacheStore) => AtlasMapCacheStore) => void;
  readonly setLoadedScopeKey: (key: string) => void;
}): string {
  const { vm, scopeKey } = deps;
  const parsed = extractUnifiedCanvasFromGeneratorMeta(vm.generatorMeta);
  const upgrade = shouldUpgradeDornhainUnifiedToWorld(vm.generatorMeta, parsed);
  const nextTitle = normalizeDornhainWorldLayerTitle(vm.title);
  const titleChanged = nextTitle !== vm.title;
  const fingerprint = `${scopeKey}:${vm.id}:${String(vm.updatedAt ?? '')}:${upgrade ? 'up' : 'ok'}`;
  if (upgrade) {
    const worldMeta = buildDornhainUnifiedGeneratorMeta();
    const worldDoc =
      extractUnifiedCanvasFromGeneratorMeta(worldMeta) ?? emptyUnifiedCanvasDoc(false);
    deps.setMap({ ...vm, title: nextTitle, generatorMeta: { ...vm.generatorMeta, ...worldMeta } });
    deps.baseCanvasDocRef.current = worldDoc;
    deps.setCanvasDoc(worldDoc);
    deps.setWebglRuntime(extractWebglRuntimeFromGeneratorMeta(worldMeta));
    deps.setDirtyCanvas(true);
    deps.bumpPersist({ type: 'edit' });
  } else if (titleChanged) {
    const hydrated = hydrateCanvasFromLegacyWebgl(vm.generatorMeta, true);
    deps.setMap({ ...vm, title: nextTitle });
    deps.baseCanvasDocRef.current = hydrated.canvas;
    deps.setCanvasDoc(hydrated.canvas);
    deps.setWebglRuntime(hydrated.runtime);
    deps.setDirtyCanvas(true);
    deps.bumpPersist({ type: 'edit' });
  } else {
    const hydrated = hydrateCanvasFromLegacyWebgl(vm.generatorMeta, true);
    deps.setMap(vm);
    deps.baseCanvasDocRef.current = hydrated.canvas;
    deps.setCanvasDoc(hydrated.canvas);
    deps.setWebglRuntime(hydrated.runtime);
    deps.setDirtyCanvas(hydrated.migrated);
    deps.bumpPersist({ type: hydrated.migrated ? 'edit' : 'reload' });
  }
  if (upgrade || titleChanged) {
    deps.setSummaries((prev) => prev.map((s) => (s.id === vm.id ? { ...s, title: nextTitle } : s)));
  }
  deps.setDirtyLayers(null);
  deps.setDungeonMeta(extractDungeonMetaFromGeneratorMeta(vm.generatorMeta));
  deps.setSettlementMeta(extractSettlementGeneratorMeta(vm.generatorMeta));
  deps.setMapCache((prev) =>
    putAtlasMapCacheEntry(prev, {
      mapId: vm.id,
      contentFingerprint: fingerprint,
      cachedAtEpoch: deps.lodSessionRef.current.cacheEpoch,
    }),
  );
  deps.prefetchedVmRef.current[`${scopeKey}::${vm.id}`] = vm;
  deps.setLoadedScopeKey(scopeKey);
  return fingerprint;
}

export async function runPrefetchAtlasChildMap(deps: {
  readonly input: {
    readonly childMapId: string;
    readonly childFrame: MapFrameMeta | null;
    readonly contentFingerprint?: string;
  };
  readonly worldProfileId: string | null;
  readonly playerView: boolean;
  readonly sagaPublicId: string | null;
  readonly mapCacheRef: MutableRefObject<AtlasMapCacheStore>;
  readonly lodSessionRef: MutableRefObject<AtlasMapLoadSession>;
  readonly cacheScopeKeyRef: MutableRefObject<string>;
  readonly listScopeKeyRef: MutableRefObject<string | null>;
  readonly summariesRef: MutableRefObject<readonly WorldAtlasMapSummary[]>;
  readonly prefetchedVmRef: MutableRefObject<Record<string, WorldAtlasMapVm>>;
  readonly setMapCache: (updater: (prev: AtlasMapCacheStore) => AtlasMapCacheStore) => void;
}): Promise<PrefetchChildDecision> {
  const id = deps.input.childMapId.trim();
  const reqScopeKey = buildAtlasStreamingAuthScopeKey({
    worldId: deps.worldProfileId ?? '',
    isPlayerView: deps.playerView,
    sagaPublicId: deps.sagaPublicId,
  });
  const prefetchKey = `${reqScopeKey}::${id}`;
  const fingerprintHint = `${reqScopeKey}:${(deps.input.contentFingerprint ?? id).trim() || id}`;
  const decision = decidePrefetchChildMap({
    childMapId: id,
    childFrame: deps.input.childFrame,
    cache: deps.mapCacheRef.current,
    contentFingerprint: fingerprintHint,
    cacheEpoch: deps.lodSessionRef.current.cacheEpoch,
  });
  if (!decision.ok) return decision;
  if (
    reqScopeKey !== deps.cacheScopeKeyRef.current ||
    deps.listScopeKeyRef.current !== reqScopeKey ||
    !deps.summariesRef.current.some((s) => s.id === id)
  ) {
    return { ok: false, reasonDe: LOD_LOAD_FAILED_DE };
  }
  if (decision.reason === 'cache-hit' && deps.prefetchedVmRef.current[prefetchKey]) {
    return decision;
  }
  try {
    const vm = await worldAtlasService.getMap(id, deps.playerView, deps.sagaPublicId);
    if (
      reqScopeKey !== deps.cacheScopeKeyRef.current ||
      deps.listScopeKeyRef.current !== reqScopeKey
    ) {
      return { ok: false, reasonDe: LOD_LOAD_FAILED_DE };
    }
    const fingerprint = buildAtlasMapFingerprint(reqScopeKey, vm);
    deps.prefetchedVmRef.current[prefetchKey] = vm;
    deps.setMapCache((prev) =>
      putAtlasMapCacheEntry(prev, {
        mapId: id,
        contentFingerprint: fingerprint,
        cachedAtEpoch: deps.lodSessionRef.current.cacheEpoch,
      }),
    );
    return { ok: true, reason: 'prefetch' };
  } catch {
    return { ok: false, reasonDe: LOD_LOAD_FAILED_DE };
  }
}

export async function runReloadActiveAtlasMap(deps: {
  readonly id: string;
  readonly reqScopeKey: string;
  readonly playerView: boolean;
  readonly sagaPublicId: string | null;
  readonly activeMapIdRef: MutableRefObject<string | null>;
  readonly cacheScopeKeyRef: MutableRefObject<string>;
  readonly listScopeKeyRef: MutableRefObject<string | null>;
  readonly baseCanvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly dirtyCanvasRef: MutableRefObject<boolean>;
  readonly pendingOpsRef: MutableRefObject<number>;
  readonly invalidateMapLodCache: (mapId: string) => void;
  readonly setLoading: (loading: boolean) => void;
  readonly setError: (err: string | null) => void;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setCollabConflict: (state: AtlasCollabConflictState | null) => void;
  readonly setCanvasDoc: (doc: UnifiedCanvasDoc) => void;
  readonly setWebglRuntime: (rt: WebglRuntimeState | null) => void;
  readonly setDungeonMeta: (meta: DungeonGeneratorMeta | null) => void;
  readonly setSettlementMeta: (meta: SettlementGeneratorMeta | null) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly setDirtyLayers: (layers: WorldAtlasFeatureCollection | null) => void;
  readonly bumpContentEpoch: () => void;
  readonly bumpPersist: (event: PersistEvent) => void;
}): Promise<void> {
  deps.setLoading(true);
  deps.setError(null);
  try {
    const next = await worldAtlasService.getMap(deps.id, deps.playerView, deps.sagaPublicId);
    if (
      deps.activeMapIdRef.current !== deps.id ||
      deps.reqScopeKey !== deps.cacheScopeKeyRef.current ||
      deps.listScopeKeyRef.current !== deps.reqScopeKey
    ) {
      return;
    }
    deps.invalidateMapLodCache(deps.id);
    deps.setMap(next);
    deps.setCollabConflict(null);
    const hydrated = hydrateCanvasFromLegacyWebgl(next.generatorMeta, true);
    deps.baseCanvasDocRef.current = hydrated.canvas;
    deps.canvasDocRef.current = hydrated.canvas;
    deps.setCanvasDoc(hydrated.canvas);
    deps.setWebglRuntime(hydrated.runtime);
    deps.setDungeonMeta(extractDungeonMetaFromGeneratorMeta(next.generatorMeta));
    deps.setSettlementMeta(extractSettlementGeneratorMeta(next.generatorMeta));
    deps.dirtyCanvasRef.current = hydrated.migrated;
    deps.setDirtyCanvas(hydrated.migrated);
    deps.pendingOpsRef.current = 0;
    deps.setDirtyLayers(null);
    deps.bumpContentEpoch();
    deps.bumpPersist({ type: hydrated.migrated ? 'edit' : 'reload' });
  } catch (err) {
    deps.setError(err instanceof Error ? err.message : 'Karte konnte nicht neu geladen werden.');
  } finally {
    deps.setLoading(false);
  }
}
