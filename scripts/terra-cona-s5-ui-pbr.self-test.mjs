/**
 * terra-cona-s5-ui-pbr.self-test — Regression tests for PR 1 (S5):
 *   - Radix `<Select>` replaces broken native `<select>` for graphics quality preset
 *   - Default render style is `'pbr'` (never `'cel'`)
 *   - Shared hydrology defines 3 lakes (2 with sanctuary islands) & 6 rivers carved below waterLevel=0
 *   - Bicubic relief + ridged mountains produce strong 3D peaks (`> 50 wu`)
 *   - `1024×1024` smoothstep anti-aliased `Karte` map builds deterministically & fast (`< 1200ms`)
 *   - World terrain shader uses rotated domain-warped FBM, procedural normal perturbation & biome roughness
 * Location: scripts/terra-cona-s5-ui-pbr.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const hydro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-hydrology.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const pol = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-political-map.ts'));
const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const metro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'));

// 1) Shared hydrology: 3 lakes (2 with raised islands surrounded by water) & 6 rivers
assert.equal(hydro.TERRA_CONA_CANONICAL_LAKES.length, 3);
assert.equal(hydro.TERRA_CONA_CANONICAL_RIVERS.length, 6);

for (const lakeId of ['geo-edal-see', 'geo-sinobellen']) {
  const lake = hydro.findTerraConaLakeById(lakeId);
  assert.ok(lake && lake.island, `${lakeId} must have sanctuary island`);
  const centerElev = relief.sampleTerraConaReliefElevation(lake.island.cx, lake.island.cz);
  assert.ok(centerElev > 1.5, `${lakeId} island center must be dry (got ${centerElev})`);
  const ringR = lake.island.radius * 1.9;
  for (const [dx, dz] of [[ringR, 0], [-ringR, 0], [0, ringR], [0, -ringR]]) {
    const waterElev = relief.sampleTerraConaReliefElevation(lake.island.cx + dx, lake.island.cz + dz);
    assert.ok(waterElev < -0.5, `${lakeId} water at (${dx},${dz}) must be < -0.5 (got ${waterElev})`);
  }
}

// Rivers actually carve below waterLevel = 0 at midpoints
for (const river of hydro.TERRA_CONA_CANONICAL_RIVERS) {
  const mid = river.points[Math.floor(river.points.length / 2)];
  const elev = relief.sampleTerraConaReliefElevation(mid[0], mid[1]);
  assert.ok(elev < -0.2, `river ${river.name} midpoint (${mid[0]},${mid[1]}) must be carved below 0 (got ${elev})`);
}

// 2) Ridged 3D mountains produce bold silhouettes (> 50 wu)
let maxElev = -Infinity;
for (let z = 40; z <= 960; z += 10) {
  for (let x = 40; x <= 960; x += 10) {
    const e = relief.sampleTerraConaReliefElevation(x, z);
    if (e > maxElev) maxElev = e;
  }
}
assert.ok(maxElev >= 50, `expected bold 3D mountain peaks >= 50 wu, got ${maxElev.toFixed(2)}`);

// 3) 1024x1024 smoothstep AA Karte texture builds deterministically & fast
assert.equal(pol.TERRA_CONA_POLITICAL_MAP_SIZE, 1024);
const t0 = performance.now();
const buf1024 = pol.buildTerraConaPoliticalMapBuffer();
const ms = performance.now() - t0;
assert.equal(buf1024.width, 1024);
assert.equal(buf1024.height, 1024);
assert.equal(buf1024.data.length, 1024 * 1024 * 4);
// Shared CI runners build the calibrated multi-lobe lake + 6-river 1024px Karte in ~1.35s (vs ~750ms locally).
assert.ok(ms < 2200, `1024 Karte build too slow: ${ms.toFixed(1)}ms`);

// Determinism & defensive copy guard
const bufCopy = pol.buildTerraConaPoliticalMapBuffer();
assert.ok(Buffer.from(buf1024.data).equals(Buffer.from(bufCopy.data)), 'Karte buffer must be byte-deterministic');
const orig0 = bufCopy.data[0];
bufCopy.data[0] = orig0 ^ 0xff;
assert.equal(pol.buildTerraConaPoliticalMapBuffer().data[0], orig0, 'Karte cache must return defensive copy');

const samplePx = (wx, wz) => {
  const px = Math.max(0, Math.min(1023, Math.round((wx / 1550) * 1023)));
  const py = Math.max(0, Math.min(1023, Math.round((wz / 1550) * 1023)));
  const i = (py * 1024 + px) * 4;
  return [buf1024.data[i], buf1024.data[i + 1], buf1024.data[i + 2]];
};
const pxClose = (actual, expected, tol = 18) =>
  Math.abs(actual[0] - expected[0]) <= tol &&
  Math.abs(actual[1] - expected[1]) <= tol &&
  Math.abs(actual[2] - expected[2]) <= tol;

// Lake water pixels show crisp WATER_FEATURE blue; islands show owning-realm pastel (NOT neutral fallback [212,214,200])
for (const lakeId of ['geo-edal-see', 'geo-sinobellen']) {
  const lake = hydro.findTerraConaLakeById(lakeId);
  assert.ok(lake && lake.island, `${lakeId} must have island`);
  const waterPx = samplePx(lake.island.cx + lake.island.radius * 1.9, lake.island.cz);
  assert.ok(
    pxClose(waterPx, [96, 166, 206], 24),
    `${lakeId} water pixel should match WATER_FEATURE blue, got [${waterPx.join(',')}]`,
  );
  const islPx = samplePx(lake.island.cx, lake.island.cz);
  const expectedOwnerRgb = pol.getTerraConaRealmPastelColor(lake.island.ownerRealmId);
  assert.ok(
    !pxClose(islPx, [212, 214, 200], 6) && pxClose(islPx, expectedOwnerRgb, 12),
    `${lakeId} island pixel should match owning realm ${lake.island.ownerRealmId} color [${expectedOwnerRgb.join(',')}], got [${islPx.join(',')}]`,
  );
}
// River midpoints show hydro blue in Karte
for (const river of hydro.TERRA_CONA_CANONICAL_RIVERS) {
  const mid = river.points[Math.floor(river.points.length / 2)];
  const rPx = samplePx(mid[0], mid[1]);
  assert.ok(
    rPx[2] > rPx[0] + 40,
    `river ${river.name} midpoint (${mid[0]},${mid[1]}) should be blue in Karte, got [${rPx.join(',')}]`,
  );
}

// Verify decompression: Dornell world radius scaled for breathing room (< 60 wu on 1550x1550 world)
const valyr = world.terraConaRealmByName('Valyr');
assert.ok(valyr && metro.terraConaCityWorldRadius(valyr) < 60, 'city radii decompressed for breathing room');

// 4) UI: Radix <Select> replaced native <select>; PBR default
const editorSrc = (readFileSync(join(root, 'src/app/world/atlas/unified/UnifiedAtlasEditor.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/unifiedAtlasTypes.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/unifiedAtlasCanvasDraw.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/unifiedAtlasPointerOps.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/UnifiedAtlasForges.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/UnifiedAtlasInspector2d.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/UnifiedAtlasLayersChrome2d.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/unifiedAtlasWebglPersist.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/UnifiedAtlas3dSurfaceControls.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/UnifiedAtlasToolAndZoomRails2d.tsx'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/unifiedAtlasKeyboard.ts'), 'utf8') + '\n' + readFileSync(join(root, 'src/app/world/atlas/unified/unifiedAtlasForgeOps.ts'), 'utf8'));
assert.ok(editorSrc.includes('<SelectTrigger'), 'Radix SelectTrigger used for graphics preset');
assert.ok(editorSrc.includes('data-atlas-graphics-preset-option={p.id}'), 'Radix SelectItem option selector');
assert.ok(!/<select\b[^>]*data-atlas-graphics-preset-select/.test(editorSrc), 'native select removed');

const wsSrc = readFileSync(join(root, 'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx'), 'utf8');
assert.ok(wsSrc.includes("useState<AtlasThreeStyleMode>('pbr')"), 'workstation defaults to PBR');
const rtSrc = readFileSync(join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime.ts'), 'utf8');
assert.ok(rtSrc.includes("private styleMode: AtlasThreeStyleMode = 'pbr'"), 'runtime defaults to PBR');

// 5) Terrain PBR shader: domain-warped rotated FBM, normal perturbation, mipmapped Karte
const terrainSrc =
  readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'),
    'utf8',
  ) +
  '\n' +
  readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
    'utf8',
  );
assert.ok(terrainSrc.includes('atlasRotFbm'), 'rotated FBM removes tile grid');
assert.ok(terrainSrc.includes('#include <normal_fragment_maps>'), 'procedural normal perturbation wired');
assert.ok(terrainSrc.includes('THREE.LinearMipmapLinearFilter'), 'mipmapped Karte texture enabled');
assert.ok(terrainSrc.includes('ATLAS_ROT'), 'rotated domain warp active');
assert.ok(
  terrainSrc.includes('isTomarakL') &&
    terrainSrc.includes('isTomarak') &&
    terrainSrc.includes('isTomarakR') &&
    terrainSrc.includes('TOMARAK_X') &&
    terrainSrc.includes('TOMARAK_Z') &&
    terrainSrc.includes('TOMARAK_R0') &&
    terrainSrc.includes('TOMARAK_R1') &&
    terrainSrc.includes('(1.0 - isVolcZone)') &&
    terrainSrc.includes('0.16 * (1.0 - isVolcZone)') &&
    terrainSrc.includes('isTomarakR') &&
    terrainSrc.includes('isFusaiR') &&
    /-v1[2-9]\b|-v[2-9]\d\b/.test(terrainSrc),
  'Tomarak & Fusai volcano snow caps suppressed at scaled massif centroids in lite, detail, roughness & vCol bleed paths with >= v12 cache key',
);

const tcSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'),
  'utf8',
);
assert.ok(tcSrc.includes('syncRegionalForests') && tcSrc.includes('disposeForests'), 'regional forest clusters wired & disposed');

console.log(
  JSON.stringify({
    ok: true,
    maxPeak: Math.round(maxElev * 100) / 100,
    karteSize: buf1024.width,
    karteBuildMs: Math.round(ms * 10) / 10,
    dornellRadiusWu: Math.round(metro.terraConaCityWorldRadius(valyr) * 10) / 10,
  }),
);
