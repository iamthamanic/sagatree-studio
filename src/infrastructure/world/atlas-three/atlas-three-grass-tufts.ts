/**
 * atlas-three-grass-tufts — Instanced near-zoom crossed grass-blade tufts (#1498 Slice 3).
 * Location: src/infrastructure/world/atlas-three/atlas-three-grass-tufts.ts
 *
 * Strictly placed on grass/meadow biomes ONLY (`biome === 1 || biome === 2`, low slope,
 * zero roads, water/buffers, farmlands, city/site exclusions, or steep cliffs).
 * Synchronized with tree wind via `uTime`/`uWindStrength` (`prefers-reduced-motion` aware).
 * Fixed instance budgets: `high: 2600`, `balanced: 1300`, `lite: 0`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  queryNearestWorldRoad,
  type WorldRoadNetwork,
} from '../../../domains/world/atlas';
import {
  getTerraConaEcologyExclusions,
  getTerraConaWorldRoadNetwork,
  isInTerraConaWaterOrBuffer,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaReliefElevation,
} from '../../../domains/world/terra-cona';
import { detectPrefersReducedMotion, type SolavisQualityTier } from '../../solavis-engine';

export const ATLAS_GRASS_TUFT_CAPS: Readonly<Record<SolavisQualityTier, number>> = {
  high: 2600,
  balanced: 1300,
  lite: 0,
};

export const ATLAS_GRASS_TUFT_MAX_SPAN = 165;

const GRASS_TINT_BY_BIOME: Readonly<Record<number, readonly number[]>> = {
  // Biome 1 = meadow grass, Biome 2 = forest grass/moss/fern
  1: [0x608a38, 0x6f9840, 0x547c32, 0x7aa046],
  2: [0x3d6629, 0x487430, 0x345824],
};

function hash2d(ix: number, iz: number, salt: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function isInsideFarmland(network: WorldRoadNetwork, x: number, z: number): boolean {
  const farms = network.farmlands;
  for (let i = 0; i < farms.length; i += 1) {
    const f = farms[i]!;
    const dx = x - f.x;
    const dz = z - f.z;
    const maxR = Math.max(f.rx, f.rz) + 1.2;
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;
    const cos = Math.cos(-f.angleRad);
    const sin = Math.sin(-f.angleRad);
    const lx = (dx * cos - dz * sin) / (f.rx + 0.8);
    const lz = (dx * sin + dz * cos) / (f.rz + 0.8);
    if (lx * lx + lz * lz <= 1) return true;
  }
  return false;
}

function buildCrossedGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  for (let i = 0; i < angles.length; i += 1) {
    const blade = new THREE.PlaneGeometry(0.68, 0.62, 1, 2);
    const pos = blade.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v += 1) {
      const yNorm = Math.max(0, Math.min(1, (pos.getY(v) + 0.31) / 0.62));
      if (yNorm > 0.72) pos.setX(v, pos.getX(v) * 0.36);
      const ao = Math.min(1, 0.42 + yNorm * 0.58);
      colors[v * 3] = ao;
      colors[v * 3 + 1] = ao;
      colors[v * 3 + 2] = ao * 0.88;
    }
    blade.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    blade.translate(0, 0.28, 0);
    blade.rotateY(angles[i]!);
    parts.push(blade);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    const fb = new THREE.PlaneGeometry(0.6, 0.55);
    const c = new Float32Array(fb.getAttribute('position').count * 3).fill(0.82);
    fb.setAttribute('color', new THREE.BufferAttribute(c, 3));
    fb.translate(0, 0.26, 0);
    return fb;
  }
  merged.computeVertexNormals();
  // Bias blade normals upward so crossed grass cards shade like ground turf, not flat billboards.
  const norm = merged.getAttribute('normal');
  for (let i = 0; i < norm.count; i += 1) {
    const nx = norm.getX(i) * 0.3;
    const ny = norm.getY(i) * 0.3 + 0.7;
    const nz = norm.getZ(i) * 0.3;
    const inv = 1 / Math.max(0.001, Math.hypot(nx, ny, nz));
    norm.setXYZ(i, nx * inv, ny * inv, nz * inv);
  }
  return merged;
}

export type AtlasGrassTuftsSyncInput = {
  readonly enabled: boolean;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly qualityTier: SolavisQualityTier;
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly elapsedSec: number;
  readonly terrainRevKey?: string;
  readonly sampleGroundY?: (x: number, z: number) => number;
};

export type AtlasGrassTuftsStats = {
  readonly count: number;
  readonly maxCap: number;
  readonly visible: boolean;
  readonly windStrength: number;
  readonly disposed: boolean;
};

export function isGrassTuftPlacementAllowed(params: {
  readonly x: number;
  readonly z: number;
  readonly biome: number;
  readonly elev: number;
  readonly slope: number;
  readonly exclusions: ReturnType<typeof getTerraConaEcologyExclusions>;
  readonly network: WorldRoadNetwork;
}): boolean {
  // Strictly grass / meadow biomes only (1 = meadow, 2 = forest grass/moss)
  if (params.biome !== 1 && params.biome !== 2) return false;
  if (!Number.isFinite(params.elev) || !Number.isFinite(params.slope)) return false;
  if (params.elev < 0.75 || params.elev > 16.5 || params.slope > 0.30) return false;
  if (isInTerraConaWaterOrBuffer(params.x, params.z, 2.5)) return false;
  for (let i = 0; i < params.exclusions.length; i += 1) {
    const ex = params.exclusions[i]!;
    const dx = params.x - ex.x;
    const dz = params.z - ex.z;
    if (dx * dx + dz * dz < ex.radiusWu * ex.radiusWu) return false;
  }
  if (isInsideFarmland(params.network, params.x, params.z)) return false;
  const hit = queryNearestWorldRoad(params.network, params.x, params.z);
  return hit.distance >= hit.halfWidth + 2.0;
}

export class AtlasThreeGrassTufts {
  readonly group = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshLambertMaterial;
  private readonly exclusions = getTerraConaEcologyExclusions();
  private readonly network = getTerraConaWorldRoadNetwork();
  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();
  private readonly uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.14 },
    uZoomFade: { value: 1 },
    uFadeCenter: { value: new THREE.Vector2(0, 0) },
    uFadeInnerR: { value: 32 },
    uFadeOuterR: { value: 72 },
  };
  private mesh: THREE.InstancedMesh | null = null;
  private lastKey = '';
  private activeCount = 0;
  private maxCap = 0;
  private lastReducedMotion = false;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-grass-tufts';
    this.group.visible = false;
    this.geometry = buildCrossedGrassTuftGeometry();
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime, uWindStrength, uZoomFade, uFadeInnerR, uFadeOuterR;
uniform vec2 uFadeCenter;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float tcGrassTip = clamp(position.y * 1.68, 0.0, 1.0);
vec3 tcGrassOrig = vec3(0.0);
#ifdef USE_INSTANCING
  tcGrassOrig = vec3(instanceMatrix[3].xyz);
#endif
float tcGrassDist = length(tcGrassOrig.xz - uFadeCenter);
float tcGrassFade = (1.0 - smoothstep(uFadeInnerR, max(uFadeInnerR + 1.0, uFadeOuterR), tcGrassDist)) * uZoomFade;
transformed *= tcGrassFade;
if (uWindStrength > 0.0001 && tcGrassTip > 0.01 && tcGrassFade > 0.01) {
  float tcPhase = tcGrassOrig.x * 0.23 + tcGrassOrig.z * 0.19;
  float tcSway = sin(uTime * 1.35 + tcPhase) * 0.65 + cos(uTime * 2.15 + tcPhase * 1.7) * 0.35;
  transformed.x += tcSway * uWindStrength * tcGrassTip * tcGrassTip;
  transformed.z += cos(uTime * 1.15 + tcPhase * 0.8) * uWindStrength * 0.6 * tcGrassTip * tcGrassTip;
}`,
        );
    };
    this.material.customProgramCacheKey = () => 'atlas-grass-tufts-wind-fade-v2';
  }

  private ensureMesh(capacity: number): THREE.InstancedMesh {
    if (this.mesh && this.mesh.instanceMatrix.count === capacity) return this.mesh;
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
    }
    const inst = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    inst.name = 'atlas3:terra-cona-grass-tufts:inst';
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    this.mesh = inst;
    this.group.add(inst);
    return inst;
  }

  sync(input: AtlasGrassTuftsSyncInput): number {
    if (this.disposed) return 0;
    const cap = ATLAS_GRASS_TUFT_CAPS[input.qualityTier];
    this.maxCap = cap;
    const active =
      input.enabled &&
      !input.political &&
      !input.indoor &&
      !input.topDown &&
      cap > 0 &&
      Number.isFinite(input.viewSpan) &&
      input.viewSpan < ATLAS_GRASS_TUFT_MAX_SPAN;
    if (!active) {
      if (cap <= 0 && this.mesh) {
        this.group.remove(this.mesh);
        this.mesh.dispose();
        this.mesh = null;
      } else if (this.mesh) {
        this.mesh.count = 0;
      }
      this.activeCount = 0;
      this.group.visible = false;
      this.lastKey = '';
      return 0;
    }

    const reduced = detectPrefersReducedMotion();
    this.lastReducedMotion = reduced;
    this.uniforms.uWindStrength.value = reduced ? 0 : 0.14;
    if (!reduced && Number.isFinite(input.elapsedSec)) {
      this.uniforms.uTime.value = input.elapsedSec;
    }

    const snapWu = 6;
    const cxCell = Math.round(input.focusX / snapWu);
    const czCell = Math.round(input.focusZ / snapWu);
    const centerX = cxCell * snapWu;
    const centerZ = czCell * snapWu;
    const reachBucket = Math.round(Math.min(72, Math.max(28, input.viewSpan * 0.56)) / 12) * 12;
    const cellStep = input.qualityTier === 'high' ? 2.25 : 3.0;
    const maxCapReach = Math.sqrt(cap / Math.PI) * cellStep * 0.94;
    const reach = Math.min(reachBucket, maxCapReach);
    const zt = Math.max(0, Math.min(1, (input.viewSpan - 135) / (ATLAS_GRASS_TUFT_MAX_SPAN - 135)));
    this.uniforms.uZoomFade.value = 1 - zt * zt * (3 - 2 * zt);
    this.uniforms.uFadeCenter.value.set(input.focusX, input.focusZ);
    this.uniforms.uFadeInnerR.value = reach * 0.62;
    this.uniforms.uFadeOuterR.value = reach;

    const rev = input.terrainRevKey ?? '';
    const key = `${input.qualityTier}:${rev}:${cxCell}:${czCell}:${reachBucket}`;
    if (key === this.lastKey) {
      this.group.visible = this.activeCount > 0;
      return this.activeCount;
    }
    this.lastKey = key;

    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const inst = this.ensureMesh(cap);
    const minGx = Math.floor((centerX - reach) / cellStep);
    const maxGx = Math.ceil((centerX + reach) / cellStep);
    const minGz = Math.floor((centerZ - reach) / cellStep);
    const maxGz = Math.ceil((centerZ + reach) / cellStep);
    const reachSq = reach * reach;
    const slopeEps = 2.0;
    let placed = 0;

    for (let gz = minGz; gz <= maxGz && placed < cap; gz += 1) {
      for (let gx = minGx; gx <= maxGx && placed < cap; gx += 1) {
        const wx = (gx + 0.5 + (hash2d(gx, gz, 1) - 0.5) * 0.85) * cellStep;
        const wz = (gz + 0.5 + (hash2d(gx, gz, 2) - 0.5) * 0.85) * cellStep;
        const dx = wx - centerX;
        const dz = wz - centerZ;
        if (dx * dx + dz * dz > reachSq) continue;

        const biome = sampleTerraConaCanonicalBiomeCode(wx, wz);
        if (biome !== 1 && biome !== 2) continue;
        const elev = sampleY(wx, wz);
        if (!Number.isFinite(elev) || elev < 0.75 || elev > 16.5) continue;
        // Cheap 2D exclusion checks before 4-tap slope finite difference
        if (!isGrassTuftPlacementAllowed({ x: wx, z: wz, biome, elev, slope: 0, exclusions: this.exclusions, network: this.network })) {
          continue;
        }
        const sx = (sampleY(wx + slopeEps, wz) - sampleY(wx - slopeEps, wz)) / (2 * slopeEps);
        const sz = (sampleY(wx, wz + slopeEps) - sampleY(wx, wz - slopeEps)) / (2 * slopeEps);
        const slope = Math.hypot(sx, sz);
        if (!Number.isFinite(slope) || slope > 0.30) continue;

        this.dummy.position.set(wx, elev - 0.04, wz);
        this.dummy.rotation.set(0, hash2d(gx, gz, 3) * Math.PI * 2, 0);
        const wScale = 0.82 + hash2d(gx, gz, 4) * 0.52;
        const hScale = 0.78 + hash2d(gx, gz, 5) * 0.74;
        this.dummy.scale.set(wScale, hScale, wScale);
        this.dummy.updateMatrix();
        inst.setMatrixAt(placed, this.dummy.matrix);
        const palette = GRASS_TINT_BY_BIOME[biome] ?? GRASS_TINT_BY_BIOME[1]!;
        this.colorScratch.setHex(palette[Math.floor(hash2d(gx, gz, 6) * palette.length)]!);
        inst.setColorAt(placed, this.colorScratch);
        placed += 1;
      }
    }

    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.activeCount = placed;
    this.group.visible = placed > 0;
    return placed;
  }

  hasActiveWindAnimation(): boolean {
    return !this.disposed && !this.lastReducedMotion && this.group.visible && this.activeCount > 0 && this.uniforms.uWindStrength.value > 0;
  }

  handleContextLost(): void {
    this.lastKey = '';
    this.group.visible = false;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.lastKey = '';
    if (this.mesh) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  getStats(): AtlasGrassTuftsStats {
    return {
      count: this.activeCount,
      maxCap: this.maxCap,
      visible: this.group.visible,
      windStrength: this.uniforms.uWindStrength.value,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    this.geometry.dispose();
    this.material.dispose();
    this.activeCount = 0;
    this.lastKey = '';
    this.group.visible = false;
  }
}
