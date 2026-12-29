/**
 * useOptimisticBoardMoves — Non-blocking optimistic 2D token moves with coalesced
 * serialization and deterministic rollback on server rejection (#1479).
 * Location: src/app/session/playtable/useOptimisticBoardMoves.ts
 */
import * as React from 'react';
import type { Board2DToken } from '../../../domains/session/contracts/board-2d';

export type BoardMoveRejectReason = 'stale_revision' | 'forbidden' | 'network' | 'rejected';

export type BoardMoveResult =
  | boolean
  | void
  | { readonly ok: true }
  | { readonly ok: false; readonly reason?: BoardMoveRejectReason; readonly message?: string };

export type PendingBoardMove = {
  readonly x: number;
  readonly y: number;
  readonly moveSeq: number;
};

export type QueuedBoardMove = {
  readonly tokenId: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly moveSeq: number;
};

export type BoardMoveRollbackEvent = {
  readonly tokenId: string;
  readonly label: string;
  readonly reason: BoardMoveRejectReason;
  readonly message?: string;
};

/** Pure queue-coalescing helper (exported for unit tests). */
export function enqueueCoalescedBoardMove(
  queue: readonly QueuedBoardMove[],
  entry: QueuedBoardMove,
): QueuedBoardMove[] {
  const idx = queue.findIndex((item) => item.tokenId === entry.tokenId);
  if (idx === -1) return [...queue, entry];
  const next = [...queue];
  next[idx] = entry;
  return next;
}

/** Pure helper normalizing `onMoveToken` return shapes. */
export function normalizeBoardMoveResult(
  result: BoardMoveResult,
): { readonly ok: true } | { readonly ok: false; readonly reason: BoardMoveRejectReason; readonly message?: string } {
  if (result === false) return { ok: false, reason: 'rejected' };
  if (result && typeof result === 'object' && result.ok === false) {
    return {
      ok: false,
      reason: result.reason ?? 'rejected',
      message: result.message,
    };
  }
  return { ok: true };
}

export function useOptimisticBoardMoves({
  visibleTokens,
  onMoveToken,
  onBeforeMoveStateChange,
  onRollback,
  onConfirmed,
}: {
  readonly visibleTokens: readonly Board2DToken[];
  readonly onMoveToken?: (tokenId: string, x: number, y: number) => Promise<BoardMoveResult> | BoardMoveResult;
  readonly onBeforeMoveStateChange?: () => void;
  readonly onRollback: (event: BoardMoveRollbackEvent) => void;
  readonly onConfirmed: (tokenId: string, label: string, x: number, y: number) => void;
}) {
  const [pendingMoves, setPendingMoves] = React.useState<Record<string, PendingBoardMove>>({});
  const moveSeqRef = React.useRef(0);
  const latestSeqByTokenRef = React.useRef(new Map<string, number>());
  const queueRef = React.useRef<QueuedBoardMove[]>([]);
  const drainingRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const onMoveTokenRef = React.useRef(onMoveToken);
  const onBeforeRef = React.useRef(onBeforeMoveStateChange);
  const onRollbackRef = React.useRef(onRollback);
  const onConfirmedRef = React.useRef(onConfirmed);
  onMoveTokenRef.current = onMoveToken;
  onBeforeRef.current = onBeforeMoveStateChange;
  onRollbackRef.current = onRollback;
  onConfirmedRef.current = onConfirmed;

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueRef.current = [];
    };
  }, []);

  // Drop optimistic and queued entries if the token disappears (deleted or hidden by GM).
  React.useEffect(() => {
    const alive = new Set(visibleTokens.map((tok) => tok.id));
    if (queueRef.current.length > 0) {
      queueRef.current = queueRef.current.filter((item) => alive.has(item.tokenId));
    }
    for (const id of [...latestSeqByTokenRef.current.keys()]) {
      if (!alive.has(id)) latestSeqByTokenRef.current.delete(id);
    }
    setPendingMoves((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      let changed = false;
      const next: Record<string, PendingBoardMove> = {};
      for (const id of keys) {
        if (alive.has(id)) {
          next[id] = prev[id];
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [visibleTokens]);

  const drainQueue = React.useCallback(async () => {
    if (drainingRef.current) return;
    drainingRef.current = true;
    try {
      while (queueRef.current.length > 0 && mountedRef.current) {
        const entry = queueRef.current.shift()!;
        const moveFn = onMoveTokenRef.current;
        if (!moveFn) {
          setPendingMoves((prev) => {
            if (!Object.hasOwn(prev, entry.tokenId)) return prev;
            const next = { ...prev };
            delete next[entry.tokenId];
            return next;
          });
          continue;
        }
        let outcome: { readonly ok: true } | { readonly ok: false; readonly reason: BoardMoveRejectReason; readonly message?: string };
        try {
          const raw = await moveFn(entry.tokenId, entry.x, entry.y);
          outcome = normalizeBoardMoveResult(raw);
        } catch (err) {
          const msg = err instanceof Error ? err.message : undefined;
          outcome = {
            ok: false,
            reason:
              msg && /STALE_REVISION|stale revision|40001/i.test(msg)
                ? 'stale_revision'
                : msg && /FORBIDDEN|403/i.test(msg)
                  ? 'forbidden'
                  : msg && /nicht erreichbar|failed to fetch|networkerror|load failed/i.test(msg)
                    ? 'network'
                    : 'rejected',
            message: msg,
          };
        }
        if (!mountedRef.current) return;

        if (outcome.ok === true) {
          const isLatest = latestSeqByTokenRef.current.get(entry.tokenId) === entry.moveSeq;
          setPendingMoves((prev) => {
            if (!Object.hasOwn(prev, entry.tokenId)) return prev;
            const current = prev[entry.tokenId];
            if (!current || current.moveSeq !== entry.moveSeq) return prev;
            const next = { ...prev };
            delete next[entry.tokenId];
            return next;
          });
          if (isLatest) {
            onConfirmedRef.current(entry.tokenId, entry.label, entry.x, entry.y);
          }
        } else {
          // Drop any further queued moves for the rejected token and revert to server state.
          queueRef.current = queueRef.current.filter((item) => item.tokenId !== entry.tokenId);
          onBeforeRef.current?.();
          setPendingMoves((prev) => {
            if (!Object.hasOwn(prev, entry.tokenId)) return prev;
            const next = { ...prev };
            delete next[entry.tokenId];
            return next;
          });
          onRollbackRef.current({
            tokenId: entry.tokenId,
            label: entry.label,
            reason: outcome.reason,
            message: outcome.message,
          });
        }
      }
    } finally {
      drainingRef.current = false;
      if (queueRef.current.length > 0 && mountedRef.current) {
        void drainQueue();
      }
    }
  }, []);

  const requestMove = React.useCallback(
    (token: Board2DToken, x: number, y: number) => {
      if (!onMoveTokenRef.current) return;
      moveSeqRef.current += 1;
      const moveSeq = moveSeqRef.current;
      latestSeqByTokenRef.current.set(token.id, moveSeq);
      onBeforeRef.current?.();
      setPendingMoves((prev) => ({
        ...prev,
        [token.id]: { x, y, moveSeq },
      }));
      queueRef.current = enqueueCoalescedBoardMove(queueRef.current, {
        tokenId: token.id,
        label: token.label,
        x,
        y,
        moveSeq,
      });
      void drainQueue();
    },
    [drainQueue],
  );

  const pendingTokenIds = React.useMemo(() => new Set(Object.keys(pendingMoves)), [pendingMoves]);

  const displayTokens = React.useMemo(() => {
    if (pendingTokenIds.size === 0) return visibleTokens;
    return visibleTokens.map((tok) => {
      const pending = Object.hasOwn(pendingMoves, tok.id) ? pendingMoves[tok.id] : undefined;
      return pending ? { ...tok, x: pending.x, y: pending.y } : tok;
    });
  }, [visibleTokens, pendingMoves, pendingTokenIds]);

  return {
    displayTokens,
    pendingTokenIds,
    requestMove,
  };
}
