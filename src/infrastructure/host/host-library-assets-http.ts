/**
 * host-library-assets-http — Owner-scoped asset and avatar GLB/VRM upload helpers.
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import {
  defaultHostLibraryEnv,
  type HostLibraryEnvLike,
} from './host-library-http-core';

export type HostPublishedAssetDto = {
  readonly assetId: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly checksumSha256: string;
  readonly url: string;
  readonly storagePath: string;
};

async function publishHostAssetForm(
  form: FormData,
  fallbackContentType: string,
  fallbackByteSize: number,
  env: HostLibraryEnvLike,
  fetchImpl: typeof fetch,
): Promise<HostPublishedAssetDto> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host-Asset-Upload nicht erreichbar');

  let response: Response;
  try {
    response = await fetchImpl(`${base}/api/v1/assets`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      body: form,
    });
  } catch {
    throw new Error('Host-Asset-Upload nicht erreichbar');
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
      throw new Error('Datei zu groß für den Host-Asset-Speicher.');
    }
    throw new Error(detail || 'Host-Asset-Upload fehlgeschlagen');
  }

  const body = (await response.json()) as Partial<HostPublishedAssetDto>;
  if (typeof body.assetId !== 'string' || typeof body.url !== 'string') {
    throw new Error('Host-Asset-Upload: leere Antwort');
  }
  return {
    assetId: body.assetId,
    contentType:
      typeof body.contentType === 'string' ? body.contentType : fallbackContentType,
    byteSize: typeof body.byteSize === 'number' ? body.byteSize : fallbackByteSize,
    checksumSha256: typeof body.checksumSha256 === 'string' ? body.checksumSha256 : '',
    url: body.url,
    storagePath: typeof body.storagePath === 'string' ? body.storagePath : '',
  };
}

/**
 * Publish owner-scoped bytes via host AssetPorts (FE-HOST-06).
 * Returns display `url` suitable for `<img src>` + character portrait_url save.
 */
export async function publishHostAsset(
  file: File,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostPublishedAssetDto> {
  const form = new FormData();
  form.append('file', file, file.name || 'portrait.bin');
  if (file.type) form.append('contentType', file.type);
  return publishHostAssetForm(
    form,
    file.type || 'application/octet-stream',
    file.size,
    env,
    fetchImpl,
  );
}

/**
 * Publish owner-scoped avatar GLB/VRM bytes (CUT-12) via host AssetPorts.
 * `purpose=avatar-model` unlocks glTF binary sniffing on POST /api/v1/assets.
 */
export async function publishHostAvatarModel(
  file: File,
  options: { readonly assetId?: string } = {},
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<HostPublishedAssetDto> {
  const form = new FormData();
  form.append('file', file, file.name || 'avatar.glb');
  form.append('purpose', 'avatar-model');
  form.append('contentType', file.type || 'model/gltf-binary');
  if (options.assetId) form.append('assetId', options.assetId);
  return publishHostAssetForm(
    form,
    file.type || 'model/gltf-binary',
    file.size,
    env,
    fetchImpl,
  );
}
