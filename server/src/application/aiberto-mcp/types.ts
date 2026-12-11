/**
 * aiberto-mcp types — Local-First MCP connection + activity contracts.
 * Location: server/src/application/aiberto-mcp/types.ts
 */

export type AibertoMcpTransport = 'stdio' | 'streamable-http' | 'remote';

export type AibertoMcpPermissionMode = 'read' | 'write' | 'write-with-approval';

export type AibertoMcpPermissions = {
  readonly mode: AibertoMcpPermissionMode;
  /** Empty = all projects the owner can access (still Owned/Policy gated). */
  readonly projectIds: readonly string[];
};

export type AibertoMcpActivityStatus =
  | 'received'
  | 'authorized'
  | 'awaiting_approval'
  | 'running'
  | 'success'
  | 'error'
  | 'denied'
  | 'cancelled';

export type AibertoMcpConnectionRecord = {
  readonly id: string;
  readonly ownerUserId: string;
  readonly displayName: string;
  /** Claimed label only — never treat as verified vendor identity. */
  readonly claimedClientType: string;
  readonly transport: AibertoMcpTransport;
  readonly permissions: AibertoMcpPermissions;
  readonly enabled: boolean;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly lastSeenAt: string | null;
  readonly lastVerifiedAt: string | null;
};

export type AibertoMcpActivityEvent = {
  readonly eventId: string;
  readonly runId: string;
  readonly ownerUserId: string;
  readonly connectionId: string;
  readonly claimedClientType: string;
  readonly displayName: string;
  readonly transport: AibertoMcpTransport;
  readonly toolId: string;
  readonly status: AibertoMcpActivityStatus;
  readonly entityRefs: readonly string[];
  readonly summary: string | null;
  readonly errorCode: string | null;
  readonly approvalStatus: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly durationMs: number | null;
};

export const DEFAULT_MCP_PERMISSIONS: AibertoMcpPermissions = {
  mode: 'read',
  projectIds: [],
};
