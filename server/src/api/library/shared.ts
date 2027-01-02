/**
 * Shared auth/identity/status helpers for library HTTP route groups.
 * Location: server/src/api/library/shared.ts
 */
import type { Actor, IdentityPorts } from '../../modules/identity/index.ts';
import type { CharacterPorts } from '../../modules/character/index.ts';
import type { WorldPorts } from '../../modules/world/index.ts';
import type { NpcCreaturePorts } from '../../modules/npc-creature/index.ts';
import type { LookProfilePorts } from '../../modules/look/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { ProjectPorts } from '../../modules/project/index.ts';
import type { OpsPorts } from '../../modules/ops/index.ts';
import type { AssetPorts } from '../../assets/index.ts';
import { authDenyStatus } from '../errors.ts';

export type LibraryHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly character?: CharacterPorts | null;
  readonly world?: WorldPorts | null;
  readonly npcCreature?: NpcCreaturePorts | null;
  readonly look?: LookProfilePorts | null;
  readonly inventory?: InventoryPorts | null;
  readonly project?: ProjectPorts | null;
  readonly ops?: OpsPorts | null;
  /** FE-HOST-06 — used to verify portrait display URLs before character save. */
  readonly assets?: AssetPorts | null;
  /** CUT-09 — session count projection (keeps play_sessions SQL in session module). */
  readonly sessionLookup?: {
    readonly countSessionsForProject: (projectId: string) => number;
  } | null;
};

export function npcControllerErrorStatus(error: string): 400 | 401 | 403 | 404 | 422 {
  if (error === 'P0001:not authenticated' || error === 'missing-actor') return 401;
  if (
    error === 'P0001:only gm may assign controller' ||
    error === 'P0001:only gm may spawn' ||
    error === 'P0001:only gm may update runtime' ||
    error === 'P0001:only gm may remove' ||
    error === 'P0001:only gm may clear temp controllers' ||
    error === 'P0001:actor is not an active project member' ||
    error === 'P0001:definition not readable' ||
    error === 'not-authorized'
  ) {
    return 403;
  }
  if (error === 'not-found' || error === 'P0001:instance not found' || error === 'P0001:session not found') {
    return 404;
  }
  if (
    error === 'P0001:missing project' ||
    error === 'P0001:invalid definition id' ||
    error === 'P0001:invalid controller id' ||
    error === 'P0001:controller is not an active project member' ||
    error === 'P0001:definition is not a full character sheet' ||
    error === 'P0001:invalid instance kind' ||
    error === 'P0001:invalid display name' ||
    error === 'P0001:invalid sequence number' ||
    error === 'P0001:invalid snapshot' ||
    error === 'P0001:invalid runtime' ||
    error === 'P0001:persistent instances must not bind a session' ||
    error === 'P0001:session does not belong to project' ||
    error === 'P0001:temporary controller is not an active project member' ||
    error === 'P0001:invalid temporary controller'
  ) {
    return 422;
  }
  return 400;
}

function normalizeHostname(hostname: string): string {
  const raw = hostname.trim().toLowerCase();
  if (raw.startsWith('[') && raw.endsWith(']')) return raw.slice(1, -1);
  return raw;
}

function isLoopbackHost(hostname: string | null): boolean {
  if (!hostname) return false;
  const host = normalizeHostname(hostname);
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function requestHostName(headers: Headers): string | null {
  const host = headers.get('host');
  if (!host) return null;
  try {
    return normalizeHostname(new URL(`http://${host}`).hostname);
  } catch {
    return null;
  }
}

function soloLoopbackAllowed(headers: Headers): boolean {
  if (!isLoopbackHost(requestHostName(headers))) return false;
  const origin = headers.get('origin');
  if (!origin) return true;
  try {
    return isLoopbackHost(normalizeHostname(new URL(origin).hostname));
  } catch {
    return false;
  }
}

/** Remote actors may own personal rows under linked solo ids (MIG-015). */
export function libraryActorIds(actor: Actor): readonly string[] {
  const ids = [actor.actorId];
  if (
    actor.kind === 'remote-account' &&
    Array.isArray(actor.linkedSoloActorIds)
  ) {
    for (const id of actor.linkedSoloActorIds) {
      if (typeof id === 'string' && id.length > 0 && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

export async function resolveLibraryActor(
  deps: LibraryHttpDeps,
  headers: Headers,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead: true,
  });
  if (remote.ok) return { ok: true, actor: remote.actor };
  // Match AI routes: solo loopback only when auth is not configured — never
  // mint a solo actor for plain UNAUTHENTICATED remote sessions.
  if (
    deps.hostMode === 'solo' &&
    remote.code === 'AUTH_NOT_CONFIGURED' &&
    soloLoopbackAllowed(headers)
  ) {
    return { ok: true, actor: deps.identity.resolveSoloActor() };
  }
  return { ok: false, status: authDenyStatus(remote.code), error: remote.code };
}
