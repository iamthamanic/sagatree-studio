/**
 * avatar-creator-shader-stubble — World-space undercut shaved-scalp stubble mask & compositor.
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-stubble.ts
 *
 * Strictly masks the shaved lower temples behind the face hairline and the back/nape of the
 * skull, excluding face, forehead center, ears, and neck below hairline.
 */
import * as THREE from 'three';
import { mixRgb } from './avatar-creator-shader-materials';
import { SKIN_SIZE } from './avatar-creator-shader-canvas';

const UNDERCUT_HAIR_IDS = new Set(['oren-hair', 'selino-hair']);

export function isUndercutHairTraitId(hairTraitId: string | null | undefined): boolean {
  if (!hairTraitId) return false;
  return UNDERCUT_HAIR_IDS.has(hairTraitId.trim().toLowerCase());
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Rasterize skull-side / nape triangles into a compact `SKIN_SIZE × SKIN_SIZE` alpha mask (0..255).
 * Face, front hairline, ears, and lower neck stay strictly 0.
 */
export function buildUndercutStubbleMask(
  skinMeshes: readonly THREE.Mesh[],
  headBoneWorldPos: THREE.Vector3,
  maxHeadY: number,
): { texels: Int32Array; alpha: Uint8Array } | null {
  const mask = new Uint8Array(SKIN_SIZE * SKIN_SIZE);
  const headY = headBoneWorldPos.y;
  const headH = Math.max(0.14, maxHeadY - headY + 0.045);
  const yMin = headY - 0.032;
  const yMax = maxHeadY - headH * 0.14;
  const maxUvSpan = SKIN_SIZE * 0.45;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const mesh of skinMeshes) {
    mesh.updateWorldMatrix(true, false);
    const mw = mesh.matrixWorld;
    normalMatrix.getNormalMatrix(mw);
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    if (!pos || !uv) continue;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const maxAttr = Math.min(pos.count, uv.count, norm ? norm.count : pos.count);

    for (let t = 0; t < triCount; t += 1) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= maxAttr || i1 >= maxAttr || i2 >= maxAttr) continue;

      v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);

      const cy = (v0.y + v1.y + v2.y) / 3;
      if (cy < yMin || cy > yMax) continue;
      const cz = (v0.z + v1.z + v2.z) / 3 - headBoneWorldPos.z;
      const cx = (v0.x + v1.x + v2.x) / 3 - headBoneWorldPos.x;
      // Exclude front face & front cheeks completely; include only temples behind hairline and back of skull.
      if (cz > 0.032) continue;
      if (norm) {
        n0.fromBufferAttribute(norm, i0).applyMatrix3(normalMatrix);
        n1.fromBufferAttribute(norm, i1).applyMatrix3(normalMatrix);
        n2.fromBufferAttribute(norm, i2).applyMatrix3(normalMatrix);
        const nz = (n0.z + n1.z + n2.z) / 3;
        if (nz > 0.25) continue;
      }

      // Rough ear exclusion band so pinnae stay clean skin tone.
      const earDist = Math.abs(Math.abs(cx) - 0.088);
      if (Math.abs(cx) > 0.072 && earDist < 0.025 && cz > -0.022 && cz < 0.022 && cy < headY + 0.048) {
        continue;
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
      if (maxUf - minUf > maxUvSpan || maxVf - minVf > maxUvSpan) continue;
      const denom = (tv1 - tv2) * (u0 - u2) + (u2 - u1) * (tv0 - tv2);
      if (Math.abs(denom) < 1e-6) continue;
      const inv = 1 / denom;

      const minU = Math.max(0, Math.floor(minUf));
      const maxU = Math.min(SKIN_SIZE - 1, Math.ceil(maxUf));
      const minV = Math.max(0, Math.floor(minVf));
      const maxV = Math.min(SKIN_SIZE - 1, Math.ceil(maxVf));

      for (let py = minV; py <= maxV; py += 1) {
        for (let px = minU; px <= maxU; px += 1) {
          const w0 = ((tv1 - tv2) * (px - u2) + (u2 - u1) * (py - tv2)) * inv;
          const w1 = ((tv2 - tv0) * (px - u2) + (u0 - u2) * (py - tv2)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

          const wy = w0 * v0.y + w1 * v1.y + w2 * v2.y;
          const wz = w0 * v0.z + w1 * v1.z + w2 * v2.z - headBoneWorldPos.z;
          const wx = w0 * v0.x + w1 * v1.x + w2 * v2.x - headBoneWorldPos.x;
          // Exclude sideburn area below eye line in front of ear.
          if (wz > -0.008 && wy < headY + 0.048) continue;
          const fadeNapeT = Math.max(0, Math.min(1, (wy - yMin) / 0.095));
          const fadeNape = fadeNapeT * fadeNapeT * (3 - 2 * fadeNapeT);
          const fadeTopT = Math.max(0, Math.min(1, (yMax - wy) / 0.036));
          const fadeTop = fadeTopT * fadeTopT * (3 - 2 * fadeTopT);
          const fadeFrontT = Math.max(0, Math.min(1, (0.032 - wz) / 0.082));
          const fadeFront = fadeFrontT * fadeFrontT * (3 - 2 * fadeFrontT);
          const fadeEar =
            Math.abs(wx) > 0.066 && wz > -0.032 && wz < 0.026 && wy < headY + 0.062
              ? Math.max(0, Math.min(1, (wy - (headY + 0.036)) / 0.026))
              : 1;
          const val = Math.round(255 * fadeNape * fadeTop * fadeFront * fadeEar);
          if (val <= 2) continue;
          const idx = py * SKIN_SIZE + px;
          if (val > mask[idx]) mask[idx] = val;
        }
      }
    }
  }

  const list: number[] = [];
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] > 0) list.push(i);
  }
  if (list.length < 40) return null;
  const texels = new Int32Array(list);
  const alpha = new Uint8Array(list.length);
  for (let i = 0; i < list.length; i += 1) alpha[i] = mask[list[i]];
  return { texels, alpha };
}

/** Composite cool slate-gray buzz-cut stubble fade directly onto the `skinAlbedo` canvas. */
export function compositeUndercutStubble(
  ctx: CanvasRenderingContext2D,
  mask: { texels: Int32Array; alpha: Uint8Array },
  baseRgb: [number, number, number],
  hairHex: string,
): void {
  const size = ctx.canvas.width;
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const r = parseInt(hairHex.slice(1, 3), 16) || 40;
  const g = parseInt(hairHex.slice(3, 5), 16) || 36;
  const b = parseInt(hairHex.slice(5, 7), 16) || 38;
  // Blend hair color toward cool slate-gray so shaved roots read as soft buzzed shadow, never flat paint.
  const stubbleRgb = mixRgb([r, g, b], [104, 106, 112], 0.62);
  const skinShift = mixRgb(baseRgb, stubbleRgb, 0.28);
  for (let k = 0; k < mask.texels.length; k += 1) {
    const idx = mask.texels[k];
    const px = idx % SKIN_SIZE;
    const py = Math.floor(idx / SKIN_SIZE);
    const grain = 0.72 + 0.44 * hash2d(px * 1.15, py * 1.15);
    const a = Math.min(0.28, (mask.alpha[k] / 255) * 0.28 * grain);
    const scale = size / SKIN_SIZE;
    for (let y = Math.round(py * scale); y < Math.round((py + 1) * scale); y++) {
      for (let x = Math.round(px * scale); x < Math.round((px + 1) * scale); x++) {
        const p = (y * size + x) * 4;
        for (let c = 0; c < 3; c++) d[p + c] = Math.round(d[p + c] * (1 - a) + skinShift[c] * a);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}
