#!/usr/bin/env node
/**
 * ability-icons-b2-opt.self-test — Validates B2-Opt Core ability SVG icon paths,
 * byte budgets (gzip(pathD) <= 1024 B, rawSvg <= 2200 B), catalog parity, helper behavior,
 * vectorizer exports, and UI wiring.
 * Location: scripts/ability-icons-b2-opt.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(process.cwd());

// Strict 100% Core coverage: 5 fixedCoreAbilities + 150 selectable abilities = 155 exact IDs.
const REQUIRED_ICON_COUNT = 155;

const { validatePathD, measurePathMetrics, buildSvgString } = await import(
  pathToFileURL(join(root, 'scripts/icons/vectorize-ability-sheet.mjs')).href
);

// Verify vectorizer helper exports directly
const sampleMetrics = measurePathMetrics('m10 10h20v20h-20z');
assert.ok(buildSvgString('m10 10h20v20h-20z').includes('viewBox="0 0 96 96"'));
assert.ok(sampleMetrics.gzD > 0 && sampleMetrics.rawSvg > sampleMetrics.rawD);
assert.throws(() => validatePathD('bad', '<script>alert(1)</script>'));

const catalog = JSON.parse(
  readFileSync(join(root, 'src/domains/rules/sagatree/abilities/catalog-v01.data.json'), 'utf8'),
);
const fixedCoreIds = catalog.fixedCoreAbilities.map((a) => a.id);
const selectableIds = catalog.abilities.map((a) => a.id);
const allCatalogIds = new Set([...fixedCoreIds, ...selectableIds]);
assert.equal(fixedCoreIds.length, 5, 'Expected 5 fixedCoreAbilities');
assert.equal(selectableIds.length, 150, 'Expected 150 selectable abilities');
assert.equal(allCatalogIds.size, 155, 'Expected 155 unique catalog ability IDs');

const rawIconJson = readFileSync(join(root, 'src/shared/ui/icons/ability-icon-paths.json'), 'utf8');
const rawKeys = [...rawIconJson.matchAll(/^\s*"([^"]+)":/gm)].map((m) => m[1]);
assert.equal(rawKeys.length, new Set(rawKeys).size, 'ability-icon-paths.json must not contain duplicate keys');
const sortedRawKeys = [...rawKeys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
assert.deepEqual(rawKeys, sortedRawKeys, 'ability-icon-paths.json keys must be strictly ASCII-sorted');

const iconPaths = JSON.parse(rawIconJson);
const keys = Object.keys(iconPaths);
assert.equal(rawKeys.length, keys.length, 'ability-icon-paths.json must have one key per line (no minified or escaped duplicate keys)');
assert.equal(
  keys.length,
  REQUIRED_ICON_COUNT,
  `Expected exactly ${REQUIRED_ICON_COUNT} B2-Opt ability icons, got ${keys.length}`,
);

const uniquePaths = new Set(Object.values(iconPaths).map((d) => d.trim()));
assert.equal(uniquePaths.size, keys.length, 'Every ability icon must have a unique pathD silhouette');

for (const requiredId of allCatalogIds) {
  assert.ok(
    Object.hasOwn(iconPaths, requiredId) &&
      typeof iconPaths[requiredId] === 'string' &&
      iconPaths[requiredId].length > 0,
    `Missing required Core ability icon: ${requiredId}`,
  );
}

const gzSizes = [];
let maxRawSvg = 0;
for (const [id, pathD] of Object.entries(iconPaths)) {
  assert.ok(allCatalogIds.has(id), `Unknown ability icon ID not in catalog-v01.data.json: ${id}`);
  const metrics = validatePathD(id, pathD);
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

// Verify AbilityIcon.tsx obeys Layered Frontend rules, fallback budget, & design contracts
const abilityIconSrc = readFileSync(join(root, 'src/shared/ui/icons/AbilityIcon.tsx'), 'utf8');
const fallbackMatch = abilityIconSrc.match(/FALLBACK_ABILITY_ICON_PATH\s*=\s*'([^']+)'/);
assert.ok(fallbackMatch, 'FALLBACK_ABILITY_ICON_PATH must be defined');
validatePathD('fallback', fallbackMatch[1]);

const importLines = abilityIconSrc
  .split('\n')
  .filter((line) => /^\s*(?:import|export)\b.*from\s+['"]/.test(line))
  .join('\n');
for (const forbidden of ['/domains/', '/infrastructure/', '/app/', 'lucide-react']) {
  assert.ok(!importLines.includes(forbidden), `AbilityIcon.tsx must not import from ${forbidden}`);
}
for (const required of [
  'viewBox="0 0 96 96"',
  'fill="currentColor"',
  'fillRule="evenodd"',
  'min-h-11 min-w-11',
  'clipPath:',
  'Object.hasOwn(ABILITY_ICON_PATHS, abilityId)',
  'resolveAbilitySourceKind',
]) {
  assert.ok(abilityIconSrc.includes(required), `AbilityIcon.tsx missing required contract: ${required}`);
}

// Verify wiring across Character Editor & Homebrew Library
for (const rel of [
  'src/shared/ui/index.ts',
  'src/app/character/progression/AbilityCatalogCard.tsx',
  'src/app/character/progression/CharacterAbilitiesPanel.tsx',
  'src/app/library/homebrew/HomebrewVisualWidgets.tsx',
  'src/app/library/homebrew/homebrewUiHelpers.ts',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  assert.ok(
    src.includes('AbilityIcon') || src.includes('AbilityEmblem'),
    `${rel} must wire AbilityIcon/AbilityEmblem`,
  );
}
const homebrewWidgetsSrc = readFileSync(
  join(root, 'src/app/library/homebrew/HomebrewVisualWidgets.tsx'),
  'utf8',
);
assert.ok(
  homebrewWidgetsSrc.includes('source={entry.source}') &&
    homebrewWidgetsSrc.includes('sourceType={entry.sourceType}'),
  'HomebrewVisualWidgets.tsx must pass source={entry.source} and sourceType={entry.sourceType} to AbilityEmblem',
);
assert.ok(
  !homebrewWidgetsSrc.includes('resolveAbilitySourceKind(entry.sourceType, entry.source)'),
  'HomebrewVisualWidgets.tsx must not swap resolveAbilitySourceKind arguments',
);
for (const rel of [
  'src/app/library/homebrew/HomebrewBrowserCards.tsx',
  'src/app/library/homebrew/HomebrewEntryListPane.tsx',
  'src/app/library/homebrew/HomebrewPreviewPane.tsx',
  'src/app/library/homebrew/HomebrewEntryEditorPane.tsx',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  assert.ok(
    src.includes('HomebrewEntryIconSlot'),
    `${rel} must render HomebrewEntryIconSlot`,
  );
}

// Verify generated Homebrew Core catalog directly (no fragile regex)
const { SAGATREE_CORE_CATALOG_V01 } = await import(
  pathToFileURL(join(root, 'src/domains/homebrew/catalog/sagatree-core-catalog-v0.1.generated.ts')).href
);
assert.equal(SAGATREE_CORE_CATALOG_V01.entries.length, 150, 'Expected 150 homebrew catalog entries');
for (const entry of SAGATREE_CORE_CATALOG_V01.entries) {
  assert.ok(allCatalogIds.has(entry.id), `Homebrew catalog entry ${entry.id} must exist in catalog-v01.data.json`);
  assert.ok(Object.hasOwn(iconPaths, entry.id), `Homebrew catalog entry ${entry.id} must have a B2-Opt icon path`);
  assert.equal(entry.icon, entry.id, `Homebrew catalog entry ${entry.id} must map icon="${entry.id}", got "${entry.icon}"`);
}

console.log(
  `B2-Opt ability icons self-test PASS: ${keys.length}/155 icons (minGz=${minGz}B, medianGz=${medianGz}B, maxGz=${maxGz}B, sumGz=${(sumGz / 1024).toFixed(1)}KiB, fileRaw=${(fileRaw / 1024).toFixed(1)}KiB, fileGz=${(fileGz / 1024).toFixed(1)}KiB, maxRawSvg=${maxRawSvg}B), 150/150 homebrew icon mappings aligned, vectorizer + UI wiring verified.`,
);
