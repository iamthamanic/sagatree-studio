/**
 * cloth-xpbd-solver — Hybrid Anim-Mesh + XPBD Handle-Cage Cloth Solver (CC-12, #1588).
 * Location: src/infrastructure/solavis-engine/cloth-xpbd-solver.ts
 *
 * Implements UE5 Chaos Cloth / RAGE hybrid cloth primitives in zero-alloc TypeScript/Three.js:
 * - `Max Distance` vertex mask (`0` = 100% GPU-skinned anim mesh, 0 mm drift; `> 0` = simulated)
 * - Reduced Handle-Cage (`<= maxSimHandles`) with boundary-aware top-3 transfer
 * - XPBD Distance + Bending + Tether (LRA), continuous-time Anim Drive/damping, O(1) Backstop
 * - Proper `SkinnedMesh` bindMatrix/boneMatrices world-to-local displacement & normal skinning
 * - Quality tiers: `high` (4 substeps), `balanced` (3 substeps), `lite` (single-pass spring + VRMSpringBone), `frozen`
 *
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import {
  projectPointOutsideCapsule,
  type SolavisClothCapsule,
} from './cloth-capsule-colliders';
import type { SolavisQualityTier } from './quality';
import {
  SOLAVIS_CLOTH_PIN_EPS,
  type SolavisClothConfigLike,
  applyPreMatrixToNodeBlendMat,
  buildSolavisClothHandleTopology,
  clampFinite,
  computeDetachedSkinPreMatrix,
  computeSolavisMorphSignature,
  evaluateSolavisMorphedRest,
  invertRowMajor3x3Into,
  mergeSolavisClothConfig,
  recomputeSolavisPairRestLengths,
  updateSolavisNodeRestNormals,
} from './cloth-xpbd-topology';

export const SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE = '_SAGATREE_CLOTH_MAXDIST';
export type SolavisClothTierMode = 'xpbd' | 'lite-spring' | 'frozen';
export type SolavisClothConfig = SolavisClothConfigLike;

export const DEFAULT_SOLAVIS_CLOTH_CONFIG: SolavisClothConfig = Object.freeze({
  maxDistanceScaleM: 0.18,
  backstopRadiusM: 0.06,
  backstopDistanceM: 0.0,
  gravity: Object.freeze([0, -9.81, 0]) as readonly [number, number, number],
  wind: Object.freeze([0, 0, 0]) as readonly [number, number, number],
  damping: 0.04,
  drag: 0.02,
  animDriveStiffness: 0.12,
  distanceCompliance: 0.0001,
  bendingCompliance: 0.02,
  tetherStiffness: 0.95,
  tetherMaxStretch: 1.04,
  substepsHigh: 4,
  substepsBalanced: 3,
  colliderMarginM: 0.008,
  teleportResetDistanceM: 0.65,
  maxSimHandles: 160,
});

export interface SolavisClothSpringBoneManagerLike {
  update(delta: number): void;
  reset?(): void;
}

export interface SolavisClothSolverOptions {
  readonly config?: Partial<SolavisClothConfig>;
  readonly maxDistanceMask?: Float32Array;
  readonly allowVertexColorMask?: boolean;
  readonly springBoneManager?: SolavisClothSpringBoneManagerLike;
}

export interface SolavisClothStepInput {
  readonly dtSec: number;
  readonly quality: SolavisQualityTier;
  readonly prefersReducedMotion: boolean;
  readonly capsules?: readonly SolavisClothCapsule[];
  readonly wind?: readonly [number, number, number];
  readonly animTargetPositions?: Float32Array;
  readonly animTargetNormals?: Float32Array;
  readonly applyToGeometry?: boolean;
  readonly skipSkeletonUpdate?: boolean;
}

export interface SolavisClothSimulationStats {
  mode: SolavisClothTierMode;
  simNodeCount: number;
  pinnedRenderVertCount: number;
  freeRenderVertCount: number;
  distanceConstraintCount: number;
  bendingConstraintCount: number;
  tetherConstraintCount: number;
  lastStepMs: number;
  capsuleCollisionsResolved: number;
  backstopsResolved: number;
}

const PIN_EPS = SOLAVIS_CLOTH_PIN_EPS;
const MAX_DT_SEC = 1 / 30;
const MAX_SPEED_MPS = 12;

export function resolveSolavisClothTierMode(
  quality: SolavisQualityTier,
  prefersReducedMotion: boolean,
): SolavisClothTierMode {
  if (prefersReducedMotion) return 'frozen';
  if (quality === 'lite') return 'lite-spring';
  return 'xpbd';
}

export function extractSolavisClothMaxDistanceMask(
  geometry: THREE.BufferGeometry,
  explicitMask?: Float32Array,
  allowVertexColorMask = false,
): Float32Array {
  const posAttr = geometry.getAttribute('position');
  const vertCount = posAttr ? posAttr.count : 0;
  const out = new Float32Array(vertCount);
  if (vertCount === 0) return out;
  const source = explicitMask ?? null;
  if (source) {
    const n = Math.min(vertCount, source.length);
    for (let i = 0; i < n; i += 1) {
      const v = source[i];
      out[i] = Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0;
    }
    return out;
  }
  const attr =
    geometry.getAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE)
    ?? geometry.getAttribute(SOLAVIS_CLOTH_MAXDIST_ATTRIBUTE.toLowerCase())
    ?? (allowVertexColorMask ? geometry.getAttribute('color') : undefined);
  if (attr) {
    for (let i = 0; i < vertCount; i += 1) {
      const v = attr.getX(i);
      out[i] = Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0;
    }
  }
  return out;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function mergeConfig(partial?: Partial<SolavisClothConfig>): SolavisClothConfig {
  return mergeSolavisClothConfig(DEFAULT_SOLAVIS_CLOTH_CONFIG, partial);
}

function getComp(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, k: number): number {
  return k === 0 ? attr.getX(i) : k === 1 ? attr.getY(i) : k === 2 ? attr.getZ(i) : attr.getW(i);
}

export class SolavisHybridClothSolver {
  private readonly geometry: THREE.BufferGeometry;
  private readonly mesh: THREE.Mesh | THREE.SkinnedMesh | null;
  private readonly posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null;
  private readonly fastFloat32Pos: boolean;
  private readonly config: SolavisClothConfig;
  private readonly springBoneManager?: SolavisClothSpringBoneManagerLike;
  private readonly restPositions: Float32Array;
  private readonly morphedRest: Float32Array;
  private lastMorphSig = '';
  private readonly nodeCount: number;
  private readonly repVerts: Int32Array;
  private readonly pinnedVerts: Int32Array;
  private readonly freeVerts: Int32Array;
  private readonly nodeInvMass: Float32Array;
  private readonly nodeMaxDistM: Float32Array;
  private readonly nodeScale: Float32Array;
  private readonly freeVertMaxDistM: Float32Array;
  private readonly simPos: Float32Array;
  private readonly simPrevPos: Float32Array;
  private readonly simVel: Float32Array;
  private readonly animPos: Float32Array;
  private readonly animPrevPos: Float32Array;
  private readonly animNorm: Float32Array;
  private readonly nodeRestNorm: Float32Array;
  private readonly nodeBlendMat: Float32Array;
  private readonly nodeInvMat: Float32Array;
  private readonly nodeDispLocal: Float32Array;
  private readonly distPairs: Int32Array;
  private readonly distRest: Float32Array;
  private readonly distLambda: Float32Array;
  private readonly bendPairs: Int32Array;
  private readonly bendRest: Float32Array;
  private readonly bendLambda: Float32Array;
  private readonly tetherPairs: Int32Array;
  private readonly tetherMaxLen: Float32Array;
  private readonly transferIdx: Int32Array;
  private readonly transferW: Float32Array;
  private readonly scratchProj = { x: 0, y: 0, z: 0 };
  private readonly scratchMat = new Float32Array(9);
  private readonly stats: SolavisClothSimulationStats;
  private lastMode: SolavisClothTierMode = 'frozen';
  private lastCapsulesResolved = 0;
  private lastBackstopsResolved = 0;
  private geometryDirty = false;
  private disposed = false;

  constructor(
    meshOrGeometry: THREE.Mesh | THREE.SkinnedMesh | THREE.BufferGeometry,
    options: SolavisClothSolverOptions = {},
  ) {
    this.mesh = meshOrGeometry instanceof THREE.Mesh ? meshOrGeometry : null;
    this.geometry = this.mesh ? this.mesh.geometry : (meshOrGeometry as THREE.BufferGeometry);
    this.config = mergeConfig(options.config);
    this.springBoneManager = options.springBoneManager;
    this.posAttr = this.geometry.getAttribute('position') ?? null;
    this.fastFloat32Pos = Boolean(
      this.posAttr
      && !(this.posAttr instanceof THREE.InterleavedBufferAttribute)
      && this.posAttr.array instanceof Float32Array
      && !this.posAttr.normalized
      && this.posAttr.itemSize === 3,
    );

    const emptyI = new Int32Array(0);
    const emptyF = new Float32Array(0);
    if (!this.posAttr || this.posAttr.count === 0) {
      this.restPositions = emptyF; this.morphedRest = emptyF; this.nodeCount = 0; this.repVerts = emptyI;
      this.pinnedVerts = emptyI; this.freeVerts = emptyI; this.nodeInvMass = emptyF;
      this.nodeMaxDistM = emptyF; this.nodeScale = emptyF; this.freeVertMaxDistM = emptyF;
      this.simPos = emptyF; this.simPrevPos = emptyF;
      this.simVel = emptyF; this.animPos = emptyF; this.animPrevPos = emptyF;
      this.animNorm = emptyF; this.nodeRestNorm = emptyF; this.nodeBlendMat = emptyF;
      this.nodeInvMat = emptyF; this.nodeDispLocal = emptyF; this.distPairs = emptyI;
      this.distRest = emptyF; this.distLambda = emptyF; this.bendPairs = emptyI;
      this.bendRest = emptyF; this.bendLambda = emptyF; this.tetherPairs = emptyI;
      this.tetherMaxLen = emptyF; this.transferIdx = emptyI; this.transferW = emptyF;
      this.stats = this.createStatsStruct();
      return;
    }

    const vCount = this.posAttr.count;
    this.restPositions = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i += 1) {
      const o = i * 3;
      this.restPositions[o] = this.posAttr.getX(i);
      this.restPositions[o + 1] = this.posAttr.getY(i);
      this.restPositions[o + 2] = this.posAttr.getZ(i);
    }
    this.geometry.userData = { ...(this.geometry.userData ?? {}), solavisRestPositions: this.restPositions };
    this.morphedRest = new Float32Array(this.restPositions);
    this.lastMorphSig = computeSolavisMorphSignature(this.mesh);
    if (this.lastMorphSig) evaluateSolavisMorphedRest(this.restPositions, this.mesh, this.morphedRest);
    const normAttr = this.geometry.getAttribute('normal');
    const restNorm = new Float32Array(vCount * 3);
    if (normAttr) {
      for (let i = 0; i < vCount; i += 1) {
        const o = i * 3;
        restNorm[o] = normAttr.getX(i); restNorm[o + 1] = normAttr.getY(i); restNorm[o + 2] = normAttr.getZ(i);
      }
    } else {
      for (let i = 0; i < vCount; i += 1) restNorm[i * 3 + 2] = 1;
    }
    const indexAttr = this.geometry.getIndex();
    const indices = indexAttr ? indexAttr.array : null;
    const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vCount / 3);
    const mask = extractSolavisClothMaxDistanceMask(
      this.geometry, options.maxDistanceMask, Boolean(options.allowVertexColorMask),
    );
    const topo = buildSolavisClothHandleTopology(
      this.morphedRest, restNorm, indices, triCount, mask, this.config.maxSimHandles,
    );

    this.nodeCount = topo.nodeCount;
    this.repVerts = topo.repVerts;
    this.pinnedVerts = topo.pinnedVerts;
    this.freeVerts = topo.freeVerts;
    this.nodeInvMass = new Float32Array(this.nodeCount);
    this.nodeMaxDistM = new Float32Array(this.nodeCount);
    this.nodeScale = new Float32Array(this.nodeCount).fill(1);
    for (let i = 0; i < this.nodeCount; i += 1) {
      this.nodeInvMass[i] = topo.nodeMask[i] > PIN_EPS ? 1 : 0;
      this.nodeMaxDistM[i] = topo.nodeMask[i] * this.config.maxDistanceScaleM;
    }
    this.freeVertMaxDistM = new Float32Array(this.freeVerts.length);
    for (let i = 0; i < this.freeVerts.length; i += 1) {
      this.freeVertMaxDistM[i] = mask[this.freeVerts[i]] * this.config.maxDistanceScaleM;
    }
    this.simPos = new Float32Array(topo.nodeRestPos);
    this.simPrevPos = new Float32Array(topo.nodeRestPos);
    this.simVel = new Float32Array(this.nodeCount * 3);
    this.animPos = new Float32Array(topo.nodeRestPos);
    this.animPrevPos = new Float32Array(topo.nodeRestPos);
    this.animNorm = new Float32Array(topo.nodeRestNorm);
    this.nodeRestNorm = new Float32Array(topo.nodeRestNorm);
    this.nodeBlendMat = new Float32Array(this.nodeCount * 9);
    this.nodeInvMat = new Float32Array(this.nodeCount * 9);
    for (let i = 0; i < this.nodeCount; i += 1) {
      const o = i * 9;
      this.nodeInvMat[o] = 1; this.nodeInvMat[o + 4] = 1; this.nodeInvMat[o + 8] = 1;
    }
    this.nodeDispLocal = new Float32Array(this.nodeCount * 3);
    this.distPairs = topo.distPairs;
    this.distRest = topo.distRest;
    this.distLambda = new Float32Array(this.distRest.length);
    this.bendPairs = topo.bendPairs;
    this.bendRest = topo.bendRest;
    this.bendLambda = new Float32Array(this.bendRest.length);
    this.tetherPairs = topo.tetherPairs;
    this.tetherMaxLen = new Float32Array(topo.tetherMaxLen.length);
    for (let i = 0; i < topo.tetherMaxLen.length; i += 1) {
      this.tetherMaxLen[i] = topo.tetherMaxLen[i] * this.config.tetherMaxStretch;
    }
    this.transferIdx = topo.transferIdx;
    this.transferW = topo.transferW;
    this.stats = this.createStatsStruct();
  }

  private createStatsStruct(): SolavisClothSimulationStats {
    return {
      mode: 'frozen',
      simNodeCount: this.nodeCount,
      pinnedRenderVertCount: this.pinnedVerts.length,
      freeRenderVertCount: this.freeVerts.length,
      distanceConstraintCount: this.distRest.length,
      bendingConstraintCount: this.bendRest.length,
      tetherConstraintCount: this.tetherMaxLen.length,
      lastStepMs: 0,
      capsuleCollisionsResolved: 0,
      backstopsResolved: 0,
    };
  }

  private sampleAnimTargets(
    animTargetPositions?: Float32Array,
    animTargetNormals?: Float32Array,
    skipSkeletonUpdate = false,
  ): boolean {
    const n = this.nodeCount;
    const morphSig = computeSolavisMorphSignature(this.mesh);
    const morphChanged = morphSig !== this.lastMorphSig;
    if (morphChanged) {
      evaluateSolavisMorphedRest(this.restPositions, this.mesh, this.morphedRest);
      updateSolavisNodeRestNormals(this.morphedRest, this.geometry.getIndex()?.array ?? null, this.repVerts, this.nodeRestNorm);
      recomputeSolavisPairRestLengths(this.morphedRest, this.repVerts, this.distPairs, this.distRest, 1);
      recomputeSolavisPairRestLengths(this.morphedRest, this.repVerts, this.bendPairs, this.bendRest, 1);
      recomputeSolavisPairRestLengths(this.morphedRest, this.repVerts, this.tetherPairs, this.tetherMaxLen, this.config.tetherMaxStretch);
      this.lastMorphSig = morphSig;
    }
    this.animPrevPos.set(this.animPos);
    let maxPinJumpSq = 0;

    const skinned = this.mesh instanceof THREE.SkinnedMesh ? this.mesh : null;
    if (skinned && !skipSkeletonUpdate) {
      skinned.updateMatrixWorld(true);
      skinned.skeleton.update();
    } else if (this.mesh && !skinned && !skipSkeletonUpdate) {
      this.mesh.updateMatrixWorld(true);
    }

    const skinIdxAttr = skinned ? this.geometry.getAttribute('skinIndex') : null;
    const skinWAttr = skinned ? this.geometry.getAttribute('skinWeight') : null;
    const boneMats = skinned?.skeleton?.boneMatrices ?? null;
    const bindM = skinned?.bindMatrix?.elements ?? null;
    const canSkin = Boolean(skinned && skinIdxAttr && skinWAttr && boneMats && bindM && boneMats.length >= 16);
    const detachedPre = canSkin && skinned ? new Float32Array(16) : null;
    const isDetached = Boolean(skinned && detachedPre && computeDetachedSkinPreMatrix(skinned, detachedPre));
    const mw = !skinned && this.mesh ? this.mesh.matrixWorld.elements : null;
    const hasExtPos = Boolean(animTargetPositions);

    for (let i = 0; i < n; i += 1) {
      const vi = this.repVerts[i];
      const vo = vi * 3;
      const no = i * 3;
      const mo = i * 9;
      const rx = this.morphedRest[vo];
      const ry = this.morphedRest[vo + 1];
      const rz = this.morphedRest[vo + 2];
      let tx = rx; let ty = ry; let tz = rz;
      let rnx = this.nodeRestNorm[no];
      let rny = this.nodeRestNorm[no + 1];
      let rnz = this.nodeRestNorm[no + 2];
      let wroteMat = false;
      let extValid = false;

      if (hasExtPos && animTargetPositions && animTargetPositions.length > vo + 2) {
        const px = animTargetPositions[vo];
        const py = animTargetPositions[vo + 1];
        const pz = animTargetPositions[vo + 2];
        if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
          tx = px; ty = py; tz = pz; extValid = true;
        }
      }
      if (canSkin && skinIdxAttr && skinWAttr && boneMats && bindM) {
        // Transform morphed rest pos into skeleton bind space via mesh.bindMatrix
        const bx = bindM[0] * rx + bindM[4] * ry + bindM[8] * rz + bindM[12];
        const by = bindM[1] * rx + bindM[5] * ry + bindM[9] * rz + bindM[13];
        const bz = bindM[2] * rx + bindM[6] * ry + bindM[10] * rz + bindM[14];
        let sx = 0, sy = 0, sz = 0, wSum = 0;
        const bm = this.scratchMat;
        bm.fill(0);
        for (let k = 0; k < 4; k += 1) {
          const w = getComp(skinWAttr, vi, k);
          if (!Number.isFinite(w) || w <= 1e-5) continue;
          const b = getComp(skinIdxAttr, vi, k);
          if (!Number.isInteger(b) || b < 0) continue;
          const m = b * 16;
          if (m + 15 >= boneMats.length) continue;
          if (!extValid) {
            sx += (boneMats[m] * bx + boneMats[m + 4] * by + boneMats[m + 8] * bz + boneMats[m + 12]) * w;
            sy += (boneMats[m + 1] * bx + boneMats[m + 5] * by + boneMats[m + 9] * bz + boneMats[m + 13]) * w;
            sz += (boneMats[m + 2] * bx + boneMats[m + 6] * by + boneMats[m + 10] * bz + boneMats[m + 14]) * w;
          }
          bm[0] += boneMats[m] * w; bm[1] += boneMats[m + 4] * w; bm[2] += boneMats[m + 8] * w;
          bm[3] += boneMats[m + 1] * w; bm[4] += boneMats[m + 5] * w; bm[5] += boneMats[m + 9] * w;
          bm[6] += boneMats[m + 2] * w; bm[7] += boneMats[m + 6] * w; bm[8] += boneMats[m + 10] * w;
          wSum += w;
        }
        if (wSum > 1e-5 && (extValid || (Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz)))) {
          const iw = 1 / wSum;
          if (!extValid) {
            const sxn = sx * iw; const syn = sy * iw; const szn = sz * iw;
            if (isDetached && detachedPre) {
              tx = detachedPre[0] * sxn + detachedPre[4] * syn + detachedPre[8] * szn + detachedPre[12];
              ty = detachedPre[1] * sxn + detachedPre[5] * syn + detachedPre[9] * szn + detachedPre[13];
              tz = detachedPre[2] * sxn + detachedPre[6] * syn + detachedPre[10] * szn + detachedPre[14];
            } else { tx = sxn; ty = syn; tz = szn; }
          }
          // Multiply blended bone upper-3x3 by bindMatrix upper-3x3 for world->bindLocal disp inversion
          for (let r = 0; r < 3; r += 1) {
            const b0 = bm[r * 3] * iw, b1 = bm[r * 3 + 1] * iw, b2 = bm[r * 3 + 2] * iw;
            this.nodeBlendMat[mo + r * 3] = b0 * bindM[0] + b1 * bindM[1] + b2 * bindM[2];
            this.nodeBlendMat[mo + r * 3 + 1] = b0 * bindM[4] + b1 * bindM[5] + b2 * bindM[6];
            this.nodeBlendMat[mo + r * 3 + 2] = b0 * bindM[8] + b1 * bindM[9] + b2 * bindM[10];
          }
          if (isDetached && detachedPre) applyPreMatrixToNodeBlendMat(detachedPre, this.nodeBlendMat, mo);
          invertRowMajor3x3Into(this.nodeBlendMat, mo, this.nodeInvMat, mo);
          wroteMat = true;
        }
      } else if (mw) {
        if (!extValid) {
          tx = mw[0] * rx + mw[4] * ry + mw[8] * rz + mw[12];
          ty = mw[1] * rx + mw[5] * ry + mw[9] * rz + mw[13];
          tz = mw[2] * rx + mw[6] * ry + mw[10] * rz + mw[14];
        }
        this.nodeBlendMat[mo] = mw[0]; this.nodeBlendMat[mo + 1] = mw[4]; this.nodeBlendMat[mo + 2] = mw[8];
        this.nodeBlendMat[mo + 3] = mw[1]; this.nodeBlendMat[mo + 4] = mw[5]; this.nodeBlendMat[mo + 5] = mw[9];
        this.nodeBlendMat[mo + 6] = mw[2]; this.nodeBlendMat[mo + 7] = mw[6]; this.nodeBlendMat[mo + 8] = mw[10];
        invertRowMajor3x3Into(this.nodeBlendMat, mo, this.nodeInvMat, mo);
        wroteMat = true;
      }

      if (wroteMat) {
        const bm = this.nodeBlendMat;
        const c0 = Math.hypot(bm[mo], bm[mo + 3], bm[mo + 6]);
        const c1 = Math.hypot(bm[mo + 1], bm[mo + 4], bm[mo + 7]);
        const c2 = Math.hypot(bm[mo + 2], bm[mo + 5], bm[mo + 8]);
        const avgS = (c0 + c1 + c2) / 3;
        this.nodeScale[i] = Number.isFinite(avgS) && avgS > 1e-4 ? avgS : 1;
        const nx = bm[mo] * rnx + bm[mo + 1] * rny + bm[mo + 2] * rnz;
        const ny = bm[mo + 3] * rnx + bm[mo + 4] * rny + bm[mo + 5] * rnz;
        const nz = bm[mo + 6] * rnx + bm[mo + 7] * rny + bm[mo + 8] * rnz;
        const nl = Math.hypot(nx, ny, nz);
        if (Number.isFinite(nl) && nl > 1e-6) {
          this.animNorm[no] = nx / nl; this.animNorm[no + 1] = ny / nl; this.animNorm[no + 2] = nz / nl;
        }
      } else {
        this.nodeScale[i] = 1;
        this.nodeInvMat[mo] = 1; this.nodeInvMat[mo + 1] = 0; this.nodeInvMat[mo + 2] = 0;
        this.nodeInvMat[mo + 3] = 0; this.nodeInvMat[mo + 4] = 1; this.nodeInvMat[mo + 5] = 0;
        this.nodeInvMat[mo + 6] = 0; this.nodeInvMat[mo + 7] = 0; this.nodeInvMat[mo + 8] = 1;
      }

      this.animPos[no] = tx; this.animPos[no + 1] = ty; this.animPos[no + 2] = tz;

      if (animTargetNormals && animTargetNormals.length > vo + 2) {
        const nx = animTargetNormals[vo]; const ny = animTargetNormals[vo + 1]; const nz = animTargetNormals[vo + 2];
        const nl = Math.hypot(nx, ny, nz);
        if (Number.isFinite(nl) && nl > 1e-6) {
          this.animNorm[no] = nx / nl; this.animNorm[no + 1] = ny / nl; this.animNorm[no + 2] = nz / nl;
        }
      }

      if (this.nodeInvMass[i] === 0) {
        const dx = tx - this.animPrevPos[no];
        const dy = ty - this.animPrevPos[no + 1];
        const dz = tz - this.animPrevPos[no + 2];
        const jSq = dx * dx + dy * dy + dz * dz;
        if (Number.isFinite(jSq) && jSq > maxPinJumpSq) maxPinJumpSq = jSq;
      }
    }

    const lim = this.config.teleportResetDistanceM;
    return morphChanged || maxPinJumpSq > lim * lim;
  }

  private solveDistanceConstraints(
    pairs: Int32Array,
    rest: Float32Array,
    lambda: Float32Array,
    compliance: number,
    hSq: number,
  ): void {
    const alpha = compliance / Math.max(1e-10, hSq);
    const pos = this.simPos;
    const invM = this.nodeInvMass;
    for (let i = 0; i < rest.length; i += 1) {
      const a = pairs[i * 2]; const b = pairs[i * 2 + 1];
      const wA = invM[a]; const wB = invM[b];
      const wSum = wA + wB;
      if (wSum <= 0) continue;
      const oa = a * 3; const ob = b * 3;
      const dx = pos[ob] - pos[oa];
      const dy = pos[ob + 1] - pos[oa + 1];
      const dz = pos[ob + 2] - pos[oa + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-7) continue;
      const targetRest = rest[i] * 0.5 * (this.nodeScale[a] + this.nodeScale[b]);
      const dLambda = (-(len - targetRest) - alpha * lambda[i]) / (wSum + alpha);
      lambda[i] += dLambda;
      const invLen = dLambda / len;
      if (wA > 0) { pos[oa] -= dx * invLen * wA; pos[oa + 1] -= dy * invLen * wA; pos[oa + 2] -= dz * invLen * wA; }
      if (wB > 0) { pos[ob] += dx * invLen * wB; pos[ob + 1] += dy * invLen * wB; pos[ob + 2] += dz * invLen * wB; }
    }
  }

  private enforceTethers(): void {
    const pos = this.simPos; const pairs = this.tetherPairs; const maxLens = this.tetherMaxLen;
    const stiff = this.config.tetherStiffness;
    // Invariant: pairs[2*i] is always free node, pairs[2*i+1] is pinned anchor.
    for (let i = 0; i < maxLens.length; i += 1) {
      const fn = pairs[i * 2]; const pn = pairs[i * 2 + 1];
      const fo = fn * 3; const po = pn * 3;
      const dx = pos[fo] - pos[po]; const dy = pos[fo + 1] - pos[po + 1]; const dz = pos[fo + 2] - pos[po + 2];
      const dSq = dx * dx + dy * dy + dz * dz;
      const maxL = maxLens[i] * 0.5 * (this.nodeScale[fn] + this.nodeScale[pn]);
      if (dSq <= maxL * maxL || dSq < 1e-12) continue;
      const dist = Math.sqrt(dSq);
      const corr = ((dist - maxL) / dist) * stiff;
      pos[fo] -= dx * corr; pos[fo + 1] -= dy * corr; pos[fo + 2] -= dz * corr;
    }
  }

  private enforceCollisionsBackstopAndClamp(capsules: readonly SolavisClothCapsule[] | undefined): void {
    const pos = this.simPos; const aPos = this.animPos; const aNorm = this.animNorm;
    const invM = this.nodeInvMass; const maxD = this.nodeMaxDistM;
    const margin = this.config.colliderMarginM;
    const bsR = this.config.backstopRadiusM;
    const bsOff = bsR + this.config.backstopDistanceM;
    const bsRSq = bsR * bsR;
    let capHits = 0; let bsHits = 0;

    for (let i = 0; i < this.nodeCount; i += 1) {
      const o = i * 3;
      if (invM[i] === 0) {
        pos[o] = aPos[o]; pos[o + 1] = aPos[o + 1]; pos[o + 2] = aPos[o + 2];
        continue;
      }
      let px = pos[o]; let py = pos[o + 1]; let pz = pos[o + 2];
      const md = maxD[i];
      const ox = px - aPos[o]; const oy = py - aPos[o + 1]; const oz = pz - aPos[o + 2];
      const oSq = ox * ox + oy * oy + oz * oz;
      if (oSq > md * md && oSq > 1e-12) {
        const inv = md / Math.sqrt(oSq);
        px = aPos[o] + ox * inv; py = aPos[o + 1] + oy * inv; pz = aPos[o + 2] + oz * inv;
      }

      // Iterate [backstop -> capsules] up to 4 passes so overlapping joints & backstop converge.
      for (let pass = 0; pass < 4; pass += 1) {
        let moved = false;
        if (bsR > 0) {
          const sx = aPos[o] - aNorm[o] * bsOff;
          const sy = aPos[o + 1] - aNorm[o + 1] * bsOff;
          const sz = aPos[o + 2] - aNorm[o + 2] * bsOff;
          const bx = px - sx; const by = py - sy; const bz = pz - sz;
          const bSq = bx * bx + by * by + bz * bz;
          if (bSq < bsRSq) {
            if (bSq < 1e-12) {
              px = sx + aNorm[o] * bsR; py = sy + aNorm[o + 1] * bsR; pz = sz + aNorm[o + 2] * bsR;
            } else {
              const inv = bsR / Math.sqrt(bSq);
              px = sx + bx * inv; py = sy + by * inv; pz = sz + bz * inv;
            }
            bsHits += 1; moved = true;
          }
        }
        if (capsules) {
          for (let c = 0; c < capsules.length; c += 1) {
            const cap = capsules[c];
            if (!cap.active) continue;
            if (projectPointOutsideCapsule(px, py, pz, cap, margin, this.scratchProj)) {
              px = this.scratchProj.x; py = this.scratchProj.y; pz = this.scratchProj.z;
              capHits += 1; moved = true;
            }
          }
        }
        if (!moved) break;
      }
      pos[o] = px; pos[o + 1] = py; pos[o + 2] = pz;
    }
    this.lastCapsulesResolved += capHits;
    this.lastBackstopsResolved += bsHits;
  }

  private applyDisplacementsToGeometry(): void {
    if (!this.posAttr || this.freeVerts.length === 0) return;
    const dispL = this.nodeDispLocal;
    const invM = this.nodeInvMat;
    for (let i = 0; i < this.nodeCount; i += 1) {
      const o = i * 3; const mo = i * 9;
      const wx = this.simPos[o] - this.animPos[o];
      const wy = this.simPos[o + 1] - this.animPos[o + 1];
      const wz = this.simPos[o + 2] - this.animPos[o + 2];
      dispL[o] = invM[mo] * wx + invM[mo + 1] * wy + invM[mo + 2] * wz;
      dispL[o + 1] = invM[mo + 3] * wx + invM[mo + 4] * wy + invM[mo + 5] * wz;
      dispL[o + 2] = invM[mo + 6] * wx + invM[mo + 7] * wy + invM[mo + 8] * wz;
    }
    const rest = this.restPositions; const fv = this.freeVerts; const fvMax = this.freeVertMaxDistM;
    const tIdx = this.transferIdx; const tW = this.transferW; const nScale = this.nodeScale;
    const fast = this.fastFloat32Pos && this.posAttr.array instanceof Float32Array;
    const arr = fast ? (this.posAttr.array as Float32Array) : null;
    for (let i = 0; i < fv.length; i += 1) {
      const vi = fv[i]; const vo = vi * 3; const to = i * 3;
      const n0 = tIdx[to], n1 = tIdx[to + 1], n2 = tIdx[to + 2];
      const h0 = n0 * 3, h1 = n1 * 3, h2 = n2 * 3;
      const w0 = tW[to], w1 = tW[to + 1], w2 = tW[to + 2];
      let dx = dispL[h0] * w0 + dispL[h1] * w1 + dispL[h2] * w2;
      let dy = dispL[h0 + 1] * w0 + dispL[h1 + 1] * w1 + dispL[h2 + 1] * w2;
      let dz = dispL[h0 + 2] * w0 + dispL[h1 + 2] * w1 + dispL[h2 + 2] * w2;
      const sc = nScale[n0] * w0 + nScale[n1] * w1 + nScale[n2] * w2;
      const maxDL = fvMax[i] / (sc > 1e-4 ? sc : 1);
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > maxDL * maxDL && dSq > 1e-16) {
        const k = maxDL / Math.sqrt(dSq);
        dx *= k; dy *= k; dz *= k;
      }
      if (arr) {
        arr[vo] = rest[vo] + dx; arr[vo + 1] = rest[vo + 1] + dy; arr[vo + 2] = rest[vo + 2] + dz;
      } else {
        this.posAttr.setXYZ(vi, rest[vo] + dx, rest[vo + 1] + dy, rest[vo + 2] + dz);
      }
    }
    this.posAttr.needsUpdate = true;
    this.geometryDirty = true;
  }

  private restoreRestPositions(): void {
    if (!this.posAttr || !this.geometryDirty || this.restPositions.length === 0) return;
    if (this.fastFloat32Pos && this.posAttr.array instanceof Float32Array) {
      if (this.posAttr.array.length === this.restPositions.length) {
        this.posAttr.array.set(this.restPositions);
      }
    } else {
      const n = Math.min(this.posAttr.count, Math.floor(this.restPositions.length / 3));
      for (let i = 0; i < n; i += 1) {
        this.posAttr.setXYZ(i, this.restPositions[i * 3], this.restPositions[i * 3 + 1], this.restPositions[i * 3 + 2]);
      }
    }
    this.posAttr.needsUpdate = true;
    this.geometryDirty = false;
  }

  private writeStats(mode: SolavisClothTierMode, elapsedMs: number): SolavisClothSimulationStats {
    this.stats.mode = mode;
    this.stats.lastStepMs = elapsedMs;
    this.stats.capsuleCollisionsResolved = this.lastCapsulesResolved;
    this.stats.backstopsResolved = this.lastBackstopsResolved;
    return this.stats;
  }

  step(input: SolavisClothStepInput): SolavisClothSimulationStats {
    const t0 = nowMs();
    this.lastCapsulesResolved = 0;
    this.lastBackstopsResolved = 0;
    const mode = resolveSolavisClothTierMode(input.quality, input.prefersReducedMotion);
    if (this.disposed || this.nodeCount === 0) return this.writeStats(mode, nowMs() - t0);

    const applyGeo = input.applyToGeometry !== false;
    const dt = Math.min(MAX_DT_SEC, Number.isFinite(input.dtSec) ? Math.max(0, input.dtSec) : 0);
    const teleported = this.sampleAnimTargets(
      input.animTargetPositions,
      input.animTargetNormals,
      Boolean(input.skipSkeletonUpdate),
    );
    if (teleported || mode !== this.lastMode) {
      this.simPos.set(this.animPos);
      this.simPrevPos.set(this.animPos);
      this.simVel.fill(0);
      if (teleported || mode === 'frozen') this.springBoneManager?.reset?.();
      this.lastMode = mode;
    }

    if (mode === 'frozen' || dt <= 1e-6) {
      if (mode === 'frozen' && applyGeo) this.restoreRestPositions();
      return this.writeStats(mode, nowMs() - t0);
    }

    const gx = this.config.gravity[0]; const gy = this.config.gravity[1]; const gz = this.config.gravity[2];
    const wIn = input.wind;
    const wx = wIn ? clampFinite(wIn[0], this.config.wind[0], -100, 100) : this.config.wind[0];
    const wy = wIn ? clampFinite(wIn[1], this.config.wind[1], -100, 100) : this.config.wind[1];
    const wz = wIn ? clampFinite(wIn[2], this.config.wind[2], -100, 100) : this.config.wind[2];

    // Continuous-time exponential decay rates (substep- and frame-rate-independent).
    const dampRate = this.config.damping * 24;
    const dragRate = this.config.drag * 18;
    const driveRate = this.config.animDriveStiffness * 18;

    const substeps = mode === 'lite-spring'
      ? 1
      : input.quality === 'high' ? this.config.substepsHigh : this.config.substepsBalanced;
    const h = dt / substeps;
    const hSq = h * h;
    const invH = 1 / h;
    const dampStep = Math.exp(-dampRate * h);
    const dragStep = Math.exp(-dragRate * h);
    const driveStep = 1 - Math.exp(-driveRate * h);

    if (mode === 'lite-spring') this.springBoneManager?.update(dt);

    const pos = this.simPos; const prev = this.simPrevPos; const vel = this.simVel; const aPos = this.animPos;
    for (let s = 0; s < substeps; s += 1) {
      this.distLambda.fill(0);
      this.bendLambda.fill(0);
      for (let i = 0; i < this.nodeCount; i += 1) {
        const o = i * 3;
        if (this.nodeInvMass[i] === 0) {
          pos[o] = aPos[o]; pos[o + 1] = aPos[o + 1]; pos[o + 2] = aPos[o + 2];
          prev[o] = aPos[o]; prev[o + 1] = aPos[o + 1]; prev[o + 2] = aPos[o + 2];
          continue;
        }
        prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2];
        const vx = (vel[o] + (gx + wx) * h) * dragStep;
        const vy = (vel[o + 1] + (gy + wy) * h) * dragStep;
        const vz = (vel[o + 2] + (gz + wz) * h) * dragStep;
        const nx = pos[o] + vx * h;
        const ny = pos[o + 1] + vy * h;
        const nz = pos[o + 2] + vz * h;
        pos[o] = nx + (aPos[o] - nx) * driveStep;
        pos[o + 1] = ny + (aPos[o + 1] - ny) * driveStep;
        pos[o + 2] = nz + (aPos[o + 2] - nz) * driveStep;
      }

      if (mode === 'xpbd') {
        this.solveDistanceConstraints(this.distPairs, this.distRest, this.distLambda, this.config.distanceCompliance, hSq);
        this.solveDistanceConstraints(this.bendPairs, this.bendRest, this.bendLambda, this.config.bendingCompliance, hSq);
        this.enforceTethers();
      }
      this.enforceCollisionsBackstopAndClamp(input.capsules);

      for (let i = 0; i < this.nodeCount; i += 1) {
        if (this.nodeInvMass[i] === 0) continue;
        const o = i * 3;
        let vx = (pos[o] - prev[o]) * invH * dampStep;
        let vy = (pos[o + 1] - prev[o + 1]) * invH * dampStep;
        let vz = (pos[o + 2] - prev[o + 2]) * invH * dampStep;
        const speedSq = vx * vx + vy * vy + vz * vz;
        if (speedSq > MAX_SPEED_MPS * MAX_SPEED_MPS) {
          const sc = MAX_SPEED_MPS / Math.sqrt(speedSq);
          vx *= sc; vy *= sc; vz *= sc;
        }
        vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz;
      }
    }

    if (applyGeo) this.applyDisplacementsToGeometry();
    return this.writeStats(mode, nowMs() - t0);
  }

  getSimNodePositions(): Float32Array { return this.simPos; }
  getSimNodeAnimPositions(): Float32Array { return this.animPos; }
  getDistRestLengths(): Float32Array { return this.distRest; }
  getTetherMaxLengths(): Float32Array { return this.tetherMaxLen; }
  getFreeRenderVertexIndices(): Int32Array { return this.freeVerts; }
  getPinnedRenderVertexIndices(): Int32Array { return this.pinnedVerts; }

  reset(): void {
    if (this.disposed) return;
    this.animPrevPos.set(this.animPos);
    this.simPos.set(this.animPos);
    this.simPrevPos.set(this.animPos);
    this.simVel.fill(0);
    this.distLambda.fill(0);
    this.bendLambda.fill(0);
    this.springBoneManager?.reset?.();
    this.restoreRestPositions();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    delete (this.geometry.userData as Record<string, unknown> | undefined)?.solavisRestPositions;
    this.restoreRestPositions();
    this.simVel.fill(0); this.distLambda.fill(0); this.bendLambda.fill(0);
  }
}
