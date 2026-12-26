/**
 * host-library-presets-avatars-http — Character presets, adventure arcs,
 * and avatar artifact endpoints for the host library HTTP client.
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import {
  defaultHostLibraryEnv,
  hostGetJson,
  hostMutateJson,
  type HostLibraryEnvLike,
} from './host-library-http-core';

/** CUT-08 — GET `/api/v1/library/character-presets`. */
export async function fetchHostLibraryCharacterPresets(
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const body = await hostGetJson<{ presets?: unknown[] }>(
    '/api/v1/library/character-presets',
    'Host-Charakter-Presets nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.presets) ? body.presets : [];
}

/** CUT-08 — GET `/api/v1/library/character-presets/by-character/:characterId`. */
export async function fetchHostLibraryCharacterPresetForCharacter(
  characterId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown | null> {
  const body = await hostGetJson<{ preset?: unknown | null }>(
    `/api/v1/library/character-presets/by-character/${encodeURIComponent(characterId)}`,
    'Host-Charakter-Preset nicht erreichbar',
    env,
    fetchImpl,
  );
  return body.preset ?? null;
}

/** CUT-08 — POST `/api/v1/library/character-presets`. */
export async function createHostLibraryCharacterPreset(
  input: {
    readonly displayName: string;
    readonly rulesetKey: string;
    readonly sourceCharacterId: string;
    readonly snapshot: unknown;
  },
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ preset?: unknown }>(
    '/api/v1/library/character-presets',
    'POST',
    'Host-Charakter-Preset anlegen fehlgeschlagen',
    input,
    env,
    fetchImpl,
  );
  if (!body.preset) throw new Error('Host-Charakter-Preset anlegen: leere Antwort');
  return body.preset;
}

/** CUT-08 — POST `/api/v1/library/character-presets/:id/versions`. */
export async function releaseHostLibraryCharacterPresetVersion(
  presetId: string,
  snapshot: unknown,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ preset?: unknown }>(
    `/api/v1/library/character-presets/${encodeURIComponent(presetId)}/versions`,
    'POST',
    'Host-Charakter-Preset-Version freigeben fehlgeschlagen',
    { snapshot },
    env,
    fetchImpl,
  );
  if (!body.preset) throw new Error('Host-Charakter-Preset-Version: leere Antwort');
  return body.preset;
}

/** CUT-08 — PATCH `/api/v1/library/character-presets/:id`. */
export async function renameHostLibraryCharacterPreset(
  presetId: string,
  displayName: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ preset?: unknown }>(
    `/api/v1/library/character-presets/${encodeURIComponent(presetId)}`,
    'PATCH',
    'Host-Charakter-Preset umbenennen fehlgeschlagen',
    { displayName },
    env,
    fetchImpl,
  );
  if (!body.preset) throw new Error('Host-Charakter-Preset umbenennen: leere Antwort');
  return body.preset;
}

/** CUT-08 — POST `/api/v1/library/character-presets/:id/duplicate`. */
export async function duplicateHostLibraryCharacterPreset(
  presetId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ preset?: unknown }>(
    `/api/v1/library/character-presets/${encodeURIComponent(presetId)}/duplicate`,
    'POST',
    'Host-Charakter-Preset duplizieren fehlgeschlagen',
    {},
    env,
    fetchImpl,
  );
  if (!body.preset) throw new Error('Host-Charakter-Preset duplizieren: leere Antwort');
  return body.preset;
}

/** CUT-08 — DELETE `/api/v1/library/character-presets/:id`. */
export async function deleteHostLibraryCharacterPreset(
  presetId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  await hostMutateJson<{ ok?: boolean }>(
    `/api/v1/library/character-presets/${encodeURIComponent(presetId)}`,
    'DELETE',
    'Host-Charakter-Preset löschen fehlgeschlagen',
    undefined,
    env,
    fetchImpl,
  );
}

/** CUT-09 — GET `/api/v1/library/characters/:id/adventure-arcs`. */
export async function fetchHostLibraryAdventureArcs(
  characterId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const body = await hostGetJson<{ arcs?: unknown[] }>(
    `/api/v1/library/characters/${encodeURIComponent(characterId)}/adventure-arcs`,
    'Host-Abenteuer-Bögen nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.arcs) ? body.arcs : [];
}

/** CUT-09 — POST `/api/v1/library/adventure-arcs/:id/developments`. */
export async function appendHostLibraryAdventureDevelopment(
  arcId: string,
  input: {
    readonly kind: string;
    readonly title: string;
    readonly detail?: string;
    readonly meta?: Readonly<Record<string, unknown>>;
  },
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ arc?: unknown }>(
    `/api/v1/library/adventure-arcs/${encodeURIComponent(arcId)}/developments`,
    'POST',
    'Host-Abenteuer-Entwicklung speichern fehlgeschlagen',
    input,
    env,
    fetchImpl,
  );
  if (!body.arc) throw new Error('Host-Abenteuer-Entwicklung: leere Antwort');
  return body.arc;
}

/** CUT-11 — GET `/api/v1/library/avatar-artifacts`. */
export async function fetchHostLibraryAvatarArtifacts(
  options: { readonly characterId?: string | null } = {},
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<readonly unknown[]> {
  const query =
    options.characterId === undefined
      ? ''
      : options.characterId === null
        ? '?characterId=null'
        : `?characterId=${encodeURIComponent(options.characterId)}`;
  const body = await hostGetJson<{ artifacts?: unknown[] }>(
    `/api/v1/library/avatar-artifacts${query}`,
    'Host-Avatar-Artefakte nicht erreichbar',
    env,
    fetchImpl,
  );
  return Array.isArray(body.artifacts) ? body.artifacts : [];
}

/** CUT-11 — GET `/api/v1/library/avatar-artifacts/:id`. */
export async function fetchHostLibraryAvatarArtifactById(
  artifactId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown | null> {
  const body = await hostGetJson<{ artifact?: unknown | null }>(
    `/api/v1/library/avatar-artifacts/${encodeURIComponent(artifactId)}`,
    'Host-Avatar-Artefakt nicht erreichbar',
    env,
    fetchImpl,
  );
  return body.artifact ?? null;
}

/** CUT-11 — POST `/api/v1/library/avatar-artifacts`. */
export async function createHostLibraryAvatarArtifact(
  artifact: unknown,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const body = await hostMutateJson<{ artifact?: unknown }>(
    '/api/v1/library/avatar-artifacts',
    'POST',
    'Host-Avatar-Artefakt anlegen fehlgeschlagen',
    artifact,
    env,
    fetchImpl,
  );
  if (!body.artifact) throw new Error('Host-Avatar-Artefakt anlegen: leere Antwort');
  return body.artifact;
}

/** CUT-11 — POST `/api/v1/library/avatar-artifacts/:id/activate`. */
export async function activateHostLibraryAvatarArtifact(
  artifactId: string,
  env: HostLibraryEnvLike = defaultHostLibraryEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<{ readonly ok: true; readonly artifact: unknown } | { readonly ok: false; readonly reasonDe: string }> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host-Avatar-Artefakt aktivieren fehlgeschlagen');
  let response: Response;
  try {
    response = await fetchImpl(
      `${base}/api/v1/library/avatar-artifacts/${encodeURIComponent(artifactId)}/activate`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: '{}',
      },
    );
  } catch {
    throw new Error('Host-Avatar-Artefakt aktivieren fehlgeschlagen');
  }
  let body: { ok?: boolean; artifact?: unknown; reasonDe?: string } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = {};
  }
  if (response.ok && body.ok === true && body.artifact) {
    return { ok: true, artifact: body.artifact };
  }
  return {
    ok: false,
    reasonDe:
      typeof body.reasonDe === 'string' && body.reasonDe
        ? body.reasonDe
        : 'Aktivierung fehlgeschlagen.',
  };
}
