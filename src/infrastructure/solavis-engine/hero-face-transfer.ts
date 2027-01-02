/**
 * hero-face-transfer — CC-14 synchronized multi-part hero face residual applicator for Solavis.
 * Location: src/infrastructure/solavis-engine/hero-face-transfer.ts
 *
 * Applies a hero's pure residual `R * detailStrength` onto `Body_Base` Skin AND synchronously
 * carries Lips, Eyelashes, Teeth, Tongue, Orc_Tusks, Eye_Left/Eye_Right (+ eye bone rest offsets),
 * and mounted 3D eyebrows (`cc03-eyebrows-*`) while preserving ALL vertex indices, bone skinning,
 * and ALL 217 shape keys (including all 52 ARKit LiveAct expressions).
 */
import * as THREE from 'three';
import { SolavisAaaFaceMaterialAdapter } from './face-aaa-materials';
import {
  MAX_HERO_FACE_BYTES,
  buildEyebrowKnnBindings,
  clampDetailStrength,
  computeMeshTopologyHash,
  isAllowedHeroFaceDeltaUrl,
  parseSolavisHeroFaceDelta,
  type EyebrowKnnBinding,
  type SolavisHeroFaceCompanionKey,
  type SolavisHeroFaceDeltaPayload,
} from './hero-face-transfer-math';

export {
  computeMeshTopologyHash,
  isAllowedHeroFaceDeltaUrl,
  parseSolavisHeroFaceDelta,
  type SolavisHeroFaceCompanionKey,
  type SolavisHeroFaceDeltaPayload,
  type SolavisHeroFaceEyeOffsets,
} from './hero-face-transfer-math';

interface ManagedMeshState {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  baseNormals: Float32Array | null;
}

interface EyebrowRootState {
  root: THREE.Object3D;
  meshes: Array<{
    mesh: THREE.Mesh;
    basePositions: Float32Array;
    bindings: readonly EyebrowKnnBinding[] | null;
    bindingsForUrl: string | null;
  }>;
}

interface EyeBoneState {
  node: THREE.Object3D;
  basePos: THREE.Vector3;
  appliedOffset: THREE.Vector3;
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

function meshMaterialName(obj: THREE.Mesh): string {
  return Array.isArray(obj.material)
    ? obj.material.map((m) => m?.name ?? '').join(' ')
    : (obj.material?.name ?? '');
}

function captureMeshState(mesh: THREE.Mesh): ManagedMeshState | null {
  const pos = mesh.geometry?.attributes?.position;
  if (!(pos instanceof THREE.BufferAttribute) || !(pos.array instanceof Float32Array)) return null;
  const norm = mesh.geometry.attributes.normal;
  return {
    mesh,
    basePositions: new Float32Array(pos.array),
    baseNormals: norm instanceof THREE.BufferAttribute && norm.array instanceof Float32Array
      ? new Float32Array(norm.array)
      : null,
  };
}

function restoreMeshState(state: ManagedMeshState): void {
  const geom = state.mesh.geometry;
  const pos = geom.attributes.position as THREE.BufferAttribute;
  if (pos.array.length !== state.basePositions.length) return;
  (pos.array as Float32Array).set(state.basePositions);
  pos.needsUpdate = true;
  const norm = geom.attributes.normal;
  if (state.baseNormals && norm instanceof THREE.BufferAttribute && norm.array.length === state.baseNormals.length) {
    (norm.array as Float32Array).set(state.baseNormals);
    norm.needsUpdate = true;
  }
  geom.computeBoundingSphere();
}

export class SolavisHeroFaceController {
  private mesh: THREE.Mesh | null = null;
  private basePositions: Float32Array | null = null;
  private baseNormals: Float32Array | null = null;
  private baseComputedNormals: Float32Array | null = null;
  private skinTopologyHash: string | null = null;
  private companions = new Map<SolavisHeroFaceCompanionKey, ManagedMeshState>();
  private eyeMeshes: { left: ManagedMeshState | null; right: ManagedMeshState | null } = { left: null, right: null };
  private eyeBones: { left: EyeBoneState | null; right: EyeBoneState | null } = { left: null, right: null };
  private eyebrowRoots = new Map<THREE.Object3D, EyebrowRootState>();
  private detailStrength = 1;
  private appliedUrl: string | null = null;
  private appliedPayload: SolavisHeroFaceDeltaPayload | null = null;
  private activeUrl: string | null = null;
  private readonly cache = new Map<string, SolavisHeroFaceDeltaPayload>();
  private readonly failedUrls = new Set<string>();
  private readonly inFlight = new Map<string, Promise<SolavisHeroFaceDeltaPayload | null>>();
  private readonly fetchControllers = new Map<string, AbortController>();
  private readonly aaaAdapter = new SolavisAaaFaceMaterialAdapter();
  private readonly pbrTextureCache = new Map<string, THREE.Texture>();
  private readonly pbrTextureInFlight = new Set<string>();
  private readonly textureLoader = new THREE.TextureLoader();
  private activeOnReady: (() => void) | null = null;
  private loadToken = 0;
  private disposed = false;

  bind(root: THREE.Object3D | null, eyeBoneNodes?: { left?: THREE.Object3D | null; right?: THREE.Object3D | null }): void {
    this.restore();
    this.mesh = null;
    this.basePositions = null;
    this.baseNormals = null;
    this.baseComputedNormals = null;
    this.skinTopologyHash = null;
    this.companions.clear();
    this.eyeMeshes = { left: null, right: null };
    this.eyeBones = { left: null, right: null };
    this.appliedUrl = null;
    this.appliedPayload = null;
    this.activeUrl = null;
    if (!root) return;

    let candidate: THREE.Mesh | null = null;
    let bestVerts = -1;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || isExcludedSubtree(obj)) return;
      const matName = meshMaterialName(obj).toLowerCase();
      const isBodyBase = /body_base/i.test(obj.name);
      const isTusks = /orc_tusks/i.test(obj.name) || /\btusks?\b/i.test(matName);
      const pos = obj.geometry?.attributes?.position;
      if (!(pos instanceof THREE.BufferAttribute) || !(pos.array instanceof Float32Array)) return;

      if (isBodyBase && /\bskin\b/.test(matName) && pos.count > bestVerts) {
        bestVerts = pos.count;
        candidate = obj;
      } else if (isBodyBase && /\blips?\b/.test(matName) && !this.companions.has('lips')) {
        const st = captureMeshState(obj);
        if (st) this.companions.set('lips', st);
      } else if (isBodyBase && /eyelash/.test(matName) && !this.companions.has('eyelashes')) {
        const st = captureMeshState(obj);
        if (st) this.companions.set('eyelashes', st);
      } else if (isBodyBase && /teeth/.test(matName) && !this.companions.has('teeth')) {
        const st = captureMeshState(obj);
        if (st) this.companions.set('teeth', st);
      } else if (isBodyBase && /tongue/.test(matName) && !this.companions.has('tongue')) {
        const st = captureMeshState(obj);
        if (st) this.companions.set('tongue', st);
      } else if (isTusks && !this.companions.has('orcTusks')) {
        const st = captureMeshState(obj);
        if (st) this.companions.set('orcTusks', st);
      } else if (isBodyBase && /eye_left/.test(matName) && !this.eyeMeshes.left) {
        this.eyeMeshes.left = captureMeshState(obj);
      } else if (isBodyBase && /eye_right/.test(matName) && !this.eyeMeshes.right) {
        this.eyeMeshes.right = captureMeshState(obj);
      }
    });

    if (eyeBoneNodes?.left) {
      this.eyeBones.left = { node: eyeBoneNodes.left, basePos: eyeBoneNodes.left.position.clone(), appliedOffset: new THREE.Vector3() };
    }
    if (eyeBoneNodes?.right) {
      this.eyeBones.right = { node: eyeBoneNodes.right, basePos: eyeBoneNodes.right.position.clone(), appliedOffset: new THREE.Vector3() };
    }
    if (!candidate) return;

    const skinMesh = candidate as THREE.Mesh;
    const geom = skinMesh.geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const norm = geom.attributes.normal;
    this.mesh = skinMesh;
    this.basePositions = new Float32Array(pos.array as Float32Array);
    const fullIdx = (skinMesh.userData?.solavisOriginalIndex as THREE.BufferAttribute | undefined) ?? geom.index;
    if (fullIdx && (fullIdx.array instanceof Uint16Array || fullIdx.array instanceof Uint32Array || fullIdx.array instanceof Int32Array)) {
      this.skinTopologyHash = computeMeshTopologyHash(pos.count, fullIdx.array);
    }
    this.baseNormals =
      norm instanceof THREE.BufferAttribute && norm.array instanceof Float32Array
        ? new Float32Array(norm.array)
        : null;
    if (this.baseNormals && norm instanceof THREE.BufferAttribute) {
      const savedIdx = geom.index;
      if (fullIdx && savedIdx !== fullIdx) geom.setIndex(fullIdx);
      geom.computeVertexNormals();
      this.baseComputedNormals = new Float32Array(norm.array as Float32Array);
      (norm.array as Float32Array).set(this.baseNormals);
      norm.needsUpdate = true;
      if (fullIdx && savedIdx !== fullIdx) geom.setIndex(savedIdx);
    }
    for (const eb of this.eyebrowRoots.values()) {
      for (const em of eb.meshes) {
        em.bindings = null;
        em.bindingsForUrl = null;
      }
    }
  }

  getDetailStrength(): number {
    return this.detailStrength;
  }

  setDetailStrength(strength: number): void {
    const next = clampDetailStrength(strength);
    if (Math.abs(next - this.detailStrength) < 1e-4) return;
    this.detailStrength = next;
    if (this.appliedUrl && this.appliedPayload) {
      this.applyPayload(this.appliedUrl, this.appliedPayload);
    }
  }

  registerEyebrowRoot(root: THREE.Object3D): void {
    if (this.disposed || this.eyebrowRoots.has(root)) return;
    const meshes: EyebrowRootState['meshes'] = [];
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const pos = obj.geometry?.attributes?.position;
      if (!(pos instanceof THREE.BufferAttribute) || !(pos.array instanceof Float32Array)) return;
      meshes.push({
        mesh: obj,
        basePositions: new Float32Array(pos.array),
        bindings: null,
        bindingsForUrl: null,
      });
    });
    if (meshes.length === 0) return;
    this.eyebrowRoots.set(root, { root, meshes });
    if (this.appliedUrl && this.appliedPayload) {
      this.applyEyebrows(this.appliedUrl, this.appliedPayload, this.detailStrength);
    }
  }

  unregisterEyebrowRoot(root: THREE.Object3D): void {
    const st = this.eyebrowRoots.get(root);
    if (!st) return;
    for (const em of st.meshes) {
      const pos = em.mesh.geometry?.attributes?.position;
      if (pos instanceof THREE.BufferAttribute && pos.array.length === em.basePositions.length) {
        (pos.array as Float32Array).set(em.basePositions);
        pos.needsUpdate = true;
        em.mesh.geometry.computeBoundingSphere();
      }
    }
    this.eyebrowRoots.delete(root);
  }

  applyUrl(url: string | null, onReady?: () => void): void {
    if (this.disposed) return;
    if (!url || !isAllowedHeroFaceDeltaUrl(url)) {
      this.loadToken += 1;
      this.activeUrl = null;
      this.restore();
      return;
    }
    this.activeUrl = url;
    this.activeOnReady = onReady ?? null;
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
          const res = await fetch(url, { method: 'GET', credentials: 'same-origin', signal: ac.signal });
          if (!res.ok) { this.failedUrls.add(url); return null; }
          if ((res.headers.get('content-type') ?? '').includes('text/html')) { this.failedUrls.add(url); return null; }
          const cl = Number(res.headers.get('content-length') ?? '0');
          if (Number.isFinite(cl) && cl > MAX_HERO_FACE_BYTES) { this.failedUrls.add(url); return null; }
          const text = await res.text();
          if (text.length > MAX_HERO_FACE_BYTES) { this.failedUrls.add(url); return null; }
          const parsed = parseSolavisHeroFaceDelta(JSON.parse(text) as unknown);
          if (!parsed) { this.failedUrls.add(url); return null; }
          this.cache.set(url, parsed);
          if (this.cache.size > 8) {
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
      if (fullIndex && savedIndex !== fullIndex) geom.setIndex(fullIndex);
      geom.computeVertexNormals();
      if (fullIndex && savedIndex !== fullIndex) geom.setIndex(savedIndex);
      if (affectedVertices && affectedVertices.size > 0 && this.baseComputedNormals) {
        const nextNorms = normAttr.array as Float32Array;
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

  private applyEyebrows(url: string, payload: SolavisHeroFaceDeltaPayload, s: number): void {
    if (!this.basePositions) return;
    const d = payload.deltas;
    for (const st of this.eyebrowRoots.values()) {
      for (const em of st.meshes) {
        const pos = em.mesh.geometry?.attributes?.position;
        if (!(pos instanceof THREE.BufferAttribute) || pos.array.length !== em.basePositions.length) continue;
        const arr = pos.array as Float32Array;
        arr.set(em.basePositions);
        if (s > 1e-4 && d.length > 0) {
          if (em.bindingsForUrl !== url || !em.bindings) {
            em.bindings = buildEyebrowKnnBindings(em.basePositions, this.basePositions, d);
            em.bindingsForUrl = url;
          }
          for (const b of em.bindings) {
            let dx = 0; let dy = 0; let dz = 0;
            for (let j = 0; j < b.skinIndices.length; j += 1) {
              const t = b.skinIndices[j];
              const w = b.skinWeights[j];
              dx += d[t + 1] * w;
              dy += d[t + 2] * w;
              dz += d[t + 3] * w;
            }
            const o = b.vertIndex * 3;
            arr[o] += dx * s;
            arr[o + 1] += dy * s;
            arr[o + 2] += dz * s;
          }
        }
        pos.needsUpdate = true;
        em.mesh.geometry.computeBoundingSphere();
      }
    }
  }

  private applyPayload(url: string, payload: SolavisHeroFaceDeltaPayload): void {
    if (!this.mesh || !this.basePositions) return;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    // Fail-closed atomic validation: reject BEFORE mutating any mesh, bone, or eyebrow buffer
    if (pos.count !== payload.vertexCount || this.basePositions.length !== pos.count * 3) {
      this.restore();
      return;
    }
    if (payload.formatVersion === 2) {
      if (
        !this.skinTopologyHash ||
        payload.masterVersion !== 'cc01-master1' ||
        payload.topologyHash !== this.skinTopologyHash
      ) {
        this.restore();
        return;
      }
    } else if (payload.topologyHash && (!this.skinTopologyHash || payload.topologyHash !== this.skinTopologyHash)) {
      this.restore();
      return;
    }
    if (payload.companionDeltas) {
      for (const [key, state] of this.companions) {
        const tuples = payload.companionDeltas[key];
        if (!tuples) continue;
        const cPos = state.mesh.geometry.attributes.position as THREE.BufferAttribute;
        if (cPos.array.length !== state.basePositions.length) {
          this.restore();
          return;
        }
        for (let i = 0; i < tuples.length; i += 4) {
          const vi = tuples[i];
          if (!Number.isInteger(vi) || vi < 0 || vi >= cPos.count) {
            this.restore();
            return;
          }
        }
      }
    }

    const s = this.detailStrength;
    const arr = pos.array as Float32Array;
    arr.set(this.basePositions);
    const affected = new Set<number>();
    if (s > 1e-4) {
      const d = payload.deltas;
      for (let i = 0; i < d.length; i += 4) {
        const vi = d[i];
        affected.add(vi);
        const o = vi * 3;
        arr[o] += d[i + 1] * s;
        arr[o + 1] += d[i + 2] * s;
        arr[o + 2] += d[i + 3] * s;
      }
    }
    pos.needsUpdate = true;
    this.recomputeNormalsOnFullIndex(affected);
    this.mesh.geometry.computeBoundingSphere();

    // Synchronously apply companion deltas (Lips, Eyelashes, Teeth, Tongue, Orc_Tusks)
    for (const [key, state] of this.companions) {
      const cPos = state.mesh.geometry.attributes.position as THREE.BufferAttribute;
      if (cPos.array.length !== state.basePositions.length) continue;
      const cArr = cPos.array as Float32Array;
      cArr.set(state.basePositions);
      const tuples = payload.companionDeltas?.[key];
      let moved = false;
      if (s > 1e-4 && tuples && tuples.length > 0) {
        for (let i = 0; i < tuples.length; i += 4) {
          const vi = tuples[i];
          if (vi >= 0 && vi < cPos.count) {
            const o = vi * 3;
            cArr[o] += tuples[i + 1] * s;
            cArr[o + 1] += tuples[i + 2] * s;
            cArr[o + 2] += tuples[i + 3] * s;
            moved = true;
          }
        }
      }
      cPos.needsUpdate = true;
      const cNorm = state.mesh.geometry.attributes.normal;
      if (moved && (key === 'lips' || key === 'eyelashes' || key === 'orcTusks')) {
        state.mesh.geometry.computeVertexNormals();
      } else if (state.baseNormals && cNorm instanceof THREE.BufferAttribute && cNorm.array.length === state.baseNormals.length) {
        (cNorm.array as Float32Array).set(state.baseNormals);
        cNorm.needsUpdate = true;
      }
      state.mesh.geometry.computeBoundingSphere();
    }

    // Apply eye translation ONCE: via the driving bone on skinned rigs (avoids double-offsetting
    // bone-weighted eyeball vertices), or directly to the mesh buffer when no bone is bound.
    for (const side of ['left', 'right'] as const) {
      const off = payload.eyeOffsets?.[side];
      const ox = off ? off[0] * s : 0;
      const oy = off ? off[1] * s : 0;
      const oz = off ? off[2] * s : 0;
      const eb = this.eyeBones[side];
      if (eb) {
        eb.node.position.set(eb.basePos.x + ox, eb.basePos.y + oy, eb.basePos.z + oz);
        eb.appliedOffset.set(ox, oy, oz);
        continue;
      }
      const em = this.eyeMeshes[side];
      if (em) {
        const ePos = em.mesh.geometry.attributes.position as THREE.BufferAttribute;
        if (ePos.array.length === em.basePositions.length) {
          const eArr = ePos.array as Float32Array;
          eArr.set(em.basePositions);
          if (s > 1e-4 && (ox !== 0 || oy !== 0 || oz !== 0)) {
            for (let i = 0; i < eArr.length; i += 3) {
              eArr[i] += ox;
              eArr[i + 1] += oy;
              eArr[i + 2] += oz;
            }
          }
          ePos.needsUpdate = true;
          em.mesh.geometry.computeBoundingSphere();
        }
      }
    }

    this.applyEyebrows(url, payload, s);
    this.appliedUrl = url;
    this.appliedPayload = payload;
    this.ensurePbrTexture(payload.normalMapUrl, url);
    this.ensurePbrTexture(payload.roughnessMapUrl, url);
    this.applyAaaMaterialOverrides();
  }

  private ensurePbrTexture(texUrl: string | undefined, ownerUrl: string): void {
    if (!texUrl || this.disposed || this.pbrTextureCache.has(texUrl) || this.pbrTextureInFlight.has(texUrl) || this.failedUrls.has(texUrl)) {
      return;
    }
    this.pbrTextureInFlight.add(texUrl);
    const token = this.loadToken;
    this.textureLoader.load(
      texUrl,
      (tex) => {
        this.pbrTextureInFlight.delete(texUrl);
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.NoColorSpace;
        tex.flipY = false;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        this.pbrTextureCache.set(texUrl, tex);
        if (this.activeUrl === ownerUrl && token === this.loadToken) {
          this.applyAaaMaterialOverrides();
          this.activeOnReady?.();
        }
      },
      undefined,
      () => {
        this.pbrTextureInFlight.delete(texUrl);
        this.failedUrls.add(texUrl);
      },
    );
  }

  applyAaaMaterialOverrides(): void {
    if (this.disposed || !this.appliedPayload) return;
    const normalMap = this.appliedPayload.normalMapUrl
      ? (this.pbrTextureCache.get(this.appliedPayload.normalMapUrl) ?? null)
      : null;
    const roughnessMap = this.appliedPayload.roughnessMapUrl
      ? (this.pbrTextureCache.get(this.appliedPayload.roughnessMapUrl) ?? null)
      : null;
    this.aaaAdapter.apply(
      this.mesh,
      this.companions.get('lips')?.mesh ?? null,
      [this.eyeMeshes.left?.mesh ?? null, this.eyeMeshes.right?.mesh ?? null],
      { normalMap, roughnessMap, detailStrength: this.detailStrength },
      this.companions.get('teeth')?.mesh ?? null,
      this.companions.get('tongue')?.mesh ?? null,
    );
  }

  restore(): void {
    if (this.mesh && this.basePositions && this.appliedUrl) {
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
    }
    for (const st of this.companions.values()) restoreMeshState(st);
    if (this.eyeMeshes.left) restoreMeshState(this.eyeMeshes.left);
    if (this.eyeMeshes.right) restoreMeshState(this.eyeMeshes.right);
    for (const side of ['left', 'right'] as const) {
      const eb = this.eyeBones[side];
      if (eb) {
        eb.node.position.copy(eb.basePos);
        eb.appliedOffset.set(0, 0, 0);
      }
    }
    for (const st of this.eyebrowRoots.values()) {
      for (const em of st.meshes) {
        const pos = em.mesh.geometry?.attributes?.position;
        if (pos instanceof THREE.BufferAttribute && pos.array.length === em.basePositions.length) {
          (pos.array as Float32Array).set(em.basePositions);
          pos.needsUpdate = true;
          em.mesh.geometry.computeBoundingSphere();
        }
      }
    }
    this.aaaAdapter.restore();
    this.appliedUrl = null;
    this.appliedPayload = null;
  }

  reset(): void {
    this.loadToken += 1;
    this.activeUrl = null;
    this.activeOnReady = null;
    for (const ac of this.fetchControllers.values()) ac.abort();
    this.fetchControllers.clear();
    this.restore();
    this.failedUrls.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
    this.aaaAdapter.dispose();
    for (const tex of this.pbrTextureCache.values()) tex.dispose();
    this.pbrTextureCache.clear();
    this.pbrTextureInFlight.clear();
    this.mesh = null;
    this.basePositions = null;
    this.baseNormals = null;
    this.baseComputedNormals = null;
    this.skinTopologyHash = null;
    this.companions.clear();
    this.eyeMeshes = { left: null, right: null };
    this.eyeBones = { left: null, right: null };
    this.eyebrowRoots.clear();
    this.cache.clear();
    this.inFlight.clear();
  }
}
