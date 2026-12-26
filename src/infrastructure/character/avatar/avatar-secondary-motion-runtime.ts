/**
 * avatar-secondary-motion-runtime — Lightweight vertex-shader sway & spring inertia
 * for capes, robes, cloaks, and long hair (#1429 #17 Cloth Simulation light).
 * Location: src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts
 *
 * Composes cleanly with skinning and morph targets (injected after `#include <begin_vertex>`).
 * Strictly zeroed (`amp = 0`) when `prefers-reduced-motion: reduce` is active.
 */
import * as THREE from 'three';

const SECONDARY_MOTION_CACHE_KEY = 'sagatree-sec-motion-v1';

const CLOTH_SLOT_RE = /(?:^|\/)(robe|ranger-cloak|void-cloak|monk-wraps|noble)(?:\/|$|\.)/i;
const HAIR_SLOT_RE =
  /(?:^|\/)(long|braided|wild|topknot|silver-cascade|dwarf-braids|mage-hood-hair|zero-g-float|ponytail-tech|beard-full|beard-braided)(?:\/|$|\.)/i;

export type SecondaryMotionKind = 'cloth' | 'hair';

export interface SecondaryMotionUniforms {
  uSecTime: { value: number };
  uSecAmp: { value: number };
  uSecSwayX: { value: number };
  uSecSwayZ: { value: number };
  uSecLockY: { value: number };
  uSecSpanY: { value: number };
  uSecPhase: { value: number };
}

interface MotionBinding {
  kind: SecondaryMotionKind;
  root: THREE.Object3D;
  uniformsList: SecondaryMotionUniforms[];
  maxAmp: number;
}

export function classifySecondaryMotionSlot(assetUrlOrName: string): SecondaryMotionKind | null {
  if (!assetUrlOrName) return null;
  if (CLOTH_SLOT_RE.test(assetUrlOrName)) return 'cloth';
  if (HAIR_SLOT_RE.test(assetUrlOrName)) return 'hair';
  return null;
}

function computeLocalYBounds(root: THREE.Object3D): { minY: number; maxY: number } {
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    const bb = obj.geometry.boundingBox;
    if (!bb) return;
    if (bb.min.y < minY) minY = bb.min.y;
    if (bb.max.y > maxY) maxY = bb.max.y;
  });
  if (!Number.isFinite(minY) || !Number.isFinite(maxY) || maxY - minY < 0.05) {
    return { minY: 0, maxY: 1.5 };
  }
  return { minY, maxY };
}

function getOrAttachMotionUniforms(
  mat: THREE.Material,
  seed: SecondaryMotionUniforms,
): SecondaryMotionUniforms | null {
  if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshPhysicalMaterial)) {
    return null;
  }
  const ud = mat.userData as { sagaTreeSecMotionUniforms?: SecondaryMotionUniforms };
  if (ud.sagaTreeSecMotionUniforms) {
    // Reuse cached uniform object on SkeletonUtils-cloned shared materials so re-mounts never freeze.
    const existing = ud.sagaTreeSecMotionUniforms;
    existing.uSecLockY.value = seed.uSecLockY.value;
    existing.uSecSpanY.value = seed.uSecSpanY.value;
    existing.uSecPhase.value = seed.uSecPhase.value;
    existing.uSecAmp.value = 0;
    existing.uSecSwayX.value = 0;
    existing.uSecSwayZ.value = 0;
    return existing;
  }
  const uniforms: SecondaryMotionUniforms = {
    uSecTime: { value: seed.uSecTime.value },
    uSecAmp: { value: 0 },
    uSecSwayX: { value: 0 },
    uSecSwayZ: { value: 0 },
    uSecLockY: { value: seed.uSecLockY.value },
    uSecSpanY: { value: seed.uSecSpanY.value },
    uSecPhase: { value: seed.uSecPhase.value },
  };
  ud.sagaTreeSecMotionUniforms = uniforms;
  mat.customProgramCacheKey = () => `${SECONDARY_MOTION_CACHE_KEY}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSecTime = uniforms.uSecTime;
    shader.uniforms.uSecAmp = uniforms.uSecAmp;
    shader.uniforms.uSecSwayX = uniforms.uSecSwayX;
    shader.uniforms.uSecSwayZ = uniforms.uSecSwayZ;
    shader.uniforms.uSecLockY = uniforms.uSecLockY;
    shader.uniforms.uSecSpanY = uniforms.uSecSpanY;
    shader.uniforms.uSecPhase = uniforms.uSecPhase;

    shader.vertexShader =
      `uniform float uSecTime;\nuniform float uSecAmp;\nuniform float uSecSwayX;\nuniform float uSecSwayZ;\nuniform float uSecLockY;\nuniform float uSecSpanY;\nuniform float uSecPhase;\n` +
      shader.vertexShader;

    const anchor = '#include <begin_vertex>';
    if (shader.vertexShader.includes(anchor)) {
      shader.vertexShader = shader.vertexShader.replace(
        anchor,
        `
        ${anchor}
        if (uSecAmp > 0.0001 || abs(uSecSwayX) > 0.0001 || abs(uSecSwayZ) > 0.0001) {
          float sagaDrop = clamp((uSecLockY - transformed.y) / max(0.05, uSecSpanY), 0.0, 1.0);
          float sagaW = sagaDrop * sagaDrop;
          float sagaWaveX = sin(uSecTime * 1.35 + transformed.y * 5.2 + transformed.z * 3.1 + uSecPhase);
          float sagaWaveZ = cos(uSecTime * 1.05 + transformed.y * 4.4 + transformed.x * 2.8 + uSecPhase * 1.3);
          transformed.x += (sagaWaveX * uSecAmp + uSecSwayX) * sagaW;
          transformed.z += (sagaWaveZ * uSecAmp * 0.78 + uSecSwayZ) * sagaW;
        }`,
      );
    }
  };
  mat.needsUpdate = true;
  return uniforms;
}

export class AvatarSecondaryMotionRuntime {
  private readonly bindings = new Map<THREE.Object3D, MotionBinding>();
  private time = 0;
  private lastYaw: number | null = null;
  private swayX = 0;
  private swayZ = 0;
  private velX = 0;
  private velZ = 0;
  private disposed = false;

  registerSlot(root: THREE.Object3D, assetUrlOrName: string): SecondaryMotionKind | null {
    if (this.disposed) return null;
    const kind = classifySecondaryMotionSlot(assetUrlOrName);
    if (!kind) return null;
    this.unregisterSlot(root);

    const { minY, maxY } = computeLocalYBounds(root);
    const height = Math.max(0.1, maxY - minY);
    const lockY = maxY - height * (kind === 'cloth' ? 0.42 : 0.48);
    const spanY = Math.max(0.1, lockY - minY);
    const maxAmp = kind === 'cloth' ? 0.010 : 0.0055;
    const phase = (this.bindings.size * 1.73) % (Math.PI * 2);

    const seed: SecondaryMotionUniforms = {
      uSecTime: { value: this.time },
      uSecAmp: { value: 0 },
      uSecSwayX: { value: 0 },
      uSecSwayZ: { value: 0 },
      uSecLockY: { value: lockY },
      uSecSpanY: { value: spanY },
      uSecPhase: { value: phase },
    };

    const uniformsList: SecondaryMotionUniforms[] = [];
    const seen = new Set<SecondaryMotionUniforms>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        // All primitives of the slot (including Void_Seam_HDR trims) ride the same sway curve so zero gaps open.
        const bound = getOrAttachMotionUniforms(mat, seed);
        if (bound && !seen.has(bound)) {
          seen.add(bound);
          uniformsList.push(bound);
        }
      }
    });

    this.bindings.set(root, { kind, root, uniformsList, maxAmp });
    return kind;
  }

  unregisterSlot(root: THREE.Object3D): void {
    const existing = this.bindings.get(root);
    if (existing) {
      for (const u of existing.uniformsList) {
        u.uSecAmp.value = 0;
        u.uSecSwayX.value = 0;
        u.uSecSwayZ.value = 0;
      }
      this.bindings.delete(root);
    }
  }

  getBindingCount(): number {
    return this.bindings.size;
  }

  update(delta: number, prefersReducedMotion: boolean, yawRadians = 0): void {
    if (this.disposed) return;
    if (!Number.isFinite(delta) || !Number.isFinite(yawRadians)) return;
    if (prefersReducedMotion || this.bindings.size === 0) {
      this.swayX = 0;
      this.swayZ = 0;
      this.velX = 0;
      this.velZ = 0;
      this.lastYaw = yawRadians;
      for (const b of this.bindings.values()) {
        for (const u of b.uniformsList) {
          u.uSecAmp.value = 0;
          u.uSecSwayX.value = 0;
          u.uSecSwayZ.value = 0;
        }
      }
      return;
    }

    const dt = Math.min(0.05, Math.max(0, delta));
    if (dt <= 0) return;
    this.time += dt;

    if (this.lastYaw !== null) {
      let dYaw = (yawRadians - this.lastYaw) % (Math.PI * 2);
      if (dYaw > Math.PI) dYaw -= Math.PI * 2;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const impulse = Math.max(-0.04, Math.min(0.04, dYaw * 0.14));
      this.velX = Math.max(-0.5, Math.min(0.5, this.velX + impulse * 12));
      this.velZ = Math.max(-0.5, Math.min(0.5, this.velZ + Math.abs(impulse) * 4));
    }
    this.lastYaw = yawRadians;

    // Underdamped spring-return toward rest (zeta ~ 0.71 for gentle natural settle)
    const stiffness = 28;
    const damping = 7.5;
    this.velX = Math.max(-0.5, Math.min(0.5, this.velX + (-stiffness * this.swayX - damping * this.velX) * dt));
    this.velZ = Math.max(-0.5, Math.min(0.5, this.velZ + (-stiffness * this.swayZ - damping * this.velZ) * dt));
    this.swayX = Math.max(-0.022, Math.min(0.022, this.swayX + this.velX * dt));
    this.swayZ = Math.max(-0.016, Math.min(0.016, this.swayZ + this.velZ * dt));

    for (const b of this.bindings.values()) {
      const scale = b.kind === 'cloth' ? 1.0 : 0.55;
      for (const u of b.uniformsList) {
        u.uSecTime.value = this.time;
        u.uSecAmp.value = b.maxAmp;
        u.uSecSwayX.value = this.swayX * scale;
        u.uSecSwayZ.value = this.swayZ * scale;
      }
    }
  }

  unbind(): void {
    for (const b of this.bindings.values()) {
      for (const u of b.uniformsList) {
        u.uSecAmp.value = 0;
        u.uSecSwayX.value = 0;
        u.uSecSwayZ.value = 0;
      }
    }
    this.bindings.clear();
    this.swayX = 0;
    this.swayZ = 0;
    this.velX = 0;
    this.velZ = 0;
    this.lastYaw = null;
  }

  dispose(): void {
    this.disposed = true;
    this.unbind();
  }
}
