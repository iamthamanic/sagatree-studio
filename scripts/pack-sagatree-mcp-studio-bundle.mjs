#!/usr/bin/env node
/**
 * pack-sagatree-mcp-studio-bundle — production-near Studio MCP packaging layout.
 * Location: scripts/pack-sagatree-mcp-studio-bundle.mjs
 *
 * Ships a bundled Node runtime + MCP stdio launcher so end users do not need
 * a global Node/npm install. Same host /mcp registry — no second backend.
 *
 * Blocker (documented): product Tauri shell (`src-tauri/`) is not in-tree yet
 * (GATE-05 PoC / MIG-703 scaffold only). This bundle is the sidecar layout the
 * desktop shell will embed next to the Hono host.
 *
 * Usage:
 *   node scripts/pack-sagatree-mcp-studio-bundle.mjs [--out <dir>]
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { platform } from 'node:os';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outDir =
  outIdx >= 0 && args[outIdx + 1]
    ? args[outIdx + 1]
    : join(root, 'dist', 'studio-mcp-bundle');

const runtimeName = platform() === 'win32' ? 'node.exe' : 'node';
const sdkPkg = join(root, 'node_modules', '@modelcontextprotocol', 'sdk');

if (!existsSync(sdkPkg)) {
  console.error('FAIL: @modelcontextprotocol/sdk missing — npm ci first');
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'runtime'), { recursive: true });
mkdirSync(join(outDir, 'mcp'), { recursive: true });
mkdirSync(join(outDir, 'bin'), { recursive: true });

const bundledNode = join(outDir, 'runtime', runtimeName);
copyFileSync(process.execPath, bundledNode);
if (platform() !== 'win32') {
  chmodSync(bundledNode, 0o755);
}

copyFileSync(
  join(root, 'scripts', 'aiberto-mcp-stdio.mjs'),
  join(outDir, 'mcp', 'aiberto-mcp-stdio.mjs'),
);

// Complete offline dependency tree for the stdio bridge (no end-user npm).
writeFileSync(
  join(outDir, 'package.json'),
  `${JSON.stringify(
    {
      name: 'sagatree-studio-mcp-bundle',
      private: true,
      type: 'module',
      dependencies: {
        '@modelcontextprotocol/sdk': '1.32.2',
        zod: '^4.6.7',
      },
    },
    null,
    2,
  )}\n`,
);
// Build-time only (CI/dev machine has npm). End users never run this.
execFileSync(
  'npm',
  ['install', '--omit=dev', '--no-fund', '--no-audit', '--prefix', outDir],
  {
    cwd: outDir,
    stdio: 'inherit',
    env: { ...process.env, npm_config_update_notifier: 'false' },
  },
);

const posixLauncher = `#!/bin/sh
# sagatree-mcp — start Local-First MCP stdio via bundled Node (no global Node).
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
NODE="$ROOT/runtime/node"
if [ ! -x "$NODE" ]; then
  echo "sagatree-mcp: bundled Node missing at $NODE" >&2
  exit 1
fi
export NODE_PATH="$ROOT/node_modules\${NODE_PATH:+:$NODE_PATH}"
exec "$NODE" "$ROOT/mcp/aiberto-mcp-stdio.mjs" "$@"
`;

const winLauncher = `@echo off
REM sagatree-mcp.cmd — Windows stdio launcher (bundled Node)
setlocal
set ROOT=%~dp0..
set NODE=%ROOT%\\runtime\\node.exe
if not exist "%NODE%" (
  echo sagatree-mcp: bundled Node missing at %NODE% 1>&2
  exit /b 1
)
set NODE_PATH=%ROOT%\\node_modules;%NODE_PATH%
"%NODE%" "%ROOT%\\mcp\\aiberto-mcp-stdio.mjs" %*
`;

writeFileSync(join(outDir, 'bin', 'sagatree-mcp'), posixLauncher, { encoding: 'utf8' });
chmodSync(join(outDir, 'bin', 'sagatree-mcp'), 0o755);
writeFileSync(join(outDir, 'bin', 'sagatree-mcp.cmd'), winLauncher, { encoding: 'utf8' });

const manifest = {
  name: 'sagatree-studio-mcp-bundle',
  version: '2.0.0',
  packedAt: new Date().toISOString(),
  platform: platform(),
  nodeRuntime: runtimeName,
  nodeSource: process.execPath,
  nodeVersion: process.version,
  launcher: {
    darwin: 'bin/sagatree-mcp',
    linux: 'bin/sagatree-mcp',
    win32: 'bin/sagatree-mcp.cmd',
  },
  requires: {
    hostMcpUrl: 'http://127.0.0.1:<host-port>/mcp',
    env: ['SAGATREE_MCP_TOKEN'],
    optionalEnv: ['SAGATREE_MCP_URL'],
  },
  blockers: {
    tauriProductShell:
      'src-tauri/ absent — GATE-05/MIG-703 scaffold only. Embed this bundle next to the Node host sidecar when the Studio shell ships.',
  },
  lifecycle: {
    start: 'Client spawns launcher; launcher exits when stdin closes / client disconnects',
    stop: 'SIGTERM/SIGINT or EOF on stdio — no orphan HTTP server',
    data: 'Uses existing SagaTree host SQLite via /mcp — no second data store',
  },
};

writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(
  join(outDir, 'README.md'),
  `# SagaTree Studio MCP Bundle

Production-near Local-First MCP packaging (no global Node.js / no npm for end users).

## Layout

- \`runtime/node\` — bundled Node binary (same major as build host)
- \`mcp/aiberto-mcp-stdio.mjs\` — stdio → Streamable HTTP bridge
- \`bin/sagatree-mcp\` / \`bin/sagatree-mcp.cmd\` — OS launchers
- \`node_modules/@modelcontextprotocol/sdk\` (+ zod) — runtime deps only

## Client config

\`\`\`json
{
  "mcpServers": {
    "sagatree": {
      "command": "/absolute/path/to/studio-mcp-bundle/bin/sagatree-mcp",
      "env": {
        "SAGATREE_MCP_TOKEN": "<token from Connection Manager>",
        "SAGATREE_MCP_URL": "http://127.0.0.1:8787/mcp"
      }
    }
  }
}
\`\`\`

## Desktop integration

GATE-05 Variant A (Tauri + Node sidecar): copy this tree beside the host sidecar under
the install prefix (e.g. \`Contents/Resources/mcp/\` on macOS). The product Tauri app
tree is not present yet — see \`manifest.json\` → \`blockers.tauriProductShell\`.

## Permissions / data

- Uses the running Studio host \`/mcp\` endpoint and existing \`SAGATREE_DATA_DIR\`
- Does not invent a second backend or registry
`,
);

console.log(`pack-sagatree-mcp-studio-bundle: OK → ${outDir}`);
console.log(`  node: ${process.version} → runtime/${runtimeName}`);
console.log(`  launcher: bin/sagatree-mcp`);
