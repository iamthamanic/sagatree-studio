/**
 * GmImproTimerTab — Wall-clock Turn Timer sub-panel for GmQuickImproToolbox (TOOL-02).
 * Location: src/app/session/playtable/impro/GmImproTimerTab.tsx
 */
import { ArrowCounterClockwise, Pause, Play, Timer } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { TabsContent } from '../../../../shared/ui/tabs';
import { useLocale } from '../../../../lib/i18n';

export type GmImproTimerTabProps = {
  readonly timerTitle: string;
  readonly timerPreset: number;
  readonly secondsLeft: number;
  readonly timerRunning: boolean;
  readonly timerDanger: boolean;
  readonly timerDone: boolean;
  readonly timerNotice: string | null;
  readonly timerBusy?: boolean;
  readonly timerError?: string | null;
  readonly onSelectPreset: (preset: number) => void;
  readonly onToggle: () => void;
  readonly onReset: () => void;
};

export function GmImproTimerTab({
  timerTitle,
  timerPreset,
  secondsLeft,
  timerRunning,
  timerDanger,
  timerDone,
  timerNotice,
  timerBusy = false,
  timerError = null,
  onSelectPreset,
  onToggle,
  onReset,
}: GmImproTimerTabProps) {
  const { t } = useLocale();

  return (
    <TabsContent
      value="timer"
      forceMount
      className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
      data-impro-panel="timer"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background p-3">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Timer className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
          {timerTitle}
        </span>
        <span
          data-impro-timer-display
          className={`font-mono text-2xl font-bold tabular-nums ${
            timerDone || timerDanger ? 'text-destructive' : 'text-foreground'
          }`}
        >
          {String(secondsLeft).padStart(2, '0')}s
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group">
        {[30, 60, 90].map((preset) => (
          <Button
            key={preset}
            type="button"
            size="sm"
            aria-pressed={timerPreset === preset}
            variant={timerPreset === preset ? 'default' : 'outline'}
            className="min-h-11 min-w-11 flex-1 font-mono text-xs"
            disabled={timerBusy}
            onClick={() => onSelectPreset(preset)}
          >
            {preset}s
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
          data-impro-timer-toggle
          disabled={timerBusy}
          onClick={onToggle}
        >
          {timerRunning ? (
            <>
              <Pause className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span>{t('common.liveTools.gm.timer.pause')}</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
              <span>{t('common.liveTools.gm.timer.start')}</span>
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-0 flex-1 gap-1.5 text-xs"
          data-impro-timer-reset
          disabled={timerBusy}
          onClick={onReset}
        >
          <ArrowCounterClockwise className="h-4 w-4 shrink-0" weight="regular" aria-hidden="true" />
          <span>{t('common.liveTools.gm.timer.reset')}</span>
        </Button>
      </div>
      {timerError ? (
        <p role="alert" data-impro-timer-error className="text-center text-xs font-medium text-destructive">
          {timerError}
        </p>
      ) : null}
      {timerNotice ? (
        <p role="status" aria-live="polite" className="text-center text-xs font-semibold text-destructive">
          {timerNotice}
        </p>
      ) : null}
    </TabsContent>
  );
}
