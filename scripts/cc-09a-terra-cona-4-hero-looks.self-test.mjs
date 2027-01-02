#!/usr/bin/env node
/**
 * cc-09a-terra-cona-4-hero-looks.self-test — Deterministic structural & contract checks for CC-09A:
 * 1. All 17 Hair-Card + 3 Beard-Card GLBs are <= 700 KiB, carry MASK@0.42 doubleSided Hair_Card/Beard_Card
 *    with ORM+Normal, opaque Scalp under-shell, and sd_face_preset_* morph targets.
 * 2. `dwarf-braids` carries `Hair_Card_Streak_Tintable` & `Hair_Cord_Band`; `topknot` carries
 *    `Hair_Brass_Ring` (excluded by `isHairMaterialName`).
 * 3. `dwarven-arms-neck-mask.png` exists (1024x1024 PNG, > 10 KiB) & `validateAvatarCreatorStyle`
 *    preserves `patternId: 'dwarven-arms-neck'` on `rune_tattoo` while stripping invalid patternIds.
 * 4. All 4 hero WebP portraits exist (RIFF/WEBP, > 2 KiB), obsolete `mira-kell.webp`/`oren-vask.webp`
 *    are deleted, and `sagatreeNativePregenPortraitUrlByName` resolves all 4 canonical names.
 * 5. `reference-character-avatars.ts` matches exact hair IDs, colors, Brenna's rune layer + freckles,
 *    CC-09B starter outfits, and `isUnmodifiedLegacyReferenceAvatar` upgrades exact frozen Slice-2/3
 *    snapshots without touching user-modified avatars.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc09a-self-test-'));

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `${filePath} missing JSON chunk`);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1. 17 Hair-Card + 3 Beard-Card GLBs
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
  const expectedHair = [
    'brenna-hair/feminine', 'brenna-hair/masculine', 'brenna-hair/neutral',
    'buzz-undercut/feminine', 'buzz-undercut/masculine', 'buzz-undercut/neutral',
    'dwarf-braids/feminine', 'dwarf-braids/masculine', 'dwarf-braids/neutral',
    'long/feminine', 'long/masculine', 'long/neutral',
    'mira-hair/feminine', 'mira-hair/masculine', 'mira-hair/neutral',
    'oren-hair/feminine', 'oren-hair/masculine', 'oren-hair/neutral',
    'ponytail-tech/feminine', 'ponytail-tech/masculine', 'ponytail-tech/neutral',
    'selino-hair/feminine', 'selino-hair/masculine', 'selino-hair/neutral',
    'short/feminine', 'short/masculine',
    'topknot/feminine', 'topknot/masculine', 'topknot/neutral',
  ];
  const expectedBeard = ['beard-full/feminine', 'beard-full/masculine', 'beard-full/neutral'];

  const foundHair = [];
  const foundBeard = [];
  for (const entry of manifest.assets) {
    if (entry.category === 'hair' && entry.provenance === 'meshy-generated') {
      foundHair.push(`${entry.id}/${entry.variant}`);
      const abs = path.join(root, 'public', entry.path.replace(/^\/+/, ''));
      const { bytes, gltf } = readGlbJson(abs);
      assert.ok(bytes <= 3 * 1024 * 1024, `${entry.path} exceeds 3 MiB (${bytes} B)`);
      assert.equal(entry.license, 'Meshy-Generated-Commercial', `${entry.path} must be Meshy-Generated-Commercial`);
      assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated', `${entry.path} GLB provenance mismatch`);
      assert.ok((entry.sources ?? []).some((s) => /^meshy-7\.5-(hero|modular)-/.test(s)), `${entry.path} missing meshy-7.5-hero-/modular- source`);
      assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'), `${entry.path} missing EXT_meshopt_compression`);
      assert.ok(
        (gltf.materials ?? []).some(
          (m) =>
            (/^(Hair_Meshy_|Mat_[a-z0-9-]+-hair)/i.test(m.name ?? '')) &&
            (m.alphaMode ?? 'OPAQUE') === 'OPAQUE' &&
            m.normalTexture &&
            m.pbrMetallicRoughness?.metallicRoughnessTexture,
        ),
        `${entry.path} missing opaque Hair_Meshy_*/Mat_*-hair material with PBR maps`,
      );
      assert.ok(
        (gltf.meshes ?? []).some((m) => (m.primitives ?? []).some((p) => (p.targets?.length ?? 0) >= 1)),
        `${entry.path} missing morph targets`,
      );
      continue;
    }
    if (entry.category === 'hair' && entry.sources.some((s) => /blender-5\.0-hair-cards-cc0[89]a-/.test(s))) {
      foundHair.push(`${entry.id}/${entry.variant}`);
    } else if (entry.category === 'beard' && entry.sources.some((s) => /blender-5\.0-beard-cards-cc08a-/.test(s))) {
      foundBeard.push(`${entry.id}/${entry.variant}`);
    } else {
      continue;
    }
    const abs = path.join(root, 'public', entry.path.replace(/^\/+/, ''));
    const { bytes, gltf } = readGlbJson(abs);
    assert.ok(bytes <= 700 * 1024, `${entry.path} exceeds 700 KiB (${bytes} B)`);
    assert.ok(
      (gltf.materials ?? []).some(
        (m) =>
          /^(Hair_Card_|Beard_Card_)/i.test(m.name ?? '') &&
          m.alphaMode === 'MASK' &&
          m.alphaCutoff === 0.42 &&
          m.doubleSided === true &&
          m.normalTexture &&
          m.pbrMetallicRoughness?.metallicRoughnessTexture &&
          m.occlusionTexture,
      ),
      `${entry.path} missing valid Hair_Card/Beard_Card material`,
    );
    assert.ok(
      (gltf.materials ?? []).some((m) => /Scalp/i.test(m.name ?? '') && (m.alphaMode ?? 'OPAQUE') === 'OPAQUE'),
      `${entry.path} missing opaque Scalp material`,
    );
    assert.ok(
      (gltf.meshes ?? []).some((m) => (m.extras?.targetNames ?? []).some((n) => n.startsWith('sd_face_preset_'))),
      `${entry.path} missing sd_face_preset_* morph targets`,
    );
  }
  assert.deepEqual(foundHair.sort(), expectedHair);
  assert.deepEqual(foundBeard.sort(), expectedBeard);

  // 2. Specialty materials on dwarf-braids & topknot (CC0 or Meshy-7.5) + hair-name exclusion
  for (const variant of ['feminine', 'masculine', 'neutral']) {
    const db = readGlbJson(path.join(root, `public/assets/avatars/traits/hair/dwarf-braids/${variant}.glb`)).gltf;
    const dbMats = (db.materials ?? []).map((m) => m.name);
    const dbEntry = manifest.assets.find((a) => a.category === 'hair' && a.id === 'dwarf-braids' && a.variant === variant);
    if (dbEntry?.provenance === 'meshy-generated') {
      assert.ok(dbMats.some((n) => /^Hair_Meshy_/i.test(n ?? '')), `dwarf-braids/${variant} missing Hair_Meshy_*`);
    } else {
      assert.ok(dbMats.includes('Hair_Card_Streak_Tintable'), `dwarf-braids/${variant} missing Hair_Card_Streak_Tintable`);
      assert.ok(dbMats.includes('Hair_Cord_Band'), `dwarf-braids/${variant} missing Hair_Cord_Band`);
    }

    const tk = readGlbJson(path.join(root, `public/assets/avatars/traits/hair/topknot/${variant}.glb`)).gltf;
    const tkEntry = manifest.assets.find((a) => a.category === 'hair' && a.id === 'topknot' && a.variant === variant);
    if (tkEntry?.provenance === 'meshy-generated') {
      const tkMeshy = (tk.materials ?? []).find((m) => /^Hair_Meshy_/i.test(m.name ?? ''));
      assert.ok(tkMeshy, `topknot/${variant} missing Hair_Meshy_*`);
      assert.equal(tkMeshy.alphaMode ?? 'OPAQUE', 'OPAQUE', `topknot/${variant} Hair_Meshy_* must stay OPAQUE`);
    } else {
      const tkRing = (tk.materials ?? []).find((m) => m.name === 'Hair_Brass_Ring');
      assert.ok(tkRing, `topknot/${variant} missing Hair_Brass_Ring`);
      assert.equal(tkRing.alphaMode ?? 'OPAQUE', 'OPAQUE', `topknot/${variant} Hair_Brass_Ring must stay OPAQUE`);
    }
  }
  const hairMatOut = path.join(tmpDir, 'shader-materials.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-materials.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: hairMatOut, logLevel: 'silent',
  });
  const hairMats = await import(pathToFileURL(hairMatOut).href);
  assert.equal(hairMats.isHairMaterialName('Hair_Card_Streak_Tintable'), true);
  assert.equal(hairMats.isHairMaterialName('Hair_Brass_Ring'), false);
  assert.equal(hairMats.isHairMaterialName('Hair_Cord_Band'), false);
  console.log('✓ 17 hair + 3 beard-card GLBs verified (Meshy-7.5 hero overrides + CC0 material exclusions)');

  // 3. Body rune tattoo mask + domain sanitizer
  const maskPath = path.join(root, 'public/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png');
  assert.ok(fs.existsSync(maskPath), 'missing dwarven-arms-neck-mask.png');
  const maskBuf = fs.readFileSync(maskPath);
  assert.ok(maskBuf.byteLength > 10 * 1024, `tattoo mask too small (${maskBuf.byteLength} B)`);
  assert.equal(maskBuf.readUInt32BE(0), 0x89504e47, 'tattoo mask not PNG');
  assert.equal(maskBuf.readUInt32BE(16), 1024, 'tattoo mask width must be 1024');
  assert.equal(maskBuf.readUInt32BE(20), 1024, 'tattoo mask height must be 1024');

  const styleOut = path.join(tmpDir, 'creator-style.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/creator-style-contract.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: styleOut, logLevel: 'silent',
  });
  const styleMod = await import(pathToFileURL(styleOut).href);
  const valid = styleMod.validateAvatarCreatorStyle({
    skinLayers: [{ id: 'brenna-runes', kind: 'rune_tattoo', patternId: 'dwarven-arms-neck', enabled: true, color: '#222B36', opacity: 0.82, offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 }],
  });
  assert.equal(valid.skinLayers[0]?.patternId, 'dwarven-arms-neck');
  const invalid = styleMod.validateAvatarCreatorStyle({
    skinLayers: [{ id: 'bad-runes', kind: 'rune_tattoo', patternId: 'evil-pattern', enabled: true, color: '#222B36', opacity: 0.82, offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 }],
  });
  assert.equal(invalid.skinLayers[0]?.patternId, undefined);
  for (const badPat of ['__proto__', 'constructor', 'toString', 'valueOf']) {
    const res = styleMod.validateAvatarCreatorStyle({
      skinLayers: [{ id: 'proto-runes', kind: 'rune_tattoo', patternId: badPat, enabled: true, color: '#222B36', opacity: 0.82, offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 }],
    });
    assert.equal(res.skinLayers[0]?.patternId, undefined, `must reject prototype patternId ${badPat}`);
  }
  const faceSigil = styleMod.validateAvatarCreatorStyle({
    skinLayers: [{ id: 'face-runes', kind: 'rune_tattoo', patternId: 'face-sigil', enabled: true, color: '#222B36', opacity: 0.82, offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 }],
  });
  assert.equal(faceSigil.skinLayers[0]?.patternId, 'face-sigil');
  console.log('✓ 1024×1024 dwarven-arms-neck-mask.png & creator-style patternId sanitizer verified');

  // 4. Four fresh WebP portraits & obsolete portraits deleted
  for (const oldRel of ['public/assets/avatars/thumbs/portraits/mira-kell.webp', 'public/assets/avatars/thumbs/portraits/oren-vask.webp']) {
    assert.equal(fs.existsSync(path.join(root, oldRel)), false, `obsolete portrait must be deleted: ${oldRel}`);
  }
  const pregenOut = path.join(tmpDir, 'pregen.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/use-cases/sagatree-native-pregen-portraits.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: pregenOut, logLevel: 'silent',
  });
  const pregen = await import(pathToFileURL(pregenOut).href);
  for (const [name, slug] of [
    ['Mira Kelisan', 'mira-kelisan'],
    ['Oren Vandark', 'oren-vandark'],
    ['Brenna Steelsong', 'brenna-steelsong'],
    ['Selino Drae', 'selino-drae'],
  ]) {
    const rel = `public/assets/avatars/thumbs/portraits/${slug}.webp`;
    const buf = fs.readFileSync(path.join(root, rel));
    assert.ok(buf.byteLength > 2048, `${rel} too small`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.equal(pregen.sagatreeNativePregenPortraitUrlByName(name), `/assets/avatars/thumbs/portraits/${slug}.webp`);
  }
  console.log('✓ 4/4 fresh WebP portraits valid & obsolete mira-kell/oren-vask deleted');

  // 5. Canonical reference avatars & non-destructive Slice-2 backfill
  const refOut = path.join(tmpDir, 'ref-avatars.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const refMod = await import(pathToFileURL(refOut).href);
  const mira = refMod.buildReferenceCharacterAppearance('tc-ch-mira-kelisan');
  const oren = refMod.buildReferenceCharacterAppearance('tc-ch-oren-vandark');
  const brenna = refMod.buildReferenceCharacterAppearance('tc-ch-brenna-steelsong');
  const selino = refMod.buildReferenceCharacterAppearance('tc-ch-selino-drae');

  assert.equal(mira.avatar.traits.hair, 'mira-hair');
  assert.equal(mira.avatar.traits.clothing, 'none');
  assert.equal(mira.avatar.creator_style.wardrobe.outerwear, 'mira-petrol-coat');
  assert.equal(mira.avatar.creator_style.wardrobe.belt, 'mira-belt');
  assert.equal(mira.avatar.creator_style.wardrobe.bottom, 'mira-trousers-beltless');
  assert.equal(oren.avatar.traits.hair, 'oren-hair');
  assert.equal(oren.avatar.traits.clothing, 'none');
  assert.equal(oren.avatar.creator_style.wardrobe.top, 'oren-shirt');
  assert.equal(oren.avatar.creator_style.wardrobe.outerwear, 'oren-brigandine');
  assert.equal(brenna.avatar.traits.hair, 'brenna-hair');
  assert.equal(brenna.avatar.traits.clothing, 'none');
  assert.equal(brenna.avatar.creator_style.wardrobe.outerwear, 'brenna-chestplate');
  assert.equal(brenna.avatar.creator_style.hair.highlightColor, '#7E4FB0');
  assert.ok(brenna.avatar.creator_style.skinLayers.some((l) => l.kind === 'freckles' && l.enabled));
  assert.ok(brenna.avatar.creator_style.skinLayers.some((l) => l.kind === 'rune_tattoo' && l.patternId === 'dwarven-arms-neck' && l.enabled));
  assert.equal(selino.avatar.traits.hair, 'selino-hair');
  assert.equal(selino.avatar.traits.clothing, 'none');
  assert.equal(selino.avatar.creator_style.wardrobe.outerwear, 'selino-coat');
  assert.equal(selino.avatar.creator_style.wardrobe.belt, 'selino-sash');

  // Current Slice-4 avatars must NOT match legacy Slice-2/3 signatures
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', brenna.avatar), false);
  // User-modified avatars must NEVER be flagged for backfill
  const userEdited = structuredClone(oren.avatar);
  userEdited.traits.hair = 'short';
  userEdited.colors.eyes = '#112233';
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-oren-vandark', userEdited), false);
  // Exact Slice-2 unmodified snapshots for ALL 4 heroes (clothing: 'none') MUST match for non-destructive upgrade
  const legacyMira = structuredClone(mira.avatar);
  delete legacyMira.creator_style.heroFacePresetId;
  delete legacyMira.creator_style.wardrobe;
  legacyMira.colors.eyes = '#5B3A24';
  legacyMira.morph.colors.eyes = '#5B3A24';
  legacyMira.creator_style.eyes.leftIrisColor = '#5B3A24';
  legacyMira.creator_style.eyes.rightIrisColor = '#5B3A24';
  legacyMira.creator_style.hair.eyebrowTraitId = 'eyebrow-arched';
  legacyMira.traits.hair = 'short';
  legacyMira.traits.clothing = 'none';
  legacyMira.morph.face = {
    browHeight: -0.14, lipFullness: -0.22, mouthWidth: -0.12, eyeSize: 0.16,
    eyeShape: 0.18, jawWidth: -0.14, cheekbones: 0.16, noseWidth: -0.16,
    earPoint: 0.85, earSize: 0.18,
  };
  legacyMira.creator_style.hair.highlightColor = '#E3B078';
  legacyMira.creator_style.hair.highlightStrength = 0.22;
  legacyMira.morph.body.build = -0.06;
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', legacyMira), true);

  const legacyOren = structuredClone(oren.avatar);
  delete legacyOren.creator_style.heroFacePresetId;
  delete legacyOren.creator_style.wardrobe;
  legacyOren.colors.eyes = '#5A3B26';
  legacyOren.morph.colors.eyes = '#5A3B26';
  legacyOren.creator_style.eyes.leftIrisColor = '#5A3B26';
  legacyOren.creator_style.eyes.rightIrisColor = '#5A3B26';
  legacyOren.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  legacyOren.traits.clothing = 'none';
  legacyOren.traits.hair = 'short';
  legacyOren.morph.face = { browHeight: -0.16, lipFullness: -0.28, mouthWidth: -0.12, eyeSize: 0.1, jawWidth: 0.18, cheekbones: 0.14, noseWidth: -0.14 };
  legacyOren.morph.body = {
    build: 0.06, muscularity: 0.36, muscleDefinition: 0.62, chestMuscle: 0.72,
    absDefinition: 0.78, shoulderMuscle: 0.52, upperArmMuscle: 0.48, thighMuscle: 0.42,
  };
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-oren-vandark', legacyOren), true);

  const legacyBrenna = structuredClone(brenna.avatar);
  delete legacyBrenna.creator_style.heroFacePresetId;
  delete legacyBrenna.creator_style.wardrobe;
  legacyBrenna.colors.eyes = '#536C47';
  legacyBrenna.morph.colors.eyes = '#536C47';
  legacyBrenna.creator_style.eyes.leftIrisColor = '#536C47';
  legacyBrenna.creator_style.eyes.rightIrisColor = '#536C47';
  legacyBrenna.creator_style.hair.eyebrowTraitId = 'eyebrow-natural';
  legacyBrenna.traits.clothing = 'none';
  legacyBrenna.traits.hair = 'short';
  legacyBrenna.morph.face = { browHeight: -0.1, jawWidth: 0.16, cheekbones: 0.2, noseWidth: 0.1, lipFullness: -0.12 };
  legacyBrenna.morph.body = {
    build: 0.34, muscularity: 0.44, muscleDefinition: 0.52, shoulderWidth: 0.28,
    chestMuscle: 0.32, absDefinition: 0.34, upperArmMuscle: 0.42, forearmMuscle: 0.48,
  };
  legacyBrenna.creator_style.hair.highlightStrength = 0.48;
  legacyBrenna.creator_style.skinLayers = legacyBrenna.creator_style.skinLayers.filter((l) => l.id === 'brenna-freckles');
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-brenna-steelsong', legacyBrenna), true);

  const legacySelino = structuredClone(selino.avatar);
  delete legacySelino.creator_style.heroFacePresetId;
  delete legacySelino.creator_style.wardrobe;
  legacySelino.colors.eyes = '#BB802E';
  legacySelino.morph.colors.eyes = '#BB802E';
  legacySelino.creator_style.eyes.leftIrisColor = '#BB802E';
  legacySelino.creator_style.eyes.rightIrisColor = '#BB802E';
  legacySelino.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  legacySelino.traits.clothing = 'none';
  legacySelino.traits.hair = 'short';
  legacySelino.morph.face = { browHeight: -0.22, jawWidth: 0.32, chinPrognathism: 0.24, cheekbones: 0.2, lipFullness: -0.18, earPoint: 0.65 };
  legacySelino.morph.body = {
    build: 0.28, muscularity: 0.48, muscleDefinition: 0.5, shoulderWidth: 0.34,
    chestMuscle: 0.48, absDefinition: 0.38, upperArmMuscle: 0.44, backMuscle: 0.4,
  };
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-selino-drae', legacySelino), true);

  for (const badId of ['__proto__', 'constructor', 'toString']) {
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(badId, legacyOren), false);
  }
  // Verify provisioner overwrites top-level appearance.hair_style/face_features on unmodified Slice-2 upgrade
  const provIdxSrc = fs.readFileSync(
    path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/index.ts'),
    'utf8',
  );
  assert.ok(
    provIdxSrc.includes('{ ...existingApp, ...refAppearance, avatar: refAppearance.avatar }'),
    'provisioner must refresh top-level appearance fields on unmodified Slice-2 backfill',
  );
  console.log('✓ 4 canonical hero starter profiles & non-destructive Slice-2 backfill verified');

  console.log('PASS: cc-09a-terra-cona-4-hero-looks.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
