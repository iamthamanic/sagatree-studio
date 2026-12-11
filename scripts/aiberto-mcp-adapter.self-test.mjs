#!/usr/bin/env node
/**
 * aiberto-mcp-adapter.self-test — registry → MCP tool surface (Phase 6).
 * Location: scripts/aiberto-mcp-adapter.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const sdk = await import('@modelcontextprotocol/sdk/server/mcp.js');
assert(typeof sdk.McpServer === 'function', 'McpServer export');

const adapterUrl = pathToFileURL(
  join(root, 'server/src/mcp/aiberto-mcp-adapter.ts'),
).href;
const toolsUrl = pathToFileURL(
  join(root, 'server/src/application/aiberto-tools/index.ts'),
).href;

const { createAibertoMcpServer, probeAibertoMcpRoundtrip } = await import(adapterUrl);
const { createAibertoToolsUseCases, AIBERTO_TOOL_IDS } = await import(toolsUrl);

const tools = createAibertoToolsUseCases({
  envGet: () => '1',
  authorize: () => ({ allow: true, reason: 'test' }),
  authorizeWorldRead: () => ({ allow: true, reason: 'test' }),
  budgetPerMinute: 60,
  character: {
    listOwnedCharacters: () => ({
      ok: true,
      value: [
        {
          id: '1',
          publicId: 'CH-AAAAA',
          name: 'Brenna',
          characterType: 'pc',
          sheetStatus: 'draft',
          level: 3,
          description: '',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    }),
    getOwnedCharacter: () => ({ ok: true, value: null }),
    createOwnedCharacter: () => ({ ok: false, error: 'unavailable' }),
    updateOwnedCharacter: () => ({ ok: false, error: 'unavailable' }),
  },
  inventory: {},
  world: { read: { listOwnedWorlds: () => ({ ok: true, value: [] }) } },
  project: null,
  session: null,
  npcCreature: null,
  look: null,
});

const actor = { kind: 'solo-local', actorId: 'solo-mcp' };
const server = createAibertoMcpServer({
  tools,
  resolveActor: () => actor,
});
assert(server, 'mcp server created');

const probe = await probeAibertoMcpRoundtrip({ tools, actor });
assert(probe.ok, 'probe ok');
assert(probe.toolCount === AIBERTO_TOOL_IDS.length, 'tool count matches registry');

console.log('aiberto-mcp-adapter.self-test: PASS');
