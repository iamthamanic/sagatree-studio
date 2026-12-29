/**
 * SessionTurnTimerPill — Read-only synced countdown indicator for GM, Player & Spectator (#1479).
 * Location: src/app/session/playtable/SessionTurnTimerPill.tsx
 *
 * Uses Tief-Obsidian / Warmes Papier tokens, JetBrains Mono tabular-nums, and Phosphor Timer icon.
 */
import { Timer } from '@phosphor-icons/react';
import { type SessionTurnTimerState } from '../../../domains/session/contracts/turn-timer';
import { useLocale } from '../../../lib/i18n';
import { cn } from '../../../shared/ui/utils';
import { useSessionTurnTimer } from './useSessionTurnTimer';

export type SessionTurnTimerPillProps = {
  readonly timer: SessionTurnTimerState | null;
  readonly serverClockOffsetMs?: number;
  readonly className?: string;
};

export function SessionTurnTimerPill({
  timer,
  serverClockOffsetMs = 0,
  className,
}: SessionTurnTimerPillProps) {
  const { t } = useLocale();
  const state = useSessionTurnTimer({ timer, serverClockOffsetMs });

  if (!timer) return null;

  const statusKey = state.isExpired
    ? 'common.liveTools.gm.timer.expired'
    : state.isRunning
      ? 'common.liveTools.gm.timer.running'
      : state.isPaused
        ? 'common.liveTools.gm.timer.paused'
        : 'common.liveTools.gm.timer.idle';

  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={`${t('common.liveTools.gm.timer.label')}: ${state.secondsLeft}s — ${t(statusKey)}`}
      data-session-turn-timer="v1"
      data-timer-status={state.isExpired ? 'expired' : state.status}
      data-timer-seconds={state.secondsLeft}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs font-medium text-foreground',
        state.isRunning && !state.isDanger && 'border-primary/50',
        (state.isDanger || state.isExpired) && 'border-destructive/60 text-destructive',
        !state.isRunning && !state.isDanger && !state.isExpired && 'border-border',
        className,
      )}
    >
      <Timer
        className={cn(
          'h-3.5 w-3.5 shrink-0',
          state.isDanger || state.isExpired ? 'text-destructive' : 'text-primary',
        )}
        weight="regular"
        aria-hidden="true"
      />
      <span className="font-mono font-bold tabular-nums">
        {String(state.secondsLeft).padStart(2, '0')}s
      </span>
      <span className="hidden text-[11px] text-muted-foreground sm:inline">
        {t(statusKey)}
      </span>
      <span role="alert" aria-live="assertive" className="sr-only">
        {state.isExpired ? t('common.liveTools.gm.timer.expired') : ''}
      </span>
    </div>
  );
}
