/**
 * Mod domain contracts for unified `.stmod` packages (Issue #1550 Phase 1).
 * Location: src/domains/mods/types.ts
 *
 * Domain-pure: no React, Node built-ins, Supabase, or infrastructure imports.
 */
import type { LookProfileRecord } from '../look/types.ts';

export const STMOD_MANIFEST_SCHEMA_VERSION = 1 as const;

export const MOD_KINDS = ['look', 'assets', 'rules', 'extension', 'bundle'] as const;
export type ModKind = (typeof MOD_KINDS)[number];

export const PHASE1_IMPORTABLE_MOD_KINDS = ['look', 'rules'] as const;
export type Phase1ImportableModKind = (typeof PHASE1_IMPORTABLE_MOD_KINDS)[number];

export const MOD_LICENSE_KINDS = [
  'CC0-1.0',
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'MIT',
  'Apache-2.0',
  'proprietary',
  'custom',
] as const;
export type ModLicenseKind = (typeof MOD_LICENSE_KINDS)[number];

export const MOD_PROVENANCE_KINDS = [
  'original',
  'cc0-adapted',
  'cc-by-adapted',
  'ai-assisted',
  'converted-look',
] as const;
export type ModProvenanceKind = (typeof MOD_PROVENANCE_KINDS)[number];

export const MOD_SOURCES = ['local-stmod', 'look-profile', 'homebrew', 'builtin'] as const;
export type ModSource = (typeof MOD_SOURCES)[number];

export const MOD_STATUSES = ['active', 'disabled', 'archived'] as const;
export type ModStatus = (typeof MOD_STATUSES)[number];

export const STMOD_MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
export const STMOD_MAX_JSON_BYTES = 1024 * 1024;
export const STMOD_MAX_HTTP_JSON_BYTES = 4 * 1024 * 1024;
export const STMOD_MAX_ENTRY_BYTES = 10 * 1024 * 1024;
export const STMOD_MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
export const STMOD_MAX_FILE_COUNT = 200;
export const STMOD_MAX_COMPRESSION_RATIO = 50;
export const STMOD_MAX_PATH_LENGTH = 240;

export interface SagaTreeModDependency {
  readonly id: string;
  readonly versionRange: string;
  readonly optional?: boolean;
}

export interface SagaTreeModEntrypoints {
  readonly look?: string;
  readonly rules?: string;
  readonly assets?: readonly string[];
  readonly script?: string;
}

export interface SagaTreeModLimits {
  readonly totalBytes?: number;
  readonly assetCount?: number;
}

export interface SagaTreeModManifestV1 {
  readonly schemaVersion: typeof STMOD_MANIFEST_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  readonly kind: ModKind;
  readonly version: string;
  readonly sagatreeApi: string;
  readonly author: string;
  readonly license: ModLicenseKind;
  readonly licenseText?: string;
  readonly provenance: ModProvenanceKind;
  readonly description?: string;
  readonly dependencies: readonly SagaTreeModDependency[];
  readonly entrypoints: SagaTreeModEntrypoints;
  readonly sha256: string;
  readonly fileHashes?: Readonly<Record<string, string>>;
  readonly limits?: SagaTreeModLimits;
}

export interface ModValidationIssue {
  readonly code: string;
  readonly path: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}

export interface InstalledModRecord {
  readonly id: string;
  readonly ownerUserId: string;
  readonly manifestId: string;
  readonly kind: ModKind;
  readonly name: string;
  readonly version: string;
  readonly author: string;
  readonly license: ModLicenseKind;
  readonly provenance: ModProvenanceKind;
  readonly source: ModSource;
  readonly status: ModStatus;
  readonly enabled: boolean;
  readonly manifest: SagaTreeModManifestV1;
  readonly archiveSha256: string;
  readonly byteSize: number;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface ModSagaActivationRecord {
  readonly id: string;
  readonly sagaProjectId: string;
  readonly modId: string;
  readonly enabled: boolean;
  readonly updatedByUserId: string;
  readonly updatedAtIso: string;
}

export interface StmodValidationPreview {
  readonly ok: boolean;
  readonly format: 'zip' | 'json' | 'unknown';
  readonly archiveSha256: string;
  readonly byteSize: number;
  readonly entryCount: number;
  readonly manifest?: Partial<SagaTreeModManifestV1>;
  readonly issues: readonly ModValidationIssue[];
  readonly warnings: readonly ModValidationIssue[];
}

export interface LibraryModItem {
  readonly key: string;
  readonly id: string;
  readonly publicId?: string;
  readonly manifestId: string;
  readonly name: string;
  readonly kind: ModKind;
  readonly version: string;
  readonly author: string;
  readonly license: ModLicenseKind;
  readonly provenance: ModProvenanceKind;
  readonly source: ModSource;
  readonly status: ModStatus;
  readonly enabled: boolean;
  readonly sha256: string;
  readonly description?: string;
  readonly installedMod?: InstalledModRecord;
  readonly lookRecord?: LookProfileRecord;
}
