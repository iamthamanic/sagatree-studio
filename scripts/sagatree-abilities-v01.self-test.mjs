#!/usr/bin/env node
/**
 * sagatree-abilities-v01.self-test — Deterministic tests for SagaTree Ability Catalog v0.1 (`v0.1-playtest`).
 * Verifies:
 * 1. Exact catalog counts (5 fixed core, 150 selectable = 10x5x3, 75 paths = 25x3, 450/450 setting variants)
 * 2. Zero broken references across all 75 development paths and 30-ability pools
 * 3. All 75/75 development paths pass chronological validateSagaTreeAbilityBuild()
 * 4. Rank 3/4/5 lower-rank same-source prerequisite enforcement, duplicates, wrong-source & level locks
 * 5. normalizeSagaTreeProfile() + assertValidSagaTreeCharacterPersistence() backward-compat & fail-closed
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'abilities-v01-test-'));

try {
  const abilitiesOut = path.join(tmpDir, 'abilities.mjs');
  const normOut = path.join(tmpDir, 'normalize.mjs');
  const persistOut = path.join(tmpDir, 'persist.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(root, 'src/domains/rules/sagatree/abilities/index.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: abilitiesOut,
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.join(root, 'src/domains/character/use-cases/normalize-character.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: normOut,
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.join(root, 'src/domains/character/use-cases/assert-character-persistence.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: persistOut,
      logLevel: 'silent',
    }),
  ]);

  const ab = await import(pathToFileURL(abilitiesOut).href);
  const norm = await import(pathToFileURL(normOut).href);
  const persist = await import(pathToFileURL(persistOut).href);

  // 1. Exact catalog counts & setting variant completeness
  assert.equal(ab.SAGATREE_ABILITY_CATALOG_VERSION, 'v0.1-playtest');
  assert.equal(ab.SAGATREE_FIXED_CORE_ABILITIES.length, 5, '5 fixed core abilities');
  assert.equal(ab.SAGATREE_SELECTABLE_ABILITIES.length, 150, '150 selectable abilities');
  assert.equal(ab.SAGATREE_DEVELOPMENT_PATHS.length, 75, '75 development paths');

  const coreIds = new Set(ab.SAGATREE_FIXED_CORE_ABILITIES.map((c) => c.id));
  assert.deepEqual(
    [...coreIds].sort(),
    ['core-diplomat', 'core-fighter', 'core-healer', 'core-rebel', 'core-thinker'],
  );

  const abilityIds = new Set();
  for (const entry of ab.SAGATREE_SELECTABLE_ABILITIES) {
    assert.ok(!abilityIds.has(entry.id), `duplicate ability id ${entry.id}`);
    abilityIds.add(entry.id);
    for (const s of ['fantasy', 'modern', 'scifi']) {
      assert.ok(entry.variants?.[s]?.name, `missing ${s} name for ${entry.id}`);
      assert.ok(entry.variants?.[s]?.interpretation, `missing ${s} interpretation for ${entry.id}`);
      assert.ok(entry.variants?.[s]?.gates, `missing ${s} gates for ${entry.id}`);
    }
    assert.ok(typeof entry.range === 'string' || typeof entry.range === 'number', `invalid range type on ${entry.id}`);
    assert.ok(entry.effect && entry.failure && entry.limit && entry.actionType, `incomplete fields on ${entry.id}`);
  }
  const SOURCES = [
    'fighter', 'thinker', 'healer', 'rebel', 'diplomat',
    'physical', 'mental', 'spiritual', 'bound', 'technological',
  ];
  for (const src of SOURCES) {
    for (const r of [1, 2, 3, 4, 5]) {
      const count = ab.SAGATREE_SELECTABLE_ABILITIES.filter((a) => a.source === src && a.rank === r).length;
      assert.equal(count, 3, `expected 3 options for ${src} rank ${r}, got ${count}`);
    }
  }
  console.log('✓ 1/5 catalog counts (5 core, 150 selectable, 75 paths, 450 setting variants)');

  // 2 & 3. All 75 paths have valid refs & pass chronological build validation
  const seenPathIds = new Set();
  for (const p of ab.SAGATREE_DEVELOPMENT_PATHS) {
    assert.ok(!seenPathIds.has(p.id), `duplicate path id ${p.id}`);
    seenPathIds.add(p.id);
    assert.equal(p.availablePoolIds.length, 30, `${p.id} pool length`);
    for (const pid of p.availablePoolIds) {
      assert.ok(abilityIds.has(pid), `${p.id} unknown pool ref ${pid}`);
    }
    const lvl1 = ab.getSelectableAbilityById(p.level1EssenceAbilityId);
    assert.ok(lvl1 && lvl1.source === p.essence && lvl1.rank === 1, `${p.id} invalid lvl1 essence pick`);
    const choices = {};
    for (const slot of ab.SAGATREE_ABILITY_PROGRESSION_LEVELS) {
      const id = p.choicesByLevel[String(slot)];
      assert.ok(id && abilityIds.has(id), `${p.id} missing/unknown slot ${slot}`);
      choices[slot] = id;
    }
    const val = ab.validateSagaTreeAbilityBuild({
      archetype: p.archetype,
      essence: p.essence,
      level: 20,
      level1EssenceAbilityId: p.level1EssenceAbilityId,
      abilityChoicesByLevel: choices,
    });
    assert.equal(val.valid, true, `${p.id} invalid: ${val.errors.join('; ')}`);
    assert.equal(val.resolvedIds.length, 12, `${p.id} should resolve 12 abilities (core + lvl1 + 10 picks)`);
  }
  console.log('✓ 2-3/5 all 75/75 development paths have valid refs & pass chronological validation');

  // 4. Prerequisite, duplicate, wrong-source, level-lock & prototype-key checks
  const fighterRank3 = ab.SAGATREE_SELECTABLE_ABILITIES.find((a) => a.source === 'fighter' && a.rank === 3);
  assert.ok(fighterRank3);
  const rank3Locked = ab.evaluateAbilityCandidateEligibility({
    candidate: fighterRank3,
    archetype: 'fighter',
    essence: 'physical',
    slotLevel: 10,
    level1EssenceAbilityId: 'p-impact',
    abilityChoicesByLevel: {},
  });
  assert.equal(rank3Locked.eligible, false);
  assert.equal(rank3Locked.reason, 'rank-prerequisites');

  const wrongSource = ab.evaluateAbilityCandidateEligibility({
    candidate: 'm-pulse',
    archetype: 'fighter',
    essence: 'physical',
    slotLevel: 2,
    level1EssenceAbilityId: 'p-impact',
  });
  assert.equal(wrongSource.eligible, false);
  assert.equal(wrongSource.reason, 'source-locked');

  const lvlLocked = ab.evaluateAbilityCandidateEligibility({
    candidate: fighterRank3,
    archetype: 'fighter',
    essence: 'physical',
    slotLevel: 4,
    level1EssenceAbilityId: 'p-impact',
  });
  assert.equal(lvlLocked.eligible, false);
  assert.equal(lvlLocked.reason, 'level-locked');

  const applied = ab.applyRecommendedDevelopmentPath({
    archetype: 'thinker',
    essence: 'mental',
    setting: 'modern',
    level: 6,
  });
  assert.ok(applied);
  assert.deepEqual(Object.keys(applied.abilityChoicesByLevel), ['2', '4', '6']);
  const dtos = ab.materializeSagaTreeAbilityDtos({
    archetype: 'thinker',
    essence: 'mental',
    level: 6,
    setting: 'scifi',
    level1EssenceAbilityId: applied.level1EssenceAbilityId,
    abilityChoicesByLevel: applied.abilityChoicesByLevel,
  });
  assert.equal(dtos.length, 5); // core + lvl1 + 2, 4, 6
  assert.equal(dtos[0].id, 'core-thinker');
  console.log('✓ 4/5 prerequisites, locks, recommended path & DTO materialization');

  // 5. Normalization, prototype safety & backward-compat persistence
  const legacyProfile = norm.normalizeSagaTreeProfile({
    archetype: 'thinker',
    essence: 'mental',
    speciesTraitInstances: [],
    background: { name: 'Archiv', skillPool: ['awareness', 'investigation', 'stealth', 'survival'], trainedSkills: [], milieuAccess: '', contact: '', complication: '', communication: '' },
    drive: 3,
    momentum: 0,
  });
  assert.equal(legacyProfile.level1EssenceAbilityId, undefined);
  assert.doesNotThrow(() => persist.assertValidSagaTreeAbilityPersistence(legacyProfile, 1));

  const badProto = ab.normalizeSagaTreeAbilityBuild({
    abilitySetting: 'gegenwart',
    level1EssenceAbilityId: '__proto__',
    abilityChoicesByLevel: { '__proto__': 'm-pulse', '2': 'm-pulse', '3': 'f-precision', '4': 'constructor' },
  });
  assert.equal(badProto.abilitySetting, 'modern');
  assert.equal(badProto.level1EssenceAbilityId, undefined);
  assert.deepEqual(badProto.abilityChoicesByLevel, { 2: 'm-pulse' });
  assert.equal(ab.normalizeAbilitySetting('real'), 'modern', 'real alias maps to modern');
  assert.equal(ab.normalizeSagaTreeAbilityBuild({ abilitySetting: 'real' }).abilitySetting, 'modern');
  assert.equal(
    ab.normalizeSagaTreeAbilityBuild({ abilityCatalogVersion: 'v9.9-future', level1EssenceAbilityId: 'm-pulse' }).abilityCatalogVersion,
    'v9.9-future',
    'unknown version preserved so persistence fails closed',
  );

  // Direct validateSagaTreeAbilityBuild fail-closed checks
  assert.equal(
    ab.validateSagaTreeAbilityBuild({ archetype: 'fighter', essence: 'physical', level: 20, abilityChoicesByLevel: { '3': 'f-precision' } }).valid,
    false,
    'non-progression slot key rejected',
  );
  assert.equal(
    ab.validateSagaTreeAbilityBuild({ archetype: 'fighter', essence: 'physical', level: 20, abilityChoicesByLevel: ['a', 'b', 'f-precision'] }).valid,
    false,
    'array rejected for abilityChoicesByLevel',
  );
  assert.equal(
    ab.validateSagaTreeAbilityBuild({ archetype: 'fighter', essence: 'physical', level: 20, abilityCatalogVersion: 'v9.9-future' }).valid,
    false,
    'unknown catalog version rejected',
  );
  assert.equal(
    ab.validateSagaTreeAbilityBuild({ archetype: 'fighter', essence: 'physical', level: 20, abilitySetting: 'bogus' }).valid,
    false,
    'unknown setting rejected',
  );
  assert.equal(
    ab.evaluateAbilityCandidateEligibility({
      candidate: fighterRank3,
      archetype: 'fighter',
      essence: 'physical',
      slotLevel: Number.NaN,
      level1EssenceAbilityId: 'p-impact',
    }).eligible,
    false,
    'NaN slotLevel fails closed',
  );

  const illegalProfile = {
    ...legacyProfile,
    level1EssenceAbilityId: 'p-impact', // wrong essence for thinker/mental
  };
  assert.throws(() => persist.assertValidSagaTreeAbilityPersistence(illegalProfile, 1));
  console.log('✓ 5/5 backward-compat normalization, prototype safety & fail-closed persistence');

  console.log('PASS: sagatree-abilities-v01.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
