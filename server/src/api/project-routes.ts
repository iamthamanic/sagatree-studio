/**
 * Project / saga product HTTP — FE-HOST-04 dual-path over projectInfra ports
 * + FE-HOST-12 project create/update/delete (#1117).
 * Location: server/src/api/project-routes.ts
 *
 * Actor from cookie session / solo AUTH_NOT_CONFIGURED loopback only.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Actor, IdentityPorts } from '../modules/identity/index.ts';
import type { ProjectInfraPorts } from '../application/project-infra/index.ts';
import type { ProjectPorts, ProvisionedProject } from '../modules/project/index.ts';
import type { WorldPorts } from '../modules/world/index.ts';
import type { LookProfilePorts } from '../modules/look/index.ts';
import type { OpsPorts } from '../modules/ops/index.ts';
import type { PermissionsPorts } from '../modules/permissions/index.ts';
import { isSagaRole, type SagaRole } from '../modules/permissions/saga-roles.ts';
import { AUTH_RATE_WINDOW_MS, createAuthRateLimitStore, type AuthRateLimitStore } from '../auth/index.ts';
import { authDenyStatus } from './errors.ts';
import { readBoundedRequestText, resolveClientIpFromHeaders } from '../http/request-security.ts';

const MAX_PROJECT_BODY_BYTES = 512 * 1024;
export const PROJECT_JOIN_RATE_LIMIT_PER_ACTOR = 10;
export const PROJECT_JOIN_RATE_LIMIT_PER_IP = 20;
export const PROJECT_JOIN_RATE_WINDOW_MS = AUTH_RATE_WINDOW_MS;

export type ProjectHttpDeps = {
  readonly identity: IdentityPorts;
  readonly hostMode?: 'solo' | 'remote';
  readonly projectInfra?: ProjectInfraPorts | null;
  /** FE-HOST-12 write ports. */
  readonly project?: ProjectPorts | null;
  readonly world?: WorldPorts | null;
  readonly look?: LookProfilePorts | null;
  readonly ops?: OpsPorts | null;
  readonly permissions?: PermissionsPorts | null;
  /** Persistent SQLite rate-limit store for POST /api/v1/projects/join (#1546). */
  readonly rateLimitStore?: AuthRateLimitStore | null;
};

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

function collectActorIds(actor: Actor): string[] {
  const ids = [actor.actorId];
  if (actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)) {
    for (const id of actor.linkedSoloActorIds) {
      if (typeof id === 'string' && id.trim().length > 0 && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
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

async function resolveProjectActor(
  deps: ProjectHttpDeps,
  headers: Headers,
  allowSameOriginRead: boolean,
  body?: unknown,
): Promise<{ ok: true; actor: Actor } | { ok: false; status: number; error: string }> {
  const remote = await deps.identity.resolveRemoteSession(headers, {
    allowSameOriginRead,
    body,
  });
  if (remote.ok) return { ok: true, actor: remote.actor };
  if (
    deps.hostMode === 'solo' &&
    remote.code === 'AUTH_NOT_CONFIGURED' &&
    soloLoopbackAllowed(headers)
  ) {
    return { ok: true, actor: deps.identity.resolveSoloActor() };
  }
  return { ok: false, status: authDenyStatus(remote.code), error: remote.code };
}

async function readJsonSafe(c: {
  req: { header: (name: string) => string | undefined; raw: Request };
}): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 | 422 }> {
  const read = await readBoundedRequestText(c.req, MAX_PROJECT_BODY_BYTES);
  if (!read.ok) {
    return { ok: false, status: read.status === 413 ? 413 : 400 };
  }
  try {
    if (!read.text || read.text.trim().length === 0) return { ok: true, body: {} };
    return { ok: true, body: JSON.parse(read.text) as unknown };
  } catch {
    return { ok: false, status: 422 };
  }
}

function infraStatus(error: string): number {
  if (error === 'LAST_GM_REQUIRED') return 409;
  if (
    error === '22023' || error.startsWith('22023:') || error === 'INVALID_PAYLOAD' || error === 'INVALID_CODE' ||
    error === 'RULESET_MISMATCH' || error.startsWith('RULESET_MISMATCH:') ||
    error === 'INVALID_RULESET_KEY' || error.startsWith('INVALID_RULESET_KEY:') ||
    error === 'UNKNOWN_RULESET' || error.startsWith('UNKNOWN_RULESET:')
  ) return 422;
  if (
    error === 'UNAUTHENTICATED' || error === 'FORBIDDEN' || error === '42501' || error.startsWith('42501') ||
    error === 'not-authorized' || /forbidden|not[_-]?authorized/i.test(error)
  ) return 403;
  if (error === 'P0002' || error.startsWith('P0002') || error === 'not-found' || /not[_-]?found/i.test(error)) return 404;
  if (error === 'store-unavailable' || error === 'DATABASE_BUSY' || error === 'auenwelt-canvas-missing') return 503;
  return 400;
}

function asRecord(body: unknown): Record<string, unknown> {
  if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  return {};
}

function optionalString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : null;
}

const CreateProjectSessionBodySchema = z.object({
  name: z.string().nullish(),
  notes: z.string().nullish(),
  rulesetKey: z.string().nullish(),
  ruleset_key: z.string().nullish(),
});
type CreateProjectSessionBody = z.infer<typeof CreateProjectSessionBodySchema>;

const AssignProjectMemberRoleBodySchema = z.object({
  userId: z.string().trim().min(1),
  role: z.enum(['gm', 'co_gm', 'player', 'spectator']),
  demoteActorToRole: z.enum(['co_gm', 'player', 'spectator']).nullish(),
});

function formatStructuredError(error: string): { readonly error: string; readonly message?: string } {
  for (const code of ['RULESET_MISMATCH', 'INVALID_RULESET_KEY', 'UNKNOWN_RULESET'] as const) {
    if (error === code) return { error: code };
    if (error.startsWith(`${code}:`)) {
      return { error: code, message: error.slice(code.length + 1) };
    }
  }
  return { error };
}

function projectHttpDto(row: ProvisionedProject) {
  return {
    id: row.id,
    publicId: row.publicId,
    code: row.code,
    name: row.title,
    description: row.description,
    worldId: row.worldId,
    worldProfileId: row.worldId,
    defaultLookProfileId: row.defaultLookProfileId,
    allowPlayerCharacterLookOverride: row.allowPlayerCharacterLookOverride,
    gmUserId: row.gmUserId,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    sagaId: row.sagaId || null,
    sagaVersionId: row.sagaVersionId || null,
  };
}

async function assertOwnedLook(
  look: LookProfilePorts | null | undefined,
  actor: Actor,
  lookProfileId: string | null | undefined,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (lookProfileId === null || lookProfileId === undefined) return { ok: true };
  const id = typeof lookProfileId === 'string' ? lookProfileId.trim() : '';
  if (!id) return { ok: true };
  if (!look) return { ok: false, status: 503, error: 'store-unavailable' };
  const loaded = look.getProfileById(actor, id);
  if (!loaded.ok) return { ok: false, status: infraStatus(loaded.error), error: loaded.error };
  if (!loaded.value) return { ok: false, status: 403, error: '42501' };
  // Binding invariant: only active Look profiles may be set as project default.
  if (loaded.value.status !== 'active') {
    return { ok: false, status: 403, error: '42501' };
  }
  return { ok: true };
}

/**
 * Mount projectInfra product routes for browser cutover.
 */
export function mountProjectHttpRoutes(app: Hono, deps: ProjectHttpDeps): void {
  const infra = deps.projectInfra;
  const project = deps.project;

  if (project) {
    app.post('/api/v1/projects', async (c) => {
      const parsed = await readJsonSafe(c);
      if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
      const body = asRecord(parsed.body);
      const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }
      const nameRaw =
        typeof body.name === 'string'
          ? body.name
          : typeof body.title === 'string'
            ? body.title
            : '';
      const name = nameRaw.trim();
      if (!name) return c.json({ error: '22023' }, 422);
      const description =
        typeof body.description === 'string'
          ? body.description.trim() || null
          : null;
      let worldId =
        typeof body.worldProfileId === 'string'
          ? body.worldProfileId.trim()
          : typeof body.world_profile_id === 'string'
            ? body.world_profile_id.trim()
            : typeof body.worldId === 'string'
              ? body.worldId.trim()
              : typeof body.world_id === 'string'
                ? body.world_id.trim()
                : '';

      if (worldId) {
        if (!deps.world?.read.getWorld) {
          return c.json({ error: 'store-unavailable' }, 503);
        }
        const worldRead = deps.world.read.getWorld(actorResult.actor, worldId);
        if (!worldRead.ok) {
          return c.json(
            { error: worldRead.error },
            worldRead.error === 'world-not-found' || worldRead.error === 'P0002' ? 404 : 403,
          );
        }
      } else {
        if (!deps.world?.createOwnedWorld) {
          return c.json({ error: 'store-unavailable' }, 503);
        }
        const createdWorld = deps.world.createOwnedWorld(actorResult.actor, name);
        if (!createdWorld.ok) {
          return c.json({ error: createdWorld.error }, infraStatus(createdWorld.error));
        }
        worldId = createdWorld.value.id;
      }

      const gmAssignment =
        body.gmAssignment === 'other' || body.gm_assignment === 'other'
          ? 'other'
          : 'self';
      const gmUserId =
        typeof body.gmUserId === 'string'
          ? body.gmUserId.trim() || null
          : typeof body.gm_user_id === 'string'
            ? body.gm_user_id.trim() || null
            : null;
      const creatorRoleRaw =
        body.creatorRole === 'spectator' || body.creator_role === 'spectator'
          ? 'spectator'
          : 'player';
      const actorIds = collectActorIds(actorResult.actor);
      const isHostOwner = deps.ops?.isHostOwnerActor(actorIds) ?? false;

      const created = project.createBlank(actorResult.actor, {
        worldId,
        title: name,
        description,
        gmAssignment,
        gmUserId,
        creatorRole: creatorRoleRaw,
        isHostOwner,
      });
      if (!created.ok) return c.json({ error: created.error }, infraStatus(created.error));
      return c.json({ project: projectHttpDto(created.value) }, 201);
    });

    app.patch('/api/v1/projects/:projectId', async (c) => {
      const parsed = await readJsonSafe(c);
      if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
      const body = asRecord(parsed.body);
      const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }

      const lookRaw =
        'defaultLookProfileId' in body
          ? body.defaultLookProfileId
          : 'default_look_profile_id' in body
            ? body.default_look_profile_id
            : undefined;
      if (lookRaw !== undefined && lookRaw !== null && typeof lookRaw !== 'string') {
        return c.json({ error: '22023' }, 422);
      }
      const lookCheck = await assertOwnedLook(
        deps.look,
        actorResult.actor,
        typeof lookRaw === 'string' || lookRaw === null ? lookRaw : undefined,
      );
      if (!lookCheck.ok) {
        return c.json({ error: lookCheck.error }, lookCheck.status);
      }

      let worldId: string | undefined;
      if (
        'worldProfileId' in body ||
        'world_profile_id' in body ||
        'worldId' in body ||
        'world_id' in body
      ) {
        const raw =
          typeof body.worldProfileId === 'string'
            ? body.worldProfileId
            : typeof body.world_profile_id === 'string'
              ? body.world_profile_id
              : typeof body.worldId === 'string'
                ? body.worldId
                : typeof body.world_id === 'string'
                  ? body.world_id
                  : null;
        if (raw === null || typeof raw !== 'string' || !raw.trim()) {
          return c.json({ error: '22023' }, 422);
        }
        worldId = raw.trim();
        if (!deps.world?.read.getWorld) {
          return c.json({ error: 'store-unavailable' }, 503);
        }
        const worldRead = deps.world.read.getWorld(actorResult.actor, worldId);
        if (!worldRead.ok) {
          return c.json(
            { error: worldRead.error },
            worldRead.error === 'world-not-found' || worldRead.error === 'P0002' ? 404 : 403,
          );
        }
      }

      const title =
        typeof body.name === 'string'
          ? body.name
          : typeof body.title === 'string'
            ? body.title
            : undefined;
      const description =
        'description' in body
          ? typeof body.description === 'string'
            ? body.description
            : body.description === null
              ? null
              : undefined
          : undefined;
      const status = typeof body.status === 'string' ? body.status : undefined;
      const allowOverride =
        typeof body.allowPlayerCharacterLookOverride === 'boolean'
          ? body.allowPlayerCharacterLookOverride
          : typeof body.allow_player_character_look_override === 'boolean'
            ? body.allow_player_character_look_override
            : undefined;

      const updated = project.updateOwned(actorResult.actor, c.req.param('projectId'), {
        title,
        description,
        status,
        worldId,
        defaultLookProfileId:
          lookRaw === undefined
            ? undefined
            : lookRaw === null
              ? null
              : String(lookRaw).trim() || null,
        allowPlayerCharacterLookOverride: allowOverride,
      });
      if (!updated.ok) return c.json({ error: updated.error }, infraStatus(updated.error));
      return c.json({ project: projectHttpDto(updated.value) }, 200);
    });

    app.delete('/api/v1/projects/:projectId', async (c) => {
      const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }
      const archived = project.archiveOwned(actorResult.actor, c.req.param('projectId'));
      if (!archived.ok) return c.json({ error: archived.error }, infraStatus(archived.error));
      return c.json({ ok: true, id: archived.value.id }, 200);
    });

    /** Active membership roster for controller/spawn dialogs (CUT-02 FE dual-path). */
    app.get('/api/v1/projects/:projectId/members', async (c) => {
      const actorResult = await resolveProjectActor(deps, c.req.raw.headers, true);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }
      const projectId = c.req.param('projectId');
      const loaded = project.getProject(projectId);
      if (!loaded.ok) {
        return c.json({ error: loaded.error }, infraStatus(loaded.error));
      }
      const actorIds = collectActorIds(actorResult.actor);
      const isHostOwner = deps.ops?.isHostOwnerActor(actorIds) ?? false;
      if (
        !isHostOwner &&
        !project.isActiveMember(projectId, actorIds) &&
        !project.isProjectGm(projectId, actorIds)
      ) {
        return c.json({ error: '42501' }, 403);
      }
      const members = project.listActiveMembers(projectId).map((row) => ({
        id: row.memberId,
        projectId,
        userId: row.userId,
        characterId: row.characterId,
        role: isSagaRole(row.role) ? row.role : ('spectator' as SagaRole),
        status: row.status === 'active' ? 'active' : 'inactive',
        joinedAt: row.joinedAt,
        grantedBy: row.grantedBy,
      }));
      return c.json({ members }, 200);
    });

    app.post('/api/v1/projects/:projectId/roles', async (c) => {
      const parsed = await readJsonSafe(c);
      if (!parsed.ok) {
        return c.json(
          { error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' },
          parsed.status,
        );
      }
      const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
      if (!actorResult.ok) {
        return c.json({ error: actorResult.error }, actorResult.status);
      }
      const validated = AssignProjectMemberRoleBodySchema.safeParse(parsed.body);
      if (!validated.success) {
        return c.json({ error: '22023' }, 422);
      }
      const projectId = c.req.param('projectId');
      const actorIds = collectActorIds(actorResult.actor);
      const isHostOwner = deps.ops?.isHostOwnerActor(actorIds) ?? false;
      const result = project.assignMemberRole({
        projectId,
        actorIds,
        isHostOwner,
        targetUserId: validated.data.userId,
        nextRole: validated.data.role,
        demoteActorToRole: validated.data.demoteActorToRole ?? null,
      });
      if (!result.ok) {
        return c.json({ error: result.error }, infraStatus(result.error));
      }
      for (const demotedMemberId of result.value.demotedMemberIds) {
        deps.permissions?.sagaGovernance?.syncMemberRoleDemotion(projectId, demotedMemberId);
      }
      return c.json(
        {
          memberId: result.value.memberId,
          userId: result.value.userId,
          role: result.value.role,
          previousRole: result.value.previousRole,
        },
        200,
      );
    });
  }

  if (!infra) return;

  const joinRateLimitStore = deps.rateLimitStore ?? createAuthRateLimitStore();

  app.post('/api/v1/projects/ensure-starter', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.ensureNativeStarterProject(
      actorResult.actor,
      optionalString(body.slug),
    );
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(result.value, 200);
  });

  /** Terra Cona product default — idempotent owner-scoped provision. */
  app.post('/api/v1/projects/provision-auenwelt', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.provisionAuenweltTestSaga(actorResult.actor, {
      dryRun: body.dryRun === true,
    });
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    const created = result.value.created === true;
    return c.json(result.value, created ? 201 : 200);
  });

  app.post('/api/v1/projects/join', async (c) => {
    const nowMs = Date.now();
    const envIncoming = (
      c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined
    )?.incoming;
    const clientIp = resolveClientIpFromHeaders(
      c.req.raw.headers,
      envIncoming?.socket?.remoteAddress ?? null,
    );
    let ipLimit;
    try {
      ipLimit = joinRateLimitStore.checkAndConsumeBucket(
        'project-join-ip',
        clientIp,
        PROJECT_JOIN_RATE_LIMIT_PER_IP,
        PROJECT_JOIN_RATE_WINDOW_MS,
        nowMs,
      );
    } catch {
      return c.json({ error: 'THROTTLE_UNAVAILABLE' }, 503);
    }
    if (!ipLimit.allowed) {
      return c.json({ error: 'RATE_LIMITED' }, 429, {
        'Retry-After': String(ipLimit.retryAfterSec),
      });
    }
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    let actorLimit;
    try {
      actorLimit = joinRateLimitStore.checkAndConsumeBucket(
        'project-join-actor',
        actorResult.actor.actorId,
        PROJECT_JOIN_RATE_LIMIT_PER_ACTOR,
        PROJECT_JOIN_RATE_WINDOW_MS,
        nowMs,
      );
    } catch {
      return c.json({ error: 'THROTTLE_UNAVAILABLE' }, 503);
    }
    if (!actorLimit.allowed) {
      return c.json({ error: 'RATE_LIMITED' }, 429, {
        'Retry-After': String(actorLimit.retryAfterSec),
      });
    }
    if (typeof body.code !== 'string' || !body.code.trim()) {
      return c.json({ error: '22023' }, 422);
    }
    const characterRaw = body.characterId;
    if (
      characterRaw !== undefined &&
      characterRaw !== null &&
      typeof characterRaw !== 'string'
    ) {
      return c.json({ error: '22023' }, 422);
    }
    const result = infra.joinProjectByCode(
      actorResult.actor,
      body.code,
      typeof characterRaw === 'string' ? characterRaw : null,
    );
    if (!result.ok) {
      return c.json(
        { error: result.error, detail: result.detail ?? null },
        infraStatus(result.error),
      );
    }
    return c.json(
      {
        ...result.value,
        userId: actorResult.actor.actorId,
      },
      200,
    );
  });

  app.post('/api/v1/projects/:projectId/sessions', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const parsedBody = CreateProjectSessionBodySchema.safeParse(parsed.body);
    if (!parsedBody.success) {
      return c.json({ error: 'INVALID_PAYLOAD' }, 422);
    }
    const data: CreateProjectSessionBody = parsedBody.data;
    const rulesetKey = data.rulesetKey ?? data.ruleset_key ?? null;
    const result = infra.createProjectSession(
      actorResult.actor,
      c.req.param('projectId'),
      optionalString(data.name),
      optionalString(data.notes),
      rulesetKey,
    );
    if (!result.ok) {
      return c.json(formatStructuredError(result.error), infraStatus(result.error));
    }
    return c.json({ session: result.value }, 201);
  });

  app.post('/api/v1/projects/:projectId/leave', async (c) => {
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.leaveProjectMembership(actorResult.actor, c.req.param('projectId'));
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json({ ok: true }, 200);
  });

  app.post('/api/v1/projects/:projectId/my-character', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const characterRaw = body.characterId;
    if (
      characterRaw !== undefined &&
      characterRaw !== null &&
      typeof characterRaw !== 'string'
    ) {
      return c.json({ error: '22023' }, 422);
    }
    const result = infra.setMyProjectCharacter(
      actorResult.actor,
      c.req.param('projectId'),
      typeof characterRaw === 'string' ? characterRaw : null,
    );
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(
      {
        ...result.value,
        userId: actorResult.actor.actorId,
      },
      200,
    );
  });

  app.get('/api/v1/sagas/:publicId/overview', async (c) => {
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.getSagaOverview(actorResult.actor, c.req.param('publicId'));
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(result.value, 200);
  });

  app.get('/api/v1/sagas/:publicId/permissions', async (c) => {
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.getMySagaPermissions(actorResult.actor, c.req.param('publicId'));
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(result.value, 200);
  });

  app.get('/api/v1/sagas/:publicId/lore-timeline', async (c) => {
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.getSagaLoreTimeline(actorResult.actor, c.req.param('publicId'));
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(result.value, 200);
  });

  app.get('/api/v1/sagas/:publicId/bindings', async (c) => {
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const assetKind = c.req.query('assetKind');
    const result = infra.listSagaBindings(
      actorResult.actor,
      c.req.param('publicId'),
      assetKind?.trim() || null,
    );
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json({ bindings: result.value }, 200);
  });

  app.get('/api/v1/sagas/:publicId/members', async (c) => {
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, true);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    const result = infra.listSagaMemberPermissionState(
      actorResult.actor,
      c.req.param('publicId'),
    );
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json({ members: result.value }, 200);
  });

  app.post('/api/v1/projects/:projectId/bindings/:bindingId/reveal', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (typeof body.reveal !== 'string') return c.json({ error: '22023' }, 422);
    const result = infra.setSagaBindingReveal(
      actorResult.actor,
      c.req.param('projectId'),
      c.req.param('bindingId'),
      body.reveal,
    );
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(result.value, 200);
  });

  app.post('/api/v1/projects/:projectId/members/:memberId/bundle', async (c) => {
    const parsed = await readJsonSafe(c);
    if (!parsed.ok) return c.json({ error: parsed.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PAYLOAD' }, parsed.status);
    const body = asRecord(parsed.body);
    const actorResult = await resolveProjectActor(deps, c.req.raw.headers, false, parsed.body);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (typeof body.bundleId !== 'string') return c.json({ error: '22023' }, 422);
    const result = infra.setSagaMemberBundle(
      actorResult.actor,
      c.req.param('projectId'),
      c.req.param('memberId'),
      body.bundleId,
    );
    if (!result.ok) return c.json({ error: result.error }, infraStatus(result.error));
    return c.json(result.value, 200);
  });
}
