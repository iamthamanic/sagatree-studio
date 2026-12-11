/**
 * Resolve the signed-in user's text provider for Aiberto.
 * Active Organize API-key rows (OpenAI/Claude/Gemini/Grok/custom) win over Ollama.
 * Location: server/src/modules/ai/internal/text-provider-resolve.ts
 */
import type { CredentialRow, CredentialStore } from './credential-store.ts';
import { decryptProviderSecret, parseCredentialsEncryptionKey } from './crypto.ts';
import { resolveLlmModelsBaseUrl } from './llm-model-list.ts';
import { assertSafeOllamaBaseUrl } from './ollama-url-policy.ts';
import {
  OLLAMA_CLOUD_OPENAI_BASE,
  OLLAMA_NONE_SECRET,
  OLLAMA_PROVIDER_ID,
  TEXT_LLM_PROVIDER_IDS,
} from './registry.ts';
import type { TextInferenceProviderConfig } from './text-inference.ts';

export type StoredTextResolution =
  | { readonly kind: 'config'; readonly config: TextInferenceProviderConfig }
  | { readonly kind: 'none' }
  | { readonly kind: 'unusable' };

type SecretStore = Pick<CredentialStore, 'loadWithSecret'>;

const DEFAULT_MODELS: Record<string, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  gemini: 'gemini-2.5-flash',
  grok: 'grok-3',
};

function metaString(meta: Record<string, unknown>, key: string): string {
  const value = meta[key];
  return typeof value === 'string' ? value.trim() : '';
}

async function decryptKey(
  ciphertext: string | undefined,
  encRaw: Uint8Array | null,
): Promise<string | null> {
  if (!ciphertext || ciphertext === OLLAMA_NONE_SECRET) return '';
  if (!encRaw) return null;
  try {
    return await decryptProviderSecret(ciphertext, encRaw);
  } catch {
    return null;
  }
}

async function configFromCloudRow(
  row: CredentialRow,
  encRaw: Uint8Array | null,
): Promise<TextInferenceProviderConfig | null> {
  if (row.status !== 'active') return null;
  if (row.providerId === OLLAMA_PROVIDER_ID) return null;
  const model = metaString(row.meta, 'model') || DEFAULT_MODELS[row.providerId] || '';
  if (!model) return null;
  const apiKey = await decryptKey(row.secretCiphertext, encRaw);
  if (!apiKey) return null;
  const baseHint = metaString(row.meta, 'baseUrl');
  // Anthropic has no OpenAI /models host in-catalog; Messages API lives at api.anthropic.com.
  const resolved =
    row.providerId === 'anthropic' && !baseHint
      ? ({ ok: true as const, url: 'https://api.anthropic.com/v1' })
      : resolveLlmModelsBaseUrl(row.providerId, baseHint || undefined);
  if (!resolved.ok || !resolved.url) return null;
  const safe = assertSafeOllamaBaseUrl(resolved.url);
  if (!safe.ok) return null;
  return {
    provider: 'openai-compatible',
    baseUrl: safe.url.replace(/\/+$/, ''),
    model,
    apiKey,
    catalogProviderId: row.providerId,
  };
}

async function configFromOllamaRow(
  row: CredentialRow,
  encRaw: Uint8Array | null,
): Promise<TextInferenceProviderConfig | null> {
  if (row.status !== 'active') return null;
  const model = metaString(row.meta, 'model');
  if (!model) return null;
  const useCloud = row.meta.useCloud === true;
  const baseRaw =
    metaString(row.meta, 'baseUrl') ||
    (useCloud ? OLLAMA_CLOUD_OPENAI_BASE : 'http://127.0.0.1:11434');
  const safe = assertSafeOllamaBaseUrl(baseRaw);
  if (!safe.ok) return null;
  const apiKey = await decryptKey(row.secretCiphertext, encRaw);
  if (apiKey === null) return null;
  if (useCloud) {
    if (!apiKey) return null;
    return {
      provider: 'openai-compatible',
      baseUrl: safe.url.replace(/\/+$/, ''),
      model,
      apiKey,
      catalogProviderId: OLLAMA_PROVIDER_ID,
    };
  }
  return {
    provider: 'ollama',
    baseUrl: safe.url.replace(/\/v1\/?$/i, '').replace(/\/+$/, ''),
    model,
    catalogProviderId: OLLAMA_PROVIDER_ID,
    ...(apiKey ? { apiKey } : {}),
  };
}

/**
 * Prefer the first usable active cloud text LLM credential, then Ollama.
 * Provider order follows TEXT_LLM_PROVIDER_IDS (catalog UX order).
 */
export async function resolveStoredTextProvider(input: {
  readonly store: SecretStore;
  readonly userId: string;
  readonly encryptionKeyRaw: string | undefined;
}): Promise<StoredTextResolution> {
  const encRaw = parseCredentialsEncryptionKey(input.encryptionKeyRaw);
  let sawActiveUnusable = false;

  for (const providerId of TEXT_LLM_PROVIDER_IDS) {
    if (providerId === OLLAMA_PROVIDER_ID) continue;
    const row = input.store.loadWithSecret(input.userId, providerId);
    if (!row || row.status !== 'active') continue;
    const config = await configFromCloudRow(row, encRaw);
    if (config) return { kind: 'config', config };
    sawActiveUnusable = true;
  }

  const ollama = input.store.loadWithSecret(input.userId, OLLAMA_PROVIDER_ID);
  if (ollama && ollama.status === 'active') {
    const config = await configFromOllamaRow(ollama, encRaw);
    if (config) return { kind: 'config', config };
    sawActiveUnusable = true;
  }

  return sawActiveUnusable ? { kind: 'unusable' } : { kind: 'none' };
}
