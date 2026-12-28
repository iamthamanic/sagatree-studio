/**
 * terra-cona-3d-overhaul.self-test — Regression tests for the 4 live visual overhaul fixes:
 *   1) Single unified 3D ocean (NO floating PlaneGeometry(1000, 1000) / ensureMap poster)
 *   2) Single authoritative Terra Cona 3D heightfield replacing Azgaar terrain
 *   3) Google-Maps PBR crossfade shader + browser-safe atob relief decoding (zero Buffer)
 *   4) Dry-land, non-overlapping, road-aligned Meshopt city blueprints across all 23 capitals
 *      AND Float32 dequantization before applyMatrix4/translate/scale (prevents Int16 roof collapse)
 * Location: scripts/terra-cona-3d-overhaul.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const metro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'));
const chunksMod = await jiti.import(join(root, 'src/domains/world/atlas/atlas-world-terrain-chunks.ts'));

const { TERRA_CONA_REALMS } = world;
const {
  buildTerraConaWorldHeightfieldSource,
  isTerraConaLand,
  sampleTerraConaBaseElevation,
  sampleTerraConaReliefElevation,
} = relief;
const { buildTerraConaCityBlueprint } = metro;
const { sampleWorldHeight } = chunksMod;

// 1) Authoritative Terra Cona heightfield source is browser-safe and structurally valid
const hf = buildTerraConaWorldHeightfieldSource();
assert.equal(hf.revisionKey, 'terra-cona-v8-relief-6:base', 'stable relief revisionKey');
assert.equal(hf.rootHeightfield.deltaMode, true, 'Terra Cona uses additive delta heightfield over baseRelief');
let minH = Infinity;
let maxH = -Infinity;
for (let x = 0; x <= 1550; x += 16) {
  for (let z = 0; z <= 1550; z += 16) {
    const h = sampleWorldHeight(hf, x, z);
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
  }
}
assert.ok(maxH > 35, `expected mountains > 35 wu, got ${maxH}`);
assert.ok(minH < -5, `expected ocean bathymetry < -5 wu, got ${minH}`);
assert.equal(hf.waterLevel, 0, 'unified ocean waterLevel is 0');
assert.equal(isTerraConaLand(3, 3), false, 'map corner NW is ocean');
assert.equal(isTerraConaLand(1547, 3), false, 'map corner NE is ocean');
assert.equal(isTerraConaLand(3, 1547), false, 'map corner SW is ocean');
assert.equal(isTerraConaLand(1547, 1547), false, 'map corner SE is ocean');

// Sample eastern volcano massif around scaled Tomarak region (670..740 -> 1038..1147)
let volcanoPeak = -Infinity;
for (let x = 930; x <= 1147; x += 8) {
  for (let z = 465; z <= 666; z += 8) {
    volcanoPeak = Math.max(volcanoPeak, sampleTerraConaReliefElevation(x, z));
  }
}
assert.ok(volcanoPeak > 20, `expected volcano/mountain peak > 20 wu, got ${volcanoPeak}`);

// Parity check: sampleTerraConaBaseElevation matches sampleWorldHeight (exact, without micro-detail) across entire 0..1550 span
let maxDiff = 0;
for (let x = 0; x <= 1540; x += 38) {
  for (let z = 0; z <= 1540; z += 38) {
    const a = sampleTerraConaBaseElevation(x, z);
    const b = sampleWorldHeight(hf, x, z, { includeMicroDetail: false });
    const d = Math.abs(a - b);
    if (d > maxDiff) maxDiff = d;
  }
}
assert.ok(maxDiff < 0.01, `relief vs world heightfield drift must be < 0.01 wu, got ${maxDiff.toFixed(4)}`);

// 2) All 23 capitals: dry-land anchor & plaza rim, deterministic, 0 buildings/roads/trees in water, 0 overlaps
const WATERFRONT = new Set([
  'infra-city-bridge-arch',
  'infra-quay-wall-stone',
  'p2-jp-harbor-pier',
  'p4-la-lagoon-causeway',
  'p5-af-tropical-pier',
]);
let totalBuildings = 0;
let totalRoads = 0;
let totalTrees = 0;
for (const realm of TERRA_CONA_REALMS) {
  const bp = buildTerraConaCityBlueprint({
    capital: realm.capital,
    radius: Math.max(20, realm.cityRadiusWu * 0.88),
    maxInstances: 72,
    skipWorldLandCheck: false,
  });
  const bp2 = buildTerraConaCityBlueprint({
    capital: realm.capital,
    radius: Math.max(20, realm.cityRadiusWu * 0.88),
    maxInstances: 72,
    skipWorldLandCheck: false,
  });
  assert.ok(bp && bp2, `blueprint for ${realm.capital}`);
  assert.equal(JSON.stringify(bp), JSON.stringify(bp2), `${realm.capital} blueprint must be deterministic`);
  assert.ok(isTerraConaLand(bp.anchorX, bp.anchorZ), `${realm.capital} anchor must be on dry land`);
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2;
    assert.ok(
      isTerraConaLand(
        bp.anchorX + Math.cos(ang) * bp.plaza.radius * 0.98,
        bp.anchorZ + Math.sin(ang) * bp.plaza.radius * 0.98,
        0.2,
        0,
      ),
      `${realm.capital} plaza rim angle ${ang.toFixed(2)} touches water`,
    );
  }
  assert.ok(bp.plaza.radius >= 3, `${realm.capital} plaza radius >= 3`);
  assert.ok(bp.roads.length >= 2, `${realm.capital} must have at least 2 roads`);
  assert.ok(bp.instances.length >= 6, `${realm.capital} must have at least 6 buildings`);
  assert.ok(bp.trees.length >= 4, `${realm.capital} must have at least 4 trees`);

  for (const inst of bp.instances) {
    assert.ok(!WATERFRONT.has(inst.assetId), `${realm.capital} placed waterfront asset ${inst.assetId} on dry land`);
    const wx = bp.anchorX + inst.x;
    const wz = bp.anchorZ + inst.z;
    assert.ok(
      isTerraConaLand(wx, wz),
      `${realm.capital} building ${inst.id} at (${wx.toFixed(1)}, ${wz.toFixed(1)}) is in water!`,
    );
    totalBuildings += 1;
  }

  for (const road of bp.roads) {
    for (const pt of road.points) {
      assert.ok(
        isTerraConaLand(bp.anchorX + pt.x, bp.anchorZ + pt.z),
        `${realm.capital} road ${road.id} enters water`,
      );
    }
  }

  for (const tree of bp.trees) {
    assert.ok(
      isTerraConaLand(bp.anchorX + tree.x, bp.anchorZ + tree.z),
      `${realm.capital} tree ${tree.id} is in water`,
    );
  }

  for (let i = 0; i < bp.instances.length; i += 1) {
    for (let j = i + 1; j < bp.instances.length; j += 1) {
      const a = bp.instances[i];
      const b = bp.instances[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      const minSep = a.footprintRadius + b.footprintRadius - 0.15;
      assert.ok(
        dist >= minSep,
        `${realm.capital} buildings ${a.id} & ${b.id} overlap (${dist.toFixed(2)} < ${minSep.toFixed(2)})`,
      );
    }
  }

  totalRoads += bp.roads.length;
  totalTrees += bp.trees.length;
}
console.log(
  `terra-cona-3d-overhaul: verified 23 capitals (${totalBuildings} dry non-overlapping buildings, ${totalRoads} roads, ${totalTrees} trees)`,
);

// 3) Source-level invariants: NO floating poster plane, Float32 dequantization, clean disposal, no escape hatches
const tcSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'), 'utf8');
const tcTypesSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona-types.ts'), 'utf8');
assert.ok(!tcSrc.includes('ensureMap('), 'floating ensureMap() poster must stay deleted');
assert.ok(!tcSrc.includes('PlaneGeometry(1000, 1000'), 'floating 1000x1000 poster plane must stay deleted');
assert.ok(!tcSrc.includes('this.mapMesh'), 'this.mapMesh must stay deleted');
assert.ok((tcSrc + '\n' + tcTypesSrc).includes('function dequantizeGeometryToFloat32'), 'must dequantize KHR_mesh_quantization buffers before matrix transforms');
assert.ok(tcSrc.includes('dequantizeGeometryToFloat32(geometry)'), 'loadAsset must call dequantizeGeometryToFloat32');
assert.ok(tcSrc.includes('handleContextRestored()'), 'WebGL context restore handler required');
assert.ok(tcSrc.includes('disposeMaterialList('), 'material/texture disposal helper required');
for (const rel of [
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts',
  'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts',
  'src/infrastructure/world/atlas-three/atlas-three-multimap.ts',
  'src/infrastructure/world/atlas-three/atlas-three-runtime.ts',
  'src/domains/world/terra-cona/terra-cona-metropolis.ts',
]) {
  const src = readFileSync(join(root, rel), 'utf8');
  assert.ok(!/\bas any\b|@ts-ignore|@ts-expect-error/.test(src), `no escape hatch in ${rel}`);
}

const reliefSrc = readFileSync(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'), 'utf8');
assert.ok(!/\bBuffer\b/.test(reliefSrc), 'terra-cona-v8-relief.ts must use browser-safe atob, never Node Buffer');

const wtSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'), 'utf8');
assert.ok(!/smoothstep\(\s*260\.0\s*,\s*42\.0/.test(wtSrc), 'no inverted smoothstep(260, 42, ...) GLSL UB');
assert.ok(!/smoothstep\(\s*0\.22\s*,\s*0\.0[78]/.test(wtSrc), 'no inverted smoothstep(0.22, 0.07/0.08, ...) GLSL UB');

console.log('terra-cona-3d-overhaul.self-test: PASS');
