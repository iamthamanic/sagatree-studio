/**
 * NpcCreatureLibraryFilters — primary kind + secondary multi-select filters (#197).
 * Location: src/app/library/npc-creatures/NpcCreatureLibraryFilters.tsx
 */
import type { ReactNode } from 'react';
import {
  X
} from '@phosphor-icons/react';
import {
  LIBRARY_NPC_CREATURE_SOURCES,
  NPC_CREATURE_CATEGORIES,
  NPC_CREATURE_SHEET_MODES,
  type LibraryNpcCreatureSource,
  type NpcCreatureCategory,
  type NpcCreatureLibraryFilters as NpcCreatureLibraryFiltersState,
  type NpcCreatureLibraryKindFilter,
  type NpcCreatureSheetMode,
} from '../../../domains/npc-creature';
import type {
  SagaTreeCombatRole,
  SagaTreeMachtgrad,
} from '../../../domains/rules/sagatree/npc-creature-power';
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

const KIND_OPTIONS: readonly NpcCreatureLibraryKindFilter[] = ['all', 'npc', 'creature'];

const COMBAT_ROLES: readonly SagaTreeCombatRole[] = ['standard', 'elite', 'boss'];
const MACHTGRADE: readonly SagaTreeMachtgrad[] = [
  'gering',
  'mittel',
  'hoch',
  'extrem',
  'legendaer',
];

export interface NpcCreatureLibraryFiltersProps {
  filters: NpcCreatureLibraryFiltersState;
  onChange: (next: NpcCreatureLibraryFiltersState) => void;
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

export function NpcCreatureLibraryFiltersBar({
  filters,
  onChange,
  onReset,
  showReset,
}: NpcCreatureLibraryFiltersProps) {
  const { t } = useLocale();
  const categoryLabel = t('libraryItems.npcs.filters.category');
  const machtgradLabel = t('libraryItems.npcs.filters.machtgrad');
  const roleLabel = t('libraryItems.npcs.filters.combatRole');
  const sheetLabel = t('libraryItems.npcs.filters.sheetMode');
  const sourceLabel = t('libraryItems.npcs.filters.source');

  const chips: { key: string; label: string; remove: () => void }[] = [
    ...filters.categories.map((category) => ({
      key: `category:${category}`,
      label: `${categoryLabel}: ${t(`libraryItems.npcs.category.${category}`)}`,
      remove: () =>
        onChange({
          ...filters,
          categories: filters.categories.filter((entry) => entry !== category),
        }),
    })),
    ...filters.machtgrade.map((machtgrad) => ({
      key: `machtgrad:${machtgrad}`,
      label: `${machtgradLabel}: ${t(`libraryItems.npcs.machtgrad.${machtgrad}`)}`,
      remove: () =>
        onChange({
          ...filters,
          machtgrade: filters.machtgrade.filter((entry) => entry !== machtgrad),
        }),
    })),
    ...filters.combatRoles.map((role) => ({
      key: `role:${role}`,
      label: `${roleLabel}: ${t(`libraryItems.npcs.combatRole.${role}`)}`,
      remove: () =>
        onChange({
          ...filters,
          combatRoles: filters.combatRoles.filter((entry) => entry !== role),
        }),
    })),
    ...filters.sheetModes.map((mode) => ({
      key: `sheet:${mode}`,
      label: `${sheetLabel}: ${t(`libraryItems.npcs.sheetMode.${mode}`)}`,
      remove: () =>
        onChange({
          ...filters,
          sheetModes: filters.sheetModes.filter((entry) => entry !== mode),
        }),
    })),
    ...filters.sources.map((source) => ({
      key: `source:${source}`,
      label: `${sourceLabel}: ${t(`libraryItems.npcs.source.${source}`)}`,
      remove: () =>
        onChange({
          ...filters,
          sources: filters.sources.filter((entry) => entry !== source),
        }),
    })),
  ];

  return (
    <div className="space-y-3" data-npc-library-filters>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={t('libraryItems.npcs.filters.primaryKindAria')}
      >
        {KIND_OPTIONS.map((kindValue) => {
          const selected = filters.kind === kindValue;
          return (
            <Button
              key={kindValue}
              type="button"
              variant={selected ? 'default' : 'outline'}
              size="sm"
              className={cn('h-11 min-h-11 min-w-11 px-4', selected && 'shadow-sm')}
              aria-pressed={selected}
              onClick={() => onChange({ ...filters, kind: kindValue })}
              data-npc-kind-filter={kindValue}
            >
              {t(`libraryItems.npcs.filters.kindOption.${kindValue}`)}
            </Button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2 md:gap-3">
        <FilterSelect
          id="npc-library-filter-category"
          label={categoryLabel}
          placeholder={t('libraryItems.npcs.filters.categoryPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: categoryLabel })}
          selectKey={`category:${filters.categories.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              categories: toggleValue(
                filters.categories,
                value as NpcCreatureCategory,
              ),
            })
          }
        >
          {NPC_CREATURE_CATEGORIES.map((category) => (
            <SelectItem key={category} value={category}>
              {t(`libraryItems.npcs.category.${category}`)}
              {filters.categories.includes(category) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="npc-library-filter-machtgrad"
          label={machtgradLabel}
          placeholder={t('libraryItems.npcs.filters.machtgradPlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: machtgradLabel })}
          selectKey={`machtgrad:${filters.machtgrade.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              machtgrade: toggleValue(
                filters.machtgrade,
                value as SagaTreeMachtgrad,
              ),
            })
          }
        >
          {MACHTGRADE.map((machtgrad) => (
            <SelectItem key={machtgrad} value={machtgrad}>
              {t(`libraryItems.npcs.machtgrad.${machtgrad}`)}
              {filters.machtgrade.includes(machtgrad) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="npc-library-filter-role"
          label={roleLabel}
          placeholder={t('libraryItems.npcs.filters.combatRolePlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: roleLabel })}
          selectKey={`role:${filters.combatRoles.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              combatRoles: toggleValue(
                filters.combatRoles,
                value as SagaTreeCombatRole,
              ),
            })
          }
        >
          {COMBAT_ROLES.map((role) => (
            <SelectItem key={role} value={role}>
              {t(`libraryItems.npcs.combatRole.${role}`)}
              {filters.combatRoles.includes(role) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="npc-library-filter-sheet"
          label={sheetLabel}
          placeholder={t('libraryItems.npcs.filters.sheetModePlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: sheetLabel })}
          selectKey={`sheet:${filters.sheetModes.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              sheetModes: toggleValue(
                filters.sheetModes,
                value as NpcCreatureSheetMode,
              ),
            })
          }
        >
          {NPC_CREATURE_SHEET_MODES.map((mode) => (
            <SelectItem key={mode} value={mode}>
              {t(`libraryItems.npcs.sheetMode.${mode}`)}
              {filters.sheetModes.includes(mode) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>

        <FilterSelect
          id="npc-library-filter-source"
          label={sourceLabel}
          placeholder={t('libraryItems.npcs.filters.sourcePlaceholder')}
          addAriaLabel={t('libraryItems.common.addFilterAria', { label: sourceLabel })}
          selectKey={`source:${filters.sources.join(',')}`}
          onPick={(value) =>
            onChange({
              ...filters,
              sources: toggleValue(
                filters.sources,
                value as LibraryNpcCreatureSource,
              ),
            })
          }
        >
          {LIBRARY_NPC_CREATURE_SOURCES.map((source) => (
            <SelectItem key={source} value={source}>
              {t(`libraryItems.npcs.source.${source}`)}
              {filters.sources.includes(source) ? ' ✓' : ''}
            </SelectItem>
          ))}
        </FilterSelect>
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
