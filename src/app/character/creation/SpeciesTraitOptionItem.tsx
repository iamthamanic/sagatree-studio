/**
 * SpeciesTraitOptionItem — Select-Option mit Beschreibung am Eintrag.
 * Label geht in ItemText (Trigger); Beschreibung bleibt nur in der offenen Liste sichtbar.
 * Location: src/app/character/creation/SpeciesTraitOptionItem.tsx
 */
import * as SelectPrimitive from '@radix-ui/react-select@2.1.6';
import { Check } from '@phosphor-icons/react';
import { SpeciesTraitOptionEmblem } from '../../../shared/ui';
import { cn } from '../../../shared/ui/utils';
import type { SagaTreeSpeciesTraitOption } from '../../../domains/rules/sagatree/species-trait-options';

type SpeciesTraitOptionItemProps = {
  option: SagaTreeSpeciesTraitOption;
  disabled?: boolean;
};

export function SpeciesTraitOptionItem({ option, disabled = false }: SpeciesTraitOptionItemProps) {
  return (
    <SelectPrimitive.Item
      value={option.value}
      textValue={option.label}
      disabled={disabled}
      title={option.description}
      className={cn(
        'group/option focus:bg-accent/15 focus:text-foreground data-[state=checked]:bg-primary/15 data-[state=checked]:text-foreground relative flex min-h-11 w-full cursor-default items-start gap-2.5 rounded-md py-2 pr-8 pl-2.5 text-sm outline-hidden select-none shadow-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      )}
    >
      <SpeciesTraitOptionEmblem optionKey={option.value} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
        <span className="block whitespace-normal text-xs leading-snug text-muted-foreground">
          {option.description}
        </span>
      </div>
      <span className="absolute right-2 top-2.5 flex size-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="size-4" aria-hidden="true" />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  );
}
