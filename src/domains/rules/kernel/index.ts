/**
 * Ruleset Kernel public entrypoint — Shared by Node Host and Vite Frontend (#1354, #1356).
 * Location: src/domains/rules/kernel/index.ts
 *
 * All relative imports use explicit .ts extensions so Node (--experimental-strip-types)
 * and Vite resolve and load this exact same file with zero mirrored copies.
 */
export const RULESET_KERNEL_MODULE_ID = 'src/domains/rules/kernel/index.ts' as const;

export {
  DEFAULT_RULESET_KEY,
  KNOWN_RULESET_KEYS,
  OFFICIAL_RULESET_DISPLAY_NAMES,
} from './types.ts';
export type {
  BuiltInRulesetKey,
  CharacterDerivedValues,
  CharacterFieldType,
  CharacterSectionFieldSpec,
  CharacterSectionSpec,
  CharacterSheetData,
  CharacterValidationIssue,
  CharacterValidationResult,
  CheckGrade,
  CheckInput,
  CheckResult,
  CheckRollMode,
  CombatActionSlot,
  CombatConditionSpec,
  DamageApplicationInput,
  DamageApplicationResult,
  DiceRollLimits,
  DiceRollMode,
  DiceRollOptions,
  DiceRollResult,
  ParsedDiceFormula,
  PcInitiativeBonusInput,
  RngFunction,
  RulesetCharacterApi,
  RulesetCombatApi,
  RulesetContentExtensionApi,
  RulesetContentExtensionEntryInput,
  RulesetContentExtensionIssue,
  RulesetDiceApi,
  RulesetDriveRerollInput,
  RulesetDriveRerollResult,
  RulesetKey,
  RulesetPackage,
  RulesetProbeGrade,
  RulesetProbeInput,
  RulesetProbeMode,
  RulesetProbeOutcome,
  RulesetProbeProfile,
  RulesetProbeRollInput,
  RulesetProbeRollResult,
  RulesetRegisterOptions,
  RulesetRegistry,
  RulesetSkillSpec,
} from './types.ts';

export { createCryptoRng, createSeededRng } from './rng.ts';

export {
  DEFAULT_DICE_ROLL_LIMITS,
  DiceFormulaError,
  MAX_DICE_COUNT,
  MAX_DICE_FORMULA_LENGTH,
  MAX_DICE_SIDES,
  MAX_MODIFIER_ABS,
  MIN_DICE_SIDES,
  parseDiceFormula,
  rollDiceFormula,
} from './dice.ts';
export type { DiceFormulaErrorCode } from './dice.ts';

export { SAGATREE_CORE_RULESET } from './sagatree-core.ts';
export { DND_5E_SRD_52_RULESET } from '../dnd5e/package.ts';

export {
  RulesetAlreadyRegisteredError,
  RulesetNotFoundError,
  createRulesetRegistry,
  defaultRulesetRegistry,
  findRuleset,
  getRuleset,
  hasRuleset,
  listRulesetKeys,
  listRulesets,
  registerRuleset,
} from './registry.ts';
