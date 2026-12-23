/**
 * Species template preview models — allowlisted first-party mesh paths by species + gender.
 * Location: src/domains/character/avatar/species-template-models-v1.ts
 *
 * Pure domain: no React. Only fixed relative /assets paths (never free client URLs).
 * Human unset / diverse gender resolves to the committed neutral preview LOD (never undefined).
 * Species without their own committed VRM resolve to the same preview LOD marked as
 * `representation: 'fallback-human-preview'` so the 3D stage stays usable and honest.
 *
 * Dual quality (#perf-speed):
 * - preview: light editor LOD under species/ (≤~10 MB) — default critical path; committed for CI/prod
 * - fidelity: face3 HQ VRM for binary human genders; preview LOD fallback otherwise
 *
 * Human fidelity bases: quality-20260921 m5/f5 face3 current-HEAD reauthor VRM 1.0 (#423).
 * Generic GLB remains published as fallback/source; no rollback picker.
 */
import type { CharacterGenderReading } from '../domain/character.entity';
import type { BaseBodySpeciesId } from './base-body-contract';
import { listSpeciesTemplateIds } from './species-template-pack-v1';

export const SPECIES_TEMPLATE_MODELS_CONTRACT_VERSION =
  'SagaTreeSpeciesTemplateModelsV1' as const;

/** Public Vite base for pilot species meshes (VRM primary / GLB fallback). */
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

type GenderMeshKey = 'masculine-read' | 'feminine-read';

/**
 * Light editor preview — committed under species/ (~9.8 MB vs 28–34 MB face3).
 * Also serves as the explicit neutral default for unset/diverse human and as the
 * tagged preview fallback for species whose own VRM is not committed yet.
 */
const HUMAN_PREVIEW_LOD_PATH =
  `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/human-preview-lod-v1.vrm?v=preview-lod1` as const;

/** HQ / fidelity Human meshes — persist + LiveAct face fidelity. */
const SPECIES_GENDER_MESH_FIDELITY: Readonly<
  Partial<Record<BaseBodySpeciesId, Readonly<Record<GenderMeshKey, string>>>>
> = {
  human: {
    'masculine-read': `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/human-male-quality-20260921-m5-face3.vrm?v=quality5-face3-repro1`,
    'feminine-read': `${SPECIES_TEMPLATE_MODEL_PUBLIC_BASE}/human-female-quality-20260921-f5-face3.vrm?v=quality5-face3-repro1`,
  },
};

const SPECIES_GENDER_MESH_PREVIEW: Readonly<
  Partial<Record<BaseBodySpeciesId, Readonly<Record<GenderMeshKey, string>>>>
> = {
  human: {
    'masculine-read': HUMAN_PREVIEW_LOD_PATH,
    'feminine-read': HUMAN_PREVIEW_LOD_PATH,
  },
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

/**
 * Resolve allowlisted template model metadata for viewer, badges, and persist.
 * Default quality is `preview` (editor critical path). Use `fidelity` for save / LiveAct HQ.
 * Returns undefined only when `speciesId` is null or unknown.
 */
export function resolveSpeciesTemplateModel(input: {
  speciesId: BaseBodySpeciesId | null;
  genderReading: CharacterGenderReading | undefined;
  quality?: SpeciesTemplateMeshQuality;
}): SpeciesTemplateModelResolutionV1 | undefined {
  if (!input.speciesId || !isBaseBodySpeciesId(input.speciesId)) return undefined;

  const quality: SpeciesTemplateMeshQuality = input.quality ?? 'preview';
  const catalog =
    quality === 'fidelity' ? SPECIES_GENDER_MESH_FIDELITY : SPECIES_GENDER_MESH_PREVIEW;
  const byGender = catalog[input.speciesId];
  const isBinaryGender =
    input.genderReading === 'masculine-read' || input.genderReading === 'feminine-read';

  if (byGender) {
    const candidate = isBinaryGender
      ? byGender[input.genderReading as GenderMeshKey]
      : HUMAN_PREVIEW_LOD_PATH;
    if (isAllowlistedModelPath(candidate)) {
      return {
        url: candidate,
        quality,
        representation: 'species-native',
        speciesId: input.speciesId,
      };
    }
  }

  if (!isAllowlistedModelPath(HUMAN_PREVIEW_LOD_PATH)) return undefined;
  return {
    url: HUMAN_PREVIEW_LOD_PATH,
    quality,
    representation: 'fallback-human-preview',
    speciesId: input.speciesId,
  };
}

/**
 * Resolve allowlisted template model URL for sheet viewer / persist.
 * Default quality is `preview` (editor critical path). Use `fidelity` for save / LiveAct HQ.
 */
export function resolveSpeciesTemplateModelUrl(input: {
  speciesId: BaseBodySpeciesId | null;
  genderReading: CharacterGenderReading | undefined;
  quality?: SpeciesTemplateMeshQuality;
}): string | undefined {
  return resolveSpeciesTemplateModel(input)?.url;
}

/** All allowlisted template paths (preview + fidelity) for QA / asset gates. */
export function listSpeciesTemplateModelPaths(): readonly string[] {
  const paths = new Set<string>();
  for (const speciesId of listSpeciesTemplateIds()) {
    const fidelity = SPECIES_GENDER_MESH_FIDELITY[speciesId];
    const preview = SPECIES_GENDER_MESH_PREVIEW[speciesId];
    if (fidelity) {
      paths.add(fidelity['masculine-read']);
      paths.add(fidelity['feminine-read']);
    }
    if (preview) {
      paths.add(preview['masculine-read']);
      paths.add(preview['feminine-read']);
    }
  }
  paths.add(HUMAN_PREVIEW_LOD_PATH);
  return [...paths];
}
