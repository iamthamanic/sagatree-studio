#!/usr/bin/env node
/**
 * cc-11-s3-13slot-equipment-posture-bridge.self-test — Fail-closed checks for CC-11 Slice 3 (#1518):
 * 1. Exact 13 canonical EQUIPMENT_SLOTS, lossless legacy `body` -> `torsoOuter` migration,
 *    `clothing` item type, `back`-slot container equip + live `containers[instanceId]` capacity.
 * 2. `CORE_CATALOG_SIZE === 36` preserved; 27 hero-modular-catalog defs (20 clothing/armor +
 *    6 starter weapons/items + traveler-backpack); `createStarterCharacterInventory()` pre-equipped.
 * 3. `projectInventoryToModularWardrobe`, `projectInventoryToRigidVisuals`, `resolveBuiltinEquipmentGlbUrl`,
 *    and `syncWardrobeFromEquipmentDiff` (incl. unequip clearing stale slot).
 * 4. `resolveEffectiveBodyMorphWeights` caps combined torso/muscle stacking per species.
 * 5. Retired `transfer_meshy_hero.py` & 12 CC-10 whole-body GLBs absent; 12 new modular GLBs
 *    (<= 2.5 MiB, Meshopt, neutral_bone=0) & 7 rigid GLBs (<= 1.5 MiB, Meshopt, buffers=2) valid.
 * 6. All 4 canonical Terra Cona heroes genuinely equipped in 13-slot `canonical-hero-sheets.ts`
 *    (incl. dual-wield shortswords, brenna-runegauntlet on `special`, Selino's `back`-slot satchel).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc11s3-self-test-'));

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1-4. Bundle pure domain modules directly (zero mocks/stubs needed)
  const out = path.join(tmpDir, 'bundle.mjs');
  await esbuild.build({
    stdin: {
      contents: `
        export * from './src/domains/character/inventory-v2/index.ts';
        export * from './src/domains/character/avatar/inventory-avatar-bridge.ts';
        export * from './src/domains/character/avatar/body-morph-balance.ts';
        export { getBuiltinStandardDefinition } from './src/domains/items/index.ts';
        export { resolveInventoryArmorOutfitId } from './src/infrastructure/character/avatar/trait-asset-allowlist.ts';
      `,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: out,
    logLevel: 'silent',
  });
  const m = await import(pathToFileURL(out).href);

  // 1. Exact 13 slots
  assert.deepEqual(m.EQUIPMENT_SLOTS, [
    'head', 'torsoInner', 'torsoOuter', 'hands', 'belt', 'legs', 'feet',
    'back', 'mainHand', 'offHand', 'accessory1', 'accessory2', 'special',
  ]);
  assert.equal(m.CORE_CATALOG_SIZE, 36);
  assert.equal(m.listHeroModularItemDefinitions().length, 27);
  assert.equal(m.normalizeEquipmentSlot('body'), 'torsoOuter');
  assert.equal(m.normalizeEquipmentSlot('belt'), 'belt');

  // Legacy body -> torsoOuter migration (lossless, both normalizeInventory & migrateLegacyEquipmentSlots)
  const lookup = m.lookupWithHeroModularCatalog(m.getCoreItemDefinition);
  const legacyState = {
    schemaVersion: 1,
    instances: {
      arm1: { instanceId: 'arm1', definitionId: 'core.armor.light', quantity: 1 },
    },
    baseSlots: Array.from({ length: 20 }, () => null),
    containers: {},
    equipment: { body: 'arm1' },
    quickSlots: [null, null, null, null],
    legacyOverflow: [],
  };
  const migratedRead = m.migrateLegacyEquipmentSlots(legacyState);
  assert.equal(migratedRead.equipment.torsoOuter, 'arm1');
  assert.equal(migratedRead.equipment.body, undefined);
  const legacyCollision = {
    ...legacyState,
    instances: {
      arm1: { instanceId: 'arm1', definitionId: 'core.armor.light', quantity: 1 },
      arm2: { instanceId: 'arm2', definitionId: 'core.armor.light', quantity: 1 },
    },
    equipment: { body: 'arm1', torsoOuter: 'arm2' },
  };
  const migratedCollision = m.migrateLegacyEquipmentSlots(legacyCollision);
  assert.equal(migratedCollision.equipment.torsoOuter, 'arm2');
  assert.equal(migratedCollision.equipment.body, undefined);
  assert.equal(migratedCollision.baseSlots[0], 'arm1', 'occupied torsoOuter must spill legacy body item to baseSlots');
  const migrated = m.normalizeInventory({ ...legacyState, schemaVersion: 2 }, lookup);
  assert.equal(migrated.state.equipment.torsoOuter, 'arm1');
  assert.equal(migrated.state.equipment.body, undefined);

  // isInventoryV2State must reject legacy `{ capacity, slots }` container objects
  assert.equal(
    m.isInventoryV2State({
      ...legacyState,
      containers: { sat1: { capacity: 4, slots: [null, null, null, null] } },
    }),
    false,
    'isInventoryV2State must reject non-array container entries',
  );

  // Starter inventory keeps new characters clothed
  const starter = m.createStarterCharacterInventory();
  assert.ok(starter.equipment.torsoInner, 'starter must equip torsoInner');
  assert.ok(starter.equipment.legs, 'starter must equip legs');
  assert.ok(starter.equipment.feet, 'starter must equip feet');
  const starterWardrobe = m.projectInventoryToModularWardrobe(starter, undefined);
  assert.deepEqual(starterWardrobe, {
    top: 'oren-shirt',
    bottom: 'mira-trousers-beltless',
    boots: 'mira-boots',
  });

  // Back-slot container equip + live capacity
  const satState = m.createEmptyInventory();
  satState.instances.sat1 = { instanceId: 'sat1', definitionId: 'hero.container.selino-satchel', quantity: 1 };
  satState.baseSlots[0] = 'sat1';
  const eqSat = m.equipItem(satState, lookup, 'sat1', 'back', 3);
  assert.equal(eqSat.ok, true, `equipping satchel on back failed: ${eqSat.ok ? '' : eqSat.reason}`);
  assert.equal(eqSat.state.equipment.back, 'sat1');

  // Bridge projection + hidden slots + unequip diff sync
  const hiddenWardrobe = m.projectInventoryToModularWardrobe(starter, ['torsoInner']);
  assert.equal(hiddenWardrobe?.top, undefined);
  assert.equal(hiddenWardrobe?.bottom, 'mira-trousers-beltless');
  assert.equal(m.resolveBuiltinEquipmentGlbUrl('model3d:builtin/mira-dagger'), '/assets/avatars/equipment/mira-dagger.glb');
  assert.equal(m.resolveBuiltinEquipmentGlbUrl('model3d:builtin/../evil'), null);

  const unequipped = m.unequipItem(starter, 'torsoInner');
  assert.equal(unequipped.ok, true);
  const diff = m.syncWardrobeFromEquipmentDiff(
    { top: 'oren-shirt', bottom: 'mira-trousers-beltless', boots: 'mira-boots' },
    starter,
    unequipped.state,
  );
  assert.equal(diff.changed, true);
  assert.equal(diff.nextWardrobe?.top, undefined, 'unequipping torsoInner must clear stale wardrobe.top');
  assert.equal(diff.nextWardrobe?.bottom, 'mira-trousers-beltless');

  // Rigid projection + offHand Euler Y/Z mirroring + hero.* legacy overlay guard
  const rigState = m.createEmptyInventory();
  rigState.instances.d1 = { instanceId: 'd1', definitionId: 'hero.weapon.mira-dagger', quantity: 1 };
  rigState.instances.s1 = { instanceId: 's1', definitionId: 'hero.container.selino-satchel', quantity: 1 };
  rigState.instances.sw1 = { instanceId: 'sw1', definitionId: 'hero.weapon.oren-shortsword', quantity: 1 };
  rigState.instances.sw2 = { instanceId: 'sw2', definitionId: 'hero.weapon.oren-shortsword', quantity: 1 };
  rigState.equipment = { mainHand: 'd1', back: 's1' };
  const rigidVis = m.projectInventoryToRigidVisuals(rigState, undefined);
  assert.equal(rigidVis.length, 2);
  assert.equal(m.projectInventoryToRigidVisuals(rigState, ['back']).length, 1);
  const dualVis = m.projectInventoryToRigidVisuals(
    { instances: rigState.instances, equipment: { mainHand: 'sw1', offHand: 'sw2' } },
    undefined,
  );
  const mainSw = dualVis.find((v) => v.primarySlot === 'mainHand');
  const offSw = dualVis.find((v) => v.primarySlot === 'offHand');
  const wrapRad = (rad) => Math.atan2(Math.sin(rad), Math.cos(rad));
  assert.equal(offSw.transform.position[0], -mainSw.transform.position[0]);
  assert.equal(offSw.transform.position[1], mainSw.transform.position[1]);
  assert.equal(offSw.transform.position[2], mainSw.transform.position[2]);
  assert.deepEqual(offSw.transform.scale, mainSw.transform.scale);
  assert.ok(Math.abs(offSw.transform.rotationEuler[0] - wrapRad(mainSw.transform.rotationEuler[0])) < 1e-6);
  assert.ok(Math.abs(offSw.transform.rotationEuler[1] - wrapRad(-mainSw.transform.rotationEuler[1])) < 1e-6);
  assert.ok(Math.abs(offSw.transform.rotationEuler[2] - wrapRad(-mainSw.transform.rotationEuler[2])) < 1e-6);
  assert.equal(
    m.resolveInventoryArmorOutfitId({ id: 'hero.clothing.mira-petrol-coat', name: 'Salzwege-Mantel (Mira)', category: 'clothing' }),
    null,
    'CC-11 modular hero.* items must never trigger legacy CC-03 armor overlay',
  );
  assert.equal(
    m.resolveInventoryArmorOutfitId({ id: 'hero.armor.brenna-chestplate', name: 'Schmiede-Brustpanzer (Brenna)', category: 'armor' }),
    null,
    'CC-11 modular hero.* armor must never trigger legacy CC-03 armor overlay',
  );

  // Morph balance caps
  const dwarfOut = m.resolveEffectiveBodyMorphWeights(
    { build: 1, muscularity: 1, muscleDefinition: 1, chestMuscle: 1, absDefinition: 1, backMuscle: 1 },
    'dwarf',
  );
  const dwarfSum = Object.values(dwarfOut).reduce((s, v) => s + Math.max(0, v), 0);
  assert.ok(dwarfSum <= 1.46, `dwarf torso/muscle morph sum must be capped <= 1.45, got ${dwarfSum}`);
  console.log('✓ 13-slot domain, legacy migration, starter inventory, live equip/unequip bridge & morph caps verified');

  // 5. Retired CC-10 artifacts gone; 12 new modular + 7 rigid GLBs valid
  assert.equal(fs.existsSync(path.join(root, 'scripts/blender/transfer_meshy_hero.py')), false);
  for (const old of ['mira-coat', 'oren-brigandine', 'brenna-cuirass', 'selino-diplomat']) {
    for (const v of ['feminine', 'masculine', 'neutral']) {
      assert.equal(fs.existsSync(path.join(root, `public/assets/avatars/wearables/outfits/${old}/${v}.glb`)), false);
    }
  }
  const newMod = [
    'wearables/modular/bottom/mira-trousers-beltless',
    'wearables/modular/belt/mira-belt',
    'wearables/modular/top/oren-shirt',
    'wearables/modular/belt/selino-sash',
  ];
  for (const d of newMod) {
    for (const v of ['feminine', 'masculine', 'neutral']) {
      const { bytes, gltf } = readGlbJson(path.join(root, 'public/assets/avatars', d, `${v}.glb`));
      assert.ok(bytes <= 2.5 * 1024 * 1024, `${d}/${v}.glb exceeds 2.5 MiB`);
      assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'));
      assert.equal((gltf.nodes ?? []).filter((n) => n.name === 'neutral_bone').length, 0);
      assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated');
    }
  }
  const rigids = [
    'mira-dagger', 'oren-shortsword', 'brenna-runehammer', 'brenna-runegauntlet',
    'selino-amulet', 'selino-satchel', 'traveler-backpack',
  ];
  for (const slug of rigids) {
    const { bytes, gltf } = readGlbJson(path.join(root, 'public/assets/avatars/equipment', `${slug}.glb`));
    assert.ok(bytes <= 1.5 * 1024 * 1024, `${slug}.glb exceeds 1.5 MiB`);
    assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'));
    assert.equal(gltf.buffers?.length, 2, `${slug}.glb must use buffers=2 virtual fallback`);
    assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated');
  }
  console.log('✓ 12 retired CC-10 GLBs + transfer_meshy_hero.py removed; 12 modular + 7 rigid GLBs valid');

  // 6. All 4 canonical heroes genuinely equipped in canonical-hero-sheets.ts
  const hostSheets = await import(
    pathToFileURL(
      path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/canonical-hero-sheets.ts'),
    ).href
  );
  const mira = hostSheets.buildCanonicalHeroSeedBundle('tc-ch-mira-kelisan', 'burg:16');
  const oren = hostSheets.buildCanonicalHeroSeedBundle('tc-ch-oren-vandark', 'burg:16');
  const brenna = hostSheets.buildCanonicalHeroSeedBundle('tc-ch-brenna-steelsong', 'burg:16');
  const selino = hostSheets.buildCanonicalHeroSeedBundle('tc-ch-selino-drae', 'burg:16');
  assert.equal(mira.inventoryV2.equipment.belt, 'mira-eq-belt');
  assert.equal(mira.inventoryV2.equipment.mainHand, 'mira-item-dagger');
  assert.equal(oren.inventoryV2.equipment.mainHand, 'oren-item-sword-1');
  assert.equal(oren.inventoryV2.equipment.offHand, 'oren-item-sword-2');
  assert.equal(brenna.inventoryV2.equipment.special, 'brenna-item-bracer');
  assert.equal(selino.inventoryV2.equipment.back, 'selino-item-satchel');
  const selinoSatchelSlots = selino.inventoryV2.containers['selino-item-satchel'];
  assert.ok(Array.isArray(selinoSatchelSlots), 'selino satchel container must be a slot array');
  assert.equal(selinoSatchelSlots.length, 4, 'selino satchel container must have 4 slots');
  assert.equal(selinoSatchelSlots[0], 'selino-item-folder', 'selino folder must start inside satchel');
  // Host allowlist exact 1:1 parity with FE hero catalog
  const hostShape = await import(
    pathToFileURL(path.join(root, 'server/src/modules/inventory/internal/inventory-v2-shape.ts')).href
  );
  const feHeroIds = new Set(m.listHeroModularItemDefinitions().map((d) => d.id));
  assert.equal(hostShape.HOST_BUILTIN_HERO_DEFINITION_IDS.size, feHeroIds.size, 'host/FE hero.* count parity');
  for (const id of feHeroIds) {
    assert.equal(hostShape.HOST_BUILTIN_HERO_DEFINITION_IDS.has(id), true, `missing host allowlist id: ${id}`);
  }
  // Standard container snapshots keep equipSlots in sync with Core archetypes
  assert.deepEqual(m.getBuiltinStandardDefinition('builtin.fantasy.belt-pouch')?.equipSlots, ['belt']);
  assert.deepEqual(m.getBuiltinStandardDefinition('builtin.fantasy.backpack')?.equipSlots, ['back']);
  assert.deepEqual(m.getBuiltinStandardDefinition('builtin.contemporary.backpack')?.equipSlots, ['back']);
  const heroFullLookup = (id) => lookup(id) ?? m.getBuiltinStandardDefinition(id);
  for (const [heroName, bundle] of [['mira', mira], ['oren', oren], ['brenna', brenna], ['selino', selino]]) {
    assert.equal(m.isInventoryV2State(bundle.inventoryV2), true, `${heroName} inventoryV2 must pass isInventoryV2State`);
    const cloned = m.cloneInventory(bundle.inventoryV2);
    const report = m.validateInventory(cloned, heroFullLookup);
    assert.equal(report.ok, true, `${heroName} inventoryV2 validateInventory failed: ${JSON.stringify(report.findings)}`);
  }
  console.log('✓ 4/4 canonical heroes genuinely equipped in 13-slot inventory_v2 (incl. dual-wield & back container)');
  console.log('PASS: cc-11-s3-13slot-equipment-posture-bridge.self-test');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
