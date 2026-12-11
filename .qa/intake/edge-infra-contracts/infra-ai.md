# Infrastructure contract: ai

**Status: SPEC; current branch source verified.** Implementation issue: **#800**.

Source baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`. **Live backend verified: false. Successor parity verified: false.** Required acceptance tests below are specifications, not executed test results. No architecture gate is approved by this contract.

Exact AST snapshot: [infra-ai.json](source-contracts/infra-ai.json) (SHA-256 `7d8f44bda2adefb2e42ed3973d3a838e9352814a5fcffaf932acb64fef7e4111`). The snapshot includes complete source declarations and operation expressions; no list is truncated.

## Facade behavior and authorization boundary

Public facade manages current account BYOK catalog (ai-provider-credentials) and Organize Ollama prefs (ollama-settings get/upsert/test/listModels); providers validated through parse layer, no project membership precondition.

User access token only to ai-provider-credentials and ollama-settings; no API key persisted in browser facade or returned as credential/settings metadata.

The adapter establishes request/filter behavior. Server permission and rollback guarantees require the linked effective SQL/RLS contracts and backend fixtures; a source-only adapter review does not prove a live RLS policy.

## Complete backend inventory

RPCs (0): none.

Tables (0): none.

Storage buckets (0): none.

Edge invokes (0): none.

Realtime call sites: 0. Direct fetch sites: 9. Explicit auth/helper sites: 0.

## Complete implementation dependencies

| Kind | Contract dependency | Implementation issue | Additional policy/group |
|---|---|---|---|


## Acceptance and negative tests (required, not executed)

- List/add/refresh/delete preserve typed public credential view and expose provider errors without key leakage.
- Ollama Organize get/upsert/test/listModels preserve typed settings view without apiKey leakage; foreign account cannot mutate owner prefs.
- Foreign account cannot list or mutate owner credentials; missing session fails before invoke.

## Observed source defects and explicit successor decisions

None in the reviewed source.

## All backend calls, arguments, filters and result handling

### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:64` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { credentials: 'include', signal })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:54`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:90` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { credentials: 'include', signal })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:80`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:121` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:101`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:150` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:142`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:170` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { method: 'DELETE', credentials: 'include' })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:163`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:188` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { method: 'POST', credentials: 'include' })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:178`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-mcp-service.ts:212` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { credentials: 'include', signal })
```

Enclosing operation: `src/infrastructure/ai/aiberto-mcp-service.ts:202`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-transcribe-service.ts:68` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, {
      method: 'GET',
      credentials: 'include',
      signal,
    })
```

Enclosing operation: `src/infrastructure/ai/aiberto-transcribe-service.ts:54`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/ai/aiberto-transcribe-service.ts:132` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, {
      method: 'POST',
      credentials: 'include',
      body: form,
      signal: options?.signal,
    })
```

Enclosing operation: `src/infrastructure/ai/aiberto-transcribe-service.ts:107`; complete request/default/result/error logic is in the declarations below and the snapshot.

## Complete public declarations and facade operation contracts

### src/infrastructure/ai/ai-provider-credentials-service.ts:99

```ts
export class AiProviderCredentialsService {
  private readonly invokeFn: AiInvokeFn;

  constructor(invokeFn: AiInvokeFn = createAiInvoke()) {
    this.invokeFn = invokeFn;
  }

  private async invoke(body: Record<string, unknown>): Promise<FunctionResponse> {
    return parseResponse(await this.invokeFn('provider-credentials', body));
  }

  async list(modality?: AiModality): Promise<AiProviderCredentialView[]> {
    const response = await this.invoke({
      action: 'list',
      ...(modality ? { modality } : {}),
    });
    if (response.status !== 'ok') throw new Error(response.message);
    const providers = Array.isArray(response.providers) ? response.providers : [];
    return providers
      .map((row) => parseProviderView(row))
      .filter((row): row is AiProviderCredentialView => row !== null);
  }

  async upsert(
    providerId: string,
    apiKey: string,
    options?: { authKind?: AiProviderAuthKind; baseUrl?: string; model?: string },
  ): Promise<AiProviderCredentialView> {
    const response = await this.invoke({
      action: 'upsert',
      providerId,
      apiKey,
      ...(options?.authKind ? { authKind: options.authKind } : {}),
      ...(options?.baseUrl ? { baseUrl: options.baseUrl } : {}),
      ...(options?.model ? { model: options.model } : {}),
    });
    if (response.status !== 'ok') throw new Error(response.message);
    const provider = parseProviderView(response.provider);
    if (!provider) throw new Error('Speicher-Antwort unvollständig.');
    return provider;
  }

  async refresh(providerId: string): Promise<AiProviderCredentialView> {
    const response = await this.invoke({ action: 'refresh', providerId });
    if (response.status !== 'ok') throw new Error(response.message);
    const provider = parseProviderView(response.provider);
    if (!provider) throw new Error('Aktualisierungs-Antwort unvollständig.');
    return provider;
  }

  async delete(providerId: string): Promise<void> {
    const response = await this.invoke({ action: 'delete', providerId });
    if (response.status !== 'ok') throw new Error(response.message);
  }

  /** Probe OpenAI-compatible model list; does not persist the key. */
  async listModels(
    providerId: string,
    apiKey: string,
    options?: { baseUrl?: string },
  ): Promise<string[]> {
    const response = await this.invoke({
      action: 'listModels',
      providerId,
      apiKey,
      ...(options?.baseUrl ? { baseUrl: options.baseUrl } : {}),
    });
    if (response.status !== 'ok') throw new Error(response.message);
    const models = Array.isArray(response.models) ? response.models : [];
    return models.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  }
}
```

### src/infrastructure/ai/ai-provider-credentials-service.ts:172

```ts
export const aiProviderCredentialsService = new AiProviderCredentialsService();
```

### src/infrastructure/ai/aiberto-ask-service.ts:11

```ts
export type AibertoAskCitation = {
  readonly sectionId: string;
  readonly title?: string;
  readonly number?: string | null;
};
```

### src/infrastructure/ai/aiberto-ask-service.ts:17

```ts
export type AibertoAskFinal =
  | {
      readonly status: 'ok';
      readonly answer: string;
      readonly citations: readonly AibertoAskCitation[];
      readonly droppedCitationIds?: readonly string[];
      readonly indexRevision: string;
      readonly retrievedSectionIds: readonly string[];
      readonly provider?: string;
      readonly model?: string;
    }
  | {
      readonly status: 'unanswered';
      readonly reason: string;
      readonly message: string;
      readonly indexRevision: string;
      readonly retrievedSectionIds: readonly string[];
    }
  | {
      readonly status: 'disabled' | 'not-configured';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code: string;
      readonly message: string;
      readonly httpStatus?: number;
    };
```

### src/infrastructure/ai/aiberto-ask-service.ts:47

```ts
export type AibertoAskToolEvent = {
  readonly id: string;
  readonly phase: 'start' | 'result';
  readonly toolId: string;
  readonly labelDe: string;
  readonly argsPreview?: string;
  readonly status?: 'ok' | 'denied' | 'error';
  readonly resultPreview?: string;
  readonly clientAction?: { readonly type: 'navigate'; readonly path: string };
};
```

### src/infrastructure/ai/aiberto-ask-service.ts:58

```ts
export type AibertoAskStreamHandlers = {
  readonly onMeta?: (data: Record<string, unknown>) => void;
  readonly onToken?: (text: string) => void;
  readonly onTool?: (data: AibertoAskToolEvent) => void;
  readonly onFinal?: (data: AibertoAskFinal) => void;
  readonly onError?: (data: AibertoAskFinal) => void;
};
```

### src/infrastructure/ai/aiberto-ask-service.ts:178

```ts
export type AibertoAskStreamOptions = {
  readonly signal?: AbortSignal;
  readonly fetchImpl?: typeof fetch;
  readonly env?: EnvLike;
  /** Companion freeform (default) vs evidence-gated rulebook ask. */
  readonly mode?: 'chat' | 'rulebook';
  /** data:image/…;base64 URLs only — host rejects remote URLs. */
  readonly images?: readonly string[];
  /** Prior user/assistant turns (compact) for continuity. */
  readonly history?: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  /** Compact memory facts for RAG injection. */
  readonly memory?: readonly { readonly text: string }[] | readonly string[];
  /** Local prefs: tools the user disabled in Aiberto settings. */
  readonly disabledToolIds?: readonly string[];
  /** Local prefs: navigate route groups the user disabled. */
  readonly disabledNavRouteGroups?: readonly string[];
};
```

### src/infrastructure/ai/aiberto-ask-service.ts:196

```ts
export async function streamAibertoAsk(
  question: string,
  handlers: AibertoAskStreamHandlers,
  options?: AibertoAskStreamOptions,
): Promise<void> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const env = options?.env ?? ((import.meta as ImportMeta & { env?: EnvLike }).env ?? {});
  const url = askUrl(env, true);
  if (!url) {
    handlers.onError?.({
      status: 'error',
      code: 'HOST_UNAVAILABLE',
      message: 'Aiberto-Host ist nicht erreichbar. Prüfe die Verbindung.',
    });
    return;
  }

  const mode = options?.mode ?? 'chat';
  const images = options?.images?.filter((v) => typeof v === 'string' && v.startsWith('data:image/')) ?? [];
  const body: Record<string, unknown> = { question, mode };
  if (mode === 'chat' && images.length > 0) body.images = images;
  if (mode === 'chat' && options?.history && options.history.length > 0) {
    body.history = options.history.slice(-12);
  }
  if (mode === 'chat' && options?.memory && options.memory.length > 0) {
    body.memory = options.memory.slice(0, 24).map((m) =>
      typeof m === 'string' ? { text: m } : { text: m.text },
    );
  }
  if (mode === 'chat' && options?.disabledToolIds && options.disabledToolIds.length > 0) {
    body.disabledToolIds = options.disabledToolIds.slice(0, 64);
  }
  if (
    mode === 'chat' &&
    options?.disabledNavRouteGroups &&
    options.disabledNavRouteGroups.length > 0
  ) {
    body.disabledNavRouteGroups = options.disabledNavRouteGroups.slice(0, 32);
  }

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: options?.signal,
    });
  } catch (err) {
    if (options?.signal?.aborted) return;
    handlers.onError?.({
      status: 'error',
      code: 'HOST_UNAVAILABLE',
      message: 'Aiberto-Host ist nicht erreichbar. Prüfe die Verbindung.',
    });
    return;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !contentType.includes('text/event-stream') || !response.body) {
    let fallback: AibertoAskFinal | null = null;
    try {
      const json: unknown = await response.json();
      fallback = parseFinal(json);
    } catch {
      fallback = null;
    }
    handlers.onError?.(
      fallback ?? {
        status: 'error',
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Aiberto-Chat konnte nicht gestartet werden. Bitte später erneut versuchen.',
      },
    );
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let sawTerminal = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseBlocks(pending);
      pending = rest;
      for (const evt of events) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(evt.data);
        } catch {
          continue;
        }
        if (evt.event === 'meta' && isRecord(parsed)) {
          handlers.onMeta?.(parsed);
        } else if (evt.event === 'token' && isRecord(parsed) && typeof parsed.text === 'string') {
          handlers.onToken?.(parsed.text);
        } else if (evt.event === 'tool' && isRecord(parsed)) {
          const tool = parseToolEvent(parsed);
          if (tool) handlers.onTool?.(tool);
        } else if (evt.event === 'final') {
          const final = parseFinal(parsed);
          if (final) {
            sawTerminal = true;
            handlers.onFinal?.(final);
          }
        } else if (evt.event === 'error') {
          sawTerminal = true;
          const errFinal = parseFinal(parsed);
          handlers.onError?.(
            errFinal ?? {
              status: 'error',
              code: 'INTERNAL',
              message: 'Aiberto-Stream fehlgeschlagen.',
            },
          );
        }
      }
    }
    if (!sawTerminal && !options?.signal?.aborted) {
      handlers.onError?.({
        status: 'error',
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Aiberto-Stream endete ohne Antwort. Bitte erneut versuchen.',
      });
    }
  } catch (err) {
    if (options?.signal?.aborted) return;
    handlers.onError?.({
      status: 'error',
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Aiberto-Stream abgebrochen. Bitte erneut versuchen.',
    });
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:22

```ts
export type AibertoMcpConnectionDto = {
  readonly id: string;
  readonly displayName: string;
  readonly claimedClientType: string;
  readonly verifiedIdentity: string | null;
  readonly transport: string;
  readonly permissions: { readonly mode: string; readonly projectIds: readonly string[] };
  readonly enabled: boolean;
  readonly revoked: boolean;
  readonly createdAt: string;
  readonly lastSeenAt: string | null;
  readonly lastVerifiedAt: string | null;
  readonly configPresent: boolean;
  readonly connectionLive: boolean;
};
```

### src/infrastructure/ai/aiberto-mcp-service.ts:38

```ts
export type AibertoMcpActivityDto = {
  readonly eventId: string;
  readonly runId: string;
  readonly connectionId: string;
  readonly claimedClientType: string;
  readonly displayName: string;
  readonly transport: string;
  readonly toolId: string;
  readonly status: string;
  readonly summary: string | null;
  readonly errorCode: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly durationMs: number | null;
};
```

### src/infrastructure/ai/aiberto-mcp-service.ts:54

```ts
export async function fetchAibertoMcpStatus(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<
  | { status: 'ok'; localHttpEnabled: boolean; activeExternalOps: number; connectionCount: number }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/status');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { credentials: 'include', signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok') {
      return { status: 'error', message: 'MCP-Status nicht verfügbar.' };
    }
    return {
      status: 'ok',
      localHttpEnabled: json.localHttpEnabled === true,
      activeExternalOps: typeof json.activeExternalOps === 'number' ? json.activeExternalOps : 0,
      connectionCount: typeof json.connectionCount === 'number' ? json.connectionCount : 0,
    };
  } catch {
    return { status: 'error', message: 'MCP-Status konnte nicht geladen werden.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:80

```ts
export async function fetchAibertoMcpConnections(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<
  | { status: 'ok'; connections: AibertoMcpConnectionDto[] }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/connections');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { credentials: 'include', signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok' || !Array.isArray(json.connections)) {
      return { status: 'error', message: 'Verbindungen nicht verfügbar.' };
    }
    return { status: 'ok', connections: json.connections as AibertoMcpConnectionDto[] };
  } catch {
    return { status: 'error', message: 'Verbindungen konnten nicht geladen werden.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:101

```ts
export async function createAibertoMcpConnection(
  input: {
    displayName?: string;
    claimedClientType?: string;
    transport?: string;
    mode?: string;
  },
  env: EnvLike = import.meta.env as EnvLike,
): Promise<
  | {
      status: 'ok';
      connection: AibertoMcpConnectionDto;
      token: string;
      manualConfig: unknown;
    }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/connections');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok' || typeof json.token !== 'string') {
      return { status: 'error', message: 'Verbindung konnte nicht angelegt werden.' };
    }
    return {
      status: 'ok',
      connection: json.connection as AibertoMcpConnectionDto,
      token: json.token,
      manualConfig: json.manualConfig,
    };
  } catch {
    return { status: 'error', message: 'Verbindung konnte nicht angelegt werden.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:142

```ts
export async function patchAibertoMcpConnection(
  id: string,
  patch: { enabled?: boolean; mode?: string },
  env: EnvLike = import.meta.env as EnvLike,
): Promise<{ status: 'ok' } | { status: 'error'; message: string }> {
  const url = apiUrl(env, `/api/v1/ai/aiberto-mcp/connections/${encodeURIComponent(id)}`);
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { status: 'error', message: 'Aktualisierung fehlgeschlagen.' };
    return { status: 'ok' };
  } catch {
    return { status: 'error', message: 'Aktualisierung fehlgeschlagen.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:163

```ts
export async function revokeAibertoMcpConnection(
  id: string,
  env: EnvLike = import.meta.env as EnvLike,
): Promise<{ status: 'ok' } | { status: 'error'; message: string }> {
  const url = apiUrl(env, `/api/v1/ai/aiberto-mcp/connections/${encodeURIComponent(id)}`);
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) return { status: 'error', message: 'Widerruf fehlgeschlagen.' };
    return { status: 'ok' };
  } catch {
    return { status: 'error', message: 'Widerruf fehlgeschlagen.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:178

```ts
export async function testAibertoMcpConnection(
  id: string,
  env: EnvLike = import.meta.env as EnvLike,
): Promise<
  | { status: 'ok'; verified: boolean; message: string; toolCount: number }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, `/api/v1/ai/aiberto-mcp/connections/${encodeURIComponent(id)}/test`);
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { method: 'POST', credentials: 'include' });
    const json: unknown = await res.json().catch(() => null);
    if (!isRecord(json)) return { status: 'error', message: 'Test fehlgeschlagen.' };
    return {
      status: json.status === 'ok' ? 'ok' : 'error',
      verified: json.verified === true,
      message: typeof json.message === 'string' ? json.message : 'Test abgeschlossen.',
      toolCount: typeof json.toolCount === 'number' ? json.toolCount : 0,
    };
  } catch {
    return { status: 'error', message: 'Test fehlgeschlagen.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:202

```ts
export async function fetchAibertoMcpActivity(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<
  | { status: 'ok'; events: AibertoMcpActivityDto[]; activeExternalOps: number }
  | { status: 'error'; message: string }
> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/activity');
  if (!url) return { status: 'error', message: 'Host ist nicht verbunden.' };
  try {
    const res = await fetch(url, { credentials: 'include', signal });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json) || json.status !== 'ok' || !Array.isArray(json.events)) {
      return { status: 'error', message: 'Aktivität nicht verfügbar.' };
    }
    return {
      status: 'ok',
      events: json.events as AibertoMcpActivityDto[],
      activeExternalOps: typeof json.activeExternalOps === 'number' ? json.activeExternalOps : 0,
    };
  } catch {
    return { status: 'error', message: 'Aktivität konnte nicht geladen werden.' };
  }
}
```

### src/infrastructure/ai/aiberto-mcp-service.ts:227

```ts
export function openAibertoMcpActivityStream(
  onEvent: (payload: unknown) => void,
  env: EnvLike = import.meta.env as EnvLike,
): () => void {
  const url = apiUrl(env, '/api/v1/ai/aiberto-mcp/activity/stream');
  if (!url) return () => undefined;
  const abs =
    url.startsWith('http') || typeof window === 'undefined'
      ? url
      : `${window.location.origin}${url}`;
  const es = new EventSource(abs, { withCredentials: true } as EventSourceInit);
  es.onmessage = (ev) => {
    try {
      onEvent(JSON.parse(ev.data) as unknown);
    } catch {
      // ignore malformed frames
    }
  };
  return () => es.close();
}
```

### src/infrastructure/ai/aiberto-tools-service.ts:10

```ts
export type AibertoToolCapability = {
  readonly id: string;
  readonly kind: 'read' | 'nav';
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly argsSchema: Readonly<Record<string, string>>;
};
```

### src/infrastructure/ai/aiberto-tools-service.ts:18

```ts
export type AibertoClientNavigateAction = {
  readonly type: 'app.navigate';
  readonly path: string;
};
```

### src/infrastructure/ai/aiberto-tools-service.ts:23

```ts
export type AibertoToolsCapabilitiesResult =
  | {
      readonly status: 'ok';
      readonly enabled: true;
      readonly note: string;
      readonly tools: readonly AibertoToolCapability[];
    }
  | {
      readonly status: 'disabled';
      readonly code: string;
      readonly message: string;
      readonly enabled: false;
      readonly tools: readonly [];
    }
  | {
      readonly status: 'error';
      readonly code: string;
      readonly message: string;
    };
```

### src/infrastructure/ai/aiberto-tools-service.ts:43

```ts
export type AibertoToolInvokeResult =
  | {
      readonly status: 'ok';
      readonly toolId: string;
      readonly data: unknown;
      readonly clientAction?: AibertoClientNavigateAction;
    }
  | {
      readonly status: 'disabled';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code: string;
      readonly message: string;
      readonly toolId?: string;
    };
```

### src/infrastructure/ai/aiberto-tools-service.ts:159

```ts
export async function fetchAibertoToolCapabilities(
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<AibertoToolsCapabilitiesResult> {
  const base = toolsBase(env);
  if (base === null) {
    return {
      status: 'error',
      code: 'NOT_CONFIGURED',
      message: 'Host nicht erreichbar.',
    };
  }
  try {
    const response = await fetchImpl(`${base}/api/v1/ai/aiberto-tools/capabilities`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const json: unknown = await response.json().catch(() => null);
    return parseCapabilities(json);
  } catch {
    return {
      status: 'error',
      code: 'INTERNAL',
      message: 'Capabilities-Anfrage fehlgeschlagen.',
    };
  }
}
```

### src/infrastructure/ai/aiberto-tools-service.ts:188

```ts
export async function invokeAibertoTool(
  toolId: string,
  args: Record<string, unknown> = {},
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<AibertoToolInvokeResult> {
  const base = toolsBase(env);
  if (base === null) {
    return {
      status: 'error',
      code: 'NOT_CONFIGURED',
      message: 'Host nicht erreichbar.',
    };
  }
  try {
    const response = await fetchImpl(`${base}/api/v1/ai/aiberto-tools/invoke`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ toolId, args }),
    });
    const json: unknown = await response.json().catch(() => null);
    return parseInvoke(json);
  } catch {
    return {
      status: 'error',
      code: 'INTERNAL',
      message: 'Tool-Aufruf fehlgeschlagen.',
      toolId,
    };
  }
}
```

### src/infrastructure/ai/aiberto-transcribe-service.ts:15

```ts
export type AibertoTranscribeStatus =
  | { readonly status: 'ok'; readonly configured: true; readonly backend: 'http' | 'cli' }
  | {
      readonly status: 'ok';
      readonly configured: false;
      readonly backend: null;
      readonly message?: string;
    }
  | { readonly status: 'error'; readonly message: string; readonly code?: string };
```

### src/infrastructure/ai/aiberto-transcribe-service.ts:25

```ts
export type AibertoTranscribeResult =
  | {
      readonly status: 'ok';
      readonly text: string;
      readonly language?: string | null;
      readonly backend?: 'http' | 'cli';
    }
  | {
      readonly status: 'not-configured' | 'disabled';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code?: string;
      readonly message: string;
      readonly httpStatus?: number;
    };
```

### src/infrastructure/ai/aiberto-transcribe-service.ts:54

```ts
export async function fetchAibertoTranscribeStatus(
  env: EnvLike = import.meta.env as EnvLike,
  signal?: AbortSignal,
): Promise<AibertoTranscribeStatus> {
  const url = apiUrl(env, '/api/v1/ai/aiberto-transcribe/status');
  if (!url) {
    return {
      status: 'ok',
      configured: false,
      backend: null,
      message: 'Host ist nicht verbunden.',
    };
  }
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      signal,
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(json)) {
      return {
        status: 'error',
        message: 'Whisper-Status konnte nicht geladen werden.',
        code: 'HTTP',
      };
    }
    if (json.status === 'ok' && json.configured === true) {
      const backend = json.backend === 'cli' ? 'cli' : 'http';
      return { status: 'ok', configured: true, backend };
    }
    if (json.status === 'ok') {
      return {
        status: 'ok',
        configured: false,
        backend: null,
        message: typeof json.message === 'string' ? json.message : undefined,
      };
    }
    return {
      status: 'error',
      message: typeof json.message === 'string' ? json.message : 'Whisper-Status Fehler.',
      code: typeof json.code === 'string' ? json.code : undefined,
    };
  } catch {
    return {
      status: 'error',
      message: 'Whisper-Status nicht erreichbar.',
      code: 'NETWORK',
    };
  }
}
```

### src/infrastructure/ai/aiberto-transcribe-service.ts:107

```ts
export async function transcribeAibertoAudio(
  blob: Blob,
  options?: {
    readonly filename?: string;
    readonly language?: string;
    readonly signal?: AbortSignal;
    readonly env?: EnvLike;
  },
): Promise<AibertoTranscribeResult> {
  const env = options?.env ?? (import.meta.env as EnvLike);
  const url = apiUrl(env, '/api/v1/ai/aiberto-transcribe');
  if (!url) {
    return {
      status: 'not-configured',
      code: 'NOT_CONFIGURED',
      message: 'Host ist nicht verbunden.',
    };
  }

  const form = new FormData();
  const filename = options?.filename || `sprachnachricht-${Date.now()}.webm`;
  form.append('file', blob, filename);
  if (options?.language) form.append('language', options.language);

  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      body: form,
      signal: options?.signal,
    });
    const json: unknown = await res.json().catch(() => null);
    if (!isRecord(json) || typeof json.status !== 'string') {
      return {
        status: 'error',
        message: 'Ungültige Transkriptions-Antwort.',
        httpStatus: res.status,
      };
    }
    if (json.status === 'ok' && typeof json.text === 'string') {
      return {
        status: 'ok',
        text: json.text,
        language: typeof json.language === 'string' ? json.language : null,
        backend: json.backend === 'cli' ? 'cli' : json.backend === 'http' ? 'http' : undefined,
      };
    }
    if (json.status === 'not-configured' || json.status === 'disabled') {
      return {
        status: json.status,
        code: typeof json.code === 'string' ? json.code : json.status.toUpperCase(),
        message:
          typeof json.message === 'string'
            ? json.message
            : 'Lokales Whisper ist nicht konfiguriert.',
      };
    }
    return {
      status: 'error',
      code: typeof json.code === 'string' ? json.code : undefined,
      message:
        typeof json.message === 'string' ? json.message : 'Transkription fehlgeschlagen.',
      httpStatus: res.status,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { status: 'error', code: 'ABORTED', message: 'Transkription abgebrochen.' };
    }
    return {
      status: 'error',
      code: 'NETWORK',
      message: 'Transkription nicht erreichbar.',
    };
  }
}
```

### src/infrastructure/ai/host-ai-invoke.ts:10

```ts
export type AiInvokeFn = (
  path: 'provider-credentials' | 'ollama-settings',
  body: Record<string, unknown>,
) => Promise<unknown>;
```

### src/infrastructure/ai/host-ai-invoke.ts:80

```ts
export function createAiInvoke(options?: {
  readonly fetchImpl?: typeof fetch;
  readonly env?: EnvLike;
}): AiInvokeFn {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const env = options?.env ?? ((import.meta as ImportMeta & { env?: EnvLike }).env ?? {});

  return async (path, body) => {
    return invokeHost(
      path,
      body,
      path === 'ollama-settings'
        ? 'Ollama-Einstellungen nicht erreichbar.'
        : 'AI-Provider-Dienst nicht erreichbar.',
      fetchImpl,
      env,
    );
  };
}
```

### src/infrastructure/ai/host-ai-invoke.ts:100

```ts
export const defaultAiInvoke = createAiInvoke();
```

### src/infrastructure/ai/ollama-settings-service.ts:68

```ts
export class OllamaSettingsService {
  private readonly invokeFn: AiInvokeFn;

  constructor(invokeFn: AiInvokeFn = createAiInvoke()) {
    this.invokeFn = invokeFn;
  }

  private async invoke(body: Record<string, unknown>): Promise<FunctionResponse> {
    return parseResponse(await this.invokeFn('ollama-settings', body));
  }

  async get(): Promise<OllamaSettingsView> {
    const response = await this.invoke({ action: 'get' });
    if (response.status !== 'ok') throw new Error(response.message);
    const settings = parseSettings(response.settings);
    if (!settings) throw new Error('Einstellungen unvollständig.');
    return settings;
  }

  async upsert(input: OllamaSettingsUpsertInput): Promise<{
    settings: OllamaSettingsView;
    models: string[];
  }> {
    const response = await this.invoke({
      action: 'upsert',
      useCloud: input.useCloud,
      baseUrl: input.baseUrl,
      model: input.model,
      ...(input.apiKey?.trim() ? { apiKey: input.apiKey.trim() } : {}),
    });
    if (response.status !== 'ok') throw new Error(response.message);
    const settings = parseSettings(response.settings);
    if (!settings) throw new Error('Speicher-Antwort unvollständig.');
    return { settings, models: parseModels(response.models) };
  }

  async test(input: {
    useCloud: boolean;
    baseUrl: string;
    model?: string;
    apiKey?: string;
  }): Promise<{ message: string; models: string[] }> {
    const response = await this.invoke({
      action: 'test',
      useCloud: input.useCloud,
      baseUrl: input.baseUrl,
      ...(input.model ? { model: input.model } : {}),
      ...(input.apiKey?.trim() ? { apiKey: input.apiKey.trim() } : {}),
    });
    if (response.status !== 'ok') throw new Error(response.message);
    return {
      message: typeof response.message === 'string' ? response.message : 'Verbindung OK.',
      models: parseModels(response.models),
    };
  }

  async listModels(input: {
    useCloud: boolean;
    baseUrl: string;
    apiKey?: string;
  }): Promise<string[]> {
    const response = await this.invoke({
      action: 'listModels',
      useCloud: input.useCloud,
      baseUrl: input.baseUrl,
      ...(input.apiKey?.trim() ? { apiKey: input.apiKey.trim() } : {}),
    });
    if (response.status !== 'ok') throw new Error(response.message);
    return parseModels(response.models);
  }

  async clear(): Promise<OllamaSettingsView> {
    const response = await this.invoke({ action: 'clear' });
    if (response.status !== 'ok') throw new Error(response.message);
    const settings = parseSettings(response.settings);
    if (!settings) throw new Error('Reset-Antwort unvollständig.');
    return settings;
  }
}
```

### src/infrastructure/ai/ollama-settings-service.ts:148

```ts
export const ollamaSettingsService = new OllamaSettingsService();
```


## Remaining backend helper operations

All backend operations are included in the public declarations above.

## Verification source manifest

| Path | SHA-256 |
|---|---|
| `src/domains/ai-providers/contracts.ts` | `f9d6a6608a86fef2f5a86886940d71b81c98adc40d50e4f40503bb683aba5d18` |
| `src/domains/ai-providers/index.ts` | `0043c79dcda95f613c3cedaa59fe1c95394b427a26c912d5137665f70dc598e2` |
| `src/domains/ai-providers/llm-providers.ts` | `c138bf25d6200d718a9a10790c8c8378aeec67ff21a8ab5272bdad373afc2a2e` |
| `src/domains/ai-providers/ollama-settings.ts` | `f3cbc6de1a3822b21cf3edf08f6debb19ea27299b46f54dbd1bfac0eaf83150c` |
| `src/infrastructure/ai/ai-provider-credentials-service.ts` | `49d6db899a06bae33be29f9899024be8a56c61b2fa7ec1087203c2fe5c294dbf` |
| `src/infrastructure/ai/aiberto-ask-service.ts` | `6f492f17486625494d9f833b8aafa625ab6d1392bb0f4fba4f1583ed368c9921` |
| `src/infrastructure/ai/aiberto-mcp-service.ts` | `7337f9d11c6b47a18b6a9c98e74770a7233c12a443f5ffd0a5dee7c44220e22c` |
| `src/infrastructure/ai/aiberto-tools-service.ts` | `e466ae827b15233b575789e500cb9a0cc29121d242cf96924bec6d6d3d8ca640` |
| `src/infrastructure/ai/aiberto-transcribe-service.ts` | `7566c94d3ed093b24bd4c18749917417acbae8dcc3ae2e9d864caa3e1122c4e3` |
| `src/infrastructure/ai/host-ai-invoke.ts` | `1d85a9e6c3aad0022c11202a5e829f35eb40a9b503f3eced462d028169fb81db` |
| `src/infrastructure/ai/ollama-settings-service.ts` | `aaf53b0f3004f001018518dade230a67f923c98897413476c9635f7d0aae1116` |
| `src/infrastructure/host/host-library-http.ts` | `c56b88c60d6c9491fc7b6e6e1143ac4985ffdab5dff16afef8a54bce79629a07` |
| `src/lib/hostAuthBridge.ts` | `30e513fead7db706b38e29ea0e44fadb745f98d57f5949b8deebd0e788a4d23a` |

