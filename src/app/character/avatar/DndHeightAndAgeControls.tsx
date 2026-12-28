/**
 * DndHeightAndAgeControls — Real-world Age (`0–1000` Jahre) and Height (`0.45–5.00 m`)
 * with `m`/`cm` unit toggle, direct numeric inputs, and color-coded D&D size bands.
 * Location: src/app/character/avatar/DndHeightAndAgeControls.tsx
 */
import { useEffect, useState } from 'react';
import {
  AGE_YEARS_DEFAULT,
  AGE_YEARS_MAX,
  AGE_YEARS_MIN,
  DND_SIZE_BANDS,
  HEIGHT_METERS_DEFAULT,
  HEIGHT_METERS_MAX,
  HEIGHT_METERS_MIN,
  clampAgeYears,
  clampHeightMeters,
  resolveDndSizeBand,
  type DndSizeBandId,
} from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Slider } from '../../../shared/ui/slider';
import { LookSliderIcon } from './icons/LookSliderIcon';

export function DndHeightAndAgeControls({
  ageYears,
  heightMeters,
  defaultHeightMeters = HEIGHT_METERS_DEFAULT,
  hasExplicitHeight = true,
  supportedAge,
  disabled,
  onAgeYearsChange,
  onHeightMetersChange,
  onResetHeight,
}: {
  ageYears: number;
  heightMeters: number;
  defaultHeightMeters?: number;
  hasExplicitHeight?: boolean;
  supportedAge: boolean;
  disabled?: boolean;
  onAgeYearsChange: (years: number) => void;
  onHeightMetersChange: (meters: number) => void;
  onResetHeight?: () => void;
}) {
  const [heightUnit, setHeightUnit] = useState<'m' | 'cm'>('m');
  const safeAge = clampAgeYears(ageYears);
  const safeHeight = clampHeightMeters(heightMeters);
  const activeBand = resolveDndSizeBand(safeHeight);
  const formatHeight = (meters: number) =>
    heightUnit === 'm' ? meters.toFixed(2) : String(Math.round(meters * 100));
  const [ageText, setAgeText] = useState(String(safeAge));
  const [heightText, setHeightText] = useState(() => formatHeight(safeHeight));

  useEffect(() => {
    setAgeText(String(safeAge));
  }, [safeAge]);

  useEffect(() => {
    setHeightText(formatHeight(safeHeight));
  }, [safeHeight, heightUnit]);

  const commitAge = () => {
    const parsed = Number.parseFloat(ageText.replace(',', '.').trim());
    if (!Number.isFinite(parsed)) {
      setAgeText(String(safeAge));
      return;
    }
    const clamped = clampAgeYears(parsed);
    setAgeText(String(clamped));
    onAgeYearsChange(clamped);
  };

  const commitHeight = () => {
    const parsed = Number.parseFloat(heightText.replace(',', '.').trim());
    if (!Number.isFinite(parsed)) {
      setHeightText(formatHeight(safeHeight));
      return;
    }
    const nextMeters = heightUnit === 'm' ? parsed : parsed / 100;
    const clamped = clampHeightMeters(nextMeters);
    setHeightText(formatHeight(clamped));
    onHeightMetersChange(clamped);
  };

  const { t, locale } = useLocale();
  const bandLabels: Readonly<Record<DndSizeBandId, string>> = {
    tiny: t('editors.character.avatar.height.band.tiny'),
    small: t('editors.character.avatar.height.band.small'),
    medium: t('editors.character.avatar.height.band.medium'),
    large: t('editors.character.avatar.height.band.large'),
    huge: t('editors.character.avatar.height.band.huge'),
  };
  const ageStageLabel =
    safeAge < 14
      ? t('editors.character.avatar.age.stage.child')
      : safeAge < 22
        ? t('editors.character.avatar.age.stage.young')
        : safeAge < 46
          ? t('editors.character.avatar.age.stage.adult')
          : safeAge < 68
            ? t('editors.character.avatar.age.stage.mature')
            : safeAge < 120
              ? t('editors.character.avatar.age.stage.old')
              : t('editors.character.avatar.age.stage.ancient');
  const totalRange = HEIGHT_METERS_MAX - HEIGHT_METERS_MIN;
  const markerPct = Math.max(0, Math.min(100, ((safeHeight - HEIGHT_METERS_MIN) / totalRange) * 100));
  const decSep = locale === 'de' ? ',' : '.';
  const maxAgeFormatted = locale === 'de' ? '1.000' : '1,000';

  return (
    <div className="space-y-4">
      {/* Age (0–1000 years) */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        aria-labelledby="avatar-age-heading"
        data-testid="avatar-age-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LookSliderIcon iconKey="age" className="h-[18px] w-[18px] shrink-0 text-primary" />
            <h3 id="avatar-age-heading" className="text-sm font-semibold">
              {t('editors.character.avatar.age.heading')}
            </h3>
            <span
              className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-foreground"
              data-testid="avatar-age-stage-badge"
            >
              {ageStageLabel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-border bg-input-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
              <Label htmlFor="avatar-age-years-input" className="sr-only">
                {t('editors.character.avatar.age.inYearsAria')}
              </Label>
              <Input
                id="avatar-age-years-input"
                type="text"
                inputMode="numeric"
                disabled={disabled}
                data-testid="avatar-age-years-input"
                value={ageText}
                onChange={(e) => setAgeText(e.target.value)}
                onBlur={commitAge}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitAge();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setAgeText(String(safeAge));
                  }
                }}
                className="h-11 w-16 shrink-0 border-0 bg-transparent px-2 text-right font-mono text-xs tabular-nums focus-visible:border-transparent focus-visible:ring-0"
              />
              <span className="shrink-0 pr-2.5 pl-0.5 font-mono text-xs text-muted-foreground" aria-hidden>
                {t('editors.character.avatar.age.yearsUnit')}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-3 text-xs"
              aria-label={t('editors.character.avatar.age.resetAria')}
              disabled={disabled || safeAge === AGE_YEARS_DEFAULT}
              onClick={() => onAgeYearsChange(AGE_YEARS_DEFAULT)}
            >
              {t('editors.character.avatar.age.reset')}
            </Button>
          </div>
        </div>
        <Slider
          id="avatar-age-years-slider"
          aria-label={t('editors.character.avatar.age.inYearsAria')}
          data-testid="avatar-morph-age"
          className="min-h-11"
          disabled={disabled}
          min={AGE_YEARS_MIN}
          max={AGE_YEARS_MAX}
          step={1}
          value={[safeAge]}
          onValueChange={(values) => onAgeYearsChange(values[0] ?? AGE_YEARS_DEFAULT)}
        />
        <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
          <span>{t('editors.character.avatar.age.yearsValue', { value: '0' })}</span>
          <span>{t('editors.character.avatar.age.yearsValue', { value: String(safeAge) })}</span>
          <span>{t('editors.character.avatar.age.yearsValue', { value: maxAgeFormatted })}</span>
        </div>
        {!supportedAge ? (
          <p className="text-xs text-muted-foreground">
            {t('editors.character.avatar.age.unsupported')}
          </p>
        ) : null}
      </section>

      {/* Height (0.45–5.00 m) + colored D&D size bands */}
      <section
        className="space-y-3 rounded-lg border border-border bg-card p-4"
        aria-labelledby="avatar-height-heading"
        data-testid="avatar-height-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LookSliderIcon iconKey="height" className="h-[18px] w-[18px] shrink-0 text-primary" />
            <h3 id="avatar-height-heading" className="text-sm font-semibold">
              {t('editors.character.avatar.height.heading')}
            </h3>
            <span
              className="rounded border px-2 py-0.5 text-[11px] font-semibold text-foreground"
              style={{
                borderColor: `${activeBand.colorHex}80`,
                backgroundColor: `${activeBand.colorHex}26`,
              }}
              data-testid="avatar-dnd-size-badge"
            >
              {bandLabels[activeBand.id]} · {safeHeight.toFixed(2).replace('.', decSep)} m
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-md border border-border bg-background/60 p-0.5"
              role="group"
              aria-label={t('editors.character.avatar.height.unitAria')}
            >
              {(['m', 'cm'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  data-testid={`height-unit-${u}`}
                  aria-pressed={heightUnit === u}
                  disabled={disabled}
                  onClick={() => setHeightUnit(u)}
                  className={`min-h-11 min-w-11 rounded px-3 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    heightUnit === u
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-border bg-input-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
              <Label htmlFor="avatar-height-input" className="sr-only">
                {heightUnit === 'm'
                  ? t('editors.character.avatar.height.inputAriaM')
                  : t('editors.character.avatar.height.inputAriaCm')}
              </Label>
              <Input
                id="avatar-height-input"
                type="text"
                inputMode="decimal"
                disabled={disabled}
                data-testid="avatar-height-input"
                value={heightText}
                onChange={(e) => setHeightText(e.target.value)}
                onBlur={commitHeight}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitHeight();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setHeightText(formatHeight(safeHeight));
                  }
                }}
                className="h-11 w-16 shrink-0 border-0 bg-transparent px-2 text-right font-mono text-xs tabular-nums focus-visible:border-transparent focus-visible:ring-0"
              />
              <span className="shrink-0 pr-2.5 pl-0.5 font-mono text-xs text-muted-foreground" aria-hidden>
                {heightUnit}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-3 text-xs"
              aria-label={t('editors.character.avatar.height.resetAria')}
              disabled={disabled || (!hasExplicitHeight && Math.abs(safeHeight - clampHeightMeters(defaultHeightMeters)) < 0.005)}
              onClick={() => (onResetHeight ? onResetHeight() : onHeightMetersChange(clampHeightMeters(defaultHeightMeters)))}
            >
              {t('editors.character.avatar.age.reset')}
            </Button>
          </div>
        </div>
        <Slider
          id="avatar-height-slider"
          aria-label={t('editors.character.avatar.height.inputAriaM')}
          data-testid="avatar-height-slider"
          className="min-h-11"
          disabled={disabled}
          min={HEIGHT_METERS_MIN}
          max={HEIGHT_METERS_MAX}
          step={0.01}
          value={[safeHeight]}
          onValueChange={(values) => onHeightMetersChange(values[0] ?? HEIGHT_METERS_DEFAULT)}
        />
        {/* Color-coded D&D size bands */}
        <div className="space-y-1.5" role="group" aria-label={t('editors.character.avatar.height.bandsAria')}>
          <div className="relative flex h-3 w-full overflow-hidden rounded-full border border-border" aria-hidden>
            {DND_SIZE_BANDS.map((band) => {
              const widthPct = ((band.maxMeters - band.minMeters) / totalRange) * 100;
              return (
                <div
                  key={band.id}
                  className="border-r border-background/60 last:border-r-0"
                  style={{ width: `${widthPct}%`, backgroundColor: band.colorHex, opacity: activeBand.id === band.id ? 1 : 0.65 }}
                />
              );
            })}
            <span
              className="absolute top-0 bottom-0 w-0.5 bg-foreground"
              style={{ left: `${markerPct}%` }}
            />
          </div>
          <ul className="flex flex-wrap justify-between gap-x-2 gap-y-1 font-mono text-xs text-muted-foreground">
            {DND_SIZE_BANDS.map((band) => (
              <li
                key={band.id}
                className={activeBand.id === band.id ? 'font-semibold text-foreground' : undefined}
              >
                <span
                  className="mr-1 inline-block h-2.5 w-2.5 rounded-full border border-foreground/30 align-middle"
                  style={{ backgroundColor: band.colorHex }}
                  aria-hidden
                />
                <span>{band.shortDe}</span>
                <span className="sr-only">
                  {`: ${band.minMeters.toFixed(2).replace('.', ',')} bis ${band.maxMeters.toFixed(2).replace('.', ',')} Meter`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
