/**
 * Pure i18n core helpers — React-free for Node self-tests & browser (I18N-01).
 * Location: src/lib/i18n/core.ts
 */
import { MESSAGES, type TranslationKey } from './locales';
import { SUPPORTED_LOCALES, type Locale, type TranslationParams } from './types';

export const LOCALE_STORAGE_KEY = 'sagatree-locale';
export const DEFAULT_LOCALE: Locale = 'de';

const MAX_LOCALE_INPUT_LENGTH = 32;

export function parseLocale(raw: unknown): Locale | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_LOCALE_INPUT_LENGTH) return null;
  const normalized = trimmed.toLowerCase();
  const base = normalized.split(/[-_]/)[0];
  if (!base) return null;
  return SUPPORTED_LOCALES.find((locale) => locale === base) ?? null;
}

export type DetectLocaleInput = {
  readonly storageValue?: string | null;
  readonly navigatorLanguage?: string | null;
  readonly navigatorLanguages?: readonly string[];
};

/**
 * Determine initial app locale:
 * 1. Explicit persisted value (`sagatree-locale`) if valid
 * 2. Browser preference (`navigator.language` / `navigator.languages`) matching `de` or `en`
 * 3. Default `de`
 */
export function detectInitialLocale(input: DetectLocaleInput = {}): Locale {
  const fromStorage = parseLocale(input.storageValue);
  if (fromStorage) return fromStorage;

  if (Array.isArray(input.navigatorLanguages)) {
    for (const lang of input.navigatorLanguages) {
      const matched = parseLocale(lang);
      if (matched) return matched;
    }
  }

  const fromNavigator = parseLocale(input.navigatorLanguage);
  if (fromNavigator) return fromNavigator;

  return DEFAULT_LOCALE;
}

/**
 * Read initial locale safely from browser globals (`localStorage` + `navigator`).
 */
export function readInitialBrowserLocale(): Locale {
  let storageValue: string | null = null;
  if (typeof window !== 'undefined') {
    try {
      storageValue = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      storageValue = null;
    }
  }
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  return detectInitialLocale({
    storageValue,
    navigatorLanguage: nav?.language ?? null,
    navigatorLanguages: nav?.languages ?? undefined,
  });
}

/**
 * Safe single-pass `{param}` interpolation. Missing parameters stay untouched.
 * Plain-text output contract: never pass `translate()` results into raw HTML sinks.
 */
export function interpolateMessage(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) return match;
    const value = params[name];
    if (typeof value !== 'string' && typeof value !== 'number') return match;
    return String(value);
  });
}

function getOwnMessage(
  dict: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(dict, key)) return undefined;
  const value = dict[key];
  return typeof value === 'string' ? value : undefined;
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const dict = Object.prototype.hasOwnProperty.call(MESSAGES, locale)
    ? MESSAGES[locale]
    : MESSAGES[DEFAULT_LOCALE];
  const template =
    getOwnMessage(dict, key) ?? getOwnMessage(MESSAGES[DEFAULT_LOCALE], key) ?? key;
  return interpolateMessage(template, params);
}

export function extractMessagePlaceholders(template: string): string[] {
  const matches = new Set<string>();
  const pattern = /\{([a-zA-Z0-9_.-]+)\}/g;
  for (const match of template.matchAll(pattern)) {
    if (match[1]) matches.add(match[1]);
  }
  return [...matches].sort();
}
