/**
 * host-world-http — Browser world map/atlas/places cutover client.
 * Location: src/infrastructure/host/host-world-http.ts
 *
 * Same gate as Library: `isHostLibraryEnabled()` (host-first when auth URL set).
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from './host-library-http';

export { isHostLibraryEnabled };

type EnvLike = {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
  readonly VITE_SAGATREE_HOST_LIBRARY?: string;
};

function defaultEnv(): EnvLike {
  try {
    return (import.meta as ImportMeta & { env?: EnvLike }).env ?? {};
  } catch {
    return {};
  }
}

function qs(params: Record<string, string | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === false || value === '') continue;
    sp.set(key, value === true ? 'true' : String(value));
  }
  const out = sp.toString();
  return out ? `?${out}` : '';
}

function httpStatusError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

async function hostGetJson<T>(
  path: string,
  unreachableMessage: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error(unreachableMessage);
  let response: Response;
  try {
    response = await fetchImpl(`${base}${path}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error(unreachableMessage);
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
    throw httpStatusError(
      detail ? `${unreachableMessage}: ${detail}` : unreachableMessage,
      response.status,
    );
  }
  return (await response.json()) as T;
}

/** Typed 409 conflict carrying optional authoritative server snapshot for 3-way merge (#1320). */
export class HostAtlasRevisionConflictError extends Error {
  readonly currentRevision: number | null;
  readonly serverMap: unknown;

  constructor(currentRevision: number | null, serverMap: unknown) {
    super('Die Karte wurde inzwischen geändert. Bitte neu laden und erneut speichern.');
    this.name = 'HostAtlasRevisionConflictError';
    this.currentRevision = currentRevision;
    this.serverMap = serverMap;
  }
}

async function hostMutateJson<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body: unknown,
  unreachableMessage: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error(unreachableMessage);
  let response: Response;
  try {
    response = await fetchImpl(`${base}${path}`, {
      method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(unreachableMessage);
  }
  if (!response.ok) {
    let detail = '';
    let errObj: Record<string, unknown> | null = null;
    try {
      const errBody: unknown = await response.json();
      if (errBody && typeof errBody === 'object') {
        errObj = errBody as Record<string, unknown>;
        if ('error' in errObj) {
          detail = String(errObj.error);
        }
      }
    } catch {
      /* ignore */
    }
    if (detail && (detail === '40001' || /revision conflict/i.test(detail))) {
      const revRaw = errObj?.currentRevision;
      const currentRevision =
        typeof revRaw === 'number' && Number.isFinite(revRaw) ? revRaw : null;
      throw new HostAtlasRevisionConflictError(currentRevision, errObj?.serverMap ?? null);
    }
    throw httpStatusError(
      detail ? `${unreachableMessage}: ${detail}` : unreachableMessage,
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function fetchHostWorldMap(
  worldProfileId: string,
  playerView = false,
): Promise<unknown> {
  return hostGetJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/map${qs({ playerView })}`,
    'Weltkarte konnte nicht geladen werden',
  );
}

export async function saveHostWorldMap(
  worldProfileId: string,
  expectedRevision: number,
  mapData: unknown,
): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/map`,
    'PUT',
    { expectedRevision, mapData },
    'Weltkarte konnte nicht gespeichert werden',
  );
}

export async function listHostWorldAtlasMaps(
  worldProfileId: string,
  options: { readonly playerView?: boolean; readonly sagaPublicId?: string | null } = {},
): Promise<unknown> {
  return hostGetJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/atlas/maps${qs({
      playerView: options.playerView === true,
      sagaPublicId: options.sagaPublicId,
    })}`,
    'Atlas-Liste fehlgeschlagen',
  );
}

export async function ensureHostWorldAtlasRoot(worldProfileId: string): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/atlas/ensure-root`,
    'POST',
    {},
    'Atlas-Root fehlgeschlagen',
  );
}

export async function fetchHostWorldAtlasMap(
  mapId: string,
  playerView = false,
  sagaPublicId?: string | null,
): Promise<unknown> {
  return hostGetJson(
    `/api/v1/worlds/atlas/maps/${encodeURIComponent(mapId)}${qs({
      playerView,
      sagaPublicId,
    })}`,
    'Atlas-Karte konnte nicht geladen werden',
  );
}

export async function upsertHostWorldAtlasMap(input: {
  readonly worldProfileId: string;
  readonly mapId?: string | null;
  readonly parentMapId?: string | null;
  readonly kind: string;
  readonly title: string;
  readonly sortOrder?: number;
  readonly bounds: unknown;
  readonly layers: unknown;
  readonly basemapStoragePath?: string | null;
  readonly azgaarMapStoragePath?: string | null;
  readonly generatorMeta?: Readonly<Record<string, unknown>>;
  readonly expectedRevision?: number | null;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/atlas/maps`,
    'PUT',
    {
      mapId: input.mapId ?? null,
      parentMapId: input.parentMapId ?? null,
      kind: input.kind,
      title: input.title,
      sortOrder: input.sortOrder ?? 0,
      bounds: input.bounds,
      layers: input.layers,
      basemapStoragePath: input.basemapStoragePath ?? null,
      azgaarMapStoragePath: input.azgaarMapStoragePath ?? null,
      generatorMeta: input.generatorMeta ?? {},
      expectedRevision: input.expectedRevision ?? null,
    },
    'Atlas speichern fehlgeschlagen',
  );
}

/** ATL2-E01 — delete secondary (non-primary) atlas map. */
export async function deleteHostWorldAtlasMap(
  worldProfileId: string,
  mapId: string,
): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/atlas/maps/${encodeURIComponent(mapId)}`,
    'DELETE',
    {},
    'Atlas-Karte konnte nicht gelöscht werden',
  );
}

/** ATL4-C01 — ephemeral TTL editor presence heartbeat (owner/GM only). */
export async function heartbeatHostAtlasPresence(input: {
  readonly worldProfileId: string;
  readonly mapId: string;
  readonly clientId: string;
  readonly displayName: string;
  readonly activeTool: string;
  readonly selectedEntityId: string | null;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/atlas/maps/${encodeURIComponent(input.mapId)}/presence`,
    'POST',
    {
      clientId: input.clientId,
      displayName: input.displayName,
      activeTool: input.activeTool,
      selectedEntityId: input.selectedEntityId,
    },
    'Presence-Heartbeat fehlgeschlagen',
  );
}

export async function listHostAtlasPresence(
  worldProfileId: string,
  mapId: string,
): Promise<unknown> {
  return hostGetJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/atlas/maps/${encodeURIComponent(mapId)}/presence`,
    'Presence konnte nicht geladen werden',
  );
}

export async function listHostWorldPlaces(
  worldProfileId: string,
  options: { readonly playerView?: boolean; readonly sagaPublicId?: string | null } = {},
): Promise<unknown> {
  return hostGetJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/places${qs({
      playerView: options.playerView === true,
      sagaPublicId: options.sagaPublicId,
    })}`,
    'Orte konnten nicht geladen werden',
  );
}

export async function listHostWorldPlaceMapLinks(
  worldProfileId: string,
  options: { readonly playerView?: boolean; readonly sagaPublicId?: string | null } = {},
): Promise<unknown> {
  return hostGetJson(
    `/api/v1/worlds/${encodeURIComponent(worldProfileId)}/place-map-links${qs({
      playerView: options.playerView === true,
      sagaPublicId: options.sagaPublicId,
    })}`,
    'Kartenverknüpfungen fehlgeschlagen',
  );
}

export async function upsertHostWorldPlace(input: {
  readonly worldProfileId: string;
  readonly placeId?: string | null;
  readonly parentPlaceId?: string | null;
  readonly kind: string;
  readonly name: string;
  readonly description?: string | null;
  readonly status?: string | null;
  readonly seedKey?: string | null;
  readonly sortOrder?: number;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/places`,
    'PUT',
    {
      placeId: input.placeId ?? null,
      parentPlaceId: input.parentPlaceId ?? null,
      kind: input.kind,
      name: input.name,
      description: input.description ?? null,
      status: input.status ?? 'draft',
      seedKey: input.seedKey ?? null,
      sortOrder: input.sortOrder ?? 0,
    },
    'Ort speichern fehlgeschlagen',
  );
}

export async function upsertHostWorldPlaceMapLink(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly mapId: string;
  readonly usage: string;
  readonly featureId?: string | null;
  readonly anchor?: Readonly<Record<string, unknown>>;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/place-map-links`,
    'PUT',
    {
      placeId: input.placeId,
      mapId: input.mapId,
      usage: input.usage,
      featureId: input.featureId ?? null,
      anchor: input.anchor ?? {},
    },
    'Kartenverknüpfung fehlgeschlagen',
  );
}

export async function createHostWorldNodeWithMaps(input: {
  readonly worldProfileId: string;
  readonly kind: string;
  readonly name: string;
  readonly idempotencyKey: string;
  readonly subtype?: string | null;
  readonly parentPlaceId?: string | null;
  readonly description?: string | null;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes`,
    'POST',
    {
      kind: input.kind,
      name: input.name,
      idempotencyKey: input.idempotencyKey,
      subtype: input.subtype ?? null,
      parentPlaceId: input.parentPlaceId ?? null,
      description: input.description ?? null,
    },
    'Weltknoten anlegen fehlgeschlagen',
  );
}

export async function previewHostWorldNodeConsequences(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes/${encodeURIComponent(input.placeId)}/preview-consequences`,
    'POST',
    {},
    'Folgenabschätzung fehlgeschlagen',
  );
}

export async function renameHostWorldNode(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly name: string;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes/${encodeURIComponent(input.placeId)}/rename`,
    'POST',
    { name: input.name },
    'Umbenennen fehlgeschlagen',
  );
}

export async function reparentHostWorldNode(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly newParentPlaceId: string | null;
  readonly confirmRelocate: boolean;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes/${encodeURIComponent(input.placeId)}/reparent`,
    'POST',
    {
      newParentPlaceId: input.newParentPlaceId,
      confirmRelocate: input.confirmRelocate,
    },
    'Verschieben fehlgeschlagen',
  );
}

export async function duplicateHostWorldNode(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly deep?: boolean;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes/${encodeURIComponent(input.placeId)}/duplicate`,
    'POST',
    { deep: input.deep === true },
    'Duplizieren fehlgeschlagen',
  );
}

export async function archiveHostWorldNodeSubtree(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly confirm: boolean;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes/${encodeURIComponent(input.placeId)}/archive`,
    'POST',
    { confirm: input.confirm },
    'Archivieren fehlgeschlagen',
  );
}

export async function deleteHostWorldNode(input: {
  readonly worldProfileId: string;
  readonly placeId: string;
  readonly confirm: boolean;
}): Promise<unknown> {
  return hostMutateJson(
    `/api/v1/worlds/${encodeURIComponent(input.worldProfileId)}/nodes/${encodeURIComponent(input.placeId)}/delete`,
    'POST',
    { confirm: input.confirm },
    'Löschen fehlgeschlagen',
  );
}

export type HostWorldPublishedAssetDto = {
  readonly assetId: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly checksumSha256: string;
  readonly url: string;
  readonly storagePath: string;
  readonly purpose: 'map-pin' | 'azgaar' | 'reference-image';
  readonly worldProfileId: string;
};

/**
 * CUT-10b — publish map-pin / azgaar bytes under world.edit (not actor-only /api/v1/assets).
 */
export async function publishHostWorldAsset(
  worldProfileId: string,
  file: File,
  purpose: 'map-pin' | 'azgaar' | 'reference-image',
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostWorldPublishedAssetDto> {
  const base = getHostAuthBaseUrl(env);
  if (base === null) throw new Error('Host-Welt-Asset-Upload nicht erreichbar');
  const id = worldProfileId.trim();
  if (!id) throw new Error('Weltprofil fehlt');

  const form = new FormData();
  const fallbackName =
    purpose === 'azgaar' ? 'map.map' : purpose === 'reference-image' ? 'ref.bin' : 'pin.bin';
  form.append('file', file, file.name || fallbackName);
  form.append('purpose', purpose);
  if (file.type) form.append('contentType', file.type);

  let response: Response;
  try {
    response = await fetchImpl(`${base}/api/v1/worlds/${encodeURIComponent(id)}/assets`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      body: form,
    });
  } catch {
    throw new Error('Host-Welt-Asset-Upload nicht erreichbar');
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
    if (response.status === 413) {
      throw new Error('Datei zu groß für den Host-Welt-Speicher.');
    }
    if (response.status === 403) {
      throw new Error(detail || 'Keine Berechtigung für Welt-Assets.');
    }
    throw new Error(detail || 'Host-Welt-Asset-Upload fehlgeschlagen');
  }

  const body = (await response.json()) as Partial<HostWorldPublishedAssetDto>;
  if (typeof body.assetId !== 'string' || typeof body.storagePath !== 'string') {
    throw new Error('Host-Welt-Asset-Upload: leere Antwort');
  }
  return {
    assetId: body.assetId,
    contentType: typeof body.contentType === 'string' ? body.contentType : file.type || '',
    byteSize: typeof body.byteSize === 'number' ? body.byteSize : file.size,
    checksumSha256: typeof body.checksumSha256 === 'string' ? body.checksumSha256 : '',
    url: typeof body.url === 'string' ? body.url : '',
    storagePath: body.storagePath,
    purpose,
    worldProfileId: id,
  };
}

/** Expand owner-scoped storage path (or asset://) to credentialed host asset URL. */
export function resolveHostWorldAssetUrl(
  storagePath: string,
  env: EnvLike = defaultEnv(),
): string {
  const raw = storagePath.trim();
  if (!raw) throw new Error('Speicherpfad fehlt');
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/api/v1/assets/')) {
    const rest = raw.slice('/api/v1/assets/'.length);
    if (!rest || rest.includes('/') || rest.includes('..') || rest.includes('\\') || /[?#]/.test(rest)) {
      throw new Error('Ungültiger Atlas-Speicherpfad.');
    }
    const base = getHostAuthBaseUrl(env);
    if (base === null) throw new Error('Host-Asset-URL nicht konfiguriert');
    return `${base}/api/v1/assets/${encodeURIComponent(rest)}`;
  }
  let assetId = '';
  if (raw.startsWith('asset://')) {
    assetId = raw.slice('asset://'.length).trim();
  } else {
    const slash = raw.indexOf('/');
    assetId = slash >= 0 ? raw.slice(slash + 1) : raw;
  }
  if (!assetId || assetId.includes('/') || assetId.includes('..')) {
    throw new Error('Ungültiger Atlas-Speicherpfad.');
  }
  const base = getHostAuthBaseUrl(env);
  if (base === null) throw new Error('Host-Asset-URL nicht konfiguriert');
  return `${base}/api/v1/assets/${encodeURIComponent(assetId)}`;
}
