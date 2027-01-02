/**
 * avatar-creator-shader-runtime — Real-time PBR/Canvas2D compositor for CC-02/CC-04/CC-05B (no React / no custom GLSL).
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts
 */

import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { EYE_SCLERA_HEX, sanitizeCustomDecalDataUrl, type AvatarCreatorStyleV1 } from '../../../domains/character/avatar';
import { drawLipAlbedoTexture, LIP_ALBEDO_SIZE } from './avatar-creator-shader-decals';
import {
  captureBaseline, createOffscreenCanvas, hexToRgb, isBeardMaterialName, isEyebrowMaterialName,
  isHairMaterialName, materialsOf, mixRgb, restoreBaseline, sanitizeColorHex, setMatTextures,
  upgradeStandardToPhysicalMaterial, type MaterialBaseline, type MutableMat,
} from './avatar-creator-shader-materials';
import { applyHairBuckets, restoreSculptedHairRoot, upgradeSculptedHairRoot, type SolavisHairSwapEntry } from './avatar-creator-shader-hair';
import { AvatarMuscleReliefCache, resolveMuscleRegionIntensities, type MasterVariantId, type MuscleRegionIntensities } from './avatar-creator-shader-muscle';
import { AvatarBodyTattooCache, isBodyTattooLayer } from './avatar-creator-shader-body-tattoos';
import { AvatarHeroFaceRuntime, applyHeroFaceLipMaterials, drawHeroFaceLipCanvas } from './avatar-creator-shader-hero-face';
import { getSolavisHeroEyeProfile } from '../../solavis-engine';
import { buildUndercutStubbleMask, compositeUndercutStubble, isUndercutHairTraitId } from './avatar-creator-shader-stubble';
import {
  isCanvasSizeMatch, needsTextureRecreate, resolveHeroSkinCanvasSize,
  type CreatorShaderCanvasSlot, type CreatorShaderStyleInput, type CreatorShaderTextureSlot,
  type FaceUvLutEntry, type StubbleMaskEntry,
} from './avatar-creator-shader-hero-res';
import type { AvatarLightingModeId } from '../../../domains/character/avatar';
import {
  buildFaceUvLut, drawEyeTexture, drawSkinLayerOnFace, drawSoftRealFaceShading, drawWrinkles,
  EYE_LEFT_UV_CENTER, EYE_RIGHT_UV_CENTER, EYE_SIZE, FACE_SIZE, HAIR_SIZE, SKIN_SIZE,
} from './avatar-creator-shader-canvas';
import {
  applyEyePbrToMaterials, applyLipPbrToMaterials, applyNailPbrToMaterials, applySkinPbrToMaterials,
  drawLipNormalMap, drawSkinAoMap, drawSkinNormalMap, drawSkinRoughnessMap, isCanvasImageSource, LIP_NORMAL_SIZE,
} from './avatar-creator-shader-pbr-maps';

interface PhysicalMaterialSwap {
  mesh: THREE.Mesh;
  slotIndex: number; // -1 for single mesh.material
  original: THREE.Material;
  physical: THREE.MeshPhysicalMaterial;
}

export class AvatarCreatorShaderRuntime {
  private skinMaterials: THREE.Material[] = [];
  private lipMaterials: THREE.Material[] = [];
  private nailMaterials: THREE.Material[] = [];
  private eyeLeftMaterials: THREE.Material[] = [];
  private eyeRightMaterials: THREE.Material[] = [];
  private hairMaterials: THREE.Material[] = [];
  private beardMaterials: THREE.Material[] = [];
  private eyebrowMaterials: THREE.Material[] = [];
  private baselineMap = new Map<THREE.Material, MaterialBaseline>();
  private physicalSwaps: PhysicalMaterialSwap[] = [];

  private uvLut: Int32Array | null = null; private uvFeather: Uint8Array | null = null; private coveredTexels: Int32Array | null = null;
  private stubbleMask: { texels: Int32Array; alpha: Uint8Array } | null = null;
  private boundSkinMeshes: THREE.Mesh[] = [];
  private boundHeadBoneWorld: THREE.Vector3 | null = null;
  private boundMaxHeadY = 1.75;
  private readonly uvLutBySize = new Map<number, FaceUvLutEntry>();
  private readonly stubbleMaskBySize = new Map<number, StubbleMaskEntry | null>();
  private skinEmissiveImageData: ImageData | null = null;

  private skinAlbedoCanvas: HTMLCanvasElement | null = null;
  private skinEmissiveCanvas: HTMLCanvasElement | null = null;
  private skinRoughnessCanvas: HTMLCanvasElement | null = null;
  private skinAoCanvas: HTMLCanvasElement | null = null;
  private skinNormalCanvas: HTMLCanvasElement | null = null;
  private lipNormalCanvas: HTMLCanvasElement | null = null;
  private lipAlbedoCanvas: HTMLCanvasElement | null = null;
  private faceAlbedoCanvas: HTMLCanvasElement | null = null;
  private faceEmissiveCanvas: HTMLCanvasElement | null = null;
  private eyeLeftCanvas: HTMLCanvasElement | null = null;
  private eyeRightCanvas: HTMLCanvasElement | null = null;
  private hairCanvas: HTMLCanvasElement | null = null;

  private skinAlbedoTex: THREE.CanvasTexture | null = null;
  private skinEmissiveTex: THREE.CanvasTexture | null = null;
  private skinRoughnessTex: THREE.CanvasTexture | null = null;
  private skinAoTex: THREE.CanvasTexture | null = null;
  private skinNormalTex: THREE.CanvasTexture | null = null;
  private lipNormalTex: THREE.CanvasTexture | null = null;
  private lipAlbedoTex: THREE.CanvasTexture | null = null;
  private eyeLeftTex: THREE.CanvasTexture | null = null;
  private eyeRightTex: THREE.CanvasTexture | null = null;
  private hairTex: THREE.CanvasTexture | null = null;
  private readonly customImages = new Map<string, HTMLImageElement>();
  private onAsyncTextureReady?: () => void;
  setOnAsyncTextureReady(cb?: () => void): void { this.onAsyncTextureReady = cb; }
  private resolveCustomImage(dataUrl: string | undefined): HTMLImageElement | null {
    const safe = sanitizeCustomDecalDataUrl(dataUrl); if (!safe || typeof Image === 'undefined') return null;
    const hit = this.customImages.get(safe);
    if (hit) { this.customImages.delete(safe); this.customImages.set(safe, hit); return hit.complete && hit.naturalWidth > 0 ? hit : null; }
    if (this.customImages.size >= 16) { const oldest = this.customImages.keys().next().value; if (oldest) { const oi = this.customImages.get(oldest); if (oi) { oi.onload = null; oi.onerror = null; } this.customImages.delete(oldest); } }
    const img = new Image();
    img.onload = () => { if (!this.disposed && this.customImages.get(safe) === img) { this.invalidateDirtyKeys(); this.onAsyncTextureReady?.(); } };
    img.onerror = () => { img.onload = null; img.onerror = null; if (this.customImages.get(safe) === img) this.customImages.delete(safe); };
    img.src = safe; this.customImages.set(safe, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  private lastSkinKey = '';
  private lastSkinWrinkleNormalKey = '';
  private skinPbrStaticReady = false;
  private lipNormalReady = false;
  private lastSkinHasEmissive = false;
  private lastLipsKey = '';
  private lastNailsKey = '';
  private lastEyeLeftKey = '';
  private lastEyeRightKey = '';
  private lastHairKey = '';
  private lastBeardKey = '';
  private lastEyebrowKey = '';
  private skinRedrawCount = 0;
  private lipRedrawCount = 0;
  private nailRedrawCount = 0;
  private eyeRedrawCount = 0;
  private hairRedrawCount = 0;
  private disposed = false;
  private readonly muscleRelief = new AvatarMuscleReliefCache();
  private readonly bodyTattoos = new AvatarBodyTattooCache();
  private readonly heroFace = new AvatarHeroFaceRuntime();
  private lastStyleInput: CreatorShaderStyleInput | null = null;

  /**
   * Register materials from a dynamically mounted modular hair/beard mesh (CC-03)
   * so CC-02's 3-color hair shader tints it live without rebuilding skin/eye/lip maps.
   */
  private readonly hairSwaps = new WeakMap<THREE.Object3D, SolavisHairSwapEntry[]>();
  private readonly upgradedHairRoots = new Set<THREE.Object3D>();
  private hairSoftToon = true;
  private hairMood: 'daylight' | 'tavern' | 'cyberpunk_neon' = 'daylight';
  /** Sync SOLAVIS-05 hair Soft-Toon strength/mood (never touches skin/eye/lip/nail caches). */
  setHairLook(softToon: boolean, mode: AvatarLightingModeId): void {
    if (this.hairSoftToon === softToon && this.hairMood === mode) return;
    this.hairSoftToon = softToon; this.hairMood = mode; this.invalidateHairDirtyKeys();
    if (this.lastStyleInput) this.applyHairOnly(this.lastStyleInput.style, this.lastStyleInput.hairColorHex);
  }

  registerAdditionalMaterials(root: THREE.Object3D): void {
    if (this.disposed) return;
    const before = this.hairSwaps.has(root);
    upgradeSculptedHairRoot(root, this.hairSwaps, { mood: this.hairMood, softToonEnabled: this.hairSoftToon });
    if (this.hairSwaps.has(root) || before) this.upgradedHairRoots.add(root);
    let addedHairTex = false; let addedBeard = false; let addedEyebrow = false; let hasEyebrow = false;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      for (const mat of materialsOf(obj)) {
        const mName = mat.name ?? '';
        if (isEyebrowMaterialName(mName)) {
          hasEyebrow = true;
          if (!this.eyebrowMaterials.includes(mat)) {
            this.eyebrowMaterials.push(mat);
            addedEyebrow = true;
          }
          if (!this.baselineMap.has(mat)) this.baselineMap.set(mat, captureBaseline(mat));
        } else if (isBeardMaterialName(mName)) {
          if (!this.beardMaterials.includes(mat)) {
            this.beardMaterials.push(mat);
            addedBeard = true;
          }
          if (!this.baselineMap.has(mat)) this.baselineMap.set(mat, captureBaseline(mat));
        } else if (isHairMaterialName(mName)) {
          if (!this.hairMaterials.includes(mat)) {
            this.hairMaterials.push(mat);
            addedHairTex = true;
          }
          if (!this.baselineMap.has(mat)) this.baselineMap.set(mat, captureBaseline(mat));
        }
      }
    });
    if (hasEyebrow) this.heroFace.registerEyebrowRoot(root);
    if ((addedHairTex || addedBeard || addedEyebrow) && this.lastStyleInput) {
      if (addedHairTex) this.lastHairKey = '';
      if (addedBeard) this.lastBeardKey = '';
      if (addedEyebrow) this.lastEyebrowKey = '';
      this.applyHairOnly(this.lastStyleInput.style, this.lastStyleInput.hairColorHex);
    }
  }

  /** Remove material references belonging to an unmounted modular hair/beard root (CC-03). */
  unregisterAdditionalRoot(root: THREE.Object3D): void {
    if (this.disposed) return;
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      for (const m of materialsOf(obj)) mats.add(m);
    });
    for (const m of mats) {
      const b = this.baselineMap.get(m);
      if (b) {
        restoreBaseline(b);
        this.baselineMap.delete(m);
      }
    }
    restoreSculptedHairRoot(root, this.hairSwaps); this.heroFace.unregisterEyebrowRoot(root); this.upgradedHairRoots.delete(root);
    if (mats.size === 0) return;
    this.hairMaterials = this.hairMaterials.filter((m) => !mats.has(m));
    this.beardMaterials = this.beardMaterials.filter((m) => !mats.has(m));
    this.eyebrowMaterials = this.eyebrowMaterials.filter((m) => !mats.has(m));
  }

  private applyHairOnly(style: AvatarCreatorStyleV1, hairColorHex: string): void {
    const state = {
      hairMaterials: this.hairMaterials,
      beardMaterials: this.beardMaterials,
      eyebrowMaterials: this.eyebrowMaterials,
      baselineMap: this.baselineMap,
      lastHairKey: this.lastHairKey,
      lastBeardKey: this.lastBeardKey,
      lastEyebrowKey: this.lastEyebrowKey,
      hairRedrawCount: this.hairRedrawCount,
      hairTex: this.hairTex,
      softToonEnabled: this.hairSoftToon,
      lightingMood: this.hairMood,
      ensureHairCanvas: () => this.ensureCanvas('hair', HAIR_SIZE),
      ensureHairTexture: (canvas: HTMLCanvasElement) =>
        this.ensureTexture('hair', canvas, THREE.SRGBColorSpace),
    };
    applyHairBuckets(state, style, hairColorHex);
    this.lastHairKey = state.lastHairKey;
    this.lastBeardKey = state.lastBeardKey;
    this.lastEyebrowKey = state.lastEyebrowKey;
    this.hairRedrawCount = state.hairRedrawCount;
    this.hairTex = state.hairTex;
  }

  private maybeUpgradeToPhysical(
    mesh: THREE.Mesh,
    slotIndex: number,
    mat: THREE.Material,
    upgradeMap: Map<THREE.Material, THREE.MeshPhysicalMaterial>,
  ): THREE.Material {
    const existing = upgradeMap.get(mat);
    if (existing) {
      this.physicalSwaps.push({ mesh, slotIndex, original: mat, physical: existing });
      if (Array.isArray(mesh.material)) mesh.material[slotIndex] = existing;
      else mesh.material = existing;
      return existing;
    }
    const upgraded = upgradeStandardToPhysicalMaterial(mat);
    if (!upgraded) return mat;
    upgradeMap.set(mat, upgraded);
    this.physicalSwaps.push({ mesh, slotIndex, original: mat, physical: upgraded });
    if (Array.isArray(mesh.material)) mesh.material[slotIndex] = upgraded;
    else mesh.material = upgraded;
    return upgraded;
  }

  bind(root: THREE.Object3D, vrm?: VRM): void {
    if (this.disposed) return;
    this.unbind();
    const hum = vrm?.humanoid as { getRawBoneNode?: (n: string) => THREE.Object3D | null } | undefined;
    this.heroFace.bind(root, { left: hum?.getRawBoneNode?.('leftEye'), right: hum?.getRawBoneNode?.('rightEye') });

    const skinMeshes: THREE.Mesh[] = [];
    const upgradeMap = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
    const registerBaseline = (mat: THREE.Material) => {
      if (!this.baselineMap.has(mat)) {
        this.baselineMap.set(mat, captureBaseline(mat));
      }
    };

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      const isArray = Array.isArray(obj.material);
      for (let i = 0; i < list.length; i += 1) {
        let mat = list[i];
        const slotIndex = isArray ? i : -1;
        const lower = (mat.name ?? '').toLowerCase();
        if (lower === 'skin' || lower.startsWith('skin ')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.skinMaterials.includes(mat)) this.skinMaterials.push(mat);
          if (!skinMeshes.includes(obj)) skinMeshes.push(obj);
          registerBaseline(mat);
        } else if (lower === 'lips' || lower.includes('lip')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.lipMaterials.includes(mat)) this.lipMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'nails' || lower.includes('nail')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.nailMaterials.includes(mat)) this.nailMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'eye_left' || lower.includes('eye_left')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.eyeLeftMaterials.includes(mat)) this.eyeLeftMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'eye_right' || lower.includes('eye_right')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.eyeRightMaterials.includes(mat)) this.eyeRightMaterials.push(mat);
          registerBaseline(mat);
        } else if (isEyebrowMaterialName(mat.name ?? '')) {
          if (!this.eyebrowMaterials.includes(mat)) this.eyebrowMaterials.push(mat);
          registerBaseline(mat);
        } else if (isBeardMaterialName(mat.name ?? '')) {
          if (!this.beardMaterials.includes(mat)) this.beardMaterials.push(mat);
          registerBaseline(mat);
        } else if (isHairMaterialName(mat.name ?? '')) {
          if (!this.hairMaterials.includes(mat)) this.hairMaterials.push(mat);
          registerBaseline(mat);
        }
      }
    });

    if (skinMeshes.length > 0) {
      const unionBox = new THREE.Box3();
      for (const sm of skinMeshes) {
        unionBox.expandByObject(sm);
      }
      const maxHeadY = unionBox.isEmpty() ? 1.75 : unionBox.max.y;
      const headBoneWorld = new THREE.Vector3(0, maxHeadY - 0.16, 0);
      const humanoid = vrm?.humanoid as
        | { getRawBoneNode?: (n: string) => THREE.Object3D | null }
        | undefined;
      const headNode = humanoid?.getRawBoneNode?.('head');
      if (headNode) {
        headNode.updateWorldMatrix(true, false);
        headNode.getWorldPosition(headBoneWorld);
      }
      this.boundSkinMeshes = skinMeshes;
      this.boundHeadBoneWorld = headBoneWorld.clone();
      this.boundMaxHeadY = maxHeadY;
      this.uvLutBySize.clear();
      this.stubbleMaskBySize.clear();
      const baseLut = buildFaceUvLut(skinMeshes, headBoneWorld, maxHeadY, SKIN_SIZE);
      this.uvLutBySize.set(SKIN_SIZE, baseLut);
      if (baseLut.hasCoverage) {
        this.uvLut = baseLut.lut; this.uvFeather = baseLut.feather; this.coveredTexels = baseLut.coveredTexels;
      }
      this.stubbleMask = buildUndercutStubbleMask(skinMeshes, headBoneWorld, maxHeadY, SKIN_SIZE);
      this.stubbleMaskBySize.set(SKIN_SIZE, this.stubbleMask);
    }
  }

  private ensureSkinPbrStaticMaps(): void {
    if (this.skinPbrStaticReady) return;
    this.skinPbrStaticReady = true;

    const needsRough = this.skinMaterials.some((m) => !this.baselineMap.get(m)?.originalRoughnessMap);
    if (needsRough) {
      const c = this.ensureCanvas('skinRoughness', SKIN_SIZE);
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        drawSkinRoughnessMap(ctx, this.uvLut, this.uvFeather, this.coveredTexels);
        this.skinRoughnessTex = this.ensureTexture('skinRoughness', c, THREE.NoColorSpace);
        this.skinRoughnessTex.needsUpdate = true;
      }
    }

    const needsAo = this.skinMaterials.some((m) => !this.baselineMap.get(m)?.originalAoMap);
    if (needsAo) {
      const c = this.ensureCanvas('skinAo', SKIN_SIZE);
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        drawSkinAoMap(ctx, this.uvLut, this.uvFeather, this.coveredTexels);
        const tex = this.ensureTexture('skinAo', c, THREE.NoColorSpace);
        tex.channel = 0;
        tex.needsUpdate = true;
        this.skinAoTex = tex;
      }
    }
  }

  private ensureLipNormalMap(): void {
    if (this.lipNormalReady) return;
    this.lipNormalReady = true;
    const c = this.ensureCanvas('lipNormal', LIP_NORMAL_SIZE);
    const ctx = c?.getContext('2d');
    if (c && ctx) {
      drawLipNormalMap(ctx);
      this.lipNormalTex = this.ensureTexture('lipNormal', c, THREE.NoColorSpace);
      this.lipNormalTex.wrapS = THREE.RepeatWrapping;
      this.lipNormalTex.wrapT = THREE.RepeatWrapping;
      this.lipNormalTex.needsUpdate = true;
    }
  }

  private resolveSkinNormalMap(
    effectiveWrinkles: number,
    muscle: MuscleRegionIntensities,
    muscleReady: boolean,
  ): THREE.Texture | null {
    const firstSkin = this.skinMaterials[0];
    const bakedNormal = firstSkin ? this.baselineMap.get(firstSkin)?.originalNormalMap ?? null : null;
    const wBucket = Math.round(effectiveWrinkles * 20);
    const hasMuscle = muscleReady && muscle.maxActive >= 0.01;
    if (bakedNormal && wBucket === 0 && !hasMuscle) return bakedNormal;
    const key = `${Boolean(bakedNormal)}|${wBucket}|${hasMuscle ? muscle.cacheKey : 'nom'}`;
    if (key !== this.lastSkinWrinkleNormalKey || !this.skinNormalTex) {
      let bakedSrc: CanvasImageSource | null = null;
      if (bakedNormal) {
        if (!isCanvasImageSource(bakedNormal.image)) return bakedNormal;
        bakedSrc = bakedNormal.image;
      }
      this.lastSkinWrinkleNormalKey = key;
      const c = this.ensureCanvas('skinNormal', SKIN_SIZE);
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        try {
          drawSkinNormalMap(ctx, SKIN_SIZE, bakedSrc, this.uvLut, this.uvFeather, this.coveredTexels, effectiveWrinkles);
          if (hasMuscle) this.muscleRelief.compositeOntoSkinNormal(ctx, SKIN_SIZE, muscle);
          this.skinNormalTex = this.ensureTexture('skinNormal', c, THREE.NoColorSpace);
          this.skinNormalTex.needsUpdate = true;
        } catch {
          if (bakedNormal) return bakedNormal;
        }
      }
    }
    return this.skinNormalTex ?? bakedNormal;
  }

  applyStyle(input: CreatorShaderStyleInput): void {
    if (this.disposed) return;
    this.lastStyleInput = input;
    const { style } = input;
    const isPbrMode = input.renderMode === 'pbr';
    const safeSkinHex = sanitizeColorHex(input.skinColorHex, '#F5E6D3');
    const safeHairHex = sanitizeColorHex(input.hairColorHex, '#231D1A');
    const safeAge = Number.isFinite(input.age) ? Math.max(0, Math.min(1, input.age)) : 0;
    const baseRgb = hexToRgb(safeSkinHex);
    const variant = input.masterVariant ?? null;
    if (variant) this.muscleRelief.ensureLoaded(variant, () => { if (!this.disposed) { this.lastSkinKey = ''; this.lastSkinWrinkleNormalKey = ''; this.onAsyncTextureReady?.(); } });
    const muscle = resolveMuscleRegionIntensities(input.muscleWeights, variant, style.skin.muscleVisibility);
    const muscleReady = this.muscleRelief.hasReadyBundle(variant);

    // 1. Skin Albedo + Emissive + PBR Maps (AO, Zone Roughness, Micro-pore/Wrinkle/Muscle Normal) + Peach-Fuzz Sheen
    const effectiveWrinkles = Math.max(style.skin.wrinkleIntensity, safeAge * 0.85);
    const bodyTattooLayers = style.skinLayers.filter((l) => l.enabled && isBodyTattooLayer(l));
    if (this.skinMaterials.length > 0 && bodyTattooLayers.length > 0) this.bodyTattoos.ensureLoaded(() => { if (!this.disposed) { this.lastSkinKey = ''; this.onAsyncTextureReady?.(); } });
    const bodyTattoosReady = bodyTattooLayers.length > 0 && this.bodyTattoos.hasReadyMask();
    const heroDetail = style.heroFaceDetailStrength ?? 1;
    const heroFaceImg = this.skinMaterials.length > 0 ? this.heroFace.syncPreset(style.heroFacePresetId, () => { if (!this.disposed) { this.lastSkinKey = ''; this.onAsyncTextureReady?.(); } }, heroDetail) : null;
    const skinCanvasSize = resolveHeroSkinCanvasSize({
      hasHeroFace: Boolean(heroFaceImg),
      heroDetailStrength: heroDetail,
      qualityTier: input.qualityTier,
      preferHighRes: input.preferHighResHero,
    });
    const lipCanvasSize = skinCanvasSize > LIP_ALBEDO_SIZE ? skinCanvasSize : LIP_ALBEDO_SIZE;
    const faceLayers = style.skinLayers.filter((l) => l.kind !== 'makeup_lips' && !isBodyTattooLayer(l));
    const hasUndercutStubble = isUndercutHairTraitId(input.hairTraitId);
    const skinKey = JSON.stringify([skinCanvasSize, safeSkinHex, style.skin.metallic, effectiveWrinkles, style.heroFacePresetId ?? '', Math.round(heroDetail * 100), Boolean(heroFaceImg), hasUndercutStubble ? safeHairHex : '', faceLayers, bodyTattooLayers, bodyTattoosReady, isPbrMode, muscleReady ? muscle.cacheKey : 'nom']);
    if (this.skinMaterials.length > 0 && skinKey !== this.lastSkinKey) {
      this.lastSkinKey = skinKey;
      this.skinRedrawCount += 1;
      const skinCanvas = this.ensureCanvas('skinAlbedo', skinCanvasSize);
      const skinEmCanvas = this.ensureCanvas('skinEmissive', skinCanvasSize);
      const faceCanvas = this.ensureCanvas('faceAlbedo', FACE_SIZE);
      const faceEmCanvas = this.ensureCanvas('faceEmissive', FACE_SIZE);
      if (skinCanvas && skinEmCanvas && faceCanvas && faceEmCanvas) {
        const sCtx = skinCanvas.getContext('2d');
        const seCtx = skinEmCanvas.getContext('2d');
        const fCtx = faceCanvas.getContext('2d');
        const feCtx = faceEmCanvas.getContext('2d');
        if (sCtx && seCtx && fCtx && feCtx) {
          sCtx.fillStyle = safeSkinHex;
          sCtx.fillRect(0, 0, skinCanvasSize, skinCanvasSize);
          if (heroFaceImg) { sCtx.globalAlpha = Math.max(0, Math.min(1, heroDetail)); sCtx.drawImage(heroFaceImg, 0, 0, skinCanvasSize, skinCanvasSize); sCtx.globalAlpha = 1; }
          fCtx.clearRect(0, 0, FACE_SIZE, FACE_SIZE); feCtx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);

          // Suppress procedural lash/brow-crease/blush overlay over baked hero-face albedo (eliminates double eyebrows).
          const procShadeWeight = heroFaceImg ? Math.max(0, 1 - heroDetail) : 1;
          if (procShadeWeight > 0.01) {
            fCtx.save();
            fCtx.globalAlpha = procShadeWeight;
            drawSoftRealFaceShading(fCtx, baseRgb);
            fCtx.restore();
          }
          const wrinkleWeight = heroFaceImg && style.skin.wrinkleIntensity <= 0.01 ? 0 : effectiveWrinkles;
          drawWrinkles(fCtx, wrinkleWeight, baseRgb);

          let hasEmissive = false;
          for (const layer of faceLayers) {
            const customImg = this.resolveCustomImage(layer.customDataUrl);
            if (drawSkinLayerOnFace(fCtx, feCtx, layer, customImg)) {
              hasEmissive = true;
            }
          }
          this.lastSkinHasEmissive = hasEmissive;

          const activeLut = this.getOrBuildFaceUvLut(skinCanvasSize);
          if (activeLut?.hasCoverage) {
            const skinImg = sCtx.getImageData(0, 0, skinCanvasSize, skinCanvasSize);
            const faceImg = fCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE);
            const sd = skinImg.data;
            const fd = faceImg.data;
            const feImg = hasEmissive ? feCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE) : null;
            if (hasEmissive) {
              if (
                !this.skinEmissiveImageData ||
                this.skinEmissiveImageData.width !== skinCanvasSize ||
                this.skinEmissiveImageData.height !== skinCanvasSize
              ) {
                this.skinEmissiveImageData = seCtx.createImageData(skinCanvasSize, skinCanvasSize);
              } else {
                this.skinEmissiveImageData.data.fill(0);
              }
            }
            const sed = hasEmissive && this.skinEmissiveImageData ? this.skinEmissiveImageData.data : null;

            for (let k = 0; k < activeLut.coveredTexels.length; k += 1) {
              const i = activeLut.coveredTexels[k];
              const fIdx = activeLut.lut[i];
              if (fIdx < 0) continue;
              const feather = activeLut.feather[i] / 255;
              const p = i * 4;
              const fp = fIdx * 4;
              const fa = (fd[fp + 3] / 255) * feather;
              if (fa > 0.004) {
                sd[p] = Math.round(sd[p] * (1 - fa) + fd[fp] * fa);
                sd[p + 1] = Math.round(sd[p + 1] * (1 - fa) + fd[fp + 1] * fa);
                sd[p + 2] = Math.round(sd[p + 2] * (1 - fa) + fd[fp + 2] * fa);
              }
              if (feImg && sed) {
                const ea = (feImg.data[fp + 3] / 255) * feather;
                if (ea > 0.004) {
                  sed[p] = Math.round(feImg.data[fp] * ea);
                  sed[p + 1] = Math.round(feImg.data[fp + 1] * ea);
                  sed[p + 2] = Math.round(feImg.data[fp + 2] * ea);
                  sed[p + 3] = 255;
                }
              }
            }
            sCtx.putImageData(skinImg, 0, 0);
            if (hasEmissive && this.skinEmissiveImageData) {
              seCtx.putImageData(this.skinEmissiveImageData, 0, 0);
            } else {
              seCtx.clearRect(0, 0, skinCanvasSize, skinCanvasSize);
            }
          } else {
            seCtx.clearRect(0, 0, skinCanvasSize, skinCanvasSize);
          }

          if (muscleReady && muscle.maxActive >= 0.01) this.muscleRelief.compositeOntoSkinAlbedo(sCtx, skinCanvasSize, baseRgb, muscle, isPbrMode);
          if (bodyTattoosReady) this.bodyTattoos.compositeOntoSkinAlbedo(sCtx, skinCanvasSize, baseRgb, bodyTattooLayers);
          const activeStubble = hasUndercutStubble ? this.getOrBuildStubbleMask(skinCanvasSize) : null;
          if (hasUndercutStubble && activeStubble) compositeUndercutStubble(sCtx, activeStubble, baseRgb, safeHairHex, skinCanvasSize);
          this.skinAlbedoTex = this.ensureTexture('skinAlbedo', skinCanvas, THREE.SRGBColorSpace);
          this.skinAlbedoTex.needsUpdate = true;
          if (hasEmissive) {
            this.skinEmissiveTex = this.ensureTexture('skinEmissive', skinEmCanvas, THREE.SRGBColorSpace);
            this.skinEmissiveTex.needsUpdate = true;
          }
        }
      }
    }

    if (this.skinMaterials.length > 0 && this.skinAlbedoTex) {
      this.ensureSkinPbrStaticMaps();
      applySkinPbrToMaterials({
        skinMaterials: this.skinMaterials,
        baselineMap: this.baselineMap,
        skinAlbedoTex: this.skinAlbedoTex,
        skinEmissiveTex: this.skinEmissiveTex,
        hasEmissive: this.lastSkinHasEmissive,
        activeNormal: this.resolveSkinNormalMap(effectiveWrinkles, muscle, muscleReady),
        fallbackRoughTex: this.skinRoughnessTex,
        fallbackAoTex: this.skinAoTex,
        safeSkinHex,
        baseRgb,
        metallic: style.skin.metallic,
        isPbrMode,
        muscleIntensity: muscleReady ? muscle.maxActive : 0,
      });
    }

    // 2. Natural skin-derived lips (uses baked 2K hero-face albedo directly when active & un-overridden)
    const lipLayers = style.skinLayers.filter((l) => l.enabled && l.kind === 'makeup_lips');
    const useHeroFaceLips = Boolean(heroFaceImg && heroDetail > 0.01 && lipLayers.length === 0);
    const lipsKey = `${lipCanvasSize}|${safeSkinHex}|${input.renderMode ?? 'mtoon'}|${useHeroFaceLips ? `${style.heroFacePresetId}:${Math.round(heroDetail * 100)}` : 'proc'}|${JSON.stringify(lipLayers)}`;
    if (this.lipMaterials.length > 0 && lipsKey !== this.lastLipsKey) {
      this.lastLipsKey = lipsKey; this.lipRedrawCount += 1; this.ensureLipNormalMap();
      for (const l of lipLayers) this.resolveCustomImage(l.customDataUrl);
      if (useHeroFaceLips || lipLayers.some((l) => l.opacity > 0.01 && ((l.patternId && l.patternId !== 'solid') || Boolean(l.customDataUrl)))) {
        const targetLipSize = useHeroFaceLips ? lipCanvasSize : LIP_ALBEDO_SIZE;
        const lipCanvas = this.ensureCanvas('lipAlbedo', targetLipSize);
        const lCtx = lipCanvas?.getContext('2d');
        if (lipCanvas && lCtx) {
          if (useHeroFaceLips && heroFaceImg) drawHeroFaceLipCanvas(lCtx, targetLipSize, safeSkinHex, heroFaceImg, heroDetail);
          else drawLipAlbedoTexture(lCtx, baseRgb, lipLayers, this.customImages);
          this.lipAlbedoTex = this.ensureTexture('lipAlbedo', lipCanvas, THREE.SRGBColorSpace);
          this.lipAlbedoTex.needsUpdate = true;
        }
      }
    }
    if (this.lipMaterials.length > 0) {
      if (useHeroFaceLips && this.lipAlbedoTex) applyHeroFaceLipMaterials(this.lipMaterials, this.lipAlbedoTex);
      else applyLipPbrToMaterials(this.lipMaterials, baseRgb, lipLayers, this.lipNormalTex, isPbrMode, this.lipAlbedoTex);
    }

    // 2b. Natural translucent fingernails / toenails
    const nailsKey = `${safeSkinHex}|${input.renderMode ?? 'mtoon'}`;
    if (this.nailMaterials.length > 0 && nailsKey !== this.lastNailsKey) {
      this.lastNailsKey = nailsKey;
      this.nailRedrawCount += 1;
    }
    if (this.nailMaterials.length > 0) {
      applyNailPbrToMaterials(this.nailMaterials, baseRgb);
    }

    // 3. Eye Studio v2 (512×512 iris fibers + upper-lid AO + clearcoat cornea with live IBL catchlights)
    const eyeProfile = getSolavisHeroEyeProfile(style.heroFacePresetId);
    const scleraHex = eyeProfile ? eyeProfile.scleraHex : EYE_SCLERA_HEX[style.eyes.scleraColor];
    const uiLeftIris = sanitizeColorHex(style.eyes.leftIrisColor, eyeProfile?.irisHex ?? '#3B9AD9');
    const uiRightIris = style.eyes.heterochromia
      ? sanitizeColorHex(style.eyes.rightIrisColor, uiLeftIris)
      : uiLeftIris;
    const leftIris = uiRightIris;
    const rightIris = uiLeftIris;
    const profileKey = eyeProfile ? `${eyeProfile.irisRadiusRatio}|${eyeProfile.pupilRadiusRatio}|${eyeProfile.lidAoStrength}` : 'std';
    const eyeLeftKey = `${leftIris}|${style.eyes.pupilType}|${scleraHex}|${style.eyes.emissiveGlow}|${profileKey}`;
    const eyeRightKey = `${rightIris}|${style.eyes.pupilType}|${scleraHex}|${style.eyes.emissiveGlow}|${profileKey}`;

    if (this.eyeLeftMaterials.length > 0 && eyeLeftKey !== this.lastEyeLeftKey) {
      this.lastEyeLeftKey = eyeLeftKey;
      this.eyeRedrawCount += 1;
      const leftCanvas = this.ensureCanvas('eyeLeft', EYE_SIZE);
      const ctx = leftCanvas?.getContext('2d');
      if (leftCanvas && ctx) {
        drawEyeTexture(ctx, EYE_LEFT_UV_CENTER.u, EYE_LEFT_UV_CENTER.v, leftIris, style.eyes.pupilType, scleraHex, style.eyes.emissiveGlow, eyeProfile);
        this.eyeLeftTex = this.ensureTexture('eyeLeft', leftCanvas, THREE.SRGBColorSpace);
        this.eyeLeftTex.needsUpdate = true;
      }
    }
    if (this.eyeLeftMaterials.length > 0 && this.eyeLeftTex) applyEyePbrToMaterials(this.eyeLeftMaterials, this.eyeLeftTex, leftIris, style.eyes.emissiveGlow, isPbrMode);

    if (this.eyeRightMaterials.length > 0 && eyeRightKey !== this.lastEyeRightKey) {
      this.lastEyeRightKey = eyeRightKey; this.eyeRedrawCount += 1;
      const rightCanvas = this.ensureCanvas('eyeRight', EYE_SIZE);
      const ctx = rightCanvas?.getContext('2d');
      if (rightCanvas && ctx) {
        drawEyeTexture(ctx, EYE_RIGHT_UV_CENTER.u, EYE_RIGHT_UV_CENTER.v, rightIris, style.eyes.pupilType, scleraHex, style.eyes.emissiveGlow, eyeProfile);
        this.eyeRightTex = this.ensureTexture('eyeRight', rightCanvas, THREE.SRGBColorSpace);
        this.eyeRightTex.needsUpdate = true;
      }
    }
    if (this.eyeRightMaterials.length > 0 && this.eyeRightTex) applyEyePbrToMaterials(this.eyeRightMaterials, this.eyeRightTex, rightIris, style.eyes.emissiveGlow, isPbrMode);

    // Apply optional 2K baked hero-face PBR overrides (normal/ORM/sheen/cornea) AFTER procedural defaults
    this.heroFace.applyAaaMaterialOverrides();

    // 4. 3-Color Hair Shader (modular CC-03 hair/beard meshes)
    this.applyHairOnly(style, safeHairHex);
  }

  /** Invalidate only hair/beard/eyebrow keys (never triggers skin/eye/lip/nail redraws). */
  invalidateHairDirtyKeys(): void {
    this.lastHairKey = ''; this.lastBeardKey = ''; this.lastEyebrowKey = '';
  }

  /** Force re-apply after external baseline restore (e.g. Look/MToon toggle or async decal decode). */
  invalidateDirtyKeys(): void {
    this.lastSkinKey = ''; this.lastLipsKey = ''; this.lastNailsKey = '';
    this.lastEyeLeftKey = ''; this.lastEyeRightKey = '';
    this.invalidateHairDirtyKeys();
  }

  /** Read Canvas2D redraw counters for deterministic cache-separation tests. */
  getDebugRedrawCounts(): Readonly<{ skin: number; lips: number; nails: number; eyes: number; hair: number }> {
    return { skin: this.skinRedrawCount, lips: this.lipRedrawCount, nails: this.nailRedrawCount, eyes: this.eyeRedrawCount, hair: this.hairRedrawCount };
  }

  private getOrBuildFaceUvLut(skinSize: number): FaceUvLutEntry | null {
    const cached = this.uvLutBySize.get(skinSize);
    if (cached) return cached;
    if (this.boundSkinMeshes.length === 0 || !this.boundHeadBoneWorld) return null;
    const built = buildFaceUvLut(this.boundSkinMeshes, this.boundHeadBoneWorld, this.boundMaxHeadY, skinSize);
    this.uvLutBySize.set(skinSize, built);
    return built;
  }

  private getOrBuildStubbleMask(skinSize: number): StubbleMaskEntry | null {
    if (this.stubbleMaskBySize.has(skinSize)) return this.stubbleMaskBySize.get(skinSize) ?? null;
    if (this.boundSkinMeshes.length === 0 || !this.boundHeadBoneWorld) return null;
    const built = buildUndercutStubbleMask(this.boundSkinMeshes, this.boundHeadBoneWorld, this.boundMaxHeadY, skinSize);
    this.stubbleMaskBySize.set(skinSize, built);
    return built;
  }

  private ensureCanvas(slot: CreatorShaderCanvasSlot, size: number): HTMLCanvasElement | null {
    const key = `${slot}Canvas` as const;
    if (!isCanvasSizeMatch(this[key], size)) {
      this[key] = createOffscreenCanvas(size);
      if (slot === 'skinEmissive') this.skinEmissiveImageData = null;
    }
    return this[key];
  }

  private ensureTexture(slot: CreatorShaderTextureSlot, canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
    const key = `${slot}Tex` as const;
    if (needsTextureRecreate(this[key], canvas)) {
      this[key]?.dispose();
      const tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.colorSpace = colorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this[key] = tex;
    }
    return this[key]!;
  }

  unbind(): void {
    for (const r of this.upgradedHairRoots) restoreSculptedHairRoot(r, this.hairSwaps);
    this.upgradedHairRoots.clear();
    for (const b of this.baselineMap.values()) {
      restoreBaseline(b);
    }
    this.baselineMap.clear();

    // Restore original materials back onto meshes BEFORE disposing upgraded MeshPhysicalMaterials.
    const toDispose = new Set<THREE.MeshPhysicalMaterial>();
    for (const swap of this.physicalSwaps) {
      if (swap.slotIndex >= 0 && Array.isArray(swap.mesh.material)) {
        swap.mesh.material[swap.slotIndex] = swap.original;
      } else {
        swap.mesh.material = swap.original;
      }
      toDispose.add(swap.physical);
    }
    this.physicalSwaps = [];
    for (const phys of toDispose) {
      phys.dispose();
    }

    this.skinMaterials = [];
    this.lipMaterials = [];
    this.nailMaterials = [];
    this.eyeLeftMaterials = [];
    this.eyeRightMaterials = [];
    this.hairMaterials = [];
    this.beardMaterials = [];
    this.eyebrowMaterials = [];
    this.uvLut = null; this.uvFeather = null; this.coveredTexels = null; this.stubbleMask = null;
    this.boundSkinMeshes = []; this.boundHeadBoneWorld = null;
    this.uvLutBySize.clear(); this.stubbleMaskBySize.clear();
    this.skinEmissiveImageData = null;
    this.skinPbrStaticReady = false;
    this.lipNormalReady = false;
    this.lastSkinWrinkleNormalKey = '';
    for (const img of this.customImages.values()) { img.onload = null; img.onerror = null; }
    this.customImages.clear();
    this.onAsyncTextureReady = undefined;
    this.lastStyleInput = null;
    this.muscleRelief.reset();
    this.bodyTattoos.reset();
    this.heroFace.reset();
    this.invalidateDirtyKeys();
    this.disposeTextures();
  }

  private disposeTextures(): void {
    for (const key of ['skinAlbedoTex', 'skinEmissiveTex', 'skinRoughnessTex', 'skinAoTex', 'skinNormalTex', 'lipNormalTex', 'lipAlbedoTex', 'eyeLeftTex', 'eyeRightTex', 'hairTex'] as const) {
      this[key]?.dispose();
      this[key] = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.muscleRelief.dispose();
    this.bodyTattoos.dispose();
    this.heroFace.dispose();
    this.unbind();
    this.skinAlbedoCanvas = null; this.skinEmissiveCanvas = null; this.skinRoughnessCanvas = null;
    this.skinAoCanvas = null; this.skinNormalCanvas = null; this.lipNormalCanvas = null; this.lipAlbedoCanvas = null;
    this.faceAlbedoCanvas = null; this.faceEmissiveCanvas = null; this.eyeLeftCanvas = null; this.eyeRightCanvas = null; this.hairCanvas = null;
    this.customImages.clear();
  }
}
