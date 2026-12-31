/**
 * atlas-three-world-terrain-live-sculpt — Zero-flicker in-place GPU BufferAttribute updater.
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain-live-sculpt.ts
 *
 * Updates `position`, `normal`, `color`, and downward `skirtMeta` vertices directly on
 * existing chunk geometries during an active sculpt drag — ZERO `dispose()`, ZERO chunk
 * remesh, ZERO `aTerrainBake`/shadow thrash until `pointerup`.
 */
import * as THREE from 'three';
import {
  sampleWorldBiomeBlend,
  sampleWorldChunkHeightGrid,
  sampleWorldHeight,
  stitchChunkGridBoundaryHeights,
  type AtlasTerrainChunkEdgeStitch,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
} from '../../../domains/world/atlas';
import { TERRA_CONA_RELIEF_REVISION_KEY } from '../../../domains/world/terra-cona';
import { blendTerrainVertexColor, terrainColorAt } from './atlas-three-scene';
import { applyUrbanCoreTerracing } from './atlas-three-city-ground-palettes';
import {
  HEIGHT_TEX_MAX,
  HEIGHT_TEX_MIN,
  HEIGHT_TEX_RES,
  TERRAIN_LOD_LIFT_STEP,
  type TerrainChunkNode,
  type TerrainSkirtVertexMeta,
} from './atlas-three-world-terrain-geometry';

const DEEP_WATER_COLOR = new THREE.Color('#0c3548');

function boundsOverlap(a: AtlasWorldTerrainBounds, b: AtlasWorldTerrainBounds, pad = 0): boolean {
  return !(
    a.maxX + pad < b.minX ||
    a.minX - pad > b.maxX ||
    a.maxZ + pad < b.minZ ||
    a.minZ - pad > b.maxZ
  );
}

/**
 * Patch only the R (normalized elevation) channel of the live heightTexture for a dirty
 * world rectangle during an active drag so fallback-mask shader clipping stays aligned
 * with the live GPU mesh without running the full coast SDF / hillshade bake.
 */
export function patchHeightTexRChannelInPlace(params: {
  readonly heightTex: THREE.DataTexture | null;
  readonly heightTexBounds: AtlasWorldTerrainBounds | null;
  readonly dirtyWorldBounds: AtlasWorldTerrainBounds;
  readonly sample: (wx: number, wz: number) => number;
}): boolean {
  const { heightTex, heightTexBounds: bounds, dirtyWorldBounds: dirty, sample } = params;
  if (!heightTex || !bounds) return false;
  const rawData = heightTex.image?.data;
  const isHalf = rawData instanceof Uint16Array;
  const isByte = rawData instanceof Uint8Array;
  if ((!isHalf && !isByte) || rawData.length !== HEIGHT_TEX_RES * HEIGHT_TEX_RES * 4) {
    return false;
  }
  const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1e-3, bounds.maxZ - bounds.minZ);
  const halo = 2;
  const minCol = Math.max(0, Math.floor(((dirty.minX - bounds.minX) / spanX) * HEIGHT_TEX_RES) - halo);
  const maxCol = Math.min(
    HEIGHT_TEX_RES - 1,
    Math.ceil(((dirty.maxX - bounds.minX) / spanX) * HEIGHT_TEX_RES) + halo,
  );
  const minRow = Math.max(0, Math.floor(((dirty.minZ - bounds.minZ) / spanZ) * HEIGHT_TEX_RES) - halo);
  const maxRow = Math.min(
    HEIGHT_TEX_RES - 1,
    Math.ceil(((dirty.maxZ - bounds.minZ) / spanZ) * HEIGHT_TEX_RES) + halo,
  );
  if (minCol > maxCol || minRow > maxRow) return false;
  const invRange = 1 / (HEIGHT_TEX_MAX - HEIGHT_TEX_MIN);
  const alphaVal = isHalf ? THREE.DataUtils.toHalfFloat(1) : 255;
  for (let r = minRow; r <= maxRow; r += 1) {
    const wz = bounds.minZ + ((r + 0.5) / HEIGHT_TEX_RES) * spanZ;
    for (let c = minCol; c <= maxCol; c += 1) {
      const wx = bounds.minX + ((c + 0.5) / HEIGHT_TEX_RES) * spanX;
      const norm = Math.max(0, Math.min(1, (sample(wx, wz) - HEIGHT_TEX_MIN) * invRange));
      const off = (r * HEIGHT_TEX_RES + c) * 4;
      rawData[off] = isHalf ? THREE.DataUtils.toHalfFloat(norm) : Math.round(norm * 255);
      rawData[off + 3] = alphaVal;
    }
  }
  heightTex.needsUpdate = true;
  return true;
}

/**
 * Mutate affected chunk `position`, `normal`, `color`, and downward `skirtMeta`
 * BufferAttributes directly in-place on the GPU. Returns the number of chunks updated.
 */
export function updateWorldTerrainChunksInPlace(params: {
  readonly chunks: Map<string, TerrainChunkNode>;
  readonly resolveSourceForChunk: (node: TerrainChunkNode) => AtlasWorldHeightfieldSource | null;
  readonly dirtyWorldBounds: AtlasWorldTerrainBounds;
}): number {
  const { chunks, resolveSourceForChunk, dirtyWorldBounds } = params;
  let updatedCount = 0;

  for (const node of chunks.values()) {
    const desc = node.descriptor;
    const { minX, minZ, maxX, maxZ } = desc.boundsWorld;
    const res = desc.resolution;
    const stepX = (maxX - minX) / res;
    const stepZ = (maxZ - minZ) / res;
    // Include 2.5-cell border pad so stitched odd border vertices and normals update cleanly.
    const pad = Math.max(stepX, stepZ) * 2.5;
    if (!boundsOverlap(desc.boundsWorld, dirtyWorldBounds, pad)) continue;

    const source = resolveSourceForChunk(node);
    if (!source) continue;
    const geom = node.geometry;
    const posAttr = geom.getAttribute('position');
    const normAttr = geom.getAttribute('normal');
    const colAttr = geom.getAttribute('color');
    if (
      !(posAttr instanceof THREE.BufferAttribute) ||
      !(normAttr instanceof THREE.BufferAttribute) ||
      !(colAttr instanceof THREE.BufferAttribute) ||
      !(posAttr.array instanceof Float32Array) ||
      !(normAttr.array instanceof Float32Array) ||
      !(colAttr.array instanceof Float32Array)
    ) {
      continue;
    }

    const posArr = posAttr.array;
    const normArr = normAttr.array;
    const colArr = colAttr.array;
    const stride = res + 1;
    const { heights } = sampleWorldChunkHeightGrid(source, desc);
    if (source.baseRelief) {
      for (let r = 0; r <= res; r += 1) {
        const wz = minZ + r * stepZ;
        for (let c = 0; c <= res; c += 1) {
          const idx = r * stride + c;
          heights[idx] = applyUrbanCoreTerracing(source, minX + c * stepX, wz, heights[idx] ?? 0);
        }
      }
    }
    const stitch = (geom.userData.stitch ?? null) as AtlasTerrainChunkEdgeStitch | null;
    if (stitch) {
      stitchChunkGridBoundaryHeights(heights, res, stitch);
    }

    const isTerraCona =
      Boolean(source.baseRelief) || source.revisionKey.startsWith(TERRA_CONA_RELIEF_REVISION_KEY);
    const lodLift = desc.lodLevel * TERRAIN_LOD_LIFT_STEP;
    const hAt = (c: number, r: number): number => {
      if (c >= 0 && c <= res && r >= 0 && r <= res) {
        return heights[r * stride + c] ?? 0;
      }
      const wx = minX + c * stepX;
      const wz = minZ + r * stepZ;
      return applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz));
    };

    for (let r = 0; r <= res; r += 1) {
      const wz = minZ + r * stepZ;
      for (let c = 0; c <= res; c += 1) {
        const wx = minX + c * stepX;
        const vIdx = r * stride + c;
        const p3 = vIdx * 3;
        let elev = hAt(c, r);
        const hL = hAt(c - 1, r);
        const hR = hAt(c + 1, r);
        const hU = hAt(c, r - 1);
        const hD = hAt(c, r + 1);
        const nx = hL - hR;
        const ny = Math.max(0.25, stepX + stepZ);
        const nz = hU - hD;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const slope = Math.hypot(nx, nz) / ny;
        const submerged = elev < source.waterLevel + 0.05;
        if (submerged && !isTerraCona) {
          elev = source.waterLevel - 14;
        }
        const col = submerged
          ? DEEP_WATER_COLOR
          : blendTerrainVertexColor(
              terrainColorAt(elev, source.waterLevel, slope),
              sampleWorldBiomeBlend(source, wx, wz),
            );
        posArr[p3 + 1] = elev + lodLift;
        normArr[p3] = nx / nLen;
        normArr[p3 + 1] = ny / nLen;
        normArr[p3 + 2] = nz / nLen;
        colArr[p3] = col.r;
        colArr[p3 + 1] = col.g;
        colArr[p3 + 2] = col.b;
      }
    }

    if (stitch && (stitch.north || stitch.south || stitch.west || stitch.east)) {
      const blendPair = (idxOut: number, idxA: number, idxB: number): void => {
        const p = idxOut * 3;
        const pa = idxA * 3;
        const pb = idxB * 3;
        const nx = 0.5 * ((normArr[pa] ?? 0) + (normArr[pb] ?? 0));
        const ny = 0.5 * ((normArr[pa + 1] ?? 1) + (normArr[pb + 1] ?? 1));
        const nz = 0.5 * ((normArr[pa + 2] ?? 0) + (normArr[pb + 2] ?? 0));
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normArr[p] = nx / nLen;
        normArr[p + 1] = ny / nLen;
        normArr[p + 2] = nz / nLen;
        colArr[p] = 0.5 * ((colArr[pa] ?? 0) + (colArr[pb] ?? 0));
        colArr[p + 1] = 0.5 * ((colArr[pa + 1] ?? 0) + (colArr[pb + 1] ?? 0));
        colArr[p + 2] = 0.5 * ((colArr[pa + 2] ?? 0) + (colArr[pb + 2] ?? 0));
      };
      if (stitch.north) {
        for (let c = 1; c < res; c += 2) blendPair(c, c - 1, c + 1);
      }
      if (stitch.south) {
        const base = res * stride;
        for (let c = 1; c < res; c += 2) blendPair(base + c, base + c - 1, base + c + 1);
      }
      if (stitch.west) {
        for (let r = 1; r < res; r += 2) blendPair(r * stride, (r - 1) * stride, (r + 1) * stride);
      }
      if (stitch.east) {
        for (let r = 1; r < res; r += 2) {
          blendPair(r * stride + res, (r - 1) * stride + res, (r + 1) * stride + res);
        }
      }
    }

    const skirtMeta = geom.userData.skirtMeta as readonly TerrainSkirtVertexMeta[] | undefined;
    if (skirtMeta) {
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

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    updatedCount += 1;
  }

  return updatedCount;
}
