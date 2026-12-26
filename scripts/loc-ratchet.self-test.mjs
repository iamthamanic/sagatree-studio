#!/usr/bin/env node
/**
 * loc-ratchet.self-test — Negative & positive verification for the 800-LOC ratchet gate.
 * Location: scripts/loc-ratchet.self-test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkLocRatchet, MAX_NEW_PRODUCT_FILE_LOC } from './loc-ratchet-check.mjs';

function makeLines(count) {
  return `${Array.from({ length: count }, (_, i) => `export const v${i} = ${i};`).join('\n')}\n`;
}

function writeRel(rootDir, relPath, content) {
  const full = join(rootDir, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

const work = mkdtempSync(join(tmpdir(), 'sagatree-loc-ratchet-'));
try {
  // 1) Missing baseline fails closed
  const missing = checkLocRatchet(work, join(work, '.qa/loc-ratchet.json'));
  assert.equal(missing.violations.length, 1);
  assert.equal(missing.violations[0].scope, 'loc-ratchet');
  assert.match(missing.violations[0].rule, /missing/);

  // 2) Valid baseline + allowed files (<= 800, excluded locales/tests, shrinking pinned file)
  const ratchetPath = join(work, '.qa/loc-ratchet.json');
  writeRel(
    work,
    '.qa/loc-ratchet.json',
    JSON.stringify({
      schemaVersion: 1,
      maxNewFileLoc: MAX_NEW_PRODUCT_FILE_LOC,
      files: {
        'src/legacy-pinned.ts': 900,
        'server/src/legacy-server.ts': 950,
      },
    }),
  );
  writeRel(work, 'src/ok-800.ts', makeLines(800));
  writeRel(work, 'src/legacy-pinned.ts', makeLines(880)); // shrank -> OK
  writeRel(work, 'server/src/legacy-server.ts', makeLines(950)); // unchanged -> OK
  writeRel(work, 'src/lib/i18n/locales/de.ts', makeLines(1200)); // excluded -> OK
  writeRel(work, 'src/__tests__/big.ts', makeLines(950)); // excluded -> OK
  writeRel(work, 'src/example.test.ts', makeLines(950)); // excluded -> OK
  writeRel(work, 'server/src/example.spec.ts', makeLines(950)); // excluded -> OK

  const passResult = checkLocRatchet(work, ratchetPath);
  assert.equal(passResult.violations.length, 0, `expected pass, got ${JSON.stringify(passResult.violations)}`);
  assert.equal(passResult.counts.over800, 2);

  // 3) Negative: new unpinned src/ file at 801 LOC fails
  writeRel(work, 'src/new-too-big.ts', makeLines(801));
  const failNewSrc = checkLocRatchet(work, ratchetPath);
  assert.equal(failNewSrc.violations.length, 1);
  assert.equal(failNewSrc.violations[0].scope, 'loc-ratchet');
  assert.equal(failNewSrc.violations[0].file, 'src/new-too-big.ts');
  assert.match(failNewSrc.violations[0].rule, /801 LOC exceeds 800 LOC/);
  rmSync(join(work, 'src/new-too-big.ts'));

  // 4) Negative: new unpinned server/src/ file at 801 LOC fails
  writeRel(work, 'server/src/new-too-big.ts', makeLines(801));
  const failNewServer = checkLocRatchet(work, ratchetPath);
  assert.equal(failNewServer.violations.length, 1);
  assert.equal(failNewServer.violations[0].scope, 'loc-ratchet');
  assert.equal(failNewServer.violations[0].file, 'server/src/new-too-big.ts');
  rmSync(join(work, 'server/src/new-too-big.ts'));

  // 5) Negative: pinned file growing by 1 LOC fails
  writeRel(work, 'src/legacy-pinned.ts', makeLines(901));
  const failGrown = checkLocRatchet(work, ratchetPath);
  assert.equal(failGrown.violations.length, 1);
  assert.equal(failGrown.violations[0].scope, 'loc-ratchet');
  assert.equal(failGrown.violations[0].file, 'src/legacy-pinned.ts');
  assert.match(failGrown.violations[0].rule, /grew above loc-ratchet baseline of 900 LOC/);

  // 6) Negative: non-i18n locales/ dir cannot bypass the 800-LOC gate
  writeRel(work, 'src/app/feature/locales/giant.mts', makeLines(805));
  const failNonI18nLocales = checkLocRatchet(work, ratchetPath);
  assert.equal(failNonI18nLocales.violations.some((v) => v.file === 'src/app/feature/locales/giant.mts'), true);
  rmSync(join(work, 'src/app/feature/locales/giant.mts'));

  // 7) Negative: stale pin (file shrunk <= 800 LOC) fails until pruned
  writeRel(work, 'src/legacy-pinned.ts', makeLines(790));
  const failStale = checkLocRatchet(work, ratchetPath);
  assert.equal(failStale.violations.some((v) => v.file === 'src/legacy-pinned.ts' && /stale loc-ratchet/.test(v.rule)), true);

  // 8) Negative: malformed ratchet entry (<= 800) fails closed
  writeRel(
    work,
    '.qa/loc-ratchet.json',
    JSON.stringify({
      schemaVersion: 1,
      maxNewFileLoc: MAX_NEW_PRODUCT_FILE_LOC,
      files: { 'src/ok-800.ts': 750 },
    }),
  );
  const failMalformed = checkLocRatchet(work, ratchetPath);
  assert.equal(failMalformed.violations.length, 1);
  assert.match(failMalformed.violations[0].rule, /invalid loc-ratchet entry/);

  console.log('loc-ratchet.self-test: PASS (8/8 negative & positive checks)');
} finally {
  rmSync(work, { recursive: true, force: true });
}
