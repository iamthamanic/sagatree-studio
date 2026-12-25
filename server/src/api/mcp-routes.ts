/**
 * Host HTTP routes for the MCP facade + owner-only delegation token management (AIB-08 / #1131).
 * Location: server/src/api/mcp-routes.ts
 *
 * Auth separation (CRITICAL):
 * - POST /api/v1/mcp: STRICTLY `Authorization: Bearer st_mcp_...` (NEVER cookie passthrough, NEVER solo fallback).
 * - /api/v1/mcp/tokens*: STRICTLY Better Auth cookie / solo loopback (NEVER any Authorization header).
 */
import type { Context, Hono } from 'hono';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import {
  MCP_MAX_REQUEST_BYTES,
  getMcpExposableToolIds,
  type McpFacadeUseCases,
} from '../application/mcp/index.ts';
import { isLoopbackHost } from '../auth/solo/index.ts';
import {
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
} from '../modules/ai/index.ts';
import { getConnInfo } from '@hono/node-server/conninfo';
import { authDenyStatus } from './errors.ts';
import { isJsonMediaType, resolveClientIpFromHeaders } from '../http/request-security.ts';

const MCP_FAILED_AUTH_LIMIT_PER_MINUTE = 20;
const MCP_FAILED_AUTH_WINDOW_SECONDS = 60;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

function mcpClientKey(c: Context): string {
  let socketIp: string | null = null;
  try {
    socketIp = getConnInfo(c).remote.address ?? null;
  } catch {
    socketIp = null;
  }
  const ip = resolveClientIpFromHeaders(c.req.raw.headers, socketIp);
  return `mcp-auth-fail:${ip}`;
}

export type McpHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly mcp?: McpFacadeUseCases | null;
};

type JsonBody = Record<string, unknown>;

function isRecord(value: unknown): value is JsonBody {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function contentTypeIsJson(c: Context): boolean {
  return isJsonMediaType(c.req.header('content-type'));
}

function requestHostParts(headers: Headers): { hostname: string; port: string } {
  const raw = (headers.get('host') ?? '').trim().toLowerCase();
  if (!raw) return { hostname: '', port: '' };
  try {
    const parsed = new URL(`http://${raw}`);
    return {
      hostname: normalizeHostname(parsed.hostname),
      port: parsed.port,
    };
  } catch {
    return { hostname: '', port: '' };
  }
}

function normalizeHostname(hostname: string): string {
  const raw = hostname.trim().toLowerCase();
  if (raw.startsWith('[') && raw.endsWith(']')) return raw.slice(1, -1);
  return raw;
}

function soloLoopbackAllowed(headers: Headers): boolean {
  const host = requestHostParts(headers);
  if (!isLoopbackHost(host.hostname)) return false;
  const origin = headers.get('origin');
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!isLoopbackHost(normalizeHostname(parsed.hostname))) return false;
    if (host.port && parsed.port && parsed.port !== host.port) return false;
    return true;
  } catch {
    return false;
  }
}

async function resolveOwnerActor(
  deps: McpHttpDeps,
  headers: Headers,
  body: unknown,
  allowSameOriginRead: boolean,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  // Token management must NEVER accept Authorization Bearer headers (incl. MCP tokens in solo mode).
  const authHeader = headers.get('authorization');
  if (authHeader && authHeader.trim().length > 0) {
    return { ok: false, status: 403, error: 'BEARER_NOT_ALLOWED' };
  }
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead,
    body,
  });
  if (remote.ok) return { ok: true, actor: remote.actor };
  if (deps.hostMode === 'solo' && remote.code === 'AUTH_NOT_CONFIGURED') {
    if (!soloLoopbackAllowed(headers)) {
      return { ok: false, status: 403, error: 'HOST_DENIED' };
    }
    return { ok: true, actor: deps.identity.resolveSoloActor() };
  }
  return { ok: false, status: authDenyStatus(remote.code), error: remote.code };
}

async function readBoundedJsonBody(
  c: Context,
  maxBytes: number,
): Promise<
  | { ok: true; body: unknown }
  | { ok: false; status: number; message: string; rpcCode: number }
> {
  if (!contentTypeIsJson(c)) {
    return {
      ok: false,
      status: 415,
      message: 'Content-Type application/json erforderlich.',
      rpcCode: -32600,
    };
  }
  const declared = c.req.header('content-length');
  if (declared !== undefined && /^\d+$/.test(declared.trim())) {
    const n = Number.parseInt(declared.trim(), 10);
    if (Number.isFinite(n) && n > maxBytes) {
      return { ok: false, status: 413, message: 'Request-Body ist zu groß.', rpcCode: -32600 };
    }
  }
  let rawText = '';
  try {
    const stream = c.req.raw.body;
    if (stream) {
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
            return {
              ok: false,
              status: 413,
              message: 'Request-Body ist zu groß.',
              rpcCode: -32600,
            };
          }
          chunks.push(value);
        }
      }
      rawText = Buffer.concat(chunks.map((u) => Buffer.from(u))).toString('utf8');
    }
  } catch {
    return { ok: false, status: 400, message: 'Ungültiger Request-Body.', rpcCode: -32700 };
  }
  if (!rawText.trim()) {
    return { ok: false, status: 400, message: 'Leerer Request-Body.', rpcCode: -32600 };
  }
  try {
    return { ok: true, body: JSON.parse(rawText) as unknown };
  } catch {
    return { ok: false, status: 400, message: 'Ungültiger JSON-Body.', rpcCode: -32700 };
  }
}

export function mountMcpHttpRoutes(app: Hono, deps: McpHttpDeps): void {
  const mcp = deps.mcp;
  if (!mcp) return;
  const failedAuthStore = createAibertoRateLimitStore();

  // External MCP Streamable HTTP / JSON-RPC 2.0 endpoint (Bearer delegation token ONLY).
  app.post('/api/v1/mcp', async (c) => {
    if (!mcp.isEnabled()) {
      return c.json(
        {
          status: 'disabled',
          code: 'FLAG_DISABLED',
          message: 'MCP-Fassade ist deaktiviert (SAGATREE_MCP_ENABLED).',
        },
        503,
        NO_STORE_HEADERS,
      );
    }
    const authHeader = c.req.header('authorization');
    const token = mcp.authenticateBearer(authHeader);
    if (!token) {
      const failLimit = consumeAibertoAskRateLimit(
        failedAuthStore,
        mcpClientKey(c),
        MCP_FAILED_AUTH_LIMIT_PER_MINUTE,
        MCP_FAILED_AUTH_WINDOW_SECONDS,
      );
      if (!failLimit.ok) {
        return c.json(
          {
            status: 'error',
            code: 'RATE_LIMITED',
            message: 'Zu viele fehlgeschlagene Authentifizierungsversuche. Bitte kurz warten.',
          },
          429,
          { ...NO_STORE_HEADERS, 'Retry-After': String(MCP_FAILED_AUTH_WINDOW_SECONDS) },
        );
      }
      const challenge = authHeader
        ? 'Bearer realm="sagatree-mcp", error="invalid_token"'
        : 'Bearer realm="sagatree-mcp"';
      return c.json(
        {
          status: 'error',
          code: 'UNAUTHENTICATED',
          message: 'Gültiger MCP Delegation-Token (Authorization: Bearer ...) erforderlich.',
        },
        401,
        { 'WWW-Authenticate': challenge, ...NO_STORE_HEADERS },
      );
    }
    const parsed = await readBoundedJsonBody(c, MCP_MAX_REQUEST_BYTES);
    if (!parsed.ok) {
      return c.json(
        {
          jsonrpc: '2.0',
          id: null,
          error: { code: parsed.rpcCode, message: parsed.message },
        },
        parsed.status,
        NO_STORE_HEADERS,
      );
    }
    const handled = await mcp.handleJsonRpc(token, parsed.body);
    if (handled.kind === 'accepted') {
      return c.body(null, 202, NO_STORE_HEADERS);
    }
    return c.json(handled.body, handled.httpStatus, NO_STORE_HEADERS);
  });

  app.all('/api/v1/mcp', (c) =>
    c.json(
      { status: 'error', code: 'METHOD_NOT_ALLOWED', message: 'Nur POST wird unterstützt.' },
      405,
      { Allow: 'POST', ...NO_STORE_HEADERS },
    ),
  );

  // Owner-only token management (Better Auth cookie / solo loopback ONLY — never Authorization header).
  app.get('/api/v1/mcp/tokens', async (c) => {
    const owner = await resolveOwnerActor(deps, c.req.raw.headers, {}, true);
    if (!owner.ok) {
      return c.json(
        { status: 'error', code: owner.error, message: 'Nicht angemeldet.' },
        owner.status,
        { 'Cache-Control': 'no-store' },
      );
    }
    return c.json(
      {
        status: 'ok',
        enabled: mcp.isEnabled(),
        allowedScopes: getMcpExposableToolIds(),
        tokens: mcp.listTokens(owner.actor),
      },
      200,
      { 'Cache-Control': 'no-store' },
    );
  });

  app.post('/api/v1/mcp/tokens', async (c) => {
    // Authenticate BEFORE parsing request body.
    const owner = await resolveOwnerActor(deps, c.req.raw.headers, {}, false);
    if (!owner.ok) {
      return c.json(
        { status: 'error', code: owner.error, message: 'Nicht angemeldet.' },
        owner.status,
        { 'Cache-Control': 'no-store' },
      );
    }
    const parsed = await readBoundedJsonBody(c, 8_000);
    if (!parsed.ok) {
      return c.json(
        { status: 'error', message: parsed.message },
        parsed.status,
        { 'Cache-Control': 'no-store' },
      );
    }
    if (!isRecord(parsed.body)) {
      return c.json(
        { status: 'error', message: 'Ungültiger Request-Body.' },
        400,
        { 'Cache-Control': 'no-store' },
      );
    }
    const created = mcp.createToken(owner.actor, {
      label: parsed.body.label,
      scopes: parsed.body.scopes,
      ttlDays: parsed.body.ttlDays,
    });
    if (!created.ok) {
      return c.json(
        { status: 'error', code: created.code, message: created.message },
        created.httpStatus,
        { 'Cache-Control': 'no-store' },
      );
    }
    return c.json(
      {
        status: 'ok',
        token: created.plaintextToken,
        note: 'Dieser Token wird nur einmal angezeigt. Bitte sicher speichern.',
        record: created.record,
      },
      201,
      { 'Cache-Control': 'no-store' },
    );
  });

  app.delete('/api/v1/mcp/tokens/:tokenId', async (c) => {
    const owner = await resolveOwnerActor(deps, c.req.raw.headers, {}, false);
    if (!owner.ok) {
      return c.json(
        { status: 'error', code: owner.error, message: 'Nicht angemeldet.' },
        owner.status,
        { 'Cache-Control': 'no-store' },
      );
    }
    const tokenId = c.req.param('tokenId').trim();
    if (!tokenId) {
      return c.json(
        { status: 'error', code: 'INVALID_ARGS', message: 'tokenId fehlt.' },
        400,
        { 'Cache-Control': 'no-store' },
      );
    }
    const revoked = mcp.revokeToken(owner.actor, tokenId);
    if (!revoked) {
      return c.json(
        { status: 'error', code: 'NOT_FOUND', message: 'Token nicht gefunden oder bereits widerrufen.' },
        404,
        { 'Cache-Control': 'no-store' },
      );
    }
    return c.json(
      { status: 'ok', tokenId, revoked: true },
      200,
      { 'Cache-Control': 'no-store' },
    );
  });
}
