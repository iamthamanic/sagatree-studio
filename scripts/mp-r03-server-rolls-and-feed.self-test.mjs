#!/usr/bin/env node
/**
 * mp-r03-server-rolls-and-feed.self-test — Issue #1358 ([MP-R03] Server-authoritative rolls + rollFeed).
 * Location: scripts/mp-r03-server-rolls-and-feed.self-test.mjs
 *
 * Verifies:
 * 1. Deterministic seeded tests (via createSessionPorts + createSeededRng):
 *    - Forged result keys (incl. specialization, rulesetKey, total, grade, natural, dice, target, critKind, isSecret, redacted) ignored.
 *    - ADR-ST-08 idempotent replay returns exact same roll without advancing RNG.
 *    - Secret GM roll (gmOnly: true) nests values inside gmOnlyDetails, leaves shared.lastRoll & checkTarget untouched,
 *      and projects to strict secret-hint allowlist for players & spectators (incl. realtime fan-out & multi-event same-revision).
 *    - projectRuntimeSnapshotForRole handles dropped GM-only containers without throwing.
 *    - GM group check prompt hides SG in gmOnlyTarget; requires explicit matching promptId + matching skill,
 *      enforces prompt mode, rejects duplicate responses, rejects stale promptId, and clearGroupCheck clears it.
 *    - rollFeed ring buffer caps at MAX_ROLL_FEED_ENTRIES (50).
 *    - Drive pool decrements on useDrive=true, returns NO_DRIVE when exhausted, rejects unbound useDrive.
 *    - Free dice-formula rolls (bounded parser, deterministic nat20 & nat1 critKind, oversized followUpToRollId rejected).
 *    - Cross-project character isolation, draft PC rejection, linkedSoloActorIds ownership parity, spectator roll denial.
 *    - presence normalization (whitespace, non-string, omitted preserves characterId, explicit null clears).
 * 2. Shared contract parity & fail-closed checks (`src/domains/session/contracts/shared-rolls.ts`).
 * 3. Real-Host HTTP + SSE integration tests (GM + Player1 + Player2 + Spectator):
 *    - Negative auth tests: spectator roll (403), player gmOnly/promptGroupCheck/clearGroupCheck/foreign PC/NPC (403),
 *      bad formula / oversized followUpToRollId / draft PC (422).
 *    - Pre-existing High kind:'presence' characterId fix: unowned PC (403), NPC (403), incomplete (422),
 *      missing (422), RULESET_MISMATCH (422) rejected without mutating session_players or roster.
 *    - Public roll broadcast over SSE; secret roll isolation for Player & Spectator across HTTP, snapshot, SSE & Last-Event-ID.
 *    - groupCheck SG hiding for Player & Spectator, clearGroupCheck, NO_DRIVE (422), completed session rejecting rolls (422).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('..', import.meta.url).pathname;
const migrationsSrc = join(root, 'server/migrations');

const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { createHost } = await import(
  pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href
);
const { generateAuthSecret } = await import(
  pathToFileURL(join(root, 'server/src/auth/index.ts')).href
);
const {
  FORGED_ROLL_RESULT_KEYS,
  MAX_ROLL_FEED_ENTRIES,
  createSessionPorts,
  projectRollDataForRole,
  projectRuntimeSnapshotForRole,
} = await import(pathToFileURL(join(root, 'server/src/modules/session/index.ts')).href);
const { createRealtimeSessionRooms } = await import(
  pathToFileURL(join(root, 'server/src/realtime/index.ts')).href
);
const { createSeededRng } = await import(
  pathToFileURL(join(root, 'src/domains/rules/kernel/index.ts')).href
);
const {
  FORGED_ROLL_RESULT_KEYS: DOMAIN_FORGED_ROLL_RESULT_KEYS,
  MAX_ROLL_FEED_ENTRIES: DOMAIN_MAX_ROLL_FEED_ENTRIES,
  readActiveGroupCheck,
  readRollFeed,
  redactSecretRollEntry,
} = await import(pathToFileURL(join(root, 'src/domains/session/contracts/shared-rolls.ts')).href);

const SECRET_HINT_KEYS = [
  'actorUserId',
  'authoritative',
  'createdAt',
  'id',
  'isSecret',
  'kind',
  'label',
  'redacted',
  'revision',
];

async function allocateFreePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('failed to allocate free TCP port')));
        return;
      }
      server.close((err) => (err ? reject(err) : resolve(address.port)));
    });
  });
}

function cookieHeaderFromResponse(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  if (raw.length > 0) return raw.map((c) => c.split(';')[0]).join('; ');
  const single = res.headers.get('set-cookie');
  if (!single) return '';
  return single
    .split(',')
    .map((part) => part.trim().split(';')[0])
    .join('; ');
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
    assert.ok(signInRes.res.status < 400, `sign-in ${email}: ${signInRes.res.status}`);
    cookie = signInRes.cookie;
  }
  assert.ok(cookie && cookie.includes('='), `cookie for ${email}`);
  return cookie;
}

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
    return { status: res.status, text, frames: [], close: () => abort.abort() };
  }

  const frames = [];
  const waiters = [];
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

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  const pump = (async () => {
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
          notifyFrame({ id, data: JSON.parse(dataLines.join('\n')), receivedAt: performance.now() });
        }
      }
    } catch {
      /* aborted */
    }
  })();

  return {
    status: res.status,
    frames,
    waitFor(predicate, timeoutMs = 4000) {
      const found = frames.find(predicate);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.findIndex((w) => w.timer === timer);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`SSE wait timeout after ${timeoutMs}ms (got ${frames.length} frames)`));
        }, timeoutMs);
        waiters.push({ predicate, resolve, timer });
      });
    },
    async close() {
      abort.abort();
      await pump.catch(() => {});
    },
  };
}

function makeActor(id, linkedSoloActorIds = []) {
  return {
    kind: 'remote-account',
    actorId: id,
    sessionId: `auth-${id}`,
    email: `${id}@example.test`,
    linkedSoloActorIds,
  };
}

function insertFixtureSession({
  db,
  sessionId,
  projectId,
  worldId,
  gmId,
  player1Id,
  player2Id,
  spectatorId,
}) {
  const now = '2026-12-23T12:00:00.000Z';
  db.prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)').run(
    worldId,
    gmId,
    'Roll Test World',
    now,
  );
  db.prepare(
    'INSERT INTO projects (id, world_id, gm_user_id, title, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(projectId, worldId, gmId, 'Roll Test Saga', 'active', now);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'gm', 1, ?), (?, ?, 'player', 1, ?), (?, ?, 'player', 1, ?)`,
  ).run(projectId, gmId, now, projectId, player1Id, now, projectId, player2Id, now);
  db.prepare(
    `INSERT INTO play_sessions (session_id, project_id, public_id, join_code, status, ruleset_key, created_at)
     VALUES (?, ?, ?, ?, 'active', 'sagatree-core', ?)`,
  ).run(
    sessionId,
    projectId,
    `S-${sessionId.slice(0, 6).toUpperCase()}`,
    `J${sessionId.slice(0, 7).toUpperCase()}`,
    now,
  );
  const roster = [
    { userId: gmId, role: 'gm', characterId: null, isOnline: true },
    { userId: player1Id, role: 'player', characterId: null, isOnline: true },
    { userId: player2Id, role: 'player', characterId: null, isOnline: true },
  ];
  if (spectatorId) {
    roster.push({ userId: spectatorId, role: 'spectator', characterId: null, isOnline: true });
  }
  db.prepare(
    `INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
     VALUES (?, ?, 0, ?, ?)`,
  ).run(
    sessionId,
    projectId,
    JSON.stringify({
      status: 'active',
      roster,
      gameplay: { scene: { id: 'sc-1', name: 'Start' }, shared: {} },
    }),
    now,
  );
  db.prepare(
    `INSERT INTO session_players (session_id, user_id, is_online, left_at)
     VALUES (?, ?, 1, NULL), (?, ?, 1, NULL), (?, ?, 1, NULL)`,
  ).run(sessionId, gmId, sessionId, player1Id, sessionId, player2Id);
  db.prepare(
    `INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 1), (?, ?, 0), (?, ?, 0)`,
  ).run(sessionId, gmId, sessionId, player1Id, sessionId, player2Id);
  if (spectatorId) {
    db.prepare(
      `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
       VALUES (?, ?, 'spectator', 1, ?)`,
    ).run(projectId, spectatorId, now);
    db.prepare(
      `INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 0)`,
    ).run(sessionId, spectatorId);
  }
}

function insertCharacter(db, {
  id,
  publicId,
  ownerId,
  name,
  type = 'pc',
  sheetStatus = 'complete',
  rulesetKey = 'sagatree-core',
  drive = 1,
  level = 4,
  strength = 4,
  perception = 3,
  athletics = 2,
  awareness = 2,
}) {
  const now = '2026-12-23T12:00:00.000Z';
  const sheet = {
    ruleset_key: rulesetKey,
    attributes: { strength, perception },
    skills: { athletics, awareness },
    sagatree_profile: { drive },
  };
  db.prepare(
    `INSERT INTO characters (id, public_id, owner_user_id, name, character_type, sheet_status, level, sheet_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, publicId, ownerId, name, type, sheetStatus, level, JSON.stringify(sheet), now, now);
}

function assertNoSecretLeak(serialized, label, forbiddenTokens) {
  for (const token of forbiddenTokens) {
    assert.ok(
      !serialized.includes(token),
      `${label}: leaked forbidden secret token ${JSON.stringify(token)} in ${serialized}`,
    );
  }
}

test('MP-R03 shared-rolls contract parity & fail-closed readers', () => {
  assert.equal(MAX_ROLL_FEED_ENTRIES, DOMAIN_MAX_ROLL_FEED_ENTRIES);
  assert.deepEqual([...FORGED_ROLL_RESULT_KEYS], [...DOMAIN_FORGED_ROLL_RESULT_KEYS]);

  // redactSecretRollEntry handles kind:'secret-hint' even when isSecret is false & strips custom label
  const redactedByKind = redactSecretRollEntry({
    id: 'r-1',
    revision: 1,
    createdAt: '',
    actorUserId: 'gm',
    kind: 'secret-hint',
    rulesetKey: 'sagatree-core',
    skill: 'awareness',
    skillLabel: 'Aufmerksamkeit',
    formula: '3d12+17',
    mode: 'normal',
    target: 20,
    natural: 12,
    naturals: [12],
    flatBonus: 5,
    total: 17,
    grade: 'failure',
    critKind: null,
    useDrive: false,
    driveSpent: 0,
    characterPublicId: null,
    characterName: null,
    promptId: null,
    note: 'secret note',
    label: 'Geheime Falle',
    isSecret: false,
    redacted: false,
    authoritative: true,
  });
  assert.equal(redactedByKind.redacted, true);
  assert.equal(redactedByKind.label, 'Verdeckter Wurf der Spielleitung');
  assert.equal(redactedByKind.formula, null);
  assert.equal(redactedByKind.total, null);

  // readRollFeed fails closed on unprojected secret entries unless allowUnredactedSecrets: true
  const rawShared = {
    rollFeed: [
      {
        id: 'r-sec',
        revision: 2,
        createdAt: '',
        actorUserId: 'gm',
        kind: 'dice',
        rulesetKey: 'sagatree-core',
        formula: '4d6+9',
        natural: 12,
        critKind: 'nat20', // inconsistent with natural 12
        total: 25,
        label: 'Versteckt',
        isSecret: true,
        redacted: false,
        authoritative: true,
      },
      {
        id: 'r-pub',
        revision: 3,
        createdAt: '',
        actorUserId: 'p1',
        kind: 'dice',
        rulesetKey: 'sagatree-core',
        formula: '1d20',
        natural: 12,
        keptRolls: [12],
        critKind: 'nat20', // inconsistent with natural 12 -> must become null
        total: 12,
        followUpToRollId: 'r-0',
        isSecret: false,
        redacted: false,
        authoritative: true,
      },
    ],
    groupCheck: {
      id: 'gc-1',
      skill: 'awareness',
      gmOnlyTarget: 19,
      responses: {
        bad: { rollId: 'r-x', total: Number.POSITIVE_INFINITY, grade: 'success', characterName: null },
        ok: { rollId: 'r-y', total: 18, grade: 'success', characterName: 'Lyra' },
      },
    },
  };
  const feedClient = readRollFeed(rawShared);
  assert.equal(feedClient[0].redacted, true);
  assert.equal(feedClient[0].total, null);
  assert.equal(feedClient[0].label, 'Verdeckter Wurf der Spielleitung');
  assert.equal(feedClient[1].critKind, null);
  assert.deepEqual(feedClient[1].keptRolls, [12]);
  assert.equal(feedClient[1].followUpToRollId, 'r-0');

  const feedGm = readRollFeed(rawShared, 'sagatree-core', undefined, {
    allowUnredactedSecrets: true,
  });
  assert.equal(feedGm[0].redacted, false);
  assert.equal(feedGm[0].total, 25);

  const gcClient = readActiveGroupCheck(rawShared);
  assert.equal(gcClient.target, null, 'readActiveGroupCheck must NOT promote gmOnlyTarget by default');
  assert.equal(Object.keys(gcClient.responses).join(','), 'ok', 'non-finite response total rejected');
  const gcGm = readActiveGroupCheck(rawShared, 'sagatree-core', undefined, { includeGmTarget: true });
  assert.equal(gcGm.target, 19);
});

test('MP-R03 deterministic resolver: authority, security hardening, groupCheck, 50-cap, Drive, critKind, realtime', () => {
  const work = mkdtempSync(join(tmpdir(), 'mp-r03-unit-'));
  let db = null;
  try {
    const boot = bootstrapHostPersistence({ dataDir: work, migrationsDir: migrationsSrc });
    assert.ok(boot.ok, `bootstrap failed: ${boot.ok ? '' : boot.error}`);
    db = boot.db;

    const gmId = 'gm-unit-1';
    const p1Id = 'p1-unit-1';
    const p1SoloId = 'solo-p1-1';
    const p2Id = 'p2-unit-1';
    const specId = 'spec-unit-1';
    const outsiderId = 'outsider-1';
    const sessionId = 'sess-unit-1';

    insertFixtureSession({
      db,
      sessionId,
      projectId: 'proj-unit-1',
      worldId: 'world-unit-1',
      gmId,
      player1Id: p1Id,
      player2Id: p2Id,
      spectatorId: specId,
    });
    insertCharacter(db, {
      id: 'pc-p1',
      publicId: 'CH-P1001',
      ownerId: p1Id,
      name: 'Lyra',
      drive: 1,
      level: 4,
      perception: 3,
      awareness: 2,
    });
    insertCharacter(db, {
      id: 'pc-p1-solo',
      publicId: 'CH-SOLO1',
      ownerId: p1SoloId,
      name: 'SoloHero',
      drive: 2,
      level: 1,
      perception: 2,
      awareness: 1,
    });
    insertCharacter(db, {
      id: 'pc-p2',
      publicId: 'CH-P2001',
      ownerId: p2Id,
      name: 'Bram',
      drive: 2,
      level: 1,
      perception: 2,
      awareness: 1,
    });
    insertCharacter(db, {
      id: 'pc-draft',
      publicId: 'CH-DRAFT',
      ownerId: p1Id,
      name: 'Draft',
      sheetStatus: 'draft',
    });
    insertCharacter(db, {
      id: 'pc-outsider',
      publicId: 'CH-OUT01',
      ownerId: outsiderId,
      name: 'StrangerPC',
    });
    insertCharacter(db, {
      id: 'npc-gm',
      publicId: 'NPCC-GM1',
      ownerId: gmId,
      name: 'Guard',
      type: 'npc',
    });

    // Null-guard crash regression: dropped GM-only container must return {} instead of throwing
    assert.deepEqual(
      projectRuntimeSnapshotForRole(
        { gmOnly: true, note: 'secret' },
        { actorId: p1Id, role: 'player' },
      ),
      {},
    );
    assert.deepEqual(projectRollDataForRole(undefined, 'player'), {});

    let rngCalls = 0;
    const baseRng = createSeededRng(42);
    let forcedNextRng = null;
    const controlledRng = () => {
      rngCalls += 1;
      if (forcedNextRng !== null) {
        const val = forcedNextRng;
        forcedNextRng = null;
        return val;
      }
      return baseRng();
    };

    const sessionPorts = createSessionPorts({ db, rng: controlledRng });
    const fanoutMessages = [];
    const realtime = createRealtimeSessionRooms({
      session: sessionPorts,
      onFanout: (msg) => fanoutMessages.push(msg),
    });
    const gmActor = makeActor(gmId);
    const p1Actor = makeActor(p1Id, [p1SoloId]);
    const p2Actor = makeActor(p2Id);
    const specActor = makeActor(specId);

    // Realtime join respects spectator role (does NOT elevate to player)
    const specJoin = realtime.join(specActor, { sessionId });
    assert.ok(specJoin.ok);
    assert.equal(specJoin.sync.role, 'spectator');
    assert.ok(realtime.join(gmActor, { sessionId }).ok);
    assert.ok(realtime.join(p1Actor, { sessionId }).ok);

    // Spectator cannot roll
    const specRollDenied = sessionPorts.commands.apply(specActor, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'spec-roll-denied',
      op: { kind: 'roll', payload: { intent: 'dice-formula', formula: '1d20' } },
    });
    assert.equal(specRollDenied.ok, false);
    assert.equal(specRollDenied.error, 'FORBIDDEN');

    // Cross-project character roll denied even for GM
    const crossProjDenied = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'gm-cross-proj',
      op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-outsider' } },
    });
    assert.equal(crossProjDenied.ok, false);
    assert.equal(crossProjDenied.error, 'FORBIDDEN');

    // Draft PC roll denied
    const draftDenied = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'draft-roll',
      op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-draft' } },
    });
    assert.equal(draftDenied.ok, false);
    assert.equal(draftDenied.error, 'INVALID_OPERATION');

    // Unbound actor useDrive denied
    const unboundDrive = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'unbound-drive',
      op: { kind: 'roll', payload: { skill: 'awareness', useDrive: true } },
    });
    assert.equal(unboundDrive.ok, false);
    assert.equal(unboundDrive.error, 'INVALID_OPERATION');

    // 1) Forged keys (incl. specialization) ignored; server computes authoritative roll
    const forgedPayload = {
      skill: 'awareness',
      characterId: 'pc-p1',
      specialization: true, // must NOT grant +2!
      total: 999,
      grade: 'critical_success',
      natural: 20,
      naturals: [20],
      flatBonus: 500,
      target: 1,
      rulesetKey: 'dnd-5.5e',
      critKind: 'nat20',
      isSecret: true,
      redacted: true,
      authoritative: true,
    };
    const res1 = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'roll-forged-1',
      op: { kind: 'roll', payload: forgedPayload },
    });
    assert.ok(res1.ok);
    assert.equal(res1.committed, true);
    const rngCallsAfterFirst = rngCalls;
    assert.ok(rngCallsAfterFirst > 0);
    const lastRoll1 = res1.snapshot.gameplay.shared.lastRoll;
    assert.equal(lastRoll1.rulesetKey, 'sagatree-core');
    // perception(3) + awareness(2) + exp(floor((4-1)/3)=1) + spec(0) = 6 (NOT 8!)
    assert.equal(lastRoll1.flatBonus, 6, 'client specialization: true must NOT grant +2');
    assert.equal(typeof lastRoll1.total, 'number');
    assert.notEqual(lastRoll1.total, 999);
    assert.equal(lastRoll1.target, 15);
    assert.equal(lastRoll1.authoritative, true);

    // 2) ADR-ST-08 idempotent replay never re-rolls RNG
    const replay1 = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'roll-forged-1',
      op: { kind: 'roll', payload: forgedPayload },
    });
    assert.ok(replay1.ok);
    assert.equal(replay1.committed, false);
    assert.equal(rngCalls, rngCallsAfterFirst);
    assert.deepEqual(replay1.snapshot.gameplay.shared.lastRoll, lastRoll1);

    // linkedSoloActorIds: player can bind and roll their migrated solo PC
    const soloPres = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 1,
      idempotencyKey: 'solo-pres',
      op: { kind: 'presence', payload: { userId: p1Id, characterId: 'pc-p1-solo', isOnline: true } },
    });
    assert.ok(soloPres.ok, `solo presence failed: ${soloPres.ok ? '' : soloPres.error}`);
    // Omitting characterId preserves bound character in both roster & session_players
    const omitPres = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 2,
      idempotencyKey: 'omit-pres',
      op: { kind: 'presence', payload: { userId: p1Id, isOnline: true } },
    });
    assert.ok(omitPres.ok);
    assert.equal(
      omitPres.snapshot.roster.find((r) => r.userId === p1Id)?.characterId,
      'pc-p1-solo',
    );
    const soloRoll = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 3,
      idempotencyKey: 'solo-roll',
      op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-p1-solo' } },
    });
    assert.ok(soloRoll.ok, `solo roll failed: ${soloRoll.ok ? '' : soloRoll.error}`);

    // Drive pool: first useDrive succeeds (1 -> 0); second returns NO_DRIVE
    const driveOk = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 4,
      idempotencyKey: 'roll-drive-1',
      op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-p1', useDrive: true } },
    });
    assert.ok(driveOk.ok);
    assert.equal(driveOk.snapshot.gameplay.shared.driveByCharacter['pc-p1'], 0);
    const driveExhausted = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 5,
      idempotencyKey: 'roll-drive-2',
      op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-p1', useDrive: true } },
    });
    assert.equal(driveExhausted.ok, false);
    assert.equal(driveExhausted.error, 'NO_DRIVE');

    // GM cannot cross-bind player 2's PC onto player 1's roster row
    const gmCrossBind = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: 5,
      idempotencyKey: 'gm-cross-bind',
      op: { kind: 'presence', payload: { userId: p1Id, characterId: 'pc-p2', isOnline: true } },
    });
    assert.equal(gmCrossBind.ok, false);
    assert.equal(gmCrossBind.error, 'FORBIDDEN');

    // 4) Secret GM roll: leaves lastRoll & checkTarget untouched, redacted for player & spectator
    const prevLastRoll = driveOk.snapshot.gameplay.shared.lastRoll;
    const prevCheckTarget = driveOk.snapshot.gameplay.shared.checkTarget;
    const secretRes = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: 5,
      idempotencyKey: 'roll-secret-1',
      op: { kind: 'roll', payload: { skill: 'awareness', target: 19, gmOnly: true } },
    });
    assert.ok(secretRes.ok);
    assert.deepEqual(secretRes.snapshot.gameplay.shared.lastRoll, prevLastRoll);
    assert.equal(secretRes.snapshot.gameplay.shared.checkTarget, prevCheckTarget);
    const rawSecret = secretRes.snapshot.gameplay.shared.rollFeed.at(-1);
    assert.equal(rawSecret.total, undefined);
    assert.ok(rawSecret.gmOnlyDetails && typeof rawSecret.gmOnlyDetails.total === 'number');

    const gmProj = projectRollDataForRole(secretRes.snapshot, 'gm');
    const gmSecret = gmProj.gameplay.shared.rollFeed.at(-1);
    assert.equal(gmSecret.redacted, false);
    assert.equal(gmSecret.total, rawSecret.gmOnlyDetails.total);
    assert.equal(gmSecret.gmOnlyDetails, undefined);

    for (const role of ['player', 'spectator']) {
      const proj = projectRuntimeSnapshotForRole(secretRes.snapshot, {
        actorId: role === 'player' ? p1Id : specId,
        role,
      });
      assert.deepEqual(Object.keys(proj.gameplay.shared.rollFeed.at(-1)).sort(), SECRET_HINT_KEYS);
    }

    // Realtime fan-out projection covers GM, Player, and Spectator
    realtime.onCommitted({
      sessionId,
      revision: secretRes.snapshot.revision,
      eventSequence: 100,
      kind: 'roll',
      actorUserId: gmId,
      payload: rawSecret,
      snapshot: secretRes.snapshot,
    });
    const gmFanout = fanoutMessages.find((m) => m.actorId === gmId);
    const p1Fanout = fanoutMessages.find((m) => m.actorId === p1Id);
    const specFanout = fanoutMessages.find((m) => m.actorId === specId);
    assert.ok(gmFanout && p1Fanout && specFanout);
    assert.equal(gmFanout.projection.shared.gameplay.shared.rollFeed.at(-1).total, gmSecret.total);
    assert.equal(p1Fanout.projection.events[0].payload.kind, 'secret-hint');
    assert.equal(specFanout.projection.events[0].payload.kind, 'secret-hint');
    assert.equal(specFanout.projection.events[0].payload.total, undefined);

    // Multi-event same-revision correlation check in realtime.resync (no eventById collision!)
    db.prepare(
      `INSERT INTO session_events (session_id, event_sequence, revision, actor_user_id, idempotency_key, payload_json)
       VALUES (?, 9001, 99, ?, 'rev99-a', ?), (?, 9002, 99, ?, 'rev99-b', ?)`,
    ).run(
      sessionId,
      gmId,
      JSON.stringify({ kind: 'note', payload: { marker: 'FIRST' } }),
      sessionId,
      gmId,
      JSON.stringify({ kind: 'note', payload: { marker: 'SECOND' } }),
    );
    const multiSync = realtime.resync(gmActor, { sessionId, clientRevision: 98 });
    assert.ok(multiSync.ok);
    const markers = multiSync.sync.events.map((e) => e.payload?.marker);
    assert.deepEqual(markers, ['FIRST', 'SECOND']);
    db.prepare('DELETE FROM session_events WHERE revision = 99 AND session_id = ?').run(sessionId);

    // 5) Group check: secret prompt rejected; skill/mode/promptId/duplicate enforced
    assert.equal(
      sessionPorts.commands.apply(gmActor, {
        sessionId,
        expectedRevision: 6,
        idempotencyKey: 'gc-secret-bad',
        op: {
          kind: 'roll',
          payload: { action: 'promptGroupCheck', skill: 'awareness', target: 17, gmOnly: true },
        },
      }).ok,
      false,
    );
    const promptRes = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: 6,
      idempotencyKey: 'gc-prompt-1',
      op: {
        kind: 'roll',
        payload: {
          action: 'promptGroupCheck',
          skill: 'awareness',
          target: 17,
          mode: 'disadvantage',
          note: 'Spürt ihr den Hinterhalt?',
        },
      },
    });
    assert.ok(promptRes.ok);
    const promptId = promptRes.snapshot.gameplay.shared.groupCheck.id;

    // Stale promptId rejected
    assert.equal(
      sessionPorts.commands.apply(p1Actor, {
        sessionId,
        expectedRevision: 7,
        idempotencyKey: 'gc-stale',
        op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-p1', promptId: 'stale' } },
      }).error,
      'INVALID_OPERATION',
    );
    // Mismatched skill rejected
    assert.equal(
      sessionPorts.commands.apply(p1Actor, {
        sessionId,
        expectedRevision: 7,
        idempotencyKey: 'gc-wrong-skill',
        op: { kind: 'roll', payload: { skill: 'athletics', characterId: 'pc-p1', promptId } },
      }).error,
      'INVALID_OPERATION',
    );
    // Matching roll enforces prompt mode ('disadvantage') even if player requests 'advantage'
    const p1Answer = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 7,
      idempotencyKey: 'gc-answer-p1',
      op: {
        kind: 'roll',
        payload: { skill: 'awareness', characterId: 'pc-p1', promptId, mode: 'advantage', target: 1 },
      },
    });
    assert.ok(p1Answer.ok);
    assert.equal(p1Answer.snapshot.gameplay.shared.lastRoll.mode, 'disadvantage');
    assert.equal(p1Answer.snapshot.gameplay.shared.lastRoll.target, 17);
    assert.ok(p1Answer.snapshot.gameplay.shared.groupCheck.responses['CH-P1001']);

    // Duplicate response for same promptId + character rejected
    assert.equal(
      sessionPorts.commands.apply(p1Actor, {
        sessionId,
        expectedRevision: 8,
        idempotencyKey: 'gc-dup',
        op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-p1', promptId } },
      }).error,
      'INVALID_OPERATION',
    );
    // Player 2 can answer with own PC
    const p2Answer = sessionPorts.commands.apply(p2Actor, {
      sessionId,
      expectedRevision: 8,
      idempotencyKey: 'gc-answer-p2',
      op: { kind: 'roll', payload: { skill: 'awareness', characterId: 'pc-p2', promptId } },
    });
    assert.ok(p2Answer.ok);
    assert.ok(p2Answer.snapshot.gameplay.shared.groupCheck.responses['CH-P2001']);

    // Clear groupCheck
    const clearRes = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: 9,
      idempotencyKey: 'gc-clear-1',
      op: { kind: 'roll', payload: { action: 'clearGroupCheck' } },
    });
    assert.ok(clearRes.ok);
    assert.equal(clearRes.snapshot.gameplay.shared.groupCheck, undefined);

    // 6) Deterministic nat20 & nat1 + oversized followUpToRollId + 50-entry cap
    assert.equal(
      sessionPorts.commands.apply(p1Actor, {
        sessionId,
        expectedRevision: 10,
        idempotencyKey: 'follow-too-long',
        op: {
          kind: 'roll',
          payload: { intent: 'dice-formula', formula: '1d6', followUpToRollId: 'x'.repeat(129) },
        },
      }).error,
      'INVALID_OPERATION',
    );

    forcedNextRng = 0.9999; // d20 -> 20
    const nat20Res = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 10,
      idempotencyKey: 'dice-nat20',
      op: { kind: 'roll', payload: { intent: 'dice-formula', formula: '1d20' } },
    });
    assert.ok(nat20Res.ok);
    assert.equal(nat20Res.snapshot.gameplay.shared.rollFeed.at(-1).natural, 20);
    assert.equal(nat20Res.snapshot.gameplay.shared.rollFeed.at(-1).critKind, 'nat20');

    forcedNextRng = 0.0; // d20 -> 1
    const nat1Res = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: 11,
      idempotencyKey: 'dice-nat1',
      op: { kind: 'roll', payload: { intent: 'dice-formula', formula: '1d20' } },
    });
    assert.ok(nat1Res.ok);
    assert.equal(nat1Res.snapshot.gameplay.shared.rollFeed.at(-1).natural, 1);
    assert.equal(nat1Res.snapshot.gameplay.shared.rollFeed.at(-1).critKind, 'nat1');

    let rev = 12;
    for (let i = 0; i < 55; i += 1) {
      const dr = sessionPorts.commands.apply(p1Actor, {
        sessionId,
        expectedRevision: rev,
        idempotencyKey: `dice-cap-${i}`,
        op: { kind: 'roll', payload: { intent: 'dice-formula', formula: '1d20+2', label: `Wurf ${i}` } },
      });
      assert.ok(dr.ok);
      assert.ok(dr.snapshot.gameplay.shared.rollFeed.length <= MAX_ROLL_FEED_ENTRIES);
      rev = dr.snapshot.revision;
    }
    assert.equal(
      sessionPorts.queries.getSnapshot(p1Actor, sessionId).snapshot.gameplay.shared.rollFeed.length,
      MAX_ROLL_FEED_ENTRIES,
    );

    // Completed session rejects rolls
    const endRes = sessionPorts.commands.apply(gmActor, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'end-session',
      op: { kind: 'status', payload: { status: 'completed' } },
    });
    assert.ok(endRes.ok);
    const afterEnd = sessionPorts.commands.apply(p1Actor, {
      sessionId,
      expectedRevision: rev + 1,
      idempotencyKey: 'roll-after-end',
      op: { kind: 'roll', payload: { intent: 'dice-formula', formula: '1d6' } },
    });
    assert.equal(afterEnd.ok, false);
    assert.equal(afterEnd.error, 'INVALID_OPERATION');
  } finally {
    db?.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('MP-R03 real-host HTTP + SSE: secret isolation, groupCheck, negative auth, presence validation', async () => {
  const work = mkdtempSync(join(tmpdir(), 'mp-r03-http-'));
  const dataDir = join(work, 'data');
  let host = null;
  let started = false;
  let db = null;
  let gmSse = null;
  let p1Sse = null;
  let specSse = null;

  try {
    mkdirSync(dataDir, { recursive: true });
    const port = await allocateFreePort();
    const baseURL = `http://127.0.0.1:${port}`;
    host = createHost({
      SAGATREE_DATA_DIR: dataDir,
      SAGATREE_PORT: String(port),
      SAGATREE_HOST: '127.0.0.1',
      SAGATREE_ENABLE_HOST_AUTH: '1',
      SAGATREE_BETTER_AUTH_SECRET: generateAuthSecret(),
      SAGATREE_AUTH_BASE_URL: baseURL,
      SAGATREE_AUTH_TRUSTED_ORIGINS: baseURL,
    });
    assert.ok(!('error' in host), `host create failed: ${JSON.stringify(host)}`);
    await host.start();
    started = true;

    const pw = `Pw-${randomBytes(8).toString('hex')}`;
    const gmCookie = await signIn(baseURL, 'gm@mp-r03.test', pw);
    const p1Cookie = await signIn(baseURL, 'p1@mp-r03.test', pw);
    const p2Cookie = await signIn(baseURL, 'p2@mp-r03.test', pw);
    const specCookie = await signIn(baseURL, 'spec@mp-r03.test', pw);

    const who = async (cookie) => {
      const r = await httpJson(baseURL, '/api/whoami', {
        headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
        cookie,
      });
      assert.equal(r.res.status, 200, `whoami failed: ${r.text}`);
      return r.json.actorId;
    };
    const gmId = await who(gmCookie);
    const p1Id = await who(p1Cookie);
    const p2Id = await who(p2Cookie);
    const specId = await who(specCookie);

    db = new DatabaseSync(join(dataDir, 'host.sqlite'));
    const sessionId = 'sess-http-r03';
    insertFixtureSession({
      db,
      sessionId,
      projectId: 'proj-http-r03',
      worldId: 'world-http-r03',
      gmId,
      player1Id: p1Id,
      player2Id: p2Id,
      spectatorId: specId,
    });
    insertCharacter(db, {
      id: 'pc-http-p1',
      publicId: 'CH-HTTP1',
      ownerId: p1Id,
      name: 'Aria',
      drive: 1,
      rulesetKey: 'sagatree-core',
    });
    insertCharacter(db, {
      id: 'pc-http-p2',
      publicId: 'CH-HTTP2',
      ownerId: p2Id,
      name: 'Bram',
      drive: 2,
      rulesetKey: 'sagatree-core',
    });
    insertCharacter(db, {
      id: 'pc-http-incomplete',
      publicId: 'CH-HTTP3',
      ownerId: p1Id,
      name: 'Draft',
      sheetStatus: 'draft',
      rulesetKey: 'sagatree-core',
    });
    insertCharacter(db, {
      id: 'pc-http-dnd',
      publicId: 'CH-HTTP4',
      ownerId: p1Id,
      name: 'Mismatch',
      rulesetKey: 'dnd-5.5e',
    });
    insertCharacter(db, {
      id: 'npc-http-gm',
      publicId: 'NPCC-HTTP1',
      ownerId: gmId,
      name: 'Bandit',
      type: 'npc',
    });

    gmSse = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, { cookie: gmCookie });
    p1Sse = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, { cookie: p1Cookie });
    specSse = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, { cookie: specCookie });
    assert.equal(gmSse.status, 200);
    assert.equal(p1Sse.status, 200);
    assert.equal(specSse.status, 200);
    await Promise.all([
      gmSse.waitFor((f) => f.data.type === 'snapshot'),
      p1Sse.waitFor((f) => f.data.type === 'snapshot'),
      specSse.waitFor((f) => f.data.type === 'snapshot'),
    ]);

    // Spectator cannot roll over HTTP
    const specDenied = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: specCookie,
      body: {
        expectedRevision: 0,
        idempotencyKey: 'spec-http-roll',
        kind: 'roll',
        payload: { intent: 'dice-formula', formula: '1d20' },
      },
    });
    assert.equal(specDenied.res.status, 403);

    // Negative auth / validation checks for player
    for (const [key, payload, expectedStatus] of [
      ['neg-gm-only', { skill: 'awareness', gmOnly: true }, 403],
      ['neg-prompt', { action: 'promptGroupCheck', skill: 'awareness', target: 15 }, 403],
      ['neg-clear', { action: 'clearGroupCheck' }, 403],
      ['neg-foreign-pc', { skill: 'awareness', characterId: 'pc-http-p2' }, 403],
      ['neg-npc', { skill: 'awareness', characterId: 'npc-http-gm' }, 403],
      ['neg-draft', { skill: 'awareness', characterId: 'pc-http-incomplete' }, 422],
      ['neg-bad-formula', { intent: 'dice-formula', formula: 'not-a-die' }, 422],
      ['neg-followup-len', { intent: 'dice-formula', formula: '1d6', followUpToRollId: 'a'.repeat(129) }, 422],
    ]) {
      const denied = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
        method: 'POST',
        headers: { Origin: baseURL },
        cookie: p1Cookie,
        body: { expectedRevision: 0, idempotencyKey: key, kind: 'roll', payload },
      });
      assert.equal(denied.res.status, expectedStatus, `${key}: expected ${expectedStatus}, got ${denied.res.status}`);
    }

    // Pre-existing High kind:'presence' validation + roster/session_players immutability
    for (const [key, charId, expectedStatus] of [
      ['pres-foreign', 'pc-http-p2', 403],
      ['pres-npc', 'npc-http-gm', 403],
      ['pres-incomplete', 'pc-http-incomplete', 422],
      ['pres-missing', 'does-not-exist', 422],
      ['pres-mismatch', 'pc-http-dnd', 422],
      ['pres-nonstring', 12345, 422],
    ]) {
      const badPres = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
        method: 'POST',
        headers: { Origin: baseURL },
        cookie: p1Cookie,
        body: {
          expectedRevision: 0,
          idempotencyKey: key,
          kind: 'presence',
          payload: { userId: p1Id, characterId: charId, isOnline: true },
        },
      });
      assert.equal(badPres.res.status, expectedStatus, `${key}: expected ${expectedStatus}, got ${badPres.res.status}`);
    }
    const p1PlayerRow = db
      .prepare('SELECT character_id FROM session_players WHERE session_id = ? AND user_id = ?')
      .get(sessionId, p1Id);
    assert.equal(p1PlayerRow?.character_id ?? null, null);
    const snapBefore = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime`, {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: p1Cookie,
    });
    assert.equal((snapBefore.json.snapshot ?? snapBefore.json).roster.find((r) => r.userId === p1Id)?.characterId, null);

    // Valid presence binds own PC
    assert.equal(
      (
        await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
          method: 'POST',
          headers: { Origin: baseURL },
          cookie: p1Cookie,
          body: {
            expectedRevision: 0,
            idempotencyKey: 'pres-ok',
            kind: 'presence',
            payload: { userId: p1Id, characterId: 'pc-http-p1', isOnline: true },
          },
        })
      ).res.status,
      200,
    );

    // Public player roll reaches GM & Spectator over SSE (sanity bound <2000ms for CI)
    const t0 = performance.now();
    const pubRoll = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: p1Cookie,
      body: {
        expectedRevision: 1,
        idempotencyKey: 'http-pub-roll',
        kind: 'roll',
        payload: {
          skill: 'awareness',
          characterId: 'pc-http-p1',
          useDrive: true,
          specialization: true,
          total: 777,
          grade: 'critical_success',
          target: 1,
          rulesetKey: 'dnd-5.5e',
        },
      },
    });
    assert.equal(pubRoll.res.status, 200, pubRoll.text);
    const pubSnap = pubRoll.json.snapshot ?? pubRoll.json;
    assert.equal(typeof pubSnap.gameplay.shared.lastRoll.total, 'number');
    assert.equal(typeof pubSnap.gameplay.shared.lastRoll.flatBonus, 'number');
    assert.notEqual(pubSnap.gameplay.shared.lastRoll.total, 777);
    assert.equal(pubSnap.gameplay.shared.lastRoll.rulesetKey, 'sagatree-core');

    const [gmFramePub, specFramePub] = await Promise.all([
      gmSse.waitFor((f) => f.data.revision === 2),
      specSse.waitFor((f) => f.data.revision === 2),
    ]);
    assert.ok(specFramePub.receivedAt - t0 < 2000, 'SSE delivery sanity bound');
    assert.equal(gmFramePub.data.payload.kind, 'check');
    assert.equal(specFramePub.data.payload.total, pubSnap.gameplay.shared.lastRoll.total);

    // Drive exhausted -> HTTP 422 NO_DRIVE
    const noDrive = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: p1Cookie,
      body: {
        expectedRevision: 2,
        idempotencyKey: 'http-no-drive',
        kind: 'roll',
        payload: { skill: 'awareness', characterId: 'pc-http-p1', useDrive: true },
      },
    });
    assert.equal(noDrive.res.status, 422);

    // Secret GM roll: full details for GM; strict secret-hint for Player & Spectator (HTTP, SSE, snapshot, Last-Event-ID)
    const secretRoll = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: {
        expectedRevision: 2,
        idempotencyKey: 'http-secret-roll',
        kind: 'roll',
        payload: { intent: 'dice-formula', formula: '3d12+17', label: 'Geheime Falle', gmOnly: true },
      },
    });
    assert.equal(secretRoll.res.status, 200, secretRoll.text);
    const secretSnap = secretRoll.json.snapshot ?? secretRoll.json;
    assert.equal(secretSnap.gameplay.shared.rollFeed.at(-1).formula, '3d12+17');

    const [gmFrameSec, p1FrameSec, specFrameSec] = await Promise.all([
      gmSse.waitFor((f) => f.data.revision === 3),
      p1Sse.waitFor((f) => f.data.revision === 3),
      specSse.waitFor((f) => f.data.revision === 3),
    ]);
    assert.equal(gmFrameSec.data.payload.formula, '3d12+17');
    const forbidden = ['3d12+17', 'Geheime Falle', 'gmOnlyDetails', 'keptRolls'];
    for (const [label, frame] of [
      ['player SSE', p1FrameSec],
      ['spectator SSE', specFrameSec],
    ]) {
      assertNoSecretLeak(JSON.stringify(frame.data), label, forbidden);
      assert.deepEqual(Object.keys(frame.data.payload).sort(), SECRET_HINT_KEYS);
      assert.deepEqual(Object.keys(frame.data.snapshot.gameplay.shared.rollFeed.at(-1)).sort(), SECRET_HINT_KEYS);
    }

    for (const [label, cookie] of [
      ['player snapshot', p1Cookie],
      ['spectator snapshot', specCookie],
    ]) {
      const snap = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime`, {
        headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
        cookie,
      });
      assert.equal(snap.res.status, 200);
      const body = snap.json.snapshot ?? snap.json;
      assertNoSecretLeak(snap.text, label, forbidden);
      assert.deepEqual(Object.keys(body.gameplay.shared.rollFeed.at(-1)).sort(), SECRET_HINT_KEYS);
      assert.equal(body.gameplay.shared.lastRoll.total, pubSnap.gameplay.shared.lastRoll.total);

      const replay = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, {
        cookie,
        headers: { 'Last-Event-ID': '2' },
      });
      try {
        const rf = await replay.waitFor((f) => f.data.revision === 3);
        assertNoSecretLeak(JSON.stringify(rf.data), `${label} replay`, forbidden);
        assert.deepEqual(Object.keys(rf.data.payload).sort(), SECRET_HINT_KEYS);
      } finally {
        await replay.close();
      }
    }

    // GM promptGroupCheck hides SG 23 from Player & Spectator; clearGroupCheck clears it
    const gcRes = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: {
        expectedRevision: 3,
        idempotencyKey: 'http-gc-prompt',
        kind: 'roll',
        payload: {
          action: 'promptGroupCheck',
          skill: 'athletics',
          target: 23,
          mode: 'disadvantage',
          note: 'Gruppenprobe',
        },
      },
    });
    assert.equal(gcRes.res.status, 200);
    assert.equal((gcRes.json.snapshot ?? gcRes.json).gameplay.shared.groupCheck.target, 23);

    const [p1FrameGc, specFrameGc] = await Promise.all([
      p1Sse.waitFor((f) => f.data.revision === 4),
      specSse.waitFor((f) => f.data.revision === 4),
    ]);
    for (const f of [p1FrameGc, specFrameGc]) {
      assert.equal(f.data.payload.target, undefined);
      assert.equal(f.data.payload.gmOnlyTarget, undefined);
      assert.equal(f.data.snapshot.gameplay.shared.groupCheck.target, undefined);
      assert.equal(f.data.snapshot.gameplay.shared.groupCheck.gmOnlyTarget, undefined);
    }

    const gcClear = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: {
        expectedRevision: 4,
        idempotencyKey: 'http-gc-clear',
        kind: 'roll',
        payload: { action: 'clearGroupCheck' },
      },
    });
    assert.equal(gcClear.res.status, 200);
    assert.equal((gcClear.json.snapshot ?? gcClear.json).gameplay.shared.groupCheck, undefined);

    // Completed session rejects rolls over HTTP (422)
    assert.equal(
      (
        await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
          method: 'POST',
          headers: { Origin: baseURL },
          cookie: gmCookie,
          body: {
            expectedRevision: 5,
            idempotencyKey: 'http-end',
            kind: 'status',
            payload: { status: 'completed' },
          },
        })
      ).res.status,
      200,
    );
    const afterEnd = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: p1Cookie,
      body: {
        expectedRevision: 6,
        idempotencyKey: 'http-after-end',
        kind: 'roll',
        payload: { intent: 'dice-formula', formula: '1d6' },
      },
    });
    assert.equal(afterEnd.res.status, 422);
  } finally {
    await gmSse?.close();
    await p1Sse?.close();
    await specSse?.close();
    db?.close();
    if (started && host) await host.stop();
    rmSync(work, { recursive: true, force: true });
  }
});
