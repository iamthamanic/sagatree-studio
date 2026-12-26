/**
 * Shared types, guards, inventory v2 helpers, and auth helpers for Aiberto write handlers.
 * Location: server/src/application/aiberto-tools/write-handlers-shared.ts
 */
import type { Actor } from '../../modules/identity/index.ts';
import {
  actorIdsForGovernance,
  type PolicyDecision,
} from '../../modules/permissions/index.ts';
import type { CharacterPorts } from '../../modules/character/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { WorldPorts } from '../../modules/world/index.ts';
import type { AibertoRateLimitStore } from '../../modules/ai/index.ts';
import type { AibertoToolId } from './registry.ts';
import { isAtlasWriteToolId } from './atlas-tools.ts';
import {
  canonicalizeArgs,
  computeArgsHash,
  computeInventoryRevision,
  timingSafeEqualString,
  type AibertoWriteProposalStore,
} from './write-proposals.ts';

export const BASE_SLOT_COUNT = 20;
export const QUICK_SLOT_COUNT = 4;
export const MAX_IDEMPOTENCY_KEY_LEN = 128;
const DEFAULT_CONTAINER_CAPACITY = 6;
const MAX_CONTAINER_CAPACITY = 40;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type WriteHandlerErrorCode =
  | 'FLAG_DISABLED'
  | 'AUTH_DENIED'
  | 'TOOL_UNKNOWN'
  | 'TOOL_NOT_ALLOWLISTED'
  | 'INVALID_ARGS'
  | 'INVALID_CONFIRMATION'
  | 'CONFIRMATION_REQUIRED'
  | 'PROPOSAL_EXPIRED'
  | 'PROPOSAL_ALREADY_CONSUMED'
  | 'PROPOSAL_NOT_PENDING'
  | 'STALE_REVISION'
  | 'INVENTORY_FULL'
  | 'BUDGET_EXCEEDED'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INTERNAL';

export type AibertoWriteProposalPublicDto = {
  readonly proposalId: string;
  readonly toolId: AibertoToolId;
  readonly argsHash: string;
  readonly expectedRevision: string;
  readonly nonce: string;
  readonly summaryDe: string;
  readonly preview: Record<string, unknown>;
  readonly status: 'pending';
  readonly expiresAt: string;
  readonly createdAt: string;
};

export type AibertoToolProposeResult =
  | { readonly status: 'proposed'; readonly proposal: AibertoWriteProposalPublicDto }
  | { readonly status: 'disabled'; readonly code: 'FLAG_DISABLED'; readonly message: string }
  | {
      readonly status: 'error';
      readonly code: WriteHandlerErrorCode;
      readonly message: string;
      readonly httpStatus: number;
      readonly toolId?: string;
    };

export type AibertoToolConfirmResult =
  | {
      readonly status: 'ok';
      readonly idempotentReplay: boolean;
      readonly proposalId: string;
      readonly toolId: AibertoToolId;
      readonly data: unknown;
    }
  | { readonly status: 'disabled'; readonly code: 'FLAG_DISABLED'; readonly message: string }
  | {
      readonly status: 'error';
      readonly code: WriteHandlerErrorCode;
      readonly message: string;
      readonly httpStatus: number;
      readonly proposalId?: string;
      readonly toolId?: string;
    };

export type AibertoToolDismissResult =
  | { readonly status: 'ok'; readonly proposalId: string; readonly proposalStatus: 'dismissed' }
  | {
      readonly status: 'error';
      readonly code: WriteHandlerErrorCode;
      readonly message: string;
      readonly httpStatus: number;
    };

export type WriteHandlersDeps = {
  readonly envGet: (key: string) => string | undefined;
  readonly authorize: (actor: Actor) => PolicyDecision;
  readonly character: CharacterPorts;
  readonly inventory: InventoryPorts;
  readonly world: WorldPorts;
  readonly proposalStore: AibertoWriteProposalStore | null;
  readonly rateLimitStore: AibertoRateLimitStore;
  readonly budgetPerMinute: number;
  readonly rateWindowSeconds: number;
  readonly maxArgsBytes: number;
  readonly now: () => Date;
  readonly stripElevatedArgs: (args: Record<string, unknown>) => Record<string, unknown>;
};

export function resolveTargetResource(
  toolId: string,
  rawArgs: Record<string, unknown>,
): {
  readonly targetResourceType: 'character_inventory' | 'world_atlas_map';
  readonly targetResourceId: string | null;
} {
  if (isAtlasWriteToolId(toolId)) {
    const mapId = typeof rawArgs.mapId === 'string' && rawArgs.mapId.trim() ? rawArgs.mapId.trim() : null;
    return { targetResourceType: 'world_atlas_map', targetResourceId: mapId };
  }
  const characterId =
    typeof rawArgs.characterId === 'string' && rawArgs.characterId.trim()
      ? rawArgs.characterId.trim()
      : null;
  return { targetResourceType: 'character_inventory', targetResourceId: characterId };
}

export function actorUserId(actor: Actor): string | null {
  const id = typeof actor?.actorId === 'string' ? actor.actorId.trim() : '';
  return id || null;
}

export function actorSessionId(actor: Actor): string | null {
  if (actor.kind === 'remote-account' && typeof actor.sessionId === 'string') {
    const trimmed = actor.sessionId.trim();
    return trimmed || null;
  }
  return null;
}

export function sessionMatchesProposal(actor: Actor, proposalSessionId: string | null): boolean {
  if (proposalSessionId === null) {
    return actor.kind !== 'remote-account';
  }
  if (actor.kind !== 'remote-account') return false;
  const currentSessionId = actorSessionId(actor);
  if (!currentSessionId) return false;
  // Proposals created via MCP (`mcp:<tokenId>`) may be explicitly confirmed/dismissed by the same owner from a real browser session (never via MCP).
  if (proposalSessionId.startsWith('mcp:')) {
    return !currentSessionId.startsWith('mcp:');
  }
  return timingSafeEqualString(currentSessionId, proposalSessionId);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function safeParseResultJson(raw: string | null | undefined): unknown {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function buildEmptyInventoryV2(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    instances: {},
    containers: {},
    equipment: {},
    baseSlots: Array.from({ length: BASE_SLOT_COUNT }, () => null),
    quickSlots: Array.from({ length: QUICK_SLOT_COUNT }, () => null),
    legacyOverflow: [],
  };
}

export function cloneInventoryV2OrEmpty(
  raw: unknown,
  inventoryParseError?: boolean,
): Record<string, unknown> | null {
  if (inventoryParseError) return null;
  if (raw === null || raw === undefined) return buildEmptyInventoryV2();
  if (!isRecord(raw)) return null;
  if (Object.keys(raw).length === 0) return buildEmptyInventoryV2();
  if (
    raw.schemaVersion !== 1 ||
    !isRecord(raw.instances) ||
    !isRecord(raw.containers) ||
    !isRecord(raw.equipment) ||
    !Array.isArray(raw.baseSlots) ||
    raw.baseSlots.length !== BASE_SLOT_COUNT ||
    !raw.baseSlots.every((s) => s === null || (typeof s === 'string' && s.length > 0)) ||
    !Array.isArray(raw.quickSlots) ||
    raw.quickSlots.length !== QUICK_SLOT_COUNT ||
    !raw.quickSlots.every((s) => s === null || (typeof s === 'string' && s.length > 0)) ||
    !Array.isArray(raw.legacyOverflow) ||
    !raw.legacyOverflow.every((id) => typeof id === 'string' && id.length > 0)
  ) {
    return null;
  }
  return structuredClone(raw);
}

export function resolveItemMaxStack(payload: Readonly<Record<string, unknown>>): number {
  if (payload.type === 'container') return 1;
  if (
    typeof payload.stackLimit === 'number' &&
    Number.isInteger(payload.stackLimit) &&
    payload.stackLimit >= 1
  ) {
    return Math.min(payload.stackLimit, 99);
  }
  return payload.stackable === true ? 99 : 1;
}

export function resolveContainerCapacity(payload: Readonly<Record<string, unknown>>): number {
  const candidate =
    typeof payload.containerCapacity === 'number'
      ? payload.containerCapacity
      : typeof payload.capacity === 'number'
        ? payload.capacity
        : DEFAULT_CONTAINER_CAPACITY;
  if (!Number.isInteger(candidate) || candidate < 1) return DEFAULT_CONTAINER_CAPACITY;
  return Math.min(candidate, MAX_CONTAINER_CAPACITY);
}

export function parseInventoryAddArgs(args: Record<string, unknown>):
  | {
      readonly ok: true;
      readonly characterId: string;
      readonly definitionId: string;
      readonly quantity: number;
      readonly notes: string | null;
    }
  | { readonly ok: false; readonly message: string } {
  const characterId = typeof args.characterId === 'string' ? args.characterId.trim() : '';
  const definitionId = typeof args.definitionId === 'string' ? args.definitionId.trim() : '';
  if (!characterId || !definitionId || FORBIDDEN_KEYS.has(characterId) || FORBIDDEN_KEYS.has(definitionId)) {
    return { ok: false, message: 'inventory.add erfordert characterId und definitionId.' };
  }
  let quantity = 1;
  if (args.quantity !== undefined && args.quantity !== null) {
    if (
      typeof args.quantity !== 'number' ||
      !Number.isInteger(args.quantity) ||
      args.quantity < 1 ||
      args.quantity > 99
    ) {
      return { ok: false, message: 'quantity muss eine ganze Zahl zwischen 1 und 99 sein.' };
    }
    quantity = args.quantity;
  }
  let notes: string | null = null;
  if (args.notes !== undefined && args.notes !== null) {
    if (typeof args.notes !== 'string') {
      return { ok: false, message: 'notes muss ein Text sein.' };
    }
    const trimmed = args.notes.trim();
    if (trimmed.length > 200) {
      return { ok: false, message: 'notes darf höchstens 200 Zeichen lang sein.' };
    }
    notes = trimmed || null;
  }
  return { ok: true, characterId, definitionId, quantity, notes };
}

export function buildInventoryAddArgsHash(parsed: {
  readonly characterId: string;
  readonly definitionId: string;
  readonly quantity: number;
  readonly notes: string | null;
}): { readonly argsJson: string; readonly argsHash: string } {
  const argsJson = canonicalizeArgs({
    characterId: parsed.characterId,
    definitionId: parsed.definitionId,
    quantity: parsed.quantity,
    ...(parsed.notes ? { notes: parsed.notes } : {}),
  });
  return { argsJson, argsHash: computeArgsHash('inventory.add', argsJson) };
}

export function computeCurrentInvRevision(
  inv: {
    readonly schemaVersion: number;
    readonly inventory: Readonly<Record<string, unknown>>;
    readonly updatedAt: string;
  } | null,
): string {
  if (!inv) return 'empty';
  return computeInventoryRevision({
    schemaVersion: inv.schemaVersion,
    inventoryJson: JSON.stringify(inv.inventory),
    updatedAt: inv.updatedAt,
  });
}

export function resolveOwnedCharacterForActor(
  character: CharacterPorts,
  actor: Actor,
  characterId: string,
):
  | { readonly ok: true; readonly owningId: string; readonly name: string }
  | { readonly ok: false; readonly code: 'FORBIDDEN' | 'INTERNAL'; readonly httpStatus: number } {
  const ownerIds = actorIdsForGovernance(actor);
  for (const ownerId of ownerIds) {
    const owned = character.getOwnedCharacter(ownerId, characterId);
    if (!owned.ok) {
      if (owned.error === 'not-authorized') continue;
      return { ok: false, code: 'INTERNAL', httpStatus: 503 };
    }
    if (owned.value != null) {
      return { ok: true, owningId: ownerId, name: owned.value.name };
    }
  }
  return { ok: false, code: 'FORBIDDEN', httpStatus: 403 };
}
