/**
 * CharacterAbilitiesPanel — SagaTree Core Ability Catalog v0.1 (`v0.1-playtest`) UI.
 * Location: src/app/character/progression/CharacterAbilitiesPanel.tsx
 *
 * Displays:
 * - Setting selector (`fantasy` | `modern` | `scifi`)
 * - Fixed Level-1 Archetype Core Ability
 * - Optional recommended development path banner ("Empfohlener Pfad übernehmen")
 * - Level-1 Essence Ability picker (3 Rank-1 options)
 * - Unlocked even-level progression slots (`2, 4, ..., level`) — all 30 candidates freely combinable
 * - Searchable & filterable browser over all 150 catalog abilities
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  GitBranch,
  MagnifyingGlass,
  ShieldCheck,
  Sparkle,
  SquaresFour,
  X,
} from '@phosphor-icons/react';
import {
  SAGATREE_CORE_CATALOG_V01,
  type HomebrewEntry,
} from '../../../domains/homebrew';
import type { SagaTreeAbilityActionType } from '../../../domains/rules/sagatree/abilities';
import { getCoreAbilityAppearance } from '../../../domains/rules/sagatree/abilities/appearance-descriptions';
import {
  AbilitySkillTree,
  HomebrewCatalogDetailDialog,
  type SkillTreeFixedCoreMeta,
  type SkillTreeNodeData,
} from '../../library';
import type {
  SagaTreeArchetypeKey,
  SagaTreeEssenceKey,
} from '../../../domains/rules/sagatree/character-creation';
import {
  SAGATREE_ABILITY_CATALOG_VERSION,
  SAGATREE_ABILITY_SETTINGS,
  SAGATREE_SELECTABLE_ABILITIES,
  evaluateAbilityCandidateEligibility,
  getAbilityVariant,
  getCoreAbilityByArchetype,
  getDevelopmentPath,
  getSelectableAbilityById,
  getUnlockedAbilityLevels,
  listLevel1EssenceAbilities,
  listPoolAbilitiesForBuild,
  toRomanAbilityRank,
  type SagaTreeAbilityChoicesByLevel,
  type SagaTreeAbilityLevelSlot,
  type SagaTreeAbilitySettingKey,
  type SagaTreeAbilitySourceKey,
} from '../../../domains/rules/sagatree/abilities';
import { useLocale } from '../../../lib/i18n';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { AbilityEmblem } from '../../../shared/ui/icons/AbilityIcon';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { ABILITY_SOURCE_LABEL_KEYS, AbilityCatalogCard } from './AbilityCatalogCard';

const SETTING_LABEL_KEYS = {
  fantasy: 'editors.character.abilities.setting.fantasy',
  modern: 'editors.character.abilities.setting.modern',
  scifi: 'editors.character.abilities.setting.scifi',
} as const satisfies Record<SagaTreeAbilitySettingKey, string>;

const ALL_SOURCES = [
  'fighter',
  'thinker',
  'healer',
  'rebel',
  'diplomat',
  'physical',
  'mental',
  'spiritual',
  'bound',
  'technological',
] as const satisfies readonly SagaTreeAbilitySourceKey[];

const PAGE_SIZE = 30;

interface CharacterAbilitiesPanelProps {
  archetype?: SagaTreeArchetypeKey;
  essence?: SagaTreeEssenceKey;
  level: number;
  setting: SagaTreeAbilitySettingKey;
  level1EssenceAbilityId?: string;
  choicesByLevel: SagaTreeAbilityChoicesByLevel;
  onSettingChange: (next: SagaTreeAbilitySettingKey) => void;
  onLevel1EssenceAbilityChange: (id: string | undefined) => void;
  onChoiceChange: (slot: SagaTreeAbilityLevelSlot, id: string | undefined) => void;
  onApplyRecommendedPath: () => void;
}

function mapActionToHomebrew(action: SagaTreeAbilityActionType): SkillTreeNodeData['actionType'] {
  switch (action) {
    case 'Passiv':
      return 'passive';
    case 'Reaktion':
      return 'reaction';
    case 'Hauptaktion':
      return 'main';
    case 'Bewegung':
      return 'move';
    case 'Erkundungsaktion':
      return 'exploration';
  }
}

export function CharacterAbilitiesPanel({
  archetype,
  essence,
  level,
  setting,
  level1EssenceAbilityId,
  choicesByLevel,
  onSettingChange,
  onLevel1EssenceAbilityChange,
  onChoiceChange,
  onApplyRecommendedPath,
}: CharacterAbilitiesPanelProps) {
  const { t, locale } = useLocale();
  const hasBuildPool = Boolean(archetype || essence);
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'pool' | 'all' | SagaTreeAbilitySourceKey>(
    hasBuildPool ? 'pool' : 'all',
  );
  const [rankFilter, setRankFilter] = useState<'all' | '1' | '2' | '3' | '4' | '5'>('all');
  const [catalogView, setCatalogView] = useState<'skilltree' | 'cards'>(
    hasBuildPool ? 'skilltree' : 'cards',
  );
  const [inspectedEntry, setInspectedEntry] = useState<HomebrewEntry | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    if (!hasBuildPool && sourceFilter === 'pool') setSourceFilter('all');
  }, [hasBuildPool, sourceFilter]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [rankFilter, searchQuery, setting, sourceFilter]);

  const coreAbility = getCoreAbilityByArchetype(archetype);
  const level1Options = useMemo(() => listLevel1EssenceAbilities(essence), [essence]);
  const unlockedLevels = useMemo(() => getUnlockedAbilityLevels(level), [level]);
  const poolAbilities = useMemo(
    () => listPoolAbilitiesForBuild(archetype, essence),
    [archetype, essence],
  );
  const recommendedPath = useMemo(
    () => getDevelopmentPath(archetype, essence, setting),
    [archetype, essence, setting],
  );

  const slotEligibilities = useMemo(() => {
    const bySlot = new Map<SagaTreeAbilityLevelSlot, Map<string, ReturnType<typeof evaluateAbilityCandidateEligibility>>>();
    for (const slot of unlockedLevels) {
      const m = new Map<string, ReturnType<typeof evaluateAbilityCandidateEligibility>>();
      for (const candidate of poolAbilities) {
        m.set(
          candidate.id,
          evaluateAbilityCandidateEligibility({
            candidate,
            archetype,
            essence,
            slotLevel: slot,
            level1EssenceAbilityId,
            abilityChoicesByLevel: choicesByLevel,
          }),
        );
      }
      bySlot.set(slot, m);
    }
    return bySlot;
  }, [archetype, choicesByLevel, essence, level1EssenceAbilityId, poolAbilities, unlockedLevels]);

  const selectedIdsSet = useMemo(() => {
    const s = new Set<string>();
    if (level1EssenceAbilityId) s.add(level1EssenceAbilityId);
    for (const slot of unlockedLevels) {
      const id = choicesByLevel[slot];
      if (id) s.add(id);
    }
    return s;
  }, [choicesByLevel, level1EssenceAbilityId, unlockedLevels]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base =
      sourceFilter === 'pool' && hasBuildPool
        ? poolAbilities
        : sourceFilter === 'all' || sourceFilter === 'pool'
          ? SAGATREE_SELECTABLE_ABILITIES
          : SAGATREE_SELECTABLE_ABILITIES.filter((a) => a.source === sourceFilter);
    return base.filter((ability) => {
      if (rankFilter !== 'all' && String(ability.rank) !== rankFilter) return false;
      if (!q) return true;
      const variant = getAbilityVariant(ability, setting);
      return (
        variant.name.toLowerCase().includes(q) ||
        ability.name.toLowerCase().includes(q) ||
        ability.effect.toLowerCase().includes(q) ||
        ability.id.toLowerCase().includes(q)
      );
    });
  }, [hasBuildPool, poolAbilities, rankFilter, searchQuery, setting, sourceFilter]);

  const remainingCount = Math.max(0, filteredCatalog.length - visibleCount);

  const homebrewCatalogById = useMemo(() => {
    const map = new Map<string, HomebrewEntry>();
    for (const entry of SAGATREE_CORE_CATALOG_V01.entries) {
      map.set(entry.id, entry);
    }
    return map;
  }, []);

  const skillTreeItems = useMemo<readonly SkillTreeNodeData[]>(() => {
    return poolAbilities
      .filter((ability) => rankFilter === 'all' || String(ability.rank) === rankFilter)
      .map((ability) => {
        const variant = getAbilityVariant(ability, setting);
        return {
          id: ability.id,
          name: ability.name,
          variantName: variant.name,
          source: ability.source,
          sourceType: ability.sourceType,
          rank: ability.rank,
          minimumLevel: ability.minimumLevel,
          minimumLowerSourceAbilities: ability.minimumLowerSourceAbilities,
          signature: ability.signature,
          actionType: mapActionToHomebrew(ability.actionType),
          limitLabel: ability.limit,
          checkShort: ability.check?.resistance ?? undefined,
          effectShort: ability.params?.damage ? String(ability.params.damage) : undefined,
          appearanceLine: getCoreAbilityAppearance(ability.id, locale) ?? ability.effect,
        };
      });
  }, [locale, poolAbilities, rankFilter, setting]);

  const skillTreeFixedCore = useMemo<Readonly<Record<string, SkillTreeFixedCoreMeta>>>(() => {
    if (!archetype || !coreAbility) return {};
    return {
      [archetype]: {
        id: coreAbility.id,
        name: coreAbility.name,
        source: coreAbility.source,
        effect: coreAbility.effect,
      },
    };
  }, [archetype, coreAbility]);

  const skillTreeLockedReasons = useMemo(() => {
    const reasons = new Map<string, string>();
    const highestSlot = unlockedLevels[unlockedLevels.length - 1];
    for (const ability of poolAbilities) {
      if (selectedIdsSet.has(ability.id)) continue;
      if (level < ability.minimumLevel) {
        reasons.set(ability.id, t('editors.character.abilities.minLevel', { level: ability.minimumLevel }));
        continue;
      }
      if (highestSlot !== undefined) {
        const elig = slotEligibilities.get(highestSlot)?.get(ability.id);
        if (elig && !elig.eligible && elig.reason === 'rank-prerequisites') {
          reasons.set(
            ability.id,
            `${elig.currentLowerCount ?? 0}/${elig.requiredLowerCount ?? ability.minimumLowerSourceAbilities}`,
          );
        }
      }
    }
    return reasons;
  }, [level, poolAbilities, selectedIdsSet, slotEligibilities, t, unlockedLevels]);

  return (
    <div className="@container/controls w-full min-w-0 space-y-6" data-testid="character-abilities-panel">
      {/* Header + Setting Switcher */}
      <div className="flex flex-col gap-3 @[560px]/controls:flex-row @[560px]/controls:items-start @[560px]/controls:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold">{t('editors.character.abilities.title')}</h3>
            <Badge variant="outline" className="font-mono text-xs">
              {SAGATREE_ABILITY_CATALOG_VERSION}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">{t('editors.character.abilities.subtitle')}</p>
        </div>

        <div
          className="inline-flex max-w-full flex-wrap rounded-md border border-border bg-background/60 p-0.5"
          role="group"
          aria-label={t('editors.character.abilities.settingGroupAria')}
        >
          {SAGATREE_ABILITY_SETTINGS.map((key) => {
            const active = setting === key;
            return (
              <button
                key={key}
                type="button"
                data-testid={`ability-setting-${key}`}
                aria-pressed={active}
                onClick={() => onSettingChange(key)}
                className={`min-h-11 rounded px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent/15 hover:text-foreground'
                }`}
              >
                {t(SETTING_LABEL_KEYS[key])}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fixed Level-1 Archetype Core Ability */}
      <section className="space-y-2" aria-labelledby="ability-core-heading">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <h4 id="ability-core-heading" className="text-sm font-bold">
            {t('editors.character.abilities.coreHeading')}
          </h4>
        </div>
        {coreAbility ? (
          <article
            data-testid="ability-core-card"
            data-ability-id={coreAbility.id}
            className="rounded-lg border border-primary/40 bg-primary/5 p-4"
          >
            <div className="flex items-start gap-3">
              <AbilityEmblem
                abilityId={coreAbility.id}
                source={coreAbility.source}
                sourceType="archetype"
                rank={coreAbility.rank}
                selected
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h5 className="text-base font-bold">{coreAbility.name}</h5>
                  <Badge variant="default" className="text-xs">
                    {t('editors.character.abilities.fixedBadge')}
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {t(ABILITY_SOURCE_LABEL_KEYS[coreAbility.source])}
                  </Badge>
                  <Badge variant="secondary" className="text-xs">
                    {t('editors.character.abilities.rankBadge', { rank: 'I' })}
                  </Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-foreground">{coreAbility.effect}</p>
              </div>
            </div>
          </article>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-4 text-sm text-muted-foreground">
            {t('editors.character.abilities.missingArchetype')}
          </p>
        )}
      </section>

      {/* Recommended Path Banner (optional, never locks picks) */}
      {recommendedPath ? (
        <section
          data-testid="ability-recommended-path-banner"
          className="flex flex-col gap-3 rounded-lg border border-accent/40 bg-accent/10 p-4 @[560px]/controls:flex-row @[560px]/controls:items-center @[560px]/controls:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Compass className="h-4 w-4 shrink-0 text-accent" aria-hidden />
              <span className="text-sm font-bold">
                {t('editors.character.abilities.pathTitle', { name: recommendedPath.name })}
              </span>
              <Badge variant="outline" className="text-xs">
                {t(SETTING_LABEL_KEYS[recommendedPath.setting])}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('editors.character.abilities.pathHint')}
            </p>
          </div>
          <Button
            type="button"
            variant="default"
            data-testid="ability-apply-recommended-path"
            className="min-h-11 shrink-0 gap-1.5 text-xs"
            onClick={onApplyRecommendedPath}
          >
            <Sparkle className="h-4 w-4 shrink-0" aria-hidden />
            {t('editors.character.abilities.applyPath')}
          </Button>
        </section>
      ) : null}

      {/* Level-1 Essence Ability Choice */}
      <section className="space-y-3" aria-labelledby="ability-essence-l1-heading">
        <h4 id="ability-essence-l1-heading" className="text-sm font-bold">
          {t('editors.character.abilities.level1EssenceHeading')}
        </h4>
        {!essence ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-4 text-sm text-muted-foreground">
            {t('editors.character.abilities.missingEssence')}
          </p>
        ) : (
          <div
            className="grid grid-cols-1 gap-3"
            role="group"
            aria-label={t('editors.character.abilities.level1EssenceHeading')}
          >
            {level1Options.map((option) => (
              <AbilityCatalogCard
                key={option.id}
                ability={option}
                setting={setting}
                compact
                testId={`ability-l1-option-${option.id}`}
                selected={level1EssenceAbilityId === option.id}
                onSelect={() =>
                  onLevel1EssenceAbilityChange(
                    level1EssenceAbilityId === option.id ? undefined : option.id,
                  )
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Even-Level Progression Picks */}
      <section className="space-y-3" aria-labelledby="ability-slots-heading">
        <h4 id="ability-slots-heading" className="text-sm font-bold">
          {t('editors.character.abilities.progressionHeading')}
        </h4>
        {unlockedLevels.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-4 text-sm text-muted-foreground">
            {t('editors.character.abilities.noUnlockedSlots')}
          </p>
        ) : (
          <div className="space-y-3">
            {unlockedLevels.map((slot) => {
              const selectedId = choicesByLevel[slot];
              const selectedAbility = getSelectableAbilityById(selectedId);
              const selectId = `ability-slot-select-${slot}`;
              const slotMap = slotEligibilities.get(slot);
              const selectedElig = selectedAbility ? slotMap?.get(selectedAbility.id) : undefined;
              return (
                <div
                  key={slot}
                  data-testid={`ability-slot-${slot}`}
                  className="space-y-2.5 rounded-lg border border-border bg-card p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={selectId} className="text-sm font-semibold">
                      {t('editors.character.abilities.slotLabel', { level: slot })}
                    </Label>
                    {selectedId ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 gap-1 text-xs"
                        aria-label={t('editors.character.abilities.clearSlotAria', { level: slot })}
                        onClick={() => onChoiceChange(slot, undefined)}
                      >
                        <X className="h-4 w-4" aria-hidden />
                        {t('editors.character.abilities.clearSlot')}
                      </Button>
                    ) : null}
                  </div>
                  <Select
                    value={selectedId ?? '__none__'}
                    onValueChange={(value) =>
                      onChoiceChange(slot, value === '__none__' ? undefined : value)
                    }
                  >
                    <SelectTrigger
                      id={selectId}
                      data-testid={`ability-slot-trigger-${slot}`}
                      className="min-h-11 w-full"
                    >
                      <SelectValue placeholder={t('editors.character.abilities.slotPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent className="max-w-[calc(100vw-2rem)]">
                      <SelectItem value="__none__">
                        {t('editors.character.abilities.slotPlaceholder')}
                      </SelectItem>
                      {poolAbilities.map((candidate) => {
                        const elig = slotMap?.get(candidate.id) ?? evaluateAbilityCandidateEligibility({
                          candidate,
                          archetype,
                          essence,
                          slotLevel: slot,
                          level1EssenceAbilityId,
                          abilityChoicesByLevel: choicesByLevel,
                        });
                        const isCurrent = candidate.id === selectedId;
                        const variant = getAbilityVariant(candidate, setting);
                        const suffix =
                          !elig.eligible && !isCurrent
                            ? elig.reason === 'rank-prerequisites'
                              ? ` (${elig.currentLowerCount ?? 0}/${elig.requiredLowerCount ?? candidate.minimumLowerSourceAbilities})`
                              : elig.reason === 'level-locked'
                                ? ` (${t('editors.character.abilities.minLevel', { level: candidate.minimumLevel })})`
                                : elig.reason === 'duplicate'
                                  ? ` (${t('editors.character.abilities.selected')})`
                                  : ''
                            : '';
                        return (
                          <SelectItem
                            key={candidate.id}
                            value={candidate.id}
                            disabled={!elig.eligible && !isCurrent}
                          >
                            {`[${toRomanAbilityRank(candidate.rank)}] ${variant.name}${suffix}`}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {selectedAbility ? (
                    <AbilityCatalogCard
                      ability={selectedAbility}
                      setting={setting}
                      compact
                      eligibility={selectedElig}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Full Searchable & Filterable Catalog Browser */}
      <section className="space-y-3 border-t border-border pt-5" aria-labelledby="ability-catalog-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id="ability-catalog-heading" className="text-sm font-bold">
            {t('editors.character.abilities.catalogHeading', {
              count: filteredCatalog.length,
              total: SAGATREE_SELECTABLE_ABILITIES.length,
            })}
          </h4>
          {hasBuildPool ? (
            <div
              role="group"
              aria-label={t('homebrew.catalog.viewSwitchAria')}
              className="inline-flex rounded-lg border border-border bg-muted p-0.5"
            >
              <button
                type="button"
                aria-pressed={catalogView === 'skilltree'}
                data-testid="ability-catalog-view-skilltree"
                onClick={() => {
                  setSourceFilter('pool');
                  setCatalogView('skilltree');
                }}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  catalogView === 'skilltree'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-transparent text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent'
                }`}
              >
                <GitBranch className="size-4" aria-hidden />
                {t('homebrew.catalog.viewSkilltree')}
              </button>
              <button
                type="button"
                aria-pressed={catalogView === 'cards'}
                data-testid="ability-catalog-view-cards"
                onClick={() => setCatalogView('cards')}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  catalogView === 'cards'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-transparent text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent'
                }`}
              >
                <SquaresFour className="size-4" aria-hidden />
                {t('homebrew.catalog.viewCards')}
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-2.5 @[680px]/controls:grid-cols-[minmax(0,1fr)_12rem_9rem]">
          <div className="relative min-w-0">
            <MagnifyingGlass
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              data-testid="ability-catalog-search"
              aria-label={t('editors.character.abilities.searchAria')}
              placeholder={t('editors.character.abilities.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 pl-9"
            />
          </div>
          <Select
            value={sourceFilter}
            onValueChange={(v) => {
              const next = v as typeof sourceFilter;
              setSourceFilter(next);
              if (next !== 'pool') setCatalogView('cards');
            }}
          >
            <SelectTrigger
              data-testid="ability-filter-source"
              aria-label={t('editors.character.abilities.filterSourceAria')}
              className="min-h-11 w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {hasBuildPool ? (
                <SelectItem value="pool">
                  {t('editors.character.abilities.filterPool', { count: poolAbilities.length })}
                </SelectItem>
              ) : null}
              <SelectItem value="all">{t('editors.character.abilities.filterAllSources')}</SelectItem>
              {ALL_SOURCES.map((src) => (
                <SelectItem key={src} value={src}>
                  {t(ABILITY_SOURCE_LABEL_KEYS[src])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={rankFilter} onValueChange={(v) => setRankFilter(v as typeof rankFilter)}>
            <SelectTrigger
              data-testid="ability-filter-rank"
              aria-label={t('editors.character.abilities.filterRankAria')}
              className="min-h-11 w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              <SelectItem value="all">{t('editors.character.abilities.filterAllRanks')}</SelectItem>
              {(['1', '2', '3', '4', '5'] as const).map((r) => (
                <SelectItem key={r} value={r}>
                  {t('editors.character.abilities.rankBadge', {
                    rank: toRomanAbilityRank(Number(r) as 1 | 2 | 3 | 4 | 5),
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {catalogView === 'skilltree' && hasBuildPool ? (
          <AbilitySkillTree
            items={skillTreeItems}
            fixedCoreByArchetype={skillTreeFixedCore}
            archetype={archetype}
            essence={essence ?? null}
            hideSourcePickers
            learnedIds={selectedIdsSet}
            characterLevel={level}
            lockedReasons={skillTreeLockedReasons}
            searchQuery={searchQuery}
            onSelectAbility={(node) => {
              const found = homebrewCatalogById.get(node.id);
              if (found) setInspectedEntry(found);
            }}
          />
        ) : (
        <div className="space-y-2.5" data-testid="ability-catalog-list">
          {filteredCatalog.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
              {t('editors.character.abilities.noResults')}
            </p>
          ) : (
            filteredCatalog.slice(0, visibleCount).map((ability) => (
              <AbilityCatalogCard
                key={ability.id}
                ability={ability}
                setting={setting}
                selected={selectedIdsSet.has(ability.id)}
              />
            ))
          )}
          {remainingCount > 0 ? (
            <div className="flex flex-col items-center gap-2 pt-1">
              <p className="text-center text-xs text-muted-foreground">
                {t('editors.character.abilities.showingSubset', {
                  shown: visibleCount,
                  total: filteredCatalog.length,
                })}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 text-xs"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                {t('editors.character.abilities.showMore', { remaining: remainingCount })}
              </Button>
            </div>
          ) : null}
        </div>
        )}
      </section>

      <HomebrewCatalogDetailDialog
        entry={inspectedEntry}
        onOpenChange={(open) => {
          if (!open) setInspectedEntry(null);
        }}
      />
    </div>
  );
}
