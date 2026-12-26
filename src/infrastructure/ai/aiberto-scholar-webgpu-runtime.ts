/**
 * aiberto-scholar-webgpu-runtime — lazy WebGPU Scholar controller & Hybrid-RAG runner (AIB-T2).
 * Location: src/infrastructure/ai/aiberto-scholar-webgpu-runtime.ts
 *
 * Strictly lazy: no Web Worker is created until the user explicitly confirms initialization.
 * Supports injectable `workerFactory` / validated E2E stub hook for deterministic CI tests.
 */
import {
  runAibertoNoviceEngine,
  shouldAttachRulebookRag,
  type AibertoReplyBlock,
  type AibertoTierLocale,
  type NoviceCharacterContext,
  type NoviceCitation,
} from '../../domains/ai-providers/aiberto-tiers';
import type { RulebookIndex } from '../../domains/rulebook';
import type { AibertoScholarModelRecommendation } from './aiberto-hardware-probe';
import type {
  ScholarHistoryTurn,
  ScholarWorkerCommand,
  ScholarWorkerEvent,
} from './aiberto-scholar-webgpu.worker';

export { shouldAttachRulebookRag };
export type { ScholarHistoryTurn };

export type ScholarRuntimeStatus =
  | 'idle'
  | 'awaiting-consent'
  | 'downloading'
  | 'ready'
  | 'generating'
  | 'error'
  | 'unsupported';

export type ScholarProgressSnapshot = {
  readonly status: ScholarRuntimeStatus;
  readonly percent: number;
  readonly phase: 'checking' | 'downloading' | 'compiling' | null;
  readonly loadedMb: number;
  readonly totalMb: number;
  readonly modelId: string | null;
  readonly errorMessage: string | null;
  readonly detailText: string | null;
};

export type ScholarWorkerLike = {
  readonly postMessage: (message: ScholarWorkerCommand) => void;
  readonly addEventListener: (
    type: 'message' | 'error' | 'messageerror',
    listener: (event: MessageEvent<ScholarWorkerEvent> | ErrorEvent) => void,
  ) => void;
  readonly removeEventListener: (
    type: 'message' | 'error' | 'messageerror',
    listener: (event: MessageEvent<ScholarWorkerEvent> | ErrorEvent) => void,
  ) => void;
  readonly terminate: () => void;
};

export type ScholarHybridAskInput = {
  readonly prompt: string;
  readonly locale: AibertoTierLocale;
  readonly index: RulebookIndex;
  readonly character?: NoviceCharacterContext | null;
  readonly history?: readonly ScholarHistoryTurn[];
  readonly onToken?: (text: string) => void;
  readonly signal?: AbortSignal;
};

const MAX_PROMPT_CHARS = 4_000;
const MAX_RULE_FACTS_CHARS = 16_000;
const MAX_ACCUMULATED_CHARS = 32_000;
const MAX_MODEL_ID_CHARS = 128;
const MAX_ERROR_CHARS = 300;

export type ScholarHybridAskResult =
  | {
      readonly status: 'ok';
      readonly text: string;
      readonly modelName: string;
      readonly blocks: readonly AibertoReplyBlock[];
      readonly citations: readonly NoviceCitation[];
    }
  | {
      readonly status: 'error' | 'aborted';
      readonly message: string;
      readonly fallbackBlocks: readonly AibertoReplyBlock[];
      readonly citations: readonly NoviceCitation[];
    };

export type ScholarRuntimeOptions = {
  readonly workerFactory?: () => ScholarWorkerLike;
  readonly clearCacheTimeoutMs?: number;
};

declare global {
  interface Window {
    __SAGATREE_AIBERTO_SCHOLAR_STUB__?: {
      readonly createWorker?: () => unknown;
    };
  }
}

function isValidWorkerLike(value: unknown): value is ScholarWorkerLike {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.postMessage === 'function' &&
    typeof candidate.addEventListener === 'function' &&
    typeof candidate.removeEventListener === 'function' &&
    typeof candidate.terminate === 'function'
  );
}

function defaultWorkerFactory(): ScholarWorkerLike {
  const allowGlobalStub = Boolean(
    typeof import.meta !== 'undefined' &&
      import.meta.env &&
      (import.meta.env.DEV || import.meta.env.MODE === 'test'),
  );
  if (
    allowGlobalStub &&
    typeof window !== 'undefined' &&
    window.__SAGATREE_AIBERTO_SCHOLAR_STUB__ &&
    typeof window.__SAGATREE_AIBERTO_SCHOLAR_STUB__.createWorker === 'function'
  ) {
    const stubWorker = window.__SAGATREE_AIBERTO_SCHOLAR_STUB__.createWorker();
    if (isValidWorkerLike(stubWorker)) return stubWorker;
  }
  return new Worker(new URL('./aiberto-scholar-webgpu.worker.ts', import.meta.url), {
    type: 'module',
  });
}

function newCorrelationId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

function isValidPhase(value: unknown): value is 'checking' | 'downloading' | 'compiling' {
  return value === 'checking' || value === 'downloading' || value === 'compiling';
}

export type AibertoScholarRuntime = {
  readonly getSnapshot: () => ScholarProgressSnapshot;
  readonly subscribe: (listener: (snapshot: ScholarProgressSnapshot) => void) => () => void;
  readonly hasWorker: () => boolean;
  readonly requestConsent: (model: AibertoScholarModelRecommendation) => void;
  readonly markUnsupported: () => void;
  readonly confirmDownload: (model: AibertoScholarModelRecommendation) => Promise<boolean>;
  readonly cancelDownload: () => void;
  readonly cancelActiveAsk: () => void;
  readonly clearCache: () => Promise<void>;
  readonly askScholarHybrid: (input: ScholarHybridAskInput) => Promise<ScholarHybridAskResult>;
  readonly dispose: () => void;
};

export function createAibertoScholarRuntime(
  options: ScholarRuntimeOptions = {},
): AibertoScholarRuntime {
  const workerFactory = options.workerFactory ?? defaultWorkerFactory;
  const clearCacheTimeoutMs = options.clearCacheTimeoutMs ?? 5_000;
  let worker: ScholarWorkerLike | null = null;
  let currentInitId: string | null = null;
  let currentRequestId: string | null = null;
  let pendingInitResolve: ((ok: boolean) => void) | null = null;
  let pendingAskResolve: ((result: ScholarHybridAskResult) => void) | null = null;
  let pendingClearResolve: (() => void) | null = null;
  let activeAbortCleanup: (() => void) | null = null;
  let activeAskMeta: {
    readonly onToken?: (text: string) => void;
    readonly noviceBlocks: readonly AibertoReplyBlock[];
    readonly fullFallbackBlocks: readonly AibertoReplyBlock[];
    readonly citations: readonly NoviceCitation[];
    readonly modelName: string;
    accumulated: string;
  } | null = null;

  let snapshot: ScholarProgressSnapshot = {
    status: 'idle',
    percent: 0,
    phase: null,
    loadedMb: 0,
    totalMb: 0,
    modelId: null,
    errorMessage: null,
    detailText: null,
  };

  const listeners = new Set<(snap: ScholarProgressSnapshot) => void>();

  function emit(patch: Partial<ScholarProgressSnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  function settlePendingInit(ok: boolean): void {
    const resolve = pendingInitResolve;
    pendingInitResolve = null;
    currentInitId = null;
    resolve?.(ok);
  }

  function settlePendingAsk(result: ScholarHybridAskResult): void {
    activeAbortCleanup?.();
    activeAbortCleanup = null;
    const resolve = pendingAskResolve;
    pendingAskResolve = null;
    activeAskMeta = null;
    currentRequestId = null;
    resolve?.(result);
  }

  function handleWorkerError(event: MessageEvent<ScholarWorkerEvent> | ErrorEvent): void {
    const msg =
      event && 'message' in event && typeof event.message === 'string' && event.message
        ? event.message
        : 'WebGPU worker failed.';
    if (pendingInitResolve) {
      emit({ status: 'error', phase: null, errorMessage: msg });
      settlePendingInit(false);
    }
    if (pendingAskResolve) {
      const meta = activeAskMeta;
      emit({ status: 'error', errorMessage: msg });
      settlePendingAsk({
        status: 'error',
        message: msg,
        fallbackBlocks: meta?.fullFallbackBlocks ?? [],
        citations: meta?.citations ?? [],
      });
    }
    if (pendingClearResolve) {
      const resolve = pendingClearResolve;
      pendingClearResolve = null;
      resolve();
    }
  }

  function handleWorkerMessage(event: MessageEvent<ScholarWorkerEvent> | ErrorEvent): void {
    if (!event || !('data' in event)) return;
    const raw = event.data as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const msg = raw as Record<string, unknown>;
    if (typeof msg.type !== 'string') return;

    if (msg.type === 'progress') {
      if (!pendingInitResolve || msg.initId !== currentInitId) return;
      const pct =
        typeof msg.percent === 'number' && Number.isFinite(msg.percent)
          ? Math.max(0, Math.min(100, Math.round(msg.percent)))
          : snapshot.percent;
      const loadedMb =
        typeof msg.loadedMb === 'number' && Number.isFinite(msg.loadedMb)
          ? Math.max(0, Math.round(msg.loadedMb))
          : snapshot.loadedMb;
      const totalMb =
        typeof msg.totalMb === 'number' && Number.isFinite(msg.totalMb)
          ? Math.max(0, Math.round(msg.totalMb))
          : snapshot.totalMb;
      const phase = isValidPhase(msg.phase) ? msg.phase : 'downloading';
      const detailText =
        typeof msg.detailText === 'string' && msg.detailText.trim()
          ? msg.detailText.trim().slice(0, 200)
          : null;
      emit({ status: 'downloading', percent: pct, phase, loadedMb, totalMb, detailText });
      return;
    }

    if (msg.type === 'ready') {
      if (!pendingInitResolve || msg.initId !== currentInitId) return;
      const modelId =
        typeof msg.modelId === 'string' && msg.modelId.trim()
          ? msg.modelId.trim().slice(0, MAX_MODEL_ID_CHARS)
          : snapshot.modelId ?? 'WebGPU';
      emit({
        status: 'ready',
        percent: 100,
        phase: null,
        modelId,
        errorMessage: null,
        detailText: null,
      });
      settlePendingInit(true);
      return;
    }

    if (msg.type === 'cache-cleared') {
      const resolve = pendingClearResolve;
      pendingClearResolve = null;
      emit({
        status: 'idle',
        percent: 0,
        phase: null,
        loadedMb: 0,
        totalMb: 0,
        modelId: null,
        errorMessage: null,
        detailText: null,
      });
      resolve?.();
      return;
    }

    if (msg.type === 'token') {
      if (
        !pendingAskResolve ||
        !activeAskMeta ||
        typeof msg.requestId !== 'string' ||
        msg.requestId !== currentRequestId ||
        typeof msg.text !== 'string'
      ) {
        return;
      }
      const remaining = MAX_ACCUMULATED_CHARS - activeAskMeta.accumulated.length;
      if (remaining <= 0) return;
      const clipped = msg.text.length > remaining ? msg.text.slice(0, remaining) : msg.text;
      activeAskMeta.accumulated += clipped;
      activeAskMeta.onToken?.(clipped);
      return;
    }

    if (msg.type === 'done') {
      if (
        !pendingAskResolve ||
        !activeAskMeta ||
        typeof msg.requestId !== 'string' ||
        msg.requestId !== currentRequestId
      ) {
        return;
      }
      const meta = activeAskMeta;
      const rawText = typeof msg.text === 'string' && msg.text ? msg.text : meta.accumulated;
      const text = rawText.slice(0, MAX_ACCUMULATED_CHARS);
      const modelName =
        typeof msg.modelId === 'string' && msg.modelId.trim()
          ? msg.modelId.trim().slice(0, MAX_MODEL_ID_CHARS)
          : meta.modelName;
      emit({ status: 'ready', errorMessage: null });
      settlePendingAsk({
        status: 'ok',
        text,
        modelName,
        blocks: meta.noviceBlocks,
        citations: meta.citations,
      });
      return;
    }

    if (msg.type === 'error') {
      const code = typeof msg.code === 'string' ? msg.code : 'WORKER_ERROR';
      const errMsg =
        typeof msg.message === 'string' && msg.message.trim()
          ? msg.message.trim().slice(0, MAX_ERROR_CHARS)
          : 'Worker error.';
      if (pendingInitResolve && msg.initId === currentInitId) {
        emit({
          status: code === 'ABORTED' ? 'awaiting-consent' : 'error',
          phase: null,
          errorMessage: code === 'ABORTED' ? null : errMsg,
        });
        settlePendingInit(false);
        return;
      }
      if (pendingAskResolve && msg.requestId === currentRequestId) {
        const meta = activeAskMeta;
        emit({
          status: 'ready',
          errorMessage: code === 'ABORTED' ? null : errMsg,
        });
        settlePendingAsk({
          status: code === 'ABORTED' ? 'aborted' : 'error',
          message: errMsg,
          fallbackBlocks: meta?.fullFallbackBlocks ?? [],
          citations: meta?.citations ?? [],
        });
      }
    }
  }

  function ensureWorker(): ScholarWorkerLike {
    if (!worker) {
      worker = workerFactory();
      worker.addEventListener('message', handleWorkerMessage);
      worker.addEventListener('error', handleWorkerError);
      worker.addEventListener('messageerror', handleWorkerError);
    }
    return worker;
  }

  function disposeWorker(): void {
    if (worker) {
      worker.removeEventListener('message', handleWorkerMessage);
      worker.removeEventListener('error', handleWorkerError);
      worker.removeEventListener('messageerror', handleWorkerError);
      worker.terminate();
      worker = null;
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hasWorker: () => worker !== null,
    requestConsent: (model) => {
      if (
        snapshot.status === 'ready' ||
        snapshot.status === 'downloading' ||
        snapshot.status === 'generating' ||
        snapshot.status === 'unsupported'
      ) {
        return;
      }
      emit({
        status: 'awaiting-consent',
        modelId: model.modelId,
        totalMb: model.sizeMb,
        percent: 0,
        loadedMb: 0,
        errorMessage: null,
      });
    },
    markUnsupported: () => {
      if (pendingInitResolve) settlePendingInit(false);
      if (pendingAskResolve) {
        settlePendingAsk({
          status: 'aborted',
          message: 'Unsupported hardware',
          fallbackBlocks: activeAskMeta?.fullFallbackBlocks ?? [],
          citations: activeAskMeta?.citations ?? [],
        });
      }
      disposeWorker();
      emit({
        status: 'unsupported',
        percent: 0,
        phase: null,
        errorMessage: null,
      });
    },
    confirmDownload: (model) => {
      if (pendingInitResolve) {
        worker?.postMessage({ type: 'abort', initId: currentInitId ?? undefined });
        settlePendingInit(false);
      }
      let w: ScholarWorkerLike;
      try {
        w = ensureWorker();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to start WebGPU worker.';
        emit({ status: 'error', phase: null, errorMessage: msg.slice(0, MAX_ERROR_CHARS) });
        return Promise.resolve(false);
      }
      const initId = newCorrelationId('init');
      currentInitId = initId;
      emit({
        status: 'downloading',
        modelId: model.modelId,
        totalMb: model.sizeMb,
        percent: 0,
        loadedMb: 0,
        phase: 'checking',
        errorMessage: null,
        detailText: null,
      });
      return new Promise<boolean>((resolve) => {
        pendingInitResolve = resolve;
        try {
          w.postMessage({ type: 'init', initId, modelId: model.modelId, sizeMb: model.sizeMb });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to initialize WebGPU worker.';
          emit({ status: 'error', phase: null, errorMessage: msg.slice(0, MAX_ERROR_CHARS) });
          settlePendingInit(false);
        }
      });
    },
    cancelDownload: () => {
      if (worker && pendingInitResolve) {
        worker.postMessage({ type: 'abort', initId: currentInitId ?? undefined });
        disposeWorker();
      }
      if (pendingInitResolve) {
        emit({ status: 'awaiting-consent', phase: null, errorMessage: null, detailText: null });
        settlePendingInit(false);
      }
    },
    cancelActiveAsk: () => {
      if (worker && currentRequestId) {
        worker.postMessage({ type: 'abort', requestId: currentRequestId });
      }
      if (pendingAskResolve) {
        const meta = activeAskMeta;
        emit({ status: worker ? 'ready' : 'idle', errorMessage: null });
        settlePendingAsk({
          status: 'aborted',
          message: 'Cancelled',
          fallbackBlocks: meta?.fullFallbackBlocks ?? [],
          citations: meta?.citations ?? [],
        });
      }
    },
    clearCache: async () => {
      if (pendingInitResolve) settlePendingInit(false);
      if (pendingAskResolve) {
        settlePendingAsk({
          status: 'aborted',
          message: 'Cache cleared',
          fallbackBlocks: activeAskMeta?.fullFallbackBlocks ?? [],
          citations: activeAskMeta?.citations ?? [],
        });
      }
      if (worker) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            if (pendingClearResolve === done) pendingClearResolve = null;
            resolve();
          }, clearCacheTimeoutMs);
          const done = () => {
            clearTimeout(timer);
            resolve();
          };
          pendingClearResolve = done;
          worker?.postMessage({ type: 'clear-cache' });
        });
        disposeWorker();
      }
      emit({
        status: 'idle',
        percent: 0,
        phase: null,
        loadedMb: 0,
        totalMb: 0,
        modelId: null,
        errorMessage: null,
        detailText: null,
      });
    },
    askScholarHybrid: async (input) => {
      const safePrompt = input.prompt.trim().slice(0, MAX_PROMPT_CHARS);
      const useRag = shouldAttachRulebookRag(safePrompt, input.locale);
      const noviceResult = useRag
        ? runAibertoNoviceEngine({
            prompt: safePrompt,
            locale: input.locale,
            index: input.index,
            character: input.character,
            activeTier: 'scholar',
          })
        : null;
      const hasGroundedEvidence = Boolean(
        noviceResult &&
          (noviceResult.citations.length > 0 ||
            noviceResult.blocks.some((b) => b.type !== 'markdown')),
      );
      const attachedWidgets =
        noviceResult && hasGroundedEvidence
          ? noviceResult.blocks.filter((b) => b.type !== 'markdown')
          : [];
      const ragCitations = noviceResult && hasGroundedEvidence ? noviceResult.citations : [];
      const ruleFacts =
        noviceResult && hasGroundedEvidence
          ? noviceResult.ruleFactsForRag.slice(0, MAX_RULE_FACTS_CHARS)
          : '';
      const fallbackBlocks = noviceResult ? noviceResult.blocks : [];

      if (input.signal?.aborted) {
        return {
          status: 'aborted',
          message: input.locale === 'en' ? 'Generation stopped.' : 'Antwort gestoppt.',
          fallbackBlocks,
          citations: ragCitations,
        };
      }

      if (!worker || (snapshot.status !== 'ready' && snapshot.status !== 'generating')) {
        return {
          status: 'error',
          message:
            input.locale === 'en'
              ? 'Local Scholar model is not loaded yet.'
              : 'Das lokale Gelehrter-Modell ist noch nicht geladen.',
          fallbackBlocks,
          citations: ragCitations,
        };
      }

      if (pendingAskResolve) {
        worker.postMessage({ type: 'abort', requestId: currentRequestId ?? undefined });
        settlePendingAsk({
          status: 'aborted',
          message: input.locale === 'en' ? 'Superseded.' : 'Ersetzt.',
          fallbackBlocks: activeAskMeta?.fullFallbackBlocks ?? [],
          citations: activeAskMeta?.citations ?? [],
        });
      }

      const requestId = newCorrelationId('sch');
      currentRequestId = requestId;
      emit({ status: 'generating', errorMessage: null });

      return new Promise<ScholarHybridAskResult>((resolve) => {
        pendingAskResolve = resolve;
        activeAskMeta = {
          onToken: input.onToken,
          noviceBlocks: attachedWidgets,
          fullFallbackBlocks: fallbackBlocks,
          citations: ragCitations,
          modelName: snapshot.modelId ?? 'WebGPU',
          accumulated: '',
        };

        if (input.signal) {
          const onAbort = () => {
            try {
              worker?.postMessage({ type: 'abort', requestId });
            } catch {
              // ignore
            }
            if (currentRequestId === requestId && pendingAskResolve) {
              const meta = activeAskMeta;
              emit({ status: worker ? 'ready' : 'idle', errorMessage: null });
              settlePendingAsk({
                status: 'aborted',
                message: input.locale === 'en' ? 'Generation stopped.' : 'Antwort gestoppt.',
                fallbackBlocks: meta?.fullFallbackBlocks ?? [],
                citations: meta?.citations ?? [],
              });
            }
          };
          input.signal.addEventListener('abort', onAbort, { once: true });
          activeAbortCleanup = () => {
            input.signal?.removeEventListener('abort', onAbort);
          };
        }

        try {
          worker?.postMessage({
            type: 'generate',
            requestId,
            prompt: safePrompt,
            locale: input.locale,
            ruleFacts,
            history: input.history,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Worker postMessage failed.';
          emit({ status: 'error', errorMessage: msg.slice(0, MAX_ERROR_CHARS) });
          settlePendingAsk({
            status: 'error',
            message: msg.slice(0, MAX_ERROR_CHARS),
            fallbackBlocks,
            citations: ragCitations,
          });
        }
      });
    },
    dispose: () => {
      if (pendingInitResolve) settlePendingInit(false);
      if (pendingAskResolve) {
        settlePendingAsk({
          status: 'aborted',
          message: 'Disposed',
          fallbackBlocks: activeAskMeta?.fullFallbackBlocks ?? [],
          citations: activeAskMeta?.citations ?? [],
        });
      }
      if (pendingClearResolve) {
        const resolve = pendingClearResolve;
        pendingClearResolve = null;
        resolve();
      }
      disposeWorker();
      emit({
        status: 'idle',
        percent: 0,
        phase: null,
        loadedMb: 0,
        totalMb: 0,
        modelId: null,
        errorMessage: null,
      });
      listeners.clear();
    },
  };
}

let sharedScholarRuntime: AibertoScholarRuntime | null = null;

export function getSharedAibertoScholarRuntime(): AibertoScholarRuntime {
  if (!sharedScholarRuntime) {
    sharedScholarRuntime = createAibertoScholarRuntime();
  }
  return sharedScholarRuntime;
}
