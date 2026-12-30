/**
 * AvatarModularWardrobeSection — Per-slot CC-11 single-piece wardrobe selectors.
 * Location: src/app/character/avatar/AvatarModularWardrobeSection.tsx
 */
import { useLocale } from '../../../lib/i18n';
import {
  MODULAR_WARDROBE_SLOTS,
  listModularWardrobePiecesForSlot,
  type AvatarModularWardrobeV1,
  type ModularWardrobeSlot,
} from '../../../domains/character/avatar';

interface AvatarModularWardrobeSectionProps {
  wardrobe: AvatarModularWardrobeV1 | undefined;
  onChange: (next: AvatarModularWardrobeV1 | undefined) => void;
  disabled?: boolean;
}

const SLOT_LABEL_KEY = {
  top: 'editors.character.avatar.modularWardrobe.slot.top',
  outerwear: 'editors.character.avatar.modularWardrobe.slot.outerwear',
  gloves: 'editors.character.avatar.modularWardrobe.slot.gloves',
  bottom: 'editors.character.avatar.modularWardrobe.slot.bottom',
  boots: 'editors.character.avatar.modularWardrobe.slot.boots',
} as const satisfies Readonly<Record<ModularWardrobeSlot, string>>;

export function AvatarModularWardrobeSection({
  wardrobe,
  onChange,
  disabled = false,
}: AvatarModularWardrobeSectionProps) {
  const { t } = useLocale();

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
          return (
            <fieldset key={slot} className="space-y-1.5" data-testid={`modular-wardrobe-slot-${slot}`}>
              <legend className="text-xs font-medium text-muted-foreground">
                {t(SLOT_LABEL_KEY[slot])}
              </legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={disabled}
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
                      disabled={disabled}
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
            </fieldset>
          );
        })}
      </div>
    </section>
  );
}
