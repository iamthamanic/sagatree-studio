/**
 * session-character-sheets — Host HTTP adapter for role-projected session character sheets (MP-U04 / #1363).
 * Location: src/infrastructure/session/session-character-sheets.ts
 *
 * Security: credentials: 'include', cache: 'no-store'. Server enforces role projection:
 * - spectator => sheets: []
 * - player    => own assigned session PC only, GM-only keys stripped
 * - gm        => all session PCs + gmNotes
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';

export type SessionSheetRole = 'gm' | 'player' | 'spectator';

export interface SessionSheetResources {
  readonly tempHp: number;
  readonly drive: number | null;
  readonly driveMax: number;
  readonly lastRest: string | null;
}

export interface SessionCharacterSheetEntry {
  readonly id: string;
  readonly publicId: string | null;
  readonly name: string;
  readonly description: string;
  readonly level: number;
  readonly sheetStatus: string;
  readonly portraitStoragePath: string | null;
  readonly sheet: Record<string, unknown>;
  /** Present ONLY in GM projections. */
  readonly gmNotes?: string;
  readonly resources: SessionSheetResources;
}

export interface SessionCharacterSheetsResponse {
  readonly role: SessionSheetRole;
  readonly sheets: readonly SessionCharacterSheetEntry[];
}

export async function listSessionCharacterSheets(
  sessionId: string,
  options?: { readonly characterId?: string | null; readonly signal?: AbortSignal },
): Promise<SessionCharacterSheetsResponse> {
  const base = getHostAuthBaseUrl();
  if (base === null) {
    throw new Error('Host-Auth nicht konfiguriert.');
  }
  const cleanSessionId = sessionId.trim();
  if (!cleanSessionId) {
    throw new Error('Session-ID fehlt.');
  }
  const qs = options?.characterId
    ? `?characterId=${encodeURIComponent(options.characterId.trim())}`
    : '';
  const url = `${base}/api/v1/sessions/${encodeURIComponent(cleanSessionId)}/character-sheets${qs}`;
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: options?.signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    let errText = `HTTP ${res.status}`;
    try {
      const json = (await res.json()) as { error?: unknown };
      if (typeof json.error === 'string' && json.error.trim()) {
        errText = json.error.trim();
      }
    } catch {
      /* ignore parse failure */
    }
    throw new Error(errText);
  }
  const data = (await res.json()) as Partial<SessionCharacterSheetsResponse>;
  const role: SessionSheetRole =
    data.role === 'gm' || data.role === 'player' || data.role === 'spectator'
      ? data.role
      : 'spectator';
  const sheets = Array.isArray(data.sheets) ? data.sheets : [];
  return { role, sheets };
}
