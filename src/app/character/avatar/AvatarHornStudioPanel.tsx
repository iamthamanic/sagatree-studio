/**
 * AvatarHornStudioPanel — Paket B (CC-05B) Horn Studio:
 * Quick equip (`Keine` | `Gebogene Hörner` | `Kleine Hörner`), live 5 shapes,
 * keratin color swatches + hex, base-pivoted scale (`50–180%`), X spread & Y height.
 * Location: src/app/character/avatar/AvatarHornStudioPanel.tsx
 */
import { ArrowCounterClockwise, Check, Crown } from '@phosphor-icons/react';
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
  { id: 'none', labelDe: 'Keine' },
  { id: 'horns-curved', labelDe: 'Gebogene Hörner' },
  { id: 'horns-small', labelDe: 'Kleine Hörner' },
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
            Hörner-Studio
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
          Zurücksetzen
        </Button>
      </div>

      {onEquipHornTrait ? (
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Hörner-Modell</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Hörner auswählen">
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
                  {opt.labelDe}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 @[460px]/controls:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="horn-shape-select">Form</Label>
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
          <Label htmlFor="horn-hex-color">Farbe</Label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hörner-Farbe">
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
            colorInputLabel="Hörner-Farbe auswählen"
            hexInputLabel="Hörner-Farbe Hexwert"
            hexTestId="horn-hex-input"
            value={safe.color}
            disabled={controlsDisabled}
            onCommit={(hex) => update({ color: hex })}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <div className="flex justify-between text-xs">
            <Label htmlFor="horn-scale-slider">Größe</Label>
            <output htmlFor="horn-scale-slider" className="font-mono">{Math.round(safe.scale * 100)}%</output>
          </div>
          <Slider
            id="horn-scale-slider"
            data-testid="horn-scale-slider"
            aria-label="Hörner Größe"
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
            <Label htmlFor="horn-x-slider">Spreizung X</Label>
            <output htmlFor="horn-x-slider" className="font-mono">{safe.offsetX.toFixed(2)}</output>
          </div>
          <Slider
            id="horn-x-slider"
            data-testid="horn-x-slider"
            aria-label="Hörner Spreizung X"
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
            <Label htmlFor="horn-y-slider">Höhe Y</Label>
            <output htmlFor="horn-y-slider" className="font-mono">{safe.offsetY.toFixed(2)}</output>
          </div>
          <Slider
            id="horn-y-slider"
            data-testid="horn-y-slider"
            aria-label="Hörner Höhe Y"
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
          Wähle oben ein Hörner-Modell, um Form, Farbe, Größe und Position live am Schädel zu prüfen.
        </p>
      ) : null}
    </section>
  );
}
