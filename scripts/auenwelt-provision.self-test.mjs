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
const dornhainUrl = pathToFileURL(
  join(root, 'server/src/bootstrap/ensure-dornhain-default.ts'),
).href;

const { bootstrapHostPersistence } = await import(persistenceUrl);
const { provision_auenwelt_test_saga } = await import(cmdUrl);
const { ensureDornhainDefaultCatalog } = await import(dornhainUrl);

const DORHAIN_COPY_NAMES = [
  'Brenna Steelsong',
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
    sAnchor && Math.abs(sAnchor.centerX - 610.5) < 0.2 && Math.abs(sAnchor.centerY - 398) < 0.2,
    `Dornell state anchor in world coords must be ~(610.5,398), got ${JSON.stringify(sAnchor)}`,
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
  assert(chars === 4, `native pregens=4 got ${chars}`);
  const charNames = db
    .prepare(`SELECT name, sheet_json FROM characters WHERE owner_user_id = ? AND deleted_at IS NULL`)
    .all(O.actorId);
  assert(charNames.some((c) => c.name === 'Mira Kell'), 'Mira Kell native PC');
  assert(charNames.some((c) => c.name === 'Oren Vask'), 'Oren Vask native PC');
  assert(charNames.some((c) => c.name === 'Selin Drae'), 'Selin Drae native PC');
  assert(charNames.some((c) => c.name === 'Nima Holt'), 'Nima Holt native PC');
  for (const row of charNames) {
    assert(!DORHAIN_COPY_NAMES.includes(row.name), `character must not be Dornhain copy: ${row.name}`);
    const sheet = JSON.parse(row.sheet_json);
    assert(typeof sheet.nativeSourceId === 'string' && sheet.nativeSourceId.startsWith('tc-ch-'), 'tc-ch native id');
    assert(!sheet.copiedFrom, 'character sheet has no copiedFrom');
  }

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
  assert(!loreTitles.includes('Vlonvhel'), 'wiki has no Vlonvhel title');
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
  const mira = db
    .prepare(`SELECT id FROM characters WHERE owner_user_id = ? AND name = 'Mira Kell' LIMIT 1`)
    .get(O.actorId);
  db.prepare(`UPDATE characters SET name = ?, updated_at = ? WHERE id = ?`).run(
    'Mira Kell (bearbeitet)',
    new Date().toISOString(),
    mira.id,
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
  const editedChar = db.prepare(`SELECT name FROM characters WHERE id = ?`).get(mira.id);
  assert(editedChar.name === 'Mira Kell (bearbeitet)', 'second provision preserved character edit');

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
  assert(strangerCharsOnOwner === 0, 'stranger does not own Mira Kell');
  const ownerNpc = db
    .prepare(
      `SELECT COUNT(*) AS n FROM npc_creature_definitions WHERE owner_user_id = ? AND world_profile_id = ?`,
    )
    .get(O.actorId, stranger.value.worldId).n;
  assert(ownerNpc === 0, 'owner defs not attached to stranger world');

  const dornhain = ensureDornhainDefaultCatalog(db, O.actorId);
  assert(dornhain.worldId, 'dornhain world');
  const dornhainWorld = db.prepare(`SELECT title FROM worlds WHERE id = ?`).get(dornhain.worldId);
  assert(dornhainWorld?.title === 'Dornhain', 'Dornhain ensure still seeds Dornhain');
  const brenna = db
    .prepare(
      `SELECT COUNT(*) AS n FROM characters WHERE owner_user_id = ? AND name = 'Brenna Steelsong' AND deleted_at IS NULL`,
    )
    .get(O.actorId).n;
  assert(brenna === 1, 'Dornhain golden PC Brenna remains after Terra Cona provision');
  const terraWorldStill = db.prepare(`SELECT title FROM worlds WHERE id = ?`).get(first.value.worldId);
  assert(terraWorldStill?.title === 'Terra Cona', 'Terra Cona world intact after Dornhain ensure');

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
