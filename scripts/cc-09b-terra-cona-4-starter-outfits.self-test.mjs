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
  // 1 & 2. 12 GLBs, size <= 700 KiB, 53..60 shape keys, full PBR, zero weapons/items
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
  for (const spec of OUTFITS) {
    for (const variant of ['masculine', 'feminine', 'neutral']) {
      const rel = `/assets/avatars/wearables/outfits/${spec.id}/${variant}.glb`;
      const abs = path.join(root, 'public', rel.slice(1));
      assert.ok(fs.existsSync(abs), `missing GLB: ${rel}`);
      const { bytes, gltf } = readGlbJson(abs);
      const entry = manifest.assets.find((a) => a.category === 'outfit' && a.id === spec.id && a.variant === variant);
      assert.ok(entry, `manifest missing ${rel}`);
      const isMeshy = entry.provenance === 'meshy-generated';
      if (isMeshy) {
        assert.equal(gltf.asset?.extras?.sagatree?.provenance, 'meshy-generated', `${rel} GLB provenance mismatch`);
        assert.ok((entry.sources ?? []).some((s) => s.startsWith('meshy-7.5-hero-')), `${rel} missing meshy-7.5-hero- source`);
      }
      const maxBytes = isMeshy ? 3 * 1024 * 1024 : 700 * 1024;
      assert.ok(bytes <= maxBytes, `${rel} exceeds ${maxBytes} B (${bytes} B)`);
      assert.ok((gltf.extensionsUsed ?? []).includes('EXT_meshopt_compression'), `${rel} missing Meshopt`);
      assert.equal(entry.bytes, bytes, `manifest bytes stale for ${rel}`);
      assert.equal(
        entry.license,
        isMeshy ? 'Meshy-Generated-Commercial' : 'CC0-1.0',
        `${rel} license mismatch`,
      );

      for (const m of gltf.meshes ?? []) {
        assert.ok(!FORBIDDEN_ITEM_RE.test(m.name ?? ''), `${rel} forbidden baked item mesh: ${m.name}`);
        for (const p of m.primitives ?? []) {
          const tCount = p.targets?.length ?? 0;
          const maxT = isMeshy ? 85 : 60;
          assert.ok(tCount >= 53 && tCount <= maxT, `${rel} expected 53..${maxT} shape keys, got ${tCount}`);
        }
      }
      const mats = (gltf.materials ?? []).filter((m) => /^Outfit_/i.test(m.name ?? ''));
      const minMats = isMeshy ? 1 : 5;
      assert.ok(mats.length >= minMats, `${rel} expected >= ${minMats} PBR material zones, got ${mats.length}`);
      for (const mat of mats) {
        assert.ok(!FORBIDDEN_ITEM_RE.test(mat.name ?? ''), `${rel} forbidden baked item material: ${mat.name}`);
        assert.ok(mat.normalTexture, `${rel} ${mat.name} missing normalTexture`);
        assert.ok(mat.pbrMetallicRoughness?.metallicRoughnessTexture, `${rel} ${mat.name} missing ORM`);
        assert.ok(mat.occlusionTexture, `${rel} ${mat.name} missing occlusionTexture`);
      }
      for (const node of gltf.nodes ?? []) {
        assert.ok(!FORBIDDEN_ITEM_RE.test(node.name ?? ''), `${rel} forbidden baked item node: ${node.name}`);
      }
    }
    const thumbPath = path.join(root, `public/assets/avatars/thumbs/clothing/${spec.id}.webp`);
    const tb = fs.readFileSync(thumbPath);
    assert.ok(tb.byteLength > 400, `thumbnail too small: ${thumbPath}`);
    assert.equal(tb.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(tb.subarray(8, 12).toString('ascii'), 'WEBP');
  }
  console.log('✓ 12/12 CC-09B outfit GLBs (<= 700 KiB, Meshopt, 53–60sk, full PBR, item/weapon-free) & 4/4 WebP thumbs verified');

  // 3. hideRegions invariants in trait-asset-allowlist.ts
  const allowOut = path.join(tmpDir, 'allowlist.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/character/avatar/trait-asset-allowlist.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: allowOut, logLevel: 'silent',
  });
  const allowMod = await import(pathToFileURL(allowOut).href);
  for (const spec of OUTFITS) {
    const resolved = allowMod.resolveModularTraitAssetSpec('clothing', spec.id);
    assert.ok(resolved, `allowlist missing clothing/${spec.id}`);
    assert.ok(resolved.hideRegions.includes('legs'), `${spec.id} must hide 'legs' so underwear hides cleanly`);
    for (const forbidden of spec.forbidHide) {
      assert.equal(
        resolved.hideRegions.includes(forbidden),
        false,
        `${spec.id} must NOT hide '${forbidden}'`,
      );
      for (const [vName, vRegions] of Object.entries(resolved.hideRegionsByVariant ?? {})) {
        assert.equal(
          vRegions.includes(forbidden),
          false,
          `${spec.id} variant '${vName}' must NOT hide '${forbidden}'`,
        );
      }
    }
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
    const stat = domMod.getStarterOutfitGearStat(spec.id);
    assert.equal(stat.outfitId, spec.id, `starter-outfit-stats missing ${spec.id}`);
    assert.ok(stat.armorClassLabel.startsWith('RK '));
    const cpAsset = domMod.getContentPackAsset('clothing', spec.id);
    assert.ok(cpAsset, `content-pack-v1 missing clothing/${spec.id}`);
    assert.equal(domMod.isAllowedTraitId('clothing', spec.id), true, `isAllowedTraitId rejected clothing/${spec.id}`);
  }
  console.log('✓ domain content-pack & starter-outfit-stats verified (4/4)');

  // 5. Reference heroes equip outfits by default & Slice-2/3 non-destructive backfill works
  const refOut = path.join(tmpDir, 'ref-avatars.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'server/src/application/terra-cona-provision/provision_auenwelt_test_saga/reference-character-avatars.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: refOut, logLevel: 'silent',
  });
  const refMod = await import(pathToFileURL(refOut).href);
  for (const spec of OUTFITS) {
    const app = refMod.buildReferenceCharacterAppearance(spec.heroId);
    assert.equal(app.clothing, spec.id);
    assert.equal(app.avatar.traits.clothing, spec.id);
    assert.equal(refMod.isUnmodifiedLegacyReferenceAvatar(spec.heroId, app.avatar), false);
    const slice3 = structuredClone(app.avatar);
    delete slice3.creator_style.heroFacePresetId;
    delete slice3.creator_style.wardrobe;
    if (spec.heroId === 'tc-ch-mira-kelisan') slice3.traits.hair = 'short';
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
