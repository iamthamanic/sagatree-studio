/**
 * D&D 5e (SRD 5.2.1) Abilities, Modifiers & Proficiency Bonus (#1367).
 * Location: src/domains/rules/dnd5e/abilities.ts
 *
 * Pure erasable TypeScript; loaded identically by Node Host (--experimental-strip-types) and Vite.
 * Every data row carries CC-BY-4.0 SRD 5.2.1 provenance.
 */
import {
  createSrd52Provenance,
  type WithDnd5eProvenance,
} from './provenance.ts';

export const DND5E_ABILITY_KEYS = Object.freeze([
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'wisdom',
  'charisma',
] as const);

export type Dnd5eAbilityKey = (typeof DND5E_ABILITY_KEYS)[number];
type AbilityId = Dnd5eAbilityKey;

export interface Dnd5eAbilitySpec extends WithDnd5eProvenance {
  readonly key: AbilityId;
  readonly abbreviation: 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';
  readonly label: string;
  readonly labelDe: string;
}

export interface Dnd5eProficiencyBonusRow extends WithDnd5eProvenance {
  readonly level: number;
  readonly bonus: number;
}

export const DND5E_MIN_ABILITY_SCORE = 1 as const;
export const DND5E_MAX_ABILITY_SCORE = 30 as const;
export const DND5E_MIN_LEVEL = 1 as const;
export const DND5E_MAX_LEVEL = 20 as const;

const ABILITIES_PROVENANCE = createSrd52Provenance({
  section: 'Playing the Game — The Six Abilities',
});

const PROFICIENCY_PROVENANCE = createSrd52Provenance({
  section: 'Playing the Game — Proficiency Bonus',
});

export const DND5E_ABILITIES: readonly Dnd5eAbilitySpec[] = Object.freeze([
  Object.freeze({
    key: 'strength',
    abbreviation: 'STR',
    label: 'Strength',
    labelDe: 'Stärke',
    provenance: ABILITIES_PROVENANCE,
  }),
  Object.freeze({
    key: 'dexterity',
    abbreviation: 'DEX',
    label: 'Dexterity',
    labelDe: 'Geschicklichkeit',
    provenance: ABILITIES_PROVENANCE,
  }),
  Object.freeze({
    key: 'constitution',
    abbreviation: 'CON',
    label: 'Constitution',
    labelDe: 'Konstitution',
    provenance: ABILITIES_PROVENANCE,
  }),
  Object.freeze({
    key: 'intelligence',
    abbreviation: 'INT',
    label: 'Intelligence',
    labelDe: 'Intelligenz',
    provenance: ABILITIES_PROVENANCE,
  }),
  Object.freeze({
    key: 'wisdom',
    abbreviation: 'WIS',
    label: 'Wisdom',
    labelDe: 'Weisheit',
    provenance: ABILITIES_PROVENANCE,
  }),
  Object.freeze({
    key: 'charisma',
    abbreviation: 'CHA',
    label: 'Charisma',
    labelDe: 'Charisma',
    provenance: ABILITIES_PROVENANCE,
  }),
]);

const ABILITIES_BY_KEY: ReadonlyMap<string, Dnd5eAbilitySpec> = new Map(
  DND5E_ABILITIES.map((ability) => [ability.key, ability]),
);

export function isDnd5eAbilityKey(value: string): value is Dnd5eAbilityKey {
  return ABILITIES_BY_KEY.has(value);
}

export function getDnd5eAbility(key: string): Dnd5eAbilitySpec | undefined {
  return ABILITIES_BY_KEY.get(key);
}

/**
 * SRD 5.2.1 ability modifier formula: `floor((score - 10) / 2)`.
 * Examples: 1 -> -5, 8 -> -1, 10 -> 0, 11 -> 0, 15 -> +2, 20 -> +5, 30 -> +10.
 */
export function computeDnd5eAbilityModifier(score: number): number {
  if (typeof score !== 'number' || !Number.isInteger(score)) {
    throw new RangeError(
      `D&D 5e ability score must be a finite integer (got ${String(score)}).`,
    );
  }
  return Math.floor((score - 10) / 2);
}

/**
 * SRD 5.2.1 proficiency bonus by character level (1–20):
 * 1–4: +2, 5–8: +3, 9–12: +4, 13–16: +5, 17–20: +6.
 */
export function computeDnd5eProficiencyBonus(level: number): number {
  if (
    typeof level !== 'number' ||
    !Number.isInteger(level) ||
    level < DND5E_MIN_LEVEL ||
    level > DND5E_MAX_LEVEL
  ) {
    throw new RangeError(
      `D&D 5e character level must be an integer between ${DND5E_MIN_LEVEL} and ${DND5E_MAX_LEVEL} (got ${String(level)}).`,
    );
  }
  return Math.floor((level - 1) / 4) + 2;
}

export const DND5E_PROFICIENCY_BONUS_TABLE: readonly Dnd5eProficiencyBonusRow[] = Object.freeze(
  Array.from({ length: DND5E_MAX_LEVEL }, (_, index) => {
    const level = index + 1;
    return Object.freeze({
      level,
      bonus: computeDnd5eProficiencyBonus(level),
      provenance: PROFICIENCY_PROVENANCE,
    });
  }),
);
