/**
 * AvatarMuscleVisibilityControls — CC-08B independent 0–100% skin muscle definition controls
 * for all 9 body regions (decoupled from 3D muscle volume shape keys).
 * Location: src/app/character/avatar/AvatarMuscleVisibilityControls.tsx
 */
import { useEffect, useState } from 'react';
import {
  MUSCLE_VISIBILITY_KEYS,
  type AvatarMuscleVisibilityMapV1,
  type MuscleVisibilityKey,
} from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Slider } from '../../../shared/ui/slider';
import { LookSliderIcon } from './icons/LookSliderIcon';
import { MUSCLE_VIS_LABEL_KEYS } from './morph-i18n-keys';

const VISIBILITY_ICON_MAP: Readonly<Record<MuscleVisibilityKey, string>> = {
  chestDefinition: 'chestMuscle',
  absDefinition: 'absDefinition',
  shoulderDefinition: 'shoulderMuscle',
  upperArmDefinition: 'upperArmMuscle',
  forearmDefinition: 'forearmMuscle',
  backDefinition: 'backMuscle',
  gluteDefinition: 'gluteDefinition',
  thighDefinition: 'thighMuscle',
  calfDefinition: 'calfMuscle',
};

function PercentSliderRow({
  id,
  testIdPrefix,
  iconKey,
  label,
  pct,
  resetDisabled,
  disabled,
  onChangePct,
  onReset,
}: {
  id: string;
  testIdPrefix: string;
  iconKey: string;
  label: string;
  pct: number;
  resetDisabled: boolean;
  disabled?: boolean;
  onChangePct: (nextPct: number) => void;
  onReset: () => void;
}) {
  const { t } = useLocale();
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const [draft, setDraft] = useState(String(safePct));

  useEffect(() => {
    setDraft(String(safePct));
  }, [safePct]);

  const commit = () => {
    const raw = draft.replace(',', '.').trim();
    if (!/^[+-]?\d+(\.\d+)?$/.test(raw)) {
      setDraft(String(safePct));
      return;
    }
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(String(safePct));
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(parsed)));
    setDraft(String(clamped));
    // Guard against no-op blur/Enter wiping per-region overrides via the master slider.
    if (clamped === safePct) return;
    onChangePct(clamped);
  };

  return (
    <div className="space-y-1.5" data-muscle-vis-field={id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={`muscle-vis-${id}`} className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-sm leading-tight">
          <LookSliderIcon iconKey={iconKey} className="h-[18px] w-[18px] shrink-0 text-primary" />
          <span className="break-words">{label}</span>
        </Label>
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-border bg-input-background focus-within:border-ring focus-within:ring-2 focus-within:ring-ring">
            <Input
              type="text"
              inputMode="numeric"
              aria-label={`${label} (%)`}
              data-testid={`${testIdPrefix}-input-${id}`}
              disabled={disabled}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraft(String(safePct));
                }
              }}
              className="h-11 w-14 shrink-0 border-0 bg-transparent px-2 text-right font-mono text-xs tabular-nums focus-visible:border-transparent focus-visible:ring-0"
            />
            <span className="shrink-0 pr-2.5 pl-0.5 font-mono text-xs text-muted-foreground" aria-hidden>
              %
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 min-w-11 px-2.5 text-xs"
            aria-label={t('editors.character.avatar.resetSliderAria', { label })}
            disabled={disabled || resetDisabled}
            onClick={onReset}
          >
            {t('editors.character.avatar.resetShort')}
          </Button>
        </div>
      </div>
      <Slider
        id={`muscle-vis-${id}`}
        aria-label={label}
        data-testid={`${testIdPrefix}-slider-${id}`}
        className="min-h-11"
        disabled={disabled}
        value={[safePct]}
        min={0}
        max={100}
        step={1}
        onValueChange={(values) => onChangePct(values[0] ?? safePct)}
      />
      <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
        <span>0%</span>
        <span aria-hidden>{safePct}%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

export function AvatarMuscleVisibilityControls({
  visibility,
  onChange,
  inheritedVisibility,
  disabled = false,
}: {
  visibility?: AvatarMuscleVisibilityMapV1;
  onChange: (next: AvatarMuscleVisibilityMapV1 | undefined) => void;
  inheritedVisibility: Readonly<Record<MuscleVisibilityKey, number>>;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const toPct = (raw: number | undefined): number =>
    typeof raw === 'number' && Number.isFinite(raw)
      ? Math.max(0, Math.min(100, Math.round(Math.max(0, Math.min(1, raw)) * 100)))
      : 0;

  const regionPct = (key: MuscleVisibilityKey): number => {
    const raw = visibility?.[key];
    return typeof raw === 'number' && Number.isFinite(raw)
      ? toPct(raw)
      : toPct(inheritedVisibility[key]);
  };

  const allPcts = MUSCLE_VISIBILITY_KEYS.map(regionPct);
  const avgPct = Math.round(allPcts.reduce((sum, p) => sum + p, 0) / allPcts.length);
  const isMixed = allPcts.some((p) => p !== allPcts[0]);
  const hasAnyOverride = Boolean(
    visibility &&
      MUSCLE_VISIBILITY_KEYS.some(
        (k) => typeof visibility[k] === 'number' && Number.isFinite(visibility[k]),
      ),
  );

  const setAll = (nextPct: number) => {
    const norm = Math.round(Math.max(0, Math.min(100, nextPct))) / 100;
    const next: AvatarMuscleVisibilityMapV1 = {};
    for (const k of MUSCLE_VISIBILITY_KEYS) {
      next[k] = norm;
    }
    onChange(next);
  };

  const setOne = (key: MuscleVisibilityKey, nextPct: number) => {
    const norm = Math.round(Math.max(0, Math.min(100, nextPct))) / 100;
    const next: AvatarMuscleVisibilityMapV1 = { ...(visibility ?? {}), [key]: norm };
    onChange(next);
  };

  const resetOne = (key: MuscleVisibilityKey) => {
    if (!visibility) return;
    const next: AvatarMuscleVisibilityMapV1 = { ...visibility };
    delete next[key];
    const remaining = MUSCLE_VISIBILITY_KEYS.some((k) => typeof next[k] === 'number');
    onChange(remaining ? next : undefined);
  };

  return (
    <div
      className="space-y-4 border-b border-border bg-muted/15 p-4"
      data-testid="muscle-visibility-controls"
    >
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-foreground">
          {t('editors.character.avatar.muscleVis.heading')}
        </h4>
        <p className="text-xs text-muted-foreground">
          {t('editors.character.avatar.muscleVis.hint')}
        </p>
      </div>

      <div className="rounded-md border border-border bg-background/50 p-3" data-testid="muscle-visibility-master">
        <PercentSliderRow
          id="master"
          testIdPrefix="muscle-vis"
          iconKey="muscleDefinition"
          label={
            isMixed
              ? `${t('editors.character.avatar.muscleVis.masterLabel')} (${t('editors.character.avatar.muscleVis.mixedBadge')})`
              : t('editors.character.avatar.muscleVis.masterLabel')
          }
          pct={avgPct}
          resetDisabled={!hasAnyOverride}
          disabled={disabled}
          onChangePct={setAll}
          onReset={() => onChange(undefined)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 @[520px]/controls:grid-cols-2">
        {MUSCLE_VISIBILITY_KEYS.map((key) => {
          const isOverridden =
            typeof visibility?.[key] === 'number' && Number.isFinite(visibility[key]);
          return (
            <PercentSliderRow
              key={key}
              id={key}
              testIdPrefix="muscle-vis"
              iconKey={VISIBILITY_ICON_MAP[key]}
              label={t(MUSCLE_VIS_LABEL_KEYS[key])}
              pct={regionPct(key)}
              resetDisabled={!isOverridden}
              disabled={disabled}
              onChangePct={(p) => setOne(key, p)}
              onReset={() => resetOne(key)}
            />
          );
        })}
      </div>
    </div>
  );
}
