#!/usr/bin/env node
/**
 * atlas-prefab-core.self-test — #1312 Parametric Prefab Core + Three.js Builder + Security Verification.
 * Location: scripts/atlas-prefab-core.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);

// 1) Pure domain isolation + typed-strict guard (#1312)
{
  const src = readFileSync(join(root, 'src/domains/world/atlas/atlas-prefab-core.ts'), 'utf8');
  assert.ok(!src.includes("from 'three'") && !src.includes('from "three"'), 'atlas-prefab-core must stay Three-free');
  assert.ok(!src.includes("from 'react'") && !src.includes('from "react"'), 'atlas-prefab-core must stay React-free');
  assert.ok(!src.includes(' as any') && !src.includes('@ts-ignore') && !src.includes('@ts-expect-error'), 'atlas-prefab-core must stay typed-strict');
}

const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const sceneMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-scene.ts'));
const serverProj = jiti(join(root, 'server/src/modules/world/internal/party-map-projection.ts'));

// 2) Catalog integrity: all 6 categories covered, unique IDs, valid baseStamps & budgets
assert.equal(atlas.ATLAS_PREFAB_CATEGORIES.length, 6, 'all 6 prefab categories registered');
assert.ok(atlas.ATLAS_PREFAB_CATALOG.length >= 18, 'rich prefab catalog with >=18 procedural definitions');
const seenIds = new Set();
const catCounts = new Map();
for (const def of atlas.ATLAS_PREFAB_CATALOG) {
  assert.ok(def.id && !seenIds.has(def.id), `unique prefab id: ${def.id}`);
  seenIds.add(def.id);
  assert.ok(def.version >= 1, `valid prefab version on ${def.id}`);
  assert.ok(def.variants.length >= 1, `at least 1 variant on ${def.id}`);
  assert.ok(
    def.budget.liteTris <= def.budget.balancedTris && def.budget.balancedTris <= def.budget.highTris,
    `monotonic budget specification on ${def.id}`,
  );
  catCounts.set(def.category, (catCounts.get(def.category) ?? 0) + 1);
}
for (const cat of atlas.ATLAS_PREFAB_CATEGORIES) {
  assert.ok((catCounts.get(cat.id) ?? 0) >= 2, `category ${cat.id} has multiple prefabs`);
}

// 3) Search & Category filter
assert.ok(atlas.searchAtlasPrefabs('Fachwerk', 'gebaeude').some((d) => d.id === 'house-fachwerk'));
assert.ok(atlas.searchAtlasPrefabs('mauer', 'mauern').some((d) => d.id === 'wall-stone-segment'));
assert.equal(atlas.searchAtlasPrefabs('Fachwerk', 'dungeon').length, 0, 'category filter narrows results');

// 4) Parse / Serialize roundtrip, strict invalid override rejection, and non-prefab golden parity
const nonPrefabDoc = {
  ...atlas.emptyUnifiedCanvasDoc(false),
  objects: [{ id: 'legacy-1', type: 'haus', x: 240, y: 260, size: 0.72, angle: 15 }],
};
const serializedLegacy = atlas.serializeUnifiedCanvasDoc(nonPrefabDoc);
assert.equal('prefab' in serializedLegacy.objects[0], false, 'legacy non-prefab object omits prefab key');

const houseObj = atlas.createAtlasPrefabObject({
  id: 'pf-house-1',
  prefabId: 'house-fachwerk',
  x: 320,
  y: 440,
  angle: 30,
  variantId: 'schiefer-hoch',
  seed: 7777,
  overrides: { roofStyle: 'thatch', heightScale: 1.4, widthScale: 1.15, stories: 2 },
});
assert.ok(houseObj && houseObj.prefab, 'created house prefab object with ref');
const wallObj = atlas.createAtlasPrefabObject({ id: 'pf-wall-1', prefabId: 'wall-stone-segment', x: 500, y: 500, angle: 45 });
const treeObj = atlas.createAtlasPrefabObject({ id: 'pf-tree-1', prefabId: 'tree-oak', x: 200, y: 300 });
const altarObj = atlas.createAtlasPrefabObject({ id: 'pf-altar-1', prefabId: 'dungeon-altar', x: 640, y: 640, secret: true });

const docWithPrefabs = atlas.applyMapEdit(
  atlas.applyMapEdit(
    atlas.applyMapEdit(
      atlas.applyMapEdit(atlas.emptyUnifiedCanvasDoc(false), { op: 'add_object', object: houseObj }),
      { op: 'add_object', object: wallObj },
    ),
    { op: 'add_object', object: treeObj },
  ),
  { op: 'add_object', object: altarObj },
);
const serialized = atlas.serializeUnifiedCanvasDoc(docWithPrefabs);
const parsed = atlas.parseUnifiedCanvasDoc(serialized);
assert.ok(parsed, 'prefab doc roundtrips cleanly via serialize/parse');
const parsedHouse = parsed.objects.find((o) => o.id === 'pf-house-1');
assert.deepEqual(parsedHouse?.prefab, houseObj.prefab, 'house prefab ref preserved verbatim');

// Strict validation rejects out-of-range overrides, overly long IDs & undefined-only override edge-cases
const ovUndefined = atlas.parseAtlasPrefabInstanceRef({
  prefabId: 'house-fachwerk',
  prefabVersion: 1,
  seed: 42,
  overrides: { heightScale: undefined },
});
assert.ok(ovUndefined, 'parseAtlasPrefabInstanceRef ignores all-undefined overrides object');
assert.equal(ovUndefined.overrides, undefined);
const serUndefined = atlas.serializeAtlasPrefabInstanceRef({
  prefabId: 'house-fachwerk',
  prefabVersion: 1,
  seed: 42,
  overrides: { heightScale: undefined },
});
assert.equal('overrides' in serUndefined, false, 'serializeAtlasPrefabInstanceRef never emits empty overrides: {}');
assert.equal(
  atlas.parseAtlasPrefabInstanceRef({
    prefabId: 'x'.repeat(129),
    prefabVersion: 1,
    seed: 1,
  }),
  undefined,
  'parseAtlasPrefabInstanceRef rejects overly long prefabId',
);
assert.equal(
  atlas.createAtlasPrefabObject({
    id: 'bad-ov',
    prefabId: 'house-fachwerk',
    x: 0,
    y: 0,
    overrides: { heightScale: 99 },
  }),
  null,
  'createAtlasPrefabObject rejects out-of-range overrides instead of dropping silently',
);
const legacyDoc = {
  ...atlas.emptyUnifiedCanvasDoc(false),
  objects: [{ id: 'legacy-house', type: 'haus', x: 100, y: 120, size: 1, angle: 0 }],
};
assert.equal(JSON.stringify(atlas.serializeUnifiedCanvasDoc(legacyDoc)).includes('"prefab"'), false, 'legacy objects omit prefab key');
assert.equal(
  atlas.parseAtlasPrefabInstanceRef({
    prefabId: 'house-fachwerk',
    prefabVersion: 1,
    seed: 123,
    overrides: { heightScale: 99 },
  }),
  undefined,
  'rejects extreme heightScale override',
);
assert.equal(
  atlas.parseUnifiedCanvasDoc({
    ...serialized,
    objects: [{ id: 'bad', type: 'haus', x: 100, y: 100, size: 1, prefab: { prefabId: '', prefabVersion: 1, seed: 1 } }],
  }),
  null,
  'parseUnifiedCanvasDoc rejects malformed prefab payload',
);

// 5) Undoable transform_object updates prefab overrides, seed, variant, angle normalization & secret cleanly
let hist = atlas.emptyAtlasEditHistory();
hist = atlas.pushAtlasEdit(hist, parsed);
const edited = atlas.applyMapEdit(parsed, {
  op: 'transform_object',
  id: 'pf-house-1',
  patch: {
    angle: 450,
    size: 0.95,
    secret: true,
    prefab: {
      ...houseObj.prefab,
      variantId: 'reet-bauernhaus',
      seed: 9123,
      overrides: { roofStyle: 'red', heightScale: 1.8, widthScale: 1.2 },
    },
  },
});
assert.equal(edited.objects.find((o) => o.id === 'pf-house-1')?.angle, 90, 'angle normalized to [0, 360)');
assert.equal(edited.objects.find((o) => o.id === 'pf-house-1')?.secret, true, 'secret flag applied');
const undone = atlas.undoAtlasEdit(hist, edited);
assert.ok(undone, 'undoAtlasEdit reverts transform_object');
assert.equal(undone.doc.objects.find((o) => o.id === 'pf-house-1')?.prefab?.seed, 7777);
assert.equal(undone.doc.objects.find((o) => o.id === 'pf-house-1')?.secret, undefined);
const redone = atlas.redoAtlasEdit(undone.history, undone.doc);
assert.ok(redone, 'redoAtlasEdit restores transform_object');
assert.equal(redone.doc.objects.find((o) => o.id === 'pf-house-1')?.prefab?.seed, 9123);
assert.equal(redone.doc.objects.find((o) => o.id === 'pf-house-1')?.secret, true);
const fpBefore = atlas.buildAtlasProductGeometryPlan(parsed, 'settlement').contentFingerprint;
const fpAfter = atlas.buildAtlasProductGeometryPlan(edited, 'settlement').contentFingerprint;
assert.notEqual(fpBefore, fpAfter, 'geometry plan fingerprint reflects prefab overrides & transforms');

// 6) Deterministic Three.js prefab emission across all presets (lite <= balanced <= high) at both near and mid span
function countScenePlanTriangles(doc, presetId, span = 240) {
  const plan = sceneMod.buildAtlasThreeScenePlan(doc, {
    mapScale: 'settlement',
    look: 'outdoor',
    span,
    presetId,
    seed: 'prefab-determinism',
    warmWindows: true,
  });
  let sum = 0;
  for (const map of [plan.builders, plan.midDetailBuilders, plan.nearDetailBuilders]) {
    for (const builder of map.values()) sum += builder.triangleCount;
  }
  return { sum, plan };
}

const rotatedHouse = atlas.createAtlasPrefabObject({
  id: 'pf-house-rot90',
  prefabId: 'house-fachwerk',
  x: 1200,
  y: 1200,
  angle: 90,
});
const rot90Plan = countScenePlanTriangles({ ...atlas.emptyUnifiedCanvasDoc(false), objects: [rotatedHouse] }, 'balanced', 240);
const unrotPlan = countScenePlanTriangles({ ...atlas.emptyUnifiedCanvasDoc(false), objects: [{ ...rotatedHouse, angle: 0 }] }, 'balanced', 240);
assert.equal(rot90Plan.plan.smokePoints.length, 1);
assert.notEqual(
  Math.round(rot90Plan.plan.smokePoints[0].x),
  Math.round(unrotPlan.plan.smokePoints[0].x),
  'chimney smokePoint rotates cleanly with house angle',
);

const singleHouseDoc = { ...atlas.emptyUnifiedCanvasDoc(false), objects: [houseObj, wallObj, treeObj] };
const liteRes = countScenePlanTriangles(singleHouseDoc, 'lite', 240);
const balRes = countScenePlanTriangles(singleHouseDoc, 'balanced', 240);
const highRes = countScenePlanTriangles(singleHouseDoc, 'high', 240);
assert.equal(liteRes.plan.nearDetailBuilders.size, 0, 'lite preset never emits near details without mid builders');
assert.ok(
  liteRes.sum > 0 && liteRes.sum <= balRes.sum && balRes.sum <= highRes.sum,
  `preset triangle budgets monotonic: lite=${liteRes.sum} <= balanced=${balRes.sum} <= high=${highRes.sum}`,
);
const midSpanLite = countScenePlanTriangles(singleHouseDoc, 'lite', 500);
const midSpanBal = countScenePlanTriangles(singleHouseDoc, 'balanced', 500);
const midSpanHigh = countScenePlanTriangles(singleHouseDoc, 'high', 500);
assert.ok(
  midSpanLite.sum > 0 && midSpanLite.sum <= midSpanBal.sum && midSpanBal.sum <= midSpanHigh.sum,
  `span=500 triangle budgets monotonic (${midSpanLite.sum}/${midSpanBal.sum}/${midSpanHigh.sum})`,
);
const highRepeat = countScenePlanTriangles(singleHouseDoc, 'high', 240);
assert.equal(highRepeat.sum, highRes.sum, 'deterministic Three.js geometry repeats identically');
for (const def of atlas.ATLAS_PREFAB_CATALOG) {
  const obj = atlas.createAtlasPrefabObject({ id: `all-${def.id}`, prefabId: def.id, x: 500, y: 500 });
  assert.ok(obj, `createAtlasPrefabObject succeeds for ${def.id}`);
  const testDoc = { ...atlas.emptyUnifiedCanvasDoc(false), objects: [obj] };
  const l = countScenePlanTriangles(testDoc, 'lite').sum;
  const b = countScenePlanTriangles(testDoc, 'balanced').sum;
  const h = countScenePlanTriangles(testDoc, 'high').sum;
  assert.ok(l > 0 && l <= b && b <= h, `catalog prefab ${def.id} emits valid monotonic LOD tris (${l}/${b}/${h})`);
}

// Dispose any THREE BufferGeometry built during test if terrain exists
for (const r of [rot90Plan, unrotPlan, liteRes, balRes, highRes, midSpanLite, midSpanBal, midSpanHigh, highRepeat]) {
  r.plan.terrain?.dispose();
}

// 7) Security / Party Projection: GM-secret prefab instances never leak to party payloads or 3D scene
const partyMeta = serverProj.redactPartyGeneratorMeta({
  engine: 'unified_canvas',
  unifiedCanvas: serialized,
});
assert.equal(serverProj.partyPayloadLeaksSecrets({ generatorMeta: partyMeta }), false, 'party payload leaks zero secrets');
const partyObjects = partyMeta.unifiedCanvas.objects;
assert.equal(partyObjects.some((o) => o.id === 'pf-altar-1'), false, 'secret prefab object stripped for players');
assert.equal(partyObjects.some((o) => o.id === 'pf-house-1'), true, 'non-secret prefab object kept for players');
const partyPlan = sceneMod.buildAtlasThreeScenePlan(partyMeta.unifiedCanvas, {
  mapScale: 'interior',
  look: 'indoor',
  span: 240,
  presetId: 'high',
  seed: 'party-check',
  warmWindows: true,
});
assert.equal(partyPlan.ids.has('pf-altar-1'), false, 'Three.js scene emits zero IDs/geometry for secret prefabs');
assert.equal(partyPlan.ids.has('pf-house-1'), true, 'Three.js scene emits public prefab ID');
partyPlan.terrain?.dispose();

console.log('✓ atlas-prefab-core.self-test: PASS (#1312 catalog, parse/serialize, Three.js LOD budgets & party redaction)');
