/**
 * worldAtlasPersistHelpers — pure async persistence & conflict-resolution operations
 * extracted from useWorldAtlasEditor.ts.
 * Location: src/app/world/atlas/worldAtlasPersistHelpers.ts
 */
import type { MutableRefObject } from 'react';
import {
  ATLAS_REVISION_CONFLICT_DE,
  SETTLEMENT_META_KEY,
  bumpAtlasMapCacheEpoch,
  emptyUnifiedCanvasDoc,
  extractDungeonMetaFromGeneratorMeta,
  extractSettlementGeneratorMeta,
  extractUnifiedCanvasFromGeneratorMeta,
  extractWebglRuntimeFromGeneratorMeta,
  invalidateAtlasMapCache,
  isAtlasRevisionConflictMessage,
  mergeCanonicalAtlasGeometryForPersist,
  mergeDungeonMetaIntoGeneratorMeta,
  mergeSettlementMetaIntoGeneratorMeta,
  mergeUnifiedCanvasDocs3Way,
  mergeUnifiedCanvasIntoGeneratorMeta,
  reduceAtlasPersistStatus,
  resolveAtlasCollabConflicts,
  type AtlasCollabConflictResolution,
  type AtlasCollabMergeResult,
  type AtlasMapCacheStore,
  type AtlasMapLoadSession,
  type DungeonGeneratorMeta,
  type SettlementGeneratorMeta,
  type UnifiedCanvasDoc,
  type WebglRuntimeState,
  type WorldAtlasFeatureCollection,
  type WorldAtlasMapSummary,
  type WorldAtlasMapVm,
} from '../../../domains/world/atlas';
import {
  AtlasRevisionConflictError,
  type worldAtlasService,
} from '../../../infrastructure/world/world-atlas-service';

type UpsertAtlasMapFn = typeof worldAtlasService.upsertMap;

export type AtlasCollabConflictState = {
  readonly serverMap: WorldAtlasMapVm;
  readonly localBaseRevision: number;
  readonly baseDoc: UnifiedCanvasDoc;
  readonly localDoc: UnifiedCanvasDoc;
  readonly mergeResult: AtlasCollabMergeResult;
};

type PersistEvent = Parameters<typeof reduceAtlasPersistStatus>[1];

export function buildAtlasGeneratorMetaForPersist(input: {
  readonly baseMeta: Readonly<Record<string, unknown>>;
  readonly doc: UnifiedCanvasDoc;
  readonly runtime: WebglRuntimeState | null;
  readonly dungeonMeta: DungeonGeneratorMeta | null;
  readonly settlementMeta: SettlementGeneratorMeta | null;
  readonly mergeCanonical?: (
    base: Readonly<Record<string, unknown>>,
    doc: UnifiedCanvasDoc,
    runtime: WebglRuntimeState | null,
  ) => Readonly<Record<string, unknown>>;
}): Readonly<Record<string, unknown>> {
  const mergeFn = input.mergeCanonical ?? mergeCanonicalAtlasGeometryForPersist;
  let generatorMeta = mergeFn(input.baseMeta, input.doc, input.runtime);
  if (input.dungeonMeta) {
    generatorMeta = mergeDungeonMetaIntoGeneratorMeta(generatorMeta, input.dungeonMeta);
  }
  if (input.settlementMeta) {
    generatorMeta = mergeSettlementMetaIntoGeneratorMeta(generatorMeta, input.settlementMeta);
  } else if (SETTLEMENT_META_KEY in generatorMeta) {
    const nextMeta = { ...generatorMeta };
    delete nextMeta[SETTLEMENT_META_KEY];
    generatorMeta = nextMeta;
  }
  return generatorMeta;
}

export function buildAtlasMapUpsertPayload(input: {
  readonly vm: WorldAtlasMapVm;
  readonly layers: WorldAtlasFeatureCollection;
  readonly generatorMeta: Readonly<Record<string, unknown>>;
  readonly expectedRevision: number;
  readonly bounds?: WorldAtlasMapVm['bounds'];
  readonly normalizeLegacyKind?: boolean;
}) {
  return {
    worldProfileId: input.vm.worldProfileId,
    mapId: input.vm.id,
    parentMapId: input.vm.parentMapId,
    kind:
      input.normalizeLegacyKind !== false && input.vm.kind === 'legacy_tiles'
        ? ('world' as const)
        : input.vm.kind,
    title: input.vm.title,
    sortOrder: input.vm.sortOrder,
    bounds: input.bounds ?? input.vm.bounds,
    layers: input.layers,
    basemapStoragePath: input.vm.basemapStoragePath,
    azgaarMapStoragePath: input.vm.azgaarMapStoragePath,
    generatorMeta: input.generatorMeta,
    expectedRevision: input.expectedRevision,
  };
}

export type PersistActiveCanvasDeps = {
  readonly onlyIfDirty: boolean;
  readonly canEdit: boolean;
  readonly playerView: boolean;
  readonly upsertMap: UpsertAtlasMapFn;
  readonly mapRef: MutableRefObject<WorldAtlasMapVm | null>;
  readonly activeMapIdRef: MutableRefObject<string | null>;
  readonly dirtyLayersRef: MutableRefObject<WorldAtlasFeatureCollection | null>;
  readonly dirtyCanvasRef: MutableRefObject<boolean>;
  readonly baseCanvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly webglRuntimeRef: MutableRefObject<WebglRuntimeState | null>;
  readonly dungeonMetaRef: MutableRefObject<DungeonGeneratorMeta | null>;
  readonly settlementMetaRef: MutableRefObject<SettlementGeneratorMeta | null>;
  readonly pendingOpsRef: MutableRefObject<number>;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setError: (err: string | null) => void;
  readonly setCollabConflict: (state: AtlasCollabConflictState | null) => void;
  readonly setCanvasDoc: (doc: UnifiedCanvasDoc) => void;
  readonly setWebglRuntime: (rt: WebglRuntimeState | null) => void;
  readonly setDungeonMeta: (meta: DungeonGeneratorMeta | null) => void;
  readonly setSettlementMeta: (meta: SettlementGeneratorMeta | null) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly setDirtyLayers: (layers: WorldAtlasFeatureCollection | null) => void;
  readonly bumpPersist: (event: PersistEvent) => void;
  readonly bumpContentEpoch: () => void;
  readonly noteLocalEdit: () => void;
  readonly invalidateMapLodCache: (mapId: string) => void;
  readonly reloadList: () => Promise<void>;
  readonly isConflictMessage: (message: string) => boolean;
  readonly mergeCanonical: (
    base: Readonly<Record<string, unknown>>,
    doc: UnifiedCanvasDoc,
    runtime: WebglRuntimeState | null,
  ) => Readonly<Record<string, unknown>>;
};

export async function runPersistActiveCanvas(deps: PersistActiveCanvasDeps): Promise<void> {
  const currentMap = deps.mapRef.current;
  if (!currentMap || !deps.canEdit) return;
  if (deps.onlyIfDirty && !deps.dirtyCanvasRef.current && deps.dirtyLayersRef.current === null) {
    return;
  }
  deps.setError(null);
  deps.bumpPersist({ type: 'save_start' });
  const sentDoc = deps.canvasDocRef.current;
  const sentRuntime = deps.webglRuntimeRef.current;
  const sentDungeon = deps.dungeonMetaRef.current;
  const sentSettlement = deps.settlementMetaRef.current;
  const sentLayers = deps.dirtyLayersRef.current;
  const didEditAfterSend = () =>
    deps.canvasDocRef.current !== sentDoc ||
    deps.webglRuntimeRef.current !== sentRuntime ||
    deps.dungeonMetaRef.current !== sentDungeon ||
    deps.settlementMetaRef.current !== sentSettlement ||
    deps.dirtyLayersRef.current !== sentLayers;

  try {
    // ATL2-B04: persist geometry only via unifiedCanvas; strip webglRuntimeV3 geometry shadow.
    const generatorMeta = buildAtlasGeneratorMetaForPersist({
      baseMeta: currentMap.generatorMeta,
      doc: sentDoc,
      runtime: sentRuntime,
      dungeonMeta: sentDungeon,
      settlementMeta: sentSettlement,
      mergeCanonical: deps.mergeCanonical,
    });
    const next = await deps.upsertMap(
      buildAtlasMapUpsertPayload({
        vm: currentMap,
        layers: sentLayers ?? currentMap.layers,
        generatorMeta,
        expectedRevision: currentMap.revision,
      }),
    );
    if (deps.activeMapIdRef.current !== currentMap.id) return;
    deps.mapRef.current = next;
    deps.setMap(next);
    deps.setCollabConflict(null);
    // Edits made while the request was in flight stay dirty for the next autosave.
    const editedDuringSave = didEditAfterSend();
    if (!editedDuringSave) {
      const parsed = extractUnifiedCanvasFromGeneratorMeta(next.generatorMeta);
      const resolvedDoc = parsed ?? sentDoc;
      deps.baseCanvasDocRef.current = resolvedDoc;
      deps.canvasDocRef.current = resolvedDoc;
      deps.setCanvasDoc(resolvedDoc);
      deps.setWebglRuntime(extractWebglRuntimeFromGeneratorMeta(next.generatorMeta));
      deps.setDungeonMeta(extractDungeonMetaFromGeneratorMeta(next.generatorMeta));
      deps.setSettlementMeta(extractSettlementGeneratorMeta(next.generatorMeta));
      deps.dirtyCanvasRef.current = false;
      deps.setDirtyCanvas(false);
      if (sentLayers !== null) deps.setDirtyLayers(null);
      deps.pendingOpsRef.current = 0;
    } else {
      deps.baseCanvasDocRef.current =
        extractUnifiedCanvasFromGeneratorMeta(next.generatorMeta) ?? sentDoc;
    }
    deps.bumpPersist({ type: 'save_ok' });
    deps.invalidateMapLodCache(currentMap.id);
    if (editedDuringSave) {
      deps.noteLocalEdit();
    }
    await deps.reloadList();
  } catch (err) {
    if (deps.activeMapIdRef.current !== currentMap.id) return;
    if (!deps.playerView && err instanceof AtlasRevisionConflictError && err.serverMap) {
      const remoteMap = err.serverMap;
      const remoteDoc =
        extractUnifiedCanvasFromGeneratorMeta(remoteMap.generatorMeta) ??
        emptyUnifiedCanvasDoc(false);
      const mergeResult = mergeUnifiedCanvasDocs3Way(
        deps.baseCanvasDocRef.current,
        sentDoc,
        remoteDoc,
      );
      if (mergeResult.conflicts.length === 0) {
        try {
          const mergedMeta = buildAtlasGeneratorMetaForPersist({
            baseMeta: remoteMap.generatorMeta,
            doc: mergeResult.merged,
            runtime: sentRuntime,
            dungeonMeta: sentDungeon,
            settlementMeta: sentSettlement,
            mergeCanonical: deps.mergeCanonical,
          });
          const retried = await deps.upsertMap(
            buildAtlasMapUpsertPayload({
              vm: remoteMap,
              layers: sentLayers ?? remoteMap.layers,
              generatorMeta: mergedMeta,
              expectedRevision: remoteMap.revision,
            }),
          );
          if (deps.activeMapIdRef.current !== currentMap.id) return;
          const resolvedDoc =
            extractUnifiedCanvasFromGeneratorMeta(retried.generatorMeta) ?? mergeResult.merged;
          deps.mapRef.current = retried;
          deps.setMap(retried);
          deps.baseCanvasDocRef.current = resolvedDoc;
          deps.setCollabConflict(null);
          deps.invalidateMapLodCache(currentMap.id);
          const editedDuringRetry = didEditAfterSend();
          if (!editedDuringRetry) {
            deps.canvasDocRef.current = resolvedDoc;
            deps.setCanvasDoc(resolvedDoc);
            deps.dirtyCanvasRef.current = false;
            deps.setDirtyCanvas(false);
            if (sentLayers !== null) deps.setDirtyLayers(null);
            deps.pendingOpsRef.current = 0;
            deps.bumpContentEpoch();
          } else {
            deps.noteLocalEdit();
          }
          deps.bumpPersist({ type: 'save_ok' });
          await deps.reloadList();
          return;
        } catch (retryErr) {
          if (deps.activeMapIdRef.current !== currentMap.id) return;
          if (retryErr instanceof AtlasRevisionConflictError && retryErr.serverMap) {
            const retryRemoteDoc =
              extractUnifiedCanvasFromGeneratorMeta(retryErr.serverMap.generatorMeta) ??
              emptyUnifiedCanvasDoc(false);
            const latestLocalDoc =
              deps.canvasDocRef.current !== sentDoc ? deps.canvasDocRef.current : sentDoc;
            const retryMerge = mergeUnifiedCanvasDocs3Way(
              deps.baseCanvasDocRef.current,
              latestLocalDoc,
              retryRemoteDoc,
            );
            deps.setCollabConflict({
              serverMap: retryErr.serverMap,
              localBaseRevision: currentMap.revision,
              baseDoc: deps.baseCanvasDocRef.current,
              localDoc: latestLocalDoc,
              mergeResult: retryMerge,
            });
            deps.setError(ATLAS_REVISION_CONFLICT_DE);
            deps.bumpPersist({ type: 'save_fail', conflict: true });
            throw retryErr;
          }
          const retryMsg =
            retryErr instanceof Error ? retryErr.message : 'Speichern fehlgeschlagen.';
          deps.setError(retryMsg);
          deps.bumpPersist({
            type: 'save_fail',
            conflict: deps.isConflictMessage(retryMsg),
          });
          throw retryErr;
        }
      }
      const latestLocalDoc =
        deps.canvasDocRef.current !== sentDoc ? deps.canvasDocRef.current : sentDoc;
      const activeMerge =
        latestLocalDoc !== sentDoc
          ? mergeUnifiedCanvasDocs3Way(deps.baseCanvasDocRef.current, latestLocalDoc, remoteDoc)
          : mergeResult;
      deps.setCollabConflict({
        serverMap: remoteMap,
        localBaseRevision: currentMap.revision,
        baseDoc: deps.baseCanvasDocRef.current,
        localDoc: latestLocalDoc,
        mergeResult: activeMerge,
      });
      deps.setError(ATLAS_REVISION_CONFLICT_DE);
      deps.bumpPersist({ type: 'save_fail', conflict: true });
      throw err;
    }
    const message = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
    const conflict = deps.isConflictMessage(message);
    deps.setError(message);
    deps.bumpPersist({ type: 'save_fail', conflict });
    throw err;
  }
}

export type ResolveCollabConflictDeps = {
  readonly choices: Readonly<Record<string, AtlasCollabConflictResolution>>;
  readonly upsertMap: UpsertAtlasMapFn;
  readonly collabConflictRef: MutableRefObject<AtlasCollabConflictState | null>;
  readonly activeMapIdRef: MutableRefObject<string | null>;
  readonly mapRef: MutableRefObject<WorldAtlasMapVm | null>;
  readonly baseCanvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly webglRuntimeRef: MutableRefObject<WebglRuntimeState | null>;
  readonly dungeonMetaRef: MutableRefObject<DungeonGeneratorMeta | null>;
  readonly settlementMetaRef: MutableRefObject<SettlementGeneratorMeta | null>;
  readonly dirtyLayersRef: MutableRefObject<WorldAtlasFeatureCollection | null>;
  readonly dirtyCanvasRef: MutableRefObject<boolean>;
  readonly pendingOpsRef: MutableRefObject<number>;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setCollabConflict: (state: AtlasCollabConflictState | null) => void;
  readonly setCanvasDoc: (doc: UnifiedCanvasDoc) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly setDirtyLayers: (layers: WorldAtlasFeatureCollection | null) => void;
  readonly setError: (err: string | null) => void;
  readonly invalidateMapLodCache: (mapId: string) => void;
  readonly noteLocalEdit: () => void;
  readonly bumpContentEpoch: () => void;
  readonly bumpPersist: (event: PersistEvent) => void;
  readonly reloadList: () => Promise<void>;
  readonly mergeCanonical: (
    base: Readonly<Record<string, unknown>>,
    doc: UnifiedCanvasDoc,
    runtime: WebglRuntimeState | null,
  ) => Readonly<Record<string, unknown>>;
};

export async function runResolveCollabConflict(deps: ResolveCollabConflictDeps): Promise<void> {
  const current = deps.collabConflictRef.current;
  if (!current) return;
  const sentDoc = deps.canvasDocRef.current;
  const sentRuntime = deps.webglRuntimeRef.current;
  const sentDungeonMeta = deps.dungeonMetaRef.current;
  const sentSettlementMeta = deps.settlementMetaRef.current;
  const sentLayers = deps.dirtyLayersRef.current;
  const resolvedDoc = resolveAtlasCollabConflicts(current.mergeResult, deps.choices);
  const generatorMeta = buildAtlasGeneratorMetaForPersist({
    baseMeta: current.serverMap.generatorMeta,
    doc: resolvedDoc,
    runtime: sentRuntime,
    dungeonMeta: sentDungeonMeta,
    settlementMeta: sentSettlementMeta,
    mergeCanonical: deps.mergeCanonical,
  });
  try {
    const saved = await deps.upsertMap(
      buildAtlasMapUpsertPayload({
        vm: current.serverMap,
        layers: sentLayers ?? current.serverMap.layers,
        generatorMeta,
        expectedRevision: current.serverMap.revision,
      }),
    );
    if (deps.activeMapIdRef.current !== current.serverMap.id) return;
    const nextDoc = extractUnifiedCanvasFromGeneratorMeta(saved.generatorMeta) ?? resolvedDoc;
    deps.mapRef.current = saved;
    deps.setMap(saved);
    deps.baseCanvasDocRef.current = nextDoc;
    deps.setCollabConflict(null);
    deps.invalidateMapLodCache(current.serverMap.id);
    const editedDuringResolve =
      deps.canvasDocRef.current !== sentDoc ||
      deps.webglRuntimeRef.current !== sentRuntime ||
      deps.dungeonMetaRef.current !== sentDungeonMeta ||
      deps.settlementMetaRef.current !== sentSettlementMeta ||
      deps.dirtyLayersRef.current !== sentLayers;
    if (!editedDuringResolve) {
      deps.canvasDocRef.current = nextDoc;
      deps.setCanvasDoc(nextDoc);
      deps.dirtyCanvasRef.current = false;
      deps.setDirtyCanvas(false);
      if (sentLayers !== null) deps.setDirtyLayers(null);
      deps.pendingOpsRef.current = 0;
      deps.bumpContentEpoch();
    } else {
      deps.noteLocalEdit();
    }
    deps.setError(null);
    deps.bumpPersist({ type: 'save_ok' });
    await deps.reloadList();
  } catch (err) {
    if (deps.activeMapIdRef.current !== current.serverMap.id) return;
    if (err instanceof AtlasRevisionConflictError && err.serverMap) {
      const currentServerDoc =
        extractUnifiedCanvasFromGeneratorMeta(current.serverMap.generatorMeta) ??
        emptyUnifiedCanvasDoc(false);
      const nextRemoteDoc =
        extractUnifiedCanvasFromGeneratorMeta(err.serverMap.generatorMeta) ??
        emptyUnifiedCanvasDoc(false);
      deps.setCollabConflict({
        serverMap: err.serverMap,
        localBaseRevision: current.serverMap.revision,
        baseDoc: currentServerDoc,
        localDoc: resolvedDoc,
        mergeResult: mergeUnifiedCanvasDocs3Way(currentServerDoc, resolvedDoc, nextRemoteDoc),
      });
      deps.setError(ATLAS_REVISION_CONFLICT_DE);
      deps.bumpPersist({ type: 'save_fail', conflict: true });
      return;
    }
    deps.setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    deps.bumpPersist({ type: 'save_fail', conflict: isAtlasRevisionConflictMessage(err instanceof Error ? err.message : '') });
  }
}

export type PersistMapMetaDeps = {
  readonly vm: WorldAtlasMapVm;
  readonly nextMeta: Readonly<Record<string, unknown>>;
  readonly nextBounds?: WorldAtlasMapVm['bounds'];
  readonly upsertMap: UpsertAtlasMapFn;
  readonly activeMapIdRef: MutableRefObject<string | null>;
  readonly mapRef: MutableRefObject<WorldAtlasMapVm | null>;
  readonly baseCanvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly canvasDocRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly webglRuntimeRef: MutableRefObject<WebglRuntimeState | null>;
  readonly dungeonMetaRef: MutableRefObject<DungeonGeneratorMeta | null>;
  readonly settlementMetaRef: MutableRefObject<SettlementGeneratorMeta | null>;
  readonly dirtyCanvasRef: MutableRefObject<boolean>;
  readonly pendingOpsRef: MutableRefObject<number>;
  readonly prefetchedVmRef: MutableRefObject<Record<string, WorldAtlasMapVm>>;
  readonly lodSessionRef: MutableRefObject<AtlasMapLoadSession>;
  readonly setMapCache: (updater: (prev: AtlasMapCacheStore) => AtlasMapCacheStore) => void;
  readonly setLodSession: (updater: (prev: AtlasMapLoadSession) => AtlasMapLoadSession) => void;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly setSummaries: (
    updater: (prev: WorldAtlasMapSummary[]) => WorldAtlasMapSummary[],
  ) => void;
  readonly bumpPersist: (event: PersistEvent) => void;
  readonly noteLocalEdit: () => void;
};

/**
 * SCM-04 / M-2: Single-app-writer persistence helper (ATL2-H01) for multi-map SCM
 * commits, undos, and redos — persists an updated `generatorMeta` snapshot for any
 * map in the current world via `worldAtlasService.upsertMap` (preserving SWS-01 guards)
 * and synchronizes local revision state so follow-up Undo/Redo never hits 409 conflicts.
 */
export async function runPersistMapMeta(deps: PersistMapMetaDeps): Promise<WorldAtlasMapVm> {
  const sentDoc = deps.canvasDocRef.current;
  const sentRuntime = deps.webglRuntimeRef.current;
  const sentDungeon = deps.dungeonMetaRef.current;
  const sentSettlement = deps.settlementMetaRef.current;
  let effectiveMeta = deps.nextMeta;
  if (deps.vm.id === deps.activeMapIdRef.current) {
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
  const saved = await deps.upsertMap(
    buildAtlasMapUpsertPayload({
      vm: deps.vm,
      layers: deps.vm.layers,
      generatorMeta: effectiveMeta,
      expectedRevision: deps.vm.revision,
      bounds: deps.nextBounds,
      normalizeLegacyKind: false,
    }),
  );
  for (const k of Object.keys(deps.prefetchedVmRef.current)) {
    if (k === saved.id || k.endsWith(`::${saved.id}`)) {
      delete deps.prefetchedVmRef.current[k];
    }
  }
  deps.setMapCache((prev) => invalidateAtlasMapCache(prev, saved.id));
  deps.setLodSession((prev) => {
    const next = bumpAtlasMapCacheEpoch(prev);
    deps.lodSessionRef.current = next;
    return next;
  });
  if (saved.id === deps.activeMapIdRef.current) {
    deps.mapRef.current = saved;
    deps.setMap(saved);
    const editedDuringSave =
      deps.canvasDocRef.current !== sentDoc ||
      deps.webglRuntimeRef.current !== sentRuntime ||
      deps.dungeonMetaRef.current !== sentDungeon ||
      deps.settlementMetaRef.current !== sentSettlement;
    if (!editedDuringSave) {
      deps.dirtyCanvasRef.current = false;
      deps.setDirtyCanvas(false);
      deps.pendingOpsRef.current = 0;
    }
    deps.bumpPersist({ type: 'save_ok' });
    const nextDoc = extractUnifiedCanvasFromGeneratorMeta(saved.generatorMeta);
    if (nextDoc && deps.activeMapIdRef.current === saved.id) {
      deps.baseCanvasDocRef.current = nextDoc;
    }
    if (editedDuringSave) {
      deps.noteLocalEdit();
    }
  }
  deps.setSummaries((prev) =>
    prev.map((s) => (s.id === saved.id ? { ...s, revision: saved.revision } : s)),
  );
  return saved;
}

export async function runSaveAtlasLayers(deps: {
  readonly map: WorldAtlasMapVm;
  readonly layers: WorldAtlasFeatureCollection;
  readonly upsertMap: UpsertAtlasMapFn;
  readonly setSaving: (saving: boolean) => void;
  readonly setError: (err: string | null) => void;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setDirtyLayers: (layers: WorldAtlasFeatureCollection | null) => void;
  readonly reloadList: () => Promise<void>;
}): Promise<void> {
  deps.setSaving(true);
  deps.setError(null);
  try {
    const next = await deps.upsertMap(
      buildAtlasMapUpsertPayload({
        vm: deps.map,
        layers: deps.layers,
        generatorMeta: deps.map.generatorMeta,
        expectedRevision: deps.map.revision,
        normalizeLegacyKind: false,
      }),
    );
    deps.setMap(next);
    deps.setDirtyLayers(null);
    await deps.reloadList();
  } catch (err) {
    deps.setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    throw err;
  } finally {
    deps.setSaving(false);
  }
}

export async function runImportAzgaarMap(deps: {
  readonly map: WorldAtlasMapVm;
  readonly worldProfileId: string;
  readonly file: File;
  readonly canvasDoc: UnifiedCanvasDoc;
  readonly dirtyLayers: WorldAtlasFeatureCollection | null;
  readonly upsertMap: UpsertAtlasMapFn;
  readonly uploadAzgaarMapFile: typeof worldAtlasService.uploadAzgaarMapFile;
  readonly setSaving: (saving: boolean) => void;
  readonly setError: (err: string | null) => void;
  readonly setMap: (vm: WorldAtlasMapVm) => void;
  readonly setDirtyCanvas: (dirty: boolean) => void;
  readonly bumpContentEpoch: () => void;
  readonly reloadList: () => Promise<void>;
}): Promise<void> {
  deps.setSaving(true);
  deps.setError(null);
  try {
    const path = await deps.uploadAzgaarMapFile(deps.worldProfileId, deps.file);
    const generatorMeta = mergeUnifiedCanvasIntoGeneratorMeta(
      { ...deps.map.generatorMeta, engine: 'azgaar', importedAt: new Date().toISOString() },
      deps.canvasDoc,
    );
    const next = await deps.upsertMap({
      worldProfileId: deps.worldProfileId,
      mapId: deps.map.id,
      parentMapId: deps.map.parentMapId,
      kind: deps.map.kind === 'legacy_tiles' ? 'world' : deps.map.kind,
      title: deps.map.title,
      sortOrder: deps.map.sortOrder,
      bounds: deps.map.bounds,
      layers: deps.dirtyLayers ?? deps.map.layers,
      basemapStoragePath: deps.map.basemapStoragePath,
      azgaarMapStoragePath: path,
      generatorMeta,
      expectedRevision: deps.map.revision,
    });
    deps.setMap(next);
    deps.setDirtyCanvas(false);
    deps.bumpContentEpoch();
    await deps.reloadList();
  } catch (err) {
    deps.setError(err instanceof Error ? err.message : 'Azgaar-Import fehlgeschlagen.');
  } finally {
    deps.setSaving(false);
  }
}
