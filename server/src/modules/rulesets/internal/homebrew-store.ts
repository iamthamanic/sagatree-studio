/**
 * SQLite store for Homebrew packs, immutable releases, and saga release bindings (HB-01).
 * Location: server/src/modules/rulesets/internal/homebrew-store.ts
 */
import { randomInt, randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import {
  PUBLIC_ID_ALPHABET,
  isValidPublicIdBody,
} from '../../../../../src/domains/resource-id/public-resource-id.ts';
import {
  computeHomebrewPackChecksum,
  validateHomebrewPack,
  type HomebrewEntry,
  type HomebrewPackManifest,
  type HomebrewPackRecord,
  type HomebrewPackReleaseRecord,
  type HomebrewSagaReleaseRecord,
  type HomebrewSagaReleaseStatus,
} from '../../../../../src/domains/homebrew/index.ts';

interface PackRow {
  id: string;
  public_id: string;
  owner_user_id: string;
  ruleset_key: string;
  name: string;
  description: string;
  draft_version: number;
  draft_manifest_json: string;
  draft_entries_json: string;
  latest_release_version: number | null;
  created_at: string;
  updated_at: string;
}

interface ReleaseRow {
  id: string;
  pack_id: string;
  version: number;
  manifest_json: string;
  entries_json: string;
  checksum: string;
  release_notes: string;
  released_by_user_id: string;
  released_at: string;
}

interface SagaReleaseRow {
  id: string;
  saga_project_id: string;
  pack_id: string;
  pack_public_id: string;
  pack_name: string;
  release_version: number;
  status: string;
  decision_note: string;
  proposed_by_user_id: string;
  decided_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

function generateHomebrewPublicId(): string {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    let body = '';
    for (let i = 0; i < 5; i += 1) {
      body += PUBLIC_ID_ALPHABET[randomInt(PUBLIC_ID_ALPHABET.length)] ?? 'A';
    }
    if (isValidPublicIdBody(body)) return `HB-${body}`;
  }
  return `HB-${randomUUID().slice(0, 5).toUpperCase()}`;
}

function parseJsonStrict<T>(raw: string): T {
  return JSON.parse(raw) as T;
}

function mapPackRow(row: PackRow): HomebrewPackRecord {
  const manifest = parseJsonStrict<HomebrewPackManifest>(row.draft_manifest_json);
  const entries = parseJsonStrict<readonly HomebrewEntry[]>(row.draft_entries_json);
  const validation = validateHomebrewPack({ manifest, entries });
  return {
    id: row.id,
    publicId: row.public_id,
    ownerUserId: row.owner_user_id,
    rulesetKey: row.ruleset_key,
    name: row.name,
    description: row.description,
    draftVersion: row.draft_version,
    latestReleaseVersion: row.latest_release_version,
    manifest,
    entries,
    validation,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReleaseRow(row: ReleaseRow): HomebrewPackReleaseRecord {
  return {
    id: row.id,
    packId: row.pack_id,
    version: row.version,
    manifest: parseJsonStrict<HomebrewPackManifest>(row.manifest_json),
    entries: parseJsonStrict<readonly HomebrewEntry[]>(row.entries_json),
    checksum: row.checksum,
    releaseNotes: row.release_notes,
    releasedByUserId: row.released_by_user_id,
    releasedAt: row.released_at,
  };
}

function mapSagaReleaseRow(row: SagaReleaseRow): HomebrewSagaReleaseRecord {
  const status: HomebrewSagaReleaseStatus =
    row.status === 'approved' ||
    row.status === 'rejected' ||
    row.status === 'revoked'
      ? row.status
      : 'proposed';
  return {
    id: row.id,
    sagaProjectId: row.saga_project_id,
    packId: row.pack_id,
    packPublicId: row.pack_public_id,
    packName: row.pack_name,
    releaseVersion: row.release_version,
    status,
    decisionNote: row.decision_note,
    proposedByUserId: row.proposed_by_user_id,
    decidedByUserId: row.decided_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createHomebrewStore(db: HostDatabase) {
  function getPackByIdOrPublicId(idOrPublicId: string): PackRow | undefined {
    const trimmed = idOrPublicId.trim();
    if (!trimmed) return undefined;
    return db
      .prepare(`SELECT * FROM homebrew_packs WHERE id = ? OR UPPER(public_id) = UPPER(?)`)
      .get(trimmed, trimmed) as PackRow | undefined;
  }

  function nextUniquePublicId(): string {
    for (let i = 0; i < 32; i += 1) {
      const candidate = generateHomebrewPublicId();
      const exists = db
        .prepare(`SELECT 1 FROM homebrew_packs WHERE public_id = ?`)
        .get(candidate) as { 1: number } | undefined;
      if (!exists) return candidate;
    }
    throw new Error('failed-to-generate-unique-homebrew-public-id');
  }

  return {
    listPacksForOwners(ownerIds: readonly string[]): readonly HomebrewPackRecord[] {
      if (ownerIds.length === 0) return [];
      const placeholders = ownerIds.map(() => '?').join(', ');
      const rows = db
        .prepare(
          `SELECT * FROM homebrew_packs WHERE owner_user_id IN (${placeholders}) ORDER BY updated_at DESC`,
        )
        .all(...ownerIds) as PackRow[];
      return rows.map(mapPackRow);
    },

    findPackRaw(idOrPublicId: string): { readonly id: string; readonly publicId: string; readonly ownerUserId: string; readonly draftVersion: number } | null {
      const row = getPackByIdOrPublicId(idOrPublicId);
      if (!row) return null;
      return {
        id: row.id,
        publicId: row.public_id,
        ownerUserId: row.owner_user_id,
        draftVersion: row.draft_version,
      };
    },

    getPack(idOrPublicId: string): HomebrewPackRecord | null {
      const row = getPackByIdOrPublicId(idOrPublicId);
      return row ? mapPackRow(row) : null;
    },

    insertPack(input: {
      readonly ownerUserId: string;
      readonly manifest: Omit<HomebrewPackManifest, 'packId' | 'publicId' | 'checksum' | 'contentVersion'>;
      readonly entries: readonly HomebrewEntry[];
    }): HomebrewPackRecord {
      const id = `pack-${randomUUID()}`;
      const publicId = nextUniquePublicId();
      const now = new Date().toISOString();
      const manifestWithoutChecksum: Omit<HomebrewPackManifest, 'checksum'> = {
        ...input.manifest,
        packId: id,
        publicId,
        contentVersion: 1,
      };
      const checksum = computeHomebrewPackChecksum(manifestWithoutChecksum, input.entries);
      const manifest: HomebrewPackManifest = { ...manifestWithoutChecksum, checksum };

      db.prepare(
        `INSERT INTO homebrew_packs (
          id, public_id, owner_user_id, ruleset_key, name, description,
          draft_version, draft_manifest_json, draft_entries_json,
          latest_release_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, ?, ?)`,
      ).run(
        id,
        publicId,
        input.ownerUserId,
        manifest.rulesetKey,
        manifest.name,
        manifest.description,
        JSON.stringify(manifest),
        JSON.stringify(input.entries),
        now,
        now,
      );
      return this.getPack(id)!;
    },

    updateDraft(input: {
      readonly packId: string;
      readonly expectedDraftVersion?: number;
      readonly manifest: Omit<HomebrewPackManifest, 'checksum' | 'packId' | 'publicId'>;
      readonly entries: readonly HomebrewEntry[];
    }): { readonly ok: true; readonly record: HomebrewPackRecord } | { readonly ok: false; readonly error: 'not-found' | 'conflict' } {
      const existing = getPackByIdOrPublicId(input.packId);
      if (!existing) return { ok: false, error: 'not-found' };
      if (
        typeof input.expectedDraftVersion === 'number' &&
        input.expectedDraftVersion !== existing.draft_version
      ) {
        return { ok: false, error: 'conflict' };
      }

      const nextDraftVersion = existing.draft_version + 1;
      const manifestWithoutChecksum: Omit<HomebrewPackManifest, 'checksum'> = {
        ...input.manifest,
        packId: existing.id,
        publicId: existing.public_id,
        contentVersion: nextDraftVersion,
      };
      const checksum = computeHomebrewPackChecksum(manifestWithoutChecksum, input.entries);
      const manifest: HomebrewPackManifest = { ...manifestWithoutChecksum, checksum };
      const now = new Date().toISOString();

      const result = db
        .prepare(
          `UPDATE homebrew_packs SET
            name = ?,
            description = ?,
            ruleset_key = ?,
            draft_version = ?,
            draft_manifest_json = ?,
            draft_entries_json = ?,
            updated_at = ?
          WHERE id = ? AND draft_version = ?`,
        )
        .run(
          manifest.name,
          manifest.description,
          manifest.rulesetKey,
          nextDraftVersion,
          JSON.stringify(manifest),
          JSON.stringify(input.entries),
          now,
          existing.id,
          existing.draft_version,
        );

      if (Number(result.changes ?? 0) === 0) {
        return { ok: false, error: 'conflict' };
      }
      return { ok: true, record: this.getPack(existing.id)! };
    },

    deletePack(packId: string): boolean {
      const existing = getPackByIdOrPublicId(packId);
      if (!existing) return false;
      const result = db.prepare(`DELETE FROM homebrew_packs WHERE id = ?`).run(existing.id);
      return Number(result.changes ?? 0) > 0;
    },

    createImmutableRelease(input: {
      readonly packId: string;
      readonly releasedByUserId: string;
      readonly releaseNotes: string;
    }): HomebrewPackReleaseRecord | null {
      const existing = getPackByIdOrPublicId(input.packId);
      if (!existing) return null;

      db.exec('BEGIN IMMEDIATE');
      try {
        const maxRow = db
          .prepare(`SELECT COALESCE(MAX(version), 0) AS max_ver FROM homebrew_pack_releases WHERE pack_id = ?`)
          .get(existing.id) as { max_ver: number } | undefined;
        const version = (maxRow?.max_ver ?? 0) + 1;
        const currentManifest = parseJsonStrict<HomebrewPackManifest>(existing.draft_manifest_json);
        const currentEntries = parseJsonStrict<readonly HomebrewEntry[]>(existing.draft_entries_json);
        const manifestWithoutChecksum: Omit<HomebrewPackManifest, 'checksum'> = {
          ...currentManifest,
          contentVersion: version,
        };
        const checksum = computeHomebrewPackChecksum(manifestWithoutChecksum, currentEntries);
        const frozenManifest: HomebrewPackManifest = { ...manifestWithoutChecksum, checksum };
        const id = `hbrel-${randomUUID()}`;
        const now = new Date().toISOString();

        db.prepare(
          `INSERT INTO homebrew_pack_releases (
            id, pack_id, version, manifest_json, entries_json,
            checksum, release_notes, released_by_user_id, released_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          existing.id,
          version,
          JSON.stringify(frozenManifest),
          JSON.stringify(currentEntries),
          checksum,
          input.releaseNotes,
          input.releasedByUserId,
          now,
        );

        db.prepare(
          `UPDATE homebrew_packs SET latest_release_version = ?, updated_at = ? WHERE id = ?`,
        ).run(version, now, existing.id);

        db.exec('COMMIT');
        return this.getRelease(existing.id, version);
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          /* ignore rollback failure */
        }
        throw err;
      }
    },

    listReleases(packId: string): readonly HomebrewPackReleaseRecord[] {
      const existing = getPackByIdOrPublicId(packId);
      if (!existing) return [];
      const rows = db
        .prepare(`SELECT * FROM homebrew_pack_releases WHERE pack_id = ? ORDER BY version DESC`)
        .all(existing.id) as ReleaseRow[];
      return rows.map(mapReleaseRow);
    },

    getRelease(packId: string, version: number): HomebrewPackReleaseRecord | null {
      const existing = getPackByIdOrPublicId(packId);
      if (!existing) return null;
      const row = db
        .prepare(`SELECT * FROM homebrew_pack_releases WHERE pack_id = ? AND version = ?`)
        .get(existing.id, version) as ReleaseRow | undefined;
      return row ? mapReleaseRow(row) : null;
    },

    listSagaReleases(sagaProjectId: string): readonly HomebrewSagaReleaseRecord[] {
      const rows = db
        .prepare(
          `SELECT sr.*, hp.public_id AS pack_public_id, hp.name AS pack_name
           FROM homebrew_saga_releases sr
           JOIN homebrew_packs hp ON hp.id = sr.pack_id
           WHERE sr.saga_project_id = ?
           ORDER BY sr.updated_at DESC`,
        )
        .all(sagaProjectId) as SagaReleaseRow[];
      return rows.map(mapSagaReleaseRow);
    },

    upsertSagaRelease(input: {
      readonly sagaProjectId: string;
      readonly packId: string;
      readonly releaseVersion: number;
      readonly status: HomebrewSagaReleaseStatus;
      readonly decisionNote: string;
      readonly proposedByUserId: string;
      readonly decidedByUserId: string | null;
    }): HomebrewSagaReleaseRecord | null {
      const pack = getPackByIdOrPublicId(input.packId);
      if (!pack) return null;
      const release = this.getRelease(pack.id, input.releaseVersion);
      if (!release) return null;

      const existing = db
        .prepare(
          `SELECT id FROM homebrew_saga_releases WHERE saga_project_id = ? AND pack_id = ?`,
        )
        .get(input.sagaProjectId, pack.id) as { id: string } | undefined;

      const now = new Date().toISOString();
      if (existing) {
        db.prepare(
          `UPDATE homebrew_saga_releases SET
            release_version = ?,
            status = ?,
            decision_note = ?,
            decided_by_user_id = ?,
            updated_at = ?
          WHERE id = ?`,
        ).run(
          input.releaseVersion,
          input.status,
          input.decisionNote,
          input.decidedByUserId,
          now,
          existing.id,
        );
      } else {
        db.prepare(
          `INSERT INTO homebrew_saga_releases (
            id, saga_project_id, pack_id, release_version, status,
            decision_note, proposed_by_user_id, decided_by_user_id,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          `hbsr-${randomUUID()}`,
          input.sagaProjectId,
          pack.id,
          input.releaseVersion,
          input.status,
          input.decisionNote,
          input.proposedByUserId,
          input.decidedByUserId,
          now,
          now,
        );
      }

      const row = db
        .prepare(
          `SELECT sr.*, hp.public_id AS pack_public_id, hp.name AS pack_name
           FROM homebrew_saga_releases sr
           JOIN homebrew_packs hp ON hp.id = sr.pack_id
           WHERE sr.saga_project_id = ? AND sr.pack_id = ?`,
        )
        .get(input.sagaProjectId, pack.id) as SagaReleaseRow | undefined;
      return row ? mapSagaReleaseRow(row) : null;
    },
  };
}

export type HomebrewStore = ReturnType<typeof createHomebrewStore>;
