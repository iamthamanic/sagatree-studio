#!/usr/bin/env node
/**
 * aiberto-mcp-remote-access.self-test — cloud remote defaults + incomplete gate.
 * Location: scripts/aiberto-mcp-remote-access.self-test.mjs
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-mcp/remote-access.ts')).href
);

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const off = mod.resolveAibertoMcpRemoteAccess({ get: () => undefined });
assert(off.enabled === false, 'default off');
assert(off.productClaimSupported === false, 'no product claim');
assert(mod.allowNonLoopbackMcpHttp(off) === false, 'loopback-only when off');

const flagOnly = mod.resolveAibertoMcpRemoteAccess({
  get: (k) => (k === 'SAGATREE_MCP_CLOUD_REMOTE' ? '1' : undefined),
});
assert(flagOnly.enabled === true, 'flag on');
assert(flagOnly.productClaimSupported === false, 'incomplete → no claim');
assert(mod.allowNonLoopbackMcpHttp(flagOnly) === false, 'incomplete blocks non-loopback');

const full = mod.resolveAibertoMcpRemoteAccess({
  get: (k) =>
    ({
      SAGATREE_MCP_CLOUD_REMOTE: '1',
      SAGATREE_MCP_REMOTE_PUBLIC_URL: 'https://mcp.example.test',
      SAGATREE_MCP_REMOTE_OAUTH_AUTHORIZE_URL: 'https://auth.example.test/authorize',
      SAGATREE_MCP_REMOTE_OAUTH_TOKEN_URL: 'https://auth.example.test/token',
      SAGATREE_MCP_REMOTE_OAUTH_AUDIENCE: 'sagatree-mcp',
    })[k],
});
assert(full.enabled === true, 'full enabled');
assert(mod.allowNonLoopbackMcpHttp(full) === true, 'full allows non-loopback gate');
assert(full.productClaimSupported === false, 'still no ChatGPT claim until remote E2E');

console.log('aiberto-mcp-remote-access.self-test: PASS');
