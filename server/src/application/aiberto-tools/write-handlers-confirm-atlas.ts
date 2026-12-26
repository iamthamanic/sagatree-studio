/**
 * Confirm handler for Atlas Aiberto write proposals.
 * Location: server/src/application/aiberto-tools/write-handlers-confirm-atlas.ts
 */
import type { Actor } from '../../modules/identity/index.ts';
import { actorIdsForGovernance } from '../../modules/permissions/index.ts';
import type { WorldPorts } from '../../modules/world/index.ts';
import type { AibertoToolId } from './registry.ts';
import {
  NON_DISCLOSING_MAP_FORBIDDEN_MSG,
  buildAtlasUpsertPayload,
  loadEditableAtlasMapForActor,
  parseAtlasWriteArgs,
  type AtlasWriteToolId,
} from './atlas-tools.ts';
import {
  AIBERTO_PROPOSAL_RETENTION_MS,
  timingSafeEqualString,
  type AibertoWriteProposalRecord,
  type AibertoWriteProposalStore,
} from './write-proposals.ts';
import {
  safeParseResultJson,
  type AibertoToolConfirmResult,
} from './write-handlers-shared.ts';

export function confirmAtlasWriteProposal(params: {
  readonly world: WorldPorts;
  readonly proposalStore: AibertoWriteProposalStore;
  readonly actor: Actor;
  readonly userId: string;
  readonly toolId: AtlasWriteToolId;
  readonly proposal: AibertoWriteProposalRecord;
  readonly rawArgs: Record<string, unknown>;
  readonly targetResourceType: 'character_inventory' | 'world_atlas_map';
  readonly targetResourceId: string | null;
  readonly idempotencyKeyHash: string | null;
  readonly nowMs: number;
  readonly nowIso: string;
}): AibertoToolConfirmResult {
  const {
    world,
    proposalStore,
    actor,
    userId,
    toolId,
    proposal,
    rawArgs,
    targetResourceType,
    targetResourceId,
    idempotencyKeyHash,
    nowMs,
    nowIso,
  } = params;

  const parsedRes = parseAtlasWriteArgs(toolId, rawArgs, { generatePinId: false });
  if (!parsedRes.ok) {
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
      message: parsedRes.message,
      httpStatus: 400,
      proposalId: proposal.id,
      toolId: proposal.toolId,
    };
  }
  const parsed = parsedRes.value;
  // Fresh re-AuthZ at commit time (GM / world owner + same worldProfileId).
  const editable = loadEditableAtlasMapForActor(world, actor, parsed.worldProfileId, parsed.mapId);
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

  const writeRes = world.upsertWorldAtlasMap(actor, payloadRes.input);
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
          world.canEditWorld(actorIdsForGovernance(actor), parsed.worldProfileId)
        ) {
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
            data: safeParseResultJson(latest.resultJson),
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
