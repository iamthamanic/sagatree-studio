/**
 * atlas-slice1-scale-pbr-nature.self-test — Slice 1 verification:
 *   - 1.55x linear (~2.40x area) Terra Cona world scale, 207 dry-land places, 23 realms, 15 geo features
 *   - ZERO IcosahedronGeometry lollipop trees in nature kit, terra-cona meshes, or city-blueprint materials
 *   - Valid branched trunk + foliage crown geometries for all 7 tree kinds + 3 sculpted rock variants
 *   - CC0 HDRI (#?RADIANCE), bark PBR triplet, 6 alpha foliage WebPs, and PROVENANCE.md files
 *   - PostFX bloom disabled on lite and enabled on balanced/high + custom shader double-gamma guard
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();

// 1) Asset integrity & provenance
const hdriPath = path.join(root, 'public/assets/atlas/env/puresky_1k.hdr');
assert.ok(existsSync(hdriPath), 'CC0 sky HDRI exists');
const hdriHeader = readFileSync(hdriPath).subarray(0, 12).toString('ascii');
assert.ok(hdriHeader.startsWith('#?RADIANCE'), `HDRI must have #?RADIANCE header, got ${hdriHeader}`);
assert.ok(statSync(hdriPath).size < 2 * 1024 * 1024, 'HDRI under 2 MB');
assert.ok(existsSync(path.join(root, 'public/assets/atlas/env/PROVENANCE.md')), 'env PROVENANCE.md exists');

for (const name of [
  'bark_diff.webp',
  'bark_nor.webp',
  'bark_rough.webp',
  'foliage_broadleaf_alpha.webp',
  'foliage_pine_alpha.webp',
  'foliage_cypress_alpha.webp',
  'foliage_palm_alpha.webp',
  'foliage_cherry_alpha.webp',
  'foliage_volcanic_alpha.webp',
]) {
  const fp = path.join(root, 'public/assets/atlas/pbr', name);
  assert.ok(existsSync(fp), `missing asset ${name}`);
  const hdr = readFileSync(fp).subarray(0, 12);
  assert.equal(hdr.subarray(0, 4).toString('ascii'), 'RIFF', `${name} RIFF header`);
  assert.equal(hdr.subarray(8, 12).toString('ascii'), 'WEBP', `${name} WEBP header`);
  assert.ok(statSync(fp).size <= 250 * 1024, `${name} <= 250 KB`);
}
const pbrProv = readFileSync(path.join(root, 'public/assets/atlas/pbr/PROVENANCE.md'), 'utf8');
assert.ok(pbrProv.includes('bark_brown_02'), 'PROVENANCE documents bark_brown_02');

// 2) Zero lollipop IcosahedronGeometry & PostFX double-gamma guard
for (const rel of [
  'src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts',
  'src/infrastructure/world/atlas-three/atlas-three-terra-cona-meshes.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts',
]) {
  const src = readFileSync(path.join(root, rel), 'utf8');
  assert.ok(
    !/IcosahedronGeometry\s*\(/.test(src),
    `${rel} must NOT instantiate IcosahedronGeometry`,
  );
}
const shaderSrc = readFileSync(
  path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts'),
  'utf8',
);
assert.ok(shaderSrc.includes('uPostFxActive'), 'custom shaders guard tonemapping/colorspace with uPostFxActive');
assert.ok(shaderSrc.includes('gerstnerNormalJacobian'), 'water shader includes Gerstner waves + Jacobian foam');
assert.ok(shaderSrc.includes('1.0 - smoothstep(0.62, 0.88, gerstner.w)'), 'water crest foam uses reachable ascending Jacobian mask');
assert.ok(!shaderSrc.includes('smoothstep(0.56, 0.30, gerstner.w)'), 'water crest foam must not use unreachable descending mask');
assert.ok(shaderSrc.includes('beerTransmittance'), 'water shader includes Beer-Lambert depth absorption');

// 3) Bundle & verify domain + nature kit + PostFX tier gates
const cacheDir = path.join(root, 'node_modules/.cache/atlas-slice1-test');
mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');
await esbuild.build({
  stdin: {
    contents: `
      export * from './src/domains/world/terra-cona/index.ts';
      export { emptyAtlasHeightfield, heightfieldIndex, sampleHeightfield } from './src/domains/world/atlas/atlas-heightfield.ts';
      export { buildBranchedTreeTrunk, buildFoliageCardCrown, buildSculptedRockGeometry } from './src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts';
      export { isPostFxEnabledForPreset } from './src/infrastructure/world/atlas-three/atlas-three-postfx.ts';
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

const mod = await import(pathToFileURL(bundlePath).href);
assert.equal(mod.TERRA_CONA_WORLD_SCALE, 1.55);
assert.equal(mod.TERRA_CONA_RELIEF_WORLD_EXTENT, 1550);
assert.equal(mod.TERRA_CONA_WORLD_CENTER, 775);
assert.equal(mod.TERRA_CONA_REALMS.length, 23);
assert.equal(mod.TERRA_CONA_GEOGRAPHY.length, 15);
const places = mod.listTerraConaBlueprintPlaces();
assert.equal(places.length, 207);
for (const p of places) {
  if (p.tier === 'capital') continue;
  assert.ok(mod.isTerraConaLand(p.x, p.z), `Place ${p.slug} must sit on dry land`);
}

for (const kind of ['broadleaf', 'autumn', 'pine', 'cypress', 'palm', 'cherry', 'volcanic']) {
  const trunk = mod.buildBranchedTreeTrunk(kind);
  const crown = mod.buildFoliageCardCrown(kind);
  assert.ok(trunk.getAttribute('position').count > 24, `trunk ${kind} has geometry`);
  assert.ok(crown.getAttribute('position').count > 12, `crown ${kind} has foliage cards`);
  trunk.dispose();
  crown.dispose();
}
for (const variant of ['boulder', 'cliff', 'slab']) {
  const rock = mod.buildSculptedRockGeometry(variant);
  assert.ok(rock.getAttribute('position').count > 24, `rock ${variant} has geometry`);
  assert.ok(rock.getAttribute('uv').count > 24, `rock ${variant} has UVs`);
  rock.dispose();
}

assert.equal(mod.isPostFxEnabledForPreset('lite'), false);
assert.equal(mod.isPostFxEnabledForPreset('balanced'), true);
assert.equal(mod.isPostFxEnabledForPreset('high'), true);

const postFxSrc = readFileSync(
  path.join(root, 'src/infrastructure/solavis-engine/postfx.ts'),
  'utf8',
);
assert.ok(postFxSrc.includes('setPixelRatio('), 'Solavis PostFX synchronizes composer pixel ratio with renderer DPR');
assert.ok(postFxSrc.includes('this.pixelRatio !== dpr'), 'Solavis PostFX reacts to DPR changes without CSS resize');
assert.ok(postFxSrc.includes('autoReset = false') && postFxSrc.includes('info.reset()') && postFxSrc.includes('finally'), 'Solavis PostFX preserves whole-frame renderer.info stats');

// 4) Legacy Terra Cona heightfield migration (1.55x affine resample, idempotent)
const legacyCell = 3400 / 127;
const legacyHf = mod.emptyAtlasHeightfield({
  originX: -1200,
  originZ: -1200,
  cols: 128,
  rows: 128,
  cellSize: legacyCell,
  waterLevel: 0,
  deltaMode: true,
});
const legC = Math.round((513 - (-1200)) / legacyCell);
const legR = Math.round((513 - (-1200)) / legacyCell);
const legHeights = [...legacyHf.heights];
const legMask = new Array(128 * 128).fill(0);
const legWeights = new Array(128 * 128).fill(0);
const legIdx = mod.heightfieldIndex(128, legC, legR);
const legEdgeC = Math.round((2066 - (-1200)) / legacyCell);
const legEdgeIdx = mod.heightfieldIndex(128, legEdgeC, legR);
legHeights[legIdx] = 12;
legHeights[legEdgeIdx] = 25;
legMask[legIdx] = 4;
legWeights[legIdx] = 1;
const legacyWithPeak = { ...legacyHf, heights: legHeights, biomeMask: legMask, biomeWeights: legWeights };
assert.equal(mod.isLegacyTerraConaHeightfield(legacyWithPeak), true);
const migratedSource = mod.buildTerraConaWorldHeightfieldSource(legacyWithPeak);
const migrated = migratedSource.rootHeightfield;
assert.equal(migrated.originX, -1200 * 1.55);
assert.ok(Math.abs(migrated.cellSize - legacyCell * 1.55) < 1e-6);
assert.ok(migratedSource.worldBounds.maxX >= 2066 * 1.55, 'worldBounds unions outer legacy island extent');
const peakNew = mod.sampleHeightfield(migrated, 795, 795);
const peakOld = mod.sampleHeightfield(migrated, 513, 513);
const edgeIsland = mod.sampleHeightfield(migrated, 2066 * 1.55, 513 * 1.55);
assert.ok(peakNew > 9, `migrated peak should move near (795,795), got ${peakNew}`);
assert.ok(edgeIsland > 20, `outer edge island at legacy X=2066 must survive at 3202.3, got ${edgeIsland}`);
assert.ok(peakOld < 1, `old location (513,513) should no longer hold peak, got ${peakOld}`);
const newC = Math.round((795 - migrated.originX) / migrated.cellSize);
const newR = Math.round((795 - migrated.originZ) / migrated.cellSize);
assert.equal(migrated.biomeMask?.[mod.heightfieldIndex(128, newC, newR)], 4, 'biome mask migrates with peak');
const combinedAtNew = mod.sampleTerraConaCombinedElevation(legacyWithPeak, 795, 795);
assert.ok(combinedAtNew > mod.sampleTerraConaBaseElevation(795, 795) + 9);
assert.equal(mod.isLegacyTerraConaHeightfield(migrated), false);
assert.equal(mod.migrateLegacyTerraConaHeightfield(migrated, mod.emptyTerraConaDeltaHeightfield()), migrated);

// Small stroke on legacy seeded [0..1000] biome grid must survive forward-splatting at the cell-centered location
const seededCell = 1000 / 127;
const seededMask = new Array(128 * 128).fill(0);
const seededWeights = new Array(128 * 128).fill(0);
const sC = Math.floor(500 / seededCell);
const sR = Math.floor(500 / seededCell);
seededMask[mod.heightfieldIndex(128, sC, sR)] = 5;
seededWeights[mod.heightfieldIndex(128, sC, sR)] = 90;
const legacySeeded = {
  ...mod.emptyAtlasHeightfield({ originX: 0, originZ: 0, cols: 128, rows: 128, cellSize: seededCell, waterLevel: 0 }),
  biomeMask: seededMask,
  biomeWeights: seededWeights,
};
assert.equal(mod.isLegacyTerraConaHeightfield(legacySeeded), true);
const targetTmpl = mod.emptyTerraConaDeltaHeightfield();
const migratedSeeded = mod.migrateLegacyTerraConaHeightfield(legacySeeded, targetTmpl);
const nonZeroSeeded = (migratedSeeded?.biomeMask ?? []).filter((v) => v === 5).length;
assert.ok(nonZeroSeeded >= 1, `small legacy biome stroke must survive forward-splat, got ${nonZeroSeeded}`);
const expX = (sC + 0.5) * seededCell * 1.55;
const expZ = (sR + 0.5) * seededCell * 1.55;
const expTC = Math.floor((expX - targetTmpl.originX) / targetTmpl.cellSize);
const expTR = Math.floor((expZ - targetTmpl.originZ) / targetTmpl.cellSize);
assert.equal(migratedSeeded?.biomeMask?.[mod.heightfieldIndex(128, expTC, expTR)], 5, `biome splat lands at exact cell-centered index (${expTC},${expTR})`);

rmSync(cacheDir, { recursive: true, force: true });
console.log('atlas-slice1-scale-pbr-nature.self-test: PASS');
