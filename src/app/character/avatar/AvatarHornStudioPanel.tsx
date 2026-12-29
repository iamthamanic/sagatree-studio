/**
 * AvatarHornStudioPanel — CC-08C Horns & Head Traits Studio (decoupled from Ears slot).
 * Quick equip (`Keine` | `Kleine Hörner` | `Gebogene Hörner` | `Widderhörner` | `Antennen`),
 * live 5 shapes, localized keratin color swatches + hex, base-pivoted scale (`50–180%`),
 * X spread, Y height & head-pivot tilt (`-35°..+35°`).
 * Location: src/app/character/avatar/AvatarHornStudioPanel.tsx
 */
import { ArrowCounterClockwise, Check, Crown } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import { LookSliderIcon } from './icons/LookSliderIcon';
import {
  HORN_COLOR_PRESETS,
  HORN_SHAPES,
  createDefaultHornStyle,
  isLegacyHornEarsTraitId,
  validateHornStyle,
  type AvatarHornStyleV1,
  type HornShapeId,
  type HornTraitId,
} from '../../../domains/character/avatar';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Slider } from '../../../shared/ui/slider';
import { HexColorField } from './HexColorField';

const QUICK_HORN_OPTIONS = [
  { id: 'none', labelKey: 'editors.character.avatar.none' },
  { id: 'horns-small', labelKey: 'editors.character.avatar.hornSmall' },
  { id: 'horns-curved', labelKey: 'editors.character.avatar.hornCurved' },
  { id: 'horns-ram', labelKey: 'editors.character.avatar.hornRam' },
  { id: 'antennae', labelKey: 'editors.character.avatar.hornAntennae' },
] as const;

const HORN_SHAPE_LABEL_KEYS = {
  curved: 'editors.character.avatar.hornShape.curved',
  small: 'editors.character.avatar.hornShape.small',
  swept: 'editors.character.avatar.hornShape.swept',
  ram: 'editors.character.avatar.hornShape.ram',
  crown: 'editors.character.avatar.hornShape.crown',
} as const satisfies Record<HornShapeId, string>;

const HORN_COLOR_LABEL_KEYS = {
  obsidian: 'editors.character.avatar.hornColorPreset.obsidian',
  bone: 'editors.character.avatar.hornColorPreset.bone',
  crimson: 'editors.character.avatar.hornColorPreset.crimson',
  'gold-bronze': 'editors.character.avatar.hornColorPreset.goldBronze',
  'ice-cyan': 'editors.character.avatar.hornColorPreset.iceCyan',
  'void-violet': 'editors.character.avatar.hornColorPreset.voidViolet',
} as const;

export function AvatarHornStudioPanel({
  horns,
  equippedEarsTraitId,
  disabled,
  onChange,
  onEquipHornTrait,
  onFocusFace,
}: {
  horns: AvatarHornStyleV1 | undefined;
  equippedEarsTraitId?: string | null;
  disabled?: boolean;
  onChange: (next: AvatarHornStyleV1) => void;
  onEquipHornTrait?: (traitId: HornTraitId | null) => void;
  onFocusFace?: () => void;
}) {
  const { t } = useLocale();
  const safe = validateHornStyle(horns);
  const effectiveTraitId: HornTraitId =
    safe.traitId ?? (isLegacyHornEarsTraitId(equippedEarsTraitId) ? (equippedEarsTraitId as HornTraitId) : 'none');
  const isHornEquipped = effectiveTraitId !== 'none';
  const isAntennae = effectiveTraitId === 'antennae';
  const controlsDisabled = Boolean(disabled || !isHornEquipped);
  const shapeDisabled = Boolean(controlsDisabled || isAntennae || effectiveTraitId === 'horns-ram');

  const update = (patch: Partial<AvatarHornStyleV1>) => {
    onFocusFace?.();
    onChange(validateHornStyle({ ...safe, traitId: effectiveTraitId, ...patch }));
  };

  const selectQuickTrait = (id: (typeof QUICK_HORN_OPTIONS)[number]['id']) => {
    onFocusFace?.();
    if (id === 'none') {
      onChange(validateHornStyle({ ...safe, traitId: 'none' }));
      onEquipHornTrait?.(null);
      return;
    }
    const nextShape: HornShapeId =
      id === 'horns-ram'
        ? 'ram'
        : id === 'horns-small'
          ? 'small'
          : id === 'horns-curved' && (safe.shape === 'small' || safe.shape === 'ram')
            ? 'curved'
            : safe.shape;
    onChange(validateHornStyle({ ...safe, traitId: id, shape: nextShape }));
    onEquipHornTrait?.(id);
  };

  return (
    <section
      className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
      aria-labelledby="creator-horns-heading"
      data-testid="avatar-horn-studio-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crown className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <h3 id="creator-horns-heading" className="text-base font-semibold">
            {t('editors.character.avatar.hornStudio')}
          </h3>
        </div>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 gap-1.5 text-xs"
          data-testid="horn-style-reset"
          disabled={controlsDisabled}
          onClick={() =>
            update({
              ...createDefaultHornStyle(),
              traitId: effectiveTraitId,
              ...(effectiveTraitId === 'horns-ram'
                ? { shape: 'ram' }
                : effectiveTraitId === 'horns-small'
                  ? { shape: 'small' }
                  : {}),
            })
          }
        >
          <ArrowCounterClockwise className="h-4 w-4 shrink-0" aria-hidden />
          {t('editors.character.avatar.reset')}
        </Button>
      </div>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">{t('editors.character.avatar.hornModel')}</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('editors.character.avatar.selectHorns')}>
          {QUICK_HORN_OPTIONS.map((opt) => {
            const active = opt.id === 'none' ? !isHornEquipped : effectiveTraitId === opt.id;
            return (
              <Button
                key={opt.id}
                type="button"
                variant={active ? 'default' : 'outline'}
                className="min-h-11 text-xs"
                aria-pressed={active}
                data-testid={`horn-equip-${opt.id}`}
                disabled={disabled}
                onClick={() => selectQuickTrait(opt.id)}
              >
                {t(opt.labelKey)}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="horn-shape-select">{t('editors.character.avatar.shape')}</Label>
          <Select
            value={safe.shape}
            disabled={shapeDisabled}
            onValueChange={(v) => update({ shape: v as HornShapeId })}
          >
            <SelectTrigger id="horn-shape-select" className="min-h-11 w-full" data-testid="horn-shape-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HORN_SHAPES.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {t(HORN_SHAPE_LABEL_KEYS[s.id])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0 space-y-2">
          <Label htmlFor="horn-hex-color">{t('editors.character.avatar.color')}</Label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('editors.character.avatar.hornColor')}>
            {HORN_COLOR_PRESETS.map((p) => {
              const active = safe.color.toUpperCase() === p.hex.toUpperCase();
              const checkClass =
                p.id === 'bone' || p.id === 'ice-cyan' || p.id === 'gold-bronze'
                  ? 'text-slate-900'
                  : 'text-white';
              const presetLabel = t(HORN_COLOR_LABEL_KEYS[p.id]);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-label={presetLabel}
                  aria-pressed={active}
                  data-testid={`horn-color-${p.id}`}
                  disabled={controlsDisabled}
                  onClick={() => update({ color: p.hex })}
                  className={`flex h-11 w-11 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 ${
                    active ? 'border-primary ring-2 ring-primary/50' : 'border-border hover:border-accent'
                  }`}
                  style={{ backgroundColor: p.hex }}
                >
                  {active ? <Check className={`h-4 w-4 ${checkClass}`} weight="bold" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
          <HexColorField
            id="horn-hex-color"
            colorInputLabel={t('editors.character.avatar.hornColorPick')}
            hexInputLabel={t('editors.character.avatar.hornColorHex')}
            hexTestId="horn-hex-input"
            value={safe.color}
            disabled={controlsDisabled}
            onCommit={(hex) => update({ color: hex })}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-scale-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornScale" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.hornScale')}</Label>
            <output htmlFor="horn-scale-slider" className="font-mono">{Math.round(safe.scale * 100)}%</output>
          </div>
          <Slider id="horn-scale-slider" data-testid="horn-scale-slider" aria-label={t('editors.character.avatar.hornScale')} className="min-h-11" disabled={controlsDisabled} min={0.5} max={1.8} step={0.05} value={[safe.scale]} onValueChange={(v) => update({ scale: v[0] ?? 1 })} />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-x-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornSpreadX" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.hornSpreadX')}</Label>
            <output htmlFor="horn-x-slider" className="font-mono">{safe.offsetX.toFixed(2)}</output>
          </div>
          <Slider id="horn-x-slider" data-testid="horn-x-slider" aria-label={t('editors.character.avatar.hornSpreadX')} className="min-h-11" disabled={controlsDisabled} min={-0.4} max={0.4} step={0.02} value={[safe.offsetX]} onValueChange={(v) => update({ offsetX: v[0] ?? 0 })} />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-y-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornHeightY" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.hornHeightY')}</Label>
            <output htmlFor="horn-y-slider" className="font-mono">{safe.offsetY.toFixed(2)}</output>
          </div>
          <Slider id="horn-y-slider" data-testid="horn-y-slider" aria-label={t('editors.character.avatar.hornHeightY')} className="min-h-11" disabled={controlsDisabled} min={-0.4} max={0.4} step={0.02} value={[safe.offsetY]} onValueChange={(v) => update({ offsetY: v[0] ?? 0 })} />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-tilt-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornTilt" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.hornTilt')}</Label>
            <output htmlFor="horn-tilt-slider" className="font-mono">{Math.round(safe.tilt ?? 0)}°</output>
          </div>
          <Slider id="horn-tilt-slider" data-testid="horn-tilt-slider" aria-label={t('editors.character.avatar.hornTilt')} className="min-h-11" disabled={controlsDisabled} min={-35} max={35} step={1} value={[safe.tilt ?? 0]} onValueChange={(v) => update({ tilt: v[0] ?? 0 })} />
        </div>
      </div>

      {!isHornEquipped ? (
        <p className="text-xs text-muted-foreground">{t('editors.character.avatar.hornHint')}</p>
      ) : null}
    </section>
  );
}
