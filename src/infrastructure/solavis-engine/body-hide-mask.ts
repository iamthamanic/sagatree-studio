/**
 * body-hide-mask — Reusable per-vertex & region-based body occlusion mask controller for Solavis.
 * Location: src/infrastructure/solavis-engine/body-hide-mask.ts
 *
 * Hides covered `Body_Base` triangles while garments are equipped — either via an exact
 * base64 per-vertex bitset stored in GLB `extras.sagatree.bodyHideMask` (zero skin clipping,
 * preserves exposed midriffs/tattooed arms/necklines) or via coarse bone-region fallback flags.
 * Restores the pristine index buffer immediately when cleared (e.g. `base_underwear` mode).
 */
import * as THREE from 'three';

export interface SolavisBodyHideMaskPayload {
  readonly vertexCount: number;
  readonly bitsetBase64: string;
  readonly coverUnderwear: boolean;
}

export interface SolavisUnderwearHideZones {
  readonly upper?: boolean;
  readonly lower?: boolean;
}

const UW_ZONE_NONE = 0;
const UW_ZONE_UPPER = 1;
const UW_ZONE_LOWER = 2;
const UW_INFER_MIN_HIDDEN_VERTS = 15;

export const SOLAVIS_BODY_MASK_REGION_BITS = {
  torso: 1,
  arms: 2,
  legs: 4,
  feet: 8,
} as const;

export type SolavisBodyMaskRegion = keyof typeof SOLAVIS_BODY_MASK_REGION_BITS;

const MAX_BITSET_BYTES = 16_384; // Supports meshes up to 131,072 vertices
const MAX_CACHED_MASKS = 12;
const HAND_REGION_BIT = 16;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hashString64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + (i & 0xff)), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/** Validate and normalize an untrusted `extras.sagatree.bodyHideMask` object. */
export function parseSolavisBodyHideMask(raw: unknown): SolavisBodyHideMaskPayload | null {
  if (!isPlainRecord(raw)) return null;
  if (!Object.hasOwn(raw, 'vertexCount') || !Object.hasOwn(raw, 'bitsetBase64')) return null;
  const vertexCount = raw.vertexCount;
  const bitsetBase64 = raw.bitsetBase64;
  if (
    typeof vertexCount !== 'number' ||
    !Number.isInteger(vertexCount) ||
    vertexCount <= 0 ||
    vertexCount > MAX_BITSET_BYTES * 8
  ) {
    return null;
  }
  if (typeof bitsetBase64 !== 'string' || bitsetBase64.length === 0) return null;
  const maxRawB64Len = Math.ceil(MAX_BITSET_BYTES / 3) * 4 + 4096;
  if (bitsetBase64.length > maxRawB64Len) return null;
  const clean = bitsetBase64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) return null;
  const expectedBytes = Math.ceil(vertexCount / 8);
  const expectedExactB64 = Math.ceil(expectedBytes / 3) * 4;
  if (clean.length !== expectedExactB64) return null;
  const coverUnderwear = Object.hasOwn(raw, 'coverUnderwear') && typeof raw.coverUnderwear === 'boolean'
    ? raw.coverUnderwear
    : true;
  return { vertexCount, bitsetBase64: clean, coverUnderwear };
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64Bytes(input: string): Uint8Array | null {
  const clean = input.replace(/\s+/g, '');
  if (clean.length === 0 || clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const outLen = (clean.length / 4) * 3 - pad;
  const out = new Uint8Array(outLen);
  let oi = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (oi < outLen) out[oi++] = (n >> 16) & 0xff;
    if (oi < outLen) out[oi++] = (n >> 8) & 0xff;
    if (oi < outLen) out[oi++] = n & 0xff;
  }
  return out;
}

/** Decode a base64-encoded LSB-first bitset into a Uint8Array (packed bits). */
export function decodeSolavisBodyHideMaskBitset(payload: SolavisBodyHideMaskPayload): Uint8Array | null {
  const expectedBytes = Math.ceil(payload.vertexCount / 8);
  if (expectedBytes > MAX_BITSET_BYTES) return null;
  const out = decodeBase64Bytes(payload.bitsetBase64);
  if (!out || out.length !== expectedBytes) return null;
  return out;
}

function regionForBoneName(name: string): number {
  const n = name.toLowerCase();
  if (n.includes('foot') || n.includes('toes')) return SOLAVIS_BODY_MASK_REGION_BITS.feet;
  if (n.includes('upperleg') || n.includes('lowerleg') || n.includes('thigh') || n.includes('calf')) {
    return SOLAVIS_BODY_MASK_REGION_BITS.legs;
  }
  if (
    n.includes('hand') ||
    n.includes('thumb') ||
    n.includes('index') ||
    n.includes('middle') ||
    n.includes('ring') ||
    n.includes('little')
  ) {
    return HAND_REGION_BIT;
  }
  if (n.includes('upperarm') || n.includes('lowerarm') || n.includes('arm')) {
    return SOLAVIS_BODY_MASK_REGION_BITS.arms;
  }
  if (n.includes('head') || n.includes('neck') || n.includes('eye')) return 0;
  if (
    n.includes('hips') ||
    n.includes('spine') ||
    n.includes('chest') ||
    n.includes('shoulder') ||
    n.includes('pelvis') ||
    n.includes('clavicle')
  ) {
    return SOLAVIS_BODY_MASK_REGION_BITS.torso;
  }
  return 0;
}

interface CachedMaskEntry {
  readonly index: Uint16Array | Uint32Array;
  readonly handsHidden: boolean;
}

interface BoundUnderwearMeshState {
  readonly mesh: THREE.Mesh;
  readonly originalIndex: THREE.BufferAttribute;
  readonly workingIndex: THREE.BufferAttribute;
  readonly triZones: Uint8Array;
  readonly hasUpper: boolean;
  readonly hasLower: boolean;
  lastHideBits: number; // bit 1 = hide upper, bit 2 = hide lower, -1 = uninitialized
}

interface BoundBodyMeshState {
  readonly mesh: THREE.SkinnedMesh;
  readonly originalIndex: THREE.BufferAttribute;
  readonly workingIndex: THREE.BufferAttribute;
  readonly vertexCount: number;
  readonly triRegions: Uint8Array;
  readonly vertIsHand: Uint8Array;
  readonly vertUnderwearZone: Uint8Array;
  readonly handVertCount: number;
  readonly cachedMasks: Map<string, CachedMaskEntry>;
}

function isNailMesh(obj: THREE.Object3D): obj is THREE.Mesh {
  if (!(obj instanceof THREE.Mesh)) return false;
  if (/^(?:.*_)?nails?(?:\.\d+)?$/i.test(obj.name.trim())) return true;
  const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
  return mats.some((m) => m && /^nails?$/i.test((m.name ?? '').trim()));
}

export class SolavisBodyHideMaskController {
  private bound: BoundBodyMeshState | null = null;
  private underwearMeshes: THREE.Mesh[] = [];
  private boundUnderwear = new Map<THREE.Mesh, BoundUnderwearMeshState>();
  private nailMeshes: THREE.Mesh[] = [];
  private lastMaskKey = 'none';
  private disposed = false;

  bind(bodyMesh: THREE.SkinnedMesh | null, underwearMeshes: readonly THREE.Mesh[] = []): void {
    this.disposed = false;
    this.restore();
    this.bound = null;
    this.boundUnderwear.clear();
    this.underwearMeshes = [...underwearMeshes];
    this.nailMeshes = [];
    if (bodyMesh?.parent) {
      for (const child of bodyMesh.parent.children) {
        if (child !== bodyMesh && isNailMesh(child)) {
          this.nailMeshes.push(child);
        }
      }
    }
    this.lastMaskKey = 'none';
    if (!bodyMesh) return;

    const index = bodyMesh.geometry.index;
    const skinIdx = bodyMesh.geometry.attributes.skinIndex;
    const skinWt = bodyMesh.geometry.attributes.skinWeight;
    const bones = bodyMesh.skeleton?.bones;
    const pos = bodyMesh.geometry.attributes.position;
    if (!index || !skinIdx || !skinWt || !bones?.length || !pos) return;

    bodyMesh.userData = { ...bodyMesh.userData, solavisOriginalIndex: index };

    const boneRegions = bones.map((b) => regionForBoneName(b.name));
    const vertCount = pos.count;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let v = 0; v < vertCount; v += 1) {
      const y = pos.getY(v);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const waistY = Number.isFinite(minY) && maxY > minY ? minY + 0.61 * (maxY - minY) : 1.0;

    const vertRegion = new Uint8Array(vertCount);
    const vertIsHand = new Uint8Array(vertCount);
    const vertUnderwearZone = new Uint8Array(vertCount);
    let handVertCount = 0;
    for (let v = 0; v < vertCount; v += 1) {
      const idxs = [skinIdx.getX(v), skinIdx.getY(v), skinIdx.getZ(v), skinIdx.getW(v)];
      const wts = [skinWt.getX(v), skinWt.getY(v), skinWt.getZ(v), skinWt.getW(v)];
      let bestW = 0;
      let bestR = 0;
      for (let k = 0; k < 4; k += 1) {
        if (wts[k] > bestW) {
          bestW = wts[k];
          bestR = boneRegions[idxs[k]] ?? 0;
        }
      }
      if (bestR === HAND_REGION_BIT) {
        vertIsHand[v] = 1;
        handVertCount += 1;
        vertRegion[v] = 0;
      } else {
        vertRegion[v] = bestR;
      }
      vertUnderwearZone[v] = pos.getY(v) >= waistY ? UW_ZONE_UPPER : UW_ZONE_LOWER;
    }

    for (const uw of this.underwearMeshes) {
      const uwIdx = uw.geometry.index;
      const uwPos = uw.geometry.attributes.position;
      if (!uwIdx || !uwPos || uwIdx.count < 3 || uwPos.count === 0) continue;
      const uwTriCount = Math.floor(uwIdx.count / 3);
      const triZones = new Uint8Array(uwTriCount);
      let hasUpper = false;
      let hasLower = false;
      for (let t = 0; t < uwTriCount; t += 1) {
        const a = uwIdx.getX(t * 3);
        const b = uwIdx.getX(t * 3 + 1);
        const c = uwIdx.getX(t * 3 + 2);
        if (a >= uwPos.count || b >= uwPos.count || c >= uwPos.count) {
          triZones[t] = UW_ZONE_NONE;
          continue;
        }
        const avgY = (uwPos.getY(a) + uwPos.getY(b) + uwPos.getY(c)) / 3;
        if (avgY >= waistY) {
          triZones[t] = UW_ZONE_UPPER;
          hasUpper = true;
        } else {
          triZones[t] = UW_ZONE_LOWER;
          hasLower = true;
        }
      }
      if (!hasUpper && !hasLower) continue;
      const maxUwIdx = Math.max(0, uwPos.count - 1);
      const uwBacking = maxUwIdx > 65535 ? new Uint32Array(uwIdx.count) : new Uint16Array(uwIdx.count);
      this.boundUnderwear.set(uw, {
        mesh: uw,
        originalIndex: uwIdx,
        workingIndex: new THREE.BufferAttribute(uwBacking, 1),
        triZones,
        hasUpper,
        hasLower,
        lastHideBits: -1,
      });
    }

    const triCount = Math.floor(index.count / 3);
    const triRegions = new Uint8Array(triCount);
    for (let t = 0; t < triCount; t += 1) {
      const a = index.getX(t * 3);
      const b = index.getX(t * 3 + 1);
      const c = index.getX(t * 3 + 2);
      if (a >= vertCount || b >= vertCount || c >= vertCount) {
        triRegions[t] = 0;
        continue;
      }
      const ra = vertRegion[a];
      const rb = vertRegion[b];
      const rc = vertRegion[c];
      triRegions[t] = ra !== 0 && ra === rb && rb === rc ? ra : 0;
    }

    const maxIndex = Math.max(0, vertCount - 1);
    const backing = maxIndex > 65535 ? new Uint32Array(index.count) : new Uint16Array(index.count);
    const workingIndex = new THREE.BufferAttribute(backing, 1);

    this.bound = {
      mesh: bodyMesh,
      originalIndex: index,
      workingIndex,
      vertexCount: vertCount,
      triRegions,
      vertIsHand,
      vertUnderwearZone,
      handVertCount,
      cachedMasks: new Map(),
    };
  }

  /**
   * Apply one or more exact per-vertex `bodyHideMask` bitsets (bitwise OR) or fallback coarse `hideRegions`.
   * Always returns whether any base underwear zone (upper bra / lower briefs) is hidden.
   */
  apply(args: {
    readonly regions: readonly string[];
    readonly mask?: SolavisBodyHideMaskPayload | null;
    readonly masks?: readonly (SolavisBodyHideMaskPayload | null | undefined)[];
    readonly cacheKey?: string;
    readonly underwearZones?: SolavisUnderwearHideZones;
  }): boolean {
    if (this.disposed) return false;
    let maskBits = 0;
    for (const r of args.regions) {
      if (Object.prototype.hasOwnProperty.call(SOLAVIS_BODY_MASK_REGION_BITS, r)) {
        maskBits |= SOLAVIS_BODY_MASK_REGION_BITS[r as SolavisBodyMaskRegion];
      }
    }

    const rawMasks = args.masks?.filter(
      (m): m is SolavisBodyHideMaskPayload => m != null,
    );
    const candidates: SolavisBodyHideMaskPayload[] = [];
    if (this.bound) {
      if (rawMasks && rawMasks.length > 0) {
        candidates.push(...rawMasks);
      } else if (args.mask) {
        candidates.push(args.mask);
      }
    }

    const decodedMasks: Array<{ payload: SolavisBodyHideMaskPayload; bytes: Uint8Array }> = [];
    if (this.bound) {
      const expectedBytes = Math.ceil(this.bound.vertexCount / 8);
      for (const m of candidates) {
        if (m.vertexCount !== this.bound.vertexCount) continue;
        const decoded = decodeSolavisBodyHideMaskBitset(m);
        if (!decoded || decoded.length !== expectedBytes) continue;
        decodedMasks.push({ payload: m, bytes: decoded });
      }
    }
    const hasVertexMasks = decodedMasks.length > 0;
    let hideUpper = false;
    let hideLower = false;
    if (args.underwearZones) {
      hideUpper = Boolean(args.underwearZones.upper);
      hideLower = Boolean(args.underwearZones.lower);
    } else {
      if (hasVertexMasks && this.bound) {
        const uz = this.bound.vertUnderwearZone;
        const vc = this.bound.vertexCount;
        for (const d of decodedMasks) {
          if (!d.payload.coverUnderwear) continue;
          let hiddenUpper = 0;
          let hiddenLower = 0;
          for (let v = 0; v < vc; v += 1) {
            if (((d.bytes[v >> 3] ?? 0) & (1 << (v & 7))) === 0) continue;
            if (uz[v] === UW_ZONE_UPPER) hiddenUpper += 1;
            else if (uz[v] === UW_ZONE_LOWER) hiddenLower += 1;
          }
          if (hiddenUpper >= UW_INFER_MIN_HIDDEN_VERTS) hideUpper = true;
          if (hiddenLower >= UW_INFER_MIN_HIDDEN_VERTS) hideLower = true;
          if (hiddenUpper < UW_INFER_MIN_HIDDEN_VERTS && hiddenLower < UW_INFER_MIN_HIDDEN_VERTS) {
            hideUpper = true;
            hideLower = true;
          }
        }
      }
      if (maskBits & SOLAVIS_BODY_MASK_REGION_BITS.torso) {
        hideUpper = true;
        if (!hasVertexMasks) hideLower = true;
      }
      if (maskBits & SOLAVIS_BODY_MASK_REGION_BITS.legs) {
        hideLower = true;
      }
    }
    const coverUnderwear = hideUpper || hideLower;
    this.applyUnderwearVisibility(hideUpper, hideLower);

    const state = this.bound;
    if (!state) {
      // Coarse region masks preserve hands (e.g. robe/ranger-cloak), so keep Nails visible.
      for (const nm of this.nailMeshes) nm.visible = true;
      return coverUnderwear;
    }

    const rawCacheKey = args.cacheKey ?? '';
    const fallbackKey = maskBits === 0 ? 'none' : `r:${maskBits}`;
    const nextKey = hasVertexMasks
      ? `v:${maskBits}:${rawCacheKey.length}:${rawCacheKey}:${decodedMasks
          .map((d) => `${hashString64Hex(d.payload.bitsetBase64)}_${d.payload.bitsetBase64.length}`)
          .sort()
          .join('|')}`
      : fallbackKey;

    if (nextKey === 'none') {
      if (this.lastMaskKey !== 'none') {
        state.mesh.geometry.setIndex(state.originalIndex);
        state.mesh.geometry.setDrawRange(0, Infinity);
        this.lastMaskKey = 'none';
      }
      for (const nm of this.nailMeshes) nm.visible = true;
      return coverUnderwear;
    }

    let cached = state.cachedMasks.get(nextKey);
    if (!cached) {
      const src = state.originalIndex.array;
      const triCount = state.triRegions.length;
      const kept: number[] = [];
      let handsHidden = false;

      if (hasVertexMasks) {
        const expectedBytes = Math.ceil(state.vertexCount / 8);
        const bits = new Uint8Array(decodedMasks[0].bytes);
        for (let mi = 1; mi < decodedMasks.length; mi += 1) {
          const other = decodedMasks[mi].bytes;
          for (let bi = 0; bi < expectedBytes; bi += 1) {
            bits[bi] |= other[bi];
          }
        }
        let hiddenHands = 0;
        if (state.handVertCount > 0) {
          for (let v = 0; v < state.vertexCount; v += 1) {
            if (state.vertIsHand[v] && ((bits[v >> 3] ?? 0) & (1 << (v & 7))) !== 0) {
              hiddenHands += 1;
            }
          }
          handsHidden = hiddenHands / state.handVertCount > 0.5;
        }
        for (let t = 0; t < triCount; t += 1) {
          if (maskBits !== 0 && (state.triRegions[t] & maskBits) !== 0) continue;
          const i = t * 3;
          const a = src[i];
          const b = src[i + 1];
          const c = src[i + 2];
          if (a >= state.vertexCount || b >= state.vertexCount || c >= state.vertexCount) continue;
          const aHidden = ((bits[a >> 3] ?? 0) & (1 << (a & 7))) !== 0;
          const bHidden = ((bits[b >> 3] ?? 0) & (1 << (b & 7))) !== 0;
          const cHidden = ((bits[c >> 3] ?? 0) & (1 << (c & 7))) !== 0;
          if (aHidden || bHidden || cHidden) continue;
          kept.push(a, b, c);
        }
        const maxIndex = Math.max(0, state.vertexCount - 1);
        const nextArr = maxIndex > 65535 ? new Uint32Array(kept) : new Uint16Array(kept);
        cached = { index: nextArr, handsHidden };
        this.cacheMask(state, nextKey, cached);
      } else {
        cached = {
          index: this.buildRegionIndexArray(state, maskBits),
          handsHidden: false,
        };
        this.cacheMask(state, nextKey, cached);
      }
    }

    const hideNails = cached.handsHidden;
    for (const nm of this.nailMeshes) {
      nm.visible = !hideNails;
    }

    if (nextKey === this.lastMaskKey) return coverUnderwear;
    this.lastMaskKey = nextKey;
    const dst = state.workingIndex.array as Uint16Array | Uint32Array;
    dst.set(cached.index);
    state.workingIndex.needsUpdate = true;
    state.mesh.geometry.setIndex(state.workingIndex);
    state.mesh.geometry.setDrawRange(0, cached.index.length);
    return coverUnderwear;
  }

  private cacheMask(state: BoundBodyMeshState, key: string, entry: CachedMaskEntry): void {
    state.cachedMasks.set(key, entry);
    if (state.cachedMasks.size > MAX_CACHED_MASKS) {
      const oldest = state.cachedMasks.keys().next().value;
      if (typeof oldest === 'string') state.cachedMasks.delete(oldest);
    }
  }

  private buildRegionIndexArray(state: BoundBodyMeshState, maskBits: number): Uint16Array | Uint32Array {
    const src = state.originalIndex.array;
    const triCount = state.triRegions.length;
    const kept: number[] = [];
    for (let t = 0; t < triCount; t += 1) {
      if ((state.triRegions[t] & maskBits) !== 0) continue;
      const i = t * 3;
      kept.push(src[i], src[i + 1], src[i + 2]);
    }
    const maxIndex = Math.max(0, state.vertexCount - 1);
    return maxIndex > 65535 ? new Uint32Array(kept) : new Uint16Array(kept);
  }

  private applyUnderwearVisibility(hideUpper: boolean, hideLower: boolean): void {
    const bits = (hideUpper ? UW_ZONE_UPPER : 0) | (hideLower ? UW_ZONE_LOWER : 0);
    for (const uw of this.underwearMeshes) {
      const uwState = this.boundUnderwear.get(uw);
      if (!uwState) {
        uw.visible = !(hideUpper || hideLower);
        continue;
      }
      if (uwState.lastHideBits === bits) continue;
      uwState.lastHideBits = bits;
      if (hideUpper && hideLower) {
        uw.visible = false;
        continue;
      }
      if (!hideUpper && !hideLower) {
        uw.geometry.setIndex(uwState.originalIndex);
        uw.geometry.setDrawRange(0, Infinity);
        uw.visible = true;
        continue;
      }
      if (!uwState.hasUpper) {
        uw.geometry.setIndex(uwState.originalIndex);
        uw.geometry.setDrawRange(0, Infinity);
        uw.visible = !hideLower;
        continue;
      }
      if (!uwState.hasLower) {
        uw.geometry.setIndex(uwState.originalIndex);
        uw.geometry.setDrawRange(0, Infinity);
        uw.visible = !hideUpper;
        continue;
      }
      const src = uwState.originalIndex.array;
      const dst = uwState.workingIndex.array as Uint16Array | Uint32Array;
      let outLen = 0;
      for (let t = 0; t < uwState.triZones.length; t += 1) {
        const z = uwState.triZones[t];
        if ((z & bits) !== 0) continue;
        const i = t * 3;
        dst[outLen++] = src[i];
        dst[outLen++] = src[i + 1];
        dst[outLen++] = src[i + 2];
      }
      if (outLen === 0) {
        uw.visible = false;
      } else {
        uwState.workingIndex.needsUpdate = true;
        uw.geometry.setIndex(uwState.workingIndex);
        uw.geometry.setDrawRange(0, outLen);
        uw.visible = true;
      }
    }
  }

  restore(): void {
    if (this.bound) {
      this.bound.mesh.geometry.setIndex(this.bound.originalIndex);
      this.bound.mesh.geometry.setDrawRange(0, Infinity);
    }
    for (const uw of this.underwearMeshes) {
      const uwState = this.boundUnderwear.get(uw);
      if (uwState) {
        uw.geometry.setIndex(uwState.originalIndex);
        uw.geometry.setDrawRange(0, Infinity);
        uwState.lastHideBits = 0;
      }
      uw.visible = true;
    }
    for (const nm of this.nailMeshes) {
      nm.visible = true;
    }
    this.lastMaskKey = 'none';
  }

  reset(): void {
    this.restore();
    if (this.bound) {
      delete this.bound.mesh.userData.solavisOriginalIndex;
      this.bound.cachedMasks.clear();
      this.bound = null;
    }
    this.boundUnderwear.clear();
    this.underwearMeshes = [];
    this.nailMeshes = [];
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
  }
}
