/**
 * sagatree-native-pregen-portraits — Stable public portrait URLs for the 4 canonical Terra Cona heroes.
 * Location: src/domains/character/use-cases/sagatree-native-pregen-portraits.ts
 */

export const SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS = {
  'pregen.mystic': '/assets/avatars/thumbs/portraits/mira-kelisan.webp',
  'pregen.scout': '/assets/avatars/thumbs/portraits/oren-vandark.webp',
  'pregen.warrior': '/assets/avatars/thumbs/portraits/brenna-steelsong.webp',
  'pregen.diplomat': '/assets/avatars/thumbs/portraits/selino-drae.webp',
  'tc-ch-mira-kelisan': '/assets/avatars/thumbs/portraits/mira-kelisan.webp',
  'tc-ch-oren-vandark': '/assets/avatars/thumbs/portraits/oren-vandark.webp',
  'tc-ch-brenna-steelsong': '/assets/avatars/thumbs/portraits/brenna-steelsong.webp',
  'tc-ch-selino-drae': '/assets/avatars/thumbs/portraits/selino-drae.webp',
} as const;

export type SagatreeNativePregenId = keyof typeof SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS;

const PREGEN_ID_BY_DISPLAY_NAME: Readonly<Record<string, SagatreeNativePregenId>> = Object.freeze({
  'mira kelisan': 'tc-ch-mira-kelisan',
  'oren vandark': 'tc-ch-oren-vandark',
  'brenna steelsong': 'tc-ch-brenna-steelsong',
  'selino drae': 'tc-ch-selino-drae',
});

const PREGEN_ALIAS_IDS_BY_DISPLAY_NAME: Readonly<Record<string, readonly SagatreeNativePregenId[]>> =
  Object.freeze({
    'mira kelisan': ['tc-ch-mira-kelisan', 'pregen.mystic'],
    'oren vandark': ['tc-ch-oren-vandark', 'pregen.scout'],
    'brenna steelsong': ['tc-ch-brenna-steelsong', 'pregen.warrior'],
    'selino drae': ['tc-ch-selino-drae', 'pregen.diplomat'],
  });

export function isSagatreeNativePregenId(value: string): value is SagatreeNativePregenId {
  return Object.prototype.hasOwnProperty.call(SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS, value);
}

/** Resolve portrait path from attributes.nativeAssetId or nativeSourceId. */
export function sagatreeNativePregenPortraitUrl(pregenId: string): string | null {
  const key = pregenId.trim();
  if (!isSagatreeNativePregenId(key)) return null;
  return SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS[key];
}

/** Resolve native pregen id from canonical hero display name. */
export function sagatreeNativePregenIdByName(displayName: string): SagatreeNativePregenId | null {
  const key = displayName.trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(PREGEN_ID_BY_DISPLAY_NAME, key)) return null;
  return PREGEN_ID_BY_DISPLAY_NAME[key];
}

/** Resolve all native alias ids (`tc-ch-*` and legacy `pregen.*`) for a canonical hero name. */
export function sagatreeNativePregenAliasIdsByName(
  displayName: string,
): readonly SagatreeNativePregenId[] {
  const key = displayName.trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(PREGEN_ALIAS_IDS_BY_DISPLAY_NAME, key)) return [];
  return PREGEN_ALIAS_IDS_BY_DISPLAY_NAME[key];
}

/** Resolve portrait path from character display name (library/session fallback). */
export function sagatreeNativePregenPortraitUrlByName(displayName: string): string | null {
  const id = sagatreeNativePregenIdByName(displayName);
  return id ? SAGATREE_NATIVE_PREGEN_PORTRAIT_URLS[id] : null;
}

/** True when the display name matches one of the 4 canonical Terra Cona heroes. */
export function isSagatreeNativePregenName(displayName: string): boolean {
  return sagatreeNativePregenIdByName(displayName) != null;
}
