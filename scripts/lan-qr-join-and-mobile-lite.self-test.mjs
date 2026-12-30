/**
 * Self-test for Issue #1552:
 *  - RFC-1918 private LAN IPv4 filtering & priority
 *  - Real SQLite + Hono `createHostApi` LAN-QR endpoints (401/403/404/local-only/open/join/close/revoked/expired/429)
 *  - Pure ISO/IEC 18004 Byte-mode QR encoder (versions 1–6, finder/timing/dark module, determinism)
 *  - Mobile `lite` graphics quality profile defaults, auto-detection & manual override
 *
 * Run with: node --experimental-strip-types scripts/lan-qr-join-and-mobile-lite.self-test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { openHostDatabase } from '../server/src/persistence/open-database.ts';
import { runMigrations } from '../server/src/persistence/migration-runner.ts';
import { createHostApi } from '../server/src/api/create-app.ts';
import { createHealthUseCase } from '../server/src/application/health/index.ts';
import { createTransportUseCase } from '../server/src/application/transport/index.ts';
import { createIdentityPorts } from '../server/src/modules/identity/index.ts';
import { createPermissionsPorts } from '../server/src/modules/permissions/index.ts';
import { createProjectPorts } from '../server/src/modules/project/index.ts';
import { createSessionPorts } from '../server/src/modules/session/index.ts';
import { createSessionInfraPorts } from '../server/src/modules/session/session-infra-ports.ts';
import {
  createLanAccessPorts,
  createOpsPorts,
  formatLanJoinCode,
  isPrivateRfc1918Ipv4,
  normalizeLanJoinCode,
  selectPrivateLanIpv4Addresses,
} from '../server/src/modules/ops/index.ts';
import { encodeQrMatrix } from '../src/shared/ui/qr-encoder.ts';
import {
  SOLAVIS_QUALITY_PROFILES,
  isMobileOrLowMemoryDevice,
  resolveSolavisQualityTier,
} from '../src/infrastructure/solavis-engine/quality.ts';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS_DIR = join(REPO_ROOT, 'server/migrations');

function testLanIpFilterAndPriority() {
  // Strictly RFC-1918 private IPv4
  assert.equal(isPrivateRfc1918Ipv4('192.168.1.42'), true);
  assert.equal(isPrivateRfc1918Ipv4('10.0.0.5'), true);
  assert.equal(isPrivateRfc1918Ipv4('172.16.0.1'), true);
  assert.equal(isPrivateRfc1918Ipv4('172.31.255.254'), true);

  // Reject loopback, unspecified, link-local, outside-172.16/12, public, IPv6, invalid
  for (const bad of [
    '127.0.0.1',
    '0.0.0.0',
    '169.254.10.20',
    '172.15.255.255',
    '172.32.0.1',
    '8.8.8.8',
    '198.51.100.1',
    '::1',
    'fe80::1',
    '999.0.0.1',
    'not-an-ip',
  ]) {
    assert.equal(isPrivateRfc1918Ipv4(bad), false, `expected ${bad} to be rejected`);
  }

  const ranked = selectPrivateLanIpv4Addresses({
    lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
    docker0: [{ address: '172.17.0.1', netmask: '255.255.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '172.17.0.1/16' }],
    utun0: [{ address: '192.168.99.1', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.99.1/24' }],
    en1: [{ address: '10.20.30.40', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '10.20.30.40/8' }],
    en0: [
      { address: '192.168.178.25', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.178.25/24' },
      { address: '169.254.1.2', netmask: '255.255.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '169.254.1.2/16' },
      { address: '203.0.113.55', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '203.0.113.55/24' },
      { address: 'fe80::1234', netmask: 'ffff::', family: 'IPv6', mac: '00:00:00:00:00:00', internal: false, cidr: 'fe80::1234/64', scopeid: 1 },
    ],
    en2: [{ address: '172.20.10.2', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '172.20.10.2/24' }],
  });

  assert.deepEqual(
    ranked.map((r) => [r.address, r.virtual]),
    [
      ['192.168.178.25', false],
      ['10.20.30.40', false],
      ['172.20.10.2', false],
      ['192.168.99.1', true],
      ['172.17.0.1', true],
    ],
  );

  assert.equal(normalizeLanJoinCode(' ab12-cd34 '), 'AB12CD34');
  assert.equal(formatLanJoinCode('ab12cd34'), 'AB12-CD34');
  console.log('✓ LAN IP RFC-1918 filter, priority & code formatting');
}

function testQrEncoder() {
  const samples = [
    'http://192.168.1.5:3004/join/AB12CD34', // short (<= V3)
    'http://192.168.178.120:3004/join/WXYZ9876', // medium
    'http://192.168.178.120:3004/join/WXYZ9876?campaign=dornhain-lantern&seat=player-2', // longer (<= V6)
    'http://192.168.178.120:3004/join/ABCDEFGH?' + 'x=1&'.repeat(12) + 'end=true', // V6 near cap
  ];

  const seenVersions = new Set();
  for (const value of samples) {
    const m1 = encodeQrMatrix(value);
    const m2 = encodeQrMatrix(value);
    assert.deepEqual(m1, m2, 'QR encoder must be deterministic');
    assert.ok(m1.version >= 1 && m1.version <= 6, `version out of range: ${m1.version}`);
    assert.equal(m1.size, 17 + m1.version * 4);
    assert.equal(m1.modules.length, m1.size);
    seenVersions.add(m1.version);

    // Check 7x7 finder corners (outer ring dark, center 3x3 dark)
    for (const [ox, oy] of [
      [0, 0],
      [m1.size - 7, 0],
      [0, m1.size - 7],
    ]) {
      for (let i = 0; i < 7; i += 1) {
        assert.equal(m1.modules[oy][ox + i], true);
        assert.equal(m1.modules[oy + 6][ox + i], true);
        assert.equal(m1.modules[oy + i][ox], true);
        assert.equal(m1.modules[oy + i][ox + 6], true);
      }
      assert.equal(m1.modules[oy + 3][ox + 3], true);
    }

    // Check timing pattern alternating on row 6 and col 6
    for (let i = 8; i < m1.size - 8; i += 1) {
      const expected = i % 2 === 0;
      assert.equal(m1.modules[6][i], expected, `horizontal timing mismatch at ${i} (V${m1.version})`);
      assert.equal(m1.modules[i][6], expected, `vertical timing mismatch at ${i} (V${m1.version})`);
    }

    // Check ISO/IEC 18004 dark module at (4*version + 9, 8)
    assert.equal(m1.modules[4 * m1.version + 9][8], true);
  }
  assert.ok(seenVersions.size >= 3, `expected multiple QR versions, got ${[...seenVersions]}`);
  console.log(`✓ Pure QR encoder deterministic across versions ${[...seenVersions].sort().join(', ')}`);
}

function testMobileLiteProfile() {
  const lite = SOLAVIS_QUALITY_PROFILES.lite;
  assert.ok(lite.maxPixelRatio <= 1.25);
  assert.equal(lite.antialias, false);
  assert.equal(lite.enablePostFx, false);
  assert.equal(lite.enableNearGtao, false);
  assert.equal(lite.enableShadowCascades, false);
  assert.ok(lite.maxTextureSize <= 1024);
  assert.ok(lite.vramBudgetMb <= 250);

  // Mobile / low-memory detection
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 390, coarsePointer: true }), true);
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 390, maxTouchPoints: 5 }), true);
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 1440, deviceMemoryGb: 4 }), true);
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 1024, hardwareConcurrency: 4 }), true);
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 1440, saveData: true }), true);
  assert.equal(isMobileOrLowMemoryDevice({ viewportWidth: 1440, coarsePointer: false, deviceMemoryGb: 16, hardwareConcurrency: 8 }), false);

  // Tier resolution & compatibility
  assert.equal(resolveSolavisQualityTier({ requested: 'high', mobileDevice: { viewportWidth: 390, coarsePointer: true } }), 'lite');
  assert.equal(resolveSolavisQualityTier({ requested: 'high', userOverride: 'balanced', mobileDevice: { viewportWidth: 390, coarsePointer: true } }), 'balanced');
  assert.equal(resolveSolavisQualityTier({ requested: 'high', userOverride: 'high', mobileDevice: { viewportWidth: 390, coarsePointer: true } }), 'high');
  assert.equal(resolveSolavisQualityTier({ requested: 'high', isSoftwareWebGl: true, userOverride: 'high' }), 'lite');
  // Preserve existing solavis-01-engine.self-test.mjs expectation!
  assert.equal(resolveSolavisQualityTier({ requested: 'high', maxTouchPoints: 5 }), 'balanced');
  assert.equal(resolveSolavisQualityTier({ requested: 'high', prefersReducedMotion: true }), 'balanced');
  assert.equal(resolveSolavisQualityTier({ requested: 'high', mobileDevice: { viewportWidth: 1440, deviceMemoryGb: 16, hardwareConcurrency: 8 } }), 'high');
  console.log('✓ Mobile lite quality profile, auto-detection & override');
}

async function testHostLanJoinRoutes() {
  const dir = mkdtempSync(join(tmpdir(), 'lan-join-test-'));
  const dataDir = join(dir, 'data');
  mkdirSync(dataDir);
  const opened = openHostDatabase(join(dataDir, 'host.sqlite'));
  runMigrations({ db: opened.db, dataDir, migrationsDir: MIGRATIONS_DIR });

  try {
    let nowMs = 1_750_000_000_000;
    const gmActor = { kind: 'remote-account', actorId: 'gm-user-1', sessionId: 'sess-gm', email: 'gm@test.local', linkedSoloActorIds: [] };
    const playerActor = { kind: 'remote-account', actorId: 'player-user-2', sessionId: 'sess-p2', email: 'p2@test.local', linkedSoloActorIds: [] };
    let currentActor = null;

    const project = createProjectPorts(opened.db);
    const permissions = createPermissionsPorts(
      opened.db,
      { actorHasAccessToSaga: project.actorHasAccessToSaga },
      project,
    );
    const sessionPorts = createSessionPorts({ db: opened.db, project });
    const sessionInfra = createSessionInfraPorts(sessionPorts, { permissions });

    // Seed world + project owned by gmActor
    const nowIso = new Date(nowMs).toISOString();
    opened.db
      .prepare('INSERT INTO worlds (id, owner_user_id, title, created_at) VALUES (?, ?, ?, ?)')
      .run('world-lan-1', gmActor.actorId, 'Testwelt', nowIso);
    opened.db
      .prepare('INSERT INTO projects (id, world_id, gm_user_id, title, created_at) VALUES (?, ?, ?, ?, ?)')
      .run('proj-lan-1', 'world-lan-1', gmActor.actorId, 'Testsaga', nowIso);
    opened.db
      .prepare('INSERT INTO project_members (project_id, user_id, role, active, joined_at) VALUES (?, ?, ?, 1, ?)')
      .run('proj-lan-1', gmActor.actorId, 'gm', nowIso);

    const created = sessionInfra.createPlaySession(gmActor, 'proj-lan-1', 'WLAN Tisch', null);
    assert.equal(created.ok, true, `createPlaySession failed: ${JSON.stringify(created)}`);
    const sessionId = created.value.sessionId;

    const lanAccess = createLanAccessPorts({
      defaultPort: 3004,
      now: () => nowMs,
      getNetworkInterfaces: () => ({
        en0: [{ address: '192.168.178.42', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.178.42/24' }],
        lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
      }),
    });

    const ops = {
      ...createOpsPorts({ isReady: () => true, acceptMutations: () => true, defaultPort: 3004 }),
      lanAccess,
    };

    const truthyStub = () => new Proxy({}, { get: () => () => ({ ok: false, error: 'stub-denied' }) });
    const app = createHostApi({
      health: createHealthUseCase({ readiness: () => ({ ready: true, checks: {} }) }),
      ops,
      permissions,
      identity: {
        ...createIdentityPorts('solo-1', { auth: null, origin: null, trustedOrigins: [] }, dataDir),
        resolveRemoteSession: async () =>
          currentActor
            ? { ok: true, actor: currentActor }
            : { ok: false, code: 'UNAUTHENTICATED' },
      },
      transport: createTransportUseCase({}),
      hostMode: 'remote',
      recordPing: () => ({ ok: true }),
      tryAuthorizedProjectTouch: () => ({ ok: false, status: 403, error: 'FORBIDDEN' }),
      tryAuthorizedWorldTouch: () => ({ ok: false, status: 403, error: 'FORBIDDEN' }),
      realtime: truthyStub(),
      runtimeStream: truthyStub(),
      lobbyReady: truthyStub(),
      aiCredentials: truthyStub(),
      aiOllama: truthyStub(),
      characterLore: truthyStub(),
      aibertoAsk: truthyStub(),
      aibertoTools: truthyStub(),
      mcp: { isEnabled: () => true, authenticateBearer: () => null },
      lookReferenceAnalysis: truthyStub(),
      characterAvatarMeshy: truthyStub(),
      sessionRecapGenerate: truthyStub(),
      sessionMediaToken: truthyStub(),
      itemThumbnail: { publicActivationAuthorized: true },
      itemModel3d: { publicActivationAuthorized: true },
      character: truthyStub(),
      world: truthyStub(),
      npcCreature: truthyStub(),
      look: truthyStub(),
      inventory: truthyStub(),
      project,
      sessionInfra,
      projectInfra: truthyStub(),
      sagaInfra: truthyStub(),
      assets: truthyStub(),
      marketplace: truthyStub(),
      rulesets: truthyStub(),
      userProfile: truthyStub(),
      lorekeeper: truthyStub(),
    });

    const jsonPost = (path, body = {}) =>
      app.request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3004' },
        body: JSON.stringify(body),
      });

    // 1. Unauthenticated -> 401
    currentActor = null;
    assert.equal((await app.request(`/api/v1/ops/lan-join/${sessionId}`)).status, 401);
    assert.equal((await jsonPost(`/api/v1/ops/lan-join/${sessionId}/open`)).status, 401);
    assert.equal((await jsonPost(`/api/v1/ops/lan-join/${sessionId}/close`)).status, 401);

    // 2. Non-GM / outsider with spoofed role claims -> 403
    currentActor = playerActor;
    assert.equal((await app.request(`/api/v1/ops/lan-join/${sessionId}`)).status, 403);
    assert.equal(
      (
        await jsonPost(`/api/v1/ops/lan-join/${sessionId}/open`, {
          role: 'gm',
          claimedRole: 'gm',
          claimedOwnerUserId: gmActor.actorId,
        })
      ).status,
      403,
    );
    assert.equal((await jsonPost(`/api/v1/ops/lan-join/${sessionId}/close`)).status, 403);

    // 3. Missing session -> 404
    currentActor = gmActor;
    assert.equal((await app.request('/api/v1/ops/lan-join/00000000-0000-4000-8000-000000000099')).status, 404);

    // 3b. MIG-015 negative check: linked solo actors must NOT mint GM seats on LAN join routes
    const linkedActor = {
      kind: 'remote-account',
      actorId: 'gm-remote-account-9',
      sessionId: 'sess-gm-linked',
      email: 'gm-linked@test.local',
      linkedSoloActorIds: [gmActor.actorId],
    };
    currentActor = linkedActor;
    assert.equal((await app.request(`/api/v1/ops/lan-join/${sessionId}`)).status, 403);
    assert.equal((await jsonPost(`/api/v1/ops/lan-join/${sessionId}/open`, { ttlMinutes: 15 })).status, 403);
    currentActor = gmActor;

    // 4. Default state is local-only
    const initialRes = await app.request(`/api/v1/ops/lan-join/${sessionId}?port=3004`);
    assert.equal(initialRes.status, 200);
    const initial = await initialRes.json();
    assert.equal(initial.status, 'local-only');
    assert.equal(initial.joinCode, null);
    assert.equal(initial.joinUrl, null);
    assert.equal(initial.lanIp, '192.168.178.42');

    // 5. Reject non-RFC1918 preferredIp
    assert.equal((await jsonPost(`/api/v1/ops/lan-join/${sessionId}/open`, { preferredIp: '8.8.8.8' })).status, 422);

    // 6. GM opens LAN join -> lan-open with 8-char formatted code
    const openRes = await jsonPost(`/api/v1/ops/lan-join/${sessionId}/open`, { ttlMinutes: 15, frontendPort: 3004 });
    assert.equal(openRes.status, 200);
    const openedJson = await openRes.json();
    assert.equal(openedJson.status, 'lan-open');
    assert.match(openedJson.joinCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const rawCode = openedJson.joinCode.replace('-', '');
    assert.equal(openedJson.joinUrl, `http://192.168.178.42:3004/join/${rawCode}`);
    assert.ok(openedJson.expiresAt);

    // 7. Player joins via LAN code (strictly player role, NOT GM)
    currentActor = playerActor;
    const joinRes = await jsonPost('/api/v1/sessions/join', { code: openedJson.joinCode, role: 'gm' });
    assert.equal(joinRes.status, 200, `player join failed: ${await joinRes.clone().text()}`);
    const joined = await joinRes.json();
    assert.equal(joined.session.sessionId, sessionId);
    const memberRow = opened.db
      .prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?')
      .get('proj-lan-1', playerActor.actorId);
    assert.notEqual(memberRow?.role, 'gm', 'player must never gain GM role via LAN join');

    // 8. GM closes LAN join -> subsequent join returns 410 LAN_JOIN_REVOKED
    currentActor = gmActor;
    const closeRes = await jsonPost(`/api/v1/ops/lan-join/${sessionId}/close`, { frontendPort: 3004 });
    assert.equal(closeRes.status, 200);
    const closedJson = await closeRes.json();
    assert.equal(closedJson.status, 'local-only');
    assert.equal(closedJson.joinCode, null);

    currentActor = playerActor;
    const revokedRes = await jsonPost('/api/v1/sessions/join', { code: openedJson.joinCode });
    assert.equal(revokedRes.status, 410);
    assert.equal((await revokedRes.json()).error, 'LAN_JOIN_REVOKED');

    // 9. Expired LAN join -> 410 LAN_JOIN_EXPIRED + status auto-resets to local-only
    currentActor = gmActor;
    const open2 = await (await jsonPost(`/api/v1/ops/lan-join/${sessionId}/open`, { ttlMinutes: 5 })).json();
    nowMs += 6 * 60_000;
    const statusAfterExpiry = await (await app.request(`/api/v1/ops/lan-join/${sessionId}`)).json();
    assert.equal(statusAfterExpiry.status, 'local-only');

    currentActor = playerActor;
    const expiredRes = await jsonPost('/api/v1/sessions/join', { code: open2.joinCode });
    assert.equal(expiredRes.status, 410);
    assert.equal((await expiredRes.json()).error, 'LAN_JOIN_EXPIRED');

    // 10. Rate limit triggers 429 after 20 mutations/min on GM
    currentActor = gmActor;
    let saw429 = false;
    for (let i = 0; i < 22; i += 1) {
      const r = await jsonPost(`/api/v1/ops/lan-join/${sessionId}/close`);
      if (r.status === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true, 'expected 429 rate limit after 20 mutations/min');

    console.log('✓ Host LAN-join routes (401/403/404/open/join/close/revoked/expired/429)');
  } finally {
    opened.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

testLanIpFilterAndPriority();
testQrEncoder();
testMobileLiteProfile();
await testHostLanJoinRoutes();
console.log('lan-qr-join-and-mobile-lite self-test passed.');
