/**
 * character-studio-model-helpers — GLTF/VRM loading, prechecks, morphs, bones & outfit visibility.
 * Location: src/infrastructure/character/avatar/character-studio-model-helpers.ts
 */
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRM, VRMUtils } from '@pixiv/three-vrm';
import {
  HEIGHT_METERS_DEFAULT,
  ageYearsToMorphWeight,
  clampHeightMeters,
  resolveFacePresetTargetWeights,
  type AvatarFaceTriangleStateV1,
  type AvatarRigAnalysisResult,
  type AvatarViewportOutfitMode,
} from '../../../domains/character/avatar';
import type { LookProfileVersion, LookExecutionMode } from '../../../domains/look/types';
import type { LookRuntime } from '../../look/look-runtime';
import type { LookRuntimeApplyResult, LookPostFxController } from '../../look/look-runtime-types';
import type { CharacterAvatarDto } from '../../../domains/character/domain/character.entity';
import type { MaterialStyleSnapshot, MtoonStyleLights } from './mtoon-style-applier';

export function isFirstPartyMasterModelUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.split(/[?#]/)[0] ?? '';
  return /(^|\/)assets\/avatars\/species\/sagatree-master-[a-z0-9-]+-v\d+\.vrm$/i.test(clean);
}

export function isInsideCc03Subtree(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name.startsWith('cc03-')) return true;
    cur = cur.parent;
  }
  return false;
}

export function includesHint(value: string, hints: readonly string[]): boolean {
  const normalized = value.toLowerCase();
  return hints.some((hint) => normalized.includes(hint));
}

export function clothingTint(clothing: string | undefined): string {
  switch (clothing) {
    case 'robe':
      return '#315985';
    case 'armor':
      return '#667586';
    case 'leather':
      return '#744B32';
    case 'noble':
      return '#71508C';
    default:
      return '#465A70';
  }
}

export function getSpeciesStatureScale(speciesId: string | null): number {
  switch (speciesId) {
    case 'dwarf':
      return 0.78;
    case 'halfling':
      return 0.68;
    case 'elf':
      return 1.02;
    case 'orc':
    case 'alien':
      return 1.05;
    default:
      return 1.0;
  }
}

export function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

export function prepareModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    object.frustumCulled = false;
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
}

export function centerModel(root: THREE.Object3D): void {
  root.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= bounds.min.y;
  root.updateWorldMatrix(true, true);
}

export function getVrm(gltfUserData: unknown): VRM | undefined {
  if (typeof gltfUserData !== 'object' || gltfUserData === null || !('vrm' in gltfUserData)) {
    return undefined;
  }
  const candidate = gltfUserData.vrm;
  return candidate instanceof VRM ? candidate : undefined;
}

export class AvatarModelPrecheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarModelPrecheckError';
  }
}

function looksLikeHtmlPrefix(text: string): boolean {
  const trimmed = text.trimStart().toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

/**
 * Prevent Vite/SPA fallback HTML (`<!DOCTYPE html>`) from reaching GLTFLoader.
 * Falls back from HEAD to a ranged GET on 400/403/405/501 (presigned GET-only URLs / CDNs).
 */
export async function assertAvatarModelResponseIsNotHtml(
  safeUrl: string,
  needsCredentials: boolean,
  signal: AbortSignal,
): Promise<void> {
  if (typeof fetch !== 'function') return;
  if (safeUrl.startsWith('blob:') || safeUrl.startsWith('data:')) return;

  const credentials: RequestCredentials = needsCredentials ? 'include' : 'same-origin';
  let response: Response;
  let usedRangeGet = false;
  try {
    response = await fetch(safeUrl, { method: 'HEAD', credentials, signal });
    if (
      response.status === 400 ||
      response.status === 403 ||
      response.status === 405 ||
      response.status === 501
    ) {
      usedRangeGet = true;
      response = await fetch(safeUrl, {
        method: 'GET',
        credentials,
        headers: { Range: 'bytes=0-63' },
        signal,
      });
    }
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      throw error;
    }
    return;
  }

  if (signal.aborted) {
    void response.body?.cancel().catch(() => undefined);
    throw new DOMException('Aborted', 'AbortError');
  }

  if (!response.ok && response.status !== 416) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 404 || response.status === 410) {
      throw new AvatarModelPrecheckError('Das 3D-Modell konnte nicht gefunden werden.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new AvatarModelPrecheckError('Kein Zugriff auf dieses 3D-Modell.');
    }
    throw new AvatarModelPrecheckError(
      `Das 3D-Modell konnte nicht geladen werden (HTTP ${response.status}).`,
    );
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    void response.body?.cancel().catch(() => undefined);
    throw new AvatarModelPrecheckError(
      'Das angeforderte 3D-Modell ist derzeit nicht verfügbar (ungültiges Dateiformat).',
    );
  }

  if (usedRangeGet && response.ok) {
    try {
      const sample = await response.text();
      if (looksLikeHtmlPrefix(sample)) {
        throw new AvatarModelPrecheckError(
          'Das angeforderte 3D-Modell ist derzeit nicht verfügbar (ungültiges Dateiformat).',
        );
      }
    } catch (error) {
      if (error instanceof AvatarModelPrecheckError || isAbortError(error) || signal.aborted) {
        throw error;
      }
    }
  } else {
    void response.body?.cancel().catch(() => undefined);
  }
}

export async function fetchAndPrepareAvatarModel(args: {
  loader: GLTFLoader;
  safeUrl: string;
  needsCredentials: boolean;
  signal: AbortSignal;
  isStale: () => boolean;
  precheck?: (safeUrl: string, needsCredentials: boolean, signal: AbortSignal) => Promise<void>;
  rotateVrm0?: (vrm: VRM) => void;
}): Promise<{ root: THREE.Object3D; vrm: VRM | undefined } | null> {
  await (args.precheck ?? assertAvatarModelResponseIsNotHtml)(args.safeUrl, args.needsCredentials, args.signal);
  if (args.isStale() || args.signal.aborted) return null;

  args.loader.setWithCredentials(args.needsCredentials);
  const gltf = await args.loader.loadAsync(args.safeUrl);
  if (args.isStale() || args.signal.aborted) {
    const staleVrm = getVrm(gltf.userData as unknown);
    VRMUtils.deepDispose(staleVrm?.scene ?? gltf.scene);
    return null;
  }

  const vrm = getVrm(gltf.userData as unknown);
  if (vrm) {
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    // CRITICAL (CC-01): VRMUtils.combineMorphs strips every morph target not registered
    // in VRMC_vrm.expressions (all sd_body_*, sd_face_*, sd_age, sd_species_*, eyeLook*).
    let hasSagaTreeMorphs = false;
    gltf.scene.traverse((obj) => {
      if (hasSagaTreeMorphs || !(obj instanceof THREE.Mesh) || !obj.morphTargetDictionary) return;
      for (const key of Object.keys(obj.morphTargetDictionary)) {
        if (key.startsWith('sd_')) {
          hasSagaTreeMorphs = true;
          break;
        }
      }
    });
    if (!hasSagaTreeMorphs) {
      VRMUtils.combineMorphs(vrm);
    }
    if (args.rotateVrm0) args.rotateVrm0(vrm);
    else VRMUtils.rotateVRM0(vrm);
  }

  const root = vrm?.scene ?? gltf.scene;
  prepareModel(root);
  centerModel(root);

  if (args.isStale() || args.signal.aborted) {
    VRMUtils.deepDispose(root);
    return null;
  }
  return { root, vrm };
}

export function hideOrcTusksIfNonOrc(root: THREE.Object3D, speciesId: string | null): void {
  const isOrc = speciesId === 'orc';
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && (obj.name === 'Orc_Tusks' || obj.name.startsWith('Orc_Tusks'))) {
      obj.visible = isOrc;
    }
  });
}

export function computeAvatarStatureScale(args: {
  heightMeters?: number;
  referenceHeightMeters?: number;
  speciesId: string | null;
  hasNativeHeightMorph: boolean;
  hasNativeBuildMorph: boolean;
  hasMorphState: boolean;
  legacyHeightSlider: number;
  legacySizeSlider: number;
  isFirstPartyMaster: boolean;
  manifestScale: number;
}): { scaleX: number; scaleY: number; scaleZ: number } {
  const widthScale =
    args.hasNativeBuildMorph && args.hasMorphState ? 1 : 0.88 + args.legacySizeSlider * 0.0024;
  if (
    args.hasMorphState &&
    typeof args.heightMeters === 'number' &&
    Number.isFinite(args.heightMeters) &&
    args.isFirstPartyMaster
  ) {
    const refHeight =
      typeof args.referenceHeightMeters === 'number' &&
      Number.isFinite(args.referenceHeightMeters) &&
      args.referenceHeightMeters > 0.2
        ? args.referenceHeightMeters
        : HEIGHT_METERS_DEFAULT;
    const uniformHeight = clampHeightMeters(args.heightMeters) / refHeight;
    return {
      scaleX: uniformHeight * widthScale,
      scaleY: uniformHeight,
      scaleZ: uniformHeight * widthScale,
    };
  }
  const heightScale =
    args.hasNativeHeightMorph && args.hasMorphState ? 1 : 0.88 + args.legacyHeightSlider * 0.0024;
  const baseScale = args.isFirstPartyMaster
    ? getSpeciesStatureScale(args.speciesId)
    : args.manifestScale;
  return {
    scaleX: baseScale * widthScale,
    scaleY: baseScale * heightScale,
    scaleZ: baseScale * widthScale,
  };
}

export function applyMorphStateToRoot(args: {
  root: THREE.Object3D;
  morph: {
    body: Readonly<Record<string, number>>;
    face: Readonly<Record<string, number>>;
    age?: number;
    ageYears?: number;
    heightMeters?: number;
  };
  speciesId: string | null;
  earsTraitId?: string | null;
  faceTriangle: AvatarFaceTriangleStateV1 | undefined;
  suppressBodyHeight?: boolean;
}): void {
  const bipolar = new Map<string, number>();
  const suppressHeightMorph =
    Boolean(args.suppressBodyHeight) &&
    typeof args.morph.heightMeters === 'number' &&
    Number.isFinite(args.morph.heightMeters);
  for (const [key, value] of Object.entries(args.morph.body)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      // Avoid double scaling only when uniform stature heightMeters replaces sd_body_height on modelContainer.scale.
      bipolar.set(
        `sd_body_${key}`,
        key === 'height' && suppressHeightMorph ? 0 : Math.max(-1, Math.min(1, value)),
      );
    }
  }
  for (const [key, value] of Object.entries(args.morph.face)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      bipolar.set(`sd_face_${key}`, Math.max(-1, Math.min(1, value)));
    }
  }
  // Ensure species-ear traits visibly morph ear size & point on non-matching base species without double-stacking.
  const speciesLower = args.speciesId?.trim().toLowerCase() ?? '';
  const earsId = args.earsTraitId?.trim().toLowerCase() ?? '';
  if (earsId === 'elf-long' && speciesLower !== 'elf') {
    bipolar.set('sd_face_earSize', Math.max(bipolar.get('sd_face_earSize') ?? 0, 0.72));
    bipolar.set('sd_face_earPoint', Math.max(bipolar.get('sd_face_earPoint') ?? 0, 0.85));
  } else if (earsId === 'orc-pointed' && speciesLower !== 'orc') {
    bipolar.set('sd_face_earSize', Math.max(bipolar.get('sd_face_earSize') ?? 0, 0.58));
    bipolar.set('sd_face_earPoint', Math.max(bipolar.get('sd_face_earPoint') ?? 0, 0.55));
  }
  const hasAgeYears = typeof args.morph.ageYears === 'number' && Number.isFinite(args.morph.ageYears);
  const ageWeight = hasAgeYears
    ? ageYearsToMorphWeight(args.morph.ageYears as number)
    : typeof args.morph.age === 'number' && Number.isFinite(args.morph.age)
      ? Math.max(0, Math.min(1, args.morph.age))
      : 0;
  const activeSpeciesTarget =
    args.speciesId && args.speciesId !== 'human' ? `sd_species_${args.speciesId}` : null;
  const presetWeights = resolveFacePresetTargetWeights(args.faceTriangle);

  args.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (isInsideCc03Subtree(object)) return;
    if (object.name === 'Orc_Tusks' || object.name.startsWith('Orc_Tusks')) {
      object.visible = activeSpeciesTarget === 'sd_species_orc';
    }
    const dictionary = object.morphTargetDictionary;
    const influences = object.morphTargetInfluences;
    if (!dictionary || !influences) return;

    for (const name of Object.keys(dictionary)) {
      if (
        (name.startsWith('sd_body_') || name.startsWith('sd_face_')) &&
        !name.startsWith('sd_face_preset_') &&
        !name.endsWith('_neg')
      ) {
        const val = bipolar.get(name) ?? 0;
        const negName = `${name}_neg`;
        const hasNeg = Object.prototype.hasOwnProperty.call(dictionary, negName);
        const posIdx = dictionary[name];
        if (hasNeg) {
          const negIdx = dictionary[negName];
          if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < influences.length) {
            influences[posIdx] = Math.max(0, val);
          }
          if (typeof negIdx === 'number' && negIdx >= 0 && negIdx < influences.length) {
            influences[negIdx] = Math.max(0, -val);
          }
        } else if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < influences.length) {
          influences[posIdx] = Math.max(0, val);
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(dictionary, 'sd_age')) {
      const ageIdx = dictionary.sd_age;
      if (typeof ageIdx === 'number' && ageIdx >= 0 && ageIdx < influences.length) {
        influences[ageIdx] = ageWeight;
      }
    }

    for (const name of Object.keys(dictionary)) {
      if (!name.startsWith('sd_species_')) continue;
      const spIdx = dictionary[name];
      if (typeof spIdx === 'number' && spIdx >= 0 && spIdx < influences.length) {
        influences[spIdx] = activeSpeciesTarget === name ? 1 : 0;
      }
    }

    applyFacePresetWeightsToMesh(object, presetWeights);
  });
}

export function applyFacePresetWeightsToMesh(
  mesh: THREE.Mesh,
  presetWeights: Readonly<Record<string, number>>,
): void {
  const dictionary = mesh.morphTargetDictionary;
  const influences = mesh.morphTargetInfluences;
  if (!dictionary || !influences) return;
  for (const [targetName, weight] of Object.entries(presetWeights)) {
    if (!Object.prototype.hasOwnProperty.call(dictionary, targetName)) continue;
    const pIdx = dictionary[targetName];
    if (typeof pIdx === 'number' && pIdx >= 0 && pIdx < influences.length) {
      influences[pIdx] = Math.max(0, Math.min(1, weight));
    }
  }
}

export function applyViewportOutfitVisibilityToRoot(
  root: THREE.Object3D | undefined,
  outfitMode: AvatarViewportOutfitMode,
  initialFound: boolean,
): boolean {
  let foundToggleable = initialFound;
  if (!root) return foundToggleable;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (isInsideCc03Subtree(obj)) return;
    const lower = obj.name.toLowerCase();
    if (lower.includes('underwear')) return;
    if (
      lower.includes('armor') ||
      lower.includes('outfit') ||
      lower.includes('wearable') ||
      lower.includes('robe') ||
      lower.includes('jacket') ||
      lower.includes('cloak') ||
      lower.includes('helmet')
    ) {
      foundToggleable = true;
      if (outfitMode === 'base_underwear') {
        obj.visible = false;
      } else if (outfitMode === 'casual') {
        obj.visible = !lower.includes('armor') && !lower.includes('helmet');
      } else {
        obj.visible = true;
      }
    }
  });
  return foundToggleable;
}

export function resolveHumanoidBones(
  root: THREE.Object3D | undefined,
  vrm: VRM | undefined,
  rigAnalysis: AvatarRigAnalysisResult | undefined,
): {
  headBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
} {
  const humanoid = vrm?.humanoid as
    | {
        getNormalizedBoneNode?: (name: string) => THREE.Object3D | null;
        getRawBoneNode?: (name: string) => THREE.Object3D | null;
      }
    | undefined;
  if (humanoid) {
    const pick = (name: string): THREE.Object3D | null =>
      humanoid.getNormalizedBoneNode?.(name) ?? humanoid.getRawBoneNode?.(name) ?? null;
    return {
      headBone: pick('head'),
      leftFootBone: pick('leftFoot') ?? pick('leftToes'),
      rightFootBone: pick('rightFoot') ?? pick('rightToes'),
    };
  }
  const headBoneName = rigAnalysis?.rig.bones.head;
  const headBone = headBoneName && root ? (root.getObjectByName(headBoneName) ?? null) : null;
  return { headBone, leftFootBone: null, rightFootBone: null };
}

export function applyStudioLookProfileHelper(args: {
  lookRuntime: LookRuntime;
  version: LookProfileVersion;
  executionMode: LookExecutionMode;
  root: THREE.Object3D;
  scene: THREE.Scene;
  styleLights: MtoonStyleLights;
  materialSnapshots: MaterialStyleSnapshot[];
  postFx?: LookPostFxController | null;
  avatar: CharacterAvatarDto;
  isFirstPartyMaster: boolean;
}): LookRuntimeApplyResult {
  const isImportModel = Boolean(args.avatar.model_url) && !args.isFirstPartyMaster;
  return args.lookRuntime.applyLookProfile(
    args.version,
    {
      root: args.root,
      scene: args.scene,
      styleLights: args.styleLights,
      materialSnapshots: args.materialSnapshots,
      postFx: args.postFx ?? null,
      isImportModel,
      colors: {
        skin: args.avatar.colors.skin,
        hair: args.avatar.colors.hair,
        clothing: clothingTint(args.avatar.traits.clothing),
        eyes: args.avatar.colors.eyes,
      },
    },
    args.executionMode,
  );
}
