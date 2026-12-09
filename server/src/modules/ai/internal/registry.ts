/**
 * AI provider catalog (MIG-402) + Aiberto LLM text providers (subscription/BYOK).
 * Location: server/src/modules/ai/internal/registry.ts
 */
export type AiModality = 'image' | '3d' | 'video' | 'audio' | 'text';

export type AiProviderAuthKind =
  | 'api_key'
  | 'oauth_subscription'
  | 'setup_token'
  | 'cli_reuse'
  | 'openai_compatible';

export type AiProviderDefinition = {
  readonly id: string;
  readonly displayName: string;
  readonly modalities: readonly AiModality[];
  readonly auth: AiProviderAuthKind;
  readonly docsUrl?: string;
};

export const AI_PROVIDER_CATALOG: readonly AiProviderDefinition[] = [
  {
    id: 'meshy',
    displayName: 'Meshy',
    modalities: ['image', '3d'],
    auth: 'api_key',
    docsUrl: 'https://docs.meshy.ai/en/api/authentication',
  },
  {
    id: 'openai',
    displayName: 'ChatGPT',
    modalities: ['text'],
    auth: 'oauth_subscription',
    docsUrl: 'https://platform.openai.com/docs/guides/authentication',
  },
  {
    id: 'anthropic',
    displayName: 'Claude',
    modalities: ['text'],
    auth: 'setup_token',
    docsUrl: 'https://docs.anthropic.com/en/docs/initial-setup',
  },
  {
    id: 'gemini',
    displayName: 'Gemini',
    modalities: ['text'],
    auth: 'oauth_subscription',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/api-key',
  },
  {
    id: 'grok',
    displayName: 'Grok',
    modalities: ['text'],
    auth: 'oauth_subscription',
    docsUrl: 'https://docs.x.ai/docs',
  },
  {
    id: 'openai-compatible',
    displayName: 'Eigenes API',
    modalities: ['text'],
    auth: 'openai_compatible',
  },
] as const;

export const OLLAMA_PROVIDER_ID = 'ollama';
export const OLLAMA_CLOUD_OPENAI_BASE = 'https://ollama.com/v1';
export const OLLAMA_NONE_SECRET = '__none__';

export const TEXT_LLM_PROVIDER_IDS = [
  'openai',
  'anthropic',
  'gemini',
  'grok',
  'openai-compatible',
  'ollama',
] as const;

export function listProvidersForModality(modality: AiModality): AiProviderDefinition[] {
  return AI_PROVIDER_CATALOG.filter((p) => p.modalities.includes(modality));
}

export function getProviderDefinition(providerId: string): AiProviderDefinition | null {
  return AI_PROVIDER_CATALOG.find((p) => p.id === providerId) ?? null;
}

export function isAiModality(value: string): value is AiModality {
  return (
    value === 'image' ||
    value === '3d' ||
    value === 'video' ||
    value === 'audio' ||
    value === 'text'
  );
}

export function isTextLlmProviderId(providerId: string): boolean {
  return (TEXT_LLM_PROVIDER_IDS as readonly string[]).includes(providerId);
}

export function looksLikeMeshyApiKey(apiKey: string): boolean {
  const trimmed = apiKey.trim();
  return trimmed.startsWith('msy_') && trimmed.length >= 20 && trimmed.length <= 200;
}

/** Soft shape check for LLM secrets (API key / setup-token / oauth blob). */
export function looksLikeLlmSecret(apiKey: string): boolean {
  const trimmed = apiKey.trim();
  return trimmed.length >= 12 && trimmed.length <= 8192;
}
