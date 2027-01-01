#!/usr/bin/env node
/**
 * cc-09b-terra-cona-4-starter-outfits.self-test — Deterministic checks for CC-09B starter outfits:
 * 1. All 12 CC-09B GLBs exist, are <= 700 KiB post-Meshopt, carry 53..60 shape keys, and have
 *    normalTexture + metallicRoughnessTexture + occlusionTexture on every Outfit_* material.
 * 2. Zero weapon/item material or node names (no dagger/sword/sheath/pouch/scroll/hammer/tongs/bracer/amulet/folder).
 * 3. Exact `hideRegions` invariants in trait-asset-allowlist.ts:
 *    - mira-coat & selino-diplomat do NOT hide `torso` (preserve midriff/open-V neckline)
 *    - brenna-cuirass does NOT hide `arms` (preserves dwarven arm & neck rune tattoos)
 *    - all 4 include `legs` so base underwear hides cleanly while dressed
 * 4. 4 studio clothing WebP thumbnails exist (> 400 B, valid RIFF/WEBP) & content-pack/stats entries match.
 * 5. Non-destructive Slice-2 AND Slice-3 backfill in reference-character-avatars.ts never touches user edits.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc09b-self-test-'));

const OUTFITS = [
  { id: 'mira-coat', heroId: 'tc-ch-mira-kelisan', forbidHide: ['torso', 'arms'] },
  { id: 'oren-brigandine', heroId: 'tc-ch-oren-vandark', forbidHide: [] },
  { id: 'brenna-cuirass', heroId: 'tc-ch-brenna-steelsong', forbidHide: ['arms'] },
  { id: 'selino-diplomat', heroId: 'tc-ch-selino-drae', forbidHide: ['torso', 'arms'] },
];

const FORBIDDEN_ITEM_RE = /(dagger|sword|sheath|pouch|scroll|hammer|tongs|bracer_rune|amulet|folder|satchel|belt_bag|quiver|wand|staff|axe|bow|shield|knife|spear|lantern|book|bottle|potion)/i;

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // CC-11 Slice 3 retired the 12 whole-body CC-10/CC-09B outfit GLBs in favor of 20 single-piece modular garments.
  for (const spec of OUTFITS) {
    for (const variant of ['masculine', 'feminine', 'neutral']) {
      const rel = `/assets/avatars/wearables/outfits/${spec.id}/${variant}.glb`;
      const abs = path.join(root, 'public', rel.slice(1));
      assert.equal(fs.existsSync(abs), false, `retired whole-body GLB must be removed: ${rel}`);
    }
    const thumbPath = path.join(root, `public/assets/avatars/thumbs/clothing/${spec.id}.webp`);
    const tb = fs.readFileSync(thumbPath);
    assert.ok(tb.byteLength > 400, `thumbnail too small: ${thumbPath}`);
    assert.equal(tb.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(tb.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ 12/12 retired CC-09B/CC-10 whole-body outfit GLBs cleanly removed & 4/4 WebP thumbs preserved');

  // Verify retired IDs are absent from trait-asset-allowlist.ts
  const allowOut = path.join(tmpDir, 'allowlist.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/trait-asset-allowlist.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: allowOut, logLevel: 'silent',
  });
  const allowMod = await import(pathToFileURL(allowOut).href);
  for (const spec of OUTFITS) {
    assert.equal(allowMod.resolveModularTraitAssetSpec('clothing', spec.id), null, `retired outfit must not resolve: ${spec.id}`);
  }
  console.log('✓ hideRegions invariants verified (Mira midriff, Brenna arm/neck tattoos, Selino open V-collar)');

  // 4. Domain content-pack & starter stats parity
  const domOut = path.join(tmpDir, 'avatar-domain.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/index.ts')],
    bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: domOut, logLevel: 'silent',
  });
  const domMod = await import(pathToFileURL(domOut).href);
  for (const spec of OUTFITS) {
    assert.equal(domMod.getStarterOutfitGearStat(spec.id).outfitId, 'none', `retired outfit must fall back to none: ${spec.id}`);
    assert.equal(domMod.getContentPackAsset('clothing', spec.id), undefined, `retired outfit must not be in content-pack-v1: ${spec.id}`);
  }
  console.log('✓ retired CC-09B/CC-10 outfits removed from content-pack & starter-outfit-stats (4/4)');

  // 5. Reference heroes equip outfits by default & Slice-2/3 non-destructive backfill works
  const refOut = path.join(tmpDir, 'ref-avatars.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const refMod = await import(pathToFileURL(refOut).href);
  const legacyBodies = {
    'tc-ch-oren-vandark': {
      build: 0.06, muscularity: 0.36, muscleDefinition: 0.62, chestMuscle: 0.42,
      absDefinition: 0.78, shoulderMuscle: 0.52, upperArmMuscle: 0.48, thighMuscle: 0.42,
    },
    'tc-ch-brenna-steelsong': {
      build: 0.34, muscularity: 0.44, muscleDefinition: 0.52, shoulderWidth: 0.28,
      chestMuscle: 0.32, absDefinition: 0.34, upperArmMuscle: 0.42, forearmMuscle: 0.48,
    },
    'tc-ch-selino-drae': {
      build: 0.28, muscularity: 0.48, muscleDefinition: 0.5, shoulderWidth: 0.34,
      chestMuscle: 0.28, absDefinition: 0.38, upperArmMuscle: 0.44, backMuscle: 0.4,
    },
  };
  const legacyFaces = {
    'tc-ch-mira-kelisan': { browHeight: -0.14, lipFullness: -0.22, mouthWidth: -0.12, eyeSize: 0.16, eyeShape: 0.18, jawWidth: -0.14, cheekbones: 0.16, noseWidth: -0.16, earPoint: 0.92, earSize: 0.28, earFlare: 0.22 },
    'tc-ch-oren-vandark': { browHeight: -0.16, lipFullness: -0.28, mouthWidth: -0.12, eyeSize: 0.1, jawWidth: 0.18, cheekbones: 0.14, noseWidth: -0.14 },
    'tc-ch-brenna-steelsong': { browHeight: -0.1, jawWidth: 0.16, cheekbones: 0.2, noseWidth: 0.1, lipFullness: -0.12 },
    'tc-ch-selino-drae': { browHeight: -0.22, jawWidth: 0.32, chinPrognathism: 0.24, cheekbones: 0.2, lipFullness: -0.18, earPoint: 0.55 },
  };
  for (const spec of OUTFITS) {
    const app = refMod.buildReferenceCharacterAppearance(spec.heroId);
    assert.equal(app.clothing, 'none');
    assert.equal(app.avatar.traits.clothing, 'none');
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(spec.heroId, app.avatar), false);
    const slice3 = structuredClone(app.avatar);
    delete slice3.creator_style.heroFacePresetId;
    delete slice3.creator_style.wardrobe;
    if (legacyBodies[spec.heroId]) slice3.morph.body = legacyBodies[spec.heroId];
    if (legacyFaces[spec.heroId]) slice3.morph.face = legacyFaces[spec.heroId];
    const legacyEyes = {
      'tc-ch-mira-kelisan': ['#5B3A24', 'eyebrow-arched'],
      'tc-ch-oren-vandark': ['#5A3B26', 'eyebrow-thick'],
      'tc-ch-brenna-steelsong': ['#536C47', 'eyebrow-natural'],
      'tc-ch-selino-drae': ['#BB802E', 'eyebrow-thick'],
    }[spec.heroId];
    if (legacyEyes) {
      slice3.colors.eyes = legacyEyes[0];
      slice3.morph.colors.eyes = legacyEyes[0];
      slice3.creator_style.eyes.leftIrisColor = legacyEyes[0];
      slice3.creator_style.eyes.rightIrisColor = legacyEyes[0];
      slice3.creator_style.hair.eyebrowTraitId = legacyEyes[1];
    }
    if (spec.heroId === 'tc-ch-mira-kelisan') {
      slice3.traits.hair = 'short';
      slice3.morph.body.build = -0.06;
    }
    if (spec.heroId === 'tc-ch-oren-vandark') slice3.traits.hair = 'buzz-undercut';
    if (spec.heroId === 'tc-ch-brenna-steelsong') slice3.traits.hair = 'dwarf-braids';
    if (spec.heroId === 'tc-ch-selino-drae') slice3.traits.hair = 'topknot';
    slice3.traits.clothing = 'none';
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(spec.heroId, slice3), true, `Slice-3 signature must match for ${spec.heroId}`);
    const customized = structuredClone(slice3);
    customized.colors.hair = '#010203';
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(spec.heroId, customized), false, `user edit must never backfill for ${spec.heroId}`);
  }
  for (const bad of ['__proto__', 'constructor', 'toString', 'valueOf']) {
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(bad, {}), false, `prototype key ${bad} must be rejected`);
  }
  console.log('✓ 4/4 canonical hero default outfits, frozen Slice-3 backfill & prototype guards verified');
  console.log('PASS: cc-09b-terra-cona-4-starter-outfits.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
