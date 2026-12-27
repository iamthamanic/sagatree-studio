#!/usr/bin/env node
/**
 * stabilization-high-blockers.self-test — Regression tests for:
 * - F-01: Stored DOM XSS escaping (`escapeHtml`) in atlas-prototype-runtime.mjs
 * - F-02 / F-02b: linkedSoloActorIds on /api/v1/projects/:id/members, /runtime, /runtime/commands
 * - F-04: hasDirectorStageAccess requires active = 1 and honors linkedSoloActorIds
 * - F-06: bounded 512 KB request bodies return HTTP 413 on session routes
 * - F-07: listEventsSince enforces LIMIT 200 and returns truncated: true
 * - F-08: sanitizeCustomDecalDataUrl enforces dimension cap for PNG, JPEG (SOF0/SOF2), WebP (VP8 /VP8L/VP8X)
 * - Block 4: checkSolavisEngineBoundaries rejects UnrealBloomPass, GTAOPass, and non-allowlisted AudioContext
 *
 * Location: scripts/stabilization-high-blockers.self-test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { Hono } from 'hono';
import { checkSolavisEngineBoundaries } from './architecture-boundary-check.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const { openHostDatabase, runMigrations } = await import('../server/src/persistence/index.ts');
const { createProjectPorts } = await import('../server/src/modules/project/index.ts');
const { createSessionPorts, createSessionInfraPorts } = await import('../server/src/modules/session/index.ts');
const { hasDirectorStageAccess } = await import('../server/src/modules/session/internal/session-solavis-stage-resolver.ts');
const { createSessionRuntimeStore } = await import('../server/src/modules/session/internal/session-runtime-store.ts');
const { mountProjectHttpRoutes } = await import('../server/src/api/project-routes.ts');
const { mountSessionHttpRoutes } = await import('../server/src/api/session-routes.ts');

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

function makePngDataUrl(width, height) {
  const buf = Buffer.alloc(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function makeJpegDataUrl(width, height, sofMarker = 0xc0) {
  // SOI + SOFn segment (length 11, precision 8, height BE16, width BE16, 1 component)
  const buf = Buffer.from([
    0xff, 0xd8,
    0xff, sofMarker, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

function makeWebpVp8xDataUrl(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff; buf[25] = (w >> 8) & 0xff; buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff; buf[28] = (h >> 8) & 0xff; buf[29] = (h >> 16) & 0xff;
  return `data:image/webp;base64,${buf.toString('base64')}`;
}

function makeWebpVp8lDataUrl(width, height) {
  const buf = Buffer.alloc(25);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(17, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(5, 16);
  buf[20] = 0x2f;
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf.writeUInt32LE(bits >>> 0, 21);
  return `data:image/webp;base64,${buf.toString('base64')}`;
}

function makeWebpVp8LossyDataUrl(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf[23] = 0x9d; buf[24] = 0x01; buf[25] = 0x2a;
  buf.writeUInt16LE(width & 0x3fff, 26);
  buf.writeUInt16LE(height & 0x3fff, 28);
  return `data:image/webp;base64,${buf.toString('base64')}`;
}

// ── F-01: Atlas prototype DOM XSS escaping ──────────────────────────────────
await check('F-01 escapeHtml escapes all XSS metacharacters and guards renderers', () => {
  const runtimeSrc = readFileSync(
    join(root, 'src/app/world/atlas/unified/prototype3d/atlas-prototype-runtime.mjs'),
    'utf8',
  );
  const helperMatch = runtimeSrc.match(/const escapeHtml=v=>[^\n]+;/);
  assert.ok(helperMatch, 'escapeHtml helper must exist');
  const escapeHtml = new Function(`${helperMatch[0]} return escapeHtml;`)();
  const payload = `<img src=x onerror="alert('xss')">&`;
  assert.equal(escapeHtml(payload), '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;');
  assert.equal(escapeHtml(null), '');
  for (const fn of ['ensureNavFilter', 'renderCategoryGroup', 'renderPlaceNode', 'renderNavigation', 'renderTools', 'renderPalette']) {
    const idx = runtimeSrc.indexOf(`function ${fn}(`);
    assert.ok(idx !== -1, `${fn} must exist`);
    const snippet = runtimeSrc.slice(idx, idx + 2200);
    assert.ok(snippet.includes('escapeHtml('), `${fn} must use escapeHtml(...)`);
  }
});

// ── F-02, F-02b, F-04, F-06, F-07: Real Hono HTTP + SQLite store tests ──────
const work = mkdtempSync(join(tmpdir(), 'stabilize-high-blockers-'));
try {
  const opened = openHostDatabase(join(work, 'host.sqlite'));
  assert.equal(opened.ok, true);
  const mig = runMigrations({ db: opened.db, dataDir: work, migrationsDir: join(root, 'server/migrations') });
  assert.equal(mig.ok, true);
  const db = opened.db;

  const soloOwnerId = 'solo-owner-1';
  const remoteOwnerId = 'remote-owner-1';
  const outsiderId = 'remote-outsider-1';
  const projectId = 'proj-stab-1';
  const sessionId = 'sess-stab-1';
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO worlds (id, owner_user_id, title, created_at, payload, public_id, setting_genre, currency_label, naming_style_tags_json)
     VALUES ('world-1', ?, 'Stabilize World', ?, '{}', 'WO-STAB1', 'fantasy', 'Gold', '[]')`,
  ).run(soloOwnerId, now);
  db.prepare(
    `INSERT INTO projects (id, world_id, gm_user_id, title, created_at, adventure_runtime, public_id, status, allow_player_character_look_override)
     VALUES (?, 'world-1', ?, 'Stabilize Saga', ?, 'v1', 'SA-STAB1', 'active', 0)`,
  ).run(projectId, soloOwnerId, now);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at, id)
     VALUES (?, ?, 'gm', 1, ?, 'pm-stab-1')`,
  ).run(projectId, soloOwnerId, now);
  db.prepare(
    `INSERT INTO play_sessions (session_id, project_id, public_id, status, created_at, world_state, runtime_revision, ruleset_key)
     VALUES (?, ?, 'SE-STAB1', 'active', ?, '{}', 0, 'sagatree-core')`,
  ).run(sessionId, projectId, now);
  db.prepare(
    `INSERT INTO session_runtime (session_id, project_id, revision, state_json, updated_at)
     VALUES (?, ?, 0, ?, ?)`,
  ).run(sessionId, projectId, JSON.stringify({ phase: 'lobby', tokens: {} }), now);
  db.prepare(
    `INSERT INTO session_members (session_id, actor_user_id, can_write)
     VALUES (?, ?, 1)`,
  ).run(sessionId, soloOwnerId);

  const actorFor = (tag) => {
    if (tag === 'linked-owner') {
      return {
        ok: true,
        actor: {
          kind: 'remote-account',
          actorId: remoteOwnerId,
          email: 'owner@sagatree.local',
          linkedSoloActorIds: [soloOwnerId],
        },
      };
    }
    if (tag === 'outsider') {
      return {
        ok: true,
        actor: {
          kind: 'remote-account',
          actorId: outsiderId,
          email: 'outsider@sagatree.local',
          linkedSoloActorIds: [],
        },
      };
    }
    return { ok: false, error: 'AUTH_REQUIRED', reason: 'missing' };
  };

  const identity = {
    async resolveRemoteSession(headers) {
      const h = headers instanceof Headers ? headers : new Headers(headers);
      const r = actorFor(h.get('x-test-actor'));
      return r.ok ? r : { ok: false, code: 'UNAUTHORIZED' };
    },
    resolveSoloActor() {
      return { kind: 'solo-local', actorId: soloOwnerId };
    },
  };

  const projectPorts = createProjectPorts(db);
  const sessionPorts = createSessionPorts({ db });
  const sessionInfra = createSessionInfraPorts(sessionPorts, {});
  const app = new Hono();
  mountProjectHttpRoutes(app, { identity, hostMode: 'remote', project: projectPorts });
  mountSessionHttpRoutes(app, { identity, hostMode: 'remote', sessionInfra });

  await check('F-02 GET /api/v1/projects/:id/members honors linkedSoloActorIds (200 owner, 403 outsider)', async () => {
    const ownerRes = await app.request(`/api/v1/projects/${projectId}/members`, {
      headers: { 'x-test-actor': 'linked-owner' },
    });
    assert.equal(ownerRes.status, 200);
    const body = await ownerRes.json();
    assert.equal(Array.isArray(body.members), true);
    assert.equal(body.members.length, 1);

    const outRes = await app.request(`/api/v1/projects/${projectId}/members`, {
      headers: { 'x-test-actor': 'outsider' },
    });
    assert.equal(outRes.status, 403);
  });

  await check('F-02b GET /api/v1/sessions/:id/runtime and POST /runtime/commands honor linkedSoloActorIds', async () => {
    const ownerRes = await app.request(`/api/v1/sessions/${sessionId}/runtime`, {
      headers: { 'x-test-actor': 'linked-owner' },
    });
    assert.equal(ownerRes.status, 200);

    const outRes = await app.request(`/api/v1/sessions/${sessionId}/runtime`, {
      headers: { 'x-test-actor': 'outsider' },
    });
    assert.equal(outRes.status, 403);

    const cmdRes = await app.request(`/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { 'x-test-actor': 'linked-owner', 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 0,
        idempotencyKey: 'stab-cmd-1',
        command: { kind: 'solavis.mood.set', moodId: 'tavern', transitionMs: 250 },
      }),
    });
    assert.notEqual(cmdRes.status, 403, 'linked owner must not receive 403 on runtime command');
    assert.ok(cmdRes.status === 200 || cmdRes.status === 422, `unexpected status ${cmdRes.status}`);
  });

  await check('F-04 hasDirectorStageAccess enforces active = 1 and linkedSoloActorIds', () => {
    const directorSoloId = 'solo-director-1';
    const directorRemoteId = 'remote-director-1';
    db.prepare(
      `INSERT INTO project_members (project_id, user_id, role, active, joined_at, id)
       VALUES (?, ?, 'director', 1, ?, 'pm-stab-dir')`,
    ).run(projectId, directorSoloId, now);
    assert.equal(hasDirectorStageAccess(db, sessionId, directorRemoteId, false, [directorRemoteId, directorSoloId]), true);
    assert.equal(hasDirectorStageAccess(db, sessionId, outsiderId, false, [outsiderId]), false);
    db.prepare('UPDATE project_members SET active = 0 WHERE id = ?').run('pm-stab-dir');
    assert.equal(hasDirectorStageAccess(db, sessionId, directorRemoteId, false, [directorRemoteId, directorSoloId]), false);
    assert.equal(hasDirectorStageAccess(db, sessionId, directorRemoteId, true, [directorRemoteId]), true);
  });

  await check('F-06 oversized session runtime command body (>512 KB) returns HTTP 413', async () => {
    const huge = JSON.stringify({
      expectedRevision: 0,
      idempotencyKey: 'stab-huge-1',
      command: { kind: 'session.note', text: 'x'.repeat(540 * 1024) },
    });
    const res = await app.request(`/api/v1/sessions/${sessionId}/runtime/commands`, {
      method: 'POST',
      headers: { 'x-test-actor': 'linked-owner', 'content-type': 'application/json' },
      body: huge,
    });
    assert.equal(res.status, 413);
  });

  await check('F-07 listEventsSince enforces LIMIT 200 and reports truncated: true', () => {
    const insertEvent = db.prepare(
      `INSERT INTO session_events (session_id, event_sequence, revision, actor_user_id, idempotency_key, payload_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (let i = 1; i <= 205; i += 1) {
      insertEvent.run(
        sessionId,
        i,
        i,
        soloOwnerId,
        `evt-${i}`,
        JSON.stringify({ kind: 'test.event', payload: { n: i } }),
      );
    }
    const store = createSessionRuntimeStore(db);
    const res = store.listEventsSince(remoteOwnerId, sessionId, 0, [remoteOwnerId, soloOwnerId]);
    assert.equal(res.ok, true);
    assert.equal(res.events.length, 200);
    assert.equal(res.truncated, true);
  });

  await check('H-03 oversized project route body (>512 KB) returns HTTP 413', async () => {
    const res = await app.request('/api/v1/projects', {
      method: 'POST',
      headers: { 'x-test-actor': 'linked-owner', 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'x'.repeat(540 * 1024) }),
    });
    assert.equal(res.status, 413);
  });

  await check('H-01 resolveSolavisStageCueCommand honors linkedSoloActorIds for director role', async () => {
    const { resolveSolavisStageCueCommand } = await import(
      '../server/src/modules/session/internal/session-solavis-stage-resolver.ts'
    );
    const dirSolo = 'solo-dir-cue';
    const dirRemote = 'remote-dir-cue';
    db.prepare(
      `INSERT INTO project_members (project_id, user_id, role, active, joined_at, id)
       VALUES (?, ?, 'director', 1, ?, 'pm-stab-dircue')`,
    ).run(projectId, dirSolo, now);
    const res = resolveSolavisStageCueCommand({
      db,
      sessionId,
      actorUserId: dirRemote,
      actorIds: [dirRemote, dirSolo],
      writeAccess: false,
      previousShared: {},
      payload: { solavisStage: { moodId: 'tavern' } },
      updatedAt: now,
    });
    assert.notEqual(res.ok ? 'OK' : res.error, 'FORBIDDEN');
    db.prepare('UPDATE project_members SET active = 0 WHERE id = ?').run('pm-stab-dircue');
    const denied = resolveSolavisStageCueCommand({
      db,
      sessionId,
      actorUserId: dirRemote,
      actorIds: [dirRemote, dirSolo],
      writeAccess: false,
      previousShared: {},
      payload: { solavisStage: { moodId: 'tavern' } },
      updatedAt: now,
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, 'FORBIDDEN');
  });

  await check('Codex P2-5067603116 leavePlaySession revokes primary and linked solo memberships', async () => {
    const { SessionAccessStore } = await import(
      '../server/src/modules/session/internal/session-access-store.ts'
    );
    const leaveRemote = 'remote-leave-1';
    const leaveSolo = 'solo-leave-1';
    db.prepare(
      `INSERT INTO session_players (session_id, user_id, is_online)
       VALUES (?, ?, 1)`,
    ).run(sessionId, leaveSolo);
    db.prepare(
      `INSERT INTO session_members (session_id, actor_user_id, can_write)
       VALUES (?, ?, 1)`,
    ).run(sessionId, leaveRemote);
    db.prepare(
      `INSERT INTO session_members (session_id, actor_user_id, can_write)
       VALUES (?, ?, 1)`,
    ).run(sessionId, leaveSolo);

    const accessStore = new SessionAccessStore(db, projectPorts);
    const left = accessStore.leavePlaySession([leaveRemote, leaveSolo], sessionId);
    assert.equal(left.ok, true);
    assert.equal(left.value.left, true);

    const remainingPlayers = db
      .prepare('SELECT COUNT(*) AS c FROM session_players WHERE session_id = ? AND user_id IN (?, ?)')
      .get(sessionId, leaveRemote, leaveSolo);
    const remainingMembers = db
      .prepare('SELECT COUNT(*) AS c FROM session_members WHERE session_id = ? AND actor_user_id IN (?, ?)')
      .get(sessionId, leaveRemote, leaveSolo);
    assert.equal(Number(remainingPlayers.c), 0, 'all linked session_players rows must be deleted');
    assert.equal(Number(remainingMembers.c), 0, 'all linked session_members rows must be deleted');

    const store = createSessionRuntimeStore(db);
    const snap = store.readSnapshot(leaveRemote, sessionId, [leaveRemote, leaveSolo]);
    assert.equal(snap.ok, false, 'former member must no longer read snapshot via linked actorId');
  });

  opened.db.close();
} finally {
  rmSync(work, { recursive: true, force: true });
}

// ── F-08: sanitizeCustomDecalDataUrl dimensions across PNG, JPEG, WebP ─────
await check('F-08 sanitizeCustomDecalDataUrl validates PNG, JPEG (SOF0/SOF2), and WebP (VP8X/VP8L/VP8 ) dimensions', async () => {
  const outDir = join(root, 'node_modules/.cache/stabilize-decal-test');
  mkdirSync(outDir, { recursive: true });
  const outFile = join(outDir, 'creator-style-catalog.mjs');
  await esbuild.build({
    entryPoints: [join(root, 'src/domains/character/avatar/creator-style-catalog.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: outFile,
    logLevel: 'silent',
  });
  const { sanitizeCustomDecalDataUrl, MAX_CUSTOM_DECAL_DIMENSION } = await import(outFile);
  const okDim = Math.min(256, MAX_CUSTOM_DECAL_DIMENSION);
  const badDim = MAX_CUSTOM_DECAL_DIMENSION + 100;

  assert.ok(sanitizeCustomDecalDataUrl(makePngDataUrl(okDim, okDim)), 'valid PNG accepted');
  assert.equal(sanitizeCustomDecalDataUrl(makePngDataUrl(badDim, okDim)), undefined, 'oversized PNG rejected');

  assert.ok(sanitizeCustomDecalDataUrl(makeJpegDataUrl(okDim, okDim, 0xc0)), 'valid JPEG SOF0 accepted');
  assert.equal(sanitizeCustomDecalDataUrl(makeJpegDataUrl(badDim, okDim, 0xc0)), undefined, 'oversized JPEG SOF0 rejected');
  assert.ok(sanitizeCustomDecalDataUrl(makeJpegDataUrl(okDim, okDim, 0xc2)), 'valid JPEG SOF2 accepted');
  assert.equal(sanitizeCustomDecalDataUrl(makeJpegDataUrl(okDim, badDim, 0xc2)), undefined, 'oversized JPEG SOF2 rejected');

  assert.ok(sanitizeCustomDecalDataUrl(makeWebpVp8xDataUrl(okDim, okDim)), 'valid WebP VP8X accepted');
  assert.equal(sanitizeCustomDecalDataUrl(makeWebpVp8xDataUrl(badDim, okDim)), undefined, 'oversized WebP VP8X rejected');
  assert.ok(sanitizeCustomDecalDataUrl(makeWebpVp8lDataUrl(okDim, okDim)), 'valid WebP VP8L accepted');
  assert.equal(sanitizeCustomDecalDataUrl(makeWebpVp8lDataUrl(badDim, okDim)), undefined, 'oversized WebP VP8L rejected');
  assert.ok(sanitizeCustomDecalDataUrl(makeWebpVp8LossyDataUrl(okDim, okDim)), 'valid WebP VP8 accepted');
  assert.equal(sanitizeCustomDecalDataUrl(makeWebpVp8LossyDataUrl(okDim, badDim)), undefined, 'oversized WebP VP8 rejected');
});

// ── Block 4: Solavis-Only boundary enforcement ──────────────────────────────
await check('Block 4 checkSolavisEngineBoundaries rejects UnrealBloomPass, GTAOPass, and non-allowlisted AudioContext', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'solavis-boundary-neg-'));
  try {
    mkdirSync(join(tmp, 'src/app/bad'), { recursive: true });
    writeFileSync(
      join(tmp, 'src/app/bad/rogue-render.ts'),
      `export const a = new UnrealBloomPass(); export const b = new GTAOPass();`,
    );
    writeFileSync(
      join(tmp, 'src/app/bad/rogue-audio.ts'),
      `export const c = new AudioContext(); export const d = window.webkitAudioContext;`,
    );
    const violations = checkSolavisEngineBoundaries(tmp, join(tmp, 'src'));
    const rules = violations.map((v) => v.rule).join('\n');
    assert.ok(rules.includes('UnrealBloomPass'), 'must flag UnrealBloomPass');
    assert.ok(rules.includes('GTAOPass'), 'must flag GTAOPass');
    assert.ok(rules.includes('AudioContext'), 'must flag AudioContext');
    assert.ok(rules.includes('webkitAudioContext'), 'must flag webkitAudioContext');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ── Codex P2-5067603119: hostAuthCacheEpoch guards stale probeHostActor ─────
await check('Codex P2-5067603119 stale probeHostActor does not repopulate cache after signOutHost', async () => {
  const { probeHostActor, getCachedHostActor, signOutHost } = await import(
    '../src/lib/hostAuthBridge.ts'
  );
  const env = { VITE_SAGATREE_HOST_AUTH_URL: 'http://127.0.0.1:8787' };
  let resolveOldProbe;
  const oldProbePromise = probeHostActor(
    () =>
      new Promise((resolve) => {
        resolveOldProbe = () =>
          resolve(
            new Response(
              JSON.stringify({ ok: true, actorId: 'old-actor', kind: 'remote-account', email: 'old@sagatree.local' }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
      }),
    env,
    5_000,
  );
  await signOutHost(
    async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }),
    env,
  );
  resolveOldProbe();
  await oldProbePromise;
  assert.equal(getCachedHostActor(), null, 'stale probe must not repopulate cache after signOutHost');

  const fresh = await probeHostActor(
    async () =>
      new Response(
        JSON.stringify({ ok: true, actorId: 'new-actor', kind: 'remote-account', email: 'new@sagatree.local' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    env,
    5_000,
  );
  assert.equal(fresh?.actorId, 'new-actor');
  assert.equal(getCachedHostActor()?.actorId, 'new-actor');
  // Clean cache for any subsequent tests in-process.
  await signOutHost(
    async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }),
    env,
  );
});

console.log(`PASS: stabilization-high-blockers.self-test (${passed} checks)`);
