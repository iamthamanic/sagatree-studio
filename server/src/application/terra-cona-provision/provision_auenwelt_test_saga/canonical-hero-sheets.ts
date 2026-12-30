/**
 * canonical-hero-sheets — Full Level-1 SagaTree Core sheets & Inventory v2 for the 4 Terra Cona heroes.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/canonical-hero-sheets.ts
 *
 * Self-contained (`node --experimental-strip-types`-safe; mirrors FE domain SoT at
 * `src/domains/character/use-cases/dornhain-pregen-sheets.ts`).
 *
 * All 4 heroes are equipped in the 13-slot `inventory_v2.equipment` model with modular clothing,
 * weapons, devices, amulet, and Selino's `back`-slot container (CC-11 Slice 3 / #1518).
 */
import { AUENWELT_PACKAGE_ID, AUENWELT_SAGA_SLUG } from './constants.ts';
import { buildReferenceCharacterAppearance } from './reference-character-avatars.ts';

export type CanonicalHeroSourceId =
  | 'tc-ch-mira-kelisan'
  | 'tc-ch-oren-vandark'
  | 'tc-ch-brenna-steelsong'
  | 'tc-ch-selino-drae';

export type CanonicalHeroStarterItem = {
  readonly instanceId: string;
  readonly definitionId: string;
  readonly customName: string;
  readonly quantity: number;
  readonly notes?: string;
};

export type HostInventoryContainerState = readonly (string | null)[];

export type HostInventoryV2State = {
  readonly schemaVersion: 1;
  readonly instances: Readonly<
    Record<
      string,
      {
        readonly instanceId: string;
        readonly definitionId: string;
        readonly quantity: number;
        readonly customName: string;
        readonly notes?: string;
      }
    >
  >;
  readonly containers: Readonly<Record<string, HostInventoryContainerState>>;
  readonly equipment: Readonly<Partial<Record<string, string>>>;
  readonly baseSlots: readonly (string | null)[];
  readonly quickSlots: readonly (string | null)[];
  readonly legacyOverflow: readonly string[];
};

export type CanonicalHeroSeedBundle = {
  readonly sourceId: CanonicalHeroSourceId;
  readonly displayName: string;
  readonly race: 'elf' | 'human' | 'dwarf' | 'orc';
  readonly classLabel: string;
  readonly archetype: 'thinker' | 'rebel' | 'fighter' | 'diplomat';
  readonly level: 1;
  readonly description: string;
  readonly sheet: Readonly<Record<string, unknown>>;
  readonly inventoryV2: HostInventoryV2State;
  readonly inventoryJson: string;
};

type HeroSpec = {
  readonly sourceId: CanonicalHeroSourceId;
  readonly displayName: string;
  readonly nativeAssetId: string;
  readonly race: 'elf' | 'human' | 'dwarf' | 'orc';
  readonly classLabel: string;
  readonly archetype: 'thinker' | 'rebel' | 'fighter' | 'diplomat';
  readonly essence: 'mental' | 'physical' | 'technological' | 'bound';
  readonly description: string;
  readonly notes: string;
  readonly attributes: Readonly<Record<string, number>>;
  readonly freeSkillRanks: Readonly<Record<string, number>>;
  readonly backgroundTemplateId: string;
  readonly backgroundName: string;
  readonly backgroundSkillPool: readonly string[];
  readonly backgroundSkillPoints: Readonly<Record<string, 1 | 2>>;
  readonly archetypeTrainingSkill: string;
  readonly specialization: {
    readonly skill: string;
    readonly name: string;
    readonly source: 'background';
    readonly acquiredAtLevel: 1;
  };
  readonly milieuAccess: string;
  readonly contact: string;
  readonly complication: string;
  readonly communication: string;
  readonly speciesTraitInstances: readonly Readonly<Record<string, unknown>>[];
  readonly level1EssenceAbilityId: string;
  readonly items: readonly CanonicalHeroStarterItem[];
  readonly equippedItems: readonly (CanonicalHeroStarterItem & { readonly slot: string })[];
  readonly containerSeeds?: Readonly<Record<string, HostInventoryContainerState>>;
};

const ALL_SKILLS = [
  'athletics',
  'acrobatics',
  'sleight',
  'stealth',
  'melee',
  'ranged',
  'awareness',
  'insight',
  'survival',
  'investigation',
  'knowledge',
  'technology',
  'medicine',
  'driving',
  'persuasion',
  'deception',
  'intimidation',
  'performance',
] as const;

function buildEmptySkillMap(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const key of ALL_SKILLS) map[key] = 0;
  return map;
}

function buildFinalSkills(spec: HeroSpec): Record<string, number> {
  const map = buildEmptySkillMap();
  for (const [k, v] of Object.entries(spec.freeSkillRanks)) map[k] = (map[k] ?? 0) + v;
  for (const [k, v] of Object.entries(spec.backgroundSkillPoints)) map[k] = (map[k] ?? 0) + v;
  map[spec.archetypeTrainingSkill] = (map[spec.archetypeTrainingSkill] ?? 0) + 1;
  return map;
}

function buildInventoryV2(
  items: readonly CanonicalHeroStarterItem[],
  equippedItems: readonly (CanonicalHeroStarterItem & { readonly slot: string })[],
  containerSeeds?: Readonly<Record<string, HostInventoryContainerState>>,
): HostInventoryV2State {
  const instances: Record<
    string,
    {
      readonly instanceId: string;
      readonly definitionId: string;
      readonly quantity: number;
      readonly customName: string;
      readonly notes?: string;
    }
  > = {};
  const equipment: Record<string, string> = {};
  const containers: Record<string, HostInventoryContainerState> = {};
  for (const [cid, slots] of Object.entries(containerSeeds ?? {})) {
    containers[cid] = [...slots];
  }
  const insideContainer = new Set<string>();
  for (const slots of Object.values(containers)) {
    for (const id of slots) {
      if (id) insideContainer.add(id);
    }
  }
  const baseSlots: (string | null)[] = Array.from({ length: 20 }, () => null);
  let slotCursor = 0;
  for (const item of items) {
    instances[item.instanceId] = {
      instanceId: item.instanceId,
      definitionId: item.definitionId,
      quantity: item.quantity,
      customName: item.customName,
      ...(item.notes ? { notes: item.notes } : {}),
    };
    if (!insideContainer.has(item.instanceId) && slotCursor < 20) {
      baseSlots[slotCursor++] = item.instanceId;
    }
  }
  for (const item of equippedItems) {
    instances[item.instanceId] = {
      instanceId: item.instanceId,
      definitionId: item.definitionId,
      quantity: item.quantity,
      customName: item.customName,
      ...(item.notes ? { notes: item.notes } : {}),
    };
    equipment[item.slot] = item.instanceId;
  }
  return {
    schemaVersion: 1,
    instances,
    containers,
    equipment,
    baseSlots,
    quickSlots: [null, null, null, null],
    legacyOverflow: [],
  };
}

const CANONICAL_HERO_SPECS: readonly HeroSpec[] = [
  {
    sourceId: 'tc-ch-mira-kelisan',
    displayName: 'Mira Kelisan',
    nativeAssetId: 'pregen.mystic',
    race: 'elf',
    classLabel: 'Denkerin',
    archetype: 'thinker',
    essence: 'mental',
    description:
      'Elfische Kartografin & Gedankenleserin aus Dornell. Zeichnet Salzwege und Terrassen, nicht fremde Startwelten.',
    notes:
      'Pfad Gedankenleser — St. 1: Analyse (core-thinker) + Gedankenfunke (m-pulse). Vorschlag: St. 2 Taktikkarte (t-plan) / Runenprüfung (t-appraise), St. 4 Klarer Geist (m-focus), St. 6 Chronistenspürsinn (t-deduce).',
    attributes: { strength: 1, dexterity: 3, endurance: 2, mind: 3, perception: 4, charisma: 2 },
    freeSkillRanks: { awareness: 1, investigation: 2, stealth: 2, acrobatics: 1, ranged: 1 },
    backgroundTemplateId: 'border-scout',
    backgroundName: 'Natur & Wildnis',
    backgroundSkillPool: ['survival', 'awareness', 'athletics', 'ranged'],
    backgroundSkillPoints: { survival: 1, awareness: 1 },
    archetypeTrainingSkill: 'awareness',
    specialization: {
      skill: 'awareness',
      name: 'Salzwegekarten vergleichen',
      source: 'background',
      acquiredAtLevel: 1,
    },
    milieuAccess: 'Salzwege, Kartografengilden & Archive',
    contact: 'Lotsin am Hafen von Dornell',
    complication: 'Verlorene Vermessungsrolle mit umstrittenen Grenzlinien',
    communication: 'Kartenzeichen & Fachjargon',
    speciesTraitInstances: [
      { trait: 'enhanced-climbing', source: 'species-creation', acquiredAtLevel: 1 },
      { trait: 'low-rest-need', source: 'species-creation', acquiredAtLevel: 1 },
    ],
    level1EssenceAbilityId: 'm-pulse',
    items: [
      { instanceId: 'mira-item-map', definitionId: 'builtin.fantasy.map', customName: 'Kartenrolle', quantity: 1 },
      { instanceId: 'mira-item-pouch', definitionId: 'builtin.fantasy.belt-pouch', customName: 'Gürteltasche', quantity: 1 },
      { instanceId: 'mira-item-nav', definitionId: 'builtin.fantasy.compass', customName: 'Navigationsbesteck', quantity: 1 },
      { instanceId: 'mira-item-focus', definitionId: 'builtin.fantasy.gemstone', customName: 'Psi-Fokus', quantity: 1 },
    ],
    equippedItems: [
      { instanceId: 'mira-eq-top', definitionId: 'hero.clothing.mira-corset-top', customName: 'Korsett-Oberteil (Mira)', quantity: 1, slot: 'torsoInner' },
      { instanceId: 'mira-eq-outer', definitionId: 'hero.clothing.mira-petrol-coat', customName: 'Salzwege-Mantel (Mira)', quantity: 1, slot: 'torsoOuter' },
      { instanceId: 'mira-eq-belt', definitionId: 'hero.clothing.mira-belt', customName: 'Leder-Gürtel (Mira)', quantity: 1, slot: 'belt' },
      { instanceId: 'mira-eq-legs', definitionId: 'hero.clothing.mira-trousers-beltless', customName: 'Lederhose ohne Gürtel (Mira)', quantity: 1, slot: 'legs' },
      { instanceId: 'mira-eq-feet', definitionId: 'hero.clothing.mira-boots', customName: 'Schnürstiefel (Mira)', quantity: 1, slot: 'feet' },
      { instanceId: 'mira-item-dagger', definitionId: 'hero.weapon.mira-dagger', customName: 'Dolch', quantity: 1, slot: 'mainHand' },
    ],
    containerSeeds: {
      'mira-item-pouch': [null, null],
    },
  },
  {
    sourceId: 'tc-ch-oren-vandark',
    displayName: 'Oren Vandark',
    nativeAssetId: 'pregen.scout',
    race: 'human',
    classLabel: 'Rebell',
    archetype: 'rebel',
    essence: 'physical',
    description:
      'Menschlicher Assassine & Schattenläufer aus Dornell. Kennt die Gassen, Kais und die Hafenordnung.',
    notes:
      'Pfad Assassine — St. 1: Improvisation (core-rebel) + Windlauf (p-burstmove). Vorschlag: St. 2 Schattentritt (r-hide), St. 4 Drachenschlag (p-impact), St. 6 Täuschender Schatten (r-feint).',
    attributes: { strength: 3, dexterity: 4, endurance: 3, mind: 2, perception: 2, charisma: 1 },
    freeSkillRanks: { melee: 1, acrobatics: 2, stealth: 1, awareness: 2, medicine: 1 },
    backgroundTemplateId: 'soldier',
    backgroundName: 'Militär & Wachdienst',
    backgroundSkillPool: ['athletics', 'melee', 'ranged', 'intimidation'],
    backgroundSkillPoints: { melee: 2 },
    archetypeTrainingSkill: 'stealth',
    specialization: {
      skill: 'melee',
      name: 'Kurzschwerter',
      source: 'background',
      acquiredAtLevel: 1,
    },
    milieuAccess: 'Randgebiete, Kais & Schleichwege',
    contact: 'Schmugglerin an den Terrassenstufen',
    complication: 'Offener Haftbefehl der Hafenwache',
    communication: 'Handzeichen & Kurzbefehle',
    speciesTraitInstances: [
      { trait: 'sharpened-sense', option: 'sense-hearing', source: 'species-creation', acquiredAtLevel: 1 },
      { trait: 'enduring-organism', source: 'species-creation', acquiredAtLevel: 1 },
      { trait: 'narrow-resistance', option: 'cold-frostbite', source: 'species-creation', acquiredAtLevel: 1 },
    ],
    level1EssenceAbilityId: 'p-burstmove',
    items: [
      { instanceId: 'oren-item-medkit', definitionId: 'builtin.fantasy.healer-kit', customName: 'Medizinisches Set', quantity: 1 },
    ],
    equippedItems: [
      { instanceId: 'oren-eq-top', definitionId: 'hero.clothing.oren-shirt', customName: 'Leinenhemd (Oren)', quantity: 1, slot: 'torsoInner' },
      { instanceId: 'oren-eq-outer', definitionId: 'hero.armor.oren-brigandine', customName: 'Schatten-Brigandine (Oren)', quantity: 1, slot: 'torsoOuter' },
      { instanceId: 'oren-eq-hands', definitionId: 'hero.clothing.oren-gloves', customName: 'Stulpenhandschuhe (Oren)', quantity: 1, slot: 'hands' },
      { instanceId: 'oren-eq-legs', definitionId: 'hero.clothing.oren-trousers', customName: 'Streunerhose (Oren)', quantity: 1, slot: 'legs' },
      { instanceId: 'oren-eq-feet', definitionId: 'hero.clothing.oren-boots', customName: 'Schnallenstiefel (Oren)', quantity: 1, slot: 'feet' },
      { instanceId: 'oren-item-sword-1', definitionId: 'hero.weapon.oren-shortsword', customName: 'Kurzschwert (Hauptwaffe)', quantity: 1, slot: 'mainHand' },
      { instanceId: 'oren-item-sword-2', definitionId: 'hero.weapon.oren-shortsword', customName: 'Kurzschwert (Nebenhand)', quantity: 1, slot: 'offHand' },
    ],
  },
  {
    sourceId: 'tc-ch-brenna-steelsong',
    displayName: 'Brenna Steelsong',
    nativeAssetId: 'pregen.warrior',
    race: 'dwarf',
    classLabel: 'Kämpferin',
    archetype: 'fighter',
    essence: 'technological',
    description:
      'Zwergische runenmechanische Kämpferin aus Dornell. Prüft Waagen, Runen und schwere Tore.',
    notes:
      'Pfad Runenmechanische Kämpferin — St. 1: Kampfroutine (core-fighter) + Mechanischer Sucher (x-scan). Vorschlag: St. 2 Blitzapparat (x-shot), St. 4 Klingenwirbel (f-manoeuvre), St. 6 Uhrwerkgefährte (x-drone).',
    attributes: { strength: 3, dexterity: 2, endurance: 3, mind: 4, perception: 2, charisma: 1 },
    freeSkillRanks: { technology: 2, melee: 1, athletics: 2, knowledge: 1, awareness: 1 },
    backgroundTemplateId: 'corporate-technician',
    backgroundName: 'Handwerk & Technik',
    backgroundSkillPool: ['technology', 'investigation', 'knowledge', 'sleight'],
    backgroundSkillPoints: { technology: 1, investigation: 1 },
    archetypeTrainingSkill: 'melee',
    specialization: {
      skill: 'technology',
      name: 'Mechanische Waagen',
      source: 'background',
      acquiredAtLevel: 1,
    },
    milieuAccess: 'Werkstätten, Zollwaagen & Zwergenhallen',
    contact: 'Gildenmeisterin der Eichkammer',
    complication: 'Ungelöster Prüfstreit um manipulierte Gewichte',
    communication: 'Werkstattkürzel & Klopfzeichen',
    speciesTraitInstances: [
      { trait: 'enhanced-sight', option: 'darkvision', source: 'species-creation', acquiredAtLevel: 1 },
      { trait: 'narrow-resistance', option: 'heat-burning', source: 'species-creation', acquiredAtLevel: 1 },
    ],
    level1EssenceAbilityId: 'x-scan',
    items: [
      { instanceId: 'brenna-item-tongs', definitionId: 'builtin.fantasy.craftsman-tools', customName: 'Zange', quantity: 1 },
      { instanceId: 'brenna-item-repair', definitionId: 'builtin.fantasy.craftsman-tools', customName: 'Reparaturset', quantity: 1 },
    ],
    equippedItems: [
      { instanceId: 'brenna-eq-top', definitionId: 'hero.clothing.brenna-doublet', customName: 'Schmiede-Wams (Brenna)', quantity: 1, slot: 'torsoInner' },
      { instanceId: 'brenna-eq-outer', definitionId: 'hero.armor.brenna-chestplate', customName: 'Schmiede-Brustpanzer (Brenna)', quantity: 1, slot: 'torsoOuter' },
      { instanceId: 'brenna-eq-legs', definitionId: 'hero.clothing.brenna-trousers', customName: 'Lederhose (Brenna)', quantity: 1, slot: 'legs' },
      { instanceId: 'brenna-eq-feet', definitionId: 'hero.clothing.brenna-boots', customName: 'Zwergenstiefel (Brenna)', quantity: 1, slot: 'feet' },
      { instanceId: 'brenna-item-hammer', definitionId: 'hero.weapon.brenna-runehammer', customName: 'Runenhammer', quantity: 1, slot: 'mainHand' },
      { instanceId: 'brenna-item-bracer', definitionId: 'hero.special.brenna-runegauntlet', customName: 'Runen-Armschutz „Stimmgabel“', quantity: 1, notes: 'Mit türkisem Kristall', slot: 'special' },
    ],
  },
  {
    sourceId: 'tc-ch-selino-drae',
    displayName: 'Selino Drae',
    nativeAssetId: 'pregen.diplomat',
    race: 'orc',
    classLabel: 'Zollgesandter',
    archetype: 'diplomat',
    essence: 'bound',
    description:
      'Orkischer Zollgesandter zwischen Glastard und Dornell. Verhandelt Frachtzölle, keine Throne.',
    notes:
      'Pfad Schwurgesandter — St. 1: Koordination (core-diplomat) + Amulettschutz (b-guard). Vorschlag: St. 2 Aura der Autorität (d-presence), St. 4 Schlachtruf (d-order), St. 6 Bannerzeichen (d-team).',
    attributes: { strength: 2, dexterity: 1, endurance: 2, mind: 3, perception: 3, charisma: 4 },
    freeSkillRanks: { persuasion: 1, insight: 1, medicine: 2, knowledge: 1, awareness: 1, performance: 1 },
    backgroundTemplateId: 'privilege-elite',
    backgroundName: 'Privileg & Elite',
    backgroundSkillPool: ['persuasion', 'knowledge', 'insight', 'performance'],
    backgroundSkillPoints: { persuasion: 1, insight: 1 },
    archetypeTrainingSkill: 'persuasion',
    specialization: {
      skill: 'persuasion',
      name: 'Frachtzölle verhandeln',
      source: 'background',
      acquiredAtLevel: 1,
    },
    milieuAccess: 'Zollhäuser, Kontore & Gesandtschaften',
    contact: 'Archivarin des Flussknotens',
    complication: 'Strittiges Abkommen zwischen Glastard und Dornell',
    communication: 'Diplomatische Formeln & Siegelprotokolle',
    speciesTraitInstances: [
      { trait: 'natural-protection', source: 'species-creation', acquiredAtLevel: 1 },
      { trait: 'enduring-organism', source: 'species-creation', acquiredAtLevel: 1 },
    ],
    level1EssenceAbilityId: 'b-guard',
    items: [
      { instanceId: 'selino-item-folder', definitionId: 'builtin.fantasy.writing-kit', customName: 'Vertragsmappe / Ledermappe', quantity: 1 },
      { instanceId: 'selino-item-medkit', definitionId: 'builtin.fantasy.healer-kit', customName: 'Medizinisches Set', quantity: 1 },
    ],
    equippedItems: [
      { instanceId: 'selino-eq-top', definitionId: 'hero.clothing.selino-tunic', customName: 'Leinentunika (Selino)', quantity: 1, slot: 'torsoInner' },
      { instanceId: 'selino-eq-outer', definitionId: 'hero.clothing.selino-coat', customName: 'Gesandten-Mantel (Selino)', quantity: 1, slot: 'torsoOuter' },
      { instanceId: 'selino-eq-belt', definitionId: 'hero.clothing.selino-sash', customName: 'Olivgrüne Schärpe (Selino)', quantity: 1, slot: 'belt' },
      { instanceId: 'selino-eq-legs', definitionId: 'hero.clothing.selino-trousers', customName: 'Gesandten-Hose (Selino)', quantity: 1, slot: 'legs' },
      { instanceId: 'selino-eq-feet', definitionId: 'hero.clothing.selino-boots', customName: 'Gesandten-Stiefel (Selino)', quantity: 1, slot: 'feet' },
      { instanceId: 'selino-item-amulet', definitionId: 'hero.accessory.selino-amulet', customName: 'Flussknoten-Amulett', quantity: 1, slot: 'accessory1' },
      { instanceId: 'selino-item-satchel', definitionId: 'hero.container.selino-satchel', customName: 'Umhängetasche (Selino)', quantity: 1, slot: 'back' },
    ],
    containerSeeds: {
      'selino-item-satchel': ['selino-item-folder', null, null, null],
    },
  },
];

export const CANONICAL_HERO_SOURCE_IDS: readonly CanonicalHeroSourceId[] = CANONICAL_HERO_SPECS.map(
  (s) => s.sourceId,
);

/** Frozen pre-CC-11-S3 starter item sets (from origin/main before 13-slot equip migration). */
export const FROZEN_PRE_S3_STARTER_ITEMS: Readonly<
  Record<CanonicalHeroSourceId, readonly CanonicalHeroStarterItem[]>
> = {
  'tc-ch-mira-kelisan': [
    { instanceId: 'mira-item-dagger', definitionId: 'builtin.fantasy.dagger', customName: 'Dolch', quantity: 1 },
    { instanceId: 'mira-item-map', definitionId: 'builtin.fantasy.map', customName: 'Kartenrolle', quantity: 1 },
    { instanceId: 'mira-item-pouch', definitionId: 'builtin.fantasy.belt-pouch', customName: 'Gürteltasche', quantity: 1 },
    { instanceId: 'mira-item-nav', definitionId: 'builtin.fantasy.compass', customName: 'Navigationsbesteck', quantity: 1 },
    { instanceId: 'mira-item-focus', definitionId: 'builtin.fantasy.gemstone', customName: 'Psi-Fokus', quantity: 1 },
  ],
  'tc-ch-oren-vandark': [
    { instanceId: 'oren-item-sword-1', definitionId: 'builtin.fantasy.shortsword', customName: 'Kurzschwert (Hauptwaffe)', quantity: 1 },
    { instanceId: 'oren-item-sword-2', definitionId: 'builtin.fantasy.shortsword', customName: 'Kurzschwert (Nebenhand)', quantity: 1 },
    { instanceId: 'oren-item-medkit', definitionId: 'builtin.fantasy.healer-kit', customName: 'Medizinisches Set', quantity: 1 },
  ],
  'tc-ch-brenna-steelsong': [
    { instanceId: 'brenna-item-hammer', definitionId: 'builtin.fantasy.warhammer', customName: 'Hammer', quantity: 1 },
    { instanceId: 'brenna-item-tongs', definitionId: 'builtin.fantasy.craftsman-tools', customName: 'Zange', quantity: 1 },
    { instanceId: 'brenna-item-bracer', definitionId: 'builtin.fantasy.gemstone', customName: 'Runen-Armschutz „Stimmgabel“', quantity: 1, notes: 'Mit türkisem Kristall' },
    { instanceId: 'brenna-item-repair', definitionId: 'builtin.fantasy.craftsman-tools', customName: 'Reparaturset', quantity: 1 },
  ],
  'tc-ch-selino-drae': [
    { instanceId: 'selino-item-amulet', definitionId: 'builtin.fantasy.gemstone', customName: 'Flussknoten-Amulett', quantity: 1 },
    { instanceId: 'selino-item-folder', definitionId: 'builtin.fantasy.writing-kit', customName: 'Vertragsmappe / Ledermappe', quantity: 1 },
    { instanceId: 'selino-item-medkit', definitionId: 'builtin.fantasy.healer-kit', customName: 'Medizinisches Set', quantity: 1 },
  ],
};

export function buildCanonicalHeroSeedBundle(
  sourceId: string,
  homePlaceSourceId: string | null,
): CanonicalHeroSeedBundle | undefined {
  const spec = CANONICAL_HERO_SPECS.find((row) => row.sourceId === sourceId);
  if (!spec) return undefined;

  const inventoryV2 = buildInventoryV2(spec.items, spec.equippedItems, spec.containerSeeds);
  const freeSkillRanks = buildEmptySkillMap();
  for (const [k, v] of Object.entries(spec.freeSkillRanks)) freeSkillRanks[k] = v;
  const skills = buildFinalSkills(spec);
  const trainedSkills = Object.entries(spec.backgroundSkillPoints)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([skill, count]) => Array.from({ length: count }, () => skill));
  const appearance = buildReferenceCharacterAppearance(spec.sourceId);

  const sagatreeProfile: Record<string, unknown> = {
    archetype: spec.archetype,
    essence: spec.essence,
    speciesTraitInstances: spec.speciesTraitInstances,
    backgroundTemplateId: spec.backgroundTemplateId,
    background: {
      name: spec.backgroundName,
      skillPool: [...spec.backgroundSkillPool],
      trainedSkills,
      backgroundSkillPoints: { ...spec.backgroundSkillPoints },
      specialization: { ...spec.specialization },
      milieuAccess: spec.milieuAccess,
      contact: spec.contact,
      complication: spec.complication,
      communication: spec.communication,
    },
    archetypeTrainingSkill: spec.archetypeTrainingSkill,
    freeSkillRanks,
    specializations: [{ ...spec.specialization }],
    baseAttributes: { ...spec.attributes },
    attributeAdvances: {},
    abilityCatalogVersion: 'v0.1-playtest',
    abilitySetting: 'fantasy',
    level1EssenceAbilityId: spec.level1EssenceAbilityId,
    abilityChoicesByLevel: {},
    drive: 3,
    momentum: 0,
  };

  const sheet: Record<string, unknown> = {
    ruleset_key: 'sagatree-core',
    race: spec.race,
    class: spec.classLabel,
    archetype: spec.archetype,
    nativeTag: 'SagaTree Native',
    sagaSlug: AUENWELT_SAGA_SLUG,
    nativeSourceId: spec.sourceId,
    nativeAssetId: spec.nativeAssetId,
    homePlaceSourceId,
    packageId: AUENWELT_PACKAGE_ID,
    notes: spec.notes,
    attributes: { ...spec.attributes },
    skills,
    sagatreeProfile,
    inventory_schema_version: 2,
    inventory_v2: inventoryV2,
    ...(appearance ? { appearance } : {}),
  };

  return {
    sourceId: spec.sourceId,
    displayName: spec.displayName,
    race: spec.race,
    classLabel: spec.classLabel,
    archetype: spec.archetype,
    level: 1,
    description: spec.description,
    sheet,
    inventoryV2,
    inventoryJson: JSON.stringify(inventoryV2),
  };
}
