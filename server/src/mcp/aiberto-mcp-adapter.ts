/**
 * aiberto-mcp-adapter — MCP facade over the shared Aiberto tool registry.
 * Location: server/src/mcp/aiberto-mcp-adapter.ts
 *
 * No second business logic: every tool call goes through createAibertoToolsUseCases.invoke.
 * Transports (stdio / Streamable HTTP) share this adapter.
 */
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Actor } from '../modules/identity/index.ts';
import {
  AIBERTO_TOOL_REGISTRY,
  type AibertoToolsUseCases,
} from '../application/aiberto-tools/index.ts';
import { AIBERTO_TOOL_INPUT_SCHEMAS } from '../application/aiberto-tools/schemas.ts';
import { getAibertoToolMeta } from '../application/aiberto-tools/registry-meta.ts';
import {
  authorizeMcpToolCall,
  type AibertoMcpActivityEvent,
  type AibertoMcpActivityHub,
  type AibertoMcpConnectionRecord,
  type AibertoMcpStore,
  type AibertoMcpTransport,
} from '../application/aiberto-mcp/index.ts';

export type AibertoMcpSessionContext = {
  readonly connection: AibertoMcpConnectionRecord;
  readonly transport: AibertoMcpTransport;
};

export type AibertoMcpAdapterOptions = {
  readonly tools: AibertoToolsUseCases;
  /** Resolves the real host actor for each MCP session (never trust model-supplied roles). */
  readonly resolveActor: () => Actor | null;
  /** Optional: when set, every tool call is permission-checked + activity-logged. */
  readonly resolveSession?: () => AibertoMcpSessionContext | null;
  readonly activityStore?: AibertoMcpStore;
  readonly activityHub?: AibertoMcpActivityHub;
  readonly serverName?: string;
  readonly serverVersion?: string;
};

function summarizeResult(result: { status: string; message?: string; data?: unknown }): string {
  if (result.status === 'ok') return 'Erfolgreich';
  if (typeof result.message === 'string' && result.message.trim()) return result.message.trim();
  return result.status;
}

/** Build an MCP server that exposes the same registry as in-app Aiberto. */
export function createAibertoMcpServer(options: AibertoMcpAdapterOptions): McpServer {
  const server = new McpServer({
    name: options.serverName ?? 'sagatree-aiberto',
    version: options.serverVersion ?? '2.0.0',
  });

  for (const def of AIBERTO_TOOL_REGISTRY) {
    const meta = getAibertoToolMeta(def.id);
    const inputSchema = AIBERTO_TOOL_INPUT_SCHEMAS[def.id] as z.ZodObject<z.ZodRawShape>;
    server.tool(
      def.id,
      `${def.descriptionDe} [risk=${meta.riskClass}; permission=${meta.permission}]`,
      inputSchema.shape,
      async (args) => {
        const actor = options.resolveActor();
        if (!actor?.actorId) {
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({
                  status: 'error',
                  code: 'AUTH_DENIED',
                  message: 'MCP-Session ohne gültigen SagaTree-Actor.',
                }),
              },
            ],
            isError: true,
          };
        }

        const session = options.resolveSession?.() ?? null;
        if (session) {
          const gate = authorizeMcpToolCall({
            permissions: session.connection.permissions,
            toolId: def.id,
          });
          if (!gate.ok) {
            return {
              content: [
                {
                  type: 'text' as const,
                  text: JSON.stringify({
                    status: 'error',
                    code: gate.code,
                    message: gate.message,
                  }),
                },
              ],
              isError: true,
            };
          }
        }

        const runId = randomUUID();
        const eventId = randomUUID();
        const startedAt = new Date().toISOString();
        const startedMs = Date.now();

        if (session && options.activityStore && options.activityHub) {
          const event: AibertoMcpActivityEvent = {
            eventId,
            runId,
            ownerUserId: session.connection.ownerUserId,
            connectionId: session.connection.id,
            claimedClientType: session.connection.claimedClientType,
            displayName: session.connection.displayName,
            transport: session.transport,
            toolId: def.id,
            status: 'running',
            entityRefs: [],
            summary: null,
            errorCode: null,
            approvalStatus: null,
            startedAt,
            endedAt: null,
            durationMs: null,
          };
          options.activityStore.insertActivity(event);
          options.activityHub.markRunActive(session.connection.ownerUserId, runId);
          options.activityHub.publish(event);
          options.activityStore.touchSeen(session.connection.id);
        }

        try {
          const result = await options.tools.invoke(actor, {
            toolId: def.id,
            args: args as Record<string, unknown>,
          });

          if (session && options.activityStore && options.activityHub) {
            const endedAt = new Date().toISOString();
            const durationMs = Date.now() - startedMs;
            const status =
              result.status === 'ok'
                ? 'success'
                : result.status === 'denied'
                  ? 'denied'
                  : 'error';
            options.activityStore.updateActivityStatus({
              eventId,
              status,
              summary: summarizeResult(result),
              errorCode: result.status === 'error' ? result.code : null,
              endedAt,
              durationMs,
            });
            options.activityHub.markRunDone(session.connection.ownerUserId, runId);
            options.activityHub.publish({
              eventId,
              runId,
              ownerUserId: session.connection.ownerUserId,
              connectionId: session.connection.id,
              claimedClientType: session.connection.claimedClientType,
              displayName: session.connection.displayName,
              transport: session.transport,
              toolId: def.id,
              status,
              entityRefs: [],
              summary: summarizeResult(result),
              errorCode: result.status === 'error' ? result.code : null,
              approvalStatus: null,
              startedAt,
              endedAt,
              durationMs,
            });
          }

          const text = JSON.stringify(result);
          return {
            content: [{ type: 'text' as const, text }],
            isError: result.status !== 'ok',
          };
        } catch (err) {
          if (session && options.activityStore && options.activityHub) {
            const endedAt = new Date().toISOString();
            options.activityStore.updateActivityStatus({
              eventId,
              status: 'error',
              summary: 'Interner Fehler',
              errorCode: 'INTERNAL',
              endedAt,
              durationMs: Date.now() - startedMs,
            });
            options.activityHub.markRunDone(session.connection.ownerUserId, runId);
            options.activityHub.publish({
              eventId,
              runId,
              ownerUserId: session.connection.ownerUserId,
              connectionId: session.connection.id,
              claimedClientType: session.connection.claimedClientType,
              displayName: session.connection.displayName,
              transport: session.transport,
              toolId: def.id,
              status: 'error',
              entityRefs: [],
              summary: 'Interner Fehler',
              errorCode: 'INTERNAL',
              approvalStatus: null,
              startedAt,
              endedAt,
              durationMs: Date.now() - startedMs,
            });
          }
          throw err;
        }
      },
    );
  }

  return server;
}

/** Probe helper for settings UI — discovery + one harmless roundtrip. */
export async function probeAibertoMcpRoundtrip(input: {
  readonly tools: AibertoToolsUseCases;
  readonly actor: Actor;
}): Promise<{
  readonly ok: boolean;
  readonly toolCount: number;
  readonly message: string;
}> {
  const caps = input.tools.capabilities(input.actor);
  if (caps.status !== 'ok') {
    return {
      ok: false,
      toolCount: 0,
      message: caps.message || 'Capabilities fehlgeschlagen.',
    };
  }
  const probe = await input.tools.invoke(input.actor, {
    toolId: 'character.list',
    args: {},
  });
  if (probe.status !== 'ok') {
    return {
      ok: false,
      toolCount: caps.tools.length,
      message:
        probe.status === 'error'
          ? probe.message
          : 'Tool-Roundtrip fehlgeschlagen.',
    };
  }
  return {
    ok: true,
    toolCount: caps.tools.length,
    message: `MCP-Adapter bereit (${caps.tools.length} Tools, character.list ok).`,
  };
}
