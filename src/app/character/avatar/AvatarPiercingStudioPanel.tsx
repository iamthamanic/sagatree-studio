/**
 * AvatarPiercingStudioPanel — CC-08C multi-slot vertex-/landmark-anchored Earring & Piercing Studio.
 * Location: src/app/character/avatar/AvatarPiercingStudioPanel.tsx
 */
import { useRef } from 'react';
import { Check, Plus, Sparkle, Trash } from '@phosphor-icons/react';
import {
  EAR_PIERCING_SLOT_IDS,
  FACE_PIERCING_SLOT_IDS,
  MAX_AVATAR_PIERCINGS,
  PIERCING_COLOR_PRESETS,
  PIERCING_SIDES,
  PIERCING_SIDE_MODE_BY_SLOT,
  PIERCING_STYLES_BY_SLOT,
  createDefaultPiercingItem,
  resolveEffectiveAvatarPiercings,
  validateAvatarPiercings,
  type AvatarPiercingItemV1,
  type PiercingSide,
  type PiercingSlotId,
  type PiercingStyleId,
} from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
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
import { LookSliderIcon } from './icons/LookSliderIcon';

const SLOT_LABEL_KEYS = {
  ear_lobe: 'editors.character.avatar.piercing.slot.ear_lobe',
  ear_helix: 'editors.character.avatar.piercing.slot.ear_helix',
  ear_tragus: 'editors.character.avatar.piercing.slot.ear_tragus',
  ear_conch: 'editors.character.avatar.piercing.slot.ear_conch',
  ear_industrial: 'editors.character.avatar.piercing.slot.ear_industrial',
  nose_nostril: 'editors.character.avatar.piercing.slot.nose_nostril',
  nose_septum: 'editors.character.avatar.piercing.slot.nose_septum',
  eyebrow: 'editors.character.avatar.piercing.slot.eyebrow',
  lip_labret: 'editors.character.avatar.piercing.slot.lip_labret',
  lip_side: 'editors.character.avatar.piercing.slot.lip_side',
  lip_snakebites: 'editors.character.avatar.piercing.slot.lip_snakebites',
  nose_bridge: 'editors.character.avatar.piercing.slot.nose_bridge',
} as const satisfies Record<PiercingSlotId, string>;

const SIDE_LABEL_KEYS = {
  left: 'editors.character.avatar.piercing.side.left',
  right: 'editors.character.avatar.piercing.side.right',
  both: 'editors.character.avatar.piercing.side.both',
} as const satisfies Record<PiercingSide, string>;

const STYLE_LABEL_KEYS = {
  ring: 'editors.character.avatar.piercing.style.ring',
  stud: 'editors.character.avatar.piercing.style.stud',
  drop: 'editors.character.avatar.piercing.style.drop',
  barbell: 'editors.character.avatar.piercing.style.barbell',
  horseshoe: 'editors.character.avatar.piercing.style.horseshoe',
} as const satisfies Record<PiercingStyleId, string>;

const COLOR_LABEL_KEYS = {
  gold: 'editors.character.avatar.piercing.colorPreset.gold',
  silver: 'editors.character.avatar.piercing.colorPreset.silver',
  obsidian: 'editors.character.avatar.piercing.colorPreset.obsidian',
  'rose-gold': 'editors.character.avatar.piercing.colorPreset.roseGold',
  'cyber-cyan': 'editors.character.avatar.piercing.colorPreset.cyberCyan',
  crimson: 'editors.character.avatar.piercing.colorPreset.crimson',
} as const;

export function AvatarPiercingStudioPanel({
  piercings,
  legacyAccessoryTraitId,
  disabled,
  onChange,
  onFocusFace,
}: {
  piercings: readonly AvatarPiercingItemV1[] | undefined;
  legacyAccessoryTraitId?: string | null;
  disabled?: boolean;
  onChange: (next: AvatarPiercingItemV1[]) => void;
  onFocusFace?: () => void;
}) {
  const { t } = useLocale();
  const nextIdSeqRef = useRef(0);
  const effectiveList = resolveEffectiveAvatarPiercings(piercings, legacyAccessoryTraitId);
  const safeList = validateAvatarPiercings(effectiveList);
  const atLimit = safeList.length >= MAX_AVATAR_PIERCINGS;

  const addSlot = (slot: PiercingSlotId) => {
    if (disabled || atLimit) return;
    onFocusFace?.();
    const taken = new Set(safeList.map((p) => p.id));
    let id = `${slot}-${nextIdSeqRef.current}`;
    while (taken.has(id)) {
      nextIdSeqRef.current += 1;
      id = `${slot}-${nextIdSeqRef.current}`;
    }
    nextIdSeqRef.current += 1;
    onChange(validateAvatarPiercings([...safeList, createDefaultPiercingItem(slot, { id })]));
  };

  const updateItem = (id: string, patch: Partial<AvatarPiercingItemV1>) => {
    onFocusFace?.();
    onChange(validateAvatarPiercings(safeList.map((p) => (p.id === id ? { ...p, ...patch } : p))));
  };

  const removeItem = (id: string) => {
    onFocusFace?.();
    onChange(safeList.filter((p) => p.id !== id));
  };

  const renderAddButtons = (
    slots: readonly PiercingSlotId[],
    groupLabelKey: 'editors.character.avatar.piercing.earGroup' | 'editors.character.avatar.piercing.faceGroup',
  ) => (
    <div className="space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{t(groupLabelKey)}</span>
      <div className="flex flex-wrap gap-2">
        {slots.map((slot) => {
          const activeCount = safeList.filter((p) => p.slot === slot).length;
          const slotLabel = t(SLOT_LABEL_KEYS[slot]);
          return (
            <Button
              key={slot}
              type="button"
              variant={activeCount > 0 ? 'default' : 'outline'}
              className="min-h-11 gap-1 text-xs"
              aria-label={activeCount > 0 ? `${slotLabel} (${activeCount})` : slotLabel}
              data-testid={`piercing-add-${slot}`}
              disabled={disabled || atLimit}
              onClick={() => addSlot(slot)}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{slotLabel}</span>
              {activeCount > 0 ? <span className="font-mono text-xs opacity-85">({activeCount})</span> : null}
            </Button>
          );
        })}
      </div>
    </div>
  );

  return (
    <section
      className="w-full min-w-0 space-y-4 rounded-lg border border-border bg-card p-4"
      aria-labelledby="creator-piercings-heading"
      data-testid="avatar-piercing-studio-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Sparkle className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <h3 id="creator-piercings-heading" className="text-base font-semibold">
              {t('editors.character.avatar.piercing.title')}
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('editors.character.avatar.piercing.desc')}
          </p>
        </div>
        <span className="font-mono text-xs text-muted-foreground">
          {safeList.length}/{MAX_AVATAR_PIERCINGS}
        </span>
      </div>

      {renderAddButtons(EAR_PIERCING_SLOT_IDS, 'editors.character.avatar.piercing.earGroup')}
      {renderAddButtons(FACE_PIERCING_SLOT_IDS, 'editors.character.avatar.piercing.faceGroup')}

      {atLimit ? (
        <p className="text-xs text-amber-700 dark:text-amber-400" role="status">
          {t('editors.character.avatar.piercing.maxReached', { max: MAX_AVATAR_PIERCINGS })}
        </p>
      ) : null}

      {safeList.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
          {t('editors.character.avatar.piercing.empty')}
        </p>
      ) : (
        <div className="space-y-3">
          {safeList.map((item) => {
            const sideMode = PIERCING_SIDE_MODE_BY_SLOT[item.slot];
            const styles = PIERCING_STYLES_BY_SLOT[item.slot];
            const slotLabel = t(SLOT_LABEL_KEYS[item.slot]);
            return (
              <div
                key={item.id}
                className="space-y-3 rounded-md border border-border bg-muted/15 p-3"
                data-testid={`piercing-item-${item.id}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{slotLabel}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 gap-1 text-xs text-destructive hover:text-destructive"
                    aria-label={`${t('editors.character.avatar.piercing.remove')} ${slotLabel}`}
                    data-testid={`piercing-remove-${item.id}`}
                    disabled={disabled}
                    onClick={() => removeItem(item.id)}
                  >
                    <Trash className="h-4 w-4 shrink-0" aria-hidden />
                    {t('editors.character.avatar.piercing.remove')}
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-3 @[460px]/controls:grid-cols-2">
                  {sideMode === 'selectable' ? (
                    <div className="space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">{t('editors.character.avatar.piercing.side')}</span>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${slotLabel} — ${t('editors.character.avatar.piercing.side')}`}>
                        {PIERCING_SIDES.map((s) => (
                          <Button
                            key={s}
                            type="button"
                            variant={item.side === s ? 'default' : 'outline'}
                            className="min-h-11 flex-1 text-xs"
                            aria-pressed={item.side === s}
                            disabled={disabled}
                            onClick={() => updateItem(item.id, { side: s })}
                          >
                            {t(SIDE_LABEL_KEYS[s])}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <Label htmlFor={`piercing-style-${item.id}`}>{t('editors.character.avatar.piercing.style')}</Label>
                    <Select
                      value={item.style}
                      disabled={disabled || styles.length <= 1}
                      onValueChange={(v) => updateItem(item.id, { style: v as PiercingStyleId })}
                    >
                      <SelectTrigger id={`piercing-style-${item.id}`} className="min-h-11 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {styles.map((st) => (
                          <SelectItem key={st} value={st}>
                            {t(STYLE_LABEL_KEYS[st])}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`piercing-ox-${item.id}`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="piercingOffsetX" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.piercing.offsetX')}</Label>
                      <output htmlFor={`piercing-ox-${item.id}`} className="font-mono">{item.offsetX.toFixed(2)}</output>
                    </div>
                    <Slider id={`piercing-ox-${item.id}`} aria-label={t('editors.character.avatar.piercing.offsetX')} className="min-h-11" disabled={disabled} min={-1} max={1} step={0.05} value={[item.offsetX]} onValueChange={(v) => updateItem(item.id, { offsetX: v[0] ?? 0 })} />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`piercing-oy-${item.id}`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="piercingOffsetY" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.piercing.offsetY')}</Label>
                      <output htmlFor={`piercing-oy-${item.id}`} className="font-mono">{item.offsetY.toFixed(2)}</output>
                    </div>
                    <Slider id={`piercing-oy-${item.id}`} aria-label={t('editors.character.avatar.piercing.offsetY')} className="min-h-11" disabled={disabled} min={-1} max={1} step={0.05} value={[item.offsetY]} onValueChange={(v) => updateItem(item.id, { offsetY: v[0] ?? 0 })} />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`piercing-depth-${item.id}`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="piercingDepth" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.piercing.depth')}</Label>
                      <output htmlFor={`piercing-depth-${item.id}`} className="font-mono">{item.depth.toFixed(2)}</output>
                    </div>
                    <Slider id={`piercing-depth-${item.id}`} aria-label={t('editors.character.avatar.piercing.depth')} className="min-h-11" disabled={disabled} min={-1} max={1} step={0.05} value={[item.depth]} onValueChange={(v) => updateItem(item.id, { depth: v[0] ?? 0 })} />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`piercing-scale-${item.id}`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="piercingScale" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.piercing.scale')}</Label>
                      <output htmlFor={`piercing-scale-${item.id}`} className="font-mono">{Math.round(item.scale * 100)}%</output>
                    </div>
                    <Slider id={`piercing-scale-${item.id}`} aria-label={t('editors.character.avatar.piercing.scale')} className="min-h-11" disabled={disabled} min={0.5} max={2} step={0.05} value={[item.scale]} onValueChange={(v) => updateItem(item.id, { scale: v[0] ?? 1 })} />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`piercing-rot-${item.id}`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="piercingRotation" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.piercing.rotation')}</Label>
                      <output htmlFor={`piercing-rot-${item.id}`} className="font-mono">{Math.round(item.rotation)}°</output>
                    </div>
                    <Slider id={`piercing-rot-${item.id}`} aria-label={t('editors.character.avatar.piercing.rotation')} className="min-h-11" disabled={disabled} min={-180} max={180} step={5} value={[item.rotation]} onValueChange={(v) => updateItem(item.id, { rotation: v[0] ?? 0 })} />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-xs">
                      <Label htmlFor={`piercing-glow-${item.id}`} className="inline-flex items-center gap-1.5"><LookSliderIcon iconKey="piercingGlow" className="h-[18px] w-[18px] shrink-0 text-primary" />{t('editors.character.avatar.piercing.glow')}</Label>
                      <output htmlFor={`piercing-glow-${item.id}`} className="font-mono">{Math.round(item.emissiveGlow * 100)}%</output>
                    </div>
                    <Slider id={`piercing-glow-${item.id}`} aria-label={t('editors.character.avatar.piercing.glow')} className="min-h-11" disabled={disabled} min={0} max={1} step={0.05} value={[item.emissiveGlow]} onValueChange={(v) => updateItem(item.id, { emissiveGlow: v[0] ?? 0 })} />
                  </div>

                  <div className="min-w-0 space-y-2 @[460px]/controls:col-span-2">
                    <Label htmlFor={`piercing-hex-${item.id}`}>{t('editors.character.avatar.piercing.color')}</Label>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${slotLabel} — ${t('editors.character.avatar.piercing.color')}`}>
                      {PIERCING_COLOR_PRESETS.map((p) => {
                        const active = item.color.toUpperCase() === p.hex.toUpperCase();
                        const darkCheck = p.id === 'silver' || p.id === 'gold' || p.id === 'rose-gold' || p.id === 'cyber-cyan';
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-label={t(COLOR_LABEL_KEYS[p.id])}
                            aria-pressed={active}
                            disabled={disabled}
                            onClick={() => updateItem(item.id, { color: p.hex })}
                            className={`flex h-11 w-11 items-center justify-center rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 ${active ? 'border-primary ring-2 ring-primary/50' : 'border-border hover:border-accent'}`}
                            style={{ backgroundColor: p.hex }}
                          >
                            {active ? <Check className={`h-4 w-4 ${darkCheck ? 'text-slate-900' : 'text-white'}`} weight="bold" aria-hidden /> : null}
                          </button>
                        );
                      })}
                    </div>
                    <HexColorField
                      id={`piercing-hex-${item.id}`}
                      colorInputLabel={t('editors.character.avatar.piercing.colorPick')}
                      hexInputLabel={t('editors.character.avatar.piercing.colorHex')}
                      hexTestId={`piercing-hex-input-${item.id}`}
                      value={item.color}
                      disabled={disabled}
                      onCommit={(hex) => updateItem(item.id, { color: hex })}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
