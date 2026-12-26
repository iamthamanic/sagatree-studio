/**
 * avatar-creator-shader-materials — Material baseline capture/restore and color helpers for CC-02.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-materials.ts
 */

import * as THREE from 'three';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export interface MaterialBaseline {
  material: THREE.Material;
  originalMap: THREE.Texture | null;
  originalEmissiveMap: THREE.Texture | null;
  originalShadeMultiplyTexture: THREE.Texture | null;
  originalShadeColorFactor: THREE.Color | null;
  originalColor: THREE.Color | null;
  originalEmissive: THREE.Color | null;
  originalEmissiveIntensity: number;
  originalMetalness: number;
  originalRoughness: number;
  originalAlphaTest: number;
  originalTransparent: boolean;
  originalDepthWrite: boolean;
  originalSide: THREE.Side;
}

export type MutableMat = THREE.Material & {
  map?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  shadeMultiplyTexture?: THREE.Texture | null;
  shadeColorFactor?: THREE.Color;
  color?: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
  alphaTest: number;
  transparent: boolean;
  depthWrite: boolean;
  side: THREE.Side;
};

export function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

export function captureBaseline(material: THREE.Material): MaterialBaseline {
  const m = material as MutableMat;
  return {
    material,
    originalMap: m.map ?? null,
    originalEmissiveMap: m.emissiveMap ?? null,
    originalShadeMultiplyTexture: m.shadeMultiplyTexture ?? null,
    originalShadeColorFactor: m.shadeColorFactor ? m.shadeColorFactor.clone() : null,
    originalColor: m.color ? m.color.clone() : null,
    originalEmissive: m.emissive ? m.emissive.clone() : null,
    originalEmissiveIntensity: typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 0,
    originalMetalness: typeof m.metalness === 'number' ? m.metalness : 0,
    originalRoughness: typeof m.roughness === 'number' ? m.roughness : 0.72,
    originalAlphaTest: typeof m.alphaTest === 'number' ? m.alphaTest : 0,
    originalTransparent: Boolean(m.transparent),
    originalDepthWrite: typeof m.depthWrite === 'boolean' ? m.depthWrite : true,
    originalSide: m.side,
  };
}

export function restoreBaseline(b: MaterialBaseline): void {
  const m = b.material as MutableMat;
  let defineChanged = false;
  if ('map' in m) {
    if (Boolean(m.map) !== Boolean(b.originalMap)) defineChanged = true;
    m.map = b.originalMap;
  }
  if ('emissiveMap' in m) {
    if (Boolean(m.emissiveMap) !== Boolean(b.originalEmissiveMap)) defineChanged = true;
    m.emissiveMap = b.originalEmissiveMap;
  }
  if ('shadeMultiplyTexture' in m) {
    if (Boolean(m.shadeMultiplyTexture) !== Boolean(b.originalShadeMultiplyTexture)) {
      defineChanged = true;
    }
    m.shadeMultiplyTexture = b.originalShadeMultiplyTexture;
  }
  if (m.shadeColorFactor && b.originalShadeColorFactor) {
    m.shadeColorFactor.copy(b.originalShadeColorFactor);
  }
  if (m.color && b.originalColor) m.color.copy(b.originalColor);
  if (m.emissive && b.originalEmissive) m.emissive.copy(b.originalEmissive);
  if ('emissiveIntensity' in m) m.emissiveIntensity = b.originalEmissiveIntensity;
  if ('metalness' in m) m.metalness = b.originalMetalness;
  if ('roughness' in m) m.roughness = b.originalRoughness;
  if (m.alphaTest !== b.originalAlphaTest) {
    m.alphaTest = b.originalAlphaTest;
    defineChanged = true;
  }
  if (m.transparent !== b.originalTransparent) {
    m.transparent = b.originalTransparent;
    defineChanged = true;
  }
  m.depthWrite = b.originalDepthWrite;
  if (m.side !== b.originalSide) {
    m.side = b.originalSide;
    defineChanged = true;
  }
  if (defineChanged) {
    b.material.needsUpdate = true;
  }
}

const EXACT_HAIR_MAT_RE = /^hair(\.\d+)?$/i;
const EXACT_FACIAL_HAIR_MAT_RE = /^(eyebrow|beard)(\.\d+)?$/i;
const HAIR_ACCESSORY_EXCL_RE = /(?:accent|led|ring|cable|band)/i;

export function isHairMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_HAIR_MAT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return lower.includes('hair') && !HAIR_ACCESSORY_EXCL_RE.test(lower);
}

export function isFacialHairMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_FACIAL_HAIR_MAT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return lower.includes('eyebrow') && !HAIR_ACCESSORY_EXCL_RE.test(lower);
}

export function applyAlphaCutoutFlags(
  m: MutableMat,
  baseline: MaterialBaseline | undefined,
): boolean {
  const hasAlpha = Boolean(
    baseline && (baseline.originalAlphaTest > 0 || baseline.originalTransparent),
  );
  if (!hasAlpha) return false;
  let defineChanged = false;
  if (m.alphaTest !== 0.42) {
    m.alphaTest = 0.42;
    defineChanged = true;
  }
  if (m.transparent) {
    m.transparent = false;
    defineChanged = true;
  }
  m.depthWrite = true;
  if (m.side !== THREE.DoubleSide) {
    m.side = THREE.DoubleSide;
    defineChanged = true;
  }
  return defineChanged;
}

export function setMatTextures(
  m: MutableMat,
  next: {
    map?: THREE.Texture | null;
    emissiveMap?: THREE.Texture | null;
    shadeMultiplyTexture?: THREE.Texture | null;
  },
): boolean {
  let defineChanged = false;
  if ('map' in next && 'map' in m) {
    if (Boolean(m.map) !== Boolean(next.map)) defineChanged = true;
    m.map = next.map ?? null;
  }
  if ('emissiveMap' in next && 'emissiveMap' in m) {
    if (Boolean(m.emissiveMap) !== Boolean(next.emissiveMap)) defineChanged = true;
    m.emissiveMap = next.emissiveMap ?? null;
  }
  if ('shadeMultiplyTexture' in next && 'shadeMultiplyTexture' in m) {
    if (Boolean(m.shadeMultiplyTexture) !== Boolean(next.shadeMultiplyTexture)) {
      defineChanged = true;
    }
    m.shadeMultiplyTexture = next.shadeMultiplyTexture ?? null;
  }
  return defineChanged;
}

export function createOffscreenCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

export function sanitizeColorHex(hex: string | undefined, fallback: string): string {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function hexToRgb(hex: string): [number, number, number] {
  const safe = sanitizeColorHex(hex, '#FFFFFF');
  const n = parseInt(safe.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

export function rgbCss(rgb: [number, number, number], alpha = 1): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Derive a natural, skin-close lip color from the active skin base (no bright lipstick on
 * human males, dwarves, orcs, or neutral avatars). Smoothly blends warmth across [8..28]
 * so skin color scrubbing never pops; fantasy green/blue/violet tones stay cohesive.
 */
export function computeNaturalLipRgb(skinRgb: [number, number, number]): [number, number, number] {
  const [r, g, b] = skinRgb;
  const warmth = r - (g + b) * 0.5;
  const w = smoothstep01((warmth - 8) / 20);
  const coolTarget: [number, number, number] = [
    Math.round(r * 0.78),
    Math.round(g * 0.78),
    Math.round(b * 0.78),
  ];
  const warmTarget: [number, number, number] = [
    Math.round(r * 0.90),
    Math.round(g * 0.72),
    Math.round(b * 0.70),
  ];
  const target = mixRgb(coolTarget, warmTarget, w);
  return mixRgb(skinRgb, target, 0.72);
}
