// src/infrastructure/character/avatar/avatar-skinned-wearable-runtime.ts
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

// src/domains/character/inventory-v2/primitives.ts
var EQUIPMENT_SLOTS = [
  "head",
  "torsoInner",
  "torsoOuter",
  "hands",
  "belt",
  "legs",
  "feet",
  "back",
  "mainHand",
  "offHand",
  "accessory1",
  "accessory2",
  "special"
];

// src/domains/items/normalize.ts
var KIND_KEY_FROM_TYPE = {
  weapon: "weapon",
  armor: "armor",
  clothing: "clothing",
  shield: "shield",
  tool: "tool",
  consumable: "consumable",
  container: "container",
  misc: "misc"
};
var ORIGIN_FROM_SCOPE = {
  core: "core-archetype",
  world: "world",
  personal: "personal"
};
function normalizeItemDefinition(def) {
  const origin = def.origin ?? ORIGIN_FROM_SCOPE[def.scope];
  return {
    ...def,
    kindKey: def.kindKey ?? KIND_KEY_FROM_TYPE[def.type],
    origin,
    isRuleTemplate: def.isRuleTemplate ?? origin === "core-archetype"
  };
}

// src/domains/character/inventory-v2/hero-modular-catalog.ts
var RIGID_EQUIPMENT_GLB_SLUG_BY_DEF_ID = Object.freeze({
  "hero.weapon.mira-dagger": "mira-dagger",
  "hero.weapon.oren-shortsword": "oren-shortsword",
  "hero.weapon.brenna-runehammer": "brenna-runehammer",
  "hero.special.brenna-runegauntlet": "brenna-runegauntlet",
  "hero.accessory.selino-amulet": "selino-amulet",
  "hero.container.selino-satchel": "selino-satchel",
  "hero.container.traveler-backpack": "traveler-backpack"
});
var MODULAR_PIECE_ID_BY_DEF_ID = Object.freeze({
  "hero.clothing.mira-corset-top": "mira-corset-top",
  "hero.clothing.mira-petrol-coat": "mira-petrol-coat",
  "hero.clothing.mira-belt": "mira-belt",
  "hero.clothing.mira-trousers-beltless": "mira-trousers-beltless",
  "hero.clothing.mira-trousers": "mira-trousers",
  "hero.clothing.mira-boots": "mira-boots",
  "hero.clothing.oren-shirt": "oren-shirt",
  "hero.armor.oren-brigandine": "oren-brigandine",
  "hero.clothing.oren-gloves": "oren-gloves",
  "hero.clothing.oren-trousers": "oren-trousers",
  "hero.clothing.oren-boots": "oren-boots",
  "hero.clothing.brenna-doublet": "brenna-doublet",
  "hero.armor.brenna-chestplate": "brenna-chestplate",
  "hero.clothing.brenna-trousers": "brenna-trousers",
  "hero.clothing.brenna-boots": "brenna-boots",
  "hero.clothing.selino-tunic": "selino-tunic",
  "hero.clothing.selino-coat": "selino-coat",
  "hero.clothing.selino-sash": "selino-sash",
  "hero.clothing.selino-trousers": "selino-trousers",
  "hero.clothing.selino-boots": "selino-boots"
});
function clothingDef(id, name, description, slot, iconKey, opts = {}) {
  const type = opts.type ?? "clothing";
  return normalizeItemDefinition({
    id,
    scope: "core",
    name,
    description,
    type,
    kindKey: type === "armor" ? "armor" : "clothing",
    isRuleTemplate: false,
    load: opts.load ?? (type === "armor" ? 2 : 0),
    cost: opts.cost ?? (type === "armor" ? 2 : 1),
    stackLimit: 1,
    equipSlots: [slot],
    ...opts.protection ? { protection: opts.protection } : {},
    iconKey,
    settingTags: ["fantasy"]
  });
}
var RAW_HERO_MODULAR_DEFS = [
  // --- 20 modular clothing/armor pieces ---
  clothingDef("hero.clothing.mira-corset-top", "Korsett-Oberteil (Mira)", "Eng anliegendes Oberteil f\xFCr die Salzwege.", "torsoInner", "hero-thumb:mira-corset-top"),
  clothingDef("hero.clothing.mira-petrol-coat", "Salzwege-Mantel (Mira)", "Petrolfarbener Reisemantel mit Goldborte.", "torsoOuter", "hero-thumb:mira-petrol-coat", { load: 1 }),
  clothingDef("hero.clothing.mira-belt", "Leder-G\xFCrtel (Mira)", "Brauner Lederg\xFCrtel mit Messingschnalle.", "belt", "hero-thumb:mira-belt"),
  clothingDef("hero.clothing.mira-trousers-beltless", "Lederhose ohne G\xFCrtel (Mira)", "Dunkle Lederhose mit G\xFCrtelschlaufen.", "legs", "hero-thumb:mira-trousers-beltless"),
  clothingDef("hero.clothing.mira-trousers", "Lederhose (Mira)", "Dunkle Lederhose aus Miras Erstausstattung.", "legs", "hero-thumb:mira-trousers"),
  clothingDef("hero.clothing.mira-boots", "Schn\xFCrstiefel (Mira)", "Robuste halbhohe Schn\xFCrstiefel.", "feet", "hero-thumb:mira-boots"),
  clothingDef("hero.clothing.oren-shirt", "Leinenhemd (Oren)", "Atmungsaktives dunkles Hemd mit Schn\xFCrkragen.", "torsoInner", "hero-thumb:oren-shirt"),
  clothingDef("hero.armor.oren-brigandine", "Schatten-Brigandine (Oren)", "Leichte genietete Leder-Brigandine.", "torsoOuter", "hero-thumb:oren-brigandine", { type: "armor", protection: 1, load: 1 }),
  clothingDef("hero.clothing.oren-gloves", "Stulpenhandschuhe (Oren)", "Eng anliegende Lederhandschuhe mit Stulpe.", "hands", "hero-thumb:oren-gloves"),
  clothingDef("hero.clothing.oren-trousers", "Streunerhose (Oren)", "Bewegliche dunkle Stoff- und Lederhose.", "legs", "hero-thumb:oren-trousers"),
  clothingDef("hero.clothing.oren-boots", "Schnallenstiefel (Oren)", "Feste Stiefel mit doppelter Schnalle.", "feet", "hero-thumb:oren-boots"),
  clothingDef("hero.clothing.brenna-doublet", "Schmiede-Wams (Brenna)", "Kurz\xE4rmeliges Wams \u2014 l\xE4sst Runentattoos sichtbar.", "torsoInner", "hero-thumb:brenna-doublet"),
  clothingDef("hero.armor.brenna-chestplate", "Schmiede-Brustpanzer (Brenna)", "\xC4rmelloser Stahl-Brustpanzer aus den Zwergenhallen.", "torsoOuter", "hero-thumb:brenna-chestplate", { type: "armor", protection: 2, load: 2 }),
  clothingDef("hero.clothing.brenna-trousers", "Lederhose (Brenna)", "Kr\xE4ftige Arbeitshose mit Knieverst\xE4rkung.", "legs", "hero-thumb:brenna-trousers"),
  clothingDef("hero.clothing.brenna-boots", "Zwergenstiefel (Brenna)", "Schwere beschlagene Stiefel f\xFCr sicheren Stand.", "feet", "hero-thumb:brenna-boots"),
  clothingDef("hero.clothing.selino-tunic", "Leinentunika (Selino)", "Helle diplomatische Tunika mit weiten \xC4rmeln.", "torsoInner", "hero-thumb:selino-tunic"),
  clothingDef("hero.clothing.selino-coat", "Gesandten-Mantel (Selino)", "Auberginefarbener offener Mantel mit Goldstickerei.", "torsoOuter", "hero-thumb:selino-coat", { load: 1 }),
  clothingDef("hero.clothing.selino-sash", "Olivgr\xFCne Sch\xE4rpe (Selino)", "Gebundene Stoffsch\xE4rpe mit Knotenzipfeln.", "belt", "hero-thumb:selino-sash"),
  clothingDef("hero.clothing.selino-trousers", "Gesandten-Hose (Selino)", "Schlichte dunkle Stoffhose f\xFCr Reisen und Audienzen.", "legs", "hero-thumb:selino-trousers"),
  clothingDef("hero.clothing.selino-boots", "Gesandten-Stiefel (Selino)", "Hohe geschmeidige Lederstiefel.", "feet", "hero-thumb:selino-boots"),
  // --- 6 starter weapons/items + traveler-backpack (rigid 3D attachments) ---
  normalizeItemDefinition({
    id: "hero.weapon.mira-dagger",
    scope: "core",
    isRuleTemplate: false,
    name: "Dolch (Mira)",
    description: "Geschwungener Dolch mit t\xFCrkisfarbener Griffwicklung.",
    type: "weapon",
    kindKey: "weapon",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d6+1",
    damageType: "Stich",
    iconKey: "hero-thumb:mira-dagger",
    model3d: "model3d:builtin/mira-dagger",
    settingTags: ["fantasy"]
  }),
  normalizeItemDefinition({
    id: "hero.weapon.oren-shortsword",
    scope: "core",
    isRuleTemplate: false,
    name: "Kurzschwert (Oren)",
    description: "Ausbalanciertes Kurzschwert f\xFCr den beidh\xE4ndigen Kampf.",
    type: "weapon",
    kindKey: "weapon",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d6+2",
    damageType: "Stich / Hieb",
    iconKey: "hero-thumb:oren-shortsword",
    model3d: "model3d:builtin/oren-shortsword",
    settingTags: ["fantasy"]
  }),
  normalizeItemDefinition({
    id: "hero.weapon.brenna-runehammer",
    scope: "core",
    isRuleTemplate: false,
    name: "Runenhammer (Brenna)",
    description: "Zwergischer Runenhammer mit Bronzebeschl\xE4gen.",
    type: "weapon",
    kindKey: "weapon",
    load: 2,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d8+2",
    damageType: "Wucht",
    iconKey: "hero-thumb:brenna-runehammer",
    model3d: "model3d:builtin/brenna-runehammer",
    settingTags: ["fantasy"]
  }),
  normalizeItemDefinition({
    id: "hero.special.brenna-runegauntlet",
    scope: "core",
    isRuleTemplate: false,
    name: "Runen-Armschutz \u201EStimmgabel\u201C",
    description: "Mechanischer Unterarm-Schutz mit Resonanzkristall.",
    type: "misc",
    kindKey: "device",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["special"],
    iconKey: "hero-thumb:brenna-runegauntlet",
    model3d: "model3d:builtin/brenna-runegauntlet",
    settingTags: ["fantasy"]
  }),
  normalizeItemDefinition({
    id: "hero.accessory.selino-amulet",
    scope: "core",
    isRuleTemplate: false,
    name: "Flussknoten-Amulett",
    description: "Bronzenes Siegelamulett an geflochtenem Lederband.",
    type: "misc",
    kindKey: "misc",
    load: 0,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["accessory1"],
    iconKey: "hero-thumb:selino-amulet",
    model3d: "model3d:builtin/selino-amulet",
    settingTags: ["fantasy"]
  }),
  normalizeItemDefinition({
    id: "hero.container.selino-satchel",
    scope: "core",
    isRuleTemplate: false,
    name: "Umh\xE4ngetasche (Selino)",
    description: "Burgunderrote Ledertasche mit 4 Zusatzpl\xE4tzen im R\xFCcken-Slot.",
    type: "container",
    kindKey: "container",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["back"],
    containerCapacity: 4,
    iconKey: "hero-thumb:selino-satchel",
    model3d: "model3d:builtin/selino-satchel",
    settingTags: ["fantasy"]
  }),
  normalizeItemDefinition({
    id: "hero.container.traveler-backpack",
    scope: "core",
    isRuleTemplate: false,
    name: "Reiserucksack",
    description: "Robustes Reisegep\xE4ck mit gerollter Decke und 6 Zusatzpl\xE4tzen im R\xFCcken-Slot.",
    type: "container",
    kindKey: "container",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["back"],
    containerCapacity: 6,
    iconKey: "hero-thumb:traveler-backpack",
    model3d: "model3d:builtin/traveler-backpack",
    settingTags: ["fantasy"]
  })
];
var HERO_MODULAR_BY_ID = new Map(
  RAW_HERO_MODULAR_DEFS.map((d) => [d.id, d])
);
var HERO_MODULAR_CATALOG_SIZE = RAW_HERO_MODULAR_DEFS.length;

// src/domains/items/model3d-assets.ts
var ITEM_MODEL3D_ASSET_KEY_PREFIX = "model3d:";
var ITEM_MODEL3D_MAX_BYTES = 50 * 1024 * 1024;
function parseItemModel3dAssetKey(model3d) {
  if (!model3d || typeof model3d !== "string") return null;
  const trimmed = model3d.trim();
  if (!trimmed.startsWith(ITEM_MODEL3D_ASSET_KEY_PREFIX)) return null;
  const id = trimmed.slice(ITEM_MODEL3D_ASSET_KEY_PREFIX.length).trim();
  return id || null;
}

// src/domains/character/inventory-v2/operations.ts
var nameCollator = new Intl.Collator("de-DE");

// src/domains/items/taxonomy.ts
var ITEM_KIND_KEYS = [
  "weapon",
  "armor",
  "shield",
  "tool",
  "device",
  "consumable",
  "container",
  "document",
  "currency",
  "key",
  "food",
  "medical",
  "clothing",
  "resource",
  "sport",
  "entertainment",
  "misc"
];
var ITEM_SETTING_TAGS = ["fantasy", "sci-fi", "contemporary"];
var ITEM_TECH_LEVELS = [
  "primitive",
  "medieval",
  "industrial",
  "modern",
  "near-future",
  "advanced"
];
var ITEM_CONTEXTS = [
  "combat",
  "exploration",
  "survival",
  "medical",
  "social",
  "domestic",
  "office",
  "sports",
  "science",
  "engineering",
  "travel",
  "entertainment",
  "urban"
];
var ITEM_CAPABILITIES = [
  "attack",
  "defend",
  "heal",
  "communicate",
  "navigate",
  "illuminate",
  "repair",
  "scan",
  "record",
  "access",
  "carry",
  "consume",
  "trade",
  "unlock",
  "disguise",
  "entertain",
  "research",
  "survive"
];
var ITEM_ROLES = [
  "ordinary",
  "valuable",
  "quest",
  "evidence",
  "contraband",
  "key-item",
  "personal",
  "collectible"
];
var ITEM_ORIGINS = [
  "core-archetype",
  "builtin-standard",
  "personal",
  "world"
];
var ITEM_INTERACTION_KINDS = [
  "wear_passive",
  "grip_1h",
  "grip_2h",
  "hold_light",
  "consume",
  "use_handheld",
  "use_console",
  "throw_place"
];
var ITEM_WEARABLE_SLOTS = [
  "head",
  "torsoInner",
  "torsoOuter",
  "hands",
  "belt",
  "legs",
  "feet",
  "back",
  "mainHand",
  "offHand",
  "accessory1",
  "accessory2",
  "special"
];
var ITEM_DYE_ZONES = ["primary", "secondary", "metal"];
var KIND_KEY_SET = new Set(ITEM_KIND_KEYS);
var SETTING_TAG_SET = new Set(ITEM_SETTING_TAGS);
var TECH_LEVEL_SET = new Set(ITEM_TECH_LEVELS);
var CONTEXT_SET = new Set(ITEM_CONTEXTS);
var CAPABILITY_SET = new Set(ITEM_CAPABILITIES);
var ROLE_SET = new Set(ITEM_ROLES);
var ORIGIN_SET = new Set(ITEM_ORIGINS);
var INTERACTION_KIND_SET = new Set(ITEM_INTERACTION_KINDS);
var WEARABLE_SLOT_SET = new Set(ITEM_WEARABLE_SLOTS);
var DYE_ZONE_SET = new Set(ITEM_DYE_ZONES);

// src/domains/items/packs/core-snapshots.ts
var CORE_MECHANIC_SNAPSHOTS = Object.freeze({
  "core.weapon.light-melee": Object.freeze({
    type: "weapon",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d6+1",
    damageType: "Kinetisch",
    traits: ["Finesse"]
  }),
  "core.weapon.standard-melee": Object.freeze({
    type: "weapon",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d8+2",
    damageType: "Kinetisch"
  }),
  "core.weapon.heavy-melee": Object.freeze({
    type: "weapon",
    load: 2,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d10+3",
    damageType: "Kinetisch"
  }),
  "core.weapon.reach-melee": Object.freeze({
    type: "weapon",
    load: 2,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d8+2",
    damageType: "Kinetisch",
    traits: ["Reichweite"]
  }),
  "core.weapon.light-ranged": Object.freeze({
    type: "weapon",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d6+1",
    damageType: "Kinetisch"
  }),
  "core.weapon.standard-ranged": Object.freeze({
    type: "weapon",
    load: 1,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d8+2",
    damageType: "Kinetisch"
  }),
  "core.weapon.heavy-ranged": Object.freeze({
    type: "weapon",
    load: 2,
    cost: 4,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d10+3",
    damageType: "Kinetisch"
  }),
  "core.weapon.armor-piercing": Object.freeze({
    type: "weapon",
    load: 2,
    cost: 4,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d8+2",
    damageType: "Kinetisch",
    traits: ["Durchdringung 1"]
  }),
  "core.armor.light": Object.freeze({
    type: "armor",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["torsoOuter"],
    protection: 1,
    requirements: { minimumStrength: 1 }
  }),
  "core.armor.medium": Object.freeze({
    type: "armor",
    load: 2,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["torsoOuter"],
    protection: 2,
    requirements: { minimumStrength: 2 }
  }),
  "core.armor.heavy": Object.freeze({
    type: "armor",
    load: 3,
    cost: 4,
    stackLimit: 1,
    equipSlots: ["torsoOuter"],
    protection: 3,
    requirements: { minimumStrength: 4 }
  }),
  "core.shield.standard": Object.freeze({
    type: "shield",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    traits: ["+1 Verteidigung", "1 Hand"]
  }),
  "core.tool.medical": Object.freeze({
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.repair": Object.freeze({
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.precision": Object.freeze({
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.survival": Object.freeze({
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.climbing": Object.freeze({
    type: "tool",
    load: 2,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.navigation": Object.freeze({
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.research": Object.freeze({
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  }),
  "core.tool.craft": Object.freeze({
    type: "tool",
    load: 2,
    cost: 2,
    stackLimit: 1
  }),
  "core.consumable.medical": Object.freeze({
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  }),
  "core.consumable.repair": Object.freeze({
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  }),
  "core.consumable.ration": Object.freeze({
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  }),
  "core.consumable.energy": Object.freeze({
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  }),
  "core.consumable.general": Object.freeze({
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  }),
  "core.container.pouch": Object.freeze({
    type: "container",
    load: 0,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["belt"],
    containerCapacity: 2
  }),
  "core.container.bag": Object.freeze({
    type: "container",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["back"],
    containerCapacity: 4
  }),
  "core.container.backpack": Object.freeze({
    type: "container",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["back"],
    containerCapacity: 6
  }),
  "core.container.transport": Object.freeze({
    type: "container",
    load: 2,
    cost: 2,
    stackLimit: 1,
    containerCapacity: 10
  }),
  "core.misc.light-source": Object.freeze({
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 3
  }),
  "core.misc.rope": Object.freeze({
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 2
  }),
  "core.misc.documentation": Object.freeze({
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 3
  }),
  "core.misc.communicator": Object.freeze({
    type: "misc",
    load: 0,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["accessory1", "accessory2"]
  }),
  "core.misc.headgear": Object.freeze({
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["head"]
  }),
  "core.misc.special-device": Object.freeze({
    type: "misc",
    load: 1,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["special"]
  }),
  "core.misc.footwear": Object.freeze({
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["feet"]
  })
});

// src/domains/items/packs/build-standard-item.ts
function builtinDefinitionIdToIconKey(definitionId) {
  return definitionId.replace(/\./g, "-");
}
function copyDyeProfile(profile) {
  if (!profile) return void 0;
  return {
    dyeable: profile.dyeable,
    ...profile.defaultHex ? { defaultHex: profile.defaultHex } : {},
    ...profile.zones ? { zones: [...profile.zones] } : {}
  };
}
function buildStandardItem(input) {
  const iconKey = input.iconKey ?? builtinDefinitionIdToIconKey(input.id);
  const dyeProfile = copyDyeProfile(input.dyeProfile);
  const sharedMeta = {
    iconKey,
    ...input.assetKey ? { assetKey: input.assetKey } : {},
    kindKey: input.kindKey,
    settingTags: [...input.settingTags],
    techLevel: input.techLevel,
    contexts: input.contexts ? [...input.contexts] : void 0,
    capabilities: input.capabilities ? [...input.capabilities] : void 0,
    roles: input.roles ? [...input.roles] : void 0,
    isRuleTemplate: false,
    ...input.equivalenceGroupId ? { equivalenceGroupId: input.equivalenceGroupId } : {},
    ...input.interactionKind ? { interactionKind: input.interactionKind } : {},
    ...input.wearableSlot ? { wearableSlot: input.wearableSlot } : {},
    ...dyeProfile ? { dyeProfile } : {}
  };
  const basedOn = input.basedOnDefinitionId;
  if (basedOn !== void 0) {
    const snapshot = CORE_MECHANIC_SNAPSHOTS[basedOn];
    if (!snapshot) {
      throw new Error(`buildStandardItem: unknown Core snapshot ${basedOn} for ${input.id}`);
    }
    return {
      id: input.id,
      scope: "core",
      origin: "builtin-standard",
      basedOnDefinitionId: basedOn,
      name: input.name,
      description: input.description,
      type: snapshot.type,
      load: snapshot.load,
      cost: snapshot.cost,
      stackLimit: snapshot.stackLimit,
      requirements: snapshot.requirements,
      equipSlots: snapshot.equipSlots,
      twoHanded: snapshot.twoHanded,
      containerCapacity: snapshot.containerCapacity,
      damage: snapshot.damage,
      damageType: snapshot.damageType,
      protection: snapshot.protection,
      traits: snapshot.traits,
      ...sharedMeta
    };
  }
  if (input.type === void 0 || input.load === void 0 || input.cost === void 0) {
    throw new Error(
      `buildStandardItem: narrative item ${input.id} requires type, load, and cost`
    );
  }
  return {
    id: input.id,
    scope: "core",
    origin: "builtin-standard",
    name: input.name,
    description: input.description,
    type: input.type,
    load: input.load,
    cost: input.cost,
    stackLimit: input.stackLimit ?? 1,
    requirements: input.requirements,
    equipSlots: input.equipSlots,
    twoHanded: input.twoHanded,
    containerCapacity: input.containerCapacity,
    damage: input.damage,
    damageType: input.damageType,
    protection: input.protection,
    traits: input.traits,
    ...sharedMeta
  };
}

// src/domains/items/packs/contemporary-basic.ts
var SETTING = ["contemporary"];
var TECH = "modern";
var CONTEMPORARY_BASIC_DEFINITIONS = Object.freeze([
  buildStandardItem({
    id: "builtin.contemporary.smartphone",
    name: "Smartphone",
    description: "Allt\xE4gliches Mobiltelefon f\xFCr Anrufe, Nachrichten und Apps.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["social", "office", "urban", "travel"],
    capabilities: ["communicate", "record"],
    kindKey: "device",
    roles: ["personal"],
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    wearableSlot: "accessory1",
    basedOnDefinitionId: "core.misc.communicator"
  }),
  buildStandardItem({
    id: "builtin.contemporary.laptop",
    name: "Laptop",
    description: "Tragbarer Computer f\xFCr Arbeit, Studium und Unterhaltung.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office", "entertainment"],
    capabilities: ["record", "research"],
    kindKey: "device",
    equivalenceGroupId: "info_console",
    interactionKind: "use_console",
    wearableSlot: "special",
    basedOnDefinitionId: "core.misc.special-device"
  }),
  buildStandardItem({
    id: "builtin.contemporary.tablet",
    name: "Tablet",
    description: "Flaches Touch-Ger\xE4t f\xFCr Lesen, Notizen und Medien.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office", "entertainment"],
    capabilities: ["record"],
    kindKey: "device",
    equivalenceGroupId: "info_console",
    interactionKind: "use_console",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.contemporary.headphones",
    name: "Kopfh\xF6rer",
    description: "\xDCber-Ohr- oder In-Ear-Kopfh\xF6rer f\xFCr Musik und Anrufe.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["entertainment", "travel"],
    capabilities: ["entertain"],
    kindKey: "device",
    equivalenceGroupId: "entertainment",
    interactionKind: "wear_passive",
    wearableSlot: "head",
    dyeProfile: { dyeable: true, defaultHex: "#23262C", zones: ["primary", "metal"] },
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.charger",
    name: "Ladeger\xE4t",
    description: "Netzteil und Kabel zum Laden g\xE4ngiger Ger\xE4te.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "office"],
    capabilities: ["repair"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 2
  }),
  buildStandardItem({
    id: "builtin.contemporary.powerbank",
    name: "Powerbank",
    description: "Tragbarer Akku zum Nachladen unterwegs.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "survival"],
    capabilities: ["survive"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.consumable.energy"
  }),
  buildStandardItem({
    id: "builtin.contemporary.wallet",
    name: "Geldb\xF6rse",
    description: "Kleine B\xF6rse f\xFCr Karten, Ausweis und Bargeld.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["urban", "social"],
    capabilities: ["carry"],
    roles: ["personal"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "belt",
    dyeProfile: { dyeable: true, defaultHex: "#3D2E28", zones: ["primary"] },
    basedOnDefinitionId: "core.container.pouch"
  }),
  buildStandardItem({
    id: "builtin.contemporary.cash",
    name: "Bargeld",
    description: "Scheine und M\xFCnzen f\xFCr allt\xE4gliche Zahlungen.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["urban", "social"],
    capabilities: ["trade"],
    kindKey: "currency",
    roles: ["valuable"],
    equivalenceGroupId: "currency",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.bank-card",
    name: "Bankkarte",
    description: "Zahlungskarte f\xFCr Konten und Automaten. Narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["urban", "office"],
    capabilities: ["trade", "access"],
    kindKey: "currency",
    roles: ["personal"],
    equivalenceGroupId: "currency",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.id-card",
    name: "Personalausweis",
    description: "Amtlicher Identit\xE4tsnachweis. Narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["urban", "office"],
    capabilities: ["access"],
    kindKey: "document",
    roles: ["personal", "key-item"],
    equivalenceGroupId: "documents",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.drivers-license",
    name: "F\xFChrerschein",
    description: "Berechtigung zum F\xFChren von Kraftfahrzeugen. Narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "urban"],
    capabilities: ["access"],
    kindKey: "document",
    roles: ["personal", "key-item"],
    equivalenceGroupId: "documents",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.keyring",
    name: "Schl\xFCsselbund",
    description: "Haus-, B\xFCro- und Nebenschl\xFCssel an einem Ring.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["domestic", "urban"],
    capabilities: ["unlock", "access"],
    kindKey: "key",
    roles: ["personal", "key-item"],
    equivalenceGroupId: "access_key",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.key-card",
    name: "Schl\xFCsselkarte",
    description: "Magnet- oder Chipkarte f\xFCr T\xFCren und Zutritt.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office", "urban"],
    capabilities: ["access", "unlock"],
    kindKey: "key",
    roles: ["key-item"],
    equivalenceGroupId: "access_key",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.backpack",
    name: "Tagesrucksack",
    description: "Alltagsrucksack f\xFCr Schule, Pendeln und Reisen.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "urban"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "back",
    dyeProfile: { dyeable: true, defaultHex: "#2C3440", zones: ["primary", "secondary"] },
    basedOnDefinitionId: "core.container.backpack"
  }),
  buildStandardItem({
    id: "builtin.contemporary.handbag",
    name: "Handtasche",
    description: "Kleine Tasche f\xFCr pers\xF6nliche Dinge.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["social", "urban"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "offHand",
    dyeProfile: { dyeable: true, defaultHex: "#4A312A", zones: ["primary", "metal"] },
    basedOnDefinitionId: "core.container.bag"
  }),
  buildStandardItem({
    id: "builtin.contemporary.shopping-bag",
    name: "Einkaufstasche",
    description: "Tragetasche f\xFCr Eink\xE4ufe und lose Gegenst\xE4nde.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["domestic", "urban"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "offHand",
    dyeProfile: { dyeable: true, defaultHex: "#CFC7B8", zones: ["primary"] },
    basedOnDefinitionId: "core.container.bag"
  }),
  buildStandardItem({
    id: "builtin.contemporary.notebook",
    name: "Notizbuch",
    description: "Gebundenes Heft f\xFCr Notizen und Skizzen.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office", "social"],
    capabilities: ["record"],
    kindKey: "document",
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.contemporary.ballpoint-pen",
    name: "Kugelschreiber",
    description: "Allt\xE4glicher Schreibstift. Rein narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office"],
    capabilities: ["record"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 5
  }),
  buildStandardItem({
    id: "builtin.contemporary.document-folder",
    name: "Dokumentenmappe",
    description: "Mappe f\xFCr Unterlagen und Ausdrucke.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office"],
    capabilities: ["carry", "record"],
    kindKey: "document",
    equivalenceGroupId: "documents",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.contemporary.contract",
    name: "Vertrag",
    description: "Schriftliche Vereinbarung. Rein narrativ, ohne Kampfwerte.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office", "social"],
    kindKey: "document",
    roles: ["evidence", "quest"],
    equivalenceGroupId: "documents",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.flashlight",
    name: "Taschenlampe",
    description: "Batteriebetriebene Lichtquelle f\xFCr dunkle Orte.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["survival", "urban", "exploration"],
    capabilities: ["illuminate"],
    kindKey: "device",
    equivalenceGroupId: "portable_light",
    interactionKind: "hold_light",
    wearableSlot: "offHand",
    basedOnDefinitionId: "core.misc.light-source"
  }),
  buildStandardItem({
    id: "builtin.contemporary.lighter",
    name: "Feuerzeug",
    description: "Kleines Feuerzeug zum Entz\xFCnden von Flammen.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["survival", "domestic"],
    capabilities: ["survive"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 2
  }),
  buildStandardItem({
    id: "builtin.contemporary.umbrella",
    name: "Regenschirm",
    description: "Klappbarer Schirm gegen Regen.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["urban", "travel"],
    capabilities: ["survive"],
    kindKey: "misc",
    equivalenceGroupId: "survival_gear",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    dyeProfile: { dyeable: true, defaultHex: "#182233", zones: ["primary"] },
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.water-bottle",
    name: "Wasserflasche",
    description: "Wiederbef\xFCllbare Flasche mit Trinkwasser.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "sports", "survival"],
    capabilities: ["consume", "survive"],
    kindKey: "food",
    equivalenceGroupId: "food_drink",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.ration"
  }),
  buildStandardItem({
    id: "builtin.contemporary.coffee-cup",
    name: "Kaffeebecher",
    description: "To-go-Becher f\xFCr Hei\xDFgetr\xE4nke. Rein narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["office", "social", "domestic"],
    capabilities: ["consume"],
    kindKey: "food",
    equivalenceGroupId: "food_drink",
    interactionKind: "consume",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.groceries",
    name: "Lebensmittel",
    description: "Allt\xE4gliche Nahrungsmittel f\xFCr Haushalt und Pause.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["domestic", "survival"],
    capabilities: ["consume"],
    kindKey: "food",
    equivalenceGroupId: "food_drink",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.ration"
  }),
  buildStandardItem({
    id: "builtin.contemporary.kitchen-knife",
    name: "Messer",
    description: "Kompaktes Alltagsmesser f\xFCr K\xFCche und Behelfseinsatz.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["domestic"],
    capabilities: ["attack", "survive"],
    kindKey: "tool",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    type: "tool",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.first-aid-kit",
    name: "Erste-Hilfe-Koffer",
    description: "Pflaster, Verb\xE4nde und Desinfektion f\xFCr kleine Notf\xE4lle.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["medical", "sports", "survival"],
    capabilities: ["heal"],
    kindKey: "medical",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.medical"
  }),
  buildStandardItem({
    id: "builtin.contemporary.medication",
    name: "Medipack",
    description: "Kompaktes Akut-Medipack mit Tabletten und Schmerzgel. Verbrauch; Wirkung szenenabh\xE4ngig.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["medical", "domestic"],
    capabilities: ["heal", "consume"],
    kindKey: "medical",
    equivalenceGroupId: "heal_consumable",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.medical"
  }),
  buildStandardItem({
    id: "builtin.contemporary.toolbox",
    name: "Multitool-Koffer",
    description: "Kasten mit Multitool, Schraubenziehern, Zange und Hammer.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["engineering", "domestic"],
    capabilities: ["repair"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.craft"
  }),
  buildStandardItem({
    id: "builtin.contemporary.duct-tape",
    name: "Klebeband",
    description: "Stabiles Gewebeband f\xFCr provisorische Reparaturen.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["engineering", "survival"],
    capabilities: ["repair", "consume"],
    kindKey: "resource",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.consumable.repair"
  }),
  buildStandardItem({
    id: "builtin.contemporary.work-gloves",
    name: "Arbeitshandschuhe",
    description: "Schutzhandschuhe f\xFCr Werkstatt und Baustelle.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["engineering"],
    kindKey: "clothing",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "hands",
    dyeProfile: { dyeable: true, defaultHex: "#6E5A3E", zones: ["primary", "secondary"] },
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.work-clothes",
    name: "Arbeitskleidung",
    description: "Robuste Kleidung f\xFCr k\xF6rperliche Arbeit.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["engineering", "domestic"],
    kindKey: "clothing",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoInner",
    dyeProfile: { dyeable: true, defaultHex: "#3A4A5C", zones: ["primary", "secondary"] },
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.bike-helmet",
    name: "Fahrradhelm",
    description: "Kopfschutz f\xFCr Radfahren und \xE4hnliche Aktivit\xE4ten.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["sports", "travel", "urban"],
    kindKey: "clothing",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "head",
    dyeProfile: { dyeable: true, defaultHex: "#097D92", zones: ["primary", "secondary"] },
    basedOnDefinitionId: "core.misc.headgear"
  }),
  buildStandardItem({
    id: "builtin.contemporary.transit-ticket",
    name: "Fahrkarte",
    description: "Ticket f\xFCr Bus, Bahn oder vergleichbaren Nahverkehr. Narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "urban"],
    capabilities: ["access"],
    kindKey: "document",
    equivalenceGroupId: "documents",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 5
  }),
  buildStandardItem({
    id: "builtin.contemporary.car-keys",
    name: "Autoschl\xFCssel",
    description: "Schl\xFCssel oder Funk\xF6ffner f\xFCr ein Fahrzeug.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["travel", "urban"],
    capabilities: ["access", "unlock"],
    kindKey: "key",
    roles: ["personal", "key-item"],
    equivalenceGroupId: "access_key",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.soccer-ball",
    name: "Fu\xDFball",
    description: "Ball f\xFCr Training und Spiel. Rein narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["sports", "entertainment"],
    capabilities: ["entertain"],
    kindKey: "sport",
    equivalenceGroupId: "entertainment",
    interactionKind: "throw_place",
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.whistle",
    name: "Trillerpfeife",
    description: "Pfeife f\xFCr Schiedsrichter, Training oder Aufmerksamkeit.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["sports"],
    capabilities: ["communicate"],
    kindKey: "sport",
    equivalenceGroupId: "entertainment",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.contemporary.sports-bag",
    name: "Sporttasche",
    description: "Tasche f\xFCr Sportkleidung und Trainingszeug.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["sports", "travel"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "back",
    dyeProfile: { dyeable: true, defaultHex: "#1F2937", zones: ["primary", "secondary"] },
    basedOnDefinitionId: "core.container.bag"
  }),
  buildStandardItem({
    id: "builtin.contemporary.guitar",
    name: "Gitarre",
    description: "Akustik- oder Elektrogitarre f\xFCr Unterhaltung. Rein narrativ.",
    settingTags: SETTING,
    techLevel: TECH,
    contexts: ["entertainment", "social"],
    capabilities: ["entertain"],
    kindKey: "entertainment",
    equivalenceGroupId: "entertainment",
    interactionKind: "grip_2h",
    wearableSlot: "back",
    type: "misc",
    load: 2,
    cost: 3,
    stackLimit: 1
  })
]);
var CONTEMPORARY_BASIC_PACK = Object.freeze({
  id: "builtin:contemporary-basic",
  version: 2,
  name: "Contemporary Basic",
  description: "Kuratierter markenfreier Gegenwarts-Startkatalog: Alltag, B\xFCro, Familie, Sport und Stadt.",
  settingTags: SETTING,
  definitionIds: Object.freeze(CONTEMPORARY_BASIC_DEFINITIONS.map((d) => d.id))
});

// src/domains/items/packs/context-packs.ts
function pack(id, name, description, settingTags, definitionIds) {
  return Object.freeze({
    id,
    version: 1,
    name,
    description,
    settingTags,
    definitionIds: Object.freeze([...definitionIds])
  });
}
var CONTEXT_PACK_ADVENTURE = pack(
  "builtin:context-adventure",
  "Adventure",
  "Reise-, Licht- und Erkundungsgegenst\xE4nde f\xFCr Abenteuerstarts.",
  ["fantasy", "sci-fi"],
  [
    "builtin.fantasy.torch",
    "builtin.fantasy.lantern",
    "builtin.fantasy.rope",
    "builtin.fantasy.grappling-hook",
    "builtin.fantasy.backpack",
    "builtin.fantasy.map",
    "builtin.fantasy.compass",
    "builtin.fantasy.travel-rations",
    "builtin.fantasy.waterskin",
    "builtin.scifi.flashlight",
    "builtin.scifi.navigation-module",
    "builtin.scifi.universal-backpack",
    "builtin.scifi.emergency-ration",
    "builtin.scifi.signal-beacon"
  ]
);
var CONTEXT_PACK_COMBAT = pack(
  "builtin:context-combat",
  "Combat",
  "Waffen, Schutz und Munition ohne Markenbezug.",
  ["fantasy", "sci-fi"],
  [
    "builtin.fantasy.longsword",
    "builtin.fantasy.shortsword",
    "builtin.fantasy.dagger",
    "builtin.fantasy.battle-axe",
    "builtin.fantasy.warhammer",
    "builtin.fantasy.spear",
    "builtin.fantasy.quarterstaff",
    "builtin.fantasy.shortbow",
    "builtin.fantasy.longbow",
    "builtin.fantasy.crossbow",
    "builtin.fantasy.arrows",
    "builtin.fantasy.bolts",
    "builtin.fantasy.light-shield",
    "builtin.fantasy.leather-armor",
    "builtin.fantasy.chainmail",
    "builtin.fantasy.plate-armor",
    "builtin.scifi.compact-energy-weapon",
    "builtin.scifi.standard-energy-weapon",
    "builtin.scifi.heavy-energy-rifle",
    "builtin.scifi.stun-device",
    "builtin.scifi.energy-blade",
    "builtin.scifi.light-protective-suit",
    "builtin.scifi.tactical-protective-suit",
    "builtin.scifi.heavy-protective-suit",
    "builtin.scifi.personal-shield-emitter",
    "builtin.scifi.ammo-pack"
  ]
);
var CONTEXT_PACK_SURVIVAL = pack(
  "builtin:context-survival",
  "Survival",
  "\xDCberleben, Licht, Nahrung und Behelfsmittel.",
  ["fantasy", "sci-fi", "contemporary"],
  [
    "builtin.fantasy.travel-rations",
    "builtin.fantasy.waterskin",
    "builtin.fantasy.torch",
    "builtin.fantasy.rope",
    "builtin.fantasy.blanket",
    "builtin.fantasy.tinderbox",
    "builtin.scifi.emergency-ration",
    "builtin.scifi.water-purifier",
    "builtin.scifi.breathing-apparatus",
    "builtin.scifi.signal-beacon",
    "builtin.scifi.cable-tether",
    "builtin.contemporary.flashlight",
    "builtin.contemporary.lighter",
    "builtin.contemporary.water-bottle",
    "builtin.contemporary.powerbank",
    "builtin.contemporary.duct-tape",
    "builtin.contemporary.first-aid-kit"
  ]
);
var CONTEXT_PACK_MEDICAL = pack(
  "builtin:context-medical",
  "Medical",
  "Heilmittel, Medkits und Antitoxine.",
  ["fantasy", "sci-fi", "contemporary"],
  [
    "builtin.fantasy.healing-potion",
    "builtin.fantasy.antidote",
    "builtin.fantasy.healer-kit",
    "builtin.scifi.medkit",
    "builtin.scifi.hypospray",
    "builtin.scifi.antitoxin",
    "builtin.contemporary.first-aid-kit",
    "builtin.contemporary.medication"
  ]
);
var CONTEXT_PACK_OFFICE = pack(
  "builtin:context-office",
  "Office",
  "B\xFCro- und Arbeitsplatzgegenst\xE4nde der Gegenwart.",
  ["contemporary"],
  [
    "builtin.contemporary.smartphone",
    "builtin.contemporary.laptop",
    "builtin.contemporary.tablet",
    "builtin.contemporary.notebook",
    "builtin.contemporary.ballpoint-pen",
    "builtin.contemporary.document-folder",
    "builtin.contemporary.contract",
    "builtin.contemporary.key-card",
    "builtin.contemporary.id-card",
    "builtin.contemporary.coffee-cup",
    "builtin.contemporary.charger"
  ]
);
var CONTEXT_PACK_DOMESTIC = pack(
  "builtin:context-domestic",
  "Domestic",
  "Haushalts- und Alltagsgegenst\xE4nde.",
  ["contemporary", "fantasy"],
  [
    "builtin.contemporary.groceries",
    "builtin.contemporary.kitchen-knife",
    "builtin.contemporary.shopping-bag",
    "builtin.contemporary.keyring",
    "builtin.contemporary.coffee-cup",
    "builtin.contemporary.medication",
    "builtin.contemporary.lighter",
    "builtin.contemporary.work-clothes",
    "builtin.fantasy.blanket",
    "builtin.fantasy.keyring"
  ]
);
var CONTEXT_PACK_SOCIAL = pack(
  "builtin:context-social",
  "Social",
  "Soziale Requisiten, Kommunikation und Wertgegenst\xE4nde.",
  ["fantasy", "sci-fi", "contemporary"],
  [
    "builtin.contemporary.smartphone",
    "builtin.contemporary.wallet",
    "builtin.contemporary.cash",
    "builtin.contemporary.coffee-cup",
    "builtin.contemporary.contract",
    "builtin.contemporary.guitar",
    "builtin.fantasy.sealed-letter",
    "builtin.fantasy.coin-purse",
    "builtin.fantasy.gemstone",
    "builtin.fantasy.musical-instrument",
    "builtin.scifi.communicator",
    "builtin.scifi.credits",
    "builtin.scifi.encrypted-file"
  ]
);
var CONTEXT_PACK_SPORTS = pack(
  "builtin:context-sports",
  "Sports",
  "Sport- und Trainingsgegenst\xE4nde.",
  ["contemporary"],
  [
    "builtin.contemporary.soccer-ball",
    "builtin.contemporary.whistle",
    "builtin.contemporary.sports-bag",
    "builtin.contemporary.bike-helmet",
    "builtin.contemporary.water-bottle",
    "builtin.contemporary.first-aid-kit"
  ]
);
var CONTEXT_PACK_SCIENCE = pack(
  "builtin:context-science",
  "Science",
  "Analyse-, Proben- und Forschungsausr\xFCstung.",
  ["sci-fi", "fantasy"],
  [
    "builtin.scifi.hand-scanner",
    "builtin.scifi.multi-scanner",
    "builtin.scifi.research-kit",
    "builtin.scifi.sample-container",
    "builtin.scifi.datapad",
    "builtin.scifi.data-chip",
    "builtin.fantasy.book"
  ]
);
var CONTEXT_PACK_ENGINEERING = pack(
  "builtin:context-engineering",
  "Engineering",
  "Werkzeug, Reparaturmaterial und technische Hilfsmittel.",
  ["sci-fi", "fantasy", "contemporary"],
  [
    "builtin.scifi.engineering-kit",
    "builtin.scifi.precision-tools",
    "builtin.scifi.repair-material",
    "builtin.scifi.multitool",
    "builtin.scifi.energy-cell",
    "builtin.scifi.portable-energy-pack",
    "builtin.scifi.cable-tether",
    "builtin.scifi.equipment-bag",
    "builtin.fantasy.craftsman-tools",
    "builtin.contemporary.toolbox",
    "builtin.contemporary.duct-tape",
    "builtin.contemporary.work-gloves",
    "builtin.contemporary.work-clothes"
  ]
);
var CONTEXT_PACK_TRAVEL = pack(
  "builtin:context-travel",
  "Travel",
  "Reisegep\xE4ck, Orientierung und Unterwegs-Versorgung.",
  ["fantasy", "sci-fi", "contemporary"],
  [
    "builtin.fantasy.backpack",
    "builtin.fantasy.map",
    "builtin.fantasy.compass",
    "builtin.fantasy.travel-rations",
    "builtin.scifi.universal-backpack",
    "builtin.scifi.navigation-module",
    "builtin.scifi.emergency-ration",
    "builtin.contemporary.backpack",
    "builtin.contemporary.transit-ticket",
    "builtin.contemporary.car-keys",
    "builtin.contemporary.drivers-license",
    "builtin.contemporary.umbrella",
    "builtin.contemporary.powerbank"
  ]
);
var CONTEXT_PACK_ENTERTAINMENT = pack(
  "builtin:context-entertainment",
  "Entertainment",
  "Unterhaltung und Freizeitrequisiten.",
  ["fantasy", "contemporary"],
  [
    "builtin.fantasy.musical-instrument",
    "builtin.fantasy.book",
    "builtin.contemporary.headphones",
    "builtin.contemporary.guitar",
    "builtin.contemporary.tablet",
    "builtin.contemporary.soccer-ball"
  ]
);
var CONTEXT_PACK_URBAN = pack(
  "builtin:context-urban",
  "Urban",
  "Stadtalltag: Zugang, Zahlung, Mobilit\xE4t.",
  ["contemporary", "fantasy", "sci-fi"],
  [
    "builtin.contemporary.smartphone",
    "builtin.contemporary.wallet",
    "builtin.contemporary.cash",
    "builtin.contemporary.bank-card",
    "builtin.contemporary.id-card",
    "builtin.contemporary.keyring",
    "builtin.contemporary.key-card",
    "builtin.contemporary.transit-ticket",
    "builtin.contemporary.car-keys",
    "builtin.contemporary.umbrella",
    "builtin.contemporary.flashlight",
    "builtin.fantasy.lockpicks",
    "builtin.fantasy.coin-purse",
    "builtin.scifi.access-card",
    "builtin.scifi.identity-module",
    "builtin.scifi.credits"
  ]
);
var CONTEXT_PACK_SPACE = pack(
  "builtin:context-space",
  "Space",
  "Raumfahrt- und EVA-Ausr\xFCstung ohne Franchise-Bezug.",
  ["sci-fi"],
  [
    "builtin.scifi.spacesuit",
    "builtin.scifi.breathing-apparatus",
    "builtin.scifi.signal-beacon",
    "builtin.scifi.cable-tether",
    "builtin.scifi.portable-energy-pack",
    "builtin.scifi.communicator",
    "builtin.scifi.navigation-module",
    "builtin.scifi.energy-cell",
    "builtin.scifi.universal-backpack"
  ]
);
var CONTEXT_PACKS = Object.freeze([
  CONTEXT_PACK_ADVENTURE,
  CONTEXT_PACK_COMBAT,
  CONTEXT_PACK_SURVIVAL,
  CONTEXT_PACK_MEDICAL,
  CONTEXT_PACK_OFFICE,
  CONTEXT_PACK_DOMESTIC,
  CONTEXT_PACK_SOCIAL,
  CONTEXT_PACK_SPORTS,
  CONTEXT_PACK_SCIENCE,
  CONTEXT_PACK_ENGINEERING,
  CONTEXT_PACK_TRAVEL,
  CONTEXT_PACK_ENTERTAINMENT,
  CONTEXT_PACK_URBAN,
  CONTEXT_PACK_SPACE
]);

// src/domains/items/packs/fantasy-basic.ts
var SETTING2 = ["fantasy"];
var TECH2 = "medieval";
var FANTASY_BASIC_DEFINITIONS = Object.freeze([
  buildStandardItem({
    id: "builtin.fantasy.longsword",
    name: "Langschwert",
    description: "Ausgewogenes Einhandschwert f\xFCr den regul\xE4ren Nahkampf.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.standard-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.shortsword",
    name: "Kurzschwert",
    description: "Leichte Klinge f\xFCr enge R\xE4ume und schnelle St\xF6\xDFe.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.light-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.dagger",
    name: "Dolch",
    description: "Kurze Stichwaffe, leicht zu verbergen und im Nahkampf n\xFCtzlich.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.light-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.battle-axe",
    name: "Streitaxt",
    description: "Einhandaxt mit genug Wucht f\xFCr den regul\xE4ren Nahkampf.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.standard-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.warhammer",
    name: "Kriegshammer",
    description: "Zweih\xE4ndiger Hammer mit hoher Wucht gegen gepanzerte Gegner.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.heavy-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.spear",
    name: "Speer",
    description: "Stangenwaffe mit verl\xE4ngerter Reichweite im Nahkampf.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.reach-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.quarterstaff",
    name: "Kampfstab",
    description: "Zweih\xE4ndiger Holzstab mit Reichweite; vielseitig und unauff\xE4llig.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.reach-melee"
  }),
  buildStandardItem({
    id: "builtin.fantasy.shortbow",
    name: "Kurzbogen",
    description: "Kompakter Bogen f\xFCr kurze bis mittlere Distanz.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.light-ranged"
  }),
  buildStandardItem({
    id: "builtin.fantasy.longbow",
    name: "Langbogen",
    description: "Klassischer Fernkampfbogen f\xFCr den typischen Schusswechsel.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.standard-ranged"
  }),
  buildStandardItem({
    id: "builtin.fantasy.crossbow",
    name: "Armbrust",
    description: "Schwere Fernkampfwaffe mit hoher Durchschlagskraft; braucht beide H\xE4nde.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.heavy-ranged"
  }),
  buildStandardItem({
    id: "builtin.fantasy.arrows",
    name: "Pfeile",
    description: "Geb\xFCndelte Pfeile als Verbrauch f\xFCr Bogenwaffen. Kein eigener Schaden.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["consume"],
    kindKey: "resource",
    equivalenceGroupId: "ammo",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.general"
  }),
  buildStandardItem({
    id: "builtin.fantasy.bolts",
    name: "Bolzen",
    description: "Armbrustbolzen als Verbrauch. Kein eigener Schaden.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["consume"],
    kindKey: "resource",
    equivalenceGroupId: "ammo",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.general"
  }),
  buildStandardItem({
    id: "builtin.fantasy.light-shield",
    name: "Leichter Schild",
    description: "Tragbarer Holz- oder Lederschild f\xFCr eine Hand.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "shield",
    equivalenceGroupId: "shield_guard",
    interactionKind: "grip_1h",
    wearableSlot: "offHand",
    dyeProfile: { dyeable: true, defaultHex: "#6B4C35", zones: ["primary", "metal"] },
    basedOnDefinitionId: "core.shield.standard"
  }),
  buildStandardItem({
    id: "builtin.fantasy.leather-armor",
    name: "Lederharnisch",
    description: "Leichter K\xF6rperschutz aus geh\xE4rtetem Leder ohne starke Einschr\xE4nkung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoOuter",
    dyeProfile: { dyeable: true, defaultHex: "#5A3B28", zones: ["primary", "secondary", "metal"] },
    basedOnDefinitionId: "core.armor.light"
  }),
  buildStandardItem({
    id: "builtin.fantasy.chainmail",
    name: "Kettenhemd",
    description: "Mittlerer K\xF6rperschutz aus verschlungenen Ringen; braucht etwas Kraft.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoOuter",
    dyeProfile: { dyeable: false, defaultHex: "#6E747B", zones: ["metal"] },
    basedOnDefinitionId: "core.armor.medium"
  }),
  buildStandardItem({
    id: "builtin.fantasy.plate-armor",
    name: "Plattenr\xFCstung",
    description: "Schwerer Metallschutz mit maximalem Kern-Schutz; nur mit genug St\xE4rke.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoOuter",
    dyeProfile: { dyeable: true, defaultHex: "#848B94", zones: ["secondary", "metal"] },
    basedOnDefinitionId: "core.armor.heavy"
  }),
  buildStandardItem({
    id: "builtin.fantasy.healing-potion",
    name: "Heiltrank",
    description: "Trank f\xFCr medizinische Szenen. Konkrete Wirkung legt Weltprofil oder F\xE4higkeit fest.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["medical", "survival"],
    capabilities: ["heal", "consume"],
    kindKey: "medical",
    equivalenceGroupId: "heal_consumable",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.medical"
  }),
  buildStandardItem({
    id: "builtin.fantasy.antidote",
    name: "Gegengift",
    description: "Mittel gegen Gifte und Toxine. Verbrauch; Wirkung ist szenenabh\xE4ngig.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["medical"],
    capabilities: ["heal", "consume"],
    kindKey: "medical",
    equivalenceGroupId: "heal_consumable",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.medical"
  }),
  buildStandardItem({
    id: "builtin.fantasy.travel-rations",
    name: "Reiseproviant",
    description: "Getrocknete Nahrung f\xFCr unterwegs. Verbrauchen reduziert die Menge um 1.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["survival", "travel"],
    capabilities: ["consume", "survive"],
    kindKey: "food",
    equivalenceGroupId: "food_drink",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.ration"
  }),
  buildStandardItem({
    id: "builtin.fantasy.waterskin",
    name: "Wasserschlauch",
    description: "Gef\xFCllter Schlauch mit Trinkwasser f\xFCr die Reise.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["survival", "travel"],
    capabilities: ["consume", "survive"],
    kindKey: "food",
    equivalenceGroupId: "food_drink",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.ration"
  }),
  buildStandardItem({
    id: "builtin.fantasy.torch",
    name: "Fackel",
    description: "Pechgetr\xE4nkte Fackel f\xFCr dunkle G\xE4nge und H\xF6hlen.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["exploration", "survival"],
    capabilities: ["illuminate"],
    kindKey: "tool",
    equivalenceGroupId: "portable_light",
    interactionKind: "hold_light",
    wearableSlot: "offHand",
    basedOnDefinitionId: "core.misc.light-source"
  }),
  buildStandardItem({
    id: "builtin.fantasy.lantern",
    name: "Laterne",
    description: "Gesch\xFCtzte \xD6llaterne; zuverl\xE4ssiger als eine offene Fackel.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["exploration", "survival"],
    capabilities: ["illuminate"],
    kindKey: "tool",
    equivalenceGroupId: "portable_light",
    interactionKind: "hold_light",
    wearableSlot: "offHand",
    basedOnDefinitionId: "core.misc.light-source"
  }),
  buildStandardItem({
    id: "builtin.fantasy.rope",
    name: "Seil",
    description: "Hanfseil zum Klettern, Sichern und Ziehen.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["exploration", "survival"],
    capabilities: ["survive"],
    kindKey: "tool",
    equivalenceGroupId: "survival_gear",
    interactionKind: "throw_place",
    basedOnDefinitionId: "core.misc.rope"
  }),
  buildStandardItem({
    id: "builtin.fantasy.grappling-hook",
    name: "Enterhaken",
    description: "Haken mit Seilanschluss f\xFCr Kletter- und Enterman\xF6ver.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["exploration"],
    capabilities: ["survive"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "throw_place",
    basedOnDefinitionId: "core.tool.climbing"
  }),
  buildStandardItem({
    id: "builtin.fantasy.backpack",
    name: "Reiserucksack",
    description: "Lederner Reiserucksack mit Platz f\xFCr Ausr\xFCstung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["travel", "survival"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "back",
    dyeProfile: { dyeable: true, defaultHex: "#4B3629", zones: ["primary", "secondary", "metal"] },
    basedOnDefinitionId: "core.container.backpack"
  }),
  buildStandardItem({
    id: "builtin.fantasy.belt-pouch",
    name: "G\xFCrteltasche",
    description: "Kleine Tasche am G\xFCrtel f\xFCr M\xFCnzen und Kleinteile.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["travel"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "belt",
    dyeProfile: { dyeable: true, defaultHex: "#5A3B28", zones: ["primary", "metal"] },
    basedOnDefinitionId: "core.container.pouch"
  }),
  buildStandardItem({
    id: "builtin.fantasy.lockpicks",
    name: "Dietrich-Set",
    description: "Feine Stifte und Haken zum \xD6ffnen einfacher Schl\xF6sser.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["exploration", "urban"],
    capabilities: ["unlock"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.precision"
  }),
  buildStandardItem({
    id: "builtin.fantasy.healer-kit",
    name: "Heiler-Tasche",
    description: "Verb\xE4nde, Salben und Nadeln f\xFCr Feldversorgung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["medical"],
    capabilities: ["heal"],
    kindKey: "medical",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.medical"
  }),
  buildStandardItem({
    id: "builtin.fantasy.craftsman-tools",
    name: "Handwerkszeug",
    description: "Hammer, Zange und Feilen f\xFCr Reparatur und Fertigung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["engineering"],
    capabilities: ["repair"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.craft"
  }),
  buildStandardItem({
    id: "builtin.fantasy.map",
    name: "Karte",
    description: "Handgezeichnete Gebietskarte zur Orientierung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["travel", "exploration"],
    capabilities: ["navigate"],
    kindKey: "document",
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.navigation"
  }),
  buildStandardItem({
    id: "builtin.fantasy.compass",
    name: "Kompass",
    description: "Magnetnadel zur Himmelsrichtungsbestimmung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["travel", "exploration"],
    capabilities: ["navigate"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.navigation"
  }),
  buildStandardItem({
    id: "builtin.fantasy.writing-kit",
    name: "Schreibzeug",
    description: "Feder, Tinte und Pergament zum Festhalten von Notizen.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["social", "office"],
    capabilities: ["record"],
    kindKey: "document",
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.fantasy.sealed-letter",
    name: "Versiegelter Brief",
    description: "Verschlossenes Schreiben mit Wachssiegel. Rein narrativ.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["social"],
    roles: ["quest", "evidence"],
    kindKey: "document",
    equivalenceGroupId: "documents",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 0,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.fantasy.book",
    name: "Gebundenes Buch",
    description: "Gebundenes Werk mit Wissen, Geschichten oder Ritualnotizen.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["science", "entertainment"],
    capabilities: ["research"],
    kindKey: "document",
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.fantasy.keyring",
    name: "Schl\xFCsselbund",
    description: "Mehrere Schl\xFCssel an einem Ring. \xD6ffnet passende Schl\xF6sser narrativ.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["urban", "domestic"],
    capabilities: ["unlock", "access"],
    kindKey: "key",
    roles: ["key-item"],
    equivalenceGroupId: "access_key",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.fantasy.coin-purse",
    name: "M\xFCnzbeutel",
    description: "Kleiner Beutel mit M\xFCnzen f\xFCr Handel und Bestechung.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["social", "urban"],
    capabilities: ["trade"],
    kindKey: "currency",
    roles: ["valuable"],
    equivalenceGroupId: "currency",
    interactionKind: "wear_passive",
    wearableSlot: "belt",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.fantasy.gemstone",
    name: "Edelstein",
    description: "Geschliffener Stein von sp\xFCrbarem Wert. Rein narrativ/wertvoll.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["social"],
    capabilities: ["trade"],
    kindKey: "resource",
    roles: ["valuable", "collectible"],
    equivalenceGroupId: "currency",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 3,
    stackLimit: 5
  }),
  buildStandardItem({
    id: "builtin.fantasy.blanket",
    name: "Decke",
    description: "Wolldecke gegen K\xE4lte bei Nachtlagern.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["survival", "domestic"],
    capabilities: ["survive"],
    kindKey: "misc",
    equivalenceGroupId: "survival_gear",
    interactionKind: "throw_place",
    dyeProfile: { dyeable: true, defaultHex: "#6F685A", zones: ["primary"] },
    basedOnDefinitionId: "core.tool.survival"
  }),
  buildStandardItem({
    id: "builtin.fantasy.tinderbox",
    name: "Zunderzeug",
    description: "Feuerstein, Stahl und Zunder zum Entfachen von Flammen.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["survival"],
    capabilities: ["survive", "illuminate"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.survival"
  }),
  buildStandardItem({
    id: "builtin.fantasy.musical-instrument",
    name: "Musikinstrument",
    description: "Tragbares Instrument f\xFCr Unterhaltung und soziale Szenen.",
    settingTags: SETTING2,
    techLevel: TECH2,
    contexts: ["entertainment", "social"],
    capabilities: ["entertain"],
    kindKey: "entertainment",
    equivalenceGroupId: "entertainment",
    interactionKind: "grip_2h",
    wearableSlot: "back",
    type: "misc",
    load: 1,
    cost: 2,
    stackLimit: 1
  })
]);
var FANTASY_BASIC_PACK = Object.freeze({
  id: "builtin:fantasy-basic",
  version: 2,
  name: "Fantasy Basic",
  description: "Kuratierter markenfreier Fantasy-Startkatalog: Waffen, R\xFCstung, Reise- und Alltagsgegenst\xE4nde.",
  settingTags: SETTING2,
  definitionIds: Object.freeze(FANTASY_BASIC_DEFINITIONS.map((d) => d.id))
});

// src/domains/items/packs/scifi-basic.ts
var SETTING3 = ["sci-fi"];
var TECH3 = "advanced";
var SCIFI_BASIC_DEFINITIONS = Object.freeze([
  buildStandardItem({
    id: "builtin.scifi.compact-energy-weapon",
    name: "Kompakte Energiewaffe",
    description: "Handliche Energiewaffe f\xFCr kurze bis mittlere Distanz.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.light-ranged"
  }),
  buildStandardItem({
    id: "builtin.scifi.standard-energy-weapon",
    name: "Standard-Energiewaffe",
    description: "Regul\xE4re Seitenwaffe f\xFCr den typischen Feuerkampf.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.standard-ranged"
  }),
  buildStandardItem({
    id: "builtin.scifi.heavy-energy-rifle",
    name: "Schweres Energiegewehr",
    description: "Zweih\xE4ndige Energiewaffe mit hoher Durchschlagskraft.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_2h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.heavy-ranged"
  }),
  buildStandardItem({
    id: "builtin.scifi.stun-device",
    name: "Bet\xE4ubungsger\xE4t",
    description: "Nichtt\xF6dliche Nah- oder Fernkampfwaffe zum Ausschalten ohne t\xF6dlichen Schaden.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat", "urban"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "ranged_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.light-ranged"
  }),
  buildStandardItem({
    id: "builtin.scifi.energy-blade",
    name: "Vibroklinge",
    description: "Nahkampfwaffe mit energiegeladenem, vibrierendem Schneidefeld.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    interactionKind: "grip_1h",
    wearableSlot: "mainHand",
    basedOnDefinitionId: "core.weapon.standard-melee"
  }),
  buildStandardItem({
    id: "builtin.scifi.light-protective-suit",
    name: "Leichter Schutzanzug",
    description: "Flexible Schutzschicht ohne starke Bewegungseinschr\xE4nkung.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoInner",
    dyeProfile: { dyeable: true, defaultHex: "#283240", zones: ["primary", "secondary"] },
    basedOnDefinitionId: "core.armor.light"
  }),
  buildStandardItem({
    id: "builtin.scifi.tactical-protective-suit",
    name: "Taktischer Schutzanzug",
    description: "Ausgewogener K\xF6rperschutz f\xFCr Einsatzteams; braucht etwas Kraft.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoOuter",
    dyeProfile: { dyeable: true, defaultHex: "#1E2530", zones: ["primary", "secondary", "metal"] },
    basedOnDefinitionId: "core.armor.medium"
  }),
  buildStandardItem({
    id: "builtin.scifi.heavy-protective-suit",
    name: "Schwerer Schutzanzug",
    description: "Schwerer Einsatzanzug mit maximalem Kern-Schutz.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoOuter",
    dyeProfile: { dyeable: true, defaultHex: "#3B424D", zones: ["primary", "secondary", "metal"] },
    basedOnDefinitionId: "core.armor.heavy"
  }),
  buildStandardItem({
    id: "builtin.scifi.personal-shield-emitter",
    name: "Pers\xF6nlicher Schildemitter",
    description: "Tragbarer Emitter, der wie ein Schild eine Hand belegt.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "device",
    equivalenceGroupId: "shield_guard",
    interactionKind: "grip_1h",
    wearableSlot: "offHand",
    basedOnDefinitionId: "core.shield.standard"
  }),
  buildStandardItem({
    id: "builtin.scifi.energy-cell",
    name: "Energiezelle",
    description: "Austauschbare Zelle als Betriebsmittel f\xFCr Ger\xE4te und Waffen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering", "survival"],
    capabilities: ["consume"],
    kindKey: "resource",
    equivalenceGroupId: "tools",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.energy"
  }),
  buildStandardItem({
    id: "builtin.scifi.ammo-pack",
    name: "Munitionspack",
    description: "Nachladepack f\xFCr Energiewaffen. Kein eigener Schaden.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["combat"],
    capabilities: ["consume"],
    kindKey: "resource",
    equivalenceGroupId: "ammo",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.general"
  }),
  buildStandardItem({
    id: "builtin.scifi.medkit",
    name: "Medkit",
    description: "Kompaktes medizinisches Set f\xFCr Feldversorgung.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["medical"],
    capabilities: ["heal"],
    kindKey: "medical",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.medical"
  }),
  buildStandardItem({
    id: "builtin.scifi.hypospray",
    name: "Nano-Injektor",
    description: "Injizierbarer medizinischer Nano-Verbrauch f\xFCr Akutbehandlung.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["medical"],
    capabilities: ["heal", "consume"],
    kindKey: "medical",
    equivalenceGroupId: "heal_consumable",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.medical"
  }),
  buildStandardItem({
    id: "builtin.scifi.antitoxin",
    name: "Antitoxin",
    description: "Gegenmittel gegen Toxine und Biogifte. Verbrauch.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["medical"],
    capabilities: ["heal", "consume"],
    kindKey: "medical",
    equivalenceGroupId: "heal_consumable",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.medical"
  }),
  buildStandardItem({
    id: "builtin.scifi.emergency-ration",
    name: "Notration",
    description: "Komprimierte Nahrung f\xFCr Notlagen und lange Missionen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["survival", "travel"],
    capabilities: ["consume", "survive"],
    kindKey: "food",
    equivalenceGroupId: "food_drink",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.ration"
  }),
  buildStandardItem({
    id: "builtin.scifi.water-purifier",
    name: "Wasseraufbereiter",
    description: "Kleines Ger\xE4t zur Aufbereitung von Trinkwasser vor Ort.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["survival"],
    capabilities: ["survive"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.survival"
  }),
  buildStandardItem({
    id: "builtin.scifi.communicator",
    name: "Kommunikator",
    description: "Tragbares Ger\xE4t zur Kommunikation \xFCber Distanz.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["social", "travel"],
    capabilities: ["communicate"],
    kindKey: "device",
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    wearableSlot: "accessory1",
    basedOnDefinitionId: "core.misc.communicator"
  }),
  buildStandardItem({
    id: "builtin.scifi.datapad",
    name: "Datenpad",
    description: "Tragbarer Datenleser und Notizger\xE4t.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["office", "science"],
    capabilities: ["record", "research"],
    kindKey: "device",
    equivalenceGroupId: "info_console",
    interactionKind: "use_console",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.scifi.hand-scanner",
    name: "Handscanner",
    description: "Kompakter Scanner f\xFCr Oberfl\xE4chen und einfache Messungen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["science", "exploration"],
    capabilities: ["scan", "research"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.research"
  }),
  buildStandardItem({
    id: "builtin.scifi.multi-scanner",
    name: "Bio-Scanner",
    description: "Vielseitiges Analyseger\xE4t f\xFCr Umwelt, Material und Biozeichen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["science", "exploration"],
    capabilities: ["scan", "research"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.research"
  }),
  buildStandardItem({
    id: "builtin.scifi.navigation-module",
    name: "Navigationsmodul",
    description: "Modul zur Orientierung und Routenplanung in unbekanntem Terrain.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["travel", "exploration"],
    capabilities: ["navigate"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.navigation"
  }),
  buildStandardItem({
    id: "builtin.scifi.engineering-kit",
    name: "Engineering-Kit",
    description: "Werkzeugsatz f\xFCr Wartung und Feldreparaturen an Technik.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering"],
    capabilities: ["repair"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.repair"
  }),
  buildStandardItem({
    id: "builtin.scifi.precision-tools",
    name: "Cyber-Deck",
    description: "Tragbares Pr\xE4zisions- und Interface-Werkzeug f\xFCr Elektronik und Sperrsysteme.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering"],
    capabilities: ["repair", "unlock"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_console",
    basedOnDefinitionId: "core.tool.precision"
  }),
  buildStandardItem({
    id: "builtin.scifi.repair-material",
    name: "Reparaturmaterial",
    description: "Verbrauchsteile und Dichtmittel f\xFCr Reparaturen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering"],
    capabilities: ["repair", "consume"],
    kindKey: "resource",
    equivalenceGroupId: "tools",
    interactionKind: "consume",
    basedOnDefinitionId: "core.consumable.repair"
  }),
  buildStandardItem({
    id: "builtin.scifi.research-kit",
    name: "Holo-Deck",
    description: "Kompakte Holo-Konsole mit Instrumenten f\xFCr Labor- und Feldanalyse.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["science"],
    capabilities: ["research"],
    kindKey: "device",
    equivalenceGroupId: "info_console",
    interactionKind: "use_console",
    basedOnDefinitionId: "core.tool.research"
  }),
  buildStandardItem({
    id: "builtin.scifi.sample-container",
    name: "Probenbeh\xE4lter",
    description: "Versiegelbarer Beh\xE4lter f\xFCr Proben und Empfindliches.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["science"],
    capabilities: ["carry", "research"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "belt",
    basedOnDefinitionId: "core.container.pouch"
  }),
  buildStandardItem({
    id: "builtin.scifi.flashlight",
    name: "Holo-Leuchte",
    description: "Kompakte tragbare Lichtquelle f\xFCr dunkle Korridore und Au\xDFenarbeiten.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["exploration", "survival"],
    capabilities: ["illuminate"],
    kindKey: "device",
    equivalenceGroupId: "portable_light",
    interactionKind: "hold_light",
    wearableSlot: "offHand",
    basedOnDefinitionId: "core.misc.light-source"
  }),
  buildStandardItem({
    id: "builtin.scifi.multitool",
    name: "Multitool",
    description: "Kombiniertes Handwerkzeug f\xFCr allt\xE4gliche technische Aufgaben.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering", "survival"],
    capabilities: ["repair"],
    kindKey: "tool",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.tool.craft"
  }),
  buildStandardItem({
    id: "builtin.scifi.access-card",
    name: "Zugangskarte",
    description: "Berechtigungskarte f\xFCr T\xFCren und Terminals. Narrativ.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["urban", "office"],
    capabilities: ["access", "unlock"],
    kindKey: "key",
    roles: ["key-item"],
    equivalenceGroupId: "access_key",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.scifi.identity-module",
    name: "Identit\xE4tsmodul",
    description: "Pers\xF6nliches Identifikationsmodul f\xFCr Zugang und Nachweis.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["urban", "social"],
    capabilities: ["access"],
    kindKey: "key",
    roles: ["personal", "key-item"],
    equivalenceGroupId: "access_key",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 2,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.scifi.data-chip",
    name: "Datenchip",
    description: "Kleiner Datentr\xE4ger f\xFCr Dateien und Logs.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["science", "office"],
    capabilities: ["record"],
    kindKey: "document",
    equivalenceGroupId: "info_console",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.misc.documentation"
  }),
  buildStandardItem({
    id: "builtin.scifi.encrypted-file",
    name: "Verschl\xFCsselte Datei",
    description: "Gesch\xFCtzte Datenablage. Inhalt und Schl\xFCssel sind narrativ.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["science", "social"],
    capabilities: ["record"],
    kindKey: "document",
    roles: ["evidence", "quest"],
    equivalenceGroupId: "documents",
    interactionKind: "use_console",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.scifi.credits",
    name: "Credits",
    description: "Digitale oder physische Zahlungseinheit f\xFCr Handel.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["social", "urban"],
    capabilities: ["trade"],
    kindKey: "currency",
    roles: ["valuable"],
    equivalenceGroupId: "currency",
    interactionKind: "use_handheld",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 1
  }),
  buildStandardItem({
    id: "builtin.scifi.universal-backpack",
    name: "Grav-Container",
    description: "Leichtgewichtiger modularer R\xFCcken-Container f\xFCr Mission und Alltag.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["travel", "survival"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "back",
    dyeProfile: { dyeable: true, defaultHex: "#253342", zones: ["primary", "secondary", "metal"] },
    basedOnDefinitionId: "core.container.backpack"
  }),
  buildStandardItem({
    id: "builtin.scifi.equipment-bag",
    name: "Ausr\xFCstungstasche",
    description: "Robuste Tasche f\xFCr Werkzeug und Einsatzmaterial.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering", "travel"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    interactionKind: "wear_passive",
    wearableSlot: "back",
    dyeProfile: { dyeable: true, defaultHex: "#333C46", zones: ["primary", "metal"] },
    basedOnDefinitionId: "core.container.bag"
  }),
  buildStandardItem({
    id: "builtin.scifi.spacesuit",
    name: "Raumanzug",
    description: "Druckanzug f\xFCr Au\xDFenbordeins\xE4tze und luftlose Umgebungen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["survival", "exploration"],
    capabilities: ["survive", "defend"],
    kindKey: "clothing",
    equivalenceGroupId: "armor_gear",
    interactionKind: "wear_passive",
    wearableSlot: "torsoOuter",
    dyeProfile: { dyeable: true, defaultHex: "#D8DEE6", zones: ["primary", "secondary", "metal"] },
    basedOnDefinitionId: "core.armor.medium"
  }),
  buildStandardItem({
    id: "builtin.scifi.breathing-apparatus",
    name: "Atemger\xE4t",
    description: "Tragbares Atemsystem f\xFCr toxische oder d\xFCnne Atmosph\xE4ren.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["survival"],
    capabilities: ["survive"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "wear_passive",
    wearableSlot: "head",
    basedOnDefinitionId: "core.tool.survival"
  }),
  buildStandardItem({
    id: "builtin.scifi.signal-beacon",
    name: "Signalgeber",
    description: "Notfallbake zum Aussenden von Ortungs- und Hilfsignalen.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["survival", "travel"],
    capabilities: ["communicate", "survive"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "throw_place",
    wearableSlot: "special",
    basedOnDefinitionId: "core.misc.special-device"
  }),
  buildStandardItem({
    id: "builtin.scifi.cable-tether",
    name: "Kabel/Leine",
    description: "Sicherungsleine oder Daten-/Energiekabel f\xFCr Arbeit und EVA.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering", "survival"],
    capabilities: ["survive"],
    kindKey: "tool",
    equivalenceGroupId: "survival_gear",
    interactionKind: "throw_place",
    basedOnDefinitionId: "core.misc.rope"
  }),
  buildStandardItem({
    id: "builtin.scifi.portable-energy-pack",
    name: "Tragbarer Energiepack",
    description: "Mobiler Energiespeicher f\xFCr Ger\xE4te und Notstrom.",
    settingTags: SETTING3,
    techLevel: TECH3,
    contexts: ["engineering", "survival"],
    capabilities: ["survive"],
    kindKey: "device",
    equivalenceGroupId: "tools",
    interactionKind: "use_handheld",
    basedOnDefinitionId: "core.consumable.energy"
  })
]);
var SCIFI_BASIC_PACK = Object.freeze({
  id: "builtin:scifi-basic",
  version: 2,
  name: "Sci-Fi Basic",
  description: "Kuratierter markenfreier Science-Fiction-Startkatalog: Energieausr\xFCstung, Medizin, Technik und Raumfahrt.",
  settingTags: SETTING3,
  definitionIds: Object.freeze(SCIFI_BASIC_DEFINITIONS.map((d) => d.id))
});

// src/domains/items/packs/terra-cona-starter.ts
var SETTING4 = ["fantasy"];
var TECH4 = "medieval";
var TERRA_CONA_STARTER_PACK_ID = "builtin:terra-cona-starter";
var TERRA_CONA_STARTER_DEFINITIONS = Object.freeze([
  buildStandardItem({
    id: "builtin.terra-cona.mira-petrol-coat",
    name: "Salzwege-Mantel",
    description: "Petrolfarbener Reisemantel f\xFCr die Salzwege, wetterfest und mit Messingschlie\xDFen.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["travel", "exploration"],
    kindKey: "clothing",
    type: "clothing",
    load: 1,
    cost: 2,
    equipSlots: ["torsoOuter"],
    wearableSlot: "torsoOuter",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#1F5C66", zones: ["primary", "secondary", "metal"] },
    assetKey: "wearable:mira-petrol-coat",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.mira-bodice",
    name: "Kartografen-Mieder",
    description: "Eng geschnittenes Ledermieder mit Taschen f\xFCr Zeichenstifte und kleine Kartenrollen.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["travel", "urban"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["torsoInner"],
    wearableSlot: "torsoInner",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#4A362C", zones: ["primary", "secondary"] },
    assetKey: "wearable:mira-corset-top",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.mira-trousers",
    name: "Dorneller Lederhose",
    description: "Robuste, g\xFCrtellose Lederhose mit verst\xE4rkten Knie-Panels f\xFCr weite Reisen.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["travel", "exploration"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["legs"],
    wearableSlot: "legs",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#3D2E28", zones: ["primary"] },
    assetKey: "wearable:mira-trousers-beltless",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.mira-belt",
    name: "Messing-Reiseg\xFCrtel",
    description: "Warmbrauner Lederg\xFCrtel mit mattem altem Messing-Rechteckverschluss und Ziern\xE4hten.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["travel"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["belt"],
    wearableSlot: "belt",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: false, defaultHex: "#5A3B28", zones: ["primary", "metal"] },
    assetKey: "wearable:mira-belt",
    iconKey: "builtin-fantasy-belt-pouch"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.mira-boots",
    name: "Salzwege-Schn\xFCrstiefel",
    description: "Kn\xF6chelhohe Schn\xFCrstiefel aus ge\xF6ltem Leder f\xFCr lange Etappen auf Schotter und Stein.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["travel", "exploration"],
    kindKey: "clothing",
    wearableSlot: "feet",
    interactionKind: "wear_passive",
    assetKey: "wearable:mira-boots",
    iconKey: "builtin-fantasy-leather-armor",
    basedOnDefinitionId: "core.misc.footwear"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.mira-dagger",
    name: "Salzwege-Dolch",
    description: "Schlanker Reisedolch mit griffigem Lederheft, leicht zu f\xFChren und schnell gezogen.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat", "exploration"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    wearableSlot: "mainHand",
    interactionKind: "grip_1h",
    assetKey: "item:mira-dagger",
    iconKey: "builtin-fantasy-dagger",
    basedOnDefinitionId: "core.weapon.light-melee"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.oren-brigandine",
    name: "Schatten-Brigandine",
    description: "Leichte, dunkel genietete Brigandine, die Beweglichkeit in engen Gassen bewahrt.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat", "urban"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    wearableSlot: "torsoOuter",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#2B3038", zones: ["primary", "secondary", "metal"] },
    assetKey: "wearable:oren-brigandine",
    iconKey: "builtin-fantasy-leather-armor",
    basedOnDefinitionId: "core.armor.light"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.oren-shirt",
    name: "Dunkles Schattenhemd",
    description: "Schlichtes anthrazitfarbenes Unterhemd mit geschn\xFCrter V-\xD6ffnung und langen \xC4rmeln.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["urban", "travel"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["torsoInner"],
    wearableSlot: "torsoInner",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#23262C", zones: ["primary"] },
    assetKey: "wearable:oren-shirt",
    iconKey: "builtin-fantasy-blanket"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.oren-gloves",
    name: "Leder-Schnallenhandschuhe",
    description: "Feste Lederhandschuhe mit schmalen Riemenschnallen f\xFCr sicheren Griff beim Klettern.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["urban", "combat"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["hands"],
    wearableSlot: "hands",
    interactionKind: "wear_passive",
    assetKey: "wearable:oren-gloves",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.oren-trousers",
    name: "Gassenl\xE4ufer-Hose",
    description: "Dunkle Stoff- und Lederhose mit flexiblem Schnitt f\xFCr Dach- und Gassenwege.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["urban", "exploration"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["legs"],
    wearableSlot: "legs",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#2A2D33", zones: ["primary"] },
    assetKey: "wearable:oren-trousers",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.oren-boots",
    name: "Schattenl\xE4ufer-Stiefel",
    description: "Weich besohlte Lederstiefel f\xFCr leisen Tritt auf nassem Kopfsteinpflaster.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["urban", "exploration"],
    kindKey: "clothing",
    wearableSlot: "feet",
    interactionKind: "wear_passive",
    assetKey: "wearable:oren-boots",
    iconKey: "builtin-fantasy-leather-armor",
    basedOnDefinitionId: "core.misc.footwear"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.oren-dagger",
    name: "Hafenklinge",
    description: "Ausbalancierte Stichklinge der Hafenviertel f\xFCr schnelle Nahkampfman\xF6ver.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat", "urban"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    wearableSlot: "mainHand",
    interactionKind: "grip_1h",
    assetKey: "item:oren-shortsword",
    iconKey: "builtin-fantasy-dagger",
    basedOnDefinitionId: "core.weapon.light-melee"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.brenna-gambeson",
    name: "Stepp-Wams der Schmiede",
    description: "Tiefrot abgestepptes Unterwams als Polster unter schwerer Schmieder\xFCstung.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat", "engineering"],
    kindKey: "clothing",
    type: "clothing",
    load: 1,
    cost: 1,
    equipSlots: ["torsoInner"],
    wearableSlot: "torsoInner",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#6E2B24", zones: ["primary", "secondary"] },
    assetKey: "wearable:brenna-doublet",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.brenna-cuirass",
    name: "Runen-Brustplatte",
    description: "Geschmiedete Brustplatte mit feinen Runengravuren und solider Schutzwirkung.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat"],
    capabilities: ["defend"],
    kindKey: "armor",
    equivalenceGroupId: "armor_gear",
    wearableSlot: "torsoOuter",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#4E555E", zones: ["secondary", "metal"] },
    assetKey: "wearable:brenna-chestplate",
    iconKey: "builtin-fantasy-plate-armor",
    basedOnDefinitionId: "core.armor.medium"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.brenna-trousers",
    name: "Zwergen-Arbeitshose",
    description: "Strapazierf\xE4hige Hose aus dickem Tuch und Leder f\xFCr Werkstatt und Reise.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["engineering", "travel"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["legs"],
    wearableSlot: "legs",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#493A30", zones: ["primary"] },
    assetKey: "wearable:brenna-trousers",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.brenna-boots",
    name: "Schmiede-Eisenstiefel",
    description: "Schwere Arbeitsstiefel mit eisenbeschlagenen Kappen f\xFCr sicheren Stand.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat", "engineering"],
    kindKey: "clothing",
    wearableSlot: "feet",
    interactionKind: "wear_passive",
    assetKey: "wearable:brenna-boots",
    iconKey: "builtin-fantasy-plate-armor",
    basedOnDefinitionId: "core.misc.footwear"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.brenna-warhammer",
    name: "Runen-Kriegshammer",
    description: "Einhand-Kriegshammer mit graviertem Eisenkopf und balanciertem Stiel.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat"],
    capabilities: ["attack"],
    kindKey: "weapon",
    equivalenceGroupId: "melee_weapons",
    wearableSlot: "mainHand",
    interactionKind: "grip_1h",
    assetKey: "item:brenna-runehammer",
    iconKey: "builtin-fantasy-warhammer",
    basedOnDefinitionId: "core.weapon.standard-melee"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.brenna-lightning-bracer",
    name: "Blitz-Runenarmschiene",
    description: "Feinmechanische Runenarmschiene mit eingelassenen Funkenleitern f\xFCr Spezialman\xF6ver.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["combat", "engineering"],
    capabilities: ["attack", "illuminate"],
    kindKey: "device",
    wearableSlot: "special",
    interactionKind: "use_handheld",
    assetKey: "item:brenna-runegauntlet",
    iconKey: "builtin-fantasy-craftsman-tools",
    basedOnDefinitionId: "core.misc.special-device"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-coat",
    name: "Zollgesandten-Mantel",
    description: "Tiefblauer Gesandtenmantel mit sauberem Schnitt, Messingkn\xF6pfen und hohem Kragen.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social", "urban"],
    kindKey: "clothing",
    type: "clothing",
    load: 1,
    cost: 2,
    equipSlots: ["torsoOuter"],
    wearableSlot: "torsoOuter",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#233A4D", zones: ["primary", "secondary", "metal"] },
    assetKey: "wearable:selino-coat",
    iconKey: "builtin-fantasy-leather-armor"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-tunic",
    name: "Leinen-Tunika",
    description: "Cremefarbene gewebte Langarmtunika mit V-Ausschnitt und seitlichen Saumschlitzen.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social", "travel"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["torsoInner"],
    wearableSlot: "torsoInner",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#E8E2D5", zones: ["primary"] },
    assetKey: "wearable:selino-tunic",
    iconKey: "builtin-fantasy-blanket"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-sash",
    name: "Gr\xFCne Gesandten-Sch\xE4rpe",
    description: "Oliv-moosgr\xFCne Stoffsch\xE4rpe in geschichteten Falten als Zeichen diplomatischer W\xFCrde.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["belt"],
    wearableSlot: "belt",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#5A6444", zones: ["primary"] },
    assetKey: "wearable:selino-sash",
    iconKey: "builtin-fantasy-belt-pouch"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-trousers",
    name: "Tuchhose des Gesandten",
    description: "Fein gewebte dunkle Tuchhose f\xFCr Verhandlungen, Reisen und lange Ritte.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social", "travel"],
    kindKey: "clothing",
    type: "clothing",
    load: 0,
    cost: 1,
    equipSlots: ["legs"],
    wearableSlot: "legs",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#2D343E", zones: ["primary"] },
    assetKey: "wearable:selino-trousers",
    iconKey: "builtin-fantasy-blanket"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-boots",
    name: "Gesandten-Reitstiefel",
    description: "Hohe, gepflegte Reitstiefel mit schmalem Absatz f\xFCr Sattel und Empfangshalle.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social", "travel"],
    kindKey: "clothing",
    wearableSlot: "feet",
    interactionKind: "wear_passive",
    assetKey: "wearable:selino-boots",
    iconKey: "builtin-fantasy-leather-armor",
    basedOnDefinitionId: "core.misc.footwear"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-amulet",
    name: "Siegel-Amulett von Glastard",
    description: "Pers\xF6nliches Amtsamulett mit gepr\xE4gtem Siegel von Glastard an feiner Kette.",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social", "urban"],
    roles: ["valuable", "personal"],
    kindKey: "misc",
    type: "misc",
    load: 0,
    cost: 2,
    equipSlots: ["accessory1", "accessory2"],
    wearableSlot: "accessory1",
    interactionKind: "wear_passive",
    assetKey: "item:selino-amulet",
    iconKey: "builtin-fantasy-gemstone"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.selino-satchel",
    name: "Zoll-Umh\xE4ngetasche",
    description: "Feste Leder-Umh\xE4ngetasche f\xFCr Siegelbriefe, Zollregister und Reiseutensilien (+8 Pl\xE4tze).",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["social", "travel"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    type: "container",
    load: 1,
    cost: 2,
    stackLimit: 1,
    containerCapacity: 8,
    equipSlots: ["back"],
    wearableSlot: "back",
    interactionKind: "wear_passive",
    assetKey: "item:selino-satchel",
    iconKey: "builtin-fantasy-belt-pouch"
  }),
  buildStandardItem({
    id: "builtin.terra-cona.traveler-backpack",
    name: "Leder-Reiserucksack",
    description: "Reiserucksack aus dunkelbraunem Leder und oliv-taupe Canvas mit Schlafmatte (+12 Pl\xE4tze).",
    settingTags: SETTING4,
    techLevel: TECH4,
    contexts: ["travel", "survival"],
    capabilities: ["carry"],
    kindKey: "container",
    equivalenceGroupId: "carry_bag",
    type: "container",
    load: 1,
    cost: 2,
    stackLimit: 1,
    containerCapacity: 12,
    equipSlots: ["back"],
    wearableSlot: "back",
    interactionKind: "wear_passive",
    dyeProfile: { dyeable: true, defaultHex: "#4B3629", zones: ["primary", "secondary", "metal"] },
    assetKey: "item:traveler-backpack",
    iconKey: "builtin-fantasy-backpack"
  })
]);
var TERRA_CONA_STARTER_PACK = Object.freeze({
  id: TERRA_CONA_STARTER_PACK_ID,
  version: 1,
  name: "Terra Cona \xB7 Helden-Starterpack",
  description: "26 modulare Ausr\xFCstungs- und Charakter-Gegenst\xE4nde der vier Terra-Cona-Helden (Mira, Oren, Brenna, Selino) samt Reiserucksack.",
  settingTags: SETTING4,
  definitionIds: Object.freeze(TERRA_CONA_STARTER_DEFINITIONS.map((definition) => definition.id))
});

// src/domains/items/packs/index.ts
var FANTASY_BASIC_PACK_ID = "builtin:fantasy-basic";
var SCIFI_BASIC_PACK_ID = "builtin:scifi-basic";
var CONTEMPORARY_BASIC_PACK_ID = "builtin:contemporary-basic";
var BASE_PACKS = Object.freeze([
  FANTASY_BASIC_PACK,
  SCIFI_BASIC_PACK,
  CONTEMPORARY_BASIC_PACK
]);
var ALL_ITEM_PACKS = Object.freeze([
  ...BASE_PACKS,
  TERRA_CONA_STARTER_PACK,
  ...CONTEXT_PACKS
]);
var BUILTIN_STANDARD_DEFINITIONS = Object.freeze([
  ...FANTASY_BASIC_DEFINITIONS,
  ...SCIFI_BASIC_DEFINITIONS,
  ...CONTEMPORARY_BASIC_DEFINITIONS,
  ...TERRA_CONA_STARTER_DEFINITIONS
]);
var DEFINITION_BY_ID = new Map(
  BUILTIN_STANDARD_DEFINITIONS.map((definition) => [definition.id, definition])
);
var PACK_BY_ID = new Map(
  ALL_ITEM_PACKS.map((pack2) => [pack2.id, pack2])
);
var STRESS_TEST_PACK_COMBINATIONS = Object.freeze([
  {
    id: "fantasy-adventure",
    label: "Fantasy-Abenteuer",
    packIds: Object.freeze([
      FANTASY_BASIC_PACK_ID,
      "builtin:context-adventure",
      "builtin:context-survival"
    ])
  },
  {
    id: "space-scifi",
    label: "Space-Sci-Fi",
    packIds: Object.freeze([
      SCIFI_BASIC_PACK_ID,
      "builtin:context-space",
      "builtin:context-science",
      "builtin:context-engineering",
      "builtin:context-medical"
    ])
  },
  {
    id: "contemporary-office",
    label: "Contemporary Office",
    packIds: Object.freeze([
      CONTEMPORARY_BASIC_PACK_ID,
      "builtin:context-office",
      "builtin:context-social"
    ])
  },
  {
    id: "contemporary-social-domestic",
    label: "Contemporary Social/Domestic",
    packIds: Object.freeze([
      CONTEMPORARY_BASIC_PACK_ID,
      "builtin:context-social",
      "builtin:context-domestic"
    ])
  },
  {
    id: "contemporary-sports",
    label: "Contemporary Sports",
    packIds: Object.freeze([
      CONTEMPORARY_BASIC_PACK_ID,
      "builtin:context-sports",
      "builtin:context-office",
      "builtin:context-medical"
    ])
  },
  {
    id: "contemporary-urban-survival",
    label: "Contemporary Urban/Survival",
    packIds: Object.freeze([
      CONTEMPORARY_BASIC_PACK_ID,
      "builtin:context-urban",
      "builtin:context-survival"
    ])
  }
]);

// src/domains/items/library-query.ts
var EMPTY_ITEM_LIBRARY_FILTERS = Object.freeze({
  kinds: Object.freeze([]),
  wearableSlots: Object.freeze([]),
  settings: Object.freeze([]),
  contexts: Object.freeze([]),
  sources: Object.freeze([]),
  packIds: Object.freeze([]),
  interactions: Object.freeze([]),
  includeRuleTemplates: false
});

// src/domains/items/assets.ts
var ITEM_THUMBNAIL_MAX_BYTES = 10 * 1024 * 1024;

// src/domains/character/inventory-v2/core-catalog.ts
var CORE_SHARED_ICON_KEYS = Object.freeze({
  "core.weapon.light-melee": "builtin-fantasy-dagger",
  "core.weapon.standard-melee": "builtin-fantasy-longsword",
  "core.weapon.heavy-melee": "builtin-fantasy-warhammer",
  "core.weapon.reach-melee": "builtin-fantasy-spear",
  "core.weapon.light-ranged": "builtin-fantasy-shortbow",
  "core.weapon.standard-ranged": "builtin-fantasy-longbow",
  "core.weapon.heavy-ranged": "builtin-fantasy-crossbow",
  "core.weapon.armor-piercing": "builtin-fantasy-battle-axe",
  "core.armor.light": "builtin-fantasy-leather-armor",
  "core.armor.medium": "builtin-fantasy-chainmail",
  "core.armor.heavy": "builtin-fantasy-plate-armor",
  "core.shield.standard": "builtin-fantasy-light-shield",
  "core.tool.medical": "builtin-fantasy-healer-kit",
  "core.tool.repair": "builtin-contemporary-toolbox",
  "core.tool.precision": "builtin-fantasy-lockpicks",
  "core.tool.survival": "builtin-fantasy-tinderbox",
  "core.tool.climbing": "builtin-fantasy-grappling-hook",
  "core.tool.navigation": "builtin-fantasy-compass",
  "core.tool.research": "builtin-scifi-research-kit",
  "core.tool.craft": "builtin-fantasy-craftsman-tools",
  "core.consumable.medical": "builtin-fantasy-healing-potion",
  "core.consumable.repair": "builtin-scifi-repair-material",
  "core.consumable.ration": "builtin-fantasy-travel-rations",
  "core.consumable.energy": "builtin-scifi-energy-cell",
  "core.consumable.general": "builtin-fantasy-arrows",
  "core.container.pouch": "builtin-fantasy-belt-pouch",
  "core.container.bag": "builtin-contemporary-shopping-bag",
  "core.container.backpack": "builtin-fantasy-backpack",
  "core.container.transport": "builtin-contemporary-sports-bag",
  "core.misc.light-source": "builtin-fantasy-torch",
  "core.misc.rope": "builtin-fantasy-rope",
  "core.misc.documentation": "builtin-fantasy-book",
  "core.misc.communicator": "builtin-contemporary-smartphone",
  "core.misc.headgear": "builtin-contemporary-bike-helmet",
  "core.misc.special-device": "builtin-contemporary-laptop",
  "core.misc.footwear": "core-misc-footwear"
});
function deepFreeze(value) {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}
var CORE_DEFINITIONS_RAW = [
  // --- Weapons (8) ---
  {
    id: "core.weapon.light-melee",
    scope: "core",
    name: "Leichte Nahkampfwaffe",
    description: "Leichte Einhandwaffe f\xFCr enge R\xE4ume und schnelle St\xF6\xDFe. Die konkrete Form \u2014 Messer, Kurzschwert, Schlagstock \u2014 legt das Weltprofil fest.",
    type: "weapon",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d6+1",
    damageType: "Kinetisch",
    traits: ["Finesse"]
  },
  {
    id: "core.weapon.standard-melee",
    scope: "core",
    name: "Standard-Nahkampfwaffe",
    description: "Ausgewogene Einhandwaffe f\xFCr den regul\xE4ren Nahkampf. Form und Material bestimmt das Weltprofil.",
    type: "weapon",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d8+2",
    damageType: "Kinetisch"
  },
  {
    id: "core.weapon.heavy-melee",
    scope: "core",
    name: "Schwere Nahkampfwaffe",
    description: "Zweih\xE4ndige Nahkampfwaffe mit hoher Wucht. Ben\xF6tigt beide H\xE4nde und liefert sp\xFCrbar mehr Schaden.",
    type: "weapon",
    load: 2,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d10+3",
    damageType: "Kinetisch"
  },
  {
    id: "core.weapon.reach-melee",
    scope: "core",
    name: "Reichweiten-Nahkampfwaffe",
    description: "Zweih\xE4ndige Nahkampfwaffe mit verl\xE4ngerter Reichweite. Ideal, wenn Abstand im Nahkampf z\xE4hlt.",
    type: "weapon",
    load: 2,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d8+2",
    damageType: "Kinetisch",
    traits: ["Reichweite"]
  },
  {
    id: "core.weapon.light-ranged",
    scope: "core",
    name: "Leichte Fernkampfwaffe",
    description: "Kompakte Fernkampfwaffe f\xFCr kurze bis mittlere Distanz. Die konkrete Ausf\xFChrung legt das Weltprofil fest.",
    type: "weapon",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d6+1",
    damageType: "Kinetisch"
  },
  {
    id: "core.weapon.standard-ranged",
    scope: "core",
    name: "Standard-Fernkampfwaffe",
    description: "Regul\xE4re Fernkampfwaffe f\xFCr den typischen Schusswechsel. Form und Munition bestimmt das Weltprofil.",
    type: "weapon",
    load: 1,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    damage: "d8+2",
    damageType: "Kinetisch"
  },
  {
    id: "core.weapon.heavy-ranged",
    scope: "core",
    name: "Schwere Fernkampfwaffe",
    description: "Zweih\xE4ndige Fernkampfwaffe mit hoher Durchschlagskraft. Ben\xF6tigt beide H\xE4nde.",
    type: "weapon",
    load: 2,
    cost: 4,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d10+3",
    damageType: "Kinetisch"
  },
  {
    id: "core.weapon.armor-piercing",
    scope: "core",
    name: "Durchdringungswaffe",
    description: "Zweih\xE4ndige Waffe, die einen Punkt Schutz ignoriert. Geeignet gegen gepanzerte Ziele.",
    type: "weapon",
    load: 2,
    cost: 4,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    twoHanded: true,
    damage: "d8+2",
    damageType: "Kinetisch",
    traits: ["Durchdringung 1"]
  },
  // --- Armor & shield (4) ---
  {
    id: "core.armor.light",
    scope: "core",
    name: "Leichte R\xFCstung",
    description: "Leichter K\xF6rperschutz ohne starke Bewegungseinschr\xE4nkung. Form und Material bestimmt das Weltprofil.",
    type: "armor",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["torsoOuter"],
    protection: 1,
    requirements: { minimumStrength: 1 }
  },
  {
    id: "core.armor.medium",
    scope: "core",
    name: "Mittlere R\xFCstung",
    description: "Ausgewogener K\xF6rperschutz f\xFCr Abenteurer, die Standfestigkeit brauchen. Erfordert etwas Kraft.",
    type: "armor",
    load: 2,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["torsoOuter"],
    protection: 2,
    requirements: { minimumStrength: 2 }
  },
  {
    id: "core.armor.heavy",
    scope: "core",
    name: "Schwere R\xFCstung",
    description: "Schwerer K\xF6rperschutz mit maximalem Kern-Schutz. Nur mit ausreichender St\xE4rke tragbar.",
    type: "armor",
    load: 3,
    cost: 4,
    stackLimit: 1,
    equipSlots: ["torsoOuter"],
    protection: 3,
    requirements: { minimumStrength: 4 }
  },
  {
    id: "core.shield.standard",
    scope: "core",
    name: "Schild",
    description: "Tragbarer Schild f\xFCr eine Hand. Gew\xE4hrt +1 Verteidigung; die konkrete Bauweise legt das Weltprofil fest.",
    type: "shield",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["mainHand", "offHand"],
    traits: ["+1 Verteidigung", "1 Hand"]
  },
  // --- Tools (8) ---
  {
    id: "core.tool.medical",
    scope: "core",
    name: "Medizinisches Set",
    description: "Werkzeuge und Verb\xE4nde f\xFCr medizinische Versorgung. Verleiht keinen Zahlenbonus \u2014 die Wirkung kommt aus Fertigkeit und Szene.",
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.repair",
    scope: "core",
    name: "Reparaturset",
    description: "Werkzeuge zum Flicken von Ger\xE4ten, Fahrzeugen oder Ausr\xFCstung. Ohne impliziten Zahlenbonus.",
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.precision",
    scope: "core",
    name: "Pr\xE4zisionswerkzeug",
    description: "Feine Werkzeuge f\xFCr Schlosserei, Elektronik oder filigrane Arbeit. Wirkung \xFCber Fertigkeit, nicht \xFCber versteckte Boni.",
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.survival",
    scope: "core",
    name: "\xDCberlebensset",
    description: "Grundausstattung f\xFCr Lager, Wetter und Wildnis. Kein stillschweigender Zahlenbonus.",
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.climbing",
    scope: "core",
    name: "Kletterset",
    description: "Seile, Karabiner und Hilfsmittel zum Klettern. Die Probe bleibt Athletik/Akrobatik.",
    type: "tool",
    load: 2,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.navigation",
    scope: "core",
    name: "Navigationsset",
    description: "Hilfsmittel zur Orientierung und Routenfindung. Kein automatischer Erfolg auf Navigation.",
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.research",
    scope: "core",
    name: "Analyse- & Forschungsset",
    description: "Instrumente und Notizhilfen f\xFCr Untersuchung und Analyse. Wirkung \xFCber Ermitteln/Wissen, nicht \xFCber versteckte Boni.",
    type: "tool",
    load: 1,
    cost: 2,
    stackLimit: 1
  },
  {
    id: "core.tool.craft",
    scope: "core",
    name: "Handwerksset",
    description: "Werkzeuge f\xFCr Fertigung und Umbau. Erfindet kein Crafting-Subsystem und keinen Zahlenbonus.",
    type: "tool",
    load: 2,
    cost: 2,
    stackLimit: 1
  },
  // --- Consumables (5) ---
  {
    id: "core.consumable.medical",
    scope: "core",
    name: "Medizinischer Verbrauch",
    description: "Verbrauchsmaterial f\xFCr medizinische Szenen. Verbrauchen reduziert die Menge um 1; konkrete Heilwirkung legt Weltprofil oder F\xE4higkeit fest.",
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  },
  {
    id: "core.consumable.repair",
    scope: "core",
    name: "Reparaturmaterial",
    description: "Verbrauchsmaterial f\xFCr Reparaturen. Verbrauchen reduziert die Menge um 1; kein automatischer Reparaturerfolg.",
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  },
  {
    id: "core.consumable.ration",
    scope: "core",
    name: "Nahrung & Wasser",
    description: "Tagesverpflegung und Trinkwasser. Verbrauchen reduziert die Menge um 1; kein Stillen von anderen Mechaniken.",
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  },
  {
    id: "core.consumable.energy",
    scope: "core",
    name: "Energie- / Betriebsmittel",
    description: "Betriebsmittel f\xFCr Ger\xE4te und Fahrzeuge. Verbrauchen reduziert die Menge um 1; Wirkung ist weltprofilabh\xE4ngig.",
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  },
  {
    id: "core.consumable.general",
    scope: "core",
    name: "Allgemeiner Verbrauch",
    description: "Generisches Verbrauchsmaterial f\xFCr Szenenbedarf. Verbrauchen reduziert die Menge um 1 ohne fest verdrahteten Effekt.",
    type: "consumable",
    load: 0,
    cost: 1,
    stackLimit: 5
  },
  // --- Containers (4) ---
  {
    id: "core.container.pouch",
    scope: "core",
    name: "G\xFCrteltasche",
    description: "Kleine Tasche mit zwei Pl\xE4tzen. Belegt selbst einen Basisslot; Inhalt z\xE4hlt weiterhin zur Last.",
    type: "container",
    load: 0,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["belt"],
    containerCapacity: 2
  },
  {
    id: "core.container.bag",
    scope: "core",
    name: "Tasche",
    description: "Tragbare Tasche mit vier Pl\xE4tzen. Kein Nesting \u2014 Container d\xFCrfen keine Container enthalten.",
    type: "container",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["back"],
    containerCapacity: 4
  },
  {
    id: "core.container.backpack",
    scope: "core",
    name: "Rucksack",
    description: "Rucksack mit sechs Pl\xE4tzen. Belegt einen Basisslot; Last des Inhalts z\xE4hlt vollst\xE4ndig weiter.",
    type: "container",
    load: 1,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["back"],
    containerCapacity: 6
  },
  {
    id: "core.container.transport",
    scope: "core",
    name: "Transportbeh\xE4lter",
    description: "Gro\xDFer Beh\xE4lter mit zehn Pl\xE4tzen f\xFCr sperrige Transporte. Kein Nesting in V1.",
    type: "container",
    load: 2,
    cost: 2,
    stackLimit: 1,
    containerCapacity: 10
  },
  // --- Misc / wearable utility (6) ---
  {
    id: "core.misc.light-source",
    scope: "core",
    name: "Lichtquelle",
    description: "Tragbare Lichtquelle f\xFCr dunkle Orte. Form \u2014 Fackel, Lampe, Glowstick \u2014 legt das Weltprofil fest.",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 3
  },
  {
    id: "core.misc.rope",
    scope: "core",
    name: "Seil / Leine",
    description: "Seil oder Leine f\xFCr Klettern, Sichern und Ziehen. Kein stillschweigender Zahlenbonus.",
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 2
  },
  {
    id: "core.misc.documentation",
    scope: "core",
    name: "Dokumentationsmaterial",
    description: "Notizb\xFCcher, Datentr\xE4ger oder vergleichbares Material zum Festhalten von Informationen.",
    type: "misc",
    load: 0,
    cost: 1,
    stackLimit: 3
  },
  {
    id: "core.misc.communicator",
    scope: "core",
    name: "Kommunikationsmittel",
    description: "Ger\xE4t oder Artefakt zur Kommunikation \xFCber Distanz. Die konkrete Realisierung \u2014 mundan, magisch oder technisch \u2014 geh\xF6rt zum Weltprofil.",
    type: "misc",
    load: 0,
    cost: 2,
    stackLimit: 1,
    equipSlots: ["accessory1", "accessory2"]
  },
  {
    id: "core.misc.headgear",
    scope: "core",
    name: "Kopfbedeckung / Schutzhelm",
    description: "Kopfbedeckung oder Helm ohne eigenen Schutzwert. Schutz kommt nur, wenn eine Regel oder F\xE4higkeit ihn ausdr\xFCcklich vergibt.",
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["head"]
  },
  {
    id: "core.misc.special-device",
    scope: "core",
    name: "Spezialger\xE4t",
    description: "Universelles Spezialger\xE4t f\xFCr au\xDFergew\xF6hnliche Aufgaben. Mundane, magische oder technische Auspr\xE4gung bestimmt das Weltprofil; kein versteckter Zahlenbonus.",
    type: "misc",
    load: 1,
    cost: 3,
    stackLimit: 1,
    equipSlots: ["special"]
  },
  {
    id: "core.misc.footwear",
    scope: "core",
    name: "Schuhe / Fu\xDFschutz",
    description: "Schuhe, Stiefel oder Fu\xDFschutz ohne eigenen Schutzwert. Schutz kommt nur, wenn eine Regel oder F\xE4higkeit ihn ausdr\xFCcklich vergibt. Nur im F\xFC\xDFe-Slot ausr\xFCstbar.",
    type: "misc",
    load: 1,
    cost: 1,
    stackLimit: 1,
    equipSlots: ["feet"]
  }
];
var CORE_DEFINITIONS = deepFreeze(
  CORE_DEFINITIONS_RAW.map((definition) => {
    const iconKey = CORE_SHARED_ICON_KEYS[definition.id];
    if (!iconKey) {
      throw new Error(`core-catalog: missing shared iconKey for ${definition.id}`);
    }
    return normalizeItemDefinition({ ...definition, iconKey });
  })
);

// src/domains/character/avatar/morph-sculptor-catalog.ts
var AVATAR_MORPH_BODY_KEYS = [
  "height",
  "headSize",
  "shoulderWidth",
  "chest",
  "waist",
  "hips",
  "armLength",
  "legLength",
  "build",
  "muscularity",
  "neckWidth",
  "neckLength",
  "shoulderSlope",
  "bustSize",
  "bustHeight",
  "backWidth",
  "torsoDepth",
  "stomach",
  "buttocks",
  "pelvisWidth",
  "upperArmSize",
  "forearmSize",
  "handSize",
  "fingerLength",
  "thighSize",
  "calfSize",
  "footSize",
  "muscleDefinition",
  "chestMuscle",
  "absDefinition",
  "shoulderMuscle",
  "backMuscle",
  "upperArmMuscle",
  "forearmMuscle",
  "thighMuscle",
  "calfMuscle"
];
var AVATAR_MORPH_FACE_KEYS = [
  "faceWidth",
  "faceLength",
  "jawWidth",
  "chin",
  "cheekbones",
  "noseWidth",
  "noseLength",
  "eyeSize",
  "eyeSpacing",
  "eyeAngle",
  "mouthWidth",
  "lipFullness",
  "earSize",
  "headDepth",
  "foreheadHeight",
  "foreheadSlope",
  "browHeight",
  "browAngle",
  "eyeDepth",
  "eyeHeight",
  "upperEyelid",
  "eyeShape",
  "noseBridge",
  "noseHump",
  "noseTipAngle",
  "noseTipDepth",
  "nostrilWidth",
  "upperLipSize",
  "lowerLipSize",
  "mouthHeight",
  "mouthCorners",
  "mouthDepth",
  "cheekFullness",
  "jawHeight",
  "chinPrognathism",
  "earPoint",
  "earFlare",
  "earHeight",
  "earLobe"
];
var AVATAR_MORPH_MEASUREMENT_SPECS = {
  // Body — overall
  height: { region: "overall", iconKey: "height", baseCm: 175, deltaCm: 30, labelDe: "K\xF6rpergr\xF6\xDFe" },
  build: { region: "overall", iconKey: "build", baseCm: 76, deltaCm: 22, labelDe: "Statur / K\xF6rperbau" },
  muscularity: { region: "overall", iconKey: "muscularity", baseCm: 34, deltaCm: 12, labelDe: "Muskulatur" },
  headSize: { region: "overall", iconKey: "headSize", baseCm: 56, deltaCm: 8, labelDe: "Kopfgr\xF6\xDFe" },
  // Body — neck & shoulders
  neckWidth: { region: "neck_shoulders", iconKey: "neckWidth", baseCm: 38, deltaCm: 8, labelDe: "Halsbreite" },
  neckLength: { region: "neck_shoulders", iconKey: "neckLength", baseCm: 11, deltaCm: 3.5, labelDe: "Halsl\xE4nge" },
  shoulderWidth: { region: "neck_shoulders", iconKey: "shoulderWidth", baseCm: 44, deltaCm: 9, labelDe: "Schulterbreite" },
  shoulderSlope: { region: "neck_shoulders", iconKey: "shoulderSlope", baseCm: 18, deltaCm: 6, labelDe: "Schultergef\xE4lle" },
  // Body — chest, back & stomach
  chest: { region: "chest_back_stomach", iconKey: "chest", baseCm: 96, deltaCm: 18, labelDe: "Brustumfang" },
  bustSize: { region: "chest_back_stomach", iconKey: "bustSize", baseCm: 92, deltaCm: 18, labelDe: "Oberweite" },
  bustHeight: { region: "chest_back_stomach", iconKey: "bustHeight", baseCm: 24, deltaCm: 5, labelDe: "Brusth\xF6he" },
  backWidth: { region: "chest_back_stomach", iconKey: "backWidth", baseCm: 40, deltaCm: 10, labelDe: "R\xFCckenbreite" },
  torsoDepth: { region: "chest_back_stomach", iconKey: "torsoDepth", baseCm: 24, deltaCm: 6, labelDe: "Rumpftiefe" },
  stomach: { region: "chest_back_stomach", iconKey: "stomach", baseCm: 84, deltaCm: 22, labelDe: "Bauch" },
  waist: { region: "chest_back_stomach", iconKey: "waist", baseCm: 78, deltaCm: 18, labelDe: "Taille" },
  // Body — hips & glutes
  hips: { region: "hips_glutes", iconKey: "hips", baseCm: 96, deltaCm: 18, labelDe: "H\xFCftumfang" },
  buttocks: { region: "hips_glutes", iconKey: "buttocks", baseCm: 98, deltaCm: 16, labelDe: "Po / Ges\xE4\xDF" },
  pelvisWidth: { region: "hips_glutes", iconKey: "pelvisWidth", baseCm: 34, deltaCm: 7, labelDe: "Beckenbreite" },
  // Body — arms & hands
  armLength: { region: "arms_hands", iconKey: "armLength", baseCm: 60, deltaCm: 10, labelDe: "Arml\xE4nge" },
  upperArmSize: { region: "arms_hands", iconKey: "upperArmSize", baseCm: 31, deltaCm: 9, labelDe: "Oberarm" },
  forearmSize: { region: "arms_hands", iconKey: "forearmSize", baseCm: 26, deltaCm: 6, labelDe: "Unterarm" },
  handSize: { region: "arms_hands", iconKey: "handSize", baseCm: 19, deltaCm: 4, labelDe: "Handgr\xF6\xDFe" },
  fingerLength: { region: "arms_hands", iconKey: "fingerLength", baseCm: 8.5, deltaCm: 2.2, labelDe: "Fingerl\xE4nge" },
  // Body — legs & feet
  legLength: { region: "legs_feet", iconKey: "legLength", baseCm: 86, deltaCm: 14, labelDe: "Beinl\xE4nge" },
  thighSize: { region: "legs_feet", iconKey: "thighSize", baseCm: 56, deltaCm: 12, labelDe: "Oberschenkel" },
  calfSize: { region: "legs_feet", iconKey: "calfSize", baseCm: 37, deltaCm: 8, labelDe: "Wade" },
  footSize: { region: "legs_feet", iconKey: "footSize", baseCm: 26, deltaCm: 5, labelDe: "Fu\xDFgr\xF6\xDFe" },
  // Body — per-part muscles & definition (CC-07B)
  muscleDefinition: { region: "muscles", iconKey: "muscleDefinition", baseCm: 50, deltaCm: 50, labelDe: "Gesamt-Muskeldefinition", unitlessPercent: true },
  chestMuscle: { region: "muscles", iconKey: "chestMuscle", baseCm: 98, deltaCm: 14, labelDe: "Brustmuskulatur (Pectoralis)" },
  absDefinition: { region: "muscles", iconKey: "absDefinition", baseCm: 50, deltaCm: 50, labelDe: "Bauch & Sixpack", unitlessPercent: true },
  shoulderMuscle: { region: "muscles", iconKey: "shoulderMuscle", baseCm: 45, deltaCm: 8, labelDe: "Schultern & Nacken" },
  backMuscle: { region: "muscles", iconKey: "backMuscle", baseCm: 42, deltaCm: 9, labelDe: "R\xFCcken & V-Form" },
  upperArmMuscle: { region: "muscles", iconKey: "upperArmMuscle", baseCm: 33, deltaCm: 8, labelDe: "Oberarme (Bizeps & Trizeps)" },
  forearmMuscle: { region: "muscles", iconKey: "forearmMuscle", baseCm: 27, deltaCm: 5, labelDe: "Unterarme & H\xE4nde" },
  thighMuscle: { region: "muscles", iconKey: "thighMuscle", baseCm: 57, deltaCm: 10, labelDe: "Oberschenkel (Quadriceps)" },
  calfMuscle: { region: "muscles", iconKey: "calfMuscle", baseCm: 38, deltaCm: 6, labelDe: "Waden" },
  // Face — head & brow
  faceWidth: { region: "head_brow", iconKey: "faceWidth", baseCm: 14.5, deltaCm: 2.5, labelDe: "Gesichtsbreite" },
  faceLength: { region: "head_brow", iconKey: "faceLength", baseCm: 19.5, deltaCm: 3, labelDe: "Gesichtsl\xE4nge" },
  headDepth: { region: "head_brow", iconKey: "headDepth", baseCm: 19, deltaCm: 3.2, labelDe: "Kopftiefe" },
  foreheadHeight: { region: "head_brow", iconKey: "foreheadHeight", baseCm: 6.5, deltaCm: 1.8, labelDe: "Stirnh\xF6he" },
  foreheadSlope: { region: "head_brow", iconKey: "foreheadSlope", baseCm: 10, deltaCm: 4, labelDe: "Stirnneigung" },
  browHeight: { region: "head_brow", iconKey: "browHeight", baseCm: 2.4, deltaCm: 1, labelDe: "Brauenh\xF6he" },
  browAngle: { region: "head_brow", iconKey: "browAngle", baseCm: 12, deltaCm: 6, labelDe: "Brauenwinkel" },
  // Face — eyes
  eyeSize: { region: "eyes", iconKey: "eyeSize", baseCm: 3.1, deltaCm: 0.9, labelDe: "Augengr\xF6\xDFe" },
  eyeSpacing: { region: "eyes", iconKey: "eyeSpacing", baseCm: 3.2, deltaCm: 1, labelDe: "Augenabstand" },
  eyeAngle: { region: "eyes", iconKey: "eyeAngle", baseCm: 6, deltaCm: 6, labelDe: "Augenwinkel" },
  eyeDepth: { region: "eyes", iconKey: "eyeDepth", baseCm: 2.2, deltaCm: 0.9, labelDe: "Augentiefe" },
  eyeHeight: { region: "eyes", iconKey: "eyeHeight", baseCm: 11.5, deltaCm: 1.2, labelDe: "Augenh\xF6he" },
  upperEyelid: { region: "eyes", iconKey: "upperEyelid", baseCm: 1, deltaCm: 0.5, labelDe: "Oberlid" },
  eyeShape: { region: "eyes", iconKey: "eyeShape", baseCm: 1.2, deltaCm: 0.5, labelDe: "Augenform / Mandel" },
  // Face — nose
  noseWidth: { region: "nose", iconKey: "noseWidth", baseCm: 3.5, deltaCm: 1.2, labelDe: "Nasenbreite" },
  noseLength: { region: "nose", iconKey: "noseLength", baseCm: 5.4, deltaCm: 1.4, labelDe: "Nasenl\xE4nge" },
  noseBridge: { region: "nose", iconKey: "noseBridge", baseCm: 1.8, deltaCm: 0.8, labelDe: "Nasenr\xFCcken" },
  noseHump: { region: "nose", iconKey: "noseHump", baseCm: 0.4, deltaCm: 0.8, labelDe: "Nasenh\xF6cker" },
  noseTipAngle: { region: "nose", iconKey: "noseTipAngle", baseCm: 10, deltaCm: 6, labelDe: "Nasenspitze (Winkel)" },
  noseTipDepth: { region: "nose", iconKey: "noseTipDepth", baseCm: 2.6, deltaCm: 1, labelDe: "Nasenspitze (Tiefe)" },
  nostrilWidth: { region: "nose", iconKey: "nostrilWidth", baseCm: 3.3, deltaCm: 1, labelDe: "Nasenfl\xFCgel" },
  // Face — mouth & lips
  mouthWidth: { region: "mouth_lips", iconKey: "mouthWidth", baseCm: 5.1, deltaCm: 1.6, labelDe: "Mundbreite" },
  lipFullness: { region: "mouth_lips", iconKey: "lipFullness", baseCm: 1.8, deltaCm: 0.8, labelDe: "Lippenf\xFClle" },
  upperLipSize: { region: "mouth_lips", iconKey: "upperLipSize", baseCm: 0.8, deltaCm: 0.5, labelDe: "Oberlippe" },
  lowerLipSize: { region: "mouth_lips", iconKey: "lowerLipSize", baseCm: 1, deltaCm: 0.5, labelDe: "Unterlippe" },
  mouthHeight: { region: "mouth_lips", iconKey: "mouthHeight", baseCm: 4, deltaCm: 1, labelDe: "Mundh\xF6he" },
  mouthCorners: { region: "mouth_lips", iconKey: "mouthCorners", baseCm: 0, deltaCm: 1, labelDe: "Mundwinkel" },
  mouthDepth: { region: "mouth_lips", iconKey: "mouthDepth", baseCm: 1.6, deltaCm: 0.8, labelDe: "Mundtiefe" },
  // Face — cheeks, jaw & chin
  cheekbones: { region: "cheeks_jaw_chin", iconKey: "cheekbones", baseCm: 13.8, deltaCm: 2.2, labelDe: "Wangenknochen" },
  cheekFullness: { region: "cheeks_jaw_chin", iconKey: "cheekFullness", baseCm: 12.2, deltaCm: 2.4, labelDe: "Wangenf\xFClle" },
  jawWidth: { region: "cheeks_jaw_chin", iconKey: "jawWidth", baseCm: 11.2, deltaCm: 2.6, labelDe: "Kieferbreite" },
  jawHeight: { region: "cheeks_jaw_chin", iconKey: "jawHeight", baseCm: 4.2, deltaCm: 1.4, labelDe: "Kieferh\xF6he" },
  chin: { region: "cheeks_jaw_chin", iconKey: "chin", baseCm: 3.4, deltaCm: 1.4, labelDe: "Kinn" },
  chinPrognathism: { region: "cheeks_jaw_chin", iconKey: "chinPrognathism", baseCm: 1.8, deltaCm: 1.4, labelDe: "Kinnvorsprung" },
  // Face — ears
  earSize: { region: "ears", iconKey: "earSize", baseCm: 6.2, deltaCm: 2.2, labelDe: "Ohrgr\xF6\xDFe" },
  earPoint: { region: "ears", iconKey: "earPoint", baseCm: 1, deltaCm: 3, labelDe: "Ohrspitze (Elf/Ork)" },
  earFlare: { region: "ears", iconKey: "earFlare", baseCm: 1.8, deltaCm: 1.6, labelDe: "Ohren abstehen" },
  earHeight: { region: "ears", iconKey: "earHeight", baseCm: 11, deltaCm: 1.8, labelDe: "Ohrh\xF6he" },
  earLobe: { region: "ears", iconKey: "earLobe", baseCm: 1.4, deltaCm: 0.8, labelDe: "Ohrl\xE4ppchen" }
};
var BODY_LABELS_DE = Object.fromEntries(
  AVATAR_MORPH_BODY_KEYS.map((k) => [k, AVATAR_MORPH_MEASUREMENT_SPECS[k].labelDe])
);
var FACE_LABELS_DE = Object.fromEntries(
  AVATAR_MORPH_FACE_KEYS.map((k) => [k, AVATAR_MORPH_MEASUREMENT_SPECS[k].labelDe])
);

// src/domains/character/avatar/morph-contract.ts
var MORPH_CONTRACT_VERSION = "SagaTreeAvatarMorphV1";
function buildParamMeta(keys, group, labels) {
  return keys.map((key) => ({
    key,
    group,
    labelDe: labels[key] ?? key,
    min: -1,
    max: 1,
    default: 0,
    step: 0.05
  }));
}
var AVATAR_MORPH_BODY_META = buildParamMeta(
  AVATAR_MORPH_BODY_KEYS,
  "body",
  BODY_LABELS_DE
);
var AVATAR_MORPH_FACE_META = buildParamMeta(
  AVATAR_MORPH_FACE_KEYS,
  "face",
  FACE_LABELS_DE
);
var AVATAR_MORPH_PARAM_META = [
  ...AVATAR_MORPH_BODY_META,
  ...AVATAR_MORPH_FACE_META
];

// src/domains/character/avatar/rig-contract.ts
var RIG_CONTRACT_VERSION = "SagaTreeHumanoidRigV1";

// src/domains/character/avatar/base-body-contract.ts
var BASE_BODY_ASSET_VERSION = "sagatree-base-humanoid-v1.0.0";

// src/domains/character/avatar/fit-range-contract.ts
var FIT_RANGE_CONTRACT_VERSION = "AvatarFitRangeV1";
var PRIMARY_FIT_KEYS = [
  "height",
  "shoulderWidth",
  "chest",
  "waist",
  "hips",
  "build"
];
function morphValue(morph, key) {
  if (Object.prototype.hasOwnProperty.call(morph.body, key)) {
    return morph.body[key];
  }
  return Object.prototype.hasOwnProperty.call(morph.face, key) ? morph.face[key] ?? 0 : 0;
}
function createDefaultTraitFitRange(input) {
  return {
    contractVersion: FIT_RANGE_CONTRACT_VERSION,
    assetId: input.assetId,
    socket: input.socket,
    assetVersion: BASE_BODY_ASSET_VERSION,
    rigVersion: RIG_CONTRACT_VERSION,
    morphContractVersion: MORPH_CONTRACT_VERSION,
    bounds: input.bounds ?? PRIMARY_FIT_KEYS.map((key) => ({ key, min: -1, max: 1 })),
    allowClamp: input.allowClamp === true
  };
}
function resolveAvatarFitCompatibility(input) {
  const expectedAsset = input.expectedAssetVersion ?? BASE_BODY_ASSET_VERSION;
  const expectedRig = input.expectedRigVersion ?? RIG_CONTRACT_VERSION;
  const expectedMorph = input.expectedMorphContractVersion ?? MORPH_CONTRACT_VERSION;
  const versionMismatch = input.fit.assetVersion !== expectedAsset || input.fit.rigVersion !== expectedRig || input.fit.morphContractVersion !== expectedMorph || input.fit.contractVersion !== FIT_RANGE_CONTRACT_VERSION;
  if (versionMismatch) {
    return {
      status: "incompatible",
      messageDe: "Fit-Range-Version passt nicht zum aktuellen Avatar-Vertrag \u2014 Asset deaktiviert.",
      violatedBounds: [],
      versionMismatch: true
    };
  }
  const violated = [];
  for (const bound of input.fit.bounds) {
    const value = morphValue(input.morph, bound.key);
    if (typeof value !== "number" || !Number.isFinite(value) || value < bound.min || value > bound.max) {
      violated.push(bound);
    }
  }
  if (violated.length === 0) {
    return {
      status: "ready",
      messageDe: null,
      violatedBounds: [],
      versionMismatch: false
    };
  }
  if (input.fit.allowClamp) {
    return {
      status: "needs-review",
      messageDe: "Morph liegt au\xDFerhalb der dokumentierten Fit-Range \u2014 Clamp nur nach expliziter Best\xE4tigung.",
      violatedBounds: violated,
      versionMismatch: false
    };
  }
  return {
    status: "incompatible",
    messageDe: "Morph liegt au\xDFerhalb der Fit-Range \u2014 Asset wird nicht still falsch gerendert.",
    violatedBounds: violated,
    versionMismatch: false
  };
}

// src/domains/character/avatar/equipment-visual-contract.ts
var EQUIPMENT_HIDE_REGIONS = [
  "none",
  "hair",
  "head",
  "torso",
  "arms",
  "legs",
  "hands",
  "feet"
];
var TRANSFORM_CLAMP = {
  position: 5,
  rotation: Math.PI * 2,
  scaleMin: 0.05,
  scaleMax: 5
};

// src/domains/character/avatar/modular-wardrobe-contract.ts
var MODULAR_WARDROBE_PIECES = [
  {
    id: "mira-corset-top",
    slot: "top",
    labelKey: "editors.character.avatar.modularWardrobe.piece.miraCorsetTop",
    heroOwner: "mira-kelisan"
  },
  {
    id: "mira-petrol-coat",
    slot: "outerwear",
    labelKey: "editors.character.avatar.modularWardrobe.piece.miraPetrolCoat",
    heroOwner: "mira-kelisan"
  },
  {
    id: "mira-trousers",
    slot: "bottom",
    labelKey: "editors.character.avatar.modularWardrobe.piece.miraTrousers",
    heroOwner: "mira-kelisan"
  },
  {
    id: "mira-boots",
    slot: "boots",
    labelKey: "editors.character.avatar.modularWardrobe.piece.miraBoots",
    heroOwner: "mira-kelisan"
  },
  {
    id: "oren-brigandine",
    slot: "outerwear",
    labelKey: "editors.character.avatar.modularWardrobe.piece.orenBrigandine",
    heroOwner: "oren-vandark"
  },
  {
    id: "oren-gloves",
    slot: "gloves",
    labelKey: "editors.character.avatar.modularWardrobe.piece.orenGloves",
    heroOwner: "oren-vandark"
  },
  {
    id: "oren-trousers",
    slot: "bottom",
    labelKey: "editors.character.avatar.modularWardrobe.piece.orenTrousers",
    heroOwner: "oren-vandark"
  },
  {
    id: "oren-boots",
    slot: "boots",
    labelKey: "editors.character.avatar.modularWardrobe.piece.orenBoots",
    heroOwner: "oren-vandark"
  },
  {
    id: "brenna-doublet",
    slot: "top",
    labelKey: "editors.character.avatar.modularWardrobe.piece.brennaDoublet",
    heroOwner: "brenna-steelsong"
  },
  {
    id: "brenna-chestplate",
    slot: "outerwear",
    labelKey: "editors.character.avatar.modularWardrobe.piece.brennaChestplate",
    heroOwner: "brenna-steelsong"
  },
  {
    id: "brenna-trousers",
    slot: "bottom",
    labelKey: "editors.character.avatar.modularWardrobe.piece.brennaTrousers",
    heroOwner: "brenna-steelsong"
  },
  {
    id: "brenna-boots",
    slot: "boots",
    labelKey: "editors.character.avatar.modularWardrobe.piece.brennaBoots",
    heroOwner: "brenna-steelsong"
  },
  {
    id: "selino-tunic",
    slot: "top",
    labelKey: "editors.character.avatar.modularWardrobe.piece.selinoTunic",
    heroOwner: "selino-drae"
  },
  {
    id: "selino-coat",
    slot: "outerwear",
    labelKey: "editors.character.avatar.modularWardrobe.piece.selinoCoat",
    heroOwner: "selino-drae"
  },
  {
    id: "selino-trousers",
    slot: "bottom",
    labelKey: "editors.character.avatar.modularWardrobe.piece.selinoTrousers",
    heroOwner: "selino-drae"
  },
  {
    id: "selino-boots",
    slot: "boots",
    labelKey: "editors.character.avatar.modularWardrobe.piece.selinoBoots",
    heroOwner: "selino-drae"
  },
  {
    id: "mira-belt",
    slot: "belt",
    labelKey: "editors.character.avatar.modularWardrobe.piece.miraBelt",
    heroOwner: "mira-kelisan"
  },
  {
    id: "mira-trousers-beltless",
    slot: "bottom",
    labelKey: "editors.character.avatar.modularWardrobe.piece.miraTrousersBeltless",
    heroOwner: "mira-kelisan"
  },
  {
    id: "oren-shirt",
    slot: "top",
    labelKey: "editors.character.avatar.modularWardrobe.piece.orenShirt",
    heroOwner: "oren-vandark"
  },
  {
    id: "selino-sash",
    slot: "belt",
    labelKey: "editors.character.avatar.modularWardrobe.piece.selinoSash",
    heroOwner: "selino-drae"
  }
];
var PIECE_BY_ID = new Map(
  MODULAR_WARDROBE_PIECES.map((p) => [p.id, p])
);
var MODULAR_WARDROBE_PIECE_IDS = {
  top: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === "top").map((p) => p.id),
  outerwear: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === "outerwear").map((p) => p.id),
  gloves: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === "gloves").map((p) => p.id),
  belt: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === "belt").map((p) => p.id),
  bottom: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === "bottom").map((p) => p.id),
  boots: MODULAR_WARDROBE_PIECES.filter((p) => p.slot === "boots").map((p) => p.id)
};

// src/domains/character/avatar/inventory-avatar-bridge.ts
var EQUIPMENT_SLOT_SET = new Set(EQUIPMENT_SLOTS);
var ALLOWED_RIGID_EQUIPMENT_SLUGS = new Set(
  Object.values(RIGID_EQUIPMENT_GLB_SLUG_BY_DEF_ID)
);

// src/domains/character/avatar/mtoon-profile.ts
var MTOON_PROFILE_VERSION = "SagaTreeMToonProfileV1";

// src/domains/character/avatar/content-pack-v1.ts
var LICENSE_SAGA = {
  spdx: "CC0-1.0",
  attribution: "SagaTree Content Pack v1",
  provenance: "sagatree-first-party"
};
function socketForGroup(groupId) {
  switch (groupId) {
    case "ears":
      return "ears";
    case "hair":
      return "hair";
    case "clothing":
      return "clothing";
    case "accessory":
      return "cybernetics";
    case "head":
      return "horns";
    default:
      return "clothing";
  }
}
function asset(partial) {
  return {
    ...partial,
    rigVersion: RIG_CONTRACT_VERSION,
    morphContractVersion: MORPH_CONTRACT_VERSION,
    fitRange: createDefaultTraitFitRange({
      assetId: `${partial.groupId}:${partial.id}`,
      socket: socketForGroup(partial.groupId)
    }),
    materialProfile: MTOON_PROFILE_VERSION,
    license: partial.license ?? LICENSE_SAGA,
    thumbnailSeed: `${partial.groupId}:${partial.id}`
  };
}
var FACES = [
  asset({ id: "human-balanced", groupId: "head", category: "face", label: "Mensch ausgewogen", tags: ["human"], setting: "neutral" }),
  asset({ id: "human-soft", groupId: "head", category: "face", label: "Mensch weich", tags: ["human"], setting: "neutral" }),
  asset({ id: "human-angular", groupId: "head", category: "face", label: "Mensch kantig", tags: ["human"], setting: "neutral" }),
  asset({ id: "elf-angular", groupId: "head", category: "face", label: "Elf fein", tags: ["elf"], setting: "fantasy" }),
  asset({ id: "elf-noble", groupId: "head", category: "face", label: "Elf edel", tags: ["elf"], setting: "fantasy" }),
  asset({ id: "dwarf-broad", groupId: "head", category: "face", label: "Zwerg breit", tags: ["dwarf"], setting: "fantasy" }),
  asset({ id: "orc-heavy", groupId: "head", category: "face", label: "Ork massiv", tags: ["orc"], setting: "fantasy" }),
  asset({ id: "halfling-soft", groupId: "head", category: "face", label: "Halbling weich", tags: ["halfling"], setting: "fantasy" }),
  asset({ id: "cyborg-angular", groupId: "head", category: "face", label: "Cyborg", tags: ["cyborg"], setting: "sci-fi" }),
  asset({ id: "cyborg-plated", groupId: "head", category: "face", label: "Cyborg Panzer", tags: ["cyborg"], setting: "sci-fi" }),
  asset({ id: "alien-oval", groupId: "head", category: "face", label: "Alien oval", tags: ["alien"], setting: "sci-fi" }),
  asset({ id: "alien-ridge", groupId: "head", category: "face", label: "Alien Kamm", tags: ["alien"], setting: "sci-fi" }),
  asset({ id: "neutral-soft", groupId: "head", category: "face", label: "Neutral weich", tags: ["neutral"], setting: "neutral" })
];
var HAIR = [
  asset({ id: "short", groupId: "hair", category: "hair", label: "Kurz", tags: ["basic"], setting: "neutral" }),
  asset({ id: "long", groupId: "hair", category: "hair", label: "Lang", tags: ["basic"], setting: "neutral" }),
  asset({ id: "bald", groupId: "hair", category: "hair", label: "Kahl", tags: ["basic"], setting: "neutral" }),
  asset({ id: "braided", groupId: "hair", category: "hair", label: "Geflochten", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "wild", groupId: "hair", category: "hair", label: "Wild", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "topknot", groupId: "hair", category: "hair", label: "Topknot", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "silver-cascade", groupId: "hair", category: "hair", label: "Silberkaskade", tags: ["elf", "fantasy"], setting: "fantasy" }),
  asset({ id: "warrior-mohawk", groupId: "hair", category: "hair", label: "Kriegs-Iro", tags: ["orc", "fantasy"], setting: "fantasy" }),
  asset({ id: "dwarf-braids", groupId: "hair", category: "hair", label: "Zwergenz\xF6pfe", tags: ["dwarf"], setting: "fantasy" }),
  asset({ id: "mage-hood-hair", groupId: "hair", category: "hair", label: "Magierfrisur", tags: ["mage"], setting: "fantasy" }),
  asset({ id: "buzz-undercut", groupId: "hair", category: "hair", label: "Undercut", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "neon-spikes", groupId: "hair", category: "hair", label: "Neon-Spikes", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "data-cables", groupId: "hair", category: "hair", label: "Datenkabel", tags: ["cyborg"], setting: "sci-fi" }),
  asset({ id: "zero-g-float", groupId: "hair", category: "hair", label: "Zero-G", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "crew-cut", groupId: "hair", category: "hair", label: "Crew Cut", tags: ["military"], setting: "sci-fi" }),
  asset({ id: "ponytail-tech", groupId: "hair", category: "hair", label: "Tech-Pferdeschwanz", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "mira-hair", groupId: "hair", category: "hair", label: "Kurzhaar (Mira)", tags: ["fantasy", "terra-cona"], setting: "fantasy", license: { spdx: "Meshy-Generated-Commercial", attribution: "Meshy 7.5 / SagaTree", provenance: "meshy-generated" } }),
  asset({ id: "oren-hair", groupId: "hair", category: "hair", label: "Fauxhawk (Oren)", tags: ["fantasy", "terra-cona"], setting: "fantasy", license: { spdx: "Meshy-Generated-Commercial", attribution: "Meshy 7.5 / SagaTree", provenance: "meshy-generated" } }),
  asset({ id: "brenna-hair", groupId: "hair", category: "hair", label: "Flechtz\xF6pfe (Brenna)", tags: ["dwarf", "fantasy", "terra-cona"], setting: "fantasy", license: { spdx: "Meshy-Generated-Commercial", attribution: "Meshy 7.5 / SagaTree", provenance: "meshy-generated" } }),
  asset({ id: "selino-hair", groupId: "hair", category: "hair", label: "Topknot (Selino)", tags: ["orc", "fantasy", "terra-cona"], setting: "fantasy", license: { spdx: "Meshy-Generated-Commercial", attribution: "Meshy 7.5 / SagaTree", provenance: "meshy-generated" } })
];
var FACIAL_HAIR = [
  asset({ id: "beard-short", groupId: "hair", category: "facial-hair", label: "Kurzer Bart", tags: ["beard"], setting: "neutral" }),
  asset({ id: "beard-full", groupId: "hair", category: "facial-hair", label: "Vollbart", tags: ["beard"], setting: "fantasy" }),
  asset({ id: "beard-braided", groupId: "hair", category: "facial-hair", label: "Flechtbart", tags: ["dwarf"], setting: "fantasy" }),
  asset({ id: "goatee", groupId: "hair", category: "facial-hair", label: "Kinnbart", tags: ["beard"], setting: "neutral" }),
  asset({ id: "stubble-cyber", groupId: "hair", category: "facial-hair", label: "Cyber-Stoppel", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "mustache-thin", groupId: "hair", category: "facial-hair", label: "Schnurrbart", tags: ["beard"], setting: "neutral" })
];
var EYES = [
  asset({ id: "eyes-soft", groupId: "accessory", category: "eyes", label: "Augen weich", tags: ["eyes"], setting: "neutral" }),
  asset({ id: "eyes-sharp", groupId: "accessory", category: "eyes", label: "Augen scharf", tags: ["eyes"], setting: "neutral" }),
  asset({ id: "eyes-glow-elf", groupId: "accessory", category: "eyes", label: "Elfenleucht", tags: ["eyes", "fantasy"], setting: "fantasy" }),
  asset({ id: "eyes-orc-amber", groupId: "accessory", category: "eyes", label: "Ork-Bernstein", tags: ["eyes"], setting: "fantasy" }),
  asset({ id: "brows-heavy", groupId: "accessory", category: "eyes", label: "Brauen schwer", tags: ["brows"], setting: "neutral" }),
  asset({ id: "brows-arch", groupId: "accessory", category: "eyes", label: "Brauen Bogen", tags: ["brows"], setting: "neutral" }),
  asset({ id: "eyes-visor", groupId: "accessory", category: "eyes", label: "Visor-Augen", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "eyes-alien-multi", groupId: "accessory", category: "eyes", label: "Alien-Iris", tags: ["alien"], setting: "sci-fi" })
];
var OUTFITS = [
  asset({ id: "none", groupId: "clothing", category: "outfit", label: "Basis (neutral)", tags: ["neutral", "base"], setting: "neutral" }),
  asset({ id: "robe", groupId: "clothing", category: "outfit", label: "Magierrobe", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "armor", groupId: "clothing", category: "outfit", label: "Plattenr\xFCstung", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "leather", groupId: "clothing", category: "outfit", label: "Lederwams", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "noble", groupId: "clothing", category: "outfit", label: "Adelsgewand", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "ranger-cloak", groupId: "clothing", category: "outfit", label: "Waldl\xE4ufer", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "monk-wraps", groupId: "clothing", category: "outfit", label: "M\xF6nchsbinden", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "casual", groupId: "clothing", category: "outfit", label: "Alltag", tags: ["neutral"], setting: "neutral" }),
  asset({ id: "flight-suit", groupId: "clothing", category: "outfit", label: "Fluganzug", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "corpo-suit", groupId: "clothing", category: "outfit", label: "Corpo-Anzug", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "street-synth", groupId: "clothing", category: "outfit", label: "Street Synth", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "marine-armor", groupId: "clothing", category: "outfit", label: "Marine-Panzer", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "lab-coat", groupId: "clothing", category: "outfit", label: "Laborkittel", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "void-cloak", groupId: "clothing", category: "outfit", label: "Void-Mantel", tags: ["sci-fi"], setting: "sci-fi" })
];
var SPECIES = [
  asset({ id: "round", groupId: "ears", category: "species-trait", label: "Runde Ohren", tags: ["human"], setting: "neutral" }),
  asset({ id: "elf-long", groupId: "ears", category: "species-trait", label: "Elfenohren", tags: ["elf"], setting: "fantasy" }),
  asset({ id: "orc-pointed", groupId: "ears", category: "species-trait", label: "Orkohren", tags: ["orc"], setting: "fantasy" }),
  asset({ id: "horns-small", groupId: "ears", category: "species-trait", label: "Kleine H\xF6rner", tags: ["demon"], setting: "fantasy" }),
  asset({ id: "horns-curved", groupId: "ears", category: "species-trait", label: "Gebogene H\xF6rner", tags: ["demon"], setting: "fantasy" }),
  asset({ id: "fins-side", groupId: "ears", category: "species-trait", label: "Seitenflossen", tags: ["aquatic"], setting: "fantasy" }),
  asset({ id: "synthetic", groupId: "ears", category: "species-trait", label: "Synth-Ohren", tags: ["cyborg"], setting: "sci-fi" }),
  asset({ id: "antennae", groupId: "ears", category: "species-trait", label: "Antennen", tags: ["alien"], setting: "sci-fi" }),
  asset({ id: "ridge-crest", groupId: "ears", category: "species-trait", label: "Kammr\xFCcken", tags: ["alien"], setting: "sci-fi" }),
  asset({ id: "none", groupId: "ears", category: "species-trait", label: "Keine Ohren sichtbar", tags: ["minimal"], setting: "neutral" })
];
var ACCESSORIES = [
  asset({ id: "none", groupId: "accessory", category: "accessory", label: "Keins", tags: ["none"], setting: "neutral" }),
  asset({ id: "earring", groupId: "accessory", category: "accessory", label: "Ohrring", tags: ["jewelry"], setting: "neutral" }),
  asset({ id: "scar", groupId: "accessory", category: "accessory", label: "Narbe", tags: ["marking"], setting: "neutral" }),
  asset({ id: "tiara", groupId: "accessory", category: "accessory", label: "Diadem", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "eyepatch", groupId: "accessory", category: "accessory", label: "Augenklappe", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "amulet", groupId: "accessory", category: "accessory", label: "Amulett", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "goggles", groupId: "accessory", category: "accessory", label: "Schutzbrille", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "ear-cuff-tech", groupId: "accessory", category: "accessory", label: "Tech-Ohrclip", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "holo-pin", groupId: "accessory", category: "accessory", label: "Holo-Pin", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "bandana", groupId: "accessory", category: "accessory", label: "Bandana", tags: ["street"], setting: "neutral" }),
  asset({ id: "necklace-bone", groupId: "accessory", category: "accessory", label: "Knochenkette", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "comm-badge", groupId: "accessory", category: "accessory", label: "Comm-Badge", tags: ["sci-fi"], setting: "sci-fi" })
];
var CYBER = [
  asset({ id: "optic-implant", groupId: "accessory", category: "cybernetic", label: "Optik-Implantat", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "jaw-plate", groupId: "accessory", category: "cybernetic", label: "Kieferplatte", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "cranial-ports", groupId: "accessory", category: "cybernetic", label: "Sch\xE4delports", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "arm-servo-hint", groupId: "accessory", category: "cybernetic", label: "Servo-Mark", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "neural-lace", groupId: "accessory", category: "cybernetic", label: "Neural Lace", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "vocal-mod", groupId: "accessory", category: "cybernetic", label: "Stimm-Mod", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "dermal-chrome", groupId: "accessory", category: "cybernetic", label: "Dermachrom", tags: ["cyber"], setting: "sci-fi" }),
  asset({ id: "hud-lens", groupId: "accessory", category: "cybernetic", label: "HUD-Linse", tags: ["cyber"], setting: "sci-fi" })
];
var MARKINGS = [
  asset({ id: "mark-freckles", groupId: "accessory", category: "skin-marking", label: "Sommersprossen", tags: ["skin"], setting: "neutral" }),
  asset({ id: "mark-tattoo-rune", groupId: "accessory", category: "skin-marking", label: "Runentattoo", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "mark-warpaint", groupId: "accessory", category: "skin-marking", label: "Kriegsbemalung", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "mark-scales", groupId: "accessory", category: "skin-marking", label: "Schuppen", tags: ["fantasy"], setting: "fantasy" }),
  asset({ id: "mark-circuit", groupId: "accessory", category: "skin-marking", label: "Schaltkreise", tags: ["sci-fi"], setting: "sci-fi" }),
  asset({ id: "mark-biolume", groupId: "accessory", category: "skin-marking", label: "Biolumineszenz", tags: ["alien"], setting: "sci-fi" })
];
var CONTENT_PACK_V1_ASSETS = [
  ...FACES,
  ...HAIR,
  ...FACIAL_HAIR,
  ...EYES,
  ...OUTFITS,
  ...SPECIES,
  ...ACCESSORIES,
  ...CYBER,
  ...MARKINGS
];

// src/domains/character/avatar/trait-catalog.ts
function toOption(asset2) {
  return {
    id: asset2.id,
    groupId: asset2.groupId,
    label: asset2.label,
    hint: asset2.category,
    setting: asset2.setting,
    tags: asset2.tags
  };
}
function buildGroupOptions() {
  const buckets = {
    head: [],
    ears: [],
    hair: [],
    clothing: [],
    accessory: []
  };
  const seen = /* @__PURE__ */ new Set();
  for (const asset2 of CONTENT_PACK_V1_ASSETS) {
    const key = `${asset2.groupId}:${asset2.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    buckets[asset2.groupId].push(toOption(asset2));
  }
  return buckets;
}
var BY_GROUP = buildGroupOptions();
var ALL_OPTIONS = [
  ...BY_GROUP.head,
  ...BY_GROUP.ears,
  ...BY_GROUP.hair,
  ...BY_GROUP.clothing,
  ...BY_GROUP.accessory
];
var OPTION_INDEX = new Map(
  ALL_OPTIONS.map((option) => [`${option.groupId}:${option.id}`, option])
);

// src/domains/character/avatar/avatar-import.ts
var AVATAR_IMPORT_MAX_BYTES = 150 * 1024 * 1024;

// src/domains/character/liveact/liveact-face-contract.ts
var LIVEACT_FACE_CHANNELS = [
  "_neutral",
  "browDownLeft",
  "browDownRight",
  "browInnerUp",
  "browOuterUpLeft",
  "browOuterUpRight",
  "cheekPuff",
  "cheekSquintLeft",
  "cheekSquintRight",
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "eyeLookDownLeft",
  "eyeLookDownRight",
  "eyeLookInLeft",
  "eyeLookInRight",
  "eyeLookOutLeft",
  "eyeLookOutRight",
  "eyeLookUpLeft",
  "eyeLookUpRight",
  "eyeSquintLeft",
  "eyeSquintRight",
  "eyeWideLeft",
  "eyeWideRight",
  "jawForward",
  "jawLeft",
  "jawOpen",
  "jawRight",
  "mouthClose",
  "mouthDimpleLeft",
  "mouthDimpleRight",
  "mouthFrownLeft",
  "mouthFrownRight",
  "mouthFunnel",
  "mouthLeft",
  "mouthLowerDownLeft",
  "mouthLowerDownRight",
  "mouthPressLeft",
  "mouthPressRight",
  "mouthPucker",
  "mouthRight",
  "mouthRollLower",
  "mouthRollUpper",
  "mouthShrugLower",
  "mouthShrugUpper",
  "mouthSmileLeft",
  "mouthSmileRight",
  "mouthStretchLeft",
  "mouthStretchRight",
  "mouthUpperUpLeft",
  "mouthUpperUpRight",
  "noseSneerLeft",
  "noseSneerRight"
];

// src/domains/character/liveact/liveact-face-asset-contract.ts
var LIVEACT_FACE_ASSET_FULL_V1_CHANNELS = LIVEACT_FACE_CHANNELS.filter((id) => id !== "_neutral");

// src/domains/character/liveact/liveact-performance-face-contract.ts
var PERFORMANCE_FACE_REQUIRED_PREMIUM_CONTROLS = [
  "nasolabialFoldLeft",
  "nasolabialFoldRight",
  "cheekVolumeLeft",
  "cheekVolumeRight",
  "lipContourUpperLeft",
  "lipContourUpperRight",
  "lipContourLowerLeft",
  "lipContourLowerRight"
];
var PERFORMANCE_FACE_OPTIONAL_PREMIUM_CONTROLS = [
  "lidTightenLeft",
  "lidTightenRight"
];
var PERFORMANCE_FACE_ALL_CONTROLS = [
  ...PERFORMANCE_FACE_REQUIRED_PREMIUM_CONTROLS,
  ...PERFORMANCE_FACE_OPTIONAL_PREMIUM_CONTROLS
];

// src/domains/character/liveact/liveact-performance-face-aliases.ts
function pascalCase(id) {
  if (!id.length) return id;
  return id.charAt(0).toUpperCase() + id.slice(1);
}
function aliasesForControl(id) {
  const list = [id, pascalCase(id)];
  const underscored = id.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  if (underscored !== id) list.push(underscored);
  return list;
}
var PERFORMANCE_FACE_TARGET_ALIASES = Object.fromEntries(
  PERFORMANCE_FACE_ALL_CONTROLS.map((id) => [id, aliasesForControl(id)])
);

// src/domains/character/avatar/identity-transfer-v1.ts
var IDENTITY_TRANSFER_SCORE_WEIGHTS = {
  identityFidelity: 0.22,
  silhouetteFidelity: 0.14,
  artifacts: 0.1,
  cost: 0.08,
  latency: 0.08,
  licenseFit: 0.12,
  runtimeComplexity: 0.08,
  reproducibility: 0.1,
  selfHostFit: 0.08
};
var IDENTITY_TRANSFER_GOLDEN_MATRIX_V1 = [
  // landmark-morph-fitting
  score("landmark-morph-fitting", "human", {
    identityFidelity: 0.72,
    silhouetteFidelity: 0.78,
    artifacts: 0.8,
    cost: 0.95,
    latency: 0.9,
    licenseFit: 1,
    runtimeComplexity: 0.75,
    reproducibility: 1,
    selfHostFit: 1
  }, "Landmark\u2192Morph auf Standard; gute Silhouette, mittlere Face-Treue."),
  score("landmark-morph-fitting", "elf", {
    identityFidelity: 0.68,
    silhouetteFidelity: 0.74,
    artifacts: 0.78,
    cost: 0.95,
    latency: 0.9,
    licenseFit: 1,
    runtimeComplexity: 0.75,
    reproducibility: 1,
    selfHostFit: 1
  }, "Ohren/Traits \xFCber Content-Pack; Morph approximiert Schlankheit."),
  score("landmark-morph-fitting", "dwarf", {
    identityFidelity: 0.7,
    silhouetteFidelity: 0.82,
    artifacts: 0.8,
    cost: 0.95,
    latency: 0.9,
    licenseFit: 1,
    runtimeComplexity: 0.75,
    reproducibility: 1,
    selfHostFit: 1
  }, "Compact Family + Build Morph; starke Silhouette."),
  score("landmark-morph-fitting", "gumo-like", {
    identityFidelity: 0.48,
    silhouetteFidelity: 0.55,
    artifacts: 0.7,
    cost: 0.95,
    latency: 0.9,
    licenseFit: 1,
    runtimeComplexity: 0.75,
    reproducibility: 1,
    selfHostFit: 1
  }, "Stark stilisiert: Morph allein unter Threshold \u2192 Fallback n\xF6tig."),
  // texture-projection-bake
  score("texture-projection-bake", "human", {
    identityFidelity: 0.8,
    silhouetteFidelity: 0.7,
    artifacts: 0.55,
    cost: 0.7,
    latency: 0.55,
    licenseFit: 1,
    runtimeComplexity: 0.45,
    reproducibility: 0.85,
    selfHostFit: 0.9
  }, "H\xF6here Look-Treue; Stretch/Seam-Artefakte an Ohren/Hals."),
  score("texture-projection-bake", "elf", {
    identityFidelity: 0.78,
    silhouetteFidelity: 0.68,
    artifacts: 0.5,
    cost: 0.7,
    latency: 0.55,
    licenseFit: 1,
    runtimeComplexity: 0.45,
    reproducibility: 0.85,
    selfHostFit: 0.9
  }, "Skin/Hair Projection gut; spitze Ohren brauchen Trait-Mesh."),
  score("texture-projection-bake", "dwarf", {
    identityFidelity: 0.76,
    silhouetteFidelity: 0.72,
    artifacts: 0.52,
    cost: 0.7,
    latency: 0.55,
    licenseFit: 1,
    runtimeComplexity: 0.45,
    reproducibility: 0.85,
    selfHostFit: 0.9
  }, "Bart/Haut Projection ok; Silhouette weiter Family-Morph."),
  score("texture-projection-bake", "gumo-like", {
    identityFidelity: 0.58,
    silhouetteFidelity: 0.5,
    artifacts: 0.4,
    cost: 0.7,
    latency: 0.55,
    licenseFit: 1,
    runtimeComplexity: 0.45,
    reproducibility: 0.85,
    selfHostFit: 0.9
  }, "Stil-Farben \xFCbertragbar; Form bleibt Family-Approximation."),
  // material-trait-transfer
  score("material-trait-transfer", "human", {
    identityFidelity: 0.55,
    silhouetteFidelity: 0.65,
    artifacts: 0.9,
    cost: 0.98,
    latency: 0.95,
    licenseFit: 1,
    runtimeComplexity: 0.9,
    reproducibility: 1,
    selfHostFit: 1
  }, "Colors/Traits/Materials schnell; wenig Face-Identit\xE4t allein."),
  score("material-trait-transfer", "elf", {
    identityFidelity: 0.6,
    silhouetteFidelity: 0.7,
    artifacts: 0.9,
    cost: 0.98,
    latency: 0.95,
    licenseFit: 1,
    runtimeComplexity: 0.9,
    reproducibility: 1,
    selfHostFit: 1
  }, "Elf-Ohren/Haare als Traits = hohe Produktn\xE4he."),
  score("material-trait-transfer", "dwarf", {
    identityFidelity: 0.58,
    silhouetteFidelity: 0.75,
    artifacts: 0.9,
    cost: 0.98,
    latency: 0.95,
    licenseFit: 1,
    runtimeComplexity: 0.9,
    reproducibility: 1,
    selfHostFit: 1
  }, "Bart/Outfit Traits + Compact Family."),
  score("material-trait-transfer", "gumo-like", {
    identityFidelity: 0.42,
    silhouetteFidelity: 0.45,
    artifacts: 0.88,
    cost: 0.98,
    latency: 0.95,
    licenseFit: 1,
    runtimeComplexity: 0.9,
    reproducibility: 1,
    selfHostFit: 1
  }, "Palette/Traits retten Look-Idee; Form nicht gumo-treu."),
  // ai-assisted (must not be default)
  score("ai-assisted", "human", {
    identityFidelity: 0.88,
    silhouetteFidelity: 0.85,
    artifacts: 0.7,
    cost: 0.25,
    latency: 0.2,
    licenseFit: 0.35,
    runtimeComplexity: 0.3,
    reproducibility: 0.25,
    selfHostFit: 0.2
  }, "Hohe Treue, aber Credits/ToS/Non-Determinismus \u2014 nicht Default."),
  score("ai-assisted", "elf", {
    identityFidelity: 0.86,
    silhouetteFidelity: 0.84,
    artifacts: 0.68,
    cost: 0.25,
    latency: 0.2,
    licenseFit: 0.35,
    runtimeComplexity: 0.3,
    reproducibility: 0.25,
    selfHostFit: 0.2
  }, "Provider-Look; Self-Host/Lizenz unfit f\xFCr Default."),
  score("ai-assisted", "dwarf", {
    identityFidelity: 0.85,
    silhouetteFidelity: 0.83,
    artifacts: 0.68,
    cost: 0.25,
    latency: 0.2,
    licenseFit: 0.35,
    runtimeComplexity: 0.3,
    reproducibility: 0.25,
    selfHostFit: 0.2
  }, "Gleicher Ban: closed/non-repro."),
  score("ai-assisted", "gumo-like", {
    identityFidelity: 0.82,
    silhouetteFidelity: 0.8,
    artifacts: 0.65,
    cost: 0.25,
    latency: 0.2,
    licenseFit: 0.35,
    runtimeComplexity: 0.3,
    reproducibility: 0.25,
    selfHostFit: 0.2
  }, "Beste stilistische Treue \u2014 trotzdem nicht Default.")
];
function score(approachId, fixtureId, scores, notesDe) {
  return {
    approachId,
    fixtureId,
    scores,
    aggregate: weightedAggregate(scores),
    notesDe
  };
}
function weightedAggregate(scores) {
  let sum = 0;
  let w = 0;
  for (const axis of Object.keys(IDENTITY_TRANSFER_SCORE_WEIGHTS)) {
    const weight = IDENTITY_TRANSFER_SCORE_WEIGHTS[axis];
    sum += scores[axis] * weight;
    w += weight;
  }
  return w > 0 ? Number((sum / w).toFixed(4)) : 0;
}

// src/domains/character/avatar/species-template-models-v1.ts
var SPECIES_TEMPLATE_MODEL_PUBLIC_BASE = "/assets/avatars/species";
var MASTER_GENDER_MESH_PATHS = {
  "masculine-read": `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/sagatree-master-masculine-v1.vrm?v=cc01-master1`,
  "feminine-read": `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/sagatree-master-feminine-v1.vrm?v=cc01-master1`,
  neutral: `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/sagatree-master-neutral-v1.vrm?v=cc01-master1`
};

// src/domains/character/avatar/canonical-body-families-v1.ts
var CANONICAL_BODY_FAMILY_IDS = ["standard", "compact", "heavy"];
function isCanonicalBodyFamilyId(value) {
  return typeof value === "string" && CANONICAL_BODY_FAMILY_IDS.includes(value);
}

// src/domains/character/avatar/custom-rig-decision-v1.ts
var CUSTOM_RIG_BENCHMARK_SCORE_WEIGHTS = {
  skeletonSemantics: 0.16,
  skinWeights: 0.16,
  animationStability: 0.14,
  runtimeCost: 0.1,
  hardwareFit: 0.08,
  licenseFit: 0.1,
  reproducibility: 0.1,
  selfHostFit: 0.08,
  failureModeClarity: 0.08
};
var FIXTURE_PROFILE = {
  human: "humanoid",
  dwarf: "humanoid",
  alien: "humanoid",
  "gumo-like": "custom-creature",
  "faruk-like": "custom-creature"
};
function weightedRigAggregate(scores) {
  let sum = 0;
  let w = 0;
  for (const axis of Object.keys(
    CUSTOM_RIG_BENCHMARK_SCORE_WEIGHTS
  )) {
    const weight = CUSTOM_RIG_BENCHMARK_SCORE_WEIGHTS[axis];
    sum += scores[axis] * weight;
    w += weight;
  }
  return w > 0 ? Number((sum / w).toFixed(4)) : 0;
}
function cell(pathId, fixtureId, scores, outcome, notesDe) {
  return {
    pathId,
    fixtureId,
    profileKind: FIXTURE_PROFILE[fixtureId],
    scores,
    aggregate: weightedRigAggregate(scores),
    outcome,
    notesDe
  };
}
var CUSTOM_RIG_BENCHMARK_MATRIX_V1 = [
  // meshy-full-rig
  cell("meshy-full-rig", "human", {
    skeletonSemantics: 0.88,
    skinWeights: 0.82,
    animationStability: 0.8,
    runtimeCost: 0.45,
    hardwareFit: 0.55,
    licenseFit: 0.55,
    reproducibility: 0.55,
    selfHostFit: 0.2,
    failureModeClarity: 0.7
  }, "viable", "Humanoide Meshy Auto-Rig gut; Credits/Cloud; Output immer re-analysieren."),
  cell("meshy-full-rig", "dwarf", {
    skeletonSemantics: 0.85,
    skinWeights: 0.78,
    animationStability: 0.78,
    runtimeCost: 0.45,
    hardwareFit: 0.55,
    licenseFit: 0.55,
    reproducibility: 0.55,
    selfHostFit: 0.2,
    failureModeClarity: 0.7
  }, "viable", "Compact-Proportionen ok; Skinweights an Beinen gelegentlich limited."),
  cell("meshy-full-rig", "alien", {
    skeletonSemantics: 0.72,
    skinWeights: 0.7,
    animationStability: 0.68,
    runtimeCost: 0.45,
    hardwareFit: 0.55,
    licenseFit: 0.55,
    reproducibility: 0.55,
    selfHostFit: 0.2,
    failureModeClarity: 0.65
  }, "limited", "Stilisiert humanoid \u2014 oft limited nach Analyzer."),
  cell("meshy-full-rig", "gumo-like", {
    skeletonSemantics: 0.35,
    skinWeights: 0.4,
    animationStability: 0.35,
    runtimeCost: 0.45,
    hardwareFit: 0.55,
    licenseFit: 0.55,
    reproducibility: 0.55,
    selfHostFit: 0.2,
    failureModeClarity: 0.75
  }, "unsuitable", "Custom Form \u2192 falsche Humanoid-Bones; nicht Default."),
  cell("meshy-full-rig", "faruk-like", {
    skeletonSemantics: 0.3,
    skinWeights: 0.35,
    animationStability: 0.3,
    runtimeCost: 0.45,
    hardwareFit: 0.55,
    licenseFit: 0.55,
    reproducibility: 0.55,
    selfHostFit: 0.2,
    failureModeClarity: 0.75
  }, "unsuitable", "Schnecken-/Faruk-Anatomie: Auto-Rig erfindet Humanoid \u2014 fail."),
  // meshy-generate-rig (infra remesh+rig on generate path)
  cell("meshy-generate-rig", "human", {
    skeletonSemantics: 0.86,
    skinWeights: 0.8,
    animationStability: 0.78,
    runtimeCost: 0.4,
    hardwareFit: 0.5,
    licenseFit: 0.55,
    reproducibility: 0.5,
    selfHostFit: 0.2,
    failureModeClarity: 0.68
  }, "viable", "Generate-Pipeline Remesh+Rig; provider-spezifisch, nicht Domain-Begriff."),
  cell("meshy-generate-rig", "dwarf", {
    skeletonSemantics: 0.82,
    skinWeights: 0.76,
    animationStability: 0.75,
    runtimeCost: 0.4,
    hardwareFit: 0.5,
    licenseFit: 0.55,
    reproducibility: 0.5,
    selfHostFit: 0.2,
    failureModeClarity: 0.68
  }, "viable", "Wie full-rig f\xFCr humanoide Generate-Ergebnisse."),
  cell("meshy-generate-rig", "alien", {
    skeletonSemantics: 0.7,
    skinWeights: 0.68,
    animationStability: 0.65,
    runtimeCost: 0.4,
    hardwareFit: 0.5,
    licenseFit: 0.55,
    reproducibility: 0.5,
    selfHostFit: 0.2,
    failureModeClarity: 0.65
  }, "limited", "Generate-Rig oft limited nach Revalidation."),
  cell("meshy-generate-rig", "gumo-like", {
    skeletonSemantics: 0.32,
    skinWeights: 0.38,
    animationStability: 0.32,
    runtimeCost: 0.4,
    hardwareFit: 0.5,
    licenseFit: 0.55,
    reproducibility: 0.5,
    selfHostFit: 0.2,
    failureModeClarity: 0.72
  }, "unsuitable", "Generate-Rig erzwingt Humanoid \u2014 Custom bleibt Original-Rig."),
  cell("meshy-generate-rig", "faruk-like", {
    skeletonSemantics: 0.28,
    skinWeights: 0.32,
    animationStability: 0.28,
    runtimeCost: 0.4,
    hardwareFit: 0.5,
    licenseFit: 0.55,
    reproducibility: 0.5,
    selfHostFit: 0.2,
    failureModeClarity: 0.72
  }, "unsuitable", "Nicht f\xFCr Custom Creature Default."),
  // skintokens-full-rig
  cell("skintokens-full-rig", "human", {
    skeletonSemantics: 0.8,
    skinWeights: 0.78,
    animationStability: 0.75,
    runtimeCost: 0.7,
    hardwareFit: 0.45,
    licenseFit: 0.85,
    reproducibility: 0.7,
    selfHostFit: 0.75,
    failureModeClarity: 0.7
  }, "unavailable", "Self-host Worker in diesem Spike unavailable \u2014 Adapter stub only."),
  cell("skintokens-full-rig", "dwarf", {
    skeletonSemantics: 0.78,
    skinWeights: 0.75,
    animationStability: 0.72,
    runtimeCost: 0.7,
    hardwareFit: 0.45,
    licenseFit: 0.85,
    reproducibility: 0.7,
    selfHostFit: 0.75,
    failureModeClarity: 0.7
  }, "unavailable", "Gleicher Worker-Status."),
  cell("skintokens-full-rig", "alien", {
    skeletonSemantics: 0.65,
    skinWeights: 0.62,
    animationStability: 0.6,
    runtimeCost: 0.7,
    hardwareFit: 0.45,
    licenseFit: 0.85,
    reproducibility: 0.7,
    selfHostFit: 0.75,
    failureModeClarity: 0.68
  }, "unavailable", "Worker unavailable."),
  cell("skintokens-full-rig", "gumo-like", {
    skeletonSemantics: 0.45,
    skinWeights: 0.42,
    animationStability: 0.4,
    runtimeCost: 0.7,
    hardwareFit: 0.45,
    licenseFit: 0.85,
    reproducibility: 0.7,
    selfHostFit: 0.75,
    failureModeClarity: 0.7
  }, "unavailable", "Prior art hoffnungsvoll f\xFCr Custom \u2014 Worker fehlt."),
  cell("skintokens-full-rig", "faruk-like", {
    skeletonSemantics: 0.42,
    skinWeights: 0.4,
    animationStability: 0.38,
    runtimeCost: 0.7,
    hardwareFit: 0.45,
    licenseFit: 0.85,
    reproducibility: 0.7,
    selfHostFit: 0.75,
    failureModeClarity: 0.7
  }, "unavailable", "Nicht produktiv bis Worker optional-adapter."),
  // skintokens-existing-skeleton
  cell("skintokens-existing-skeleton", "human", {
    skeletonSemantics: 0.9,
    skinWeights: 0.85,
    animationStability: 0.82,
    runtimeCost: 0.8,
    hardwareFit: 0.5,
    licenseFit: 0.85,
    reproducibility: 0.75,
    selfHostFit: 0.75,
    failureModeClarity: 0.75
  }, "unavailable", "Existing-skeleton mode: Worker unavailable unless enabled."),
  cell("skintokens-existing-skeleton", "dwarf", {
    skeletonSemantics: 0.88,
    skinWeights: 0.82,
    animationStability: 0.8,
    runtimeCost: 0.8,
    hardwareFit: 0.5,
    licenseFit: 0.85,
    reproducibility: 0.75,
    selfHostFit: 0.75,
    failureModeClarity: 0.75
  }, "unavailable", "Worker unavailable."),
  cell("skintokens-existing-skeleton", "alien", {
    skeletonSemantics: 0.75,
    skinWeights: 0.7,
    animationStability: 0.68,
    runtimeCost: 0.8,
    hardwareFit: 0.5,
    licenseFit: 0.85,
    reproducibility: 0.75,
    selfHostFit: 0.75,
    failureModeClarity: 0.72
  }, "unavailable", "Worker unavailable."),
  cell("skintokens-existing-skeleton", "gumo-like", {
    skeletonSemantics: 0.7,
    skinWeights: 0.65,
    animationStability: 0.62,
    runtimeCost: 0.8,
    hardwareFit: 0.5,
    licenseFit: 0.85,
    reproducibility: 0.75,
    selfHostFit: 0.75,
    failureModeClarity: 0.78
  }, "unavailable", "Beste SkinTokens-Idee f\xFCr Custom \u2014 blocked by unavailable."),
  cell("skintokens-existing-skeleton", "faruk-like", {
    skeletonSemantics: 0.68,
    skinWeights: 0.62,
    animationStability: 0.6,
    runtimeCost: 0.8,
    hardwareFit: 0.5,
    licenseFit: 0.85,
    reproducibility: 0.75,
    selfHostFit: 0.75,
    failureModeClarity: 0.78
  }, "unavailable", "Worker unavailable \u2192 Fallback Import-Existing."),
  // unirig-prior-art (research only)
  cell("unirig-prior-art", "human", {
    skeletonSemantics: 0.75,
    skinWeights: 0.7,
    animationStability: 0.68,
    runtimeCost: 0.55,
    hardwareFit: 0.4,
    licenseFit: 0.5,
    reproducibility: 0.4,
    selfHostFit: 0.45,
    failureModeClarity: 0.55
  }, "unavailable", "Prior art UniRig \u2014 kein SagaTree-Adapter; nicht Default."),
  cell("unirig-prior-art", "dwarf", {
    skeletonSemantics: 0.72,
    skinWeights: 0.68,
    animationStability: 0.65,
    runtimeCost: 0.55,
    hardwareFit: 0.4,
    licenseFit: 0.5,
    reproducibility: 0.4,
    selfHostFit: 0.45,
    failureModeClarity: 0.55
  }, "unavailable", "Research only."),
  cell("unirig-prior-art", "alien", {
    skeletonSemantics: 0.6,
    skinWeights: 0.55,
    animationStability: 0.52,
    runtimeCost: 0.55,
    hardwareFit: 0.4,
    licenseFit: 0.5,
    reproducibility: 0.4,
    selfHostFit: 0.45,
    failureModeClarity: 0.55
  }, "unavailable", "Research only."),
  cell("unirig-prior-art", "gumo-like", {
    skeletonSemantics: 0.55,
    skinWeights: 0.5,
    animationStability: 0.48,
    runtimeCost: 0.55,
    hardwareFit: 0.4,
    licenseFit: 0.5,
    reproducibility: 0.4,
    selfHostFit: 0.45,
    failureModeClarity: 0.55
  }, "unavailable", "Interessant f\xFCr Custom \u2014 kein Adapter."),
  cell("unirig-prior-art", "faruk-like", {
    skeletonSemantics: 0.52,
    skinWeights: 0.48,
    animationStability: 0.45,
    runtimeCost: 0.55,
    hardwareFit: 0.4,
    licenseFit: 0.5,
    reproducibility: 0.4,
    selfHostFit: 0.45,
    failureModeClarity: 0.55
  }, "unavailable", "Research only \u2014 Folgeprojekt, nicht #266 Blocker."),
  // import-existing-rig (always local)
  cell("import-existing-rig", "human", {
    skeletonSemantics: 0.95,
    skinWeights: 0.9,
    animationStability: 0.9,
    runtimeCost: 0.98,
    hardwareFit: 0.95,
    licenseFit: 1,
    reproducibility: 1,
    selfHostFit: 1,
    failureModeClarity: 0.9
  }, "viable", "Vorhandenes Rig behalten + Analyzer \u2014 Prefer when already rigged."),
  cell("import-existing-rig", "dwarf", {
    skeletonSemantics: 0.95,
    skinWeights: 0.9,
    animationStability: 0.9,
    runtimeCost: 0.98,
    hardwareFit: 0.95,
    licenseFit: 1,
    reproducibility: 1,
    selfHostFit: 1,
    failureModeClarity: 0.9
  }, "viable", "Beste lokale Option wenn Import schon geriggt."),
  cell("import-existing-rig", "alien", {
    skeletonSemantics: 0.9,
    skinWeights: 0.85,
    animationStability: 0.85,
    runtimeCost: 0.98,
    hardwareFit: 0.95,
    licenseFit: 1,
    reproducibility: 1,
    selfHostFit: 1,
    failureModeClarity: 0.9
  }, "viable", "Import-Rig + V2 Analyzer."),
  cell("import-existing-rig", "gumo-like", {
    skeletonSemantics: 0.92,
    skinWeights: 0.88,
    animationStability: 0.88,
    runtimeCost: 0.98,
    hardwareFit: 0.95,
    licenseFit: 1,
    reproducibility: 1,
    selfHostFit: 1,
    failureModeClarity: 0.95
  }, "viable", "Custom Default: Original-Rig behalten; Auto-Rig optional."),
  cell("import-existing-rig", "faruk-like", {
    skeletonSemantics: 0.92,
    skinWeights: 0.88,
    animationStability: 0.88,
    runtimeCost: 0.98,
    hardwareFit: 0.95,
    licenseFit: 1,
    reproducibility: 1,
    selfHostFit: 1,
    failureModeClarity: 0.95
  }, "viable", "Custom Default: vorhandenes Rig oder limited Artifact.")
];

// src/domains/character/avatar/modular-generate-decomposition-v1.ts
var SCORE_WEIGHTS = {
  editability: 0.18,
  wardrobeSeparability: 0.16,
  identityFidelity: 0.14,
  cost: 0.1,
  latency: 0.08,
  licenseFit: 0.1,
  reproducibility: 0.12,
  selfHostFit: 0.08,
  complexity: 0.04
};
function weightedAggregate2(scores) {
  let sum = 0;
  for (const axis of Object.keys(SCORE_WEIGHTS)) {
    sum += scores[axis] * SCORE_WEIGHTS[axis];
  }
  return Math.round(sum * 1e3) / 1e3;
}
function cell2(approachId, fixtureId, scores, outcome, notesDe) {
  return {
    approachId,
    fixtureId,
    scores,
    aggregate: weightedAggregate2(scores),
    outcome,
    notesDe
  };
}
var MODULAR_GENERATE_DECOMPOSITION_MATRIX_V1 = [
  cell2(
    "vision-parse-library-body-catalog-wearables",
    "human",
    {
      editability: 0.92,
      wardrobeSeparability: 0.9,
      identityFidelity: 0.78,
      cost: 0.75,
      latency: 0.7,
      licenseFit: 0.95,
      reproducibility: 0.92,
      selfHostFit: 0.85,
      complexity: 0.7
    },
    "viable",
    "Vision/semantic \u2192 kanonischer Body + Katalog-Wearables."
  ),
  cell2(
    "vision-parse-library-body-catalog-wearables",
    "elf",
    {
      editability: 0.9,
      wardrobeSeparability: 0.88,
      identityFidelity: 0.76,
      cost: 0.74,
      latency: 0.68,
      licenseFit: 0.95,
      reproducibility: 0.9,
      selfHostFit: 0.85,
      complexity: 0.68
    },
    "viable",
    "Species-Preset + Identity-Transfer; Wearables katalogisch."
  ),
  cell2(
    "vision-parse-library-body-catalog-wearables",
    "dwarf",
    {
      editability: 0.88,
      wardrobeSeparability: 0.86,
      identityFidelity: 0.74,
      cost: 0.74,
      latency: 0.68,
      licenseFit: 0.95,
      reproducibility: 0.9,
      selfHostFit: 0.85,
      complexity: 0.66
    },
    "viable",
    "Compact family path; Props getrennt."
  ),
  cell2(
    "vision-parse-library-body-catalog-wearables",
    "gumo-like",
    {
      editability: 0.35,
      wardrobeSeparability: 0.4,
      identityFidelity: 0.55,
      cost: 0.7,
      latency: 0.7,
      licenseFit: 0.95,
      reproducibility: 0.88,
      selfHostFit: 0.85,
      complexity: 0.6
    },
    "limited",
    "Ungew\xF6hnliche Anatomie \u2192 Freie Form, nicht falsche Family."
  ),
  cell2(
    "vision-parse-library-body-catalog-wearables",
    "outfit-shirt-pants-boots-prop",
    {
      editability: 0.9,
      wardrobeSeparability: 0.92,
      identityFidelity: 0.72,
      cost: 0.72,
      latency: 0.65,
      licenseFit: 0.95,
      reproducibility: 0.9,
      selfHostFit: 0.85,
      complexity: 0.65
    },
    "viable",
    "Shirt/Pants/Boots aus Katalog; Prop rigid separat."
  ),
  cell2(
    "generate-body-only-catalog-wearables",
    "human",
    {
      editability: 0.8,
      wardrobeSeparability: 0.88,
      identityFidelity: 0.7,
      cost: 0.55,
      latency: 0.55,
      licenseFit: 0.8,
      reproducibility: 0.75,
      selfHostFit: 0.6,
      complexity: 0.55
    },
    "viable",
    "Body generieren + Katalog-Kleidung \u2014 teurer, brauchbar."
  ),
  cell2(
    "generate-body-only-catalog-wearables",
    "outfit-shirt-pants-boots-prop",
    {
      editability: 0.78,
      wardrobeSeparability: 0.9,
      identityFidelity: 0.68,
      cost: 0.5,
      latency: 0.5,
      licenseFit: 0.8,
      reproducibility: 0.72,
      selfHostFit: 0.58,
      complexity: 0.52
    },
    "viable",
    "Outfit bleibt katalogisch \u2014 gute Separabilit\xE4t."
  ),
  cell2(
    "full-mesh-autosplit",
    "outfit-shirt-pants-boots-prop",
    {
      editability: 0.4,
      wardrobeSeparability: 0.35,
      identityFidelity: 0.65,
      cost: 0.45,
      latency: 0.5,
      licenseFit: 0.7,
      reproducibility: 0.4,
      selfHostFit: 0.45,
      complexity: 0.25
    },
    "unsuitable",
    "Auto-Split allein unzuverl\xE4ssig \u2014 nie full modular markieren."
  ),
  cell2(
    "full-mesh-autosplit",
    "human",
    {
      editability: 0.42,
      wardrobeSeparability: 0.38,
      identityFidelity: 0.62,
      cost: 0.48,
      latency: 0.52,
      licenseFit: 0.7,
      reproducibility: 0.42,
      selfHostFit: 0.45,
      complexity: 0.28
    },
    "unsuitable",
    "Bekleideter Blob bleibt limited/monolithic bis validiert."
  ),
  cell2(
    "provider-part-split",
    "human",
    {
      editability: 0.7,
      wardrobeSeparability: 0.75,
      identityFidelity: 0.7,
      cost: 0.5,
      latency: 0.55,
      licenseFit: 0.55,
      reproducibility: 0.5,
      selfHostFit: 0.35,
      complexity: 0.45
    },
    "limited",
    "Adapter-Capability nur \u2014 kein Domain-Contract."
  ),
  cell2(
    "provider-part-split",
    "outfit-shirt-pants-boots-prop",
    {
      editability: 0.68,
      wardrobeSeparability: 0.72,
      identityFidelity: 0.68,
      cost: 0.48,
      latency: 0.52,
      licenseFit: 0.55,
      reproducibility: 0.48,
      selfHostFit: 0.35,
      complexity: 0.42
    },
    "limited",
    "Vendor-Split darf Rollen nicht autoritativ setzen."
  ),
  cell2(
    "free-form-blob",
    "gumo-like",
    {
      editability: 0.2,
      wardrobeSeparability: 0.15,
      identityFidelity: 0.8,
      cost: 0.7,
      latency: 0.75,
      licenseFit: 0.8,
      reproducibility: 0.85,
      selfHostFit: 0.7,
      complexity: 0.85
    },
    "viable",
    "Ehrliche Freie Form \u2014 Custom Creature Original Pfad."
  ),
  cell2(
    "free-form-blob",
    "human",
    {
      editability: 0.25,
      wardrobeSeparability: 0.2,
      identityFidelity: 0.82,
      cost: 0.72,
      latency: 0.78,
      licenseFit: 0.8,
      reproducibility: 0.85,
      selfHostFit: 0.7,
      complexity: 0.88
    },
    "limited",
    "F\xFCr kanonisch editierbar ungeeignet \u2014 nur Degrade-Pfad."
  )
];

// src/domains/character/avatar/starter-wardrobe-manifest-v1.ts
var STARTER_WARDROBE_CONTRACT_VERSION = "SagaTreeStarterWardrobeManifestV1";
var STARTER_WARDROBE_PACK_VERSION = "1.0.0";
var STARTER_WEARABLE_IDS = [
  "underwear",
  "basic-shirt",
  "basic-pants",
  "basic-boots",
  "basic-robe",
  "leather-armor"
];
var SHARED_PROVENANCE = {
  license: "first-party",
  attributionDe: "SagaTree Starter Wardrobe v1"
};
var PRIMARY_BOUNDS = [
  { key: "height", min: -1, max: 1 },
  { key: "shoulderWidth", min: -1, max: 1 },
  { key: "chest", min: -1, max: 1 },
  { key: "waist", min: -1, max: 1 },
  { key: "hips", min: -1, max: 1 },
  { key: "build", min: -1, max: 1 }
];
function assertHideRegion(value) {
  if (!EQUIPMENT_HIDE_REGIONS.includes(value)) {
    throw new Error(`Invalid hide region: ${value}`);
  }
  return value;
}
function hideRule(hide, mask) {
  return {
    hideRegions: hide.map(assertHideRegion),
    bodyMaskRegions: mask.map(assertHideRegion),
    reversible: true
  };
}
function fitRangeFor(assetId, assetVersion) {
  return {
    contractVersion: FIT_RANGE_CONTRACT_VERSION,
    assetId,
    socket: "wearable",
    assetVersion,
    rigVersion: RIG_CONTRACT_VERSION,
    morphContractVersion: MORPH_CONTRACT_VERSION,
    bounds: PRIMARY_BOUNDS,
    allowClamp: false
  };
}
function variant(wearableId, familyId) {
  const assetPath = `wearables/${wearableId}/${familyId}.glb`;
  const assetVersion = `sd_wearable_${wearableId}_${familyId}_v1.0.0`;
  const goldenFitRef = `fixtures/avatar-v2/golden/wearable-${wearableId}-${familyId}.json`;
  return {
    familyId,
    assetPath,
    assetVersion,
    format: "glb",
    fitRange: fitRangeFor(`wearable:${wearableId}:${familyId}`, assetVersion),
    goldenFitRef,
    goldenExtremeRefs: [
      `fixtures/avatar-v2/golden/wearable-${wearableId}-${familyId}-neutral.json`,
      `fixtures/avatar-v2/golden/wearable-${wearableId}-${familyId}-extreme.json`
    ]
  };
}
var WEARABLE_META = {
  underwear: {
    labelDe: "Unterw\xE4sche",
    slot: "underwear",
    isDefaultBaseLayer: true,
    hide: ["none"],
    mask: ["none"]
  },
  "basic-shirt": {
    labelDe: "Basic Hemd",
    slot: "torso",
    isDefaultBaseLayer: false,
    hide: ["torso"],
    mask: ["torso"]
  },
  "basic-pants": {
    labelDe: "Basic Hose",
    slot: "legs",
    isDefaultBaseLayer: false,
    hide: ["legs"],
    mask: ["legs"]
  },
  "basic-boots": {
    labelDe: "Basic Stiefel",
    slot: "feet",
    isDefaultBaseLayer: false,
    hide: ["feet"],
    mask: ["feet"]
  },
  "basic-robe": {
    labelDe: "Basic Robe",
    slot: "outer",
    isDefaultBaseLayer: false,
    hide: ["torso", "arms", "legs"],
    mask: ["torso", "arms", "legs"]
  },
  "leather-armor": {
    labelDe: "Lederr\xFCstung",
    slot: "armor",
    isDefaultBaseLayer: false,
    hide: ["torso", "arms"],
    mask: ["torso", "arms"]
  }
};
function isStarterWearableId(value) {
  return typeof value === "string" && STARTER_WEARABLE_IDS.includes(value);
}
function createStarterWearableManifest(wearableId) {
  const meta = WEARABLE_META[wearableId];
  return {
    contractVersion: STARTER_WARDROBE_CONTRACT_VERSION,
    packVersion: STARTER_WARDROBE_PACK_VERSION,
    wearableId,
    labelDe: meta.labelDe,
    slot: meta.slot,
    attachment: "skinned",
    isDefaultBaseLayer: meta.isDefaultBaseLayer,
    hideRule: hideRule(meta.hide, meta.mask),
    rigVersion: RIG_CONTRACT_VERSION,
    morphContractVersion: MORPH_CONTRACT_VERSION,
    variants: CANONICAL_BODY_FAMILY_IDS.map(
      (familyId) => variant(wearableId, familyId)
    ),
    provenance: SHARED_PROVENANCE
  };
}
function listStarterWearableManifests() {
  return STARTER_WEARABLE_IDS.map(createStarterWearableManifest);
}
function resolveStarterWearableFit(input) {
  const catalog = input.catalog ?? listStarterWearableManifests();
  const manifest = catalog.find((m) => m.wearableId === input.wearableId);
  if (!manifest) {
    return {
      wearableId: input.wearableId,
      familyId: input.bodyFamily,
      status: "incompatible",
      messageDe: "Wearable ist nicht im Starter-Wardrobe-Katalog.",
      variant: null,
      fitStatus: null,
      hideRule: hideRule(["none"], ["none"])
    };
  }
  const familyVariant = manifest.variants.find(
    (v) => v.familyId === input.bodyFamily
  );
  if (!familyVariant) {
    return {
      wearableId: input.wearableId,
      familyId: input.bodyFamily,
      status: "missing-variant",
      messageDe: `Kein ${input.bodyFamily}-Fit f\xFCr ${manifest.labelDe} \u2014 nicht still falsch gerendert.`,
      variant: null,
      fitStatus: null,
      hideRule: manifest.hideRule
    };
  }
  if (!input.morph) {
    return {
      wearableId: input.wearableId,
      familyId: input.bodyFamily,
      status: "ready",
      messageDe: null,
      variant: familyVariant,
      fitStatus: "ready",
      hideRule: manifest.hideRule
    };
  }
  const fitResult = resolveAvatarFitCompatibility({
    morph: input.morph,
    fit: familyVariant.fitRange,
    expectedAssetVersion: familyVariant.assetVersion,
    expectedRigVersion: RIG_CONTRACT_VERSION,
    expectedMorphContractVersion: MORPH_CONTRACT_VERSION
  });
  if (fitResult.status !== "ready") {
    return {
      wearableId: input.wearableId,
      familyId: input.bodyFamily,
      status: fitResult.status,
      messageDe: fitResult.messageDe,
      variant: familyVariant,
      fitStatus: fitResult.status,
      hideRule: manifest.hideRule
    };
  }
  return {
    wearableId: input.wearableId,
    familyId: input.bodyFamily,
    status: "ready",
    messageDe: null,
    variant: familyVariant,
    fitStatus: "ready",
    hideRule: manifest.hideRule
  };
}

// src/domains/character/avatar/avatar-save-export.ts
var AVATAR_SAVE_EXPORT_MAX_BYTES = 150 * 1024 * 1024;

// src/domains/character/avatar/facial-contract.ts
var FACIAL_EMOTION_KEYS = ["neutral", "happy", "angry", "sad"];
var FACIAL_VISEME_KEYS = ["aa", "ih", "ou", "ee", "oh"];
var FACIAL_BLINK_KEY = "blink";
var FACIAL_CANONICAL_KEYS = [
  FACIAL_BLINK_KEY,
  ...FACIAL_EMOTION_KEYS,
  ...FACIAL_VISEME_KEYS
];

// src/domains/character/avatar/avatar-structure-analyzer-v2.ts
var AVATAR_STRUCTURE_ANALYSIS_BOUNDS = {
  maxBytes: 150 * 1024 * 1024,
  maxNodes: 8e3,
  maxMeshes: 2e3,
  maxBones: 1024,
  maxMorphTargets: 512,
  maxSkinnedMeshes: 256,
  maxSkeletons: 16
};

// src/domains/character/avatar/face-tracking-contract.ts
var DEFAULT_FACE_TRACKING_LIMITS = {
  maxYaw: 0.55,
  maxPitch: 0.4,
  maxRoll: 0.35,
  presenceThreshold: 0.45,
  desktopFps: 30,
  mobileFps: 15,
  smooth: 0.35
};
var FACE_TRACKING_QUALITY_PROFILES = {
  desktop: {
    id: "desktop",
    labelDe: "Desktop",
    fpsCap: DEFAULT_FACE_TRACKING_LIMITS.desktopFps,
    enableHeadPose: true,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true
  },
  mobile: {
    id: "mobile",
    labelDe: "Mobile",
    fpsCap: DEFAULT_FACE_TRACKING_LIMITS.mobileFps,
    enableHeadPose: false,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: false
  }
};

// src/domains/character/avatar/meshy-avatar-job.ts
var MESHY_AVATAR_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

// src/domains/character/avatar/generation/meshy-adapter.ts
var MESHY_BASE_SETTINGS = {
  outputFormat: "glb",
  topology: "triangle"
};
var MESHY_PRESET_FAST = {
  id: "fast",
  labelDe: "Schnell",
  descriptionDe: "Vorschau & Iteration \u2014 g\xFCnstiger, schnellere Feedback-Schleife.",
  version: 1,
  providerId: "meshy",
  settings: {
    ...MESHY_BASE_SETTINGS,
    modelId: "latest",
    geometryQuality: "standard",
    textureQuality: "2k",
    pose: "a-pose",
    imageEnhancement: false,
    pbr: true,
    initialRemesh: true,
    targetPolycount: 4e4,
    keepMaster: false,
    runtimePolycount: 4e4
  }
};
var MESHY_PRESET_RECOMMENDED = {
  id: "recommended",
  labelDe: "Empfohlen",
  descriptionDe: "Beste Balance f\xFCr SagaTree-Hauptcharaktere: High-Detail-Master, danach Runtime-Optimize.",
  version: 1,
  providerId: "meshy",
  settings: {
    ...MESHY_BASE_SETTINGS,
    modelId: "latest",
    geometryQuality: "high",
    textureQuality: "4k",
    pose: "a-pose",
    imageEnhancement: false,
    pbr: true,
    initialRemesh: false,
    targetPolycount: 5e4,
    keepMaster: true,
    runtimePolycount: 5e4
  }
};
var MESHY_PRESET_MAXIMUM = {
  id: "maximum",
  labelDe: "Maximale Qualit\xE4t",
  descriptionDe: "Beste aktuell verf\xFCgbare Meshy-Qualit\xE4t (kann sich mit neuen Modellen \xE4ndern).",
  version: 1,
  providerId: "meshy",
  settings: {
    ...MESHY_BASE_SETTINGS,
    modelId: "latest",
    geometryQuality: "maximum",
    textureQuality: "4k",
    pose: "a-pose",
    imageEnhancement: false,
    pbr: true,
    initialRemesh: false,
    targetPolycount: 5e4,
    keepMaster: true,
    runtimePolycount: 5e4,
    providerExtras: { ultra_mode: true }
  }
};

// src/domains/character/avatar/body-family-variant-resolver-v1.ts
var BODY_FAMILY_VARIANT_RESOLVER_VERSION = "SagaTreeBodyFamilyVariantResolverV1";
function mapFitStatus(fit) {
  if (fit.status === "missing-variant") return "missing-variant";
  if (fit.status === "needs-review") return "needs-review";
  if (fit.status === "incompatible") return "incompatible";
  return "ready";
}
function resolveBodyFamilyWearableVariant(input) {
  if (!isStarterWearableId(input.wearableId)) {
    return {
      contractVersion: BODY_FAMILY_VARIANT_RESOLVER_VERSION,
      status: "unknown-wearable",
      messageDe: "Unbekanntes Wearable \u2014 kein Family-Fit.",
      wearableId: null,
      bodyFamily: null,
      assetPath: null,
      assetVersion: null,
      fitStatus: null,
      hideRegions: [],
      bodyMaskRegions: []
    };
  }
  if (!isCanonicalBodyFamilyId(input.bodyFamily)) {
    return {
      contractVersion: BODY_FAMILY_VARIANT_RESOLVER_VERSION,
      status: "unknown-family",
      messageDe: "Body Family unbekannt oder custom \u2014 kein Starter-Family-Fit (fail-closed).",
      wearableId: input.wearableId,
      bodyFamily: null,
      assetPath: null,
      assetVersion: null,
      fitStatus: null,
      hideRegions: [],
      bodyMaskRegions: []
    };
  }
  const fit = resolveStarterWearableFit({
    wearableId: input.wearableId,
    bodyFamily: input.bodyFamily,
    morph: input.morph
  });
  const status = mapFitStatus(fit);
  if (status !== "ready" || !fit.variant) {
    return {
      contractVersion: BODY_FAMILY_VARIANT_RESOLVER_VERSION,
      status,
      messageDe: fit.messageDe,
      wearableId: input.wearableId,
      bodyFamily: input.bodyFamily,
      assetPath: null,
      assetVersion: null,
      fitStatus: fit.fitStatus,
      hideRegions: fit.hideRule.hideRegions,
      bodyMaskRegions: fit.hideRule.bodyMaskRegions
    };
  }
  return {
    contractVersion: BODY_FAMILY_VARIANT_RESOLVER_VERSION,
    status: "ready",
    messageDe: null,
    wearableId: input.wearableId,
    bodyFamily: input.bodyFamily,
    assetPath: fit.variant.assetPath,
    assetVersion: fit.variant.assetVersion,
    fitStatus: "ready",
    hideRegions: fit.hideRule.hideRegions,
    bodyMaskRegions: fit.hideRule.bodyMaskRegions
  };
}
function isBodyFamilyVariantReady(result) {
  return result.status === "ready" && result.assetPath !== null;
}

// src/domains/character/avatar/skinned-wearable-plan.ts
var SKINNED_WEARABLE_PLAN_VERSION = "SagaTreeSkinnedWearablePlanV1";
function mapFitToSkinnedUiStatus(status, fitStatus) {
  if (status === "ready" && (fitStatus === void 0 || fitStatus === "ready")) return "passt";
  if (status === "needs-review" || fitStatus === "needs-review") return "muss gepr\xFCft werden";
  return "nicht kompatibel";
}
function extractStarterWearableIdFromAssetKey(assetKey) {
  if (assetKey.startsWith("wearable:")) {
    return assetKey.slice("wearable:".length).split(":")[0] ?? null;
  }
  const known = [
    "underwear",
    "basic-shirt",
    "basic-pants",
    "basic-boots",
    "basic-robe",
    "leather-armor"
  ];
  if (known.includes(assetKey)) return assetKey;
  return null;
}
function planSkinnedWearableAttaches(input) {
  const canSkin = input.capabilityFlags.includes("skinned-wearable-ready");
  const keep = /* @__PURE__ */ new Set();
  const attach = [];
  const bodyFamily = input.bodyFamily ?? null;
  for (const visual of input.visuals) {
    if (visual.attachment !== "skinned") continue;
    if (!visual.assetKey) continue;
    const uiStatus = mapFitToSkinnedUiStatus(visual.status, visual.fitStatus);
    if (!canSkin || visual.status !== "ready" || uiStatus !== "passt") {
      continue;
    }
    const wearableId = extractStarterWearableIdFromAssetKey(visual.assetKey);
    let familyResolveStatus = null;
    let familyAssetPath = null;
    let hideRegions = visual.hideRegions;
    let bodyMaskRegions = [...visual.hideRegions];
    if (wearableId && bodyFamily) {
      const resolved = resolveBodyFamilyWearableVariant({
        wearableId,
        bodyFamily
      });
      familyResolveStatus = resolved.status;
      if (!isBodyFamilyVariantReady(resolved)) {
        continue;
      }
      familyAssetPath = resolved.assetPath;
      hideRegions = resolved.hideRegions;
      bodyMaskRegions = resolved.bodyMaskRegions;
    }
    keep.add(visual.instanceId);
    attach.push({
      instanceId: visual.instanceId,
      assetKey: visual.assetKey,
      hideRegions,
      bodyMaskRegions,
      replaceSocket: visual.replaceSocket,
      generation: input.generation,
      uiStatus,
      bodyFamily,
      familyResolveStatus,
      familyAssetPath
    });
  }
  const previous = input.previousInstanceIds ?? [];
  return {
    contractVersion: SKINNED_WEARABLE_PLAN_VERSION,
    attach,
    detachInstanceIds: previous.filter((id) => !keep.has(id))
  };
}

// src/domains/character/avatar/body-region-mask-v1.ts
var BODY_REGION_MASK_CONTRACT_VERSION = "SagaTreeBodyRegionMaskV1";
function isRegion(value) {
  return EQUIPMENT_HIDE_REGIONS.includes(value);
}
function normalizeRegions(regions) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const raw of regions) {
    if (raw === "none" || !isRegion(raw) || seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
  }
  return out;
}
var BodyRegionMaskRegistry = class {
  counts = /* @__PURE__ */ new Map();
  snapshot() {
    const counts = {};
    for (const [k, v] of this.counts) {
      if (v > 0) counts[k] = v;
    }
    return {
      contractVersion: BODY_REGION_MASK_CONTRACT_VERSION,
      counts
    };
  }
  /** Apply overlay for one wearer; returns visibility deltas. */
  apply(regions) {
    const newlyHidden = [];
    for (const region of normalizeRegions(regions)) {
      const prev = this.counts.get(region) ?? 0;
      this.counts.set(region, prev + 1);
      if (prev === 0) newlyHidden.push(region);
    }
    return { newlyHidden, newlyRestored: [] };
  }
  /** Release overlay for one wearer; restore only when count hits 0. */
  release(regions) {
    const newlyRestored = [];
    for (const region of normalizeRegions(regions)) {
      const prev = this.counts.get(region) ?? 0;
      if (prev <= 0) continue;
      const next = prev - 1;
      if (next === 0) {
        this.counts.delete(region);
        newlyRestored.push(region);
      } else {
        this.counts.set(region, next);
      }
    }
    return { newlyHidden: [], newlyRestored };
  }
  clear() {
    const newlyRestored = [...this.counts.keys()];
    this.counts.clear();
    return { newlyHidden: [], newlyRestored };
  }
  isHidden(region) {
    return (this.counts.get(region) ?? 0) > 0;
  }
};

// src/domains/character/avatar/piercing-contract.ts
var EAR_PIERCING_SLOT_IDS = [
  "ear_lobe",
  "ear_helix",
  "ear_tragus",
  "ear_conch",
  "ear_industrial"
];
var FACE_PIERCING_SLOT_IDS = [
  "nose_nostril",
  "nose_septum",
  "eyebrow",
  "lip_labret",
  "lip_side",
  "lip_snakebites",
  "nose_bridge"
];
var PIERCING_SLOT_IDS = [
  ...EAR_PIERCING_SLOT_IDS,
  ...FACE_PIERCING_SLOT_IDS
];

// src/domains/character/avatar/creator-style-contract.ts
var ALLOWED_FACE_MORPH_KEY_MAP = {
  faceWidth: true,
  faceLength: true,
  jawWidth: true,
  chin: true,
  cheekbones: true,
  noseWidth: true,
  noseLength: true,
  eyeSize: true,
  eyeSpacing: true,
  eyeAngle: true,
  mouthWidth: true,
  lipFullness: true,
  earSize: true,
  headDepth: true,
  foreheadHeight: true,
  foreheadSlope: true,
  browHeight: true,
  browAngle: true,
  eyeDepth: true,
  eyeHeight: true,
  upperEyelid: true,
  eyeShape: true,
  noseBridge: true,
  noseHump: true,
  noseTipAngle: true,
  noseTipDepth: true,
  nostrilWidth: true,
  upperLipSize: true,
  lowerLipSize: true,
  mouthHeight: true,
  mouthCorners: true,
  mouthDepth: true,
  cheekFullness: true,
  jawHeight: true,
  chinPrognathism: true,
  earPoint: true,
  earFlare: true,
  earHeight: true,
  earLobe: true
};
var ALLOWED_FACE_MORPH_KEYS = Object.keys(ALLOWED_FACE_MORPH_KEY_MAP);

// src/domains/character/use-cases/avatar-presets.ts
var DEFAULT_HAIR_COLOR = "#000000";
var DEFAULT_SKIN_TONE = "#F5E6D3";
var neutralPreset = {
  id: "humanoid-neutral",
  baseBody: "humanoid-medium",
  head: "neutral-soft",
  ears: "round",
  hair: "short",
  clothing: "none",
  skinTone: DEFAULT_SKIN_TONE,
  hairColor: DEFAULT_HAIR_COLOR,
  bodySize: 50,
  height: 50
};
var avatarRacePresets = {
  human: {
    ...neutralPreset,
    id: "fantasy-human",
    head: "human-balanced"
  },
  elf: {
    ...neutralPreset,
    id: "fantasy-elf",
    baseBody: "humanoid-tall",
    head: "elf-angular",
    ears: "elf-long",
    hair: "long",
    clothing: "robe",
    skinTone: "#E7C8B1",
    bodySize: 42,
    height: 62
  },
  dwarf: {
    ...neutralPreset,
    id: "fantasy-dwarf",
    baseBody: "humanoid-heavy",
    head: "dwarf-broad",
    ears: "round",
    hair: "braided",
    clothing: "armor",
    hairColor: "#4A2A1C",
    bodySize: 74,
    height: 32
  },
  halfling: {
    ...neutralPreset,
    id: "fantasy-halfling",
    baseBody: "humanoid-short",
    head: "halfling-soft",
    hair: "wild",
    clothing: "leather",
    bodySize: 38,
    height: 26
  },
  orc: {
    ...neutralPreset,
    id: "fantasy-orc",
    baseBody: "humanoid-heavy",
    head: "orc-heavy",
    ears: "orc-pointed",
    hair: "wild",
    clothing: "armor",
    skinTone: "#78966A",
    hairColor: "#211F1C",
    bodySize: 82,
    height: 68
  },
  cyborg: {
    ...neutralPreset,
    id: "scifi-cyborg",
    head: "cyborg-angular",
    ears: "synthetic",
    hair: "short",
    clothing: "armor",
    accessory: "optic-implant",
    skinTone: "#C7C7C7",
    hairColor: "#20242A",
    bodySize: 58,
    height: 56
  },
  alien: {
    ...neutralPreset,
    id: "scifi-alien",
    baseBody: "humanoid-tall",
    head: "alien-oval",
    ears: "none",
    hair: "bald",
    clothing: "robe",
    skinTone: "#86C7B5",
    hairColor: "#213438",
    bodySize: 36,
    height: 72
  }
};
function isLoopbackHostname(hostname) {
  const host = hostname.trim().toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}
function normalizeSafeUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) return void 0;
  if (trimmed.startsWith("/") && !/^\/[\/\\]/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "https:") return url.toString();
    if (url.protocol === "http:" && isLoopbackHostname(url.hostname)) {
      return url.toString();
    }
    return void 0;
  } catch {
    return void 0;
  }
}

// src/infrastructure/character/avatar/face-mapping-base-face-capture-visibility.ts
function beginFaceMappingBaseFaceCaptureVisibility(params) {
  const saved = [];
  const seen = /* @__PURE__ */ new Set();
  const remember = (object) => {
    if (seen.has(object)) return;
    seen.add(object);
    saved.push({ object, visible: object.visible });
  };
  for (const object of params.hide) {
    remember(object);
    object.visible = false;
  }
  for (const object of params.reveal) {
    remember(object);
    object.visible = true;
  }
  return () => {
    for (let i = saved.length - 1; i >= 0; i -= 1) {
      const entry = saved[i];
      if (!entry) continue;
      entry.object.visible = entry.visible;
    }
  };
}

// src/infrastructure/character/avatar/avatar-skinned-wearable-runtime.ts
var MAX_CACHED = 6;
function disposeObject3DGpuResources(root) {
  const geometries = /* @__PURE__ */ new Set();
  const materials = /* @__PURE__ */ new Set();
  const textures = /* @__PURE__ */ new Set();
  const skeletons = /* @__PURE__ */ new Set();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      skeletons.add(obj.skeleton);
    }
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        materials.add(mat);
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    }
  });
  for (const skel of skeletons) skel.dispose();
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}
function disposeCloneSkeletonsOnly(root) {
  const skeletons = /* @__PURE__ */ new Set();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) skeletons.add(obj.skeleton);
  });
  for (const skel of skeletons) skel.dispose();
}
var AvatarSkinnedWearableRuntime = class {
  group = new THREE.Group();
  loader = new GLTFLoader();
  attached = /* @__PURE__ */ new Map();
  cache = /* @__PURE__ */ new Map();
  loadTokens = /* @__PURE__ */ new Map();
  regionMask = new BodyRegionMaskRegistry();
  generation = 0;
  avatarRoot = null;
  analysis = null;
  bodyFamily = null;
  resolveUrl;
  disposed = false;
  constructor(resolveUrl = () => null) {
    this.group.name = "saga-skinned-wearables";
    this.resolveUrl = resolveUrl;
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }
  getGroup() {
    return this.group;
  }
  /**
   * Temporarily hide attached skinned wearables and reveal masked base regions for MediaPipe capture.
   * Returns restore() — call in finally. Does not mutate visuals/traits/inventory.
   */
  beginFaceMappingBaseFaceCapture() {
    const hide = [this.group];
    for (const entry of this.attached.values()) {
      hide.push(entry.root);
    }
    const reveal = this.collectMaskedBaseSurfacesForCapture();
    return beginFaceMappingBaseFaceCaptureVisibility({ hide, reveal });
  }
  /**
   * Test seam (#421): register a synthetic skinned root + region mask without GLTF load.
   * Production Auto Mapping never calls this.
   */
  attachSyntheticForFaceMappingCaptureTest(params) {
    this.detach(params.instanceId);
    this.applyMask(params.maskRegions);
    this.attached.set(params.instanceId, {
      instanceId: params.instanceId,
      cacheKey: "__synthetic__",
      root: params.root,
      maskRegions: params.maskRegions,
      generation: this.generation
    });
  }
  setUrlResolver(resolveUrl) {
    this.resolveUrl = resolveUrl;
  }
  setBodyFamily(bodyFamily) {
    this.bodyFamily = bodyFamily;
  }
  getRegionMaskSnapshot() {
    return this.regionMask.snapshot();
  }
  bindAvatar(root, analysis) {
    this.generation += 1;
    this.loadTokens.clear();
    this.clearAll();
    this.avatarRoot = root;
    this.analysis = analysis;
    if (root) root.add(this.group);
  }
  async applyVisuals(visuals) {
    if (this.disposed) return;
    this.generation += 1;
    const generation = this.generation;
    const flags = this.analysis?.capabilities.flags ?? [];
    const plan = planSkinnedWearableAttaches({
      visuals,
      capabilityFlags: flags,
      previousInstanceIds: [...this.attached.keys()],
      generation,
      bodyFamily: this.bodyFamily
    });
    for (const id of plan.detachInstanceIds) this.detach(id);
    await Promise.all(plan.attach.map((op) => this.attachOp(op, generation)));
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.loadTokens.clear();
    this.clearAll();
    for (const template of this.cache.values()) disposeObject3DGpuResources(template);
    this.cache.clear();
    this.group.removeFromParent();
  }
  async attachOp(op, generation) {
    if (this.disposed || generation !== this.generation) return;
    const hasModelKey = Boolean(parseItemModel3dAssetKey(op.assetKey));
    const hasFamilyPath = Boolean(op.familyAssetPath);
    if (!hasModelKey && !hasFamilyPath || !this.avatarRoot) return;
    const token = (this.loadTokens.get(op.instanceId) ?? 0) + 1;
    this.loadTokens.set(op.instanceId, token);
    const cacheKey = op.familyAssetPath ? `family:${op.familyAssetPath}` : op.assetKey;
    let template = this.cache.get(cacheKey);
    if (template) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, template);
    } else {
      const url = await this.resolveUrl(
        op.familyAssetPath ? `wearable-path:${op.familyAssetPath}` : op.assetKey
      );
      if (this.disposed || generation !== this.generation || this.loadTokens.get(op.instanceId) !== token) {
        return;
      }
      const safe = url ? normalizeSafeUrl(url) : void 0;
      if (!safe) return;
      try {
        const gltf = await this.loader.loadAsync(safe);
        if (this.disposed || generation !== this.generation || this.loadTokens.get(op.instanceId) !== token) {
          disposeObject3DGpuResources(gltf.scene);
          return;
        }
        let hasSkin = false;
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.SkinnedMesh) hasSkin = true;
        });
        if (!hasSkin) {
          disposeObject3DGpuResources(gltf.scene);
          return;
        }
        template = gltf.scene;
        this.cache.set(cacheKey, template);
        if (this.cache.size > MAX_CACHED) {
          const liveKeys = /* @__PURE__ */ new Set();
          for (const entry of this.attached.values()) liveKeys.add(entry.cacheKey);
          for (const [key, val] of [...this.cache.entries()]) {
            if (this.cache.size <= MAX_CACHED) break;
            if (key === cacheKey || liveKeys.has(key)) continue;
            this.cache.delete(key);
            disposeObject3DGpuResources(val);
          }
        }
      } catch {
        return;
      }
    }
    if (this.disposed || generation !== this.generation || this.loadTokens.get(op.instanceId) !== token) {
      return;
    }
    this.detach(op.instanceId);
    const clone2 = SkeletonUtils.clone(template);
    clone2.name = `skinned-${op.instanceId}`;
    const rebound = this.rebindToAvatarSkeleton(clone2);
    if (!rebound) {
      disposeCloneSkeletonsOnly(clone2);
      return;
    }
    this.avatarRoot.add(clone2);
    this.applyMask(op.bodyMaskRegions.length > 0 ? op.bodyMaskRegions : op.hideRegions);
    this.attached.set(op.instanceId, {
      instanceId: op.instanceId,
      cacheKey,
      root: clone2,
      maskRegions: op.bodyMaskRegions.length > 0 ? op.bodyMaskRegions : op.hideRegions,
      generation
    });
  }
  /**
   * Rebind wearable SkinnedMeshes onto the avatar host skeleton by bone name.
   * Returns false when host skeleton or required bones are missing.
   */
  rebindToAvatarSkeleton(wearableRoot) {
    if (!this.avatarRoot) return false;
    const hostSkeleton = this.findHostSkeleton(this.avatarRoot);
    if (!hostSkeleton) return false;
    const hostByName = /* @__PURE__ */ new Map();
    for (const bone of hostSkeleton.bones) {
      hostByName.set(bone.name, bone);
    }
    const mapped = this.analysis?.rig.bones ?? {};
    for (const sourceName of Object.values(mapped)) {
      if (!sourceName || hostByName.has(sourceName)) continue;
      this.avatarRoot.traverse((obj) => {
        if (obj instanceof THREE.Bone && obj.name === sourceName) {
          hostByName.set(sourceName, obj);
        }
      });
    }
    let reboundAny = false;
    let failed = false;
    wearableRoot.traverse((obj) => {
      if (!(obj instanceof THREE.SkinnedMesh)) return;
      const nextBones = [];
      for (const bone of obj.skeleton.bones) {
        const hostBone = hostByName.get(bone.name);
        if (!hostBone) {
          failed = true;
          return;
        }
        nextBones.push(hostBone);
      }
      const skeleton = new THREE.Skeleton(nextBones, obj.skeleton.boneInverses.slice());
      obj.bind(skeleton, obj.bindMatrix);
      obj.skeleton = skeleton;
      reboundAny = true;
    });
    return reboundAny && !failed;
  }
  findHostSkeleton(root) {
    let found = null;
    root.traverse((obj) => {
      if (found) return;
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton?.bones?.length) {
        found = obj.skeleton;
      }
    });
    return found;
  }
  /** Base meshes currently hidden by active body-region masks (for capture reveal). */
  collectMaskedBaseSurfacesForCapture() {
    if (!this.avatarRoot) return [];
    const counts = this.regionMask.snapshot().counts;
    const wanted = new Set(
      Object.entries(counts).filter(([, count]) => (count ?? 0) > 0).map(([region]) => region.toLowerCase())
    );
    if (wanted.size === 0) return [];
    const out = [];
    this.avatarRoot.traverse((obj) => {
      if (obj === this.group || obj.parent === this.group) return;
      if (obj.name.startsWith("skinned-") || obj.name === "saga-skinned-wearables") return;
      if (obj.name.startsWith("rigid-") || obj.name === "saga-rigid-equipment") return;
      if (obj.name.startsWith("cc03-") || obj.parent?.name?.startsWith("cc03-")) return;
      const tagged = typeof obj.userData.sdBodyRegion === "string" ? String(obj.userData.sdBodyRegion).toLowerCase() : null;
      const name = obj.name.toLowerCase();
      const match = tagged && wanted.has(tagged) || [...wanted].some((h) => h !== "none" && name.includes(h));
      if (!match) return;
      out.push(obj);
    });
    return out;
  }
  applyMask(regions) {
    const delta = this.regionMask.apply(regions);
    this.setRegionVisibility(delta.newlyHidden, false);
  }
  releaseMask(regions) {
    const delta = this.regionMask.release(regions);
    this.setRegionVisibility(delta.newlyRestored, true);
  }
  /**
   * Apply visibility by V2 region contract: prefer userData.sdBodyRegion,
   * fallback to name substring (legacy meshes without region tags).
   */
  setRegionVisibility(regions, visible) {
    if (!this.avatarRoot || regions.length === 0) return;
    const wanted = new Set(regions.map((r) => r.toLowerCase()));
    this.avatarRoot.traverse((obj) => {
      if (obj === this.group || obj.parent === this.group) return;
      if (obj.name.startsWith("skinned-") || obj.name === "saga-skinned-wearables") return;
      const tagged = typeof obj.userData.sdBodyRegion === "string" ? String(obj.userData.sdBodyRegion).toLowerCase() : null;
      const name = obj.name.toLowerCase();
      const match = tagged && wanted.has(tagged) || [...wanted].some((h) => h !== "none" && name.includes(h));
      if (!match) return;
      obj.visible = visible;
    });
  }
  detach(instanceId) {
    const entry = this.attached.get(instanceId);
    if (!entry) return;
    this.releaseMask(entry.maskRegions);
    entry.root.removeFromParent();
    disposeCloneSkeletonsOnly(entry.root);
    this.attached.delete(instanceId);
  }
  clearAll() {
    for (const id of [...this.attached.keys()]) this.detach(id);
    const leftover = this.regionMask.clear();
    this.setRegionVisibility(leftover.newlyRestored, true);
  }
};
export {
  AvatarSkinnedWearableRuntime
};
