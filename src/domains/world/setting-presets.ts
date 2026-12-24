/**
 * World-agnostic setting & cultural naming metadata presets (LORE-01).
 * Pure domain module — no React, no HTTP, no DB imports.
 * Location: src/domains/world/setting-presets.ts
 */

export const WORLD_SETTING_GENRES = [
  'fantasy',
  'sci-fi',
  'cyberpunk',
  'horror',
  'historical',
  'custom',
] as const;

export type WorldSettingGenre = (typeof WORLD_SETTING_GENRES)[number];

export const WORLD_NAMING_STYLE_TAGS = [
  'nordic',
  'mediterranean',
  'oriental',
  'slavic',
  'elvish',
  'orcish',
  'cyber-street',
  'corpo',
  'alien',
  'neutral',
] as const;

export type WorldNamingStyleTag = (typeof WORLD_NAMING_STYLE_TAGS)[number];

export type WorldSettingMetadata = {
  readonly settingGenre: WorldSettingGenre;
  readonly currencyLabel: string;
  readonly namingStyleTags: readonly WorldNamingStyleTag[];
};

export type WorldSettingPreset = WorldSettingMetadata & {
  readonly id: string;
  readonly labelDe: string;
  readonly labelEn: string;
};

const GENRE_DEFAULT_CURRENCY: Readonly<Record<WorldSettingGenre, string>> = {
  fantasy: 'Gold',
  'sci-fi': 'Credits',
  cyberpunk: 'Credits',
  horror: 'Mark',
  historical: 'Taler',
  custom: 'Münzen',
};

export const WORLD_SETTING_PRESETS: readonly WorldSettingPreset[] = [
  {
    id: 'fantasy',
    labelDe: 'Fantasy',
    labelEn: 'Fantasy',
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    namingStyleTags: ['nordic', 'elvish', 'mediterranean'],
  },
  {
    id: 'sci-fi',
    labelDe: 'Sci-Fi',
    labelEn: 'Sci-Fi',
    settingGenre: 'sci-fi',
    currencyLabel: 'Credits',
    namingStyleTags: ['alien', 'corpo', 'neutral'],
  },
  {
    id: 'cyberpunk',
    labelDe: 'Cyberpunk',
    labelEn: 'Cyberpunk',
    settingGenre: 'cyberpunk',
    currencyLabel: 'Credits',
    namingStyleTags: ['cyber-street', 'corpo'],
  },
  {
    id: 'horror',
    labelDe: 'Horror',
    labelEn: 'Horror',
    settingGenre: 'horror',
    currencyLabel: 'Mark',
    namingStyleTags: ['slavic', 'nordic', 'neutral'],
  },
  {
    id: 'historical',
    labelDe: 'Historisch',
    labelEn: 'Historical',
    settingGenre: 'historical',
    currencyLabel: 'Taler',
    namingStyleTags: ['mediterranean', 'slavic', 'oriental'],
  },
  {
    id: 'terra-cona',
    labelDe: 'Terra Cona',
    labelEn: 'Terra Cona',
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    namingStyleTags: ['mediterranean', 'nordic', 'oriental', 'orcish'],
  },
  {
    id: 'custom',
    labelDe: 'Eigenes Setting',
    labelEn: 'Custom Setting',
    settingGenre: 'custom',
    currencyLabel: 'Münzen',
    namingStyleTags: ['neutral'],
  },
] as const;

export function isWorldSettingGenre(value: unknown): value is WorldSettingGenre {
  return (
    typeof value === 'string' &&
    (WORLD_SETTING_GENRES as readonly string[]).includes(value)
  );
}

export function isWorldNamingStyleTag(value: unknown): value is WorldNamingStyleTag {
  return (
    typeof value === 'string' &&
    (WORLD_NAMING_STYLE_TAGS as readonly string[]).includes(value)
  );
}

export function defaultCurrencyForGenre(genre: WorldSettingGenre): string {
  return GENRE_DEFAULT_CURRENCY[genre] ?? 'Gold';
}

export function normalizeNamingStyleTags(input: unknown): readonly WorldNamingStyleTag[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<WorldNamingStyleTag>();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase();
    if (isWorldNamingStyleTag(normalized)) {
      seen.add(normalized);
    }
  }
  return [...seen];
}

export function normalizeWorldSettingMetadata(input: {
  readonly settingGenre?: unknown;
  readonly currencyLabel?: unknown;
  readonly namingStyleTags?: unknown;
}): WorldSettingMetadata {
  const rawGenre =
    typeof input.settingGenre === 'string' ? input.settingGenre.trim().toLowerCase() : '';
  const settingGenre: WorldSettingGenre = isWorldSettingGenre(rawGenre)
    ? rawGenre
    : 'fantasy';
  const rawCurrency =
    typeof input.currencyLabel === 'string' ? input.currencyLabel.trim() : '';
  const currencyLabel = rawCurrency
    ? rawCurrency.slice(0, 40)
    : defaultCurrencyForGenre(settingGenre);
  const namingStyleTags = normalizeNamingStyleTags(input.namingStyleTags);
  return {
    settingGenre,
    currencyLabel,
    namingStyleTags,
  };
}
