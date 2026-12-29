/**
 * characterAvatarEditorHelpers — Pure derivation helpers extracted from useCharacterAvatarEditor.
 * Location: src/app/character/edit/characterAvatarEditorHelpers.ts
 */
import {
  applySpeciesTemplateIngress,
  createDefaultAvatarCreatorStyle,
  isBaseBodySpeciesId,
  isCanonicalBodyFamilyId,
  isLegacyHornEarsTraitId,
  isLegacySpeciesModelUrl,
  LIVEACT_GOLDEN_REFERENCE_AVATAR_ID,
  migrateCharacterAvatarDtoToMorph,
  morphToLegacySlider,
  parseSpeciesTemplatePersistenceId,
  readFaceAnchorsFromAvatar,
  resolveAvatarSource,
  SAGA_HUMAN_CANONICAL_V1_ID,
  validateAvatarCreatorStyle,
  validateAvatarMorphInput,
  withAvatarCreatorStyle,
  withAvatarMorphState,
  type AvatarCreatorStyleV1,
  type AvatarMorphEvidenceInput,
  type AvatarSource,
  type AvatarV2Modularity,
  type BaseBodySpeciesId,
  type CanonicalBodyFamilyId,
  type LiveActHumanMeshVariantId,
  type ModularGenerateFlowResultV1,
  type SagaTreeAvatarMorphStateV1,
  type SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar';
import {
  createCharacterStudioAvatar,
  normalizeSafeUrl,
} from '../../../domains/character/use-cases/avatar-presets';
import type { CharacterAppearanceDto } from '../../../domains/character';
import type {
  ImportCompositionState,
  PendingModelLoadFeedback,
} from './characterAvatarEditor.types';

export const RACE_LABEL_TO_SPECIES_ID: Readonly<Record<string, BaseBodySpeciesId>> = {
  human: 'human',
  mensch: 'human',
  elf: 'elf',
  elfe: 'elf',
  dwarf: 'dwarf',
  zwerg: 'dwarf',
  halfling: 'halfling',
  halbling: 'halfling',
  orc: 'orc',
  ork: 'orc',
  cyborg: 'cyborg',
  alien: 'alien',
  'humanoider alien': 'alien',
};

export function isFirstPartyTemplateModelUrl(url: string | undefined): boolean {
  if (!url) return false;
  const clean = url.replace(/[?#].*$/, '');
  return (
    clean.startsWith('/assets/avatars/species/sagatree-master-') ||
    isLegacySpeciesModelUrl(url)
  );
}

export function isLegacyPreviewLodUrl(url: string | undefined): boolean {
  return isLegacySpeciesModelUrl(url);
}

export function resolveEffectiveTemplateSpeciesId(args: {
  avatarSource: AvatarSource;
  characterRace: string;
  selectedTemplateSpeciesId: BaseBodySpeciesId | null;
}): BaseBodySpeciesId | null {
  if (args.avatarSource !== 'sagatree') return null;
  if (args.selectedTemplateSpeciesId) return args.selectedTemplateSpeciesId;
  const normalizedRace = args.characterRace.trim().toLowerCase();
  const mapped = RACE_LABEL_TO_SPECIES_ID[normalizedRace];
  if (mapped) return mapped;
  return isBaseBodySpeciesId(normalizedRace) ? normalizedRace : null;
}

export function buildHumanMeshVariantFeedback(
  next: LiveActHumanMeshVariantId,
): PendingModelLoadFeedback | null {
  if (next === LIVEACT_GOLDEN_REFERENCE_AVATAR_ID) {
    return {
      kind: 'message',
      successTitle: 'Reference VRM geladen',
      successDescription:
        'Diagnose-Avatar mit automatischen Face-Punkten. Dein SagaTree-Face-Mapping bleibt erhalten.',
      errorTitle: 'Reference VRM konnte nicht geladen werden',
    };
  }
  if (next === SAGA_HUMAN_CANONICAL_V1_ID) {
    return {
      kind: 'message',
      successTitle: 'Saga Human Canonical V1 geladen',
      successDescription:
        'PoC-Kandidat mit automatischen Face-Punkten. Dein SagaTree-Face-Mapping bleibt erhalten.',
      errorTitle: 'Saga Human Canonical V1 konnte nicht geladen werden',
    };
  }
  return null;
}

export function buildSpeciesTemplateFeedback(args: {
  labelDe: string;
  warningsDe: readonly string[];
}): PendingModelLoadFeedback {
  return args.warningsDe.length > 0
    ? {
        kind: 'message',
        successTitle: 'Vorlage geladen — einige Kleidungsstücke fehlen',
        successDescription: args.warningsDe[0],
        errorTitle: `Vorlage „${args.labelDe}“ konnte nicht geladen werden`,
      }
    : {
        kind: 'success',
        successTitle: `Vorlage „${args.labelDe}“ geladen`,
        errorTitle: `Vorlage „${args.labelDe}“ konnte nicht geladen werden`,
      };
}

export function buildCurrentAvatar(args: {
  characterRace: string;
  headStyle: string;
  ears: string;
  hairStyle: string;
  clothing: string;
  accessory: string;
  hairColor: string;
  skinTone: string;
  avatarMorph: SagaTreeAvatarMorphStateV1;
  creatorStyle: AvatarCreatorStyleV1;
  avatarSource: AvatarSource;
  selectedTemplateSpeciesId: BaseBodySpeciesId | null;
  speciesTemplateId: string | null;
  avatarBodyFamily: CanonicalBodyFamilyId | null;
  starterWardrobeIds: readonly string[];
  importComposition: ImportCompositionState | null;
  importedModelUrl: string | undefined;
  modularGenerateResult: ModularGenerateFlowResultV1 | null;
  modularityOverride?: AvatarV2Modularity;
  modelUrlOverride?: string;
  templatePreviewUrl: string | undefined;
  comparisonModelUrl: string | null;
  useComparisonMesh: boolean;
  comparisonFaceAnchorsManifest: SagaTreeFaceAnchorsManifestV1 | null;
  faceAnchorsManifest: SagaTreeFaceAnchorsManifestV1 | null;
}): ReturnType<typeof createCharacterStudioAvatar> {
  // Comparison mesh: session anchors or none → runtime loads the asset sidecar face-anchors.json.
  const activeFaceAnchors = args.useComparisonMesh
    ? args.comparisonFaceAnchorsManifest
    : args.faceAnchorsManifest;
  // Native template preview wins over a persisted face3 model_url so reopen stays light.
  const modelUrl =
    args.modelUrlOverride ??
    args.comparisonModelUrl ??
    (args.avatarSource === 'sagatree' && args.selectedTemplateSpeciesId
      ? args.templatePreviewUrl
      : undefined) ??
    args.importedModelUrl ??
    args.templatePreviewUrl;
  const base = createCharacterStudioAvatar({
    race: args.characterRace,
    head: args.headStyle,
    ears: args.ears,
    hairStyle: args.hairStyle,
    clothing: args.clothing,
    accessory: args.accessory === 'none' ? undefined : args.accessory,
    hairColor: args.hairColor,
    skinTone: args.skinTone,
    bodySize: morphToLegacySlider(args.avatarMorph.body.build),
    height: morphToLegacySlider(args.avatarMorph.body.height),
    modelUrl,
    source: args.avatarSource,
  });
  const withMorph = withAvatarCreatorStyle(
    withAvatarMorphState(base, {
      ...args.avatarMorph,
      colors: {
        ...args.avatarMorph.colors,
        hair: args.hairColor,
        skin: args.skinTone,
        eyes: args.creatorStyle.eyes.leftIrisColor,
      },
    }),
    {
      ...args.creatorStyle,
      hair: {
        ...args.creatorStyle.hair,
        baseColor: args.hairColor,
      },
    },
  );
  if (args.avatarSource === 'import' && args.importComposition) {
    return {
      ...withMorph,
      body_family: args.importComposition.bodyFamily,
      body_compatibility: args.importComposition.bodyCompatibility,
      anatomy: args.importComposition.anatomy,
      modularity: args.importComposition.modularity,
      ...(activeFaceAnchors ? { face_anchors: activeFaceAnchors } : {}),
    };
  }
  // Native template OR modular generate (#269): family + wardrobe without requiring species.
  if (args.avatarBodyFamily && args.starterWardrobeIds.length > 0) {
    return {
      ...withMorph,
      ...(args.speciesTemplateId ? { template_id: args.speciesTemplateId } : {}),
      body_family: args.avatarBodyFamily,
      body_compatibility: args.avatarBodyFamily,
      anatomy: 'humanoid' as const,
      modularity:
        args.modularityOverride ??
        args.modularGenerateResult?.modularity ??
        args.importComposition?.modularity ??
        ('modular-parts' as const),
      starter_wardrobe: [...args.starterWardrobeIds],
      ...(activeFaceAnchors ? { face_anchors: activeFaceAnchors } : {}),
    };
  }
  if (!args.speciesTemplateId || !args.avatarBodyFamily) {
    return activeFaceAnchors ? { ...withMorph, face_anchors: activeFaceAnchors } : withMorph;
  }
  return {
    ...withMorph,
    template_id: args.speciesTemplateId,
    body_family: args.avatarBodyFamily,
    anatomy: 'humanoid' as const,
    modularity: 'modular-parts' as const,
    starter_wardrobe: [...args.starterWardrobeIds],
    ...(activeFaceAnchors ? { face_anchors: activeFaceAnchors } : {}),
  };
}

export type HydratedAvatarState = {
  portraitUrl: string;
  bodySize: number[];
  height: number[];
  headStyle: string;
  ears: string;
  hairStyle: string;
  hairColor: string;
  skinTone: string;
  clothing: string;
  accessory: string;
  avatarSource: AvatarSource;
  faceAnchorsManifest: SagaTreeFaceAnchorsManifestV1 | null;
  avatarMorph: SagaTreeAvatarMorphStateV1;
  creatorStyle: AvatarCreatorStyleV1;
  importedModelUrl: string | undefined;
  speciesTemplateId: string | null;
  avatarBodyFamily: CanonicalBodyFamilyId | null;
  starterWardrobeIds: readonly string[];
  importComposition: ImportCompositionState | null;
  importMorphEvidence: AvatarMorphEvidenceInput | null;
};

export function deriveHydratedAvatarState(
  appearance: CharacterAppearanceDto,
  portraitUrlRaw: string | undefined,
): HydratedAvatarState {
  const restoredSource = resolveAvatarSource({
    source: appearance.avatar?.source,
    provider: appearance.avatar?.provider,
    modelUrl: appearance.avatar?.model_url,
  });
  const restoredHairHex = appearance.hair_color || appearance.avatar?.colors.hair || '#3f2a1d';
  const restoredEyesHex = appearance.avatar?.colors.eyes || '#3B9AD9';
  let creatorStyle: AvatarCreatorStyleV1;
  if (appearance.avatar?.creator_style) {
    creatorStyle = validateAvatarCreatorStyle(appearance.avatar.creator_style);
  } else {
    const seeded = createDefaultAvatarCreatorStyle();
    creatorStyle = validateAvatarCreatorStyle({
      ...seeded,
      hair: { ...seeded.hair, baseColor: restoredHairHex },
      eyes: {
        ...seeded.eyes,
        leftIrisColor: restoredEyesHex,
        rightIrisColor: restoredEyesHex,
      },
    });
  }
  const restoredTemplateId =
    typeof appearance.avatar?.template_id === 'string' ? appearance.avatar.template_id : null;
  const restoredSpecies = parseSpeciesTemplatePersistenceId(restoredTemplateId);
  // Native template or first-party master/legacy URL: clear importedModelUrl so editor resolves dynamically by gender/species.
  const importedModelUrl =
    restoredSource === 'sagatree' &&
    (restoredSpecies || isFirstPartyTemplateModelUrl(appearance.avatar?.model_url))
      ? undefined
      : appearance.avatar?.model_url;

  let speciesTemplateId: string | null = null;
  let avatarBodyFamily: CanonicalBodyFamilyId | null = null;
  let starterWardrobeIds: readonly string[] = [];
  if (restoredSpecies) {
    speciesTemplateId = restoredTemplateId;
    avatarBodyFamily = isCanonicalBodyFamilyId(appearance.avatar?.body_family)
      ? appearance.avatar.body_family
      : applySpeciesTemplateIngress(restoredSpecies).bodyFamily;
    starterWardrobeIds =
      Array.isArray(appearance.avatar?.starter_wardrobe) &&
      appearance.avatar.starter_wardrobe.length > 0
        ? appearance.avatar.starter_wardrobe
        : applySpeciesTemplateIngress(restoredSpecies).starterWardrobeIds;
  } else if (isCanonicalBodyFamilyId(appearance.avatar?.body_family)) {
    avatarBodyFamily = appearance.avatar.body_family;
    starterWardrobeIds = Array.isArray(appearance.avatar?.starter_wardrobe)
      ? appearance.avatar.starter_wardrobe
      : [];
  }

  let importComposition: ImportCompositionState | null = null;
  let importMorphEvidence: AvatarMorphEvidenceInput | null = null;
  if (restoredSource === 'import' && appearance.avatar) {
    const anatomy =
      appearance.avatar.anatomy === 'custom-creature' ||
      appearance.avatar.anatomy === 'humanoid' ||
      appearance.avatar.anatomy === 'unknown'
        ? appearance.avatar.anatomy
        : appearance.avatar.anatomy === 'non-humanoid'
          ? 'custom-creature'
          : 'unknown';
    const modularity =
      appearance.avatar.modularity === 'modular-parts' ||
      appearance.avatar.modularity === 'limited' ||
      appearance.avatar.modularity === 'monolithic'
        ? appearance.avatar.modularity
        : appearance.avatar.modularity === 'none'
          ? 'monolithic'
          : 'limited';
    const bodyFamily =
      appearance.avatar.body_family === 'standard' ||
      appearance.avatar.body_family === 'compact' ||
      appearance.avatar.body_family === 'heavy' ||
      appearance.avatar.body_family === 'custom'
        ? appearance.avatar.body_family
        : 'custom';
    const bodyCompatibility =
      appearance.avatar.body_compatibility === 'standard' ||
      appearance.avatar.body_compatibility === 'compact' ||
      appearance.avatar.body_compatibility === 'heavy' ||
      appearance.avatar.body_compatibility === 'custom' ||
      appearance.avatar.body_compatibility === 'unknown'
        ? appearance.avatar.body_compatibility
        : bodyFamily === 'custom'
          ? 'custom'
          : 'unknown';
    importComposition = { anatomy, bodyFamily, bodyCompatibility, modularity };
    importMorphEvidence = { hasBodyMorphTargets: false, hasFaceMorphTargets: false };
  }

  return {
    portraitUrl: portraitUrlRaw ? (normalizeSafeUrl(portraitUrlRaw) ?? '') : '',
    bodySize: [appearance.body_size ?? 50],
    height: [appearance.height ?? 50],
    headStyle: appearance.face_features || appearance.avatar?.traits.head || 'human-balanced',
    ears: appearance.avatar?.traits.ears || 'round',
    hairStyle: appearance.hair_style || appearance.avatar?.traits.hair || 'short',
    hairColor: restoredHairHex,
    skinTone: appearance.skin_tone || appearance.avatar?.colors.skin || '#c58c6a',
    clothing: appearance.clothing || appearance.avatar?.traits.clothing || 'none',
    accessory: appearance.avatar?.traits.accessory ?? 'none',
    avatarSource: restoredSource,
    faceAnchorsManifest: isLegacySpeciesModelUrl(appearance.avatar?.model_url)
      ? null
      : readFaceAnchorsFromAvatar(appearance.avatar ?? null),
    avatarMorph: appearance.avatar?.morph
      ? validateAvatarMorphInput(appearance.avatar.morph).state
      : migrateCharacterAvatarDtoToMorph(appearance.avatar ?? null),
    creatorStyle,
    importedModelUrl,
    speciesTemplateId,
    avatarBodyFamily,
    starterWardrobeIds,
    importComposition,
    importMorphEvidence,
  };
}

/** Preserve legacy horn trait stored in `traits.ears` when user switches to a true ear preset. */
export function migrateLegacyHornStyleFromEars(
  prev: AvatarCreatorStyleV1,
  previousEars: string,
  nextEars: string,
): AvatarCreatorStyleV1 {
  if (!isLegacyHornEarsTraitId(previousEars) || isLegacyHornEarsTraitId(nextEars) || prev.horns?.traitId) {
    return prev;
  }
  return validateAvatarCreatorStyle({
    ...prev,
    horns: {
      ...(prev.horns ?? { color: '#28201E', scale: 1, offsetX: 0, offsetY: 0, tilt: 0, shape: 'curved' }),
      traitId: previousEars,
    },
  });
}
