/**
 * lorekeeper module public API — wiki / relationships / chronicle / notes / canvas / quests.
 * Location: server/src/modules/lorekeeper/index.ts
 *
 * New secure host module (does not activate quarantined Edge lorekeeper / quests).
 */
import type { Actor } from '../identity/index.ts';
import type { HostDatabase } from '../../persistence/open-database.ts';
import type { ProjectPorts } from '../project/index.ts';
import type { WorldPorts, WorldSettingsPatch } from '../world/index.ts';
import {
  createLorekeeperStore,
  type LoreAccess,
  type LoreExternalMentionCandidate,
  type LorekeeperStore,
} from './internal/lorekeeper-store.ts';

export type { LoreExternalMentionCandidate, LoreAccess };

export const LOREKEEPER_PUBLIC_ACTIVATION_AUTHORIZED = true as const;

export type LorekeeperResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

export type LoreWorldSettingsDto = {
  readonly worldId: string;
  readonly title: string;
  readonly settingGenre: string;
  readonly currencyLabel: string;
  readonly namingStyleTags: readonly string[];
  readonly canEdit: boolean;
};

export type LoreSagaMemberDto = {
  readonly userId: string;
  readonly role: string;
};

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
  ) => LorekeeperResult<{
    projectId: string;
    worldId: string | null;
    access: LoreAccess;
    ownerUserId: string;
  }>;
  readonly listActiveMembers: (projectId: string) => readonly LoreSagaMemberDto[];
  readonly getWorldSettings: (actor: Actor, worldId: string | null) => LoreWorldSettingsDto | null;
  readonly updateWorldSettings: (
    actor: Actor,
    worldId: string,
    patch: WorldSettingsPatch,
  ) => LorekeeperResult<LoreWorldSettingsDto>;
  readonly listWorldPlaceCandidates: (
    actor: Actor,
    worldId: string | null,
    isGm: boolean,
    sagaPublicId: string,
  ) => readonly LoreExternalMentionCandidate[];
  readonly store: LorekeeperStore;
};

export function createLorekeeperPorts(deps: {
  readonly db: HostDatabase;
  readonly project: ProjectPorts;
  readonly world?: WorldPorts | null;
}): LorekeeperPorts {
  const store = createLorekeeperStore(deps.db);

  function resolveAccess(
    actor: Actor,
    sagaPublicId: string,
  ): LorekeeperResult<{
    projectId: string;
    worldId: string | null;
    access: LoreAccess;
    ownerUserId: string;
  }> {
    if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
    const ids = actorIds(actor);
    const project = deps.project.resolveByPublicId(sagaPublicId.trim());
    if (!project) return { ok: false, error: 'not-found' };
    const isGm = deps.project.isProjectGm(project.id, ids);
    const isMember = isGm || deps.project.isActiveMember(project.id, ids);
    if (!isMember) return { ok: false, error: 'not-authorized' };
    const full = deps.project.getProject(project.id);
    const worldId = full.ok ? full.value.worldId : null;
    return {
      ok: true,
      value: {
        projectId: project.id,
        worldId: worldId && worldId.trim() ? worldId.trim() : null,
        ownerUserId: actor.actorId,
        access: { isGm, isMember, actorIds: ids },
      },
    };
  }

  function listActiveMembers(projectId: string): readonly LoreSagaMemberDto[] {
    return deps.project.listActiveMembers(projectId).map((m) => ({
      userId: m.userId,
      role: m.role,
    }));
  }

  function getWorldSettings(actor: Actor, worldId: string | null): LoreWorldSettingsDto | null {
    if (!deps.world || !worldId) return null;
    const res = deps.world.read.getWorld(actor, worldId);
    if (!res.ok) return null;
    const canEdit = deps.world.canEditWorld(actorIds(actor), worldId);
    return {
      worldId: res.value.id,
      title: res.value.title,
      settingGenre: res.value.settingGenre,
      currencyLabel: res.value.currencyLabel,
      namingStyleTags: res.value.namingStyleTags,
      canEdit,
    };
  }

  function updateWorldSettings(
    actor: Actor,
    worldId: string,
    patch: WorldSettingsPatch,
  ): LorekeeperResult<LoreWorldSettingsDto> {
    if (!deps.world) return { ok: false, error: 'world-unavailable' };
    if (!deps.world.canEditWorld(actorIds(actor), worldId)) {
      return { ok: false, error: 'not-authorized' };
    }
    const res = deps.world.updateOwnedWorld(actor, worldId, patch);
    if (!res.ok) return { ok: false, error: res.error };
    return {
      ok: true,
      value: {
        worldId: res.value.id,
        title: res.value.title,
        settingGenre: res.value.settingGenre,
        currencyLabel: res.value.currencyLabel,
        namingStyleTags: res.value.namingStyleTags,
        canEdit: true,
      },
    };
  }

  function listWorldPlaceCandidates(
    actor: Actor,
    worldId: string | null,
    isGm: boolean,
    sagaPublicId: string,
  ): readonly LoreExternalMentionCandidate[] {
    if (!deps.world || !worldId) return [];
    const res = deps.world.listWorldPlaces(actor, worldId, !isGm, sagaPublicId);
    if (!res.ok) return [];
    return res.value.map((p) => ({
      kind: 'world_place' as const,
      id: p.id,
      label: p.name,
      subtitle: p.kind,
    }));
  }

  return {
    moduleId: 'lorekeeper',
    publicActivationAuthorized: true,
    resolveAccess,
    listActiveMembers,
    getWorldSettings,
    updateWorldSettings,
    listWorldPlaceCandidates,
    store,
  };
}

export function createLorekeeperPortsStub(): LorekeeperPorts {
  const denied = <T,>(): LorekeeperResult<T> => ({ ok: false, error: 'db-unavailable' });
  return {
    moduleId: 'lorekeeper',
    publicActivationAuthorized: true,
    resolveAccess: () => denied(),
    listActiveMembers: () => [],
    getWorldSettings: () => null,
    updateWorldSettings: () => denied(),
    listWorldPlaceCandidates: () => [],
    store: null as unknown as LorekeeperStore,
  };
}
