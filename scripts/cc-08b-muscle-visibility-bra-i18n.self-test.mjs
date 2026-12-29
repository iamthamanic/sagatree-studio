#!/usr/bin/env node
/**
 * Deterministic self-test for CC-08B:
 * - 9 independent muscle visibility keys (`validateMuscleVisibility` clamping + prototype-safety)
 * - Full independence in `resolveMuscleRegionIntensities()` (shoulder != upperArm, glute separate,
 *   individual 0% overrides global 100% and individual 100% overrides global 0% with NO Math.max/min lock)
 * - All 18 offline CC0-1.0 muscle maps exist under public/assets/avatars/species/muscle-maps/,
 *   opaque RGB mask-{a,b,c}.png (colorType=2), grayscale mask-back.png (colorType=0), all <= 200 KiB,
 *   AND Python pixel check verifies shoulder (mask-a.B), upperArm (mask-c.G), and glute (mask-c.B)
 *   all have non-zero coverage with shoulder/upperArm overlap ratio < 0.25
 * - 100% DE & EN i18n parity for all 13 regions, 75 morphs, 9 muscle visibility keys,
 *   and zero hardcoded German UI strings in MorphSliderField.tsx / AvatarMorphEditorPanels.tsx
 * - File LOC limits: AvatarMorphEditorPanels.tsx <= 800, creator-style-contract.ts <= 800,
 *   AvatarMuscleVisibilityControls.tsx <= 300.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sagatree-cc08b-'));

const EXPECTED_VIS_KEYS = [
  'chestDefinition',
  'absDefinition',
  'shoulderDefinition',
  'upperArmDefinition',
  'forearmDefinition',
  'backDefinition',
  'gluteDefinition',
  'thighDefinition',
  'calfDefinition',
];

try {
  // 1. Domain contract + independence in shader resolver
  const catOut = path.join(tmpDir, 'catalog.mjs');
  const styleOut = path.join(tmpDir, 'style.mjs');
  const morphCatOut = path.join(tmpDir, 'morph-cat.mjs');
  const muscleOut = path.join(tmpDir, 'muscle.mjs');

  for (const [entry, outfile] of [
    ['src/domains/character/avatar/creator-style-catalog.ts', catOut],
    ['src/domains/character/avatar/creator-style-contract.ts', styleOut],
    ['src/domains/character/avatar/morph-sculptor-catalog.ts', morphCatOut],
    ['src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts', muscleOut],
  ]) {
    await esbuild.build({
      entryPoints: [path.join(root, entry)],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile,
      logLevel: 'silent',
    });
  }

  const catalog = await import(pathToFileURL(catOut).href);
  const styleMod = await import(pathToFileURL(styleOut).href);
  const morphCat = await import(pathToFileURL(morphCatOut).href);
  const muscle = await import(pathToFileURL(muscleOut).href);

  assert.deepEqual([...catalog.MUSCLE_VISIBILITY_KEYS], EXPECTED_VIS_KEYS);
  assert.equal(catalog.validateMuscleVisibility(null), undefined);
  assert.equal(catalog.validateMuscleVisibility([]), undefined);
  assert.equal(catalog.validateMuscleVisibility(Object.create({ chestDefinition: 1 })), undefined);
  assert.equal(catalog.validateMuscleVisibility({}), undefined);
  const clamped = catalog.validateMuscleVisibility({
    chestDefinition: 1.8,
    absDefinition: -0.4,
    shoulderDefinition: Number.NaN,
    forearmDefinition: Number.POSITIVE_INFINITY,
    backDefinition: Number.NEGATIVE_INFINITY,
    thighDefinition: '0.5',
    calfDefinition: true,
    upperArmDefinition: -0,
    gluteDefinition: 0.726,
    evilKey: 1,
  });
  assert.deepEqual(clamped, {
    chestDefinition: 1,
    absDefinition: 0,
    upperArmDefinition: 0,
    gluteDefinition: 0.73,
  });
  assert.equal(Object.is(clamped.upperArmDefinition, -0), false);
  const protoJson = JSON.parse('{"__proto__":{"chestDefinition":1},"absDefinition":0.4}');
  assert.deepEqual(catalog.validateMuscleVisibility(protoJson), { absDefinition: 0.4 });

  const validatedStyle = styleMod.validateAvatarCreatorStyle({
    skin: { metallic: 0, wrinkleIntensity: 0, muscleVisibility: { absDefinition: 0, gluteDefinition: 0.85 } },
  });
  assert.deepEqual(validatedStyle.skin.muscleVisibility, { absDefinition: 0, gluteDefinition: 0.85 });
  const legacyStyle = styleMod.validateAvatarCreatorStyle({ skin: { metallic: 0.1, wrinkleIntensity: 0 } });
  assert.equal(legacyStyle.skin.muscleVisibility, undefined);
  console.log('✓ 9-key muscleVisibility contract validated (clamping, prototype-safety, backward-compat)');

  // 2. Full independence with zero Math.max/min lock
  const splitShUa = muscle.resolveMuscleRegionIntensities(
    { muscleDefinition: -1 },
    'masculine',
    { shoulderDefinition: 1, upperArmDefinition: 0 },
  );
  assert.equal(splitShUa.shoulder, 1);
  assert.equal(splitShUa.upperArm, 0);

  const gluteOnly = muscle.resolveMuscleRegionIntensities(
    { muscleDefinition: -1 },
    'feminine',
    { gluteDefinition: 0.85 },
  );
  assert.equal(gluteOnly.glute, 0.85);
  assert.equal(gluteOnly.chest, 0);

  const overrideDownFromGlobal100 = muscle.resolveMuscleRegionIntensities(
    { muscleDefinition: 1 },
    'masculine',
    { absDefinition: 0, chestDefinition: 0 },
  );
  assert.equal(overrideDownFromGlobal100.abs, 0);
  assert.equal(overrideDownFromGlobal100.chest, 0);
  assert.equal(overrideDownFromGlobal100.thigh, 1);

  const overrideUpFromGlobal0 = muscle.resolveMuscleRegionIntensities(
    { muscleDefinition: -1 },
    'masculine',
    { shoulderDefinition: 1 },
  );
  assert.equal(overrideUpFromGlobal0.shoulder, 1);
  assert.equal(overrideUpFromGlobal0.upperArm, 0);

  const neutralAll = muscle.resolveMuscleRegionIntensities(
    undefined,
    'neutral',
    { forearmDefinition: 0.2, backDefinition: 0.9, calfDefinition: 0.55 },
  );
  assert.equal(neutralAll.forearm, 0.2);
  assert.equal(neutralAll.back, 0.9);
  assert.equal(neutralAll.calf, 0.55);
  assert.equal(neutralAll.chest, 0.29);
  const nullVar = muscle.resolveMuscleRegionIntensities(undefined, null);
  assert.equal(nullVar.chest, 0.29);

  // Precision parity: 0.50 vs 0.51 must yield distinct cache keys
  const p50 = muscle.resolveMuscleRegionIntensities(undefined, 'masculine', { absDefinition: 0.50 });
  const p51 = muscle.resolveMuscleRegionIntensities(undefined, 'masculine', { absDefinition: 0.51 });
  assert.notEqual(p50.cacheKey, p51.cacheKey);

  // Single source of truth parity: UI inherited values match shader intensities 1:1
  const sampleBody = { muscleDefinition: 0.62, absDefinition: 0.78, chestMuscle: 0.72 };
  const inheritedSample = catalog.resolveDefaultMuscleRegionVisibility(sampleBody, 'masculine');
  const renderedSample = muscle.resolveMuscleRegionIntensities(sampleBody, 'masculine');
  assert.equal(inheritedSample.chestDefinition, renderedSample.chest);
  assert.equal(inheritedSample.absDefinition, renderedSample.abs);
  assert.equal(inheritedSample.shoulderDefinition, renderedSample.shoulder);
  assert.equal(inheritedSample.upperArmDefinition, renderedSample.upperArm);
  assert.equal(inheritedSample.forearmDefinition, renderedSample.forearm);
  assert.equal(inheritedSample.backDefinition, renderedSample.back);
  assert.equal(inheritedSample.gluteDefinition, renderedSample.glute);
  assert.equal(inheritedSample.thighDefinition, renderedSample.thigh);
  assert.equal(inheritedSample.calfDefinition, renderedSample.calf);
  assert.ok(Math.round(inheritedSample.absDefinition * 100) === 86, `expected 86%, got ${inheritedSample.absDefinition}`);
  assert.ok(inheritedSample.absDefinition > 0.36, 'inherited visibility must reflect muscle morphs above fixed baseline');

  // Legacy bipolar morph overrides also work without Math.max/min lock
  const legacyOverrideDown = muscle.resolveMuscleRegionIntensities(
    { muscleDefinition: 1, absDefinition: -1 },
    'masculine',
  );
  assert.equal(legacyOverrideDown.abs, 0);
  assert.equal(legacyOverrideDown.chest, 1);
  assert.notEqual(splitShUa.cacheKey, gluteOnly.cacheKey);
  console.log('✓ resolveMuscleRegionIntensities() is 100% independent across all 9 regions');

  // 3. 18 muscle maps exist, valid headers, opaque PNG color types, <= 200 KiB
  const mapDir = path.join(root, 'public/assets/avatars/species/muscle-maps');
  for (const variant of ['masculine', 'feminine', 'neutral']) {
    for (const [suffix, magic, pngColorType] of [
      ['muscle-normal.jpg', [0xff, 0xd8], null],
      ['muscle-ao.jpg', [0xff, 0xd8], null],
      ['muscle-mask-a.png', [0x89, 0x50, 0x4e, 0x47], 2],
      ['muscle-mask-b.png', [0x89, 0x50, 0x4e, 0x47], 2],
      ['muscle-mask-c.png', [0x89, 0x50, 0x4e, 0x47], 2],
      ['muscle-mask-back.png', [0x89, 0x50, 0x4e, 0x47], 0],
    ]) {
      const p = path.join(mapDir, `sagatree-master-${variant}-${suffix}`);
      assert.ok(fs.existsSync(p), `missing muscle map ${p}`);
      const b = fs.readFileSync(p);
      assert.ok(b.byteLength > 1024 && b.byteLength <= 200 * 1024, `${p} unexpected size ${b.byteLength}`);
      for (let i = 0; i < magic.length; i += 1) {
        assert.equal(b[i], magic[i], `${p} invalid magic byte ${i}`);
      }
      if (pngColorType !== null) {
        assert.equal(b[25], pngColorType, `${p} PNG colorType expected ${pngColorType}, got ${b[25]}`);
      }
    }
  }

  // Pixel-level separation check for shoulder (mask-a.B), upperArm (mask-c.G), and glute (mask-c.B)
  const pyCheck = `
import json, pathlib, struct, zlib
def read_rgb_png(path):
    raw = pathlib.Path(path).read_bytes()
    assert raw[:8] == b'\\x89PNG\\r\\n\\x1a\\n'
    pos = 8
    w = h = ct = None
    idat = bytearray()
    while pos < len(raw):
        ln = struct.unpack('>I', raw[pos:pos+4])[0]
        typ = raw[pos+4:pos+8]
        data = raw[pos+8:pos+8+ln]
        pos += 12 + ln
        if typ == b'IHDR':
            w, h, bd, ct = struct.unpack('>IIBB', data[:10])
            assert bd == 8 and ct == 2, (bd, ct)
        elif typ == b'IDAT':
            idat.extend(data)
        elif typ == b'IEND':
            break
    dec = zlib.decompress(bytes(idat))
    stride = w * 3
    out = bytearray(h * stride)
    p = 0
    for y in range(h):
        flt = dec[p]; p += 1
        row = bytearray(dec[p:p+stride]); p += stride
        prev = out[(y-1)*stride:y*stride] if y > 0 else bytes(stride)
        if flt == 1:
            for i in range(3, stride): row[i] = (row[i] + row[i-3]) & 0xff
        elif flt == 2:
            for i in range(stride): row[i] = (row[i] + prev[i]) & 0xff
        elif flt == 3:
            for i in range(stride):
                a = row[i-3] if i >= 3 else 0
                row[i] = (row[i] + ((a + prev[i]) >> 1)) & 0xff
        elif flt == 4:
            for i in range(stride):
                a = row[i-3] if i >= 3 else 0
                b = prev[i]
                c = prev[i-3] if i >= 3 else 0
                pa = abs(b - c); pb = abs(a - c); pc = abs(a + b - 2*c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 0xff
        out[y*stride:(y+1)*stride] = row
    return w, h, out
res = {}
for v in ['masculine', 'feminine', 'neutral']:
    w, h, a = read_rgb_png(f'public/assets/avatars/species/muscle-maps/sagatree-master-{v}-muscle-mask-a.png')
    w2, h2, c = read_rgb_png(f'public/assets/avatars/species/muscle-maps/sagatree-master-{v}-muscle-mask-c.png')
    assert (w, h) == (w2, h2) == (512, 512)
    sh = ua = gl = ov = 0
    for i in range(0, len(a), 3):
        is_sh = a[i+2] > 64
        is_ua = c[i+1] > 64
        is_gl = c[i+2] > 64
        if is_sh: sh += 1
        if is_ua: ua += 1
        if is_gl: gl += 1
        if is_sh and is_ua: ov += 1
    ratio = ov / max(1, min(sh, ua))
    res[v] = {'sh': sh, 'ua': ua, 'gl': gl, 'ov': ov, 'ratio': round(ratio, 4)}
print(json.dumps(res))
`;
  const maskStats = JSON.parse(execFileSync('python3', ['-c', pyCheck], { cwd: root, encoding: 'utf8' }));
  for (const [variant, s] of Object.entries(maskStats)) {
    assert.ok(s.sh > 50, `${variant} shoulder mask too small: ${JSON.stringify(s)}`);
    assert.ok(s.ua > 50, `${variant} upperArm mask too small: ${JSON.stringify(s)}`);
    assert.ok(s.gl > 50, `${variant} glute mask too small: ${JSON.stringify(s)}`);
    assert.ok(s.ratio < 0.25, `${variant} shoulder/upperArm overlap too high: ${JSON.stringify(s)}`);
  }
  console.log('✓ 18/18 muscle maps verified (opaque, <=200 KiB, distinct shoulder/upperArm/glute masks):', JSON.stringify(maskStats));

  // 4. 100% DE & EN i18n keys verified via bundled locale objects (non-empty strings, exact parity)
  const deLocOut = path.join(tmpDir, 'de-editors.mjs');
  const enLocOut = path.join(tmpDir, 'en-editors.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/lib/i18n/locales/de/editors.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: deLocOut,
    logLevel: 'silent',
  });
  await esbuild.build({
    entryPoints: [path.join(root, 'src/lib/i18n/locales/en/editors.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: enLocOut,
    logLevel: 'silent',
  });
  const deMap = (await import(pathToFileURL(deLocOut).href)).editorsDe;
  const enMap = (await import(pathToFileURL(enLocOut).href)).editorsEn;
  const assertNonEmptyPair = (k) => {
    assert.equal(typeof deMap?.[k], 'string', `DE missing ${k}`);
    assert.ok(deMap[k].trim().length > 0, `DE empty ${k}`);
    assert.equal(typeof enMap?.[k], 'string', `EN missing ${k}`);
    assert.ok(enMap[k].trim().length > 0, `EN empty ${k}`);
  };
  const regionIds = [
    ...morphCat.AVATAR_MORPH_BODY_REGIONS.map((r) => r.id),
    ...morphCat.AVATAR_MORPH_FACE_REGIONS.map((r) => r.id),
  ];
  assert.equal(regionIds.length, 13);
  for (const id of regionIds) {
    assertNonEmptyPair(`character.avatar.regions.${id}.label`);
    assertNonEmptyPair(`character.avatar.regions.${id}.desc`);
  }
  const morphKeys = [...morphCat.AVATAR_MORPH_BODY_KEYS, ...morphCat.AVATAR_MORPH_FACE_KEYS];
  assert.equal(morphKeys.length, 75);
  for (const mk of morphKeys) {
    assertNonEmptyPair(`character.avatar.morphs.${mk}`);
  }
  for (const vk of EXPECTED_VIS_KEYS) {
    assertNonEmptyPair(`character.avatar.muscleVis.${vk}`);
  }
  for (const ck of [
    'character.avatar.muscleVis.heading',
    'character.avatar.muscleVis.hint',
    'character.avatar.muscleVis.masterLabel',
    'character.avatar.muscleVis.mixedBadge',
    'character.avatar.muscleVis.volumeHeading',
    'character.avatar.activeCount',
    'character.avatar.slidersSrOnly',
    'character.avatar.resetShort',
    'character.avatar.resetSliderAria',
  ]) {
    assertNonEmptyPair(ck);
  }
  assert.equal(deMap['character.avatar.muscles.regionLabel'], undefined, 'dead duplicate avatar.muscles.* should be removed');

  const fieldSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/MorphSliderField.tsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarMorphEditorPanels.tsx'), 'utf8');
  assert.ok(!fieldSrc.includes('zurücksetzen'), 'MorphSliderField.tsx must not hardcode zurücksetzen');
  assert.ok(!fieldSrc.includes(' aktiv'), 'MorphSliderField.tsx must not hardcode aktiv');
  assert.ok(!fieldSrc.includes(' Regler'), 'MorphSliderField.tsx must not hardcode Regler');
  assert.ok(panelSrc.includes('MORPH_LABEL_I18N_KEYS['), 'AvatarMorphEditorPanels must localize morph labels via literal key map');
  assert.ok(panelSrc.includes('MORPH_REGION_I18N_KEYS['), 'AvatarMorphEditorPanels must localize region labels/descriptions via literal key map');
  assert.ok(panelSrc.includes('unsupportedBodyMeta.map(localizeItem)'), 'Unsupported body morphs must be localized');
  assert.ok(panelSrc.includes('unsupportedFaceMeta.map(localizeItem)'), 'Unsupported face morphs must be localized');
  console.log('✓ 100% DE/EN i18n keys verified for 13 regions, 75 morphs & 9 muscle visibility sliders');

  // 5. File LOC limits (<= 800 on unratcheted files, <= 300 on new component)
  const panelLoc = panelSrc.split('\n').length;
  const contractLoc = fs.readFileSync(path.join(root, 'src/domains/character/avatar/creator-style-contract.ts'), 'utf8').split('\n').length;
  const visCompLoc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarMuscleVisibilityControls.tsx'), 'utf8').split('\n').length;
  assert.ok(panelLoc <= 800, `AvatarMorphEditorPanels.tsx exceeds 800 LOC (${panelLoc})`);
  assert.ok(contractLoc <= 800, `creator-style-contract.ts exceeds 800 LOC (${contractLoc})`);
  assert.ok(visCompLoc <= 300, `AvatarMuscleVisibilityControls.tsx exceeds 300 LOC (${visCompLoc})`);
  console.log(`✓ LOC limits OK (panels=${panelLoc}, contract=${contractLoc}, visControls=${visCompLoc})`);

  console.log('PASS: cc-08b-muscle-visibility-bra-i18n.self-test (5/5)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
