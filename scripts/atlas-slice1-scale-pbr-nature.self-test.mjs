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
const v1PeakX = ( -1200 + legC * legacyCell) * 1.55;
const v1PeakZ = 170 + (-1200 + legR * legacyCell) * 1.21;
const v1EdgeX = (-1200 + legEdgeC * legacyCell) * 1.55;
assert.equal(migrated.projectionVersion, 3, 'migrated v1 delta heightfield stamps projectionVersion 3');
assert.ok(migratedSource.worldBounds.maxX >= v1EdgeX, 'worldBounds unions outer legacy island extent');
const peakNew = mod.sampleHeightfield(migrated, v1PeakX, v1PeakZ);
const peakOld = mod.sampleHeightfield(migrated, 513, 513);
const edgeIsland = mod.sampleHeightfield(migrated, v1EdgeX, v1PeakZ);
assert.ok(peakNew > 9, `migrated peak should move near (${v1PeakX.toFixed(1)},${v1PeakZ.toFixed(1)}), got ${peakNew}`);
assert.ok(edgeIsland > 20, `outer edge island at legacy X=2066 must survive at ${v1EdgeX.toFixed(1)}, got ${edgeIsland}`);
assert.ok(peakOld < 1, `old location (513,513) should no longer hold peak, got ${peakOld}`);
const newC = Math.round((v1PeakX - migrated.originX) / migrated.cellSize);
const newR = Math.round((v1PeakZ - migrated.originZ) / migrated.cellSize);
assert.equal(migrated.biomeMask?.[mod.heightfieldIndex(128, newC, newR)], 4, 'biome mask migrates with peak');
const combinedAtNew = mod.sampleTerraConaCombinedElevation(legacyWithPeak, v1PeakX, v1PeakZ);
assert.ok(combinedAtNew > mod.sampleTerraConaBaseElevation(v1PeakX, v1PeakZ) + 9);
assert.equal(mod.isLegacyTerraConaHeightfield(migrated), false);
assert.equal(mod.migrateLegacyTerraConaHeightfield(migrated, mod.emptyTerraConaDeltaHeightfield()), migrated);

// Small stroke on legacy seeded [0..1000] biome grid must survive forward-splatting at v3 projected location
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
assert.equal(targetTmpl.projectionVersion, 3);
const migratedSeeded = mod.migrateLegacyTerraConaHeightfield(legacySeeded, targetTmpl);
assert.equal(migratedSeeded?.projectionVersion, 3);
const nonZeroSeeded = (migratedSeeded?.biomeMask ?? []).filter((v) => v === 5).length;
assert.ok(nonZeroSeeded >= 1, `small legacy biome stroke must survive forward-splat, got ${nonZeroSeeded}`);
const expX = (sC + 0.5) * seededCell * 1.55;
const expZ = 170 + (sR + 0.5) * seededCell * 1.21;
const expTC = Math.floor((expX - targetTmpl.originX) / targetTmpl.cellSize);
const expTR = Math.floor((expZ - targetTmpl.originZ) / targetTmpl.cellSize);
assert.equal(migratedSeeded?.biomeMask?.[mod.heightfieldIndex(128, expTC, expTR)], 5, `biome splat lands at exact cell-centered index (${expTC},${expTR})`);

// 5) Legacy v2 square-1.55x delta heightfield (no projectionVersion: 3) migrates Misani peak to v3
const v2Cell = 4450 / 127;
const v2HfBase = mod.emptyAtlasHeightfield({
  originX: -1450,
  originZ: -1450,
  cols: 128,
  rows: 128,
  cellSize: v2Cell,
  waterLevel: 0,
  deltaMode: true,
});
const v2C = Math.round((870 - (-1450)) / v2Cell);
const v2R = Math.round((167.1 - (-1450)) / v2Cell);
const v2Heights = [...v2HfBase.heights];
const v2Mask = new Array(128 * 128).fill(0);
const v2Weights = new Array(128 * 128).fill(0);
const v2Idx = mod.heightfieldIndex(128, v2C, v2R);
v2Heights[v2Idx] = 14;
v2Mask[v2Idx] = 6;
v2Weights[v2Idx] = 85;
const v2Hf = { ...v2HfBase, heights: v2Heights, biomeMask: v2Mask, biomeWeights: v2Weights };
assert.equal(mod.isLegacyTerraConaHeightfield(v2Hf), true, 'v2 delta grid without projectionVersion must migrate');
const v2OldX = -1450 + v2C * v2Cell;
const v2OldZ = -1450 + v2R * v2Cell;
const v2TargetZ = 170 + (v2OldZ / 1.55) * 1.21;
const v2MigratedSrc = mod.buildTerraConaWorldHeightfieldSource(v2Hf);
const v2Migrated = v2MigratedSrc.rootHeightfield;
assert.equal(v2Migrated.projectionVersion, 3);
const v2PeakAtNew = mod.sampleHeightfield(v2Migrated, v2OldX, v2TargetZ);
const v2PeakAtOld = mod.sampleHeightfield(v2Migrated, v2OldX, v2OldZ);
assert.ok(v2PeakAtNew > 9, `v2 Misani delta peak must move near (${v2OldX.toFixed(1)},${v2TargetZ.toFixed(1)}), got ${v2PeakAtNew}`);
assert.ok(v2PeakAtOld < 1, `old v2 Misani location (${v2OldX.toFixed(1)},${v2OldZ.toFixed(1)}) must be cleared, got ${v2PeakAtOld}`);
const v2NewC = Math.round((v2OldX - v2Migrated.originX) / v2Migrated.cellSize);
const v2NewR = Math.round((v2TargetZ - v2Migrated.originZ) / v2Migrated.cellSize);
assert.equal(v2Migrated.biomeMask?.[mod.heightfieldIndex(128, v2NewC, v2NewR)], 6, 'v2 biome mask migrates with Misani peak');
assert.equal(mod.isLegacyTerraConaHeightfield(v2Migrated), false);
assert.equal(mod.migrateLegacyTerraConaHeightfield(v2Migrated, targetTmpl), v2Migrated, 'v2→v3 heightfield migration is idempotent');

rmSync(cacheDir, { recursive: true, force: true });
console.log('atlas-slice1-scale-pbr-nature.self-test: PASS');
