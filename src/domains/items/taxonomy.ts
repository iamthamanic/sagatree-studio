/**
 * Item taxonomy registries — setting/tech/context/capability/role/provenance
 * vocabularies for ItemDefinition metadata (#134).
 * Location: src/domains/items/taxonomy.ts
 *
 * Domain-pure: no React, no Supabase, no UI imports.
 */

/** Semantic item kind — independent of InventoryItemType inventory behavior. */
export const ITEM_KIND_KEYS = [
  'weapon',
  'armor',
  'shield',
  'tool',
  'device',
  'consumable',
  'container',
  'document',
  'currency',
  'key',
  'food',
  'medical',
  'clothing',
  'resource',
  'sport',
  'entertainment',
  'misc',
] as const;

export type ItemKindKey = (typeof ITEM_KIND_KEYS)[number];

export const ITEM_SETTING_TAGS = ['fantasy', 'sci-fi', 'contemporary'] as const;

export type ItemSettingTag = (typeof ITEM_SETTING_TAGS)[number];

export const ITEM_TECH_LEVELS = [
  'primitive',
  'medieval',
  'industrial',
  'modern',
  'near-future',
  'advanced',
] as const;

export type ItemTechLevel = (typeof ITEM_TECH_LEVELS)[number];

export const ITEM_CONTEXTS = [
  'combat',
  'exploration',
  'survival',
  'medical',
  'social',
  'domestic',
  'office',
  'sports',
  'science',
  'engineering',
  'travel',
  'entertainment',
  'urban',
] as const;

export type ItemContext = (typeof ITEM_CONTEXTS)[number];

export const ITEM_CAPABILITIES = [
  'attack',
  'defend',
  'heal',
  'communicate',
  'navigate',
  'illuminate',
  'repair',
  'scan',
  'record',
  'access',
  'carry',
  'consume',
  'trade',
  'unlock',
  'disguise',
  'entertain',
  'research',
  'survive',
] as const;

export type ItemCapability = (typeof ITEM_CAPABILITIES)[number];

export const ITEM_ROLES = [
  'ordinary',
  'valuable',
  'quest',
  'evidence',
  'contraband',
  'key-item',
  'personal',
  'collectible',
] as const;

export type ItemRole = (typeof ITEM_ROLES)[number];

/** Provenance of a definition — not a marketplace source. */
export const ITEM_ORIGINS = [
  'core-archetype',
  'builtin-standard',
  'personal',
  'world',
] as const;

export type ItemOrigin = (typeof ITEM_ORIGINS)[number];

/** 8 base interaction profiles describing how a character physically handles an item. */
export const ITEM_INTERACTION_KINDS = [
  'wear_passive',
  'grip_1h',
  'grip_2h',
  'hold_light',
  'consume',
  'use_handheld',
  'use_console',
  'throw_place',
] as const;

export type ItemInteractionKind = (typeof ITEM_INTERACTION_KINDS)[number];

/** 13-slot wearable / carry taxonomy for Library & Workbench filtering (additive, independent of legacy EquipmentSlot). */
export const ITEM_WEARABLE_SLOTS = [
  'head',
  'torsoInner',
  'torsoOuter',
  'hands',
  'belt',
  'legs',
  'feet',
  'back',
  'mainHand',
  'offHand',
  'accessory1',
  'accessory2',
  'special',
] as const;

export type ItemWearableSlot = (typeof ITEM_WEARABLE_SLOTS)[number];

/** Color zones supported by the Solavis tintable material shader. */
export const ITEM_DYE_ZONES = ['primary', 'secondary', 'metal'] as const;

export type ItemDyeZone = (typeof ITEM_DYE_ZONES)[number];

const KIND_KEY_SET: ReadonlySet<string> = new Set(ITEM_KIND_KEYS);
const SETTING_TAG_SET: ReadonlySet<string> = new Set(ITEM_SETTING_TAGS);
const TECH_LEVEL_SET: ReadonlySet<string> = new Set(ITEM_TECH_LEVELS);
const CONTEXT_SET: ReadonlySet<string> = new Set(ITEM_CONTEXTS);
const CAPABILITY_SET: ReadonlySet<string> = new Set(ITEM_CAPABILITIES);
const ROLE_SET: ReadonlySet<string> = new Set(ITEM_ROLES);
const ORIGIN_SET: ReadonlySet<string> = new Set(ITEM_ORIGINS);
const INTERACTION_KIND_SET: ReadonlySet<string> = new Set(ITEM_INTERACTION_KINDS);
const WEARABLE_SLOT_SET: ReadonlySet<string> = new Set(ITEM_WEARABLE_SLOTS);
const DYE_ZONE_SET: ReadonlySet<string> = new Set(ITEM_DYE_ZONES);

export function isItemKindKey(value: unknown): value is ItemKindKey {
  return typeof value === 'string' && KIND_KEY_SET.has(value);
}

export function isItemSettingTag(value: unknown): value is ItemSettingTag {
  return typeof value === 'string' && SETTING_TAG_SET.has(value);
}

export function isItemTechLevel(value: unknown): value is ItemTechLevel {
  return typeof value === 'string' && TECH_LEVEL_SET.has(value);
}

export function isItemContext(value: unknown): value is ItemContext {
  return typeof value === 'string' && CONTEXT_SET.has(value);
}

export function isItemCapability(value: unknown): value is ItemCapability {
  return typeof value === 'string' && CAPABILITY_SET.has(value);
}

export function isItemRole(value: unknown): value is ItemRole {
  return typeof value === 'string' && ROLE_SET.has(value);
}

export function isItemOrigin(value: unknown): value is ItemOrigin {
  return typeof value === 'string' && ORIGIN_SET.has(value);
}

export function isItemInteractionKind(value: unknown): value is ItemInteractionKind {
  return typeof value === 'string' && INTERACTION_KIND_SET.has(value);
}

export function isItemWearableSlot(value: unknown): value is ItemWearableSlot {
  return typeof value === 'string' && WEARABLE_SLOT_SET.has(value);
}

export function isItemDyeZone(value: unknown): value is ItemDyeZone {
  return typeof value === 'string' && DYE_ZONE_SET.has(value);
}
