/**
 * Lossless adapter mapping existing LookProfile records (`LK-*`) to `.stmod` manifests.
 * Location: src/domains/mods/look-adapter.ts
 *
 * Domain-pure: no React, Node built-ins, Supabase, or infrastructure imports.
 */
import type { LookProfileRecord } from '../look/types.ts';
import {
  STMOD_MANIFEST_SCHEMA_VERSION,
  type InstalledModRecord,
  type LibraryModItem,
  type SagaTreeModManifestV1,
} from './types.ts';

/** Deterministic non-crypto 64-hex digest for in-memory LookProfile manifest adaptation. */
function deterministicHex64(input: string): string {
  const seeds = [
    0x811c9dc5, 0x9e3779b1, 0x85ebca6b, 0xc2b2ae35,
    0x27d4eb2f, 0x165667b1, 0x9e3779f9, 0x7f4a7c15,
  ];
  const primes = [
    0x01000193, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f,
    0x165667b1, 0x01000193, 0x85ebca6b, 0xc2b2ae35,
  ];
  return seeds
    .map((seed, lane) => {
      let h = seed >>> 0;
      const p = primes[lane] ?? 0x01000193;
      for (let i = 0; i < input.length; i += 1) {
        h ^= input.charCodeAt(i) + lane * 17;
        h = Math.imul(h, p) >>> 0;
      }
      return h.toString(16).padStart(8, '0');
    })
    .join('');
}

function toSafeModIdSegment(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 60) : 'legacy';
}

export function adaptLookProfileToModManifest(record: LookProfileRecord): SagaTreeModManifestV1 {
  const publicOrId = record.profile.publicId || record.profile.id;
  const manifestId = `look.${toSafeModIdSegment(publicOrId)}`;
  const versionMajor =
    Number.isInteger(record.profile.currentVersion) && record.profile.currentVersion >= 1
      ? record.profile.currentVersion
      : 1;
  const canonicalKey = JSON.stringify({
    id: record.profile.id,
    publicId: record.profile.publicId ?? null,
    version: versionMajor,
    name: record.current.displayName,
    source: record.current.source,
    capabilities: record.current.capabilities,
    executionModes: record.current.executionModes,
  });

  return {
    schemaVersion: STMOD_MANIFEST_SCHEMA_VERSION,
    id: manifestId,
    name: record.current.displayName,
    kind: 'look',
    version: `${versionMajor}.0.0`,
    sagatreeApi: '^1.0.0',
    author: record.profile.ownerScope === 'system' ? 'SagaTree' : 'Lokal',
    license: 'custom',
    licenseText: 'Lokales SagaTree LookProfile',
    provenance: 'converted-look',
    dependencies: [],
    entrypoints: { look: 'look.json' },
    sha256: deterministicHex64(canonicalKey),
  };
}

export function adaptLookProfileToLibraryMod(record: LookProfileRecord): LibraryModItem {
  const manifest = adaptLookProfileToModManifest(record);
  const archived = record.status === 'archived';
  return {
    key: `look:${record.profile.id}`,
    id: record.profile.id,
    ...(record.profile.publicId ? { publicId: record.profile.publicId } : {}),
    manifestId: manifest.id,
    name: record.current.displayName,
    kind: 'look',
    version: manifest.version,
    author: manifest.author,
    license: manifest.license,
    provenance: manifest.provenance,
    source: 'look-profile',
    status: archived ? 'archived' : 'active',
    enabled: !archived,
    sha256: manifest.sha256,
    lookRecord: record,
  };
}

export function adaptInstalledModToLibraryMod(record: InstalledModRecord): LibraryModItem {
  return {
    key: `mod:${record.id}`,
    id: record.id,
    manifestId: record.manifestId,
    name: record.name,
    kind: record.kind,
    version: record.version,
    author: record.author,
    license: record.license,
    provenance: record.provenance,
    source: record.source,
    status: record.status,
    enabled: record.enabled,
    sha256: record.archiveSha256,
    ...(record.manifest.description ? { description: record.manifest.description } : {}),
    installedMod: record,
  };
}
