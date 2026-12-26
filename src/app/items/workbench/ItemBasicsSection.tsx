/**
 * ItemBasicsSection — name + description for Workbench (#139).
 * Rendered under Item-Art in Einordnung (no section heading).
 * Location: src/app/items/workbench/ItemBasicsSection.tsx
 */
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Textarea } from '../../../shared/ui/textarea';
import { useLocale } from '../../../lib/i18n';
import type { WorkbenchFormState } from './workbenchForm';

export interface ItemBasicsSectionProps {
  form: WorkbenchFormState;
  readOnly: boolean;
  onChange: (next: WorkbenchFormState) => void;
}

export function ItemBasicsSection({ form, readOnly, onChange }: ItemBasicsSectionProps) {
  const { t } = useLocale();
  return (
    <div className="space-y-4" data-item-workbench-basics>
      <div className="space-y-2">
        <Label htmlFor="wb-name">{t('libraryItems.itemWorkbench.basics.nameRequired')}</Label>
        <Input
          id="wb-name"
          className="h-11 min-h-11"
          value={form.name}
          maxLength={80}
          disabled={readOnly}
          onChange={(event) => onChange({ ...form, name: event.target.value })}
          data-item-workbench-name
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="wb-description">{t('libraryItems.itemWorkbench.basics.descriptionLabel')}</Label>
        <Textarea
          id="wb-description"
          rows={4}
          maxLength={1000}
          value={form.description}
          disabled={readOnly}
          onChange={(event) => onChange({ ...form, description: event.target.value })}
          data-item-workbench-description
        />
        <p className="text-xs text-muted-foreground">{form.description.length}/1000</p>
      </div>
    </div>
  );
}
