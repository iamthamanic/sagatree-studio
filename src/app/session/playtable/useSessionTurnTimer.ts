/**
 * useSessionTurnTimer — Client countdown derived from server-authoritative turnTimer (#1479).
 * Location: src/app/session/playtable/useSessionTurnTimer.ts
 */
import { useEffect, useState } from 'react';
import {
  DEFAULT_TURN_TIMER_DURATION_SEC,
  computeTurnTimerDisplaySeconds,
  computeTurnTimerRemainingMs,
  type SessionTurnTimerState,
  type TurnTimerStatus,
} from '../../../domains/session/contracts/turn-timer';

export type UseSessionTurnTimerResult = {
  readonly remainingMs: number;
  readonly secondsLeft: number;
  readonly durationSec: number;
  readonly status: TurnTimerStatus;
  readonly isRunning: boolean;
  readonly isPaused: boolean;
  readonly isIdle: boolean;
  readonly isExpired: boolean;
  readonly isDanger: boolean;
};

export function useSessionTurnTimer({
  timer,
  serverClockOffsetMs = 0,
}: {
  readonly timer: SessionTurnTimerState | null;
  readonly serverClockOffsetMs?: number;
}): UseSessionTurnTimerResult {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    computeTurnTimerRemainingMs(timer, Date.now(), serverClockOffsetMs),
  );

  const timerStatus = timer?.status ?? null;
  const timerEndsAtMs = timer?.endsAtMs ?? null;
  const timerRemainingMs = timer?.remainingMs ?? null;
  const timerDurationSec = timer?.durationSec ?? null;

  useEffect(() => {
    const snapshot: SessionTurnTimerState | null = timerStatus
      ? {
          status: timerStatus,
          durationSec: timerDurationSec ?? DEFAULT_TURN_TIMER_DURATION_SEC,
          remainingMs: timerRemainingMs ?? 0,
          endsAtMs: timerEndsAtMs,
          updatedAt: '',
        }
      : null;
    const compute = () => computeTurnTimerRemainingMs(snapshot, Date.now(), serverClockOffsetMs);
    const initial = compute();
    setRemainingMs(initial);
    if (!snapshot || snapshot.status !== 'running' || initial <= 0) {
      return;
    }
    const interval = setInterval(() => {
      const next = compute();
      setRemainingMs(next);
      if (next <= 0) {
        clearInterval(interval);
      }
    }, 250);
    return () => {
      clearInterval(interval);
    };
  }, [timerStatus, timerEndsAtMs, timerRemainingMs, timerDurationSec, serverClockOffsetMs]);

  const status: TurnTimerStatus = timer?.status ?? 'idle';
  const durationSec = timer?.durationSec ?? DEFAULT_TURN_TIMER_DURATION_SEC;
  const secondsLeft = computeTurnTimerDisplaySeconds(remainingMs);
  const isExpired = timer !== null && (status === 'running' || status === 'paused') && secondsLeft === 0;
  const isRunning = status === 'running' && secondsLeft > 0;
  const isPaused = status === 'paused' && secondsLeft > 0;
  const isIdle = status === 'idle';
  const isDanger = secondsLeft <= 10 && secondsLeft > 0 && status === 'running';

  return {
    remainingMs,
    secondsLeft,
    durationSec,
    status,
    isRunning,
    isPaused,
    isIdle,
    isExpired,
    isDanger,
  };
}
