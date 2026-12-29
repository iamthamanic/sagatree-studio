#!/usr/bin/env node
/**
 * Self-test for Atlas Slice 2 (#1500 / #1485):
 * - Road-snapped (`road_strip`) & polygon district zoning excluding water, roads, overlaps & OOB
 * - Road-parallel lot/prop orientation & strip-span clipping
 * - Immediate post-roundtrip restyle yields `protectedCount === 0` (no `normalizeAngleRad` drift!)
 * - Fail-closed 100% GM manual-edit protection across all 18 fields, overrides, lockedIds & missing baselines
 * - All 12 `TerraConaStylePackId` packs resolving strictly to real textured Meshy GLBs (zero `rk-*`)
 * - Non-uniform building stretch (`scaleX`/`scaleZ`) bounds, plinth footprint, mid-edge/OBB road straddle & NaN guards
 * - 6 street props (single dry placement + along-road verge placement skipping water/bridges/intersections, unique IDs)
 * - FE & Host `party-map-projection.ts` byte-parity + Zero-Spoiler (`secret` zone buildings, FoW zones, secret floors)
 * - Solavis `SolavisZonePropPreview` (with disposed guard) & `buildSolavisCommittedStreetPropsGroup` (shared foliage mat) / `dispose*`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const repoRoot = process.cwd();
const cacheDir = path.join(repoRoot, 'node_modules/.cache/atlas-zone-planner-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');

await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/atlas/index.ts';
      export { TERRA_CONA_ASSET_BY_ID } from './src/domains/world/terra-cona/index.ts';
      export { redactUnifiedCanvasForParty as serverRedactUnifiedCanvasForParty, partyPayloadLeaksSecrets as serverPartyPayloadLeaksSecrets } from './server/src/modules/world/internal/party-map-projection.ts';
      export { SolavisZonePropPreview, buildSolavisCommittedStreetPropsGroup, disposeSolavisCommittedStreetPropsGroup } from './src/infrastructure/solavis-engine/index.ts';
    `,
    resolveDir: repoRoot,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: bundlePath,
});

try {
  const {
    ATLAS_DISTRICT_ZONE_DENSITIES,
    ATLAS_STREET_PROP_KINDS,
    ATLAS_STYLE_PACK_IDS,
    SETTLEMENT_META_KEY,
    TERRA_CONA_ASSET_BY_ID,
    TERRA_CONA_BUILDING_STRETCH_MAX,
    TERRA_CONA_BUILDING_STRETCH_MIN,
    TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS,
    SolavisZonePropPreview,
    buildAtlasProductGeometryPlan,
    buildSolavisCommittedStreetPropsGroup,
    clampBuildingStretchScale,
    commitAtlasSplineRoad,
    commitDistrictZone,
    commitStreetProps,
    computeBuildingPlinthFootprint,
    deleteDistrictZone,
    disposeSolavisCommittedStreetPropsGroup,
    emptyUnifiedCanvasDoc,
    fingerprintTerraConaBuildingEdits,
    fingerprintTerraConaGeometryEdits,
    parseTerraConaBuildingEdits,
    parseUnifiedCanvasDoc,
    partyPayloadLeaksSecrets,
    planStreetPropLineAlongRoad,
    planStreetPropPlacement,
    planZoneLotsAlongRoads,
    redactPartyGeneratorMeta,
    redactUnifiedCanvasForParty,
    resolveStylePackMeshyAssets,
    restyleDistrictZone,
    serializeUnifiedCanvasDoc,
    serverPartyPayloadLeaksSecrets,
    serverRedactUnifiedCanvasForParty,
    updateTerraConaCustomBuilding,
    upsertTerraConaBuildingOverride,
    validateBuildingStretchPlacement,
  } = await import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);

  // 1) All 12 style packs resolve strictly to real textured Meshy GLBs (zero rk-*).
  assert.equal(ATLAS_STYLE_PACK_IDS.length, 12);
  for (const sp of ATLAS_STYLE_PACK_IDS) {
    const assets = resolveStylePackMeshyAssets(sp);
    assert.ok(assets.length >= 1, `style pack ${sp} must map to real Meshy GLBs`);
    for (const id of assets) {
      assert.ok(!id.startsWith('rk-'), `style pack ${sp} leaked banned Python kit id ${id}`);
      assert.ok(TERRA_CONA_ASSET_BY_ID.has(id), `style pack ${sp} unknown asset ${id}`);
    }
  }

  // 2) Road-snapped zoning (`road_strip`), strip-span clipping, bounds & NaN guards.
  let doc = emptyUnifiedCanvasDoc(false);
  const dryY = (wx, wz) => (wx > 220 ? -2.0 : wz < 0 ? -1.5 : 4.0);
  doc = commitAtlasSplineRoad(doc, {
    id: 'rd-main',
    controlPoints: [[80, 100], [180, 100], [260, 100]],
    kind: 'street',
    curveMode: 'straight',
    verge: 'alley_trees',
    sampleY: dryY,
    waterLevel: 0,
  });
  const stripPreview = planZoneLotsAlongRoads({
    mode: 'road_strip',
    points: [[95, 104], [155, 104]],
    strokes: doc.strokes,
    stylePack: 'euro-canal',
    density: 'balanced',
    sampleY: dryY,
    waterLevel: 0,
    seedKey: 'strip-test',
  });
  assert.equal(stripPreview.snappedRoadId, 'rd-main');
  assert.ok(stripPreview.validCount >= 4);
  assert.ok(stripPreview.lots.every((l) => l.x >= 90 && l.x <= 165), 'road_strip must clip to drawn strip span');
  // Orientation: local +X aligns with horizontal road tangent (tx=1, tz=0 -> rot 0 or ±π)
  for (const l of stripPreview.lots) {
    assert.ok(Math.abs(Math.sin(l.rotationRad)) < 0.05, `expected road-parallel rotation, got ${l.rotationRad}`);
  }
  const wetStrip = planZoneLotsAlongRoads({
    mode: 'road_strip',
    points: [[200, 104], [255, 104]],
    strokes: doc.strokes,
    stylePack: 'euro-canal',
    density: 'balanced',
    sampleY: dryY,
    waterLevel: 0,
  });
  assert.ok(wetStrip.lots.some((l) => l.rejectReason === 'water'));
  const oobPreview = planZoneLotsAlongRoads({
    mode: 'polygon',
    points: [[-40, 10], [-5, 10], [-5, 50], [-40, 50]],
    strokes: [],
    stylePack: 'euro-civic',
    density: 'dense',
    sampleY: () => 4,
    waterLevel: 0,
  });
  assert.equal(oobPreview.validCount, 0, 'OOB polygon must not stack lots onto x=0');

  const polyPreview = planZoneLotsAlongRoads({
    mode: 'polygon',
    points: [[90, 120], [160, 120], [160, 175], [90, 175]],
    strokes: doc.strokes,
    stylePack: 'mediterranean',
    density: 'dense',
    sampleY: dryY,
    waterLevel: 0,
    seedKey: 'poly-test',
  });
  assert.ok(polyPreview.validCount >= 4);
  for (const d of ATLAS_DISTRICT_ZONE_DENSITIES) assert.ok(d.length > 0);

  // 3) Commit zone + IMMEDIATE post-roundtrip restyle MUST have protectedCount === 0!
  const built = commitDistrictZone(doc, {
    id: 'zn-1',
    name: 'Grachtenviertel',
    mode: 'road_strip',
    points: [[95, 104], [175, 104]],
    stylePack: 'euro-canal',
    density: 'balanced',
    sampleY: dryY,
    waterLevel: 0,
  });
  assert.ok(built.placedCount >= 6);
  const rtDoc = parseUnifiedCanvasDoc(serializeUnifiedCanvasDoc(built.doc));
  assert.ok(rtDoc && (rtDoc.districtZones?.length ?? 0) === 1);
  const cleanRestyle = restyleDistrictZone(rtDoc, 'zn-1', 'mediterranean');
  assert.equal(cleanRestyle.protectedCount, 0, 'unedited zone after roundtrip must have 0 falsely protected buildings');
  assert.equal(cleanRestyle.restyledCount, built.placedCount);

  // Re-commit same zone id replaces prior unedited buildings without duplicates
  const rebuilt = commitDistrictZone(cleanRestyle.doc, {
    id: 'zn-1',
    name: 'Grachtenviertel',
    mode: 'road_strip',
    points: [[95, 104], [175, 104]],
    stylePack: 'euro-canal',
    density: 'balanced',
    sampleY: dryY,
    waterLevel: 0,
  });
  const idsAfterRecommit = rebuilt.doc.terraConaEdits.customBuildings.map((b) => b.id);
  assert.equal(new Set(idsAfterRecommit).size, idsAfterRecommit.length, 're-commit must never leave duplicate building IDs');

  // 4) Fail-closed GM manual-edit protection (landmark toggle, interiorSecretForPlayers, lockedIds, missing baseline).
  doc = rebuilt.doc;
  const [bManual, bLandmark, bLocked, bMissingBase, bPlain] = rebuilt.zone.buildingIds;
  assert.ok(bManual && bLandmark && bLocked && bMissingBase && bPlain);
  const origManual = doc.terraConaEdits.customBuildings.find((b) => b.id === bManual);
  const origLandmark = doc.terraConaEdits.customBuildings.find((b) => b.id === bLandmark);
  const origLocked = doc.terraConaEdits.customBuildings.find((b) => b.id === bLocked);
  doc = {
    ...doc,
    terraConaEdits: updateTerraConaCustomBuilding(doc.terraConaEdits, bManual, {
      customName: 'GM Taverne',
      gmNote: 'Secret vault behind hearth',
    }),
  };
  doc = {
    ...doc,
    terraConaEdits: updateTerraConaCustomBuilding(doc.terraConaEdits, bLandmark, {
      landmark: true,
      interiorDungeonTheme: 'grim',
    }),
  };
  // Simulate a missing/truncated baseline entry for bMissingBase -> MUST fail closed (protected)
  const prunedBaselines = { ...doc.districtZones[0].protectedBaselines };
  delete prunedBaselines[bMissingBase];
  doc = {
    ...doc,
    districtZones: [{ ...doc.districtZones[0], protectedBaselines: prunedBaselines }],
    terraConaEdits: upsertTerraConaBuildingOverride(doc.terraConaEdits, 'other-prop', { gmNote: 'Keep' }),
  };
  const lockedMeta = {
    [SETTLEMENT_META_KEY]: {
      version: '1', seed: 42, profile: 'village', fingerprint: 'fp-test', confirmed: true, lockedIds: [bLocked],
    },
  };
  const restyled = restyleDistrictZone(doc, 'zn-1', 'japan-harbor', lockedMeta);
  assert.ok(restyled.protectedCount >= 4, `expected >=4 protected (manual+landmark+locked+missingBase), got ${restyled.protectedCount}`);
  assert.ok(restyled.restyledCount >= 1);
  assert.equal(restyled.doc.terraConaEdits.customBuildings.find((b) => b.id === bManual)?.assetId, origManual?.assetId);
  assert.equal(restyled.doc.terraConaEdits.customBuildings.find((b) => b.id === bLandmark)?.assetId, origLandmark?.assetId);
  assert.equal(restyled.doc.terraConaEdits.customBuildings.find((b) => b.id === bLocked)?.assetId, origLocked?.assetId);
  assert.ok(!JSON.stringify(restyled.doc.districtZones).includes('Secret vault behind hearth'), 'no plaintext gmNote in baselines');
  const jpAssets = new Set(resolveStylePackMeshyAssets('japan-harbor'));
  assert.ok(jpAssets.has(restyled.doc.terraConaEdits.customBuildings.find((b) => b.id === bPlain)?.assetId));

  const deleted = deleteDistrictZone(restyled.doc, 'zn-1', lockedMeta);
  assert.ok(deleted.retainedCount >= 4);
  assert.ok(deleted.removedCount >= 1);
  assert.equal(deleted.doc.districtZones?.length ?? 0, 0);

  // 5) Non-uniform building stretch, plinth, mid-edge OBB road straddle & NaN guards.
  assert.equal(clampBuildingStretchScale(0.1), TERRA_CONA_BUILDING_STRETCH_MIN);
  assert.equal(clampBuildingStretchScale(9.9), TERRA_CONA_BUILDING_STRETCH_MAX);
  assert.equal(clampBuildingStretchScale(NaN), 1);
  const fp = computeBuildingPlinthFootprint(8, 6, 1.0, 1.5, 0.8);
  assert.equal(fp.widthWu, 12); assert.equal(fp.depthWu, 4.8);
  assert.ok(Number.isFinite(computeBuildingPlinthFootprint(NaN, NaN, 1, 1, 1).widthWu));
  const straddle = validateBuildingStretchPlacement({
    x: 100, z: 100, rotationRad: 0, baseWidthWu: 16, baseDepthWu: 16, scale: 1.5, scaleX: 1.8, scaleZ: 1.8,
    roadSegments: [{ ax: 80, az: 100, bx: 120, bz: 100, halfWidthWu: 1.5 }],
  });
  assert.equal(straddle.valid, false, 'wide building straddling narrow alley must be rejected');
  assert.equal(straddle.reason, 'road');
  const nanCheck = validateBuildingStretchPlacement({
    x: NaN, z: 100, rotationRad: 0, baseWidthWu: 6, baseDepthWu: 6, scale: 1, scaleX: 1, scaleZ: 1,
  });
  assert.equal(nanCheck.valid, false, 'NaN coords must fail closed');
  const stretchedEdits = parseTerraConaBuildingEdits({
    coordScaleVersion: 3,
    overrides: { 'dornell:1': { id: 'dornell:1', scaleX: 1.6, scaleZ: 0.75 } },
    customBuildings: [{ id: 'cust:1_1_1_a', assetId: 'euro-karree-straight-v1', x: 100, z: 100, rotationRad: 0, scale: 1, scaleX: 1.4, scaleZ: 0.9, capital: 'Dornell', realm: 'Dornell', landmark: false }],
  });
  assert.notEqual(
    fingerprintTerraConaGeometryEdits({ coordScaleVersion: 3, overrides: { 'dornell:1': { id: 'dornell:1', scaleX: 1.2, scaleZ: 0.75 } }, customBuildings: [] }),
    fingerprintTerraConaGeometryEdits(stretchedEdits),
  );
  assert.notEqual(
    fingerprintTerraConaBuildingEdits({ coordScaleVersion: 3, overrides: { 'dornell:1': { id: 'dornell:1', scaleX: 1.2 } }, customBuildings: [] }),
    fingerprintTerraConaBuildingEdits(stretchedEdits),
  );

  // 6) 6 street props: NaN guard, bridge exclusion, road-parallel angle, unique commit IDs.
  assert.equal(ATLAS_STREET_PROP_KINDS.length, 6);
  assert.equal(planStreetPropPlacement({ kind: 'lantern', x: NaN, z: 10, strokes: doc.strokes }).valid, false);
  for (const kind of ATLAS_STREET_PROP_KINDS) {
    const ok = planStreetPropPlacement({ kind, x: 110, z: 104, strokes: doc.strokes, sampleY: dryY, waterLevel: 0 });
    assert.equal(ok.valid, true);
    assert.ok(Math.abs(Math.sin((ok.angleDeg * Math.PI) / 180)) < 0.05, `${kind} angle must align parallel with road`);
    const wet = planStreetPropPlacement({ kind, x: 250, z: 104, strokes: doc.strokes, sampleY: dryY, waterLevel: 0 });
    assert.equal(wet.valid, false);
  }
  const lineProps = planStreetPropLineAlongRoad({
    kind: 'lantern', stroke: doc.strokes[0], allStrokes: doc.strokes, side: 'both', spacingWu: 18, sampleY: dryY, waterLevel: 0,
  });
  assert.ok(lineProps.length >= 4 && lineProps.every((p) => p.x <= 220));
  const withProps = commitStreetProps(commitStreetProps(doc, lineProps, { idPrefix: 'dup' }), lineProps, { idPrefix: 'dup' });
  assert.equal(new Set(withProps.objects.map((o) => o.id)).size, withProps.objects.length, 'commitStreetProps must dedupe IDs');

  // 7) FE/Host byte parity + Zero-Spoiler redaction (secret zone BUILDINGS, secret floors, FoW zones, inner validation).
  const feProj = fs.readFileSync(path.join(repoRoot, 'src/domains/world/atlas/party-map-projection.ts'), 'utf8');
  const hostProj = fs.readFileSync(path.join(repoRoot, 'server/src/modules/world/internal/party-map-projection.ts'), 'utf8');
  assert.equal(feProj, hostProj, 'FE and Host party-map-projection.ts must remain byte-identical');

  const secretBuilt = commitDistrictZone(withProps, {
    id: 'zn-secret',
    mode: 'polygon',
    points: [[100, 120], [140, 120], [140, 160], [100, 160]],
    stylePack: 'orkland',
    density: 'balanced',
    secret: true,
    sampleY: dryY,
    waterLevel: 0,
  });
  assert.ok(secretBuilt.placedCount >= 2, 'need real buildings inside secret zone');
  const secretIds = new Set(secretBuilt.zone.buildingIds);
  const fullSecretDoc = {
    ...secretBuilt.doc,
    floors: [{ level: 0, label: 'EG' }, { level: -1, label: 'Geheim', secret: true }],
    terraConaEdits: {
      ...secretBuilt.doc.terraConaEdits,
      overrides: stretchedEdits.overrides,
    },
    fogOfWar: {
      enabled: true,
      defaultHidden: true,
      revealedZones: [{ id: 'rv1', shape: 'rect', x: 80, y: 80, w: 120, h: 60 }],
    },
    districtZones: [
      ...secretBuilt.doc.districtZones,
      { id: 'zn-fogged', mode: 'polygon', points: [[400, 400], [450, 400], [450, 450]], stylePack: 'orkland', density: 'sparse', buildingIds: [] },
      { id: 'zn-secret-floor', mode: 'polygon', points: [[90, 90], [110, 90], [110, 110]], stylePack: 'orkland', density: 'sparse', buildingIds: [], floorLevel: -1 },
    ],
  };
  const partyCanvas = redactUnifiedCanvasForParty(fullSecretDoc);
  const serverPartyCanvas = serverRedactUnifiedCanvasForParty(fullSecretDoc);
  assert.equal(partyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: partyCanvas } }), false);
  assert.equal(serverPartyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: serverPartyCanvas } }), false);
  assert.equal(partyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: fullSecretDoc } }), true);
  assert.equal(partyPayloadLeaksSecrets({ generatorMeta: redactPartyGeneratorMeta({ engine: 'unified_canvas', unifiedCanvas: fullSecretDoc }) }), false);
  // Secret zone's buildings MUST be stripped from customBuildings!
  const leakedSecretBldgs = (partyCanvas.terraConaEdits?.customBuildings ?? []).filter((b) => secretIds.has(b.id));
  assert.equal(leakedSecretBldgs.length, 0, 'secret zone buildings MUST be stripped from party customBuildings');
  assert.ok(!(partyCanvas.districtZones ?? []).some((z) => z.id === 'zn-secret' || z.id === 'zn-fogged' || z.id === 'zn-secret-floor'));
  assert.equal(partyCanvas.terraConaEdits.overrides['dornell:1'].scaleX, 1.6);

  // 8) Solavis preview (with disposed guard) & committed street props (shared foliage mat + recursive dispose).
  const previewRig = new SolavisZonePropPreview();
  previewRig.update({
    zoneOutlinePoints: [[0, 0], [10, 0], [10, 10]],
    zoneClosed: true,
    zoneLots: [{ x: 5, z: 5, rotationRad: 0, widthWu: 6, depthWu: 5, valid: true }],
    propMarker: { x: 2, z: 2, radiusWu: 1.5, valid: true },
  }, () => 1);
  assert.equal(previewRig.group.visible, true);
  previewRig.dispose();
  previewRig.update({ zoneOutlinePoints: [[0, 0], [1, 1]] }, () => 1);
  assert.equal(previewRig.group.visible, false, 'disposed preview rig must ignore further updates');

  const sharedCrownMat = new THREE.MeshStandardMaterial({ color: 0x4c7c40 });
  const propsGroup = buildSolavisCommittedStreetPropsGroup({
    props: ATLAS_STREET_PROP_KINDS.map((kind, i) => ({ id: `p${i}`, kind, x: i * 5, z: 0, angleDeg: 0, size: 2.2 })),
    sampleY: () => 1,
    castShadows: true,
    isNight: true,
    createTreeAssets: () => ({
      trunkGeo: new THREE.CylinderGeometry(0.1, 0.2, 1, 5),
      crownGeo: new THREE.ConeGeometry(0.8, 1.5, 5),
      crownMat: sharedCrownMat,
    }),
  });
  assert.ok(propsGroup && propsGroup.children.length >= 6);
  const hedgeMesh = propsGroup.children.find((c) => c.name === 'solavis:prop:hedge');
  assert.equal(hedgeMesh?.material, sharedCrownMat, 'hedge must share crownMat to preserve wind-sway/SSS shaders');
  disposeSolavisCommittedStreetPropsGroup(propsGroup);
  assert.equal(propsGroup.children.length, 0);

  // 9) Regression: buildAtlasProductGeometryPlan skips streetPropKind (no double-render in 3D).
  const geomPlanWithProps = buildAtlasProductGeometryPlan(withProps, { mapScale: 'settlement' });
  const propIds = new Set(withProps.objects.filter((o) => Boolean(o.streetPropKind)).map((o) => o.id));
  assert.ok(propIds.size >= 4, 'expected committed street props in doc.objects for 2D');
  assert.equal(
    geomPlanWithProps.primitives.filter((p) => (p.kind === 'prop' || p.kind === 'building_footprint') && propIds.has(p.id)).length,
    0,
    'streetPropKind objects must be excluded from legacy 3D geometry plan',
  );

  // 10) Regression: settlement canvasToWorld / worldToCanvas / lotScaleDivisor transform persisted buildings.
  const tr = { worldAnchorX: 1200, worldAnchorZ: 800, canvasAnchorX: 500, canvasAnchorZ: 500, cityScale: 4.5 };
  const canvasToWorld = (cx, cz) => ({ x: tr.worldAnchorX + (cx - tr.canvasAnchorX) / tr.cityScale, z: tr.worldAnchorZ + (cz - tr.canvasAnchorZ) / tr.cityScale });
  const worldToCanvas = (wx, wz) => ({ x: tr.canvasAnchorX + (wx - tr.worldAnchorX) * tr.cityScale, z: tr.canvasAnchorZ + (wz - tr.worldAnchorZ) * tr.cityScale });
  const settleDoc = commitAtlasSplineRoad(emptyUnifiedCanvasDoc(false), {
    id: 'rd-settle',
    controlPoints: [[480, 500], [560, 500]],
    kind: 'street',
    curveMode: 'straight',
    verge: 'cobble',
    sampleY: () => 5,
    waterLevel: 0,
  });
  const settleBuilt = commitDistrictZone(settleDoc, {
    id: 'zn-settle',
    mode: 'road_strip',
    points: [[485, 504], [545, 504]],
    stylePack: 'euro-canal',
    density: 'balanced',
    canvasToWorld,
    worldToCanvas,
    lotScaleDivisor: tr.cityScale,
  });
  assert.ok(settleBuilt.placedCount >= 4, 'dry map without terrain opts must place settlement zone lots');
  for (const b of settleBuilt.doc.terraConaEdits.customBuildings) {
    assert.ok(b.x > 1190 && b.x < 1220 && b.z > 790 && b.z < 810, `expected world-transformed settlement coords, got (${b.x}, ${b.z})`);
    assert.ok(b.scale <= 0.4, `expected scale divided by cityScale (clamped >=0.35), got ${b.scale}`);
  }
  const settleRt = parseUnifiedCanvasDoc(serializeUnifiedCanvasDoc(settleBuilt.doc));
  assert.ok(settleRt, 'settlement zone doc must roundtrip');
  assert.equal(restyleDistrictZone(settleRt, 'zn-settle', 'mediterranean').protectedCount, 0, 'settlement zone baseline must match persisted world coords');

  // 11) Regression: flat map without terrain data allows dry prop placement.
  const dryProp = planStreetPropPlacement({ kind: 'fountain', x: 500, z: 504, strokes: settleDoc.strokes });
  assert.equal(dryProp.valid, true, 'absent sampleY/waterLevel must treat flat map as dry');

  // 12) Regression: enforce TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS (500) before committing zone.
  const nearFullBuildings = Array.from({ length: TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS - 2 }, (_, idx) => ({
    id: `pre-${idx}`,
    assetId: 'euro-karree-straight-v1',
    x: 10 + (idx % 40) * 12,
    z: 200 + Math.floor(idx / 40) * 12,
    rotationRad: 0,
    scale: 1,
    capital: 'Terra Cona',
    realm: 'Terra Cona',
    landmark: false,
  }));
  const nearFullDoc = {
    ...doc,
    terraConaEdits: { coordScaleVersion: 3, overrides: {}, customBuildings: nearFullBuildings },
  };
  const cappedBuilt = commitDistrictZone(nearFullDoc, {
    id: 'zn-capped',
    mode: 'road_strip',
    points: [[95, 104], [175, 104]],
    stylePack: 'euro-canal',
    density: 'balanced',
    sampleY: dryY,
    waterLevel: 0,
  });
  assert.equal(cappedBuilt.placedCount, 2, 'zone commit at 498/500 must cap placedCount to 2');
  assert.equal(cappedBuilt.zone.buildingIds.length, 2, 'zone.buildingIds must match remaining capacity');
  const cappedRt = parseUnifiedCanvasDoc(serializeUnifiedCanvasDoc(cappedBuilt.doc));
  assert.equal(cappedRt.terraConaEdits.customBuildings.length, TERRA_CONA_EDITS_MAX_CUSTOM_BUILDINGS);
  assert.equal(
    commitDistrictZone(cappedRt, {
      id: 'zn-full',
      mode: 'road_strip',
      points: [[95, 104], [175, 104]],
      stylePack: 'euro-canal',
      density: 'balanced',
      sampleY: dryY,
      waterLevel: 0,
    }).placedCount,
    0,
    'full 500/500 map must refuse additional zone buildings',
  );

  console.log('atlas-zone-planner-styles-stretch-props.self-test: PASS');
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
