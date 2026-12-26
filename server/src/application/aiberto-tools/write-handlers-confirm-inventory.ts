/**
 * Confirm handler for `inventory.add` Aiberto write proposals.
 * Location: server/src/application/aiberto-tools/write-handlers-confirm-inventory.ts
 */
import { randomUUID } from 'node:crypto';
import type { Actor } from '../../modules/identity/index.ts';
import type { CharacterPorts } from '../../modules/character/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { AibertoToolId } from './registry.ts';
import {
  computeInventoryRevision,
  timingSafeEqualString,
  type AibertoWriteProposalRecord,
  type AibertoWriteProposalStore,
} from './write-proposals.ts';
import {
  cloneInventoryV2OrEmpty,
  computeCurrentInvRevision,
  parseInventoryAddArgs,
  resolveContainerCapacity,
  resolveItemMaxStack,
  resolveOwnedCharacterForActor,
  safeParseResultJson,
  type AibertoToolConfirmResult,
} from './write-handlers-shared.ts';

export function confirmInventoryAddProposal(params: {
  readonly character: CharacterPorts;
  readonly inventory: InventoryPorts;
  readonly proposalStore: AibertoWriteProposalStore;
  readonly actor: Actor;
  readonly userId: string;
  readonly proposal: AibertoWriteProposalRecord;
  readonly rawArgs: Record<string, unknown>;
  readonly targetResourceType: 'character_inventory' | 'world_atlas_map';
  readonly targetResourceId: string | null;
  readonly idempotencyKeyHash: string | null;
  readonly nowMs: number;
  readonly nowIso: string;
}): AibertoToolConfirmResult {
  const {
    character,
    inventory,
    proposalStore,
    actor,
    userId,
    proposal,
    rawArgs,
    targetResourceType,
    targetResourceId,
    idempotencyKeyHash,
    nowMs,
    nowIso,
  } = params;

  const parsed = parseInventoryAddArgs(rawArgs);
  if (!parsed.ok) {
    proposalStore.recordAudit({
      proposalId: proposal.id,
      actorId: userId,
      toolId: proposal.toolId,
      action: 'failed',
      argsHash: proposal.argsHash,
      targetResourceType,
      targetResourceId,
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
  const owned = resolveOwnedCharacterForActor(character, actor, parsed.characterId);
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
  const defRes = inventory.getDefinition([owned.owningId], parsed.definitionId);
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
  const invRes = inventory.getOwnedInventory(owned.owningId, parsed.characterId);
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
  const writeRes = inventory.putOwnedInventory(owned.owningId, parsed.characterId, nextState, {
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
  });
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
          data: safeParseResultJson(latest.resultJson),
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
          return {
            status: 'ok',
            idempotentReplay: true,
            proposalId: proposal.id,
            toolId: proposal.toolId as AibertoToolId,
            data: safeParseResultJson(latest.resultJson),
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
