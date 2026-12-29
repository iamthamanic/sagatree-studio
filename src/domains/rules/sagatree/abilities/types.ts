/**
 * types — Pure domain types for the SagaTree Ability Catalog v0.1 (`v0.1-playtest`).
 * Location: src/domains/rules/sagatree/abilities/types.ts
 *
 * No React, HTTP, Three.js, or Host SDK imports.
 */
import type {
  SagaTreeArchetypeKey,
  SagaTreeEssenceKey,
} from '../character-creation';

export const SAGATREE_ABILITY_CATALOG_VERSION = 'v0.1-playtest' as const;

export const SAGATREE_ABILITY_SETTINGS = ['fantasy', 'modern', 'scifi'] as const;
export type SagaTreeAbilitySettingKey = (typeof SAGATREE_ABILITY_SETTINGS)[number];

export type SagaTreeAbilitySourceKey = SagaTreeArchetypeKey | SagaTreeEssenceKey;
export type SagaTreeAbilitySourceType = 'archetype' | 'essence';
export type SagaTreeAbilityRank = 1 | 2 | 3 | 4 | 5;
export type SagaTreeAbilityRomanRank = 'I' | 'II' | 'III' | 'IV' | 'V';
export type SagaTreeAbilityActionType =
  | 'Passiv'
  | 'Reaktion'
  | 'Hauptaktion'
  | 'Bewegung'
  | 'Erkundungsaktion';

export const SAGATREE_ABILITY_PROGRESSION_LEVELS = [
  2, 4, 6, 8, 10, 12, 14, 16, 18, 20,
] as const;
export type SagaTreeAbilityLevelSlot = (typeof SAGATREE_ABILITY_PROGRESSION_LEVELS)[number];

export type SagaTreeAbilityChoicesByLevel = Partial<Record<SagaTreeAbilityLevelSlot, string>>;

export interface SagaTreeAbilityVariantGates {
  magic_min: number;
  technology_min: number;
  advanced_technology?: boolean;
  requires_binding: boolean;
  extraordinary_biology: boolean;
  fiction_approval: boolean;
}

export interface SagaTreeAbilityVariant {
  name: string;
  interpretation: string;
  gates: SagaTreeAbilityVariantGates;
}

export interface SagaTreeAbilityCheck {
  type: 'power' | 'skill' | 'weapon';
  skill?: string;
  attribute?: string;
  resistance?: string;
}

export interface SagaTreeFixedCoreAbility {
  id: string;
  source: SagaTreeArchetypeKey;
  name: string;
  effect: string;
  rank: 1;
  fixed: true;
}

export interface SagaTreeSelectableAbility {
  id: string;
  source: SagaTreeAbilitySourceKey;
  sourceType: SagaTreeAbilitySourceType;
  rank: SagaTreeAbilityRank;
  rankName: string;
  minimumLevel: number;
  minimumLowerSourceAbilities: number;
  name: string;
  kind: string;
  actionType: SagaTreeAbilityActionType;
  trigger: string;
  targetCount: number;
  targetGroup: string;
  range: string | number;
  duration: string;
  limit: string;
  signature: boolean;
  check: SagaTreeAbilityCheck | null;
  checkDescription: string | null;
  effect: string;
  failure: string;
  requirements: readonly string[];
  scaling: string;
  params: Readonly<Record<string, unknown>>;
  variants: Readonly<Record<SagaTreeAbilitySettingKey, SagaTreeAbilityVariant>>;
}

export interface SagaTreeDevelopmentPath {
  id: string;
  name: string;
  setting: SagaTreeAbilitySettingKey;
  archetype: SagaTreeArchetypeKey;
  essence: SagaTreeEssenceKey;
  recommendedSkills: readonly string[];
  focus: string;
  level1EssenceAbilityId: string;
  choicesByLevel: Partial<Record<`${SagaTreeAbilityLevelSlot}`, string>>;
  availablePoolIds: readonly string[];
}

export interface SagaTreeAbilityCatalogRules {
  combat_signature_limit_per_character_per_scene: number;
  shared_successful_catalog_heals_per_target_per_scene: number;
  summon_autonomous_actions: number;
  summon_max_commands_per_scene: number;
  requires_active_weltprofil: boolean;
  no_new_core_essence_skill: boolean;
}

export interface SagaTreeAbilityBuildState {
  abilityCatalogVersion?: typeof SAGATREE_ABILITY_CATALOG_VERSION;
  abilitySetting?: SagaTreeAbilitySettingKey;
  level1EssenceAbilityId?: string;
  abilityChoicesByLevel?: SagaTreeAbilityChoicesByLevel;
}

export interface SagaTreeAbilityEligibilityResult {
  eligible: boolean;
  reason?:
    | 'unknown-ability'
    | 'source-locked'
    | 'duplicate'
    | 'level-locked'
    | 'rank-prerequisites';
  requiredLowerCount?: number;
  currentLowerCount?: number;
}

export interface SagaTreeAbilityBuildValidationResult {
  valid: boolean;
  errors: string[];
  resolvedIds: string[];
}
