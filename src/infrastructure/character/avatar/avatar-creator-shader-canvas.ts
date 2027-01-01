/**
 * avatar-creator-shader-canvas — Canvas2D face/eye/hair drawing & UV-to-Face-Space LUT for CC-02.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts
 */

import * as THREE from 'three';
import type { AvatarCreatorStyleV1, AvatarSkinLayerV1 } from '../../../domains/character/avatar';
import { hexToRgb, mixRgb, rgbCss, smoothstep01 } from './avatar-creator-shader-materials';
import { drawCustomDecalOnFace, drawCyberwareSeamPattern, drawEyeshadowOnFace } from './avatar-creator-shader-decals';

export const SKIN_SIZE = 1024;
export const FACE_SIZE = 768;
export const EYE_SIZE = 512;
export const HAIR_SIZE = 256;

// Blender UV centers measured on `sagatree-master-*-v1.blend` (flipY = false -> vGl = 1 - vBlender).
export const EYE_LEFT_UV_CENTER = { u: 0.5126, v: 1 - 0.5405 };
export const EYE_RIGHT_UV_CENTER = { u: 0.4874, v: 1 - 0.5405 };

/**
 * Luminance-adaptive 3-zone subsurface facial tinting & soft-real anatomical volume
 * (warmer forehead, vascular rose/burgundy cheeks/nose/ears, cooler jaw/eye-sockets).
 * Scales cleanly across very light, medium, very dark, and fantasy skin tones.
 */
export function drawSoftRealFaceShading(
  ctx: CanvasRenderingContext2D,
  baseRgb: [number, number, number],
): void {
  const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
  const lumFactor = smoothstep01((lum - 0.06) / 0.58);
  const warmth = baseRgb[0] - (baseRgb[1] + baseRgb[2]) * 0.5;
  const warmGate = smoothstep01((warmth - 6) / 22);

  // Upper zone: subtle warm golden-ochre forehead lift (attenuated on very dark skin to prevent orange cast).
  const foreheadWarm = mixRgb(baseRgb, [242, 206, 152], 0.24 + 0.14 * lumFactor);
  // Mid zone: vascular blush (deep burgundy-rose on dark skins, soft peach-rose on light skins).
  const vascularTarget = mixRgb([138, 42, 46], [218, 108, 96], smoothstep01((lum - 0.14) / 0.54));
  const midWarm = mixRgb(baseRgb, vascularTarget, 0.34);
  // Lower zone: cooler desaturated jaw/under-chin/eye-socket shadow (scaled by lum so dark skin never lifts lighter).
  const coolTarget: [number, number, number] = [
    Math.round(54 * Math.max(0.18, lumFactor)),
    Math.round(62 * Math.max(0.18, lumFactor)),
    Math.round(78 * Math.max(0.18, lumFactor)),
  ];
  const coolShadow = mixRgb(
    [Math.round(baseRgb[0] * 0.62), Math.round(baseRgb[1] * 0.60), Math.round(baseRgb[2] * 0.64)],
    coolTarget,
    0.26 * Math.max(0.2, lumFactor),
  );
  const highlight = mixRgb(baseRgb, [255, 248, 238], 0.22 + 0.12 * lumFactor);

  ctx.save();

  // Zone 1 — Forehead golden warmth & gentle crown lift (wide, soft, zero blotches)
  const fhWarmAlpha = 0.08 + 0.08 * lumFactor * (0.4 + 0.6 * warmGate);
  const fhGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.25,
    FACE_SIZE * 0.05,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.30,
    FACE_SIZE * 0.30,
  );
  fhGrad.addColorStop(0, rgbCss(foreheadWarm, fhWarmAlpha));
  fhGrad.addColorStop(0.7, rgbCss(highlight, 0.035 + 0.035 * lumFactor));
  fhGrad.addColorStop(1, rgbCss(foreheadWarm, 0));
  ctx.fillStyle = fhGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Soft eye-socket orbital depth + subtle dark upper lash-line/lid-crease contrast (CC-07C)
  for (const side of [-1, 1]) {
    const sx = FACE_SIZE * (0.5 + side * 0.132);
    const sy = FACE_SIZE * 0.432;
    const g = ctx.createRadialGradient(sx, sy, FACE_SIZE * 0.015, sx, sy, FACE_SIZE * 0.115);
    g.addColorStop(0, rgbCss(coolShadow, 0.14));
    g.addColorStop(0.6, rgbCss(coolShadow, 0.05));
    g.addColorStop(1, rgbCss(coolShadow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

    const lashColor = mixRgb(baseRgb, [14, 10, 12], 0.86);
    ctx.save();
    // Soft hand-painted stylized upper lash-line with subtle outer tapered wing
    ctx.strokeStyle = rgbCss(lashColor, 0.54);
    ctx.lineWidth = 5.4 * (FACE_SIZE / 768);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx - side * FACE_SIZE * 0.046, FACE_SIZE * 0.429);
    ctx.quadraticCurveTo(sx, FACE_SIZE * 0.406, sx + side * FACE_SIZE * 0.056, FACE_SIZE * 0.420);
    ctx.stroke();

    // Subtle delicate lower outer-corner lash shadow for adult Overwatch/Palworld eye framing
    ctx.strokeStyle = rgbCss(coolShadow, 0.24);
    ctx.lineWidth = 2.1 * (FACE_SIZE / 768);
    ctx.beginPath();
    ctx.moveTo(sx + side * FACE_SIZE * 0.012, FACE_SIZE * 0.453);
    ctx.quadraticCurveTo(sx + side * FACE_SIZE * 0.036, FACE_SIZE * 0.449, sx + side * FACE_SIZE * 0.053, FACE_SIZE * 0.436);
    ctx.stroke();

    // Refined upper eyelid fold crease
    ctx.strokeStyle = rgbCss(coolShadow, 0.30);
    ctx.lineWidth = 2.4 * (FACE_SIZE / 768);
    ctx.beginPath();
    ctx.moveTo(sx - side * FACE_SIZE * 0.040, FACE_SIZE * 0.400);
    ctx.quadraticCurveTo(sx, FACE_SIZE * 0.382, sx + side * FACE_SIZE * 0.050, FACE_SIZE * 0.398);
    ctx.stroke();

    // Brow-bone subtle highlight ridge right beneath eyebrow arc
    ctx.strokeStyle = rgbCss(highlight, 0.14 * Math.max(0.25, lumFactor));
    ctx.lineWidth = 4.0 * (FACE_SIZE / 768);
    ctx.beginPath();
    ctx.moveTo(sx - side * FACE_SIZE * 0.028, FACE_SIZE * 0.376);
    ctx.quadraticCurveTo(sx + side * FACE_SIZE * 0.010, FACE_SIZE * 0.368, sx + side * FACE_SIZE * 0.048, FACE_SIZE * 0.378);
    ctx.stroke();
    ctx.restore();
  }

  // Nose-bridge side contours, nostril wing occlusion & tip vascular blush
  for (const side of [-1, 1]) {
    const nx = FACE_SIZE * (0.5 + side * 0.04);
    const g = ctx.createRadialGradient(nx, FACE_SIZE * 0.50, FACE_SIZE * 0.004, nx, FACE_SIZE * 0.50, FACE_SIZE * 0.072);
    g.addColorStop(0, rgbCss(coolShadow, 0.13));
    g.addColorStop(1, rgbCss(coolShadow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }
  const nbGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.50,
    FACE_SIZE * 0.003,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.51,
    FACE_SIZE * 0.052,
  );
  nbGrad.addColorStop(0, rgbCss(highlight, 0.11));
  nbGrad.addColorStop(1, rgbCss(highlight, 0));
  ctx.fillStyle = nbGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Zone 2 — Mid-face vascular cheeks, nose tip & alae (scaled down smoothly for cool fantasy skins)
  const vascularAlpha = (0.18 + 0.09 * lumFactor) * (0.25 + 0.75 * warmGate);
  const noseTipGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.562,
    FACE_SIZE * 0.004,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.562,
    FACE_SIZE * 0.068,
  );
  noseTipGrad.addColorStop(0, rgbCss(midWarm, vascularAlpha * 1.15));
  noseTipGrad.addColorStop(1, rgbCss(midWarm, 0));
  ctx.fillStyle = noseTipGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  for (const side of [-1, 1]) {
    const cx = FACE_SIZE * (0.5 + side * 0.175);
    const cy = FACE_SIZE * 0.555;
    const g = ctx.createRadialGradient(cx, cy, FACE_SIZE * 0.01, cx, cy, FACE_SIZE * 0.13);
    g.addColorStop(0, rgbCss(midWarm, vascularAlpha));
    g.addColorStop(1, rgbCss(midWarm, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }

  // Subtle philtrum dimple & under-nose ambient shadow
  const phGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.615,
    FACE_SIZE * 0.002,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.615,
    FACE_SIZE * 0.042,
  );
  phGrad.addColorStop(0, rgbCss(coolShadow, 0.16));
  phGrad.addColorStop(1, rgbCss(coolShadow, 0));
  ctx.fillStyle = phGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Hand-painted soft stylized lip-border ambient gradient & lower-lip bounce shadow (no hard painted edge)
  const lipHaloGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.684,
    FACE_SIZE * 0.008,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.684,
    FACE_SIZE * 0.078,
  );
  lipHaloGrad.addColorStop(0, rgbCss(midWarm, (0.14 + 0.06 * lumFactor) * (0.3 + 0.7 * warmGate)));
  lipHaloGrad.addColorStop(0.65, rgbCss(midWarm, 0.04 * (0.3 + 0.7 * warmGate)));
  lipHaloGrad.addColorStop(1, rgbCss(midWarm, 0));
  ctx.fillStyle = lipHaloGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  const underLipGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.728,
    FACE_SIZE * 0.004,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.728,
    FACE_SIZE * 0.056,
  );
  underLipGrad.addColorStop(0, rgbCss(coolShadow, 0.20));
  underLipGrad.addColorStop(1, rgbCss(coolShadow, 0));
  ctx.fillStyle = underLipGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Zone 3 — Cooler jawline & under-chin grounding shadow
  const chinGrad = ctx.createLinearGradient(0, FACE_SIZE * 0.66, 0, FACE_SIZE);
  chinGrad.addColorStop(0, rgbCss(coolShadow, 0));
  chinGrad.addColorStop(0.65, rgbCss(coolShadow, 0.11));
  chinGrad.addColorStop(1, rgbCss(coolShadow, 0.22));
  ctx.fillStyle = chinGrad;
  ctx.fillRect(0, FACE_SIZE * 0.66, FACE_SIZE, FACE_SIZE * 0.34);

  // Subtle cheekbone highlights
  for (const side of [-1, 1]) {
    const hx = FACE_SIZE * (0.5 + side * 0.18);
    const hy = FACE_SIZE * 0.505;
    const hg = ctx.createRadialGradient(hx, hy, FACE_SIZE * 0.006, hx, hy, FACE_SIZE * 0.085);
    hg.addColorStop(0, rgbCss(highlight, 0.08 + 0.05 * lumFactor));
    hg.addColorStop(1, rgbCss(highlight, 0));
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }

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
  customImage?: HTMLImageElement | null,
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

  if (
    customImage &&
    customImage.complete &&
    customImage.naturalWidth > 0 &&
    (layer.kind === 'rune_tattoo' || layer.kind === 'warpaint' || layer.kind === 'scar')
  ) {
    wroteEmissive = drawCustomDecalOnFace(ctx, emissiveCtx, customImage, layer.kind === 'rune_tattoo');
    ctx.restore();
    if (isEmissiveKind) emissiveCtx.restore();
    return wroteEmissive;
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
      drawEyeshadowOnFace(ctx, rgb);
      break;
    }
    case 'cyberware_seams': {
      drawCyberwareSeamPattern(ctx, emissiveCtx, layer.patternId, rgb);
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
  eyeProfile?: { readonly irisRadiusRatio: number; readonly pupilRadiusRatio: number; readonly lidAoStrength: number } | null,
): void {
  const cx = centerU * EYE_SIZE;
  const cy = centerV * EYE_SIZE;
  const irisR = EYE_SIZE * (eyeProfile ? eyeProfile.irisRadiusRatio : 0.171);
  const pupilR = eyeProfile ? EYE_SIZE * eyeProfile.pupilRadiusRatio : irisR * 0.44;
  const irisRgb = hexToRgb(irisHex);
  const scleraRgb = hexToRgb(scleraHex);
  const scleraLum = (0.2126 * scleraRgb[0] + 0.7152 * scleraRgb[1] + 0.0722 * scleraRgb[2]) / 255;

  // Natural sclera base with subtle outer spherical vignette
  ctx.fillStyle = scleraHex;
  ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

  const sGrad = ctx.createRadialGradient(cx, cy, irisR * 0.92, cx, cy, irisR * 2.55);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.0)');
  sGrad.addColorStop(0.55, 'rgba(20,16,20,0.08)');
  sGrad.addColorStop(1, 'rgba(12,10,16,0.42)');
  ctx.fillStyle = sGrad;
  ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

  // Delicate sclera corner warmth & micro-vascularity for light/white sclera
  if (scleraLum > 0.55) {
    for (const side of [-1, 1]) {
      const vx = cx + side * irisR * 1.95;
      const vg = ctx.createRadialGradient(vx, cy, irisR * 0.12, vx, cy, irisR * 1.15);
      vg.addColorStop(0, 'rgba(178, 86, 86, 0.24)');
      vg.addColorStop(1, 'rgba(178, 86, 86, 0)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

      ctx.save();
      ctx.strokeStyle = 'rgba(165, 62, 68, 0.16)';
      ctx.lineWidth = Math.max(0.8, EYE_SIZE / 512);
      for (let i = 0; i < 6; i += 1) {
        const yOff = ((i - 2.5) / 2.5) * irisR * 0.65;
        ctx.beginPath();
        ctx.moveTo(cx + side * irisR * 2.35, cy + yOff);
        ctx.quadraticCurveTo(
          cx + side * irisR * 1.72,
          cy + yOff * 0.72 + Math.sin(i * 2.3 + side) * irisR * 0.12,
          cx + side * irisR * 1.16,
          cy + yOff * 0.38,
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Iris base gradient with deep limbal ring & inner optical warmth
  const blindMix = pupilType === 'blind' ? 0.68 : 0;
  const limbalColor = mixRgb(irisRgb, [10, 12, 18], 0.80);
  const midIris = mixRgb(irisRgb, [228, 236, 244], blindMix);
  const outerIris = mixRgb(midIris, [18, 24, 34], pupilType === 'blind' ? 0.28 : 0.42);
  const collaretteRgb = mixRgb(midIris, [225, 198, 138], 0.28 + emissiveGlow * 0.18);
  const innerIris = mixRgb(midIris, [255, 255, 255], 0.18 + emissiveGlow * 0.28);

  const iGrad = ctx.createRadialGradient(cx, cy, irisR * 0.16, cx, cy, irisR);
  iGrad.addColorStop(0, rgbCss(innerIris, 1));
  iGrad.addColorStop(0.45, rgbCss(collaretteRgb, 1));
  iGrad.addColorStop(0.68, rgbCss(midIris, 1));
  iGrad.addColorStop(0.86, rgbCss(outerIris, 1));
  iGrad.addColorStop(0.96, rgbCss(limbalColor, 1));
  iGrad.addColorStop(1, rgbCss(limbalColor, 1));

  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = iGrad;
  ctx.fill();

  // Clip fibrous stroma detail cleanly inside the iris
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.94, 0, Math.PI * 2);
  ctx.clip();

  // 84 deterministic radial iris stroma fibers (alternating bright/dark depth strands)
  for (let i = 0; i < 84; i += 1) {
    const h1 = Math.sin(i * 12.9898 + 1.7) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 3.1) * 43758.5453;
    const jitter = (h1 - Math.floor(h1) - 0.5) * 0.045;
    const lenJitter = 0.78 + (h2 - Math.floor(h2)) * 0.15;
    const a = (i / 84) * Math.PI * 2 + jitter;
    const midR = irisR * (0.48 + ((i % 5) - 2) * 0.02);
    const waveA = a + Math.sin(i * 3.17) * 0.035;
    const isLight = i % 2 === 0;
    ctx.strokeStyle = isLight
      ? rgbCss(mixRgb(innerIris, [255, 255, 255], 0.32), 0.24 + (i % 3) * 0.06)
      : rgbCss(limbalColor, 0.26);
    ctx.lineWidth = isLight ? 1.5 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * irisR * 0.22, cy + Math.sin(a) * irisR * 0.22);
    ctx.quadraticCurveTo(
      cx + Math.cos(waveA) * midR,
      cy + Math.sin(waveA) * midR,
      cx + Math.cos(a) * irisR * lenJitter,
      cy + Math.sin(a) * irisR * lenJitter,
    );
    ctx.stroke();
  }

  // Organic scalloped collarette ring (0.46–0.56 iris radius)
  ctx.strokeStyle = rgbCss(mixRgb(collaretteRgb, [255, 244, 214], 0.35), 0.36);
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  for (let i = 0; i <= 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const rr = irisR * (0.48 + Math.sin(a * 9.0) * 0.03 + Math.cos(a * 17.0) * 0.018);
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  // Ultra-subtle lower-iris caustic light scatter (optical depth — NO fake white catchlight dot!)
  if (pupilType !== 'blind') {
    const caustGrad = ctx.createRadialGradient(
      cx + irisR * 0.04,
      cy + irisR * 0.42,
      irisR * 0.05,
      cx,
      cy + irisR * 0.26,
      irisR * 0.62,
    );
    caustGrad.addColorStop(0, rgbCss(mixRgb(innerIris, [255, 252, 240], 0.45), 0.24));
    caustGrad.addColorStop(1, rgbCss(innerIris, 0));
    ctx.fillStyle = caustGrad;
    ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);
  }

  // Soft dark limbal edge feather
  const limbGrad = ctx.createRadialGradient(cx, cy, irisR * 0.78, cx, cy, irisR);
  limbGrad.addColorStop(0, 'rgba(6, 8, 14, 0)');
  limbGrad.addColorStop(1, 'rgba(6, 8, 14, 0.72)');
  ctx.fillStyle = limbGrad;
  ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);

  ctx.restore();

  // Pupil shapes
  ctx.save();
  if (pupilType === 'cat') {
    ctx.fillStyle = '#06080C';
    ctx.beginPath();
    ctx.ellipse(cx, cy, irisR * 0.16, irisR * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pupilType === 'demon') {
    ctx.strokeStyle = '#FF4D4D';
    ctx.lineWidth = 4.2;
    ctx.fillStyle = '#050507';
    ctx.beginPath();
    ctx.moveTo(cx, cy - irisR * 0.78);
    ctx.quadraticCurveTo(cx + irisR * 0.32, cy, cx, cy + irisR * 0.78);
    ctx.quadraticCurveTo(cx - irisR * 0.32, cy, cx, cy - irisR * 0.78);
    ctx.fill();
    ctx.stroke();
  } else if (pupilType === 'cyber') {
    ctx.strokeStyle = rgbCss(mixRgb(irisRgb, [255, 255, 255], 0.55), 0.95);
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - irisR * 0.86, cy);
    ctx.lineTo(cx - irisR * 0.32, cy);
    ctx.moveTo(cx + irisR * 0.32, cy);
    ctx.lineTo(cx + irisR * 0.86, cy);
    ctx.moveTo(cx, cy - irisR * 0.86);
    ctx.lineTo(cx, cy - irisR * 0.32);
    ctx.moveTo(cx, cy + irisR * 0.32);
    ctx.lineTo(cx, cy + irisR * 0.86);
    ctx.stroke();
    ctx.fillStyle = '#060B12';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (pupilType === 'blind') {
    ctx.fillStyle = 'rgba(232, 238, 244, 0.76)';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.44, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Soft feathered pupil depth
    const pGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.54, cx, cy, pupilR);
    pGrad.addColorStop(0, '#040508');
    pGrad.addColorStop(0.76, '#07090F');
    pGrad.addColorStop(1, 'rgba(7, 9, 15, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Soft upper-eyelid AO across top iris third + wet lower tearline sheen (flipY=false).
  const lidTop = Math.max(0, cy - irisR * 1.65);
  const lidPeak = eyeProfile ? Math.min(0.85, eyeProfile.lidAoStrength * 1.48) : 0.68;
  const lidGrad = ctx.createLinearGradient(0, lidTop, 0, cy + irisR * 0.14);
  lidGrad.addColorStop(0, 'rgba(8, 6, 10, 0)');
  lidGrad.addColorStop(0.28, `rgba(8, 6, 10, ${lidPeak.toFixed(3)})`);
  lidGrad.addColorStop(0.62, `rgba(10, 8, 12, ${(lidPeak * 0.46).toFixed(3)})`);
  lidGrad.addColorStop(1, 'rgba(10, 8, 12, 0)');
  ctx.fillStyle = lidGrad;
  ctx.fillRect(0, lidTop, EYE_SIZE, cy + irisR * 0.14 - lidTop);
  if (pupilType !== 'blind') {
    const tearGrad = ctx.createRadialGradient(cx, cy + irisR * 0.86, irisR * 0.04, cx, cy + irisR * 0.86, irisR * 0.40);
    tearGrad.addColorStop(0, 'rgba(255, 248, 244, 0.24)');
    tearGrad.addColorStop(1, 'rgba(255, 248, 244, 0)');
    ctx.fillStyle = tearGrad;
    ctx.beginPath(); ctx.arc(cx, cy + irisR * 0.86, irisR * 0.40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 252, 246, 0.90)';
    ctx.beginPath(); ctx.arc(cx + irisR * 0.28, cy - irisR * 0.26, irisR * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 242, 0.62)';
    ctx.beginPath(); ctx.arc(cx - irisR * 0.22, cy + irisR * 0.24, irisR * 0.06, 0, Math.PI * 2); ctx.fill();
  }
}
