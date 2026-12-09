/**
 * Solo-only CREDENTIALS_ENCRYPTION_KEY bootstrap (B-10 / SC-06).
 * Location: server/src/bootstrap/credentials-encryption-key.ts
 *
 * Env always wins when set. Solo without env persists one key under dataDir
 * (mode 0600, exclusive create). Corrupt / invalid material fails closed —
 * never regenerates over an existing file, never hardcodes a default.
 * Remote without env leaves the key absent (BYOK encrypt stays fail-closed).
 * Symlinks rejected. Never logs or returns key material.
 */
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { parseCredentialsEncryptionKey } from '../modules/ai/internal/crypto.ts';

export const CREDENTIALS_ENCRYPTION_KEY_FILENAME = 'credentials-encryption.key';

export type CredentialsEncryptionKeyResult =
  | {
      ok: true;
      /** Raw key string for env injection; null when intentionally absent (remote). */
      keyRaw: string | null;
      source: 'env' | 'persisted' | 'generated' | 'absent';
    }
  | { ok: false; error: string };

const INVALID_FILE = 'Credentials encryption key file is unreadable or invalid';

export function credentialsEncryptionKeyPath(dataDir: string): string {
  return join(dataDir, CREDENTIALS_ENCRYPTION_KEY_FILENAME);
}

function isCanonicalHexKey(raw: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(raw);
}

/** Refuse symlinks / non-files so we never follow a planted link outside dataDir. */
function assertRegularKeyFile(path: string): { ok: true } | { ok: false; error: string } {
  try {
    const st = lstatSync(path);
    if (st.isSymbolicLink() || !st.isFile()) {
      return { ok: false, error: INVALID_FILE };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: INVALID_FILE };
  }
}

function tightenKeyFilePerms(path: string): void {
  try {
    const mode = lstatSync(path).mode & 0o777;
    if (mode !== 0o600) chmodSync(path, 0o600);
  } catch {
    /* best-effort on platforms without POSIX modes */
  }
}

function readPersistedKey(path: string): CredentialsEncryptionKeyResult {
  const safe = assertRegularKeyFile(path);
  if (!safe.ok) return safe;

  let text: string;
  try {
    text = readFileSync(path, 'utf8').trim();
  } catch {
    return { ok: false, error: INVALID_FILE };
  }
  if (!isCanonicalHexKey(text) || !parseCredentialsEncryptionKey(text)) {
    return { ok: false, error: INVALID_FILE };
  }
  tightenKeyFilePerms(path);
  return { ok: true, keyRaw: text.toLowerCase(), source: 'persisted' };
}

function writeGeneratedKey(dataDir: string, path: string): CredentialsEncryptionKeyResult {
  const keyHex = Buffer.from(randomBytes(32)).toString('hex');
  try {
    mkdirSync(dataDir, { recursive: true });
    let fd: number;
    try {
      // O_EXCL: refuse if path already exists (including as a symlink).
      fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'EEXIST') {
        return readPersistedKey(path);
      }
      return { ok: false, error: INVALID_FILE };
    }
    try {
      writeSync(fd, `${keyHex}\n`, undefined, 'utf8');
    } finally {
      closeSync(fd);
    }
    tightenKeyFilePerms(path);
    return { ok: true, keyRaw: keyHex, source: 'generated' };
  } catch {
    return { ok: false, error: INVALID_FILE };
  }
}

/**
 * Resolve the AES-256 key used for BYOK / Ollama secret at rest.
 * Fail-closed on invalid env or corrupt persisted file.
 */
export function resolveCredentialsEncryptionKey(input: {
  dataDir: string;
  mode: 'solo' | 'remote';
  envRaw: string | undefined;
}): CredentialsEncryptionKeyResult {
  const envTrimmed = input.envRaw?.trim() ?? '';
  if (envTrimmed) {
    if (!parseCredentialsEncryptionKey(envTrimmed)) {
      return {
        ok: false,
        error:
          'CREDENTIALS_ENCRYPTION_KEY is invalid (expected 64 hex chars or 32-byte base64)',
      };
    }
    return { ok: true, keyRaw: envTrimmed, source: 'env' };
  }

  if (input.mode !== 'solo') {
    return { ok: true, keyRaw: null, source: 'absent' };
  }

  const dataDir = resolve(input.dataDir);
  const path = credentialsEncryptionKeyPath(dataDir);
  if (resolve(path) !== join(dataDir, CREDENTIALS_ENCRYPTION_KEY_FILENAME)) {
    return {
      ok: false,
      error: 'Credentials encryption key path rejected',
    };
  }

  if (existsSync(path)) {
    return readPersistedKey(path);
  }

  return writeGeneratedKey(dataDir, path);
}
