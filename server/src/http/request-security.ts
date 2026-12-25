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

export function resolveClientIpFromHeaders(
  headers: Headers | Record<string, string | string[] | undefined>,
  socketRemoteAddress?: string | null,
  trustProxy: boolean = isTrustProxyEnabled(),
): string {
  if (trustProxy) {
    const getHeader = (name: string): string | undefined => {
      if (headers instanceof Headers) return headers.get(name) ?? undefined;
      const val = headers[name];
      return typeof val === 'string' ? val : Array.isArray(val) ? val[0] : undefined;
    };
    const fwd = getHeader('x-forwarded-for');
    const firstFwd = fwd?.split(',', 1)[0]?.trim();
    if (firstFwd) return firstFwd.slice(0, 64);
    const realIp = getHeader('x-real-ip')?.trim();
    if (realIp) return realIp.slice(0, 64);
  }
  const socketIp = socketRemoteAddress?.trim();
  return (socketIp || 'unknown').slice(0, 64);
}

export function resolveNodeClientIp(
  req: IncomingMessage,
  trustProxy: boolean = isTrustProxyEnabled(),
): string {
  return resolveClientIpFromHeaders(req.headers, req.socket?.remoteAddress, trustProxy);
}

export async function readBoundedRequestText(
  req: {
    readonly header: (name: string) => string | undefined;
    readonly raw: { readonly body: ReadableStream<Uint8Array> | null };
  },
  maxBytes: number,
  tooLargeMessage: string,
): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413; message: string }> {
  const declared = req.header('content-length');
  if (declared && /^\d+$/.test(declared.trim())) {
    const n = Number.parseInt(declared.trim(), 10);
    if (Number.isFinite(n) && n > maxBytes) {
      return { ok: false, status: 413, message: tooLargeMessage };
    }
  }
  try {
    const stream = req.raw.body;
    if (!stream) return { ok: true, text: '' };
    const reader = stream.getReader();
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
    return {
      ok: true,
      text: Buffer.concat(chunks).toString('utf8'),
    };
  } catch {
    return { ok: false, status: 400, message: 'Ungültiger Request-Body.' };
  }
}
