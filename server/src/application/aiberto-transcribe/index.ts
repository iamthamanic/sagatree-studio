/**
 * aiberto-transcribe — Host STT via local OpenAI-compatible Whisper (OpenWhisper / whisper.cpp).
 * Location: server/src/application/aiberto-transcribe/index.ts
 *
 * Browser records audio; host POSTs to loopback speech server (`/v1/audio/transcriptions`).
 * Same API OpenWhisper uses when pointing at a local speech server. No cloud STT required.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Actor } from '../../modules/identity/index.ts';
import type { PolicyDecision } from '../../modules/permissions/index.ts';
import {
  AIBERTO_ASK_RATE_WINDOW_SECONDS,
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
  resolveAibertoAskRateLimit,
  type AibertoRateLimitStore,
} from '../../modules/ai/index.ts';
import { isLoopbackHost } from '../../auth/solo/bind-guard.ts';

export const AIBERTO_TRANSCRIBE_MAX_AUDIO_BYTES = 12 * 1024 * 1024;
export const AIBERTO_TRANSCRIBE_DEFAULT_LANGUAGE = 'de';
export const AIBERTO_TRANSCRIBE_TIMEOUT_MS = 90_000;

export type AibertoTranscribeAuthorize = (actor: Actor) => PolicyDecision;

export type AibertoWhisperHttpStyle = 'openai' | 'whisper-cpp';

export type AibertoWhisperBackend =
  | {
      readonly kind: 'http';
      readonly baseUrl: string;
      readonly model: string;
      readonly apiKey: string;
      readonly style: AibertoWhisperHttpStyle;
    }
  | { readonly kind: 'cli'; readonly cliPath: string; readonly modelPath: string; readonly language: string };

export type AibertoTranscribeStatus =
  | { readonly status: 'ok'; readonly configured: true; readonly backend: 'http' | 'cli' }
  | { readonly status: 'ok'; readonly configured: false; readonly backend: null; readonly message: string };

export type AibertoTranscribeResult =
  | {
      readonly status: 'ok';
      readonly text: string;
      readonly language: string | null;
      readonly backend: 'http' | 'cli';
    }
  | {
      readonly status: 'not-configured';
      readonly code: 'NOT_CONFIGURED';
      readonly message: string;
    }
  | {
      readonly status: 'disabled';
      readonly code: 'FLAG_DISABLED';
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code:
        | 'UNAUTHORIZED'
        | 'RATE_LIMITED'
        | 'PAYLOAD_TOO_LARGE'
        | 'INVALID_AUDIO'
        | 'UPSTREAM'
        | 'TIMEOUT'
        | 'INTERNAL';
      readonly message: string;
      readonly httpStatus: number;
    };

export type AibertoTranscribeUseCases = {
  readonly status: () => AibertoTranscribeStatus;
  readonly transcribe: (
    actor: Actor,
    input: {
      readonly bytes: Uint8Array;
      readonly mimeType: string;
      readonly filename?: string;
      readonly language?: string;
    },
  ) => Promise<AibertoTranscribeResult>;
};

export type AibertoTranscribeDeps = {
  readonly envGet: (key: string) => string | undefined;
  readonly authorize: AibertoTranscribeAuthorize;
  readonly rateLimitStore?: AibertoRateLimitStore;
  readonly rateLimitPerMinute?: number;
  /** Injectable for self-tests. */
  readonly fetchFn?: typeof fetch;
  readonly resolveBackend?: () => AibertoWhisperBackend | null;
  readonly runCli?: (
    backend: Extract<AibertoWhisperBackend, { kind: 'cli' }>,
    filePath: string,
  ) => Promise<{ ok: true; text: string } | { ok: false; message: string }>;
};

function actorUserId(actor: Actor): string | null {
  if (typeof actor.actorId === 'string' && actor.actorId.trim()) return actor.actorId.trim();
  return null;
}

export function isAibertoWhisperEnabled(envGet: (key: string) => string | undefined): boolean {
  const raw = (envGet('AIBERTO_WHISPER_ENABLED') || '').trim().toLowerCase();
  if (!raw) return true;
  if (raw === '0' || raw === 'false' || raw === 'no' || raw === 'off') return false;
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function normalizeBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
}

function hostAllowed(hostname: string, allowRemote: boolean): boolean {
  const host = hostname.trim().toLowerCase();
  if (isLoopbackHost(host)) return true;
  return allowRemote;
}

/**
 * Resolve local Whisper backend from env.
 * Prefer OpenAI-compatible HTTP (whisper.cpp server / Speaches / OpenWhisper speech server).
 * Optional CLI: `whisper-cli -m MODEL -f FILE -l de -nt -np`.
 */
export function resolveAibertoWhisperBackend(
  envGet: (key: string) => string | undefined,
): AibertoWhisperBackend | null {
  const allowRemote =
    (envGet('AIBERTO_WHISPER_ALLOW_REMOTE') || '').trim() === '1' ||
    (envGet('AIBERTO_WHISPER_ALLOW_REMOTE') || '').trim().toLowerCase() === 'true';

  const baseRaw = envGet('AIBERTO_WHISPER_BASE_URL') || '';
  const baseUrl = normalizeBaseUrl(baseRaw);
  if (baseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(baseUrl);
    } catch {
      return null;
    }
    if (!hostAllowed(parsed.hostname, allowRemote)) return null;
    const model = (envGet('AIBERTO_WHISPER_MODEL') || 'whisper-1').trim() || 'whisper-1';
    const apiKey = (envGet('AIBERTO_WHISPER_API_KEY') || '').trim();
    const styleRaw = (envGet('AIBERTO_WHISPER_API_STYLE') || '').trim().toLowerCase();
    const style: AibertoWhisperHttpStyle =
      styleRaw === 'whisper-cpp' || styleRaw === 'whisper_cpp' || styleRaw === 'cpp'
        ? 'whisper-cpp'
        : 'openai';
    return { kind: 'http', baseUrl, model, apiKey, style };
  }

  const cliPath = (envGet('AIBERTO_WHISPER_CLI') || '').trim();
  const modelPath = (envGet('AIBERTO_WHISPER_MODEL_PATH') || '').trim();
  if (cliPath && modelPath) {
    const language =
      (envGet('AIBERTO_WHISPER_LANGUAGE') || AIBERTO_TRANSCRIBE_DEFAULT_LANGUAGE).trim() ||
      AIBERTO_TRANSCRIBE_DEFAULT_LANGUAGE;
    return { kind: 'cli', cliPath, modelPath, language };
  }
  return null;
}

function extensionForMime(mimeType: string): string {
  const mime = mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
  if (mime === 'audio/wav' || mime === 'audio/x-wav' || mime === 'audio/wave') return 'wav';
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') return 'mp3';
  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') return 'm4a';
  if (mime === 'audio/ogg' || mime === 'audio/opus') return 'ogg';
  if (mime === 'audio/webm') return 'webm';
  return 'webm';
}

function isAllowedAudioMime(mimeType: string): boolean {
  const mime = mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
  if (!mime) return true;
  return (
    mime.startsWith('audio/') ||
    mime === 'application/octet-stream' ||
    mime === 'video/webm'
  );
}

async function defaultRunCli(
  backend: Extract<AibertoWhisperBackend, { kind: 'cli' }>,
  filePath: string,
): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  return await new Promise((resolve) => {
    const args = [
      '-m',
      backend.modelPath,
      '-f',
      filePath,
      '-l',
      backend.language,
      '-nt',
      '-np',
    ];
    const child = spawn(backend.cliPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({
        ok: false,
        message: 'Lokale Whisper-Transkription hat das Zeitlimit überschritten.',
      });
    }, AIBERTO_TRANSCRIBE_TIMEOUT_MS);
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({
        ok: false,
        message: 'Lokales Whisper-CLI konnte nicht gestartet werden.',
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        resolve({
          ok: false,
          message: 'Lokales Whisper-CLI ist fehlgeschlagen.',
        });
        return;
      }
      const text = stdout.trim();
      if (!text && stderr.trim()) {
        resolve({ ok: false, message: 'Lokales Whisper-CLI lieferte keinen Text.' });
        return;
      }
      resolve({ ok: true, text });
    });
  });
}

function transcriptionUrl(
  baseUrl: string,
  style: AibertoWhisperHttpStyle,
): string {
  if (style === 'whisper-cpp') {
    if (baseUrl.endsWith('/inference')) return baseUrl;
    return `${baseUrl}/inference`;
  }
  if (baseUrl.endsWith('/v1')) return `${baseUrl}/audio/transcriptions`;
  if (baseUrl.includes('/v1/')) return `${baseUrl.replace(/\/+$/, '')}/audio/transcriptions`;
  return `${baseUrl}/v1/audio/transcriptions`;
}

export function createAibertoTranscribeUseCases(
  deps: AibertoTranscribeDeps,
): AibertoTranscribeUseCases {
  const rateLimitStore = deps.rateLimitStore ?? createAibertoRateLimitStore();
  const rateLimitPerMinute =
    deps.rateLimitPerMinute ??
    resolveAibertoAskRateLimit(deps.envGet('AIBERTO_ASK_RATE_LIMIT_PER_MINUTE'));
  const fetchFn = deps.fetchFn ?? fetch;
  const resolveBackend = deps.resolveBackend ?? (() => resolveAibertoWhisperBackend(deps.envGet));
  const runCli = deps.runCli ?? defaultRunCli;

  const notConfiguredMessage =
    'Lokales Whisper ist nicht konfiguriert. Setze AIBERTO_WHISPER_BASE_URL ' +
    '(z. B. http://127.0.0.1:8178 für whisper.cpp) oder AIBERTO_WHISPER_CLI + MODEL_PATH. ' +
    'OpenWhisper nutzt denselben OpenAI-kompatiblen Speech-Server.';

  const status = (): AibertoTranscribeStatus => {
    if (!isAibertoWhisperEnabled(deps.envGet)) {
      return {
        status: 'ok',
        configured: false,
        backend: null,
        message: 'Aiberto-Whisper ist deaktiviert (AIBERTO_WHISPER_ENABLED).',
      };
    }
    const backend = resolveBackend();
    if (!backend) {
      return {
        status: 'ok',
        configured: false,
        backend: null,
        message: notConfiguredMessage,
      };
    }
    return { status: 'ok', configured: true, backend: backend.kind };
  };

  const transcribe: AibertoTranscribeUseCases['transcribe'] = async (actor, input) => {
    if (!isAibertoWhisperEnabled(deps.envGet)) {
      return {
        status: 'disabled',
        code: 'FLAG_DISABLED',
        message: 'Aiberto-Whisper ist deaktiviert (AIBERTO_WHISPER_ENABLED).',
      };
    }

    const decision = deps.authorize(actor);
    if (!decision.allow) {
      return {
        status: 'error',
        code: 'UNAUTHORIZED',
        message: 'Keine Berechtigung für Spracheingabe.',
        httpStatus: 403,
      };
    }

    const userId = actorUserId(actor);
    if (!userId) {
      return {
        status: 'error',
        code: 'UNAUTHORIZED',
        message: 'Nicht angemeldet.',
        httpStatus: 401,
      };
    }

    const rate = consumeAibertoAskRateLimit(
      rateLimitStore,
      userId,
      rateLimitPerMinute,
      AIBERTO_ASK_RATE_WINDOW_SECONDS,
    );
    if (!rate.ok) {
      return {
        status: 'error',
        code: 'RATE_LIMITED',
        message: 'Zu viele Spracheingaben. Bitte kurz warten.',
        httpStatus: 429,
      };
    }

    if (!input.bytes || input.bytes.byteLength === 0) {
      return {
        status: 'error',
        code: 'INVALID_AUDIO',
        message: 'Leere Audiodatei.',
        httpStatus: 400,
      };
    }
    if (input.bytes.byteLength > AIBERTO_TRANSCRIBE_MAX_AUDIO_BYTES) {
      return {
        status: 'error',
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Sprachnachricht ist zu groß (max. 12 MB).',
        httpStatus: 413,
      };
    }
    if (!isAllowedAudioMime(input.mimeType || '')) {
      return {
        status: 'error',
        code: 'INVALID_AUDIO',
        message: 'Ungültiges Audioformat.',
        httpStatus: 415,
      };
    }

    const backend = resolveBackend();
    if (!backend) {
      return {
        status: 'not-configured',
        code: 'NOT_CONFIGURED',
        message: notConfiguredMessage,
      };
    }

    const language =
      (input.language || deps.envGet('AIBERTO_WHISPER_LANGUAGE') || AIBERTO_TRANSCRIBE_DEFAULT_LANGUAGE)
        .trim()
        .slice(0, 16) || AIBERTO_TRANSCRIBE_DEFAULT_LANGUAGE;
    const filename =
      (input.filename || `voice.${extensionForMime(input.mimeType || 'audio/webm')}`).replace(
        /[^\w.\-]+/g,
        '_',
      ) || 'voice.webm';

    if (backend.kind === 'http') {
      const form = new FormData();
      const blob = new Blob([input.bytes], {
        type: input.mimeType || 'audio/webm',
      });
      form.append('file', blob, filename);
      form.append('language', language);
      form.append('response_format', 'json');
      // OpenAI-compatible servers require model; whisper.cpp /inference ignores it.
      if (backend.style === 'openai') {
        form.append('model', backend.model);
      }

      const headers: Record<string, string> = {};
      if (backend.apiKey) headers.Authorization = `Bearer ${backend.apiKey}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), AIBERTO_TRANSCRIBE_TIMEOUT_MS);
      try {
        const res = await fetchFn(transcriptionUrl(backend.baseUrl, backend.style), {
          method: 'POST',
          headers,
          body: form,
          signal: controller.signal,
        });
        const rawText = await res.text();
        if (!res.ok) {
          return {
            status: 'error',
            code: 'UPSTREAM',
            message:
              'Lokaler Whisper-Server hat die Transkription abgelehnt. Prüfe, ob whisper.cpp / OpenWhisper-Speech läuft.',
            httpStatus: 502,
          };
        }
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(rawText) as unknown;
        } catch {
          const plain = rawText.trim();
          if (plain) {
            return {
              status: 'ok',
              text: plain,
              language,
              backend: 'http',
            };
          }
          return {
            status: 'error',
            code: 'UPSTREAM',
            message: 'Lokaler Whisper-Server lieferte keine gültige Antwort.',
            httpStatus: 502,
          };
        }
        const text =
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof (parsed as { text?: unknown }).text === 'string'
            ? ((parsed as { text: string }).text || '').trim()
            : '';
        if (!text) {
          return {
            status: 'error',
            code: 'UPSTREAM',
            message: 'Keine Sprache erkannt.',
            httpStatus: 422,
          };
        }
        const detected =
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof (parsed as { language?: unknown }).language === 'string'
            ? ((parsed as { language: string }).language || '').trim() || null
            : language;
        return { status: 'ok', text, language: detected, backend: 'http' };
      } catch (err) {
        const aborted =
          err instanceof Error && (err.name === 'AbortError' || /aborted/i.test(err.message));
        if (aborted) {
          return {
            status: 'error',
            code: 'TIMEOUT',
            message: 'Lokale Whisper-Transkription hat das Zeitlimit überschritten.',
            httpStatus: 504,
          };
        }
        return {
          status: 'error',
          code: 'UPSTREAM',
          message:
            'Lokaler Whisper-Server ist nicht erreichbar. Starte whisper-server oder OpenWhisper-Speech auf AIBERTO_WHISPER_BASE_URL.',
          httpStatus: 502,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    // CLI path
    const dir = await mkdtemp(join(tmpdir(), 'aiberto-whisper-'));
    const audioPath = join(dir, filename);
    try {
      await writeFile(audioPath, input.bytes);
      const cliResult = await runCli(backend, audioPath);
      if (!cliResult.ok) {
        return {
          status: 'error',
          code: 'UPSTREAM',
          message: cliResult.message,
          httpStatus: 502,
        };
      }
      const text = cliResult.text.trim();
      if (!text) {
        return {
          status: 'error',
          code: 'UPSTREAM',
          message: 'Keine Sprache erkannt.',
          httpStatus: 422,
        };
      }
      // Prefer reading sidecar .txt if whisper wrote one next to the audio.
      try {
        const sidecar = await readFile(`${audioPath}.txt`, 'utf8');
        const sideText = sidecar.trim();
        if (sideText) {
          return {
            status: 'ok',
            text: sideText,
            language: backend.language,
            backend: 'cli',
          };
        }
      } catch {
        /* stdout is enough */
      }
      return {
        status: 'ok',
        text,
        language: backend.language,
        backend: 'cli',
      };
    } catch {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Transkription fehlgeschlagen.',
        httpStatus: 500,
      };
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  };

  return { status, transcribe };
}
