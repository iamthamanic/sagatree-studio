/**
 * llm-model-list — probe OpenAI-compatible /models for BYOK providers.
 * Location: server/src/modules/ai/internal/llm-model-list.ts
 */
import { assertSafeOllamaBaseUrl } from './ollama-url-policy.ts';

const DEFAULT_BASE_BY_PROVIDER: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  grok: 'https://api.x.ai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
};

const ANTHROPIC_FALLBACK_MODELS = [
  'claude-sonnet-4-20250514',
  'claude-opus-4-20250514',
  'claude-haiku-4-5-20251001',
] as const;

export function resolveLlmModelsBaseUrl(
  providerId: string,
  baseUrl?: string,
): { ok: true; url: string } | { ok: false; message: string } {
  const raw = (baseUrl?.trim() || DEFAULT_BASE_BY_PROVIDER[providerId] || '').trim();
  if (!raw) {
    if (providerId === 'anthropic') {
      return { ok: true, url: '' }; // curated fallback only
    }
    return {
      ok: false,
      message: 'Base-URL fehlt — für Eigenes API / Custom Endpoint erforderlich.',
    };
  }
  return assertSafeOllamaBaseUrl(raw);
}

export async function fetchOpenAiCompatibleModels(
  baseUrl: string,
  apiKey: string,
): Promise<{ ok: true; models: string[] } | { ok: false; message: string }> {
  const root = baseUrl.replace(/\/+$/, '');
  const endpoint = root.endsWith('/v1') ? `${root}/models` : `${root}/models`;
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return { ok: false, message: 'Modelle konnten nicht geladen werden (Netzwerk).' };
  }
  if (!res.ok) {
    return {
      ok: false,
      message: `Modell-Liste fehlgeschlagen (${res.status}). Prüfe Key und Base-URL.`,
    };
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { ok: false, message: 'Ungültige Antwort vom Modell-Endpoint.' };
  }
  const data =
    json && typeof json === 'object' && Array.isArray((json as { data?: unknown }).data)
      ? ((json as { data: unknown[] }).data)
      : Array.isArray(json)
        ? json
        : null;
  if (!data) {
    return { ok: false, message: 'Keine Modelle in der Antwort.' };
  }
  const models = data
    .map((row) => {
      if (typeof row === 'string') return row.trim();
      if (row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string') {
        return String((row as { id: string }).id).trim();
      }
      return '';
    })
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  // de-dupe
  return { ok: true, models: [...new Set(models)] };
}

export function anthropicFallbackModels(): readonly string[] {
  return ANTHROPIC_FALLBACK_MODELS;
}
