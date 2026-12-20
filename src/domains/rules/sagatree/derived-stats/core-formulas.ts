/**
 * core-formulas — Pure numeric SagaTree derived stat formulas (Single Source of Truth).
 * Location: src/domains/rules/sagatree/derived-stats/core-formulas.ts
 *
 * Uses explicit .ts imports so both Node Host (--experimental-strip-types) and Vite
 * execute the exact same canonical formulas without duplication.
 */
import type { SagaTreeAttributeKey, SagaTreeSkillKey } from '../character-creation/index.ts';
import { carryCapacity as computeCarryCapacity } from '../items/carry-capacity.ts';

export type CanonicalAttributeNumbers = Readonly<Record<SagaTreeAttributeKey, number>>;
export type CanonicalSkillRankNumbers = Readonly<Record<SagaTreeSkillKey, number>>;

export interface SagaTreeDerivedNumbersInput {
  readonly attributes: CanonicalAttributeNumbers;
  readonly finalSkillRanks: CanonicalSkillRankNumbers;
  readonly experienceBonus: number;
  readonly level?: number;
  readonly overloaded: boolean;
}

export interface SagaTreeDerivedNumbers {
  readonly carryCapacity: number;
  readonly movement: number;
  readonly health: number;
  readonly defense: number;
  readonly defenseSkill: number;
  readonly defenseSkillKey: 'melee' | 'acrobatics';
  readonly athleticsManeuver: number;
  readonly acrobaticsManeuver: number;
  readonly maneuverUsesAthletics: boolean;
  readonly awarenessRank: number;
  readonly initiativeExperienceBonus: number;
  readonly initiativeBonus: number;
  readonly bodyResistance: number;
  readonly reflexResistance: number;
  readonly mindResistance: number;
  readonly maneuverResistance: number;
  readonly recovery: number;
}

function clampLevel(level: number): number {
  return Math.min(20, Math.max(1, Math.round(level)));
}

/** §5.3 global experience bonus by character level (canonical SagaTree progression). */
export function computeSagaTreeExperienceBonus(level: number): number {
  const normalized = clampLevel(level);
  if (normalized <= 4) return 1;
  if (normalized <= 8) return 2;
  if (normalized <= 12) return 3;
  if (normalized <= 16) return 4;
  return 5;
}

/** §5.3 skill-bound applicable EB: rank 0 → 0, else min(global EB, rank + 1). */
export function computeSagaTreeAppliedExperienceBonus(skillRank: number, level: number): number {
  const rank = Math.max(0, Math.round(skillRank));
  if (rank <= 0) return 0;
  return Math.min(computeSagaTreeExperienceBonus(level), rank + 1);
}

export function computeSagaTreeInitiativeBonus(input: {
  readonly perception: number;
  readonly awareness: number;
  readonly experienceBonus?: number;
  readonly level?: number;
}): number {
  const awarenessRank = input.awareness;
  const initiativeExperienceBonus =
    typeof input.level === 'number'
      ? computeSagaTreeAppliedExperienceBonus(awarenessRank, input.level)
      : awarenessRank > 0
        ? (input.experienceBonus ?? computeSagaTreeExperienceBonus(1))
        : 0;
  return input.perception + awarenessRank + initiativeExperienceBonus;
}

export function computeSagaTreeDerivedStatNumbers(
  input: SagaTreeDerivedNumbersInput,
): SagaTreeDerivedNumbers {
  const { attributes, finalSkillRanks, experienceBonus, level, overloaded } = input;
  const carryCapacity = computeCarryCapacity(attributes.strength);
  const movement = overloaded ? 6 : 9;

  const meleeDefense = finalSkillRanks.melee;
  const acrobaticsDefense = finalSkillRanks.acrobatics;
  const defenseSkill = Math.max(meleeDefense, acrobaticsDefense);
  const defenseSkillKey: 'melee' | 'acrobatics' =
    meleeDefense >= acrobaticsDefense ? 'melee' : 'acrobatics';

  const athleticsManeuver = attributes.strength + finalSkillRanks.athletics;
  const acrobaticsManeuver = attributes.dexterity + finalSkillRanks.acrobatics;
  const maneuverUsesAthletics = athleticsManeuver >= acrobaticsManeuver;

  const awarenessRank = finalSkillRanks.awareness;
  const initiativeExperienceBonus =
    typeof level === 'number'
      ? computeSagaTreeAppliedExperienceBonus(awarenessRank, level)
      : awarenessRank > 0
        ? experienceBonus
        : 0;
  const initiativeBonus = attributes.perception + awarenessRank + initiativeExperienceBonus;

  const health = 12 + 2 * attributes.endurance + 2 * experienceBonus;
  const defense = 10 + attributes.dexterity + experienceBonus + defenseSkill;
  const bodyResistance = 10 + attributes.endurance + experienceBonus;
  const reflexResistance = 10 + attributes.dexterity + experienceBonus;
  const mindResistance = 10 + attributes.mind + experienceBonus;
  const maneuverResistance =
    10 + experienceBonus + Math.max(athleticsManeuver, acrobaticsManeuver);
  const recovery = attributes.endurance + experienceBonus;

  return {
    carryCapacity,
    movement,
    health,
    defense,
    defenseSkill,
    defenseSkillKey,
    athleticsManeuver,
    acrobaticsManeuver,
    maneuverUsesAthletics,
    awarenessRank,
    initiativeExperienceBonus,
    initiativeBonus,
    bodyResistance,
    reflexResistance,
    mindResistance,
    maneuverResistance,
    recovery,
  };
}
