/**
 * Cookie-profile Better Auth Node handler wrapper.
 * Hard-denies JWT issuance and strips browser-readable session bearers.
 * Location: server/src/auth/wrap-auth-handler.ts
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveNodeClientIp } from '../http/request-security.ts';

const SESSION_BEARER_KEYS = new Set([
  'token',
  'sessionToken',
  'accessToken',
  'refreshToken',
  'idToken',
]);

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
  if (Array.isArray(headers)) {
    const out = [...headers];
    for (let i = out.length - 2; i >= 0; i -= 2) {
      if (String(out[i]).toLowerCase() === 'set-auth-token') out.splice(i, 2);
    }
    return out;
  }
  const out = { ...headers };
  for (const key of Object.keys(out)) {
    if (key.toLowerCase() === 'set-auth-token') delete out[key];
  }
  return out;
}

export type NodeAuthHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

const AUTH_RATE_WINDOW_MS = 60_000;
const AUTH_RATE_MAX_BUCKETS = 2000;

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

function isRateLimitedAuthPath(method: string | undefined, pathname: string): boolean {
  if ((method ?? 'GET').toUpperCase() !== 'POST') return false;
  const normalized = pathname.toLowerCase();
  return RATE_LIMITED_AUTH_PREFIXES.some((prefix) =>
    prefix.endsWith('/')
      ? normalized.startsWith(prefix)
      : normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

function pruneExpiredAuthBuckets(buckets: Map<string, number[]>, cutoff: number): void {
  for (const [k, timestamps] of buckets) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) buckets.delete(k);
    else if (active.length !== timestamps.length) buckets.set(k, active);
  }
}

/**
 * Wrap Better Auth's toNodeHandler for the cookie-only profile.
 * `/api/auth/token` is always 404 JWT_ISSUANCE_DISABLED (not UA/Origin sniffing).
 * Enforces per-IP sliding-window rate limiting on auth POST mutations.
 */
export function wrapCookieAuthHandler(
  handler: NodeAuthHandler,
  origin: string,
  options?: { readonly rateLimitMax?: number; readonly now?: () => number },
): NodeAuthHandler {
  const buckets = new Map<string, number[]>();
  const nowFn = options?.now ?? (() => Date.now());

  return (request, response) => {
    const maxPerWindow = options?.rateLimitMax ?? resolveAuthRateLimitMax();
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', origin).pathname;
    } catch {
      const body = JSON.stringify({ error: { code: 'INVALID_REQUEST_TARGET' } });
      response.writeHead(400, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(body),
      });
      response.end(body);
      return;
    }
    if (pathname === '/api/auth/token' || pathname.startsWith('/api/auth/token/')) {
      const body = JSON.stringify({ error: { code: 'JWT_ISSUANCE_DISABLED' } });
      response.writeHead(404, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(body),
      });
      response.end(body);
      return;
    }

    if (isRateLimitedAuthPath(request.method, pathname)) {
      const now = nowFn();
      const cutoff = now - AUTH_RATE_WINDOW_MS;
      const key = resolveNodeClientIp(request);
      const existing = buckets.get(key) ?? [];
      const active = existing.filter((t) => t > cutoff);
      if (active.length >= maxPerWindow) {
        // Move active throttled bucket to tail (LRU).
        buckets.delete(key);
        buckets.set(key, active);
        const body = JSON.stringify({ error: { code: 'RATE_LIMITED' } });
        response.writeHead(429, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          'retry-after': String(Math.ceil(AUTH_RATE_WINDOW_MS / 1000)),
          'content-length': Buffer.byteLength(body),
        });
        response.end(body);
        return;
      }
      if (!buckets.has(key) && buckets.size >= AUTH_RATE_MAX_BUCKETS) {
        pruneExpiredAuthBuckets(buckets, cutoff);
        if (buckets.size >= AUTH_RATE_MAX_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) buckets.delete(oldestKey);
        }
      }
      active.push(now);
      buckets.delete(key);
      buckets.set(key, active);
    }

    const setHeader = response.setHeader.bind(response);
    response.setHeader = ((name: string, value: number | string | readonly string[]) => {
      if (String(name).toLowerCase() === 'set-auth-token') return response;
      return setHeader(name, value);
    }) as typeof response.setHeader;

    const writeHead = response.writeHead.bind(response);
    response.writeHead = ((
      statusCode: number,
      reasonOrHeaders?: string | Record<string, unknown> | Array<unknown>,
      maybeHeaders?: Record<string, unknown> | Array<unknown>,
    ) => {
      if (typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null) {
        return writeHead(
          statusCode,
          scrubAuthResponseHeaders(reasonOrHeaders) as Parameters<typeof writeHead>[1],
        );
      }
      if (typeof maybeHeaders === 'object' && maybeHeaders !== null) {
        return writeHead(
          statusCode,
          reasonOrHeaders as string,
          scrubAuthResponseHeaders(maybeHeaders) as Parameters<typeof writeHead>[2],
        );
      }
      return writeHead(statusCode, reasonOrHeaders as string | undefined);
    }) as typeof response.writeHead;

    const chunks: Buffer[] = [];
    const write = response.write.bind(response);
    const end = response.end.bind(response);
    response.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
      if (chunk) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(chunk as string | ArrayBuffer, typeof encoding === 'string' ? encoding as BufferEncoding : undefined),
        );
      }
      if (typeof encoding === 'function') (encoding as () => void)();
      else if (typeof cb === 'function') (cb as () => void)();
      return true;
    }) as typeof response.write;

    response.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
      if (typeof chunk !== 'function' && chunk) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(chunk as string | ArrayBuffer, typeof encoding === 'string' ? encoding as BufferEncoding : undefined),
        );
      }
      const callback =
        typeof chunk === 'function'
          ? (chunk as () => void)
          : typeof encoding === 'function'
            ? (encoding as () => void)
            : (cb as (() => void) | undefined);
      let body = Buffer.concat(chunks);
      try {
        const parsed: unknown = JSON.parse(body.toString('utf8'));
        stripSessionBearerFields(parsed);
        body = Buffer.from(JSON.stringify(parsed));
        if (response.getHeader('content-length') !== undefined) {
          setHeader('content-length', Buffer.byteLength(body));
        }
      } catch {
        // Non-JSON Better Auth responses pass through unchanged.
      }
      return end(body, callback);
    }) as typeof response.end;

    // Propagate rejections to the request boundary (never discard the promise).
    return handler(request, response);
  };
}
