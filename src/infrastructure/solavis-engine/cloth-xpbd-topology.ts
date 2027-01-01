/**
 * cloth-xpbd-topology — Reduced handle-cage & XPBD constraint builder (CC-12, #1588).
 * Location: src/infrastructure/solavis-engine/cloth-xpbd-topology.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';

export const SOLAVIS_CLOTH_PIN_EPS = 1e-4;
const PIN_EPS = SOLAVIS_CLOTH_PIN_EPS;
const MIN_SIM_HANDLES = 8;
const MAX_SIM_HANDLES = 4096;

export interface SolavisClothHandleTopology {
  readonly nodeCount: number;
  readonly repVerts: Int32Array;
  readonly vertToNode: Int32Array;
  readonly nodeRestPos: Float32Array;
  readonly nodeRestNorm: Float32Array;
  readonly nodeMask: Float32Array;
  readonly pinnedVerts: Int32Array;
  readonly freeVerts: Int32Array;
  readonly distPairs: Int32Array;
  readonly distRest: Float32Array;
  readonly bendPairs: Int32Array;
  readonly bendRest: Float32Array;
  readonly tetherPairs: Int32Array;
  readonly tetherMaxLen: Float32Array;
  readonly transferIdx: Int32Array;
  readonly transferW: Float32Array;
}

function edgeKeyDynamic(a: number, b: number, stride: number): number {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return lo * stride + hi;
}

function posWeldKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
}

export function sanitizeMaxSimHandles(raw: number | undefined): number {
  const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : 160;
  return Math.min(MAX_SIM_HANDLES, Math.max(MIN_SIM_HANDLES, Math.floor(v)));
}

export function clampFinite(v: number | undefined, fallback: number, lo: number, hi: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return n < lo ? lo : n > hi ? hi : n;
}

export function sanitizeVec3(
  v: readonly [number, number, number] | undefined,
  fb: readonly [number, number, number],
): readonly [number, number, number] {
  if (!v) return Object.freeze([fb[0], fb[1], fb[2]]) as readonly [number, number, number];
  return Object.freeze([
    clampFinite(v[0], fb[0], -100, 100),
    clampFinite(v[1], fb[1], -100, 100),
    clampFinite(v[2], fb[2], -100, 100),
  ]) as readonly [number, number, number];
}

export function invertRowMajor3x3Into(m: Float32Array, o: number, out: Float32Array, oo: number): void {
  const a00 = m[o], a01 = m[o + 1], a02 = m[o + 2];
  const a10 = m[o + 3], a11 = m[o + 4], a12 = m[o + 5];
  const a20 = m[o + 6], a21 = m[o + 7], a22 = m[o + 8];
  const b00 = a11 * a22 - a12 * a21;
  const b01 = a02 * a21 - a01 * a22;
  const b02 = a01 * a12 - a02 * a11;
  const det = a00 * b00 + a10 * b01 + a20 * b02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-10) {
    out[oo] = 1; out[oo + 1] = 0; out[oo + 2] = 0;
    out[oo + 3] = 0; out[oo + 4] = 1; out[oo + 5] = 0;
    out[oo + 6] = 0; out[oo + 7] = 0; out[oo + 8] = 1;
    return;
  }
  const inv = 1 / det;
  out[oo] = b00 * inv;
  out[oo + 1] = b01 * inv;
  out[oo + 2] = b02 * inv;
  out[oo + 3] = (a12 * a20 - a10 * a22) * inv;
  out[oo + 4] = (a00 * a22 - a02 * a20) * inv;
  out[oo + 5] = (a02 * a10 - a00 * a12) * inv;
  out[oo + 6] = (a10 * a21 - a11 * a20) * inv;
  out[oo + 7] = (a01 * a20 - a00 * a21) * inv;
  out[oo + 8] = (a00 * a11 - a01 * a10) * inv;
}

export function buildSolavisClothHandleTopology(
  restPos: Float32Array,
  restNorm: Float32Array,
  indices: ArrayLike<number> | null,
  triCount: number,
  mask: Float32Array,
  maxSimHandles: number,
): SolavisClothHandleTopology {
  const vCount = Math.min(
    mask.length,
    Math.floor(restPos.length / 3),
    Math.floor(restNorm.length / 3),
  );
  const maxValidTris = indices ? Math.floor(indices.length / 3) : Math.floor(vCount / 3);
  const safeTriCount = Math.min(Math.max(0, Math.floor(triCount)), maxValidTris);

  const isFree = new Uint8Array(vCount);
  const pinnedList: number[] = [];
  const freeList: number[] = [];
  for (let i = 0; i < vCount; i += 1) {
    const o = i * 3;
    const finite =
      Number.isFinite(restPos[o]) && Number.isFinite(restPos[o + 1]) && Number.isFinite(restPos[o + 2]);
    if (finite && mask[i] > PIN_EPS) {
      isFree[i] = 1;
      freeList.push(i);
    } else {
      pinnedList.push(i);
    }
  }
  const pinnedVerts = Int32Array.from(pinnedList);
  const freeVerts = Int32Array.from(freeList);
  const vertToNode = new Int32Array(vCount).fill(-1);

  if (freeList.length === 0) {
    const emptyI = new Int32Array(0);
    const emptyF = new Float32Array(0);
    return {
      nodeCount: 0, repVerts: emptyI, vertToNode,
      nodeRestPos: emptyF, nodeRestNorm: emptyF, nodeMask: emptyF,
      pinnedVerts, freeVerts,
      distPairs: emptyI, distRest: emptyF,
      bendPairs: emptyI, bendRest: emptyF,
      tetherPairs: emptyI, tetherMaxLen: emptyF,
      transferIdx: emptyI, transferW: emptyF,
    };
  }

  const isValidTriIdx = (idx: number): boolean =>
    Number.isInteger(idx) && idx >= 0 && idx < vCount;

  // Mark pinned boundary verts sharing a triangle with any free vertex
  const isBoundaryPin = new Uint8Array(vCount);
  const activeFlags = new Uint8Array(vCount);
  for (let i = 0; i < freeList.length; i += 1) activeFlags[freeList[i]] = 1;
  for (let t = 0; t < safeTriCount; t += 1) {
    const a = indices ? indices[t * 3] : t * 3;
    const b = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const c = indices ? indices[t * 3 + 2] : t * 3 + 2;
    if (!isValidTriIdx(a) || !isValidTriIdx(b) || !isValidTriIdx(c)) continue;
    if (isFree[a] || isFree[b] || isFree[c]) {
      if (!isFree[a]) { isBoundaryPin[a] = 1; activeFlags[a] = 1; }
      if (!isFree[b]) { isBoundaryPin[b] = 1; activeFlags[b] = 1; }
      if (!isFree[c]) { isBoundaryPin[c] = 1; activeFlags[c] = 1; }
    }
  }

  const activeVerts: number[] = [];
  for (let i = 0; i < vCount; i += 1) {
    if (activeFlags[i]) activeVerts.push(i);
  }

  // Group coincident UV-seam/unindexed positions first so seams never rip open.
  const weldMap = new Map<string, number[]>();
  for (let i = 0; i < activeVerts.length; i += 1) {
    const vi = activeVerts[i];
    const o = vi * 3;
    if (!Number.isFinite(restPos[o]) || !Number.isFinite(restPos[o + 1]) || !Number.isFinite(restPos[o + 2])) {
      continue;
    }
    const pinBit = isFree[vi] ? 'F' : 'P';
    const wk = `${pinBit}:${posWeldKey(restPos[o], restPos[o + 1], restPos[o + 2])}`;
    let group = weldMap.get(wk);
    if (!group) {
      group = [];
      weldMap.set(wk, group);
    }
    group.push(vi);
  }
  const weldGroups = Array.from(weldMap.values());

  const cap = sanitizeMaxSimHandles(maxSimHandles);
  const repList: number[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < weldGroups.length; i += 1) {
    const o = weldGroups[i][0] * 3;
    const x = restPos[o];
    const y = restPos[o + 1];
    const z = restPos[o + 2];
    if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }
  const spanX = Number.isFinite(maxX - minX) ? Math.max(1e-4, maxX - minX) : 1;
  const spanY = Number.isFinite(maxY - minY) ? Math.max(1e-4, maxY - minY) : 1;
  const spanZ = Number.isFinite(maxZ - minZ) ? Math.max(1e-4, maxZ - minZ) : 1;
  let transferEps = 0.015;

  if (weldGroups.length <= cap) {
    for (let i = 0; i < weldGroups.length; i += 1) {
      const members = weldGroups[i];
      repList.push(members[0]);
      for (let j = 0; j < members.length; j += 1) vertToNode[members[j]] = i;
    }
    transferEps = Math.max(0.005, Math.min(0.04, Math.hypot(spanX, spanY, spanZ) * 0.02));
  } else {
    // Aspect-aware voxel clustering supporting caps < 128 and flat 2D sheets up to `cap`.
    const clusterWithGrid = (gx: number, gy: number, gz: number): Map<string, number[]> => {
      const cells = new Map<string, number[]>();
      for (let i = 0; i < weldGroups.length; i += 1) {
        const members = weldGroups[i];
        const o = members[0] * 3;
        const ix = Math.max(0, Math.min(gx - 1, Math.floor(((restPos[o] - minX) / spanX) * gx)));
        const iy = Math.max(0, Math.min(gy - 1, Math.floor(((restPos[o + 1] - minY) / spanY) * gy)));
        const iz = Math.max(0, Math.min(gz - 1, Math.floor(((restPos[o + 2] - minZ) / spanZ) * gz)));
        const pinBit = isBoundaryPin[members[0]] ? 1 : 0;
        const key = `${pinBit}:${ix}:${iy}:${iz}`;
        let list = cells.get(key);
        if (!list) { list = []; cells.set(key, list); }
        for (let m = 0; m < members.length; m += 1) list.push(members[m]);
      }
      return cells;
    };

    const maxSpan = Math.max(spanX, spanY, spanZ);
    const activeDims = (spanX > 0.02 * maxSpan ? 1 : 0) + (spanY > 0.02 * maxSpan ? 1 : 0) + (spanZ > 0.02 * maxSpan ? 1 : 0);
    const baseRes = activeDims <= 2 ? Math.max(2, Math.floor(Math.sqrt(cap * 0.8))) : Math.max(2, Math.floor(Math.cbrt(cap * 0.8)));
    let bestCells = clusterWithGrid(1, 2, 1);
    let bestCellSpan = Math.max(spanX, spanY * 0.5, spanZ);
    for (let res = 2; res <= Math.max(4, Math.min(20, baseRes + 4)); res += 1) {
      const gx = spanX > 0.02 * maxSpan ? Math.max(1, Math.round(res * (spanX / maxSpan))) : 1;
      const gy = spanY > 0.02 * maxSpan ? Math.max(1, Math.round(res * (spanY / maxSpan))) : 1;
      const gz = spanZ > 0.02 * maxSpan ? Math.max(1, Math.round(res * (spanZ / maxSpan))) : 1;
      const candidate = clusterWithGrid(gx, gy, gz);
      if (candidate.size <= cap) {
        bestCells = candidate;
        bestCellSpan = Math.max(spanX / gx, spanY / gy, spanZ / gz);
      } else {
        break;
      }
    }
    transferEps = Math.max(0.005, Math.min(0.06, bestCellSpan * 0.35));
    const sortedKeys = Array.from(bestCells.keys()).sort();
    for (const k of sortedKeys) {
      const members = bestCells.get(k);
      if (!members || members.length === 0) continue;
      let cx = 0; let cy = 0; let cz = 0;
      for (let j = 0; j < members.length; j += 1) {
        const o = members[j] * 3;
        cx += restPos[o]; cy += restPos[o + 1]; cz += restPos[o + 2];
      }
      cx /= members.length; cy /= members.length; cz /= members.length;
      let bestV = members[0];
      let bestD = Number.POSITIVE_INFINITY;
      for (let j = 0; j < members.length; j += 1) {
        const vi = members[j];
        const o = vi * 3;
        const dx = restPos[o] - cx; const dy = restPos[o + 1] - cy; const dz = restPos[o + 2] - cz;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) { bestD = d; bestV = vi; }
      }
      const nodeIdx = repList.length;
      repList.push(bestV);
      for (let j = 0; j < members.length; j += 1) vertToNode[members[j]] = nodeIdx;
    }
  }

  const nodeCount = repList.length;
  const repVerts = Int32Array.from(repList);
  const nodeRestPos = new Float32Array(nodeCount * 3);
  const nodeRestNorm = new Float32Array(nodeCount * 3);
  const nodeMask = new Float32Array(nodeCount);
  const pinnedNodes: number[] = [];
  const freeNodes: number[] = [];

  for (let i = 0; i < nodeCount; i += 1) {
    const vi = repVerts[i];
    const o = vi * 3;
    const no = i * 3;
    nodeRestPos[no] = restPos[o];
    nodeRestPos[no + 1] = restPos[o + 1];
    nodeRestPos[no + 2] = restPos[o + 2];
    let nx = restNorm[o];
    let ny = restNorm[o + 1];
    let nz = restNorm[o + 2];
    const nLen = Math.hypot(nx, ny, nz);
    if (Number.isFinite(nLen) && nLen > 1e-6) {
      nx /= nLen; ny /= nLen; nz /= nLen;
    } else {
      nx = 0; ny = 0; nz = 1;
    }
    nodeRestNorm[no] = nx; nodeRestNorm[no + 1] = ny; nodeRestNorm[no + 2] = nz;
    nodeMask[i] = isFree[vi] ? mask[vi] : 0;
    if (nodeMask[i] > PIN_EPS) freeNodes.push(i);
    else pinnedNodes.push(i);
  }

  const edgeStride = Math.max(1, nodeCount);
  const seenEdges = new Set<number>();
  const edgeOpposite = new Map<number, number>();
  const distPairList: number[] = [];
  const distRestList: number[] = [];
  const seenBend = new Set<number>();
  const bendPairList: number[] = [];
  const bendRestList: number[] = [];

  const addDistEdge = (na: number, nb: number): void => {
    if (na < 0 || nb < 0 || na >= nodeCount || nb >= nodeCount || na === nb) return;
    if (nodeMask[na] <= PIN_EPS && nodeMask[nb] <= PIN_EPS) return;
    const ek = edgeKeyDynamic(na, nb, edgeStride);
    if (seenEdges.has(ek)) return;
    seenEdges.add(ek);
    const oa = na * 3; const ob = nb * 3;
    const len = Math.hypot(
      nodeRestPos[oa] - nodeRestPos[ob],
      nodeRestPos[oa + 1] - nodeRestPos[ob + 1],
      nodeRestPos[oa + 2] - nodeRestPos[ob + 2],
    );
    if (!Number.isFinite(len) || len < 1e-5) return;
    distPairList.push(na, nb);
    distRestList.push(len);
  };

  const processTriEdge = (na: number, nb: number, nOpp: number): void => {
    if (na < 0 || nb < 0 || na >= nodeCount || nb >= nodeCount || na === nb) return;
    addDistEdge(na, nb);
    if (nOpp < 0 || nOpp >= nodeCount || nOpp === na || nOpp === nb) return;
    const ek = edgeKeyDynamic(na, nb, edgeStride);
    const prevOpp = edgeOpposite.get(ek);
    if (prevOpp === undefined) {
      edgeOpposite.set(ek, nOpp);
    } else if (prevOpp !== nOpp && (nodeMask[prevOpp] > PIN_EPS || nodeMask[nOpp] > PIN_EPS)) {
      const bk = edgeKeyDynamic(prevOpp, nOpp, edgeStride);
      if (!seenBend.has(bk)) {
        seenBend.add(bk);
        const oa = prevOpp * 3; const ob = nOpp * 3;
        const len = Math.hypot(
          nodeRestPos[oa] - nodeRestPos[ob],
          nodeRestPos[oa + 1] - nodeRestPos[ob + 1],
          nodeRestPos[oa + 2] - nodeRestPos[ob + 2],
        );
        if (Number.isFinite(len) && len > 1e-5) {
          bendPairList.push(prevOpp, nOpp);
          bendRestList.push(len);
        }
      }
    }
  };

  for (let t = 0; t < safeTriCount; t += 1) {
    const a = indices ? indices[t * 3] : t * 3;
    const b = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const c = indices ? indices[t * 3 + 2] : t * 3 + 2;
    if (!isValidTriIdx(a) || !isValidTriIdx(b) || !isValidTriIdx(c)) continue;
    const na = vertToNode[a];
    const nb = vertToNode[b];
    const nc = vertToNode[c];
    if (na < 0 || nb < 0 || nc < 0) continue;
    processTriEdge(na, nb, nc);
    processTriEdge(nb, nc, na);
    processTriEdge(nc, na, nb);
  }

  // Tether constraints (Long-Range Attachments): [freeNode, nearestPinnedNode]
  const tetherPairList: number[] = [];
  const tetherRestList: number[] = [];
  if (pinnedNodes.length > 0) {
    for (let fi = 0; fi < freeNodes.length; fi += 1) {
      const fn = freeNodes[fi];
      const fo = fn * 3;
      let bestPin = pinnedNodes[0];
      let bestDistSq = Number.POSITIVE_INFINITY;
      for (let pi = 0; pi < pinnedNodes.length; pi += 1) {
        const pn = pinnedNodes[pi];
        const po = pn * 3;
        const dx = nodeRestPos[fo] - nodeRestPos[po];
        const dy = nodeRestPos[fo + 1] - nodeRestPos[po + 1];
        const dz = nodeRestPos[fo + 2] - nodeRestPos[po + 2];
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) { bestDistSq = dSq; bestPin = pn; }
      }
      const restDist = Math.sqrt(bestDistSq);
      if (Number.isFinite(restDist) && restDist > 1e-5) {
        tetherPairList.push(fn, bestPin);
        tetherRestList.push(restDist);
      }
    }
  }

  // Top-3 transfer weights for FREE render vertices ONLY (pinned vertices stay strictly untouched).
  // Includes boundary pinned handles so displacement fades smoothly to 0 mm at the pin seam.
  const transferIdx = new Int32Array(freeVerts.length * 3);
  const transferW = new Float32Array(freeVerts.length * 3);
  for (let i = 0; i < freeVerts.length; i += 1) {
    const vi = freeVerts[i];
    const vo = vi * 3;
    const vx = restPos[vo]; const vy = restPos[vo + 1]; const vz = restPos[vo + 2];
    const home = vertToNode[vi];
    let i0 = home >= 0 ? home : 0;
    let i1 = i0; let i2 = i0;
    let d0 = Number.POSITIVE_INFINITY; let d1 = Number.POSITIVE_INFINITY; let d2 = Number.POSITIVE_INFINITY;
    for (let n = 0; n < nodeCount; n += 1) {
      const no = n * 3;
      const dx = vx - nodeRestPos[no];
      const dy = vy - nodeRestPos[no + 1];
      const dz = vz - nodeRestPos[no + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < d0) { d2 = d1; i2 = i1; d1 = d0; i1 = i0; d0 = d; i0 = n; }
      else if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = n; }
      else if (d < d2) { d2 = d; i2 = n; }
    }
    const w0 = 1 / Math.max(1e-4, Math.sqrt(d0) + transferEps);
    const w1 = d1 < Number.POSITIVE_INFINITY ? 1 / Math.max(1e-4, Math.sqrt(d1) + transferEps) : 0;
    const w2 = d2 < Number.POSITIVE_INFINITY ? 1 / Math.max(1e-4, Math.sqrt(d2) + transferEps) : 0;
    const wSum = w0 + w1 + w2 || 1;
    const to = i * 3;
    transferIdx[to] = i0; transferIdx[to + 1] = i1; transferIdx[to + 2] = i2;
    transferW[to] = w0 / wSum; transferW[to + 1] = w1 / wSum; transferW[to + 2] = w2 / wSum;
  }

  return {
    nodeCount, repVerts, vertToNode,
    nodeRestPos, nodeRestNorm, nodeMask,
    pinnedVerts, freeVerts,
    distPairs: Int32Array.from(distPairList),
    distRest: Float32Array.from(distRestList),
    bendPairs: Int32Array.from(bendPairList),
    bendRest: Float32Array.from(bendRestList),
    tetherPairs: Int32Array.from(tetherPairList),
    tetherMaxLen: Float32Array.from(tetherRestList),
    transferIdx, transferW,
  };
}

/** Merge partial config into frozen validated `SolavisClothConfig`. */
export interface SolavisClothConfigLike {
  readonly maxDistanceScaleM: number;
  readonly backstopRadiusM: number;
  readonly backstopDistanceM: number;
  readonly gravity: readonly [number, number, number];
  readonly wind: readonly [number, number, number];
  readonly damping: number;
  readonly drag: number;
  readonly animDriveStiffness: number;
  readonly distanceCompliance: number;
  readonly bendingCompliance: number;
  readonly tetherStiffness: number;
  readonly tetherMaxStretch: number;
  readonly substepsHigh: number;
  readonly substepsBalanced: number;
  readonly colliderMarginM: number;
  readonly teleportResetDistanceM: number;
  readonly maxSimHandles: number;
}

export function mergeSolavisClothConfig(
  d: SolavisClothConfigLike,
  partial?: Partial<SolavisClothConfigLike>,
): SolavisClothConfigLike {
  if (!partial) return d;
  return Object.freeze({
    maxDistanceScaleM: clampFinite(partial.maxDistanceScaleM, d.maxDistanceScaleM, 0, 5),
    backstopRadiusM: clampFinite(partial.backstopRadiusM, d.backstopRadiusM, 0, 1),
    backstopDistanceM: clampFinite(partial.backstopDistanceM, d.backstopDistanceM, -0.5, 0.5),
    gravity: sanitizeVec3(partial.gravity, d.gravity),
    wind: sanitizeVec3(partial.wind, d.wind),
    damping: clampFinite(partial.damping, d.damping, 0, 1),
    drag: clampFinite(partial.drag, d.drag, 0, 1),
    animDriveStiffness: clampFinite(partial.animDriveStiffness, d.animDriveStiffness, 0, 1),
    distanceCompliance: clampFinite(partial.distanceCompliance, d.distanceCompliance, 0, 1),
    bendingCompliance: clampFinite(partial.bendingCompliance, d.bendingCompliance, 0, 1),
    tetherStiffness: clampFinite(partial.tetherStiffness, d.tetherStiffness, 0, 1),
    tetherMaxStretch: clampFinite(partial.tetherMaxStretch, d.tetherMaxStretch, 1, 2),
    substepsHigh: Math.floor(clampFinite(partial.substepsHigh, d.substepsHigh, 1, 16)),
    substepsBalanced: Math.floor(clampFinite(partial.substepsBalanced, d.substepsBalanced, 1, 16)),
    colliderMarginM: clampFinite(partial.colliderMarginM, d.colliderMarginM, 0, 0.2),
    teleportResetDistanceM: clampFinite(partial.teleportResetDistanceM, d.teleportResetDistanceM, 0.05, 50),
    maxSimHandles: sanitizeMaxSimHandles(partial.maxSimHandles),
  });
}

/** Deterministic quantized signature of active morph target influences on a mesh. */
export function computeSolavisMorphSignature(mesh: THREE.Mesh | null): string {
  if (!mesh) return '';
  const infl = mesh.morphTargetInfluences;
  const targets = mesh.geometry?.morphAttributes?.position;
  if (!infl || !targets || targets.length === 0) return '';
  const n = Math.min(infl.length, targets.length);
  let sig = '';
  for (let i = 0; i < n; i += 1) {
    const w = infl[i];
    if (typeof w === 'number' && Number.isFinite(w) && Math.abs(w) > 1e-4) {
      sig += `${i}:${Math.round(w * 1000)},`;
    }
  }
  return sig;
}

/** Evaluate morphed rest-space vertex positions (zero-alloc into `out`). */
export function evaluateSolavisMorphedRest(
  rest: Float32Array,
  mesh: THREE.Mesh | null,
  out: Float32Array,
): boolean {
  out.set(rest);
  if (!mesh) return false;
  const infl = mesh.morphTargetInfluences;
  const targets = mesh.geometry?.morphAttributes?.position;
  if (!infl || !targets || targets.length === 0) return false;
  const relative = mesh.geometry.morphTargetsRelative !== false;
  const vCount = Math.floor(rest.length / 3);
  const n = Math.min(infl.length, targets.length);
  let anyActive = false;
  let wSum = 0;
  if (!relative) {
    for (let k = 0; k < n; k += 1) {
      const w = infl[k];
      if (typeof w === 'number' && Number.isFinite(w) && Math.abs(w) > 1e-5) wSum += w;
    }
    if (wSum > 0) {
      const baseW = 1 - wSum;
      for (let i = 0; i < out.length; i += 1) out[i] *= baseW;
    }
  }
  for (let k = 0; k < n; k += 1) {
    const w = infl[k];
    if (typeof w !== 'number' || !Number.isFinite(w) || Math.abs(w) <= 1e-5) continue;
    const attr = targets[k];
    if (!attr) continue;
    anyActive = true;
    const count = Math.min(vCount, attr.count);
    const isFast =
      !(attr instanceof THREE.InterleavedBufferAttribute)
      && attr.array instanceof Float32Array
      && !attr.normalized
      && attr.itemSize === 3;
    if (isFast) {
      const src = attr.array as Float32Array;
      const len = count * 3;
      for (let i = 0; i < len; i += 1) out[i] += src[i] * w;
    } else {
      for (let i = 0; i < count; i += 1) {
        const o = i * 3;
        out[o] += attr.getX(i) * w;
        out[o + 1] += attr.getY(i) * w;
        out[o + 2] += attr.getZ(i) * w;
      }
    }
  }
  return anyActive;
}

/** Recompute XPBD constraint rest lengths from morphed representative vertex positions. */
export function recomputeSolavisPairRestLengths(
  morphedRest: Float32Array,
  repVerts: Int32Array,
  pairs: Int32Array,
  outLen: Float32Array,
  scale = 1,
): void {
  for (let i = 0; i < outLen.length; i += 1) {
    const oa = repVerts[pairs[i * 2]] * 3;
    const ob = repVerts[pairs[i * 2 + 1]] * 3;
    const d = Math.hypot(
      morphedRest[ob] - morphedRest[oa],
      morphedRest[ob + 1] - morphedRest[oa + 1],
      morphedRest[ob + 2] - morphedRest[oa + 2],
    );
    outLen[i] = d * scale;
  }
}

/** Recompute per-node rest normals from morphed vertex positions and mesh indices. */
export function updateSolavisNodeRestNormals(
  morphedRest: Float32Array,
  indices: ArrayLike<number> | null,
  repVerts: Int32Array,
  outNodeNorm: Float32Array,
): void {
  const vCount = Math.floor(morphedRest.length / 3);
  if (vCount === 0 || repVerts.length === 0) return;
  const vNorm = new Float32Array(vCount * 3);
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vCount / 3);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const o0 = i0 * 3; const o1 = i1 * 3; const o2 = i2 * 3;
    const e1x = morphedRest[o1] - morphedRest[o0];
    const e1y = morphedRest[o1 + 1] - morphedRest[o0 + 1];
    const e1z = morphedRest[o1 + 2] - morphedRest[o0 + 2];
    const e2x = morphedRest[o2] - morphedRest[o0];
    const e2y = morphedRest[o2 + 1] - morphedRest[o0 + 1];
    const e2z = morphedRest[o2 + 2] - morphedRest[o0 + 2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    vNorm[o0] += nx; vNorm[o0 + 1] += ny; vNorm[o0 + 2] += nz;
    vNorm[o1] += nx; vNorm[o1 + 1] += ny; vNorm[o1 + 2] += nz;
    vNorm[o2] += nx; vNorm[o2 + 1] += ny; vNorm[o2 + 2] += nz;
  }
  for (let i = 0; i < repVerts.length; i += 1) {
    const vo = repVerts[i] * 3;
    const no = i * 3;
    const l = Math.hypot(vNorm[vo], vNorm[vo + 1], vNorm[vo + 2]);
    if (l > 1e-6) {
      outNodeNorm[no] = vNorm[vo] / l;
      outNodeNorm[no + 1] = vNorm[vo + 1] / l;
      outNodeNorm[no + 2] = vNorm[vo + 2] / l;
    }
  }
}

/** Pre-multiply column-major `matrixWorld * bindMatrixInverse` into a reusable 16-float buffer. */
export function computeDetachedSkinPreMatrix(
  skinned: THREE.SkinnedMesh,
  outMat16: Float32Array,
): boolean {
  if (skinned.bindMode !== THREE.DetachedBindMode) return false;
  const mw = skinned.matrixWorld.elements;
  const bi = skinned.bindMatrixInverse.elements;
  for (let col = 0; col < 4; col += 1) {
    const c = col * 4;
    for (let row = 0; row < 4; row += 1) {
      outMat16[c + row] =
        mw[row] * bi[c]
        + mw[4 + row] * bi[c + 1]
        + mw[8 + row] * bi[c + 2]
        + mw[12 + row] * bi[c + 3];
    }
  }
  return true;
}

/** Transform a single row-major 3x3 nodeBlendMat by a column-major 4x4 pre-matrix. */
export function applyPreMatrixToNodeBlendMat(
  pre: Float32Array,
  mat: Float32Array,
  mo: number,
): void {
  const m00 = mat[mo]; const m01 = mat[mo + 1]; const m02 = mat[mo + 2];
  const m10 = mat[mo + 3]; const m11 = mat[mo + 4]; const m12 = mat[mo + 5];
  const m20 = mat[mo + 6]; const m21 = mat[mo + 7]; const m22 = mat[mo + 8];
  mat[mo] = pre[0] * m00 + pre[4] * m10 + pre[8] * m20;
  mat[mo + 1] = pre[0] * m01 + pre[4] * m11 + pre[8] * m21;
  mat[mo + 2] = pre[0] * m02 + pre[4] * m12 + pre[8] * m22;
  mat[mo + 3] = pre[1] * m00 + pre[5] * m10 + pre[9] * m20;
  mat[mo + 4] = pre[1] * m01 + pre[5] * m11 + pre[9] * m21;
  mat[mo + 5] = pre[1] * m02 + pre[5] * m12 + pre[9] * m22;
  mat[mo + 6] = pre[2] * m00 + pre[6] * m10 + pre[10] * m20;
  mat[mo + 7] = pre[2] * m01 + pre[6] * m11 + pre[10] * m21;
  mat[mo + 8] = pre[2] * m02 + pre[6] * m12 + pre[10] * m22;
}
