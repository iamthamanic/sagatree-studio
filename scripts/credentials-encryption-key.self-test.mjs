#!/usr/bin/env node
/**
 * credentials-encryption-key.self-test — solo bootstrap + fail-closed (B-10 / SC-06).
 * Location: scripts/credentials-encryption-key.self-test.mjs
 *
 * Covers: env wins; solo generates once + reuses; corrupt file fails closed;
 * remote does not auto-mint; invalid env fails closed; no hardcoded default.
 */
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;
const modUrl = pathToFileURL(
  join(root, 'server/src/bootstrap/credentials-encryption-key.ts'),
).href;

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

const {
  CREDENTIALS_ENCRYPTION_KEY_FILENAME,
  credentialsEncryptionKeyPath,
  resolveCredentialsEncryptionKey,
} = await import(modUrl);

const work = mkdtempSync(join(tmpdir(), 'cred-enc-key-'));

try {
  const envKey = 'ab'.repeat(32);
  const soloDir = join(work, 'solo');
  mkdirSync(soloDir);

  // Env wins over missing file
  const fromEnv = resolveCredentialsEncryptionKey({
    dataDir: soloDir,
    mode: 'solo',
    envRaw: envKey,
  });
  assert(fromEnv.ok && fromEnv.source === 'env' && fromEnv.keyRaw === envKey, 'env wins');
  assert(
    !existsSync(credentialsEncryptionKeyPath(soloDir)),
    'env path must not create file',
  );

  // Invalid env fails closed (no generate, no default)
  const badEnv = resolveCredentialsEncryptionKey({
    dataDir: soloDir,
    mode: 'solo',
    envRaw: 'too-short',
  });
  assert(!badEnv.ok, 'invalid env must fail');
  assert(
    !existsSync(credentialsEncryptionKeyPath(soloDir)),
    'invalid env must not write file',
  );

  // Solo generates once
  const gen1 = resolveCredentialsEncryptionKey({
    dataDir: soloDir,
    mode: 'solo',
    envRaw: undefined,
  });
  assert(gen1.ok && gen1.source === 'generated' && typeof gen1.keyRaw === 'string', 'generate');
  assert(/^[0-9a-f]{64}$/.test(gen1.keyRaw), 'generated hex');
  const path = credentialsEncryptionKeyPath(soloDir);
  assert(existsSync(path), 'file created');
  assert(path.endsWith(CREDENTIALS_ENCRYPTION_KEY_FILENAME), 'filename');
  const disk = readFileSync(path, 'utf8').trim();
  assert(disk === gen1.keyRaw, 'disk matches generated');
  try {
    const mode = (await import('node:fs')).statSync(path).mode & 0o777;
    // On POSIX expect 0600; skip hard fail on platforms that ignore mode bits.
    if (process.platform !== 'win32') {
      assert(mode === 0o600, `mode 0600 got ${mode.toString(8)}`);
    }
  } catch {
    /* ignore */
  }

  // Solo reuses persisted key (no silent regen)
  const gen2 = resolveCredentialsEncryptionKey({
    dataDir: soloDir,
    mode: 'solo',
    envRaw: undefined,
  });
  assert(gen2.ok && gen2.source === 'persisted' && gen2.keyRaw === gen1.keyRaw, 'persist reuse');

  // Corrupt file fails closed — does not overwrite
  writeFileSync(path, 'not-a-key\n', 'utf8');
  try {
    chmodSync(path, 0o600);
  } catch {
    /* ignore */
  }
  const corrupt = resolveCredentialsEncryptionKey({
    dataDir: soloDir,
    mode: 'solo',
    envRaw: undefined,
  });
  assert(!corrupt.ok, 'corrupt file fails closed');
  assert(readFileSync(path, 'utf8').includes('not-a-key'), 'corrupt file not overwritten');

  // Remote without env → absent (no mint)
  const remoteDir = join(work, 'remote');
  mkdirSync(remoteDir);
  const remote = resolveCredentialsEncryptionKey({
    dataDir: remoteDir,
    mode: 'remote',
    envRaw: undefined,
  });
  assert(remote.ok && remote.source === 'absent' && remote.keyRaw === null, 'remote absent');
  assert(
    !existsSync(credentialsEncryptionKeyPath(remoteDir)),
    'remote must not create key file',
  );

  // Remote with valid env still uses env
  const remoteEnv = resolveCredentialsEncryptionKey({
    dataDir: remoteDir,
    mode: 'remote',
    envRaw: envKey,
  });
  assert(remoteEnv.ok && remoteEnv.source === 'env', 'remote env');

  // Symlink at key path fails closed (SEC-004)
  const linkDir = join(work, 'symlink');
  mkdirSync(linkDir);
  const evilTarget = join(work, 'evil-outside.key');
  writeFileSync(evilTarget, `${'cd'.repeat(32)}\n`, 'utf8');
  const linkPath = credentialsEncryptionKeyPath(linkDir);
  let symlinkOk = false;
  try {
    const { symlinkSync } = await import('node:fs');
    symlinkSync(evilTarget, linkPath);
    symlinkOk = true;
  } catch {
    /* platform may refuse symlink without privileges — skip */
  }
  if (symlinkOk) {
    const linked = resolveCredentialsEncryptionKey({
      dataDir: linkDir,
      mode: 'solo',
      envRaw: undefined,
    });
    assert(!linked.ok, 'symlink key path must fail closed');
  }

  console.log('credentials-encryption-key.self-test: PASS');
} finally {
  rmSync(work, { recursive: true, force: true });
}
