/**
 * Pure types and helper functions for CharacterEditor.
 * Location: src/app/character/edit/characterEditorHelpers.ts
 */
import type {
  CharacterAttributesDto,
  SagaTreeSpeciesTraitInstanceDto,
} from '../../../domains/character';
import type { SagaTreeSpecializationRecordDto } from '../../../domains/rules/sagatree';
import { getSagaTreeSpeciesTraitOptionCatalog } from '../../../domains/rules/sagatree/species-trait-options';
import {
  getSagaTreeSpeciesTrait,
  isSagaTreeSkillKey,
  SAGA_TREE_SPECIES_TRAIT_BUDGET,
  type SagaTreeAttributeKey,
  type SagaTreeSkillKey,
} from '../../../domains/rules/sagatree/character-creation';

export type ActivityTrackingWindow = Window & { trackActivity?: (description: string) => void };
export type EditorTab = 'info' | 'values' | 'appearance' | 'inventory' | 'settings';
export type ValuesSubTab = 'attributes' | 'background' | 'details' | 'archetype' | 'essenz' | 'abilities';
export type SettingsSubTab = 'statistics' | 'preset';
export type ValidationProblem = { tab: EditorTab; message: string; valuesSubTab?: ValuesSubTab };
export type SkillSlot = SagaTreeSkillKey | '';
export type BackgroundSkillPool = [SkillSlot, SkillSlot, SkillSlot, SkillSlot];

export const INITIAL_ATTRIBUTES: CharacterAttributesDto = {
  strength: 4,
  dexterity: 3,
  endurance: 3,
  mind: 2,
  perception: 2,
  charisma: 1,
};

export const trackActivity = (description: string) => {
  if (typeof window === 'undefined') return;
  (window as ActivityTrackingWindow).trackActivity?.(description);
};

export function isEditorTab(value: string): value is EditorTab {
  return value === 'info' || value === 'values' || value === 'appearance' || value === 'inventory' || value === 'settings';
}

export function isValuesSubTab(value: string): value is ValuesSubTab {
  return value === 'attributes' || value === 'background' || value === 'details' || value === 'archetype' || value === 'essenz' || value === 'abilities';
}

export function isSettingsSubTab(value: string): value is SettingsSubTab {
  return value === 'statistics' || value === 'preset';
}

export function padBackgroundSkills(skills: readonly SagaTreeSkillKey[], size: 4): BackgroundSkillPool {
  const slots: SkillSlot[] = [...skills.slice(0, size)];
  while (slots.length < size) slots.push('');
  return slots as BackgroundSkillPool;
}

export function syncBackgroundSpecialization(
  specializations: readonly SagaTreeSpecializationRecordDto[],
  skill: SkillSlot,
  name: string,
): SagaTreeSpecializationRecordDto[] {
  const withoutBackground = specializations.filter((entry) => entry.source !== 'background');
  if (!isSagaTreeSkillKey(skill) || !name.trim()) return withoutBackground;
  return [...withoutBackground, { skill, name: name.trim(), source: 'background', acquiredAtLevel: 1 }];
}

export function parseStartAttribute(value: string): 0 | 1 | 2 | 3 | 4 {
  const parsed = Number.parseInt(value, 10);
  if (parsed <= 0) return 0;
  if (parsed >= 4) return 4;
  if (parsed === 1 || parsed === 2 || parsed === 3) return parsed;
  return 0;
}

export function uniqueSkills(values: readonly SkillSlot[]): SagaTreeSkillKey[] {
  return Array.from(new Set(values.filter(isSagaTreeSkillKey)));
}

/** Label -> data-derived-card Selector für den Bracket-Tree. */
export const DERIVED_SELECTOR_BY_LABEL: Record<string, string> = {
  Gesundheit: 'health',
  Verteidigung: 'defense',
  Initiative: 'initiative',
  Körperwiderstand: 'body-resistance',
  Reflexwiderstand: 'reflex-resistance',
  Geistwiderstand: 'mind-resistance',
  Manöverwiderstand: 'maneuver-resistance',
  Bewegung: 'movement',
  Erholung: 'recovery',
  Traglast: 'carry-capacity',
};

/**
 * Tooltip-Text für Attribut-Dropdown-Optionen, die über die Standard-Abgeleiteten hinaus
 * Manöverwiderstand an dieses Attribut hängen (max(STÄ+Athletik, GES+Akrobatik)).
 * null = keine Zusatzwirkung bei diesem Wert.
 */
export function getAttributeOptionExtraDerivedHint(
  attribute: SagaTreeAttributeKey,
  optionValue: number,
  attributes: CharacterAttributesDto,
  athleticsRank: number,
  acrobaticsRank: number,
): string | null {
  if (attribute === 'strength') {
    const wins = optionValue + athleticsRank >= attributes.dexterity + acrobaticsRank;
    return wins
      ? 'Zusätzlich Manöverwiderstand: Bei diesem Wert gewinnt STÄ+Athletik gegen GES+Akrobatik.'
      : null;
  }
  if (attribute === 'dexterity') {
    const wins = attributes.strength + athleticsRank < optionValue + acrobaticsRank;
    return wins
      ? 'Zusätzlich Manöverwiderstand: Bei diesem Wert gewinnt GES+Akrobatik gegen STÄ+Athletik.'
      : null;
  }
  return null;
}

export function areSpeciesTraitInstancesValid(
  instances: readonly SagaTreeSpeciesTraitInstanceDto[],
  allowedTraitKeys: ReadonlySet<string>,
): boolean {
  const nonRepeatableTraits = new Set<string>();
  const repeatableOptions = new Set<string>();

  for (const instance of instances) {
    const trait = getSagaTreeSpeciesTrait(instance.trait);
    if (!allowedTraitKeys.has(instance.trait) || trait.available === false) return false;

    const catalog = getSagaTreeSpeciesTraitOptionCatalog(instance.trait);
    if (!catalog) {
      if (nonRepeatableTraits.has(instance.trait)) return false;
      nonRepeatableTraits.add(instance.trait);
      continue;
    }

    if (!instance.option || !catalog.options.some((option) => option.value === instance.option)) return false;
    const optionIdentity = `${instance.trait}:${instance.option}`;
    if (repeatableOptions.has(optionIdentity)) return false;
    repeatableOptions.add(optionIdentity);
  }

  return true;
}

export function retainSpeciesTraitInstancesForRace(
  instances: readonly SagaTreeSpeciesTraitInstanceDto[],
  allowedTraitKeys: ReadonlySet<string>,
): SagaTreeSpeciesTraitInstanceDto[] {
  const retained: SagaTreeSpeciesTraitInstanceDto[] = [];
  let usedPoints = 0;

  for (const instance of instances) {
    const trait = getSagaTreeSpeciesTrait(instance.trait);
    if (!allowedTraitKeys.has(instance.trait) || trait.available === false) continue;
    if (usedPoints + trait.cost > SAGA_TREE_SPECIES_TRAIT_BUDGET) continue;
    retained.push(instance);
    usedPoints += trait.cost;
  }

  return retained;
}
