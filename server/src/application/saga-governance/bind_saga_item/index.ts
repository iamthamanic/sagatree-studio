/**
 * bind_saga_item — attach a readable library item to a saga.
 * Location: server/src/application/saga-governance/bind_saga_item/index.ts
 *
 * Persisted definitions must be readable by the actor.
 * Core and builtin catalog ids have no database row; the name is taken
 * from the request and length-checked.
 */
import type { Actor } from '../../../modules/identity/index.ts';
import type { InventoryPorts } from '../../../modules/inventory/index.ts';
import {
  actorIdsForGovernance,
  type PermissionsPorts,
} from '../../../modules/permissions/index.ts';

function catalogName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (name.length < 1 || name.length > 80) return null;
  if (/[\r\n\u0000]/.test(name)) return null;
  return name;
}

function isCatalogOnlyId(id: string): boolean {
  return id.startsWith('core.') || id.startsWith('builtin.');
}

export function bindSagaItemUseCase(deps: {
  readonly permissions: PermissionsPorts;
  readonly inventory: InventoryPorts;
}) {
  return (actor: Actor, projectId: string, definitionId: string, requestedName: unknown) => {
    const store = deps.permissions.sagaGovernance;
    if (!store) return { ok: false as const, error: 'store-unavailable' };
    const ids = actorIdsForGovernance(actor);
    if (ids.length === 0) return { ok: false as const, error: 'not authenticated' };
    const id = definitionId.trim();
    if (!id) return { ok: false as const, error: '22023' };

    const loaded = deps.inventory.getDefinition(ids, id);
    if (!loaded.ok) {
      return {
        ok: false as const,
        error: /not[_-]?authorized|forbidden/i.test(loaded.error) ? 'not-authorized' : loaded.error,
      };
    }
    if (loaded.value) {
      if (loaded.value.status === 'archived') return { ok: false as const, error: 'not-authorized' };
      const name = loaded.value.name.trim();
      if (!name) return { ok: false as const, error: '22023' };
      return store.bindItem(ids, projectId, id, name);
    }
    if (isCatalogOnlyId(id)) {
      const name = catalogName(requestedName);
      if (!name) return { ok: false as const, error: '22023' };
      return store.bindItem(ids, projectId, id, name);
    }
    return { ok: false as const, error: 'not-authorized' };
  };
}
