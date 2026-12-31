/**
 * Strict schema, path-safety, and Phase 1 extension fail-closed validation for `.stmod`.
 * Location: src/domains/mods/validation.ts
 *
 * Domain-pure: no React, Node built-ins, Supabase, or infrastructure imports.
 */
import {
  MOD_KINDS,
  MOD_LICENSE_KINDS,
  MOD_PROVENANCE_KINDS,
  PHASE1_IMPORTABLE_MOD_KINDS,
  STMOD_MANIFEST_SCHEMA_VERSION,
  STMOD_MAX_FILE_COUNT,
  STMOD_MAX_JSON_BYTES,
  STMOD_MAX_PATH_LENGTH,
  STMOD_MAX_UNCOMPRESSED_BYTES,
  type ModKind,
  type ModLicenseKind,
  type ModProvenanceKind,
  type ModValidationIssue,
  type SagaTreeModDependency,
  type SagaTreeModEntrypoints,
  type SagaTreeModLimits,
  type SagaTreeModManifestV1,
} from './types.ts';

const MOD_ID_RE = /^[a-z0-9][a-z0-9._-]{2,79}$/;
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const SEMVER_RANGE_RE = /^[~^<>=*\s0-9A-Za-z.+-]{1,48}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
const WINDOWS_DRIVE_RE = /^[A-Za-z]:/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pushIssue(
  list: ModValidationIssue[],
  code: string,
  path: string,
  message: string,
  severity: 'error' | 'warning' = 'error',
): void {
  list.push({ code, path, message, severity });
}

export function isModKind(value: unknown): value is ModKind {
  return typeof value === 'string' && (MOD_KINDS as readonly string[]).includes(value);
}

export function isModLicenseKind(value: unknown): value is ModLicenseKind {
  return typeof value === 'string' && (MOD_LICENSE_KINDS as readonly string[]).includes(value);
}

export function isModProvenanceKind(value: unknown): value is ModProvenanceKind {
  return typeof value === 'string' && (MOD_PROVENANCE_KINDS as readonly string[]).includes(value);
}

export function isValidModId(value: string): boolean {
  return MOD_ID_RE.test(value);
}

export function isValidSemver(value: string): boolean {
  return SEMVER_RE.test(value);
}

export function isValidSha256Hex(value: string): boolean {
  return SHA256_HEX_RE.test(value);
}

/** Rejects traversal, absolute paths, drive letters, backslashes, URLs, and control chars. */
export function isSafeModRelativePath(value: string): boolean {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > STMOD_MAX_PATH_LENGTH) return false;
  if (value.startsWith('/') || value.startsWith('\\') || value.endsWith('/')) return false;
  if (value.includes('\\') || value.includes('://')) return false;
  if (WINDOWS_DRIVE_RE.test(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  const segments = value.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') return false;
  }
  return true;
}

function validateDependencies(
  raw: unknown,
  issues: ModValidationIssue[],
): readonly SagaTreeModDependency[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    pushIssue(issues, 'invalid-dependencies', 'dependencies', 'dependencies muss ein Array sein.');
    return [];
  }
  if (raw.length > 64) {
    pushIssue(issues, 'too-many-dependencies', 'dependencies', 'Maximal 64 Abhängigkeiten erlaubt.');
    return [];
  }
  const parsed: SagaTreeModDependency[] = [];
  raw.forEach((entry, index) => {
    const base = `dependencies[${index}]`;
    if (!isRecord(entry)) {
      pushIssue(issues, 'invalid-dependency', base, 'Abhängigkeit muss ein Objekt sein.');
      return;
    }
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const versionRange = typeof entry.versionRange === 'string' ? entry.versionRange.trim() : '';
    if (!isValidModId(id)) {
      pushIssue(issues, 'invalid-dependency-id', `${base}.id`, 'Ungültige Abhängigkeits-ID.');
    }
    if (!SEMVER_RANGE_RE.test(versionRange)) {
      pushIssue(
        issues,
        'invalid-dependency-range',
        `${base}.versionRange`,
        'Ungültiger SemVer-Bereich.',
      );
    }
    if (entry.optional !== undefined && typeof entry.optional !== 'boolean') {
      pushIssue(issues, 'invalid-dependency-optional', `${base}.optional`, 'optional muss Boolean sein.');
    }
    parsed.push({
      id,
      versionRange,
      ...(entry.optional === true ? { optional: true } : {}),
    });
  });
  return parsed;
}

function validateEntrypoints(
  raw: unknown,
  issues: ModValidationIssue[],
): SagaTreeModEntrypoints {
  if (!isRecord(raw)) {
    pushIssue(issues, 'invalid-entrypoints', 'entrypoints', 'entrypoints muss ein Objekt sein.');
    return {};
  }
  let look: string | undefined;
  let rules: string | undefined;
  let assets: readonly string[] | undefined;
  let script: string | undefined;

  if (raw.look !== undefined) {
    if (typeof raw.look !== 'string' || !isSafeModRelativePath(raw.look)) {
      pushIssue(issues, 'unsafe-path', 'entrypoints.look', 'Unsicherer oder ungültiger Dateipfad.');
    } else {
      look = raw.look;
    }
  }
  if (raw.rules !== undefined) {
    if (typeof raw.rules !== 'string' || !isSafeModRelativePath(raw.rules)) {
      pushIssue(issues, 'unsafe-path', 'entrypoints.rules', 'Unsicherer oder ungültiger Dateipfad.');
    } else {
      rules = raw.rules;
    }
  }
  if (raw.assets !== undefined) {
    if (!Array.isArray(raw.assets)) {
      pushIssue(issues, 'invalid-entrypoint-assets', 'entrypoints.assets', 'entrypoints.assets muss ein Array sein.');
    } else if (raw.assets.length > STMOD_MAX_FILE_COUNT) {
      pushIssue(
        issues,
        'too-many-assets',
        'entrypoints.assets',
        `Maximal ${STMOD_MAX_FILE_COUNT} Asset-Pfade erlaubt.`,
      );
    } else {
      const safeAssets: string[] = [];
      raw.assets.forEach((item, index) => {
        if (typeof item !== 'string' || !isSafeModRelativePath(item)) {
          pushIssue(
            issues,
            'unsafe-path',
            `entrypoints.assets[${index}]`,
            'Unsicherer oder ungültiger Asset-Dateipfad.',
          );
          return;
        }
        safeAssets.push(item);
      });
      assets = safeAssets;
    }
  }
  if (raw.script !== undefined) {
    if (typeof raw.script !== 'string' || !isSafeModRelativePath(raw.script)) {
      pushIssue(issues, 'unsafe-path', 'entrypoints.script', 'Unsicherer oder ungültiger Skript-Dateipfad.');
    } else {
      script = raw.script;
    }
    pushIssue(
      issues,
      'script-entrypoint-disabled-phase1',
      'entrypoints.script',
      'Script-Extensions sind in Phase 1 deaktiviert und werden erst ab Phase 3 (Sandbox) unterstützt.',
    );
  }

  return {
    ...(look !== undefined ? { look } : {}),
    ...(rules !== undefined ? { rules } : {}),
    ...(assets !== undefined ? { assets } : {}),
    ...(script !== undefined ? { script } : {}),
  };
}

function validateFileHashes(
  raw: unknown,
  issues: ModValidationIssue[],
): Readonly<Record<string, string>> | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    pushIssue(issues, 'invalid-file-hashes', 'fileHashes', 'fileHashes muss ein Objekt sein.');
    return undefined;
  }
  const entries = Object.entries(raw);
  if (entries.length > STMOD_MAX_FILE_COUNT) {
    pushIssue(
      issues,
      'too-many-file-hashes',
      'fileHashes',
      `Maximal ${STMOD_MAX_FILE_COUNT} Datei-Hashes erlaubt.`,
    );
    return undefined;
  }
  const clean: Record<string, string> = {};
  for (const [pathKey, digest] of entries) {
    if (!isSafeModRelativePath(pathKey)) {
      pushIssue(issues, 'unsafe-path', `fileHashes.${pathKey}`, 'Unsicherer Dateipfad in fileHashes.');
      continue;
    }
    if (typeof digest !== 'string' || !isValidSha256Hex(digest)) {
      pushIssue(
        issues,
        'invalid-file-hash',
        `fileHashes.${pathKey}`,
        'Erwartet 64-stelligen hexadezimalen SHA-256-Hash.',
      );
      continue;
    }
    clean[pathKey] = digest;
  }
  return clean;
}

function validateLimits(
  raw: unknown,
  issues: ModValidationIssue[],
): SagaTreeModLimits | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    pushIssue(issues, 'invalid-limits', 'limits', 'limits muss ein Objekt sein.');
    return undefined;
  }
  let totalBytes: number | undefined;
  let assetCount: number | undefined;
  if (raw.totalBytes !== undefined) {
    if (typeof raw.totalBytes !== 'number' || !Number.isInteger(raw.totalBytes) || raw.totalBytes < 0) {
      pushIssue(issues, 'invalid-limit-bytes', 'limits.totalBytes', 'totalBytes muss eine Ganzzahl >= 0 sein.');
    } else if (raw.totalBytes > STMOD_MAX_UNCOMPRESSED_BYTES) {
      pushIssue(
        issues,
        'limit-exceeded-bytes',
        'limits.totalBytes',
        `Maximal ${STMOD_MAX_UNCOMPRESSED_BYTES} Bytes erlaubt.`,
      );
    } else {
      totalBytes = raw.totalBytes;
    }
  }
  if (raw.assetCount !== undefined) {
    if (typeof raw.assetCount !== 'number' || !Number.isInteger(raw.assetCount) || raw.assetCount < 0) {
      pushIssue(issues, 'invalid-limit-assets', 'limits.assetCount', 'assetCount muss eine Ganzzahl >= 0 sein.');
    } else if (raw.assetCount > STMOD_MAX_FILE_COUNT) {
      pushIssue(
        issues,
        'limit-exceeded-assets',
        'limits.assetCount',
        `Maximal ${STMOD_MAX_FILE_COUNT} Dateien erlaubt.`,
      );
    } else {
      assetCount = raw.assetCount;
    }
  }
  return {
    ...(totalBytes !== undefined ? { totalBytes } : {}),
    ...(assetCount !== undefined ? { assetCount } : {}),
  };
}

export type ModManifestValidationResult =
  | {
      readonly ok: true;
      readonly manifest: SagaTreeModManifestV1;
      readonly warnings: readonly ModValidationIssue[];
    }
  | {
      readonly ok: false;
      readonly issues: readonly ModValidationIssue[];
      readonly warnings: readonly ModValidationIssue[];
      readonly manifest?: Partial<SagaTreeModManifestV1>;
    };

export function validateModManifestV1(
  raw: unknown,
  options?: { readonly forPhase1Import?: boolean },
): ModManifestValidationResult {
  const issues: ModValidationIssue[] = [];
  const warnings: ModValidationIssue[] = [];

  if (!isRecord(raw)) {
    pushIssue(issues, 'invalid-manifest', '', 'Manifest muss ein JSON-Objekt sein.');
    return { ok: false, issues, warnings };
  }

  const schemaVersion = raw.schemaVersion;
  if (schemaVersion !== STMOD_MANIFEST_SCHEMA_VERSION) {
    pushIssue(
      issues,
      'unsupported-schema-version',
      'schemaVersion',
      `Erwartet schemaVersion=${STMOD_MANIFEST_SCHEMA_VERSION}.`,
    );
  }

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!isValidModId(id)) {
    pushIssue(
      issues,
      'invalid-id',
      'id',
      'Mod-ID muss 3–80 Zeichen lang sein (Kleinbuchstaben, Ziffern, ., _, -).',
    );
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 1 || name.length > 120) {
    pushIssue(issues, 'invalid-name', 'name', 'Name muss 1–120 Zeichen lang sein.');
  }

  const kind = isModKind(raw.kind) ? raw.kind : undefined;
  if (!kind) {
    pushIssue(
      issues,
      'invalid-kind',
      'kind',
      `Ungültiger Mod-Typ. Erlaubt: ${MOD_KINDS.join(', ')}.`,
    );
  } else if (kind === 'extension') {
    pushIssue(
      issues,
      'extension-disabled-phase1',
      'kind',
      'Script-Extensions (kind="extension") sind in Phase 1 deaktiviert bis zur Sandbox in Phase 3.',
    );
  } else if (
    options?.forPhase1Import &&
    !(PHASE1_IMPORTABLE_MOD_KINDS as readonly string[]).includes(kind)
  ) {
    pushIssue(
      issues,
      'kind-deferred-phase1',
      'kind',
      `Der lokale Import in Phase 1 unterstützt aktuell nur: ${PHASE1_IMPORTABLE_MOD_KINDS.join(', ')}.`,
    );
  }

  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  if (!isValidSemver(version)) {
    pushIssue(issues, 'invalid-version', 'version', 'Version muss gültiges SemVer sein (z. B. 1.0.0).');
  }

  const sagatreeApi = typeof raw.sagatreeApi === 'string' ? raw.sagatreeApi.trim() : '';
  if (!SEMVER_RANGE_RE.test(sagatreeApi)) {
    pushIssue(issues, 'invalid-api-range', 'sagatreeApi', 'Ungültiger sagatreeApi-Versionsbereich.');
  }

  const author = typeof raw.author === 'string' ? raw.author.trim() : '';
  if (author.length < 1 || author.length > 120) {
    pushIssue(issues, 'invalid-author', 'author', 'Autor muss 1–120 Zeichen lang sein.');
  }

  const license = isModLicenseKind(raw.license) ? raw.license : undefined;
  if (!license) {
    pushIssue(
      issues,
      'invalid-license',
      'license',
      `Ungültige Lizenz. Erlaubt: ${MOD_LICENSE_KINDS.join(', ')}.`,
    );
  }

  const licenseText = typeof raw.licenseText === 'string' ? raw.licenseText.trim() : undefined;
  if (license === 'custom' && (!licenseText || licenseText.length > 2000)) {
    pushIssue(issues, 'missing-license-text', 'licenseText', 'Bei license="custom" ist licenseText erforderlich (max. 2000 Zeichen).');
  }

  const provenance = isModProvenanceKind(raw.provenance) ? raw.provenance : undefined;
  if (!provenance) {
    pushIssue(
      issues,
      'invalid-provenance',
      'provenance',
      `Ungültige Herkunft. Erlaubt: ${MOD_PROVENANCE_KINDS.join(', ')}.`,
    );
  }

  const description = typeof raw.description === 'string' ? raw.description.trim() : undefined;
  if (description && description.length > 1000) {
    pushIssue(issues, 'invalid-description', 'description', 'Beschreibung darf maximal 1000 Zeichen lang sein.');
  }

  const sha256 = typeof raw.sha256 === 'string' ? raw.sha256.trim().toLowerCase() : '';
  if (!isValidSha256Hex(sha256)) {
    pushIssue(issues, 'invalid-sha256', 'sha256', 'sha256 muss ein 64-stelliger hexadezimaler SHA-256-Hash sein.');
  }

  const dependencies = validateDependencies(raw.dependencies, issues);
  const entrypoints = validateEntrypoints(raw.entrypoints, issues);
  const fileHashes = validateFileHashes(raw.fileHashes, issues);
  const limits = validateLimits(raw.limits, issues);

  if (provenance === 'ai-assisted') {
    warnings.push({
      code: 'provenance-ai-assisted',
      path: 'provenance',
      message: 'Mod ist als KI-gestützt gekennzeichnet.',
      severity: 'warning',
    });
  }

  const partialManifest: Partial<SagaTreeModManifestV1> = {
    ...(schemaVersion === STMOD_MANIFEST_SCHEMA_VERSION ? { schemaVersion } : {}),
    ...(id ? { id } : {}),
    ...(name ? { name } : {}),
    ...(kind ? { kind } : {}),
    ...(version ? { version } : {}),
    ...(sagatreeApi ? { sagatreeApi } : {}),
    ...(author ? { author } : {}),
    ...(license ? { license } : {}),
    ...(licenseText ? { licenseText } : {}),
    ...(provenance ? { provenance } : {}),
    ...(description ? { description } : {}),
    dependencies,
    entrypoints,
    ...(sha256 ? { sha256 } : {}),
    ...(fileHashes ? { fileHashes } : {}),
    ...(limits ? { limits } : {}),
  };

  if (issues.length > 0 || !kind || !license || !provenance) {
    return { ok: false, issues, warnings, manifest: partialManifest };
  }

  return {
    ok: true,
    warnings,
    manifest: {
      schemaVersion: STMOD_MANIFEST_SCHEMA_VERSION,
      id,
      name,
      kind,
      version,
      sagatreeApi,
      author,
      license,
      ...(licenseText ? { licenseText } : {}),
      provenance,
      ...(description ? { description } : {}),
      dependencies,
      entrypoints,
      sha256,
      ...(fileHashes ? { fileHashes } : {}),
      ...(limits ? { limits } : {}),
    },
  };
}

export type StmodJsonParseResult =
  | {
      readonly ok: true;
      readonly manifest: SagaTreeModManifestV1;
      readonly payload: Record<string, unknown> | null;
      readonly warnings: readonly ModValidationIssue[];
    }
  | {
      readonly ok: false;
      readonly issues: readonly ModValidationIssue[];
      readonly warnings: readonly ModValidationIssue[];
      readonly manifest?: Partial<SagaTreeModManifestV1>;
    };

export function parseStmodJsonDocument(
  text: string,
  options?: { readonly forPhase1Import?: boolean },
): StmodJsonParseResult {
  const byteLength = new TextEncoder().encode(text).byteLength;
  if (byteLength === 0 || byteLength > STMOD_MAX_JSON_BYTES) {
    return {
      ok: false,
      warnings: [],
      issues: [
        {
          code: 'json-size-out-of-bounds',
          path: '',
          message: `JSON-Manifest muss zwischen 1 und ${STMOD_MAX_JSON_BYTES} Bytes groß sein.`,
          severity: 'error',
        },
      ],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      warnings: [],
      issues: [{ code: 'invalid-json', path: '', message: 'Datei ist kein gültiges JSON.', severity: 'error' }],
    };
  }
  if (!isRecord(parsed)) {
    return {
      ok: false,
      warnings: [],
      issues: [{ code: 'invalid-manifest', path: '', message: 'JSON-Wurzel muss ein Objekt sein.', severity: 'error' }],
    };
  }

  const manifestCandidate = isRecord(parsed.manifest) ? parsed.manifest : parsed;
  const payloadCandidate = isRecord(parsed.payload) ? parsed.payload : null;
  const validation = validateModManifestV1(manifestCandidate, options);
  if (validation.ok) {
    return {
      ok: true,
      manifest: validation.manifest,
      payload: payloadCandidate,
      warnings: validation.warnings,
    };
  }
  if ('issues' in validation) {
    return {
      ok: false,
      issues: validation.issues,
      warnings: validation.warnings,
      manifest: validation.manifest,
    };
  }
  return {
    ok: false,
    warnings: validation.warnings,
    issues: [{ code: 'invalid-manifest', path: '', message: 'Manifest konnte nicht validiert werden.', severity: 'error' }],
  };
}
