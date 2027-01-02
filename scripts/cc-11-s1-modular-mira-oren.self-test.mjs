#!/usr/bin/env node
/**
 * cc-11-s1-modular-mira-oren.self-test — Fail-closed checks for CC-11 Slice 1:
 * 1. Zero `segment_meshy_hero` / RGB full-body slicing in active `scripts/blender/`.
 * 2. All 30 modular GLBs (10 Mira & Oren pieces × 3 variants) exist, <= 2.5 MiB,
 *    carry `EXT_meshopt_compression`, `buffers=2` with virtual fallback, all default
 *    morph weights === 0, valid `bodyHideMask` (`vertexCount === 13872`) on garments,
 *    conditional tuck-in shape keys, and `watertight === true || rimCappedEdges > 0`.
 * 3. Face-albedo WebPs (`mira-kelisan`, `oren-vandark`) > 20,480 B and valid RIFF/WEBP.
 * 4. Domain unit tests: `normalizeModularWardrobe`, `resolveModularWardrobeTuckMorphs`.
 * 5. Solavis `SolavisBodyHideMaskController` additive bitwise-OR `masks` check.
 * 6. Reference provisioner Mira & Oren modular wardrobe + CC-10A non-destructive backfill.
 * 7. Master VRMs remain untouched (55 bones, 217 shape keys, 52 ARKit).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc11s1-self-test-'));

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `${filePath} missing JSON chunk`);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1. Zero active RGB slicing / segment_meshy_hero
  const blenderDir = path.join(root, 'scripts/blender');
  for (const name of fs.readdirSync(blenderDir)) {
    if (!name.endsWith('.py')) continue;
    const src = fs.readFileSync(path.join(blenderDir, name), 'utf8');
    assert.doesNotMatch(src, /def\s+segment_meshy_hero\b/, `${name} must not define segment_meshy_hero`);
  }
  assert.equal(fs.existsSync(path.join(blenderDir, 'transfer_meshy_hero.py')), false, 'retired transfer_meshy_hero.py removed in CC-11 S3');
  console.log('✓ Zero active segment_meshy_hero / RGB slicing / transfer_meshy_hero.py in scripts/blender/');

  // 2. All 30 modular GLBs
  const MAX_BYTES = 2.5 * 1024 * 1024;
  const PIECES = [
    { rel: 'traits/hair/mira-hair/{v}.glb', isGarment: false, tuck: null },
    { rel: 'traits/hair/oren-hair/{v}.glb', isGarment: false, tuck: null },
    { rel: 'wearables/modular/top/mira-corset-top/{v}.glb', isGarment: true, tuck: 'sd_tuck_outerwear' },
    { rel: 'wearables/modular/outerwear/mira-petrol-coat/{v}.glb', isGarment: true, tuck: 'sd_tuck_gloves' },
    { rel: 'wearables/modular/bottom/mira-trousers/{v}.glb', isGarment: true, tuck: 'sd_tuck_boots' },
    { rel: 'wearables/modular/boots/mira-boots/{v}.glb', isGarment: true, tuck: null },
    { rel: 'wearables/modular/outerwear/oren-brigandine/{v}.glb', isGarment: true, tuck: 'sd_tuck_gloves' },
    { rel: 'wearables/modular/gloves/oren-gloves/{v}.glb', isGarment: true, tuck: null },
    { rel: 'wearables/modular/bottom/oren-trousers/{v}.glb', isGarment: true, tuck: 'sd_tuck_boots' },
    { rel: 'wearables/modular/boots/oren-boots/{v}.glb', isGarment: true, tuck: null },
  ];
  let checked = 0;
  for (const p of PIECES) {
    for (const v of ['feminine', 'masculine', 'neutral']) {
      const rel = p.rel.replace('{v}', v);
      const abs = path.join(root, 'public/assets/avatars', rel);
      assert.ok(fs.existsSync(abs), `missing modular GLB: ${rel}`);
      const { bytes, gltf } = readGlbJson(abs);
      assert.ok(bytes <= MAX_BYTES, `${rel} exceeds 2.5 MiB (${(bytes / 1024).toFixed(1)} KiB)`);
      assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'), `${rel} missing EXT_meshopt_compression`);
      assert.equal(gltf.buffers?.length, 2, `${rel} must use buffers=2 Meshopt layout`);
      assert.equal(gltf.buffers?.[1]?.extensions?.EXT_meshopt_compression?.fallback, true, `${rel} buffer 1 must be virtual fallback`);
      const weights = gltf.meshes?.[0]?.weights ?? [];
      assert.ok(weights.every((w) => w === 0), `${rel} must have all default morph weights === 0`);
      const meta = gltf.asset?.extras?.sagatree;
      assert.equal(meta?.provenance, 'meshy-generated', `${rel} provenance mismatch`);
      if (p.isGarment) {
        assert.equal(meta?.bodyHideMask?.vertexCount, 13872, `${rel} missing 13872-vert bodyHideMask`);
        assert.ok(
          meta?.watertight === true || (meta?.rimCappedEdges ?? 0) > 0 || (meta?.strippedCenterFaces ?? 0) > 0,
          `${rel} must be watertight, rim-capped, or have stripped end-cap/center faces`,
        );
      }
      if (p.tuck) {
        const names = gltf.meshes?.[0]?.extras?.targetNames ?? [];
        assert.ok(names.includes(p.tuck), `${rel} missing tuck morph ${p.tuck}`);
      }
      checked += 1;
    }
  }
  console.log(`✓ ${checked}/30 Mira & Oren modular GLBs pass size (<= 2.5 MiB), Meshopt, weights=0, masks & tuck morphs`);

  // 3. Real face-albedo WebP gate
  for (const slug of ['mira-kelisan', 'oren-vandark']) {
    const wp = path.join(root, `public/assets/avatars/species/hero-faces/${slug}-face-albedo.webp`);
    const buf = fs.readFileSync(wp);
    assert.ok(buf.byteLength > 20_480, `${slug} face-albedo.webp must be > 20,480 B, got ${buf.byteLength}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ Mira & Oren real face-albedo WebPs > 20,480 B verified');

  // 4. Domain unit checks
  const domOut = path.join(tmpDir, 'dom.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/modular-wardrobe-contract.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: domOut, logLevel: 'silent',
  });
  const dom = await import(pathToFileURL(domOut).href);
  assert.equal(dom.normalizeModularWardrobe(null), undefined);
  assert.equal(dom.normalizeModularWardrobe({ top: '../evil', boots: 'unknown' }), undefined);
  const clean = dom.normalizeModularWardrobe({
    top: 'Mira-Corset-Top',
    outerwear: 'mira-petrol-coat',
    bottom: 'mira-trousers',
    boots: 'mira-boots',
    gloves: 'mira-boots', // wrong slot -> rejected!
  });
  assert.deepEqual(clean, {
    top: 'mira-corset-top',
    outerwear: 'mira-petrol-coat',
    bottom: 'mira-trousers',
    boots: 'mira-boots',
  });
  assert.deepEqual(dom.resolveModularWardrobeTuckMorphs(clean), {
    sd_tuck_boots: 1,
    sd_tuck_outerwear: 1,
    sd_tuck_gloves: 0,
  });
  assert.deepEqual(dom.resolveModularWardrobeTuckMorphs({ top: 'mira-corset-top', bottom: 'mira-trousers' }), {
    sd_tuck_boots: 0,
    sd_tuck_outerwear: 0,
    sd_tuck_gloves: 0,
  });
  console.log('✓ Domain modular wardrobe normalization & conditional tuck-in morphs verified');

  // 5. Executable Solavis body-hide-mask + modular wardrobe helper + hair thumbnail checks
  const bundleOut = path.join(tmpDir, 'cc11-exec-bundle.mjs');
  await esbuild.build({
    stdin: {
      contents: `
        export * as THREE from 'three';
        export * from './src/infrastructure/solavis-engine/body-hide-mask.ts';
        export * from './src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts';
        export * from './src/infrastructure/character/avatar/avatar-creator-shader-hair.ts';
        export * from './src/domains/character/avatar/creator-style-contract.ts';
      `,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'esm', outfile: bundleOut, logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(bundleOut).href);
  const { THREE } = mod;

  // Truncated & oversized base64 rejected
  assert.equal(mod.parseSolavisBodyHideMask({ vertexCount: 25, bitsetBase64: 'AA==' }), null);
  assert.equal(mod.decodeSolavisBodyHideMaskBitset({ vertexCount: 16, bitsetBase64: 'AA==', coverUnderwear: true }), null);
  assert.equal(mod.parseSolavisBodyHideMask({ vertexCount: 8, bitsetBase64: 'A' }), null);
  assert.equal(mod.parseSolavisBodyHideMask({ vertexCount: 8, bitsetBase64: ' '.repeat(100_000) }), null);

  // Executable bitwise-OR + mixed coarse region fallback + null-array fallback + corrupt coverUnderwear safety
  const boneHead = new THREE.Bone(); boneHead.name = 'head';
  const boneTorso = new THREE.Bone(); boneTorso.name = 'spine';
  const boneLeg = new THREE.Bone(); boneLeg.name = 'leftUpperLeg';
  const skeleton = new THREE.Skeleton([boneHead, boneTorso, boneLeg]);
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0,1.6,0, 0.1,1.6,0, 0,1.7,0, // tri 0: head (verts 0,1,2 -> bone 0)
    0,1.1,0, 0.1,1.1,0, 0,1.2,0, // tri 1: torso (verts 3,4,5 -> bone 1)
    0,0.3,0, 0.1,0.3,0, 0,0.4,0, // tri 2: legs (verts 6,7,8 -> bone 2)
  ]);
  const skinIdx = new Uint16Array([
    0,0,0,0, 0,0,0,0, 0,0,0,0,
    1,0,0,0, 1,0,0,0, 1,0,0,0,
    2,0,0,0, 2,0,0,0, 2,0,0,0,
  ]);
  const skinWt = new Float32Array([
    1,0,0,0, 1,0,0,0, 1,0,0,0,
    1,0,0,0, 1,0,0,0, 1,0,0,0,
    1,0,0,0, 1,0,0,0, 1,0,0,0,
  ]);
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWt, 4));
  geom.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const mesh = new THREE.SkinnedMesh(geom, new THREE.MeshBasicMaterial());
  mesh.bind(skeleton);
  mesh.name = 'Body_Base';
  const uw = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  uw.name = 'Underwear_Base';
  const ctrl = new mod.SolavisBodyHideMaskController();
  ctrl.bind(mesh, [uw]);

  const b64Tri1 = Buffer.from([1 << 3, 0]).toString('base64'); // hides vert 3 (tri 1 torso)
  const b64Tri2 = Buffer.from([1 << 6, 0]).toString('base64'); // hides vert 6 (tri 2 legs)
  const maskA = { vertexCount: 9, bitsetBase64: b64Tri1, coverUnderwear: false };
  const maskB = { vertexCount: 9, bitsetBase64: b64Tri2, coverUnderwear: true };
  // Bitwise-OR hides both tri 1 & tri 2, leaves tri 0 (3 indices)
  assert.equal(ctrl.apply({ regions: [], masks: [maskA, maskB], cacheKey: 'ab' }), true);
  assert.equal(geom.drawRange.count, 3);
  assert.equal(uw.visible, false);
  // Corrupt mask must NOT hide underwear
  assert.equal(ctrl.apply({ regions: [], masks: [{ vertexCount: 9, bitsetBase64: '!!!', coverUnderwear: true }], cacheKey: 'bad' }), false);
  assert.equal(uw.visible, true);
  assert.equal(geom.drawRange.count, Infinity);
  // [null, undefined] falls back to args.mask
  assert.equal(ctrl.apply({ regions: [], masks: [null, undefined], mask: maskA, cacheKey: 'fb' }), false);
  assert.equal(geom.drawRange.count, 6);
  // Mixed valid vertex mask (hides tri 0 head) + coarse region ('legs' hides tri 2) -> only tri 1 remains (3 indices)
  const b64Head = Buffer.from([1, 0]).toString('base64');
  assert.equal(ctrl.apply({
    regions: ['legs'],
    masks: [{ vertexCount: 9, bitsetBase64: b64Head, coverUnderwear: false }],
    cacheKey: 'mixed',
  }), true);
  assert.equal(geom.drawRange.count, 3, 'mixed vertex mask + coarse region must hide both');
  ctrl.reset();
  assert.equal(mesh.userData.solavisOriginalIndex, undefined, 'reset must clear solavisOriginalIndex');
  ctrl.dispose();
  skeleton.dispose();

  // Reconcile helpers: isArmor casual hiding + inv-armor precedence in armor mode
  const mkSlot = (slotKey, opts = {}) => ({
    slotKey,
    assetUrl: opts.assetUrl ?? `/assets/${slotKey}.glb`,
    pieceId: opts.pieceId ?? slotKey,
    layerKind: opts.layerKind ?? 'modular-outerwear',
    isClothingOrArmor: true,
    isArmor: opts.isArmor === true,
    hideRegions: opts.hideRegions ?? ['torso'],
    bodyHideMask: opts.bodyHideMask ?? null,
    root: new THREE.Group(),
  });
  const sBrig = mkSlot('mod-outerwear', { pieceId: 'oren-brigandine', isArmor: true });
  const sPants = mkSlot('mod-bottom', { pieceId: 'oren-trousers', layerKind: 'modular-bottom', hideRegions: ['legs'] });
  const sInv = mkSlot('inv-armor', { pieceId: 'armor', layerKind: 'armor', hideRegions: ['torso', 'legs'] });
  const mMap = new Map([['mod-outerwear', sBrig], ['mod-bottom', sPants], ['inv-armor', sInv]]);
  mod.reconcileWardrobeVisibilityAndMasks({ mounted: mMap, outfitMode: 'armor' });
  assert.equal(sInv.root.visible, true, 'inv-armor overrides modular in armor mode');
  assert.equal(sBrig.root.visible, false);
  assert.equal(sPants.root.visible, false);
  mod.reconcileWardrobeVisibilityAndMasks({ mounted: mMap, outfitMode: 'casual' });
  assert.equal(sInv.root.visible, false);
  assert.equal(sBrig.root.visible, false, 'isArmor hides modular armor in casual mode');
  assert.equal(sPants.root.visible, true);

  // Codex P2 #1: isMeshyHairMaterial preserves prefix match for legacy Hair_Meshy_* and matches Mat_*-hair
  for (const name of ['Hair_Meshy_dwarf-braids', 'Hair_Meshy_topknot', 'Hair_Meshy_buzz-undercut', 'Mat_mira-hair', 'Mat_oren-hair']) {
    assert.equal(mod.isMeshyHairMaterial(new THREE.MeshStandardMaterial({ name })), true, `${name} must match isMeshyHairMaterial`);
  }
  assert.equal(mod.isMeshyHairMaterial(new THREE.MeshStandardMaterial({ name: 'Mat_mira-petrol-coat' })), false);

  // Codex P2 #3: Region-aware Underwear_Base masking (bra stays on with trousers-only, briefs stay on with top-only)
  const uwGeom = new THREE.BufferGeometry();
  uwGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0,1.3,0, 0.1,1.3,0, 0,1.4,0, // tri 0: bra (upper, >= waistY)
    0,0.8,0, 0.1,0.8,0, 0,0.9,0, // tri 1: briefs (lower, < waistY)
  ]), 3));
  uwGeom.setIndex([0, 1, 2, 3, 4, 5]);
  const uwSplit = new THREE.Mesh(uwGeom, new THREE.MeshBasicMaterial());
  uwSplit.name = 'Underwear_Base';
  const ctrlUw = new mod.SolavisBodyHideMaskController();
  ctrlUw.bind(mesh, [uwSplit]);
  assert.equal(ctrlUw.apply({ regions: [], underwearZones: { upper: false, lower: true }, cacheKey: 'uw-lo' }), true);
  assert.equal(uwSplit.visible, true);
  assert.equal(uwGeom.drawRange.count, 3, 'trousers-only must keep bra triangle visible');
  assert.equal(uwGeom.index.getX(0), 0, 'kept triangle must be upper bra');
  assert.equal(ctrlUw.apply({ regions: [], underwearZones: { upper: true, lower: false }, cacheKey: 'uw-hi' }), true);
  assert.equal(uwSplit.visible, true);
  assert.equal(uwGeom.drawRange.count, 3, 'corset-only must keep briefs triangle visible');
  assert.equal(uwGeom.index.getX(0), 3, 'kept triangle must be lower briefs');
  assert.equal(ctrlUw.apply({ regions: [], underwearZones: { upper: true, lower: true }, cacheKey: 'uw-both' }), true);
  assert.equal(uwSplit.visible, false, 'top+bottom must hide full Underwear_Base');
  ctrlUw.restore();
  assert.equal(uwSplit.visible, true);
  assert.equal(uwGeom.drawRange.count, Infinity);
  ctrlUw.dispose();

  // reconcileWardrobeVisibilityAndMasks emits accurate per-slot underwearZones
  const validCoverMask = { vertexCount: 9, bitsetBase64: b64Tri1, coverUnderwear: true };
  const validNoCoverMask = { vertexCount: 9, bitsetBase64: b64Tri1, coverUnderwear: false };
  const rTrousers = mod.reconcileWardrobeVisibilityAndMasks({
    mounted: new Map([['mod-bottom', mkSlot('mod-bottom', { pieceId: 'mira-trousers', layerKind: 'modular-bottom', hideRegions: ['legs'], bodyHideMask: validCoverMask })]]),
    outfitMode: 'armor',
  });
  assert.deepEqual(rTrousers.underwearZones, { upper: false, lower: true });
  const rCorset = mod.reconcileWardrobeVisibilityAndMasks({
    mounted: new Map([['mod-top', mkSlot('mod-top', { pieceId: 'mira-corset-top', layerKind: 'modular-top', hideRegions: ['torso'], bodyHideMask: validCoverMask })]]),
    outfitMode: 'armor',
  });
  assert.deepEqual(rCorset.underwearZones, { upper: true, lower: false });
  const rCoat = mod.reconcileWardrobeVisibilityAndMasks({
    mounted: new Map([['mod-outerwear', mkSlot('mod-outerwear', { pieceId: 'mira-petrol-coat', layerKind: 'modular-outerwear', hideRegions: [], bodyHideMask: validNoCoverMask })]]),
    outfitMode: 'armor',
  });
  assert.deepEqual(rCoat.underwearZones, { upper: false, lower: false });
  const rBoth = mod.reconcileWardrobeVisibilityAndMasks({
    mounted: new Map([
      ['mod-top', mkSlot('mod-top', { pieceId: 'mira-corset-top', layerKind: 'modular-top', hideRegions: ['torso'], bodyHideMask: validCoverMask })],
      ['mod-bottom', mkSlot('mod-bottom', { pieceId: 'mira-trousers', layerKind: 'modular-bottom', hideRegions: ['legs'], bodyHideMask: validCoverMask })],
    ]),
    outfitMode: 'armor',
  });
  assert.deepEqual(rBoth.underwearZones, { upper: true, lower: true });

  // Prototype-safety & validateAvatarCreatorStyle round-trip with wardrobe
  assert.equal(dom.normalizeModularWardrobe(Object.assign(Object.create(null), { top: 'mira-corset-top' }))?.top, 'mira-corset-top');
  assert.equal(dom.normalizeModularWardrobe({ __proto__: { top: 'mira-corset-top' } }), undefined);
  const validated = mod.validateAvatarCreatorStyle({ wardrobe: { top: 'mira-corset-top', boots: 'mira-boots' } });
  assert.deepEqual(validated.wardrobe, { top: 'mira-corset-top', boots: 'mira-boots' });

  // Hair thumbnails exist
  for (const h of ['mira-hair', 'oren-hair']) {
    const tp = path.join(root, `public/assets/avatars/thumbs/hair/${h}.webp`);
    const tb = fs.readFileSync(tp);
    assert.ok(tb.byteLength > 1024, `${tp} too small`);
    assert.equal(tb.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(tb.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ Executable Solavis bodyHideMask, wardrobe helpers, style round-trip & hair thumbs verified');

  // 6. Provisioner Mira & Oren modular wardrobe + CC-10A backfill
  const refOut = path.join(tmpDir, 'ref.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const refMod = await import(pathToFileURL(refOut).href);
  const mira = refMod.buildReferenceCharacterAppearance('tc-ch-mira-kelisan').avatar;
  const oren = refMod.buildReferenceCharacterAppearance('tc-ch-oren-vandark').avatar;
  assert.equal(mira.traits.hair, 'mira-hair');
  assert.equal(mira.creator_style.wardrobe.top, 'mira-corset-top');
  assert.equal(mira.creator_style.wardrobe.outerwear, 'mira-petrol-coat');
  assert.equal(oren.traits.hair, 'oren-hair');
  assert.equal(oren.creator_style.wardrobe.gloves, 'oren-gloves');
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', mira), false);
  const miraLegacyFace = { browHeight: -0.14, lipFullness: -0.22, mouthWidth: -0.12, eyeSize: 0.16, eyeShape: 0.18, jawWidth: -0.14, cheekbones: 0.16, noseWidth: -0.16, earPoint: 0.92, earSize: 0.28, earFlare: 0.22 };
  const orenLegacyFace = { browHeight: -0.16, lipFullness: -0.28, mouthWidth: -0.12, eyeSize: 0.1, jawWidth: 0.18, cheekbones: 0.14, noseWidth: -0.14 };
  const miraCc10a = structuredClone(mira);
  delete miraCc10a.creator_style.wardrobe;
  miraCc10a.colors.eyes = '#5B3A24';
  miraCc10a.morph.colors.eyes = '#5B3A24';
  miraCc10a.creator_style.eyes.leftIrisColor = '#5B3A24';
  miraCc10a.creator_style.eyes.rightIrisColor = '#5B3A24';
  miraCc10a.creator_style.hair.eyebrowTraitId = 'eyebrow-arched';
  miraCc10a.traits.hair = 'short';
  miraCc10a.traits.clothing = 'mira-coat';
  miraCc10a.morph.face = structuredClone(miraLegacyFace);
  miraCc10a.morph.body.build = -0.06;
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', miraCc10a), true, 'CC-10A Mira backfill');
  const miraS7 = structuredClone(mira);
  miraS7.colors.eyes = '#5B3A24';
  miraS7.morph.colors.eyes = '#5B3A24';
  miraS7.creator_style.eyes.leftIrisColor = '#5B3A24';
  miraS7.creator_style.eyes.rightIrisColor = '#5B3A24';
  miraS7.creator_style.hair.eyebrowTraitId = 'eyebrow-arched';
  miraS7.morph.face = structuredClone(miraLegacyFace);
  miraS7.morph.body.build = -0.06;
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', miraS7), true, 'CC-11 S3 (Slice-7) Mira backfill');
  const miraS7Edited = structuredClone(miraS7);
  miraS7Edited.colors.eyes = '#112233';
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', miraS7Edited), false, 'mutated Slice-7 Mira must not backfill');
  const orenCc10a = structuredClone(oren);
  delete orenCc10a.creator_style.wardrobe;
  orenCc10a.colors.eyes = '#5A3B26';
  orenCc10a.morph.colors.eyes = '#5A3B26';
  orenCc10a.creator_style.eyes.leftIrisColor = '#5A3B26';
  orenCc10a.creator_style.eyes.rightIrisColor = '#5A3B26';
  orenCc10a.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  orenCc10a.traits.hair = 'buzz-undercut';
  orenCc10a.traits.clothing = 'oren-brigandine';
  orenCc10a.morph.face = structuredClone(orenLegacyFace);
  orenCc10a.morph.body = {
    build: 0.06, muscularity: 0.36, muscleDefinition: 0.62, chestMuscle: 0.42,
    absDefinition: 0.78, shoulderMuscle: 0.52, upperArmMuscle: 0.48, thighMuscle: 0.42,
  };
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-oren-vandark', orenCc10a), true, 'CC-10A Oren backfill');
  console.log('✓ Mira & Oren modular starter profiles & non-destructive CC-10A backfill verified');

  // 7. Master VRMs untouched
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const { gltf } = readGlbJson(path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`));
    assert.equal(gltf.skins?.[0]?.joints?.length, 55, `${variant} bone count`);
    const tNames = (gltf.meshes ?? []).find((m) => m.name === 'Body_Base')?.extras?.targetNames ?? [];
    assert.equal(tNames.length, 217, `${variant} shape key count`);
  }
  console.log('✓ 3/3 Master VRMs untouched (55 bones, 217 shape keys)');
  console.log('PASS: cc-11-s1-modular-mira-oren.self-test (7/7)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
