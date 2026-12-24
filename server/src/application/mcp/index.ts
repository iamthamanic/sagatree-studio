/**
 * MCP JSON-RPC 2.0 facade over the single AIBERTO_TOOL_REGISTRY (AIB-08 / #1131).
 * Location: server/src/application/mcp/index.ts
 *
 * Security invariants:
 * - Zero second rulebook, zero direct DB bypass for domain tools.
 * - Read tools invoke `aibertoTools.invoke(..., { channel: 'mcp' })` with reconstructed Actor.
 * - Write tools invoke `aibertoTools.propose(...)` ONLY — never auto-commit over MCP!
 * - Confirmation `nonce` is withheld from MCP write-proposal responses (stays out-of-band).
 * - `app.navigate` (browser-only `nav`) is excluded from MCP.
 * - Token scopes + Policy Service + Owner scoping + coarse per-actor & per-token rate limits enforced.
 */
import type { HostDatabase } from '../../persistence/index.ts';
import type { Actor } from '../../modules/identity/index.ts';
import {
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
  type AibertoRateLimitStore,
} from '../../modules/ai/index.ts';
import {
  AIBERTO_TOOL_REGISTRY,
  getAibertoToolDef,
  isWriteToolAllowed,
  resolveAibertoToolsBudget,
  type AibertoToolDef,
  type AibertoToolsUseCases,
} from '../aiberto-tools/index.ts';
import {
  createSqliteMcpDelegationTokenStore,
  getMcpExposableToolIds,
  isMcpExposableToolId,
  isMcpFacadeEnabled,
  type McpAuthenticatedToken,
  type McpCreateTokenResult,
  type McpDelegationTokenStore,
  type McpTokenPublicRecord,
} from './token-store.ts';

export {
  MCP_DEFAULT_TOKEN_TTL_DAYS,
  MCP_MAX_LABEL_LENGTH,
  MCP_MAX_TOKENS_PER_ACTOR,
  MCP_MAX_TOKEN_TTL_DAYS,
  MCP_TOKEN_PREFIX,
  createSqliteMcpDelegationTokenStore,
  getMcpExposableToolIds,
  isMcpExposableToolId,
  isMcpFacadeEnabled,
  type McpAuthenticatedToken,
  type McpCreateTokenResult,
  type McpDelegationTokenStore,
  type McpTokenPublicRecord,
} from './token-store.ts';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_MAX_REQUEST_BYTES = 64_000;
const MCP_RATE_WINDOW_SECONDS = 60;

export type McpJsonRpcId = string | number | null;

export type McpJsonRpcResponse =
  | {
      readonly jsonrpc: '2.0';
      readonly id: McpJsonRpcId;
      readonly result: unknown;
    }
  | {
      readonly jsonrpc: '2.0';
      readonly id: McpJsonRpcId;
      readonly error: {
        readonly code: number;
        readonly message: string;
        readonly data?: unknown;
      };
    };

export type McpHandleResult =
  | { readonly kind: 'response'; readonly httpStatus: number; readonly body: McpJsonRpcResponse }
  | { readonly kind: 'accepted' };

export type McpFacadeDeps = {
  readonly envGet: (key: string) => string | undefined;
  readonly hostMode?: 'solo' | 'remote';
  readonly db?: HostDatabase | null;
  readonly tokenStore?: McpDelegationTokenStore | null;
  readonly aibertoTools: AibertoToolsUseCases;
  readonly resolveLinkedSoloActorIds: (remoteAccountId: string) => readonly string[];
  readonly rateLimitStore?: AibertoRateLimitStore;
  readonly budgetPerMinute?: number;
  readonly now?: () => Date;
};

export type McpFacadeUseCases = {
  readonly isEnabled: () => boolean;
  readonly authenticateBearer: (authorizationHeader: string | undefined) => McpAuthenticatedToken | null;
  readonly handleJsonRpc: (
    token: McpAuthenticatedToken,
    rawBody: unknown,
  ) => Promise<McpHandleResult>;
  readonly createToken: (
    actor: Actor,
    input: { readonly label: unknown; readonly scopes: unknown; readonly ttlDays?: unknown },
  ) => McpCreateTokenResult;
  readonly listTokens: (actor: Actor) => readonly McpTokenPublicRecord[];
  readonly revokeToken: (actor: Actor, tokenId: string) => boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidJsonRpcId(value: unknown): value is McpJsonRpcId {
  if (value === null || typeof value === 'string') return true;
  if (typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value)) return true;
  return false;
}

function argsSchemaToJsonSchema(
  toolId: string,
  argsSchema: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];
  for (const [key, rawType] of Object.entries(argsSchema)) {
    const optional = rawType.endsWith('?');
    const base = optional ? rawType.slice(0, -1) : rawType;
    let schema: Record<string, unknown> = { type: 'string' };
    if (base === 'number') schema = { type: 'number' };
    else if (base === 'boolean') schema = { type: 'boolean' };
    else if (base === 'array') schema = { type: 'array', items: {} };
    else if (base === 'object') schema = { type: 'object' };
    if (toolId === 'inventory.add' && key === 'quantity') {
      schema = { type: 'integer', minimum: 1, maximum: 99 };
    } else if (toolId === 'inventory.add' && key === 'notes') {
      schema = { type: 'string', maxLength: 200 };
    } else if (toolId === 'rulebook.search' && key === 'limit') {
      schema = { type: 'integer', minimum: 1, maximum: 20 };
    } else if (toolId.startsWith('atlas.') && (key === 'worldProfileId' || key === 'mapId')) {
      schema = { type: 'string', minLength: 1, maxLength: 120 };
    } else if (toolId.startsWith('atlas.') && key === 'sagaPublicId') {
      schema = { type: 'string', maxLength: 64 };
    } else if (toolId === 'atlas.upsert_map_metadata' && key === 'kind') {
      schema = { type: 'string', enum: ['world', 'region', 'settlement', 'scene', 'legacy_tiles'] };
    } else if (toolId === 'atlas.upsert_map_metadata' && key === 'sortOrder') {
      schema = { type: 'integer', minimum: -10000, maximum: 10000 };
    } else if (toolId === 'atlas.upsert_map_metadata' && key === 'title') {
      schema = { type: 'string', minLength: 1, maxLength: 120 };
    } else if (toolId === 'atlas.update_fog_of_war' && key === 'revealedZones') {
      const commonZoneProps = {
        id: { type: 'string', minLength: 1, maxLength: 100 },
        x: { type: 'number', minimum: -1_000_000, maximum: 1_000_000 },
        y: { type: 'number', minimum: -1_000_000, maximum: 1_000_000 },
        floorLevel: { type: 'integer', minimum: -5, maximum: 10 },
      };
      schema = {
        type: 'array',
        maxItems: 200,
        items: {
          oneOf: [
            {
              type: 'object',
              required: ['id', 'shape', 'x', 'y', 'radius'],
              properties: {
                ...commonZoneProps,
                shape: { const: 'circle' },
                radius: { type: 'number', exclusiveMinimum: 0, maximum: 20_000 },
              },
              additionalProperties: false,
            },
            {
              type: 'object',
              required: ['id', 'shape', 'x', 'y', 'w', 'h'],
              properties: {
                ...commonZoneProps,
                shape: { const: 'rect' },
                w: { type: 'number', exclusiveMinimum: 0, maximum: 40_000 },
                h: { type: 'number', exclusiveMinimum: 0, maximum: 40_000 },
              },
              additionalProperties: false,
            },
            {
              type: 'object',
              required: ['id', 'shape', 'x', 'y', 'points'],
              properties: {
                ...commonZoneProps,
                shape: { const: 'polygon' },
                points: {
                  type: 'array',
                  minItems: 3,
                  maxItems: 64,
                  items: {
                    type: 'array',
                    minItems: 2,
                    maxItems: 2,
                    items: { type: 'number', minimum: -1_000_000, maximum: 1_000_000 },
                  },
                },
              },
              additionalProperties: false,
            },
          ],
        },
      };
    } else if (toolId === 'atlas.upsert_building_override' && key === 'buildingId') {
      schema = {
        type: 'string',
        minLength: 1,
        maxLength: 96,
        pattern: '^[a-zA-Z0-9:_-]+(?: [a-zA-Z0-9:_-]+)*$',
      };
    } else if (toolId === 'atlas.upsert_building_override' && (key === 'x' || key === 'z')) {
      schema = { type: 'number', minimum: 0, maximum: 1000 };
    } else if (toolId === 'atlas.upsert_building_override' && key === 'scale') {
      schema = { type: 'number', minimum: 0.35, maximum: 3.5 };
    } else if (toolId === 'atlas.upsert_building_override' && key === 'customName') {
      schema = { type: 'string', minLength: 1, maxLength: 80 };
    } else if (toolId === 'atlas.upsert_building_override' && key === 'assetId') {
      schema = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[a-z0-9-]+$' };
    } else if (toolId === 'atlas.add_pin_or_poi' && key === 'pinId') {
      schema = { type: 'string', minLength: 1, maxLength: 100 };
    } else if (toolId === 'atlas.add_pin_or_poi' && (key === 'x' || key === 'y')) {
      schema = { type: 'number', minimum: -1_000_000, maximum: 1_000_000 };
    } else if (toolId === 'atlas.add_pin_or_poi' && key === 'name') {
      schema = { type: 'string', minLength: 1, maxLength: 120 };
    } else if (toolId === 'atlas.add_pin_or_poi' && key === 'category') {
      schema = { type: 'string', minLength: 1, maxLength: 60 };
    } else if (toolId === 'atlas.add_pin_or_poi' && key === 'description') {
      schema = { type: 'string', maxLength: 500 };
    } else if (toolId === 'live_tools.instant_npc' && key === 'namingStyleTags') {
      schema = {
        type: 'array',
        maxItems: 10,
        items: {
          type: 'string',
          enum: [
            'nordic',
            'mediterranean',
            'oriental',
            'slavic',
            'elvish',
            'orcish',
            'cyber-street',
            'corpo',
            'alien',
            'neutral',
          ],
        },
      };
    } else if (toolId === 'live_tools.instant_npc' && key === 'roleHint') {
      schema = { type: 'string', maxLength: 80 };
    } else if (toolId.startsWith('live_tools.') && key === 'settingGenre') {
      schema = {
        type: 'string',
        enum: ['fantasy', 'sci-fi', 'cyberpunk', 'horror', 'historical', 'custom'],
      };
    } else if (toolId === 'live_tools.shop_or_loot' && key === 'currencyLabel') {
      schema = { type: 'string', maxLength: 40 };
    } else if (toolId === 'live_tools.shop_or_loot' && key === 'mode') {
      schema = { type: 'string', enum: ['shop', 'loot'] };
    } else if (toolId === 'live_tools.shop_or_loot' && key === 'tier') {
      schema = { type: 'string', enum: ['low', 'standard', 'high', 'boss'] };
    } else if (toolId === 'live_tools.shop_or_loot' && key === 'stockSize') {
      schema = { type: 'integer', minimum: 2, maximum: 12 };
    } else if (toolId === 'live_tools.travel_weather' && (key === 'fromX' || key === 'fromY' || key === 'toX' || key === 'toY')) {
      schema = { type: 'number', minimum: -1_000_000, maximum: 1_000_000 };
    } else if (toolId === 'live_tools.travel_weather' && key === 'unitsPerKm') {
      schema = { type: 'number', exclusiveMinimum: 0, minimum: 0.0001, maximum: 100_000 };
    } else if (toolId === 'live_tools.travel_weather' && (key === 'fromName' || key === 'toName')) {
      schema = { type: 'string', maxLength: 80 };
    } else if (toolId === 'live_tools.travel_weather' && key === 'mapScale') {
      schema = { type: 'string', enum: ['world', 'region', 'settlement', 'scene'] };
    } else if (toolId === 'live_tools.travel_weather' && key === 'biome') {
      schema = {
        type: 'string',
        enum: ['gras', 'wald', 'sumpf', 'fels', 'schnee', 'sand', 'erde', 'wasser', 'stadt', 'auto'],
      };
    } else if (toolId === 'live_tools.travel_weather' && key === 'mode') {
      schema = { type: 'string', enum: ['foot', 'mount', 'wagon', 'ship', 'vehicle', 'airship'] };
    } else if (toolId === 'live_tools.travel_weather' && key === 'pace') {
      schema = { type: 'string', enum: ['cautious', 'normal', 'forced'] };
    } else if (toolId === 'live_tools.travel_weather' && key === 'partySize') {
      schema = { type: 'integer', minimum: 1, maximum: 20 };
    } else if (toolId === 'live_tools.quick_math' && key === 'mode') {
      schema = {
        type: 'string',
        enum: ['check', 'encounter', 'conditions', 'dice', 'oracle', 'encumbrance'],
      };
    } else if (toolId === 'live_tools.quick_math' && key === 'circumstances') {
      schema = {
        type: 'object',
        properties: {
          advantage: { type: 'boolean' },
          disadvantage: { type: 'boolean' },
          opportunity: { type: 'boolean' },
          coverHalf: { type: 'boolean' },
          coverThreeQuarters: { type: 'boolean' },
          exhausted: { type: 'boolean' },
          customModifier: { type: 'integer', minimum: -20, maximum: 20 },
        },
        additionalProperties: false,
      };
    } else if (toolId === 'live_tools.quick_math' && key === 'party') {
      schema = {
        type: 'array',
        maxItems: 20,
        items: {
          type: 'object',
          required: ['level'],
          properties: {
            level: { type: 'integer', minimum: 1, maximum: 20 },
            count: { type: 'integer', minimum: 1, maximum: 20 },
          },
          additionalProperties: false,
        },
      };
    } else if (toolId === 'live_tools.quick_math' && key === 'enemies') {
      schema = {
        type: 'array',
        maxItems: 40,
        items: {
          type: 'object',
          required: ['level'],
          properties: {
            name: { type: 'string', maxLength: 80 },
            level: { type: 'integer', minimum: 1, maximum: 20 },
            role: { type: 'string', enum: ['standard', 'elite', 'boss'] },
            count: { type: 'integer', minimum: 1, maximum: 40 },
          },
          additionalProperties: false,
        },
      };
    } else if (toolId === 'live_tools.quick_math' && key === 'odds') {
      schema = {
        type: 'string',
        enum: ['very_unlikely', 'unlikely', 'even', 'likely', 'very_likely'],
      };
    } else if (toolId === 'live_tools.quick_math' && key === 'expression') {
      schema = { type: 'string', minLength: 1, maxLength: 120 };
    } else if (toolId === 'live_tools.quick_math' && key === 'conditionId') {
      schema = { type: 'string', maxLength: 40 };
    } else if (toolId === 'live_tools.session_recap' && key === 'sessionName') {
      schema = { type: 'string', maxLength: 100 };
    } else if (toolId === 'lorekeeper.search' && key === 'query') {
      schema = { type: 'string', minLength: 1, maxLength: 200 };
    } else if (
      (toolId === 'lorekeeper.search' || toolId.startsWith('live_tools.')) &&
      key === 'sagaPublicId'
    ) {
      schema = { type: 'string', minLength: 1, maxLength: 64 };
    } else if (
      toolId.startsWith('live_tools.') &&
      (key === 'worldProfileId' ||
        key === 'placeId' ||
        key === 'fromPlaceId' ||
        key === 'toPlaceId' ||
        key === 'characterId' ||
        key === 'sessionId')
    ) {
      schema = { type: 'string', minLength: 1, maxLength: 120 };
    } else if (toolId.startsWith('live_tools.') && key === 'locale') {
      schema = { type: 'string', enum: ['de', 'en'] };
    }
    properties[key] = schema;
    if (!optional) required.push(key);
  }
  const anyOf =
    toolId === 'world.get'
      ? [{ required: ['worldId'] }, { required: ['publicId'] }]
      : toolId === 'atlas.upsert_map_metadata'
        ? [{ required: ['title'] }, { required: ['kind'] }, { required: ['sortOrder'] }]
        : toolId === 'atlas.upsert_building_override'
          ? [
              { required: ['deleted'] },
              { required: ['x'] },
              { required: ['z'] },
              { required: ['rotationRad'] },
              { required: ['scale'] },
              { required: ['assetId'] },
              { required: ['customName'] },
            ]
          : null;
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    ...(anyOf ? { anyOf } : {}),
    additionalProperties: false,
  };
}

function toolToMcpDescriptor(def: AibertoToolDef): Record<string, unknown> {
  return {
    name: def.id,
    description:
      def.kind === 'write'
        ? `${def.descriptionDe} (Erzeugt nur einen bestätigungspflichtigen Vorschlag — kein automatischer Schreibvorgang.)`
        : def.descriptionDe,
    inputSchema: argsSchemaToJsonSchema(def.id, def.argsSchema),
    annotations: {
      readOnlyHint: def.kind === 'read',
      destructiveHint: false,
      idempotentHint: def.kind === 'read',
    },
  };
}

function rpcError(
  id: McpJsonRpcId,
  code: number,
  message: string,
  httpStatus = 200,
  data?: unknown,
): McpHandleResult {
  return {
    kind: 'response',
    httpStatus,
    body: {
      jsonrpc: '2.0',
      id,
      error: {
        code,
        message,
        ...(data !== undefined ? { data } : {}),
      },
    },
  };
}

function rpcResult(id: McpJsonRpcId, result: unknown): McpHandleResult {
  return {
    kind: 'response',
    httpStatus: 200,
    body: { jsonrpc: '2.0', id, result },
  };
}

function toolErrorContent(code: string, message: string) {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({ status: 'error', code, message }),
      },
    ],
  };
}

export function createMcpFacadeUseCases(deps: McpFacadeDeps): McpFacadeUseCases {
  const tokenStore: McpDelegationTokenStore | null =
    deps.tokenStore ?? (deps.db ? createSqliteMcpDelegationTokenStore(deps.db) : null);
  const rateLimitStore = deps.rateLimitStore ?? createAibertoRateLimitStore();
  const budget =
    deps.budgetPerMinute ??
    resolveAibertoToolsBudget(deps.envGet('AIBERTO_TOOLS_RATE_LIMIT_PER_MINUTE'));
  const nowFn = deps.now ?? (() => new Date());

  function reconstructActor(token: McpAuthenticatedToken): Actor {
    if (token.actorKind === 'solo-local') {
      return { kind: 'solo-local', actorId: token.actorId };
    }
    return {
      kind: 'remote-account',
      actorId: token.actorId,
      sessionId: `mcp:${token.tokenId}`,
      email: null,
      linkedSoloActorIds: deps.resolveLinkedSoloActorIds(token.actorId),
    };
  }

  return {
    isEnabled: () => isMcpFacadeEnabled(deps.envGet) && tokenStore !== null,

    authenticateBearer(authorizationHeader) {
      if (!isMcpFacadeEnabled(deps.envGet) || !tokenStore) return null;
      if (typeof authorizationHeader !== 'string') return null;
      const match = authorizationHeader.trim().match(/^Bearer\s+(\S+)$/i);
      if (!match?.[1]) return null;
      const token = tokenStore.authenticateBearerToken(match[1], nowFn().getTime());
      if (!token) return null;
      // Reject pre-existing solo-local tokens when host runs in remote multi-user mode.
      if (deps.hostMode === 'remote' && token.actorKind === 'solo-local') {
        return null;
      }
      return token;
    },

    async handleJsonRpc(token, rawBody) {
      if (!isRecord(rawBody) || rawBody.jsonrpc !== '2.0' || typeof rawBody.method !== 'string') {
        return rpcError(null, -32600, 'Invalid Request', 400);
      }
      const hasId = 'id' in rawBody && rawBody.id !== undefined;
      if (hasId && !isValidJsonRpcId(rawBody.id)) {
        return rpcError(null, -32600, 'Invalid Request: id must be string, integer, or null', 400);
      }
      const id: McpJsonRpcId = hasId ? (rawBody.id as McpJsonRpcId) : null;
      const method = rawBody.method;

      if (rawBody.params !== undefined && !isRecord(rawBody.params)) {
        if (!hasId) return { kind: 'accepted' };
        return rpcError(id, -32602, 'Invalid params: must be a JSON object');
      }
      const params: Record<string, unknown> = isRecord(rawBody.params) ? rawBody.params : {};

      const nowMs = nowFn().getTime();
      // Per-token + coarse per-actor rate limiting before touching last_used_at or dispatching.
      const tokenLimit = consumeAibertoAskRateLimit(
        rateLimitStore,
        `mcp:${token.tokenId}`,
        budget,
        MCP_RATE_WINDOW_SECONDS,
        nowMs,
      );
      const actorLimit = consumeAibertoAskRateLimit(
        rateLimitStore,
        `mcp-actor:${token.actorId}`,
        Math.min(budget * 2, 60),
        MCP_RATE_WINDOW_SECONDS,
        nowMs,
      );
      if (!tokenLimit.ok || !actorLimit.ok) {
        if (!hasId) return { kind: 'accepted' };
        return rpcError(id, -32029, 'Rate limit exceeded', 429);
      }

      tokenStore?.touchLastUsed(token.tokenId, nowMs);

      // JSON-RPC 2.0 notifications (no id) never receive a response body.
      if (!hasId) {
        return { kind: 'accepted' };
      }
      if (method === 'notifications/initialized') {
        return rpcError(id, -32600, 'notifications/initialized must be a notification without id', 400);
      }

      try {
        switch (method) {
          case 'initialize': {
            return rpcResult(id, {
              protocolVersion: MCP_PROTOCOL_VERSION,
              capabilities: {
                tools: { listChanged: false },
              },
              serverInfo: {
                name: 'sagatree-mcp',
                version: '1.0.0',
              },
            });
          }
          case 'ping': {
            return rpcResult(id, {});
          }
          case 'tools/list': {
            const scopeSet = new Set<string>(token.scopes);
            const tools = AIBERTO_TOOL_REGISTRY.filter((def) => {
              if (def.kind === 'nav') return false;
              if (!scopeSet.has(def.id)) return false;
              if (def.kind === 'write' && !isWriteToolAllowed(def.id, deps.envGet)) return false;
              return true;
            }).map(toolToMcpDescriptor);
            return rpcResult(id, { tools });
          }
          case 'tools/call': {
            const name = typeof params.name === 'string' ? params.name.trim() : '';
            if (!name || !isMcpExposableToolId(name)) {
              return rpcError(id, -32602, 'Unknown or disallowed MCP tool.');
            }
            const toolDef = getAibertoToolDef(name);
            if (!toolDef || toolDef.kind === 'nav') {
              return rpcError(id, -32602, 'Unknown or disallowed MCP tool.');
            }
            if (!token.scopes.includes(toolDef.id)) {
              return rpcResult(
                id,
                toolErrorContent('SCOPE_DENIED', `Token scope does not grant access to ${toolDef.id}.`),
              );
            }
            const args = params.arguments === undefined ? {} : params.arguments;
            if (!isRecord(args)) {
              return rpcError(id, -32602, 'Tool arguments must be a JSON object.');
            }
            const actor = reconstructActor(token);

            if (toolDef.kind === 'write') {
              const propRes = await deps.aibertoTools.propose(actor, {
                toolId: toolDef.id,
                args,
              });
              if (propRes.status === 'proposed') {
                // Withhold plaintext confirmation nonce from external MCP / LLM context.
                const { nonce: _withheldNonce, ...publicProposal } = propRes.proposal;
                void _withheldNonce;
                return rpcResult(id, {
                  content: [
                    {
                      type: 'text',
                      text: JSON.stringify({
                        status: 'proposed',
                        requiresConfirmation: true,
                        note: 'Kein automatischer Schreibvorgang — bitte im Host/In-App explizit bestätigen.',
                        proposal: publicProposal,
                      }),
                    },
                  ],
                });
              }
              return rpcResult(id, toolErrorContent(propRes.code, propRes.message));
            }

            const readRes = await deps.aibertoTools.invoke(
              actor,
              { toolId: toolDef.id, args },
              { channel: 'mcp' },
            );
            if (readRes.status === 'ok') {
              return rpcResult(id, {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify(readRes.data),
                  },
                ],
              });
            }
            return rpcResult(id, toolErrorContent(readRes.code, readRes.message));
          }
          default: {
            return rpcError(id, -32601, 'Method not found.');
          }
        }
      } catch {
        return rpcError(id, -32603, 'Internal error', 500);
      }
    },

    createToken(actor, input) {
      if (!tokenStore) {
        return {
          ok: false,
          code: 'INTERNAL',
          message: 'MCP-Token-Speicher ist nicht verfügbar.',
          httpStatus: 503,
        };
      }
      return tokenStore.createToken(actor, input, nowFn().getTime());
    },

    listTokens(actor) {
      if (!tokenStore || !actor?.actorId) return [];
      return tokenStore.listTokensForActor(actor.actorId);
    },

    revokeToken(actor, tokenId) {
      if (!tokenStore || !actor?.actorId || !tokenId.trim()) return false;
      return tokenStore.revokeToken(actor.actorId, tokenId.trim(), nowFn().toISOString());
    },
  };
}
