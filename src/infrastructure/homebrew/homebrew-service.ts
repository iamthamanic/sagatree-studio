/**
 * homebrew-service — Frontend infrastructure HTTP facade for Homebrew API (HB-01 / HB-03).
 * Location: src/infrastructure/homebrew/homebrew-service.ts
 *
 * Uses credentials: 'include' against VITE_SAGATREE_HOST_AUTH_URL (no Supabase SDK).
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-library-http';
import type {
  HomebrewEntry,
  HomebrewPackManifest,
  HomebrewPackRecord,
  HomebrewPackReleaseRecord,
  HomebrewPreviewResult,
  HomebrewSagaReleaseRecord,
  HomebrewSagaReleaseStatus,
  HomebrewTestCharacter,
  HomebrewTestWorldProfile,
  HomebrewValidationIssue,
  ImportedCoreCatalog,
} from '../../domains/homebrew';

export class HomebrewApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: readonly HomebrewValidationIssue[];

  constructor(
    message: string,
    status: number,
    code: string,
    issues?: readonly HomebrewValidationIssue[],
  ) {
    super(message);
    this.name = 'HomebrewApiError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

interface EnvLike {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
  readonly VITE_SAGATREE_HOST_LIBRARY?: string;
}

function defaultEnv(): EnvLike {
  try {
    return (import.meta as ImportMeta & { env?: EnvLike }).env ?? {};
  } catch {
    return {};
  }
}

function assertHost(): void {
  if (!isHostLibraryEnabled()) {
    throw new HomebrewApiError(
      'Host authentication is not configured.',
      503,
      'host-not-configured',
    );
  }
}

async function homebrewJson<T>(
  path: string,
  init: RequestInit = {},
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  assertHost();
  const base = getHostAuthBaseUrl(env);
  if (!base) {
    throw new HomebrewApiError('Host is unreachable.', 503, 'host-unreachable');
  }

  let response: Response;
  try {
    response = await fetchImpl(`${base}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new HomebrewApiError('Host request failed.', 503, 'network-error');
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!response.ok) {
    const obj = json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
    const code = typeof obj.error === 'string' ? obj.error : `http-${response.status}`;
    const detail = typeof obj.detail === 'string' ? obj.detail : '';
    const issues = Array.isArray(obj.issues)
      ? (obj.issues as HomebrewValidationIssue[])
      : undefined;
    throw new HomebrewApiError(detail || code, response.status, code, issues);
  }

  return json as T;
}

export interface CreateHomebrewPackRequest {
  readonly name: string;
  readonly description?: string;
  readonly rulesetKey?: string;
  readonly author?: string;
  readonly license?: string;
  readonly attribution?: string;
  readonly origin?: HomebrewPackManifest['origin'];
  readonly entries?: readonly HomebrewEntry[];
}

export interface UpdateHomebrewPackRequest {
  readonly expectedDraftVersion?: number;
  readonly name?: string;
  readonly description?: string;
  readonly rulesetKey?: string;
  readonly author?: string;
  readonly license?: string;
  readonly attribution?: string;
  readonly origin?: HomebrewPackManifest['origin'];
  readonly entries?: readonly HomebrewEntry[];
}

export interface PreviewRollRequest {
  readonly entryId: string;
  readonly characterId?: string;
  readonly character?: HomebrewTestCharacter;
  readonly worldProfileId?: string;
  readonly worldProfile?: HomebrewTestWorldProfile;
  readonly targetResistance?: number;
  readonly usedCount?: number;
  readonly d20Natural?: number;
  readonly damageRolls?: readonly number[];
  readonly situationalConfirmed?: boolean;
  readonly mode?: 'normal' | 'advantage' | 'disadvantage';
  readonly learnedEntryIds?: readonly string[];
}

export const homebrewService = {
  async getCoreCatalog(): Promise<ImportedCoreCatalog> {
    const res = await homebrewJson<{ catalog: ImportedCoreCatalog }>('/api/v1/homebrew/catalog/core');
    return res.catalog;
  },

  async listPacks(): Promise<readonly HomebrewPackRecord[]> {
    const res = await homebrewJson<{ packs: readonly HomebrewPackRecord[] }>('/api/v1/homebrew/packs');
    return Array.isArray(res.packs) ? res.packs : [];
  },

  async getPack(packIdOrPublicId: string): Promise<HomebrewPackRecord> {
    const res = await homebrewJson<{ pack: HomebrewPackRecord }>(
      `/api/v1/homebrew/packs/${encodeURIComponent(packIdOrPublicId)}`,
    );
    return res.pack;
  },

  async createPack(payload: CreateHomebrewPackRequest): Promise<HomebrewPackRecord> {
    const res = await homebrewJson<{ pack: HomebrewPackRecord }>('/api/v1/homebrew/packs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.pack;
  },

  async updateDraft(
    packIdOrPublicId: string,
    payload: UpdateHomebrewPackRequest,
  ): Promise<HomebrewPackRecord> {
    const res = await homebrewJson<{ pack: HomebrewPackRecord }>(
      `/api/v1/homebrew/packs/${encodeURIComponent(packIdOrPublicId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.pack;
  },

  async deletePack(packIdOrPublicId: string): Promise<void> {
    await homebrewJson(`/api/v1/homebrew/packs/${encodeURIComponent(packIdOrPublicId)}`, {
      method: 'DELETE',
    });
  },

  async listReleases(packIdOrPublicId: string): Promise<readonly HomebrewPackReleaseRecord[]> {
    const res = await homebrewJson<{ releases: readonly HomebrewPackReleaseRecord[] }>(
      `/api/v1/homebrew/packs/${encodeURIComponent(packIdOrPublicId)}/releases`,
    );
    return Array.isArray(res.releases) ? res.releases : [];
  },

  async createRelease(
    packIdOrPublicId: string,
    releaseNotes = '',
  ): Promise<HomebrewPackReleaseRecord> {
    const res = await homebrewJson<{ release: HomebrewPackReleaseRecord }>(
      `/api/v1/homebrew/packs/${encodeURIComponent(packIdOrPublicId)}/releases`,
      {
        method: 'POST',
        body: JSON.stringify({ releaseNotes }),
      },
    );
    return res.release;
  },

  async previewRoll(
    packIdOrPublicId: string,
    payload: PreviewRollRequest,
  ): Promise<HomebrewPreviewResult> {
    const res = await homebrewJson<{ preview: HomebrewPreviewResult }>(
      `/api/v1/homebrew/packs/${encodeURIComponent(packIdOrPublicId)}/preview-roll`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.preview;
  },

  async listSagaReleases(projectId: string): Promise<readonly HomebrewSagaReleaseRecord[]> {
    const res = await homebrewJson<{ sagaReleases: readonly HomebrewSagaReleaseRecord[] }>(
      `/api/v1/homebrew/sagas/${encodeURIComponent(projectId)}/releases`,
    );
    return Array.isArray(res.sagaReleases) ? res.sagaReleases : [];
  },

  async setSagaRelease(
    projectId: string,
    payload: {
      readonly packId: string;
      readonly releaseVersion: number;
      readonly status: HomebrewSagaReleaseStatus;
      readonly decisionNote?: string;
    },
  ): Promise<HomebrewSagaReleaseRecord> {
    const res = await homebrewJson<{ sagaRelease: HomebrewSagaReleaseRecord }>(
      `/api/v1/homebrew/sagas/${encodeURIComponent(projectId)}/releases`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.sagaRelease;
  },
};
