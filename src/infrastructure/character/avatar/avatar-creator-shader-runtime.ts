/**
 * avatar-creator-shader-runtime — Real-time Canvas2D compositor for CC-02 (no React / no custom GLSL).
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts
 *
 * Uses a precomputed 1024×1024 UV-to-Face-Space LUT (`Int32Array` + edge-feather `Uint8Array` +
 * sparse `coveredTexels` list) so MakeHuman's 3 rotated head UV islands join into one seamless,
 * upright 768×768 2D face canvas across `masculine`, `feminine`, `neutral`, and all 7 species —
 * with zero custom shader injection.
 *
 * Features:
 * - Skin albedo + emissive compositing (base skin, metallic, wrinkles/age, 7 skin decal layers)
 * - Lips material makeup tinting (composites all enabled `makeup_lips` layers in order)
 * - Eye Studio (separate 256×256 CanvasTextures for Eye_Left & Eye_Right heterochromia,
 *   5 pupil types, 3 sclera colors, emissive glow)
 * - 3-color Hair shader (base + highlight strands + graying gradient)
 * - Per-bucket dirty tracking, cached ImageData buffers, MToon shade texture/factor sync,
 *   lazy baseline capture, conditional `needsUpdate`, and strict GPU CanvasTexture disposal.
 */

import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { EYE_SCLERA_HEX, type AvatarCreatorStyleV1 } from '../../../domains/character/avatar';
import {
  applyAlphaCutoutFlags,
  captureBaseline,
  computeNaturalLipRgb,
  createOffscreenCanvas,
  hexToRgb,
  isFacialHairMaterialName,
  isHairMaterialName,
  materialsOf,
  mixRgb,
  restoreBaseline,
  sanitizeColorHex,
  setMatTextures,
  type MaterialBaseline,
  type MutableMat,
} from './avatar-creator-shader-materials';
import {
  buildFaceUvLut,
  drawEyeTexture,
  drawHairGradient,
  drawSkinLayerOnFace,
  drawSoftRealFaceShading,
  drawWrinkles,
  EYE_LEFT_UV_CENTER,
  EYE_RIGHT_UV_CENTER,
  EYE_SIZE,
  FACE_SIZE,
  HAIR_SIZE,
  SKIN_SIZE,
} from './avatar-creator-shader-canvas';

export class AvatarCreatorShaderRuntime {
  private skinMaterials: THREE.Material[] = [];
  private lipMaterials: THREE.Material[] = [];
  private eyeLeftMaterials: THREE.Material[] = [];
  private eyeRightMaterials: THREE.Material[] = [];
  private hairMaterials: THREE.Material[] = [];
  private facialHairMaterials: THREE.Material[] = [];
  private baselineMap = new Map<THREE.Material, MaterialBaseline>();

  private uvLut: Int32Array | null = null;
  private uvFeather: Uint8Array | null = null;
  private coveredTexels: Int32Array | null = null;
  private skinEmissiveImageData: ImageData | null = null;

  private skinAlbedoCanvas: HTMLCanvasElement | null = null;
  private skinEmissiveCanvas: HTMLCanvasElement | null = null;
  private faceAlbedoCanvas: HTMLCanvasElement | null = null;
  private faceEmissiveCanvas: HTMLCanvasElement | null = null;
  private eyeLeftCanvas: HTMLCanvasElement | null = null;
  private eyeRightCanvas: HTMLCanvasElement | null = null;
  private hairCanvas: HTMLCanvasElement | null = null;

  private skinAlbedoTex: THREE.CanvasTexture | null = null;
  private skinEmissiveTex: THREE.CanvasTexture | null = null;
  private eyeLeftTex: THREE.CanvasTexture | null = null;
  private eyeRightTex: THREE.CanvasTexture | null = null;
  private hairTex: THREE.CanvasTexture | null = null;

  private lastSkinKey = '';
  private lastSkinHasEmissive = false;
  private lastLipsKey = '';
  private lastEyeLeftKey = '';
  private lastEyeRightKey = '';
  private lastHairKey = '';
  private disposed = false;
  private lastStyleInput: {
    style: AvatarCreatorStyleV1;
    skinColorHex: string;
    hairColorHex: string;
    age: number;
  } | null = null;

  /**
   * Register materials from a dynamically mounted modular hair/beard mesh (CC-03)
   * so CC-02's 3-color hair shader tints it live without rebuilding skin/eye/lip maps.
   */
  registerAdditionalMaterials(root: THREE.Object3D): void {
    if (this.disposed) return;
    let addedHairTex = false;
    let addedFacialHair = false;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      for (const mat of materialsOf(obj)) {
        if (isFacialHairMaterialName(mat.name ?? '')) {
          if (!this.facialHairMaterials.includes(mat)) {
            this.facialHairMaterials.push(mat);
            addedFacialHair = true;
          }
          if (!this.baselineMap.has(mat)) {
            this.baselineMap.set(mat, captureBaseline(mat));
          }
        } else if (isHairMaterialName(mat.name ?? '')) {
          if (!this.hairMaterials.includes(mat)) {
            this.hairMaterials.push(mat);
            addedHairTex = true;
          }
          if (!this.baselineMap.has(mat)) {
            this.baselineMap.set(mat, captureBaseline(mat));
          }
        }
      }
    });
    if ((addedHairTex || addedFacialHair) && this.lastStyleInput) {
      if (addedHairTex) this.lastHairKey = '';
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
    if (mats.size === 0) return;
    this.hairMaterials = this.hairMaterials.filter((m) => !mats.has(m));
    this.facialHairMaterials = this.facialHairMaterials.filter((m) => !mats.has(m));
    for (const m of mats) {
      const b = this.baselineMap.get(m);
      if (b) {
        restoreBaseline(b);
        this.baselineMap.delete(m);
      }
    }
  }

  private applyHairOnly(style: AvatarCreatorStyleV1, hairColorHex: string): void {
    const safeHairHex = sanitizeColorHex(hairColorHex, '#231D1A');
    const hairBase = sanitizeColorHex(style.hair.baseColor || safeHairHex, safeHairHex);
    const hairHi = sanitizeColorHex(style.hair.highlightColor, '#6C5442');
    const hiStrength = Number.isFinite(style.hair.highlightStrength)
      ? Math.max(0, Math.min(1, style.hair.highlightStrength))
      : 0;
    const graying = Number.isFinite(style.hair.graying)
      ? Math.max(0, Math.min(1, style.hair.graying))
      : 0;

    // Live sRGB-converted tint for textured hair/beard maps (preserves alpha cutouts & strand shading)
    const blendedHair = mixRgb(
      mixRgb(hexToRgb(hairBase), hexToRgb(hairHi), hiStrength * 0.42),
      [208, 212, 218],
      graying * 0.78,
    );
    const hairTint = new THREE.Color().setRGB(
      blendedHair[0] / 255,
      blendedHair[1] / 255,
      blendedHair[2] / 255,
      THREE.SRGBColorSpace,
    );
    const hairShadeTint = hairTint.clone().multiplyScalar(0.68);

    const untexturedHairMats: THREE.Material[] = [];
    for (const mat of this.hairMaterials) {
      const baseline = this.baselineMap.get(mat);
      const m = mat as MutableMat;
      if (baseline?.originalMap) {
        // Never overwrite authored strand/alpha texture with opaque gradient CanvasTexture.
        let defineChanged = setMatTextures(m, {
          map: baseline.originalMap,
          shadeMultiplyTexture: baseline.originalMap,
        });
        if (applyAlphaCutoutFlags(m, baseline)) defineChanged = true;
        m.color?.copy(hairTint);
        if (m.shadeColorFactor) m.shadeColorFactor.copy(hairShadeTint);
        if (defineChanged) mat.needsUpdate = true;
      } else {
        untexturedHairMats.push(mat);
      }
    }

    const hairKey = `${hairBase}|${hairHi}|${hiStrength}|${graying}`;
    if (untexturedHairMats.length > 0 && hairKey !== this.lastHairKey) {
      this.lastHairKey = hairKey;
      const hCanvas = this.ensureCanvas('hair', HAIR_SIZE);
      const ctx = hCanvas?.getContext('2d');
      if (hCanvas && ctx) {
        drawHairGradient(ctx, hairBase, hairHi, hiStrength, graying);
        this.hairTex = this.ensureTexture('hair', hCanvas);
        this.hairTex.needsUpdate = true;
      }
    }
    if (untexturedHairMats.length > 0 && this.hairTex) {
      for (const mat of untexturedHairMats) {
        const m = mat as MutableMat;
        const defineChanged = setMatTextures(m, {
          map: this.hairTex,
          shadeMultiplyTexture: this.hairTex,
        });
        m.color?.set('#ffffff');
        if (m.shadeColorFactor) m.shadeColorFactor.copy(hairShadeTint);
        if (defineChanged) mat.needsUpdate = true;
      }
    }

    if (this.facialHairMaterials.length > 0) {
      const effectiveFacial = mixRgb(hexToRgb(hairBase), [208, 212, 218], graying * 0.78);
      const facialTint = new THREE.Color().setRGB(
        effectiveFacial[0] / 255,
        effectiveFacial[1] / 255,
        effectiveFacial[2] / 255,
        THREE.SRGBColorSpace,
      );
      const facialShade = facialTint.clone().multiplyScalar(0.68);
      for (const mat of this.facialHairMaterials) {
        const baseline = this.baselineMap.get(mat);
        const m = mat as MutableMat;
        let defineChanged = false;
        if (baseline?.originalMap) {
          defineChanged = setMatTextures(m, {
            map: baseline.originalMap,
            shadeMultiplyTexture: baseline.originalMap,
          });
          if (applyAlphaCutoutFlags(m, baseline)) defineChanged = true;
        }
        m.color?.copy(facialTint);
        if (m.shadeColorFactor) m.shadeColorFactor.copy(facialShade);
        if (defineChanged) mat.needsUpdate = true;
      }
    }
  }

  bind(root: THREE.Object3D, vrm?: VRM): void {
    this.unbind();

    const skinMeshes: THREE.Mesh[] = [];
    const registerBaseline = (mat: THREE.Material) => {
      if (!this.baselineMap.has(mat)) {
        this.baselineMap.set(mat, captureBaseline(mat));
      }
    };

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      for (const mat of materialsOf(obj)) {
        const lower = (mat.name ?? '').toLowerCase();
        if (lower === 'skin' || lower.startsWith('skin ')) {
          if (!this.skinMaterials.includes(mat)) this.skinMaterials.push(mat);
          if (!skinMeshes.includes(obj)) skinMeshes.push(obj);
          registerBaseline(mat);
        } else if (lower === 'lips' || lower.includes('lip')) {
          if (!this.lipMaterials.includes(mat)) this.lipMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'eye_left' || lower.includes('eye_left')) {
          if (!this.eyeLeftMaterials.includes(mat)) this.eyeLeftMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'eye_right' || lower.includes('eye_right')) {
          if (!this.eyeRightMaterials.includes(mat)) this.eyeRightMaterials.push(mat);
          registerBaseline(mat);
        } else if (isFacialHairMaterialName(mat.name ?? '')) {
          if (!this.facialHairMaterials.includes(mat)) this.facialHairMaterials.push(mat);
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
      const { lut, feather, coveredTexels, hasCoverage } = buildFaceUvLut(
        skinMeshes,
        headBoneWorld,
        maxHeadY,
      );
      if (hasCoverage) {
        this.uvLut = lut;
        this.uvFeather = feather;
        this.coveredTexels = coveredTexels;
      }
    }
  }

  applyStyle(input: {
    style: AvatarCreatorStyleV1;
    skinColorHex: string;
    hairColorHex: string;
    age: number;
  }): void {
    if (this.disposed) return;
    this.lastStyleInput = input;
    const { style } = input;
    const safeSkinHex = sanitizeColorHex(input.skinColorHex, '#F5E6D3');
    const safeHairHex = sanitizeColorHex(input.hairColorHex, '#231D1A');
    const safeAge = Number.isFinite(input.age) ? Math.max(0, Math.min(1, input.age)) : 0;
    const baseRgb = hexToRgb(safeSkinHex);

    // 1. Skin Albedo + Emissive + Metallic + Wrinkles (dirty-tracked + sparse LUT blit)
    const effectiveWrinkles = Math.max(style.skin.wrinkleIntensity, safeAge * 0.85);
    const faceLayers = style.skinLayers.filter((l) => l.kind !== 'makeup_lips');
    const skinKey = JSON.stringify([safeSkinHex, style.skin.metallic, effectiveWrinkles, faceLayers]);
    if (this.skinMaterials.length > 0 && skinKey !== this.lastSkinKey) {
      this.lastSkinKey = skinKey;
      const skinCanvas = this.ensureCanvas('skinAlbedo', SKIN_SIZE);
      const skinEmCanvas = this.ensureCanvas('skinEmissive', SKIN_SIZE);
      const faceCanvas = this.ensureCanvas('faceAlbedo', FACE_SIZE);
      const faceEmCanvas = this.ensureCanvas('faceEmissive', FACE_SIZE);
      if (skinCanvas && skinEmCanvas && faceCanvas && faceEmCanvas) {
        const sCtx = skinCanvas.getContext('2d');
        const seCtx = skinEmCanvas.getContext('2d');
        const fCtx = faceCanvas.getContext('2d');
        const feCtx = faceEmCanvas.getContext('2d');
        if (sCtx && seCtx && fCtx && feCtx) {
          sCtx.fillStyle = safeSkinHex;
          sCtx.fillRect(0, 0, SKIN_SIZE, SKIN_SIZE);

          fCtx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);
          feCtx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);

          drawSoftRealFaceShading(fCtx, baseRgb);
          drawWrinkles(fCtx, effectiveWrinkles, baseRgb);

          let hasEmissive = false;
          for (const layer of faceLayers) {
            if (drawSkinLayerOnFace(fCtx, feCtx, layer)) {
              hasEmissive = true;
            }
          }
          this.lastSkinHasEmissive = hasEmissive;

          if (this.uvLut && this.uvFeather && this.coveredTexels) {
            const skinImg = sCtx.getImageData(0, 0, SKIN_SIZE, SKIN_SIZE);
            const faceImg = fCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE);
            const sd = skinImg.data;
            const fd = faceImg.data;
            const feImg = hasEmissive ? feCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE) : null;
            if (hasEmissive) {
              if (!this.skinEmissiveImageData) {
                this.skinEmissiveImageData = seCtx.createImageData(SKIN_SIZE, SKIN_SIZE);
              } else {
                this.skinEmissiveImageData.data.fill(0);
              }
            }
            const sed = hasEmissive && this.skinEmissiveImageData ? this.skinEmissiveImageData.data : null;

            for (let k = 0; k < this.coveredTexels.length; k += 1) {
              const i = this.coveredTexels[k];
              const fIdx = this.uvLut[i];
              if (fIdx < 0) continue;
              const feather = this.uvFeather[i] / 255;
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
              seCtx.clearRect(0, 0, SKIN_SIZE, SKIN_SIZE);
            }
          }

          this.skinAlbedoTex = this.ensureTexture('skinAlbedo', skinCanvas);
          this.skinAlbedoTex.needsUpdate = true;
          if (hasEmissive) {
            this.skinEmissiveTex = this.ensureTexture('skinEmissive', skinEmCanvas);
            this.skinEmissiveTex.needsUpdate = true;
          }
        }
      }
    }
    if (this.skinMaterials.length > 0 && this.skinAlbedoTex) {
      const shadeTint = new THREE.Color(safeSkinHex).multiplyScalar(0.80);
      for (const mat of this.skinMaterials) {
        const m = mat as MutableMat;
        const defineChanged = setMatTextures(m, {
          map: this.skinAlbedoTex,
          shadeMultiplyTexture: this.skinAlbedoTex,
          emissiveMap: this.lastSkinHasEmissive ? this.skinEmissiveTex : null,
        });
        if (m.color) m.color.set('#ffffff');
        if (m.shadeColorFactor) m.shadeColorFactor.copy(shadeTint);
        if ('metalness' in m) m.metalness = style.skin.metallic;
        if ('roughness' in m) {
          m.roughness = Math.max(0.24, 0.78 - style.skin.metallic * 0.50);
        }
        if (this.lastSkinHasEmissive && this.skinEmissiveTex) {
          m.emissive?.set('#ffffff');
          m.emissiveIntensity = 1.15;
        } else {
          m.emissive?.set('#000000');
          m.emissiveIntensity = 0;
        }
        if (defineChanged) mat.needsUpdate = true;
      }
    }

    // 2. Natural skin-derived lips + optional makeup layers (composite all enabled in order)
    const lipLayers = style.skinLayers.filter((l) => l.enabled && l.kind === 'makeup_lips');
    const lipsKey = `${safeSkinHex}|${JSON.stringify(lipLayers)}`;
    if (this.lipMaterials.length > 0 && lipsKey !== this.lastLipsKey) {
      this.lastLipsKey = lipsKey;
      const naturalRgb = computeNaturalLipRgb(baseRgb);
      const naturalColor = new THREE.Color().setRGB(
        naturalRgb[0] / 255,
        naturalRgb[1] / 255,
        naturalRgb[2] / 255,
        THREE.SRGBColorSpace,
      );
      for (const mat of this.lipMaterials) {
        const m = mat as MutableMat;
        if (!m.color) continue;
        if (lipLayers.length > 0) {
          const composite = naturalColor.clone();
          let maxOpacity = 0;
          for (const layer of lipLayers) {
            composite.lerp(new THREE.Color(sanitizeColorHex(layer.color, '#8F2D45')), layer.opacity);
            if (layer.opacity > maxOpacity) maxOpacity = layer.opacity;
          }
          m.color.copy(composite);
          if (m.shadeColorFactor) m.shadeColorFactor.copy(composite).multiplyScalar(0.78);
          if ('roughness' in m) m.roughness = Math.max(0.24, 0.62 - maxOpacity * 0.28);
        } else {
          m.color.copy(naturalColor);
          if (m.shadeColorFactor) m.shadeColorFactor.copy(naturalColor).multiplyScalar(0.80);
          if ('roughness' in m) m.roughness = 0.66;
        }
      }
    }

    // 3. Eye Studio — viewer-perspective iris colors mapped to anatomical eye meshes/UV centers.
    // Anatomical Eye_Left (+X) renders on viewer's RIGHT; Eye_Right (-X) renders on viewer's LEFT.
    const scleraHex = EYE_SCLERA_HEX[style.eyes.scleraColor];
    const uiLeftIris = sanitizeColorHex(style.eyes.leftIrisColor, '#3B9AD9');
    const uiRightIris = style.eyes.heterochromia
      ? sanitizeColorHex(style.eyes.rightIrisColor, uiLeftIris)
      : uiLeftIris;
    const leftIris = uiRightIris;
    const rightIris = uiLeftIris;
    const eyeLeftKey = `${leftIris}|${style.eyes.pupilType}|${scleraHex}|${style.eyes.emissiveGlow}`;
    const eyeRightKey = `${rightIris}|${style.eyes.pupilType}|${scleraHex}|${style.eyes.emissiveGlow}`;

    if (this.eyeLeftMaterials.length > 0 && eyeLeftKey !== this.lastEyeLeftKey) {
      this.lastEyeLeftKey = eyeLeftKey;
      const leftCanvas = this.ensureCanvas('eyeLeft', EYE_SIZE);
      const ctx = leftCanvas?.getContext('2d');
      if (leftCanvas && ctx) {
        drawEyeTexture(
          ctx,
          EYE_LEFT_UV_CENTER.u,
          EYE_LEFT_UV_CENTER.v,
          leftIris,
          style.eyes.pupilType,
          scleraHex,
          style.eyes.emissiveGlow,
        );
        this.eyeLeftTex = this.ensureTexture('eyeLeft', leftCanvas);
        this.eyeLeftTex.needsUpdate = true;
      }
    }
    if (this.eyeLeftMaterials.length > 0 && this.eyeLeftTex) {
      this.applyEyeMaterial(this.eyeLeftMaterials, this.eyeLeftTex, leftIris, style.eyes.emissiveGlow);
    }

    if (this.eyeRightMaterials.length > 0 && eyeRightKey !== this.lastEyeRightKey) {
      this.lastEyeRightKey = eyeRightKey;
      const rightCanvas = this.ensureCanvas('eyeRight', EYE_SIZE);
      const ctx = rightCanvas?.getContext('2d');
      if (rightCanvas && ctx) {
        drawEyeTexture(
          ctx,
          EYE_RIGHT_UV_CENTER.u,
          EYE_RIGHT_UV_CENTER.v,
          rightIris,
          style.eyes.pupilType,
          scleraHex,
          style.eyes.emissiveGlow,
        );
        this.eyeRightTex = this.ensureTexture('eyeRight', rightCanvas);
        this.eyeRightTex.needsUpdate = true;
      }
    }
    if (this.eyeRightMaterials.length > 0 && this.eyeRightTex) {
      this.applyEyeMaterial(this.eyeRightMaterials, this.eyeRightTex, rightIris, style.eyes.emissiveGlow);
    }

    // 4. 3-Color Hair Shader (modular CC-03 hair/beard meshes)
    this.applyHairOnly(style, safeHairHex);
  }

  /** Force re-apply after external baseline restore (e.g. Look/MToon toggle). */
  invalidateDirtyKeys(): void {
    this.lastSkinKey = '';
    this.lastLipsKey = '';
    this.lastEyeLeftKey = '';
    this.lastEyeRightKey = '';
    this.lastHairKey = '';
  }

  private applyEyeMaterial(
    mats: THREE.Material[],
    tex: THREE.CanvasTexture,
    irisHex: string,
    glow: number,
  ): void {
    for (const mat of mats) {
      const m = mat as MutableMat;
      const defineChanged = setMatTextures(m, {
        map: tex,
        shadeMultiplyTexture: tex,
        emissiveMap: glow > 0.01 ? tex : null,
      });
      m.color?.set('#ffffff');
      if (m.shadeColorFactor) m.shadeColorFactor.set('#d9e0ea');
      if ('roughness' in m) m.roughness = 0.18;
      if (glow > 0.01) {
        m.emissive?.set(irisHex);
        m.emissiveIntensity = glow * 1.4;
      } else {
        m.emissive?.set('#000000');
        m.emissiveIntensity = 0;
      }
      if (defineChanged) mat.needsUpdate = true;
    }
  }

  private ensureCanvas(
    slot:
      | 'skinAlbedo'
      | 'skinEmissive'
      | 'faceAlbedo'
      | 'faceEmissive'
      | 'eyeLeft'
      | 'eyeRight'
      | 'hair',
    size: number,
  ): HTMLCanvasElement | null {
    const key = `${slot}Canvas` as const;
    if (!this[key]) this[key] = createOffscreenCanvas(size);
    return this[key];
  }

  private ensureTexture(
    slot: 'skinAlbedo' | 'skinEmissive' | 'eyeLeft' | 'eyeRight' | 'hair',
    canvas: HTMLCanvasElement,
  ): THREE.CanvasTexture {
    const key = `${slot}Tex` as const;
    if (!this[key]) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this[key] = tex;
    }
    return this[key];
  }

  unbind(): void {
    for (const b of this.baselineMap.values()) {
      restoreBaseline(b);
    }
    this.baselineMap.clear();
    this.skinMaterials = [];
    this.lipMaterials = [];
    this.eyeLeftMaterials = [];
    this.eyeRightMaterials = [];
    this.hairMaterials = [];
    this.facialHairMaterials = [];
    this.uvLut = null;
    this.uvFeather = null;
    this.coveredTexels = null;
    this.skinEmissiveImageData = null;
    this.lastStyleInput = null;
    this.invalidateDirtyKeys();
    this.disposeTextures();
  }

  private disposeTextures(): void {
    for (const key of [
      'skinAlbedoTex',
      'skinEmissiveTex',
      'eyeLeftTex',
      'eyeRightTex',
      'hairTex',
    ] as const) {
      this[key]?.dispose();
      this[key] = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.unbind();
    this.skinAlbedoCanvas = null;
    this.skinEmissiveCanvas = null;
    this.faceAlbedoCanvas = null;
    this.faceEmissiveCanvas = null;
    this.eyeLeftCanvas = null;
    this.eyeRightCanvas = null;
    this.hairCanvas = null;
  }
}
