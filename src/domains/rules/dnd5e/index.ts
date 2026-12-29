/**
 * D&D 5e (SRD 5.2.1) domain public barrel (#1366, #1367).
 * Location: src/domains/rules/dnd5e/index.ts
 *
 * Loaded identically by Node Host (--experimental-strip-types) and Frontend (Vite).
 * Uses explicit .ts relative imports and pure erasable TypeScript syntax.
 */
export {
  Dnd5eProvenanceError,
  FORBIDDEN_PROVENANCE_SOURCE_PATTERN,
  REQUIRED_SRD52_SOURCE_PATTERN,
  SRD_5_2_ATTRIBUTION_TEXT,
  SRD_5_2_LICENSE,
  SRD_5_2_LICENSE_URL,
  SRD_5_2_PUBLISHER,
  SRD_5_2_SOURCE_DOCUMENT,
  SRD_5_2_SOURCE_URL,
  SRD_5_2_VERSION,
  assertAllRowsHaveValidDnd5eProvenance,
  assertDnd5eProvenance,
  createSrd52Provenance,
  isValidDnd5eProvenance,
} from './provenance.ts';

export type {
  CreateSrd52ProvenanceInput,
  Dnd5eContentProvenance,
  Dnd5eProvenanceErrorCode,
  Srd52LicenseId,
  Srd52Version,
  WithDnd5eProvenance,
} from './provenance.ts';

export {
  DND5E_ABILITIES,
  DND5E_ABILITY_KEYS,
  DND5E_MAX_ABILITY_SCORE,
  DND5E_MAX_LEVEL,
  DND5E_MIN_ABILITY_SCORE,
  DND5E_MIN_LEVEL,
  DND5E_PROFICIENCY_BONUS_TABLE,
  computeDnd5eAbilityModifier,
  computeDnd5eProficiencyBonus,
  getDnd5eAbility,
  isDnd5eAbilityKey,
} from './abilities.ts';

export type {
  Dnd5eAbilityKey,
  Dnd5eAbilitySpec,
  Dnd5eProficiencyBonusRow,
} from './abilities.ts';

export {
  DND5E_SAVING_THROWS,
  DND5E_SKILLS,
  DND5E_SKILL_KEYS,
  computeDnd5ePassiveScore,
  computeDnd5eProficiencyContribution,
  computeDnd5eSavingThrowModifier,
  computeDnd5eSkillModifier,
  getDnd5eSavingThrow,
  getDnd5eSkill,
  isDnd5eSkillKey,
} from './skills-and-saves.ts';

export type {
  Dnd5eProficiencyTier,
  Dnd5eSavingThrowDefinition,
  Dnd5eSavingThrowModifierInput,
  Dnd5eSkillDefinition,
  Dnd5eSkillKey,
  Dnd5eSkillModifierInput,
} from './skills-and-saves.ts';

export {
  resolveDnd5eAbilityCheck,
  resolveDnd5eAttackRoll,
  resolveDnd5eD20Test,
  resolveDnd5eRollMode,
  resolveDnd5eSavingThrow,
  resolveDnd5eSkillCheck,
} from './d20-tests.ts';

export type {
  Dnd5eAbilityCheckInput,
  Dnd5eAttackRollInput,
  Dnd5eD20TestInput,
  Dnd5eD20TestKind,
  Dnd5eD20TestResult,
  Dnd5eRollModeInput,
  Dnd5eSavingThrowTestInput,
  Dnd5eSkillCheckInput,
} from './d20-tests.ts';

export {
  DND5E_ACTION_SLOTS,
  DND5E_CHARACTER_SECTIONS,
  DND5E_CONDITIONS,
  DND_5E_SRD_52_RULESET,
  getAllDnd5eCatalogRows,
} from './package.ts';

export type {
  Dnd5eActionSlotSpec,
  Dnd5eConditionSpec,
} from './package.ts';
