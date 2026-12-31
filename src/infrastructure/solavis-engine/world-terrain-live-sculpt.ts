/**
 * world-terrain-live-sculpt — Reusable Solavis GPU BufferAttribute & height-texture
 * in-place updater helpers for zero-flicker live terrain sculpting.
 * Location: src/infrastructure/solavis-engine/world-terrain-live-sculpt.ts
 */
import * as THREE from 'three';

export type SolavisTerrainSkirtVertexMeta = {
  readonly srcIdx: number;
  readonly botIdx: number;
  readonly drop: number;
  readonly edgeTint: number;
};

export type SolavisTerrainBoundsXZ = {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

/**
 * Patch only the R (normalized elevation) and A channels of an RGBA `Uint8Array`
 * or `HalfFloat` `Uint16Array` height texture inside a dirty world rectangle.
 */
export function patchSolavisHeightTexRChannelInPlace(params: {
  readonly heightTex: THREE.DataTexture | null;
  readonly heightTexBounds: SolavisTerrainBoundsXZ | null;
  readonly heightTexRes: number;
  readonly heightMin: number;
  readonly heightMax: number;
  readonly dirtyWorldBounds: SolavisTerrainBoundsXZ;
  readonly sample: (wx: number, wz: number) => number;
  readonly haloTexels?: number;
}): boolean {
  const {
    heightTex,
    heightTexBounds: bounds,
    heightTexRes: res,
    heightMin,
    heightMax,
    dirtyWorldBounds: dirty,
    sample,
  } = params;
  if (!heightTex || !bounds || res <= 0) return false;
  const rawData = heightTex.image?.data;
  const isHalf = rawData instanceof Uint16Array;
  const isByte = rawData instanceof Uint8Array;
  if ((!isHalf && !isByte) || rawData.length !== res * res * 4) return false;

  const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1e-3, bounds.maxZ - bounds.minZ);
  const halo = Math.max(0, params.haloTexels ?? 2);
  const minCol = Math.max(0, Math.floor(((dirty.minX - bounds.minX) / spanX) * res) - halo);
  const maxCol = Math.min(res - 1, Math.ceil(((dirty.maxX - bounds.minX) / spanX) * res) + halo);
  const minRow = Math.max(0, Math.floor(((dirty.minZ - bounds.minZ) / spanZ) * res) - halo);
  const maxRow = Math.min(res - 1, Math.ceil(((dirty.maxZ - bounds.minZ) / spanZ) * res) + halo);
  if (minCol > maxCol || minRow > maxRow) return false;

  const invRange = 1 / Math.max(1e-6, heightMax - heightMin);
  const alphaVal = isHalf ? THREE.DataUtils.toHalfFloat(1) : 255;
  for (let r = minRow; r <= maxRow; r += 1) {
    const wz = bounds.minZ + ((r + 0.5) / res) * spanZ;
    for (let c = minCol; c <= maxCol; c += 1) {
      const wx = bounds.minX + ((c + 0.5) / res) * spanX;
      const raw = (sample(wx, wz) - heightMin) * invRange;
      const norm = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
      const off = (r * res + c) * 4;
      rawData[off] = isHalf ? THREE.DataUtils.toHalfFloat(norm) : Math.round(norm * 255);
      rawData[off + 3] = alphaVal;
    }
  }
  heightTex.needsUpdate = true;
  return true;
}

/** Sync downward border skirt vertices directly from their parent surface vertices. */
export function updateSolavisTerrainSkirtsInPlace(params: {
  readonly posArr: Float32Array;
  readonly normArr: Float32Array;
  readonly colArr: Float32Array;
  readonly skirtMeta: readonly SolavisTerrainSkirtVertexMeta[] | undefined;
}): void {
  const { posArr, normArr, colArr, skirtMeta } = params;
  if (!skirtMeta) return;
  for (let i = 0; i < skirtMeta.length; i += 1) {
    const s = skirtMeta[i]!;
    const sp = s.srcIdx * 3;
    const bp = s.botIdx * 3;
    if (bp + 2 >= posArr.length || sp + 2 >= posArr.length) continue;
    posArr[bp + 1] = posArr[sp + 1]! - s.drop;
    normArr[bp] = normArr[sp]!;
    normArr[bp + 1] = normArr[sp + 1]!;
    normArr[bp + 2] = normArr[sp + 2]!;
    colArr[bp] = colArr[sp]! * s.edgeTint;
    colArr[bp + 1] = colArr[sp + 1]! * s.edgeTint;
    colArr[bp + 2] = colArr[sp + 2]! * s.edgeTint;
  }
}

/** Mark updated GPU attributes dirty and refresh raycast/culling bounds. */
export function markSolavisTerrainGeometryUpdated(params: {
  readonly geometry: THREE.BufferGeometry;
  readonly posAttr: THREE.BufferAttribute;
  readonly normAttr: THREE.BufferAttribute;
  readonly colAttr: THREE.BufferAttribute;
}): void {
  params.posAttr.needsUpdate = true;
  params.normAttr.needsUpdate = true;
  params.colAttr.needsUpdate = true;
  params.geometry.computeBoundingBox();
  params.geometry.computeBoundingSphere();
}
