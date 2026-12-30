import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle, Eye, FloppyDisk, Info, UploadSimple, X } from '@phosphor-icons/react';
import { toast } from 'sonner@2.0.3';
import type { CharacterStudioRuntime } from '../../../infrastructure/character/avatar/character-studio-runtime';
import { CharacterLookSelector } from '../../look';
import { isAvatarDevToolsEnabled } from '../avatar/avatar-dev-tools-flag';
import { AvatarSurfaceViewer } from '../avatar/AvatarSurfaceViewer';
import { AvatarImportPanel } from '../avatar/AvatarImportPanel';
import { AvatarMeshyGeneratingOverlay } from '../avatar/AvatarMeshyGeneratingOverlay';
import { AvatarMeshyPanel } from '../avatar/AvatarMeshyPanel';
import { AvatarModularGenerateProgress } from '../avatar/AvatarModularGenerateProgress';
import { AvatarSourceSelector } from '../avatar/AvatarSourceSelector';
import { AlienBodyBaseSelector } from '../avatar/AlienBodyBaseSelector';
import { HumanLiveActMeshVariantSelect } from '../avatar/HumanLiveActMeshVariantSelect';
import { AvatarTraitPanels } from '../avatar/AvatarTraitPanels';
import type { TraitGroupLoadState } from '../avatar/TraitCardPicker';
import { AvatarCreatorStylePanels } from '../avatar/AvatarCreatorStylePanels';
import { BaseBodyMorphFixture } from '../avatar/BaseBodyMorphFixture';
import { AvatarMorphEditorPanels } from '../avatar/AvatarMorphEditorPanels';
import { isLegacyHornEarsTraitId, isMeshyAvatarJobBusy, normalizeModularWardrobe, type AvatarRigAnalysisResult, type AvatarTraitGroupId } from '../../../domains/character/avatar';
import { useCharacterAvatarEditor } from './useCharacterAvatarEditor'; import { useCharacterAbilityBuild } from './useCharacterAbilityBuild';
import { characterService } from '../../../infrastructure/character/character-service';
import type {
  CharacterAttributesDto,
  CharacterGenderReading,
  SagaTreeProfileDto,
  SagaTreeSpeciesTraitInstanceDto,
} from '../../../domains/character';
import { AppliedVorlageBadge, type AppliedVorlage } from '../shared/AppliedVorlageBadge';
import { IncompleteTabHint } from '../shared/IncompleteTabHint';
import { CharacterAssistantButton } from '../assistant/CharacterAssistantButton';
import {
  CharacterArchetypePanel,
  CharacterBackgroundComposer,
  CharacterBackgroundPanel,
  CharacterEssencePanel,
  GenderReadingSelect,
  SpeciesCarousel,
  SpeciesTraitsPanel,
} from '../creation';
import {
  CharacterAbilitiesPanel, CharacterInventoryV2Panel,
  CharacterNotesSection,
  CharacterPresetPanel,
  CharacterStatisticsPanel,
  CharacterTraitEditor,
} from '../progression';
import { getCoreItemDefinition, type ItemDefinitionLookup } from '../../../domains/character/inventory-v2';
import { resolveInventoryArmorOutfitId } from '../../../infrastructure/character/avatar/trait-asset-allowlist';
import { materializeAvatarSaveExport } from '../../../infrastructure/character/avatar/character-avatar-export-service';
import { resolveAvatarModelUrl } from '../../../infrastructure/character/avatar/avatar-asset-manifests';
import { loadCharacterItemCatalog } from '../../../infrastructure/inventory/item-catalog-service';
import { getAuthenticatedUserId } from '../../../lib/authenticatedUser'; import { useAuth } from '../../../lib/auth-context';
import { takeCharacterEditorBootstrap, clearCharacterEditorBootstrap } from '../shared/characterEditorBootstrap';
import type { NpcPromotionPlan } from '../../../domains/npc-creature';
import { promoteNpcCreatureCompactToFull } from '../../../infrastructure/npc-creature/npc-creature-service';
import { characterPresetService } from '../../../infrastructure/character/character-preset-service';
import type { CharacterPresetReleaseMode } from '../../../domains/character/contracts/character-preset.types';
import { buildSagaTreeDerivedStatCards } from './map-derived-stat-cards';
import { getSagaTreeBackgroundTemplate } from '../../../domains/rules/sagatree/background-templates';
import { getSagaTreeStartingTemplate } from '../../../domains/rules/sagatree/starting-templates';
import {
  SAGA_TREE_ATTRIBUTE_BONUS_CAP,
  SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET,
  applySagaTreeAttributeAdvances,
  canAssignSagaTreeAttributeAdvance,
  getSagaTreeAttributeAdvanceBudget,
  getSagaTreeAttributeAdvanceLevels,
  getSagaTreeBaseAttributePointsUsed,
  isValidSagaTreeAttributeBuild,
  resolveSagaTreeAttributeBuildState,
  type SagaTreeAttributeAdvanceLevel,
  type SagaTreeAttributeAdvances,
} from '../../../domains/rules/sagatree/attribute-progression';
import {
  SAGA_TREE_SPECIES_TRAIT_BUDGET,
  SAGA_TREE_START_FREE_SKILL_POINTS,
  characterRulesetOptions,
  createEmptySagaTreeSkillRanks,
  getCharacterCreationOptionLabel,
  getSagaTreeArchetype,
  getSagaTreeEssence,
  getSagaTreeSpeciesTraitCost,
  getSagaTreeSpeciesTraitKeysForRace,
  isCharacterRulesetKey,
  isSagaTreeArchetypeKey,
  isSagaTreeEssenceKey,
  isSagaTreeSkillKey,
  normalizeSagaTreeRaceKey,
  sagaTreeRaceOptions,
  sagaTreeSkillDefinitions,
  type CharacterRulesetKey,
  type SagaTreeArchetypeKey,
  type SagaTreeAttributeKey,
  type SagaTreeEssenceKey,
  type SagaTreeSkillKey,
} from '../../../domains/rules/sagatree/character-creation';
import {
  SAGA_TREE_START_BACKGROUND_SKILL_POINTS,
  backgroundSkillPointsToTrainedSkills,
  getSagaTreeExperienceBonus,
  getSagaTreeSkillCap,
  isValidBackgroundSkillPoints,
  isValidSagaTreeSkillDevelopment,
  isValidStartSkillBuild,
  resolveSagaTreeSkillRanksSafe,
  sumBackgroundSkillPointsUsed,
  type SagaTreeBackgroundSkillPoints,
  type SagaTreeSkillAdvanceDto,
  type SagaTreeSpecializationRecordDto,
} from '../../../domains/rules/sagatree/skill-progression';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Card, CardContent, CardHeader } from '../../../shared/ui/card';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select';
import { Separator } from '../../../shared/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import { cn } from '../../../shared/ui/utils';
import type { CharacterSheetStatus } from '../../../domains/character/contracts/character.views';
import { useCharacterInventoryEditor } from './useCharacterInventoryEditor';
import { useLocale } from '../../../lib/i18n';
import { CharacterAttributesTab } from './CharacterAttributesTab';
import {
  areSpeciesTraitInstancesValid,
  INITIAL_ATTRIBUTES,
  isEditorTab,
  isSettingsSubTab,
  isValuesSubTab,
  parseStartAttribute,
  retainSpeciesTraitInstancesForRace,
  syncBackgroundSpecialization,
  trackActivity,
  uniqueSkills,
  type BackgroundSkillPool,
  type EditorTab,
  type SettingsSubTab,
  type SkillSlot,
  type ValidationProblem,
  type ValuesSubTab,
} from './characterEditorHelpers';
import {
  buildCharacterLoreContext,
  buildCharacterPresetSnapshot,
  collectCharacterValidationErrorMessages,
  computeAttributeDerivedTargets,
  mapModularTraitLoadStateEvent,
  resolveDerivedCardSplits,
  resolveHydratedCharacterFields,
  type HydrateCharacterPayload,
} from './characterEditorLogic';
import { runCharacterEditorBootstrap } from './characterEditorBootstrapRunner';
import { CharacterStageStatsSummary, NpcPromotionUnresolvedBanner } from './CharacterEditorSections';

export function CharacterEditor() {
  const { t } = useLocale();
  const { user: authUser } = useAuth();
  const [activeTab, setActiveTab] = useState<EditorTab>('info');
  const [activeValuesSubTab, setActiveValuesSubTab] = useState<ValuesSubTab>('archetype');
  const [activeSettingsSubTab, setActiveSettingsSubTab] = useState<SettingsSubTab>('statistics');
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [npcPromotionPlan, setNpcPromotionPlan] = useState<NpcPromotionPlan | null>(null);
  const [savedCharacterId, setSavedCharacterId] = useState<string | null>(null);
  const [persistedLevel, setPersistedLevel] = useState<number | null>(null);
  const [characterLevel, setCharacterLevel] = useState(1);
  const [ruleset, setRuleset] = useState<CharacterRulesetKey>('sagatree-core');
  const [characterName, setCharacterName] = useState('');
  const [description, setDescription] = useState('');
  const [characterArchetype, setCharacterArchetype] = useState<SagaTreeArchetypeKey | undefined>();
  const [characterRace, setCharacterRace] = useState('human');
  const [genderReading, setGenderReading] = useState<CharacterGenderReading | undefined>();
  const [essenceProfile, setEssenceProfile] = useState<SagaTreeEssenceKey | undefined>();
  const [speciesTraitInstances, setSpeciesTraitInstances] = useState<SagaTreeSpeciesTraitInstanceDto[]>([]);
  const [speciesProfileName, setSpeciesProfileName] = useState('');
  const [speciesBodyDescription, setSpeciesBodyDescription] = useState('');
  const [presetReleaseMode, setPresetReleaseMode] = useState<CharacterPresetReleaseMode>('manual');
  const [appliedVorlage, setAppliedVorlage] = useState<AppliedVorlage | null>(null);
  const [baseAttributes, setBaseAttributes] = useState<CharacterAttributesDto>(INITIAL_ATTRIBUTES);
  const [attributeAdvances, setAttributeAdvances] = useState<SagaTreeAttributeAdvances>({});
  const [freeSkillRanks, setFreeSkillRanks] = useState(createEmptySagaTreeSkillRanks);
  const [archetypeTrainingSkill, setArchetypeTrainingSkill] = useState<SagaTreeSkillKey | undefined>();
  const [backgroundTemplateId, setBackgroundTemplateId] = useState<string | null | undefined>(undefined);
  const [backgroundName, setBackgroundName] = useState('');
  const [backgroundSkillPool, setBackgroundSkillPool] = useState<BackgroundSkillPool>(['', '', '', '']);
  const [backgroundSkillPoints, setBackgroundSkillPoints] = useState<SagaTreeBackgroundSkillPoints>({});
  const [skillAdvances, setSkillAdvances] = useState<SagaTreeSkillAdvanceDto[]>([]);
  const [specializations, setSpecializations] = useState<SagaTreeSpecializationRecordDto[]>([]);
  const [specializationSkill, setSpecializationSkill] = useState<SkillSlot>('');
  const [specializationName, setSpecializationName] = useState('');
  const [milieuAccess, setMilieuAccess] = useState('');
  const [contact, setContact] = useState('');
  const [complication, setComplication] = useState('');
  const [communication, setCommunication] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<SagaTreeSkillKey | undefined>();
  const [editorUserId, setEditorUserId] = useState(() => authUser?.id ?? '');
  const [backgroundStory, setBackgroundStory] = useState('');
  const [personalityTraits, setPersonalityTraits] = useState<string[]>([]);
  const [ideals, setIdeals] = useState<string[]>([]);
  const [bonds, setBonds] = useState<string[]>([]);
  const [flaws, setFlaws] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [personalLookProfileId, setPersonalLookProfileId] = useState<string | null>(null);
  const [lookRuntimeReady, setLookRuntimeReady] = useState(false);
  const studioRuntimeRef = useRef<CharacterStudioRuntime | null>(null);
  const bootstrapAppliedRef = useRef(false);

  const avatar = useCharacterAvatarEditor({
    characterRace,
    characterName,
    onCharacterRaceChange: setCharacterRace,
    genderReading,
  });
  const {
    headStyle, ears, hairStyle, hairColor, skinTone, clothing, accessory,
    portraitUrl, importedModelUrl, setImportedModelUrl, avatarSource, meshyUi, setMeshyUi,
    setSagaTreeDirty, avatarMorph, creatorStyle, handleCreatorStyleChange,
    starterWardrobeIds, avatarBodyFamily, templateWarningsDe, modularGenerateResult, uploading,
    portraitPreviewUrl, portraitIntakeStatus, portraitIntakeStatusLabelDe, portraitIntakeCanRetry,
    retryPortraitOptimize, abortPortraitOptimize, fileInputRef, avatarCanvasRef, portraitCaptureRef,
    currentAvatar, avatarForPersist, editorSurfaces, morphCapabilities, sourceCapabilitySummary,
    appearanceEditable, effectiveTemplateSpeciesId,
    humanMeshVariant, setHumanMeshVariant, speciesFallbackNoticeDe,
    applyImportOriginalKeep, applyBodyConversion, applyAlienBodyFamily, applyAppearancePreset,
    requestAvatarSourceChange, handleMeshySuccess, handleMorphChange, handleFaceMorphPatch, handleBaseTraitChange,
    setHairColorDirty, setSkinToneDirty, commitFaceAnchors, hydrateAvatarFromAppearance,
    handleImageUpload, handleGeneratePortrait, handleAvatarRuntimeReady, handleAvatarRuntimeError,
    handleRemoveImage,
  } = avatar;
  void starterWardrobeIds;

  const showAvatarDevTools = useMemo(() => isAvatarDevToolsEnabled(), []);
  const [rigAnalysis, setRigAnalysis] = useState<AvatarRigAnalysisResult | null>(null);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [modularTraitLoadStates, setModularTraitLoadStates] = useState<Partial<Record<AvatarTraitGroupId, TraitGroupLoadState>>>({});
  const [itemCatalogLookup, setItemCatalogLookup] = useState<ItemDefinitionLookup | null>(null);
  const attemptedCatalogKeyRef = useRef<string | null>(null);
  const prevCatalogScopeRef = useRef<{ userId: string; charId: string | null }>({ userId: '', charId: null });
  const resolvedAvatarModelUrl = importedModelUrl ?? currentAvatar.model_url;
  useEffect(() => { setAvatarLoadFailed(false); }, [resolvedAvatarModelUrl]);

  const {
    inventory, inventoryV2, abstractResources, inventoryLoad, setInventoryLoadInfo,
    handleInventoryChange, handleResourcesChange, hydrateInventory,
  } = useCharacterInventoryEditor({ onDirty: () => setSagaTreeDirty(true) });

  const archetype = characterArchetype ? getSagaTreeArchetype(characterArchetype) : undefined;
  const essence = essenceProfile ? getSagaTreeEssence(essenceProfile) : undefined;
  const baseSpeciesLabel = getCharacterCreationOptionLabel(sagaTreeRaceOptions, characterRace);
  const speciesDisplayName = characterRace === 'alien' && speciesProfileName.trim() ? speciesProfileName.trim() : baseSpeciesLabel;
  const selectedBackgroundPool = useMemo(() => uniqueSkills(backgroundSkillPool), [backgroundSkillPool]);
  const backgroundPointsUsed = useMemo(() => sumBackgroundSkillPointsUsed(backgroundSkillPoints), [backgroundSkillPoints]);
  const attributes = useMemo(
    () => applySagaTreeAttributeAdvances(baseAttributes, attributeAdvances, characterLevel),
    [attributeAdvances, baseAttributes, characterLevel],
  );
  const skillBuild = useMemo(
    () => ({ freeSkillRanks, backgroundSkillPoints, archetypeTrainingSkill, skillAdvances, specializations }),
    [archetypeTrainingSkill, backgroundSkillPoints, freeSkillRanks, skillAdvances, specializations],
  );
  const finalSkillRanks = useMemo(() => resolveSagaTreeSkillRanksSafe(skillBuild, characterLevel), [characterLevel, skillBuild]);
  const abilityBuild = useCharacterAbilityBuild({ archetype: characterArchetype, essence: essenceProfile, level: characterLevel, onDirty: () => setSagaTreeDirty(true) });
  const { abilities } = abilityBuild;

  const freeSkillPointsUsed = useMemo(() => sagaTreeSkillDefinitions.reduce((sum, skill) => sum + freeSkillRanks[skill.key], 0), [freeSkillRanks]);
  const skillCap = getSagaTreeSkillCap(characterLevel);
  const skillOverflow = useMemo(() => sagaTreeSkillDefinitions.some((skill) => finalSkillRanks[skill.key] > skillCap), [finalSkillRanks, skillCap]);
  const attributeAdvanceLevels = getSagaTreeAttributeAdvanceLevels(characterLevel);
  const attributeAdvanceBudget = getSagaTreeAttributeAdvanceBudget(characterLevel);
  const attributeAdvancesUsed = attributeAdvanceLevels.filter((lvl) => Boolean(attributeAdvances[lvl])).length;
  const attributePointsUsed = getSagaTreeBaseAttributePointsUsed(baseAttributes);
  const attributeDistributionValid = isValidSagaTreeAttributeBuild(baseAttributes, attributeAdvances, characterLevel);
  const speciesTraitCost = getSagaTreeSpeciesTraitCost(speciesTraitInstances.map((i) => i.trait));
  const allowedSpeciesTraitKeys = useMemo(() => new Set(getSagaTreeSpeciesTraitKeysForRace(characterRace)), [characterRace]);
  const speciesTraitInstancesValid = areSpeciesTraitInstancesValid(speciesTraitInstances, allowedSpeciesTraitKeys);
  const speciesTraitsComplete = speciesTraitCost === SAGA_TREE_SPECIES_TRAIT_BUDGET
    && speciesTraitInstancesValid
    && (characterRace !== 'alien' || Boolean(speciesProfileName.trim()));
  const carryCapacity = 5 + 2 * attributes.strength;
  const overloaded = inventoryLoad > carryCapacity;

  useEffect(() => {
    const prev = prevCatalogScopeRef.current;
    const isInitialDraftSave = prev.userId === editorUserId && prev.charId === null && savedCharacterId !== null;
    prevCatalogScopeRef.current = { userId: editorUserId, charId: savedCharacterId };
    if (isInitialDraftSave) return;
    if (prev.userId !== editorUserId || prev.charId !== savedCharacterId) {
      setItemCatalogLookup(null);
      setModularTraitLoadStates({});
      attemptedCatalogKeyRef.current = null;
    }
  }, [editorUserId, savedCharacterId]);

  const equippedBodyDefId = useMemo(() => {
    const bodyInstanceId = inventoryV2?.equipment?.body;
    return bodyInstanceId ? inventoryV2.instances?.[bodyInstanceId]?.definitionId : undefined;
  }, [inventoryV2]);

  useEffect(() => {
    if (!editorUserId || !equippedBodyDefId) return;
    if (getCoreItemDefinition(equippedBodyDefId) || itemCatalogLookup?.(equippedBodyDefId)) return;
    const fetchKey = `${editorUserId}:${savedCharacterId ?? ''}:${equippedBodyDefId}`;
    if (attemptedCatalogKeyRef.current === fetchKey) return;
    attemptedCatalogKeyRef.current = fetchKey;
    let cancelled = false;
    let settled = false;
    void loadCharacterItemCatalog(savedCharacterId, editorUserId)
      .then((next) => { settled = true; if (!cancelled) setItemCatalogLookup(() => next.lookup); })
      .catch(() => { settled = true; });
    return () => {
      cancelled = true;
      if (!settled && attemptedCatalogKeyRef.current === fetchKey) attemptedCatalogKeyRef.current = null;
    };
  }, [editorUserId, savedCharacterId, equippedBodyDefId, itemCatalogLookup]);

  const equippedArmorOutfitId = useMemo(() => {
    const bodyInstanceId = inventoryV2?.equipment?.body;
    const inst = bodyInstanceId ? inventoryV2?.instances?.[bodyInstanceId] : undefined;
    if (!inst) return null;
    const def = itemCatalogLookup?.(inst.definitionId) ?? getCoreItemDefinition(inst.definitionId);
    return resolveInventoryArmorOutfitId({ id: inst.definitionId, name: def?.name, category: def?.type });
  }, [inventoryV2, itemCatalogLookup]);
  const movement = overloaded ? 6 : 9;
  const experienceBonus = getSagaTreeExperienceBonus(characterLevel);
  const health = 12 + 2 * attributes.endurance + 2 * experienceBonus;
  const defense = 10 + attributes.dexterity + experienceBonus + Math.max(finalSkillRanks.melee, finalSkillRanks.acrobatics);
  const recovery = attributes.endurance + experienceBonus;
  const derivedStatCards = useMemo(
    () => buildSagaTreeDerivedStatCards({ attributes, finalSkillRanks, experienceBonus, level: characterLevel, overloaded }),
    [attributes, characterLevel, experienceBonus, finalSkillRanks, overloaded],
  );

  const backgroundComplete = backgroundTemplateId !== undefined
    && Boolean(backgroundName.trim()) && selectedBackgroundPool.length === 4
    && isValidBackgroundSkillPoints(backgroundSkillPoints, selectedBackgroundPool)
    && isSagaTreeSkillKey(specializationSkill) && (backgroundSkillPoints[specializationSkill] ?? 0) > 0
    && Boolean(specializationName.trim()) && Boolean(milieuAccess.trim())
    && Boolean(contact.trim()) && Boolean(complication.trim()) && Boolean(communication.trim());
  const genderReadingComplete = Boolean(genderReading);
  const startSkillBuild = useMemo(
    () => ({ freeSkillRanks, backgroundSkillPoints, archetypeTrainingSkill }),
    [archetypeTrainingSkill, backgroundSkillPoints, freeSkillRanks],
  );
  const skillsComplete = Boolean(archetypeTrainingSkill)
    && freeSkillPointsUsed === SAGA_TREE_START_FREE_SKILL_POINTS
    && backgroundPointsUsed === SAGA_TREE_START_BACKGROUND_SKILL_POINTS
    && isValidStartSkillBuild(startSkillBuild, selectedBackgroundPool, characterArchetype)
    && isValidSagaTreeSkillDevelopment(startSkillBuild, skillAdvances, specializations, characterLevel)
    && !skillOverflow;
  const valuesSubTabComplete: Record<ValuesSubTab, boolean> = {
    archetype: Boolean(characterArchetype && archetypeTrainingSkill),
    essenz: Boolean(essenceProfile),
    attributes: attributeDistributionValid && skillsComplete,
    background: backgroundComplete,
    details: Boolean(notes.trim()) || personalityTraits.length > 0 || ideals.length > 0 || bonds.length > 0 || flaws.length > 0,
    abilities: Boolean(characterArchetype && abilityBuild.level1EssenceAbilityId),
  };

  const collectValidationProblems = (): ValidationProblem[] =>
    collectCharacterValidationErrorMessages({
      characterName, ruleset, genderReadingComplete,
      speciesTraitCostOk: !(speciesTraitCost !== SAGA_TREE_SPECIES_TRAIT_BUDGET),
      speciesTraitBudget: SAGA_TREE_SPECIES_TRAIT_BUDGET,
      characterRace, speciesProfileName, speciesTraitInstancesValid,
      backgroundComplete, attributeDistributionValid,
      startAttributeBonusBudget: SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET,
      characterLevel, attributeBonusCap: SAGA_TREE_ATTRIBUTE_BONUS_CAP,
      characterArchetype, skillsComplete, essenceProfile,
  // Cleanly forward validation check with exact German copy: Speziesmerkmale im Wert von genau / Basis-Bonuspunkte (+0 bis +4)
    });

  const validationProblems = collectValidationProblems();
  const sheetIsComplete = validationProblems.length === 0
    && Boolean(characterArchetype) && Boolean(essenceProfile) && Boolean(archetypeTrainingSkill)
    && isSagaTreeSkillKey(specializationSkill) && Boolean(genderReading) && speciesTraitsComplete;
  const tabsWithOpenGaps = new Set(validationProblems.map((p) => p.tab));
  const incompleteMainTabs = new Set(validationAttempted ? validationProblems.map((p) => p.tab) : []);
  const incompleteValuesSubTabs = new Set<ValuesSubTab>(
    validationAttempted ? validationProblems.map((p) => p.valuesSubTab).filter((s): s is ValuesSubTab => Boolean(s)) : [],
  );
  const messagesForTab = (tab: EditorTab) => validationProblems.filter((p) => p.tab === tab).map((p) => p.message);
  const messagesForValuesSubTab = (sub: ValuesSubTab) => validationProblems.filter((p) => p.valuesSubTab === sub).map((p) => p.message);
  const tabGapClass = (tab: EditorTab) => (incompleteMainTabs.has(tab) ? 'text-destructive data-[state=active]:text-destructive' : undefined);
  const valuesSubGapClass = (sub: ValuesSubTab) => (incompleteValuesSubTabs.has(sub) ? 'text-destructive data-[state=active]:text-destructive' : undefined);

  const buildSagaTreeProfile = (): SagaTreeProfileDto => ({
    archetype: characterArchetype,
    essence: essenceProfile,
    speciesTraitInstances: speciesTraitInstances.map((instance) => ({
      trait: instance.trait,
      ...(instance.option ? { option: instance.option } : {}),
      source: 'species-creation',
      acquiredAtLevel: 1,
    })),
    speciesProfile: characterRace === 'alien' ? { name: speciesProfileName.trim(), bodyDescription: speciesBodyDescription.trim() } : undefined,
    backgroundTemplateId: backgroundTemplateId ?? null,
    background: {
      name: backgroundName.trim(),
      skillPool: selectedBackgroundPool,
      trainedSkills: backgroundSkillPointsToTrainedSkills(backgroundSkillPoints),
      backgroundSkillPoints,
      specialization: isSagaTreeSkillKey(specializationSkill)
        ? { skill: specializationSkill, name: specializationName.trim(), source: 'background', acquiredAtLevel: 1 }
        : undefined,
      milieuAccess: milieuAccess.trim(),
      contact: contact.trim(),
      complication: complication.trim(),
      communication: communication.trim(),
    },
    archetypeTrainingSkill,
    freeSkillRanks,
    skillAdvances: skillAdvances.length > 0 ? skillAdvances : undefined,
    specializations: specializations.length > 0 ? specializations : undefined,
    baseAttributes,
    attributeAdvances,
    presetReleaseMode, ...abilityBuild.profileFields,
    drive: 3,
    momentum: 0,
  });

  const buildPresetSnapshot = () =>
    buildCharacterPresetSnapshot({
      characterName, description, characterArchetype, characterRace, ruleset, characterLevel,
      backgroundStory, notes, personalityTraits, ideals, bonds, flaws, currentAvatar, avatarForPersist,
      headStyle, hairStyle, clothing, genderReading, personalLookProfileId, attributes,
      finalSkillRanks, sagaTreeProfile: buildSagaTreeProfile(), abilities, inventory, portraitUrl,
    });

  const hydrateEditorFromPersistedCharacter = (payload: HydrateCharacterPayload) => {
    const h = resolveHydratedCharacterFields(payload);
    setCharacterName(h.name); setDescription(h.description); setRuleset(h.ruleset); setCharacterLevel(h.level);
    setCharacterRace(normalizeSagaTreeRaceKey(payload.race)); setCharacterArchetype(h.archetype); setEssenceProfile(h.essence);
    setGenderReading(h.genderReading); setPersonalLookProfileId(h.personalLookProfileId); setLookRuntimeReady(false);
    setSpeciesTraitInstances(h.speciesTraitInstances); setSpeciesProfileName(h.speciesProfileName);
    setSpeciesBodyDescription(h.speciesBodyDescription); setBaseAttributes(h.baseAttributes);
    setAttributeAdvances(h.attributeAdvances); setFreeSkillRanks(h.freeSkillRanks);
    setArchetypeTrainingSkill(h.archetypeTrainingSkill); setBackgroundTemplateId(h.backgroundTemplateId);
    setBackgroundName(h.backgroundName); setBackgroundSkillPool(h.backgroundSkillPool);
    setBackgroundSkillPoints(h.backgroundSkillPoints); setSkillAdvances(h.skillAdvances);
    setSpecializations(h.specializations); setSpecializationSkill(h.specializationSkill);
    setSpecializationName(h.specializationName); setMilieuAccess(h.milieuAccess); setContact(h.contact);
    setComplication(h.complication); setCommunication(h.communication);
    hydrateInventory({ inventory: payload.inventory, inventoryV2: payload.inventoryV2, abstractResources: payload.abstractResources });
    setBackgroundStory(h.backgroundStory); setPersonalityTraits(h.personalityTraits); setIdeals(h.ideals);
    setBonds(h.bonds); setFlaws(h.flaws); setNotes(h.notes); setPresetReleaseMode(h.presetReleaseMode); abilityBuild.hydrateFromProfile(payload.profile);
    hydrateAvatarFromAppearance(payload.appearance, payload.portraitUrl);
    setSavedCharacterId(payload.savedCharacterId); setPersistedLevel(payload.persistedLevel);
    setValidationAttempted(h.validationAttempted); clearCharacterEditorBootstrap();
    toast.success(payload.successMessage);
  };

  useEffect(() => {
    if (authUser?.id) { setEditorUserId(authUser.id); return; }
    let cancelled = false; void getAuthenticatedUserId().then((id) => { if (!cancelled) setEditorUserId(id); }).catch(() => {}); return () => { cancelled = true; };
  }, [authUser?.id]);

  const applyRacePreset = (race: string, resetTraits = false) => {
    const allowed = new Set(getSagaTreeSpeciesTraitKeysForRace(race));
    setSpeciesTraitInstances(resetTraits ? [] : retainSpeciesTraitInstancesForRace(speciesTraitInstances, allowed));
    setCharacterRace(race);
    applyAppearancePreset(race);
  };

  useEffect(() => {
    if (bootstrapAppliedRef.current) return;
    const bootstrap = takeCharacterEditorBootstrap();
    const storedEditId = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('sagatree:character-edit-id') : null;
    if (storedEditId) sessionStorage.removeItem('sagatree:character-edit-id');
    const editCharacterId = bootstrap?.kind === 'character-edit' ? bootstrap.characterId : storedEditId;
    if (bootstrap?.kind === 'starting-template' || bootstrap?.kind === 'npc-promotion' || bootstrap || editCharacterId) {
      const applied = runCharacterEditorBootstrap(bootstrap, editCharacterId, {
        hydrateEditorFromPersistedCharacter, setAppliedVorlage, setCharacterLevel, setCharacterArchetype,
        setEssenceProfile, setBaseAttributes, setAttributeAdvances, setFreeSkillRanks, setArchetypeTrainingSkill,
        setBackgroundTemplateId, setBackgroundName, setBackgroundSkillPool, setBackgroundSkillPoints,
        setSkillAdvances, setSpecializationSkill, setSpecializationName, setSpecializations,
        setCharacterName, setDescription, setCharacterRace, setNotes, setSpeciesProfileName,
        setNpcPromotionPlan, setValidationAttempted, resolveStartingTemplate: getSagaTreeStartingTemplate, applyRacePreset,
      });
      if (applied) bootstrapAppliedRef.current = true;
    }
  }, []);

  const loreContext = useMemo(
    () => buildCharacterLoreContext({
      ruleset, characterName, description, backgroundName, archetypeLabel: archetype?.label ?? '',
      speciesDisplayName, essenceLabel: essence?.label, characterLevel, attributes, abilities,
      inventory, currentAvatar, headStyle, hairStyle, clothing, personalityTraits, ideals, bonds, flaws,
    }),
    [abilities, archetype, attributes, backgroundName, bonds, characterLevel, characterName, clothing, currentAvatar, description, essence, flaws, hairStyle, headStyle, ideals, inventory, personalityTraits, ruleset, speciesDisplayName],
  );
  const rulesetLabel = getCharacterCreationOptionLabel(characterRulesetOptions, ruleset);

  const resetBackgroundMechanics = () => {
    setBackgroundName('');
    setBackgroundSkillPool(['', '', '', '']);
    setBackgroundSkillPoints({});
    setSpecializationSkill('');
    setSpecializationName('');
    setSpecializations((current) => current.filter((entry) => entry.source !== 'background'));
  };

  const handleRulesetChange = (value: string) => {
    if (!isCharacterRulesetKey(value)) return;
    const next = value === 'dnd-5.5e' ? 'dnd-5.5e' : 'sagatree-core';
    if (next === ruleset) return;
    setRuleset(next); setCharacterArchetype(undefined); setEssenceProfile(undefined); abilityBuild.resetForArchetypeOrEssence();
    setArchetypeTrainingSkill(undefined); setFreeSkillRanks(createEmptySagaTreeSkillRanks());
    setSkillAdvances([]); setSpecializations([]); setBackgroundTemplateId(undefined);
    resetBackgroundMechanics(); setMilieuAccess(''); setContact(''); setComplication(''); setCommunication('');
    setSpeciesTraitInstances([]); setSpeciesProfileName(''); setSpeciesBodyDescription('');
    setBaseAttributes(INITIAL_ATTRIBUTES); setAttributeAdvances({}); applyRacePreset('human', true);
    if (value === 'dnd-5.5e') toast.info('D&D 5.5e: Der vollständige Erstellungsflow folgt demnächst in diesem Editor.');
  };

  const handleArchetypeChange = (value: string) => {
    if (!isSagaTreeArchetypeKey(value)) return;
    if (value !== characterArchetype) abilityBuild.resetForArchetypeOrEssence();
    setCharacterArchetype(value);
    if (archetypeTrainingSkill && !getSagaTreeArchetype(value)?.skills.includes(archetypeTrainingSkill)) {
      setArchetypeTrainingSkill(undefined);
    }
  };
  const handleEssenceChange = (value: string) => { if (!isSagaTreeEssenceKey(value)) return; if (value !== essenceProfile) abilityBuild.resetForArchetypeOrEssence(); setEssenceProfile(value); };

  const applyBackgroundSpecialization = (skill: SkillSlot, name: string) => {
    setSpecializationSkill(skill);
    setSpecializationName(name);
    setSpecializations((current) => syncBackgroundSpecialization(current, skill, name));
  };

  const handleBackgroundTemplateSelect = (templateId: string | null) => {
    setBackgroundTemplateId(templateId);
    setSelectedSkill(undefined);
    const template = templateId === null ? null : getSagaTreeBackgroundTemplate(templateId);
    if (!template) {
      if (templateId !== null) setBackgroundTemplateId(null);
      resetBackgroundMechanics();
      return;
    }
    setBackgroundName(template.name);
    setBackgroundSkillPool([template.skillPool[0], template.skillPool[1], template.skillPool[2], template.skillPool[3]]);
    setBackgroundSkillPoints({});
    setSpecializationSkill('');
    setSpecializationName('');
    setSpecializations((current) => current.filter((entry) => entry.source !== 'background'));
  };

  const handleBackgroundSkillPointsChange = (points: SagaTreeBackgroundSkillPoints) => {
    setBackgroundSkillPoints(points);
    if (isSagaTreeSkillKey(specializationSkill) && (points[specializationSkill] ?? 0) <= 0) {
      setSpecializationSkill(''); setSpecializationName('');
      setSpecializations((current) => current.filter((entry) => entry.source !== 'background'));
    }
  };

  const updateBackgroundPool = (index: number, value: string) => {
    if (!isSagaTreeSkillKey(value) || index < 0 || index > 3) return;
    const previous = backgroundSkillPool[index];
    const next: BackgroundSkillPool = [backgroundSkillPool[0], backgroundSkillPool[1], backgroundSkillPool[2], backgroundSkillPool[3]];
    next[index] = value;
    setBackgroundSkillPool(next);
    if (previous && previous !== value) {
      setBackgroundSkillPoints((current) => {
        const nextPoints = { ...current };
        if (nextPoints[previous]) delete nextPoints[previous];
        if (!next.includes(previous) && specializationSkill === previous) {
          setSpecializationSkill(''); setSpecializationName('');
          setSpecializations((specs) => specs.filter((entry) => entry.source !== 'background'));
        }
        return nextPoints;
      });
    }
  };

  const setAttribute = (attribute: SagaTreeAttributeKey, value: string) =>
    setBaseAttributes((current) => ({ ...current, [attribute]: parseStartAttribute(value) }));
  const setAttributeAdvance = (advanceLevel: SagaTreeAttributeAdvanceLevel, attribute: SagaTreeAttributeKey) => {
    if (!canAssignSagaTreeAttributeAdvance(baseAttributes, attributeAdvances, characterLevel, advanceLevel, attribute)) return;
    setAttributeAdvances((current) => ({ ...current, [advanceLevel]: attribute }));
  };

  const [connectedAttribute, setConnectedAttribute] = useState<SagaTreeAttributeKey | null>(null);
  const [hoveredAttribute, setHoveredAttribute] = useState<SagaTreeAttributeKey | null>(null);
  const activeAttribute = hoveredAttribute ?? connectedAttribute;
  const attributeConnectorAnimated = activeAttribute !== null && activeAttribute === connectedAttribute;
  const attributeDerivedTargets = useMemo(
    () => computeAttributeDerivedTargets(attributes, finalSkillRanks),
    [attributes, finalSkillRanks],
  );
  const { connectedTargetSelectors, dimmedDerivedCards, visibleDerivedCards } = useMemo(
    () => resolveDerivedCardSplits(activeAttribute, attributeDerivedTargets, derivedStatCards),
    [activeAttribute, attributeDerivedTargets, derivedStatCards],
  );
  useEffect(() => {
    if (!connectedAttribute) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-attr-card],[data-derived-card],[data-attr-connector],[data-slot="select-content"],[data-radix-popper-content-wrapper],[role="listbox"]')) return;
      setConnectedAttribute(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [connectedAttribute]);

  const handleSaveCharacter = async () => {
    const problems = collectValidationProblems();
    if (!characterName.trim()) {
      setValidationAttempted(true); setActiveTab('info');
      toast.error('Mindestens einen Namen vergeben, um zu speichern.');
      return;
    }
    if (ruleset === 'dnd-5.5e') {
      setValidationAttempted(true); setActiveTab('info');
      toast.error('D&D 5.5e ist in diesem Editor noch nicht verfügbar. Wähle SagaTree Core.');
      return;
    }
    const isComplete = problems.length === 0 && Boolean(characterArchetype) && Boolean(essenceProfile)
      && Boolean(archetypeTrainingSkill) && isSagaTreeSkillKey(specializationSkill) && Boolean(genderReading) && speciesTraitsComplete;
    const sheetStatus: CharacterSheetStatus = isComplete ? 'complete' : 'incomplete';
    if (!isComplete) setValidationAttempted(true);
    const sagaTreeProfile = buildSagaTreeProfile();
    setSaving(true);
    const priorModelUrl = importedModelUrl;
    let avatarForSave = avatarForPersist;
    try {
      trackActivity(`Character Editor: Charakter "${characterName}" wird gespeichert`);
      if (isComplete) {
        try {
          const exportArtifact = await materializeAvatarSaveExport({
            avatar: avatarForPersist, characterId: savedCharacterId, runtimeOverlays: [],
            sourceModelUrl: resolveAvatarModelUrl(avatarForPersist),
          });
          avatarForSave = { ...avatarForPersist, model_url: exportArtifact.modelUrl, model_format: 'glb' };
          setImportedModelUrl(exportArtifact.modelUrl);
        } catch (exportError) {
          console.error('Avatar save export error:', exportError);
          setImportedModelUrl(priorModelUrl);
          toast.error(exportError instanceof Error ? exportError.message : 'Avatar-Export fehlgeschlagen. Entwurf bleibt erhalten.');
          return;
        }
      }
      const savePayload = {
        name: characterName.trim(),
        description: description.trim(),
        class: characterArchetype ?? '',
        race: characterRace,
        ruleset_key: ruleset,
        dnd_background: null as null,
        level: characterLevel,
        sheet_status: sheetStatus,
        background_story: backgroundStory.trim() || undefined,
        notes: notes.trim(),
        personality_traits: personalityTraits.length > 0 ? personalityTraits : undefined,
        ideals: ideals.length > 0 ? ideals : undefined,
        bonds: bonds.length > 0 ? bonds : undefined,
        flaws: flaws.length > 0 ? flaws : undefined,
        appearance: {
          body_size: avatarForSave.body.size, height: avatarForSave.body.height,
          face_features: avatarForSave.traits.head ?? headStyle, hair_style: avatarForSave.traits.hair ?? hairStyle,
          hair_color: avatarForSave.colors.hair, skin_tone: avatarForSave.colors.skin,
          clothing: avatarForSave.traits.clothing ?? clothing, gender_reading: genderReading,
          personal_look_profile_id: personalLookProfileId, avatar: avatarForSave,
        },
        attributes, skills: finalSkillRanks, sagatree_profile: sagaTreeProfile, abilities,
        inventory, inventory_v2: inventoryV2, abstractResources, portrait_url: portraitUrl || undefined,
      };
      const previousLevel = persistedLevel ?? characterLevel;
      const savedCharacter = savedCharacterId
        ? await characterService.updateCharacter(savedCharacterId, savePayload)
        : await characterService.createCharacter(savePayload);
      setSavedCharacterId(savedCharacter.id);
      setPersistedLevel(savedCharacter.level);
      setSagaTreeDirty(false);
      if (!isComplete) setValidationAttempted(true);
      const resolved = resolveSagaTreeAttributeBuildState(savedCharacter.attributes, savedCharacter.sagaTreeProfile);
      setBaseAttributes(resolved.baseAttributes);
      setAttributeAdvances(resolved.attributeAdvances);
      if (savedCharacter.sagaTreeProfile.presetReleaseMode === 'auto' || savedCharacter.sagaTreeProfile.presetReleaseMode === 'manual') {
        setPresetReleaseMode(savedCharacter.sagaTreeProfile.presetReleaseMode);
      }
      if (isComplete && presetReleaseMode === 'auto' && savedCharacter.level > previousLevel) {
        const autoReleased = await characterPresetService.maybeAutoReleaseVersion({
          characterId: savedCharacter.id, previousLevel, snapshot: buildPresetSnapshot(), releaseMode: 'auto',
        });
        toast.success(autoReleased ? `Charakter gespeichert · Preset Level ${savedCharacter.level} freigegeben` : t('editors.character.saved'));
      } else {
        toast.success(isComplete ? t('editors.character.saved') : 'Unvollständig gespeichert — offene Tabs sind rot markiert.');
      }
      trackActivity(`Character Editor: Charakter "${characterName}" gespeichert (ID: ${savedCharacter.id})`);
      if (npcPromotionPlan?.kind === 'compact-to-full' && isComplete) {
        try {
          await promoteNpcCreatureCompactToFull({ definitionId: npcPromotionPlan.sourceDefinitionId, fullSheet: { ...savePayload, id: savedCharacter.id } });
          setNpcPromotionPlan(null);
          toast.success('Figur als vollständiger Charakterbogen gespeichert');
        } catch (promoteError) {
          console.error('Compact→Full promotion failed:', promoteError);
          toast.error(promoteError instanceof Error ? promoteError.message : 'Charakter gespeichert, aber Figur konnte nicht ausgebaut werden.');
        }
      }
    } catch (error) {
      console.error('Character save error:', error);
      toast.error(error instanceof Error ? error.message : t('editors.character.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleTabChange = (value: string) => {
    if (!isEditorTab(value)) return;
    setActiveTab(value);
    if (value === 'values') setActiveValuesSubTab('archetype');
    setConnectedAttribute(null); setHoveredAttribute(null);
  };
  const handleValuesSubTabChange = (value: string) => { if (isValuesSubTab(value)) { setActiveValuesSubTab(value); setConnectedAttribute(null); setHoveredAttribute(null); } };
  const handleSettingsSubTabChange = (value: string) => { if (isSettingsSubTab(value)) setActiveSettingsSubTab(value); };
  const totalStartSkillPoints = freeSkillPointsUsed + backgroundPointsUsed + (archetypeTrainingSkill ? 1 : 0);

  return (
    <div className="@container/editor h-full w-full">
      <div className="flex min-h-full w-full flex-col @[768px]/editor:h-full @[768px]/editor:overflow-hidden">
      <div className="mx-auto flex w-full max-w-7xl shrink-0 flex-col gap-2 px-4 pb-2 pt-3 @[768px]/editor:px-5">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div><h1 className="text-xl md:text-2xl">{t('editors.character.title')}</h1></div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={ruleset} onValueChange={handleRulesetChange}>
              <SelectTrigger id="ruleset" size="sm" className="w-[10.5rem] sm:w-52" aria-label={t('editors.character.rulesetAria')}><SelectValue /></SelectTrigger>
              <SelectContent>{characterRulesetOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
            {!sheetIsComplete ? <Badge variant="destructive" data-character-sheet-status="incomplete">{t('editors.character.incomplete')}</Badge> : null}
            <CharacterAssistantButton />
            <Button variant="outline" onClick={() => trackActivity('Character Editor: Vorschau fokussiert')}><Eye className="mr-2 h-4 w-4" />{t('editors.character.preview')}</Button>
            <Button onClick={handleSaveCharacter} disabled={saving || uploading} data-avatar-save-export={saving ? 'saving' : 'idle'}><FloppyDisk className="mr-2 h-4 w-4" />{saving ? t('editors.character.saving') : t('editors.character.save')}</Button>
          </div>
        </div>
        {npcPromotionPlan && npcPromotionPlan.unresolvedChoices.length > 0 ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm @[768px]/editor:max-h-36 @[768px]/editor:overflow-y-auto" role="status" data-npc-promotion-unresolved aria-label="Offene Entscheidungen">
            <NpcPromotionUnresolvedBanner plan={npcPromotionPlan} />
          </div>
        ) : null}
      </div>

      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 px-4 pb-6 @[768px]/editor:min-h-0 @[768px]/editor:grid-cols-[minmax(0,56fr)_minmax(0,44fr)] @[768px]/editor:gap-5 @[768px]/editor:overflow-hidden @[768px]/editor:px-5 @[768px]/editor:pb-4" data-character-editor-split="true">
        <Card className="flex min-w-0 flex-col @[768px]/editor:h-full @[768px]/editor:min-h-0 @[768px]/editor:overflow-y-auto" data-character-editor-stage="true">
          <CardHeader className="space-y-2 pb-2 pt-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="text-xs text-muted-foreground">{rulesetLabel}</p>
                {appliedVorlage ? <AppliedVorlageBadge vorlage={appliedVorlage} /> : null}
              </div>
              <Badge variant="outline">Drive 3 / 5</Badge>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <div className="flex items-center gap-2"><Input id="name" className="min-w-0 flex-1" placeholder={t('editors.character.namePlaceholder')} value={characterName} onChange={(e) => setCharacterName(e.target.value)} /></div>
              </div>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1 space-y-1.5"><Label htmlFor="gender-reading">{t('editors.character.gender')}</Label><GenderReadingSelect id="gender-reading" value={genderReading} onValueChange={setGenderReading} className="w-full" invalid={validationAttempted && !genderReadingComplete} /></div>
                <div className="w-[4.5rem] shrink-0 space-y-1.5 sm:w-20"><Label htmlFor="level">{t('editors.character.level')}</Label><Select value={String(characterLevel)} onValueChange={(v) => setCharacterLevel(Number.parseInt(v, 10))}><SelectTrigger id="level" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => <SelectItem key={lvl} value={String(lvl)}>{lvl}</SelectItem>)}</SelectContent></Select></div>
              </div>
              {validationAttempted && !genderReadingComplete && <p className="text-xs text-destructive">{t('editors.character.genderError')}</p>}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {meshyUi?.job && isMeshyAvatarJobBusy(meshyUi.job.status) ? (
              <div className="relative aspect-[4/5] max-h-[min(60vh,560px)] overflow-hidden rounded-lg border border-border bg-[#0B1220] shadow-inner">
                <AvatarMeshyGeneratingOverlay fillHost progress={meshyUi.displayProgress} pollHealth={meshyUi.pollHealth} statusLabel={meshyUi.job.status === 'rigging' ? (meshyUi.displayProgress >= 99 ? 'Modell wird gespeichert…' : meshyUi.displayProgress >= 95 ? 'Skelett wird vorbereitet…' : 'Modell wird optimiert…') : meshyUi.job.status === 'queued' ? 'In Warteschlange…' : (meshyUi.displayProgress >= 95 ? 'Meshy finalisiert…' : 'Charakter wird erzeugt…')} />
              </div>
            ) : (
              <AvatarSurfaceViewer
                surface="sheet"
                surfaceRef={{ characterId: savedCharacterId ?? 'draft', displayName: characterName.trim() || t('editors.character.fallbackName'), portraitUrl: portraitUrl || undefined, modelUrl: importedModelUrl ?? currentAvatar.model_url }}
                avatar={currentAvatar} speciesId={effectiveTemplateSpeciesId} equippedArmorOutfitId={equippedArmorOutfitId}
                onModularTraitLoadState={(event) => setModularTraitLoadStates((prev) => ({ ...prev, [event.groupId]: mapModularTraitLoadStateEvent(event) }))}
                canvasRef={avatarCanvasRef} captureApiRef={portraitCaptureRef} studioRuntimeRef={studioRuntimeRef}
                onRuntimeReady={() => { setAvatarLoadFailed(false); setLookRuntimeReady(true); handleAvatarRuntimeReady(); }}
                onRuntimeError={(message) => { setAvatarLoadFailed(true); handleAvatarRuntimeError(message); }}
                onRigAnalysis={setRigAnalysis} onFaceAnchorsCommitted={commitFaceAnchors} size="lg" className="w-full border-0"
              />
            )}
            {speciesFallbackNoticeDe ? (
              <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground/85" role="status" data-testid="avatar-species-fallback-badge">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span className="min-w-0 break-words">{speciesFallbackNoticeDe}</span>
              </div>
            ) : null}
            <AvatarSourceSelector value={avatarSource} capabilitySummary={sourceCapabilitySummary} disabled={saving} onSelect={requestAvatarSourceChange} />
            {avatarSource === 'sagatree' && templateWarningsDe.length > 0 ? <ul className="space-y-1 rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-foreground" role="status" aria-live="polite" data-template-warnings="true">{templateWarningsDe.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
            {avatarSource === 'import' ? <AvatarImportPanel characterId={savedCharacterId} onKeepOriginal={applyImportOriginalKeep} onConverted={applyBodyConversion} /> : null}
            {avatarSource === 'meshy' ? <AvatarMeshyPanel characterId={savedCharacterId} onJobChange={setMeshyUi} onSuccess={handleMeshySuccess} /> : null}
            {modularGenerateResult ? <AvatarModularGenerateProgress stages={modularGenerateResult.stages} headlineDe={modularGenerateResult.headlineDe} detailDe={modularGenerateResult.detailDe} /> : null}
            {showAvatarDevTools && avatarSource === 'sagatree' && effectiveTemplateSpeciesId === 'human' ? (
              <div className="rounded-md border border-border/80 bg-card/60 p-2.5" data-testid="human-mesh-variant-slot">
                <HumanLiveActMeshVariantSelect value={humanMeshVariant} onChange={setHumanMeshVariant} disabled={saving} devToolsEnabled={showAvatarDevTools} />
              </div>
            ) : null}
            {showAvatarDevTools ? <BaseBodyMorphFixture /> : null}
            <CharacterStageStatsSummary
              showIdentityPills={Boolean(essence?.label || archetype?.label)} essenceProfile={essenceProfile} essenceLabel={essence?.label}
              characterArchetype={characterArchetype} archetypeLabel={archetype?.label}
              health={health} defense={defense} movement={movement} recovery={recovery} attributes={attributes}
              totalStartSkillPoints={totalStartSkillPoints} inventoryLoad={inventoryLoad} carryCapacity={carryCapacity} overloaded={overloaded}
              labels={{
                health: t('editors.character.stats.health'), defense: t('editors.character.stats.defense'),
                movement: t('editors.character.stats.movement'), recovery: t('editors.character.stats.recovery'),
                startSkills: t('editors.character.startSkills'), inventoryLoad: t('editors.character.inventoryLoad'),
              }}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Button variant="outline" onClick={handleGeneratePortrait} disabled={uploading}><Camera className="mr-2 h-4 w-4" />{t('editors.character.portraitGenerate')}</Button>
              <Button variant="outline" onClick={() => fileInputRef.current?.click()} disabled={uploading}><UploadSimple className="mr-2 h-4 w-4" />{t('editors.character.portraitUpload')}</Button>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </div>
            <div className="space-y-2" aria-live="polite" aria-busy={uploading || portraitIntakeStatus === 'optimizing' || portraitIntakeStatus === 'previewing'}>
              {(portraitPreviewUrl || portraitUrl) ? (
                <div className="flex items-center gap-3 rounded-lg border border-border p-2">
                  <img src={portraitPreviewUrl || portraitUrl} alt={portraitPreviewUrl ? t('editors.character.portraitPreviewAlt') : t('editors.character.portraitFallbackAlt')} className="h-14 w-14 rounded-md object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{t('editors.character.portraitLabel')}</p>
                    <p className="truncate text-xs text-muted-foreground">{portraitIntakeStatus === 'idle' || portraitIntakeStatus === 'complete' ? t('editors.character.portraitFallbackHint') : portraitIntakeStatusLabelDe}</p>
                  </div>
                  {portraitIntakeCanRetry ? <Button size="sm" variant="outline" onClick={() => void retryPortraitOptimize()} disabled={uploading} aria-label={t('editors.character.portraitRetryAria')}>{t('editors.character.portraitRetry')}</Button> : null}
                  {(portraitIntakeStatus === 'optimizing' || portraitIntakeStatus === 'previewing' || portraitIntakeStatus === 'uploading') ? <Button size="sm" variant="ghost" onClick={abortPortraitOptimize} aria-label={t('editors.character.portraitCancelAria')}>{t('editors.character.portraitCancel')}</Button> : null}
                  {portraitUrl && portraitIntakeStatus !== 'optimizing' && portraitIntakeStatus !== 'previewing' ? <Button size="sm" variant="ghost" onClick={handleRemoveImage} aria-label={t('editors.character.portraitRemoveAria')}><X className="h-4 w-4" /></Button> : null}
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="flex min-w-0 flex-col @[768px]/editor:h-full @[768px]/editor:min-h-0 @[768px]/editor:overflow-hidden" data-character-editor-controls="true">
          <CardContent className="@container/controls flex min-h-0 flex-1 flex-col scroll-pt-28 pt-0 @[560px]/controls:scroll-pt-16 @[768px]/editor:overflow-y-auto" data-character-editor-controls-scroll="true">
            <Tabs value={activeTab} onValueChange={handleTabChange}>
              <div className="sticky top-0 z-20 -mx-6 mb-4 border-b border-border bg-card px-6 pb-2 pt-4">
                <TabsList className="grid h-auto w-full grid-cols-2 gap-1 @[340px]/controls:grid-cols-3 @[560px]/controls:grid-cols-5">
                  <TabsTrigger value="info" className={cn('px-1 py-2 text-xs md:px-2 md:text-sm', tabGapClass('info'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.tabs.info')}{tabsWithOpenGaps.has('info') ? <IncompleteTabHint label={t('editors.character.tabs.info')} messages={messagesForTab('info')} /> : null}</span></TabsTrigger>
                  <TabsTrigger value="values" className={cn('px-1 py-2 text-xs md:px-2 md:text-sm', tabGapClass('values'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.tabs.values')}{tabsWithOpenGaps.has('values') ? <IncompleteTabHint label={t('editors.character.tabs.values')} messages={messagesForTab('values')} /> : null}</span></TabsTrigger>
                  <TabsTrigger value="appearance" className={cn('px-1 py-2 text-xs md:px-2 md:text-sm', tabGapClass('appearance'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.tabs.appearance')}{tabsWithOpenGaps.has('appearance') ? <IncompleteTabHint label={t('editors.character.tabs.appearance')} messages={messagesForTab('appearance')} /> : null}</span></TabsTrigger>
                  <TabsTrigger value="inventory" className={cn('px-1 py-2 text-xs md:px-2 md:text-sm', tabGapClass('inventory'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.tabs.inventory')}{tabsWithOpenGaps.has('inventory') ? <IncompleteTabHint label={t('editors.character.tabs.inventory')} messages={messagesForTab('inventory')} /> : null}</span></TabsTrigger>
                  <TabsTrigger value="settings" className={cn('px-1 py-2 text-xs md:px-2 md:text-sm', tabGapClass('settings'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.tabs.settings')}{tabsWithOpenGaps.has('settings') ? <IncompleteTabHint label={t('editors.character.tabs.settings')} messages={messagesForTab('settings')} /> : null}</span></TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="info" className="space-y-6">
                <div className="space-y-2"><Label id="species-label">{t('editors.character.speciesLabel')}</Label><SpeciesCarousel selectedRace={characterRace} onSelect={applyRacePreset} labelledBy="species-label" /></div>
                <SpeciesTraitsPanel species={characterRace} traitInstances={speciesTraitInstances} speciesProfileName={speciesProfileName} speciesBodyDescription={speciesBodyDescription} validationAttempted={validationAttempted} onTraitInstancesChange={setSpeciesTraitInstances} onSpeciesProfileNameChange={setSpeciesProfileName} onSpeciesBodyDescriptionChange={setSpeciesBodyDescription} alienBodyBaseSlot={characterRace === 'alien' && avatarSource === 'sagatree' ? <AlienBodyBaseSelector value={avatarBodyFamily ?? 'standard'} onChange={applyAlienBodyFamily} disabled={saving} /> : null} />
              </TabsContent>

              <TabsContent value="values" className="space-y-6">
                <Tabs value={activeValuesSubTab} onValueChange={handleValuesSubTabChange}>
                  <TabsList className="grid h-auto w-full grid-cols-2 gap-1 @[340px]/controls:grid-cols-3">
                    <TabsTrigger value="archetype" className={cn('px-2 py-2 text-xs @[680px]/controls:px-3 @[680px]/controls:text-sm', valuesSubGapClass('archetype'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.subTabs.archetype')}{valuesSubTabComplete.archetype ? <CheckCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : <IncompleteTabHint label={t('editors.character.subTabs.archetype')} messages={messagesForValuesSubTab('archetype')} />}</span></TabsTrigger>
                    <TabsTrigger value="essenz" className={cn('px-2 py-2 text-xs @[680px]/controls:px-3 @[680px]/controls:text-sm', valuesSubGapClass('essenz'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.subTabs.essence')}{valuesSubTabComplete.essenz ? <CheckCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : <IncompleteTabHint label={t('editors.character.subTabs.essence')} messages={messagesForValuesSubTab('essenz')} />}</span></TabsTrigger>
                    <TabsTrigger value="attributes" className={cn('px-2 py-2 text-xs @[680px]/controls:px-3 @[680px]/controls:text-sm', valuesSubGapClass('attributes'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.subTabs.attributes')}{valuesSubTabComplete.attributes ? <CheckCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : <IncompleteTabHint label={t('editors.character.subTabs.attributes')} messages={messagesForValuesSubTab('attributes')} />}</span></TabsTrigger>
                    <TabsTrigger value="abilities" className={cn('px-2 py-2 text-xs @[680px]/controls:px-3 @[680px]/controls:text-sm', valuesSubGapClass('abilities'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.subTabs.abilities')}{valuesSubTabComplete.abilities ? <CheckCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}</span></TabsTrigger>
                    <TabsTrigger value="background" className={cn('px-2 py-2 text-xs @[680px]/controls:px-3 @[680px]/controls:text-sm', valuesSubGapClass('background'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.subTabs.background')}{valuesSubTabComplete.background ? <CheckCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : <IncompleteTabHint label={t('editors.character.subTabs.background')} messages={messagesForValuesSubTab('background')} />}</span></TabsTrigger>
                    <TabsTrigger value="details" className={cn('px-2 py-2 text-xs @[680px]/controls:px-3 @[680px]/controls:text-sm', valuesSubGapClass('details'))}><span className="inline-flex items-center gap-1.5">{t('editors.character.subTabs.details')}{valuesSubTabComplete.details ? <CheckCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}</span></TabsTrigger>
                  </TabsList>

                  <CharacterAttributesTab
                    characterArchetype={characterArchetype} characterLevel={characterLevel} attributes={attributes} baseAttributes={baseAttributes}
                    freeSkillRanks={freeSkillRanks} onFreeRanksChange={setFreeSkillRanks} selectedBackgroundPool={selectedBackgroundPool}
                    backgroundSkillPoints={backgroundSkillPoints} archetypeTrainingSkill={archetypeTrainingSkill}
                    skillAdvances={skillAdvances} onSkillAdvancesChange={setSkillAdvances} specializations={specializations}
                    onSpecializationsChange={setSpecializations} selectedSkill={selectedSkill} onSelectedSkillChange={setSelectedSkill}
                    attributePointsUsed={attributePointsUsed} attributeAdvanceBudget={attributeAdvanceBudget}
                    attributeAdvancesUsed={attributeAdvancesUsed} attributeAdvanceLevels={attributeAdvanceLevels}
                    attributeAdvances={attributeAdvances} attributeDistributionValid={attributeDistributionValid}
                    setAttribute={setAttribute} setAttributeAdvance={setAttributeAdvance}
                    connectedAttribute={connectedAttribute} setConnectedAttribute={setConnectedAttribute} setHoveredAttribute={setHoveredAttribute}
                    finalSkillRanks={finalSkillRanks} activeAttribute={activeAttribute} attributeConnectorAnimated={attributeConnectorAnimated}
                    connectedTargetSelectors={connectedTargetSelectors} visibleDerivedCards={visibleDerivedCards} dimmedDerivedCards={dimmedDerivedCards}
                  />

                  <TabsContent value="background" className="mt-4 space-y-7">
                    <CharacterBackgroundPanel
                      backgroundTemplateId={backgroundTemplateId} backgroundName={backgroundName} skillPool={backgroundSkillPool}
                      backgroundSkillPoints={backgroundSkillPoints} onBackgroundSkillPointsChange={handleBackgroundSkillPointsChange}
                      specializationSkill={specializationSkill} specializationName={specializationName}
                      milieuAccess={milieuAccess} contact={contact} complication={complication} communication={communication}
                      complete={backgroundComplete} onTemplateSelect={handleBackgroundTemplateSelect} onBackgroundNameChange={setBackgroundName}
                      onPoolSkillChange={updateBackgroundPool}
                      onSpecializationSkillChange={(skill) => {
                        if (!skill) return applyBackgroundSpecialization('', '');
                        applyBackgroundSpecialization(skill, isSagaTreeSkillKey(specializationSkill) && specializationSkill === skill ? specializationName : '');
                      }}
                      onSpecializationNameChange={(name) => applyBackgroundSpecialization(specializationSkill, name)}
                      onSpecializationApply={(skill, name) => applyBackgroundSpecialization(skill, name)}
                      onMilieuAccessChange={setMilieuAccess} onContactChange={setContact} onComplicationChange={setComplication} onCommunicationChange={setCommunication}
                    />
                    <Separator />
                    <section className="space-y-4">
                      <div><h3 className="font-semibold">{t('editors.character.backstory')}</h3><p className="text-sm text-muted-foreground">{t('editors.character.backstoryDesc')}</p></div>
                      <CharacterBackgroundComposer value={backgroundStory} context={loreContext} onChange={setBackgroundStory} />
                    </section>
                  </TabsContent>

                  <TabsContent value="details" className="mt-4 space-y-7">
                    <details className="rounded-lg border border-border bg-muted/10 p-4"><summary className="cursor-pointer font-medium">{t('editors.character.optionalDetails')}</summary><div className="mt-5 space-y-5"><CharacterTraitEditor id="personality" label={t('editors.character.traits.personality')} category="personality" values={personalityTraits} context={loreContext} onChange={setPersonalityTraits} /><CharacterTraitEditor id="ideals" label={t('editors.character.traits.ideals')} category="ideals" values={ideals} context={loreContext} onChange={setIdeals} /><CharacterTraitEditor id="bonds" label={t('editors.character.traits.bonds')} category="bonds" values={bonds} context={loreContext} onChange={setBonds} /><CharacterTraitEditor id="flaws" label={t('editors.character.traits.flaws')} category="flaws" values={flaws} context={loreContext} onChange={setFlaws} /></div></details>
                    <CharacterNotesSection value={notes} onChange={setNotes} />
                  </TabsContent>

                  <TabsContent value="archetype" className="mt-4">
                    <CharacterArchetypePanel selectedArchetype={characterArchetype} onArchetypeChange={handleArchetypeChange} archetypeTrainingSkill={archetypeTrainingSkill} onArchetypeTrainingSkillChange={setArchetypeTrainingSkill} freeRanks={freeSkillRanks} backgroundSkillPoints={backgroundSkillPoints} attributes={attributes} experienceBonus={experienceBonus} />
                  </TabsContent>
                  <TabsContent value="essenz" className="mt-4"><CharacterEssencePanel selectedEssence={essenceProfile} onEssenceChange={handleEssenceChange} /></TabsContent>
                  <TabsContent value="abilities" className="mt-4"><CharacterAbilitiesPanel archetype={characterArchetype} essence={essenceProfile} level={characterLevel} setting={abilityBuild.abilitySetting} level1EssenceAbilityId={abilityBuild.level1EssenceAbilityId} choicesByLevel={abilityBuild.abilityChoicesByLevel} onSettingChange={abilityBuild.setAbilitySetting} onLevel1EssenceAbilityChange={abilityBuild.setLevel1EssenceAbilityId} onChoiceChange={abilityBuild.setAbilityChoice} onApplyRecommendedPath={abilityBuild.applyRecommendedPath} /></TabsContent>
                </Tabs>
              </TabsContent>

              <TabsContent value="appearance" className="space-y-6">
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{t('editors.character.lookCosmeticTitle')}</p><p className="mt-1 text-sm text-muted-foreground">{t('editors.character.lookCosmeticDesc')}</p></div><Badge variant="outline">{t('editors.character.noStatsBadge')}</Badge></div></div>
                <CharacterLookSelector characterId={savedCharacterId} personalLookProfileId={personalLookProfileId} onPersonalLookProfileIdChange={setPersonalLookProfileId} studioRuntimeRef={studioRuntimeRef} runtimeReady={lookRuntimeReady} disabled={saving} />
                {editorSurfaces.status === 'pending' ? <p className="text-sm text-muted-foreground" data-avatar-capability-pending role="status">{t('editors.character.avatarPending')}</p> : null}
                {!appearanceEditable && editorSurfaces.status !== 'pending' ? <p className="text-sm text-muted-foreground" data-avatar-capability-appearance-hint>{editorSurfaces.limitations[0] ?? t('editors.character.avatarUnavailable')}</p> : null}
                {editorSurfaces.status !== 'pending' ? (
                  <AvatarMorphEditorPanels
                    morph={avatarMorph} capabilities={morphCapabilities} presentMorphTargetNames={rigAnalysis?.presentMorphTargetNames}
                    analysisUnavailable={avatarLoadFailed || !resolvedAvatarModelUrl} implicitHeightMeters={studioRuntimeRef.current?.getImplicitHeightMeters(effectiveTemplateSpeciesId)} faceTriangle={creatorStyle.faceTriangle}
                    muscleVisibility={creatorStyle.skin.muscleVisibility} onMuscleVisibilityChange={(mv) => handleCreatorStyleChange((prev) => { const { muscleVisibility: _, ...rest } = prev.skin; return { ...prev, skin: mv ? { ...rest, muscleVisibility: mv } : rest }; })}
                    masterVariant={(/sagatree-master-(masculine|feminine|neutral)-v\d+/.exec(resolvedAvatarModelUrl ?? '')?.[1] as 'masculine' | 'feminine' | 'neutral' | undefined) ?? null} onFaceTriangleChange={(nextTriangle) => handleCreatorStyleChange((prev) => ({ ...prev, faceTriangle: nextTriangle }))}
                    onFocusRegion={(region) => studioRuntimeRef.current?.animateCameraToFrame(region)}
                    hideLegacyColors={editorSurfaces.surfaces.colors}
                    disabled={saving || (!editorSurfaces.surfaces.morphBody && !editorSurfaces.surfaces.morphFace)}
                    onMorphChange={handleMorphChange}
                  />
                ) : null}
                {editorSurfaces.surfaces.colors ? (
                  <AvatarCreatorStylePanels style={creatorStyle} skinTone={skinTone} hairColor={hairColor} onSkinToneChange={setSkinToneDirty} onHairColorChange={setHairColorDirty} onStyleChange={handleCreatorStyleChange}
                    onFocusRegion={(region) => studioRuntimeRef.current?.animateCameraToFrame(region)} onEyeshadowPreviewChange={(closed) => studioRuntimeRef.current?.setEyesClosedPreview(closed)} equippedEarsTraitId={ears} legacyAccessoryTraitId={accessory} onEquipHornTrait={(traitId) => { if (isLegacyHornEarsTraitId(ears)) handleBaseTraitChange('ears', 'round'); handleCreatorStyleChange((prev) => ({ ...prev, horns: { ...(prev.horns ?? { color: '#28201E', scale: 1, offsetX: 0, offsetY: 0, tilt: 0, shape: 'curved' }), traitId: traitId ?? 'none' } })); }}
                    hairTraitId={hairStyle} beardTraitId={creatorStyle.hair.beardTraitId ?? 'none'} eyebrowTraitId={creatorStyle.hair.eyebrowTraitId ?? 'none'} morph={avatarMorph} runtimeLoadStates={modularTraitLoadStates}
                    onHairTraitChange={editorSurfaces.surfaces.traits ? (nh) => handleBaseTraitChange('hair', nh) : undefined} onBeardTraitChange={(nb) => handleCreatorStyleChange((prev) => ({ ...prev, hair: { ...prev.hair, beardTraitId: nb === 'none' ? undefined : nb } }))} onEyebrowTraitChange={(ne) => handleCreatorStyleChange((prev) => ({ ...prev, hair: { ...prev.hair, eyebrowTraitId: ne === 'none' ? undefined : ne } }))}
                    onRetryTrait={(g, id) => { const isFaceHair = g === 'hair' && /^(eyebrow-|beard-|goatee$|stubble-cyber$|mustache-thin$)/.test(id); if (!isFaceHair) handleBaseTraitChange(g, id); studioRuntimeRef.current?.retryModularTraitLoad(g, isFaceHair ? undefined : id); }}
                    supportedOnCurrentModel={Boolean(resolvedAvatarModelUrl?.startsWith('/assets/avatars/species/sagatree-master-'))} disabled={saving} />
                ) : null}
                {editorSurfaces.surfaces.traits ? (
                  <AvatarTraitPanels selection={{ head: headStyle, ears, hair: hairStyle, clothing, accessory }} beardTraitId={creatorStyle.hair.beardTraitId ?? 'none'} eyebrowTraitId={creatorStyle.hair.eyebrowTraitId ?? 'none'} hairColor={hairColor} onHairColorChange={setHairColorDirty} disabled={saving} morph={avatarMorph} runtimeLoadStates={modularTraitLoadStates} onBaseTraitChange={(g, id) => { if (g === 'clothing' && creatorStyle.wardrobe) handleCreatorStyleChange((prev) => { const { wardrobe: _, ...rest } = prev; return rest; }); handleBaseTraitChange(g, id); }} omitHairSection={editorSurfaces.surfaces.colors && editorSurfaces.surfaces.traits} wardrobe={creatorStyle.wardrobe} onWardrobeChange={(nextW) => { const normalized = normalizeModularWardrobe(nextW); handleCreatorStyleChange((prev) => { const { wardrobe: _, ...rest } = prev; return normalized ? { ...rest, wardrobe: normalized } : rest; }); if (!normalized && clothing !== 'none') handleBaseTraitChange('clothing', 'none'); }} onFaceMorphChange={handleFaceMorphPatch} onFocusRegion={(r) => studioRuntimeRef.current?.animateCameraToFrame(r)}
                    onBeardTraitChange={(nb) => handleCreatorStyleChange((prev) => ({ ...prev, hair: { ...prev.hair, beardTraitId: nb === 'none' ? undefined : nb } }))} onEyebrowTraitChange={(ne) => handleCreatorStyleChange((prev) => ({ ...prev, hair: { ...prev.hair, eyebrowTraitId: ne === 'none' ? undefined : ne } }))}
                    onRetryTrait={(g, id) => { const isFaceHair = g === 'hair' && /^(eyebrow-|beard-|goatee$|stubble-cyber$|mustache-thin$)/.test(id); if (!isFaceHair) handleBaseTraitChange(g, id); studioRuntimeRef.current?.retryModularTraitLoad(g, isFaceHair ? undefined : id); }} />
                ) : null}
              </TabsContent>

              <TabsContent value="inventory">
                {editorUserId ? (
                  <CharacterInventoryV2Panel
                    state={inventoryV2} onChange={handleInventoryChange} strength={attributes.strength}
                    characterId={savedCharacterId} userId={editorUserId} onLoadInfoChange={setInventoryLoadInfo}
                    onCatalogLookupChange={(lookup) => setItemCatalogLookup(() => lookup)}
                    resources={abstractResources.current} onResourcesChange={handleResourcesChange}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t('editors.character.inventoryLoading')}</p>
                )}
              </TabsContent>

              <TabsContent value="settings" className="space-y-4">
                <Tabs value={activeSettingsSubTab} onValueChange={handleSettingsSubTabChange}>
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="statistics" className="px-3 py-2 text-xs md:text-sm">{t('editors.character.subTabs.statistics')}</TabsTrigger>
                    <TabsTrigger value="preset" className="px-3 py-2 text-xs md:text-sm">{t('editors.character.subTabs.preset')}</TabsTrigger>
                  </TabsList>
                  <TabsContent value="statistics" className="mt-4 space-y-4"><CharacterStatisticsPanel characterId={savedCharacterId} /></TabsContent>
                  <TabsContent value="preset" className="mt-4 space-y-4">
                    <CharacterPresetPanel
                      characterId={savedCharacterId} characterName={characterName} characterLevel={characterLevel}
                      ruleset={ruleset} releaseMode={presetReleaseMode} onReleaseModeChange={setPresetReleaseMode}
                      validateForPreset={() => collectValidationProblems()[0]?.message ?? null} buildSnapshot={buildPresetSnapshot}
                    />
                  </TabsContent>
                </Tabs>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
      </div>
    </div>
  );
}
