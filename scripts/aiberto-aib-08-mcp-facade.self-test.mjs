#!/usr/bin/env node
/**
 * AIB-08 self-test (#1131 / T-009) — MCP facade over the same AIBERTO_TOOL_REGISTRY.
 * Location: scripts/aiberto-aib-08-mcp-facade.self-test.mjs
 *
 * Tests real SQLite migrations (incl. 0042) + Hono HTTP routes:
 * - SAGATREE_MCP_ENABLED default OFF -> 503 FLAG_DISABLED
 * - Zero cookie passthrough: valid session headers WITHOUT Bearer -> 401 UNAUTHENTICATED
 * - Token management rejects MCP Bearer tokens (403 BEARER_NOT_ALLOWED)
 * - Plaintext token returned ONCE; DB stores SHA-256 hash only; list omits token_hash
 * - Cross-owner cannot list or revoke another user's token
 * - MCP tools = strict subset of AIBERTO_TOOL_REGISTRY (app.navigate excluded)
 * - initialize, notifications/initialized (202), ping, tools/list, tools/call
 * - Out-of-scope tool -> SCOPE_DENIED
 * - Cross-owner character.get via MCP -> FORBIDDEN (identical policy semantics)
 * - Write tool (inventory.add) via MCP -> creates pending proposal ONLY (zero auto-commit)
 * - Expired token -> 401; Revoked token -> immediate 401
 * - CORS preflight allows authorization header
 * - In-app /api/v1/ai/aiberto-tools/* remains unchanged
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { Hono } from 'hono';

const root = new URL('..', import.meta.url).pathname;

function check(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

console.log('AIB-08: static checks (CORS, docs, bridge)…');
const corsSrc = readFileSync(join(root, 'server/src/http/cors.ts'), 'utf8');
check(
  /Access-Control-Allow-Headers.*authorization/i.test(corsSrc),
  'CORS preflight allows authorization header',
);
const docsSrc = readFileSync(join(root, 'docs/mcp-setup.md'), 'utf8');
check(docsSrc.includes('Antigravity') && docsSrc.includes('Claude') && docsSrc.includes('Grok Build'), 'setup docs cover Antigravity, Claude, Grok Build');
const bridgeSrc = readFileSync(join(root, 'scripts/sagatree-mcp-bridge.mjs'), 'utf8');
check(bridgeSrc.includes('Authorization: `Bearer'), 'bridge sends Bearer token');
check(!/cookie/i.test(bridgeSrc.replace(/Never reads or forwards browser cookies/i, '')), 'bridge never handles cookies');

const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { createCharacterPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/character/index.ts')).href
);
const { createInventoryPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/inventory/index.ts')).href
);
const { createPermissionsPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/permissions/index.ts')).href
);
const { createWorldPorts, createSqliteWorldWriteStore } = await import(
  pathToFileURL(join(root, 'server/src/modules/world/index.ts')).href
);
const { createSqliteWorldReadStore } = await import(
  pathToFileURL(join(root, 'server/src/repositories/world/sqlite-world-read-store.ts')).href
);
const {
  AIBERTO_TOOL_REGISTRY,
  createAibertoToolsUseCases,
} = await import(pathToFileURL(join(root, 'server/src/application/aiberto-tools/index.ts')).href);
const {
  createMcpFacadeUseCases,
  getMcpExposableToolIds,
  isMcpFacadeEnabled,
} = await import(pathToFileURL(join(root, 'server/src/application/mcp/index.ts')).href);
const { mountMcpHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/mcp-routes.ts')).href
);
const { mountAiHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/ai-routes.ts')).href
);

check(isMcpFacadeEnabled(() => undefined) === false, 'SAGATREE_MCP_ENABLED defaults OFF');
const exposable = getMcpExposableToolIds();
check(!exposable.includes('app.navigate'), 'app.navigate excluded from MCP');
check(
  exposable.every((id) => AIBERTO_TOOL_REGISTRY.some((t) => t.id === id && t.kind !== 'nav')),
  'MCP tools are strict subset of AIBERTO_TOOL_REGISTRY',
);

const work = mkdtempSync(join(tmpdir(), 'aib-08-mcp-facade-'));
let db = null;

try {
  mkdirSync(work, { recursive: true });
  const boot = bootstrapHostPersistence({
    dataDir: work,
    migrationsDir: join(root, 'server/migrations'),
  });
  check(boot.ok, `bootstrap persistence: ${boot.ok ? '' : boot.error}`);
  db = boot.db;

  const ownerId = '11111111-1111-4111-8111-111111111111';
  const strangerId = '22222222-2222-4222-8222-222222222222';
  const ownerActor = {
    kind: 'remote-account',
    actorId: ownerId,
    sessionId: 'sess-owner',
    email: 'owner@local.test',
    linkedSoloActorIds: [],
  };
  const strangerActor = {
    kind: 'remote-account',
    actorId: strangerId,
    sessionId: 'sess-stranger',
    email: 'stranger@local.test',
    linkedSoloActorIds: [],
  };

  const permissions = createPermissionsPorts(db);
  const world = createWorldPorts({
    authorize: (op, a, r) => permissions.authorize(op, a, r),
    store: createSqliteWorldReadStore(db),
    writeStore: createSqliteWorldWriteStore(db),
    db,
  });
  const character = createCharacterPorts(db);
  const inventory = createInventoryPorts({
    db,
    world: { canReadWorldProfile: () => false, canEditWorldProfile: () => false },
    character: {
      getOwned: (actorId, characterId) =>
        character.getOwnedInventoryColumns(actorId, characterId),
      putOwned: (actorId, characterId, json, ver, updatedAt, revalidate, afterUpdate) =>
        character.putOwnedInventoryColumns(
          actorId,
          characterId,
          json,
          ver,
          updatedAt,
          revalidate,
          afterUpdate,
        ),
    },
  });

  const ownerPc = character.seedPcForTests({
    ownerUserId: ownerId,
    name: 'Lyra',
    sheetStatus: 'complete',
  });
  const strangerPc = character.seedPcForTests({
    ownerUserId: strangerId,
    name: 'Vex',
    sheetStatus: 'complete',
  });
  const sword = inventory.seedStandardDefinitionForTests({
    name: 'Langschwert',
    payload: { type: 'weapon', load: 1, cost: 2 },
  });

  let currentNowMs = Date.parse('2026-12-23T21:00:00.000Z');
  const envMap = new Map();
  const aibertoTools = createAibertoToolsUseCases({
    envGet: (k) => envMap.get(k),
    authorize: (a) => permissions.authorize('aiberto.tools', a, {}),
    authorizeWorldRead: (a, r) => permissions.authorize('world.read', a, r),
    character,
    inventory,
    world,
    session: null,
    db,
    now: () => new Date(currentNowMs),
    budgetPerMinute: 60,
  });
  const mcp = createMcpFacadeUseCases({
    envGet: (k) => envMap.get(k),
    db,
    aibertoTools,
    resolveLinkedSoloActorIds: () => [],
    now: () => new Date(currentNowMs),
    budgetPerMinute: 60,
  });

  const identity = {
    resolveSoloActor: () => ({ kind: 'solo-local', actorId: ownerId }),
    resolveRemoteSession: async (headers) => {
      const origin = headers.get('origin');
      if (origin && origin !== 'http://localhost') {
        return { ok: false, code: 'ORIGIN_DENIED' };
      }
      const who = headers.get('x-test-actor');
      if (who === 'owner') return { ok: true, actor: ownerActor };
      if (who === 'stranger') return { ok: true, actor: strangerActor };
      return { ok: false, code: 'UNAUTHENTICATED' };
    },
    linkSoloToRemoteAccount: () => ({ ok: false, error: 'unsupported' }),
  };

  const app = new Hono();
  mountAiHttpRoutes(app, {
    identity,
    hostMode: 'remote',
    credentials: {
      list: async () => ({ ok: false, status: 503, error: 'unused' }),
      upsert: async () => ({ ok: false, status: 503, error: 'unused' }),
      refresh: async () => ({ ok: false, status: 503, error: 'unused' }),
      delete: async () => ({ ok: false, status: 503, error: 'unused' }),
      listModels: async () => ({ ok: false, status: 503, error: 'unused' }),
    },
    ollama: {
      get: async () => ({ ok: false, status: 503, error: 'unused' }),
      upsert: async () => ({ ok: false, status: 503, error: 'unused' }),
      test: async () => ({ ok: false, status: 503, error: 'unused' }),
      listModels: async () => ({ ok: false, status: 503, error: 'unused' }),
      clear: async () => ({ ok: false, status: 503, error: 'unused' }),
    },
    aibertoTools,
  });
  mountMcpHttpRoutes(app, { identity, hostMode: 'remote', mcp });

  const mcpCall = (body, headers = {}) =>
    app.request('http://localhost/api/v1/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Host: 'localhost', ...headers },
      body: JSON.stringify(body),
    });

  console.log('AIB-08: flag default OFF + no cookie passthrough…');
  check((await mcpCall({ jsonrpc: '2.0', id: 1, method: 'ping' })).status === 503, 'flag OFF -> 503');

  envMap.set('SAGATREE_MCP_ENABLED', '1');
  const cookieOnly = await mcpCall(
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { 'x-test-actor': 'owner', Cookie: 'better-auth.session_token=fake', Origin: 'http://localhost' },
  );
  check(cookieOnly.status === 401, 'cookie/session WITHOUT Bearer -> 401 UNAUTHENTICATED');
  check(cookieOnly.headers.get('www-authenticate')?.includes('Bearer'), 'WWW-Authenticate: Bearer present');

  console.log('AIB-08: token lifecycle + SHA-256 hashing + cross-owner isolation…');
  // Reject nav scope at token creation
  const badScopeRes = await app.request('http://localhost/api/v1/mcp/tokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Host: 'localhost',
      Origin: 'http://localhost',
      'x-test-actor': 'owner',
    },
    body: JSON.stringify({ label: 'Bad', scopes: ['app.navigate'] }),
  });
  check(badScopeRes.status === 400, 'app.navigate scope rejected on token creation');

  const createRes = await app.request('http://localhost/api/v1/mcp/tokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Host: 'localhost',
      Origin: 'http://localhost',
      'x-test-actor': 'owner',
    },
    body: JSON.stringify({
      label: 'Owner Agent',
      scopes: ['character.list', 'character.get', 'inventory.add'],
      ttlDays: 1,
    }),
  });
  check(createRes.status === 201, 'create token -> 201');
  const created = await createRes.json();
  const token = created.token;
  const tokenId = created.record.id;
  check(typeof token === 'string' && token.startsWith('st_mcp_'), 'token has st_mcp_ prefix');

  // DB holds hash only (never plaintext)
  const rawTokenRow = db.prepare(`SELECT * FROM mcp_delegation_tokens WHERE id = ?`).get(tokenId);
  check(rawTokenRow.token_hash !== token && !JSON.stringify(rawTokenRow).includes(token), 'plaintext token NOT in SQLite');

  // Bearer token rejected on token management routes + Cache-Control: no-store
  const bearerOnTokens = await app.request('http://localhost/api/v1/mcp/tokens', {
    headers: { Host: 'localhost', Authorization: `Bearer ${token}` },
  });
  check(bearerOnTokens.status === 403, 'MCP Bearer token denied on /api/v1/mcp/tokens');
  const anyBearerOnPost = await app.request('http://localhost/api/v1/mcp/tokens', {
    method: 'POST',
    headers: { Host: 'localhost', Origin: 'http://localhost', Authorization: 'Bearer other-token' },
    body: 'not-json',
  });
  check(anyBearerOnPost.status === 403, 'arbitrary Bearer denied BEFORE body parse on POST /api/v1/mcp/tokens');
  check(createRes.headers.get('cache-control') === 'no-store', 'Cache-Control: no-store on token creation');

  // GET /api/v1/mcp -> 405 Method Not Allowed
  const getMcpRes = await app.request('http://localhost/api/v1/mcp', {
    method: 'GET',
    headers: { Host: 'localhost', Authorization: `Bearer ${token}` },
  });
  check(getMcpRes.status === 405 && getMcpRes.headers.get('allow') === 'POST', 'GET /api/v1/mcp -> 405 Allow: POST');

  // List omits tokenHash
  const listRes = await app.request('http://localhost/api/v1/mcp/tokens', {
    headers: { Host: 'localhost', 'x-test-actor': 'owner' },
  });
  const listJson = await listRes.json();
  check(
    listRes.status === 200 &&
      listJson.tokens.length === 1 &&
      !('tokenHash' in listJson.tokens[0]) &&
      !('token_hash' in listJson.tokens[0]),
    'token list omits hash',
  );

  // Stranger cannot list or revoke owner token
  const strangerList = await (
    await app.request('http://localhost/api/v1/mcp/tokens', {
      headers: { Host: 'localhost', 'x-test-actor': 'stranger' },
    })
  ).json();
  check(strangerList.tokens.length === 0, 'stranger cannot see owner tokens');
  const strangerRevoke = await app.request(`http://localhost/api/v1/mcp/tokens/${tokenId}`, {
    method: 'DELETE',
    headers: { Host: 'localhost', Origin: 'http://localhost', 'x-test-actor': 'stranger' },
  });
  check(strangerRevoke.status === 404, 'stranger cannot revoke owner token');

  console.log('AIB-08: JSON-RPC handshake, tools/list, scope & policy parity…');
  const authHdr = { Authorization: `Bearer ${token}` };

  const initJson = await (
    await mcpCall(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      authHdr,
    )
  ).json();
  check(initJson.result?.serverInfo?.name === 'sagatree-mcp', 'initialize serverInfo');

  const notifRes = await mcpCall(
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    authHdr,
  );
  check(notifRes.status === 202, 'notifications/initialized -> 202');

  const notifWithIdRes = await mcpCall(
    { jsonrpc: '2.0', id: 99, method: 'notifications/initialized' },
    authHdr,
  );
  check(notifWithIdRes.status === 400, 'notifications/initialized WITH id -> 400 -32600');

  const badIdRes = await mcpCall(
    { jsonrpc: '2.0', id: { bad: true }, method: 'ping' },
    authHdr,
  );
  check(badIdRes.status === 400, 'invalid JSON-RPC id type -> 400 -32600');

  const badParamsJson = await (
    await mcpCall({ jsonrpc: '2.0', id: 100, method: 'ping', params: ['not-obj'] }, authHdr)
  ).json();
  check(badParamsJson.error?.code === -32602, 'non-object params -> -32602');

  const wrongCtRes = await app.request('http://localhost/api/v1/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', Host: 'localhost', ...authHdr },
    body: '{}',
  });
  check(wrongCtRes.status === 415, 'non-JSON Content-Type -> 415');

  // Defense-in-depth: app.navigate blocked on channel:'mcp'
  const navDirect = await aibertoTools.invoke(
    ownerActor,
    { toolId: 'app.navigate', args: { route: 'library' } },
    { channel: 'mcp' },
  );
  check(navDirect.status === 'error' && navDirect.code === 'TOOL_UNKNOWN', 'app.navigate blocked on channel:mcp');

  const pingJson = await (
    await mcpCall({ jsonrpc: '2.0', id: 2, method: 'ping' }, authHdr)
  ).json();
  check(pingJson.result && typeof pingJson.result === 'object', 'ping ok');

  // Write tool hidden in tools/list until write flag + allowlist enabled
  const listToolsOff = await (
    await mcpCall({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, authHdr)
  ).json();
  const namesOff = listToolsOff.result.tools.map((t) => t.name);
  check(
    namesOff.includes('character.list') &&
      namesOff.includes('character.get') &&
      !namesOff.includes('inventory.add') &&
      !namesOff.includes('world.get'),
    'tools/list honors both token scopes and write flags',
  );

  // In-app read endpoint stays disabled when AIBERTO_TOOLS_READ_ENABLED is off
  const inAppCaps = await app.request('http://localhost/api/v1/ai/aiberto-tools/capabilities', {
    headers: { Host: 'localhost', 'x-test-actor': 'owner' },
  });
  check(inAppCaps.status === 503, 'in-app path stays unchanged (503 when read flag off)');

  // Read via MCP works under SAGATREE_MCP_ENABLED=1 with identical owner scoping
  const charListRes = await (
    await mcpCall(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'character.list', arguments: {} } },
      authHdr,
    )
  ).json();
  const chars = JSON.parse(charListRes.result.content[0].text).characters;
  check(chars.length === 1 && chars[0].id === ownerPc.id, 'MCP character.list returns only own PC');

  // Cross-owner character.get denied
  const crossOwnerRes = await (
    await mcpCall(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'character.get', arguments: { characterId: strangerPc.id } },
      },
      authHdr,
    )
  ).json();
  check(
    crossOwnerRes.result.isError === true &&
      JSON.parse(crossOwnerRes.result.content[0].text).code === 'FORBIDDEN',
    'MCP cross-owner character.get -> FORBIDDEN',
  );

  // Out-of-scope tool denied
  const outScopeRes = await (
    await mcpCall(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'inventory.list', arguments: { characterId: ownerPc.id } },
      },
      authHdr,
    )
  ).json();
  check(
    outScopeRes.result.isError === true &&
      JSON.parse(outScopeRes.result.content[0].text).code === 'SCOPE_DENIED',
    'out-of-scope tool call -> SCOPE_DENIED',
  );

  // Write tool via MCP creates pending proposal ONLY (never mutates DB inventory)
  envMap.set('AIBERTO_TOOLS_WRITE_ENABLED', '1');
  envMap.set('AIBERTO_TOOLS_WRITE_ALLOWLIST', 'inventory.add');
  const writeRes = await (
    await mcpCall(
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'inventory.add',
          arguments: { characterId: ownerPc.id, definitionId: sword.id, quantity: 1 },
        },
      },
      authHdr,
    )
  ).json();
  const writePayload = JSON.parse(writeRes.result.content[0].text);
  check(
    writePayload.status === 'proposed' &&
      writePayload.requiresConfirmation === true &&
      !('nonce' in writePayload.proposal),
    'MCP write tool creates pending proposal only and WITHHOLDS confirmation nonce',
  );
  check(
    Object.keys(inventory.getOwnedInventory(ownerId, ownerPc.id).value?.inventory?.instances ?? {}).length === 0,
    'MCP write tool did NOT auto-commit inventory mutation',
  );
  // Owner can dismiss MCP-created proposal from real browser session (while another MCP session cannot)
  const mcpDismissBlocked = await aibertoTools.dismissProposal(
    { ...ownerActor, sessionId: 'mcp:other-token' },
    { proposalId: writePayload.proposal.proposalId },
  );
  check(mcpDismissBlocked.status === 'error' && mcpDismissBlocked.httpStatus === 403, 'MCP session cannot dismiss MCP proposal');
  const browserDismissOk = await aibertoTools.dismissProposal(
    ownerActor,
    { proposalId: writePayload.proposal.proposalId },
  );
  check(browserDismissOk.status === 'ok', 'owner real browser session can dismiss MCP-created proposal');

  console.log('AIB-08: expiration & immediate revocation…');
  // Revoke immediately denies access
  const revokeRes = await app.request(`http://localhost/api/v1/mcp/tokens/${tokenId}`, {
    method: 'DELETE',
    headers: { Host: 'localhost', Origin: 'http://localhost', 'x-test-actor': 'owner' },
  });
  check(revokeRes.status === 200, 'owner revokes token -> 200');
  check(
    (await mcpCall({ jsonrpc: '2.0', id: 8, method: 'ping' }, authHdr)).status === 401,
    'revoked token immediately returns 401',
  );

  // Expired token denied
  const expCreate = await (
    await app.request('http://localhost/api/v1/mcp/tokens', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Host: 'localhost',
        Origin: 'http://localhost',
        'x-test-actor': 'owner',
      },
      body: JSON.stringify({ label: 'Short TTL', scopes: ['character.list'], ttlDays: 1 }),
    })
  ).json();
  currentNowMs += 2 * 24 * 60 * 60 * 1000;
  check(
    (
      await mcpCall(
        { jsonrpc: '2.0', id: 9, method: 'ping' },
        { Authorization: `Bearer ${expCreate.token}` },
      )
    ).status === 401,
    'expired token returns 401',
  );

  console.log('AIB-08 MCP facade self-test (T-009) passed.');
} finally {
  try {
    db?.close();
  } catch {
    /* ignore */
  }
  rmSync(work, { recursive: true, force: true });
}
