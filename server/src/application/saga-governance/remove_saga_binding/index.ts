/**
 * remove_saga_binding — drop a library link from a saga.
 * Location: server/src/application/saga-governance/remove_saga_binding/index.ts
 *
 * Deletes only the saga binding. The library definition stays.
 */
import type { Actor } from '../../../modules/identity/index.ts';
import {
  actorIdsForGovernance,
  type PermissionsPorts,
} from '../../../modules/permissions/index.ts';

export function removeSagaBindingUseCase(deps: { readonly permissions: PermissionsPorts }) {
  return (actor: Actor, projectId: string, bindingId: string) => {
    const store = deps.permissions.sagaGovernance;
    if (!store) return { ok: false as const, error: 'store-unavailable' };
    const ids = actorIdsForGovernance(actor);
    if (ids.length === 0) return { ok: false as const, error: 'not authenticated' };
    return store.removeBinding(ids, projectId, bindingId);
  };
}
