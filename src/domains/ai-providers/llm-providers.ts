/**
 * LLM providers for Aiberto Organize — API-Key / Ollama / custom URL only.
 * Chat-Abo OAuth is not a product path; external Abo users connect via MCP.
 * Location: src/domains/ai-providers/llm-providers.ts
 */

export type AibertoLlmAuthMethod = 'api_key' | 'openai_compatible';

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
    hatchChipDe: 'Key',
    primaryAuth: 'api_key',
    supportedAuth: ['api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://platform.openai.com/api-keys',
    blurbDe: 'OpenAI API-Key für Aiberto in der App. Ein ChatGPT-Abo zählt hier nicht — dafür Extern per MCP.',
  },
  {
    id: 'anthropic',
    displayName: 'Claude',
    shortLabel: 'Claude',
    hatchChipDe: 'Key',
    primaryAuth: 'api_key',
    supportedAuth: ['api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://console.anthropic.com/settings/keys',
    blurbDe: 'Anthropic API-Key für Aiberto. Claude.ai-Abo läuft über Extern per MCP, nicht über diesen Key.',
  },
  {
    id: 'gemini',
    displayName: 'Gemini',
    shortLabel: 'Gemini',
    hatchChipDe: 'Key',
    primaryAuth: 'api_key',
    supportedAuth: ['api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://aistudio.google.com/apikey',
    blurbDe: 'Google AI API-Key für Aiberto. Gemini-Abo in der App ist kein Login-Pfad.',
  },
  {
    id: 'grok',
    displayName: 'Grok',
    shortLabel: 'Grok',
    hatchChipDe: 'Key',
    primaryAuth: 'api_key',
    supportedAuth: ['api_key'],
    needsBaseUrl: false,
    docsUrl: 'https://console.x.ai/',
    blurbDe: 'xAI API-Key für Aiberto. Grok-Abo ersetzt diesen Key nicht.',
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

export function authMethodLabelDe(method: AibertoLlmAuthMethod | string): string {
  switch (method) {
    case 'api_key':
      return 'API-Key';
    case 'openai_compatible':
      return 'URL + Key';
    // Legacy values from older rows — never offer in UI.
    case 'oauth_subscription':
    case 'setup_token':
    case 'cli_reuse':
      return 'API-Key';
    default:
      return 'API-Key';
  }
}
