/**
 * Homebrew pure domain barrel (HB-01 / HB-02).
 * Location: src/domains/homebrew/index.ts
 *
 * Shared by Node Host (--experimental-strip-types) and Vite Frontend.
 * Uses explicit .ts relative imports and erasable TypeScript syntax.
 */
export {
  HOMEBREW_MAX_DEPENDENCIES,
  HOMEBREW_MAX_EFFECTS_PER_ENTRY,
  HOMEBREW_MAX_ENTRIES,
  HOMEBREW_MAX_PAYLOAD_BYTES,
  HOMEBREW_PACK_SCHEMA_VERSION,
} from './types.ts';
export type {
  CoreCatalogCoverageReport,
  CoreCatalogPathValidationIssue,
  HomebrewActionType,
  HomebrewBalanceHint,
  HomebrewCheck,
  HomebrewCheckKind,
  HomebrewCost,
  HomebrewDamageType,
  HomebrewDependencyRef,
  HomebrewDuration,
  HomebrewEffectStep,
  HomebrewEntry,
  HomebrewEntryKind,
  HomebrewEntryOrigin,
  HomebrewEntryVariant,
  HomebrewExamplePath,
  HomebrewFixedCoreAbility,
  HomebrewModifierBreakdown,
  HomebrewPackContent,
  HomebrewPackManifest,
  HomebrewPackOrigin,
  HomebrewPackRecord,
  HomebrewPackReleaseRecord,
  HomebrewPreviewBlockReason,
  HomebrewPreviewRequest,
  HomebrewPreviewResult,
  HomebrewResistanceKey,
  HomebrewSagaReleaseRecord,
  HomebrewSagaReleaseStatus,
  HomebrewSourceType,
  HomebrewSupportTier,
  HomebrewTarget,
  HomebrewTargetGroup,
  HomebrewTestCharacter,
  HomebrewTestWorldProfile,
  HomebrewTrigger,
  HomebrewValidationIssue,
  HomebrewValidationReport,
  HomebrewWorldGates,
  ImportedCoreCatalog,
} from './types.ts';

export {
  canonicalHomebrewJson,
  computeHomebrewPackChecksum,
  sha256Hex,
  utf8ByteLength,
} from './checksum.ts';

export {
  deriveEntrySupportTier,
  estimateDiceAverage,
  validateHomebrewPack,
  type ValidateHomebrewPackOptions,
} from './validation.ts';

export {
  DEFAULT_TEST_CHARACTERS,
  DEFAULT_TEST_WORLD_PROFILES,
  evaluateHomebrewEntryPreview,
  formatHomebrewRuleSummary,
} from './execution.ts';

export {
  CORE_CATALOG_V01_SOURCE_META,
  cloneCatalogEntryToPack,
  importCoreAbilityCatalogV01,
  type CatalogImportSourceMeta,
  type RawCoreCatalogJson,
} from './catalog/core-catalog-importer.ts';

export { SAGATREE_CORE_CATALOG_V01 } from './catalog/sagatree-core-catalog-v0.1.generated.ts';

export {
  GEISTERJAEGER_IDS,
  buildGeisterjaegerEntries,
  buildGeisterjaegerReferencePack,
} from './geisterjaeger-fixture.ts';
