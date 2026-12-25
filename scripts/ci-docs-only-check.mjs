#!/usr/bin/env node
/**
 * ci-docs-only-check — fail-closed detector for pure Markdown/wiki PRs.
 * Location: scripts/ci-docs-only-check.mjs
 *
 * Allows `.github/workflows/verify.yml` to skip the 8 heavy Browser E2E shards
 * only on pull requests whose changed files are strictly root `*.md` or
 * `docs/**\/*.md` (excluding runtime-consumed `docs/sagatree core rules.md`).
 * Push events, missing/zero SHAs, empty diffs, and git errors fail closed to
 * `docs_only=false`.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RUNTIME_DOCS_DENYLIST = new Set(['docs/sagatree core rules.md']);

function isZeroSha(value) {
  return !value || /^0+$/.test(value);
}

export function isDocsOnlyPath(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) return false;
  if (filePath.includes('\\') || filePath.startsWith('/')) return false;
  if (filePath.split('/').includes('..')) return false;
  if (RUNTIME_DOCS_DENYLIST.has(filePath.toLowerCase())) return false;
  if (/^docs\/.+\.md$/i.test(filePath)) return true;
  if (/^[^/]+\.md$/i.test(filePath)) return true;
  return false;
}

export function isDocsOnlyChangeSet(files) {
  return Array.isArray(files) && files.length > 0 && files.every(isDocsOnlyPath);
}

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return '';
  return String(process.argv[idx + 1] ?? '').trim();
}

function writeOutputs(docsOnly, changedCount) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (outPath) {
    appendFileSync(outPath, `docs_only=${docsOnly ? 'true' : 'false'}\n`);
    appendFileSync(outPath, `changed_count=${changedCount}\n`);
  }
  console.log(`ci-docs-only-check: docs_only=${docsOnly ? 'true' : 'false'} changed_count=${changedCount}`);
}

function detectChangedFiles(baseSha, headSha) {
  // --no-renames ensures renaming a code file into docs/*.md lists both paths and fails closed.
  try {
    const out = execFileSync('git', ['diff', '--no-renames', '--name-only', `${baseSha}...${headSha}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return out ? out.split('\n').filter(Boolean) : [];
  } catch {
    const out = execFileSync('git', ['diff', '--no-renames', '--name-only', `${baseSha}..${headSha}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return out ? out.split('\n').filter(Boolean) : [];
  }
}

function main() {
  const eventName = parseArg('--event') || process.env.GITHUB_EVENT_NAME || '';
  const baseSha = parseArg('--base');
  const headSha = parseArg('--head');

  if (eventName !== 'pull_request') {
    console.log(`ci-docs-only-check: event=${eventName || 'unknown'} → full E2E required`);
    writeOutputs(false, 0);
    return;
  }
  if (isZeroSha(baseSha) || isZeroSha(headSha)) {
    console.log('ci-docs-only-check: missing/zero SHA → failing closed to full E2E');
    writeOutputs(false, 0);
    return;
  }

  let files = [];
  try {
    files = detectChangedFiles(baseSha, headSha);
  } catch (err) {
    console.error(`ci-docs-only-check: git diff failed → failing closed (${err instanceof Error ? err.message : String(err)})`);
    writeOutputs(false, 0);
    return;
  }

  const docsOnly = isDocsOnlyChangeSet(files);
  if (!docsOnly) {
    const nonDocs = files.filter((f) => !isDocsOnlyPath(f)).slice(0, 10);
    if (nonDocs.length > 0) {
      console.log(`ci-docs-only-check: non-docs path(s): ${nonDocs.join(', ')}`);
    } else {
      console.log('ci-docs-only-check: empty diff → failing closed to full E2E');
    }
  }
  writeOutputs(docsOnly, files.length);
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  main();
}
