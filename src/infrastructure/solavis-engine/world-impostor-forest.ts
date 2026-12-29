/**
 * world-impostor-forest — "The Bubble" continental cross-quad billboard impostor forest.
 * Renders up to 18,000 distant tree clusters in a SINGLE InstancedMesh draw call with a
 * smooth GLSL inner-bubble cutout so high-detail 3D trees seamlessly take over near camera.
 * Location: src/infrastructure/solavis-engine/world-impostor-forest.ts
 *
 * Zero React, zero `src/app/**`, zero `server/**`, zero `src/domains/**`, zero Atlas imports.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SolavisQualityTier } from './quality';

export const SOLAVIS_WORLD_IMPOSTOR_CAPS: Readonly<Record<SolavisQualityTier, number>> = {
  high: 18000,
  balanced: 11000,
  lite: 4200,
};

export type SolavisImpostorTreeSample = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly yawRad: number;
  readonly tintHex: number;
};

export type SolavisImpostorUniforms = {
  readonly uBubbleCenter: { value: THREE.Vector2 };
  readonly uBubbleInnerR: { value: number };
  readonly uBubbleOuterR: { value: number };
  readonly uImpostorOpacity: { value: number };
};

export type SolavisWorldImpostorStats = {
  readonly count: number;
  readonly maxCap: number;
  readonly visible: boolean;
  readonly disposed: boolean;
  readonly bubbleInnerR: number;
  readonly bubbleOuterR: number;
  readonly opacity: number;
};

function createFoliageSilhouetteTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number, s: number): number => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const lobes: ReadonlyArray<readonly [number, number, number]> = [
    [0.5, 0.62, 0.3],
    [0.34, 0.5, 0.22],
    [0.66, 0.5, 0.22],
    [0.42, 0.38, 0.21],
    [0.58, 0.38, 0.21],
    [0.5, 0.77, 0.2],
  ];

  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const idx = (y * size + x) * 4;
      let alpha = 0;
      let shade = 0.72 + v * 0.28;

      // Trunk silhouette (lower center)
      const trunkHalfW = 0.048 * (1 - Math.max(0, v - 0.1) * 0.45);
      if (v >= 0.0 && v <= 0.32 && Math.abs(u - 0.5) <= trunkHalfW) {
        alpha = 1;
        shade = 0.32 + v * 0.35;
      }

      // Layered leafy canopy crown lobes with serrated alpha edge
      let maxLobe = 0;
      for (let i = 0; i < lobes.length; i += 1) {
        const [lx, ly, lr] = lobes[i]!;
        const d = Math.hypot((u - lx) * 1.06, v - ly);
        const edgeJitter = (hash(x >> 1, y >> 1, 7 + i) - 0.5) * 0.065;
        const cov = 1 - d / (lr + edgeJitter);
        if (cov > maxLobe) maxLobe = cov;
      }
      if (maxLobe > 0.02) {
        alpha = 1;
        const innerShade = 0.55 + Math.min(1, maxLobe) * 0.42;
        const leafTex = 0.84 + hash(x, y, 19) * 0.24;
        const aoVert = 0.58 + Math.min(1, Math.max(0, (v - 0.18) / 0.72)) * 0.44;
        shade = Math.min(1.0, innerShade * leafTex * aoVert);
      }

      const bleedShade = 195; // Average canopy sRGB shade bled into transparent texels to prevent mip halos
      const c = alpha > 0.5
        ? Math.round(Math.max(0, Math.min(1, Math.pow(Math.max(0, shade), 1 / 2.2))) * 255)
        : bleedShade;
      data[idx] = c;
      data[idx + 1] = c;
      data[idx + 2] = c;
      data[idx + 3] = alpha > 0.5 ? 255 : 0;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildCrossedBillboardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const ang of [0, Math.PI * 0.5]) {
    const p = new THREE.PlaneGeometry(1.0, 1.35);
    p.translate(0, 0.65, 0);
    p.rotateY(ang);
    parts.push(p);
  }
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  const geo = merged ?? (() => {
    const fb = new THREE.PlaneGeometry(1.0, 1.35);
    fb.translate(0, 0.65, 0);
    return fb;
  })();
  geo.computeVertexNormals();
  // Bias crossed-quad normals upward so intersecting billboard cards shade smoothly without dark seams.
  const norm = geo.getAttribute('normal');
  const tmp = new THREE.Vector3();
  for (let i = 0; i < norm.count; i += 1) {
    tmp.set(norm.getX(i) * 0.18, 0.86 + Math.abs(norm.getY(i)) * 0.14, norm.getZ(i) * 0.18).normalize();
    norm.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  norm.needsUpdate = true;
  return geo;
}

export class SolavisWorldImpostorForest {
  readonly group = new THREE.Group();
  readonly uniforms: SolavisImpostorUniforms;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshLambertMaterial;
  private readonly texture: THREE.DataTexture;
  private mesh: THREE.InstancedMesh | null = null;
  private activeCount = 0;
  private maxCap = SOLAVIS_WORLD_IMPOSTOR_CAPS.balanced;
  private disposed = false;

  constructor(name = 'solavis:world-impostor-forest') {
    this.group.name = name;
    this.group.visible = false;
    this.uniforms = {
      uBubbleCenter: { value: new THREE.Vector2(0, 0) },
      uBubbleInnerR: { value: 0 },
      uBubbleOuterR: { value: 0 },
      uImpostorOpacity: { value: 1.0 },
    };
    this.geometry = buildCrossedBillboardGeometry();
    this.texture = createFoliageSilhouetteTexture();
    this.material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: this.texture,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uBubbleCenter = this.uniforms.uBubbleCenter;
      shader.uniforms.uBubbleInnerR = this.uniforms.uBubbleInnerR;
      shader.uniforms.uBubbleOuterR = this.uniforms.uBubbleOuterR;
      shader.uniforms.uImpostorOpacity = this.uniforms.uImpostorOpacity;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vSolImpWorldXZ;`,
        )
        .replace(
          '#include <project_vertex>',
          `vec4 solImpWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  solImpWp = instanceMatrix * solImpWp;
#endif
solImpWp = modelMatrix * solImpWp;
vSolImpWorldXZ = solImpWp.xz;
#include <project_vertex>`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec2 uBubbleCenter;
uniform float uBubbleInnerR;
uniform float uBubbleOuterR;
uniform float uImpostorOpacity;
varying vec2 vSolImpWorldXZ;`,
        )
        .replace(
          '#include <alphatest_fragment>',
          `if (uBubbleOuterR > 0.0) {
  float solImpDist = length(vSolImpWorldXZ - uBubbleCenter);
  float solImpKeep = smoothstep(uBubbleInnerR, max(uBubbleInnerR + 1.0, uBubbleOuterR), solImpDist) * uImpostorOpacity;
  float solImpDither = rand(floor(gl_FragCoord.xy));
  if (solImpKeep <= solImpDither) discard;
}
#include <alphatest_fragment>`,
        );
    };
    this.material.customProgramCacheKey = () => 'solavis-world-impostor-bubble-v2';
  }

  setInstances(samples: readonly SolavisImpostorTreeSample[], maxCap: number): number {
    if (this.disposed) return 0;
    const cap = Math.max(0, Math.floor(maxCap));
    this.maxCap = cap;
    const count = Math.min(samples.length, cap);
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    this.activeCount = 0;
    if (count === 0) {
      this.group.visible = false;
      return 0;
    }

    const inst = new THREE.InstancedMesh(this.geometry, this.material, count);
    inst.name = `${this.group.name}:instances`;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    // Evenly stride-subsample when capped so continental coverage never truncates one edge.
    const strideSubsample = samples.length > count;
    for (let i = 0; i < count; i += 1) {
      const srcIdx = strideSubsample ? Math.floor((i * samples.length) / count) : i;
      const s = samples[srcIdx]!;
      dummy.position.set(s.x, s.y - 0.18, s.z);
      dummy.rotation.set(0, s.yawRad, 0);
      const sx = s.scale * 2.45;
      const sy = s.scale * 2.7;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.setHex(s.tintHex);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    this.mesh = inst;
    this.activeCount = count;
    this.group.add(inst);
    return count;
  }

  updateBubble(
    centerX: number,
    centerZ: number,
    innerRadius: number,
    outerRadius: number,
    opacity = 1.0,
  ): void {
    if (this.disposed) return;
    const safeX = Number.isFinite(centerX) ? centerX : 0;
    const safeZ = Number.isFinite(centerZ) ? centerZ : 0;
    const safeInner = Math.max(0, Number.isFinite(innerRadius) ? innerRadius : 0);
    const safeOuterRaw = Number.isFinite(outerRadius) ? outerRadius : 0;
    const safeOuter = safeOuterRaw <= 0 ? 0 : Math.max(safeInner + 1, safeOuterRaw);
    const safeOpacity = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
    this.uniforms.uBubbleCenter.value.set(safeX, safeZ);
    this.uniforms.uBubbleInnerR.value = safeInner;
    this.uniforms.uBubbleOuterR.value = safeOuter;
    this.uniforms.uImpostorOpacity.value = safeOpacity;
  }

  handleContextLost(): void {
    // Textures/buffers are preserved in CPU memory for automatic re-upload on restore.
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.texture.needsUpdate = true;
    if (this.mesh) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  setVisible(visible: boolean): void {
    if (this.disposed) return;
    this.group.visible = visible && this.activeCount > 0;
  }

  getStats(): SolavisWorldImpostorStats {
    return {
      count: this.activeCount,
      maxCap: this.maxCap,
      visible: this.group.visible,
      disposed: this.disposed,
      bubbleInnerR: this.uniforms.uBubbleInnerR.value,
      bubbleOuterR: this.uniforms.uBubbleOuterR.value,
      opacity: this.uniforms.uImpostorOpacity.value,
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
    this.texture.dispose();
    this.activeCount = 0;
    this.group.visible = false;
  }
}
