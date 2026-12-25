/**
 * Library HTTP routes: characters, presets, adventure arcs, avatar artifacts.
 * Location: server/src/api/library/characters-routes.ts
 */
import type { Hono } from 'hono';
import { expandPortraitDisplayUrl, normalizePortraitStoragePath } from '../asset-routes.ts';
import { libraryActorIds, resolveLibraryActor, type LibraryHttpDeps } from './shared.ts';

function sheetClassRace(sheet: Readonly<Record<string, unknown>>): {
  classLabel: string;
  raceLabel: string;
} {
  const classLabel =
    (typeof sheet.class === 'string' && sheet.class) ||
    (typeof sheet.classLabel === 'string' && sheet.classLabel) ||
    (typeof sheet.archetype === 'string' && sheet.archetype) ||
    (typeof sheet.archetypeKey === 'string' && sheet.archetypeKey) ||
    '';
  const raceLabel =
    (typeof sheet.race === 'string' && sheet.race) ||
    (typeof sheet.raceLabel === 'string' && sheet.raceLabel) ||
    (typeof sheet.species === 'string' && sheet.species) ||
    (typeof sheet.raceKey === 'string' && sheet.raceKey) ||
    '';
  return { classLabel, raceLabel };
}

function mapCharacterRow(
  row: {
    readonly id: string;
    readonly publicId: string;
    readonly name: string;
    readonly description: string;
    readonly level: number;
    readonly sheetStatus: string;
    readonly portraitStoragePath: string | null;
    readonly sheet: Readonly<Record<string, unknown>>;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly characterType: string;
  },
  origin: string,
) {
  const { classLabel, raceLabel } = sheetClassRace(row.sheet);
  return {
    id: row.id,
    publicId: row.publicId,
    name: row.name,
    description: row.description,
    class: classLabel,
    race: raceLabel,
    level: row.level,
    sheetStatus: row.sheetStatus === 'draft' ? 'incomplete' : row.sheetStatus,
    portraitUrl: expandPortraitDisplayUrl(row.portraitStoragePath, origin),
    sheet: row.sheet,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** CUT-08 — FE CharacterPresetDto / Vm wire shape. */
function mapPresetProduct(row: {
  readonly id: string;
  readonly ownerUserId: string;
  readonly displayName: string;
  readonly rulesetKey: string;
  readonly origin: 'user' | 'system';
  readonly sourceCharacterId: string | null;
  readonly sourceCharacterMissing: boolean;
  readonly published: boolean;
  readonly versions: readonly {
    readonly level: number;
    readonly snapshot: Readonly<Record<string, unknown>>;
    readonly created_at: string;
  }[];
  readonly createdAt: string;
  readonly updatedAt: string;
}) {
  return {
    id: row.id,
    owner_user_id: row.ownerUserId,
    display_name: row.displayName,
    ruleset_key: row.rulesetKey,
    origin: row.origin,
    source_character_id: row.sourceCharacterId,
    source_character_missing: row.sourceCharacterMissing,
    published: row.published,
    versions: row.versions,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

function presetProductErrorStatus(error: string): 400 | 403 | 404 | 409 | 422 | 503 {
  if (error === 'store-unavailable') return 503;
  if (error === 'not-authorized') return 403;
  if (error === 'not-found') return 404;
  if (error === 'invalid-character-id' || error === 'invalid-preset-id') return 422;
  if (/bereits eine Preset-Version|bereits ein Preset/i.test(error)) return 409;
  return 400;
}

/** CUT-11 — FE AvatarArtifactV2 wire shape. */
function mapAvatarArtifact(row: {
  readonly artifactId: string;
  readonly ownerUserId: string;
  readonly characterId: string | null;
  readonly origin: string;
  readonly assetKey: string;
  readonly storagePath: string;
  readonly format: string;
  readonly analysisStatus: string;
  readonly materializationStatus: string;
  readonly isActive: boolean;
  readonly schemaVersion: 2;
  readonly importAssetId: string | null;
  readonly generateJobId: string | null;
  readonly templateId: string | null;
  readonly providerId: string | null;
  readonly idempotencyKey: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}) {
  return {
    contractVersion: 'SagaTreeAvatarArtifactV2',
    artifactId: row.artifactId,
    ownerUserId: row.ownerUserId,
    characterId: row.characterId,
    source: {
      origin: row.origin,
      importAssetId: row.importAssetId ?? undefined,
      generateJobId: row.generateJobId ?? undefined,
      templateId: row.templateId ?? undefined,
      providerId: row.providerId ?? undefined,
    },
    asset: {
      assetKey: row.assetKey,
      storagePath: row.storagePath,
      format: row.format,
    },
    analysisStatus: row.analysisStatus,
    materializationStatus: row.materializationStatus,
    isActive: row.isActive,
    schemaVersion: 2 as const,
    idempotencyKey: row.idempotencyKey ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function avatarArtifactErrorStatus(error: string): 400 | 403 | 404 | 422 | 503 {
  if (error === 'store-unavailable') return 503;
  if (error === 'not-authorized' || error === 'foreign-character-owner') return 403;
  if (error === 'not-found') return 404;
  if (
    error === 'invalid-artifact-id' ||
    error === 'invalid-asset-key' ||
    error === 'invalid-storage-path' ||
    error === 'invalid-origin' ||
    error === 'invalid-format' ||
    error === 'asset-key-owner-mismatch' ||
    error === 'analysis-escalation-forbidden' ||
    error === 'analysis-not-authoritative'
  ) {
    return 422;
  }
  return 400;
}

export function mountLibraryCharacterRoutes(app: Hono, deps: LibraryHttpDeps): void {
  app.get('/api/v1/library/characters', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character) {
      return c.json({ characters: [] }, 200);
    }
    // MIG-015: Dornhain pregens are seeded under the host solo actor; honor links.
    const byId = new Map<string, ReturnType<typeof mapCharacterRow>>();
    const origin = new URL(c.req.url).origin;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const listed = deps.character.listOwnedCharacters(ownerId);
      if (!listed.ok) {
        return c.json({ error: listed.error }, listed.error === 'store-unavailable' ? 503 : 400);
      }
      for (const row of listed.value) {
        if (row.characterType !== 'pc') continue;
        byId.set(row.id, mapCharacterRow(row, origin));
      }
    }
    return c.json({ characters: [...byId.values()] }, 200);
  });

  app.post('/api/v1/library/characters', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
    const name = typeof record.name === 'string' ? record.name : '';
    const description = typeof record.description === 'string' ? record.description : '';
    const classLabel = typeof record.class === 'string' ? record.class : '';
    const raceLabel = typeof record.race === 'string' ? record.race : '';
    const level = typeof record.level === 'number' ? record.level : 1;
    const sheet =
      record.sheet && typeof record.sheet === 'object' && !Array.isArray(record.sheet)
        ? (record.sheet as Record<string, unknown>)
        : {
            class: classLabel,
            race: raceLabel,
            classLabel,
            raceLabel,
            attributes: record.attributes,
            skills: record.skills,
            sagatreeProfile: record.sagatreeProfile ?? record.sagatree_profile,
            notes: record.notes,
            appearance: record.appearance,
            inventory: record.inventory,
          };
    // Host sheet completeness gate is stricter than FE create — default draft unless
    // the client explicitly marks complete (editor save with full sheet).
    const sheetStatus =
      record.sheet_status === 'complete'
        ? 'complete'
        : record.sheet_status === 'incomplete'
          ? 'incomplete'
          : 'draft';
    const created = deps.character.createOwnedCharacter(actorResult.actor.actorId, {
      name,
      description,
      level,
      sheetStatus,
      sheet,
      characterType: 'pc',
    });
    if (!created.ok) {
      return c.json(
        { error: created.error },
        created.error === 'store-unavailable' ? 503 : 400,
      );
    }
    return c.json({ character: mapCharacterRow(created.value, new URL(c.req.url).origin) }, 201);
  });

  app.get('/api/v1/library/characters/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const id = c.req.param('id');
    let found: ReturnType<typeof mapCharacterRow> | null = null;
    let lastError: string | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const got = deps.character.getOwnedCharacter(ownerId, id);
      if (!got.ok) {
        lastError = got.error;
        continue;
      }
      if (got.value) {
        found = mapCharacterRow(got.value, new URL(c.req.url).origin);
        break;
      }
    }
    if (!found) {
      if (lastError === 'not-authorized') {
        return c.json({ error: 'not-authorized' }, 403);
      }
      return c.json({ error: 'not-found' }, 404);
    }
    return c.json({ character: found }, 200);
  });

  app.patch('/api/v1/library/characters/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
    const id = c.req.param('id');
    const portraitRaw =
      'portrait_url' in record
        ? record.portrait_url
        : 'portraitStoragePath' in record
          ? record.portraitStoragePath
          : undefined;
    const portraitNorm = normalizePortraitStoragePath(
      actorResult.actor,
      portraitRaw,
      deps.assets,
    );
    if (!portraitNorm.ok) {
      return c.json({ error: portraitNorm.error }, 400);
    }
    let updated: ReturnType<NonNullable<LibraryHttpDeps['character']>['updateOwnedCharacter']> | null =
      null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.updateOwnedCharacter(ownerId, id, {
        name: record.name,
        description: record.description,
        level: record.level,
        sheetStatus: record.sheet_status ?? record.sheetStatus,
        sheet: record.sheet,
        portraitStoragePath: portraitNorm.value,
        characterType: 'pc',
      });
      if (attempt.ok) {
        updated = attempt;
        break;
      }
      // Try linked solo owner when remote id is not the row owner.
      if (attempt.error !== 'not-authorized' && attempt.error !== 'not-found') {
        updated = attempt;
        break;
      }
      updated = attempt;
    }
    if (!updated || !updated.ok) {
      const err = updated && !updated.ok ? updated.error : 'not-found';
      return c.json(
        { error: err },
        err === 'not-authorized'
          ? 403
          : err === 'not-found'
            ? 404
            : err === 'store-unavailable'
              ? 503
              : 400,
      );
    }
    return c.json({ character: mapCharacterRow(updated.value, new URL(c.req.url).origin) }, 200);
  });

  app.delete('/api/v1/library/characters/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const id = c.req.param('id');
    // MIG-015: solo-seeded rows (e.g. Test Held) delete under linked solo owner id.
    let deleted: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['deleteOwnedCharacter']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.deleteOwnedCharacter(ownerId, id);
      if (attempt.ok) {
        deleted = attempt;
        break;
      }
      if (attempt.error !== 'not-authorized' && attempt.error !== 'not-found') {
        deleted = attempt;
        break;
      }
      deleted = attempt;
    }
    if (!deleted || !deleted.ok) {
      const err = deleted && !deleted.ok ? deleted.error : 'not-found';
      return c.json(
        { error: err },
        err === 'not-authorized' ? 403 : err === 'not-found' ? 404 : 400,
      );
    }
    return c.json({ ok: true, id: deleted.value.id }, 200);
  });

  /** CUT-08 — list owner user character presets. */
  app.get('/api/v1/library/character-presets', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.listUserPresets) {
      return c.json({ presets: [] }, 200);
    }
    const byId = new Map<string, ReturnType<typeof mapPresetProduct>>();
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const listed = deps.character.listUserPresets(ownerId);
      if (!listed.ok) {
        return c.json(
          { error: listed.error },
          listed.error === 'store-unavailable' ? 503 : 400,
        );
      }
      for (const row of listed.value) {
        byId.set(row.id, mapPresetProduct(row));
      }
    }
    return c.json({ presets: [...byId.values()] }, 200);
  });

  /** CUT-08 — preset linked to a source character (or null). */
  app.get('/api/v1/library/character-presets/by-character/:characterId', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.getPresetForCharacter) {
      return c.json({ preset: null }, 200);
    }
    const characterId = c.req.param('characterId');
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const got = deps.character.getPresetForCharacter(ownerId, characterId);
      if (!got.ok) {
        return c.json({ error: got.error }, presetProductErrorStatus(got.error));
      }
      if (got.value) {
        return c.json({ preset: mapPresetProduct(got.value) }, 200);
      }
    }
    return c.json({ preset: null }, 200);
  });

  /** CUT-08 — create preset from owned character snapshot. */
  app.post('/api/v1/library/character-presets', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.createPresetFromCharacter) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const displayName = typeof record.displayName === 'string' ? record.displayName : '';
    const rulesetKey = typeof record.rulesetKey === 'string' ? record.rulesetKey : '';
    const sourceCharacterId =
      typeof record.sourceCharacterId === 'string' ? record.sourceCharacterId : '';
    const snapshot =
      record.snapshot && typeof record.snapshot === 'object' && !Array.isArray(record.snapshot)
        ? (record.snapshot as Record<string, unknown>)
        : null;
    if (!snapshot) {
      return c.json({ error: 'invalid-snapshot' }, 400);
    }
    // MIG-015: linked solo-owned characters are listed under libraryActorIds — create
    // under the same owner that actually owns the source character.
    let created: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['createPresetFromCharacter']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.createPresetFromCharacter(ownerId, {
        displayName,
        rulesetKey,
        sourceCharacterId,
        snapshot,
      });
      if (attempt.ok) {
        created = attempt;
        break;
      }
      if (
        attempt.error !== 'not-found' &&
        attempt.error !== 'not-authorized' &&
        !/bereits ein Preset/i.test(attempt.error)
      ) {
        created = attempt;
        break;
      }
      created = attempt;
    }
    if (!created || !created.ok) {
      const err = created && !created.ok ? created.error : 'not-found';
      return c.json({ error: err }, presetProductErrorStatus(err));
    }
    return c.json({ preset: mapPresetProduct(created.value) }, 201);
  });

  /** CUT-08 — append level version (publish revision). */
  app.post('/api/v1/library/character-presets/:id/versions', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.releasePresetVersion) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const snapshot =
      record.snapshot && typeof record.snapshot === 'object' && !Array.isArray(record.snapshot)
        ? (record.snapshot as Record<string, unknown>)
        : null;
    if (!snapshot) {
      return c.json({ error: 'invalid-snapshot' }, 400);
    }
    const presetId = c.req.param('id');
    let released: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['releasePresetVersion']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.releasePresetVersion(ownerId, presetId, snapshot);
      if (attempt.ok) {
        released = attempt;
        break;
      }
      if (attempt.error !== 'not-found' && attempt.error !== 'not-authorized') {
        released = attempt;
        break;
      }
      released = attempt;
    }
    if (!released || !released.ok) {
      const err = released && !released.ok ? released.error : 'not-found';
      return c.json({ error: err }, presetProductErrorStatus(err));
    }
    return c.json({ preset: mapPresetProduct(released.value) }, 201);
  });

  /** CUT-08 — rename display name. */
  app.patch('/api/v1/library/character-presets/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.renamePreset) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const displayName = typeof record.displayName === 'string' ? record.displayName : '';
    const presetId = c.req.param('id');
    let renamed: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['renamePreset']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.renamePreset(ownerId, presetId, displayName);
      if (attempt.ok) {
        renamed = attempt;
        break;
      }
      if (attempt.error !== 'not-found' && attempt.error !== 'not-authorized') {
        renamed = attempt;
        break;
      }
      renamed = attempt;
    }
    if (!renamed || !renamed.ok) {
      const err = renamed && !renamed.ok ? renamed.error : 'not-found';
      return c.json({ error: err }, presetProductErrorStatus(err));
    }
    return c.json({ preset: mapPresetProduct(renamed.value) }, 200);
  });

  /** CUT-08 — duplicate (clears source character link). */
  app.post('/api/v1/library/character-presets/:id/duplicate', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.duplicatePreset) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const presetId = c.req.param('id');
    let duplicated: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['duplicatePreset']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.duplicatePreset(ownerId, presetId);
      if (attempt.ok) {
        duplicated = attempt;
        break;
      }
      if (attempt.error !== 'not-found' && attempt.error !== 'not-authorized') {
        duplicated = attempt;
        break;
      }
      duplicated = attempt;
    }
    if (!duplicated || !duplicated.ok) {
      const err = duplicated && !duplicated.ok ? duplicated.error : 'not-found';
      return c.json({ error: err }, presetProductErrorStatus(err));
    }
    return c.json({ preset: mapPresetProduct(duplicated.value) }, 201);
  });

  /** CUT-09 — list/sync adventure arcs for an owned character. */
  app.get('/api/v1/library/characters/:id/adventure-arcs', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.syncAndListAdventureArcs || !deps.project?.listMembershipsByCharacter) {
      return c.json({ arcs: [] }, 200);
    }
    const characterId = c.req.param('id');
    const memberships = deps.project.listMembershipsByCharacter(characterId);
    let listed: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['syncAndListAdventureArcs']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.syncAndListAdventureArcs(
        ownerId,
        characterId,
        memberships,
      );
      if (attempt.ok) {
        listed = attempt;
        break;
      }
      if (attempt.error !== 'not-found' && attempt.error !== 'not-authorized') {
        listed = attempt;
        break;
      }
      listed = attempt;
    }
    if (!listed || !listed.ok) {
      const err = listed && !listed.ok ? listed.error : 'not-found';
      return c.json(
        { error: err },
        err === 'not-authorized' ? 403 : err === 'not-found' ? 404 : 400,
      );
    }
    const arcs = listed.value.map((arc) => {
      const project = deps.project?.getProject(arc.projectId);
      const projectName =
        project?.ok === true ? project.value.title : 'Unbekanntes Abenteuer';
      const projectStatus =
        project?.ok === true ? project.value.status : null;
      const sessionCount =
        deps.sessionLookup?.countSessionsForProject(arc.projectId) ?? 0;
      return {
        id: arc.id,
        character_id: arc.characterId,
        project_id: arc.projectId,
        project_name: projectName,
        project_status: projectStatus,
        session_count: sessionCount,
        status: arc.status,
        started_at: arc.startedAt,
        ended_at: arc.endedAt,
        summary: arc.summary,
        developments: arc.developments,
        created_at: arc.createdAt,
        updated_at: arc.updatedAt,
      };
    });
    return c.json({ arcs }, 200);
  });

  /** CUT-09 — append development entry to owned arc. */
  app.post('/api/v1/library/adventure-arcs/:id/developments', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.appendAdventureDevelopment) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const kind = typeof record.kind === 'string' ? record.kind : '';
    const title = typeof record.title === 'string' ? record.title : '';
    const detail = typeof record.detail === 'string' ? record.detail : undefined;
    const meta =
      record.meta && typeof record.meta === 'object' && !Array.isArray(record.meta)
        ? (record.meta as Record<string, unknown>)
        : undefined;
    if (
      kind !== 'level' &&
      kind !== 'species-trait' &&
      kind !== 'skill' &&
      kind !== 'note'
    ) {
      return c.json({ error: 'Ungültige Entwicklungsart.' }, 400);
    }
    const arcId = c.req.param('id');
    let appended: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['appendAdventureDevelopment']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.appendAdventureDevelopment(ownerId, arcId, {
        kind,
        title,
        detail,
        meta,
      });
      if (attempt.ok) {
        appended = attempt;
        break;
      }
      if (attempt.error !== 'not-found' && attempt.error !== 'not-authorized') {
        appended = attempt;
        break;
      }
      appended = attempt;
    }
    if (!appended || !appended.ok) {
      const err = appended && !appended.ok ? appended.error : 'not-found';
      return c.json(
        { error: err },
        err === 'not-authorized' ? 403 : err === 'not-found' ? 404 : 400,
      );
    }
    const arc = appended.value;
    const project = deps.project?.getProject(arc.projectId);
    return c.json(
      {
        arc: {
          id: arc.id,
          character_id: arc.characterId,
          project_id: arc.projectId,
          project_name: project?.ok === true ? project.value.title : 'Unbenanntes Abenteuer',
          project_status: project?.ok === true ? project.value.status : null,
          session_count:
            deps.sessionLookup?.countSessionsForProject(arc.projectId) ?? 0,
          status: arc.status,
          started_at: arc.startedAt,
          ended_at: arc.endedAt,
          summary: arc.summary,
          developments: arc.developments,
          created_at: arc.createdAt,
          updated_at: arc.updatedAt,
        },
      },
      201,
    );
  });

  /** CUT-11 — list owner avatar artifacts. */
  app.get('/api/v1/library/avatar-artifacts', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.listAvatarArtifacts) {
      return c.json({ artifacts: [] }, 200);
    }
    const characterIdRaw = c.req.query('characterId');
    const options =
      characterIdRaw === undefined
        ? {}
        : characterIdRaw === '' || characterIdRaw === 'null'
          ? { characterId: null as string | null }
          : { characterId: characterIdRaw };
    const byId = new Map<string, ReturnType<typeof mapAvatarArtifact>>();
    let lastError: string | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const listed = deps.character.listAvatarArtifacts(ownerId, options);
      if (!listed.ok) {
        lastError = listed.error;
        if (listed.error === 'store-unavailable') {
          return c.json({ error: listed.error }, 503);
        }
        continue;
      }
      for (const row of listed.value) {
        byId.set(row.artifactId, mapAvatarArtifact(row));
      }
    }
    if (byId.size === 0 && lastError === 'store-unavailable') {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    return c.json({ artifacts: [...byId.values()] }, 200);
  });

  /** CUT-11 — get one owned avatar artifact. */
  app.get('/api/v1/library/avatar-artifacts/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.getAvatarArtifactById) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const artifactId = c.req.param('id');
    let sawUnavailable = false;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const got = deps.character.getAvatarArtifactById(ownerId, artifactId);
      if (!got.ok) {
        if (got.error === 'store-unavailable') sawUnavailable = true;
        continue;
      }
      if (got.value) {
        return c.json({ artifact: mapAvatarArtifact(got.value) }, 200);
      }
    }
    if (sawUnavailable) return c.json({ error: 'store-unavailable' }, 503);
    return c.json({ error: 'not-found' }, 404);
  });

  /** CUT-11 — create inactive avatar artifact (idempotent). */
  app.post('/api/v1/library/avatar-artifacts', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.createAvatarArtifact) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid-json' }, 400);
    }
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const source =
      record.source && typeof record.source === 'object' && !Array.isArray(record.source)
        ? (record.source as Record<string, unknown>)
        : {};
    const asset =
      record.asset && typeof record.asset === 'object' && !Array.isArray(record.asset)
        ? (record.asset as Record<string, unknown>)
        : {};
    const importAssetId =
      typeof source.importAssetId === 'string' ? source.importAssetId.trim() : '';
    const generateJobId =
      typeof source.generateJobId === 'string' ? source.generateJobId.trim() : '';
    const templateId = typeof source.templateId === 'string' ? source.templateId.trim() : '';
    // Derive provenance from verified source ids — never trust client origin labels.
    const origin: 'sagadrive' | 'import' | 'generate' | null = importAssetId
      ? 'import'
      : generateJobId
        ? 'generate'
        : templateId
          ? 'sagadrive'
          : null;
    if (!origin) {
      return c.json({ error: 'invalid-origin' }, 422);
    }
    const assetKey =
      typeof asset.assetKey === 'string'
        ? asset.assetKey
        : typeof record.assetKey === 'string'
          ? record.assetKey
          : '';
    const storagePath =
      typeof asset.storagePath === 'string'
        ? asset.storagePath
        : typeof record.storagePath === 'string'
          ? record.storagePath
          : '';
    const format =
      typeof asset.format === 'string'
        ? asset.format
        : typeof record.format === 'string'
          ? record.format
          : '';
    const artifactId =
      typeof record.artifactId === 'string'
        ? record.artifactId
        : typeof record.id === 'string'
          ? record.id
          : undefined;
    const characterId =
      record.characterId === null
        ? null
        : typeof record.characterId === 'string'
          ? record.characterId
          : undefined;
    const materializationStatus =
      typeof record.materializationStatus === 'string'
        ? record.materializationStatus
        : 'materialized';

    const retryable = new Set([
      'not-found',
      'not-authorized',
      'invalid-storage-path',
      'foreign-character-owner',
      'asset-key-owner-mismatch',
    ]);
    let created: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['createAvatarArtifact']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.createAvatarArtifact(ownerId, {
        artifactId,
        characterId,
        origin,
        assetKey,
        storagePath,
        format: format as 'vrm' | 'glb' | 'template',
        materializationStatus: materializationStatus as
          | 'draft'
          | 'materialized'
          | 'failed'
          | 'superseded',
        importAssetId: importAssetId || null,
        generateJobId: generateJobId || null,
        templateId: templateId || null,
        providerId: typeof source.providerId === 'string' ? source.providerId : null,
        idempotencyKey:
          typeof record.idempotencyKey === 'string' ? record.idempotencyKey : null,
      });
      if (attempt.ok) {
        created = attempt;
        break;
      }
      created = attempt;
      if (!retryable.has(attempt.error)) break;
    }
    if (!created || !created.ok) {
      const err = created && !created.ok ? created.error : 'create-failed';
      return c.json({ error: err }, avatarArtifactErrorStatus(err));
    }
    return c.json({ artifact: mapAvatarArtifact(created.value) }, 201);
  });

  /** CUT-11 — activate one owned artifact. */
  app.post('/api/v1/library/avatar-artifacts/:id/activate', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.activateAvatarArtifact) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const artifactId = c.req.param('id');
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const result = deps.character.activateAvatarArtifact(ownerId, artifactId);
      if (result.ok) {
        return c.json({ ok: true, artifact: mapAvatarArtifact(result.artifact) }, 200);
      }
      if (!/nicht gefunden|fremder Owner/i.test(result.reasonDe)) {
        return c.json({ ok: false, reasonDe: result.reasonDe }, 400);
      }
    }
    return c.json(
      { ok: false, reasonDe: 'Artefakt nicht gefunden oder fremder Owner.' },
      404,
    );
  });

  /** CUT-08 — delete owner user preset. */
  app.delete('/api/v1/library/character-presets/:id', async (c) => {
    const actorResult = await resolveLibraryActor(deps, c.req.raw.headers);
    if (!actorResult.ok) {
      return c.json({ error: actorResult.error }, actorResult.status);
    }
    if (!deps.character?.deletePreset) {
      return c.json({ error: 'store-unavailable' }, 503);
    }
    const presetId = c.req.param('id');
    let deleted: ReturnType<
      NonNullable<LibraryHttpDeps['character']>['deletePreset']
    > | null = null;
    for (const ownerId of libraryActorIds(actorResult.actor)) {
      const attempt = deps.character.deletePreset(ownerId, presetId);
      if (attempt.ok) {
        deleted = attempt;
        break;
      }
      if (attempt.error !== 'not-found' && attempt.error !== 'not-authorized') {
        deleted = attempt;
        break;
      }
      deleted = attempt;
    }
    if (!deleted || !deleted.ok) {
      const err = deleted && !deleted.ok ? deleted.error : 'not-found';
      return c.json({ error: err }, presetProductErrorStatus(err));
    }
    return c.json({ ok: true, id: deleted.value.id }, 200);
  });

}
