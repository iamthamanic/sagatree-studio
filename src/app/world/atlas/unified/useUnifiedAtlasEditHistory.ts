/**
 * useUnifiedAtlasEditHistory — canonical Undo/Redo + drag-batch + settlementMeta
 * synchronized history hook extracted from UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/unified/useUnifiedAtlasEditHistory.ts
 */
import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import {
  ATLAS_EDIT_HISTORY_LIMIT,
  beginAtlasEditBatch,
  cancelAtlasEditBatch,
  canAtlasRedo,
  canAtlasUndo,
  commitAtlasEditBatch,
  emptyAtlasEditHistory,
  pushAtlasEdit,
  redoAtlasEdit,
  undoAtlasEdit,
  type AtlasEditHistory,
  type DungeonGeneratorMeta,
  type SettlementGeneratorMeta,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';

function preserveReferenceImage(
  current: UnifiedCanvasDoc,
  target: UnifiedCanvasDoc,
): UnifiedCanvasDoc {
  if (current.referenceImage !== undefined) {
    return { ...target, referenceImage: current.referenceImage };
  }
  if (target.referenceImage !== undefined) {
    const { referenceImage: _drop, ...rest } = target;
    void _drop;
    return rest;
  }
  return target;
}

export function useUnifiedAtlasEditHistory({
  docRef,
  dungeonMetaRef,
  settlementMetaRef,
  onDocChange,
  onDungeonMetaChange,
  onSettlementMetaChange,
}: {
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly dungeonMetaRef: MutableRefObject<DungeonGeneratorMeta | null>;
  readonly settlementMetaRef: MutableRefObject<SettlementGeneratorMeta | null>;
  readonly onDocChange: (next: UnifiedCanvasDoc) => void;
  readonly onDungeonMetaChange?: (meta: DungeonGeneratorMeta | null) => void;
  readonly onSettlementMetaChange?: (meta: SettlementGeneratorMeta | null) => void;
}) {
  const [editHistory, setEditHistory] = useState<AtlasEditHistory>(() => emptyAtlasEditHistory());
  const editHistoryRef = useRef(editHistory);
  editHistoryRef.current = editHistory;
  const [historyLive, setHistoryLive] = useState('');
  const settlementMetaHistoryRef = useRef<{
    past: (SettlementGeneratorMeta | null)[];
    future: (SettlementGeneratorMeta | null)[];
    batchStart: SettlementGeneratorMeta | null;
    batchActive: boolean;
  }>({ past: [], future: [], batchStart: null, batchActive: false });

  const resetSettlementMetaHistory = useCallback(() => {
    settlementMetaHistoryRef.current = {
      past: [],
      future: [],
      batchStart: null,
      batchActive: false,
    };
  }, []);

  const pushHistory = useCallback(
    (prev: UnifiedCanvasDoc) => {
      const nextHistory = pushAtlasEdit(editHistoryRef.current, prev);
      editHistoryRef.current = nextHistory;
      setEditHistory(nextHistory);
      const metaHist = settlementMetaHistoryRef.current;
      if (metaHist.batchActive || nextHistory.batchBase !== null) {
        metaHist.future = [];
        return;
      }
      metaHist.past = [...metaHist.past, settlementMetaRef.current ?? null].slice(
        -ATLAS_EDIT_HISTORY_LIMIT,
      );
      metaHist.future = [];
    },
    [settlementMetaRef],
  );

  const startEditBatch = useCallback(() => {
    const metaHist = settlementMetaHistoryRef.current;
    if (!metaHist.batchActive && editHistoryRef.current.batchBase === null) {
      metaHist.batchStart = settlementMetaRef.current ?? null;
    }
    metaHist.batchActive = true;
    const nextHistory = beginAtlasEditBatch(editHistoryRef.current, docRef.current);
    editHistoryRef.current = nextHistory;
    setEditHistory(nextHistory);
  }, [docRef, settlementMetaRef]);

  const endEditBatch = useCallback(() => {
    const prev = editHistoryRef.current;
    const committed = commitAtlasEditBatch(prev, docRef.current);
    editHistoryRef.current = committed;
    setEditHistory(committed);
    const metaHist = settlementMetaHistoryRef.current;
    if (committed.past.length > prev.past.length) {
      metaHist.past = [...metaHist.past, metaHist.batchStart].slice(-ATLAS_EDIT_HISTORY_LIMIT);
      metaHist.future = [];
    }
    metaHist.batchActive = false;
    metaHist.batchStart = null;
  }, [docRef]);

  const abortEditBatch = useCallback(() => {
    const metaHist = settlementMetaHistoryRef.current;
    const batchStart = metaHist.batchStart;
    metaHist.batchActive = false;
    metaHist.batchStart = null;
    const cancelled = cancelAtlasEditBatch(editHistoryRef.current);
    if (!cancelled) return;
    editHistoryRef.current = cancelled.history;
    setEditHistory(cancelled.history);
    onDocChange(cancelled.doc);
    if (batchStart !== (settlementMetaRef.current ?? null)) {
      settlementMetaRef.current = batchStart;
      onSettlementMetaChange?.(batchStart);
    }
  }, [onDocChange, onSettlementMetaChange, settlementMetaRef]);

  const commit = useCallback(
    (next: UnifiedCanvasDoc, recordHistory: boolean) => {
      const prev = docRef.current;
      const stamped: UnifiedCanvasDoc = {
        ...next,
        demoSeed:
          next.demoSeed === false ? false : next.strokes.length === 0 && next.objects.length === 0,
      };
      if (recordHistory) {
        pushHistory(prev);
        const meta = dungeonMetaRef.current;
        if (meta?.confirmed && !meta.manualDirty) {
          onDungeonMetaChange?.({ ...meta, manualDirty: true });
        }
      }
      docRef.current = stamped;
      onDocChange(stamped);
    },
    [docRef, dungeonMetaRef, onDocChange, onDungeonMetaChange, pushHistory],
  );

  const commitAtmosphere = useCallback(
    (atmosphere: NonNullable<UnifiedCanvasDoc['atmosphere']>) => {
      commit({ ...docRef.current, atmosphere }, true);
    },
    [commit, docRef],
  );

  const undo = useCallback(() => {
    const current = docRef.current;
    const stepped = undoAtlasEdit(editHistoryRef.current, current);
    if (!stepped) return;
    setEditHistory(stepped.history);
    onDocChange(preserveReferenceImage(current, stepped.doc));
    const metaHist = settlementMetaHistoryRef.current;
    if (metaHist.past.length > 0) {
      const prevMeta = metaHist.past[metaHist.past.length - 1] ?? null;
      metaHist.past = metaHist.past.slice(0, -1);
      metaHist.future = [settlementMetaRef.current ?? null, ...metaHist.future].slice(
        0,
        ATLAS_EDIT_HISTORY_LIMIT,
      );
      if (prevMeta !== (settlementMetaRef.current ?? null)) {
        settlementMetaRef.current = prevMeta;
        onSettlementMetaChange?.(prevMeta);
      }
    }
    setHistoryLive('Rückgängig ausgeführt');
  }, [docRef, onDocChange, onSettlementMetaChange, settlementMetaRef]);

  const redo = useCallback(() => {
    const current = docRef.current;
    const stepped = redoAtlasEdit(editHistoryRef.current, current);
    if (!stepped) return;
    setEditHistory(stepped.history);
    onDocChange(preserveReferenceImage(current, stepped.doc));
    const metaHist = settlementMetaHistoryRef.current;
    if (metaHist.future.length > 0) {
      const nextMeta = metaHist.future[0] ?? null;
      metaHist.future = metaHist.future.slice(1);
      metaHist.past = [...metaHist.past, settlementMetaRef.current ?? null].slice(
        -ATLAS_EDIT_HISTORY_LIMIT,
      );
      if (nextMeta !== (settlementMetaRef.current ?? null)) {
        settlementMetaRef.current = nextMeta;
        onSettlementMetaChange?.(nextMeta);
      }
    }
    setHistoryLive('Wiederherstellen ausgeführt');
  }, [docRef, onDocChange, onSettlementMetaChange, settlementMetaRef]);

  return {
    editHistory,
    canUndo: canAtlasUndo(editHistory),
    canRedo: canAtlasRedo(editHistory),
    historyLive,
    resetSettlementMetaHistory,
    pushHistory,
    startEditBatch,
    endEditBatch,
    abortEditBatch,
    commit,
    commitAtmosphere,
    undo,
    redo,
  };
}
