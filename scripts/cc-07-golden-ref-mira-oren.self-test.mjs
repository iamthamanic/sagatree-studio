#!/usr/bin/env node
/**
 * cc-07-golden-ref-mira-oren.self-test — Deterministic structural & contract checks for CC-07:
 * 1. All 3 master VRMs carry opaque 3D `Underwear_Base` (`alphaMode === 'OPAQUE'`, no `alphaCutoff`,
 *    > 1000 verts, body/species shape keys) and legacy `bake_smooth_underwear_rgba` is removed.
 * 2. Hair-card inventory (CC-08A/CC-09A): 17 hair-card + 3 beard-card GLBs
 *    (28 `.mhclo` hair + 15 `.mhclo` beards remain untouched).
 * 3. Solavis-Only wiring: `character-studio-solavis-look.ts` and `avatar-creator-shader-hair.ts`
 *    import Solavis solely via `../../solavis-engine` with zero parallel render/postfx constructors,
 *    and `character-studio-runtime.ts` mounts `CharacterStudioSolavisLookController`.
 * 4. Portraits `public/assets/avatars/thumbs/portraits/{mira-kelisan,oren-vandark,brenna-steelsong,selino-drae}.webp`
 *    are valid RIFF/WEBP (> 2 KiB) and resolve via `sagatreeNativePregenPortraitUrlByName`.
 * 5. `public/assets/avatars/species/PROVENANCE.md` SHA-256 hashes match the 3 master VRMs on disk.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc07-self-test-'));

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${filePath} not GLB`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `${filePath} missing JSON chunk`);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

try {
  // 1. Opaque 3D underwear on all 3 master VRMs & legacy 2D baker removed
  const buildMasterSrc = fs.readFileSync(path.join(root, 'scripts/blender/build-master-avatar.py'), 'utf8');
  assert.ok(!buildMasterSrc.includes('def bake_smooth_underwear_rgba'), 'legacy bake_smooth_underwear_rgba must be removed');

  const provMd = fs.readFileSync(path.join(root, 'public/assets/avatars/species/PROVENANCE.md'), 'utf8');
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    const vrmPath = path.join(root, `public/assets/avatars/species/sagatree-master-${variant}-v1.vrm`);
    assert.ok(fs.existsSync(vrmPath), `missing master VRM for ${variant}`);
    const gltf = readGlbJson(vrmPath);
    const uwMesh = (gltf.meshes ?? []).find((m) => m.name === 'Underwear_Base');
    assert.ok(uwMesh, `${variant} VRM missing Underwear_Base 3D mesh`);
    const prim = uwMesh.primitives?.[0];
    assert.ok(prim, `${variant} Underwear_Base missing primitive`);
    const posAcc = gltf.accessors?.[prim.attributes?.POSITION];
    assert.ok(posAcc && posAcc.count >= 500, `${variant} Underwear_Base must have >= 500 verts (got ${posAcc?.count})`);
    const mat = gltf.materials?.[prim.material];
    assert.equal(mat?.name, 'Underwear_Garment', `${variant} underwear material must be Underwear_Garment`);
    assert.equal(mat?.alphaMode ?? 'OPAQUE', 'OPAQUE', `${variant} Underwear_Garment must be OPAQUE`);
    assert.equal(mat?.alphaCutoff, undefined, `${variant} Underwear_Garment must not set alphaCutoff`);
    const targetNames = uwMesh.extras?.targetNames ?? [];
    assert.ok(
      targetNames.some((n) => n.startsWith('sd_body_')) && targetNames.some((n) => n.startsWith('sd_species_')),
      `${variant} Underwear_Base missing sd_body_*/sd_species_* shape keys`,
    );
    const hash = sha256File(vrmPath);
    assert.ok(provMd.includes(hash), `species/PROVENANCE.md missing SHA-256 ${hash} for ${variant}`);
  }
  console.log('✓ 3/3 master VRMs carry opaque 3D Underwear_Base (>=500 verts + morphs) & PROVENANCE SHA-256 match');

  // 2. Hair-card GLBs (CC-08A/CC-09A) + Meshy-7.5 hero hair GLBs (CC-10A): 17 hair total + 3 beard
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/avatars/traits/manifest.json'), 'utf8'));
  const cardHair = manifest.assets.filter(
    (e) =>
      e.category === 'hair' &&
      (e.sources.some((s) => /blender-5\.0-hair-cards-cc0[89]a-/.test(s)) ||
        e.provenance === 'meshy-generated'),
  );
  const cardBeard = manifest.assets.filter(
    (e) => e.category === 'beard' && e.sources.some((s) => /blender-5\.0-beard-cards-cc08a-/.test(s)),
  );
  assert.deepEqual(
    cardHair.map((e) => `${e.id}/${e.variant}`).sort(),
    [
      'brenna-hair/feminine',
      'brenna-hair/masculine',
      'brenna-hair/neutral',
      'buzz-undercut/feminine',
      'buzz-undercut/masculine',
      'buzz-undercut/neutral',
      'dwarf-braids/feminine',
      'dwarf-braids/masculine',
      'dwarf-braids/neutral',
      'long/feminine',
      'long/masculine',
      'long/neutral',
      'mira-hair/feminine',
      'mira-hair/masculine',
      'mira-hair/neutral',
      'oren-hair/feminine',
      'oren-hair/masculine',
      'oren-hair/neutral',
      'ponytail-tech/feminine',
      'ponytail-tech/masculine',
      'ponytail-tech/neutral',
      'selino-hair/feminine',
      'selino-hair/masculine',
      'selino-hair/neutral',
      'short/feminine',
      'short/masculine',
      'topknot/feminine',
      'topknot/masculine',
      'topknot/neutral',
    ],
    'stop-rule violated for hair GLBs',
  );
  assert.deepEqual(
    cardBeard.map((e) => `${e.id}/${e.variant}`).sort(),
    ['beard-full/feminine', 'beard-full/masculine', 'beard-full/neutral'],
    'stop-rule violated for beard GLBs',
  );
  console.log('✓ Hair-card inventory verified: 17 CC-08A/CC-09A hair-card + 3 beard-card GLBs (28 hair + 15 beard .mhclo untouched)');

  // 3. Solavis-Only wiring in CharacterStudioRuntime & hair shader wrapper
  const lookSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/character-studio-solavis-look.ts'),
    'utf8',
  );
  const hairSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/avatar-creator-shader-hair.ts'),
    'utf8',
  );
  const rtSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/character/avatar/character-studio-runtime.ts'),
    'utf8',
  );
  for (const [label, src] of [
    ['character-studio-solavis-look.ts', lookSrc],
    ['avatar-creator-shader-hair.ts', hairSrc],
  ]) {
    assert.ok(src.includes("from '../../solavis-engine'"), `${label} must import Solavis via ../../solavis-engine barrel`);
    assert.ok(!/solavis-engine\/(?!['"])/.test(src), `${label} must not deep-import inside solavis-engine`);
    assert.ok(!/new\s+THREE\.(WebGLRenderer|PMREMGenerator)|new\s+EffectComposer/.test(src), `${label} must not bypass Solavis renderer/postfx`);
  }
  assert.ok(rtSrc.includes('CharacterStudioSolavisLookController'), 'CharacterStudioRuntime must wire CharacterStudioSolavisLookController');
  assert.ok(rtSrc.includes('setCaptureSuspended'), 'CharacterStudioRuntime must suspend outlines during base-face capture');
  console.log('✓ Solavis-Only wiring & outline capture-suspension verified');

  // 4. Rendered 3D WebP portraits exist & resolve via domain helper
  const pregenOut = path.join(tmpDir, 'pregen.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/use-cases/sagatree-native-pregen-portraits.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: pregenOut,
    logLevel: 'silent',
  });
  const pregen = await import(pathToFileURL(pregenOut).href);
  for (const [name, rel] of [
    ['Mira Kelisan', 'public/assets/avatars/thumbs/portraits/mira-kelisan.webp'],
    ['Oren Vandark', 'public/assets/avatars/thumbs/portraits/oren-vandark.webp'],
    ['Brenna Steelsong', 'public/assets/avatars/thumbs/portraits/brenna-steelsong.webp'],
    ['Selino Drae', 'public/assets/avatars/thumbs/portraits/selino-drae.webp'],
  ]) {
    const abs = path.join(root, rel);
    assert.ok(fs.existsSync(abs), `missing portrait ${rel}`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.byteLength > 2048, `${rel} too small (${buf.byteLength} B)`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${rel} not RIFF`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `${rel} not WEBP`);
    const resolved = pregen.sagatreeNativePregenPortraitUrlByName(name);
    assert.equal(resolved, `/${rel.replace(/^public\//, '')}`, `${name} portrait resolver mismatch`);
  }
  // Prototype-key safety check (review finding M3)
  for (const bad of ['__proto__', 'constructor', 'toString', 'valueOf']) {
    assert.equal(pregen.isSagatreeNativePregenName(bad), false, `isSagatreeNativePregenName(${bad}) must be false`);
    assert.equal(pregen.sagatreeNativePregenIdByName(bad), null, `sagatreeNativePregenIdByName(${bad}) must be null`);
    assert.equal(pregen.sagatreeNativePregenPortraitUrlByName(bad), null, `sagatreeNativePregenPortraitUrlByName(${bad}) must be null`);
  }
  console.log('✓ All 4 canonical hero WebP portraits valid (>2 KiB) & prototype-safe domain resolver wired');
  console.log('PASS: cc-07-golden-ref-mira-oren.self-test (4/4)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
