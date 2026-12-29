/**
 * RuneTattooPatternSelect — Compact Radix pattern picker for `rune_tattoo` layers (CC-09A).
 * Location: src/app/character/avatar/RuneTattooPatternSelect.tsx
 */
import { RUNE_TATTOO_PATTERNS } from '../../../domains/character/avatar';
import { useLocale } from '../../../lib/i18n';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';

interface RuneTattooPatternSelectProps {
  id: string;
  value?: string;
  disabled?: boolean;
  onChange: (patternId: string) => void;
}

export function RuneTattooPatternSelect({
  id,
  value,
  disabled,
  onChange,
}: RuneTattooPatternSelectProps) {
  const { t } = useLocale();
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id} className="text-xs">
        {t('editors.character.avatar.runePattern')}
      </Label>
      <Select
        value={value ?? RUNE_TATTOO_PATTERNS[0].id}
        disabled={disabled}
        onValueChange={onChange}
      >
        <SelectTrigger id={id} className="min-h-11 w-full" data-testid="rune-tattoo-pattern-select">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RUNE_TATTOO_PATTERNS.map((pat) => (
            <SelectItem key={pat.id} value={pat.id} className="min-h-11">
              {pat.id === 'dwarven-arms-neck'
                ? t('editors.character.avatar.runePatternOption.dwarven-arms-neck')
                : t('editors.character.avatar.runePatternOption.face-sigil')}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
