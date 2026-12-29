#!/usr/bin/env node
/**
 * terra-cona-4-heroes.self-test — Deterministic parity & rule validation for the 4 canonical heroes.
 * Location: scripts/terra-cona-4-heroes.self-test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const OBSOLETE_NAMES = [
  'Mira Kell',
  'Oren Vask',
  'Selin Drae',
  'Nima Holt',
  'Kael Softstep',
  'Seris Vale',
  'Orrin Ashveil',
  'Brenna Sturmfaust',
  'Kael Schattenpfad',
  'Liora Mondschein',
  'Oskar Federkiel',
];

const EXPECTED_HEROES = [
  { name: 'Mira Kelisan', sourceId: 'tc-ch-mira-kelisan', race: 'elf', arch: 'thinker', ess: 'mental', lv1: 'm-pulse', itemCount: 5, clothing: 'mira-coat' },
  { name: 'Oren Vandark', sourceId: 'tc-ch-oren-vandark', race: 'human', arch: 'rebel', ess: 'physical', lv1: 'p-burstmove', itemCount: 3, clothing: 'oren-brigandine' },
  { name: 'Brenna Steelsong', sourceId: 'tc-ch-brenna-steelsong', race: 'dwarf', arch: 'fighter', ess: 'technological', lv1: 'x-scan', itemCount: 4, clothing: 'brenna-cuirass' },
  { name: 'Selino Drae', sourceId: 'tc-ch-selino-drae', race: 'orc', arch: 'diplomat', ess: 'bound', lv1: 'b-guard', itemCount: 3, clothing: 'selino-diplomat' },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-4-heroes-'));
try {
  // 1. Bundle FE domain sheets, normalizer, portrait resolver & fantasy-basic item pack
  const feOut = path.join(tmpDir, 'fe-sheets.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/use-cases/dornhain-pregen-sheets.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: feOut,
    logLevel: 'silent',
  });
  const normOut = path.join(tmpDir, 'normalize.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/use-cases/normalize-character.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: normOut,
    logLevel: 'silent',
  });
  const itemsOut = path.join(tmpDir, 'items.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/items/packs/fantasy-basic.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: itemsOut,
    logLevel: 'silent',
  });
  const portraitsOut = path.join(tmpDir, 'portraits.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/use-cases/sagatree-native-pregen-portraits.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: portraitsOut,
    logLevel: 'silent',
  });

  const fe = await import(pathToFileURL(feOut).href);
  const norm = await import(pathToFileURL(normOut).href);
  const itemsPack = await import(pathToFileURL(itemsOut).href);
  const portraits = await import(pathToFileURL(portraitsOut).href);

  const validItemIds = new Set(
    (itemsPack.FANTASY_BASIC_DEFINITIONS ?? []).map((item) => item.id),
  );
  assert.ok(validItemIds.size >= 20, `expected fantasy-basic item definitions, got ${validItemIds.size}`);

  const payloads = fe.listDornhainPregenPersistencePayloads();
  assert.equal(payloads.length, 4, 'FE must export exactly 4 canonical heroes');

  // 2. Import host canonical hero sheets & inventory/ability validators
  const hostSheets = await import(
    pathToFileURL(
      path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/canonical-hero-sheets.ts'),
    ).href
  );
  const { isHostInventoryV2State } = await import(
    pathToFileURL(path.join(root, 'server/src/modules/inventory/internal/inventory-v2-shape.ts')).href
  );
  const { isValidAbilityBuildShape } = await import(
    pathToFileURL(path.join(root, 'server/src/modules/character/internal/character-sheet-store.ts')).href
  );

  // 3. Full deep FE ↔ Host parity + Core rules + valid items + normalizer round-trip
  for (const exp of EXPECTED_HEROES) {
    const feHero = payloads.find((p) => p.tcSourceId === exp.sourceId);
    assert.ok(feHero, `missing FE hero ${exp.name}`);
    assert.equal(feHero.name, exp.name);
    assert.equal(feHero.race, exp.race);
    assert.equal(feHero.level, 1);
    assert.equal(feHero.sagatreeProfile.archetype, exp.arch);
    assert.equal(feHero.sagatreeProfile.essence, exp.ess);
    assert.equal(feHero.sagatreeProfile.abilityCatalogVersion, 'v0.1-playtest');
    assert.equal(feHero.sagatreeProfile.level1EssenceAbilityId, exp.lv1);
    assert.equal(feHero.starterItems.length, exp.itemCount, `${exp.name} FE starterItems count`);

    const hostHero = hostSheets.buildCanonicalHeroSeedBundle(exp.sourceId, 'burg:16');
    assert.ok(hostHero, `missing host hero ${exp.name}`);
    assert.equal(hostHero.displayName, feHero.name);
    assert.equal(hostHero.race, feHero.race);
    assert.equal(hostHero.level, 1);
    assert.equal(hostHero.classLabel, feHero.class);
    assert.equal(hostHero.sheet.class, feHero.class);
    assert.equal(hostHero.description, feHero.description);
    assert.equal(hostHero.sheet.nativeAssetId, feHero.assetId);
    assert.deepEqual(hostHero.sheet.attributes, {
      strength: feHero.attributes.strength,
      dexterity: feHero.attributes.dexterity,
      endurance: feHero.attributes.endurance,
      mind: feHero.attributes.mind,
      perception: feHero.attributes.perception,
      charisma: feHero.attributes.charisma,
    });
    assert.deepEqual(hostHero.sheet.skills, feHero.skills);
    assert.deepEqual(
      hostHero.sheet.sagatreeProfile,
      feHero.sagatreeProfile,
      `${exp.name} full sagatreeProfile FE↔Host parity`,
    );

    const hydrated = norm.normalizeSagaTreeProfile(hostHero.sheet.sagatreeProfile);
    assert.ok(hydrated, `${exp.name} normalizeSagaTreeProfile must succeed`);
    assert.equal(hydrated.archetype, exp.arch);
    assert.equal(hydrated.essence, exp.ess);
    assert.equal(hydrated.abilityCatalogVersion, 'v0.1-playtest');
    assert.equal(hydrated.level1EssenceAbilityId, exp.lv1);

    assert.equal(isValidAbilityBuildShape(1, hostHero.sheet), true, `${exp.name} host ability shape valid`);
    assert.equal(isHostInventoryV2State(hostHero.inventoryV2), true, `${exp.name} host inventory v2 valid`);

    const hostItems = hostHero.inventoryV2.baseSlots
      .filter((id) => id !== null)
      .map((id) => hostHero.inventoryV2.instances[id]);
    assert.equal(hostItems.length, exp.itemCount, `${exp.name} exact inventory instance count`);
    for (let i = 0; i < exp.itemCount; i += 1) {
      const f = feHero.starterItems[i];
      const h = hostItems[i];
      assert.ok(validItemIds.has(f.definitionId), `${exp.name} unknown item def ${f.definitionId}`);
      assert.equal(h.definitionId, f.definitionId, `${exp.name} item[${i}] definitionId`);
      assert.equal(h.customName, f.customName, `${exp.name} item[${i}] customName`);
      assert.equal(h.quantity, f.quantity, `${exp.name} item[${i}] quantity`);
      assert.equal(h.notes ?? undefined, f.notes ?? undefined, `${exp.name} item[${i}] notes`);
    }

    assert.equal(Object.keys(hostHero.inventoryV2.equipment).length, 0, `${exp.name} starts unequipped`);
    assert.equal(hostHero.sheet.appearance?.clothing, exp.clothing, `${exp.name} top-level CC-09B starter outfit`);
    assert.equal(hostHero.sheet.appearance?.avatar?.traits?.clothing, exp.clothing, `${exp.name} CC-09B starter outfit`);
    assert.equal(hostHero.sheet.appearance?.avatar?.traits?.accessory, 'none', `${exp.name} zero baked accessory`);

    // Alias lookup for both tc-ch-* and pregen.*
    const aliases = portraits.sagatreeNativePregenAliasIdsByName(exp.name);
    assert.ok(aliases.includes(exp.sourceId) && aliases.includes(feHero.assetId), `${exp.name} alias IDs`);
  }

  // 4. Prototype-key safety on portrait ID & name helpers
  for (const bad of ['__proto__', 'constructor', 'toString', 'valueOf']) {
    assert.equal(portraits.isSagatreeNativePregenId(bad), false);
    assert.equal(portraits.sagatreeNativePregenPortraitUrl(bad), null);
    assert.equal(portraits.sagatreeNativePregenIdByName(bad), null);
    assert.deepEqual(portraits.sagatreeNativePregenAliasIdsByName(bad), []);
  }

  // 5. Verify zero obsolete pregen names in default fixture packs & domain exports
  const packJson = fs.readFileSync(path.join(root, '.qa/fixtures/auenwelt-v1/characters/pack.json'), 'utf8');
  const roleJson = fs.readFileSync(path.join(root, '.qa/fixtures/auenwelt-v1/role-placement.json'), 'utf8');
  const loreJson = fs.readFileSync(path.join(root, '.qa/fixtures/auenwelt-v1/lore/pack.json'), 'utf8');
  const portraitSrc = fs.readFileSync(
    path.join(root, 'src/domains/character/use-cases/sagatree-native-pregen-portraits.ts'),
    'utf8',
  );
  for (const bad of OBSOLETE_NAMES) {
    assert.equal(packJson.includes(bad), false, `pack.json must not contain obsolete ${bad}`);
    assert.equal(roleJson.includes(bad), false, `role-placement.json must not contain obsolete ${bad}`);
    assert.equal(loreJson.includes(bad), false, `lore/pack.json must not contain obsolete ${bad}`);
    assert.equal(
      portraitSrc.toLowerCase().includes(bad.toLowerCase()),
      false,
      `sagatree-native-pregen-portraits.ts must not contain obsolete ${bad}`,
    );
  }

  console.log('PASS: terra-cona-4-heroes.self-test (4/4 canonical heroes, deep FE↔Host parity, Inventory v2, normalizer, zero obsolete defaults)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
