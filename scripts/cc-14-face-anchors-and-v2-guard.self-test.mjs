#!/usr/bin/env node
/**
 * cc-14-face-anchors-and-v2-guard.self-test.mjs — Regression tests for CC-14 Bug #1:
 * Verifies face-anchor-runtime against REAL Master VRM geometry + real manifests +
 * SolavisBodyHideMaskController outfit masking (base, underwear, shirt, coat, armor, hidden, restore),
 * BOTH in real GLTFLoader/VRMLoaderPlugin multi-primitive Group("Body_Base") layout and direct Mesh layout.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const cacheRoot = path.join(ROOT, 'node_modules/.cache');
fs.mkdirSync(cacheRoot, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheRoot, 'cc14-anchor-test-'));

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

function readAccessorFloats(gltf, raw, binOff, idx, comps) {
  const acc = gltf.accessors[idx];
  const cnt = acc.count;
  const out = new Float32Array(cnt * comps);
  if (acc.bufferView !== undefined) {
    const bv = gltf.bufferViews[acc.bufferView];
    const off = binOff + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    for (let i = 0; i < cnt * comps; i += 1) {
      out[i] = raw.readFloatLE(off + i * 4);
    }
  }
  if (acc.sparse) {
    const sc = acc.sparse.count;
    const ibv = gltf.bufferViews[acc.sparse.indices.bufferView];
    const ioff = binOff + (ibv.byteOffset ?? 0) + (acc.sparse.indices.byteOffset ?? 0);
    const ict = acc.sparse.indices.componentType;
    const vbv = gltf.bufferViews[acc.sparse.values.bufferView];
    const voff = binOff + (vbv.byteOffset ?? 0) + (acc.sparse.values.byteOffset ?? 0);
    for (let i = 0; i < sc; i += 1) {
      const vi = ict === 5121 ? raw.readUInt8(ioff + i) : ict === 5123 ? raw.readUInt16LE(ioff + i * 2) : raw.readUInt32LE(ioff + i * 4);
      for (let c = 0; c < comps; c += 1) {
        out[vi * comps + c] = raw.readFloatLE(voff + (i * comps + c) * 4);
      }
    }
  }
  return out;
}

function readIndices(gltf, raw, binOff, idx) {
  const acc = gltf.accessors[idx];
  const bv = gltf.bufferViews[acc.bufferView];
  const off = binOff + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i += 1) {
    out[i] = acc.componentType === 5123 ? raw.readUInt16LE(off + i * 2) : raw.readUInt32LE(off + i * 4);
  }
  return out;
}

function loadBodyBasePrimitiveAsSkinnedMesh(vrmPath, meshName) {
  const raw = fs.readFileSync(vrmPath);
  const jlen = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jlen).toString('utf8'));
  const binOff = 20 + jlen + 8;
  const body = gltf.meshes.find((m) => m.name === 'Body_Base');
  assert.ok(body, `${vrmPath}: missing Body_Base mesh`);
  const prim = body.primitives[0];
  const positions = readAccessorFloats(gltf, raw, binOff, prim.attributes.POSITION, 3);
  const indices = readIndices(gltf, raw, binOff, prim.indices);
  const targetNames = body.extras?.targetNames ?? [];
  const jawIdx = targetNames.indexOf('jawOpen');
  assert.ok(jawIdx >= 0, `${vrmPath}: missing jawOpen morph target`);
  const jawDelta = readAccessorFloats(gltf, raw, binOff, prim.targets[jawIdx].POSITION, 3);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.morphAttributes.position = [new THREE.BufferAttribute(jawDelta, 3)];
  geom.morphTargetsRelative = true;
  geom.computeVertexNormals();

  // Single root bone with weight 1.0 on all vertices (matches real SkinnedMesh applyBoneTransform path)
  const vCount = positions.length / 3;
  const skinIdx = new Uint16Array(vCount * 4);
  const skinW = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i += 1) skinW[i * 4] = 1;
  geom.setAttribute('skinIndex', new THREE.BufferAttribute(skinIdx, 4));
  geom.setAttribute('skinWeight', new THREE.BufferAttribute(skinW, 4));

  const rootBone = new THREE.Bone();
  const skeleton = new THREE.Skeleton([rootBone]);
  const mat = new THREE.MeshStandardMaterial({ name: 'Skin' });
  const mesh = new THREE.SkinnedMesh(geom, mat);
  mesh.name = meshName;
  mesh.morphTargetInfluences = [0];
  mesh.add(rootBone);
  mesh.bind(skeleton);
  return { mesh, vCount, positions };
}

function buildMaskPayloadForYRange(positions, yMin, yMax, coverUnderwear = true) {
  const vc = positions.length / 3;
  const mask = new Uint8Array(Math.ceil(vc / 8));
  for (let i = 0; i < vc; i += 1) {
    const y = positions[i * 3 + 1];
    if (y >= yMin && y <= yMax) {
      mask[i >> 3] |= 1 << (i & 7);
    }
  }
  return {
    vertexCount: vc,
    bitsetBase64: Buffer.from(mask).toString('base64'),
    coverUnderwear,
  };
}

const faceAnchorsMod = await loadBundled('src/infrastructure/character/avatar/face-anchor-runtime.ts');
const solavis = await loadBundled('src/infrastructure/solavis-engine/index.ts');
const { evaluateFaceAnchorsManifest } = faceAnchorsMod;
const { SolavisBodyHideMaskController } = solavis;

for (const variant of ['feminine', 'masculine']) {
  const vrmPath = path.join(ROOT, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
  const manifestPath = path.join(ROOT, `public/assets/avatars/species/sagatree-master-${variant}-v1-face-anchors.json`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const anchorIds = Object.keys(manifest.anchors);
  assert.ok(anchorIds.length === 21, `${variant}: expected 21 anchors`);

  // Case A: Real GLTFLoader / VRMLoaderPlugin multi-primitive Group("Body_Base") -> child "Body_Base_1"
  const grpRoot = new THREE.Group();
  const bodyGrp = new THREE.Group();
  bodyGrp.name = 'Body_Base';
  const prim0 = loadBodyBasePrimitiveAsSkinnedMesh(vrmPath, 'Body_Base_1');
  const dummyPrim1 = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3)),
    new THREE.MeshStandardMaterial({ name: 'Lips' }),
  );
  dummyPrim1.name = 'Body_Base_2';
  bodyGrp.add(prim0.mesh, dummyPrim1);
  grpRoot.add(bodyGrp);

  const grpSnap = evaluateFaceAnchorsManifest(grpRoot, manifest);
  const grpAvail = anchorIds.filter((id) => grpSnap.evaluations[id]?.status === 'available');
  assert.equal(grpAvail.length, anchorIds.length, `${variant} Group("Body_Base"): expected all ${anchorIds.length} anchors available, got ${grpAvail.length}`);

  // Case B: Outfit masking drift test (base, underwear, shirt, coat, armor, hidden, restore)
  const maskCtrl = new SolavisBodyHideMaskController();
  maskCtrl.bind(prim0.mesh);

  const baseline = evaluateFaceAnchorsManifest(grpRoot, manifest);
  const steps = [
    ['base', { regions: [] }],
    ['underwear', { regions: [], underwearZones: { upper: false, lower: false } }],
    ['shirt', { regions: ['torso'], masks: [buildMaskPayloadForYRange(prim0.positions, 1.0, 1.48)], cacheKey: 'shirt' }],
    ['coat', { regions: ['torso', 'legs'], masks: [buildMaskPayloadForYRange(prim0.positions, 0.72, 1.50)], cacheKey: 'coat' }],
    ['armor', { regions: ['torso', 'arms', 'legs'], masks: [buildMaskPayloadForYRange(prim0.positions, 0.55, 1.49)], cacheKey: 'armor' }],
    ['hidden-clothing', { regions: ['torso', 'arms', 'legs', 'feet'], cacheKey: 'hidden' }],
    ['restored', { regions: [] }],
  ];

  for (const [label, args] of steps) {
    maskCtrl.apply(args);
    const snap = evaluateFaceAnchorsManifest(grpRoot, manifest);
    for (const id of anchorIds) {
      const b = baseline.evaluations[id];
      const c = snap.evaluations[id];
      assert.equal(c?.status, 'available', `${variant}/${label}/${id}: anchor became unavailable`);
      const driftMm = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) * 1000;
      assert.ok(driftMm <= 0.01, `${variant}/${label}/${id}: drift ${driftMm.toFixed(4)} mm exceeds 0.01 mm`);
    }
  }

  // Also test direct Mesh("Body_Base") layout (single primitive / ungrouped)
  const directRoot = new THREE.Group();
  const directMesh = loadBodyBasePrimitiveAsSkinnedMesh(vrmPath, 'Body_Base');
  directRoot.add(directMesh.mesh);
  const directMaskCtrl = new SolavisBodyHideMaskController();
  directMaskCtrl.bind(directMesh.mesh);
  const directBase = evaluateFaceAnchorsManifest(directRoot, manifest);
  directMaskCtrl.apply({
    regions: ['torso', 'legs'],
    masks: [buildMaskPayloadForYRange(directMesh.positions, 0.72, 1.50)],
    cacheKey: 'direct-coat',
  });
  const directCoat = evaluateFaceAnchorsManifest(directRoot, manifest);
  for (const id of anchorIds) {
    const b = directBase.evaluations[id];
    const c = directCoat.evaluations[id];
    assert.equal(c?.status, 'available', `${variant}/direct-coat/${id}: unavailable`);
    const driftMm = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) * 1000;
    assert.ok(driftMm <= 0.01, `${variant}/direct-coat/${id}: drift ${driftMm.toFixed(4)} mm exceeds 0.01 mm`);
  }

  // Positive control: active jawOpen = 0.8 must move mouthLower / chin > 2 mm!
  prim0.mesh.morphTargetInfluences[0] = 0.8;
  const morphed = evaluateFaceAnchorsManifest(grpRoot, manifest);
  const movedAnchors = anchorIds.filter((id) => {
    const b = baseline.evaluations[id];
    const m = morphed.evaluations[id];
    if (b?.status !== 'available' || m?.status !== 'available') return false;
    return Math.hypot(m.x - b.x, m.y - b.y, m.z - b.z) * 1000 > 2.0;
  });
  assert.ok(movedAnchors.length >= 1, `${variant}: positive control failed — jawOpen=0.8 did not move any anchor > 2 mm`);
  maskCtrl.dispose();
  directMaskCtrl.dispose();
}

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('cc-14-face-anchors-and-v2-guard.self-test: PASS (21/21 anchors in Group+Mesh, <=0.01mm outfit drift, >2mm morph control)');
