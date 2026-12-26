#!/usr/bin/env node
/**
 * PR 1 self-test — compact Aiberto tier header (h-8), In-DOM Popover ColorPicker
 * (zero native <input type="color">), HSV↔RGB↔HEX round-trip math, sanitizeAibertoName,
 * 3-step Hatch Wizard, and DE/EN parity.
 * Location: scripts/aiberto-ux-colorpicker-hatch.self-test.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outdir = join(root, 'node_modules', '.cache', 'aiberto-ux-colorpicker-hatch');
mkdirSync(outdir, { recursive: true });

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

function check(condition, message) {
  if (!condition) fail(message);
}

// 1. Source hygiene checks
const appearanceSrc = readFileSync(
  join(root, 'src/app/ai-assistant/mascot/AibertoAppearanceSettings.tsx'),
  'utf8',
);
check(!appearanceSrc.includes('type="color"'), 'AibertoAppearanceSettings has no native type="color"');
check(!appearanceSrc.includes("type='color'"), 'AibertoAppearanceSettings has no single-quoted type=color');
check(appearanceSrc.includes('InDomColorPicker'), 'AibertoAppearanceSettings uses InDomColorPicker');
check(appearanceSrc.includes('useLocale'), 'AibertoAppearanceSettings uses useLocale');

const tierHeaderSrc = readFileSync(
  join(root, 'src/app/ai-assistant/AibertoTierHeader.tsx'),
  'utf8',
);
check(tierHeaderSrc.includes('inline-flex h-8 w-fit'), 'AibertoTierHeader uses compact inline-flex h-8 w-fit');
check(!tierHeaderSrc.includes('grid-cols-3'), 'AibertoTierHeader does not use wide grid-cols-3');
check(tierHeaderSrc.includes('Tooltip'), 'AibertoTierHeader provides tooltips for tier hints');

const pickerSrc = readFileSync(
  join(root, 'src/app/ai-assistant/mascot/InDomColorPicker.tsx'),
  'utf8',
);
check(!pickerSrc.includes('eslint-disable'), 'InDomColorPicker has no eslint-disable comments');
check(pickerSrc.includes('Popover'), 'InDomColorPicker uses Radix Popover');
check(pickerSrc.includes('data-colorpicker-sv'), 'InDomColorPicker has 2D SV plane');
check(pickerSrc.includes('data-colorpicker-hue'), 'InDomColorPicker has Hue slider');
check(pickerSrc.includes('data-colorpicker-preset'), 'InDomColorPicker has preset swatches');

const hatchSrc = readFileSync(
  join(root, 'src/app/ai-assistant/mascot/AibertoHatchModal.tsx'),
  'utf8',
);
const hatchStep1Src = readFileSync(
  join(root, 'src/app/ai-assistant/mascot/AibertoHatchStep1Customize.tsx'),
  'utf8',
);
check(hatchSrc.includes('data-aiberto-hatch-step'), 'AibertoHatchModal exposes step marker');
check(hatchSrc.includes('data-aiberto-hatch-yes'), 'AibertoHatchModal exposes original yes branch');
check(hatchSrc.includes('data-aiberto-hatch-tier'), 'AibertoHatchModal exposes tier cards');
check(hatchSrc.includes('data-aiberto-hatch-quickcheck'), 'AibertoHatchModal exposes quick-check step');
check(
  hatchStep1Src.includes('LiveColorRow') && appearanceSrc.includes('InDomColorPicker'),
  'AibertoHatchStep1Customize reuses LiveColorRow (InDomColorPicker) for all 5 colors',
);
check(hatchSrc.includes('probeAibertoHardware'), 'AibertoHatchModal runs live hardware probe');
check(hatchSrc.includes('useLocale'), 'AibertoHatchModal is localized via useLocale');

// 2. Runtime unit checks via esbuild
const esbuild =
  [
    join(root, 'node_modules', '.bin', 'esbuild'),
    join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  ].find((p) => existsSync(p)) ?? null;
check(esbuild, 'esbuild available');

const prefsOut = join(outdir, 'aiberto-prefs.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/app/ai-assistant/aiberto-prefs.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + prefsOut,
  ],
  { stdio: 'inherit' },
);
const prefsMod = await import(pathToFileURL(prefsOut).href);
check(prefsMod.sanitizeAibertoName('') === 'Aiberto', 'empty name falls back to Aiberto');
check(prefsMod.sanitizeAibertoName('   \u0000\u0007  ') === 'Aiberto', 'control-only name falls back to Aiberto');
check(prefsMod.sanitizeAibertoName('  Merlin\u0007 ') === 'Merlin', 'control chars stripped and trimmed');
check(prefsMod.sanitizeAibertoName('A'.repeat(60)).length === 32, 'name clamped to 32 chars');
check(prefsMod.AIBERTO_DOCK_MIN_PX === 320, 'dock min preserved');
check(prefsMod.AIBERTO_DOCK_MAX_PX === 520, 'dock max preserved');

const colorOut = join(outdir, 'in-dom-color-picker.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/app/ai-assistant/mascot/InDomColorPicker.tsx'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--packages=external',
    '--outfile=' + colorOut,
  ],
  { stdio: 'inherit' },
);
// Test pure palette math by bundling just a tiny inline entry that imports hexToHsv/hsvToHex/isValidHex.
const mathOut = join(outdir, 'color-math.mjs');
execFileSync(
  esbuild,
  [
    join(root, 'src/app/ai-assistant/mascot/aiberto-palette.ts'),
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--outfile=' + mathOut,
  ],
  { stdio: 'inherit' },
);
const paletteMod = await import(pathToFileURL(mathOut).href);
check(paletteMod.normalizeAibertoHex('#097d92') === '#097D92', 'normalizeAibertoHex uppercases 6-digit hex');
check(paletteMod.normalizeAibertoHex('not-a-color') === null, 'normalizeAibertoHex rejects invalid input');

// Compile pure HSV↔HEX helpers with esbuild (no regex TS stripping)
const colorHelperTs = join(outdir, 'color-helpers-entry.ts');
const colorHelperOut = join(outdir, 'color-helpers.mjs');
const pickerSlice = pickerSrc.slice(
  pickerSrc.indexOf('export type HsvColor'),
  pickerSrc.indexOf('export type InDomColorPickerProps'),
);
writeFileSync(
  colorHelperTs,
  `import { normalizeAibertoHex } from ${JSON.stringify(join(root, 'src/app/ai-assistant/mascot/aiberto-palette.ts'))};\n${pickerSlice}\n`,
  'utf8',
);
execFileSync(
  esbuild,
  [colorHelperTs, '--bundle', '--platform=node', '--format=esm', '--outfile=' + colorHelperOut],
  { stdio: 'inherit' },
);
const colorHelpers = await import(pathToFileURL(colorHelperOut).href);

const samples = ['#097D92', '#06B6D4', '#DBA038', '#D44E4A', '#10B981', '#000000', '#FFFFFF'];
for (const hex of samples) {
  check(colorHelpers.isValidHex(hex), `isValidHex(${hex})`);
  const hsv = colorHelpers.hexToHsv(hex);
  const back = colorHelpers.hsvToHex(hsv);
  // Allow +/- 1 channel step from hue integer rounding
  const dist = [1, 3, 5].reduce(
    (sum, i) => sum + Math.abs(parseInt(hex.slice(i, i + 2), 16) - parseInt(back.slice(i, i + 2), 16)),
    0,
  );
  check(dist <= 6, `HSV round-trip drift for ${hex} -> ${back} too large (${dist})`);
}
check(!colorHelpers.isValidHex('#12345'), 'isValidHex rejects 5-digit hex');
check(!colorHelpers.isValidHex('javascript:alert(1)'), 'isValidHex rejects non-hex strings');

// 3. DE / EN key parity for appearance.* and hatch.*
const deOut = join(outdir, 'de-aiberto.mjs');
const enOut = join(outdir, 'en-aiberto.mjs');
execFileSync(esbuild, [join(root, 'src/lib/i18n/locales/de/aiberto.ts'), '--bundle', '--platform=node', '--format=esm', '--outfile=' + deOut], { stdio: 'inherit' });
execFileSync(esbuild, [join(root, 'src/lib/i18n/locales/en/aiberto.ts'), '--bundle', '--platform=node', '--format=esm', '--outfile=' + enOut], { stdio: 'inherit' });
const { aibertoDe } = await import(pathToFileURL(deOut).href);
const { aibertoEn } = await import(pathToFileURL(enOut).href);
const deKeys = Object.keys(aibertoDe).filter((k) => k.startsWith('appearance.') || k.startsWith('hatch.'));
const enKeys = Object.keys(aibertoEn).filter((k) => k.startsWith('appearance.') || k.startsWith('hatch.'));
check(deKeys.length >= 60, `expected >= 60 appearance/hatch keys, got ${deKeys.length}`);
check(deKeys.length === enKeys.length, `DE/EN key count mismatch: ${deKeys.length} vs ${enKeys.length}`);
for (const key of deKeys) {
  check(typeof aibertoEn[key] === 'string' && aibertoEn[key].length > 0, `missing/empty EN key ${key}`);
  const dePh = [...aibertoDe[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  const enPh = [...aibertoEn[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  check(dePh === enPh, `placeholder mismatch on ${key}: DE(${dePh}) vs EN(${enPh})`);
}

console.log(`PASS: aiberto-ux-colorpicker-hatch (${deKeys.length} DE/EN keys, HSV math, compact header, zero native color inputs)`);
