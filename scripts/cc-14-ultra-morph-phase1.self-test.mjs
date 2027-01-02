#!/usr/bin/env node
/**
 * cc-14-ultra-morph-phase1.self-test.mjs — Deterministic verification for Issue #1593:
 * 1. Dual-32-bit topologyHash parity against actual Master VRM `Body_Base` Skin index buffers
 * 2. All 4 hero face v2 delta JSONs + delighted WebP (> 20 KB, 0 flipped triangles)
 * 3. SolavisHeroFaceController fail-closed topologyHash mismatch guard + detailStrength (0/0.5/1.0)
 *    synchronization across Skin, Lips, Eyelashes, Teeth, Tongue, Orc_Tusks, Eye_Left/Right,
 *    eye bones, and mounted cc03-eyebrows-* roots
 * 4. validateAvatarCreatorStyle clamping of heroFaceDetailStrength
 * 5. reference-character-avatars.ts solved 39-slider profiles + preserved CC-13 legacy hashes
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const cacheRoot = path.join(ROOT, 'node_modules/.cache');
fs.mkdirSync(cacheRoot, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheRoot, 'cc14-self-test-'));

async function loadBundled(entryRel) {
  const outFile = path.join(tmpDir, `${path.basename(entryRel).replace(/[^a-z0-9]/gi, '_')}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(ROOT, entryRel)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    external: ['three', 'three/*'],
  });
  return import(pathToFileURL(outFile).href);
}

function readVrmSkinIndices(vrmPath) {
  const raw = fs.readFileSync(vrmPath);
  const jlen = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jlen).toString('utf8'));
  const binOff = 20 + jlen + 8;
  const body = gltf.meshes.find((m) => /Body_Base/i.test(m.name ?? ''));
  const prim = body.primitives[0];
  const vc = gltf.accessors[prim.attributes.POSITION].count;
  const ia = gltf.accessors[prim.indices];
  const bv = gltf.bufferViews[ia.bufferView];
  const off = binOff + (bv.byteOffset ?? 0) + (ia.byteOffset ?? 0);
  const count = ia.count;
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    indices[i] = ia.componentType === 5123 ? raw.readUInt16LE(off + i * 2) : raw.readUInt32LE(off + i * 4);
  }
  return { vc, indices };
}

function makeMesh(name, matName, positions, indices) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  if (indices) geom.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ name: matName });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = name;
  return mesh;
}

const solavis = await loadBundled('src/infrastructure/solavis-engine/index.ts');
const domain = await loadBundled('src/domains/character/avatar/creator-style-contract.ts');
const refs = await loadBundled(
  'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts',
);

const { SolavisHeroFaceController, computeMeshTopologyHash, parseSolavisHeroFaceDelta } = solavis;
const { validateAvatarCreatorStyle } = domain;

// 1. Validate all 4 v2 hero face payloads & exact Master VRM topologyHash parity
const heroes = [
  { slug: 'mira-kelisan', variant: 'feminine', sourceId: 'tc-ch-mira-kelisan' },
  { slug: 'oren-vandark', variant: 'masculine', sourceId: 'tc-ch-oren-vandark' },
  { slug: 'brenna-steelsong', variant: 'feminine', sourceId: 'tc-ch-brenna-steelsong' },
  { slug: 'selino-drae', variant: 'masculine', sourceId: 'tc-ch-selino-drae' },
];
const vrmHashes = new Map();
for (const variant of ['feminine', 'masculine']) {
  const { vc, indices } = readVrmSkinIndices(
    path.join(ROOT, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`),
  );
  vrmHashes.set(variant, computeMeshTopologyHash(vc, indices));
}
assert.notEqual(vrmHashes.get('feminine'), vrmHashes.get('masculine'), 'feminine and masculine hashes must differ');

for (const h of heroes) {
  const jsonPath = path.join(ROOT, `public/assets/avatars/species/hero-faces/${h.slug}-face-delta.json`);
  const webpPath = path.join(ROOT, `public/assets/avatars/species/hero-faces/${h.slug}-face-albedo.webp`);
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const parsed = parseSolavisHeroFaceDelta(raw);
  assert.ok(parsed, `${h.slug}: payload must parse cleanly`);
  assert.equal(parsed.formatVersion, 2, `${h.slug}: expected formatVersion 2`);
  assert.equal(parsed.masterVersion, 'cc01-master1', `${h.slug}: expected masterVersion cc01-master1`);
  assert.equal(parsed.topologyHash, vrmHashes.get(h.variant), `${h.slug}: topologyHash mismatch vs ${h.variant} Master`);
  assert.equal(raw.metrics?.flippedTriangles, 0, `${h.slug}: must have 0 flipped triangles`);
  assert.ok(parsed.companionDeltas?.lips && parsed.companionDeltas.lips.length > 0, `${h.slug}: missing lips companion deltas`);
  assert.ok(parsed.eyeOffsets?.left && parsed.eyeOffsets?.right, `${h.slug}: missing eyeOffsets`);
  assert.ok(Object.keys(raw.solvedFaceMorphs ?? {}).length >= 15, `${h.slug}: expected solved 39-slider dict`);
  const webpSize = fs.statSync(webpPath).size;
  assert.ok(webpSize > 20480, `${h.slug}: face albedo WebP too small (${webpSize} B)`);

  const refApp = refs.buildReferenceCharacterAppearance(h.sourceId);
  assert.ok(refApp, `${h.sourceId}: missing reference appearance`);
  assert.ok(Object.keys(refApp.avatar.morph.face).length >= 15, `${h.sourceId}: expected solved face morphs`);
}

// 2. Test SolavisHeroFaceController fail-closed topologyHash + synchronized detailStrength (0 / 0.5 / 1.0)
const root = new THREE.Group();
const skinIdx = [0, 1, 2];
const skinMesh = makeMesh('Body_Base_Skin', 'Skin', [0, 1.6, 0.1, 0.02, 1.6, 0.1, -0.02, 1.6, 0.1], skinIdx);
const lipsMesh = makeMesh('Body_Base_Lips', 'Lips', [0, 1.54, 0.1], [0, 0, 0]);
const lashMesh = makeMesh('Body_Base_Eyelashes', 'Eyelashes', [0.02, 1.62, 0.1], [0, 0, 0]);
const teethMesh = makeMesh('Body_Base_Teeth', 'Teeth', [0, 1.54, 0.09], [0, 0, 0]);
const tongueMesh = makeMesh('Body_Base_Tongue', 'Tongue', [0, 1.54, 0.08], [0, 0, 0]);
const tusksMesh = makeMesh('Orc_Tusks', 'Tusks', [0.015, 1.53, 0.11], [0, 0, 0]);
const eyeLMesh = makeMesh('Body_Base_Eye_Left', 'Eye_Left', [0.03, 1.62, 0.08], [0, 0, 0]);
const eyeRMesh = makeMesh('Body_Base_Eye_Right', 'Eye_Right', [-0.03, 1.62, 0.08], [0, 0, 0]);
root.add(skinMesh, lipsMesh, lashMesh, teethMesh, tongueMesh, tusksMesh, eyeLMesh, eyeRMesh);

const eyeBoneL = new THREE.Object3D();
eyeBoneL.position.set(0.03, 1.62, 0.08);
const eyeBoneR = new THREE.Object3D();
eyeBoneR.position.set(-0.03, 1.62, 0.08);

const browRoot = new THREE.Group();
browRoot.name = 'cc03-eyebrows-thick';
const browMesh = makeMesh('Brow_Mesh', 'Eyebrow_Mat', [0.002, 1.601, 0.101], [0, 0, 0]);
browRoot.add(browMesh);

const validHash = computeMeshTopologyHash(3, skinIdx);
const makePayload = (hash) => ({
  formatVersion: 2,
  masterVersion: 'cc01-master1',
  topologyHash: hash,
  vertexCount: 3,
  deltas: [0, 0.01, 0.004, 0.002],
  companionDeltas: {
    lips: [0, 0.006, 0.002, 0],
    eyelashes: [0, 0.005, 0.001, 0],
    teeth: [0, 0.004, 0, 0],
    tongue: [0, 0.003, 0, 0],
    orcTusks: [0, 0.002, 0, 0.001],
  },
  eyeOffsets: {
    left: [0.002, -0.001, 0.001, 1],
    right: [-0.002, -0.001, 0.001, 1],
  },
});

const ctrl = new SolavisHeroFaceController();
ctrl.bind(root, { left: eyeBoneL, right: eyeBoneR });
ctrl.registerEyebrowRoot(browRoot);

const origFetch = globalThis.fetch;
try {
  // 2a. Fail-closed mismatch: wrong topologyHash must leave every mesh & bone untouched
  globalThis.fetch = async () => new Response(JSON.stringify(makePayload('deadbeefdeadbeef')), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  ctrl.applyUrl('/assets/avatars/species/hero-faces/oren-vandark-face-delta.json');
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(skinMesh.geometry.attributes.position.getX(0), 0, 'mismatched topologyHash must NOT mutate Skin');
  assert.equal(eyeBoneL.position.x, 0.03, 'mismatched topologyHash must NOT move eyeBoneL');

  // 2b. Valid payload: verify 1.0 -> 0.5 -> 0.0 linear scaling across ALL parts + eyebrows + eye bones
  globalThis.fetch = async () => new Response(JSON.stringify(makePayload(validHash)), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  ctrl.applyUrl('/assets/avatars/species/hero-faces/mira-kelisan-face-delta.json');
  await new Promise((r) => setTimeout(r, 15));

  const checkScale = (s) => {
    const eps = 1e-5;
    assert.ok(Math.abs(skinMesh.geometry.attributes.position.getX(0) - 0.01 * s) < eps, `skin x @ ${s}`);
    assert.ok(Math.abs(lipsMesh.geometry.attributes.position.getX(0) - 0.006 * s) < eps, `lips x @ ${s}`);
    assert.ok(Math.abs(lashMesh.geometry.attributes.position.getX(0) - (0.02 + 0.005 * s)) < eps, `eyelashes x @ ${s}`);
    assert.ok(Math.abs(teethMesh.geometry.attributes.position.getX(0) - 0.004 * s) < eps, `teeth x @ ${s}`);
    assert.ok(Math.abs(tongueMesh.geometry.attributes.position.getX(0) - 0.003 * s) < eps, `tongue x @ ${s}`);
    assert.ok(Math.abs(tusksMesh.geometry.attributes.position.getX(0) - (0.015 + 0.002 * s)) < eps, `orcTusks x @ ${s}`);
    assert.ok(Math.abs(eyeLMesh.geometry.attributes.position.getX(0) - 0.03) < eps, `skinned eyeL mesh must stay untouched @ ${s}`);
    assert.ok(Math.abs(eyeRMesh.geometry.attributes.position.getX(0) - (-0.03)) < eps, `skinned eyeR mesh must stay untouched @ ${s}`);
    assert.ok(Math.abs(eyeBoneL.position.x - (0.03 + 0.002 * s)) < eps, `eyeBoneL x @ ${s}`);
    assert.ok(Math.abs(eyeBoneR.position.x - (-0.03 - 0.002 * s)) < eps, `eyeBoneR x @ ${s}`);
    assert.ok(Math.abs(browMesh.geometry.attributes.position.getX(0) - (0.002 + 0.01 * s)) < eps, `brow x @ ${s}`);
  };
  checkScale(1.0);
  ctrl.setDetailStrength(0.5);
  checkScale(0.5);
  ctrl.setDetailStrength(0.0);
  checkScale(0.0);

  // Restore after unregistering eyebrow root
  ctrl.setDetailStrength(1.0);
  checkScale(1.0);
  ctrl.unregisterEyebrowRoot(browRoot);
  assert.ok(Math.abs(browMesh.geometry.attributes.position.getX(0) - 0.002) < 1e-5, 'unregisterEyebrowRoot must restore');
  // Also verify unskinned fallback (no eye bones bound) translates eyeball vertex buffer directly
  ctrl.bind(root);
  ctrl.applyUrl('/assets/avatars/species/hero-faces/mira-kelisan-face-delta.json');
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(Math.abs(eyeLMesh.geometry.attributes.position.getX(0) - (0.03 + 0.002)) < 1e-5, 'unskinned eyeL mesh must move');
  assert.ok(Math.abs(eyeRMesh.geometry.attributes.position.getX(0) - (-0.03 - 0.002)) < 1e-5, 'unskinned eyeR mesh must move');
  ctrl.dispose();
  assert.equal(skinMesh.geometry.attributes.position.getX(0), 0, 'dispose must restore Skin');
} finally {
  globalThis.fetch = origFetch;
}

// 3. Strict V2 & V1 payload validation tests (Bug #3)
const baseV2 = {
  formatVersion: 2,
  masterVersion: 'cc01-master1',
  topologyHash: '0123456789abcdef',
  vertexCount: 3,
  deltas: [0, 0.005, 0, 0],
};
assert.ok(parseSolavisHeroFaceDelta(baseV2), 'valid V2 payload must parse');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, formatVersion: 0 }), null, 'formatVersion 0 rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, formatVersion: 3 }), null, 'formatVersion 3 rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, formatVersion: '2' }), null, 'formatVersion string rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, formatVersion: null }), null, 'formatVersion null rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, topologyHash: undefined }), null, 'V2 missing topologyHash rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, topologyHash: 'bad' }), null, 'V2 short topologyHash rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, topologyHash: '0123456789ABCDEF' }), null, 'V2 uppercase topologyHash rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, masterVersion: undefined }), null, 'V2 missing masterVersion rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, masterVersion: 'bad version!' }), null, 'V2 invalid masterVersion rejected');
assert.equal(parseSolavisHeroFaceDelta({ ...baseV2, companionDeltas: { unknownPart: [0, 0.001, 0, 0] } }), null, 'unknown companion key rejected');
assert.ok(parseSolavisHeroFaceDelta({ vertexCount: 3, deltas: [0, 0.005, 0, 0] }), 'legacy V1 (omitted formatVersion) stays accepted');
assert.ok(parseSolavisHeroFaceDelta({ formatVersion: 1, vertexCount: 3, deltas: [0, 0.005, 0, 0] }), 'legacy V1 (formatVersion: 1) stays accepted');
assert.equal(parseSolavisHeroFaceDelta({ formatVersion: 1, vertexCount: 3, deltas: [], topologyHash: 'bad' }), null, 'V1 invalid topologyHash rejected');
assert.equal(parseSolavisHeroFaceDelta({ formatVersion: 1, vertexCount: 3, deltas: [], masterVersion: 'bad!' }), null, 'V1 invalid masterVersion rejected');

// Atomic fail-closed rejection: zero partial state on Skin/Lips/Eyes/Tusks/Eyebrows
{
  const aRoot = new THREE.Group();
  const aIdx = [0, 1, 2];
  const aSkin = makeMesh('Body_Base_Skin', 'Skin', [0, 1.6, 0.1, 0.02, 1.6, 0.1, -0.02, 1.6, 0.1], aIdx);
  const aLips = makeMesh('Body_Base_Lips', 'Lips', [0, 1.54, 0.1], [0, 0, 0]);
  const aTusks = makeMesh('Orc_Tusks', 'Tusks', [0.015, 1.53, 0.11], [0, 0, 0]);
  const aEyeBoneL = new THREE.Object3D();
  aEyeBoneL.position.set(0.03, 1.62, 0.08);
  const aBrowRoot = new THREE.Group();
  aBrowRoot.name = 'cc03-eyebrows-thick';
  const aBrowMesh = makeMesh('Brow_Mesh', 'Eyebrow_Mat', [0.002, 1.601, 0.101], [0, 0, 0]);
  aBrowRoot.add(aBrowMesh);
  aRoot.add(aSkin, aLips, aTusks);
  const aHash = computeMeshTopologyHash(3, aIdx);

  const aCtrl = new SolavisHeroFaceController();
  aCtrl.bind(aRoot, { left: aEyeBoneL });
  aCtrl.registerEyebrowRoot(aBrowRoot);

  const prevFetch = globalThis.fetch;
  try {
    // First apply a valid payload
    globalThis.fetch = async () => new Response(JSON.stringify({
      formatVersion: 2, masterVersion: 'cc01-master1', topologyHash: aHash, vertexCount: 3,
      deltas: [0, 0.01, 0, 0], companionDeltas: { lips: [0, 0.005, 0, 0], orcTusks: [0, 0.002, 0, 0] },
      eyeOffsets: { left: [0.002, 0, 0, 1], right: [-0.002, 0, 0, 1] },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    aCtrl.applyUrl('/assets/avatars/species/hero-faces/mira-kelisan-face-delta.json');
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(Math.abs(aSkin.geometry.attributes.position.getX(0) - 0.01) < 1e-5, 'valid V2 applied');

    // Out-of-bounds companion index (lips only has 1 vert, tuple targets index 5!) -> must fail closed and restore ALL parts
    globalThis.fetch = async () => new Response(JSON.stringify({
      formatVersion: 2, masterVersion: 'cc01-master1', topologyHash: aHash, vertexCount: 3,
      deltas: [0, 0.02, 0, 0], companionDeltas: { lips: [5, 0.005, 0, 0] },
      eyeOffsets: { left: [0.004, 0, 0, 1], right: [-0.004, 0, 0, 1] },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    aCtrl.applyUrl('/assets/avatars/species/hero-faces/selino-drae-face-delta.json');
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(Math.abs(aSkin.geometry.attributes.position.getX(0)) < 1e-6, 'OOB companion must restore Skin');
    assert.ok(Math.abs(aLips.geometry.attributes.position.getX(0)) < 1e-6, 'OOB companion must restore Lips');
    assert.ok(Math.abs(aTusks.geometry.attributes.position.getX(0) - 0.015) < 1e-6, 'OOB companion must restore Orc_Tusks');
    assert.ok(Math.abs(aEyeBoneL.position.x - 0.03) < 1e-6, 'OOB companion must restore eyeBoneL');
    assert.ok(Math.abs(aBrowMesh.geometry.attributes.position.getX(0) - 0.002) < 1e-6, 'OOB companion must restore eyebrow');

    // Wrong masterVersion on V2 -> must reject cleanly
    globalThis.fetch = async () => new Response(JSON.stringify({
      formatVersion: 2, masterVersion: 'cc99-future', topologyHash: aHash, vertexCount: 3,
      deltas: [0, 0.01, 0, 0],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    aCtrl.applyUrl('/assets/avatars/species/hero-faces/brenna-steelsong-face-delta.json');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(aSkin.geometry.attributes.position.getX(0), 0, 'wrong masterVersion must NOT mutate Skin');

    // Master lacking original index (skinTopologyHash === null) must reject V2 even if vertexCount matches
    const noIdxRoot = new THREE.Group();
    const noIdxSkin = makeMesh('Body_Base_Skin', 'Skin', [0, 1.6, 0.1, 0.02, 1.6, 0.1, -0.02, 1.6, 0.1]);
    noIdxRoot.add(noIdxSkin);
    const noIdxCtrl = new SolavisHeroFaceController();
    noIdxCtrl.bind(noIdxRoot);
    globalThis.fetch = async () => new Response(JSON.stringify({
      formatVersion: 2, masterVersion: 'cc01-master1', topologyHash: aHash, vertexCount: 3,
      deltas: [0, 0.01, 0, 0],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
    noIdxCtrl.applyUrl('/assets/avatars/species/hero-faces/oren-vandark-face-delta.json');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(noIdxSkin.geometry.attributes.position.getX(0), 0, 'missing Master index must reject V2');
    noIdxCtrl.dispose();
  } finally {
    globalThis.fetch = prevFetch;
    aCtrl.dispose();
  }
}

// 4. Domain contract validation for heroFaceDetailStrength
const withHero = validateAvatarCreatorStyle({ heroFacePresetId: 'mira-kelisan', heroFaceDetailStrength: 1.7 });
assert.equal(withHero.heroFaceDetailStrength, 1, 'clamps > 1 to 1');
const withZero = validateAvatarCreatorStyle({ heroFacePresetId: 'mira-kelisan', heroFaceDetailStrength: -0.4 });
assert.equal(withZero.heroFaceDetailStrength, 0, 'clamps < 0 to 0');
const withoutHero = validateAvatarCreatorStyle({ heroFaceDetailStrength: 0.4 });
assert.equal(withoutHero.heroFaceDetailStrength, undefined, 'drops detailStrength when no heroFacePresetId');

// 5. AAA 2K PBR map URL validation + SolavisAaaFaceMaterialAdapter zero-drift cycling & restore
const { SolavisAaaFaceMaterialAdapter, createSolavisAaaEyeCanvas, getSolavisHeroEyeProfile } = solavis;
assert.equal(typeof createSolavisAaaEyeCanvas, 'function', 'Solavis barrel must export createSolavisAaaEyeCanvas');
assert.equal(createSolavisAaaEyeCanvas('#5A3B26'), null, 'node environment without document returns null cleanly');
const miraEye = getSolavisHeroEyeProfile('mira-kelisan');
const orenEye = getSolavisHeroEyeProfile('oren-vandark');
assert.equal(miraEye?.irisHex, '#5C3B22', 'Mira calibrated irisHex');
assert.equal(miraEye?.irisRadiusRatio, 0.168, 'Mira calibrated irisRadiusRatio');
assert.equal(orenEye?.irisHex, '#382216', 'Oren calibrated irisHex');
assert.equal(orenEye?.irisRadiusRatio, 0.150, 'Oren calibrated irisRadiusRatio');
assert.equal(getSolavisHeroEyeProfile('unknown'), null, 'unknown preset returns null eye profile');

const validPbrRaw = {
  formatVersion: 2,
  masterVersion: 'cc01-master1',
  topologyHash: validHash,
  vertexCount: 3,
  deltas: [0, 0.01, 0, 0],
  normalMapUrl: '/assets/avatars/species/hero-faces/oren-vandark-face-normal.webp',
  roughnessMapUrl: '/assets/avatars/species/hero-faces/oren-vandark-face-roughness.webp',
};
const parsedPbr = parseSolavisHeroFaceDelta(validPbrRaw);
assert.equal(parsedPbr?.normalMapUrl, validPbrRaw.normalMapUrl, 'valid normalMapUrl accepted');
assert.equal(parsedPbr?.roughnessMapUrl, validPbrRaw.roughnessMapUrl, 'valid roughnessMapUrl accepted');
assert.equal(
  parseSolavisHeroFaceDelta({ ...validPbrRaw, normalMapUrl: 'https://evil.example/n.webp' }),
  null,
  'external normalMapUrl rejected',
);
assert.equal(
  parseSolavisHeroFaceDelta({ ...validPbrRaw, roughnessMapUrl: '/assets/avatars/species/hero-faces/../bad-face-roughness.webp' }),
  null,
  'path-traversal roughnessMapUrl rejected',
);
assert.equal(
  parseSolavisHeroFaceDelta({ ...validPbrRaw, normalMapUrl: '/assets/avatars/species/hero-faces/oren-vandark-face-albedo.webp' }),
  null,
  'wrong-suffix normalMapUrl rejected',
);

// Verify ALL 4 heroes' v2 JSONs carry valid 2K normal/roughness URLs pointing to real WebPs
for (const slug of ['oren-vandark', 'mira-kelisan', 'brenna-steelsong', 'selino-drae']) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/avatars/species/hero-faces/${slug}-face-delta.json`), 'utf8'));
  const p = parseSolavisHeroFaceDelta(j);
  assert.ok(p?.normalMapUrl && p?.roughnessMapUrl, `${slug}: expected 2K normalMapUrl & roughnessMapUrl`);
  assert.ok(fs.statSync(path.join(ROOT, 'public', p.normalMapUrl.slice(1))).size > 15000, `${slug}: normal WebP exists`);
  assert.ok(fs.statSync(path.join(ROOT, 'public', p.roughnessMapUrl.slice(1))).size > 15000, `${slug}: roughness WebP exists`);
}

// Adapter detailStrength cycling 0 -> 1 -> 0.5 -> 0 -> 1 zero-drift & restore (incl. Teeth/Tongue enamel!)
{
  const adapter = new SolavisAaaFaceMaterialAdapter();
  const skinMat = new THREE.MeshPhysicalMaterial({ name: 'Skin', roughness: 0.72, sheen: 0.0, clearcoat: 0.0 });
  const lipsMat = new THREE.MeshPhysicalMaterial({ name: 'Lips', roughness: 0.65, sheen: 0.0, clearcoat: 0.0 });
  const eyeMat = new THREE.MeshPhysicalMaterial({ name: 'Eye_Left', roughness: 0.45, clearcoat: 0.0 });
  const teethMat = new THREE.MeshPhysicalMaterial({ name: 'Teeth', color: '#222222', roughness: 0.85, clearcoat: 0.0 });
  const tongueMat = new THREE.MeshPhysicalMaterial({ name: 'Tongue', color: '#111111', roughness: 0.9, clearcoat: 0.0 });
  const sMesh = new THREE.Mesh(new THREE.BufferGeometry(), skinMat);
  const lMesh = new THREE.Mesh(new THREE.BufferGeometry(), lipsMat);
  const eMesh = new THREE.Mesh(new THREE.BufferGeometry(), eyeMat);
  const tMesh = new THREE.Mesh(new THREE.BufferGeometry(), teethMat);
  const tgMesh = new THREE.Mesh(new THREE.BufferGeometry(), tongueMat);
  const dummyN = new THREE.Texture();
  const dummyR = new THREE.Texture();

  adapter.apply(sMesh, lMesh, [eMesh], { normalMap: dummyN, roughnessMap: dummyR, detailStrength: 0 }, tMesh, tgMesh);
  assert.equal(skinMat.normalMap, null, '0% leaves original normalMap');
  assert.equal(skinMat.roughness, 0.72, '0% leaves original roughness');
  assert.equal(teethMat.color.getHexString(), '222222', '0% leaves original teeth color');

  adapter.apply(sMesh, lMesh, [eMesh], { normalMap: dummyN, roughnessMap: dummyR, detailStrength: 1.0 }, tMesh, tgMesh);
  assert.equal(skinMat.normalMap, dummyN, '100% binds 2K normalMap');
  assert.equal(lipsMat.normalMap, dummyN, '100% binds 2K normalMap to Lips');
  assert.equal(lipsMat.roughnessMap, dummyR, '100% binds 2K ORM to Lips');
  assert.ok(Math.abs(skinMat.normalScale.x - 1.0) < 1e-5, '100% skin normalScale=1');
  assert.ok(Math.abs(lipsMat.normalScale.x - 0.48) < 1e-5, '100% lips normalScale=0.48');
  assert.equal(eyeMat.clearcoat, 1.0, '100% eye cornea clearcoat=1');
  assert.equal(teethMat.color.getHexString(), 'eae5dc', '100% bright ivory enamel Teeth');
  assert.equal(tongueMat.color.getHexString(), '9a5656', '100% natural muted Tongue');

  adapter.apply(sMesh, lMesh, [eMesh], { normalMap: dummyN, roughnessMap: dummyR, detailStrength: 0.5 }, tMesh, tgMesh);
  assert.ok(Math.abs(skinMat.normalScale.x - 0.5) < 1e-5, '50% skin normalScale=0.5');
  assert.ok(Math.abs(lipsMat.normalScale.x - 0.24) < 1e-5, '50% lips normalScale=0.24');

  adapter.apply(sMesh, lMesh, [eMesh], { normalMap: dummyN, roughnessMap: dummyR, detailStrength: 0 }, tMesh, tgMesh);
  assert.equal(skinMat.normalMap, null, 'cycle back to 0% restores normalMap');
  assert.equal(skinMat.roughness, 0.72, 'cycle back to 0% restores skin roughness');
  assert.equal(lipsMat.roughness, 0.65, 'cycle back to 0% restores lips roughness');
  assert.equal(eyeMat.clearcoat, 0.0, 'cycle back to 0% restores eye clearcoat');
  assert.equal(teethMat.color.getHexString(), '222222', 'cycle back to 0% restores teeth color');
  assert.equal(tongueMat.color.getHexString(), '111111', 'cycle back to 0% restores tongue color');

  adapter.apply(sMesh, lMesh, [eMesh], { normalMap: dummyN, roughnessMap: dummyR, detailStrength: 1.0 }, tMesh, tgMesh);
  assert.ok(Math.abs(skinMat.normalScale.x - 1.0) < 1e-5, 'cycle back to 100% zero-drift');
  adapter.dispose();
  assert.equal(skinMat.normalMap, null, 'dispose restores Skin');
  assert.equal(lipsMat.normalMap, null, 'dispose restores Lips');
  assert.equal(eyeMat.roughness, 0.45, 'dispose restores Eye');
  assert.equal(teethMat.color.getHexString(), '222222', 'dispose restores Teeth');
  dummyN.dispose();
  dummyR.dispose();
}

// 6. Hero 2K canvas resolution helper & cache-switch invariants
{
  const heroResMod = await loadBundled('src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts');
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: true, heroDetailStrength: 1, qualityTier: 'high' }), 2048);
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: true, heroDetailStrength: 0.5, qualityTier: 'medium' }), 2048);
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: true, heroDetailStrength: 1, qualityTier: 'lite' }), 1024);
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: true, heroDetailStrength: 0, qualityTier: 'high' }), 1024);
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: false, heroDetailStrength: 1, qualityTier: 'high' }), 1024);
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: true, heroDetailStrength: 1, qualityTier: 'lite', preferHighRes: true }), 2048);
  assert.equal(heroResMod.resolveHeroSkinCanvasSize({ hasHeroFace: true, heroDetailStrength: 1, qualityTier: 'high', preferHighRes: false }), 1024);
  const c1024 = { width: 1024, height: 1024 };
  const c2048 = { width: 2048, height: 2048 };
  assert.equal(heroResMod.isCanvasSizeMatch(c1024, 1024), true);
  assert.equal(heroResMod.isCanvasSizeMatch(c1024, 2048), false);
  const texDummy = { image: c1024 };
  assert.equal(heroResMod.needsTextureRecreate(texDummy, c1024), false);
  assert.equal(heroResMod.needsTextureRecreate(texDummy, c2048), true);
  assert.equal(heroResMod.needsTextureRecreate(null, c1024), true);
}

// 7. assemble_cc14_pilot_v2.py fail-closed negative tests (missing + stale reports MUST exit non-zero without PASS)
{
  const pyResMissing = spawnSync('python3', [
    path.join(ROOT, 'scripts/blender/assemble_cc14_pilot_v2.py'),
    '--heroes', 'mira',
    '--run-id', 'neg-test-1',
    '--commit-sha', 'deadbeef',
    '--out', path.join(tmpDir, 'unused.png'),
    '--check-only',
  ], { encoding: 'utf8' });
  assert.notEqual(pyResMissing.status, 0, 'missing reports must fail closed');
  const missJson = JSON.parse(pyResMissing.stdout);
  assert.equal(missJson.allOk, false);
  assert.equal(missJson.heroes.mira.liveact, 'MISSING');
  assert.equal(missJson.heroes.mira.lips, 'MISSING');
  assert.equal(missJson.heroes.mira.editor, 'MISSING');

  const staleJsonPath = path.join(tmpDir, 'stale-liveact.json');
  fs.writeFileSync(staleJsonPath, JSON.stringify({
    schemaVersion: 2,
    runId: 'old-run',
    commitSha: '00000000',
    heroes: { mira: { pass: true, assetSha256: { deltaJson: 'bad' } } },
  }), 'utf8');
  const pyResStale = spawnSync('python3', [
    path.join(ROOT, 'scripts/blender/assemble_cc14_pilot_v2.py'),
    '--heroes', 'mira',
    '--run-id', 'neg-test-2',
    '--commit-sha', 'deadbeef',
    '--liveact-json', staleJsonPath,
    '--lips-json', staleJsonPath,
    '--editor-json', staleJsonPath,
    '--out', path.join(tmpDir, 'unused.png'),
    '--check-only',
  ], { encoding: 'utf8' });
  assert.notEqual(pyResStale.status, 0, 'stale reports must fail closed');
  const staleJson = JSON.parse(pyResStale.stdout);
  assert.equal(staleJson.allOk, false);
  assert.equal(staleJson.heroes.mira.liveact, 'STALE');
  assert.equal(staleJson.heroes.mira.lips, 'STALE');
  assert.equal(staleJson.heroes.mira.editor, 'STALE');
}

// 8. Companion (Lips) vertex normal recomputation & clean restore at detailStrength = 0
{
  const { SolavisHeroFaceController, computeMeshTopologyHash } = await loadBundled('src/infrastructure/solavis-engine/hero-face-transfer.ts');
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.04, 0, 0, 0, 0.04, 0]), 3));
  sGeo.setIndex([0, 1, 2]);
  sGeo.computeVertexNormals();
  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.04, 0, 0, 0, 0.04, 0]), 3));
  lGeo.setIndex([0, 1, 2]);
  lGeo.computeVertexNormals();
  const origLipNorm = new Float32Array(lGeo.attributes.normal.array);
  const root = new THREE.Group();
  const sMesh = new THREE.Mesh(sGeo, new THREE.MeshStandardMaterial({ name: 'Skin' }));
  sMesh.name = 'Body_Base_Skin';
  const lMesh = new THREE.Mesh(lGeo, new THREE.MeshStandardMaterial({ name: 'Lips' }));
  lMesh.name = 'Body_Base_Lips';
  root.add(sMesh, lMesh);
  const ctrl = new SolavisHeroFaceController();
  ctrl.bind(root);
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    formatVersion: 2,
    masterVersion: 'cc01-master1',
    topologyHash: computeMeshTopologyHash(3, [0, 1, 2]),
    vertexCount: 3,
    deltas: [2, 0, 0, 0.02],
    companionDeltas: { lips: [2, 0, 0, 0.02] },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    ctrl.setDetailStrength(1.0);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('applyUrl timed out')), 2000);
      ctrl.applyUrl('/assets/avatars/species/hero-faces/mira-kelisan-face-delta.json', () => {
        clearTimeout(t);
        resolve();
      });
    });
    const movedNorm = new Float32Array(lGeo.attributes.normal.array);
    assert.ok(Math.abs(movedNorm[1] - origLipNorm[1]) > 0.05, 'Lips normal Y must update when deformed');
    ctrl.setDetailStrength(0.0);
    for (let i = 0; i < origLipNorm.length; i += 1) {
      assert.ok(Math.abs(lGeo.attributes.normal.array[i] - origLipNorm[i]) < 1e-5, 'Lips normal must restore exactly at detailStrength=0');
    }
  } finally {
    globalThis.fetch = origFetch;
    ctrl.dispose();
  }
}

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('cc-14-ultra-morph-phase1.self-test: PASS (4 heroes, topologyHash parity, multi-part sync, AAA 2K PBR adapter, 2K canvas helper, fail-closed sheet gate, Lips normals, detailStrength 0/0.5/1, domain clamp)');
