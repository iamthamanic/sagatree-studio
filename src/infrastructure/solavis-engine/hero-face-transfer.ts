/**
 * hero-face-transfer — Sparse Shrinkwrap hero face delta applicator for Solavis.
 * Location: src/infrastructure/solavis-engine/hero-face-transfer.ts
 *
 * Applies a hero's sparse head vertex delta directly onto `Body_Base`'s base `position`
 * buffer while leaving ALL vertex indices, bone skinning, and ALL 217 shape keys
 * (including all 52 ARKit LiveAct expressions) completely untouched and additive.
 */
import * as THREE from 'three';

export interface SolavisHeroFaceDeltaPayload {
  readonly vertexCount: number;
  /** Flat tuples `[vertexIndex, dx, dy, dz, ...]`. */
  readonly deltas: readonly number[];
}

const MAX_HERO_FACE_VERTS = 131_072;
const MAX_HERO_FACE_DELTA_MAG = 0.02;
const MAX_HERO_FACE_BYTES = 512 * 1024;
const MAX_HERO_FACE_CACHE = 8;
const ALLOWED_HERO_FACE_URL_RE = /^\/assets\/avatars\/species\/hero-faces\/[a-z0-9-]+-face-delta\.json$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isExcludedSubtree(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const n = cur.name;
    if (
      n.startsWith('cc03-') ||
      n.startsWith('skinned-') ||
      n.startsWith('rigid-') ||
      n === 'saga-skinned-wearables' ||
      n === 'saga-rigid-equipment'
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

export function isAllowedHeroFaceDeltaUrl(url: string): boolean {
  return typeof url === 'string' && ALLOWED_HERO_FACE_URL_RE.test(url);
}

export function parseSolavisHeroFaceDelta(raw: unknown): SolavisHeroFaceDeltaPayload | null {
  if (!isPlainRecord(raw)) return null;
  if (!Object.hasOwn(raw, 'vertexCount') || !Object.hasOwn(raw, 'deltas')) return null;
  const vertexCount = raw.vertexCount;
  const deltas = raw.deltas;
  if (
    typeof vertexCount !== 'number' ||
    !Number.isInteger(vertexCount) ||
    vertexCount <= 0 ||
    vertexCount > MAX_HERO_FACE_VERTS
  ) {
    return null;
  }
  if (!Array.isArray(deltas) || deltas.length % 4 !== 0 || deltas.length > vertexCount * 4) {
    return null;
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < deltas.length; i += 4) {
    const idx = deltas[i];
    const dx = deltas[i + 1];
    const dy = deltas[i + 2];
    const dz = deltas[i + 3];
    if (
      typeof idx !== 'number' ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx >= vertexCount ||
      seen.has(idx) ||
      typeof dx !== 'number' ||
      typeof dy !== 'number' ||
      typeof dz !== 'number' ||
      !Number.isFinite(dx) ||
      !Number.isFinite(dy) ||
      !Number.isFinite(dz) ||
      Math.hypot(dx, dy, dz) > MAX_HERO_FACE_DELTA_MAG
    ) {
      return null;
    }
    seen.add(idx);
    out.push(idx, dx, dy, dz);
  }
  return { vertexCount, deltas: out };
}

export class SolavisHeroFaceController {
  private mesh: THREE.Mesh | null = null;
  private basePositions: Float32Array | null = null;
  private baseNormals: Float32Array | null = null;
  private baseComputedNormals: Float32Array | null = null;
  private appliedUrl: string | null = null;
  private activeUrl: string | null = null;
  private readonly cache = new Map<string, SolavisHeroFaceDeltaPayload>();
  private readonly failedUrls = new Set<string>();
  private readonly inFlight = new Map<string, Promise<SolavisHeroFaceDeltaPayload | null>>();
  private readonly fetchControllers = new Map<string, AbortController>();
  private loadToken = 0;
  private disposed = false;

  bind(root: THREE.Object3D | null): void {
    this.restore();
    this.mesh = null;
    this.basePositions = null;
    this.baseNormals = null;
    this.baseComputedNormals = null;
    this.appliedUrl = null;
    this.activeUrl = null;
    if (!root) return;

    let candidate: THREE.Mesh | null = null;
    let bestVerts = -1;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || isExcludedSubtree(obj)) return;
      const matName = Array.isArray(obj.material)
        ? obj.material.map((m) => m?.name ?? '').join(' ')
        : (obj.material?.name ?? '');
      const isSkin = /body_base/i.test(obj.name) && /skin/i.test(matName);
      const pos = obj.geometry?.attributes?.position;
      if (isSkin && pos instanceof THREE.BufferAttribute && pos.array instanceof Float32Array && pos.count > bestVerts) {
        bestVerts = pos.count;
        candidate = obj;
      }
    });
    if (!candidate) return;
    const geom = (candidate as THREE.Mesh).geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const norm = geom.attributes.normal;
    this.mesh = candidate;
    this.basePositions = new Float32Array(pos.array as Float32Array);
    this.baseNormals =
      norm instanceof THREE.BufferAttribute && norm.array instanceof Float32Array
        ? new Float32Array(norm.array)
        : null;
    if (this.baseNormals && norm instanceof THREE.BufferAttribute) {
      const savedIdx = geom.index;
      const fullIdx = (candidate as THREE.Mesh).userData?.solavisOriginalIndex as THREE.BufferAttribute | undefined;
      if (fullIdx && savedIdx !== fullIdx) geom.setIndex(fullIdx);
      geom.computeVertexNormals();
      this.baseComputedNormals = new Float32Array(norm.array as Float32Array);
      (norm.array as Float32Array).set(this.baseNormals);
      norm.needsUpdate = true;
      if (fullIdx && savedIdx !== fullIdx) geom.setIndex(savedIdx);
    }
  }

  /**
   * Apply a delta JSON URL (or `null` to restore base `Body_Base`).
   * Calls `onReady()` asynchronously if fetched for the first time.
   */
  applyUrl(url: string | null, onReady?: () => void): void {
    if (this.disposed) return;
    if (!url || !isAllowedHeroFaceDeltaUrl(url)) {
      this.loadToken += 1;
      this.activeUrl = null;
      this.restore();
      return;
    }
    this.activeUrl = url;
    if (this.appliedUrl === url) return;
    const cached = this.cache.get(url);
    if (cached) {
      this.cache.delete(url);
      this.cache.set(url, cached);
      this.applyPayload(url, cached);
      return;
    }
    if (this.failedUrls.has(url) || typeof fetch !== 'function') return;
    const token = ++this.loadToken;
    for (const [inflightUrl, ac] of this.fetchControllers) {
      if (inflightUrl !== url) {
        ac.abort();
        this.fetchControllers.delete(inflightUrl);
      }
    }
    let pending = this.inFlight.get(url);
    if (!pending) {
      const ac = new AbortController();
      this.fetchControllers.set(url, ac);
      pending = (async () => {
        try {
          const res = await fetch(url, {
            method: 'GET',
            credentials: 'same-origin',
            signal: ac.signal,
          });
          if (!res.ok) {
            this.failedUrls.add(url);
            return null;
          }
          const ct = res.headers.get('content-type') ?? '';
          if (ct.includes('text/html')) {
            this.failedUrls.add(url);
            return null;
          }
          const cl = Number(res.headers.get('content-length') ?? '0');
          if (Number.isFinite(cl) && cl > MAX_HERO_FACE_BYTES) {
            this.failedUrls.add(url);
            return null;
          }
          const text = await res.text();
          if (text.length > MAX_HERO_FACE_BYTES) {
            this.failedUrls.add(url);
            return null;
          }
          const json: unknown = JSON.parse(text);
          const parsed = parseSolavisHeroFaceDelta(json);
          if (!parsed) {
            this.failedUrls.add(url);
            return null;
          }
          this.cache.set(url, parsed);
          if (this.cache.size > MAX_HERO_FACE_CACHE) {
            const oldest = this.cache.keys().next().value;
            if (typeof oldest === 'string') this.cache.delete(oldest);
          }
          return parsed;
        } catch {
          if (!ac.signal.aborted) this.failedUrls.add(url);
          return null;
        } finally {
          if (this.fetchControllers.get(url) === ac) this.fetchControllers.delete(url);
          this.inFlight.delete(url);
        }
      })();
      this.inFlight.set(url, pending);
    }
    void pending.then((payload) => {
      if (this.disposed || !payload || this.activeUrl !== url || token !== this.loadToken) return;
      this.applyPayload(url, payload);
      onReady?.();
    });
  }

  private recomputeNormalsOnFullIndex(affectedVertices?: Set<number>): void {
    const mesh = this.mesh;
    if (!mesh) return;
    const geom = mesh.geometry;
    const normAttr = geom.attributes.normal;
    if (this.baseNormals && normAttr instanceof THREE.BufferAttribute && normAttr.array.length === this.baseNormals.length) {
      const savedIndex = geom.index;
      const fullIndex = mesh.userData?.solavisOriginalIndex as THREE.BufferAttribute | undefined;
      if (fullIndex && savedIndex !== fullIndex) {
        geom.setIndex(fullIndex);
      }
      geom.computeVertexNormals();
      if (fullIndex && savedIndex !== fullIndex) {
        geom.setIndex(savedIndex);
      }
      if (affectedVertices && affectedVertices.size > 0 && this.baseComputedNormals) {
        const nextNorms = normAttr.array as Float32Array;
        // Apply normal DELTA (recomputed - baseComputed) on top of authored normals so zero seam step appears
        for (let v = 0; v < normAttr.count; v += 1) {
          const o = v * 3;
          if (!affectedVertices.has(v)) {
            nextNorms[o] = this.baseNormals[o];
            nextNorms[o + 1] = this.baseNormals[o + 1];
            nextNorms[o + 2] = this.baseNormals[o + 2];
            continue;
          }
          const nx = this.baseNormals[o] + (nextNorms[o] - this.baseComputedNormals[o]);
          const ny = this.baseNormals[o + 1] + (nextNorms[o + 1] - this.baseComputedNormals[o + 1]);
          const nz = this.baseNormals[o + 2] + (nextNorms[o + 2] - this.baseComputedNormals[o + 2]);
          const len = Math.hypot(nx, ny, nz);
          if (len > 1e-6) {
            nextNorms[o] = nx / len;
            nextNorms[o + 1] = ny / len;
            nextNorms[o + 2] = nz / len;
          } else {
            nextNorms[o] = this.baseNormals[o];
            nextNorms[o + 1] = this.baseNormals[o + 1];
            nextNorms[o + 2] = this.baseNormals[o + 2];
          }
        }
      }
      normAttr.needsUpdate = true;
      return;
    }
    const savedIndex = geom.index;
    const fullIndex = mesh.userData?.solavisOriginalIndex as THREE.BufferAttribute | undefined;
    if (fullIndex && savedIndex !== fullIndex) {
      geom.setIndex(fullIndex);
      geom.computeVertexNormals();
      geom.setIndex(savedIndex);
    } else {
      geom.computeVertexNormals();
    }
  }

  private applyPayload(url: string, payload: SolavisHeroFaceDeltaPayload): void {
    if (!this.mesh || !this.basePositions) return;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    if (pos.count !== payload.vertexCount || this.basePositions.length !== pos.count * 3) return;
    const arr = pos.array as Float32Array;
    arr.set(this.basePositions);
    const d = payload.deltas;
    const affected = new Set<number>();
    for (let i = 0; i < d.length; i += 4) {
      const vi = d[i];
      affected.add(vi);
      const baseIdx = vi * 3;
      arr[baseIdx] += d[i + 1];
      arr[baseIdx + 1] += d[i + 2];
      arr[baseIdx + 2] += d[i + 3];
    }
    pos.needsUpdate = true;
    this.recomputeNormalsOnFullIndex(affected);
    this.mesh.geometry.computeBoundingSphere();
    this.appliedUrl = url;
  }

  restore(): void {
    if (!this.mesh || !this.basePositions || !this.appliedUrl) return;
    const geom = this.mesh.geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    if (pos.array.length === this.basePositions.length) {
      (pos.array as Float32Array).set(this.basePositions);
      pos.needsUpdate = true;
      const norm = geom.attributes.normal;
      if (this.baseNormals && norm instanceof THREE.BufferAttribute && norm.array.length === this.baseNormals.length) {
        (norm.array as Float32Array).set(this.baseNormals);
        norm.needsUpdate = true;
      } else {
        this.recomputeNormalsOnFullIndex();
      }
      geom.computeBoundingSphere();
    }
    this.appliedUrl = null;
  }

  reset(): void {
    this.loadToken += 1;
    this.activeUrl = null;
    for (const ac of this.fetchControllers.values()) ac.abort();
    this.fetchControllers.clear();
    this.restore();
    this.failedUrls.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
    this.mesh = null;
    this.basePositions = null;
    this.baseNormals = null;
    this.baseComputedNormals = null;
    this.cache.clear();
    this.inFlight.clear();
  }
}
