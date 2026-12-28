import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'node_modules/.cache/terra-cona-s1-selftest');
fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const esbuild = path.join(ROOT, 'node_modules/.bin/esbuild');

// 1. Bundle pure domain modules (verifies zero React / Three / Host imports)
const entryDomain = path.join(OUT_DIR, 'domain-entry.ts');
fs.writeFileSync(
  entryDomain,
  `
export {
  emptyAtlasHeightfield,
  parseAtlasHeightfield,
  serializeAtlasHeightfield,
  sampleHeightfield,
  applyHeightBrush,
  heightfieldContentFingerprint,
} from ${JSON.stringify(path.join(ROOT, 'src/domains/world/atlas/atlas-heightfield.ts'))};
export {
  applyAtlasTerrainSculptDab,
  applyAtlasBiomeMaskBrush,
} from ${JSON.stringify(path.join(ROOT, 'src/domains/world/atlas/atlas-biome-brush.ts'))};
export {
  applyMapEdit,
} from ${JSON.stringify(path.join(ROOT, 'src/domains/world/atlas/map-edit-ops.ts'))};
export {
  emptyUnifiedCanvasDoc,
} from ${JSON.stringify(path.join(ROOT, 'src/domains/world/atlas/unified-canvas-doc.ts'))};
export {
  sampleWorldHeight,
  sampleWorldBiomeBlend,
  terrainChunkIsFullySubmerged,
} from ${JSON.stringify(path.join(ROOT, 'src/domains/world/atlas/atlas-world-terrain-chunks.ts'))};
export {
  TERRA_CONA_WORLD_BOUNDS,
  TERRA_CONA_WORLD_SPAN_EXTENT,
  TERRA_CONA_DEFAULT_OCEAN_ELEVATION,
  TERRA_CONA_RELIEF_GRID_SIZE,
  TERRA_CONA_REALMS,
  emptyTerraConaDeltaHeightfield,
  sampleTerraConaBaseElevation,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaCombinedElevation,
  buildTerraConaWorldHeightfieldSource,
  findNearestTerraConaDryLand,
  isTerraConaLand,
  buildTerraConaCityBlueprint,
} from ${JSON.stringify(path.join(ROOT, 'src/domains/world/terra-cona/index.ts'))};
`,
);

const bundleOut = path.join(OUT_DIR, 'domain.cjs');
execFileSync(
  esbuild,
  [
    entryDomain,
    '--bundle',
    '--platform=node',
    '--format=cjs',
    `--outfile=${bundleOut}`,
    '--log-level=error',
  ],
  { stdio: 'inherit' },
);

const mod = await import(bundleOut);

// 2. Verify expanded 4450x4450 world bounds & 1550x1550 scaled relief dynamic range
assert.deepEqual(mod.TERRA_CONA_WORLD_BOUNDS, {
  minX: -1450,
  minZ: -1450,
  maxX: 3000,
  maxZ: 3000,
});
assert.equal(mod.TERRA_CONA_WORLD_SPAN_EXTENT, 4450);
assert.equal(mod.TERRA_CONA_DEFAULT_OCEAN_ELEVATION, -10);

let maxPeak = -Infinity;
let minFloor = Infinity;
for (let x = 0; x <= 1550; x += 18) {
  for (let z = 0; z <= 1550; z += 18) {
    const h = mod.sampleTerraConaBaseElevation(x, z);
    if (h > maxPeak) maxPeak = h;
    if (h < minFloor) minFloor = h;
  }
}
assert.ok(maxPeak >= 38, `Expected dramatic 3D mountain peaks >= 38 WU, got ${maxPeak}`);
assert.ok(minFloor <= -9.5, `Expected deep ocean floor <= -9.5 WU, got ${minFloor}`);

// Open ocean far outside original continent should stay submerged
assert.ok(
  mod.sampleTerraConaBaseElevation(-500, 480) <= -9.5,
  'Expanded west ocean must start submerged',
);
assert.ok(
  mod.sampleTerraConaBaseElevation(2200, 775) <= -9.5,
  'Expanded east ocean must start submerged',
);

// 3. Delta heightfield round-trip / parse / fingerprint
const emptyDelta = mod.emptyTerraConaDeltaHeightfield();
assert.equal(emptyDelta.deltaMode, true);
assert.equal(emptyDelta.originX, -1450);
assert.equal(emptyDelta.originZ, -1450);
assert.equal(emptyDelta.cols, 128);
assert.equal(emptyDelta.rows, 128);

const serializedEmpty = mod.serializeAtlasHeightfield(emptyDelta);
const parsedEmpty = mod.parseAtlasHeightfield(serializedEmpty);
assert.ok(parsedEmpty, 'parseAtlasHeightfield must succeed for deltaMode');
assert.equal(parsedEmpty.deltaMode, true);

// 4. Live sculpt: raise a brand new island out of deep west ocean (-350, 480)
let doc = mod.emptyUnifiedCanvasDoc(false);
const baseOceanAtIsland = mod.sampleTerraConaBaseElevation(-350, 480);
assert.ok(baseOceanAtIsland < -5, `Expected ocean before sculpt, got ${baseOceanAtIsland}`);

for (let i = 0; i < 6; i += 1) {
  doc = mod.applyAtlasTerrainSculptDab(doc, {
    x: -350,
    y: 480,
    radius: 180,
    strength: 8,
    op: 'raise',
    defaultHeightfield: mod.emptyTerraConaDeltaHeightfield(),
    baseElevationSampler: mod.sampleTerraConaBaseElevation,
  });
}

assert.ok(doc.heightfield?.deltaMode, 'Sculpted Terra Cona heightfield must stay deltaMode');
const raisedElev = mod.sampleTerraConaCombinedElevation(doc.heightfield, -350, 480);
assert.ok(raisedElev > 5, `Expected raised ocean island > +5 WU, got ${raisedElev}`);

// Verify chunk is NO LONGER submerged after raising island
const srcAfterRaise = mod.buildTerraConaWorldHeightfieldSource(doc.heightfield);
assert.equal(
  mod.terrainChunkIsFullySubmerged(srcAfterRaise, {
    boundsWorld: { minX: -550, minZ: 280, maxX: -150, maxZ: 680 },
    lodLevel: 2,
    isCoarseBase: false,
  }),
  false,
  'Chunk containing newly raised ocean island must NOT be culled as submerged',
);
assert.ok(
  Math.abs(mod.sampleWorldHeight(srcAfterRaise, -350, 480, { includeMicroDetail: false }) - raisedElev) < 0.05,
  'sampleWorldHeight (without micro-detail) must match baseRelief + user delta',
);

// Verify lower / smooth / flatten operate against combined elevation
const beforeLower = mod.sampleTerraConaCombinedElevation(doc.heightfield, -350, 480);
const loweredDoc = mod.applyAtlasTerrainSculptDab(doc, {
  x: -350,
  y: 480,
  radius: 140,
  strength: 6,
  op: 'lower',
  defaultHeightfield: mod.emptyTerraConaDeltaHeightfield(),
  baseElevationSampler: mod.sampleTerraConaBaseElevation,
});
assert.ok(
  mod.sampleTerraConaCombinedElevation(loweredDoc.heightfield, -350, 480) < beforeLower - 1,
  'lower brush must decrease combined elevation',
);

const flattenedDoc = mod.applyAtlasTerrainSculptDab(doc, {
  x: -350,
  y: 480,
  radius: 160,
  strength: 10,
  op: 'flatten',
  targetHeight: 12,
  plateauRatio: 0.7,
  defaultHeightfield: mod.emptyTerraConaDeltaHeightfield(),
  baseElevationSampler: mod.sampleTerraConaBaseElevation,
});
const flatH = mod.sampleTerraConaCombinedElevation(flattenedDoc.heightfield, -350, 480);
assert.ok(Math.abs(flatH - 12) < 2.0, `flatten must drive combined elevation toward 12, got ${flatH}`);

const smoothedDoc = mod.applyAtlasTerrainSculptDab(doc, {
  x: -350,
  y: 480,
  radius: 160,
  strength: 6,
  op: 'smooth',
  defaultHeightfield: mod.emptyTerraConaDeltaHeightfield(),
  baseElevationSampler: mod.sampleTerraConaBaseElevation,
});
assert.ok(
  mod.heightfieldContentFingerprint(smoothedDoc.heightfield) !==
    mod.heightfieldContentFingerprint(doc.heightfield),
  'smooth brush must alter delta heightfield fingerprint',
);

// Verify JSON payload stays compact (<< 1 MB UNIFIED_CANVAS_MAX_BYTES)
const hfJsonBytes = Buffer.byteLength(JSON.stringify(mod.serializeAtlasHeightfield(doc.heightfield)), 'utf8');
assert.ok(
  hfJsonBytes < 400_000,
  `Expected compact delta heightfield payload < 400 KB, got ${hfJsonBytes} bytes`,
);

// 5. Verify biome mask painting does NOT flatten relief & blends visibly
const biomeOnlyDoc = mod.applyMapEdit(mod.emptyUnifiedCanvasDoc(false), {
  op: 'paint_biome_mask',
  brush: {
    x: 500,
    y: 500,
    radius: 220,
    strength: 1.0,
    biome: 'sand',
    defaultHeightfield: mod.emptyTerraConaDeltaHeightfield(),
  },
});
assert.equal(biomeOnlyDoc.heightfield.deltaMode, true);
assert.equal(
  mod.sampleHeightfield(biomeOnlyDoc.heightfield, 500, 500),
  0,
  'Biome painting must keep height delta at 0 (no flattening)',
);
const biomeSrc = mod.buildTerraConaWorldHeightfieldSource(biomeOnlyDoc.heightfield);
const blended = mod.sampleWorldBiomeBlend(biomeSrc, 500, 500);
assert.ok(blended && blended.weight > 0.5 && blended.dominantBiome === 'sand', 'Painted sand biome must dominate blend');

// 5b. Verify legacy non-deltaMode [0..1000] heightfield auto-upgrades to deltaMode when sculpting on Terra Cona
const legacyHf = mod.emptyAtlasHeightfield({
  originX: 0,
  originZ: 0,
  cols: 50,
  rows: 50,
  cellSize: 20,
  waterLevel: 0,
});
let legacyDoc = { ...mod.emptyUnifiedCanvasDoc(false), heightfield: legacyHf };
for (let i = 0; i < 6; i += 1) {
  legacyDoc = mod.applyAtlasTerrainSculptDab(legacyDoc, {
    x: -350,
    y: 480,
    radius: 200,
    strength: 8,
    op: 'raise',
    defaultHeightfield: mod.emptyTerraConaDeltaHeightfield(),
    baseElevationSampler: mod.sampleTerraConaBaseElevation,
  });
}
assert.equal(legacyDoc.heightfield.deltaMode, true, 'Legacy heightfield must auto-upgrade to deltaMode');
assert.equal(legacyDoc.heightfield.originX, -1450, 'Upgraded heightfield must cover expanded world');
assert.ok(
  mod.sampleTerraConaCombinedElevation(legacyDoc.heightfield, -350, 480) > 5,
  'Sculpting over legacy heightfield must raise ocean island > +5 WU',
);

// 6. Verify all 23 capitals anchor cleanly on dry land + all 7 stylized tree species exist
assert.equal(mod.TERRA_CONA_REALMS.length, 23);
const seenTrees = new Set();
for (const realm of mod.TERRA_CONA_REALMS) {
  const anchor = mod.findNearestTerraConaDryLand(realm.capitalX, realm.capitalY, 75, 0.25, 0);
  assert.ok(
    mod.isTerraConaLand(anchor.x, anchor.z, 0.25, 0),
    `Capital ${realm.capital} dry-land anchor (${anchor.x}, ${anchor.z}) must be above water`,
  );
  const bp = mod.buildTerraConaCityBlueprint({
    capital: realm.capital,
    radius: Math.max(20, realm.cityRadiusWu * 0.88),
    maxInstances: 72,
    skipWorldLandCheck: false,
  });
  assert.ok(bp && bp.instances.length > 0, `Blueprint missing for ${realm.capital}`);
  for (const t of bp.trees) seenTrees.add(t.kind);
}
for (const kind of ['broadleaf', 'autumn', 'pine', 'palm', 'cherry', 'cypress', 'volcanic']) {
  assert.ok(seenTrees.has(kind), `Expected stylized tree kind "${kind}" across 23 realms`);
}
assert.ok(!seenTrees.has('oak'), 'Legacy tree kind "oak" must not appear in Terra Cona blueprints');

// 7. Static hygiene: no escape hatches or forbidden imports in modified Slice 1 files
const checkedFiles = [
  'src/domains/world/atlas/atlas-heightfield.ts',
  'src/domains/world/atlas/atlas-biome-brush.ts',
  'src/domains/world/atlas/atlas-world-terrain-chunks.ts',
  'src/domains/world/terra-cona/terra-cona-metropolis.ts',
  'src/domains/world/terra-cona/terra-cona-world-pois.ts',
  'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts',
  'src/infrastructure/world/atlas-three/atlas-three-multimap.ts',
  'src/infrastructure/world/atlas-three/atlas-three-runtime.ts',
  'src/infrastructure/world/atlas-three/atlas-three-camera.ts',
];
for (const rel of checkedFiles) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert.ok(!/\bas\s+any\b/.test(text), `Forbidden "as any" in ${rel}`);
  assert.ok(!/@ts-ignore|@ts-expect-error/.test(text), `Forbidden TS suppression in ${rel}`);
  assert.ok(!/lucide-react/.test(text), `Forbidden lucide-react import in ${rel}`);
}

console.log(
  JSON.stringify({
    ok: true,
    maxPeak: Number(maxPeak.toFixed(2)),
    minFloor: Number(minFloor.toFixed(2)),
    raisedIslandElev: Number(raisedElev.toFixed(2)),
    hfJsonBytes,
    treeKinds: [...seenTrees].sort(),
  }),
);
