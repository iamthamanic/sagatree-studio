/**
 * aiberto-mcp-routes — Streamable HTTP MCP + Connection Manager APIs.
 * Location: server/src/api/aiberto-mcp-routes.ts
 *
 * Local-first: loopback preferred; Bearer token binds to aiberto_mcp_connections.
 * Same registry as in-app Aiberto via createAibertoMcpServer.
 */
import type { Hono } from 'hono';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { IdentityPorts } from '../modules/identity/index.ts';
import type { Actor } from '../modules/identity/index.ts';
import type { AibertoToolsUseCases } from '../application/aiberto-tools/index.ts';
import {
  DEFAULT_MCP_PERMISSIONS,
  allowNonLoopbackMcpHttp,
  resolveAibertoMcpRemoteAccess,
  type AibertoMcpActivityHub,
  type AibertoMcpPermissionMode,
  type AibertoMcpRemoteAccessConfig,
  type AibertoMcpStore,
  type AibertoMcpTransport,
} from '../application/aiberto-mcp/index.ts';
import {
  createAibertoMcpServer,
  probeAibertoMcpRoundtrip,
  type AibertoMcpSessionContext,
} from '../mcp/aiberto-mcp-adapter.ts';

export type AibertoMcpHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly aibertoTools: AibertoToolsUseCases;
  readonly mcpStore: AibertoMcpStore;
  readonly mcpActivityHub: AibertoMcpActivityHub;
  /** When false, Streamable HTTP rejects (stdio launcher still documents offline). */
  readonly localMcpHttpEnabled?: boolean;
  /** Optional cloud remote (default off). */
  readonly remoteAccess?: AibertoMcpRemoteAccessConfig;
  /** Absolute install path for bundled Studio MCP launcher when known. */
  readonly bundledMcpLauncherPath?: string | null;
};

function bearerToken(headers: Headers): string | null {
  const raw = headers.get('authorization') ?? headers.get('Authorization');
  if (!raw) return null;
  const m = /^Bearer\s+(\S+)/i.exec(raw.trim());
  return m?.[1] ?? null;
}

function isLoopbackRequest(c: { req: { header: (name: string) => string | undefined; url: string } }): boolean {
  const host = (c.req.header('host') ?? '').split(':')[0]?.toLowerCase() ?? '';
  if (host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1') {
    return true;
  }
  try {
    const u = new URL(c.req.url);
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1';
  } catch {
    return false;
  }
}

async function resolveCookieActor(
  deps: AibertoMcpHttpDeps,
  headers: Headers,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; message: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead: true,
  });
  if (remote.ok) return { ok: true, actor: remote.actor };
  if (deps.hostMode === 'solo') {
    return { ok: true, actor: deps.identity.resolveSoloActor() };
  }
  return { ok: false, status: 401, message: 'Nicht angemeldet.' };
}

function connectionToDto(row: ReturnType<AibertoMcpStore['getConnection']>) {
  if (!row) return null;
  return {
    id: row.id,
    displayName: row.displayName,
    claimedClientType: row.claimedClientType,
    verifiedIdentity: null as string | null,
    transport: row.transport,
    permissions: row.permissions,
    enabled: row.enabled,
    revoked: row.revokedAt != null,
    createdAt: row.createdAt,
    lastSeenAt: row.lastSeenAt,
    lastVerifiedAt: row.lastVerifiedAt,
    configPresent: true,
    connectionLive: false,
  };
}

export function mountAibertoMcpHttpRoutes(app: Hono, deps: AibertoMcpHttpDeps): void {
  const enabled = deps.localMcpHttpEnabled !== false;
  const remote =
    deps.remoteAccess ??
    resolveAibertoMcpRemoteAccess({
      get: (key) => (typeof process !== 'undefined' ? process.env[key] : undefined),
    });
  const envLauncher =
    typeof process !== 'undefined' ? process.env.SAGATREE_MCP_LAUNCHER_PATH?.trim() : undefined;
  const launcherCommand = deps.bundledMcpLauncherPath?.trim() || envLauncher || 'node';
  const usesDevNodeScript = launcherCommand === 'node';
  const launcherArgs = usesDevNodeScript ? ['scripts/aiberto-mcp-stdio.mjs'] : [];

  // --- Connection Manager (cookie session) ---
  app.get('/api/v1/ai/aiberto-mcp/status', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const ownerId = auth.actor.actorId;
    const connections = deps.mcpStore.listConnections(ownerId);
    const activeOps = deps.mcpActivityHub.activeRunCount(ownerId);
    return c.json({
      status: 'ok',
      localHttpEnabled: enabled,
      endpoint: '/mcp',
      loopbackRecommended: true,
      cloudRemoteEnabled: remote.enabled && allowNonLoopbackMcpHttp(remote),
      cloudRemote: {
        enabled: remote.enabled,
        productClaimSupported: remote.productClaimSupported,
        statusMessage: remote.statusMessage,
        publicBaseUrl: remote.publicBaseUrl,
        oauthConfigured: Boolean(
          remote.oauthAuthorizeUrl && remote.oauthTokenUrl && remote.oauthAudience,
        ),
      },
      connectionCount: connections.length,
      enabledConnectionCount: connections.filter((x) => x.enabled && !x.revokedAt).length,
      activeExternalOps: activeOps,
      toolRegistrySource: 'aiberto-tools',
      bundledLauncher: launcherCommand === 'node' ? null : launcherCommand,
    });
  });

  app.get('/api/v1/ai/aiberto-mcp/connections', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const rows = deps.mcpStore.listConnections(auth.actor.actorId).map(connectionToDto);
    return c.json({ status: 'ok', connections: rows });
  });

  app.post('/api/v1/ai/aiberto-mcp/connections', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    const transportRaw = typeof body.transport === 'string' ? body.transport : 'streamable-http';
    const transport: AibertoMcpTransport =
      transportRaw === 'stdio' || transportRaw === 'remote' || transportRaw === 'streamable-http'
        ? transportRaw
        : 'streamable-http';
    const modeRaw = typeof body.mode === 'string' ? body.mode : 'read';
    const mode: AibertoMcpPermissionMode =
      modeRaw === 'write' || modeRaw === 'write-with-approval' || modeRaw === 'read'
        ? modeRaw
        : 'read';
    const created = deps.mcpStore.createConnection({
      ownerUserId: auth.actor.actorId,
      displayName:
        typeof body.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim()
          : 'Externer MCP-Client',
      claimedClientType:
        typeof body.claimedClientType === 'string' ? body.claimedClientType : 'unknown',
      transport,
      permissions: {
        mode,
        projectIds: Array.isArray(body.projectIds)
          ? body.projectIds.filter((x): x is string => typeof x === 'string')
          : [],
      },
    });
    return c.json(
      {
        status: 'ok',
        connection: connectionToDto(created.connection),
        /** Shown once — store hash only afterward. */
        token: created.tokenPlaintext,
        manualConfig: {
          streamableHttp: {
            url: 'http://127.0.0.1:<host-port>/mcp',
            headers: { Authorization: `Bearer ${created.tokenPlaintext}` },
          },
          stdio: {
            command: launcherCommand,
            args: launcherArgs,
            env: {
              SAGATREE_MCP_TOKEN: created.tokenPlaintext,
              SAGATREE_MCP_URL: 'http://127.0.0.1:<host-port>/mcp',
            },
          },
        },
      },
      201,
    );
  });

  app.patch('/api/v1/ai/aiberto-mcp/connections/:id', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const id = c.req.param('id');
    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    if (typeof body.enabled === 'boolean') {
      if (!deps.mcpStore.setEnabled(auth.actor.actorId, id, body.enabled)) {
        return c.json({ status: 'error', message: 'Verbindung nicht gefunden.' }, 404);
      }
    }
    if (typeof body.mode === 'string') {
      const mode: AibertoMcpPermissionMode =
        body.mode === 'write' || body.mode === 'write-with-approval' || body.mode === 'read'
          ? body.mode
          : 'read';
      const existing = deps.mcpStore.getConnection(id);
      if (!existing || existing.ownerUserId !== auth.actor.actorId) {
        return c.json({ status: 'error', message: 'Verbindung nicht gefunden.' }, 404);
      }
      deps.mcpStore.updatePermissions(auth.actor.actorId, id, {
        mode,
        projectIds: existing.permissions.projectIds,
      });
    }
    return c.json({ status: 'ok', connection: connectionToDto(deps.mcpStore.getConnection(id)) });
  });

  app.delete('/api/v1/ai/aiberto-mcp/connections/:id', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const id = c.req.param('id');
    if (!deps.mcpStore.revoke(auth.actor.actorId, id)) {
      return c.json({ status: 'error', message: 'Verbindung nicht gefunden.' }, 404);
    }
    return c.json({ status: 'ok', revoked: true });
  });

  app.post('/api/v1/ai/aiberto-mcp/connections/:id/test', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const id = c.req.param('id');
    const conn = deps.mcpStore.getConnection(id);
    if (!conn || conn.ownerUserId !== auth.actor.actorId || conn.revokedAt) {
      return c.json({ status: 'error', message: 'Verbindung nicht gefunden.' }, 404);
    }
    const probe = await probeAibertoMcpRoundtrip({
      tools: deps.aibertoTools,
      actor: auth.actor,
    });
    if (probe.ok) deps.mcpStore.markVerified(id);
    return c.json({
      status: probe.ok ? 'ok' : 'error',
      verified: probe.ok,
      toolCount: probe.toolCount,
      message: probe.message,
      note: 'Test nutzt Host-Actor + Registry (nicht den externen Client-Prozess).',
    });
  });

  app.get('/api/v1/ai/aiberto-mcp/activity', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const events = deps.mcpStore.listActivity(auth.actor.actorId, 50);
    return c.json({
      status: 'ok',
      activeExternalOps: deps.mcpActivityHub.activeRunCount(auth.actor.actorId),
      events,
    });
  });

  app.get('/api/v1/ai/aiberto-mcp/activity/stream', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    const ownerId = auth.actor.actorId;
    let unsubscribe: (() => void) | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        const send = (payload: unknown) => {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };
        send({
          type: 'hello',
          activeExternalOps: deps.mcpActivityHub.activeRunCount(ownerId),
        });
        unsubscribe = deps.mcpActivityHub.subscribe(ownerId, (event) => {
          send({ type: 'activity', event });
        });
      },
      cancel() {
        unsubscribe?.();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  });

  app.get('/api/v1/ai/aiberto-mcp/manual-config', async (c) => {
    const auth = await resolveCookieActor(deps, c.req.raw.headers);
    if (!auth.ok) return c.json({ status: 'error', message: auth.message }, auth.status);
    return c.json({
      status: 'ok',
      clients: [
        {
          id: 'cursor',
          name: 'Cursor',
          transport: 'stdio',
          status: 'supported-manual',
          note: 'MCP-Server in Cursor Settings eintragen (stdio launcher + Token).',
        },
        {
          id: 'claude-desktop',
          name: 'Claude Desktop',
          transport: 'stdio',
          status: 'supported-manual',
          note: 'claude_desktop_config.json — manuell; Auto-Write nur nach Zustimmung.',
        },
        {
          id: 'claude-code',
          name: 'Claude Code',
          transport: 'http',
          status: 'supported-manual',
          note: 'claude mcp add --transport http … /mcp + Authorization Bearer.',
        },
        {
          id: 'codex-cli',
          name: 'Codex CLI',
          transport: 'stdio',
          status: 'not-tested',
          note: 'codex binary not present in this environment at last verification.',
        },
        {
          id: 'gemini-cli',
          name: 'Gemini CLI',
          transport: 'http',
          status: 'supported-manual',
          note: 'gemini mcp add -t http … /mcp -H Authorization.',
        },
        {
          id: 'chatgpt',
          name: 'ChatGPT',
          transport: 'remote',
          status: remote.productClaimSupported ? 'supported-manual' : 'not-supported',
          note: remote.statusMessage,
        },
        {
          id: 'unknown',
          name: 'Universeller MCP-Client',
          transport: 'streamable-http',
          status: 'supported-manual',
          note: 'Beliebiger MCP-Client: Streamable HTTP auf 127.0.0.1 + Bearer-Token.',
        },
      ],
      permissionsDefault: DEFAULT_MCP_PERMISSIONS,
    });
  });

  // --- Streamable HTTP MCP endpoint (Bearer connection token) ---
  app.all('/mcp', async (c) => {
    if (!enabled) {
      return c.json(
        { jsonrpc: '2.0', error: { code: -32000, message: 'Local MCP HTTP disabled' }, id: null },
        503,
      );
    }
    if (!isLoopbackRequest(c) && !allowNonLoopbackMcpHttp(remote)) {
      return c.json(
        {
          jsonrpc: '2.0',
          error: {
            code: -32000,
            message:
              'MCP HTTP is loopback-only by default (DNS-rebinding / remote bind denied). Enable SAGATREE_MCP_CLOUD_REMOTE with OAuth + public relay to allow remote.',
          },
          id: null,
        },
        403,
      );
    }
    const token = bearerToken(c.req.raw.headers);
    if (!token) {
      return c.json(
        { jsonrpc: '2.0', error: { code: -32001, message: 'Bearer token required' }, id: null },
        401,
      );
    }
    const connection = deps.mcpStore.findByToken(token);
    if (!connection) {
      return c.json(
        { jsonrpc: '2.0', error: { code: -32001, message: 'Invalid or revoked token' }, id: null },
        401,
      );
    }

    // Actor is the connection owner — never the client's claimed identity.
    const solo = deps.identity.resolveSoloActor();
    const actor: Actor =
      connection.ownerUserId === solo.actorId
        ? solo
        : {
            kind: 'remote-account',
            actorId: connection.ownerUserId,
            sessionId: `mcp:${connection.id}`,
            email: null,
            linkedSoloActorIds: [],
          };

    const sessionRef: AibertoMcpSessionContext = {
      connection,
      transport: 'streamable-http',
    };

    const mcpServer = createAibertoMcpServer({
      tools: deps.aibertoTools,
      resolveActor: () => actor,
      resolveSession: () => sessionRef,
      activityStore: deps.mcpStore,
      activityHub: deps.mcpActivityHub,
    });

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    await mcpServer.connect(transport);

    let parsedBody: unknown;
    if (c.req.method === 'POST') {
      try {
        parsedBody = await c.req.json();
      } catch {
        parsedBody = undefined;
      }
    }

    const response = await transport.handleRequest(c.req.raw, { parsedBody });
    return response;
  });
}
