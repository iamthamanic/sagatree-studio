/**
 * SQLite store for owner-scoped installed `.stmod` packages and saga activations (#1550).
 * Location: server/src/modules/mods/internal/mods-store.ts
 */
import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../../../persistence/open-database.ts';
import type {
  InstalledModRecord,
  ModKind,
  ModLicenseKind,
  ModProvenanceKind,
  ModSagaActivationRecord,
  ModSource,
  ModStatus,
  SagaTreeModManifestV1,
} from '../../../../../src/domains/mods/index.ts';

type ModRow = {
  id: string;
  owner_user_id: string;
  manifest_id: string;
  kind: ModKind;
  name: string;
  version: string;
  author: string;
  license: ModLicenseKind;
  provenance: ModProvenanceKind;
  source: ModSource;
  status: ModStatus;
  enabled: number;
  manifest_json: string;
  payload_json: string | null;
  archive_sha256: string;
  byte_size: number;
  created_at: string;
  updated_at: string;
};

type ActivationRow = {
  id: string;
  owner_user_id: string;
  saga_project_id: string;
  mod_id: string;
  enabled: number;
  updated_by_user_id: string;
  updated_at: string;
};

function rowToModRecord(row: ModRow): InstalledModRecord {
  const manifest = JSON.parse(row.manifest_json) as SagaTreeModManifestV1;
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    manifestId: row.manifest_id,
    kind: row.kind,
    name: row.name,
    version: row.version,
    author: row.author,
    license: row.license,
    provenance: row.provenance,
    source: row.source,
    status: row.status,
    enabled: row.enabled === 1,
    manifest,
    archiveSha256: row.archive_sha256,
    byteSize: row.byte_size,
    createdAtIso: row.created_at,
    updatedAtIso: row.updated_at,
  };
}

function rowToActivationRecord(row: ActivationRow): ModSagaActivationRecord {
  return {
    id: row.id,
    sagaProjectId: row.saga_project_id,
    modId: row.mod_id,
    enabled: row.enabled === 1,
    updatedByUserId: row.updated_by_user_id,
    updatedAtIso: row.updated_at,
  };
}

export function createModsStore(db: HostDatabase) {
  return {
    listForOwner(ownerUserId: string): InstalledModRecord[] {
      const rows = db
        .prepare(
          `SELECT id, owner_user_id, manifest_id, kind, name, version, author, license,
                  provenance, source, status, enabled, manifest_json, payload_json,
                  archive_sha256, byte_size, created_at, updated_at
           FROM installed_mods
           WHERE owner_user_id = ?
           ORDER BY updated_at DESC, id ASC`,
        )
        .all(ownerUserId) as ModRow[];
      return rows.map(rowToModRecord);
    },

    getById(modId: string): InstalledModRecord | null {
      const row = db
        .prepare(
          `SELECT id, owner_user_id, manifest_id, kind, name, version, author, license,
                  provenance, source, status, enabled, manifest_json, payload_json,
                  archive_sha256, byte_size, created_at, updated_at
           FROM installed_mods
           WHERE id = ?`,
        )
        .get(modId) as ModRow | undefined;
      return row ? rowToModRecord(row) : null;
    },

    upsert(input: {
      readonly ownerUserId: string;
      readonly manifest: SagaTreeModManifestV1;
      readonly payloadJson: string | null;
      readonly archiveSha256: string;
      readonly byteSize: number;
      readonly source?: ModSource;
    }): InstalledModRecord {
      const now = new Date().toISOString();
      const existing = db
        .prepare(
          `SELECT id FROM installed_mods
           WHERE owner_user_id = ? AND manifest_id = ? AND version = ?`,
        )
        .get(input.ownerUserId, input.manifest.id, input.manifest.version) as
        | { id: string }
        | undefined;
      const id = existing?.id ?? randomUUID();
      const manifestJson = JSON.stringify(input.manifest);
      const source: ModSource = input.source ?? 'local-stmod';

      if (existing) {
        db.prepare(
          `UPDATE installed_mods
           SET kind = ?, name = ?, author = ?, license = ?, provenance = ?, source = ?,
               status = 'active', enabled = 1, manifest_json = ?, payload_json = ?,
               archive_sha256 = ?, byte_size = ?, updated_at = ?
           WHERE id = ? AND owner_user_id = ?`,
        ).run(
          input.manifest.kind,
          input.manifest.name,
          input.manifest.author,
          input.manifest.license,
          input.manifest.provenance,
          source,
          manifestJson,
          input.payloadJson,
          input.archiveSha256,
          input.byteSize,
          now,
          id,
          input.ownerUserId,
        );
      } else {
        db.prepare(
          `INSERT INTO installed_mods (
             id, owner_user_id, manifest_id, kind, name, version, author, license,
             provenance, source, status, enabled, manifest_json, payload_json,
             archive_sha256, byte_size, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          input.ownerUserId,
          input.manifest.id,
          input.manifest.kind,
          input.manifest.name,
          input.manifest.version,
          input.manifest.author,
          input.manifest.license,
          input.manifest.provenance,
          source,
          manifestJson,
          input.payloadJson,
          input.archiveSha256,
          input.byteSize,
          now,
          now,
        );
      }
      return this.getById(id)!;
    },

    setEnabled(modId: string, ownerUserId: string, enabled: boolean): InstalledModRecord | null {
      const now = new Date().toISOString();
      const status: ModStatus = enabled ? 'active' : 'disabled';
      const res = db
        .prepare(
          `UPDATE installed_mods
           SET enabled = ?, status = ?, updated_at = ?
           WHERE id = ? AND owner_user_id = ?`,
        )
        .run(enabled ? 1 : 0, status, now, modId, ownerUserId);
      if (res.changes === 0) return null;
      return this.getById(modId);
    },

    delete(modId: string, ownerUserId: string): boolean {
      const res = db
        .prepare(`DELETE FROM installed_mods WHERE id = ? AND owner_user_id = ?`)
        .run(modId, ownerUserId);
      return res.changes > 0;
    },

    listSagaActivations(sagaProjectId: string): ModSagaActivationRecord[] {
      const rows = db
        .prepare(
          `SELECT id, owner_user_id, saga_project_id, mod_id, enabled, updated_by_user_id, updated_at
           FROM mod_saga_activations
           WHERE saga_project_id = ?
           ORDER BY updated_at DESC, id ASC`,
        )
        .all(sagaProjectId) as ActivationRow[];
      return rows.map(rowToActivationRecord);
    },

    setSagaActivation(input: {
      readonly ownerUserId: string;
      readonly sagaProjectId: string;
      readonly modId: string;
      readonly enabled: boolean;
      readonly updatedByUserId: string;
    }): ModSagaActivationRecord {
      const now = new Date().toISOString();
      const existing = db
        .prepare(
          `SELECT id FROM mod_saga_activations
           WHERE saga_project_id = ? AND mod_id = ?`,
        )
        .get(input.sagaProjectId, input.modId) as { id: string } | undefined;
      const id = existing?.id ?? randomUUID();

      if (existing) {
        db.prepare(
          `UPDATE mod_saga_activations
           SET enabled = ?, updated_by_user_id = ?, updated_at = ?
           WHERE id = ?`,
        ).run(input.enabled ? 1 : 0, input.updatedByUserId, now, id);
      } else {
        db.prepare(
          `INSERT INTO mod_saga_activations (
             id, owner_user_id, saga_project_id, mod_id, enabled, updated_by_user_id, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          input.ownerUserId,
          input.sagaProjectId,
          input.modId,
          input.enabled ? 1 : 0,
          input.updatedByUserId,
          now,
        );
      }
      const row = db
        .prepare(
          `SELECT id, owner_user_id, saga_project_id, mod_id, enabled, updated_by_user_id, updated_at
           FROM mod_saga_activations
           WHERE id = ?`,
        )
        .get(id) as ActivationRow;
      return rowToActivationRecord(row);
    },
  };
}
