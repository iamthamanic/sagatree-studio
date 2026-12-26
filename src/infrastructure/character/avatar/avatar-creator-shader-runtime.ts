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
import {
  EYE_SCLERA_HEX,
  type AvatarCreatorStyleV1,
  type AvatarSkinLayerV1,
} from '../../../domains/character/avatar';

const SKIN_SIZE = 1024;
const FACE_SIZE = 768;
const EYE_SIZE = 256;
const HAIR_SIZE = 256;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

// Blender UV centers measured on `sagatree-master-*-v1.blend` (flipY = false -> vGl = 1 - vBlender).
const EYE_LEFT_UV_CENTER = { u: 0.5126, v: 1 - 0.5405 };
const EYE_RIGHT_UV_CENTER = { u: 0.4874, v: 1 - 0.5405 };

interface MaterialBaseline {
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

type MutableMat = THREE.Material & {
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

function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function captureBaseline(material: THREE.Material): MaterialBaseline {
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

function restoreBaseline(b: MaterialBaseline): void {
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

function isHairMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_HAIR_MAT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return lower.includes('hair') && !HAIR_ACCESSORY_EXCL_RE.test(lower);
}

function isFacialHairMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_FACIAL_HAIR_MAT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return lower.includes('eyebrow') && !HAIR_ACCESSORY_EXCL_RE.test(lower);
}

function applyAlphaCutoutFlags(m: MutableMat, baseline: MaterialBaseline | undefined): boolean {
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

function setMatTextures(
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

function createOffscreenCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function sanitizeColorHex(hex: string | undefined, fallback: string): string {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const safe = sanitizeColorHex(hex, '#FFFFFF');
  const n = parseInt(safe.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(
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

function rgbCss(rgb: [number, number, number], alpha = 1): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha))})`;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Derive a natural, skin-close lip color from the active skin base (no bright lipstick on
 * human males, dwarves, orcs, or neutral avatars). Smoothly blends warmth across [8..28]
 * so skin color scrubbing never pops; fantasy green/blue/violet tones stay cohesive.
 */
function computeNaturalLipRgb(skinRgb: [number, number, number]): [number, number, number] {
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

/**
 * Paint ultra-subtle soft-real facial volume (Palworld x Overwatch style) derived from `baseRgb`
 * so the face avoids flat untextured clay while staying tint-safe for all fantasy & dark skin tones.
 */
function drawSoftRealFaceShading(
  ctx: CanvasRenderingContext2D,
  baseRgb: [number, number, number],
): void {
  const shadow: [number, number, number] = [
    Math.round(baseRgb[0] * 0.66),
    Math.round(baseRgb[1] * 0.64),
    Math.round(baseRgb[2] * 0.66),
  ];
  const warm = mixRgb(baseRgb, [215, 118, 102], 0.24);
  const highlight = mixRgb(baseRgb, [255, 248, 238], 0.30);

  ctx.save();
  // Subtle forehead highlight & brow/temple grounding
  const fhGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.28,
    FACE_SIZE * 0.02,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.30,
    FACE_SIZE * 0.20,
  );
  fhGrad.addColorStop(0, rgbCss(highlight, 0.09));
  fhGrad.addColorStop(1, rgbCss(highlight, 0));
  ctx.fillStyle = fhGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Soft eye-socket & brow depth
  for (const side of [-1, 1]) {
    const sx = FACE_SIZE * (0.5 + side * 0.135);
    const sy = FACE_SIZE * 0.43;
    const g = ctx.createRadialGradient(sx, sy, FACE_SIZE * 0.015, sx, sy, FACE_SIZE * 0.095);
    g.addColorStop(0, rgbCss(shadow, 0.10));
    g.addColorStop(1, rgbCss(shadow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }

  // Subtle nose-bridge side shadows & center highlight
  for (const side of [-1, 1]) {
    const nx = FACE_SIZE * (0.5 + side * 0.038);
    const g = ctx.createRadialGradient(
      nx,
      FACE_SIZE * 0.50,
      FACE_SIZE * 0.005,
      nx,
      FACE_SIZE * 0.50,
      FACE_SIZE * 0.075,
    );
    g.addColorStop(0, rgbCss(shadow, 0.09));
    g.addColorStop(1, rgbCss(shadow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }
  const nbGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.51,
    FACE_SIZE * 0.003,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.52,
    FACE_SIZE * 0.055,
  );
  nbGrad.addColorStop(0, rgbCss(highlight, 0.08));
  nbGrad.addColorStop(1, rgbCss(highlight, 0));
  ctx.fillStyle = nbGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Soft cheek warmth (smoothstepped off on cool fantasy skins)
  const cheekAlpha = 0.10 * smoothstep01((baseRgb[0] - (baseRgb[1] + baseRgb[2]) * 0.5 - 8) / 20);
  if (cheekAlpha > 0.002) {
    for (const side of [-1, 1]) {
      const cx = FACE_SIZE * (0.5 + side * 0.165);
      const cy = FACE_SIZE * 0.555;
      const g = ctx.createRadialGradient(cx, cy, FACE_SIZE * 0.01, cx, cy, FACE_SIZE * 0.115);
      g.addColorStop(0, rgbCss(warm, cheekAlpha));
      g.addColorStop(1, rgbCss(warm, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
    }
  }

  // Gentle jawline & under-chin grounding shadow (covers to bottom edge 1.0)
  const chinGrad = ctx.createLinearGradient(0, FACE_SIZE * 0.68, 0, FACE_SIZE);
  chinGrad.addColorStop(0, rgbCss(shadow, 0));
  chinGrad.addColorStop(1, rgbCss(shadow, 0.14));
  ctx.fillStyle = chinGrad;
  ctx.fillRect(0, FACE_SIZE * 0.68, FACE_SIZE, FACE_SIZE * 0.32);
  ctx.restore();
}

/**
 * Rasterize front-facing head triangles across all `Skin` meshes into a 1024×1024 UV -> Face-Space LUT.
 * Transforms vertices and normals into world space so `headBoneY`/`maxHeadY` match regardless of
 * `centerModel`, `VRMUtils.rotateVRM0`, or node scaling. Skips out-of-bounds indices and UV-seam triangles.
 */
function buildFaceUvLut(
  skinMeshes: readonly THREE.Mesh[],
  headBoneWorldPos: THREE.Vector3,
  maxHeadY: number,
): { lut: Int32Array; feather: Uint8Array; coveredTexels: Int32Array; hasCoverage: boolean } {
  const lut = new Int32Array(SKIN_SIZE * SKIN_SIZE).fill(-1);
  const feather = new Uint8Array(SKIN_SIZE * SKIN_SIZE);
  const headBoneY = headBoneWorldPos.y;
  const faceHeight = Math.max(0.14, maxHeadY - headBoneY + 0.045);
  const yMin = headBoneY - 0.068;
  const yMax = yMin + faceHeight * 1.15;
  const halfWidth = Math.max(0.065, faceHeight * 0.44);
  const maxUvSpan = SKIN_SIZE * 0.45;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const skinMesh of skinMeshes) {
    skinMesh.updateWorldMatrix(true, false);
    const mw = skinMesh.matrixWorld;
    normalMatrix.getNormalMatrix(mw);

    const geom = skinMesh.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    if (!pos || !uv) continue;

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const maxAttrCount = Math.min(pos.count, uv.count, norm ? norm.count : pos.count);

    for (let t = 0; t < triCount; t += 1) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= maxAttrCount || i1 >= maxAttrCount || i2 >= maxAttrCount) {
        continue;
      }

      v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);

      const cz = (v0.z + v1.z + v2.z) / 3 - headBoneWorldPos.z;
      if (cz < 0.025) continue;

      const cy = (v0.y + v1.y + v2.y) / 3;
      if (cy < yMin || cy > yMax) continue;

      const cx = (v0.x + v1.x + v2.x) / 3 - headBoneWorldPos.x;
      if (Math.abs(cx) > halfWidth * 1.15) continue;

      if (norm) {
        n0.fromBufferAttribute(norm, i0).applyMatrix3(normalMatrix);
        n1.fromBufferAttribute(norm, i1).applyMatrix3(normalMatrix);
        n2.fromBufferAttribute(norm, i2).applyMatrix3(normalMatrix);
        const nz = (n0.z + n1.z + n2.z) / 3;
        if (nz < 0.08) continue;
      }

      const u0 = uv.getX(i0) * (SKIN_SIZE - 1);
      const tv0 = uv.getY(i0) * (SKIN_SIZE - 1);
      const u1 = uv.getX(i1) * (SKIN_SIZE - 1);
      const tv1 = uv.getY(i1) * (SKIN_SIZE - 1);
      const u2 = uv.getX(i2) * (SKIN_SIZE - 1);
      const tv2 = uv.getY(i2) * (SKIN_SIZE - 1);

      const minUf = Math.min(u0, u1, u2);
      const maxUf = Math.max(u0, u1, u2);
      const minVf = Math.min(tv0, tv1, tv2);
      const maxVf = Math.max(tv0, tv1, tv2);
      // Skip seam-wrapping triangles so they don't rasterize across the entire 1024×1024 atlas.
      if (maxUf - minUf > maxUvSpan || maxVf - minVf > maxUvSpan) continue;

      const minU = Math.max(0, Math.floor(minUf));
      const maxU = Math.min(SKIN_SIZE - 1, Math.ceil(maxUf));
      const minV = Math.max(0, Math.floor(minVf));
      const maxV = Math.min(SKIN_SIZE - 1, Math.ceil(maxVf));

      const denom = (tv1 - tv2) * (u0 - u2) + (u2 - u1) * (tv0 - tv2);
      if (Math.abs(denom) < 1e-6) continue;
      const inv = 1 / denom;

      for (let py = minV; py <= maxV; py += 1) {
        for (let px = minU; px <= maxU; px += 1) {
          const w0 = ((tv1 - tv2) * (px - u2) + (u2 - u1) * (py - tv2)) * inv;
          const w1 = ((tv2 - tv0) * (px - u2) + (u0 - u2) * (py - tv2)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

          const wx = w0 * v0.x + w1 * v1.x + w2 * v2.x - headBoneWorldPos.x;
          const wy = w0 * v0.y + w1 * v1.y + w2 * v2.y;
          const wz = w0 * v0.z + w1 * v1.z + w2 * v2.z - headBoneWorldPos.z;

          const fx = 0.5 + wx / (halfWidth * 2);
          const fy = 1 - (wy - yMin) / (yMax - yMin);
          if (fx < 0 || fx > 1 || fy < 0 || fy > 1) continue;

          const distX = Math.abs(fx - 0.5) * 2;
          const edgeX = distX > 0.72 ? Math.max(0, 1 - (distX - 0.72) / 0.28) : 1;
          const edgeTop = fy < 0.08 ? fy / 0.08 : 1;
          const edgeBot = fy > 0.92 ? (1 - fy) / 0.08 : 1;
          const edgeDepth = wz < 0.055 ? Math.max(0, (wz - 0.025) / 0.03) : 1;
          const f = Math.round(255 * Math.min(edgeX, edgeTop, edgeBot, edgeDepth));
          if (f <= 2) continue;

          const fi = Math.min(FACE_SIZE - 1, Math.max(0, Math.round(fx * (FACE_SIZE - 1))));
          const fj = Math.min(FACE_SIZE - 1, Math.max(0, Math.round(fy * (FACE_SIZE - 1))));
          const idx = py * SKIN_SIZE + px;
          if (f >= feather[idx]) {
            lut[idx] = fj * FACE_SIZE + fi;
            feather[idx] = f;
          }
        }
      }
    }
  }

  const coveredList: number[] = [];
  for (let i = 0; i < lut.length; i += 1) {
    if (lut[i] >= 0) coveredList.push(i);
  }
  const coveredTexels = new Int32Array(coveredList);
  return { lut, feather, coveredTexels, hasCoverage: coveredTexels.length > 50 };
}

function drawWrinkles(
  ctx: CanvasRenderingContext2D,
  intensity: number,
  baseRgb: [number, number, number],
): void {
  if (!Number.isFinite(intensity) || intensity <= 0.01) return;
  const clamped = Math.min(1, Math.max(0, intensity));
  const dark = mixRgb(baseRgb, [20, 14, 12], 0.55);
  ctx.save();
  ctx.strokeStyle = rgbCss(dark, Math.min(0.65, clamped * 0.58));
  ctx.lineCap = 'round';

  ctx.lineWidth = 2.4;
  for (let i = 0; i < 3; i += 1) {
    const y = FACE_SIZE * (0.24 + i * 0.045);
    ctx.beginPath();
    ctx.moveTo(FACE_SIZE * 0.3, y);
    ctx.quadraticCurveTo(FACE_SIZE * 0.5, y - 5, FACE_SIZE * 0.7, y);
    ctx.stroke();
  }

  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    const ex = FACE_SIZE * (0.5 + side * 0.22);
    const ey = FACE_SIZE * 0.43;
    for (const dy of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(ex, ey + dy * 0.3);
      ctx.lineTo(ex + side * 22, ey + dy);
      ctx.stroke();
    }
  }

  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(FACE_SIZE * (0.5 + side * 0.07), FACE_SIZE * 0.56);
    ctx.quadraticCurveTo(
      FACE_SIZE * (0.5 + side * 0.145),
      FACE_SIZE * 0.64,
      FACE_SIZE * (0.5 + side * 0.125),
      FACE_SIZE * 0.74,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawSkinLayerOnFace(
  ctx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  layer: AvatarSkinLayerV1,
): boolean {
  if (!layer.enabled || layer.opacity <= 0.01) return false;
  if (layer.kind === 'makeup_lips') return false;

  const rgb = hexToRgb(layer.color);
  const cx = FACE_SIZE * (0.5 + layer.offsetX * 0.32);
  const cy = FACE_SIZE * (0.46 + layer.offsetY * 0.32);
  const rot = (layer.rotationDeg * Math.PI) / 180;
  const isEmissiveKind = layer.kind === 'rune_tattoo' || layer.kind === 'cyberware_seams';
  let wroteEmissive = false;

  const applyTransform = (c: CanvasRenderingContext2D) => {
    c.translate(cx, cy);
    c.rotate(rot);
    c.scale(layer.scale, layer.scale);
  };

  ctx.save();
  applyTransform(ctx);
  ctx.globalAlpha = layer.opacity;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isEmissiveKind) {
    emissiveCtx.save();
    applyTransform(emissiveCtx);
    emissiveCtx.globalAlpha = layer.opacity;
    emissiveCtx.lineCap = 'round';
    emissiveCtx.lineJoin = 'round';
  }

  switch (layer.kind) {
    case 'scar': {
      ctx.strokeStyle = rgbCss(rgb, 1);
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-26, -86);
      ctx.lineTo(-10, -34);
      ctx.lineTo(-18, 6);
      ctx.lineTo(14, 72);
      ctx.lineTo(24, 118);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(248, 224, 214, 0.55)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-23, -86);
      ctx.lineTo(-7, -34);
      ctx.lineTo(-15, 6);
      ctx.lineTo(17, 72);
      ctx.lineTo(27, 118);
      ctx.stroke();
      break;
    }
    case 'rune_tattoo': {
      const drawRune = (c: CanvasRenderingContext2D, stroke: string, width: number) => {
        c.strokeStyle = stroke;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(0, -54);
        c.lineTo(22, -16);
        c.lineTo(0, 28);
        c.lineTo(-22, -16);
        c.closePath();
        c.moveTo(0, -76);
        c.lineTo(0, 52);
        c.moveTo(-58, 10);
        c.lineTo(-34, -8);
        c.lineTo(-42, 22);
        c.moveTo(58, 10);
        c.lineTo(34, -8);
        c.lineTo(42, 22);
        c.stroke();
      };
      drawRune(ctx, rgbCss(rgb, 1), 6);
      drawRune(emissiveCtx, rgbCss(rgb, 0.9), 5);
      wroteEmissive = true;
      break;
    }
    case 'warpaint': {
      ctx.fillStyle = rgbCss(rgb, 1);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 28, -4);
        ctx.lineTo(side * 124, -22);
        ctx.lineTo(side * 116, 12);
        ctx.lineTo(side * 24, 24);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(side * 36, 32);
        ctx.lineTo(side * 102, 26);
        ctx.lineTo(side * 96, 46);
        ctx.lineTo(side * 32, 50);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillRect(-16, -68, 32, 48);
      break;
    }
    case 'freckles': {
      ctx.fillStyle = rgbCss(rgb, 1);
      for (let i = 0; i < 42; i += 1) {
        const a = Math.sin(i * 12.9898) * 43758.5453;
        const b = Math.sin(i * 78.233) * 43758.5453;
        const fx = ((a - Math.floor(a)) * 2 - 1) * 110;
        const fy = ((b - Math.floor(b)) * 2 - 1) * 28 + 18;
        const r = 2 + (i % 3) * 1.4;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'makeup_eyeshadow': {
      for (const side of [-1, 1]) {
        const ex = side * 66;
        const ey = -18;
        const grad = ctx.createRadialGradient(ex, ey, 6, ex, ey, 46);
        grad.addColorStop(0, rgbCss(rgb, 0.92));
        grad.addColorStop(0.65, rgbCss(rgb, 0.45));
        grad.addColorStop(1, rgbCss(rgb, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(ex, ey - 4, 48, 28, side * -0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'cyberware_seams': {
      const darkSeam = 'rgba(12, 18, 26, 0.92)';
      const drawSeams = (c: CanvasRenderingContext2D, mainColor: string, accentColor: string, w: number) => {
        c.strokeStyle = mainColor;
        c.lineWidth = w;
        for (const side of [-1, 1]) {
          c.beginPath();
          c.moveTo(side * 122, -74);
          c.lineTo(side * 86, -12);
          c.lineTo(side * 98, 54);
          c.lineTo(side * 62, 118);
          c.lineTo(side * 18, 128);
          c.stroke();

          c.beginPath();
          c.moveTo(side * 86, -12);
          c.lineTo(side * 38, 12);
          c.lineTo(side * 16, 4);
          c.stroke();

          c.fillStyle = accentColor;
          c.beginPath();
          c.arc(side * 86, -12, 6, 0, Math.PI * 2);
          c.arc(side * 16, 4, 4.5, 0, Math.PI * 2);
          c.fill();
        }
        c.beginPath();
        c.moveTo(-42, -96);
        c.lineTo(42, -96);
        c.stroke();
        c.fillStyle = accentColor;
        c.beginPath();
        c.arc(0, -96, 5.5, 0, Math.PI * 2);
        c.fill();
      };
      drawSeams(ctx, darkSeam, rgbCss(rgb, 1), 6);
      ctx.strokeStyle = rgbCss(rgb, 0.72);
      ctx.lineWidth = 2.2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 86, -12);
        ctx.lineTo(side * 38, 12);
        ctx.lineTo(side * 16, 4);
        ctx.stroke();
      }
      drawSeams(emissiveCtx, rgbCss(rgb, 0.45), rgbCss(rgb, 1), 3);
      wroteEmissive = true;
      break;
    }
    default:
      break;
  }

  ctx.restore();
  if (isEmissiveKind) {
    emissiveCtx.restore();
  }
  return wroteEmissive;
}

function drawEyeTexture(
  ctx: CanvasRenderingContext2D,
  centerU: number,
  centerV: number,
  irisHex: string,
  pupilType: AvatarCreatorStyleV1['eyes']['pupilType'],
  scleraHex: string,
  emissiveGlow: number,
): void {
  const cx = centerU * EYE_SIZE;
  const cy = centerV * EYE_SIZE;
  const irisR = EYE_SIZE * 0.14;
  const irisRgb = hexToRgb(irisHex);

  ctx.fillStyle = scleraHex;
  ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

  const sGrad = ctx.createRadialGradient(cx, cy, irisR * 0.9, cx, cy, irisR * 2.4);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.0)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = sGrad;
  ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

  const blindMix = pupilType === 'blind' ? 0.65 : 0;
  const outerIris = mixRgb(irisRgb, [18, 22, 28], 0.55);
  const innerIris = mixRgb(mixRgb(irisRgb, [235, 240, 245], blindMix), [255, 255, 255], 0.25 + emissiveGlow * 0.25);

  const iGrad = ctx.createRadialGradient(cx, cy, irisR * 0.2, cx, cy, irisR);
  iGrad.addColorStop(0, rgbCss(innerIris, 1));
  iGrad.addColorStop(0.75, rgbCss(mixRgb(irisRgb, [230, 236, 242], blindMix), 1));
  iGrad.addColorStop(0.95, rgbCss(outerIris, 1));
  iGrad.addColorStop(1, rgbCss(outerIris, 1));

  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = iGrad;
  ctx.fill();

  ctx.save();
  ctx.strokeStyle = rgbCss(innerIris, 0.32);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * irisR * 0.36, cy + Math.sin(a) * irisR * 0.36);
    ctx.lineTo(cx + Math.cos(a) * irisR * 0.88, cy + Math.sin(a) * irisR * 0.88);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  if (pupilType === 'cat') {
    ctx.fillStyle = '#07090D';
    ctx.beginPath();
    ctx.ellipse(cx, cy, irisR * 0.17, irisR * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pupilType === 'demon') {
    ctx.strokeStyle = '#FF4D4D';
    ctx.lineWidth = 2.6;
    ctx.fillStyle = '#050507';
    ctx.beginPath();
    ctx.moveTo(cx, cy - irisR * 0.78);
    ctx.quadraticCurveTo(cx + irisR * 0.32, cy, cx, cy + irisR * 0.78);
    ctx.quadraticCurveTo(cx - irisR * 0.32, cy, cx, cy - irisR * 0.78);
    ctx.fill();
    ctx.stroke();
  } else if (pupilType === 'cyber') {
    ctx.strokeStyle = rgbCss(mixRgb(irisRgb, [255, 255, 255], 0.55), 0.95);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - irisR * 0.85, cy);
    ctx.lineTo(cx - irisR * 0.32, cy);
    ctx.moveTo(cx + irisR * 0.32, cy);
    ctx.lineTo(cx + irisR * 0.85, cy);
    ctx.moveTo(cx, cy - irisR * 0.85);
    ctx.lineTo(cx, cy - irisR * 0.32);
    ctx.moveTo(cx, cy + irisR * 0.32);
    ctx.lineTo(cx, cy + irisR * 0.85);
    ctx.stroke();
    ctx.fillStyle = '#070D14';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (pupilType === 'blind') {
    ctx.fillStyle = 'rgba(232, 238, 244, 0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.45, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#090C11';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  if (pupilType !== 'blind') {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(cx - irisR * 0.36, cy - irisR * 0.32, irisR * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(cx + irisR * 0.3, cy + irisR * 0.34, irisR * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHairGradient(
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

  const grad = ctx.createLinearGradient(0, 0, 0, HAIR_SIZE);
  grad.addColorStop(0, rgbCss(effectiveRoot));
  grad.addColorStop(0.55, rgbCss(effectiveBase));
  grad.addColorStop(1, rgbCss(effectiveHi));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, HAIR_SIZE, HAIR_SIZE);

  for (let x = 0; x < HAIR_SIZE; x += 6) {
    const wave = (Math.sin(x * 0.31) + 1) * 0.5;
    const isSilver = graying > 0.05 && (x * 7) % 100 < graying * 65;
    const strand = isSilver
      ? mixRgb(effectiveBase, silver, 0.72)
      : mixRgb(effectiveBase, hi, wave * highlightStrength * 0.85);
    ctx.fillStyle = rgbCss(strand, 0.45);
    ctx.fillRect(x, 0, 3, HAIR_SIZE);
  }
}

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

    // 3. Eye Studio (Left + Right independent for heterochromia!)
    const scleraHex = EYE_SCLERA_HEX[style.eyes.scleraColor];
    const leftIris = sanitizeColorHex(style.eyes.leftIrisColor, '#3B9AD9');
    const rightIris = style.eyes.heterochromia
      ? sanitizeColorHex(style.eyes.rightIrisColor, leftIris)
      : leftIris;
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
