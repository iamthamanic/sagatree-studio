/**
 * useGamemasterTurnTimer — Authoritative GM turn timer command hook (#1479).
 * Location: src/app/session/useGamemasterTurnTimer.ts
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  readSessionTurnTimerState,
  type TurnTimerAction,
} from '../../domains/session/contracts/turn-timer';
import { useLocale } from '../../lib/i18n';

export type GmTimerCommandInput = {
  readonly action: TurnTimerAction;
  readonly durationSec?: number;
  readonly restart?: boolean;
};

export function useGamemasterTurnTimer({
  canUseGmControls,
  runtimeSessionId,
  sharedSource,
  serverClockOffsetMs,
  applyGameplayCommand,
}: {
  readonly canUseGmControls: boolean;
  readonly runtimeSessionId: string | null;
  readonly sharedSource: Readonly<Record<string, unknown>>;
  readonly serverClockOffsetMs: number;
  readonly applyGameplayCommand: (
    payload: Record<string, unknown>,
    idempotencyKey: string,
  ) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const [timerBusy, setTimerBusy] = useState(false);
  const [timerError, setTimerError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const turnTimer = useMemo(
    () => readSessionTurnTimerState(sharedSource),
    [sharedSource],
  );

  const sendTimerCommand = useCallback(
    async (input: GmTimerCommandInput): Promise<boolean> => {
      if (!canUseGmControls || !runtimeSessionId || inFlightRef.current) return false;
      inFlightRef.current = true;
      setTimerBusy(true);
      setTimerError(null);
      try {
        const ok = await applyGameplayCommand(
          {
            timerAction: input.action,
            ...(input.durationSec !== undefined ? { durationSec: input.durationSec } : {}),
            ...(input.restart ? { restart: true } : {}),
          },
          `gm-timer:${input.action}:${crypto.randomUUID()}`,
        );
        if (!ok) {
          setTimerError(t('common.liveTools.gm.timer.syncError'));
        }
        return ok;
      } catch (err) {
        setTimerError(err instanceof Error ? err.message : t('common.liveTools.gm.timer.syncError'));
        return false;
      } finally {
        inFlightRef.current = false;
        setTimerBusy(false);
      }
    },
    [canUseGmControls, runtimeSessionId, applyGameplayCommand, t],
  );

  return {
    turnTimer,
    serverClockOffsetMs,
    timerBusy,
    timerError,
    sendTimerCommand,
  };
}
