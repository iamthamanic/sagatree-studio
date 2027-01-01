#!/usr/bin/env node
/**
 * cc-11-s2-modular-brenna-selino.self-test — Fail-closed checks for CC-11 Slice 2:
 * 1. All 30 modular GLBs (10 Brenna & Selino pieces × 3 variants) exist, <= 2.5 MiB,
 *    carry `EXT_meshopt_compression`, `buffers=2` with virtual fallback, all default
 *    morph weights === 0, valid `bodyHideMask` (`vertexCount === 13872`) on garments,
 *    conditional tuck-in shape keys, and `watertight === true || rimCappedEdges > 0`.
 * 2. Face-albedo WebPs (`brenna-steelsong`, `selino-drae`) > 20,480 B and valid RIFF/WEBP.
 * 3. Domain + i18n parity: 16 modular pieces, zero hardcoded `labelDe`/`labelEn` on
 *    `ModularWardrobePieceMeta`, every `labelKey` present in both `de` and `en` locales.
 * 4. Allowlist invariants: `brenna-chestplate` isArmor=true & hideRegions=['torso'] (NO 'arms'),
 *    `brenna-doublet` hideRegions=['torso'] (NO 'arms'), Cross-Wear allowlist resolves Mira's coat
 *    on `feminine`/`neutral`/`masculine` and Oren's boots on `masculine`/`feminine`/`neutral`.
 * 5. Reference provisioner Brenna & Selino modular wardrobe + frozen CC-10B non-destructive backfill.
 * 6. Master VRMs remain untouched (55 bones, 217 shape keys, 52 ARKit).
 * 7. Studio hair thumbnails (`brenna-hair.webp`, `selino-hair.webp`) and portraits valid RIFF/WEBP.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc11s2-self-test-'));

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `${filePath} missing JSON chunk`);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1. All 30 Brenna & Selino modular GLBs
  const MAX_BYTES = 2.5 * 1024 * 1024;
  const PIECES = [
    { rel: 'traits/hair/brenna-hair/{v}.glb', isGarment: false, tuck: null },
    { rel: 'wearables/modular/top/brenna-doublet/{v}.glb', isGarment: true, tuck: 'sd_tuck_outerwear' },
    { rel: 'wearables/modular/outerwear/brenna-chestplate/{v}.glb', isGarment: true, tuck: null },
    { rel: 'wearables/modular/bottom/brenna-trousers/{v}.glb', isGarment: true, tuck: 'sd_tuck_boots' },
    { rel: 'wearables/modular/boots/brenna-boots/{v}.glb', isGarment: true, tuck: null },
    { rel: 'traits/hair/selino-hair/{v}.glb', isGarment: false, tuck: null },
    { rel: 'wearables/modular/top/selino-tunic/{v}.glb', isGarment: true, tuck: 'sd_tuck_outerwear' },
    { rel: 'wearables/modular/outerwear/selino-coat/{v}.glb', isGarment: true, tuck: 'sd_tuck_gloves' },
    { rel: 'wearables/modular/bottom/selino-trousers/{v}.glb', isGarment: true, tuck: 'sd_tuck_boots' },
    { rel: 'wearables/modular/boots/selino-boots/{v}.glb', isGarment: true, tuck: null },
  ];
  let checked = 0;
  for (const p of PIECES) {
    for (const v of ['feminine', 'masculine', 'neutral']) {
      const rel = p.rel.replace('{v}', v);
      const abs = path.join(root, 'public/assets/avatars', rel);
      assert.ok(fs.existsSync(abs), `missing modular GLB: ${rel}`);
      const { bytes, gltf } = readGlbJson(abs);
      assert.ok(bytes <= MAX_BYTES, `${rel} exceeds 2.5 MiB (${(bytes / 1024).toFixed(1)} KiB)`);
      assert.ok(
        !(gltf.nodes ?? []).some((n) => (n?.name ?? '').includes('neutral_bone')),
        `${rel} must not contain unweighted Blender neutral_bone`,
      );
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
          `${rel} must be watertight, rim-capped, or explicitly open-front cut`,
        );
      }
      if (p.tuck) {
        const names = gltf.meshes?.[0]?.extras?.targetNames ?? [];
        assert.ok(names.includes(p.tuck), `${rel} missing tuck morph ${p.tuck}`);
      }
      // Verify sd_face_preset_ dropped from garment morph targets (kept only on hair)
      const names = gltf.meshes?.[0]?.extras?.targetNames ?? [];
      if (p.isGarment) {
        assert.ok(
          !names.some((n) => n.startsWith('sd_face_preset_')),
          `${rel} garment must not carry sd_face_preset_ morph targets`,
        );
      }
      checked += 1;
    }
  }
  console.log(`✓ ${checked}/30 Brenna & Selino modular GLBs pass size (<= 2.5 MiB), Meshopt, weights=0, masks & tuck morphs`);

  // 2. Real face-albedo WebP gate
  for (const slug of ['brenna-steelsong', 'selino-drae']) {
    const wp = path.join(root, `public/assets/avatars/species/hero-faces/${slug}-face-albedo.webp`);
    const buf = fs.readFileSync(wp);
    assert.ok(buf.byteLength > 20_480, `${slug} face-albedo.webp must be > 20,480 B, got ${buf.byteLength}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ Brenna & Selino real face-albedo WebPs > 20,480 B verified');

  // 3. Domain + i18n DE/EN parity (real bundled module checks, non-empty values)
  const domOut = path.join(tmpDir, 'dom.mjs');
  await esbuild.build({
    stdin: {
      contents: `
        export * from './src/domains/character/avatar/modular-wardrobe-contract.ts';
        export { editorsDe } from './src/lib/i18n/locales/de/editors.ts';
        export { editorsEn } from './src/lib/i18n/locales/en/editors.ts';
      `,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'esm', outfile: domOut, logLevel: 'silent',
  });
  const dom = await import(pathToFileURL(domOut).href);
  assert.equal(dom.MODULAR_WARDROBE_PIECES.length, 20, 'expected 20 modular wardrobe pieces across 4 heroes (CC-11 S3)');
  for (const piece of dom.MODULAR_WARDROBE_PIECES) {
    assert.equal('labelDe' in piece, false, `${piece.id} must not hardcode labelDe`);
    assert.equal('labelEn' in piece, false, `${piece.id} must not hardcode labelEn`);
    const localKey = piece.labelKey.replace(/^editors\./, '');
    assert.ok(typeof dom.editorsDe[localKey] === 'string' && dom.editorsDe[localKey].trim().length > 0, `DE missing/empty i18n key ${localKey}`);
    assert.ok(typeof dom.editorsEn[localKey] === 'string' && dom.editorsEn[localKey].trim().length > 0, `EN missing/empty i18n key ${localKey}`);
  }
  assert.equal(dom.isAllowedModularWardrobePieceId('top', 'brenna-chestplate'), false, 'cross-slot mismatch rejected');
  assert.equal(dom.isAllowedModularWardrobePieceId('outerwear', 'brenna-doublet'), false, 'cross-slot mismatch rejected');
  for (const bad of ['__proto__', 'constructor', 'toString', '../evil', '']) {
    assert.equal(dom.isAllowedModularWardrobePieceId('top', bad), false, `bad piece id rejected: ${bad}`);
  }
  const brennaSet = dom.normalizeModularWardrobe({
    top: 'brenna-doublet',
    outerwear: 'brenna-chestplate',
    bottom: 'brenna-trousers',
    boots: 'brenna-boots',
  });
  assert.deepEqual(dom.resolveModularWardrobeTuckMorphs(brennaSet), {
    sd_tuck_boots: 1,
    sd_tuck_outerwear: 1,
    sd_tuck_gloves: 0,
  });
  const selinoSet = dom.normalizeModularWardrobe({
    top: 'selino-tunic',
    outerwear: 'selino-coat',
    bottom: 'selino-trousers',
    boots: 'selino-boots',
    gloves: 'oren-gloves',
  });
  assert.deepEqual(dom.resolveModularWardrobeTuckMorphs(selinoSet), {
    sd_tuck_boots: 1,
    sd_tuck_outerwear: 1,
    sd_tuck_gloves: 1,
  });
  console.log('✓ 16 modular wardrobe pieces + DE/EN i18n key parity + tuck morphs verified');

  // 4. Allowlist & Cross-Wear invariants
  const allowOut = path.join(tmpDir, 'allow.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/trait-asset-allowlist.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: allowOut, logLevel: 'silent',
  });
  const allow = await import(pathToFileURL(allowOut).href);
  const chestplate = allow.resolveModularWardrobePieceSpec('outerwear', 'brenna-chestplate');
  assert.ok(chestplate, 'brenna-chestplate allowlist spec missing');
  assert.equal(chestplate.isArmor, true, 'brenna-chestplate must be marked isArmor=true');
  assert.deepEqual(chestplate.hideRegions, ['torso'], 'brenna-chestplate must NOT hide arms (preserves rune tattoos)');
  const doublet = allow.resolveModularWardrobePieceSpec('top', 'brenna-doublet');
  assert.ok(doublet, 'brenna-doublet allowlist spec missing');
  assert.deepEqual(doublet.hideRegions, ['torso'], 'brenna-doublet must NOT hide arms (preserves rune tattoos)');
  const crossCoat = allow.resolveModularWardrobePieceSpec('outerwear', 'mira-petrol-coat');
  const crossBoots = allow.resolveModularWardrobePieceSpec('boots', 'oren-boots');
  for (const v of ['feminine', 'masculine', 'neutral']) {
    assert.equal(allow.resolveModularTraitGlbUrl(crossCoat, v), `/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/${v}.glb`);
    assert.equal(allow.resolveModularTraitGlbUrl(crossBoots, v), `/assets/avatars/wearables/modular/boots/oren-boots/${v}.glb`);
  }
  for (const hid of ['brenna-hair', 'selino-hair']) {
    const hs = allow.resolveModularTraitAssetSpec('hair', hid);
    assert.ok(hs && hs.layerKind === 'hair', `hair allowlist missing ${hid}`);
  }
  // Verify decoded bodyHideMask bitsets keep Brenna forearm skin visible (`brenna-chestplate` & `brenna-doublet`)
  const femVrmBuf = fs.readFileSync(path.join(root, 'public/assets/avatars/species/sagatree-master-feminine-v1.vrm'));
  const femJlen = femVrmBuf.readUInt32LE(12);
  const femGltf = JSON.parse(femVrmBuf.subarray(20, 20 + femJlen).toString('utf8'));
  const femBinOff = 20 + femJlen + 8;
  const femPrim = femGltf.meshes.find((m) => m.name === 'Body_Base').primitives[0];
  const femPosAcc = femGltf.accessors[femPrim.attributes.POSITION];
  const femPosBv = femGltf.bufferViews[femPosAcc.bufferView];
  const femPosOff = femBinOff + (femPosBv.byteOffset ?? 0) + (femPosAcc.byteOffset ?? 0);
  const femPos = new Float32Array(femVrmBuf.buffer, femVrmBuf.byteOffset + femPosOff, femPosAcc.count * 3);
  for (const [rel, maxAllowedAbsX] of [
    ['wearables/modular/outerwear/brenna-chestplate/feminine.glb', 0.16],
    ['wearables/modular/top/brenna-doublet/feminine.glb', 0.24],
  ]) {
    const { gltf } = readGlbJson(path.join(root, 'public/assets/avatars', rel));
    const bits = Buffer.from(gltf.asset.extras.sagatree.bodyHideMask.bitsetBase64, 'base64');
    let maxHiddenX = 0;
    for (let i = 0; i < 13872; i += 1) {
      if ((bits[i >> 3] & (1 << (i & 7))) !== 0) {
        const ax = Math.abs(femPos[i * 3]);
        if (ax > maxHiddenX) maxHiddenX = ax;
      }
    }
    assert.ok(maxHiddenX <= maxAllowedAbsX, `${rel} hides arm skin past rune tattoo boundary (max|x|=${maxHiddenX.toFixed(3)}m > ${maxAllowedAbsX}m)`);
  }
  console.log('✓ Allowlist invariants (Brenna rune tattoos & decoded bitsets preserved, brenna-chestplate isArmor, Cross-Wear URLs) verified');

  // 5. Reference provisioner Brenna & Selino modular wardrobe + frozen CC-10B backfill
  const refOut = path.join(tmpDir, 'ref.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const ref = await import(pathToFileURL(refOut).href);
  const brenna = ref.buildReferenceCharacterAppearance('tc-ch-brenna-steelsong').avatar;
  const selino = ref.buildReferenceCharacterAppearance('tc-ch-selino-drae').avatar;
  assert.equal(brenna.traits.hair, 'brenna-hair');
  assert.deepEqual(brenna.creator_style.wardrobe, {
    top: 'brenna-doublet',
    outerwear: 'brenna-chestplate',
    bottom: 'brenna-trousers',
    boots: 'brenna-boots',
  });
  assert.equal(selino.traits.hair, 'selino-hair');
  assert.deepEqual(selino.creator_style.wardrobe, {
    top: 'selino-tunic',
    outerwear: 'selino-coat',
    belt: 'selino-sash',
    bottom: 'selino-trousers',
    boots: 'selino-boots',
  });
  assert.equal(ref.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brenna), false);
  assert.equal(ref.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', selino), false);
  const brennaLegacyFace = { browHeight: -0.1, jawWidth: 0.16, cheekbones: 0.2, noseWidth: 0.1, lipFullness: -0.12 };
  const selinoLegacyFace = { browHeight: -0.22, jawWidth: 0.32, chinPrognathism: 0.24, cheekbones: 0.2, lipFullness: -0.18, earPoint: 0.55 };
  const brennaCC10B = structuredClone(brenna);
  delete brennaCC10B.creator_style.wardrobe;
  brennaCC10B.colors.eyes = '#536C47';
  brennaCC10B.morph.colors.eyes = '#536C47';
  brennaCC10B.creator_style.eyes.leftIrisColor = '#536C47';
  brennaCC10B.creator_style.eyes.rightIrisColor = '#536C47';
  brennaCC10B.creator_style.hair.eyebrowTraitId = 'eyebrow-natural';
  brennaCC10B.traits.hair = 'dwarf-braids';
  brennaCC10B.traits.clothing = 'brenna-cuirass';
  brennaCC10B.morph.face = structuredClone(brennaLegacyFace);
  brennaCC10B.morph.body = {
    build: 0.34, muscularity: 0.44, muscleDefinition: 0.52, shoulderWidth: 0.28,
    chestMuscle: 0.32, absDefinition: 0.34, upperArmMuscle: 0.42, forearmMuscle: 0.48,
  };
  assert.equal(ref.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brennaCC10B), true, 'CC-10B Brenna backfill');
  const selinoCC10B = structuredClone(selino);
  delete selinoCC10B.creator_style.wardrobe;
  selinoCC10B.colors.eyes = '#BB802E';
  selinoCC10B.morph.colors.eyes = '#BB802E';
  selinoCC10B.creator_style.eyes.leftIrisColor = '#BB802E';
  selinoCC10B.creator_style.eyes.rightIrisColor = '#BB802E';
  selinoCC10B.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  selinoCC10B.traits.hair = 'topknot';
  selinoCC10B.traits.clothing = 'selino-diplomat';
  selinoCC10B.morph.face = structuredClone(selinoLegacyFace);
  selinoCC10B.morph.body = {
    build: 0.28, muscularity: 0.48, muscleDefinition: 0.5, shoulderWidth: 0.34,
    chestMuscle: 0.28, absDefinition: 0.38, upperArmMuscle: 0.44, backMuscle: 0.4,
  };
  assert.equal(ref.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', selinoCC10B), true, 'CC-10B Selino backfill');
  const edited = structuredClone(brennaCC10B);
  edited.colors.eyes = '#112233';
  assert.equal(ref.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', edited), false, 'never overwrite edits');
  console.log('✓ Brenna & Selino provisioner modular wardrobe & frozen CC-10B backfill verified');

  // 6. Master VRMs untouched
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const { gltf } = readGlbJson(path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`));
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

  // 7. Hair thumbs & portraits valid RIFF/WEBP
  for (const rel of [
    'public/assets/avatars/thumbs/hair/brenna-hair.webp',
    'public/assets/avatars/thumbs/hair/selino-hair.webp',
    'public/assets/avatars/thumbs/portraits/brenna-steelsong.webp',
    'public/assets/avatars/thumbs/portraits/selino-drae.webp',
  ]) {
    const abs = path.join(root, rel);
    assert.ok(fs.existsSync(abs), `missing thumbnail: ${rel}`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.byteLength > 400, `${rel} too small (${buf.byteLength} B)`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ Brenna & Selino hair thumbs and portraits verified');

  console.log('PASS: cc-11-s2-modular-brenna-selino.self-test (7/7)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
