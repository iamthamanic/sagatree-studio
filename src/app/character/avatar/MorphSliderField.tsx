/**
 * MorphSliderField — single anatomical morph control with custom 2-layer SVG icon,
 * direct numeric input (`cm` or `%`), slider, and Reset button (`>=44px` targets).
 * Location: src/app/character/avatar/MorphSliderField.tsx
 */
import { useEffect, useState, type ReactNode } from 'react';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import {
  AVATAR_MORPH_MEASUREMENT_SPECS,
  cmToMorph,
  morphToCm,
  morphToPercent,
  percentToMorph,
  type AvatarMorphParamKey,
  type AvatarMorphParamMeta,
  type AvatarMorphRegionMeta,
} from '../../../domains/character/avatar';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Slider } from '../../../shared/ui/slider';
import { LookSliderIcon } from './icons/LookSliderIcon';

export type MorphUnitMode = 'cm' | 'pct';

export function MorphRegionIcon({
  iconKey,
  className = 'h-[18px] w-[18px] shrink-0 text-primary',
}: {
  iconKey: string;
  className?: string;
}) {
  return <LookSliderIcon iconKey={iconKey} className={className} />;
}

export function MorphSliderField({
  meta,
  value,
  unit,
  disabled,
  idPrefix = 'morph',
  onChange,
}: {
  meta: AvatarMorphParamMeta;
  value: number;
  unit: MorphUnitMode;
  disabled?: boolean;
  idPrefix?: string;
  onChange: (value: number) => void;
}) {
  const { t } = useLocale();
  const key = meta.key as AvatarMorphParamKey;
  const spec = AVATAR_MORPH_MEASUREMENT_SPECS[key];
  const activeUnit: MorphUnitMode = spec.unitlessPercent ? 'pct' : unit;
  const displayVal = activeUnit === 'cm' ? morphToCm(key, value) : morphToPercent(value);
  const minDisplay = activeUnit === 'cm' ? Math.round((spec.baseCm - spec.deltaCm) * 10) / 10 : -100;
  const maxDisplay = activeUnit === 'cm' ? Math.round((spec.baseCm + spec.deltaCm) * 10) / 10 : 100;
  const unitSuffix = activeUnit === 'cm' ? 'cm' : '%';
  const formatDraft = (val: number) => (activeUnit === 'cm' ? val.toFixed(1) : String(val));
  const [draftText, setDraftText] = useState(() => formatDraft(displayVal));

  useEffect(() => {
    setDraftText(formatDraft(displayVal));
  }, [displayVal, activeUnit]);

  const commitDraft = () => {
    const normalized = draftText.replace(',', '.').trim();
    if (!/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
      setDraftText(formatDraft(displayVal));
      return;
    }
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed)) {
      setDraftText(formatDraft(displayVal));
      return;
    }
    const nextMorph = activeUnit === 'cm' ? cmToMorph(key, parsed) : percentToMorph(parsed);
    const nextDisplay = activeUnit === 'cm' ? morphToCm(key, nextMorph) : morphToPercent(nextMorph);
    // Sync immediately even when clamping produces the same committed prop value.
    setDraftText(formatDraft(nextDisplay));
    if (Math.abs(nextMorph - value) < 1e-6) return;
    onChange(nextMorph);
  };

  return (
    <div className="space-y-1.5" data-morph-field={meta.key}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={`${idPrefix}-${meta.key}`} className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-sm leading-tight">
          <MorphRegionIcon iconKey={spec.iconKey} className="h-[18px] w-[18px] shrink-0 text-primary" />
          <span className="break-words">{meta.labelDe}</span>
        </Label>
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-border bg-input-background focus-within:border-ring focus-within:ring-2 focus-within:ring-ring">
            <Input
              type="text"
              inputMode="decimal"
              aria-label={`${meta.labelDe} (${unitSuffix})`}
              data-testid={`${idPrefix}-input-${meta.key}`}
              disabled={disabled}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraftText(formatDraft(displayVal));
                }
              }}
              className="h-11 w-16 shrink-0 border-0 bg-transparent px-2 text-right font-mono text-xs tabular-nums focus-visible:border-transparent focus-visible:ring-0"
            />
            <span className="shrink-0 pr-2.5 pl-0.5 font-mono text-xs text-muted-foreground" aria-hidden>
              {unitSuffix}
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 min-w-11 px-2.5 text-xs"
            aria-label={t('editors.character.avatar.resetSliderAria', { label: meta.labelDe })}
            disabled={disabled || Math.abs(value - meta.default) < 1e-4}
            onClick={() => onChange(meta.default)}
          >
            {t('editors.character.avatar.resetShort')}
          </Button>
        </div>
      </div>
      <Slider
        id={`${idPrefix}-${meta.key}`}
        aria-label={meta.labelDe}
        className="min-h-11"
        disabled={disabled}
        value={[value]}
        min={meta.min}
        max={meta.max}
        step={meta.step}
        onValueChange={(values) => onChange(values[0] ?? meta.default)}
      />
      <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
        <span>{activeUnit === 'cm' ? `${minDisplay.toFixed(1)} cm` : `${minDisplay}%`}</span>
        <span aria-hidden>{formatDraft(displayVal)} {unitSuffix}</span>
        <span>{activeUnit === 'cm' ? `${maxDisplay.toFixed(1)} cm` : `+${maxDisplay}%`}</span>
      </div>
    </div>
  );
}

export function MorphUnitToggle({
  unit,
  onChange,
  ariaLabel,
  testIdPrefix,
  disabled,
}: {
  unit: MorphUnitMode;
  onChange: (next: MorphUnitMode) => void;
  ariaLabel: string;
  testIdPrefix: string;
  disabled?: boolean;
}) {
  return (
    <div
      className="inline-flex rounded-md border border-border bg-background/60 p-0.5"
      role="group"
      aria-label={ariaLabel}
    >
      {(['cm', 'pct'] as const).map((m) => (
        <button
          key={m}
          type="button"
          data-testid={`${testIdPrefix}-unit-${m}`}
          aria-pressed={unit === m}
          disabled={disabled}
          onClick={() => onChange(m)}
          className={`min-h-11 min-w-11 rounded px-3 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            unit === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {m === 'cm' ? 'cm' : '%'}
        </button>
      ))}
    </div>
  );
}

export function MorphRegionAccordion({
  region,
  items,
  isOpen,
  onToggle,
  modifiedCount,
  unit,
  getValue,
  onChange,
  disabled,
  testIdPrefix,
  headerContent,
  slidersHeading,
  totalCount,
}: {
  region: AvatarMorphRegionMeta;
  items: readonly AvatarMorphParamMeta[];
  isOpen: boolean;
  onToggle: () => void;
  modifiedCount: number;
  unit: MorphUnitMode;
  getValue: (key: string) => number;
  onChange: (key: string, value: number) => void;
  disabled?: boolean;
  testIdPrefix: string;
  headerContent?: ReactNode;
  slidersHeading?: string;
  totalCount?: number;
}) {
  const { t } = useLocale();
  if (items.length === 0 && !headerContent) return null;
  const panelId = `${testIdPrefix}-panel-${region.id}`;
  const displayTotal = totalCount ?? items.length;
  return (
    <div
      className="rounded-lg border border-border bg-card/60"
      data-testid={`${testIdPrefix}-region-${region.id}`}
      data-open={isOpen ? 'true' : 'false'}
    >
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-testid={`${testIdPrefix}-region-toggle-${region.id}`}
        onClick={onToggle}
      >
        {isOpen ? (
          <CaretDown className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        ) : (
          <CaretRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <MorphRegionIcon iconKey={region.iconKey} className="h-[18px] w-[18px] shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{region.labelDe}</span>
          <span className="block text-xs text-muted-foreground">{region.descriptionDe}</span>
        </span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {modifiedCount > 0 ? (
            <span className="rounded border border-primary/40 bg-primary/15 px-1.5 py-0.5 font-semibold text-foreground">
              {t('editors.character.avatar.activeCount', { count: modifiedCount })}
            </span>
          ) : (
            <>
              {displayTotal}
              <span className="sr-only"> {t('editors.character.avatar.slidersSrOnly')}</span>
            </>
          )}
        </span>
      </button>
      {isOpen ? (
        <div id={panelId} className="border-t border-border">
          {headerContent}
          {items.length > 0 ? (
            <div className="space-y-3 p-4">
              {slidersHeading ? (
                <h4 className="text-sm font-semibold text-foreground">{slidersHeading}</h4>
              ) : null}
              <div className="grid grid-cols-1 gap-4 @[520px]/controls:grid-cols-2">
                {items.map((meta) => (
                  <MorphSliderField
                    key={meta.key}
                    meta={meta}
                    unit={unit}
                    value={getValue(meta.key)}
                    disabled={disabled}
                    onChange={(value) => onChange(meta.key, value)}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
