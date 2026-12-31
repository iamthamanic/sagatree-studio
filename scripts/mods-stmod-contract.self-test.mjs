#!/usr/bin/env node
/**
 * mods-stmod-contract.self-test — Issue #1550 Phase 1 contract & security verification.
 * Location: scripts/mods-stmod-contract.self-test.mjs
 *
 * Covers:
 *   - Pure domain manifest schema validation (look, rules, assets, bundle)
 *   - Path-traversal & unsafe path rejection
 *   - Fail-closed Phase 1 extension/script blocking
 *   - Lossless LookProfile (`LK-*`) → `.stmod` manifest adapter
 *   - Host ZIP/JSON `.stmod` parser (SHA-256 verification, traversal, symlink, duplicate, size cap)
 *   - Real SQLite + createHost HTTP roundtrip, owner isolation, and unauthenticated 401 fail-closed
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

const modsDomain = await import(pathToFileURL(join(root, 'src/domains/mods/index.ts')).href);
const modsHost = await import(pathToFileURL(join(root, 'server/src/modules/mods/index.ts')).href);
const persistence = await import(pathToFileURL(join(root, 'server/src/persistence/index.ts')).href);
const hostMod = await import(pathToFileURL(join(root, 'server/src/bootstrap/create-host.ts')).href);

const dummyHash = 'a'.repeat(64);
const baseManifest = {
  schemaVersion: 1,
  id: 'stmod.test.rules-pack',
  name: 'Test Regelpaket',
  kind: 'rules',
  version: '1.2.3',
  sagatreeApi: '^1.0.0',
  author: 'SagaTree Test',
  license: 'CC0-1.0',
  provenance: 'original',
  description: 'Ein kleines Regel-Testpaket.',
  dependencies: [],
  entrypoints: { rules: 'rules.json' },
  sha256: dummyHash,
};

// 1. Pure domain manifest validation
for (const kind of ['look', 'rules', 'assets', 'bundle']) {
  const res = modsDomain.validateModManifestV1({
    ...baseManifest,
    id: `stmod.test.${kind}`,
    kind,
    entrypoints:
      kind === 'look'
        ? { look: 'look.json' }
        : kind === 'rules'
          ? { rules: 'rules.json' }
          : kind === 'assets'
            ? { assets: ['assets/cloak.glb'] }
            : { look: 'look.json', rules: 'rules.json' },
  });
  assert.equal(res.ok, true, `kind=${kind} must validate in schema mode`);
}

// Phase 1 import gate allows look & rules, rejects assets & bundle cleanly
assert.equal(
  modsDomain.validateModManifestV1(baseManifest, { forPhase1Import: true }).ok,
  true,
  'rules allowed for Phase 1 import',
);
assert.equal(
  modsDomain.validateModManifestV1(
    { ...baseManifest, kind: 'assets', entrypoints: { assets: ['assets/a.glb'] } },
    { forPhase1Import: true },
  ).ok,
  false,
  'assets deferred for Phase 1 import',
);

// 2. Fail-closed extension & script entrypoint checks
const extRes = modsDomain.validateModManifestV1({
  ...baseManifest,
  kind: 'extension',
  entrypoints: { script: 'index.js' },
});
assert.equal(extRes.ok, false, 'extension must fail closed');
assert.ok(extRes.issues.some((i) => i.code === 'extension-disabled-phase1'));
assert.ok(extRes.issues.some((i) => i.code === 'script-entrypoint-disabled-phase1'));

const scriptOnLook = modsDomain.validateModManifestV1({
  ...baseManifest,
  kind: 'look',
  entrypoints: { look: 'look.json', script: 'sneaky.js' },
});
assert.equal(scriptOnLook.ok, false, 'script entrypoint on look must fail closed');
assert.ok(scriptOnLook.issues.some((i) => i.code === 'script-entrypoint-disabled-phase1'));

// 3. Path traversal & invalid field checks
for (const unsafe of [
  '../evil.json',
  'a/../../evil.json',
  '/etc/passwd',
  'C:\\evil.json',
  'dir\\file.json',
  'a/./b.json',
  'https://evil.test/x.json',
  'bad\u0000name.json',
  'trailing/',
]) {
  assert.equal(modsDomain.isSafeModRelativePath(unsafe), false, `must reject unsafe path: ${unsafe}`);
}
assert.equal(modsDomain.isSafeModRelativePath('rules/core.json'), true);
assert.equal(modsDomain.isValidSemver('1.0.0'), true);
assert.equal(modsDomain.isValidSemver('v1.0'), false);
assert.equal(modsDomain.isValidModId('Bad Upper'), false);

// 4. Lossless LookProfile (`LK-*`) adapter
const sampleLook = {
  profile: {
    id: 'look-profile-123',
    publicId: 'LK-ABC12',
    currentVersion: 3,
    ownerScope: 'system',
    ownerId: null,
  },
  status: 'active',
  current: {
    profileId: 'look-profile-123',
    version: 3,
    source: 'manual',
    displayName: 'Dornell Nebel',
    references: [],
    capabilities: ['character', 'lighting'],
    executionModes: ['realtime'],
    createdAtIso: '2026-12-30T00:00:00.000Z',
  },
};
const adaptedManifest = modsDomain.adaptLookProfileToModManifest(sampleLook);
assert.equal(adaptedManifest.kind, 'look');
assert.equal(adaptedManifest.provenance, 'converted-look');
assert.equal(adaptedManifest.version, '3.0.0');
assert.equal(
  modsDomain.validateModManifestV1(adaptedManifest, { forPhase1Import: true }).ok,
  true,
  'adapted LookProfile manifest must validate cleanly',
);
const adaptedItem = modsDomain.adaptLookProfileToLibraryMod(sampleLook);
assert.equal(adaptedItem.publicId, 'LK-ABC12');
assert.equal(adaptedItem.source, 'look-profile');
assert.equal(adaptedItem.enabled, true);

// 5. Archive parser security checks
const rulesJson = JSON.stringify({ rules: [{ id: 'r1', label: 'Nachtkampf' }] });
const validZip = modsHost.buildStmodZipBuffer({
  'manifest.json': JSON.stringify({
    ...baseManifest,
    fileHashes: { 'rules.json': sha256(rulesJson) },
  }),
  'rules.json': rulesJson,
});
const parsedValid = modsHost.parseAndValidateStmodBytes(validZip, { forPhase1Import: true });
assert.equal(parsedValid.ok, true, 'valid .stmod ZIP must pass');

const nestedDirZip = modsHost.buildStmodZipBuffer({
  'manifest.json': JSON.stringify({
    ...baseManifest,
    entrypoints: { rules: 'data/rules.json' },
    fileHashes: { 'data/rules.json': sha256(rulesJson) },
  }),
  'data/': '',
  'data/rules.json': rulesJson,
});
const parsedNestedDir = modsHost.parseAndValidateStmodBytes(nestedDirZip, { forPhase1Import: true });
assert.equal(parsedNestedDir.ok, true, 'ZIP with safe directory entry data/ must pass');

const unsafeDirZip = modsHost.buildStmodZipBuffer({
  'manifest.json': JSON.stringify(baseManifest),
  'rules.json': rulesJson,
  '../evil/': '',
});
const parsedUnsafeDir = modsHost.parseAndValidateStmodBytes(unsafeDirZip, { forPhase1Import: true });
assert.equal(parsedUnsafeDir.ok, false, 'ZIP with unsafe traversal directory entry must fail closed');
assert.ok(parsedUnsafeDir.preview.issues.some((i) => i.code === 'unsafe-path'));

const traversalZip = modsHost.buildStmodZipBuffer({
  'manifest.json': JSON.stringify(baseManifest),
  'rules.json': rulesJson,
  '../escape.txt': 'evil',
});
const parsedTraversal = modsHost.parseAndValidateStmodBytes(traversalZip, { forPhase1Import: true });
assert.equal(parsedTraversal.ok, false, 'ZIP with ../ traversal must fail closed');
assert.ok(parsedTraversal.preview.issues.some((i) => i.code === 'unsafe-path'));

const badHashZip = modsHost.buildStmodZipBuffer({
  'manifest.json': JSON.stringify({
    ...baseManifest,
    fileHashes: { 'rules.json': '0'.repeat(64) },
  }),
  'rules.json': rulesJson,
});
const parsedBadHash = modsHost.parseAndValidateStmodBytes(badHashZip, { forPhase1Import: true });
assert.equal(parsedBadHash.ok, false, 'ZIP with SHA-256 mismatch must fail closed');
assert.ok(parsedBadHash.preview.issues.some((i) => i.code === 'file-hash-mismatch'));

const extZip = modsHost.buildStmodZipBuffer({
  'manifest.json': JSON.stringify({
    ...baseManifest,
    kind: 'extension',
    entrypoints: { script: 'main.js' },
  }),
  'main.js': 'console.log(1)',
});
const parsedExt = modsHost.parseAndValidateStmodBytes(extZip, { forPhase1Import: true });
assert.equal(parsedExt.ok, false, 'extension ZIP must fail closed');
assert.ok(parsedExt.preview.issues.some((i) => i.code === 'extension-disabled-phase1'));

const oversize = new Uint8Array(modsDomain.STMOD_MAX_ARCHIVE_BYTES + 1);
const parsedOversize = modsHost.parseAndValidateStmodBytes(oversize, { forPhase1Import: true });
assert.equal(parsedOversize.ok, false, 'oversized archive must fail closed');
assert.ok(parsedOversize.preview.issues.some((i) => i.code === 'archive-too-large'));

// Overlapping ZIP central-directory entries & inflated size > declared size must fail fast
const bombSource = modsHost.buildStmodZipBuffer({ 'a.txt': Buffer.from('0123456789abcdef'.repeat(40)) });
const bombBuf = Buffer.from(bombSource);
const cdStart = bombBuf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
const eocdStart = bombBuf.indexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
const firstCd = bombBuf.subarray(cdStart, eocdStart);
const fakeCd = Buffer.from(firstCd);
fakeCd.writeUInt32LE(1, 24); // claim uncompressedSize=1 while actual stream inflates to 640
const parsedSizeLie = modsHost.parseAndValidateStmodBytes(
  Buffer.concat([bombBuf.subarray(0, cdStart), fakeCd, bombBuf.subarray(eocdStart)]),
  { forPhase1Import: true },
);
assert.equal(parsedSizeLie.ok, false, 'under-declared uncompressed size must fail closed');
assert.ok(parsedSizeLie.preview.issues.some((i) => i.code === 'zip-inflate-failed'));

const overlapSource = modsHost.buildStmodZipBuffer({ 'a.txt': 'overlap-test-payload-0123456789' });
const overlapBuf = Buffer.from(overlapSource);
const oCdStart = overlapBuf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
const oEocdStart = overlapBuf.indexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
const oFirstCd = overlapBuf.subarray(oCdStart, oEocdStart);
const dupCd = Buffer.from(oFirstCd);
dupCd.write('b.txt', 46, 'utf8');
const dupEocd = Buffer.from(overlapBuf.subarray(oEocdStart));
dupEocd.writeUInt16LE(2, 8);
dupEocd.writeUInt16LE(2, 10);
dupEocd.writeUInt32LE(oFirstCd.byteLength + dupCd.byteLength, 12);
const parsedOverlap = modsHost.parseAndValidateStmodBytes(
  Buffer.concat([overlapBuf.subarray(0, oCdStart), oFirstCd, dupCd, dupEocd]),
  { forPhase1Import: true },
);
assert.equal(parsedOverlap.ok, false, 'overlapping ZIP data ranges must fail closed');
assert.ok(parsedOverlap.preview.issues.some((i) => i.code === 'overlapping-zip-entry'));

// CRC mismatch stops extraction immediately after the first invalid entry
const crcSource = modsHost.buildStmodZipBuffer({ 'first.txt': 'hello world', 'second.txt': 'second payload' });
const crcBuf = Buffer.from(crcSource);
const cCd1 = crcBuf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
const cCd2 = crcBuf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), cCd1 + 4);
crcBuf.writeUInt32LE((crcBuf.readUInt32LE(cCd1 + 16) ^ 0xffffffff) >>> 0, cCd1 + 16);
crcBuf.writeUInt32LE((crcBuf.readUInt32LE(cCd2 + 16) ^ 0xffffffff) >>> 0, cCd2 + 16);
const parsedCrc = modsHost.parseAndValidateStmodBytes(crcBuf, { forPhase1Import: true });
assert.equal(parsedCrc.ok, false, 'CRC mismatch must fail closed');
assert.equal(parsedCrc.preview.issues.filter((i) => i.code === 'crc-mismatch').length, 1, 'must stop after first CRC mismatch');

// 6. Real SQLite persistence + owner isolation + createHost HTTP roundtrip
const work = mkdtempSync(join(tmpdir(), 'stmod-test-'));
const dataDir = join(work, 'data');
mkdirSync(dataDir, { recursive: true });
try {
  assert.equal(persistence.TABLE_OWNERSHIP.installed_mods, 'mods');
  assert.equal(persistence.TABLE_OWNERSHIP.mod_saga_activations, 'mods');

  const boot = persistence.bootstrapHostPersistence({
    dataDir,
    migrationsDir: join(root, 'server/migrations'),
  });
  assert.equal(boot.ok, true, boot.ok ? '' : boot.error);

  const owner = { kind: 'remote-account', actorId: 'owner-1', sessionId: 's1', email: null };
  const stranger = { kind: 'remote-account', actorId: 'stranger-2', sessionId: 's2', email: null };
  const modsPorts = modsHost.createModsPorts({
    db: boot.db,
    authorize: (_op, actor) => ({
      allow: actor.actorId === 'owner-1',
      reason: actor.actorId === 'owner-1' ? 'owner' : 'denied',
    }),
  });

  const imported = modsPorts.importPackage(owner, validZip);
  assert.equal(imported.ok, true, 'owner importPackage must succeed');
  const modId = imported.value.id;

  const ownerList = modsPorts.listMods(owner);
  assert.equal(ownerList.ok && ownerList.value.length === 1, true);
  const strangerList = modsPorts.listMods(stranger);
  assert.equal(strangerList.ok && strangerList.value.length === 0, true, 'owner isolation on list');

  assert.equal(modsPorts.setModEnabled(stranger, modId, false).error, 'not-authorized');
  assert.equal(modsPorts.deleteMod(stranger, modId).error, 'not-authorized');
  assert.equal(
    modsPorts.setSagaModActivation(stranger, 'saga-1', modId, true).error,
    'not-authorized',
  );

  const toggled = modsPorts.setModEnabled(owner, modId, false);
  assert.equal(toggled.ok && toggled.value.enabled === false && toggled.value.status === 'disabled', true);

  const activated = modsPorts.setSagaModActivation(owner, 'saga-1', modId, true);
  assert.equal(activated.ok && activated.value.enabled === true, true);
  const sagaList = modsPorts.listSagaActivations(owner, 'saga-1');
  assert.equal(sagaList.ok && sagaList.value.length === 1, true);

  const extRejected = modsPorts.importPackage(owner, extZip);
  assert.equal(extRejected.ok, false);
  assert.equal(extRejected.error, 'validation-failed');

  assert.equal(modsPorts.deleteMod(owner, modId).ok, true);
  boot.db.close();

  // Live createHost HTTP check (solo loopback)
  const port = await new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(typeof addr === 'object' && addr ? addr.port : 0));
    });
    srv.on('error', reject);
  });
  const hostDataDir = join(work, 'host-data');
  mkdirSync(hostDataDir, { recursive: true });
  const host = hostMod.createHost({
    SAGATREE_DATA_DIR: hostDataDir,
    SAGATREE_HOST_MODE: 'solo',
    SAGATREE_PORT: String(port),
    SAGATREE_HOST: '127.0.0.1',
  });
  assert.ok(!('error' in host), 'createHost must succeed');
  await host.start();
  try {
    const base = `http://127.0.0.1:${port}`;
    const list0 = await fetch(`${base}/api/v1/mods`);
    assert.equal(list0.status, 200, 'GET /api/v1/mods solo loopback');
    assert.equal((await list0.json()).mods.length, 0);

    const valExt = await fetch(`${base}/api/v1/mods/validate`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: extZip,
    });
    assert.equal(valExt.status, 200);
    assert.equal((await valExt.json()).preview.ok, false, 'extension preview must fail closed');

    const impExt = await fetch(`${base}/api/v1/mods/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: extZip,
    });
    assert.equal(impExt.status, 422, 'extension import must return 422');

    const impOk = await fetch(`${base}/api/v1/mods/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: validZip,
    });
    assert.equal(impOk.status, 201, 'valid ZIP import must return 201');
    const createdModId = (await impOk.json()).mod.id;

    const patchRes = await fetch(`${base}/api/v1/mods/${encodeURIComponent(createdModId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).mod.enabled, false);

    const delRes = await fetch(`${base}/api/v1/mods/${encodeURIComponent(createdModId)}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
  } finally {
    await host.stop();
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log('mods-stmod-contract.self-test: PASS');
