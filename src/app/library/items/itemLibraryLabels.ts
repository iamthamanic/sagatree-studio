/**
 * itemLibraryLabels — German copy for Library Items filters and meta chips (#138).
 * Location: src/app/library/items/itemLibraryLabels.ts
 */
import type {
  ItemContext,
  ItemDyeZone,
  ItemInteractionKind,
  ItemKindKey,
  ItemSettingTag,
  ItemWearableSlot,
  LibraryItemSource,
} from '../../../domains/items';

export const ITEM_KIND_LABELS: Record<ItemKindKey, string> = {
  weapon: 'Waffe',
  armor: 'Rüstung',
  shield: 'Schild',
  tool: 'Werkzeug',
  device: 'Gerät',
  consumable: 'Verbrauch',
  container: 'Behälter',
  document: 'Dokument',
  currency: 'Währung',
  key: 'Schlüssel',
  food: 'Nahrung',
  medical: 'Medizin',
  clothing: 'Kleidung',
  resource: 'Ressource',
  sport: 'Sport',
  entertainment: 'Unterhaltung',
  misc: 'Sonstiges',
};

export const ITEM_SETTING_LABELS: Record<ItemSettingTag, string> = {
  fantasy: 'Fantasy',
  'sci-fi': 'Sci-Fi',
  contemporary: 'Gegenwart',
};

export const ITEM_CONTEXT_LABELS: Record<ItemContext, string> = {
  combat: 'Kampf',
  exploration: 'Erkundung',
  survival: 'Überleben',
  medical: 'Medizin',
  social: 'Sozial',
  domestic: 'Haushalt',
  office: 'Büro',
  sports: 'Sport',
  science: 'Wissenschaft',
  engineering: 'Technik',
  travel: 'Reise',
  entertainment: 'Unterhaltung',
  urban: 'Urban',
};

export const ITEM_INTERACTION_LABELS: Record<ItemInteractionKind, string> = {
  wear_passive: 'Tragen (Passiv)',
  grip_1h: 'Greifen (1H)',
  grip_2h: 'Greifen (2H)',
  hold_light: 'Leuchten (Halten)',
  consume: 'Verbrauchen',
  use_handheld: 'Nutzen (Hand)',
  use_console: 'Bedienen (Konsole)',
  throw_place: 'Werfen / Platzieren',
};

export const ITEM_WEARABLE_SLOT_LABELS: Record<ItemWearableSlot, string> = {
  head: 'Kopf',
  torsoInner: 'Oberkörper innen',
  torsoOuter: 'Oberkörper außen',
  hands: 'Hände',
  belt: 'Gürtel / Hüfte',
  legs: 'Beine',
  feet: 'Füße',
  back: 'Rücken',
  mainHand: 'Haupthand',
  offHand: 'Nebenhand',
  accessory1: 'Accessoire 1',
  accessory2: 'Accessoire 2',
  special: 'Spezial',
};

export const ITEM_DYE_ZONE_LABELS: Record<ItemDyeZone, string> = {
  primary: 'Hauptfarbe',
  secondary: 'Nebenfarbe',
  metal: 'Metall',
};

export const LIBRARY_SOURCE_LABELS: Record<LibraryItemSource, string> = {
  core: 'Regel-Vorlage',
  standard: 'Standard',
  personal: 'Eigen',
  world: 'Welt',
};

export const ITEM_LIBRARY_VIEW_MODE_STORAGE_KEY = 'sagatree_library_items_view_mode';

/** @deprecated Prefer LibraryViewMode from useLibraryViewMode — kept for card props. */
export type ItemLibraryViewMode = 'list' | 'grid';
