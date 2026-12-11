/**
 * remote-access — optional Cloud/ChatGPT MCP remote foundations (default OFF).
 * Location: server/src/application/aiberto-mcp/remote-access.ts
 *
 * Local-first: SagaTree data and domain services stay on the host. Cloud access
 * is an opt-in relay/tunnel + OAuth gate — never an open publish of /mcp.
 */
export type AibertoMcpRemoteAccessConfig = {
  /** Master switch — must be explicit; default false. */
  readonly enabled: boolean;
  /** Public relay/tunnel base URL (e.g. https://mcp.example.com) — never raw LAN IP. */
  readonly publicBaseUrl: string | null;
  /** OAuth authorization endpoint for ChatGPT / remote clients. */
  readonly oauthAuthorizeUrl: string | null;
  /** OAuth token endpoint. */
  readonly oauthTokenUrl: string | null;
  /** Expected OAuth audience / resource. */
  readonly oauthAudience: string | null;
  /** Human-readable reason when disabled or incomplete. */
  readonly statusMessage: string;
  /** Product UI must not claim ChatGPT supported unless ready. */
  readonly productClaimSupported: boolean;
};

const FALSEY = new Set(['0', 'false', 'off', 'no', '']);

export function resolveAibertoMcpRemoteAccess(env: {
  readonly get?: (key: string) => string | undefined;
  readonly [key: string]: string | undefined | ((key: string) => string | undefined);
}): AibertoMcpRemoteAccessConfig {
  const read = (key: string): string | undefined => {
    if (typeof env.get === 'function') return env.get(key) ?? undefined;
    const v = env[key];
    return typeof v === 'string' ? v : undefined;
  };

  const rawEnabled = (read('SAGATREE_MCP_CLOUD_REMOTE') ?? '').trim().toLowerCase();
  const enabled = rawEnabled.length > 0 && !FALSEY.has(rawEnabled);
  const publicBaseUrl = (read('SAGATREE_MCP_REMOTE_PUBLIC_URL') ?? '').trim() || null;
  const oauthAuthorizeUrl = (read('SAGATREE_MCP_REMOTE_OAUTH_AUTHORIZE_URL') ?? '').trim() || null;
  const oauthTokenUrl = (read('SAGATREE_MCP_REMOTE_OAUTH_TOKEN_URL') ?? '').trim() || null;
  const oauthAudience = (read('SAGATREE_MCP_REMOTE_OAUTH_AUDIENCE') ?? '').trim() || null;

  if (!enabled) {
    return {
      enabled: false,
      publicBaseUrl: null,
      oauthAuthorizeUrl: null,
      oauthTokenUrl: null,
      oauthAudience: null,
      statusMessage:
        'Cloud-MCP ist standardmäßig deaktiviert. Lokaler Loopback-/stdio-Zugang bleibt verfügbar.',
      productClaimSupported: false,
    };
  }

  const incomplete =
    !publicBaseUrl || !oauthAuthorizeUrl || !oauthTokenUrl || !oauthAudience;
  if (incomplete) {
    return {
      enabled: true,
      publicBaseUrl,
      oauthAuthorizeUrl,
      oauthTokenUrl,
      oauthAudience,
      statusMessage:
        'Cloud-MCP Flag gesetzt, aber Public-URL/OAuth unvollständig — Remote bleibt gesperrt.',
      productClaimSupported: false,
    };
  }

  return {
    enabled: true,
    publicBaseUrl,
    oauthAuthorizeUrl,
    oauthTokenUrl,
    oauthAudience,
    statusMessage:
      'Cloud-MCP konfiguriert (OAuth + public relay). Host-Daten bleiben lokal; Relay nur mit gültigem Token.',
    // Still false until a real remote client round-trip is proven in this environment.
    productClaimSupported: false,
  };
}

/**
 * Gate for non-loopback MCP HTTP. Local-first default denies; cloud remote may
 * allow only when fully configured AND bearer validates as a remote-capable connection.
 */
export function allowNonLoopbackMcpHttp(remote: AibertoMcpRemoteAccessConfig): boolean {
  return (
    remote.enabled &&
    remote.publicBaseUrl != null &&
    remote.oauthAuthorizeUrl != null &&
    remote.oauthTokenUrl != null &&
    remote.oauthAudience != null
  );
}
