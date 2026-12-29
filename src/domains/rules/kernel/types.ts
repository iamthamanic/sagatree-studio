/**
 * Ruleset Kernel contracts — Shared types for pluggable tabletop rulesets (#1354, #1356).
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

export type RulesetProbeMode = CheckRollMode | 'safety';

export type RulesetProbeGrade = CheckGrade;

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

export interface RulesetProbeProfile {
  readonly attribute: number;
  readonly skill: number;
  readonly experienceBonus: number;
  readonly specialization?: number;
}

export interface RulesetProbeInput {
  readonly profile: RulesetProbeProfile;
  readonly target: number;
  readonly mode: RulesetProbeMode;
  readonly naturals: readonly number[];
  readonly trained?: boolean;
}

export interface RulesetProbeRollInput {
  readonly profile: RulesetProbeProfile;
  readonly target: number;
  readonly mode?: RulesetProbeMode;
  readonly trained?: boolean;
  readonly useDrive?: boolean;
  readonly driveAvailable?: number;
}

export interface RulesetProbeOutcome {
  readonly natural: number | null;
  readonly naturals: readonly number[];
  readonly flatBonus: number;
  readonly total: number;
  readonly grade: RulesetProbeGrade;
  readonly mode: RulesetProbeMode;
}

export interface RulesetProbeRollResult {
  readonly outcome: RulesetProbeOutcome;
  readonly driveSpent: number;
  readonly driveRemaining?: number;
}

export interface RulesetDriveRerollInput {
  readonly first: RulesetProbeOutcome;
  readonly reroll: RulesetProbeOutcome;
  readonly driveAvailable: number;
}

export interface RulesetDriveRerollResult {
  readonly kept: RulesetProbeOutcome;
  readonly driveSpent: 1;
  readonly driveRemaining: number;
}

export interface RulesetSkillSpec {
  readonly key: string;
  readonly label: string;
  readonly attribute: string;
  readonly summary?: string;
  readonly excludes?: string;
  readonly specializations?: readonly string[];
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

export interface PcInitiativeBonusInput {
  readonly perception: number;
  readonly awarenessRank: number;
  readonly level: number;
  readonly appliedExperienceBonus?: (skillRank: number, level: number) => number;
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
  readonly isProbeMode: (value: string) => value is RulesetProbeMode;
  readonly isProbeGrade: (value: string) => value is RulesetProbeGrade;
  readonly probeFlatBonus: (profile: RulesetProbeProfile) => number;
  readonly resolveSheetProbeProfile?: (
    sheet: CharacterSheetData,
    skillKey: string,
  ) => RulesetProbeProfile;
  readonly resolveProbeGrade: (
    total: number,
    target: number,
    natural: number | null,
  ) => RulesetProbeGrade;
  readonly resolveProbeFromDice: (input: RulesetProbeInput) => RulesetProbeOutcome;
  readonly rollProbe: (
    input: RulesetProbeRollInput,
    rng?: RngFunction,
  ) => RulesetProbeRollResult;
  readonly pickBetterProbeOutcome: (
    first: RulesetProbeOutcome,
    second: RulesetProbeOutcome,
  ) => RulesetProbeOutcome;
  readonly applyDriveReroll: (input: RulesetDriveRerollInput) => RulesetDriveRerollResult;
}

export interface RulesetCharacterApi {
  readonly sections: readonly CharacterSectionSpec[];
  readonly skills: readonly RulesetSkillSpec[];
  readonly isSkillKey: (value: string) => boolean;
  readonly getSkill: (key: string) => RulesetSkillSpec | undefined;
  readonly validate: (sheet: CharacterSheetData) => CharacterValidationResult;
  readonly derive: (sheet: CharacterSheetData) => CharacterDerivedValues;
}

export interface RulesetCombatApi {
  readonly initiativeBonus: (sheet: CharacterSheetData) => number;
  readonly resolveInitiativeTotal: (natural: number, bonus: number) => number;
  readonly resolvePcInitiativeBonus: (input: PcInitiativeBonusInput) => number;
  readonly actionSlots: readonly CombatActionSlot[];
  readonly conditions: readonly CombatConditionSpec[];
  readonly applyDamage: (input: DamageApplicationInput) => DamageApplicationResult;
}

export interface RulesetContentExtensionIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}

export interface RulesetContentExtensionEntryInput {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly rank?: number;
  readonly minimumLevel?: number;
  readonly minimumLowerSourceAbilities?: number;
  readonly source?: string;
  readonly specializationBonus?: number;
  readonly resistance?: string;
  readonly diceFormulas?: readonly string[];
  readonly averageDamage?: number | null;
  readonly targetCount?: number;
  readonly fixedCoreConflictId?: string | null;
}

export interface RulesetContentExtensionApi {
  readonly supportedEntryKinds: readonly string[];
  readonly rankMinimumLevels: Readonly<Record<number, number>>;
  readonly rankMinimumLowerSourceAbilities: Readonly<Record<number, number>>;
  readonly rankDamageGuidance: Readonly<Record<number, number>>;
  readonly maxSpecializationBonus: number;
  readonly resistances: readonly string[];
  readonly fixedCoreAbilityIds: readonly string[];
  readonly validateDiceFormula: (formula: string) => { readonly ok: true; readonly normalized: string } | { readonly ok: false; readonly code: string; readonly message: string };
  readonly validateEntryForRuleset: (
    entry: RulesetContentExtensionEntryInput,
  ) => readonly RulesetContentExtensionIssue[];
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
  readonly contentExtension?: RulesetContentExtensionApi;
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
