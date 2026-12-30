/**
 * hero-modular-catalog — CC-11 Slice 3 (#1518) modular clothing (20 pieces),
 * starter weapons/items (6), and traveler-backpack (1) item definitions.
 *
 * Kept separate from `core-catalog.ts` so the 36 setting-neutral Core archetypes
 * (`CORE_CATALOG_SIZE = 36`) stay completely untouched.
 * Location: src/domains/character/inventory-v2/hero-modular-catalog.ts
 */

import { normalizeItemDefinition } from '../../items/normalize';
import type { CatalogDefinitionRecord } from './catalog';
import type { EquipmentSlot, InventoryState, ItemDefinition, ItemDefinitionLookup } from './types';
import { createEmptyInventory } from './state';

/** Stable definition IDs mapped 1:1 to first-party `/assets/avatars/equipment/<slug>.glb` rigid items. */
export const RIGID_EQUIPMENT_GLB_SLUG_BY_DEF_ID: Readonly<Record<string, string>> = Object.freeze({
  'hero.weapon.mira-dagger': 'mira-dagger',
  'hero.weapon.oren-shortsword': 'oren-shortsword',
  'hero.weapon.brenna-runehammer': 'brenna-runehammer',
  'hero.special.brenna-runegauntlet': 'brenna-runegauntlet',
  'hero.accessory.selino-amulet': 'selino-amulet',
  'hero.container.selino-satchel': 'selino-satchel',
  'hero.container.traveler-backpack': 'traveler-backpack',
});

/** Stable definition IDs mapped 1:1 to CC-11 modular skinned wearable piece IDs. */
export const MODULAR_PIECE_ID_BY_DEF_ID: Readonly<Record<string, string>> = Object.freeze({
  'hero.clothing.mira-corset-top': 'mira-corset-top',
  'hero.clothing.mira-petrol-coat': 'mira-petrol-coat',
  'hero.clothing.mira-belt': 'mira-belt',
  'hero.clothing.mira-trousers-beltless': 'mira-trousers-beltless',
  'hero.clothing.mira-trousers': 'mira-trousers',
  'hero.clothing.mira-boots': 'mira-boots',
  'hero.clothing.oren-shirt': 'oren-shirt',
  'hero.armor.oren-brigandine': 'oren-brigandine',
  'hero.clothing.oren-gloves': 'oren-gloves',
  'hero.clothing.oren-trousers': 'oren-trousers',
  'hero.clothing.oren-boots': 'oren-boots',
  'hero.clothing.brenna-doublet': 'brenna-doublet',
  'hero.armor.brenna-chestplate': 'brenna-chestplate',
  'hero.clothing.brenna-trousers': 'brenna-trousers',
  'hero.clothing.brenna-boots': 'brenna-boots',
  'hero.clothing.selino-tunic': 'selino-tunic',
  'hero.clothing.selino-coat': 'selino-coat',
  'hero.clothing.selino-sash': 'selino-sash',
  'hero.clothing.selino-trousers': 'selino-trousers',
  'hero.clothing.selino-boots': 'selino-boots',
});

function clothingDef(
  id: string,
  name: string,
  description: string,
  slot: EquipmentSlot,
  iconKey: string,
  opts: { type?: 'clothing' | 'armor'; protection?: 1 | 2 | 3; load?: 0 | 1 | 2 | 3; cost?: 0 | 1 | 2 | 3 | 4 | 5 } = {},
): ItemDefinition {
  const type = opts.type ?? 'clothing';
  return normalizeItemDefinition({
    id,
    scope: 'core',
    name,
    description,
    type,
    kindKey: type === 'armor' ? 'armor' : 'clothing',
    isRuleTemplate: false,
    load: opts.load ?? (type === 'armor' ? 2 : 0),
    cost: opts.cost ?? (type === 'armor' ? 2 : 1),
    stackLimit: 1,
    equipSlots: [slot],
    ...(opts.protection ? { protection: opts.protection } : {}),
    iconKey,
    settingTags: ['fantasy'],
  });
}

const RAW_HERO_MODULAR_DEFS: readonly ItemDefinition[] = [
  // --- 20 modular clothing/armor pieces ---
  clothingDef('hero.clothing.mira-corset-top', 'Korsett-Oberteil (Mira)', 'Eng anliegendes Oberteil für die Salzwege.', 'torsoInner', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.mira-petrol-coat', 'Salzwege-Mantel (Mira)', 'Petrolfarbener Reisemantel mit Goldborte.', 'torsoOuter', 'builtin-fantasy-leather-armor', { load: 1 }),
  clothingDef('hero.clothing.mira-belt', 'Leder-Gürtel (Mira)', 'Brauner Ledergürtel mit Messingschnalle.', 'belt', 'builtin-fantasy-belt-pouch'),
  clothingDef('hero.clothing.mira-trousers-beltless', 'Lederhose ohne Gürtel (Mira)', 'Dunkle Lederhose mit Gürtelschlaufen.', 'legs', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.mira-trousers', 'Lederhose (Mira)', 'Dunkle Lederhose aus Miras Erstausstattung.', 'legs', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.mira-boots', 'Schnürstiefel (Mira)', 'Robuste halbhohe Schnürstiefel.', 'feet', 'core-misc-footwear'),

  clothingDef('hero.clothing.oren-shirt', 'Leinenhemd (Oren)', 'Atmungsaktives dunkles Hemd mit Schnürkragen.', 'torsoInner', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.armor.oren-brigandine', 'Schatten-Brigandine (Oren)', 'Leichte genietete Leder-Brigandine.', 'torsoOuter', 'builtin-fantasy-leather-armor', { type: 'armor', protection: 1, load: 1 }),
  clothingDef('hero.clothing.oren-gloves', 'Stulpenhandschuhe (Oren)', 'Eng anliegende Lederhandschuhe mit Stulpe.', 'hands', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.oren-trousers', 'Streunerhose (Oren)', 'Bewegliche dunkle Stoff- und Lederhose.', 'legs', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.oren-boots', 'Schnallenstiefel (Oren)', 'Feste Stiefel mit doppelter Schnalle.', 'feet', 'core-misc-footwear'),

  clothingDef('hero.clothing.brenna-doublet', 'Schmiede-Wams (Brenna)', 'Kurzärmeliges Wams — lässt Runentattoos sichtbar.', 'torsoInner', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.armor.brenna-chestplate', 'Schmiede-Brustpanzer (Brenna)', 'Ärmelloser Stahl-Brustpanzer aus den Zwergenhallen.', 'torsoOuter', 'builtin-fantasy-plate-armor', { type: 'armor', protection: 2, load: 2 }),
  clothingDef('hero.clothing.brenna-trousers', 'Lederhose (Brenna)', 'Kräftige Arbeitshose mit Knieverstärkung.', 'legs', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.brenna-boots', 'Zwergenstiefel (Brenna)', 'Schwere beschlagene Stiefel für sicheren Stand.', 'feet', 'core-misc-footwear'),

  clothingDef('hero.clothing.selino-tunic', 'Leinentunika (Selino)', 'Helle diplomatische Tunika mit weiten Ärmeln.', 'torsoInner', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.selino-coat', 'Gesandten-Mantel (Selino)', 'Auberginefarbener offener Mantel mit Goldstickerei.', 'torsoOuter', 'builtin-fantasy-leather-armor', { load: 1 }),
  clothingDef('hero.clothing.selino-sash', 'Olivgrüne Schärpe (Selino)', 'Gebundene Stoffschärpe mit Knotenzipfeln.', 'belt', 'builtin-fantasy-belt-pouch'),
  clothingDef('hero.clothing.selino-trousers', 'Gesandten-Hose (Selino)', 'Schlichte dunkle Stoffhose für Reisen und Audienzen.', 'legs', 'builtin-fantasy-leather-armor'),
  clothingDef('hero.clothing.selino-boots', 'Gesandten-Stiefel (Selino)', 'Hohe geschmeidige Lederstiefel.', 'feet', 'core-misc-footwear'),

  // --- 6 starter weapons/items + traveler-backpack (rigid 3D attachments) ---
  normalizeItemDefinition({
    id: 'hero.weapon.mira-dagger',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Dolch (Mira)',
    description: 'Geschwungener Dolch mit türkisfarbener Griffwicklung.',
    type: 'weapon',
    kindKey: 'weapon',
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ['mainHand', 'offHand'],
    damage: 'd6+1',
    damageType: 'Stich',
    iconKey: 'builtin-fantasy-dagger',
    model3d: 'model3d:builtin/mira-dagger',
    settingTags: ['fantasy'],
  }),
  normalizeItemDefinition({
    id: 'hero.weapon.oren-shortsword',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Kurzschwert (Oren)',
    description: 'Ausbalanciertes Kurzschwert für den beidhändigen Kampf.',
    type: 'weapon',
    kindKey: 'weapon',
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ['mainHand', 'offHand'],
    damage: 'd6+2',
    damageType: 'Stich / Hieb',
    iconKey: 'builtin-fantasy-longsword',
    model3d: 'model3d:builtin/oren-shortsword',
    settingTags: ['fantasy'],
  }),
  normalizeItemDefinition({
    id: 'hero.weapon.brenna-runehammer',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Runenhammer (Brenna)',
    description: 'Zwergischer Runenhammer mit Bronzebeschlägen.',
    type: 'weapon',
    kindKey: 'weapon',
    load: 2,
    cost: 3,
    stackLimit: 1,
    equipSlots: ['mainHand', 'offHand'],
    damage: 'd8+2',
    damageType: 'Wucht',
    iconKey: 'builtin-fantasy-warhammer',
    model3d: 'model3d:builtin/brenna-runehammer',
    settingTags: ['fantasy'],
  }),
  normalizeItemDefinition({
    id: 'hero.special.brenna-runegauntlet',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Runen-Armschutz „Stimmgabel“',
    description: 'Mechanischer Unterarm-Schutz mit Resonanzkristall.',
    type: 'misc',
    kindKey: 'device',
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ['special'],
    iconKey: 'builtin-fantasy-gemstone',
    model3d: 'model3d:builtin/brenna-runegauntlet',
    settingTags: ['fantasy'],
  }),
  normalizeItemDefinition({
    id: 'hero.accessory.selino-amulet',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Flussknoten-Amulett',
    description: 'Bronzenes Siegelamulett an geflochtenem Lederband.',
    type: 'misc',
    kindKey: 'misc',
    load: 0,
    cost: 2,
    stackLimit: 1,
    equipSlots: ['accessory1'],
    iconKey: 'builtin-fantasy-gemstone',
    model3d: 'model3d:builtin/selino-amulet',
    settingTags: ['fantasy'],
  }),
  normalizeItemDefinition({
    id: 'hero.container.selino-satchel',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Umhängetasche (Selino)',
    description: 'Burgunderrote Ledertasche mit 4 Zusatzplätzen im Rücken-Slot.',
    type: 'container',
    kindKey: 'container',
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ['back'],
    containerCapacity: 4,
    iconKey: 'builtin-fantasy-belt-pouch',
    model3d: 'model3d:builtin/selino-satchel',
    settingTags: ['fantasy'],
  }),
  normalizeItemDefinition({
    id: 'hero.container.traveler-backpack',
    scope: 'core',
    isRuleTemplate: false,
    name: 'Reiserucksack',
    description: 'Robustes Reisegepäck mit gerollter Decke und 6 Zusatzplätzen im Rücken-Slot.',
    type: 'container',
    kindKey: 'container',
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ['back'],
    containerCapacity: 6,
    iconKey: 'builtin-fantasy-backpack',
    model3d: 'model3d:builtin/traveler-backpack',
    settingTags: ['fantasy'],
  }),
];

const HERO_MODULAR_BY_ID = new Map<string, ItemDefinition>(
  RAW_HERO_MODULAR_DEFS.map((d) => [d.id, d]),
);

export const HERO_MODULAR_CATALOG_SIZE = RAW_HERO_MODULAR_DEFS.length;

export function listHeroModularItemDefinitions(): readonly ItemDefinition[] {
  return RAW_HERO_MODULAR_DEFS;
}

export function getHeroModularItemDefinition(definitionId: string): ItemDefinition | undefined {
  return HERO_MODULAR_BY_ID.get(definitionId);
}

export function heroModularCatalogRecords(): CatalogDefinitionRecord[] {
  return RAW_HERO_MODULAR_DEFS.map((definition) => ({
    definition,
    status: 'active',
  }));
}

/** Compose an existing item lookup with the CC-11 modular hero definitions as fallback. */
export function lookupWithHeroModularCatalog(base: ItemDefinitionLookup): ItemDefinitionLookup {
  return (definitionId: string) => base(definitionId) ?? HERO_MODULAR_BY_ID.get(definitionId);
}

/**
 * Default starter inventory for newly created characters so nobody starts unintentionally naked:
 * basic shirt (`torsoInner`), trousers (`legs`), and boots (`feet`) pre-equipped.
 */
export function createStarterCharacterInventory(): InventoryState {
  const state = createEmptyInventory();
  const starters: ReadonlyArray<{ instanceId: string; definitionId: string; slot: EquipmentSlot }> = [
    { instanceId: 'starter-top', definitionId: 'hero.clothing.oren-shirt', slot: 'torsoInner' },
    { instanceId: 'starter-legs', definitionId: 'hero.clothing.mira-trousers-beltless', slot: 'legs' },
    { instanceId: 'starter-feet', definitionId: 'hero.clothing.mira-boots', slot: 'feet' },
  ];
  for (const s of starters) {
    state.instances[s.instanceId] = {
      instanceId: s.instanceId,
      definitionId: s.definitionId,
      quantity: 1,
    };
    state.equipment[s.slot] = s.instanceId;
  }
  return state;
}
