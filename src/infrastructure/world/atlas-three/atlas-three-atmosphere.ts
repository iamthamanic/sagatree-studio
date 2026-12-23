/**
 * atlas-three-atmosphere — Seed-driven Three.js rain streak system & GPU lifecycle (ATL4-L01 / #1317).
 * Location: src/infrastructure/world/atlas-three/atlas-three-atmosphere.ts
 *
 * Strictly non-canonical atmospheric rendering (`authority: 'atmospheric'`).
 * Honors Low (0 particles) / Balanced (360) / High (900) budgets and disposes GPU buffers
 * cleanly whenever weather clears, scene switches indoors, preset drops to `lite`,
 * WebGL context is lost, or runtime disposes.
 */
import * as THREE from 'three';
import {
  createAtmospherePrng,
  type AtlasAtmosphereRenderSpec,
} from '../../../domains/world/atlas';

type RainDropMeta = {
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly speedScale: number;
};

export type AtlasThreeRainStats = {
  readonly active: boolean;
  readonly particleCount: number;
  readonly seed: number;
  readonly disposedCount: number;
};

export class AtlasThreeRainSystem {
  private readonly scene: THREE.Scene;
  private lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> | null = null;
  private drops: RainDropMeta[] = [];
  private activeCount = 0;
  private activeSeed = 0;
  private disposedCount = 0;
  private lastSpecKey = '';
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  getStats(): AtlasThreeRainStats {
    return {
      active: Boolean(this.lines && this.activeCount > 0),
      particleCount: this.activeCount,
      seed: this.activeSeed,
      disposedCount: this.disposedCount,
    };
  }

  /**
   * Synchronize GPU rain geometry against resolved deterministic atmosphere spec.
   * Rebuilds only when count/seed/weather changes; disposes immediately when count is 0.
   */
  sync(spec: AtlasAtmosphereRenderSpec): void {
    if (this.disposed) return;
    if (
      !Number.isFinite(spec.rainParticleCount) ||
      spec.rainParticleCount <= 0 ||
      !spec.enableAnimatedRain
    ) {
      if (this.lines) this.releaseGpuResources();
      this.activeCount = 0;
      this.lastSpecKey = '';
      return;
    }

    const count = Math.floor(spec.rainParticleCount);
    const rainColor =
      spec.timeOfDay === 'night'
        ? '#a5c4e6'
        : spec.timeOfDay === 'evening'
          ? '#e7d5c9'
          : '#cfe8f5';
    const specKey = `${count}:${spec.effectiveSeed}:${spec.weather}:${spec.rainStreakLength.toFixed(2)}:${spec.rainOpacity.toFixed(2)}`;
    if (specKey === this.lastSpecKey && this.lines) {
      this.lines.material.color.set(rainColor);
      return;
    }

    this.releaseGpuResources();
    this.lastSpecKey = specKey;
    this.activeSeed = spec.effectiveSeed;
    this.activeCount = count;

    const rng = createAtmospherePrng(spec.effectiveSeed);
    const positions = new Float32Array(this.activeCount * 2 * 3);
    const drops: RainDropMeta[] = new Array(this.activeCount);

    for (let i = 0; i < this.activeCount; i += 1) {
      const bx = rng() - 0.5;
      const by = rng();
      const bz = rng() - 0.5;
      const speedScale = 0.8 + rng() * 0.45;
      drops[i] = { baseX: bx, baseY: by, baseZ: bz, speedScale };
      const idx = i * 6;
      positions[idx] = bx;
      positions[idx + 1] = by;
      positions[idx + 2] = bz;
      positions[idx + 3] = bx;
      positions[idx + 4] = by;
      positions[idx + 5] = bz;
    }
    this.drops = drops;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: rainColor,
      transparent: true,
      opacity: Number.isFinite(spec.rainOpacity) ? spec.rainOpacity : 0.42,
      depthWrite: false,
      fog: true,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.name = 'atlas-atmosphere-rain';
    lines.frustumCulled = false;
    lines.raycast = () => undefined;
    lines.renderOrder = 25;
    this.lines = lines;
    this.scene.add(lines);
  }

  /**
   * Advance rain streaks inside a camera-centered volume sized to `viewSpan`.
   * Zero allocations per frame.
   */
  update(
    elapsedSec: number,
    center: THREE.Vector3,
    viewSpan: number,
    spec: AtlasAtmosphereRenderSpec,
  ): void {
    if (this.disposed || !this.lines || this.activeCount === 0) return;
    if (
      !Number.isFinite(elapsedSec) ||
      !Number.isFinite(center.x) ||
      !Number.isFinite(center.y) ||
      !Number.isFinite(center.z) ||
      !Number.isFinite(viewSpan) ||
      !Number.isFinite(spec.rainStreakLength) ||
      !Number.isFinite(spec.rainFallSpeed) ||
      !Number.isFinite(spec.rainWindSlantX) ||
      !Number.isFinite(spec.rainWindSlantZ)
    ) {
      return;
    }
    const posAttr = this.lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const radius = Math.max(18, Math.min(280, viewSpan * 2.1));
    const height = Math.max(24, Math.min(180, viewSpan * 1.45));
    const baseY = center.y - 2;
    const streak = Math.max(0.5, height * 0.045 * spec.rainStreakLength);
    const sx = spec.rainWindSlantX * streak;
    const sz = spec.rainWindSlantZ * streak;
    const driftSpeed = spec.rainFallSpeed * 0.82;

    for (let i = 0; i < this.activeCount; i += 1) {
      const drop = this.drops[i]!;
      const fallPhase = (drop.baseY - elapsedSec * driftSpeed * drop.speedScale) % 1;
      const yFrac = fallPhase < 0 ? fallPhase + 1 : fallPhase;
      const x = center.x + drop.baseX * radius;
      const y = baseY + yFrac * height;
      const z = center.z + drop.baseZ * radius;
      const idx = i * 6;
      arr[idx] = x;
      arr[idx + 1] = y + streak;
      arr[idx + 2] = z;
      arr[idx + 3] = x + sx;
      arr[idx + 4] = y;
      arr[idx + 5] = z + sz;
    }
    posAttr.needsUpdate = true;
  }

  handleContextLost(): void {
    this.releaseGpuResources();
    this.lastSpecKey = '';
  }

  releaseGpuResources(): void {
    if (!this.lines) {
      this.activeCount = 0;
      this.lastSpecKey = '';
      return;
    }
    this.scene.remove(this.lines);
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.lines = null;
    this.drops = [];
    this.activeCount = 0;
    this.lastSpecKey = '';
    this.disposedCount += 1;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseGpuResources();
    this.activeCount = 0;
    this.lastSpecKey = '';
  }
}
