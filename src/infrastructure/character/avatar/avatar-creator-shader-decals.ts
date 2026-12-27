/**
 * avatar-creator-shader-decals — Paket B (CC-05B):
 * - 20 curated cyberware face-seam patterns (diffuse + HDR emissive accent)
 * - Accurate upper-eyelid eyeshadow placement aligned to Face-LUT orbital centers
 * - Custom raster decal compositing (freestyle rune drawing pad & user uploads)
 * - 256×256 lip makeup pattern albedo (`solid`, `ombre`, `split`, `metallic-edge`, `cyber-line`, `gloss-tint`)
 * Location: src/infrastructure/character/avatar/avatar-creator-shader-decals.ts
 */

import type { AvatarSkinLayerV1 } from '../../../domains/character/avatar';
import { hexToRgb, mixRgb, rgbCss } from './avatar-creator-shader-materials';

export const LIP_ALBEDO_SIZE = 1024;
const LIP_PATTERN_SIZE = 256;
// Measured across all 3 master VRMs (`Body_Base` `Lips` primitive, flipY=false):
// Outer visible lip UV island has rotated axes: U maps top->bottom (upper->lower lip),
// V maps horizontally across the mouth (corr(u,Y) < 0, corr(v,X) < 0).
const LIP_OUTER_UV = { uMin: 0.8869, uMax: 0.9322, vMin: 0.4879, vMax: 0.5458 } as const;

const DARK_SEAM = 'rgba(12, 18, 26, 0.92)';

type Seg = readonly [number, number, number, number];
type Dot = readonly [number, number, number];

function strokeMirror(
  c: CanvasRenderingContext2D,
  segs: readonly Seg[],
  mirror = true,
): void {
  for (const [x1, y1, x2, y2] of segs) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    if (mirror && (x1 !== 0 || x2 !== 0)) {
      c.beginPath();
      c.moveTo(-x1, y1);
      c.lineTo(-x2, y2);
      c.stroke();
    }
  }
}

function dotsMirror(c: CanvasRenderingContext2D, dots: readonly Dot[], mirror = true): void {
  for (const [x, y, r] of dots) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    if (mirror && x !== 0) {
      c.beginPath();
      c.arc(-x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }
}

function drawSeamSpec(
  c: CanvasRenderingContext2D,
  segs: readonly Seg[],
  dots: readonly Dot[],
  stroke: string,
  dotFill: string,
  w: number,
  mirror = true,
): void {
  c.strokeStyle = stroke;
  c.lineWidth = w;
  strokeMirror(c, segs, mirror);
  if (dots.length > 0) {
    c.fillStyle = dotFill;
    dotsMirror(c, dots, mirror);
  }
}

function drawCyberPatternPass(
  c: CanvasRenderingContext2D,
  patternId: string,
  seamCol: string,
  accentCol: string,
  w: number,
): void {
  switch (patternId) {
    case 'cheek-circuit':
      drawSeamSpec(
        c,
        [[28, 12, 118, 22], [34, 28, 124, 38], [62, 22, 68, 86], [96, 38, 108, 92]],
        [[62, 22, 4.5], [108, 92, 4.5], [28, 12, 3.5]],
        seamCol, accentCol, w,
      );
      break;
    case 'temple-optic':
      drawSeamSpec(
        c,
        [[126, -68, 96, -34], [96, -34, 62, -16], [126, -42, 88, -12], [88, -12, 54, -4]],
        [[96, -34, 5.5], [126, -68, 4.5]],
        seamCol, accentCol, w,
      );
      break;
    case 'jaw-hinge':
      drawSeamSpec(
        c,
        [[112, 24, 94, 98], [94, 98, 48, 128], [48, 128, -48, 128], [94, 98, 124, 90]],
        [[94, 98, 7], [48, 128, 4.5]],
        seamCol, accentCol, w,
      );
      break;
    case 'brow-bridge':
      drawSeamSpec(
        c,
        [[-118, -56, 118, -56], [-48, -56, -32, -88], [48, -56, 32, -88], [0, -56, 0, -24]],
        [[0, -56, 6.5], [-48, -56, 4.5], [48, -56, 4.5]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'nose-ridge':
      drawSeamSpec(
        c,
        [[0, -112, 0, 22], [-18, -76, 18, -76], [-24, -18, 24, -18], [-14, 20, 14, 20]],
        [[0, -112, 5], [0, -48, 4], [0, 22, 4.5]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'tear-tracks':
      drawSeamSpec(
        c,
        [[132, 18, 128, 86], [148, 22, 144, 102], [128, 86, 102, 120]],
        [[132, 18, 4.5], [128, 86, 4], [144, 102, 4.5]],
        seamCol, accentCol, w,
      );
      break;
    case 'cheekbone-hex': {
      c.strokeStyle = seamCol;
      c.lineWidth = w;
      for (const side of [-1, 1]) {
        const cx = side * 78;
        const cy = 22;
        c.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
          const x = cx + Math.cos(a) * 26;
          const y = cy + Math.sin(a) * 22;
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.closePath();
        c.stroke();
      }
      drawSeamSpec(c, [[104, 22, 134, 10], [52, 22, 28, 30]], [[78, 22, 5]], accentCol, accentCol, w * 0.7);
      break;
    }
    case 'mandible-split':
      drawSeamSpec(
        c,
        [[18, 66, 32, 128], [46, 56, 98, 96], [24, 96, 86, 96]],
        [[24, 96, 4.5], [98, 96, 5]],
        seamCol, accentCol, w,
      );
      break;
    case 'subdermal-grid':
      drawSeamSpec(
        c,
        [[-108, -88, 108, -88], [-92, -68, 92, -68], [-80, -108, -80, -56], [-40, -108, -40, -56], [0, -112, 0, -56], [40, -108, 40, -56], [80, -108, 80, -56]],
        [[-40, -88, 3.8], [0, -88, 5], [40, -88, 3.8]],
        seamCol, accentCol, w * 0.85, false,
      );
      break;
    case 'forehead-crown':
      drawSeamSpec(
        c,
        [[-122, -72, -56, -98], [-56, -98, 0, -78], [0, -78, 56, -98], [56, -98, 122, -72]],
        [[0, -78, 6.5], [-56, -98, 4.5], [56, -98, 4.5]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'eye-ring-dual': {
      c.strokeStyle = seamCol;
      c.lineWidth = w;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(side * 133, 0, 44, 28, 0, 0, Math.PI * 2);
        c.stroke();
      }
      drawSeamSpec(c, [[-89, 0, 89, 0], [177, 0, 206, -8]], [[177, 0, 4.5]], accentCol, accentCol, w * 0.75);
      break;
    }
    case 'asym-left-jack':
      drawSeamSpec(
        c,
        [[-128, -46, -94, -18], [-94, -18, -102, 54], [-102, 54, -56, 98], [-94, -18, -44, 6]],
        [[-94, -18, 7], [-56, 98, 5], [-44, 6, 4]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'asym-right-trace':
      drawSeamSpec(
        c,
        [[62, -104, 52, -54], [52, -54, 92, -12], [92, -12, 82, 62], [82, 62, 22, 122]],
        [[62, -104, 5], [92, -12, 5.5], [22, 122, 5]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'synth-chin-plate':
      drawSeamSpec(
        c,
        [[-64, 86, 64, 86], [-64, 86, -42, 132], [64, 86, 42, 132], [-42, 132, 42, 132], [0, 86, 0, 132]],
        [[0, 108, 5.5], [-48, 96, 3.8], [48, 96, 3.8]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'nasolabial-bus':
      drawSeamSpec(
        c,
        [[26, 18, 62, 54], [62, 54, 58, 118], [58, 118, 18, 132]],
        [[26, 18, 4], [62, 54, 5]],
        seamCol, accentCol, w,
      );
      break;
    case 'chrono-nodes':
      drawSeamSpec(
        c,
        [[46, -86, 96, -64], [96, -64, 114, 16], [114, 16, 78, 98]],
        [[46, -86, 5], [71, -75, 4], [96, -64, 5], [105, -24, 4], [114, 16, 5], [96, 57, 4], [78, 98, 5]],
        seamCol, accentCol, w * 0.75,
      );
      break;
    case 'v-contour':
      drawSeamSpec(
        c,
        [[126, -24, 72, 24], [72, 24, 24, 58], [24, 58, 0, 128], [0, -104, 44, -62]],
        [[0, 128, 6], [72, 24, 4.5], [0, -104, 5]],
        seamCol, accentCol, w,
      );
      break;
    case 'orbital-frame':
      drawSeamSpec(
        c,
        [[-124, -46, -32, -46], [32, -46, 124, -46], [-32, -46, 0, -28], [32, -46, 0, -28], [-124, -46, -112, 8], [124, -46, 112, 8], [-112, 8, -28, 16], [112, 8, 28, 16]],
        [[0, -28, 5], [-112, 8, 4.5], [112, 8, 4.5]],
        seamCol, accentCol, w, false,
      );
      break;
    case 'full-chrome-mask':
      drawSeamSpec(
        c,
        [
          [0, -118, 0, 132], [-122, -74, 122, -74], [-122, -4, 122, -4],
          [-104, 62, 104, 62], [86, -74, 76, 62], [44, 62, 28, 132],
        ],
        [[0, -74, 6], [86, -74, 4.5], [76, 62, 4.5], [0, -4, 5], [0, 62, 5]],
        seamCol, accentCol, w * 0.85,
      );
      break;
    case 'netrunner-classic':
    default:
      drawSeamSpec(
        c,
        [[122, -74, 86, -12], [86, -12, 98, 54], [98, 54, 62, 118], [62, 118, 18, 128], [86, -12, 38, 12], [38, 12, 16, 4], [-42, -96, 42, -96]],
        [[86, -12, 6], [16, 4, 4.5], [0, -96, 5.5]],
        seamCol, accentCol, w,
      );
      break;
  }
}

export function drawCyberwareSeamPattern(
  ctx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  patternId: string | undefined,
  rgb: readonly [number, number, number],
): void {
  const id = patternId || 'netrunner-classic';
  drawCyberPatternPass(ctx, id, DARK_SEAM, rgbCss(rgb, 1), 6);
  drawCyberPatternPass(ctx, id, rgbCss(rgb, 0.72), rgbCss(rgb, 1), 2.1);
  drawCyberPatternPass(emissiveCtx, id, rgbCss(rgb, 0.48), rgbCss(rgb, 1), 3.1);
}

/**
 * Curved upper-eyelid eyeshadow placement aligned to exact 4×4 matrix eye centers
 * (`fx = 0.5 ± 0.173`, `fy = 0.514` -> `x = ±133 px`, `y = +46 px` relative to
 * default `makeup_eyeshadow` origin `cy = (0.46 - 0.02 * 0.32) * 768`).
 */
export function drawEyeshadowOnFace(
  ctx: CanvasRenderingContext2D,
  rgb: readonly [number, number, number],
): void {
  for (const side of [-1, 1]) {
    const ex = side * 133;
    const ey = 38;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * -0.10);
    const grad = ctx.createRadialGradient(0, 6, 4, 0, -4, 56);
    grad.addColorStop(0, rgbCss(rgb, 0.96));
    grad.addColorStop(0.55, rgbCss(rgb, 0.62));
    grad.addColorStop(1, rgbCss(rgb, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-48, 18);
    ctx.quadraticCurveTo(0, -34, 52, 12);
    ctx.quadraticCurveTo(4, 24, -48, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function drawCustomDecalOnFace(
  ctx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  alsoEmissive: boolean,
): boolean {
  const maxBox = 256;
  const nw = Math.max(1, img.naturalWidth || maxBox);
  const nh = Math.max(1, img.naturalHeight || maxBox);
  const scale = Math.min(maxBox / nw, maxBox / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  if (alsoEmissive) {
    emissiveCtx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    return true;
  }
  return false;
}

/**
 * Render a 256×256 albedo texture dedicated strictly to `lipMaterials`.
 * Prevents bleed onto cheek/chin skin because only the Lips mesh binds it.
 */
export function drawLipAlbedoTexture(
  ctx: CanvasRenderingContext2D,
  baseRgb: [number, number, number],
  activeLipLayers: readonly AvatarSkinLayerV1[],
  imageCache: ReadonlyMap<string, HTMLImageElement>,
): void {
  const s = LIP_ALBEDO_SIZE;
  const p = LIP_PATTERN_SIZE;
  const patCanvas =
    typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (patCanvas) {
    patCanvas.width = p;
    patCanvas.height = p;
  }
  const pCtx = patCanvas?.getContext('2d') ?? null;

  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = rgbCss(baseRgb, 1);
  ctx.fillRect(0, 0, s, s);

  if (pCtx) {
    pCtx.fillStyle = rgbCss(baseRgb, 1);
    pCtx.fillRect(0, 0, p, p);
  }

  for (const layer of activeLipLayers) {
    const op = Math.max(0, Math.min(1, layer.opacity));
    if (op <= 0.01) continue;
    const c1 = hexToRgb(layer.color);
    const c2 = hexToRgb(layer.secondaryColor ?? '#3B1826');
    const customImg = layer.customDataUrl ? imageCache.get(layer.customDataUrl.trim()) : undefined;

    // Tint the rest of the atlas (including the inner-mouth UV island) with the primary lip color.
    ctx.save();
    ctx.globalAlpha = op;
    ctx.fillStyle = rgbCss(c1, 1);
    ctx.fillRect(0, 0, s, s);
    ctx.restore();

    const target = pCtx ?? ctx;
    const ts = pCtx ? p : s;
    target.save();
    target.globalAlpha = op;
    if (customImg && customImg.complete && customImg.naturalWidth > 0) {
      target.drawImage(customImg, 0, 0, ts, ts);
    } else {
      switch (layer.patternId) {
        case 'ombre': {
          const g = target.createRadialGradient(ts * 0.5, ts * 0.5, ts * 0.06, ts * 0.5, ts * 0.5, ts * 0.52);
          g.addColorStop(0, rgbCss(c1, 1));
          g.addColorStop(0.55, rgbCss(mixRgb(c1, c2, 0.55), 1));
          g.addColorStop(1, rgbCss(c2, 1));
          target.fillStyle = g;
          target.fillRect(0, 0, ts, ts);
          break;
        }
        case 'split': {
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts * 0.5);
          target.fillStyle = rgbCss(c2, 1);
          target.fillRect(0, ts * 0.5, ts, ts * 0.5);
          break;
        }
        case 'metallic-edge': {
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts);
          target.strokeStyle = rgbCss(c2, 0.95);
          target.lineWidth = ts * 0.14;
          target.strokeRect(ts * 0.07, ts * 0.07, ts * 0.86, ts * 0.86);
          break;
        }
        case 'cyber-line': {
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts);
          target.strokeStyle = rgbCss(c2, 1);
          target.lineWidth = Math.max(4, ts * 0.055);
          target.beginPath();
          target.moveTo(ts * 0.5, 0);
          target.lineTo(ts * 0.5, ts);
          target.moveTo(0, ts * 0.5);
          target.lineTo(ts, ts * 0.5);
          target.stroke();
          break;
        }
        case 'gloss-tint': {
          const g = target.createLinearGradient(0, 0, 0, ts);
          g.addColorStop(0, rgbCss(mixRgb(c1, [255, 255, 255], 0.25), 0.72));
          g.addColorStop(0.5, rgbCss(c1, 0.92));
          g.addColorStop(1, rgbCss(mixRgb(c1, [255, 240, 245], 0.2), 0.78));
          target.fillStyle = g;
          target.fillRect(0, 0, ts, ts);
          break;
        }
        case 'solid':
        default:
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts);
          break;
      }
    }
    target.restore();
  }

  // Stamp the normalized pattern directly into the rotated outer Lips UV island.
  if (patCanvas && pCtx) {
    const { uMin, uMax, vMin, vMax } = LIP_OUTER_UV;
    ctx.save();
    ctx.transform(
      0,
      (-(vMax - vMin) * s) / p,
      ((uMax - uMin) * s) / p,
      0,
      uMin * s,
      vMax * s,
    );
    ctx.drawImage(patCanvas, 0, 0, p, p);
    ctx.restore();
  }
}
