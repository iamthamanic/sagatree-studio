#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);

// 1) Static domain purity & typed-strict guards (#1310 / #1311)
for (const rel of [
  'src/domains/world/atlas/atlas-heightfield.ts',
  'src/domains/world/atlas/atlas-biome-brush.ts',
  'src/domains/world/atlas/atlas-world-terrain-chunks.ts',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  assert.ok(!src.includes("from 'three'") && !src.includes('from "three"'), `${rel} must stay Three-free`);
  assert.ok(!src.includes('from "react"') && !src.includes("from 'react'"), `${rel} must stay React-free`);
  assert.ok(!src.includes(' as any') && !src.includes('@ts-ignore') && !src.includes('@ts-expect-error'), `${rel} must stay typed-strict`);
}

const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const sceneMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-scene.ts'));
const terrainMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'));
const multimapMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-multimap.ts'));
const serverProj = jiti(join(root, 'server/src/modules/world/internal/party-map-projection.ts'));

// ── #1310: Persisted Biome-Mask Painting & Seed-Based Procedural Blending ─────────────────────────

const doc0 = {
  ...atlas.emptyUnifiedCanvasDoc(false),
  heightfield: atlas.emptyAtlasHeightfield({ cols: 50, rows: 50, cellSize: 20, originX: 0, originZ: 0 }),
  rooms: [{ id: 'r.land', x: 50, y: 50, w: 900, h: 900, material: 'gras' }],
  objects: [
    { id: 'pub-oak', type: 'baum', x: 420, y: 420, size: 0.7, angle: 0 },
    { id: 'secret-shrine', type: 'fels', x: 760, y: 760, size: 0.9, angle: 0, secret: true },
  ],
};

// Paint all 5 required biomes across non-overlapping patches + verify erase ('auto')
const patches = [
  { biome: 'wald', x: 180, y: 180 },
  { biome: 'gras', x: 400, y: 180 },
  { biome: 'sumpf', x: 650, y: 180 },
  { biome: 'fels', x: 250, y: 650 },
  { biome: 'schnee', x: 700, y: 700 },
];
let docBiomes = doc0;
for (const p of patches) {
  docBiomes = atlas.applyMapEdit(docBiomes, {
    op: 'paint_biome_mask',
    brush: { x: p.x, y: p.y, radius: 95, strength: 0.9, biome: p.biome, seed: 4242 },
  });
}

assert.ok(docBiomes.heightfield?.biomeMask, 'biomeMask persisted on heightfield');
assert.ok(docBiomes.heightfield?.biomeWeights, 'biomeWeights persisted on heightfield');
assert.equal(docBiomes.heightfield?.biomeSeed, 4242);

// Every painted patch samples back with the matching dominant biome & strong weight
for (const p of patches) {
  const sample = atlas.sampleAtlasBiomeBlend(docBiomes.heightfield, p.x, p.y, 4242);
  assert.ok(sample, `biome blend sample exists at ${p.biome}`);
  assert.equal(sample.dominantBiome, p.biome, `dominant biome matches ${p.biome}`);
  assert.ok(sample.weight > 0.4, `center biome weight strong for ${p.biome}: ${sample.weight}`);
}

// Erase reduces weight back down cleanly
const afterErase = atlas.applyMapEdit(docBiomes, {
  op: 'paint_biome_mask',
  brush: { x: 400, y: 180, radius: 45, strength: 1, biome: 'auto', seed: 4242 },
});
const erasedSample = atlas.sampleAtlasBiomeBlend(afterErase.heightfield, 400, 180, 4242);
assert.ok(
  !erasedSample || erasedSample.weight < 0.25,
  'auto erase clears or strongly weakens painted biome weight',
);

// Parse / serialize roundtrip & invalid biome payload rejection
const serializedHf = atlas.serializeAtlasHeightfield(docBiomes.heightfield);
const roundtrippedHf = atlas.parseAtlasHeightfield(serializedHf);
assert.ok(roundtrippedHf, 'biome heightfield roundtrips via parseAtlasHeightfield');
assert.equal(
  atlas.heightfieldContentFingerprint(roundtrippedHf),
  atlas.heightfieldContentFingerprint(docBiomes.heightfield),
  'fingerprint identical after serialize + parse',
);
assert.equal(
  atlas.parseAtlasHeightfield({ ...serializedHf, biomeMask: [1, 2, 3] }),
  null,
  'rejects mismatched biomeMask array length',
);
assert.equal(
  atlas.parseAtlasHeightfield({
    ...serializedHf,
    biomeMask: serializedHf.biomeMask.map((v, idx) => (idx === 0 ? 99 : v)),
  }),
  null,
  'rejects out-of-range biomeMask code',
);
assert.equal(
  atlas.parseAtlasHeightfield({
    ...serializedHf,
    biomeWeights: serializedHf.biomeWeights.map((v, idx) => (idx === 0 ? 120 : v)),
  }),
  null,
  'rejects out-of-range biomeWeight > 100',
);

// Feathered edge transition & seed-based variation
const edgeSample = atlas.sampleAtlasBiomeBlend(docBiomes.heightfield, 700 + 82, 700, 4242);
assert.ok(edgeSample && edgeSample.weight > 0 && edgeSample.weight < 0.99, 'feathered edge blend produced');
const altSeedSample = atlas.sampleAtlasBiomeBlend(docBiomes.heightfield, 700 + 62, 700 + 18, 9991);
const baseSeedSample = atlas.sampleAtlasBiomeBlend(docBiomes.heightfield, 700 + 62, 700 + 18, 4242);
assert.ok(altSeedSample && baseSeedSample);
assert.notEqual(
  altSeedSample.rgb[0].toFixed(2) + ':' + altSeedSample.weight.toFixed(3),
  baseSeedSample.rgb[0].toFixed(2) + ':' + baseSeedSample.weight.toFixed(3),
  'seed changes procedural edge warp & macro tone mix deterministically',
);

// Undo / Redo preserves exact fingerprint
let hist = atlas.emptyAtlasEditHistory();
hist = atlas.pushAtlasEdit(hist, doc0);
const undone = atlas.undoAtlasEdit(hist, docBiomes);
assert.ok(undone);
assert.equal(
  atlas.heightfieldContentFingerprint(undone.doc.heightfield),
  atlas.heightfieldContentFingerprint(doc0.heightfield),
  'undo restores heightfield fingerprint cleanly',
);
const redone = atlas.redoAtlasEdit(undone.history, undone.doc);
assert.ok(redone);
assert.equal(
  atlas.heightfieldContentFingerprint(redone.doc.heightfield),
  atlas.heightfieldContentFingerprint(docBiomes.heightfield),
  'redo restores biome mask fingerprint cleanly',
);

// 3D Three.js vertex-color parity for painted snow vs deep forest vs swamp
const terrainPlan = sceneMod.buildAtlasThreeScenePlan(docBiomes, {
  mapScale: 'settlement',
  look: 'outdoor',
  span: 140,
  presetId: 'high',
  seed: 'biome-3d-parity',
  warmWindows: true,
});
assert.ok(terrainPlan.terrain, '3D scene plan builds blended terrain geometry');
const posAttr = terrainPlan.terrain.getAttribute('position');
const colAttr = terrainPlan.terrain.getAttribute('color');
assert.ok(posAttr && colAttr);
let snowLum = 0;
let waldLum = 0;
for (let vi = 0; vi < posAttr.count; vi += 1) {
  const vx = posAttr.getX(vi);
  const vz = posAttr.getZ(vi);
  const r = colAttr.getX(vi);
  const g = colAttr.getY(vi);
  const b = colAttr.getZ(vi);
  if (Math.hypot(vx - 700, vz - 700) <= 15) {
    snowLum = Math.max(snowLum, (r + g + b) / 3);
  }
  if (Math.hypot(vx - 180, vz - 180) <= 15) {
    waldLum = Math.max(waldLum, (r + g + b) / 3);
  }
}
assert.ok(snowLum > waldLum + 0.25, `3D snow vertices (${snowLum.toFixed(3)}) visibly brighter than forest (${waldLum.toFixed(3)})`);

// Party secret redaction keeps public heightfield biomes & strips GM secrets
const redactedCanvas = serverProj.redactUnifiedCanvasForParty(docBiomes);
assert.equal(
  redactedCanvas.objects.some((o) => o.id === 'secret-shrine'),
  false,
  'GM secret object redacted from party view',
);
assert.ok(redactedCanvas.heightfield?.biomeMask, 'public terrain biomeMask preserved');
assert.equal(
  serverProj.partyPayloadLeaksSecrets({ generatorMeta: { unifiedCanvas: redactedCanvas } }),
  false,
  'partyPayloadLeaksSecrets returns false after redaction',
);

// Biome scatter bias + Low/Balanced/High budget safety
for (const presetId of ['lite', 'balanced', 'high']) {
  const sc = atlas.buildAtlasSceneScatter({
    doc: docBiomes,
    seed: 'biome-scatter',
    mapScale: 'settlement',
    presetId,
  });
  assert.ok(sc.instances.length <= sc.maxBudget, `${presetId} scatter respects budget`);
}

// ── #1311: Flatten Plateau, Path-Conforming Slope & Seamless Chunk Remeshing ──────────────────────

// Build steep sloped heightfield with one submerged trench at col <= 3 (shore rule check)
let slopeHf = atlas.emptyAtlasHeightfield({ cols: 50, rows: 50, cellSize: 20, waterLevel: 0 });
slopeHf = {
  ...slopeHf,
  heights: slopeHf.heights.map((_, idx) => {
    const col = idx % 50;
    const row = Math.floor(idx / 50);
    if (col <= 2) return -2.5; // submerged ocean border
    return (col - 5) * 0.55 + (row - 10) * 0.12;
  }),
};

// 1) Flatten with plateauRatio = 0.5 locks inner plateau to targetHeight while preserving shore rule
let docFlat = {
  ...doc0,
  heightfield: slopeHf,
  strokes: [
    {
      id: 'road.climb',
      material: 'pflaster',
      width: 18,
      points: [
        [240, 260],
        [440, 380],
        [680, 520],
      ],
    },
  ],
};
const targetFlattenH = atlas.sampleHeightfield(slopeHf, 500, 500);
for (let step = 0; step < 3; step += 1) {
  docFlat = atlas.applyAtlasTerrainSculptDab(docFlat, {
    x: 500,
    y: 500,
    radius: 120,
    strength: 1.0,
    op: 'flatten',
    targetHeight: targetFlattenH,
    plateauRatio: 0.5,
  });
}
const flatSampleCenter = atlas.sampleHeightfield(docFlat.heightfield, 500, 500);
const flatSampleInner = atlas.sampleHeightfield(docFlat.heightfield, 525, 515);
assert.ok(
  Math.abs(flatSampleCenter - targetFlattenH) < 0.15 && Math.abs(flatSampleInner - targetFlattenH) < 0.25,
  `flatten plateau converges to target ${targetFlattenH.toFixed(2)} (center=${flatSampleCenter.toFixed(2)}, inner=${flatSampleInner.toFixed(2)})`,
);
assert.ok(
  docFlat.heightfield.heights[0] < docFlat.heightfield.waterLevel,
  'submerged border cell obeys shore rule',
);

// 2) Path-conforming slope adjustment reduces lateral cross-slope tilt along road & lifts 3D ribbon
const preLeft = atlas.sampleHeightfield(docFlat.heightfield, 440 - 4, 380 + 16);
const preRight = atlas.sampleHeightfield(docFlat.heightfield, 440 + 4, 380 - 16);
const docConformed = atlas.applyAtlasAllRoadsSlopeConform(docFlat, { maxGrade: 0.3, strength: 1 });
const postLeft = atlas.sampleHeightfield(docConformed.heightfield, 440 - 4, 380 + 16);
const postRight = atlas.sampleHeightfield(docConformed.heightfield, 440 + 4, 380 - 16);
const preCrossDiff = Math.abs(preLeft - preRight);
const postCrossDiff = Math.abs(postLeft - postRight);
assert.ok(
  postCrossDiff <= preCrossDiff,
  `path slope conform reduces/preserves lateral roadbed tilt (pre=${preCrossDiff.toFixed(3)}, post=${postCrossDiff.toFixed(3)})`,
);

// Conform via canonical undoable MapEditOperation
const docOpConformed = atlas.applyMapEdit(docFlat, {
  op: 'conform_path_slope',
  points: docFlat.strokes[0].points,
  width: docFlat.strokes[0].width,
  maxGrade: 0.3,
});
assert.notEqual(
  atlas.heightfieldContentFingerprint(docOpConformed.heightfield),
  atlas.heightfieldContentFingerprint(docFlat.heightfield),
  'conform_path_slope updates heightfield fingerprint',
);

// 3D scene road builder conforms road geometry onto sculpted heightfield (not flat y=-0.14!)
const roadPlan = sceneMod.buildAtlasThreeScenePlan(docOpConformed, {
  mapScale: 'settlement',
  look: 'outdoor',
  span: 140,
  presetId: 'high',
  seed: 'road-conform',
  warmWindows: true,
});
const roadBuilder = roadPlan.builders.get('floor-cobble');
assert.ok(roadBuilder && roadBuilder.triangleCount > 0, 'road cobble builder populated');
let maxRoadY = -Infinity;
for (let i = 1; i < roadBuilder.positions.length; i += 3) {
  maxRoadY = Math.max(maxRoadY, roadBuilder.positions[i]);
}
assert.ok(maxRoadY > 3, `conformed 3D road climbs terrain slope (maxRoadY=${maxRoadY.toFixed(2)})`);

// 3) Multi-LOD Chunk Edge Stitching: 0.000 T-junction gap against coarser neighbor
const mockSource = atlas.createAtlasWorldHeightfieldSource({
  rootHeightfield: slopeHf,
  revisionKey: 'stitch-test-v1',
  detailSeed: 777,
});
const l0Desc = {
  chunkId: 'L0:0:0',
  lodLevel: 0,
  gridX: 0,
  gridZ: 0,
  resolution: 16,
  logicalCells: 64,
  boundsWorld: mockSource.worldBounds,
  minY: -14,
  maxY: 40,
  centerX: 490,
  centerZ: 490,
  worldSize: 980,
  isCoarseBase: true,
  distanceToFocus: 0,
  screenSizePx: 800,
};
const halfW = (mockSource.worldBounds.maxX - mockSource.worldBounds.minX) * 0.5;
const halfZ = (mockSource.worldBounds.maxZ - mockSource.worldBounds.minZ) * 0.5;
const l1WestDesc = {
  chunkId: 'L1:0:0',
  lodLevel: 1,
  gridX: 0,
  gridZ: 0,
  resolution: 16,
  logicalCells: 64,
  boundsWorld: {
    minX: mockSource.worldBounds.minX,
    minZ: mockSource.worldBounds.minZ,
    maxX: mockSource.worldBounds.minX + halfW,
    maxZ: mockSource.worldBounds.minZ + halfZ,
  },
  minY: -14,
  maxY: 40,
  centerX: mockSource.worldBounds.minX + halfW * 0.5,
  centerZ: mockSource.worldBounds.minZ + halfZ * 0.5,
  worldSize: halfW,
  isCoarseBase: true,
  distanceToFocus: 0,
  screenSizePx: 500,
};
const stitchFlags = atlas.computeChunkEdgeStitchFlags([l0Desc, l1WestDesc]);
const l1Stitch = stitchFlags.get('L1:0:0');
assert.ok(l1Stitch && l1Stitch.east && l1Stitch.south && !l1Stitch.west && !l1Stitch.north, 'inner borders flagged for stitching');

const rawGrid = atlas.sampleWorldChunkHeightGrid(mockSource, l1WestDesc);
const stitched = atlas.stitchChunkGridBoundaryHeights(rawGrid.heights.slice(), rawGrid.resolution, l1Stitch);
const stStride = rawGrid.resolution + 1;
for (let r = 1; r < rawGrid.resolution; r += 2) {
  const prevY = stitched[(r - 1) * stStride + rawGrid.resolution];
  const nextY = stitched[(r + 1) * stStride + rawGrid.resolution];
  const oddY = stitched[r * stStride + rawGrid.resolution];
  assert.ok(
    Math.abs(oddY - 0.5 * (prevY + nextY)) < 1e-6,
    `east border odd vertex r=${r} lies cleanly on coarse midpoint segment (diff=${Math.abs(oddY - 0.5 * (prevY + nextY))})`,
  );
}

// 4) Incremental Selective Dirty-Bounds Chunk Remeshing on AtlasThreeWorldTerrain
const worldTerrain = new terrainMod.AtlasThreeWorldTerrain(
  () => new THREE.MeshStandardMaterial({ vertexColors: true }),
);
const cam = atlas.createAtlasWorldCameraState({
  focusWorld: { x: 250, y: 250, z: 0 },
  span: 220,
  yawRad: 0.4,
  pitchRad: 0.9,
});
worldTerrain.setSource(mockSource);
const plan1 = worldTerrain.sync({ camera: cam, viewportPx: { width: 1280, height: 800 } });
assert.ok(plan1 && plan1.chunks.length >= 2, 'initial terrain chunks mounted');
const initialStats = worldTerrain.getStats();
const untouchedChunk = plan1.chunks.find(
  (c) => c.lodLevel > 0 && (c.boundsWorld.minX > 520 || c.boundsWorld.minZ > 520),
);
const findMeshGeo = (chunkId) =>
  worldTerrain.rootGroup.children.find((m) => m.userData?.chunkId === chunkId)?.geometry ?? null;
const untouchedGeoBefore = untouchedChunk ? findMeshGeo(untouchedChunk.chunkId) : null;

// Apply localized edit at (180, 180) and pass exact dirtyWorldBounds to setSource
const editedHf = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: slopeHf },
  { x: 180, y: 180, radius: 60, strength: 0.9, biome: 'schnee', seed: 1310 },
).heightfield;
const dirtyBounds = atlas.computeHeightfieldDirtyWorldBounds(slopeHf, editedHf);
assert.ok(dirtyBounds && dirtyBounds.maxX < 350, 'dirty bounds stay localized around edit');
const editedSource = atlas.createAtlasWorldHeightfieldSource({
  rootHeightfield: editedHf,
  revisionKey: 'stitch-test-v2',
  detailSeed: 777,
});
worldTerrain.setSource(editedSource, dirtyBounds);
worldTerrain.sync({ camera: cam, viewportPx: { width: 1280, height: 800 } });
const postStats = worldTerrain.getStats();
assert.ok(
  postStats.dirtyRemeshCount >= 1 && postStats.dirtyRemeshCount < initialStats.chunkCount + 2,
  `selective dirty remesh updated only dirty chunks (dirtyRemeshCount=${postStats.dirtyRemeshCount})`,
);
if (untouchedChunk && untouchedGeoBefore) {
  assert.equal(
    findMeshGeo(untouchedChunk.chunkId),
    untouchedGeoBefore,
    'untouched distant chunk kept existing GPU BufferGeometry without remeshing',
  );
}
worldTerrain.dispose();

// 5) Codex regression #1: repeated path slope conform on already-compliant linear slope is idempotent
const linearHf = atlas.emptyAtlasHeightfield({ cols: 51, rows: 51, cellSize: 20, originX: 0, originZ: 0 });
for (let r = 0; r < linearHf.rows; r += 1) {
  for (let c = 0; c < linearHf.cols; c += 1) {
    linearHf.heights[r * linearHf.cols + c] = 5 + 0.1 * (c * linearHf.cellSize);
  }
}
const linearDoc = {
  ...doc0,
  heightfield: linearHf,
  strokes: [
    {
      id: 'road.linear',
      material: 'pflaster',
      width: 40,
      points: [
        [200, 500],
        [700, 500],
      ],
    },
  ],
};
const linearConf1 = atlas.applyAtlasAllRoadsSlopeConform(linearDoc, { maxGrade: 0.2, strength: 1 });
const linearConf2 = atlas.applyAtlasAllRoadsSlopeConform(linearConf1, { maxGrade: 0.2, strength: 1 });
const h400_1 = atlas.sampleHeightfield(linearConf1.heightfield, 400, 500);
const h400_2 = atlas.sampleHeightfield(linearConf2.heightfield, 400, 500);
assert.ok(
  Math.abs(h400_1 - 45) < 0.05 && Math.abs(h400_2 - h400_1) < 1e-4,
  `already-compliant sloped road has zero progressive shift across repeats (h1=${h400_1}, h2=${h400_2})`,
);

// 6) Codex regression #2: overlay biome compositing preserves underlying root biome across feather threshold
const rootSnowDoc = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: atlas.emptyAtlasHeightfield({ cols: 50, rows: 50, cellSize: 20, originX: 0, originZ: 0 }) },
  { x: 500, y: 500, radius: 260, strength: 1, biome: 'schnee', seed: 1310 },
);
const childForestDoc = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: atlas.emptyAtlasHeightfield({ cols: 32, rows: 32, cellSize: 10, originX: 0, originZ: 0 }) },
  { x: 160, y: 160, radius: 140, strength: 0.15, biome: 'wald', seed: 1310 },
);
const compositeSource = atlas.createAtlasWorldHeightfieldSource({
  rootHeightfield: rootSnowDoc.heightfield,
  overlays: [
    {
      id: 'child-overlay',
      heightfield: childForestDoc.heightfield,
      worldBounds: { minX: 400, minZ: 400, maxX: 600, maxZ: 600 },
      elevationScale: 1,
    },
  ],
  revisionKey: 'composite-test',
  detailSeed: 1310,
});
const faintFeatherSample = atlas.sampleWorldBiomeBlend(compositeSource, 405, 500);
assert.ok(
  faintFeatherSample && faintFeatherSample.weight > 0.7 && faintFeatherSample.dominantBiome === 'schnee',
  `feather edge composites faint forest over full root snow without dropping weight (weight=${faintFeatherSample?.weight}, dom=${faintFeatherSample?.dominantBiome})`,
);

// 7) Codex regression #3 (PRRT_kwDOStABwc7AWbdm): painting biome onto map without doc.heightfield preserves procedural relief
const noHfOutdoorDoc = {
  ...atlas.emptyUnifiedCanvasDoc(false),
  heightfield: null,
  rooms: [
    { id: 'r.land', x: 80, y: 80, w: 840, h: 840, material: 'gras' },
    { id: 'r.peaks', x: 340, y: 340, w: 320, h: 320, material: 'stein' },
  ],
};
const planBeforeBiome = sceneMod.buildAtlasThreeScenePlan(noHfOutdoorDoc, {
  mapScale: 'world',
  look: 'outdoor',
  span: 650,
  presetId: 'high',
  seed: 'relief-biome-test',
  warmWindows: true,
});
const maxYBeforeBiome = (() => {
  const pos = planBeforeBiome.terrain.getAttribute('position');
  let m = -Infinity;
  for (let i = 0; i < pos.count; i += 1) m = Math.max(m, pos.getY(i));
  return m;
})();
assert.ok(maxYBeforeBiome > 8, `procedural relief has elevated peaks before biome paint (maxY=${maxYBeforeBiome})`);

const paintedReliefDoc = atlas.applyAtlasBiomeMaskBrush(noHfOutdoorDoc, {
  x: 220,
  y: 220,
  radius: 140,
  strength: 1,
  biome: 'schnee',
  seed: 1310,
});
assert.equal(paintedReliefDoc.heightfield?.biomeOnly, true, 'lazy biome heightfield marked biomeOnly=true');
assert.equal(
  atlas.parseAtlasHeightfield(atlas.serializeAtlasHeightfield(paintedReliefDoc.heightfield))?.biomeOnly,
  true,
  'biomeOnly survives serialize + parse roundtrip',
);
const planAfterBiome = sceneMod.buildAtlasThreeScenePlan(paintedReliefDoc, {
  mapScale: 'world',
  look: 'outdoor',
  span: 650,
  presetId: 'high',
  seed: 'relief-biome-test',
  warmWindows: true,
});
const maxYAfterBiome = (() => {
  const pos = planAfterBiome.terrain.getAttribute('position');
  let m = -Infinity;
  for (let i = 0; i < pos.count; i += 1) m = Math.max(m, pos.getY(i));
  return m;
})();
assert.ok(
  Math.abs(maxYAfterBiome - maxYBeforeBiome) < 1e-4,
  `procedural relief elevation is preserved verbatim after biome paint (before=${maxYBeforeBiome}, after=${maxYAfterBiome})`,
);
const findVertexColorNear = (geo, tx, tz) => {
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  let bestD = Infinity;
  let rgb = [0, 0, 0];
  for (let i = 0; i < pos.count; i += 1) {
    const d = Math.hypot(pos.getX(i) - tx, pos.getZ(i) - tz);
    if (d < bestD) {
      bestD = d;
      rgb = [col.getX(i), col.getY(i), col.getZ(i)];
    }
  }
  return rgb;
};
const preLowlandRgb = findVertexColorNear(planBeforeBiome.terrain, 220, 220);
const postLowlandRgb = findVertexColorNear(planAfterBiome.terrain, 220, 220);
assert.ok(
  postLowlandRgb[2] > preLowlandRgb[2] + 0.15,
  `painted snow biome shifts terrain vertex color while keeping relief (preB=${preLowlandRgb[2].toFixed(3)}, postB=${postLowlandRgb[2].toFixed(3)})`,
);
const sculptedAfterBiome = atlas.applyAtlasTerrainSculptDab(paintedReliefDoc, {
  x: 500,
  y: 500,
  radius: 80,
  strength: 4,
  op: 'raise',
});
assert.equal(sculptedAfterBiome.heightfield?.biomeOnly, undefined, 'sculpting elevation clears biomeOnly flag');

// 8) Codex regression #4 (PRRT_kwDOStABwc7AWbdn): changing biomeSeed invalidates full heightfield bounds
const hfSeed42 = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: slopeHf },
  { x: 180, y: 180, radius: 60, strength: 0.9, biome: 'wald', seed: 42 },
).heightfield;
const hfSeed43 = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: hfSeed42 },
  { x: 180, y: 180, radius: 60, strength: 0.9, biome: 'schnee', seed: 43 },
).heightfield;
const seedDirtyBounds = atlas.computeHeightfieldDirtyWorldBounds(hfSeed42, hfSeed43);
assert.ok(
  seedDirtyBounds &&
    seedDirtyBounds.minX <= 0 &&
    seedDirtyBounds.minZ <= 0 &&
    seedDirtyBounds.maxX >= 900 &&
    seedDirtyBounds.maxZ >= 900,
  `biomeSeed change triggers full-field dirty invalidation (bounds=${JSON.stringify(seedDirtyBounds)})`,
);

// 9) Codex regression #5 (PRRT_kwDOStABwc7AWm89): adjacent chunk normal-sampling footprint is included in dirty IDs
const adjDirtyIds = atlas.computeDirtyTerrainChunkIds(
  [
    { chunkId: 'L1:0:0', resolution: 32, boundsWorld: { minX: 0, minZ: 0, maxX: 1270, maxZ: 1270 } },
    { chunkId: 'L1:2:0', resolution: 32, boundsWorld: { minX: 1905, minZ: 0, maxX: 2540, maxZ: 1270 } },
  ],
  { minX: 1280, minZ: 600, maxX: 1320, maxZ: 680 },
  0.5,
);
assert.deepEqual(adjDirtyIds, ['L1:0:0'], 'dirty check expands per chunk by its 1-step normal sampling footprint');

// 10) Codex regression #6 (PRRT_kwDOStABwc7AWm8_): upper-floor strokes are excluded from terrain road grading
const upperFloorStroke = {
  id: 'road.upstairs',
  material: 'pflaster',
  width: 24,
  floorLevel: 1,
  points: [
    [240, 260],
    [680, 520],
  ],
};
assert.equal(atlas.isAtlasConformableRoadStroke(upperFloorStroke), false, 'floorLevel !== 0 stroke is not terrain-conformable');
const upperDocBefore = { ...doc0, heightfield: slopeHf, strokes: [upperFloorStroke] };
const upperDocAfter = atlas.applyAtlasAllRoadsSlopeConform(upperDocBefore);
assert.equal(upperDocAfter, upperDocBefore, 'applyAtlasAllRoadsSlopeConform leaves terrain untouched for upstairs strokes');

// 11) Codex regression #7 (PRRT_kwDOStABwc7AWu0N): indoor room floors (including upper slabs) survive biome paint
const indoorDoc = {
  ...atlas.emptyUnifiedCanvasDoc(false),
  heightfield: null,
  rooms: [
    { id: 'r.taproom', x: 200, y: 200, w: 300, h: 300, material: 'holz', floorLevel: 0 },
    { id: 'r.gallery', x: 240, y: 240, w: 200, h: 160, material: 'holz', floorLevel: 1 },
  ],
};
const indoorPainted = atlas.applyMapEdit(indoorDoc, {
  op: 'paint_biome_mask',
  brush: { x: 320, y: 320, radius: 90, strength: 0.9, biome: 'sumpf', seed: 1310 },
});
const indoorPlan = sceneMod.buildAtlasThreeScenePlan(indoorPainted, {
  mapScale: 'interior',
  look: 'indoor',
  span: 420,
  presetId: 'high',
  seed: 'indoor-biome-test',
  warmWindows: true,
});
assert.equal(indoorPlan.terrain, null, 'indoor biomeOnly paint creates zero flat outdoor terrain plate');
const indoorWoodTris = indoorPlan.builders.get('floor-wood')?.triangleCount ?? 0;
assert.ok(indoorWoodTris >= 4, `indoor wood floors + upper slab preserved after biome paint (tris=${indoorWoodTris})`);
const upperSlabTris = indoorPlan.builders.get('wood-dark')?.triangleCount ?? 0;
assert.ok(upperSlabTris >= 2, `indoor upper-floor slab preserved after biome paint (slabTris=${upperSlabTris})`);

// 12) Codex regression #8 (PRRT_kwDOStABwc7AWu0P): ensure_heightfield resamples biome mask across grid dimensions
const painted50 = atlas.applyMapEdit(
  { ...atlas.emptyUnifiedCanvasDoc(false), heightfield: null },
  { op: 'paint_biome_mask', brush: { x: 420, y: 420, radius: 120, strength: 1, biome: 'wald', seed: 99 } },
);
const hf81 = atlas.emptyAtlasHeightfield({ cols: 81, rows: 81, cellSize: 12.5, originX: 0, originZ: 0 });
const upgraded = atlas.applyMapEdit(painted50, { op: 'ensure_heightfield', heightfield: hf81 });
assert.equal(upgraded.heightfield?.biomeMask?.length, 81 * 81, 'biomeMask resampled to target 81x81 grid');
assert.equal(upgraded.heightfield?.biomeWeights?.length, 81 * 81, 'biomeWeights resampled to target 81x81 grid');
assert.equal(upgraded.heightfield?.biomeOnly, undefined, 'ensure_heightfield transitions out of biomeOnly');
assert.ok(
  atlas.parseAtlasHeightfield(atlas.serializeAtlasHeightfield(upgraded.heightfield)) !== null,
  'resampled 81x81 heightfield roundtrips through parseAtlasHeightfield cleanly',
);
const resampledCenter = atlas.sampleAtlasBiomeBlend(upgraded.heightfield, 420, 420, 99);
assert.ok(
  resampledCenter && resampledCenter.dominantBiome === 'wald' && resampledCenter.weight > 0.5,
  `resampled biome blend preserved at (420,420) (dom=${resampledCenter?.dominantBiome}, w=${resampledCenter?.weight})`,
);

// 13) Codex regression #9 (PRRT_kwDOStABwc7AW2mz): heightfield frame shift returns union bounds & remeshes L0:0:0
const shiftedHf = atlas.emptyAtlasHeightfield({ cols: 51, rows: 51, cellSize: 20, originX: 5000, originZ: 0 });
const unionShiftBounds = atlas.computeHeightfieldDirtyWorldBounds(slopeHf, shiftedHf);
assert.ok(
  unionShiftBounds && unionShiftBounds.minX <= 0 && unionShiftBounds.maxX >= 6000,
  `frame origin shift returns union of old and new bounds (bounds=${JSON.stringify(unionShiftBounds)})`,
);
const shiftTerrain = new terrainMod.AtlasThreeWorldTerrain(
  () => new THREE.MeshStandardMaterial({ vertexColors: true }),
);
const originCam = atlas.createAtlasWorldCameraState({
  focusWorld: { x: 500, y: 500, z: 0 },
  span: 900,
  yawRad: 0.4,
  pitchRad: 0.9,
});
shiftTerrain.setSource(
  atlas.createAtlasWorldHeightfieldSource({ rootHeightfield: slopeHf, revisionKey: 'shift-1', detailSeed: 1 }),
);
shiftTerrain.sync({ camera: originCam, viewportPx: { width: 1280, height: 800 } });
shiftTerrain.setSource(
  atlas.createAtlasWorldHeightfieldSource({ rootHeightfield: shiftedHf, revisionKey: 'shift-2', detailSeed: 1 }),
  unionShiftBounds,
);
const movedCam = atlas.createAtlasWorldCameraState({
  focusWorld: { x: 5500, y: 500, z: 0 },
  span: 900,
  yawRad: 0.4,
  pitchRad: 0.9,
});
shiftTerrain.sync({ camera: movedCam, viewportPx: { width: 1280, height: 800 } });
const l0MeshAfterShift = shiftTerrain.rootGroup.children.find((m) => m.userData?.chunkId === 'L0:0:0');
const boxAfterShift = new THREE.Box3().setFromObject(l0MeshAfterShift);
assert.ok(boxAfterShift.min.x >= 4900, `L0:0:0 remeshed to new originX=5000 (minX=${boxAfterShift.min.x})`);
shiftTerrain.dispose();

// 14) Codex regression #10 (PRRT_kwDOStABwc7AW2mt): painting biome on shared world/continent copy does not double elevation
const sharedHeights = Array.from({ length: 51 * 51 }, () => 30);
const baseWorldHf = atlas.emptyAtlasHeightfield({ cols: 51, rows: 51, cellSize: 20, originX: 0, originZ: 0, heights: sharedHeights });
const paintedRootHf = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: baseWorldHf },
  { x: 500, y: 500, radius: 140, strength: 1, biome: 'wald', seed: 1310 },
).heightfield;
const dummyMat = () => new THREE.MeshStandardMaterial({ vertexColors: true });
const graph = new multimapMod.AtlasThreeMultiMapGraph(dummyMat, dummyMat());
const identityWt = { centerX: 500, centerY: 500, scaleX: 1, scaleY: 1, rotationRad: 0 };
const scenePlanMock = {
  rootMapId: 'map:world',
  entries: [
    {
      mapId: 'map:world',
      depth: 1,
      detailWeight: 1,
      worldTransform: identityWt,
      worldAabb: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      cutoutRectsLocal: [],
    },
    {
      mapId: 'map:continent',
      depth: 2,
      detailWeight: 1,
      worldTransform: identityWt,
      worldAabb: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      cutoutRectsLocal: [],
    },
  ],
};
const rootMapDoc = { ...doc0, heightfield: paintedRootHf };
const continentMapDoc = { ...doc0, heightfield: baseWorldHf };
const mockSources = new Map([
  ['map:world', { mapId: 'map:world', mapScale: 'world', look: 'outdoor', doc: rootMapDoc, bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } }],
  ['map:continent', { mapId: 'map:continent', mapScale: 'world', look: 'outdoor', doc: continentMapDoc, bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } }],
]);
graph.sync({
  scenePlan: scenePlanMock,
  sources: mockSources,
  camera: originCam,
  viewportPx: { width: 1280, height: 800 },
  presetId: 'high',
  warmWindows: true,
  dtSec: 0.016,
  focusState: null,
});
const elevAfterRootBiome = graph.worldTerrain.sampleElevation(500, 500);
assert.ok(
  Math.abs(elevAfterRootBiome - 30) < 1.5,
  `painting root biome with unmodified continent copy does not double relief (elev=${elevAfterRootBiome.toFixed(2)})`,
);
// Also paint continent child copy with a different biome — still zero doubled elevation!
const paintedContinentDoc = atlas.applyAtlasBiomeMaskBrush(
  { ...doc0, heightfield: baseWorldHf },
  { x: 500, y: 500, radius: 120, strength: 1, biome: 'schnee', seed: 1311 },
);
mockSources.set('map:continent', { mapId: 'map:continent', mapScale: 'world', look: 'outdoor', doc: paintedContinentDoc, bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } });
graph.sync({
  scenePlan: scenePlanMock,
  sources: mockSources,
  camera: originCam,
  viewportPx: { width: 1280, height: 800 },
  presetId: 'high',
  warmWindows: true,
  dtSec: 0.016,
  focusState: null,
});
const elevAfterChildBiome = graph.worldTerrain.sampleElevation(500, 500);
assert.ok(
  Math.abs(elevAfterChildBiome - 30) < 1.5,
  `painting continent child copy does not double relief (elev=${elevAfterChildBiome.toFixed(2)})`,
);
graph.dispose();

// 15) Codex regression #11 (PRRT_kwDOStABwc7AW_ID): missing or biomeOnly heightfields cannot silently zero-grade roads
const groundRoadStroke = {
  id: 'road.village',
  material: 'pflaster',
  width: 24,
  points: [
    [220, 220],
    [760, 760],
  ],
};
const noHfDoc = { ...atlas.emptyUnifiedCanvasDoc(false), heightfield: null, strokes: [groundRoadStroke] };
assert.equal(atlas.canConformRoadsToHeightfield(noHfDoc), false, 'conform action disabled without authored heightfield');
assert.equal(atlas.applyAtlasAllRoadsSlopeConform(noHfDoc), noHfDoc, 'bulk conform skips doc without heightfield');
const biomeOnlyWithRoad = { ...paintedReliefDoc, strokes: [groundRoadStroke] };
assert.equal(atlas.canConformRoadsToHeightfield(biomeOnlyWithRoad), false, 'conform action disabled for biomeOnly heightfield');
assert.equal(atlas.applyAtlasAllRoadsSlopeConform(biomeOnlyWithRoad), biomeOnlyWithRoad, 'bulk conform skips biomeOnly heightfield');
const authoredWithRoad = { ...doc0, heightfield: slopeHf, strokes: [groundRoadStroke] };
assert.equal(atlas.canConformRoadsToHeightfield(authoredWithRoad), true, 'conform action enabled when authored heightfield + ground road exist');

console.log('✓ atlas-terrain-biome-sculpt.self-test: PASS (#1310 biome masks + #1311 flatten/slope/chunk stitching)');
