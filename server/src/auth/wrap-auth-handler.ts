/**
 * Cookie-profile Better Auth Node handler wrapper.
 * Hard-denies JWT issuance, strips browser-readable session bearers, and enforces
 * durable SQLite per-IP rate limiting + per-account sign-in lockout (#1494).
 * Location: server/src/auth/wrap-auth-handler.ts
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { PassThrough } from 'node:stream';
import { isJsonMediaType, resolveNodeClientIp } from '../http/request-security.ts';
import type { HostDatabase } from '../persistence/open-database.ts';
import {
  AUTH_LOCKOUT_BASE_MS,
  AUTH_LOCKOUT_THRESHOLD,
  AUTH_RATE_WINDOW_MS,
  createAuthRateLimitStore,
  normalizeAuthAccountKey,
  type AuthRateLimitStore,
} from './auth-rate-limit-store.ts';

const SESSION_BEARER_KEYS = new Set([
  'token',
  'sessionToken',
  'accessToken',
  'refreshToken',
  'idToken',
]);

const MAX_SIGN_IN_INSPECT_BYTES = 16 * 1024;
const MAX_AUTH_RESPONSE_BYTES = 1 * 1024 * 1024;

export function stripSessionBearerFields(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) stripSessionBearerFields(item);
    return;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (SESSION_BEARER_KEYS.has(key) && typeof record[key] === 'string') {
      delete record[key];
    } else {
      stripSessionBearerFields(record[key]);
    }
  }
}

function scrubAuthResponseHeaders(
  headers: Record<string, unknown> | Array<unknown>,
): Record<string, unknown> | Array<unknown> {
  const drop = (k: string) =>
    k === 'set-auth-token' || k === 'content-length' || k === 'transfer-encoding';
  if (Array.isArray(headers)) {
    const out = [...headers];
    for (let i = out.length - 2; i >= 0; i -= 2) {
      if (drop(String(out[i]).toLowerCase())) out.splice(i, 2);
    }
    return out;
  }
  const out = { ...headers };
  for (const key of Object.keys(out)) {
    if (drop(key.toLowerCase())) delete out[key];
  }
  return out;
}

export type NodeAuthHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

function resolveAuthRateLimitMax(): number {
  const raw = Number.parseInt(process.env.SAGATREE_AUTH_RATE_LIMIT_MAX || '', 10);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 1000) return Math.floor(raw);
  return process.env.NODE_ENV === 'production' ? 15 : 30;
}

const RATE_LIMITED_AUTH_PREFIXES = [
  '/api/auth/sign-in',
  '/api/auth/sign-up',
  '/api/auth/forget-password',
  '/api/auth/request-password-reset',
  '/api/auth/reset-password',
  '/api/auth/change-password',
  '/api/auth/change-email',
  '/api/auth/send-verification-email',
  '/api/auth/email-otp/',
  '/api/auth/phone-number/request-password-reset',
] as const;

function normalizeAuthPathname(rawPathname: string): string | null {
  let decoded = rawPathname;
  for (let i = 0; i < 3; i += 1) {
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      return null;
    }
    if (next === decoded) break;
    decoded = next;
  }
  const segments: string[] = [];
  for (const seg of decoded.replace(/\/{2,}/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') segments.pop();
    else segments.push(seg);
  }
  return `/${segments.join('/')}`.toLowerCase();
}

function isRateLimitedAuthPath(method: string | undefined, normalizedPathname: string): boolean {
  if ((method ?? 'GET').toUpperCase() !== 'POST') return false;
  return RATE_LIMITED_AUTH_PREFIXES.some((prefix) =>
    prefix.endsWith('/')
      ? normalizedPathname.startsWith(prefix)
      : normalizedPathname === prefix || normalizedPathname.startsWith(`${prefix}/`),
  );
}

/** Strict credential sign-in endpoint eligible for account lockout counting/reset (#1494 H1). */
function isEmailSignInPostPath(method: string | undefined, normalizedPathname: string): boolean {
  if ((method ?? 'GET').toUpperCase() !== 'POST') return false;
  return normalizedPathname === '/api/auth/sign-in/email';
}

function writeJsonError(
  response: ServerResponse,
  status: number,
  code: string,
  extraHeaders: Record<string, string> = {},
): void {
  const body = JSON.stringify({ error: { code } });
  response.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    ...extraHeaders,
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

function writeRateLimited(response: ServerResponse, retryAfterSec: number): void {
  writeJsonError(response, 429, 'RATE_LIMITED', {
    'retry-after': String(Math.max(1, Math.ceil(retryAfterSec))),
  });
}

function readHeaderValue(headers: IncomingMessage['headers'], name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, raw] of Object.entries(headers)) {
    if (k.toLowerCase() !== lower) continue;
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) return raw[0];
  }
  return undefined;
}

/**
 * Buffers up to MAX_SIGN_IN_INSPECT_BYTES from a JSON sign-in POST.
 * Rejects payloads > 16 KiB with `tooLarge: true` so attackers cannot bypass
 * per-account lockout via padded bodies or trigger pipe() error crashes (#1494).
 */
async function readBoundedSignInRequest(request: IncomingMessage): Promise<
  | { readonly ok: true; readonly req: IncomingMessage; readonly email: string | null }
  | { readonly ok: false; readonly status: 400 | 413; readonly code: string }
> {
  const contentType = readHeaderValue(request.headers, 'content-type');
  if (!isJsonMediaType(contentType)) {
    return { ok: true, req: request, email: null };
  }
  const declared = readHeaderValue(request.headers, 'content-length');
  if (declared && /^\d+$/.test(declared.trim())) {
    const n = Number.parseInt(declared.trim(), 10);
    if (Number.isFinite(n) && n > MAX_SIGN_IN_INSPECT_BYTES) {
      return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE' };
    }
  }

  const chunks: Buffer[] = [];
  let total = 0;
  let exceeded = false;
  let streamFailed = false;
  let ended = false;
  if (!request.readableEnded && !request.destroyed) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        request.off('data', onData);
        request.off('end', onEnd);
        request.off('error', onError);
        request.off('close', onClose);
        resolve();
      };
      const onData = (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.byteLength;
        if (total > MAX_SIGN_IN_INSPECT_BYTES) {
          exceeded = true;
          finish();
          if (typeof request.resume === 'function') request.resume();
          return;
        }
        chunks.push(buf);
      };
      const onEnd = () => {
        ended = true;
        finish();
      };
      const onError = () => {
        streamFailed = true;
        finish();
      };
      const onClose = () => {
        if (!ended && !exceeded) streamFailed = true;
        finish();
      };
      request.on('data', onData);
      request.on('end', onEnd);
      request.on('error', onError);
      request.on('close', onClose);
    });
  } else if (request.destroyed && !request.readableEnded) {
    streamFailed = true;
  }

  if (exceeded) {
    return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE' };
  }
  if (streamFailed) {
    return { ok: false, status: 400, code: 'INVALID_REQUEST_BODY' };
  }

  const payload = Buffer.concat(chunks);
  const cleanHeaders: Record<string, string | string[] | undefined> = {};
  for (const [k, v] of Object.entries(request.headers)) {
    const lower = k.toLowerCase();
    if (lower === 'transfer-encoding' || lower === 'content-length') continue;
    cleanHeaders[k] = v;
  }
  cleanHeaders['content-length'] = String(payload.byteLength);
  const replay = new PassThrough();
  const proxy = Object.assign(replay, {
    method: request.method,
    url: request.url,
    headers: cleanHeaders,
    rawHeaders: request.rawHeaders,
    socket: request.socket,
    httpVersion: request.httpVersion,
    httpVersionMajor: request.httpVersionMajor,
    httpVersionMinor: request.httpVersionMinor,
    complete: true,
  }) as unknown as IncomingMessage;
  replay.end(payload);

  let email: string | null = null;
  try {
    const parsed: unknown = JSON.parse(payload.toString('utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      email = normalizeAuthAccountKey((parsed as Record<string, unknown>).email);
    }
  } catch {
    email = null;
  }
  return { ok: true, req: proxy, email };
}

export type WrapCookieAuthHandlerOptions = {
  readonly rateLimitMax?: number;
  readonly now?: () => number;
  readonly db?: HostDatabase | null;
  readonly store?: AuthRateLimitStore;
  readonly lockoutThreshold?: number;
  readonly baseLockoutMs?: number;
};

/**
 * Wrap Better Auth's toNodeHandler for the cookie-only profile.
 * `/api/auth/token` is always 404 JWT_ISSUANCE_DISABLED (not UA/Origin sniffing).
 * Enforces durable per-IP rate limiting and per-account sign-in lockout when `db` is supplied.
 */
export function wrapCookieAuthHandler(
  handler: NodeAuthHandler,
  origin: string,
  options?: WrapCookieAuthHandlerOptions,
): NodeAuthHandler {
  const nowFn = options?.now ?? (() => Date.now());
  const store =
    options?.store ??
    createAuthRateLimitStore({
      db: options?.db ?? null,
      windowMs: AUTH_RATE_WINDOW_MS,
      lockoutThreshold: options?.lockoutThreshold ?? AUTH_LOCKOUT_THRESHOLD,
      baseLockoutMs: options?.baseLockoutMs ?? AUTH_LOCKOUT_BASE_MS,
    });

  return async (request, response) => {
    const maxPerWindow = options?.rateLimitMax ?? resolveAuthRateLimitMax();
    let pathname: string | null;
    try {
      const rawUrl = request.url ?? '/';
      const anchored = rawUrl.startsWith('//') ? `/${rawUrl.replace(/^\/+/, '')}` : rawUrl;
      pathname = normalizeAuthPathname(new URL(anchored, origin).pathname);
    } catch {
      writeJsonError(response, 400, 'INVALID_REQUEST_TARGET');
      return;
    }
    if (pathname === null) {
      writeJsonError(response, 400, 'INVALID_REQUEST_TARGET');
      return;
    }
    if (pathname === '/api/auth/token' || pathname.startsWith('/api/auth/token/')) {
      writeJsonError(response, 404, 'JWT_ISSUANCE_DISABLED');
      return;
    }

    const now = nowFn();
    if (isRateLimitedAuthPath(request.method, pathname)) {
      let ipDecision: { allowed: true } | { allowed: false; retryAfterSec: number } = {
        allowed: true,
      };
      try {
        ipDecision = store.checkAndConsumeIp(resolveNodeClientIp(request), maxPerWindow, now);
      } catch {
        writeJsonError(response, 503, 'AUTH_THROTTLE_UNAVAILABLE');
        return;
      }
      if (!ipDecision.allowed) {
        writeRateLimited(response, ipDecision.retryAfterSec);
        return;
      }
    }

    let forwardRequest = request;
    let signInEmail: string | null = null;
    if (isEmailSignInPostPath(request.method, pathname)) {
      const inspected = await readBoundedSignInRequest(request);
      if (!inspected.ok) {
        writeJsonError(response, inspected.status, inspected.code);
        return;
      }
      forwardRequest = inspected.req;
      signInEmail = inspected.email;
      if (signInEmail) {
        let lockDecision: { allowed: true } | { allowed: false; retryAfterSec: number } = {
          allowed: true,
        };
        try {
          lockDecision = store.checkAccountLockout(signInEmail, nowFn());
        } catch {
          writeJsonError(response, 503, 'AUTH_THROTTLE_UNAVAILABLE');
          return;
        }
        if (!lockDecision.allowed) {
          writeRateLimited(response, lockDecision.retryAfterSec);
          return;
        }
      }
    }

    let recordedOutcome = false;
    const recordOutcome = () => {
      if (recordedOutcome || !signInEmail) return;
      recordedOutcome = true;
      const status = response.statusCode ?? 200;
      try {
        if (status >= 200 && status < 300) {
          store.resetAccountFailures(signInEmail);
        } else if (status === 401) {
          // Only genuine credential failures increment lockout (prevents 400/403/404 DoS lockout, #1494 H1).
          store.recordAccountFailure(signInEmail, nowFn());
        }
      } catch {
        // Never hang the HTTP response if SQLite is momentarily busy during outcome recording.
      }
    };

    const setHeader = response.setHeader.bind(response);
    response.setHeader = ((name: string, value: number | string | readonly string[]) => {
      const lower = String(name).toLowerCase();
      if (lower === 'set-auth-token' || lower === 'content-length' || lower === 'transfer-encoding') {
        return response;
      }
      return setHeader(name, value);
    }) as typeof response.setHeader;

    let deferredStatus: number | null = null;
    let deferredReason: string | undefined;
    let deferredHeaders: Record<string, unknown> | Array<unknown> | undefined;
    const writeHead = response.writeHead.bind(response);
    response.writeHead = ((
      statusCode: number,
      reasonOrHeaders?: string | Record<string, unknown> | Array<unknown>,
      maybeHeaders?: Record<string, unknown> | Array<unknown>,
    ) => {
      response.statusCode = statusCode;
      deferredStatus = statusCode;
      if (typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null) {
        deferredReason = undefined;
        deferredHeaders = scrubAuthResponseHeaders(reasonOrHeaders);
      } else {
        deferredReason = reasonOrHeaders;
        deferredHeaders =
          typeof maybeHeaders === 'object' && maybeHeaders !== null
            ? scrubAuthResponseHeaders(maybeHeaders)
            : undefined;
      }
      return response;
    }) as typeof response.writeHead;

    const chunks: Buffer[] = [];
    let responseBytes = 0;
    let responseTooLarge = false;
    const end = response.end.bind(response);
    response.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
      if (chunk && !responseTooLarge) {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(
              chunk as string | ArrayBuffer,
              typeof encoding === 'string' ? (encoding as BufferEncoding) : undefined,
            );
        responseBytes += buf.byteLength;
        if (responseBytes > MAX_AUTH_RESPONSE_BYTES) {
          responseTooLarge = true;
          chunks.length = 0;
        } else {
          chunks.push(buf);
        }
      }
      if (typeof encoding === 'function') (encoding as () => void)();
      else if (typeof cb === 'function') (cb as () => void)();
      return true;
    }) as typeof response.write;

    response.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
      if (typeof chunk !== 'function' && chunk && !responseTooLarge) {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(
              chunk as string | ArrayBuffer,
              typeof encoding === 'string' ? (encoding as BufferEncoding) : undefined,
            );
        responseBytes += buf.byteLength;
        if (responseBytes > MAX_AUTH_RESPONSE_BYTES) {
          responseTooLarge = true;
          chunks.length = 0;
        } else {
          chunks.push(buf);
        }
      }
      const callback =
        typeof chunk === 'function'
          ? (chunk as () => void)
          : typeof encoding === 'function'
            ? (encoding as () => void)
            : (cb as (() => void) | undefined);
      if (responseTooLarge && !response.headersSent) {
        const errBody = Buffer.from(JSON.stringify({ error: { code: 'AUTH_RESPONSE_TOO_LARGE' } }));
        writeHead(502, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(errBody),
        });
        return end(errBody, callback);
      }
      let body = Buffer.concat(chunks);
      const status = deferredStatus ?? response.statusCode ?? 200;
      const isNoBody = request.method === 'HEAD' || status === 204 || status === 304;
      const hasContentEncoding = Boolean(response.getHeader?.('content-encoding'));
      if (!isNoBody && !hasContentEncoding) {
        try {
          const parsed: unknown = JSON.parse(body.toString('utf8'));
          stripSessionBearerFields(parsed);
          body = Buffer.from(JSON.stringify(parsed));
        } catch {
          // Non-JSON Better Auth responses pass through unchanged.
        }
      }
      recordOutcome();
      if (!response.headersSent && !isNoBody) {
        setHeader('content-length', Buffer.byteLength(body));
      }
      if (!response.headersSent) {
        const finalStatus = deferredStatus ?? response.statusCode ?? 200;
        if (deferredHeaders !== undefined && deferredReason !== undefined) {
          writeHead(
            finalStatus,
            deferredReason,
            deferredHeaders as Parameters<typeof writeHead>[2],
          );
        } else if (deferredHeaders !== undefined) {
          writeHead(finalStatus, deferredHeaders as Parameters<typeof writeHead>[1]);
        } else if (deferredReason !== undefined) {
          writeHead(finalStatus, deferredReason);
        } else {
          writeHead(finalStatus);
        }
      }
      return end(body, callback);
    }) as typeof response.end;

    // Propagate rejections to the request boundary (never discard the promise).
    return handler(forwardRequest, response);
  };
}
