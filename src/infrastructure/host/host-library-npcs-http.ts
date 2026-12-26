/**
 * host-library-npcs-http — NPC creature definitions, controller assignments,
 * and spawned NPC instance endpoints for the host library HTTP client.
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import {
  defaultHostLibraryEnv,
  hostGetJson,
  hostMutateJson,
  type HostLibraryEnvLike,
} from './host-library-http-core';

/** CUT-02b — list NPC definitions; optional scope / worldProfileId / includeArchived. */
export async function fetchHostLibraryNpcCreatures(
  options: {
    readonly scope?: 'personal' | 'world' | 'core' | 'builtin';
    readonly worldProfileId?: string | null;
    readonly includeArchived?: boolean;
  } = {},
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const qs = new URLSearchParams();
  if (options.scope) qs.set('scope', options.scope);
  if (options.worldProfileId) qs.set('worldProfileId', options.worldProfileId);
  if (options.includeArchived) qs.set('includeArchived', '1');
  const query = qs.toString();
  const body = await hostGetJson<{ definitions?: unknown[] }>(
    `/api/v1/library/npc-creatures${query ? `?${query}` : ''}`,
    'Host-NPC-Katalog nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.definitions) ? body.definitions : [];
}

/** Single NPC definition by id (archived rows included when readable). */
export async function fetchHostLibraryNpcCreatureById(
  definitionId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown | null> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host-NPC nicht erreichbar');
  let response: Response;
  try {
    response = await fetchImpl(
      `${base}/api/v1/library/npc-creatures/${encodeURIComponent(definitionId)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      },
    );
  } catch {
    throw new Error('Host-NPC nicht erreichbar');
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    let detail = '';
    try {
      const body: unknown = await response.json();
      if (body && typeof body === 'object' && 'error' in body) {
        detail = String((body as { error: unknown }).error);
      }
    } catch {
      /* ignore */
    }
    throw new Error(detail ? `Host-NPC laden fehlgeschlagen: ${detail}` : 'Host-NPC laden fehlgeschlagen');
  }
  const body = (await response.json()) as { definition?: unknown };
  return body.definition ?? null;
}

export async function createHostLibraryNpcCreature(
  input: {
    readonly scope: 'personal' | 'world';
    readonly worldProfileId?: string | null;
    readonly draft: unknown;
  },
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ definition?: unknown }>(
    '/api/v1/library/npc-creatures',
    'POST',
    'Host-NPC anlegen fehlgeschlagen',
    input,
    env,
    fetchImpl,
  );
  if (!body.definition) throw new Error('Host-NPC anlegen: leere Antwort');
  return body.definition;
}

export async function updateHostLibraryNpcCreature(
  definitionId: string,
  draft: unknown,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ definition?: unknown }>(
    `/api/v1/library/npc-creatures/${encodeURIComponent(definitionId)}`,
    'PATCH',
    'Host-NPC speichern fehlgeschlagen',
    { draft },
    env,
    fetchImpl,
  );
  if (!body.definition) throw new Error('Host-NPC speichern: leere Antwort');
  return body.definition;
}

export async function archiveHostLibraryNpcCreature(
  definitionId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ definition?: unknown }>(
    `/api/v1/library/npc-creatures/${encodeURIComponent(definitionId)}/archive`,
    'POST',
    'Host-NPC archivieren fehlgeschlagen',
    undefined,
    env,
    fetchImpl,
  );
  if (!body.definition) throw new Error('Host-NPC archivieren: leere Antwort');
  return body.definition;
}

/** CUT-02b — restore archived NPC definition via host port. */
export async function restoreHostLibraryNpcCreature(
  definitionId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ definition?: unknown }>(
    `/api/v1/library/npc-creatures/${encodeURIComponent(definitionId)}/restore`,
    'POST',
    'Host-NPC wiederherstellen fehlgeschlagen',
    {},
    env,
    fetchImpl,
  );
  if (!body.definition) throw new Error('Host-NPC wiederherstellen: leere Antwort');
  return body.definition;
}

/** CUT-02b — duplicate persisted NPC into a new personal row via host port. */
export async function duplicateHostLibraryNpcCreature(
  definitionId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ definition?: unknown }>(
    `/api/v1/library/npc-creatures/${encodeURIComponent(definitionId)}/duplicate`,
    'POST',
    'Host-NPC duplizieren fehlgeschlagen',
    {},
    env,
    fetchImpl,
  );
  if (!body.definition) throw new Error('Host-NPC duplizieren: leere Antwort');
  return body.definition;
}

export type HostNpcControllerAssignmentDto = {
  readonly projectId: string;
  readonly definitionId: string;
  readonly controllerUserId: string | null;
  readonly assignedBy?: string;
  readonly updatedAt?: string;
};

/** CUT-02 — load NPC controller assignment via host product HTTP. */
export async function fetchHostNpcCreatureControllerAssignment(
  projectId: string,
  definitionId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostNpcControllerAssignmentDto | null> {
  const qs = new URLSearchParams({ projectId });
  const body = await hostGetJson<{ assignment?: HostNpcControllerAssignmentDto | null }>(
    `/api/v1/library/npc-creatures/${encodeURIComponent(definitionId)}/controller?${qs.toString()}`,
    'Host-Controller-Zuweisung nicht erreichbar',
    env,
    fetchImpl,
  );
  if (body.assignment === null || body.assignment === undefined) return null;
  if (typeof body.assignment.projectId !== 'string' || typeof body.assignment.definitionId !== 'string') {
    throw new Error('Host-Controller-Zuweisung: ungültige Antwort');
  }
  return body.assignment;
}

/**
 * CUT-02 — assign or clear NPC controller (null clears).
 * Actor is cookie/session only; never send client role claims.
 */
export async function assignHostNpcCreatureController(
  input: {
    readonly projectId: string;
    readonly definitionId: string;
    readonly controllerUserId: string | null;
  },
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostNpcControllerAssignmentDto> {
  const body = await hostMutateJson<{ assignment?: HostNpcControllerAssignmentDto }>(
    `/api/v1/library/npc-creatures/${encodeURIComponent(input.definitionId)}/controller`,
    'POST',
    'Host-Controller-Zuweisung fehlgeschlagen',
    {
      projectId: input.projectId,
      controllerUserId: input.controllerUserId,
    },
    env,
    fetchImpl,
  );
  if (!body.assignment || typeof body.assignment.projectId !== 'string') {
    throw new Error('Host-Controller-Zuweisung: leere Antwort');
  }
  return body.assignment;
}

export type HostNpcInstanceDto = {
  readonly id: string;
  readonly projectId: string;
  readonly sessionId: string | null;
  readonly definitionId: string;
  readonly displayName: string;
  readonly instanceKind: string;
  readonly sequenceNumber: number;
  readonly snapshot: Record<string, unknown>;
  readonly runtime: Record<string, unknown>;
  readonly createdBy?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
};

/** CUT-03 — list NPC instances for a project. */
export async function fetchHostNpcInstances(
  projectId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly HostNpcInstanceDto[]> {
  const qs = new URLSearchParams({ projectId });
  const body = await hostGetJson<{ instances?: HostNpcInstanceDto[] }>(
    `/api/v1/library/npc-instances?${qs.toString()}`,
    'Host-NPC-Instanzen nicht erreichbar',
    env,
    fetchImpl,
  );
  if (!Array.isArray(body.instances)) {
    throw new Error('Host-NPC-Instanzen: ungültige Antwort');
  }
  return body.instances;
}

/** CUT-03 — spawn NPC instance via host product HTTP. */
export async function spawnHostNpcInstance(
  input: {
    readonly projectId: string;
    readonly definitionId: string;
    readonly instanceKind: string;
    readonly snapshot: unknown;
    readonly runtime: unknown;
    readonly displayName: string;
    readonly sequenceNumber: number;
    readonly sessionId?: string | null;
  },
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostNpcInstanceDto> {
  const body = await hostMutateJson<{ instance?: HostNpcInstanceDto }>(
    '/api/v1/library/npc-instances',
    'POST',
    'Host-NPC-Instanz erzeugen fehlgeschlagen',
    {
      projectId: input.projectId,
      definitionId: input.definitionId,
      instanceKind: input.instanceKind,
      snapshot: input.snapshot,
      runtime: input.runtime,
      displayName: input.displayName,
      sequenceNumber: input.sequenceNumber,
      sessionId: input.sessionId ?? null,
    },
    env,
    fetchImpl,
  );
  if (!body.instance || typeof body.instance.id !== 'string') {
    throw new Error('Host-NPC-Instanz erzeugen: leere Antwort');
  }
  return body.instance;
}

/** CUT-03 — update instance runtime. */
export async function updateHostNpcInstanceRuntime(
  instanceId: string,
  runtime: unknown,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostNpcInstanceDto> {
  const body = await hostMutateJson<{ instance?: HostNpcInstanceDto }>(
    `/api/v1/library/npc-instances/${encodeURIComponent(instanceId)}/runtime`,
    'PATCH',
    'Host-NPC-Instanz-Status fehlgeschlagen',
    { runtime },
    env,
    fetchImpl,
  );
  if (!body.instance || typeof body.instance.id !== 'string') {
    throw new Error('Host-NPC-Instanz-Status: leere Antwort');
  }
  return body.instance;
}

/** CUT-03 — remove instance. */
export async function removeHostNpcInstance(
  instanceId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await hostMutateJson(
    `/api/v1/library/npc-instances/${encodeURIComponent(instanceId)}`,
    'DELETE',
    'Host-NPC-Instanz entfernen fehlgeschlagen',
    undefined,
    env,
    fetchImpl,
  );
}
