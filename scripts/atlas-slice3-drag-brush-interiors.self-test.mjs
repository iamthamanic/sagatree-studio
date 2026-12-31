#!/usr/bin/env node
/**
 * atlas-slice3-drag-brush-interiors.self-test.mjs — Verification for Atlas Slice 3:
 *  - Typed multi-floor interior generator across ALL 14 TerraConaBuildingArchetype values:
 *      * No legacy single-box `eg-room-main`
 *      * Multi-room EG layouts matching physical `widthM × depthM` aspect ratio
 *      * Vertically coherent stair core `(stairX, stairY)` across Keller (-1) ↔ EG (0) ↔ 1..N OG
 *      * Deterministic repeatability + visible variation across different building seeds
 *      * Zero orphan doors, valid UnifiedCanvasDoc round-trip, FE + Host Zero-Spoiler redaction
 *  - AtlasThreeTerrainBrushOverlay: update across raise/lower/flatten/smooth + radii/strengths + dispose()
 *  - Street-snap & direct drag / continuous sculpt static invariants + LOC caps & zero escape hatches
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const interior = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-building-interior.ts'));
const metaMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-asset-metadata.ts'));
const canvasDoc = await jiti.import(join(root, 'src/domains/world/atlas/unified-canvas-doc.ts'));
const feProj = await jiti.import(join(root, 'src/domains/world/atlas/party-map-projection.ts'));
const hostProj = await import(pathToFileURL(join(root, 'server/src/modules/world/internal/party-map-projection.ts')).href);
const brushMod = await jiti.import(join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts'));

const { buildTerraConaBuildingInteriorDoc } = interior;
const { TERRA_CONA_ASSET_PHYSICAL_META } = metaMod;
const { parseUnifiedCanvasDoc } = canvasDoc;
const { AtlasThreeTerrainBrushOverlay } = brushMod;

// 1) Collect one representative asset for every single archetype
const byArchetype = new Map();
for (const [assetId, meta] of Object.entries(TERRA_CONA_ASSET_PHYSICAL_META)) {
  if (!byArchetype.has(meta.archetype)) byArchetype.set(meta.archetype, { assetId, meta });
}
assert.ok(byArchetype.size >= 14, `Expected all 14 archetypes, got ${byArchetype.size}`);

// 2) Verify every archetype produces rich typed multi-room interiors with aligned stairs
const egSignatures = new Set();
for (const [archetype, { assetId, meta }] of byArchetype.entries()) {
  const ref = {
    capital: 'Dornell',
    buildingId: `dornell-${archetype}-1`,
    assetId,
    landmark: meta.heightM >= 15,
    interiorHasCellar: true,
    interiorHasSecretDungeon: true,
    interiorUpperFloors: archetype === 'harbor_infra' ? 0 : 2,
  };
  const specA = buildTerraConaBuildingInteriorDoc(ref);
  const specB = buildTerraConaBuildingInteriorDoc(ref);
  assert.deepEqual(specA, specB, `${archetype}: must be deterministic`);

  const doc = specA.doc;
  assert.ok(parseUnifiedCanvasDoc(doc), `${archetype}: valid UnifiedCanvasDoc round-trip`);
  assert.ok(!doc.rooms.some((r) => r.id === 'eg-room-main'), `${archetype}: legacy eg-room-main must be gone`);

  const egRooms = doc.rooms.filter((r) => (r.floorLevel ?? 0) === 0);
  assert.ok(egRooms.length >= 2, `${archetype}: EG must have >= 2 distinct rooms (got ${egRooms.length})`);

  // Zero orphan doors
  const wallIds = new Set(doc.walls.map((w) => w.id));
  for (const d of doc.doors ?? []) {
    assert.ok(wallIds.has(d.wallId), `${archetype}: orphan door ${d.id} -> ${d.wallId}`);
  }

  // Vertical stair core alignment across UG1 (-1), EG (0), and 1..N OG
  const coreStairs = doc.objects.filter(
    (o) =>
      o.type === 'treppe' &&
      !o.secret &&
      (o.id === 'eg-stair-core' || /^og\d+-stair-up$/.test(o.id) || o.id === 'ug1-stair-top'),
  );
  const neededLevels = [-1, 0, ...(ref.interiorUpperFloors > 0 ? [1, 2] : [])];
  for (const lvl of neededLevels) {
    const st = coreStairs.find((s) => (s.floorLevel ?? 0) === lvl);
    assert.ok(st, `${archetype}: missing stair core on level ${lvl}`);
  }
  const refStair = coreStairs[0];
  for (const st of coreStairs) {
    assert.equal(st.x, refStair.x, `${archetype}: stair X mismatch on level ${st.floorLevel}`);
    assert.equal(st.y, refStair.y, `${archetype}: stair Y mismatch on level ${st.floorLevel}`);
  }
  const ug1Stair = coreStairs.find((s) => (s.floorLevel ?? 0) === -1);
  const ug1Rooms = doc.rooms.filter((r) => (r.floorLevel ?? 0) === -1);
  assert.ok(
    ug1Rooms.some((r) => ug1Stair.x >= r.x && ug1Stair.x <= r.x + r.w && ug1Stair.y >= r.y && ug1Stair.y <= r.y + r.h),
    `${archetype}: ug1-stair-top (${ug1Stair.x},${ug1Stair.y}) must sit inside reachable cellar floor geometry`,
  );

  // Aspect ratio roughly matches physical widthM/depthM (ignoring clamping extremes)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of egRooms) {
    minX = Math.min(minX, r.x);
    maxX = Math.max(maxX, r.x + r.w);
    minY = Math.min(minY, r.y);
    maxY = Math.max(maxY, r.y + r.h);
  }
  const builtRatio = (maxX - minX) / Math.max(1, maxY - minY);
  const metaRatio = Math.max(6, meta.widthM) / Math.max(6, meta.depthM);
  const clampedRatio = Math.max(180 / 640, Math.min(640 / 180, metaRatio));
  assert.ok(
    Math.abs(builtRatio - clampedRatio) < 0.25,
    `${archetype}: built aspect ${builtRatio.toFixed(2)} drifted from physical ${clampedRatio.toFixed(2)}`,
  );

  // Zero-Spoiler redaction check on FE + Host
  const gmMeta = { engine: 'unified_canvas', terraConaBuildingKey: specA.key, unifiedCanvas: doc };
  for (const [label, proj] of [['FE', feProj], ['Host', hostProj]]) {
    const redacted = proj.redactPartyGeneratorMeta(gmMeta);
    assert.equal(
      proj.partyPayloadLeaksSecrets({ layers: { type: 'FeatureCollection', features: [] }, generatorMeta: redacted }),
      false,
      `${archetype} (${label}): redacted payload must not leak secrets`,
    );
  }

  const sig = egRooms.map((r) => `${r.id}:${r.material}`).sort().join('|');
  egSignatures.add(sig);
}
assert.ok(egSignatures.size >= 10, `Expected >= 10 distinct EG room layouts, got ${egSignatures.size}`);

const roomsMod = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-interior-rooms.ts'));
const { carveCellarWallsAndDoors } = roomsMod;

// 3) Per-building seed variation + Codex repros (bounds-clamped cellar stair + open corridors + preserved doorways)
for (const buildingId of ['test-4', 'test-22', 'test-35']) {
  const repro = buildTerraConaBuildingInteriorDoc({
    capital: 'Dornell', buildingId, assetId: 'desert-windtower-house-v1', landmark: false, interiorHasCellar: true,
  });
  const reproStair = repro.doc.objects.find((o) => o.id === 'ug1-stair-top');
  const reproRooms = repro.doc.rooms.filter((r) => (r.floorLevel ?? 0) === -1);
  assert.ok(
    reproStair && reproRooms.some((r) => reproStair.x >= r.x && reproStair.x <= r.x + r.w && reproStair.y >= r.y && reproStair.y <= r.y + r.h),
    `Codex repro (${buildingId}): cellar stair must sit on reachable cellar floor`,
  );
  const reproConnRects = reproRooms.filter((r) => r.id.startsWith('ug1-room-stair-'));
  const reproWalls = repro.doc.walls.filter((w) => (w.floorLevel ?? 0) === -1);
  for (const r of reproConnRects) {
    for (const w of reproWalls) {
      const isV = Math.abs(w.x1 - w.x2) < 1;
      const isH = Math.abs(w.y1 - w.y2) < 1;
      const blocksV = isV && w.x1 > r.x + 1 && w.x1 < r.x + r.w - 1 && Math.min(w.y1, w.y2) < r.y + r.h && Math.max(w.y1, w.y2) > r.y;
      const blocksH = isH && w.y1 > r.y + 1 && w.y1 < r.y + r.h - 1 && Math.min(w.x1, w.x2) < r.x + r.w && Math.max(w.x1, w.x2) > r.x;
      assert.ok(!blocksV && !blocksH, `Codex repro (${buildingId}): cellar wall ${w.id} blocks connector ${r.id}`);
    }
  }
}
// Codex test-22 specific: doorway at (648,468) must remain open (not filled by a solid stub)
const repro22 = buildTerraConaBuildingInteriorDoc({
  capital: 'Dornell', buildingId: 'test-22', assetId: 'desert-windtower-house-v1', landmark: false, interiorHasCellar: true,
});
const blockedAt648 = repro22.doc.walls.some(
  (w) => (w.floorLevel ?? 0) === -1 && Math.abs(w.y1 - 468) < 1 && Math.abs(w.y2 - 468) < 1 &&
    Math.min(w.x1, w.x2) < 648 && Math.max(w.x1, w.x2) > 648 &&
    !(repro22.doc.doors ?? []).some((d) => d.wallId === w.id),
);
assert.equal(blockedAt648, false, 'Codex test-22: doorway at (648,468) must remain open');

// Unit test carveCellarWallsAndDoors: (a) overlapping door carved open, (b) non-overlapping door remapped
const carvedOverlap = carveCellarWallsAndDoors(
  [{ id: 'w1', x1: 100, y1: 100, x2: 200, y2: 100, width: 8, floorLevel: -1 }],
  [{ id: 'd1', wallId: 'w1', t: 0.4, width: 24, floorLevel: -1 }],
  [{ x: 148, y: 80, w: 40, h: 40 }],
);
assert.ok(
  !carvedOverlap.walls.some((w) => Math.min(w.x1, w.x2) < 140 && Math.max(w.x1, w.x2) > 140),
  'carveCellarWallsAndDoors: overlapping door opening [128..152] must remain open',
);
const carvedRemap = carveCellarWallsAndDoors(
  [{ id: 'w2', x1: 100, y1: 100, x2: 300, y2: 100, width: 8, floorLevel: -1 }],
  [{ id: 'd2', wallId: 'w2', t: 0.25, width: 20, floorLevel: -1 }],
  [{ x: 220, y: 80, w: 40, h: 40 }],
);
assert.equal(carvedRemap.doors.length, 1, 'carveCellarWallsAndDoors: non-overlapping door must survive split');
const remappedSeg = carvedRemap.walls.find((w) => w.id === carvedRemap.doors[0].wallId);
assert.ok(remappedSeg, 'carveCellarWallsAndDoors: remapped door must point to surviving segment');
const remappedCenter = remappedSeg.x1 + (remappedSeg.x2 - remappedSeg.x1) * carvedRemap.doors[0].t;
assert.ok(Math.abs(remappedCenter - 150) < 0.5, `carveCellarWallsAndDoors: remapped center expected 150, got ${remappedCenter}`);
const bpLayerSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts'), 'utf8');
assert.ok(bpLayerSrc.includes('snap.distance <= 65'), 'street snap must reject hits beyond snapMaxDistance');
const toolsSrc = readFileSync(join(root, 'src/app/world/atlas/unified/atlasThreeInteractiveTools.ts'), 'utf8');
assert.ok(!toolsSrc.includes('sampleTerraConaCombinedElevation'), 'brush sampler must avoid per-vertex heightfield allocations');
assert.ok(
  toolsSrc.includes('selectedHit.buildingId === drag.buildingId ? selectedHit : drag.hit'),
  'drag move must fall back to drag.hit when another building is still selected',
);
const tavernA = buildTerraConaBuildingInteriorDoc({
  capital: 'Dornell', buildingId: 'tav-a', assetId: 'p2-jp-teahouse-courtyard', landmark: false, interiorUpperFloors: 1,
});
const tavernB = buildTerraConaBuildingInteriorDoc({
  capital: 'Dornell', buildingId: 'tav-b-seed-diff-99', assetId: 'p2-jp-teahouse-courtyard', landmark: false, interiorUpperFloors: 1,
});
assert.notDeepEqual(tavernA.doc.walls, tavernB.doc.walls, 'Different building seeds must yield varied wall layouts');

// 4) AtlasThreeTerrainBrushOverlay across all 4 modes + strength scaling (0.5..30) + dispose()
const brush = new AtlasThreeTerrainBrushOverlay();
const flatY = (x, z) => Math.sin(x * 0.05) * 2 + Math.cos(z * 0.05) * 2;
for (const mode of ['raise', 'lower', 'flatten', 'smooth']) {
  brush.update({ x: 120, z: -80, radius: 48, strength: 6.0, mode, active: mode === 'raise' }, flatY);
  assert.equal(brush.group.visible, true, `brush visible for mode=${mode}`);
}
brush.update({ x: 120, z: -80, radius: 48, strength: 1.5, mode: 'raise' }, flatY);
const lowOp = brush.group.children[0].material.opacity;
brush.update({ x: 120, z: -80, radius: 48, strength: 22.0, mode: 'raise' }, flatY);
const highOp = brush.group.children[0].material.opacity;
assert.ok(highOp > lowOp + 0.1, `strength indicator opacity must scale across 0.5..30 (low=${lowOp}, high=${highOp})`);
brush.hide();
assert.equal(brush.group.visible, false, 'brush hidden after hide()');
brush.dispose();
assert.equal(brush.group.children.length, 0, 'brush children cleared after dispose()');

// 5) Static LOC & hygiene checks on all new/modified Slice 3 files
for (const rel of [
  'src/domains/world/terra-cona/terra-cona-interior-rooms.ts',
  'src/domains/world/terra-cona/terra-cona-interior-archetypes.ts',
  'src/domains/world/terra-cona/terra-cona-building-interior.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts',
  'src/app/world/atlas/unified/atlasThreeInteractiveTools.ts',
  'src/app/world/atlas/unified/atlasThreeKeyboard.ts',
  'src/app/world/atlas/unified/atlasThreePointerDown.ts',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  const loc = src.replace(/\r\n/g, '\n').split('\n').length;
  assert.ok(loc < 800, `${rel} must be < 800 LOC (got ${loc})`);
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(src), `${rel} has forbidden TS escape hatch`);
}
for (const [rel, cap] of [
  ['src/infrastructure/world/atlas-three/atlas-three-runtime.ts', 941],
  ['src/app/world/atlas/unified/atlasThreePointerMoveUp.ts', 850],
  ['src/app/world/atlas/unified/AtlasThreeWorkstation.tsx', 985],
  ['src/infrastructure/world/atlas-three/atlas-three-city-blueprint-layer.ts', 600],
]) {
  const loc = readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n').split('\n').length;
  assert.ok(loc <= cap, `${rel} must stay <= ${cap} LOC (got ${loc})`);
}

console.log(
  `Atlas Slice 3 self-test PASSED: ${byArchetype.size} archetypes (${egSignatures.size} distinct EG plans), ` +
    `aligned stair cores, FE+Host Zero-Spoiler, 4-mode terrain brush + dispose, and LOC caps verified.`,
);
