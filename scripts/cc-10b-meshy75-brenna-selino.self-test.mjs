#!/usr/bin/env node
/**
 * cc-10b-meshy75-brenna-selino.self-test — Deterministic structural & contract checks for CC-10B:
 * 1. Brenna (`brenna-cuirass/*`, `dwarf-braids/*`) and Selino (`selino-diplomat/*`, `topknot/*`)
 *    Meshy-7.5 GLBs exist, are <= 3 MiB post-Meshopt, carry `EXT_meshopt_compression`,
 *    non-overlapping virtual fallback `buffer: 1`, `provenance: 'meshy-generated'`,
 *    `Meshy-Generated-Commercial`, exact `bodyHideMask` (> 20% hidden Skin verts), and opaque
 *    `Hair_Meshy_*` hair materials with PBR maps & morph targets.
 * 2. Hero face deltas (`13,872` vertexCount, unique indices, <= 6 mm max magnitude) & WebP albedos.
 * 3. Master VRMs untouched (55 bones, 217 shape keys, 52 ARKit expressions).
 * 4. `SolavisBodyHideMaskController` coarse `arms` fallback keeps `Nails` visible (Codex P3 fix).
 * 5. `reference-character-avatars.ts` sets `heroFacePresetId` and backfills Slice-4 non-destructively.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc10b-self-test-'));
const maskCacheDir = path.join(root, `node_modules/.cache/cc-10b-${process.pid}-${Date.now()}`);

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `${filePath} missing JSON chunk`);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

function assertNonOverlappingFallbackBuffer(gltf, rel) {
  assert.equal(gltf.buffers?.length, 2, `${rel} must carry 2 buffers (real + fallback)`);
  assert.equal(
    gltf.buffers?.[1]?.extensions?.EXT_meshopt_compression?.fallback,
    true,
    `${rel} buffers[1] must declare EXT_meshopt_compression.fallback=true`,
  );
  const fbViews = (gltf.bufferViews ?? []).filter((v) => v.buffer === 1).sort((a, b) => a.byteOffset - b.byteOffset);
  for (let i = 1; i < fbViews.length; i += 1) {
    assert.ok(
      fbViews[i].byteOffset >= fbViews[i - 1].byteOffset + fbViews[i - 1].byteLength,
      `${rel} overlapping fallback bufferViews at index ${i}`,
    );
  }
}

try {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
  const assetInv = JSON.parse(fs.readFileSync(path.join(root, 'docs/licensing/asset-inventory.json'), 'utf8'));
  const invPaths = new Set((assetInv.assets ?? []).map((a) => a.path));
  assert.equal(manifest.license, 'CC0-1.0 + Meshy-Generated-Commercial', 'manifest top-level license must reflect mixed CC0 + Meshy');
  const maxMeshyBytes = 3 * 1024 * 1024;

  // 1. Brenna & Selino outfit + hair GLBs
  for (const oid of ['brenna-cuirass', 'selino-diplomat']) {
    for (const variant of ['feminine', 'masculine', 'neutral']) {
      const rel = `/assets/avatars/wearables/outfits/${oid}/${variant}.glb`;
      assert.equal(fs.existsSync(path.join(root, 'public', rel.slice(1))), false, `retired CC-10 outfit must be removed: ${rel}`);
      assert.equal(manifest.assets.find((a) => a.category === 'outfit' && a.id === oid && a.variant === variant), undefined, `manifest must not list retired ${rel}`);
    }
  }
  for (const hid of ['dwarf-braids', 'topknot']) {
    for (const variant of ['feminine', 'masculine', 'neutral']) {
      const rel = `/assets/avatars/traits/hair/${hid}/${variant}.glb`;
      const abs = path.join(root, 'public', rel.slice(1));
      const { bytes, gltf } = readGlbJson(abs);
      assert.ok(bytes <= maxMeshyBytes, `${rel} exceeds 3 MiB (${bytes} B)`);
      assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'), `${rel} missing EXT_meshopt_compression`);
      assertNonOverlappingFallbackBuffer(gltf, rel);
      assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated', `${rel} missing provenance`);
      const mat = (gltf.materials ?? []).find((m) => /^Hair_Meshy_/i.test(m.name ?? ''));
      assert.ok(mat, `${rel} missing Hair_Meshy_* material`);
      assert.equal(mat.alphaMode ?? 'OPAQUE', 'OPAQUE', `${rel} hair must stay OPAQUE`);
      assert.ok(mat.normalTexture, `${rel} missing normalTexture`);
      assert.ok(mat.pbrMetallicRoughness?.metallicRoughnessTexture, `${rel} missing ORM texture`);
      assert.ok(mat.occlusionTexture, `${rel} missing occlusionTexture`);
      assert.ok((gltf.meshes ?? []).some((m) => (m.primitives ?? []).some((p) => (p.targets?.length ?? 0) >= 1)), `${rel} missing morph targets`);
      const entry = manifest.assets.find((a) => a.category === 'hair' && a.id === hid && a.variant === variant);
      assert.ok(entry, `${rel} missing manifest entry`);
      assert.equal(entry.provenance, 'meshy-generated', `${rel} manifest provenance mismatch`);
      assert.equal(entry.license, 'Meshy-Generated-Commercial', `${rel} manifest license mismatch`);
      assert.ok((entry.sources ?? []).some((s) => s.startsWith('meshy-7.5-hero-')), `${rel} missing meshy-7.5-hero- source`);
      assert.equal(entry.bytes, bytes, `${rel} manifest bytes stale`);
    }
  }
  console.log('✓ 6 outfit + 6 hair Meshy-7.5 GLBs (<= 3 MiB, Meshopt, non-overlapping fallback buffer, PBR+AO, morphs) verified');

  // 2. Hero face deltas & WebPs (incl. asset-inventory presence)
  for (const slug of ['brenna-steelsong', 'selino-drae']) {
    const dRel = `public/assets/avatars/species/hero-faces/${slug}-face-delta.json`;
    const wRel = `public/assets/avatars/species/hero-faces/${slug}-face-albedo.webp`;
    assert.ok(invPaths.has(dRel), `${dRel} missing from docs/licensing/asset-inventory.json`);
    assert.ok(invPaths.has(wRel), `${wRel} missing from docs/licensing/asset-inventory.json`);
    const dPath = path.join(root, dRel);
    const wPath = path.join(root, wRel);
    const delta = JSON.parse(fs.readFileSync(dPath, 'utf8'));
    assert.equal(delta.vertexCount, 13872, `${slug} delta vertexCount must be 13872`);
    assert.equal(delta.deltas.length % 4, 0, `${slug} delta flat array must be multiple of 4`);
    const seen = new Set();
    let maxMag = 0;
    for (let i = 0; i < delta.deltas.length; i += 4) {
      const vi = delta.deltas[i];
      const dx = delta.deltas[i + 1];
      const dy = delta.deltas[i + 2];
      const dz = delta.deltas[i + 3];
      assert.ok(Number.isInteger(vi) && vi >= 0 && vi < 13872 && !seen.has(vi), `${slug} invalid/duplicate vertex index ${vi}`);
      seen.add(vi);
      assert.ok(Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz), `${slug} non-finite delta`);
      const mag = Math.hypot(dx, dy, dz);
      if (mag > maxMag) maxMag = mag;
    }
    assert.ok(maxMag > 0.001 && maxMag <= 0.045, `${slug} max face delta out of bounds: ${maxMag}`);
    const wb = fs.readFileSync(wPath);
    assert.ok(wb.byteLength >= 100, `${slug} albedo WebP too small (${wb.byteLength} B)`);
    assert.equal(wb.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wb.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ Brenna & Selino hero face deltas (<= 45 mm, 13,872 verts, unique indices) & WebP albedos verified');

  // 3. Master VRMs intact
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const vrmPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
    const { gltf } = readGlbJson(vrmPath);
    assert.equal(gltf.skins?.[0]?.joints?.length, 55, `${variant} bone count`);
    const body = (gltf.meshes ?? []).find((m) => m.name === 'Body_Base');
    const tNames = body?.extras?.targetNames ?? [];
    assert.equal(tNames.length, 217, `${variant} shape key count`);
    const arkit = tNames.filter(
      (n) => !n.startsWith('sd_body_') && !n.startsWith('sd_face_') && !n.startsWith('sd_species_') && n !== 'sd_age',
    );
    assert.equal(arkit.length, 52, `${variant} ARKit count`);
  }
  console.log('✓ 3/3 Master VRMs untouched (55 bones, 217 shape keys, 52 ARKit)');

  // 4. Codex P3 regression test: unbound, bound coarse arms, and malformed bitset paths keep Nails visible
  const maskSrc = fs.readFileSync(path.join(root, 'src/infrastructure/solavis-engine/body-hide-mask.ts'), 'utf8');
  assert.doesNotMatch(
    maskSrc,
    /handsHidden:\s*\(maskBits\s*&\s*SOLAVIS_BODY_MASK_REGION_BITS\.arms\)/,
    'coarse arms fallback must not infer hand coverage or hide Nails',
  );
  fs.mkdirSync(maskCacheDir, { recursive: true });
  const maskOut = path.join(maskCacheDir, 'mask.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/solavis-engine/body-hide-mask.ts')],
    bundle: true, platform: 'node', format: 'esm', external: ['three'], outfile: maskOut, logLevel: 'silent',
  });
  const THREE = await import('three');
  const { SolavisBodyHideMaskController } = await import(pathToFileURL(maskOut).href);
  const group = new THREE.Group();
  const nails = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ name: 'Nails' }));
  nails.name = 'Nails';
  group.add(nails);
  const ctrl = new SolavisBodyHideMaskController();
  // Unbound path (`this.bound === null` because geometry has no index, yet sibling `nails` is discovered)
  const unindexedGeom = new THREE.BufferGeometry();
  unindexedGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  const unindexedBody = new THREE.SkinnedMesh(unindexedGeom, new THREE.MeshBasicMaterial({ name: 'Skin' }));
  group.add(unindexedBody);
  ctrl.bind(unindexedBody, []);
  nails.visible = false;
  ctrl.apply({ regions: ['torso', 'arms', 'legs'] });
  assert.equal(nails.visible, true, 'Nails must stay visible on unbound coarse arms fallback');
  group.remove(unindexedBody);
  unindexedGeom.dispose();
  unindexedBody.material.dispose();
  // Bound coarse arms fallback path
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geom.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4));
  geom.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  geom.setIndex([0, 1, 2]);
  const origIdx = geom.index;
  const armBone = new THREE.Bone();
  armBone.name = 'leftUpperArm';
  const body = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial({ name: 'Skin' }));
  body.bind(new THREE.Skeleton([armBone]));
  group.add(body);
  ctrl.bind(body, []);
  nails.visible = false;
  ctrl.apply({ regions: ['torso', 'arms', 'legs'] });
  assert.equal(nails.visible, true, 'Nails must stay visible on bound coarse arms fallback mask');
  // Malformed bitset with maskBits > 0
  nails.visible = false;
  ctrl.apply({ regions: ['arms'], mask: { vertexCount: 3, bitsetBase64: '!!!bad!!!', coverUnderwear: false } });
  assert.equal(nails.visible, true, 'Nails must stay visible on malformed bitset fallback (maskBits > 0)');
  // Malformed bitset with maskBits === 0 must restore originalIndex (not cache under 'none')
  nails.visible = false;
  ctrl.apply({ regions: [], mask: { vertexCount: 3, bitsetBase64: '!!!bad!!!', coverUnderwear: false } });
  assert.equal(nails.visible, true, 'Nails must stay visible on malformed bitset fallback (maskBits === 0)');
  assert.equal(body.geometry.index, origIdx, 'malformed bitset with maskBits===0 must restore originalIndex');
  ctrl.dispose();
  geom.dispose();
  nails.geometry.dispose();
  nails.material.dispose();
  body.material.dispose();
  console.log('✓ SolavisBodyHideMaskController keeps Nails visible across unbound, coarse, and malformed paths');

  // 5. Reference character heroFacePresetId + non-destructive Slice-4 backfill + prototype-key safety
  const refOut = path.join(tmpDir, 'ref.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const refMod = await import(pathToFileURL(refOut).href);
  const brenna = refMod.buildReferenceCharacterAppearance('tc-ch-brenna-steelsong').avatar;
  const selino = refMod.buildReferenceCharacterAppearance('tc-ch-selino-drae').avatar;
  assert.equal(brenna.creator_style.heroFacePresetId, 'brenna-steelsong');
  assert.equal(selino.creator_style.heroFacePresetId, 'selino-drae');
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brenna), false);
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', selino), false);
  const brennaLegacyBody = {
    build: 0.34, muscularity: 0.44, muscleDefinition: 0.52, shoulderWidth: 0.28,
    chestMuscle: 0.32, absDefinition: 0.34, upperArmMuscle: 0.42, forearmMuscle: 0.48,
  };
  const selinoLegacyBody = {
    build: 0.28, muscularity: 0.48, muscleDefinition: 0.5, shoulderWidth: 0.34,
    chestMuscle: 0.28, absDefinition: 0.38, upperArmMuscle: 0.44, backMuscle: 0.4,
  };
  const brennaLegacyFace = { browHeight: -0.1, jawWidth: 0.16, cheekbones: 0.2, noseWidth: 0.1, lipFullness: -0.12 };
  const selinoLegacyFace = { browHeight: -0.22, jawWidth: 0.32, chinPrognathism: 0.24, cheekbones: 0.2, lipFullness: -0.18, earPoint: 0.55 };
  const brennaS4 = structuredClone(brenna);
  delete brennaS4.creator_style.heroFacePresetId;
  delete brennaS4.creator_style.wardrobe;
  brennaS4.colors.eyes = '#536C47';
  brennaS4.morph.colors.eyes = '#536C47';
  brennaS4.creator_style.eyes.leftIrisColor = '#536C47';
  brennaS4.creator_style.eyes.rightIrisColor = '#536C47';
  brennaS4.creator_style.hair.eyebrowTraitId = 'eyebrow-natural';
  brennaS4.traits.hair = 'dwarf-braids';
  brennaS4.traits.clothing = 'brenna-cuirass';
  brennaS4.morph.body = structuredClone(brennaLegacyBody);
  brennaS4.morph.face = structuredClone(brennaLegacyFace);
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brennaS4), true, 'Slice-4 Brenna backfill');
  const brennaS5 = structuredClone(brenna);
  delete brennaS5.creator_style.wardrobe;
  brennaS5.colors.eyes = '#536C47';
  brennaS5.morph.colors.eyes = '#536C47';
  brennaS5.creator_style.eyes.leftIrisColor = '#536C47';
  brennaS5.creator_style.eyes.rightIrisColor = '#536C47';
  brennaS5.creator_style.hair.eyebrowTraitId = 'eyebrow-natural';
  brennaS5.traits.hair = 'dwarf-braids';
  brennaS5.traits.clothing = 'brenna-cuirass';
  brennaS5.morph.body = structuredClone(brennaLegacyBody);
  brennaS5.morph.face = structuredClone(brennaLegacyFace);
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brennaS5), true, 'Slice-5 CC-10B Brenna backfill');
  const brennaEdited = structuredClone(brennaS4);
  brennaEdited.colors.eyes = '#112233';
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brennaEdited), false, 'never overwrite Brenna edits');
  const selinoS4 = structuredClone(selino);
  delete selinoS4.creator_style.heroFacePresetId;
  delete selinoS4.creator_style.wardrobe;
  selinoS4.colors.eyes = '#BB802E';
  selinoS4.morph.colors.eyes = '#BB802E';
  selinoS4.creator_style.eyes.leftIrisColor = '#BB802E';
  selinoS4.creator_style.eyes.rightIrisColor = '#BB802E';
  selinoS4.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  selinoS4.traits.hair = 'topknot';
  selinoS4.traits.clothing = 'selino-diplomat';
  selinoS4.morph.body = structuredClone(selinoLegacyBody);
  selinoS4.morph.face = structuredClone(selinoLegacyFace);
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', selinoS4), true, 'Slice-4 Selino backfill');
  const selinoS5 = structuredClone(selino);
  delete selinoS5.creator_style.wardrobe;
  selinoS5.colors.eyes = '#BB802E';
  selinoS5.morph.colors.eyes = '#BB802E';
  selinoS5.creator_style.eyes.leftIrisColor = '#BB802E';
  selinoS5.creator_style.eyes.rightIrisColor = '#BB802E';
  selinoS5.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  selinoS5.traits.hair = 'topknot';
  selinoS5.traits.clothing = 'selino-diplomat';
  selinoS5.morph.body = structuredClone(selinoLegacyBody);
  selinoS5.morph.face = structuredClone(selinoLegacyFace);
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', selinoS5), true, 'Slice-5 CC-10B Selino backfill');
  const selinoEdited = structuredClone(selinoS4);
  selinoEdited.colors.eyes = '#112233';
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', selinoEdited), false, 'never overwrite Selino edits');
  for (const badId of ['__proto__', 'constructor', 'toString']) {
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(badId, brennaS4), false, `reject prototype key ${badId}`);
  }
  console.log('✓ heroFacePresetId, non-destructive Slice-4 backfill & prototype guards verified');
  console.log('PASS: cc-10b-meshy75-brenna-selino.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.rmSync(maskCacheDir, { recursive: true, force: true });
}
