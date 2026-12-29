/**
 * terra-cona-world-editor.self-test — Persistent GM building edits (all 54 Meshopt assets),
 * tombstones, Undo/Redo, FE/Host gmNote redaction, and dry-land secondaryTowns & dungeonsPois.
 * Location: scripts/terra-cona-world-editor.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const editsMod = await jiti.import(join(root, 'src/domains/world/atlas/terra-cona-building-edits.ts'));
const canvasMod = await jiti.import(join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'));
const histMod = await jiti.import(join(root, 'src/domains/world/atlas/atlas-edit-history.ts'));
const feProj = await jiti.import(join(root, 'src/domains/world/atlas/party-map-projection.ts'));
const hostProj = await import(
  pathToFileURL(join(root, 'server/src/modules/world/internal/party-map-projection.ts')).href
);
const worldMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const poiMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-pois.ts'));
const reliefMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const interiorMod = await jiti.import(
  join(root, 'src/domains/world/terra-cona/terra-cona-building-interior.ts'),
);

const {
  addTerraConaCustomBuilding,
  emptyTerraConaBuildingEdits,
  fingerprintTerraConaBuildingEdits,
  fingerprintTerraConaGeometryEdits,
  markTerraConaBuildingDeleted,
  nextTerraConaInteriorSeedOffset,
  parseTerraConaBuildingEdits,
  restoreTerraConaBuilding,
  updateTerraConaCustomBuilding,
  upsertTerraConaBuildingOverride,
} = editsMod;
const { emptyUnifiedCanvasDoc, parseUnifiedCanvasDoc, serializeUnifiedCanvasDoc } = canvasMod;
const { emptyAtlasEditHistory, pushAtlasEdit, redoAtlasEdit, undoAtlasEdit } = histMod;
const { TERRA_CONA_ASSET_CATALOG, TERRA_CONA_REALMS } = worldMod;
const { buildTerraConaSiteBlueprint, listTerraConaWorldSites } = poiMod;
const { isTerraConaLand } = reliefMod;
const { buildTerraConaBuildingInteriorDoc, previewTerraConaBuildingInteriorMeta } = interiorMod;

test('1) all 54 Meshopt assets valid for overrides & custom placement with clamping', () => {
  assert.equal(TERRA_CONA_ASSET_CATALOG.length, 54, 'must expose all 54 modular Meshopt assets');
  let state = emptyTerraConaBuildingEdits();
  for (let i = 0; i < TERRA_CONA_ASSET_CATALOG.length; i += 1) {
    const def = TERRA_CONA_ASSET_CATALOG[i];
    const added = addTerraConaCustomBuilding(state, {
      assetId: def.id,
      x: 100 + i * 2,
      z: 200 + i,
      rotationRad: i * 0.2,
      scale: 1.25,
      capital: 'Dornell',
      realm: 'Valyr',
      landmark: def.role === 'landmark',
      customName: `Bau ${i}`,
      gmNote: `Secret GM hook ${i}`,
    });
    assert.ok(added.building, `asset ${def.id} must be placeable`);
    state = added.state;
  }
  assert.equal(state.customBuildings.length, 54);

  const ov = upsertTerraConaBuildingOverride(state, 'Dornell:0', {
    assetId: 'p7-lm-gaudi-cathedral',
    x: 99999,
    z: -50,
    scale: 99,
    rotationRad: 12,
    customName: 'Große Schmiede',
    gmNote: 'Hidden relic under anvil',
  });
  const parsed = parseTerraConaBuildingEdits(ov);
  assert.ok(parsed);
  assert.equal(parsed.coordScaleVersion, 3);
  assert.equal(parsed.overrides['Dornell:0']?.x, 1550);
  assert.equal(parsed.overrides['Dornell:0']?.z, 0);
  assert.equal(parsed.overrides['Dornell:0']?.scale, 3.5);
  assert.equal(parsed.overrides['Dornell:0']?.customName, 'Große Schmiede');

  // Expanded continent coords > 1000 must persist intact (not clamped to 1000)
  const eastCustom = addTerraConaCustomBuilding(parsed, {
    assetId: 'p7-lm-gaudi-cathedral',
    x: 1200,
    z: 1300,
    rotationRad: 0,
    scale: 1,
    capital: 'Shima Bay',
    realm: 'Marosan',
    landmark: true,
  });
  assert.equal(eastCustom.building?.x, 1200);
  assert.equal(eastCustom.building?.z, 1300);
  const eastOv = upsertTerraConaBuildingOverride(eastCustom.state, 'Dornell:5', { x: 1200, z: 1300 });
  const eastParsed = parseTerraConaBuildingEdits(eastOv);
  assert.equal(eastParsed?.overrides['Dornell:5']?.x, 1200);
  assert.equal(eastParsed?.overrides['Dornell:5']?.z, 1300);

  // Legacy unversioned v1 edits migrate once to v3 (x*1.55, 170 + z*1.21) and stamp coordScaleVersion: 3 (idempotent!)
  const migrated = parseTerraConaBuildingEdits({
    overrides: { 'Dornell:0': { id: 'Dornell:0', x: 422, z: 152 } },
    customBuildings: [
      { id: 'cust:legacy_1', assetId: 'p7-ork-foundry-forge', x: 500, z: 500, rotationRad: 0, scale: 1, capital: 'Dornell', realm: 'Valyr', landmark: false },
    ],
  });
  assert.equal(migrated?.coordScaleVersion, 3);
  assert.equal(migrated?.overrides['Dornell:0']?.x, 654.1);
  assert.equal(migrated?.overrides['Dornell:0']?.z, 353.92);
  assert.equal(migrated?.customBuildings[0]?.x, 775);
  assert.equal(migrated?.customBuildings[0]?.z, 775);
  const reparsed = parseTerraConaBuildingEdits(migrated);
  assert.equal(reparsed?.overrides['Dornell:0']?.x, 654.1);
  assert.equal(reparsed?.overrides['Dornell:0']?.z, 353.92);
  assert.equal(reparsed?.customBuildings[0]?.x, 775);
  assert.equal(reparsed?.customBuildings[0]?.z, 775);

  // Legacy v2 square-1.55x edits migrate once to v3 (x, 170 + (z/1.55)*1.21) — Misani stays on dry land!
  const migratedV2 = parseTerraConaBuildingEdits({
    coordScaleVersion: 2,
    overrides: { 'Dornell:0': { id: 'Dornell:0', x: 654.1, z: 235.6 } },
    customBuildings: [
      { id: 'cust:v2_misani', assetId: 'p7-ork-foundry-forge', x: 870, z: 167.1, rotationRad: 0, scale: 1, capital: 'Misani', realm: 'Misani', landmark: false },
    ],
  });
  assert.equal(migratedV2?.coordScaleVersion, 3);
  assert.equal(migratedV2?.overrides['Dornell:0']?.x, 654.1);
  assert.equal(migratedV2?.overrides['Dornell:0']?.z, 353.92);
  const misaniV3 = migratedV2?.customBuildings[0];
  assert.equal(misaniV3?.x, 870);
  assert.ok(Math.abs((misaniV3?.z ?? 0) - 300.446) < 0.01, `expected Misani v3 z≈300.446, got ${misaniV3?.z}`);
  assert.ok(reliefMod.sampleTerraConaBaseElevation(misaniV3.x, misaniV3.z) > 0, 'migrated Misani custom building must sit on dry land');
  const reparsedV2 = parseTerraConaBuildingEdits(migratedV2);
  assert.equal(reparsedV2?.customBuildings[0]?.z, misaniV3?.z, 'v2→v3 migration must be idempotent');

  // Tombstone delete & restore
  const deleted = markTerraConaBuildingDeleted(parsed, 'Dornell:1');
  assert.equal(deleted.overrides['Dornell:1']?.deleted, true);
  assert.notEqual(
    fingerprintTerraConaBuildingEdits(parsed),
    fingerprintTerraConaBuildingEdits(deleted),
  );
  const restored = restoreTerraConaBuilding(deleted, 'Dornell:1');
  assert.equal(restored.overrides['Dornell:1'], undefined);

  // Deleting custom building removes it directly; double-delete must NOT leave a ghost tombstone
  const firstCustomId = deleted.customBuildings[0].id;
  const afterCustomUpdate = updateTerraConaCustomBuilding(deleted, firstCustomId, {
    customName: 'Umbenannt',
    scale: 1.8,
  });
  assert.equal(afterCustomUpdate.customBuildings[0].customName, 'Umbenannt');
  const afterCustomDel = markTerraConaBuildingDeleted(afterCustomUpdate, firstCustomId);
  assert.equal(afterCustomDel.customBuildings.length, 53);
  const afterDoubleDel = markTerraConaBuildingDeleted(afterCustomDel, firstCustomId);
  assert.equal(afterDoubleDel.overrides[firstCustomId], undefined, 'no ghost tombstone on double-delete');

  // Monotonic ID after delete & huge finite angle modulo safety
  const reAdded = addTerraConaCustomBuilding(afterCustomDel, {
    assetId: TERRA_CONA_ASSET_CATALOG[0].id,
    x: 100,
    z: 200,
    rotationRad: 1e20,
    scale: 1,
    capital: 'Dornell',
    realm: 'Valyr',
    landmark: false,
  });
  assert.ok(reAdded.building, 're-adding after delete must never collide');
  assert.notEqual(reAdded.building.id, firstCustomId, 'monotonic ID must never reuse deleted ID');
  assert.ok(Number.isFinite(reAdded.building.rotationRad));

  // Prototype-key rejection
  const protoAttempt = upsertTerraConaBuildingOverride(reAdded.state, '__proto__', { customName: 'x' });
  assert.equal(Object.hasOwn(protoAttempt.overrides, '__proto__'), false);
  const ctorAttempt = upsertTerraConaBuildingOverride(reAdded.state, 'constructor', { customName: 'x' });
  assert.equal(Object.hasOwn(ctorAttempt.overrides, 'constructor'), false);

  // Fingerprint changes when ONLY gmNote changes
  const fpBase = fingerprintTerraConaBuildingEdits(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', { gmNote: 'note A' }),
  );
  const fpNext = fingerprintTerraConaBuildingEdits(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', { gmNote: 'note B' }),
  );
  assert.notEqual(fpBase, fpNext, 'fingerprint must track gmNote updates');
});

test('2) UnifiedCanvasDoc round-trip, legacy compatibility & Undo/Redo history', () => {
  const legacy = emptyUnifiedCanvasDoc(false);
  const serLegacy = serializeUnifiedCanvasDoc(legacy);
  assert.equal(serLegacy.terraConaEdits, undefined, 'legacy docs must omit terraConaEdits');

  const withEdit = {
    ...legacy,
    terraConaEdits: upsertTerraConaBuildingOverride(null, 'Uson:2', {
      assetId: 'medit-amphitheater-v1',
      customName: 'Alte Arena',
      gmNote: 'Senator trap',
    }),
  };
  const roundTripped = parseUnifiedCanvasDoc(serializeUnifiedCanvasDoc(withEdit));
  assert.equal(roundTripped?.terraConaEdits?.overrides['Uson:2']?.customName, 'Alte Arena');

  // Undo / Redo preserves terraConaEdits cleanly
  let hist = emptyAtlasEditHistory();
  hist = pushAtlasEdit(hist, legacy);
  const undone = undoAtlasEdit(hist, withEdit);
  assert.ok(undone);
  assert.equal(undone.doc.terraConaEdits, undefined);
  const redone = redoAtlasEdit(undone.history, undone.doc);
  assert.ok(redone);
  assert.equal(redone.doc.terraConaEdits?.overrides['Uson:2']?.customName, 'Alte Arena');
});

test('3) FE & Host party-map-projection strip gmNote & extra keys identically', () => {
  const edits = addTerraConaCustomBuilding(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', {
      customName: 'Gildenhaus',
      gmNote: 'GM secret guild treason',
    }),
    {
      assetId: 'p7-ork-foundry-forge',
      x: 422,
      z: 155,
      rotationRad: 0.5,
      scale: 1.1,
      capital: 'Dornell',
      realm: 'Valyr',
      landmark: true,
      customName: 'Waffenschmiede',
      gmNote: 'GM secret basement cult',
    },
  ).state;

  const gmMeta = {
    engine: 'unified_canvas',
    unifiedCanvas: {
      ...emptyUnifiedCanvasDoc(false),
      terraConaEdits: {
        coordScaleVersion: 3,
        overrides: {
          'Dornell:0': { ...edits.overrides['Dornell:0'], secretExtra: 'leak' },
        },
        customBuildings: edits.customBuildings.map((b) => ({ ...b, secretExtra: 'leak' })),
      },
    },
  };

  for (const [label, proj] of [
    ['FE', feProj],
    ['Host', hostProj],
  ]) {
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: gmMeta }),
      true,
      `${label}: gmNote/extra MUST fail leak check`,
    );
    const redacted = proj.redactPartyGeneratorMeta(gmMeta);
    const tc = redacted.unifiedCanvas.terraConaEdits;
    assert.equal(tc.overrides['Dornell:0'].customName, 'Gildenhaus', `${label}: public customName kept`);
    assert.equal(tc.coordScaleVersion, 3, `${label}: coordScaleVersion 3 kept`);
    assert.equal(tc.overrides['Dornell:0'].gmNote, undefined, `${label}: gmNote stripped`);
    assert.equal(tc.overrides['Dornell:0'].secretExtra, undefined, `${label}: extra stripped`);
    assert.equal(tc.customBuildings[0].customName, 'Waffenschmiede', `${label}: public custom name kept`);
    assert.equal(tc.customBuildings[0].gmNote, undefined, `${label}: custom gmNote stripped`);
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: redacted }),
      false,
      `${label}: sanitized payload passes leak check`,
    );
    const v2Meta = {
      engine: 'unified_canvas',
      unifiedCanvas: {
        ...emptyUnifiedCanvasDoc(false),
        terraConaEdits: { coordScaleVersion: 2, overrides: { 'Dornell:0': { id: 'Dornell:0', customName: 'Alt' } }, customBuildings: [] },
      },
    };
    const v2Redacted = proj.redactPartyGeneratorMeta(v2Meta);
    assert.equal(v2Redacted.unifiedCanvas.terraConaEdits.coordScaleVersion, 2, `${label}: coordScaleVersion 2 kept`);
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: v2Redacted }),
      false,
      `${label}: sanitized v2 payload passes leak check`,
    );
    assert.equal(
      proj.partyPayloadLeaksSecrets({
        layers: { type: 'FeatureCollection', features: [] },
        generatorMeta: {
          engine: 'unified_canvas',
          unifiedCanvas: {
            ...emptyUnifiedCanvasDoc(false),
            terraConaEdits: { coordScaleVersion: 99, overrides: {}, customBuildings: [] },
          },
        },
      }),
      true,
      `${label}: invalid coordScaleVersion rejected`,
    );

    // GM-note-only override must be completely dropped (no empty `{ id }` shell leak)
    const noteOnlyMeta = {
      engine: 'unified_canvas',
      unifiedCanvas: {
        ...emptyUnifiedCanvasDoc(false),
        terraConaEdits: upsertTerraConaBuildingOverride(null, 'Dornell:9', { gmNote: 'secret only' }),
      },
    };
    const noteOnlyRedacted = proj.redactPartyGeneratorMeta(noteOnlyMeta);
    assert.equal(noteOnlyRedacted.unifiedCanvas.terraConaEdits, undefined, `${label}: empty shell dropped`);

    // Malicious non-string customName object must trigger leak check & be stripped
    const badTypeMeta = {
      engine: 'unified_canvas',
      unifiedCanvas: {
        ...emptyUnifiedCanvasDoc(false),
        terraConaEdits: {
          overrides: {
            'Dornell:0': { id: 'Dornell:0', customName: { nested: 'secret' } },
          },
          customBuildings: [],
        },
      },
    };
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: badTypeMeta }),
      true,
      `${label}: non-string customName MUST fail leak check`,
    );
  }
});

test('4) all 23 realms secondaryTowns & dungeonsPois place deterministically on dry land with enterable interiors', () => {
  const sites = listTerraConaWorldSites();
  const townCount = sites.filter((s) => s.kind === 'secondary_town').length;
  const poiCount = sites.filter((s) => s.kind === 'dungeon_poi').length;
  assert.ok(townCount >= 40, `expected >=40 secondary towns, got ${townCount}`);
  assert.ok(poiCount >= 40, `expected >=40 dungeon POIs, got ${poiCount}`);
  assert.equal(new Set(sites.map((s) => s.id)).size, sites.length, 'site IDs must be unique');

  // Every single realm must have both secondary towns and dungeon POIs represented on dry land
  const realmsWithTowns = new Set(sites.filter((s) => s.kind === 'secondary_town').map((s) => s.realm));
  const realmsWithPois = new Set(sites.filter((s) => s.kind === 'dungeon_poi').map((s) => s.realm));
  for (const r of TERRA_CONA_REALMS) {
    assert.equal(realmsWithTowns.has(r.name), true, `${r.name} missing secondary town`);
    assert.equal(realmsWithPois.has(r.name), true, `${r.name} missing dungeon POI`);
  }

  for (const site of sites) {
    assert.equal(
      isTerraConaLand(site.x, site.z, 0.2, 0),
      true,
      `site ${site.id} (${site.name}) at (${site.x}, ${site.z}) must sit on dry land`,
    );
    const bp = buildTerraConaSiteBlueprint(site.id);
    assert.ok(bp && bp.instances.length >= 1, `site ${site.id} blueprint must have >=1 Meshopt building`);
  }

  // Spot-check canonical named POIs requested by Ben & asset matching accuracy
  const usonCatacombs = sites.find((s) => /katakomben von uson/i.test(s.name));
  const blackmoor = sites.find((s) => /spukabtei blackmoor/i.test(s.name));
  const fusai = sites.find((s) => /fusai-kraterschrein/i.test(s.name));
  const pharos = sites.find((s) => /leuchtturm-ruine pharos/i.test(s.name));
  assert.ok(usonCatacombs && blackmoor && fusai && pharos, 'named POIs must exist');
  assert.equal(fusai.primaryAssetId, 'p2-jp-torii-grand', 'Fusai-Kraterschrein must match Torii shrine');
  assert.equal(pharos.primaryAssetId, 'p7-lm-portabell-harbor-crane', 'Leuchtturm-Ruine Pharos must match harbor/lighthouse');

  const poiSpec = buildTerraConaBuildingInteriorDoc({
    capital: usonCatacombs.capital,
    buildingId: usonCatacombs.id,
    assetId: usonCatacombs.primaryAssetId,
    landmark: true,
    kind: 'dungeon_poi',
    siteName: usonCatacombs.name,
  });
  assert.ok(poiSpec.title.includes('Katakomben von Uson'));
  assert.ok(poiSpec.doc.floors?.some((f) => f.level === -2 && f.secret === true));
  const redactedPoi = feProj.redactUnifiedCanvasForParty(poiSpec.doc);
  assert.equal(
    redactedPoi.floors?.some((f) => f.level === -2),
    false,
    'secret dungeon sanctum MUST be redacted for players',
  );
});

test('5) domain purity & zero escape hatches in touched world editor files', () => {
  for (const rel of [
    'src/domains/world/atlas/terra-cona-building-edits.ts',
    'src/domains/world/terra-cona/terra-cona-world-pois.ts',
  ]) {
    const rawSrc = readFileSync(join(root, rel), 'utf8');
    const src = rawSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.equal(/\bfrom\s+['"](?:react|three)['"]/.test(src), false, rel);
    assert.equal(/\bfetch\(|Math\.random|Date\.now/.test(src), false, rel);
    assert.equal(/\bas any\b|@ts-ignore|@ts-expect-error|lucide-react/.test(src), false, rel);
  }
  const uiSrc = readFileSync(join(root, 'src/app/world/atlas/TerraConaBuildingInspector.tsx'), 'utf8');
  assert.equal(/\bas any\b|@ts-ignore|@ts-expect-error|lucide-react/.test(uiSrc), false);
});

test('6) interior options (floors, cellar, secret dungeon, theme, seed, secretForPlayers) round-trip, fingerprint, redaction & drawer embedding', () => {
  // (a) Parsing, clamping & retention of interior-only overrides
  const rawOverrides = upsertTerraConaBuildingOverride(null, 'Dornell:7', {
    interiorUpperFloors: 99,
    interiorHasCellar: false,
    interiorHasSecretDungeon: true,
    interiorDungeonTheme: 'molten',
    interiorSeedOffset: 12345678,
    interiorSecretForPlayers: true,
  });
  const parsed = parseTerraConaBuildingEdits(rawOverrides);
  assert.ok(parsed, 'interior-only override must NOT be dropped as no-op');
  const ov = parsed.overrides['Dornell:7'];
  assert.ok(ov);
  assert.equal(ov.interiorUpperFloors, 4, 'upper floors clamped to max 4');
  assert.equal(ov.interiorHasCellar, false);
  assert.equal(ov.interiorHasSecretDungeon, true);
  assert.equal(ov.interiorDungeonTheme, 'molten');
  assert.equal(ov.interiorSeedOffset, 999999, 'seed offset clamped to max 999999');
  assert.equal(ov.interiorSecretForPlayers, true);

  // Invalid theme & negative upper floors clamp/drop safely
  const clampedLow = parseTerraConaBuildingEdits({
    overrides: {
      'Dornell:8': {
        id: 'Dornell:8',
        interiorUpperFloors: -4,
        interiorDungeonTheme: 'not-a-theme',
        interiorSeedOffset: -12,
      },
    },
    customBuildings: [],
  });
  assert.equal(clampedLow?.overrides['Dornell:8']?.interiorUpperFloors, 0);
  assert.equal(clampedLow?.overrides['Dornell:8']?.interiorDungeonTheme, undefined);
  assert.equal(clampedLow?.overrides['Dornell:8']?.interiorSeedOffset, 0);

  // Fingerprint reacts to every interior* field
  const fpA = fingerprintTerraConaBuildingEdits(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', { interiorSeedOffset: 0 }),
  );
  const fpB = fingerprintTerraConaBuildingEdits(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', { interiorSeedOffset: 1 }),
  );
  const fpC = fingerprintTerraConaBuildingEdits(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', { interiorSecretForPlayers: false }),
  );
  const fpD = fingerprintTerraConaBuildingEdits(
    upsertTerraConaBuildingOverride(null, 'Dornell:0', { interiorSecretForPlayers: true }),
  );
  assert.notEqual(fpA, fpB, 'fingerprint must track interiorSeedOffset');
  assert.notEqual(fpC, fpD, 'fingerprint must track interiorSecretForPlayers');

  // Custom building keeps all 6 interior* fields
  const withCustom = addTerraConaCustomBuilding(parsed, {
    assetId: 'p7-ork-foundry-forge',
    x: 420,
    z: 150,
    rotationRad: 0.4,
    scale: 1.2,
    capital: 'Dornell',
    realm: 'Valyr',
    landmark: false,
    interiorUpperFloors: 2,
    interiorHasCellar: false,
    interiorHasSecretDungeon: false,
    interiorDungeonTheme: 'frost',
    interiorSeedOffset: 7,
    interiorSecretForPlayers: true,
  });
  assert.ok(withCustom.building);
  assert.equal(withCustom.building.interiorDungeonTheme, 'frost');
  assert.equal(withCustom.building.interiorSeedOffset, 7);
  assert.equal(withCustom.building.interiorSecretForPlayers, true);

  // (b) FE & Host party-map-projection strip ALL 6 interior* fields and flag them as leaks
  const gmMeta = {
    engine: 'unified_canvas',
    unifiedCanvas: {
      ...emptyUnifiedCanvasDoc(false),
      terraConaEdits: withCustom.state,
    },
  };
  for (const [label, proj] of [
    ['FE', feProj],
    ['Host', hostProj],
  ]) {
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: gmMeta }),
      true,
      `${label}: interior* fields MUST fail player leak check`,
    );
    const redacted = proj.redactPartyGeneratorMeta(gmMeta);
    const tc = redacted.unifiedCanvas.terraConaEdits;
    assert.equal(tc.overrides['Dornell:7'], undefined, `${label}: interior-only override dropped`);
    const customOut = tc.customBuildings[0];
    assert.ok(customOut, `${label}: public custom building stays`);
    for (const k of [
      'interiorUpperFloors',
      'interiorHasCellar',
      'interiorHasSecretDungeon',
      'interiorDungeonTheme',
      'interiorSeedOffset',
      'interiorSecretForPlayers',
    ]) {
      assert.equal(customOut[k], undefined, `${label}: ${k} must be stripped`);
    }
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: redacted }),
      false,
      `${label}: redacted payload passes leak check`,
    );
  }

  // (c) previewTerraConaBuildingInteriorMeta & buildTerraConaBuildingInteriorDoc honor all 6 options
  const baseRef = {
    capital: 'Dornell',
    buildingId: 'Dornell:3',
    assetId: 'p7-ork-foundry-forge',
    landmark: false,
  };
  const meta3 = previewTerraConaBuildingInteriorMeta({
    ...baseRef,
    interiorUpperFloors: 3,
    interiorHasCellar: false,
    interiorHasSecretDungeon: true,
    interiorDungeonTheme: 'molten',
    interiorSeedOffset: 0,
    interiorSecretForPlayers: false,
  });
  assert.equal(meta3.upperFloors, 3);
  assert.equal(meta3.hasCellar, false);
  assert.equal(meta3.hasSecretDungeon, true);
  assert.equal(meta3.dungeonTheme, 'molten');
  assert.equal(meta3.totalFloorCount, 5); // EG + 3 OG + secret UG2
  assert.equal(meta3.publicFloorCount, 4);

  // hasCellar=false && hasSecretDungeon=true places secret trapdoor on EG (level 0)
  const noCellarWithSecret = buildTerraConaBuildingInteriorDoc({
    ...baseRef,
    interiorUpperFloors: 0,
    interiorHasCellar: false,
    interiorHasSecretDungeon: true,
    interiorDungeonTheme: 'molten',
  });
  const levels = (noCellarWithSecret.doc.floors ?? []).map((f) => f.level);
  assert.deepEqual(levels, [-2, 0]);
  const trapdoor = noCellarWithSecret.doc.objects.find((o) => o.id === 'ug2-stair-base');
  assert.ok(trapdoor, 'ug2-stair-base must exist');
  assert.equal(trapdoor.floorLevel, 0, 'trapdoor mounts on EG when cellar disabled');
  assert.equal(trapdoor.secret, true);

  // Reforge (seedOffset) deterministically alters seed
  const reforgeSpec = buildTerraConaBuildingInteriorDoc({
    ...baseRef,
    interiorUpperFloors: 0,
    interiorHasCellar: false,
    interiorHasSecretDungeon: true,
    interiorDungeonTheme: 'molten',
    interiorSeedOffset: 1,
  });
  assert.notEqual(reforgeSpec.seed, noCellarWithSecret.seed);

  // hasCellar=false && hasSecretDungeon=false yields EG-only building
  const egOnly = buildTerraConaBuildingInteriorDoc({
    ...baseRef,
    interiorUpperFloors: 0,
    interiorHasCellar: false,
    interiorHasSecretDungeon: false,
  });
  assert.deepEqual((egOnly.doc.floors ?? []).map((f) => f.level), [0]);
  assert.equal(egOnly.hasSecretDungeon, false);

  // interiorSecretForPlayers=true marks ALL floors & entities secret: true (100% redacted for players)
  const hiddenSpec = buildTerraConaBuildingInteriorDoc({
    ...baseRef,
    interiorUpperFloors: 1,
    interiorHasCellar: true,
    interiorHasSecretDungeon: true,
    interiorSecretForPlayers: true,
  });
  assert.equal(hiddenSpec.publicFloorCount, 0);
  assert.ok((hiddenSpec.doc.floors ?? []).every((f) => f.secret === true));
  assert.ok(hiddenSpec.doc.rooms.every((r) => r.secret === true));
  assert.ok(hiddenSpec.doc.walls.every((w) => w.secret === true));
  assert.ok((hiddenSpec.doc.doors ?? []).every((d) => d.secret === true));
  assert.ok(hiddenSpec.doc.objects.every((o) => o.secret === true));
  const redactedHidden = feProj.redactUnifiedCanvasForParty(hiddenSpec.doc);
  assert.equal(redactedHidden.floors?.length ?? 0, 0);
  assert.equal(redactedHidden.rooms.length, 0);

  // (d) Source check: TerraConaBuildingCard is embedded inside #atlas-tools-drawer (no floating popup)
  const inspSrc = readFileSync(join(root, 'src/app/world/atlas/building-inspector/TerraConaBuildingCard.tsx'), 'utf8');
  const cardFnStart = inspSrc.indexOf('export function TerraConaBuildingCard');
  const cardFnEnd = inspSrc.indexOf('export const TerraConaBuildingInspectorSection');
  assert.ok(cardFnStart > -1 && cardFnEnd > cardFnStart);
  const cardSrc = inspSrc.slice(cardFnStart, cardFnEnd);
  assert.equal(/\babsolute\b/.test(cardSrc), false, 'TerraConaBuildingCard must NOT be floating position:absolute');

  const wsSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx'), 'utf8');
  const drawerIdx = wsSrc.indexOf('id="atlas-tools-drawer"');
  const ctxBarIdx = wsSrc.indexOf('<TerraConaInteriorContextBar');
  const cardMountIdx = wsSrc.indexOf('<TerraConaBuildingCard');
  assert.ok(drawerIdx > -1 && ctxBarIdx > drawerIdx && cardMountIdx > ctxBarIdx, 'both context bar and building card must be mounted inside #atlas-tools-drawer');
  assert.equal(wsSrc.indexOf('<TerraConaBuildingCard', cardMountIdx + 1), -1, 'only one TerraConaBuildingCard mount allowed');

  // (e) Adversarial review hardening checks:
  // - nextTerraConaInteriorSeedOffset cycles 0 -> 1 -> ... -> 999999 -> 1
  assert.equal(nextTerraConaInteriorSeedOffset(undefined), 1);
  assert.equal(nextTerraConaInteriorSeedOffset(0), 1);
  assert.equal(nextTerraConaInteriorSeedOffset(999998), 999999);
  assert.equal(nextTerraConaInteriorSeedOffset(999999), 1);

  // - fingerprintTerraConaGeometryEdits ignores metadata-only edits but tracks transform/asset/delete
  const gMetaA = upsertTerraConaBuildingOverride(null, 'Dornell:0', {
    customName: 'Name A',
    gmNote: 'Note A',
    interiorSeedOffset: 1,
    interiorSecretForPlayers: true,
  });
  const gMetaB = upsertTerraConaBuildingOverride(null, 'Dornell:0', {
    customName: 'Name B',
    gmNote: 'Note B',
    interiorSeedOffset: 9,
    interiorSecretForPlayers: false,
  });
  assert.equal(
    fingerprintTerraConaGeometryEdits(gMetaA),
    fingerprintTerraConaGeometryEdits(gMetaB),
    'metadata-only edits must NOT invalidate geometry fingerprint',
  );
  const gGeom = upsertTerraConaBuildingOverride(gMetaA, 'Dornell:0', { x: 425 });
  assert.notEqual(
    fingerprintTerraConaGeometryEdits(gMetaA),
    fingerprintTerraConaGeometryEdits(gGeom),
    'transform edit MUST invalidate geometry fingerprint',
  );

  // - FE & Host partyPayloadLeaksSecrets catch raw terraConaBuilding / terraConaBuildingKey
  for (const [label, proj] of [
    ['FE', feProj],
    ['Host', hostProj],
  ]) {
    assert.equal(
      proj.partyPayloadLeaksSecrets({
        layers: { type: 'FeatureCollection', features: [] },
        generatorMeta: { terraConaBuildingKey: 'tc-bldg:dornell:dornell-0' },
      }),
      true,
      `${label}: terraConaBuildingKey must fail leak check`,
    );
    assert.equal(
      proj.partyPayloadLeaksSecrets({
        layers: { type: 'FeatureCollection', features: [] },
        generatorMeta: { terraConaBuilding: { interiorSecretForPlayers: true } },
      }),
      true,
      `${label}: terraConaBuilding must fail leak check`,
    );
  }

  // - resolveInteriorConfig rejects invalid runtime theme back to realm style-pack default
  const defaultMeta = previewTerraConaBuildingInteriorMeta(baseRef);
  const invalidThemeMeta = previewTerraConaBuildingInteriorMeta({
    ...baseRef,
    interiorDungeonTheme: 'bogus-theme',
  });
  assert.equal(invalidThemeMeta.dungeonTheme, defaultMeta.dungeonTheme);
});
