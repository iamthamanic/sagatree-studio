#!/usr/bin/env node
/**
 * Product desktop host sidecar — launches the same Node/Hono `server/` host as Docker.
 * Location: src-tauri/resources/host-sidecar.mjs
 *
 * Security invariants:
 * - Binds strictly to loopback (`127.0.0.1`).
 * - Stores/generates the local Better Auth secret in `SAGATREE_DATA_DIR/.host-auth-secret`
 *   with mode `0o600` (regular-file check, atomic `wx` creation, chmod enforced on reuse);
 *   never prints or exposes secrets to stdout, stderr, or renderer.
 * - Passes an explicit allowlisted env (no raw `...process.env` leak) to the host child.
 * - Uses ephemeral free loopback port when `SAGATREE_SIDECAR_PORT` is unset/`0` (falls
 *   back on conflict unless `SAGATREE_STRICT_PORT=1`, which exits `4`).
 * - Exits `2` without `SAGATREE_DATA_DIR` or with invalid port; exits `3` when `SAGATREE_FAIL_BOOT=1`.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = process.env.SAGATREE_DATA_DIR;
const repoRoot = process.env.SAGATREE_REPO_ROOT
  ? resolve(process.env.SAGATREE_REPO_ROOT)
  : resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const requestedPortRaw = (process.env.SAGATREE_SIDECAR_PORT ?? '0').trim();
const strictPort = process.env.SAGATREE_STRICT_PORT === '1';
const failBoot = process.env.SAGATREE_FAIL_BOOT === '1';

if (!dataDir) {
  console.error('SAGATREE_DATA_DIR required');
  process.exit(2);
}
if (failBoot) {
  console.error('simulated-sidecar-boot-failure');
  process.exit(3);
}
if (!/^\d+$/.test(requestedPortRaw)) {
  console.error(`invalid-sidecar-port:${requestedPortRaw}`);
  process.exit(2);
}
const requestedPort = Number(requestedPortRaw);
if (requestedPort < 0 || requestedPort > 65535) {
  console.error(`invalid-sidecar-port:${requestedPortRaw}`);
  process.exit(2);
}

mkdirSync(dataDir, { recursive: true, mode: 0o700 });
try {
  chmodSync(dataDir, 0o700);
} catch {
  // Best-effort on Windows filesystems where POSIX modes are ignored.
}

function scrubSecrets(text, secretValue) {
  let out = String(text);
  if (secretValue && secretValue.length >= 8) {
    out = out.split(secretValue).join('[redacted]');
  }
  return out.replace(/(?:token|key|secret|password)=[^\s&"']+/gi, '$1=[redacted]');
}

function loadOrCreateHostAuthSecret(dir) {
  const secretPath = join(dir, '.host-auth-secret');
  if (existsSync(secretPath)) {
    const stat = lstatSync(secretPath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error('host-auth-secret-not-regular-file');
    }
    try {
      chmodSync(secretPath, 0o600);
    } catch {
      // Best-effort on Windows filesystems.
    }
    const existing = readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
    throw new Error('host-auth-secret-corrupt');
  }
  const generated = randomBytes(32).toString('hex');
  writeFileSync(secretPath, `${generated}\n`, { mode: 0o600, flag: 'wx' });
  try {
    chmodSync(secretPath, 0o600);
  } catch {
    // Best-effort on Windows filesystems.
  }
  return generated;
}

const HOST_ENV_ALLOWLIST = [
  'PATH',
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'TMPDIR',
  'TEMP',
  'TMP',
  'LANG',
  'LC_ALL',
  'SystemRoot',
  'NODE_ENV',
];

function buildHostEnv(overrides) {
  const env = {};
  for (const key of HOST_ENV_ALLOWLIST) {
    if (typeof process.env[key] === 'string') {
      env[key] = process.env[key];
    }
  }
  return { ...env, ...overrides };
}

function probeBindPort(port) {
  return new Promise((resolveProbe, rejectProbe) => {
    const tester = createServer();
    tester.once('error', rejectProbe);
    tester.listen(port, '127.0.0.1', () => {
      const addr = tester.address();
      const bound = typeof addr === 'object' && addr ? addr.port : port;
      tester.close(() => resolveProbe(bound));
    });
  });
}

async function resolveLoopbackPort() {
  if (requestedPort === 0) {
    return probeBindPort(0);
  }
  try {
    return await probeBindPort(requestedPort);
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : 'unknown';
    if (strictPort) {
      console.error(`sidecar-listen-error:${code}`);
      process.exit(4);
    }
    const fallback = await probeBindPort(0);
    console.error(`sidecar-port-fallback:${requestedPort}->${fallback}:${code}`);
    return fallback;
  }
}

function waitForHealth(port, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolveReady, rejectReady) => {
    const tick = async () => {
      if (shuttingDown) {
        rejectReady(new Error('shutting-down'));
        return;
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.ok) {
          resolveReady();
          return;
        }
      } catch {
        // Host still booting.
      }
      if (Date.now() >= deadline) {
        rejectReady(new Error(`host-health-timeout:${port}`));
        return;
      }
      setTimeout(() => void tick(), 100);
    };
    void tick();
  });
}

const aliveMarkerPath = join(dataDir, 'sidecar-alive.json');

function writeAliveMarker(mode, port, pid = process.pid) {
  writeFileSync(
    aliveMarkerPath,
    `${JSON.stringify({ pid, sidecarPid: process.pid, startedAt: new Date().toISOString(), mode, port }, null, 2)}\n`,
    { mode: 0o600 },
  );
}

function removeAliveMarker() {
  try {
    if (existsSync(aliveMarkerPath)) unlinkSync(aliveMarkerPath);
  } catch {
    /* ignore */
  }
}

/** @type {import('node:child_process').ChildProcess | null} */
let hostChild = null;
/** @type {import('node:http').Server | null} */
let standInServer = null;
let shuttingDown = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let forceKillTimer = null;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (standInServer) {
    try {
      standInServer.closeAllConnections?.();
      standInServer.close();
    } catch {
      /* ignore */
    }
  }
  if (hostChild && hostChild.exitCode === null && hostChild.signalCode === null) {
    const child = hostChild;
    forceKillTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
      removeAliveMarker();
      process.exit(code);
    }, 3_000);
    forceKillTimer.unref?.();
    child.once('exit', () => {
      if (forceKillTimer) clearTimeout(forceKillTimer);
      removeAliveMarker();
      process.exit(code);
    });
    try {
      child.kill('SIGTERM');
    } catch {
      if (forceKillTimer) clearTimeout(forceKillTimer);
      removeAliveMarker();
      process.exit(code);
    }
    return;
  }
  removeAliveMarker();
  process.exit(code);
}

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));

const hostEntry = join(repoRoot, 'server/src/bootstrap/main.ts');
const hostPackage = join(repoRoot, 'server/package.json');

if (existsSync(hostEntry) && existsSync(hostPackage)) {
  const port = await resolveLoopbackPort();
  const authSecret = loadOrCreateHostAuthSecret(dataDir);
  const baseOrigin = `http://127.0.0.1:${port}`;
  const trustedOrigins = [
    baseOrigin,
    'http://localhost:3004',
    'http://tauri.localhost',
    'https://tauri.localhost',
  ].join(',');

  let emittedListening = false;

  hostChild = spawn(
    process.execPath,
    ['--experimental-strip-types', hostEntry],
    {
      cwd: join(repoRoot, 'server'),
      env: buildHostEnv({
        SAGATREE_DATA_DIR: dataDir,
        SAGATREE_HOST: '127.0.0.1',
        SAGATREE_PORT: String(port),
        SAGATREE_HOST_MODE: 'solo',
        SAGATREE_ENABLE_HOST_AUTH: '1',
        SAGATREE_BETTER_AUTH_SECRET: authSecret,
        SAGATREE_AUTH_BASE_URL: baseOrigin,
        SAGATREE_AUTH_TRUSTED_ORIGINS: trustedOrigins,
      }),
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  writeAliveMarker('host', port, hostChild.pid ?? process.pid);

  const emitListening = () => {
    if (emittedListening || shuttingDown) return;
    emittedListening = true;
    process.stdout.write(
      `${JSON.stringify({ event: 'listening', mode: 'host', port, dataDir })}\n`,
    );
  };

  let stdoutBuf = '';
  hostChild.stdout?.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      if (line.includes('"ready":true')) emitListening();
      process.stderr.write(`host: ${scrubSecrets(line, authSecret)}\n`);
    }
  });
  hostChild.stderr?.on('data', (chunk) => {
    process.stderr.write(scrubSecrets(chunk.toString('utf8'), authSecret));
  });

  hostChild.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`host-exit code=${code} signal=${signal ?? ''}`);
      shutdown(typeof code === 'number' && code !== 0 ? code : 1);
    }
  });

  try {
    await waitForHealth(port);
    emitListening();
  } catch (err) {
    if (!shuttingDown) {
      console.error(`sidecar-health-error:${err instanceof Error ? err.message : String(err)}`);
      shutdown(1);
    }
  }
} else {
  // Stand-in mode strictly for stripped smoke environments without server/ checkout.
  const port = await resolveLoopbackPort();
  writeAliveMarker('stand-in', port);
  standInServer = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, mode: 'stand-in', dataDirExists: existsSync(dataDir) }));
      return;
    }
    if (req.url === '/secrets-leak-probe') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not-found' }));
      return;
    }
    res.writeHead(404);
    res.end('not-found');
  });
  standInServer.on('error', (err) => {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : 'unknown';
    console.error(`sidecar-listen-error:${code}`);
    process.exit(4);
  });
  standInServer.listen(port, '127.0.0.1', () => {
    const address = standInServer?.address();
    const bound = typeof address === 'object' && address ? address.port : port;
    process.stdout.write(
      `${JSON.stringify({ event: 'listening', mode: 'stand-in', port: bound, dataDir })}\n`,
    );
  });
}
