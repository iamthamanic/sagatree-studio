/**
 * Shared HTTP request security helpers (bounded body read, strict JSON Content-Type, client IP).
 * Location: server/src/http/request-security.ts
 */
import type { IncomingMessage } from 'node:http';

export function isJsonMediaType(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const mediaType = raw.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json';
}

export function isTrustProxyEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = (env.SAGATREE_TRUST_PROXY || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

export function resolveTrustProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  if (!isTrustProxyEnabled(env)) return 0;
  const raw = Number.parseInt((env.SAGATREE_TRUST_PROXY_HOPS || '').trim(), 10);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 10) return Math.floor(raw);
  return 1;
}

export function resolveClientIpFromHeaders(
  headers: Headers | Record<string, string | string[] | undefined>,
  socketRemoteAddress?: string | null,
  trustProxy: boolean = isTrustProxyEnabled(),
  trustProxyHops: number = trustProxy ? Math.max(1, resolveTrustProxyHops()) : 0,
): string {
  if (trustProxy) {
    const getHeader = (name: string): string | undefined => {
      if (headers instanceof Headers) return headers.get(name) ?? undefined;
      const lower = name.toLowerCase();
      for (const [key, val] of Object.entries(headers)) {
        if (key.toLowerCase() !== lower) continue;
        if (typeof val === 'string') return val;
        if (Array.isArray(val)) return val.join(', ');
      }
      return undefined;
    };
    const fwd = getHeader('x-forwarded-for');
    if (fwd !== undefined) {
      const parts = fwd
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0);
      if (parts.length > 0) {
        // Select from the right side using configured trusted proxy hops so clients
        // cannot spoof their IP by prepending fake entries to X-Forwarded-For (#1494).
        const hops = Number.isFinite(trustProxyHops) && trustProxyHops >= 1 ? Math.floor(trustProxyHops) : 1;
        const idx = Math.max(0, parts.length - hops);
        const trusted = parts[idx];
        if (trusted) return trusted.slice(0, 64);
      }
    } else {
      const realIp = getHeader('x-real-ip')?.trim();
      if (realIp) return realIp.slice(0, 64);
    }
  }
  const socketIp = socketRemoteAddress?.trim();
  return (socketIp || 'unknown').slice(0, 64);
}

export function resolveNodeClientIp(
  req: IncomingMessage,
  trustProxy: boolean = isTrustProxyEnabled(),
  trustProxyHops: number = trustProxy ? Math.max(1, resolveTrustProxyHops()) : 0,
): string {
  return resolveClientIpFromHeaders(
    req.headers,
    req.socket?.remoteAddress,
    trustProxy,
    trustProxyHops,
  );
}

export type BoundedBodyRequest = {
  readonly header: (name: string) => string | undefined;
  readonly raw: { readonly body: ReadableStream<Uint8Array> | null };
};

export async function readBoundedRequestBytes(
  req: BoundedBodyRequest,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: 400 | 413; message: string }> {
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    return { ok: false, status: 413, message: tooLargeMessage };
  }
  const declared = req.header('content-length');
  if (declared && /^\d+$/.test(declared.trim())) {
    const n = Number.parseInt(declared.trim(), 10);
    if (Number.isFinite(n) && n > maxBytes) {
      return { ok: false, status: 413, message: tooLargeMessage };
    }
  }
  const stream = req.raw.body;
  if (!stream) return { ok: true, bytes: new Uint8Array(0) };
  const reader = stream.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, status: 413, message: tooLargeMessage };
        }
        chunks.push(value);
      }
    }
    const merged = Buffer.concat(chunks, total);
    return { ok: true, bytes: new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength) };
  } catch {
    return { ok: false, status: 400, message: 'Ungültiger Request-Body.' };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }
}

export async function readBoundedRequestText(
  req: BoundedBodyRequest,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413; message: string }> {
  const bounded = await readBoundedRequestBytes(req, maxBytes, tooLargeMessage);
  if (!bounded.ok) return bounded;
  return {
    ok: true,
    text: Buffer.from(bounded.bytes.buffer, bounded.bytes.byteOffset, bounded.bytes.byteLength).toString('utf8'),
  };
}

export async function readBoundedFormData(
  req: BoundedBodyRequest,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<{ ok: true; formData: FormData } | { ok: false; status: 400 | 413; message: string }> {
  const contentType = req.header('content-type') ?? '';
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (mediaType !== 'multipart/form-data') {
    return { ok: false, status: 400, message: 'invalid-multipart' };
  }
  const bounded = await readBoundedRequestBytes(req, maxBytes, tooLargeMessage);
  if (!bounded.ok) return bounded;
  try {
    const ownedBody =
      bounded.bytes.byteOffset === 0 && bounded.bytes.byteLength === bounded.bytes.buffer.byteLength
        ? (bounded.bytes as Uint8Array<ArrayBuffer>)
        : new Uint8Array(bounded.bytes);
    const formData = await new Response(ownedBody, {
      headers: { 'content-type': contentType },
    }).formData();
    return { ok: true, formData };
  } catch {
    return { ok: false, status: 400, message: 'invalid-multipart' };
  }
}
