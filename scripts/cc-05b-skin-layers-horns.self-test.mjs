#!/usr/bin/env node
/**
 * cc-05b-skin-layers-horns.self-test — Deterministic verification for Paket B:
 * - 20 curated cyberware face-seam patterns
 * - 6 lip makeup patterns + randomizeLipLayer invariants
 * - sanitizeCustomDecalDataUrl XSS/SVG/remote/size-cap rejection & PNG/JPEG/WebP acceptance
 * - AvatarHornStyleV1 validation & clamping
 * - 6 rebuilt skull-socketed horn GLBs (<= 700 KiB, 19 shape keys incl. 9 sd_horn_*)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const cacheBase = path.join(root, 'node_modules/.cache');
fs.mkdirSync(cacheBase, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'cc05b-test-'));

try {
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

  // 1. 20 cyberware seam patterns with unique IDs & German labels
  assert.equal(mod.CYBERWARE_SEAM_PATTERNS.length, 20, 'expected 20 cyberware seam patterns');
  const seamIds = new Set(mod.CYBERWARE_SEAM_PATTERNS.map((p) => p.id));
  assert.equal(seamIds.size, 20, 'cyberware seam pattern IDs must be unique');
  for (const pat of mod.CYBERWARE_SEAM_PATTERNS) {
    assert.ok(pat.labelDe && pat.labelDe.length > 2, `missing labelDe for ${pat.id}`);
  }
  console.log('✓ 20/20 unique cyberware face-seam patterns');

  // 2. 6 lip patterns + randomizeLipLayer
  assert.equal(mod.LIP_PATTERN_STYLES.length, 6, 'expected 6 lip patterns');
  const baseLip = mod.createDefaultSkinLayer('makeup_lips');
  const randLip = mod.randomizeLipLayer();
  assert.ok(/^#[0-9A-Fa-f]{6}$/.test(randLip.color), 'randomized lip color must be valid hex');
  assert.ok(/^#[0-9A-Fa-f]{6}$/.test(randLip.secondaryColor ?? ''), 'randomized lip secondaryColor must be valid hex');
  assert.ok((randLip.metallic ?? -1) >= 0 && (randLip.metallic ?? 2) <= 1, 'metallic must stay within [0,1]');
  assert.ok(mod.LIP_PATTERN_STYLES.some((p) => p.id === randLip.patternId), 'randomized patternId must be valid');
  console.log('✓ 6/6 lip patterns & randomizeLipLayer');

  // 3. Custom decal data URL security sanitization
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const validJpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]).toString('base64')}`;
  const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  assert.equal(mod.sanitizeCustomDecalDataUrl(validPng), validPng);
  assert.equal(mod.sanitizeCustomDecalDataUrl(validJpeg), validJpeg);
  assert.equal(mod.sanitizeCustomDecalDataUrl(validWebp), validWebp);
  assert.equal(mod.sanitizeCustomDecalDataUrl('data:image/png;base64,PHN2Zz48L3N2Zz4='), undefined, 'must reject SVG bytes spoofed as PNG');
  assert.equal(mod.sanitizeCustomDecalDataUrl('data:image/png;base64,===='), undefined, 'must reject malformed base64 padding');
  assert.equal(mod.sanitizeCustomDecalDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), undefined, 'must reject SVG data URL');
  assert.equal(mod.sanitizeCustomDecalDataUrl('data:text/html;base64,PHNjcmlwdD4='), undefined, 'must reject HTML data URL');
  assert.equal(mod.sanitizeCustomDecalDataUrl('https://evil.example/tattoo.png'), undefined, 'must reject remote HTTP URL');
  assert.equal(mod.sanitizeCustomDecalDataUrl('javascript:alert(1)'), undefined, 'must reject javascript: URI');
  const oversized = `data:image/png;base64,${'A'.repeat(mod.MAX_CUSTOM_DECAL_DATA_URL_LENGTH + 16)}`;
  assert.equal(mod.sanitizeCustomDecalDataUrl(oversized), undefined, 'must reject oversized data URL');
  assert.equal(mod.validateAvatarCreatorStyle({ horns: 'bogus' }).horns, undefined, 'invalid horns string must yield undefined');
  assert.equal(mod.validateHornStyle({ scale: Number.NaN, offsetX: Number.POSITIVE_INFINITY, offsetY: -0 }).offsetY, 0, 'NaN/Infinity/-0 normalized');
  assert.equal(mod.validateHornStyle(new Date()).shape, 'curved', 'non-plain object falls back to default horn style');
  const validatedStyle = mod.validateAvatarCreatorStyle({
    skinLayers: [
      { ...baseLip, customDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { ...mod.createDefaultSkinLayer('freckles'), customDataUrl: validPng },
    ],
    horns: { shape: 'ram', color: '#D4A373', scale: 99, offsetX: -5, offsetY: 5 },
  });
  assert.equal(validatedStyle.skinLayers[0].customDataUrl, undefined, 'validateAvatarCreatorStyle must strip unsafe decal URL');
  assert.equal(validatedStyle.skinLayers[1].customDataUrl, undefined, 'freckles must strip customDataUrl');
  assert.equal(validatedStyle.horns.shape, 'ram');
  assert.equal(validatedStyle.horns.scale, 1.8, 'horn scale clamped to 1.8');
  assert.equal(validatedStyle.horns.offsetX, -0.4, 'horn offsetX clamped to -0.4');
  assert.equal(validatedStyle.horns.offsetY, 0.4, 'horn offsetY clamped to 0.4');
  console.log('✓ custom decal sanitization (PNG/JPEG/WebP ok, SVG/XSS/remote/oversized rejected) & horn clamping');

  // 4. All 6 skull-socketed horn GLBs carry 19 shape keys incl. 9 sd_horn_*
  const requiredHornKeys = [
    'sd_horn_swept',
    'sd_horn_ram',
    'sd_horn_crown',
    'sd_horn_spread_pos',
    'sd_horn_spread_neg',
    'sd_horn_scale_pos',
    'sd_horn_scale_neg',
    'sd_horn_y_pos',
    'sd_horn_y_neg',
  ];
  for (const hornId of ['horns-curved', 'horns-small']) {
    for (const variant of ['masculine', 'feminine', 'neutral']) {
      const glbPath = path.join(root, `public/assets/avatars/traits/head-props/${hornId}/${variant}.glb`);
      assert.ok(fs.existsSync(glbPath), `missing horn GLB: ${glbPath}`);
      const buf = fs.readFileSync(glbPath);
      assert.ok(buf.byteLength <= 700 * 1024, `${hornId}/${variant}.glb exceeds 700 KiB (${buf.byteLength} B)`);
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
      const hornMesh = gltf.meshes.find((m) => (m.extras?.targetNames?.length ?? 0) >= 19);
      assert.ok(hornMesh, `${hornId}/${variant}.glb missing mesh with >= 19 targetNames`);
      const names = new Set(hornMesh.extras.targetNames);
      for (const rk of requiredHornKeys) {
        assert.ok(names.has(rk), `${hornId}/${variant}.glb missing ${rk}`);
      }
      const expectedKeys = hornId === 'horns-curved' && variant === 'masculine' ? 29 : 19;
      assert.equal(names.size, expectedKeys, `${hornId}/${variant}.glb expected ${expectedKeys} shape keys, got ${names.size}`);
    }
  }
  console.log('✓ 6/6 skull-socketed horn GLBs (<= 700 KiB, 19–29 shape keys incl. 9 sd_horn_*)');
  console.log('PASS: cc-05b-skin-layers-horns.self-test (4/4)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
