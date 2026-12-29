/**
 * Central "Secure by Default" regression suite for SagaTree Host (#1494).
 * Covers:
 *  1. Static security guardrails (VITE_*, XSS/eval sinks, API fs/internal imports, SQL `${...}` interpolation)
 *  2. Declarative route-registry security policy 1:1 coverage + exhaustive unauth fail-closed + security headers
 *  3. Trusted-proxy right-side X-Forwarded-For anti-spoofing
 *  4. Persistent SQLite IP rate-limit + cross-IP per-account exponential lockout + >16 KiB sign-in 413
 *  5. 403/404 IDOR checks + client body.role / claimedRole / claimedOwnerUserId ignored
 *  6. validatedUpload / LocalAssetStore fake Content-Type & active markup rejection + attachment header
 *  7. Bounded JSON payload rejection on catalog, item-thumbnail, saga-definition & world-atlas routes
 * Location: server/src/__tests__/security-guardrails.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';

import { checkSecurityGuardrails } from '../../../scripts/security-guardrails-check.mjs';
import { openHostDatabase } from '../persistence/open-database.ts';
import { runMigrations } from '../persistence/migration-runner.ts';
import { resolveClientIpFromHeaders } from '../http/request-security.ts';
import { wrapCookieAuthHandler } from '../auth/wrap-auth-handler.ts';
import {
  HOST_ROUTE_SECURITY_POLICIES,
  validateRouteSecurityCoverage,
} from '../http/route-registry.ts';
import { createAssetPorts, validatedUpload } from '../assets/index.ts';
import { mountAssetHttpRoutes } from '../api/asset-routes.ts';
import { mountCatalogHttpRoutes } from '../api/catalog-routes.ts';
import { mountItemThumbnailHttpRoutes } from '../api/item-thumbnail-routes.ts';
import { mountSagaDefinitionHttpRoutes } from '../api/saga-definition-routes.ts';
import { mountWorldAtlasHttpRoutes } from '../api/world-atlas-routes.ts';
import { createHostApi } from '../api/create-app.ts';
import { createHealthUseCase } from '../application/health/index.ts';
import { createOpsPorts } from '../modules/ops/index.ts';
import { createPermissionsPorts } from '../modules/permissions/index.ts';
import { createIdentityPorts } from '../modules/identity/index.ts';
import { createTransportUseCase } from '../application/transport/index.ts';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const MIGRATIONS_DIR = join(REPO_ROOT, 'server/migrations');

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_GLB = new Uint8Array([
  0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00, 0x0c, 0x00, 0x00, 0x00,
]);

function makeMockReq(opts: {
  method?: string;
  url?: string;
  ip?: string;
  body?: unknown;
  rawBody?: Buffer;
}) {
  const payload =
    opts.rawBody !== undefined
      ? opts.rawBody
      : opts.body === undefined
        ? Buffer.alloc(0)
        : Buffer.from(JSON.stringify(opts.body), 'utf8');
  const stream = Readable.from(payload.length > 0 ? [payload] : []);
  return Object.assign(stream, {
    method: opts.method ?? 'POST',
    url: opts.url ?? '/api/auth/sign-in/email',
    httpVersion: '1.1',
    httpVersionMajor: 1,
    httpVersionMinor: 1,
    headers: {
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
      'content-length': String(payload.byteLength),
    },
    rawHeaders: [] as string[],
    socket: { remoteAddress: opts.ip ?? '198.51.100.1' },
  });
}

function makeMockRes() {
  let statusCode = 200;
  const headers = new Map<string, unknown>();
  const chunks: Buffer[] = [];
  const res = {
    body: '',
    headersSent: false,
    writableEnded: false,
    get statusCode() {
      return statusCode;
    },
    set statusCode(v: number) {
      statusCode = v;
    },
    getHeader(name: string) {
      return headers.get(String(name).toLowerCase());
    },
    setHeader(name: string, value: unknown) {
      headers.set(String(name).toLowerCase(), value);
      return res;
    },
    writeHead(
      code: number,
      reasonOrHeaders?: string | Record<string, unknown>,
      maybeHeaders?: Record<string, unknown>,
    ) {
      statusCode = code;
      res.headersSent = true;
      const hdrs =
        typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null
          ? reasonOrHeaders
          : maybeHeaders;
      if (hdrs && typeof hdrs === 'object' && !Array.isArray(hdrs)) {
        for (const [k, v] of Object.entries(hdrs)) headers.set(k.toLowerCase(), v);
      }
      return res;
    },
    write(chunk: unknown) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    },
    end(chunk?: unknown) {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      res.writableEnded = true;
      res.body = Buffer.concat(chunks).toString('utf8');
      return res;
    },
  };
  return res;
}

function openTempDb(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const dataDir = join(dir, 'data');
  mkdirSync(dataDir);
  const opened = openHostDatabase(join(dataDir, 'host.sqlite'));
  runMigrations({ db: opened.db, dataDir, migrationsDir: MIGRATIONS_DIR });
  return {
    dir,
    dataDir,
    db: opened.db,
    close() {
      try {
        opened.db.close();
      } catch {
        /* ignore */
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function makeStubApi(overrides: Record<string, unknown> = {}) {
  const truthyStub = () => new Proxy({}, { get: () => () => ({ ok: false, error: 'stub-denied' }) });
  return createHostApi({
    health: createHealthUseCase({ readiness: () => ({ ready: true, checks: {} }) }),
    ops: createOpsPorts({ isReady: () => true, acceptMutations: () => true }),
    permissions: createPermissionsPorts(null),
    identity: {
      ...createIdentityPorts('solo-1', { auth: null, origin: null, trustedOrigins: [] }, tmpdir()),
      resolveRemoteSession: async () => ({ ok: false as const, code: 'UNAUTHENTICATED' as const }),
    },
    transport: createTransportUseCase({}),
    hostMode: 'remote',
    recordPing: () => ({ ok: true }),
    tryAuthorizedProjectTouch: () => ({ ok: true, mutated: false }),
    tryAuthorizedWorldTouch: () => ({ ok: true, mutated: false }),
    realtime: truthyStub(),
    runtimeStream: truthyStub(),
    lobbyReady: truthyStub(),
    aiCredentials: truthyStub(),
    aiOllama: truthyStub(),
    characterLore: truthyStub(),
    aibertoAsk: truthyStub(),
    aibertoTools: truthyStub(),
    mcp: { isEnabled: () => true, authenticateBearer: () => null },
    lookReferenceAnalysis: truthyStub(),
    characterAvatarMeshy: truthyStub(),
    sessionRecapGenerate: truthyStub(),
    sessionMediaToken: truthyStub(),
    itemThumbnail: { publicActivationAuthorized: true },
    itemModel3d: { publicActivationAuthorized: true },
    character: truthyStub(),
    world: truthyStub(),
    npcCreature: truthyStub(),
    look: truthyStub(),
    inventory: truthyStub(),
    project: truthyStub(),
    sessionInfra: truthyStub(),
    projectInfra: truthyStub(),
    sagaInfra: truthyStub(),
    assets: truthyStub(),
    marketplace: truthyStub(),
    rulesets: truthyStub(),
    userProfile: truthyStub(),
    lorekeeper: truthyStub(),
    ...overrides,
  } as Parameters<typeof createHostApi>[0]);
}

test('static security-guardrails-check passes on repository', () => {
  const result = checkSecurityGuardrails(REPO_ROOT);
  assert.deepEqual(result.violations, []);
  assert.ok(result.counts.serverFilesScanned >= 50);
});

test('static security-guardrails-check blocks VITE secrets, XSS sinks, API fs imports, and unsafe SQL templates', () => {
  const fx = mkdtempSync(join(tmpdir(), 'sec-guard-fx-'));
  try {
    mkdirSync(join(fx, 'src'), { recursive: true });
    mkdirSync(join(fx, 'server/src/api'), { recursive: true });
    mkdirSync(join(fx, 'server/src/modules/bad'), { recursive: true });
    writeFileSync(join(fx, 'src/bad.ts'), "const k = import.meta.env.VITE_OPENAI_API_KEY;\n");
    writeFileSync(join(fx, 'src/xss.ts'), 'el.innerHTML = userInput;\n');
    writeFileSync(join(fx, 'src/eval.ts'), 'const fn = new Function("return 1");\n');
    writeFileSync(join(fx, 'server/src/api/bad.ts'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('/tmp/x', 'y');\n");
    writeFileSync(
      join(fx, 'server/src/modules/bad/repo.ts'),
      'db.prepare(`SELECT * FROM users WHERE id = ${userId}`).get();\n',
    );
    const { violations } = checkSecurityGuardrails(fx);
    const rules = violations.map((v) => v.rule).join('\n');
    assert.match(rules, /VITE_OPENAI_API_KEY/);
    assert.match(rules, /innerHTML/);
    assert.match(rules, /new Function/);
    assert.match(rules, /direct fs import/);
    assert.match(rules, /direct fs write/);
    assert.match(rules, /unsafe SQL template interpolation/);
  } finally {
    rmSync(fx, { recursive: true, force: true });
  }
});

test('route-registry security policies cover 100% of mounted routes and fail closed unauthenticated', async () => {
  const app = makeStubApi();
  const mountedKeys = [
    ...new Set(app.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`)),
  ].sort();
  const coverage = validateRouteSecurityCoverage(mountedKeys);
  assert.deepEqual(coverage.missing, [], `missing policies: ${coverage.missing.join(', ')}`);
  assert.deepEqual(coverage.stale, [], `stale policies: ${coverage.stale.join(', ')}`);
  assert.deepEqual(coverage.invalid, [], `invalid policies: ${coverage.invalid.join(', ')}`);

  for (const key of mountedKeys) {
    const [method, rawPath] = key.split(' ');
    const concretePath = (rawPath ?? '/').replace(/:[^/]+/g, 'test-id').replace(/\*/g, 'test');
    const init: RequestInit = { method };
    if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
      init.headers = { 'content-type': 'application/json' };
      init.body = '{}';
    }
    const res = await app.request(concretePath, init);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', `${key} missing nosniff`);
    assert.equal(res.headers.get('x-frame-options'), 'DENY', `${key} missing X-Frame-Options`);
    assert.equal(
      res.headers.get('content-security-policy'),
      "default-src 'none'; frame-ancestors 'none'",
      `${key} missing CSP`,
    );
    const policy = HOST_ROUTE_SECURITY_POLICIES[key]!;
    if (policy.access === 'public') continue;
    assert.ok(
      [400, 401, 403, 415, 422].includes(res.status),
      `${key} must fail closed unauthenticated (got ${res.status})`,
    );
  }
});

test('resolveClientIpFromHeaders uses right-side trusted proxy hop and ignores spoofed left entries', () => {
  const h = new Headers({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 203.0.113.9' });
  assert.equal(resolveClientIpFromHeaders(h, '127.0.0.1', true, 1), '203.0.113.9');
  assert.equal(resolveClientIpFromHeaders(h, '127.0.0.1', true, 2), '5.6.7.8');
  assert.equal(resolveClientIpFromHeaders(h, '127.0.0.1', false, 1), '127.0.0.1');
  assert.equal(
    resolveClientIpFromHeaders({ 'X-Forwarded-For': ['10.0.0.1', '198.51.100.7'] }, '127.0.0.1', true, 1),
    '198.51.100.7',
  );
  assert.equal(
    resolveClientIpFromHeaders({ 'x-forwarded-for': '   ', 'x-real-ip': '9.9.9.9' }, '127.0.0.1', true, 1),
    '127.0.0.1',
  );
});

test('wrapCookieAuthHandler persists SQLite IP limits, cross-IP exponential lockout, and rejects >16 KiB sign-in', async () => {
  const ctx = openTempDb('sec-auth-');
  const prevMax = process.env.SAGATREE_AUTH_RATE_LIMIT_MAX;
  process.env.SAGATREE_AUTH_RATE_LIMIT_MAX = '4';
  try {
    let now = 1_700_000_000_000;
    const inner = async (_req: unknown, res: { writeHead: (c: number, h: Record<string, string>) => void; end: (b: string) => void }) => {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'invalid' }));
    };

    const h1 = wrapCookieAuthHandler(inner as never, 'http://localhost:3000', { db: ctx.db, now: () => now });
    for (let i = 0; i < 4; i += 1) {
      const res = makeMockRes();
      await h1(makeMockReq({ ip: '198.51.100.10', body: { email: 'a@test.local', password: 'bad' } }) as never, res as never);
      assert.equal(res.statusCode, 401);
    }

    // Recreate handler against same SQLite DB (simulates restart): 5th call from same IP still blocked.
    const h2 = wrapCookieAuthHandler(inner as never, 'http://localhost:3000', { db: ctx.db, now: () => now });
    const ipBlocked = makeMockRes();
    await h2(makeMockReq({ ip: '198.51.100.10', body: { email: 'other@test.local', password: 'bad' } }) as never, ipBlocked as never);
    assert.equal(ipBlocked.statusCode, 429);

    // Non-401 (e.g. 400 validation) MUST NOT increment account lockout (prevents DoS lockout, #1494 H1).
    const h400 = wrapCookieAuthHandler(
      (async (_req: unknown, res: { writeHead: (c: number, h: Record<string, string>) => void; end: (b: string) => void }) => {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'bad-request' }));
      }) as never,
      'http://localhost:3000',
      { db: ctx.db, now: () => now },
    );
    for (let i = 0; i < 6; i += 1) {
      const res = makeMockRes();
      await h400(makeMockReq({ ip: `192.0.2.${i + 1}`, body: { email: 'innocent@test.local' } }) as never, res as never);
      assert.equal(res.statusCode, 400);
    }

    // 5th 401 failure for victim@test.local across distinct IPs triggers account lockout.
    const victimResBodies: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = makeMockRes();
      await h2(makeMockReq({ ip: `203.0.113.${i + 1}`, body: { email: 'Victim@Test.Local', password: 'bad' } }) as never, res as never);
      assert.equal(res.statusCode, 401);
    }
    const lockedRes = makeMockRes();
    await h2(makeMockReq({ ip: '203.0.113.99', body: { email: 'victim@test.local', password: 'bad' } }) as never, lockedRes as never);
    assert.equal(lockedRes.statusCode, 429);
    victimResBodies.push(lockedRes.body);
    assert.equal(ipBlocked.body, victimResBodies[0], 'IP and account 429 bodies must match (no enumeration)');

    // Oversized sign-in JSON (> 16 KiB) fails closed with 413.
    const bigRes = makeMockRes();
    await h2(
      makeMockReq({ ip: '203.0.113.120', rawBody: Buffer.from(`{"email":"x@y.z","pad":"${'a'.repeat(17_000)}"}`) }) as never,
      bigRes as never,
    );
    assert.equal(bigRes.statusCode, 413);

    // After lockout expires, successful 2xx resets account failures.
    now += 60_000;
    const hOk = wrapCookieAuthHandler(
      (async (_req: unknown, res: { writeHead: (c: number, h: Record<string, string>) => void; end: (b: string) => void }) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, token: 'must-strip' }));
      }) as never,
      'http://localhost:3000',
      { db: ctx.db, now: () => now },
    );
    const okRes = makeMockRes();
    await hOk(makeMockReq({ ip: '203.0.113.130', body: { email: 'victim@test.local', password: 'ok' } }) as never, okRes as never);
    assert.equal(okRes.statusCode, 200);
    assert.equal(JSON.parse(okRes.body).token, undefined);

    // Real Node HTTP server check: handler using statusCode + setHeader + end() without explicit writeHead()
    // must still flush a valid HTTP status line & headers (Codex P2 regression test).
    const hImplicit = wrapCookieAuthHandler(
      ((_req: http.IncomingMessage, res: http.ServerResponse) => {
        res.statusCode = 201;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, token: 'strip-me' }));
      }) as never,
      'http://127.0.0.1',
      { db: ctx.db, now: () => now },
    );
    const srv = http.createServer((req, res) => {
      void hImplicit(req, res);
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    try {
      const addr = srv.address() as { port: number };
      const resp = await fetch(`http://127.0.0.1:${addr.port}/api/auth/get-session`);
      assert.equal(resp.status, 201);
      const parsed = (await resp.json()) as { ok: boolean; token?: string };
      assert.equal(parsed.ok, true);
      assert.equal(parsed.token, undefined);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  } finally {
    if (prevMax === undefined) delete process.env.SAGATREE_AUTH_RATE_LIMIT_MAX;
    else process.env.SAGATREE_AUTH_RATE_LIMIT_MAX = prevMax;
    ctx.close();
  }
});

test('IDOR denials (403/404) and body.role / claimedRole / claimedOwnerUserId ignored', async () => {
  const ctx = openTempDb('sec-idor-');
  try {
    const owner = { kind: 'remote-account' as const, actorId: 'user-owner', sessionId: 's1', email: null, linkedSoloActorIds: [] };
    const stranger = { kind: 'remote-account' as const, actorId: 'user-stranger', sessionId: 's2', email: null, linkedSoloActorIds: [] };
    const assets = createAssetPorts({
      dataDir: ctx.dataDir,
      db: ctx.db,
      authorize: (op, actor, res) => {
        if (op === 'asset.publish') return { allow: true };
        if (op === 'asset.read' && res?.assetId && actor.actorId === owner.actorId) return { allow: true };
        return { allow: false, reason: 'not-owner' };
      },
    });
    const pub = assets.publish(owner, { bytes: VALID_PNG, contentType: 'image/png' });
    assert.equal(pub.ok, true);
    if (!pub.ok) return;

    let currentActor = stranger;
    let touchCalled = false;
    const app = makeStubApi({
      identity: {
        ...createIdentityPorts('solo-1', { auth: null, origin: null, trustedOrigins: [] }, ctx.dataDir),
        resolveRemoteSession: async () => ({ ok: true as const, actor: currentActor }),
      },
      assets,
      tryAuthorizedProjectTouch: () => {
        touchCalled = true;
        return { ok: false as const, status: 403, error: 'FORBIDDEN' };
      },
      tryAuthorizedWorldTouch: () => ({ ok: false as const, status: 403, error: 'FORBIDDEN' }),
    });

    // Stranger cannot read owner's asset (403/404 IDOR defense)
    const idorAsset = await app.request(`/api/v1/assets/${pub.value.assetId}`);
    assert.ok(idorAsset.status === 403 || idorAsset.status === 404, `got ${idorAsset.status}`);

    // Stranger spoofing role / claimedRole / ownerUserId is denied 403 BEFORE handler runs
    const touch = await app.request('/api/project-touch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        projectId: 'proj-owner',
        role: 'admin',
        claimedRole: 'gm',
        ownerUserId: owner.actorId,
      }),
    });
    assert.equal(touch.status, 403);
    assert.equal(touchCalled, false);
    const touchJson = (await touch.json()) as { mutated: boolean; ignoredClaims?: { role: unknown } };
    assert.equal(touchJson.mutated, false);
    assert.equal(touchJson.ignoredClaims?.role, 'admin');

    const worldTouch = await app.request('/api/world-touch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ worldId: 'world-owner', role: 'owner', ownerUserId: owner.actorId }),
    });
    assert.equal(worldTouch.status, 403);

    // Owner can read own asset
    currentActor = owner;
    const ownAsset = await app.request(`/api/v1/assets/${pub.value.assetId}`);
    assert.equal(ownAsset.status, 200);
  } finally {
    ctx.close();
  }
});

test('validatedUpload, LocalAssetStore & asset-routes reject fake Content-Type/active markup and attach non-inline assets', async () => {
  assert.equal(validatedUpload({ bytes: Buffer.from('<script>1</script>'), contentType: 'text/plain', category: 'map-data' }).ok, false);
  assert.equal(validatedUpload({ bytes: Buffer.from('not png'), contentType: 'image/png', category: 'image' }).ok, false);
  assert.equal(validatedUpload({ bytes: VALID_PNG, contentType: 'image/png', category: 'image' }).ok, true);
  assert.equal(validatedUpload({ bytes: VALID_GLB, contentType: 'model/gltf-binary', category: 'model3d' }).ok, true);
  assert.equal(validatedUpload({ bytes: VALID_PNG, contentType: 'image/png', category: 'model3d' }).ok, false);
  assert.equal(validatedUpload({ bytes: VALID_PNG, contentType: 'image/png', category: 'toString' as never }).ok, false);
  assert.equal(validatedUpload({ bytes: Buffer.from('not a zip'), contentType: 'application/zip', category: 'map-data' }).ok, false);
  assert.equal(validatedUpload({ bytes: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]), contentType: 'application/zip', category: 'map-data' }).ok, true);
  // Valid PNG with XMP/XML metadata near start MUST pass (binary magic takes precedence, #1494 M6).
  const pngWithXmp = Buffer.concat([VALID_PNG, Buffer.from('<?xml version="1.0"?><x:xmpmeta/>')]);
  assert.equal(validatedUpload({ bytes: pngWithXmp, contentType: 'image/png', category: 'image' }).ok, true);

  const ctx = openTempDb('sec-assets-');
  try {
    const actor = { kind: 'remote-account' as const, actorId: 'u1', sessionId: 's1', email: null, linkedSoloActorIds: [] };
    const assets = createAssetPorts({ dataDir: ctx.dataDir, db: ctx.db, authorize: () => ({ allow: true }) });
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<script>alert(1)</script>', 'utf16le')]);
    assert.equal(assets.publish(actor, { bytes: utf16, contentType: 'text/plain' }).ok, false);
    assert.equal(assets.publish(actor, { bytes: Buffer.from('x'), contentType: 'image/svg+xml' }).ok, false);
    assert.equal(assets.publish(actor, { bytes: Buffer.from('fake'), contentType: 'image/png' }).ok, false);

    const app = new Hono();
    mountAssetHttpRoutes(app, {
      hostMode: 'remote',
      identity: { resolveRemoteSession: async () => ({ ok: true, actor }), resolveSoloActor: () => actor } as never,
      assets,
    });

    const bad = await app.request('/api/v1/assets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bytesBase64: Buffer.from('fake').toString('base64'), contentType: 'image/png' }),
    });
    assert.equal(bad.status, 400);

    const glb = await app.request('/api/v1/assets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        bytesBase64: Buffer.from(VALID_GLB).toString('base64'),
        contentType: 'model/gltf-binary',
        purpose: 'avatar-model',
      }),
    });
    assert.equal(glb.status, 201);
    const meta = (await glb.json()) as { assetId: string };
    const getGlb = await app.request(`/api/v1/assets/${meta.assetId}`);
    assert.equal(getGlb.status, 200);
    assert.equal(getGlb.headers.get('content-disposition'), 'attachment');
    assert.equal(getGlb.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    ctx.close();
  }
});

test('catalog, item-thumbnail, saga-definition & world-atlas routes reject oversized JSON payloads', async () => {
  const actor = { kind: 'remote-account' as const, actorId: 'u1', sessionId: 's1', email: null, linkedSoloActorIds: [] };
  const identity = { resolveRemoteSession: async () => ({ ok: true, actor }), resolveSoloActor: () => actor } as never;
  const noop = new Proxy({}, { get: () => () => ({ ok: false, error: 'noop' }) }) as never;

  const app = new Hono();
  mountCatalogHttpRoutes(app, { hostMode: 'remote', identity, marketplace: noop, rulesets: noop, userProfile: noop });
  mountItemThumbnailHttpRoutes(app, { hostMode: 'remote', identity, itemThumbnail: { publicActivationAuthorized: true } as never });
  mountSagaDefinitionHttpRoutes(app, { hostMode: 'remote', identity, sagaInfra: noop });
  mountWorldAtlasHttpRoutes(app, { hostMode: 'remote', identity, world: noop, assets: noop });

  const huge = (bytes: number) => JSON.stringify({ pad: 'a'.repeat(bytes) });
  const r1 = await app.request('/api/v1/marketplace/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: huge(1_100_000) });
  assert.ok(r1.status === 400 || r1.status === 413 || r1.status === 422, `catalog got ${r1.status}`);
  const r2 = await app.request('/api/v1/items/thumbnail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: huge(15 * 1024 * 1024) });
  assert.equal(r2.status, 413);
  const r3 = await app.request('/api/v1/saga-definitions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: huge(2_100_000) });
  assert.ok(r3.status === 400 || r3.status === 413 || r3.status === 422, `saga got ${r3.status}`);
  const r4 = await app.request('/api/v1/worlds/w-1/nodes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: huge(4_200_000) });
  assert.ok(r4.status === 400 || r4.status === 413 || r4.status === 422, `world-atlas got ${r4.status}`);
});
