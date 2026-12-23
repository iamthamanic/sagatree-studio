/**
 * mp-u05-board-2d.self-test — Contract, security & projection self-test for #1364 ([MP-U05]).
 * Location: scripts/mp-u05-board-2d.self-test.mjs
 *
 * Tests:
 * 1) Pure domain contract (clamp, normalize, readBoard2DState defense-in-depth, canMoveBoardToken)
 * 2) Server resolver with real SQLite runtime store:
 *    - GM initBoard / setBoardMode / addToken (public + gmOnly) / moveToken / toggleGmOnly / removeToken
 *    - Blind scene/gameplay merge strips `board`
 *    - Player moves own visible token OK; foreign PC / NPC / gmOnly / toggleGmOnly / addToken / removeToken -> FORBIDDEN
 *    - Spectator -> FORBIDDEN on all board actions
 * 3) Role projection trap guard:
 *    - projectRuntimeSnapshotForRole KEEPS visible tokens (`visibility: 'public'`) for BOTH player AND spectator
 *    - projectRuntimeSnapshotForRole STRIPS `gmOnly` tokens and secret board events for BOTH player AND spectator
 * 4) SagaTree DS, zero hex hardcodes, zero escape hatches, zero Atlas/Three imports, >= 44px touch target classes
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  boardCellLabel,
  canMoveBoardToken,
  readBoard2DState,
} from '../src/domains/session/contracts/board-2d.ts';
import { createSessionRuntimeStore } from '../server/src/modules/session/internal/session-runtime-store.ts';
import { projectRuntimeSnapshotForRole } from '../server/src/modules/session/session-infra-ports.ts';

function openTestRuntimeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE session_runtime (
      session_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE session_members (
      session_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      can_write INTEGER NOT NULL,
      PRIMARY KEY (session_id, actor_user_id)
    );
    CREATE TABLE session_events (
      session_id TEXT NOT NULL,
      event_sequence INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      actor_user_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      PRIMARY KEY (session_id, event_sequence)
    );
    CREATE TABLE command_idempotency (
      session_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      result_json TEXT NOT NULL,
      PRIMARY KEY (session_id, idempotency_key)
    );
    CREATE TABLE play_sessions (
      session_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL
    );
    CREATE TABLE project_members (
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (project_id, user_id)
    );
    CREATE TABLE session_players (
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      character_id TEXT,
      is_online INTEGER NOT NULL DEFAULT 1,
      left_at TEXT,
      PRIMARY KEY (session_id, user_id)
    );
  `);
  return db;
}

function seedActors(db) {
  const sessionId = 'sess-board-1';
  const projectId = 'proj-board-1';
  db.prepare('INSERT INTO play_sessions (session_id, project_id) VALUES (?, ?)').run(sessionId, projectId);
  db.prepare('INSERT INTO project_members (project_id, user_id, role, active) VALUES (?, ?, ?, 1)').run(projectId, 'gm-1', 'gm');
  db.prepare('INSERT INTO project_members (project_id, user_id, role, active) VALUES (?, ?, ?, 1)').run(projectId, 'p-1', 'player');
  db.prepare('INSERT INTO project_members (project_id, user_id, role, active) VALUES (?, ?, ?, 1)').run(projectId, 'p-2', 'player');
  db.prepare('INSERT INTO project_members (project_id, user_id, role, active) VALUES (?, ?, ?, 1)').run(projectId, 'sp-1', 'spectator');
  db.prepare('INSERT INTO session_players (session_id, user_id, character_id, is_online) VALUES (?, ?, ?, 1)').run(sessionId, 'p-1', 'char-1');
  db.prepare('INSERT INTO session_players (session_id, user_id, character_id, is_online) VALUES (?, ?, ?, 1)').run(sessionId, 'p-2', 'char-2');
  return { sessionId, projectId };
}

test('1) pure domain contract normalizes, clamps, strips gmOnly when disallowed, and checks move perms', () => {
  assert.equal(boardCellLabel(0, 0), 'A1');
  assert.equal(boardCellLabel(7, 5), 'H6');
  const raw = {
    board: {
      enabled: true,
      cols: 8,
      rows: 6,
      gridLabel: 'Taverne',
      tokens: [
        { id: 't1', label: 'Aric', kind: 'pc', characterId: 'c1', ownerUserId: 'p1', x: 99, y: -3, gmOnly: false, visibility: 'public' },
        { id: 't2', label: 'Geheimer Assassine', kind: 'npc', x: 2, y: 2, gmOnly: true, visibility: 'gm_only' },
      ],
    },
  };
  const gmView = readBoard2DState(raw, { allowGmOnly: true });
  assert.ok(gmView);
  assert.equal(gmView.tokens.length, 2);
  assert.equal(gmView.tokens[0].x, 7);
  assert.equal(gmView.tokens[0].y, 0);

  const playerView = readBoard2DState(raw, { allowGmOnly: false });
  assert.ok(playerView);
  assert.equal(playerView.tokens.length, 1);
  assert.equal(playerView.tokens[0].id, 't1');

  assert.equal(canMoveBoardToken({ role: 'gm', token: gmView.tokens[1] }), true);
  assert.equal(canMoveBoardToken({ role: 'player', token: gmView.tokens[0], actorCharacterId: 'c1', actorUserId: 'p1' }), true);
  assert.equal(canMoveBoardToken({ role: 'player', token: gmView.tokens[0], actorCharacterId: 'c2', actorUserId: 'p2' }), false);
  assert.equal(canMoveBoardToken({ role: 'player', token: gmView.tokens[1], actorCharacterId: 'c1', actorUserId: 'p1' }), false);
  assert.equal(canMoveBoardToken({ role: 'spectator', token: gmView.tokens[0] }), false);
});

test('2) resolver enforces GM/player/spectator authZ, own-token move & blocks blind scene board merges', () => {
  const db = openTestRuntimeDb();
  const { sessionId, projectId } = seedActors(db);
  const store = createSessionRuntimeStore(db);
  store.seedSession({
    sessionId,
    projectId,
    writers: ['gm-1'],
    readers: ['p-1', 'p-2', 'sp-1'],
    initial: {
      status: 'active',
      roster: [
        { userId: 'p-1', characterId: 'char-1', isOnline: true, joinedAt: '2026-01-01T00:00:00Z' },
        { userId: 'p-2', characterId: 'char-2', isOnline: true, joinedAt: '2026-01-01T00:00:00Z' },
      ],
    },
  });

  // GM initBoard
  const r1 = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 0,
    idempotencyKey: 'k1',
    op: { kind: 'scene', payload: { boardAction: 'initBoard', enabled: true, cols: 8, rows: 6, gridLabel: 'Hof' } },
  });
  assert.equal(r1.ok, true);

  // GM adds public PC1, public PC2, public NPC, and hidden gmOnly NPC
  const r2 = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 1,
    idempotencyKey: 'k2',
    op: { kind: 'scene', payload: { boardAction: 'addToken', tokenId: 'tok-p1', label: 'Aric', kind: 'pc', characterId: 'char-1', x: 1, y: 1, gmOnly: false } },
  });
  assert.equal(r2.ok, true);
  const r3 = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 2,
    idempotencyKey: 'k3',
    op: { kind: 'scene', payload: { boardAction: 'addToken', tokenId: 'tok-p2', label: 'Lyra', kind: 'pc', characterId: 'char-2', x: 2, y: 1, gmOnly: false } },
  });
  assert.equal(r3.ok, true);
  const r4 = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 3,
    idempotencyKey: 'k4',
    op: { kind: 'scene', payload: { boardAction: 'addToken', tokenId: 'tok-npc', label: 'Goblin', kind: 'npc', x: 5, y: 2, gmOnly: false } },
  });
  assert.equal(r4.ok, true);
  const r5 = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 4,
    idempotencyKey: 'k5',
    op: { kind: 'scene', payload: { boardAction: 'addToken', tokenId: 'tok-hidden', label: 'Schatten-Falle', kind: 'npc', x: 4, y: 4, gmOnly: true } },
  });
  assert.equal(r5.ok, true);

  // Blind scene merge MUST strip board
  const blind = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 5,
    idempotencyKey: 'k-blind',
    op: { kind: 'scene', payload: { shared: { board: { enabled: false, tokens: [] }, okMarker: 1 } } },
  });
  assert.equal(blind.ok, true);
  if (blind.ok) {
    assert.equal(blind.snapshot.gameplay.shared.board.tokens.length, 4);
    assert.equal(blind.snapshot.gameplay.shared.okMarker, 1);
  }

  // Player 1 moves own token -> OK
  const p1Own = store.applyCommand('p-1', {
    sessionId,
    expectedRevision: 6,
    idempotencyKey: 'k-p1-own',
    op: { kind: 'scene', payload: { boardAction: 'moveToken', tokenId: 'tok-p1', x: 3, y: 2 } },
  });
  assert.equal(p1Own.ok, true);

  // Negative AuthZ: Player 1 cannot move P2, visible NPC, hidden token, unknown token, add/remove/toggleGmOnly
  for (const [label, payload] of [
    ['p1 move p2', { boardAction: 'moveToken', tokenId: 'tok-p2', x: 4, y: 4 }],
    ['p1 move npc', { boardAction: 'moveToken', tokenId: 'tok-npc', x: 4, y: 4 }],
    ['p1 move hidden', { boardAction: 'moveToken', tokenId: 'tok-hidden', x: 0, y: 0 }],
    ['p1 move unknown', { boardAction: 'moveToken', tokenId: 'tok-does-not-exist', x: 0, y: 0 }],
    ['p1 toggleGmOnly', { boardAction: 'toggleGmOnly', tokenId: 'tok-npc', gmOnly: true }],
    ['p1 addToken', { boardAction: 'addToken', label: 'Fake', kind: 'npc', x: 0, y: 0 }],
    ['p1 removeToken', { boardAction: 'removeToken', tokenId: 'tok-p2' }],
  ]) {
    const res = store.applyCommand('p-1', {
      sessionId,
      expectedRevision: 7,
      idempotencyKey: `neg-${label}`,
      op: { kind: 'scene', payload },
    });
    assert.equal(res.ok, false, `${label} must fail`);
    if (!res.ok) assert.equal(res.error, 'FORBIDDEN', `${label} must return FORBIDDEN`);
  }

  // Spectator cannot move any token
  const spRes = store.applyCommand('sp-1', {
    sessionId,
    expectedRevision: 7,
    idempotencyKey: 'neg-sp',
    op: { kind: 'scene', payload: { boardAction: 'moveToken', tokenId: 'tok-p1', x: 0, y: 0 } },
  });
  assert.equal(spRes.ok, false);
  if (!spRes.ok) assert.equal(spRes.error, 'FORBIDDEN');

  // GM toggleGmOnly hides tok-npc & flips visibility to gm_only
  const hid = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 7,
    idempotencyKey: 'k-hide',
    op: { kind: 'scene', payload: { boardAction: 'toggleGmOnly', tokenId: 'tok-npc', gmOnly: true } },
  });
  assert.equal(hid.ok, true);

  // addToken with visibility: 'gm_only' (without gmOnly boolean) must fail-closed to hidden
  const visHidden = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 8,
    idempotencyKey: 'k-vis-hidden',
    op: { kind: 'scene', payload: { boardAction: 'addToken', tokenId: 'tok-vis-hid', label: 'VisHidden', kind: 'npc', x: 3, y: 3, visibility: 'gm_only' } },
  });
  assert.equal(visHidden.ok, true);
  if (visHidden.ok) {
    const t = visHidden.snapshot.gameplay.shared.board.tokens.find((x) => x.id === 'tok-vis-hid');
    assert.equal(t?.gmOnly, true);
    assert.equal(t?.visibility, 'gm_only');
  }

  // initBoard without reset preserves existing tokens and deduplicates duplicate IDs
  const reinit = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 9,
    idempotencyKey: 'k-reinit',
    op: {
      kind: 'scene',
      payload: {
        boardAction: 'initBoard',
        enabled: true,
        tokens: [
          { id: 'tok-p1', label: 'CLOBBER_ATTEMPT', kind: 'pc', x: 0, y: 0, gmOnly: false },
          { id: 'tok-dup', label: 'First', kind: 'prop', x: 0, y: 0, gmOnly: false },
          { id: 'tok-dup', label: 'Second', kind: 'prop', x: 1, y: 1, gmOnly: true },
        ],
      },
    },
  });
  assert.equal(reinit.ok, true);
  if (reinit.ok) {
    const toks = reinit.snapshot.gameplay.shared.board.tokens;
    const p1Tok = toks.find((x) => x.id === 'tok-p1');
    assert.equal(p1Tok?.label, 'Aric', 'existing token must not be overwritten by initBoard');
    assert.equal(toks.filter((x) => x.id === 'tok-dup').length, 1, 'duplicate token IDs must be deduplicated');
  }

  // Non-GM cannot move own token when board is disabled (enabled: false)
  const disable = store.applyCommand('gm-1', {
    sessionId,
    expectedRevision: 10,
    idempotencyKey: 'k-disable',
    op: { kind: 'scene', payload: { boardAction: 'setBoardMode', enabled: false } },
  });
  assert.equal(disable.ok, true);
  const movedWhileOff = store.applyCommand('p-1', {
    sessionId,
    expectedRevision: 11,
    idempotencyKey: 'neg-disabled',
    op: { kind: 'scene', payload: { boardAction: 'moveToken', tokenId: 'tok-p1', x: 0, y: 0 } },
  });
  assert.equal(movedWhileOff.ok, false);
  if (!movedWhileOff.ok) assert.equal(movedWhileOff.error, 'FORBIDDEN');
});

test('3) role projection KEEPS public tokens, STRIPS gmOnly & ownerUserId across nested structures', () => {
  const board = {
    enabled: true,
    cols: 8,
    rows: 6,
    gridLabel: 'Hof',
    tokens: [
      { id: 'tok-p1', label: 'Aric', kind: 'pc', ownerUserId: 'secret-user-1', x: 1, y: 1, gmOnly: false, visibility: 'public' },
      { id: 'tok-npc', label: 'Goblin', kind: 'npc', x: 5, y: 2, gmOnly: false, visibility: 'public' },
      { id: 'tok-secret', label: 'GEHEIMER_BOSS', kind: 'npc', x: 7, y: 5, gmOnly: true, visibility: 'gm_only' },
    ],
  };
  const snapshot = {
    revision: 5,
    board,
    gameplay: { shared: { board } },
    events: [{ payload: { shared: { board } } }],
  };

  for (const role of ['player', 'spectator']) {
    const projected = projectRuntimeSnapshotForRole(snapshot, { actorId: `u-${role}`, role });
    const raw = JSON.stringify(projected);
    assert.ok(!raw.includes('GEHEIMER_BOSS'), `${role} must not see hidden token`);
    assert.ok(!raw.includes('tok-secret'), `${role} must not see hidden token id`);
    assert.ok(!raw.includes('secret-user-1'), `${role} must not see ownerUserId`);
    assert.equal(projected.board.tokens.length, 2, `${role} must retain both public tokens`);
    assert.equal(projected.gameplay.shared.board.tokens.length, 2, `${role} nested gameplay.shared.board`);
    assert.equal(projected.events[0].payload.shared.board.tokens.length, 2, `${role} nested events board`);
    assert.deepEqual(projected.board.tokens.map((t) => t.id), ['tok-p1', 'tok-npc']);
  }

  const secretEvent = projectRuntimeSnapshotForRole(
    { boardAction: 'addToken', tokenId: 'tok-secret', label: 'GEHEIMER_BOSS', gmOnly: true, visibility: 'gm_only' },
    { actorId: 'u-sp', role: 'spectator' },
  );
  assert.ok(!JSON.stringify(secretEvent).includes('GEHEIMER_BOSS'));
  assert.ok(!JSON.stringify(secretEvent).includes('tok-secret'));
});

test('4) SagaTree DS invariants: zero hex hardcodes, zero escape hatches, zero lucide-react, >=44px cells', () => {
  for (const path of [
    'src/domains/session/contracts/board-2d.ts',
    'src/app/session/playtable/PlaytableBoard2D.tsx',
    'server/src/modules/session/internal/session-board-resolver.ts',
  ]) {
    const src = readFileSync(path, 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.ok(!/lucide-react/.test(code), `${path} must not use lucide-react`);
    assert.ok(!/\bas\s+any\b/.test(code), `${path} must not use as any`);
    assert.ok(!/@ts-ignore/.test(code), `${path} must not use @ts-ignore`);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(code), `${path} must not hardcode hex colors`);
    assert.ok(!/atlas-three|three\//.test(code), `${path} must not couple to Atlas/Three.js`);
  }
  const boardUi = readFileSync('src/app/session/playtable/PlaytableBoard2D.tsx', 'utf8');
  assert.ok(boardUi.includes('role="row"'), 'PlaytableBoard2D must wrap gridcell in role="row"');
  assert.ok(boardUi.includes('min-h-11 min-w-11'), 'PlaytableBoard2D token buttons must enforce >= 44px touch targets');
  assert.ok(boardUi.includes('minmax(44px, 1fr)'), 'PlaytableBoard2D cells must enforce >= 44px width');
});
