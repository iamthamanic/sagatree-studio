/**
 * hero-face-transfer-math — Pure parsing, topology hash & k-NN eyebrow transfer helpers for CC-14.
 * Location: src/infrastructure/solavis-engine/hero-face-transfer-math.ts
 */

export type SolavisHeroFaceCompanionKey = 'lips' | 'eyelashes' | 'teeth' | 'tongue' | 'orcTusks';

export interface SolavisHeroFaceEyeOffsets {
  readonly left: readonly [number, number, number, number];
  readonly right: readonly [number, number, number, number];
}

export interface SolavisHeroFaceDeltaPayload {
  readonly vertexCount: number;
  /** Flat tuples `[vertexIndex, dx, dy, dz, ...]`. */
  readonly deltas: readonly number[];
  readonly formatVersion?: 1 | 2;
  readonly masterVersion?: string;
  readonly topologyHash?: string;
  readonly companionDeltas?: Readonly<Partial<Record<SolavisHeroFaceCompanionKey, readonly number[]>>>;
  readonly eyeOffsets?: SolavisHeroFaceEyeOffsets;
  readonly normalMapUrl?: string;
  readonly roughnessMapUrl?: string;
}

export interface EyebrowKnnBinding {
  readonly vertIndex: number;
  readonly skinIndices: readonly number[];
  readonly skinWeights: readonly number[];
}

export const MAX_HERO_FACE_VERTS = 131_072;
export const MAX_HERO_FACE_DELTA_MAG = 0.045;
export const MAX_HERO_FACE_EYE_OFFSET_MAG = 0.012;
export const MAX_HERO_FACE_BYTES = 1024 * 1024;
const ALLOWED_COMPANION_KEYS: readonly SolavisHeroFaceCompanionKey[] = [
  'lips',
  'eyelashes',
  'teeth',
  'tongue',
  'orcTusks',
];
const TOPOLOGY_HASH_RE = /^[0-9a-f]{16}$/;
const ALLOWED_HERO_FACE_URL_RE = /^\/assets\/avatars\/species\/hero-faces\/[a-z0-9-]+-face-delta\.json$/;
const ALLOWED_HERO_FACE_NORMAL_URL_RE = /^\/assets\/avatars\/species\/hero-faces\/[a-z0-9-]+-face-normal\.webp$/;
const ALLOWED_HERO_FACE_ROUGHNESS_URL_RE = /^\/assets\/avatars\/species\/hero-faces\/[a-z0-9-]+-face-roughness\.webp$/;

export function isAllowedHeroFaceNormalUrl(url: string): boolean {
  return typeof url === 'string' && ALLOWED_HERO_FACE_NORMAL_URL_RE.test(url);
}

export function isAllowedHeroFaceRoughnessUrl(url: string): boolean {
  return typeof url === 'string' && ALLOWED_HERO_FACE_ROUGHNESS_URL_RE.test(url);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isAllowedHeroFaceDeltaUrl(url: string): boolean {
  return typeof url === 'string' && ALLOWED_HERO_FACE_URL_RE.test(url);
}

/**
 * Deterministic dual-32-bit synchronous topology hash matching Python `compute_topology_hash`
 * bit-for-bit (`h1=0x811c9dc5`, `h2=0x9e3779b9`). Returns 16 lowercase hex chars.
 */
export function computeMeshTopologyHash(
  vertexCount: number,
  indices: ArrayLike<number>,
): string {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  const mix = (val: number): void => {
    const u = val >>> 0;
    h1 = Math.imul(h1 ^ u, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) ^ ((u + 0x9e3779b9) >>> 0)) >>> 0;
  };
  mix(vertexCount);
  mix(indices.length);
  for (let i = 0; i < indices.length; i += 1) {
    mix(indices[i]);
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function parseSparseTuples(
  rawTuples: unknown,
  maxVertIndex: number,
  maxMag: number,
): readonly number[] | null {
  if (!Array.isArray(rawTuples) || rawTuples.length % 4 !== 0 || rawTuples.length > maxVertIndex * 4) {
    return null;
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < rawTuples.length; i += 4) {
    const idx = rawTuples[i];
    const dx = rawTuples[i + 1];
    const dy = rawTuples[i + 2];
    const dz = rawTuples[i + 3];
    if (
      typeof idx !== 'number' ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx >= maxVertIndex ||
      seen.has(idx) ||
      typeof dx !== 'number' ||
      typeof dy !== 'number' ||
      typeof dz !== 'number' ||
      !Number.isFinite(dx) ||
      !Number.isFinite(dy) ||
      !Number.isFinite(dz) ||
      Math.hypot(dx, dy, dz) > maxMag
    ) {
      return null;
    }
    seen.add(idx);
    out.push(idx, dx, dy, dz);
  }
  return out;
}

function parseEyeOffsetTuple(raw: unknown): readonly [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const dx = raw[0];
  const dy = raw[1];
  const dz = raw[2];
  const scale = raw[3];
  if (
    typeof dx !== 'number' ||
    typeof dy !== 'number' ||
    typeof dz !== 'number' ||
    typeof scale !== 'number' ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(dz) ||
    !Number.isFinite(scale) ||
    Math.hypot(dx, dy, dz) > MAX_HERO_FACE_EYE_OFFSET_MAG ||
    scale < 0.85 ||
    scale > 1.15
  ) {
    return null;
  }
  return [dx, dy, dz, scale];
}

export function parseSolavisHeroFaceDelta(raw: unknown): SolavisHeroFaceDeltaPayload | null {
  if (!isPlainRecord(raw)) return null;
  if (!Object.hasOwn(raw, 'vertexCount') || !Object.hasOwn(raw, 'deltas')) return null;
  const vertexCount = raw.vertexCount;
  if (
    typeof vertexCount !== 'number' ||
    !Number.isInteger(vertexCount) ||
    vertexCount <= 0 ||
    vertexCount > MAX_HERO_FACE_VERTS
  ) {
    return null;
  }
  const deltas = parseSparseTuples(raw.deltas, vertexCount, MAX_HERO_FACE_DELTA_MAG);
  if (!deltas) return null;

  let formatVersion: 1 | 2;
  if (raw.formatVersion === undefined || raw.formatVersion === 1) {
    formatVersion = 1;
  } else if (raw.formatVersion === 2) {
    formatVersion = 2;
  } else {
    return null;
  }

  let masterVersion: string | undefined;
  if (raw.masterVersion !== undefined) {
    if (typeof raw.masterVersion !== 'string' || !/^[a-z0-9-]+$/i.test(raw.masterVersion)) {
      return null;
    }
    masterVersion = raw.masterVersion;
  }
  let topologyHash: string | undefined;
  if (raw.topologyHash !== undefined) {
    if (typeof raw.topologyHash !== 'string' || !TOPOLOGY_HASH_RE.test(raw.topologyHash)) {
      return null;
    }
    topologyHash = raw.topologyHash;
  }
  if (formatVersion === 2 && (!masterVersion || !topologyHash)) {
    return null;
  }

  let companionDeltas: Partial<Record<SolavisHeroFaceCompanionKey, readonly number[]>> | undefined;
  if (raw.companionDeltas !== undefined) {
    if (!isPlainRecord(raw.companionDeltas)) return null;
    const allowedSet = new Set<string>(ALLOWED_COMPANION_KEYS);
    for (const k of Object.keys(raw.companionDeltas)) {
      if (!allowedSet.has(k)) return null;
    }
    companionDeltas = {};
    for (const key of ALLOWED_COMPANION_KEYS) {
      if (!Object.hasOwn(raw.companionDeltas, key)) continue;
      const parsed = parseSparseTuples(raw.companionDeltas[key], MAX_HERO_FACE_VERTS, MAX_HERO_FACE_DELTA_MAG);
      if (!parsed) return null;
      companionDeltas[key] = parsed;
    }
  }

  let eyeOffsets: SolavisHeroFaceEyeOffsets | undefined;
  if (raw.eyeOffsets !== undefined) {
    if (!isPlainRecord(raw.eyeOffsets)) return null;
    const left = parseEyeOffsetTuple(raw.eyeOffsets.left);
    const right = parseEyeOffsetTuple(raw.eyeOffsets.right);
    if (!left || !right) return null;
    eyeOffsets = { left, right };
  }

  let normalMapUrl: string | undefined;
  if (raw.normalMapUrl !== undefined) {
    if (typeof raw.normalMapUrl !== 'string' || !isAllowedHeroFaceNormalUrl(raw.normalMapUrl)) {
      return null;
    }
    normalMapUrl = raw.normalMapUrl;
  }

  let roughnessMapUrl: string | undefined;
  if (raw.roughnessMapUrl !== undefined) {
    if (typeof raw.roughnessMapUrl !== 'string' || !isAllowedHeroFaceRoughnessUrl(raw.roughnessMapUrl)) {
      return null;
    }
    roughnessMapUrl = raw.roughnessMapUrl;
  }

  return {
    vertexCount,
    deltas,
    ...(formatVersion === 2 ? { formatVersion: 2 as const } : {}),
    ...(masterVersion ? { masterVersion } : {}),
    ...(topologyHash ? { topologyHash } : {}),
    ...(companionDeltas ? { companionDeltas } : {}),
    ...(eyeOffsets ? { eyeOffsets } : {}),
    ...(normalMapUrl ? { normalMapUrl } : {}),
    ...(roughnessMapUrl ? { roughnessMapUrl } : {}),
  };
}

/**
 * Build k=4 inverse-distance Gaussian bindings mapping each vertex of a mounted `cc03-eyebrows-*`
 * mesh onto nearby active `Body_Base` Skin vertices so 3D brows ride along smoothly with `R * detailStrength`.
 */
export function buildEyebrowKnnBindings(
  eyebrowLocalPos: Float32Array,
  skinBasePos: Float32Array,
  skinDeltaTuples: readonly number[],
  maxRadiusM = 0.028,
): readonly EyebrowKnnBinding[] {
  const activeCount = skinDeltaTuples.length / 4;
  if (activeCount === 0) return [];
  const k = Math.min(4, activeCount);
  const maxR2 = maxRadiusM * maxRadiusM;
  const twoSigma2 = 2 * 0.01 * 0.01;
  const bindings: EyebrowKnnBinding[] = [];
  const vCount = Math.floor(eyebrowLocalPos.length / 3);

  const bestIdx = new Int32Array(k);
  const bestD2 = new Float32Array(k);

  for (let vi = 0; vi < vCount; vi += 1) {
    const ex = eyebrowLocalPos[vi * 3];
    const ey = eyebrowLocalPos[vi * 3 + 1];
    const ez = eyebrowLocalPos[vi * 3 + 2];
    bestD2.fill(Infinity);
    bestIdx.fill(-1);

    for (let t = 0; t < skinDeltaTuples.length; t += 4) {
      const si = skinDeltaTuples[t];
      const o = si * 3;
      const dx = skinBasePos[o] - ex;
      const dy = skinBasePos[o + 1] - ey;
      const dz = skinBasePos[o + 2] - ez;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= bestD2[k - 1]) continue;
      let ins = k - 1;
      while (ins > 0 && d2 < bestD2[ins - 1]) {
        bestD2[ins] = bestD2[ins - 1];
        bestIdx[ins] = bestIdx[ins - 1];
        ins -= 1;
      }
      bestD2[ins] = d2;
      bestIdx[ins] = t; // store tuple offset directly for O(1) lookup
    }

    if (bestD2[0] > maxR2) continue;
    const sIdx: number[] = [];
    const sW: number[] = [];
    let wSum = 0;
    for (let j = 0; j < k; j += 1) {
      if (bestIdx[j] < 0 || bestD2[j] > maxR2) continue;
      const w = Math.exp(-bestD2[j] / twoSigma2);
      sIdx.push(bestIdx[j]);
      sW.push(w);
      wSum += w;
    }
    if (wSum > 1e-8 && sIdx.length > 0) {
      bindings.push({
        vertIndex: vi,
        skinIndices: sIdx,
        skinWeights: sW.map((w) => w / wSum),
      });
    }
  }
  return bindings;
}

export function clampDetailStrength(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}
