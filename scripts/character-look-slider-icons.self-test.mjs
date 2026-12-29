#!/usr/bin/env node
/**
 * Deterministic self-test for bespoke Character Editor Look slider SVG icons.
 * Verifies:
 * - 12/12 anatomical region iconKeys exist in LOOK_SLIDER_ICON_GLYPHS
 * - 66/66 body/face morph specs use UNIQUE iconKeys that exist in LOOK_SLIDER_ICON_GLYPHS
 * - 16/16 Age/Skin/Eyes/Hair/Horns/Layers/Brush style slider keys exist
 * - Every glyph contains valid non-empty SVG path strings (`M ...`)
 * - MorphSliderField.tsx no longer imports mismatched generic Phosphor icons
 * - AvatarSkinLayersPanel.tsx stays <= 800 LOC
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sagatree-look-icons-'));

const REQUIRED_STYLE_KEYS = [
  'age',
  'skinMetallic',
  'skinWrinkles',
  'eyeGlow',
  'hairHighlights',
  'hairGraying',
  'hornScale',
  'hornSpreadX',
  'hornHeightY',
  'lipMetallic',
  'layerOpacity',
  'layerOffsetX',
  'layerOffsetY',
  'layerScale',
  'layerRotation',
  'brushSize',
];

const FORBIDDEN_MORPH_FIELD_IMPORTS = [
  'Wrench',
  'Shield',
  'WaveSine',
  'Cube',
  'Sneaker',
  'Brain',
  'Compass',
  'Diamond',
  'Heart',
  'CircleHalf',
];

try {
  const catOut = path.join(tmpDir, 'catalog.mjs');
  const iconOut = path.join(tmpDir, 'icons.mjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'src/domains/character/avatar/morph-sculptor-catalog.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: catOut,
    logLevel: 'silent',
  });
  await esbuild.build({
    stdin: {
      contents: `
        export { BODY_MORPH_ICONS } from './src/app/character/avatar/icons/body-morph-icons';
        export { FACE_MORPH_ICONS } from './src/app/character/avatar/icons/face-morph-icons';
        export { STYLE_SLIDER_ICONS } from './src/app/character/avatar/icons/style-slider-icons';
      `,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: iconOut,
    logLevel: 'silent',
  });

  const catalog = await import(pathToFileURL(catOut).href);
  const iconMod = await import(pathToFileURL(iconOut).href);
  const glyphs = {
    ...iconMod.BODY_MORPH_ICONS,
    ...iconMod.FACE_MORPH_ICONS,
    ...iconMod.STYLE_SLIDER_ICONS,
  };
  const lookSliderIconSrc = fs.readFileSync(
    path.join(root, 'src/app/character/avatar/icons/LookSliderIcon.tsx'),
    'utf8',
  );
  for (const spread of ['...BODY_MORPH_ICONS', '...FACE_MORPH_ICONS', '...STYLE_SLIDER_ICONS']) {
    assert.ok(lookSliderIconSrc.includes(spread), `LookSliderIcon.tsx must merge ${spread}`);
  }
  assert.ok(
    lookSliderIconSrc.includes('Object.prototype.hasOwnProperty.call(LOOK_SLIDER_ICON_GLYPHS, iconKey)'),
    'LookSliderIcon.tsx must use hasOwnProperty lookup',
  );

  // 1. All 13 anatomical regions covered
  const regions = [...catalog.AVATAR_MORPH_BODY_REGIONS, ...catalog.AVATAR_MORPH_FACE_REGIONS];
  assert.equal(regions.length, 13, 'expected 13 morph regions');
  for (const r of regions) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(glyphs, r.iconKey),
      `missing custom glyph for region ${r.id} (${r.iconKey})`,
    );
  }

  // 2. All 75 morph keys have unique custom iconKeys
  const allMorphKeys = [...catalog.AVATAR_MORPH_BODY_KEYS, ...catalog.AVATAR_MORPH_FACE_KEYS];
  assert.equal(allMorphKeys.length, 75, 'expected 75 morph keys');
  const seen = new Set();
  for (const k of allMorphKeys) {
    const spec = catalog.AVATAR_MORPH_MEASUREMENT_SPECS[k];
    assert.ok(spec, `missing measurement spec for ${k}`);
    assert.ok(!seen.has(spec.iconKey), `duplicate iconKey "${spec.iconKey}" on ${k}`);
    seen.add(spec.iconKey);
    assert.ok(
      Object.prototype.hasOwnProperty.call(glyphs, spec.iconKey),
      `missing custom glyph for morph ${k} (${spec.iconKey})`,
    );
  }

  // 3. All 16 style/studio slider keys exist
  for (const sk of REQUIRED_STYLE_KEYS) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(glyphs, sk),
      `missing custom glyph for style slider ${sk}`,
    );
  }

  // 4. Every glyph has valid non-empty SVG path strings & no degenerate zero-chord arcs
  const totalKeys = Object.keys(glyphs);
  assert.ok(totalKeys.length >= 104, `expected >= 104 glyphs, got ${totalKeys.length}`);
  for (const key of totalKeys) {
    const g = glyphs[key];
    const allPaths = [...(g.base ?? []), ...(g.accent ?? []), ...(g.fillAccent ?? [])];
    assert.ok(allPaths.length > 0, `glyph ${key} has no paths`);
    assert.ok((g.accent ?? []).length > 0, `glyph ${key} has no accent paths`);
    for (const d of allPaths) {
      assert.equal(typeof d, 'string', `glyph ${key} path must be string`);
      assert.ok(/^\s*M[\d.\s-]/.test(d), `glyph ${key} path must start with M: "${d}"`);
      assert.ok(!/\.01\b/.test(d), `glyph ${key} must not use degenerate .01 chord hack: "${d}"`);
    }
  }

  // 4b. SVG hygiene: aria-hidden, focusable=false, currentColor, no hardcoded hex/URL/innerHTML
  const svgSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/icons/look-slider-svg.tsx'), 'utf8');
  assert.ok(svgSrc.includes('aria-hidden="true"'), 'LookSliderSvg must set aria-hidden="true"');
  assert.ok(svgSrc.includes('focusable="false"'), 'LookSliderSvg must set focusable="false"');
  assert.ok(svgSrc.includes('stroke="currentColor"'), 'LookSliderSvg must use currentColor');
  for (const f of fs.readdirSync(path.join(root, 'src/app/character/avatar/icons'))) {
    const content = fs.readFileSync(path.join(root, 'src/app/character/avatar/icons', f), 'utf8');
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(content), `${f} must not contain hardcoded hex colors`);
    assert.ok(!/dangerouslySetInnerHTML|innerHTML/i.test(content), `${f} must not use innerHTML`);
    assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(content), `${f} must not contain external URLs`);
  }

  // 5. MorphSliderField no longer imports mismatched generic Phosphor icons
  const msfSrc = fs.readFileSync(path.join(root, 'src/app/character/avatar/MorphSliderField.tsx'), 'utf8');
  for (const name of FORBIDDEN_MORPH_FIELD_IMPORTS) {
    assert.ok(!new RegExp(`\\b${name}\\b`).test(msfSrc), `MorphSliderField still references ${name}`);
  }

  // 6. AvatarSkinLayersPanel stays <= 800 LOC
  const slpLoc = fs.readFileSync(path.join(root, 'src/app/character/avatar/AvatarSkinLayersPanel.tsx'), 'utf8').split('\n').length;
  assert.ok(slpLoc <= 800, `AvatarSkinLayersPanel exceeds 800 LOC (${slpLoc})`);

  // 7. All 8 UI slider components mount LookSliderIcon and every literal iconKey exists
  for (const rel of [
    'src/app/character/avatar/MorphSliderField.tsx',
    'src/app/character/avatar/DndHeightAndAgeControls.tsx',
    'src/app/character/avatar/AvatarCreatorStylePanels.tsx',
    'src/app/character/avatar/AvatarHairStudioSection.tsx',
    'src/app/character/avatar/AvatarHornStudioPanel.tsx',
    'src/app/character/avatar/AvatarPiercingStudioPanel.tsx',
    'src/app/character/avatar/AvatarSkinLayersPanel.tsx',
    'src/app/character/avatar/RuneTattooDrawingPad.tsx',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(src.includes('LookSliderIcon'), `${rel} must use LookSliderIcon`);
    for (const m of src.matchAll(/<LookSliderIcon\s+[^>]*iconKey="([^"]+)"/g)) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(glyphs, m[1]),
        `${rel} references unknown literal iconKey "${m[1]}"`,
      );
    }
  }

  console.log(`✓ ${regions.length}/${regions.length} region icons, ${allMorphKeys.length}/${allMorphKeys.length} unique morph icons, ${REQUIRED_STYLE_KEYS.length}/${REQUIRED_STYLE_KEYS.length} style slider icons (${totalKeys.length} total valid SVGs)`);
  console.log(`✓ MorphSliderField cleaned of generic placeholders & AvatarSkinLayersPanel=${slpLoc} LOC (<=800)`);
  console.log('PASS: character-look-slider-icons.self-test (8/8)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
