#!/usr/bin/env node
/**
 * I18N-01 self-test — locale detection, interpolation, de/en key+placeholder parity, wiring.
 * Location: scripts/i18n-01-core-foundation.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'i18n-01-core-foundation');
mkdirSync(outdir, { recursive: true });

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

function check(condition, message) {
  if (!condition) fail(message);
}

const esbuild =
  [
    join(root, 'node_modules', '.bin', 'esbuild'),
    join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  ].find((p) => existsSync(p)) ?? null;
check(esbuild, 'esbuild available');

console.log('I18N-01: bundle core + locales…');
const bundleOut = join(outdir, 'i18n-core.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/lib/i18n/core.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + bundleOut,
  ],
  { stdio: 'inherit' },
);
const localesOut = join(outdir, 'i18n-locales.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/lib/i18n/locales/index.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + localesOut,
  ],
  { stdio: 'inherit' },
);

const core = await import(pathToFileURL(bundleOut).href);
const locales = await import(pathToFileURL(localesOut).href);

const {
  LOCALE_STORAGE_KEY,
  DEFAULT_LOCALE,
  parseLocale,
  detectInitialLocale,
  interpolateMessage,
  translate,
  extractMessagePlaceholders,
} = core;
const { MESSAGES, NAMESPACE_KEYS } = locales;

console.log('I18N-01: key & placeholder parity (de vs en)…');
check(LOCALE_STORAGE_KEY === 'sagatree-locale', 'storage key must be sagatree-locale');
check(DEFAULT_LOCALE === 'de', 'default locale must be de');

const deKeys = Object.keys(MESSAGES.de).sort();
const enKeys = Object.keys(MESSAGES.en).sort();
check(deKeys.length > 0, 'de dictionary must not be empty');
check(
  JSON.stringify(deKeys) === JSON.stringify(enKeys),
  `de/en key parity mismatch: deOnly=${deKeys.filter((k) => !enKeys.includes(k)).join(',')} enOnly=${enKeys.filter((k) => !deKeys.includes(k)).join(',')}`,
);
check(
  JSON.stringify([...NAMESPACE_KEYS.de.common].sort()) ===
    JSON.stringify([...NAMESPACE_KEYS.en.common].sort()),
  'common namespace parity',
);
check(
  JSON.stringify([...NAMESPACE_KEYS.de.aiberto].sort()) ===
    JSON.stringify([...NAMESPACE_KEYS.en.aiberto].sort()),
  'aiberto namespace parity',
);

for (const key of deKeys) {
  const deVal = MESSAGES.de[key];
  const enVal = MESSAGES.en[key];
  check(typeof deVal === 'string' && deVal.trim().length > 0, `de[${key}] non-empty`);
  check(typeof enVal === 'string' && enVal.trim().length > 0, `en[${key}] non-empty`);
  const dePh = extractMessagePlaceholders(deVal);
  const enPh = extractMessagePlaceholders(enVal);
  check(
    JSON.stringify(dePh) === JSON.stringify(enPh),
    `placeholder mismatch for ${key}: de=${JSON.stringify(dePh)} en=${JSON.stringify(enPh)}`,
  );
}

console.log('I18N-01: locale detection precedence…');
check(parseLocale('de') === 'de', 'parse de');
check(parseLocale('en') === 'en', 'parse en');
check(parseLocale('EN-us') === 'en', 'parse EN-us');
check(parseLocale('de-AT') === 'de', 'parse de-AT');
check(parseLocale('en_GB') === 'en', 'parse en_GB');
check(parseLocale('fr-FR') === null, 'parse fr-FR -> null');
check(parseLocale('dev') === null, 'parse dev -> null');
check(parseLocale('debug') === null, 'parse debug -> null');
check(parseLocale('english') === null, 'parse english -> null');
check(parseLocale('toString') === null, 'parse toString -> null');
check(parseLocale('__proto__') === null, 'parse __proto__ -> null');
check(parseLocale('') === null, 'parse empty -> null');
check(parseLocale(null) === null, 'parse null -> null');
check(Object.isFrozen(MESSAGES), 'MESSAGES frozen at runtime');

check(
  detectInitialLocale({ storageValue: 'en', navigatorLanguage: 'de-DE' }) === 'en',
  'storage en overrides navigator de-DE',
);
check(
  detectInitialLocale({ storageValue: 'de', navigatorLanguage: 'en-US' }) === 'de',
  'storage de overrides navigator en-US',
);
check(
  detectInitialLocale({ storageValue: 'es', navigatorLanguage: 'en-GB' }) === 'en',
  'invalid storage falls back to navigator en-GB',
);
check(
  detectInitialLocale({ storageValue: null, navigatorLanguage: 'de-DE' }) === 'de',
  'navigator de-DE -> de',
);
check(
  detectInitialLocale({ storageValue: null, navigatorLanguage: 'en-US' }) === 'en',
  'navigator en-US -> en',
);
check(
  detectInitialLocale({
    storageValue: null,
    navigatorLanguage: 'fr-FR',
    navigatorLanguages: ['fr-FR', 'en-CA'],
  }) === 'en',
  'navigatorLanguages picks first supported locale',
);
check(
  detectInitialLocale({ storageValue: null, navigatorLanguage: 'ja-JP' }) === 'de',
  'unsupported navigator defaults to de',
);
check(detectInitialLocale({}) === 'de', 'empty input defaults to de');

console.log('I18N-01: interpolation & translate…');
check(
  interpolateMessage('Hallo {name}, Bonus +{bonus}!', { name: 'Lyra', bonus: 5 }) ===
    'Hallo Lyra, Bonus +5!',
  'multi-param interpolation',
);
check(
  interpolateMessage('Keep {missing}, replace {ok}', { ok: 1 }) === 'Keep {missing}, replace 1',
  'missing param left intact',
);
check(
  interpolateMessage('{a}', { a: '{b}', b: 'X' }) === '{b}',
  'single-pass interpolation (non-recursive)',
);
check(
  interpolateMessage('Price {p}', { p: '$&$1$$' }) === 'Price $&$1$$',
  'dollar replacement patterns stay literal',
);
check(
  translate('en', 'toString') === 'toString',
  'prototype key falls back safely to key string',
);
check(
  translate('toString', 'common.language.title') === 'Sprache',
  'prototype locale falls back safely to DEFAULT_LOCALE',
);
check(
  translate('de', 'aiberto.greeting.bonusExample', { skill: 'Schleichen', bonus: 6 }) ===
    'Aktueller Bonus für Schleichen: +6',
  'translate de with params',
);
check(
  translate('en', 'aiberto.greeting.bonusExample', { skill: 'Stealth', bonus: 6 }) ===
    'Current bonus for Stealth: +6',
  'translate en with params',
);

console.log('I18N-01: static wiring & strictness checks…');
const appTsx = readFileSync(join(root, 'src/App.tsx'), 'utf8');
check(appTsx.includes('I18nProvider'), 'App.tsx mounts I18nProvider');
check(appTsx.includes("from './lib/i18n'"), 'App.tsx imports from ./lib/i18n barrel');

const profileTsx = readFileSync(join(root, 'src/app/profile/Profile.tsx'), 'utf8');
check(profileTsx.includes('useLocale'), 'Profile.tsx uses useLocale');
check(profileTsx.includes('data-settings-language-switcher'), 'Profile.tsx mounts language switcher');
check(
  profileTsx.includes('data-settings-language-option'),
  'Profile.tsx renders language option buttons',
);
check(
  !profileTsx.includes('data-settings-deferred="language"'),
  'language setting is no longer deferred',
);
check(
  profileTsx.includes('data-settings-deferred="compact"') &&
    profileTsx.includes('data-settings-deferred="session-invites"'),
  'other deferred settings stay intact',
);

const i18nFiles = [
  'src/lib/i18n/types.ts',
  'src/lib/i18n/core.ts',
  'src/lib/i18n/I18nProvider.tsx',
  'src/lib/i18n/index.ts',
  'src/lib/i18n/locales/index.ts',
  'src/lib/i18n/locales/de/common.ts',
  'src/lib/i18n/locales/de/aiberto.ts',
  'src/lib/i18n/locales/en/common.ts',
  'src/lib/i18n/locales/en/aiberto.ts',
];
for (const rel of i18nFiles) {
  const src = readFileSync(join(root, rel), 'utf8');
  check(!/\bas\s+any\b|@ts-ignore|@ts-expect-error/.test(src), `${rel}: no type escapes`);
  check(!/dangerouslySetInnerHTML/.test(src), `${rel}: no dangerouslySetInnerHTML`);
}
const coreSrc = readFileSync(join(root, 'src/lib/i18n/core.ts'), 'utf8');
check(!/from\s+['"]react['"]/.test(coreSrc), 'core.ts stays React-free');

writeFileSync(join(outdir, 'ok'), 'ok\n');
console.log(`I18N-01 core foundation self-test passed (${deKeys.length} keys verified in de/en).`);
