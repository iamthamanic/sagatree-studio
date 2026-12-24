/**
 * I18nProvider & useLocale — reactive app locale context (I18N-01).
 * Location: src/lib/i18n/I18nProvider.tsx
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  parseLocale,
  readInitialBrowserLocale,
  translate,
} from './core';
import type { TranslationKey } from './locales';
import { SUPPORTED_LOCALES, type Locale, type TranslationParams } from './types';

export type I18nContextValue = {
  readonly locale: Locale;
  readonly setLocale: (next: Locale) => void;
  readonly t: (key: TranslationKey, params?: TranslationParams) => string;
  readonly supportedLocales: readonly Locale[];
};

const I18nContext = createContext<I18nContextValue | null>(null);

function syncDocumentLang(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
}

export function I18nProvider({
  children,
  initialLocale,
}: {
  readonly children: ReactNode;
  readonly initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const parsedInitial = initialLocale !== undefined ? parseLocale(initialLocale) : null;
    return parsedInitial ?? readInitialBrowserLocale();
  });

  useEffect(() => {
    syncDocumentLang(locale);
  }, [locale]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      try {
        if (event.storageArea && event.storageArea !== window.localStorage) return;
      } catch {
        return;
      }
      if (event.key === null) {
        setLocaleState(readInitialBrowserLocale());
        return;
      }
      if (event.key !== LOCALE_STORAGE_KEY) return;
      if (event.newValue === null) {
        setLocaleState(readInitialBrowserLocale());
        return;
      }
      const parsed = parseLocale(event.newValue);
      if (parsed) setLocaleState(parsed);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    const safe = parseLocale(next);
    if (!safe) return;
    setLocaleState(safe);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, safe);
      } catch {
        // private mode / quota — ignore
      }
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      supportedLocales: SUPPORTED_LOCALES,
    }),
    [locale, setLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

const FALLBACK_VALUE: I18nContextValue = {
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, params) => translate(DEFAULT_LOCALE, key, params),
  supportedLocales: SUPPORTED_LOCALES,
};

export function useLocale(): I18nContextValue {
  return useContext(I18nContext) ?? FALLBACK_VALUE;
}
