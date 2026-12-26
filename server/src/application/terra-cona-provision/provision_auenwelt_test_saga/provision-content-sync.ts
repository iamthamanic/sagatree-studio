/**
 * Lorekeeper wiki, item catalog, NPC/creature seeds, and Phase-B cleanup for Terra Cona provisioning.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/provision-content-sync.ts
 */
import type { HostDatabase } from '../../../persistence/index.ts';
import type { dornhainFixtureCatalog } from '../../../migration/cutover/index.ts';
import { AUENWELT_PACKAGE_ID } from './constants.ts';
import {
  terraConaNpcDefinitionPayload,
  type loadTerraConaContentPack,
} from './content-pack.ts';
import { crosswalkKey, type AuenweltEntityKind } from './crosswalk.ts';
import { AUENWELT_PREVIOUS_LORE_FIELDS } from './legacy-fixture-ownership.ts';
import {
  isRecord,
  loreArticleFixtureOwned,
  loreFieldFixtureOwned,
  loreTagsFixtureOwned,
  mergeLoreFixtureProperties,
  npcPayloadFixtureOwned,
  parseStoredTags,
  publicIdBody,
  scopedId,
  sha256Utf8,
  type RememberFn,
  type ResolveOrCreateFn,
} from './provision-helpers.ts';

type ContentPack = NonNullable<ReturnType<typeof loadTerraConaContentPack>>;
type FixtureCatalog = ReturnType<typeof dornhainFixtureCatalog>;

export function syncLoreAndContent(params: {
  readonly db: HostDatabase;
  readonly dryRun: boolean;
  readonly ownerUserId: string;
  readonly worldId: string;
  readonly projectId: string;
  readonly contentPack: ContentPack;
  readonly catalog: FixtureCatalog;
  readonly placeIds: ReadonlyMap<string, string>;
  readonly upgradedHierarchyAnchors: boolean;
  readonly existing: Map<string, string>;
  readonly previousCrosswalk: ReadonlyMap<string, string>;
  readonly now: string;
  readonly remember: RememberFn;
  readonly resolveOrCreate: ResolveOrCreateFn;
}): readonly string[] {
  const {
    db,
    dryRun,
    ownerUserId,
    worldId,
    projectId,
    contentPack,
    catalog,
    placeIds,
    upgradedHierarchyAnchors,
    existing,
    previousCrosswalk,
    now,
    remember,
    resolveOrCreate,
  } = params;

  // Lorekeeper wiki: categories + canon articles for the provisioned saga.
  const loreCategoryIds = new Map<string, string>();
  for (const category of contentPack.lore.categories) {
    const bySlug = !dryRun
      ? (db
          .prepare(
            `SELECT id FROM lore_categories WHERE project_id = ? AND slug = ? AND archived = 0 LIMIT 1`,
          )
          .get(projectId, category.slug) as { id: string } | undefined)
      : undefined;
    if (bySlug) {
      const key = crosswalkKey('lore_category', category.id);
      const mapped = existing.get(key);
      if (mapped !== bySlug.id) {
        existing.set(key, bySlug.id);
        remember('lore_category', category.id, bySlug.id, false);
      } else {
        resolveOrCreate('lore_category', category.id, () => bySlug.id);
      }
      loreCategoryIds.set(category.slug, bySlug.id);
      continue;
    }
    const res = resolveOrCreate('lore_category', category.id, () =>
      scopedId(ownerUserId, category.id),
    );
    if (!dryRun && res.created) {
      db.prepare(
        `INSERT INTO lore_categories
         (id, world_id, project_id, scope, owner_user_id, slug, name, description, icon, sort_order, archived, created_at, updated_at)
         VALUES (?, ?, ?, 'saga', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        res.id,
        worldId,
        projectId,
        ownerUserId,
        category.slug,
        category.name,
        category.description,
        category.icon,
        category.sortOrder,
        now,
        now,
      );
    }
    loreCategoryIds.set(category.slug, res.id);
  }
  for (const article of contentPack.lore.articles) {
    const res = resolveOrCreate('lore_article', article.id, () =>
      scopedId(ownerUserId, article.id),
    );
    if (!dryRun && res.created) {
      db.prepare(
        `INSERT INTO lore_articles
         (id, world_id, project_id, scope, owner_user_id, category_id, entity_type_id, title, summary,
          body_markdown, cover_asset_id, properties_json, tags_json, visibility, status, publish_status,
          created_at, updated_at)
         VALUES (?, ?, ?, 'saga', ?, ?, NULL, ?, ?, ?, NULL, ?, ?, 'party', 'canon', 'approved', ?, ?)`,
      ).run(
        res.id,
        worldId,
        projectId,
        ownerUserId,
        loreCategoryIds.get(article.categorySlug) ?? null,
        article.title,
        article.summary,
        article.bodyMarkdown,
        JSON.stringify({
          nativeSourceId: article.id,
          placeSourceId: article.placeSourceId,
          packageId: AUENWELT_PACKAGE_ID,
          fixtureBodySha256: sha256Utf8(article.bodyMarkdown),
        }),
        JSON.stringify([...article.tags]),
        now,
        now,
      );
    } else if (!dryRun) {
      const rowRaw: unknown = db
        .prepare(
          `SELECT title, summary, body_markdown, tags_json, properties_json FROM lore_articles
           WHERE id = ? AND owner_user_id = ?`,
        )
        .get(res.id, ownerUserId);
      const row = isRecord(rowRaw)
        ? {
            title: typeof rowRaw.title === 'string' ? rowRaw.title : '',
            summary: typeof rowRaw.summary === 'string' ? rowRaw.summary : '',
            body_markdown: typeof rowRaw.body_markdown === 'string' ? rowRaw.body_markdown : '',
            tags_json:
              typeof rowRaw.tags_json === 'string' || rowRaw.tags_json === null
                ? rowRaw.tags_json
                : null,
            properties_json:
              typeof rowRaw.properties_json === 'string' || rowRaw.properties_json === null
                ? rowRaw.properties_json
                : null,
          }
        : null;
      if (row) {
        const fixtureOwned = loreArticleFixtureOwned({
          articleId: article.id,
          currentBody: row.body_markdown,
          propertiesJson: row.properties_json,
          nextBody: article.bodyMarkdown,
        });
        if (fixtureOwned) {
          const previous = AUENWELT_PREVIOUS_LORE_FIELDS[article.id];
          const storedTags = parseStoredTags(row.tags_json);
          db.prepare(
            `UPDATE lore_articles
             SET title = ?, summary = ?, body_markdown = ?, tags_json = ?, properties_json = ?, updated_at = ?
             WHERE id = ? AND owner_user_id = ?`,
          ).run(
            loreFieldFixtureOwned(row.title, previous?.title, article.title)
              ? article.title
              : row.title,
            loreFieldFixtureOwned(row.summary, previous?.summary, article.summary)
              ? article.summary
              : row.summary,
            article.bodyMarkdown,
            JSON.stringify(
              loreTagsFixtureOwned(storedTags, previous?.tags, article.tags)
                ? [...article.tags]
                : [...storedTags],
            ),
            mergeLoreFixtureProperties(
              row.properties_json,
              article.id,
              article.placeSourceId,
              article.bodyMarkdown,
            ),
            now,
            res.id,
            ownerUserId,
          );
        }
      }
    }
  }

  // World item catalog stays a Dornhain fixture copy (out of Phase C scope).
  for (const itemId of catalog.itemDefinitionIds) {
    const res = resolveOrCreate('item_definition', itemId, () => scopedId(ownerUserId, itemId));
    if (!dryRun && res.created) {
      const pub = `IT-${publicIdBody(`${ownerUserId}:${itemId}`)}`;
      db.prepare(
        `INSERT OR IGNORE INTO inventory_item_definitions
         (id, public_id, origin, owner_user_id, world_profile_id, status, name, payload_json, created_at, updated_at)
         VALUES (?, ?, 'world', ?, ?, 'active', ?, ?, ?, ?)`,
      ).run(
        res.id,
        pub,
        ownerUserId,
        worldId,
        itemId,
        JSON.stringify({ copiedFrom: itemId, packageId: AUENWELT_PACKAGE_ID }),
        now,
        now,
      );
    }
  }

  const roleNotes: string[] = [];
  for (const [index, entry] of contentPack.npcCreatures.entries()) {
    const defKind = entry.kind === 'creature' ? 'creature_definition' : 'npc_definition';
    const instKind = entry.kind === 'creature' ? 'creature_instance' : 'npc_instance';
    const defRes = resolveOrCreate(defKind, entry.id, () => `world:${scopedId(ownerUserId, entry.id)}`);
    if (!dryRun && defRes.created) {
      const pub = `NPCC-${publicIdBody(`${ownerUserId}:${entry.id}`)}`;
      db.prepare(
        `INSERT OR IGNORE INTO npc_creature_definitions
         (id, scope, owner_user_id, world_profile_id, status, payload, created_at, updated_at, public_id, payload_version)
         VALUES (?, 'world', ?, ?, 'active', ?, ?, ?, ?, 1)`,
      ).run(
        defRes.id,
        ownerUserId,
        worldId,
        JSON.stringify(terraConaNpcDefinitionPayload(entry)),
        now,
        now,
        pub,
      );
    } else if (!dryRun) {
      const storedDefRaw: unknown = db
        .prepare(
          `SELECT payload FROM npc_creature_definitions
           WHERE id = ? AND owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
        )
        .get(defRes.id, ownerUserId, worldId);
      const storedPayload =
        isRecord(storedDefRaw) &&
        (typeof storedDefRaw.payload === 'string' || storedDefRaw.payload === null)
          ? storedDefRaw.payload
          : undefined;
      const nextPayload = JSON.stringify(terraConaNpcDefinitionPayload(entry));
      if (
        storedPayload !== undefined &&
        npcPayloadFixtureOwned(entry, storedPayload) &&
        storedPayload !== nextPayload
      ) {
        db.prepare(
          `UPDATE npc_creature_definitions
           SET payload = ?, updated_at = ?
           WHERE id = ? AND owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
        ).run(nextPayload, now, defRes.id, ownerUserId, worldId);
      }
    }
    const instSource = `inst:${entry.id}`;
    const instRes = resolveOrCreate(instKind, instSource, () => scopedId(ownerUserId, instSource));
    const placeId =
      entry.placement === 'unlocated' || !entry.targetSourceId
        ? null
        : placeIds.get(entry.targetSourceId) ?? null;
    if (!dryRun) {
      const snapshot = {
        displayName: entry.displayName,
        placement: entry.placement,
        placeId,
        nativeSourceId: entry.id,
        packageId: AUENWELT_PACKAGE_ID,
      };
      const runtime = {
        placeId,
        placement: entry.placement,
        unlocated: entry.placement === 'unlocated',
      };
      if (instRes.created) {
        db.prepare(
          `INSERT OR IGNORE INTO npc_creature_instances
           (id, project_id, session_id, definition_id, display_name, instance_kind,
            sequence_number, snapshot, runtime, created_by, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, 'persistent', ?, ?, ?, ?, ?, ?)`,
        ).run(
          instRes.id,
          projectId,
          defRes.id,
          entry.displayName,
          index + 1,
          JSON.stringify(snapshot),
          JSON.stringify(runtime),
          ownerUserId,
          now,
          now,
        );
      } else {
        const existingInst = db
          .prepare(`SELECT runtime FROM npc_creature_instances WHERE id = ?`)
          .get(instRes.id) as { runtime: string | null } | undefined;
        let existingPlaceId: string | null = null;
        try {
          const rt = existingInst?.runtime
            ? (JSON.parse(existingInst.runtime) as { placeId?: string | null })
            : null;
          existingPlaceId = typeof rt?.placeId === 'string' ? rt.placeId : null;
        } catch {
          existingPlaceId = null;
        }
        let pointsToObsoletePlace = existingPlaceId !== placeId && existingPlaceId !== null;
        if (pointsToObsoletePlace && existingPlaceId) {
          const pRow = db
            .prepare(`SELECT status FROM world_places WHERE id = ?`)
            .get(existingPlaceId) as { status?: string } | undefined;
          if (pRow && pRow.status !== 'archived') {
            pointsToObsoletePlace = false;
          }
        }
        if (
          pointsToObsoletePlace ||
          (existingPlaceId === null && placeId !== null && upgradedHierarchyAnchors)
        ) {
          db.prepare(
            `UPDATE npc_creature_instances
             SET snapshot = ?, runtime = ?, updated_at = ?
             WHERE id = ?`,
          ).run(JSON.stringify(snapshot), JSON.stringify(runtime), now, instRes.id);
        }
      }
    }
    roleNotes.push(`${entry.displayName}: ${entry.placementNote}`);
    resolveOrCreate('actor_placement', entry.id, () =>
      scopedId(ownerUserId, `placement:${entry.id}`),
    );
  }

  // Hide leftover Phase-B Dornhain copies on upgraded installs without touching renamed user edits.
  if (!dryRun) {
    const legacyRuntimeId = (kind: AuenweltEntityKind, sourceId: string): string | undefined =>
      existing.get(crosswalkKey(kind, sourceId)) ?? previousCrosswalk.get(crosswalkKey(kind, sourceId));

    for (const ch of catalog.characters) {
      const runtimeId = legacyRuntimeId('character', ch.id);
      if (!runtimeId) continue;
      db.prepare(
        `UPDATE characters SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ? AND name = ? AND deleted_at IS NULL`,
      ).run(now, now, runtimeId, ownerUserId, ch.displayName);
    }

    const archiveLegacyDefinition = (runtimeId: string, displayName: string): boolean => {
      const row = db
        .prepare(
          `SELECT payload FROM npc_creature_definitions
           WHERE id = ? AND owner_user_id = ? AND world_profile_id = ? AND status = 'active'`,
        )
        .get(runtimeId, ownerUserId, worldId) as { payload: string | null } | undefined;
      if (!row?.payload) return false;
      let payloadName = '';
      try {
        const parsed = JSON.parse(row.payload) as { displayName?: unknown; name?: unknown };
        payloadName =
          typeof parsed.displayName === 'string'
            ? parsed.displayName
            : typeof parsed.name === 'string'
              ? parsed.name
              : '';
      } catch {
        return false;
      }
      if (payloadName !== displayName) return false;
      db.prepare(
        `UPDATE npc_creature_definitions SET status = 'archived', updated_at = ?
         WHERE id = ? AND owner_user_id = ? AND world_profile_id = ?`,
      ).run(now, runtimeId, ownerUserId, worldId);
      return true;
    };

    for (const mon of catalog.monsters) {
      const runtimeId = legacyRuntimeId('monster_definition', mon.id);
      if (runtimeId) archiveLegacyDefinition(runtimeId, mon.displayName);
    }

    const legacyNpcRoles = [
      { source: 'npc.innkeeper', displayName: 'Wirtin Mara' },
      { source: 'npc.guard', displayName: 'Stadtwache Torm' },
      { source: 'npc.bandit-a', displayName: 'Bandit Rusk' },
      { source: 'npc.bandit-b', displayName: 'Banditin Vexa' },
    ] as const;
    for (const role of legacyNpcRoles) {
      const definitionId = legacyRuntimeId('npc_definition', `npc-def:${role.source}`);
      if (definitionId) archiveLegacyDefinition(definitionId, role.displayName);
      if (definitionId) {
        const definition = db
          .prepare(
            `SELECT status, payload FROM npc_creature_definitions
             WHERE id = ? AND owner_user_id = ? AND world_profile_id = ?`,
          )
          .get(definitionId, ownerUserId, worldId) as
          | { status: string; payload: string | null }
          | undefined;
        if (definition?.status === 'active' && definition.payload) {
          let payloadName = '';
          try {
            const parsed = JSON.parse(definition.payload) as {
              displayName?: unknown;
              name?: unknown;
            };
            payloadName =
              typeof parsed.displayName === 'string'
                ? parsed.displayName
                : typeof parsed.name === 'string'
                  ? parsed.name
                  : '';
          } catch {
            payloadName = '';
          }
          if (payloadName && payloadName !== role.displayName) continue;
        }
      }
      const instanceId = legacyRuntimeId('npc_instance', `npc-inst:${role.source}`);
      if (!instanceId) continue;
      const inst = db
        .prepare(`SELECT display_name FROM npc_creature_instances WHERE id = ? AND project_id = ?`)
        .get(instanceId, projectId) as { display_name: string } | undefined;
      if (inst?.display_name === role.displayName) {
        db.prepare(`DELETE FROM npc_creature_instances WHERE id = ? AND project_id = ?`).run(
          instanceId,
          projectId,
        );
      }
    }
  }

  return roleNotes;
}
