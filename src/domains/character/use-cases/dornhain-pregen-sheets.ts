/**
 * dornhain-pregen-sheets — Canonical Level-1 SagaTree Core sheets for the 4 Terra Cona heroes.
 * Location: src/domains/character/use-cases/dornhain-pregen-sheets.ts
 *
 * Canonical party (base-underwear bodies; all weapons/items live separately in inventory):
 * - Mira Kelisan (Elf, Denkerin × Mental, 168 cm)
 * - Oren Vandark (Mensch, Rebell × Körperlich, 180 cm)
 * - Brenna Steelsong (Zwergin, Kämpferin × Technologisch, 137 cm)
 * - Selino Drae (Ork, Zollgesandter / Diplomat × Gebunden, 198 cm)
 */
import {
  SAGATREE_ABILITY_CATALOG_VERSION,
  type SagaTreeAbilitySettingKey,
} from '../../rules/sagatree/abilities';
import { getSagaTreeBackgroundTemplate } from '../../rules/sagatree/background-templates';
import {
  createEmptySagaTreeSkillRanks,
  getSagaTreeSpeciesTraitCost,
  normalizeSagaTreeRaceKey,
  type SagaTreeArchetypeKey,
  type SagaTreeEssenceKey,
  type SagaTreeRaceKey,
  type SagaTreeSkillKey,
  type SagaTreeSpeciesTraitKey,
} from '../../rules/sagatree/character-creation';

export { normalizeSagaTreeRaceKey };
import {
  backgroundSkillPointsToTrainedSkills,
  resolveSagaTreeSkillRanks,
} from '../../rules/sagatree/skill-progression';
import type { SagaTreeSpeciesTraitOptionKey } from '../../rules/sagatree/species-trait-options';
import type { CharacterAttributesDto } from '../domain/character.entity';
import type {
  SagaTreeProfileDto,
  SagaTreeSpeciesTraitInstanceDto,
} from '../domain/sagatree-profile.entity';
type BackgroundSpecializationRecord = NonNullable<SagaTreeProfileDto['specializations']>[number];
import { assertValidSagaTreeCharacterPersistence } from './assert-character-persistence';

export type DornhainPregenAssetId =
  | 'pregen.warrior'
  | 'pregen.scout'
  | 'pregen.mystic'
  | 'pregen.diplomat';

export type TerraConaHeroSourceId =
  | 'tc-ch-mira-kelisan'
  | 'tc-ch-oren-vandark'
  | 'tc-ch-brenna-steelsong'
  | 'tc-ch-selino-drae';

export interface CanonicalStarterItemSpec {
  readonly definitionId: string;
  readonly customName: string;
  readonly quantity: number;
  readonly notes?: string;
}

export interface DornhainPregenSheetDefinition {
  readonly assetId: DornhainPregenAssetId;
  readonly tcSourceId: TerraConaHeroSourceId;
  readonly displayName: string;
  readonly description: string;
  readonly classLabel: string;
  readonly level: number;
  readonly race: SagaTreeRaceKey;
  /** Feminine / display race label for library cards when distinct from catalog label. */
  readonly raceLabelDe: string;
  readonly archetype: SagaTreeArchetypeKey;
  readonly essence: SagaTreeEssenceKey;
  readonly attributes: CharacterAttributesDto;
  readonly backgroundTemplateId: string;
  readonly backgroundSkillPoints: Partial<Record<SagaTreeSkillKey, 1 | 2>>;
  readonly archetypeTrainingSkill: SagaTreeSkillKey;
  readonly freeSkillRanks: Partial<Record<SagaTreeSkillKey, number>>;
  readonly backgroundSpecialization: BackgroundSpecializationRecord;
  readonly speciesTraitInstances: readonly SagaTreeSpeciesTraitInstanceDto[];
  readonly abilityCatalogVersion: typeof SAGATREE_ABILITY_CATALOG_VERSION;
  readonly abilitySetting: SagaTreeAbilitySettingKey;
  readonly level1EssenceAbilityId: string;
  readonly abilityPathSuggestion: string;
  readonly starterItemDefinitionIds: readonly string[];
  readonly starterItems: readonly CanonicalStarterItemSpec[];
  readonly milieuAccess: string;
  readonly contact: string;
  readonly complication: string;
  readonly communication: string;
}

export interface DornhainPregenPersistencePayload {
  readonly assetId: DornhainPregenAssetId;
  readonly tcSourceId: TerraConaHeroSourceId;
  readonly name: string;
  readonly description: string;
  readonly class: string;
  readonly race: SagaTreeRaceKey;
  readonly raceLabelDe: string;
  readonly level: number;
  readonly rulesetKey: 'sagatree-core';
  readonly sheetStatus: 'complete';
  readonly attributes: CharacterAttributesDto & { nativeAssetId: DornhainPregenAssetId };
  readonly skills: Record<SagaTreeSkillKey, number>;
  readonly sagatreeProfile: SagaTreeProfileDto;
  readonly inventory: readonly string[];
  readonly starterItems: readonly CanonicalStarterItemSpec[];
  readonly starterMeta: {
    readonly origin: 'native';
    readonly nativeAssetId: DornhainPregenAssetId;
    readonly nativeSourceId: TerraConaHeroSourceId;
    readonly starter: true;
  };
}

function trait(
  key: SagaTreeSpeciesTraitKey,
  option?: SagaTreeSpeciesTraitOptionKey,
): SagaTreeSpeciesTraitInstanceDto {
  return {
    trait: key,
    ...(option ? { option } : {}),
    source: 'species-creation',
    acquiredAtLevel: 1,
  };
}

/**
 * The 4 canonical Terra Cona Level-1 heroes (all validated against Core rules & v0.1 ability catalog).
 */
export const DORNHAIN_PREGEN_SHEETS: readonly DornhainPregenSheetDefinition[] = [
  {
    assetId: 'pregen.mystic',
    tcSourceId: 'tc-ch-mira-kelisan',
    displayName: 'Mira Kelisan',
    description:
      'Elfische Kartografin & Gedankenleserin aus Dornell. Zeichnet Salzwege und Terrassen, nicht fremde Startwelten.',
    classLabel: 'Denkerin',
    level: 1,
    race: 'elf',
    raceLabelDe: 'Elfe',
    archetype: 'thinker',
    essence: 'mental',
    attributes: {
      strength: 1,
      dexterity: 3,
      endurance: 2,
      mind: 3,
      perception: 4,
      charisma: 2,
    },
    backgroundTemplateId: 'border-scout',
    backgroundSkillPoints: { survival: 1, awareness: 1 },
    archetypeTrainingSkill: 'awareness',
    freeSkillRanks: {
      awareness: 1,
      investigation: 2,
      stealth: 2,
      acrobatics: 1,
      ranged: 1,
    },
    backgroundSpecialization: {
      skill: 'awareness',
      name: 'Salzwegekarten vergleichen',
      source: 'background',
      acquiredAtLevel: 1,
    },
    speciesTraitInstances: [
      trait('enhanced-climbing'),
      trait('low-rest-need'),
    ],
    abilityCatalogVersion: SAGATREE_ABILITY_CATALOG_VERSION,
    abilitySetting: 'fantasy',
    level1EssenceAbilityId: 'm-pulse',
    abilityPathSuggestion:
      'Pfad Gedankenleser — St. 1: Analyse (core-thinker) + Gedankenfunke (m-pulse). Vorschlag: St. 2 Taktikkarte (t-plan) / Runenprüfung (t-appraise), St. 4 Klarer Geist (m-focus), St. 6 Chronistenspürsinn (t-deduce).',
    starterItemDefinitionIds: [
      'builtin.fantasy.dagger',
      'builtin.fantasy.map',
      'builtin.fantasy.belt-pouch',
      'builtin.fantasy.compass',
      'builtin.fantasy.gemstone',
    ],
    starterItems: [
      { definitionId: 'builtin.fantasy.dagger', customName: 'Dolch', quantity: 1 },
      { definitionId: 'builtin.fantasy.map', customName: 'Kartenrolle', quantity: 1 },
      { definitionId: 'builtin.fantasy.belt-pouch', customName: 'Gürteltasche', quantity: 1 },
      { definitionId: 'builtin.fantasy.compass', customName: 'Navigationsbesteck', quantity: 1 },
      { definitionId: 'builtin.fantasy.gemstone', customName: 'Psi-Fokus', quantity: 1 },
    ],
    milieuAccess: 'Salzwege, Kartografengilden & Archive',
    contact: 'Lotsin am Hafen von Dornell',
    complication: 'Verlorene Vermessungsrolle mit umstrittenen Grenzlinien',
    communication: 'Kartenzeichen & Fachjargon',
  },
  {
    assetId: 'pregen.scout',
    tcSourceId: 'tc-ch-oren-vandark',
    displayName: 'Oren Vandark',
    description:
      'Menschlicher Assassine & Schattenläufer aus Dornell. Kennt die Gassen, Kais und die Hafenordnung.',
    classLabel: 'Rebell',
    level: 1,
    race: 'human',
    raceLabelDe: 'Mensch',
    archetype: 'rebel',
    essence: 'physical',
    attributes: {
      strength: 3,
      dexterity: 4,
      endurance: 3,
      mind: 2,
      perception: 2,
      charisma: 1,
    },
    backgroundTemplateId: 'soldier',
    backgroundSkillPoints: { melee: 2 },
    archetypeTrainingSkill: 'stealth',
    freeSkillRanks: {
      melee: 1,
      acrobatics: 2,
      stealth: 1,
      awareness: 2,
      medicine: 1,
    },
    backgroundSpecialization: {
      skill: 'melee',
      name: 'Kurzschwerter',
      source: 'background',
      acquiredAtLevel: 1,
    },
    speciesTraitInstances: [
      trait('sharpened-sense', 'sense-hearing'),
      trait('enduring-organism'),
      trait('narrow-resistance', 'cold-frostbite'),
    ],
    abilityCatalogVersion: SAGATREE_ABILITY_CATALOG_VERSION,
    abilitySetting: 'fantasy',
    level1EssenceAbilityId: 'p-burstmove',
    abilityPathSuggestion:
      'Pfad Assassine — St. 1: Improvisation (core-rebel) + Windlauf (p-burstmove). Vorschlag: St. 2 Schattentritt (r-hide), St. 4 Drachenschlag (p-impact), St. 6 Täuschender Schatten (r-feint).',
    starterItemDefinitionIds: [
      'builtin.fantasy.shortsword',
      'builtin.fantasy.shortsword',
      'builtin.fantasy.healer-kit',
    ],
    starterItems: [
      { definitionId: 'builtin.fantasy.shortsword', customName: 'Kurzschwert (Hauptwaffe)', quantity: 1 },
      { definitionId: 'builtin.fantasy.shortsword', customName: 'Kurzschwert (Nebenhand)', quantity: 1 },
      { definitionId: 'builtin.fantasy.healer-kit', customName: 'Medizinisches Set', quantity: 1 },
    ],
    milieuAccess: 'Randgebiete, Kais & Schleichwege',
    contact: 'Schmugglerin an den Terrassenstufen',
    complication: 'Offener Haftbefehl der Hafenwache',
    communication: 'Handzeichen & Kurzbefehle',
  },
  {
    assetId: 'pregen.warrior',
    tcSourceId: 'tc-ch-brenna-steelsong',
    displayName: 'Brenna Steelsong',
    description:
      'Zwergische runenmechanische Kämpferin aus Dornell. Prüft Waagen, Runen und schwere Tore.',
    classLabel: 'Kämpferin',
    level: 1,
    race: 'dwarf',
    raceLabelDe: 'Zwergin',
    archetype: 'fighter',
    essence: 'technological',
    attributes: {
      strength: 3,
      dexterity: 2,
      endurance: 3,
      mind: 4,
      perception: 2,
      charisma: 1,
    },
    backgroundTemplateId: 'corporate-technician',
    backgroundSkillPoints: { technology: 1, investigation: 1 },
    archetypeTrainingSkill: 'melee',
    freeSkillRanks: {
      technology: 2,
      melee: 1,
      athletics: 2,
      knowledge: 1,
      awareness: 1,
    },
    backgroundSpecialization: {
      skill: 'technology',
      name: 'Mechanische Waagen',
      source: 'background',
      acquiredAtLevel: 1,
    },
    speciesTraitInstances: [
      trait('enhanced-sight', 'darkvision'),
      trait('narrow-resistance', 'heat-burning'),
    ],
    abilityCatalogVersion: SAGATREE_ABILITY_CATALOG_VERSION,
    abilitySetting: 'fantasy',
    level1EssenceAbilityId: 'x-scan',
    abilityPathSuggestion:
      'Pfad Runenmechanische Kämpferin — St. 1: Kampfroutine (core-fighter) + Mechanischer Sucher (x-scan). Vorschlag: St. 2 Blitzapparat (x-shot), St. 4 Klingenwirbel (f-manoeuvre), St. 6 Uhrwerkgefährte (x-drone).',
    starterItemDefinitionIds: [
      'builtin.fantasy.warhammer',
      'builtin.fantasy.craftsman-tools',
      'builtin.fantasy.gemstone',
      'builtin.fantasy.craftsman-tools',
    ],
    starterItems: [
      { definitionId: 'builtin.fantasy.warhammer', customName: 'Hammer', quantity: 1 },
      { definitionId: 'builtin.fantasy.craftsman-tools', customName: 'Zange', quantity: 1 },
      {
        definitionId: 'builtin.fantasy.gemstone',
        customName: 'Runen-Armschutz „Stimmgabel“',
        quantity: 1,
        notes: 'Mit türkisem Kristall',
      },
      { definitionId: 'builtin.fantasy.craftsman-tools', customName: 'Reparaturset', quantity: 1 },
    ],
    milieuAccess: 'Werkstätten, Zollwaagen & Zwergenhallen',
    contact: 'Gildenmeisterin der Eichkammer',
    complication: 'Ungelöster Prüfstreit um manipulierte Gewichte',
    communication: 'Werkstattkürzel & Klopfzeichen',
  },
  {
    assetId: 'pregen.diplomat',
    tcSourceId: 'tc-ch-selino-drae',
    displayName: 'Selino Drae',
    description:
      'Orkischer Zollgesandter zwischen Glastard und Dornell. Verhandelt Frachtzölle, keine Throne.',
    classLabel: 'Zollgesandter',
    level: 1,
    race: 'orc',
    raceLabelDe: 'Ork',
    archetype: 'diplomat',
    essence: 'bound',
    attributes: {
      strength: 2,
      dexterity: 1,
      endurance: 2,
      mind: 3,
      perception: 3,
      charisma: 4,
    },
    backgroundTemplateId: 'privilege-elite',
    backgroundSkillPoints: { persuasion: 1, insight: 1 },
    archetypeTrainingSkill: 'persuasion',
    freeSkillRanks: {
      persuasion: 1,
      insight: 1,
      medicine: 2,
      knowledge: 1,
      awareness: 1,
      performance: 1,
    },
    backgroundSpecialization: {
      skill: 'persuasion',
      name: 'Frachtzölle verhandeln',
      source: 'background',
      acquiredAtLevel: 1,
    },
    speciesTraitInstances: [
      trait('natural-protection'),
      trait('enduring-organism'),
    ],
    abilityCatalogVersion: SAGATREE_ABILITY_CATALOG_VERSION,
    abilitySetting: 'fantasy',
    level1EssenceAbilityId: 'b-guard',
    abilityPathSuggestion:
      'Pfad Schwurgesandter — St. 1: Koordination (core-diplomat) + Amulettschutz (b-guard). Vorschlag: St. 2 Aura der Autorität (d-presence), St. 4 Schlachtruf (d-order), St. 6 Bannerzeichen (d-team).',
    starterItemDefinitionIds: [
      'builtin.fantasy.gemstone',
      'builtin.fantasy.writing-kit',
      'builtin.fantasy.healer-kit',
    ],
    starterItems: [
      { definitionId: 'builtin.fantasy.gemstone', customName: 'Flussknoten-Amulett', quantity: 1 },
      { definitionId: 'builtin.fantasy.writing-kit', customName: 'Vertragsmappe / Ledermappe', quantity: 1 },
      { definitionId: 'builtin.fantasy.healer-kit', customName: 'Medizinisches Set', quantity: 1 },
    ],
    milieuAccess: 'Zollhäuser, Kontore & Gesandtschaften',
    contact: 'Archivarin des Flussknotens',
    complication: 'Strittiges Abkommen zwischen Glastard und Dornell',
    communication: 'Diplomatische Formeln & Siegelprotokolle',
  },
];

function buildProfile(def: DornhainPregenSheetDefinition): {
  profile: SagaTreeProfileDto;
  attributes: CharacterAttributesDto;
  skills: Record<SagaTreeSkillKey, number>;
} {
  const background = getSagaTreeBackgroundTemplate(def.backgroundTemplateId);
  if (!background) {
    throw new Error(`Terra Cona hero ${def.assetId}: missing background ${def.backgroundTemplateId}`);
  }

  const traitCost = getSagaTreeSpeciesTraitCost(def.speciesTraitInstances.map((entry) => entry.trait));
  if (traitCost !== 3) {
    throw new Error(`Terra Cona hero ${def.assetId}: species trait budget must be 3, got ${traitCost}`);
  }

  const freeSkillRanks = { ...createEmptySagaTreeSkillRanks(), ...def.freeSkillRanks };
  const backgroundSkillPoints = { ...def.backgroundSkillPoints };
  const skillBuild = {
    freeSkillRanks,
    backgroundSkillPoints,
    archetypeTrainingSkill: def.archetypeTrainingSkill,
    specializations: [def.backgroundSpecialization],
  };
  const skills = resolveSagaTreeSkillRanks(skillBuild, def.level);

  const profile: SagaTreeProfileDto = {
    archetype: def.archetype,
    essence: def.essence,
    speciesTraitInstances: def.speciesTraitInstances.map((instance) => ({ ...instance })),
    backgroundTemplateId: def.backgroundTemplateId,
    background: {
      name: background.name,
      skillPool: [...background.skillPool] as SagaTreeSkillKey[],
      trainedSkills: backgroundSkillPointsToTrainedSkills(backgroundSkillPoints),
      backgroundSkillPoints,
      specialization: { ...def.backgroundSpecialization },
      milieuAccess: def.milieuAccess,
      contact: def.contact,
      complication: def.complication,
      communication: def.communication,
    },
    archetypeTrainingSkill: def.archetypeTrainingSkill,
    freeSkillRanks,
    specializations: [{ ...def.backgroundSpecialization }],
    baseAttributes: { ...def.attributes },
    attributeAdvances: {},
    abilityCatalogVersion: def.abilityCatalogVersion,
    abilitySetting: def.abilitySetting,
    level1EssenceAbilityId: def.level1EssenceAbilityId,
    abilityChoicesByLevel: {},
    drive: 3,
    momentum: 0,
  };

  return {
    profile,
    attributes: { ...def.attributes },
    skills,
  };
}

export function buildDornhainPregenPersistence(
  def: DornhainPregenSheetDefinition,
): DornhainPregenPersistencePayload {
  const { profile, attributes, skills } = buildProfile(def);
  assertValidSagaTreeCharacterPersistence(attributes, skills, profile, def.level);

  return {
    assetId: def.assetId,
    tcSourceId: def.tcSourceId,
    name: def.displayName,
    description: def.description,
    class: def.classLabel,
    race: def.race,
    raceLabelDe: def.raceLabelDe,
    level: def.level,
    rulesetKey: 'sagatree-core',
    sheetStatus: 'complete',
    attributes: { ...attributes, nativeAssetId: def.assetId },
    skills,
    sagatreeProfile: profile,
    inventory: def.starterItemDefinitionIds,
    starterItems: def.starterItems,
    starterMeta: {
      origin: 'native',
      nativeAssetId: def.assetId,
      nativeSourceId: def.tcSourceId,
      starter: true,
    },
  };
}

export function listDornhainPregenPersistencePayloads(): readonly DornhainPregenPersistencePayload[] {
  return DORNHAIN_PREGEN_SHEETS.map(buildDornhainPregenPersistence);
}

export function getDornhainPregenSheet(
  assetId: DornhainPregenAssetId,
): DornhainPregenSheetDefinition | undefined {
  return DORNHAIN_PREGEN_SHEETS.find((sheet) => sheet.assetId === assetId);
}
