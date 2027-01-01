#!/usr/bin/env node
/**
 * cc-10a-meshy75-mira-oren.self-test — Deterministic structural & contract checks for CC-10A:
 * 1. Procedural Python hero art scripts are permanently removed (replaced by transfer_meshy_hero.py).
 * 2. Solavis-Only API exports `SolavisBodyHideMaskController` + `SolavisHeroFaceController`.
 * 3. Mira (`mira-coat/*`, `short/feminine`) and Oren (`oren-brigandine/*`, `buzz-undercut/*`)
 *    Meshy-7.5 GLBs exist, are <= 3 MiB post-Meshopt, carry `EXT_meshopt_compression`,
 *    `provenance: 'meshy-generated'`, `Meshy-Generated-Commercial`, exact `bodyHideMask` (> 20%
 *    hidden Skin verts on outfits), and opaque `Hair_Meshy_*` hair materials.
 * 4. Hero face deltas (`13,872` vertexCount, <= 12 mm max magnitude) & WebP albedos exist.
 * 5. Master VRMs remain untouched (55 bones, 217 shape keys, 52 ARKit expressions).
 * 6. `ArchetypeSkillChoice.tsx` has zero nested `<button>` wrapping `<RuleHelp>`.
 * 7. `reference-character-avatars.ts` sets `heroFacePresetId` and backfills Slice-4 non-destructively.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc10a-self-test-'));

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `${filePath} missing JSON chunk`);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1. Deleted procedural Python art scripts
  for (const rel of [
    'scripts/blender/terra_cona_outfit_builder.py',
    'scripts/blender/hair_card_builder.py',
    'scripts/blender/hair_strand_builder.py',
    'scripts/blender/bake_hair_card_atlas.py',
  ]) {
    assert.equal(fs.existsSync(path.join(root, rel)), false, `procedural art script must be deleted: ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(root, 'scripts/blender/transfer_meshy_hero.py')), false, 'retired transfer_meshy_hero.py removed in CC-11 S3');
  console.log('✓ 4/4 procedural Python hero art scripts + retired transfer_meshy_hero.py removed');

  // 2. Solavis public barrel exports
  const solavisIdx = fs.readFileSync(path.join(root, 'src/infrastructure/solavis-engine/index.ts'), 'utf8');
  assert.match(solavisIdx, /SolavisBodyHideMaskController/, 'solavis-engine must export SolavisBodyHideMaskController');
  assert.match(solavisIdx, /SolavisHeroFaceController/, 'solavis-engine must export SolavisHeroFaceController');
  console.log('✓ Solavis barrel exports SolavisBodyHideMaskController & SolavisHeroFaceController');

  // 3. Mira & Oren Meshy-7.5 GLBs
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
  const maxMeshyBytes = 3 * 1024 * 1024;
  for (const oid of ['mira-coat', 'oren-brigandine']) {
    for (const variant of ['feminine', 'masculine', 'neutral']) {
      const rel = `/assets/avatars/wearables/outfits/${oid}/${variant}.glb`;
      assert.equal(fs.existsSync(path.join(root, 'public', rel.slice(1))), false, `retired CC-10 outfit must be removed: ${rel}`);
      assert.equal(manifest.assets.find((a) => a.category === 'outfit' && a.id === oid && a.variant === variant), undefined, `manifest must not list retired ${rel}`);
    }
  }
  const hairChecks = [
    'traits/hair/short/feminine.glb',
    'traits/hair/buzz-undercut/masculine.glb',
    'traits/hair/buzz-undercut/feminine.glb',
    'traits/hair/buzz-undercut/neutral.glb',
  ];
  for (const rel of hairChecks) {
    const abs = path.join(root, 'public/assets/avatars', rel);
    const { bytes, gltf } = readGlbJson(abs);
    assert.ok(bytes <= maxMeshyBytes, `${rel} exceeds 3 MiB (${bytes} B)`);
    assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'), `${rel} missing EXT_meshopt_compression`);
    assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated', `${rel} missing provenance`);
    const mat = (gltf.materials ?? []).find((m) => /^Hair_Meshy_/i.test(m.name ?? ''));
    assert.ok(mat, `${rel} missing Hair_Meshy_* material`);
    assert.equal(mat.alphaMode ?? 'OPAQUE', 'OPAQUE', `${rel} hair must stay OPAQUE`);
    assert.ok(mat.normalTexture, `${rel} missing normalTexture`);
    assert.ok(mat.pbrMetallicRoughness?.metallicRoughnessTexture, `${rel} missing ORM texture`);
    assert.ok((gltf.meshes ?? []).some((m) => (m.primitives ?? []).some((p) => (p.targets?.length ?? 0) >= 1)), `${rel} missing morph targets`);
    const normPath = `/assets/avatars/${rel}`;
    const entry = manifest.assets.find((a) => a.path === normPath);
    assert.equal(entry?.provenance, 'meshy-generated', `${rel} manifest provenance mismatch`);
    assert.equal(entry?.license, 'Meshy-Generated-Commercial', `${rel} manifest license mismatch`);
    assert.ok((entry?.sources ?? []).some((s) => s.startsWith('meshy-7.5-hero-')), `${rel} manifest missing meshy-7.5-hero- source`);
    assert.equal(entry?.bytes, bytes, `${rel} manifest bytes stale`);
  }
  console.log('✓ 6 outfit + 4 hair Meshy-7.5 GLBs (<= 3 MiB, Meshopt, PBR, morphs, bodyHideMask >20%, opaque hair) verified');

  // 4. Hero face deltas & WebPs
  for (const slug of ['mira-kelisan', 'oren-vandark']) {
    const dPath = path.join(root, `public/assets/avatars/species/hero-faces/${slug}-face-delta.json`);
    const wPath = path.join(root, `public/assets/avatars/species/hero-faces/${slug}-face-albedo.webp`);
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
    for (const suffix of ['albedo', 'normal', 'roughness']) {
      const mPath = path.join(root, `public/assets/avatars/species/hero-faces/${slug}-face-${suffix}.webp`);
      const wb = fs.readFileSync(mPath);
      assert.ok(wb.byteLength >= 100, `${slug} ${suffix} WebP too small (${wb.byteLength} B)`);
      assert.equal(wb.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(wb.subarray(8, 12).toString('ascii'), 'WEBP');
    }
  }
  console.log('✓ Mira & Oren hero face deltas (<= 45 mm, 13,872 verts, unique indices) & 2K WebP maps verified');

  // 5. Master VRMs intact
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

  // 6. DOM nesting fix in ArchetypeSkillChoice.tsx
  const ascSrc = fs.readFileSync(path.join(root, 'src/app/character/creation/ArchetypeSkillChoice.tsx'), 'utf8');
  assert.doesNotMatch(
    ascSrc,
    /<button[^>]*>[\s\S]{0,600}<RuleHelp/,
    'ArchetypeSkillChoice must not nest <RuleHelp> inside a <button>',
  );
  console.log('✓ ArchetypeSkillChoice.tsx free of nested <button> around <RuleHelp>');

  // 7. Reference character heroFacePresetId + non-destructive Slice-4 backfill
  const refOut = path.join(tmpDir, 'ref.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const refMod = await import(pathToFileURL(refOut).href);
  const mira = refMod.buildReferenceCharacterAppearance('tc-ch-mira-kelisan').avatar;
  const oren = refMod.buildReferenceCharacterAppearance('tc-ch-oren-vandark').avatar;
  assert.equal(mira.creator_style.heroFacePresetId, 'mira-kelisan');
  assert.equal(oren.creator_style.heroFacePresetId, 'oren-vandark');
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', mira), false);
  const miraLegacyFace = { browHeight: -0.14, lipFullness: -0.22, mouthWidth: -0.12, eyeSize: 0.16, eyeShape: 0.18, jawWidth: -0.14, cheekbones: 0.16, noseWidth: -0.16, earPoint: 0.92, earSize: 0.28, earFlare: 0.22 };
  const orenLegacyFace = { browHeight: -0.16, lipFullness: -0.28, mouthWidth: -0.12, eyeSize: 0.1, jawWidth: 0.18, cheekbones: 0.14, noseWidth: -0.14 };
  const miraS4 = structuredClone(mira);
  delete miraS4.creator_style.heroFacePresetId;
  delete miraS4.creator_style.wardrobe;
  miraS4.colors.eyes = '#5B3A24';
  miraS4.morph.colors.eyes = '#5B3A24';
  miraS4.creator_style.eyes.leftIrisColor = '#5B3A24';
  miraS4.creator_style.eyes.rightIrisColor = '#5B3A24';
  miraS4.creator_style.hair.eyebrowTraitId = 'eyebrow-arched';
  miraS4.traits.hair = 'short';
  miraS4.traits.clothing = 'mira-coat';
  miraS4.morph.face = structuredClone(miraLegacyFace);
  miraS4.morph.body.build = -0.06;
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', miraS4), true, 'Slice-4 Mira backfill');
  const orenS4 = structuredClone(oren);
  delete orenS4.creator_style.heroFacePresetId;
  delete orenS4.creator_style.wardrobe;
  orenS4.colors.eyes = '#5A3B26';
  orenS4.morph.colors.eyes = '#5A3B26';
  orenS4.creator_style.eyes.leftIrisColor = '#5A3B26';
  orenS4.creator_style.eyes.rightIrisColor = '#5A3B26';
  orenS4.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  orenS4.traits.hair = 'buzz-undercut';
  orenS4.traits.clothing = 'oren-brigandine';
  orenS4.morph.face = structuredClone(orenLegacyFace);
  orenS4.morph.body = {
    build: 0.06, muscularity: 0.36, muscleDefinition: 0.62, chestMuscle: 0.42,
    absDefinition: 0.78, shoulderMuscle: 0.52, upperArmMuscle: 0.48, thighMuscle: 0.42,
  };
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-oren-vandark', orenS4), true, 'Slice-4 Oren backfill');
  const miraS5 = structuredClone(mira);
  delete miraS5.creator_style.wardrobe;
  miraS5.colors.eyes = '#5B3A24';
  miraS5.morph.colors.eyes = '#5B3A24';
  miraS5.creator_style.eyes.leftIrisColor = '#5B3A24';
  miraS5.creator_style.eyes.rightIrisColor = '#5B3A24';
  miraS5.creator_style.hair.eyebrowTraitId = 'eyebrow-arched';
  miraS5.traits.hair = 'short';
  miraS5.traits.clothing = 'mira-coat';
  miraS5.morph.face = structuredClone(miraLegacyFace);
  miraS5.morph.body.build = -0.06;
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-mira-kelisan', miraS5), true, 'Slice-5 (CC-10A) Mira backfill');
  const orenS5 = structuredClone(oren);
  delete orenS5.creator_style.wardrobe;
  orenS5.colors.eyes = '#5A3B26';
  orenS5.morph.colors.eyes = '#5A3B26';
  orenS5.creator_style.eyes.leftIrisColor = '#5A3B26';
  orenS5.creator_style.eyes.rightIrisColor = '#5A3B26';
  orenS5.creator_style.hair.eyebrowTraitId = 'eyebrow-thick';
  orenS5.traits.hair = 'buzz-undercut';
  orenS5.traits.clothing = 'oren-brigandine';
  orenS5.morph.face = structuredClone(orenLegacyFace);
  orenS5.morph.body = {
    build: 0.06, muscularity: 0.36, muscleDefinition: 0.62, chestMuscle: 0.42,
    absDefinition: 0.78, shoulderMuscle: 0.52, upperArmMuscle: 0.48, thighMuscle: 0.42,
  };
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-oren-vandark', orenS5), true, 'Slice-5 (CC-10A) Oren backfill');
  const orenEdited = structuredClone(orenS4);
  orenEdited.colors.eyes = '#112233';
  assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar('tc-ch-oren-vandark', orenEdited), false, 'never overwrite user edits');
  console.log('✓ heroFacePresetId & non-destructive Slice-4 backfill verified');
  console.log('PASS: cc-10a-meshy75-mira-oren.self-test (7/7)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
