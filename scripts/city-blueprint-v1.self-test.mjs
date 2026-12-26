#!/usr/bin/env node
/**
 * CityBlueprintV1 self-test:
 * - Static #94 boundary & determinism checks on src/domains/world/city-blueprint/
 * - Validates all 207 compact JSON presets + 2 indexes (< 8 MB total, 0 data loss)
 * - Verifies Zero-Spoiler gmOnly redaction (blueprints & indexes, non-mutating)
 * - Verifies street-snapping, manual lots/landmarks, custom generation & preset cloning
 *
 * Location: scripts/city-blueprint-v1.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const domainDir = path.join(root, 'src/domains/world/city-blueprint');
const assetsDir = path.join(root, 'public/assets/city-blueprints');
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

function collectJsonFiles(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJsonFiles(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.json')) acc.push(full);
  }
  return acc;
}

console.log('CityBlueprintV1: static boundary & hygiene checks…');
const domainFiles = ['types.ts', 'codec.ts', 'projection.ts', 'auto-layout.ts', 'index.ts'];
for (const fileName of domainFiles) {
  const full = path.join(domainDir, fileName);
  check(existsSync(full), `Missing domain file: ${fileName}`);
  const src = readFileSync(full, 'utf8');
  const loc = src.replace(/\r\n/g, '\n').split('\n').length;
  check(loc < 800, `${fileName} exceeds 800 LOC (${loc})`);
  check(!/\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-nocheck|eslint-disable/.test(src), `${fileName} contains forbidden type escape hatch`);
  check(!/from\s+['"]react(?:-dom)?['"]/.test(src), `${fileName} must not import React`);
  check(!/from\s+['"]three['"]/.test(src), `${fileName} must not import Three.js`);
  check(!/\/infrastructure\/|\/app\/|server\/src/.test(src), `${fileName} violates #94 domain boundary`);
  check(!/\bfetch\s*\(|\bwindow\b|\bdocument\b/.test(src), `${fileName} must not touch DOM or fetch`);
  check(!/Math\.random\s*\(/.test(src), `${fileName} must be deterministic (no Math.random())`);
}

const cb = await import(pathToFileURL(path.join(domainDir, 'index.ts')).href);

console.log('CityBlueprintV1: validating all 207 presets + compact roundtrip (< 8 MB)…');
check(existsSync(path.join(assetsDir, 'PROVENANCE.md')), 'Missing PROVENANCE.md');
const allJsonFiles = collectJsonFiles(assetsDir);
check(allJsonFiles.length === 209, `Expected 209 JSON files, found ${allJsonFiles.length}`);

let totalBytes = 0;
for (const filePath of allJsonFiles) {
  totalBytes += statSync(filePath).size;
}
check(
  totalBytes < MAX_TOTAL_BYTES,
  `Total uncompressed JSON size ${(totalBytes / 1024 / 1024).toFixed(3)} MB must be < 8 MB`,
);

const capIndex = JSON.parse(readFileSync(path.join(assetsDir, 'index.json'), 'utf8'));
const setIndex = JSON.parse(readFileSync(path.join(assetsDir, 'settlements-index.json'), 'utf8'));

check(capIndex.schemaVersion === 'CityBlueprintV1', 'index.json schemaVersion mismatch');
check(capIndex.cities.length === 23, `Expected 23 capitals, got ${capIndex.cities.length}`);
check(setIndex.schemaVersion === 'CityBlueprintV1', 'settlements-index.json schemaVersion mismatch');
check(setIndex.settlements.length === 184, `Expected 184 settlements, got ${setIndex.settlements.length}`);

const medEntries = setIndex.settlements.filter((s) => s.tier === 'medium');
const smlEntries = setIndex.settlements.filter((s) => s.tier === 'small');
check(medEntries.length === 69, `Expected 69 medium settlements, got ${medEntries.length}`);
check(smlEntries.length === 115, `Expected 115 small settlements, got ${smlEntries.length}`);

let totalLots = 0;
let dornellBp = null;

function verifyPreset(relFile, roleKind) {
  const full = path.join(assetsDir, relFile);
  check(existsSync(full), `Missing preset file: ${relFile}`);
  const wire = JSON.parse(readFileSync(full, 'utf8'));
  check(cb.isCityBlueprintWire(wire), `${relFile}: failed isCityBlueprintWire`);
  check(Array.isArray(wire.lotsCompact) && wire.lotTables, `${relFile}: must be compact format`);
  check(wire.lots === undefined, `${relFile}: must not carry redundant lots[] in compact file`);

  const decoded = cb.decodeCityBlueprintCompact(wire);
  const errors = cb.validateCityBlueprintV1(decoded);
  check(errors.length === 0, `${relFile}: validation failed: ${errors.join('; ')}`);

  // Lossless roundtrip check
  const reencoded = cb.encodeCityBlueprintCompact(decoded);
  const redecoded = cb.decodeCityBlueprintCompact(reencoded);
  assert.deepEqual(redecoded.lots, decoded.lots, `${relFile}: roundtrip lots mismatch`);
  assert.deepEqual(redecoded.landmarks, decoded.landmarks, `${relFile}: roundtrip landmarks mismatch`);

  if (roleKind === 'capital') {
    check(decoded.lots.length >= 2400, `${relFile}: capital lots ${decoded.lots.length} < 2400`);
    check(decoded.bounds.width === 2000 && decoded.bounds.height === 2000, `${relFile}: capital bounds must be 2000x2000`);
    check(decoded.landmarks.length === 16, `${relFile}: capital landmarks ${decoded.landmarks.length} !== 16`);
    const gmCount = decoded.landmarks.filter((lm) => lm.gmOnly).length;
    check(gmCount === 3, `${relFile}: capital gmOnly count ${gmCount} !== 3`);
  } else if (roleKind === 'medium') {
    check(decoded.lots.length >= 600, `${relFile}: medium lots ${decoded.lots.length} < 600`);
    check(decoded.bounds.width === 1200 && decoded.bounds.height === 1200, `${relFile}: medium bounds must be 1200x1200`);
  } else {
    check(decoded.lots.length >= 150, `${relFile}: small lots ${decoded.lots.length} < 150`);
    check(decoded.bounds.width === 800 && decoded.bounds.height === 800, `${relFile}: small bounds must be 800x800`);
  }

  totalLots += decoded.lots.length;
  return decoded;
}

for (const c of capIndex.cities) {
  const bp = verifyPreset(c.file, 'capital');
  if (c.slug === '16-dornell') dornellBp = bp;
}
for (const s of setIndex.settlements) {
  verifyPreset(s.file, s.tier);
}
check(dornellBp !== null, '16-dornell capital not found');

console.log('CityBlueprintV1: Zero-Spoiler projection checks…');
const gmView = cb.projectCityBlueprintForViewer(dornellBp, { isPlayerView: false });
const playerView = cb.projectCityBlueprintForViewer(dornellBp, { isPlayerView: true });
const secretLms = dornellBp.landmarks.filter((lm) => lm.gmOnly || lm.role === 'secret');
check(secretLms.length === 3, 'Dornell must have 3 secret landmarks');
check(gmView.landmarks.length === 16, 'GM view must keep all 16 landmarks');
check(playerView.landmarks.length === 13, 'Player view must redact 3 secret landmarks');
check(playerView.landmarks.every((lm) => !lm.gmOnly && lm.role !== 'secret'), 'Player view leaked secret landmark');

const playerJson = JSON.stringify(playerView);
for (const secret of secretLms) {
  check(!playerJson.includes(secret.name), `Player JSON leaked secret name: ${secret.name}`);
  if (secret.note) {
    check(!playerJson.includes(secret.note), `Player JSON leaked secret note for ${secret.id}`);
  }
}
check(dornellBp.landmarks.length === 16, 'projectCityBlueprintForViewer mutated source blueprint');

// Index redaction
const playerCapIdx = cb.projectCityBlueprintIndexForViewer(capIndex, { isPlayerView: true });
const playerSetIdx = cb.projectCityBlueprintSettlementsIndexForViewer(setIndex, { isPlayerView: true });
for (const c of playerCapIdx.cities) {
  check(c.stats.gmOnly === 0, `Capital index leaked gmOnly count for ${c.slug}`);
  check(c.stats.landmarks === 13, `Capital index should report 13 public landmarks for ${c.slug}`);
  for (const s of c.settlements ?? []) {
    check(s.stats.gmOnly === 0, `Nested settlement leaked gmOnly count for ${s.slug}`);
  }
}
for (const s of playerSetIdx.settlements) {
  check(s.stats.gmOnly === 0, `Settlement index leaked gmOnly count for ${s.slug}`);
}
check(capIndex.cities[0].stats.gmOnly === 3, 'projectCityBlueprintIndexForViewer mutated source index');

console.log('CityBlueprintV1: street-snap, manual edits & codec overflow safety…');
const syntheticBp = cb.generateCustomCityBlueprint({
  name: 'Sternenwacht',
  originWorld: 'Aethelgard',
  realm: 'Nordmark',
  sizeTier: 'medium',
  seed: 42,
  hasWater: true,
  hasWalls: true,
  includeSecretPin: true,
});
const synthErrors = cb.validateCityBlueprintV1(syntheticBp);
check(synthErrors.length === 0, `generateCustomCityBlueprint invalid: ${synthErrors.join('; ')}`);
check(syntheticBp.originWorld === 'Aethelgard', 'Custom blueprint must keep originWorld');
check(
  syntheticBp.lots.every((lot) => lot.floors >= 1 && lot.w > 0 && lot.d > 0),
  'Generated lots must all have positive floors, width, and depth',
);

const syntheticBp2 = cb.generateCustomCityBlueprint({
  name: 'Sternenwacht',
  originWorld: 'Aethelgard',
  realm: 'Nordmark',
  sizeTier: 'medium',
  seed: 42,
  hasWater: true,
  hasWalls: true,
  includeSecretPin: true,
});
assert.deepEqual(syntheticBp2, syntheticBp, 'generateCustomCityBlueprint must be deterministic');

// Street snap on horizontal street (y=600)
const snapH = cb.snapBuildingToNearestStreet(syntheticBp, 320, 602, { buildingDepth: 12 });
check(snapH.streetId === 'st-main-ew', `Expected snap to st-main-ew, got ${snapH.streetId}`);
check(Math.abs(snapH.angleDeg) < 0.2, `Expected horizontal angle ~0 deg, got ${snapH.angleDeg}`);
check(snapH.snappedY > 602, `Expected curb push away from street centerline, got ${snapH.snappedY}`);

// Street snap on Dornell
const dornellSnap = cb.snapBuildingToNearestStreet(dornellBp, 1000, 1000);
check(dornellSnap.streetId !== null && Number.isFinite(dornellSnap.angleDeg), 'Dornell street snap failed');
check(dornellSnap.district.length > 0, 'Dornell snap must resolve district');

// Manual lot & landmark + compact roundtrip + gmOnly redaction
const lotRes = cb.addManualLot(syntheticBp, {
  x: 320.25,
  y: 604.75,
  role: 'market',
  gmOnly: true,
  name: 'Verborgenes Kontor',
  note: 'Nur SL',
  snapPosition: false,
});
check(lotRes.lot.id.startsWith('man-lot-'), 'Manual lot ID prefix mismatch');
check(lotRes.lot.manual === true && lotRes.lot.gmOnly === true, 'Manual lot flags missing');

const lmRes = cb.addManualLandmark(lotRes.blueprint, {
  x: 500,
  y: 500,
  name: 'Geheime Krypta',
  gmOnly: true,
  note: 'Unter dem Marktplatz',
});
check(lmRes.landmark.id.startsWith('man-lm-'), 'Manual landmark ID prefix mismatch');
check(lmRes.landmark.manual === true && lmRes.landmark.gmOnly === true, 'Manual landmark flags missing');

const roundtrippedManual = cb.decodeCityBlueprintCompact(cb.encodeCityBlueprintCompact(lmRes.blueprint));
const rtLot = roundtrippedManual.lots.find((l) => l.id === lotRes.lot.id);
assert.deepEqual(rtLot, lotRes.lot, 'Manual lot with 2-decimal coords & gmOnly lost data on roundtrip');
const redactedManual = cb.projectCityBlueprintForViewer(roundtrippedManual, { isPlayerView: true });
check(!redactedManual.lots.some((l) => l.id === lotRes.lot.id), 'Player view leaked manual gmOnly lot');
check(!redactedManual.landmarks.some((lm) => lm.id === lmRes.landmark.id), 'Player view leaked manual gmOnly landmark');

// Preset cloning (non-mutating)
const cloned = cb.cloneCityBlueprintAsPreset(dornellBp, {
  id: 'cb-custom-clone',
  slug: 'custom-clone',
  name: 'Neu-Dornell',
  originWorld: 'Valkyra',
  realm: 'Eisenküste',
});
check(cloned.originWorld === 'Valkyra' && cloned.name === 'Neu-Dornell', 'Clone overrides failed');
check(cloned.lots.length === dornellBp.lots.length, 'Clone lost lots');
check(dornellBp.originWorld !== 'Valkyra', 'cloneCityBlueprintAsPreset mutated template');

// Compact codec handles synthetic non-standard IDs & high floors losslessly
const overflowBp = {
  ...syntheticBp,
  lots: [
    ...Array.from({ length: 10 }, (_, idx) => ({
      id: `custom-id-${idx}`,
      x: 10.123,
      y: 20.456,
      w: 12,
      d: 10,
      rot: 33.33,
      role: `role-${idx}`,
      styleZone: `style-${idx}`,
      district: `dist-${idx}`,
      glb: `glb-${idx}`,
      floors: 40,
      manual: true,
    })),
  ],
};
const overflowRt = cb.decodeCityBlueprintCompact(cb.encodeCityBlueprintCompact(overflowBp));
assert.deepEqual(overflowRt.lots, overflowBp.lots, 'Overflow lot tables/floors must roundtrip losslessly');

console.log(
  `CityBlueprintV1 self-test PASSED: 23 capitals + 184 settlements (209 files, ${totalLots} lots, ` +
    `${(totalBytes / 1024 / 1024).toFixed(3)} MB compact), Zero-Spoiler, street-snap & custom gen verified.`,
);
