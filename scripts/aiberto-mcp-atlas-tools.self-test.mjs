#!/usr/bin/env node
/**
 * Atlas Tool-Pack self-test — Read + reversible Proposal/Confirm Write tools over
 * the single AIBERTO_TOOL_REGISTRY & MCP facade.
 * Location: scripts/aiberto-mcp-atlas-tools.self-test.mjs
 *
 * Uses real SQLite migrations, real Project/Permissions/World ports, and Hono MCP HTTP routes.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { Hono } from 'hono';

const root = new URL('..', import.meta.url).pathname;

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

console.log('Atlas Tool-Pack: static boundary & docs checks…');
for (const rel of [
  'server/src/application/aiberto-tools/atlas-tools.ts',
  'server/src/application/aiberto-tools/write-handlers.ts',
  'server/src/application/aiberto-tools/index.ts',
  'server/src/application/aiberto-tools/registry.ts',
  'server/src/application/mcp/index.ts',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  check(!/world\/internal/.test(src), `${rel} must not import world/internal`);
  check(!/node:sqlite|drizzle-orm/.test(src), `${rel} must not access SQLite directly`);
  check(!/\bas any\b|@ts-ignore/.test(src), `${rel} must not use as any or @ts-ignore`);
}

const docsSrc = readFileSync(join(root, 'docs/mcp-setup.md'), 'utf8');
for (const toolId of [
  'atlas.list_maps',
  'atlas.get_map',
  'atlas.list_places',
  'atlas.upsert_map_metadata',
  'atlas.update_fog_of_war',
  'atlas.upsert_building_override',
  'atlas.add_pin_or_poi',
]) {
  check(docsSrc.includes(toolId), `docs/mcp-setup.md documents ${toolId}`);
}

const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { createCharacterPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/character/index.ts')).href
);
const { createInventoryPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/inventory/index.ts')).href
);
const { createProjectPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/project/index.ts')).href
);
const { createPermissionsPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/permissions/index.ts')).href
);
const { createWorldPorts, createSqliteWorldWriteStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/index.ts')).href
);
const { createSqliteWorldReadStore } = await import(
  pathToFileURL(join(root, 'server/src/repositories/world/sqlite-world-read-store.ts')).href
);
const {
  ATLAS_READ_TOOL_IDS,
  ATLAS_WRITE_TOOL_IDS,
  createAibertoToolsUseCases,
} = await import(pathToFileURL(join(root, 'server/src/application/aiberto-tools/index.ts')).href);
const {
  createMcpFacadeUseCases,
  getMcpExposableToolIds,
} = await import(pathToFileURL(join(root, 'server/src/application/mcp/index.ts')).href);
const { mountMcpHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/mcp-routes.ts')).href
);

const exposable = getMcpExposableToolIds();
for (const id of [...ATLAS_READ_TOOL_IDS, ...ATLAS_WRITE_TOOL_IDS]) {
  check(exposable.includes(id), `MCP exposes ${id}`);
}

const work = mkdtempSync(join(tmpdir(), 'aiberto-mcp-atlas-tools-'));
let db = null;

try {
  mkdirSync(work, { recursive: true });
  const boot = bootstrapHostPersistence({
    dataDir: work,
    migrationsDir: join(root, 'server/migrations'),
  });
  check(boot.ok, `bootstrap persistence: ${boot.ok ? '' : boot.error}`);
  db = boot.db;

  const gmId = '11111111-1111-4111-8111-111111111111';
  const playerId = '22222222-2222-4222-8222-222222222222';
  const strangerId = '33333333-3333-4333-8333-333333333333';

  const gmActor = {
    kind: 'remote-account',
    actorId: gmId,
    sessionId: 'sess-gm',
    email: 'gm@local.test',
    linkedSoloActorIds: [],
  };
  const playerActor = {
    kind: 'remote-account',
    actorId: playerId,
    sessionId: 'sess-player',
    email: 'player@local.test',
    linkedSoloActorIds: [],
  };
  const strangerActor = {
    kind: 'remote-account',
    actorId: strangerId,
    sessionId: 'sess-stranger',
    email: 'stranger@local.test',
    linkedSoloActorIds: [],
  };

  const project = createProjectPorts(db);
  const permissions = createPermissionsPorts(
    db,
    { actorHasAccessToSaga: project.actorHasAccessToSaga },
    project,
  );
  const world = createWorldPorts({
    authorize: permissions.authorize,
    store: createSqliteWorldReadStore(db),
    writeStore: createSqliteWorldWriteStore(db),
    db,
    actorCanAccessWorld: project.actorCanAccessWorld,
    resolveSagaProjectForWorld: project.resolveProjectIdForWorldAndPublicId,
    isActiveProjectMember: (projectId, actorIds) =>
      project.isActiveMember(projectId, actorIds) ||
      project.isProjectGm(projectId, actorIds),
    worldHasProjects: project.worldHasProjects,
  });
  const character = createCharacterPorts(db);
  const inventory = createInventoryPorts({
    db,
    world: { canReadWorldProfile: () => false, canEditWorldProfile: () => false },
    character: {
      getOwned: (actorId, characterId) =>
        character.getOwnedInventoryColumns(actorId, characterId),
      putOwned: (actorId, characterId, json, ver, updatedAt, revalidate, afterUpdate) =>
        character.putOwnedInventoryColumns(
          actorId,
          characterId,
          json,
          ver,
          updatedAt,
          revalidate,
          afterUpdate,
        ),
    },
  });

  // Seed GM world + Saga + Player membership.
  const worldRes = world.createOwnedWorld(gmActor, 'Dornhain-Welt');
  check(worldRes.ok, 'create GM world');
  const worldId = worldRes.value.id;

  const projectId = 'proj-dornhain-1';
  const sagaPublicId = 'SA-00042';
  const nowIso = '2026-12-23T22:00:00.000Z';
  db.prepare(
    `INSERT INTO projects (id, world_id, gm_user_id, title, created_at, public_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(projectId, worldId, gmId, 'Dornhain Saga', nowIso, sagaPublicId);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'player', 1, ?)`,
  ).run(projectId, playerId, nowIso);

  // Seed Stranger world + map (cross-world IDOR target).
  const otherWorldRes = world.createOwnedWorld(strangerActor, 'Fremdwelt');
  check(otherWorldRes.ok, 'create stranger world');
  const otherWorldId = otherWorldRes.value.id;
  const otherMapRes = world.upsertWorldAtlasMap(strangerActor, {
    worldProfileId: otherWorldId,
    mapId: null,
    parentMapId: null,
    kind: 'world',
    title: 'Fremdkarte',
    sortOrder: 0,
    bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    layers: { type: 'FeatureCollection', features: [] },
    basemapStoragePath: null,
    azgaarMapStoragePath: null,
    generatorMeta: { engine: 'unified_canvas' },
    expectedRevision: null,
  });
  check(otherMapRes.ok, 'create stranger map');
  const otherMap = otherMapRes.value;

  // Seed revealedMap with full GM secrets + fog + floor -1 + Terra Cona GM notes.
  const revealedMapRes = world.upsertWorldAtlasMap(gmActor, {
    worldProfileId: worldId,
    mapId: null,
    parentMapId: null,
    kind: 'settlement',
    title: 'Dornhain',
    sortOrder: 1,
    bounds: { minX: 0, minY: 0, maxX: 500, maxY: 500 },
    layers: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'pin-public-tavern',
          geometry: { type: 'Point', coordinates: [100, 100] },
          properties: { id: 'pin-public-tavern', name: 'Zum Hirsch', discovered: true, secret: false },
        },
        {
          type: 'Feature',
          id: 'pin-secret-vault',
          geometry: { type: 'Point', coordinates: [120, 120] },
          properties: { id: 'pin-secret-vault', name: 'Geheime Gruft', discovered: true, secret: true },
        },
        {
          type: 'Feature',
          id: 'pin-undiscovered-camp',
          geometry: { type: 'Point', coordinates: [200, 200] },
          properties: { id: 'pin-undiscovered-camp', name: 'Banditenlager', discovered: false, secret: false },
        },
      ],
    },
    basemapStoragePath: 'basemaps/dornhain.png',
    azgaarMapStoragePath: 'azgaar/dornhain-secret.map',
    generatorMeta: {
      engine: 'unified_canvas',
      unifiedCanvas: {
        floors: [
          { level: 0, name: 'Erdgeschoss', secret: false },
          { level: -1, name: 'Geheimkeller', secret: true },
        ],
        fogOfWar: {
          enabled: true,
          defaultHidden: true,
          revealedZones: [{ id: 'z-square', shape: 'circle', x: 100, y: 100, radius: 50 }],
        },
        objects: [
          { id: 'obj-visible', x: 100, y: 100, label: 'Brunnen', floorLevel: 0 },
          { id: 'obj-fog-hidden', x: 400, y: 400, label: 'Drachenschatz', floorLevel: 0 },
          { id: 'obj-secret', x: 100, y: 100, label: 'Falltür', secret: true, floorLevel: 0 },
        ],
        terraConaEdits: {
          overrides: {
            'bldg-1': { id: 'bldg-1', customName: 'Alte Schmiede', gmNotes: 'TOP_SECRET_GM_NOTE' },
          },
        },
      },
    },
    expectedRevision: null,
  });
  check(revealedMapRes.ok, 'create revealed map');
  const revealedMap = revealedMapRes.value;

  const hiddenMapRes = world.upsertWorldAtlasMap(gmActor, {
    worldProfileId: worldId,
    mapId: null,
    parentMapId: revealedMap.id,
    kind: 'scene',
    title: 'Geheimer Thronsaal',
    sortOrder: 2,
    bounds: { minX: 0, minY: 0, maxX: 200, maxY: 200 },
    layers: { type: 'FeatureCollection', features: [] },
    basemapStoragePath: null,
    azgaarMapStoragePath: 'azgaar/hidden.map',
    generatorMeta: { engine: 'unified_canvas' },
    expectedRevision: null,
  });
  check(hiddenMapRes.ok, 'create hidden map');
  const hiddenMap = hiddenMapRes.value;

  // Reveal ONLY revealedMap to the party (all 4 required rows).
  const revealedPlaceId = 'place-dornhain';
  const secretPlaceId = 'place-secret';
  db.prepare(
    `INSERT INTO world_places (id, world_profile_id, kind, name, status, created_at, updated_at)
     VALUES (?, ?, 'settlement', 'Dornhain', 'canonical', ?, ?)`,
  ).run(revealedPlaceId, worldId, nowIso, nowIso);
  db.prepare(
    `INSERT INTO world_place_map_links (id, world_profile_id, place_id, map_id, usage, created_at)
     VALUES (?, ?, ?, ?, 'primary', ?)`,
  ).run('link-dornhain', worldId, revealedPlaceId, revealedMap.id, nowIso);
  db.prepare(
    `INSERT INTO saga_asset_bindings (id, project_id, asset_kind, asset_id, reveal, label, metadata, world_place_id, updated_at)
     VALUES (?, ?, 'location', ?, 'party', 'Dornhain', '{}', ?, ?)`,
  ).run('bind-dornhain', projectId, revealedPlaceId, revealedPlaceId, nowIso);

  db.prepare(
    `INSERT INTO world_places (id, world_profile_id, kind, name, status, created_at, updated_at)
     VALUES (?, ?, 'site', 'Verborgene Kammer', 'draft', ?, ?)`,
  ).run(secretPlaceId, worldId, nowIso, nowIso);
  db.prepare(
    `INSERT INTO world_place_map_links (id, world_profile_id, place_id, map_id, usage, created_at)
     VALUES (?, ?, ?, ?, 'primary', ?)`,
  ).run('link-secret', worldId, secretPlaceId, hiddenMap.id, nowIso);
  // Prematurely party-bound draft place — defense-in-depth canonical filter MUST hide it from Players.
  db.prepare(
    `INSERT INTO world_places (id, world_profile_id, kind, name, status, created_at, updated_at)
     VALUES ('place-draft-bound', ?, 'site', 'Geheimer Entwurf', 'draft', ?, ?)`,
  ).run(worldId, nowIso, nowIso);
  db.prepare(
    `INSERT INTO saga_asset_bindings (id, project_id, asset_kind, asset_id, reveal, label, metadata, world_place_id, updated_at)
     VALUES ('bind-draft-bound', ?, 'location', 'place-draft-bound', 'party', 'Entwurf', '{}', 'place-draft-bound', ?)`,
  ).run(projectId, nowIso);

  const envMap = new Map([
    ['SAGATREE_MCP_ENABLED', '1'],
    ['AIBERTO_TOOLS_READ_ENABLED', '1'],
    ['AIBERTO_TOOLS_WRITE_ENABLED', '1'],
    ['AIBERTO_TOOLS_WRITE_ALLOWLIST', ATLAS_WRITE_TOOL_IDS.join(',')],
  ]);
  let currentNowMs = Date.parse('2026-12-23T22:00:00.000Z');
  const aibertoTools = createAibertoToolsUseCases({
    envGet: (k) => envMap.get(k),
    authorize: (a) => permissions.authorize('aiberto.tools', a, {}),
    authorizeWorldRead: (a, r) => permissions.authorize('world.read', a, r),
    character,
    inventory,
    world,
    session: null,
    db,
    now: () => new Date(currentNowMs),
    budgetPerMinute: 60,
  });
  const mcp = createMcpFacadeUseCases({
    envGet: (k) => envMap.get(k),
    db,
    aibertoTools,
    resolveLinkedSoloActorIds: () => [],
    now: () => new Date(currentNowMs),
    budgetPerMinute: 60,
  });

  const identity = {
    resolveSoloActor: () => ({ kind: 'solo-local', actorId: gmId }),
    resolveRemoteSession: async (headers) => {
      const who = headers.get('x-test-actor');
      if (who === 'gm') return { ok: true, actor: gmActor };
      if (who === 'player') return { ok: true, actor: playerActor };
      if (who === 'stranger') return { ok: true, actor: strangerActor };
      return { ok: false, code: 'UNAUTHENTICATED' };
    },
    linkSoloToRemoteAccount: () => ({ ok: false, error: 'unsupported' }),
  };

  const app = new Hono();
  mountMcpHttpRoutes(app, { mcp, identity });

  // Issue scoped MCP tokens for GM, Player, Stranger, and narrow-scoped GM.
  const allAtlasScopes = [...ATLAS_READ_TOOL_IDS, ...ATLAS_WRITE_TOOL_IDS];
  const gmToken = mcp.createToken(gmActor, { label: 'GM Atlas', scopes: allAtlasScopes });
  const playerToken = mcp.createToken(playerActor, { label: 'Player Atlas', scopes: allAtlasScopes });
  const strangerToken = mcp.createToken(strangerActor, { label: 'Stranger Atlas', scopes: allAtlasScopes });
  const narrowToken = mcp.createToken(gmActor, { label: 'Narrow GM', scopes: ['atlas.list_maps'] });
  check(gmToken.ok && playerToken.ok && strangerToken.ok && narrowToken.ok, 'create MCP tokens');

  async function mcpCall(token, method, params, id = 1) {
    const res = await app.request('http://localhost/api/v1/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    const body = await res.json();
    return { status: res.status, body };
  }

  async function callTool(token, name, args) {
    const res = await mcpCall(token, 'tools/call', { name, arguments: args });
    check(res.status === 200, `MCP HTTP 200 for ${name}`);
    const contentText = res.body.result?.content?.[0]?.text ?? '{}';
    return { isError: Boolean(res.body.result?.isError), payload: JSON.parse(contentText) };
  }

  // 1. GM reads full data via MCP.
  console.log('1) GM reads via MCP…');
  const gmList = await callTool(gmToken.plaintextToken, 'atlas.list_maps', { worldProfileId: worldId });
  check(!gmList.isError && gmList.payload.maps.length === 2, 'GM sees both maps');
  check(gmList.payload.maps.some((m) => m.id === revealedMap.id && m.hasAzgaarMap === true), 'GM sees hasAzgaarMap');

  const gmGet = await callTool(gmToken.plaintextToken, 'atlas.get_map', { mapId: revealedMap.id });
  check(!gmGet.isError, 'GM gets revealed map');
  check(gmGet.payload.map.azgaarMapStoragePath === 'azgaar/dornhain-secret.map', 'GM sees azgaar path');
  check(gmGet.payload.map.layers.features.length === 3, 'GM sees all 3 pins incl. secret & undiscovered');
  check(gmGet.payload.map.generatorMeta.unifiedCanvas.floors.length === 2, 'GM sees secret floor -1');
  check(gmGet.payload.map.generatorMeta.unifiedCanvas.objects.length === 3, 'GM sees fog-hidden & secret objects');

  const gmPlaces = await callTool(gmToken.plaintextToken, 'atlas.list_places', { worldProfileId: worldId });
  check(!gmPlaces.isError && gmPlaces.payload.places.length === 3, 'GM sees all 3 non-archived places');

  // 2. Player reads via MCP (even passing playerView: false!) — zero GM secrets leaked.
  console.log('2) Player party redaction (even with playerView: false)…');
  const plNoSaga = await callTool(playerToken.plaintextToken, 'atlas.list_maps', { worldProfileId: worldId });
  check(!plNoSaga.isError && plNoSaga.payload.maps.length === 0, 'Player omitting sagaPublicId sees empty list');
  const plPlacesNoSaga = await callTool(playerToken.plaintextToken, 'atlas.list_places', { worldProfileId: worldId });
  check(!plPlacesNoSaga.isError && plPlacesNoSaga.payload.places.length === 0, 'Player list_places omitting sagaPublicId sees empty list');
  const plBadSaga = await callTool(playerToken.plaintextToken, 'atlas.list_maps', { worldProfileId: worldId, sagaPublicId: 'SA-99999' });
  check(plBadSaga.isError && plBadSaga.payload.code === 'FORBIDDEN', 'Player foreign sagaPublicId -> FORBIDDEN');
  const badPv = await callTool(gmToken.plaintextToken, 'atlas.get_map', { mapId: revealedMap.id, playerView: 'false' });
  check(badPv.isError && badPv.payload.code === 'INVALID_ARGS', 'non-boolean playerView -> INVALID_ARGS');
  const plList = await callTool(playerToken.plaintextToken, 'atlas.list_maps', {
    worldProfileId: worldId,
    playerView: false,
    sagaPublicId,
  });
  check(!plList.isError && plList.payload.maps.length === 1, 'Player sees only 1 revealed map');
  check(plList.payload.maps[0].id === revealedMap.id && plList.payload.maps[0].hasAzgaarMap === false, 'Player hasAzgaarMap redacted');

  const plGet = await callTool(playerToken.plaintextToken, 'atlas.get_map', {
    mapId: revealedMap.id,
    playerView: false,
    sagaPublicId,
  });
  check(!plGet.isError, 'Player gets revealed map');
  const plJson = JSON.stringify(plGet.payload.map);
  check(!plJson.includes('Geheime Gruft'), 'no secret pin leaked to player');
  check(!plJson.includes('Banditenlager'), 'no undiscovered pin leaked to player');
  check(!plJson.includes('Geheimkeller'), 'no secret floor leaked to player');
  check(!plJson.includes('Drachenschatz'), 'no fog-hidden object leaked to player');
  check(!plJson.includes('Falltür'), 'no secret object leaked to player');
  check(!plJson.includes('dornhain-secret.map'), 'no azgaarMapStoragePath leaked to player');
  check(!plJson.includes('TOP_SECRET_GM_NOTE'), 'no GM override notes leaked to player');
  check(plJson.includes('Zum Hirsch') && plJson.includes('Brunnen'), 'visible content still present');
  check(plGet.payload.map.azgaarMapStoragePath === null, 'azgaarMapStoragePath is null for player');

  const plHidden = await callTool(playerToken.plaintextToken, 'atlas.get_map', {
    mapId: hiddenMap.id,
    playerView: false,
    sagaPublicId,
  });
  const plMissing = await callTool(playerToken.plaintextToken, 'atlas.get_map', {
    mapId: 'does-not-exist-map',
    playerView: false,
    sagaPublicId,
  });
  check(plHidden.isError && plHidden.payload.code === 'FORBIDDEN', 'Player hidden map -> FORBIDDEN');
  check(plMissing.isError && plMissing.payload.code === 'FORBIDDEN', 'Player missing map -> FORBIDDEN');
  check(plHidden.payload.message === plMissing.payload.message, 'non-disclosing identical error message');

  const plPlaces = await callTool(playerToken.plaintextToken, 'atlas.list_places', {
    worldProfileId: worldId,
    playerView: false,
    sagaPublicId,
  });
  check(!plPlaces.isError && plPlaces.payload.places.length === 1 && plPlaces.payload.places[0].id === revealedPlaceId, 'Player sees only canonical revealed place');

  // 3. Stranger denied everywhere + narrow scope denied.
  console.log('3) Stranger & scope denials…');
  for (const [toolName, args] of [
    ['atlas.list_maps', { worldProfileId: worldId }],
    ['atlas.get_map', { mapId: revealedMap.id }],
    ['atlas.list_places', { worldProfileId: worldId }],
    ['atlas.upsert_map_metadata', { worldProfileId: worldId, mapId: revealedMap.id, title: 'Hacked' }],
    ['atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: false }],
    ['atlas.upsert_building_override', { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'bldg-1', deleted: true }],
    ['atlas.add_pin_or_poi', { worldProfileId: worldId, mapId: revealedMap.id, name: 'Evil', x: 1, y: 1 }],
  ]) {
    const sr = await callTool(strangerToken.plaintextToken, toolName, args);
    check(sr.isError && sr.payload.code === 'FORBIDDEN', `Stranger denied on ${toolName}`);
  }
  const narrowRes = await callTool(narrowToken.plaintextToken, 'atlas.get_map', { mapId: revealedMap.id });
  check(narrowRes.isError && narrowRes.payload.code === 'SCOPE_DENIED', 'Narrow token denied on atlas.get_map');

  // Player denied on all 4 write tools (propose).
  for (const [toolName, args] of [
    ['atlas.upsert_map_metadata', { worldProfileId: worldId, mapId: revealedMap.id, title: 'Hacked' }],
    ['atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: false }],
    ['atlas.upsert_building_override', { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'bldg-1', deleted: true }],
    ['atlas.add_pin_or_poi', { worldProfileId: worldId, mapId: revealedMap.id, name: 'Evil', x: 1, y: 1 }],
  ]) {
    const pr = await callTool(playerToken.plaintextToken, toolName, args);
    check(pr.isError && pr.payload.code === 'FORBIDDEN', `Player denied write on ${toolName}`);
  }

  // Cross-world IDOR: GM cannot target stranger's map with GM's worldProfileId.
  const idorRes = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.upsert_map_metadata',
    args: { worldProfileId: worldId, mapId: otherMap.id, title: 'CrossWorld' },
  });
  check(idorRes.status === 'error' && idorRes.code === 'FORBIDDEN', 'Cross-world mapId IDOR rejected');
  check(idorRes.message === plMissing.payload.message, 'Cross-world IDOR returns non-disclosing message');

  // Direct invoke on write tool -> CONFIRMATION_REQUIRED.
  const directWrite = await aibertoTools.invoke(gmActor, {
    toolId: 'atlas.upsert_map_metadata',
    args: { worldProfileId: worldId, mapId: revealedMap.id, title: 'Bypass' },
  });
  check(directWrite.status === 'error' && directWrite.code === 'CONFIRMATION_REQUIRED', 'direct invoke cannot bypass confirm');

  // Prototype-pollution keys rejected.
  const evilArgs = JSON.parse('{"worldProfileId":"' + worldId + '","mapId":"' + revealedMap.id + '","buildingId":"bldg-1","deleted":true,"__proto__":{"polluted":true}}');
  const protoRes = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.upsert_building_override',
    args: evilArgs,
  });
  check(protoRes.status === 'error' && protoRes.code === 'INVALID_ARGS', 'prototype-pollution key rejected');
  const resKeyRes = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.upsert_building_override',
    args: { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'constructor', deleted: true },
  });
  check(resKeyRes.status === 'error' && resKeyRes.code === 'INVALID_ARGS', 'reserved buildingId rejected');

  // Additional domain validation negatives (aligned with Atlas domain contracts + schema parity).
  for (const [label, toolId, args] of [
    ['fog radius overflow', 'atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: true, revealedZones: [{ id: 'z-big', shape: 'circle', x: 0, y: 0, radius: 1e308 }] }],
    ['fog floorLevel out of range', 'atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: true, revealedZones: [{ id: 'z-fl', shape: 'circle', x: 0, y: 0, radius: 10, floorLevel: 15 }] }],
    ['fog duplicate zone id', 'atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: true, revealedZones: [{ id: 'dup', shape: 'circle', x: 0, y: 0, radius: 10 }, { id: 'dup', shape: 'circle', x: 5, y: 5, radius: 10 }] }],
    ['fog 3-tuple polygon point', 'atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: true, revealedZones: [{ id: 'p3', shape: 'polygon', x: 0, y: 0, points: [[0, 0, 1], [10, 0], [0, 10]] }] }],
    ['fog polygon missing x/y', 'atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: true, revealedZones: [{ id: 'px', shape: 'polygon', points: [[0, 0], [10, 0], [0, 10]] }] }],
    ['fog typo key revealZones', 'atlas.update_fog_of_war', { worldProfileId: worldId, mapId: revealedMap.id, enabled: true, revealZones: [] }],
    ['building cust:* rejected', 'atlas.upsert_building_override', { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'cust:1', deleted: true }],
    ['building scale > 3.5 rejected', 'atlas.upsert_building_override', { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'bldg-1', scale: 50 }],
    ['building invalid assetId', 'atlas.upsert_building_override', { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'bldg-1', assetId: 'Bad_Asset!' }],
    ['building empty patch', 'atlas.upsert_building_override', { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'bldg-1' }],
    ['metadata empty patch', 'atlas.upsert_map_metadata', { worldProfileId: worldId, mapId: revealedMap.id }],
    ['metadata invalid kind', 'atlas.upsert_map_metadata', { worldProfileId: worldId, mapId: revealedMap.id, kind: 'galaxy' }],
  ]) {
    const res = await aibertoTools.propose(gmActor, { toolId, args });
    check(res.status === 'error' && res.code === 'INVALID_ARGS', `${label} -> INVALID_ARGS`);
  }

  // 4. All 4 write tools succeed via propose -> confirm and preserve unrelated fields.
  console.log('4) All 4 Atlas write tools (propose → confirm + preservation + CAS + replay)…');

  // 4a. upsert_map_metadata
  const metaProp = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.upsert_map_metadata',
    args: { worldProfileId: worldId, mapId: revealedMap.id, title: 'Dornhain Neu', sortOrder: 5 },
  });
  check(metaProp.status === 'proposed', 'metadata proposal created');
  const metaConf = await aibertoTools.confirmProposal(gmActor, {
    proposalId: metaProp.proposal.proposalId,
    nonce: metaProp.proposal.nonce,
    argsHash: metaProp.proposal.argsHash,
    expectedRevision: metaProp.proposal.expectedRevision,
    idempotencyKey: 'idem-meta-1',
  });
  check(metaConf.status === 'ok' && metaConf.idempotentReplay === false, 'metadata applied');

  // Idempotent replay (SCN-016)
  const metaReplay = await aibertoTools.confirmProposal(gmActor, {
    proposalId: metaProp.proposal.proposalId,
    nonce: metaProp.proposal.nonce,
    argsHash: metaProp.proposal.argsHash,
    expectedRevision: metaProp.proposal.expectedRevision,
    idempotencyKey: 'idem-meta-1',
  });
  check(metaReplay.status === 'ok' && metaReplay.idempotentReplay === true, 'metadata idempotent replay');

  const afterMeta = world.getWorldAtlasMap(gmActor, revealedMap.id, false, null);
  check(afterMeta.ok && afterMeta.value.title === 'Dornhain Neu' && afterMeta.value.sortOrder === 5, 'metadata persisted');
  check(afterMeta.value.revision === 2, 'revision bumped to 2');
  check(afterMeta.value.bounds.maxX === 500 && afterMeta.value.layers.features.length === 3, 'bounds & layers preserved');
  check(afterMeta.value.azgaarMapStoragePath === 'azgaar/dornhain-secret.map', 'azgaar path preserved');
  check(afterMeta.value.basemapStoragePath === 'basemaps/dornhain.png', 'basemap path preserved');

  // 4b. update_fog_of_war (circle + rect + polygon with x,y) + preserve existing when omitted
  const fogProp = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.update_fog_of_war',
    args: {
      worldProfileId: worldId,
      mapId: revealedMap.id,
      enabled: true,
      defaultHidden: true,
      revealedZones: [
        { id: 'z1', shape: 'circle', x: 100, y: 100, radius: 60 },
        { id: 'z2', shape: 'rect', x: 10, y: 10, w: 40, h: 30 },
        { id: 'z3', shape: 'polygon', x: 20, y: 20, points: [[0, 0], [50, 0], [25, 40]] },
      ],
    },
  });
  check(fogProp.status === 'proposed', 'fog proposal created');
  // Create a stale competing proposal before applying fogProp.
  const staleProp = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.upsert_map_metadata',
    args: { worldProfileId: worldId, mapId: revealedMap.id, title: 'Stale Title' },
  });
  check(staleProp.status === 'proposed', 'stale competing proposal created');

  const fogConf = await aibertoTools.confirmProposal(gmActor, {
    proposalId: fogProp.proposal.proposalId,
    nonce: fogProp.proposal.nonce,
    argsHash: fogProp.proposal.argsHash,
    expectedRevision: fogProp.proposal.expectedRevision,
  });
  check(fogConf.status === 'ok', 'fog update applied');

  const staleConf = await aibertoTools.confirmProposal(gmActor, {
    proposalId: staleProp.proposal.proposalId,
    nonce: staleProp.proposal.nonce,
    argsHash: staleProp.proposal.argsHash,
    expectedRevision: staleProp.proposal.expectedRevision,
  });
  check(staleConf.status === 'error' && staleConf.code === 'STALE_REVISION' && staleConf.httpStatus === 409, 'stale proposal rejected with 409');

  // Toggle fog enabled=false while omitting revealedZones -> preserves 3 zones!
  const fogToggle = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.update_fog_of_war',
    args: { worldProfileId: worldId, mapId: revealedMap.id, enabled: false },
  });
  check(fogToggle.status === 'proposed', 'fog toggle proposal created');
  const fogToggleConf = await aibertoTools.confirmProposal(gmActor, {
    proposalId: fogToggle.proposal.proposalId,
    nonce: fogToggle.proposal.nonce,
    argsHash: fogToggle.proposal.argsHash,
    expectedRevision: fogToggle.proposal.expectedRevision,
  });
  check(fogToggleConf.status === 'ok', 'fog toggle applied');
  const afterFog = world.getWorldAtlasMap(gmActor, revealedMap.id, false, null);
  check(afterFog.ok && afterFog.value.generatorMeta.unifiedCanvas.fogOfWar.revealedZones.length === 3, 'existing fog zones preserved when omitted');
  check(afterFog.value.generatorMeta.unifiedCanvas.fogOfWar.enabled === false, 'fog enabled toggled false');

  // 4c. upsert_building_override (reversible soft deleted: true)
  const ovProp = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.upsert_building_override',
    args: { worldProfileId: worldId, mapId: revealedMap.id, buildingId: 'bldg-1', deleted: true, scale: 1.5 },
  });
  check(ovProp.status === 'proposed', 'building override proposal created');
  check(ovProp.proposal.summaryDe.includes('reversibel') && ovProp.proposal.preview.reversible === true, 'soft-delete surfaced in German summary');
  const ovConf = await aibertoTools.confirmProposal(gmActor, {
    proposalId: ovProp.proposal.proposalId,
    nonce: ovProp.proposal.nonce,
    argsHash: ovProp.proposal.argsHash,
    expectedRevision: ovProp.proposal.expectedRevision,
  });
  check(ovConf.status === 'ok', 'building override applied');
  const afterOv = world.getWorldAtlasMap(gmActor, revealedMap.id, false, null);
  const ovEntry = afterOv.value.generatorMeta.unifiedCanvas.terraConaEdits.overrides['bldg-1'];
  check(ovEntry.deleted === true && ovEntry.scale === 1.5 && ovEntry.customName === 'Alte Schmiede' && ovEntry.gmNotes === 'TOP_SECRET_GM_NOTE', 'override merged preserving existing fields');

  // 4d. add_pin_or_poi (direct + duplicate rejection)
  const pinProp = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.add_pin_or_poi',
    args: {
      worldProfileId: worldId,
      mapId: revealedMap.id,
      pinId: 'pin-shrine',
      name: 'Alter Schrein',
      x: 110,
      y: 115,
      category: 'landmark',
      discovered: true,
      secret: false,
    },
  });
  check(pinProp.status === 'proposed', 'pin proposal created');
  const pinConf = await aibertoTools.confirmProposal(gmActor, {
    proposalId: pinProp.proposal.proposalId,
    nonce: pinProp.proposal.nonce,
    argsHash: pinProp.proposal.argsHash,
    expectedRevision: pinProp.proposal.expectedRevision,
  });
  check(pinConf.status === 'ok', 'pin applied');
  const dupPin = await aibertoTools.propose(gmActor, {
    toolId: 'atlas.add_pin_or_poi',
    args: { worldProfileId: worldId, mapId: revealedMap.id, pinId: 'pin-shrine', name: 'Dup', x: 1, y: 1 },
  });
  check(dupPin.status === 'error' && dupPin.httpStatus === 409, 'duplicate pinId rejected');

  // 5. MCP write call creates pending proposal ONLY (withholds nonce); owner browser dismisses.
  console.log('5) MCP write proposal-only + nonce withheld + browser dismiss + schema parity…');
  const revBeforeMcp = world.getWorldAtlasMap(gmActor, revealedMap.id, false, null).value.revision;
  const mcpPinRes = await callTool(gmToken.plaintextToken, 'atlas.add_pin_or_poi', {
    worldProfileId: worldId,
    mapId: revealedMap.id,
    name: 'MCP Turm',
    x: 250,
    y: 260,
    secret: true,
  });
  check(!mcpPinRes.isError && mcpPinRes.payload.status === 'proposed', 'MCP returns proposed');
  check(mcpPinRes.payload.requiresConfirmation === true, 'requiresConfirmation true');
  check(!('nonce' in mcpPinRes.payload.proposal), 'MCP withholds plaintext nonce');
  check(world.getWorldAtlasMap(gmActor, revealedMap.id, false, null).value.revision === revBeforeMcp, 'map NOT mutated by MCP call');

  // Audit check: targetResourceType = world_atlas_map.
  const auditRows = aibertoTools.listAuditForActor(gmActor, 50);
  check(
    auditRows.some((r) => r.targetResourceType === 'world_atlas_map' && r.targetResourceId === revealedMap.id && r.action === 'confirmed'),
    'audit rows record world_atlas_map targetResourceType',
  );

  // Test MCP actor cannot confirm its own proposal (only browser session can).
  const mcpActor = {
    ...gmActor,
    sessionId: `mcp:${gmToken.record.id}`,
  };
  const mcpConfirmAttempt = await aibertoTools.confirmProposal(mcpActor, {
    proposalId: mcpPinRes.payload.proposal.proposalId,
    nonce: 'fake-nonce',
    argsHash: mcpPinRes.payload.proposal.argsHash,
    expectedRevision: mcpPinRes.payload.proposal.expectedRevision,
  });
  check(mcpConfirmAttempt.status === 'error' && mcpConfirmAttempt.code === 'FORBIDDEN', 'MCP actor cannot confirm proposals');

  // Test dismissProposal records world_atlas_map targetResourceType/Id.
  const dismissRes = await aibertoTools.dismissProposal(gmActor, {
    proposalId: mcpPinRes.payload.proposal.proposalId,
  });
  check(dismissRes.status === 'ok' && dismissRes.proposalStatus === 'dismissed', 'GM browser session can dismiss MCP proposal');
  const dismissAudit = aibertoTools
    .listAuditForActor(gmActor, 100)
    .find((r) => r.action === 'dismissed' && r.proposalId === mcpPinRes.payload.proposal.proposalId);
  check(
    Boolean(dismissAudit && dismissAudit.targetResourceType === 'world_atlas_map' && dismissAudit.targetResourceId === revealedMap.id),
    'dismiss audit records world_atlas_map targetResourceType/Id',
  );

  // Verify tools/list returns JSON schemas with anyOf / oneOf parity for Atlas tools.
  const toolsListRes = await mcpCall(gmToken.plaintextToken, 'tools/list', {});
  const listedTools = toolsListRes.body.result?.tools ?? [];
  const listedNames = listedTools.map((t) => t.name);
  for (const id of allAtlasScopes) {
    check(listedNames.includes(id), `tools/list includes ${id}`);
  }
  const metaTool = listedTools.find((t) => t.name === 'atlas.upsert_map_metadata');
  const ovTool = listedTools.find((t) => t.name === 'atlas.upsert_building_override');
  const fogTool = listedTools.find((t) => t.name === 'atlas.update_fog_of_war');
  check(Array.isArray(metaTool?.inputSchema?.anyOf), 'upsert_map_metadata schema has anyOf');
  check(Array.isArray(ovTool?.inputSchema?.anyOf), 'upsert_building_override schema has anyOf');
  check(Array.isArray(fogTool?.inputSchema?.properties?.revealedZones?.items?.oneOf), 'update_fog_of_war revealedZones has oneOf');

  // Verify tools/list hides Atlas write tools when AIBERTO_TOOLS_WRITE_ENABLED is off.
  envMap.set('AIBERTO_TOOLS_WRITE_ENABLED', '0');
  const toolsOffRes = await mcpCall(gmToken.plaintextToken, 'tools/list', {});
  const offNames = (toolsOffRes.body.result?.tools ?? []).map((t) => t.name);
  check(!offNames.some((n) => ATLAS_WRITE_TOOL_IDS.includes(n)), 'tools/list hides Atlas write tools when flag OFF');
  envMap.set('AIBERTO_TOOLS_WRITE_ENABLED', '1');

  console.log('PASS: Atlas Tool-Pack self-test (3 read + 4 proposal/confirm write + MCP redaction + IDOR + CAS + replay).');
} finally {
  try {
    db?.close();
  } catch {
    /* ignore */
  }
  rmSync(work, { recursive: true, force: true });
}
