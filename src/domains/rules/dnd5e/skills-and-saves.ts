/**
 * D&D 5e (SRD 5.2.1) Skills & Saving Throws (#1367).
 * Location: src/domains/rules/dnd5e/skills-and-saves.ts
 *
 * Pure erasable TypeScript; every data row carries CC-BY-4.0 SRD 5.2.1 provenance.
 */
import type { CheckRollMode } from '../kernel/types.ts';
import {
  DND5E_ABILITIES,
  computeDnd5eAbilityModifier,
  computeDnd5eProficiencyBonus,
  type Dnd5eAbilityKey,
} from './abilities.ts';
import {
  createSrd52Provenance,
  type WithDnd5eProvenance,
} from './provenance.ts';

export const DND5E_SKILL_KEYS = Object.freeze([
  'acrobatics',
  'animal_handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight_of_hand',
  'stealth',
  'survival',
] as const);

export type Dnd5eSkillKey = (typeof DND5E_SKILL_KEYS)[number];

export type Dnd5eProficiencyTier = 'none' | 'half' | 'proficient' | 'expertise';

export interface Dnd5eSkillDefinition extends WithDnd5eProvenance {
  readonly key: Dnd5eSkillKey;
  readonly label: string;
  readonly labelDe: string;
  readonly attribute: Dnd5eAbilityKey;
}

type AbilityId = Dnd5eAbilityKey;

export interface Dnd5eSavingThrowDefinition extends WithDnd5eProvenance {
  readonly key: AbilityId;
  readonly ability: AbilityId;
  readonly label: string;
  readonly labelDe: string;
}

export interface Dnd5eSkillModifierInput {
  readonly abilityScore: number;
  readonly level: number;
  readonly proficiency?: Dnd5eProficiencyTier;
  readonly miscBonus?: number;
}

export interface Dnd5eSavingThrowModifierInput {
  readonly abilityScore: number;
  readonly level: number;
  readonly proficient?: boolean;
  readonly proficiency?: Dnd5eProficiencyTier;
  readonly miscBonus?: number;
}

const SKILLS_PROVENANCE = createSrd52Provenance({
  section: 'Playing the Game — Skills',
});

const SAVES_PROVENANCE = createSrd52Provenance({
  section: 'Playing the Game — Saving Throws',
});

export const DND5E_SKILLS: readonly Dnd5eSkillDefinition[] = Object.freeze([
  Object.freeze({
    key: 'acrobatics',
    label: 'Acrobatics',
    labelDe: 'Akrobatik',
    attribute: 'dexterity',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'animal_handling',
    label: 'Animal Handling',
    labelDe: 'Mit Tieren umgehen',
    attribute: 'wisdom',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'arcana',
    label: 'Arcana',
    labelDe: 'Arkane Kunde',
    attribute: 'intelligence',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'athletics',
    label: 'Athletics',
    labelDe: 'Athletik',
    attribute: 'strength',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'deception',
    label: 'Deception',
    labelDe: 'Täuschen',
    attribute: 'charisma',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'history',
    label: 'History',
    labelDe: 'Geschichte',
    attribute: 'intelligence',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'insight',
    label: 'Insight',
    labelDe: 'Motiv erkennen',
    attribute: 'wisdom',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'intimidation',
    label: 'Intimidation',
    labelDe: 'Einschüchtern',
    attribute: 'charisma',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'investigation',
    label: 'Investigation',
    labelDe: 'Nachforschungen',
    attribute: 'intelligence',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'medicine',
    label: 'Medicine',
    labelDe: 'Heilkunde',
    attribute: 'wisdom',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'nature',
    label: 'Nature',
    labelDe: 'Naturkunde',
    attribute: 'intelligence',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'perception',
    label: 'Perception',
    labelDe: 'Wahrnehmung',
    attribute: 'wisdom',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'performance',
    label: 'Performance',
    labelDe: 'Auftreten',
    attribute: 'charisma',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'persuasion',
    label: 'Persuasion',
    labelDe: 'Überzeugen',
    attribute: 'charisma',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'religion',
    label: 'Religion',
    labelDe: 'Religion',
    attribute: 'intelligence',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'sleight_of_hand',
    label: 'Sleight of Hand',
    labelDe: 'Fingerfertigkeit',
    attribute: 'dexterity',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'stealth',
    label: 'Stealth',
    labelDe: 'Heimlichkeit',
    attribute: 'dexterity',
    provenance: SKILLS_PROVENANCE,
  }),
  Object.freeze({
    key: 'survival',
    label: 'Survival',
    labelDe: 'Überlebenskunst',
    attribute: 'wisdom',
    provenance: SKILLS_PROVENANCE,
  }),
]);

export const DND5E_SAVING_THROWS: readonly Dnd5eSavingThrowDefinition[] = Object.freeze(
  DND5E_ABILITIES.map((ability) =>
    Object.freeze({
      key: ability.key,
      ability: ability.key,
      label: `${ability.label} Saving Throw`,
      labelDe: `${ability.labelDe}-Rettungswurf`,
      provenance: SAVES_PROVENANCE,
    }),
  ),
);

const SKILLS_BY_KEY: ReadonlyMap<string, Dnd5eSkillDefinition> = new Map(
  DND5E_SKILLS.map((skill) => [skill.key, skill]),
);

const SAVES_BY_KEY: ReadonlyMap<string, Dnd5eSavingThrowDefinition> = new Map(
  DND5E_SAVING_THROWS.map((save) => [save.key, save]),
);

export function isDnd5eSkillKey(value: string): value is Dnd5eSkillKey {
  return SKILLS_BY_KEY.has(value);
}

export function getDnd5eSkill(key: string): Dnd5eSkillDefinition | undefined {
  return SKILLS_BY_KEY.get(key);
}

export function getDnd5eSavingThrow(key: string): Dnd5eSavingThrowDefinition | undefined {
  return SAVES_BY_KEY.get(key);
}

export function computeDnd5eProficiencyContribution(
  level: number,
  tier: Dnd5eProficiencyTier,
): number {
  const pb = computeDnd5eProficiencyBonus(level);
  if (tier === 'none') return 0;
  if (tier === 'half') return Math.floor(pb / 2);
  if (tier === 'proficient') return pb;
  if (tier === 'expertise') return pb * 2;
  throw new RangeError(`Invalid D&D 5e proficiency tier "${String(tier)}".`);
}

function assertIntegerBonus(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new RangeError(`${label} must be a finite integer (got ${String(value)}).`);
  }
  return value;
}

export function computeDnd5eSkillModifier(input: Dnd5eSkillModifierInput): number {
  const abilityMod = computeDnd5eAbilityModifier(input.abilityScore);
  const profMod = computeDnd5eProficiencyContribution(input.level, input.proficiency ?? 'none');
  const miscBonus = assertIntegerBonus(input.miscBonus ?? 0, 'miscBonus');
  return abilityMod + profMod + miscBonus;
}

export function computeDnd5eSavingThrowModifier(input: Dnd5eSavingThrowModifierInput): number {
  const abilityMod = computeDnd5eAbilityModifier(input.abilityScore);
  const tier: Dnd5eProficiencyTier =
    input.proficiency ?? (input.proficient ? 'proficient' : 'none');
  const profMod = computeDnd5eProficiencyContribution(input.level, tier);
  const miscBonus = assertIntegerBonus(input.miscBonus ?? 0, 'miscBonus');
  return abilityMod + profMod + miscBonus;
}

export function computeDnd5ePassiveScore(
  modifier: number,
  mode: CheckRollMode = 'normal',
): number {
  const safeModifier = assertIntegerBonus(modifier, 'modifier');
  const modeAdjustment = mode === 'advantage' ? 5 : mode === 'disadvantage' ? -5 : 0;
  return 10 + safeModifier + modeAdjustment;
}
