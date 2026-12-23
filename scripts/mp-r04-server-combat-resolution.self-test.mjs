#!/usr/bin/env node
/**
 * mp-r04-server-combat-resolution.self-test — Issue #1359 ([MP-R04] Server-authoritative combat).
 * Location: scripts/mp-r04-server-combat-resolution.self-test.mjs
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
  FORGED_ENCOUNTER_KEYS,
  createSessionPorts,
  projectCombatDataForRole,
  projectRuntimeSnapshotForRole,
  resolveHpStage,
} = await import(pathToFileURL(join(root, 'server/src/modules/session/index.ts')).href);
const { createRealtimeSessionRooms } = await import(
  pathToFileURL(join(root, 'server/src/realtime/index.ts')).href
);
const { createSeededRng } = await import(
  pathToFileURL(join(root, 'src/domains/rules/kernel/index.ts')).href
);
const {
  FORGED_ENCOUNTER_KEYS: DOMAIN_FORGED_ENCOUNTER_KEYS,
  currentEncounterActor,
  readEncounterState,
  resolveHpStage: domainResolveHpStage,
} = await import(pathToFileURL(join(root, 'src/domains/session/contracts/combat-encounter.ts')).href);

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
  const reqHeaders = { Accept: 'text/event-stream', Origin: baseURL, ...headers };
  if (cookie) reqHeaders.cookie = cookie;
  const res = await fetch(`${baseURL}${path}`, { method: 'GET', headers: reqHeaders, signal: abort.signal });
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
          notifyFrame({ id, data: JSON.parse(dataLines.join('\n')) });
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

function insertFixture({ db, sessionId, projectId, worldId, gmId, p1Id, p2Id, specId }) {
  const now = '2026-12-23T13:00:00.000Z';
  db.prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)').run(
    worldId,
    gmId,
    'Combat World',
    now,
  );
  db.prepare(
    'INSERT INTO projects (id, world_id, gm_user_id, title, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(projectId, worldId, gmId, 'Combat Saga', 'active', now);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'gm', 1, ?), (?, ?, 'player', 1, ?), (?, ?, 'player', 1, ?), (?, ?, 'spectator', 1, ?)`,
  ).run(projectId, gmId, now, projectId, p1Id, now, projectId, p2Id, now, projectId, specId, now);
  db.prepare(
    `INSERT INTO play_sessions (session_id, project_id, public_id, join_code, status, ruleset_key, created_at)
     VALUES (?, ?, ?, ?, 'active', 'sagatree-core', ?)`,
  ).run(sessionId, projectId, `S-${sessionId.slice(0, 6).toUpperCase()}`, `C${sessionId.slice(0, 7).toUpperCase()}`, now);
  db.prepare(
    `INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
     VALUES (?, ?, 0, ?, ?)`,
  ).run(
    sessionId,
    projectId,
    JSON.stringify({
      status: 'active',
      roster: [
        { userId: gmId, role: 'gm', characterId: null, isOnline: true },
        { userId: p1Id, role: 'player', characterId: null, isOnline: true },
        { userId: p2Id, role: 'player', characterId: null, isOnline: true },
        { userId: specId, role: 'spectator', characterId: null, isOnline: true },
      ],
      gameplay: { sceneId: 'sc-combat', combatActive: false, shared: {} },
    }),
    now,
  );
  db.prepare(
    `INSERT INTO session_players (session_id, user_id, is_online, left_at)
     VALUES (?, ?, 1, NULL), (?, ?, 1, NULL), (?, ?, 1, NULL)`,
  ).run(sessionId, gmId, sessionId, p1Id, sessionId, p2Id);
  db.prepare(
    `INSERT INTO session_members (session_id, actor_user_id, can_write)
     VALUES (?, ?, 1), (?, ?, 0), (?, ?, 0), (?, ?, 0)`,
  ).run(sessionId, gmId, sessionId, p1Id, sessionId, p2Id, sessionId, specId);
}

function insertCharacter(db, { id, publicId, ownerId, name, maxHp = 24, hp = 24, perception = 3, awareness = 2, level = 1 }) {
  const now = '2026-12-23T13:00:00.000Z';
  const sheet = {
    ruleset_key: 'sagatree-core',
    attributes: { perception, endurance: 3 },
    skills: { awareness },
    maxHp,
    hp,
  };
  db.prepare(
    `INSERT INTO characters (id, public_id, owner_user_id, name, character_type, sheet_status, level, sheet_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pc', 'complete', ?, ?, ?, ?)`,
  ).run(id, publicId, ownerId, name, level, JSON.stringify(sheet), now, now);
}

function insertNpcInstance(db, { id, projectId, sessionId, gmId, name, maxHealth = 20, currentHp = 20, initiativeBonus = 2, hidden = false }) {
  const now = '2026-12-23T13:00:00.000Z';
  const defId = `def-${id}`;
  db.prepare(
    `INSERT INTO npc_creature_definitions (id, scope, owner_user_id, status, payload, created_at, updated_at, public_id, payload_version)
     VALUES (?, 'personal', ?, 'active', '{}', ?, ?, ?, 1)`,
  ).run(defId, gmId, now, now, `ND-${id.toUpperCase()}`);
  db.prepare(
    `INSERT INTO npc_creature_instances (id, project_id, session_id, definition_id, display_name, instance_kind, sequence_number, snapshot, runtime, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'generic', 1, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    projectId,
    sessionId,
    defId,
    name,
    JSON.stringify({ name, maxHealth, initiativeBonus }),
    JSON.stringify({ currentHp, conditions: [], ...(hidden ? { hidden: true } : {}) }),
    gmId,
    now,
    now,
  );
}

test('MP-R04 contract parity: FORGED_ENCOUNTER_KEYS, resolveHpStage, readEncounterState hidden turn', () => {
  assert.deepEqual([...FORGED_ENCOUNTER_KEYS], [...DOMAIN_FORGED_ENCOUNTER_KEYS]);
  for (const [cur, max, expected] of [
    [20, 20, 'Unverletzt'],
    [15, 20, 'Angeschlagen'],
    [5, 20, 'Schwer verletzt'],
    [0, 20, 'Kampfunfähig'],
  ]) {
    assert.equal(resolveHpStage(cur, max), expected);
    assert.equal(domainResolveHpStage(cur, max), expected);
  }
  const hiddenTurnEnc = readEncounterState({
    encounter: {
      schemaVersion: 1,
      status: 'active',
      round: 2,
      currentTurnIndex: -1,
      participants: [
        { id: 'npc:gob-1', kind: 'npc', refId: 'gob-1', name: 'Goblin', initiative: 12, hpStage: 'Angeschlagen', hpRedacted: true, conditions: [] },
      ],
      authoritative: true,
    },
  });
  assert.equal(hiddenTurnEnc.currentTurnIndex, -1);
  assert.equal(currentEncounterActor(hiddenTurnEnc), null);
  assert.equal(hiddenTurnEnc.participants[0].hpRedacted, true);
  assert.equal(hiddenTurnEnc.participants[0].hpCurrent, 0);
  assert.equal(hiddenTurnEnc.participants[0].hpMax, 0);
  assert.equal(hiddenTurnEnc.participants[0].hpStage, 'Angeschlagen');
  assert.deepEqual(projectCombatDataForRole(undefined, 'player'), {});
});

test('MP-R04 deterministic resolver: AuthZ, forged keys, idempotency, spendAction, damage/NPC sync, hidden enemy projection', () => {
  const work = mkdtempSync(join(tmpdir(), 'mp-r04-unit-'));
  let db = null;
  try {
    const boot = bootstrapHostPersistence({ dataDir: work, migrationsDir: migrationsSrc });
    assert.ok(boot.ok);
    db = boot.db;

    const gmId = 'gm-c1';
    const p1Id = 'p1-c1';
    const p2Id = 'p2-c1';
    const specId = 'spec-c1';
    const sessionId = 'sess-c1';
    const projectId = 'proj-c1';

    insertFixture({ db, sessionId, projectId, worldId: 'w-c1', gmId, p1Id, p2Id, specId });
    insertCharacter(db, { id: 'pc-1', publicId: 'CH-C1', ownerId: p1Id, name: 'Lyra', maxHp: 24, hp: 24, perception: 4, awareness: 3, level: 4 });
    insertCharacter(db, { id: 'pc-2', publicId: 'CH-C2', ownerId: p2Id, name: 'Bram', maxHp: 30, hp: 30, perception: 1, awareness: 0, level: 1 });
    insertNpcInstance(db, { id: 'npc-vis', projectId, sessionId, gmId, name: 'Goblin-Späher', maxHealth: 20, currentHp: 20, initiativeBonus: 1, hidden: false });
    insertNpcInstance(db, { id: 'npc-hid', projectId, sessionId, gmId, name: 'Geheim-Assassine', maxHealth: 30, currentHp: 30, initiativeBonus: 5, hidden: true });

    // Other project NPC must be rejected cross-project
    db.prepare('INSERT INTO projects (id, world_id, gm_user_id, title, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      'proj-other',
      'w-c1',
      gmId,
      'Other Saga',
      'active',
      '2026-12-23T13:00:00.000Z',
    );
    insertNpcInstance(db, { id: 'npc-other', projectId: 'proj-other', sessionId: null, gmId, name: 'Foreign', maxHealth: 10, currentHp: 10 });

    let rngCalls = 0;
    const baseRng = createSeededRng(1359);
    const countingRng = () => {
      rngCalls += 1;
      return baseRng();
    };
    const ports = createSessionPorts({ db, rng: countingRng });
    const fanout = [];
    const realtime = createRealtimeSessionRooms({ session: ports, onFanout: (m) => fanout.push(m) });

    const gm = makeActor(gmId);
    const p1 = makeActor(p1Id);
    const p2 = makeActor(p2Id);
    const spec = makeActor(specId);
    assert.ok(realtime.join(gm, { sessionId }).ok);
    assert.ok(realtime.join(p1, { sessionId }).ok);
    assert.ok(realtime.join(spec, { sessionId }).ok);

    // Cross-project NPC rejected with uniform NPC_NOT_FOUND (no existence oracle)
    assert.equal(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: 0,
        idempotencyKey: 'cross-npc',
        op: { kind: 'combat', payload: { action: 'start', participants: [{ kind: 'npc', refId: 'npc-other' }] } },
      }).error,
      'NPC_NOT_FOUND',
    );
    // Cross-session NPC in same project rejected with NPC_NOT_FOUND
    db.prepare(
      `INSERT INTO play_sessions (session_id, project_id, public_id, join_code, status, ruleset_key, created_at)
       VALUES ('sess-other', ?, 'S-OTHER1', 'COTHER1', 'active', 'sagatree-core', '2026-12-23T13:00:00.000Z')`,
    ).run(projectId);
    insertNpcInstance(db, { id: 'npc-other-sess', projectId, sessionId: 'sess-other', gmId, name: 'OtherSessNpc', maxHealth: 10, currentHp: 10 });
    assert.equal(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: 0,
        idempotencyKey: 'cross-sess-npc',
        op: { kind: 'combat', payload: { action: 'start', participants: [{ kind: 'npc', refId: 'npc-other-sess' }] } },
      }).error,
      'NPC_NOT_FOUND',
    );
    // PC cannot be added via kind: 'npc' fallback
    assert.equal(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: 0,
        idempotencyKey: 'pc-as-npc',
        op: { kind: 'combat', payload: { action: 'start', participants: [{ kind: 'npc', refId: 'pc-1' }] } },
      }).error,
      'FORBIDDEN',
    );
    // gameplay/scene cannot overwrite combatActive or encounter
    const gpBypass = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: 0,
      idempotencyKey: 'gp-bypass',
      op: { kind: 'gameplay', payload: { combatActive: true, shared: { encounter: { status: 'active' } } } },
    });
    assert.ok(gpBypass.ok);
    assert.equal(gpBypass.snapshot.gameplay.combatActive, false);
    assert.equal(gpBypass.snapshot.gameplay.shared.encounter, undefined);

    // Demoted writer loses GM role; missing/inactive project member becomes spectator
    db.prepare('INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 0)').run(sessionId, 'orphan-1');
    assert.equal(ports.store.resolveMembership('orphan-1', sessionId).role, 'spectator');
    ports.store.setMembershipCanWrite(sessionId, gmId, false);
    assert.equal(ports.store.resolveMembership(gmId, sessionId).role, 'player');
    ports.store.setMembershipCanWrite(sessionId, gmId, true);

    // Pre-projection safety: hidden participant with visibility: 'gm_only' preserves currentTurnIndex: -1
    const visGmOnlyProj = projectRuntimeSnapshotForRole(
      {
        revision: 1,
        gameplay: {
          shared: {
            encounter: {
              schemaVersion: 1,
              status: 'active',
              round: 1,
              currentTurnIndex: 0,
              participants: [
                { id: 'npc:h1', kind: 'npc', refId: 'h1', name: 'HiddenGmOnly', visibility: 'gm_only', hpCurrent: 10, hpMax: 10 },
                { id: 'pc:pc-1', kind: 'pc', refId: 'pc-1', name: 'Lyra', hpCurrent: 24, hpMax: 24 },
              ],
            },
          },
        },
      },
      { actorId: p1Id, role: 'player' },
    );
    assert.equal(visGmOnlyProj.gameplay.shared.encounter.participants.length, 1);
    assert.equal(visGmOnlyProj.gameplay.shared.encounter.currentTurnIndex, -1);

    // Blind merge removed (revision is now 1 after gp-bypass)
    assert.equal(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: 1,
        idempotencyKey: 'blind-merge',
        op: { kind: 'combat', payload: { shared: { encounter: { status: 'active' } } } },
      }).error,
      'INVALID_OPERATION',
    );

    // Player / Spectator cannot start combat
    for (const [label, actor] of [['player', p1], ['spectator', spec]]) {
      assert.equal(
        ports.commands.apply(actor, {
          sessionId,
          expectedRevision: 1,
          idempotencyKey: `deny-start-${label}`,
          op: { kind: 'combat', payload: { action: 'start', participants: [{ kind: 'pc', refId: 'pc-1' }] } },
        }).error,
        'FORBIDDEN',
      );
    }

    // Start encounter with forged keys stripped
    const startPayload = {
      action: 'start',
      round: 99,
      status: 'ended',
      currentTurnIndex: 2,
      participants: [
        { kind: 'pc', refId: 'pc-1', initiative: 999, hpCurrent: 1, hpMax: 1 },
        { kind: 'pc', refId: 'pc-2' },
        { kind: 'npc', refId: 'npc-vis' },
        { kind: 'npc', refId: 'npc-hid' },
      ],
    };
    const startRes = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: 1,
      idempotencyKey: 'combat-start-1',
      op: { kind: 'combat', payload: startPayload },
    });
    assert.ok(startRes.ok, startRes.ok ? '' : startRes.error);
    assert.equal(startRes.snapshot.gameplay.combatActive, true);
    assert.equal(startRes.snapshot.gameplay.shared.encounter.round, 1);
    assert.equal(startRes.snapshot.gameplay.shared.encounter.status, 'active');
    assert.equal(startRes.snapshot.gameplay.shared.encounter.participants.length, 4);
    const rngAfterStart = rngCalls;
    assert.equal(rngAfterStart, 4);

    // Idempotent replay of start must NOT advance RNG
    const replayStart = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: 1,
      idempotencyKey: 'combat-start-1',
      op: { kind: 'combat', payload: startPayload },
    });
    assert.ok(replayStart.ok && replayStart.committed === false);
    assert.equal(rngCalls, rngAfterStart);

    // Starting again while active -> INVALID_OPERATION
    assert.equal(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: 2,
        idempotencyKey: 'combat-start-dup',
        op: { kind: 'combat', payload: { action: 'start', participants: [{ kind: 'pc', refId: 'pc-1' }] } },
      }).error,
      'INVALID_OPERATION',
    );

    // Non-GM denied for nextTurn, end, damage, condition (both shapes); hidden-NPC spendAction returns INVALID_OPERATION (no oracle)
    for (const [key, actor, op, expectedErr] of [
      ['p-next', p1, { kind: 'combat', payload: { action: 'nextTurn' } }, 'FORBIDDEN'],
      ['p-end', p1, { kind: 'combat', payload: { action: 'end' } }, 'FORBIDDEN'],
      ['p-dmg', p1, { kind: 'damage', payload: { participantId: 'npc:npc-vis', amount: 5, mode: 'damage' } }, 'FORBIDDEN'],
      ['p-cdmg', p1, { kind: 'combat', payload: { action: 'damage', participantId: 'npc:npc-vis', amount: 5, mode: 'damage' } }, 'FORBIDDEN'],
      ['p-cond', p1, { kind: 'condition', payload: { participantId: 'npc:npc-vis', op: 'add', condition: 'benommen' } }, 'FORBIDDEN'],
      ['p-ccond', p1, { kind: 'combat', payload: { action: 'condition', participantId: 'npc:npc-vis', op: 'add', condition: 'benommen' } }, 'FORBIDDEN'],
      ['p-spend-foreign', p1, { kind: 'combat', payload: { action: 'spendAction', participantId: 'pc:pc-2', slot: 'main' } }, 'FORBIDDEN'],
      ['p-spend-npc', p1, { kind: 'combat', payload: { action: 'spendAction', participantId: 'npc:npc-vis', slot: 'main' } }, 'FORBIDDEN'],
      ['p-spend-hidden', p1, { kind: 'combat', payload: { action: 'spendAction', participantId: 'npc:npc-hid', slot: 'main' } }, 'INVALID_OPERATION'],
      ['s-spend', spec, { kind: 'combat', payload: { action: 'spendAction', participantId: 'pc:pc-1', slot: 'main' } }, 'FORBIDDEN'],
    ]) {
      assert.equal(
        ports.commands.apply(actor, { sessionId, expectedRevision: 2, idempotencyKey: key, op }).error,
        expectedErr,
        `${key} must return ${expectedErr}`,
      );
    }

    // Projection check for hidden enemy, ownerUserId strip, visible NPC HP redaction & double-projection safety
    const p1Proj = projectRuntimeSnapshotForRole(startRes.snapshot, { actorId: p1Id, role: 'player' });
    const p1DoubleProj = projectRuntimeSnapshotForRole(p1Proj, { actorId: p1Id, role: 'player' });
    const specProj = projectRuntimeSnapshotForRole(startRes.snapshot, { actorId: specId, role: 'spectator' });
    for (const [label, proj] of [['player', p1Proj], ['player-double', p1DoubleProj], ['spectator', specProj]]) {
      const pList = proj.gameplay.shared.encounter.participants;
      assert.equal(pList.length, 3, `${label}: hidden enemy must be omitted`);
      assert.ok(!JSON.stringify(proj).includes('Geheim-Assassine'), `${label}: hidden enemy name leaked`);
      assert.ok(!JSON.stringify(proj).includes('npc-hid'), `${label}: hidden enemy id leaked`);
      assert.ok(!JSON.stringify(pList).includes('ownerUserId'), `${label}: ownerUserId leaked`);
      const visNpc = pList.find((p) => p.id === 'npc:npc-vis');
      assert.equal(visNpc.hpStage, 'Unverletzt', `${label}: hpStage must survive double projection`);
      assert.equal(visNpc.hpRedacted, true);
      assert.equal(visNpc.hpCurrent, undefined);
      assert.equal(visNpc.hpMax, undefined);
      assert.equal(visNpc.initiativeBonus, undefined);
    }

    // Step through turns to find both hidden-enemy turn and PC turn
    let rev = 2;
    let sawHiddenTurn = false;
    let sawPc1Turn = false;
    let sawPc1Refreshed = false;
    let lastSnap = startRes.snapshot;
    for (let step = 0; step < 8; step += 1) {
      const activeId = lastSnap.gameplay.shared.encounter.participants[lastSnap.gameplay.shared.encounter.currentTurnIndex].id;
      if (activeId === 'npc:npc-hid') {
        const proj = projectRuntimeSnapshotForRole(lastSnap, { actorId: p1Id, role: 'player' });
        assert.equal(proj.gameplay.shared.encounter.currentTurnIndex, -1, 'hidden turn must NOT highlight index 0');
        sawHiddenTurn = true;
      }
      if (activeId === 'pc:pc-1' && !sawPc1Turn) {
        // Player can spend own 'main' slot on own active turn; overspend returns INVALID_OPERATION
        const sp = ports.commands.apply(p1, {
          sessionId,
          expectedRevision: rev,
          idempotencyKey: 'p1-spend-main',
          op: { kind: 'combat', payload: { action: 'spendAction', participantId: 'pc:pc-1', slot: 'main' } },
        });
        assert.ok(sp.ok);
        rev = sp.snapshot.revision;
        assert.equal(
          ports.commands.apply(p1, {
            sessionId,
            expectedRevision: rev,
            idempotencyKey: 'p1-spend-main-again',
            op: { kind: 'combat', payload: { action: 'spendAction', participantId: 'pc:pc-1', slot: 'main' } },
          }).error,
          'INVALID_OPERATION',
        );
        // Player 2 cannot spend 'main' while it is Player 1's turn, but CAN spend 'reaction' off-turn
        assert.equal(
          ports.commands.apply(p2, {
            sessionId,
            expectedRevision: rev,
            idempotencyKey: 'p2-out-of-turn',
            op: { kind: 'combat', payload: { action: 'spendAction', participantId: 'pc:pc-2', slot: 'main' } },
          }).error,
          'INVALID_OPERATION',
        );
        const p2React = ports.commands.apply(p2, {
          sessionId,
          expectedRevision: rev,
          idempotencyKey: 'p2-reaction',
          op: { kind: 'combat', payload: { action: 'spendAction', participantId: 'pc:pc-2', slot: 'reaction' } },
        });
        assert.ok(p2React.ok);
        rev = p2React.snapshot.revision;
        sawPc1Turn = true;
        lastSnap = p2React.snapshot;
      } else if (activeId === 'pc:pc-1' && sawPc1Turn) {
        // Verify 'main' slot actually refreshed to 1 on next turn!
        const pc1Now = lastSnap.gameplay.shared.encounter.participants.find((p) => p.id === 'pc:pc-1');
        assert.equal(pc1Now.actions.main, 1, 'spent main slot must refresh when turn returns');
        sawPc1Refreshed = true;
      }
      const nt = ports.commands.apply(gm, {
        sessionId,
        expectedRevision: rev,
        idempotencyKey: `next-turn-${step}`,
        op: { kind: 'combat', payload: { action: 'nextTurn' } },
      });
      assert.ok(nt.ok);
      rev = nt.snapshot.revision;
      lastSnap = nt.snapshot;
    }
    assert.ok(sawHiddenTurn, 'must exercise hidden enemy turn');
    assert.ok(sawPc1Turn, 'must exercise PC1 active turn');
    assert.ok(sawPc1Refreshed, 'must verify action slot refresh on round wrap');
    assert.ok(lastSnap.gameplay.shared.encounter.round >= 2, 'round must increment on wrap');

    // Dual-shape combat:damage on visible NPC -> Angeschlagen -> Schwer verletzt -> Kampfunfähig + SQLite sync
    const d1 = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'dmg-vis-1',
      op: { kind: 'combat', payload: { action: 'damage', participantId: 'npc:npc-vis', amount: 8, mode: 'damage' } },
    });
    assert.ok(d1.ok);
    rev = d1.snapshot.revision;
    assert.equal(
      projectRuntimeSnapshotForRole(d1.snapshot, { actorId: p1Id, role: 'player' }).gameplay.shared.encounter.participants.find((p) => p.id === 'npc:npc-vis').hpStage,
      'Angeschlagen',
    );
    const d2 = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'dmg-vis-2',
      op: { kind: 'damage', payload: { participantId: 'npc:npc-vis', amount: 12, mode: 'damage' } },
    });
    assert.ok(d2.ok);
    rev = d2.snapshot.revision;
    const npcRowAfterZero = db.prepare('SELECT runtime FROM npc_creature_instances WHERE id = ?').get('npc-vis');
    const rtAfterZero = JSON.parse(npcRowAfterZero.runtime);
    assert.equal(rtAfterZero.currentHp, 0);
    assert.ok(rtAfterZero.conditions.includes('bewusstlos'));

    // Heal NPC from 0 -> clears bewusstlos
    const h1 = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'heal-vis-1',
      op: { kind: 'damage', payload: { participantId: 'npc:npc-vis', amount: 5, mode: 'heal' } },
    });
    assert.ok(h1.ok);
    rev = h1.snapshot.revision;
    const rtAfterHeal = JSON.parse(db.prepare('SELECT runtime FROM npc_creature_instances WHERE id = ?').get('npc-vis').runtime);
    assert.equal(rtAfterHeal.currentHp, 5);
    assert.ok(!rtAfterHeal.conditions.includes('bewusstlos'));
    assert.equal(
      projectRuntimeSnapshotForRole(h1.snapshot, { actorId: p1Id, role: 'player' }).gameplay.shared.encounter.participants.find((p) => p.id === 'npc:npc-vis').hpStage,
      'Schwer verletzt',
    );

    // Damage & condition on PC mirrors shared.hpByCharacter & conditionsByCharacter
    const pcDmg = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'dmg-pc-1',
      op: { kind: 'damage', payload: { participantId: 'pc:pc-1', amount: 4, mode: 'damage' } },
    });
    assert.ok(pcDmg.ok);
    rev = pcDmg.snapshot.revision;
    assert.equal(pcDmg.snapshot.gameplay.shared.hpByCharacter['pc-1'], 20);

    const pcCond = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'cond-pc-1',
      op: { kind: 'combat', payload: { action: 'condition', participantId: 'pc:pc-1', op: 'add', condition: 'vergiftet' } },
    });
    assert.ok(pcCond.ok);
    rev = pcCond.snapshot.revision;
    assert.ok(pcCond.snapshot.gameplay.shared.conditionsByCharacter['pc-1'].includes('vergiftet'));

    // Hidden NPC damage event redacted in realtime fan-out for non-GMs
    const hidDmg = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'dmg-hid-1',
      op: { kind: 'damage', payload: { participantId: 'npc:npc-hid', amount: 7, mode: 'damage' } },
    });
    assert.ok(hidDmg.ok);
    rev = hidDmg.snapshot.revision;
    const rawEvent = JSON.parse(
      db.prepare('SELECT payload_json FROM session_events WHERE session_id = ? AND revision = ?').get(sessionId, rev).payload_json,
    ).payload;
    realtime.onCommitted({
      sessionId,
      revision: rev,
      eventSequence: 99,
      kind: 'damage',
      actorUserId: gmId,
      payload: rawEvent,
      snapshot: hidDmg.snapshot,
    });
    const p1Evt = fanout.find((m) => m.actorId === p1Id).projection.events[0].payload;
    const gmEvt = fanout.find((m) => m.actorId === gmId).projection.events[0].payload;
    assert.equal(p1Evt.redacted, true);
    assert.equal(p1Evt.participantId, undefined);
    assert.equal(p1Evt.amount, undefined);
    assert.equal(gmEvt.participantId, 'npc:npc-hid');
    assert.equal(gmEvt.amount, 7);

    // Amount bounds
    for (const badAmount of [-1, 10000, 1.5, 'abc']) {
      assert.equal(
        ports.commands.apply(gm, {
          sessionId,
          expectedRevision: rev,
          idempotencyKey: `bad-amt-${String(badAmount)}`,
          op: { kind: 'damage', payload: { participantId: 'npc:npc-vis', amount: badAmount, mode: 'damage' } },
        }).error,
        'INVALID_OPERATION',
      );
    }

    // End encounter + completed session rejection
    const endEnc = ports.commands.apply(gm, {
      sessionId,
      expectedRevision: rev,
      idempotencyKey: 'combat-end',
      op: { kind: 'combat', payload: { action: 'end' } },
    });
    assert.ok(endEnc.ok);
    assert.equal(endEnc.snapshot.gameplay.combatActive, false);
    assert.equal(endEnc.snapshot.gameplay.shared.encounter.status, 'ended');
    rev = endEnc.snapshot.revision;

    assert.ok(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: rev,
        idempotencyKey: 'session-complete',
        op: { kind: 'status', payload: { status: 'completed' } },
      }).ok,
    );
    assert.equal(
      ports.commands.apply(gm, {
        sessionId,
        expectedRevision: rev + 1,
        idempotencyKey: 'after-complete',
        op: { kind: 'combat', payload: { action: 'start', participants: [{ kind: 'pc', refId: 'pc-1' }] } },
      }).error,
      'INVALID_OPERATION',
    );
  } finally {
    db?.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('MP-R04 real-host HTTP + SSE: hidden enemy & NPC HP isolation, dual-shape combat, negative auth', async () => {
  const work = mkdtempSync(join(tmpdir(), 'mp-r04-http-'));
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
    assert.ok(!('error' in host));
    await host.start();
    started = true;

    const pw = `Pw-${randomBytes(8).toString('hex')}`;
    const gmCookie = await signIn(baseURL, 'gm@mp-r04.test', pw);
    const p1Cookie = await signIn(baseURL, 'p1@mp-r04.test', pw);
    const p2Cookie = await signIn(baseURL, 'p2@mp-r04.test', pw);
    const specCookie = await signIn(baseURL, 'spec@mp-r04.test', pw);
    const who = async (cookie) => {
      const r = await httpJson(baseURL, '/api/whoami', {
        headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
        cookie,
      });
      assert.equal(r.res.status, 200);
      return r.json.actorId;
    };
    const [gmId, p1Id, p2Id, specId] = await Promise.all([who(gmCookie), who(p1Cookie), who(p2Cookie), who(specCookie)]);

    db = new DatabaseSync(join(dataDir, 'host.sqlite'));
    const sessionId = 'sess-http-r04';
    const projectId = 'proj-http-r04';
    insertFixture({ db, sessionId, projectId, worldId: 'w-http-r04', gmId, p1Id, p2Id, specId });
    insertCharacter(db, { id: 'pc-h1', publicId: 'CH-H1', ownerId: p1Id, name: 'Aria', maxHp: 24, hp: 24 });
    insertCharacter(db, { id: 'pc-h2', publicId: 'CH-H2', ownerId: p2Id, name: 'Kael', maxHp: 28, hp: 28 });
    insertNpcInstance(db, { id: 'npc-h-vis', projectId, sessionId, gmId, name: 'Skelett', maxHealth: 16, currentHp: 16, hidden: false });
    insertNpcInstance(db, { id: 'npc-h-hid', projectId, sessionId, gmId, name: 'Schattenmeister', maxHealth: 40, currentHp: 40, hidden: true });

    gmSse = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, { cookie: gmCookie });
    p1Sse = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, { cookie: p1Cookie });
    specSse = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, { cookie: specCookie });
    await Promise.all([
      gmSse.waitFor((f) => f.data.type === 'snapshot'),
      p1Sse.waitFor((f) => f.data.type === 'snapshot'),
      specSse.waitFor((f) => f.data.type === 'snapshot'),
    ]);

    // Player & Spectator denied on combat start
    for (const [label, cookie] of [['player', p1Cookie], ['spectator', specCookie]]) {
      const denied = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
        method: 'POST',
        headers: { Origin: baseURL },
        cookie,
        body: {
          expectedRevision: 0,
          idempotencyKey: `http-deny-start-${label}`,
          kind: 'combat',
          payload: { action: 'start', participants: [{ kind: 'pc', refId: 'pc-h1' }] },
        },
      });
      assert.equal(denied.res.status, 403);
    }

    // GM starts encounter; check visible participantCount & GET /runtime double-projection hpStage
    const start = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: {
        expectedRevision: 0,
        idempotencyKey: 'http-start',
        kind: 'combat',
        payload: {
          action: 'start',
          participants: [
            { kind: 'pc', refId: 'pc-h1' },
            { kind: 'npc', refId: 'npc-h-vis' },
            { kind: 'npc', refId: 'npc-h-hid' },
          ],
        },
      },
    });
    assert.equal(start.res.status, 200, start.text);
    const gmStartBody = start.json.snapshot ?? start.json;
    assert.equal(gmStartBody.gameplay.shared.encounter.participants.length, 3);

    const [p1Start, specStart] = await Promise.all([
      p1Sse.waitFor((f) => f.data.revision === 1),
      specSse.waitFor((f) => f.data.revision === 1),
    ]);
    for (const [label, frame] of [['player', p1Start], ['spectator', specStart]]) {
      const serialized = JSON.stringify(frame.data);
      assert.ok(!serialized.includes('Schattenmeister'), `${label} leaked hidden enemy name`);
      assert.ok(!serialized.includes('npc-h-hid'), `${label} leaked hidden enemy id`);
      assert.equal(frame.data.payload.participantCount, 2, `${label} must see visible participantCount only`);
      const vis = frame.data.snapshot.gameplay.shared.encounter.participants.find((p) => p.id === 'npc:npc-h-vis');
      assert.equal(vis.hpStage, 'Unverletzt');
      assert.equal(vis.hpCurrent, undefined);
      assert.equal(vis.hpMax, undefined);
    }
    // GET /runtime double-projection regression check: visible NPC must STAY 'Unverletzt' (never 'Kampfunfähig')
    const p1GetSnap = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime`, {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: p1Cookie,
    });
    assert.equal(p1GetSnap.res.status, 200);
    const p1GetVis = (p1GetSnap.json.snapshot ?? p1GetSnap.json).gameplay.shared.encounter.participants.find(
      (p) => p.id === 'npc:npc-h-vis',
    );
    assert.equal(p1GetVis.hpStage, 'Unverletzt', 'double-projection must preserve hpStage on GET /runtime');

    // GM damages visible NPC via dual-shape combat:damage -> no numeric HP leaked in player/spectator SSE or Last-Event-ID
    const dmg = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: {
        expectedRevision: 1,
        idempotencyKey: 'http-dmg-vis',
        kind: 'combat',
        payload: { action: 'damage', participantId: 'npc:npc-h-vis', amount: 13, mode: 'damage' },
      },
    });
    assert.equal(dmg.res.status, 200, dmg.text);
    const [p1Dmg, specDmg] = await Promise.all([
      p1Sse.waitFor((f) => f.data.revision === 2),
      specSse.waitFor((f) => f.data.revision === 2),
    ]);
    for (const [label, frame] of [['player', p1Dmg], ['spectator', specDmg]]) {
      assert.equal(frame.data.payload.hpStage, 'Schwer verletzt', `${label} stage mismatch`);
      assert.equal(frame.data.payload.hpCurrent, undefined);
      assert.equal(frame.data.payload.hpMax, undefined);
      assert.equal(frame.data.payload.amount, undefined);
      assert.equal(frame.data.payload.gmOnlyDetails, undefined);
    }

    // Last-Event-ID replay redacts NPC numeric HP
    const replay = await openSseClient(baseURL, `/api/v1/sessions/${sessionId}/runtime/stream`, {
      cookie: specCookie,
      headers: { 'Last-Event-ID': '1' },
    });
    try {
      const rf = await replay.waitFor((f) => f.data.revision === 2);
      assert.equal(rf.data.payload.hpStage, 'Schwer verletzt');
      assert.equal(rf.data.payload.amount, undefined);
      assert.equal(rf.data.payload.hpCurrent, undefined);
    } finally {
      await replay.close();
    }

    // GM ends encounter
    const end = await httpJson(baseURL, `/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { expectedRevision: 2, idempotencyKey: 'http-end', kind: 'combat', payload: { action: 'end' } },
    });
    assert.equal(end.res.status, 200);
    assert.equal((end.json.snapshot ?? end.json).gameplay.combatActive, false);
  } finally {
    await gmSse?.close();
    await p1Sse?.close();
    await specSse?.close();
    if (started && host) await host.stop();
    db?.close();
    rmSync(work, { recursive: true, force: true });
  }
});
