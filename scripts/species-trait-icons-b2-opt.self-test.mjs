#!/usr/bin/env node
/**
 * species-trait-icons-b2-opt.self-test — Validates all 43 B2-Opt species trait & sub-option
 * SVG icon paths (14 main traits + 29 sub-options), byte budgets (gzip(pathD) <= 1024 B,
 * rawSvg <= 2200 B), exact domain parity, Layered Frontend boundaries, and UI wiring.
 * Location: scripts/species-trait-icons-b2-opt.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(process.cwd());

const REQUIRED_MAIN_TRAIT_COUNT = 14;
const REQUIRED_SUB_OPTION_COUNT = 29;
const REQUIRED_TOTAL_COUNT = REQUIRED_MAIN_TRAIT_COUNT + REQUIRED_SUB_OPTION_COUNT;

const { validatePathD } = await import(
  pathToFileURL(join(root, 'scripts/icons/vectorize-ability-sheet.mjs')).href
);

// Load canonical domain trait definitions (14) and sub-option catalogs (29).
const { sagaTreeSpeciesTraitDefinitions } = await import(
  pathToFileURL(join(root, 'src/domains/rules/sagatree/character-creation/index.ts')).href
);
const { sagaTreeSpeciesTraitOptionCatalogs } = await import(
  pathToFileURL(join(root, 'src/domains/rules/sagatree/species-trait-options/index.ts')).href
);

const traitKeys = sagaTreeSpeciesTraitDefinitions.map((trait) => trait.key);
assert.equal(traitKeys.length, REQUIRED_MAIN_TRAIT_COUNT, `Expected ${REQUIRED_MAIN_TRAIT_COUNT} main species traits, got ${traitKeys.length}`);

const optionKeys = [];
for (const catalog of Object.values(sagaTreeSpeciesTraitOptionCatalogs)) {
  for (const opt of catalog.options) {
    optionKeys.push(opt.value);
  }
}
assert.equal(optionKeys.length, REQUIRED_SUB_OPTION_COUNT, `Expected ${REQUIRED_SUB_OPTION_COUNT} sub-options, got ${optionKeys.length}`);

const traitSet = new Set(traitKeys);
const optionSet = new Set(optionKeys);
assert.equal(traitSet.size, REQUIRED_MAIN_TRAIT_COUNT, 'Main species trait keys must be unique');
assert.equal(optionSet.size, REQUIRED_SUB_OPTION_COUNT, 'Sub-option keys must be unique');
for (const key of optionSet) {
  assert.ok(!traitSet.has(key), `Key collision between main trait and sub-option: ${key}`);
}

const allExpectedKeys = new Set([...traitKeys, ...optionKeys]);
assert.equal(allExpectedKeys.size, REQUIRED_TOTAL_COUNT, `Expected ${REQUIRED_TOTAL_COUNT} unique keys`);

// Validate species-trait-icon-paths.json structure, sorting, uniqueness, and byte budgets.
const rawIconJson = readFileSync(join(root, 'src/shared/ui/icons/species-trait-icon-paths.json'), 'utf8');
const rawKeys = [...rawIconJson.matchAll(/^\s*"([^"]+)":/gm)].map((m) => m[1]);
assert.equal(rawKeys.length, new Set(rawKeys).size, 'species-trait-icon-paths.json must not contain duplicate keys');
const sortedRawKeys = [...rawKeys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
assert.deepEqual(rawKeys, sortedRawKeys, 'species-trait-icon-paths.json keys must be strictly ASCII-sorted');

const iconPaths = JSON.parse(rawIconJson);
const keys = Object.keys(iconPaths);
assert.equal(rawKeys.length, keys.length, 'species-trait-icon-paths.json must have one key per line');
assert.equal(keys.length, REQUIRED_TOTAL_COUNT, `Expected exactly ${REQUIRED_TOTAL_COUNT} species trait/option icons, got ${keys.length}`);

const uniquePaths = new Set(Object.values(iconPaths).map((d) => d.trim()));
assert.equal(uniquePaths.size, keys.length, 'Every species trait/option icon must have a unique pathD silhouette');

for (const expectedKey of allExpectedKeys) {
  assert.ok(
    Object.hasOwn(iconPaths, expectedKey) &&
      typeof iconPaths[expectedKey] === 'string' &&
      iconPaths[expectedKey].length > 0,
    `Missing required B2-Opt species trait/option icon: ${expectedKey}`,
  );
}

const gzSizes = [];
let maxRawSvg = 0;
for (const [key, pathD] of Object.entries(iconPaths)) {
  assert.ok(allExpectedKeys.has(key), `Unknown icon key not in domain catalogs: ${key}`);
  const metrics = validatePathD(key, pathD);
  gzSizes.push(metrics.gzD);
  if (metrics.rawSvg > maxRawSvg) maxRawSvg = metrics.rawSvg;
}
gzSizes.sort((a, b) => a - b);
const minGz = gzSizes[0];
const maxGz = gzSizes[gzSizes.length - 1];
const midIdx = Math.floor(gzSizes.length / 2);
const medianGz =
  gzSizes.length % 2 === 1
    ? gzSizes[midIdx]
    : Math.round((gzSizes[midIdx - 1] + gzSizes[midIdx]) / 2);
const sumGz = gzSizes.reduce((acc, n) => acc + n, 0);
const fileRaw = Buffer.byteLength(rawIconJson, 'utf8');
const fileGz = gzipSync(Buffer.from(rawIconJson, 'utf8')).length;

// Validate SpeciesTraitIcons.tsx Layered Frontend boundaries, fallback budget, & SVG contracts.
const iconComponentSrc = readFileSync(join(root, 'src/shared/ui/icons/SpeciesTraitIcons.tsx'), 'utf8');
const fallbackMatch = iconComponentSrc.match(/FALLBACK_SPECIES_TRAIT_ICON_PATH\s*=\s*'([^']+)'/);
assert.ok(fallbackMatch, 'FALLBACK_SPECIES_TRAIT_ICON_PATH must be defined');
validatePathD('fallback', fallbackMatch[1]);

const importLines = iconComponentSrc
  .split('\n')
  .filter((line) => /^\s*(?:import|export)\b.*from\s+['"]/.test(line))
  .join('\n');
for (const forbidden of ['/domains/', '/infrastructure/', '/app/', 'lucide-react']) {
  assert.ok(!importLines.includes(forbidden), `SpeciesTraitIcons.tsx must not import from ${forbidden}`);
}
for (const required of [
  'viewBox="0 0 96 96"',
  'fill="currentColor"',
  'fillRule="evenodd"',
  'Object.hasOwn(SPECIES_TRAIT_ICON_PATHS, iconKey)',
  'SpeciesTraitSvgIcon',
  'SpeciesTraitEmblem',
  'SpeciesTraitOptionEmblem',
]) {
  assert.ok(iconComponentSrc.includes(required), `SpeciesTraitIcons.tsx missing required contract: ${required}`);
}

// Validate UI wiring.
const uiBarrelSrc = readFileSync(join(root, 'src/shared/ui/index.ts'), 'utf8');
assert.ok(uiBarrelSrc.includes('./icons/SpeciesTraitIcons'), 'src/shared/ui/index.ts must export SpeciesTraitIcons');

const traitIconSrc = readFileSync(join(root, 'src/app/character/creation/SpeciesTraitIcon.tsx'), 'utf8');
assert.ok(traitIconSrc.includes('SpeciesTraitSvgIcon'), 'SpeciesTraitIcon.tsx must delegate to SpeciesTraitSvgIcon');
assert.ok(!traitIconSrc.includes('@phosphor-icons/react'), 'SpeciesTraitIcon.tsx must not import @phosphor-icons/react');

const panelSrc = readFileSync(join(root, 'src/app/character/creation/SpeciesTraitsPanel.tsx'), 'utf8');
assert.ok(panelSrc.includes('<SpeciesTraitEmblem'), 'SpeciesTraitsPanel.tsx must render SpeciesTraitEmblem');
assert.ok(panelSrc.includes('<SpeciesTraitOptionEmblem'), 'SpeciesTraitsPanel.tsx must render SpeciesTraitOptionEmblem in SelectTrigger');
assert.ok(panelSrc.includes('alienBodyBaseSlot'), 'SpeciesTraitsPanel.tsx must support alienBodyBaseSlot');

const optionItemSrc = readFileSync(join(root, 'src/app/character/creation/SpeciesTraitOptionItem.tsx'), 'utf8');
assert.ok(optionItemSrc.includes('<SpeciesTraitOptionEmblem'), 'SpeciesTraitOptionItem.tsx must render SpeciesTraitOptionEmblem');
const emblemIdx = optionItemSrc.indexOf('<SpeciesTraitOptionEmblem');
const itemTextIdx = optionItemSrc.indexOf('<SelectPrimitive.ItemText');
assert.ok(emblemIdx > 0 && itemTextIdx > emblemIdx, 'SpeciesTraitOptionEmblem must render strictly outside SelectPrimitive.ItemText to prevent double icons in trigger');

console.log(
  `B2-Opt species trait icons self-test PASS: ${keys.length}/43 icons (14 traits + 29 sub-options; minGz=${minGz}B, medianGz=${medianGz}B, maxGz=${maxGz}B, sumGz=${(sumGz / 1024).toFixed(1)}KiB, fileRaw=${(fileRaw / 1024).toFixed(1)}KiB, fileGz=${(fileGz / 1024).toFixed(1)}KiB, maxRawSvg=${maxRawSvg}B), boundaries + UI wiring verified.`,
);
