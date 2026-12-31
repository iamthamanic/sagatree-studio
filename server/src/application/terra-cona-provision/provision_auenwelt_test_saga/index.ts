/**
 * provision_auenwelt_test_saga — Owner-scoped Terra Cona World+Saga+Atlas+content provision.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/index.ts
 *
 * Product default for normal first-run (idempotent owner-scoped Terra Cona seed).
 * durable crosswalk. Linked solo admins reuse the solo-owned Terra Cona catalog.
 */
import { randomUUID } from 'node:crypto';
import type { Actor } from '../../../modules/identity/index.ts';
import type { HostDatabase } from '../../../persistence/index.ts';
import { isSqliteBusyError } from '../../../persistence/index.ts';
import { dornhainFixtureCatalog } from '../../../migration/cutover/index.ts';
import {
  AUENWELT_DATA_VERSION,
  AUENWELT_JOURNEY,
  AUENWELT_LEGACY_DATA_VERSIONS,
  AUENWELT_PACKAGE_ID,
  AUENWELT_PREVIOUS_DATA_VERSION,
  AUENWELT_SAGA_SLUG,
  AUENWELT_SOURCE,
  AUENWELT_WORLD_TITLE,
} from './constants.ts';
import { loadTerraConaContentPack } from './content-pack.ts';
import {
  copyMissingCrosswalkVersion,
  crosswalkKey,
  loadCrosswalk,
  upsertCrosswalk,
  type AuenweltEntityKind,
  type CrosswalkRow,
} from './crosswalk.ts';
import { syncPlacesAndMaps } from './provision-canvas-sync.ts';
import { syncLoreAndContent } from './provision-content-sync.ts';
import {
  buildCanonicalHeroSeedBundle,
  FROZEN_PRE_S3_STARTER_ITEMS,
} from './canonical-hero-sheets.ts';
import { softDeleteUnmodifiedObsoleteFixtureCharacters } from './obsolete-pregen-cleanup.ts';
import {
  buildReferenceCharacterAppearance,
  isUnmodifiedLegacyReferenceAvatar,
} from './reference-character-avatars.ts';
import {
  allocateJoinCode,
  allocateProjectPublicId,
  allocateWorldPublicId,
  bumpCount,
  characterDescriptionFixtureOwned,
  defaultFixtureDir,
  isRecord,
  loadTerraConaHierarchy,
  ownedSlug,
  provisionOwnerUserId,
  publicIdBody,
  scopedId,
  type ProvisionAuenweltInput,
  type ProvisionAuenweltResult,
} from './provision-helpers.ts';

export type { ProvisionAuenweltInput, ProvisionAuenweltResult } from './provision-helpers.ts';

export function provisionAuenweltTestSagaUseCase(deps: { readonly db: HostDatabase }) {
  const { db } = deps;

  return (actor: Actor, input: ProvisionAuenweltInput = {}): ProvisionAuenweltResult => {
    if (!actor?.actorId) return { ok: false, error: '42501' };
    const ownerUserId = provisionOwnerUserId(actor);
    const dryRun = input.dryRun === true;
    const fixtureDir = input.fixtureDir?.trim() || defaultFixtureDir();
    const hierarchy = loadTerraConaHierarchy(fixtureDir);
    if (!hierarchy?.places?.length || !hierarchy?.maps?.length) {
      return { ok: false, error: 'auenwelt-hierarchy-missing' };
    }
    const contentPack = loadTerraConaContentPack(fixtureDir);
    if (!contentPack) {
      return { ok: false, error: 'auenwelt-content-pack-missing' };
    }
    const PLACE_SEEDS = hierarchy.places;
    const MAP_SEEDS = hierarchy.maps;
    const journeyLabels =
      hierarchy.journey && hierarchy.journey.length > 0
        ? [...hierarchy.journey]
        : [...AUENWELT_JOURNEY];
    const worldTitle = hierarchy.worldTitle?.trim() || AUENWELT_WORLD_TITLE;
    const obsoleteSourceIds = new Set(
      hierarchy.obsoleteSourceIds?.length
        ? hierarchy.obsoleteSourceIds
        : [
            AUENWELT_SOURCE.legacyContinent,
            AUENWELT_SOURCE.legacyCountry,
            AUENWELT_SOURCE.legacyPlace,
          ],
    );
    const now = new Date().toISOString();
    let existing = loadCrosswalk(db, ownerUserId, AUENWELT_PACKAGE_ID, AUENWELT_DATA_VERSION);
    let previousDataVersion: string = AUENWELT_PREVIOUS_DATA_VERSION;
    let previousCrosswalk = loadCrosswalk(
      db,
      ownerUserId,
      AUENWELT_PACKAGE_ID,
      AUENWELT_PREVIOUS_DATA_VERSION,
    );
    if (previousCrosswalk.size === 0) {
      for (const legacyVersion of AUENWELT_LEGACY_DATA_VERSIONS) {
        const legacy = loadCrosswalk(db, ownerUserId, AUENWELT_PACKAGE_ID, legacyVersion);
        if (legacy.size > 0) {
          previousDataVersion = legacyVersion;
          previousCrosswalk = legacy;
          break;
        }
      }
    }
    if (dryRun && existing.size === 0 && previousCrosswalk.size > 0) {
      existing = previousCrosswalk;
    }
    const crosswalk: CrosswalkRow[] = [];
    const byKind: Record<string, number> = {};
    let createdTotal = 0;
    let reusedTotal = 0;

    const remember = (kind: AuenweltEntityKind, sourceId: string, runtimeId: string, isNew: boolean) => {
      crosswalk.push({ kind, sourceId, runtimeId });
      bumpCount(byKind, kind, isNew);
      if (isNew) createdTotal += 1;
      else reusedTotal += 1;
      if (!dryRun) {
        upsertCrosswalk(
          db,
          ownerUserId,
          AUENWELT_PACKAGE_ID,
          AUENWELT_DATA_VERSION,
          { kind, sourceId, runtimeId },
          now,
        );
      }
    };

    const resolveOrCreate = (
      kind: AuenweltEntityKind,
      sourceId: string,
      factory: () => string,
    ): { id: string; created: boolean } => {
      const key = crosswalkKey(kind, sourceId);
      const hit = existing.get(key);
      if (hit) {
        remember(kind, sourceId, hit, false);
        return { id: hit, created: false };
      }
      const id = factory();
      existing.set(key, id);
      remember(kind, sourceId, id, true);
      return { id, created: true };
    };

    let txOpen = false;
    const abortTx = (result: ProvisionAuenweltResult): ProvisionAuenweltResult => {
      if (txOpen) {
        db.exec('ROLLBACK');
        txOpen = false;
      }
      return result;
    };
    const commitTx = (result: ProvisionAuenweltResult): ProvisionAuenweltResult => {
      if (txOpen) {
        db.exec('COMMIT');
        txOpen = false;
      }
      return result;
    };

    try {
      if (!dryRun) {
        db.exec('BEGIN IMMEDIATE');
        txOpen = true;
        if (previousCrosswalk.size > 0) {
          copyMissingCrosswalkVersion(
            db,
            ownerUserId,
            AUENWELT_PACKAGE_ID,
            previousDataVersion,
            AUENWELT_DATA_VERSION,
            now,
          );
          existing = loadCrosswalk(db, ownerUserId, AUENWELT_PACKAGE_ID, AUENWELT_DATA_VERSION);
        }
      }

      const worldRes = resolveOrCreate('world', AUENWELT_SOURCE.world, () =>
        scopedId(ownerUserId, 'world'),
      );
      let worldPublicId = '';
      if (!dryRun) {
        if (worldRes.created) {
          worldPublicId = allocateWorldPublicId(`${ownerUserId}:${worldRes.id}`);
          db.prepare(
            `INSERT INTO worlds (id, owner_user_id, title, created_at, public_id) VALUES (?, ?, ?, ?, ?)`,
          ).run(worldRes.id, ownerUserId, worldTitle, now, worldPublicId);
        } else {
          const row = db
            .prepare(`SELECT public_id, owner_user_id, title FROM worlds WHERE id = ?`)
            .get(worldRes.id) as
            | { public_id: string; owner_user_id: string; title: string }
            | undefined;
          if (!row || row.owner_user_id !== ownerUserId) {
            return abortTx({ ok: false, error: '42501' });
          }
          worldPublicId = row.public_id;
          if (row.title !== worldTitle) {
            db.prepare(`UPDATE worlds SET title = ? WHERE id = ?`).run(worldTitle, worldRes.id);
            byKind._worldTitleUpdated = (byKind._worldTitleUpdated ?? 0) + 1;
          }
        }
      } else {
        worldPublicId = worldRes.created ? 'WO-DRY01' : 'WO-EXIST';
      }

      // Clean up unmodified obsolete default characters (strictly owner-scoped; never touches user-created/edited PCs).
      if (!dryRun) {
        const cleaned = softDeleteUnmodifiedObsoleteFixtureCharacters(db, ownerUserId, now);
        if (cleaned > 0) byKind._obsoleteCharactersCleaned = cleaned;
      }

      // Seed the 4 canonical Terra Cona Level-1 heroes (base underwear + separate Inventory v2).
      const catalog = dornhainFixtureCatalog();
      const pregenRefs: { id: string; displayName: string }[] = [];
      for (const ch of contentPack.characters) {
        const res = resolveOrCreate('character', ch.id, () => scopedId(ownerUserId, ch.id));
        pregenRefs.push({ id: res.id, displayName: ch.displayName });
        const heroBundle = buildCanonicalHeroSeedBundle(ch.id, ch.homePlaceSourceId);
        if (!dryRun && res.created) {
          const pub = `CH-${publicIdBody(`${ownerUserId}:${ch.id}`)}`;
          const refAppearance = buildReferenceCharacterAppearance(ch.id);
          const sheetObj = heroBundle
            ? heroBundle.sheet
            : {
                archetype: ch.archetype,
                sagaSlug: AUENWELT_SAGA_SLUG,
                nativeSourceId: ch.id,
                homePlaceSourceId: ch.homePlaceSourceId,
                packageId: AUENWELT_PACKAGE_ID,
                ...(refAppearance ? { appearance: refAppearance } : {}),
              };
          const invJson = heroBundle ? heroBundle.inventoryJson : '{}';
          const invSchemaVer = heroBundle ? 2 : 0;
          db.prepare(
            `INSERT OR IGNORE INTO characters
             (id, owner_user_id, character_type, sheet_status, name, created_at, public_id,
              updated_at, description, level, sheet_json, inventory_json, inventory_schema_version,
              portrait_storage_path, deleted_at)
             VALUES (?, ?, 'pc', 'complete', ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
          ).run(
            res.id,
            ownerUserId,
            ch.displayName,
            now,
            pub,
            now,
            ch.description,
            ch.level,
            JSON.stringify(sheetObj),
            invJson,
            invSchemaVer,
          );
        } else if (!dryRun) {
          const storedRaw: unknown = db
            .prepare(
              `SELECT description, level, sheet_json, inventory_json, inventory_schema_version FROM characters
               WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
            )
            .get(res.id, ownerUserId);
          const storedDescription =
            isRecord(storedRaw) &&
            (typeof storedRaw.description === 'string' || storedRaw.description === null)
              ? storedRaw.description
              : undefined;
          if (
            storedDescription !== undefined &&
            characterDescriptionFixtureOwned(ch.id, storedDescription, ch.description) &&
            storedDescription !== ch.description
          ) {
            db.prepare(
              `UPDATE characters SET description = ?, updated_at = ?
               WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
            ).run(ch.description, now, res.id, ownerUserId);
          }
          const refAppearance = buildReferenceCharacterAppearance(ch.id);
          if (isRecord(storedRaw) && typeof storedRaw.sheet_json === 'string') {
            try {
              const parsed: unknown = JSON.parse(storedRaw.sheet_json);
              if (isRecord(parsed)) {
                const existingApp = isRecord(parsed.appearance) ? parsed.appearance : undefined;
                const needsAvatarBackfill =
                  refAppearance &&
                  (!existingApp ||
                    !isRecord(existingApp.avatar) ||
                    isUnmodifiedLegacyReferenceAvatar(ch.id, existingApp.avatar));
                const existingProfile =
                  isRecord(parsed.sagatreeProfile) ||
                  isRecord(parsed.sagaTreeProfile) ||
                  isRecord(parsed.sagatree_profile);
                const storedLevel = typeof storedRaw.level === 'number' ? storedRaw.level : 1;
                const needsSheetBackfill =
                  Boolean(heroBundle) && !existingProfile && storedLevel <= 1;
                const rawInv =
                  typeof storedRaw.inventory_json === 'string' ? storedRaw.inventory_json.trim() : '';
                const invColumnEmpty = rawInv === '' || rawInv === '{}' || rawInv === '[]' || rawInv === 'null';
                const invSchema = Number(storedRaw.inventory_schema_version ?? 0);
                const sheetHasInvV2 =
                  isRecord(parsed.inventory_v2) && isRecord(parsed.inventory_v2.instances);
                let authoritativeInvObj: Record<string, unknown> | undefined;
                if (!invColumnEmpty) {
                  try {
                    const parsedCol: unknown = JSON.parse(rawInv);
                    authoritativeInvObj = isRecord(parsedCol) ? parsedCol : undefined;
                  } catch {
                    authoritativeInvObj = undefined;
                  }
                } else {
                  authoritativeInvObj = isRecord(parsed.inventory_v2) ? parsed.inventory_v2 : undefined;
                }
                const existingInvObj = authoritativeInvObj;
                const existingEqEmpty =
                  !existingInvObj ||
                  !isRecord(existingInvObj.equipment) ||
                  Object.keys(existingInvObj.equipment).length === 0;
                const existingContainersEmpty =
                  !existingInvObj ||
                  !isRecord(existingInvObj.containers) ||
                  Object.keys(existingInvObj.containers).length === 0;
                const existingOverflowEmpty =
                  !existingInvObj ||
                  !Array.isArray(existingInvObj.legacyOverflow) ||
                  existingInvObj.legacyOverflow.length === 0;
                const existingQuickSlotsEmpty =
                  !existingInvObj ||
                  !Array.isArray(existingInvObj.quickSlots) ||
                  existingInvObj.quickSlots.every((slot) => slot === null);
                const matchesUnmodifiedPreS3StarterSet = (() => {
                  if (!heroBundle || !existingInvObj || !isRecord(existingInvObj.instances)) return false;
                  const frozen = Object.prototype.hasOwnProperty.call(FROZEN_PRE_S3_STARTER_ITEMS, ch.id)
                    ? FROZEN_PRE_S3_STARTER_ITEMS[ch.id as keyof typeof FROZEN_PRE_S3_STARTER_ITEMS]
                    : undefined;
                  if (!frozen || frozen.length === 0) return false;
                  const actualEntries = Object.entries(existingInvObj.instances);
                  if (actualEntries.length !== frozen.length) return false;
                  const expectedById = new Map(frozen.map((inst) => [inst.instanceId, inst]));
                  return actualEntries.every(([id, raw]) => {
                    const exp = expectedById.get(id);
                    if (!exp || !isRecord(raw)) return false;
                    const onlyFrozenKeys = Object.keys(raw).every(
                      (k) =>
                        k === 'instanceId' ||
                        k === 'definitionId' ||
                        k === 'quantity' ||
                        k === 'customName' ||
                        (k === 'notes' && exp.notes !== undefined),
                    );
                    return (
                      onlyFrozenKeys &&
                      raw.instanceId === exp.instanceId &&
                      raw.definitionId === exp.definitionId &&
                      raw.quantity === exp.quantity &&
                      raw.customName === exp.customName &&
                      (exp.notes === undefined || raw.notes === exp.notes)
                    );
                  });
                })();
                const shouldSeedInv =
                  Boolean(heroBundle) &&
                  ((invSchema < 2 && invColumnEmpty && !sheetHasInvV2) ||
                    (needsAvatarBackfill &&
                      existingEqEmpty &&
                      existingContainersEmpty &&
                      existingOverflowEmpty &&
                      existingQuickSlotsEmpty &&
                      matchesUnmodifiedPreS3StarterSet));

                if (needsAvatarBackfill || needsSheetBackfill || shouldSeedInv) {
                  const nextSheet: Record<string, unknown> = {
                    ...(heroBundle && needsSheetBackfill ? heroBundle.sheet : {}),
                    ...parsed,
                    ...(heroBundle && needsSheetBackfill
                      ? {
                          race: typeof parsed.race === 'string' && parsed.race.trim() ? parsed.race : heroBundle.race,
                          class: typeof parsed.class === 'string' && parsed.class.trim() ? parsed.class : heroBundle.classLabel,
                          attributes: isRecord(parsed.attributes) ? parsed.attributes : heroBundle.sheet.attributes,
                          skills: isRecord(parsed.skills) ? parsed.skills : heroBundle.sheet.skills,
                          sagatreeProfile: heroBundle.sheet.sagatreeProfile,
                        }
                      : {}),
                    ...(shouldSeedInv && heroBundle
                      ? {
                          inventory_schema_version: 2,
                          inventory_v2: heroBundle.inventoryV2,
                        }
                      : {}),
                    ...(needsAvatarBackfill && refAppearance
                      ? {
                          appearance: existingApp
                            ? isUnmodifiedLegacyReferenceAvatar(ch.id, existingApp.avatar)
                              ? { ...existingApp, ...refAppearance, avatar: refAppearance.avatar }
                              : { ...refAppearance, ...existingApp, avatar: refAppearance.avatar }
                            : refAppearance,
                        }
                      : {}),
                  };
                  if (shouldSeedInv && heroBundle) {
                    db.prepare(
                      `UPDATE characters
                       SET sheet_json = ?, inventory_json = ?, inventory_schema_version = 2, updated_at = ?
                       WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
                    ).run(JSON.stringify(nextSheet), heroBundle.inventoryJson, now, res.id, ownerUserId);
                  } else {
                    db.prepare(
                      `UPDATE characters SET sheet_json = ?, updated_at = ?
                       WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
                    ).run(JSON.stringify(nextSheet), now, res.id, ownerUserId);
                  }
                }
              }
            } catch {
              /* preserve malformed user sheet_json untouched */
            }
          }
        }
      }

      const slug = ownedSlug(ownerUserId);
      const sagaRes = resolveOrCreate('saga', AUENWELT_SOURCE.world, () =>
        scopedId(ownerUserId, 'saga'),
      );
      const versionRes = resolveOrCreate('saga_version', `${AUENWELT_SOURCE.world}:v1`, () =>
        scopedId(ownerUserId, 'saga-version'),
      );
      const sagaSynopsis = `${worldTitle} — Standard-Saga mit Terra-Cona-Welt, Karte und Lore.`;
      const sagaPayload = JSON.stringify({
        title: worldTitle,
        blurb: `Testwelt ${worldTitle} (Terra Cona Azgaar hierarchy).`,
        synopsis: journeyLabels.join(' → '),
        packageId: AUENWELT_PACKAGE_ID,
        knowledgeFacts: [],
        locations: [
          {
            id: hierarchy.demoHost?.sourceId ?? 'burg:16',
            label: journeyLabels[1] ?? 'Dornell',
          },
          { id: AUENWELT_SOURCE.building, label: journeyLabels[2] ?? 'Herberge (Demo)' },
          { id: AUENWELT_SOURCE.roomGastraum, label: journeyLabels[3] ?? 'Gastraum' },
        ],
        pregens: pregenRefs,
        initialAdventure: { scene: 'gastraum', journey: journeyLabels },
      });
      if (!dryRun && sagaRes.created) {
        db.prepare(
          `INSERT INTO saga_definitions
           (id, slug, title, synopsis, origin, owner_user_id, draft_revision, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'user', ?, 0, ?, ?)`,
        ).run(sagaRes.id, slug, worldTitle, sagaSynopsis, ownerUserId, now, now);
        db.prepare(
          `INSERT INTO saga_definition_versions
           (id, saga_id, version_label, status, payload, published_at, created_at)
           VALUES (?, ?, 'v1', 'published', ?, ?, ?)`,
        ).run(versionRes.id, sagaRes.id, sagaPayload, now, now);
      } else if (!dryRun) {
        // Reused auenwelt.v1 install: keep saga library + published payload on Terra Cona titles.
        db.prepare(
          `UPDATE saga_definitions SET slug = ?, title = ?, synopsis = ?, updated_at = ? WHERE id = ?`,
        ).run(slug, worldTitle, sagaSynopsis, now, sagaRes.id);
        db.prepare(`UPDATE saga_definition_versions SET payload = ? WHERE id = ?`).run(
          sagaPayload,
          versionRes.id,
        );
        byKind._sagaMigrated = (byKind._sagaMigrated ?? 0) + 1;
      }

      const projectRes = resolveOrCreate('project', AUENWELT_SOURCE.world, () =>
        scopedId(ownerUserId, 'project'),
      );
      let projectPublicId = '';
      if (!dryRun) {
        if (projectRes.created) {
          projectPublicId = allocateProjectPublicId(`${ownerUserId}:${projectRes.id}`);
          const code = allocateJoinCode();
          db.prepare(
            `INSERT INTO projects
             (id, world_id, gm_user_id, title, created_at, saga_id, saga_version_id, public_id, status, description, code)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          ).run(
            projectRes.id,
            worldRes.id,
            ownerUserId,
            `${worldTitle} — Testabenteuer`,
            now,
            sagaRes.id,
            versionRes.id,
            projectPublicId,
            `${worldTitle} Testabenteuer`,
            code,
          );
          db.prepare(
            `INSERT OR IGNORE INTO project_members
             (project_id, user_id, role, active, joined_at, id, character_id)
             VALUES (?, ?, 'gm', 1, ?, ?, NULL)`,
          ).run(projectRes.id, ownerUserId, now, randomUUID());
        } else {
          const row = db
            .prepare(`SELECT public_id, gm_user_id, COALESCE(status, 'active') AS status FROM projects WHERE id = ?`)
            .get(projectRes.id) as
            | { public_id: string; gm_user_id: string; status: string }
            | undefined;
          if (!row || row.gm_user_id !== ownerUserId) return abortTx({ ok: false, error: '42501' });
          if (row.status === 'archived') {
            db.prepare(`UPDATE projects SET status = 'active', updated_at = ? WHERE id = ?`).run(
              now,
              projectRes.id,
            );
          }
          projectPublicId = row.public_id;
          const wantTitle = `${worldTitle} — Testabenteuer`;
          db.prepare(`UPDATE projects SET title = ?, description = ? WHERE id = ?`).run(
            wantTitle,
            `${worldTitle} Testabenteuer`,
            projectRes.id,
          );
        }
      } else {
        projectPublicId = projectRes.created ? 'SA-DRY01' : 'SA-EXIST';
      }

      const { placeIds, upgradedHierarchyAnchors } = syncPlacesAndMaps({
        db,
        dryRun,
        ownerUserId,
        worldId: worldRes.id,
        fixtureDir,
        hierarchy,
        placeSeeds: PLACE_SEEDS,
        mapSeeds: MAP_SEEDS,
        obsoleteSourceIds,
        existing,
        byKind,
        now,
        resolveOrCreate,
      });

      const roleNotes = syncLoreAndContent({
        db,
        dryRun,
        ownerUserId,
        worldId: worldRes.id,
        projectId: projectRes.id,
        contentPack,
        catalog,
        placeIds,
        upgradedHierarchyAnchors,
        existing,
        previousCrosswalk,
        now,
        remember,
        resolveOrCreate,
      });

      const demoBurgName = hierarchy.demoHost?.name ?? journeyLabels[1] ?? 'Dornell';
      const capabilities = [
        {
          dataKind: 'hierarchy_places',
          status: 'IMPORTED_NATIVE',
          detail: `Terra Cona: ${hierarchy.counts?.states ?? 23} states → ${hierarchy.counts?.burgs ?? 537} burgs (+ demo indoor)`,
        },
        {
          dataKind: 'terra_cona_atlas_labels',
          status: 'IMPORTED_NATIVE',
          detail: 'State/province/capital/burg labels from Azgaar Full JSON',
        },
        {
          dataKind: 'unified_canvas_p01_b01_f0',
          status: 'IMPORTED_NATIVE',
          detail: `Herberge/Gastraum demo under ${demoBurgName}`,
        },
        {
          dataKind: 'provinces_as_world_nodes',
          status: 'PRESERVED_SOURCE',
          detail: 'Provinces are Draufsicht labels only (no WorldNodeKind for province)',
        },
        {
          dataKind: 'role_placement',
          status: 'IMPLEMENTED_AND_TESTED',
          detail: `Velra Oss→Gastraum, Tarn Quill→${demoBurgName}; Salzweg-Figuren unlocated`,
        },
        {
          dataKind: 'terra_cona_lore_wiki',
          status: 'IMPORTED_NATIVE',
          detail: `${contentPack.lore.articles.length} Lorekeeper-Artikel, ${contentPack.characters.length} Charaktere, ${contentPack.npcCreatures.length} NPCs/Kreaturen`,
        },
      ];

      const anyCreated = createdTotal > 0;
      return commitTx({
        ok: true,
        value: {
          created: dryRun ? false : anyCreated,
          dryRun,
          worldId: worldRes.id,
          worldPublicId,
          sagaId: sagaRes.id,
          sagaVersionId: versionRes.id,
          projectId: projectRes.id,
          projectPublicId,
          crosswalk,
          counts: { created: createdTotal, reused: reusedTotal, byKind },
          journey: journeyLabels,
          rolePlacementNotes: roleNotes,
          capabilities,
        },
      });
    } catch (err) {
      if (txOpen) {
        try {
          db.exec('ROLLBACK');
        } catch {
          /* ignore rollback errors */
        }
        txOpen = false;
      }
      if (err instanceof Error && err.message.startsWith('auenwelt-canvas-missing:')) {
        return { ok: false, error: 'auenwelt-canvas-missing' };
      }
      if (isSqliteBusyError(err)) {
        return { ok: false, error: 'DATABASE_BUSY' };
      }
      throw err;
    }
  };
}
