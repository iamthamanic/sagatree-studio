/**
 * Propose handler for `inventory.add` Aiberto write proposals.
 * Location: server/src/application/aiberto-tools/write-handlers-propose-inventory.ts
 */
import type { Actor } from '../../modules/identity/index.ts';
import type { CharacterPorts } from '../../modules/character/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { AibertoWriteProposalStore } from './write-proposals.ts';
import {
  actorSessionId,
  buildInventoryAddArgsHash,
  cloneInventoryV2OrEmpty,
  computeCurrentInvRevision,
  parseInventoryAddArgs,
  resolveItemMaxStack,
  resolveOwnedCharacterForActor,
  type AibertoToolProposeResult,
} from './write-handlers-shared.ts';

export function proposeInventoryAdd(params: {
  readonly character: CharacterPorts;
  readonly inventory: InventoryPorts;
  readonly proposalStore: AibertoWriteProposalStore;
  readonly actor: Actor;
  readonly userId: string;
  readonly args: Record<string, unknown>;
  readonly nowMs: number;
}): AibertoToolProposeResult {
  const { character, inventory, proposalStore, actor, userId, args, nowMs } = params;
  const toolId = 'inventory.add' as const;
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
  const owned = resolveOwnedCharacterForActor(character, actor, parsed.characterId);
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
  const defRes = inventory.getDefinition([owned.owningId], parsed.definitionId);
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
  const invRes = inventory.getOwnedInventory(owned.owningId, parsed.characterId);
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
