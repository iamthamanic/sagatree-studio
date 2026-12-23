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
const worldMod = await jiti.import(join(root, 'src/domains/world/auenwelt/terra-cona-canonical-world.ts'));
const poiMod = await jiti.import(join(root, 'src/domains/world/auenwelt/terra-cona-world-pois.ts'));
const reliefMod = await jiti.import(join(root, 'src/domains/world/auenwelt/terra-cona-v8-relief.ts'));
const interiorMod = await jiti.import(
  join(root, 'src/domains/world/auenwelt/terra-cona-building-interior.ts'),
);

const {
  addTerraConaCustomBuilding,
  emptyTerraConaBuildingEdits,
  fingerprintTerraConaBuildingEdits,
  markTerraConaBuildingDeleted,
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
const { buildTerraConaBuildingInteriorDoc } = interiorMod;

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
  assert.equal(parsed.overrides['Dornell:0']?.x, 1000);
  assert.equal(parsed.overrides['Dornell:0']?.z, 0);
  assert.equal(parsed.overrides['Dornell:0']?.scale, 3.5);
  assert.equal(parsed.overrides['Dornell:0']?.customName, 'Große Schmiede');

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
    assert.equal(tc.overrides['Dornell:0'].gmNote, undefined, `${label}: gmNote stripped`);
    assert.equal(tc.overrides['Dornell:0'].secretExtra, undefined, `${label}: extra stripped`);
    assert.equal(tc.customBuildings[0].customName, 'Waffenschmiede', `${label}: public custom name kept`);
    assert.equal(tc.customBuildings[0].gmNote, undefined, `${label}: custom gmNote stripped`);
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: redacted }),
      false,
      `${label}: sanitized payload passes leak check`,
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
    'src/domains/world/auenwelt/terra-cona-world-pois.ts',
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
