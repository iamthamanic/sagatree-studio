/**
 * characterEditorBootstrapRunner — One-shot bootstrap flow for CharacterEditor.
 * Location: src/app/character/edit/characterEditorBootstrapRunner.ts
 */
import { toast } from 'sonner@2.0.3';
import type { CharacterAttributesDto } from '../../../domains/character';
import type { NpcPromotionPlan } from '../../../domains/npc-creature';
import { getSagaTreeBackgroundTemplate } from '../../../domains/rules/sagatree/background-templates';
import {
  getSagaTreeStartingTemplate,
  validateSagaTreeStartingTemplate,
} from '../../../domains/rules/sagatree/starting-templates';
import {
  normalizeSagaTreeRaceKey,
  type SagaTreeArchetypeKey,
  type SagaTreeEssenceKey,
  type SagaTreeSkillKey,
} from '../../../domains/rules/sagatree/character-creation';
import type {
  SagaTreeBackgroundSkillPoints,
  SagaTreeSkillAdvanceDto,
  SagaTreeSpecializationRecordDto,
} from '../../../domains/rules/sagatree/skill-progression';
import { assertValidSnapshot } from '../../../infrastructure/character/character-preset-service';
import { characterService } from '../../../infrastructure/character/character-service';
import type { AppliedVorlage } from '../shared/AppliedVorlageBadge';
import { clearCharacterEditorBootstrap } from '../shared/characterEditorBootstrap';
import { INITIAL_ATTRIBUTES, type BackgroundSkillPool, type SkillSlot } from './characterEditorHelpers';
import type { HydrateCharacterPayload } from './characterEditorLogic';
import { resolveLoadedInventoryV2 } from './useCharacterInventoryEditor';

export type BootstrapPayload =
  | { kind: 'preset-snapshot'; characterName?: string; snapshot: Parameters<typeof assertValidSnapshot>[0] }
  | { kind: 'starting-template'; templateKey: string }
  | { kind: 'fixture-seed'; characterName: string; level: number; raceLabel?: string; classLabel?: string }
  | { kind: 'npc-promotion'; plan: NpcPromotionPlan }
  | { kind: 'character-edit'; characterId: string }
  | null;

export type BootstrapRunnerCallbacks = {
  hydrateEditorFromPersistedCharacter: (payload: HydrateCharacterPayload) => void;
  setAppliedVorlage: (value: AppliedVorlage | null) => void;
  setCharacterLevel: (value: number) => void;
  setCharacterArchetype: (value: SagaTreeArchetypeKey | undefined) => void;
  setEssenceProfile: (value: SagaTreeEssenceKey | undefined) => void;
  setBaseAttributes: (value: CharacterAttributesDto) => void;
  setAttributeAdvances: (value: Record<number, never>) => void;
  setFreeSkillRanks: (value: Record<SagaTreeSkillKey, number>) => void;
  setArchetypeTrainingSkill: (value: SagaTreeSkillKey | undefined) => void;
  setBackgroundTemplateId: (value: string | null | undefined) => void;
  setBackgroundName: (value: string) => void;
  setBackgroundSkillPool: (value: BackgroundSkillPool) => void;
  setBackgroundSkillPoints: (value: SagaTreeBackgroundSkillPoints) => void;
  setSkillAdvances: (value: SagaTreeSkillAdvanceDto[]) => void;
  setSpecializationSkill: (value: SkillSlot) => void;
  setSpecializationName: (value: string) => void;
  setSpecializations: (value: SagaTreeSpecializationRecordDto[]) => void;
  setCharacterName: (value: string) => void;
  setDescription: (value: string) => void;
  setCharacterRace: (value: string) => void;
  setNotes: (value: string) => void;
  setSpeciesProfileName: (value: string) => void;
  setNpcPromotionPlan: (value: NpcPromotionPlan | null) => void;
  setValidationAttempted: (value: boolean) => void;
  resolveStartingTemplate?: typeof getSagaTreeStartingTemplate;
  applyRacePreset: (race: string, resetTraits?: boolean) => void;
};

export function runCharacterEditorBootstrap(
  bootstrap: BootstrapPayload,
  editCharacterId: string | null,
  cb: BootstrapRunnerCallbacks,
): boolean {
  if (bootstrap?.kind === 'preset-snapshot') {
    const { snapshot } = bootstrap;
    try {
      assertValidSnapshot(snapshot);
    } catch (error) {
      console.error('Preset bootstrap rejected:', error instanceof Error ? error.message : error);
      toast.error(error instanceof Error ? error.message : 'Preset konnte nicht geladen werden.');
      return true;
    }
    cb.hydrateEditorFromPersistedCharacter({
      savedCharacterId: null,
      persistedLevel: null,
      name: bootstrap.characterName || snapshot.name,
      description: snapshot.description ?? '',
      rulesetKey: snapshot.ruleset_key,
      level: snapshot.level,
      race: snapshot.race,
      attributes: snapshot.attributes,
      skills: snapshot.skills,
      profile: snapshot.sagatree_profile,
      appearance: snapshot.appearance,
      inventory: snapshot.inventory,
      backgroundStory: snapshot.background_story,
      notes: snapshot.notes,
      personalityTraits: snapshot.personality_traits,
      ideals: snapshot.ideals,
      bonds: snapshot.bonds,
      flaws: snapshot.flaws,
      portraitUrl: snapshot.portrait_url,
      successMessage: 'Preset geladen — neuer Charakter im Editor.',
    });
    cb.setAppliedVorlage({
      kind: 'preset',
      labelDe: bootstrap.characterName || snapshot.name,
    });
    return true;
  }

  if (bootstrap?.kind === 'starting-template') {
    const catalogEntry = (cb.resolveStartingTemplate ?? getSagaTreeStartingTemplate)(bootstrap.templateKey);
    if (!catalogEntry) {
      console.error('Starting-template bootstrap rejected: unknown key', bootstrap.templateKey);
      toast.error(`Unbekanntes Starttemplate: ${bootstrap.templateKey}`);
      clearCharacterEditorBootstrap();
      return true;
    }
    const validation = validateSagaTreeStartingTemplate(catalogEntry);
    if (validation.ok === false) {
      console.error('Starting-template bootstrap rejected:', validation.message);
      toast.error(validation.message);
      clearCharacterEditorBootstrap();
      return true;
    }
    const template = validation.template;
    const background = getSagaTreeBackgroundTemplate(template.backgroundTemplateId);
    if (!background) {
      console.error('Starting-template background missing:', template.backgroundTemplateId);
      toast.error('Starttemplate-Hintergrund ungültig.');
      clearCharacterEditorBootstrap();
      return true;
    }
    cb.setCharacterLevel(1);
    cb.setCharacterArchetype(template.archetype);
    cb.setEssenceProfile(template.essence);
    cb.setBaseAttributes({ ...template.attributes });
    cb.setAttributeAdvances({});
    cb.setFreeSkillRanks({ ...template.freeSkillRanks });
    cb.setArchetypeTrainingSkill(template.archetypeTrainingSkill);
    cb.setBackgroundTemplateId(template.backgroundTemplateId);
    cb.setBackgroundName(background.name);
    cb.setBackgroundSkillPool([
      background.skillPool[0],
      background.skillPool[1],
      background.skillPool[2],
      background.skillPool[3],
    ]);
    cb.setBackgroundSkillPoints({ ...template.backgroundSkillPoints });
    cb.setSkillAdvances([]);
    cb.setSpecializationSkill(template.backgroundSpecialization.skill);
    cb.setSpecializationName(template.backgroundSpecialization.name);
    cb.setSpecializations([template.backgroundSpecialization]);
    cb.setAppliedVorlage({
      kind: 'starting-template',
      templateKey: template.key,
      labelDe: template.labelDe,
    });
    clearCharacterEditorBootstrap();
    toast.success(`Starttemplate „${template.labelDe}“ geladen — mechanischer Level-1-Build.`);
    return true;
  }

  if (bootstrap?.kind === 'fixture-seed') {
    cb.setCharacterName(bootstrap.characterName);
    cb.setCharacterLevel(bootstrap.level);
    if (bootstrap.raceLabel) {
      // SpeciesCarousel keys are EN (dwarf/elf/orc); DB/UI labels may be DE (Zwergin/Elfin/Ork).
      cb.applyRacePreset(normalizeSagaTreeRaceKey(bootstrap.raceLabel), true);
    }
    clearCharacterEditorBootstrap();
    toast.success(
      bootstrap.classLabel
        ? `Player-Test-Pregen: ${bootstrap.characterName} (${bootstrap.raceLabel ? `${bootstrap.raceLabel} · ` : ''}${bootstrap.classLabel}, Stufe ${bootstrap.level})`
        : `Player-Test-Pregen: ${bootstrap.characterName} (Stufe ${bootstrap.level})`,
    );
    return true;
  }

  if (bootstrap?.kind === 'npc-promotion') {
    const { plan } = bootstrap;
    const seed = plan.editorSeed;
    cb.setNpcPromotionPlan(plan);
    cb.setCharacterName(seed.name);
    cb.setDescription(seed.description);
    cb.setCharacterLevel(seed.level);
    cb.setCharacterRace(seed.race);
    cb.setNotes(seed.notes ?? '');
    if (seed.speciesProfileName) cb.setSpeciesProfileName(seed.speciesProfileName);
    cb.setBaseAttributes(seed.attributes ?? INITIAL_ATTRIBUTES);
    cb.setAttributeAdvances({});
    cb.setValidationAttempted(true);
    cb.applyRacePreset(seed.race, true);
    clearCharacterEditorBootstrap();
    toast.success(
      plan.kind === 'compact-to-full'
        ? 'Figur zum Ausbauen geladen — offene Entscheidungen prüfen.'
        : 'Vorlage geladen — neuer Charakter mit offenen Entscheidungen.',
    );
    return true;
  }

  if (!editCharacterId) return false;

  void (async () => {
    try {
      const character = await characterService.getCharacterById(editCharacterId);
      const inventoryV2State = await resolveLoadedInventoryV2(character);
      cb.hydrateEditorFromPersistedCharacter({
        savedCharacterId: character.id,
        persistedLevel: character.level,
        name: character.name,
        description: character.description,
        rulesetKey: character.rulesetKey,
        level: character.level,
        race: character.race,
        attributes: character.attributes,
        skills: character.skills,
        profile: character.sagaTreeProfile,
        appearance: character.appearance,
        inventory: character.inventory,
        inventoryV2: inventoryV2State,
        inventorySchemaVersion: character.inventorySchemaVersion,
        abstractResources: character.abstractResources,
        backgroundStory: character.backgroundStory,
        notes: character.notes,
        personalityTraits: character.personalityTraits,
        ideals: character.ideals,
        bonds: character.bonds,
        flaws: character.flaws,
        portraitUrl: character.portraitUrl,
        sheetStatus: character.sheetStatus,
        successMessage:
          character.sheetStatus === 'incomplete'
            ? `Charakter „${character.name}“ geladen — unvollständig, offene Tabs sind markiert.`
            : `Charakter „${character.name}“ geladen.`,
      });
    } catch (error) {
      console.error('Character edit bootstrap failed:', error);
      clearCharacterEditorBootstrap();
      toast.error(error instanceof Error ? error.message : 'Charakter konnte nicht geladen werden.');
    }
  })();
  return true;
}
