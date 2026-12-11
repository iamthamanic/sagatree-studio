/**
 * aiberto-session-metrics — client session token/context estimate for Aiberto header.
 * Location: src/app/ai-assistant/aiberto-session-metrics.ts
 *
 * Approximate until host streams real usage. RAM-only (reload clears).
 */

type Listener = () => void;

export type AibertoSessionMetrics = {
  readonly provider: string | null;
  readonly model: string | null;
  /** Estimated tokens used this panel session (prompt + tools + answers). */
  readonly tokensUsed: number;
  /** Model-specific context window for fill bar. */
  readonly contextWindow: number;
  /** True after Organize hydrate or chat meta. */
  readonly resolved: boolean;
};

const DEFAULT_CONTEXT_WINDOW = 128_000;

let metrics: AibertoSessionMetrics = {
  provider: null,
  model: null,
  tokensUsed: 0,
  contextWindow: DEFAULT_CONTEXT_WINDOW,
  resolved: false,
};

const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getAibertoSessionMetrics(): AibertoSessionMetrics {
  return metrics;
}

export function subscribeAibertoSessionMetrics(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Rough char→token estimate (OpenAI-ish); fine for UI fill, not billing. */
export function estimateTokensFromText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

/**
 * Best-effort context window from model id + catalog provider.
 * Prefer explicit product numbers when the id encodes them (e.g. llama-3.1-8b:128k).
 */
export function estimateModelContextWindow(
  model: string | null | undefined,
  providerId?: string | null,
): number {
  const m = (model ?? '').trim().toLowerCase();
  const p = (providerId ?? '').trim().toLowerCase();
  if (!m && !p) return DEFAULT_CONTEXT_WINDOW;

  const explicit =
    m.match(/(?:[:\-_/]|^)(\d+)\s*k(?:\b|$)/i) ||
    m.match(/\b(\d{4,7})\b/);
  if (explicit) {
    const raw = Number(explicit[1]);
    if (Number.isFinite(raw)) {
      if (raw >= 1000) return Math.min(2_000_000, Math.round(raw));
      if (raw >= 4 && raw <= 2000) return Math.min(2_000_000, raw * 1000);
    }
  }

  if (/gpt-4\.1|gemini-2\.5|gemini-1\.5-pro|gemini-2\.0/.test(m)) return 1_048_576;
  if (/claude|sonnet|opus|haiku/.test(m) || p === 'anthropic') return 200_000;
  if (/o1|o3|gpt-4o|gpt-4-turbo|gpt-4\.|chatgpt/.test(m) || p === 'openai') return 128_000;
  if (/grok/.test(m) || p === 'grok') return 131_072;
  if (/gemini/.test(m) || p === 'gemini') return 1_048_576;
  if (/gpt-3\.5/.test(m)) return 16_385;
  if (p === 'ollama' || /llama|mistral|qwen|phi|gemma|deepseek|codellama/.test(m)) {
    return 32_768;
  }
  return DEFAULT_CONTEXT_WINDOW;
}

export function setAibertoSessionProvider(
  provider: string | null,
  model: string | null,
  options?: { readonly contextWindow?: number; readonly resolved?: boolean },
): void {
  const nextProvider = provider?.trim() || null;
  const nextModel = model?.trim() || null;
  const nextWindow =
    typeof options?.contextWindow === 'number' && options.contextWindow > 0
      ? Math.floor(options.contextWindow)
      : estimateModelContextWindow(nextModel, nextProvider);
  const nextResolved = options?.resolved ?? true;
  if (
    metrics.provider === nextProvider &&
    metrics.model === nextModel &&
    metrics.contextWindow === nextWindow &&
    metrics.resolved === nextResolved
  ) {
    return;
  }
  metrics = {
    ...metrics,
    provider: nextProvider,
    model: nextModel,
    contextWindow: nextWindow,
    tokensUsed: Math.min(nextWindow, metrics.tokensUsed),
    resolved: nextResolved,
  };
  emit();
}

export function addAibertoSessionTokens(delta: number): void {
  if (!Number.isFinite(delta) || delta <= 0) return;
  metrics = {
    ...metrics,
    tokensUsed: Math.min(metrics.contextWindow, metrics.tokensUsed + Math.floor(delta)),
  };
  emit();
}

export function resetAibertoSessionTokens(): void {
  metrics = { ...metrics, tokensUsed: 0 };
  emit();
}

export function contextFillRatio(m: AibertoSessionMetrics = metrics): number {
  if (m.contextWindow <= 0) return 0;
  return Math.min(1, m.tokensUsed / m.contextWindow);
}

export function formatTokenCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1)}k`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
}

export function providerLabelDe(provider: string | null): string {
  if (!provider) return 'Kein Provider';
  const p = provider.toLowerCase();
  if (p === 'ollama') return 'Ollama';
  if (p === 'openai') return 'ChatGPT';
  if (p === 'anthropic') return 'Claude';
  if (p === 'gemini') return 'Gemini';
  if (p === 'grok') return 'Grok';
  if (p === 'openai-compatible') return 'Eigenes API';
  return provider;
}
