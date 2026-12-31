/**
 * ItemTaxonomySection — setting+tech → context/capability/role (#139).
 * Item-Art + Name/Beschreibung sitzen unter Visuals (linke Spalte).
 * Location: src/app/items/workbench/ItemTaxonomySection.tsx
 */
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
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
  ITEM_DYE_ZONES,
  ITEM_INTERACTION_KINDS,
  ITEM_ROLES,
  ITEM_SETTING_TAGS,
  ITEM_TECH_LEVELS,
  ITEM_WEARABLE_SLOTS,
  type ItemCapability,
  type ItemContext,
  type ItemDyeZone,
  type ItemInteractionKind,
  type ItemRole,
  type ItemSettingTag,
  type ItemTechLevel,
  type ItemWearableSlot,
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

      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        data-item-workbench-interaction-slot
      >
        <div className="space-y-2">
          <Label htmlFor="wb-interaction">
            {t('libraryItems.itemWorkbench.taxonomy.interactionLabel')}
          </Label>
          <Select
            value={form.interactionKind || '__none__'}
            disabled={readOnly}
            onValueChange={(value) =>
              onChange({
                ...form,
                interactionKind: value === '__none__' ? '' : (value as ItemInteractionKind),
              })
            }
          >
            <SelectTrigger id="wb-interaction" className="h-11 min-h-11 w-full">
              <SelectValue placeholder={t('libraryItems.itemWorkbench.taxonomy.optionalPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                {t('libraryItems.itemWorkbench.taxonomy.noInteraction')}
              </SelectItem>
              {ITEM_INTERACTION_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(`libraryItems.items.interaction.${kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="wb-wearable-slot">
            {t('libraryItems.itemWorkbench.taxonomy.wearableSlotLabel')}
          </Label>
          <Select
            value={form.wearableSlot || '__none__'}
            disabled={readOnly}
            onValueChange={(value) =>
              onChange({
                ...form,
                wearableSlot: value === '__none__' ? '' : (value as ItemWearableSlot),
              })
            }
          >
            <SelectTrigger id="wb-wearable-slot" className="h-11 min-h-11 w-full">
              <SelectValue placeholder={t('libraryItems.itemWorkbench.taxonomy.optionalPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                {t('libraryItems.itemWorkbench.taxonomy.noSlot')}
              </SelectItem>
              {ITEM_WEARABLE_SLOTS.map((slot) => (
                <SelectItem key={slot} value={slot}>
                  {t(`libraryItems.items.slot.${slot}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-border/70 bg-muted/10 p-3" data-item-workbench-dye-profile>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>{t('libraryItems.itemWorkbench.taxonomy.dyeLabel')}</Label>
          <Button
            type="button"
            variant={form.dyeable ? 'default' : 'outline'}
            size="sm"
            className="h-11 min-h-11 shadow-none"
            disabled={readOnly}
            aria-pressed={form.dyeable}
            onClick={() => onChange({ ...form, dyeable: !form.dyeable })}
          >
            {t('libraryItems.itemWorkbench.taxonomy.dyeToggle')}
          </Button>
        </div>
        {form.dyeable ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:items-start">
            <div className="space-y-1.5">
              <Label htmlFor="wb-dye-hex" className="text-xs text-muted-foreground">
                {t('libraryItems.itemWorkbench.taxonomy.dyeColorLabel')}
              </Label>
              <Input
                id="wb-dye-hex"
                className="h-11 min-h-11 font-mono"
                maxLength={7}
                placeholder="#097D92"
                disabled={readOnly}
                value={form.dyeDefaultHex}
                onChange={(event) => onChange({ ...form, dyeDefaultHex: event.target.value })}
              />
            </div>
            <TagGroup
              label={t('libraryItems.itemWorkbench.taxonomy.dyeZonesLabel')}
              options={ITEM_DYE_ZONES}
              getLabel={(zone) => t(`libraryItems.items.dyeZone.${zone}`)}
              selected={form.dyeZones}
              readOnly={readOnly}
              onToggle={(value) =>
                onChange({
                  ...form,
                  dyeZones: toggleValue(form.dyeZones, value as ItemDyeZone),
                })
              }
            />
          </div>
        ) : null}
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
