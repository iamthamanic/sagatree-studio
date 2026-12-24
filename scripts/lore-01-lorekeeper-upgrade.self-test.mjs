#!/usr/bin/env node
/**
 * LORE-01 self-test — World setting metadata, @-mentions, Relations/Factions (F19),
 * and Zero-Spoilers visibility/reveal (F27) over real SQLite + Hono HTTP routes.
 * Location: scripts/lore-01-lorekeeper-upgrade.self-test.mjs
 */
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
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

// ── 1. Pure domain helpers ──────────────────────────────────────────────────
const {
  parseMentionTokens,
  canViewLoreVisibility,
} = await import(
  pathToFileURL(join(root, 'src/domains/lorekeeper/use-cases/lore-visibility.ts')).href
);
const {
  WORLD_SETTING_PRESETS,
  normalizeWorldSettingMetadata,
} = await import(pathToFileURL(join(root, 'src/domains/world/setting-presets.ts')).href);

const tokens = parseMentionTokens(
  'Trefft @[Königin Mara] in @Nordwacht, nicht mail@example.com oder @a!',
);
check(tokens.includes('Königin Mara'), `mentions parsed bracketed name: ${JSON.stringify(tokens)}`);
check(tokens.includes('Nordwacht'), `mentions parsed single word: ${JSON.stringify(tokens)}`);
check(!tokens.some((t) => t.includes('example')), 'email address ignored by @-mention parser');
check(!tokens.includes('a'), '1-char mention ignored');

check(
  !canViewLoreVisibility('gm_only', { isGm: false, isOwner: false, isMember: true }),
  'gm_only denied to player',
);
check(
  canViewLoreVisibility('gm_only', { isGm: true, isOwner: false, isMember: true }),
  'gm_only allowed to GM',
);
check(
  canViewLoreVisibility('selected_players', {
    isGm: false,
    isOwner: false,
    isMember: true,
    visibleToUserIds: ['p-a'],
    actorIds: ['p-a'],
  }),
  'selected_players allowed to granted player',
);
check(
  !canViewLoreVisibility('selected_players', {
    isGm: false,
    isOwner: false,
    isMember: true,
    visibleToUserIds: ['p-a'],
    actorIds: ['p-b'],
  }),
  'selected_players denied to non-granted player',
);
check(
  !canViewLoreVisibility('unknown_scope', { isGm: true, isOwner: true, isMember: true }),
  'unknown visibility fails closed',
);

const terraPreset = WORLD_SETTING_PRESETS.find((p) => p.id === 'terra-cona');
check(Boolean(terraPreset), 'terra-cona preset exists as normal data preset');
const normCyber = normalizeWorldSettingMetadata({
  settingGenre: 'cyberpunk',
  currencyLabel: 'Credits',
  namingStyleTags: ['cyber-street', 'corpo', 'invalid-tag', 'CYBER-STREET'],
});
check(normCyber.settingGenre === 'cyberpunk', 'genre normalized');
check(normCyber.currencyLabel === 'Credits', 'currency normalized');
check(
  JSON.stringify(normCyber.namingStyleTags) === JSON.stringify(['cyber-street', 'corpo']),
  `naming tags filtered & deduped: ${JSON.stringify(normCyber.namingStyleTags)}`,
);

// ── 2. Real SQLite + Hono HTTP integration tests ───────────────────────────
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
const { mountLibraryHttpRoutes } = await import(
  pathToFileURL(join(root, 'server/src/api/library-routes.ts')).href
);

const work = mkdtempSync(join(tmpdir(), 'lore-01-st-'));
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
  const playerAId = '22222222-2222-4222-8222-222222222222';
  const playerBId = '33333333-3333-4333-8333-333333333333';
  const outsiderId = '44444444-4444-4444-8444-444444444444';

  const actors = new Map([
    [
      gmId,
      { kind: 'remote-account', actorId: gmId, sessionId: 's-gm', email: 'gm@test', linkedSoloActorIds: [] },
    ],
    [
      playerAId,
      { kind: 'remote-account', actorId: playerAId, sessionId: 's-a', email: 'a@test', linkedSoloActorIds: [] },
    ],
    [
      playerBId,
      { kind: 'remote-account', actorId: playerBId, sessionId: 's-b', email: 'b@test', linkedSoloActorIds: [] },
    ],
    [
      outsiderId,
      { kind: 'remote-account', actorId: outsiderId, sessionId: 's-o', email: 'o@test', linkedSoloActorIds: [] },
    ],
  ]);

  const gmActor = actors.get(gmId);
  const project = createProjectPorts(db);
  const worldRead = createSqliteWorldReadStore(db);
  const worldWrite = createSqliteWorldWriteStore(db);
  const permissions = createPermissionsPorts(db, null, project);
  const world = createWorldPorts({
    authorize: permissions.authorize,
    store: worldRead,
    writeStore: worldWrite,
    db,
    actorCanAccessWorld: (ids, worldId) => project.actorCanAccessWorld(ids, worldId),
    resolveSagaProjectForWorld: (worldId, sagaPublicId) =>
      project.resolveProjectIdForWorldAndPublicId(worldId, sagaPublicId),
    isActiveProjectMember: (projectId, ids) => project.isActiveMember(projectId, ids),
    worldHasProjects: (worldId) => project.worldHasProjects(worldId),
  });
  const lorekeeper = createLorekeeperPorts({ db, project, world });

  // Seed world + saga project + members (A & B)
  const worldRes = world.createOwnedWorld(gmActor, 'Neo-Arcadia', {
    settingGenre: 'cyberpunk',
    currencyLabel: 'Credits',
    namingStyleTags: ['cyber-street', 'corpo'],
  });
  check(worldRes.ok, `create world failed: ${worldRes.ok ? '' : worldRes.error}`);
  const worldId = worldRes.value.id;

  const placeRes = world.upsertWorldPlace(gmActor, {
    worldProfileId: worldId,
    placeId: null,
    parentPlaceId: null,
    kind: 'settlement',
    name: 'Spirehaven',
    description: 'Neon citadel',
    status: 'canonical',
    seedKey: null,
    sortOrder: 0,
    namingStyleTags: ['cyber-street'],
  });
  check(placeRes.ok, `create place failed: ${placeRes.ok ? '' : placeRes.error}`);
  check(
    JSON.stringify(placeRes.value.namingStyleTags) === JSON.stringify(['cyber-street']),
    'world place namingStyleTags persisted',
  );

  const projectId = 'proj-lore-01';
  const sagaPublicId = 'SA-LORE01';
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO projects (id, world_id, gm_user_id, title, created_at, public_id)
     VALUES (?, ?, ?, 'Lore 01 Saga', ?, ?)`,
  ).run(projectId, worldId, gmId, now, sagaPublicId);
  db.prepare(
    `INSERT INTO project_members (project_id, user_id, role, active, joined_at)
     VALUES (?, ?, 'player', 1, ?),
            (?, ?, 'player', 1, ?)`,
  ).run(projectId, playerAId, now, projectId, playerBId, now);

  // Reveal Spirehaven to party via saga_asset_bindings so player A/B can mention/see it
  db.prepare(
    `INSERT INTO saga_asset_bindings (id, project_id, asset_kind, asset_id, reveal, world_place_id, updated_at)
     VALUES ('sab-1', ?, 'location', 'loc-spire', 'party', ?, ?)`,
  ).run(projectId, placeRes.value.id, now);

  const identity = {
    resolveSoloActor: () => gmActor,
    resolveRemoteSession: async (headers) => {
      const uid = headers.get('x-test-actor');
      const actor = uid ? actors.get(uid) : null;
      if (!actor) return { ok: false, code: 'UNAUTHENTICATED' };
      return { ok: true, actor };
    },
  };

  const app = new Hono();
  mountLorekeeperHttpRoutes(app, { identity, hostMode: 'remote', lorekeeper });
  mountLibraryHttpRoutes(app, { identity, hostMode: 'remote', world, project });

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

  // ── Bootstrap & World Setting Metadata ──
  const bootGm = await req(gmId, 'GET', `${base}/bootstrap`);
  check(bootGm.status === 200, 'GM bootstrap 200');
  check(bootGm.data.worldSettings?.settingGenre === 'cyberpunk', 'bootstrap genre cyberpunk');
  check(bootGm.data.worldSettings?.currencyLabel === 'Credits', 'bootstrap currency Credits');
  check(bootGm.data.members.length >= 2, 'GM sees active members');

  const bootPlayerA = await req(playerAId, 'GET', `${base}/bootstrap`);
  check(bootPlayerA.status === 200, 'Player A bootstrap 200');
  check(bootPlayerA.data.members.length === 0, 'Player does NOT receive member list');

  const playerUpdateSettings = await req(playerAId, 'PATCH', `${base}/world-settings`, {
    settingGenre: 'horror',
  });
  check(playerUpdateSettings.status === 403, 'Player cannot update world settings');

  const gmUpdateSettings = await req(gmId, 'PATCH', `${base}/world-settings`, {
    settingGenre: 'fantasy',
    currencyLabel: 'Gold',
    namingStyleTags: ['mediterranean', 'nordic'],
  });
  check(gmUpdateSettings.status === 200, 'GM updates world settings');
  check(gmUpdateSettings.data.worldSettings.settingGenre === 'fantasy', 'updated genre persisted');

  const outsiderBoot = await req(outsiderId, 'GET', `${base}/bootstrap`);
  check(outsiderBoot.status === 403, 'Outsider denied bootstrap');

  const outsiderWorldPatch = await req(outsiderId, 'PATCH', `/api/v1/library/worlds/${worldId}`, {
    settingGenre: 'horror',
  });
  check(outsiderWorldPatch.status === 403, 'Outsider denied world settings PATCH');

  // ── Create articles: public target, gm_only secret, and cross-referencing article ──
  const guildRes = await req(gmId, 'POST', `${base}/articles`, {
    title: 'Eiserne Gilde',
    bodyMarkdown: 'Aktiv in @Spirehaven.',
    visibility: 'party',
  });
  check(guildRes.status === 201, 'party article created');
  const guildId = guildRes.data.item.id;

  const secretRes = await req(gmId, 'POST', `${base}/articles`, {
    title: 'Verrat im Rat',
    bodyMarkdown: 'Streng geheim: mail@example.com ist nur eine E-Mail.',
    visibility: 'gm_only',
  });
  check(secretRes.status === 201, 'gm_only article created');
  const secretId = secretRes.data.item.id;

  const hubRes = await req(gmId, 'POST', `${base}/articles`, {
    title: 'Hafenbericht',
    bodyMarkdown: 'Bericht über @[Eiserne Gilde], @Spirehaven und @[Verrat im Rat]. Mail: captain@example.com',
    visibility: 'party',
  });
  check(hubRes.status === 201, 'hub article created');
  const hubId = hubRes.data.item.id;

  // Player A sees party mentions (guild + Spirehaven) but NOT secret mention or email!
  const hubPlayerA = await req(playerAId, 'GET', `${base}/articles/${hubId}`);
  check(hubPlayerA.status === 200, 'Player A gets hub article');
  const playerMentionTitles = hubPlayerA.data.mentions.map((m) => m.resolvedTitle);
  check(playerMentionTitles.includes('Eiserne Gilde'), 'Player A sees party article mention');
  check(playerMentionTitles.includes('Spirehaven'), 'Player A sees party place mention');
  check(!playerMentionTitles.includes('Verrat im Rat'), 'Player A does NOT see gm_only mention');
  check(!playerMentionTitles.some((t) => t.includes('example')), 'email not resolved as mention');

  // GM sees all 3 mentions
  const hubGm = await req(gmId, 'GET', `${base}/articles/${hubId}`);
  check(hubGm.data.mentions.length === 3, `GM sees 3 mentions, got ${hubGm.data.mentions.length}`);

  // ── Zero-Spoilers F27: gm_only -> selected_players -> party ──
  check((await req(playerAId, 'GET', `${base}/articles/${secretId}`)).status === 404, 'Player A 404 on gm_only');
  check((await req(playerBId, 'GET', `${base}/articles/${secretId}`)).status === 404, 'Player B 404 on gm_only');
  const listPlayerA1 = await req(playerAId, 'GET', `${base}/articles`);
  check(!listPlayerA1.data.items.some((a) => a.id === secretId), 'gm_only omitted from Player A list');
  const searchPlayerA1 = await req(playerAId, 'GET', `${base}/search?q=Verrat`);
  check(
    !searchPlayerA1.data.articles.some((a) => a.id === secretId),
    'gm_only omitted from Player A search',
  );

  // Player cannot escalate / reveal
  const playerEscalate = await req(playerAId, 'POST', `${base}/articles/${secretId}/reveal`, {
    visibility: 'party',
  });
  check(playerEscalate.status === 403, 'Player cannot call reveal endpoint');
  const playerCreateGmOnly = await req(playerAId, 'POST', `${base}/articles`, {
    title: 'Fake Secret',
    visibility: 'gm_only',
  });
  check(playerCreateGmOnly.status === 403, 'Player cannot create gm_only article');

  // Reveal to Player A ONLY
  const revealSel = await req(gmId, 'POST', `${base}/articles/${secretId}/reveal`, {
    visibility: 'selected_players',
    visibleToUserIds: [playerAId, outsiderId], // outsiderId MUST be filtered out
  });
  check(revealSel.status === 200, 'selected_players reveal succeeds');
  check(
    JSON.stringify(revealSel.data.item.visibleToUserIds) === JSON.stringify([playerAId]),
    'outsider stripped from visibleToUserIds',
  );

  const secretForA = await req(playerAId, 'GET', `${base}/articles/${secretId}`);
  check(secretForA.status === 200, 'Player A can read selected_players article');
  check(
    secretForA.data.item.visibleToUserIds.length === 0,
    'visibleToUserIds redacted from player response',
  );
  check(
    (await req(playerBId, 'GET', `${base}/articles/${secretId}`)).status === 404,
    'Player B still cannot read selected_players article',
  );

  // ── Relations & Factions F19 + Anti-leakage ──
  const allyRel = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'lore_article',
    targetId: guildId,
    relationType: 'ally',
    label: 'Handelsvertrag',
  });
  check(allyRel.status === 201, 'ally relation created');

  const secretLinkRel = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'lore_article',
    targetId: guildId,
    relationType: 'secret_link',
    label: 'Bestechung',
  });
  check(secretLinkRel.status === 201 && secretLinkRel.data.item.gmOnly === true, 'secret_link defaults to gmOnly');

  const partyEdgeToSecret = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'lore_article',
    targetId: secretId,
    relationType: 'rival',
    visibility: 'party',
  });
  check(partyEdgeToSecret.status === 201, 'edge to secret created');

  const relsPlayerB = await req(playerBId, 'GET', `${base}/relationships`);
  const relIdsB = relsPlayerB.data.items.map((r) => r.id);
  check(relIdsB.includes(allyRel.data.item.id), 'Player B sees party ally relation');
  check(!relIdsB.includes(secretLinkRel.data.item.id), 'Player B does NOT see secret_link');
  check(!relIdsB.includes(partyEdgeToSecret.data.item.id), 'Player B does NOT see edge to hidden article');

  // 1-click Reveal secret article to entire party
  const revealParty = await req(gmId, 'POST', `${base}/articles/${secretId}/reveal`, {
    visibility: 'party',
  });
  check(revealParty.status === 200 && revealParty.data.item.visibility === 'party', 'revealed to party');
  check((await req(playerBId, 'GET', `${base}/articles/${secretId}`)).status === 200, 'Player B sees revealed article');

  // 1-click Reveal secret_link relation to party
  const revealRel = await req(gmId, 'POST', `${base}/relationships/${secretLinkRel.data.item.id}/reveal`, {
    visibility: 'party',
  });
  check(revealRel.status === 200 && revealRel.data.item.gmOnly === false, 'relation revealed');

  const relsPlayerBAfter = await req(playerBId, 'GET', `${base}/relationships`);
  const relIdsBAfter = relsPlayerBAfter.data.items.map((r) => r.id);
  check(relIdsBAfter.includes(secretLinkRel.data.item.id), 'Player B now sees revealed secret_link');
  check(relIdsBAfter.includes(partyEdgeToSecret.data.item.id), 'Player B now sees edge to revealed article');

  // Mention candidates exclude hidden items for players
  const candGm = await req(gmId, 'GET', `${base}/mentions/candidates`);
  check(candGm.data.items.some((c) => c.label === 'Spirehaven'), 'mention candidates include world place');

  // ── Regression tests for Adversarial Review 1 & 2 fixes ──
  // 1. German umlauts & NFD & bracketed punctuation
  const umlautTokens = parseMentionTokens('**@Überwald** @[Akte X!] @Ko\u0308nigin @[foo (bar)]');
  check(umlautTokens.includes('Überwald'), `bold German umlaut parsed: ${JSON.stringify(umlautTokens)}`);
  check(umlautTokens.includes('Akte X!'), `bracketed ! preserved: ${JSON.stringify(umlautTokens)}`);
  check(umlautTokens.includes('Königin'), `NFD umlaut normalized: ${JSON.stringify(umlautTokens)}`);
  check(umlautTokens.includes('foo (bar)'), `bracketed () preserved: ${JSON.stringify(umlautTokens)}`);

  const ueberTarget = await req(gmId, 'POST', `${base}/articles`, {
    title: 'Ärger im Norden',
    bodyMarkdown: 'Test.',
    visibility: 'party',
  });
  check(ueberTarget.status === 201, 'umlaut target created');
  const ueberRef = await req(gmId, 'POST', `${base}/articles`, {
    title: 'Nordnotiz',
    bodyMarkdown: 'Siehe @[ärger im norden] und @Ärger.',
    visibility: 'party',
  });
  check(ueberRef.status === 201, 'umlaut ref created');
  const ueberRefGm = await req(gmId, 'GET', `${base}/articles/${ueberRef.data.item.id}`);
  check(
    ueberRefGm.data.mentions.some((m) => m.targetId === ueberTarget.data.item.id),
    'German uppercase/lowercase umlaut resolved in SQLite link sync',
  );

  // 2. Relationship public_candidate rejected with 400 (no SQLite CHECK 500)
  const relPubCand = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'lore_article',
    targetId: guildId,
    relationType: 'ally',
    visibility: 'public_candidate',
  });
  check(relPubCand.status === 400, `relationship public_candidate returns 400, got ${relPubCand.status}`);

  // 3. Unknown visibility on article rejected with 400 (not silently saved as gm_only)
  const badVis = await req(playerAId, 'POST', `${base}/articles`, {
    title: 'Typo Vis',
    visibility: 'typo_scope',
  });
  check(badVis.status === 400, `unknown visibility returns 400, got ${badVis.status}`);

  // 4. Non-GM PATCH/DELETE relationship -> 403
  check(
    (await req(playerAId, 'PATCH', `${base}/relationships/${allyRel.data.item.id}`, { label: 'Hack' })).status === 403,
    'non-GM cannot PATCH relationship',
  );
  check(
    (await req(playerAId, 'DELETE', `${base}/relationships/${allyRel.data.item.id}`)).status === 403,
    'non-GM cannot DELETE relationship',
  );

  // 5. Cross-saga endpoint injection denied with 400
  const crossSagaRel = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'lore_article',
    targetId: 'foreign-saga-article-id',
    relationType: 'ally',
  });
  check(crossSagaRel.status === 400, 'cross-saga relationship endpoint rejected');

  // 6. Hidden gm quest endpoint hidden from players in listRelationships
  const secretQuest = await req(gmId, 'POST', `${base}/quests`, {
    title: 'Geheime Quest',
    visibility: 'gm',
  });
  check(secretQuest.status === 201, 'gm quest created');
  const edgeToSecretQuest = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'quest',
    targetId: secretQuest.data.item.id,
    relationType: 'involved_in',
    visibility: 'party',
  });
  check(edgeToSecretQuest.status === 201, 'edge to gm quest created');
  const relsAQuestCheck = await req(playerAId, 'GET', `${base}/relationships`);
  check(
    !relsAQuestCheck.data.items.some((r) => r.id === edgeToSecretQuest.data.item.id),
    'player does NOT see edge pointing to gm quest',
  );

  // 7. GM clearing gmOnly: false without visibility updates relationship to party
  const tempSecretRel = await req(gmId, 'POST', `${base}/relationships`, {
    sourceKind: 'lore_article',
    sourceId: hubId,
    targetKind: 'lore_article',
    targetId: guildId,
    relationType: 'owns',
    gmOnly: true,
  });
  check(tempSecretRel.status === 201 && tempSecretRel.data.item.gmOnly === true, 'temp secret rel created');
  const clearedRel = await req(gmId, 'PATCH', `${base}/relationships/${tempSecretRel.data.item.id}`, {
    gmOnly: false,
  });
  check(
    clearedRel.status === 200 && clearedRel.data.item.gmOnly === false && clearedRel.data.item.visibility === 'party',
    'GM can clear gmOnly: false without explicit visibility',
  );

  // 8. Non-GM cannot flip own selected_players article to party via PATCH /articles/:id
  const playerArt = await req(playerAId, 'POST', `${base}/articles`, {
    title: 'Spieler Notiz',
    visibility: 'party',
  });
  check(playerArt.status === 201, 'player party article created');
  await req(gmId, 'POST', `${base}/articles/${playerArt.data.item.id}/reveal`, {
    visibility: 'selected_players',
    visibleToUserIds: [playerAId],
  });
  const playerBypass = await req(playerAId, 'PATCH', `${base}/articles/${playerArt.data.item.id}`, {
    visibility: 'party',
  });
  check(playerBypass.status === 403, 'non-GM owner cannot bypass /reveal on selected_players article');

  // 9. export.md respects visibility (404 for non-granted player)
  const exportDenied = await app.request(`${base}/articles/${playerArt.data.item.id}/export.md`, {
    method: 'GET',
    headers: { 'x-test-actor': playerBId },
  });
  check(exportDenied.status === 404, 'export.md 404 for non-granted player');

  console.log('lore-01-lorekeeper-upgrade.self-test: PASS');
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
