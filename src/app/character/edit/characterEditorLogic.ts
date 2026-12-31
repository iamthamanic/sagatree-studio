/**
 * characterEditorLogic — Pure derivation & state-mapping helpers for CharacterEditor.
 * Location: src/app/character/edit/characterEditorLogic.ts
 */
import type {
  AbilityDto,
  CharacterAppearanceDto,
  CharacterAttributesDto,
  CharacterGenderReading,
  ItemDto,
  SagaTreeProfileDto,
} from '../../../domains/character';
import type { CharacterLoreContext } from '../../../domains/character/contracts/character-lore.types';
import type { CharacterSheetStatus } from '../../../domains/character/contracts/character.views';
import type { CharacterPresetReleaseMode, CharacterPresetSnapshot } from '../../../domains/character/contracts/character-preset.types';
import {
  getCoreItemDefinition,
  type InventoryState,
  type ItemDefinitionLookup,
} from '../../../domains/character/inventory-v2';
import type { CharacterAbstractResources } from '../../../domains/rules/sagatree/items';
import type { AvatarTraitGroupId } from '../../../domains/character/avatar';
import {
  resolveSagaTreeAttributeBuildState,
} from '../../../domains/rules/sagatree/attribute-progression';
import {
  isSagaTreeArchetypeKey,
  isSagaTreeEssenceKey,
  isSagaTreeSkillKey,
  normalizeSagaTreeRaceKey,
  type CharacterRulesetKey,
  type SagaTreeArchetypeKey,
  type SagaTreeAttributeKey,
  type SagaTreeEssenceKey,
  type SagaTreeSkillKey,
} from '../../../domains/rules/sagatree/character-creation';
import {
  normalizeFreeSkillRanks,
  resolveSagaTreeSkillBuildState,
  type SagaTreeBackgroundSkillPoints,
  type SagaTreeSkillAdvanceDto,
  type SagaTreeSpecializationRecordDto,
} from '../../../domains/rules/sagatree/skill-progression';
import { resolveInventoryArmorOutfitId } from '../../../infrastructure/character/avatar/trait-asset-allowlist';
import { materializeAvatarSaveExport } from '../../../infrastructure/character/avatar/character-avatar-export-service';
import { resolveAvatarModelUrl } from '../../../infrastructure/character/avatar/avatar-asset-manifests';
import type { createCharacterStudioAvatar } from '../../../domains/character/use-cases/avatar-presets';
import type { TraitGroupLoadState } from '../avatar/TraitCardPicker';
import type { buildSagaTreeDerivedStatCards } from './map-derived-stat-cards';
import {
  DERIVED_SELECTOR_BY_LABEL,
  padBackgroundSkills,
  type BackgroundSkillPool,
  type SkillSlot,
} from './characterEditorHelpers';

export type HydrateCharacterPayload = {
  savedCharacterId: string | null;
  persistedLevel: number | null;
  name: string;
  description: string;
  rulesetKey: string;
  level: number;
  race: string;
  attributes: CharacterAttributesDto;
  skills: Record<SagaTreeSkillKey, number>;
  profile: SagaTreeProfileDto;
  appearance: CharacterAppearanceDto;
  inventory?: ItemDto[];
  inventoryV2?: InventoryState;
  inventorySchemaVersion?: 1 | 2;
  abstractResources?: CharacterAbstractResources;
  backgroundStory?: string;
  notes?: string;
  personalityTraits?: string[];
  ideals?: string[];
  bonds?: string[];
  flaws?: string[];
  portraitUrl?: string;
  sheetStatus?: CharacterSheetStatus;
  successMessage: string;
};

export function resolveHydratedCharacterFields(payload: HydrateCharacterPayload) {
  const { profile, appearance } = payload;
  const resolved = resolveSagaTreeAttributeBuildState(payload.attributes, profile);
  const freeSkillRanks = normalizeFreeSkillRanks(profile.freeSkillRanks);
  const archetypeTrainingSkill =
    profile.archetypeTrainingSkill && isSagaTreeSkillKey(profile.archetypeTrainingSkill)
      ? profile.archetypeTrainingSkill
      : undefined;
  const backgroundSpecInput =
    profile.background?.specialization && isSagaTreeSkillKey(profile.background.specialization.skill)
      ? profile.background.specialization
      : undefined;
  const resolvedSkills = resolveSagaTreeSkillBuildState({
    freeSkillRanks,
    backgroundSkillPoints: profile.background?.backgroundSkillPoints,
    skillPool: profile.background?.skillPool,
    archetypeTrainingSkill,
    skillAdvances: profile.skillAdvances,
    specializations: profile.specializations,
    backgroundSpecialization: backgroundSpecInput,
  });
  const backgroundSpec = resolvedSkills.specializations?.find((entry) => entry.source === 'background');
  const specializationSkill: SkillSlot =
    backgroundSpec?.skill ?? (backgroundSpecInput ? backgroundSpecInput.skill : '');
  const specializationName = backgroundSpec?.name ?? profile.background?.specialization?.name ?? '';

  return {
    name: payload.name,
    description: payload.description,
    ruleset: (payload.rulesetKey === 'dnd-5.5e' ? 'dnd-5.5e' : 'sagatree-core') as CharacterRulesetKey,
    level: payload.level,
    race: normalizeSagaTreeRaceKey(payload.race),
    archetype:
      profile.archetype && isSagaTreeArchetypeKey(profile.archetype) ? profile.archetype : undefined,
    essence:
      profile.essence && isSagaTreeEssenceKey(profile.essence) ? profile.essence : undefined,
    genderReading: appearance.gender_reading,
    personalLookProfileId: appearance.personal_look_profile_id ?? null,
    speciesTraitInstances: profile.speciesTraitInstances ?? [],
    speciesProfileName: profile.speciesProfile?.name ?? '',
    speciesBodyDescription: profile.speciesProfile?.bodyDescription ?? '',
    baseAttributes: resolved.baseAttributes,
    attributeAdvances: resolved.attributeAdvances,
    freeSkillRanks,
    archetypeTrainingSkill,
    backgroundTemplateId:
      profile.backgroundTemplateId === undefined ? undefined : profile.backgroundTemplateId,
    backgroundName: profile.background?.name ?? '',
    backgroundSkillPool: padBackgroundSkills(profile.background?.skillPool ?? [], 4),
    backgroundSkillPoints: resolvedSkills.backgroundSkillPoints,
    skillAdvances: resolvedSkills.skillAdvances ?? ([] as SagaTreeSkillAdvanceDto[]),
    specializations: resolvedSkills.specializations ?? ([] as SagaTreeSpecializationRecordDto[]),
    specializationSkill,
    specializationName,
    milieuAccess: profile.background?.milieuAccess ?? '',
    contact: profile.background?.contact ?? '',
    complication: profile.background?.complication ?? '',
    communication: profile.background?.communication ?? '',
    backgroundStory: payload.backgroundStory ?? '',
    personalityTraits: payload.personalityTraits ?? [],
    ideals: payload.ideals ?? [],
    bonds: payload.bonds ?? [],
    flaws: payload.flaws ?? [],
    notes: payload.notes ?? '',
    presetReleaseMode: (profile.presetReleaseMode === 'auto' ? 'auto' : 'manual') as CharacterPresetReleaseMode,
    validationAttempted: payload.sheetStatus === 'incomplete',
  };
}

export function buildCharacterLoreContext(args: {
  ruleset: CharacterRulesetKey;
  characterName: string;
  description: string;
  backgroundName: string;
  archetypeLabel: string;
  speciesDisplayName: string;
  essenceLabel: string | undefined;
  characterLevel: number;
  attributes: CharacterAttributesDto;
  abilities: AbilityDto[];
  inventory: ItemDto[];
  currentAvatar: ReturnType<typeof createCharacterStudioAvatar>;
  headStyle: string;
  hairStyle: string;
  clothing: string;
  personalityTraits: string[];
  ideals: string[];
  bonds: string[];
  flaws: string[];
}): CharacterLoreContext {
  return {
    ruleset: args.ruleset,
    name: args.characterName.trim(),
    description: [
      args.description.trim(),
      args.backgroundName.trim() ? `Hintergrund: ${args.backgroundName.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    characterClass: args.archetypeLabel,
    raceOrSpecies: args.speciesDisplayName,
    essenceProfile: args.essenceLabel,
    level: args.characterLevel,
    attributes: {
      strength: args.attributes.strength,
      dexterity: args.attributes.dexterity,
      constitution: args.attributes.endurance,
      intelligence: args.attributes.mind,
      wisdom: args.attributes.perception,
      charisma: args.attributes.charisma,
    },
    abilities: args.abilities.map((ability) => ({
      name: ability.name,
      description: ability.description,
      type: ability.type,
      cost: ability.cost,
      effect: ability.effect,
    })),
    inventory: args.inventory.map((item) => ({
      name: item.name,
      description: item.description,
      type: item.type === 'shield' || item.type === 'tool' ? 'misc' : item.type,
      quantity: item.quantity,
    })),
    appearance: {
      bodySize: args.currentAvatar.body.size,
      height: args.currentAvatar.body.height,
      face: args.currentAvatar.traits.head ?? args.headStyle,
      hairStyle: args.currentAvatar.traits.hair ?? args.hairStyle,
      hairColor: args.currentAvatar.colors.hair,
      skinTone: args.currentAvatar.colors.skin,
      clothing: args.currentAvatar.traits.clothing ?? args.clothing,
      accessory: args.currentAvatar.traits.accessory,
    },
    traits: {
      personality: args.personalityTraits,
      ideals: args.ideals,
      bonds: args.bonds,
      flaws: args.flaws,
    },
  };
}

export function resolveEquippedArmorOutfitIdFromInventory(
  inventoryV2: InventoryState | undefined,
  itemCatalogLookup: ItemDefinitionLookup | null,
): string | null {
  const bodyInstanceId =
    inventoryV2?.equipment?.torsoOuter ??
    (inventoryV2?.equipment as Record<string, string | undefined> | undefined)?.body;
  if (!bodyInstanceId) return null;
  const inst = inventoryV2.instances?.[bodyInstanceId];
  if (!inst) return null;
  const def = itemCatalogLookup?.(inst.definitionId) ?? getCoreItemDefinition(inst.definitionId);
  return resolveInventoryArmorOutfitId({
    id: inst.definitionId,
    name: def?.name,
    category: def?.type,
  });
}

export function computeAttributeDerivedTargets(
  attributes: CharacterAttributesDto,
  finalSkillRanks: Record<SagaTreeSkillKey, number>,
): Partial<Record<SagaTreeAttributeKey, string[]>> {
  const maneuverUsesStrength =
    attributes.strength + finalSkillRanks.athletics >=
    attributes.dexterity + finalSkillRanks.acrobatics;
  return {
    strength: ['carry-capacity', 'movement', ...(maneuverUsesStrength ? ['maneuver-resistance'] : [])],
    dexterity: ['reflex-resistance', 'defense', ...(maneuverUsesStrength ? [] : ['maneuver-resistance'])],
    endurance: ['health', 'body-resistance', 'recovery'],
    mind: ['mind-resistance'],
    perception: ['initiative'],
    charisma: [],
  };
}

type DerivedStatCards = ReturnType<typeof buildSagaTreeDerivedStatCards>;

export function resolveDerivedCardSplits(
  activeAttribute: SagaTreeAttributeKey | null,
  attributeDerivedTargets: Partial<Record<SagaTreeAttributeKey, string[]>>,
  derivedStatCards: DerivedStatCards,
) {
  const connectedTargetSelectors = activeAttribute
    ? (attributeDerivedTargets[activeAttribute] ?? [])
    : [];
  const connectedDerivedCards =
    !activeAttribute || connectedTargetSelectors.length === 0
      ? []
      : connectedTargetSelectors
          .map((selector) =>
            derivedStatCards.find((entry) => DERIVED_SELECTOR_BY_LABEL[entry.label] === selector),
          )
          .filter((entry): entry is DerivedStatCards[number] => entry !== undefined);
  const dimmedDerivedCards = (() => {
    if (!activeAttribute) return [];
    const connected = new Set(connectedTargetSelectors);
    return derivedStatCards.filter(
      (entry) => !connected.has(DERIVED_SELECTOR_BY_LABEL[entry.label]),
    );
  })();
  return {
    connectedTargetSelectors,
    connectedDerivedCards,
    dimmedDerivedCards,
    visibleDerivedCards: activeAttribute ? connectedDerivedCards : derivedStatCards,
  };
}

export function buildCharacterPresetSnapshot(args: {
  characterName: string;
  description: string;
  characterArchetype: SagaTreeArchetypeKey | undefined;
  characterRace: string;
  ruleset: CharacterRulesetKey;
  characterLevel: number;
  backgroundStory: string;
  notes: string;
  personalityTraits: string[];
  ideals: string[];
  bonds: string[];
  flaws: string[];
  currentAvatar: ReturnType<typeof createCharacterStudioAvatar>;
  avatarForPersist: ReturnType<typeof createCharacterStudioAvatar>;
  headStyle: string;
  hairStyle: string;
  clothing: string;
  genderReading: CharacterGenderReading | undefined;
  personalLookProfileId: string | null;
  attributes: CharacterAttributesDto;
  finalSkillRanks: Record<SagaTreeSkillKey, number>;
  sagaTreeProfile: SagaTreeProfileDto;
  abilities: AbilityDto[];
  inventory: ItemDto[];
  portraitUrl: string;
}): CharacterPresetSnapshot {
  return {
    schemaVersion: 1,
    name: args.characterName.trim(),
    description: args.description.trim(),
    class: args.characterArchetype ?? '',
    race: args.characterRace,
    ruleset_key: args.ruleset,
    level: args.characterLevel,
    background_story: args.backgroundStory.trim() || undefined,
    notes: args.notes.trim(),
    personality_traits: args.personalityTraits.length > 0 ? args.personalityTraits : undefined,
    ideals: args.ideals.length > 0 ? args.ideals : undefined,
    bonds: args.bonds.length > 0 ? args.bonds : undefined,
    flaws: args.flaws.length > 0 ? args.flaws : undefined,
    appearance: {
      body_size: args.currentAvatar.body.size,
      height: args.currentAvatar.body.height,
      face_features: args.currentAvatar.traits.head ?? args.headStyle,
      hair_style: args.currentAvatar.traits.hair ?? args.hairStyle,
      hair_color: args.currentAvatar.colors.hair,
      skin_tone: args.currentAvatar.colors.skin,
      clothing: args.currentAvatar.traits.clothing ?? args.clothing,
      gender_reading: args.genderReading,
      personal_look_profile_id: args.personalLookProfileId,
      avatar: args.avatarForPersist,
    },
    attributes: args.attributes,
    skills: args.finalSkillRanks,
    sagatree_profile: args.sagaTreeProfile,
    abilities: args.abilities,
    inventory: args.inventory,
    portrait_url: args.portraitUrl || undefined,
  };
}

export function mapModularTraitLoadStateEvent(event: {
  groupId: AvatarTraitGroupId;
  status: 'idle' | 'loading' | 'error';
  traitId?: string;
  message?: string;
}): TraitGroupLoadState {
  if (event.status === 'idle') return { status: 'idle' };
  if (event.status === 'loading') return { status: 'loading', traitId: event.traitId };
  return { status: 'error', traitId: event.traitId, message: event.message };
}

export async function exportAvatarForCompleteSave(args: {
  avatarForPersist: ReturnType<typeof createCharacterStudioAvatar>;
  savedCharacterId: string | null;
}): Promise<ReturnType<typeof createCharacterStudioAvatar>> {
  const exportArtifact = await materializeAvatarSaveExport({
    avatar: args.avatarForPersist,
    characterId: args.savedCharacterId,
    runtimeOverlays: [],
    sourceModelUrl: resolveAvatarModelUrl(args.avatarForPersist),
  });
  return {
    ...args.avatarForPersist,
    model_url: exportArtifact.modelUrl,
    model_format: 'glb',
  };
}

export function collectCharacterValidationErrorMessages(args: {
  characterName: string;
  ruleset: CharacterRulesetKey;
  genderReadingComplete: boolean;
  speciesTraitCostOk: boolean;
  speciesTraitBudget: number;
  characterRace: string;
  speciesProfileName: string;
  speciesTraitInstancesValid: boolean;
  backgroundComplete: boolean;
  attributeDistributionValid: boolean;
  startAttributeBonusBudget: number;
  characterLevel: number;
  attributeBonusCap: number;
  characterArchetype: SagaTreeArchetypeKey | undefined;
  skillsComplete: boolean;
  essenceProfile: SagaTreeEssenceKey | undefined;
}): Array<{ tab: 'info' | 'values'; valuesSubTab?: 'background' | 'attributes' | 'archetype' | 'essenz'; message: string }> {
  const problems: Array<{ tab: 'info' | 'values'; valuesSubTab?: 'background' | 'attributes' | 'archetype' | 'essenz'; message: string }> = [];
  if (!args.characterName.trim()) problems.push({ tab: 'info', message: 'Bitte gib deinem Charakter einen Namen.' });
  if (args.ruleset === 'dnd-5.5e') problems.push({ tab: 'info', message: 'D&D 5.5e ist in diesem Editor noch nicht verfügbar. Wähle SagaTree Core.' });
  if (!args.genderReadingComplete) problems.push({ tab: 'info', message: 'Bitte wähle, wie dein Charakter gelesen wird (männlich, weiblich oder divers).' });
  if (!args.speciesTraitCostOk) problems.push({ tab: 'info', message: `Wähle Speziesmerkmale im Wert von genau ${args.speciesTraitBudget} Punkten.` });
  if (args.characterRace === 'alien' && !args.speciesProfileName.trim()) problems.push({ tab: 'info', message: 'Gib deinem Alien-Speziesprofil einen Namen.' });
  if (!args.speciesTraitInstancesValid) problems.push({ tab: 'info', message: 'Vervollständige alle Speziesmerkmale und verwende jede Unteroption höchstens einmal.' });
  if (!args.backgroundComplete) problems.push({ tab: 'values', valuesSubTab: 'background', message: 'Vervollständige deinen mechanischen Hintergrund unter Hintergrund.' });
  if (!args.attributeDistributionValid) problems.push({ tab: 'values', valuesSubTab: 'attributes', message: `Verteile genau ${args.startAttributeBonusBudget} Basis-Bonuspunkte (+0 bis +4) und alle für Level ${args.characterLevel} verfügbaren Attributsteigerungen, ohne einen Endwert über +${args.attributeBonusCap} zu erzeugen.` });
  if (!args.characterArchetype) problems.push({ tab: 'values', valuesSubTab: 'archetype', message: 'Bitte wähle einen Archetyp.' });
  if (!args.skillsComplete) problems.push({ tab: 'values', valuesSubTab: 'attributes', message: 'Vervollständige die drei Startquellen (7 frei, 2 Hintergrund, 1 Archetyp) und alle Fertigkeitsentwicklungen bis zu deinem Level. Pro Entwicklungsstufe ist genau eine Entscheidung erlaubt; Spezialisierungen brauchen ihren Mindestrang (1/3/5) bereits zum Erwerbszeitpunkt.' });
  if (!args.essenceProfile) problems.push({ tab: 'values', valuesSubTab: 'essenz', message: 'Bitte wähle eine primäre Essenz.' });
  return problems;
}

export type CharacterEditorSharedProps = {
  backgroundSkillPool: BackgroundSkillPool;
  backgroundSkillPoints: SagaTreeBackgroundSkillPoints;
  essenceProfile: SagaTreeEssenceKey | undefined;
};
