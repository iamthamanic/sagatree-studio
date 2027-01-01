import { FACE_SIZE, SKIN_SIZE } from './avatar-creator-shader-canvas';

export function projectFaceLayers(
  sCtx: CanvasRenderingContext2D,
  seCtx: CanvasRenderingContext2D,
  fCtx: CanvasRenderingContext2D,
  feCtx: CanvasRenderingContext2D,
  hasEmissive: boolean,
  surface: CanvasRenderingContext2D | null,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
  skinEmissiveImageData: ImageData | null,
): ImageData | null {
  if (uvLut && uvFeather && coveredTexels) {
    const skinImg = surface ? sCtx.createImageData(SKIN_SIZE, SKIN_SIZE) : sCtx.getImageData(0, 0, SKIN_SIZE, SKIN_SIZE);
    const faceImg = fCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE);
    const sd = skinImg.data;
    const fd = faceImg.data;
    const feImg = hasEmissive ? feCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE) : null;
    if (hasEmissive) {
      if (!skinEmissiveImageData) {
        skinEmissiveImageData = seCtx.createImageData(SKIN_SIZE, SKIN_SIZE);
      } else {
        skinEmissiveImageData.data.fill(0);
      }
    }
    const sed = hasEmissive && skinEmissiveImageData ? skinEmissiveImageData.data : null;

    for (let k = 0; k < coveredTexels.length; k += 1) {
      const i = coveredTexels[k];
      const fIdx = uvLut[i];
      if (fIdx < 0) continue;
      const feather = uvFeather[i] / 255;
      const p = i * 4;
      const fp = fIdx * 4;
      const fa = (fd[fp + 3] / 255) * feather;
      if (surface && fa > 0.004) {
        sd[p] = fd[fp]; sd[p + 1] = fd[fp + 1]; sd[p + 2] = fd[fp + 2];
        sd[p + 3] = Math.round(fa * 255);
      } else if (fa > 0.004) {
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
    if (surface) surface.drawImage(sCtx.canvas, 0, 0, surface.canvas.width, surface.canvas.height);
    if (hasEmissive && skinEmissiveImageData) {
      seCtx.putImageData(skinEmissiveImageData, 0, 0);
    } else {
      seCtx.clearRect(0, 0, SKIN_SIZE, SKIN_SIZE);
    }
  } else {
    seCtx.clearRect(0, 0, SKIN_SIZE, SKIN_SIZE);
  }
  return skinEmissiveImageData;
}
