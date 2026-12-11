/**
 * bind_saga_character — attach an owned library character to a saga.
 * Location: server/src/application/saga-governance/bind_saga_character/index.ts
 *
 * Ownership is checked before the binding write. The client cannot bind
 * another owner's character by sending its id.
 */
import type { CharacterPorts } from '../../../modules/character/index.ts';
import type { Actor } from '../../../modules/identity/index.ts';
import {
  actorIdsForGovernance,
  type PermissionsPorts,
} from '../../../modules/permissions/index.ts';

export function bindSagaCharacterUseCase(deps: {
  readonly permissions: PermissionsPorts;
  readonly character: CharacterPorts;
}) {
  return (actor: Actor, projectId: string, characterId: string) => {
    const store = deps.permissions.sagaGovernance;
    if (!store) return { ok: false as const, error: 'store-unavailable' };
    const ids = actorIdsForGovernance(actor);
    if (ids.length === 0) return { ok: false as const, error: 'not authenticated' };
    const id = characterId.trim();
    if (!id) return { ok: false as const, error: '22023' };

    let name: string | null = null;
    for (const ownerId of ids) {
      const owned = deps.character.getOwnedCharacter(ownerId, id);
      if (owned.ok && owned.value && owned.value.characterType === 'pc') {
        name = owned.value.name.trim();
        break;
      }
    }
    if (!name) return { ok: false as const, error: 'not-authorized' };
    return store.bindCharacter(ids, projectId, id, name);
  };
}
