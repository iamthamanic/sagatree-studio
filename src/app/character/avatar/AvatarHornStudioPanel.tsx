/**
 * AvatarHornStudioPanel — Paket B (CC-05B) Horn Studio:
 * Quick equip (`Keine` | `Gebogene Hörner` | `Kleine Hörner`), live 5 shapes,
 * keratin color swatches + hex, base-pivoted scale (`50–180%`), X spread & Y height.
 * Location: src/app/character/avatar/AvatarHornStudioPanel.tsx
 */
import { ArrowCounterClockwise, Check, Crown } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import { LookSliderIcon } from './icons/LookSliderIcon';
import {
  HORN_COLOR_PRESETS,
  HORN_SHAPES,
  createDefaultHornStyle,
  validateHornStyle,
  type AvatarHornStyleV1,
  type HornShapeId,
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
  { id: 'horns-curved', labelKey: 'editors.character.avatar.hornCurved' },
  { id: 'horns-small', labelKey: 'editors.character.avatar.hornSmall' },
] as const;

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
  onEquipHornTrait?: (traitId: string | null) => void;
  onFocusFace?: () => void;
}) {
  const { t } = useLocale();
  const safe = validateHornStyle(horns);
  const update = (patch: Partial<AvatarHornStyleV1>) => {
    onFocusFace?.();
    onChange(validateHornStyle({ ...safe, ...patch }));
  };
  const isHornEquipped =
    equippedEarsTraitId === 'horns-curved' || equippedEarsTraitId === 'horns-small';
  const controlsDisabled = Boolean(disabled || (onEquipHornTrait && !isHornEquipped));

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
          disabled={disabled}
          onClick={() => update(createDefaultHornStyle())}
        >
          <ArrowCounterClockwise className="h-4 w-4 shrink-0" aria-hidden />
          {t('editors.character.avatar.reset')}
        </Button>
      </div>

      {onEquipHornTrait ? (
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('editors.character.avatar.hornModel')}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('editors.character.avatar.selectHorns')}>
            {QUICK_HORN_OPTIONS.map((opt) => {
              const active =
                opt.id === 'none' ? !isHornEquipped : equippedEarsTraitId === opt.id;
              return (
                <Button
                  key={opt.id}
                  type="button"
                  variant={active ? 'default' : 'outline'}
                  className="min-h-11 text-xs"
                  aria-pressed={active}
                  data-testid={`horn-equip-${opt.id}`}
                  disabled={disabled}
                  onClick={() => {
                    onFocusFace?.();
                    onEquipHornTrait(opt.id === 'none' ? null : opt.id);
                  }}
                >
                  {t(opt.labelKey)}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="horn-shape-select">{t('editors.character.avatar.shape')}</Label>
          <Select
            value={safe.shape}
            disabled={controlsDisabled}
            onValueChange={(v) => update({ shape: v as HornShapeId })}
          >
            <SelectTrigger id="horn-shape-select" className="min-h-11 w-full" data-testid="horn-shape-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HORN_SHAPES.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.labelDe}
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
              const checkClass = p.id === 'bone' ? 'text-slate-900' : 'text-white';
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-label={p.labelDe}
                  aria-pressed={active}
                  data-testid={`horn-color-${p.id}`}
                  disabled={controlsDisabled}
                  onClick={() => update({ color: p.hex })}
                  className={`flex h-11 w-11 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'border-primary ring-2 ring-primary/50'
                      : 'border-border hover:border-accent'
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
            <Label htmlFor="horn-scale-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornScale" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.size')}</Label>
            <output htmlFor="horn-scale-slider" className="font-mono">{Math.round(safe.scale * 100)}%</output>
          </div>
          <Slider
            id="horn-scale-slider"
            data-testid="horn-scale-slider"
            aria-label={t('editors.character.avatar.hornScale')}
            className="min-h-11"
            disabled={controlsDisabled}
            min={0.5}
            max={1.8}
            step={0.05}
            value={[safe.scale]}
            onValueChange={(v) => update({ scale: v[0] ?? 1 })}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-x-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornSpreadX" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.hornSpreadX')}</Label>
            <output htmlFor="horn-x-slider" className="font-mono">{safe.offsetX.toFixed(2)}</output>
          </div>
          <Slider
            id="horn-x-slider"
            data-testid="horn-x-slider"
            aria-label={t('editors.character.avatar.hornSpreadX')}
            className="min-h-11"
            disabled={controlsDisabled}
            min={-0.4}
            max={0.4}
            step={0.02}
            value={[safe.offsetX]}
            onValueChange={(v) => update({ offsetX: v[0] ?? 0 })}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-y-slider" className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="hornHeightY" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.hornHeightY')}</Label>
            <output htmlFor="horn-y-slider" className="font-mono">{safe.offsetY.toFixed(2)}</output>
          </div>
          <Slider
            id="horn-y-slider"
            data-testid="horn-y-slider"
            aria-label={t('editors.character.avatar.hornHeightY')}
            className="min-h-11"
            disabled={controlsDisabled}
            min={-0.4}
            max={0.4}
            step={0.02}
            value={[safe.offsetY]}
            onValueChange={(v) => update({ offsetY: v[0] ?? 0 })}
          />
        </div>
      </div>

      {!isHornEquipped && onEquipHornTrait ? (
        <p className="text-xs text-muted-foreground">
          {t('editors.character.avatar.hornHint')}
        </p>
      ) : null}
    </section>
  );
}
