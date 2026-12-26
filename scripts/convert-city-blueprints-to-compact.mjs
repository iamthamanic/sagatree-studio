#!/usr/bin/env node
/**
 * Converts all 207 approved CityBlueprintV1 prototype JSON files into lossless
 * compact `lotsCompact` format under `public/assets/city-blueprints/`.
 *
 * Usage:
 *   node --experimental-strip-types scripts/convert-city-blueprints-to-compact.mjs [--src <dir>] [--out <dir>]
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const DEFAULT_SRC =
  '/Users/halteverbotsocialmacpro/.gemini/antigravity/brain/c014bff3-c177-49c7-b3e8-08de1e4bb9e9/scratch/city-blueprint-proto';
const DEFAULT_OUT = 'public/assets/city-blueprints';
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname);
const srcDir = path.resolve(parseArg('--src', DEFAULT_SRC));
const outDir = path.resolve(repoRoot, parseArg('--out', DEFAULT_OUT));

const {
  encodeCityBlueprintCompact,
  decodeCityBlueprintCompact,
  validateCityBlueprintV1,
} = await import(pathToFileURL(path.join(repoRoot, 'src/domains/world/city-blueprint/index.ts')).href);

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function writeMinifiedJson(filePath, data) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const text = JSON.stringify(data);
  writeFileSync(filePath, text, 'utf8');
  return Buffer.byteLength(text, 'utf8');
}

function roundKb(bytes) {
  return Math.round((bytes / 1024) * 10) / 10;
}

function assertLosslessRoundtrip(label, original, decoded) {
  const errors = validateCityBlueprintV1(decoded);
  if (errors.length > 0) {
    throw new Error(`Validation failed for ${label}: ${errors.join('; ')}`);
  }
  assert.equal(decoded.schemaVersion, original.schemaVersion, `${label}: schemaVersion mismatch`);
  assert.equal(decoded.id, original.id, `${label}: id mismatch`);
  assert.equal(decoded.slug, original.slug, `${label}: slug mismatch`);
  assert.deepEqual(decoded.bounds, original.bounds, `${label}: bounds mismatch`);
  assert.equal(decoded.streets.length, original.streets.length, `${label}: streets length mismatch`);
  assert.equal(decoded.water.lakes.length, original.water.lakes.length, `${label}: lakes length mismatch`);
  assert.equal(decoded.water.canals.length, original.water.canals.length, `${label}: canals length mismatch`);
  assert.equal(decoded.landmarks.length, original.landmarks.length, `${label}: landmarks length mismatch`);
  assert.deepEqual(decoded.landmarks, original.landmarks, `${label}: landmarks content mismatch`);
  assert.equal(decoded.lots.length, original.lots.length, `${label}: lots length mismatch`);
  for (let i = 0; i < original.lots.length; i += 1) {
    assert.deepEqual(decoded.lots[i], original.lots[i], `${label}: lots[${i}] mismatch`);
  }
}

function main() {
  const capIndexSrc = readJson(path.join(srcDir, 'cities/index.json'));
  const setIndexSrc = readJson(path.join(srcDir, 'cities/settlements-index.json'));

  const capitalsDir = path.join(outDir, 'capitals');
  const settlementsDir = path.join(outDir, 'settlements');
  rmSync(capitalsDir, { recursive: true, force: true });
  rmSync(settlementsDir, { recursive: true, force: true });
  mkdirSync(capitalsDir, { recursive: true });
  mkdirSync(settlementsDir, { recursive: true });

  let totalBytes = 0;
  let totalLots = 0;
  let rawBytes = 0;
  const settlementSizeMap = new Map();
  const convertedSettlements = [];

  for (const s of setIndexSrc.settlements) {
    const srcFile = path.resolve(srcDir, s.file);
    const rawText = readFileSync(srcFile, 'utf8');
    rawBytes += Buffer.byteLength(rawText, 'utf8');
    const original = JSON.parse(rawText);
    const origErrors = validateCityBlueprintV1(original);
    if (origErrors.length > 0) {
      throw new Error(`Source invalid for settlement ${s.slug}: ${origErrors.join('; ')}`);
    }

    const compact = encodeCityBlueprintCompact(original);
    const decoded = decodeCityBlueprintCompact(compact);
    assertLosslessRoundtrip(`settlement/${s.realmSlug}/${s.slug}`, original, decoded);

    const relOut = `settlements/${s.realmSlug}/${s.slug}.json`;
    const bytes = writeMinifiedJson(path.join(outDir, relOut), compact);
    totalBytes += bytes;
    totalLots += original.lots.length;
    settlementSizeMap.set(`${s.realmSlug}/${s.slug}`, { file: relOut, sizeKb: roundKb(bytes) });
    convertedSettlements.push({
      ...s,
      file: relOut,
    });
  }

  const convertedCapitals = [];
  for (const c of capIndexSrc.cities) {
    const srcFile = path.resolve(srcDir, c.file);
    const rawText = readFileSync(srcFile, 'utf8');
    rawBytes += Buffer.byteLength(rawText, 'utf8');
    const original = JSON.parse(rawText);
    const origErrors = validateCityBlueprintV1(original);
    if (origErrors.length > 0) {
      throw new Error(`Source invalid for capital ${c.slug}: ${origErrors.join('; ')}`);
    }

    const compact = encodeCityBlueprintCompact(original);
    const decoded = decodeCityBlueprintCompact(compact);
    assertLosslessRoundtrip(`capital/${c.slug}`, original, decoded);

    const relOut = `capitals/${c.slug}.json`;
    const bytes = writeMinifiedJson(path.join(outDir, relOut), compact);
    totalBytes += bytes;
    totalLots += original.lots.length;

    const updatedSettlements = Array.isArray(c.settlements)
      ? c.settlements.map((s) => {
          const entry = settlementSizeMap.get(`${s.realmSlug}/${s.slug}`);
          return {
            ...s,
            file: entry ? entry.file : `settlements/${s.realmSlug}/${s.slug}.json`,
          };
        })
      : undefined;

    convertedCapitals.push({
      ...c,
      file: relOut,
      sizeKb: roundKb(bytes),
      ...(updatedSettlements ? { settlements: updatedSettlements } : {}),
    });
  }

  const outCapIndex = {
    ...capIndexSrc,
    cities: convertedCapitals,
  };
  const outSetIndex = {
    ...setIndexSrc,
    settlements: convertedSettlements,
  };

  totalBytes += writeMinifiedJson(path.join(outDir, 'index.json'), outCapIndex);
  totalBytes += writeMinifiedJson(path.join(outDir, 'settlements-index.json'), outSetIndex);

  const totalFiles = convertedCapitals.length + convertedSettlements.length + 2;
  const rawMb = (rawBytes / (1024 * 1024)).toFixed(2);
  const compactMb = (totalBytes / (1024 * 1024)).toFixed(3);
  console.log(
    `Converted ${convertedCapitals.length} capitals + ${convertedSettlements.length} settlements ` +
      `(${totalFiles} JSON files, ${totalLots} lots): ${rawMb} MB raw -> ${compactMb} MB compact (0 data loss).`,
  );

  if (totalBytes >= MAX_TOTAL_BYTES) {
    throw new Error(
      `Compact output ${totalBytes} bytes (${compactMb} MB) exceeds 8 MB limit (${MAX_TOTAL_BYTES} bytes).`,
    );
  }
}

main();
