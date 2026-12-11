#!/usr/bin/env node
/**
 * aiberto-mcp-live-host.self-test — Streamable HTTP + activity + revoke on real host.
 * Location: scripts/aiberto-mcp-live-host.self-test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const { createHost } = await import(
  pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href
);

const dataDir = mkdtempSync(join(tmpdir(), 'aiberto-mcp-live-'));
const port = 32000 + Math.floor(Math.random() * 2000);
const host = createHost({
  SAGATREE_DATA_DIR: dataDir,
  SAGATREE_PORT: String(port),
  SAGATREE_HOST: '127.0.0.1',
});
assert(!('error' in host), `createHost ${JSON.stringify(host)}`);
await host.start();

const base = `http://127.0.0.1:${port}`;

try {
  const statusRes = await fetch(`${base}/api/v1/ai/aiberto-mcp/status`);
  assert(statusRes.ok, `status ${statusRes.status}`);
  const status = await statusRes.json();
  assert(status.cloudRemoteEnabled === false, 'cloud remote default off');
  assert(status.cloudRemote?.productClaimSupported === false, 'no chatgpt claim');
  assert(status.localHttpEnabled === true, 'local http on');

  const createRes = await fetch(`${base}/api/v1/ai/aiberto-mcp/connections`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: 'Live Host Probe',
      claimedClientType: 'unknown',
      transport: 'streamable-http',
      mode: 'write',
    }),
  });
  assert(createRes.status === 201, `create ${createRes.status}`);
  const created = await createRes.json();
  const token = created.token;
  const connectionId = created.connection.id;
  assert(typeof token === 'string', 'token');

  const readConn = await fetch(`${base}/api/v1/ai/aiberto-mcp/connections`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: 'Read Only',
      claimedClientType: 'cursor',
      transport: 'streamable-http',
      mode: 'read',
    }),
  });
  const readCreated = await readConn.json();
  const readToken = readCreated.token;

  async function mcpClient(bearer) {
    const client = new Client({ name: 'live-host-self-test', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${bearer}` } },
    });
    await client.connect(transport);
    return client;
  }

  const client = await mcpClient(token);
  const listed = await client.listTools();
  assert((listed.tools?.length ?? 0) > 0, 'tool discovery');

  const listCall = await client.callTool({
    name: 'character.list',
    arguments: {},
  });
  assert(!listCall.isError, `character.list error ${JSON.stringify(listCall)}`);

  const activityBefore = await fetch(`${base}/api/v1/ai/aiberto-mcp/activity`);
  const activityJson = await activityBefore.json();
  assert(Array.isArray(activityJson.events), 'activity events');
  assert(
    activityJson.events.some((e) => e.toolId === 'character.list'),
    'activity recorded character.list',
  );

  const readClient = await mcpClient(readToken);
  const denied = await readClient.callTool({
    name: 'character.create',
    arguments: { name: 'MCP-Test-Character-Do-Not-Keep' },
  });
  assert(denied.isError === true || /forbid|denied|permission|read/i.test(JSON.stringify(denied)), 'write denied on read conn');

  await readClient.close();
  await client.close();

  const rev = await fetch(`${base}/api/v1/ai/aiberto-mcp/connections/${connectionId}`, {
    method: 'DELETE',
  });
  assert(rev.ok, `revoke ${rev.status}`);

  let revokedFailed = false;
  try {
    const dead = await mcpClient(token);
    await dead.listTools();
    await dead.close();
  } catch {
    revokedFailed = true;
  }
  if (!revokedFailed) {
    // Some transports return empty/error payload without throw — probe HTTP.
    const probe = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${token}`,
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'revoke-probe', version: '1.0.0' },
        },
      }),
    });
    assert(probe.status === 401, `revoked token HTTP ${probe.status}`);
    revokedFailed = true;
  }
  assert(revokedFailed, 'revoked token denied');

  // Restart host — same data dir must keep connections schema usable.
  await host.stop();
  const host2 = createHost({
    SAGATREE_DATA_DIR: dataDir,
    SAGATREE_PORT: String(port + 1),
    SAGATREE_HOST: '127.0.0.1',
  });
  await host2.start();
  try {
    const after = await fetch(`http://127.0.0.1:${port + 1}/api/v1/ai/aiberto-mcp/connections`);
    assert(after.ok, 'connections after restart');
    const rows = await after.json();
    assert(Array.isArray(rows.connections), 'connections list');
  } finally {
    await host2.stop();
  }
} finally {
  try {
    await host.stop();
  } catch {
    /* already stopped */
  }
  rmSync(dataDir, { recursive: true, force: true });
}

console.log('aiberto-mcp-live-host.self-test: PASS');
