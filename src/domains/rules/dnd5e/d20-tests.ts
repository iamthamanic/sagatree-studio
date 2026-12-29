/**
 * D&D 5e (SRD 5.2.1) D20 Tests — Advantage/Disadvantage & Attack-Only Crits (#1367).
 * Location: src/domains/rules/dnd5e/d20-tests.ts
 *
 * Key SRD 5.2.1 rules enforced:
 * - Multiple Advantage and/or Disadvantage sources never stack; ANY combination of
 *   >= 1 Advantage AND >= 1 Disadvantage cancels completely to 'normal'.
 * - Critical hits (nat 20, auto-hit) and automatic misses (nat 1, auto-miss) apply
 *   ONLY to 'attack-roll'. Ability checks, skill checks, and saving throws never crit.
 */
import { rollDiceFormula } from '../kernel/dice.ts';
import { createCryptoRng } from '../kernel/rng.ts';
import type {
  CheckGrade,
  CheckRollMode,
  DiceRollMode,
  RngFunction,
} from '../kernel/types.ts';
import type { Dnd5eAbilityKey } from './abilities.ts';
import {
  computeDnd5eSavingThrowModifier,
  computeDnd5eSkillModifier,
  getDnd5eSkill,
  type Dnd5eProficiencyTier,
  type Dnd5eSkillKey,
} from './skills-and-saves.ts';

export type Dnd5eD20TestKind = 'ability-check' | 'saving-throw' | 'attack-roll';

export interface Dnd5eRollModeInput {
  readonly mode?: CheckRollMode;
  readonly advantageSources?: number | boolean;
  readonly disadvantageSources?: number | boolean;
}

export interface Dnd5eD20TestInput extends Dnd5eRollModeInput {
  readonly kind: Dnd5eD20TestKind;
  readonly label?: string;
  readonly modifier?: number;
  readonly target?: number;
  /** Optional deterministic d20 faces (1 die for normal, 2 dice for advantage/disadvantage). */
  readonly naturals?: readonly number[];
}

export interface Dnd5eD20TestResult {
  readonly kind: Dnd5eD20TestKind;
  readonly label?: string;
  readonly mode: CheckRollMode;
  readonly rawRolls: readonly number[];
  readonly keptRoll: number;
  readonly droppedRolls: readonly number[];
  readonly natural: number;
  readonly modifier: number;
  readonly total: number;
  readonly target: number | null;
  readonly margin: number | null;
  readonly succeeded: boolean | null;
  readonly grade: CheckGrade | null;
  readonly isCriticalHit: boolean;
  readonly isAutomaticMiss: boolean;
  readonly isCriticalSuccess: boolean;
  readonly isCriticalFailure: boolean;
}

export interface Dnd5eAbilityCheckInput extends Dnd5eRollModeInput {
  readonly label?: string;
  readonly modifier?: number;
  readonly target?: number;
  readonly naturals?: readonly number[];
}

export interface Dnd5eSkillCheckInput extends Dnd5eRollModeInput {
  readonly skill: Dnd5eSkillKey;
  readonly abilityScore: number;
  readonly level: number;
  readonly proficiency?: Dnd5eProficiencyTier;
  readonly miscBonus?: number;
  readonly target?: number;
  readonly naturals?: readonly number[];
}

export interface Dnd5eSavingThrowTestInput extends Dnd5eRollModeInput {
  readonly ability: Dnd5eAbilityKey;
  readonly abilityScore: number;
  readonly level: number;
  readonly proficient?: boolean;
  readonly proficiency?: Dnd5eProficiencyTier;
  readonly miscBonus?: number;
  readonly target?: number;
  readonly naturals?: readonly number[];
}

export interface Dnd5eAttackRollInput extends Dnd5eRollModeInput {
  readonly label?: string;
  readonly modifier?: number;
  readonly target?: number;
  readonly naturals?: readonly number[];
}

function hasSource(source: number | boolean | undefined): boolean {
  if (source === undefined || source === false) return false;
  if (source === true) return true;
  if (typeof source !== 'number' || !Number.isFinite(source) || source < 0) {
    throw new RangeError(
      `Advantage/disadvantage source count must be a non-negative finite number or boolean (got ${String(source)}).`,
    );
  }
  return source > 0;
}

/**
 * SRD 5.2.1 Advantage / Disadvantage resolution:
 * - Any >= 1 advantage source AND >= 1 disadvantage source cancel to 'normal'.
 * - Multiple sources of only one type still grant a single roll of that type (2d20).
 */
export function resolveDnd5eRollMode(input?: Dnd5eRollModeInput): CheckRollMode {
  const hasAdvantage = input?.mode === 'advantage' || hasSource(input?.advantageSources);
  const hasDisadvantage = input?.mode === 'disadvantage' || hasSource(input?.disadvantageSources);

  if (hasAdvantage && hasDisadvantage) {
    return 'normal';
  }
  if (hasAdvantage) {
    return 'advantage';
  }
  if (hasDisadvantage) {
    return 'disadvantage';
  }
  return 'normal';
}

function mapCheckModeToDiceMode(mode: CheckRollMode): DiceRollMode {
  if (mode === 'advantage') return 'adv';
  if (mode === 'disadvantage') return 'dis';
  return 'normal';
}

function resolveDiceFromNaturals(
  mode: CheckRollMode,
  naturals: readonly number[],
): {
  readonly rawRolls: readonly number[];
  readonly keptRoll: number;
  readonly droppedRolls: readonly number[];
} {
  const expectedCount = mode === 'normal' ? 1 : 2;
  if (naturals.length !== expectedCount) {
    throw new RangeError(
      `D20 test in "${mode}" mode expects exactly ${expectedCount} natural roll(s), got ${naturals.length}.`,
    );
  }
  for (let i = 0; i < naturals.length; i += 1) {
    const face = naturals[i];
    if (typeof face !== 'number' || !Number.isInteger(face) || face < 1 || face > 20) {
      throw new RangeError(
        `D20 natural roll at index ${i} must be an integer between 1 and 20 (got ${String(face)}).`,
      );
    }
  }
  const rawRolls = [...naturals];
  if (mode === 'normal') {
    return { rawRolls, keptRoll: rawRolls[0], droppedRolls: [] };
  }
  const first = rawRolls[0];
  const second = rawRolls[1];
  const keepFirst = mode === 'advantage' ? first >= second : first <= second;
  return {
    rawRolls,
    keptRoll: keepFirst ? first : second,
    droppedRolls: [keepFirst ? second : first],
  };
}

export function resolveDnd5eD20Test(
  input: Dnd5eD20TestInput,
  rng?: RngFunction,
): Dnd5eD20TestResult {
  const mode = resolveDnd5eRollMode(input);
  const modifier = input.modifier ?? 0;
  if (typeof modifier !== 'number' || !Number.isInteger(modifier)) {
    throw new RangeError(`D20 test modifier must be a finite integer (got ${String(modifier)}).`);
  }

  const hasTarget = input.target !== undefined;
  if (hasTarget && (typeof input.target !== 'number' || !Number.isFinite(input.target))) {
    throw new RangeError(`D20 test target must be a finite number (got ${String(input.target)}).`);
  }
  const target = hasTarget ? (input.target as number) : null;

  let rawRolls: readonly number[];
  let keptRoll: number;
  let droppedRolls: readonly number[];

  if (input.naturals !== undefined) {
    const resolved = resolveDiceFromNaturals(mode, input.naturals);
    rawRolls = resolved.rawRolls;
    keptRoll = resolved.keptRoll;
    droppedRolls = resolved.droppedRolls;
  } else {
    const rolled = rollDiceFormula('1d20', {
      rng: rng ?? createCryptoRng(),
      mode: mapCheckModeToDiceMode(mode),
      modifier,
    });
    rawRolls = rolled.rawRolls;
    keptRoll = rolled.keptRolls[0];
    droppedRolls = rolled.droppedRolls;
  }

  const natural = keptRoll;
  const total = natural + modifier;
  const margin = target !== null ? total - target : null;

  // SRD 5.2.1: Critical hits (nat 20) and automatic misses (nat 1) apply ONLY to attack rolls.
  const isAttackRoll = input.kind === 'attack-roll';
  const isCriticalHit = isAttackRoll && natural === 20;
  const isAutomaticMiss = isAttackRoll && natural === 1;

  let succeeded: boolean | null = null;
  let grade: CheckGrade | null = null;

  if (target !== null) {
    if (isCriticalHit) {
      succeeded = true;
      grade = 'crit-success';
    } else if (isAutomaticMiss) {
      succeeded = false;
      grade = 'crit-failure';
    } else {
      succeeded = total >= target;
      grade = succeeded ? 'success' : 'failure';
    }
  }

  return Object.freeze({
    kind: input.kind,
    ...(input.label !== undefined ? { label: input.label } : {}),
    mode,
    rawRolls: Object.freeze([...rawRolls]),
    keptRoll,
    droppedRolls: Object.freeze([...droppedRolls]),
    natural,
    modifier,
    total,
    target,
    margin,
    succeeded,
    grade,
    isCriticalHit,
    isAutomaticMiss,
    isCriticalSuccess: isCriticalHit,
    isCriticalFailure: isAutomaticMiss,
  });
}

export function resolveDnd5eAbilityCheck(
  input: Dnd5eAbilityCheckInput,
  rng?: RngFunction,
): Dnd5eD20TestResult {
  return resolveDnd5eD20Test({ ...input, kind: 'ability-check' }, rng);
}

export function resolveDnd5eSkillCheck(
  input: Dnd5eSkillCheckInput,
  rng?: RngFunction,
): Dnd5eD20TestResult {
  const skill = getDnd5eSkill(input.skill);
  if (!skill) {
    throw new RangeError(`Unknown D&D 5e SRD 5.2.1 skill "${String(input.skill)}".`);
  }
  const modifier = computeDnd5eSkillModifier({
    abilityScore: input.abilityScore,
    level: input.level,
    proficiency: input.proficiency,
    miscBonus: input.miscBonus,
  });
  return resolveDnd5eD20Test(
    {
      kind: 'ability-check',
      label: skill.label,
      modifier,
      target: input.target,
      mode: input.mode,
      advantageSources: input.advantageSources,
      disadvantageSources: input.disadvantageSources,
      naturals: input.naturals,
    },
    rng,
  );
}

export function resolveDnd5eSavingThrow(
  input: Dnd5eSavingThrowTestInput,
  rng?: RngFunction,
): Dnd5eD20TestResult {
  const modifier = computeDnd5eSavingThrowModifier({
    abilityScore: input.abilityScore,
    level: input.level,
    proficient: input.proficient,
    proficiency: input.proficiency,
    miscBonus: input.miscBonus,
  });
  return resolveDnd5eD20Test(
    {
      kind: 'saving-throw',
      label: `${input.ability} saving throw`,
      modifier,
      target: input.target,
      mode: input.mode,
      advantageSources: input.advantageSources,
      disadvantageSources: input.disadvantageSources,
      naturals: input.naturals,
    },
    rng,
  );
}

export function resolveDnd5eAttackRoll(
  input: Dnd5eAttackRollInput,
  rng?: RngFunction,
): Dnd5eD20TestResult {
  return resolveDnd5eD20Test({ ...input, kind: 'attack-roll' }, rng);
}
