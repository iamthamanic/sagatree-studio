/**
 * world-focus-rug — "Focus Rug" near-zoom grass, reed & wild-tuft carpet.
 * Recycles a single InstancedMesh grid snapped around the camera target when zoomed in
 * (`span < 165 wu`), with vertex-shader wind sway zeroed under `prefersReducedMotion`.
 * Location: src/infrastructure/solavis-engine/world-focus-rug.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**`, zero `src/domains/**`, zero Atlas imports.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SolavisQualityTier } from './quality';

export const SOLAVIS_FOCUS_RUG_CAPS: Readonly<Record<SolavisQualityTier, number>> = {
  high: 2400,
  balanced: 1200,
  lite: 0,
};

export const SOLAVIS_FOCUS_RUG_MAX_SPAN = 165;

export type SolavisFocusRugPointSample = {
  readonly y: number;
  readonly scale: number;
  readonly tintHex: number;
  readonly allowed: boolean;
};

export type SolavisFocusRugSyncInput = {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly span: number;
  readonly qualityTier: SolavisQualityTier;
  readonly enabled: boolean;
  readonly revisionKey?: string;
  readonly samplePoint: (x: number, z: number) => SolavisFocusRugPointSample | null;
};

export type SolavisFocusRugStats = {
  readonly count: number;
  readonly maxCap: number;
  readonly visible: boolean;
  readonly windStrength: number;
  readonly disposed: boolean;
};

function hash2d(ix: number, iz: number, salt: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  for (let i = 0; i < angles.length; i += 1) {
    const plane = new THREE.PlaneGeometry(0.62, 0.58, 1, 2);
    const pos = plane.getAttribute('position');
    const colArr = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v += 1) {
      const yNorm = Math.max(0, Math.min(1, (pos.getY(v) + 0.29) / 0.58));
      // Slightly taper grass tips and apply root-to-tip ambient occlusion vertex color
      if (yNorm > 0.75) pos.setX(v, pos.getX(v) * 0.42);
      const ao = Math.min(1.0, 0.44 + yNorm * 0.56);
      colArr[v * 3] = ao;
      colArr[v * 3 + 1] = ao;
      colArr[v * 3 + 2] = ao * 0.92;
    }
    plane.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    plane.translate(0, 0.26, 0);
    plane.rotateY(angles[i]!);
    parts.push(plane);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    const fb = new THREE.PlaneGeometry(0.55, 0.5);
    const fbColors = new Float32Array(fb.getAttribute('position').count * 3).fill(0.85);
    fb.setAttribute('color', new THREE.BufferAttribute(fbColors, 3));
    fb.translate(0, 0.25, 0);
    return fb;
  }
  merged.computeVertexNormals();
  return merged;
}

export class SolavisWorldFocusRug {
  readonly group = new THREE.Group();
  readonly uniforms: {
    readonly uTime: { value: number };
    readonly uWindStrength: { value: number };
  };
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshLambertMaterial;
  private mesh: THREE.InstancedMesh | null = null;
  private lastKey = '';
  private activeCount = 0;
  private maxCap = 0;
  private disposed = false;

  constructor(name = 'solavis:world-focus-rug') {
    this.group.name = name;
    this.group.visible = false;
    this.uniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 0.14 },
    };
    this.geometry = buildGrassTuftGeometry();
    this.material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.uniforms.uWindStrength = this.uniforms.uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uWindStrength;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float solTuftTip = clamp(position.y * 1.75, 0.0, 1.0);
if (uWindStrength > 0.0001 && solTuftTip > 0.01) {
  float solPhase = 0.0;
  #ifdef USE_INSTANCING
    solPhase = instanceMatrix[3][0] * 0.21 + instanceMatrix[3][2] * 0.17;
  #endif
  transformed.x += sin(uTime * 1.85 + solPhase) * uWindStrength * solTuftTip * solTuftTip;
  transformed.z += cos(uTime * 1.42 + solPhase * 0.8) * uWindStrength * 0.65 * solTuftTip * solTuftTip;
}`,
        );
    };
    this.material.customProgramCacheKey = () => 'solavis-world-focus-rug-v1';
  }

  private ensureMesh(capacity: number): THREE.InstancedMesh {
    if (this.mesh && this.mesh.instanceMatrix.count === capacity) {
      return this.mesh;
    }
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
    }
    const inst = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    inst.name = `${this.group.name}:tufts`;
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    this.mesh = inst;
    this.group.add(inst);
    return inst;
  }

  sync(input: SolavisFocusRugSyncInput): number {
    if (this.disposed) return 0;
    const cap = SOLAVIS_FOCUS_RUG_CAPS[input.qualityTier];
    this.maxCap = cap;
    const finiteInputs =
      Number.isFinite(input.span) && Number.isFinite(input.cameraX) && Number.isFinite(input.cameraZ);
    if (!input.enabled || !finiteInputs || cap <= 0 || input.span >= SOLAVIS_FOCUS_RUG_MAX_SPAN) {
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

    const snapWu = 6;
    const cxCell = Math.round(input.cameraX / snapWu);
    const czCell = Math.round(input.cameraZ / snapWu);
    const centerX = cxCell * snapWu;
    const centerZ = czCell * snapWu;
    const reachBucket = Math.round(Math.min(72, Math.max(28, input.span * 0.56)) / 12) * 12;
    const rev = input.revisionKey ?? '';
    const key = `${input.qualityTier}:${rev}:${cxCell}:${czCell}:${reachBucket}`;
    if (key === this.lastKey) {
      this.group.visible = this.activeCount > 0;
      return this.activeCount;
    }
    this.lastKey = key;

    const inst = this.ensureMesh(cap);
    const cellStep = input.qualityTier === 'high' ? 2.4 : 3.2;
    // Cap effective radius to fit instance capacity so the southern edge never truncates.
    const maxCapReach = Math.sqrt(cap / Math.PI) * cellStep * 0.94;
    const reach = Math.min(reachBucket, maxCapReach);
    const minGx = Math.floor((centerX - reach) / cellStep);
    const maxGx = Math.ceil((centerX + reach) / cellStep);
    const minGz = Math.floor((centerZ - reach) / cellStep);
    const maxGz = Math.ceil((centerZ + reach) / cellStep);
    const reachSq = reach * reach;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;

    for (let gz = minGz; gz <= maxGz && placed < cap; gz += 1) {
      for (let gx = minGx; gx <= maxGx && placed < cap; gx += 1) {
        const jx = (hash2d(gx, gz, 1) - 0.5) * 0.85;
        const jz = (hash2d(gx, gz, 2) - 0.5) * 0.85;
        const wx = (gx + 0.5 + jx) * cellStep;
        const wz = (gz + 0.5 + jz) * cellStep;
        const dx = wx - centerX;
        const dz = wz - centerZ;
        if (dx * dx + dz * dz > reachSq) continue;

        const pt = input.samplePoint(wx, wz);
        if (!pt || !pt.allowed) continue;

        dummy.position.set(wx, pt.y - 0.04, wz);
        dummy.rotation.set(0, hash2d(gx, gz, 3) * Math.PI * 2, 0);
        const wScale = pt.scale * (0.85 + hash2d(gx, gz, 4) * 0.45);
        const hScale = pt.scale * (0.8 + hash2d(gx, gz, 5) * 0.72);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();
        inst.setMatrixAt(placed, dummy.matrix);
        color.setHex(pt.tintHex);
        inst.setColorAt(placed, color);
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

  invalidate(): void {
    this.lastKey = '';
  }

  handleContextLost(): void {
    this.lastKey = '';
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.lastKey = '';
    if (this.mesh) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  updateTime(elapsedSec: number, prefersReducedMotion: boolean): void {
    if (this.disposed) return;
    this.uniforms.uWindStrength.value = prefersReducedMotion ? 0 : 0.14;
    if (!prefersReducedMotion && Number.isFinite(elapsedSec)) {
      this.uniforms.uTime.value = elapsedSec;
    }
  }

  setVisible(visible: boolean): void {
    if (this.disposed) return;
    this.group.visible = visible && this.activeCount > 0;
  }

  getStats(): SolavisFocusRugStats {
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
