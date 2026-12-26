/**
 * Species template preview models — allowlisted first-party mesh paths by species + gender.
 * Location: src/domains/character/avatar/species-template-models-v1.ts
 *
 * Pure domain: no React. Only fixed relative /assets paths (never free client URLs).
 * CC-01: All 7 canonical species share one CC0-1.0 MPFB2 master rig/topology per gender
 * (`masculine`, `feminine`, `neutral`) with sculpted species shape keys (`sd_species_*`),
 * 23 bipolar body/face morph pairs, `sd_age`, 8 face presets, and full ARKit52 LiveAct.
 * Every species resolves as `representation: 'species-native'` for both `preview` and `fidelity`.
 */
import type { CharacterGenderReading } from '../domain/character.entity';
import type { BaseBodySpeciesId } from './base-body-contract';
import { listSpeciesTemplateIds } from './species-template-pack-v1';

export const SPECIES_TEMPLATE_MODELS_CONTRACT_VERSION =
  'SagaTreeSpeciesTemplateModelsV1' as const;

/** Public Vite base for species meshes (VRM primary). */
export const SPECIES_TEMPLATE_MODEL_PUBLIC_BASE = '/assets/avatars/species' as const;

export type SpeciesTemplateMeshQuality = 'preview' | 'fidelity';

export type SpeciesTemplateModelRepresentation =
  | 'species-native'
  | 'fallback-human-preview';

export interface SpeciesTemplateModelResolutionV1 {
  readonly url: string;
  readonly quality: SpeciesTemplateMeshQuality;
  readonly representation: SpeciesTemplateModelRepresentation;
  readonly speciesId: BaseBodySpeciesId;
}

type MasterGenderKey = 'masculine-read' | 'feminine-read' | 'neutral';

/**
 * Canonical CC-01 MPFB2 master VRMs (CC0-1.0, ~5.0–5.4 MB each, 55 bones, 113 shape keys).
 * Shared across all 7 species; `sd_species_<id>` morphs silhouettes & features live without reloading.
 */
const MASTER_GENDER_MESH_PATHS: Readonly<Record<MasterGenderKey, string>> = {
  'masculine-read': `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/sagatree-master-masculine-v1.vrm?v=cc01-master1`,
  'feminine-read': `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/sagatree-master-feminine-v1.vrm?v=cc01-master1`,
  neutral: `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/sagatree-master-neutral-v1.vrm?v=cc01-master1`,
};

export function isBaseBodySpeciesId(value: string): value is BaseBodySpeciesId {
  return (listSpeciesTemplateIds() as readonly string[]).includes(value);
}

function isAllowlistedModelPath(path: string | undefined): path is string {
  if (typeof path !== 'string' || !path.startsWith(`${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/`)) {
    return false;
  }
  // Cache-bust (?v=…) must not fail the extension gate — strip query/hash like normalizeAvatarModelUrl.
  const pathWithoutQuery = path.replace(/[?#].*$/, '').toLowerCase();
  return pathWithoutQuery.endsWith('.glb') || pathWithoutQuery.endsWith('.vrm');
}

function resolveMasterGenderKey(
  genderReading: CharacterGenderReading | undefined,
): MasterGenderKey {
  if (genderReading === 'masculine-read') return 'masculine-read';
  if (genderReading === 'feminine-read') return 'feminine-read';
  return 'neutral';
}

const LEGACY_SPECIES_MODEL_RE =
  /^\/assets\/avatars\/species\/(?:human-(?:male|female|neutral)-quality-20260921-[^/]+\.(?:glb|vrm)|human-preview-lod-v1\.vrm)$/i;

/** Returns true when `url` points to a removed pre-CC-01 September 2026 species asset. */
export function isLegacySpeciesModelUrl(url: string | undefined): boolean {
  if (typeof url !== 'string' || !url) return false;
  const clean = url.replace(/[?#].*$/, '');
  return LEGACY_SPECIES_MODEL_RE.test(clean);
}

/**
 * Remap a persisted legacy species model URL to its CC-01 master VRM URL.
 * Returns `undefined` when `url` is not a legacy species model URL.
 */
export function remapLegacySpeciesModelUrl(
  url: string | undefined,
  genderHint?: CharacterGenderReading,
): string | undefined {
  if (!isLegacySpeciesModelUrl(url)) return undefined;
  const clean = url!.replace(/[?#].*$/, '');
  if (/\/human-male-quality-20260921-/i.test(clean)) {
    return MASTER_GENDER_MESH_PATHS['masculine-read'];
  }
  if (/\/human-female-quality-20260921-/i.test(clean)) {
    return MASTER_GENDER_MESH_PATHS['feminine-read'];
  }
  return MASTER_GENDER_MESH_PATHS[resolveMasterGenderKey(genderHint)];
}

/**
 * Resolve allowlisted template model metadata for viewer, badges, and persist.
 * CC-01: all 7 canonical species resolve directly to the matching master VRM as `species-native`.
 * Returns undefined only when `speciesId` is null or unknown.
 */
export function resolveSpeciesTemplateModel(input: {
  speciesId: BaseBodySpeciesId | null;
  genderReading: CharacterGenderReading | undefined;
  quality?: SpeciesTemplateMeshQuality;
}): SpeciesTemplateModelResolutionV1 | undefined {
  if (!input.speciesId || !isBaseBodySpeciesId(input.speciesId)) return undefined;

  const quality: SpeciesTemplateMeshQuality = input.quality ?? 'preview';
  const candidate = MASTER_GENDER_MESH_PATHS[resolveMasterGenderKey(input.genderReading)];
  if (!isAllowlistedModelPath(candidate)) return undefined;

  return {
    url: candidate,
    quality,
    representation: 'species-native',
    speciesId: input.speciesId,
  };
}

/**
 * Resolve allowlisted template model URL for sheet viewer / persist.
 */
export function resolveSpeciesTemplateModelUrl(input: {
  speciesId: BaseBodySpeciesId | null;
  genderReading: CharacterGenderReading | undefined;
  quality?: SpeciesTemplateMeshQuality;
}): string | undefined {
  return resolveSpeciesTemplateModel(input)?.url;
}

/** All allowlisted canonical master template paths for QA / asset gates. */
export function listSpeciesTemplateModelPaths(): readonly string[] {
  const paths = new Set<string>([
    MASTER_GENDER_MESH_PATHS['masculine-read'],
    MASTER_GENDER_MESH_PATHS['feminine-read'],
    MASTER_GENDER_MESH_PATHS.neutral,
  ]);
  return [...paths];
}
