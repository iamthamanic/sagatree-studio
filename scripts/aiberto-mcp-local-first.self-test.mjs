#!/usr/bin/env node
/**
 * aiberto-mcp-local-first.self-test — store permissions + activity hub + adapter wiring.
 * Location: scripts/aiberto-mcp-local-first.self-test.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const migration = readFileSync(
  join(root, 'server/migrations/0041_aiberto_mcp_connections.sql'),
  'utf8',
);
const db = new DatabaseSync(':memory:');
db.exec(migration);

const storeMod = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-mcp/sqlite-store.ts')).href
);
const hubMod = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-mcp/activity-hub.ts')).href
);
const permMod = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-mcp/permissions.ts')).href
);
const adapterMod = await import(
  pathToFileURL(join(root, 'server/src/mcp/aiberto-mcp-adapter.ts')).href
);
const toolsMod = await import(
  pathToFileURL(join(root, 'server/src/application/aiberto-tools/index.ts')).href
);

const store = storeMod.createSqliteAibertoMcpStore(db);
const hub = hubMod.createAibertoMcpActivityHub();

const created = store.createConnection({
  ownerUserId: 'solo-1',
  displayName: 'Test Cursor',
  claimedClientType: 'cursor',
  transport: 'streamable-http',
  permissions: { mode: 'read', projectIds: [] },
});
assert(created.tokenPlaintext.length > 20, 'token plaintext');
assert(store.findByToken(created.tokenPlaintext)?.id === created.connection.id, 'find by token');

const writeDenied = permMod.authorizeMcpToolCall({
  permissions: { mode: 'read', projectIds: [] },
  toolId: 'character.create',
});
assert(!writeDenied.ok, 'read cannot write');

const readOk = permMod.authorizeMcpToolCall({
  permissions: { mode: 'read', projectIds: [] },
  toolId: 'character.list',
});
assert(readOk.ok, 'read can list');

let published = 0;
hub.subscribe('solo-1', () => {
  published += 1;
});
hub.markRunActive('solo-1', 'run-1');
assert(hub.activeRunCount('solo-1') === 1, 'active run');
hub.publish({
  eventId: 'e1',
  runId: 'run-1',
  ownerUserId: 'solo-1',
  connectionId: created.connection.id,
  claimedClientType: 'cursor',
  displayName: 'Test Cursor',
  transport: 'streamable-http',
  toolId: 'character.list',
  status: 'running',
  entityRefs: [],
  summary: null,
  errorCode: null,
  approvalStatus: null,
  startedAt: new Date().toISOString(),
  endedAt: null,
  durationMs: null,
});
assert(published === 1, 'hub publish');
hub.markRunDone('solo-1', 'run-1');

assert(store.revoke('solo-1', created.connection.id), 'revoke');
assert(store.findByToken(created.tokenPlaintext) == null, 'revoked token dead');

const tools = toolsMod.createAibertoToolsUseCases({
  envGet: () => '1',
  authorize: () => ({ allow: true, reason: 'test' }),
  authorizeWorldRead: () => ({ allow: true, reason: 'test' }),
  budgetPerMinute: 60,
  character: {
    listOwnedCharacters: () => ({ ok: true, value: [] }),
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

const actor = { kind: 'solo-local', actorId: 'solo-1' };
const server = adapterMod.createAibertoMcpServer({
  tools,
  resolveActor: () => actor,
});
assert(server, 'server');

console.log('aiberto-mcp-local-first.self-test: PASS');
