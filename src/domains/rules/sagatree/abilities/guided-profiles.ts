/**
 * Canonical SagaTree Core §11.2 ability rank tiers and §11.4 Archetype × Essence profiles.
 * Location: src/domains/rules/sagatree/abilities/guided-profiles.ts
 *
 * Pure TypeScript (erasable syntax, zero React/HTTP/Node imports).
 */
import type { SagaTreeAbilityRank, SagaTreeAbilitySourceKey } from './types.ts';

export type SagaTreeAbilityArchetypeKey = 'fighter' | 'thinker' | 'healer' | 'rebel' | 'diplomat';
export type SagaTreeAbilityEssenceKey =
  | 'physical'
  | 'mental'
  | 'spiritual'
  | 'bound'
  | 'technological';

export interface SagaTreeAbilityRankTierMeta {
  readonly rank: SagaTreeAbilityRank;
  readonly roman: 'I' | 'II' | 'III' | 'IV' | 'V';
  readonly nameDe: string;
  readonly nameEn: string;
  readonly minimumLevel: number;
  readonly minimumLowerSourceAbilities: number;
}

/** Exact §11.2 (`stc-11-2`) ability rank progression and prerequisite rules. */
export const SAGATREE_ABILITY_RANK_TIERS: readonly SagaTreeAbilityRankTierMeta[] = Object.freeze([
  { rank: 1, roman: 'I', nameDe: 'Novize', nameEn: 'Novice', minimumLevel: 1, minimumLowerSourceAbilities: 0 },
  { rank: 2, roman: 'II', nameDe: 'Spezialist', nameEn: 'Specialist', minimumLevel: 5, minimumLowerSourceAbilities: 0 },
  { rank: 3, roman: 'III', nameDe: 'Experte', nameEn: 'Expert', minimumLevel: 9, minimumLowerSourceAbilities: 2 },
  { rank: 4, roman: 'IV', nameDe: 'Meister', nameEn: 'Master', minimumLevel: 13, minimumLowerSourceAbilities: 3 },
  { rank: 5, roman: 'V', nameDe: 'Legende', nameEn: 'Legend', minimumLevel: 17, minimumLowerSourceAbilities: 4 },
]);

export function getAbilityRankTierMeta(rank: number): SagaTreeAbilityRankTierMeta {
  const clamped = Math.min(5, Math.max(1, Math.round(rank))) as SagaTreeAbilityRank;
  return SAGATREE_ABILITY_RANK_TIERS[clamped - 1];
}

export interface SagaTreeGuidedCombination {
  readonly archetype: SagaTreeAbilityArchetypeKey;
  readonly essence: SagaTreeAbilityEssenceKey;
  readonly titleDe: string;
  readonly titleEn: string;
}

/** All 25 official §11.4 (`stc-11-4`) Archetype × Essence guided combination titles. */
export const SAGATREE_GUIDED_COMBINATIONS: readonly SagaTreeGuidedCombination[] = Object.freeze([
  // Kämpfer / Fighter
  { archetype: 'fighter', essence: 'physical', titleDe: 'Übermenschlicher Krieger', titleEn: 'Superhuman Warrior' },
  { archetype: 'fighter', essence: 'mental', titleDe: 'Psionischer Duellant', titleEn: 'Psionic Duelist' },
  { archetype: 'fighter', essence: 'spiritual', titleDe: 'Heiliger Wächter', titleEn: 'Sacred Guardian' },
  { archetype: 'fighter', essence: 'bound', titleDe: 'Paktchampion', titleEn: 'Pact Champion' },
  { archetype: 'fighter', essence: 'technological', titleDe: 'Kampfanzug-/Waffenspezialist', titleEn: 'Battlesuit & Weapons Specialist' },
  // Denker / Thinker
  { archetype: 'thinker', essence: 'physical', titleDe: 'Biologischer Taktiker', titleEn: 'Biological Tactician' },
  { archetype: 'thinker', essence: 'mental', titleDe: 'Psion / Analyst', titleEn: 'Psion / Analyst' },
  { archetype: 'thinker', essence: 'spiritual', titleDe: 'Seher', titleEn: 'Seer' },
  { archetype: 'thinker', essence: 'bound', titleDe: 'Okkulter Forscher', titleEn: 'Occult Researcher' },
  { archetype: 'thinker', essence: 'technological', titleDe: 'Ingenieur / Hacker', titleEn: 'Engineer / Hacker' },
  // Heiler / Healer
  { archetype: 'healer', essence: 'physical', titleDe: 'Feldmediziner / Biomant', titleEn: 'Field Medic / Biomancer' },
  { archetype: 'healer', essence: 'mental', titleDe: 'Mentaler Heiler', titleEn: 'Mental Healer' },
  { archetype: 'healer', essence: 'spiritual', titleDe: 'Priester / Schamane', titleEn: 'Priest / Shaman' },
  { archetype: 'healer', essence: 'bound', titleDe: 'Lebensbinder', titleEn: 'Lifebinder' },
  { archetype: 'healer', essence: 'technological', titleDe: 'Cybermediziner', titleEn: 'Cybermedic' },
  // Rebell / Rebel
  { archetype: 'rebel', essence: 'physical', titleDe: 'Akrobat / Mutant', titleEn: 'Acrobat / Mutant' },
  { archetype: 'rebel', essence: 'mental', titleDe: 'Illusionist / Infiltrator', titleEn: 'Illusionist / Infiltrator' },
  { archetype: 'rebel', essence: 'spiritual', titleDe: 'Trickster', titleEn: 'Trickster' },
  { archetype: 'rebel', essence: 'bound', titleDe: 'Gebundener Außenseiter', titleEn: 'Bound Outsider' },
  { archetype: 'rebel', essence: 'technological', titleDe: 'Saboteur / Hacker', titleEn: 'Saboteur / Hacker' },
  // Diplomat
  { archetype: 'diplomat', essence: 'physical', titleDe: 'Charismatischer Feldführer', titleEn: 'Charismatic Field Leader' },
  { archetype: 'diplomat', essence: 'mental', titleDe: 'Telepath', titleEn: 'Telepath' },
  { archetype: 'diplomat', essence: 'spiritual', titleDe: 'Spiritueller Sprecher', titleEn: 'Spiritual Speaker' },
  { archetype: 'diplomat', essence: 'bound', titleDe: 'Gesandter', titleEn: 'Envoy' },
  { archetype: 'diplomat', essence: 'technological', titleDe: 'Netzwerk-/Informationsführer', titleEn: 'Network & Information Leader' },
]);

export const SAGATREE_ARCHETYPE_SOURCE_KEYS: readonly SagaTreeAbilityArchetypeKey[] = Object.freeze([
  'fighter',
  'thinker',
  'healer',
  'rebel',
  'diplomat',
]);

export const SAGATREE_ESSENCE_SOURCE_KEYS: readonly SagaTreeAbilityEssenceKey[] = Object.freeze([
  'physical',
  'mental',
  'spiritual',
  'bound',
  'technological',
]);

const ARCHETYPE_NORMALIZE_MAP: Readonly<Record<string, SagaTreeAbilityArchetypeKey>> = Object.freeze({
  fighter: 'fighter',
  kämpfer: 'fighter',
  thinker: 'thinker',
  denker: 'thinker',
  healer: 'healer',
  heiler: 'healer',
  rebel: 'rebel',
  rebell: 'rebel',
  diplomat: 'diplomat',
});

const ESSENCE_NORMALIZE_MAP: Readonly<Record<string, SagaTreeAbilityEssenceKey>> = Object.freeze({
  physical: 'physical',
  körperlich: 'physical',
  mental: 'mental',
  spiritual: 'spiritual',
  spirituell: 'spiritual',
  bound: 'bound',
  gebunden: 'bound',
  technological: 'technological',
  technologisch: 'technological',
});

export function normalizeAbilityArchetypeKey(
  raw?: string | null,
): SagaTreeAbilityArchetypeKey | undefined {
  if (!raw) return undefined;
  return ARCHETYPE_NORMALIZE_MAP[raw.trim().toLowerCase()];
}

export function normalizeAbilityEssenceKey(
  raw?: string | null,
): SagaTreeAbilityEssenceKey | undefined {
  if (!raw) return undefined;
  return ESSENCE_NORMALIZE_MAP[raw.trim().toLowerCase()];
}

export function normalizeAbilitySourceKey(
  raw?: string | null,
): SagaTreeAbilitySourceKey | undefined {
  return normalizeAbilityArchetypeKey(raw) ?? normalizeAbilityEssenceKey(raw);
}

export function getGuidedProfileCombination(
  archetype?: string | null,
  essence?: string | null,
): SagaTreeGuidedCombination | undefined {
  const arch = normalizeAbilityArchetypeKey(archetype);
  const ess = normalizeAbilityEssenceKey(essence);
  if (!arch || !ess) return undefined;
  return SAGATREE_GUIDED_COMBINATIONS.find(
    (combo) => combo.archetype === arch && combo.essence === ess,
  );
}
