/**
 * i18n types — supported locales and parameter types for SagaTree i18n (I18N-01).
 * Location: src/lib/i18n/types.ts
 */

export const SUPPORTED_LOCALES = Object.freeze(['de', 'en'] as const);

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export type TranslationParams = Readonly<Record<string, string | number>>;
