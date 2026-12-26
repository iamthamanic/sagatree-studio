/**
 * useWorldAtlasSpatialContainment — SCM-04 multi-map commit adapter & optimistic
 * rollback hook extracted from WorldAtlasWorkbench.tsx.
 * Location: src/app/world/atlas/useWorldAtlasSpatialContainment.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  buildSpatialWorldFromMapSources,
  canRedoSpatialWorld,
  canUndoSpatialWorld,
  emptySpatialWorldHistory,
  executeSpatialWorldOperation,
  planPropagation,
  redoSpatialWorldOperation,
  undoSpatialWorldOperation,
  type SpatialEditIntent,
  type SpatialMapPersistSnapshot,
  type SpatialWorldModel,
  type SpatialWorldTransactionHistory,
  type UnifiedCanvasDoc,
  type WorldAtlasMapVm,
  type WorldOperationPlan,
} from '../../../domains/world/atlas';
import type { WorldPlaceMapLinkVm, WorldPlaceVm } from '../../../domains/world/places';
import { isHostLibraryEnabled } from '../../../infrastructure/host/host-library-http';
import type { AtlasSpatialContainmentAdapter } from './unified';
import {
  buildSpatialWorldSourceInputs,
  captureWorldAtlasMapSnapshots,
  prepareSpatialMapMutations,
  rollbackCommittedSpatialMaps,
} from './worldAtlasSpatialHelpers';

export type UseWorldAtlasSpatialContainmentOptions = {
  readonly title: string;
  readonly editingAllowed: boolean;
  readonly activeMap: WorldAtlasMapVm | null;
  readonly canvasDoc: UnifiedCanvasDoc;
  readonly childMapVms: readonly WorldAtlasMapVm[];
  readonly setChildMapVms: (vms: readonly WorldAtlasMapVm[]) => void;
  readonly childMapVmsRef: MutableRefObject<readonly WorldAtlasMapVm[]>;
  readonly spatialPersistInFlightRef: MutableRefObject<boolean>;
  readonly editorCanvasDocLatestRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly rootDocSyncVersion: number;
  readonly worldPlaces: readonly WorldPlaceVm[];
  readonly worldLinks: readonly WorldPlaceMapLinkVm[];
  readonly updateCanvasDoc: (next: UnifiedCanvasDoc) => void;
  readonly syncCanvasDocSilently: (next: UnifiedCanvasDoc) => void;
  readonly getLatestCanvasDoc: () => UnifiedCanvasDoc;
  readonly persistMapMeta: (
    vm: WorldAtlasMapVm,
    nextMeta: Readonly<Record<string, unknown>>,
    nextBounds?: WorldAtlasMapVm['bounds'],
  ) => Promise<WorldAtlasMapVm>;
  readonly reloadActiveMap: () => Promise<void>;
  readonly runSerializedPersist: <T>(task: () => Promise<T>) => Promise<T>;
};

export function useWorldAtlasSpatialContainment({
  title,
  editingAllowed,
  activeMap,
  canvasDoc,
  childMapVms,
  setChildMapVms,
  childMapVmsRef,
  spatialPersistInFlightRef,
  editorCanvasDocLatestRef,
  rootDocSyncVersion,
  worldPlaces,
  worldLinks,
  updateCanvasDoc,
  syncCanvasDocSilently,
  getLatestCanvasDoc,
  persistMapMeta,
  reloadActiveMap,
  runSerializedPersist,
}: UseWorldAtlasSpatialContainmentOptions): AtlasSpatialContainmentAdapter | null {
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
  const editorMapRef = useRef<WorldAtlasMapVm | null>(activeMap);
  editorMapRef.current = activeMap;
  const editorCanvasDocRef = useRef<UnifiedCanvasDoc>(canvasDoc);
  editorCanvasDocRef.current = canvasDoc;
  const persistChainRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!activeMap || activeMap.parentMapId !== null || childMapVms.length === 0) {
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
      prevHydrated.rootId === activeMap.id &&
      prevHydrated.rootRevision === activeMap.revision &&
      prevHydrated.rootDoc === currentRootDoc &&
      childrenMatch
    ) {
      return;
    }
    const inputs = buildSpatialWorldSourceInputs({
      rootMap: activeMap,
      rootTitle: title,
      rootDoc: currentRootDoc,
      childMapVms,
      worldPlaces,
      worldLinks,
    });
    const built = buildSpatialWorldFromMapSources(inputs);
    if (built) {
      spatialHydrationStateRef.current = {
        rootId: activeMap.id,
        rootRevision: activeMap.revision,
        rootDoc: editorCanvasDocLatestRef.current,
        children: childMapVms,
      };
      setSpatialWorld(built);
      setSpatialHistory(emptySpatialWorldHistory());
    }
  }, [activeMap, childMapVms, editorCanvasDocLatestRef, rootDocSyncVersion, spatialPersistInFlightRef, title, worldLinks, worldPlaces]);

  const captureMapSnapshots = useCallback(
    (mapIds: readonly string[]): Readonly<Record<string, SpatialMapPersistSnapshot>> =>
      captureWorldAtlasMapSnapshots({
        rootMap: editorMapRef.current,
        rootDoc: editorCanvasDocRef.current,
        childMapVms: childMapVmsRef.current,
        mapIds,
      }),
    [childMapVmsRef],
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
        updateCanvasDoc(nextRootDoc);
      }

      let activeChildren = prevChildren;
      if (updatedChildMap.size > 0) {
        activeChildren = prevChildren.map((vm) => updatedChildMap.get(vm.id) ?? vm);
        childMapVmsRef.current = activeChildren;
        setChildMapVms(activeChildren);
      }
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
            const saved = await persistMapMeta(item.vm, item.nextMeta, item.nextBounds);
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
            persistMapMeta,
            onRootRestored: (restored) => {
              editorMapRef.current = restored;
            },
          });
          const restoredRoot = restoredById.get(rootMap.id) ?? prevRootVm;
          editorMapRef.current = restoredRoot;
          const latestRootDoc = getLatestCanvasDoc();
          const userEditedRootDuringScm = latestRootDoc !== nextRootDoc;
          if (nextRootDoc !== prevRootDoc && !userEditedRootDuringScm) {
            editorCanvasDocRef.current = prevRootDoc;
            syncCanvasDocSilently(prevRootDoc);
          }
          const restoredChildren = prevChildren.map((vm) => restoredById.get(vm.id) ?? vm);
          childMapVmsRef.current = restoredChildren;
          setChildMapVms(restoredChildren);
          if (rollbackFailed) {
            spatialHydrationStateRef.current = null;
            void reloadActiveMap();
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
    [
      childMapVmsRef,
      editingAllowed,
      getLatestCanvasDoc,
      persistMapMeta,
      reloadActiveMap,
      setChildMapVms,
      spatialPersistInFlightRef,
      syncCanvasDocSilently,
      updateCanvasDoc,
    ],
  );

  const enqueuePersist = useCallback(
    <T,>(task: () => Promise<T>): Promise<T> => {
      const next = runSerializedPersist(task);
      persistChainRef.current = next;
      return next;
    },
    [runSerializedPersist],
  );

  return useMemo<AtlasSpatialContainmentAdapter | null>(() => {
    if (!spatialWorld) return null;
    return {
      world: spatialWorld,
      canUndo: canUndoSpatialWorld(spatialHistory),
      canRedo: canRedoSpatialWorld(spatialHistory),
      planIntent: (intent: SpatialEditIntent) =>
        planPropagation(spatialWorldRef.current ?? spatialWorld, intent),
      commitPlan: async (plan: WorldOperationPlan) =>
        enqueuePersist(async () => {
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
        }),
      undo: async () =>
        enqueuePersist(async () => {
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
        }),
      redo: async () =>
        enqueuePersist(async () => {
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
        }),
    };
  }, [captureMapSnapshots, enqueuePersist, persistProjectedMapUpdates, spatialHistory, spatialWorld]);
}
