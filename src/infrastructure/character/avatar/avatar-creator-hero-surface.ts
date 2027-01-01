type Rgb = readonly [number, number, number];

const BASES: Readonly<Record<string, Rgb>> = {
  'mira-kelisan': [224, 175, 146],
  'oren-vandark': [222, 169, 139],
  'brenna-steelsong': [232, 171, 139],
  'selino-drae': [146, 145, 91],
};

function amount(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

export function genericShadingWeight(hasFace: boolean, strength: number): number {
  return hasFace ? 1 - amount(strength) : 1;
}

export function tintHeroPixels(data: Uint8ClampedArray, from: Rgb, to: Rgb): void {
  // Anchor the midtones to the selected skin, preserve black details and white highlights.
  const table = new Uint8ClampedArray(768);
  for (let channel = 0; channel < 3; channel++) {
    const src = from[channel];
    const dst = to[channel];
    for (let x = 0; x < 256; x++) {
      table[256 * channel + x] = x <= src
        ? x * dst / src
        : dst + (x - src) * (255 - dst) / (255 - src);
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    data[i] = table[data[i]];
    data[i + 1] = table[256 + data[i + 1]];
    data[i + 2] = table[512 + data[i + 2]];
  }
}

interface TintCrop {
  x: number;
  y: number;
  source: ImageData;
  canvas: HTMLCanvasElement;
  key: string;
}

const tints = new WeakMap<HTMLImageElement, TintCrop>();

function getTintCrop(face: HTMLImageElement, ctx: CanvasRenderingContext2D, size: number): TintCrop | null {
  const prior = tints.get(face);
  if (prior) return prior;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(face, 0, 0, size, size);
  const alpha = ctx.getImageData(0, 0, size, size).data;
  let x = size, y = size, right = 0, bottom = 0;
  for (let i = 3; i < alpha.length; i += 4) {
    if (!alpha[i]) continue;
    const u = (i >> 2) % size, v = Math.floor((i >> 2) / size);
    x = Math.min(x, u); y = Math.min(y, v);
    right = Math.max(right, u); bottom = Math.max(bottom, v);
  }
  if (right < x || bottom < y) return null;
  const canvas = document.createElement('canvas');
  canvas.width = right - x + 1;
  canvas.height = bottom - y + 1;
  const source = ctx.getImageData(x, y, canvas.width, canvas.height);
  const crop = { x, y, source, canvas, key: '' };
  tints.set(face, crop);
  return crop;
}

export function composeHeroSurface(
  body: HTMLCanvasElement,
  face: HTMLImageElement,
  preset: string | undefined,
  rgb: Rgb,
  strength: number,
  previous: CanvasRenderingContext2D | null,
  create: (size: number) => HTMLCanvasElement | null,
): CanvasRenderingContext2D | null {
  const size = Math.min(2048, face.naturalWidth);
  if (!amount(strength) || size <= body.width || face.naturalWidth !== face.naturalHeight) return null;
  const ctx = previous?.canvas.width === size ? previous : create(size)?.getContext('2d');
  if (!ctx) return null;
  ctx.globalAlpha = 1;
  const base = preset ? BASES[preset] : undefined;
  const crop = base && base.some((x, i) => x !== rgb[i]) ? getTintCrop(face, ctx, size) : null;
  const layer = crop?.canvas.getContext('2d');
  if (base && crop && layer && crop.key !== rgb.join(',')) {
    const tinted = layer.createImageData(crop.canvas.width, crop.canvas.height);
    tinted.data.set(crop.source.data);
    tintHeroPixels(tinted.data, base, rgb);
    layer.putImageData(tinted, 0, 0);
    crop.key = rgb.join(',');
  }
  ctx.drawImage(body, 0, 0, size, size);
  ctx.globalAlpha = amount(strength);
  if (crop && layer) ctx.drawImage(crop.canvas, crop.x, crop.y);
  else ctx.drawImage(face, 0, 0, size, size);
  ctx.globalAlpha = 1;
  return ctx;
}
