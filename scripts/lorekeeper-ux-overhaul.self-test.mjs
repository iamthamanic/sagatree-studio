#!/usr/bin/env node
/**
 * Lorekeeper UX Overhaul self-test — PATCH/DELETE endpoints for events & canvas,
 * archived-board write denial, authz isolation, zero native <select>, and LOC caps.
 * Location: scripts/lorekeeper-ux-overhaul.self-test.mjs
 */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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

// ── 1. Static assertions: zero native <select> & LOC hygiene ────────────────
const uiDir = join(root, 'src/app/lorekeeper/workspace');
const uiFiles = readdirSync(uiDir).filter((f) => /\.(ts|tsx)$/.test(f));
for (const file of uiFiles) {
  const full = join(uiDir, file);
  const src = readFileSync(full, 'utf8');
  const codeLines = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  check(!/<select[\s>]/.test(codeLines), `native <select> forbidden in ${file}`);
  const loc = src.split('\n').length;
  check(loc <= 800, `${file} exceeds 800 LOC ratchet (${loc})`);
}

const serverApiFiles = readdirSync(join(root, 'server/src/api')).filter((f) =>
  f.startsWith('lorekeeper-routes'),
);
for (const file of serverApiFiles) {
  const loc = readFileSync(join(root, 'server/src/api', file), 'utf8').split('\n').length;
  check(loc <= 800, `server/src/api/${file} exceeds 800 LOC ratchet (${loc})`);
}

// Ensure LoreWikiPane pin was removed from .qa/loc-ratchet.json
const ratchet = JSON.parse(readFileSync(join(root, '.qa/loc-ratchet.json'), 'utf8'));
check(
  !('src/app/lorekeeper/workspace/LoreWikiPane.tsx' in ratchet.files),
  'LoreWikiPane.tsx stale pin must be removed from .qa/loc-ratchet.json',
);

// ── 2. Real SQLite + Hono integration tests ─────────────────────────────────
const { bootstrapHostPersistence } = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const { createProjectPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/project/index.ts')).href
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
const { createLorekeeperPorts } = await import(
  pathToFileURL(join(root, 'server/src/modules/lorekeeper/index.ts')).href
);
const { mountLorekeeperHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/lorekeeper-routes.ts')).href
);

const work = mkdtempSync(join(tmpdir(), 'lore-ux-st-'));
let db = null;

try {
  mkdirSync(work, { recursive: true });
  const boot = bootstrapHostPersistence({
    dataDir: work,
    migrationsDir: join(root, 'server/migrations'),
  });
  check(boot.ok, `bootstrap persistence: ${boot.ok ? '' : boot.error}`);
  db = boot.db;

  const gmId = '11111111-1111-4111-8111-111111111111';
  const playerId = '22222222-2222-4222-8222-222222222222';
  const outsiderId = '33333333-3333-4333-8333-333333333333';
  const actors = new Map([
    [gmId, { kind: 'remote-account', actorId: gmId, sessionId: 's-gm', email: 'gm@t', linkedSoloActorIds: [] }],
    [playerId, { kind: 'remote-account', actorId: playerId, sessionId: 's-p', email: 'p@t', linkedSoloActorIds: [] }],
    [outsiderId, { kind: 'remote-account', actorId: outsiderId, sessionId: 's-o', email: 'o@t', linkedSoloActorIds: [] }],
  ]);

  const project = createProjectPorts(db);
  const worldRead = createSqliteWorldReadStore(db);
  const worldWrite = createSqliteWorldWriteStore(db);
  const permissions = createPermissionsPorts(db, null, project);
  const world = createWorldPorts({
    authorize: permissions.authorize,
    store: worldRead,
    writeStore: worldWrite,
    db,
    actorCanAccessWorld: (ids, wId) => project.actorCanAccessWorld(ids, wId),
    resolveSagaProjectForWorld: (wId, sPub) =>
      project.resolveProjectIdForWorldAndPublicId(wId, sPub),
    isActiveProjectMember: (pId, ids) => project.isActiveMember(pId, ids),
    worldHasProjects: (wId) => project.worldHasProjects(wId),
  });
  const worldRes = world.createOwnedWorld(actors.get(gmId), 'Lore UX World', {
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    namingStyleTags: [],
  });
  check(worldRes.ok, `create world failed: ${worldRes.ok ? '' : worldRes.error}`);
  const worldId = worldRes.value.id;

  const now = new Date().toISOString();
  const projectId = 'proj-lore-ux';
  const sagaPublicId = 'SA-LOREUX';
  db.prepare(
    `INSERT INTO projects (id, world_id, gm_user_id, title, created_at, public_id)
     VALUES (?, ?, ?, 'Lore UX Saga', ?, ?)`,
  ).run(projectId, worldId, gmId, now, sagaPublicId);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'player', 1, ?)`,
  ).run(projectId, playerId, now);

  const lorekeeper = createLorekeeperPorts({ db, project, world });
  const identity = {
    resolveSoloActor: () => actors.get(gmId),
    resolveRemoteSession: async (headers) => {
      const uid = headers.get('x-test-actor');
      const actor = uid ? actors.get(uid) : null;
      return actor ? { ok: true, actor } : { ok: false, code: 'UNAUTHENTICATED' };
    },
  };

  const app = new Hono();
  mountLorekeeperHttpRoutes(app, { identity, hostMode: 'remote', lorekeeper });

  const req = async (actorId, method, path, body) => {
    const res = await app.request(path, {
      method,
      headers: {
        'x-test-actor': actorId,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  const base = `/api/v1/sagas/${sagaPublicId}/lorekeeper`;

  // Event create → update → validation → authz → delete
  const ev = await req(gmId, 'POST', `${base}/events`, {
    title: 'Gründung der Zitadelle',
    startSortKey: '00000100-001-001',
    startDisplay: 'Jahr 100',
    eventType: 'founding',
    visibility: 'party',
  });
  check(ev.status === 201, `create event 201, got ${ev.status}`);
  const evId = ev.data.item.id;

  const badSortKey = await req(gmId, 'PATCH', `${base}/events/${evId}`, { startSortKey: '   ' });
  check(badSortKey.status === 400, `blank startSortKey rejected 400, got ${badSortKey.status}`);

  const playerPatchEv = await req(playerId, 'PATCH', `${base}/events/${evId}`, { title: 'Hack' });
  check(playerPatchEv.status === 403, 'player cannot PATCH event');

  const gmPatchEv = await req(gmId, 'PATCH', `${base}/events/${evId}`, {
    title: 'Belagerung der Zitadelle',
    eventType: 'war',
    visibility: 'gm_only',
  });
  check(gmPatchEv.status === 200 && gmPatchEv.data.item.title === 'Belagerung der Zitadelle', 'GM PATCH event');
  check(gmPatchEv.data.item.visibility === 'gm', 'event gm_only normalized to gm');

  const playerDelEv = await req(playerId, 'DELETE', `${base}/events/${evId}`);
  check(playerDelEv.status === 403, 'player cannot DELETE event');

  const gmDelEv = await req(gmId, 'DELETE', `${base}/events/${evId}`);
  check(gmDelEv.status === 200, 'GM DELETE event');

  // Canvas board CRUD + node/edge delete cascade + archived-board guard
  const board = await req(gmId, 'POST', `${base}/canvas`, { title: 'Kampagnenboard', visibility: 'party' });
  check(board.status === 201, 'create board 201');
  const boardId = board.data.item.id;

  const badVp = await req(gmId, 'PATCH', `${base}/canvas/${boardId}`, { viewport: { x: 0, y: 0, zoom: 99 } });
  check(badVp.status === 400, `invalid viewport rejected 400, got ${badVp.status}`);

  const rename = await req(gmId, 'PATCH', `${base}/canvas/${boardId}`, {
    title: 'Geheimplan',
    viewport: { x: 40, y: -20, zoom: 1.2 },
  });
  check(rename.status === 200 && rename.data.item.title === 'Geheimplan', 'GM PATCH board title + viewport');

  const outsiderBoard = await req(outsiderId, 'GET', `${base}/canvas/${boardId}`);
  check(outsiderBoard.status === 403, 'outsider cannot GET board');

  const badKind = await req(gmId, 'POST', `${base}/canvas/${boardId}/nodes`, {
    kind: 'invalid_kind',
    x: 0,
    y: 0,
  });
  check(badKind.status === 400, `invalid canvas node kind rejected 400, got ${badKind.status}`);

  const n1 = await req(gmId, 'POST', `${base}/canvas/${boardId}/nodes`, {
    kind: 'text',
    title: 'A',
    x: 10,
    y: 10,
  });
  const n2 = await req(gmId, 'POST', `${base}/canvas/${boardId}/nodes`, {
    kind: 'note',
    title: 'B',
    x: 240,
    y: 10,
    meta: { nodeType: 'sticky', color: 'gold' },
  });
  check(n1.status === 201 && n2.status === 201, 'create 2 canvas nodes');

  const edge = await req(gmId, 'POST', `${base}/canvas/${boardId}/edges`, {
    fromNodeId: n1.data.item.id,
    toNodeId: n2.data.item.id,
    label: 'führt zu',
  });
  check(edge.status === 201, 'create edge 201');

  // Player cannot delete GM's edge or node
  check(
    (await req(playerId, 'DELETE', `${base}/canvas/${boardId}/edges/${edge.data.item.id}`)).status === 404,
    'non-owner player denied edge DELETE',
  );
  check(
    (await req(playerId, 'DELETE', `${base}/canvas/${boardId}/nodes/${n1.data.item.id}`)).status === 404,
    'non-owner player denied node DELETE',
  );

  // Deleting node cascades incident edges
  const delNode = await req(gmId, 'DELETE', `${base}/canvas/${boardId}/nodes/${n1.data.item.id}`);
  check(delNode.status === 200, 'GM DELETE node 200');
  const bundleAfter = await req(gmId, 'GET', `${base}/canvas/${boardId}`);
  check(bundleAfter.data.nodes.length === 1, '1 node left after delete');
  check(bundleAfter.data.edges.length === 0, 'incident edge cascaded on node DELETE');

  // Delete standalone edge
  const n3 = await req(gmId, 'POST', `${base}/canvas/${boardId}/nodes`, {
    kind: 'group',
    title: 'F',
    x: 0,
    y: 0,
    meta: { nodeType: 'frame' },
  });
  const edge2 = await req(gmId, 'POST', `${base}/canvas/${boardId}/edges`, {
    fromNodeId: n2.data.item.id,
    toNodeId: n3.data.item.id,
  });
  const delEdge = await req(gmId, 'DELETE', `${base}/canvas/${boardId}/edges/${edge2.data.item.id}`);
  check(delEdge.status === 200, 'GM DELETE edge 200');

  // Archive board → further reads/writes fail closed with 404
  const archive = await req(gmId, 'PATCH', `${base}/canvas/${boardId}`, { archived: true });
  check(archive.status === 200 && archive.data.item.archived === true, 'board archived');
  check((await req(gmId, 'GET', `${base}/canvas/${boardId}`)).status === 404, 'archived board GET 404');
  check(
    (await req(gmId, 'POST', `${base}/canvas/${boardId}/nodes`, { kind: 'text', x: 0, y: 0 })).status === 404,
    'archived board node upsert 404',
  );
  check(
    (await req(gmId, 'PATCH', `${base}/canvas/${boardId}`, { title: 'Revive' })).status === 404,
    'archived board PATCH 404',
  );

  // Security & correctness regressions from adversarial reviews:
  // 1. Self-loop edge rejected
  const liveBoard = await req(gmId, 'POST', `${base}/canvas`, { title: 'Live', visibility: 'party' });
  const liveId = liveBoard.data.item.id;
  const ln1 = await req(gmId, 'POST', `${base}/canvas/${liveId}/nodes`, { kind: 'text', title: 'X', x: 0, y: 0 });
  check(
    (await req(gmId, 'POST', `${base}/canvas/${liveId}/edges`, { fromNodeId: ln1.data.item.id, toNodeId: ln1.data.item.id })).status === 400,
    'self-loop canvas edge rejected 400',
  );
  // 2. Extreme coord rejected 400 & invalid strokeColor stripped
  check(
    (await req(gmId, 'POST', `${base}/canvas/${liveId}/nodes`, { kind: 'text', x: 1e30, y: 0 })).status === 400,
    'extreme canvas coord rejected 400',
  );
  const drawNode = await req(gmId, 'POST', `${base}/canvas/${liveId}/nodes`, {
    kind: 'image',
    x: 0,
    y: 0,
    meta: { nodeType: 'drawing', strokeColor: 'url(https://evil.example/x)', strokeWidth: 9999, points: [{ x: 1, y: 2 }, { x: 10, y: 20 }] },
  });
  check(drawNode.status === 201, 'drawing node created');
  check(!('strokeColor' in drawNode.data.item.meta), 'unsafe strokeColor stripped');
  check(drawNode.data.item.meta.strokeWidth === 24, 'strokeWidth clamped to 24');
  // 3. gm_only article blocked from linking onto party board (Zero-Spoilers)
  const secretArt = await req(gmId, 'POST', `${base}/articles`, { title: 'Geheim', visibility: 'gm_only' });
  check(secretArt.status === 201, 'gm_only article created');
  check(
    (await req(gmId, 'POST', `${base}/canvas/${liveId}/nodes`, { kind: 'lore_article', refId: secretArt.data.item.id, title: 'Geheim', x: 0, y: 0 })).status === 404,
    'linking gm_only article onto party board blocked',
  );
  // 3b. selected_players article honored on private board, blocked on party board & redacted for non-granted player
  const playerBId = '44444444-4444-4444-8444-444444444444';
  actors.set(playerBId, { kind: 'remote-account', actorId: playerBId, sessionId: 's-pb', email: 'pb@t', linkedSoloActorIds: [] });
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'player', 1, ?)`,
  ).run(projectId, playerBId, now);
  const grantedArt = await req(gmId, 'POST', `${base}/articles`, {
    title: 'Geheimer Hinweis für A',
    visibility: 'selected_players',
    visibleToUserIds: [playerId],
  });
  check(grantedArt.status === 201, 'selected_players article created');
  const pABoard = await req(playerId, 'POST', `${base}/canvas`, { title: 'Player A Privat', visibility: 'private' });
  check(pABoard.status === 201, 'player A private board created');
  const pALink = await req(playerId, 'POST', `${base}/canvas/${pABoard.data.item.id}/nodes`, {
    kind: 'lore_article',
    refId: grantedArt.data.item.id,
    title: 'Geheimer Hinweis für A',
    x: 0,
    y: 0,
  });
  check(pALink.status === 201, 'granted player can link selected_players article onto private board');
  const pABundle = await req(playerId, 'GET', `${base}/canvas/${pABoard.data.item.id}`);
  check(pABundle.status === 200 && pABundle.data.nodes[0]?.refId === grantedArt.data.item.id, 'granted player sees unredacted selected_players link');
  check(
    (await req(gmId, 'POST', `${base}/canvas/${liveId}/nodes`, {
      kind: 'lore_article',
      refId: grantedArt.data.item.id,
      title: 'Geheimer Hinweis für A',
      x: 0,
      y: 0,
    })).status === 404,
    'linking selected_players article onto party board blocked',
  );
  const pBBoard = await req(playerBId, 'POST', `${base}/canvas`, { title: 'Player B Privat', visibility: 'private' });
  check(
    (await req(playerBId, 'POST', `${base}/canvas/${pBBoard.data.item.id}/nodes`, {
      kind: 'lore_article',
      refId: grantedArt.data.item.id,
      title: 'Hack',
      x: 0,
      y: 0,
    })).status === 404,
    'non-granted player blocked from linking selected_players article',
  );
  const gmPrivBoard = await req(gmId, 'POST', `${base}/canvas`, { title: 'GM Priv', visibility: 'private' });
  const gmPrivNode = await req(gmId, 'POST', `${base}/canvas/${gmPrivBoard.data.item.id}/nodes`, {
    kind: 'lore_article',
    refId: grantedArt.data.item.id,
    title: 'Geheimer Hinweis für A',
    x: 0,
    y: 0,
  });
  check(gmPrivNode.status === 201, 'GM links selected_players article onto GM private board');
  db.prepare(`UPDATE lore_canvas_boards SET visibility = 'party' WHERE id = ?`).run(gmPrivBoard.data.item.id);
  const viewA = await req(playerId, 'GET', `${base}/canvas/${gmPrivBoard.data.item.id}`);
  const viewB = await req(playerBId, 'GET', `${base}/canvas/${gmPrivBoard.data.item.id}`);
  check(viewA.status === 200 && viewA.data.nodes[0]?.refId === grantedArt.data.item.id, 'granted player sees unredacted link on board bundle');
  check(viewB.status === 200 && viewB.data.nodes[0]?.refId === null && viewB.data.nodes[0]?.title === '🔒', 'non-granted player gets redacted 🔒 on board bundle');
  // 4. Blank note title rejected 400
  const note = await req(gmId, 'POST', `${base}/notes`, { title: 'Notiz', visibility: 'private' });
  check(
    (await req(gmId, 'PATCH', `${base}/notes/${note.data.item.id}`, { title: '   ' })).status === 400,
    'blank note title rejected 400',
  );
  // 5. Negative-year sort key codec sorts strictly chronologically
  const { encodeChronicleSortKey, parseChronicleSortKey, compareChronicleSortKeys } = await import(
    pathToFileURL(join(root, 'src/app/lorekeeper/workspace/lore-chronicle-sort.ts')).href
  );
  const kNeg500 = encodeChronicleSortKey(-500);
  const kNeg10 = encodeChronicleSortKey(-10);
  const kZero = encodeChronicleSortKey(0);
  const kPos100 = encodeChronicleSortKey(100);
  check(kNeg500 < kNeg10 && kNeg10 < kZero && kZero < kPos100, 'offset sort keys sort lexicographically across negative years');
  check(parseChronicleSortKey(kNeg500).year === -500, 'offset negative year round-trips');
  check(parseChronicleSortKey('-00000500-001-001').year === -500, 'legacy negative year parses cleanly');
  check(compareChronicleSortKeys('-00000500-001-001', '-00000010-001-001') < 0, 'numeric comparator orders legacy negative years');

  console.log('lorekeeper-ux-overhaul.self-test: PASS');
} finally {
  if (db) {
    try {
      db.close();
    } catch {
      /* ignore */
    }
  }
  rmSync(work, { recursive: true, force: true });
}
