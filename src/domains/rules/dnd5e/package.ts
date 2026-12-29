/**
 * D&D 5e (SRD 5.2.1) RulesetPackage — Registered under canonical key 'dnd-5.5e' (#1367).
 * Location: src/domains/rules/dnd5e/package.ts
 *
 * Pure erasable TypeScript; loaded identically by Node Host (--experimental-strip-types) and Vite.
 * Every catalog data row carries CC-BY-4.0 SRD 5.2.1 provenance.
 */
import { rollDiceFormula } from '../kernel/dice.ts';
import { createCryptoRng } from '../kernel/rng.ts';
import {
  OFFICIAL_RULESET_DISPLAY_NAMES,
  type CharacterDerivedValues,
  type CharacterSectionSpec,
  type CharacterSheetData,
  type CharacterValidationIssue,
  type CharacterValidationResult,
  type CheckInput,
  type CheckResult,
  type CheckRollMode,
  type CombatActionSlot,
  type CombatConditionSpec,
  type DamageApplicationInput,
  type DamageApplicationResult,
  type DiceRollMode,
  type PcInitiativeBonusInput,
  type RngFunction,
  type RulesetDriveRerollInput,
  type RulesetDriveRerollResult,
  type RulesetPackage,
  type RulesetProbeGrade,
  type RulesetProbeInput,
  type RulesetProbeMode,
  type RulesetProbeOutcome,
  type RulesetProbeProfile,
  type RulesetProbeRollInput,
  type RulesetProbeRollResult,
  type RulesetSkillSpec,
} from '../kernel/types.ts';
import {
  DND5E_ABILITIES,
  DND5E_MAX_ABILITY_SCORE,
  DND5E_MAX_LEVEL,
  DND5E_MIN_ABILITY_SCORE,
  DND5E_MIN_LEVEL,
  DND5E_PROFICIENCY_BONUS_TABLE,
  computeDnd5eAbilityModifier,
  computeDnd5eProficiencyBonus,
  type Dnd5eAbilityKey,
} from './abilities.ts';
import { resolveDnd5eD20Test } from './d20-tests.ts';
import {
  SRD_5_2_LICENSE,
  SRD_5_2_VERSION,
  createSrd52Provenance,
  type WithDnd5eProvenance,
} from './provenance.ts';
import {
  DND5E_SAVING_THROWS,
  DND5E_SKILLS,
  computeDnd5ePassiveScore,
  computeDnd5eProficiencyContribution,
  getDnd5eSkill,
  isDnd5eSkillKey,
  type Dnd5eProficiencyTier,
} from './skills-and-saves.ts';

export interface Dnd5eActionSlotSpec extends CombatActionSlot, WithDnd5eProvenance {}
export interface Dnd5eConditionSpec extends CombatConditionSpec, WithDnd5eProvenance {}

const COMBAT_ACTIONS_PROVENANCE = createSrd52Provenance({
  section: 'Playing the Game — Combat Actions',
});

const CONDITIONS_PROVENANCE = createSrd52Provenance({
  section: 'Rules Glossary — Conditions',
});

export const DND5E_ACTION_SLOTS: readonly Dnd5eActionSlotSpec[] = Object.freeze([
  Object.freeze({
    id: 'main',
    label: 'Aktion',
    perTurn: 1,
    provenance: COMBAT_ACTIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'free',
    label: 'Bonusaktion',
    perTurn: 1,
    provenance: COMBAT_ACTIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'move',
    label: 'Bewegung',
    perTurn: 1,
    provenance: COMBAT_ACTIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'reaction',
    label: 'Reaktion',
    perTurn: 1,
    provenance: COMBAT_ACTIONS_PROVENANCE,
  }),
]);

export const DND5E_CONDITIONS: readonly Dnd5eConditionSpec[] = Object.freeze([
  Object.freeze({
    id: 'blinded',
    label: 'Geblendet',
    description: 'Cannot see; fails sight-based ability checks; attack rolls against have advantage and its attacks have disadvantage.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'charmed',
    label: 'Bezaubert',
    description: 'Cannot attack the charmer; the charmer has advantage on social ability checks against it.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'deafened',
    label: 'Taub',
    description: 'Cannot hear and automatically fails ability checks that require hearing.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'exhaustion',
    label: 'Erschöpfung',
    description: 'Cumulative levels apply -2 per level to D20 Tests and -5 ft per level to speed; level 6 causes death.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'frightened',
    label: 'Verängstigt',
    description: 'Disadvantage on ability checks and attack rolls while the source of fear is within line of sight.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'grappled',
    label: 'Gepackt',
    description: 'Speed is 0 and disadvantage on attack rolls against targets other than the grappler.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'incapacitated',
    label: 'Handlungsunfähig',
    description: 'Cannot take actions, bonus actions, or reactions; loses concentration.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'invisible',
    label: 'Unsichtbar',
    description: 'Advantage on initiative and attack rolls; attack rolls against it have disadvantage unless seen.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'paralyzed',
    label: 'Gelähmt',
    description: 'Incapacitated; automatically fails STR and DEX saves; attacks against have advantage; melee hits within 5 ft are critical hits.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'petrified',
    label: 'Versteinert',
    description: 'Transformed to stone; incapacitated; resistant to all damage; fails STR and DEX saves.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'poisoned',
    label: 'Vergiftet',
    description: 'Disadvantage on attack rolls and ability checks.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'prone',
    label: 'Liegend',
    description: 'Disadvantage on attack rolls; melee attacks within 5 ft against have advantage, ranged attacks have disadvantage.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'restrained',
    label: 'Festgesetzt',
    description: 'Speed is 0; disadvantage on attack rolls and DEX saves; attacks against have advantage.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'stunned',
    label: 'Betäubt',
    description: 'Incapacitated; automatically fails STR and DEX saves; attacks against have advantage.',
    provenance: CONDITIONS_PROVENANCE,
  }),
  Object.freeze({
    id: 'unconscious',
    label: 'Bewusstlos',
    description: 'Incapacitated and prone; fails STR and DEX saves; attacks against have advantage; melee hits within 5 ft are critical hits.',
    provenance: CONDITIONS_PROVENANCE,
  }),
]);

export const DND5E_CHARACTER_SECTIONS: readonly CharacterSectionSpec[] = Object.freeze([
  Object.freeze<CharacterSectionSpec>({
    id: 'identity',
    label: 'Identität',
    order: 1,
    fields: Object.freeze([
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'level', label: 'Stufe', type: 'number', min: DND5E_MIN_LEVEL, max: DND5E_MAX_LEVEL },
    ]),
  }),
  Object.freeze<CharacterSectionSpec>({
    id: 'attributes',
    label: 'Attribute',
    order: 2,
    fields: Object.freeze([
      { key: 'attributes', label: 'Sechs Attribute (STR–CHA)', type: 'record', required: true },
    ]),
  }),
  Object.freeze<CharacterSectionSpec>({
    id: 'skills',
    label: 'Fertigkeiten',
    order: 3,
    fields: Object.freeze([
      { key: 'skills', label: 'Fertigkeitswerte', type: 'record' },
    ]),
  }),
  Object.freeze<CharacterSectionSpec>({
    id: 'vitals',
    label: 'Trefferpunkte & Rüstungsklasse',
    order: 4,
    fields: Object.freeze([
      { key: 'hp', label: 'Trefferpunkte', type: 'number', min: 0 },
      { key: 'maxHp', label: 'Max. Trefferpunkte', type: 'number', min: 1 },
      { key: 'armor', label: 'Rüstungsklasse (RK)', type: 'number', min: 0 },
    ]),
  }),
]);

const DND5E_RULESET_SKILLS: readonly RulesetSkillSpec[] = Object.freeze(
  DND5E_SKILLS.map((skill) =>
    Object.freeze({
      key: skill.key,
      label: skill.label,
      attribute: skill.attribute,
    }),
  ),
);

const DND5E_RULESET_SKILLS_BY_KEY: ReadonlyMap<string, RulesetSkillSpec> = new Map(
  DND5E_RULESET_SKILLS.map((skill) => [skill.key, skill]),
);

const ABILITY_ALIASES: Readonly<Record<Dnd5eAbilityKey, readonly string[]>> = Object.freeze({
  strength: ['strength', 'str', 'staerke'],
  dexterity: ['dexterity', 'dex', 'geschicklichkeit'],
  constitution: ['constitution', 'con', 'konstitution'],
  intelligence: ['intelligence', 'int', 'intelligenz'],
  wisdom: ['wisdom', 'wis', 'weisheit'],
  charisma: ['charisma', 'cha'],
});

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readIntegerFromRecord(
  record: Readonly<Record<string, unknown>> | undefined,
  keys: readonly string[],
  fallback: number,
): number {
  if (!record) return fallback;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isInteger(value)) {
      return value;
    }
  }
  return fallback;
}

function normalizeDnd5eLevel(level: unknown): number {
  if (typeof level === 'number' && Number.isFinite(level)) {
    return Math.min(DND5E_MAX_LEVEL, Math.max(DND5E_MIN_LEVEL, Math.trunc(level)));
  }
  return 1;
}

function mapCheckModeToDiceMode(mode: CheckRollMode): DiceRollMode {
  if (mode === 'advantage') return 'adv';
  if (mode === 'disadvantage') return 'dis';
  return 'normal';
}

function isDnd5eCheckMode(value: string): value is CheckRollMode {
  return value === 'normal' || value === 'advantage' || value === 'disadvantage';
}

function isDnd5eProbeMode(value: string): value is RulesetProbeMode {
  return isDnd5eCheckMode(value);
}

function isDnd5eProbeGrade(value: string): value is RulesetProbeGrade {
  return (
    value === 'crit-success' ||
    value === 'success' ||
    value === 'failure' ||
    value === 'crit-failure'
  );
}

function computeDnd5eProbeFlatBonus(profile: RulesetProbeProfile): number {
  return (
    profile.attribute +
    profile.skill +
    profile.experienceBonus +
    (profile.specialization ?? 0)
  );
}

function isDnd5eProficiencyTierValue(value: unknown): value is Dnd5eProficiencyTier {
  return value === 'none' || value === 'half' || value === 'proficient' || value === 'expertise';
}

function resolveDnd5eSheetProbeProfile(
  sheet: CharacterSheetData,
  skillKey: string,
): RulesetProbeProfile {
  const level = normalizeDnd5eLevel(sheet.level);
  const scores = extractAbilityScores(sheet);
  const skillDef = getDnd5eSkill(skillKey);
  const ability = skillDef?.attribute ?? 'intelligence';
  const attribute = computeDnd5eAbilityModifier(scores[ability]);

  const profRecord = isPlainRecord(sheet.skillProficiencies) ? sheet.skillProficiencies : undefined;
  const skillsRecord = isPlainRecord(sheet.skills) ? sheet.skills : undefined;
  const rawProf = profRecord?.[skillKey] ?? skillsRecord?.[skillKey];
  const rawSkill = skillsRecord?.[skillKey];

  let skill = 0;
  if (isDnd5eProficiencyTierValue(rawProf)) {
    skill = computeDnd5eProficiencyContribution(level, rawProf);
  } else if (rawProf === true) {
    skill = computeDnd5eProficiencyBonus(level);
  } else if (Array.isArray(sheet.skillExpertise) && sheet.skillExpertise.includes(skillKey)) {
    skill = computeDnd5eProficiencyContribution(level, 'expertise');
  } else if (
    Array.isArray(sheet.skillProficiencies) &&
    sheet.skillProficiencies.includes(skillKey)
  ) {
    skill = computeDnd5eProficiencyBonus(level);
  } else if (typeof rawSkill === 'number' && Number.isFinite(rawSkill)) {
    skill = Math.max(-20, Math.min(40, Math.trunc(rawSkill)));
  }

  return Object.freeze({
    attribute,
    skill,
    experienceBonus: 0,
    specialization: 0,
  });
}

/**
 * SRD 5.2.1 ability/skill/save probes never critically succeed or fail.
 */
function resolveDnd5eProbeGrade(
  total: number,
  target: number,
  _natural: number | null,
): RulesetProbeGrade {
  return total >= target ? 'success' : 'failure';
}

function resolveDnd5eProbeFromDice(input: RulesetProbeInput): RulesetProbeOutcome {
  if (!isDnd5eCheckMode(input.mode)) {
    throw new Error(
      `D&D 5e (SRD 5.2) unterstützt den Modus "${String(input.mode)}" nicht (nur normal, advantage, disadvantage).`,
    );
  }
  const flatBonus = computeDnd5eProbeFlatBonus(input.profile);
  const tested = resolveDnd5eD20Test({
    kind: 'ability-check',
    mode: input.mode,
    modifier: flatBonus,
    target: input.target,
    naturals: input.naturals,
  });
  return Object.freeze({
    natural: tested.natural,
    naturals: tested.rawRolls,
    flatBonus,
    total: tested.total,
    grade: tested.grade ?? resolveDnd5eProbeGrade(tested.total, input.target, tested.natural),
    mode: tested.mode,
  });
}

function rollDnd5eProbe(
  input: RulesetProbeRollInput,
  rng?: RngFunction,
): RulesetProbeRollResult {
  const mode: RulesetProbeMode = input.mode ?? 'normal';
  if (!isDnd5eCheckMode(mode)) {
    throw new Error(
      `D&D 5e (SRD 5.2) unterstützt den Modus "${String(mode)}" nicht (nur normal, advantage, disadvantage).`,
    );
  }
  if (input.useDrive) {
    throw new Error('D&D 5e (SRD 5.2) unterstützt keinen SagaTree-Drive-Reroll.');
  }
  const activeRng = rng ?? createCryptoRng();
  const flatBonus = computeDnd5eProbeFlatBonus(input.profile);
  const tested = resolveDnd5eD20Test(
    {
      kind: 'ability-check',
      mode,
      modifier: flatBonus,
      target: input.target,
    },
    activeRng,
  );
  const outcome: RulesetProbeOutcome = Object.freeze({
    natural: tested.natural,
    naturals: tested.rawRolls,
    flatBonus,
    total: tested.total,
    grade: tested.grade ?? resolveDnd5eProbeGrade(tested.total, input.target, tested.natural),
    mode: tested.mode,
  });
  return Object.freeze({
    outcome,
    driveSpent: 0,
  });
}

function pickBetterDnd5eProbeOutcome(
  first: RulesetProbeOutcome,
  second: RulesetProbeOutcome,
): RulesetProbeOutcome {
  return second.total > first.total ? second : first;
}

function applyDnd5eDriveReroll(_input: RulesetDriveRerollInput): RulesetDriveRerollResult {
  throw new Error('D&D 5e (SRD 5.2) unterstützt keinen SagaTree-Drive-Reroll.');
}

function validateDnd5eCharacter(sheet: CharacterSheetData): CharacterValidationResult {
  const issues: CharacterValidationIssue[] = [];

  if (typeof sheet.name !== 'string' || sheet.name.trim().length === 0) {
    issues.push({
      path: 'name',
      code: 'missing_name',
      message: 'Character name is required.',
      severity: 'error',
    });
  }

  if (sheet.level !== undefined) {
    if (
      typeof sheet.level !== 'number' ||
      !Number.isInteger(sheet.level) ||
      sheet.level < DND5E_MIN_LEVEL ||
      sheet.level > DND5E_MAX_LEVEL
    ) {
      issues.push({
        path: 'level',
        code: 'invalid_level',
        message: `Character level must be an integer between ${DND5E_MIN_LEVEL} and ${DND5E_MAX_LEVEL}.`,
        severity: 'error',
      });
    }
  }

  if (!isPlainRecord(sheet.attributes) || Object.keys(sheet.attributes).length === 0) {
    issues.push({
      path: 'attributes',
      code: 'missing_attributes',
      message: 'Character attributes record is required and must contain ability scores.',
      severity: 'error',
    });
  } else {
    for (const [attrKey, attrValue] of Object.entries(sheet.attributes)) {
      if (
        typeof attrValue !== 'number' ||
        !Number.isInteger(attrValue) ||
        attrValue < DND5E_MIN_ABILITY_SCORE ||
        attrValue > DND5E_MAX_ABILITY_SCORE
      ) {
        issues.push({
          path: `attributes.${attrKey}`,
          code: 'invalid_attribute',
          message: `Ability score "${attrKey}" must be an integer between ${DND5E_MIN_ABILITY_SCORE} and ${DND5E_MAX_ABILITY_SCORE}.`,
          severity: 'error',
        });
      }
    }
  }

  if (sheet.hp !== undefined && (typeof sheet.hp !== 'number' || !Number.isFinite(sheet.hp) || sheet.hp < 0)) {
    issues.push({
      path: 'hp',
      code: 'invalid_hp',
      message: 'Current HP must be a non-negative finite number.',
      severity: 'error',
    });
  }

  if (
    sheet.maxHp !== undefined &&
    (typeof sheet.maxHp !== 'number' || !Number.isFinite(sheet.maxHp) || sheet.maxHp < 1)
  ) {
    issues.push({
      path: 'maxHp',
      code: 'invalid_max_hp',
      message: 'Max HP must be at least 1.',
      severity: 'error',
    });
  }

  if (
    sheet.armor !== undefined &&
    (typeof sheet.armor !== 'number' || !Number.isFinite(sheet.armor) || sheet.armor < 0)
  ) {
    issues.push({
      path: 'armor',
      code: 'invalid_armor',
      message: 'Armor Class must be a non-negative finite number.',
      severity: 'error',
    });
  }

  return {
    valid: issues.every((issue) => issue.severity !== 'error'),
    issues,
  };
}

function extractAbilityScores(sheet: CharacterSheetData): Readonly<Record<Dnd5eAbilityKey, number>> {
  const raw = isPlainRecord(sheet.attributes) ? sheet.attributes : undefined;
  return {
    strength: readIntegerFromRecord(raw, ABILITY_ALIASES.strength, 10),
    dexterity: readIntegerFromRecord(raw, ABILITY_ALIASES.dexterity, 10),
    constitution: readIntegerFromRecord(raw, ABILITY_ALIASES.constitution, 10),
    intelligence: readIntegerFromRecord(raw, ABILITY_ALIASES.intelligence, 10),
    wisdom: readIntegerFromRecord(raw, ABILITY_ALIASES.wisdom, 10),
    charisma: readIntegerFromRecord(raw, ABILITY_ALIASES.charisma, 10),
  };
}

function deriveDnd5eCharacter(sheet: CharacterSheetData): CharacterDerivedValues {
  const level = normalizeDnd5eLevel(sheet.level);
  const scores = extractAbilityScores(sheet);
  const strMod = computeDnd5eAbilityModifier(scores.strength);
  const dexMod = computeDnd5eAbilityModifier(scores.dexterity);
  const conMod = computeDnd5eAbilityModifier(scores.constitution);
  const intMod = computeDnd5eAbilityModifier(scores.intelligence);
  const wisMod = computeDnd5eAbilityModifier(scores.wisdom);
  const chaMod = computeDnd5eAbilityModifier(scores.charisma);
  const proficiencyBonus = computeDnd5eProficiencyBonus(level);

  const defense =
    typeof sheet.armor === 'number' && Number.isFinite(sheet.armor) && sheet.armor >= 1
      ? Math.trunc(sheet.armor)
      : 10 + dexMod;

  const initiativeBonus =
    typeof sheet.initiativeBonus === 'number' && Number.isFinite(sheet.initiativeBonus)
      ? Math.trunc(sheet.initiativeBonus)
      : dexMod;

  const maxHp =
    typeof sheet.maxHp === 'number' && Number.isFinite(sheet.maxHp) && sheet.maxHp >= 1
      ? Math.trunc(sheet.maxHp)
      : Math.max(1, 8 + conMod + (level - 1) * Math.max(1, 5 + conMod));

  const carryCapacity = Math.max(0, scores.strength * 15);
  const skillsRecord = isPlainRecord(sheet.skills) ? sheet.skills : undefined;
  const perceptionBonus =
    typeof skillsRecord?.perception === 'number' && Number.isInteger(skillsRecord.perception)
      ? skillsRecord.perception
      : wisMod;
  const passivePerception = computeDnd5ePassiveScore(perceptionBonus);

  return {
    maxHp,
    initiativeBonus,
    defense,
    carryCapacity,
    extra: Object.freeze({
      proficiencyBonus,
      passivePerception,
      strMod,
      dexMod,
      conMod,
      intMod,
      wisMod,
      chaMod,
    }),
  };
}

function computeDnd5eInitiativeBonus(sheet: CharacterSheetData): number {
  if (typeof sheet.initiativeBonus === 'number' && Number.isFinite(sheet.initiativeBonus)) {
    return Math.trunc(sheet.initiativeBonus);
  }
  const scores = extractAbilityScores(sheet);
  return computeDnd5eAbilityModifier(scores.dexterity);
}

function resolveDnd5eInitiativeTotal(natural: number, bonus: number): number {
  const safeNatural = Number.isFinite(natural) ? Math.floor(natural) : 1;
  const safeBonus = Number.isFinite(bonus) ? Math.floor(bonus) : 0;
  const n = Math.max(1, Math.min(20, safeNatural));
  const b = Math.max(-10, Math.min(40, safeBonus));
  return n + b;
}

function resolveDnd5ePcInitiativeBonus(input: PcInitiativeBonusInput): number {
  const safePerception = Number.isFinite(input.perception) ? Math.floor(input.perception) : 0;
  const safeBonus = Number.isFinite(input.awarenessRank) ? Math.floor(input.awarenessRank) : 0;
  return safePerception + safeBonus;
}

function applyDnd5eDamage(input: DamageApplicationInput): DamageApplicationResult {
  const previousHp = Math.max(0, Math.trunc(input.currentHp));
  const rawDamage = Math.max(0, Math.trunc(input.amount));
  // D&D 5e AC prevents hits; it does not subtract flat damage on hit.
  const mitigatedDamage = 0;
  const appliedDamage = rawDamage;
  const remainingHp = Math.max(0, previousHp - appliedDamage);
  const unconscious = remainingHp === 0;

  const existing = Array.isArray(input.existingConditions) ? [...input.existingConditions] : [];
  const addedConditions: string[] = [];

  if (unconscious && !existing.includes('unconscious')) {
    existing.push('unconscious');
    addedConditions.push('unconscious');
  }

  return {
    previousHp,
    remainingHp,
    rawDamage,
    mitigatedDamage,
    appliedDamage,
    unconscious,
    conditions: existing,
    addedConditions,
  };
}

export function getAllDnd5eCatalogRows(): readonly WithDnd5eProvenance[] {
  return Object.freeze([
    ...DND5E_ABILITIES,
    ...DND5E_PROFICIENCY_BONUS_TABLE,
    ...DND5E_SKILLS,
    ...DND5E_SAVING_THROWS,
    ...DND5E_ACTION_SLOTS,
    ...DND5E_CONDITIONS,
  ]);
}

export const DND_5E_SRD_52_RULESET: RulesetPackage = Object.freeze({
  key: 'dnd-5.5e',
  label: OFFICIAL_RULESET_DISPLAY_NAMES['dnd-5.5e'],
  version: SRD_5_2_VERSION,
  license: SRD_5_2_LICENSE,
  description: 'D&D 5e core ruleset built exclusively from SRD 5.2.1 under CC-BY-4.0.',
  dice: Object.freeze({
    rollFormula(formula: string, rng?: RngFunction) {
      return rollDiceFormula(formula, { rng: rng ?? createCryptoRng() });
    },
    resolveCheck(input: CheckInput, rng?: RngFunction): CheckResult {
      const mode: CheckRollMode = input.mode ?? 'normal';
      const modifier = (input.modifier ?? 0) + (input.bonus ?? 0);
      const formula = input.formula ?? '1d20';
      const roll = rollDiceFormula(formula, {
        rng: rng ?? createCryptoRng(),
        modifier,
        mode: mapCheckModeToDiceMode(mode),
      });

      const hasTarget = typeof input.target === 'number' && Number.isFinite(input.target);
      const target = hasTarget ? (input.target as number) : null;
      const margin = target !== null ? roll.total - target : null;
      // SRD 5.2.1: Checks resolved through RulesetDiceApi.resolveCheck never crit.
      const grade =
        target !== null ? resolveDnd5eProbeGrade(roll.total, target, roll.natural) : null;
      const succeeded = target !== null ? roll.total >= target : null;

      return {
        label: input.label,
        roll,
        mode,
        modifier: roll.modifier,
        total: roll.total,
        natural: roll.natural,
        target,
        margin,
        succeeded,
        grade,
        isCriticalSuccess: false,
        isCriticalFailure: false,
      };
    },
    isProbeMode: isDnd5eProbeMode,
    isProbeGrade: isDnd5eProbeGrade,
    probeFlatBonus: computeDnd5eProbeFlatBonus,
    resolveSheetProbeProfile: resolveDnd5eSheetProbeProfile,
    resolveProbeGrade: resolveDnd5eProbeGrade,
    resolveProbeFromDice: resolveDnd5eProbeFromDice,
    rollProbe: rollDnd5eProbe,
    pickBetterProbeOutcome: pickBetterDnd5eProbeOutcome,
    applyDriveReroll: applyDnd5eDriveReroll,
  }),
  character: Object.freeze({
    sections: DND5E_CHARACTER_SECTIONS,
    skills: DND5E_RULESET_SKILLS,
    isSkillKey: isDnd5eSkillKey,
    getSkill(key: string): RulesetSkillSpec | undefined {
      return DND5E_RULESET_SKILLS_BY_KEY.get(key);
    },
    validate: validateDnd5eCharacter,
    derive: deriveDnd5eCharacter,
  }),
  combat: Object.freeze({
    initiativeBonus: computeDnd5eInitiativeBonus,
    resolveInitiativeTotal: resolveDnd5eInitiativeTotal,
    resolvePcInitiativeBonus: resolveDnd5ePcInitiativeBonus,
    actionSlots: DND5E_ACTION_SLOTS,
    conditions: DND5E_CONDITIONS,
    applyDamage: applyDnd5eDamage,
  }),
});
