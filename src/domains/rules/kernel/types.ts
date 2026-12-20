/**
 * Ruleset Kernel contracts — Shared types for pluggable tabletop rulesets (#1354).
 * Location: src/domains/rules/kernel/types.ts
 *
 * Loaded identically by Node Host (--experimental-strip-types) and Frontend (Vite).
 * Uses erasable TypeScript syntax only and explicit .ts relative imports.
 */

export const KNOWN_RULESET_KEYS = Object.freeze(['sagatree-core', 'dnd-5.5e'] as const);

export type BuiltInRulesetKey = (typeof KNOWN_RULESET_KEYS)[number];

export const DEFAULT_RULESET_KEY: BuiltInRulesetKey = 'sagatree-core';

export const OFFICIAL_RULESET_DISPLAY_NAMES: Readonly<Record<BuiltInRulesetKey, string>> =
  Object.freeze({
    'sagatree-core': 'SagaTree Core',
    'dnd-5.5e': 'D&D 5e (SRD 5.2)',
  });

/**
 * Ruleset identifier key. Supports known keys ('sagatree-core', 'dnd-5.5e')
 * as well as future custom/community ruleset keys.
 */
export type RulesetKey = BuiltInRulesetKey | (string & {});

/**
 * Random number generator returning a uniformly distributed floating-point number
 * in the half-open interval [0, 1).
 */
export type RngFunction = () => number;

export type DiceRollMode = 'normal' | 'adv' | 'dis';

export type CheckRollMode = 'normal' | 'advantage' | 'disadvantage';

export type CheckGrade = 'crit-success' | 'success' | 'failure' | 'crit-failure';

export interface DiceRollLimits {
  readonly maxDiceCount: number;
  readonly minSides: number;
  readonly maxSides: number;
  readonly maxModifierAbs: number;
}

export interface ParsedDiceFormula {
  readonly formula: string;
  readonly normalizedFormula: string;
  readonly count: number;
  readonly sides: number;
  readonly modifier: number;
  readonly keepHighest?: number;
  readonly keepLowest?: number;
}

export interface DiceRollOptions {
  readonly rng?: RngFunction;
  readonly modifier?: number;
  readonly mode?: DiceRollMode;
  readonly limits?: Partial<DiceRollLimits>;
}

export interface DiceRollResult {
  readonly formula: string;
  readonly normalizedFormula: string;
  readonly count: number;
  readonly sides: number;
  /** All rolled dice in their original roll order before keep/drop selection. */
  readonly rawRolls: readonly number[];
  /** Dice kept for total calculation (in descending/ascending kept selection order). */
  readonly keptRolls: readonly number[];
  /** Dice discarded by keep-highest / keep-lowest / advantage / disadvantage. */
  readonly droppedRolls: readonly number[];
  readonly formulaModifier: number;
  readonly extraModifier: number;
  readonly modifier: number;
  readonly mode: DiceRollMode;
  readonly subtotal: number;
  readonly total: number;
  /**
   * Decisive d20 natural face value when sides === 20 and exactly one die is kept;
   * otherwise null.
   */
  readonly natural: number | null;
  readonly isCriticalSuccess: boolean;
  readonly isCriticalFailure: boolean;
  readonly details: string;
}

export interface CheckInput {
  readonly label?: string;
  readonly modifier?: number;
  readonly bonus?: number;
  readonly target?: number;
  readonly mode?: CheckRollMode;
  readonly formula?: string;
}

export interface CheckResult {
  readonly label?: string;
  readonly roll: DiceRollResult;
  readonly mode: CheckRollMode;
  readonly modifier: number;
  readonly total: number;
  readonly natural: number | null;
  readonly target: number | null;
  readonly margin: number | null;
  readonly succeeded: boolean | null;
  readonly grade: CheckGrade | null;
  readonly isCriticalSuccess: boolean;
  readonly isCriticalFailure: boolean;
}

export type CharacterFieldType = 'text' | 'number' | 'boolean' | 'list' | 'record';

export interface CharacterSectionFieldSpec {
  readonly key: string;
  readonly label: string;
  readonly type: CharacterFieldType;
  readonly required?: boolean;
  readonly min?: number;
  readonly max?: number;
}

export interface CharacterSectionSpec {
  readonly id: string;
  readonly label: string;
  readonly order: number;
  readonly fields: readonly CharacterSectionFieldSpec[];
}

export interface CharacterSheetData {
  readonly id?: string;
  readonly name?: string;
  readonly level?: number;
  readonly attributes?: Readonly<Record<string, number>>;
  readonly skills?: Readonly<Record<string, number>>;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly armor?: number;
  readonly initiativeBonus?: number;
  readonly conditions?: readonly string[];
  readonly [key: string]: unknown;
}

export interface CharacterValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}

export interface CharacterValidationResult {
  readonly valid: boolean;
  readonly issues: readonly CharacterValidationIssue[];
}

export interface CharacterDerivedValues {
  readonly maxHp: number;
  readonly initiativeBonus: number;
  readonly defense: number;
  readonly carryCapacity: number;
  readonly extra?: Readonly<Record<string, number | string | boolean>>;
}

export interface CombatActionSlot {
  readonly id: string;
  readonly label: string;
  readonly perTurn: number;
}

export interface CombatConditionSpec {
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface DamageApplicationInput {
  readonly currentHp: number;
  readonly maxHp: number;
  readonly amount: number;
  readonly armor?: number;
  readonly damageType?: string;
  readonly ignoreArmor?: boolean;
  readonly existingConditions?: readonly string[];
}

export interface DamageApplicationResult {
  readonly previousHp: number;
  readonly remainingHp: number;
  readonly rawDamage: number;
  readonly mitigatedDamage: number;
  readonly appliedDamage: number;
  readonly unconscious: boolean;
  readonly conditions: readonly string[];
  readonly addedConditions: readonly string[];
}

export interface RulesetDiceApi {
  readonly resolveCheck: (input: CheckInput, rng?: RngFunction) => CheckResult;
  readonly rollFormula: (formula: string, rng?: RngFunction) => DiceRollResult;
}

export interface RulesetCharacterApi {
  readonly sections: readonly CharacterSectionSpec[];
  readonly validate: (sheet: CharacterSheetData) => CharacterValidationResult;
  readonly derive: (sheet: CharacterSheetData) => CharacterDerivedValues;
}

export interface RulesetCombatApi {
  readonly initiativeBonus: (sheet: CharacterSheetData) => number;
  readonly actionSlots: readonly CombatActionSlot[];
  readonly conditions: readonly CombatConditionSpec[];
  readonly applyDamage: (input: DamageApplicationInput) => DamageApplicationResult;
}

export interface RulesetPackage {
  readonly key: RulesetKey;
  readonly label: string;
  readonly version: string;
  readonly license?: string;
  readonly description?: string;
  readonly dice: RulesetDiceApi;
  readonly character: RulesetCharacterApi;
  readonly combat: RulesetCombatApi;
}

export interface RulesetRegisterOptions {
  readonly overwrite?: boolean;
}

export interface RulesetRegistry {
  readonly register: (pkg: RulesetPackage, options?: RulesetRegisterOptions) => void;
  readonly get: (key: RulesetKey) => RulesetPackage;
  readonly find: (key: RulesetKey) => RulesetPackage | undefined;
  readonly has: (key: RulesetKey) => boolean;
  readonly list: () => readonly RulesetPackage[];
  readonly keys: () => readonly RulesetKey[];
}
