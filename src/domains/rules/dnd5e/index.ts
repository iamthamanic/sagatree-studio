/**
 * D&D 5e (SRD 5.2.1) domain public barrel (#1366).
 * Location: src/domains/rules/dnd5e/index.ts
 *
 * Loaded identically by Node Host (--experimental-strip-types) and Frontend (Vite).
 * Uses explicit .ts relative imports and pure erasable TypeScript syntax.
 */
export {
  Dnd5eProvenanceError,
  FORBIDDEN_PROVENANCE_SOURCE_PATTERN,
  REQUIRED_SRD52_SOURCE_PATTERN,
  SRD_5_2_ATTRIBUTION_TEXT,
  SRD_5_2_LICENSE,
  SRD_5_2_LICENSE_URL,
  SRD_5_2_PUBLISHER,
  SRD_5_2_SOURCE_DOCUMENT,
  SRD_5_2_SOURCE_URL,
  SRD_5_2_VERSION,
  assertAllRowsHaveValidDnd5eProvenance,
  assertDnd5eProvenance,
  createSrd52Provenance,
  isValidDnd5eProvenance,
} from './provenance.ts';

export type {
  CreateSrd52ProvenanceInput,
  Dnd5eContentProvenance,
  Dnd5eProvenanceErrorCode,
  Srd52LicenseId,
  Srd52Version,
  WithDnd5eProvenance,
} from './provenance.ts';
