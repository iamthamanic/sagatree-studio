#!/usr/bin/env node
/**
 * mp-r05-session-ruleset-binding.self-test — Issue #1357 ([MP-R05] Sitzung an Regelwerk binden).
 * Location: scripts/mp-r05-session-ruleset-binding.self-test.mjs
 *
 * Verifies:
 * 1. Migration 0040 adds play_sessions.ruleset_key (default 'sagatree-core') and migrates
 *    pre-existing play_sessions rows cleanly to 'sagatree-core'.
 * 2. Official rulesets rows ('sagatree-core' -> 'SagaTree Core', 'dnd-5.5e' -> 'D&D 5e (SRD 5.2)')
 *    exist and are idempotent on re-application.
 * 3. Lobby/Session HTTP API returns rulesetKey + rulesetDisplayName (and invite resolve returns
 *    ruleset_key + ruleset_display_name), defaults to 'sagatree-core', accepts 'dnd-5.5e', and
 *    rejects unknown/invalid rulesets with HTTP 422.
 * 4. Joining a session with a character of matching ruleset succeeds (200), while joining with
 *    a character of a different ruleset is rejected with HTTP 422 (RULESET_MISMATCH) and does
 *    not add the player to session_players.
 */
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('..', import.meta.url).pathname;
const migrationsSrc = join(root, 'server/migrations');
const persistenceUrl = pathToFileURL(join(root, 'server/src/persistence/index.ts')).href;
const createHostUrl = pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href;
const authIndexUrl = pathToFileURL(join(root, 'server/src/auth/index.ts')).href;
const kernelUrl = pathToFileURL(join(root, 'src/domains/rules/kernel/index.ts')).href;
const sessionRulesetUrl = pathToFileURL(join(root, 'server/src/modules/session/internal/session-ruleset.ts')).href;
const inviteStoreUrl = pathToFileURL(join(root, 'server/src/modules/session/internal/session-invite-store.ts')).href;

const { bootstrapHostPersistence } = await import(persistenceUrl);
const { createHost } = await import(createHostUrl);
const { generateAuthSecret } = await import(authIndexUrl);
const { DEFAULT_RULESET_KEY, OFFICIAL_RULESET_DISPLAY_NAMES } = await import(kernelUrl);
const { resolveCharacterRulesetKey, resolveRulesetDisplayName } = await import(sessionRulesetUrl);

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
const { createSessionInviteStore } = await import(inviteStoreUrl);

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

const work = mkdtempSync(join(tmpdir(), 'mp-r05-'));

try {
  // --- 0. Shared display name contract consistency ---
  assert.equal(DEFAULT_RULESET_KEY, 'sagatree-core');
  assert.equal(OFFICIAL_RULESET_DISPLAY_NAMES['sagatree-core'], 'SagaTree Core');
  assert.equal(OFFICIAL_RULESET_DISPLAY_NAMES['dnd-5.5e'], 'D&D 5e (SRD 5.2)');

  // --- 1. Upgrade migration test: pre-existing play_sessions row migrates to 'sagatree-core' ---
  const migPre = join(work, 'migrations-pre-0040');
  const migData = join(work, 'mig-data');
  mkdirSync(migPre);
  mkdirSync(migData);

  const allMigFiles = readdirSync(migrationsSrc)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of allMigFiles) {
    const version = Number.parseInt(file.slice(0, 4), 10);
    if (Number.isFinite(version) && version >= 40) continue;
    copyFileSync(join(migrationsSrc, file), join(migPre, file));
  }

  const bootPre = bootstrapHostPersistence({
    dataDir: migData,
    migrationsDir: migPre,
    integrityMode: 'db-tables-owned-only',
  });
  assert.ok(bootPre.ok, `pre-0040 bootstrap failed: ${bootPre.ok ? '' : bootPre.error}`);
  const now = '2026-12-20T12:00:00.000Z';
  bootPre.db
    .prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)')
    .run('w-legacy', 'gm-legacy', 'Legacy World', now);
  bootPre.db
    .prepare(
      'INSERT INTO projects (id, world_id, gm_user_id, title, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('p-legacy', 'w-legacy', 'gm-legacy', 'Legacy Project', 'active', now);
  bootPre.db
    .prepare(
      `INSERT INTO play_sessions (session_id, project_id, public_id, join_code, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run('s-legacy', 'p-legacy', 'S-LEGACY01', 'LEGACY01', 'waiting', now);
  bootPre.db.close();

  // Apply full migrations including 0040
  const bootPost = bootstrapHostPersistence({ dataDir: migData, migrationsDir: migrationsSrc });
  assert.ok(bootPost.ok, `post-0040 bootstrap failed: ${bootPost.ok ? '' : bootPost.error}`);

  const legacyRow = bootPost.db
    .prepare('SELECT ruleset_key FROM play_sessions WHERE session_id = ?')
    .get('s-legacy');
  assert.equal(
    legacyRow?.ruleset_key,
    'sagatree-core',
    'pre-existing play_sessions row must migrate to sagatree-core',
  );

  // Default for new row omitting ruleset_key
  bootPost.db
    .prepare(
      `INSERT INTO play_sessions (session_id, project_id, public_id, join_code, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run('s-default', 'p-legacy', 'S-DEF001', 'DEF00001', 'waiting', now);
  const defaultRow = bootPost.db
    .prepare('SELECT ruleset_key FROM play_sessions WHERE session_id = ?')
    .get('s-default');
  assert.equal(
    defaultRow?.ruleset_key,
    'sagatree-core',
    'new play_sessions row without explicit ruleset_key must default to sagatree-core',
  );

  // Verify official rulesets rows exist & check idempotency of re-running bootstrap + SQL upsert
  const officialRows = bootPost.db
    .prepare('SELECT id, name, is_official, is_public FROM rulesets WHERE id IN (?, ?) ORDER BY id')
    .all('sagatree-core', 'dnd-5.5e');
  assert.deepEqual(officialRows, [
    { id: 'dnd-5.5e', name: 'D&D 5e (SRD 5.2)', is_official: 1, is_public: 1 },
    { id: 'sagatree-core', name: 'SagaTree Core', is_official: 1, is_public: 1 },
  ]);
  bootPost.db.close();

  const bootRepeat = bootstrapHostPersistence({ dataDir: migData, migrationsDir: migrationsSrc });
  assert.ok(bootRepeat.ok, 'second bootstrap after 0040 must be idempotent');
  const officialCount = bootRepeat.db
    .prepare("SELECT COUNT(*) AS c FROM rulesets WHERE id IN ('sagatree-core', 'dnd-5.5e')")
    .get().c;
  assert.equal(officialCount, 2, 'official ruleset rows remain unique after repeat bootstrap');
  bootRepeat.db.close();

  // --- 2. Host HTTP Lobby API + 422 Character Ruleset Mismatch Enforcement ---
  const hostDataDir = join(work, 'host-data');
  mkdirSync(hostDataDir);
  const port = await allocateFreePort();
  const authSecret = generateAuthSecret();
  const baseURL = `http://127.0.0.1:${port}`;

  const host = createHost({
    SAGATREE_DATA_DIR: hostDataDir,
    SAGATREE_PORT: String(port),
    SAGATREE_HOST: '127.0.0.1',
    SAGATREE_ENABLE_HOST_AUTH: '1',
    SAGATREE_BETTER_AUTH_SECRET: authSecret,
    SAGATREE_AUTH_BASE_URL: baseURL,
    SAGATREE_AUTH_TRUSTED_ORIGINS: baseURL,
  });
  assert.ok(!('error' in host), `host create failed: ${JSON.stringify(host)}`);
  await host.start();

  try {
    const gmPassword = `Pw-${randomBytes(12).toString('base64url')}`;
    const playerPassword = `Pw-${randomBytes(12).toString('base64url')}`;
    const gmCookie = await signIn(baseURL, 'gm-r05@example.test', gmPassword);
    const playerCookie = await signIn(baseURL, 'player-r05@example.test', playerPassword);

    // Resolve actual actor IDs via /api/whoami
    const gmWho = await httpJson(baseURL, '/api/whoami', {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: gmCookie,
    });
    const playerWho = await httpJson(baseURL, '/api/whoami', {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: playerCookie,
    });
    assert.equal(gmWho.res.status, 200);
    assert.equal(playerWho.res.status, 200);
    const gmActorId = gmWho.json.actorId;
    const playerActorId = playerWho.json.actorId;
    assert.ok(gmActorId && playerActorId, 'actors resolved');

    const hostDbPath = join(hostDataDir, 'host.sqlite');
    const db = new DatabaseSync(hostDbPath);
    const projectId = 'proj-r05';
    db.prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)').run(
      'world-r05',
      gmActorId,
      'R05 World',
      now,
    );
    db.prepare(
      'INSERT INTO projects (id, world_id, gm_user_id, title, status, public_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(projectId, 'world-r05', gmActorId, 'R05 Campaign', 'active', 'SAGA-R05', now);

    // Seed two complete PCs owned by player: one sagatree-core, one dnd-5.5e
    const sagaCharId = 'char-sagatree-1';
    const dndCharId = 'char-dnd-1';
    db.prepare(
      `INSERT INTO characters (id, owner_user_id, character_type, sheet_status, name, created_at, updated_at, sheet_json)
       VALUES (?, ?, 'pc', 'complete', ?, ?, ?, ?)`,
    ).run(
      sagaCharId,
      playerActorId,
      'Kael (SagaTree)',
      now,
      now,
      JSON.stringify({ ruleset_key: 'sagatree-core' }),
    );
    db.prepare(
      `INSERT INTO characters (id, owner_user_id, character_type, sheet_status, name, created_at, updated_at, sheet_json)
       VALUES (?, ?, 'pc', 'complete', ?, ?, ?, ?)`,
    ).run(
      dndCharId,
      playerActorId,
      'Elara (D&D)',
      now,
      now,
      JSON.stringify({ ruleset_key: 'dnd-5.5e' }),
    );
    db.close();

    // 2a. Create default session (omits rulesetKey -> 'sagatree-core' / 'SagaTree Core')
    const createDefault = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'SagaTree Abend' },
    });
    assert.equal(createDefault.res.status, 201, `create default session: ${createDefault.text}`);
    assert.equal(createDefault.json.session.rulesetKey, 'sagatree-core');
    assert.equal(createDefault.json.session.rulesetDisplayName, 'SagaTree Core');
    const sagaSession = createDefault.json.session;

    // 2b. Create D&D session (explicit rulesetKey: 'dnd-5.5e' -> 'D&D 5e (SRD 5.2)')
    const createDnd = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'D&D Abend', rulesetKey: 'dnd-5.5e' },
    });
    assert.equal(createDnd.res.status, 201, `create dnd session: ${createDnd.text}`);
    assert.equal(createDnd.json.session.rulesetKey, 'dnd-5.5e');
    assert.equal(createDnd.json.session.rulesetDisplayName, 'D&D 5e (SRD 5.2)');
    const dndSession = createDnd.json.session;

    // 2c. Reject unknown & empty ruleset on session create with 422
    const createUnknown = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'Ungültig', rulesetKey: 'nonexistent-ruleset' },
    });
    assert.equal(createUnknown.res.status, 422, `unknown ruleset must be 422: ${createUnknown.text}`);
    assert.equal(createUnknown.json.error, 'UNKNOWN_RULESET');

    const createEmpty = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'Leer', rulesetKey: '   ' },
    });
    assert.equal(createEmpty.res.status, 422, `empty ruleset must be 422: ${createEmpty.text}`);
    assert.equal(createEmpty.json.error, 'INVALID_RULESET_KEY');

    // 2d. Lobby list + detail + invite resolve return key + display name
    const listRes = await httpJson(baseURL, '/api/v1/sessions', {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: gmCookie,
    });
    assert.equal(listRes.res.status, 200);
    const listedDnd = listRes.json.sessions.find((s) => s.sessionId === dndSession.sessionId);
    assert.equal(listedDnd?.rulesetKey, 'dnd-5.5e');
    assert.equal(listedDnd?.rulesetDisplayName, 'D&D 5e (SRD 5.2)');

    const detailRes = await httpJson(baseURL, `/api/v1/sessions/${dndSession.sessionId}`, {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: gmCookie,
    });
    assert.equal(detailRes.res.status, 200);
    assert.equal(detailRes.json.session.rulesetKey, 'dnd-5.5e');
    assert.equal(detailRes.json.session.rulesetDisplayName, 'D&D 5e (SRD 5.2)');

    const invCreate = await httpJson(baseURL, `/api/v1/sessions/${dndSession.sessionId}/invites`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
    });
    assert.equal(invCreate.res.status, 201);
    const invResolve = await httpJson(baseURL, '/api/v1/sessions/invites/resolve', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { token: invCreate.json.invite.token },
    });
    assert.equal(invResolve.res.status, 200);
    assert.equal(invResolve.json.invite.ruleset_key, 'dnd-5.5e');
    assert.equal(invResolve.json.invite.ruleset_display_name, 'D&D 5e (SRD 5.2)');

    // 2e. Join with mismatched character -> HTTP 422 RULESET_MISMATCH (both directions)
    const badJoin1 = await httpJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { code: sagaSession.joinCode, characterId: dndCharId },
    });
    assert.equal(badJoin1.res.status, 422, `dnd char into sagatree session must be 422: ${badJoin1.text}`);
    assert.equal(badJoin1.json.error, 'RULESET_MISMATCH');
    assert.ok(typeof badJoin1.json.message === 'string' && badJoin1.json.message.includes('dnd-5.5e'));

    const badJoin2 = await httpJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { code: dndSession.joinCode, characterId: sagaCharId },
    });
    assert.equal(badJoin2.res.status, 422, `sagatree char into dnd session must be 422: ${badJoin2.text}`);
    assert.equal(badJoin2.json.error, 'RULESET_MISMATCH');

    // Verify rejected player was NOT added to session_players
    const verifyDb = new DatabaseSync(hostDbPath);
    const rejectedCount = verifyDb
      .prepare('SELECT COUNT(*) AS c FROM session_players WHERE user_id = ?')
      .get(playerActorId).c;
    assert.equal(rejectedCount, 0, 'rejected joins must not insert into session_players');
    verifyDb.close();

    // 2f. Join with matching character -> HTTP 200 (both rulesets)
    const goodJoin1 = await httpJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { code: sagaSession.joinCode, characterId: sagaCharId },
    });
    assert.equal(goodJoin1.res.status, 200, `matching sagatree join failed: ${goodJoin1.text}`);
    assert.equal(goodJoin1.json.session.rulesetKey, 'sagatree-core');
    assert.equal(goodJoin1.json.session.rulesetDisplayName, 'SagaTree Core');

    const goodJoin2 = await httpJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { code: dndSession.joinCode, characterId: dndCharId },
    });
    assert.equal(goodJoin2.res.status, 200, `matching dnd join failed: ${goodJoin2.text}`);
    assert.equal(goodJoin2.json.session.rulesetKey, 'dnd-5.5e');
    assert.equal(goodJoin2.json.session.rulesetDisplayName, 'D&D 5e (SRD 5.2)');

    // 2g. Regression (Codex P1 + Kody Security): private ruleset isolation (fail-closed, no oracle)
    const userBPassword = `Pw-${randomBytes(12).toString('base64url')}`;
    const userBCookie = await signIn(baseURL, 'userb-r05@example.test', userBPassword);
    const userBWho = await httpJson(baseURL, '/api/whoami', {
      headers: { Origin: baseURL, 'Sec-Fetch-Site': 'same-origin' },
      cookie: userBCookie,
    });
    assert.equal(userBWho.res.status, 200);
    const userBActorId = userBWho.json.actorId;
    assert.ok(userBActorId, 'user-b actor resolved');

    const secDb = new DatabaseSync(hostDbPath);
    const userBProjectId = 'proj-r05-userb';
    secDb
      .prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)')
      .run('world-r05-userb', userBActorId, 'UserB World', now);
    secDb
      .prepare(
        'INSERT INTO projects (id, world_id, gm_user_id, title, status, public_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(userBProjectId, 'world-r05-userb', userBActorId, 'UserB Campaign', 'active', 'SAGA-R05-B', now);
    const privateRulesetId = 'priv-rs-userb';
    const privateRulesetSecretName = 'TopSecretUserBRulesetName';
    const publicRulesetId = 'pub-rs-userb';
    secDb
      .prepare(
        `INSERT INTO rulesets (
           id, creator_user_id, name, description, version,
           attributes_config_json, skills_config_json, classes_config_json, races_config_json,
           combat_rules_json, dice_rules_json, level_progression_json,
           is_official, is_public, is_marketplace_item, downloads_count, rating, created_at, updated_at
         ) VALUES (?, ?, ?, NULL, '1.0.0', '{}', '[]', '[]', '[]', '{}', '{}', '{}', 0, ?, 0, 0, NULL, ?, ?)`,
      )
      .run(privateRulesetId, userBActorId, privateRulesetSecretName, 0, now, now);
    secDb
      .prepare(
        `INSERT INTO rulesets (
           id, creator_user_id, name, description, version,
           attributes_config_json, skills_config_json, classes_config_json, races_config_json,
           combat_rules_json, dice_rules_json, level_progression_json,
           is_official, is_public, is_marketplace_item, downloads_count, rating, created_at, updated_at
         ) VALUES (?, ?, ?, NULL, '1.0.0', '{}', '[]', '[]', '[]', '{}', '{}', '{}', 0, ?, 0, 0, NULL, ?, ?)`,
      )
      .run(publicRulesetId, userBActorId, 'Public Homebrew Ruleset', 1, now, now);
    secDb.close();

    // user-a (gm) tries to bind user-b's private ruleset -> 422 UNKNOWN_RULESET (no name leak, identical to nonexistent)
    const leakAttempt = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'Leak Attempt', rulesetKey: privateRulesetId },
    });
    assert.equal(leakAttempt.res.status, 422, `private ruleset by non-owner must be 422: ${leakAttempt.text}`);
    assert.equal(leakAttempt.json.error, 'UNKNOWN_RULESET');
    assert.ok(
      !leakAttempt.text.includes(privateRulesetSecretName),
      'private ruleset name must never leak in error response',
    );
    assert.equal(
      leakAttempt.json.message,
      `Unbekanntes Regelwerk: ${privateRulesetId}`,
      'error message must match nonexistent ruleset format (no existence oracle)',
    );

    // user-b (owner) CAN bind their own private ruleset
    const ownerPrivateCreate = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: userBCookie,
      body: { projectId: userBProjectId, name: 'Owner Private Session', rulesetKey: privateRulesetId },
    });
    assert.equal(ownerPrivateCreate.res.status, 201, `owner private ruleset must succeed: ${ownerPrivateCreate.text}`);
    assert.equal(ownerPrivateCreate.json.session.rulesetKey, privateRulesetId);
    assert.equal(ownerPrivateCreate.json.session.rulesetDisplayName, privateRulesetSecretName);

    // user-a (gm) CAN bind user-b's public ruleset (is_public=1)
    const publicCreate = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'Public Homebrew Session', rulesetKey: publicRulesetId },
    });
    assert.equal(publicCreate.res.status, 201, `public ruleset must succeed for other users: ${publicCreate.text}`);
    assert.equal(publicCreate.json.session.rulesetKey, publicRulesetId);
    assert.equal(publicCreate.json.session.rulesetDisplayName, 'Public Homebrew Ruleset');

    // 2h. Regression (Kody High): POST /api/v1/projects/:projectId/sessions forwards rulesetKey + enforces visibility
    const projectDndSession = await httpJson(baseURL, `/api/v1/projects/${projectId}/sessions`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { name: 'Projekt D&D Session', rulesetKey: 'dnd-5.5e' },
    });
    assert.equal(
      projectDndSession.res.status,
      201,
      `project session with dnd-5.5e must be 201: ${projectDndSession.text}`,
    );
    assert.equal(projectDndSession.json.session.rulesetKey, 'dnd-5.5e');
    assert.equal(projectDndSession.json.session.rulesetDisplayName, 'D&D 5e (SRD 5.2)');

    const projectPrivateLeak = await httpJson(baseURL, `/api/v1/projects/${projectId}/sessions`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { name: 'Projekt Leak', ruleset_key: privateRulesetId },
    });
    assert.equal(projectPrivateLeak.res.status, 422, `project session private ruleset must be 422: ${projectPrivateLeak.text}`);
    assert.equal(projectPrivateLeak.json.error, 'UNKNOWN_RULESET');

    // 2i. Regression (Codex P2 + Kody Medium): whitespace-padded characterId & nonexistent characterId
    // Join by code via HTTP with whitespace-padded D&D char into sagatree-core session -> 422 RULESET_MISMATCH
    const paddedCodeJoin = await httpJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { code: sagaSession.joinCode, characterId: `  ${dndCharId}  ` },
    });
    assert.equal(
      paddedCodeJoin.res.status,
      422,
      `whitespace-padded mismatched char via code must be 422: ${paddedCodeJoin.text}`,
    );
    assert.equal(paddedCodeJoin.json.error, 'RULESET_MISMATCH');

    // Join by invite token AND join code via session-invite-store with whitespace-padded & nonexistent characterId
    const sagaInvCreate = await httpJson(baseURL, `/api/v1/sessions/${sagaSession.sessionId}/invites`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
    });
    assert.equal(sagaInvCreate.res.status, 201);
    const sagaInviteToken = sagaInvCreate.json.invite.token;

    const invDb = new DatabaseSync(hostDbPath);
    const inviteStore = createSessionInviteStore(invDb);
    const paddedInviteJoin = inviteStore.joinByInviteOrCode(playerActorId, {
      token: sagaInviteToken,
      characterId: `  ${dndCharId}  `,
    });
    assert.equal(paddedInviteJoin.ok, false);
    assert.equal(
      paddedInviteJoin.error,
      'RULESET_MISMATCH',
      'whitespace-padded mismatched characterId on invite join must fail with RULESET_MISMATCH',
    );

    const paddedStoreCodeJoin = inviteStore.joinByInviteOrCode(playerActorId, {
      joinCode: sagaSession.joinCode,
      characterId: `  ${dndCharId}  `,
    });
    assert.equal(paddedStoreCodeJoin.ok, false);
    assert.equal(
      paddedStoreCodeJoin.error,
      'RULESET_MISMATCH',
      'whitespace-padded mismatched characterId on invite-store code join must fail with RULESET_MISMATCH',
    );

    const missingCharInviteJoin = inviteStore.joinByInviteOrCode(playerActorId, {
      token: sagaInviteToken,
      characterId: 'nonexistent-character-id',
    });
    assert.equal(missingCharInviteJoin.ok, false);
    assert.equal(
      missingCharInviteJoin.error,
      'FORBIDDEN',
      'nonexistent characterId on invite join must fail with FORBIDDEN instead of skipping ruleset check',
    );
    invDb.close();

    // 2j. Regression (Kody Rule 11 & PRRT_kwDOStABwc7Gt7js): per-key Zod v4 parsing + prototype guard
    assert.equal(resolveCharacterRulesetKey(null), 'sagatree-core');
    assert.equal(resolveCharacterRulesetKey('{bad json'), 'sagatree-core');
    assert.equal(resolveCharacterRulesetKey(JSON.stringify({ ruleset_key: 12345 })), 'sagatree-core');
    assert.equal(
      resolveCharacterRulesetKey(JSON.stringify({ ruleset_key: 123, rulesetKey: 'dnd-5.5e' })),
      'dnd-5.5e',
    );
    assert.equal(resolveCharacterRulesetKey(JSON.stringify({ ruleset_key: null, rulesetKey: 'dnd-5.5e' })), 'dnd-5.5e');
    assert.equal(resolveCharacterRulesetKey(JSON.stringify({ ruleset: ' dnd-5.5e ' })), 'dnd-5.5e');
    assert.equal(resolveRulesetDisplayName('toString'), 'toString');

    // 2k. Regression (PRRT_kwDOStABwc7Gt7iF + camelCase-null shadowing)
    const createSnakeFallback = await httpJson(baseURL, '/api/v1/sessions', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { projectId, name: 'Snake Fallback', rulesetKey: null, ruleset_key: 'dnd-5.5e' },
    });
    assert.equal(createSnakeFallback.res.status, 201, `snake fallback: ${createSnakeFallback.text}`);
    assert.equal(createSnakeFallback.json.session.rulesetKey, 'dnd-5.5e');

    const createProjectInvalidType = await httpJson(baseURL, `/api/v1/projects/${projectId}/sessions`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: { name: 'Bad Type', rulesetKey: 123 },
    });
    assert.equal(
      createProjectInvalidType.res.status,
      422,
      `non-string rulesetKey on project session create must be 422: ${createProjectInvalidType.text}`,
    );
    assert.equal(createProjectInvalidType.json.error, 'INVALID_PAYLOAD');

    // Regression (infraStatus ordering): rulesetKey 'forbidden' / 'not-found' must return 422, not 403/404
    for (const trickyKey of ['forbidden', 'not-found']) {
      const trickyRes = await httpJson(baseURL, '/api/v1/sessions', {
        method: 'POST',
        headers: { Origin: baseURL },
        cookie: gmCookie,
        body: { projectId, name: 'Tricky Key', rulesetKey: trickyKey },
      });
      assert.equal(trickyRes.res.status, 422, `${trickyKey} must be 422, got ${trickyRes.res.status}`);
      assert.equal(trickyRes.json.error, 'UNKNOWN_RULESET');
    }

    // Regression: non-object JSON payload on project session create returns 422
    const createProjectArray = await httpJson(baseURL, `/api/v1/projects/${projectId}/sessions`, {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: gmCookie,
      body: [],
    });
    assert.equal(createProjectArray.res.status, 422, `array body must be 422: ${createProjectArray.text}`);
    assert.equal(createProjectArray.json.error, 'INVALID_PAYLOAD');

    // Regression: non-string characterId on /join returns 422 instead of silently skipping ruleset check
    const joinBadCharType = await httpJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      headers: { Origin: baseURL },
      cookie: playerCookie,
      body: { code: sagaSession.joinCode, characterId: 123 },
    });
    assert.equal(joinBadCharType.res.status, 422, `non-string characterId must be 422: ${joinBadCharType.text}`);
    assert.equal(joinBadCharType.json.error, 'INVALID_PAYLOAD');

  } finally {
    await host.stop();
  }

  console.log('OK: mp-r05-session-ruleset-binding.self-test');
} finally {
  rmSync(work, { recursive: true, force: true });
}
