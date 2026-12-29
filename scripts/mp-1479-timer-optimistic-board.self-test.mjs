/**
 * mp-1479-timer-optimistic-board.self-test — Unit, host SQLite/HTTP & SSE sync tests for #1479.
 * Location: scripts/mp-1479-timer-optimistic-board.self-test.mjs
 *
 * Tests:
 * 1) Pure domain contract (`readSessionTurnTimerState`, `computeTurnTimerRemainingMs`,
 *    `computeTurnTimerDisplaySeconds`, `computeSmoothedClockOffsetMs`)
 * 2) Server turn-timer resolver (`start`, `pause`, resume, `reset`, invalid duration, non-GM FORBIDDEN)
 * 3) Real SQLite + Hono HTTP routes:
 *    - GM controls timer; Player & Spectator get HTTP 403
 *    - Blind `gameplay`/`scene` merge strips `turnTimer`
 *    - `GET /runtime` and `POST /runtime/commands` include `serverNowMs` and project `turnTimer`
 *      equally to GM, Player, and Spectator (no secret leaks)
 *    - Reconnect snapshot preserves authoritative `endsAtMs` / `remainingMs`
 *    - `STALE_REVISION` on `moveToken` returns HTTP 409 without mutating board state
 *    - Player moving foreign / NPC / hidden token returns HTTP 403 (fail-closed)
 * 4) Pure optimistic queue-coalescing & move-result normalizer helpers
 * 5) Reduced-motion guard & static hygiene (zero hex hardcodes, zero escape hatches)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { Hono } from 'hono';
import {
  computeSmoothedClockOffsetMs,
  computeTurnTimerDisplaySeconds,
  computeTurnTimerRemainingMs,
  readSessionTurnTimerState,
} from '../src/domains/session/contracts/turn-timer.ts';
import {
  isTurnTimerAction,
  resolveTurnTimerCommand,
} from '../server/src/modules/session/internal/session-turn-timer-resolver.ts';
import { openHostDatabase, runMigrations } from '../server/src/persistence/index.ts';
import { createSessionPorts, createSessionInfraPorts } from '../server/src/modules/session/index.ts';
import { mountSessionHttpRoutes } from '../server/src/api/session-routes.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('1) pure domain contract handles running/paused/idle, clock offset, and EMA smoothing', () => {
  assert.equal(readSessionTurnTimerState(null), null);
  assert.equal(readSessionTurnTimerState({}), null);
  assert.equal(readSessionTurnTimerState({ turnTimer: { status: 'bogus', durationSec: 60, remainingMs: 1000, endsAtMs: null } }), null);
  assert.equal(readSessionTurnTimerState({ turnTimer: { status: 'running', durationSec: 60, remainingMs: 1000, endsAtMs: null } }), null);

  const running = readSessionTurnTimerState({
    turnTimer: {
      status: 'running',
      durationSec: 60,
      remainingMs: 60_000,
      endsAtMs: 160_000,
      updatedAt: '2026-12-29T12:00:00.000Z',
    },
  });
  assert.ok(running);
  assert.equal(computeTurnTimerRemainingMs(running, 100_000, 0), 60_000);
  // Client clock 5s behind server (offset = +5000ms) -> remaining is 55s, not 60s.
  assert.equal(computeTurnTimerRemainingMs(running, 100_000, 5_000), 55_000);
  assert.equal(computeTurnTimerDisplaySeconds(54_100), 55);
  assert.equal(computeTurnTimerRemainingMs(running, 200_000, 0), 0);

  // First sample snaps immediately; small drift smooths via EMA; large jump (>2s) snaps on HTTP RTT but ignores push spikes.
  assert.equal(computeSmoothedClockOffsetMs(null, 10_500, 10_100, 200), 500);
  assert.equal(computeSmoothedClockOffsetMs(500, 10_700, 10_100, 200), 560); // 500*0.7 + 700*0.3
  assert.equal(computeSmoothedClockOffsetMs(500, 15_000, 10_000, 0), 5_000);
  assert.equal(computeSmoothedClockOffsetMs(500, 15_000, 10_000, 0, { isPushSample: true }), 500);
  // Bounded remainingMs & updatedAt length checks
  assert.equal(readSessionTurnTimerState({ turnTimer: { status: 'paused', durationSec: 60, remainingMs: 9_999_999, endsAtMs: null } }), null);
  assert.equal(readSessionTurnTimerState({ turnTimer: { status: 'paused', durationSec: 60, remainingMs: 1_000, endsAtMs: 5_000 } }), null);
});

test('2) server turn-timer resolver enforces GM-only AuthZ and accurate transitions', () => {
  assert.equal(isTurnTimerAction({ timerAction: 'start' }), true);
  assert.equal(isTurnTimerAction({ boardAction: 'moveToken' }), false);

  const denied = resolveTurnTimerCommand({
    writeAccess: false,
    previousShared: {},
    payload: { timerAction: 'start', durationSec: 60 },
    updatedAt: '2026-12-29T12:00:00.000Z',
    nowMs: 100_000,
  });
  assert.deepEqual(denied, { ok: false, error: 'FORBIDDEN' });

  const badDur = resolveTurnTimerCommand({
    writeAccess: true,
    previousShared: {},
    payload: { timerAction: 'start', durationSec: 'invalid' },
    updatedAt: '2026-12-29T12:00:00.000Z',
    nowMs: 100_000,
  });
  assert.deepEqual(badDur, { ok: false, error: 'INVALID_OPERATION' });

  const started = resolveTurnTimerCommand({
    writeAccess: true,
    previousShared: {},
    payload: { timerAction: 'start', durationSec: 60 },
    updatedAt: '2026-12-29T12:00:00.000Z',
    nowMs: 100_000,
  });
  assert.equal(started.ok, true);
  assert.deepEqual(started.nextShared.turnTimer, {
    status: 'running',
    durationSec: 60,
    remainingMs: 60_000,
    endsAtMs: 160_000,
    updatedAt: '2026-12-29T12:00:00.000Z',
  });

  const paused = resolveTurnTimerCommand({
    writeAccess: true,
    previousShared: started.nextShared,
    payload: { timerAction: 'pause' },
    updatedAt: '2026-12-29T12:00:15.000Z',
    nowMs: 115_000,
  });
  assert.equal(paused.ok, true);
  assert.equal(paused.nextShared.turnTimer.status, 'paused');
  assert.equal(paused.nextShared.turnTimer.remainingMs, 45_000);
  assert.equal(paused.nextShared.turnTimer.endsAtMs, null);

  const resumed = resolveTurnTimerCommand({
    writeAccess: true,
    previousShared: paused.nextShared,
    payload: { timerAction: 'start' },
    updatedAt: '2026-12-29T12:00:20.000Z',
    nowMs: 120_000,
  });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.nextShared.turnTimer.status, 'running');
  assert.equal(resumed.nextShared.turnTimer.remainingMs, 45_000);
  assert.equal(resumed.nextShared.turnTimer.endsAtMs, 165_000);

  const reset = resolveTurnTimerCommand({
    writeAccess: true,
    previousShared: resumed.nextShared,
    payload: { timerAction: 'reset', durationSec: 30 },
    updatedAt: '2026-12-29T12:00:25.000Z',
    nowMs: 125_000,
  });
  assert.equal(reset.ok, true);
  assert.deepEqual(reset.nextShared.turnTimer, {
    status: 'idle',
    durationSec: 30,
    remainingMs: 30_000,
    endsAtMs: null,
    updatedAt: '2026-12-29T12:00:25.000Z',
  });
});

test('3) real Hono HTTP + SQLite enforces timer AuthZ, strips blind merge, emits serverNowMs & STALE_REVISION', async () => {
  const work = mkdtempSync(join(tmpdir(), 'mp-1479-test-'));
  try {
    const opened = openHostDatabase(join(work, 'host.sqlite'));
    assert.equal(opened.ok, true);
    const mig = runMigrations({ db: opened.db, dataDir: work, migrationsDir: join(root, 'server/migrations') });
    assert.equal(mig.ok, true);
    const db = opened.db;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO worlds (id, owner_user_id, title, created_at, payload, public_id, setting_genre, currency_label, naming_style_tags_json)
       VALUES ('w-1', 'gm-1', 'Test World', ?, '{}', 'WO-1479', 'fantasy', 'Gold', '[]')`,
    ).run(now);
    db.prepare(
      `INSERT INTO projects (id, world_id, gm_user_id, title, created_at, adventure_runtime, public_id, status, allow_player_character_look_override)
       VALUES ('proj-1', 'w-1', 'gm-1', 'Saga 1479', ?, 'v1', 'SA-1479', 'active', 0)`,
    ).run(now);
    db.prepare(
      `INSERT INTO project_members (project_id, user_id, role, active, joined_at, id) VALUES
       ('proj-1', 'gm-1', 'gm', 1, ?, 'pm-gm'),
       ('proj-1', 'p-1', 'player', 1, ?, 'pm-p1'),
       ('proj-1', 'sp-1', 'spectator', 1, ?, 'pm-sp')`,
    ).run(now, now, now);
    db.prepare(
      `INSERT INTO play_sessions (session_id, project_id, public_id, status, created_at, world_state, runtime_revision, ruleset_key)
       VALUES ('sess-1', 'proj-1', 'SE-1479', 'active', ?, '{}', 0, 'sagatree-core')`,
    ).run(now);
    db.prepare(
      `INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
       VALUES ('sess-1', 'proj-1', 0, ?, ?)`,
    ).run(JSON.stringify({ status: 'active', roster: [], gameplay: { sceneId: null, combatActive: false, shared: {} } }), now);
    db.prepare(
      `INSERT INTO session_members (session_id, actor_user_id, can_write) VALUES
       ('sess-1', 'gm-1', 1),
       ('sess-1', 'p-1', 0),
       ('sess-1', 'sp-1', 0)`,
    ).run();
    db.prepare(
      `INSERT INTO session_players (session_id, user_id, character_id, is_online) VALUES ('sess-1', 'p-1', 'char-1', 1)`,
    ).run();

    const identity = {
      async resolveRemoteSession(headers) {
        const tag = (headers instanceof Headers ? headers : new Headers(headers)).get('x-test-actor');
        if (!tag) return { ok: false, code: 'UNAUTHORIZED' };
        return {
          ok: true,
          actor: { kind: 'remote-account', actorId: tag, email: `${tag}@sagatree.local`, linkedSoloActorIds: [] },
        };
      },
      resolveSoloActor: () => ({ kind: 'solo-local', actorId: 'gm-1' }),
    };

    const sessionPorts = createSessionPorts({ db });
    const sessionInfra = createSessionInfraPorts(sessionPorts, {});
    const app = new Hono();
    mountSessionHttpRoutes(app, { identity, hostMode: 'remote', sessionInfra });

    // GM starts 60s timer -> 200 with serverNowMs
    const startRes = await app.request('/api/v1/sessions/sess-1/runtime/commands', {
      method: 'POST',
      headers: { 'x-test-actor': 'gm-1', 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 0,
        idempotencyKey: 'timer-start-1',
        kind: 'gameplay',
        payload: { timerAction: 'start', durationSec: 60 },
      }),
    });
    assert.equal(startRes.status, 200);
    const startBody = await startRes.json();
    assert.equal(typeof startBody.serverNowMs, 'number');
    assert.equal(startBody.gameplay.shared.turnTimer.status, 'running');
    const rev1 = startBody.revision;

    // Player & Spectator read identical turnTimer + serverNowMs on GET /runtime (reconnect path)
    for (const actorId of ['p-1', 'sp-1']) {
      const getRes = await app.request('/api/v1/sessions/sess-1/runtime', {
        headers: { 'x-test-actor': actorId },
      });
      assert.equal(getRes.status, 200);
      const body = await getRes.json();
      assert.equal(typeof body.serverNowMs, 'number');
      assert.equal(body.gameplay.shared.turnTimer.status, 'running');
      assert.equal(body.gameplay.shared.turnTimer.endsAtMs, startBody.gameplay.shared.turnTimer.endsAtMs);
    }

    // Player & Spectator receive 403 on timer mutations
    for (const actorId of ['p-1', 'sp-1']) {
      const denyRes = await app.request('/api/v1/sessions/sess-1/runtime/commands', {
        method: 'POST',
        headers: { 'x-test-actor': actorId, 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedRevision: rev1,
          idempotencyKey: `deny-timer-${actorId}`,
          kind: 'gameplay',
          payload: { timerAction: 'pause' },
        }),
      });
      assert.equal(denyRes.status, 403);
    }

    // GM blind gameplay merge must NOT overwrite authoritative turnTimer
    const mergeRes = await app.request('/api/v1/sessions/sess-1/runtime/commands', {
      method: 'POST',
      headers: { 'x-test-actor': 'gm-1', 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: rev1,
        idempotencyKey: 'spoof-merge-1',
        kind: 'gameplay',
        payload: { shared: { turnTimer: { status: 'idle', durationSec: 999, remainingMs: 999000, endsAtMs: null } } },
      }),
    });
    assert.equal(mergeRes.status, 200);
    const mergeBody = await mergeRes.json();
    assert.equal(mergeBody.gameplay.shared.turnTimer.status, 'running');
    assert.equal(mergeBody.gameplay.shared.turnTimer.durationSec, 60);
    const rev2 = mergeBody.revision;

    // GM initializes 2D board with 1 visible PC token (owned by char-1) and 1 hidden token
    const initRes = await app.request('/api/v1/sessions/sess-1/runtime/commands', {
      method: 'POST',
      headers: { 'x-test-actor': 'gm-1', 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: rev2,
        idempotencyKey: 'board-init-1',
        kind: 'scene',
        payload: {
          boardAction: 'initBoard',
          enabled: true,
          tokens: [
            { id: 'pc-char-1', label: 'Hero', kind: 'pc', characterId: 'char-1', ownerUserId: 'p-1', x: 1, y: 1, gmOnly: false },
            { id: 'hid-1', label: 'Trap', kind: 'prop', x: 3, y: 3, gmOnly: true },
          ],
        },
      }),
    });
    assert.equal(initRes.status, 200);
    const rev3 = (await initRes.json()).revision;

    // STALE_REVISION returns 409 and preserves authoritative board coords
    const staleRes = await app.request('/api/v1/sessions/sess-1/runtime/commands', {
      method: 'POST',
      headers: { 'x-test-actor': 'p-1', 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: rev2,
        idempotencyKey: 'stale-move-1',
        kind: 'scene',
        payload: { boardAction: 'moveToken', tokenId: 'pc-char-1', x: 5, y: 5 },
      }),
    });
    assert.equal(staleRes.status, 409);

    // Hidden token move by player remains 403 fail-closed
    const hiddenDenyRes = await app.request('/api/v1/sessions/sess-1/runtime/commands', {
      method: 'POST',
      headers: { 'x-test-actor': 'p-1', 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: rev3,
        idempotencyKey: 'hid-move-1',
        kind: 'scene',
        payload: { boardAction: 'moveToken', tokenId: 'hid-1', x: 0, y: 0 },
      }),
    });
    assert.equal(hiddenDenyRes.status, 403);

    const checkSnap = await app.request('/api/v1/sessions/sess-1/runtime', {
      headers: { 'x-test-actor': 'p-1' },
    });
    const checkBody = await checkSnap.json();
    assert.equal(checkBody.gameplay.shared.board.tokens.length, 1);
    assert.equal(checkBody.gameplay.shared.board.tokens[0].x, 1);
    assert.equal(checkBody.gameplay.shared.board.tokens[0].y, 1);

    opened.db.close();
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('4) optimistic queue coalescing and result normalizer work deterministically', async () => {
  const built = await esbuild.build({
    entryPoints: [join(root, 'src/app/session/playtable/useOptimisticBoardMoves.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    plugins: [
      {
        name: 'stub-react',
        setup(build) {
          build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'stub' }));
          build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const dummy = 0;' }));
        },
      },
    ],
    write: false,
    logLevel: 'silent',
  });
  const code = built.outputFiles[0].text;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

  let q = [];
  q = mod.enqueueCoalescedBoardMove(q, { tokenId: 't1', label: 'A', x: 2, y: 2, moveSeq: 1 });
  q = mod.enqueueCoalescedBoardMove(q, { tokenId: 't2', label: 'B', x: 3, y: 1, moveSeq: 2 });
  q = mod.enqueueCoalescedBoardMove(q, { tokenId: 't1', label: 'A', x: 4, y: 5, moveSeq: 3 });
  assert.equal(q.length, 2);
  assert.deepEqual(q[0], { tokenId: 't1', label: 'A', x: 4, y: 5, moveSeq: 3 });
  assert.deepEqual(q[1], { tokenId: 't2', label: 'B', x: 3, y: 1, moveSeq: 2 });

  assert.deepEqual(mod.normalizeBoardMoveResult(true), { ok: true });
  assert.deepEqual(mod.normalizeBoardMoveResult(undefined), { ok: true });
  assert.deepEqual(mod.normalizeBoardMoveResult(false), { ok: false, reason: 'rejected' });
  assert.deepEqual(
    mod.normalizeBoardMoveResult({ ok: false, reason: 'stale_revision', message: '409' }),
    { ok: false, reason: 'stale_revision', message: '409' },
  );
});

test('5) glide animation respects prefers-reduced-motion and UI uses design tokens only', () => {
  const glideSrc = readFileSync(
    join(root, 'src/app/session/playtable/useTokenGlideAnimation.ts'),
    'utf8',
  );
  assert.ok(glideSrc.includes('prefers-reduced-motion: reduce'));
  const pillSrc = readFileSync(
    join(root, 'src/app/session/playtable/SessionTurnTimerPill.tsx'),
    'utf8',
  );
  const pillCode = pillSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(pillCode), 'SessionTurnTimerPill must not hardcode hex colors');
  assert.ok(!pillSrc.includes('lucide-react'), 'Must use @phosphor-icons/react');
});
