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
import type { Actor } from '../../modules/identity/index.ts';
import { actorIdsForGovernance } from '../../modules/permissions/index.ts';
import {
  consumeAibertoAskRateLimit,
  hasActionChainBypassAttempt,
} from '../../modules/ai/index.ts';
import { getAibertoToolDef, isAibertoToolId, type AibertoToolId } from './registry.ts';
import {
  hasForbiddenKeyRecursive,
  isAtlasWriteToolId,
  proposeAtlasWriteTool,
} from './atlas-tools.ts';
import {
  AIBERTO_PROPOSAL_RETENTION_MS,
  isAibertoToolsWriteEnabled,
  isWriteToolAllowed,
  sha256Hex,
  timingSafeEqualString,
  type AibertoToolAuditRecord,
} from './write-proposals.ts';
import { confirmAtlasWriteProposal } from './write-handlers-confirm-atlas.ts';
import { confirmInventoryAddProposal } from './write-handlers-confirm-inventory.ts';
import { proposeInventoryAdd } from './write-handlers-propose-inventory.ts';
import {
  MAX_IDEMPOTENCY_KEY_LEN,
  actorSessionId,
  actorUserId,
  isRecord,
  resolveOwnedCharacterForActor,
  resolveTargetResource,
  safeParseResultJson,
  sessionMatchesProposal,
  type AibertoToolConfirmResult,
  type AibertoToolDismissResult,
  type AibertoToolProposeResult,
  type WriteHandlersDeps,
} from './write-handlers-shared.ts';

export type {
  AibertoToolConfirmResult,
  AibertoToolDismissResult,
  AibertoToolProposeResult,
  AibertoWriteProposalPublicDto,
  WriteHandlerErrorCode,
  WriteHandlersDeps,
} from './write-handlers-shared.ts';

export function createAibertoWriteHandlers(deps: WriteHandlersDeps) {
  function consumeWriteBudget(userId: string): boolean {
    return consumeAibertoAskRateLimit(
      deps.rateLimitStore,
      `aiberto-tools-write:${userId}`,
      deps.budgetPerMinute,
      deps.rateWindowSeconds,
    ).ok;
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
        // Strip top-level client confirmation claims (AIB-07 SCN-014); reject nested or action-chain bypasses.
        args = deps.stripElevatedArgs(input.args);
        if (hasActionChainBypassAttempt(args)) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'Ungültige reservierte Schlüssel in den Argumenten.',
            httpStatus: 400,
            toolId,
          };
        }
      }

      if (toolId === 'inventory.add') {
        return proposeInventoryAdd({
          character: deps.character,
          inventory: deps.inventory,
          proposalStore,
          actor,
          userId,
          args,
          nowMs,
        });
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
            !resolveOwnedCharacterForActor(deps.character, actor, target.targetResourceId).ok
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
            data: safeParseResultJson(proposal.resultJson),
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
        return confirmInventoryAddProposal({
          character: deps.character,
          inventory: deps.inventory,
          proposalStore,
          actor,
          userId,
          proposal,
          rawArgs,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          idempotencyKeyHash,
          nowMs,
          nowIso,
        });
      }

      if (isAtlasWriteToolId(proposal.toolId)) {
        return confirmAtlasWriteProposal({
          world: deps.world,
          proposalStore,
          actor,
          userId,
          toolId: proposal.toolId,
          proposal,
          rawArgs,
          targetResourceType: target.targetResourceType,
          targetResourceId: target.targetResourceId,
          idempotencyKeyHash,
          nowMs,
          nowIso,
        });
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
