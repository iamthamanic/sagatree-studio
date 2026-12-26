/**
 * ItemTaxonomySection — setting+tech → context/capability/role (#139).
 * Item-Art + Name/Beschreibung sitzen unter Visuals (linke Spalte).
 * Location: src/app/items/workbench/ItemTaxonomySection.tsx
 */
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import {
  ITEM_CAPABILITIES,
  ITEM_CONTEXTS,
  ITEM_ROLES,
  ITEM_SETTING_TAGS,
  ITEM_TECH_LEVELS,
  type ItemCapability,
  type ItemContext,
  type ItemRole,
  type ItemSettingTag,
  type ItemTechLevel,
} from '../../../domains/items';
import { useLocale } from '../../../lib/i18n';
import type { WorkbenchFormState } from './workbenchForm';

export interface ItemTaxonomySectionProps {
  form: WorkbenchFormState;
  readOnly: boolean;
  onChange: (next: WorkbenchFormState) => void;
}

function toggleValue<T extends string>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

export function ItemTaxonomySection({ form, readOnly, onChange }: ItemTaxonomySectionProps) {
  const { t } = useLocale();
  return (
    <section className="space-y-4" data-item-workbench-taxonomy aria-labelledby="wb-taxonomy">
      <h2 id="wb-taxonomy" className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {t('libraryItems.itemWorkbench.taxonomy.heading')}
      </h2>

      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)] sm:items-start"
        data-item-workbench-setting-tech
      >
        <TagGroup
          label={t('libraryItems.items.filters.setting')}
          options={ITEM_SETTING_TAGS}
          getLabel={(setting) => t(`libraryItems.items.setting.${setting}`)}
          selected={form.settingTags}
          readOnly={readOnly}
          onToggle={(value) =>
            onChange({
              ...form,
              settingTags: toggleValue(form.settingTags, value as ItemSettingTag),
            })
          }
        />

        <div className="space-y-2">
          <Label htmlFor="wb-tech">{t('libraryItems.itemWorkbench.taxonomy.techLevelLabel')}</Label>
          <Select
            value={form.techLevel || '__none__'}
            disabled={readOnly}
            onValueChange={(value) =>
              onChange({
                ...form,
                techLevel: value === '__none__' ? '' : (value as ItemTechLevel),
              })
            }
          >
            <SelectTrigger id="wb-tech" className="h-11 min-h-11 w-full">
              <SelectValue placeholder={t('libraryItems.itemWorkbench.taxonomy.optionalPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t('libraryItems.itemWorkbench.taxonomy.noTechLevel')}</SelectItem>
              {ITEM_TECH_LEVELS.map((level) => (
                <SelectItem key={level} value={level}>
                  {t(`libraryItems.itemWorkbench.techLevel.${level}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <TagGroup
        label={t('libraryItems.itemWorkbench.taxonomy.contextsLabel')}
        options={ITEM_CONTEXTS}
        getLabel={(context) => t(`libraryItems.items.context.${context}`)}
        selected={form.contexts}
        readOnly={readOnly}
        onToggle={(value) =>
          onChange({ ...form, contexts: toggleValue(form.contexts, value as ItemContext) })
        }
      />

      <TagGroup
        label={t('libraryItems.itemWorkbench.taxonomy.capabilitiesLabel')}
        options={ITEM_CAPABILITIES}
        getLabel={(capability) => t(`libraryItems.itemWorkbench.capability.${capability}`)}
        selected={form.capabilities}
        readOnly={readOnly}
        onToggle={(value) =>
          onChange({
            ...form,
            capabilities: toggleValue(form.capabilities, value as ItemCapability),
          })
        }
      />

      <TagGroup
        label={t('libraryItems.itemWorkbench.taxonomy.rolesLabel')}
        options={ITEM_ROLES}
        getLabel={(role) => t(`libraryItems.itemWorkbench.role.${role}`)}
        selected={form.roles}
        readOnly={readOnly}
        onToggle={(value) =>
          onChange({ ...form, roles: toggleValue(form.roles, value as ItemRole) })
        }
      />
    </section>
  );
}

function TagGroup<T extends string>({
  label,
  options,
  getLabel,
  selected,
  readOnly,
  onToggle,
}: {
  label: string;
  options: readonly T[];
  getLabel: (value: T) => string;
  selected: readonly T[];
  readOnly: boolean;
  onToggle: (value: T) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = selected.includes(option);
          return (
            <Button
              key={option}
              type="button"
              variant={active ? 'default' : 'outline'}
              size="sm"
              className="h-11 min-h-11"
              disabled={readOnly}
              aria-pressed={active}
              onClick={() => onToggle(option)}
            >
              {getLabel(option)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
