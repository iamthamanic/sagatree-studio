#!/usr/bin/env node
/**
 * aiberto-mcp-stdio — Local-First MCP stdio launcher (proxies to host Streamable HTTP).
 * Location: scripts/aiberto-mcp-stdio.mjs
 *
 * Requires a running SagaTree Host with `/mcp` and SAGATREE_MCP_TOKEN.
 * Does not duplicate tool business logic — one registry on the host.
 *
 * Env:
 *   SAGATREE_MCP_TOKEN  (required) Bearer token from Connection Manager
 *   SAGATREE_MCP_URL    (default http://127.0.0.1:8787/mcp)
 */
const token = process.env.SAGATREE_MCP_TOKEN?.trim();
const url = (process.env.SAGATREE_MCP_URL ?? 'http://127.0.0.1:8787/mcp').trim();

if (!token) {
  console.error(
    'aiberto-mcp-stdio: SAGATREE_MCP_TOKEN fehlt. Verbindung im SagaTree Connection Manager anlegen.',
  );
  process.exit(1);
}

const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { StreamableHTTPClientTransport } = await import(
  '@modelcontextprotocol/sdk/client/streamableHttp.js'
);
const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');

const remote = new Client({ name: 'sagatree-mcp-stdio-bridge', version: '2.0.0' });
const httpTransport = new StreamableHTTPClientTransport(new URL(url), {
  requestInit: {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  },
});

try {
  await remote.connect(httpTransport);
} catch (err) {
  console.error(
    'aiberto-mcp-stdio: Host MCP nicht erreichbar. SagaTree Studio/Host starten und Token prüfen.',
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
}

const listed = await remote.listTools();
const tools = listed.tools ?? [];
if (tools.length === 0) {
  console.error('aiberto-mcp-stdio: Host lieferte keine Tools.');
  process.exit(1);
}

const local = new McpServer({ name: 'sagatree-aiberto', version: '2.0.0' });

for (const tool of tools) {
  const name = tool.name;
  const description = tool.description ?? name;
  // Empty input shape: host Zod remains the authority after forward.
  local.tool(name, description, {}, async (args) => {
    const result = await remote.callTool({
      name,
      arguments: args && typeof args === 'object' ? args : {},
    });
    return result;
  });
}

const stdio = new StdioServerTransport();
await local.connect(stdio);
