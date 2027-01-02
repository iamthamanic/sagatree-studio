/**
 * host-library-http — Browser Library cutover client (credentials cookie / solo host).
 * Location: src/infrastructure/host/host-library-http.ts
 *
 * CUT-20: host product runtime when `VITE_SAGATREE_HOST_AUTH_URL` is set.
 * Legacy `VITE_SAGATREE_HOST_LIBRARY=0` opt-out removed — no Supabase dual-path.
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import {
  defaultHostLibraryEnv as defaultEnv,
  hostGetJson,
  hostMutateJson,
  type HostLibraryEnvLike as EnvLike,
} from './host-library-http-core';

export {
  fetchHostLibraryCharacterPresets,
  fetchHostLibraryCharacterPresetForCharacter,
  createHostLibraryCharacterPreset,
  releaseHostLibraryCharacterPresetVersion,
  renameHostLibraryCharacterPreset,
  duplicateHostLibraryCharacterPreset,
  deleteHostLibraryCharacterPreset,
  fetchHostLibraryAdventureArcs,
  appendHostLibraryAdventureDevelopment,
  fetchHostLibraryAvatarArtifacts,
  fetchHostLibraryAvatarArtifactById,
  createHostLibraryAvatarArtifact,
  activateHostLibraryAvatarArtifact,
} from './host-library-presets-avatars-http';

export {
  fetchHostLibraryNpcCreatures,
  fetchHostLibraryNpcCreatureById,
  createHostLibraryNpcCreature,
  updateHostLibraryNpcCreature,
  archiveHostLibraryNpcCreature,
  restoreHostLibraryNpcCreature,
  duplicateHostLibraryNpcCreature,
  fetchHostNpcCreatureControllerAssignment,
  assignHostNpcCreatureController,
  fetchHostNpcInstances,
  spawnHostNpcInstance,
  updateHostNpcInstanceRuntime,
  removeHostNpcInstance,
  type HostNpcControllerAssignmentDto,
  type HostNpcInstanceDto,
} from './host-library-npcs-http';

export {
  publishHostAsset,
  publishHostAvatarModel,
  type HostPublishedAssetDto,
} from './host-library-assets-http';

export function isHostLibraryEnabled(env: EnvLike = defaultEnv()): boolean {
  return getHostAuthBaseUrl(env) !== null;
}

export type HostLibraryCharacterDto = {
  readonly id: string;
  readonly publicId?: string;
  readonly name: string;
  readonly description?: string;
  readonly class?: string;
  readonly race?: string;
  readonly level?: number;
  readonly sheetStatus?: string;
  readonly portraitUrl?: string | null;
  readonly sheet?: Readonly<Record<string, unknown>>;
  readonly createdAt?: string;
  readonly updatedAt?: string;
};

export async function fetchHostLibraryCharacters(
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly HostLibraryCharacterDto[]> {
  const body = await hostGetJson<{ characters?: HostLibraryCharacterDto[] }>(
    '/api/v1/library/characters',
    'Host-Charakterliste nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.characters) ? body.characters : [];
}

export type HostLibraryProjectDto = {
  readonly id: string;
  readonly publicId?: string;
  readonly code?: string;
  readonly name: string;
  readonly description?: string | null;
  readonly worldId?: string | null;
  readonly worldProfileId?: string | null;
  readonly defaultLookProfileId?: string | null;
  readonly allowPlayerCharacterLookOverride?: boolean;
  readonly sagaId?: string | null;
  readonly sagaVersionId?: string | null;
  readonly sagaTitle?: string | null;
  readonly sagaSlug?: string | null;
  readonly sagaOrigin?: string | null;
  readonly gmUserId: string;
  readonly selfRole?: string | null;
  readonly isHost?: boolean;
  readonly hostOwnerUserId?: string | null;
  readonly status?: string;
  readonly memberCount?: number;
  readonly sessionCount?: number;
  readonly createdAt?: string;
  readonly updatedAt?: string;
};

export async function fetchHostLibraryProjects(
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly HostLibraryProjectDto[]> {
  const body = await hostGetJson<{ projects?: HostLibraryProjectDto[] }>(
    '/api/v1/library/projects',
    'Host-Projekte nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.projects) ? body.projects : [];
}

export type HostLibraryWorldDto = {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
  /** CUT-10 — WO-XXXXX when present. */
  readonly publicId?: string | null;
  /** LORE-01 — world-agnostic setting metadata. */
  readonly settingGenre?: string;
  readonly currencyLabel?: string;
  readonly namingStyleTags?: readonly string[];
};

export async function fetchHostLibraryWorlds(
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly HostLibraryWorldDto[]> {
  const body = await hostGetJson<{ worlds?: HostLibraryWorldDto[] }>(
    '/api/v1/library/worlds',
    'Host-Welten nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.worlds) ? body.worlds : [];
}

/** CUT-10 — GET `/api/v1/library/worlds/by-public-id/:publicId`. */
export async function fetchHostLibraryWorldByPublicId(
  publicId: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostLibraryWorldDto | null> {
  const trimmed = publicId.trim();
  if (!trimmed) return null;
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host-Welt per öffentlicher ID nicht erreichbar');
  let response: Response;
  try {
    response = await fetchImpl(
      `${base}/api/v1/library/worlds/by-public-id/${encodeURIComponent(trimmed)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      },
    );
  } catch {
    throw new Error('Host-Welt per öffentlicher ID nicht erreichbar');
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
    throw new Error(
      detail
        ? `Host-Welt per öffentlicher ID laden fehlgeschlagen: ${detail}`
        : 'Host-Welt per öffentlicher ID laden fehlgeschlagen',
    );
  }
  const body = (await response.json()) as { world?: HostLibraryWorldDto };
  return body.world ?? null;
}

export async function createHostLibraryCharacter(
  payload: Readonly<Record<string, unknown>>,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostLibraryCharacterDto> {
  const body = await hostMutateJson<{ character?: HostLibraryCharacterDto }>(
    '/api/v1/library/characters',
    'POST',
    'Host-Charakteranlage nicht erreichbar',
    payload,
    env,
    fetchImpl,
  );
  if (!body.character) throw new Error('Host-Charakteranlage: leere Antwort');
  return body.character;
}

export async function fetchHostLibraryCharacter(
  id: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostLibraryCharacterDto> {
  const body = await hostGetJson<{ character?: HostLibraryCharacterDto }>(
    `/api/v1/library/characters/${encodeURIComponent(id)}`,
    'Host-Charakter nicht erreichbar',
    env,
    fetchImpl,
  );
  if (!body.character) throw new Error('Charakter nicht gefunden');
  return body.character;
}

export async function updateHostLibraryCharacter(
  id: string,
  payload: Readonly<Record<string, unknown>>,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostLibraryCharacterDto> {
  const body = await hostMutateJson<{ character?: HostLibraryCharacterDto }>(
    `/api/v1/library/characters/${encodeURIComponent(id)}`,
    'PATCH',
    'Host-Charakter speichern fehlgeschlagen',
    payload,
    env,
    fetchImpl,
  );
  if (!body.character) throw new Error('Host-Charakter speichern: leere Antwort');
  return body.character;
}

export async function deleteHostLibraryCharacter(
  id: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await hostMutateJson(
    `/api/v1/library/characters/${encodeURIComponent(id)}`,
    'DELETE',
    'Host-Charakter löschen fehlgeschlagen',
    undefined,
    env,
    fetchImpl,
  );
}

export async function createHostLibraryWorld(
  payload: {
    readonly name: string;
    readonly settingGenre?: string;
    readonly currencyLabel?: string;
    readonly namingStyleTags?: readonly string[];
  },
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostLibraryWorldDto> {
  const body = await hostMutateJson<{ world?: HostLibraryWorldDto }>(
    '/api/v1/library/worlds',
    'POST',
    'Host-Welt anlegen fehlgeschlagen',
    payload,
    env,
    fetchImpl,
  );
  if (!body.world) throw new Error('Host-Welt anlegen: leere Antwort');
  return body.world;
}

export async function updateHostLibraryWorld(
  id: string,
  payload: {
    readonly name?: string;
    readonly settingGenre?: string;
    readonly currencyLabel?: string;
    readonly namingStyleTags?: readonly string[];
  },
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostLibraryWorldDto> {
  const body = await hostMutateJson<{ world?: HostLibraryWorldDto }>(
    `/api/v1/library/worlds/${encodeURIComponent(id)}`,
    'PATCH',
    'Host-Welt speichern fehlgeschlagen',
    payload,
    env,
    fetchImpl,
  );
  if (!body.world) throw new Error('Host-Welt speichern: leere Antwort');
  return body.world;
}

export async function deleteHostLibraryWorld(
  id: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await hostMutateJson(
    `/api/v1/library/worlds/${encodeURIComponent(id)}`,
    'DELETE',
    'Host-Welt löschen fehlgeschlagen',
    undefined,
    env,
    fetchImpl,
  );
}

export async function createHostLibraryLook(
  draft: unknown,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ look?: unknown }>(
    '/api/v1/library/looks',
    'POST',
    'Host-Look anlegen fehlgeschlagen',
    { draft },
    env,
    fetchImpl,
  );
  if (!body.look) throw new Error('Host-Look anlegen: leere Antwort');
  return body.look;
}

export async function archiveHostLibraryLook(
  id: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ look?: unknown }>(
    `/api/v1/library/looks/${encodeURIComponent(id)}/archive`,
    'POST',
    'Host-Look archivieren fehlgeschlagen',
    {},
    env,
    fetchImpl,
  );
  if (!body.look) throw new Error('Host-Look archivieren: leere Antwort');
  return body.look;
}

export async function duplicateHostLibraryLook(
  id: string,
  displayName?: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ look?: unknown }>(
    `/api/v1/library/looks/${encodeURIComponent(id)}/duplicate`,
    'POST',
    'Host-Look duplizieren fehlgeschlagen',
    displayName ? { displayName } : {},
    env,
    fetchImpl,
  );
  if (!body.look) throw new Error('Host-Look duplizieren: leere Antwort');
  return body.look;
}

/** CUT-07 — POST `/api/v1/library/looks/:id/versions`. */
export async function appendHostLibraryLookVersion(
  profileId: string,
  draft: unknown,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ look?: unknown }>(
    `/api/v1/library/looks/${encodeURIComponent(profileId)}/versions`,
    'POST',
    'Host-Look-Version anhängen fehlgeschlagen',
    { draft },
    env,
    fetchImpl,
  );
  if (!body.look) throw new Error('Host-Look-Version anhängen: leere Antwort');
  return body.look;
}

/** CUT-07 — GET `/api/v1/library/looks/:id/versions`. */
export async function fetchHostLibraryLookVersions(
  profileId: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const body = await hostGetJson<{ versions?: unknown[] }>(
    `/api/v1/library/looks/${encodeURIComponent(profileId)}/versions`,
    'Host-Look-Versionen nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.versions) ? body.versions : [];
}

export type FetchHostLibraryItemsOptions = {
  readonly worldProfileId?: string | null;
  readonly query?: string;
  readonly includeArchived?: boolean;
  readonly origins?: readonly ('standard' | 'personal' | 'world')[];
};

/** CUT-06b — GET `/api/v1/library/items` with optional world/authz filters. */
export async function fetchHostLibraryItems(
  options: FetchHostLibraryItemsOptions = {},
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const qs = new URLSearchParams();
  if (typeof options.worldProfileId === 'string' && options.worldProfileId.trim()) {
    qs.set('worldProfileId', options.worldProfileId.trim());
  }
  if (typeof options.query === 'string' && options.query.trim()) {
    qs.set('query', options.query.trim());
  }
  if (options.includeArchived === true) qs.set('includeArchived', '1');
  if (options.origins && options.origins.length > 0) {
    qs.set('origin', options.origins.join(','));
  }
  const path =
    qs.size > 0 ? `/api/v1/library/items?${qs.toString()}` : '/api/v1/library/items';

  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host-Itemkatalog nicht erreichbar');
  let response: Response;
  try {
    response = await fetchImpl(`${base}${path}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('Host-Itemkatalog nicht erreichbar');
  }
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
    if (response.status === 403 || detail === 'not-authorized') {
      throw new Error('Kein Zugriff auf diesen Gegenstandskatalog.');
    }
    throw new Error(
      detail ? `Host-Itemkatalog nicht erreichbar: ${detail}` : 'Host-Itemkatalog nicht erreichbar',
    );
  }
  const body = (await response.json()) as { items?: unknown[] };
  return Array.isArray(body.items) ? body.items : [];
}

export async function createHostLibraryItem(
  draft: {
    readonly name: string;
    readonly origin?: 'personal' | 'world';
    readonly worldProfileId?: string | null;
    readonly payload?: Readonly<Record<string, unknown>>;
  },
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ item?: unknown }>(
    '/api/v1/library/items',
    'POST',
    'Host-Item anlegen fehlgeschlagen',
    draft,
    env,
    fetchImpl,
  );
  if (!body.item) throw new Error('Host-Item anlegen: leere Antwort');
  return body.item;
}

/** CUT-06 — GET `/api/v1/library/items/:id` including archived. */
export async function fetchHostLibraryItem(
  definitionId: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown | null> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host-Itemkatalog nicht erreichbar');
  let response: Response;
  try {
    response = await fetchImpl(
      `${base}/api/v1/library/items/${encodeURIComponent(definitionId)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      },
    );
  } catch {
    throw new Error('Host-Itemkatalog nicht erreichbar');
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
    throw new Error(
      detail ? `Host-Item laden fehlgeschlagen: ${detail}` : 'Host-Item laden fehlgeschlagen',
    );
  }
  const body = (await response.json()) as { item?: unknown };
  return body.item ?? null;
}

/** CUT-06 — PATCH `/api/v1/library/items/:id`. */
export async function updateHostLibraryItem(
  definitionId: string,
  draft: {
    readonly name?: string;
    readonly payload?: Readonly<Record<string, unknown>>;
  },
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ item?: unknown }>(
    `/api/v1/library/items/${encodeURIComponent(definitionId)}`,
    'PATCH',
    'Host-Item speichern fehlgeschlagen',
    draft,
    env,
    fetchImpl,
  );
  if (!body.item) throw new Error('Host-Item speichern: leere Antwort');
  return body.item;
}

export async function archiveHostLibraryItem(
  definitionId: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ item?: unknown }>(
    `/api/v1/library/items/${encodeURIComponent(definitionId)}/archive`,
    'POST',
    'Host-Item archivieren fehlgeschlagen',
    {},
    env,
    fetchImpl,
  );
  if (!body.item) throw new Error('Host-Item archivieren: leere Antwort');
  return body.item;
}

export async function restoreHostLibraryItem(
  definitionId: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ item?: unknown }>(
    `/api/v1/library/items/${encodeURIComponent(definitionId)}/restore`,
    'POST',
    'Host-Item wiederherstellen fehlgeschlagen',
    {},
    env,
    fetchImpl,
  );
  if (!body.item) throw new Error('Host-Item wiederherstellen: leere Antwort');
  return body.item;
}

export async function forkHostLibraryItem(
  sourceDefinitionId: string,
  target: {
    readonly origin: 'personal' | 'world';
    readonly worldProfileId?: string | null;
  },
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ item?: unknown }>(
    `/api/v1/library/items/${encodeURIComponent(sourceDefinitionId)}/fork`,
    'POST',
    'Host-Item forken fehlgeschlagen',
    target,
    env,
    fetchImpl,
  );
  if (!body.item) throw new Error('Host-Item forken: leere Antwort');
  return body.item;
}

export async function fetchHostLibraryLooks(
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const body = await hostGetJson<{ looks?: unknown[] }>(
    '/api/v1/library/looks',
    'Host-Looks nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.looks) ? body.looks : [];
}
