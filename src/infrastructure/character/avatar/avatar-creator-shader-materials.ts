/**
 * avatar-creator-shader-materials — Material baseline capture/restore, physical upgrade & color helpers for CC-02/CC-04.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-materials.ts
 */

import * as THREE from 'three';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export interface MaterialBaseline {
  material: THREE.Material;
  originalMap: THREE.Texture | null;
  originalEmissiveMap: THREE.Texture | null;
  originalShadeMultiplyTexture: THREE.Texture | null;
  originalNormalMap: THREE.Texture | null;
  originalNormalScale: THREE.Vector2 | null;
  originalRoughnessMap: THREE.Texture | null;
  originalMetalnessMap: THREE.Texture | null;
  originalAoMap: THREE.Texture | null;
  originalAoMapIntensity: number;
  originalEnvMapIntensity: number;
  originalSheen: number;
  originalSheenRoughness: number;
  originalSheenColor: THREE.Color | null;
  originalClearcoat: number;
  originalClearcoatRoughness: number;
  originalIor: number;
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
  normalMap?: THREE.Texture | null;
  normalScale?: THREE.Vector2;
  roughnessMap?: THREE.Texture | null;
  metalnessMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  aoMapIntensity?: number;
  envMapIntensity?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: THREE.Color;
  clearcoat?: number;
  clearcoatRoughness?: number;
  ior?: number;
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

export function isMtoonMaterialLike(material: THREE.Material): boolean {
  const rec = material as THREE.Material & {
    isMToonMaterial?: boolean;
    shadeColorFactor?: unknown;
    shadingToonyFactor?: unknown;
  };
  return (
    rec.isMToonMaterial === true ||
    material.type === 'MToonMaterial' ||
    ('shadeColorFactor' in rec && 'shadingToonyFactor' in rec)
  );
}

/**
 * Upgrade a non-MToon `MeshStandardMaterial` to `MeshPhysicalMaterial` so skin sheen,
 * wet cornea clearcoat, and calibrated IBL reflections work in real time.
 * Caller owns the returned material and MUST dispose it + restore the original in `unbind()`.
 */
export function upgradeStandardToPhysicalMaterial(
  mat: THREE.Material,
): THREE.MeshPhysicalMaterial | null {
  if (isMtoonMaterialLike(mat)) return null;
  if (mat instanceof THREE.MeshPhysicalMaterial) return null;
  if (!(mat instanceof THREE.MeshStandardMaterial)) return null;

  const physical = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color.clone(),
    map: mat.map,
    normalMap: mat.normalMap,
    normalMapType: mat.normalMapType,
    normalScale: mat.normalScale.clone(),
    roughnessMap: mat.roughnessMap,
    metalnessMap: mat.metalnessMap,
    alphaMap: mat.alphaMap,
    aoMap: mat.aoMap,
    aoMapIntensity: mat.aoMapIntensity,
    emissive: mat.emissive.clone(),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity,
    roughness: mat.roughness,
    metalness: mat.metalness,
    opacity: mat.opacity,
    envMapIntensity: mat.envMapIntensity,
    side: mat.side,
    alphaTest: mat.alphaTest,
    transparent: mat.transparent,
    depthWrite: mat.depthWrite,
    vertexColors: mat.vertexColors,
    toneMapped: mat.toneMapped,
    flatShading: mat.flatShading,
    fog: mat.fog,
    visible: mat.visible,
    userData: { ...mat.userData },
  });
  return physical;
}

export function captureBaseline(material: THREE.Material): MaterialBaseline {
  const m = material as MutableMat;
  return {
    material,
    originalMap: m.map ?? null,
    originalEmissiveMap: m.emissiveMap ?? null,
    originalShadeMultiplyTexture: m.shadeMultiplyTexture ?? null,
    originalNormalMap: m.normalMap ?? null,
    originalNormalScale: m.normalScale ? m.normalScale.clone() : null,
    originalRoughnessMap: m.roughnessMap ?? null,
    originalMetalnessMap: m.metalnessMap ?? null,
    originalAoMap: m.aoMap ?? null,
    originalAoMapIntensity: typeof m.aoMapIntensity === 'number' ? m.aoMapIntensity : 1,
    originalEnvMapIntensity: typeof m.envMapIntensity === 'number' ? m.envMapIntensity : 1,
    originalSheen: typeof m.sheen === 'number' ? m.sheen : 0,
    originalSheenRoughness: typeof m.sheenRoughness === 'number' ? m.sheenRoughness : 0.5,
    originalSheenColor: m.sheenColor ? m.sheenColor.clone() : null,
    originalClearcoat: typeof m.clearcoat === 'number' ? m.clearcoat : 0,
    originalClearcoatRoughness:
      typeof m.clearcoatRoughness === 'number' ? m.clearcoatRoughness : 0,
    originalIor: typeof m.ior === 'number' ? m.ior : 1.5,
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
  if ('normalMap' in m) {
    if (Boolean(m.normalMap) !== Boolean(b.originalNormalMap)) defineChanged = true;
    m.normalMap = b.originalNormalMap;
  }
  if (m.normalScale && b.originalNormalScale) {
    m.normalScale.copy(b.originalNormalScale);
  }
  if ('roughnessMap' in m) {
    if (Boolean(m.roughnessMap) !== Boolean(b.originalRoughnessMap)) defineChanged = true;
    m.roughnessMap = b.originalRoughnessMap;
  }
  if ('metalnessMap' in m) {
    if (Boolean(m.metalnessMap) !== Boolean(b.originalMetalnessMap)) defineChanged = true;
    m.metalnessMap = b.originalMetalnessMap;
  }
  if ('aoMap' in m) {
    if (Boolean(m.aoMap) !== Boolean(b.originalAoMap)) defineChanged = true;
    m.aoMap = b.originalAoMap;
  }
  if ('aoMapIntensity' in m) m.aoMapIntensity = b.originalAoMapIntensity;
  if ('envMapIntensity' in m) m.envMapIntensity = b.originalEnvMapIntensity;
  if ('sheen' in m) m.sheen = b.originalSheen;
  if ('sheenRoughness' in m) m.sheenRoughness = b.originalSheenRoughness;
  if (m.sheenColor && b.originalSheenColor) m.sheenColor.copy(b.originalSheenColor);
  if ('clearcoat' in m) m.clearcoat = b.originalClearcoat;
  if ('clearcoatRoughness' in m) m.clearcoatRoughness = b.originalClearcoatRoughness;
  if ('ior' in m) m.ior = b.originalIor;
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
const EXACT_BEARD_MAT_RE = /^beard(\.\d+)?$/i;
const EXACT_EYEBROW_MAT_RE = /^eyebrow(\.\d+)?$/i;
const HAIR_ACCESSORY_EXCL_RE = /(?:accent|led|ring|cable|band|cuff)/i;

export function isBeardMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_BEARD_MAT_RE.test(trimmed)) return true;
  return trimmed.toLowerCase().includes('beard') && !HAIR_ACCESSORY_EXCL_RE.test(trimmed);
}

export function isEyebrowMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_EYEBROW_MAT_RE.test(trimmed)) return true;
  return trimmed.toLowerCase().includes('eyebrow') && !HAIR_ACCESSORY_EXCL_RE.test(trimmed);
}

export function isHairMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_HAIR_MAT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return (lower.includes('hair') || lower.includes('beard')) && !HAIR_ACCESSORY_EXCL_RE.test(lower);
}

export function isFacialHairMaterialName(name: string): boolean {
  return isBeardMaterialName(name) || isEyebrowMaterialName(name);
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
    normalMap?: THREE.Texture | null;
    roughnessMap?: THREE.Texture | null;
    metalnessMap?: THREE.Texture | null;
    aoMap?: THREE.Texture | null;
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
  if ('normalMap' in next && 'normalMap' in m) {
    if (Boolean(m.normalMap) !== Boolean(next.normalMap)) defineChanged = true;
    m.normalMap = next.normalMap ?? null;
  }
  if ('roughnessMap' in next && 'roughnessMap' in m) {
    if (Boolean(m.roughnessMap) !== Boolean(next.roughnessMap)) defineChanged = true;
    m.roughnessMap = next.roughnessMap ?? null;
  }
  if ('metalnessMap' in next && 'metalnessMap' in m) {
    if (Boolean(m.metalnessMap) !== Boolean(next.metalnessMap)) defineChanged = true;
    m.metalnessMap = next.metalnessMap ?? null;
  }
  if ('aoMap' in next && 'aoMap' in m) {
    if (Boolean(m.aoMap) !== Boolean(next.aoMap)) defineChanged = true;
    m.aoMap = next.aoMap ?? null;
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

export function rgbCss(rgb: readonly [number, number, number], alpha = 1): string {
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
    Math.round(b * 0.73),
  ];
  const target = mixRgb(coolTarget, warmTarget, w);
  return mixRgb(skinRgb, target, 0.42);
}

/** Derive natural translucent fingernail/toenail tint harmonious with any skin tone. */
export function computeNaturalNailRgb(skinRgb: [number, number, number]): [number, number, number] {
  const [r, g, b] = skinRgb;
  const warmth = r - (g + b) * 0.5;
  const w = smoothstep01((warmth - 6) / 22);
  const warmPlate = mixRgb(skinRgb, [238, 214, 202], 0.34);
  const coolPlate = mixRgb(skinRgb, [215, 220, 228], 0.24);
  return mixRgb(coolPlate, warmPlate, w);
}
