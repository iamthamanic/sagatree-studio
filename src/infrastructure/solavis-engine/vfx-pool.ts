/**
 * vfx-pool — Pooled causality VFX & GPU-instanced particle manager (`#1465`).
 * Location: src/infrastructure/solavis-engine/vfx-pool.ts
 *
 * Covers `#1429`:
 * - `#19` GPU Particles (pre-allocated in-place recycled pool, zero unbounded GC growth)
 * - `#21` Voronoi Fracture Hook (pluggable callback for future 3D combat destruction)
 * - `#26` HDR Seam Pulse (`hdr_seam_pulse` accents on crits / arcane triggers)
 *
 * Strictly driven by real SagaTree Core outcomes.
 * Strictly disabled (`0` active particles) in `lite` quality or `prefers-reduced-motion: reduce`.
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */
import * as THREE from 'three';
import type { SolavisVec3 } from './actors';
import type { SolavisQualityTier } from './quality';

export type SolavisVfxKind =
  | 'spell_sparks'
  | 'torch_flicker'
  | 'hit_dice_accent'
  | 'hdr_seam_pulse'
  | 'fracture_debris';

export type SolavisCoreOutcomeEvent =
  | {
      readonly type: 'spell_cast';
      readonly position: SolavisVec3;
      readonly schoolColorHex?: string;
    }
  | {
      readonly type: 'dice_roll';
      readonly position: SolavisVec3;
      readonly outcome: 'crit_success' | 'success' | 'failure' | 'crit_failure';
    }
  | {
      readonly type: 'torch_pulse';
      readonly position: SolavisVec3;
      readonly intensity?: number;
    }
  | {
      readonly type: 'seam_glow';
      readonly position: SolavisVec3;
      readonly colorHex?: string;
    }
  | {
      readonly type: 'structure_fracture';
      readonly position: SolavisVec3;
      readonly targetEntityId: string;
      readonly severity: number;
    };

export interface SolavisVfxSpawnSpec {
  readonly kind: SolavisVfxKind;
  readonly position: SolavisVec3;
  readonly count: number;
  readonly colorHex: string;
  readonly lifetimeSec: number;
  readonly speed: number;
  readonly scale: number;
  readonly targetEntityId?: string;
  readonly severity?: number;
}

export interface SolavisFractureHookEvent {
  readonly targetEntityId: string;
  readonly position: SolavisVec3;
  readonly severity: number;
}

export type SolavisFractureHook = (event: SolavisFractureHookEvent) => void;

export interface SolavisVfxPoolSnapshot {
  readonly capacity: number;
  readonly activeParticles: number;
  readonly activeEvents: number;
  readonly maxActiveEvents: number;
  readonly totalSpawns: number;
  readonly totalRecycled: number;
  readonly droppedDisabled: number;
  readonly enabled: boolean;
  readonly disposed: boolean;
}

export const SOLAVIS_VFX_CAPACITY_BY_QUALITY: Readonly<Record<SolavisQualityTier, number>> = {
  high: 192,
  balanced: 96,
  lite: 0,
};

export const SOLAVIS_VFX_MAX_ACTIVE_EVENTS = 24;

interface ParticleSlot {
  active: boolean;
  age: number;
  lifetime: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  color: number;
  gravity: number;
}

interface EventSlot {
  active: boolean;
  kind: SolavisVfxKind;
  age: number;
  lifetime: number;
}

/**
 * Deterministic mapping from real SagaTree Core gameplay outcomes to Solavis VFX bursts.
 */
export function mapSagaTreeCoreOutcomeToVfx(
  event: SolavisCoreOutcomeEvent,
): SolavisVfxSpawnSpec {
  switch (event.type) {
    case 'spell_cast':
      return {
        kind: 'spell_sparks',
        position: event.position,
        count: 16,
        colorHex: event.schoolColorHex ?? '#09A8C2',
        lifetimeSec: 0.75,
        speed: 1.8,
        scale: 0.06,
      };
    case 'dice_roll': {
      if (event.outcome === 'crit_success') {
        return {
          kind: 'hdr_seam_pulse',
          position: event.position,
          count: 18,
          colorHex: '#DBA038',
          lifetimeSec: 0.9,
          speed: 2.1,
          scale: 0.075,
        };
      }
      if (event.outcome === 'crit_failure') {
        return {
          kind: 'hit_dice_accent',
          position: event.position,
          count: 14,
          colorHex: '#D44E4A',
          lifetimeSec: 0.7,
          speed: 1.5,
          scale: 0.065,
        };
      }
      return {
        kind: 'hit_dice_accent',
        position: event.position,
        count: event.outcome === 'success' ? 8 : 5,
        colorHex: event.outcome === 'success' ? '#097D92' : '#7B8798',
        lifetimeSec: 0.55,
        speed: 1.1,
        scale: 0.05,
      };
    }
    case 'torch_pulse':
      return {
        kind: 'torch_flicker',
        position: event.position,
        count: 6,
        colorHex: '#F59E0B',
        lifetimeSec: 0.6,
        speed: 0.65 * Math.max(0.5, event.intensity ?? 1),
        scale: 0.045,
      };
    case 'seam_glow':
      return {
        kind: 'hdr_seam_pulse',
        position: event.position,
        count: 10,
        colorHex: event.colorHex ?? '#22D3EE',
        lifetimeSec: 0.85,
        speed: 0.9,
        scale: 0.06,
      };
    case 'structure_fracture': {
      const clampedSeverity = Math.max(0.1, Math.min(1, event.severity));
      return {
        kind: 'fracture_debris',
        position: event.position,
        count: Math.round(10 + clampedSeverity * 14),
        colorHex: '#94A3B8',
        lifetimeSec: 1.1,
        speed: 2.2 * clampedSeverity,
        scale: 0.08,
        targetEntityId: event.targetEntityId,
        severity: clampedSeverity,
      };
    }
  }
}

function parseHexToInt(hex: string): number {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return 0x097d92;
  return Number.parseInt(cleaned, 16);
}

/**
 * Fixed-capacity, GC-safe VFX particle & event pool.
 * Recycles oldest slots in-place when full so memory stays strictly bounded.
 */
export class SolavisVfxPool {
  readonly capacity: number;
  readonly maxActiveEvents: number;
  private quality: SolavisQualityTier;
  private prefersReducedMotion: boolean;
  private readonly particles: ParticleSlot[];
  private readonly events: EventSlot[];
  private readonly fractureHooks = new Set<SolavisFractureHook>();
  private writeCursor = 0;
  private eventCursor = 0;
  private totalSpawns = 0;
  private totalRecycled = 0;
  private droppedDisabled = 0;
  private seed = 0x51a7c0de;
  private instancedMesh: THREE.InstancedMesh | null = null;
  private ownsMeshResources = false;
  private readonly matrixScratch = new THREE.Matrix4();
  private readonly posScratch = new THREE.Vector3();
  private readonly quatScratch = new THREE.Quaternion();
  private readonly scaleScratch = new THREE.Vector3();
  private readonly colorScratch = new THREE.Color();
  private disposed = false;

  constructor(options?: {
    readonly quality?: SolavisQualityTier;
    readonly prefersReducedMotion?: boolean;
    readonly capacityOverride?: number;
    readonly maxActiveEvents?: number;
  }) {
    this.quality = options?.quality ?? 'high';
    this.prefersReducedMotion = options?.prefersReducedMotion ?? false;
    this.capacity = Math.max(
      0,
      Math.floor(options?.capacityOverride ?? SOLAVIS_VFX_CAPACITY_BY_QUALITY[this.quality]),
    );
    this.maxActiveEvents = Math.max(
      1,
      Math.floor(options?.maxActiveEvents ?? SOLAVIS_VFX_MAX_ACTIVE_EVENTS),
    );
    this.particles = Array.from({ length: this.capacity }, () => ({
      active: false,
      age: 0,
      lifetime: 1,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0,
      color: 0xffffff,
      gravity: 0,
    }));
    this.events = Array.from({ length: this.maxActiveEvents }, () => ({
      active: false,
      kind: 'spell_sparks' as SolavisVfxKind,
      age: 0,
      lifetime: 1,
    }));
  }

  private nextRand(): number {
    // Deterministic Xorshift32 for reproducible burst geometry.
    let x = this.seed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x | 0;
    return ((x >>> 0) % 10000) / 10000;
  }

  isEnabled(): boolean {
    return (
      !this.disposed &&
      this.capacity > 0 &&
      this.quality !== 'lite' &&
      !this.prefersReducedMotion
    );
  }

  setMode(quality: SolavisQualityTier, prefersReducedMotion: boolean): void {
    this.quality = quality;
    this.prefersReducedMotion = prefersReducedMotion;
    if (!this.isEnabled()) {
      this.clear();
      return;
    }
    const qualityCap = Math.min(this.capacity, SOLAVIS_VFX_CAPACITY_BY_QUALITY[this.quality]);
    for (let i = qualityCap; i < this.particles.length; i += 1) {
      this.particles[i].active = false;
      this.particles[i].age = 0;
    }
    if (this.writeCursor >= qualityCap) this.writeCursor = 0;
  }

  registerFractureHook(hook: SolavisFractureHook): () => void {
    if (this.disposed) return () => undefined;
    this.fractureHooks.add(hook);
    return () => {
      this.fractureHooks.delete(hook);
    };
  }

  attachToScene(scene: THREE.Scene): THREE.InstancedMesh | null {
    if (this.disposed || this.capacity <= 0) return null;
    if (this.instancedMesh) return this.instancedMesh;
    const geometry = new THREE.OctahedronGeometry(1, 0);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, this.capacity);
    mesh.name = 'SolavisVfxPool';
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.instancedMesh = mesh;
    this.ownsMeshResources = true;
    return mesh;
  }

  spawnFromCoreOutcome(outcome: SolavisCoreOutcomeEvent): number {
    const spec = mapSagaTreeCoreOutcomeToVfx(outcome);
    return this.spawn(spec);
  }

  spawn(spec: SolavisVfxSpawnSpec): number {
    if (!this.isEnabled()) {
      this.droppedDisabled += 1;
      return 0;
    }

    const ev = this.events[this.eventCursor];
    this.eventCursor = (this.eventCursor + 1) % this.maxActiveEvents;
    ev.active = true;
    ev.kind = spec.kind;
    ev.age = 0;
    ev.lifetime = Math.max(0.1, spec.lifetimeSec);

    if (spec.kind === 'fracture_debris' && spec.targetEntityId) {
      const payload: SolavisFractureHookEvent = {
        targetEntityId: spec.targetEntityId,
        position: spec.position,
        severity: spec.severity ?? 0.5,
      };
      for (const hook of this.fractureHooks) {
        hook(payload);
      }
    }

    const colorInt = parseHexToInt(spec.colorHex);
    const qualityCap = Math.min(this.capacity, SOLAVIS_VFX_CAPACITY_BY_QUALITY[this.quality]);
    const budgetCount = Math.min(Math.max(1, Math.floor(spec.count)), qualityCap);
    const gravity = spec.kind === 'fracture_debris' ? -4.8 : spec.kind === 'torch_flicker' ? 0.9 : -0.4;
    let spawned = 0;

    for (let i = 0; i < budgetCount; i += 1) {
      const slot = this.particles[this.writeCursor];
      this.writeCursor = (this.writeCursor + 1) % qualityCap;
      if (slot.active) this.totalRecycled += 1;
      const theta = this.nextRand() * Math.PI * 2;
      const elevation = (this.nextRand() - 0.15) * Math.PI * 0.5;
      const speed = spec.speed * (0.45 + this.nextRand() * 0.85);
      slot.active = true;
      slot.age = 0;
      slot.lifetime = Math.max(0.15, spec.lifetimeSec * (0.7 + this.nextRand() * 0.5));
      slot.px = spec.position.x;
      slot.py = spec.position.y;
      slot.pz = spec.position.z;
      slot.vx = Math.cos(theta) * Math.cos(elevation) * speed;
      slot.vy = Math.abs(Math.sin(elevation)) * speed + 0.35;
      slot.vz = Math.sin(theta) * Math.cos(elevation) * speed;
      slot.scale = Math.max(0.01, spec.scale * (0.75 + this.nextRand() * 0.55));
      slot.color = colorInt;
      slot.gravity = gravity;
      spawned += 1;
    }
    this.totalSpawns += spawned;
    return spawned;
  }

  step(dtSec: number): void {
    if (this.disposed) return;
    if (!this.isEnabled()) {
      if (this.instancedMesh) this.instancedMesh.count = 0;
      return;
    }
    const dt = Math.max(0, Math.min(0.25, Number.isFinite(dtSec) ? dtSec : 0));

    for (let i = 0; i < this.events.length; i += 1) {
      const ev = this.events[i];
      if (!ev.active) continue;
      ev.age += dt;
      if (ev.age >= ev.lifetime) ev.active = false;
    }

    let instanceIndex = 0;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.lifetime) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      if (this.instancedMesh) {
        const lifeT = 1 - p.age / p.lifetime;
        const s = p.scale * lifeT;
        this.posScratch.set(p.px, p.py, p.pz);
        this.scaleScratch.set(s, s, s);
        this.matrixScratch.compose(this.posScratch, this.quatScratch, this.scaleScratch);
        this.instancedMesh.setMatrixAt(instanceIndex, this.matrixScratch);
        this.colorScratch.setHex(p.color);
        this.instancedMesh.setColorAt(instanceIndex, this.colorScratch);
        instanceIndex += 1;
      }
    }

    if (this.instancedMesh) {
      this.instancedMesh.count = instanceIndex;
      this.instancedMesh.instanceMatrix.needsUpdate = true;
      if (this.instancedMesh.instanceColor) {
        this.instancedMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  clear(): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      this.particles[i].active = false;
      this.particles[i].age = 0;
    }
    for (let i = 0; i < this.events.length; i += 1) {
      this.events[i].active = false;
      this.events[i].age = 0;
    }
    if (this.instancedMesh) {
      this.instancedMesh.count = 0;
    }
  }

  snapshot(): SolavisVfxPoolSnapshot {
    let activeParticles = 0;
    for (let i = 0; i < this.particles.length; i += 1) {
      if (this.particles[i].active) activeParticles += 1;
    }
    let activeEvents = 0;
    for (let i = 0; i < this.events.length; i += 1) {
      if (this.events[i].active) activeEvents += 1;
    }
    return {
      capacity: this.capacity,
      activeParticles,
      activeEvents,
      maxActiveEvents: this.maxActiveEvents,
      totalSpawns: this.totalSpawns,
      totalRecycled: this.totalRecycled,
      droppedDisabled: this.droppedDisabled,
      enabled: this.isEnabled(),
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.fractureHooks.clear();
    if (this.instancedMesh) {
      this.instancedMesh.parent?.remove(this.instancedMesh);
      if (this.ownsMeshResources) {
        this.instancedMesh.geometry.dispose();
        const mat = this.instancedMesh.material;
        if (Array.isArray(mat)) {
          for (const m of mat) m.dispose();
        } else {
          mat.dispose();
        }
      }
      this.instancedMesh = null;
      this.ownsMeshResources = false;
    }
    this.disposed = true;
  }
}
