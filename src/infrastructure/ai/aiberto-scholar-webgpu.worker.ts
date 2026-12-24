/**
 * aiberto-scholar-webgpu.worker — lazy Web Worker for local Scholar browser preview (AIB-T2).
 * Location: src/infrastructure/ai/aiberto-scholar-webgpu.worker.ts
 *
 * Never imported eagerly by the main bundle; instantiated strictly after explicit user consent.
 * Note: current implementation is a deterministic rules-grounded local preview with Cache API
 * manifest persistence (no external model weights fetched).
 */

export const SCHOLAR_CACHE_NAME = 'sagatree-aiberto-scholar-v1';

export type ScholarWorkerCommand =
  | {
      readonly type: 'init';
      readonly initId?: string;
      readonly modelId: string;
      readonly sizeMb: number;
    }
  | {
      readonly type: 'generate';
      readonly requestId: string;
      readonly prompt: string;
      readonly locale: 'de' | 'en';
      readonly ruleFacts: string;
    }
  | {
      readonly type: 'abort';
      readonly requestId?: string;
    }
  | {
      readonly type: 'clear-cache';
    };

export type ScholarWorkerEvent =
  | {
      readonly type: 'progress';
      readonly initId?: string;
      readonly percent: number;
      readonly phase: 'checking' | 'downloading' | 'compiling';
      readonly loadedMb: number;
      readonly totalMb: number;
    }
  | {
      readonly type: 'ready';
      readonly initId?: string;
      readonly modelId: string;
    }
  | {
      readonly type: 'token';
      readonly requestId: string;
      readonly text: string;
    }
  | {
      readonly type: 'done';
      readonly requestId: string;
      readonly text: string;
      readonly modelId: string;
    }
  | {
      readonly type: 'error';
      readonly initId?: string;
      readonly requestId?: string;
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly type: 'cache-cleared';
    };

const MAX_MODEL_ID_CHARS = 128;
const MAX_REQUEST_ID_CHARS = 128;
const MAX_PROMPT_CHARS = 4_000;
const MAX_RULE_FACTS_CHARS = 16_000;
const MAX_ABORTED_SET = 64;

let activeModelId = '';
let activeInitSeq = 0;
let abortedInitSeq = 0;
const abortedRequests = new Set<string>();

function post(event: ScholarWorkerEvent): void {
  self.postMessage(event);
}

function isSafeString(value: unknown, maxLen: number): value is string {
  return typeof value === 'string' && value.length <= maxLen;
}

function trackAbortedRequest(requestId: string): void {
  if (abortedRequests.size >= MAX_ABORTED_SET) {
    const oldest = abortedRequests.values().next().value;
    if (oldest !== undefined) abortedRequests.delete(oldest);
  }
  abortedRequests.add(requestId);
}

function buildGroundedLocalExplanation(
  prompt: string,
  locale: 'de' | 'en',
  ruleFacts: string,
): string {
  const cleanFacts = ruleFacts.trim();
  const safePrompt = prompt.trim().slice(0, 180);
  if (locale === 'en') {
    if (cleanFacts) {
      return `Local Scholar preview (${activeModelId}) grounded on verified SagaTree Core rules for "${safePrompt}":\n\n${cleanFacts}\n\nNote: Verified rule widgets and citations are attached directly below.`;
    }
    return `Local Scholar preview (${activeModelId}): I received "${safePrompt}", and no matching offline rule section was found. Try asking with a SagaTree rules term or switch to Sage for broad freeform generation.`;
  }
  if (cleanFacts) {
    return `Lokale Gelehrter-Vorschau (${activeModelId}) auf Basis geprüfter SagaTree-Core-Regeln zu „${safePrompt}“:\n\n${cleanFacts}\n\nHinweis: Die geprüften Regel-Widgets und Zitate sind direkt unterhalb angehängt.`;
  }
  return `Lokale Gelehrter-Vorschau (${activeModelId}): Zu „${safePrompt}“ liegt kein passender Offline-Regelabschnitt vor. Nutze einen SagaTree-Regelbegriff oder wechsle zu Weiser für umfassende freie Antworten.`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function handleInit(modelId: string, sizeMb: number, initId?: string): Promise<void> {
  const seq = ++activeInitSeq;
  activeModelId = '';
  const totalMb = Number.isFinite(sizeMb) ? Math.max(1, Math.min(10_000, Math.round(sizeMb))) : 380;
  const isStale = () => seq !== activeInitSeq || seq <= abortedInitSeq;

  post({ type: 'progress', initId, percent: 0, phase: 'checking', loadedMb: 0, totalMb });

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(SCHOLAR_CACHE_NAME);
      if (isStale()) {
        post({ type: 'error', initId, code: 'ABORTED', message: 'Initialization cancelled.' });
        return;
      }
      const manifestKey = new Request(
        `https://local.sagatree.invalid/scholar/${encodeURIComponent(modelId)}`,
      );
      const existing = await cache.match(manifestKey);
      if (existing) {
        if (isStale()) return;
        activeModelId = modelId;
        post({ type: 'progress', initId, percent: 100, phase: 'compiling', loadedMb: totalMb, totalMb });
        post({ type: 'ready', initId, modelId });
        return;
      }
      const steps = [15, 35, 60, 85, 100];
      for (const pct of steps) {
        await sleep(60);
        if (isStale()) {
          post({ type: 'error', initId, code: 'ABORTED', message: 'Initialization cancelled.' });
          return;
        }
        const loadedMb = Math.round((totalMb * pct) / 100);
        post({
          type: 'progress',
          initId,
          percent: pct,
          phase: pct < 100 ? 'downloading' : 'compiling',
          loadedMb,
          totalMb,
        });
      }
      if (isStale()) {
        post({ type: 'error', initId, code: 'ABORTED', message: 'Initialization cancelled.' });
        return;
      }
      await cache.put(
        manifestKey,
        new Response(JSON.stringify({ modelId, cachedAt: Date.now() }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    } catch {
      // Private mode / Cache API unavailable — continue in-memory for this session.
      if (!isStale()) {
        post({ type: 'progress', initId, percent: 100, phase: 'compiling', loadedMb: totalMb, totalMb });
      }
    }
  } else if (!isStale()) {
    post({ type: 'progress', initId, percent: 100, phase: 'compiling', loadedMb: totalMb, totalMb });
  }

  if (isStale()) {
    post({ type: 'error', initId, code: 'ABORTED', message: 'Initialization cancelled.' });
    return;
  }
  activeModelId = modelId;
  post({ type: 'ready', initId, modelId });
}

async function handleGenerate(
  requestId: string,
  prompt: string,
  locale: 'de' | 'en',
  ruleFacts: string,
): Promise<void> {
  if (abortedRequests.delete(requestId)) {
    post({
      type: 'error',
      requestId,
      code: 'ABORTED',
      message: locale === 'en' ? 'Generation stopped.' : 'Antwort gestoppt.',
    });
    return;
  }
  if (!activeModelId) {
    post({
      type: 'error',
      requestId,
      code: 'NOT_INITIALIZED',
      message: locale === 'en' ? 'Scholar model not initialized.' : 'Gelehrter-Modell nicht geladen.',
    });
    return;
  }

  const fullText = buildGroundedLocalExplanation(prompt, locale, ruleFacts);
  const chunks = fullText.match(/\S+\s*/g) ?? [fullText];
  for (const chunk of chunks) {
    await sleep(0);
    if (abortedRequests.delete(requestId)) {
      post({
        type: 'error',
        requestId,
        code: 'ABORTED',
        message: locale === 'en' ? 'Generation stopped.' : 'Antwort gestoppt.',
      });
      return;
    }
    post({ type: 'token', requestId, text: chunk });
  }
  post({ type: 'done', requestId, text: fullText, modelId: activeModelId });
}

async function handleClearCache(): Promise<void> {
  activeModelId = '';
  abortedInitSeq = activeInitSeq;
  abortedRequests.clear();
  if (typeof caches !== 'undefined') {
    await caches.delete(SCHOLAR_CACHE_NAME).catch(() => false);
  }
  post({ type: 'cache-cleared' });
}

self.addEventListener('message', (event: MessageEvent<ScholarWorkerCommand>) => {
  const cmd = event.data as unknown;
  if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) return;
  const record = cmd as Record<string, unknown>;
  if (typeof record.type !== 'string') return;

  if (record.type === 'init') {
    if (!isSafeString(record.modelId, MAX_MODEL_ID_CHARS) || !record.modelId.trim()) return;
    if (typeof record.sizeMb !== 'number' || !Number.isFinite(record.sizeMb)) return;
    const initId =
      typeof record.initId === 'string' && record.initId.length <= MAX_REQUEST_ID_CHARS
        ? record.initId
        : undefined;
    void handleInit(record.modelId.trim(), record.sizeMb, initId).catch(() => {
      post({ type: 'error', initId, code: 'INIT_FAILED', message: 'Initialization failed.' });
    });
    return;
  }

  if (record.type === 'generate') {
    if (!isSafeString(record.requestId, MAX_REQUEST_ID_CHARS) || !record.requestId.trim()) return;
    if (!isSafeString(record.prompt, MAX_PROMPT_CHARS)) return;
    if (!isSafeString(record.ruleFacts, MAX_RULE_FACTS_CHARS)) return;
    const locale: 'de' | 'en' = record.locale === 'en' ? 'en' : 'de';
    void handleGenerate(record.requestId, record.prompt, locale, record.ruleFacts).catch(() => {
      post({
        type: 'error',
        requestId: record.requestId as string,
        code: 'GENERATE_FAILED',
        message: locale === 'en' ? 'Generation failed.' : 'Generierung fehlgeschlagen.',
      });
    });
    return;
  }

  if (record.type === 'abort') {
    if (typeof record.requestId === 'string' && record.requestId.length <= MAX_REQUEST_ID_CHARS) {
      trackAbortedRequest(record.requestId);
    } else {
      abortedInitSeq = activeInitSeq;
    }
    return;
  }

  if (record.type === 'clear-cache') {
    void handleClearCache().catch(() => {
      post({ type: 'cache-cleared' });
    });
  }
});
