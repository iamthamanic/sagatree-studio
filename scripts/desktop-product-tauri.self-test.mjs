#!/usr/bin/env node
/**
 * Product Tauri 2 packaging self-test (#788 Alpha).
 * Location: scripts/desktop-product-tauri.self-test.mjs
 *
 * Covers:
 * 1) `src-tauri/` structure, icons, capabilities, updater endpoint, and `.github/workflows/desktop-release.yml`.
 * 2) `scripts/desktop-release-readiness.mjs` reports `ready: true` matching `package.json`.
 * 3) Real `server/` host sidecar mode: ephemeral loopback port, `GET /health` 200,
 *    persistent `SAGATREE_DATA_DIR/.host-auth-secret` (mode `0o600`), zero secret stdout leak,
 *    clean `SIGTERM` shutdown, and restart persistence.
 * 4) Negative cases: missing `SAGATREE_DATA_DIR` (exit 2), `SAGATREE_FAIL_BOOT=1` (exit 3),
 *    port conflict with `SAGATREE_STRICT_PORT=1` (exit 4), stand-in `/secrets-leak-probe` 404.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const srcTauri = join(root, 'src-tauri');
const sidecarPath = join(srcTauri, 'resources/host-sidecar.mjs');

function assertOk(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

async function runSidecarAndWaitListening(env, timeoutMs = 20_000) {
  const child = spawn(process.execPath, [sidecarPath], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  const listening = await new Promise((resolveListening, rejectListening) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      rejectListening(new Error(`sidecar listening timeout; stdout=${stdout} stderr=${stderr}`));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      const line = stdout.split('\n').find((l) => l.includes('"event":"listening"'));
      if (line) {
        clearTimeout(timer);
        try {
          resolveListening(JSON.parse(line));
        } catch (err) {
          rejectListening(err);
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      rejectListening(new Error(`sidecar exited early (${code}); stdout=${stdout} stderr=${stderr}`));
    });
  });
  return { child, listening, getStdout: () => stdout, getStderr: () => stderr };
}

async function runSidecarExpectExit(env, expectedCode, label) {
  const child = spawn(process.execPath, [sidecarPath], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });
  const code = await new Promise((resolveCode) => child.once('exit', resolveCode));
  assertOk(code === expectedCode, `${label}: expected exit ${expectedCode}, got ${code} (${stderr.trim()})`);
}

// 1) Structure, config, updater & workflow contracts
assertOk(existsSync(join(srcTauri, 'Cargo.toml')), 'Cargo.toml missing');
assertOk(existsSync(join(srcTauri, 'tauri.conf.json')), 'tauri.conf.json missing');
assertOk(existsSync(join(srcTauri, 'capabilities/default.json')), 'capabilities/default.json missing');
assertOk(existsSync(sidecarPath), 'host-sidecar.mjs missing');
assertOk(existsSync(join(srcTauri, 'icons/icon.icns')), 'icon.icns missing');
assertOk(existsSync(join(srcTauri, 'icons/icon.ico')), 'icon.ico missing');
assertOk(existsSync(join(srcTauri, 'icons/icon.png')), 'icon.png missing');

const cargo = readFileSync(join(srcTauri, 'Cargo.toml'), 'utf8');
assertOk(/tauri-plugin-updater\s*=/.test(cargo), 'Cargo.toml must depend on tauri-plugin-updater');

const conf = JSON.parse(readFileSync(join(srcTauri, 'tauri.conf.json'), 'utf8'));
assertOk(conf.app?.withGlobalTauri === false, 'withGlobalTauri must be false');
assertOk(conf.build?.devUrl === 'http://localhost:3004', 'browser devUrl must stay :3004');
assertOk(typeof conf.app?.security?.csp === 'string' && conf.app.security.csp.length > 0, 'CSP must be explicitly configured (not null)');
assertOk(
  Array.isArray(conf.plugins?.updater?.endpoints) &&
    conf.plugins.updater.endpoints.includes(
      'https://github.com/iamthamanic/sagatree-studio/releases/latest/download/latest.json',
    ),
  'updater endpoint must target iamthamanic/sagatree-studio latest.json',
);
assertOk(conf.bundle?.createUpdaterArtifacts === false, 'default unsigned config must keep createUpdaterArtifacts=false');

const caps = JSON.parse(readFileSync(join(srcTauri, 'capabilities/default.json'), 'utf8'));
const perms = Array.isArray(caps.permissions) ? [...caps.permissions].sort() : [];
assertOk(
  JSON.stringify(perms) === JSON.stringify(['core:default', 'updater:default']),
  `renderer capability permissions must equal exact allowlist [core:default, updater:default], got ${JSON.stringify(perms)}`,
);

const workflow = readFileSync(join(root, '.github/workflows/desktop-release.yml'), 'utf8');
for (const runner of ['macos-latest', 'windows-latest', 'ubuntu-22.04']) {
  assertOk(workflow.includes(runner), `desktop-release.yml missing runner ${runner}`);
}
assertOk(workflow.includes('workflow_dispatch'), 'desktop-release.yml missing workflow_dispatch');
assertOk(workflow.includes('TAURI_SIGNING_PRIVATE_KEY'), 'desktop-release.yml missing TAURI_SIGNING_PRIVATE_KEY');
assertOk(!workflow.includes('setup-deno'), 'desktop-release.yml must not reference removed Deno runtime');
assertOk(!workflow.includes('.qa/opcodes/'), 'desktop-release.yml must use .qa/intake/ path');

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const cargoVersionMatch = cargo.match(/^version\s*=\s*"([^"]+)"/m);
assertOk(conf.version === pkg.version, `tauri.conf.json version mismatch (${conf.version} vs ${pkg.version})`);
assertOk(cargoVersionMatch?.[1] === pkg.version, `Cargo.toml version mismatch (${cargoVersionMatch?.[1]} vs ${pkg.version})`);
assertOk(Boolean(pkg.dependencies?.['@tauri-apps/api']), '@tauri-apps/api missing');
assertOk(Boolean(pkg.dependencies?.['@tauri-apps/plugin-updater']), '@tauri-apps/plugin-updater missing');
assertOk(Boolean(pkg.devDependencies?.['@tauri-apps/cli']), '@tauri-apps/cli missing');
assertOk(Boolean(require.resolve('@tauri-apps/cli/package.json')), '@tauri-apps/cli not resolvable');

// 2) Readiness probe
const readiness = spawn(process.execPath, [join(root, 'scripts/desktop-release-readiness.mjs')], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const outChunks = [];
for await (const chunk of readiness.stdout) outChunks.push(chunk);
const readinessCode = await new Promise((resolveCode) => readiness.on('close', resolveCode));
assertOk(readinessCode === 0, `readiness probe exit ${readinessCode}`);
const summary = JSON.parse(Buffer.concat(outChunks).toString('utf8'));
assertOk(summary.ready === true, `expected ready=true, got ${JSON.stringify(summary)}`);
assertOk(summary.version === pkg.version, 'readiness version mismatch');

// 3) Negative cases
const dataDirNeg = mkdtempSync(join(tmpdir(), 'sagatree-sidecar-neg-'));
const fakeRoot = mkdtempSync(join(tmpdir(), 'sagatree-norepo-'));
const occupiedServer = createServer((_req, res) => res.end('busy'));
try {
  await runSidecarExpectExit(
    { SAGATREE_DATA_DIR: '', SAGATREE_REPO_ROOT: fakeRoot },
    2,
    'missing SAGATREE_DATA_DIR',
  );
  await runSidecarExpectExit(
    { SAGATREE_DATA_DIR: dataDirNeg, SAGATREE_REPO_ROOT: fakeRoot, SAGATREE_FAIL_BOOT: '1' },
    3,
    'simulated boot failure',
  );
  await new Promise((r) => occupiedServer.listen(0, '127.0.0.1', r));
  const busyAddr = occupiedServer.address();
  const busyPort = typeof busyAddr === 'object' && busyAddr ? busyAddr.port : 0;
  assertOk(busyPort > 0, 'occupied test port');
  await runSidecarExpectExit(
    {
      SAGATREE_DATA_DIR: dataDirNeg,
      SAGATREE_REPO_ROOT: fakeRoot,
      SAGATREE_SIDECAR_PORT: String(busyPort),
      SAGATREE_STRICT_PORT: '1',
    },
    4,
    'strict port conflict',
  );

  // Stand-in mode smoke
  const standIn = await runSidecarAndWaitListening({
    SAGATREE_DATA_DIR: dataDirNeg,
    SAGATREE_REPO_ROOT: fakeRoot,
    SAGATREE_SIDECAR_PORT: '0',
  });
  try {
    assertOk(standIn.listening.mode === 'stand-in', 'expected stand-in mode');
    const standInHealth = await fetch(`http://127.0.0.1:${standIn.listening.port}/health`);
    assertOk(standInHealth.ok, 'stand-in /health failed');
    const leak = await fetch(`http://127.0.0.1:${standIn.listening.port}/secrets-leak-probe`);
    assertOk(leak.status === 404, `secrets-leak-probe must return 404, got ${leak.status}`);
  } finally {
    standIn.child.kill('SIGTERM');
    await new Promise((r) => standIn.child.once('close', r));
  }
} finally {
  occupiedServer.close();
  rmSync(dataDirNeg, { recursive: true, force: true });
  rmSync(fakeRoot, { recursive: true, force: true });
}

// 4) Real Node/Hono server/ host mode (boot + secret hygiene + restart persistence + clean shutdown)
const hostDataDir = mkdtempSync(join(tmpdir(), 'sagatree-sidecar-host-'));
let first = null;
let second = null;
try {
  first = await runSidecarAndWaitListening({
    SAGATREE_DATA_DIR: hostDataDir,
    SAGATREE_REPO_ROOT: root,
    SAGATREE_SIDECAR_PORT: '0',
  });
  assertOk(first.listening.mode === 'host', `expected real host mode, got ${JSON.stringify(first.listening)}`);
  assertOk(first.listening.port > 0, 'host port missing');
  const health1 = await fetch(`http://127.0.0.1:${first.listening.port}/health`);
  assertOk(health1.ok, `host /health failed (${health1.status})`);

  const secretPath = join(hostDataDir, '.host-auth-secret');
  assertOk(existsSync(secretPath), '.host-auth-secret missing');
  const secretValue = readFileSync(secretPath, 'utf8').trim();
  assertOk(secretValue.length >= 64, 'generated host auth secret too short');
  assertOk(!first.getStdout().includes(secretValue), 'secret leaked to stdout');
  assertOk(!first.getStderr().includes(secretValue), 'secret leaked to stderr');
  if (process.platform !== 'win32') {
    const mode = statSync(secretPath).mode & 0o777;
    assertOk(mode === 0o600, `.host-auth-secret must be 0600, got ${mode.toString(8)}`);
  }

  first.child.kill('SIGTERM');
  const exit1 = await new Promise((r) => first.child.once('close', r));
  assertOk(exit1 === 0, `expected clean SIGTERM exit 0, got ${exit1}`);
  first = null;

  // Restart reuses persisted data dir + secret
  second = await runSidecarAndWaitListening({
    SAGATREE_DATA_DIR: hostDataDir,
    SAGATREE_REPO_ROOT: root,
    SAGATREE_SIDECAR_PORT: '0',
  });
  const health2 = await fetch(`http://127.0.0.1:${second.listening.port}/health`);
  assertOk(health2.ok, `restart host /health failed (${health2.status})`);
  assertOk(readFileSync(secretPath, 'utf8').trim() === secretValue, 'persisted secret must survive restart');
  second.child.kill('SIGTERM');
  await new Promise((r) => second.child.once('close', r));
  const secondPort = second.listening.port;
  second = null;

  console.log(
    JSON.stringify(
      {
        ok: true,
        ready: summary.ready,
        version: summary.version,
        restartPort: secondPort,
      },
      null,
      2,
    ),
  );
} finally {
  for (const proc of [first, second]) {
    if (proc?.child && proc.child.exitCode === null) {
      proc.child.kill('SIGTERM');
      await new Promise((r) => proc.child.once('close', r));
    }
  }
  rmSync(hostDataDir, { recursive: true, force: true });
}
