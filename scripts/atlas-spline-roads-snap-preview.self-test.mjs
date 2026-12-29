#!/usr/bin/env node
/**
 * atlas-spline-roads-snap-preview.self-test.mjs — Deterministic Slice 1 verification (#1500 / #1485):
 *   - Centripetal Catmull-Rom curve & straight sharp-corner bevel sampling
 *   - 90° ortho snap + guide lines
 *   - Endpoint & interior T-junction auto-connect + acute-angle (< 30°) fillet lead-in
 *   - All 3 road presets (3 m / 8 m / 14 m) + 4 verges
 *   - Strict #1516 bridge invariant: 0 dry bridges on dry terrain; water bridges require 2 dry abutments
 *   - commitAtlasSplineRoad / moveAtlasRoadControlPoint / demolishAtlasSplineRoadWithSmoothing (restores backup)
 *   - UnifiedCanvasDoc round-trip & party-map-projection Zero-Spoiler + terrainBackup redaction
 *   - AtlasThreeRoadSplinePreview & buildCommittedSplineRoadExtrasGroup mount + dispose cleanly
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const cacheDir = path.join(root, 'node_modules/.cache/atlas-spline-roads-test');
fs.mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');

await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/atlas/index.ts';
      export { redactUnifiedCanvasForParty as serverRedactUnifiedCanvasForParty, partyPayloadLeaksSecrets as serverPartyPayloadLeaksSecrets } from './server/src/modules/world/internal/party-map-projection.ts';
      export { AtlasThreeRoadSplinePreview, buildCommittedSplineRoadExtrasGroup, disposeCommittedSplineRoadExtrasGroup } from './src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts';
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: bundlePath,
});

try {
  const mod = await import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);

  // 1) Presets & verges
  assert.equal(mod.ATLAS_ROAD_PRESETS.alley.widthM, 3);
  assert.equal(mod.ATLAS_ROAD_PRESETS.street.widthM, 8);
  assert.equal(mod.ATLAS_ROAD_PRESETS.avenue.widthM, 14);
  assert.deepEqual([...mod.ATLAS_ROAD_VERGE_KINDS], ['none', 'cobble', 'green', 'alley_trees']);

  // 2) Curve & straight sharp-corner bevel
  const curved = mod.sampleAtlasRoadSpline([[0, 0], [40, 10], [80, 0], [120, 30]], 'curve', 4);
  assert.ok(curved.length > 20, `expected smooth curve sampling, got ${curved.length}`);
  const beveled = mod.sampleAtlasRoadSpline([[0, 0], [40, 0], [4, 6]], 'straight', 4);
  assert.ok(beveled.every(([x]) => x <= 40), 'straight bevel must not overshoot sharp vertex');

  // 3) 90° ortho snap + guide line
  const ortho = mod.computeAtlasRoadSnap([40, 32], [[0, 0], [40, 0]], [], { orthoSnapEnabled: true, junctionSnapEnabled: false });
  assert.equal(ortho.snapKind, 'ortho');
  assert.ok(Math.abs(ortho.snapped[0] - 40) < 0.05, `expected snapped x=40, got ${ortho.snapped[0]}`);
  assert.ok(ortho.guideLines.length >= 1 && ortho.guideLines[0].kind === 'ortho');

  // 4) Endpoint & interior T-junction auto-connect + acute-spike fillet lead-in
  const baseDoc = mod.emptyUnifiedCanvasDoc(false);
  const existing = mod.commitAtlasSplineRoad(baseDoc, {
    id: 'rd-main',
    controlPoints: [[0, 50], [100, 50]],
    kind: 'street',
    curveMode: 'straight',
    sampleY: () => 2,
    waterLevel: 0,
  });
  const tJunction = mod.computeAtlasRoadSnap([50, 52], [[50, 10]], existing.strokes, { snapRadiusWu: 8 });
  assert.equal(tJunction.snapKind, 'junction');
  assert.equal(tJunction.snapped[1], 50);
  assert.equal(tJunction.hasSharpCornerWarning, false);

  const acute = mod.computeAtlasRoadSnap([100, 50], [[60, 55]], existing.strokes, { snapRadiusWu: 8 });
  assert.equal(acute.snapKind, 'endpoint');
  assert.equal(acute.hasSharpCornerWarning, true, 'shallow <30° approach must trigger warning');
  assert.ok(acute.leadInPoint !== null, 'shallow <30° approach must emit fillet lead-in');

  // 5) Strict #1516 water-bridge rule
  const dryBridges = mod.detectAtlasRoadWaterBridges(
    mod.sampleAtlasRoadSpline([[0, 0], [100, 0]], 'straight', 2),
    8,
    () => 3.0,
    0,
  );
  assert.equal(dryBridges.length, 0, 'dry road MUST emit 0 bridges');

  const riverSample = (x) => (x >= 40 && x <= 60 ? -2.0 : 2.5);
  const wetBridges = mod.detectAtlasRoadWaterBridges(
    mod.sampleAtlasRoadSpline([[0, 0], [100, 0]], 'straight', 2),
    8,
    riverSample,
    0,
  );
  assert.equal(wetBridges.length, 1, 'road crossing river with dry banks MUST emit 1 bridge');
  assert.ok(wetBridges[0].spanWu >= 18 && wetBridges[0].deckY > 0.35);

  const openWaterNoBank = mod.detectAtlasRoadWaterBridges(
    mod.sampleAtlasRoadSpline([[0, 0], [100, 0]], 'straight', 2),
    8,
    () => -2.0,
    0,
  );
  assert.equal(openWaterNoBank.length, 0, 'water without 2 dry abutments MUST emit 0 bridges');

  // 6) Preview, commit with heightfield backup, move control point, demolish restores backup
  const hf = mod.emptyAtlasHeightfield({ cols: 20, rows: 20, cellSize: 10, originX: 0, originZ: 0, waterLevel: 0 });
  const bumpy = hf.heights.slice();
  bumpy[mod.heightfieldIndex(20, 5, 5)] = 6.5;
  bumpy[mod.heightfieldIndex(20, 6, 5)] = 1.2;
  const hfDoc = { ...baseDoc, heightfield: { ...hf, heights: bumpy } };
  const preview = mod.buildAtlasRoadPreview([[10, 55]], [90, 55], [], {
    kind: 'avenue',
    curveMode: 'curve',
    sampleY: (x, z) => mod.sampleHeightfield(hfDoc.heightfield, x, z),
    waterLevel: 0,
  });
  assert.equal(preview.canCommit, true);
  assert.ok(preview.lengthM > 70 && preview.estimatedCost > 0);

  const committed = mod.commitAtlasSplineRoad(hfDoc, {
    id: 'rd-hill',
    controlPoints: [[10, 55], [55, 55], [95, 55]],
    kind: 'avenue',
    curveMode: 'curve',
    verge: 'alley_trees',
    sampleY: (x, z) => mod.sampleHeightfield(hfDoc.heightfield, x, z),
    waterLevel: 0,
  });
  const savedStroke = committed.strokes[0];
  assert.ok(savedStroke.roadMeta && savedStroke.roadMeta.verge === 'alley_trees');
  assert.ok((savedStroke.roadMeta.terrainBackup?.length ?? 0) > 0, 'dry road conform must record terrainBackup');

  const moved = mod.moveAtlasRoadControlPoint(committed, 'rd-hill', 1, 55, 70, {
    sampleY: () => 2,
    waterLevel: 0,
  });
  assert.equal(moved.strokes[0].roadMeta.controlPoints[1][1], 70);

  const demolished = mod.demolishAtlasSplineRoadWithSmoothing(committed, 'rd-hill');
  assert.equal(demolished.strokes.length, 0);
  assert.equal(demolished.heightfield.heights[mod.heightfieldIndex(20, 5, 5)], 6.5, 'demolish must restore backed-up terrain cell');

  // 7) Round-trip serialization + Zero-Spoiler & terrainBackup redaction
  const secretDoc = mod.commitAtlasSplineRoad(committed, {
    id: 'rd-secret',
    controlPoints: [[10, 20], [50, 20]],
    kind: 'alley',
    curveMode: 'straight',
    secret: true,
    sampleY: () => 2,
    waterLevel: 0,
  });
  const parsed = mod.parseUnifiedCanvasDoc(mod.serializeUnifiedCanvasDoc(secretDoc));
  assert.ok(parsed && parsed.strokes.length === 2);
  assert.deepEqual(parsed.strokes[0].roadMeta.controlPoints, savedStroke.roadMeta.controlPoints);

  const party = mod.redactUnifiedCanvasForParty(mod.serializeUnifiedCanvasDoc(secretDoc));
  assert.equal(party.strokes.length, 1, 'secret road must be stripped in player projection');
  assert.equal(Object.hasOwn(party.strokes[0].roadMeta, 'terrainBackup'), false, 'terrainBackup must be stripped in FE player projection');
  const serverParty = mod.serverRedactUnifiedCanvasForParty(mod.serializeUnifiedCanvasDoc(secretDoc));
  assert.equal(serverParty.strokes.length, 1, 'secret road must be stripped in Host server projection');
  assert.equal(Object.hasOwn(serverParty.strokes[0].roadMeta, 'terrainBackup'), false, 'terrainBackup must be stripped in Host server projection');
  assert.equal(mod.partyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: mod.serializeUnifiedCanvasDoc(committed) } }), true, 'partyPayloadLeaksSecrets must detect unredacted terrainBackup');
  assert.equal(mod.serverPartyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: mod.serializeUnifiedCanvasDoc(committed) } }), true, 'server partyPayloadLeaksSecrets must detect unredacted terrainBackup');
  assert.equal(mod.partyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: party } }), false, 'redacted FE party payload must not leak secrets');
  assert.equal(mod.serverPartyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: serverParty } }), false, 'redacted Host party payload must not leak secrets');

  // Adversarial domain regressions
  assert.equal(mod.parseAtlasRoadSplineMeta({ kind: ['alley'], curveMode: 'curve', verge: 'cobble', controlPoints: [[0, 0], [10, 10]] }), null, 'non-string kind must be rejected');
  assert.equal(mod.detectAtlasRoadWaterBridges([[0, 0], [50, 0], [100, 0]], 8, (x) => (x === 50 ? 0 : 2), 0).length, 0, 'flat y===waterLevel must NOT emit phantom bridge');
  // Gentle riverbank regression (Codex P2 5089404595)
  const gentlePts = mod.sampleAtlasRoadSpline([[0, 0], [100, 0]], 'straight');
  const gentleY = (x) => Math.abs(x - 50) * 0.05 - 1;
  const gentleBridges = mod.detectAtlasRoadWaterBridges(gentlePts, 8, gentleY, 0);
  assert.equal(gentleBridges.length, 1, 'gentle riverbank crossing must search outward to dry abutments');
  assert.ok(gentleY(gentleBridges[0].startX) > 0.1 && gentleY(gentleBridges[0].endX) > 0.1, 'gentle bridge abutments must both be dry (>0.10)');
  assert.ok(gentleY(gentleBridges[0].midX) < -0.02, 'gentle bridge midpoint must be wet (<-0.02)');
  const collinear = mod.computeAtlasRoadSnap([100, 50], [[140, 50]], existing.strokes, { snapRadiusWu: 8 });
  assert.equal(collinear.hasSharpCornerWarning, false, 'collinear 180° continuation onto endpoint must NOT trigger acute spike warning');
  assert.equal(moved.strokes[0].roadMeta.terrainBackup, undefined, 'moving control point must drop stale terrainBackup');

  // 8) 3D preview & Solavis bridge group mount + clean dispose (0 dry bridges)
  const overlay = new mod.AtlasThreeRoadSplinePreview();
  overlay.update({
    previewPoints: preview.previewPoints,
    controlPoints: [[10, 55], [90, 55]],
    guideLines: preview.guideLines,
    bridgeSpans: wetBridges,
    widthWu: 14,
    verge: 'alley_trees',
    sampleY: riverSample,
  }, riverSample);
  assert.equal(overlay.group.visible, true);
  overlay.hide();
  assert.equal(overlay.group.visible, false);
  overlay.dispose();

  const riverDoc = mod.commitAtlasSplineRoad(baseDoc, {
    id: 'rd-river',
    controlPoints: [[10, 0], [90, 0]],
    kind: 'street',
    curveMode: 'straight',
    verge: 'cobble',
    sampleY: riverSample,
    waterLevel: 0,
  });
  const extras = mod.buildCommittedSplineRoadExtrasGroup({
    doc: riverDoc,
    sampleY: riverSample,
    presetId: 'balanced',
    waterLevel: 0,
  });
  assert.ok(extras, 'river road extras group must mount');
  assert.ok(extras.children.some((c) => c.userData.isSolavisRoadsGroup === true), 'water crossing must mount Solavis bridge group');
  mod.disposeCommittedSplineRoadExtrasGroup(extras);

  const dryExtras = mod.buildCommittedSplineRoadExtrasGroup({
    doc: committed,
    sampleY: () => 2.5,
    presetId: 'balanced',
    waterLevel: 0,
  });
  assert.ok(dryExtras);
  assert.equal(dryExtras.children.some((c) => c.userData.isSolavisRoadsGroup === true), false, 'dry road MUST mount 0 Solavis bridges');
  mod.disposeCommittedSplineRoadExtrasGroup(dryExtras);

  // 9) Static hygiene: zero forbidden `any` / `lucide-react`
  for (const rel of [
    'src/domains/world/atlas/atlas-road-splines.ts',
    'src/infrastructure/world/atlas-three/atlas-three-road-spline-preview.ts',
    'src/app/world/atlas/unified/AtlasThreeRoadToolPanel.tsx',
    'src/app/world/atlas/unified/useAtlasThreeRoadSpline.ts',
    'src/app/world/atlas/unified/unifiedAtlasRoadSplineOps.ts',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(!src.includes('lucide-react'), `${rel} must not import lucide-react`);
    assert.ok(!/\b(?:as\s+any|:\s*any\b)/.test(src), `${rel} must not contain any`);
  }

  console.log('PASS atlas-spline-roads-snap-preview (presets, curves/bevel, 90°+T-junction snap, acute fillet, #1516 bridges, demolish restore, Zero-Spoiler, Solavis dispose)');
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
}
