/**
 * atlas-three-terra-cona-world-foliage — Thin Terra Cona adapter binding continental
 * canopy density, road/water/settlement/farmland exclusions, and near-zoom ground tufts
 * onto Solavis Engine (`SolavisWorldImpostorForest` + `SolavisWorldFocusRug`).
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts
 *
 * ZERO raw Three.js geometry/material constructors (strict Solavis-Only Rule).
 */
import type * as THREE from 'three';
import {
  queryNearestWorldRoad,
  sampleForestCanopyDensity,
  type WorldRoadNetwork,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_RELIEF_WORLD_EXTENT,
  TERRA_CONA_WORLD_SCALE,
  getTerraConaEcologyExclusions,
  getTerraConaWorldRoadNetwork,
  isInTerraConaWaterOrBuffer,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaReliefElevation,
} from '../../../domains/world/terra-cona';
import {
  SOLAVIS_WORLD_IMPOSTOR_CAPS,
  SolavisWorldFocusRug,
  SolavisWorldImpostorForest,
  detectPrefersReducedMotion,
  type SolavisFocusRugPointSample,
  type SolavisFocusRugStats,
  type SolavisImpostorTreeSample,
  type SolavisQualityTier,
  type SolavisWorldImpostorStats,
} from '../../solavis-engine';

const IMPOSTOR_TINT_BY_KIND: Readonly<Record<number, number>> = {
  1: 0x5c8c42, // meadow grove oak (matched to sunlit 3D crowns)
  2: 0x3f7035, // deep forest canopy
  5: 0x587246, // marsh willow/cypress
  6: 0x6b7f48, // steppe pine
};

const FOCUS_RUG_TINT_BY_BIOME: Readonly<Record<number, number>> = {
  1: 0x5d8237, // meadow grass
  2: 0x3d6328, // forest fern/moss
  3: 0x8f7d47, // dry steppe tuft
  4: 0x677255, // alpine grass
  5: 0x5e703c, // marsh reed
  6: 0x7c8442, // dry plains grass
  7: 0x86958e, // frost lichen
};

export const BIOME_GROUND_BOUNCE_TINTS: Readonly<Record<number, string>> = {
  1: '#6e874a',
  2: '#3f5a30',
  3: '#c29f66',
  4: '#7d8287',
  5: '#526245',
  6: '#9e8855',
  7: '#b7c8d6',
};

function hash2d(ix: number, iz: number, salt: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function isInsideFarmlandPatch(
  network: WorldRoadNetwork,
  x: number,
  z: number,
): boolean {
  const farmlands = network.farmlands;
  for (let i = 0; i < farmlands.length; i += 1) {
    const f = farmlands[i]!;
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

function isExcludedPoint(
  x: number,
  z: number,
  exclusions: ReturnType<typeof getTerraConaEcologyExclusions>,
  network: WorldRoadNetwork,
  roadPad: number,
): boolean {
  for (let i = 0; i < exclusions.length; i += 1) {
    const ex = exclusions[i]!;
    const dx = x - ex.x;
    const dz = z - ex.z;
    if (dx * dx + dz * dz < ex.radiusWu * ex.radiusWu) return true;
  }
  if (isInsideFarmlandPatch(network, x, z)) return true;
  const hit = queryNearestWorldRoad(network, x, z);
  return hit.distance < hit.halfWidth + roadPad;
}

function sampleSlope(
  x: number,
  z: number,
  sampleY: (x: number, z: number) => number = sampleTerraConaReliefElevation,
  eps = 2.0,
): number {
  const dx = (sampleY(x + eps, z) - sampleY(x - eps, z)) / (2 * eps);
  const dz = (sampleY(x, z + eps) - sampleY(x, z - eps)) / (2 * eps);
  return Math.hypot(dx, dz);
}

let cachedDefaultContinentalImpostors: readonly SolavisImpostorTreeSample[] | null = null;

function buildContinentalImpostorSamples(
  sampleY: (x: number, z: number) => number = sampleTerraConaReliefElevation,
  useDefaultCache = sampleY === sampleTerraConaReliefElevation,
): readonly SolavisImpostorTreeSample[] {
  if (useDefaultCache && cachedDefaultContinentalImpostors) {
    return cachedDefaultContinentalImpostors;
  }
  const exclusions = getTerraConaEcologyExclusions();
  const network = getTerraConaWorldRoadNetwork();
  const step = 7.5;
  const extent = TERRA_CONA_RELIEF_WORLD_EXTENT;
  const samples: SolavisImpostorTreeSample[] = [];
  const cap = SOLAVIS_WORLD_IMPOSTOR_CAPS.high;

  for (let gz = 2; gz * step < extent - 24 && samples.length < cap; gz += 1) {
    for (let gx = 2; gx * step < extent - 24 && samples.length < cap; gx += 1) {
      const wx = (gx + hash2d(gx, gz, 11)) * step;
      const wz = (gz + hash2d(gx, gz, 23)) * step;
      const biome = sampleTerraConaCanonicalBiomeCode(wx, wz);
      const density = sampleForestCanopyDensity(wx, wz, biome);
      if (density < 0.28) continue;
      if (hash2d(gx, gz, 37) > density * 0.92) continue;

      const elev = sampleY(wx, wz);
      if (elev < 0.75 || elev > 18.5) continue;
      if (isInTerraConaWaterOrBuffer(wx, wz, 2.6)) continue;
      if (sampleSlope(wx, wz, sampleY) > 0.34) continue;
      if (isExcludedPoint(wx, wz, exclusions, network, 1.85)) continue;

      const scale = density > 0.62 ? 1.35 + hash2d(gx, gz, 53) * 0.75 : 0.72 + hash2d(gx, gz, 53) * 0.52;
      samples.push({
        x: Math.round(wx * 100) / 100,
        y: Math.round(elev * 100) / 100,
        z: Math.round(wz * 100) / 100,
        scale: Math.round(scale * 100) / 100,
        yawRad: Math.round(hash2d(gx, gz, 71) * Math.PI * 200) / 100,
        tintHex: IMPOSTOR_TINT_BY_KIND[biome] ?? 0x356129,
      });
    }
  }

  if (useDefaultCache) {
    cachedDefaultContinentalImpostors = samples;
  }
  return samples;
}

export function resolveTerraConaGroundBounceTint(focusX: number, focusZ: number): string {
  if (sampleTerraConaReliefElevation(focusX, focusZ) <= 0) {
    return '#26495c'; // Open ocean bounce tint
  }
  const biome = sampleTerraConaCanonicalBiomeCode(focusX, focusZ);
  return BIOME_GROUND_BOUNCE_TINTS[biome] ?? '#6e874a';
}

export type MountedForestBubbleState = {
  readonly active: boolean;
  readonly centerX: number;
  readonly centerZ: number;
  readonly innerR: number;
  readonly outerR: number;
};

export type TerraConaWorldFoliageSyncInput = {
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
  readonly mountedForestBubble?: MountedForestBubbleState | null;
};

export class AtlasThreeTerraConaWorldFoliage {
  readonly impostors = new SolavisWorldImpostorForest('atlas3:terra-cona-impostor-forest');
  readonly focusRug = new SolavisWorldFocusRug('atlas3:terra-cona-focus-rug');
  private readonly exclusions = getTerraConaEcologyExclusions();
  private readonly network = getTerraConaWorldRoadNetwork();
  private lastImpostorTier: SolavisQualityTier | null = null;
  private lastImpostorRevKey: string | null = null;
  private lastReducedMotion = false;
  private cachedImpostorSamples: readonly SolavisImpostorTreeSample[] | null = null;
  private externalImpostorOverride = false;
  private externalGrassOverride = false;
  private disposed = false;

  getCachedImpostorSamples(): readonly SolavisImpostorTreeSample[] {
    return this.cachedImpostorSamples ?? [];
  }

  setExternalImpostorOverride(active: boolean): void {
    this.externalImpostorOverride = active;
    if (active) this.impostors.setVisible(false);
  }

  setExternalGrassOverride(active: boolean): void {
    this.externalGrassOverride = active;
    if (active) this.focusRug.setVisible(false);
  }

  attachToScene(scene: THREE.Scene): void {
    scene.add(this.impostors.group, this.focusRug.group);
  }

  detachFromScene(scene: THREE.Scene): void {
    scene.remove(this.impostors.group, this.focusRug.group);
  }

  sync(input: TerraConaWorldFoliageSyncInput): void {
    if (this.disposed) return;
    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const revKey = input.terrainRevKey ?? '';
    const useDefaultCache = revKey === '' && input.sampleGroundY === undefined;
    // Keep continental sample cache warm even in top-down when external octahedral impostors consume it
    if (
      input.enabled &&
      !input.political &&
      !input.indoor &&
      (this.lastImpostorRevKey !== revKey || !this.cachedImpostorSamples)
    ) {
      this.cachedImpostorSamples = buildContinentalImpostorSamples(sampleY, useDefaultCache);
      this.lastImpostorRevKey = revKey;
      this.lastImpostorTier = null;
    }
    // Hide legacy vertical crossed impostors in political, indoor, straight top-down, or when octahedral takes over
    const showImpostors = input.enabled && !input.political && !input.indoor && !input.topDown;
    if (!showImpostors) {
      this.impostors.setVisible(false);
      this.focusRug.setVisible(false);
      return;
    }
    if (this.lastImpostorTier !== input.qualityTier) {
      const cap = SOLAVIS_WORLD_IMPOSTOR_CAPS[input.qualityTier];
      this.impostors.setInstances(this.cachedImpostorSamples ?? [], cap);
      this.lastImpostorTier = input.qualityTier;
    }

    // Drive Bubble cutout directly from the currently mounted 3D forest state (no bald ring / lag).
    const bubble = input.mountedForestBubble;
    if (bubble && bubble.active) {
      this.impostors.updateBubble(bubble.centerX, bubble.centerZ, bubble.innerR, bubble.outerR, 1.0);
    } else if (bubble === undefined && input.viewSpan < 420 * TERRA_CONA_WORLD_SCALE) {
      const reach = Math.min(280, Math.max(105, input.viewSpan * 0.96));
      this.impostors.updateBubble(input.focusX, input.focusZ, reach * 0.72, reach * 0.98, 1.0);
    } else {
      this.impostors.updateBubble(0, 0, 0, 0, 1.0);
    }
    this.impostors.setVisible(!this.externalImpostorOverride);

    const reducedMotion = detectPrefersReducedMotion();
    this.lastReducedMotion = reducedMotion;
    this.focusRug.updateTime(input.elapsedSec, reducedMotion);
    if (this.externalGrassOverride) {
      this.focusRug.setVisible(false);
      return;
    }
    this.focusRug.sync({
      cameraX: input.focusX,
      cameraZ: input.focusZ,
      span: input.viewSpan,
      qualityTier: input.qualityTier,
      enabled: !input.topDown && !input.political && !input.indoor,
      revisionKey: revKey,
      samplePoint: (wx: number, wz: number): SolavisFocusRugPointSample | null => {
        const elev = sampleY(wx, wz);
        if (elev < 0.75 || elev > 18.5) return null;
        if (isInTerraConaWaterOrBuffer(wx, wz, 2.5)) return null;
        const biome = sampleTerraConaCanonicalBiomeCode(wx, wz);
        if (biome === 3 || biome === 7) return null;
        if (sampleSlope(wx, wz, sampleY) > 0.34) return null;
        if (isExcludedPoint(wx, wz, this.exclusions, this.network, 2.0)) return null;
        return {
          y: elev,
          scale: biome === 5 ? 1.25 : 0.92,
          tintHex: FOCUS_RUG_TINT_BY_BIOME[biome] ?? 0x5d8237,
          allowed: true,
        };
      },
    });
  }

  handleContextLost(): void {
    this.impostors.handleContextLost();
    this.focusRug.handleContextLost();
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    this.lastImpostorTier = null;
    this.impostors.handleContextRestored();
    this.focusRug.handleContextRestored();
  }

  hasActiveWindAnimation(): boolean {
    if (this.disposed || this.lastReducedMotion) return false;
    const stats = this.focusRug.getStats();
    return stats.visible && stats.count > 0 && stats.windStrength > 0;
  }

  getStats(): {
    readonly impostors: SolavisWorldImpostorStats;
    readonly focusRug: SolavisFocusRugStats;
  } {
    return {
      impostors: this.impostors.getStats(),
      focusRug: this.focusRug.getStats(),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cachedImpostorSamples = null;
    this.lastImpostorRevKey = null;
    this.impostors.dispose();
    this.focusRug.dispose();
  }
}

export { buildContinentalImpostorSamples as __testOnlyBuildTerraConaImpostors };
