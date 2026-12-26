/**
 * PlaytableGmOverlayControls — Automatic Mode ON/OFF + Einblendungsoptionen (Karte | LIVE | Charakter) with countdown (MP-U01 / #1360).
 * Location: src/app/session/playtable/PlaytableGmOverlayControls.tsx
 */
import * as React from 'react';
import {
  Broadcast,
  ClockCountdown,
  MapTrifold,
  SlidersHorizontal,
  UserFocus,
} from '@phosphor-icons/react';
import {
  GM_OVERLAY_OPTIONS,
  type GmOverlayOption,
  type StageSlotOverride,
} from '../../../domains/session/contracts/playtable-shell';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Switch } from '../../../shared/ui/switch';
import { Label } from '../../../shared/ui/label';
import { useLocale } from '../../../lib/i18n';

type PlaytableGmOverlayControlsProps = {
  readonly automaticMode: boolean;
  readonly onAutomaticModeChange: (next: boolean) => void;
  readonly activeOverlay: GmOverlayOption;
  readonly onOverlayChange: (option: GmOverlayOption) => void;
  readonly countdownSeconds: number;
  readonly stageOverride: StageSlotOverride;
  readonly onStageOverrideChange: (override: StageSlotOverride) => void;
};

export function PlaytableGmOverlayControls({
  automaticMode,
  onAutomaticModeChange,
  activeOverlay,
  onOverlayChange,
  countdownSeconds,
  stageOverride,
  onStageOverrideChange,
}: PlaytableGmOverlayControlsProps) {
  const { t } = useLocale();
  const overlayLabel = (id: GmOverlayOption, fallback: string) =>
    id === 'map'
      ? t('sagaSession.playtable.overlay.optionMap')
      : id === 'live'
        ? t('sagaSession.playtable.overlay.optionLive')
        : id === 'character'
          ? t('sagaSession.playtable.overlay.optionCharacter')
          : fallback;

  return (
    <div className="space-y-2.5" data-gm-overlay-controls="v1">
      {/* Row 1: Automatic Mode + Countdown */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-h-11 items-center gap-2">
          <Switch
            id="gm-automatic-mode"
            checked={automaticMode}
            onCheckedChange={onAutomaticModeChange}
            data-gm-automatic-mode-toggle="true"
          />
          <Label
            htmlFor="gm-automatic-mode"
            className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-foreground"
          >
            {automaticMode
              ? t('sagaSession.playtable.overlay.autoModeOn')
              : t('sagaSession.playtable.overlay.autoModeOff')}
          </Label>
        </div>
        <Badge
          variant="outline"
          className="gap-1 border-primary/40 bg-primary/10 text-xs font-semibold text-foreground"
          data-gm-overlay-countdown="true"
        >
          <ClockCountdown className="h-3.5 w-3.5 text-primary" weight="regular" aria-hidden="true" />
          <span>{t('sagaSession.playtable.overlay.countdown', { seconds: countdownSeconds })}</span>
        </Badge>
      </div>

      {/* Row 2: Einblendungsoptionen (Karte | LIVE | Charakter) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex items-center gap-1.5"
          data-gm-overlay-options="v1"
          role="group"
          aria-label={t('sagaSession.playtable.overlay.optionsAria')}
        >
          <span className="mr-1 text-[11px] font-medium text-muted-foreground">
            {t('sagaSession.playtable.overlay.label')}
          </span>
          {GM_OVERLAY_OPTIONS.map((option) => {
            const active = activeOverlay === option.id;
            const Icon =
              option.id === 'map'
                ? MapTrifold
                : option.id === 'live'
                  ? Broadcast
                  : UserFocus;
            return (
              <Button
                key={option.id}
                type="button"
                size="sm"
                variant={active ? 'default' : 'outline'}
                className="min-h-11 gap-1.5 px-2.5 text-xs"
                aria-pressed={active}
                data-gm-overlay-option={option.id}
                onClick={() => onOverlayChange(option.id)}
              >
                <Icon className="h-4 w-4" weight="regular" aria-hidden="true" />
                <span>{overlayLabel(option.id, option.label)}</span>
              </Button>
            );
          })}
        </div>

        {/* Stage slot preview mode (Auto / 2D-Brett / Atlas-Platzhalter) */}
        <div
          className="flex items-center gap-1"
          data-gm-stage-slot-selector="v1"
          role="group"
          aria-label={t('sagaSession.playtable.overlay.stageModeAria')}
        >
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" weight="regular" aria-hidden="true" />
          {(
            [
              ['auto', t('sagaSession.playtable.overlay.stageScene')],
              ['board-2d', t('sagaSession.playtable.overlay.stageBoard2d')],
              ['atlas-placeholder', t('sagaSession.playtable.overlay.stageAtlas')],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={stageOverride === id ? 'default' : 'ghost'}
              className="min-h-11 px-2.5 text-xs"
              aria-pressed={stageOverride === id}
              data-gm-stage-override={id}
              onClick={() => onStageOverrideChange(id)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
