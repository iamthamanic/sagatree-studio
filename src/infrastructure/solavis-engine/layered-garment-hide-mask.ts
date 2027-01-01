/**
 * layered-garment-hide-mask — Non-destructive layered garment occlusion masking (CC-13, #1592).
 * Location: src/infrastructure/solavis-engine/layered-garment-hide-mask.ts
 *
 * Hides lower-layer garment triangles occluded by an active upper-layer garment (e.g.
 * `outerwear` over `top`, `boots` over `bottom`, `gloves` over `top`/`outerwear`) using a
 * uniform 3D spatial hash grid and Möller–Trumbore ray-triangle tests against the upper mesh.
 * Preserves original BufferAttribute index buffers so `restore()` / slot swaps are lossless.
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import { computeSolavisMorphSignature, evaluateSolavisMorphedRest } from './cloth-xpbd-topology';

export type SolavisGarmentLayerSlot = 'top' | 'bottom' | 'outerwear' | 'gloves' | 'boots';

export interface SolavisGarmentLayerInput {
  readonly slot: SolavisGarmentLayerSlot;
  readonly assetUrl: string;
  readonly root: THREE.Object3D;
}

export interface SolavisLayeredGarmentHideStats {
  readonly maskedMeshes: number;
  readonly hiddenTriangles: number;
  readonly totalTriangles: number;
}

interface OcclusionRule {
  readonly upper: SolavisGarmentLayerSlot;
  readonly lower: SolavisGarmentLayerSlot;
  readonly maxOutwardDist: number;
  readonly maxInwardDist: number;
  readonly inwardOriginOffset: number;
  readonly outwardOriginOffset: number;
  readonly minNormalDot: number;
  readonly openFrontPreserved: boolean;
}

const OCCLUSION_RULES: readonly OcclusionRule[] = Object.freeze([
  {
    upper: 'outerwear',
    lower: 'top',
    maxOutwardDist: 0.085,
    maxInwardDist: 0.020,
    outwardOriginOffset: 0.012,
    inwardOriginOffset: 0.012,
    minNormalDot: 0.15,
    openFrontPreserved: true,
  },
  {
    upper: 'boots',
    lower: 'bottom',
    maxOutwardDist: 0.075,
    maxInwardDist: 0.018,
    outwardOriginOffset: 0.010,
    inwardOriginOffset: 0.010,
    minNormalDot: 0.15,
    openFrontPreserved: false,
  },
  {
    upper: 'gloves',
    lower: 'top',
    maxOutwardDist: 0.055,
    maxInwardDist: 0.015,
    outwardOriginOffset: 0.008,
    inwardOriginOffset: 0.008,
    minNormalDot: 0.10,
    openFrontPreserved: false,
  },
  {
    upper: 'gloves',
    lower: 'outerwear',
    maxOutwardDist: 0.055,
    maxInwardDist: 0.015,
    outwardOriginOffset: 0.008,
    inwardOriginOffset: 0.008,
    minNormalDot: 0.10,
    openFrontPreserved: false,
  },
]);

const CELL_SIZE = 0.03;
const MAX_CACHED_MASKS = 24;
const EPS = 1e-6;

interface MeshIndexState {
  readonly mesh: THREE.Mesh;
  readonly sourceGeometry: THREE.BufferGeometry;
  readonly ownedGeometry: THREE.BufferGeometry | null;
  readonly activeGeometry: THREE.BufferGeometry;
  readonly originalIndex: THREE.BufferAttribute;
  readonly workingIndex: THREE.BufferAttribute;
  readonly totalTriangles: number;
  lastKey: string;
  lastHiddenCount: number;
}

interface UpperTriSoup {
  /** Packed vertices [x0,y0,z0, x1,y1,z1, x2,y2,z2] per triangle (9 floats). */
  readonly tris: Float32Array;
  /** Packed unit face normals [nx,ny,nz] per triangle (3 floats). */
  readonly normals: Float32Array;
  readonly triCount: number;
  readonly grid: Map<string, number[]>;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

function cellKey(ix: number, iy: number, iz: number): string {
  return `${ix},${iy},${iz}`;
}

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!obj.visible || !(obj instanceof THREE.Mesh)) return;
    if ((obj.userData as { solavisOutline?: boolean } | undefined)?.solavisOutline) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos || pos.count < 3) return;
    out.push(obj);
  });
  return out;
}

function readPristineBasePositions(geom: THREE.BufferGeometry): Float32Array {
  const pos = geom.getAttribute('position');
  const expectedLen = pos.count * 3;
  const cached = (geom.userData as { solavisRestPositions?: unknown } | undefined)?.solavisRestPositions;
  if (cached instanceof Float32Array && cached.length === expectedLen) {
    return cached;
  }
  const basePos = new Float32Array(expectedLen);
  for (let i = 0; i < pos.count; i += 1) {
    basePos[i * 3] = pos.getX(i);
    basePos[i * 3 + 1] = pos.getY(i);
    basePos[i * 3 + 2] = pos.getZ(i);
  }
  return basePos;
}

function getBindMatrix(mesh: THREE.Mesh, root: THREE.Object3D): THREE.Matrix4 {
  const out = new THREE.Matrix4();
  const chain: THREE.Object3D[] = [];
  let cur: THREE.Object3D | null = mesh;
  while (cur && cur !== root) {
    chain.push(cur);
    cur = cur.parent;
  }
  if (cur !== root) {
    mesh.updateWorldMatrix(true, false);
    root.updateWorldMatrix(true, false);
    out.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
    return out;
  }
  out.identity();
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const node = chain[i];
    node.updateMatrix();
    out.multiply(node.matrix);
  }
  return out;
}

function buildUpperTriSoup(upperRoots: readonly THREE.Object3D[]): UpperTriSoup {
  const triChunks: number[] = [];
  const nrmChunks: number[] = [];
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const root of upperRoots) {
    const meshes = collectMeshes(root);
    for (const mesh of meshes) {
      const pos = mesh.geometry.getAttribute('position');
      const idx = mesh.geometry.getIndex();
      const mat = getBindMatrix(mesh, root);
      const vCount = pos.count;
      const basePos = readPristineBasePositions(mesh.geometry);
      const morphedPos = new Float32Array(vCount * 3);
      evaluateSolavisMorphedRest(basePos, mesh, morphedPos);
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(vCount / 3);
      for (let t = 0; t < triCount; t += 1) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        p0.set(morphedPos[i0 * 3], morphedPos[i0 * 3 + 1], morphedPos[i0 * 3 + 2]).applyMatrix4(mat);
        p1.set(morphedPos[i1 * 3], morphedPos[i1 * 3 + 1], morphedPos[i1 * 3 + 2]).applyMatrix4(mat);
        p2.set(morphedPos[i2 * 3], morphedPos[i2 * 3 + 1], morphedPos[i2 * 3 + 2]).applyMatrix4(mat);
        e1.subVectors(p1, p0);
        e2.subVectors(p2, p0);
        fn.crossVectors(e1, e2);
        const flen = fn.length();
        if (flen < 1e-8) continue;
        fn.multiplyScalar(1 / flen);

        triChunks.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        nrmChunks.push(fn.x, fn.y, fn.z);

        const tx0 = Math.min(p0.x, p1.x, p2.x);
        const tx1 = Math.max(p0.x, p1.x, p2.x);
        const ty0 = Math.min(p0.y, p1.y, p2.y);
        const ty1 = Math.max(p0.y, p1.y, p2.y);
        const tz0 = Math.min(p0.z, p1.z, p2.z);
        const tz1 = Math.max(p0.z, p1.z, p2.z);
        if (tx0 < minX) minX = tx0;
        if (tx1 > maxX) maxX = tx1;
        if (ty0 < minY) minY = ty0;
        if (ty1 > maxY) maxY = ty1;
        if (tz0 < minZ) minZ = tz0;
        if (tz1 > maxZ) maxZ = tz1;
      }
    }
  }

  const triCount = Math.floor(nrmChunks.length / 3);
  const tris = new Float32Array(triChunks);
  const normals = new Float32Array(nrmChunks);
  const grid = new Map<string, number[]>();

  for (let t = 0; t < triCount; t += 1) {
    const o = t * 9;
    const x0 = Math.floor(Math.min(tris[o], tris[o + 3], tris[o + 6]) / CELL_SIZE);
    const x1 = Math.floor(Math.max(tris[o], tris[o + 3], tris[o + 6]) / CELL_SIZE);
    const y0 = Math.floor(Math.min(tris[o + 1], tris[o + 4], tris[o + 7]) / CELL_SIZE);
    const y1 = Math.floor(Math.max(tris[o + 1], tris[o + 4], tris[o + 7]) / CELL_SIZE);
    const z0 = Math.floor(Math.min(tris[o + 2], tris[o + 5], tris[o + 8]) / CELL_SIZE);
    const z1 = Math.floor(Math.max(tris[o + 2], tris[o + 5], tris[o + 8]) / CELL_SIZE);
    for (let ix = x0; ix <= x1; ix += 1) {
      for (let iy = y0; iy <= y1; iy += 1) {
        for (let iz = z0; iz <= z1; iz += 1) {
          const k = cellKey(ix, iy, iz);
          let list = grid.get(k);
          if (!list) {
            list = [];
            grid.set(k, list);
          }
          list.push(t);
        }
      }
    }
  }

  return { tris, normals, triCount, grid, minX, maxX, minY, maxY, minZ, maxZ };
}

function rayIntersectsTri(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  tris: Float32Array,
  triIdx: number,
  maxDist: number,
): boolean {
  const o = triIdx * 9;
  const v0x = tris[o];
  const v0y = tris[o + 1];
  const v0z = tris[o + 2];
  const e1x = tris[o + 3] - v0x;
  const e1y = tris[o + 4] - v0y;
  const e1z = tris[o + 5] - v0z;
  const e2x = tris[o + 6] - v0x;
  const e2y = tris[o + 7] - v0y;
  const e2z = tris[o + 8] - v0z;

  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -EPS && det < EPS) return false;
  const invDet = 1 / det;

  const tx = ox - v0x;
  const ty = oy - v0y;
  const tz = oz - v0z;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -0.002 || u > 1.002) return false;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < -0.002 || u + v > 1.004) return false;

  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t >= 0 && t <= maxDist;
}

function rayHitsUpperSoup(
  soup: UpperTriSoup,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  checkNormalDot: number,
  refNx: number,
  refNy: number,
  refNz: number,
  visited: Int32Array,
  stamp: number,
): boolean {
  const ex = ox + dx * maxDist;
  const ey = oy + dy * maxDist;
  const ez = oz + dz * maxDist;
  const x0 = Math.floor(Math.min(ox, ex) / CELL_SIZE);
  const x1 = Math.floor(Math.max(ox, ex) / CELL_SIZE);
  const y0 = Math.floor(Math.min(oy, ey) / CELL_SIZE);
  const y1 = Math.floor(Math.max(oy, ey) / CELL_SIZE);
  const z0 = Math.floor(Math.min(oz, ez) / CELL_SIZE);
  const z1 = Math.floor(Math.max(oz, ez) / CELL_SIZE);

  for (let ix = x0; ix <= x1; ix += 1) {
    for (let iy = y0; iy <= y1; iy += 1) {
      for (let iz = z0; iz <= z1; iz += 1) {
        const bucket = soup.grid.get(cellKey(ix, iy, iz));
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b += 1) {
          const ti = bucket[b];
          if (visited[ti] === stamp) continue;
          visited[ti] = stamp;
          if (checkNormalDot > -1) {
            const no = ti * 3;
            const dot =
              Math.abs(soup.normals[no] * refNx + soup.normals[no + 1] * refNy + soup.normals[no + 2] * refNz);
            if (dot < checkNormalDot) continue;
          }
          if (rayIntersectsTri(ox, oy, oz, dx, dy, dz, soup.tris, ti, maxDist)) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function ensureVertexNormals(mesh: THREE.Mesh, mat: THREE.Matrix4, count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const nAttr = mesh.geometry.getAttribute('normal');
  const nMat = new THREE.Matrix3().getNormalMatrix(mat);
  const v = new THREE.Vector3();
  if (nAttr) {
    for (let i = 0; i < count; i += 1) {
      v.fromBufferAttribute(nAttr, i).applyMatrix3(nMat);
      const len = v.length();
      if (len > 1e-6) {
        out[i * 3] = v.x / len;
        out[i * 3 + 1] = v.y / len;
        out[i * 3 + 2] = v.z / len;
      } else {
        out[i * 3 + 2] = 1;
      }
    }
    return out;
  }
  const pos = mesh.geometry.getAttribute('position');
  const idx = mesh.geometry.getIndex();
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(count / 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();
  for (let t = 0; t < triCount; t += 1) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(mat);
    b.fromBufferAttribute(pos, i1).applyMatrix4(mat);
    c.fromBufferAttribute(pos, i2).applyMatrix4(mat);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    fn.crossVectors(e1, e2);
    for (const k of [i0, i1, i2]) {
      out[k * 3] += fn.x;
      out[k * 3 + 1] += fn.y;
      out[k * 3 + 2] += fn.z;
    }
  }
  for (let i = 0; i < count; i += 1) {
    const l = Math.hypot(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
    if (l > 1e-6) {
      out[i * 3] /= l;
      out[i * 3 + 1] /= l;
      out[i * 3 + 2] /= l;
    } else {
      out[i * 3 + 2] = 1;
    }
  }
  return out;
}

export class SolavisLayeredGarmentHideMaskController {
  private readonly meshStates = new Map<THREE.Mesh, MeshIndexState>();
  private readonly cache = new Map<string, Uint16Array | Uint32Array>();
  private disposed = false;

  private releaseState(state: MeshIndexState): void {
    if (state.ownedGeometry) {
      if (state.mesh.geometry === state.ownedGeometry) {
        state.mesh.geometry = state.sourceGeometry;
      }
      state.ownedGeometry.dispose();
    } else if (state.lastKey !== 'none' && state.mesh.geometry === state.activeGeometry) {
      state.activeGeometry.setIndex(state.originalIndex);
      state.activeGeometry.setDrawRange(0, Infinity);
    }
    state.lastKey = 'none';
    state.lastHiddenCount = 0;
  }

  private getOrCreateState(mesh: THREE.Mesh): MeshIndexState | null {
    const existing = this.meshStates.get(mesh);
    if (existing && mesh.geometry === existing.activeGeometry) return existing;
    if (existing) {
      this.releaseState(existing);
      this.meshStates.delete(mesh);
    }
    const sourceGeom = mesh.geometry;
    const pos = sourceGeom.getAttribute('position');
    if (!pos || pos.count < 3) return null;
    const clothOwned =
      (mesh.userData as { solavisClothOwnedGeometry?: THREE.BufferGeometry } | undefined)
        ?.solavisClothOwnedGeometry === sourceGeom;
    // Clone non-cloth geometries so shared LRU template geometries are never mutated.
    const ownedGeom = clothOwned ? null : sourceGeom.clone();
    const activeGeom = ownedGeom ?? sourceGeom;
    if (ownedGeom) mesh.geometry = ownedGeom;
    let orig = activeGeom.getIndex();
    if (!orig) {
      const seq =
        pos.count > 65535
          ? new Uint32Array(pos.count)
          : new Uint16Array(pos.count);
      for (let i = 0; i < pos.count; i += 1) seq[i] = i;
      orig = new THREE.BufferAttribute(seq, 1);
      activeGeom.setIndex(orig);
    }
    const workArr =
      orig.array instanceof Uint32Array
        ? new Uint32Array(orig.array.length)
        : new Uint16Array(orig.array.length);
    workArr.set(orig.array as Uint16Array | Uint32Array);
    const state: MeshIndexState = {
      mesh,
      sourceGeometry: sourceGeom,
      ownedGeometry: ownedGeom,
      activeGeometry: activeGeom,
      originalIndex: orig,
      workingIndex: new THREE.BufferAttribute(workArr, 1),
      totalTriangles: Math.floor(orig.count / 3),
      lastKey: 'none',
      lastHiddenCount: 0,
    };
    this.meshStates.set(mesh, state);
    return state;
  }

  private setCache(key: string, data: Uint16Array | Uint32Array): void {
    this.cache.set(key, data);
    if (this.cache.size > MAX_CACHED_MASKS) {
      const oldest = this.cache.keys().next().value;
      if (typeof oldest === 'string') this.cache.delete(oldest);
    }
  }

  private computeMaskedIndices(
    lowerMesh: THREE.Mesh,
    lowerRoot: THREE.Object3D,
    state: MeshIndexState,
    rules: readonly { rule: OcclusionRule; soup: UpperTriSoup }[],
  ): Uint16Array | Uint32Array {
    const pos = lowerMesh.geometry.getAttribute('position');
    const vertCount = pos.count;
    const mat = getBindMatrix(lowerMesh, lowerRoot);
    const basePos = readPristineBasePositions(state.sourceGeometry);
    const morphedPos = new Float32Array(vertCount * 3);
    evaluateSolavisMorphedRest(basePos, lowerMesh, morphedPos);
    const worldPos = new Float32Array(vertCount * 3);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < vertCount; i += 1) {
      tmp.set(morphedPos[i * 3], morphedPos[i * 3 + 1], morphedPos[i * 3 + 2]).applyMatrix4(mat);
      worldPos[i * 3] = tmp.x;
      worldPos[i * 3 + 1] = tmp.y;
      worldPos[i * 3 + 2] = tmp.z;
    }
    const norms = ensureVertexNormals(lowerMesh, mat, vertCount);
    const hidden = new Uint8Array(vertCount);
    const maxTris = rules.reduce((acc, r) => Math.max(acc, r.soup.triCount), 1);
    const visited = new Int32Array(maxTris);
    let stamp = 0;

    const isPointOccluded = (
      px: number,
      py: number,
      pz: number,
      nx: number,
      ny: number,
      nz: number,
    ): boolean => {
      for (let r = 0; r < rules.length; r += 1) {
        const { rule, soup } = rules[r];
        if (soup.triCount === 0) continue;
        // Quick AABB reject per rule.
        const pad = rule.maxOutwardDist;
        if (
          px < soup.minX - pad || px > soup.maxX + pad ||
          py < soup.minY - pad || py > soup.maxY + pad ||
          pz < soup.minZ - pad || pz > soup.maxZ + pad
        ) {
          continue;
        }
        // Check outward ray (vertex sits strictly beneath upper layer).
        stamp += 1;
        if (
          rayHitsUpperSoup(
            soup,
            px - nx * rule.outwardOriginOffset,
            py - ny * rule.outwardOriginOffset,
            pz - nz * rule.outwardOriginOffset,
            nx,
            ny,
            nz,
            rule.maxOutwardDist + rule.outwardOriginOffset,
            -2,
            nx,
            ny,
            nz,
            visited,
            stamp,
          )
        ) {
          return true;
        }
        // Check short inward ray (catches minor 1-8 mm poke-throughs of lower layer over upper).
        stamp += 1;
        if (
          rayHitsUpperSoup(
            soup,
            px + nx * rule.inwardOriginOffset,
            py + ny * rule.inwardOriginOffset,
            pz + nz * rule.inwardOriginOffset,
            -nx,
            -ny,
            -nz,
            rule.maxInwardDist + rule.inwardOriginOffset,
            rule.minNormalDot,
            nx,
            ny,
            nz,
            visited,
            stamp,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    for (let i = 0; i < vertCount; i += 1) {
      const o = i * 3;
      if (isPointOccluded(worldPos[o], worldPos[o + 1], worldPos[o + 2], norms[o], norms[o + 1], norms[o + 2])) {
        hidden[i] = 1;
      }
    }

    const src = state.originalIndex.array;
    const triCount = state.totalTriangles;
    const kept: number[] = [];
    for (let t = 0; t < triCount; t += 1) {
      const i = t * 3;
      const a = src[i];
      const b = src[i + 1];
      const c = src[i + 2];
      const hSum = hidden[a] + hidden[b] + hidden[c];
      if (hSum === 3) continue;
      if (hSum >= 2) {
        const cx = (worldPos[a * 3] + worldPos[b * 3] + worldPos[c * 3]) / 3;
        const cy = (worldPos[a * 3 + 1] + worldPos[b * 3 + 1] + worldPos[c * 3 + 1]) / 3;
        const cz = (worldPos[a * 3 + 2] + worldPos[b * 3 + 2] + worldPos[c * 3 + 2]) / 3;
        const nx = norms[a * 3] + norms[b * 3] + norms[c * 3];
        const ny = norms[a * 3 + 1] + norms[b * 3 + 1] + norms[c * 3 + 1];
        const nz = norms[a * 3 + 2] + norms[b * 3 + 2] + norms[c * 3 + 2];
        const nl = Math.hypot(nx, ny, nz) || 1;
        if (isPointOccluded(cx, cy, cz, nx / nl, ny / nl, nz / nl)) continue;
      }
      kept.push(a, b, c);
    }
    return state.originalIndex.array instanceof Uint32Array
      ? new Uint32Array(kept)
      : new Uint16Array(kept);
  }

  /** Apply occlusion masks across all currently visible modular garment layers. */
  apply(layers: readonly SolavisGarmentLayerInput[]): SolavisLayeredGarmentHideStats {
    if (this.disposed) {
      return { maskedMeshes: 0, hiddenTriangles: 0, totalTriangles: 0 };
    }
    const bySlot = new Map<SolavisGarmentLayerSlot, SolavisGarmentLayerInput[]>();
    for (const layer of layers) {
      if (!layer.root.visible) continue;
      const list = bySlot.get(layer.slot) ?? [];
      list.push(layer);
      bySlot.set(layer.slot, list);
    }

    const activeLowerMeshes = new Set<THREE.Mesh>();
    const soupCache = new Map<string, UpperTriSoup>();

    const rootSignature = (item: SolavisGarmentLayerInput): string => {
      const ms = collectMeshes(item.root);
      const part = ms.map((m) => `${m.geometry.uuid}:${computeSolavisMorphSignature(m)}`).join('|');
      return `${item.assetUrl}@${part}`;
    };

    const getSoup = (slot: SolavisGarmentLayerSlot, items: readonly SolavisGarmentLayerInput[]): UpperTriSoup => {
      const key = `${slot}:${items.map(rootSignature).sort().join('|')}`;
      const hit = soupCache.get(key);
      if (hit) return hit;
      const built = buildUpperTriSoup(items.map((it) => it.root));
      soupCache.set(key, built);
      return built;
    };

    const rulesByLower = new Map<SolavisGarmentLayerSlot, { rule: OcclusionRule; upperItems: readonly SolavisGarmentLayerInput[] }[]>();
    for (const rule of OCCLUSION_RULES) {
      const upperItems = bySlot.get(rule.upper);
      const lowerItems = bySlot.get(rule.lower);
      if (!upperItems?.length || !lowerItems?.length) continue;
      const list = rulesByLower.get(rule.lower) ?? [];
      list.push({ rule, upperItems });
      rulesByLower.set(rule.lower, list);
    }

    // Restore & release removed/unoccluded meshes FIRST before mutating any new active mesh state.
    for (const [lowerSlot] of rulesByLower.entries()) {
      for (const lowerItem of bySlot.get(lowerSlot) ?? []) {
        for (const mesh of collectMeshes(lowerItem.root)) activeLowerMeshes.add(mesh);
      }
    }
    for (const [mesh, state] of [...this.meshStates.entries()]) {
      if (!activeLowerMeshes.has(mesh)) {
        this.releaseState(state);
        this.meshStates.delete(mesh);
      }
    }

    let maskedMeshes = 0;
    let hiddenTriangles = 0;
    let totalTriangles = 0;

    for (const [lowerSlot, ruleEntries] of rulesByLower.entries()) {
      const lowerItems = bySlot.get(lowerSlot) ?? [];
      const upperKeyPart = ruleEntries
        .map((re) => `${re.rule.upper}=[${re.upperItems.map(rootSignature).sort().join(',')}]`)
        .join(';');

      for (const lowerItem of lowerItems) {
        const meshes = collectMeshes(lowerItem.root);
        for (let mi = 0; mi < meshes.length; mi += 1) {
          const mesh = meshes[mi];
          const state = this.getOrCreateState(mesh);
          if (!state) continue;
          const lowerMorphSig = computeSolavisMorphSignature(mesh);
          const cacheKey = `${lowerItem.assetUrl}#${mi}@${state.sourceGeometry.uuid}:${lowerMorphSig}<<${upperKeyPart}`;
          if (state.lastKey !== cacheKey) {
            let masked = this.cache.get(cacheKey);
            if (masked) {
              // Refresh LRU recency.
              this.cache.delete(cacheKey);
              this.cache.set(cacheKey, masked);
            } else {
              const builtRules = ruleEntries.map((re) => ({
                rule: re.rule,
                soup: getSoup(re.rule.upper, re.upperItems),
              }));
              masked = this.computeMaskedIndices(mesh, lowerItem.root, state, builtRules);
              this.setCache(cacheKey, masked);
            }
            const dst = state.workingIndex.array as Uint16Array | Uint32Array;
            dst.set(masked);
            state.workingIndex.needsUpdate = true;
            state.activeGeometry.setIndex(state.workingIndex);
            state.activeGeometry.setDrawRange(0, masked.length);
            state.lastKey = cacheKey;
            state.lastHiddenCount = state.totalTriangles - Math.floor(masked.length / 3);
          }
          totalTriangles += state.totalTriangles;
          hiddenTriangles += state.lastHiddenCount;
          if (state.lastHiddenCount > 0) maskedMeshes += 1;
        }
      }
    }

    return { maskedMeshes, hiddenTriangles, totalTriangles };
  }

  /** Restore and release tracked lower-layer meshes belonging to an unmounted slot root. */
  releaseRoot(root: THREE.Object3D): void {
    const owned = new Set<THREE.Object3D>();
    root.traverse((obj) => owned.add(obj));
    for (const [mesh, state] of [...this.meshStates.entries()]) {
      if (owned.has(mesh)) {
        this.releaseState(state);
        this.meshStates.delete(mesh);
      }
    }
  }

  getStats(): SolavisLayeredGarmentHideStats {
    let maskedMeshes = 0;
    let hiddenTriangles = 0;
    let totalTriangles = 0;
    for (const state of this.meshStates.values()) {
      if (state.lastKey === 'none') continue;
      totalTriangles += state.totalTriangles;
      hiddenTriangles += state.lastHiddenCount;
      if (state.lastHiddenCount > 0) maskedMeshes += 1;
    }
    return { maskedMeshes, hiddenTriangles, totalTriangles };
  }

  restore(): void {
    for (const state of this.meshStates.values()) {
      this.releaseState(state);
    }
    this.meshStates.clear();
  }

  reset(): void {
    this.restore();
    this.cache.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
  }
}
