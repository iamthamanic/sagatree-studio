/**
 * aiberto-ask-service — FE facade for Host aiberto-ask (AIB-05 / #1128).
 * Location: src/infrastructure/ai/aiberto-ask-service.ts
 *
 * Reuses host cookie auth; streams SSE from POST `/api/v1/ai/aiberto-ask/stream`.
 * Companion chat uses `mode: 'chat'`; rulebook evidence Q&A uses `mode: 'rulebook'`.
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-library-http';

export type AibertoAskCitation = {
  readonly sectionId: string;
  readonly title?: string;
  readonly number?: string | null;
};

export type AibertoAskFinal =
  | {
      readonly status: 'ok';
      readonly answer: string;
      readonly citations: readonly AibertoAskCitation[];
      readonly droppedCitationIds?: readonly string[];
      readonly indexRevision: string;
      readonly retrievedSectionIds: readonly string[];
      readonly provider?: string;
      readonly model?: string;
    }
  | {
      readonly status: 'unanswered';
      readonly reason: string;
      readonly message: string;
      readonly indexRevision: string;
      readonly retrievedSectionIds: readonly string[];
    }
  | {
      readonly status: 'disabled' | 'not-configured';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code: string;
      readonly message: string;
      readonly httpStatus?: number;
    };

export type AibertoAskToolEvent = {
  readonly id: string;
  readonly phase: 'start' | 'result';
  readonly toolId: string;
  readonly labelDe: string;
  readonly argsPreview?: string;
  readonly status?: 'ok' | 'denied' | 'error';
  readonly resultPreview?: string;
  readonly clientAction?: { readonly type: 'navigate'; readonly path: string };
};

export type AibertoAskStreamHandlers = {
  readonly onMeta?: (data: Record<string, unknown>) => void;
  readonly onToken?: (text: string) => void;
  readonly onTool?: (data: AibertoAskToolEvent) => void;
  readonly onFinal?: (data: AibertoAskFinal) => void;
  readonly onError?: (data: AibertoAskFinal) => void;
};

type EnvLike = {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function askUrl(env: EnvLike, stream: boolean): string | null {
  const base = getHostAuthBaseUrl(env);
  if (base === null || !isHostLibraryEnabled(env)) return null;
  const path = stream ? '/api/v1/ai/aiberto-ask/stream' : '/api/v1/ai/aiberto-ask';
  return base === '' ? path : `${base}${path}`;
}

function parseToolEvent(value: Record<string, unknown>): AibertoAskToolEvent | null {
  if (typeof value.id !== 'string' || !value.id.trim()) return null;
  if (value.phase !== 'start' && value.phase !== 'result') return null;
  if (typeof value.toolId !== 'string' || !value.toolId.trim()) return null;
  if (typeof value.labelDe !== 'string' || !value.labelDe.trim()) return null;
  let clientAction: AibertoAskToolEvent['clientAction'];
  if (isRecord(value.clientAction) && value.clientAction.type === 'navigate') {
    const path = value.clientAction.path;
    if (typeof path === 'string' && path.startsWith('/')) {
      clientAction = { type: 'navigate', path };
    }
  }
  const status =
    value.status === 'ok' || value.status === 'denied' || value.status === 'error'
      ? value.status
      : undefined;
  return {
    id: value.id.trim(),
    phase: value.phase,
    toolId: value.toolId.trim(),
    labelDe: value.labelDe.trim(),
    argsPreview: typeof value.argsPreview === 'string' ? value.argsPreview : undefined,
    status,
    resultPreview: typeof value.resultPreview === 'string' ? value.resultPreview : undefined,
    clientAction,
  };
}

function parseFinal(value: unknown): AibertoAskFinal | null {
  if (!isRecord(value) || typeof value.status !== 'string') return null;
  if (value.status === 'ok' && typeof value.answer === 'string') {
    const citations = Array.isArray(value.citations)
      ? value.citations.filter(
          (c): c is AibertoAskCitation =>
            isRecord(c) && typeof c.sectionId === 'string' && c.sectionId.length > 0,
        )
      : [];
    return {
      status: 'ok',
      answer: value.answer,
      citations,
      indexRevision: typeof value.indexRevision === 'string' ? value.indexRevision : '',
      retrievedSectionIds: Array.isArray(value.retrievedSectionIds)
        ? value.retrievedSectionIds.filter((id): id is string => typeof id === 'string')
        : [],
      provider: typeof value.provider === 'string' ? value.provider : undefined,
      model: typeof value.model === 'string' ? value.model : undefined,
    };
  }
  if (value.status === 'unanswered' && typeof value.message === 'string') {
    return {
      status: 'unanswered',
      reason: typeof value.reason === 'string' ? value.reason : 'no-evidence',
      message: value.message,
      indexRevision: typeof value.indexRevision === 'string' ? value.indexRevision : '',
      retrievedSectionIds: Array.isArray(value.retrievedSectionIds)
        ? value.retrievedSectionIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  }
  if (
    (value.status === 'disabled' || value.status === 'not-configured') &&
    typeof value.message === 'string'
  ) {
    return {
      status: value.status,
      code: typeof value.code === 'string' ? value.code : value.status,
      message: value.message,
    };
  }
  if (value.status === 'error' && typeof value.message === 'string') {
    return {
      status: 'error',
      code: typeof value.code === 'string' ? value.code : 'INTERNAL',
      message: value.message,
      httpStatus: typeof value.httpStatus === 'number' ? value.httpStatus : undefined,
    };
  }
  return null;
}

function parseSseBlocks(buffer: string): { events: { event: string; data: string }[]; rest: string } {
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  const events: { event: string; data: string }[] = [];
  for (const block of parts) {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0) events.push({ event, data: dataLines.join('\n') });
  }
  return { events, rest };
}

export type AibertoAskStreamOptions = {
  readonly signal?: AbortSignal;
  readonly fetchImpl?: typeof fetch;
  readonly env?: EnvLike;
  /** Companion freeform (default) vs evidence-gated rulebook ask. */
  readonly mode?: 'chat' | 'rulebook';
  /** data:image/…;base64 URLs only — host rejects remote URLs. */
  readonly images?: readonly string[];
  /** Prior user/assistant turns (compact) for continuity. */
  readonly history?: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  /** Compact memory facts for RAG injection. */
  readonly memory?: readonly { readonly text: string }[] | readonly string[];
  /** Local prefs: tools the user disabled in Aiberto settings. */
  readonly disabledToolIds?: readonly string[];
  /** Local prefs: navigate route groups the user disabled. */
  readonly disabledNavRouteGroups?: readonly string[];
};

export async function streamAibertoAsk(
  question: string,
  handlers: AibertoAskStreamHandlers,
  options?: AibertoAskStreamOptions,
): Promise<void> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const env = options?.env ?? ((import.meta as ImportMeta & { env?: EnvLike }).env ?? {});
  const url = askUrl(env, true);
  if (!url) {
    handlers.onError?.({
      status: 'error',
      code: 'HOST_UNAVAILABLE',
      message: 'Aiberto-Host ist nicht erreichbar. Prüfe die Verbindung.',
    });
    return;
  }

  const mode = options?.mode ?? 'chat';
  const images = options?.images?.filter((v) => typeof v === 'string' && v.startsWith('data:image/')) ?? [];
  const body: Record<string, unknown> = { question, mode };
  if (mode === 'chat' && images.length > 0) body.images = images;
  if (mode === 'chat' && options?.history && options.history.length > 0) {
    body.history = options.history.slice(-12);
  }
  if (mode === 'chat' && options?.memory && options.memory.length > 0) {
    body.memory = options.memory.slice(0, 24).map((m) =>
      typeof m === 'string' ? { text: m } : { text: m.text },
    );
  }
  if (mode === 'chat' && options?.disabledToolIds && options.disabledToolIds.length > 0) {
    body.disabledToolIds = options.disabledToolIds.slice(0, 64);
  }
  if (
    mode === 'chat' &&
    options?.disabledNavRouteGroups &&
    options.disabledNavRouteGroups.length > 0
  ) {
    body.disabledNavRouteGroups = options.disabledNavRouteGroups.slice(0, 32);
  }

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: options?.signal,
    });
  } catch (err) {
    if (options?.signal?.aborted) return;
    handlers.onError?.({
      status: 'error',
      code: 'HOST_UNAVAILABLE',
      message: 'Aiberto-Host ist nicht erreichbar. Prüfe die Verbindung.',
    });
    return;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !contentType.includes('text/event-stream') || !response.body) {
    let fallback: AibertoAskFinal | null = null;
    try {
      const json: unknown = await response.json();
      fallback = parseFinal(json);
    } catch {
      fallback = null;
    }
    handlers.onError?.(
      fallback ?? {
        status: 'error',
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Aiberto-Chat konnte nicht gestartet werden. Bitte später erneut versuchen.',
      },
    );
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let sawTerminal = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseBlocks(pending);
      pending = rest;
      for (const evt of events) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(evt.data);
        } catch {
          continue;
        }
        if (evt.event === 'meta' && isRecord(parsed)) {
          handlers.onMeta?.(parsed);
        } else if (evt.event === 'token' && isRecord(parsed) && typeof parsed.text === 'string') {
          handlers.onToken?.(parsed.text);
        } else if (evt.event === 'tool' && isRecord(parsed)) {
          const tool = parseToolEvent(parsed);
          if (tool) handlers.onTool?.(tool);
        } else if (evt.event === 'final') {
          const final = parseFinal(parsed);
          if (final) {
            sawTerminal = true;
            handlers.onFinal?.(final);
          }
        } else if (evt.event === 'error') {
          sawTerminal = true;
          const errFinal = parseFinal(parsed);
          handlers.onError?.(
            errFinal ?? {
              status: 'error',
              code: 'INTERNAL',
              message: 'Aiberto-Stream fehlgeschlagen.',
            },
          );
        }
      }
    }
    if (!sawTerminal && !options?.signal?.aborted) {
      handlers.onError?.({
        status: 'error',
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Aiberto-Stream endete ohne Antwort. Bitte erneut versuchen.',
      });
    }
  } catch (err) {
    if (options?.signal?.aborted) return;
    handlers.onError?.({
      status: 'error',
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Aiberto-Stream abgebrochen. Bitte erneut versuchen.',
    });
  }
}
