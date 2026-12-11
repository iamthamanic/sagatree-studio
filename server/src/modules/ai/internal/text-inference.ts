/**
 * text-inference — Host text LLM port for Aiberto (AIB-04). Media AiModality unchanged.
 * Location: server/src/modules/ai/internal/text-inference.ts
 *
 * Reuses Ollama / OpenAI-compatible providers + ollama-url-policy. No second AI stack.
 */
import { assertSafeOllamaBaseUrl, defaultLocalOllamaBase } from './ollama-url-policy.ts';
import { OLLAMA_CLOUD_OPENAI_BASE } from './registry.ts';

export type TextInferenceProviderName = 'openai-compatible' | 'ollama';

export type TextInferenceProviderConfig = {
  readonly provider: TextInferenceProviderName;
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string;
  /** Organize catalog id (openai / anthropic / …) for UI labels; optional. */
  readonly catalogProviderId?: string;
};

export type TextInferenceContentPart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image_url'; readonly image_url: { readonly url: string } };

export type TextInferenceMessage = {
  readonly role: 'system' | 'user' | 'assistant';
  /** String for text-only; content parts for openai-compatible vision. */
  readonly content: string | readonly TextInferenceContentPart[];
};

export type TextInferenceToolFunction = {
  readonly type: 'function';
  readonly function: {
    readonly name: string;
    readonly description?: string;
    readonly parameters?: Record<string, unknown>;
  };
};

export type TextInferenceToolCall = {
  readonly id: string;
  readonly name: string;
  readonly argumentsJson: string;
};

export type TextInferenceRequest = {
  readonly messages: readonly TextInferenceMessage[];
  readonly temperature?: number;
  readonly signal?: AbortSignal;
  /** OpenAI-compatible native tools (ignored by text-channel / Anthropic path). */
  readonly tools?: readonly TextInferenceToolFunction[];
  readonly toolChoice?: 'auto' | 'none';
};

export type TextInferenceOk = {
  readonly ok: true;
  readonly text: string;
  readonly provider: TextInferenceProviderName;
  readonly model: string;
  readonly toolCalls?: readonly TextInferenceToolCall[];
};

export type TextInferenceErr = {
  readonly ok: false;
  readonly code: 'NOT_CONFIGURED' | 'PROVIDER_UNAVAILABLE' | 'INVALID_RESPONSE' | 'TIMEOUT';
  readonly message: string;
};

export type TextInferenceResult = TextInferenceOk | TextInferenceErr;

export type TextInferenceStreamChunk =
  | { readonly type: 'token'; readonly text: string }
  | { readonly type: 'done'; readonly text: string }
  | {
      readonly type: 'error';
      readonly code: 'NOT_CONFIGURED' | 'PROVIDER_UNAVAILABLE' | 'INVALID_RESPONSE' | 'TIMEOUT';
      readonly message: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Resolve text provider from AIBERTO_AI_* → CHARACTER_AI_* → OLLAMA_* env (fail-closed).
 */
export function resolveTextInferenceProviderConfig(
  envGet: (key: string) => string | undefined,
): TextInferenceProviderConfig | null {
  const providerValue = (
    envGet('AIBERTO_AI_PROVIDER') ||
    envGet('CHARACTER_AI_PROVIDER') ||
    'ollama'
  ).trim();
  if (providerValue !== 'openai-compatible' && providerValue !== 'ollama') return null;

  const model = (
    envGet('AIBERTO_AI_MODEL') ||
    envGet('CHARACTER_AI_MODEL') ||
    envGet('OLLAMA_MODEL') ||
    ''
  ).trim();
  if (!model) return null;

  if (providerValue === 'openai-compatible') {
    const baseUrl = (
      envGet('AIBERTO_AI_BASE_URL') ||
      envGet('CHARACTER_AI_BASE_URL') ||
      ''
    ).trim();
    const apiKey = (
      envGet('AIBERTO_AI_API_KEY') ||
      envGet('CHARACTER_AI_API_KEY') ||
      ''
    ).trim();
    if (!baseUrl || !apiKey) return null;
    const safe = assertSafeOllamaBaseUrl(baseUrl);
    if (!safe.ok) return null;
    return {
      provider: 'openai-compatible',
      baseUrl: trimTrailingSlash(safe.url),
      model,
      apiKey,
    };
  }

  const baseUrl = (
    envGet('AIBERTO_AI_BASE_URL') ||
    envGet('CHARACTER_AI_BASE_URL') ||
    envGet('OLLAMA_HOST') ||
    ''
  ).trim();
  // Host fail-closed: no Docker-literal default (session-recap parity).
  if (!baseUrl) return null;
  const safe = assertSafeOllamaBaseUrl(baseUrl);
  if (!safe.ok) return null;
  return {
    provider: 'ollama',
    baseUrl: trimTrailingSlash(safe.url.replace(/\/v1\/?$/i, '')),
    model,
  };
}

export function defaultTextInferenceLocalBase(): string {
  return defaultLocalOllamaBase();
}

export function textInferenceCloudOpenAiBase(): string {
  return OLLAMA_CLOUD_OPENAI_BASE;
}

function extractOpenAiContent(value: unknown): string | null {
  if (!isRecord(value) || !Array.isArray(value.choices) || value.choices.length === 0) return null;
  const choice = value.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message)) return null;
  const content = choice.message.content;
  if (content === null || content === undefined) return '';
  if (typeof content !== 'string') return null;
  return content.trim();
}

function extractOpenAiToolCalls(value: unknown): TextInferenceToolCall[] {
  if (!isRecord(value) || !Array.isArray(value.choices) || value.choices.length === 0) return [];
  const choice = value.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message) || !Array.isArray(choice.message.tool_calls)) {
    return [];
  }
  const out: TextInferenceToolCall[] = [];
  for (const raw of choice.message.tool_calls) {
    if (!isRecord(raw) || !isRecord(raw.function)) continue;
    const name = typeof raw.function.name === 'string' ? raw.function.name.trim() : '';
    if (!name) continue;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `call_${out.length}`;
    const argumentsJson =
      typeof raw.function.arguments === 'string' ? raw.function.arguments : '{}';
    out.push({ id, name, argumentsJson });
  }
  return out;
}

function extractOllamaContent(value: unknown): string | null {
  if (!isRecord(value) || !isRecord(value.message) || typeof value.message.content !== 'string') {
    return null;
  }
  return value.message.content.trim() || null;
}

function sanitizeUpstreamDetail(raw: string): string {
  let text = raw.replace(/\s+/g, ' ').trim();
  text = text.replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[redacted]');
  text = text.replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]');
  text = text.replace(/"api[_-]?key"\s*:\s*"[^"]*"/gi, '"api_key":"[redacted]"');
  text = text.replace(/x-api-key["\s:=]+[^\s"',}]+/gi, 'x-api-key=[redacted]');
  if (text.length > 220) text = `${text.slice(0, 219)}…`;
  return text;
}

function extractUpstreamErrorHint(bodyText: string): string {
  const trimmed = bodyText.trim();
  if (!trimmed) return '';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const err = record.error;
      if (typeof err === 'string' && err.trim()) return sanitizeUpstreamDetail(err);
      if (typeof err === 'object' && err !== null && !Array.isArray(err)) {
        const msg = (err as Record<string, unknown>).message;
        if (typeof msg === 'string' && msg.trim()) return sanitizeUpstreamDetail(msg);
      }
      if (typeof record.message === 'string' && record.message.trim()) {
        return sanitizeUpstreamDetail(record.message);
      }
    }
  } catch {
    /* plain text */
  }
  return sanitizeUpstreamDetail(trimmed);
}

async function httpProviderError(
  response: Response,
  fallback: string,
): Promise<TextInferenceErr> {
  const bodyText = await response.text().catch(() => '');
  const hint = extractUpstreamErrorHint(bodyText);
  const detail = hint
    ? `HTTP ${response.status}: ${hint}`
    : `HTTP ${response.status}`;
  return {
    ok: false,
    code: 'PROVIDER_UNAVAILABLE',
    message: `${fallback} (${detail})`,
  };
}

function mapFetchError(err: unknown): TextInferenceErr {
  const name = err instanceof Error ? err.name : '';
  const message = err instanceof Error ? err.message : '';
  if (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    /timeout|aborted/i.test(message)
  ) {
    return {
      ok: false,
      code: 'TIMEOUT',
      message: 'Text-Inference Timeout. Bitte versuche es erneut.',
    };
  }
  const detail = message ? sanitizeUpstreamDetail(message) : '';
  return {
    ok: false,
    code: 'PROVIDER_UNAVAILABLE',
    message: detail
      ? `Text-Provider ist nicht erreichbar (${detail}).`
      : 'Text-Provider ist nicht erreichbar.',
  };
}

function isAnthropicBase(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === 'api.anthropic.com';
  } catch {
    return false;
  }
}

function contentAsPlainText(content: TextInferenceMessage['content']): string {
  if (typeof content === 'string') return content;
  return content
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('\n');
}

function ollamaImagesFromContent(content: TextInferenceMessage['content']): string[] | undefined {
  if (typeof content === 'string') return undefined;
  const images: string[] = [];
  for (const part of content) {
    if (part.type !== 'image_url') continue;
    const url = part.image_url.url;
    const match = url.match(/^data:image\/[^;]+;base64,(.+)$/i);
    images.push(match?.[1] ?? url);
  }
  return images.length > 0 ? images : undefined;
}

function extractAnthropicContent(body: unknown): string | null {
  if (!isRecord(body) || !Array.isArray(body.content)) return null;
  const parts: string[] = [];
  for (const block of body.content) {
    if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text);
    }
  }
  const text = parts.join('').trim();
  return text || null;
}

async function inferAnthropicMessages(
  config: TextInferenceProviderConfig,
  request: TextInferenceRequest,
): Promise<TextInferenceResult> {
  try {
    const system = request.messages
      .filter((m) => m.role === 'system')
      .map((m) => contentAsPlainText(m.content))
      .join('\n')
      .trim();
    const messages = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: contentAsPlainText(m.content),
      }));
    const response = await fetch(`${config.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey ?? '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 4096,
        temperature: request.temperature ?? 0.2,
        ...(system ? { system } : {}),
        messages,
      }),
      signal: request.signal ?? AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      return await httpProviderError(
        response,
        'Text-Provider (Anthropic) hat abgelehnt',
      );
    }
    const body: unknown = await response.json();
    const text = extractAnthropicContent(body);
    if (!text) {
      return {
        ok: false,
        code: 'INVALID_RESPONSE',
        message: 'Text-Provider lieferte eine ungültige Antwort.',
      };
    }
    return { ok: true, text, provider: config.provider, model: config.model };
  } catch (err) {
    return mapFetchError(err);
  }
}

async function inferOpenAiCompatible(
  config: TextInferenceProviderConfig,
  request: TextInferenceRequest,
): Promise<TextInferenceResult> {
  if (isAnthropicBase(config.baseUrl)) {
    return inferAnthropicMessages(config, request);
  }
  try {
    const useTools = Array.isArray(request.tools) && request.tools.length > 0;
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey ?? ''}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: request.temperature ?? 0.2,
        stream: false,
        messages: request.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        ...(useTools
          ? {
              tools: request.tools,
              tool_choice: request.toolChoice ?? 'auto',
            }
          : {}),
      }),
      // Cloud + long lore pastes: 60s was cutting harness mid-reply.
      signal: request.signal ?? AbortSignal.timeout(180_000),
    });
    if (!response.ok) {
      return await httpProviderError(
        response,
        'Text-Provider hat abgelehnt',
      );
    }
    const body: unknown = await response.json();
    const toolCalls = useTools ? extractOpenAiToolCalls(body) : [];
    const text = extractOpenAiContent(body);
    if (text === null) {
      return {
        ok: false,
        code: 'INVALID_RESPONSE',
        message: 'Text-Provider lieferte eine ungültige Antwort.',
      };
    }
    if (!text && toolCalls.length === 0) {
      return {
        ok: false,
        code: 'INVALID_RESPONSE',
        message: 'Text-Provider lieferte eine ungültige Antwort.',
      };
    }
    return {
      ok: true,
      text: text || '',
      provider: config.provider,
      model: config.model,
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
    };
  } catch (err) {
    return mapFetchError(err);
  }
}

async function inferOllama(
  config: TextInferenceProviderConfig,
  request: TextInferenceRequest,
): Promise<TextInferenceResult> {
  try {
    const response = await fetch(`${config.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        stream: false,
        messages: request.messages.map((m) => {
          const images = ollamaImagesFromContent(m.content);
          return {
            role: m.role,
            content: contentAsPlainText(m.content),
            ...(images ? { images } : {}),
          };
        }),
        options: { temperature: request.temperature ?? 0.2 },
      }),
      // Long lore pastes (Serienbibeln) need more than 60s on cloud/small GPUs.
      signal: request.signal ?? AbortSignal.timeout(180_000),
    });
    if (!response.ok) {
      return await httpProviderError(response, 'Ollama hat abgelehnt');
    }
    const body: unknown = await response.json();
    const text = extractOllamaContent(body);
    if (!text) {
      return {
        ok: false,
        code: 'INVALID_RESPONSE',
        message: 'Text-Provider lieferte eine ungültige Antwort.',
      };
    }
    return { ok: true, text, provider: config.provider, model: config.model };
  } catch (err) {
    return mapFetchError(err);
  }
}

/** Non-streaming text inference (public ai module port). */
export async function inferText(
  config: TextInferenceProviderConfig | null,
  request: TextInferenceRequest,
): Promise<TextInferenceResult> {
  if (!config) {
    return {
      ok: false,
      code: 'NOT_CONFIGURED',
      message:
        'Text-KI ist noch nicht konfiguriert. Hinterlege Provider/Modell unter Einstellungen → AI oder in der Server-Umgebung.',
    };
  }
  return config.provider === 'openai-compatible'
    ? inferOpenAiCompatible(config, request)
    : inferOllama(config, request);
}

/**
 * Streaming text inference. Yields tokens then a final done chunk with full text.
 * OpenAI-compatible uses SSE; Ollama uses NDJSON stream.
 */
export async function* streamTextInference(
  config: TextInferenceProviderConfig | null,
  request: TextInferenceRequest,
): AsyncGenerator<TextInferenceStreamChunk> {
  if (!config) {
    yield {
      type: 'error',
      code: 'NOT_CONFIGURED',
      message: 'Text-KI ist noch nicht konfiguriert.',
    };
    return;
  }

  if (config.provider === 'openai-compatible') {
    if (isAnthropicBase(config.baseUrl)) {
      // Anthropic Messages has no OpenAI SSE parity here — fall back to one-shot.
      const once = await inferAnthropicMessages(config, request);
      if (!once.ok) {
        yield { type: 'error', code: once.code, message: once.message };
        return;
      }
      if (once.text) yield { type: 'token', text: once.text };
      yield { type: 'done', text: once.text };
      return;
    }
    yield* streamOpenAiCompatible(config, request);
    return;
  }
  yield* streamOllama(config, request);
}

async function* streamOpenAiCompatible(
  config: TextInferenceProviderConfig,
  request: TextInferenceRequest,
): AsyncGenerator<TextInferenceStreamChunk> {
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey ?? ''}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: request.temperature ?? 0.2,
        stream: true,
        messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
      }),
      signal: request.signal ?? AbortSignal.timeout(90_000),
    });
  } catch (err) {
    const mapped = mapFetchError(err);
    yield { type: 'error', code: mapped.code, message: mapped.message };
    return;
  }
  if (!response.ok || !response.body) {
    const mapped = await httpProviderError(response, 'Text-Provider hat abgelehnt');
    yield { type: 'error', code: mapped.code, message: mapped.message };
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let full = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }
        if (!isRecord(parsed) || !Array.isArray(parsed.choices)) continue;
        const choice = parsed.choices[0];
        if (!isRecord(choice) || !isRecord(choice.delta)) continue;
        const piece = typeof choice.delta.content === 'string' ? choice.delta.content : '';
        if (!piece) continue;
        full += piece;
        yield { type: 'token', text: piece };
      }
    }
  } catch (err) {
    const mapped = mapFetchError(err);
    yield { type: 'error', code: mapped.code, message: mapped.message };
    return;
  }
  yield { type: 'done', text: full };
}

async function* streamOllama(
  config: TextInferenceProviderConfig,
  request: TextInferenceRequest,
): AsyncGenerator<TextInferenceStreamChunk> {
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        stream: true,
        messages: request.messages.map((m) => {
          const images = ollamaImagesFromContent(m.content);
          return {
            role: m.role,
            content: contentAsPlainText(m.content),
            ...(images ? { images } : {}),
          };
        }),
        options: { temperature: request.temperature ?? 0.2 },
      }),
      signal: request.signal ?? AbortSignal.timeout(90_000),
    });
  } catch (err) {
    const mapped = mapFetchError(err);
    yield { type: 'error', code: mapped.code, message: mapped.message };
    return;
  }
  if (!response.ok || !response.body) {
    const mapped = await httpProviderError(response, 'Ollama hat abgelehnt');
    yield { type: 'error', code: mapped.code, message: mapped.message };
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let full = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          continue;
        }
        if (!isRecord(parsed)) continue;
        if (isRecord(parsed.message) && typeof parsed.message.content === 'string') {
          const piece = parsed.message.content;
          if (piece) {
            // Many Ollama builds send per-chunk deltas in message.content.
            full += piece;
            yield { type: 'token', text: piece };
          }
        }
      }
    }
  } catch (err) {
    const mapped = mapFetchError(err);
    yield { type: 'error', code: mapped.code, message: mapped.message };
    return;
  }
  yield { type: 'done', text: full };
}

export function stripTextInferenceSecrets(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const safe = { ...payload };
  delete safe.apiKey;
  delete safe.authorization;
  delete safe.AIBERTO_AI_API_KEY;
  delete safe.CHARACTER_AI_API_KEY;
  delete safe.providerSecret;
  delete safe.serviceRoleKey;
  return safe;
}

export function textInferenceErrorContainsSecrets(message: string): boolean {
  if (/\[redacted\]/i.test(message)) {
    // Already scrubbed upstream detail — safe to show.
    const withoutRedacted = message.replace(/\[redacted\]/gi, '');
    return (
      /sk-[a-z0-9]{10,}/i.test(withoutRedacted) ||
      /Bearer\s+(?!\[redacted\])[^\s"']+/i.test(message)
    );
  }
  const lower = message.toLowerCase();
  return (
    /sk-[a-z0-9]{10,}/i.test(message) ||
    lower.includes('api_key') ||
    lower.includes('apikey') ||
    lower.includes('service_role') ||
    lower.includes('bearer ')
  );
}
