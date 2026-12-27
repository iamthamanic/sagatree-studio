/**
 * GenderReadingSelect — Dropdown for männlich/weiblich/divers gelesen with icons.
 * Location: src/app/character/creation/GenderReadingSelect.tsx
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select';
import { useLocale } from '../../../lib/i18n';
import type { CharacterGenderReading } from '../../../domains/character';
import { GENDER_READING_OPTIONS, isCharacterGenderReading } from '../../../domains/character/use-cases/genderReading';
import { GenderReadingIcon } from './GenderReadingIcon';

type GenderReadingSelectProps = {
  value?: CharacterGenderReading;
  onValueChange: (value: CharacterGenderReading) => void;
  id?: string;
  className?: string;
  invalid?: boolean;
};

export function GenderReadingSelect({
  value,
  onValueChange,
  id = 'gender-reading',
  className,
  invalid = false,
}: GenderReadingSelectProps) {
  const { t } = useLocale();
  const labelFor = (val: CharacterGenderReading, short = false) => {
    if (val === 'masculine-read') return t(short ? 'editors.character.genderReading.masculineShort' : 'editors.character.genderReading.masculine');
    if (val === 'feminine-read') return t(short ? 'editors.character.genderReading.feminineShort' : 'editors.character.genderReading.feminine');
    return t(short ? 'editors.character.genderReading.diverseShort' : 'editors.character.genderReading.diverse');
  };
  const selected = value ? GENDER_READING_OPTIONS.find((option) => option.value === value) : undefined;

  return (
    <Select
      value={value}
      onValueChange={(nextValue) => {
        if (isCharacterGenderReading(nextValue)) onValueChange(nextValue);
      }}
    >
      <SelectTrigger id={id} className={className} aria-label={t('editors.character.genderReading.aria')} aria-invalid={invalid}>
        {selected ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <GenderReadingIcon value={selected.value} className="h-4 w-4 shrink-0" />
            <span className="truncate text-xs sm:text-sm">{labelFor(selected.value, true)}</span>
          </span>
        ) : (
          <SelectValue placeholder={t('editors.character.genderReading.choose')} />
        )}
      </SelectTrigger>
      <SelectContent>
        {GENDER_READING_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span className="flex items-center gap-2">
              <GenderReadingIcon value={option.value} className="h-4 w-4 shrink-0" />
              <span>{labelFor(option.value)}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
