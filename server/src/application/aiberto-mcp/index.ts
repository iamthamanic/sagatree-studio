/**
 * aiberto-mcp — Local-First MCP application surface (connections + activity).
 * Location: server/src/application/aiberto-mcp/index.ts
 */
export type {
  AibertoMcpActivityEvent,
  AibertoMcpActivityStatus,
  AibertoMcpConnectionRecord,
  AibertoMcpPermissionMode,
  AibertoMcpPermissions,
  AibertoMcpTransport,
} from './types.ts';
export { DEFAULT_MCP_PERMISSIONS } from './types.ts';
export { createAibertoMcpActivityHub, type AibertoMcpActivityHub } from './activity-hub.ts';
export {
  createSqliteAibertoMcpStore,
  type AibertoMcpStore,
  type CreateConnectionInput,
} from './sqlite-store.ts';
export { authorizeMcpToolCall, isWriteTool } from './permissions.ts';
export {
  resolveAibertoMcpRemoteAccess,
  allowNonLoopbackMcpHttp,
  type AibertoMcpRemoteAccessConfig,
} from './remote-access.ts';
