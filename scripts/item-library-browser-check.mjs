#!/usr/bin/env node
/**
 * item-library-browser-check — UI/architecture contract for Library Items (#138).
 * Location: scripts/item-library-browser-check.mjs
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const require = createRequire(import.meta.url);
let failures = 0;
let group = '';

function section(name) {
  group = name;
}

function check(condition, message) {
  if (!condition) {
    failures += 1;
    console.error(`FAIL [${group}]: ${message}`);
  }
}

function read(relPath) {
  return readFileSync(join(root, relPath), 'utf8');
}

const DE_NAMESPACES = ['common', 'library', 'libraryItems'];
const deMessages = new Map();
for (const ns of DE_NAMESPACES) {
  const file = join(root, `src/lib/i18n/locales/de/${ns}.ts`);
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  const re = /(?:^|\n)\s*(?:"([^"]+)"|'([^']+)')\s*:\s*(?:\r?\n\s*)?(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')\s*,?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    deMessages.set(`${ns}.${m[1] ?? m[2]}`, (m[3] ?? m[4]).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n'));
  }
}

function withDe(src) {
  const values = [];
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) {
    const v = deMessages.get(m[1]);
    if (v !== undefined) values.push(v);
  }
  return `${src}\n${values.join('\n')}`;
}

function mustExist(relPath) {
  check(existsSync(join(root, relPath)), `missing ${relPath}`);
}

section('1 · slice files exist');
[
  'src/app/library/items/index.ts',
  'src/app/library/items/ItemLibraryBrowser.tsx',
  'src/app/library/items/useItemLibrary.ts',
  'src/app/library/items/ItemLibraryFilters.tsx',
  'src/app/library/items/ItemLibraryToolbar.tsx',
  'src/app/library/items/ItemLibraryResults.tsx',
  'src/app/library/items/ItemLibraryCard.tsx',
  'src/domains/items/library-query.ts',
  '.qa/acceptance/item-library-browser.md',
  'e2e/item-library-browser.spec.ts',
].forEach(mustExist);

section('2 · Library composes slice only');
{
  const library = read('src/app/library/Library.tsx');
  check(/ItemLibraryBrowser/.test(library), 'Library imports/renders ItemLibraryBrowser');
  check(/value=["']items["']/.test(library), 'Items tab trigger present');
  check(/onNavigateToItem/.test(library), 'Library receives onNavigateToItem');
  check(!/filterItemLibraryCatalog/.test(library), 'Library must not own filter rules');
  check(!/loadLibraryItemCatalog/.test(library), 'Library must not call catalog loader');
  check(!/listBuiltinStandardDefinitions/.test(library), 'Library must not import builtins');
  check(!/listCoreItemDefinitions/.test(library), 'Library must not import core catalog');
}

section('3 · App wires item navigation');
{
  const app = read('src/App.tsx');
  check(/navigateToItem/.test(app), 'AppShell uses navigateToItem');
  check(/onNavigateToItem=\{navigateToItem\}/.test(app), 'Library gets navigateToItem');
}

section('4 · hook has no domain filter rules inline');
{
  const hook = read('src/app/library/items/useItemLibrary.ts');
  check(/filterItemLibraryCatalog/.test(hook), 'hook uses domain filter helper');
  check(/loadLibraryItemCatalog/.test(hook), 'hook loads via catalog service');
  check(!/supabase\.from/.test(hook), 'hook must not query supabase directly');
}

section('5 · UI contract strings / a11y hooks');
{
  const browser = read('src/app/library/items/ItemLibraryBrowser.tsx');
  const toolbar = read('src/app/library/items/ItemLibraryToolbar.tsx');
  const toggle = read('src/app/library/LibraryViewModeToggle.tsx');
  const filters = read('src/app/library/items/ItemLibraryFilters.tsx');
  const results = read('src/app/library/items/ItemLibraryResults.tsx');
  const card = read('src/app/library/items/ItemLibraryCard.tsx');

  check(
    /Neues Item erstellen/.test(withDe(browser)) || /Neues Item erstellen/.test(withDe(toolbar)),
    'primary CTA copy',
  );
  check(/Gegenstände suchen/.test(withDe(browser)), 'search placeholder/label');
  check(/Filter zurücksetzen/.test(withDe(filters)) || /Filter zurücksetzen/.test(withDe(results)), 'reset copy');
  check(/data-item-library-browser/.test(browser), 'browser data hook');
  check(/data-item-library-search/.test(browser), 'search data hook');
  check(/data-item-library-create/.test(browser), 'create CTA data hook');
  check(/InventoryItemThumb/.test(card), 'card uses InventoryItemThumb');
  check(/min-h-11/.test(browser) || /min-h-11/.test(toolbar), 'toolbar targets ≥44px');
  check(/EntityBrowser/.test(browser), 'browser uses shared EntityBrowser shell');
  check(
    /Listenansicht/.test(withDe(toggle)) && /Grid-Ansicht/.test(withDe(toggle)) && /Karussell-Ansicht/.test(withDe(toggle)),
    'shared list/grid/carousel view toggle',
  );
  check(/Typ/.test(withDe(filters)) && /Setting/.test(withDe(filters)) && /Kontext/.test(withDe(filters)), 'filter labels');
  check(/Quelle/.test(withDe(filters)) && /Pack/.test(withDe(filters)), 'source/pack filters');
  check(/Slot/.test(withDe(filters)) && /Interaktion/.test(withDe(filters)), 'slot/interaction filters');
  check(/data-item-library-toggle-templates/.test(filters), 'rule template toggle hook');
  check(/Regel-Vorlagen anzeigen/.test(withDe(filters)), 'rule template toggle label');
  check(/data-item-interaction-chip/.test(card), 'card interaction chip hook');
  check(/data-item-dyeable-chip/.test(card), 'card dyeable chip hook');
  check(/data-item-3d-chip/.test(card), 'card 3D chip hook');

  const scanNoNativeSelect = (dir) => {
    for (const entry of readdirSync(join(root, dir))) {
      const rel = join(dir, entry);
      const full = join(root, rel);
      if (statSync(full).isDirectory()) {
        scanNoNativeSelect(rel);
      } else if (/\.(ts|tsx)$/.test(entry)) {
        const text = readFileSync(full, 'utf8');
        check(!/<select[\s>]/.test(text), `${rel}: no native HTML <select>`);
      }
    }
  };
  scanNoNativeSelect('src/app/library/items');
  scanNoNativeSelect('src/app/items');
}

section('6 · catalog service merges Core + builtin + persisted');
{
  const service = read('src/infrastructure/inventory/item-catalog-service.ts');
  check(/loadLibraryItemCatalog/.test(service), 'loadLibraryItemCatalog exported');
  check(/listBuiltinStandardDefinitions/.test(service), 'merges builtin standards');
  check(/listCoreItemDefinitions/.test(service), 'merges core definitions');
  check(/fetchHostItemRecords|fetchHostLibraryItems/.test(service), 'host library list for persisted rows');
}

section('7 · pure filter domain behaviour');
{
  const esbuild = require('esbuild');
  const outfile = join(root, 'node_modules/.cache/item-library-browser-check/library-query.mjs');
  esbuild.buildSync({
    entryPoints: [join(root, 'src/domains/items/library-query.ts')],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });
  const q = await import(pathToFileURL(outfile).href);

  const sample = {
    id: 'builtin.contemporary.smartphone',
    scope: 'core',
    name: 'Smartphone',
    description: 'Ein smartes Kommunikationsgerät',
    type: 'tool',
    load: 0,
    cost: 2,
    stackLimit: 1,
    kindKey: 'device',
    settingTags: ['contemporary'],
    contexts: ['urban', 'office'],
    capabilities: ['communicate'],
    origin: 'builtin-standard',
  };

  check(q.itemMatchesFulltext(sample, '  SMART  '), 'fulltext trim/case');
  check(!q.itemMatchesFulltext(sample, 'laserkanone'), 'fulltext miss');
  check(
    q.itemMatchesLibraryFilters(
      sample,
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, kinds: ['device'], settings: ['contemporary'] },
      new Map(),
    ),
    'AND across dimensions',
  );
  check(
    !q.itemMatchesLibraryFilters(
      sample,
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, kinds: ['weapon'] },
      new Map(),
    ),
    'kind miss rejects',
  );
  check(q.librarySourceFromOrigin('builtin-standard') === 'standard', 'source mapping');
  check(q.librarySourceFromOrigin('core-archetype') === 'core', 'core source mapping');

  const packs = [
    {
      id: 'builtin:contemporary-basic',
      version: 1,
      name: 'Contemporary',
      description: '',
      settingTags: ['contemporary'],
      definitionIds: [sample.id],
    },
  ];
  const membership = q.buildPackMembershipIndex(packs);
  check(
    q.itemMatchesLibraryFilters(
      sample,
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, packIds: ['builtin:contemporary-basic'] },
      membership,
    ),
    'pack membership match',
  );
  check(
    !q.itemMatchesLibraryFilters(
      sample,
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, packIds: ['builtin:fantasy-basic'] },
      membership,
    ),
    'pack membership miss',
  );

  const filtered = q.filterItemLibraryCatalog(
    [sample],
    'smart',
    { ...q.EMPTY_ITEM_LIBRARY_FILTERS, kinds: ['device'] },
    membership,
  );
  check(filtered.length === 1, 'combined search+filter');

  const ruleTemplate = {
    id: 'core.consumable.generic',
    scope: 'core',
    name: 'Allgemeiner Verbrauch',
    description: 'Schablone',
    type: 'consumable',
    load: 0,
    cost: 1,
    stackLimit: 5,
    kindKey: 'consumable',
    origin: 'core-archetype',
    isRuleTemplate: true,
  };
  const wearable = {
    ...sample,
    id: 'builtin.fantasy.cloak',
    name: 'Mantel',
    settingTags: ['fantasy'],
    interactionKind: 'wear_passive',
    wearableSlot: 'torsoOuter',
  };
  check(
    q.filterItemLibraryCatalog([sample, ruleTemplate], '', q.EMPTY_ITEM_LIBRARY_FILTERS, membership)
      .length === 1,
    'default hides core rule templates',
  );
  check(
    q.filterItemLibraryCatalog(
      [sample, ruleTemplate],
      '',
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, includeRuleTemplates: true },
      membership,
    ).length === 2,
    'includeRuleTemplates shows core rule templates',
  );
  check(
    q.filterItemLibraryCatalog(
      [sample, ruleTemplate],
      '',
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, sources: ['core'] },
      membership,
    ).length === 1,
    'sources=[core] shows core rule templates',
  );
  check(
    q.filterItemLibraryCatalog(
      [sample, wearable],
      '',
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, wearableSlots: ['torsoOuter'] },
      membership,
    ).map((d) => d.id).join(',') === 'builtin.fantasy.cloak',
    'wearableSlots filter matches torsoOuter',
  );
  check(
    q.filterItemLibraryCatalog(
      [sample, wearable],
      '',
      { ...q.EMPTY_ITEM_LIBRARY_FILTERS, interactions: ['wear_passive'] },
      membership,
    ).map((d) => d.id).join(',') === 'builtin.fantasy.cloak',
    'interactions filter matches wear_passive',
  );
  const sorted = q.filterItemLibraryCatalog(
    [ruleTemplate, sample],
    '',
    { ...q.EMPTY_ITEM_LIBRARY_FILTERS, includeRuleTemplates: true },
    membership,
  ).sort(q.compareLibraryItemDefinitions);
  check(sorted[0].id === sample.id && sorted[1].id === ruleTemplate.id, 'standard sorts before core');
}

section('8 · acceptance + composition CLEAR + test-gate wiring');
{
  const acceptance = read('.qa/acceptance/item-library-browser.md');
  check(/item-library-browser/.test(acceptance), 'acceptance slug');
  check(/CLEAR/.test(acceptance), 'acceptance references CLEAR');
  mustExist('.qa/runs/composition-gate-item-library-browser.md');
  const gate = read('scripts/test-gate.mjs');
  check(/item-library-browser-check\.mjs/.test(gate), 'test-gate invokes item-library-browser-check');
}

if (failures > 0) {
  console.error(`\nitem-library-browser-check: ${failures} failure(s)`);
  process.exit(1);
}

console.log('item-library-browser-check: OK (#138)');
