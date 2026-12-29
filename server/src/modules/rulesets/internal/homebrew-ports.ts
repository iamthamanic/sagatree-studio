/**
 * Homebrew host module ports — owner-scoped drafts, immutable releases, saga bindings (HB-01).
 * Location: server/src/modules/rulesets/internal/homebrew-ports.ts
 *
 * Security invariants:
 *   - Private by default: only owner (+ linked solo actor IDs) may read/write/delete/release drafts.
 *   - Client-claimed roles / ownerUserId are ignored.
 *   - Releases are immutable snapshots validated fail-closed via validateHomebrewPack.
 *   - Saga release decisions require PolicyService authorize('session.gm', actor, { projectId }).
 */
import type { Actor } from '../../identity/index.ts';
import type { PolicyDecision, PolicyOp, PolicyResource } from '../../permissions/index.ts';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  DEFAULT_TEST_CHARACTERS,
  DEFAULT_TEST_WORLD_PROFILES,
  HOMEBREW_MAX_PAYLOAD_BYTES,
  HOMEBREW_PACK_SCHEMA_VERSION,
  SAGATREE_CORE_CATALOG_V01,
  evaluateHomebrewEntryPreview,
  utf8ByteLength,
  validateHomebrewPack,
  type HomebrewEntry,
  type HomebrewPackManifest,
  type HomebrewPackRecord,
  type HomebrewPackReleaseRecord,
  type HomebrewPreviewResult,
  type HomebrewSagaReleaseRecord,
  type HomebrewSagaReleaseStatus,
  type HomebrewTestCharacter,
  type HomebrewTestWorldProfile,
  type HomebrewValidationIssue,
  type ImportedCoreCatalog,
} from '../../../../../src/domains/homebrew/index.ts';
import { createHomebrewStore } from './homebrew-store.ts';

export type HomebrewPortError =
  | 'missing-actor'
  | 'not-authorized'
  | 'not-found'
  | 'invalid-payload'
  | 'payload-too-large'
  | 'validation-failed'
  | 'conflict'
  | 'store-unavailable';

export type HomebrewResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: HomebrewPortError;
      readonly issues?: readonly HomebrewValidationIssue[];
      readonly detail?: string;
    };

export interface CreateHomebrewPackInput {
  readonly name: string;
  readonly description?: string;
  readonly rulesetKey?: string;
  readonly rulesetVersionRange?: string;
  readonly author?: string;
  readonly license?: string;
  readonly attribution?: string;
  readonly origin?: HomebrewPackManifest['origin'];
  readonly dependencies?: HomebrewPackManifest['dependencies'];
  readonly entries?: readonly HomebrewEntry[];
}

export interface UpdateHomebrewPackDraftInput {
  readonly packId: string;
  readonly expectedDraftVersion?: number;
  readonly name?: string;
  readonly description?: string;
  readonly rulesetKey?: string;
  readonly rulesetVersionRange?: string;
  readonly author?: string;
  readonly license?: string;
  readonly attribution?: string;
  readonly origin?: HomebrewPackManifest['origin'];
  readonly dependencies?: HomebrewPackManifest['dependencies'];
  readonly entries?: readonly HomebrewEntry[];
}

export interface HomebrewPreviewRollInput {
  readonly packId: string;
  readonly entryId: string;
  readonly characterId?: string;
  readonly character?: HomebrewTestCharacter;
  readonly worldProfileId?: string;
  readonly worldProfile?: HomebrewTestWorldProfile;
  readonly targetResistance?: number;
  readonly usedCount?: number;
  readonly d20Natural?: number;
  readonly damageRolls?: readonly number[];
  readonly situationalConfirmed?: boolean;
  readonly mode?: 'normal' | 'advantage' | 'disadvantage';
  readonly learnedEntryIds?: readonly string[];
}

export interface HomebrewSagaReleaseActionInput {
  readonly sagaProjectId: string;
  readonly packId: string;
  readonly releaseVersion: number;
  readonly status: HomebrewSagaReleaseStatus;
  readonly decisionNote?: string;
}

export interface HomebrewPorts {
  readonly getCoreCatalog: (actor: Actor) => HomebrewResult<ImportedCoreCatalog>;
  readonly listPacks: (actor: Actor) => HomebrewResult<readonly HomebrewPackRecord[]>;
  readonly getPack: (actor: Actor, packId: string) => HomebrewResult<HomebrewPackRecord>;
  readonly createPack: (actor: Actor, input: CreateHomebrewPackInput) => HomebrewResult<HomebrewPackRecord>;
  readonly updateDraft: (actor: Actor, input: UpdateHomebrewPackDraftInput) => HomebrewResult<HomebrewPackRecord>;
  readonly deletePack: (actor: Actor, packId: string) => HomebrewResult<{ readonly id: string }>;
  readonly createRelease: (
    actor: Actor,
    input: { readonly packId: string; readonly releaseNotes?: string },
  ) => HomebrewResult<HomebrewPackReleaseRecord>;
  readonly listReleases: (actor: Actor, packId: string) => HomebrewResult<readonly HomebrewPackReleaseRecord[]>;
  readonly getRelease: (
    actor: Actor,
    packId: string,
    version: number,
  ) => HomebrewResult<HomebrewPackReleaseRecord>;
  readonly evaluatePreviewRoll: (
    actor: Actor,
    input: HomebrewPreviewRollInput,
  ) => HomebrewResult<HomebrewPreviewResult>;
  readonly listSagaReleases: (
    actor: Actor,
    sagaProjectId: string,
  ) => HomebrewResult<readonly HomebrewSagaReleaseRecord[]>;
  readonly setSagaRelease: (
    actor: Actor,
    input: HomebrewSagaReleaseActionInput,
  ) => HomebrewResult<HomebrewSagaReleaseRecord>;
}

type AuthorizeFn = (op: PolicyOp, actor: Actor, resource?: PolicyResource) => PolicyDecision;

function requireActor(actor: Actor | null | undefined): actor is Actor {
  return Boolean(actor?.actorId);
}

function actorIdentityList(actor: Actor): readonly string[] {
  const linked =
    'linkedSoloActorIds' in actor &&
    Array.isArray((actor as { linkedSoloActorIds?: readonly string[] }).linkedSoloActorIds)
      ? (actor as { linkedSoloActorIds?: readonly string[] }).linkedSoloActorIds
      : [];
  return [actor.actorId, ...linked.filter((id) => typeof id === 'string' && id.length > 0)];
}

function actorOwns(actor: Actor, ownerUserId: string): boolean {
  return actorIdentityList(actor).includes(ownerUserId);
}

function hasBlockingSecurityIssues(issues: readonly HomebrewValidationIssue[]): boolean {
  return issues.some(
    (issue) =>
      issue.code === 'forbidden_script_content' ||
      issue.code === 'forbidden_prototype_key' ||
      issue.code === 'payload_too_large' ||
      issue.code === 'max_depth_exceeded' ||
      issue.code === 'too_many_entries' ||
      issue.code === 'unsupported_schema_version' ||
      issue.code === 'unknown_ruleset' ||
      issue.code === 'malformed_entry_shape' ||
      issue.code === 'malformed_effect_shape',
  );
}

export function createHomebrewPorts(deps: {
  readonly db: HostDatabase;
  readonly authorize: AuthorizeFn;
}): HomebrewPorts {
  const store = createHomebrewStore(deps.db);
  const { authorize } = deps;

  return {
    getCoreCatalog(actor) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      return { ok: true, value: SAGATREE_CORE_CATALOG_V01 };
    },

    listPacks(actor) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      return { ok: true, value: store.listPacksForOwners(actorIdentityList(actor)) };
    },

    getPack(actor, packId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const raw = store.findPackRaw(packId);
      if (!raw) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, raw.ownerUserId)) return { ok: false, error: 'not-authorized' };
      const record = store.getPack(raw.id);
      if (!record) return { ok: false, error: 'not-found' };
      return { ok: true, value: record };
    },

    createPack(actor, input) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const name = typeof input?.name === 'string' ? input.name.trim() : '';
      if (!name) return { ok: false, error: 'invalid-payload', detail: 'Pack name is required.' };
      const rulesetKey = typeof input.rulesetKey === 'string' && input.rulesetKey.trim()
        ? input.rulesetKey.trim()
        : 'sagatree-core';
      const entries = Array.isArray(input.entries) ? input.entries : [];

      const previewManifest: HomebrewPackManifest = {
        packId: 'pack-pending-validation',
        publicId: 'HB-A2B3C',
        schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
        contentVersion: 1,
        rulesetKey,
        rulesetVersionRange: input.rulesetVersionRange?.trim() || '>=1.0.0 <2.0.0',
        name,
        description: typeof input.description === 'string' ? input.description.slice(0, 2000) : '',
        author: typeof input.author === 'string' && input.author.trim() ? input.author.trim() : actor.actorId,
        license: typeof input.license === 'string' && input.license.trim() ? input.license.trim() : 'Private',
        attribution: typeof input.attribution === 'string' ? input.attribution.slice(0, 2000) : '',
        origin: input.origin ?? { kind: 'original' },
        dependencies: Array.isArray(input.dependencies) ? input.dependencies : [],
        checksum: '',
      };

      const bytes = utf8ByteLength(JSON.stringify({ manifest: previewManifest, entries }));
      if (bytes > HOMEBREW_MAX_PAYLOAD_BYTES) {
        return { ok: false, error: 'payload-too-large', detail: `Payload exceeds ${HOMEBREW_MAX_PAYLOAD_BYTES} bytes.` };
      }

      const validation = validateHomebrewPack({ manifest: previewManifest, entries });
      if (hasBlockingSecurityIssues(validation.issues)) {
        return { ok: false, error: 'validation-failed', issues: validation.issues };
      }

      const created = store.insertPack({
        ownerUserId: actor.actorId,
        manifest: {
          schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
          rulesetKey,
          rulesetVersionRange: previewManifest.rulesetVersionRange,
          name: previewManifest.name,
          description: previewManifest.description,
          author: previewManifest.author,
          license: previewManifest.license,
          attribution: previewManifest.attribution,
          origin: previewManifest.origin,
          dependencies: previewManifest.dependencies,
        },
        entries,
      });
      return { ok: true, value: created };
    },

    updateDraft(actor, input) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const existing = store.getPack(input.packId);
      if (!existing) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, existing.ownerUserId)) return { ok: false, error: 'not-authorized' };

      const nextName =
        input.name !== undefined ? input.name.trim() : existing.manifest.name;
      if (!nextName) return { ok: false, error: 'invalid-payload', detail: 'Pack name is required.' };
      const nextEntries = Array.isArray(input.entries) ? input.entries : existing.entries;
      const nextManifestBase = {
        schemaVersion: HOMEBREW_PACK_SCHEMA_VERSION,
        contentVersion: existing.draftVersion + 1,
        rulesetKey: input.rulesetKey?.trim() || existing.manifest.rulesetKey,
        rulesetVersionRange: input.rulesetVersionRange?.trim() || existing.manifest.rulesetVersionRange,
        name: nextName,
        description:
          input.description !== undefined ? input.description.slice(0, 2000) : existing.manifest.description,
        author: input.author?.trim() || existing.manifest.author,
        license: input.license?.trim() || existing.manifest.license,
        attribution:
          input.attribution !== undefined ? input.attribution.slice(0, 2000) : existing.manifest.attribution,
        origin: input.origin ?? existing.manifest.origin,
        dependencies: Array.isArray(input.dependencies)
          ? input.dependencies
          : existing.manifest.dependencies,
      };

      const candidateManifest: HomebrewPackManifest = {
        ...nextManifestBase,
        packId: existing.id,
        publicId: existing.publicId,
        checksum: '',
      };

      const bytes = utf8ByteLength(JSON.stringify({ manifest: candidateManifest, entries: nextEntries }));
      if (bytes > HOMEBREW_MAX_PAYLOAD_BYTES) {
        return { ok: false, error: 'payload-too-large' };
      }

      const validation = validateHomebrewPack({ manifest: candidateManifest, entries: nextEntries });
      if (hasBlockingSecurityIssues(validation.issues)) {
        return { ok: false, error: 'validation-failed', issues: validation.issues };
      }

      const updated = store.updateDraft({
        packId: existing.id,
        expectedDraftVersion: input.expectedDraftVersion,
        manifest: nextManifestBase,
        entries: nextEntries,
      });
      if (!updated.ok) return { ok: false, error: updated.error };
      return { ok: true, value: updated.record };
    },

    deletePack(actor, packId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const raw = store.findPackRaw(packId);
      if (!raw) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, raw.ownerUserId)) return { ok: false, error: 'not-authorized' };
      if (!store.deletePack(raw.id)) return { ok: false, error: 'not-found' };
      return { ok: true, value: { id: raw.id } };
    },

    createRelease(actor, input) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const existing = store.getPack(input.packId);
      if (!existing) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, existing.ownerUserId)) return { ok: false, error: 'not-authorized' };

      const validation = validateHomebrewPack({
        manifest: existing.manifest,
        entries: existing.entries,
      });
      if (!validation.canRelease) {
        return { ok: false, error: 'validation-failed', issues: validation.issues };
      }

      const release = store.createImmutableRelease({
        packId: existing.id,
        releasedByUserId: actor.actorId,
        releaseNotes: typeof input.releaseNotes === 'string' ? input.releaseNotes.slice(0, 1000) : '',
      });
      if (!release) return { ok: false, error: 'not-found' };
      return { ok: true, value: release };
    },

    listReleases(actor, packId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const raw = store.findPackRaw(packId);
      if (!raw) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, raw.ownerUserId)) return { ok: false, error: 'not-authorized' };
      return { ok: true, value: store.listReleases(raw.id) };
    },

    getRelease(actor, packId, version) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const raw = store.findPackRaw(packId);
      if (!raw) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, raw.ownerUserId)) return { ok: false, error: 'not-authorized' };
      const release = store.getRelease(raw.id, version);
      if (!release) return { ok: false, error: 'not-found' };
      return { ok: true, value: release };
    },

    evaluatePreviewRoll(actor, input) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const existing = store.getPack(input.packId);
      if (!existing) return { ok: false, error: 'not-found' };
      if (!actorOwns(actor, existing.ownerUserId)) return { ok: false, error: 'not-authorized' };

      const baseCharacter =
        input.character ??
        DEFAULT_TEST_CHARACTERS.find((c) => c.id === input.characterId) ??
        DEFAULT_TEST_CHARACTERS[0]!;
      const character: HomebrewTestCharacter =
        input.learnedEntryIds !== undefined
          ? { ...baseCharacter, learnedEntryIds: input.learnedEntryIds }
          : baseCharacter;

      const worldProfile =
        input.worldProfile ??
        DEFAULT_TEST_WORLD_PROFILES.find((w) => w.id === input.worldProfileId) ??
        DEFAULT_TEST_WORLD_PROFILES[0]!;

      const result = evaluateHomebrewEntryPreview({
        pack: { manifest: existing.manifest, entries: existing.entries },
        entryId: input.entryId,
        character,
        worldProfile,
        targetResistance: input.targetResistance,
        usedCount: input.usedCount,
        d20Natural: input.d20Natural,
        damageRolls: input.damageRolls,
        situationalConfirmed: input.situationalConfirmed,
        mode: input.mode,
      });
      return { ok: true, value: result };
    },

    listSagaReleases(actor, sagaProjectId) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const decision = authorize('session.gm', actor, { projectId: sagaProjectId });
      if (!decision.allow) {
        const readDecision = authorize('player.project.read', actor, { projectId: sagaProjectId });
        if (!readDecision.allow) return { ok: false, error: 'not-authorized' };
      }
      return { ok: true, value: store.listSagaReleases(sagaProjectId) };
    },

    setSagaRelease(actor, input) {
      if (!requireActor(actor)) return { ok: false, error: 'missing-actor' };
      const pack = store.findPackRaw(input.packId);
      if (!pack) return { ok: false, error: 'not-found' };

      const release = store.getRelease(pack.id, input.releaseVersion);
      if (!release) return { ok: false, error: 'not-found' };

      if (input.status === 'proposed') {
        if (!actorOwns(actor, pack.ownerUserId)) {
          return { ok: false, error: 'not-authorized' };
        }
        // Require verified membership or GM access on the target saga before creating/updating a binding.
        const gmAccess = authorize('session.gm', actor, { projectId: input.sagaProjectId });
        const memberAccess = gmAccess.allow
          ? gmAccess
          : authorize('player.project.read', actor, { projectId: input.sagaProjectId });
        if (!memberAccess.allow) {
          return { ok: false, error: 'not-authorized' };
        }
        // Prevent a non-GM pack owner (e.g. former or regular member) from resetting an approved binding.
        const existingBinding = store
          .listSagaReleases(input.sagaProjectId)
          .find((binding) => binding.packId === pack.id);
        if (existingBinding && existingBinding.status === 'approved' && !gmAccess.allow) {
          return { ok: false, error: 'conflict', detail: 'Approved binding can only be changed by the GM.' };
        }
        const saved = store.upsertSagaRelease({
          sagaProjectId: input.sagaProjectId,
          packId: pack.id,
          releaseVersion: input.releaseVersion,
          status: 'proposed',
          decisionNote: (input.decisionNote ?? '').slice(0, 500),
          proposedByUserId: actor.actorId,
          decidedByUserId: null,
        });
        if (!saved) return { ok: false, error: 'not-found' };
        return { ok: true, value: saved };
      }

      // Approve / reject / revoke strictly require verified GM authority via PolicyService.
      const decision = authorize('session.gm', actor, { projectId: input.sagaProjectId });
      if (!decision.allow) {
        return { ok: false, error: 'not-authorized' };
      }

      // Prevent probing arbitrary foreign private packs: non-owner GM may only decide
      // on a pack that has already been proposed (or previously bound) for this saga.
      if (!actorOwns(actor, pack.ownerUserId)) {
        const existingBindings = store.listSagaReleases(input.sagaProjectId);
        const alreadyBound = existingBindings.some((binding) => binding.packId === pack.id);
        if (!alreadyBound) {
          return { ok: false, error: 'not-authorized' };
        }
      }

      const saved = store.upsertSagaRelease({
        sagaProjectId: input.sagaProjectId,
        packId: pack.id,
        releaseVersion: input.releaseVersion,
        status: input.status,
        decisionNote: (input.decisionNote ?? '').slice(0, 500),
        proposedByUserId: actor.actorId,
        decidedByUserId: actor.actorId,
      });
      if (!saved) return { ok: false, error: 'not-found' };
      return { ok: true, value: saved };
    },
  };
}

export function createHomebrewPortsStub(): HomebrewPorts {
  const unavailable = { ok: false as const, error: 'store-unavailable' as const };
  return {
    getCoreCatalog: () => unavailable,
    listPacks: () => unavailable,
    getPack: () => unavailable,
    createPack: () => unavailable,
    updateDraft: () => unavailable,
    deletePack: () => unavailable,
    createRelease: () => unavailable,
    listReleases: () => unavailable,
    getRelease: () => unavailable,
    evaluatePreviewRoll: () => unavailable,
    listSagaReleases: () => unavailable,
    setSagaRelease: () => unavailable,
  };
}
