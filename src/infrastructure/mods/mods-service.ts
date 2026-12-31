/**
 * Frontend infrastructure HTTP facade for `.stmod` registry (Issue #1550 Phase 1).
 * Location: src/infrastructure/mods/mods-service.ts
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import type {
  InstalledModRecord,
  ModSagaActivationRecord,
  ModValidationIssue,
  StmodValidationPreview,
} from '../../domains/mods';

export class ModsApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: readonly ModValidationIssue[];
  readonly preview?: StmodValidationPreview;

  constructor(
    message: string,
    status: number,
    code: string,
    issues?: readonly ModValidationIssue[],
    preview?: StmodValidationPreview,
  ) {
    super(message);
    this.name = 'ModsApiError';
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.preview = preview;
  }
}

interface EnvLike {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
}

function defaultEnv(): EnvLike {
  try {
    return (import.meta as ImportMeta & { env?: EnvLike }).env ?? {};
  } catch {
    return {};
  }
}

function resolveBase(env: EnvLike = defaultEnv()): string {
  const base = getHostAuthBaseUrl(env);
  if (!base) {
    throw new ModsApiError('Host is unreachable.', 503, 'host-unreachable');
  }
  return base;
}

async function modsFetchJson<T>(
  path: string,
  init: RequestInit = {},
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const base = resolveBase(env);
  let response: Response;
  try {
    response = await fetchImpl(`${base}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ModsApiError('Host request failed.', 503, 'network-error');
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
    const code = typeof obj.error === 'string' ? obj.error : `http-${response.status}`;
    const issues = Array.isArray(obj.issues) ? (obj.issues as ModValidationIssue[]) : undefined;
    const preview =
      obj.preview && typeof obj.preview === 'object'
        ? (obj.preview as StmodValidationPreview)
        : undefined;
    throw new ModsApiError(code, response.status, code, issues, preview);
  }

  return data as T;
}

function isJsonFilename(name: string): boolean {
  return name.trim().toLowerCase().endsWith('.json');
}

function buildFileRequestBody(file: File): { body: BodyInit; headers: Record<string, string> } {
  const contentType = isJsonFilename(file.name)
    ? 'application/json'
    : 'application/octet-stream';
  return {
    body: file,
    headers: {
      'Content-Type': contentType,
      'X-SagaTree-Mod-Filename': encodeURIComponent(file.name.slice(0, 180)),
    },
  };
}

export async function listInstalledMods(): Promise<InstalledModRecord[]> {
  const res = await modsFetchJson<{ mods: InstalledModRecord[] }>('/api/v1/mods');
  return Array.isArray(res.mods) ? res.mods : [];
}

export async function validateStmodFile(file: File): Promise<StmodValidationPreview> {
  const { body, headers } = buildFileRequestBody(file);
  const res = await modsFetchJson<{ preview: StmodValidationPreview }>('/api/v1/mods/validate', {
    method: 'POST',
    body,
    headers,
  });
  return res.preview;
}

export async function importStmodFile(file: File): Promise<InstalledModRecord> {
  const { body, headers } = buildFileRequestBody(file);
  const res = await modsFetchJson<{ mod: InstalledModRecord }>('/api/v1/mods/import', {
    method: 'POST',
    body,
    headers,
  });
  return res.mod;
}

export async function setInstalledModEnabled(
  modId: string,
  enabled: boolean,
): Promise<InstalledModRecord> {
  const res = await modsFetchJson<{ mod: InstalledModRecord }>(
    `/api/v1/mods/${encodeURIComponent(modId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    },
  );
  return res.mod;
}

export async function deleteInstalledMod(modId: string): Promise<boolean> {
  const res = await modsFetchJson<{ deleted: boolean }>(
    `/api/v1/mods/${encodeURIComponent(modId)}`,
    { method: 'DELETE' },
  );
  return res.deleted === true;
}

export async function listSagaModActivations(
  sagaProjectId: string,
): Promise<ModSagaActivationRecord[]> {
  const res = await modsFetchJson<{ activations: ModSagaActivationRecord[] }>(
    `/api/v1/sagas/${encodeURIComponent(sagaProjectId)}/mods`,
  );
  return Array.isArray(res.activations) ? res.activations : [];
}

export async function setSagaModActivation(
  sagaProjectId: string,
  modId: string,
  enabled: boolean,
): Promise<ModSagaActivationRecord> {
  const res = await modsFetchJson<{ activation: ModSagaActivationRecord }>(
    `/api/v1/sagas/${encodeURIComponent(sagaProjectId)}/mods/${encodeURIComponent(modId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    },
  );
  return res.activation;
}
