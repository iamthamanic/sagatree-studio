/**
 * GmImproTravelTab — Travel/Weather sub-panel for GmQuickImproToolbox (TOOL-02).
 * Uses dedicated `common.liveTools.gm.actions.reroll` key.
 * Location: src/app/session/playtable/impro/GmImproTravelTab.tsx
 */
import { CloudRain, Compass } from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import { Label } from '../../../../shared/ui/label';
import { TabsContent } from '../../../../shared/ui/tabs';
import type {
  TravelBiome,
  TravelMode,
  TravelWeatherResult,
} from '../../../../domains/world/live-tools';
import { useLocale } from '../../../../lib/i18n';
import {
  BIOME_OPTIONS,
  SELECT_CLS,
  TRAVEL_MODES,
  biomeLabelKey,
  travelModeLabelKey,
} from './impro-helpers';

export type LocatedPlaceOption = {
  readonly id: string;
  readonly name: string;
  readonly mapId: string;
  readonly x: number;
  readonly y: number;
};

export type GmImproTravelTabProps = {
  readonly locatedPlaces: readonly LocatedPlaceOption[];
  readonly fromPlaceId: string;
  readonly toPlaceId: string;
  readonly onFromPlaceChange: (id: string) => void;
  readonly onToPlaceChange: (id: string) => void;
  readonly needsManualFallback: boolean;
  readonly showCrossMapWarning: boolean;
  readonly manualUnits: string;
  readonly onManualUnitsChange: (value: string) => void;
  readonly biome: TravelBiome;
  readonly onBiomeChange: (biome: TravelBiome) => void;
  readonly travelMode: TravelMode;
  readonly onTravelModeChange: (mode: TravelMode) => void;
  readonly travelResult: TravelWeatherResult;
  readonly onReroll: () => void;
};

export function GmImproTravelTab({
  locatedPlaces,
  fromPlaceId,
  toPlaceId,
  onFromPlaceChange,
  onToPlaceChange,
  needsManualFallback,
  showCrossMapWarning,
  manualUnits,
  onManualUnitsChange,
  biome,
  onBiomeChange,
  travelMode,
  onTravelModeChange,
  travelResult,
  onReroll,
}: GmImproTravelTabProps) {
  const { t } = useLocale();

  return (
    <TabsContent
      value="travel"
      forceMount
      className="mt-0 space-y-2.5 data-[state=inactive]:hidden"
      data-impro-panel="travel"
    >
      {locatedPlaces.length >= 2 ? (
        <div className="grid grid-cols-1 gap-2 @[260px]:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="impro-from-place" className="text-xs">
              {t('common.liveTools.gm.travel.from')}
            </Label>
            <select
              id="impro-from-place"
              value={fromPlaceId}
              onChange={(e) => onFromPlaceChange(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="">—</option>
              {locatedPlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="impro-to-place" className="text-xs">
              {t('common.liveTools.gm.travel.to')}
            </Label>
            <select
              id="impro-to-place"
              value={toPlaceId}
              onChange={(e) => onToPlaceChange(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="">—</option>
              {locatedPlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {needsManualFallback ? (
        <div className="space-y-1.5">
          {showCrossMapWarning ? (
            <p
              role="status"
              className="rounded-md border border-accent/50 bg-accent/10 px-2 py-1 text-xs text-foreground"
            >
              {t('common.liveTools.gm.travel.crossMapFallback')}
            </p>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor="impro-manual-units" className="text-xs">
              {t('common.liveTools.gm.travel.distanceLabel')}
            </Label>
            <Input
              id="impro-manual-units"
              type="number"
              min={0}
              value={manualUnits}
              onChange={(e) => onManualUnitsChange(e.target.value)}
              className="min-h-11 text-xs"
            />
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2 @[260px]:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="impro-biome" className="text-xs">
            {t('common.liveTools.gm.travel.biome')}
          </Label>
          <select
            id="impro-biome"
            value={biome}
            onChange={(e) => onBiomeChange(e.target.value as TravelBiome)}
            className={SELECT_CLS}
          >
            {BIOME_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {t(biomeLabelKey(b))}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="impro-mode" className="text-xs">
            {t('common.liveTools.gm.travel.mode')}
          </Label>
          <select
            id="impro-mode"
            value={travelMode}
            onChange={(e) => onTravelModeChange(e.target.value as TravelMode)}
            className={SELECT_CLS}
          >
            {TRAVEL_MODES.map((m) => (
              <option key={m} value={m}>
                {t(travelModeLabelKey(m))}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-md border border-border bg-background p-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1 font-bold text-foreground">
            <Compass className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
            {travelResult.distanceKm} km
          </span>
          <span className="font-mono text-foreground">
            {travelResult.durationHours} {t('common.liveTools.gm.travel.hours')} ·{' '}
            {travelResult.durationDays} {t('common.liveTools.gm.travel.days')} ·{' '}
            {travelResult.rationsNeeded} {t('common.liveTools.gm.travel.rations')}
          </span>
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-foreground">
          <CloudRain className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          <span>{travelResult.weather}</span>
        </p>
        {travelResult.incompatibleModeBiome ? (
          <p className="mt-1.5 rounded border border-accent/50 bg-accent/10 px-2 py-1 text-foreground">
            {t('common.liveTools.gm.travel.incompatible')}
          </p>
        ) : null}
        {travelResult.event ? (
          <p className="mt-1.5 border-t border-border/60 pt-1.5 text-muted-foreground">
            <strong className="text-foreground">{travelResult.event.title}:</strong>{' '}
            {travelResult.event.detail} ({travelResult.event.mechanicalHint})
          </p>
        ) : null}
      </div>

      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full text-xs"
        onClick={onReroll}
      >
        {t('common.liveTools.gm.actions.reroll')}
      </Button>
    </TabsContent>
  );
}
