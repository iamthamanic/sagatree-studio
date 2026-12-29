/**
 * catalog — Prototype-safe typed loader & lookup helpers for SagaTree Ability Catalog v0.1.
 * Location: src/domains/rules/sagatree/abilities/catalog.ts
 *
 * Zero placeholders or omissions: backed directly by catalog-v01.data.json imported from
 * iamthamanic/SagaTree-Core- docs/abilities/v0.1/SagaTree-Faehigkeitskatalog-v0.1.md.
 */
import rawCatalog from './catalog-v01.data.json';
import type {
  SagaTreeArchetypeKey,
  SagaTreeEssenceKey,
} from '../character-creation';
import {
  SAGATREE_ABILITY_CATALOG_VERSION,
  SAGATREE_ABILITY_PROGRESSION_LEVELS,
  SAGATREE_ABILITY_SETTINGS,
  type SagaTreeAbilityCatalogRules,
  type SagaTreeAbilityRomanRank,
  type SagaTreeAbilityRank,
  type SagaTreeAbilitySettingKey,
  type SagaTreeAbilitySourceKey,
  type SagaTreeAbilityVariant,
  type SagaTreeDevelopmentPath,
  type SagaTreeFixedCoreAbility,
  type SagaTreeSelectableAbility,
} from './types';

export {
  SAGATREE_ABILITY_CATALOG_VERSION,
  SAGATREE_ABILITY_PROGRESSION_LEVELS,
  SAGATREE_ABILITY_SETTINGS,
};

export const SAGATREE_ABILITY_SOURCE_META = {
  repo: rawCatalog.sourceRepo,
  path: rawCatalog.sourcePath,
  sha: rawCatalog.sourceSha,
} as const;

export const SAGATREE_ABILITY_CATALOG_RULES: SagaTreeAbilityCatalogRules =
  rawCatalog.catalogRules as SagaTreeAbilityCatalogRules;

export const SAGATREE_FIXED_CORE_ABILITIES: readonly SagaTreeFixedCoreAbility[] =
  rawCatalog.fixedCoreAbilities as readonly SagaTreeFixedCoreAbility[];

export const SAGATREE_SELECTABLE_ABILITIES: readonly SagaTreeSelectableAbility[] =
  rawCatalog.abilities as readonly SagaTreeSelectableAbility[];

export const SAGATREE_DEVELOPMENT_PATHS: readonly SagaTreeDevelopmentPath[] =
  rawCatalog.developmentPaths as readonly SagaTreeDevelopmentPath[];

const coreByIdMap = new Map<string, SagaTreeFixedCoreAbility>();
const coreByArchetypeMap = new Map<SagaTreeArchetypeKey, SagaTreeFixedCoreAbility>();
for (const entry of SAGATREE_FIXED_CORE_ABILITIES) {
  coreByIdMap.set(entry.id, entry);
  coreByArchetypeMap.set(entry.source, entry);
}

const abilityByIdMap = new Map<string, SagaTreeSelectableAbility>();
for (const entry of SAGATREE_SELECTABLE_ABILITIES) {
  abilityByIdMap.set(entry.id, entry);
}

const pathByComboMap = new Map<string, SagaTreeDevelopmentPath>();
for (const entry of SAGATREE_DEVELOPMENT_PATHS) {
  pathByComboMap.set(`${entry.archetype}:${entry.essence}:${entry.setting}`, entry);
}

export function isAbilitySettingKey(value: unknown): value is SagaTreeAbilitySettingKey {
  return value === 'fantasy' || value === 'modern' || value === 'scifi';
}

export function normalizeAbilitySetting(value: unknown): SagaTreeAbilitySettingKey {
  if (value === 'real' || value === 'gegenwart' || value === 'modern') return 'modern';
  if (value === 'scifi') return 'scifi';
  return 'fantasy';
}

export function toRomanAbilityRank(rank: SagaTreeAbilityRank): SagaTreeAbilityRomanRank {
  switch (rank) {
    case 1:
      return 'I';
    case 2:
      return 'II';
    case 3:
      return 'III';
    case 4:
      return 'IV';
    case 5:
      return 'V';
  }
}

export function getCoreAbilityById(id: string | undefined | null): SagaTreeFixedCoreAbility | undefined {
  if (typeof id !== 'string') return undefined;
  return coreByIdMap.get(id);
}

export function getCoreAbilityByArchetype(
  archetype: SagaTreeArchetypeKey | undefined | null,
): SagaTreeFixedCoreAbility | undefined {
  if (typeof archetype !== 'string') return undefined;
  return coreByArchetypeMap.get(archetype);
}

export function getSelectableAbilityById(
  id: string | undefined | null,
): SagaTreeSelectableAbility | undefined {
  if (typeof id !== 'string') return undefined;
  return abilityByIdMap.get(id);
}

export function getAbilityVariant(
  ability: SagaTreeSelectableAbility,
  setting: SagaTreeAbilitySettingKey,
): SagaTreeAbilityVariant {
  return Object.prototype.hasOwnProperty.call(ability.variants, setting)
    ? ability.variants[setting]
    : ability.variants.fantasy;
}

export function listLevel1EssenceAbilities(
  essence: SagaTreeEssenceKey | undefined | null,
): readonly SagaTreeSelectableAbility[] {
  if (!essence) return [];
  return SAGATREE_SELECTABLE_ABILITIES.filter(
    (entry) => entry.source === essence && entry.sourceType === 'essence' && entry.rank === 1,
  );
}

export function listAbilitiesBySource(
  source: SagaTreeAbilitySourceKey,
): readonly SagaTreeSelectableAbility[] {
  return SAGATREE_SELECTABLE_ABILITIES.filter((entry) => entry.source === source);
}

export function listPoolAbilitiesForBuild(
  archetype: SagaTreeArchetypeKey | undefined | null,
  essence: SagaTreeEssenceKey | undefined | null,
): readonly SagaTreeSelectableAbility[] {
  if (!archetype && !essence) return [];
  return SAGATREE_SELECTABLE_ABILITIES.filter(
    (entry) => entry.source === archetype || entry.source === essence,
  );
}

export function getDevelopmentPath(
  archetype: SagaTreeArchetypeKey | undefined | null,
  essence: SagaTreeEssenceKey | undefined | null,
  setting: SagaTreeAbilitySettingKey = 'fantasy',
): SagaTreeDevelopmentPath | undefined {
  if (!archetype || !essence) return undefined;
  return pathByComboMap.get(`${archetype}:${essence}:${normalizeAbilitySetting(setting)}`);
}

export function listDevelopmentPathsForBuild(
  archetype: SagaTreeArchetypeKey | undefined | null,
  essence: SagaTreeEssenceKey | undefined | null,
): readonly SagaTreeDevelopmentPath[] {
  if (!archetype || !essence) return [];
  return SAGATREE_DEVELOPMENT_PATHS.filter(
    (entry) => entry.archetype === archetype && entry.essence === essence,
  );
}
