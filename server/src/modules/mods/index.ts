/**
 * mods module public API — owner-scoped `.stmod` registry & saga activations (Issue #1550 Phase 1).
 * Location: server/src/modules/mods/index.ts
 */
import type { Actor } from '../identity/index.ts';
import type { PolicyDecision, PolicyOp, PolicyResource } from '../permissions/index.ts';
import type { HostDatabase } from '../../persistence/open-database.ts';
import type {
  InstalledModRecord,
  ModSagaActivationRecord,
  ModValidationIssue,
  StmodValidationPreview,
} from '../../../../src/domains/mods/index.ts';
import { createModsStore } from './internal/mods-store.ts';
import { buildStmodZipBuffer, parseAndValidateStmodBytes } from './internal/stmod-archive.ts';

export { buildStmodZipBuffer, parseAndValidateStmodBytes };

export type ModsPortError =
  | 'missing-actor'
  | 'not-authorized'
  | 'not-found'
  | 'invalid-payload'
  | 'validation-failed'
  | 'store-unavailable';

export type ModsResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: ModsPortError;
      readonly issues?: readonly ModValidationIssue[];
      readonly preview?: StmodValidationPreview;
    };

export type ModsPorts = {
  readonly moduleId: 'mods';
  readonly listMods: (actor: Actor) => ModsResult<readonly InstalledModRecord[]>;
  readonly getModById: (actor: Actor, modId: string) => ModsResult<InstalledModRecord | null>;
  readonly validatePackage: (actor: Actor, bytes: Uint8Array) => ModsResult<StmodValidationPreview>;
  readonly importPackage: (actor: Actor, bytes: Uint8Array) => ModsResult<InstalledModRecord>;
  readonly setModEnabled: (
    actor: Actor,
    modId: string,
    enabled: boolean,
  ) => ModsResult<InstalledModRecord>;
  readonly deleteMod: (actor: Actor, modId: string) => ModsResult<{ readonly deleted: true }>;
  readonly listSagaActivations: (
    actor: Actor,
    sagaProjectId: string,
  ) => ModsResult<readonly ModSagaActivationRecord[]>;
  readonly setSagaModActivation: (
    actor: Actor,
    sagaProjectId: string,
    modId: string,
    enabled: boolean,
  ) => ModsResult<ModSagaActivationRecord>;
};

function requireActor(actor: Actor | null | undefined): actor is Actor {
  return Boolean(actor?.actorId);
}

function actorOwnerIds(actor: Actor): readonly string[] {
  const ids = new Set<string>([actor.actorId]);
  if (actor.kind === 'remote-account' && Array.isArray(actor.linkedSoloActorIds)) {
    for (const linked of actor.linkedSoloActorIds) {
      if (typeof linked === 'string' && linked.length > 0) ids.add(linked);
    }
  }
  return [...ids];
}

function actorOwns(actor: Actor, ownerUserId: string): boolean {
  return actorOwnerIds(actor).includes(ownerUserId);
}

function assertId(raw: string): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed.length < 4 || trimmed.length > 160) return null;
  return trimmed;
}

export function createModsPorts(deps: {
  readonly db: HostDatabase;
  readonly authorize: (op: PolicyOp, actor: Actor, resource: PolicyResource) => PolicyDecision;
}): ModsPorts {
  const store = createModsStore(deps.db);

  return {
    moduleId: 'mods',

    listMods(actor) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const merged: InstalledModRecord[] = [];
      const seen = new Set<string>();
      for (const ownerId of actorOwnerIds(actor)) {
        for (const row of store.listForOwner(ownerId)) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          merged.push(row);
        }
      }
      return {
        ok: true,
        value: merged.toSorted((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso)),
      };
    },

    getModById(actor, modId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const id = assertId(modId);
      if (!id) return { ok: false, error: 'invalid-payload' };
      const record = store.getById(id);
      if (!record) return { ok: true, value: null };
      if (!actorOwns(actor, record.ownerUserId)) return { ok: false, error: 'not-authorized' };
      return { ok: true, value: record };
    },

    validatePackage(actor, bytes) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      if (!(bytes instanceof Uint8Array)) return { ok: false, error: 'invalid-payload' };
      const parsed = parseAndValidateStmodBytes(bytes, { forPhase1Import: true });
      return { ok: true, value: parsed.preview };
    },

    importPackage(actor, bytes) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      if (!(bytes instanceof Uint8Array)) return { ok: false, error: 'invalid-payload' };
      const parsed = parseAndValidateStmodBytes(bytes, { forPhase1Import: true });
      if (!parsed.ok) {
        return {
          ok: false,
          error: 'validation-failed',
          issues: parsed.preview.issues,
          preview: parsed.preview,
        };
      }
      const saved = store.upsert({
        ownerUserId: actor.actorId,
        manifest: parsed.manifest,
        payloadJson: parsed.payloadJson,
        archiveSha256: parsed.archiveSha256,
        byteSize: parsed.byteSize,
        source: 'local-stmod',
      });
      return { ok: true, value: saved };
    },

    setModEnabled(actor, modId, enabled) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const id = assertId(modId);
      if (!id || typeof enabled !== 'boolean') return { ok: false, error: 'invalid-payload' };
      const existing = store.getById(id);
      if (!existing) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, existing.ownerUserId)) return { ok: false, error: 'not-authorized' };
      const updated = store.setEnabled(id, existing.ownerUserId, enabled);
      if (!updated) return { ok: false, error: 'not-found' };
      return { ok: true, value: updated };
    },

    deleteMod(actor, modId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const id = assertId(modId);
      if (!id) return { ok: false, error: 'invalid-payload' };
      const existing = store.getById(id);
      if (!existing) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, existing.ownerUserId)) return { ok: false, error: 'not-authorized' };
      const deleted = store.delete(id, existing.ownerUserId);
      if (!deleted) return { ok: false, error: 'not-found' };
      return { ok: true, value: { deleted: true } };
    },

    listSagaActivations(actor, sagaProjectId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const projectId = assertId(sagaProjectId);
      if (!projectId) return { ok: false, error: 'invalid-payload' };
      const decision = deps.authorize('player.project.read', actor, { projectId });
      if (!decision.allow) return { ok: false, error: 'not-authorized' };
      return { ok: true, value: store.listSagaActivations(projectId) };
    },

    setSagaModActivation(actor, sagaProjectId, modId, enabled) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const projectId = assertId(sagaProjectId);
      const safeModId = assertId(modId);
      if (!projectId || !safeModId || typeof enabled !== 'boolean') {
        return { ok: false, error: 'invalid-payload' };
      }
      const decision = deps.authorize('session.gm', actor, { projectId });
      if (!decision.allow) return { ok: false, error: 'not-authorized' };
      const mod = store.getById(safeModId);
      if (!mod) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, mod.ownerUserId)) return { ok: false, error: 'not-authorized' };
      const saved = store.setSagaActivation({
        ownerUserId: mod.ownerUserId,
        sagaProjectId: projectId,
        modId: safeModId,
        enabled,
        updatedByUserId: actor.actorId,
      });
      return { ok: true, value: saved };
    },
  };
}

export function createModsPortsStub(): ModsPorts {
  const unavailable = () => ({ ok: false as const, error: 'store-unavailable' as const });
  return {
    moduleId: 'mods',
    listMods: unavailable,
    getModById: unavailable,
    validatePackage: unavailable,
    importPackage: unavailable,
    setModEnabled: unavailable,
    deleteMod: unavailable,
    listSagaActivations: unavailable,
    setSagaModActivation: unavailable,
  };
}
