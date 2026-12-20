#!/usr/bin/env node
/**
 * mp-a02-runtime-sse-stream.self-test — Role-filtered runtime SSE stream (#1355).
 * Location: scripts/mp-a02-runtime-sse-stream.self-test.mjs
 *
 * Verifies all 5 MP-A02 acceptance criteria against the real host:
 * 1. Two parallel SSE clients (GM + Player): committed command arrives at second client in < 500 ms.
 * 2. Reconnect with Last-Event-ID replays missed revisions seamlessly in order (role-filtered).
 * 3. Revoked membership terminates active stream without leaking new events and returns 403 on reconnect.
 * 4. No SSE event emitted on rejected command (stale revision / forbidden) or idempotent replay.
 * 5. Canary test: Player and Spectator streams never contain GM-only fields (same canary as MP-A01),
 *    while GM stream receives all GM fields intact.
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

/**
 * Minimal SSE client built on fetch + ReadableStream for deterministic test assertions.
 */
async function openSseClient(baseURL, path, { cookie, headers = {} } = {}) {
  const abort = new AbortController();
  const reqHeaders = {
    Accept: 'text/event-stream',
    Origin: baseURL,
    ...headers,
  };
  if (cookie) reqHeaders.cookie = cookie;

  const res = await fetch(`${baseURL}${path}`, {
    method: 'GET',
    headers: reqHeaders,
    signal: abort.signal,
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    return { status: res.status, res, text, frames: [], closed: true, close: () => abort.abort() };
  }

  const frames = [];
  const waiters = [];
  let closed = false;
  const closeWaiters = [];

  const notifyFrame = (frame) => {
    frames.push(frame);
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      const w = waiters[i];
      if (w.predicate(frame)) {
        waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(frame);
      }
    }
  };

  const notifyClose = () => {
    if (closed) return;
    closed = true;
    while (closeWaiters.length > 0) {
      const w = closeWaiters.shift();
      clearTimeout(w.timer);
      w.resolve();
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';

  const pumpPromise = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const parts = pending.split('\n\n');
        pending = parts.pop() ?? '';
        for (const block of parts) {
          let id = null;
          const dataLines = [];
          for (const line of block.split('\n')) {
            if (line.startsWith('id:')) id = line.slice(3).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length === 0) continue;
          const data = JSON.parse(dataLines.join('\n'));
          notifyFrame({ id, data, receivedAt: performance.now() });
        }
      }
    } catch {
      /* aborted or closed */
    } finally {
      notifyClose();
    }
  })();

  return {
    status: res.status,
    res,
    frames,
    get closed() {
      return closed;
    },
    waitForFrame(predicate, timeoutMs = 2_000, label = 'SSE frame') {
      const existing = frames.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.findIndex((w) => w.timer === timer);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`Timeout waiting for ${label} after ${timeoutMs}ms (got ${frames.length} frames)`));
        }, timeoutMs);
        waiters.push({ predicate, resolve, reject, timer });
      });
    },
    waitForClose(timeoutMs = 2_000) {
      if (closed) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = closeWaiters.findIndex((w) => w.timer === timer);
          if (idx >= 0) closeWaiters.splice(idx, 1);
          reject(new Error(`Timeout waiting for SSE close after ${timeoutMs}ms`));
        }, timeoutMs);
        closeWaiters.push({ resolve, reject, timer });
      });
    },
    async close() {
      abort.abort();
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      await pumpPromise.catch(() => {});
    },
  };
}

const { createHost } = await import(createHostUrl);
const { generateAuthSecret } = await import(authIndexUrl);
const { secretMarker } = await import(projectionsUrl);

const MARKER = secretMarker();
const SECRET_KEYS = ['gmOnly', 'gm_only', 'gmNotes', 'hiddenFromPlayers', 'secret'];

function buildCanarySharedPayload(stepLabel) {
  return {
    publicLabel: 'visible-to-all',
    stepLabel,
    gmOnly: { plotTwist: MARKER },
    gm_only: 'gm-snake-secret',
    gmNotes: `gm-private-${MARKER}`,
    hiddenFromPlayers: 'trap-dc-18',
    secret: 'villain-is-mayor',
    nested: {
      visible: true,
      gmNotes: 'nested-gm-secret',
      secretContainer: { gmOnly: true, clue: MARKER },
    },
    participants: [
      { id: 'pc-1', name: 'Aelindra', hp: 24, gmNotes: `pc-secret-${MARKER}` },
      { id: 'npc-secret', name: 'Doppelganger', visibility: 'gm_only', gmNotes: MARKER },
    ],
    visibilityRecords: [
      { id: 'rec-public', label: 'Tavern Sign', visibility: 'public', gmNotes: MARKER },
      { id: 'rec-shared', label: 'Party Loot', visibility: 'shared', gmNotes: MARKER },
      { id: 'rec-party', label: 'Unrevealed Map', visibility: 'party', gmNotes: MARKER },
      { id: 'rec-gm-only', label: 'Boss Ambush', visibility: 'gm_only', gmNotes: MARKER },
    ],
  };
}

function assertNoSecretsInShared(label, shared, role = 'player') {
  const blob = JSON.stringify(shared);
  assert(!blob.includes(MARKER), `${label}: secretMarker leaked`);
  for (const key of SECRET_KEYS) {
    assert(!(key in shared), `${label}: key '${key}' leaked`);
  }
  assert(!('gmNotes' in (shared.nested ?? {})), `${label}: nested.gmNotes leaked`);
  assert(!('secretContainer' in (shared.nested ?? {})), `${label}: nested.secretContainer leaked`);
  assert(shared.publicLabel === 'visible-to-all', `${label}: publicLabel missing`);
  assert(shared.nested?.visible === true, `${label}: nested.visible missing`);
  assert(
    Array.isArray(shared.participants) &&
      shared.participants.length === 1 &&
      shared.participants[0]?.id === 'pc-1' &&
      !('gmNotes' in shared.participants[0]),
    `${label}: neutral participant id must survive without gmNotes`,
  );
  const records = Array.isArray(shared.visibilityRecords) ? shared.visibilityRecords : [];
  const ids = records.map((r) => r?.id);
  assert(ids.includes('rec-public'), `${label}: rec-public missing`);
  assert(!ids.includes('rec-gm-only'), `${label}: rec-gm-only leaked`);
  assert(!ids.includes('rec-party'), `${label}: rec-party leaked`);
  if (role === 'spectator') {
    assert(!ids.includes('rec-shared'), `${label}: rec-shared leaked to spectator`);
  } else {
    assert(ids.includes('rec-shared'), `${label}: rec-shared missing for player`);
  }
  for (const rec of records) {
    assert(!('gmNotes' in rec), `${label}: gmNotes leaked in record ${rec?.id}`);
  }
}

function assertGmSecretsInShared(label, shared) {
  const blob = JSON.stringify(shared);
  assert(blob.includes(MARKER), `${label}: GM must see secretMarker`);
  for (const key of SECRET_KEYS) {
    assert(key in shared, `${label}: GM missing key '${key}'`);
  }
  assert(shared.gmNotes === `gm-private-${MARKER}`, `${label}: GM gmNotes mismatch`);
  assert(shared.gmOnly?.plotTwist === MARKER, `${label}: GM gmOnly.plotTwist mismatch`);
  assert(Array.isArray(shared.participants) && shared.participants.length === 2, `${label}: GM participants`);
  assert(Array.isArray(shared.visibilityRecords) && shared.visibilityRecords.length === 4, `${label}: GM visibilityRecords`);
}

const work = mkdtempSync(join(tmpdir(), 'mp-a02-'));
const dataDir = join(work, 'data');
mkdirSync(dataDir);
const port = 19600 + Math.floor(Math.random() * 1000);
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
  assert(host.isReady(), 'host ready');

  const pw = () => `Pw-${randomBytes(12).toString('base64url')}`;
  const gmCookie = await signIn(baseURL, 'gm@mpa02.test', pw());
  const playerCookie = await signIn(baseURL, 'player@mpa02.test', pw());
  const spectatorCookie = await signIn(baseURL, 'spectator@mpa02.test', pw());
  const strangerCookie = await signIn(baseURL, 'stranger@mpa02.test', pw());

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
  assert(existsSync(hostDbPath), 'host.sqlite exists');
  const esc = (s) => s.replace(/'/g, "''");
  const db = new DatabaseSync(hostDbPath);
  db.exec(`
    INSERT OR IGNORE INTO worlds (id, owner_user_id, title, created_at)
    VALUES ('world-mpa02', '${esc(gmActorId)}', 'W', '2026-12-20T00:00:00.000Z');
    INSERT OR IGNORE INTO projects (id, world_id, gm_user_id, title, created_at)
    VALUES ('proj-mpa02', 'world-mpa02', '${esc(gmActorId)}', 'P', '2026-12-20T00:00:00.000Z');
    INSERT OR IGNORE INTO project_members (project_id, user_id, role, active, joined_at)
    VALUES
      ('proj-mpa02', '${esc(gmActorId)}', 'gm', 1, '2026-12-20T00:00:00.000Z'),
      ('proj-mpa02', '${esc(playerActorId)}', 'player', 1, '2026-12-20T00:00:00.000Z'),
      ('proj-mpa02', '${esc(spectatorActorId)}', 'spectator', 1, '2026-12-20T00:00:00.000Z');
  `);
  db.close();

  const created = await httpJson(baseURL, '/api/v1/sessions', {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: { projectId: 'proj-mpa02', name: 'MP-A02 SSE Session' },
  });
  assert(created.res.status === 201, `create session: ${created.res.status} ${created.text}`);
  const sessionId = created.json?.session?.sessionId;
  const joinCode = created.json?.session?.joinCode;
  assert(typeof sessionId === 'string', 'sessionId');
  assert(typeof joinCode === 'string' && joinCode.length > 0, 'joinCode');

  const db2 = new DatabaseSync(hostDbPath);
  db2.exec(`
    INSERT OR IGNORE INTO session_members (session_id, actor_user_id, can_write)
    VALUES
      ('${esc(sessionId)}', '${esc(playerActorId)}', 0),
      ('${esc(sessionId)}', '${esc(spectatorActorId)}', 0);
  `);
  db2.close();

  const streamPath = `/api/v1/sessions/${encodeURIComponent(sessionId)}/runtime/stream`;

  // 0. Unauthenticated (401) and non-member (403) checks
  const unauthStream = await openSseClient(baseURL, streamPath);
  assert(unauthStream.status === 401, `unauthenticated stream must be 401, got ${unauthStream.status}`);
  const strangerStream = await openSseClient(baseURL, streamPath, { cookie: strangerCookie });
  assert(strangerStream.status === 403, `non-member stream must be 403, got ${strangerStream.status}`);

  // 0b. CORS preflight must allow Last-Event-ID header (P2 fix)
  const preflightRes = await fetch(`${baseURL}${streamPath}`, {
    method: 'OPTIONS',
    headers: {
      Origin: baseURL,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'last-event-id',
    },
  });
  assert(preflightRes.status === 204, `CORS preflight must be 204, got ${preflightRes.status}`);
  const allowHeaders = (preflightRes.headers.get('access-control-allow-headers') ?? '').toLowerCase();
  assert(
    allowHeaders.includes('last-event-id'),
    `Access-Control-Allow-Headers must include last-event-id, got '${allowHeaders}'`,
  );

  // 1. Open parallel SSE streams (GM, Player with spoofed role=gm query, Spectator)
  const gmStream = await openSseClient(baseURL, streamPath, { cookie: gmCookie });
  const playerStream = await openSseClient(baseURL, `${streamPath}?role=gm`, { cookie: playerCookie });
  const spectatorStream = await openSseClient(baseURL, streamPath, { cookie: spectatorCookie });

  assert(gmStream.status === 200, `GM stream 200, got ${gmStream.status}`);
  assert(playerStream.status === 200, `Player stream 200, got ${playerStream.status}`);
  assert(spectatorStream.status === 200, `Spectator stream 200, got ${spectatorStream.status}`);

  const gmInit = await gmStream.waitForFrame((f) => f.data.type === 'snapshot', 2_000, 'GM initial snapshot');
  const playerInit = await playerStream.waitForFrame((f) => f.data.type === 'snapshot', 2_000, 'Player initial snapshot');
  const spectatorInit = await spectatorStream.waitForFrame((f) => f.data.type === 'snapshot', 2_000, 'Spectator initial snapshot');

  const initialRev = gmInit.data.revision;
  assert(playerInit.data.revision === initialRev, 'Player initial rev matches GM');
  assert(spectatorInit.data.revision === initialRev, 'Spectator initial rev matches GM');
  assert(gmInit.id === String(initialRev), 'GM initial id matches revision');

  // 2. Acceptance Criterion 1 & 5: Parallel clients receive command in < 500ms + Canary role filter
  const cmd1Key = 'mp-a02-cmd-1';
  const t0 = performance.now();
  const cmd1Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: initialRev,
      kind: 'gameplay',
      idempotencyKey: cmd1Key,
      payload: { shared: buildCanarySharedPayload('step-1') },
    },
  });
  assert(cmd1Res.res.status === 200, `cmd1 200, got ${cmd1Res.res.status} ${cmd1Res.text}`);
  const rev1 = initialRev + 1;

  const [gmEv1, playerEv1, spectatorEv1] = await Promise.all([
    gmStream.waitForFrame((f) => f.data.revision === rev1, 1_500, 'GM rev1'),
    playerStream.waitForFrame((f) => f.data.revision === rev1, 1_500, 'Player rev1'),
    spectatorStream.waitForFrame((f) => f.data.revision === rev1, 1_500, 'Spectator rev1'),
  ]);
  const latencyMs = playerEv1.receivedAt - t0;
  assert(latencyMs < 500, `SSE delivery latency must be < 500ms, got ${latencyMs.toFixed(1)}ms`);
  assert(playerEv1.id === String(rev1), 'Player rev1 SSE id');
  assert(gmEv1.id === String(rev1), 'GM rev1 SSE id');

  // Canary assertions on BOTH live event payload AND live snapshot
  assertGmSecretsInShared('GM live snapshot rev1', gmEv1.data.snapshot.gameplay.shared);
  assertGmSecretsInShared('GM live payload rev1', gmEv1.data.payload.shared);
  assertNoSecretsInShared('Player live snapshot rev1', playerEv1.data.snapshot.gameplay.shared, 'player');
  assertNoSecretsInShared('Player live payload rev1', playerEv1.data.payload.shared, 'player');
  assert(!JSON.stringify(playerEv1.data).includes(MARKER), 'Player rev1 entire frame has no secretMarker');
  assertNoSecretsInShared('Spectator live snapshot rev1', spectatorEv1.data.snapshot.gameplay.shared, 'spectator');
  assertNoSecretsInShared('Spectator live payload rev1', spectatorEv1.data.payload.shared, 'spectator');
  assert(!JSON.stringify(spectatorEv1.data).includes(MARKER), 'Spectator rev1 entire frame has no secretMarker');

  // 3. Acceptance Criterion 4: No SSE event on rejected or idempotently replayed command
  const playerCountBeforeNoOp = playerStream.frames.length;
  const gmCountBeforeNoOp = gmStream.frames.length;

  // 3a. Stale revision (rejected -> 409)
  const staleRes = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: initialRev, // stale!
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-stale-cmd',
      payload: { shared: { stepLabel: 'should-not-emit' } },
    },
  });
  assert(staleRes.res.status === 409, `stale command must be 409, got ${staleRes.res.status}`);

  // 3b. Forbidden write by read-only player (rejected -> 403)
  const forbiddenCmdRes = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: playerCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev1,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-player-forbidden-cmd',
      payload: { shared: { stepLabel: 'player-denied' } },
    },
  });
  assert(forbiddenCmdRes.res.status === 403, `player write must be 403, got ${forbiddenCmdRes.res.status}`);

  // 3c. Idempotent replay of cmd1Key (accepted replay, committed: false -> NO new event)
  const replayRes = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: initialRev,
      kind: 'gameplay',
      idempotencyKey: cmd1Key,
      payload: { shared: buildCanarySharedPayload('step-1') },
    },
  });
  assert(replayRes.res.status === 200, `idempotent replay must be 200, got ${replayRes.res.status}`);

  await new Promise((r) => setTimeout(r, 200));
  assert(
    playerStream.frames.length === playerCountBeforeNoOp,
    `Player must receive 0 SSE events on rejected/replayed commands (got +${playerStream.frames.length - playerCountBeforeNoOp})`,
  );
  assert(
    gmStream.frames.length === gmCountBeforeNoOp,
    `GM must receive 0 SSE events on rejected/replayed commands (got +${gmStream.frames.length - gmCountBeforeNoOp})`,
  );

  // 4. Acceptance Criterion 2: Reconnect with Last-Event-ID replays missed revisions seamlessly (role-filtered)
  await playerStream.close();

  const rev2 = rev1 + 1;
  const rev3 = rev1 + 2;
  const cmd2Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev1,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-cmd-2',
      payload: { shared: buildCanarySharedPayload('missed-rev-2') },
    },
  });
  assert(cmd2Res.res.status === 200, `cmd2 200, got ${cmd2Res.res.status}`);

  const cmd3Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev2,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-cmd-3',
      payload: { shared: buildCanarySharedPayload('missed-rev-3') },
    },
  });
  assert(cmd3Res.res.status === 200, `cmd3 200, got ${cmd3Res.res.status}`);

  // Reconnect Player with Last-Event-ID = rev1
  const playerReconnected = await openSseClient(baseURL, streamPath, {
    cookie: playerCookie,
    headers: { 'Last-Event-ID': String(rev1) },
  });
  assert(playerReconnected.status === 200, `Player reconnect 200, got ${playerReconnected.status}`);

  const replayed2 = await playerReconnected.waitForFrame((f) => f.data.revision === rev2, 1_500, 'replayed rev2');
  const replayed3 = await playerReconnected.waitForFrame((f) => f.data.revision === rev3, 1_500, 'replayed rev3');

  assert(replayed2.id === String(rev2) && replayed2.data.type === 'event', 'replayed rev2 id/type');
  assert(replayed3.id === String(rev3) && replayed3.data.type === 'event', 'replayed rev3 id/type');
  assert(replayed2.data.payload.shared.stepLabel === 'missed-rev-2', 'replayed rev2 payload');
  assert(replayed3.data.payload.shared.stepLabel === 'missed-rev-3', 'replayed rev3 payload');
  assert(replayed3.data.snapshot?.revision === rev3, 'replayed last frame includes tip snapshot at rev3');

  // Verify strict role filtering on ALL replayed frames
  assertNoSecretsInShared('Player replayed payload rev2', replayed2.data.payload.shared, 'player');
  assertNoSecretsInShared('Player replayed payload rev3', replayed3.data.payload.shared, 'player');
  assertNoSecretsInShared('Player replayed tip snapshot rev3', replayed3.data.snapshot.gameplay.shared, 'player');
  assert(!JSON.stringify(replayed2.data).includes(MARKER), 'replayed rev2 has no secretMarker');
  assert(!JSON.stringify(replayed3.data).includes(MARKER), 'replayed rev3 has no secretMarker');

  // 5. Acceptance Criterion 3: Revoked membership terminates active stream and returns 403
  // 5a. Revoke Player from session_members while stream is open
  const playerFramesBeforeRevoke = playerReconnected.frames.length;
  const db3 = new DatabaseSync(hostDbPath);
  db3.exec(`DELETE FROM session_members WHERE session_id = '${esc(sessionId)}' AND actor_user_id = '${esc(playerActorId)}';`);
  db3.close();

  const rev4 = rev3 + 1;
  const cmd4Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev3,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-cmd-4-after-player-revoke',
      payload: { shared: { publicLabel: 'visible-to-all', stepLabel: 'after-player-revoke' } },
    },
  });
  assert(cmd4Res.res.status === 200, `cmd4 200, got ${cmd4Res.res.status}`);

  // GM still receives rev4, revoked Player stream closes with ZERO new frames!
  await gmStream.waitForFrame((f) => f.data.revision === rev4, 1_500, 'GM rev4');
  await playerReconnected.waitForClose(1_500);
  assert(
    playerReconnected.frames.length === playerFramesBeforeRevoke,
    `Revoked Player must receive 0 events after revoke (got +${playerReconnected.frames.length - playerFramesBeforeRevoke})`,
  );

  // Player reconnect after session_members revoke -> 403
  const playerAfterRevoke = await openSseClient(baseURL, streamPath, {
    cookie: playerCookie,
    headers: { 'Last-Event-ID': String(rev3) },
  });
  assert(playerAfterRevoke.status === 403, `Revoked Player reconnect must be 403, got ${playerAfterRevoke.status}`);

  // 5b. Revoke Spectator from project_members (active = 0) while stream is open
  const spectatorFramesBeforeRevoke = spectatorStream.frames.length;
  const db4 = new DatabaseSync(hostDbPath);
  db4.exec(`UPDATE project_members SET active = 0 WHERE project_id = 'proj-mpa02' AND user_id = '${esc(spectatorActorId)}';`);
  db4.close();

  const rev5 = rev4 + 1;
  const cmd5Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev4,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-cmd-5-after-spectator-revoke',
      payload: { shared: { publicLabel: 'visible-to-all', stepLabel: 'after-spectator-revoke' } },
    },
  });
  assert(cmd5Res.res.status === 200, `cmd5 200, got ${cmd5Res.res.status}`);

  await gmStream.waitForFrame((f) => f.data.revision === rev5, 1_500, 'GM rev5');
  await spectatorStream.waitForClose(1_500);
  assert(
    spectatorStream.frames.length === spectatorFramesBeforeRevoke,
    `Revoked Spectator must receive 0 events after project revoke (got +${spectatorStream.frames.length - spectatorFramesBeforeRevoke})`,
  );

  const spectatorAfterRevoke = await openSseClient(baseURL, streamPath, { cookie: spectatorCookie });
  assert(spectatorAfterRevoke.status === 403, `Revoked Spectator reconnect must be 403, got ${spectatorAfterRevoke.status}`);

  // 6. P2 fix: joinSessionByCode & leavePlaySession publish role-filtered SSE events
  // Re-seed GM secrets at rev6 so we can verify role filtering on join/leave SSE snapshots too.
  const rev6 = rev5 + 1;
  const cmd6Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev5,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-cmd-6-reseed-for-join-leave',
      payload: { shared: buildCanarySharedPayload('before-join') },
    },
  });
  assert(cmd6Res.res.status === 200, `cmd6 200, got ${cmd6Res.res.status}`);
  await gmStream.waitForFrame((f) => f.data.revision === rev6, 1_500, 'GM rev6');

  // Sign in a new player (joiner) who joins via POST /api/v1/sessions/join
  const joinerCookie = await signIn(baseURL, 'joiner@mpa02.test', pw());
  const joinerActorId = await whoami(joinerCookie);

  const joinRes = await httpJson(baseURL, '/api/v1/sessions/join', {
    method: 'POST',
    cookie: joinerCookie,
    headers: { Origin: baseURL },
    body: { code: joinCode },
  });
  assert(joinRes.res.status === 200, `joinSessionByCode 200, got ${joinRes.res.status} ${joinRes.text}`);

  const rev7 = rev6 + 1;
  const gmJoinEv = await gmStream.waitForFrame((f) => f.data.revision === rev7, 1_500, 'GM join SSE event');
  assert(gmJoinEv.data.kind === 'join', `GM join event kind must be 'join', got ${gmJoinEv.data.kind}`);
  assert(
    Array.isArray(gmJoinEv.data.snapshot?.roster) &&
      gmJoinEv.data.snapshot.roster.some((r) => r.userId === joinerActorId),
    'GM join SSE snapshot roster must include joiner',
  );
  assertGmSecretsInShared('GM join SSE snapshot', gmJoinEv.data.snapshot.gameplay.shared);

  // 7. P1 fix: Last-Event-ID > tipRevision (e.g. 999999) sends role-filtered snapshot at tipRevision
  //    and does NOT block subsequent live events!
  const joinerAheadStream = await openSseClient(baseURL, streamPath, {
    cookie: joinerCookie,
    headers: { 'Last-Event-ID': '999999' },
  });
  assert(joinerAheadStream.status === 200, `joiner ahead stream 200, got ${joinerAheadStream.status}`);
  const aheadSnap = await joinerAheadStream.waitForFrame(
    (f) => f.data.type === 'snapshot' && f.data.revision === rev7,
    1_500,
    'joiner Last-Event-ID=999999 recovery snapshot',
  );
  assert(aheadSnap.id === String(rev7), 'ahead snapshot SSE id matches tipRevision');
  assertNoSecretsInShared('Joiner Last-Event-ID=999999 snapshot', aheadSnap.data.snapshot.gameplay.shared, 'player');
  assert(!JSON.stringify(aheadSnap.data).includes(MARKER), 'Joiner ahead snapshot has no secretMarker');

  // Verify subsequent live commit (rev8) arrives on joinerAheadStream despite earlier Last-Event-ID: 999999!
  const rev8 = rev7 + 1;
  const cmd8Res = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
    method: 'POST',
    cookie: gmCookie,
    headers: { Origin: baseURL },
    body: {
      expectedRevision: rev7,
      kind: 'gameplay',
      idempotencyKey: 'mp-a02-cmd-8-after-ahead-cursor',
      payload: { shared: buildCanarySharedPayload('after-ahead-cursor') },
    },
  });
  assert(cmd8Res.res.status === 200, `cmd8 200, got ${cmd8Res.res.status}`);
  const joinerLiveAfterAhead = await joinerAheadStream.waitForFrame(
    (f) => f.data.revision === rev8,
    1_500,
    'joiner live rev8 after Last-Event-ID=999999',
  );
  assert(joinerLiveAfterAhead.data.payload.shared.stepLabel === 'after-ahead-cursor', 'joiner live rev8 payload');
  assertNoSecretsInShared('Joiner live rev8 after ahead cursor', joinerLiveAfterAhead.data.snapshot.gameplay.shared, 'player');
  await gmStream.waitForFrame((f) => f.data.revision === rev8, 1_500, 'GM rev8');

  // Now joiner leaves via POST /api/v1/sessions/:sessionId/leave:
  // - joiner's own SSE stream closes without receiving rev9, reconnect -> 403
  // - GM's SSE stream receives 'leave' event at rev9 with joiner removed from roster
  const joinerFramesBeforeLeave = joinerAheadStream.frames.length;
  const leaveRes = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/leave`, {
    method: 'POST',
    cookie: joinerCookie,
    headers: { Origin: baseURL },
  });
  assert(leaveRes.res.status === 200, `leavePlaySession 200, got ${leaveRes.res.status} ${leaveRes.text}`);

  const rev9 = rev8 + 1;
  const gmLeaveEv = await gmStream.waitForFrame((f) => f.data.revision === rev9, 1_500, 'GM leave SSE event');
  assert(gmLeaveEv.data.kind === 'leave', `GM leave event kind must be 'leave', got ${gmLeaveEv.data.kind}`);
  assert(
    Array.isArray(gmLeaveEv.data.snapshot?.roster) &&
      !gmLeaveEv.data.snapshot.roster.some((r) => r.userId === joinerActorId),
    'GM leave SSE snapshot roster must no longer include joiner',
  );
  await joinerAheadStream.waitForClose(1_500);
  assert(
    joinerAheadStream.frames.length === joinerFramesBeforeLeave,
    `Leaving joiner must receive 0 events after leave (got +${joinerAheadStream.frames.length - joinerFramesBeforeLeave})`,
  );
  const joinerAfterLeave = await openSseClient(baseURL, streamPath, { cookie: joinerCookie });
  assert(joinerAfterLeave.status === 403, `Joiner reconnect after leave must be 403, got ${joinerAfterLeave.status}`);

  // 8. P2 fix: host.stop() cleanly closes active SSE streams without uncaught DB-closed errors
  await host.stop();
  await gmStream.waitForClose(1_500);

  console.log(
    `PASS mp-a02-runtime-sse-stream.self-test: latency=${latencyMs.toFixed(1)}ms (<500ms), Last-Event-ID resync (rev ${rev2}..${rev3}) + ahead-cursor(999999)->snapshot+live, CORS preflight(last-event-id), join/leave SSE fanout, revoke->close+403, 0 events on reject/replay, GM/Player/Spectator canary, clean host.stop() shutdown verified`,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
