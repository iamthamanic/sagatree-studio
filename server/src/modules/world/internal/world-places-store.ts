/**
 * world_places + world_place_map_links persistence (RPC-WORLD-PLACES / #863)
 * + create/rename world node (RPC-WORLD-CREATE / #864).
 * Private — import only from world public API.
 * Location: server/src/modules/world/internal/world-places-store.ts
 *
 * Successor fix: saga membership required before party projection
 * (RPC-SEC-CROSS-SAGA-REVEAL).
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import { normalizeNamingStyleTags } from './world-settings.ts';
import {
  enforceParentEdge,
  loadLink,
  loadPlace,
  primaryMapId,
} from './world-places-db-helpers.ts';
import {
  archiveWorldNodeSubtreeOp,
  createWorldNodeWithMapsOp,
  deleteWorldNodeOp,
  duplicateWorldNodeOp,
  previewWorldNodeConsequencesOp,
  renameWorldNodeOp,
  reparentWorldNodeOp,
} from './world-places-node-ops.ts';
import {
  isKind,
  isStatus,
  isUsage,
  mapConstraintError,
  toLinkVm,
  toPlaceVm,
  type ArchiveWorldNodeSubtreeInput,
  type ArchiveWorldNodeSubtreeResult,
  type CreateWorldNodeInput,
  type CreateWorldNodeResult,
  type DeleteWorldNodeInput,
  type DeleteWorldNodeResult,
  type DuplicateWorldNodeInput,
  type DuplicateWorldNodeResult,
  type LinkRow,
  type PartyPlaceRow,
  type PlaceRow,
  type PreviewWorldNodeConsequencesInput,
  type PreviewWorldNodeConsequencesResult,
  type RenameWorldNodeInput,
  type ReparentWorldNodeInput,
  type ReparentWorldNodeResult,
  type UpsertWorldPlaceInput,
  type UpsertWorldPlaceMapLinkInput,
  type WorldPlaceMapLinkVm,
  type WorldPlaceVm,
} from './world-places-types.ts';

export type {
  ArchiveWorldNodeSubtreeInput,
  ArchiveWorldNodeSubtreeResult,
  CreateWorldNodeCreatedEntry,
  CreateWorldNodeInput,
  CreateWorldNodeResult,
  DeleteWorldNodeInput,
  DeleteWorldNodeResult,
  DuplicateWorldNodeCreatedEntry,
  DuplicateWorldNodeInput,
  DuplicateWorldNodeResult,
  PreviewWorldNodeConsequencesInput,
  PreviewWorldNodeConsequencesResult,
  RenameWorldNodeInput,
  ReparentWorldNodeInput,
  ReparentWorldNodeResult,
  UpsertWorldPlaceInput,
  UpsertWorldPlaceMapLinkInput,
  WorldPlaceKind,
  WorldPlaceMapLinkVm,
  WorldPlaceMapUsage,
  WorldPlaceStatus,
  WorldPlaceVm,
} from './world-places-types.ts';

export class WorldPlacesStore {
  readonly #db: HostDatabase;
  readonly #canAccessWorld: (actorIds: readonly string[], worldId: string) => boolean;
  readonly #resolveSagaProject: (worldId: string, sagaPublicId: string) => string | null;
  readonly #isActiveProjectMember: (projectId: string, actorIds: readonly string[]) => boolean;
  readonly #guardEdit = (actorIds: readonly string[], worldId: string): boolean =>
    this.worldExists(worldId) && this.canEditWorld(actorIds, worldId);

  constructor(
    db: HostDatabase,
    deps: {
      readonly canAccessWorld: (actorIds: readonly string[], worldId: string) => boolean;
      readonly resolveSagaProject: (worldId: string, sagaPublicId: string) => string | null;
      readonly isActiveProjectMember: (projectId: string, actorIds: readonly string[]) => boolean;
    },
  ) {
    this.#db = db;
    this.#canAccessWorld = deps.canAccessWorld;
    this.#resolveSagaProject = deps.resolveSagaProject;
    this.#isActiveProjectMember = deps.isActiveProjectMember;
  }

  isWorldOwner(actorIds: readonly string[], worldId: string): boolean {
    const ids = actorIds.filter((id) => typeof id === 'string' && id.length > 0);
    if (ids.length === 0) return false;
    const placeholders = ids.map(() => '?').join(',');
    const row = this.#db
      .prepare(`SELECT 1 AS ok FROM worlds WHERE id = ? AND owner_user_id IN (${placeholders})`)
      .get(worldId, ...ids) as { ok: number } | undefined;
    return Boolean(row);
  }

  canReadWorld(actorIds: readonly string[], worldId: string): boolean {
    if (this.isWorldOwner(actorIds, worldId)) return true;
    return this.#canAccessWorld(actorIds, worldId);
  }

  canEditWorld(actorIds: readonly string[], worldId: string): boolean {
    return this.isWorldOwner(actorIds, worldId);
  }

  worldExists(worldId: string): boolean {
    const row = this.#db.prepare(`SELECT 1 AS ok FROM worlds WHERE id = ?`).get(worldId) as
      | { ok: number }
      | undefined;
    return Boolean(row);
  }

  /**
   * Party path: empty saga → empty projection.
   * Resolved saga without membership → 42501 (RPC-SEC-CROSS-SAGA-REVEAL).
   */
  #resolveProjectForSaga(
    worldId: string,
    sagaPublicId: string | null | undefined,
    actorIds: readonly string[],
  ): { ok: true; projectId: string | null } | { ok: false; error: string } {
    const saga = typeof sagaPublicId === 'string' ? sagaPublicId.trim() : '';
    if (!saga) return { ok: true, projectId: null };
    const projectId = this.#resolveSagaProject(worldId, saga);
    if (!projectId) return { ok: false, error: '42501' };
    if (!this.#isActiveProjectMember(projectId, actorIds)) {
      return { ok: false, error: '42501' };
    }
    return { ok: true, projectId };
  }

  listPlaces(
    actorIds: readonly string[],
    worldProfileId: string,
    playerView: boolean,
    sagaPublicId: string | null | undefined,
  ): { ok: true; value: readonly WorldPlaceVm[] } | { ok: false; error: string } {
    const worldId = worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canReadWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const canEdit = this.canEditWorld(actorIds, worldId);
    const partyOnly = !canEdit || playerView === true;

    if (partyOnly) {
      const sagaResolved = this.#resolveProjectForSaga(worldId, sagaPublicId, actorIds);
      if (!sagaResolved.ok) return sagaResolved;
      const projectId = sagaResolved.projectId;
      if (!projectId) return { ok: true, value: [] };

      const rows = this.#db
        .prepare(
          `SELECT p.id, p.world_profile_id, p.parent_place_id, p.kind, p.name, p.description,
                  p.status, p.seed_key, p.sort_order, p.revision, p.naming_style_tags_json,
                  b.reveal AS binding_reveal, b.asset_id AS binding_asset_id
           FROM world_places p
           INNER JOIN saga_asset_bindings b
             ON b.world_place_id = p.id
            AND b.project_id = ?
            AND b.asset_kind = 'location'
            AND b.reveal = 'party'
           WHERE p.world_profile_id = ?
             AND p.status <> 'archived'
           ORDER BY p.sort_order, p.name`,
        )
        .all(projectId, worldId) as PartyPlaceRow[];

      return {
        ok: true,
        value: rows.map((r) =>
          toPlaceVm(r, { reveal: r.binding_reveal, assetId: r.binding_asset_id }),
        ),
      };
    }

    const rows = this.#db
      .prepare(
        `SELECT id, world_profile_id, parent_place_id, kind, name, description,
                status, seed_key, sort_order, revision, naming_style_tags_json
         FROM world_places
         WHERE world_profile_id = ?
           AND status <> 'archived'
         ORDER BY sort_order, name`,
      )
      .all(worldId) as PlaceRow[];
    return { ok: true, value: rows.map((r) => toPlaceVm(r)) };
  }

  listMapLinks(
    actorIds: readonly string[],
    worldProfileId: string,
    playerView: boolean,
    sagaPublicId: string | null | undefined,
  ): { ok: true; value: readonly WorldPlaceMapLinkVm[] } | { ok: false; error: string } {
    const worldId = worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canReadWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const canEdit = this.canEditWorld(actorIds, worldId);
    const partyOnly = !canEdit || playerView === true;

    if (partyOnly) {
      const sagaResolved = this.#resolveProjectForSaga(worldId, sagaPublicId, actorIds);
      if (!sagaResolved.ok) return sagaResolved;
      const projectId = sagaResolved.projectId;
      if (!projectId) return { ok: true, value: [] };

      // Align with listPlaces party path: never project links for archived places.
      const rows = this.#db
        .prepare(
          `SELECT l.id, l.world_profile_id, l.place_id, l.map_id, l.usage, l.feature_id, l.anchor
           FROM world_place_map_links l
           INNER JOIN world_places p
             ON p.id = l.place_id
            AND p.status <> 'archived'
           INNER JOIN saga_asset_bindings b
             ON b.world_place_id = l.place_id
            AND b.project_id = ?
            AND b.asset_kind = 'location'
            AND b.reveal = 'party'
           WHERE l.world_profile_id = ?
           ORDER BY l.usage, l.created_at`,
        )
        .all(projectId, worldId) as LinkRow[];
      return { ok: true, value: rows.map(toLinkVm) };
    }

    const rows = this.#db
      .prepare(
        `SELECT id, world_profile_id, place_id, map_id, usage, feature_id, anchor
         FROM world_place_map_links
         WHERE world_profile_id = ?
         ORDER BY usage, created_at`,
      )
      .all(worldId) as LinkRow[];
    return { ok: true, value: rows.map(toLinkVm) };
  }

  upsertPlace(
    actorIds: readonly string[],
    input: UpsertWorldPlaceInput,
  ): { ok: true; value: WorldPlaceVm } | { ok: false; error: string } {
    const worldId = input.worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canEditWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const kindRaw = typeof input.kind === 'string' ? input.kind.trim() : '';
    const nameRaw = typeof input.name === 'string' ? input.name.trim() : '';
    if (!kindRaw || !nameRaw) return { ok: false, error: '22023' };
    if (!isKind(kindRaw)) return { ok: false, error: '22023' };

    const parentPlaceId =
      typeof input.parentPlaceId === 'string' && input.parentPlaceId.trim().length > 0
        ? input.parentPlaceId.trim()
        : null;

    const placeId =
      typeof input.placeId === 'string' && input.placeId.trim().length > 0
        ? input.placeId.trim()
        : null;

    const descriptionRaw = typeof input.description === 'string' ? input.description.trim() : '';
    const description = descriptionRaw.length > 0 ? descriptionRaw : null;

    const statusRaw =
      typeof input.status === 'string' && input.status.trim().length > 0
        ? input.status.trim()
        : null;
    if (statusRaw && !isStatus(statusRaw)) return { ok: false, error: '22023' };

    const seedRaw = typeof input.seedKey === 'string' ? input.seedKey.trim() : '';
    const seedKey = seedRaw.length > 0 ? seedRaw : null;

    const now = new Date().toISOString();

    try {
      // Cheap optimistic reject before taking the single-writer lock
      // (still inside try so SQLITE_BUSY etc. map to structured errors).
      const parentPre = enforceParentEdge(this.#db, worldId, placeId, parentPlaceId);
      if (!parentPre.ok) return parentPre;
      if (placeId) {
        const existingPre = loadPlace(this.#db, placeId);
        if (!existingPre || existingPre.world_profile_id !== worldId) {
          return { ok: false, error: 'P0002' };
        }
      }

      this.#db.exec('BEGIN IMMEDIATE');
      // Re-check under write lock (no TOCTOU).
      const parentOk = enforceParentEdge(this.#db, worldId, placeId, parentPlaceId);
      if (!parentOk.ok) {
        this.#db.exec('ROLLBACK');
        return parentOk;
      }
      if (!placeId) {
        const newId = randomUUID();
        const status = statusRaw ?? 'draft';
        const tags = normalizeNamingStyleTags(input.namingStyleTags);
        this.#db
          .prepare(
            `INSERT INTO world_places (
               id, world_profile_id, parent_place_id, kind, name, description,
               status, seed_key, sort_order, revision, naming_style_tags_json, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
          )
          .run(
            newId,
            worldId,
            parentPlaceId,
            kindRaw,
            nameRaw,
            description,
            status,
            seedKey,
            input.sortOrder ?? 0,
            JSON.stringify(tags),
            now,
            now,
          );
        this.#db.exec('COMMIT');
        const created = loadPlace(this.#db, newId);
        if (!created) return { ok: false, error: 'P0002' };
        return { ok: true, value: toPlaceVm(created) };
      }

      const existing = loadPlace(this.#db, placeId);
      if (!existing || existing.world_profile_id !== worldId) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: 'P0002' };
      }

      const nextStatus = statusRaw ?? existing.status;
      const nextSeed = seedKey ?? existing.seed_key;
      const nextSort =
        input.sortOrder === null || input.sortOrder === undefined
          ? existing.sort_order
          : input.sortOrder;
      const nextTagsJson =
        input.namingStyleTags === undefined || input.namingStyleTags === null
          ? (existing.naming_style_tags_json ?? '[]')
          : JSON.stringify(normalizeNamingStyleTags(input.namingStyleTags));

      this.#db
        .prepare(
          `UPDATE world_places SET
             parent_place_id = ?,
             kind = ?,
             name = ?,
             description = ?,
             status = ?,
             seed_key = ?,
             sort_order = ?,
             naming_style_tags_json = ?,
             revision = revision + 1,
             updated_at = ?
           WHERE id = ? AND world_profile_id = ?`,
        )
        .run(
          parentPlaceId,
          kindRaw,
          nameRaw,
          description,
          nextStatus,
          nextSeed,
          nextSort,
          nextTagsJson,
          now,
          placeId,
          worldId,
        );
      this.#db.exec('COMMIT');
      const updated = loadPlace(this.#db, placeId);
      if (!updated) return { ok: false, error: 'P0002' };
      return { ok: true, value: toPlaceVm(updated) };
    } catch (err) {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      return { ok: false, error: mapConstraintError(err) };
    }
  }

  upsertMapLink(
    actorIds: readonly string[],
    input: UpsertWorldPlaceMapLinkInput,
  ): { ok: true; value: WorldPlaceMapLinkVm } | { ok: false; error: string } {
    const worldId = input.worldProfileId.trim();
    if (!worldId) return { ok: false, error: '22023' };
    if (!this.worldExists(worldId) || !this.canEditWorld(actorIds, worldId)) {
      return { ok: false, error: '42501' };
    }

    const placeId = typeof input.placeId === 'string' ? input.placeId.trim() : '';
    const mapId = typeof input.mapId === 'string' ? input.mapId.trim() : '';
    const usageRaw = typeof input.usage === 'string' ? input.usage.trim() : '';
    if (!placeId || !mapId || !usageRaw) return { ok: false, error: '22023' };
    if (!isUsage(usageRaw)) return { ok: false, error: '22023' };

    const featureRaw = typeof input.featureId === 'string' ? input.featureId.trim() : '';
    const featureId = featureRaw.length > 0 ? featureRaw : null;
    const anchor =
      input.anchor && typeof input.anchor === 'object' && !Array.isArray(input.anchor)
        ? input.anchor
        : {};

    const now = new Date().toISOString();

    try {
      // Optimistic same-world check before write lock (inside try for structured errors).
      const placePre = loadPlace(this.#db, placeId);
      if (!placePre || placePre.world_profile_id !== worldId) {
        return { ok: false, error: '22023' };
      }
      const mapPre = this.#db
        .prepare(`SELECT id, world_profile_id FROM world_atlas_maps WHERE id = ?`)
        .get(mapId) as { id: string; world_profile_id: string } | undefined;
      if (!mapPre || mapPre.world_profile_id !== worldId) {
        return { ok: false, error: '22023' };
      }

      this.#db.exec('BEGIN IMMEDIATE');

      const place = loadPlace(this.#db, placeId);
      if (!place || place.world_profile_id !== worldId) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '22023' };
      }
      const map = this.#db
        .prepare(`SELECT id, world_profile_id FROM world_atlas_maps WHERE id = ?`)
        .get(mapId) as { id: string; world_profile_id: string } | undefined;
      if (!map || map.world_profile_id !== worldId) {
        this.#db.exec('ROLLBACK');
        return { ok: false, error: '22023' };
      }

      const existing = this.#db
        .prepare(
          `SELECT id FROM world_place_map_links
           WHERE place_id = ? AND map_id = ? AND usage = ?`,
        )
        .get(placeId, mapId, usageRaw) as { id: string } | undefined;

      if (existing) {
        this.#db
          .prepare(
            `UPDATE world_place_map_links SET
               feature_id = ?,
               anchor = ?,
               updated_at = ?
             WHERE id = ?`,
          )
          .run(featureId, JSON.stringify(anchor), now, existing.id);
        this.#db.exec('COMMIT');
        const updated = loadLink(this.#db, existing.id);
        if (!updated) return { ok: false, error: 'P0002' };
        return { ok: true, value: toLinkVm(updated) };
      }

      if (usageRaw === 'primary') {
        const otherPrimary = this.#db
          .prepare(
            `SELECT id FROM world_place_map_links
             WHERE place_id = ? AND usage = 'primary'`,
          )
          .get(placeId) as { id: string } | undefined;
        if (otherPrimary) {
          this.#db.exec('ROLLBACK');
          return { ok: false, error: '23505' };
        }
        // ATL2-E01: one map may be primary for at most one place.
        const mapAlreadyPrimary = this.#db
          .prepare(
            `SELECT place_id AS placeId FROM world_place_map_links
             WHERE map_id = ? AND usage = 'primary' LIMIT 1`,
          )
          .get(mapId) as { placeId: string } | undefined;
        if (mapAlreadyPrimary) {
          this.#db.exec('ROLLBACK');
          return { ok: false, error: '23505' };
        }
        // Primary map parent_map_id must match hierarchy parent primary (or world root).
        const mapRow = this.#db
          .prepare(`SELECT parent_map_id AS parentMapId FROM world_atlas_maps WHERE id = ?`)
          .get(mapId) as { parentMapId: string | null } | undefined;
        if (!mapRow) {
          this.#db.exec('ROLLBACK');
          return { ok: false, error: '22023' };
        }
        const placeRow = loadPlace(this.#db, placeId);
        if (!placeRow) {
          this.#db.exec('ROLLBACK');
          return { ok: false, error: '22023' };
        }
        let expectedParentMap: string | null = null;
        if (placeRow.parent_place_id == null || placeRow.kind === 'continent') {
          const root = this.#db
            .prepare(
              `SELECT id FROM world_atlas_maps
               WHERE world_profile_id = ? AND parent_map_id IS NULL
               ORDER BY CASE WHEN kind = 'world' THEN 0 ELSE 1 END, sort_order
               LIMIT 1`,
            )
            .get(worldId) as { id: string } | undefined;
          expectedParentMap = root?.id ?? null;
        } else {
          expectedParentMap = primaryMapId(this.#db, placeRow.parent_place_id);
        }
        if (!expectedParentMap || mapRow.parentMapId !== expectedParentMap) {
          this.#db.exec('ROLLBACK');
          return { ok: false, error: '23514' };
        }
      }

      const newId = randomUUID();
      this.#db
        .prepare(
          `INSERT INTO world_place_map_links (
             id, world_profile_id, place_id, map_id, usage, feature_id, anchor,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          newId,
          worldId,
          placeId,
          mapId,
          usageRaw,
          featureId,
          JSON.stringify(anchor),
          now,
          now,
        );
      this.#db.exec('COMMIT');
      const created = loadLink(this.#db, newId);
      if (!created) return { ok: false, error: 'P0002' };
      return { ok: true, value: toLinkVm(created) };
    } catch (err) {
      try {
        this.#db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      return { ok: false, error: mapConstraintError(err) };
    }
  }

  createWorldNodeWithMaps(
    actorIds: readonly string[],
    input: CreateWorldNodeInput,
  ): { ok: true; value: CreateWorldNodeResult } | { ok: false; error: string } {
    return createWorldNodeWithMapsOp(this.#db, this.#guardEdit, actorIds, input);
  }

  renameWorldNode(
    actorIds: readonly string[],
    input: RenameWorldNodeInput,
  ): { ok: true; value: WorldPlaceVm } | { ok: false; error: string } {
    return renameWorldNodeOp(this.#db, this.#guardEdit, actorIds, input);
  }

  reparentWorldNode(
    actorIds: readonly string[],
    input: ReparentWorldNodeInput,
  ): { ok: true; value: ReparentWorldNodeResult } | { ok: false; error: string } {
    return reparentWorldNodeOp(this.#db, this.#guardEdit, actorIds, input);
  }

  duplicateWorldNode(
    actorIds: readonly string[],
    input: DuplicateWorldNodeInput,
  ): { ok: true; value: DuplicateWorldNodeResult } | { ok: false; error: string } {
    return duplicateWorldNodeOp(this.#db, this.#guardEdit, actorIds, input);
  }

  previewWorldNodeConsequences(
    actorIds: readonly string[],
    input: PreviewWorldNodeConsequencesInput,
  ): { ok: true; value: PreviewWorldNodeConsequencesResult } | { ok: false; error: string } {
    return previewWorldNodeConsequencesOp(this.#db, this.#guardEdit, actorIds, input);
  }

  archiveWorldNodeSubtree(
    actorIds: readonly string[],
    input: ArchiveWorldNodeSubtreeInput,
  ): { ok: true; value: ArchiveWorldNodeSubtreeResult } | { ok: false; error: string } {
    return archiveWorldNodeSubtreeOp(this.#db, this.#guardEdit, actorIds, input);
  }

  deleteWorldNode(
    actorIds: readonly string[],
    input: DeleteWorldNodeInput,
  ): { ok: true; value: DeleteWorldNodeResult } | { ok: false; error: string } {
    return deleteWorldNodeOp(this.#db, this.#guardEdit, actorIds, input);
  }
}
