/**
 * avatar-creator-shader-pbr-maps — Procedural PBR fallback maps (zone roughness, AO,
 * micro-pore/wrinkle normal, lip micro-crease normal) & hair gradient for CC-04.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts
 */

import * as THREE from 'three';
import {
  computeNaturalLipRgb,
  computeNaturalNailRgb,
  hexToRgb,
  mixRgb,
  rgbCss,
  sanitizeColorHex,
  setMatTextures,
  smoothstep01,
  type MaterialBaseline,
  type MutableMat,
} from './avatar-creator-shader-materials';
import type { AvatarSkinLayerV1 } from '../../../domains/character/avatar';
import { attachSkinSubsurfaceShader, updateSkinSssUniforms } from './avatar-creator-shader-sss';

export const PBR_SKIN_SIZE = 1024;
export const PBR_FACE_SIZE = 768;
export const LIP_NORMAL_SIZE = 256;
export const HAIR_GRAD_SIZE = 256;

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2D(x0, y0);
  const b = hash2D(x1, y0);
  const c = hash2D(x0, y1);
  const d = hash2D(x1, y1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/** Generate procedural zone-based skin roughness map (`G` channel) when no baked 2K ORM exists. */
export function drawSkinRoughnessMap(
  ctx: CanvasRenderingContext2D,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
): void {
  const img = ctx.createImageData(PBR_SKIN_SIZE, PBR_SKIN_SIZE);
  const d = img.data;
  for (let i = 0; i < PBR_SKIN_SIZE * PBR_SKIN_SIZE; i += 1) {
    const px = i % PBR_SKIN_SIZE;
    const py = Math.floor(i / PBR_SKIN_SIZE);
    const grain = (hash2D(px * 0.5, py * 0.5) - 0.5) * 0.04;
    const v = Math.max(0, Math.min(255, Math.round((0.66 + grain) * 255)));
    const p = i * 4;
    d[p] = v;
    d[p + 1] = v;
    d[p + 2] = v;
    d[p + 3] = 255;
  }

  if (uvLut && uvFeather && coveredTexels) {
    for (let k = 0; k < coveredTexels.length; k += 1) {
      const i = coveredTexels[k];
      const fIdx = uvLut[i];
      if (fIdx < 0) continue;
      const fx = (fIdx % PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const fy = Math.floor(fIdx / PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const feather = uvFeather[i] / 255;

      // Calibrated cheek roughness (0.58) vs T-zone forehead/nose (0.45) vs eyelids/lips (0.35-0.36).
      let r = 0.58;
      const dxMid = Math.abs(fx - 0.5);
      const fhMask = smoothstep01(1 - dxMid / 0.24) * smoothstep01(1 - Math.abs(fy - 0.29) / 0.14);
      const noseMask = smoothstep01(1 - dxMid / 0.075) * smoothstep01(1 - Math.abs(fy - 0.50) / 0.14);
      const tZone = Math.max(fhMask * 0.78, noseMask * 0.92);
      r = r * (1 - tZone) + 0.45 * tZone;

      for (const side of [-1, 1]) {
        const edx = (fx - (0.5 + side * 0.132)) / 0.075;
        const edy = (fy - 0.432) / 0.045;
        const eyeMask = smoothstep01(1 - Math.sqrt(edx * edx + edy * edy));
        r = r * (1 - eyeMask) + 0.36 * eyeMask;
      }

      const ldx = (fx - 0.5) / 0.12;
      const ldy = (fy - 0.67) / 0.045;
      const lipMask = smoothstep01(1 - Math.sqrt(ldx * ldx + ldy * ldy));
      r = r * (1 - lipMask) + 0.35 * lipMask;

      const p = i * 4;
      const finalV = Math.max(0, Math.min(255, Math.round(((d[p] / 255) * (1 - feather) + r * feather) * 255)));
      d[p] = finalV;
      d[p + 1] = finalV;
      d[p + 2] = finalV;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Generate procedural facial cavity AO map when no baked 2K Cycles AO exists. */
export function drawSkinAoMap(
  ctx: CanvasRenderingContext2D,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
): void {
  const img = ctx.createImageData(PBR_SKIN_SIZE, PBR_SKIN_SIZE);
  const d = img.data;
  d.fill(255);

  if (uvLut && uvFeather && coveredTexels) {
    for (let k = 0; k < coveredTexels.length; k += 1) {
      const i = coveredTexels[k];
      const fIdx = uvLut[i];
      if (fIdx < 0) continue;
      const fx = (fIdx % PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const fy = Math.floor(fIdx / PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const feather = uvFeather[i] / 255;
      let occ = 1.0;

      for (const side of [-1, 1]) {
        const edx = (fx - (0.5 + side * 0.135)) / 0.10;
        const edy = (fy - 0.435) / 0.068;
        occ *= 1 - smoothstep01(1 - Math.sqrt(edx * edx + edy * edy)) * 0.34;
      }
      const ndx = (fx - 0.5) / 0.075;
      const ndy = (fy - 0.575) / 0.038;
      occ *= 1 - smoothstep01(1 - Math.sqrt(ndx * ndx + ndy * ndy)) * 0.38;
      for (const side of [-1, 1]) {
        const mdx = (fx - (0.5 + side * 0.108)) / 0.04;
        const mdy = (fy - 0.67) / 0.035;
        occ *= 1 - smoothstep01(1 - Math.sqrt(mdx * mdx + mdy * mdy)) * 0.25;
      }
      occ *= 1 - smoothstep01((fy - 0.72) / 0.22) * 0.24;

      const v = Math.max(85, Math.min(255, Math.round((1 - feather + occ * feather) * 255)));
      const p = i * 4;
      d[p] = v;
      d[p + 1] = v;
      d[p + 2] = v;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Draw micro-pore + age-wrinkle normal map, preserving baked 2K normal via Whiteout blend. */
export function drawSkinNormalMap(
  ctx: CanvasRenderingContext2D,
  size: number,
  bakedImage: CanvasImageSource | null,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
  wrinkleIntensity: number,
): void {
  const img = (() => {
    if (bakedImage) {
      ctx.drawImage(bakedImage, 0, 0, size, size);
      return ctx.getImageData(0, 0, size, size);
    }
    const fresh = ctx.createImageData(size, size);
    const d = fresh.data;
    for (let y = 0; y < size; y += 1) {
      const sy = y / size;
      for (let x = 0; x < size; x += 1) {
        const sx = x / size;
        const hC = smoothNoise2D(sx * 256, sy * 256, 256) * 0.45 + smoothNoise2D(sx * 512, sy * 512, 512) * 0.35 + hash2D(x, y) * 0.20;
        const hR = smoothNoise2D((sx + 1 / size) * 256, sy * 256, 256) * 0.45 + smoothNoise2D((sx + 1 / size) * 512, sy * 512, 512) * 0.35 + hash2D((x + 1) % size, y) * 0.20;
        const hD = smoothNoise2D(sx * 256, (sy + 1 / size) * 256, 256) * 0.45 + smoothNoise2D(sx * 512, (sy + 1 / size) * 512, 512) * 0.35 + hash2D(x, (y + 1) % size) * 0.20;
        const nx = Math.max(-0.28, Math.min(0.28, (hC - hR) * 0.42));
        const ny = Math.max(-0.28, Math.min(0.28, (hC - hD) * 0.42));
        const nz = Math.sqrt(Math.max(0.25, 1 - nx * nx - ny * ny));
        const p = (y * size + x) * 4;
        d[p] = Math.round((nx * 0.5 + 0.5) * 255);
        d[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        d[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        d[p + 3] = 255;
      }
    }
    return fresh;
  })();

  if (wrinkleIntensity > 0.02 && uvLut && uvFeather && coveredTexels) {
    const d = img.data;
    const scale = size / PBR_SKIN_SIZE;
    const wAmp = Math.min(1, wrinkleIntensity) * 0.42;

    for (let k = 0; k < coveredTexels.length; k += 1) {
      const lutIdx = coveredTexels[k];
      const fIdx = uvLut[lutIdx];
      if (fIdx < 0) continue;
      const fx = (fIdx % PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const fy = Math.floor(fIdx / PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const feather = uvFeather[lutIdx] / 255;
      if (feather < 0.05) continue;

      let wx = 0;
      let wy = 0;
      if (fy > 0.20 && fy < 0.35 && Math.abs(fx - 0.5) < 0.24) {
        wy += Math.sin((fy - 0.22) * 185) * smoothstep01(1 - Math.abs(fx - 0.5) / 0.24) * wAmp;
      }
      if (fy > 0.33 && fy < 0.41 && Math.abs(fx - 0.5) < 0.045) {
        wx += Math.sin((fx - 0.5) * 280) * wAmp * 0.85;
      }
      for (const side of [-1, 1]) {
        const nFx = 0.5 + side * (0.065 + (fy - 0.54) * 0.52);
        if (fy > 0.53 && fy < 0.72) {
          const dist = Math.abs(fx - nFx);
          if (dist < 0.024) wx += Math.sign(fx - nFx) * Math.sin((dist / 0.024) * Math.PI) * wAmp * 1.1;
        }
        const cdx = (fx - (0.5 + side * 0.24)) / 0.065;
        const cdy = (fy - 0.44) / 0.055;
        const cDist = Math.sqrt(cdx * cdx + cdy * cdy);
        if (cDist < 1.0) wy += Math.sin(cdy * 14.0) * (1 - cDist) * wAmp * 0.75;
      }
      if (Math.abs(wx) < 0.002 && Math.abs(wy) < 0.002) continue;

      const sx0 = Math.floor((lutIdx % PBR_SKIN_SIZE) * scale);
      const sy0 = Math.floor(Math.floor(lutIdx / PBR_SKIN_SIZE) * scale);
      const p = (sy0 * size + sx0) * 4;
      const bx = (d[p] / 255) * 2 - 1;
      const by = (d[p + 1] / 255) * 2 - 1;
      const bz = Math.max(0.2, (d[p + 2] / 255) * 2 - 1);
      const ox = bx + wx * feather;
      const oy = by + wy * feather;
      const invLen = 1 / Math.sqrt(ox * ox + oy * oy + bz * bz);
      d[p] = Math.max(0, Math.min(255, Math.round((ox * invLen * 0.5 + 0.5) * 255)));
      d[p + 1] = Math.max(0, Math.min(255, Math.round((oy * invLen * 0.5 + 0.5) * 255)));
      d[p + 2] = Math.max(0, Math.min(255, Math.round((bz * invLen * 0.5 + 0.5) * 255)));
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Subtle vertical micro-crease tangent-space normal map for natural lips. */
export function drawLipNormalMap(ctx: CanvasRenderingContext2D): void {
  const s = LIP_NORMAL_SIZE;
  const img = ctx.createImageData(s, s);
  const d = img.data;
  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const wave = Math.sin((x / s) * Math.PI * 52 + smoothNoise2D(x * 0.08, y * 0.08, 32) * 2.2);
      const micro = (hash2D(x * 0.7, y * 0.7) - 0.5) * 0.25;
      const nx = Math.max(-0.5, Math.min(0.5, wave * 0.22 + micro * 0.2));
      const ny = Math.max(-0.35, Math.min(0.35, micro * 0.14));
      const nz = Math.sqrt(Math.max(0.2, 1 - nx * nx - ny * ny));
      const p = (y * s + x) * 4;
      d[p] = Math.round((nx * 0.5 + 0.5) * 255);
      d[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function drawHairGradient(
  ctx: CanvasRenderingContext2D,
  baseHex: string,
  highlightHex: string,
  highlightStrength: number,
  graying: number,
): void {
  const base = hexToRgb(baseHex);
  const hi = hexToRgb(highlightHex);
  const silver: [number, number, number] = [208, 212, 218];
  const rootColor = mixRgb(base, [18, 16, 16], 0.25);
  const effectiveBase = mixRgb(base, silver, graying * 0.78);
  const effectiveRoot = mixRgb(rootColor, silver, graying * 0.6);
  const effectiveHi = mixRgb(mixRgb(effectiveBase, hi, highlightStrength), silver, graying * 0.45);

  const grad = ctx.createLinearGradient(0, 0, 0, HAIR_GRAD_SIZE);
  grad.addColorStop(0, rgbCss(effectiveRoot));
  grad.addColorStop(0.55, rgbCss(effectiveBase));
  grad.addColorStop(1, rgbCss(effectiveHi));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, HAIR_GRAD_SIZE, HAIR_GRAD_SIZE);

  for (let x = 0; x < HAIR_GRAD_SIZE; x += 6) {
    const wave = (Math.sin(x * 0.31) + 1) * 0.5;
    const isSilver = graying > 0.05 && (x * 7) % 100 < graying * 65;
    const strand = isSilver
      ? mixRgb(effectiveBase, silver, 0.72)
      : mixRgb(effectiveBase, hi, wave * highlightStrength * 0.85);
    ctx.fillStyle = rgbCss(strand, 0.45);
    ctx.fillRect(x, 0, 3, HAIR_GRAD_SIZE);
  }
}

export function applySkinPbrToMaterials(args: {
  skinMaterials: THREE.Material[];
  baselineMap: Map<THREE.Material, MaterialBaseline>;
  skinAlbedoTex: THREE.CanvasTexture;
  skinEmissiveTex: THREE.CanvasTexture | null;
  hasEmissive: boolean;
  activeNormal: THREE.Texture | null;
  fallbackRoughTex: THREE.Texture | null;
  fallbackAoTex: THREE.Texture | null;
  safeSkinHex: string;
  baseRgb: [number, number, number];
  metallic: number;
  isPbrMode: boolean;
  muscleIntensity?: number;
}): void {
  const shadeTint = new THREE.Color(args.safeSkinHex).multiplyScalar(0.80);
  const sheenRgb = mixRgb(args.baseRgb, [255, 232, 212], 0.45);
  const sheenColor = new THREE.Color().setRGB(
    sheenRgb[0] / 255,
    sheenRgb[1] / 255,
    sheenRgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  const metallic = Math.max(0, Math.min(1, args.metallic));

  for (const mat of args.skinMaterials) {
    const baseline = args.baselineMap.get(mat);
    const m = mat as MutableMat;
    const aoTex = baseline?.originalAoMap ?? args.fallbackAoTex;
    const roughTex = baseline?.originalRoughnessMap ?? args.fallbackRoughTex;
    const metalTex = metallic > 0.01 ? null : (baseline?.originalMetalnessMap ?? null);

    const defineChanged = setMatTextures(m, {
      map: args.skinAlbedoTex,
      shadeMultiplyTexture: args.skinAlbedoTex,
      emissiveMap: args.hasEmissive ? args.skinEmissiveTex : null,
      normalMap: args.activeNormal,
      roughnessMap: roughTex,
      metalnessMap: metalTex,
      aoMap: aoTex,
    });
    if (m.color) m.color.set('#ffffff');
    if (m.shadeColorFactor) m.shadeColorFactor.copy(shadeTint);
    if ('metalness' in m) m.metalness = metallic;
    if ('roughness' in m) {
      // Keep minimum effective cheek/eye roughness above mirror-plastic floor when metallic rises.
      m.roughness = roughTex
        ? Math.max(0.55, 1.0 - metallic * 0.45)
        : Math.max(0.24, 0.68 - metallic * 0.44);
    }
    if (m.normalScale && args.activeNormal) {
      const mAmp = Math.max(0, Math.min(1, args.muscleIntensity ?? 0));
      const nStrength = baseline?.originalNormalMap
        ? (args.isPbrMode ? 0.65 + mAmp * 0.25 : 0.18 + mAmp * 0.42)
        : (args.isPbrMode ? 0.24 + mAmp * 0.28 : 0.18 + mAmp * 0.26);
      m.normalScale.set(nStrength, nStrength);
    }
    if ('aoMapIntensity' in m && aoTex) {
      m.aoMapIntensity = baseline?.originalAoMap ? 0.72 : 0.62;
    }
    if ('sheen' in m) {
      m.sheen = Math.max(0, (args.isPbrMode ? 0.34 : 0.22) * (1 - metallic));
    }
    if ('sheenRoughness' in m) m.sheenRoughness = 0.68;
    if (m.sheenColor) m.sheenColor.copy(sheenColor);
    if ('envMapIntensity' in m) m.envMapIntensity = args.isPbrMode ? 0.94 : 0.82;
    attachSkinSubsurfaceShader(mat);
    updateSkinSssUniforms(mat, args.baseRgb, metallic, args.isPbrMode);

    if (args.hasEmissive && args.skinEmissiveTex) {
      m.emissive?.set('#ffffff');
      m.emissiveIntensity = 1.15;
    } else {
      m.emissive?.set('#000000');
      m.emissiveIntensity = 0;
    }
    if (defineChanged) mat.needsUpdate = true;
  }
}

export function applyLipPbrToMaterials(
  lipMaterials: THREE.Material[],
  baseRgb: [number, number, number],
  lipLayers: readonly AvatarSkinLayerV1[],
  lipNormalTex: THREE.Texture | null,
  isPbrMode: boolean,
  lipAlbedoTex: THREE.Texture | null = null,
): void {
  const naturalRgb = computeNaturalLipRgb(baseRgb);
  const naturalColor = new THREE.Color().setRGB(
    naturalRgb[0] / 255,
    naturalRgb[1] / 255,
    naturalRgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  const activeLipLayers = lipLayers.filter((layer) => layer.enabled);
  const usePatternTex = Boolean(
    lipAlbedoTex &&
      activeLipLayers.some(
        (l) => (l.patternId && l.patternId !== 'solid') || Boolean(l.customDataUrl),
      ),
  );
  for (const mat of lipMaterials) {
    const m = mat as MutableMat;
    if (!m.color) continue;
    const defineChanged = setMatTextures(m, {
      normalMap: lipNormalTex,
      map: usePatternTex ? lipAlbedoTex : null,
      shadeMultiplyTexture: usePatternTex ? lipAlbedoTex : null,
    });
    if (m.normalScale) m.normalScale.set(0.32, 0.32);
    if (activeLipLayers.length > 0) {
      const composite = naturalColor.clone();
      let maxOpacity = 0;
      let maxMetallic = 0;
      for (const layer of activeLipLayers) {
        const op = Math.max(0, Math.min(1, layer.opacity));
        composite.lerp(new THREE.Color(sanitizeColorHex(layer.color, '#8F2D45')), op);
        if (op > maxOpacity) maxOpacity = op;
        const met = typeof layer.metallic === 'number' && Number.isFinite(layer.metallic) ? Math.max(0, Math.min(1, layer.metallic)) : 0;
        if (met > maxMetallic) maxMetallic = met;
      }
      if (usePatternTex) {
        m.color.set('#ffffff');
        if (m.shadeColorFactor) m.shadeColorFactor.set('#d8d2d5');
      } else {
        m.color.copy(composite);
        if (m.shadeColorFactor) m.shadeColorFactor.copy(composite).multiplyScalar(0.78);
      }
      if ('metalness' in m) m.metalness = maxMetallic * 0.85;
      if ('roughness' in m) m.roughness = Math.max(0.18, 0.34 - maxOpacity * 0.10 - maxMetallic * 0.10);
      if ('clearcoat' in m) m.clearcoat = Math.min(1, 0.18 + maxOpacity * 0.35 + maxMetallic * 0.25);
      if ('clearcoatRoughness' in m) m.clearcoatRoughness = Math.max(0.10, 0.28 - maxOpacity * 0.10);
    } else {
      m.color.copy(naturalColor);
      if (m.shadeColorFactor) m.shadeColorFactor.copy(naturalColor).multiplyScalar(0.84);
      if ('metalness' in m) m.metalness = 0;
      if ('roughness' in m) m.roughness = isPbrMode ? 0.36 : 0.44;
      if ('clearcoat' in m) m.clearcoat = isPbrMode ? 0.14 : 0.05;
      if ('clearcoatRoughness' in m) m.clearcoatRoughness = 0.34;
    }
    if ('envMapIntensity' in m) m.envMapIntensity = activeLipLayers.length > 0 ? 1.05 : 0.72;
    if (defineChanged) mat.needsUpdate = true;
  }
}

export function applyEyePbrToMaterials(
  mats: THREE.Material[],
  tex: THREE.CanvasTexture,
  irisHex: string,
  glow: number,
  isPbrMode: boolean,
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
    if ('roughness' in m) m.roughness = 0.06;
    if ('metalness' in m) m.metalness = 0.0;
    if ('ior' in m) m.ior = 1.45;
    if ('clearcoat' in m) m.clearcoat = 1.0;
    if ('clearcoatRoughness' in m) m.clearcoatRoughness = 0.04;
    if ('envMapIntensity' in m) m.envMapIntensity = isPbrMode ? 1.45 : 1.32;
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

export function isCanvasImageSource(value: unknown): value is CanvasImageSource {
  if (!value || typeof value !== 'object') return false;
  return (
    (typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement) ||
    (typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement) ||
    (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) ||
    (typeof OffscreenCanvas !== 'undefined' && value instanceof OffscreenCanvas)
  );
}

export function applyNailPbrToMaterials(
  nailMaterials: THREE.Material[],
  baseRgb: [number, number, number],
): void {
  const nailRgb = computeNaturalNailRgb(baseRgb);
  const nailColor = new THREE.Color().setRGB(
    nailRgb[0] / 255,
    nailRgb[1] / 255,
    nailRgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  for (const mat of nailMaterials) {
    const m = mat as MutableMat;
    m.color?.copy(nailColor);
    if ('roughness' in m) m.roughness = 0.26;
    if ('clearcoat' in m) m.clearcoat = 0.45;
    if ('clearcoatRoughness' in m) m.clearcoatRoughness = 0.14;
    if ('envMapIntensity' in m) m.envMapIntensity = 1.0;
  }
}
