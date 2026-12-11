#!/usr/bin/env node
/**
 * aiberto-mcp-packaging.self-test — prove bundled launcher without PATH Node.
 * Location: scripts/aiberto-mcp-packaging.self-test.mjs
 *
 * Important: probes that call the in-process host MUST use async spawn — spawnSync
 * blocks the event loop and deadlocks HTTP accept.
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

function runAsync(command, args, opts = {}) {
  const timeoutMs = opts.timeout ?? 30_000;
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: opts.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      child.kill('SIGKILL');
      settled = true;
      resolve({ status: null, stdout, stderr, error: new Error('ETIMEDOUT') });
    }, timeoutMs);
    child.stdout?.on('data', (b) => {
      stdout += b.toString('utf8');
    });
    child.stderr?.on('data', (b) => {
      stderr += b.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status: null, stdout, stderr, error });
    });
    child.on('close', (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, stdout, stderr, error: null });
    });
  });
}

const outDir = mkdtempSync(join(tmpdir(), 'sagatree-mcp-bundle-'));
try {
  execFileSync(process.execPath, ['scripts/pack-sagatree-mcp-studio-bundle.mjs', '--out', outDir], {
    cwd: root,
    stdio: 'inherit',
  });

  const manifest = JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8'));
  assert(manifest.name === 'sagatree-studio-mcp-bundle', 'manifest name');
  assert(
    existsSync(join(outDir, 'runtime', 'node')) || existsSync(join(outDir, 'runtime', 'node.exe')),
    'runtime node',
  );
  assert(existsSync(join(outDir, 'bin', 'sagatree-mcp')), 'posix launcher');
  assert(existsSync(join(outDir, 'mcp', 'aiberto-mcp-stdio.mjs')), 'stdio script');
  assert(typeof manifest.blockers?.tauriProductShell === 'string', 'documents Tauri blocker');

  chmodSync(join(outDir, 'bin', 'sagatree-mcp'), 0o755);

  const strippedPath = '/usr/bin:/bin';
  const missingToken = spawnSync(join(outDir, 'bin', 'sagatree-mcp'), [], {
    env: { PATH: strippedPath, HOME: process.env.HOME },
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert(missingToken.status === 1, `missing token exit 1 (got ${missingToken.status})`);
  assert(
    /SAGATREE_MCP_TOKEN/i.test(missingToken.stderr || ''),
    `token error message (stderr=${missingToken.stderr})`,
  );

  const { createHost } = await import(
    pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href
  );
  const dataDir = mkdtempSync(join(tmpdir(), 'mcp-pack-data-'));
  const port = 31000 + Math.floor(Math.random() * 2000);
  const host = createHost({
    SAGATREE_DATA_DIR: dataDir,
    SAGATREE_PORT: String(port),
    SAGATREE_HOST: '127.0.0.1',
  });
  assert(!('error' in host), `createHost: ${JSON.stringify(host)}`);
  await host.start();
  try {
    const createRes = await fetch(`http://127.0.0.1:${port}/api/v1/ai/aiberto-mcp/connections`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Packaging Probe',
        claimedClientType: 'unknown',
        transport: 'stdio',
        mode: 'read',
      }),
    });
    assert(createRes.ok, `create connection HTTP ${createRes.status}`);
    const created = await createRes.json();
    assert(typeof created.token === 'string' && created.token.length > 10, 'token');

    const bundledNode = join(outDir, 'runtime', 'node');
    const ver = spawnSync(bundledNode, ['--version'], {
      env: { PATH: strippedPath },
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert(ver.status === 0 && /v\d+/.test(ver.stdout), `bundled node --version: ${ver.stdout}`);

    const probeScript = join(outDir, 'mcp', 'pack-probe.mjs');
    writeFileSync(
      probeScript,
      `const url = process.env.SAGATREE_MCP_URL;
const token = process.env.SAGATREE_MCP_TOKEN;
const res = await fetch(url, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    authorization: 'Bearer ' + token,
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'pack-probe', version: '1.0.0' },
    },
  }),
});
if (!res.ok) throw new Error('HTTP ' + res.status);
const reader = res.body?.getReader();
if (!reader) throw new Error('no body');
const { value } = await reader.read();
reader.cancel().catch(() => undefined);
const text = new TextDecoder().decode(value ?? new Uint8Array());
if (!/serverInfo|protocolVersion|result/i.test(text)) throw new Error('bad body ' + text.slice(0, 200));
console.log('PACK_PROBE_OK', res.status);
`,
    );

    const probe = await runAsync(bundledNode, [probeScript], {
      cwd: outDir,
      env: {
        PATH: strippedPath,
        HOME: process.env.HOME,
        SAGATREE_MCP_TOKEN: created.token,
        SAGATREE_MCP_URL: `http://127.0.0.1:${port}/mcp`,
      },
      timeout: 20_000,
    });
    assert(
      probe.status === 0,
      `bundled node MCP probe status=${probe.status} stderr=${probe.stderr} stdout=${probe.stdout} error=${probe.error}`,
    );
    assert(/PACK_PROBE_OK/.test(probe.stdout), 'probe marker');

    const launcherHelp = await runAsync(join(outDir, 'bin', 'sagatree-mcp'), [], {
      env: {
        PATH: strippedPath,
        HOME: process.env.HOME,
        SAGATREE_MCP_TOKEN: 'invalid-token-for-lifecycle',
        SAGATREE_MCP_URL: `http://127.0.0.1:${port}/mcp`,
      },
      timeout: 45_000,
    });
    assert(launcherHelp.status !== 0, 'launcher rejects bad token / host error');
    assert(
      /nicht erreichbar|Invalid|revoked|Token|token|401|FAIL|error|Host MCP/i.test(
        `${launcherHelp.stderr}\n${launcherHelp.stdout}`,
      ),
      `launcher error messaging: ${launcherHelp.stderr}`,
    );
  } finally {
    await host.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

console.log('aiberto-mcp-packaging.self-test: PASS');
