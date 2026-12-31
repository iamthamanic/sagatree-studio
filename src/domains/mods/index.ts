/**
 * mods domain public barrel — unified `.stmod` manifest & Library Mods queries (Issue #1550).
 * Location: src/domains/mods/index.ts
 */
export {
  MOD_KINDS,
  MOD_LICENSE_KINDS,
  MOD_PROVENANCE_KINDS,
  MOD_SOURCES,
  MOD_STATUSES,
  PHASE1_IMPORTABLE_MOD_KINDS,
  STMOD_MANIFEST_SCHEMA_VERSION,
  STMOD_MAX_ARCHIVE_BYTES,
  STMOD_MAX_COMPRESSION_RATIO,
  STMOD_MAX_ENTRY_BYTES,
  STMOD_MAX_FILE_COUNT,
  STMOD_MAX_HTTP_JSON_BYTES,
  STMOD_MAX_JSON_BYTES,
  STMOD_MAX_PATH_LENGTH,
  STMOD_MAX_UNCOMPRESSED_BYTES,
  type InstalledModRecord,
  type LibraryModItem,
  type ModKind,
  type ModLicenseKind,
  type ModProvenanceKind,
  type ModSagaActivationRecord,
  type ModSource,
  type ModStatus,
  type ModValidationIssue,
  type Phase1ImportableModKind,
  type SagaTreeModDependency,
  type SagaTreeModEntrypoints,
  type SagaTreeModLimits,
  type SagaTreeModManifestV1,
  type StmodValidationPreview,
} from './types.ts';

export {
  isModKind,
  isModLicenseKind,
  isModProvenanceKind,
  isSafeModRelativePath,
  isValidModId,
  isValidSemver,
  isValidSha256Hex,
  parseStmodJsonDocument,
  validateModManifestV1,
  type ModManifestValidationResult,
  type StmodJsonParseResult,
} from './validation.ts';

export {
  adaptInstalledModToLibraryMod,
  adaptLookProfileToLibraryMod,
  adaptLookProfileToModManifest,
} from './look-adapter.ts';

export {
  MOD_LIBRARY_FILTER_KINDS,
  countModLibraryByKind,
  filterModLibraryItems,
  type ModLibraryFilterKind,
} from './library-query.ts';
