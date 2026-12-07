#!/usr/bin/env node
/**
 * atlas-play-objects-fog.self-test — #1316 (ATL4-X01) Play Objects, Token Interaction & Fog-of-War.
 * Location: scripts/atlas-play-objects-fog.self-test.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);

// 1) Pure domain isolation + typed-strict guard (#1316)
{
  const src = readFileSync(join(root, 'src/domains/world/atlas/atlas-play-objects.ts'), 'utf8');
  assert.ok(!src.includes("from 'three'") && !src.includes('from "three"'), 'atlas-play-objects must stay Three-free');
  assert.ok(!src.includes("from 'react'") && !src.includes('from "react"'), 'atlas-play-objects must stay React-free');
  assert.ok(
    !src.includes(' as any') && !src.includes('@ts-ignore') && !src.includes('@ts-expect-error'),
    'atlas-play-objects must stay typed-strict',
  );
}

const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const sceneMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-scene.ts'));
const playThree = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-play-objects.ts'));
const serverProj = jiti(join(root, 'server/src/modules/world/internal/party-map-projection.ts'));
const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { WorldAtlasStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/world-atlas-store.ts')).href
);

// 2) Legacy non-play docs stay byte-identical & never inject play keys
const legacyWallId = 'w-legacy-1';
const legacyDoorId = 'd-legacy-1';
const legacyDoc = {
  ...atlas.emptyUnifiedCanvasDoc(false),
  walls: [{ id: legacyWallId, x1: 200, y1: 200, x2: 400, y2: 200, width: 12 }],
  doors: [{ id: legacyDoorId, wallId: legacyWallId, t: 0.5, width: 32, openingKind: 'door' }],
  objects: [{ id: 'o-legacy-1', type: 'haus', x: 300, y: 340, size: 0.8, angle: 0 }],
};
const serializedLegacy = atlas.serializeUnifiedCanvasDoc(legacyDoc);
const legacyJson = JSON.stringify(serializedLegacy);
assert.equal(legacyJson.includes('"tokens"'), false, 'legacy doc omits tokens key');
assert.equal(legacyJson.includes('"fogOfWar"'), false, 'legacy doc omits fogOfWar key');
assert.equal(legacyJson.includes('"doorState"'), false, 'legacy default door omits doorState key');
assert.equal(
  atlas.parseUnifiedCanvasDoc(serializedLegacy) !== null,
  true,
  'legacy doc parses cleanly',
);

// 3) Parse / serialize roundtrip & malformed payload rejection (tokens, doorState, fogOfWar)
const tokPc = atlas.createAtlasToken({
  id: 'tok-pc-1',
  label: 'Alrik',
  kind: 'pc',
  x: 260,
  y: 260,
  radius: 22,
  angle: 405,
  refId: 'char-alrik-1',
});
assert.ok(tokPc, 'PC token created');
assert.equal(tokPc.angle, 45, 'token angle normalized to [0, 360)');

const tokCreatureSecret = atlas.createAtlasToken({
  id: 'tok-gob-secret',
  label: 'Goblinschleicher',
  kind: 'creature',
  x: 760,
  y: 760,
  radius: 100, // clamped to max 80
  secret: true,
});
assert.ok(tokCreatureSecret);
assert.equal(tokCreatureSecret.radius, atlas.ATLAS_TOKEN_MAX_RADIUS, 'token radius clamped to max');

const tokNpcHidden = atlas.createAtlasToken({
  id: 'tok-npc-hidden',
  label: 'Wächter im Schatten',
  kind: 'npc',
  x: 780,
  y: 780,
  radius: 16,
  secret: false,
});
assert.ok(tokNpcHidden);

const tokMarker = atlas.createAtlasToken({
  id: 'tok-marker-1',
  label: 'Wegpunkt Nord',
  kind: 'marker',
  x: 270,
  y: 270,
  radius: 1, // clamped to min 6
});
assert.ok(tokMarker);
assert.equal(tokMarker.radius, atlas.ATLAS_TOKEN_MIN_RADIUS, 'token radius clamped to min');

// Reject malformed token / fog inputs
assert.equal(atlas.parseUnifiedCanvasToken({ id: '', label: 'Bad', kind: 'pc', x: 10, y: 10, radius: 10 }), null);
assert.equal(atlas.parseUnifiedCanvasToken({ id: 't1', label: 'Bad', kind: 'dragon', x: 10, y: 10, radius: 10 }), null);
assert.equal(atlas.parseAtlasDoorState('broken'), undefined);
assert.equal(atlas.parseAtlasFogRevealZone({ id: 'z1', shape: 'circle', x: 100, y: 100, radius: -5 }), null);
assert.equal(atlas.parseAtlasFogRevealZone({ id: 'z2', shape: 'polygon', x: 0, y: 0, points: [[0, 0], [10, 0]] }), null);

// Encounter participant seed projection: spatial refs only (no HP / turn state)
const seeds = atlas.projectEncounterParticipantsToTokenSeeds([
  { id: 'enc-1', kind: 'pc', refId: 'pc-1', name: 'Aurelia' },
  { id: 'enc-2', kind: 'npc', refId: 'npc-1', name: 'Skelett' },
]);
assert.equal(seeds.length, 2);
assert.equal(seeds[0].kind, 'pc');
assert.equal(seeds[0].refId, 'pc-1');
assert.equal('hp' in seeds[0], false, 'token seed never duplicates encounter HP');
assert.equal('turn' in seeds[0], false, 'token seed never duplicates encounter turn order');

// 4) Undo/Redo across all Slice 5 operations (doors, tokens, fog zones)
let doc = legacyDoc;
let hist = atlas.emptyAtlasEditHistory();
const applyTracked = (op) => {
  hist = atlas.pushAtlasEdit(hist, doc);
  doc = atlas.applyMapEdit(doc, op);
};

applyTracked({ op: 'set_door_state', id: legacyDoorId, doorState: 'open' });
assert.equal(doc.doors[0].doorState, 'open');

applyTracked({ op: 'add_token', token: tokPc });
applyTracked({ op: 'add_token', token: tokCreatureSecret });
applyTracked({ op: 'add_token', token: tokNpcHidden });
applyTracked({ op: 'add_token', token: tokMarker });
assert.equal(doc.tokens?.length, 4);

applyTracked({ op: 'move_token', id: tokPc.id, x: 280, y: 290 });
assert.equal(doc.tokens.find((t) => t.id === tokPc.id)?.x, 280);

applyTracked({ op: 'update_token', id: tokPc.id, patch: { label: 'Alrik (Held)', angle: 90, radius: 24 } });
assert.equal(doc.tokens.find((t) => t.id === tokPc.id)?.label, 'Alrik (Held)');

applyTracked({ op: 'set_fog_of_war', enabled: true, defaultHidden: true });
applyTracked({
  op: 'add_fog_reveal_zone',
  zone: { id: 'fog-z-1', shape: 'circle', x: 280, y: 280, radius: 130 },
});
applyTracked({
  op: 'add_fog_reveal_zone',
  zone: { id: 'fog-z-secret-floor', shape: 'rect', x: 100, y: 100, w: 90, h: 90, floorLevel: 1 },
});
assert.equal(doc.fogOfWar?.enabled, true);
assert.equal(doc.fogOfWar?.revealedZones.length, 2);

// Verify roundtrip of full doc + fingerprint sensitivity
const fpBase = atlas.buildAtlasProductGeometryPlan(legacyDoc, 'interior').contentFingerprint;
const fpPlay = atlas.buildAtlasProductGeometryPlan(doc, 'interior').contentFingerprint;
assert.notEqual(fpBase, fpPlay, 'geometry fingerprint reflects doors/tokens/fog');
const rtDoc = atlas.parseUnifiedCanvasDoc(atlas.serializeUnifiedCanvasDoc(doc));
assert.ok(rtDoc, 'full Slice 5 doc roundtrips cleanly');
assert.equal(rtDoc.tokens?.length, 4);
assert.equal(rtDoc.doors[0].doorState, 'open');
assert.equal(rtDoc.fogOfWar?.revealedZones.length, 2);

// Undo & redo check on fog zone + token
const afterUndoZone = atlas.undoAtlasEdit(hist, doc);
assert.ok(afterUndoZone);
assert.equal(afterUndoZone.doc.fogOfWar?.revealedZones.length, 1);
const afterRedoZone = atlas.redoAtlasEdit(afterUndoZone.history, afterUndoZone.doc);
assert.ok(afterRedoZone);
assert.equal(afterRedoZone.doc.fogOfWar?.revealedZones.length, 2);

// Test remove_fog_reveal_zone / clear_fog_reveal_zones / remove_token cleanly
const docRemovedZone = atlas.applyMapEdit(doc, { op: 'remove_fog_reveal_zone', id: 'fog-z-secret-floor' });
assert.equal(docRemovedZone.fogOfWar?.revealedZones.length, 1);
const docClearedZones = atlas.applyMapEdit(docRemovedZone, { op: 'clear_fog_reveal_zones' });
assert.equal(docClearedZones.fogOfWar?.revealedZones.length, 0);
const docRemovedTok = atlas.applyMapEdit(doc, { op: 'remove_token', id: tokMarker.id });
assert.equal(docRemovedTok.tokens?.length, 3);

// 5) Real Host SQLite WorldAtlasStore GM vs Party Projection & Server-Side Redaction
// Add a secret room & floor 1 secret wall + hidden unrevealed door/wall/object to prove server redaction
const redactionTestDoc = {
  ...doc,
  floors: [
    { level: 0, label: 'EG', secret: false },
    { level: 1, label: 'Geheimgeschoss', secret: true },
  ],
  walls: [
    { id: legacyWallId, x1: 240, y1: 240, x2: 320, y2: 240, width: 12 }, // inside fog-z-1
    { id: 'w-fog-hidden', x1: 720, y1: 720, x2: 860, y2: 720, width: 12 }, // outside fog-z-1
  ],
  doors: [
    { id: legacyDoorId, wallId: legacyWallId, t: 0.5, width: 32, openingKind: 'door', doorState: 'locked' },
    { id: 'd-fog-hidden', wallId: 'w-fog-hidden', t: 0.5, width: 32, openingKind: 'door', doorState: 'closed' },
    { id: 'd-unanchored', wallId: 123, t: 0.5, width: 32, openingKind: 'door', doorState: 'open' }, // malformed/unanchored fail-closed test
  ],
  objects: [
    { id: 'o-revealed', type: 'tisch', x: 280, y: 280, size: 0.8, angle: 0 },
    { id: 'o-fog-hidden', type: 'truhe', x: 780, y: 780, size: 0.8, angle: 0 },
  ],
  rooms: [
    { id: 'r-revealed', label: 'Flur', x: 220, y: 220, w: 120, h: 120, material: 'stein', floorLevel: 0 },
    { id: 'r-fog-hidden', label: 'Schattenkammer', x: 700, y: 700, w: 140, h: 140, material: 'stein', floorLevel: 0 },
    { id: 'r-neg-hidden', label: 'Keller', x: 900, y: 900, w: -80, h: -80, material: 'stein', floorLevel: 0 },
    { id: 'r-poly-hidden', label: 'Polygongruft', material: 'stein', floorLevel: 0, points: [[740, 740], [820, 740], [820, 820]] },
  ],
  strokes: [
    { id: 's-revealed', material: 'wasser', width: 16, points: [[260, 260], [300, 300]] },
    { id: 's-fog-hidden', material: 'strasse', width: 18, points: [[740, 740], [860, 860]] },
  ],
};

// Domain vs Server party-map-projection parity + leak checks for unrevealed rooms/walls/doors/strokes
const rawMeta = {
  engine: 'unified_canvas',
  unifiedCanvas: atlas.serializeUnifiedCanvasDoc(redactionTestDoc),
};
assert.equal(
  serverProj.partyPayloadLeaksSecrets({
    generatorMeta: {
      engine: 'unified_canvas',
      unifiedCanvas: {
        ...rawMeta.unifiedCanvas,
        tokens: [tokPc],
        objects: [{ id: 'o-revealed', type: 'tisch', x: 280, y: 280, size: 0.8, angle: 0 }],
        strokes: [{ id: 's-fog-hidden', material: 'strasse', width: 18, points: [[740, 740], [860, 860]] }],
      },
    },
  }),
  true,
  'partyPayloadLeaksSecrets flags unrevealed stroke under Fog-of-War',
);
assert.equal(
  serverProj.partyPayloadLeaksSecrets({
    generatorMeta: {
      engine: 'unified_canvas',
      unifiedCanvas: {
        ...rawMeta.unifiedCanvas,
        tokens: [tokPc],
        objects: [],
        strokes: [],
        rooms: [{ id: 'r-poly-hidden', material: 'stein', points: [[740, 740], [820, 740], [820, 820]] }],
      },
    },
  }),
  true,
  'partyPayloadLeaksSecrets flags unrevealed polygon room under Fog-of-War',
);

// Diagonal wall/stroke intersection regression (Codex P1: AABB overlap must NOT expose distant diagonal geometry)
{
  const diagCornerMeta = {
    engine: 'unified_canvas',
    unifiedCanvas: {
      format: 'unified_canvas_v1',
      walls: [{ id: 'w-diag', x1: 0, y1: 0, x2: 100, y2: 100, width: 12 }],
      strokes: [{ id: 's-diag', material: 'strasse', width: 12, points: [[0, 0], [100, 100]] }],
      doors: [],
      rooms: [],
      objects: [],
      fogOfWar: {
        enabled: true,
        defaultHidden: true,
        revealedZones: [{ id: 'z-corner', shape: 'circle', x: 0, y: 100, radius: 5 }],
      },
    },
  };
  assert.equal(
    serverProj.partyPayloadLeaksSecrets({ generatorMeta: diagCornerMeta }),
    true,
    'partyPayloadLeaksSecrets catches diagonal wall leaking via AABB corner overlap',
  );
  const redactedDiag = serverProj.redactPartyGeneratorMeta(diagCornerMeta);
  assert.equal(redactedDiag.unifiedCanvas.walls.length, 0, 'diagonal wall outside reveal circle stripped');
  assert.equal(redactedDiag.unifiedCanvas.strokes.length, 0, 'diagonal stroke outside reveal circle stripped');
  assert.equal(serverProj.partyPayloadLeaksSecrets({ generatorMeta: redactedDiag }), false);

  const touchMeta = {
    ...diagCornerMeta,
    unifiedCanvas: {
      ...diagCornerMeta.unifiedCanvas,
      fogOfWar: {
        enabled: true,
        defaultHidden: true,
        revealedZones: [{ id: 'z-mid', shape: 'circle', x: 50, y: 50, radius: 5 }],
      },
    },
  };
  const redactedTouch = serverProj.redactPartyGeneratorMeta(touchMeta);
  assert.equal(redactedTouch.unifiedCanvas.walls.length, 1, 'diagonal wall touching reveal circle kept');
  assert.equal(redactedTouch.unifiedCanvas.strokes.length, 1, 'diagonal stroke touching reveal circle kept');
}
const serverRedactedMeta = serverProj.redactPartyGeneratorMeta(rawMeta);
const domainRedactedMeta = atlas.redactPartyGeneratorMeta(rawMeta);
assert.deepEqual(serverRedactedMeta, domainRedactedMeta, 'server & domain party projection match verbatim');
assert.equal(
  serverProj.partyPayloadLeaksSecrets({ generatorMeta: serverRedactedMeta }),
  false,
  'server redacted payload passes partyPayloadLeaksSecrets',
);

// Fingerprint sensitivity to reveal zone radius & floor filtering for tokens (#1316)
const fpRadiusA = atlas.atlasPlayObjectsFingerprint([tokPc], {
  enabled: true,
  defaultHidden: true,
  revealedZones: [{ id: 'z-r', shape: 'circle', x: 200, y: 200, radius: 60 }],
});
const fpRadiusB = atlas.atlasPlayObjectsFingerprint([tokPc], {
  enabled: true,
  defaultHidden: true,
  revealedZones: [{ id: 'z-r', shape: 'circle', x: 200, y: 200, radius: 140 }],
});
assert.notEqual(fpRadiusA, fpRadiusB, 'atlasPlayObjectsFingerprint reflects zone radius edits');

const multiFloorTokDoc = {
  ...legacyDoc,
  tokens: [
    tokPc,
    { ...tokMarker, id: 'tok-upper', floorLevel: 1 },
  ],
};
assert.equal(atlas.filterDocForActiveFloor(multiFloorTokDoc, 0).tokens?.length, 1, 'floor filter strips upper-story tokens on EG');
assert.equal('tokens' in atlas.filterDocForActiveFloor(legacyDoc, 0), false, 'floor filter preserves absent tokens key on legacy doc');

const work = mkdtempSync(join(tmpdir(), 'atlas-play-fog-'));
mkdirSync(join(work, 'data'));
try {
  const boot = bootstrapHostPersistence({
    dataDir: join(work, 'data'),
    migrationsDir: join(root, 'server/migrations'),
  });
  assert.equal(boot.ok, true, 'host persistence bootstrap');
  const db = boot.db;
  const owner = `gm-play-${randomUUID().slice(0, 8)}`;
  const worldId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO worlds (id, owner_user_id, title, created_at, public_id)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(worldId, owner, 'Slice 5 Play Test World', now, `WD-${randomUUID().slice(0, 5).toUpperCase()}`);

  let savedMapId = '';
  const store = new WorldAtlasStore(db, {
    canAccessWorld: () => true,
    resolveSagaProject: () => 'proj-play-1',
    isActiveProjectMember: () => true,
    partyRevealedMapIds: () => (savedMapId ? [savedMapId] : []),
  });

  const upserted = store.upsertMap([owner], {
    worldProfileId: worldId,
    mapId: null,
    parentMapId: null,
    kind: 'scene',
    title: 'Krypta des Nebels',
    layers: { type: 'FeatureCollection', features: [] },
    bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
    generatorMeta: rawMeta,
    expectedRevision: null,
    sortOrder: 0,
    basemapStoragePath: null,
    azgaarMapStoragePath: null,
  });
  assert.equal(upserted.ok, true, 'upsert Krypta map into real Host SQLite');
  savedMapId = upserted.value.id;

  // GM read retains all 4 tokens, secret floor, hidden wall/door/room/object
  const gmRes = store.getMap([owner], savedMapId, false, null);
  assert.equal(gmRes.ok, true, 'GM getMap succeeds');
  const gmCanvas = gmRes.value.generatorMeta.unifiedCanvas;
  assert.equal(gmCanvas.tokens.length, 4, 'GM sees all 4 tokens');
  assert.equal(gmCanvas.doors.length, 3, 'GM sees all doors');
  assert.equal(gmCanvas.fogOfWar.revealedZones.length, 2, 'GM sees all reveal zones');

  // Party Player read redacts before response leaves Host!
  const partyRes = store.getMap([owner], savedMapId, true, 'SA-PLAY1');
  assert.equal(partyRes.ok, true, 'Party getMap succeeds');
  const partyMeta = partyRes.value.generatorMeta;
  const partyCanvas = partyMeta.unifiedCanvas;
  assert.equal(
    serverProj.partyPayloadLeaksSecrets({ layers: partyRes.value.layers, generatorMeta: partyMeta }),
    false,
    'Host SQLite party response leaks zero secrets or fog-hidden entities',
  );
  // Only revealed non-secret tokens survive
  assert.deepEqual(
    partyCanvas.tokens.map((t) => t.id).sort(),
    [tokMarker.id, tokPc.id].sort(),
    'Party payload keeps only revealed non-secret tokens',
  );
  // Unrevealed object/room/wall/door/stroke + polygon/negative rooms + unanchored door stripped
  assert.equal(partyCanvas.objects.some((o) => o.id === 'o-fog-hidden'), false);
  assert.equal(partyCanvas.objects.some((o) => o.id === 'o-revealed'), true);
  assert.equal(partyCanvas.rooms.some((r) => r.id === 'r-fog-hidden'), false);
  assert.equal(partyCanvas.rooms.some((r) => r.id === 'r-neg-hidden'), false);
  assert.equal(partyCanvas.rooms.some((r) => r.id === 'r-poly-hidden'), false);
  assert.equal(partyCanvas.rooms.some((r) => r.id === 'r-revealed'), true);
  assert.equal(partyCanvas.strokes.some((s) => s.id === 's-fog-hidden'), false);
  assert.equal(partyCanvas.strokes.some((s) => s.id === 's-revealed'), true);
  assert.equal(partyCanvas.walls.some((w) => w.id === 'w-fog-hidden'), false);
  assert.equal(partyCanvas.doors.some((d) => d.id === 'd-fog-hidden'), false);
  assert.equal(partyCanvas.doors.some((d) => d.id === 'd-unanchored'), false, 'unanchored door stripped fail-closed');
  assert.equal(partyCanvas.doors.some((d) => d.id === legacyDoorId), true);
  // Secret-floor reveal zone redacted from fogOfWar
  assert.equal(partyCanvas.fogOfWar.revealedZones.length, 1);
  assert.equal(partyCanvas.fogOfWar.revealedZones[0].id, 'fog-z-1');

  // Three.js ScenePlan from party payload emits 0 IDs for secret/unrevealed entities
  const partyPlan = sceneMod.buildAtlasThreeScenePlan(partyCanvas, {
    mapScale: 'interior',
    look: 'indoor',
    span: 160,
    presetId: 'high',
    seed: 'party-fog-check',
    warmWindows: true,
  });
  assert.equal(partyPlan.ids.has(tokCreatureSecret.id), false);
  assert.equal(partyPlan.ids.has(tokNpcHidden.id), false);
  assert.equal(partyPlan.ids.has('o-fog-hidden'), false);
  assert.equal(partyPlan.ids.has('d-fog-hidden'), false);
  assert.equal(partyPlan.ids.has(tokPc.id), true);
  assert.equal(partyPlan.ids.has(legacyDoorId), true);
  partyPlan.terrain?.dispose();
} finally {
  rmSync(work, { recursive: true, force: true });
}

// 6) Three.js monotonic LOD (lite <= balanced <= high) for tokens & closed/open/locked doors
function countTris(testDoc, presetId, span = 120) {
  const plan = sceneMod.buildAtlasThreeScenePlan(testDoc, {
    mapScale: 'interior',
    look: 'indoor',
    span,
    presetId,
    seed: 'play-lod',
    warmWindows: true,
    activeFloorLevel: 0,
  });
  let sum = 0;
  for (const map of [plan.builders, plan.midDetailBuilders, plan.nearDetailBuilders]) {
    for (const builder of map.values()) sum += builder.triangleCount;
  }
  return { sum, plan };
}

for (const kind of ['pc', 'npc', 'creature', 'marker']) {
  const tok = atlas.createAtlasToken({ id: `lod-${kind}`, label: kind, kind, x: 500, y: 500, angle: 45 });
  const tDoc = { ...atlas.emptyUnifiedCanvasDoc(false), tokens: [tok] };
  const l = countTris(tDoc, 'lite');
  const b = countTris(tDoc, 'balanced');
  const h = countTris(tDoc, 'high');
  assert.ok(l.sum > 0 && l.sum <= b.sum && b.sum <= h.sum, `token ${kind} LOD monotonic (${l.sum}/${b.sum}/${h.sum})`);
  assert.equal(h.plan.ids.has(`lod-${kind}`), true);
  const bRepeat = countTris(tDoc, 'balanced');
  assert.equal(bRepeat.sum, b.sum, `token ${kind} emission deterministic`);
  [l, b, h, bRepeat].forEach((r) => r.plan.terrain?.dispose());
}

for (const state of ['closed', 'open', 'locked']) {
  const dDoc = {
    ...atlas.emptyUnifiedCanvasDoc(false),
    walls: [{ id: 'w1', x1: 300, y1: 500, x2: 500, y2: 500, width: 12 }],
    doors: [{ id: `dr-${state}`, wallId: 'w1', t: 0.5, width: 32, openingKind: 'door', doorState: state }],
  };
  const l = countTris(dDoc, 'lite');
  const b = countTris(dDoc, 'balanced');
  const h = countTris(dDoc, 'high');
  assert.ok(l.sum > 0 && l.sum <= b.sum && b.sum <= h.sum, `door ${state} LOD monotonic (${l.sum}/${b.sum}/${h.sum})`);
  assert.equal(h.plan.ids.has(`dr-${state}`), true);
  [l, b, h].forEach((r) => r.plan.terrain?.dispose());
}

// Headless Node DOM guard & defaultHidden=false guard for Fog overlay
assert.equal(
  playThree.createAtlasThreeFogOverlay({
    fogOfWar: { enabled: true, defaultHidden: true, revealedZones: [] },
    activeFloorLevel: 0,
    elevationY: 28,
    isPlayerView: true,
  }),
  null,
  'createAtlasThreeFogOverlay gracefully returns null in headless Node without document',
);
assert.equal(
  playThree.createAtlasThreeFogOverlay({
    fogOfWar: { enabled: true, defaultHidden: false, revealedZones: [] },
    activeFloorLevel: 0,
    elevationY: 28,
    isPlayerView: false,
  }),
  null,
  'createAtlasThreeFogOverlay skips allocation when defaultHidden is false',
);

console.log('✓ atlas-play-objects-fog.self-test: PASS (#1316 tokens, doors, fog-of-war, Host SQLite party redaction & Three.js LOD)');
