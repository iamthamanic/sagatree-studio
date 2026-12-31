/**
 * AvatarModularWardrobeSection — Per-slot CC-11 single-piece wardrobe selectors.
 * Location: src/app/character/avatar/AvatarModularWardrobeSection.tsx
 */
import { Eye, EyeSlash } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import {
  MODULAR_WARDROBE_SLOTS,
  listModularWardrobePiecesForSlot,
  type AvatarModularWardrobeV1,
  type ModularWardrobeSlot,
} from '../../../domains/character/avatar';
import type { EquipmentSlot } from '../../../domains/character/inventory-v2';

interface AvatarModularWardrobeSectionProps {
  wardrobe: AvatarModularWardrobeV1 | undefined;
  onChange: (next: AvatarModularWardrobeV1 | undefined) => void;
  inventoryControlledSlots?: readonly ModularWardrobeSlot[];
  hiddenEquipmentSlots?: readonly EquipmentSlot[];
  onToggleSlotVisibility?: (slot: EquipmentSlot) => void;
  disabled?: boolean;
}

const SLOT_LABEL_KEY = {
  top: 'editors.character.avatar.modularWardrobe.slot.top',
  outerwear: 'editors.character.avatar.modularWardrobe.slot.outerwear',
  gloves: 'editors.character.avatar.modularWardrobe.slot.gloves',
  belt: 'editors.character.avatar.modularWardrobe.slot.belt',
  bottom: 'editors.character.avatar.modularWardrobe.slot.bottom',
  boots: 'editors.character.avatar.modularWardrobe.slot.boots',
} as const satisfies Readonly<Record<ModularWardrobeSlot, string>>;

const MODULAR_TO_EQUIP_SLOT: Readonly<Record<ModularWardrobeSlot, EquipmentSlot>> = {
  top: 'torsoInner',
  outerwear: 'torsoOuter',
  gloves: 'hands',
  belt: 'belt',
  bottom: 'legs',
  boots: 'feet',
};

export function AvatarModularWardrobeSection({
  wardrobe,
  onChange,
  inventoryControlledSlots,
  hiddenEquipmentSlots,
  onToggleSlotVisibility,
  disabled = false,
}: AvatarModularWardrobeSectionProps) {
  const { t } = useLocale();
  const hiddenSet = new Set(hiddenEquipmentSlots ?? []);
  const inventoryControlledSet = new Set(inventoryControlledSlots ?? []);

  const setSlot = (slot: ModularWardrobeSlot, pieceId: string | null) => {
    if ((wardrobe?.[slot] ?? null) === pieceId) return;
    const next: AvatarModularWardrobeV1 = {};
    for (const s of MODULAR_WARDROBE_SLOTS) {
      const val = s === slot ? pieceId : (wardrobe?.[s] ?? null);
      if (val) next[s] = val;
    }
    const hasAny = MODULAR_WARDROBE_SLOTS.some((s) => Boolean(next[s]));
    onChange(hasAny ? next : undefined);
  };

  return (
    <section
      aria-labelledby="modular-wardrobe-heading"
      className="space-y-4 rounded-md border border-border bg-card p-3.5"
      data-testid="modular-wardrobe-section"
    >
      <div>
        <h4 id="modular-wardrobe-heading" className="text-sm font-semibold text-foreground">
          {t('editors.character.avatar.modularWardrobe.title')}
        </h4>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('editors.character.avatar.modularWardrobe.description')}
        </p>
      </div>
      <div className="space-y-3">
        {MODULAR_WARDROBE_SLOTS.map((slot) => {
          const pieces = listModularWardrobePiecesForSlot(slot);
          const activeId = wardrobe?.[slot] ?? null;
          const equipSlot = MODULAR_TO_EQUIP_SLOT[slot];
          const isHidden = hiddenSet.has(equipSlot);
          const isInventoryControlled = inventoryControlledSet.has(slot);
          const slotLabel = t(SLOT_LABEL_KEY[slot]);
          const slotHeadingId = `modular-wardrobe-slot-label-${slot}`;
          const eyeActionLabel = t(
            isHidden
              ? 'editors.character.avatar.modularWardrobe.showSlot'
              : 'editors.character.avatar.modularWardrobe.hideSlot',
          );
          const eyeAriaLabel = `${slotLabel}: ${eyeActionLabel}`;
          const controlledHint = isInventoryControlled
            ? t('editors.character.avatar.modularWardrobe.inventoryControlledHint')
            : undefined;
          return (
            <div
              key={slot}
              role="group"
              aria-labelledby={slotHeadingId}
              className="space-y-1.5"
              data-testid={`modular-wardrobe-slot-${slot}`}
              data-inventory-controlled={isInventoryControlled ? 'true' : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span id={slotHeadingId} className="text-xs font-medium text-muted-foreground">
                    {slotLabel}
                  </span>
                  {isInventoryControlled ? (
                    <span
                      className="rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                      title={controlledHint}
                      data-testid={`modular-wardrobe-inventory-badge-${slot}`}
                    >
                      {t('editors.character.avatar.modularWardrobe.inventoryControlled')}
                    </span>
                  ) : null}
                </div>
                {onToggleSlotVisibility ? (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={isHidden}
                    aria-label={eyeAriaLabel}
                    title={eyeAriaLabel}
                    data-testid={`modular-wardrobe-eye-${equipSlot}`}
                    onClick={() => onToggleSlotVisibility(equipSlot)}
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                      isHidden
                        ? 'border-destructive/50 bg-destructive/10 text-destructive'
                        : 'border-border bg-background text-muted-foreground hover:border-accent hover:text-foreground'
                    }`}
                  >
                    {isHidden ? <EyeSlash className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={disabled || isInventoryControlled}
                  title={controlledHint}
                  aria-pressed={!activeId}
                  data-piece-id="none"
                  onClick={() => setSlot(slot, null)}
                  className={`min-h-[44px] min-w-[44px] rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                    !activeId
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-foreground hover:border-accent'
                  }`}
                >
                  {t('editors.character.avatar.none')}
                </button>
                {pieces.map((piece) => {
                  const selected = activeId === piece.id;
                  return (
                    <button
                      key={piece.id}
                      type="button"
                      disabled={disabled || isInventoryControlled}
                      title={controlledHint}
                      aria-pressed={selected}
                      data-piece-id={piece.id}
                      onClick={() => setSlot(slot, piece.id)}
                      className={`min-h-[44px] min-w-[44px] rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:border-accent'
                      }`}
                    >
                      {t(piece.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
