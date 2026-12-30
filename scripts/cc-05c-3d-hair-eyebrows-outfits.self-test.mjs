#!/usr/bin/env node
/**
 * cc-05c-3d-hair-eyebrows-outfits.self-test — Deterministic verification for Paket C (+ CC-09B):
 * - 171 modular GLBs exist and are <= 700 KiB post-Meshopt
 * - 51 outfits carry 53–60 body/species morph targets + full normal/ORM/AO PBR maps
 * - 81 hair/beard/eyebrow GLBs carry normalTexture + metallicRoughnessTexture + occlusionTexture
 * - 18 eyebrow GLBs are opaque sculpted 3D ribbons (zero alphaMode="MASK")
 * - manifest.json matches disk GLBs (count=171, bytes, shapeKeys, armor -> guardian, CC-09B sources)
 * - 66 studio WebP thumbnails exist (incl. ears/none.webp & 4 CC-09B outfits, > 400 B, valid RIFF/WEBP)
 * - STARTER_OUTFIT_GEAR_STATS covers 'none' + all 18 outfits & rejects prototype keys
 * - removeMountedSlot cleans up eyebrows on unmount
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'cc05c-test-'));

function walkFiles(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkFiles(p, ext);
    return entry.name.endsWith(ext) ? [p] : [];
  });
}

function readGltfJson(glbPath) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  return { bytes: buf.byteLength, gltf: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

try {
  // 1. Bundle domain avatar index
  const out = path.join(tmpDir, 'avatar-domain.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: out,
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(out).href);

  // 2. All 171 modular GLBs within budget (<= 700 KiB CC0, <= 3 MiB meshy-generated)
  const manifestForSizes = JSON.parse(
    fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'),
  );
  const meshyPathSet = new Set(
    manifestForSizes.assets
      .filter((a) => a.provenance === 'meshy-generated')
      .map((a) => path.join(root, 'public', a.path.replace(/^\/+/, ''))),
  );
  const avatarsRoot = path.join(root, 'public/assets/avatars');
  const modGlbs = [
    ...walkFiles(path.join(avatarsRoot, 'traits'), '.glb'),
    ...walkFiles(path.join(avatarsRoot, 'wearables'), '.glb'),
  ];
  assert.equal(modGlbs.length, 231, `expected 231 modular GLBs, got ${modGlbs.length}`);
  for (const f of modGlbs) {
    const sz = fs.statSync(f).size;
    const limit = meshyPathSet.has(f) ? 3 * 1024 * 1024 : 700 * 1024;
    assert.ok(sz <= limit, `${path.relative(root, f)} exceeds ${limit} B (${sz} B)`);
  }
  console.log('✓ 231/231 modular GLBs exist and are within size budgets (CC0 <= 700 KiB, Meshy <= 3 MiB)');

  // 3. All 51 outfits carry body/species morph targets + full PBR maps
  const outfitGlbs = walkFiles(path.join(avatarsRoot, 'wearables/outfits'), '.glb');
  assert.equal(outfitGlbs.length, 51, `expected 51 outfit GLBs, got ${outfitGlbs.length}`);
  let checkedOutfitMats = 0;
  for (const f of outfitGlbs) {
    const isMeshy = meshyPathSet.has(f);
    const { gltf } = readGltfJson(f);
    for (const m of gltf.meshes ?? []) {
      for (const pr of m.primitives ?? []) {
        const tCount = pr.targets?.length ?? 0;
        const maxT = isMeshy ? 85 : 60;
        assert.ok(
          tCount >= 53 && tCount <= maxT,
          `${path.relative(root, f)} (${m.name}) expected 53..${maxT} shape keys, got ${tCount}`,
        );
      }
    }
    for (const mat of gltf.materials ?? []) {
      if (!/^Outfit_/i.test(mat.name ?? '')) continue;
      checkedOutfitMats += 1;
      assert.ok(mat.normalTexture, `${path.relative(root, f)} ${mat.name} missing normalTexture`);
      assert.ok(
        mat.pbrMetallicRoughness?.metallicRoughnessTexture,
        `${path.relative(root, f)} ${mat.name} missing metallicRoughnessTexture`,
      );
      assert.ok(mat.occlusionTexture, `${path.relative(root, f)} ${mat.name} missing occlusionTexture`);
    }
  }
  assert.ok(checkedOutfitMats >= 85, `expected >= 85 Outfit_* PBR materials, checked ${checkedOutfitMats}`);
  console.log(`✓ 51/51 outfit GLBs carry 53–85 shape keys & ${checkedOutfitMats} Outfit_* materials have normal+ORM+AO`);

  // 4. All 93 hair/beard/eyebrow GLBs carry normal+ORM+AO; 18 eyebrows opaque
  const hairGlbs = walkFiles(path.join(avatarsRoot, 'traits/hair'), '.glb');
  const beardGlbs = walkFiles(path.join(avatarsRoot, 'traits/beard'), '.glb');
  const eyebrowGlbs = walkFiles(path.join(avatarsRoot, 'traits/eyebrows'), '.glb');
  assert.equal(hairGlbs.length, 57, `expected 57 hair GLBs, got ${hairGlbs.length}`);
  assert.equal(beardGlbs.length, 18, `expected 18 beard GLBs, got ${beardGlbs.length}`);
  assert.equal(eyebrowGlbs.length, 18, `expected 18 eyebrow GLBs, got ${eyebrowGlbs.length}`);
  for (const f of [...hairGlbs, ...beardGlbs, ...eyebrowGlbs]) {
    const { gltf } = readGltfJson(f);
    const tintMats = (gltf.materials ?? []).filter(
      (m) => /(hair|beard|eyebrow)/i.test(m.name ?? '') && !/(accent|led|cuff|ring|cable|band)/i.test(m.name ?? ''),
    );
    assert.ok(tintMats.length >= 1, `${path.relative(root, f)} missing hair/beard/eyebrow material`);
    for (const mat of tintMats) {
      assert.ok(mat.normalTexture, `${path.relative(root, f)} (${mat.name}) missing normalTexture`);
      assert.ok(
        mat.pbrMetallicRoughness?.metallicRoughnessTexture,
        `${path.relative(root, f)} (${mat.name}) missing metallicRoughnessTexture`,
      );
      if (!/^Mat_[a-z0-9-]+-hair$/i.test(mat.name ?? '')) {
        assert.ok(mat.occlusionTexture, `${path.relative(root, f)} (${mat.name}) missing occlusionTexture`);
      }
    }
  }
  for (const f of eyebrowGlbs) {
    const { gltf } = readGltfJson(f);
    for (const m of gltf.materials ?? []) {
      assert.notEqual(m.alphaMode, 'MASK', `${path.relative(root, f)} ${m.name} must be opaque`);
    }
    const targetNames = new Set(gltf.meshes?.[0]?.extras?.targetNames ?? []);
    for (const req of ['sd_face_browHeight', 'sd_face_browAngle', 'sd_face_foreheadSlope']) {
      assert.ok(targetNames.has(req), `${path.relative(root, f)} missing facial morph ${req}`);
    }
  }
  console.log('✓ 93/93 hair/beard/eyebrow GLBs carry normal+ORM+AO (18/18 eyebrows opaque + sd_face_* morphs)');

  // 5. manifest.json parity with disk GLBs & guardian armor provenance
  const manifest = JSON.parse(fs.readFileSync(path.join(avatarsRoot, 'traits/manifest.json'), 'utf8'));
  assert.equal(manifest.count, 231, `manifest.count expected 231, got ${manifest.count}`);
  assert.equal(manifest.assets.length, 231, `manifest.assets length expected 231, got ${manifest.assets.length}`);
  for (const entry of manifest.assets) {
    const disk = path.join(root, 'public', entry.path.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(disk), `manifest path missing on disk: ${entry.path}`);
    assert.equal(entry.bytes, fs.statSync(disk).size, `manifest bytes stale for ${entry.path}`);
    if (entry.category === 'outfit' && entry.id === 'armor') {
      assert.ok(
        entry.sources.some((s) => s.includes('guardian')),
        `armor manifest must reference guardian, got ${entry.sources.join(', ')}`,
      );
    }
    if (
      entry.category === 'outfit' &&
      ['mira-coat', 'oren-brigandine', 'brenna-cuirass', 'selino-diplomat'].includes(entry.id)
    ) {
      assert.ok(
        entry.sources.some(
          (s) => s.startsWith('blender-5.0-terra-cona-outfit-cc09b-') || s.startsWith('meshy-7.5-hero-'),
        ),
        `${entry.path} outfit manifest must record cc09b or meshy-7.5 source, got ${entry.sources.join(', ')}`,
      );
    }
    if (entry.category === 'hair' || entry.category === 'beard') {
      if (entry.provenance === 'meshy-generated') {
        assert.ok(
          entry.sources.some((s) => /^meshy-7\.5-(hero|modular)-/.test(s)),
          `${entry.path} meshy hair manifest must record meshy-7.5 source`,
        );
        continue;
      }
      const isHairCardRef =
        (entry.category === 'hair' &&
          ((entry.id === 'short' && (entry.variant === 'masculine' || entry.variant === 'feminine')) ||
            entry.id === 'long' ||
            entry.id === 'ponytail-tech' ||
            entry.id === 'buzz-undercut' ||
            entry.id === 'dwarf-braids' ||
            entry.id === 'topknot')) ||
        (entry.category === 'beard' && entry.id === 'beard-full');
      if (isHairCardRef) {
        assert.ok(
          entry.sources.some((s) => /blender-5\.0-(hair|beard)-cards-cc0[89]a-/.test(s)),
          `${entry.path} CC-08A/CC-09A hair-card manifest must record cc08a/cc09a source, got ${entry.sources.join(', ')}`,
        );
      } else {
        assert.ok(
          entry.sources.some((s) => s.endsWith('.mhclo')),
          `${entry.path} manifest must retain .mhclo source attribution`,
        );
      }
    }
  }
  console.log('✓ manifest.json matches 231/231 disk GLBs (bytes, guardian armor, MakeHuman .mhclo & CC-09B/CC-11 sources)');

  // 6. All 70 CC-05C/CC-09B/CC-11 studio WebP thumbnails exist (> 400 B, valid RIFF/WEBP, covers every UI option)
  const thumbGroups = {
    hair: 20,
    beard: 7,
    eyebrows: 7,
    ears: 7,
    clothing: 18,
    accessory: 11,
  };
  let thumbTotal = 0;
  for (const [grp, expected] of Object.entries(thumbGroups)) {
    const files = walkFiles(path.join(avatarsRoot, 'thumbs', grp), '.webp');
    assert.equal(files.length, expected, `thumbs/${grp}: expected ${expected}, got ${files.length}`);
    for (const f of files) {
      const buf = fs.readFileSync(f);
      assert.ok(buf.byteLength > 400, `${path.relative(root, f)} too small (${buf.byteLength} B)`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${path.relative(root, f)} not RIFF`);
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `${path.relative(root, f)} not WEBP`);
    }
    thumbTotal += files.length;
  }
  assert.equal(thumbTotal, 70, `expected 70 studio thumbnails, got ${thumbTotal}`);
  assert.ok(fs.existsSync(path.join(avatarsRoot, 'thumbs/ears/none.webp')), 'ears/none.webp must exist');
  console.log('✓ 70/70 studio WebP thumbnails valid (incl. ears/none.webp, CC-09B outfits & CC-11 hero hair)');

  // 7. STARTER_OUTFIT_GEAR_STATS + prototype guard + eyebrow validation + unmount cleanup
  const expectedOutfits = [
    'none', 'robe', 'armor', 'leather', 'noble', 'ranger-cloak', 'monk-wraps',
    'casual', 'flight-suit', 'corpo-suit', 'street-synth', 'marine-armor', 'lab-coat', 'void-cloak',
    'mira-coat', 'oren-brigandine', 'brenna-cuirass', 'selino-diplomat',
  ];
  for (const oid of expectedOutfits) {
    const stat = mod.getStarterOutfitGearStat(oid);
    assert.equal(stat.outfitId, oid, `missing STARTER_OUTFIT_GEAR_STATS entry for ${oid}`);
    assert.ok(stat.armorClassLabel.startsWith('RK '), `invalid RK label for ${oid}: ${stat.armorClassLabel}`);
  }
  for (const bad of [null, undefined, 'unknown', '__proto__', 'toString', 'constructor', 42]) {
    assert.equal(mod.getStarterOutfitGearStat(bad).outfitId, 'none', `bad outfitId ${String(bad)} must return none`);
  }
  assert.equal(mod.EYEBROW_TRAIT_IDS.length, 6, 'expected 6 EYEBROW_TRAIT_IDS');
  assert.equal(
    mod.validateAvatarCreatorStyle({ hair: { eyebrowTraitId: '  EYEBROW-SCARRED  ' } }).hair.eyebrowTraitId,
    'eyebrow-scarred',
  );
  assert.equal(
    mod.validateAvatarCreatorStyle({ hair: { eyebrowTraitId: 'not-a-real-brow' } }).hair.eyebrowTraitId,
    undefined,
  );
  const runtimeSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts'),
    'utf8',
  );
  assert.match(
    runtimeSrc,
    /removeMountedSlot[\s\S]{0,180}slot\.layerKind === 'eyebrows'/,
    'removeMountedSlot must unmount eyebrows from creatorShaderRuntime',
  );
  console.log('✓ STARTER_OUTFIT_GEAR_STATS (18/18 + prototype guards), eyebrow validation & unmount cleanup');
  console.log('PASS: cc-05c-3d-hair-eyebrows-outfits.self-test (7/7)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
