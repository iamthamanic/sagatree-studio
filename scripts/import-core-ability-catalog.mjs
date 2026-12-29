#!/usr/bin/env node
/**
 * Reproducible Core ability catalog v0.1 importer CLI (HB-02).
 * Location: scripts/import-core-ability-catalog.mjs
 *
 * Usage:
 *   node --experimental-strip-types scripts/import-core-ability-catalog.mjs
 *   node --experimental-strip-types scripts/import-core-ability-catalog.mjs --check
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const root = resolve(process.cwd());
const sourcePath = join(root, 'src/domains/homebrew/catalog/sagatree-core-abilities-v0.1.source.json');
const outputPath = join(root, 'src/domains/homebrew/catalog/sagatree-core-catalog-v0.1.generated.ts');

const importerUrl = pathToFileURL(
  join(root, 'src/domains/homebrew/catalog/core-catalog-importer.ts'),
).href;
const { CORE_CATALOG_V01_SOURCE_META, importCoreAbilityCatalogV01 } = await import(importerUrl);

const rawJson = JSON.parse(readFileSync(sourcePath, 'utf8'));
const imported = importCoreAbilityCatalogV01(rawJson, CORE_CATALOG_V01_SOURCE_META);

const c = imported.coverage;
const failures = [];
if (c.mechanicsImported !== 150) failures.push(`Expected 150 mechanics, got ${c.mechanicsImported}`);
if (c.variantsImported !== 450) failures.push(`Expected 450 variants, got ${c.variantsImported}`);
if (c.pathsExpected !== 75) failures.push(`Expected 75 paths, got ${c.pathsExpected}`);
if (c.pathsValid !== 75) failures.push(`Expected 75 valid paths, got ${c.pathsValid} (issues: ${c.pathIssues.length})`);
if (c.fixedCoreCount !== 5) failures.push(`Expected 5 fixed core abilities, got ${c.fixedCoreCount}`);
if (c.fixedCoreDuplicates !== 0) failures.push(`Found ${c.fixedCoreDuplicates} duplicate fixed core abilities`);
if (c.supportCounts.unsupported !== 0) failures.push(`Found ${c.supportCounts.unsupported} unsupported entries`);

if (failures.length > 0) {
  console.error('Core catalog import FAILED:');
  for (const line of failures) console.error(`  - ${line}`);
  if (c.pathIssues.length > 0) {
    console.error('Sample path issues:', JSON.stringify(c.pathIssues.slice(0, 5), null, 2));
  }
  process.exit(1);
}

// One line per record keeps the generated catalog diffable per mechanic/path and under the 800-LOC gate.
const entryLines = imported.entries.map((entry) => `  ${JSON.stringify(entry)},`).join('\n');
const pathLines = imported.paths.map((path) => `  ${JSON.stringify(path)},`).join('\n');
const fixedLines = imported.fixedCoreAbilities.map((item) => `  ${JSON.stringify(item)},`).join('\n');

const header = `/**
 * GENERATED FILE — Do not edit manually.
 * Source: ${CORE_CATALOG_V01_SOURCE_META.sourceRepo}/${CORE_CATALOG_V01_SOURCE_META.sourcePath}
 * Commit: ${CORE_CATALOG_V01_SOURCE_META.sourceCommitSha}
 * Blob:   ${CORE_CATALOG_V01_SOURCE_META.sourceBlobSha}
 * Regenerate via: node --experimental-strip-types scripts/import-core-ability-catalog.mjs
 */
import type { ImportedCoreCatalog } from '../types.ts';

export const SAGATREE_CORE_CATALOG_V01: ImportedCoreCatalog = {
  schemaVersion: ${JSON.stringify(imported.schemaVersion)},
  status: ${JSON.stringify(imported.status)},
  sourceRepo: ${JSON.stringify(imported.sourceRepo)},
  sourcePath: ${JSON.stringify(imported.sourcePath)},
  sourceCommitSha: ${JSON.stringify(imported.sourceCommitSha)},
  sourceBlobSha: ${JSON.stringify(imported.sourceBlobSha)},
  fixedCoreAbilities: [
${fixedLines}
  ],
  entries: [
${entryLines}
  ],
  paths: [
${pathLines}
  ],
  coverage: ${JSON.stringify(imported.coverage)},
};
`;

if (process.argv.includes('--check')) {
  if (!existsSync(outputPath)) {
    console.error(`Missing generated catalog file: ${outputPath}`);
    process.exit(1);
  }
  const existing = readFileSync(outputPath, 'utf8');
  if (existing !== header) {
    console.error('Generated catalog is out of date. Run scripts/import-core-ability-catalog.mjs');
    process.exit(1);
  }
  console.log(
    `Core catalog v0.1 check PASS: ${c.mechanicsImported}/150 mechanics, ${c.variantsImported}/450 variants, ${c.pathsValid}/75 valid paths, ${c.fixedCoreCount} fixed core (0 duplicates), auto=${c.supportCounts.auto}, gm_decision=${c.supportCounts.gmDecision}, unsupported=${c.supportCounts.unsupported}.`,
  );
  process.exit(0);
}

writeFileSync(outputPath, header, 'utf8');
console.log(
  `Core catalog v0.1 imported: ${c.mechanicsImported}/150 mechanics, ${c.variantsImported}/450 variants, ${c.pathsValid}/75 valid paths, ${c.fixedCoreCount} fixed core (0 duplicates), auto=${c.supportCounts.auto}, gm_decision=${c.supportCounts.gmDecision}, unsupported=${c.supportCounts.unsupported}.`,
);
