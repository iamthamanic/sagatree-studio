/**
 * terra-cona-canonical-world.self-test — 23 realms, 23 capitals, 15 geography features,
 * 74 assets (54 Meshopt + 20 CC0-1.0 Blender), organic city blueprints.
 * Location: scripts/terra-cona-canonical-world.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);
const world = jiti(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const metro = jiti(join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'));

const {
  TERRA_CONA_ASSET_CATALOG,
  TERRA_CONA_GEOGRAPHY,
  TERRA_CONA_REALMS,
  buildTerraConaCanonicalAtlasLabels,
} = world;
const {
  buildTerraConaCityBlueprint,
  resolveTerraConaCityLod,
  terraConaBlueprintIsAsymmetric,
} = metro;

assert.equal(TERRA_CONA_REALMS.length, 23, '23 realms');
assert.equal(new Set(TERRA_CONA_REALMS.map((r) => r.capital)).size, 23, '23 capitals');
assert.equal(TERRA_CONA_GEOGRAPHY.length, 15, '15 geography features');
assert.equal(TERRA_CONA_ASSET_CATALOG.length, 74, '74 modular assets (54 Meshy + 20 CC0 Blender)');

const expectedGeo = [
  'Der Edal See',
  'Die Sinobellen Seenplatte',
  'Der Mora See',
  'Der Astrom',
  'Der Glastar',
  'Die Silvesse',
  'Die Elvenach',
  'Der Zinn',
  'Der Katamas',
  'Das Alpalan Gebirge',
  'Das Kulria Gebirge',
  'Tomarak Vulkangebirge',
  'Der Dunkelkamm',
  'Der Fusai Vulkan',
  'Der Nordgrat',
];
assert.deepEqual(
  TERRA_CONA_GEOGRAPHY.map((g) => g.name),
  expectedGeo,
  'canonical German geography names',
);

const overrides = {
  Dornell: 'euro-canal',
  'Biton Axa': 'orkland',
  Palier: 'elven-paris',
  Portabell: 'port-harbor',
  Uson: 'mediterranean',
  Trapolis: 'nordic-lakes',
  Kapontano: 'latam-colonial',
  'Shima Bay': 'japan-harbor',
  Shulkrag: 'steppe-slavic',
  Fis: 'west-africa',
};
for (const [capital, pack] of Object.entries(overrides)) {
  const realm = TERRA_CONA_REALMS.find((r) => r.capital === capital);
  assert.ok(realm, `capital ${capital}`);
  assert.equal(realm.stylePack, pack, `${capital} style pack`);
}

for (const asset of TERRA_CONA_ASSET_CATALOG) {
  const game = join(root, 'public', asset.gameUrl.replace(/^\//, ''));
  const lod1 = join(root, 'public', asset.lod1Url.replace(/^\//, ''));
  assert.ok(existsSync(game), `missing game-glb ${asset.id}`);
  assert.ok(existsSync(lod1), `missing lod1-glb ${asset.id}`);
}

assert.ok(
  existsSync(join(root, 'public/terra-cona/terra-cona-world-map-v8-unlabeled.jpg')),
  'unlabeled world map',
);
assert.ok(
  existsSync(join(root, 'public/terra-cona/terra-cona-world-map-final-labeled.jpg')),
  'labeled reference map',
);

const labels = buildTerraConaCanonicalAtlasLabels();
assert.equal(labels.length, 23 + 23 + 15, 'state + capital + geography labels');

assert.equal(resolveTerraConaCityLod({ span: 1100, mapScale: 'world' }), 'hidden');
assert.equal(resolveTerraConaCityLod({ span: 140, mapScale: 'world' }), 'lod1');
assert.equal(resolveTerraConaCityLod({ span: 70, mapScale: 'world' }), 'game');
assert.equal(resolveTerraConaCityLod({ span: 200, mapScale: 'settlement' }), 'lod1');
assert.equal(resolveTerraConaCityLod({ span: 90, mapScale: 'settlement' }), 'game');

for (const capital of ['Uson', 'Dornell', 'Biton Axa', 'Shima Bay']) {
  const a = buildTerraConaCityBlueprint({ capital, radius: 36, maxInstances: 150 });
  const b = buildTerraConaCityBlueprint({ capital, radius: 36, maxInstances: 150 });
  assert.ok(a && b, `${capital} blueprint`);
  assert.equal(a.seed, b.seed);
  assert.equal(a.instances.length, b.instances.length);
  assert.ok(a.instances.length >= 40, `${capital} metropolis density`);
  assert.ok(terraConaBlueprintIsAsymmetric(a), `${capital} organic asymmetric layout`);
  assert.ok(a.instances.some((inst) => inst.landmark), `${capital} signature landmarks`);
}

const gameCount = readdirSync(join(root, 'public/terra-cona/terra-cona-3d/game'), {
  recursive: true,
}).filter((name) => String(name).endsWith('.glb')).length;
const lodCount = readdirSync(join(root, 'public/terra-cona/terra-cona-3d/lod1'), {
  recursive: true,
}).filter((name) => String(name).endsWith('.glb')).length;
assert.equal(gameCount, 54, '54 game-glb files on disk');
assert.equal(lodCount, 54, '54 lod1-glb files on disk');

console.log('terra-cona-canonical-world.self-test: ok');
