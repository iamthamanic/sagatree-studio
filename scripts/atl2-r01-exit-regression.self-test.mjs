#!/usr/bin/env node
/**
 * atl2-r01-exit-regression — R01 must exit after PASS (no leftover listen hang).
 * Location: scripts/atl2-r01-exit-regression.self-test.mjs
 *
 * Root cause (2026-12-10): ephemeral HTTP server from Playwright measure left
 * TCP LISTEN open because server.close() was not awaited → test-gate hung.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const started = Date.now();
const result = spawnSync(
  process.execPath,
  ['scripts/atl2-r01-renderer-decision.self-test.mjs'],
  {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ATL2_R01_RUN_BROWSER: '0', ATL2_R01_SKIP_BROWSER: '1' },
    timeout: 60_000,
    killSignal: 'SIGKILL',
  },
);

const elapsedMs = Date.now() - started;
if (result.error) {
  console.error(`FAIL: spawn error: ${result.error.message}`);
  process.exit(1);
}
if (result.signal) {
  console.error(`FAIL: killed by ${result.signal} after ${elapsedMs}ms (hang regression)`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(result.stdout);
  console.error(result.stderr);
  console.error(`FAIL: R01 exit ${result.status}`);
  process.exit(1);
}
if (!String(result.stdout).includes('PASS (NO-GO)')) {
  console.error('FAIL: missing PASS marker');
  process.exit(1);
}
if (elapsedMs > 55_000) {
  console.error(`FAIL: R01 took ${elapsedMs}ms (expected << 60s without browser)`);
  process.exit(1);
}

console.log(`atl2-r01-exit-regression: PASS (${elapsedMs}ms)`);
