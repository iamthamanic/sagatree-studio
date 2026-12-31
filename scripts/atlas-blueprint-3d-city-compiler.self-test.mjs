#!/usr/bin/env node
/**
 * atlas-blueprint-3d-city-compiler.self-test.mjs
 *
 * Deterministic self-test for the generic Blueprint-to-3D-City compiler:
 * - Static hygiene: < 800 LOC, zero `any`/escape hatches, zero `BoxGeometry`, Solavis-Only, zero Dornell hardcodes
 * - 16-dornell.json: 512x512, lakes/canals carved below water, both Edal See islands dry > 0.5,
 *   all 4 bridges spanning water w/ dry abutments, 16 GM / 13 Player landmarks (Zero-Spoiler),
 *   > 1500 dry/street-clear lots, 100% valid Meshy asset IDs (0 grey boxes)
 * - 10-shima-bay.json & 07-qasab.json + ALL 23 capitals + 1 medium + 1 small + 1 custom city
 *
 * Location: scripts/atlas-blueprint-3d-city-compiler.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const compilerPath = path.join(root, 'src/domains/world/city-blueprint/city-3d-compiler.ts');
const assetsResolverPath = path.join(root, 'src/domains/world/terra-cona/terra-cona-city-3d-assets.ts');
const sceneFiles = [
  'src/infrastructure/world/atlas-three/atlas-three-city-scene-terrain.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-scene-assets.ts',
  'src/infrastructure/world/atlas-three/atlas-three-city-scene-runtime.ts',
];
const capitalsDir = path.join(root, 'public/assets/city-blueprints/capitals');
const settlementsDir = path.join(root, 'public/assets/city-blueprints/settlements');

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

console.log('Atlas 3D City Compiler: static hygiene & Solavis-Only checks…');
for (const rel of [
  'src/domains/world/city-blueprint/city-3d-compiler.ts',
  'src/domains/world/terra-cona/terra-cona-city-3d-assets.ts',
  ...sceneFiles,
  'src/app/world/atlas/city-blueprint/CityBlueprint3dCanvas.tsx',
  'src/app/world/atlas/city-blueprint/CityBlueprint3dPanel.tsx',
]) {
  const full = path.join(root, rel);
  check(existsSync(full), `Missing file: ${rel}`);
  const src = readFileSync(full, 'utf8');
  const loc = src.replace(/\r\n/g, '\n').split('\n').length;
  check(loc < 800, `${rel} exceeds 800 LOC (${loc})`);
  check(!/\bas\s+any\b|\bas\s+never\b|:\s*any\b|@ts-ignore|@ts-nocheck/.test(src), `${rel} contains forbidden escape hatch`);
  if (rel.includes('atlas-three-city-scene-')) {
    check(!/\bnew\s+(?:THREE\.)?BoxGeometry\b|\bBoxGeometry\s*\(/.test(src), `${rel} must not construct BoxGeometry`);
    check(!/solavis-engine\/(?!['"])/.test(src), `${rel} must only import Solavis via barrel`);
    check(!/dornell/i.test(src), `${rel} must not hardcode Dornell`);
  }
}
check(!/dornell/i.test(readFileSync(compilerPath, 'utf8')), 'city-3d-compiler.ts must not hardcode Dornell');

// Load domain modules (note: terra-cona uses extensionless TS imports -> load via jiti or tsx fallback)
const cbMod = await import(pathToFileURL(path.join(root, 'src/domains/world/city-blueprint/index.ts')).href);
const { compileCityBlueprintTo3d, decodeCityBlueprintCompact, generateCustomCityBlueprint } = cbMod;

// Validate valid Meshy asset IDs straight from canonical source file without needing bundler alias resolution
const canonicalSrc = readFileSync(
  path.join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'),
  'utf8',
);
const validAssetIds = new Set(
  [...canonicalSrc.matchAll(/asset\(\s*'[^']+'\s*,\s*'([^']+)'/g)].map((m) => m[1]),
);
check(validAssetIds.size === 54, `Expected 54 Meshy assets in catalog, found ${validAssetIds.size}`);

// Verify terra-cona-city-3d-assets.ts references only valid fallback assets
const resolverSrc = readFileSync(assetsResolverPath, 'utf8');
for (const m of resolverSrc.matchAll(/ensureReal\([^,]+,\s*'([^']+)'\)/g)) {
  check(validAssetIds.has(m[1]), `Fallback asset ${m[1]} not in 54 Meshy catalog`);
}

function loadBp(filePath) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return decodeCityBlueprintCompact(raw);
}

console.log('Atlas 3D City Compiler: deep pilot verification (16-dornell.json)…');
const dornellBp = loadBp(path.join(capitalsDir, '16-dornell.json'));
const dornellGm = compileCityBlueprintTo3d(dornellBp, { resolution: 512, isPlayerView: false });
const dornellPlayer = compileCityBlueprintTo3d(dornellBp, { resolution: 512, isPlayerView: true });

check(dornellGm.heightfield.resolution === 512, `Expected 512 resolution, got ${dornellGm.heightfield.resolution}`);
check(dornellGm.heightfield.lakeCells > 1000, `Expected Dornell lakeCells > 1000, got ${dornellGm.heightfield.lakeCells}`);
check(dornellGm.heightfield.canalCells > 500, `Expected Dornell canalCells > 500, got ${dornellGm.heightfield.canalCells}`);
check(dornellGm.heightfield.islandCells > 50, `Expected Dornell islandCells > 50, got ${dornellGm.heightfield.islandCells}`);
check(dornellGm.bridges.length === 4, `Expected 4 Dornell bridges, got ${dornellGm.bridges.length}`);
for (const b of dornellGm.bridges) {
  check(b.spansWater && b.abutmentsDry, `Bridge ${b.id} failed water/abutment check: spansWater=${b.spansWater}, abutmentsDry=${b.abutmentsDry}`);
}
// Verify BOTH Edal See islands contain dry cells > 0.5m
for (const [islIdx, isl] of (dornellBp.water.lakes[0].islands ?? []).entries()) {
  const cx = isl.points.reduce((s, p) => s + p[0], 0) / isl.points.length;
  const cy = isl.points.reduce((s, p) => s + p[1], 0) / isl.points.length;
  const wx = (cx - dornellBp.bounds.width * 0.5) * dornellGm.heightfield.metersPerCu;
  const wz = (cy - dornellBp.bounds.height * 0.5) * dornellGm.heightfield.metersPerCu;
  const h = dornellGm.heightfield.sampleHeight(wx, wz);
  check(h > 0.5, `Dornell Edal See island #${islIdx} center height ${h} <= 0.5`);
}
check(dornellGm.landmarks.length === 16, `Expected 16 GM landmarks in Dornell, got ${dornellGm.landmarks.length}`);
check(dornellPlayer.landmarks.length === 13, `Expected 13 Player landmarks in Dornell, got ${dornellPlayer.landmarks.length}`);
check(dornellPlayer.landmarks.every((l) => !l.gmOnly), 'Player view leaked gmOnly landmark');
check(dornellGm.lots.length > 1500, `Expected > 1500 dry Dornell lots, got ${dornellGm.lots.length}`);
for (const lot of dornellGm.lots) {
  const wm = dornellGm.heightfield.sampleWaterMask(lot.wx, lot.wz);
  check(wm !== 1 && wm !== 2, `Lot ${lot.id} placed in water (mask=${wm})`);
}
check(dornellGm.quaySegments.length > 20, `Expected quay walls along carved banks, got ${dornellGm.quaySegments.length}`);

console.log('Atlas 3D City Compiler: verifying Shima Bay, Qasab, all 23 capitals, settlements & custom city…');
const capitalFiles = readdirSync(capitalsDir).filter((f) => f.endsWith('.json')).sort();
check(capitalFiles.length === 23, `Expected 23 capitals, found ${capitalFiles.length}`);

for (const file of capitalFiles) {
  const bp = loadBp(path.join(capitalsDir, file));
  const compiled = compileCityBlueprintTo3d(bp, { resolution: 256, isPlayerView: true });
  check(compiled.heightfield.resolution === 256, `${file}: resolution mismatch`);
  for (const b of compiled.bridges) {
    check(b.spansWater && b.abutmentsDry, `${file}: bridge ${b.id} failed water/abutment invariant`);
  }
  for (const lot of compiled.lots) {
    const wm = compiled.heightfield.sampleWaterMask(lot.wx, lot.wz);
    check(wm !== 1 && wm !== 2, `${file}: lot ${lot.id} in water`);
  }
  if (file === '10-shima-bay.json') {
    check(compiled.bridges.length === 1, `10-shima-bay: expected 1 bridge, got ${compiled.bridges.length}`);
    check(compiled.heightfield.islandCells > 10, `10-shima-bay: expected islandCells > 10`);
  }
  if (file === '07-qasab.json') {
    check(compiled.bridges.length === 1, `07-qasab: expected 1 bridge, got ${compiled.bridges.length}`);
    check(compiled.heightfield.lakeCells > 50, `07-qasab: expected lakeCells > 50`);
  }
}

// Medium & small settlement spot checks
const realmDirs = readdirSync(settlementsDir).filter((d) => !d.startsWith('.')).sort();
const sampleRealmDir = path.join(settlementsDir, realmDirs[0]);
const sampleFiles = readdirSync(sampleRealmDir).filter((f) => f.endsWith('.json')).sort();
const medFile = sampleFiles.find((f) => f.includes('mittel') || f.includes('med')) ?? sampleFiles[0];
const smlFile = sampleFiles.find((f) => f !== medFile) ?? sampleFiles[0];
for (const sf of [medFile, smlFile]) {
  const sbp = loadBp(path.join(sampleRealmDir, sf));
  const sc = compileCityBlueprintTo3d(sbp, { resolution: 256, isPlayerView: false });
  check(sc.lots.length > 0, `Settlement ${sf} produced 0 lots`);
  for (const lot of sc.lots) {
    const wm = sc.heightfield.sampleWaterMask(lot.wx, lot.wz);
    check(wm !== 1 && wm !== 2, `Settlement ${sf} lot ${lot.id} in water`);
  }
}

// Custom generated city (world-agnostic)
const customBp = generateCustomCityBlueprint({
  name: 'Teststadt',
  originWorld: 'CustomWorld',
  tier: 'medium',
  seed: 42,
  includeWater: true,
  includeWalls: true,
});
const customCompiled = compileCityBlueprintTo3d(customBp, { resolution: 256, isPlayerView: false });
assert.ok(customCompiled.lots.length > 20, 'Custom city should compile dry lots');
assert.ok(customCompiled.heightfield.canalCells > 0 || customCompiled.heightfield.lakeCells > 0, 'Custom city water should carve');

// Codex P2 #5104484566 regression: narrow canal/street crossing lot interior away from center/corners
const makeInteriorCrossBp = (kind) => ({
  ...customBp,
  slug: `reg-${kind}`,
  bounds: { width: 1000, height: 1000, unit: 'cu' },
  water: {
    lakes: [],
    canals: kind === 'canal' ? [{ id: 'c1', width: 5, points: [[460, 510], [540, 510]] }] : [],
  },
  parks: [],
  cliffs: [],
  plazas: [],
  walls: [],
  bridges: [],
  streets: kind === 'street' ? [{ id: 's1', name: 'Narrow', kind: 'lane', width: 3, points: [[460, 510], [540, 510]] }] : [],
  landmarks: [],
  lots: [{ id: 'lot-cross', x: 500, y: 500, w: 40, d: 40, rot: 0, floors: 2, role: 'house', district: 'Test' }],
});
const canalCross = compileCityBlueprintTo3d(makeInteriorCrossBp('canal'), { resolution: 512, isPlayerView: false });
check(canalCross.lots.length === 0, `Expected narrow interior canal to reject 40x40 lot, got ${canalCross.lots.length}`);
const streetCross = compileCityBlueprintTo3d(makeInteriorCrossBp('street'), { resolution: 512, isPlayerView: false });
check(streetCross.lots.length === 0, `Expected narrow interior street to reject 40x40 lot, got ${streetCross.lots.length}`);

console.log(
  `PASS: Dornell 512×512 (lakes=${dornellGm.heightfield.lakeCells}, canals=${dornellGm.heightfield.canalCells}, ` +
    `islands=${dornellGm.heightfield.islandCells}, bridges=${dornellGm.bridges.length}/4, ` +
    `landmarks=${dornellGm.landmarks.length} GM / ${dornellPlayer.landmarks.length} Player, ` +
    `lots=${dornellGm.lots.length}, quays=${dornellGm.quaySegments.length}) + 23 capitals + 2 settlements + custom city.`,
);
