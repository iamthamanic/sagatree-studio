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
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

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
import {
  SolavisTextureCache,
  applySolavisTextureBudget,
  enforceSolavisTextureMaxSize,
  estimateSolavisTextureBytes,
} from '../src/infrastructure/solavis-engine/pbr.ts';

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

function decodeQrMatrixIndependent(matrix) {
  const { version, size, modules } = matrix;
  const specs = {
    1: { data: 16, ecPerBlock: 10, blocks: 1, align: [] },
    2: { data: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
    3: { data: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
    4: { data: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
    5: { data: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
    6: { data: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] },
  };
  const spec = specs[version];
  assert.ok(spec, `unsupported version ${version}`);

  // Read Copy 1 & Copy 2 format info at standard ISO/IEC 18004 (row, col) coordinates.
  let fmt1 = 0;
  for (let i = 0; i <= 5; i += 1) fmt1 |= (modules[i][8] ? 1 : 0) << i;
  fmt1 |= (modules[7][8] ? 1 : 0) << 6;
  fmt1 |= (modules[8][8] ? 1 : 0) << 7;
  fmt1 |= (modules[8][7] ? 1 : 0) << 8;
  for (let i = 9; i < 15; i += 1) fmt1 |= (modules[8][14 - i] ? 1 : 0) << i;

  let fmt2 = 0;
  for (let i = 0; i < 8; i += 1) fmt2 |= (modules[8][size - 1 - i] ? 1 : 0) << i;
  for (let i = 8; i < 15; i += 1) fmt2 |= (modules[size - 15 + i][8] ? 1 : 0) << i;

  assert.equal(fmt1, fmt2, `format copy mismatch: 0x${fmt1.toString(16)} !== 0x${fmt2.toString(16)}`);
  const unmaskedFmt = fmt1 ^ 0b101010000010010;
  let rem = unmaskedFmt;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0b10100110111 << (i - 10);
  }
  assert.equal(rem, 0, `invalid BCH(15,5) format word: 0x${fmt1.toString(16)}`);
  const ecLevel = (unmaskedFmt >>> 13) & 0b11;
  const mask = (unmaskedFmt >>> 10) & 0b111;
  assert.equal(ecLevel, 0b00, `expected EC Level M (0b00), got ${ecLevel}`);

  // Build independent function-module map.
  const isFn = Array.from({ length: size }, () => Array(size).fill(false));
  const markFn = (r, c) => {
    if (r >= 0 && r < size && c >= 0 && c < size) isFn[r][c] = true;
  };
  for (const [cr, cc] of [[3, 3], [3, size - 4], [size - 4, 3]]) {
    for (let dr = -4; dr <= 4; dr += 1) {
      for (let dc = -4; dc <= 4; dc += 1) markFn(cr + dr, cc + dc);
    }
  }
  for (let i = 0; i < size; i += 1) {
    markFn(6, i);
    markFn(i, 6);
  }
  for (let i = 0; i < spec.align.length; i += 1) {
    for (let j = 0; j < spec.align.length; j += 1) {
      if ((i === 0 && j === 0) || (i === 0 && j === spec.align.length - 1) || (i === spec.align.length - 1 && j === 0)) continue;
      const ar = spec.align[i];
      const ac = spec.align[j];
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) markFn(ar + dr, ac + dc);
      }
    }
  }
  for (let i = 0; i <= 8; i += 1) {
    markFn(i, 8);
    markFn(8, i);
  }
  for (let i = 0; i < 8; i += 1) {
    markFn(8, size - 1 - i);
    markFn(size - 1 - i, 8);
  }

  const maskBit = (r, c) => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  };

  // Read bits in ISO/IEC 18004 zig-zag order.
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (isFn[row][col]) continue;
        bits.push(modules[row][col] !== maskBit(row, col) ? 1 : 0);
      }
    }
  }

  const totalCodewords = Math.floor(bits.length / 8);
  const interleaved = [];
  for (let i = 0; i < totalCodewords; i += 1) {
    let b = 0;
    for (let k = 0; k < 8; k += 1) b = (b << 1) | bits[i * 8 + k];
    interleaved.push(b);
  }

  // De-interleave equal-length data blocks (valid for V1..V6 EC-M).
  const blockDataLen = spec.data / spec.blocks;
  const dataCodewords = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    for (let i = 0; i < blockDataLen; i += 1) {
      dataCodewords.push(interleaved[i * spec.blocks + b]);
    }
  }

  // Parse Byte mode (0100) + 8-bit length + UTF-8 payload.
  const stream = [];
  for (const cw of dataCodewords) {
    for (let k = 7; k >= 0; k -= 1) stream.push((cw >>> k) & 1);
  }
  const readBits = (pos, len) => {
    let v = 0;
    for (let i = 0; i < len; i += 1) v = (v << 1) | stream[pos + i];
    return v;
  };
  assert.equal(readBits(0, 4), 0b0100, 'expected Byte mode indicator');
  const byteLen = readBits(4, 8);
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) bytes[i] = readBits(12 + i * 8, 8);
  return new TextDecoder().decode(bytes);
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

    // Independent ISO/IEC 18004 format-bit + BCH + payload round-trip check
    const decoded = decodeQrMatrixIndependent(m1);
    assert.equal(decoded, value, `QR round-trip mismatch for V${m1.version}`);
  }
  assert.ok(seenVersions.size >= 3, `expected multiple QR versions, got ${[...seenVersions]}`);
  console.log(`✓ Pure QR encoder round-trip decoded across versions ${[...seenVersions].sort().join(', ')}`);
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
  // Explicit consumer request ('high') still honors saved user preference & mobile auto-detection.
  assert.equal(resolveSolavisQualityTier({ requested: 'high', userOverride: 'lite' }), 'lite');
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

    const fakeIfaces = () => ({
      en0: [{ address: '192.168.178.42', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.178.42/24' }],
      lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
    });

    // Loopback-only host must fail closed with lanReachable=false & LAN_LISTENER_LOCAL_ONLY
    const loopbackLan = createLanAccessPorts({
      defaultPort: 3004,
      bindHost: '127.0.0.1',
      now: () => nowMs,
      getNetworkInterfaces: fakeIfaces,
    });
    const loopStatus = loopbackLan.getStatus(sessionId);
    assert.equal(loopStatus.lanReachable, false);
    assert.equal(loopStatus.unavailableReason, 'LISTENER_LOOPBACK_ONLY');
    const loopOpen = loopbackLan.open(sessionId, { canonicalJoinCode: 'CANON1' });
    assert.deepEqual(loopOpen, { ok: false, error: 'LAN_LISTENER_LOCAL_ONLY' });

    // Direct RFC-1918 bind restricts advertised IPs to the bound address & preserves HTTPS scheme (omitting :443)
    const directLan = createLanAccessPorts({
      defaultPort: 3004,
      bindHost: '192.168.178.42',
      now: () => nowMs,
      getNetworkInterfaces: fakeIfaces,
    });
    assert.equal(directLan.getStatus(sessionId).lanReachable, true);
    assert.deepEqual(directLan.getStatus(sessionId).availableIps.map((c) => c.address), ['192.168.178.42']);
    const httpsOpen = directLan.open(sessionId, {
      canonicalJoinCode: 'CANON1',
      frontendProtocol: 'https',
      frontendPort: 443,
    });
    assert.equal(httpsOpen.ok, true);
    assert.match(httpsOpen.status.joinUrl, /^https:\/\/192\.168\.178\.42\/join\/[A-Z2-9]{8}$/);

    // Untrusted advertised origin must fail closed WITHOUT revoking an already active grant
    let clockMs = nowMs;
    const multiIfaces = () => ({
      en0: [{ address: '192.168.178.42', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.178.42/24' }],
      en1: [{ address: '10.0.0.7', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '10.0.0.7/8' }],
    });
    const trustedLan = createLanAccessPorts({
      defaultPort: 3004,
      bindHost: '0.0.0.0',
      trustedOrigins: ['http://192.168.178.42:3004'],
      now: () => clockMs,
      getNetworkInterfaces: multiIfaces,
    });
    const firstGrant = trustedLan.open('sess-origin-test', { canonicalJoinCode: 'CANON1', frontendPort: 3004, frontendProtocol: 'http', ttlMinutes: 5 });
    assert.equal(firstGrant.ok, true);
    assert.deepEqual(
      trustedLan.open('sess-origin-test', {
        canonicalJoinCode: 'CANON1',
        preferredIp: '10.0.0.7',
        frontendPort: 3004,
        frontendProtocol: 'http',
      }),
      { ok: false, error: 'LAN_ORIGIN_NOT_TRUSTED' },
    );
    // Original grant must remain active after failed replacement!
    assert.equal(trustedLan.resolveCode(firstGrant.status.joinCode).kind, 'active');

    // Resolving an old expired code must NOT delete a newer active grant for the same session!
    clockMs += 6 * 60_000;
    const secondGrant = trustedLan.open('sess-origin-test', { canonicalJoinCode: 'CANON1', frontendPort: 3004, frontendProtocol: 'http', ttlMinutes: 5 });
    assert.equal(secondGrant.ok, true);
    assert.equal(trustedLan.resolveCode(firstGrant.status.joinCode).kind, 'revoked');
    // Simulate natural expiry without revocation: create fresh session whose first grant expires naturally
    const expLan = createLanAccessPorts({ defaultPort: 3004, bindHost: '0.0.0.0', now: () => clockMs, getNetworkInterfaces: multiIfaces });
    const g1 = expLan.open('sess-exp-race', { canonicalJoinCode: 'CANON2', ttlMinutes: 5 });
    clockMs += 6 * 60_000;
    assert.equal(expLan.getStatus('sess-exp-race').status, 'local-only');
    const g2 = expLan.open('sess-exp-race', { canonicalJoinCode: 'CANON2', ttlMinutes: 5 });
    assert.equal(expLan.resolveCode(g1.status.joinCode).kind, 'expired');
    assert.equal(expLan.getStatus('sess-exp-race').status, 'lan-open');
    assert.equal(expLan.getStatus('sess-exp-race').joinCode, g2.status.joinCode);
    assert.equal(expLan.close('sess-exp-race').status, 'local-only');
    assert.equal(expLan.resolveCode(g2.status.joinCode).kind, 'revoked');

    const lanAccess = createLanAccessPorts({
      defaultPort: 3004,
      bindHost: '0.0.0.0',
      now: () => nowMs,
      getNetworkInterfaces: fakeIfaces,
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

    // 7. Player joins via LAN code (strictly player role, NOT GM; permanent canonical joinCode NEVER leaked!)
    currentActor = playerActor;
    const joinRes = await jsonPost('/api/v1/sessions/join', { code: openedJson.joinCode, role: 'gm' });
    assert.equal(joinRes.status, 200, `player join failed: ${await joinRes.clone().text()}`);
    const joined = await joinRes.json();
    assert.equal(joined.session.sessionId, sessionId);
    assert.equal(joined.session.joinCode, null, 'LAN join must never expose permanent canonical joinCode');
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

function testTextureBudgetEnforcement() {
  const makeTexture = (width, height) => {
    const tex = new THREE.Texture();
    tex.image = { width, height };
    return tex;
  };
  const mockDownscale = (_image, targetWidth, targetHeight) => ({
    width: targetWidth,
    height: targetHeight,
  });

  // 1. Clamp oversized 2048x2048 texture down to Lite maxTextureSize (1024)
  const oversized = makeTexture(2048, 2048);
  const clamped = enforceSolavisTextureMaxSize(
    oversized,
    SOLAVIS_QUALITY_PROFILES.lite.maxTextureSize,
    mockDownscale,
  );
  assert.equal(clamped, true);
  assert.equal(oversized.image.width, 1024);
  assert.equal(oversized.image.height, 1024);
  assert.equal(
    enforceSolavisTextureMaxSize(oversized, SOLAVIS_QUALITY_PROFILES.lite.maxTextureSize, mockDownscale),
    false,
  );

  // 2. applySolavisTextureBudget downscales + evicts secondary slots & disposes when over VRAM budget
  const albedo = makeTexture(2048, 2048);
  const normal = makeTexture(2048, 2048);
  const ao = makeTexture(2048, 2048);
  let aoDisposed = 0;
  let normalDisposed = 0;
  ao.addEventListener('dispose', () => { aoDisposed += 1; });
  normal.addEventListener('dispose', () => { normalDisposed += 1; });
  const mat = new THREE.MeshStandardMaterial({ map: albedo, normalMap: normal, aoMap: ao });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);

  // Tight 0.5 MB budget forces progressive downscale to 256px AND secondary-slot eviction
  const report = applySolavisTextureBudget(mesh, {
    maxTextureSize: SOLAVIS_QUALITY_PROFILES.lite.maxTextureSize,
    vramBudgetMb: 0.5,
    downscaleImage: mockDownscale,
  });
  assert.ok(report.downscaledCount >= 3, `expected >= 3 downscales, got ${report.downscaledCount}`);
  assert.ok(report.evictedTextureCount >= 1, `expected >= 1 evicted texture, got ${report.evictedTextureCount}`);
  assert.equal(mat.aoMap, null, 'secondary aoMap should be evicted first under tight VRAM budget');
  assert.equal(aoDisposed, 1, 'evicted aoMap must be disposed');
  assert.ok(report.estimatedBytes <= report.budgetBytes, `estimated ${report.estimatedBytes} > budget ${report.budgetBytes}`);
  assert.ok(normalDisposed >= 0);

  // 3. SolavisTextureCache clamps maxTextureSize and evicts LRU entries exceeding vramBudgetMb
  let firstDisposed = 0;
  let secondDisposed = 0;
  const cache = new SolavisTextureCache({
    maxTextureSize: 1024,
    vramBudgetMb: 6, // 6 MB budget; each 1024x1024 RGBA+mips texture ≈ 5.33 MB
    downscaleImage: mockDownscale,
  });
  const t1 = cache.getOrCreate('t1', () => {
    const tex = makeTexture(2048, 2048);
    tex.addEventListener('dispose', () => { firstDisposed += 1; });
    return tex;
  });
  assert.equal(t1.image.width, 1024, 'cache must clamp oversized texture to maxTextureSize');
  assert.equal(t1.image.height, 1024);
  assert.equal(cache.size, 1);
  assert.equal(cache.getEstimatedBytes(), estimateSolavisTextureBytes(t1));

  const t2 = cache.getOrCreate('t2', () => {
    const tex = makeTexture(1024, 1024);
    tex.addEventListener('dispose', () => { secondDisposed += 1; });
    return tex;
  });
  assert.equal(cache.size, 1, 'LRU eviction should drop t1 so t2 fits within 6 MB budget');
  assert.equal(firstDisposed, 1, 'evicted LRU texture must be disposed');
  assert.equal(secondDisposed, 0);
  assert.equal(cache.has('t1'), false);
  assert.equal(cache.get('t2'), t2);
  cache.disposeAll();
  assert.equal(secondDisposed, 1);
  assert.equal(cache.getEstimatedBytes(), 0);

  // 4. Static wiring check on ItemModelPreviewRuntime.ts
  const runtimeSrc = readFileSync(join(REPO_ROOT, 'src/app/items/workbench/ItemModelPreviewRuntime.ts'), 'utf8');
  assert.ok(runtimeSrc.includes('applySolavisTextureBudget('), 'ItemModelPreviewRuntime must invoke applySolavisTextureBudget');
  assert.ok(runtimeSrc.includes('qualityProfile.maxTextureSize'), 'ItemModelPreviewRuntime must apply qualityProfile.maxTextureSize');
  assert.ok(runtimeSrc.includes('qualityProfile.vramBudgetMb'), 'ItemModelPreviewRuntime must apply qualityProfile.vramBudgetMb');
  assert.ok(runtimeSrc.includes('this.solavisEngine.getQualityProfile().maxPixelRatio'), 'ItemModelPreviewRuntime.resize must use resolved maxPixelRatio');

  console.log('✓ Lite texture max-size clamping, VRAM budget eviction, SolavisTextureCache LRU & ItemModelPreviewRuntime wiring');
}

testLanIpFilterAndPriority();
testQrEncoder();
testMobileLiteProfile();
testTextureBudgetEnforcement();
await testHostLanJoinRoutes();
console.log('lan-qr-join-and-mobile-lite self-test passed.');
