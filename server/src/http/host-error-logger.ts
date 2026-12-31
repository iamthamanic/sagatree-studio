/**
 * Local structured JSONL error logger and shared secret redaction (#1558).
 * Kept outside server/src/api/** so security guardrails allow filesystem writes.
 * Location: server/src/http/host-error-logger.ts
 */
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

export const HOST_ERROR_LOG_DIR = 'logs';
export const HOST_ERROR_LOG_FILE = 'host-errors.jsonl';

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_FILES = 3;
const MAX_ALLOWED_FILES = 20;
const MAX_STACK_CHARS = 4096;
const MAX_ROUTE_CHARS = 256;
const MAX_MESSAGE_CHARS = 2048;
const REQUEST_ID_RE = /^[A-Za-z0-9._-]{8,64}$/;
const ANSI_ESCAPE_RE = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const CONTROL_CHARS_RE = /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g;
const SINGLE_LINE_CTRL_RE = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g;

export type HostErrorLogSource =
  | 'hono-onError'
  | 'hono-5xx'
  | 'route-registry'
  | 'http-server';

export interface HostErrorLogInput {
  readonly source: HostErrorLogSource;
  readonly requestId: string;
  readonly method: string;
  readonly route: string;
  readonly status: number;
  readonly durationMs: number;
  readonly error: unknown;
}

export interface HostErrorLogEntry {
  readonly timestamp: string;
  readonly level: 'error';
  readonly source: HostErrorLogSource;
  readonly requestId: string;
  readonly method: string;
  readonly route: string;
  readonly status: number;
  readonly durationMs: number;
  readonly errorName: string;
  readonly errorMessage: string;
  readonly stack?: string;
}

export interface HostErrorLogger {
  readonly filePath: string;
  logError(input: HostErrorLogInput): void;
}

export interface CreateHostErrorLoggerOptions {
  readonly dataDir: string;
  readonly maxBytes?: number;
  readonly maxFiles?: number;
}

function safeToString(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unstringifiable]';
  }
}

function stripControls(text: string, singleLine: boolean): string {
  const noAnsi = text.replace(ANSI_ESCAPE_RE, '');
  return noAnsi.replace(singleLine ? SINGLE_LINE_CTRL_RE : CONTROL_CHARS_RE, '');
}

/**
 * Redacts credentials, headers, quoted/JSON/prefixed key=value secrets, URL creds, and emails.
 */
export function redactLogSecret(text: string): string {
  let out = text;
  if (out.includes('PRIVATE KEY')) {
    out = out.replace(
      /-----BEGIN [A-Z0-9 ]{0,32}PRIVATE KEY-----[\s\S]{0,16384}?-----END [A-Z0-9 ]{0,32}PRIVATE KEY-----/g,
      '[redacted-pem-key]',
    );
  }
  out = out
    .replace(/\b(Bearer|Basic|Digest|Token|ApiKey|NTLM)\s+[^\s,;'"`}\]]+/gi, '$1 [redacted]')
    .replace(/"(authorization|cookie|set-cookie)"\s*:\s*"(?:\\.|[^"\\])*"/gi, '"$1":"[redacted]"')
    .replace(/\b(authorization|cookie|set-cookie)\s*:\s*[^\r\n]+/gi, '$1: [redacted]')
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{8,}|sk_live_[A-Za-z0-9_-]{8,}|rk_live_[A-Za-z0-9_-]{8,}|msy_[A-Za-z0-9_-]{6,}|st_mcp_[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_-]{8,}|github_pat_[A-Za-z0-9_-]{8,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[0-9A-Za-z-]+|hf_[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{16,}|glpat-[A-Za-z0-9_-]{12,}|npm_[A-Za-z0-9]{16,})\b/g,
      '[redacted]',
    )
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[redacted]');
  if (out.includes('://')) {
    out = out.replace(
      /(?<![a-z0-9+.-])([a-z][a-z0-9+.-]{0,20}:\/\/)[^/\s:@]{0,128}:[^/\s@]{1,256}@/gi,
      '$1[redacted]@',
    );
  }
  if (out.includes('@')) {
    out = out.replace(
      /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}\b/g,
      '[redacted-email]',
    );
  }
  return out
    .replace(
      /"([A-Za-z0-9_.-]{0,64}(?:token|api[_-]?key|apikey|key|secret|password|passwd|cookie))"\s*:\s*"(?!\[redacted\])(?:\\.|[^"\\])*"/gi,
      '"$1":"[redacted]"',
    )
    .replace(
      /\b([A-Za-z0-9_.-]{0,64}(?:token|api[_-]?key|apikey|key|secret|password|passwd|cookie))\s*([:=])\s*(?!\[redacted\])(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s&;"',}\]]+)/gi,
      '$1$2[redacted]',
    );
}

export function resolveOrCreateRequestId(headerValue?: string | readonly string[] | null): string {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (REQUEST_ID_RE.test(trimmed)) return trimmed;
  }
  return randomUUID();
}

export function sanitizeRouteForLog(rawPath: string): string {
  const withoutQueryOrHash = rawPath.split(/(?:[?#]|%3f|%23)/i, 1)[0] ?? '/';
  const redacted = stripControls(redactLogSecret(withoutQueryOrHash), true);
  const collapsed = redacted.replace(/\/{2,}/g, '/');
  const normalized = collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
  return normalized.slice(0, MAX_ROUTE_CHARS);
}

export function elapsedMsSince(startNs: bigint): number {
  const deltaNs = process.hrtime.bigint() - startNs;
  if (deltaNs <= 0n) return 0;
  return Math.round(Number(deltaNs) / 100_000) / 10;
}

function normalizeError(error: unknown): {
  errorName: string;
  errorMessage: string;
  stack?: string;
} {
  if (error instanceof Error) {
    const errorName = stripControls(redactLogSecret(safeToString(error.name || 'Error')), true).slice(0, 128);
    const errorMessage = stripControls(redactLogSecret(safeToString(error.message || '')), true).slice(0, MAX_MESSAGE_CHARS);
    const rawStack = typeof error.stack === 'string' && error.stack.length > 0 ? error.stack : undefined;
    const stack = rawStack ? stripControls(redactLogSecret(rawStack), false).slice(0, MAX_STACK_CHARS) : undefined;
    return stack ? { errorName, errorMessage, stack } : { errorName, errorMessage };
  }
  const errorMessage = stripControls(redactLogSecret(safeToString(error)), true).slice(0, MAX_MESSAGE_CHARS);
  return { errorName: 'NonErrorThrown', errorMessage };
}

function ignoreEnoent(fn: () => void): void {
  try {
    fn();
  } catch (err) {
    if ((err as NodeJS.ErrnoException | null)?.code !== 'ENOENT') throw err;
  }
}

function rotateFiles(filePath: string, incomingBytes: number, maxBytes: number, maxFiles: number): void {
  let currentSize = 0;
  try {
    const st = lstatSync(filePath);
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new Error('log target must be a regular file');
    }
    currentSize = st.size;
  } catch (err) {
    if ((err as NodeJS.ErrnoException | null)?.code === 'ENOENT') return;
    throw err;
  }
  if (currentSize + incomingBytes <= maxBytes) return;

  const oldest = `${filePath}.${maxFiles}`;
  if (existsSync(oldest)) ignoreEnoent(() => unlinkSync(oldest));
  for (let idx = maxFiles - 1; idx >= 1; idx -= 1) {
    const src = `${filePath}.${idx}`;
    if (existsSync(src)) ignoreEnoent(() => renameSync(src, `${filePath}.${idx + 1}`));
  }
  if (existsSync(filePath)) ignoreEnoent(() => renameSync(filePath, `${filePath}.1`));
}

function appendNoFollow(filePath: string, content: string): void {
  const noFollowFlag = typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0;
  const flags = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | noFollowFlag;
  const fd = openSync(filePath, flags, 0o600);
  try {
    writeSync(fd, content, null, 'utf8');
  } finally {
    closeSync(fd);
  }
}

function clampPositiveInt(value: number | undefined, fallback: number, max?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) return fallback;
  const floored = Math.floor(value);
  return max !== undefined ? Math.min(max, floored) : floored;
}

export function createHostErrorLogger(options: CreateHostErrorLoggerOptions): HostErrorLogger {
  const logDir = join(options.dataDir, HOST_ERROR_LOG_DIR);
  const filePath = join(logDir, HOST_ERROR_LOG_FILE);
  const maxBytes = clampPositiveInt(options.maxBytes, DEFAULT_MAX_BYTES);
  const maxFiles = clampPositiveInt(options.maxFiles, DEFAULT_MAX_FILES, MAX_ALLOWED_FILES);

  const logError = (input: HostErrorLogInput): void => {
    const requestId = resolveOrCreateRequestId(input.requestId);
    const method = stripControls(redactLogSecret(safeToString(input.method || 'UNKNOWN').toUpperCase()), true).slice(0, 16);
    const route = sanitizeRouteForLog(safeToString(input.route || '/'));
    const status = Number.isFinite(input.status) ? Math.trunc(input.status) : 500;
    let normalized: { errorName: string; errorMessage: string; stack?: string } = {
      errorName: 'UnknownError',
      errorMessage: '',
    };
    try {
      normalized = normalizeError(input.error);
      const entry: HostErrorLogEntry = {
        timestamp: new Date().toISOString(),
        level: 'error',
        source: input.source,
        requestId,
        method,
        route,
        status,
        durationMs: Number.isFinite(input.durationMs) && input.durationMs >= 0 ? input.durationMs : 0,
        errorName: normalized.errorName,
        errorMessage: normalized.errorMessage,
        ...(normalized.stack ? { stack: normalized.stack } : {}),
      };
      const line = `${JSON.stringify(entry)}\n`;
      mkdirSync(logDir, { recursive: true, mode: 0o700 });
      const dirStat = lstatSync(logDir);
      if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
        throw new Error('log directory must not be a symlink');
      }
      rotateFiles(filePath, Buffer.byteLength(line, 'utf8'), maxBytes, maxFiles);
      appendNoFollow(filePath, line);
    } catch (writeErr) {
      try {
        const msg = stripControls(redactLogSecret(safeToString(writeErr instanceof Error ? writeErr.message : writeErr)), true).slice(0, 512);
        process.stderr.write(
          `${JSON.stringify({
            level: 'error',
            event: 'host-error-log-write-failed',
            source: input.source,
            requestId,
            method,
            route,
            status,
            errorName: normalized.errorName,
            errorMessage: normalized.errorMessage,
            ...(normalized.stack ? { stack: normalized.stack } : {}),
            writeError: msg,
          })}\n`,
        );
      } catch {
        // Never throw out of an error logger.
      }
    }
  };

  return { filePath, logError };
}

export function handleHttpServerFallbackError(
  errorLogger: HostErrorLogger,
  req: IncomingMessage,
  res: ServerResponse,
  err: unknown,
  sendJsonFn: (res: ServerResponse, status: number, body: unknown) => void,
): void {
  const requestId = resolveOrCreateRequestId(req.headers['x-request-id']);
  errorLogger.logError({
    source: 'http-server',
    requestId,
    method: req.method ?? 'UNKNOWN',
    route: sanitizeRouteForLog(req.url ?? '/'),
    status: 500,
    durationMs: 0,
    error: err,
  });
  try {
    if (!res.headersSent) res.setHeader('X-Request-Id', requestId);
    sendJsonFn(res, 500, { error: 'internal-error', requestId });
  } catch {
    // Response socket may already be closed or errored.
  }
}
