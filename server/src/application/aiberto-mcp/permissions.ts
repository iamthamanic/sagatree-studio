/**
 * aiberto-mcp permissions — server-side gate for external MCP tool calls.
 * Location: server/src/application/aiberto-mcp/permissions.ts
 *
 * Clients cannot elevate via tool args. Write tools require write mode.
 */
import { getAibertoToolMeta } from '../aiberto-tools/registry-meta.ts';
import type { AibertoToolId } from '../aiberto-tools/registry.ts';
import type { AibertoMcpPermissions } from './types.ts';

const WRITE_TOOLS = new Set<string>([
  'character.create',
  'character.update',
  'project.create',
  'session.create',
]);

export function isWriteTool(toolId: string): boolean {
  try {
    const meta = getAibertoToolMeta(toolId as AibertoToolId);
    if (
      meta.riskClass === 'write' ||
      meta.riskClass === 'critical-write' ||
      meta.riskClass === 'destructive'
    ) {
      return true;
    }
  } catch {
    // Unknown id → treat as write-fail-closed if listed.
  }
  return WRITE_TOOLS.has(toolId);
}

export function authorizeMcpToolCall(input: {
  readonly permissions: AibertoMcpPermissions;
  readonly toolId: string;
}): { ok: true } | { ok: false; code: 'FORBIDDEN'; message: string } {
  const write = isWriteTool(input.toolId);
  if (!write) return { ok: true };
  if (input.permissions.mode === 'read') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Diese Verbindung darf nur lesen. Schreibzugriff ist nicht freigegeben.',
    };
  }
  // write-with-approval: still allow invoke path; approval UX is Block 4 follow-up.
  // Critical tools remain Owned/Policy gated in the shared dispatcher.
  return { ok: true };
}
