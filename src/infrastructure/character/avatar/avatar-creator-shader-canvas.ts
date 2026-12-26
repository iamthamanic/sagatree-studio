/**
 * avatar-creator-shader-canvas — Canvas2D face/eye/hair drawing & UV-to-Face-Space LUT for CC-02.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts
 */

import * as THREE from 'three';
import type { AvatarCreatorStyleV1, AvatarSkinLayerV1 } from '../../../domains/character/avatar';
import { hexToRgb, mixRgb, rgbCss, smoothstep01 } from './avatar-creator-shader-materials';

export const SKIN_SIZE = 1024;
export const FACE_SIZE = 768;
export const EYE_SIZE = 256;
export const HAIR_SIZE = 256;

// Blender UV centers measured on `sagatree-master-*-v1.blend` (flipY = false -> vGl = 1 - vBlender).
export const EYE_LEFT_UV_CENTER = { u: 0.5126, v: 1 - 0.5405 };
export const EYE_RIGHT_UV_CENTER = { u: 0.4874, v: 1 - 0.5405 };

/**
 * Paint ultra-subtle soft-real facial volume (Palworld x Overwatch style) derived from `baseRgb`
 * so the face avoids flat untextured clay while staying tint-safe for all fantasy & dark skin tones.
 */
export function drawSoftRealFaceShading(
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
export function buildFaceUvLut(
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

export function drawWrinkles(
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

export function drawSkinLayerOnFace(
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

export function drawEyeTexture(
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
