/**
 * aiberto-tools write handlers — hardened propose/confirm/dismiss (AIB-07 / #1130).
 * Location: server/src/application/aiberto-tools/write-handlers.ts
 *
 * Security & correctness invariants:
 * - Persistent store required (fail-closed 503 if omitted).
 * - Rate-limit enforced BEFORE DB reads / audit inserts.
 * - Cross-owner / session mismatch never leaks proposal.id or toolId into caller's audit log.
 * - Private vs missing definition returns identical 403 FORBIDDEN message.
 * - Single-transaction commit via inventory.putOwnedInventory(afterUpdateUnderLock).
 * - Nonce & idempotencyKey stored SHA-256 hashed only; sessionId bound for remote-account.
 * - Inventory v2 compliant: enforces stackLimit, initializes containers, stores notes in state.note.
 */
import { randomUUID } from 'node:crypto';
import type { Actor } from '../../modules/identity/index.ts';
import {
  actorIdsForGovernance,
  type PolicyDecision,
} from '../../modules/permissions/index.ts';
import type { CharacterPorts } from '../../modules/character/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { WorldPorts } from '../../modules/world/index.ts';
import {
  consumeAibertoAskRateLimit,
  type AibertoRateLimitStore,
} from '../../modules/ai/index.ts';
import { getAibertoToolDef, isAibertoToolId, type AibertoToolId } from './registry.ts';
import {
  NON_DISCLOSING_MAP_FORBIDDEN_MSG,
  buildAtlasUpsertPayload,
  hasForbiddenKeyRecursive,
  isAtlasWriteToolId,
  loadEditableAtlasMapForActor,
  parseAtlasWriteArgs,
  proposeAtlasWriteTool,
} from './atlas-tools.ts';
import {
  AIBERTO_PROPOSAL_RETENTION_MS,
  canonicalizeArgs,
  computeArgsHash,
  computeInventoryRevision,
  isAibertoToolsWriteEnabled,
  isWriteToolAllowed,
  sha256Hex,
  timingSafeEqualString,
  type AibertoToolAuditRecord,
  type AibertoWriteProposalStore,
} from './write-proposals.ts';

const BASE_SLOT_COUNT = 20;
const QUICK_SLOT_COUNT = 4;
const MAX_IDEMPOTENCY_KEY_LEN = 128;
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

function resolveTargetResource(
  toolId: string,
  rawArgs: Record<string, unknown>,
): { readonly targetResourceType: 'character_inventory' | 'world_atlas_map'; readonly targetResourceId: string | null } {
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

function actorUserId(actor: Actor): string | null {
  const id = typeof actor?.actorId === 'string' ? actor.actorId.trim() : '';
  return id || null;
}

function actorSessionId(actor: Actor): string | null {
  if (actor.kind === 'remote-account' && typeof actor.sessionId === 'string') {
    const trimmed = actor.sessionId.trim();
    return trimmed || null;
  }
  return null;
}

function sessionMatchesProposal(actor: Actor, proposalSessionId: string | null): boolean {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildEmptyInventoryV2(): Record<string, unknown> {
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

function cloneInventoryV2OrEmpty(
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

function resolveItemMaxStack(payload: Readonly<Record<string, unknown>>): number {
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

function resolveContainerCapacity(payload: Readonly<Record<string, unknown>>): number {
  const candidate =
    typeof payload.containerCapacity === 'number'
      ? payload.containerCapacity
      : typeof payload.capacity === 'number'
        ? payload.capacity
        : DEFAULT_CONTAINER_CAPACITY;
  if (!Number.isInteger(candidate) || candidate < 1) return DEFAULT_CONTAINER_CAPACITY;
  return Math.min(candidate, MAX_CONTAINER_CAPACITY);
}

function parseInventoryAddArgs(args: Record<string, unknown>):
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

function buildInventoryAddArgsHash(parsed: {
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

export function createAibertoWriteHandlers(deps: WriteHandlersDeps) {
  function resolveOwnedCharacterForActor(
    actor: Actor,
    characterId: string,
  ):
    | { readonly ok: true; readonly owningId: string; readonly name: string }
    | { readonly ok: false; readonly code: 'FORBIDDEN' | 'INTERNAL'; readonly httpStatus: number } {
    const ownerIds = actorIdsForGovernance(actor);
    for (const ownerId of ownerIds) {
      const owned = deps.character.getOwnedCharacter(ownerId, characterId);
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

  function consumeWriteBudget(userId: string): boolean {
    return consumeAibertoAskRateLimit(
      deps.rateLimitStore,
      `aiberto-tools-write:${userId}`,
      deps.budgetPerMinute,
      deps.rateWindowSeconds,
    ).ok;
  }

  function computeCurrentInvRevision(inv: {
    readonly schemaVersion: number;
    readonly inventory: Readonly<Record<string, unknown>>;
    readonly updatedAt: string;
  } | null): string {
    if (!inv) return 'empty';
    return computeInventoryRevision({
      schemaVersion: inv.schemaVersion,
      inventoryJson: JSON.stringify(inv.inventory),
      updatedAt: inv.updatedAt,
    });
  }

  async function propose(
    actor: Actor,
    input: { readonly toolId: unknown; readonly args?: unknown },
  ): Promise<AibertoToolProposeResult> {
    if (!isAibertoToolsWriteEnabled(deps.envGet)) {
      return {
        status: 'disabled',
        code: 'FLAG_DISABLED',
        message: 'Aiberto-Schreibtools sind deaktiviert (AIBERTO_TOOLS_WRITE_ENABLED).',
      };
    }
    const userId = actorUserId(actor);
    if (!userId) {
      return { status: 'error', code: 'AUTH_DENIED', message: 'Nicht angemeldet.', httpStatus: 401 };
    }
    if (!deps.authorize(actor).allow) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Keine Berechtigung für Aiberto-Tools.',
        httpStatus: 403,
      };
    }
    const proposalStore = deps.proposalStore;
    if (!proposalStore) {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Persistenter Proposal-Speicher ist nicht verfügbar.',
        httpStatus: 503,
      };
    }
    if (!consumeWriteBudget(userId)) {
      return {
        status: 'error',
        code: 'BUDGET_EXCEEDED',
        message: 'Tool-Budget erschöpft. Bitte kurz warten.',
        httpStatus: 429,
      };
    }

    try {
      if (typeof input.toolId !== 'string' || !input.toolId.trim()) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'toolId fehlt oder ist ungültig.',
          httpStatus: 400,
        };
      }
      const toolIdRaw = input.toolId.trim();
      const toolDef = isAibertoToolId(toolIdRaw) ? getAibertoToolDef(toolIdRaw) : null;
      if (!toolDef || toolDef.kind !== 'write') {
        return {
          status: 'error',
          code: 'TOOL_UNKNOWN',
          message: 'Unbekanntes Schreib-Tool.',
          httpStatus: 400,
        };
      }
      const toolId = toolDef.id;
      const nowMs = deps.now().getTime();
      if (!isWriteToolAllowed(toolId, deps.envGet)) {
        const deniedTarget = isRecord(input.args)
          ? resolveTargetResource(toolId, input.args)
          : { targetResourceType: null, targetResourceId: null };
        proposalStore.recordAudit({
          proposalId: null,
          actorId: userId,
          toolId,
          action: 'denied',
          argsHash: '',
          targetResourceType: deniedTarget.targetResourceType,
          targetResourceId: deniedTarget.targetResourceId,
          outcomeCode: 'TOOL_NOT_ALLOWLISTED',
          nowMs,
        });
        return {
          status: 'error',
          code: 'TOOL_NOT_ALLOWLISTED',
          message: 'Schreib-Tool ist nicht freigegeben.',
          httpStatus: 403,
          toolId,
        };
      }

      let args: Record<string, unknown> = {};
      if (input.args !== undefined && input.args !== null) {
        if (!isRecord(input.args)) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'args muss ein Objekt sein.',
            httpStatus: 400,
            toolId,
          };
        }
        if (hasForbiddenKeyRecursive(input.args)) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'Ungültige reservierte Schlüssel in den Argumenten.',
            httpStatus: 400,
            toolId,
          };
        }
        if (Buffer.byteLength(JSON.stringify(input.args), 'utf8') > deps.maxArgsBytes) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'args überschreiten die Größengrenze.',
            httpStatus: 413,
            toolId,
          };
        }
        args = deps.stripElevatedArgs(input.args);
      }

      if (toolId === 'inventory.add') {
        const parsed = parseInventoryAddArgs(args);
        if (!parsed.ok) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: parsed.message,
            httpStatus: 400,
            toolId,
          };
        }
        const { argsJson, argsHash } = buildInventoryAddArgsHash(parsed);
        const owned = resolveOwnedCharacterForActor(actor, parsed.characterId);
        if (!owned.ok) {
          proposalStore.recordAudit({
            proposalId: null,
            actorId: userId,
            toolId,
            action: 'denied',
            argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: owned.code,
            nowMs,
          });
          return {
            status: 'error',
            code: owned.code,
            message:
              owned.code === 'FORBIDDEN'
                ? 'Charakter nicht gefunden oder kein Zugriff.'
                : 'Charakter nicht verfügbar.',
            httpStatus: owned.httpStatus,
            toolId,
          };
        }
        const defRes = deps.inventory.getDefinition([owned.owningId], parsed.definitionId);
        if (!defRes.ok && defRes.error !== 'not-authorized') {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Item-Katalog nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (!defRes.ok || !defRes.value || defRes.value.status !== 'active') {
          proposalStore.recordAudit({
            proposalId: null,
            actorId: userId,
            toolId,
            action: 'denied',
            argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: 'DEFINITION_NOT_VISIBLE',
            nowMs,
          });
          // Single non-disclosing 403 message for missing, archived, or foreign definitions (M-1).
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Item-Definition nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        const maxStack = resolveItemMaxStack(defRes.value.payload);
        if (parsed.quantity > maxStack) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: `Maximale Stapelgröße für ${defRes.value.name} ist ${maxStack}.`,
            httpStatus: 400,
            toolId,
          };
        }
        const invRes = deps.inventory.getOwnedInventory(owned.owningId, parsed.characterId);
        if (!invRes.ok) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Inventar nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        const baseState = cloneInventoryV2OrEmpty(
          invRes.value?.inventory ?? null,
          invRes.value?.inventoryParseError,
        );
        if (!baseState) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'Aktueller Inventarzustand ist ungültig oder beschädigt.',
            httpStatus: 409,
            toolId,
          };
        }
        const baseSlots = baseState.baseSlots as (string | null)[];
        const emptySlotIdx = baseSlots.findIndex((slot) => slot === null);
        if (emptySlotIdx < 0) {
          return {
            status: 'error',
            code: 'INVENTORY_FULL',
            message: 'Alle 20 Basis-Inventarplätze sind belegt.',
            httpStatus: 409,
            toolId,
          };
        }
        const expectedRevision = computeCurrentInvRevision(invRes.value);
        const itemName = defRes.value.name;
        const preview: Record<string, unknown> = {
          characterId: parsed.characterId,
          characterName: owned.name,
          definitionId: parsed.definitionId,
          itemName,
          quantity: parsed.quantity,
          ...(parsed.notes ? { notes: parsed.notes } : {}),
          currentItemCount: Object.keys(baseState.instances as Record<string, unknown>).length,
          targetSlotIndex: emptySlotIdx,
        };
        const created = proposalStore.createProposal({
          actorId: userId,
          sessionId: actorSessionId(actor),
          toolId,
          argsJson,
          argsHash,
          expectedRevision,
          summaryDe: `${parsed.quantity}× ${itemName} zu ${owned.name} hinzufügen`,
          previewJson: JSON.stringify(preview),
          targetResourceType: 'character_inventory',
          targetResourceId: parsed.characterId,
          nowMs,
        });
        return {
          status: 'proposed',
          proposal: {
            proposalId: created.record.id,
            toolId,
            argsHash: created.record.argsHash,
            expectedRevision: created.record.expectedRevision,
            nonce: created.plaintextNonce,
            summaryDe: created.record.summaryDe,
            preview,
            status: 'pending',
            expiresAt: created.record.expiresAt,
            createdAt: created.record.createdAt,
          },
        };
      }

      if (isAtlasWriteToolId(toolId)) {
        return proposeAtlasWriteTool({
          world: deps.world,
          proposalStore,
          actor,
          userId,
          sessionId: actorSessionId(actor),
          toolId,
          args,
          nowMs,
        });
      }

      return {
        status: 'error',
        code: 'TOOL_UNKNOWN',
        message: 'Schreib-Tool nicht unterstützt.',
        httpStatus: 400,
        toolId,
      };
    } catch {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Vorschlag konnte nicht erstellt werden.',
        httpStatus: 500,
      };
    }
  }

  async function confirmProposal(
    actor: Actor,
    input: {
      readonly proposalId: unknown;
      readonly nonce: unknown;
      readonly argsHash: unknown;
      readonly expectedRevision: unknown;
      readonly idempotencyKey?: unknown;
    },
  ): Promise<AibertoToolConfirmResult> {
    if (!isAibertoToolsWriteEnabled(deps.envGet)) {
      return {
        status: 'disabled',
        code: 'FLAG_DISABLED',
        message: 'Aiberto-Schreibtools sind deaktiviert (AIBERTO_TOOLS_WRITE_ENABLED).',
      };
    }
    const userId = actorUserId(actor);
    if (!userId) {
      return { status: 'error', code: 'AUTH_DENIED', message: 'Nicht angemeldet.', httpStatus: 401 };
    }
    if (!deps.authorize(actor).allow) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Keine Berechtigung für Aiberto-Tools.',
        httpStatus: 403,
      };
    }
    const proposalStore = deps.proposalStore;
    if (!proposalStore) {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Persistenter Proposal-Speicher ist nicht verfügbar.',
        httpStatus: 503,
      };
    }
    if (!consumeWriteBudget(userId)) {
      return {
        status: 'error',
        code: 'BUDGET_EXCEEDED',
        message: 'Tool-Budget erschöpft. Bitte kurz warten.',
        httpStatus: 429,
      };
    }

    try {
      const proposalId = typeof input.proposalId === 'string' ? input.proposalId.trim() : '';
      const nonce = typeof input.nonce === 'string' ? input.nonce.trim() : '';
      const argsHash = typeof input.argsHash === 'string' ? input.argsHash.trim() : '';
      const expectedRevision =
        typeof input.expectedRevision === 'string' ? input.expectedRevision.trim() : '';
      let idempotencyKey: string | null = null;
      if (input.idempotencyKey !== undefined && input.idempotencyKey !== null && input.idempotencyKey !== '') {
        if (typeof input.idempotencyKey !== 'string') {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'idempotencyKey muss ein Text sein.',
            httpStatus: 400,
          };
        }
        const trimmedKey = input.idempotencyKey.trim();
        if (trimmedKey.length > MAX_IDEMPOTENCY_KEY_LEN) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: `idempotencyKey darf höchstens ${MAX_IDEMPOTENCY_KEY_LEN} Zeichen lang sein.`,
            httpStatus: 400,
          };
        }
        idempotencyKey = trimmedKey || null;
      }
      if (!proposalId || !nonce || !argsHash || !expectedRevision) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'proposalId, nonce, argsHash und expectedRevision sind erforderlich.',
          httpStatus: 400,
        };
      }

      const nowMs = deps.now().getTime();
      const nowIso = new Date(nowMs).toISOString();
      const proposal = proposalStore.getProposal(proposalId);
      // H-1: Never leak foreign proposal existence or toolId into caller's audit log.
      if (
        !proposal ||
        proposal.actorId !== userId ||
        !sessionMatchesProposal(actor, proposal.sessionId)
      ) {
        proposalStore.recordAudit({
          proposalId: null,
          actorId: userId,
          toolId: 'unknown',
          action: 'denied',
          argsHash: '',
          targetResourceType: null,
          targetResourceId: null,
          outcomeCode: 'FORBIDDEN',
          nowMs,
        });
        return {
          status: 'error',
          code: 'FORBIDDEN',
          message: 'Vorschlag nicht gefunden oder kein Zugriff.',
          httpStatus: 403,
        };
      }

      let rawArgs: Record<string, unknown> = {};
      try {
        const parsedRaw: unknown = JSON.parse(proposal.argsJson);
        if (isRecord(parsedRaw)) rawArgs = parsedRaw;
      } catch {
        return {
          status: 'error',
          code: 'INTERNAL',
          message: 'Vorschlagsdaten konnten nicht gelesen werden.',
          httpStatus: 500,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }
      const target = resolveTargetResource(proposal.toolId, rawArgs);
      const idempotencyKeyHash = idempotencyKey ? sha256Hex(idempotencyKey) : null;

      if (
        !timingSafeEqualString(sha256Hex(nonce), proposal.nonceHash) ||
        !timingSafeEqualString(argsHash, proposal.argsHash)
      ) {
        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'denied',
          argsHash: proposal.argsHash,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          outcomeCode: 'INVALID_CONFIRMATION',
          nowMs,
        });
        return {
          status: 'error',
          code: 'INVALID_CONFIRMATION',
          message: 'Bestätigungstoken oder Argument-Hash stimmt nicht überein.',
          httpStatus: 403,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }

      // Idempotent replay (SCN-016) BEFORE allowlist check; still enforces window, revision & ownership.
      if (proposal.status === 'applied') {
        const updatedMs = Date.parse(proposal.updatedAt);
        const withinWindow =
          Number.isFinite(updatedMs) && nowMs - updatedMs <= AIBERTO_PROPOSAL_RETENTION_MS;
        const keyMatches = Boolean(
          idempotencyKeyHash &&
            proposal.confirmIdempotencyKeyHash &&
            timingSafeEqualString(idempotencyKeyHash, proposal.confirmIdempotencyKeyHash),
        );
        const revMatches = timingSafeEqualString(expectedRevision, proposal.expectedRevision);
        if (keyMatches && withinWindow && revMatches) {
          if (isAtlasWriteToolId(proposal.toolId)) {
            const worldProfileId =
              typeof rawArgs.worldProfileId === 'string' ? rawArgs.worldProfileId.trim() : '';
            if (
              !worldProfileId ||
              !deps.world.canEditWorld(actorIdsForGovernance(actor), worldProfileId)
            ) {
              proposalStore.recordAudit({
                proposalId: proposal.id,
                actorId: userId,
                toolId: proposal.toolId,
                action: 'denied',
                argsHash: proposal.argsHash,
                targetResourceType: target.targetResourceType,
                targetResourceId: target.targetResourceId,
                outcomeCode: 'FORBIDDEN',
                nowMs,
              });
              return {
                status: 'error',
                code: 'FORBIDDEN',
                message: 'Atlas-Karte nicht gefunden oder kein Zugriff.',
                httpStatus: 403,
                proposalId: proposal.id,
                toolId: proposal.toolId,
              };
            }
          } else if (
            target.targetResourceId &&
            !resolveOwnedCharacterForActor(actor, target.targetResourceId).ok
          ) {
            proposalStore.recordAudit({
              proposalId: proposal.id,
              actorId: userId,
              toolId: proposal.toolId,
              action: 'denied',
              argsHash: proposal.argsHash,
              targetResourceType: target.targetResourceType,
              targetResourceId: target.targetResourceId,
              outcomeCode: 'FORBIDDEN',
              nowMs,
            });
            return {
              status: 'error',
              code: 'FORBIDDEN',
              message: 'Charakter nicht gefunden oder kein Zugriff.',
              httpStatus: 403,
              proposalId: proposal.id,
              toolId: proposal.toolId,
            };
          }
          let parsedResult: unknown = {};
          try {
            parsedResult = proposal.resultJson ? JSON.parse(proposal.resultJson) : {};
          } catch {
            parsedResult = {};
          }
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'replayed',
            argsHash: proposal.argsHash,
            targetResourceType: target.targetResourceType,
            targetResourceId: target.targetResourceId,
            outcomeCode: 'IDEMPOTENT_REPLAY',
            nowMs,
          });
          return {
            status: 'ok',
            idempotentReplay: true,
            proposalId: proposal.id,
            toolId: proposal.toolId as AibertoToolId,
            data: parsedResult,
          };
        }
        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'denied',
          argsHash: proposal.argsHash,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          outcomeCode: 'PROPOSAL_ALREADY_CONSUMED',
          nowMs,
        });
        return {
          status: 'error',
          code: 'PROPOSAL_ALREADY_CONSUMED',
          message: 'Dieser Vorschlag wurde bereits ausgeführt.',
          httpStatus: 409,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }

      if (!isWriteToolAllowed(proposal.toolId, deps.envGet)) {
        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'denied',
          argsHash: proposal.argsHash,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          outcomeCode: 'TOOL_NOT_ALLOWLISTED',
          nowMs,
        });
        return {
          status: 'error',
          code: 'TOOL_NOT_ALLOWLISTED',
          message: 'Schreib-Tool ist nicht mehr freigegeben.',
          httpStatus: 403,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }

      if (proposal.status !== 'pending') {
        return {
          status: 'error',
          code: 'PROPOSAL_NOT_PENDING',
          message: `Vorschlag ist nicht mehr offen (Status: ${proposal.status}).`,
          httpStatus: 409,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }

      // Fail-closed expiry check (NaN expiresAt is treated as expired).
      const expiresMs = Date.parse(proposal.expiresAt);
      if (!Number.isFinite(expiresMs) || nowMs > expiresMs) {
        proposalStore.markStatus(proposal.id, 'expired', nowIso);
        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'expired',
          argsHash: proposal.argsHash,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          outcomeCode: 'PROPOSAL_EXPIRED',
          nowMs,
        });
        return {
          status: 'error',
          code: 'PROPOSAL_EXPIRED',
          message: 'Dieser Vorschlag ist abgelaufen (TTL 15 Minuten).',
          httpStatus: 410,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }

      if (!timingSafeEqualString(expectedRevision, proposal.expectedRevision)) {
        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'stale',
          argsHash: proposal.argsHash,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          outcomeCode: 'STALE_REVISION',
          nowMs,
        });
        return {
          status: 'error',
          code: 'STALE_REVISION',
          message: 'Die angegebene Revision stimmt nicht mit dem Vorschlag überein.',
          httpStatus: 409,
          proposalId: proposal.id,
          toolId: proposal.toolId,
        };
      }

      if (proposal.toolId === 'inventory.add') {
        const parsed = parseInventoryAddArgs(rawArgs);
        if (!parsed.ok) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: target.targetResourceType,
            targetResourceId: target.targetResourceId,
            outcomeCode: 'INVALID_ARGS',
            nowMs,
          });
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: parsed.message,
            httpStatus: 400,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }

        // Fresh re-AuthZ at commit time (SCN-015).
        const owned = resolveOwnedCharacterForActor(actor, parsed.characterId);
        if (!owned.ok) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'denied',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: owned.code,
            nowMs,
          });
          return {
            status: 'error',
            code: owned.code,
            message: 'Charakter nicht gefunden oder kein Zugriff.',
            httpStatus: owned.httpStatus,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const defRes = deps.inventory.getDefinition([owned.owningId], parsed.definitionId);
        if (!defRes.ok || !defRes.value || defRes.value.status !== 'active') {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'denied',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: 'DEFINITION_NOT_VISIBLE',
            nowMs,
          });
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Item-Definition nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const maxStack = resolveItemMaxStack(defRes.value.payload);
        if (parsed.quantity > maxStack) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: `Maximale Stapelgröße für ${defRes.value.name} ist ${maxStack}.`,
            httpStatus: 400,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const invRes = deps.inventory.getOwnedInventory(owned.owningId, parsed.characterId);
        if (!invRes.ok) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: 'INVENTORY_READ_FAILED',
            nowMs,
          });
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Inventar nicht verfügbar.',
            httpStatus: 503,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const currentRevision = computeCurrentInvRevision(invRes.value);
        if (currentRevision !== proposal.expectedRevision) {
          proposalStore.markStatus(proposal.id, 'stale', nowIso);
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'stale',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: 'STALE_REVISION',
            nowMs,
          });
          return {
            status: 'error',
            code: 'STALE_REVISION',
            message: 'Das Inventar wurde seit dem Vorschlag verändert. Bitte neu vorschlagen.',
            httpStatus: 409,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const nextState = cloneInventoryV2OrEmpty(
          invRes.value?.inventory ?? null,
          invRes.value?.inventoryParseError,
        );
        if (!nextState) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: 'CORRUPT_INVENTORY',
            nowMs,
          });
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'Aktueller Inventarzustand ist ungültig oder beschädigt.',
            httpStatus: 409,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const baseSlots = nextState.baseSlots as (string | null)[];
        const emptySlotIdx = baseSlots.findIndex((slot) => slot === null);
        if (emptySlotIdx < 0) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: 'INVENTORY_FULL',
            nowMs,
          });
          return {
            status: 'error',
            code: 'INVENTORY_FULL',
            message: 'Alle 20 Basis-Inventarplätze sind belegt.',
            httpStatus: 409,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const instanceId = randomUUID();
        const instances = nextState.instances as Record<string, Record<string, unknown>>;
        instances[instanceId] = {
          instanceId,
          definitionId: parsed.definitionId,
          quantity: parsed.quantity,
          ...(parsed.notes ? { state: { note: parsed.notes } } : {}),
        };
        if (defRes.value.payload.type === 'container') {
          const capacity = resolveContainerCapacity(defRes.value.payload);
          const containers = nextState.containers as Record<string, (string | null)[]>;
          containers[instanceId] = Array.from({ length: capacity }, () => null);
        }
        baseSlots[emptySlotIdx] = instanceId;

        let appliedResultData: Record<string, unknown> | null = null;
        // Single-transaction atomic commit: inventory UPDATE + conditional proposal UPDATE.
        const writeRes = deps.inventory.putOwnedInventory(
          owned.owningId,
          parsed.characterId,
          nextState,
          {
            expectedRevision: proposal.expectedRevision,
            computeRevision: (locked) =>
              proposal.expectedRevision === 'empty'
                ? locked.schemaVersion === 0 &&
                  (locked.inventoryJson.trim() === '' || locked.inventoryJson.trim() === '{}')
                  ? 'empty'
                  : computeInventoryRevision(locked)
                : computeInventoryRevision(locked),
            afterUpdateUnderLock: (written) => {
              const newRevision = computeInventoryRevision({
                schemaVersion: written.schemaVersion,
                inventoryJson: written.inventoryJson,
                updatedAt: written.updatedAt,
              });
              appliedResultData = {
                characterId: parsed.characterId,
                instanceId,
                definitionId: parsed.definitionId,
                itemName: defRes.value!.name,
                quantity: parsed.quantity,
                slotIndex: emptySlotIdx,
                newRevision,
              };
              const transitioned = proposalStore.markApplied(
                proposal.id,
                idempotencyKeyHash,
                JSON.stringify(appliedResultData),
                nowIso,
              );
              if (!transitioned) {
                return { ok: false, error: 'proposal-already-consumed' };
              }
              return { ok: true, value: true as const };
            },
          },
        );
        if (!writeRes.ok) {
          if (writeRes.error === 'proposal-already-consumed') {
            const latest = proposalStore.getProposal(proposal.id);
            if (
              latest &&
              latest.status === 'applied' &&
              idempotencyKeyHash &&
              latest.confirmIdempotencyKeyHash &&
              timingSafeEqualString(idempotencyKeyHash, latest.confirmIdempotencyKeyHash)
            ) {
              let parsedResult: unknown = {};
              try {
                parsedResult = latest.resultJson ? JSON.parse(latest.resultJson) : {};
              } catch {
                parsedResult = {};
              }
              proposalStore.recordAudit({
                proposalId: proposal.id,
                actorId: userId,
                toolId: proposal.toolId,
                action: 'replayed',
                argsHash: proposal.argsHash,
                targetResourceType: 'character_inventory',
                targetResourceId: parsed.characterId,
                outcomeCode: 'IDEMPOTENT_REPLAY',
                nowMs,
              });
              return {
                status: 'ok',
                idempotentReplay: true,
                proposalId: proposal.id,
                toolId: proposal.toolId as AibertoToolId,
                data: parsedResult,
              };
            }
            return {
              status: 'error',
              code: 'PROPOSAL_ALREADY_CONSUMED',
              message: 'Dieser Vorschlag wurde bereits verarbeitet.',
              httpStatus: 409,
              proposalId: proposal.id,
              toolId: proposal.toolId,
            };
          }
          if (writeRes.error === 'stale-revision') {
            const latest = proposalStore.getProposal(proposal.id);
            if (latest?.status === 'applied') {
              if (
                idempotencyKeyHash &&
                latest.confirmIdempotencyKeyHash &&
                timingSafeEqualString(idempotencyKeyHash, latest.confirmIdempotencyKeyHash)
              ) {
                let parsedResult: unknown = {};
                try {
                  parsedResult = latest.resultJson ? JSON.parse(latest.resultJson) : {};
                } catch {
                  parsedResult = {};
                }
                return {
                  status: 'ok',
                  idempotentReplay: true,
                  proposalId: proposal.id,
                  toolId: proposal.toolId as AibertoToolId,
                  data: parsedResult,
                };
              }
              return {
                status: 'error',
                code: 'PROPOSAL_ALREADY_CONSUMED',
                message: 'Dieser Vorschlag wurde bereits ausgeführt.',
                httpStatus: 409,
                proposalId: proposal.id,
                toolId: proposal.toolId,
              };
            }
            if (proposalStore.markStatus(proposal.id, 'stale', nowIso)) {
              proposalStore.recordAudit({
                proposalId: proposal.id,
                actorId: userId,
                toolId: proposal.toolId,
                action: 'stale',
                argsHash: proposal.argsHash,
                targetResourceType: 'character_inventory',
                targetResourceId: parsed.characterId,
                outcomeCode: 'STALE_REVISION',
                nowMs,
              });
            }
            return {
              status: 'error',
              code: 'STALE_REVISION',
              message: 'Das Inventar wurde zwischenzeitlich verändert.',
              httpStatus: 409,
              proposalId: proposal.id,
              toolId: proposal.toolId,
            };
          }
          const forbidden =
            writeRes.error === 'not-authorized' ||
            writeRes.error === 'not-found' ||
            writeRes.error === 'definition-not-visible';
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: forbidden ? 'denied' : 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'character_inventory',
            targetResourceId: parsed.characterId,
            outcomeCode: forbidden ? 'FORBIDDEN' : 'WRITE_FAILED',
            nowMs,
          });
          return {
            status: 'error',
            code: forbidden ? 'FORBIDDEN' : 'INTERNAL',
            message: forbidden
              ? 'Kein Zugriff auf Charakter oder Item-Definition.'
              : 'Inventar-Änderung fehlgeschlagen.',
            httpStatus: forbidden ? 403 : 500,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }

        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'confirmed',
          argsHash: proposal.argsHash,
          targetResourceType: 'character_inventory',
          targetResourceId: parsed.characterId,
          outcomeCode: 'APPLIED',
          nowMs,
        });
        return {
          status: 'ok',
          idempotentReplay: false,
          proposalId: proposal.id,
          toolId: proposal.toolId as AibertoToolId,
          data: appliedResultData ?? {},
        };
      }

      if (isAtlasWriteToolId(proposal.toolId)) {
        const parsedRes = parseAtlasWriteArgs(proposal.toolId, rawArgs, { generatePinId: false });
        if (!parsedRes.ok) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: target.targetResourceType,
            targetResourceId: target.targetResourceId,
            outcomeCode: 'INVALID_ARGS',
            nowMs,
          });
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: parsedRes.message,
            httpStatus: 400,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const parsed = parsedRes.value;
        // Fresh re-AuthZ at commit time (GM / world owner + same worldProfileId).
        const editable = loadEditableAtlasMapForActor(
          deps.world,
          actor,
          parsed.worldProfileId,
          parsed.mapId,
        );
        if (!editable.ok) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: editable.code === 'FORBIDDEN' ? 'denied' : 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'world_atlas_map',
            targetResourceId: parsed.mapId,
            outcomeCode: editable.code,
            nowMs,
          });
          return {
            status: 'error',
            code: editable.code,
            message:
              editable.code === 'FORBIDDEN'
                ? NON_DISCLOSING_MAP_FORBIDDEN_MSG
                : 'Atlas-Speicher ist nicht verfügbar.',
            httpStatus: editable.httpStatus,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        if (String(editable.map.revision) !== proposal.expectedRevision) {
          if (proposalStore.markStatus(proposal.id, 'stale', nowIso)) {
            proposalStore.recordAudit({
              proposalId: proposal.id,
              actorId: userId,
              toolId: proposal.toolId,
              action: 'stale',
              argsHash: proposal.argsHash,
              targetResourceType: 'world_atlas_map',
              targetResourceId: parsed.mapId,
              outcomeCode: 'STALE_REVISION',
              nowMs,
            });
          }
          return {
            status: 'error',
            code: 'STALE_REVISION',
            message: 'Die Atlas-Karte wurde seit dem Vorschlag verändert. Bitte neu vorschlagen.',
            httpStatus: 409,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        const payloadRes = buildAtlasUpsertPayload(editable.map, parsed);
        if (!payloadRes.ok) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'world_atlas_map',
            targetResourceId: parsed.mapId,
            outcomeCode: payloadRes.code,
            nowMs,
          });
          return {
            status: 'error',
            code: payloadRes.code,
            message: payloadRes.message,
            httpStatus: payloadRes.httpStatus,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }

        const writeRes = deps.world.upsertWorldAtlasMap(actor, payloadRes.input);
        if (!writeRes.ok) {
          if (writeRes.error === '40001') {
            const latest = proposalStore.getProposal(proposal.id);
            if (latest?.status === 'applied') {
              const updatedMs = Date.parse(latest.updatedAt);
              const withinWindow =
                Number.isFinite(updatedMs) && nowMs - updatedMs <= AIBERTO_PROPOSAL_RETENTION_MS;
              const keyMatches = Boolean(
                idempotencyKeyHash &&
                  latest.confirmIdempotencyKeyHash &&
                  timingSafeEqualString(idempotencyKeyHash, latest.confirmIdempotencyKeyHash),
              );
              if (
                keyMatches &&
                withinWindow &&
                deps.world.canEditWorld(actorIdsForGovernance(actor), parsed.worldProfileId)
              ) {
                let parsedResult: unknown = {};
                try {
                  parsedResult = latest.resultJson ? JSON.parse(latest.resultJson) : {};
                } catch {
                  parsedResult = {};
                }
                proposalStore.recordAudit({
                  proposalId: proposal.id,
                  actorId: userId,
                  toolId: proposal.toolId,
                  action: 'replayed',
                  argsHash: proposal.argsHash,
                  targetResourceType: 'world_atlas_map',
                  targetResourceId: parsed.mapId,
                  outcomeCode: 'IDEMPOTENT_REPLAY',
                  nowMs,
                });
                return {
                  status: 'ok',
                  idempotentReplay: true,
                  proposalId: proposal.id,
                  toolId: proposal.toolId as AibertoToolId,
                  data: parsedResult,
                };
              }
              proposalStore.recordAudit({
                proposalId: proposal.id,
                actorId: userId,
                toolId: proposal.toolId,
                action: 'denied',
                argsHash: proposal.argsHash,
                targetResourceType: 'world_atlas_map',
                targetResourceId: parsed.mapId,
                outcomeCode: 'PROPOSAL_ALREADY_CONSUMED',
                nowMs,
              });
              return {
                status: 'error',
                code: 'PROPOSAL_ALREADY_CONSUMED',
                message: 'Dieser Vorschlag wurde bereits ausgeführt.',
                httpStatus: 409,
                proposalId: proposal.id,
                toolId: proposal.toolId,
              };
            }
            if (proposalStore.markStatus(proposal.id, 'stale', nowIso)) {
              proposalStore.recordAudit({
                proposalId: proposal.id,
                actorId: userId,
                toolId: proposal.toolId,
                action: 'stale',
                argsHash: proposal.argsHash,
                targetResourceType: 'world_atlas_map',
                targetResourceId: parsed.mapId,
                outcomeCode: 'STALE_REVISION',
                nowMs,
              });
            }
            return {
              status: 'error',
              code: 'STALE_REVISION',
              message: 'Die Atlas-Karte wurde zwischenzeitlich verändert.',
              httpStatus: 409,
              proposalId: proposal.id,
              toolId: proposal.toolId,
            };
          }
          if (writeRes.error === '22023' || writeRes.error === '23514') {
            proposalStore.recordAudit({
              proposalId: proposal.id,
              actorId: userId,
              toolId: proposal.toolId,
              action: 'failed',
              argsHash: proposal.argsHash,
              targetResourceType: 'world_atlas_map',
              targetResourceId: parsed.mapId,
              outcomeCode: 'INVALID_ARGS',
              nowMs,
            });
            return {
              status: 'error',
              code: 'INVALID_ARGS',
              message: 'Ungültige Atlas-Kartendaten.',
              httpStatus: 400,
              proposalId: proposal.id,
              toolId: proposal.toolId,
            };
          }
          if (writeRes.error === '42501') {
            proposalStore.recordAudit({
              proposalId: proposal.id,
              actorId: userId,
              toolId: proposal.toolId,
              action: 'denied',
              argsHash: proposal.argsHash,
              targetResourceType: 'world_atlas_map',
              targetResourceId: parsed.mapId,
              outcomeCode: 'FORBIDDEN',
              nowMs,
            });
            return {
              status: 'error',
              code: 'FORBIDDEN',
              message: NON_DISCLOSING_MAP_FORBIDDEN_MSG,
              httpStatus: 403,
              proposalId: proposal.id,
              toolId: proposal.toolId,
            };
          }
          const isUnavailable = writeRes.error === 'store-unavailable';
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'world_atlas_map',
            targetResourceId: parsed.mapId,
            outcomeCode: isUnavailable ? 'STORE_UNAVAILABLE' : 'WRITE_FAILED',
            nowMs,
          });
          return {
            status: 'error',
            code: 'INTERNAL',
            message: isUnavailable
              ? 'Atlas-Speicher ist nicht verfügbar.'
              : 'Atlas-Änderung fehlgeschlagen.',
            httpStatus: isUnavailable ? 503 : 500,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }

        const appliedData = {
          ...payloadRes.resultMeta,
          newRevision: String(writeRes.value.revision),
          revision: writeRes.value.revision,
        };
        const transitioned = proposalStore.markApplied(
          proposal.id,
          idempotencyKeyHash,
          JSON.stringify(appliedData),
          nowIso,
        );
        if (!transitioned) {
          proposalStore.recordAudit({
            proposalId: proposal.id,
            actorId: userId,
            toolId: proposal.toolId,
            action: 'failed',
            argsHash: proposal.argsHash,
            targetResourceType: 'world_atlas_map',
            targetResourceId: parsed.mapId,
            outcomeCode: 'PROPOSAL_ALREADY_CONSUMED',
            nowMs,
          });
          return {
            status: 'error',
            code: 'PROPOSAL_ALREADY_CONSUMED',
            message: 'Dieser Vorschlag wurde bereits verarbeitet.',
            httpStatus: 409,
            proposalId: proposal.id,
            toolId: proposal.toolId,
          };
        }
        proposalStore.recordAudit({
          proposalId: proposal.id,
          actorId: userId,
          toolId: proposal.toolId,
          action: 'confirmed',
          argsHash: proposal.argsHash,
          targetResourceType: 'world_atlas_map',
          targetResourceId: parsed.mapId,
          outcomeCode: 'APPLIED',
          nowMs,
        });
        return {
          status: 'ok',
          idempotentReplay: false,
          proposalId: proposal.id,
          toolId: proposal.toolId as AibertoToolId,
          data: appliedData,
        };
      }

      return {
        status: 'error',
        code: 'TOOL_UNKNOWN',
        message: 'Schreib-Tool nicht unterstützt.',
        httpStatus: 400,
        proposalId: proposal.id,
        toolId: proposal.toolId,
      };
    } catch {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Bestätigung konnte nicht ausgeführt werden.',
        httpStatus: 500,
      };
    }
  }

  async function dismissProposal(
    actor: Actor,
    input: { readonly proposalId: unknown },
  ): Promise<AibertoToolDismissResult> {
    if (!isAibertoToolsWriteEnabled(deps.envGet)) {
      return {
        status: 'error',
        code: 'FLAG_DISABLED',
        message: 'Aiberto-Schreibtools sind deaktiviert (AIBERTO_TOOLS_WRITE_ENABLED).',
        httpStatus: 503,
      };
    }
    const userId = actorUserId(actor);
    if (!userId) {
      return { status: 'error', code: 'AUTH_DENIED', message: 'Nicht angemeldet.', httpStatus: 401 };
    }
    if (!deps.authorize(actor).allow) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Keine Berechtigung für Aiberto-Tools.',
        httpStatus: 403,
      };
    }
    const proposalStore = deps.proposalStore;
    if (!proposalStore) {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Persistenter Proposal-Speicher ist nicht verfügbar.',
        httpStatus: 503,
      };
    }
    if (!consumeWriteBudget(userId)) {
      return {
        status: 'error',
        code: 'BUDGET_EXCEEDED',
        message: 'Tool-Budget erschöpft. Bitte kurz warten.',
        httpStatus: 429,
      };
    }
    try {
      const proposalId = typeof input.proposalId === 'string' ? input.proposalId.trim() : '';
      if (!proposalId) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'proposalId ist erforderlich.',
          httpStatus: 400,
        };
      }
      const nowMs = deps.now().getTime();
      const nowIso = new Date(nowMs).toISOString();
      const proposal = proposalStore.getProposal(proposalId);
      if (
        !proposal ||
        proposal.actorId !== userId ||
        !sessionMatchesProposal(actor, proposal.sessionId)
      ) {
        proposalStore.recordAudit({
          proposalId: null,
          actorId: userId,
          toolId: 'unknown',
          action: 'denied',
          argsHash: '',
          targetResourceType: null,
          targetResourceId: null,
          outcomeCode: 'FORBIDDEN',
          nowMs,
        });
        return {
          status: 'error',
          code: 'FORBIDDEN',
          message: 'Vorschlag nicht gefunden oder kein Zugriff.',
          httpStatus: 403,
        };
      }
      if (proposal.status !== 'pending' || !proposalStore.markStatus(proposal.id, 'dismissed', nowIso)) {
        return {
          status: 'error',
          code: 'PROPOSAL_NOT_PENDING',
          message: `Vorschlag ist nicht mehr offen (Status: ${proposal.status}).`,
          httpStatus: 409,
        };
      }
      let rawArgs: Record<string, unknown> = {};
      try {
        const parsedRaw: unknown = JSON.parse(proposal.argsJson);
        if (isRecord(parsedRaw)) rawArgs = parsedRaw;
      } catch {
        rawArgs = {};
      }
      const target = resolveTargetResource(proposal.toolId, rawArgs);
      proposalStore.recordAudit({
        proposalId: proposal.id,
        actorId: userId,
        toolId: proposal.toolId,
        action: 'dismissed',
        argsHash: proposal.argsHash,
        targetResourceType: target.targetResourceType,
        targetResourceId: target.targetResourceId,
        outcomeCode: 'DISMISSED',
        nowMs,
      });
      return { status: 'ok', proposalId: proposal.id, proposalStatus: 'dismissed' };
    } catch {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Vorschlag konnte nicht verworfen werden.',
        httpStatus: 500,
      };
    }
  }

  function listAuditForActor(actor: Actor, limit?: number): readonly AibertoToolAuditRecord[] {
    const userId = actorUserId(actor);
    if (!userId || !deps.proposalStore) return [];
    return deps.proposalStore.listAuditForActor(userId, limit);
  }

  return { propose, confirmProposal, dismissProposal, listAuditForActor };
}
