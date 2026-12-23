/**
 * aiberto-tools-service — FE facade for Host Read/Nav/Write tools (AIB-06 / #1129 + AIB-07 / #1130).
 * Location: src/infrastructure/ai/aiberto-tools-service.ts
 *
 * Cookie auth only. Capabilities are not rights. Navigate returns ClientAction.
 * Write tools require proposal -> explicit human confirm (never auto-executed).
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-library-http';

export type AibertoToolCapability = {
  readonly id: string;
  readonly kind: 'read' | 'nav' | 'write';
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly argsSchema: Readonly<Record<string, string>>;
};

export type AibertoWriteProposal = {
  readonly proposalId: string;
  readonly toolId: string;
  readonly argsHash: string;
  readonly expectedRevision: string;
  readonly nonce: string;
  readonly summaryDe: string;
  readonly preview: Record<string, unknown>;
  readonly status: 'pending';
  readonly expiresAt: string;
  readonly createdAt: string;
};

export type AibertoToolProposeResult =
  | {
      readonly status: 'proposed';
      readonly proposal: AibertoWriteProposal;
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

export type AibertoToolConfirmResult =
  | {
      readonly status: 'ok';
      readonly idempotentReplay: boolean;
      readonly proposalId: string;
      readonly toolId: string;
      readonly data: unknown;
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
      readonly proposalId?: string;
      readonly toolId?: string;
    };

export type AibertoToolDismissResult =
  | {
      readonly status: 'ok';
      readonly proposalId: string;
      readonly proposalStatus: 'dismissed';
    }
  | {
      readonly status: 'error';
      readonly code: string;
      readonly message: string;
    };

export type AibertoClientNavigateAction = {
  readonly type: 'app.navigate';
  readonly path: string;
};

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

type EnvLike = {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
};

function defaultEnv(): EnvLike {
  try {
    return (import.meta as ImportMeta & { env?: EnvLike }).env ?? {};
  } catch {
    return {};
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toolsBase(env: EnvLike): string | null {
  const base = getHostAuthBaseUrl(env);
  if (base === null || !isHostLibraryEnabled(env)) return null;
  return base === '' ? '' : base;
}

function parseCapabilities(value: unknown): AibertoToolsCapabilitiesResult {
  if (!isRecord(value) || typeof value.status !== 'string') {
    return { status: 'error', code: 'INTERNAL', message: 'Ungültige Capabilities-Antwort.' };
  }
  if (value.status === 'ok' && Array.isArray(value.tools)) {
    return {
      status: 'ok',
      enabled: true,
      note: typeof value.note === 'string' ? value.note : '',
      tools: value.tools.filter(
        (t): t is AibertoToolCapability =>
          isRecord(t) &&
          typeof t.id === 'string' &&
          (t.kind === 'read' || t.kind === 'nav' || t.kind === 'write') &&
          typeof t.labelDe === 'string',
      ),
    };
  }
  if (value.status === 'disabled') {
    return {
      status: 'disabled',
      code: typeof value.code === 'string' ? value.code : 'FLAG_DISABLED',
      message:
        typeof value.message === 'string'
          ? value.message
          : 'Aiberto-Tools sind deaktiviert.',
      enabled: false,
      tools: [],
    };
  }
  return {
    status: 'error',
    code: typeof value.code === 'string' ? value.code : 'INTERNAL',
    message: typeof value.message === 'string' ? value.message : 'Capabilities fehlgeschlagen.',
  };
}

function parseInvoke(value: unknown): AibertoToolInvokeResult {
  if (!isRecord(value) || typeof value.status !== 'string') {
    return { status: 'error', code: 'INTERNAL', message: 'Ungültige Tool-Antwort.' };
  }
  if (value.status === 'ok' && typeof value.toolId === 'string') {
    let clientAction: AibertoClientNavigateAction | undefined;
    if (
      isRecord(value.clientAction) &&
      value.clientAction.type === 'app.navigate' &&
      typeof value.clientAction.path === 'string'
    ) {
      clientAction = { type: 'app.navigate', path: value.clientAction.path };
    }
    return {
      status: 'ok',
      toolId: value.toolId,
      data: value.data,
      ...(clientAction ? { clientAction } : {}),
    };
  }
  if (value.status === 'disabled') {
    return {
      status: 'disabled',
      code: typeof value.code === 'string' ? value.code : 'FLAG_DISABLED',
      message:
        typeof value.message === 'string'
          ? value.message
          : 'Aiberto-Tools sind deaktiviert.',
    };
  }
  return {
    status: 'error',
    code: typeof value.code === 'string' ? value.code : 'INTERNAL',
    message: typeof value.message === 'string' ? value.message : 'Tool-Aufruf fehlgeschlagen.',
    ...(typeof value.toolId === 'string' ? { toolId: value.toolId } : {}),
  };
}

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

function parsePropose(value: unknown): AibertoToolProposeResult {
  if (!isRecord(value) || typeof value.status !== 'string') {
    return { status: 'error', code: 'INTERNAL', message: 'Ungültige Vorschlags-Antwort.' };
  }
  if (value.status === 'proposed' && isRecord(value.proposal)) {
    const p = value.proposal;
    if (
      p.status === 'pending' &&
      typeof p.proposalId === 'string' &&
      typeof p.toolId === 'string' &&
      typeof p.argsHash === 'string' &&
      typeof p.expectedRevision === 'string' &&
      typeof p.nonce === 'string' &&
      typeof p.summaryDe === 'string' &&
      typeof p.expiresAt === 'string' &&
      typeof p.createdAt === 'string'
    ) {
      return {
        status: 'proposed',
        proposal: {
          proposalId: p.proposalId,
          toolId: p.toolId,
          argsHash: p.argsHash,
          expectedRevision: p.expectedRevision,
          nonce: p.nonce,
          summaryDe: p.summaryDe,
          preview: isRecord(p.preview) ? p.preview : {},
          status: 'pending',
          expiresAt: p.expiresAt,
          createdAt: p.createdAt,
        },
      };
    }
  }
  if (value.status === 'disabled') {
    return {
      status: 'disabled',
      code: typeof value.code === 'string' ? value.code : 'FLAG_DISABLED',
      message:
        typeof value.message === 'string'
          ? value.message
          : 'Aiberto-Schreibtools sind deaktiviert.',
    };
  }
  return {
    status: 'error',
    code: typeof value.code === 'string' ? value.code : 'INTERNAL',
    message:
      typeof value.message === 'string' ? value.message : 'Vorschlag fehlgeschlagen.',
    ...(typeof value.toolId === 'string' ? { toolId: value.toolId } : {}),
  };
}

function parseConfirm(value: unknown): AibertoToolConfirmResult {
  if (!isRecord(value) || typeof value.status !== 'string') {
    return { status: 'error', code: 'INTERNAL', message: 'Ungültige Bestätigungs-Antwort.' };
  }
  if (
    value.status === 'ok' &&
    typeof value.proposalId === 'string' &&
    typeof value.toolId === 'string'
  ) {
    return {
      status: 'ok',
      idempotentReplay: value.idempotentReplay === true,
      proposalId: value.proposalId,
      toolId: value.toolId,
      data: value.data,
    };
  }
  if (value.status === 'disabled') {
    return {
      status: 'disabled',
      code: typeof value.code === 'string' ? value.code : 'FLAG_DISABLED',
      message:
        typeof value.message === 'string'
          ? value.message
          : 'Aiberto-Schreibtools sind deaktiviert.',
    };
  }
  return {
    status: 'error',
    code: typeof value.code === 'string' ? value.code : 'INTERNAL',
    message:
      typeof value.message === 'string' ? value.message : 'Bestätigung fehlgeschlagen.',
    ...(typeof value.proposalId === 'string' ? { proposalId: value.proposalId } : {}),
    ...(typeof value.toolId === 'string' ? { toolId: value.toolId } : {}),
  };
}

export async function proposeAibertoWriteTool(
  toolId: string,
  args: Record<string, unknown> = {},
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<AibertoToolProposeResult> {
  const base = toolsBase(env);
  if (base === null) {
    return { status: 'error', code: 'NOT_CONFIGURED', message: 'Host nicht erreichbar.' };
  }
  try {
    const response = await fetchImpl(`${base}/api/v1/ai/aiberto-tools/proposals`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ toolId, args }),
    });
    const json: unknown = await response.json().catch(() => null);
    return parsePropose(json);
  } catch {
    return {
      status: 'error',
      code: 'INTERNAL',
      message: 'Vorschlags-Anfrage fehlgeschlagen.',
      toolId,
    };
  }
}

export async function confirmAibertoWriteProposal(
  input: {
    readonly proposalId: string;
    readonly nonce: string;
    readonly argsHash: string;
    readonly expectedRevision: string;
    readonly idempotencyKey?: string;
  },
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<AibertoToolConfirmResult> {
  const base = toolsBase(env);
  if (base === null) {
    return { status: 'error', code: 'NOT_CONFIGURED', message: 'Host nicht erreichbar.' };
  }
  try {
    const response = await fetchImpl(
      `${base}/api/v1/ai/aiberto-tools/proposals/${encodeURIComponent(input.proposalId)}/confirm`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nonce: input.nonce,
          argsHash: input.argsHash,
          expectedRevision: input.expectedRevision,
          ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        }),
      },
    );
    const json: unknown = await response.json().catch(() => null);
    return parseConfirm(json);
  } catch {
    return {
      status: 'error',
      code: 'INTERNAL',
      message: 'Bestätigungs-Anfrage fehlgeschlagen.',
      proposalId: input.proposalId,
    };
  }
}

export async function dismissAibertoWriteProposal(
  proposalId: string,
  env: EnvLike = defaultEnv(),
  fetchImpl: typeof fetch = fetch,
): Promise<AibertoToolDismissResult> {
  const base = toolsBase(env);
  if (base === null) {
    return { status: 'error', code: 'NOT_CONFIGURED', message: 'Host nicht erreichbar.' };
  }
  try {
    const response = await fetchImpl(
      `${base}/api/v1/ai/aiberto-tools/proposals/${encodeURIComponent(proposalId)}/dismiss`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
    );
    const json: unknown = await response.json().catch(() => null);
    if (isRecord(json) && json.status === 'ok' && typeof json.proposalId === 'string') {
      return {
        status: 'ok',
        proposalId: json.proposalId,
        proposalStatus: 'dismissed',
      };
    }
    return {
      status: 'error',
      code: isRecord(json) && typeof json.code === 'string' ? json.code : 'INTERNAL',
      message:
        isRecord(json) && typeof json.message === 'string'
          ? json.message
          : 'Verwerfen fehlgeschlagen.',
    };
  } catch {
    return {
      status: 'error',
      code: 'INTERNAL',
      message: 'Verwerfen-Anfrage fehlgeschlagen.',
    };
  }
}
