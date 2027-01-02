#!/usr/bin/env node
/**
 * grp-01-saga-roles-and-host-gm.self-test — #1606 GRP-01 contract & Host ≠ GM matrix.
 * Location: scripts/grp-01-saga-roles-and-host-gm.self-test.mjs
 */
import { mkdtempSync, mkdirSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('..', import.meta.url).pathname;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const rolesMod = await import(pathToFileURL(join(root, 'src/domains/saga/roles.ts')).href);
const serverRolesMod = await import(
  pathToFileURL(join(root, 'server/src/modules/permissions/saga-roles.ts')).href
);
const persistenceMod = await import(
  pathToFileURL(join(root, 'server/src/persistence/index.ts')).href
);
const opsMod = await import(pathToFileURL(join(root, 'server/src/modules/ops/index.ts')).href);
const permissionsMod = await import(
  pathToFileURL(join(root, 'server/src/modules/permissions/index.ts')).href
);
const projectMod = await import(pathToFileURL(join(root, 'server/src/modules/project/index.ts')).href);
const sagaMod = await import(pathToFileURL(join(root, 'server/src/modules/saga/index.ts')).href);
const sessionMod = await import(pathToFileURL(join(root, 'server/src/modules/session/index.ts')).href);
const mediaTokenMod = await import(
  pathToFileURL(join(root, 'server/src/modules/session/session-media-token.ts')).href
);
const createHostMod = await import(
  pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href
);
const recapMod = await import(
  pathToFileURL(join(root, 'server/src/modules/session/internal/session-recap-generate.ts')).href
);
const lobbyMod = await import(
  pathToFileURL(join(root, 'src/domains/session/contracts/session-lobby.ts')).href
);
const dupMod = await import(
  pathToFileURL(join(root, 'server/src/application/saga-provision/duplicate_saga_playthrough/index.ts')).href
);
const inviteDomainMod = await import(
  pathToFileURL(join(root, 'src/domains/session/contracts/session-invite.ts')).href
);
const accountLinkMod = await import(
  pathToFileURL(join(root, 'server/src/auth/solo/account-link.ts')).href
);

// --- 1. Canonical SagaRole & legacy normalizer ---
assert(
  JSON.stringify(rolesMod.SAGA_ROLES) === JSON.stringify(['gm', 'co_gm', 'player', 'spectator']),
  'canonical SAGA_ROLES',
);
assert(
  JSON.stringify(serverRolesMod.SAGA_ROLES) === JSON.stringify(rolesMod.SAGA_ROLES),
  'server mirror matches domain SAGA_ROLES',
);
assert(rolesMod.normalizeSagaRole('gm') === 'gm', 'gm');
assert(rolesMod.normalizeSagaRole('gamemaster') === 'gm', 'legacy gamemaster → gm');
assert(rolesMod.normalizeSagaRole('co_gm') === 'co_gm', 'co_gm');
assert(rolesMod.normalizeSagaRole('co-gm') === 'co_gm', 'legacy co-gm → co_gm');
assert(rolesMod.normalizeSagaRole('cogm') === 'co_gm', 'legacy cogm → co_gm');
assert(rolesMod.normalizeSagaRole('player') === 'player', 'player');
assert(rolesMod.normalizeSagaRole('spectator') === 'spectator', 'spectator');
assert(rolesMod.normalizeSagaRole('viewer') === 'spectator', 'legacy viewer → spectator');
assert(rolesMod.normalizeSagaRole('observer') === 'spectator', 'legacy observer → spectator');
assert(rolesMod.normalizeSagaRole('none') === null, 'none → null');
assert(rolesMod.normalizeSagaRole('admin') === null, 'global admin rejected');
assert(rolesMod.normalizeSagaRole('') === null, 'empty → null');
assert(rolesMod.isSagaGmRole('gm') && rolesMod.isSagaGmRole('co_gm'), 'gm & co_gm are GM roles');
assert(!rolesMod.isSagaGmRole('player') && !rolesMod.isSagaGmRole('spectator'), 'player/spectator not GM');
assert(rolesMod.parseSagaInviteRole('player') === 'player', 'invite player ok');
assert(rolesMod.parseSagaInviteRole('spectator') === 'spectator', 'invite spectator ok');
assert(rolesMod.parseSagaInviteRole('viewer') === 'spectator', 'invite viewer normalizes spectator');
assert(rolesMod.parseSagaInviteRole('gm') === null, 'invite gm denied');
assert(rolesMod.parseSagaInviteRole('co_gm') === null, 'invite co_gm denied');
assert(rolesMod.parseSagaInviteRole('gamemaster') === null, 'invite gamemaster denied');

// --- 2. Session media token grant parity ---
assert(mediaTokenMod.resolveSessionMediaGrant({ role: 'gm' })?.canPublish === true, 'media gm publish');
assert(mediaTokenMod.resolveSessionMediaGrant({ role: 'co_gm' })?.canPublish === true, 'media co_gm publish');
assert(mediaTokenMod.resolveSessionMediaGrant({ role: 'player' })?.canPublish === true, 'media player publish');
const specGrant = mediaTokenMod.resolveSessionMediaGrant({ role: 'spectator' });
assert(specGrant?.canPublish === false && specGrant?.receiveOnly === true, 'media spectator receiveOnly');
assert(mediaTokenMod.resolveSessionMediaGrant({ role: 'observer' })?.receiveOnly === true, 'media observer legacy');
assert(mediaTokenMod.resolveSessionMediaGrant({ role: 'gamemaster' })?.canPublish === true, 'media gamemaster legacy');
assert(mediaTokenMod.resolveSessionMediaGrant({ role: 'npc' }) === null, 'media unknown denied');

const work = mkdtempSync(join(tmpdir(), 'grp01-'));
try {
  // --- 3. Upgrade migration from pre-0047 DB (legacy role strings + missing gm row backfill) ---
  const migPre = join(work, 'mig-pre');
  mkdirSync(migPre);
  for (const name of readdirSync(join(root, 'server/migrations'))) {
    if (name.startsWith('0047_')) continue;
    copyFileSync(join(root, 'server/migrations', name), join(migPre, name));
  }
  const upgradeDir = join(work, 'upgrade');
  mkdirSync(upgradeDir);
  const preBoot = persistenceMod.bootstrapHostPersistence({
    dataDir: upgradeDir,
    migrationsDir: migPre,
    integrityMode: 'db-tables-owned-only',
  });
  assert(preBoot.ok, `pre-0047 boot: ${preBoot.ok ? '' : preBoot.error}`);
  preBoot.db.exec(`
    INSERT INTO worlds (id, owner_user_id, title, created_at)
      VALUES ('w-leg', 'host-owner', 'Legacy World', '2026-10-01T00:00:00.000Z');
    INSERT INTO projects (id, world_id, gm_user_id, title, created_at, public_id, status)
      VALUES
        ('p-leg', 'w-leg', 'u-gm', 'Legacy Saga', '2026-10-01T00:00:00.000Z', 'SA-LEG23', 'active'),
        ('p-leg-missing-gm', 'w-leg', 'legacy-gm', 'Missing GM Row Saga', '2026-10-01T00:00:00.000Z', 'SA-LEG26', 'active'),
        ('p-leg-player-owner', 'w-leg', 'rejoined-gm', 'Rejoined Owner Saga', '2026-10-01T00:00:00.000Z', 'SA-LEG24', 'active'),
        ('p-leg-handed', 'w-leg', 'old-gm', 'Already Handed Over Saga', '2026-10-01T00:00:00.000Z', 'SA-LEG25', 'active');
    INSERT INTO project_members (project_id, user_id, role, active, joined_at, id, character_id) VALUES
      ('p-leg', 'u-gm', 'gamemaster', 1, '2026-10-01T00:00:00.000Z', 'm-1', NULL),
      ('p-leg', 'u-viewer', 'viewer', 1, '2026-10-01T00:00:00.000Z', 'm-2', NULL),
      ('p-leg', 'u-observer', 'observer', 1, '2026-10-01T00:00:00.000Z', 'm-3', NULL),
      ('p-leg', 'u-player', 'player', 1, '2026-10-01T00:00:00.000Z', 'm-4', NULL),
      ('p-leg-player-owner', 'rejoined-gm', 'player', 1, '2026-10-01T00:00:00.000Z', 'm-5', NULL),
      ('p-leg-handed', 'new-active-gm', 'gm', 1, '2026-10-01T00:00:00.000Z', 'm-6', NULL),
      ('p-leg-handed', 'old-gm', 'player', 1, '2026-10-01T00:00:00.000Z', 'm-7', NULL);
  `);
  preBoot.db.close();

  const upgraded = persistenceMod.bootstrapHostPersistence({
    dataDir: upgradeDir,
    migrationsDir: join(root, 'server/migrations'),
  });
  assert(upgraded.ok, `upgrade boot: ${upgraded.ok ? '' : upgraded.error}`);
  const roleOf = (uid, pid = 'p-leg') =>
    upgraded.db
      .prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?')
      .get(pid, uid)?.role;
  assert(roleOf('u-gm') === 'gm', 'legacy gamemaster normalized to gm');
  assert(roleOf('u-viewer') === 'spectator', 'legacy viewer normalized to spectator');
  assert(roleOf('u-observer') === 'spectator', 'legacy observer normalized to spectator');
  assert(roleOf('u-player') === 'player', 'player preserved');
  assert(roleOf('legacy-gm', 'p-leg-missing-gm') === 'gm', 'missing projects.gm_user_id row backfilled');
  assert(
    roleOf('rejoined-gm', 'p-leg-player-owner') === 'gm',
    'legacy gm_user_id with player row upgraded to gm when no active gm exists',
  );
  assert(
    roleOf('old-gm', 'p-leg-handed') === 'player',
    'handed-over project with active gm keeps old-gm as player',
  );
  const integrity = persistenceMod.runIntegrityCheck(upgraded.db);
  assert(integrity.ok, `integrity after 0047: ${integrity.ok ? '' : integrity.errors.join('; ')}`);
  upgraded.db.close();

  // Re-boot idempotency check
  const reboot = persistenceMod.bootstrapHostPersistence({
    dataDir: upgradeDir,
    migrationsDir: join(root, 'server/migrations'),
  });
  assert(reboot.ok, 're-boot idempotent');
  reboot.db.close();

  // --- 4. PolicyService & Store Matrix (Host ≠ GM, Co-GM cross-saga, Last-GM, Invites, Demotion) ---
  const dataDir = join(work, 'matrix');
  mkdirSync(dataDir);
  const boot = persistenceMod.bootstrapHostPersistence({
    dataDir,
    migrationsDir: join(root, 'server/migrations'),
  });
  assert(boot.ok, `matrix boot: ${boot.ok ? '' : boot.error}`);
  const db = boot.db;

  const HOST = { kind: 'solo-local', actorId: 'host-user' };
  const GM_A = { kind: 'solo-local', actorId: 'gm-a' };
  const CO_GM_A = { kind: 'solo-local', actorId: 'cogm-a' };
  const PLAYER_A = { kind: 'solo-local', actorId: 'player-a' };
  const SPEC_A = { kind: 'solo-local', actorId: 'spec-a' };
  const INACTIVE_A = { kind: 'solo-local', actorId: 'inactive-a' };
  const OUTSIDER = { kind: 'solo-local', actorId: 'outsider' };

  const meta1 = opsMod.ensureHostMetadata(db, { hostOwnerUserId: HOST.actorId, authMode: 'studio-local' });
  const meta2 = opsMod.ensureHostMetadata(db, { hostOwnerUserId: 'evil-overwrite', authMode: 'selfhost-internet' });
  assert(meta2.hostOwnerUserId === HOST.actorId, 'ensureHostMetadata never overwrites owner');
  assert(meta1.hostId === meta2.hostId, 'host_id stable');

  const hostOwnership = {
    isHostOwnerActor: (ids) => opsMod.isHostOwnerActor(db, ids),
    getHostOwnerUserId: () => opsMod.getHostMetadata(db)?.hostOwnerUserId ?? null,
  };
  let permissionsRef = null;
  const project = projectMod.createProjectPorts(db, {
    onRoleChange: (projectId, changes) => {
      for (const c of changes) {
        if (rolesMod.isSagaGmRole(c.previousRole) && !rolesMod.isSagaGmRole(c.role)) {
          permissionsRef?.sagaGovernance?.syncMemberRoleDemotion(projectId, c.memberId);
        }
        sessionMod.syncProjectMemberSessionWriteAccess(
          db,
          projectId,
          c.userId,
          c.role === null ? 'revoke' : rolesMod.isSagaGmRole(c.role),
        );
      }
    },
  });
  const permissions = permissionsMod.createPermissionsPorts(
    db,
    { actorHasAccessToSaga: project.actorHasAccessToSaga },
    project,
    hostOwnership,
  );
  permissionsRef = permissions;
  const saga = sagaMod.createSagaPorts({
    db,
    authorize: permissions.authorize,
    project,
    loreAcl: permissions.sagaGovernance,
    hostOwnership,
  });
  const session = sessionMod.createSessionPorts({ db, project });

  db.exec(`
    INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES
      ('w-a', 'gm-a', 'World A', '2026-10-01T00:00:00.000Z'),
      ('w-b', 'host-user', 'World B', '2026-10-01T00:00:00.000Z');
  `);

  // Saga A: Host creates Saga A, gives GM to GM_A, stays player!
  const sagaA = project.createBlank(HOST, {
    worldId: 'w-a',
    title: 'Saga A',
    description: null,
    gmAssignment: 'other',
    gmUserId: GM_A.actorId,
    creatorRole: 'player',
    isHostOwner: true,
  });
  assert(sagaA.ok, `create sagaA: ${sagaA.ok ? '' : sagaA.error}`);
  const projA = sagaA.value.id;
  const pubA = sagaA.value.publicId;

  // Non-host cannot use gmAssignment: 'other'
  const badCreate = project.createBlank(PLAYER_A, {
    worldId: 'w-a',
    title: 'Hijack',
    description: null,
    gmAssignment: 'other',
    gmUserId: GM_A.actorId,
    isHostOwner: false,
  });
  assert(!badCreate.ok && badCreate.error === '42501', 'non-host cannot create with gmAssignment=other');

  // Seed members in Saga A
  db.exec(`
    INSERT INTO project_members (project_id, user_id, role, active, joined_at, id, character_id) VALUES
      ('${projA}', '${CO_GM_A.actorId}', 'co_gm', 1, '2026-10-01T00:00:01.000Z', 'm-cogm-a', NULL),
      ('${projA}', '${PLAYER_A.actorId}', 'player', 1, '2026-10-01T00:00:02.000Z', 'm-player-a', NULL),
      ('${projA}', '${SPEC_A.actorId}', 'spectator', 1, '2026-10-01T00:00:03.000Z', 'm-spec-a', NULL),
      ('${projA}', '${INACTIVE_A.actorId}', 'gm', 0, '2026-10-01T00:00:04.000Z', 'm-inact-a', NULL);
  `);

  // Saga B: Host IS gm here, CO_GM_A is only player here (cross-saga isolation!)
  const sagaB = project.createBlank(HOST, {
    worldId: 'w-b',
    title: 'Saga B',
    description: null,
  });
  assert(sagaB.ok, 'create sagaB');
  const projB = sagaB.value.id;
  db.exec(`
    INSERT INTO project_members (project_id, user_id, role, active, joined_at, id, character_id) VALUES
      ('${projB}', '${CO_GM_A.actorId}', 'player', 1, '2026-10-01T00:00:01.000Z', 'm-cogm-b', NULL);
  `);

  // PolicyService checks: Host ≠ GM
  assert(!permissions.authorize('session.gm', HOST, { projectId: projA }).allow, 'Host owner without GM denied session.gm on A');
  assert(permissions.authorize('session.gm', HOST, { projectId: projB }).allow, 'Host owner with GM allowed session.gm on B');
  assert(permissions.authorize('session.gm', GM_A, { projectId: projA }).allow, 'GM allowed session.gm on A');
  assert(permissions.authorize('session.gm', CO_GM_A, { projectId: projA }).allow, 'Co-GM allowed session.gm on A');
  assert(!permissions.authorize('session.gm', CO_GM_A, { projectId: projB }).allow, 'Co-GM denied session.gm on B');
  assert(!permissions.authorize('session.gm', PLAYER_A, { projectId: projA }).allow, 'Player denied session.gm');
  assert(!permissions.authorize('session.gm', SPEC_A, { projectId: projA }).allow, 'Spectator denied session.gm');
  assert(!permissions.authorize('session.gm', INACTIVE_A, { projectId: projA }).allow, 'Inactive GM denied session.gm');
  assert(!permissions.authorize('session.gm', OUTSIDER, { projectId: projA }).allow, 'Outsider denied session.gm');
  assert(!permissions.authorize('player.project.read', OUTSIDER, { projectId: projA }).allow, 'Outsider denied read');

  assert(permissions.resolveProjectRole(HOST, { projectId: projA }) === 'player', 'HOST role on A is player');
  assert(permissions.resolveProjectRole(HOST, { projectId: projB }) === 'gm', 'HOST role on B is gm');
  assert(permissions.resolveProjectRole(CO_GM_A, { projectId: projA }) === 'co_gm', 'CO_GM_A role on A is co_gm');
  assert(permissions.resolveProjectRole(CO_GM_A, { projectId: projB }) === 'player', 'CO_GM_A role on B is player');
  assert(permissions.resolveProjectRole(SPEC_A, { projectId: projA }) === 'spectator', 'SPEC_A role is spectator');
  assert(permissions.resolveProjectRole(INACTIVE_A, { projectId: projA }) === null, 'INACTIVE_A role is null');

  // Secrets isolation: Host owner (player on A) cannot read gm_only binding or gm_only overview fields
  const secretBinding = permissions.sagaGovernance.seedBindingForTests({
    projectId: projA,
    assetKind: 'secret',
    assetId: 'sec-1',
    reveal: 'gm_only',
    label: 'Secret Scroll',
  });
  db.prepare(`UPDATE projects SET adventure_runtime = ? WHERE id = ?`).run(
    JSON.stringify({
      clocks: [
        { id: 'pub', label: 'Public', value: 1, max: 4, visibility: 'shared' },
        { id: 'priv', label: 'GM Secret', value: 2, max: 4, visibility: 'gm_only' },
      ],
    }),
    projA,
  );
  const hostBindings = permissions.sagaGovernance.listBindings([HOST.actorId], pubA, 'secret');
  assert(hostBindings.ok && hostBindings.value.length === 0, 'Host-only player sees 0 gm_only bindings');
  const cogmBindings = permissions.sagaGovernance.listBindings([CO_GM_A.actorId], pubA, 'secret');
  assert(cogmBindings.ok && cogmBindings.value.some((b) => b.id === secretBinding), 'Co-GM sees gm_only binding');

  const hostOverview = saga.getSagaOverview(HOST, pubA);
  assert(hostOverview.ok, 'Host overview ok');
  assert(hostOverview.value.selfRole === 'player', 'Host overview selfRole=player');
  assert(hostOverview.value.isGm === false, 'Host overview isGm=false');
  assert(hostOverview.value.isHost === true, 'Host overview isHost=true');
  assert(
    hostOverview.value.worldStateSummary.clocks.length === 1 &&
      hostOverview.value.worldStateSummary.clocks[0].id === 'pub',
    'Host overview strips gm_only clock',
  );
  const gmOverview = saga.getSagaOverview(GM_A, pubA);
  assert(gmOverview.ok && gmOverview.value.selfRole === 'gm' && gmOverview.value.isHost === false, 'GM_A overview selfRole=gm, isHost=false');
  assert(gmOverview.value.worldStateSummary.clocks.length === 2, 'GM_A sees gm_only clock');

  // Host without GM cannot update/archive Saga A or create session
  assert(!project.updateOwned(HOST, projA, { title: 'Nope' }).ok, 'Host-player cannot updateOwned A');
  assert(!project.archiveOwned(HOST, projA).ok, 'Host-player cannot archiveOwned A');
  assert(project.updateOwned(CO_GM_A, projA, { title: 'Saga A Revised' }).ok, 'Co-GM can updateOwned A');

  // Host without GM cannot reveal secret binding or create session invite
  assert(!permissions.sagaGovernance.setBindingReveal([HOST.actorId], projA, secretBinding, 'party').ok, 'Host-player cannot reveal secret');
  const sessA = session.lifecycle.createProjectSession(GM_A, projA, 'Ep 1');
  assert(sessA.ok, `GM_A creates session: ${sessA.ok ? '' : sessA.error}`);
  const sessAId = sessA.value.sessionId;
  assert(!session.access.createSessionInvite(HOST, sessAId).ok, 'Host-player cannot create invite');
  assert(!session.access.createSessionInvite(GM_A, sessAId, { role: 'gm' }).ok, 'Invite role=gm forbidden');
  assert(!session.access.createSessionInvite(GM_A, sessAId, { role: 'co_gm' }).ok, 'Invite role=co_gm forbidden');

  // Invite spectator + redeem with forged claimedRole='gm'
  const specInv = session.invites.createInvite(CO_GM_A.actorId, sessAId, { role: 'spectator' });
  assert(specInv.ok && specInv.invitedRole === 'spectator', 'Co-GM creates spectator invite');
  const redeemed = session.invites.joinByInviteOrCode('new-watcher', {
    token: specInv.token,
    claimedRole: 'gm',
  });
  assert(redeemed.ok && redeemed.membership.role === 'spectator', 'claimedRole=gm ignored; spectator granted');

  // Production accessStore resolve/join path preserves invited_role='spectator' and ignores claimedRole
  const prodSpecInv = session.access.createSessionInvite(CO_GM_A, sessAId, { role: 'spectator' });
  assert(prodSpecInv.ok && prodSpecInv.value.invited_role === 'spectator', 'accessStore creates spectator invite');
  const prodResolved = session.access.resolveSessionInvite(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    prodSpecInv.value.token,
  );
  assert(
    prodResolved.ok && prodResolved.invited_role === 'spectator',
    'accessStore resolveSessionInvite returns invited_role=spectator',
  );
  const prodJoined = session.access.joinSessionByCode(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    '',
    null,
    { inviteToken: prodSpecInv.value.token },
  );
  assert(prodJoined.ok, `accessStore invite join ok: ${prodJoined.ok ? '' : prodJoined.error}`);
  assert(prodJoined.value.selfRole === 'spectator', `expected spectator selfRole got ${prodJoined.value.selfRole}`);
  assert(prodJoined.value.isProjectGm === false, 'spectator invite join isProjectGm=false');
  const prodMember = db
    .prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?')
    .get(projA, 'prod-watcher');
  assert(prodMember?.role === 'spectator', `expected project_members.role=spectator got ${prodMember?.role}`);
  const prodSeat = db
    .prepare('SELECT 1 AS ok FROM session_players WHERE session_id = ? AND user_id = ?')
    .get(sessAId, 'prod-watcher');
  assert(!prodSeat, 'spectator must not occupy session_players seat');
  const prodSm = db
    .prepare('SELECT can_write FROM session_members WHERE session_id = ? AND actor_user_id = ?')
    .get(sessAId, 'prod-watcher');
  assert(prodSm?.can_write === 0, 'spectator session_members.can_write=0');

  // Codex round-3 regression: saga spectator resolving invite for unjoined second session gets already_member=false
  const sessA2 = session.lifecycle.createProjectSession(GM_A, projA, 'Ep 2');
  assert(sessA2.ok, `GM_A creates sessA2: ${sessA2.ok ? '' : sessA2.error}`);
  const sessA2Id = sessA2.value.sessionId;
  // Existing co_gm automatically receives session_members(can_write=1) on newly created session
  const cogmNewSessSm = db
    .prepare('SELECT can_write FROM session_members WHERE session_id = ? AND actor_user_id = ?')
    .get(sessA2Id, CO_GM_A.actorId);
  assert(cogmNewSessSm?.can_write === 1, 'co_gm seeded with can_write=1 on new session');
  const specInv2 = session.access.createSessionInvite(GM_A, sessA2Id, { role: 'spectator' });
  assert(specInv2.ok, 'GM_A creates spectator invite for sessA2');
  const beforeJoin2 = session.access.resolveSessionInvite(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    specInv2.value.token,
  );
  assert(
    beforeJoin2.ok && beforeJoin2.already_member === false,
    'saga spectator not yet in sessA2 gets already_member=false',
  );
  assert(
    session.access.joinSessionByCode({ kind: 'solo-local', actorId: 'prod-watcher' }, '', null, {
      inviteToken: specInv2.value.token,
    }).ok,
    'prod-watcher joins sessA2 as spectator',
  );
  const afterJoin2 = session.access.resolveSessionInvite(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    specInv2.value.token,
  );
  assert(
    afterJoin2.ok && afterJoin2.already_member === true,
    'saga spectator in sessA2 gets already_member=true after redemption',
  );

  // Codex round-3 regression: spectator leave revokes session_members reader access even without session_players row
  const specLeave = session.access.leavePlaySession(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    sessAId,
  );
  assert(specLeave.ok && specLeave.value.left === true, 'spectator leave reports left=true');
  const afterLeaveSm = db
    .prepare('SELECT 1 AS ok FROM session_members WHERE session_id = ? AND actor_user_id = ?')
    .get(sessAId, 'prod-watcher');
  assert(!afterLeaveSm, 'spectator leave removes session_members reader row');
  // Codex round-6 regression: unjoined saga spectator gets hasRuntimeMembership=false
  const unjoinedSpecSess = session.lifecycle.getPlaySession(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    sessAId,
  );
  assert(
    unjoinedSpecSess.ok && unjoinedSpecSess.value.hasRuntimeMembership === false,
    'unjoined saga spectator gets hasRuntimeMembership=false on session detail',
  );

  // Codex round-3 regression: promoting member without session_members row creates writer row on existing sessions
  const promoteWriter = project.assignMemberRole({
    projectId: projA,
    actorIds: [HOST.actorId],
    isHostOwner: true,
    targetUserId: PLAYER_A.actorId,
    nextRole: 'co_gm',
  });
  assert(promoteWriter.ok, 'promote PLAYER_A to co_gm');
  const promotedSm = db
    .prepare('SELECT can_write FROM session_members WHERE session_id = ? AND actor_user_id = ?')
    .get(sessA2Id, PLAYER_A.actorId);
  assert(promotedSm?.can_write === 1, 'promoted co_gm gets missing session_members(can_write=1) row');
  const revertPlayer = project.assignMemberRole({
    projectId: projA,
    actorIds: [HOST.actorId],
    isHostOwner: true,
    targetUserId: PLAYER_A.actorId,
    nextRole: 'player',
  });
  assert(revertPlayer.ok, 'revert PLAYER_A back to player for handover test');
  db.prepare('DELETE FROM session_members WHERE session_id = ? AND actor_user_id = ?').run(sessA2Id, PLAYER_A.actorId);
  db.prepare('DELETE FROM session_invites WHERE session_id = ?').run(sessA2Id);
  db.prepare('DELETE FROM session_events WHERE session_id = ?').run(sessA2Id);
  db.prepare('DELETE FROM session_members WHERE session_id = ?').run(sessA2Id);
  db.prepare('DELETE FROM session_runtime WHERE session_id = ?').run(sessA2Id);
  db.prepare('DELETE FROM play_sessions WHERE session_id = ?').run(sessA2Id);

  // Authoritative selfRole/isProjectGm on getPlaySession & listAccessiblePlaySessions
  const cogmSessDetail = session.lifecycle.getPlaySession(CO_GM_A, sessAId);
  assert(
    cogmSessDetail.ok &&
      cogmSessDetail.value.selfRole === 'co_gm' &&
      cogmSessDetail.value.isProjectGm === true,
    'co_gm gets selfRole=co_gm and isProjectGm=true on session detail',
  );
  const specSessDetail = session.lifecycle.getPlaySession(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    sessAId,
  );
  assert(
    specSessDetail.ok &&
      specSessDetail.value.selfRole === 'spectator' &&
      specSessDetail.value.isProjectGm === false &&
      specSessDetail.value.joinCode === null,
    'spectator gets selfRole=spectator, isProjectGm=false, joinCode=null',
  );
  const cogmList = session.lifecycle.listAccessiblePlaySessions(CO_GM_A);
  assert(
    cogmList.ok && cogmList.value.some((s) => s.sessionId === sessAId && s.selfRole === 'co_gm' && s.isProjectGm === true),
    'co_gm sees session with selfRole=co_gm and isProjectGm=true in listAccessiblePlaySessions',
  );
  db.prepare(`DELETE FROM project_members WHERE project_id = ? AND user_id = ?`).run(projB, HOST.actorId);
  db.prepare(`UPDATE projects SET gm_user_id = ? WHERE id = ?`).run(HOST.actorId, projB);
  db.prepare(`INSERT INTO project_members (project_id, user_id, role, active, joined_at, id, character_id) VALUES (?, ?, 'gm', 1, '2026-10-01T00:00:05.000Z', 'm-real-gm-b', NULL)`).run(projB, 'real-gm-b');
  const sessB = session.lifecycle.createProjectSession({ kind: 'solo-local', actorId: 'real-gm-b' }, projB, 'B Ep 1');
  assert(sessB.ok, 'real-gm-b creates sessB');
  const hostDeniedB = session.lifecycle.getPlaySession(HOST, sessB.value.sessionId);
  assert(!hostDeniedB.ok && hostDeniedB.error === '42501', 'removed stale gm_user_id host denied getPlaySession');
  const hostListB = session.lifecycle.listAccessiblePlaySessions(HOST);
  assert(
    hostListB.ok && !hostListB.value.some((s) => s.sessionId === sessB.value.sessionId),
    'removed stale gm_user_id host excluded from listAccessiblePlaySessions',
  );
  db.prepare(`DELETE FROM play_sessions WHERE session_id = ?`).run(sessB.value.sessionId);
  db.prepare(`DELETE FROM project_members WHERE id = 'm-real-gm-b'`).run();
  db.prepare(`INSERT INTO project_members (project_id, user_id, role, active, joined_at, id, character_id) VALUES (?, ?, 'gm', 1, '2026-10-01T00:00:05.000Z', 'm-restore-host-b', NULL)`).run(projB, HOST.actorId);

  // Player cannot self-promote via assignMemberRole
  const selfPromote = project.assignMemberRole({
    projectId: projA,
    actorIds: [PLAYER_A.actorId],
    isHostOwner: false,
    targetUserId: PLAYER_A.actorId,
    nextRole: 'gm',
  });
  assert(!selfPromote.ok && selfPromote.error === '42501', 'player self-promote denied');

  // Co-GM cannot promote themselves to primary gm
  const cogmPromote = project.assignMemberRole({
    projectId: projA,
    actorIds: [CO_GM_A.actorId],
    isHostOwner: false,
    targetUserId: CO_GM_A.actorId,
    nextRole: 'gm',
  });
  assert(!cogmPromote.ok && cogmPromote.error === '42501', 'co_gm cannot promote self');

  // Inactive member cannot be promoted directly
  const promoteInactive = project.assignMemberRole({
    projectId: projA,
    actorIds: [HOST.actorId],
    isHostOwner: true,
    targetUserId: INACTIVE_A.actorId,
    nextRole: 'gm',
  });
  assert(!promoteInactive.ok && promoteInactive.error === 'P0002', 'inactive member cannot be promoted');

  // Last active GM cannot be demoted or leave
  const demoteLastGm = project.assignMemberRole({
    projectId: projA,
    actorIds: [HOST.actorId],
    isHostOwner: true,
    targetUserId: GM_A.actorId,
    nextRole: 'player',
  });
  assert(!demoteLastGm.ok && demoteLastGm.error === 'LAST_GM_REQUIRED', 'cannot demote last active gm');
  const leaveLastGm = project.leaveMembership({ actorId: GM_A.actorId, projectId: projA });
  assert(!leaveLastGm.ok && leaveLastGm.error === 'LAST_GM_REQUIRED', 'last active gm cannot leave');

  // Grant GM bundle to CO_GM_A, then demote to player → stale GM bundle stripped
  const cogmMember = project.getMemberForTests(projA, CO_GM_A.actorId);
  const grantBundle = permissions.sagaGovernance.setMemberBundle(
    [GM_A.actorId],
    projA,
    cogmMember.id,
    'bundle.saga.gm',
  );
  assert(grantBundle.ok, 'seed gm bundle for co_gm');
  const demoteCogm = project.assignMemberRole({
    projectId: projA,
    actorIds: [HOST.actorId],
    isHostOwner: true,
    targetUserId: CO_GM_A.actorId,
    nextRole: 'player',
  });
  assert(demoteCogm.ok, 'demote co_gm to player');
  for (const dmId of demoteCogm.value.demotedMemberIds) {
    permissions.sagaGovernance.syncMemberRoleDemotion(projA, dmId);
  }
  const afterDemoteBindings = permissions.sagaGovernance.listBindings([CO_GM_A.actorId], pubA, 'secret');
  assert(
    afterDemoteBindings.ok && afterDemoteBindings.value.length === 0,
    'demoted co_gm loses gm_only binding access',
  );

  // Seed live session runtime membership for GM_A (can_write=1) and PLAYER_A (can_write=0)
  db.exec(`
    INSERT OR REPLACE INTO session_members (session_id, actor_user_id, can_write) VALUES
      ('${sessAId}', '${GM_A.actorId}', 1),
      ('${sessAId}', '${PLAYER_A.actorId}', 0);
  `);
  const canWriteOf = (uid) =>
    db
      .prepare('SELECT can_write FROM session_members WHERE session_id = ? AND actor_user_id = ?')
      .get(sessAId, uid)?.can_write;
  assert(canWriteOf(GM_A.actorId) === 1, 'GM_A starts with can_write=1');
  assert(canWriteOf(PLAYER_A.actorId) === 0, 'PLAYER_A starts with can_write=0');

  // Atomic GM handover from GM_A to PLAYER_A (GM_A becomes player)
  const handover = project.assignMemberRole({
    projectId: projA,
    actorIds: [GM_A.actorId],
    isHostOwner: false,
    targetUserId: PLAYER_A.actorId,
    nextRole: 'gm',
    demoteActorToRole: 'player',
  });
  assert(handover.ok, `handover: ${handover.ok ? '' : handover.error}`);
  assert(permissions.resolveProjectRole(PLAYER_A, { projectId: projA }) === 'gm', 'PLAYER_A is now gm');
  assert(permissions.resolveProjectRole(GM_A, { projectId: projA }) === 'player', 'GM_A is now player');
  assert(!permissions.authorize('session.gm', GM_A, { projectId: projA }).allow, 'former GM denied session.gm');
  assert(permissions.authorize('session.gm', PLAYER_A, { projectId: projA }).allow, 'new GM allowed session.gm');
  // Codex P1 regression: live session writer flags synchronized atomically
  assert(canWriteOf(GM_A.actorId) === 0, 'demoted GM_A loses session_members.can_write');
  assert(canWriteOf(PLAYER_A.actorId) === 1, 'promoted PLAYER_A gains session_members.can_write');

  // Codex P2 regression: linked remote account hands over GM row owned by its linked solo ID
  const REMOTE_HOST = 'remote-owner-id';
  const linkedHandover = project.assignMemberRole({
    projectId: projB,
    actorIds: [REMOTE_HOST, HOST.actorId],
    isHostOwner: false,
    targetUserId: CO_GM_A.actorId,
    nextRole: 'gm',
    demoteActorToRole: 'player',
  });
  assert(linkedHandover.ok, `linked handover: ${linkedHandover.ok ? '' : linkedHandover.error}`);
  assert(permissions.resolveProjectRole(CO_GM_A, { projectId: projB }) === 'gm', 'CO_GM_A is now gm on B');
  assert(permissions.resolveProjectRole(HOST, { projectId: projB }) === 'player', 'linked solo HOST demoted to player on B');
  assert(linkedHandover.value.changes.some((c) => c.userId === HOST.actorId && c.role === 'player'), 'changes includes linked solo row');

  // --- 5. Full HTTP server smoke: POST /api/v1/projects/:id/roles + GET /api/v1/library/projects ---
  const soloDir = join(work, 'http-solo');
  mkdirSync(soloDir);
  const port = 19400 + Math.floor(Math.random() * 200);
  const host = createHostMod.createHost({
    SAGATREE_DATA_DIR: soloDir,
    SAGATREE_PORT: String(port),
    SAGATREE_HOST: '127.0.0.1',
    SAGATREE_HOST_MODE: 'solo',
  });
  assert(!('error' in host), `createHost: ${JSON.stringify(host)}`);
  await host.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const createRes = await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Host-Not-GM Saga',
        gmAssignment: 'other',
        gmUserId: 'external-gm-1',
        creatorRole: 'player',
      }),
    });
    assert(createRes.status === 201, `POST /api/v1/projects status ${createRes.status}`);
    const createdJson = await createRes.json();
    const createdProjId = createdJson.project.id;

    const libRes = await fetch(`${baseUrl}/api/v1/library/projects`);
    assert(libRes.status === 200, `GET /api/v1/library/projects status ${libRes.status}`);
    const libJson = await libRes.json();
    const hostNotGm = libJson.projects.find((p) => p.id === createdProjId);
    assert(hostNotGm, 'created saga present in library/projects');
    assert(hostNotGm.selfRole === 'player', `expected selfRole=player got ${hostNotGm.selfRole}`);
    assert(hostNotGm.isHost === true, 'expected isHost=true');

    // Demoting the sole GM over HTTP returns 409 LAST_GM_REQUIRED
    const demoteRes = await fetch(`${baseUrl}/api/v1/projects/${createdProjId}/roles`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'external-gm-1', role: 'player' }),
    });
    assert(demoteRes.status === 409, `expected 409 LAST_GM_REQUIRED got ${demoteRes.status}`);
    const demoteJson = await demoteRes.json();
    assert(demoteJson.error === 'LAST_GM_REQUIRED', `error=${demoteJson.error}`);

    // Host owner without GM gets 403 on PATCH /api/v1/projects/:id
    const patchRes = await fetch(`${baseUrl}/api/v1/projects/${createdProjId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Should Fail' }),
    });
    assert(patchRes.status === 403, `expected 403 patch by host-player got ${patchRes.status}`);

    // Promoting self to co_gm over HTTP works (host owner manages roles)
    const soloActorId = hostNotGm.hostOwnerUserId;
    assert(typeof soloActorId === 'string' && soloActorId.length > 0, 'hostOwnerUserId present');
    const badRoleRes = await fetch(`${baseUrl}/api/v1/projects/${createdProjId}/roles`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: soloActorId, role: 'admin' }),
    });
    assert(badRoleRes.status === 422, `invalid role expected 422 got ${badRoleRes.status}`);

    const promoteRes = await fetch(`${baseUrl}/api/v1/projects/${createdProjId}/roles`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: soloActorId, role: 'co_gm' }),
    });
    assert(promoteRes.status === 200, `promote self to co_gm status ${promoteRes.status}`);

    const membersRes = await fetch(`${baseUrl}/api/v1/projects/${createdProjId}/members`);
    assert(membersRes.status === 200, 'members 200');
    const membersJson = await membersRes.json();
    const selfRow = membersJson.members.find((m) => m.userId === soloActorId);
    assert(selfRow?.role === 'co_gm', `expected member role co_gm got ${selfRow?.role}`);

    // HTTP session detail/list & spectator invite resolve/join round-trip
    const httpSessRes = await fetch(`${baseUrl}/api/v1/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: createdProjId, name: 'HTTP Role Test' }),
    });
    assert(httpSessRes.status === 201, `POST /api/v1/sessions status ${httpSessRes.status}`);
    const httpSessId = (await httpSessRes.json()).session.sessionId;

    const httpDetailRes = await fetch(`${baseUrl}/api/v1/sessions/${httpSessId}`);
    assert(httpDetailRes.status === 200, `GET /api/v1/sessions/:id status ${httpDetailRes.status}`);
    const httpDetail = (await httpDetailRes.json()).session;
    assert(httpDetail.selfRole === 'co_gm', `expected detail selfRole=co_gm got ${httpDetail.selfRole}`);
    assert(httpDetail.isProjectGm === true, 'expected detail isProjectGm=true');

    const httpInvRes = await fetch(`${baseUrl}/api/v1/sessions/${httpSessId}/invites`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'spectator' }),
    });
    assert(httpInvRes.status === 201, `POST invites status ${httpInvRes.status}`);
    const httpInv = (await httpInvRes.json()).invite;
    assert(httpInv.invited_role === 'spectator', `expected invited_role=spectator got ${httpInv.invited_role}`);

    const httpResolveRes = await fetch(`${baseUrl}/api/v1/sessions/invites/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: httpInv.token }),
    });
    assert(httpResolveRes.status === 200, `resolve status ${httpResolveRes.status}`);
    const httpResolved = (await httpResolveRes.json()).invite;
    assert(
      httpResolved.invited_role === 'spectator',
      `expected resolved invited_role=spectator got ${httpResolved.invited_role}`,
    );

    const httpJoinRes = await fetch(`${baseUrl}/api/v1/sessions/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inviteToken: httpInv.token, claimedRole: 'gm' }),
    });
    assert(httpJoinRes.status === 200, `invite join status ${httpJoinRes.status}`);
    const httpJoined = (await httpJoinRes.json()).session;
    assert(httpJoined.joinCode === null, 'invite-token join must not expose permanent joinCode');
    assert(httpJoined.selfRole === 'co_gm', `existing co_gm must not be downgraded, got ${httpJoined.selfRole}`);
  } finally {
    await host.stop();
  }

  assert(
    lobbyMod.decideLobbyEnterLive({
      role: 'viewer',
      sagaPublicId: 'SA-TEST1',
      sessionPublicId: 'SE-TEST1',
      characterPublicId: null,
    }).kind === 'viewer-live',
    'spectator lobby enter decision navigates to viewer-live',
  );

  // Codex round-4 regression: multi-GM & co_gm recap authorization uses active project_members
  db.prepare(`UPDATE project_members SET role = 'co_gm' WHERE project_id = ? AND user_id = ?`).run(projA, CO_GM_A.actorId);
  db.prepare(`UPDATE projects SET gm_user_id = ? WHERE id = ?`).run(GM_A.actorId, projA);
  db.prepare(`UPDATE play_sessions SET status = 'completed' WHERE session_id = ?`).run(sessAId);
  const recapStore = recapMod.createSessionRecapGenerateStore();
  recapMod.hydrateSessionRecapGenerateStoreFromDb(db, recapStore, sessAId);
  const recapProject = recapStore.projects.get(projA);
  assert(
    recapProject?.gm_member_ids?.includes(PLAYER_A.actorId) &&
      recapProject?.gm_member_ids?.includes(CO_GM_A.actorId) &&
      !recapProject?.gm_member_ids?.includes(GM_A.actorId),
    `hydrated recap project includes active gm/co_gm only, got ${JSON.stringify(recapProject?.gm_member_ids)}`,
  );
  const recapDeps = {
    store: recapStore,
    resolveProvider: async () => ({
      baseUrl: 'http://127.0.0.1:1',
      apiKey: 'test-key',
      model: 'test-model',
    }),
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Kurze Zusammenfassung.' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
  };
  const recapByActiveGm = await recapMod.generateSessionRecap(
    recapDeps,
    { userId: PLAYER_A.actorId, actorIds: [PLAYER_A.actorId], body: { sessionId: sessAId } },
  );
  assert(
    recapByActiveGm.httpStatus !== 401 && recapByActiveGm.httpStatus !== 403 && recapByActiveGm.reason !== 'forbidden-not-gm',
    `active gm must pass auth on recap: ${JSON.stringify(recapByActiveGm)}`,
  );
  const recapByCogm = await recapMod.generateSessionRecap(
    recapDeps,
    { userId: CO_GM_A.actorId, actorIds: [CO_GM_A.actorId], body: { sessionId: sessAId } },
  );
  assert(
    recapByCogm.httpStatus !== 401 && recapByCogm.httpStatus !== 403 && recapByCogm.reason !== 'forbidden-not-gm',
    `co_gm must pass auth on recap: ${JSON.stringify(recapByCogm)}`,
  );
  assert(recapStore.upsertCount === 2, `both authorized GMs reached upsert, got ${recapStore.upsertCount}`);
  const recapByStaleGm = await recapMod.generateSessionRecap(
    recapDeps,
    { userId: GM_A.actorId, actorIds: [GM_A.actorId], body: { sessionId: sessAId } },
  );
  assert(
    recapByStaleGm.httpStatus === 403 && recapByStaleGm.reason === 'forbidden-not-gm',
    `demoted former gm (stale gm_user_id) must get 403 on recap: ${JSON.stringify(recapByStaleGm)}`,
  );
  db.prepare(`UPDATE play_sessions SET status = 'waiting' WHERE session_id = ?`).run(sessAId);

  // Codex round-6 regression: duplicate_saga_playthrough allows active co_gm and denies demoted former gm
  const dupUseCase = dupMod.duplicateSagaPlaythroughUseCase({
    saga: {
      lookupPublishedVersionForProvision: () => ({
        ok: true,
        value: { adventureRuntime: { step: 'intro' } },
      }),
    },
    project,
    world: {
      createOwnedWorld: (actor, title) => {
        const id = `w-dup-${actor.actorId}-${Math.random().toString(36).slice(2, 6)}`;
        db.prepare(`INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, '2026-10-01T00:00:00.000Z')`).run(id, actor.actorId, title);
        return { ok: true, value: { id } };
      },
    },
  });
  const dupNative = saga.seedNativeForTests({
    slug: 'grp01.dup.test',
    title: 'Dup Test Saga',
    synopsis: 'Test',
    payload: {
      title: 'Dup Test Saga',
      blurb: '',
      synopsis: 'Test',
      knowledgeFacts: [],
      locations: [],
      pregens: [],
      packageId: null,
      initialAdventure: { step: 'intro' },
    },
  });
  db.prepare(`UPDATE project_members SET role = 'co_gm' WHERE project_id = ? AND user_id = ?`).run(projA, CO_GM_A.actorId);
  db.prepare(`UPDATE projects SET saga_id = ?, saga_version_id = ? WHERE id = ?`).run(dupNative.sagaId, dupNative.versionId, projA);
  const dupDeny = dupUseCase(GM_A, projA, 'fresh');
  assert(!dupDeny.ok && dupDeny.error === '42501', `demoted former gm denied duplicate: ${JSON.stringify(dupDeny)}`);
  const dupAllow = dupUseCase(CO_GM_A, projA, 'fresh');
  assert(dupAllow.ok, `active co_gm allowed duplicate: ${JSON.stringify(dupAllow)}`);

  // Codex round-6 regression (P1): departing co_gm has session_members revoked atomically
  db.prepare(`INSERT OR REPLACE INTO session_members (session_id, actor_user_id, can_write) VALUES (?, ?, 1)`).run(sessAId, CO_GM_A.actorId);
  const departCogm = project.leaveMembership({ actorId: CO_GM_A.actorId, projectId: projA });
  assert(departCogm.ok, `depart co_gm ok: ${departCogm.ok ? '' : departCogm.error}`);
  const departedSm = db
    .prepare('SELECT 1 AS ok FROM session_members WHERE session_id = ? AND actor_user_id = ?')
    .get(sessAId, CO_GM_A.actorId);
  assert(!departedSm, 'departing co_gm loses session_members row immediately');

  // Codex round-7 regression (P2): already-joined spectator opening a default player invite routes to viewer-live
  assert(
    session.access.joinSessionByCode({ kind: 'solo-local', actorId: 'prod-watcher' }, '', null, {
      inviteToken: prodSpecInv.value.token,
    }).ok,
    're-join prod-watcher as spectator for player-invite rejoin check',
  );
  const playerInvForSpec = session.access.createSessionInvite(PLAYER_A, sessAId, { role: 'player' });
  assert(playerInvForSpec.ok, `active GM creates default player invite: ${playerInvForSpec.ok ? '' : playerInvForSpec.error}`);
  const specResolvePlayerInv = session.access.resolveSessionInvite(
    { kind: 'solo-local', actorId: 'prod-watcher' },
    playerInvForSpec.value.token,
  );
  assert(
    specResolvePlayerInv.ok &&
      specResolvePlayerInv.already_member === true &&
      specResolvePlayerInv.self_role === 'spectator' &&
      specResolvePlayerInv.invited_role === 'player',
    `spectator resolving player invite reports self_role=spectator, got ${JSON.stringify(specResolvePlayerInv)}`,
  );
  const mappedSpecResolve = inviteDomainMod.mapInviteResolvePayload(specResolvePlayerInv);
  assert(mappedSpecResolve.ok, 'mapInviteResolvePayload ok');
  const specRejoinNav = inviteDomainMod.decideInvitePostResolveNavigation(mappedSpecResolve);
  assert(
    specRejoinNav.kind === 'live' && specRejoinNav.liveView === 'viewer',
    `existing spectator opening player invite routes to viewer-live, got ${JSON.stringify(specRejoinNav)}`,
  );

  // Codex round-7 regression (P1): linked solo+remote writer sync + runtime defense-in-depth
  db.exec(`
    INSERT OR REPLACE INTO session_members (session_id, actor_user_id, can_write) VALUES
      ('${sessAId}', 'linked-solo-gm', 1),
      ('${sessAId}', 'linked-remote-gm', 1);
  `);
  const linkDir = join(work, 'link-sync');
  mkdirSync(linkDir);
  const linkRes = accountLinkMod.linkSoloAccount({
    dataDir: linkDir,
    expectedHostSoloActorId: 'solo-11111111-1111-1111-1111-111111111111',
    claimedSoloActorId: 'solo-11111111-1111-1111-1111-111111111111',
    remoteAccountId: 'linked-remote-gm',
    confirm: true,
  });
  assert(linkRes.ok, `linkSoloAccount ok: ${JSON.stringify(linkRes)}`);
  const syncClosure = accountLinkMod.loadLinkedActorIdsForSync(
    linkDir,
    'solo-11111111-1111-1111-1111-111111111111',
  );
  assert(syncClosure.includes('linked-remote-gm'), 'loadLinkedActorIdsForSync returns linked remote id');
  const revClosure = accountLinkMod.loadLinkedActorIdsForSync(linkDir, 'linked-remote-gm');
  assert(
    revClosure.includes('solo-11111111-1111-1111-1111-111111111111'),
    'loadLinkedActorIdsForSync returns linked solo id',
  );
  sessionMod.syncProjectMemberSessionWriteAccess(db, projA, ['linked-solo-gm', 'linked-remote-gm'], false);
  const remoteCw = db
    .prepare('SELECT can_write FROM session_members WHERE session_id = ? AND actor_user_id = ?')
    .get(sessAId, 'linked-remote-gm')?.can_write;
  assert(remoteCw === 0, 'syncProjectMemberSessionWriteAccess clears linked remote can_write');
  // Defense-in-depth: even if stale remote row has can_write=1, demoted solo player in project_members is denied write
  db.prepare('UPDATE session_members SET can_write = 1 WHERE session_id = ? AND actor_user_id = ?').run(sessAId, 'linked-remote-gm');
  db.prepare(`INSERT OR REPLACE INTO project_members (project_id, user_id, role, active, joined_at, id, character_id) VALUES (?, 'linked-solo-gm', 'player', 1, '2026-10-01T00:00:00.000Z', 'm-linked-solo-demoted', NULL)`).run(projA);
  const runtimeMod = await import(pathToFileURL(join(root, 'server/src/modules/session/internal/session-runtime-store.ts')).href);
  const rtStore = runtimeMod.createSessionRuntimeStore(db);
  const resolvedLinked = rtStore.resolveMembership('linked-remote-gm', sessAId, ['linked-remote-gm', 'linked-solo-gm']);
  assert(
    resolvedLinked.ok && resolvedLinked.canWrite === false,
    `demoted linked solo GM denied canWrite even with stale remote row: ${JSON.stringify(resolvedLinked)}`,
  );

  // Clean up prod-watcher before leaving
  session.access.leavePlaySession({ kind: 'solo-local', actorId: 'prod-watcher' }, sessAId);

  db.close();
  console.log('PASS: grp-01 saga roles & Host ≠ GM matrix');
} finally {
  rmSync(work, { recursive: true, force: true });
}
