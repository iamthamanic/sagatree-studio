/**
 * characterAvatarEditor.types — Shared types for useCharacterAvatarEditor and its pure helpers.
 * Location: src/app/character/edit/characterAvatarEditor.types.ts
 */
import type {
  ChangeEvent,
  Dispatch,
  MouseEvent,
  RefObject,
  SetStateAction,
} from 'react';
import type { MediaIntakeStatus } from '../../media';
import type { AvatarPortraitCaptureHandle } from '../avatar/AvatarCanvas';
import type { MeshyAvatarJobUiState } from '../avatar/AvatarMeshyPanel';
import type { useAvatarComposition } from '../avatar/useAvatarComposition';
import type { useAvatarEditorSurfaces } from '../avatar/useAvatarEditorSurfaces';
import type {
  AvatarCreatorStyleV1,
  AvatarMorphFaceKey,
  AvatarSource,
  AvatarTraitGroupId,
  AvatarV2Anatomy,
  AvatarV2BodyFamily,
  AvatarV2Modularity,
  BaseBodySpeciesId,
  BodyConversionResultV1,
  CanonicalBodyFamilyId,
  GenerateProductModeId,
  ImportOriginalKeepSeedV1,
  LiveActHumanMeshVariantId,
  ModularGenerateFlowResultV1,
  SagaTreeAvatarMorphStateV1,
  SagaTreeFaceAnchorsManifestV1,
} from '../../../domains/character/avatar';
import type { createCharacterStudioAvatar } from '../../../domains/character/use-cases/avatar-presets';
import type { CharacterAppearanceDto, CharacterGenderReading } from '../../../domains/character';

export type PendingModelLoadFeedback = {
  kind: 'success' | 'message';
  successTitle: string;
  successDescription?: string;
  errorTitle: string;
};

export type ImportCompositionState = {
  anatomy: AvatarV2Anatomy;
  bodyFamily: AvatarV2BodyFamily;
  bodyCompatibility: AvatarV2BodyFamily | 'unknown';
  modularity: AvatarV2Modularity;
};

export type UseCharacterAvatarEditorArgs = {
  characterRace: string;
  characterName: string;
  onCharacterRaceChange: (race: string) => void;
  /** Sheet Geschlecht — drives template preview mesh (m/w); divers → no mesh. */
  genderReading?: CharacterGenderReading;
};

export type CharacterAvatarEditorApi = {
  bodySize: number[];
  height: number[];
  headStyle: string;
  ears: string;
  hairStyle: string;
  hairColor: string;
  skinTone: string;
  clothing: string;
  accessory: string;
  portraitUrl: string;
  setPortraitUrl: Dispatch<SetStateAction<string>>;
  importedModelUrl: string | undefined;
  setImportedModelUrl: Dispatch<SetStateAction<string | undefined>>;
  avatarSource: AvatarSource;
  meshyUi: MeshyAvatarJobUiState | null;
  setMeshyUi: Dispatch<SetStateAction<MeshyAvatarJobUiState | null>>;
  sagaTreeDirty: boolean;
  setSagaTreeDirty: Dispatch<SetStateAction<boolean>>;
  avatarMorph: SagaTreeAvatarMorphStateV1;
  setAvatarMorph: Dispatch<SetStateAction<SagaTreeAvatarMorphStateV1>>;
  creatorStyle: AvatarCreatorStyleV1;
  handleCreatorStyleChange: (
    next: AvatarCreatorStyleV1 | ((prev: AvatarCreatorStyleV1) => AvatarCreatorStyleV1),
  ) => void;
  speciesTemplateId: string | null;
  avatarBodyFamily: CanonicalBodyFamilyId | null;
  starterWardrobeIds: readonly string[];
  templateWarningsDe: readonly string[];
  importComposition: ImportCompositionState | null;
  modularGenerateResult: ModularGenerateFlowResultV1 | null;
  uploading: boolean;
  /** Local Object URL while optimizing/uploading (immediate preview). */
  portraitPreviewUrl: string | null;
  portraitIntakeStatus: MediaIntakeStatus;
  portraitIntakeStatusLabelDe: string;
  portraitIntakeCanRetry: boolean;
  retryPortraitOptimize: () => Promise<void>;
  abortPortraitOptimize: () => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  avatarCanvasRef: RefObject<HTMLCanvasElement | null>;
  portraitCaptureRef: RefObject<AvatarPortraitCaptureHandle | null>;
  currentAvatar: ReturnType<typeof createCharacterStudioAvatar>;
  avatarComposition: ReturnType<typeof useAvatarComposition>;
  editorSurfaces: ReturnType<typeof useAvatarEditorSurfaces>;
  morphCapabilities: ReturnType<typeof useAvatarEditorSurfaces>['morphFlags'];
  sourceCapabilitySummary: string;
  appearanceEditable: boolean;
  selectedTemplateSpeciesId: BaseBodySpeciesId | null;
  effectiveTemplateSpeciesId: BaseBodySpeciesId | null;
  humanMeshVariant: LiveActHumanMeshVariantId;
  setHumanMeshVariant: (next: LiveActHumanMeshVariantId) => void;
  /** Subtle notice when the selected species renders the shared human preview fallback. */
  speciesFallbackNoticeDe: string | null;
  /** Avatar DTO safe for character save (strips comparison mesh URL: Reference / Canonical). */
  avatarForPersist: ReturnType<typeof createCharacterStudioAvatar>;
  applyImportOriginalKeep: (seed: ImportOriginalKeepSeedV1) => void;
  applyBodyConversion: (result: BodyConversionResultV1) => void;
  applySpeciesTemplate: (speciesId: BaseBodySpeciesId, options?: { syncRace?: boolean }) => void;
  applyAlienBodyFamily: (family: CanonicalBodyFamilyId) => void;
  applyAppearancePreset: (race: string) => void;
  requestAvatarSourceChange: (next: AvatarSource) => void;
  handleMeshySuccess: (payload: {
    modelUrl: string;
    productMode: GenerateProductModeId;
  }) => void;
  handleMorphChange: (next: SagaTreeAvatarMorphStateV1) => void;
  handleFaceMorphPatch: (patch: Partial<Record<AvatarMorphFaceKey, number>>) => void;
  handleBaseTraitChange: (groupId: AvatarTraitGroupId, traitId: string) => void;
  setHairColorDirty: (value: string) => void;
  setSkinToneDirty: (value: string) => void;
  /** Persist Face Mapping anchors on the avatar (Speichern in Face Setup). */
  commitFaceAnchors: (manifest: SagaTreeFaceAnchorsManifestV1) => boolean;
  hydrateAvatarFromAppearance: (
    appearance: CharacterAppearanceDto,
    portraitUrlRaw: string | undefined,
  ) => void;
  uploadPortrait: (file: File, successMessage?: string) => Promise<void>;
  captureAndUploadPortrait: (successMessage: string) => Promise<void>;
  handleImageUpload: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleGeneratePortrait: () => Promise<void>;
  handleAvatarRuntimeReady: () => void;
  handleAvatarRuntimeError: (errorMessage: string) => void;
  requestAutoPortraitAfterModel: () => void;
  handleRemoveImage: (event: MouseEvent) => void;
};
