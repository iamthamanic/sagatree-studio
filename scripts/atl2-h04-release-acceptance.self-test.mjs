#!/usr/bin/env node
/**
 * ATL2-H04 [GATE H] — Atlas V2 Release Acceptance self-test (#1237).
 * Location: scripts/atl2-h04-release-acceptance.self-test.mjs
 *
 * Offline deterministic guard verifying:
 *  1. Release acceptance docs & strict Zod-validated JSON report exist and agree on SHA, verdict,
 *     stack table, residual severities/counts, and R05 retirement separation.
 *  2. Base `main` SHA and all shipped stack SHAs are verified git ancestors of `baseMainSha`
 *     (and `baseMainSha` is an ancestor of `HEAD`).
 *  3. Strict Zod-validated browser screenshot manifest lists >= 5 unique PNG captures stamped
 *     with `shortSha`, no unlisted PNGs, safe basenames, valid PNG magic/dimensions, matching byte
 *     sizes and unique SHA-256 digests, covering desktop/tablet/phone.
 *  4. Governance & non-deletion boundaries stay intact (ATLAS_PRODUCT_3D_TARGET, test-gate wiring,
 *     zero forbidden wording including manifest.json, zero type escape hatches / banned icons).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { z } from 'zod';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const ACCEPTANCE_REL = '.qa/acceptance/atl2-h04.md';
const REPORT_MD_REL = '.qa/runs/atl2-h04-release-acceptance.md';
const REPORT_JSON_REL = '.qa/runs/atl2-h04-release-acceptance.json';
const EVIDENCE_DIR_REL = '.qa/evidence/atl2-h04-release-acceptance';
const MANIFEST_REL = `${EVIDENCE_DIR_REL}/manifest.json`;

const SeveritySchema = z.enum(['Critical', 'High', 'Medium', 'Low', 'Info']);

const H04ReportSchema = z
  .object({
    format: z.literal('atl2-h04-release-acceptance-v1'),
    gate: z.literal('atl2-h04'),
    issue: z.literal(1237),
    epic: z.literal(1196),
    slug: z.literal('atl2-h04'),
    baseMainSha: z.string().regex(/^[0-9a-f]{40}$/),
    shortSha: z.string().regex(/^[0-9a-f]{10}$/),
    verifiedAt: z.string().min(10),
    verdict: z.enum(['READY', 'BLOCKED']),
    releaseScope: z.string().min(10),
    retirementStatus: z.literal('RETIREMENT_READY_PENDING_R05_1270'),
    productTargetLock: z.literal('custom-webgl-prototype-runtime'),
    measurementClass: z.string().includes('software-rendering'),
    evidenceManifest: z.literal(MANIFEST_REL),
    stack: z
      .array(
        z
          .object({
            id: z.string().min(1),
            issue: z.number().int().positive(),
            pr: z.number().int().positive(),
            sha: z.string().regex(/^[0-9a-f]{7,40}$/),
            state: z.enum(['OPEN', 'CLOSED']),
          })
          .strict(),
      )
      .min(1),
    gates: z.record(z.string(), z.unknown()),
    renderPathsByPreset: z
      .object({
        high: z.object({ hostComponent: z.string().min(1), engine: z.string().min(1) }).strict(),
        balanced: z.object({ hostComponent: z.string().min(1), engine: z.string().min(1) }).strict(),
        lite: z.object({ hostComponent: z.string().min(1), engine: z.string().min(1) }).strict(),
        mountErrorFallback: z.object({ hostComponent: z.string().min(1), engine: z.string().min(1) }).strict(),
      })
      .strict(),
    residualCounts: z
      .object({
        Critical: z.literal(0),
        High: z.number().int().nonnegative(),
        Medium: z.number().int().nonnegative(),
        Low: z.number().int().nonnegative(),
        Info: z.number().int().nonnegative(),
      })
      .strict(),
    residuals: z
      .array(
        z
          .object({
            id: z.string().min(1),
            severity: SeveritySchema,
            area: z.string().min(1),
            summary: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const EvidenceManifestSchema = z
  .object({
    format: z.literal('atl2-h04-release-acceptance-evidence-v1'),
    issue: z.literal(1237),
    slug: z.literal('atl2-h04'),
    baseMainSha: z.string().regex(/^[0-9a-f]{40}$/),
    shortSha: z.string().regex(/^[0-9a-f]{10}$/),
    capturedAt: z.string().min(10),
    sourceSpec: z.string().min(1),
    measurementClass: z.string().includes('software-rendering'),
    captures: z
      .array(
        z
          .object({
            file: z.string().regex(/^[a-zA-Z0-9._-]+\.png$/),
            bytes: z.number().int().positive(),
            width: z.number().int().positive(),
            height: z.number().int().positive(),
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
          })
          .strict(),
      )
      .min(5),
  })
  .strict();

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngSize(buf) {
  assert.ok(buf.length >= 24 && buf.subarray(0, 8).equals(PNG_MAGIC), 'invalid PNG magic header');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function parseReport() {
  const parsed = H04ReportSchema.safeParse(JSON.parse(read(REPORT_JSON_REL)));
  assert.equal(parsed.success, true, parsed.success ? '' : `Invalid H04 report JSON: ${parsed.error.message}`);
  return parsed.data;
}

function parseManifest() {
  const parsed = EvidenceManifestSchema.safeParse(JSON.parse(read(MANIFEST_REL)));
  assert.equal(parsed.success, true, parsed.success ? '' : `Invalid H04 manifest JSON: ${parsed.error.message}`);
  return parsed.data;
}

test('1) H04 acceptance doc, markdown report, and strict Zod-validated JSON report agree', () => {
  for (const rel of [ACCEPTANCE_REL, REPORT_MD_REL, REPORT_JSON_REL, MANIFEST_REL]) {
    assert.equal(existsSync(join(root, rel)), true, `required H04 artifact missing: ${rel}`);
  }
  const acceptance = read(ACCEPTANCE_REL);
  const reportMd = read(REPORT_MD_REL);
  const report = parseReport();

  assert.equal(report.verdict, 'READY', 'H04 baseline release verdict must be READY');
  assert.equal(report.baseMainSha.startsWith(report.shortSha), true, 'shortSha matches baseMainSha prefix');
  assert.ok(acceptance.includes(report.baseMainSha), 'acceptance cites baseMainSha');
  assert.ok(acceptance.includes(report.shortSha), 'acceptance cites shortSha');
  assert.ok(acceptance.includes(report.verdict), 'acceptance cites verdict');
  assert.ok(acceptance.includes('RETIREMENT_READY_PENDING_R05_1270'), 'acceptance separates R05 retirement');
  assert.ok(reportMd.includes(report.baseMainSha), 'report MD cites baseMainSha');
  assert.ok(reportMd.includes(report.shortSha), 'report MD cites shortSha');
  assert.ok(reportMd.includes(report.verdict), 'report MD cites verdict');

  const reportMdRows = reportMd.split('\n').filter((line) => line.trim().startsWith('|'));
  for (const entry of report.stack) {
    assert.ok(
      reportMdRows.some(
        (row) =>
          row.includes(entry.id) &&
          row.includes(`#${entry.issue}`) &&
          row.includes(`#${entry.pr}`) &&
          row.includes(entry.sha) &&
          row.includes(`\`${entry.state}\``),
      ),
      `report MD stack table row matches ${entry.id} (#${entry.issue}, PR #${entry.pr}, ${entry.sha}, ${entry.state})`,
    );
  }

  const computedCounts = { Critical: 0, High: 0, Medium: 0, Low: 0, Info: 0 };
  const ids = new Set();
  for (const r of report.residuals) {
    assert.ok(!ids.has(r.id), `duplicate residual id: ${r.id}`);
    ids.add(r.id);
    computedCounts[r.severity] += 1;
    assert.ok(
      reportMd.includes(`\`${r.id}\` | **${r.severity}**`),
      `report MD residual row matches ${r.id} severity ${r.severity}`,
    );
  }
  assert.deepEqual(report.residualCounts, computedCounts, 'residualCounts matches residuals array');
  assert.ok(acceptance.includes(`**Critical:** ${computedCounts.Critical}`), 'acceptance Critical count matches');
  assert.ok(acceptance.includes(`**High (${computedCounts.High}`), 'acceptance High count matches');
  assert.ok(acceptance.includes(`**Medium (${computedCounts.Medium}`), 'acceptance Medium count matches');
  assert.ok(acceptance.includes(`**Low (${computedCounts.Low}`), 'acceptance Low count matches');
  assert.ok(acceptance.includes(`**Info (${computedCounts.Info}`), 'acceptance Info count matches');
});

export function verifyStackAncestry(report, opts = {}) {
  const cwd = opts.cwd ?? root;
  const head = opts.head ?? 'HEAD';
  const hasGit = opts.hasGit ?? existsSync(join(cwd, '.git'));
  if (!hasGit) {
    return { skipped: true, reason: 'no .git metadata in checkout' };
  }

  const checkShallow =
    opts.isShallow ??
    (() =>
      execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim() === 'true');
  if (!opts.isAncestor && checkShallow()) {
    return { skipped: true, reason: 'shallow git checkout lacks full ancestry history' };
  }

  const isAncestor =
    opts.isAncestor ??
    ((ancestor, descendant) => {
      try {
        execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], {
          cwd,
          stdio: 'ignore',
        });
        return true;
      } catch {
        return false;
      }
    });

  assert.equal(
    isAncestor(report.baseMainSha, head),
    true,
    `baseMainSha ${report.baseMainSha} must be an ancestor of ${head}`,
  );
  for (const entry of report.stack) {
    assert.equal(
      isAncestor(entry.sha, report.baseMainSha),
      true,
      `${entry.id} (#${entry.issue}) SHA ${entry.sha} must be an ancestor of baseMainSha`,
    );
  }
  return { skipped: false };
}

test('2) baseMainSha is ancestor of HEAD and all shipped stack commits are ancestors of baseMainSha', (t) => {
  const report = parseReport();

  // Deterministic offline contract checks with injected stubs (no checkout state required).
  const allowed = new Set([
    `${report.baseMainSha}->STUB_HEAD`,
    ...report.stack.map((entry) => `${entry.sha}->${report.baseMainSha}`),
  ]);
  const stubPass = verifyStackAncestry(report, {
    hasGit: true,
    head: 'STUB_HEAD',
    isAncestor: (a, b) => allowed.has(`${a}->${b}`),
  });
  assert.equal(stubPass.skipped, false, 'stub ancestry graph passes');
  assert.equal(
    verifyStackAncestry(report, { hasGit: false }).skipped,
    true,
    'missing .git skips explicitly',
  );
  assert.equal(
    verifyStackAncestry(report, { hasGit: true, isShallow: () => true }).skipped,
    true,
    'shallow git checkout skips explicitly',
  );
  assert.throws(
    () =>
      verifyStackAncestry(report, {
        hasGit: true,
        isShallow: () => {
          throw new Error('git unavailable');
        },
      }),
    /git unavailable/,
  );
  assert.throws(
    () =>
      verifyStackAncestry(report, {
        hasGit: true,
        head: 'STUB_HEAD',
        isAncestor: () => false,
      }),
    /must be an ancestor of STUB_HEAD/,
  );

  // Full checkout verification (skips explicitly only when .git is absent or shallow).
  const live = verifyStackAncestry(report);
  if (live.skipped) {
    t.skip(live.reason);
  }
});

test('3) SHA-stamped browser screenshot manifest is unique, complete, valid PNG, and checksum-verified', () => {
  const report = parseReport();
  const manifest = parseManifest();

  assert.equal(manifest.baseMainSha, report.baseMainSha);
  assert.equal(manifest.shortSha, report.shortSha);
  assert.equal(manifest.baseMainSha.startsWith(manifest.shortSha), true);

  const dir = join(root, EVIDENCE_DIR_REL);
  const diskPngs = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
  const manifestFiles = manifest.captures.map((c) => c.file).sort();
  assert.deepEqual(diskPngs, manifestFiles, 'no unlisted or missing PNGs in evidence directory');

  const seenFiles = new Set();
  const seenHashes = new Set();
  for (const cap of manifest.captures) {
    assert.equal(basename(cap.file), cap.file, `capture path must be basename only: ${cap.file}`);
    assert.ok(!seenFiles.has(cap.file), `duplicate capture filename: ${cap.file}`);
    seenFiles.add(cap.file);
    assert.ok(!seenHashes.has(cap.sha256), `duplicate capture SHA-256 (identical screenshot): ${cap.file}`);
    seenHashes.add(cap.sha256);
    assert.ok(cap.file.includes(manifest.shortSha), `${cap.file} must be stamped with ${manifest.shortSha}`);

    const full = join(dir, cap.file);
    assert.equal(existsSync(full), true, `missing capture PNG: ${cap.file}`);
    const buf = readFileSync(full);
    assert.equal(statSync(full).size, cap.bytes, `${cap.file} byte size matches manifest`);
    assert.ok(buf.length > 5000, `${cap.file} is non-trivial PNG (> 5 KB)`);
    const dims = readPngSize(buf);
    assert.equal(dims.width, cap.width, `${cap.file} width matches manifest`);
    assert.equal(dims.height, cap.height, `${cap.file} height matches manifest`);
    if (cap.file.includes('__desktop.png')) {
      assert.deepEqual(dims, { width: 1280, height: 800 }, `${cap.file} desktop dims`);
    } else if (cap.file.includes('__tablet.png')) {
      assert.deepEqual(dims, { width: 768, height: 1024 }, `${cap.file} tablet dims`);
    } else if (cap.file.includes('__phone.png')) {
      assert.deepEqual(dims, { width: 390, height: 844 }, `${cap.file} phone dims`);
    }
    const actualSha = createHash('sha256').update(buf).digest('hex');
    assert.equal(actualSha, cap.sha256, `${cap.file} SHA-256 matches manifest`);
  }

  assert.ok(manifest.captures.some((c) => c.file.includes('__balanced-software-webgl__desktop.png')), 'balanced Three.js desktop capture present');
  assert.ok(manifest.captures.some((c) => c.file.includes('__lite-software-webgl__desktop.png')), 'lite fallback desktop capture present');
  assert.ok(manifest.captures.some((c) => c.file.includes('__tablet.png')), 'tablet screenshot present');
  assert.ok(manifest.captures.some((c) => c.file.includes('__phone.png')), 'phone screenshot present');
});

test('4) Governance, test-gate wiring, escape-hatch & forbidden-wording invariants', () => {
  const target = jiti(join(root, 'src/domains/world/atlas/atlas-renderer-target.ts'));
  assert.equal(
    target.ATLAS_PRODUCT_3D_TARGET,
    'custom-webgl-prototype-runtime',
    'ATLAS_PRODUCT_3D_TARGET stays locked until R05 (#1270)',
  );

  const testGate = read('scripts/test-gate.mjs');
  assert.ok(
    testGate.includes('scripts/atl2-h04-release-acceptance.self-test.mjs'),
    'test-gate.mjs wires atl2-h04-release-acceptance.self-test.mjs',
  );

  const forbiddenWordingRe = new RegExp(
    'Three\\.js\\s+(?:is|ist)\\s+(?:the\\s+)?(?:productive|produktiv)',
    'i',
  );
  const escapeHatchRe = new RegExp(
    [
      '\\bas\\s+' + 'any\\b',
      'as\\s+' + 'unknown\\s+' + 'as',
      ':\\s*' + 'any\\b',
      '<\\s*' + 'any\\s*>',
      'any' + '\\[\\]',
      '@' + 'ts-ignore',
      '@' + 'ts-expect-error',
      '@' + 'ts-nocheck',
      'eslint-' + 'disable',
      'lucide-' + 'react',
    ].join('|'),
  );

  for (const rel of [
    ACCEPTANCE_REL,
    REPORT_MD_REL,
    REPORT_JSON_REL,
    MANIFEST_REL,
    'scripts/atl2-h04-release-acceptance.self-test.mjs',
  ]) {
    const src = read(rel);
    assert.equal(forbiddenWordingRe.test(src), false, `${rel} must not contain forbidden productive-Three.js wording`);
    if (rel.endsWith('.mjs')) {
      assert.equal(escapeHatchRe.test(src), false, `${rel} must not contain type escape hatches or banned icon imports`);
    }
  }
});
