#!/usr/bin/env node
/**
 * cc-05a-sculptor-metrics.self-test — Deterministic verification for Paket A:
 * - 66 anatomical morph keys (27 body + 39 face) in domain + all 3 master VRMs (199 shape keys)
 * - cm/% round-trips, Age (0..1000 Jahre) <-> sd_age, Height (0.45..5.00 m) <-> D&D size bands
 * - 8 CC0-1.0 face-preset WebP thumbnails present & non-empty
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'cc05a-sculptor-test-'));

try {
  const out = path.join(tmpDir, 'avatar-domain.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: out,
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(out).href);

  // 1. Key counts & measurement spec parity
  assert.equal(mod.AVATAR_MORPH_BODY_KEYS.length, 27, 'expected 27 body morph keys');
  assert.equal(mod.AVATAR_MORPH_FACE_KEYS.length, 39, 'expected 39 face morph keys');
  for (const k of [...mod.AVATAR_MORPH_BODY_KEYS, ...mod.AVATAR_MORPH_FACE_KEYS]) {
    assert.ok(mod.AVATAR_MORPH_MEASUREMENT_SPECS[k], `missing measurement spec for ${k}`);
    const cmZero = mod.morphToCm(k, 0);
    assert.ok(Math.abs(mod.cmToMorph(k, cmZero)) < 0.02, `cm round-trip neutral for ${k}`);
    const cmMax = mod.morphToCm(k, 1);
    assert.ok(mod.cmToMorph(k, cmMax) > 0.95, `cm round-trip +1 for ${k}`);
  }
  assert.equal(mod.morphToPercent(-0.5), -50);
  assert.equal(mod.percentToMorph(75), 0.75);
  console.log('✓ 66 morph keys (27 body + 39 face) & cm/% round-trips');

  // 2. Age (0..1000 years) <-> sd_age (0..1)
  assert.equal(mod.ageYearsToMorphWeight(0), 0);
  assert.equal(mod.ageYearsToMorphWeight(20), 0);
  assert.ok(mod.ageYearsToMorphWeight(90) > 0.9 && mod.ageYearsToMorphWeight(90) < 0.94);
  assert.equal(mod.ageYearsToMorphWeight(1000), 1);
  assert.equal(mod.getAgeStageLabelDe(10), 'Kind');
  assert.equal(mod.getAgeStageLabelDe(420), 'Uralt');
  const vAge = mod.validateAvatarMorphInput({ ageYears: 420 }).state;
  assert.equal(vAge.ageYears, 420);
  assert.ok((vAge.age ?? 0) > 0.94);
  const vLegacyAge = mod.validateAvatarMorphInput({ age: 0.5 }).state;
  assert.ok((vLegacyAge.ageYears ?? 0) >= 55 && (vLegacyAge.ageYears ?? 0) <= 62);
  console.log('✓ ageYears (0..1000) <-> sd_age validation & stage labels');

  // 3. Height (0.45..5.00 m) <-> D&D size bands
  assert.equal(mod.resolveDndSizeBand(0.6).id, 'tiny');
  assert.equal(mod.resolveDndSizeBand(1.1).id, 'small');
  assert.equal(mod.resolveDndSizeBand(1.75).id, 'medium');
  assert.equal(mod.resolveDndSizeBand(2.9).id, 'large');
  assert.equal(mod.resolveDndSizeBand(4.8).id, 'huge');
  assert.equal(mod.clampHeightMeters(99), 5.0);
  assert.equal(mod.clampHeightMeters(0.1), 0.45);
  const vHeight = mod.validateAvatarMorphInput({ heightMeters: 4.5 }).state;
  assert.equal(vHeight.heightMeters, 4.5);
  assert.equal(mod.createDefaultAvatarMorphState().heightMeters, undefined, 'default morph keeps heightMeters unset for species stature scaling');
  const vBadAge = mod.validateAvatarMorphInput({ ageYears: Number.NaN, age: 0.5 }).state;
  assert.ok((vBadAge.age ?? 0) === 0.5 && (vBadAge.ageYears ?? 0) >= 55, 'invalid ageYears preserves valid legacy age');
  assert.equal(mod.morphWeightToAgeYears(0), 20, 'morphWeightToAgeYears is monotonic near 0');
  const mergedNoClobber = mod.mergeAvatarMorphPresets({ heightMeters: 2.1, ageYears: 80 }, { body: { height: undefined } });
  assert.equal(mergedNoClobber.heightMeters, 2.1, 'explicit undefined body.height must not clobber base heightMeters');
  assert.equal(mergedNoClobber.ageYears, 80, 'partial overlay preserves base ageYears');
  console.log('✓ heightMeters (0.45..5.00 m) <-> D&D size bands, species stature safety & merge invariants');

  // 4. All 3 packed Master VRMs carry all 66*2 bipolar shape keys (199 total)
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const vrmPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
    const buf = fs.readFileSync(vrmPath);
    assert.ok(buf.byteLength <= 10 * 1024 * 1024, `${variant} VRM exceeds 10 MiB (${buf.byteLength} B)`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const bodyMesh = gltf.meshes.find((m) => m.name === 'Body_Base');
    assert.ok(bodyMesh, `${variant} missing Body_Base`);
    const targetNames = new Set(bodyMesh.extras?.targetNames ?? []);
    for (const k of mod.AVATAR_MORPH_BODY_KEYS) {
      assert.ok(targetNames.has(`sd_body_${k}`), `${variant} missing sd_body_${k}`);
      assert.ok(targetNames.has(`sd_body_${k}_neg`), `${variant} missing sd_body_${k}_neg`);
    }
    for (const k of mod.AVATAR_MORPH_FACE_KEYS) {
      assert.ok(targetNames.has(`sd_face_${k}`), `${variant} missing sd_face_${k}`);
      assert.ok(targetNames.has(`sd_face_${k}_neg`), `${variant} missing sd_face_${k}_neg`);
    }
    assert.ok(targetNames.has('sd_age'), `${variant} missing sd_age`);
    assert.equal(targetNames.size, 199, `${variant} expected 199 morph targetNames (66*2+1+6+8+52), got ${targetNames.size}`);
  }
  console.log('✓ 3/3 Master VRMs carry all 66 bipolar morphs (199 shape keys, <= 10 MiB)');

  // 5. All 8 face-preset WebP thumbnails & tooltip descriptions
  assert.equal(mod.FACE_PRESET_CATALOG.length, 8);
  for (const preset of mod.FACE_PRESET_CATALOG) {
    assert.ok(preset.effectDe && preset.effectDe.length > 10, `missing effectDe for ${preset.id}`);
    const thumbAbs = path.join(root, 'public', preset.thumbnailPath.replace(/^\//, ''));
    assert.ok(fs.existsSync(thumbAbs), `missing thumbnail: ${thumbAbs}`);
    assert.ok(fs.statSync(thumbAbs).size > 500, `thumbnail too small: ${thumbAbs}`);
  }
  console.log('✓ 8/8 face-preset WebP thumbnails & effectDe tooltips');
  console.log('PASS: cc-05a-sculptor-metrics.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
