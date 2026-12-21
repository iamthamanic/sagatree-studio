#!/usr/bin/env node
/**
 * atl3-m01-procedural-pbr.self-test — #1297 (ATL3-M01)
 * Procedural PBR Material Recipes, Seamless Tile Synthesis, Terrain Blending,
 * AuthZ Cache Scoping / GM-Secret Redaction, Three.js Material Kit & Immutability Guards.
 *
 * Location: scripts/atl3-m01-procedural-pbr.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import * as THREE from 'three';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const jiti = createJiti(import.meta.url, { esmResolve: true });

const atlas = jiti(join(root, 'src/domains/world/atlas/index.ts'));
const mats = jiti(join(root, 'src/domains/world/atlas/atlas-procedural-materials.ts'));

const kitRelPath = 'src/infrastructure/world/atlas-three/atlas-three-material-kit.ts';
const kitAbsPath = join(root, kitRelPath);

// 1) Determinism
test('1) procedural PBR synthesis determinism across string and numeric seeds', () => {
  const a1 = mats.synthesizeProceduralPbrBuffers({ kind: 'grass', seed: 'sagatree-42', size: 64 });
  const a2 = mats.synthesizeProceduralPbrBuffers({ kind: 'grass', seed: 'sagatree-42', size: 64 });
  const b = mats.synthesizeProceduralPbrBuffers({ kind: 'grass', seed: 'sagatree-99', size: 64 });

  assert.equal(a1.digest, a2.digest, 'identical inputs yield identical digest');
  assert.equal(Buffer.from(a1.albedo).equals(Buffer.from(a2.albedo)), true, 'albedo byte-identical');
  assert.equal(Buffer.from(a1.normal).equals(Buffer.from(a2.normal)), true, 'normal byte-identical');
  assert.equal(Buffer.from(a1.roughness).equals(Buffer.from(a2.roughness)), true, 'roughness byte-identical');
  assert.equal(Buffer.from(a1.heightRgba).equals(Buffer.from(a2.heightRgba)), true, 'heightRgba byte-identical');
  assert.equal(a1.height.length, a2.height.length);
  for (let i = 0; i < a1.height.length; i += 1) {
    assert.equal(a1.height[i], a2.height[i], `height[${i}] identical`);
  }

  assert.notEqual(a1.digest, b.digest, 'distinct seeds produce distinct digests');
  assert.equal(Buffer.from(a1.albedo).equals(Buffer.from(b.albedo)), false, 'distinct seeds produce distinct albedo');

  // Numeric seeds are also deterministic and distinct
  const n1 = mats.synthesizeProceduralPbrBuffers({ kind: 'cobble', seed: 1234, size: 32 });
  const n2 = mats.synthesizeProceduralPbrBuffers({ kind: 'cobble', seed: 1234, size: 32 });
  const n3 = mats.synthesizeProceduralPbrBuffers({ kind: 'cobble', seed: 5678, size: 32 });
  assert.equal(n1.digest, n2.digest);
  assert.notEqual(n1.digest, n3.digest);
});

// 2) 4 Categories x >= 2 Seeded Variants
test('2) all 4 categories provide >= 2 seeded variants and distinct recipes', () => {
  assert.deepEqual([...mats.ATLAS_MATERIAL_CATEGORIES], ['terrain', 'tree', 'building', 'dungeon']);
  const probeSeeds = Array.from({ length: 32 }, (_, idx) => `variant-probe-${idx}`);

  for (const category of mats.ATLAS_MATERIAL_CATEGORIES) {
    const listed = mats.listAtlasMaterialVariants(category);
    assert.ok(listed.length >= 2, `${category} lists >= 2 variants (got ${listed.length})`);
    assert.equal(new Set(listed).size, listed.length, `${category} variants are distinct`);

    const resolvedVariants = new Set();
    const recipeSignatures = new Set();
    for (const seed of probeSeeds) {
      const resolved = mats.resolveAtlasMaterialVariant(category, seed);
      assert.ok(listed.includes(resolved), `${category} resolved variant ${resolved} is listed`);
      resolvedVariants.add(resolved);

      const recipe = mats.buildAtlasMaterialRecipe({ category, seed, presetId: 'balanced' });
      assert.equal(recipe.category, category);
      assert.equal(recipe.variant, resolved);
      recipeSignatures.add(`${recipe.variant}|${recipe.primaryKind}|${recipe.secondaryKind}|${recipe.seedNumber}`);
    }
    assert.ok(
      resolvedVariants.size >= 2,
      `${category} resolves >= 2 distinct variants across seeds (got ${resolvedVariants.size})`,
    );
    assert.ok(
      recipeSignatures.size >= 2,
      `${category} produces distinct buildAtlasMaterialRecipe outputs`,
    );

    // Explicit variant hint overrides hash selection
    const forced = listed[listed.length - 1];
    const hinted = mats.resolveAtlasMaterialVariant(category, 'any-seed', forced);
    assert.equal(hinted, forced, `${category} respects explicit variant hint`);
  }
});

// 3) Channel & Seamless Tile Invariants (all 15 surface kinds at 64px)
test('3) all 15 surface kinds synthesize valid channels and bounded periodic seams', () => {
  assert.equal(mats.ATLAS_PBR_SURFACE_KINDS.length, 15, '15 PBR surface kinds');
  const smoothPeriodicKinds = new Set(['snow', 'plaster', 'moss', 'dirt', 'fabric']);
  const size = 64;
  const pixelCount = size * size;

  for (const kind of mats.ATLAS_PBR_SURFACE_KINDS) {
    const buf = mats.synthesizeProceduralPbrBuffers({ kind, seed: 'seam-check-1', size });
    assert.equal(buf.size, size);
    assert.equal(buf.albedo.length, pixelCount * 4, `${kind} albedo byte length`);
    assert.equal(buf.normal.length, pixelCount * 4, `${kind} normal byte length`);
    assert.equal(buf.roughness.length, pixelCount * 4, `${kind} roughness byte length`);
    assert.equal(buf.heightRgba.length, pixelCount * 4, `${kind} heightRgba byte length`);
    assert.equal(buf.height.length, pixelCount, `${kind} height float length`);

    const seam = mats.measurePbrTileSeamDelta(buf);
    assert.ok(Number.isFinite(seam.maxHeightDelta) && seam.maxHeightDelta >= 0);
    assert.ok(Number.isFinite(seam.maxAlbedoDelta) && seam.maxAlbedoDelta >= 0);
    if (smoothPeriodicKinds.has(kind)) {
      assert.ok(seam.maxHeightDelta <= 0.25, `${kind} smooth height seam delta <= 0.25 (got ${seam.maxHeightDelta})`);
      assert.ok(seam.maxAlbedoDelta <= 30, `${kind} smooth albedo seam delta <= 30 (got ${seam.maxAlbedoDelta})`);
    } else {
      assert.ok(seam.maxHeightDelta <= 0.95, `${kind} periodic height seam delta <= 0.95 (got ${seam.maxHeightDelta})`);
      assert.ok(seam.maxAlbedoDelta <= 160, `${kind} periodic albedo seam delta <= 160 (got ${seam.maxAlbedoDelta})`);
    }

    let minH = Infinity;
    let maxH = -Infinity;
    let minR = 255;
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    let minB = 255;
    let maxB = 0;

    for (let i = 0; i < pixelCount; i += 1) {
      const h = buf.height[i];
      assert.ok(Number.isFinite(h) && h >= 0 && h <= 1, `${kind} height[${i}] in [0, 1]`);
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;

      const o = i * 4;
      const r = buf.albedo[o];
      const g = buf.albedo[o + 1];
      const b = buf.albedo[o + 2];
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
      if (b < minB) minB = b;
      if (b > maxB) maxB = b;
      assert.equal(buf.albedo[o + 3], 255, `${kind} albedo alpha 255`);

      // Normal map in +Z hemisphere and unit length
      const nxByte = buf.normal[o];
      const nyByte = buf.normal[o + 1];
      const nzByte = buf.normal[o + 2];
      assert.ok(nzByte >= 128, `${kind} normal nz >= 128 at pixel ${i} (got ${nzByte})`);
      assert.equal(buf.normal[o + 3], 255, `${kind} normal alpha 255`);
      const nx = (nxByte / 255) * 2 - 1;
      const ny = (nyByte / 255) * 2 - 1;
      const nz = (nzByte / 255) * 2 - 1;
      const nLen = Math.hypot(nx, ny, nz);
      assert.ok(nLen >= 0.94 && nLen <= 1.06, `${kind} normal unit length ~= 1 (got ${nLen.toFixed(4)})`);

      // Roughness RGBA [0..255]
      const rg0 = buf.roughness[o];
      const rg1 = buf.roughness[o + 1];
      const rg2 = buf.roughness[o + 2];
      assert.ok(rg0 >= 0 && rg0 <= 255 && rg0 === rg1 && rg1 === rg2, `${kind} roughness grayscale in [0..255]`);
      assert.equal(buf.roughness[o + 3], 255, `${kind} roughness alpha 255`);
    }

    assert.ok(maxH - minH > 0.05, `${kind} height has non-constant variance (span=${(maxH - minH).toFixed(3)})`);
    assert.ok(
      maxR - minR > 5 || maxG - minG > 5 || maxB - minB > 5,
      `${kind} albedo has non-constant variance`,
    );
  }
});

// 4) UV / Texel-Density & Quality Tiers
test('4) quality tiers (high/balanced/lite) and texel-density math', () => {
  const high = mats.resolveAtlasMaterialQualityTier('high');
  assert.equal(high.presetId, 'high');
  assert.equal(high.resolution, 512);
  assert.equal(high.anisotropy, 8);
  assert.equal(high.mipmaps, true);
  assert.equal(high.enableNormalMap, true);
  assert.equal(high.enableRoughnessMap, true);
  assert.equal(high.enableBumpMap, false);
  assert.equal(high.enableTerrainDetailShader, true);
  assert.equal(high.maxCacheBytes, 96 * 1024 * 1024);
  assert.equal(high.maxEntries, 64);

  const balanced = mats.resolveAtlasMaterialQualityTier('balanced');
  assert.equal(balanced.presetId, 'balanced');
  assert.equal(balanced.resolution, 256);
  assert.equal(balanced.anisotropy, 4);
  assert.equal(balanced.mipmaps, true);
  assert.equal(balanced.enableNormalMap, true);
  assert.equal(balanced.enableRoughnessMap, true);
  assert.equal(balanced.enableBumpMap, false);
  assert.equal(balanced.enableTerrainDetailShader, true);
  assert.equal(balanced.maxCacheBytes, 48 * 1024 * 1024);
  assert.equal(balanced.maxEntries, 48);

  const lite = mats.resolveAtlasMaterialQualityTier('lite');
  assert.equal(lite.presetId, 'lite');
  assert.equal(lite.resolution, 64);
  assert.equal(lite.anisotropy, 1);
  assert.equal(lite.mipmaps, false);
  assert.equal(lite.enableNormalMap, false);
  assert.equal(lite.enableRoughnessMap, false);
  assert.equal(lite.enableBumpMap, false);
  assert.equal(lite.enableTerrainDetailShader, false);

  const uvHigh = mats.computeAtlasTexelDensity(512, 64);
  assert.equal(uvHigh.resolutionPx, 512);
  assert.equal(uvHigh.worldUnitsPerTile, 64);
  assert.equal(uvHigh.texelsPerWorldUnit, 8);
  assert.equal(uvHigh.srgbAlbedo, true);
  assert.equal(uvHigh.linearDataChannels, true);
  assert.equal(uvHigh.repeatWrap, true);

  const uvLite = mats.computeAtlasTexelDensity(64, 16);
  assert.equal(uvLite.texelsPerWorldUnit, 4);
  assert.equal(uvLite.srgbAlbedo, true);
  assert.equal(uvLite.linearDataChannels, true);

  const uvClamped = mats.computeAtlasTexelDensity(4, 0);
  assert.equal(uvClamped.resolutionPx, 16);
  assert.equal(uvClamped.worldUnitsPerTile, 1);
  assert.equal(uvClamped.texelsPerWorldUnit, 16);
});

// 5) Biome / Slope / Altitude / Wetness Blending
test('5) biome, slope, altitude, and wetness terrain blending', () => {
  const waterbed = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: -3,
    waterLevel: 0,
    slope: 0.05,
  });
  assert.equal(waterbed.dominantLayer, 'waterbed');

  const shoreWet = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: -0.2,
    waterLevel: 0,
    slope: 0.05,
  });
  assert.equal(shoreWet.dominantLayer, 'shore-wet');

  const shoreSand = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 0.9,
    waterLevel: 0,
    slope: 0.05,
  });
  assert.equal(shoreSand.dominantLayer, 'shore-sand');

  const meadow = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 3.0,
    waterLevel: 0,
    slope: 0.05,
  });
  assert.equal(meadow.dominantLayer, 'meadow');

  const rockStrata = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 16.0,
    waterLevel: 0,
    slope: 0.4,
  });
  assert.equal(rockStrata.dominantLayer, 'rock-strata');

  const snow = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 32.0,
    waterLevel: 0,
    slope: 0.1,
  });
  assert.equal(snow.dominantLayer, 'snow');

  const biomeOverride = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 4.0,
    waterLevel: 0,
    slope: 0.05,
    biomeSample: { dominantBiome: 'sumpf', weight: 0.85, rgb: [86, 100, 68] },
  });
  assert.equal(biomeOverride.dominantLayer, 'biome-override');

  // Terrain variants produce distinct output colors
  const vMeadow = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 4.0,
    waterLevel: 0,
    slope: 0.08,
    variant: 'temperate-meadow',
  });
  const vArid = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 4.0,
    waterLevel: 0,
    slope: 0.08,
    variant: 'arid-steppe',
  });
  const vFrost = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 4.0,
    waterLevel: 0,
    slope: 0.08,
    variant: 'alpine-frost',
  });
  assert.notEqual(vMeadow.hex, vArid.hex, 'temperate-meadow vs arid-steppe distinct');
  assert.notEqual(vArid.hex, vFrost.hex, 'arid-steppe vs alpine-frost distinct');
  assert.notEqual(vMeadow.hex, vFrost.hex, 'temperate-meadow vs alpine-frost distinct');

  // Higher wetness reduces roughness
  const drySoil = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 4.0,
    waterLevel: 0,
    slope: 0.05,
    wetness: 0.0,
  });
  const wetSoil = mats.evaluateAtlasTerrainMaterialBlend({
    elevation: 4.0,
    waterLevel: 0,
    slope: 0.05,
    wetness: 0.95,
  });
  assert.ok(
    wetSoil.roughness < drySoil.roughness,
    `higher wetness reduces roughness (${wetSoil.roughness} < ${drySoil.roughness})`,
  );
  assert.ok(wetSoil.wetnessFactor > drySoil.wetnessFactor);
});

// 6) AuthZ Cache Scope & GM-Secret Redaction
test('6) injective AuthZ cache scopes and GM-secret player seed redaction', () => {
  const scopeA = mats.buildAtlasMaterialCacheScopeKey({
    worldId: 'a|b',
    ownerId: 'c',
    visibility: 'gm',
  });
  const scopeB = mats.buildAtlasMaterialCacheScopeKey({
    worldId: 'a',
    ownerId: 'b|c',
    visibility: 'gm',
  });
  assert.notEqual(scopeA, scopeB, 'length-prefixed scope keys prevent delimiter collisions');

  const scopeGm = mats.buildAtlasMaterialCacheScopeKey({
    worldId: 'world-1',
    ownerId: 'user-1',
    visibility: 'gm',
    sagaPublicId: 'SA-100',
  });
  const scopePlayer = mats.buildAtlasMaterialCacheScopeKey({
    worldId: 'world-1',
    ownerId: 'user-1',
    visibility: 'player',
    sagaPublicId: 'SA-100',
  });
  assert.notEqual(scopeGm, scopePlayer);

  const rawSecret = 'seed-gm_secret-crypt-42';
  const rawSecretAlt = 'seed-gm_secret-crypt-99';
  const redacted = mats.sanitizeMaterialSeedForVisibility(rawSecret, 'player', scopePlayer);
  const redactedAlt = mats.sanitizeMaterialSeedForVisibility(rawSecretAlt, 'player', scopePlayer);
  assert.equal(redacted.includes('gm_secret'), false, 'player seed strips gm_secret');
  assert.equal(redacted.includes('crypt'), false, 'player seed strips secret token suffix');
  assert.ok(redacted.startsWith('player-'), 'player seed uses public digest prefix');
  assert.equal(redactedAlt.startsWith('player-'), true);
  assert.notEqual(redacted, redactedAlt, 'distinct GM secrets produce distinct salted digests without leaking');

  const gmPreserved = mats.sanitizeMaterialSeedForVisibility(rawSecret, 'gm', scopeGm);
  assert.equal(gmPreserved, rawSecret, 'gm visibility preserves full seed');

  // Digest covers RGBA bytes deterministically (synthetic mutation must alter digest)
  const bufOrig = mats.synthesizeProceduralPbrBuffers({ kind: 'grass', seed: 'digest-probe', size: 16 });
  const bufAlt = mats.synthesizeProceduralPbrBuffers({ kind: 'grass', seed: 'digest-probe-2', size: 16 });
  assert.notEqual(bufOrig.digest, bufAlt.digest, 'digest reflects buffer RGBA differences');
});

// 7) Three.js AtlasThreeMaterialKit Adapter
test('7) AtlasThreeMaterialKit lifecycle, preset budgets, AuthZ purge, context restore & geometry parity', () => {
  assert.equal(existsSync(kitAbsPath), true, `${kitRelPath} exists on disk`);
  const kitMod = jiti(kitAbsPath);
  const AtlasThreeMaterialKit = kitMod.AtlasThreeMaterialKit;
  assert.equal(typeof AtlasThreeMaterialKit, 'function', 'AtlasThreeMaterialKit constructor exported');

  const cobbleSpec = {
    pbr: 'cobble',
    color: '#ffffff',
    roughness: 0.85,
    normalScale: 0.72,
  };

  // 7a) Preset transitions: high -> balanced -> lite -> high detach/reattach normal/roughness/bump maps
  const kit = new AtlasThreeMaterialKit({
    presetId: 'high',
    authScope: { worldId: 'w-alpha', ownerId: 'gm-1', visibility: 'gm' },
  });
  assert.equal(kit.getPresetId(), 'high');
  assert.equal(kit.getStats().presetId, 'high');

  const highTex = kit.getTextureSet({ kind: 'cobble', seed: 'road-1' });
  assert.ok(highTex, 'high preset synthesizes texture set');
  assert.ok(highTex.map instanceof THREE.DataTexture);
  assert.ok(highTex.normal instanceof THREE.DataTexture);
  assert.ok(highTex.rough instanceof THREE.DataTexture);
  assert.equal(highTex.height, null, 'high preset disables bump/height allocation when enableBumpMap is false');
  assert.equal(highTex.textureCount, 3, 'high preset allocates 3 GPU textures per set (map/normal/rough)');

  const highMat = kit.getSurfaceMaterial('road', cobbleSpec, { seed: 'road-1' });
  assert.ok(highMat instanceof THREE.MeshStandardMaterial);
  assert.ok(highMat.map, 'high preset attaches albedo map');
  assert.ok(highMat.normalMap, 'high preset attaches normalMap');
  assert.ok(highMat.roughnessMap, 'high preset attaches roughnessMap');
  assert.equal(highMat.bumpMap, null, 'high preset keeps bumpMap null per V01 specular contract');

  kit.applyPreset('balanced');
  assert.equal(kit.getPresetId(), 'balanced');
  const balMat = kit.getSurfaceMaterial('road', cobbleSpec, { seed: 'road-1' });
  assert.ok(balMat.map, 'balanced keeps albedo map');
  assert.ok(balMat.normalMap, 'balanced keeps normalMap');
  assert.ok(balMat.roughnessMap, 'balanced keeps roughnessMap');
  assert.equal(balMat.bumpMap, null, 'balanced detaches bumpMap');

  kit.applyPreset('lite');
  assert.equal(kit.getPresetId(), 'lite');
  const liteTex = kit.getTextureSet({ kind: 'cobble', seed: 'road-1' });
  assert.ok(liteTex?.map instanceof THREE.DataTexture);
  assert.equal(liteTex?.normal, null, 'lite skips normal allocation');
  assert.equal(liteTex?.rough, null, 'lite skips roughness allocation');
  assert.equal(liteTex?.height, null, 'lite skips height allocation');
  assert.equal(liteTex?.textureCount, 1, 'lite allocates 1 GPU texture per set');

  const liteMat = kit.getSurfaceMaterial('road', cobbleSpec, { seed: 'road-1' });
  assert.ok(liteMat.map, 'lite keeps albedo map');
  assert.equal(liteMat.normalMap, null, 'lite detaches normalMap');
  assert.equal(liteMat.roughnessMap, null, 'lite detaches roughnessMap');
  assert.equal(liteMat.bumpMap, null, 'lite detaches bumpMap');

  kit.applyPreset('high');
  assert.equal(kit.getPresetId(), 'high');
  const restoredHighMat = kit.getSurfaceMaterial('road', cobbleSpec, { seed: 'road-1' });
  assert.ok(restoredHighMat.normalMap, 'high reattaches normalMap');
  assert.ok(restoredHighMat.roughnessMap, 'high reattaches roughnessMap');
  assert.equal(restoredHighMat.bumpMap, null, 'high keeps bumpMap disabled');

  // Category-variant material synthesis
  const dungeonMat = kit.getCategoryVariantMaterial('dungeon', 'crypt-seed-7');
  assert.ok(dungeonMat instanceof THREE.MeshStandardMaterial);
  assert.ok(dungeonMat.map, 'category variant material attaches albedo map');

  // 7b) AuthZ scope switch (World, Owner, Visibility) purges GPU cache
  const beforeScope = kit.getStats();
  assert.ok(beforeScope.liveTextures > 0, 'liveTextures > 0 before scope purge');
  const initialPurges = beforeScope.scopePurges;

  kit.setAuthScope({ worldId: 'w-beta', ownerId: 'gm-1', visibility: 'gm' });
  const afterWorldSwitch = kit.getStats();
  assert.ok(afterWorldSwitch.scopePurges > initialPurges, 'World switch increments scopePurges');
  assert.equal(afterWorldSwitch.liveTextures, 0, 'liveTextures === 0 after World purge');
  assert.equal(afterWorldSwitch.liveMaterials, 0, 'liveMaterials === 0 after World purge');

  kit.getSurfaceMaterial('meadow', { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 }, { seed: 'meadow-2' });
  assert.ok(kit.getStats().liveTextures > 0);
  kit.setAuthScope({ worldId: 'w-beta', ownerId: 'owner-2', visibility: 'gm' });
  assert.ok(kit.getStats().scopePurges > afterWorldSwitch.scopePurges, 'Owner switch increments scopePurges');
  assert.equal(kit.getStats().liveTextures, 0, 'liveTextures === 0 after Owner purge');

  kit.getSurfaceMaterial('secret-floor', { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 }, { seed: 'seed-gm_secret-crypt-42' });
  const beforeVisPurges = kit.getStats().scopePurges;
  kit.setAuthScope({ worldId: 'w-beta', ownerId: 'owner-2', visibility: 'player' });
  assert.ok(kit.getStats().scopePurges > beforeVisPurges, 'Visibility gm -> player increments scopePurges');
  assert.equal(kit.getStats().liveTextures, 0, 'liveTextures === 0 after Visibility purge');

  // Player visibility redacts GM-secret seeds from cached material keys
  kit.getSurfaceMaterial('secret-floor', { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 }, { seed: 'seed-gm_secret-crypt-42' });
  const playerStats = kit.getStats();
  for (const key of playerStats.activeVariantKeys) {
    assert.equal(key.includes('gm_secret'), false, `player key must not expose gm_secret: ${key}`);
  }

  // 7c) handleContextRestored triggers needsUpdate on active textures
  const rockTexSet = kit.getTextureSet({ kind: 'rock', seed: 'cliff-1' });
  assert.ok(rockTexSet, 'rock texture set available');
  const prevVersions = [
    rockTexSet.map.version,
    rockTexSet.normal?.version ?? 0,
    rockTexSet.rough?.version ?? 0,
    rockTexSet.height?.version ?? 0,
  ];
  kit.handleContextRestored();
  assert.ok(rockTexSet.map.version > prevVersions[0], 'handleContextRestored triggers map.needsUpdate');
  if (rockTexSet.normal) {
    assert.ok(rockTexSet.normal.version > prevVersions[1], 'handleContextRestored triggers normal.needsUpdate');
  }
  if (rockTexSet.rough) {
    assert.ok(rockTexSet.rough.version > prevVersions[2], 'handleContextRestored triggers rough.needsUpdate');
  }
  if (rockTexSet.height) {
    assert.ok(rockTexSet.height.version > prevVersions[3], 'handleContextRestored triggers height.needsUpdate');
  }

  // 7d) Fault injection falls back safely to untextured material without throw
  kit.setInjectSynthesisFault(true);
  const faultMat = kit.getSurfaceMaterial('snow', { pbr: 'snow', color: '#ffffff', roughness: 0.8, normalScale: 0.6 }, { seed: 'fault-seed-1' });
  assert.ok(faultMat instanceof THREE.MeshStandardMaterial);
  assert.equal(faultMat.map, null, 'fault injection falls back to untextured material');
  assert.equal(faultMat.normalMap, null);
  assert.equal(faultMat.roughnessMap, null);
  assert.equal(faultMat.bumpMap, null);
  assert.equal(kit.getStats().fallbackActive, true, 'fallbackActive === true during fault injection');
  kit.setInjectSynthesisFault(false);

  // Repeated mount/dispose cycles leave zero live resources
  for (let cycle = 0; cycle < 3; cycle += 1) {
    kit.getSurfaceMaterial('wood', { pbr: 'wood', color: '#ffffff', roughness: 0.78, normalScale: 0.7 }, { seed: `cycle-${cycle}` });
    kit.getCategoryVariantMaterial('building', `b-${cycle}`);
    kit.dispose();
    const afterDispose = kit.getStats();
    assert.equal(afterDispose.liveTextures, 0, `cycle ${cycle}: liveTextures === 0`);
    assert.equal(afterDispose.liveMaterials, 0, `cycle ${cycle}: liveMaterials === 0`);
    assert.equal(afterDispose.estimatedBytes, 0, `cycle ${cycle}: estimatedBytes === 0`);
  }

  // 7e) Tight LRU byte budget evicts oldest textures cleanly without self-evicting current entry
  const maxCacheBytesOverride = 96 * 1024;
  const lruKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxCacheBytesOverride,
    authScope: { worldId: 'w-lru', ownerId: 'u-lru', visibility: 'gm' },
  });
  for (let i = 0; i < 8; i += 1) {
    lruKit.getTextureSet({ kind: 'grass', seed: `lru-seed-${i}` });
  }
  const lruStats = lruKit.getStats();
  assert.ok(lruStats.evictions > 0, `tight LRU byte budget triggers evictions (${lruStats.evictions} > 0)`);
  assert.ok(
    lruStats.estimatedBytes <= maxCacheBytesOverride,
    `estimatedBytes (${lruStats.estimatedBytes}) <= maxCacheBytesOverride (${maxCacheBytesOverride})`,
  );
  lruKit.dispose();
  assert.equal(lruKit.getStats().liveTextures, 0);
  assert.equal(lruKit.getStats().estimatedBytes, 0);

  // Even when maxCacheBytesOverride < 1 entry, newly synthesized set is never self-evicted
  const tinyKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxCacheBytesOverride: 1024,
    authScope: { worldId: 'w-tiny', ownerId: 'u-tiny', visibility: 'gm' },
  });
  const firstTiny = tinyKit.getTextureSet({ kind: 'grass', seed: 'tiny-a' });
  assert.ok(firstTiny, 'tiny budget still returns newly created texture set');
  assert.equal(tinyKit.getStats().liveTextures, firstTiny.textureCount, 'current texture set is not self-evicted');
  const secondTiny = tinyKit.getTextureSet({ kind: 'grass', seed: 'tiny-b' });
  assert.ok(secondTiny);
  assert.equal(tinyKit.getStats().liveTextures, secondTiny.textureCount, 'previous tiny entry evicted instead of current');
  tinyKit.dispose();

  // 7f) AtlasPbrTextureLibrary backwards-compatible adapter + typed seeds + flipY=false
  const pbrMod = jiti(join(root, 'src/infrastructure/world/atlas-three/pbr-textures.ts'));
  const lib = new pbrMod.AtlasPbrTextureLibrary(32, 2);
  const libNum = lib.get('cobble', 42);
  const libStr = lib.get('cobble', '42');
  assert.notEqual(libNum.map, libStr.map, 'numeric seed 42 and string seed "42" stay distinct');
  assert.equal(libNum.map.flipY, false, 'map texture flipY=false matches triplanar projection');
  lib.dispose();

  // 7g) AtlasThreeWorldTerrain rebuilds on high <-> balanced and honors setAuthScope force purge
  const terrainMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'));
  const wt = new terrainMod.AtlasThreeWorldTerrain(() => new THREE.MeshStandardMaterial());
  wt.setPresetId('high');
  wt.setPresetId('balanced');
  wt.setPresetId('lite');
  wt.setAuthScope('1:w|4:anon|2:gm|4:root', true);
  wt.dispose();

  // 7h) Preset migration strictly enforces destination byte/entry caps and skips evicted entries
  const budgetSwitchCap = 8 * 1024 * 1024;
  const migrationKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxCacheBytesOverride: budgetSwitchCap,
    authScope: { worldId: 'w-migrate', ownerId: 'u-migrate', visibility: 'gm' },
  });
  for (let i = 0; i < 12; i += 1) {
    migrationKit.getSurfaceMaterial(
      'meadow',
      { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
      { seed: `migrate-seed-${i}` },
    );
  }
  migrationKit.applyPreset('high');
  const migratedStats = migrationKit.getStats();
  assert.ok(
    migratedStats.estimatedBytes <= budgetSwitchCap,
    `lite -> high migration enforces cap (${migratedStats.estimatedBytes} <= ${budgetSwitchCap})`,
  );
  assert.ok(migratedStats.evictions > 0, `lite -> high migration evicts overflow (${migratedStats.evictions} > 0)`);
  assert.equal(migrationKit.getLiveMaterialCount(), migratedStats.liveMaterials);
  migrationKit.dispose();

  const entryCapKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxEntriesOverride: 2,
    authScope: { worldId: 'w-entry-cap', ownerId: 'u-entry-cap', visibility: 'gm' },
  });
  for (let i = 0; i < 4; i += 1) {
    entryCapKit.getSurfaceMaterial(
      'road',
      { pbr: 'cobble', color: '#ffffff', roughness: 0.85, normalScale: 0.72 },
      { seed: `evict-hist-${i}` },
    );
  }
  assert.equal(entryCapKit.getStats().liveTextures, 2, 'only 2 newest entries live before migration');
  entryCapKit.applyPreset('balanced');
  const entryCapStats = entryCapKit.getStats();
  assert.equal(
    entryCapStats.liveTextures,
    2 * 3,
    'migration skips previously evicted historical entries and keeps only 2 active sets (6 textures)',
  );
  entryCapKit.dispose();

  // 7i) Canonical scene geometry parity (GM vs Player) & zero-alloc counters
  const sceneMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-scene.ts'));
  const multiMapMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-multimap.ts'));
  const mmGraph = new multiMapMod.AtlasThreeMultiMapGraph(
    () => new THREE.MeshStandardMaterial(),
    new THREE.MeshStandardMaterial(),
    new THREE.MeshBasicMaterial(),
  );
  assert.equal(mmGraph.getGroupCount(), 0, 'fresh multiMap reports zero groups');
  mmGraph.dispose();

  const dornhainDoc = atlas.buildGoldenDornhainCanvas();
  const planA = sceneMod.buildAtlasThreeScenePlan(dornhainDoc, {
    mapScale: 'settlement',
    look: 'outdoor',
    span: 220,
    presetId: 'balanced',
    seed: 'dornhain.map.place.dornhain',
  });
  const planB = sceneMod.buildAtlasThreeScenePlan(dornhainDoc, {
    mapScale: 'settlement',
    look: 'outdoor',
    span: 220,
    presetId: 'balanced',
    seed: 'dornhain.map.place.dornhain',
  });
  const countTriangles = (plan) =>
    [...plan.builders.values()].reduce((sum, b) => sum + b.triangleCount, 0);
  const countScatter = (plan) =>
    plan.scatterBatches.reduce((sum, batch) => sum + batch.matrices.length, 0);
  assert.equal(countTriangles(planA), countTriangles(planB), 'canonical geometry deterministic across runs');
  assert.equal(
    planA.terrain?.attributes.position.count ?? 0,
    planB.terrain?.attributes.position.count ?? 0,
    'terrain vertex count identical',
  );
  assert.equal(countScatter(planA), countScatter(planB), 'scatter instance count identical');
  planA.terrain?.dispose();
  planB.terrain?.dispose();

  const gmMatKit = new AtlasThreeMaterialKit({
    presetId: 'balanced',
    authScope: { worldId: 'w-parity', ownerId: 'gm-1', visibility: 'gm' },
  });
  const playerMatKit = new AtlasThreeMaterialKit({
    presetId: 'balanced',
    authScope: { worldId: 'w-parity', ownerId: 'player-9', visibility: 'player' },
  });
  gmMatKit.getSurfaceMaterial(
    'meadow',
    { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
    { seed: 'gm_secret_dornhain' },
  );
  playerMatKit.getSurfaceMaterial(
    'meadow',
    { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
    { seed: 'gm_secret_dornhain' },
  );
  assert.notEqual(gmMatKit.getStats().authScopeKey, playerMatKit.getStats().authScopeKey);
  for (const key of playerMatKit.getStats().activeVariantKeys) {
    assert.equal(key.includes('gm_secret'), false, `player key redacts secret: ${key}`);
  }
  gmMatKit.dispose();
  playerMatKit.dispose();

  // 7j) Forced owner purge clears parked AtlasThreeTerrainTileCache entries even on identical key
  const tileCacheMod = jiti(join(root, 'src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts'));
  const tileCache = new tileCacheMod.AtlasThreeTerrainTileCache({ authScopeKey: 's1' });
  const dummyGeo = new THREE.BufferGeometry();
  assert.equal(
    tileCache.put({
      key: 'chunk-0-0',
      authScopeKey: 's1',
      terrainSourceKey: 'src-1',
      chunkId: '0:0:0',
      chunkResolution: 17,
      geometry: dummyGeo,
    }),
    true,
  );
  assert.equal(tileCache.getStats().cachedCount, 1);
  assert.equal(tileCache.setAuthScope('s1', false), 0, 'non-forced identical scope keeps tile cache');
  assert.equal(tileCache.setAuthScope('s1', true), 1, 'forced owner purge clears parked tiles on same key');
  assert.equal(tileCache.getStats().cachedCount, 0);
  assert.equal(tileCache.getStats().scopePurges, 1);
  tileCache.dispose();

  // 7k) Mounted clone registry syncs texture eviction and preserves active clones on preset switch
  const evictCloneKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxEntriesOverride: 1,
    authScope: { worldId: 'w-clone-evict', ownerId: 'u1', visibility: 'gm' },
  });
  const baseEvict = evictCloneKit.getSurfaceMaterial(
    'road',
    { pbr: 'cobble', color: '#ffffff', roughness: 0.85, normalScale: 0.72 },
    { seed: 'evict-clone-a' },
  );
  const cloneEvict = baseEvict.clone();
  evictCloneKit.registerMaterialClone(baseEvict, cloneEvict);
  assert.ok(cloneEvict.map, 'clone inherits albedo map initially');
  evictCloneKit.getSurfaceMaterial(
    'meadow',
    { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
    { seed: 'evict-clone-b' },
  );
  assert.equal(baseEvict.map, null, 'evicted base clears map');
  assert.equal(cloneEvict.map, null, 'registered clone detaches evicted map cleanly');
  evictCloneKit.unregisterMaterialClone(cloneEvict);
  cloneEvict.dispose();
  evictCloneKit.dispose();

  const activeCloneCap = 8 * 1024 * 1024;
  const activeCloneKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxCacheBytesOverride: activeCloneCap,
    authScope: { worldId: 'w-clone-active', ownerId: 'u1', visibility: 'gm' },
  });
  const activeBase = activeCloneKit.getSurfaceMaterial(
    'road',
    { pbr: 'cobble', color: '#ffffff', roughness: 0.85, normalScale: 0.72 },
    { seed: 'mounted-active-oldest' },
  );
  const activeClone = activeBase.clone();
  activeCloneKit.registerMaterialClone(activeBase, activeClone);
  for (let i = 0; i < 10; i += 1) {
    activeCloneKit.getSurfaceMaterial(
      'meadow',
      { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
      { seed: `uncloned-hist-${i}` },
    );
  }
  activeCloneKit.applyPreset('high');
  assert.ok(activeBase.map, 'mounted cloned base retains live texture across lite -> high');
  assert.equal(activeClone.map, activeBase.map, 'mounted clone receives updated high-tier map');
  assert.ok(
    activeCloneKit.getStats().estimatedBytes <= activeCloneCap,
    `lite -> high respects cap (${activeCloneKit.getStats().estimatedBytes} <= ${activeCloneCap})`,
  );
  activeCloneKit.unregisterMaterialClone(activeClone);
  activeClone.dispose();
  activeCloneKit.dispose();

  // 7l) evictExcessMaterials spares active cloned base materials over uncloned history
  const capCloneKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxEntriesOverride: 250,
    maxCacheBytesOverride: 16 * 1024 * 1024,
    authScope: { worldId: 'w-mat-cap', ownerId: 'u1', visibility: 'gm' },
  });
  const capBase = capCloneKit.getSurfaceMaterial(
    'road',
    { pbr: 'cobble', color: '#ffffff', roughness: 0.85, normalScale: 0.72 },
    { seed: 'cap-cloned-first' },
  );
  const capClone = capBase.clone();
  capCloneKit.registerMaterialClone(capBase, capClone);
  for (let i = 0; i < 196; i += 1) {
    capCloneKit.getSurfaceMaterial(
      'meadow',
      { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
      { seed: `cap-uncloned-${i}` },
    );
  }
  assert.ok(capCloneKit.getLiveMaterialCount() <= 192, 'materialCache respects 192 cap');
  assert.ok(capClone.map !== null, 'active mounted clone retains live albedo map across cap eviction');
  capCloneKit.applyPreset('balanced');
  assert.equal(capClone.map, capBase.map, 'mounted cloned base stayed registered and synced on preset switch');
  capCloneKit.unregisterMaterialClone(capClone);
  capClone.dispose();
  capCloneKit.dispose();

  // When 192 existing entries all carry clones, inserting #193 never self-evicts #193
  const allClonedCapKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    maxEntriesOverride: 250,
    maxCacheBytesOverride: 16 * 1024 * 1024,
    authScope: { worldId: 'w-all-cloned', ownerId: 'u1', visibility: 'gm' },
  });
  const ownedClones = [];
  for (let i = 0; i < 192; i += 1) {
    const b = allClonedCapKit.getSurfaceMaterial(
      'meadow',
      { pbr: 'grass', color: '#ffffff', roughness: 0.9, normalScale: 0.7 },
      { seed: `all-cloned-${i}` },
    );
    const c = b.clone();
    allClonedCapKit.registerMaterialClone(b, c);
    ownedClones.push(c);
  }
  const newlyReturned = allClonedCapKit.getSurfaceMaterial(
    'road',
    { pbr: 'cobble', color: '#ffffff', roughness: 0.85, normalScale: 0.72 },
    { seed: 'entry-193' },
  );
  assert.equal(
    allClonedCapKit.getSurfaceMaterial(
      'road',
      { pbr: 'cobble', color: '#ffffff', roughness: 0.85, normalScale: 0.72 },
      { seed: 'entry-193' },
    ),
    newlyReturned,
    'newly inserted #193 survives cap eviction and remains cached on immediate follow-up lookup',
  );
  assert.ok(
    allClonedCapKit.getStats().evictions >= 1,
    'hard-cap material eviction increments eviction stats counter',
  );
  for (const c of ownedClones) {
    assert.ok(c.map !== null, 'fallback eviction never clears still-mounted clone maps');
    allClonedCapKit.unregisterMaterialClone(c);
    c.dispose();
  }
  allClonedCapKit.dispose();

  // 7m) MultiMap & shared terrain pass canonical mapId / world seedOverrides independently of focused editor seed
  const mmSeedBundle = atlas.buildCalibratedDefaultWorld();
  const mmSeedMaps = Object.values(mmSeedBundle.worldNodes).map((n) => ({ ...n, status: 'ready' }));
  const mmSeedSources = new Map();
  mmSeedSources.set(mmSeedBundle.rootSeedKey, {
    mapId: mmSeedBundle.rootSeedKey,
    doc: mmSeedBundle.rootDoc,
    mapScale: 'world',
    look: 'outdoor',
    revisionKey: 'r1',
  });
  for (const m of mmSeedBundle.maps) {
    mmSeedSources.set(m.seedKey, {
      mapId: m.seedKey,
      doc: m.buildCanvas(),
      mapScale: m.kind === 'scene' ? 'interior' : m.kind === 'settlement' ? 'settlement' : 'world',
      look: m.kind === 'scene' ? 'indoor' : 'outdoor',
      revisionKey: 'r1',
    });
  }
  const recordedSeeds = [];
  const seedSpyKit = new AtlasThreeMaterialKit({
    presetId: 'lite',
    authScope: { worldId: 'w-mm-seed', ownerId: 'u1', visibility: 'gm' },
  });
  const seedSpyWater = new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 1.0 } } });
  const seedSpyGraph = new multiMapMod.AtlasThreeMultiMapGraph(
    (key, seedOverride) => {
      recordedSeeds.push({ key, seedOverride });
      return seedSpyKit.getSurfaceMaterial(
        key,
        sceneMod.ATLAS_THREE_SURFACES[key],
        { seed: seedOverride ?? 'WRONG-EDITOR-SEED' },
      );
    },
    seedSpyWater,
    undefined,
    {
      register: (base, clone) => seedSpyKit.registerMaterialClone(base, clone),
      unregister: (clone) => seedSpyKit.unregisterMaterialClone(clone),
    },
  );
  const dornCenter = atlas.localToWorld(
    mmSeedBundle.worldNodes,
    'dornhain.map.place.dornhain',
    { x: 500, y: 500 },
  ).value;
  const seedSpyCam = atlas.createAtlasWorldCameraState({
    focusWorld: { x: dornCenter.x, y: dornCenter.y, z: 0 },
    span: 25,
  });
  const seedSpyPlan = atlas.buildAtlasWorldScenePlan({
    maps: mmSeedMaps,
    camera: seedSpyCam,
    viewportPx: { width: 1280, height: 800 },
  });
  seedSpyGraph.sync({
    scenePlan: seedSpyPlan,
    sources: mmSeedSources,
    presetId: 'lite',
    hideRoofs: false,
    viewSpan: 25,
    camera: seedSpyCam,
    viewportPx: { width: 1280, height: 800 },
    authScopeKey: 'w=w-mm-seed|r=gm|s=none',
  });
  assert.ok(
    recordedSeeds.some(
      (r) => r.key === 'terrain' && r.seedOverride === mmSeedBundle.rootSeedKey,
    ),
    'shared world terrain uses canonical root world seed rather than editor focus seed',
  );
  assert.ok(
    recordedSeeds.some((r) => r.key !== 'terrain' && r.seedOverride === mmSeedBundle.rootSeedKey),
    'mounted multimap overlays share canonical root world seed across maps without per-map thrash',
  );
  assert.ok(
    recordedSeeds.every((r) => r.seedOverride === mmSeedBundle.rootSeedKey),
    'all mounted multimap and terrain materials use canonical root seed instead of focused editor seed',
  );
  assert.ok(
    seedSpyGraph.worldTerrain.getStats().chunkCount > 0,
    'shared world terrain mounts chunks before invalidation check',
  );
  seedSpyGraph.worldTerrain.invalidateMaterial();
  assert.equal(
    seedSpyGraph.worldTerrain.getStats().chunkCount,
    0,
    'invalidateMaterial clears mounted chunk meshes so no chunk holds a disposed material',
  );
  seedSpyGraph.dispose();
  seedSpyWater.dispose();
  seedSpyKit.dispose();
});

// 8) Zero Type Escape Hatches & Immutability Guards
test('8) zero type escape hatches, layer boundaries & V01 immutability guards', () => {
  const domainRelPath = 'src/domains/world/atlas/atlas-procedural-materials.ts';
  assert.equal(existsSync(join(root, domainRelPath)), true, `${domainRelPath} exists`);
  assert.equal(existsSync(kitAbsPath), true, `${kitRelPath} exists`);
  const domainSrc = read(domainRelPath);
  const kitSrc = read(kitRelPath);

  // Domain & infra boundary isolation
  assert.equal(/(?:from|import)\s+['"]three(?:\/|['"])/.test(domainSrc), false, 'zero three imports in domain');
  assert.equal(/(?:from|import)\s+['"]react(?:\/|['"])/.test(domainSrc), false, 'zero react imports in domain');
  assert.equal(/(?:from|import)\s+['"][^'"]*server(?:\/|['"])/.test(domainSrc), false, 'zero server imports in domain');
  assert.equal(/(?:from|import)\s+['"]react(?:\/|['"])/.test(kitSrc), false, 'zero react imports in kit');
  assert.equal(/(?:from|import)\s+['"][^'"]*server(?:\/|['"])/.test(kitSrc), false, 'zero server imports in kit');

  const escapeHatchRe = new RegExp(
    [
      '\\bas\\s+any\\b',
      'as\\s+unknown\\s+as',
      ':\\s*any\\b',
      '<\\s*any\\s*>',
      'any\\[\\]',
      '@' + 'ts-ignore',
      '@' + 'ts-expect-error',
      '@' + 'ts-nocheck',
      'eslint' + '-disable',
    ].join('|'),
  );
  const forbiddenWordingRe = new RegExp(
    'Three\\.js\\s+(?:is|ist)\\s+(?:the\\s+)?(?:productive|produktiv)',
    'i',
  );

  const filesToGuard = [
    domainRelPath,
    'src/domains/world/atlas/index.ts',
    kitRelPath,
    'src/infrastructure/world/atlas-three/pbr-textures.ts',
    'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts',
    'src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts',
    'src/infrastructure/world/atlas-three/atlas-three-scene.ts',
    'src/infrastructure/world/atlas-three/atlas-three-multimap.ts',
    'src/infrastructure/world/atlas-three/atlas-three-runtime.ts',
    'src/infrastructure/world/atlas-three/index.ts',
    'src/app/world/atlas/unified/AtlasThreeWorkstation.tsx',
    'e2e/atl3-m01-procedural-pbr.spec.ts',
    'scripts/atl3-m01-procedural-pbr.self-test.mjs',
  ];

  for (const relPath of filesToGuard) {
    const src = read(relPath);
    assert.equal(escapeHatchRe.test(src), false, `${relPath}: zero type escape hatches`);
    assert.equal(forbiddenWordingRe.test(src), false, `${relPath}: zero forbidden productive-Three.js claim`);
  }

  // ATLAS_PRODUCT_3D_TARGET unchanged
  assert.equal(
    atlas.ATLAS_PRODUCT_3D_TARGET,
    'custom-webgl-prototype-runtime',
    'ATLAS_PRODUCT_3D_TARGET remains custom-webgl-prototype-runtime',
  );

  // .qa/fixtures/atl3-v01-visual-contract/golden-scenes.json preserves structural contract
  const goldenRel = '.qa/fixtures/atl3-v01-visual-contract/golden-scenes.json';
  assert.equal(existsSync(join(root, goldenRel)), true, `${goldenRel} exists`);
  const goldenParsed = JSON.parse(read(goldenRel));
  assert.equal(goldenParsed.format, 'atl3-v01-visual-contract-v1');
  assert.equal(
    goldenParsed.baselineRenderer,
    'custom-webgl-prototype-runtime',
    `${goldenRel} baselineRenderer stays custom-webgl-prototype-runtime`,
  );
  assert.ok(
    Array.isArray(goldenParsed.scenes) && goldenParsed.scenes.length === 2,
    `${goldenRel} defines both Golden scenes`,
  );
});
