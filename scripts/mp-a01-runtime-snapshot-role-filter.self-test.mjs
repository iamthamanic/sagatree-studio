#!/usr/bin/env node
/**
 * mp-a01-runtime-snapshot-role-filter.self-test — Role-filtered runtime snapshots + negative canary (#1352).
 * Location: scripts/mp-a01-runtime-snapshot-role-filter.self-test.mjs
 *
 * Verifies:
 * 1. GET /api/v1/sessions/:sessionId/runtime strips gmOnly / gm_only / gmNotes / hiddenFromPlayers / secret
 *    for player and spectator roles (even when request tries to spoof role=gm).
 * 2. POST /api/v1/sessions/:sessionId/runtime/commands (and /runtime/presence) strips those fields
 *    for player and spectator roles.
 * 3. GM responses remain unchanged on both routes.
 * 4. Negative canary: with filterEnabled: false on session-infra-ports, the secretMarker() leaks;
 *    with filterEnabled: true (default), secretMarker() never leaks for player or spectator.
 */
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('..', import.meta.url).pathname;
const createHostUrl = pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href;
const authIndexUrl = pathToFileURL(join(root, 'server/src/auth/index.ts')).href;
const projectionsUrl = pathToFileURL(join(root, 'server/src/projections/index.ts')).href;
const openDbUrl = pathToFileURL(join(root, 'server/src/persistence/open-database.ts')).href;
const sessionModUrl = pathToFileURL(join(root, 'server/src/modules/session/index.ts')).href;
const permissionsModUrl = pathToFileURL(join(root, 'server/src/modules/permissions/index.ts')).href;
const sessionRoutesUrl = pathToFileURL(join(root, 'server/src/api/session-routes.ts')).href;
const { Hono } = await import('hono');

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

function cookieHeaderFromResponse(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  if (raw.length > 0) return raw.map((c) => c.split(';')[0]).join('; ');
  const single = res.headers.get('set-cookie');
  if (!single) return '';
  return single.split(',').map((part) => part.trim().split(';')[0]).join('; ');
}

async function httpJson(base, path, { method = 'GET', headers = {}, body, cookie } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (body !== undefined) h['content-type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, json, text, cookie: cookieHeaderFromResponse(res) };
}

async function signIn(baseURL, email, password) {
  const signUp = await httpJson(baseURL, '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { Origin: baseURL },
    body: { email, password, name: email },
  });
  let cookie = signUp.cookie;
  if (!cookie || signUp.res.status >= 400) {
    const signInRes = await httpJson(baseURL, '/api/auth/sign-in/email', {
      method: 'POST',
      headers: { Origin: baseURL },
      body: { email, password },
    });
    assert(signInRes.res.status < 400, `sign-in ${email}: ${signInRes.res.status}`);
    cookie = signInRes.cookie;
  }
  assert(cookie && cookie.includes('='), `cookie for ${email}`);
  return cookie;
}

const { createHost } = await import(createHostUrl);
const { generateAuthSecret } = await import(authIndexUrl);
const { secretMarker } = await import(projectionsUrl);
const { openHostDatabase } = await import(openDbUrl);
const { createSessionPorts, createSessionInfraPorts } = await import(sessionModUrl);
const { createPermissionsPorts } = await import(permissionsModUrl);

const MARKER = secretMarker();
const SECRET_KEYS = ['gmOnly', 'gm_only', 'gmNotes', 'hiddenFromPlayers', 'secret'];

function assertNoSecrets(label, payload, role = 'player') {
  const blob = JSON.stringify(payload);
  assert(!blob.includes(MARKER), `${label}: secretMarker leaked in payload`);
  const shared = payload?.gameplay?.shared ?? {};
  for (const key of SECRET_KEYS) {
    assert(!(key in shared), `${label}: key '${key}' leaked in gameplay.shared`);
  }
  assert(!('gmNotes' in (shared.nested ?? {})), `${label}: nested.gmNotes leaked`);
  assert(!('secretContainer' in (shared.nested ?? {})), `${label}: nested.secretContainer leaked`);
  assert(shared.publicLabel === 'visible-to-all', `${label}: publicLabel missing`);
  assert(shared.nested?.visible === true, `${label}: nested.visible missing`);
  // Neutral structural record (no visibility field) survives for both player & spectator without gmNotes
  assert(
    Array.isArray(shared.participants) &&
      shared.participants.length === 1 &&
      shared.participants[0]?.id === 'pc-1' &&
      !('gmNotes' in shared.participants[0]),
    `${label}: neutral structural participant with id must survive without gmNotes`,
  );
  // Visibility matrix on records with explicit visibility field:
  const records = Array.isArray(shared.visibilityRecords) ? shared.visibilityRecords : [];
  const recordIds = records.map((r) => r?.id);
  assert(recordIds.includes('rec-public'), `${label}: public record must be visible`);
  assert(!recordIds.includes('rec-gm-only'), `${label}: gm_only record leaked`);
  assert(!recordIds.includes('rec-party'), `${label}: unrevealed party record leaked`);
  if (role === 'spectator') {
    assert(!recordIds.includes('rec-shared'), `${label}: shared record must NOT leak to spectator`);
  } else {
    assert(recordIds.includes('rec-shared'), `${label}: shared record must be visible to player`);
  }
  for (const rec of records) {
    assert(!('gmNotes' in rec), `${label}: gmNotes leaked inside visibilityRecord ${rec?.id}`);
  }
}

function assertGmSecretsIntact(label, payload) {
  const blob = JSON.stringify(payload);
  assert(blob.includes(MARKER), `${label}: GM must see secretMarker`);
  const shared = payload?.gameplay?.shared ?? {};
  for (const key of SECRET_KEYS) {
    assert(key in shared, `${label}: GM missing key '${key}'`);
  }
  assert(shared.gmNotes === `gm-private-${MARKER}`, `${label}: GM gmNotes mismatch`);
  assert(shared.gmOnly?.plotTwist === MARKER, `${label}: GM gmOnly.plotTwist mismatch`);
  assert(shared.gm_only === 'gm-snake-secret', `${label}: GM gm_only mismatch`);
  assert(shared.hiddenFromPlayers === 'trap-dc-18', `${label}: GM hiddenFromPlayers mismatch`);
  assert(shared.secret === 'villain-is-mayor', `${label}: GM secret mismatch`);
  assert(shared.nested?.gmNotes === 'nested-gm-secret', `${label}: GM nested.gmNotes mismatch`);
  assert(shared.nested?.secretContainer?.gmOnly === true, `${label}: GM nested.secretContainer mismatch`);
  assert(shared.publicLabel === 'visible-to-all', `${label}: GM publicLabel missing`);
  assert(
    Array.isArray(shared.participants) && shared.participants.length === 2,
    `${label}: GM must see both neutral and gm_only participants`,
  );
  assert(
    Array.isArray(shared.visibilityRecords) && shared.visibilityRecords.length === 4,
    `${label}: GM must see all 4 visibilityRecords (public, shared, party, gm_only)`,
  );
}

const work = mkdtempSync(join(tmpdir(), 'mp-a01-'));
const dataDir = join(work, 'data');
mkdirSync(dataDir);
const port = 19500 + Math.floor(Math.random() * 1000);
const authSecret = generateAuthSecret();
const baseURL = `http://127.0.0.1:${port}`;

try {
  const host = createHost({
    SAGATREE_DATA_DIR: dataDir,
    SAGATREE_PORT: String(port),
    SAGATREE_HOST: '127.0.0.1',
    SAGATREE_ENABLE_HOST_AUTH: '1',
    SAGATREE_BETTER_AUTH_SECRET: authSecret,
    SAGATREE_AUTH_BASE_URL: baseURL,
    SAGATREE_AUTH_TRUSTED_ORIGINS: baseURL,
  });
  assert(!('error' in host), `host create: ${JSON.stringify(host)}`);
  await host.start();
  assert(host.isReady(), 'ready');

  const gmPw = `Pw-${randomBytes(12).toString('base64url')}`;
  const playerPw = `Pw-${randomBytes(12).toString('base64url')}`;
  const spectatorPw = `Pw-${randomBytes(12).toString('base64url')}`;

  const gmCookie = await signIn(baseURL, 'gm@mpa01.test', gmPw);
  const playerCookie = await signIn(baseURL, 'player@mpa01.test', playerPw);
  const spectatorCookie = await signIn(baseURL, 'spectator@mpa01.test', spectatorPw);

  async function whoami(cookie) {
    const r = await httpJson(baseURL, '/api/whoami', {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie,
    });
    assert(r.res.status === 200 && typeof r.json?.actorId === 'string', `whoami ${r.res.status}`);
    return r.json.actorId;
  }

  const gmActorId = await whoami(gmCookie);
  const playerActorId = await whoami(playerCookie);
  const spectatorActorId = await whoami(spectatorCookie);

  const hostDbPath = join(dataDir, 'host.sqlite');
  assert(existsSync(hostDbPath), 'host.sqlite');
  const esc = (s) => s.replace(/'/g, "''");
  const pdb = new DatabaseSync(hostDbPath);
  pdb.exec(`
    INSERT OR IGNORE INTO worlds (id, owner_user_id, title, created_at)
    VALUES ('world-mpa01', '${esc(gmActorId)}', 'W', '2026-12-20T00:00:00.000Z');
    INSERT OR IGNORE INTO projects (id, world_id, gm_user_id, title, created_at)
    VALUES ('proj-mpa01', 'world-mpa01', '${esc(gmActorId)}', 'P', '2026-12-20T00:00:00.000Z');
    INSERT OR IGNORE INTO project_members (project_id, user_id, role, active, joined_at)
    VALUES
      ('proj-mpa01', '${esc(gmActorId)}', 'gm', 1, '2026-12-20T00:00:00.000Z'),
      ('proj-mpa01', '${esc(playerActorId)}', 'player', 1, '2026-12-20T00:00:00.000Z'),
      ('proj-mpa01', '${esc(spectatorActorId)}', 'spectator', 1, '2026-12-20T00:00:00.000Z');
  `);
  pdb.close();

  const created = await httpJson(baseURL, '/api/v1/sessions', {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: { projectId: 'proj-mpa01', name: 'MP-A01 Security Session' },
  });
  assert(created.res.status === 201, `create session ${created.res.status} ${created.text}`);
  const sessionId = created.json?.session?.sessionId;
  assert(typeof sessionId === 'string', 'sessionId');

  // Grant reader session_members rows for player & spectator (can_write = 0).
  const pdb2 = new DatabaseSync(hostDbPath);
  pdb2.exec(`
    INSERT OR IGNORE INTO session_members (session_id, actor_user_id, can_write)
    VALUES
      ('${esc(sessionId)}', '${esc(playerActorId)}', 0),
      ('${esc(sessionId)}', '${esc(spectatorActorId)}', 0);
  `);
  pdb2.close();

  // GM seeds gameplay.shared with all secret key families + secretMarker().
  const initialSnap = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime`, {
    cookie: gmCookie,
    headers: { Origin: baseURL },
  });
  assert(initialSnap.res.status === 200, `initial snap ${initialSnap.res.status}`);
  let rev = initialSnap.json.revision;

  const gmCmd = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev,
      kind: 'gameplay',
      idempotencyKey: 'mp-a01-seed-secrets',
      payload: {
        shared: {
          publicLabel: 'visible-to-all',
          gmOnly: { plotTwist: MARKER },
          gm_only: 'gm-snake-secret',
          gmNotes: `gm-private-${MARKER}`,
          hiddenFromPlayers: 'trap-dc-18',
          secret: 'villain-is-mayor',
          nested: {
            visible: true,
            gmNotes: 'nested-gm-secret',
            secretContainer: { gmOnly: true, payload: MARKER },
          },
          participants: [
            { id: 'pc-1', name: 'Hero', gmNotes: 'secret-pc-note' },
            { id: 'npc-hidden', name: 'Assassin', gmOnly: true, secret: MARKER },
          ],
          visibilityRecords: [
            { id: 'rec-public', label: 'Public', visibility: 'public', gmNotes: 'pub-gm-note' },
            { id: 'rec-shared', label: 'Shared Clock', visibility: 'shared', gmNotes: 'shared-gm-note' },
            { id: 'rec-party', label: 'Party Secret', visibility: 'party', gmNotes: 'party-gm-note' },
            { id: 'rec-gm-only', label: 'GM Plot', visibility: 'gm_only', secret: MARKER },
          ],
        },
      },
    },
  });
  assert(gmCmd.res.status === 200, `gm cmd ${gmCmd.res.status} ${gmCmd.text}`);
  assertGmSecretsIntact('POST /runtime/commands (GM)', gmCmd.json);
  rev = gmCmd.json.revision;

  // 1. GET /api/v1/sessions/:sessionId/runtime — GM, Player (with role spoof), Spectator (with role spoof)
  const gmGet = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime`, {
    cookie: gmCookie,
    headers: { Origin: baseURL },
  });
  assert(gmGet.res.status === 200, `gm get ${gmGet.res.status}`);
  assertGmSecretsIntact('GET /runtime (GM)', gmGet.json);

  const playerGet = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime?role=gm`, {
    cookie: playerCookie,
    headers: { Origin: baseURL, 'X-Role': 'gm' },
  });
  assert(playerGet.res.status === 200, `player get ${playerGet.res.status} ${playerGet.text}`);
  assertNoSecrets('GET /runtime (Player)', playerGet.json, 'player');

  const spectatorGet = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime?role=gm`, {
    cookie: spectatorCookie,
    headers: { Origin: baseURL, 'X-Role': 'gm' },
  });
  assert(spectatorGet.res.status === 200, `spectator get ${spectatorGet.res.status} ${spectatorGet.text}`);
  assertNoSecrets('GET /runtime (Spectator)', spectatorGet.json, 'spectator');

  // 2. POST /api/v1/sessions/:sessionId/runtime/commands — Player & Spectator presence commands (with role spoof)
  const playerCmd = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: playerCookie,
    headers: { Origin: baseURL, 'X-Role': 'gm' },
    body: {
      expectedRevision: rev,
      kind: 'presence',
      role: 'gm',
      idempotencyKey: 'mp-a01-player-presence',
      payload: { userId: playerActorId, isOnline: true, role: 'gm' },
    },
  });
  assert(playerCmd.res.status === 200, `player cmd ${playerCmd.res.status} ${playerCmd.text}`);
  assertNoSecrets('POST /runtime/commands (Player)', playerCmd.json, 'player');
  rev = playerCmd.json.revision;

  const spectatorCmd = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: spectatorCookie,
    headers: { Origin: baseURL, 'X-Role': 'gm' },
    body: {
      expectedRevision: rev,
      kind: 'presence',
      role: 'gm',
      idempotencyKey: 'mp-a01-spectator-presence',
      payload: { userId: spectatorActorId, isOnline: true, role: 'gm' },
    },
  });
  assert(spectatorCmd.res.status === 200, `spectator cmd ${spectatorCmd.res.status} ${spectatorCmd.text}`);
  assertNoSecrets('POST /runtime/commands (Spectator)', spectatorCmd.json, 'spectator');
  rev = spectatorCmd.json.revision;

  // Also verify POST /api/v1/sessions/:sessionId/runtime/presence does not leak
  const playerPresenceRoute = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/presence`, {
    method: 'POST',
    cookie: playerCookie,
    headers: { Origin: baseURL, 'X-Role': 'gm' },
    body: {
      expectedRevision: rev,
      isOnline: true,
      idempotencyKey: 'mp-a01-player-presence-route',
    },
  });
  assert(
    playerPresenceRoute.res.status === 200,
    `player presence route ${playerPresenceRoute.res.status} ${playerPresenceRoute.text}`,
  );
  assertNoSecrets('POST /runtime/presence (Player)', playerPresenceRoute.json, 'player');
  rev = playerPresenceRoute.json.revision;

  await host.stop();

  // 3. Negative canary: without filter, secretMarker() leaks; with filter, it does not.
  const opened = openHostDatabase(hostDbPath);
  assert(opened.ok, `openHostDatabase failed: ${opened.ok ? '' : opened.error}`);
  const db = opened.db;
  try {
    const permissions = createPermissionsPorts(db);
    const sessionPorts = createSessionPorts({ db });

    const unfilteredInfra = createSessionInfraPorts(sessionPorts, {
      permissions,
      filterEnabled: false,
    });
    const filteredInfra = createSessionInfraPorts(sessionPorts, {
      permissions,
      filterEnabled: true,
    });

    const leakGet = unfilteredInfra.getSessionRuntimeSnapshot(playerActorId, sessionId);
    assert(leakGet.ok, 'unfiltered get ok');
    assert(
      JSON.stringify(leakGet.value).includes(MARKER),
      'negative canary GET: unfiltered player snapshot MUST contain secretMarker',
    );

    const safeGet = filteredInfra.getSessionRuntimeSnapshot(playerActorId, sessionId);
    assert(safeGet.ok, 'filtered get ok');
    assertNoSecrets('filtered infra GET (Player)', safeGet.value, 'player');

    const leakCmd = unfilteredInfra.applySessionRuntimeCommand(playerActorId, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'mp-a01-canary-cmd-unfiltered',
      op: { kind: 'presence', payload: { userId: playerActorId, isOnline: true } },
    });
    assert(leakCmd.ok, `unfiltered cmd ok: ${leakCmd.ok ? '' : leakCmd.error}`);
    assert(
      JSON.stringify(leakCmd.value.snapshot).includes(MARKER),
      'negative canary CMD: unfiltered player command snapshot MUST contain secretMarker',
    );
    rev = Number(leakCmd.value.snapshot.revision);

    const safeCmd = filteredInfra.applySessionRuntimeCommand(playerActorId, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'mp-a01-canary-cmd-filtered',
      op: { kind: 'presence', payload: { userId: playerActorId, isOnline: true } },
    });
    assert(safeCmd.ok, `filtered cmd ok: ${safeCmd.ok ? '' : safeCmd.error}`);
    assertNoSecrets('filtered infra CMD (Player)', safeCmd.value.snapshot, 'player');

    const safeGm = filteredInfra.getSessionRuntimeSnapshot(gmActorId, sessionId);
    assert(safeGm.ok, 'filtered gm get ok');
    assertGmSecretsIntact('filtered infra GET (GM)', safeGm.value);
  } finally {
    db.close();
  }

  // 4. Route-level fail-closed fallback (session-routes.ts projectRouteRuntimeSnapshot):
  //    Without permissions OR without projectId on an unfiltered infra snapshot,
  //    GET /api/v1/sessions/:sessionId/runtime MUST fail-closed to 'spectator'.
  const { mountSessionHttpRoutes } = await import(sessionRoutesUrl);
  const rawRouteSnapshot = {
    sessionId,
    revision: 99,
    projectId: 'proj-route-fallback',
    gameplay: {
      shared: {
        publicLabel: 'visible-to-all',
        gmOnly: { plotTwist: MARKER },
        gm_only: 'gm-snake-secret',
        gmNotes: `gm-private-${MARKER}`,
        hiddenFromPlayers: 'trap-dc-18',
        secret: 'villain-is-mayor',
        nested: {
          visible: true,
          gmNotes: 'nested-gm-secret',
          secretContainer: { gmOnly: true, payload: MARKER },
        },
        participants: [
          { id: 'pc-1', name: 'Hero', gmNotes: 'secret-pc-note' },
          { id: 'npc-hidden', name: 'Assassin', gmOnly: true, secret: MARKER },
        ],
        visibilityRecords: [
          { id: 'rec-public', label: 'Public', visibility: 'public', gmNotes: 'pub-gm-note' },
          { id: 'rec-shared', label: 'Shared Clock', visibility: 'shared', gmNotes: 'shared-gm-note' },
          { id: 'rec-party', label: 'Party Secret', visibility: 'party', gmNotes: 'party-gm-note' },
          { id: 'rec-gm-only', label: 'GM Plot', visibility: 'gm_only', secret: MARKER },
        ],
      },
    },
  };
  const stubIdentity = {
    resolveRemoteSession: async () => ({
      ok: true,
      actor: { actorId: gmActorId, kind: 'user', roles: ['user'] },
    }),
  };
  const makeUnfilteredStubInfra = (snap) => ({
    getSessionRuntimeSnapshot: () => ({ ok: true, value: structuredClone(snap) }),
  });

  // 4a. Missing deps.permissions -> fail-closed to 'spectator'
  const appNoPerms = new Hono();
  mountSessionHttpRoutes(appNoPerms, {
    identity: stubIdentity,
    sessionInfra: makeUnfilteredStubInfra(rawRouteSnapshot),
    permissions: null,
  });
  const resNoPerms = await appNoPerms.request(`http://localhost/api/v1/sessions/${sessionId}/runtime`);
  assert(resNoPerms.status === 200, `route no-perms status ${resNoPerms.status}`);
  assertNoSecrets('GET /runtime (route fallback: no permissions)', await resNoPerms.json(), 'spectator');

  // 4b. Snapshot without projectId (even when permissions would grant GM) -> fail-closed to 'spectator'
  const { projectId: _omittedProjectId, ...snapshotWithoutProjectId } = rawRouteSnapshot;
  const appNoProjectId = new Hono();
  mountSessionHttpRoutes(appNoProjectId, {
    identity: stubIdentity,
    sessionInfra: makeUnfilteredStubInfra(snapshotWithoutProjectId),
    permissions: {
      authorize: () => ({ allow: true }),
      resolveProjectRole: () => 'gm',
    },
  });
  const resNoProjectId = await appNoProjectId.request(`http://localhost/api/v1/sessions/${sessionId}/runtime`);
  assert(resNoProjectId.status === 200, `route no-projectId status ${resNoProjectId.status}`);
  assertNoSecrets('GET /runtime (route fallback: missing projectId)', await resNoProjectId.json(), 'spectator');

  console.log('PASS: mp-a01-runtime-snapshot-role-filter.self-test');
} finally {
  rmSync(work, { recursive: true, force: true });
}
