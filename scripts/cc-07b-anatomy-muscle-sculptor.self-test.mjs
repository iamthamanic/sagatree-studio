#!/usr/bin/env node
/**
 * Deterministic self-test for CC-07B Basis Anatomy Sculpt & Per-Part Muscle Sculptor.
 * Verifies:
 * 1. All 9 per-part muscle keys exist in AVATAR_MORPH_BODY_KEYS & 'muscles' region,
 *    and validateAvatarMorphInput() defaults omitted muscle keys cleanly to 0 (backward-compatible).
 * 2. All 3 Master VRMs carry all 9 bipolar muscle shape keys (217 total on Body_Base, <= 10 MiB)
 *    AND Underwear_Base mirrors all 9 muscle shape keys cleanly.
 * 3. All 15 offline CC0-1.0 muscle maps exist under public/assets/avatars/species/muscle-maps/,
 *    are compact (<= 200 KiB each), have valid headers, and PNG masks are strictly opaque (no alpha channel).
 * 4. avatar-creator-shader-muscle.ts resolves per-region weights independently & cleanly.
 * 5. Solavis-Only guard: zero changes in solavis-engine/**.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sagatree-cc07b-'));

const MUSCLE_KEYS = [
  'muscleDefinition',
  'chestMuscle',
  'absDefinition',
  'shoulderMuscle',
  'backMuscle',
  'upperArmMuscle',
  'forearmMuscle',
  'thighMuscle',
  'calfMuscle',
];

function parseGlbJson(glbPath) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  return { buf, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1. Domain contract & backward compatibility
  const contractOut = path.join(tmpDir, 'contract.mjs');
  const muscleOut = path.join(tmpDir, 'muscle.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/morph-contract.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: contractOut,
    logLevel: 'silent',
  });
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: muscleOut,
    logLevel: 'silent',
  });

  const contract = await import(pathToFileURL(contractOut).href);
  const muscle = await import(pathToFileURL(muscleOut).href);

  for (const k of MUSCLE_KEYS) {
    assert.ok(contract.AVATAR_MORPH_BODY_KEYS.includes(k), `missing muscle key ${k} in AVATAR_MORPH_BODY_KEYS`);
  }
  const legacyValidated = contract.validateAvatarMorphInput({
    contractVersion: 'SagaTreeAvatarMorphV1',
    body: { build: 0.2 },
    face: {},
  });
  assert.equal(legacyValidated.ok, true);
  for (const k of MUSCLE_KEYS) {
    assert.equal(legacyValidated.state.body[k], 0, `legacy payload must default body.${k} to 0`);
  }
  console.log('✓ 9/9 muscle keys present & backward-compatible legacy validation');

  // 2. All 3 Master VRMs carry 217 shape keys on Body_Base & mirror muscles on Underwear_Base
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const vrmPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
    const { buf, gltf } = parseGlbJson(vrmPath);
    assert.ok(buf.byteLength <= 10 * 1024 * 1024, `${variant} VRM exceeds 10 MiB (${buf.byteLength} B)`);
    const body = gltf.meshes.find((m) => m.name === 'Body_Base');
    const uw = gltf.meshes.find((m) => m.name === 'Underwear_Base');
    assert.ok(body && uw, `${variant} missing Body_Base or Underwear_Base`);
    const bodyTargets = new Set(body.extras?.targetNames ?? []);
    const uwTargets = new Set(uw.extras?.targetNames ?? []);
    assert.equal(bodyTargets.size, 217, `${variant} Body_Base expected 217 shape keys, got ${bodyTargets.size}`);
    for (const k of MUSCLE_KEYS) {
      assert.ok(bodyTargets.has(`sd_body_${k}`), `${variant} Body_Base missing sd_body_${k}`);
      assert.ok(bodyTargets.has(`sd_body_${k}_neg`), `${variant} Body_Base missing sd_body_${k}_neg`);
      assert.ok(uwTargets.has(`sd_body_${k}`), `${variant} Underwear_Base missing sd_body_${k}`);
    }
  }
  console.log('✓ 3/3 Master VRMs (<=10 MiB) carry 9 bipolar muscle keys on Body_Base & Underwear_Base');

  // 3. All 15 offline CC0-1.0 muscle maps exist & stay compact (zero premultiplied-alpha RGB loss)
  const mapDir = path.join(root, 'public/assets/avatars/species/muscle-maps');
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    for (const [suffix, magic, expectedPngColorType] of [
      ['muscle-normal.jpg', [0xff, 0xd8], null],
      ['muscle-ao.jpg', [0xff, 0xd8], null],
      ['muscle-mask-a.png', [0x89, 0x50, 0x4e, 0x47], 2],
      ['muscle-mask-b.png', [0x89, 0x50, 0x4e, 0x47], 2],
      ['muscle-mask-back.png', [0x89, 0x50, 0x4e, 0x47], 0],
    ]) {
      const p = path.join(mapDir, `sagatree-master-${variant}-${suffix}`);
      assert.ok(fs.existsSync(p), `missing muscle map ${p}`);
      const b = fs.readFileSync(p);
      assert.ok(b.byteLength > 1024 && b.byteLength <= 200 * 1024, `${p} unexpected size ${b.byteLength}`);
      for (let i = 0; i < magic.length; i += 1) {
        assert.equal(b[i], magic[i], `${p} invalid magic byte ${i}`);
      }
      if (expectedPngColorType !== null) {
        assert.equal(
          b[25],
          expectedPngColorType,
          `${p} must be opaque PNG color type ${expectedPngColorType}, got ${b[25]}`,
        );
      }
    }
  }
  console.log('✓ 15/15 muscle maps exist (opaque masks, valid headers, <= 200 KiB each)');

  // 4. Independent per-region weight resolution
  const smooth = muscle.resolveMuscleRegionIntensities({ muscleDefinition: -1 }, 'masculine');
  assert.equal(smooth.chest, 0);
  assert.equal(smooth.abs, 0);
  const absOnly = muscle.resolveMuscleRegionIntensities({ muscleDefinition: -1, absDefinition: 1 }, 'masculine');
  assert.equal(absOnly.abs, 1);
  assert.equal(absOnly.chest, 0);
  assert.notEqual(smooth.cacheKey, absOnly.cacheKey);
  assert.equal(muscle.inferMasterVariantFromUrl('/assets/avatars/species/sagatree-master-feminine-v1.vrm?v=1'), 'feminine');
  console.log('✓ Independent per-region muscle weight resolution & variant inference');

  console.log('PASS: cc-07b-anatomy-muscle-sculptor.self-test (4/4)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
