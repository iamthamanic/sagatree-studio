/**
 * atlas-three-world-terrain-live-sculpt — Atlas adapter over Solavis live-sculpt GPU helpers.
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain-live-sculpt.ts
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
import {
  markSolavisTerrainGeometryUpdated,
  patchSolavisHeightTexRChannelInPlace,
  updateSolavisTerrainSkirtsInPlace,
  type SolavisTerrainSkirtVertexMeta,
} from '../../solavis-engine';
import { blendTerrainVertexColor, terrainColorAt } from './atlas-three-scene';
import { applyUrbanCoreTerracing } from './atlas-three-city-ground-palettes';
import {
  HEIGHT_TEX_MAX,
  HEIGHT_TEX_MIN,
  HEIGHT_TEX_RES,
  TERRAIN_LOD_LIFT_STEP,
  type TerrainChunkNode,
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

/** Patch only the R (elevation) and A channels of the live Atlas heightTexture via Solavis. */
export function patchHeightTexRChannelInPlace(params: {
  readonly heightTex: THREE.DataTexture | null;
  readonly heightTexBounds: AtlasWorldTerrainBounds | null;
  readonly dirtyWorldBounds: AtlasWorldTerrainBounds;
  readonly sample: (wx: number, wz: number) => number;
}): boolean {
  return patchSolavisHeightTexRChannelInPlace({
    ...params,
    heightTexRes: HEIGHT_TEX_RES,
    heightMin: HEIGHT_TEX_MIN,
    heightMax: HEIGHT_TEX_MAX,
  });
}

/**
 * Mutate affected Atlas chunk `position`, `normal`, `color`, and downward `skirtMeta`
 * BufferAttributes directly in-place on the GPU via Solavis helpers.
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
    if (stitch) stitchChunkGridBoundaryHeights(heights, res, stitch);

    const isTerraCona =
      Boolean(source.baseRelief) || source.revisionKey.startsWith(TERRA_CONA_RELIEF_REVISION_KEY);
    const lodLift = desc.lodLevel * TERRAIN_LOD_LIFT_STEP;
    const hAt = (c: number, r: number): number => {
      if (c >= 0 && c <= res && r >= 0 && r <= res) return heights[r * stride + c] ?? 0;
      const wx = minX + c * stepX;
      const wz = minZ + r * stepZ;
      return applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz));
    };

    for (let r = 0; r <= res; r += 1) {
      const wz = minZ + r * stepZ;
      for (let c = 0; c <= res; c += 1) {
        const wx = minX + c * stepX;
        const p3 = (r * stride + c) * 3;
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
        if (submerged && !isTerraCona) elev = source.waterLevel - 14;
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
      if (stitch.north) for (let c = 1; c < res; c += 2) blendPair(c, c - 1, c + 1);
      if (stitch.south) {
        const base = res * stride;
        for (let c = 1; c < res; c += 2) blendPair(base + c, base + c - 1, base + c + 1);
      }
      if (stitch.west) for (let r = 1; r < res; r += 2) blendPair(r * stride, (r - 1) * stride, (r + 1) * stride);
      if (stitch.east) for (let r = 1; r < res; r += 2) blendPair(r * stride + res, (r - 1) * stride + res, (r + 1) * stride + res);
    }

    updateSolavisTerrainSkirtsInPlace({
      posArr,
      normArr,
      colArr,
      skirtMeta: geom.userData.skirtMeta as readonly SolavisTerrainSkirtVertexMeta[] | undefined,
    });
    markSolavisTerrainGeometryUpdated({ geometry: geom, posAttr, normAttr, colAttr });
    updatedCount += 1;
  }

  return updatedCount;
}
