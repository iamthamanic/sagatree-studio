/**
 * MorphSliderField — single anatomical morph control with Phosphor icon,
 * direct numeric input (`cm` or `%`), slider, and Reset button (`>=44px` targets).
 * Location: src/app/character/avatar/MorphSliderField.tsx
 */
import { useEffect, useState } from 'react';
import {
  ArrowsHorizontal,
  ArrowsInLineHorizontal,
  ArrowsOutLineHorizontal,
  ArrowsVertical,
  Barbell,
  Brain,
  CaretDown,
  CaretRight,
  CaretUp,
  Circle,
  CircleHalf,
  Compass,
  Cube,
  Diamond,
  Ear,
  Eye,
  EyeSlash,
  Footprints,
  Hand,
  HandPointing,
  Heart,
  Ruler,
  Scales,
  Shield,
  SlidersHorizontal,
  Smiley,
  Sneaker,
  Sparkle,
  UserCircle,
  WaveSine,
  Wrench,
} from '@phosphor-icons/react';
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

export type MorphUnitMode = 'cm' | 'pct';

export function MorphRegionIcon({ iconKey, className = 'h-4 w-4 shrink-0 text-primary' }: { iconKey: string; className?: string }) {
  switch (iconKey) {
    case 'ruler': return <Ruler className={className} aria-hidden />;
    case 'scale': return <Scales className={className} aria-hidden />;
    case 'barbell': return <Barbell className={className} aria-hidden />;
    case 'user-circle': return <UserCircle className={className} aria-hidden />;
    case 'person': return <UserCircle className={className} aria-hidden />;
    case 'shoulders':
    case 'arrows-horizontal': return <ArrowsHorizontal className={className} aria-hidden />;
    case 'arrows-vertical':
    case 'arrow-up-down': return <ArrowsVertical className={className} aria-hidden />;
    case 'arrows-out-line-horizontal': return <ArrowsOutLineHorizontal className={className} aria-hidden />;
    case 'arrows-in-line-horizontal': return <ArrowsInLineHorizontal className={className} aria-hidden />;
    case 'angle': return <Compass className={className} aria-hidden />;
    case 'shield':
    case 'torso': return <Shield className={className} aria-hidden />;
    case 'heart': return <Heart className={className} aria-hidden />;
    case 'align-justify': return <SlidersHorizontal className={className} aria-hidden />;
    case 'cube': return <Cube className={className} aria-hidden />;
    case 'circle': return <Circle className={className} aria-hidden />;
    case 'circle-half':
    case 'hips': return <CircleHalf className={className} aria-hidden />;
    case 'hand': return <Hand className={className} aria-hidden />;
    case 'hand-pointing': return <HandPointing className={className} aria-hidden />;
    case 'wrench': return <Wrench className={className} aria-hidden />;
    case 'sneaker': return <Sneaker className={className} aria-hidden />;
    case 'footprints':
    case 'foot': return <Footprints className={className} aria-hidden />;
    case 'brain': return <Brain className={className} aria-hidden />;
    case 'eye': return <Eye className={className} aria-hidden />;
    case 'eye-slash': return <EyeSlash className={className} aria-hidden />;
    case 'sparkle': return <Sparkle className={className} aria-hidden />;
    case 'wave-sine':
    case 'nose': return <WaveSine className={className} aria-hidden />;
    case 'smiley':
    case 'mouth': return <Smiley className={className} aria-hidden />;
    case 'caret-up': return <CaretUp className={className} aria-hidden />;
    case 'caret-down': return <CaretDown className={className} aria-hidden />;
    case 'diamond':
    case 'jaw': return <Diamond className={className} aria-hidden />;
    case 'ear': return <Ear className={className} aria-hidden />;
    default: return <SlidersHorizontal className={className} aria-hidden />;
  }
}

export function MorphSliderField({
  meta,
  value,
  unit,
  disabled,
  onChange,
}: {
  meta: AvatarMorphParamMeta;
  value: number;
  unit: MorphUnitMode;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const key = meta.key as AvatarMorphParamKey;
  const spec = AVATAR_MORPH_MEASUREMENT_SPECS[key];
  const displayVal = unit === 'cm' ? morphToCm(key, value) : morphToPercent(value);
  const minDisplay = unit === 'cm' ? Math.round((spec.baseCm - spec.deltaCm) * 10) / 10 : -100;
  const maxDisplay = unit === 'cm' ? Math.round((spec.baseCm + spec.deltaCm) * 10) / 10 : 100;
  const unitSuffix = unit === 'cm' ? 'cm' : '%';
  const formatDraft = (val: number) => (unit === 'cm' ? val.toFixed(1) : String(val));
  const [draftText, setDraftText] = useState(() => formatDraft(displayVal));

  useEffect(() => {
    setDraftText(formatDraft(displayVal));
  }, [displayVal, unit]);

  const commitDraft = () => {
    const normalized = draftText.replace(',', '.').trim();
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed)) {
      setDraftText(formatDraft(displayVal));
      return;
    }
    const nextMorph = unit === 'cm' ? cmToMorph(key, parsed) : percentToMorph(parsed);
    const nextDisplay = unit === 'cm' ? morphToCm(key, nextMorph) : morphToPercent(nextMorph);
    // Sync immediately even when clamping produces the same committed prop value.
    setDraftText(formatDraft(nextDisplay));
    onChange(nextMorph);
  };

  return (
    <div className="space-y-1.5" data-morph-field={meta.key}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={`morph-${meta.key}`} className="inline-flex min-w-0 items-center gap-1.5 text-sm">
          <MorphRegionIcon iconKey={spec.iconKey} className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate">{meta.labelDe}</span>
        </Label>
        <div className="flex items-center gap-1.5">
          <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-border bg-input-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
            <Input
              type="text"
              inputMode="decimal"
              aria-label={`${meta.labelDe} (${unitSuffix})`}
              data-testid={`morph-input-${meta.key}`}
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
            className="min-h-11 px-2.5 text-xs"
            aria-label={`${meta.labelDe} zurücksetzen`}
            disabled={disabled || Math.abs(value - meta.default) < 1e-4}
            onClick={() => onChange(meta.default)}
          >
            Reset
          </Button>
        </div>
      </div>
      <Slider
        id={`morph-${meta.key}`}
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
        <span>{unit === 'cm' ? `${minDisplay.toFixed(1)} cm` : `${minDisplay}%`}</span>
        <span aria-hidden>{formatDraft(displayVal)} {unitSuffix}</span>
        <span>{unit === 'cm' ? `${maxDisplay.toFixed(1)} cm` : `+${maxDisplay}%`}</span>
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
}) {
  if (items.length === 0) return null;
  const panelId = `${testIdPrefix}-panel-${region.id}`;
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
        <MorphRegionIcon iconKey={region.iconKey} className="h-4 w-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{region.labelDe}</span>
          <span className="block text-xs text-muted-foreground">{region.descriptionDe}</span>
        </span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {modifiedCount > 0 ? (
            <span className="rounded border border-primary/40 bg-primary/15 px-1.5 py-0.5 font-semibold text-foreground">
              {modifiedCount} aktiv
            </span>
          ) : (
            <>
              {items.length}
              <span className="sr-only"> Regler</span>
            </>
          )}
        </span>
      </button>
      {isOpen ? (
        <div
          id={panelId}
          className="grid grid-cols-1 gap-4 border-t border-border p-4 @[520px]/controls:grid-cols-2"
        >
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
      ) : null}
    </div>
  );
}
