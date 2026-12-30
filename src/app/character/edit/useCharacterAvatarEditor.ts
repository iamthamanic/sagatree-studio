/**
 * useCharacterAvatarEditor — Appearance + Avatar-V2 + Meshy/Upload local state for CharacterEditor (#307).
 * Location: src/app/character/edit/useCharacterAvatarEditor.ts
 *
 * Behavior-neutral extract of the avatar cluster from CharacterEditor (NPC-editor pattern).
 * CharacterEditor remains the composition root and owns save/load/bootstrap orchestration.
 */
import { useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import { toast } from 'sonner@2.0.3';
import { useMediaOptimizeIntake } from '../../media';
import type { AvatarPortraitCaptureHandle } from '../avatar/AvatarCanvas';
import type { MeshyAvatarJobUiState } from '../avatar/AvatarMeshyPanel';
import { isAvatarDevToolsEnabled } from '../avatar/avatar-dev-tools-flag';
import { useAvatarComposition } from '../avatar/useAvatarComposition';
import { useAvatarEditorSurfaces } from '../avatar/useAvatarEditorSurfaces';
import type {
  AvatarSource,
  AvatarTraitGroupId,
  BaseBodySpeciesId,
  AvatarMorphEvidenceInput,
  BodyConversionResultV1,
  CanonicalBodyFamilyId,
  GenerateProductModeId,
  ImportOriginalKeepSeedV1,
  ModularGenerateFlowResultV1,
  SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar';
import {
  applyAlienBodyFamilyOverride,
  applySpeciesTemplateIngress,
  buildGenerateEditorSeed,
  createDefaultAvatarCreatorStyle,
  createDefaultAvatarMorphState,
  createSpeciesTemplateV1,
  evaluateAvatarSourceSwitch,
  isBaseBodySpeciesId,
  isCanonicalBodyFamilyId,
  isLegacySpeciesModelUrl,
  LIVEACT_GOLDEN_REFERENCE_AVATAR_ID,
  listLiveActHumanMeshVariantOptions,
  morphEvidenceFromImportAnalysis,
  morphToLegacySlider,
  parseSpeciesTemplatePersistenceId,
  readFaceAnchorsFromAvatar,
  resolveAvatarSource,
  resolveLiveActHumanMeshVariantModelUrl,
  resolveSpeciesTemplateModel,
  resolveSpeciesTemplateModelUrl,
  runModularGenerateFlow,
  validateAvatarCreatorStyle,
  validateFaceAnchorsManifestV1,
  withAvatarMorphState,
  type AvatarCreatorStyleV1,
  type AvatarMorphFaceKey,
  type LiveActHumanMeshVariantId,
  type SagaTreeAvatarMorphStateV1,
} from '../../../domains/character/avatar';
import { getAvatarRacePreset } from '../../../domains/character/use-cases/avatar-presets';
import type { CharacterAppearanceDto } from '../../../domains/character';
import { characterService } from '../../../infrastructure/character/character-service';
import type {
  CharacterAvatarEditorApi,
  ImportCompositionState,
  PendingModelLoadFeedback,
  UseCharacterAvatarEditorArgs,
} from './characterAvatarEditor.types';
import {
  buildCurrentAvatar,
  buildHumanMeshVariantFeedback,
  buildSpeciesTemplateFeedback,
  deriveHydratedAvatarState,
  isFirstPartyTemplateModelUrl,
  isLegacyPreviewLodUrl,
  migrateLegacyHornStyleFromEars,
  resolveEffectiveTemplateSpeciesId,
} from './characterAvatarEditorHelpers';

export type { CharacterAvatarEditorApi, UseCharacterAvatarEditorArgs };

export function useCharacterAvatarEditor({
  characterRace,
  characterName,
  onCharacterRaceChange,
  genderReading,
}: UseCharacterAvatarEditorArgs): CharacterAvatarEditorApi {
  const initialPreset = getAvatarRacePreset('human');
  const [bodySize, setBodySize] = useState([initialPreset.bodySize]);
  const [height, setHeight] = useState([initialPreset.height]);
  const [headStyle, setHeadStyle] = useState(initialPreset.head);
  const [ears, setEars] = useState(initialPreset.ears);
  const [hairStyle, setHairStyle] = useState(initialPreset.hair);
  const [hairColor, setHairColor] = useState(initialPreset.hairColor);
  const [skinTone, setSkinTone] = useState(initialPreset.skinTone);
  const [clothing, setClothing] = useState(initialPreset.clothing);
  const [accessory, setAccessory] = useState(initialPreset.accessory ?? 'none');

  const [portraitUrl, setPortraitUrl] = useState('');
  const portraitIntake = useMediaOptimizeIntake({
    profileId: 'character-portrait',
    kind: 'image',
  });
  const [importedModelUrl, setImportedModelUrl] = useState<string | undefined>(undefined);
  const [avatarSource, setAvatarSource] = useState<AvatarSource>('sagatree');
  const [meshyUi, setMeshyUi] = useState<MeshyAvatarJobUiState | null>(null);
  const [sagaTreeDirty, setSagaTreeDirty] = useState(false);
  const [faceAnchorsManifest, setFaceAnchorsManifest] =
    useState<SagaTreeFaceAnchorsManifestV1 | null>(null);
  const [avatarMorph, setAvatarMorph] = useState<SagaTreeAvatarMorphStateV1>(() =>
    createDefaultAvatarMorphState(),
  );
  const [creatorStyle, setCreatorStyle] = useState<AvatarCreatorStyleV1>(() =>
    createDefaultAvatarCreatorStyle(),
  );
  const [speciesTemplateId, setSpeciesTemplateId] = useState<string | null>(null);
  /** Session comparison: SagaTree Human vs Reference VRM vs Canonical candidate (not persisted). */
  const [humanMeshVariant, setHumanMeshVariant] =
    useState<LiveActHumanMeshVariantId>('sagatree-human');
  /** Face Setup on a comparison mesh — session only, per mesh (other topologies); never persisted. */
  const [comparisonFaceAnchorsByVariant, setComparisonFaceAnchorsByVariant] = useState<
    Partial<Record<LiveActHumanMeshVariantId, SagaTreeFaceAnchorsManifestV1>>
  >({});
  const [avatarBodyFamily, setAvatarBodyFamily] = useState<CanonicalBodyFamilyId | null>(null);
  const [starterWardrobeIds, setStarterWardrobeIds] = useState<readonly string[]>([]);
  const [templateWarningsDe, setTemplateWarningsDe] = useState<readonly string[]>([]);
  /** Composition axes from Import Flow v2 analysis — never invented client-side. */
  const [importComposition, setImportComposition] = useState<ImportCompositionState | null>(null);
  const [importMorphEvidence, setImportMorphEvidence] = useState<AvatarMorphEvidenceInput | null>(null);
  const [modularGenerateResult, setModularGenerateResult] =
    useState<ModularGenerateFlowResultV1 | null>(null);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarCanvasRef = useRef<HTMLCanvasElement>(null);
  const portraitCaptureRef = useRef<AvatarPortraitCaptureHandle | null>(null);
  const pendingAutoPortraitRef = useRef(false);
  const pendingModelLoadFeedbackRef = useRef<PendingModelLoadFeedback | null>(null);

  const selectedTemplateSpeciesId = useMemo((): BaseBodySpeciesId | null => {
    return parseSpeciesTemplatePersistenceId(speciesTemplateId);
  }, [speciesTemplateId]);

  const effectiveTemplateSpeciesId = useMemo(
    () =>
      resolveEffectiveTemplateSpeciesId({
        avatarSource,
        characterRace,
        selectedTemplateSpeciesId,
      }),
    [avatarSource, characterRace, selectedTemplateSpeciesId],
  );

  const comparisonModelUrl =
    avatarSource === 'sagatree' && effectiveTemplateSpeciesId === 'human'
      ? resolveLiveActHumanMeshVariantModelUrl(humanMeshVariant)
      : null;
  const useComparisonMesh = comparisonModelUrl !== null;
  const comparisonFaceAnchorsManifest = comparisonFaceAnchorsByVariant[humanMeshVariant] ?? null;

  const templatePreviewResolution = useMemo(
    () =>
      avatarSource === 'sagatree'
        ? resolveSpeciesTemplateModel({
            speciesId: effectiveTemplateSpeciesId,
            genderReading,
            quality: 'preview',
          })
        : undefined,
    [avatarSource, effectiveTemplateSpeciesId, genderReading],
  );

  const speciesFallbackNoticeDe = useMemo(() => {
    if (avatarSource !== 'sagatree' || useComparisonMesh) return null;
    if (importedModelUrl && !selectedTemplateSpeciesId) return null;
    if (templatePreviewResolution?.representation !== 'fallback-human-preview') return null;
    const speciesLabelDe = createSpeciesTemplateV1(templatePreviewResolution.speciesId).labelDe;
    return `Eigenes 3D-Modell für ${speciesLabelDe} folgt — Basis-Vorschau aktiv`;
  }, [
    avatarSource,
    importedModelUrl,
    selectedTemplateSpeciesId,
    templatePreviewResolution,
    useComparisonMesh,
  ]);

  const currentAvatar = useMemo(
    () => {
      // Editor critical path: light preview mesh (canonical). Never put face3 HQ on first paint.
      const templatePreviewUrl = templatePreviewResolution?.url;
      const modelUrlOverride =
        comparisonModelUrl ??
        (avatarSource === 'sagatree' && selectedTemplateSpeciesId ? templatePreviewUrl : undefined) ??
        importedModelUrl ??
        templatePreviewUrl;
      const built = buildCurrentAvatar({
        characterRace,
        headStyle,
        ears,
        hairStyle,
        clothing,
        accessory,
        hairColor,
        skinTone,
        avatarMorph,
        creatorStyle,
        avatarSource,
        selectedTemplateSpeciesId,
        speciesTemplateId,
        avatarBodyFamily,
        starterWardrobeIds,
        importComposition,
        importedModelUrl,
        modularGenerateResult,
        modularityOverride: modularGenerateResult?.modularity,
        modelUrlOverride,
        templatePreviewUrl,
        comparisonModelUrl,
        useComparisonMesh,
        comparisonFaceAnchorsManifest,
        faceAnchorsManifest,
      });
      return withAvatarMorphState(built, {
        ...avatarMorph,
        colors: { ...avatarMorph.colors, hair: hairColor, skin: skinTone, eyes: creatorStyle.eyes.leftIrisColor },
      });
    },
    [
      accessory,
      avatarBodyFamily,
      avatarMorph,
      avatarSource,
      characterRace,
      clothing,
      comparisonFaceAnchorsManifest,
      comparisonModelUrl,
      creatorStyle,
      ears,
      faceAnchorsManifest,
      hairColor,
      hairStyle,
      headStyle,
      importComposition,
      importedModelUrl,
      modularGenerateResult,
      selectedTemplateSpeciesId,
      skinTone,
      speciesTemplateId,
      starterWardrobeIds,
      templatePreviewResolution,
      useComparisonMesh,
    ],
  );

  const avatarForPersist = useMemo(() => {
    // CC-01: All 7 species resolve to species-native canonical master VRMs (masculine/feminine/neutral).
    // Only strip session-only comparison meshes and never pin fallback-human-preview URLs.
    const fidelitySpeciesId =
      selectedTemplateSpeciesId ??
      (avatarSource === 'sagatree' ? (effectiveTemplateSpeciesId ?? (useComparisonMesh ? ('human' as const) : null)) : null);
    const fidelityResolution =
      avatarSource === 'sagatree'
        ? resolveSpeciesTemplateModel({
            speciesId: fidelitySpeciesId,
            genderReading,
            quality: 'fidelity',
          })
        : undefined;
    const fidelityUrl =
      fidelityResolution?.representation === 'species-native'
        ? fidelityResolution.url
        : undefined;
    const currentIsLegacyPreview =
      avatarSource === 'sagatree' &&
      !importedModelUrl &&
      isLegacyPreviewLodUrl(currentAvatar.model_url);
    if (useComparisonMesh) {
      // Comparison meshes are session-only: persist the SagaTree mesh + its own anchors, never theirs.
      const { face_anchors: _comparisonAnchors, ...rest } = currentAvatar;
      return {
        ...rest,
        model_url: fidelityUrl ?? undefined,
        ...(faceAnchorsManifest ? { face_anchors: faceAnchorsManifest } : {}),
      };
    }
    if (fidelityUrl && currentAvatar.model_url !== fidelityUrl) {
      return { ...currentAvatar, model_url: fidelityUrl };
    }
    if (currentIsLegacyPreview && !fidelityUrl) {
      return { ...currentAvatar, model_url: undefined };
    }
    if (
      avatarSource === 'sagatree' &&
      !selectedTemplateSpeciesId &&
      isFirstPartyTemplateModelUrl(currentAvatar.model_url)
    ) {
      // Never pin a first-party master URL without template_id (keeps gender switching unlocked on reload).
      return { ...currentAvatar, model_url: undefined };
    }
    return currentAvatar;
  }, [
    avatarSource,
    currentAvatar,
    effectiveTemplateSpeciesId,
    faceAnchorsManifest,
    genderReading,
    importedModelUrl,
    selectedTemplateSpeciesId,
    useComparisonMesh,
  ]);

  const setHumanMeshVariantSafe = (next: LiveActHumanMeshVariantId) => {
    if (next === humanMeshVariant) return;
    if (
      next !== 'sagatree-human' &&
      (!isAvatarDevToolsEnabled() ||
        avatarSource !== 'sagatree' ||
        effectiveTemplateSpeciesId !== 'human')
    ) {
      return;
    }
    setHumanMeshVariant(next);
    pendingModelLoadFeedbackRef.current =
      next === LIVEACT_GOLDEN_REFERENCE_AVATAR_ID || next !== 'sagatree-human'
        ? buildHumanMeshVariantFeedback(next)
        : null;
  };

  const requestAutoPortraitAfterModel = () => {
    pendingAutoPortraitRef.current = true;
  };

  const applyImportOriginalKeep = (seed: ImportOriginalKeepSeedV1) => {
    pendingModelLoadFeedbackRef.current = null;
    setImportedModelUrl(seed.modelUrl);
    setAvatarSource('import');
    setSpeciesTemplateId(null);
    setStarterWardrobeIds([]);
    setTemplateWarningsDe([]);
    setFaceAnchorsManifest(null);
    setImportComposition({
      anatomy: seed.anatomy,
      bodyFamily: seed.bodyFamily,
      bodyCompatibility: seed.bodyCompatibility,
      modularity: seed.modularity,
    });
    // Custom creature: never invent morph targets; fail-closed evidence only.
    setImportMorphEvidence(
      morphEvidenceFromImportAnalysis({
        anatomy: seed.anatomy,
        modularity: seed.modularity,
      }),
    );
    setAvatarBodyFamily(isCanonicalBodyFamilyId(seed.bodyFamily) ? seed.bodyFamily : null);
    requestAutoPortraitAfterModel();
    toast.success(
      seed.anatomy === 'custom-creature'
        ? 'Eigener Körper behalten — ohne Humanoid-Morph-Zwang'
        : 'Originalkörper behalten — Editor bereit',
    );
  };

  const applyBodyConversion = (result: BodyConversionResultV1) => {
    if (result.status === 'failed') {
      toast.error(result.limitationsDe[0] ?? 'Conversion fehlgeschlagen — Original unverändert');
      return;
    }
    // Converted artifact uses canonical body — clear external mesh URL.
    pendingModelLoadFeedbackRef.current = null;
    setImportedModelUrl(undefined);
    setAvatarSource('sagatree');
    setFaceAnchorsManifest(null);
    setSpeciesTemplateId(null);
    setStarterWardrobeIds([]);
    setTemplateWarningsDe(result.limitationsDe);
    setImportComposition(null);
    setImportMorphEvidence(null);
    setAvatarBodyFamily(result.targetFamily);
    setAvatarMorph(result.morphState);
    setHeadStyle(result.traits.head);
    setEars(result.traits.ears);
    setHairStyle(result.traits.hair);
    setClothing(result.traits.clothing);
    setAccessory(result.traits.accessory === 'none' ? 'none' : result.traits.accessory);
    setHairColor(result.colors.hair);
    setSkinTone(result.colors.skin);
    setCreatorStyle((prev) =>
      validateAvatarCreatorStyle({ ...prev, hair: { ...prev.hair, baseColor: result.colors.hair } }),
    );
    setBodySize([morphToLegacySlider(result.morphState.body.build)]);
    setHeight([morphToLegacySlider(result.morphState.body.height)]);
    setSagaTreeDirty(true);
    toast.success(
      result.status === 'degraded'
        ? `Übertragen auf ${result.targetFamily} (eingeschränkt)`
        : `Übertragen auf ${result.targetFamily}`,
      { description: result.tradeoffCopyDe },
    );
  };

  const applySpeciesTemplate = (speciesId: BaseBodySpeciesId, options?: { syncRace?: boolean }) => {
    const seed = applySpeciesTemplateIngress(speciesId);
    const nextModelUrl = resolveSpeciesTemplateModelUrl({
      speciesId,
      genderReading,
      quality: 'preview',
    });
    const willReloadModel = nextModelUrl !== currentAvatar.model_url;
    if (options?.syncRace !== false) onCharacterRaceChange(speciesId);
    setAvatarSource('sagatree');
    setImportedModelUrl(undefined);
    setImportComposition(null);
    setImportMorphEvidence(null);
    setFaceAnchorsManifest(null);
    setHumanMeshVariant('sagatree-human');
    setSpeciesTemplateId(seed.templateId);
    setAvatarBodyFamily(seed.bodyFamily);
    setStarterWardrobeIds(seed.starterWardrobeIds);
    setTemplateWarningsDe(seed.warningsDe);
    setAvatarMorph(seed.morphState);
    setHeadStyle(seed.traits.head);
    setEars(seed.traits.ears);
    setHairStyle(seed.traits.hair);
    setClothing(seed.traits.clothing);
    setAccessory(seed.traits.accessory ?? 'none');
    setHairColor(seed.colors.hair);
    setSkinTone(seed.colors.skin);
    setCreatorStyle((prev) =>
      validateAvatarCreatorStyle({ ...prev, hair: { ...prev.hair, baseColor: seed.colors.hair } }),
    );
    setBodySize([morphToLegacySlider(seed.morphState.body.build)]);
    setHeight([morphToLegacySlider(seed.morphState.body.height)]);
    setSagaTreeDirty(true);
    if (willReloadModel) {
      pendingModelLoadFeedbackRef.current = buildSpeciesTemplateFeedback(seed);
    } else {
      pendingModelLoadFeedbackRef.current = null;
      if (seed.warningsDe.length > 0) {
        toast.message('Vorlage übernommen — einige Kleidungsstücke fehlen', {
          description: seed.warningsDe[0],
        });
      }
    }
  };

  const applyAlienBodyFamily = (family: CanonicalBodyFamilyId) => {
    if (avatarSource !== 'sagatree' || characterRace !== 'alien' || !isCanonicalBodyFamilyId(family) || family === (avatarBodyFamily ?? 'standard')) return;
    const next = applyAlienBodyFamilyOverride({ currentMorph: avatarMorph, bodyFamily: family });
    setAvatarBodyFamily(next.bodyFamily); setAvatarMorph(next.morphState);
    setBodySize([morphToLegacySlider(next.morphState.body.build)]); setHeight([morphToLegacySlider(next.morphState.body.height)]);
    setStarterWardrobeIds(next.starterWardrobeIds); setTemplateWarningsDe(next.warningsDe); setSagaTreeDirty(true);
  };

  const applyAppearancePreset = (race: string) => {
    const normalizedRace = race.trim().toLowerCase();
    if (avatarSource === 'sagatree' && isBaseBodySpeciesId(normalizedRace)) {
      applySpeciesTemplate(normalizedRace, { syncRace: false }); return;
    }
    if (selectedTemplateSpeciesId && selectedTemplateSpeciesId !== normalizedRace) {
      setSpeciesTemplateId(null); setHumanMeshVariant('sagatree-human');
    }
    pendingModelLoadFeedbackRef.current = null;
    const preset = getAvatarRacePreset(race);
    // The race preset only swaps the mesh when no explicit model URL / canonical family pins it.
    if (!currentAvatar.model_url && !isCanonicalBodyFamilyId(currentAvatar.body_family)) {
      setFaceAnchorsManifest(null);
    }
    setBodySize([preset.bodySize]);
    setHeight([preset.height]);
    setHeadStyle(preset.head);
    setEars(preset.ears);
    setHairStyle(preset.hair);
    setHairColor(preset.hairColor);
    setSkinTone(preset.skinTone);
    setCreatorStyle((prev) =>
      validateAvatarCreatorStyle({ ...prev, hair: { ...prev.hair, baseColor: preset.hairColor } }),
    );
    setClothing(preset.clothing);
    setAccessory(preset.accessory ?? 'none');
  };

  const avatarComposition = useAvatarComposition(currentAvatar);
  const hasExternalAvatarModel = Boolean(importedModelUrl);
  // External meshes stay pending until structure evidence arrives (fail-closed).
  const editorSurfaces = useAvatarEditorSurfaces({
    composition: avatarComposition,
    hasExternalModel: hasExternalAvatarModel,
    inspected: hasExternalAvatarModel ? importMorphEvidence : undefined,
  });
  const morphCapabilities = editorSurfaces.morphFlags;
  const sourceCapabilitySummary = editorSurfaces.summaryDe;
  const appearanceEditable =
    editorSurfaces.status !== 'pending' &&
    (editorSurfaces.surfaces.morphBody ||
      editorSurfaces.surfaces.morphFace ||
      editorSurfaces.surfaces.traits ||
      editorSurfaces.surfaces.colors);

  const requestAvatarSourceChange = (next: AvatarSource) => {
    if (next === avatarSource) return;
    const decision = evaluateAvatarSourceSwitch({
      from: avatarSource,
      to: next,
      dirtySagaTree: sagaTreeDirty,
    });
    if (decision.needsConfirm) {
      const ok = window.confirm(decision.messageDe ?? 'Avatar-Quelle wechseln?');
      if (!ok) return;
    }
    pendingModelLoadFeedbackRef.current = null;
    setAvatarSource(next);
    setModularGenerateResult(null);
    setFaceAnchorsManifest(null);
    if (next === 'sagatree') {
      setSagaTreeDirty(false);
    }
  };

  const handleMeshySuccess = ({
    modelUrl,
    productMode,
  }: {
    modelUrl: string;
    productMode: GenerateProductModeId;
  }) => {
    pendingModelLoadFeedbackRef.current = null;
    const modular = runModularGenerateFlow({
      productMode,
      modelUrl,
      fixtureId: productMode === 'editable-wardrobe' ? 'human' : undefined,
    });
    setModularGenerateResult(modular);

    if (modular.status === 'degraded-free-form') {
      const seed = buildGenerateEditorSeed({
        modelUrl,
        productMode: 'free-form',
        adapterProviderId: 'meshy',
      });
      setImportedModelUrl(modelUrl);
      setAvatarSource('meshy');
      setSpeciesTemplateId(null);
      setFaceAnchorsManifest(null);
      setStarterWardrobeIds([]);
      setTemplateWarningsDe([...modular.limitationsDe, ...seed.composition.limitationsDe]);
      setImportComposition({
        anatomy: 'custom-creature',
        bodyFamily: 'custom',
        bodyCompatibility: 'custom',
        modularity: 'monolithic',
      });
      setImportMorphEvidence({ hasBodyMorphTargets: false, hasFaceMorphTargets: false });
      setAvatarBodyFamily(null);
      requestAutoPortraitAfterModel();
      toast.success(modular.headlineDe);
      return;
    }

    // Editierbar modular: library body path — clear external mesh URL for canonical family.
    if (modular.fullModular && isCanonicalBodyFamilyId(modular.bodyFamily)) {
      setImportedModelUrl(undefined);
      setAvatarSource('sagatree');
      setAvatarBodyFamily(modular.bodyFamily);
    } else {
      setImportedModelUrl(modelUrl);
      setAvatarSource('meshy');
      setAvatarBodyFamily(isCanonicalBodyFamilyId(modular.bodyFamily) ? modular.bodyFamily : null);
    }
    setSpeciesTemplateId(null);
    setFaceAnchorsManifest(null);
    setStarterWardrobeIds([...modular.starterWardrobeIds]);
    setTemplateWarningsDe([...modular.limitationsDe]);
    setImportComposition({
      anatomy: 'humanoid',
      bodyFamily: modular.bodyFamily,
      bodyCompatibility: modular.bodyFamily,
      modularity: modular.modularity,
    });
    setImportMorphEvidence({
      hasBodyMorphTargets: modular.fullModular,
      hasFaceMorphTargets: modular.fullModular,
    });
    requestAutoPortraitAfterModel();
    toast.success(modular.headlineDe);
  };

  const handleMorphChange = (next: SagaTreeAvatarMorphStateV1) => {
    if (!editorSurfaces.surfaces.morphBody && !editorSurfaces.surfaces.morphFace) {
      return;
    }
    setAvatarMorph(next);
    setSagaTreeDirty(true);
    setHairColor(next.colors.hair);
    setSkinTone(next.colors.skin);
    setCreatorStyle((prev) =>
      validateAvatarCreatorStyle({
        ...prev,
        hair: { ...prev.hair, baseColor: next.colors.hair },
        eyes: prev.eyes.heterochromia
          ? prev.eyes
          : { ...prev.eyes, leftIrisColor: next.colors.eyes, rightIrisColor: next.colors.eyes },
      }),
    );
    setBodySize([morphToLegacySlider(next.body.build)]);
    setHeight([morphToLegacySlider(next.body.height)]);
  };

  const handleFaceMorphPatch = (patch: Partial<Record<AvatarMorphFaceKey, number>>) => {
    if (!editorSurfaces.surfaces.morphBody && !editorSurfaces.surfaces.morphFace) return;
    setAvatarMorph((prev) => ({ ...prev, face: { ...prev.face, ...patch } }));
    setSagaTreeDirty(true);
  };

  const handleBaseTraitChange = (groupId: AvatarTraitGroupId, traitId: string) => {
    if (!editorSurfaces.surfaces.traits || (groupId === 'clothing' && !editorSurfaces.surfaces.clothing)) return;
    setSagaTreeDirty(true);
    if (groupId === 'ears') setCreatorStyle((prev) => migrateLegacyHornStyleFromEars(prev, ears, traitId));
    const setters: Record<AvatarTraitGroupId, (v: string) => void> = {
      head: setHeadStyle, ears: setEars, hair: setHairStyle, clothing: setClothing, accessory: setAccessory,
    };
    setters[groupId](traitId);
  };

  const setHairColorDirty = (value: string) => {
    setHairColor(value);
    if (/^#[0-9A-Fa-f]{6}$/.test(value.trim())) {
      const normalized = value.trim().toUpperCase();
      setCreatorStyle((prev) =>
        validateAvatarCreatorStyle({ ...prev, hair: { ...prev.hair, baseColor: normalized } }),
      );
    }
    setSagaTreeDirty(true);
  };

  const setSkinToneDirty = (value: string) => {
    setSkinTone(value);
    setSagaTreeDirty(true);
  };

  const handleCreatorStyleChange = (
    next: AvatarCreatorStyleV1 | ((prev: AvatarCreatorStyleV1) => AvatarCreatorStyleV1),
  ) => {
    setCreatorStyle((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      return validateAvatarCreatorStyle(resolved);
    });
    setSagaTreeDirty(true);
  };

  const commitFaceAnchors = (manifest: SagaTreeFaceAnchorsManifestV1): boolean => {
    const validated = validateFaceAnchorsManifestV1(manifest);
    if (!validated.ok) {
      toast.error('Face Mapping ungültig — Speichern abgebrochen');
      return false;
    }
    if (useComparisonMesh) {
      setComparisonFaceAnchorsByVariant((prev) => ({ ...prev, [humanMeshVariant]: manifest }));
      const labelDe =
        listLiveActHumanMeshVariantOptions().find((o) => o.id === humanMeshVariant)?.labelDe ??
        'Vergleichs-Mesh';
      toast.success(`Face Mapping für ${labelDe} übernommen`, {
        description: 'Nur für diese Sitzung — wird nicht mit dem Charakter gespeichert.',
      });
      return true;
    }
    setFaceAnchorsManifest(manifest);
    setSagaTreeDirty(true);
    toast.success('Face Mapping gespeichert', {
      description: 'Mit Charakter speichern, damit es nach dem Reload bleibt.',
    });
    return true;
  };

  const hydrateAvatarFromAppearance = (
    appearance: CharacterAppearanceDto,
    portraitUrlRaw: string | undefined,
  ) => {
    pendingModelLoadFeedbackRef.current = null;
    const h = deriveHydratedAvatarState(appearance, portraitUrlRaw);
    const restoredSource = resolveAvatarSource({
      source: appearance.avatar?.source,
      provider: appearance.avatar?.provider,
      modelUrl: appearance.avatar?.model_url,
    });
    const restoredAnchors = isLegacySpeciesModelUrl(appearance.avatar?.model_url)
      ? null
      : readFaceAnchorsFromAvatar(appearance.avatar ?? null);
    setPortraitUrl(h.portraitUrl);
    setBodySize(h.bodySize);
    setHeight(h.height);
    setHeadStyle(h.headStyle);
    setEars(h.ears);
    setHairStyle(h.hairStyle);
    setHairColor(h.hairColor);
    setSkinTone(h.skinTone);
    setClothing(h.clothing);
    setAccessory(h.accessory);
    setAvatarSource(restoredSource);
    setSagaTreeDirty(false);
    setFaceAnchorsManifest(restoredAnchors);
    setAvatarMorph(h.avatarMorph);
    setCreatorStyle(h.creatorStyle);
    setImportedModelUrl(h.importedModelUrl);
    setSpeciesTemplateId(h.speciesTemplateId);
    setAvatarBodyFamily(h.avatarBodyFamily);
    setStarterWardrobeIds(h.starterWardrobeIds);
    setTemplateWarningsDe([]);
    setImportComposition(h.importComposition);
    setImportMorphEvidence(h.importMorphEvidence);
  };

  const uploadPortrait = async (file: File, successMessage = 'Portrait gespeichert') => {
    setUploading(true);
    try {
      const outcome = await portraitIntake.selectFile(file, {
        profileId: 'character-portrait',
        kind: 'image',
      });
      if (outcome.status !== 'ready' || !outcome.ready) {
        toast.error(
          outcome.errorMessage ?? 'Portrait-Optimierung fehlgeschlagen. Bestehendes Portrait bleibt erhalten.',
        );
        return;
      }

      const base = file.name.replace(/\.[^.]+$/, '') || 'portrait';
      const ext =
        outcome.ready.uploadMimeType === 'image/webp'
          ? 'webp'
          : outcome.ready.uploadMimeType === 'image/jpeg'
            ? 'jpg'
            : 'png';
      const uploadFile = new File([outcome.ready.uploadBlob], `${base}.${ext}`, {
        type: outcome.ready.uploadMimeType,
      });

      await portraitIntake.upload(async () => {
        const url = await characterService.uploadPortrait(uploadFile, {
          alreadyOptimized: true,
        });
        setPortraitUrl(url);
      });
      toast.success(successMessage);
    } catch (error) {
      console.error('Portrait upload error:', error);
      // Do not clear portraitUrl — previous remote asset survives failed attempts.
      toast.error(error instanceof Error ? error.message : 'Portrait konnte nicht gespeichert werden');
    } finally {
      setUploading(false);
    }
  };

  const captureAndUploadPortrait = async (successMessage: string) => {
    const api = portraitCaptureRef.current;
    if (!api?.isReady()) {
      toast.error('3D-Vorschau ist noch nicht bereit');
      return;
    }
    const blob = await api.capturePortraitBlob();
    if (!blob) {
      toast.error('Portrait konnte nicht erzeugt werden');
      return;
    }
    const safeName = characterName.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'character';
    // Canvas capture → same character-portrait intake + optimizer path as file upload.
    await uploadPortrait(new File([blob], `${safeName}-portrait.png`, { type: 'image/png' }), successMessage);
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Bitte wähle eine Bilddatei aus');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Bild ist zu groß. Maximum 5 MB');
      return;
    }
    await uploadPortrait(file);
  };

  const retryPortraitOptimize = async () => {
    setUploading(true);
    try {
      const outcome = await portraitIntake.retry();
      if (!outcome || outcome.status !== 'ready' || !outcome.ready || !portraitIntake.sourceFile) {
        toast.error(outcome?.errorMessage ?? 'Erneute Optimierung fehlgeschlagen.');
        return;
      }
      const file = portraitIntake.sourceFile;
      const base = file.name.replace(/\.[^.]+$/, '') || 'portrait';
      const ext = outcome.ready.uploadMimeType === 'image/webp' ? 'webp' : 'png';
      const uploadFile = new File([outcome.ready.uploadBlob], `${base}.${ext}`, {
        type: outcome.ready.uploadMimeType,
      });
      await portraitIntake.upload(async () => {
        const url = await characterService.uploadPortrait(uploadFile, { alreadyOptimized: true });
        setPortraitUrl(url);
      });
      toast.success('Portrait gespeichert');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Portrait konnte nicht gespeichert werden');
    } finally {
      setUploading(false);
    }
  };

  const handleGeneratePortrait = async () => {
    await captureAndUploadPortrait('Portrait gespeichert');
  };

  const handleAvatarRuntimeReady = () => {
    const pendingFeedback = pendingModelLoadFeedbackRef.current;
    if (pendingFeedback) {
      pendingModelLoadFeedbackRef.current = null;
      if (pendingFeedback.kind === 'success') {
        toast.success(
          pendingFeedback.successTitle,
          pendingFeedback.successDescription
            ? { description: pendingFeedback.successDescription }
            : undefined,
        );
      } else {
        toast.message(
          pendingFeedback.successTitle,
          pendingFeedback.successDescription
            ? { description: pendingFeedback.successDescription }
            : undefined,
        );
      }
    }
    if (!pendingAutoPortraitRef.current) return;
    pendingAutoPortraitRef.current = false;
    void captureAndUploadPortrait('Portrait automatisch erzeugt');
  };

  const handleAvatarRuntimeError = (errorMessage: string) => {
    pendingAutoPortraitRef.current = false;
    const pendingFeedback = pendingModelLoadFeedbackRef.current;
    if (pendingFeedback) {
      pendingModelLoadFeedbackRef.current = null;
      toast.error(pendingFeedback.errorTitle, {
        description: errorMessage,
      });
    }
  };

  const handleRemoveImage = (event: MouseEvent) => {
    event.stopPropagation();
    setPortraitUrl('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return {
    bodySize,
    height,
    headStyle,
    ears,
    hairStyle,
    hairColor,
    skinTone,
    clothing,
    accessory,
    portraitUrl,
    setPortraitUrl,
    importedModelUrl,
    setImportedModelUrl,
    avatarSource,
    meshyUi,
    setMeshyUi,
    sagaTreeDirty,
    setSagaTreeDirty,
    avatarMorph,
    setAvatarMorph,
    creatorStyle,
    handleCreatorStyleChange,
    speciesTemplateId,
    avatarBodyFamily,
    starterWardrobeIds,
    templateWarningsDe,
    importComposition,
    modularGenerateResult,
    uploading,
    portraitPreviewUrl: portraitIntake.previewUrl,
    portraitIntakeStatus: portraitIntake.status,
    portraitIntakeStatusLabelDe: portraitIntake.statusLabelDe,
    portraitIntakeCanRetry: portraitIntake.canRetry,
    retryPortraitOptimize,
    abortPortraitOptimize: portraitIntake.abort,
    fileInputRef,
    avatarCanvasRef,
    portraitCaptureRef,
    currentAvatar,
    avatarForPersist,
    avatarComposition,
    editorSurfaces,
    morphCapabilities,
    sourceCapabilitySummary,
    appearanceEditable,
    selectedTemplateSpeciesId,
    effectiveTemplateSpeciesId,
    humanMeshVariant,
    setHumanMeshVariant: setHumanMeshVariantSafe,
    speciesFallbackNoticeDe,
    applyImportOriginalKeep,
    applyBodyConversion,
    applySpeciesTemplate,
    applyAlienBodyFamily,
    applyAppearancePreset,
    requestAvatarSourceChange,
    handleMeshySuccess,
    handleMorphChange,
    handleFaceMorphPatch,
    handleBaseTraitChange,
    setHairColorDirty,
    setSkinToneDirty,
    commitFaceAnchors,
    hydrateAvatarFromAppearance,
    uploadPortrait,
    captureAndUploadPortrait,
    handleImageUpload,
    handleGeneratePortrait,
    handleAvatarRuntimeReady,
    handleAvatarRuntimeError,
    requestAutoPortraitAfterModel,
    handleRemoveImage,
  };
}
