/**
 * MIG-602 (#847): CI quality-gate wiring canary.
 * Asserts merge-gate requiredChecks + migration workflows have no continue-on-error
 * and keep Atlas/GATE/baseline jobs fail-closed with distinct artifact names.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const REQUIRED = [
  'Test Gate',
  'Composition Gate',
  'ECC Merge Gate',
  'Actual RLS regression canary',
  'RPC source regeneration and migration contracts',
  'Browser E2E',
  'Atlas isolated real product journey',
  'PostgreSQL baseline security and persistence',
  'GATE-01 real SQLite policy candidates',
  'GATE-02 and GATE-03 real browser, auth and transport candidates',
];

function parseRequiredChecks(yaml) {
  const lines = yaml.split('\n');
  const out = [];
  let inChecks = false;
  for (const line of lines) {
    if (/^requiredChecks:\s*$/.test(line)) {
      inChecks = true;
      continue;
    }
    if (inChecks) {
      if (/^\S/.test(line) && !/^\s*-/.test(line)) break;
      const item = line.match(/^\s*-\s+(.+?)\s*$/);
      if (item) out.push(item[1].replace(/^["']|["']$/g, ''));
    }
  }
  return out;
}

test('merge-gate.yaml lists host/DB/transport/browser quality gates as required', () => {
  const checks = parseRequiredChecks(read('.qa/merge-gate.yaml'));
  for (const name of REQUIRED) {
    assert.ok(checks.includes(name), `requiredChecks missing: ${name}`);
  }
});

test('migration CI workflows never use continue-on-error', () => {
  for (const rel of [
    '.github/workflows/stack-migration-baseline.yml',
    '.github/workflows/stack-migration-pocs.yml',
    '.github/workflows/verify.yml',
    '.github/workflows/stack-migration-contracts.yml',
  ]) {
    const text = read(rel);
    assert.doesNotMatch(text, /continue-on-error\s*:/, `${rel} must not continue-on-error`);
  }
});

/** Split GHA workflow YAML into top-level job blocks (indent = 2 spaces). */
function artifactJobs(workflowText) {
  return workflowText
    .split(/\n(?=  [a-z0-9-]+:\n)/)
    .filter((block) => /upload-artifact/.test(block));
}

test('baseline workflow owns distinct Atlas / RLS / Postgres jobs with fail-closed artifacts', () => {
  const text = read('.github/workflows/stack-migration-baseline.yml');
  assert.match(text, /name:\s*Atlas isolated real product journey/);
  assert.match(text, /name:\s*Actual RLS regression canary/);
  assert.match(text, /name:\s*PostgreSQL baseline security and persistence/);
  assert.match(text, /npm run product --prefix scripts\/stack-migration-db/);
  assert.match(text, /npm run canary --prefix scripts\/stack-migration-db/);
  const jobs = artifactJobs(text);
  assert.equal(jobs.length, 3, 'baseline workflow must keep three artifact-backed jobs');
  for (const block of jobs) {
    assert.match(block, /if-no-files-found:\s*error/, 'each artifact upload must be fail-closed');
  }
  assert.doesNotMatch(text, /test\.skip/);
});

test('GATE-01/02/03 candidate workflows stay distinct and artifact-backed', () => {
  const text = read('.github/workflows/stack-migration-pocs.yml');
  assert.match(text, /name:\s*GATE-01 real SQLite policy candidates/);
  assert.match(text, /name:\s*GATE-02 and GATE-03 real browser, auth and transport candidates/);
  const jobs = artifactJobs(text);
  assert.equal(jobs.length, 2, 'pocs workflow must keep two artifact-backed jobs');
  for (const block of jobs) {
    assert.match(block, /if-no-files-found:\s*error/, 'each artifact upload must be fail-closed');
  }
});

test('ECC Merge Gate re-runs on isolated candidates and waits for long MIG-602 jobs', () => {
  const text = read('.github/workflows/ecc-merge-gate.yml');
  assert.match(text, /Stack migration isolated candidates/);
  assert.match(text, /ECC_MERGE_GATE_CHECK_WAIT_MS:\s*'1200000'/);
  assert.match(text, /timeout-minutes:\s*28/);
});

test('Test Gate still runs Drizzle host persistence + architecture boundary proofs', () => {
  const text = read('scripts/test-gate.mjs');
  assert.match(text, /checkGate01DrizzleHostPersistence/);
  assert.match(text, /gate-01-drizzle-host-persistence\.self-test\.mjs/);
  assert.match(text, /architecture-boundary-check/);
});

test('verify.yml shards Browser E2E across 8 parallel jobs with Chromium cache, safe docs-only fast-path, and fail-closed aggregator', () => {
  const text = read('.github/workflows/verify.yml');
  const blocks = text.split(/\n(?=  [a-z0-9-]+:\n)/);
  const changesJob = blocks.find((b) => /^  changes:\n/.test(b));
  const shardJob = blocks.find((b) => /^  browser-e2e-shard:\n/.test(b));
  const aggJob = blocks.find((b) => /^  browser-e2e:\n/.test(b));

  assert.ok(changesJob, 'verify.yml must define changes job');
  assert.ok(shardJob, 'verify.yml must define browser-e2e-shard job');
  assert.ok(aggJob, 'verify.yml must define browser-e2e aggregator job');

  assert.match(changesJob, /scripts\/ci-docs-only-check\.mjs/);
  assert.match(changesJob, /docs_only:\s*\$\{\{\s*steps\.detect\.outputs\.docs_only\s*\}\}/);

  assert.match(shardJob, /name:\s*Browser E2E \(\$\{\{ matrix\.shard \}\}\/8\)/);
  assert.match(shardJob, /needs:\s*\[changes\]/);
  assert.match(shardJob, /if:\s*needs\.changes\.outputs\.docs_only\s*!=\s*'true'/);
  assert.match(shardJob, /timeout-minutes:\s*30/);
  assert.match(shardJob, /fail-fast:\s*false/);
  assert.match(shardJob, /shard:\s*\[1,\s*2,\s*3,\s*4,\s*5,\s*6,\s*7,\s*8\]/);
  assert.doesNotMatch(shardJob, /^\s*needs:\s*test-gate\b/m, 'browser-e2e-shard should run in parallel with test-gate');
  assert.match(shardJob, /uses:\s*actions\/cache@v4/);
  assert.match(shardJob, /path:\s*~\/\.cache\/ms-playwright/);
  assert.match(shardJob, /if:\s*steps\.playwright-cache\.outputs\.cache-hit\s*!=\s*'true'/);
  assert.match(shardJob, /run:\s*npx playwright install chromium/);
  assert.match(shardJob, /run:\s*npx playwright install-deps chromium/);
  assert.match(shardJob, /node scripts\/browser-e2e-shard\.mjs --shard=\$\{\{ matrix\.shard \}\}\/8/);
  assert.match(
    shardJob,
    /name:\s*browser-e2e-evidence-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}-shard-\$\{\{ matrix\.shard \}\}/,
  );

  assert.match(aggJob, /^\s*name:\s*Browser E2E\s*$/m);
  assert.match(aggJob, /needs:\s*\[changes,\s*browser-e2e-shard\]/);
  assert.match(aggJob, /if:\s*always\(\)/);
  assert.match(aggJob, /CHANGES_RESULT:\s*\$\{\{\s*needs\.changes\.result\s*\}\}/);
  assert.match(aggJob, /DOCS_ONLY:\s*\$\{\{\s*needs\.changes\.outputs\.docs_only\s*\}\}/);
  assert.match(aggJob, /SHARD_RESULT:\s*\$\{\{\s*needs\.browser-e2e-shard\.result\s*\}\}/);
  assert.match(aggJob, /"\$\{CHANGES_RESULT\}"\s*!=\s*"success"/);
  assert.match(aggJob, /"\$\{DOCS_ONLY\}"\s*=\s*"true"\s*\]\s*&&\s*\[\s*"\$\{SHARD_RESULT\}"\s*=\s*"skipped"/);
  assert.match(aggJob, /"\$\{SHARD_RESULT\}"\s*!=\s*"success"/);
  assert.match(aggJob, /exit 1/);
});

test('ci-docs-only-check fails closed on code, runtime docs, empty diffs, and traversal', async () => {
  const { isDocsOnlyPath, isDocsOnlyChangeSet } = await import('./ci-docs-only-check.mjs');

  assert.equal(isDocsOnlyPath('AGENTS.md'), true);
  assert.equal(isDocsOnlyPath('README.md'), true);
  assert.equal(isDocsOnlyPath('docs/wiki/index.md'), true);
  assert.equal(isDocsOnlyPath('docs/wiki/pitfalls/ci-and-testing.md'), true);
  assert.equal(isDocsOnlyChangeSet(['AGENTS.md', 'docs/wiki/index.md']), true);

  for (const blocked of [
    '',
    'docs/sagatree core rules.md',
    'docs/SagaTree Core Rules.md',
    'docs/licensing/status.json',
    'docs/brand/logo.png',
    'docs/../src/App.tsx',
    '/docs/wiki/index.md',
    'docs\\wiki\\index.md',
    'src/THEME_GUIDE.md',
    'scripts/ci-docs-only-check.mjs',
    '.github/workflows/verify.yml',
    '.qa/merge-gate.yaml',
  ]) {
    assert.equal(isDocsOnlyPath(blocked), false, `must reject ${JSON.stringify(blocked)}`);
  }

  assert.equal(isDocsOnlyChangeSet([]), false);
  assert.equal(isDocsOnlyChangeSet(['AGENTS.md', 'src/App.tsx']), false);
  assert.equal(isDocsOnlyChangeSet(['docs/wiki/index.md', 'docs/sagatree core rules.md']), false);
});

test('browser-e2e-shard partitions specs deterministically with zero drops or duplicates', async () => {
  const { partitionSpecsIntoShards, parseShardSpec, toExactSpecFilter } = await import('./browser-e2e-shard.mjs');
  assert.deepEqual(parseShardSpec('3/8'), { index: 3, total: 8 });
  assert.throws(() => parseShardSpec('0/8'));
  assert.throws(() => parseShardSpec('9/8'));

  // Exact path filter must match absolute paths (no leading `^e2e/`) and not partial filenames.
  const filterRe = new RegExp(toExactSpecFilter('host-negative-authz-parity.spec.ts'));
  assert.ok(filterRe.test('/home/runner/work/repo/e2e/host-negative-authz-parity.spec.ts'));
  assert.ok(filterRe.test('e2e/host-negative-authz-parity.spec.ts'));
  assert.ok(!filterRe.test('/home/runner/work/repo/e2e/other-host-negative-authz-parity.spec.ts'));

  const fileCounts = new Map([
    ['atlas-slice7-quality-gate.spec.ts', 4],
    ['e2e/scm-spatial-containment.spec.ts', 4],
    ['atl3-c01-satellite-view.spec.ts', 3],
    ['e2e/atlas-slice3-terrain-biomes.spec.ts', 2],
    ['host-negative-authz-parity.spec.ts', 1],
    ['brand-new-future.spec.ts', 3],
  ]);
  const shards = partitionSpecsIntoShards(fileCounts, 4);
  assert.equal(shards.length, 4);
  const all = shards.flatMap((s) => s.files);
  assert.equal(all.length, fileCounts.size, 'every spec must appear exactly once');
  assert.equal(new Set(all).size, fileCounts.size, 'no duplicate spec across shards');
  // The 4 heaviest specs must land in 4 distinct shards (including `e2e/`-prefixed paths).
  const heavy = new Set([
    'atlas-slice7-quality-gate.spec.ts',
    'e2e/scm-spatial-containment.spec.ts',
    'atl3-c01-satellite-view.spec.ts',
    'e2e/atlas-slice3-terrain-biomes.spec.ts',
  ]);
  for (const s of shards) {
    const heavyCount = s.files.filter((f) => heavy.has(f)).length;
    assert.equal(heavyCount, 1, `shard ${s.index} must hold exactly one of the 4 heaviest specs`);
  }
});
