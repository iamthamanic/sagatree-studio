#!/usr/bin/env node
/**
 * I18N-02 parity & drift check self-test.
 * Ensures 100% key parity (0 missing keys), 100% {placeholder} parity (matching core.ts regex),
 * zero empty strings across ALL namespaces (common, aiberto, shell, library, workspace, editors),
 * zero dead/unused keys in the 4 new namespaces, and verifies useLocale() wiring across all screens.
 * Location: scripts/i18n-02-parity-drift-check.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'i18n-02-parity');
mkdirSync(outdir, { recursive: true });

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}
function check(cond, msg) {
  if (!cond) fail(msg);
}

const esbuild =
  [
    join(root, 'node_modules', '.bin', 'esbuild'),
    join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  ].find((p) => existsSync(p)) ?? null;
check(esbuild, 'esbuild available');

const out = join(outdir, 'locales.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/lib/i18n/locales/index.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + out,
  ],
  { stdio: 'inherit' },
);
const { MESSAGES, NAMESPACE_KEYS } = await import(pathToFileURL(out).href);

const expectedNamespaces = ['common', 'aiberto', 'shell', 'library', 'workspace', 'editors'];
for (const ns of expectedNamespaces) {
  const deList = NAMESPACE_KEYS.de[ns];
  const enList = NAMESPACE_KEYS.en[ns];
  check(Array.isArray(deList) && deList.length > 0, `namespace ${ns} missing or empty in DE`);
  check(Array.isArray(enList) && enList.length > 0, `namespace ${ns} missing or empty in EN`);
  const deSet = new Set(deList);
  const enSet = new Set(enList);
  for (const k of deSet) {
    check(enSet.has(k), `missing EN key for ${ns}.${k}`);
  }
  for (const k of enSet) {
    check(deSet.has(k), `extra EN key not in DE: ${ns}.${k}`);
  }
}

const deKeys = Object.keys(MESSAGES.de);
const enKeys = Object.keys(MESSAGES.en);
check(deKeys.length === enKeys.length, `total key count mismatch: DE=${deKeys.length}, EN=${enKeys.length}`);
check(deKeys.length >= 300, `expected >= 300 total i18n keys, got ${deKeys.length}`);

// Match src/lib/i18n/core.ts extractMessagePlaceholders regex & Set deduplication
function extractPlaceholders(str) {
  const matches = new Set();
  for (const m of str.matchAll(/\{([a-zA-Z0-9_.-]+)\}/g)) {
    if (m[1]) matches.add(m[1]);
  }
  return [...matches].sort().join(',');
}

for (const key of deKeys) {
  const deVal = MESSAGES.de[key];
  const enVal = MESSAGES.en[key];
  check(typeof deVal === 'string' && deVal.trim().length > 0, `empty DE value for ${key}`);
  check(typeof enVal === 'string' && enVal.trim().length > 0, `empty EN value for ${key}`);
  const dePh = extractPlaceholders(deVal);
  const enPh = extractPlaceholders(enVal);
  check(dePh === enPh, `placeholder mismatch for ${key}: DE(${dePh}) vs EN(${enPh})`);
}

// Verify critical DE E2E parity anchors stay intact
check(MESSAGES.de['library.title'] === 'Meine Bibliothek', 'DE library.title must stay "Meine Bibliothek" for E2E parity');
check(
  MESSAGES.de['library.search.placeholder'] === 'Suche in deiner Bibliothek...',
  'DE library.search.placeholder must stay exact for E2E parity',
);
check(
  MESSAGES.de['shell.dashboard.createCharacter'] === 'Spieler Charakter erstellen',
  'DE shell.dashboard.createCharacter must stay exact for E2E parity',
);
check(
  MESSAGES.de['editors.character.title'] === 'Charakter Editor',
  'DE editors.character.title must stay exact for E2E parity',
);

// Verify zero dead/unused keys in the 4 new namespaces (literal or closed template prefix)
function collectAppSources(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'locales') continue;
      collectAppSources(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      acc.push(readFileSync(full, 'utf8'));
    }
  }
  return acc;
}
const domainLabelKeySources = [
  join(root, 'src/domains/character/avatar/modular-wardrobe-contract.ts'),
].map((p) => readFileSync(p, 'utf8'));
const allAppSource = [...collectAppSources(join(root, 'src/app')), ...domainLabelKeySources].join('\n');
const dynamicPrefixes = ['library.tabs.', 'workspace.lore.panes.'];
const unusedKeys = [];
for (const ns of ['shell', 'library', 'workspace', 'editors']) {
  for (const sub of NAMESPACE_KEYS.de[ns]) {
    const fullKey = `${ns}.${sub}`;
    const coveredByPrefix = dynamicPrefixes.some((prefix) => fullKey.startsWith(prefix) && allAppSource.includes(prefix));
    if (!coveredByPrefix && !allAppSource.includes(fullKey)) {
      unusedKeys.push(fullKey);
    }
  }
}
check(unusedKeys.length === 0, `unused i18n keys in new namespaces: ${unusedKeys.join(', ')}`);

// Verify useLocale() wiring in all priority screens
const wiredFiles = [
  'src/app/shell/Layout.tsx',
  'src/app/shell/auth/LoginScreen.tsx',
  'src/app/dashboard/Dashboard.tsx',
  'src/app/library/Library.tsx',
  'src/app/marketplace/browse/Marketplace.tsx',
  'src/app/saga/editor/SagaEditorScreen.tsx',
  'src/app/lorekeeper/workspace/LorekeeperWorkspace.tsx',
  'src/app/ai-assistant/RulebookBrowser.tsx',
  'src/app/profile/LlmProviderConnectDialog.tsx',
  'src/app/character/edit/CharacterEditor.tsx',
  'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx',
];
for (const rel of wiredFiles) {
  const src = readFileSync(join(root, rel), 'utf8');
  check(src.includes('useLocale'), `${rel} must use useLocale()`);
}

// Verify playwright.config.ts pins locale: 'de-DE'
const pwCfg = readFileSync(join(root, 'playwright.config.ts'), 'utf8');
check(/locale:\s*'de-DE'/.test(pwCfg), "playwright.config.ts must pin locale: 'de-DE'");

console.log(`PASS: i18n-02-parity-drift-check (${expectedNamespaces.length} namespaces, ${deKeys.length} DE/EN keys, 0 missing, 0 unused new keys, ${wiredFiles.length} screens wired)`);
