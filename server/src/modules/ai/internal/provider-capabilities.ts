/**
 * provider-capabilities — detect native tool-calling support for Aiberto harness.
 * Location: server/src/modules/ai/internal/provider-capabilities.ts
 *
 * Never assume model ability without config/tests. Default fail-closed to text channel.
 */
import type { TextInferenceProviderConfig } from './text-inference.ts';

export type AibertoToolCallingMode = 'native-openai' | 'text-channel';

export type AibertoProviderCapabilities = {
  readonly toolCalling: AibertoToolCallingMode;
  readonly streaming: boolean;
  readonly reason: string;
};

function isAnthropicBase(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === 'api.anthropic.com';
  } catch {
    return false;
  }
}

/**
 * Capability detection for the resolved text provider.
 * Opt-in native tools for OpenAI-compatible endpoints via AIBERTO_NATIVE_TOOLS=1
 * (or default on for non-Anthropic openai-compatible). Ollama stays text-channel
 * unless AIBERTO_NATIVE_TOOLS=1 (many local models lack reliable tool_calls).
 */
export function detectAibertoProviderCapabilities(
  config: TextInferenceProviderConfig | null,
  envGet: (key: string) => string | undefined = () => undefined,
): AibertoProviderCapabilities {
  if (!config) {
    return {
      toolCalling: 'text-channel',
      streaming: false,
      reason: 'no-provider',
    };
  }

  const forceNative = /^(1|true|yes|on)$/i.test((envGet('AIBERTO_NATIVE_TOOLS') || '').trim());
  const forceText = /^(1|true|yes|on)$/i.test((envGet('AIBERTO_FORCE_TEXT_TOOLS') || '').trim());
  if (forceText) {
    return {
      toolCalling: 'text-channel',
      streaming: true,
      reason: 'forced-text-channel',
    };
  }

  if (config.provider === 'openai-compatible') {
    if (isAnthropicBase(config.baseUrl)) {
      // Anthropic Messages tool format not wired yet — keep strict text channel.
      return {
        toolCalling: 'text-channel',
        streaming: false,
        reason: 'anthropic-text-channel',
      };
    }
    return {
      toolCalling: 'native-openai',
      streaming: true,
      reason: forceNative ? 'openai-compatible-forced' : 'openai-compatible-default',
    };
  }

  // Ollama native /api/chat tools vary by model — opt-in only.
  if (forceNative) {
    return {
      toolCalling: 'native-openai',
      streaming: true,
      reason: 'ollama-native-opt-in',
    };
  }
  return {
    toolCalling: 'text-channel',
    streaming: true,
    reason: 'ollama-text-channel-default',
  };
}
