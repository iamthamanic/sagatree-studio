/**
 * LLM providers for Aiberto Organize — subscription (Abo) + API-key + custom URL.
 * Mirrors Hermes/OpenClaw auth shapes; secrets never live in this module.
 * Location: src/domains/ai-providers/llm-providers.ts
 */

export type AibertoLlmAuthMethod =
  | 'oauth_subscription'
  | 'setup_token'
  | 'cli_reuse'
  | 'api_key'
  | 'openai_compatible';

export type AibertoLlmProviderId =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'grok'
  | 'openai-compatible'
  | 'ollama';

export type AibertoLlmProviderDefinition = {
  readonly id: AibertoLlmProviderId;
  readonly displayName: string;
  readonly shortLabel: string;
  /** One-word hatch chip under the logo. */
  readonly hatchChipDe: string;
  /** Primary connect path shown in hatch / Organize. */
  readonly primaryAuth: AibertoLlmAuthMethod;
  readonly supportedAuth: readonly AibertoLlmAuthMethod[];
  readonly needsBaseUrl: boolean;
  readonly docsUrl: string | null;
  readonly blurbDe: string;
};

/** Canonical Organize (Aiberto) catalog — order is UX order. */
export const AIBERTO_LLM_PROVIDERS: readonly AibertoLlmProviderDefinition[] = [
  {
    id: 'openai',
    displayName: 'ChatGPT',
    shortLabel: 'ChatGPT',
    hatchChipDe: 'Abo',
    primaryAuth: 'oauth_subscription',
    supportedAuth: ['oauth_subscription', 'api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://platform.openai.com/docs/guides/authentication',
    blurbDe: 'ChatGPT-Abo (Codex / Sign in with ChatGPT) oder OpenAI API-Key.',
  },
  {
    id: 'anthropic',
    displayName: 'Claude',
    shortLabel: 'Claude',
    hatchChipDe: 'Abo',
    primaryAuth: 'setup_token',
    supportedAuth: ['setup_token', 'cli_reuse', 'api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://docs.anthropic.com/en/docs/initial-setup',
    blurbDe: 'Claude-Abo via Setup-Token / Claude CLI, oder Anthropic API-Key.',
  },
  {
    id: 'gemini',
    displayName: 'Gemini',
    shortLabel: 'Gemini',
    hatchChipDe: 'Abo',
    primaryAuth: 'oauth_subscription',
    supportedAuth: ['oauth_subscription', 'api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://ai.google.dev/gemini-api/docs/api-key',
    blurbDe: 'Google-Konto / Gemini-Abo (OAuth) oder Google AI API-Key.',
  },
  {
    id: 'grok',
    displayName: 'Grok',
    shortLabel: 'Grok',
    hatchChipDe: 'Abo',
    primaryAuth: 'oauth_subscription',
    supportedAuth: ['oauth_subscription', 'api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://docs.x.ai/docs',
    blurbDe: 'xAI / Grok-Abo oder xAI API-Key.',
  },
  {
    id: 'openai-compatible',
    displayName: 'Eigenes API',
    shortLabel: 'API',
    hatchChipDe: 'URL',
    primaryAuth: 'openai_compatible',
    supportedAuth: ['openai_compatible'],
    needsBaseUrl: true,
    docsUrl: null,
    blurbDe: 'Beliebiger OpenAI-kompatibler Endpoint (URL + API-Key).',
  },
  {
    id: 'ollama',
    displayName: 'Ollama',
    shortLabel: 'Ollama',
    hatchChipDe: 'Lokal',
    primaryAuth: 'openai_compatible',
    supportedAuth: ['openai_compatible', 'api_key'],
    needsBaseUrl: true,
    docsUrl: 'https://ollama.com',
    blurbDe: 'Lokal oder Ollama Cloud — Endpoint + optionales Modell.',
  },
] as const;

export function getAibertoLlmProvider(
  id: string,
): AibertoLlmProviderDefinition | null {
  return AIBERTO_LLM_PROVIDERS.find((p) => p.id === id) ?? null;
}

export function authMethodLabelDe(method: AibertoLlmAuthMethod): string {
  switch (method) {
    case 'oauth_subscription':
      return 'Abo / OAuth';
    case 'setup_token':
      return 'Setup-Token';
    case 'cli_reuse':
      return 'CLI-Login';
    case 'api_key':
      return 'API-Key';
    case 'openai_compatible':
      return 'URL + Key';
  }
}
