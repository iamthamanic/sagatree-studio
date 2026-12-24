/**
 * Locale dictionary registry — flattens namespaces into typed dotted keys (I18N-01).
 * Location: src/lib/i18n/locales/index.ts
 */
import type { Locale } from '../types';
import { commonDe } from './de/common';
import { aibertoDe } from './de/aiberto';
import { commonEn } from './en/common';
import { aibertoEn } from './en/aiberto';

type PrefixKeys<Prefix extends string, Dict extends Record<string, string>> = {
  readonly [K in keyof Dict & string as `${Prefix}.${K}`]: string;
};

function prefixNamespace<Prefix extends string, Dict extends Record<string, string>>(
  prefix: Prefix,
  dict: Dict,
): PrefixKeys<Prefix, Dict> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(dict)) {
    out[`${prefix}.${key}`] = value;
  }
  return out as PrefixKeys<Prefix, Dict>;
}

const DE_MESSAGES = Object.freeze({
  ...prefixNamespace('common', commonDe),
  ...prefixNamespace('aiberto', aibertoDe),
} as const);

export type TranslationKey = keyof typeof DE_MESSAGES;

const EN_MESSAGES = Object.freeze({
  ...prefixNamespace('common', commonEn),
  ...prefixNamespace('aiberto', aibertoEn),
} as const satisfies Record<TranslationKey, string>);

export const MESSAGES: Readonly<Record<Locale, Readonly<Record<TranslationKey, string>>>> =
  Object.freeze({
    de: DE_MESSAGES,
    en: EN_MESSAGES,
  });

export const NAMESPACE_KEYS = Object.freeze({
  de: {
    common: Object.keys(commonDe),
    aiberto: Object.keys(aibertoDe),
  },
  en: {
    common: Object.keys(commonEn),
    aiberto: Object.keys(aibertoEn),
  },
} as const satisfies Record<Locale, { readonly common: readonly string[]; readonly aiberto: readonly string[] }>);
