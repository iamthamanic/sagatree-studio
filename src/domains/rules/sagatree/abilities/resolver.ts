/**
 * resolver — Pure normalization, prerequisite checking, validation, path apply & DTO projection
 * for the SagaTree Ability Catalog v0.1 (`v0.1-playtest`).
 * Location: src/domains/rules/sagatree/abilities/resolver.ts
 */
import {
  getSagaTreeArchetype,
  type SagaTreeArchetypeKey,
  type SagaTreeEssenceKey,
} from '../character-creation';
import {
  SAGATREE_ABILITY_CATALOG_VERSION,
  SAGATREE_ABILITY_PROGRESSION_LEVELS,
  getAbilityVariant,
  getCoreAbilityByArchetype,
  getDevelopmentPath,
  getSelectableAbilityById,
  isAbilitySettingKey,
  normalizeAbilitySetting,
  toRomanAbilityRank,
} from './catalog';
import type {
  SagaTreeAbilityActionType,
  SagaTreeAbilityBuildState,
  SagaTreeAbilityBuildValidationResult,
  SagaTreeAbilityChoicesByLevel,
  SagaTreeAbilityEligibilityResult,
  SagaTreeAbilityLevelSlot,
  SagaTreeAbilityRomanRank,
  SagaTreeAbilitySettingKey,
  SagaTreeAbilitySourceKey,
  SagaTreeSelectableAbility,
} from './types';

export interface MaterializedAbilityDtoShape {
  id: string;
  catalog_id?: string;
  name: string;
  description: string;
  type: 'combat' | 'magic' | 'skill';
  cost: number;
  effect: string;
  source?: string;
  rank?: SagaTreeAbilityRomanRank;
  action_type?: SagaTreeAbilityActionType;
  tags?: string[];
  usage_limit?: string;
  signature?: boolean;
}

const VALID_LEVEL_SLOT_SET = new Set<number>(SAGATREE_ABILITY_PROGRESSION_LEVELS);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function getUnlockedAbilityLevels(level: number): SagaTreeAbilityLevelSlot[] {
  const safeLevel = Number.isFinite(level) ? Math.floor(level) : 1;
  return SAGATREE_ABILITY_PROGRESSION_LEVELS.filter((slot) => slot <= safeLevel);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function normalizeAbilityChoicesByLevel(raw: unknown): SagaTreeAbilityChoicesByLevel {
  const result: SagaTreeAbilityChoicesByLevel = {};
  if (!isPlainRecord(raw)) return result;
  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const numeric = Number.parseInt(key, 10);
    if (!VALID_LEVEL_SLOT_SET.has(numeric) || String(numeric) !== key) continue;
    const value = raw[key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed || FORBIDDEN_KEYS.has(trimmed)) continue;
    result[numeric as SagaTreeAbilityLevelSlot] = trimmed;
  }
  return result;
}

export function normalizeSagaTreeAbilityBuild(input: unknown): SagaTreeAbilityBuildState {
  if (!isPlainRecord(input)) return {};
  const abilitySetting: SagaTreeAbilitySettingKey | undefined = isAbilitySettingKey(
    input.abilitySetting,
  )
    ? input.abilitySetting
    : input.abilitySetting === 'gegenwart' || input.abilitySetting === 'real'
      ? 'modern'
      : undefined;
  const rawLvl1 = typeof input.level1EssenceAbilityId === 'string'
    ? input.level1EssenceAbilityId.trim()
    : '';
  const level1EssenceAbilityId =
    rawLvl1 && !FORBIDDEN_KEYS.has(rawLvl1) ? rawLvl1 : undefined;
  const abilityChoicesByLevel = normalizeAbilityChoicesByLevel(input.abilityChoicesByLevel);
  const hasChoices = Object.keys(abilityChoicesByLevel).length > 0;
  const hasCatalogSelection = Boolean(level1EssenceAbilityId) || hasChoices;
  // Preserve explicit unknown version so persistence validation fails closed instead of silently downgrading.
  const abilityCatalogVersion =
    typeof input.abilityCatalogVersion === 'string' && input.abilityCatalogVersion.trim()
      ? (input.abilityCatalogVersion.trim() as typeof SAGATREE_ABILITY_CATALOG_VERSION)
      : hasCatalogSelection
        ? SAGATREE_ABILITY_CATALOG_VERSION
        : undefined;
  return {
    ...(abilityCatalogVersion ? { abilityCatalogVersion } : {}),
    ...(abilitySetting ? { abilitySetting } : {}),
    ...(level1EssenceAbilityId ? { level1EssenceAbilityId } : {}),
    ...(hasChoices ? { abilityChoicesByLevel } : {}),
  };
}

interface PriorAbilityEntry {
  id: string;
  source: SagaTreeAbilitySourceKey;
  rank: number;
}

function collectPriorAbilities(
  archetype: SagaTreeArchetypeKey | undefined,
  essence: SagaTreeEssenceKey | undefined,
  level1EssenceAbilityId: string | undefined,
  abilityChoicesByLevel: SagaTreeAbilityChoicesByLevel,
  upToSlotLevel: number,
): PriorAbilityEntry[] {
  const prior: PriorAbilityEntry[] = [];
  const core = getCoreAbilityByArchetype(archetype);
  if (core) prior.push({ id: core.id, source: core.source, rank: core.rank });
  const lvl1 = getSelectableAbilityById(level1EssenceAbilityId);
  if (lvl1 && lvl1.source === essence && lvl1.sourceType === 'essence' && lvl1.rank === 1) {
    prior.push({ id: lvl1.id, source: lvl1.source, rank: lvl1.rank });
  }
  for (const slot of SAGATREE_ABILITY_PROGRESSION_LEVELS) {
    if (slot >= upToSlotLevel) break;
    const pick = getSelectableAbilityById(abilityChoicesByLevel[slot]);
    if (pick) prior.push({ id: pick.id, source: pick.source, rank: pick.rank });
  }
  return prior;
}

export function evaluateAbilityCandidateEligibility(input: {
  candidate: SagaTreeSelectableAbility | string;
  archetype: SagaTreeArchetypeKey | undefined;
  essence: SagaTreeEssenceKey | undefined;
  slotLevel: number;
  level1EssenceAbilityId?: string;
  abilityChoicesByLevel?: SagaTreeAbilityChoicesByLevel;
}): SagaTreeAbilityEligibilityResult {
  const ability =
    typeof input.candidate === 'string'
      ? getSelectableAbilityById(input.candidate)
      : input.candidate;
  if (!ability) return { eligible: false, reason: 'unknown-ability' };
  if (
    !Number.isFinite(input.slotLevel) ||
    !VALID_LEVEL_SLOT_SET.has(input.slotLevel)
  ) {
    return { eligible: false, reason: 'level-locked' };
  }
  if (ability.source !== input.archetype && ability.source !== input.essence) {
    return { eligible: false, reason: 'source-locked' };
  }
  if (ability.minimumLevel > input.slotLevel) {
    return { eligible: false, reason: 'level-locked' };
  }
  const choices = isPlainRecord(input.abilityChoicesByLevel)
    ? input.abilityChoicesByLevel
    : {};
  const prior = collectPriorAbilities(
    input.archetype,
    input.essence,
    input.level1EssenceAbilityId,
    choices,
    input.slotLevel,
  );
  if (
    input.level1EssenceAbilityId === ability.id ||
    prior.some((entry) => entry.id === ability.id)
  ) {
    return { eligible: false, reason: 'duplicate' };
  }
  // Check duplicates picked at later slots too so a user can't hold the same ability twice.
  for (const slot of SAGATREE_ABILITY_PROGRESSION_LEVELS) {
    if (slot === input.slotLevel) continue;
    if (choices[slot] === ability.id) return { eligible: false, reason: 'duplicate' };
  }
  const currentLowerCount = prior.filter(
    (entry) => entry.source === ability.source && entry.rank < ability.rank,
  ).length;
  if (currentLowerCount < ability.minimumLowerSourceAbilities) {
    return {
      eligible: false,
      reason: 'rank-prerequisites',
      requiredLowerCount: ability.minimumLowerSourceAbilities,
      currentLowerCount,
    };
  }
  return {
    eligible: true,
    requiredLowerCount: ability.minimumLowerSourceAbilities,
    currentLowerCount,
  };
}

export function validateSagaTreeAbilityBuild(input: {
  archetype?: SagaTreeArchetypeKey;
  essence?: SagaTreeEssenceKey;
  level: number;
  abilityCatalogVersion?: unknown;
  abilitySetting?: unknown;
  level1EssenceAbilityId?: string;
  abilityChoicesByLevel?: unknown;
}): SagaTreeAbilityBuildValidationResult {
  const errors: string[] = [];
  const resolvedIds: string[] = [];
  const safeLevel = Number.isFinite(input.level) ? Math.floor(input.level) : 0;

  if (
    input.abilityCatalogVersion !== undefined &&
    input.abilityCatalogVersion !== SAGATREE_ABILITY_CATALOG_VERSION
  ) {
    errors.push(`Unsupported abilityCatalogVersion: ${String(input.abilityCatalogVersion)}`);
  }
  if (input.abilitySetting !== undefined && !isAbilitySettingKey(input.abilitySetting)) {
    errors.push(`Invalid abilitySetting: ${String(input.abilitySetting)}`);
  }

  let choices: SagaTreeAbilityChoicesByLevel = {};
  if (input.abilityChoicesByLevel !== undefined) {
    if (!isPlainRecord(input.abilityChoicesByLevel)) {
      errors.push('abilityChoicesByLevel must be a plain object');
    } else {
      for (const rawKey of Object.keys(input.abilityChoicesByLevel)) {
        if (FORBIDDEN_KEYS.has(rawKey)) {
          errors.push(`Forbidden slot key: ${rawKey}`);
          continue;
        }
        const numeric = Number.parseInt(rawKey, 10);
        if (!VALID_LEVEL_SLOT_SET.has(numeric) || String(numeric) !== rawKey) {
          errors.push(`Invalid ability slot level key: ${rawKey}`);
          continue;
        }
        const rawVal = input.abilityChoicesByLevel[rawKey];
        if (typeof rawVal !== 'string' || !rawVal.trim() || FORBIDDEN_KEYS.has(rawVal.trim())) {
          errors.push(`Invalid ability id at slot ${rawKey}`);
          continue;
        }
        choices[numeric as SagaTreeAbilityLevelSlot] = rawVal.trim();
      }
    }
  }

  const core = getCoreAbilityByArchetype(input.archetype);
  if (core) resolvedIds.push(core.id);

  const hasAnySelection =
    input.level1EssenceAbilityId !== undefined || Object.keys(choices).length > 0;
  if (hasAnySelection && safeLevel < 1) {
    errors.push(`Invalid character level for abilities: ${safeLevel}`);
  }
  if (!hasAnySelection) return { valid: errors.length === 0, errors, resolvedIds };

  if (input.level1EssenceAbilityId !== undefined) {
    const trimmedLvl1 =
      typeof input.level1EssenceAbilityId === 'string'
        ? input.level1EssenceAbilityId.trim()
        : '';
    const lvl1 = trimmedLvl1 ? getSelectableAbilityById(trimmedLvl1) : undefined;
    if (!lvl1) {
      errors.push(`Unknown level-1 essence ability: ${String(input.level1EssenceAbilityId)}`);
    } else if (!input.essence || lvl1.source !== input.essence || lvl1.sourceType !== 'essence') {
      errors.push(`Level-1 ability ${lvl1.id} does not match chosen essence ${input.essence ?? 'none'}`);
    } else if (lvl1.rank !== 1) {
      errors.push(`Level-1 essence ability ${lvl1.id} must be rank 1 (got ${lvl1.rank})`);
    } else {
      resolvedIds.push(lvl1.id);
    }
  }

  for (const slot of SAGATREE_ABILITY_PROGRESSION_LEVELS) {
    const pickId = choices[slot];
    if (!pickId) continue;
    if (slot > safeLevel) {
      errors.push(`Ability slot level ${slot} exceeds character level ${safeLevel}`);
      continue;
    }
    const eligibility = evaluateAbilityCandidateEligibility({
      candidate: pickId,
      archetype: input.archetype,
      essence: input.essence,
      slotLevel: slot,
      level1EssenceAbilityId: input.level1EssenceAbilityId,
      abilityChoicesByLevel: choices,
    });
    if (!eligibility.eligible) {
      errors.push(`Ability ${pickId} invalid at level ${slot}: ${eligibility.reason}`);
      continue;
    }
    resolvedIds.push(pickId);
  }

  return { valid: errors.length === 0, errors, resolvedIds };
}

export function applyRecommendedDevelopmentPath(input: {
  archetype?: SagaTreeArchetypeKey;
  essence?: SagaTreeEssenceKey;
  setting?: SagaTreeAbilitySettingKey;
  level: number;
}): {
  pathId: string;
  level1EssenceAbilityId: string;
  abilityChoicesByLevel: SagaTreeAbilityChoicesByLevel;
} | null {
  const path = getDevelopmentPath(
    input.archetype,
    input.essence,
    normalizeAbilitySetting(input.setting),
  );
  if (!path) return null;
  const abilityChoicesByLevel: SagaTreeAbilityChoicesByLevel = {};
  for (const slot of getUnlockedAbilityLevels(input.level)) {
    const key = String(slot) as `${SagaTreeAbilityLevelSlot}`;
    const pickId = path.choicesByLevel[key];
    if (pickId) abilityChoicesByLevel[slot] = pickId;
  }
  return {
    pathId: path.id,
    level1EssenceAbilityId: path.level1EssenceAbilityId,
    abilityChoicesByLevel,
  };
}

function dtoTypeForAbility(ability: SagaTreeSelectableAbility): 'combat' | 'magic' | 'skill' {
  if (ability.sourceType === 'essence') {
    return ability.source === 'technological' ? 'skill' : 'magic';
  }
  return ability.source === 'fighter' ? 'combat' : 'skill';
}

export function materializeSagaTreeAbilityDtos(input: {
  archetype?: SagaTreeArchetypeKey;
  essence?: SagaTreeEssenceKey;
  level: number;
  setting?: SagaTreeAbilitySettingKey;
  level1EssenceAbilityId?: string;
  abilityChoicesByLevel?: SagaTreeAbilityChoicesByLevel;
}): MaterializedAbilityDtoShape[] {
  const setting = normalizeAbilitySetting(input.setting);
  const out: MaterializedAbilityDtoShape[] = [];
  const archDef = input.archetype ? getSagaTreeArchetype(input.archetype) : undefined;
  if (archDef) {
    const core = getCoreAbilityByArchetype(input.archetype);
    out.push({
      id: core ? core.id : `sagatree-core-${archDef.value}`,
      ...(core ? { catalog_id: core.id } : {}),
      name: archDef.coreAbility.name,
      description: archDef.coreAbility.description,
      type: archDef.value === 'fighter' ? 'combat' : 'skill',
      cost: 0,
      effect: archDef.coreAbility.effect,
      source: archDef.label,
      rank: archDef.coreAbility.rank,
      action_type: archDef.coreAbility.actionType,
      tags: ['core', archDef.value],
    });
  }

  const seenIds = new Set<string>();
  const pushSelectable = (id: string | undefined, slotLabel: string) => {
    const ability = getSelectableAbilityById(id);
    if (!ability || seenIds.has(ability.id)) return;
    seenIds.add(ability.id);
    const variant = getAbilityVariant(ability, setting);
    const tags = [ability.source, setting, slotLabel];
    if (ability.signature) tags.push('signature');
    out.push({
      id: ability.id,
      catalog_id: ability.id,
      name: variant.name,
      description: variant.interpretation,
      type: dtoTypeForAbility(ability),
      cost: 0,
      effect: ability.effect,
      source: ability.source,
      rank: toRomanAbilityRank(ability.rank),
      action_type: ability.actionType,
      usage_limit: ability.limit,
      signature: ability.signature,
      tags,
    });
  };

  pushSelectable(input.level1EssenceAbilityId, 'level-1');
  const choices = input.abilityChoicesByLevel ?? {};
  for (const slot of getUnlockedAbilityLevels(input.level)) {
    pushSelectable(choices[slot], `level-${slot}`);
  }
  return out;
}
