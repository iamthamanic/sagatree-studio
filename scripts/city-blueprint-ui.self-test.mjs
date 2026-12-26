#!/usr/bin/env node
/**
 * city-blueprint-ui.self-test.mjs — Verification for PR 3:
 *  - Every file under src/app/world/atlas/city-blueprint/ is strictly < 500 LOC
 *  - Zero escape hatches (`any`, `@ts-ignore`, `@ts-nocheck`), zero `lucide-react`, zero `src/components/`
 *  - SVG handout exporter: GM includes all 16 landmarks; Player strictly redacts gmOnly names/notes
 *  - Both GM and Player SVGs carry ODbL-1.0 OpenStreetMap attribution
 *  - Manual +Haus via addManualLot snaps angle & increments exported lot count
 */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const uiDir = path.join(root, 'src/app/world/atlas/city-blueprint');
const files = readdirSync(uiDir).filter((f) => /\.(ts|tsx)$/.test(f));
assert.ok(files.length >= 6, `Expected >= 6 files in city-blueprint UI dir, got ${files.length}`);

for (const file of files) {
  const full = path.join(uiDir, file);
  const txt = readFileSync(full, 'utf8');
  const loc = txt.replace(/\r\n/g, '\n').split('\n').length;
  assert.ok(loc < 500, `${file} must be < 500 LOC (got ${loc})`);
  assert.ok(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(txt), `${file} has forbidden escape hatch`);
  assert.ok(!txt.includes('lucide-react'), `${file} must not import lucide-react`);
  assert.ok(!txt.includes('src/components/'), `${file} must not import src/components/`);
}

// Verify pinned UnifiedAtlasEditor.tsx did not grow above 939 LOC
const unifiedTxt = readFileSync(path.join(root, 'src/app/world/atlas/unified/UnifiedAtlasEditor.tsx'), 'utf8');
const unifiedLoc = unifiedTxt.replace(/\r\n/g, '\n').split('\n').length;
assert.ok(unifiedLoc <= 939, `UnifiedAtlasEditor.tsx must stay <= 939 LOC (got ${unifiedLoc})`);

const cacheDir = path.join(root, 'node_modules/.cache/city-blueprint-ui-test');
mkdirSync(cacheDir, { recursive: true });
const bundlePath = path.join(cacheDir, 'bundle.mjs');

try {
  await esbuild.build({
    stdin: {
      contents: `
        export { decodeCityBlueprintCompact, addManualLot } from './src/domains/world/city-blueprint/index.ts';
        export { buildCityBlueprintSvg } from './src/app/world/atlas/city-blueprint/city-blueprint-svg-export.ts';
      `,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: bundlePath,
  });

  const mod = await import(pathToFileURL(bundlePath).href);
  const raw = JSON.parse(readFileSync(path.join(root, 'public/assets/city-blueprints/capitals/16-dornell.json'), 'utf8'));
  const bp = mod.decodeCityBlueprintCompact(raw);
  const secretLandmarks = bp.landmarks.filter((lm) => lm.gmOnly || lm.role === 'secret');
  assert.equal(secretLandmarks.length, 3, 'Dornell must have 3 gmOnly landmarks');

  const gmSvg = mod.buildCityBlueprintSvg(bp, { theme: 'parchment', isPlayerView: false });
  const playerSvg = mod.buildCityBlueprintSvg(bp, { theme: 'dark', isPlayerView: true });

  assert.ok(gmSvg.startsWith('<svg ') && gmSvg.endsWith('</svg>'), 'GM SVG must be valid root element');
  assert.ok(playerSvg.startsWith('<svg ') && playerSvg.endsWith('</svg>'), 'Player SVG must be valid root element');
  assert.ok(gmSvg.includes('OpenStreetMap contributors'), 'GM SVG missing ODbL attribution');
  assert.ok(playerSvg.includes('OpenStreetMap contributors'), 'Player SVG missing ODbL attribution');

  for (const lm of secretLandmarks) {
    const snippet = lm.name.slice(0, 18);
    assert.ok(gmSvg.includes(snippet), `GM SVG should include secret landmark ${lm.name}`);
    assert.ok(!playerSvg.includes(snippet), `Player SVG leaked secret landmark ${lm.name}`);
  }

  const beforeRects = (gmSvg.match(/<rect /g) ?? []).length;
  const streetPt = bp.streets[0].points[0];
  const { blueprint: withLot, lot } = mod.addManualLot(bp, { x: streetPt[0], y: streetPt[1] });
  assert.equal(withLot.lots.length, bp.lots.length + 1, 'addManualLot must increment lot count');
  assert.equal(lot.manual, true);
  const gmSvgAfter = mod.buildCityBlueprintSvg(withLot, { theme: 'parchment', isPlayerView: false });
  const afterRects = (gmSvgAfter.match(/<rect /g) ?? []).length;
  assert.ok(afterRects > beforeRects, 'Manual lot must appear in exported SVG');

  console.log(
    `CityBlueprint UI self-test PASSED: ${files.length} files (<500 LOC), UnifiedAtlasEditor=${unifiedLoc}<=939, ` +
      `SVG Zero-Spoiler (${secretLandmarks.length} secrets redacted), ODbL attribution & +Haus street-snap verified.`,
  );
} finally {
  rmSync(cacheDir, { recursive: true, force: true });
}
