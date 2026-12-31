/**
 * cloth-xpbd-topology — Reduced handle-cage & XPBD constraint builder (CC-12, #1588).
 * Location: src/infrastructure/solavis-engine/cloth-xpbd-topology.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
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
