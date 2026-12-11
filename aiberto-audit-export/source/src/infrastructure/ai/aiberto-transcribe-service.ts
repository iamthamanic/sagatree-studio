/**
 * aiberto-transcribe-service — FE facade for Host local Whisper STT.
 * Location: src/infrastructure/ai/aiberto-transcribe-service.ts
 *
 * POSTs recorded audio to `/api/v1/ai/aiberto-transcribe` (cookie auth).
 * Backend is OpenAI-compatible loopback Whisper (whisper.cpp / OpenWhisper speech server).
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-library-http';

type EnvLike = {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
};

export type AibertoTranscribeStatus =
  | { readonly status: 'ok'; readonly configured: true; readonly backend: 'http' | 'cli' }
  | {
      readonly status: 'ok';
      readonly configured: false;
      readonly backend: null;
      readonly message?: string;
    }
  | { readonly status: 'error'; readonly message: string; readonly code?: string };

export type AibertoTranscribeResult =
  | {
      readonly status: 'ok';
      readonly text: string;
      readonly language?: string | null;
      readonly backend?: 'http' | 'cli';
    }
  | {
      readonly status: 'not-configured' | 'disabled';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code?: string;
      readonly message: string;
      readonly httpStatus?: number;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function apiUrl(env: EnvLike, path: string): string | null {
  const base = getHostAuthBaseUrl(env);
  if (base === null || !isHostLibraryEnabled(env)) return null;
  return base === '' ? path : `${base}${path}`;
}

export async function fetchAibertoTranscribeStatus(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<AibertoTranscribeStatus> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-transcribe/status');
  if (!url) {
    return {
      status: 'ok',
      configured: false,
      backend: null,
      message: 'Host ist nicht verbunden.',
    };
  }
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      signal,
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json)) {
      return {
        status: 'error',
        message: 'Whisper-Status konnte nicht geladen werden.',
        code: 'HTTP',
      };
    }
    if (json.status === 'ok' && json.configured === true) {
      const backend = json.backend === 'cli' ? 'cli' : 'http';
      return { status: 'ok', configured: true, backend };
    }
    if (json.status === 'ok') {
      return {
        status: 'ok',
        configured: false,
        backend: null,
        message: typeof json.message === 'string' ? json.message : undefined,
      };
    }
    return {
      status: 'error',
      message: typeof json.message === 'string' ? json.message : 'Whisper-Status Fehler.',
      code: typeof json.code === 'string' ? json.code : undefined,
    };
  } catch {
    return {
      status: 'error',
      message: 'Whisper-Status nicht erreichbar.',
      code: 'NETWORK',
    };
  }
}

export async function transcribeAibertoAudio(
  blob: Blob,
  options?: {
    readonly filename?: string;
    readonly language?: string;
    readonly signal?: AbortSignal;
    readonly env?: EnvLike;
  },
): Promise<AibertoTranscribeResult> {
  const env = options?.env ?? (import.meta.env as EnvLike);
  const url = apiUrl(env, '/api/v1/ai/aiberto-transcribe');
  if (!url) {
    return {
      status: 'not-configured',
      code: 'NOT_CONFIGURED',
      message: 'Host ist nicht verbunden.',
    };
  }

  const form = new FormData();
  const filename = options?.filename || `sprachnachricht-${Date.now()}.webm`;
  form.append('file', blob, filename);
  if (options?.language) form.append('language', options.language);

  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      body: form,
      signal: options?.signal,
    });
    const json: unknown = await res.json().catch(() => null);
    if (!isRecord(json) || typeof json.status !== 'string') {
      return {
        status: 'error',
        message: 'Ungültige Transkriptions-Antwort.',
        httpStatus: res.status,
      };
    }
    if (json.status === 'ok' && typeof json.text === 'string') {
      return {
        status: 'ok',
        text: json.text,
        language: typeof json.language === 'string' ? json.language : null,
        backend: json.backend === 'cli' ? 'cli' : json.backend === 'http' ? 'http' : undefined,
      };
    }
    if (json.status === 'not-configured' || json.status === 'disabled') {
      return {
        status: json.status,
        code: typeof json.code === 'string' ? json.code : json.status.toUpperCase(),
        message:
          typeof json.message === 'string'
            ? json.message
            : 'Lokales Whisper ist nicht konfiguriert.',
      };
    }
    return {
      status: 'error',
      code: typeof json.code === 'string' ? json.code : undefined,
      message:
        typeof json.message === 'string' ? json.message : 'Transkription fehlgeschlagen.',
      httpStatus: res.status,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { status: 'error', code: 'ABORTED', message: 'Transkription abgebrochen.' };
    }
    return {
      status: 'error',
      code: 'NETWORK',
      message: 'Transkription nicht erreichbar.',
    };
  }
}
