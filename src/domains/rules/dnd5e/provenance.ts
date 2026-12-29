/**
 * D&D 5e (SRD 5.2.1) CC-BY-4.0 Provenance Contract (#1366).
 * Location: src/domains/rules/dnd5e/provenance.ts
 *
 * Loaded identically by Node Host (--experimental-strip-types) and Frontend (Vite).
 * Uses erasable TypeScript syntax only and zero external dependencies.
 * Every D&D 5e data row in src/domains/rules/dnd5e/** must carry a valid provenance
 * object referencing SRD 5.2.1 under CC-BY-4.0.
 */

export const SRD_5_2_LICENSE = 'CC-BY-4.0' as const;
export const SRD_5_2_VERSION = '5.2.1' as const;
export const SRD_5_2_PUBLISHER = 'Wizards of the Coast LLC' as const;
export const SRD_5_2_SOURCE_DOCUMENT = 'System Reference Document 5.2.1 (SRD 5.2.1)' as const;
export const SRD_5_2_SOURCE_URL = 'https://www.dndbeyond.com/srd' as const;
export const SRD_5_2_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/legalcode' as const;

export const SRD_5_2_ATTRIBUTION_TEXT =
  'This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.' as const;

export type Srd52LicenseId = typeof SRD_5_2_LICENSE;
export type Srd52Version = typeof SRD_5_2_VERSION;

export interface Dnd5eContentProvenance {
  readonly source: string;
  readonly license: Srd52LicenseId;
  readonly srdVersion: Srd52Version;
  readonly section?: string;
  readonly page?: number;
}

export interface WithDnd5eProvenance {
  readonly provenance: Dnd5eContentProvenance;
}

export interface CreateSrd52ProvenanceInput {
  readonly source?: string;
  readonly section?: string;
  readonly page?: number;
}

export type Dnd5eProvenanceErrorCode =
  | 'invalid_object'
  | 'invalid_license'
  | 'invalid_version'
  | 'invalid_source'
  | 'forbidden_source'
  | 'invalid_section'
  | 'invalid_page'
  | 'empty_catalog';

export class Dnd5eProvenanceError extends Error {
  readonly code: Dnd5eProvenanceErrorCode;

  constructor(code: Dnd5eProvenanceErrorCode, message: string) {
    super(message);
    this.name = 'Dnd5eProvenanceError';
    this.code = code;
  }
}

export const FORBIDDEN_PROVENANCE_SOURCE_PATTERN =
  /\b(open5e|ogl|spellbook-edge-quarantine|quarantine|srd\s*5\.1|2014)\b/i;

export const REQUIRED_SRD52_SOURCE_PATTERN =
  /SRD\s*5\.2(?:\.1)?|System Reference Document\s*5\.2(?:\.1)?/i;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateProvenance(
  value: unknown,
  context: string,
): Dnd5eProvenanceError | null {
  if (!isPlainRecord(value)) {
    return new Dnd5eProvenanceError(
      'invalid_object',
      `${context}: provenance must be a non-null plain object.`,
    );
  }

  if (value.license !== SRD_5_2_LICENSE) {
    return new Dnd5eProvenanceError(
      'invalid_license',
      `${context}: provenance.license must be "${SRD_5_2_LICENSE}" (got ${String(value.license)}).`,
    );
  }

  if (value.srdVersion !== SRD_5_2_VERSION) {
    return new Dnd5eProvenanceError(
      'invalid_version',
      `${context}: provenance.srdVersion must be "${SRD_5_2_VERSION}" (got ${String(value.srdVersion)}).`,
    );
  }

  if (typeof value.source !== 'string' || value.source.trim().length === 0) {
    return new Dnd5eProvenanceError(
      'invalid_source',
      `${context}: provenance.source must be a non-empty string referencing SRD 5.2 / 5.2.1.`,
    );
  }

  const trimmedSource = value.source.trim();
  if (FORBIDDEN_PROVENANCE_SOURCE_PATTERN.test(trimmedSource)) {
    return new Dnd5eProvenanceError(
      'forbidden_source',
      `${context}: provenance.source "${trimmedSource}" references a forbidden legacy source (only SRD 5.2.1 CC-BY-4.0 is allowed).`,
    );
  }

  if (!REQUIRED_SRD52_SOURCE_PATTERN.test(trimmedSource)) {
    return new Dnd5eProvenanceError(
      'invalid_source',
      `${context}: provenance.source "${trimmedSource}" must explicitly cite SRD 5.2 or SRD 5.2.1.`,
    );
  }

  if (value.section !== undefined) {
    if (typeof value.section !== 'string' || value.section.trim().length === 0) {
      return new Dnd5eProvenanceError(
        'invalid_section',
        `${context}: provenance.section must be a non-empty string when provided.`,
      );
    }
  }

  if (value.page !== undefined) {
    if (typeof value.page !== 'number' || !Number.isSafeInteger(value.page) || value.page < 1) {
      return new Dnd5eProvenanceError(
        'invalid_page',
        `${context}: provenance.page must be a positive safe integer when provided (got ${String(value.page)}).`,
      );
    }
  }

  return null;
}

export function isValidDnd5eProvenance(value: unknown): value is Dnd5eContentProvenance {
  return validateProvenance(value, 'provenance') === null;
}

export function assertDnd5eProvenance(
  value: unknown,
  context = 'dnd5e row',
): asserts value is Dnd5eContentProvenance {
  const err = validateProvenance(value, context);
  if (err !== null) {
    throw err;
  }
}

export function createSrd52Provenance(
  input?: CreateSrd52ProvenanceInput,
): Dnd5eContentProvenance {
  const source = (input?.source ?? SRD_5_2_SOURCE_DOCUMENT).trim();
  const hasSection = input?.section !== undefined;
  const section = hasSection ? input.section.trim() : undefined;
  const page = input?.page;

  const candidate: {
    readonly source: string;
    readonly license: Srd52LicenseId;
    readonly srdVersion: Srd52Version;
    readonly section?: string;
    readonly page?: number;
  } = {
    source,
    license: SRD_5_2_LICENSE,
    srdVersion: SRD_5_2_VERSION,
    ...(hasSection ? { section } : {}),
    ...(page !== undefined ? { page } : {}),
  };

  assertDnd5eProvenance(candidate, 'createSrd52Provenance');
  return Object.freeze(candidate);
}

export function assertAllRowsHaveValidDnd5eProvenance<
  T extends { readonly provenance?: unknown },
>(rows: readonly T[], catalogName: string): void {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Dnd5eProvenanceError(
      'empty_catalog',
      `${catalogName}: catalog must contain at least one provenance-tagged row.`,
    );
  }
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    assertDnd5eProvenance(row?.provenance, `${catalogName}[${i}]`);
  }
}
