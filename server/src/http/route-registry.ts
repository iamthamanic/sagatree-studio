/**
 * HTTP route registry — composition entry mounting Hono + Better Auth.
 * Location: server/src/http/route-registry.ts
 *
 * GATE-03 Variant B: Hono owns typed HTTP; Better Auth keeps `/api/auth/*`.
 * MIG-021 mounts authorized session-room join/resync on the Hono app.
 * Credentialed CORS + remote ping auth from MIG-014/015 hardening.
 *
 * MIG-414/#830: Edge `main` dispatcher isolated-contract lives in
 * `./edge-main-dispatcher.ts` (re-exported below). Public `/functions/v1/*`
 * host cutover stays unauthorized — live Edge `main` remains the mount.
 */
export {
  EDGE_MAIN_DISPATCHER_STATUS,
  EDGE_MAIN_PUBLIC_ACTIVATION_AUTHORIZED,
  EDGE_MAIN_WORKER_MEMORY_LIMIT_MB,
  EDGE_MAIN_WORKER_TIMEOUT_MS,
  describeEdgeMainLegacyDefects,
  dispatchEdgeMainRequest,
  evaluatePostDispatcherWorkerAuth,
  isHostEdgeDispatcherAllowed,
  resolveEdgeMainServiceName,
  toEdgeMainWorkerPathname,
} from './edge-main-dispatcher.ts';
export {
  BETTER_AUTH_PREFIX_POLICY,
  HOST_ROUTE_SECURITY_POLICIES,
  validateRouteSecurityCoverage,
  type RouteAccessMode,
  type RouteRateLimitProfile,
  type RouteSecurityPolicy,
} from './route-security-policy.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthRateLimitStore } from '../auth/index.ts';
import { isTrustProxyEnabled } from './request-security.ts';
import {
  elapsedMsSince,
  resolveOrCreateRequestId,
  sanitizeRouteForLog,
  type HostErrorLogger,
} from './host-error-logger.ts';
import { getRequestListener } from '@hono/node-server';
import type { createHealthUseCase } from '../application/health/index.ts';
import type { TransportUseCase } from '../application/transport/index.ts';
import type { createAiProviderCredentialsUseCases } from '../application/ai-provider-credentials/index.ts';
import type { createOllamaSettingsUseCases } from '../application/ollama-settings/index.ts';
import type { CharacterLoreUseCases } from '../application/character-lore/index.ts';
import type { AibertoAskUseCases } from '../application/aiberto-ask/index.ts';
import type { OpsPorts } from '../modules/ops/index.ts';
import type { PermissionsPorts } from '../modules/permissions/index.ts';
import type { IdentityPorts } from '../modules/identity/index.ts';
import type { CharacterPorts } from '../modules/character/index.ts';
import type { WorldPorts } from '../modules/world/index.ts';
import type { NpcCreaturePorts } from '../modules/npc-creature/index.ts';
import type { LookProfilePorts } from '../modules/look/index.ts';
import type { InventoryPorts } from '../modules/inventory/index.ts';
import type { ProjectPorts } from '../modules/project/index.ts';
import type { SessionInfraPorts } from '../modules/session/index.ts';
import type { ProjectInfraPorts } from '../application/project-infra/index.ts';
import type { SagaInfraPorts } from '../application/saga-infra/index.ts';
import type { AssetPorts } from '../assets/index.ts';
import type { MarketplacePorts } from '../modules/marketplace/index.ts';
import type { RulesetPorts } from '../modules/rulesets/index.ts';
import type { UserProfilePorts } from '../modules/user-profile/index.ts';
import type { LobbyReadyHub, RealtimeSessionRooms, RuntimeStreamHub } from '../realtime/index.ts';
import type { NodeAuthHandler } from '../auth/wrap-auth-handler.ts';
import { createHostApi } from '../api/index.ts';
import {
  applyCredentialedCorsHeaders,
  decideCredentialedCors,
  handleCorsPreflight,
} from './cors.ts';

export type RouteRegistryDeps = {
  readonly health: ReturnType<typeof createHealthUseCase>;
  readonly ops: OpsPorts;
  readonly permissions: PermissionsPorts;
  readonly identity: IdentityPorts;
  readonly transport: TransportUseCase;
  readonly realtime?: RealtimeSessionRooms;
  /** CUT-04b ephemeral lobby ready fan-out. */
  readonly runtimeStream?: RuntimeStreamHub | null;
  readonly lobbyReady?: LobbyReadyHub | null;
  /** Solo vs remote — solo-only mutation shortcuts are refused in remote mode. */
  readonly hostMode?: 'solo' | 'remote';
  /** Normalized trusted origins for credentialed CORS (empty → no CORS echo). */
  readonly trustedOrigins?: readonly string[];
  readonly recordPing: () => { ok: true } | { ok: false; status: number; error: string };
  /** Better Auth cookie handler ref (filled after async auth init in start()). */
  readonly authHandlerRef: { current: NodeAuthHandler | null };
  /**
   * Project mutation canary — only invoked after successful remote auth + policy.
   * Returns whether a durable write occurred (for revoke negatives).
   */
  readonly tryAuthorizedProjectTouch: (input: {
    actorId: string;
    projectId: string;
    /** Client-supplied role claim — must be ignored for elevation. */
    claimedRole?: unknown;
    claimedOwnerUserId?: unknown;
  }) => { ok: true; mutated: boolean } | { ok: false; status: number; error: string };
  /**
   * World ownership canary — only after remote auth + world.edit policy
   * (MIG-015 account-link proof).
   */
  readonly tryAuthorizedWorldTouch: (input: {
    actorId: string;
    worldId: string;
  }) => { ok: true; mutated: boolean } | { ok: false; status: number; error: string };
  /** MIG-301 AI host HTTP adapters. */
  readonly aiCredentials?: ReturnType<typeof createAiProviderCredentialsUseCases>;
  readonly aiOllama?: ReturnType<typeof createOllamaSettingsUseCases>;
  /** CUT-13 character-lore generate-background. */
  readonly characterLore?: CharacterLoreUseCases;
  /** AIB-04 aiberto-ask + text inference. */
  readonly aibertoAsk?: AibertoAskUseCases;
  /** AIB-06 Read/Nav tool registry. */
  readonly aibertoTools?: import('../application/aiberto-tools/index.ts').AibertoToolsUseCases;
  /** AIB-08 MCP facade over the same tool registry. */
  readonly mcp?: import('../application/mcp/index.ts').McpFacadeUseCases | null;
  /** CUT-15 look reference analysis. */
  readonly lookReferenceAnalysis?: import('../application/look-reference-analysis/index.ts').LookReferenceAnalysisUseCases;
  /** CUT-18 character avatar Meshy. */
  readonly characterAvatarMeshy?: import('../application/character-avatar-meshy/index.ts').CharacterAvatarMeshyUseCases;
  /** CUT-14 session-recap AI generate. */
  readonly sessionRecapGenerate?: import('../application/session-recap/index.ts').SessionRecapGenerateUseCases;
  /** CUT-19 LiveKit session media token. */
  readonly sessionMediaToken?: import('../application/session-media-token/index.ts').SessionMediaTokenUseCases;
  /** CUT-16 item thumbnail. */
  readonly itemThumbnail?: import('../application/item-thumbnail/index.ts').ItemThumbnailUseCases;
  readonly ensureItemThumbnailDefinition?: (
    actor: import('../modules/identity/index.ts').Actor,
    definitionId: string,
  ) => Promise<void> | void;
  /** CUT-17 item model3d. */
  readonly itemModel3d?: import('../application/item-model3d/index.ts').ItemModel3dUseCases;
  readonly ensureItemModel3dDefinition?: (
    actor: import('../modules/identity/index.ts').Actor,
    definitionId: string,
  ) => Promise<void> | void;
  /** Browser Library cutover ports. */
  readonly character?: CharacterPorts | null;
  readonly world?: WorldPorts | null;
  readonly npcCreature?: NpcCreaturePorts | null;
  readonly look?: LookProfilePorts | null;
  readonly inventory?: InventoryPorts | null;
  readonly project?: ProjectPorts | null;
  readonly sessionLookup?: {
    readonly countSessionsForProject: (projectId: string) => number;
  } | null;
  readonly sessionInfra?: SessionInfraPorts | null;
  readonly projectInfra?: ProjectInfraPorts | null;
  /** FE-HOST-13 saga-definition authoring HTTP. */
  readonly sagaInfra?: SagaInfraPorts | null;
  /** FE-HOST-06 local assets publish/get. */
  readonly assets?: AssetPorts | null;
  /** FE-HOST-08 catalog facades. */
  readonly marketplace?: MarketplacePorts | null;
  readonly rulesets?: RulesetPorts | null;
  readonly userProfile?: UserProfilePorts | null;
  readonly lorekeeper?: import('../modules/lorekeeper/index.ts').LorekeeperPorts | null;
  readonly mods?: import('../modules/mods/index.ts').ModsPorts | null;
  /** Persistent SQLite rate-limit store reused by HTTP routes (#1546). */
  readonly rateLimitStore?: AuthRateLimitStore | null;
  readonly errorLogger?: HostErrorLogger | null;
};

function applySecurityHeaders(res: ServerResponse, options: { readonly hsts: boolean; readonly noStore?: boolean }): void {
  if (res.headersSent) return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (options.noStore) {
    res.setHeader('Cache-Control', 'no-store');
  }
  if (options.hsts) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function isHttpsRequest(req: IncomingMessage): boolean {
  if ('encrypted' in req.socket && (req.socket as { encrypted?: boolean }).encrypted === true) {
    return true;
  }
  if (isTrustProxyEnabled()) {
    const proto = req.headers['x-forwarded-proto'];
    const first = typeof proto === 'string' ? proto.split(',', 1)[0]?.trim().toLowerCase() : '';
    if (first === 'https') return true;
  }
  return false;
}

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  corsOrigin?: string | null,
  hsts = false,
): void {
  if (res.writableEnded || res.headersSent) return;
  applySecurityHeaders(res, { hsts });
  if (corsOrigin) {
    applyCredentialedCorsHeaders(res, corsOrigin);
  }
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function corsOriginFor(req: IncomingMessage, trustedOrigins: readonly string[]): string | null {
  if (trustedOrigins.length === 0) return null;
  const decision = decideCredentialedCors(req, trustedOrigins);
  return decision.ok ? decision.origin : null;
}

/**
 * Route handler that never rejects: invalid targets → 400, unexpected errors → 500.
 * Better Auth is mounted ahead of Hono so cookie routes keep their Node adapter.
 */
export function createRouteHandler(deps: RouteRegistryDeps) {
  const trustedOrigins = deps.trustedOrigins ?? [];
  const hostMode = deps.hostMode ?? 'solo';
  const app = createHostApi({
    health: deps.health,
    ops: deps.ops,
    permissions: deps.permissions,
    identity: deps.identity,
    transport: deps.transport,
    realtime: deps.realtime,
    runtimeStream: deps.runtimeStream,
    lobbyReady: deps.lobbyReady,
    hostMode,
    recordPing: deps.recordPing,
    tryAuthorizedProjectTouch: deps.tryAuthorizedProjectTouch,
    tryAuthorizedWorldTouch: deps.tryAuthorizedWorldTouch,
    aiCredentials: deps.aiCredentials,
    aiOllama: deps.aiOllama,
    characterLore: deps.characterLore,
    aibertoAsk: deps.aibertoAsk,
    aibertoTools: deps.aibertoTools,
    mcp: deps.mcp,
    lookReferenceAnalysis: deps.lookReferenceAnalysis,
    characterAvatarMeshy: deps.characterAvatarMeshy,
    sessionRecapGenerate: deps.sessionRecapGenerate,
    sessionMediaToken: deps.sessionMediaToken,
    itemThumbnail: deps.itemThumbnail,
    ensureItemThumbnailDefinition: deps.ensureItemThumbnailDefinition,
    itemModel3d: deps.itemModel3d,
    ensureItemModel3dDefinition: deps.ensureItemModel3dDefinition,
    character: deps.character,
    world: deps.world,
    npcCreature: deps.npcCreature,
    look: deps.look,
    inventory: deps.inventory,
    project: deps.project,
    sessionLookup: deps.sessionLookup,
    sessionInfra: deps.sessionInfra,
    projectInfra: deps.projectInfra,
    sagaInfra: deps.sagaInfra,
    assets: deps.assets,
    marketplace: deps.marketplace,
    rulesets: deps.rulesets,
    userProfile: deps.userProfile,
    lorekeeper: deps.lorekeeper,
    mods: deps.mods,
    rateLimitStore: deps.rateLimitStore,
    errorLogger: deps.errorLogger,
  });
  const honoListener = getRequestListener(app.fetch, { overrideGlobalObjects: false });

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let corsOrigin: string | null = null;
    let errorLogged = false;
    const requestId = resolveOrCreateRequestId(req.headers['x-request-id']);
    const startNs = process.hrtime.bigint();
    req.headers['x-request-id'] = requestId;
    if (!res.headersSent) {
      res.setHeader('X-Request-Id', requestId);
    }
    try {
      corsOrigin = corsOriginFor(req, trustedOrigins);
      let pathname: string;
      try {
        pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      } catch {
        sendJson(res, 400, { error: 'invalid-request-target' }, corsOrigin);
        return;
      }

      const enableHsts = isHttpsRequest(req);
      const method = req.method ?? 'GET';
      if (method === 'OPTIONS' && trustedOrigins.length > 0) {
        applySecurityHeaders(res, { hsts: enableHsts });
        handleCorsPreflight(req, res, trustedOrigins);
        return;
      }

      const isAuthPath = pathname === '/api/auth' || pathname.startsWith('/api/auth/');
      applySecurityHeaders(res, { hsts: enableHsts, noStore: isAuthPath });

      if (deps.authHandlerRef.current && isAuthPath) {
        const logAuth5xxIfNeeded = () => {
          if (errorLogged || res.statusCode < 500) return;
          errorLogged = true;
          deps.errorLogger?.logError({
            source: 'route-registry',
            requestId,
            method,
            route: sanitizeRouteForLog(pathname),
            status: res.statusCode,
            durationMs: elapsedMsSince(startNs),
            error: new Error(`HTTP ${res.statusCode}`),
          });
        };
        if (typeof res.once === 'function') {
          res.once('finish', logAuth5xxIfNeeded);
        }
        if (corsOrigin) applyCredentialedCorsHeaders(res, corsOrigin);
        await Promise.resolve(deps.authHandlerRef.current(req, res));
        logAuth5xxIfNeeded();
        return;
      }

      if (corsOrigin) applyCredentialedCorsHeaders(res, corsOrigin);
      await Promise.resolve(honoListener(req, res));
    } catch (err) {
      errorLogged = true;
      deps.errorLogger?.logError({
        source: 'route-registry',
        requestId,
        method: req.method ?? 'UNKNOWN',
        route: sanitizeRouteForLog(req.url ?? '/'),
        status: 500,
        durationMs: elapsedMsSince(startNs),
        error: err,
      });
      try {
        if (!res.headersSent) res.setHeader('X-Request-Id', requestId);
        sendJson(res, 500, { error: 'internal-error', requestId }, corsOrigin, isHttpsRequest(req));
      } catch {
        // Response socket may already be closed or errored.
      }
    }
  };
}
