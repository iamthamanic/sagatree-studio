/**
 * ItemLibraryFilters — Typ/Setting/Kontext/Quelle/Pack multi-select controls (#138).
 * Active selections are also shown as removable chips (not color-only).
 * Location: src/app/library/items/ItemLibraryFilters.tsx
 */
import type { ReactNode } from 'react';
import {
  SlidersHorizontal,
  X,
} from '@phosphor-icons/react';
import {
  ITEM_CONTEXTS,
  ITEM_INTERACTION_KINDS,
  ITEM_KIND_KEYS,
  ITEM_SETTING_TAGS,
  ITEM_WEARABLE_SLOTS,
  listItemPacks,
  type ItemContext,
  type ItemInteractionKind,
  type ItemKindKey,
  type ItemLibraryFilters as ItemLibraryFiltersState,
  type ItemSettingTag,
  type ItemWearableSlot,
  type LibraryItemSource,
} from '../../../domains/items';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { cn } from '../../../shared/ui/utils';
import { useLocale } from '../../../lib/i18n';

const SOURCE_OPTIONS: readonly LibraryItemSource[] = [
  'standard',
  'personal',
  'world',
  'core',
];

export interface ItemLibraryFiltersProps {
  filters: ItemLibraryFiltersState;
  onChange: (next: ItemLibraryFiltersState) => void;
  onReset: () => void;
  showReset: boolean;
}

function toggleValue<T extends string>(
  values: readonly T[],
  value: T,
): readonly T[] {
  return values.includes(value)
    ? values.filter((entry) => entry !== value)
    : [...values, value];
}

function FilterSelect({
  id,
  label,
  placeholder,
  selectKey,
  addAriaLabel,
  onPick,
  children,
}: {
  id: string;
  label: string;
  placeholder: string;
  selectKey: string;
  addAriaLabel: string;
  onPick: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="min-w-[9.5rem] flex-1 space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Select
        key={selectKey}
        onValueChange={(value) => {
          if (value) onPick(value);
        }}
      >
        <SelectTrigger
          id={id}
          className="h-11 min-h-11"
          aria-label={addAriaLabel}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  );
}

export function ItemLibraryFiltersBar({
  filters,
  onChange,
  onReset,
  showReset,
}: ItemLibraryFiltersProps) {
  const { t } = useLocale();
  const packs = listItemPacks();

  const kindLabel = t('libraryItems.items.filters.kind');
  const slotLabel = t('libraryItems.items.filters.slot');
  const settingLabel = t('libraryItems.items.filters.setting');
  const contextLabel = t('libraryItems.items.filters.context');
  const interactionLabel = t('libraryItems.items.filters.interaction');
  const sourceLabel = t('libraryItems.items.filters.source');
  const packLabel = t('libraryItems.items.filters.pack');

  const chips: { key: string; label: string; remove: () => void }[] = [
    ...filters.kinds.map((kind) => ({
      key: `kind:${kind}`,
      label: `${kindLabel}: ${t(`libraryItems.items.kind.${kind}`)}`,
      remove: () =>
        onChange({ ...filters, kinds: filters.kinds.filter((k) => k !== kind) }),
    })),
    ...filters.wearableSlots.map((slot) => ({
      key: `slot:${slot}`,
      label: `${slotLabel}: ${t(`libraryItems.items.slot.${slot}`)}`,
      remove: () =>
        onChange({
          ...filters,
          wearableSlots: filters.wearableSlots.filter((s) => s !== slot),
        }),
    })),
    ...filters.settings.map((setting) => ({
      key: `setting:${setting}`,
      label: `${settingLabel}: ${t(`libraryItems.items.setting.${setting}`)}`,
      remove: () =>
        onChange({
          ...filters,
          settings: filters.settings.filter((s) => s !== setting),
        }),
    })),
    ...filters.contexts.map((context) => ({
      key: `context:${context}`,
      label: `${contextLabel}: ${t(`libraryItems.items.context.${context}`)}`,
      remove: () =>
        onChange({
          ...filters,
          contexts: filters.contexts.filter((c) => c !== context),
        }),
    })),
    ...filters.interactions.map((interaction) => ({
      key: `interaction:${interaction}`,
      label: `${interactionLabel}: ${t(`libraryItems.items.interaction.${interaction}`)}`,
      remove: () =>
        onChange({
          ...filters,
          interactions: filters.interactions.filter((entry) => entry !== interaction),
        }),
    })),
    ...filters.sources.map((source) => ({
      key: `source:${source}`,
      label: `${sourceLabel}: ${t(`libraryItems.items.source.${source}`)}`,
      remove: () =>
        onChange({
          ...filters,
          sources: filters.sources.filter((s) => s !== source),
        }),
    })),
    ...filters.packIds.map((packId) => {
      const pack = packs.find((entry) => entry.id === packId);
      return {
        key: `pack:${packId}`,
        label: `${packLabel}: ${pack?.name ?? packId}`,
        remove: () =>
          onChange({
            ...filters,
            packIds: filters.packIds.filter((id) => id !== packId),
          }),
      };
    }),
    ...(filters.includeRuleTemplates
      ? [
          {
            key: 'templates:on',
            label: t('libraryItems.items.filters.ruleTemplatesChip'),
            remove: () => onChange({ ...filters, includeRuleTemplates: false }),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-3" data-item-library-filters>
      <div className="flex flex-wrap gap-2 md:gap-3">
        <FilterSelect
          id="item-library-filter-kind"
          label={kindLabel}
          placeholder={t('libraryItems.items.filters.kindPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: kindLabel })}
          selectKey={`kind:${filters.kinds.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              kinds: toggleValue(filters.kinds, value as ItemKindKey),
            })
          }
        >
          {ITEM_KIND_KEYS.map((kind) => (
            <SelectItem key={kind} value={kind}>
              {t(`libraryItems.items.kind.${kind}`)}
              {filters.kinds.includes(kind) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="item-library-filter-slot"
          label={slotLabel}
          placeholder={t('libraryItems.items.filters.slotPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: slotLabel })}
          selectKey={`slot:${filters.wearableSlots.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              wearableSlots: toggleValue(filters.wearableSlots, value as ItemWearableSlot),
            })
          }
        >
          {ITEM_WEARABLE_SLOTS.map((slot) => (
            <SelectItem key={slot} value={slot}>
              {t(`libraryItems.items.slot.${slot}`)}
              {filters.wearableSlots.includes(slot) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="item-library-filter-setting"
          label={settingLabel}
          placeholder={t('libraryItems.items.filters.settingPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: settingLabel })}
          selectKey={`setting:${filters.settings.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              settings: toggleValue(filters.settings, value as ItemSettingTag),
            })
          }
        >
          {ITEM_SETTING_TAGS.map((setting) => (
            <SelectItem key={setting} value={setting}>
              {t(`libraryItems.items.setting.${setting}`)}
              {filters.settings.includes(setting) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="item-library-filter-context"
          label={contextLabel}
          placeholder={t('libraryItems.items.filters.contextPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: contextLabel })}
          selectKey={`context:${filters.contexts.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              contexts: toggleValue(filters.contexts, value as ItemContext),
            })
          }
        >
          {ITEM_CONTEXTS.map((context) => (
            <SelectItem key={context} value={context}>
              {t(`libraryItems.items.context.${context}`)}
              {filters.contexts.includes(context) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="item-library-filter-interaction"
          label={interactionLabel}
          placeholder={t('libraryItems.items.filters.interactionPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: interactionLabel })}
          selectKey={`interaction:${filters.interactions.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              interactions: toggleValue(filters.interactions, value as ItemInteractionKind),
            })
          }
        >
          {ITEM_INTERACTION_KINDS.map((interaction) => (
            <SelectItem key={interaction} value={interaction}>
              {t(`libraryItems.items.interaction.${interaction}`)}
              {filters.interactions.includes(interaction) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="item-library-filter-source"
          label={sourceLabel}
          placeholder={t('libraryItems.items.filters.sourcePlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: sourceLabel })}
          selectKey={`source:${filters.sources.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              sources: toggleValue(filters.sources, value as LibraryItemSource),
            })
          }
        >
          {SOURCE_OPTIONS.map((source) => (
            <SelectItem key={source} value={source}>
              {t(`libraryItems.items.source.${source}`)}
              {filters.sources.includes(source) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="item-library-filter-pack"
          label={packLabel}
          placeholder={t('libraryItems.items.filters.packPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: packLabel })}
          selectKey={`pack:${filters.packIds.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              packIds: toggleValue(filters.packIds, value),
            })
          }
        >
          {packs.map((pack) => (
            <SelectItem key={pack.id} value={pack.id}>
              {pack.name}
              {filters.packIds.includes(pack.id) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <div className="flex items-end">
          <Button
            type="button"
            variant={filters.includeRuleTemplates ? 'default' : 'outline'}
            className={cn(
              'h-11 min-h-11 gap-2 whitespace-nowrap shadow-none',
              filters.includeRuleTemplates
                ? 'border border-primary bg-primary text-primary-foreground hover:border-primary hover:bg-primary/90 hover:text-primary-foreground'
                : 'border-border hover:border-accent hover:text-accent',
            )}
            aria-pressed={filters.includeRuleTemplates}
            data-item-library-toggle-templates
            onClick={() =>
              onChange({
                ...filters,
                includeRuleTemplates: !filters.includeRuleTemplates,
              })
            }
          >
            <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
            <span>{t('libraryItems.items.filters.toggleRuleTemplates')}</span>
          </Button>
        </div>
      </div>

      {chips.length > 0 || showReset ? (
        <div className="flex flex-wrap items-center gap-2" aria-label={t('libraryItems.common.activeFilters')}>
          {chips.map((chip) => (
            <Badge key={chip.key} variant="secondary" className="gap-1 pr-1 text-xs">
              <span>{chip.label}</span>
              <button
                type="button"
                className="inline-flex size-11 min-h-11 min-w-11 items-center justify-center rounded-sm hover:bg-muted"
                aria-label={t('libraryItems.common.removeChipAria', { label: chip.label })}
                onClick={chip.remove}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </Badge>
          ))}
          {showReset ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 min-h-11 px-3"
              onClick={onReset}
            >
              {t('libraryItems.common.resetFilters')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
