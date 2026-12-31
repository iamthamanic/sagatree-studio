/**
 * atlas-unified-world-cities-ux-thirdperson.self-test.mjs — Deterministic domain & static
 * regression suite for the unified Atlas world-cities, carving, cobblestone, Solavis water,
 * clean secondary settlements, touchpad orbit, and Third-Person (`Spaziergang`) overhaul.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const readText = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const bundleDir = path.join(root, 'node_modules/.cache/atlas-unified-self-test');
fs.mkdirSync(bundleDir, { recursive: true });
const bundleFile = async (entryRel, outName) => {
  const outfile = path.join(bundleDir, outName);
  await esbuild.build({
    entryPoints: [path.join(root, entryRel)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    external: ['three'],
  });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
};

const cb = await bundleFile('src/domains/world/city-blueprint/index.ts', 'cb.mjs');
const tc = await bundleFile('src/domains/world/terra-cona/index.ts', 'tc.mjs');
const atlas = await bundleFile('src/domains/world/atlas/index.ts', 'atlas.mjs');
const inputMod = await bundleFile('src/infrastructure/world/atlas-three/atlas-unified-input.ts', 'input.mjs');
const camMod = await bundleFile('src/infrastructure/world/atlas-three/atlas-three-camera.ts', 'cam.mjs');

// 1) Exact blueprint catalog check: 23 capitals + 69 medium + 115 small = 207
const allPlaces = tc.listTerraConaBlueprintPlaces();
assert.equal(allPlaces.length, 207, 'expected 207 Terra Cona places');
const capitals = allPlaces.filter((p) => p.tier === 'capital');
assert.equal(capitals.length, 23, 'expected 23 capitals');

const dornellPlace = tc.terraConaBlueprintPlaceBySlug('16-dornell');
const kapontanoPlace = tc.terraConaBlueprintPlaceBySlug('18-kapontano');
const moraportPlace = allPlaces.find((p) => p.name === 'Moraport');
assert.ok(dornellPlace && kapontanoPlace && moraportPlace, 'Dornell, Kapontano, and Moraport must exist');

// 2) Camera-to-city auto-resolver (used by both proximity LOD & Stadtplan button)
assert.equal(tc.resolveTerraConaCityUnderCamera(kapontanoPlace.x, kapontanoPlace.z, 90)?.slug, '18-kapontano');
assert.equal(tc.resolveTerraConaCityUnderCamera(dornellPlace.x, dornellPlace.z, 90)?.slug, '16-dornell');
assert.equal(tc.resolveTerraConaCityUnderCamera(775, 775, 700), null, 'zoomed-out continent must return null');

// 3) Local terrain carving (Edal See + 2 dry islands + Die Silvesse + user delta preservation)
const dornellBp = cb.decodeCityBlueprintCompact(readJson('public/assets/city-blueprints/capitals/16-dornell.json'));
const kapontanoBp = cb.decodeCityBlueprintCompact(readJson('public/assets/city-blueprints/capitals/18-kapontano.json'));
const carver = cb.compileCityWorldCarver({
  bp: dornellBp,
  anchorX: dornellPlace.x,
  anchorZ: dornellPlace.z,
  worldDiameter: dornellPlace.worldRadiusWu * 2.15,
  baseUrbanY: 3.4,
  waterLevel: 0,
  resolution: 256,
});
assert.ok(carver.lakeCells > 150, `Dornell Edal See must carve lake cells (got ${carver.lakeCells})`);
assert.ok(carver.islandCells > 10, `Dornell Edal See must preserve dry islands (got ${carver.islandCells})`);
assert.ok(carver.canalCells > 100, `Dornell Die Silvesse must carve canal cells (got ${carver.canalCells})`);
assert.ok(carver.bridgeSpans.length >= 4, `Dornell must emit >= 4 bridge spans (got ${carver.bridgeSpans.length})`);

// User delta preservation: sculpted deltaMode mountain added AFTER carving stays intact
const userHf = atlas.emptyAtlasHeightfield({ cols: 32, rows: 32, cellSize: 50, originX: 0, originZ: 0, waterLevel: 0, deltaMode: true });
userHf.heights.fill(42);
const baseRelief = {
  bounds: { minX: 0, minZ: 0, maxX: 1550, maxZ: 1550 },
  sampleElevation: (x, z) => cb.applyCityWorldCarverToBaseElevation(carver, 3.0, x, z),
  sampleBiomeCode: () => 1,
  defaultOceanElevation: -10,
  sampleMicroDetailMask: () => 0.08,
};
const srcWithDelta = {
  format: atlas.ATLAS_WORLD_TERRAIN_CHUNK_FORMAT,
  revisionKey: 'test-delta',
  worldBounds: baseRelief.bounds,
  rootHeightfield: userHf,
  waterLevel: 0,
  detailSeed: 1,
  overlays: [],
  baseRelief,
};
const hWithDelta = atlas.sampleWorldHeight(srcWithDelta, dornellPlace.x, dornellPlace.z);
assert.ok(hWithDelta > 40, `User deltaMode sculpt (+42m) must survive city carving (got ${hWithDelta.toFixed(2)})`);

// 4) Realistic landmark scale (no double-scaling on Dornell Triumphbogen!)
const gateScale = cb.computeRealisticAssetScale({
  assetId: 'p7-lm-dornell-gate',
  isLandmark: true,
  targetWidthWu: 4.0,
  targetDepthWu: 2.5,
  worldDiameter: 106.6,
  actualExtent: { extentX: 4.8, extentY: 3.6, extentZ: 1.9 },
});
assert.ok(gateScale.halfW * 2 <= 4.9, `Triumphbogen must stay proportional (got ${(gateScale.halfW * 2).toFixed(2)} wu wide)`);
assert.ok(gateScale.scale < 1.05, `Triumphbogen must never double-scale (got scale ${gateScale.scale.toFixed(2)})`);

// 5) Clean secondary settlement layout: Moraport has 0 strict SAT OBB overlaps
const moraLayout = tc.planCleanSettlementLayout({
  slug: moraportPlace.slug,
  centerX: moraportPlace.x,
  centerZ: moraportPlace.z,
  tier: moraportPlace.tier,
  realmId: moraportPlace.realmId,
  sampleY: tc.sampleTerraConaReliefElevation,
  waterLevel: 0,
});
assert.ok(moraLayout.streets.length >= 1, 'Moraport must have a main street');
assert.ok(moraLayout.slots.length >= 2, 'Moraport must place multiple spaced buildings');
const moraObbs = moraLayout.slots.map((s) => ({
  id: `mora-${s.slotIndex}`,
  wx: s.wx,
  wz: s.wz,
  rotRad: s.rotRad,
  halfW: s.halfW,
  halfD: s.halfD,
}));
assert.equal(cb.countCityObbOverlaps(moraObbs, 0), 0, 'Moraport must have 0 SAT OBB overlaps');

// 6) Verify SAT OBB strict packer prevents overlaps for Dornell & Kapontano
const packStrictTest = (bp, place) => {
  const diam = place.worldRadiusWu * 2.15;
  const upc = diam / Math.max(1, bp.bounds.width);
  const placed = [];
  for (const lm of bp.landmarks.slice(0, 16)) {
    const sized = cb.computeRealisticAssetScale({
      assetId: lm.glb || 'euro-palace-civic-v1',
      isLandmark: true,
      targetWidthWu: Math.max(0.5, lm.w * upc),
      targetDepthWu: Math.max(0.5, lm.d * upc),
      worldDiameter: diam,
    });
    const obb = {
      id: lm.id,
      wx: place.x + (lm.x / bp.bounds.width - 0.5) * diam,
      wz: place.z + (lm.y / bp.bounds.height - 0.5) * diam,
      rotRad: (-lm.rot * Math.PI) / 180,
      halfW: sized.halfW,
      halfD: sized.halfD,
    };
    if (!placed.some((p) => cb.obbsOverlapStrict(obb, p, 0.08))) placed.push(obb);
  }
  assert.equal(cb.countCityObbOverlaps(placed, 0), 0, `${place.name} must have 0 SAT OBB overlaps`);
};
packStrictTest(dornellBp, dornellPlace);
packStrictTest(kapontanoBp, kapontanoPlace);

// 7) Third-Person walk controller: ground height, bridge deck, OBB sliding, deep-water blocking
const houseObb = { id: 'h1', wx: 0, wz: 5, rotRad: 0, halfW: 2, halfD: 2 };
const bridgeDeck = { wx: 15, wz: 0, rotRad: 0, halfLen: 6, halfWidth: 2, deckY: 3.5 };
const flatAndRiverY = (x, _z) => (x > 10 && x < 20 ? -3.0 : 3.2);
const spawn = atlas.findNearestDryWalkSpawn({
  worldX: 0, worldZ: 5, sampleGroundY: flatAndRiverY, waterLevel: 0, obstacleObbs: [houseObb], bridgeDecks: [bridgeDeck],
});
assert.ok(!cb.obbsOverlapStrict({ wx: spawn.x, wz: spawn.z, rotRad: 0, halfW: 0.4, halfD: 0.4 }, houseObb, 0), 'Spawn must stay outside house OBB');

let walkState = {
  x: 0, y: 3.2, z: 0, yawRad: Math.PI, speed: 0,
  cameraYawRad: Math.PI, cameraPitchRad: 0.28, cameraDist: 6.2,
  animPhase: 0, moving: false, sprinting: false, onBridge: false,
};
// Walk forward (+Z) directly into houseObb at z=5
for (let i = 0; i < 40; i += 1) {
  walkState = atlas.stepThirdPersonWalk({
    state: walkState, input: { forward: 1, right: 0, sprint: false }, dtSec: 0.05,
    sampleGroundY: flatAndRiverY, waterLevel: 0, obstacleObbs: [houseObb], bridgeDecks: [bridgeDeck],
  });
}
assert.ok(walkState.z < 5 - 2.0, `Actor must not penetrate house OBB (got z=${walkState.z.toFixed(2)})`);

// Stand on bridge deck over deep river
const bridgeStep = atlas.stepThirdPersonWalk({
  state: { ...walkState, x: 15, z: 0, cameraYawRad: -Math.PI * 0.5 },
  input: { forward: 0, right: 0, sprint: false },
  dtSec: 0.05,
  sampleGroundY: flatAndRiverY,
  waterLevel: 0,
  obstacleObbs: [],
  bridgeDecks: [bridgeDeck],
});
assert.equal(bridgeStep.onBridge, true, 'Actor over bridge deck must report onBridge=true');
assert.ok(bridgeStep.y >= 3.4, `Actor on bridge must stand at deckY (got ${bridgeStep.y})`);

// Deep water blocking without bridge
let riverState = { ...walkState, x: 9.2, z: 12, cameraYawRad: -Math.PI * 0.5 };
for (let i = 0; i < 20; i += 1) {
  riverState = atlas.stepThirdPersonWalk({
    state: riverState, input: { forward: 1, right: 0, sprint: false }, dtSec: 0.05,
    sampleGroundY: flatAndRiverY, waterLevel: 0, obstacleObbs: [], bridgeDecks: [bridgeDeck],
  });
}
assert.ok(riverState.x <= 10.2, `Deep river without bridge must block actor (got x=${riverState.x.toFixed(2)})`);

// 8) MacBook touchpad orbit & Safari twist rotation
const altOrbit = inputMod.classifyUnifiedWheelGesture({
  deltaX: 24, deltaY: -12, deltaMode: 0, ctrlKey: false, shiftKey: false, altKey: true, metaKey: false,
  clientX: 400, clientY: 300, viewportHeight: 800,
});
assert.equal(altOrbit.kind, 'orbit', 'Option/Alt + 2-finger swipe must emit orbit');
const yawDelta = inputMod.safariGestureRotationToYawDelta(0, 15);
assert.ok(yawDelta < -0.2, 'Safari gesturechange rotation must convert to camera yaw delta');
const pinch = inputMod.classifyUnifiedWheelGesture({
  deltaX: 0, deltaY: -10, deltaMode: 0, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false,
  clientX: 400, clientY: 300, viewportHeight: 800,
});
assert.equal(pinch.kind, 'pinch-zoom', 'ctrlKey + wheel must emit pinch-zoom');

// 9) Camera pitch min allows street-level grazing (`0.18 rad` when `span < 40`)
assert.ok(camMod.clampAtlasThreePitch('diorama-oblique', 0.2, 12) <= 0.21);
assert.ok(camMod.clampAtlasThreePitch('diorama-oblique', 0.2, 200) >= 0.51);

// 10) Static invariants: 0 showcase/ URLs, 0 extra terrain samplers, uCityWaterHeightTex in water shader, minSpan <= 6
const tpActorSrc = readText('src/infrastructure/solavis-engine/world-third-person-actor.ts');
assert.ok(!tpActorSrc.includes('/showcase/'), 'Third-Person actor must NEVER load showcase/ GLBs (#1552)');
assert.ok(readText('src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts').includes('solavisSampleCityWaterHeight'));
assert.ok(readText('src/infrastructure/solavis-engine/world-city-surface-shader.ts').includes('uCityWaterHeightTex'));
assert.ok(readText('src/infrastructure/world/atlas-three/atlas-three-camera-ops.ts').includes('hasWorldMaps ? 0.08 : 6'));
assert.ok(readText('src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts').includes('-v26'));
assert.ok(readText('src/app/world/atlas/unified/atlasThreePointerDown.ts').indexOf("move-terra-cona-building") === -1 || !readText('src/app/world/atlas/unified/atlasThreePointerDown.ts').includes("if (ev.button === 0 && canPickTc) {\n          if ("));

// 11) Edited blueprint overrides: revision bump, Zero-Spoiler GM vs player projection & cleanup
const loaderMod = await bundleFile('src/infrastructure/world/city-blueprint/city-blueprint-loader.ts', 'loader.mjs');
const loaderInst = new loaderMod.CityBlueprintLoader();
const rev0 = loaderInst.getEditOverrideRevision();
const { blueprint: editedBp } = cb.addManualLandmark(dornellBp, { x: 1000, y: 1000, name: 'Secret Guild', gmOnly: true });
loaderInst.setEditedBlueprints({ '16-dornell': editedBp });
assert.equal(loaderInst.getEditOverrideRevision(), rev0 + 1, 'setEditedBlueprints must bump override revision');
loaderInst.setEditedBlueprints({ '16-dornell': editedBp });
assert.equal(loaderInst.getEditOverrideRevision(), rev0 + 1, 'identical override map must not bump revision');
const gmOver = loaderInst.getEditedBlueprint('16-dornell', { isPlayerView: false });
const plOver = loaderInst.getEditedBlueprint('16-dornell', { isPlayerView: true });
assert.ok(gmOver?.landmarks.some((l) => l.name === 'Secret Guild'), 'GM view must see edited gmOnly landmark');
assert.ok(!plOver?.landmarks.some((l) => l.name === 'Secret Guild'), 'Player view must redact edited gmOnly landmark');
loaderInst.clearCache();
assert.equal(loaderInst.getEditedBlueprint('16-dornell', { isPlayerView: false }), null, 'clearCache must clear overrides');
assert.equal(loaderInst.getEditOverrideRevision(), rev0 + 2, 'clearCache clearing overrides must bump revision');

// 12) Third-Person pointer drag routes to orbitByDelta & stale avatar load errors keep current VRM
const moveUpSrc = readText('src/app/world/atlas/unified/atlasThreePointerMoveUp.ts');
assert.ok(
  moveUpSrc.includes('if (drag.thirdPerson || rt.isThirdPersonActive())') &&
    moveUpSrc.includes('rt.orbitByDelta(-ddx * 0.006, ddy * 0.005)'),
  'Spaziergang drag must route through rt.orbitByDelta',
);
const catchIdx = tpActorSrc.indexOf('} catch {');
const guardIdx = tpActorSrc.indexOf('if (this.disposed || token !== this.loadToken) return false;', catchIdx);
const clearIdx = tpActorSrc.indexOf('this.clearVrm();', catchIdx);
assert.ok(
  catchIdx > 0 && guardIdx > catchIdx && clearIdx > guardIdx,
  'world-third-person-actor catch block must check disposed/token BEFORE clearVrm()',
);

console.log('atlas-unified-world-cities-ux-thirdperson self-test PASSED');
