#!/usr/bin/env node
/**
 * auenwelt-provision.self-test — Terra Cona owner-scoped provision + content pack + isolation.
 * Location: scripts/auenwelt-provision.self-test.mjs
 */
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const persistenceUrl = pathToFileURL(join(root, 'server/src/persistence/index.ts')).href;
const cmdUrl = pathToFileURL(
  join(root, 'server/src/application/commands/provision_auenwelt_test_saga.ts'),
).href;
const legacyUrl = pathToFileURL(
  join(
    root,
    'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/legacy-fixture-ownership.ts',
  ),
).href;

const { bootstrapHostPersistence } = await import(persistenceUrl);
const { provision_auenwelt_test_saga } = await import(cmdUrl);
const {
  AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS,
  AUENWELT_PREVIOUS_NPC_PAYLOADS,
} = await import(legacyUrl);

const PREVIOUS_VLONVHEL_LORE_BODY = `Vlonvhel liegt im **Principality of Rhauzelyrr** und ist die größte Siedlung der Terra-Cona-Hierarchie. Die Stadt staffelt sich in Terrassen über dem Hafen: unten Kais und Speicher, darüber Märkte, oben die Laternenhallen des Fürstenhofs.

Die Stadtwache trägt messingene Quasten und prüft Fracht eher als Gesichter. Wer neu ankommt, sucht zuerst die **Herberge zum Glockensteg** am oberen Markt — ein Demo-Haus unter der Hauptstadt, dessen Gastraum als Einstieg in die Testreise dient.

Vlonvhel ist kein Brückendorf und keine Kopie eines anderen Startorts. Namen, Wache und Herberge gehören zu dieser Stadt.

Siehe [[Herberge zum Glockensteg]], [[Hafenwache von Vlonvhel]] und [[Principality of Rhauzelyrr]].`;
const PREVIOUS_CROWNS_LORE_BODY = `Terra Cona kennt keine Kontinentalregierung. Dreiundzwanzig Kronen — Kaiserreiche, Königreiche, Theokratien, Großherzogtümer, Fürstentümer, ein Herzogtum und die Republik Ledsland — schließen befristete Wegfrieden.

Vlonvhel gilt als größte Hauptstadt, nicht als Welthauptstadt. Wer hier Macht ausübt, tut es über Hafen, Markt und Laternensteuer, nicht über einen Thron für ganz Terra Cona.

Die Staatenliste folgt der Azgaar-Hierarchie: unter anderem Emirate of Turiyya, Raudnoran Theocracy, Ologdurbuz Empire, Glastardh Empire und Principality of Rhauzelyrr.`;

const DORHAIN_COPY_NAMES = [
  'Kael Softstep',
  'Seris Vale',
  'Orrin Ashveil',
  'Wirtin Mara',
  'Stadtwache Torm',
  'Bandit Rusk',
  'Banditin Vexa',
  'Dornhain Timber Wolf',
  'Whisper Road Bandit',
];

const work = mkdtempSync(join(tmpdir(), 'auenwelt-prov-'));
const dataDir = join(work, 'data');
mkdirSync(dataDir);

try {
  const boot = bootstrapHostPersistence({
    dataDir,
    migrationsDir: join(root, 'server/migrations'),
  });
  assert(boot.ok, `bootstrap: ${boot.ok ? '' : boot.error}`);
  assert(boot.schemaVersion >= 37, `schema>=37 got ${boot.schemaVersion}`);
  const db = boot.db;
  const provision = provision_auenwelt_test_saga({ db });
  const fixtureDir = join(root, '.qa/fixtures/auenwelt-v1');

  const O = { kind: 'solo-local', actorId: 'owner-auenwelt' };
  const X = { kind: 'solo-local', actorId: 'stranger-auenwelt' };

  const dry = provision(O, { dryRun: true, fixtureDir });
  assert(dry.ok, `dry-run: ${dry.ok ? '' : dry.error}`);
  assert(dry.value.dryRun === true, 'dryRun flag');
  assert(dry.value.counts.created > 0, 'dry-run would create');
  assert(
    Array.isArray(dry.value.journey) && dry.value.journey[0] === 'Terra Cona',
    'journey starts with Terra Cona',
  );

  const worldsBefore = db.prepare(`SELECT COUNT(*) AS n FROM worlds`).get().n;
  assert(worldsBefore === 0, 'dry-run must not write worlds');

  const first = provision(O, { dryRun: false, fixtureDir });
  assert(first.ok, `first: ${first.ok ? '' : first.error}`);
  assert(first.value.created === true, 'first creates');
  assert(first.value.worldId, 'worldId');
  assert(first.value.projectId, 'projectId');
  assert(/^WO-/.test(first.value.worldPublicId) || first.value.worldPublicId.length > 0, 'world public');
  assert(/^SA-/.test(first.value.projectPublicId), `project public ${first.value.projectPublicId}`);

  const places = db
    .prepare(
      `SELECT name, kind, seed_key, status FROM world_places WHERE world_profile_id = ? ORDER BY sort_order`,
    )
    .all(first.value.worldId);
  const activePlaces = places.filter((p) => p.status !== 'archived');
  assert(activePlaces.length >= 560, `places>=560 got ${activePlaces.length}`);
  assert(activePlaces.some((p) => p.name === 'Glastard'), 'Glastard country');
  assert(activePlaces.some((p) => p.name === 'Osmokan'), 'Osmokan country');
  assert(activePlaces.some((p) => p.name === 'Dornell'), 'Dornell capital');
  assert(!activePlaces.some((p) => p.name === 'Vlonvhel'), 'no Vlonvhel display name');
  assert(!activePlaces.some((p) => p.name === 'Glastardh Empire'), 'no Glastardh Empire display name');
  assert(activePlaces.some((p) => p.name === 'Herberge (Demo)'), 'Herberge demo');
  assert(activePlaces.some((p) => p.name === 'Gastraum'), 'Gastraum place');
  assert(!activePlaces.some((p) => p.name === 'Westbogen'), 'no Westbogen');
  assert(!activePlaces.some((p) => p.name === 'Brückefurt'), 'no Brückefurt');

  const world = db
    .prepare(`SELECT title FROM worlds WHERE id = ?`)
    .get(first.value.worldId);
  assert(world?.title === 'Terra Cona', `world title Terra Cona got ${world?.title}`);

  const maps = db
    .prepare(`SELECT title, kind FROM world_atlas_maps WHERE world_profile_id = ?`)
    .all(first.value.worldId);
  assert(maps.length >= 48, `maps>=48 got ${maps.length}`);
  assert(maps.some((m) => m.title === 'Terra Cona'), 'Terra Cona map');
  assert(maps.some((m) => m.title === 'Gastraum'), 'Gastraum map');

  const gastraumMap = db
    .prepare(
      `SELECT generator_meta FROM world_atlas_maps
       WHERE world_profile_id = ? AND title = 'Gastraum' LIMIT 1`,
    )
    .get(first.value.worldId);
  const meta = JSON.parse(gastraumMap.generator_meta);
  assert(meta.unifiedCanvas?.format === 'sagatree-unified-atlas-v1', 'canvas format');
  assert(meta.demoSeed !== true && meta.unifiedCanvas?.demoSeed === false, 'demoSeed false');
  assert(Array.isArray(meta.unifiedCanvas?.rooms) && meta.unifiedCanvas.rooms.length >= 1, 'rooms');

  const vlonvhelMap = db
    .prepare(
      `SELECT m.id, m.parent_map_id, m.generator_meta, pm.generator_meta AS parent_meta
       FROM world_atlas_maps m
       JOIN world_atlas_maps pm ON pm.id = m.parent_map_id
       WHERE m.world_profile_id = ? AND m.title = 'Dornell' LIMIT 1`,
    )
    .get(first.value.worldId);
  assert(Boolean(vlonvhelMap), 'Dornell map row exists');
  const vMeta = JSON.parse(vlonvhelMap.generator_meta);
  const sMeta = JSON.parse(vlonvhelMap.parent_meta);
  const vAnchor = vMeta.mapFrame?.parentAnchor;
  const sAnchor = sMeta.mapFrame?.parentAnchor;
  assert(
    vAnchor && vAnchor.centerX === 500 && vAnchor.centerY === 500,
    `Dornell parentAnchor in state-local coords must be (500,500), got ${JSON.stringify(vAnchor)}`,
  );
  assert(
    sAnchor && Math.abs(sAnchor.centerX - 421.7) < 0.2 && Math.abs(sAnchor.centerY - 152.3) < 0.2,
    `Dornell state anchor in world coords must be ~(421.7,152.3), got ${JSON.stringify(sAnchor)}`,
  );

  // Every burg link on a state map and every capital settlement anchor must fit strictly inside 0..1000.
  const stateLinks = db
    .prepare(
      `SELECT l.anchor, p.name FROM world_place_map_links l
       JOIN world_places p ON p.id = l.place_id
       WHERE l.world_profile_id = ? AND p.kind = 'place'`,
    )
    .all(first.value.worldId);
  assert(stateLinks.length >= 500, `expected >=500 burg links got ${stateLinks.length}`);
  for (const row of stateLinks) {
    const a = JSON.parse(row.anchor);
    assert(
      a && a.x >= 0 && a.x <= 1000 && a.y >= 0 && a.y <= 1000,
      `burg ${row.name} link anchor out of 0..1000 bounds: ${row.anchor}`,
    );
  }

  const chars = db
    .prepare(`SELECT COUNT(*) AS n FROM characters WHERE owner_user_id = ? AND deleted_at IS NULL`)
    .get(O.actorId).n;
  assert(chars === 4, `canonical terra cona playable PCs=4 got ${chars}`);
  const charNames = db
    .prepare(`SELECT name, level, sheet_json, inventory_json, inventory_schema_version FROM characters WHERE owner_user_id = ? AND deleted_at IS NULL`)
    .all(O.actorId);
  for (const name of ['Mira Kelisan', 'Oren Vandark', 'Brenna Steelsong', 'Selino Drae']) {
    assert(charNames.some((c) => c.name === name), `${name} canonical PC`);
  }
  for (const obsolete of [
    'Mira Kell', 'Oren Vask', 'Selin Drae', 'Nima Holt',
    'Kael Softstep', 'Seris Vale', 'Orrin Ashveil',
    'Brenna Sturmfaust', 'Kael Schattenpfad', 'Liora Mondschein', 'Oskar Federkiel',
  ]) {
    assert(!charNames.some((c) => c.name === obsolete), `obsolete PC must be absent: ${obsolete}`);
  }
  for (const row of charNames) {
    const sheet = JSON.parse(row.sheet_json);
    assert(typeof sheet.nativeSourceId === 'string' && sheet.nativeSourceId.startsWith('tc-ch-'), 'tc-ch native id');
    assert(!sheet.copiedFrom, 'native character sheet has no copiedFrom');
    assert(row.level === 1, `${row.name} starts at level 1`);
    assert(row.inventory_schema_version === 2, `${row.name} inventory_schema_version=2`);
    assert(sheet.sagatreeProfile?.abilityCatalogVersion === 'v0.1-playtest', `${row.name} ability catalog v0.1`);
    assert(sheet.appearance?.clothing === 'none', `${row.name} top-level clothing=none (CC-11 modular)`);
    assert(sheet.appearance?.avatar?.traits?.clothing === 'none', `${row.name} traits.clothing=none (CC-11 modular)`);
    assert(sheet.appearance?.avatar?.traits?.accessory === 'none', `${row.name} zero baked accessories`);
    const inv = JSON.parse(row.inventory_json);
    assert(inv.schemaVersion === 1 && Object.keys(inv.instances).length >= 3, `${row.name} separate starter items`);
    assert(Object.keys(inv.equipment).length >= 6, `${row.name} genuinely equipped in 13-slot inventory_v2`);
    if (row.name === 'Mira Kelisan') {
      assert(sheet.race === 'elf', 'Mira Kelisan race elf');
      assert(sheet.appearance?.gender_reading === 'feminine-read', 'Mira Kelisan feminine-read');
      assert(sheet.appearance?.avatar?.traits?.ears === 'elf-long', 'Mira Kelisan elf ears');
      assert(sheet.sagatreeProfile?.level1EssenceAbilityId === 'm-pulse', 'Mira Kelisan m-pulse');
    }
    if (row.name === 'Oren Vandark') {
      assert(sheet.race === 'human', 'Oren Vandark race human');
      assert(sheet.appearance?.gender_reading === 'masculine-read', 'Oren Vandark masculine-read');
      assert(sheet.appearance?.avatar?.creator_style?.hair?.beardTraitId === undefined, 'Oren Vandark clean-shaven');
      assert(sheet.sagatreeProfile?.level1EssenceAbilityId === 'p-burstmove', 'Oren Vandark p-burstmove');
    }
    if (row.name === 'Brenna Steelsong') {
      assert(sheet.race === 'dwarf', 'Brenna Steelsong race dwarf');
      assert(sheet.appearance?.avatar?.creator_style?.hair?.highlightColor === '#7E4FB0', 'Brenna purple streaks');
      assert(sheet.sagatreeProfile?.level1EssenceAbilityId === 'x-scan', 'Brenna Steelsong x-scan');
    }
    if (row.name === 'Selino Drae') {
      assert(sheet.race === 'orc', 'Selino Drae race orc');
      assert(sheet.appearance?.avatar?.colors?.skin === '#92915B', 'Selino olive skin');
      assert(sheet.sagatreeProfile?.level1EssenceAbilityId === 'b-guard', 'Selino Drae b-guard');
    }
    assert(!['Wirtin Mara', 'Stadtwache Torm', 'Bandit Rusk', 'Banditin Vexa'].includes(row.name), `NPC must not be a playable copy: ${row.name}`);
  }

  // Verify backfill when appearance.avatar is absent, AND preservation of user avatar edits on re-provision.
  const miraRow = db
    .prepare(`SELECT id, sheet_json FROM characters WHERE owner_user_id = ? AND name = 'Mira Kelisan' LIMIT 1`)
    .get(O.actorId);
  const orenRow = db
    .prepare(`SELECT id, sheet_json FROM characters WHERE owner_user_id = ? AND name = 'Oren Vandark' LIMIT 1`)
    .get(O.actorId);
  const miraNoAvatar = JSON.parse(miraRow.sheet_json);
  delete miraNoAvatar.appearance;
  db.prepare(`UPDATE characters SET sheet_json = ? WHERE id = ?`).run(JSON.stringify(miraNoAvatar), miraRow.id);
  const orenCustom = JSON.parse(orenRow.sheet_json);
  orenCustom.appearance.hair_color = '#AA2211';
  orenCustom.appearance.avatar.colors.hair = '#AA2211';
  orenCustom.appearance.avatar.creator_style.hair.baseColor = '#AA2211';
  db.prepare(`UPDATE characters SET sheet_json = ? WHERE id = ?`).run(JSON.stringify(orenCustom), orenRow.id);
  const reprov = provision(O, { dryRun: false, fixtureDir });
  assert(reprov.ok, `reprovision avatar backfill: ${reprov.ok ? '' : reprov.error}`);
  const miraBackfillAfter = JSON.parse(db.prepare(`SELECT sheet_json FROM characters WHERE id = ?`).get(miraRow.id).sheet_json);
  const orenBackfillAfter = JSON.parse(db.prepare(`SELECT sheet_json FROM characters WHERE id = ?`).get(orenRow.id).sheet_json);
  assert(
    miraBackfillAfter.appearance?.avatar?.preset === 'elf-feminine',
    'Mira Kelisan missing appearance.avatar is backfilled on re-provision',
  );
  assert(
    orenBackfillAfter.appearance?.avatar?.colors?.hair === '#AA2211' && orenBackfillAfter.appearance?.hair_color === '#AA2211',
    'Oren Vandark user-customized appearance.avatar is preserved on re-provision',
  );
  db.prepare(`UPDATE characters SET sheet_json = ? WHERE id = ?`).run(orenRow.sheet_json, orenRow.id);

  // Verify unmodified Slice-3 avatar (clothing: 'none') upgrades to CC-09B outfit, while edited Slice-3 stays untouched.
  const brennaRow = db
    .prepare(`SELECT id, sheet_json FROM characters WHERE owner_user_id = ? AND name = 'Brenna Steelsong' LIMIT 1`)
    .get(O.actorId);
  const selinoRow = db
    .prepare(`SELECT id, sheet_json FROM characters WHERE owner_user_id = ? AND name = 'Selino Drae' LIMIT 1`)
    .get(O.actorId);
  const brennaSlice3 = JSON.parse(brennaRow.sheet_json);
  brennaSlice3.appearance.clothing = 'none';
  brennaSlice3.appearance.avatar.traits.clothing = 'none';
  brennaSlice3.appearance.avatar.traits.hair = 'dwarf-braids';
  brennaSlice3.appearance.avatar.colors.eyes = '#536C47';
  brennaSlice3.appearance.avatar.morph.colors.eyes = '#536C47';
  brennaSlice3.appearance.avatar.creator_style.eyes.leftIrisColor = '#536C47';
  brennaSlice3.appearance.avatar.creator_style.eyes.rightIrisColor = '#536C47';
  brennaSlice3.appearance.avatar.creator_style.hair.eyebrowTraitId = 'eyebrow-natural';
  brennaSlice3.appearance.avatar.morph.body = {
    build: 0.34, muscularity: 0.44, muscleDefinition: 0.52, shoulderWidth: 0.28,
    chestMuscle: 0.32, absDefinition: 0.34, upperArmMuscle: 0.42, forearmMuscle: 0.48,
  };
  brennaSlice3.appearance.avatar.morph.face = {
    browHeight: -0.1, jawWidth: 0.16, cheekbones: 0.2, noseWidth: 0.1, lipFullness: -0.12,
  };
  delete brennaSlice3.appearance.avatar.creator_style.heroFacePresetId;
  delete brennaSlice3.appearance.avatar.creator_style.wardrobe;
  db.prepare(`UPDATE characters SET sheet_json = ? WHERE id = ?`).run(JSON.stringify(brennaSlice3), brennaRow.id);
  const selinoSlice3Edited = JSON.parse(selinoRow.sheet_json);
  selinoSlice3Edited.appearance.clothing = 'none';
  selinoSlice3Edited.appearance.avatar.traits.clothing = 'none';
  selinoSlice3Edited.appearance.avatar.traits.hair = 'topknot';
  selinoSlice3Edited.appearance.avatar.colors.hair = '#112233';
  delete selinoSlice3Edited.appearance.avatar.creator_style.wardrobe;
  db.prepare(`UPDATE characters SET sheet_json = ? WHERE id = ?`).run(JSON.stringify(selinoSlice3Edited), selinoRow.id);
  const reprovSlice3 = provision(O, { dryRun: false, fixtureDir });
  assert(reprovSlice3.ok, `reprovision Slice-3 upgrade: ${reprovSlice3.ok ? '' : reprovSlice3.error}`);
  const brennaAfter = JSON.parse(db.prepare(`SELECT sheet_json FROM characters WHERE id = ?`).get(brennaRow.id).sheet_json);
  const selinoAfter = JSON.parse(db.prepare(`SELECT sheet_json FROM characters WHERE id = ?`).get(selinoRow.id).sheet_json);
  assert(
    brennaAfter.appearance?.clothing === 'none' && brennaAfter.appearance?.avatar?.creator_style?.wardrobe?.outerwear === 'brenna-chestplate',
    'Unmodified Slice-3 Brenna Steelsong upgrades to CC-11 modular wardrobe',
  );
  assert(
    selinoAfter.appearance?.avatar?.traits?.clothing === 'none' && selinoAfter.appearance?.avatar?.colors?.hair === '#112233',
    'User-edited Slice-3 Selino Drae is NOT overwritten on re-provision',
  );
  db.prepare(`UPDATE characters SET sheet_json = ? WHERE id = ?`).run(selinoRow.sheet_json, selinoRow.id);

  // H2 negative tests: emptied inventory_v2 or edited starter item must NOT be overwritten on avatar backfill.
  const miraEmptyInv = JSON.parse(miraRow.sheet_json);
  delete miraEmptyInv.appearance;
  miraEmptyInv.inventory_v2 = {
    schemaVersion: 1,
    instances: {},
    containers: {},
    equipment: {},
    baseSlots: Array.from({ length: 20 }, () => null),
    quickSlots: [null, null, null, null],
    legacyOverflow: [],
  };
  const miraEmptyInvJson = JSON.stringify(miraEmptyInv.inventory_v2);
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(miraEmptyInv),
    miraEmptyInvJson,
    miraRow.id,
  );
  const orenEditedInv = JSON.parse(orenRow.sheet_json);
  delete orenEditedInv.appearance;
  orenEditedInv.inventory_v2 = {
    schemaVersion: 1,
    instances: {
      'oren-item-medkit': {
        instanceId: 'oren-item-medkit',
        definitionId: 'builtin.fantasy.healer-kit',
        quantity: 2,
        customName: 'Mein Medkit',
      },
    },
    containers: {},
    equipment: {},
    baseSlots: ['oren-item-medkit', ...Array.from({ length: 19 }, () => null)],
    quickSlots: [null, null, null, null],
    legacyOverflow: [],
  };
  const orenEditedInvJson = JSON.stringify(orenEditedInv.inventory_v2);
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(orenEditedInv),
    orenEditedInvJson,
    orenRow.id,
  );
  const reprovH2 = provision(O, { dryRun: false, fixtureDir });
  assert(reprovH2.ok, `reprovision H2 negative check: ${reprovH2.ok ? '' : reprovH2.error}`);
  const miraAfterH2 = db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(miraRow.id);
  const orenAfterH2 = db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(orenRow.id);
  assert(
    Object.keys(JSON.parse(miraAfterH2.inventory_json).instances).length === 0,
    'Emptied inventory_v2 on Mira MUST NOT be overwritten during avatar backfill',
  );
  assert(
    JSON.parse(orenAfterH2.inventory_json).instances['oren-item-medkit']?.customName === 'Mein Medkit',
    'Edited starter item on Oren MUST NOT be overwritten during avatar backfill',
  );

  // Positive Codex P2 test: unmodified pre-S3 Mira (exact 5 frozen builtin.fantasy.* items + empty equipment) upgrades to S3 13-slot gear.
  const miraPreS3 = JSON.parse(miraRow.sheet_json);
  delete miraPreS3.appearance;
  miraPreS3.inventory_v2 = {
    schemaVersion: 1,
    instances: {
      'mira-item-dagger': { instanceId: 'mira-item-dagger', definitionId: 'builtin.fantasy.dagger', quantity: 1, customName: 'Dolch' },
      'mira-item-map': { instanceId: 'mira-item-map', definitionId: 'builtin.fantasy.map', quantity: 1, customName: 'Kartenrolle' },
      'mira-item-pouch': { instanceId: 'mira-item-pouch', definitionId: 'builtin.fantasy.belt-pouch', quantity: 1, customName: 'Gürteltasche' },
      'mira-item-nav': { instanceId: 'mira-item-nav', definitionId: 'builtin.fantasy.compass', quantity: 1, customName: 'Navigationsbesteck' },
      'mira-item-focus': { instanceId: 'mira-item-focus', definitionId: 'builtin.fantasy.gemstone', quantity: 1, customName: 'Psi-Fokus' },
    },
    containers: {},
    equipment: {},
    baseSlots: ['mira-item-dagger', 'mira-item-map', 'mira-item-pouch', 'mira-item-nav', 'mira-item-focus', ...Array.from({ length: 15 }, () => null)],
    quickSlots: [null, null, null, null],
    legacyOverflow: [],
  };
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(miraPreS3),
    JSON.stringify(miraPreS3.inventory_v2),
    miraRow.id,
  );
  const reprovPreS3 = provision(O, { dryRun: false, fixtureDir });
  assert(reprovPreS3.ok, `reprovision pre-S3 upgrade: ${reprovPreS3.ok ? '' : reprovPreS3.error}`);
  const miraUpgraded = JSON.parse(db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(miraRow.id).inventory_json);
  assert(
    miraUpgraded.equipment?.torsoOuter === 'mira-eq-outer' && miraUpgraded.equipment?.mainHand === 'mira-item-dagger',
    'Unmodified pre-S3 Mira MUST upgrade cleanly to S3 13-slot equipped inventory',
  );

  // Negative Codex P1 test: modified authoritative `inventory_json` column must NOT be overwritten even if sheet_json.inventory_v2 still holds pre-S3 items.
  const miraDivergedCol = {
    ...miraPreS3.inventory_v2,
    instances: {
      ...miraPreS3.inventory_v2.instances,
      'mira-item-dagger': { ...miraPreS3.inventory_v2.instances['mira-item-dagger'], customName: 'Geänderter Dolch' },
    },
  };
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(miraPreS3),
    JSON.stringify(miraDivergedCol),
    miraRow.id,
  );
  const reprovDiverged = provision(O, { dryRun: false, fixtureDir });
  assert(reprovDiverged.ok, `reprovision diverged col check: ${reprovDiverged.ok ? '' : reprovDiverged.error}`);
  const miraAfterDiverged = JSON.parse(db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(miraRow.id).inventory_json);
  assert(
    miraAfterDiverged.instances?.['mira-item-dagger']?.customName === 'Geänderter Dolch',
    'Authoritative inventory_json edits MUST NOT be overwritten during pre-S3 backfill',
  );

  // Negative Codex P2 tests: customized instance `state` or assigned `quickSlots` MUST block pre-S3 overwrite.
  const miraWithState = {
    ...miraPreS3.inventory_v2,
    instances: {
      ...miraPreS3.inventory_v2.instances,
      'mira-item-dagger': { ...miraPreS3.inventory_v2.instances['mira-item-dagger'], state: 'damaged' },
    },
  };
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(miraPreS3),
    JSON.stringify(miraWithState),
    miraRow.id,
  );
  const reprovState = provision(O, { dryRun: false, fixtureDir });
  assert(reprovState.ok, `reprovision state check: ${reprovState.ok ? '' : reprovState.error}`);
  const miraAfterState = JSON.parse(db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(miraRow.id).inventory_json);
  assert(
    miraAfterState.instances?.['mira-item-dagger']?.state === 'damaged',
    'Pre-S3 instance state customization MUST NOT be overwritten during backfill',
  );

  const miraWithQuick = {
    ...miraPreS3.inventory_v2,
    quickSlots: ['mira-item-dagger', null, null, null],
  };
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(miraPreS3),
    JSON.stringify(miraWithQuick),
    miraRow.id,
  );
  const reprovQuick = provision(O, { dryRun: false, fixtureDir });
  assert(reprovQuick.ok, `reprovision quickSlots check: ${reprovQuick.ok ? '' : reprovQuick.error}`);
  const miraAfterQuick = JSON.parse(db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(miraRow.id).inventory_json);
  assert(
    miraAfterQuick.quickSlots?.[0] === 'mira-item-dagger',
    'Pre-S3 quickSlots assignment MUST NOT be overwritten during backfill',
  );

  // Positive + negative Codex P2 tests for Brenna's historical notes field
  const brennaPreS3 = JSON.parse(brennaRow.sheet_json);
  delete brennaPreS3.appearance;
  brennaPreS3.inventory_v2 = {
    schemaVersion: 1,
    instances: {
      'brenna-item-hammer': { instanceId: 'brenna-item-hammer', definitionId: 'builtin.fantasy.warhammer', quantity: 1, customName: 'Hammer' },
      'brenna-item-tongs': { instanceId: 'brenna-item-tongs', definitionId: 'builtin.fantasy.craftsman-tools', quantity: 1, customName: 'Zange' },
      'brenna-item-bracer': { instanceId: 'brenna-item-bracer', definitionId: 'builtin.fantasy.gemstone', quantity: 1, customName: 'Runen-Armschutz „Stimmgabel“', notes: 'Mit türkisem Kristall' },
      'brenna-item-repair': { instanceId: 'brenna-item-repair', definitionId: 'builtin.fantasy.craftsman-tools', quantity: 1, customName: 'Reparaturset' },
    },
    containers: {},
    equipment: {},
    baseSlots: ['brenna-item-hammer', 'brenna-item-tongs', 'brenna-item-bracer', 'brenna-item-repair', ...Array.from({ length: 16 }, () => null)],
    quickSlots: [null, null, null, null],
    legacyOverflow: [],
  };
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(brennaPreS3),
    JSON.stringify(brennaPreS3.inventory_v2),
    brennaRow.id,
  );
  const reprovBrenna = provision(O, { dryRun: false, fixtureDir });
  assert(reprovBrenna.ok, `reprovision Brenna pre-S3 upgrade: ${reprovBrenna.ok ? '' : reprovBrenna.error}`);
  const brennaUpgraded = JSON.parse(db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(brennaRow.id).inventory_json);
  assert(
    brennaUpgraded.equipment?.special === 'brenna-item-bracer',
    'Unmodified pre-S3 Brenna (with historical notes) MUST upgrade cleanly to S3 13-slot equipped inventory',
  );

  const brennaModifiedNotes = {
    ...brennaPreS3.inventory_v2,
    instances: {
      ...brennaPreS3.inventory_v2.instances,
      'brenna-item-bracer': { ...brennaPreS3.inventory_v2.instances['brenna-item-bracer'], notes: 'Eigene Notiz' },
    },
  };
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    JSON.stringify(brennaPreS3),
    JSON.stringify(brennaModifiedNotes),
    brennaRow.id,
  );
  const reprovBrennaNotes = provision(O, { dryRun: false, fixtureDir });
  assert(reprovBrennaNotes.ok, `reprovision Brenna modified notes: ${reprovBrennaNotes.ok ? '' : reprovBrennaNotes.error}`);
  const brennaAfterNotes = JSON.parse(db.prepare(`SELECT inventory_json FROM characters WHERE id = ?`).get(brennaRow.id).inventory_json);
  assert(
    brennaAfterNotes.instances?.['brenna-item-bracer']?.notes === 'Eigene Notiz',
    'Pre-S3 Brenna with modified notes MUST NOT be overwritten during backfill',
  );
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    brennaRow.sheet_json,
    JSON.stringify(JSON.parse(brennaRow.sheet_json).inventory_v2),
    brennaRow.id,
  );

  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    miraRow.sheet_json,
    JSON.stringify(JSON.parse(miraRow.sheet_json).inventory_v2),
    miraRow.id,
  );
  db.prepare(`UPDATE characters SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2 WHERE id = ?`).run(
    orenRow.sheet_json,
    JSON.stringify(JSON.parse(orenRow.sheet_json).inventory_v2),
    orenRow.id,
  );

  // Verify safe obsolete-default cleanup NEVER removes user-created or user-edited legacy characters.
  db.prepare(
    `INSERT INTO characters (id, owner_user_id, character_type, sheet_status, name, created_at, public_id, updated_at, description, level, sheet_json)
     VALUES (?, ?, 'pc', 'complete', 'Mira Kell', ?, 'CH-OBSL1', ?, ?, 1, ?)`,
  ).run(
    'obsolete-mira-id',
    O.actorId,
    new Date().toISOString(),
    new Date().toISOString(),
    'Kartografin aus Dornell. Zeichnet Salzwege und Terrassen, nicht fremde Startwelten.',
    JSON.stringify({ nativeSourceId: 'tc-ch-mira-kell' }),
  );
  db.prepare(
    `INSERT INTO characters (id, owner_user_id, character_type, sheet_status, name, created_at, public_id, updated_at, description, level, sheet_json)
     VALUES (?, ?, 'pc', 'complete', 'Mira Kell', ?, 'CH-EDIT1', ?, 'Eigene Kampagnen-Mira', 1, ?)`,
  ).run(
    'edited-legacy-mira-id',
    O.actorId,
    new Date().toISOString(),
    new Date().toISOString(),
    JSON.stringify({ nativeSourceId: 'tc-ch-mira-kell' }),
  );
  const cwNow = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO auenwelt_import_crosswalk (owner_user_id, package_id, data_version, entity_kind, source_id, runtime_id, created_at, updated_at)
     VALUES (?, 'auenwelt.v1', '1.2.0', 'character', 'tc-ch-mira-kell', 'edited-legacy-mira-id', ?, ?)`,
  ).run(O.actorId, cwNow, cwNow);
  db.prepare(
    `INSERT INTO characters (id, owner_user_id, character_type, sheet_status, name, created_at, public_id, updated_at, description, level, sheet_json)
     VALUES (?, ?, 'pc', 'complete', 'Mein Eigener Held', ?, 'CH-USER1', ?, 'user', 1, '{}')`,
  ).run('user-owned-hero', O.actorId, new Date().toISOString(), new Date().toISOString());
  const cleanupRun = provision(O, { dryRun: false, fixtureDir });
  assert(cleanupRun.ok, 'cleanup reprovision ok');
  assert(
    db.prepare(`SELECT deleted_at FROM characters WHERE id = 'obsolete-mira-id'`).get().deleted_at !== null,
    'unmodified obsolete fixture Mira Kell is soft-deleted',
  );
  assert(
    db.prepare(`SELECT deleted_at FROM characters WHERE id = 'edited-legacy-mira-id'`).get().deleted_at === null,
    'user-edited legacy Mira Kell is NEVER deleted',
  );
  assert(
    db.prepare(
      `SELECT COUNT(*) AS n FROM auenwelt_import_crosswalk
       WHERE owner_user_id = ? AND source_id = 'tc-ch-mira-kell' AND runtime_id = 'edited-legacy-mira-id'`,
    ).get(O.actorId).n === 1,
    'crosswalk row for preserved edited legacy character is NEVER wiped',
  );
  assert(
    db.prepare(`SELECT deleted_at FROM characters WHERE id = 'user-owned-hero'`).get().deleted_at === null,
    'user-created character is NEVER deleted',
  );
  db.prepare(`DELETE FROM auenwelt_import_crosswalk WHERE runtime_id = 'edited-legacy-mira-id'`).run();
  db.prepare(`DELETE FROM characters WHERE id IN ('obsolete-mira-id', 'edited-legacy-mira-id', 'user-owned-hero')`).run();

  const loreCount = db
    .prepare(`SELECT COUNT(*) AS n FROM lore_articles WHERE owner_user_id = ? AND project_id = ?`)
    .get(O.actorId, first.value.projectId).n;
  assert(loreCount >= 16, `lore articles>=16 got ${loreCount}`);
  const loreTitles = db
    .prepare(`SELECT title FROM lore_articles WHERE owner_user_id = ? AND project_id = ?`)
    .all(O.actorId, first.value.projectId)
    .map((r) => r.title);
  assert(loreTitles.includes('Terra Cona'), 'wiki Terra Cona');
  assert(loreTitles.includes('Dornell'), 'wiki Dornell');
  assert(loreTitles.includes('Valyr'), 'wiki Valyr');
  assert(!loreTitles.includes('Vlonvhel'), 'wiki has no Vlonvhel title');
  const sagaPayload = JSON.parse(
    db.prepare(`SELECT payload FROM saga_definition_versions WHERE id = ?`).get(first.value.sagaVersionId)
      .payload,
  );
  assert(Array.isArray(sagaPayload.pregens) && sagaPayload.pregens.length === 4, 'saga pregens=4');
  for (const name of ['Mira Kelisan', 'Oren Vandark', 'Brenna Steelsong', 'Selino Drae']) {
    assert(sagaPayload.pregens.some((p) => p.displayName === name), `saga pregen ${name}`);
  }
  assert(loreTitles.includes('Herberge zum Glockensteg'), 'wiki Herberge');
  assert(!loreTitles.some((t) => /Dornhain|Brückefurt|Westbogen/i.test(t)), 'wiki has no Dornhain titles');

  const npcDefs = db
    .prepare(
      `SELECT id, payload, public_id FROM npc_creature_definitions
       WHERE owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
    )
    .all(O.actorId, first.value.worldId);
  assert(npcDefs.length >= 10, `npc/creature defs>=10 got ${npcDefs.length}`);
  let npcCount = 0;
  let creatureCount = 0;
  for (const def of npcDefs) {
    assert(String(def.id).startsWith('world:'), `library id prefix world: got ${def.id}`);
    assert(/^NPCC-/.test(def.public_id), `NPCC public id got ${def.public_id}`);
    const payload = JSON.parse(def.payload);
    assert(typeof payload.name === 'string' && payload.name.length > 0, 'payload.name');
    assert(payload.kind === 'npc' || payload.kind === 'creature', `kind ${payload.kind}`);
    assert(!DORHAIN_COPY_NAMES.includes(payload.name), `npc must not be Dornhain copy: ${payload.name}`);
    assert(typeof payload.nativeSourceId === 'string', 'nativeSourceId');
    assert(
      payload.nativeSourceId.startsWith('tc-npc-') || payload.nativeSourceId.startsWith('tc-cr-'),
      `native npc id ${payload.nativeSourceId}`,
    );
    if (payload.kind === 'npc') npcCount += 1;
    else creatureCount += 1;
  }
  assert(npcCount >= 6, `npcs>=6 got ${npcCount}`);
  assert(creatureCount >= 4, `creatures>=4 got ${creatureCount}`);

  const instances = db
    .prepare(
      `SELECT display_name, runtime FROM npc_creature_instances WHERE project_id = ?`,
    )
    .all(first.value.projectId);
  assert(instances.length >= 10, `instances>=10 got ${instances.length}`);
  const velra = instances.find((i) => i.display_name === 'Velra Oss');
  assert(Boolean(velra), 'Velra Oss instance');
  const velraRuntime = JSON.parse(velra.runtime);
  assert(velraRuntime.unlocated !== true && typeof velraRuntime.placeId === 'string', 'Velra placed');
  const gastraum = db
    .prepare(`SELECT id FROM world_places WHERE world_profile_id = ? AND name = 'Gastraum' LIMIT 1`)
    .get(first.value.worldId);
  assert(velraRuntime.placeId === gastraum.id, 'Velra → Gastraum');
  const tarn = instances.find((i) => i.display_name === 'Tarn Quill');
  const vlonvhel = db
    .prepare(`SELECT id FROM world_places WHERE world_profile_id = ? AND name = 'Dornell' LIMIT 1`)
    .get(first.value.worldId);
  assert(JSON.parse(tarn.runtime).placeId === vlonvhel.id, 'Tarn Quill → Dornell');
  const lira = instances.find((i) => i.display_name === 'Lira Fen');
  assert(JSON.parse(lira.runtime).unlocated === true, 'Lira Fen unlocated');

  const xwalk = db
    .prepare(
      `SELECT COUNT(*) AS n FROM auenwelt_import_crosswalk WHERE owner_user_id = ?`,
    )
    .get(O.actorId).n;
  assert(xwalk > 10, `crosswalk rows>10 got ${xwalk}`);

  const loreArticle = db
    .prepare(
      `SELECT id FROM lore_articles WHERE owner_user_id = ? AND title = 'Dornell' LIMIT 1`,
    )
    .get(O.actorId);
  db.prepare(`UPDATE lore_articles SET body_markdown = ?, updated_at = ? WHERE id = ?`).run(
    'USER-EDIT-VLONVHEL',
    new Date().toISOString(),
    loreArticle.id,
  );
  const herbergeLore = db
    .prepare(
      `SELECT id FROM lore_articles WHERE owner_user_id = ? AND title = 'Herberge zum Glockensteg' LIMIT 1`,
    )
    .get(O.actorId);
  db.prepare(`UPDATE lore_articles SET title = ?, updated_at = ? WHERE id = ?`).run(
    'Herberge zum Glockensteg (Kampagne)',
    new Date().toISOString(),
    herbergeLore.id,
  );
  const mira = db
    .prepare(`SELECT id FROM characters WHERE owner_user_id = ? AND name = 'Mira Kelisan' LIMIT 1`)
    .get(O.actorId);
  db.prepare(`UPDATE characters SET name = ?, description = ?, updated_at = ? WHERE id = ?`).run(
    'Mira Kelisan (bearbeitet)',
    'Eigene Kampagnenbeschreibung für Mira.',
    new Date().toISOString(),
    mira.id,
  );
  const tarnDef = npcDefs.find((def) => JSON.parse(def.payload).nativeSourceId === 'tc-npc-tarn-quill');
  assert(tarnDef, 'Tarn Quill definition');
  const tarnPayload = JSON.parse(tarnDef.payload);
  tarnPayload.description = 'Eigene Wachenbeschreibung.';
  db.prepare(`UPDATE npc_creature_definitions SET payload = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(tarnPayload),
    new Date().toISOString(),
    tarnDef.id,
  );

  const tcWorldMap = db
    .prepare(`SELECT id, generator_meta FROM world_atlas_maps WHERE world_profile_id = ? AND kind = 'world' LIMIT 1`)
    .get(first.value.worldId);
  assert(tcWorldMap?.id, 'Terra Cona world map for legacy basemap URL regression');
  const tcMetaBefore = JSON.parse(tcWorldMap.generator_meta);
  tcMetaBefore.basemapPublicUrl = '/auenwelt/terra-cona-world-map-v8-unlabeled.jpg';
  tcMetaBefore.basemapTileLayer = { url: '/auenwelt/terra-cona-tiles/{z}/{x}/{y}.png' };
  tcMetaBefore.unifiedCanvas = {
    ...(tcMetaBefore.unifiedCanvas ?? {}),
    objects: [
      ...(tcMetaBefore.unifiedCanvas?.objects ?? []),
      { id: 'user.edit.preserved', type: 'marker', x: 100, y: 100, size: 12 },
    ],
  };
  db.prepare(`UPDATE world_atlas_maps SET generator_meta = ? WHERE id = ?`).run(
    JSON.stringify(tcMetaBefore),
    tcWorldMap.id,
  );

  const second = provision(O, { dryRun: false, fixtureDir });
  assert(second.ok, `second: ${second.ok ? '' : second.error}`);
  assert(second.value.created === false || second.value.counts.created === 0, 'idempotent no creates');
  assert(second.value.worldId === first.value.worldId, 'same world');
  assert(second.value.projectId === first.value.projectId, 'same project');

  const places2 = db
    .prepare(`SELECT COUNT(*) AS n FROM world_places WHERE world_profile_id = ?`)
    .get(first.value.worldId).n;
  assert(places2 === places.length, 'no place duplicates');

  const chars2 = db
    .prepare(`SELECT COUNT(*) AS n FROM characters WHERE owner_user_id = ? AND deleted_at IS NULL`)
    .get(O.actorId).n;
  assert(chars2 === 4, `idempotent chars=4 got ${chars2}`);
  const lore2 = db
    .prepare(`SELECT COUNT(*) AS n FROM lore_articles WHERE owner_user_id = ? AND project_id = ?`)
    .get(O.actorId, first.value.projectId).n;
  assert(lore2 === loreCount, 'no lore duplicates');
  const npc2 = db
    .prepare(
      `SELECT COUNT(*) AS n FROM npc_creature_definitions
       WHERE owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
    )
    .get(O.actorId, first.value.worldId).n;
  assert(npc2 === npcDefs.length, 'no npc duplicates');
  const editedLore = db.prepare(`SELECT body_markdown FROM lore_articles WHERE id = ?`).get(loreArticle.id);
  assert(editedLore.body_markdown === 'USER-EDIT-VLONVHEL', 'second provision preserved wiki edit');
  const editedHerberge = db.prepare(`SELECT title FROM lore_articles WHERE id = ?`).get(herbergeLore.id);
  assert(
    editedHerberge.title === 'Herberge zum Glockensteg (Kampagne)',
    'second provision preserved title-only wiki edit',
  );
  const editedChar = db.prepare(`SELECT name, description FROM characters WHERE id = ?`).get(mira.id);
  assert(editedChar.name === 'Mira Kelisan (bearbeitet)', 'second provision preserved character edit');
  assert(
    editedChar.description === 'Eigene Kampagnenbeschreibung für Mira.',
    'second provision preserved character description edit',
  );
  const editedTarn = db.prepare(`SELECT payload FROM npc_creature_definitions WHERE id = ?`).get(tarnDef.id);
  assert(
    JSON.parse(editedTarn.payload).description === 'Eigene Wachenbeschreibung.',
    'second provision preserved NPC payload edit',
  );
  const tcWorldMapAfter = db
    .prepare(`SELECT generator_meta FROM world_atlas_maps WHERE id = ?`)
    .get(tcWorldMap.id);
  const tcMetaAfter = JSON.parse(tcWorldMapAfter.generator_meta);
  assert(
    tcMetaAfter.basemapPublicUrl === '/terra-cona/terra-cona-world-map-v8-unlabeled.jpg',
    `expected migrated basemapPublicUrl, got ${tcMetaAfter.basemapPublicUrl}`,
  );
  assert(
    tcMetaAfter.basemapTileLayer?.url === '/terra-cona/terra-cona-tiles/{z}/{x}/{y}.png',
    `expected migrated basemapTileLayer.url, got ${tcMetaAfter.basemapTileLayer?.url}`,
  );
  assert(
    (tcMetaAfter.unifiedCanvas?.objects ?? []).some((o) => o?.id === 'user.edit.preserved'),
    'legacy /auenwelt/ basemap migration must preserve user unifiedCanvas edits',
  );

  // Title-only sync on an up-to-date map must update title without overwriting generator_meta
  const customVMeta = { ...vMeta, _customManualEditMarker: 'keep-me-intact' };
  db.prepare(`UPDATE world_atlas_maps SET title = ?, generator_meta = ? WHERE id = ?`).run(
    'Altes Dornell',
    JSON.stringify(customVMeta),
    vlonvhelMap.id,
  );
  const titleSyncRes = provision(O, { dryRun: false, fixtureDir });
  assert(titleSyncRes.ok, `titleSyncRes: ${titleSyncRes.ok ? '' : titleSyncRes.error}`);
  const vAfterTitleSync = db
    .prepare(`SELECT title, generator_meta FROM world_atlas_maps WHERE id = ?`)
    .get(vlonvhelMap.id);
  assert(vAfterTitleSync?.title === 'Dornell', `title restored to Dornell, got ${vAfterTitleSync?.title}`);
  const vMetaAfterTitleSync = JSON.parse(vAfterTitleSync.generator_meta);
  assert(
    vMetaAfterTitleSync._customManualEditMarker === 'keep-me-intact',
    'title-only sync preserved generator_meta manual edits',
  );

  const L = { kind: 'solo-local', actorId: 'legacy-names-auenwelt' };
  const legacyFirst = provision(L, { dryRun: false, fixtureDir });
  assert(legacyFirst.ok, `legacy first: ${legacyFirst.ok ? '' : legacyFirst.error}`);
  const vlonvhelLore = db
    .prepare(
      `SELECT id, properties_json FROM lore_articles
       WHERE owner_user_id = ? AND project_id = ? AND title = 'Dornell' LIMIT 1`,
    )
    .get(L.actorId, legacyFirst.value.projectId);
  const crownsLore = db
    .prepare(
      `SELECT id, properties_json FROM lore_articles
       WHERE owner_user_id = ? AND project_id = ? AND title = 'Die dreiundzwanzig Kronen' LIMIT 1`,
    )
    .get(L.actorId, legacyFirst.value.projectId);
  assert(vlonvhelLore && crownsLore, 'legacy lore rows');
  const stripHash = (raw) => {
    const props = JSON.parse(raw || '{}');
    delete props.fixtureBodySha256;
    return JSON.stringify(props);
  };
  db.prepare(
    `UPDATE lore_articles SET title = ?, body_markdown = ?, properties_json = ?, updated_at = ? WHERE id = ?`,
  ).run(
    'Vlonvhel',
    PREVIOUS_VLONVHEL_LORE_BODY,
    stripHash(vlonvhelLore.properties_json),
    new Date().toISOString(),
    vlonvhelLore.id,
  );
  db.prepare(
    `UPDATE lore_articles SET body_markdown = ?, properties_json = ?, updated_at = ? WHERE id = ?`,
  ).run(
    `${PREVIOUS_CROWNS_LORE_BODY}\n\nKampagnennotiz: keep-me`,
    stripHash(crownsLore.properties_json),
    new Date().toISOString(),
    crownsLore.id,
  );
  const miraL = db
    .prepare(`SELECT id FROM characters WHERE owner_user_id = ? AND name = 'Mira Kelisan' LIMIT 1`)
    .get(L.actorId);
  const orenL = db
    .prepare(`SELECT id FROM characters WHERE owner_user_id = ? AND name = 'Oren Vandark' LIMIT 1`)
    .get(L.actorId);
  db.prepare(`UPDATE characters SET description = ?, updated_at = ? WHERE id = ?`).run(
    AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS['tc-ch-mira-kelisan'],
    new Date().toISOString(),
    miraL.id,
  );
  db.prepare(`UPDATE characters SET description = ?, updated_at = ? WHERE id = ?`).run(
    'Oren eigene Chronik.',
    new Date().toISOString(),
    orenL.id,
  );
  const tarnL = db
    .prepare(
      `SELECT id, payload FROM npc_creature_definitions
       WHERE owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
    )
    .all(L.actorId, legacyFirst.value.worldId)
    .find((row) => JSON.parse(row.payload).nativeSourceId === 'tc-npc-tarn-quill');
  const velraL = db
    .prepare(
      `SELECT id, payload FROM npc_creature_definitions
       WHERE owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
    )
    .all(L.actorId, legacyFirst.value.worldId)
    .find((row) => JSON.parse(row.payload).nativeSourceId === 'tc-npc-velra-oss');
  assert(tarnL && velraL, 'legacy npc defs');
  db.prepare(`UPDATE npc_creature_definitions SET payload = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(AUENWELT_PREVIOUS_NPC_PAYLOADS['tc-npc-tarn-quill']),
    new Date().toISOString(),
    tarnL.id,
  );
  const velraEdited = JSON.parse(velraL.payload);
  velraEdited.description = 'Velra eigene Stube.';
  db.prepare(`UPDATE npc_creature_definitions SET payload = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(velraEdited),
    new Date().toISOString(),
    velraL.id,
  );
  const worldMapsL = db
    .prepare(
      `SELECT id, generator_meta FROM world_atlas_maps
       WHERE world_profile_id = ? AND title = 'Terra Cona'`,
    )
    .all(legacyFirst.value.worldId);
  assert(worldMapsL.length >= 1, 'legacy Terra Cona maps');
  for (const mapRow of worldMapsL) {
    const meta = JSON.parse(mapRow.generator_meta);
    meta.dataVersion = '1.1.0';
    meta._customManualEditMarker = 'keep-canvas-meta';
    if (Array.isArray(meta.atlasLabels)) {
      meta.atlasLabels = meta.atlasLabels.map((label) =>
        label?.kind === 'state' && label?.stateId === 3
          ? { ...label, text: 'Ologdurbuz Empire' }
          : label?.kind === 'capital' && label?.burgId === 16
            ? { ...label, text: 'Vlonvhel' }
            : label,
      );
    }
    db.prepare(`UPDATE world_atlas_maps SET generator_meta = ? WHERE id = ?`).run(
      JSON.stringify(meta),
      mapRow.id,
    );
  }
  const legacyUpgrade = provision(L, { dryRun: false, fixtureDir });
  assert(legacyUpgrade.ok, `legacy upgrade: ${legacyUpgrade.ok ? '' : legacyUpgrade.error}`);
  const refreshedVlonvhel = db
    .prepare(`SELECT title, body_markdown FROM lore_articles WHERE id = ?`)
    .get(vlonvhelLore.id);
  assert(refreshedVlonvhel.title === 'Dornell', `legacy lore title Dornell got ${refreshedVlonvhel.title}`);
  assert(
    refreshedVlonvhel.body_markdown.includes('Dornell') &&
      !refreshedVlonvhel.body_markdown.includes('Vlonvhel liegt'),
    'unmodified 1.1.0 lore body refreshed',
  );
  const preservedCrowns = db
    .prepare(`SELECT body_markdown FROM lore_articles WHERE id = ?`)
    .get(crownsLore.id);
  assert(
    preservedCrowns.body_markdown.includes('Kampagnennotiz: keep-me'),
    'edited 1.1.0 lore body preserved',
  );
  const miraAfter = db.prepare(`SELECT description FROM characters WHERE id = ?`).get(miraL.id);
  assert(
    miraAfter.description.includes('Dornell'),
    `unmodified character description refreshed, got ${miraAfter.description}`,
  );
  const orenAfter = db.prepare(`SELECT description FROM characters WHERE id = ?`).get(orenL.id);
  assert(orenAfter.description === 'Oren eigene Chronik.', 'edited character description preserved');
  const tarnAfter = JSON.parse(
    db.prepare(`SELECT payload FROM npc_creature_definitions WHERE id = ?`).get(tarnL.id).payload,
  );
  assert(tarnAfter.description.includes('Dornell'), 'unmodified NPC payload refreshed');
  const velraAfter = JSON.parse(
    db.prepare(`SELECT payload FROM npc_creature_definitions WHERE id = ?`).get(velraL.id).payload,
  );
  assert(velraAfter.description === 'Velra eigene Stube.', 'edited NPC payload preserved');
  for (const mapRow of worldMapsL) {
    const after = JSON.parse(
      db.prepare(`SELECT generator_meta FROM world_atlas_maps WHERE id = ?`).get(mapRow.id)
        .generator_meta,
    );
    assert(after._customManualEditMarker === 'keep-canvas-meta', 'atlas label refresh kept canvas meta');
    const labels = after.atlasLabels || [];
    assert(
      labels.some((label) => label.kind === 'state' && label.text === 'Osmokan'),
      'persisted atlas state label Osmokan',
    );
    assert(
      labels.some((label) => label.kind === 'capital' && label.text === 'Dornell'),
      'persisted atlas capital label Dornell',
    );
    assert(
      !labels.some((label) => label.text === 'Ologdurbuz Empire' || label.text === 'Vlonvhel'),
      'stale atlas labels removed',
    );
  }

  // Dornhain default world must not appear from Auenwelt provision
  const dornhainWorlds = db
    .prepare(`SELECT COUNT(*) AS n FROM worlds WHERE title = 'Dornhain'`)
    .get().n;
  assert(dornhainWorlds === 0, 'Dornhain not auto-seeded');

  const stranger = provision(X, { dryRun: false, fixtureDir });
  assert(stranger.ok, `stranger ok: ${stranger.ok ? '' : stranger.error}`);
  assert(stranger.value.worldId !== first.value.worldId, 'owner-scoped worlds');
  assert(stranger.value.projectId !== first.value.projectId, 'owner-scoped projects');

  const ownerLoreAfterStranger = db
    .prepare(`SELECT COUNT(*) AS n FROM lore_articles WHERE owner_user_id = ?`)
    .get(O.actorId).n;
  assert(ownerLoreAfterStranger === loreCount, 'stranger provision does not mutate owner lore');
  const strangerSeesOwnerLore = db
    .prepare(`SELECT COUNT(*) AS n FROM lore_articles WHERE owner_user_id = ? AND project_id = ?`)
    .get(X.actorId, first.value.projectId).n;
  assert(strangerSeesOwnerLore === 0, 'stranger cannot read owner wiki via own owner_user_id');
  const strangerCharsOnOwner = db
    .prepare(`SELECT COUNT(*) AS n FROM characters WHERE owner_user_id = ? AND id = ?`)
    .get(X.actorId, mira.id).n;
  assert(strangerCharsOnOwner === 0, 'stranger does not own Mira Kelisan');
  const strangerBrenna = db
    .prepare(
      `SELECT COUNT(*) AS n FROM characters WHERE owner_user_id = ? AND name = 'Brenna Steelsong' AND deleted_at IS NULL`,
    )
    .get(X.actorId).n;
  assert(strangerBrenna === 1, 'stranger gets own canonical Brenna Steelsong copy');
  const ownerBrennaId = db
    .prepare(
      `SELECT id FROM characters WHERE owner_user_id = ? AND name = 'Brenna Steelsong' AND deleted_at IS NULL`,
    )
    .get(O.actorId).id;
  const strangerBrennaOnOwner = db
    .prepare(`SELECT COUNT(*) AS n FROM characters WHERE owner_user_id = ? AND id = ?`)
    .get(X.actorId, ownerBrennaId).n;
  assert(strangerBrennaOnOwner === 0, 'stranger does not own the first owner Brenna id');
  const ownerNpc = db
    .prepare(
      `SELECT COUNT(*) AS n FROM npc_creature_definitions WHERE owner_user_id = ? AND world_profile_id = ?`,
    )
    .get(O.actorId, stranger.value.worldId).n;
  assert(ownerNpc === 0, 'owner defs not attached to stranger world');

  const linkedAdmin = provision(
    {
      kind: 'remote-account',
      actorId: 'admin-auenwelt',
      sessionId: 'sess-admin',
      email: 'admin@sagatree.local',
      linkedSoloActorIds: [O.actorId],
    },
    { dryRun: false, fixtureDir },
  );
  assert(linkedAdmin.ok, `linked admin provision: ${linkedAdmin.ok ? '' : linkedAdmin.error}`);
  assert(linkedAdmin.value.worldId === first.value.worldId, 'linked solo admin reuses Terra Cona world');
  const adminOwnedWorlds = db
    .prepare(`SELECT COUNT(*) AS n FROM worlds WHERE owner_user_id = ?`)
    .get('admin-auenwelt').n;
  assert(adminOwnedWorlds === 0, 'linked admin does not create a second Terra Cona catalog');
  const terraWorldStill = db.prepare(`SELECT title FROM worlds WHERE id = ?`).get(first.value.worldId);
  assert(terraWorldStill?.title === 'Terra Cona', 'Terra Cona world intact after linked admin provision');

  const U = { kind: 'solo-local', actorId: 'upgrade-auenwelt' };
  const upgraded = provision(U, { dryRun: false, fixtureDir });
  assert(upgraded.ok, `upgrade owner first: ${upgraded.ok ? '' : upgraded.error}`);
  db.prepare(
    `INSERT INTO auenwelt_import_crosswalk
     (owner_user_id, package_id, data_version, entity_kind, source_id, runtime_id, created_at, updated_at)
     SELECT owner_user_id, package_id, '1.1.0', entity_kind, source_id, runtime_id, created_at, updated_at
     FROM auenwelt_import_crosswalk WHERE owner_user_id = ? AND data_version = '1.2.0'`,
  ).run(U.actorId);
  db.prepare(
    `DELETE FROM auenwelt_import_crosswalk WHERE owner_user_id = ? AND data_version = '1.2.0'`,
  ).run(U.actorId);
  const maraDefId = 'legacy-mara-def';
  const maraInstId = 'legacy-mara-inst';
  db.prepare(
    `INSERT INTO npc_creature_definitions
     (id, scope, owner_user_id, world_profile_id, status, payload, created_at, updated_at, public_id)
     VALUES (?, 'world', ?, ?, 'active', ?, ?, ?, ?)`,
  ).run(
    maraDefId,
    U.actorId,
    upgraded.value.worldId,
    JSON.stringify({ kind: 'npc', displayName: 'Wirtin Mara', copiedFrom: 'npc.innkeeper' }),
    new Date().toISOString(),
    new Date().toISOString(),
    'NPCC-LEG01',
  );
  db.prepare(
    `INSERT INTO npc_creature_instances
     (id, project_id, session_id, definition_id, display_name, instance_kind,
      sequence_number, snapshot, runtime, created_by, created_at, updated_at)
     VALUES (?, ?, NULL, ?, 'Wirtin Mara', 'persistent', 99, '{}', '{}', ?, ?, ?)`,
  ).run(
    maraInstId,
    upgraded.value.projectId,
    maraDefId,
    U.actorId,
    new Date().toISOString(),
    new Date().toISOString(),
  );
  db.prepare(
    `INSERT INTO auenwelt_import_crosswalk
     (owner_user_id, package_id, data_version, entity_kind, source_id, runtime_id, created_at, updated_at)
     VALUES (?, 'auenwelt.v1', '1.1.0', 'npc_definition', 'npc-def:npc.innkeeper', ?, ?, ?)`,
  ).run(U.actorId, maraDefId, new Date().toISOString(), new Date().toISOString());
  db.prepare(
    `INSERT INTO auenwelt_import_crosswalk
     (owner_user_id, package_id, data_version, entity_kind, source_id, runtime_id, created_at, updated_at)
     VALUES (?, 'auenwelt.v1', '1.1.0', 'npc_instance', 'npc-inst:npc.innkeeper', ?, ?, ?)`,
  ).run(U.actorId, maraInstId, new Date().toISOString(), new Date().toISOString());
  const upgradedAgain = provision(U, { dryRun: false, fixtureDir });
  assert(upgradedAgain.ok, `upgrade rerun: ${upgradedAgain.ok ? '' : upgradedAgain.error}`);
  assert(upgradedAgain.value.worldId === upgraded.value.worldId, 'upgrade keeps same world');
  const maraStatus = db
    .prepare(`SELECT status FROM npc_creature_definitions WHERE id = ?`)
    .get(maraDefId);
  assert(maraStatus?.status === 'archived', 'legacy Mara definition archived on upgrade');
  const maraInst = db.prepare(`SELECT id FROM npc_creature_instances WHERE id = ?`).get(maraInstId);
  assert(!maraInst, 'legacy Mara instance removed on upgrade');
  const nativeVelra = db
    .prepare(
      `SELECT COUNT(*) AS n FROM npc_creature_instances
       WHERE project_id = ? AND display_name = 'Velra Oss'`,
    )
    .get(upgraded.value.projectId).n;
  assert(nativeVelra === 1, 'native Velra remains after upgrade');

  const denyMissing = provision({ kind: 'solo-local', actorId: '' }, { fixtureDir });
  assert(!denyMissing.ok && denyMissing.error === '42501', 'missing actor denied');

  console.log(
    JSON.stringify(
      {
        ok: true,
        crosswalkOwner: xwalk,
        places: places.length,
        maps: maps.length,
        characters: chars,
        lore: loreCount,
        npcs: npcCount,
        creatures: creatureCount,
        journey: first.value.journey,
        capabilities: first.value.capabilities.map((c) => `${c.dataKind}:${c.status}`),
      },
      null,
      2,
    ),
  );
  console.log('auenwelt-provision.self-test OK');
} finally {
  try {
    rmSync(work, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
