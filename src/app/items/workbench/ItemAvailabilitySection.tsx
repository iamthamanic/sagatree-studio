/**
 * ItemAvailabilitySection — Personal vs World scope picker (#139).
 * World id is chosen from editable profiles only (never free-text).
 * Location: src/app/items/workbench/ItemAvailabilitySection.tsx
 */
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import type { WorldProfileVm } from '../../../domains/world/contracts/world.types';
import { useLocale } from '../../../lib/i18n';
import type { WorkbenchFormState } from './workbenchForm';

export interface ItemAvailabilitySectionProps {
  form: WorkbenchFormState;
  readOnly: boolean;
  /** Scope locked after create (identity immutable). */
  scopeLocked: boolean;
  worlds: WorldProfileVm[];
  worldsLoading: boolean;
  onChange: (next: WorkbenchFormState) => void;
}

export function ItemAvailabilitySection({
  form,
  readOnly,
  scopeLocked,
  worlds,
  worldsLoading,
  onChange,
}: ItemAvailabilitySectionProps) {
  const { t } = useLocale();
  const disabled = readOnly || scopeLocked;

  return (
    <section
      className="space-y-4"
      data-item-workbench-availability
      aria-labelledby="wb-availability"
    >
      <h2
        id="wb-availability"
        className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {t('libraryItems.itemWorkbench.availability.heading')}
      </h2>

      <div className="space-y-2">
        <Label>{t('libraryItems.itemWorkbench.availability.ownershipLabel')}</Label>
        <Select
          value={form.availability}
          disabled={disabled}
          onValueChange={(value) =>
            onChange({
              ...form,
              availability: value === 'world' ? 'world' : 'personal',
              worldProfileId: value === 'world' ? form.worldProfileId : '',
            })
          }
        >
          <SelectTrigger className="h-11 min-h-11" data-item-workbench-availability-scope>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="personal">{t('libraryItems.itemWorkbench.scope.personal')}</SelectItem>
            <SelectItem value="world">{t('libraryItems.itemWorkbench.scope.world')}</SelectItem>
          </SelectContent>
        </Select>
        {scopeLocked && (
          <p className="text-xs text-muted-foreground">
            {t('libraryItems.itemWorkbench.availability.scopeLockedHint')}
          </p>
        )}
      </div>

      {form.availability === 'world' && (
        <div className="space-y-2">
          <Label>{t('libraryItems.itemWorkbench.availability.worldRequired')}</Label>
          <Select
            value={form.worldProfileId || undefined}
            disabled={disabled || worldsLoading}
            onValueChange={(value) => onChange({ ...form, worldProfileId: value })}
          >
            <SelectTrigger className="h-11 min-h-11" data-item-workbench-world>
              <SelectValue
                placeholder={
                  worldsLoading
                    ? t('libraryItems.itemWorkbench.availability.worldsLoading')
                    : t('libraryItems.itemWorkbench.availability.worldPlaceholder')
                }
              />
            </SelectTrigger>
            <SelectContent>
              {worlds.map((world) => (
                <SelectItem key={world.id} value={world.id}>
                  {world.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!worldsLoading && worlds.length === 0 && (
            <p className="text-sm text-destructive" role="alert">
              {t('libraryItems.itemWorkbench.availability.noWorldsError')}
            </p>
          )}
          {!scopeLocked && !form.worldProfileId.trim() && (
            <p
              className="text-xs text-muted-foreground"
              data-item-workbench-world-draft-hint
              role="status"
            >
              {t('libraryItems.itemWorkbench.availability.worldDraftHint')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
