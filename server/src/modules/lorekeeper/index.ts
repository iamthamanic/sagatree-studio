/**
 * lorekeeper module public API — wiki / relationships / chronicle / notes / canvas / quests.
 * Location: server/src/modules/lorekeeper/index.ts
 *
 * New secure host module (does not activate quarantined Edge lorekeeper / quests).
 */
import type { Actor } from '../identity/index.ts';
import type { HostDatabase } from '../../persistence/open-database.ts';
import type { ProjectPorts } from '../project/index.ts';
import {
  createLorekeeperStore,
  type LoreAccess,
  type LorekeeperStore,
} from './internal/lorekeeper-store.ts';

export const LOREKEEPER_PUBLIC_ACTIVATION_AUTHORIZED = true as const;

export type LorekeeperResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

function actorIds(actor: Actor | null | undefined): readonly string[] {
  if (!actor?.actorId) return [];
  if (actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)) {
    return [
      actor.actorId,
      ...actor.linkedSoloActorIds.filter((id) => typeof id === 'string' && id.length > 0),
    ];
  }
  return [actor.actorId];
}

function requireActor(actor: Actor | null | undefined): actor is Actor {
  return Boolean(actor?.actorId);
}

export type LorekeeperPorts = {
  readonly moduleId: 'lorekeeper';
  readonly publicActivationAuthorized: true;
  readonly resolveAccess: (
    actor: Actor,
    sagaPublicId: string,
  ) => LorekeeperResult<{ projectId: string; access: LoreAccess; ownerUserId: string }>;
  readonly store: LorekeeperStore;
};

export function createLorekeeperPorts(deps: {
  readonly db: HostDatabase;
  readonly project: ProjectPorts;
}): LorekeeperPorts {
  const store = createLorekeeperStore(deps.db);

  function resolveAccess(
    actor: Actor,
    sagaPublicId: string,
  ): LorekeeperResult<{ projectId: string; access: LoreAccess; ownerUserId: string }> {
    if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
    const ids = actorIds(actor);
    const project = deps.project.resolveByPublicId(sagaPublicId.trim());
    if (!project) return { ok: false, error: 'not-found' };
    const isGm = deps.project.isProjectGm(project.id, ids);
    const isMember = isGm || deps.project.isActiveMember(project.id, ids);
    if (!isMember) return { ok: false, error: 'not-authorized' };
    return {
      ok: true,
      value: {
        projectId: project.id,
        ownerUserId: actor.actorId,
        access: { isGm, isMember, actorIds: ids },
      },
    };
  }

  return {
    moduleId: 'lorekeeper',
    publicActivationAuthorized: true,
    resolveAccess,
    store,
  };
}

export function createLorekeeperPortsStub(): LorekeeperPorts {
  const denied = <T,>(): LorekeeperResult<T> => ({ ok: false, error: 'db-unavailable' });
  return {
    moduleId: 'lorekeeper',
    publicActivationAuthorized: true,
    resolveAccess: () => denied(),
    store: null as unknown as LorekeeperStore,
  };
}
