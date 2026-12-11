/**
 * aiberto-tools — Host Read/Nav/Write tool registry + dispatcher (AIB-06 + writes).
 * Location: server/src/application/aiberto-tools/index.ts
 *
 * Reuses existing ports (character owned, inventory, world, project, session, rulebook).
 * Writes are owner/GM-scoped via ports — never client-elevated identity.
 * Flag AIBERTO_TOOLS_READ_ENABLED default on (gates the whole catalog).
 */
import type { Actor } from '../../modules/identity/index.ts';
import {
  actorIdsForGovernance,
  type PolicyDecision,
} from '../../modules/permissions/index.ts';
import type {
  CharacterPorts,
  CharacterSheetRecord,
} from '../../modules/character/index.ts';
import type { InventoryPorts } from '../../modules/inventory/index.ts';
import type { LookProfilePorts } from '../../modules/look/index.ts';
import type { NpcCreaturePorts } from '../../modules/npc-creature/index.ts';
import type { ProjectPorts } from '../../modules/project/index.ts';
import type { WorldPorts } from '../../modules/world/index.ts';
import type { SessionPorts } from '../../modules/session/index.ts';
import type { LorekeeperPorts } from '../../modules/lorekeeper/index.ts';
import {
  consumeAibertoAskRateLimit,
  createAibertoRateLimitStore,
  loadRulebookHostApi,
  type AibertoRateLimitStore,
  type RulebookHostApi,
} from '../../modules/ai/index.ts';
import {
  getAibertoToolDef,
  isAibertoToolId,
  listAibertoToolCapabilities,
  type AibertoToolId,
} from './registry.ts';
import {
  createMemoryAibertoIdempotencyStore,
  hashAibertoToolPayload,
  readIdempotencyKey,
  type AibertoIdempotencyStore,
} from './idempotency.ts';
import { validateAibertoToolArgs } from './schemas.ts';
import {
  resolveNavigateAllowlist,
  type AibertoClientNavigateAction,
} from './navigate-allowlist.ts';

export {
  AIBERTO_TOOL_IDS,
  AIBERTO_TOOL_REGISTRY,
  getAibertoToolDef,
  isAibertoToolId,
  listAibertoToolCapabilities,
  type AibertoToolDef,
  type AibertoToolId,
} from './registry.ts';
export {
  resolveNavigateAllowlist,
  type AibertoClientNavigateAction,
} from './navigate-allowlist.ts';
export {
  createMemoryAibertoIdempotencyStore,
  hashAibertoToolPayload,
  type AibertoIdempotencyStore,
} from './idempotency.ts';
export { createSqliteAibertoIdempotencyStore } from './sqlite-idempotency.ts';

export const AIBERTO_TOOLS_MAX_ARGS_BYTES = 8_000;
/** Whole invoke JSON body (toolId + args + wrapper) — enforced at HTTP boundary. */
export const AIBERTO_TOOLS_MAX_REQUEST_BYTES = 16_000;
export const AIBERTO_TOOLS_DEFAULT_BUDGET_PER_MINUTE = 30;
export const AIBERTO_TOOLS_RATE_WINDOW_SECONDS = 60;
/** Align with aiberto-ask rate-limit ceiling (modules/ai). */
export const AIBERTO_TOOLS_MAX_BUDGET_PER_MINUTE = 60;

export function checkAibertoToolsBodySize(
  contentLengthHeader: string | null,
  decodedBytes?: number,
): { ok: true } | { ok: false; status: 413; message: string } {
  const message =
    'Request-Body ist zu groß. Bitte kürze die Tool-Argumente und versuche es erneut.';
  if (contentLengthHeader != null && contentLengthHeader !== '') {
    const n = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(n) && n > AIBERTO_TOOLS_MAX_REQUEST_BYTES) {
      return { ok: false, status: 413, message };
    }
  }
  if (typeof decodedBytes === 'number' && decodedBytes > AIBERTO_TOOLS_MAX_REQUEST_BYTES) {
    return { ok: false, status: 413, message };
  }
  return { ok: true };
}

export type AibertoToolsAuthorize = (actor: Actor) => PolicyDecision;
export type AibertoWorldAuthorize = (
  actor: Actor,
  resource: { readonly worldId?: string },
) => PolicyDecision;

export function isAibertoToolsReadEnabled(
  envGet: (key: string) => string | undefined,
): boolean {
  const raw = (envGet('AIBERTO_TOOLS_READ_ENABLED') || '').trim().toLowerCase();
  if (!raw) return true;
  if (raw === '0' || raw === 'false' || raw === 'no' || raw === 'off') return false;
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

export function resolveAibertoToolsBudget(
  raw: string | undefined,
): number {
  const n = Number.parseInt(raw || '', 10);
  if (Number.isFinite(n) && n > 0 && n <= AIBERTO_TOOLS_MAX_BUDGET_PER_MINUTE) {
    return Math.floor(n);
  }
  return AIBERTO_TOOLS_DEFAULT_BUDGET_PER_MINUTE;
}

function actorUserId(actor: Actor): string | null {
  const id = typeof actor?.actorId === 'string' ? actor.actorId.trim() : '';
  return id || null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripElevatedArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    const lower = key.toLowerCase();
    // Client must never supply elevated identity / role claims for auth.
    if (
      lower === 'owneruserid' ||
      lower === 'owner_user_id' ||
      lower === 'role' ||
      lower === 'actorid' ||
      lower === 'actor_id' ||
      lower === 'canwrite' ||
      lower === 'isgm' ||
      lower === 'gm'
    ) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

function asObjectRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return { ...(value as Record<string, unknown>) };
}

function mergeCharacterSheet(
  current: Readonly<Record<string, unknown>>,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const base =
    args.sheet !== undefined ? { ...current, ...asObjectRecord(args.sheet) } : { ...current };
  if (args.skills !== undefined) {
    base.skills = {
      ...asObjectRecord(current.skills),
      ...asObjectRecord(args.skills),
      ...asObjectRecord(asObjectRecord(args.sheet).skills),
    };
  }
  if (args.attributes !== undefined) {
    base.attributes = {
      ...asObjectRecord(current.attributes),
      ...asObjectRecord(args.attributes),
      ...asObjectRecord(asObjectRecord(args.sheet).attributes),
    };
  }
  return base;
}

export type CharacterPublicDto = {
  readonly id: string;
  readonly publicId: string;
  readonly name: string;
  readonly characterType: string;
  readonly sheetStatus: string;
  readonly level: number;
  readonly description: string;
  readonly updatedAt: string;
  /** Sheet fields needed for authorized updates (skills/attributes/refs). */
  readonly skills?: Readonly<Record<string, unknown>>;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly sheet?: Readonly<Record<string, unknown>>;
};

function sheetRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function toCharacterDto(row: {
  readonly id: string;
  readonly publicId: string;
  readonly name: string;
  readonly characterType: string;
  readonly sheetStatus: string;
  readonly level: number;
  readonly description: string;
  readonly updatedAt: string;
  readonly ownerUserId?: string;
  readonly sheet?: unknown;
  readonly portraitStoragePath?: string | null;
}): CharacterPublicDto {
  const sheet = sheetRecord(row.sheet);
  const skills = sheet ? sheetRecord(sheet.skills) : undefined;
  const attributes = sheet ? sheetRecord(sheet.attributes) : undefined;
  return {
    id: row.id,
    publicId: row.publicId,
    name: row.name,
    characterType: row.characterType,
    sheetStatus: row.sheetStatus,
    level: row.level,
    description: row.description,
    updatedAt: row.updatedAt,
    ...(skills ? { skills } : {}),
    ...(attributes ? { attributes } : {}),
    ...(sheet ? { sheet } : {}),
  };
}

export type AibertoToolErrorCode =
  | 'FLAG_DISABLED'
  | 'AUTH_DENIED'
  | 'TOOL_UNKNOWN'
  | 'INVALID_ARGS'
  | 'BUDGET_EXCEEDED'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INTERNAL';

export type AibertoToolInvokeResult =
  | {
      readonly status: 'ok';
      readonly toolId: AibertoToolId;
      readonly data: unknown;
      readonly clientAction?: AibertoClientNavigateAction;
    }
  | {
      readonly status: 'disabled';
      readonly code: 'FLAG_DISABLED';
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly code: AibertoToolErrorCode;
      readonly message: string;
      readonly httpStatus: number;
      readonly toolId?: string;
    };

export type AibertoToolsCapabilitiesResult =
  | {
      readonly status: 'ok';
      readonly enabled: true;
      readonly note: string;
      readonly tools: ReturnType<typeof listAibertoToolCapabilities>;
    }
  | {
      readonly status: 'disabled';
      readonly code: 'FLAG_DISABLED';
      readonly message: string;
      readonly enabled: false;
      readonly tools: readonly [];
    }
  | {
      readonly status: 'error';
      readonly code: 'AUTH_DENIED';
      readonly message: string;
      readonly httpStatus: number;
    };

export type AibertoToolsDeps = {
  readonly envGet: (key: string) => string | undefined;
  readonly authorize: AibertoToolsAuthorize;
  readonly authorizeWorldRead: AibertoWorldAuthorize;
  readonly character: CharacterPorts;
  readonly inventory: InventoryPorts;
  readonly world: WorldPorts;
  readonly project: ProjectPorts | null;
  readonly session: SessionPorts | null;
  readonly npcCreature: NpcCreaturePorts | null;
  readonly look: LookProfilePorts | null;
  readonly lorekeeper?: LorekeeperPorts | null;
  readonly rateLimitStore?: AibertoRateLimitStore;
  readonly budgetPerMinute?: number;
  readonly loadRulebook?: () => Promise<RulebookHostApi>;
  /** Optional durable/memory idempotency ledger for create writes. */
  readonly idempotencyStore?: AibertoIdempotencyStore;
};

export type AibertoToolsUseCases = {
  readonly capabilities: (actor: Actor) => AibertoToolsCapabilitiesResult;
  readonly invoke: (
    actor: Actor,
    input: { readonly toolId: unknown; readonly args?: unknown },
  ) => Promise<AibertoToolInvokeResult>;
};

export function createAibertoToolsUseCases(deps: AibertoToolsDeps): AibertoToolsUseCases {
  const store = deps.rateLimitStore ?? createAibertoRateLimitStore();
  const budget = deps.budgetPerMinute ?? resolveAibertoToolsBudget(
    deps.envGet('AIBERTO_TOOLS_RATE_LIMIT_PER_MINUTE'),
  );
  const loadRulebook = deps.loadRulebook ?? loadRulebookHostApi;
  const idempotency = deps.idempotencyStore ?? createMemoryAibertoIdempotencyStore();

  async function withCreateIdempotency(
    toolId: AibertoToolId,
    actorId: string,
    args: Record<string, unknown>,
    run: () => Promise<AibertoToolInvokeResult>,
  ): Promise<AibertoToolInvokeResult> {
    const key = readIdempotencyKey(args);
    if (!key) return run();
    const payloadHash = hashAibertoToolPayload(args);
    const prior = idempotency.get(actorId, toolId, key);
    if (prior) {
      if (prior.payloadHash !== payloadHash) {
        return {
          status: 'error',
          code: 'IDEMPOTENCY_CONFLICT',
          message:
            'Idempotency-Key bereits mit anderen Argumenten verwendet. Bitte neuen Key nutzen.',
          httpStatus: 409,
          toolId,
        };
      }
      try {
        const replayed = JSON.parse(prior.resultJson) as AibertoToolInvokeResult;
        if (replayed && typeof replayed === 'object' && replayed.status === 'ok') {
          return replayed;
        }
      } catch {
        return {
          status: 'error',
          code: 'INTERNAL',
          message: 'Gespeichertes Idempotency-Ergebnis ungültig.',
          httpStatus: 500,
          toolId,
        };
      }
    }
    const result = await run();
    if (result.status === 'ok') {
      idempotency.put(actorId, toolId, key, {
        payloadHash,
        resultJson: JSON.stringify(result),
        createdAt: new Date().toISOString(),
      });
    }
    return result;
  }

  function capabilities(actor: Actor): AibertoToolsCapabilitiesResult {
    if (!isAibertoToolsReadEnabled(deps.envGet)) {
      return {
        status: 'disabled',
        code: 'FLAG_DISABLED',
        enabled: false,
        tools: [],
        message:
          'Aiberto-Tools sind deaktiviert (AIBERTO_TOOLS_READ_ENABLED). Das Regelbuch bleibt nutzbar.',
      };
    }
    const userId = actorUserId(actor);
    if (!userId) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Nicht angemeldet.',
        httpStatus: 401,
      };
    }
    const decision = deps.authorize(actor);
    if (!decision.allow) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Keine Berechtigung für Aiberto-Tools.',
        httpStatus: 403,
      };
    }
    return {
      status: 'ok',
      enabled: true,
      note: 'capabilities ≠ Rechte — jeder Aufruf wird erneut autorisiert.',
      tools: listAibertoToolCapabilities(),
    };
  }

  async function invoke(
    actor: Actor,
    input: { readonly toolId: unknown; readonly args?: unknown },
  ): Promise<AibertoToolInvokeResult> {
    if (!isAibertoToolsReadEnabled(deps.envGet)) {
      return {
        status: 'disabled',
        code: 'FLAG_DISABLED',
        message:
          'Aiberto-Tools sind deaktiviert (AIBERTO_TOOLS_READ_ENABLED). Das Regelbuch bleibt nutzbar.',
      };
    }
    const userId = actorUserId(actor);
    if (!userId) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Nicht angemeldet.',
        httpStatus: 401,
      };
    }
    const decision = deps.authorize(actor);
    if (!decision.allow) {
      return {
        status: 'error',
        code: 'AUTH_DENIED',
        message: 'Keine Berechtigung für Aiberto-Tools.',
        httpStatus: 403,
      };
    }

    if (typeof input.toolId !== 'string' || !input.toolId.trim()) {
      return {
        status: 'error',
        code: 'INVALID_ARGS',
        message: 'toolId fehlt oder ist ungültig.',
        httpStatus: 400,
      };
    }
    const toolIdRaw = input.toolId.trim();
    if (!isAibertoToolId(toolIdRaw) || !getAibertoToolDef(toolIdRaw)) {
      return {
        status: 'error',
        code: 'TOOL_UNKNOWN',
        message: `Unbekanntes Tool: ${toolIdRaw}`,
        httpStatus: 400,
        toolId: toolIdRaw,
      };
    }
    const toolId = toolIdRaw;

    let args: Record<string, unknown> = {};
    if (input.args !== undefined && input.args !== null) {
      if (!isRecord(input.args)) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'args muss ein Objekt sein.',
          httpStatus: 400,
          toolId,
        };
      }
      const encoded = JSON.stringify(input.args);
      if (Buffer.byteLength(encoded, 'utf8') > AIBERTO_TOOLS_MAX_ARGS_BYTES) {
        return {
          status: 'error',
          code: 'INVALID_ARGS',
          message: 'args überschreiten die Größengrenze.',
          httpStatus: 413,
          toolId,
        };
      }
      args = stripElevatedArgs(input.args);
    }

    const validated = validateAibertoToolArgs(toolId, args);
    if (!validated.ok) {
      return {
        status: 'error',
        code: 'INVALID_ARGS',
        message: validated.message,
        httpStatus: 400,
        toolId,
      };
    }
    args = validated.args;

    const budgetKey = `aiberto-tools:${userId}`;
    const limited = consumeAibertoAskRateLimit(
      store,
      budgetKey,
      budget,
      AIBERTO_TOOLS_RATE_WINDOW_SECONDS,
    );
    if (!limited.ok) {
      return {
        status: 'error',
        code: 'BUDGET_EXCEEDED',
        message: 'Tool-Budget erschöpft. Bitte kurz warten.',
        httpStatus: 429,
        toolId,
      };
    }

    try {
      return await dispatchTool(toolId, actor, userId, args);
    } catch {
      return {
        status: 'error',
        code: 'INTERNAL',
        message: 'Tool-Ausführung fehlgeschlagen.',
        httpStatus: 500,
        toolId,
      };
    }
  }

  async function dispatchTool(
    toolId: AibertoToolId,
    actor: Actor,
    userId: string,
    args: Record<string, unknown>,
  ): Promise<AibertoToolInvokeResult> {
    switch (toolId) {
      case 'rulebook.search': {
        if (typeof args.query !== 'string' || !args.query.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'rulebook.search erfordert query.',
            httpStatus: 400,
            toolId,
          };
        }
        const limit =
          typeof args.limit === 'number' && Number.isFinite(args.limit)
            ? Math.min(Math.max(1, Math.floor(args.limit)), 20)
            : 8;
        const api = await loadRulebook();
        const index = api.getSagaTreeCoreRulebookIndex();
        const hits = api.searchRulebook(index, args.query.trim(), { limit });
        return {
          status: 'ok',
          toolId,
          data: {
            indexRevision: index.manifest.revisionHash,
            hits: hits.map((h) => ({
              sectionId: h.sectionId,
              title: h.title,
              number: h.number,
              normativity: h.normativity,
              score: h.score,
              snippet: h.snippet,
            })),
          },
        };
      }
      case 'rulebook.get_section': {
        if (typeof args.sectionId !== 'string' || !args.sectionId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'rulebook.get_section erfordert sectionId.',
            httpStatus: 400,
            toolId,
          };
        }
        const api = await loadRulebook();
        const index = api.getSagaTreeCoreRulebookIndex();
        const section =
          typeof api.getRulebookSection === 'function'
            ? api.getRulebookSection(index, args.sectionId.trim())
            : null;
        if (!section) {
          return {
            status: 'error',
            code: 'NOT_FOUND',
            message: 'Abschnitt nicht gefunden.',
            httpStatus: 404,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            indexRevision: index.manifest.revisionHash,
            section: {
              id: section.id,
              title: section.title,
              number: section.number,
              normativity: section.normativity,
              body: section.body,
            },
          },
        };
      }
      case 'character.list': {
        // Include linked solo owner IDs (Library parity) — never client-supplied.
        const ownerIds = actorIdsForGovernance(actor);
        const merged = new Map<string, ReturnType<typeof toCharacterDto>>();
        for (const ownerId of ownerIds) {
          const result = deps.character.listOwnedCharacters(ownerId);
          if (!result.ok) {
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Charakterliste nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          for (const row of result.value) {
            if (!merged.has(row.id)) merged.set(row.id, toCharacterDto(row));
          }
        }
        return {
          status: 'ok',
          toolId,
          data: { characters: [...merged.values()] },
        };
      }
      case 'character.get': {
        if (typeof args.characterId !== 'string' || !args.characterId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'character.get erfordert characterId.',
            httpStatus: 400,
            toolId,
          };
        }
        const characterId = args.characterId.trim();
        const ownerIds = actorIdsForGovernance(actor);
        let found: ReturnType<typeof toCharacterDto> | null = null;
        for (const ownerId of ownerIds) {
          const result = deps.character.getOwnedCharacter(ownerId, characterId);
          if (!result.ok) {
            // Wrong linked identity for this row — try next owner id (do not 503).
            if (result.error === 'not-authorized') continue;
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Charakter nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          if (result.value != null) {
            found = toCharacterDto(result.value);
            break;
          }
        }
        if (found == null) {
          // Owned miss covers cross-owner + missing — never leak existence via owner fields.
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Charakter nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        return { status: 'ok', toolId, data: { character: found } };
      }
      case 'character.create': {
        return withCreateIdempotency(toolId, userId, args, async () => {
          if (typeof args.name !== 'string' || !args.name.trim()) {
            return {
              status: 'error',
              code: 'INVALID_ARGS',
              message: 'character.create erfordert name.',
              httpStatus: 400,
              toolId,
            };
          }
          const draft: {
            name: string;
            description?: string;
            level?: number;
            sheet?: Record<string, unknown>;
          } = { name: args.name.trim() };
          if (typeof args.description === 'string') draft.description = args.description;
          if (typeof args.level === 'number' && Number.isFinite(args.level)) {
            draft.level = Math.floor(args.level);
          }
          if (args.sheet !== undefined) draft.sheet = asObjectRecord(args.sheet);
          const created = deps.character.createOwnedCharacter(userId, draft);
          if (!created.ok) {
            return {
              status: 'error',
              code: created.error === 'name-required' ? 'INVALID_ARGS' : 'INTERNAL',
              message:
                created.error === 'name-required'
                  ? 'Name fehlt.'
                  : 'Charakter konnte nicht angelegt werden.',
              httpStatus: created.error === 'name-required' ? 400 : 503,
              toolId,
            };
          }
          const dto = toCharacterDto(created.value);
          const path = `/characters/${dto.publicId}`;
          return {
            status: 'ok',
            toolId,
            data: { character: dto, path },
            clientAction: { type: 'app.navigate', path },
          };
        });
      }
      case 'character.update': {
        if (typeof args.characterId !== 'string' || !args.characterId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'character.update erfordert characterId.',
            httpStatus: 400,
            toolId,
          };
        }
        const characterKey = args.characterId.trim();
        const ownerIds = actorIdsForGovernance(actor);
        let owningId: string | null = null;
        let existing: CharacterSheetRecord | null = null;
        for (const ownerId of ownerIds) {
          const owned = deps.character.getOwnedCharacter(ownerId, characterKey);
          if (!owned.ok) {
            if (owned.error === 'not-authorized') continue;
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Charakter nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          if (owned.value != null) {
            owningId = ownerId;
            existing = owned.value;
            break;
          }
        }
        if (owningId == null || existing == null) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Charakter nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        const draft: Record<string, unknown> = {};
        if (typeof args.name === 'string') draft.name = args.name.trim();
        if (typeof args.description === 'string') draft.description = args.description;
        if (typeof args.level === 'number' && Number.isFinite(args.level)) {
          draft.level = Math.floor(args.level);
        }
        if (typeof args.sheetStatus === 'string') draft.sheetStatus = args.sheetStatus;
        const wantsSheetPatch =
          args.sheet !== undefined || args.skills !== undefined || args.attributes !== undefined;
        if (wantsSheetPatch) {
          draft.sheet = mergeCharacterSheet(asObjectRecord(existing.sheet), args);
        }
        // Always update by internal UUID — CH- public ids resolve in getOwned only.
        const updated = deps.character.updateOwnedCharacter(owningId, existing.id, draft);
        if (!updated.ok) {
          const bad =
            updated.error === 'name-required' ||
            updated.error === 'incomplete-sheet' ||
            updated.error === 'not-found';
          return {
            status: 'error',
            code: bad
              ? updated.error === 'not-found'
                ? 'FORBIDDEN'
                : 'INVALID_ARGS'
              : 'INTERNAL',
            message:
              updated.error === 'incomplete-sheet'
                ? 'Sheet ist unvollständig für Status complete.'
                : updated.error === 'not-found'
                  ? 'Charakter nicht gefunden oder kein Zugriff.'
                  : 'Charakter konnte nicht aktualisiert werden.',
            httpStatus: bad ? (updated.error === 'not-found' ? 403 : 400) : 503,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: { character: toCharacterDto(updated.value) },
        };
      }
      case 'inventory.list': {
        if (typeof args.characterId !== 'string' || !args.characterId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'inventory.list erfordert characterId.',
            httpStatus: 400,
            toolId,
          };
        }
        const characterId = args.characterId.trim();
        const ownerIds = actorIdsForGovernance(actor);
        let owningId: string | null = null;
        for (const ownerId of ownerIds) {
          const owned = deps.character.getOwnedCharacter(ownerId, characterId);
          if (!owned.ok) {
            if (owned.error === 'not-authorized') continue;
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Inventar nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          if (owned.value != null) {
            owningId = ownerId;
            break;
          }
        }
        if (owningId == null) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Inventar nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        const inv = deps.inventory.getOwnedInventory(owningId, characterId);
        if (!inv.ok) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Inventar nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            characterId,
            inventory: inv.value
              ? {
                  characterId: inv.value.characterId,
                  schemaVersion: inv.value.schemaVersion,
                  updatedAt: inv.value.updatedAt,
                  items: inv.value.inventory,
                }
              : null,
          },
        };
      }
      case 'item.list': {
        const ownerIds = actorIdsForGovernance(actor);
        const query =
          typeof args.query === 'string' && args.query.trim() ? args.query.trim() : undefined;
        const worldProfileId =
          typeof args.worldProfileId === 'string' && args.worldProfileId.trim()
            ? args.worldProfileId.trim()
            : undefined;
        const result = deps.inventory.listCatalog(ownerIds, {
          ...(query ? { query } : {}),
          ...(worldProfileId ? { worldProfileId } : {}),
        });
        if (!result.ok) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Gegenstandskatalog nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            items: result.value.slice(0, 80).map((row) => ({
              id: row.id,
              publicId: row.publicId,
              name: row.name,
              origin: row.origin,
              status: row.status,
              worldProfileId: row.worldProfileId,
            })),
          },
        };
      }
      case 'item.get': {
        if (typeof args.definitionId !== 'string' || !args.definitionId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'item.get erfordert definitionId.',
            httpStatus: 400,
            toolId,
          };
        }
        const ownerIds = actorIdsForGovernance(actor);
        const result = deps.inventory.getDefinition(ownerIds, args.definitionId.trim());
        if (!result.ok) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Gegenstand nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (!result.value) {
          return {
            status: 'error',
            code: 'NOT_FOUND',
            message: 'Gegenstand nicht gefunden.',
            httpStatus: 404,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            item: {
              id: result.value.id,
              publicId: result.value.publicId,
              name: result.value.name,
              origin: result.value.origin,
              status: result.value.status,
              worldProfileId: result.value.worldProfileId,
              payload: result.value.payload,
            },
          },
        };
      }
      case 'npc.list': {
        if (!deps.npcCreature) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'NPC-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        const scopeRaw = typeof args.scope === 'string' ? args.scope.trim() : '';
        const scope =
          scopeRaw === 'personal' ||
          scopeRaw === 'world' ||
          scopeRaw === 'core' ||
          scopeRaw === 'builtin'
            ? scopeRaw
            : undefined;
        const worldProfileId =
          typeof args.worldProfileId === 'string' && args.worldProfileId.trim()
            ? args.worldProfileId.trim()
            : undefined;
        const result = deps.npcCreature.listDefinitions(actor, {
          ...(scope ? { scope } : {}),
          ...(worldProfileId ? { worldProfileId } : {}),
        });
        if (!result.ok) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'NPC-Liste nicht verfügbar.',
            httpStatus: 403,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            npcs: result.value.slice(0, 80).map((row) => ({
              id: row.id,
              publicId: row.publicId,
              scope: row.scope,
              status: row.status,
              worldProfileId: row.worldProfileId,
              name:
                typeof row.payload.name === 'string'
                  ? row.payload.name
                  : typeof row.payload.displayName === 'string'
                    ? row.payload.displayName
                    : null,
            })),
          },
        };
      }
      case 'npc.get': {
        if (!deps.npcCreature) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'NPC-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (typeof args.definitionId !== 'string' || !args.definitionId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'npc.get erfordert definitionId.',
            httpStatus: 400,
            toolId,
          };
        }
        const result = deps.npcCreature.getDefinition(actor, args.definitionId.trim());
        if (!result.ok) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'NPC nicht verfügbar.',
            httpStatus: 403,
            toolId,
          };
        }
        if (!result.value) {
          return {
            status: 'error',
            code: 'NOT_FOUND',
            message: 'NPC nicht gefunden.',
            httpStatus: 404,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            npc: {
              id: result.value.id,
              publicId: result.value.publicId,
              scope: result.value.scope,
              status: result.value.status,
              worldProfileId: result.value.worldProfileId,
              payload: result.value.payload,
            },
          },
        };
      }
      case 'look.list': {
        if (!deps.look) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Look-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        const result = deps.look.listProfiles(actor);
        if (!result.ok) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Look-Liste nicht verfügbar.',
            httpStatus: 403,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            looks: result.value.slice(0, 80).map((row) => ({
              id: row.profile.id,
              publicId: row.profile.publicId,
              status: row.status,
              displayName: row.current?.displayName ?? null,
            })),
          },
        };
      }
      case 'look.get': {
        if (!deps.look) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Look-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (typeof args.profileId !== 'string' || !args.profileId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'look.get erfordert profileId.',
            httpStatus: 400,
            toolId,
          };
        }
        const result = deps.look.getProfileById(actor, args.profileId.trim());
        if (!result.ok) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Look nicht verfügbar.',
            httpStatus: 403,
            toolId,
          };
        }
        if (!result.value) {
          return {
            status: 'error',
            code: 'NOT_FOUND',
            message: 'Look nicht gefunden.',
            httpStatus: 404,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            look: {
              id: result.value.profile.id,
              publicId: result.value.profile.publicId,
              status: result.value.status,
              displayName: result.value.current?.displayName ?? null,
              current: result.value.current,
            },
          },
        };
      }
      case 'world.list': {
        const result = deps.world.read.listOwnedWorlds(actor);
        if (!result.ok) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Weltenliste nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            worlds: result.value.map((w) => ({
              id: w.id,
              title: w.title,
              publicId: w.publicId,
              createdAt: w.createdAt,
            })),
          },
        };
      }
      case 'project.list': {
        if (!deps.project) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Projekt-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        const ownerIds = actorIdsForGovernance(actor);
        const merged = new Map<
          string,
          {
            readonly id: string;
            readonly publicId: string;
            readonly title: string;
            readonly status: string;
            readonly worldId: string;
            readonly updatedAt: string;
          }
        >();
        for (const ownerId of ownerIds) {
          const result = deps.project.listOwnedProjects(ownerId);
          if (!result.ok) {
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Abenteuerliste nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          for (const row of result.value) {
            if (merged.has(row.id)) continue;
            merged.set(row.id, {
              id: row.id,
              publicId: row.publicId,
              title: row.title,
              status: row.status,
              worldId: row.worldId,
              updatedAt: row.updatedAt,
            });
          }
        }
        return {
          status: 'ok',
          toolId,
          data: { projects: [...merged.values()] },
        };
      }
      case 'project.create': {
        return withCreateIdempotency(toolId, userId, args, async () => {
          if (!deps.project) {
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Projekt-Modul nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          if (typeof args.title !== 'string' || !args.title.trim()) {
            return {
              status: 'error',
              code: 'INVALID_ARGS',
              message: 'project.create erfordert title.',
              httpStatus: 400,
              toolId,
            };
          }
          let worldId =
            typeof args.worldId === 'string' && args.worldId.trim()
              ? args.worldId.trim()
              : '';
          if (!worldId) {
            const worlds = deps.world.read.listOwnedWorlds(actor);
            if (!worlds.ok || worlds.value.length === 0) {
              return {
                status: 'error',
                code: 'INVALID_ARGS',
                message:
                  'Keine Welt gefunden — worldId angeben oder zuerst eine Welt anlegen.',
                httpStatus: 400,
                toolId,
              };
            }
            // Never silently pick the first of many worlds (ambiguous target).
            if (worlds.value.length !== 1) {
              return {
                status: 'error',
                code: 'INVALID_ARGS',
                message:
                  'Mehrere Welten vorhanden — bitte worldId explizit angeben (kein automatischer Fallback).',
                httpStatus: 400,
                toolId,
              };
            }
            worldId = worlds.value[0]!.id;
          }
          const created = deps.project.createBlank(actor, {
            worldId,
            title: args.title.trim(),
            description:
              typeof args.description === 'string' ? args.description : null,
          });
          if (!created.ok) {
            return {
              status: 'error',
              code: created.error === '42501' ? 'FORBIDDEN' : 'INTERNAL',
              message: 'Abenteuer konnte nicht angelegt werden.',
              httpStatus: created.error === '42501' ? 403 : 503,
              toolId,
            };
          }
          const pub =
            typeof created.value.publicId === 'string' ? created.value.publicId : '';
          const path = pub ? `/sagas/${pub}/overview` : '/library/sagas';
          return {
            status: 'ok',
            toolId,
            data: {
              project: {
                id: created.value.id,
                publicId: created.value.publicId,
                title: created.value.title,
                status: created.value.status,
                worldId: created.value.worldId,
              },
              path,
            },
            clientAction: { type: 'app.navigate', path },
          };
        });
      }
      case 'project.update': {
        if (!deps.project) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Projekt-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (typeof args.projectId !== 'string' || !args.projectId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'project.update erfordert projectId.',
            httpStatus: 400,
            toolId,
          };
        }
        const key = args.projectId.trim();
        const keyUpper = key.toUpperCase();
        const ownerIds = actorIdsForGovernance(actor);
        let resolvedId: string | null = null;
        for (const ownerId of ownerIds) {
          const listed = deps.project.listOwnedProjects(ownerId);
          if (!listed.ok) continue;
          const hit = listed.value.find(
            (p) =>
              p.id === key ||
              (typeof p.publicId === 'string' && p.publicId.toUpperCase() === keyUpper),
          );
          if (hit) {
            resolvedId = hit.id;
            break;
          }
        }
        if (!resolvedId) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Abenteuer nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        const patch: {
          title?: string;
          description?: string | null;
          status?: string;
        } = {};
        if (typeof args.title === 'string' && args.title.trim()) {
          patch.title = args.title.trim();
        }
        if (args.description !== undefined) {
          patch.description =
            typeof args.description === 'string' ? args.description : null;
        }
        if (typeof args.status === 'string' && args.status.trim()) {
          patch.status = args.status.trim();
        }
        if (Object.keys(patch).length === 0) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'project.update braucht mindestens title, description oder status.',
            httpStatus: 400,
            toolId,
          };
        }
        const updated = deps.project.updateOwned(actor, resolvedId, patch);
        if (!updated.ok) {
          return {
            status: 'error',
            code: updated.error === '42501' ? 'FORBIDDEN' : 'INTERNAL',
            message: 'Abenteuer konnte nicht aktualisiert werden.',
            httpStatus: updated.error === '42501' ? 403 : 503,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            project: {
              id: updated.value.id,
              publicId: updated.value.publicId,
              title: updated.value.title,
              status: updated.value.status,
              worldId: updated.value.worldId,
            },
          },
        };
      }
      case 'session.list': {
        if (!deps.session) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Session-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        const listed = deps.session.lifecycle.listAccessiblePlaySessions(actor);
        if (!listed.ok) {
          return {
            status: 'error',
            code: listed.error === '42501' ? 'FORBIDDEN' : 'INTERNAL',
            message: 'Sessionliste nicht verfügbar.',
            httpStatus: listed.error === '42501' ? 403 : 503,
            toolId,
          };
        }
        const filterProjectId =
          typeof args.projectId === 'string' && args.projectId.trim()
            ? args.projectId.trim()
            : null;
        const sessions = listed.value
          .filter((row) => !filterProjectId || row.projectId === filterProjectId)
          .map((row) => ({
            sessionId: row.sessionId,
            projectId: row.projectId,
            publicId: row.publicId,
            status: row.status,
            sessionNumber: row.sessionNumber,
            name: row.name,
            createdAt: row.createdAt,
            startedAt: row.startedAt,
          }));
        return { status: 'ok', toolId, data: { sessions } };
      }
      case 'session.create': {
        return withCreateIdempotency(toolId, userId, args, async () => {
          if (!deps.session || !deps.project) {
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Session-/Projekt-Modul nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          if (typeof args.projectId !== 'string' || !args.projectId.trim()) {
            return {
              status: 'error',
              code: 'INVALID_ARGS',
              message: 'session.create erfordert projectId (UUID oder SA-…).',
              httpStatus: 400,
              toolId,
            };
          }
          const projectKey = args.projectId.trim();
          const keyUpper = projectKey.toUpperCase();
          const ownerIds = actorIdsForGovernance(actor);
          let projectRow: {
            readonly id: string;
            readonly publicId: string;
            readonly title: string;
          } | null = null;
          for (const ownerId of ownerIds) {
            const listed = deps.project.listOwnedProjects(ownerId);
            if (!listed.ok) continue;
            const hit = listed.value.find(
              (p) =>
                p.id === projectKey ||
                (typeof p.publicId === 'string' && p.publicId.toUpperCase() === keyUpper),
            );
            if (hit && typeof hit.publicId === 'string') {
              projectRow = {
                id: hit.id,
                publicId: hit.publicId,
                title: hit.title,
              };
              break;
            }
          }
          if (!projectRow) {
            return {
              status: 'error',
              code: 'FORBIDDEN',
              message: 'Abenteuer nicht gefunden oder kein Zugriff.',
              httpStatus: 403,
              toolId,
            };
          }
          const name =
            typeof args.name === 'string' && args.name.trim() ? args.name.trim() : null;
          const created = deps.session.lifecycle.createProjectSession(
            actor,
            projectRow.id,
            name,
            null,
          );
          if (!created.ok) {
            return {
              status: 'error',
              code: created.error === '42501' ? 'FORBIDDEN' : 'INTERNAL',
              message: 'Session konnte nicht angelegt werden.',
              httpStatus: created.error === '42501' ? 403 : 503,
              toolId,
            };
          }
          const openLive = args.openLive === true || args.openLive === 'true';
          const se = created.value.publicId;
          const sa = projectRow.publicId;
          const path = openLive
            ? `/sagas/${sa}/sessions/${se}/live/gamemaster`
            : `/sagas/${sa}/sessions/${se}/prepare`;
          return {
            status: 'ok',
            toolId,
            data: {
              session: {
                sessionId: created.value.sessionId,
                publicId: se,
                projectId: created.value.projectId,
                sagaPublicId: sa,
                status: created.value.status,
                sessionNumber: created.value.sessionNumber,
                name: created.value.name,
              },
              path,
            },
            clientAction: { type: 'app.navigate', path },
          };
        });
      }
      case 'world.get': {
        const worldId =
          typeof args.worldId === 'string' && args.worldId.trim()
            ? args.worldId.trim()
            : null;
        const publicId =
          typeof args.publicId === 'string' && args.publicId.trim()
            ? args.publicId.trim()
            : null;
        if (!worldId && !publicId) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'world.get erfordert worldId oder publicId.',
            httpStatus: 400,
            toolId,
          };
        }
        const result = worldId
          ? deps.world.read.getWorld(actor, worldId)
          : deps.world.read.getWorldByPublicId(actor, publicId!);
        if (!result.ok) {
          const forbidden =
            result.error.includes('not-authorized') ||
            result.error.includes('FORBIDDEN') ||
            result.error.includes('42501') ||
            result.error.includes('not-world');
          return {
            status: 'error',
            code: forbidden ? 'FORBIDDEN' : 'NOT_FOUND',
            message: 'Welt nicht gefunden oder kein Zugriff.',
            httpStatus: forbidden ? 403 : 404,
            toolId,
          };
        }
        // Defense-in-depth: explicit world.read when we have an id.
        const policy = deps.authorizeWorldRead(actor, { worldId: result.value.id });
        if (!policy.allow) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Welt nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            world: {
              id: result.value.id,
              title: result.value.title,
              createdAt: result.value.createdAt,
              publicId: result.value.publicId,
            },
          },
        };
      }
      case 'session.get_state': {
        if (typeof args.sessionId !== 'string' || !args.sessionId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'session.get_state erfordert sessionId.',
            httpStatus: 400,
            toolId,
          };
        }
        if (!deps.session) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Session-Modul nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        const sessionId = args.sessionId.trim();
        const snap = deps.session.queries.getSnapshot(actor, sessionId);
        if (!snap.ok) {
          const forbidden =
            snap.error === 'FORBIDDEN' || snap.error === 'UNAUTHENTICATED';
          return {
            status: 'error',
            code: forbidden ? 'FORBIDDEN' : 'NOT_FOUND',
            message: 'Session nicht gefunden oder kein Zugriff.',
            httpStatus: forbidden ? 403 : 404,
            toolId,
          };
        }
        const membership = deps.session.store.resolveMembership(userId, sessionId);
        if (!membership.ok) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Session nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        // Server-derived role only — ignore any client-supplied role (stripped above).
        const role: 'gm' | 'player' = membership.canWrite ? 'gm' : 'player';
        const snapshot = snap.snapshot;
        const projected =
          role === 'gm'
            ? {
                sessionId: snapshot.sessionId,
                revision: snapshot.revision,
                status: snapshot.status,
                role,
                roster: snapshot.roster,
                gameplay: snapshot.gameplay,
                updatedAt: snapshot.updatedAt,
                projectId: snap.projectId,
              }
            : {
                sessionId: snapshot.sessionId,
                revision: snapshot.revision,
                status: snapshot.status,
                role,
                roster: snapshot.roster.filter((e) => e.userId === userId),
                gameplay: {
                  sceneId: snapshot.gameplay.sceneId,
                  combatActive: snapshot.gameplay.combatActive,
                  // Players do not receive opaque shared bag (may hold GM secrets).
                  shared: {},
                },
                updatedAt: snapshot.updatedAt,
                projectId: snap.projectId,
              };
        return { status: 'ok', toolId, data: { state: projected } };
      }
      case 'app.navigate': {
        const sagaPublicId =
          typeof args.sagaPublicId === 'string'
            ? args.sagaPublicId
            : typeof args.projectPublicId === 'string'
              ? args.projectPublicId
              : undefined;
        const disabledNavRouteGroups = Array.isArray(args.disabledNavRouteGroups)
          ? args.disabledNavRouteGroups.filter((g): g is string => typeof g === 'string')
          : undefined;
        const resolved = resolveNavigateAllowlist(args.route, {
          sagaPublicId,
          disabledNavRouteGroups,
        });
        if (!resolved.ok) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: resolved.message,
            httpStatus: 400,
            toolId,
          };
        }

        // Saga deep-links must hit an active, accessible project — never archived history IDs.
        const sagaInPath = resolved.action.path.match(/\/sagas\/(SA-[A-Z0-9]+)/i);
        let openedProject:
          | { readonly publicId: string; readonly title: string; readonly status: string }
          | undefined;
        if (sagaInPath) {
          if (!deps.project) {
            return {
              status: 'error',
              code: 'INTERNAL',
              message: 'Projekt-Modul nicht verfügbar.',
              httpStatus: 503,
              toolId,
            };
          }
          const want = sagaInPath[1].toUpperCase();
          const ownerIds = actorIdsForGovernance(actor);
          for (const ownerId of ownerIds) {
            const listed = deps.project.listOwnedProjects(ownerId);
            if (!listed.ok) continue;
            const hit = listed.value.find(
              (p) => typeof p.publicId === 'string' && p.publicId.toUpperCase() === want,
            );
            if (hit) {
              openedProject = {
                publicId: hit.publicId,
                title: hit.title,
                status: hit.status,
              };
              break;
            }
          }
          if (!openedProject) {
            return {
              status: 'error',
              code: 'FORBIDDEN',
              message:
                `Saga ${want} ist nicht in deiner aktiven Bibliothek (archiviert oder fremd). ` +
                'Zuerst project.list aufrufen und die Public-ID des aktiven Abenteuers verwenden.',
              httpStatus: 403,
              toolId,
            };
          }
        }

        return {
          status: 'ok',
          toolId,
          data: {
            path: resolved.action.path,
            ...(openedProject ? { project: openedProject } : {}),
          },
          clientAction: resolved.action,
        };
      }
      case 'lore.search': {
        const lore = deps.lorekeeper;
        if (!lore?.store) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Lorekeeper nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (typeof args.sagaPublicId !== 'string' || !args.sagaPublicId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'lore.search erfordert sagaPublicId.',
            httpStatus: 400,
            toolId,
          };
        }
        if (typeof args.query !== 'string' || !args.query.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'lore.search erfordert query.',
            httpStatus: 400,
            toolId,
          };
        }
        const access = lore.resolveAccess(actor, args.sagaPublicId.trim());
        if (!access.ok) {
          return {
            status: 'error',
            code: access.error === 'not-authorized' ? 'FORBIDDEN' : 'NOT_FOUND',
            message: 'Saga-Lore nicht gefunden oder kein Zugriff.',
            httpStatus: access.error === 'not-authorized' ? 403 : 404,
            toolId,
          };
        }
        const limit =
          typeof args.limit === 'number' && Number.isFinite(args.limit)
            ? Math.min(Math.max(1, Math.floor(args.limit)), 25)
            : 12;
        const found = lore.store.search(
          access.value.projectId,
          access.value.access,
          args.query.trim(),
        );
        const mapHit = (row: {
          readonly id: string;
          readonly title: string;
          readonly summary?: string;
          readonly visibility?: string;
          readonly updatedAt?: string;
        }) => ({
          id: row.id,
          title: row.title,
          summary: typeof row.summary === 'string' ? row.summary.slice(0, 280) : undefined,
          visibility: row.visibility,
          updatedAt: row.updatedAt,
        });
        return {
          status: 'ok',
          toolId,
          data: {
            sagaPublicId: args.sagaPublicId.trim(),
            query: args.query.trim(),
            incomplete: false,
            articles: found.articles.slice(0, limit).map(mapHit),
            notes: found.notes.slice(0, limit).map((n) => ({
              id: n.id,
              title: n.title,
              updatedAt: n.updatedAt,
            })),
            events: found.events.slice(0, limit).map((e) => ({
              id: e.id,
              title: e.title,
              updatedAt: e.updatedAt,
            })),
            quests: found.quests.slice(0, limit).map((q) => ({
              id: q.id,
              title: q.title,
              updatedAt: q.updatedAt,
            })),
            totals: {
              articles: found.articles.length,
              notes: found.notes.length,
              events: found.events.length,
              quests: found.quests.length,
            },
          },
        };
      }
      case 'lore.get_article': {
        const lore = deps.lorekeeper;
        if (!lore?.store) {
          return {
            status: 'error',
            code: 'INTERNAL',
            message: 'Lorekeeper nicht verfügbar.',
            httpStatus: 503,
            toolId,
          };
        }
        if (typeof args.sagaPublicId !== 'string' || !args.sagaPublicId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'lore.get_article erfordert sagaPublicId.',
            httpStatus: 400,
            toolId,
          };
        }
        if (typeof args.articleId !== 'string' || !args.articleId.trim()) {
          return {
            status: 'error',
            code: 'INVALID_ARGS',
            message: 'lore.get_article erfordert articleId.',
            httpStatus: 400,
            toolId,
          };
        }
        const access = lore.resolveAccess(actor, args.sagaPublicId.trim());
        if (!access.ok) {
          return {
            status: 'error',
            code: access.error === 'not-authorized' ? 'FORBIDDEN' : 'NOT_FOUND',
            message: 'Saga-Lore nicht gefunden oder kein Zugriff.',
            httpStatus: access.error === 'not-authorized' ? 403 : 404,
            toolId,
          };
        }
        const article = lore.store.getArticle(
          args.articleId.trim(),
          access.value.projectId,
          access.value.access,
        );
        if (!article) {
          return {
            status: 'error',
            code: 'FORBIDDEN',
            message: 'Artikel nicht gefunden oder kein Zugriff.',
            httpStatus: 403,
            toolId,
          };
        }
        return {
          status: 'ok',
          toolId,
          data: {
            article: {
              id: article.id,
              title: article.title,
              summary: article.summary,
              bodyMarkdown: article.bodyMarkdown,
              status: article.status,
              visibility: article.visibility,
              tags: article.tags,
              categoryId: article.categoryId,
              entityTypeId: article.entityTypeId,
              updatedAt: article.updatedAt,
            },
          },
        };
      }
      default: {
        const _exhaustive: never = toolId;
        return {
          status: 'error',
          code: 'TOOL_UNKNOWN',
          message: `Unbekanntes Tool: ${String(_exhaustive)}`,
          httpStatus: 400,
        };
      }
    }
  }

  return { capabilities, invoke };
}
