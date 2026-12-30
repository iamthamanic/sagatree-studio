/**
 * AlienBodyBaseSelector — Compact 3D body-base selector shown only for free Alien species builder.
 * Location: src/app/character/avatar/AlienBodyBaseSelector.tsx
 *
 * Pure UI delegating proportions to domain `applyAlienBodyFamilyOverride` (no species→family hardcode).
 */
import { useRef, type KeyboardEvent } from 'react';
import type { CanonicalBodyFamilyId } from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
import { Label } from '../../../shared/ui/label';
import { cn } from '../../../shared/ui/utils';

type BodyBaseOption = {
  family: CanonicalBodyFamilyId;
  labelKey:
    | 'editors.character.species.bodyBase.standard'
    | 'editors.character.species.bodyBase.compact'
    | 'editors.character.species.bodyBase.heavy';
  hintKey:
    | 'editors.character.species.bodyBase.standardHint'
    | 'editors.character.species.bodyBase.compactHint'
    | 'editors.character.species.bodyBase.heavyHint';
};

const BODY_BASE_OPTIONS: readonly BodyBaseOption[] = [
  {
    family: 'standard',
    labelKey: 'editors.character.species.bodyBase.standard',
    hintKey: 'editors.character.species.bodyBase.standardHint',
  },
  {
    family: 'compact',
    labelKey: 'editors.character.species.bodyBase.compact',
    hintKey: 'editors.character.species.bodyBase.compactHint',
  },
  {
    family: 'heavy',
    labelKey: 'editors.character.species.bodyBase.heavy',
    hintKey: 'editors.character.species.bodyBase.heavyHint',
  },
] as const;

export interface AlienBodyBaseSelectorProps {
  value: CanonicalBodyFamilyId;
  onChange: (family: CanonicalBodyFamilyId) => void;
  disabled?: boolean;
}

export function AlienBodyBaseSelector({
  value,
  onChange,
  disabled = false,
}: AlienBodyBaseSelectorProps) {
  const { t } = useLocale();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    BODY_BASE_OPTIONS.findIndex((option) => option.family === value),
  );

  const handleRadioKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled) return;
    let nextIndex = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % BODY_BASE_OPTIONS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + BODY_BASE_OPTIONS.length) % BODY_BASE_OPTIONS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = BODY_BASE_OPTIONS.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const target = BODY_BASE_OPTIONS[nextIndex];
    if (!target) return;
    buttonRefs.current[nextIndex]?.focus();
    onChange(target.family);
  };

  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="space-y-0.5">
        <Label id="alien-body-base-label" className="text-sm font-medium">
          {t('editors.character.species.bodyBaseLabel')}
        </Label>
        <p id="alien-body-base-hint" className="text-xs text-muted-foreground">
          {t('editors.character.species.bodyBaseHint')}
        </p>
      </div>
      <div className="@container/body-base">
        <div
          role="radiogroup"
          aria-labelledby="alien-body-base-label"
          aria-describedby="alien-body-base-hint"
          data-testid="alien-body-base-selector"
          className="grid grid-cols-1 gap-2 @[460px]/body-base:grid-cols-3"
        >
          {BODY_BASE_OPTIONS.map((option, index) => {
            const selected = value === option.family;
            return (
              <button
                key={option.family}
                ref={(el) => {
                  buttonRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={index === activeIndex ? 0 : -1}
                data-alien-body-base={option.family}
                disabled={disabled}
                onClick={() => onChange(option.family)}
                onKeyDown={(event) => handleRadioKeyDown(event, index)}
                className={cn(
                  'flex min-h-11 min-w-0 flex-col items-start justify-start rounded-md border px-3 py-2 text-left transition-colors shadow-none disabled:cursor-not-allowed disabled:opacity-50',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/40 text-foreground hover:border-accent hover:bg-accent/15',
                )}
              >
                <span className="text-sm font-medium leading-tight break-words">
                  {t(option.labelKey)}
                </span>
                <span
                  className={cn(
                    'mt-0.5 text-xs leading-snug break-words',
                    selected ? 'text-primary-foreground' : 'text-muted-foreground',
                  )}
                >
                  {t(option.hintKey)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
