/**
 * useSessionRuntime — Reconnect-safe SessionRuntimeState hook (snapshot then multiplexed SSE).
 * Location: src/app/session/hooks/useSessionRuntime.ts
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '../../../lib/i18n';
import type { SessionRuntimeState } from '../../../domains/session/contracts/session-runtime';
import {
  getSessionClockOffsetMs,
  publishLocalRuntimeSnapshot,
  subscribeSessionRuntime,
  type SessionRuntimeSubscription,
} from '../../../infrastructure/session/session-runtime-channel';
import { sessionRuntimeService } from '../../../infrastructure/session/session-runtime-service';
import type { SessionEventKind } from '../../../domains/session/contracts/session-runtime';
import { StaleRuntimeRevisionError } from '../../../domains/session/contracts/session-runtime';

export type RuntimeCommandErrorKind = 'stale_revision' | 'forbidden' | 'network' | 'unknown';

function classifyRuntimeCommandError(err: unknown, message: string): RuntimeCommandErrorKind {
  if (err instanceof StaleRuntimeRevisionError || /STALE_REVISION|stale revision|40001/i.test(message)) {
    return 'stale_revision';
  }
  if (/FORBIDDEN|403/i.test(message)) return 'forbidden';
  if (/nicht erreichbar|failed to fetch|networkerror|load failed|abort/i.test(message)) {
    return 'network';
  }
  return 'unknown';
}

export interface UseSessionRuntimeResult {
  state: SessionRuntimeState | null;
  serverClockOffsetMs: number;
  isLoading: boolean;
  /** Connection / subscription errors (may disable gameplay until resync). */
  error: string | null;
  /** Transient command error (e.g. invalid formula / NO_DRIVE) — never locks out connection. */
  commandError: string | null;
  /** Force snapshot + keep subscription (manual reconnect). */
  resync: () => Promise<void>;
  applyCommand: (input: {
    kind: SessionEventKind | string;
    payload?: Record<string, unknown>;
    idempotencyKey?: string | null;
    onError?: (kind: RuntimeCommandErrorKind, message: string) => void;
  }) => Promise<SessionRuntimeState | null>;
}

/**
 * Subscribe protocol: snapshot → shared per-session SSE stream.
 * Keeps `latestRevisionRef` synced so rapid commands never read stale closure revisions.
 */
export function useSessionRuntime(sessionId: string | null): UseSessionRuntimeResult {
  const { t } = useLocale();
  const tRef = useRef(t);
  tRef.current = t;
  const [state, setState] = useState<SessionRuntimeState | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const subRef = useRef<SessionRuntimeSubscription | null>(null);
  const latestRevisionRef = useRef<number | null>(null);
  const activeSessionRef = useRef<string | null>(sessionId);
  activeSessionRef.current = sessionId;

  useEffect(() => {
    if (!sessionId) {
      setState(null);
      setServerClockOffsetMs(0);
      setError(null);
      setCommandError(null);
      setIsLoading(false);
      latestRevisionRef.current = null;
      return;
    }

    let cancelled = false;
    latestRevisionRef.current = null;
    setServerClockOffsetMs(getSessionClockOffsetMs(sessionId));
    setIsLoading(true);
    setError(null);
    setCommandError(null);

    const connect = async () => {
      try {
        const sub = await subscribeSessionRuntime(sessionId, (next) => {
          if (cancelled) return;
          latestRevisionRef.current = Math.max(latestRevisionRef.current ?? -1, next.revision);
          setServerClockOffsetMs(getSessionClockOffsetMs(sessionId));
          setState(next);
        });
        if (cancelled) {
          await sub.unsubscribe();
          return;
        }
        subRef.current = sub;
        setIsLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : tRef.current('sagaSession.hooks.runtime.subscribeFailed'),
          );
          setIsLoading(false);
        }
      }
    };

    void connect();

    const onVisible = () => {
      if (document.visibilityState === 'visible' && subRef.current) {
        void subRef.current.resync().catch((err: unknown) => {
          setError(
            err instanceof Error ? err.message : tRef.current('sagaSession.hooks.runtime.resyncFailed'),
          );
        });
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      const sub = subRef.current;
      subRef.current = null;
      if (sub) void sub.unsubscribe();
    };
  }, [sessionId]);

  const resync = useCallback(async () => {
    if (!subRef.current) return;
    try {
      setError(null);
      setCommandError(null);
      await subRef.current.resync();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('sagaSession.hooks.runtime.resyncFailed'),
      );
    }
  }, [t]);

  const applyCommand = useCallback(
    async (input: {
      kind: SessionEventKind | string;
      payload?: Record<string, unknown>;
      idempotencyKey?: string | null;
      onError?: (kind: RuntimeCommandErrorKind, message: string) => void;
    }): Promise<SessionRuntimeState | null> => {
      const expectedRevision = latestRevisionRef.current;
      if (!sessionId || expectedRevision === null) {
        const msg = t('sagaSession.hooks.runtime.notConnected');
        setCommandError(msg);
        input.onError?.('network', msg);
        return null;
      }
      try {
        setCommandError(null);
        const next = await sessionRuntimeService.applyCommand({
          sessionId,
          expectedRevision,
          kind: input.kind,
          payload: input.payload,
          idempotencyKey: input.idempotencyKey,
        });
        if (activeSessionRef.current !== sessionId) return null;
        latestRevisionRef.current = Math.max(latestRevisionRef.current ?? -1, next.revision);
        setServerClockOffsetMs(getSessionClockOffsetMs(sessionId));
        setState(next);
        publishLocalRuntimeSnapshot(sessionId, next);
        return next;
      } catch (err) {
        if (err instanceof StaleRuntimeRevisionError) {
          if (activeSessionRef.current === sessionId) setCommandError(err.message);
          try {
            if (subRef.current && activeSessionRef.current === sessionId) {
              const fresh = await subRef.current.resync();
              if (activeSessionRef.current === sessionId) {
                latestRevisionRef.current = Math.max(latestRevisionRef.current ?? -1, fresh.revision);
                setServerClockOffsetMs(getSessionClockOffsetMs(sessionId));
              }
            }
          } catch {
            /* keep previous error */
          }
          if (activeSessionRef.current === sessionId) input.onError?.('stale_revision', err.message);
          return null;
        }
        const msg = err instanceof Error ? err.message : t('sagaSession.hooks.runtime.commandFailed');
        if (activeSessionRef.current === sessionId) {
          setCommandError(msg);
          input.onError?.(classifyRuntimeCommandError(err, msg), msg);
        }
        return null;
      }
    },
    [sessionId, t],
  );

  return { state, serverClockOffsetMs, isLoading, error, commandError, resync, applyCommand };
}
