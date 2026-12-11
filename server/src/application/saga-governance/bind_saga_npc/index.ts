/**
 * bind_saga_npc — attach a readable library NPC or creature to a saga.
 * Location: server/src/application/saga-governance/bind_saga_npc/index.ts
 *
 * Personal and world definitions must be readable by the actor.
 * Core and builtin catalog ids have no database row; the name is taken
 * from the request and length-checked.
 */
import type { Actor } from '../../../modules/identity/index.ts';
import type { NpcCreaturePorts } from '../../../modules/npc-creature/index.ts';
import {
  actorIdsForGovernance,
  type PermissionsPorts,
} from '../../../modules/permissions/index.ts';

function payloadName(payload: Record<string, unknown>): string {
  const displayName = payload.displayName;
  const name = payload.name;
  if (typeof displayName === 'string' && displayName.trim()) return displayName.trim();
  if (typeof name === 'string' && name.trim()) return name.trim();
  return '';
}

function catalogName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (name.length < 1 || name.length > 80) return null;
  if (/[\r\n\u0000]/.test(name)) return null;
  return name;
}

export function bindSagaNpcUseCase(deps: {
  readonly permissions: PermissionsPorts;
  readonly npc: NpcCreaturePorts;
}) {
  return (actor: Actor, projectId: string, definitionId: string, requestedName: unknown) => {
    const store = deps.permissions.sagaGovernance;
    if (!store) return { ok: false as const, error: 'store-unavailable' };
    const ids = actorIdsForGovernance(actor);
    if (ids.length === 0) return { ok: false as const, error: 'not authenticated' };
    const id = definitionId.trim();
    if (!id) return { ok: false as const, error: '22023' };

    const loaded = deps.npc.getDefinition(actor, id);
    if (!loaded.ok) {
      return {
        ok: false as const,
        error: /not[_-]?authorized|forbidden/i.test(loaded.error) ? 'not-authorized' : loaded.error,
      };
    }
    if (loaded.value) {
      if (loaded.value.status === 'archived') return { ok: false as const, error: 'not-authorized' };
      const name = payloadName(loaded.value.payload);
      if (!name) return { ok: false as const, error: '22023' };
      return store.bindNpc(ids, projectId, id, name);
    }
    if (id.startsWith('core:') || id.startsWith('builtin:')) {
      const name = catalogName(requestedName);
      if (!name) return { ok: false as const, error: '22023' };
      return store.bindNpc(ids, projectId, id, name);
    }
    return { ok: false as const, error: 'not-authorized' };
  };
}
