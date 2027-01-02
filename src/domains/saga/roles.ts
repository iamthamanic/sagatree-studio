/**
 * roles — canonical per-saga role contract (GRP-01 / #1606).
 * Location: src/domains/saga/roles.ts
 *
 * Pure domain: zero React/Node/HTTP imports. Roles are strictly per-saga
 * (`project_members.role`); there are no global admin/player roles.
 */

export const SAGA_ROLES = ['gm', 'co_gm', 'player', 'spectator'] as const;

export type SagaRole = (typeof SAGA_ROLES)[number];

export const SAGA_GM_ROLES = ['gm', 'co_gm'] as const;

export type SagaGmRole = (typeof SAGA_GM_ROLES)[number];

export const SAGA_INVITE_ROLES = ['player', 'spectator'] as const;

export type SagaInviteRole = (typeof SAGA_INVITE_ROLES)[number];

export function isSagaRole(value: unknown): value is SagaRole {
  return typeof value === 'string' && (SAGA_ROLES as readonly string[]).includes(value);
}

export function isSagaGmRole(role: SagaRole | null | undefined): role is SagaGmRole {
  return role === 'gm' || role === 'co_gm';
}

export function isSagaInviteRole(value: unknown): value is SagaInviteRole {
  return typeof value === 'string' && (SAGA_INVITE_ROLES as readonly string[]).includes(value);
}

/**
 * Temporary backward-compatibility normalizer for legacy role payloads.
 * Maps gamemaster → gm, co-gm/cogm → co_gm, viewer/observer → spectator;
 * returns null for none, empty strings, or unknown values (fail-closed).
 */
export function normalizeSagaRole(raw: unknown): SagaRole | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  switch (value) {
    case 'gm':
    case 'gamemaster':
      return 'gm';
    case 'co_gm':
    case 'co-gm':
    case 'cogm':
      return 'co_gm';
    case 'player':
      return 'player';
    case 'spectator':
    case 'viewer':
    case 'observer':
      return 'spectator';
    default:
      return null;
  }
}

export function normalizeSagaRoleOrFallback(
  raw: unknown,
  fallback: SagaRole = 'spectator',
): SagaRole {
  return normalizeSagaRole(raw) ?? fallback;
}

/**
 * Invites may only grant player or spectator. GM and Co-GM roles are rejected (null).
 */
export function parseSagaInviteRole(raw: unknown): SagaInviteRole | null {
  const normalized = normalizeSagaRole(raw);
  if (normalized === 'player' || normalized === 'spectator') {
    return normalized;
  }
  return null;
}
