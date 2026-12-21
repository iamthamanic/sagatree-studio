/**
 * SagaTree Core RulesetPackage — Default built-in ruleset implementation (#1354).
 * Location: src/domains/rules/kernel/sagatree-core.ts
 *
 * Delegates derived-stat and initiative calculations directly to the canonical
 * SagaTree single source of truth under src/domains/rules/sagatree/ via explicit
 * .ts imports so Node Host (--experimental-strip-types) and Vite share one exact implementation.
 */
import {
  createEmptySagaTreeSkillRanks,
  type SagaTreeAttributeKey,
  type SagaTreeSkillKey,
} from '../sagatree/character-creation/index.ts';
import {
  computeSagaTreeDerivedStatNumbers,
  computeSagaTreeExperienceBonus,
  computeSagaTreeInitiativeBonus as computeCanonicalInitiativeBonus,
  type CanonicalAttributeNumbers,
  type CanonicalSkillRankNumbers,
} from '../sagatree/derived-stats/core-formulas.ts';
import { rollDiceFormula } from './dice.ts';
import { createCryptoRng } from './rng.ts';
import type {
  CharacterDerivedValues,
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
  DiceRollMode,
  RngFunction,
  RulesetPackage,
} from './types.ts';

const PROBE_CRITICAL_MARGIN = 10;

const SAGATREE_CORE_SECTIONS: readonly CharacterSectionSpec[] = Object.freeze([
  {
    id: 'identity',
    label: 'Identität',
    order: 1,
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'level', label: 'Stufe', type: 'number', min: 1, max: 20 },
    ],
  },
  {
    id: 'attributes',
    label: 'Attribute',
    order: 2,
    fields: [
      { key: 'attributes', label: 'Kernattribute', type: 'record', required: true },
    ],
  },
  {
    id: 'skills',
    label: 'Fertigkeiten',
    order: 3,
    fields: [
      { key: 'skills', label: 'Fertigkeitswerte', type: 'record' },
    ],
  },
  {
    id: 'vitals',
    label: 'Vitalität & Schutz',
    order: 4,
    fields: [
      { key: 'hp', label: 'Trefferpunkte', type: 'number', min: 0 },
      { key: 'maxHp', label: 'Max. Trefferpunkte', type: 'number', min: 1 },
      { key: 'armor', label: 'Rüstung', type: 'number', min: 0 },
    ],
  },
]);

const SAGATREE_CORE_ACTION_SLOTS: readonly CombatActionSlot[] = Object.freeze([
  { id: 'action', label: 'Hauptaktion', perTurn: 1 },
  { id: 'bonus', label: 'Nebenaktion', perTurn: 1 },
  { id: 'reaction', label: 'Reaktion', perTurn: 1 },
  { id: 'movement', label: 'Bewegung', perTurn: 1 },
]);

const SAGATREE_CORE_CONDITIONS: readonly CombatConditionSpec[] = Object.freeze([
  { id: 'prone', label: 'Liegend', description: 'Eingeschränkte Bewegung; Nahkampfangriffe gegen das Ziel sind begünstigt.' },
  { id: 'stunned', label: 'Betäubt', description: 'Kann keine Haupt- oder Nebenaktionen ausführen.' },
  { id: 'unconscious', label: 'Bewusstlos', description: 'Handlungsunfähig bei 0 Trefferpunkten.' },
  { id: 'poisoned', label: 'Vergiftet', description: 'Nachteil auf körperliche Proben.' },
  { id: 'blinded', label: 'Geblendet', description: 'Nachteil auf sichtabhängige Proben und Angriffe.' },
  { id: 'restrained', label: 'Fixiert', description: 'Bewegung auf 0 reduziert.' },
]);

const ATTRIBUTE_ALIASES: Readonly<Record<SagaTreeAttributeKey, readonly string[]>> = Object.freeze({
  strength: ['strength', 'staerke', 'kraft'],
  dexterity: ['dexterity', 'geschicklichkeit', 'geschick', 'agility'],
  endurance: ['endurance', 'ausdauer', 'konstitution', 'constitution', 'vitality'],
  mind: ['mind', 'verstand', 'intelligenz'],
  perception: ['perception', 'wahrnehmung'],
  charisma: ['charisma', 'ausstrahlung'],
});

function mapCheckModeToDiceMode(mode: CheckRollMode): DiceRollMode {
  if (mode === 'advantage') return 'adv';
  if (mode === 'disadvantage') return 'dis';
  return 'normal';
}

function resolveCheckGrade(total: number, target: number, natural: number | null): CheckGrade {
  const margin = total - target;
  let grade: CheckGrade;
  if (margin >= PROBE_CRITICAL_MARGIN) grade = 'crit-success';
  else if (margin >= 0) grade = 'success';
  else if (margin <= -PROBE_CRITICAL_MARGIN) grade = 'crit-failure';
  else grade = 'failure';

  if (natural === 20 && grade !== 'crit-success') {
    if (grade === 'crit-failure') grade = 'failure';
    else if (grade === 'failure') grade = 'success';
    else grade = 'crit-success';
  } else if (natural === 1 && grade !== 'crit-failure') {
    if (grade === 'crit-success') grade = 'success';
    else if (grade === 'success') grade = 'failure';
    else grade = 'crit-failure';
  }
  return grade;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNumericFromRecord(
  record: Readonly<Record<string, unknown>> | undefined,
  keys: readonly string[],
  fallback: number,
): number {
  if (!record) return fallback;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return fallback;
}

function normalizeLevel(level: unknown): number {
  if (typeof level === 'number' && Number.isFinite(level)) {
    return Math.min(20, Math.max(1, Math.round(level)));
  }
  return 1;
}

function extractCanonicalAttributes(sheet: CharacterSheetData): CanonicalAttributeNumbers {
  const raw = isPlainRecord(sheet.attributes) ? sheet.attributes : undefined;
  return {
    strength: readNumericFromRecord(raw, ATTRIBUTE_ALIASES.strength, 0),
    dexterity: readNumericFromRecord(raw, ATTRIBUTE_ALIASES.dexterity, 0),
    endurance: readNumericFromRecord(raw, ATTRIBUTE_ALIASES.endurance, 0),
    mind: readNumericFromRecord(raw, ATTRIBUTE_ALIASES.mind, 0),
    perception: readNumericFromRecord(raw, ATTRIBUTE_ALIASES.perception, 0),
    charisma: readNumericFromRecord(raw, ATTRIBUTE_ALIASES.charisma, 0),
  };
}

function extractCanonicalSkillRanks(sheet: CharacterSheetData): CanonicalSkillRankNumbers {
  const ranks = createEmptySagaTreeSkillRanks();
  if (!isPlainRecord(sheet.skills)) {
    return ranks;
  }
  const skillKeys = Object.keys(ranks) as SagaTreeSkillKey[];
  for (const key of skillKeys) {
    const value = sheet.skills[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      ranks[key] = Math.max(0, Math.trunc(value));
    }
  }
  return ranks;
}

function validateSagaTreeCharacter(sheet: CharacterSheetData): CharacterValidationResult {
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
    if (!Number.isInteger(sheet.level) || sheet.level < 1 || sheet.level > 20) {
      issues.push({
        path: 'level',
        code: 'invalid_level',
        message: 'Character level must be an integer between 1 and 20.',
        severity: 'error',
      });
    }
  }

  if (!isPlainRecord(sheet.attributes) || Object.keys(sheet.attributes).length === 0) {
    issues.push({
      path: 'attributes',
      code: 'missing_attributes',
      message: 'Character attributes record is required and must contain at least one attribute.',
      severity: 'error',
    });
  } else {
    for (const [attrKey, attrValue] of Object.entries(sheet.attributes)) {
      if (typeof attrValue !== 'number' || !Number.isFinite(attrValue) || attrValue < -10 || attrValue > 30) {
        issues.push({
          path: `attributes.${attrKey}`,
          code: 'invalid_attribute',
          message: `Attribute "${attrKey}" must be a finite number between -10 and 30.`,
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

  if (sheet.maxHp !== undefined && (typeof sheet.maxHp !== 'number' || !Number.isFinite(sheet.maxHp) || sheet.maxHp < 1)) {
    issues.push({
      path: 'maxHp',
      code: 'invalid_max_hp',
      message: 'Max HP must be at least 1.',
      severity: 'error',
    });
  }

  if (sheet.armor !== undefined && (typeof sheet.armor !== 'number' || !Number.isFinite(sheet.armor) || sheet.armor < 0)) {
    issues.push({
      path: 'armor',
      code: 'invalid_armor',
      message: 'Armor must be a non-negative finite number.',
      severity: 'error',
    });
  }

  return {
    valid: issues.every((issue) => issue.severity !== 'error'),
    issues,
  };
}

function computeSagaTreeInitiativeBonus(sheet: CharacterSheetData): number {
  if (typeof sheet.initiativeBonus === 'number' && Number.isFinite(sheet.initiativeBonus)) {
    return Math.trunc(sheet.initiativeBonus);
  }
  const level = normalizeLevel(sheet.level);
  const attributes = extractCanonicalAttributes(sheet);
  const skills = extractCanonicalSkillRanks(sheet);
  return computeCanonicalInitiativeBonus({
    perception: attributes.perception,
    awareness: skills.awareness,
    level,
  });
}

function deriveSagaTreeCharacter(sheet: CharacterSheetData): CharacterDerivedValues {
  const level = normalizeLevel(sheet.level);
  const experienceBonus = computeSagaTreeExperienceBonus(level);
  const attributes = extractCanonicalAttributes(sheet);
  const finalSkillRanks = extractCanonicalSkillRanks(sheet);
  const overloaded = sheet.overloaded === true;

  const canonical = computeSagaTreeDerivedStatNumbers({
    attributes,
    finalSkillRanks,
    experienceBonus,
    level,
    overloaded,
  });

  const maxHp =
    typeof sheet.maxHp === 'number' && Number.isFinite(sheet.maxHp) && sheet.maxHp >= 1
      ? Math.trunc(sheet.maxHp)
      : canonical.health;

  const initiativeBonus =
    typeof sheet.initiativeBonus === 'number' && Number.isFinite(sheet.initiativeBonus)
      ? Math.trunc(sheet.initiativeBonus)
      : canonical.initiativeBonus;

  return {
    maxHp,
    initiativeBonus,
    defense: canonical.defense,
    carryCapacity: canonical.carryCapacity,
    extra: Object.freeze({
      experienceBonus,
      movement: canonical.movement,
      bodyResistance: canonical.bodyResistance,
      reflexResistance: canonical.reflexResistance,
      mindResistance: canonical.mindResistance,
      maneuverResistance: canonical.maneuverResistance,
      recovery: canonical.recovery,
    }),
  };
}

function applySagaTreeDamage(input: DamageApplicationInput): DamageApplicationResult {
  const previousHp = Math.max(0, Math.trunc(input.currentHp));
  const rawDamage = Math.max(0, Math.trunc(input.amount));
  const armor = input.ignoreArmor ? 0 : Math.max(0, Math.trunc(input.armor ?? 0));
  const mitigatedDamage = Math.min(rawDamage, armor);
  const appliedDamage = Math.max(0, rawDamage - mitigatedDamage);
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

export const SAGATREE_CORE_RULESET: RulesetPackage = Object.freeze({
  key: 'sagatree-core',
  label: 'SagaTree Core',
  version: '1.0.0',
  license: 'AGPL-3.0-only',
  description: 'SagaTree native tabletop ruleset kernel package.',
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
      const grade = target !== null ? resolveCheckGrade(roll.total, target, roll.natural) : null;
      const succeeded =
        grade !== null ? grade === 'success' || grade === 'crit-success' : null;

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
        isCriticalSuccess: grade !== null ? grade === 'crit-success' : roll.isCriticalSuccess,
        isCriticalFailure: grade !== null ? grade === 'crit-failure' : roll.isCriticalFailure,
      };
    },
  }),
  character: Object.freeze({
    sections: SAGATREE_CORE_SECTIONS,
    validate: validateSagaTreeCharacter,
    derive: deriveSagaTreeCharacter,
  }),
  combat: Object.freeze({
    initiativeBonus: computeSagaTreeInitiativeBonus,
    actionSlots: SAGATREE_CORE_ACTION_SLOTS,
    conditions: SAGATREE_CORE_CONDITIONS,
    applyDamage: applySagaTreeDamage,
  }),
});
