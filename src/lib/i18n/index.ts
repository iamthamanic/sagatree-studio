/**
 * i18n public barrel (I18N-01).
 * Location: src/lib/i18n/index.ts
 */
export { I18nProvider, useLocale, type I18nContextValue } from './I18nProvider';
export {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  detectInitialLocale,
  extractMessagePlaceholders,
  interpolateMessage,
  parseLocale,
  readInitialBrowserLocale,
  translate,
  type DetectLocaleInput,
} from './core';
export { MESSAGES, NAMESPACE_KEYS, type TranslationKey } from './locales';
export {
  SUPPORTED_LOCALES,
  type Locale,
  type TranslationParams,
} from './types';
