/**
 * terra-cona-city-interiors.self-test — On-demand multi-floor interiors & secret dungeons
 * for all 23 Terra Cona capitals, plus FE/Host redaction, SQLite lazy-save idempotency,
 * InstancedMesh picking/disposal, and domain purity checks.
 * Location: scripts/terra-cona-city-interiors.self-test.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const world = await jiti.import(
  join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'),
);
const metro = await jiti.import(
  join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'),
);
const interior = await jiti.import(
  join(root, 'src/domains/world/terra-cona/terra-cona-building-interior.ts'),
);
const canvasDoc = await jiti.import(
  join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'),
);
const feProjection = await jiti.import(
  join(root, 'src/domains/world/atlas/party-map-projection.ts'),
);
const hostProjection = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/party-map-projection.ts')).href
);
const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { WorldAtlasStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/world-atlas-store.ts')).href
);
const terraThree = await jiti.import(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'),
);

const { TERRA_CONA_REALMS } = world;
const { buildTerraConaCityBlueprint } = metro;
const {
  buildTerraConaBuildingInteriorDoc,
  isValidTerraConaBuildingKey,
  terraConaBuildingKey,
} = interior;
const { parseUnifiedCanvasDoc, unifiedCanvasDocByteLength, UNIFIED_CANVAS_MAX_BYTES } = canvasDoc;
const { AtlasThreeTerraConaLayer } = terraThree;

test('1) deterministic multi-floor + cellar + secret dungeon for all 23 Terra Cona capitals', () => {
  assert.equal(TERRA_CONA_REALMS.length, 23);
  const themes = new Set();
  for (const realm of TERRA_CONA_REALMS) {
    const bp = buildTerraConaCityBlueprint({
      capital: realm.capital,
      radius: realm.cityRadiusWu,
      maxInstances: 60,
    });
    assert.ok(bp && bp.instances.length > 0, `blueprint for ${realm.capital}`);
    const sample = bp.instances.find((i) => i.landmark) ?? bp.instances[0];
    const ref = {
      capital: realm.capital,
      buildingId: sample.id,
      assetId: sample.assetId,
      landmark: sample.landmark,
      interiorHasCellar: true,
      interiorHasSecretDungeon: true,
    };
    const specA = buildTerraConaBuildingInteriorDoc(ref);
    const specB = buildTerraConaBuildingInteriorDoc(ref);
    assert.deepEqual(specA, specB, `determinism for ${realm.capital}`);
    assert.equal(isValidTerraConaBuildingKey(specA.key), true, `valid key ${specA.key}`);
    themes.add(specA.dungeonTheme);

    const levels = (specA.doc.floors ?? []).map((f) => f.level);
    assert.ok(levels.includes(-2), `${realm.capital} has secret dungeon level -2`);
    assert.ok(levels.includes(-1), `${realm.capital} has cellar level -1`);
    assert.ok(levels.includes(0), `${realm.capital} has EG level 0`);
    assert.ok(levels.includes(1), `${realm.capital} has 1. OG level 1`);
    assert.equal(
      specA.doc.floors?.find((f) => f.level === -2)?.secret,
      true,
      `${realm.capital} level -2 is marked secret`,
    );

    const parsed = parseUnifiedCanvasDoc(specA.doc);
    assert.ok(parsed, `parse round-trip for ${realm.capital}`);
    assert.ok(
      unifiedCanvasDocByteLength(specA.doc) < UNIFIED_CANVAS_MAX_BYTES,
      `doc byte budget for ${realm.capital}`,
    );

    const wallIds = new Set(specA.doc.walls.map((w) => w.id));
    for (const door of specA.doc.doors ?? []) {
      assert.ok(wallIds.has(door.wallId), `no orphan door ${door.id} in ${realm.capital}`);
    }
  }
  assert.ok(themes.size >= 4, `expected diverse dungeon themes, got ${themes.size}`);
  assert.equal(isValidTerraConaBuildingKey('bad key!'), false);
  assert.equal(isValidTerraConaBuildingKey('../etc/passwd'), false);
  assert.equal(isValidTerraConaBuildingKey(`tc-bldg:a:${'b'.repeat(130)}`), false);
});

test('2) FE & Host party-map-projection strictly redact secret dungeon & trapdoor', () => {
  const ref = {
    capital: 'Dornell',
    buildingId: 'Dornell:0',
    assetId: 'euro-rathaus-bavaria-v1',
    landmark: true,
  };
  const spec = buildTerraConaBuildingInteriorDoc(ref);
  const gmMeta = {
    engine: 'unified_canvas',
    terraConaBuildingKey: spec.key,
    unifiedCanvas: spec.doc,
  };

  for (const [label, proj] of [
    ['FE', feProjection],
    ['Host', hostProjection],
  ]) {
    const redactedMeta = proj.redactPartyGeneratorMeta(gmMeta);
    const redactedCanvas = redactedMeta.unifiedCanvas;
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: redactedMeta }),
      false,
      `${label}: redacted payload must pass leak check`,
    );
    assert.ok(
      !(redactedCanvas.floors ?? []).some((f) => f.level === -2 || f.secret === true),
      `${label}: secret floor -2 stripped`,
    );
    for (const key of ['rooms', 'walls', 'doors', 'objects']) {
      for (const row of redactedCanvas[key] ?? []) {
        assert.notEqual(row.secret, true, `${label}: secret ${key} stripped`);
        assert.notEqual(row.floorLevel, -2, `${label}: level -2 ${key} stripped`);
      }
    }
    assert.ok(
      !(redactedCanvas.objects ?? []).some((o) => o.id === 'ug2-stair-base'),
      `${label}: secret trapdoor stair on level -1 stripped`,
    );
    assert.equal(
      redactedMeta.partyBuildingKey,
      spec.key,
      `${label}: non-secret persisted building exposes safe partyBuildingKey`,
    );
    assert.equal(
      redactedMeta.terraConaBuildingKey,
      undefined,
      `${label}: raw terraConaBuildingKey stays stripped`,
    );
    assert.equal(
      redactedMeta.terraConaBuilding,
      undefined,
      `${label}: raw terraConaBuilding stays stripped`,
    );

    // Secret building omits partyBuildingKey (including malformed non-boolean flags) and never echoes client-forged partyBuildingKey
    for (const badFlag of [true, 'true', 1, {}]) {
      const secretRedacted = proj.redactPartyGeneratorMeta({
        ...gmMeta,
        partyBuildingKey: 'tc-bldg:forged:key',
        terraConaBuilding: { buildingId: 'Dornell:0', interiorSecretForPlayers: badFlag },
      });
      assert.equal(
        secretRedacted.partyBuildingKey,
        undefined,
        `${label}: secret/malformed (${JSON.stringify(badFlag)}) omits partyBuildingKey`,
      );
    }
    assert.equal(
      proj.partyPayloadLeaksSecrets({
        layers: { type: 'FeatureCollection', features: [] },
        generatorMeta: { engine: 'unified_canvas', partyBuildingKey: 'tc-bldg:-:-' },
      }),
      true,
      `${label}: degenerate hyphen-only partyBuildingKey fails leak check`,
    );
    const forgedOnly = proj.redactPartyGeneratorMeta({
      engine: 'unified_canvas',
      partyBuildingKey: 'tc-bldg:forged:key',
    });
    assert.equal(forgedOnly.partyBuildingKey, undefined, `${label}: forged partyBuildingKey never echoed`);
    assert.equal(
      proj.partyPayloadLeaksSecrets({
        layers: { type: 'FeatureCollection', features: [] },
        generatorMeta: { engine: 'unified_canvas', partyBuildingKey: 'BAD KEY!' },
      }),
      true,
      `${label}: invalid partyBuildingKey fails leak check`,
    );

    // Negative test: raw GM payload MUST be flagged as leaking secrets.
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: gmMeta }),
      true,
      `${label}: raw GM payload MUST fail leak check`,
    );
  }
});

test('3) SQLite WorldAtlasStore: idempotent lazy-save, invalid key guard, 403 & player redaction', () => {
  const work = mkdtempSync(join(tmpdir(), 'tc-city-interiors-'));
  mkdirSync(join(work, 'data'));
  try {
    const boot = bootstrapHostPersistence({
      dataDir: join(work, 'data'),
      migrationsDir: join(root, 'server/migrations'),
    });
    assert.equal(boot.ok, true);
    const db = boot.db;
    const owner = `owner-${randomUUID().slice(0, 8)}`;
    const player = `player-${randomUUID().slice(0, 8)}`;
    const worldId = randomUUID();
    const projectId = randomUUID();
    const sagaPublicId = `SA-${randomUUID().slice(0, 5).toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO worlds (id, owner_user_id, title, created_at, public_id)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(worldId, owner, 'Terra Cona Interiors Test', now, `WD-${randomUUID().slice(0, 5).toUpperCase()}`);

    const revealedIds = new Set();
    const store = new WorldAtlasStore(db, {
      canAccessWorld: (actorIds, wId) => wId === worldId && (actorIds.includes(owner) || actorIds.includes(player)),
      resolveSagaProject: (_wId, saga) => (saga === sagaPublicId ? projectId : null),
      isActiveProjectMember: (pId, actorIds) => pId === projectId && actorIds.includes(player),
      partyRevealedMapIds: () => [...revealedIds],
    });

    const spec = buildTerraConaBuildingInteriorDoc({
      capital: 'Dornell',
      buildingId: 'Dornell:2',
      assetId: 'euro-karree-haussmann-v1',
      landmark: false,
    });

    // Invalid building key rejected
    const invalid = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: 'Bad Key',
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: { engine: 'unified_canvas', terraConaBuildingKey: 'BAD KEY!' },
      expectedRevision: null,
    });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error, '22023');

    // Player cannot persist on-demand building (42501)
    const denied = store.upsertMap([player], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: spec.title,
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        terraConaBuildingKey: spec.key,
        unifiedCanvas: spec.doc,
      },
      expectedRevision: null,
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, '42501');

    // Zero rows before first GM edit
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM world_atlas_maps WHERE world_profile_id = ?').get(worldId).c,
      0,
    );

    // First GM edit creates 1 row
    const created = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: spec.title,
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        terraConaBuildingKey: spec.key,
        unifiedCanvas: spec.doc,
      },
      expectedRevision: null,
    });
    assert.equal(created.ok, true);
    assert.equal(created.value.revision, 1);

    // Repeated null-mapId upsert with expectedRevision: null must fail closed (ATL2-B03 CAS 40001)
    const duplicateRejected = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: `${spec.title} (Stale)`,
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        terraConaBuildingKey: spec.key,
        unifiedCanvas: spec.doc,
      },
      expectedRevision: null,
    });
    assert.equal(duplicateRejected.ok, false, 'duplicate null-expectedRevision upsert must fail closed');
    assert.equal(duplicateRejected.error, '40001', 'ATL2-B03 CAS conflict');

    // Repeated null-mapId upsert with matching expectedRevision is idempotent (updates same row!)
    const updated = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: `${spec.title} (Edit)`,
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        terraConaBuildingKey: spec.key,
        unifiedCanvas: spec.doc,
      },
      expectedRevision: 1,
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.value.id, created.value.id, 'reuses same map id');
    assert.equal(updated.value.revision, 2, 'increments revision');
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM world_atlas_maps WHERE world_profile_id = ?').get(worldId).c,
      1,
      'still exactly 1 SQLite row',
    );

    // GM sees secret dungeon; playerView strips it completely
    const gmRead = store.getMap([owner], created.value.id, false, sagaPublicId);
    assert.equal(gmRead.ok, true);
    assert.ok(gmRead.value.generatorMeta.unifiedCanvas.floors.some((f) => f.level === -2));

    revealedIds.add(created.value.id);
    const playerRead = store.getMap([player], created.value.id, true, sagaPublicId);
    assert.equal(playerRead.ok, true);
    assert.equal(playerRead.value.generatorMeta.partyBuildingKey, spec.key, 'player receives safe partyBuildingKey');
    assert.equal(playerRead.value.generatorMeta.terraConaBuildingKey, undefined, 'raw key stripped in player API read');
    assert.equal(
      hostProjection.partyPayloadLeaksSecrets({
        layers: playerRead.value.layers,
        generatorMeta: playerRead.value.generatorMeta,
      }),
      false,
      'player API read must leak zero secrets',
    );
    assert.ok(!playerRead.value.generatorMeta.unifiedCanvas.floors.some((f) => f.level === -2));

    // Client-forged partyBuildingKey must be stripped on upsertMap
    const forgedWrite = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: 'Forged Key Test',
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: { engine: 'unified_canvas', partyBuildingKey: 'tc-bldg:fake:0' },
      expectedRevision: null,
    });
    assert.equal(forgedWrite.ok, true);
    assert.equal(forgedWrite.value.generatorMeta.partyBuildingKey, undefined, 'client-forged partyBuildingKey stripped');

    // Secret building flagged on parent world map's terraConaEdits MUST be hidden in listMaps & rejected (P0002) in getMap
    const rootWrite = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'world',
      title: 'Terra Cona Root',
      sortOrder: 0,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        unifiedCanvas: {
          terraConaEdits: {
            overrides: {
              'Dornell:2': { id: 'Dornell:2', interiorSecretForPlayers: true },
            },
            customBuildings: [],
          },
        },
      },
      expectedRevision: null,
    });
    assert.equal(rootWrite.ok, true);
    const hiddenList = store.listMaps([player], worldId, true, sagaPublicId);
    assert.equal(hiddenList.ok, true);
    assert.ok(!hiddenList.value.some((s) => s.id === created.value.id), 'secret building hidden from player listMaps');
    const hiddenGet = store.getMap([player], created.value.id, true, sagaPublicId);
    assert.equal(hiddenGet.ok, false, 'secret building blocked on player getMap');
    assert.equal(hiddenGet.error, 'P0002');

    // Direct interiorSecretForPlayers flag on building map itself also hides & blocks
    const selfSecret = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: 'Secret Interior',
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        terraConaBuildingKey: 'tc-bldg:durgai:durgai-1',
        terraConaBuilding: { buildingId: 'Durgai:1', interiorSecretForPlayers: true },
        unifiedCanvas: spec.doc,
      },
      expectedRevision: null,
    });
    assert.equal(selfSecret.ok, true);
    revealedIds.add(selfSecret.value.id);
    const selfSecretGet = store.getMap([player], selfSecret.value.id, true, sagaPublicId);
    assert.equal(selfSecretGet.ok, false);
    assert.equal(selfSecretGet.error, 'P0002');

    // Non-root map carrying terraConaEdits secrecy + revocation via explicit false
    const childRevoked = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: rootWrite.value.id,
      kind: 'settlement',
      title: 'Settlement Edits',
      sortOrder: 2,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        unifiedCanvas: {
          terraConaEdits: {
            overrides: {},
            customBuildings: [
              { id: 'cust:durgai:9', capital: 'Durgai', interiorSecretForPlayers: 'true' },
            ],
          },
        },
      },
      expectedRevision: null,
    });
    assert.equal(childRevoked.ok, true);
    const customSecretMap = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: null,
      parentMapId: null,
      kind: 'scene',
      title: 'Custom Secret House',
      sortOrder: null,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        terraConaBuildingKey: 'tc-bldg:durgai:cust-durgai-9',
        terraConaBuilding: { buildingId: 'cust:durgai:9', interiorSecretForPlayers: false },
        unifiedCanvas: spec.doc,
      },
      expectedRevision: null,
    });
    assert.equal(customSecretMap.ok, true);
    revealedIds.add(customSecretMap.value.id);
    const customBlocked = store.getMap([player], customSecretMap.value.id, true, sagaPublicId);
    assert.equal(customBlocked.ok, false, 'non-root malformed customBuilding secret flag blocks player');
    assert.equal(customBlocked.error, 'P0002');

    // Explicit revocation (interiorSecretForPlayers: false) on root unblocks stale child flag
    const revokeRes = store.upsertMap([owner], {
      worldProfileId: worldId,
      mapId: rootWrite.value.id,
      parentMapId: null,
      kind: 'world',
      title: 'Terra Cona Root',
      sortOrder: 0,
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      layers: { type: 'FeatureCollection', features: [] },
      basemapStoragePath: null,
      azgaarMapStoragePath: null,
      generatorMeta: {
        engine: 'unified_canvas',
        unifiedCanvas: {
          terraConaEdits: {
            overrides: {
              'Durgai:1': { id: 'Durgai:1', interiorSecretForPlayers: false },
            },
            customBuildings: [],
          },
        },
      },
      expectedRevision: 1,
    });
    assert.equal(revokeRes.ok, true);
    const unblockedGet = store.getMap([player], selfSecret.value.id, true, sagaPublicId);
    assert.equal(unblockedGet.ok, true, 'explicit false revocation on root unblocks stale child secrecy');
    assert.equal(unblockedGet.value.generatorMeta.partyBuildingKey, 'tc-bldg:durgai:durgai-1');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('4) AtlasThreeTerraConaLayer highlight rings allocate lazily and dispose cleanly', () => {
  const layer = new AtlasThreeTerraConaLayer();
  const hit = {
    capital: 'Dornell',
    realm: 'Auenland',
    buildingId: terraConaBuildingKey({ capital: 'Dornell', buildingId: 'Dornell:0' }),
    assetId: 'euro-rathaus-bavaria-v1',
    landmark: true,
    worldX: 500,
    worldY: 12.6,
    worldZ: 500,
    radiusWu: 8,
  };
  layer.setHoveredBuilding(hit);
  layer.setSelectedBuilding(hit);
  layer.setHoveredBuilding(null);
  layer.setSelectedBuilding(null);
  layer.dispose();
  assert.ok(layer.getStats().highlightDisposedCount >= 2, 'hover + selected geometries disposed');

  // Verify raycaster null-safe after dispose
  const raycaster = new THREE.Raycaster();
  assert.equal(layer.pickBuilding(raycaster), null);
});

test('5) domain purity & zero escape hatches in touched Terra Cona city interior files', () => {
  const domainSrc = readFileSync(
    join(root, 'src/domains/world/terra-cona/terra-cona-building-interior.ts'),
    'utf8',
  );
  assert.doesNotMatch(domainSrc, /from ['"]react['"]|from ['"]three['"]|Math\.random\(|Date\.now\(/);
  for (const rel of [
    'src/domains/world/terra-cona/terra-cona-building-interior.ts',
    'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts',
    'server/src/modules/world/internal/world-atlas-store.ts',
  ]) {
    const src = readFileSync(join(root, rel), 'utf8');
    assert.doesNotMatch(src, /\bas any\b|@ts-ignore|lucide-react/, `${rel} escape hatch`);
  }
});
