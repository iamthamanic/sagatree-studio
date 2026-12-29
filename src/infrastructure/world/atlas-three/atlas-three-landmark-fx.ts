/**
 * atlas-three-landmark-fx — Animated castle/harbor banners (#1429 #17) & selective HDR landmark seams (#1429 #26).
 * Location: src/infrastructure/world/atlas-three/atlas-three-landmark-fx.ts
 *
 * Strictly gated to graphics preset `high` in Nahzoom (off in `balanced` / `lite` / political / indoor):
 *   - Animated Flags/Banners (#17): instanced cloth pennants on capital castle/harbor rings with
 *     vertex-shader sine wind ripple. Strictly zeroes `uWindStrength` under `prefers-reduced-motion`.
 *   - Selective HDR Emissive Seams (#26): fine accent fissures & crystal veins (`toneMapped: false`)
 *     on volcanic (Tomarak/Fusai), frost (Raudanor), and sanctuary capitals, reusing UnrealBloomPass.
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  TERRA_CONA_REALMS,
  TERRA_CONA_WORLD_SCALE,
  findNearestTerraConaDryLand,
  sampleTerraConaReliefElevation,
  terraConaMapX,
  terraConaMapZ,
  type TerraConaStylePackId,
} from '../../../domains/world/terra-cona';
import { detectPrefersReducedMotion } from '../../solavis-engine';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export const ATLAS_FLAG_MAX_SPAN = 260;
export const ATLAS_SEAM_MAX_SPAN = 360;

export type AtlasThreeLandmarkFxSyncParams = {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather: 'clear' | 'rain' | 'storm';
  readonly viewSpan: number;
  readonly elapsedSec: number;
  readonly reducedMotion?: boolean;
};

export function resolveLandmarkFxState(params: AtlasThreeLandmarkFxSyncParams): {
  readonly showFlags: boolean;
  readonly showSeams: boolean;
  readonly windStrength: number;
  readonly seamOpacity: number;
} {
  const baseActive = params.enabled && params.presetId === 'high' && !params.political && !params.indoor;
  const showFlags = baseActive && Number.isFinite(params.viewSpan) && params.viewSpan <= ATLAS_FLAG_MAX_SPAN;
  const showSeams = baseActive && Number.isFinite(params.viewSpan) && params.viewSpan <= ATLAS_SEAM_MAX_SPAN;
  const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
  const weatherBoost = params.weather === 'storm' ? 1.85 : params.weather === 'rain' ? 1.35 : 1.0;
  const windStrength = !showFlags || reduced ? 0 : weatherBoost;
  const seamOpacity = !showSeams
    ? 0
    : params.lightingMode === 'night'
      ? 0.96
      : params.lightingMode === 'evening'
        ? 0.72
        : 0.42;
  return { showFlags, showSeams, windStrength, seamOpacity };
}

function bannerHexForStyle(style: TerraConaStylePackId): number {
  switch (style) {
    case 'desert-gulf': return 0xb84a2a;
    case 'nordic-lakes': return 0x1e5c78;
    case 'japan-harbor': return 0xa82e4a;
    case 'port-harbor': return 0x0e6d80;
    case 'elven-paris': return 0x2f5f73;
    case 'orkland': return 0x8f2418;
    case 'mediterranean': return 0xb36426;
    case 'steppe-slavic': return 0x6b3a4f;
    case 'latam-colonial': return 0xc47e28;
    case 'west-africa': return 0xa64e22;
    case 'euro-canal': return 0x1e4c6b;
    case 'euro-civic':
    default: return 0x8c2f39;
  }
}

type SeamSpec = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly rotY: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
};

function buildSeamSpecs(): SeamSpec[] {
  const s = TERRA_CONA_WORLD_SCALE;
  const out: SeamSpec[] = [];
  const pushCluster = (
    cx: number,
    cz: number,
    count: number,
    spread: number,
    r: number,
    g: number,
    b: number,
    tall: boolean,
  ): void => {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + cx * 0.017;
      const dist = spread * (0.28 + ((i * 41) % 100) / 145);
      const x = cx + Math.cos(a) * dist;
      const z = cz + Math.sin(a) * dist;
      const wy = Math.max(1.0, sampleTerraConaReliefElevation(x, z));
      out.push({
        x,
        y: wy + (tall ? 1.8 : 0.45),
        z,
        sx: tall ? 0.28 : 0.34,
        sy: tall ? 3.8 + (i % 3) * 1.4 : 0.24,
        sz: tall ? 0.28 : 4.2 + (i % 3) * 1.8,
        rotY: a + (i % 2) * 0.6,
        r,
        g,
        b,
      });
    }
  };

  // Volcanic caldera magma fissure seams (Tomarak & Fusai)
  pushCluster(terraConaMapX(670), terraConaMapZ(362), 12, 42 * s, 2.4, 0.62, 0.18, false);
  pushCluster(FUSAI_VOLCANO_CENTER_X, FUSAI_VOLCANO_CENTER_Z, 6, 18 * s, 2.3, 0.56, 0.16, false);

  // Frost citadel glacial crystal veins (Raudanor / Alpalan peaks)
  pushCluster(terraConaMapX(243.9), terraConaMapZ(173.5), 6, 18 * s, 0.65, 1.45, 2.35, true);
  pushCluster(terraConaMapX(195), terraConaMapZ(225), 6, 24 * s, 0.62, 1.38, 2.25, true);

  // Sanctuary / arcane crystal seam accents (Palier, Al-Dakar, Lanthir)
  const arcaneCaps = [
    [terraConaMapX(214.7), terraConaMapZ(659.3)],
    [terraConaMapX(781.0), terraConaMapZ(728.6)],
    [terraConaMapX(688.2), terraConaMapZ(173.4)],
  ] as const;
  for (const [ax, az] of arcaneCaps) {
    pushCluster(ax, az, 4, 15 * s, 1.95, 1.45, 0.55, true);
  }
  return out;
}

export class AtlasThreeLandmarkFx {
  readonly group = new THREE.Group();
  readonly poles: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  readonly banners: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly seams: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;

  private readonly windTimeUniform = { value: 0 };
  private readonly windStrengthUniform = { value: 1 };
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-landmark-fx';
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const flagPlacements: Array<{ x: number; y: number; z: number; yaw: number; hex: number; phase: number }> = [];
    for (const realm of TERRA_CONA_REALMS) {
      const dry = findNearestTerraConaDryLand(realm.capitalX, realm.capitalY);
      const count = 4;
      const radius = Math.max(4.5, realm.cityRadiusWu * 0.34);
      const hex = bannerHexForStyle(realm.stylePack);
      for (let i = 0; i < count; i += 1) {
        const ang = (i / count) * Math.PI * 2 + realm.id * 0.53;
        let placed = false;
        for (const rScale of [1.0, 0.72, 0.45, 0.25]) {
          const r = radius * rScale;
          const fx = dry.x + Math.cos(ang) * r;
          const fz = dry.z + Math.sin(ang) * r;
          const fy = sampleTerraConaReliefElevation(fx, fz);
          if (Number.isFinite(fy) && fy > 0.15) {
            flagPlacements.push({
              x: fx,
              y: fy,
              z: fz,
              yaw: ang + Math.PI * 0.35,
              hex,
              phase: (realm.id * 1.3 + i * 1.9) % (Math.PI * 2),
            });
            placed = true;
            break;
          }
        }
        if (!placed) continue;
      }
    }

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6);
    poleGeo.translate(0, 1.6, 0);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b3530,
      roughness: 0.72,
      metalness: 0.35,
    });
    this.poles = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, flagPlacements.length));
    this.poles.name = 'atlas3:capital-flag-poles';
    this.poles.frustumCulled = false;

    const bannerGeo = new THREE.PlaneGeometry(1.35, 0.62, 6, 2);
    bannerGeo.translate(0.675, 2.75, 0);
    const phases = new Float32Array(Math.max(1, flagPlacements.length));
    flagPlacements.forEach((f, i) => {
      phases[i] = f.phase;
    });
    bannerGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    bannerMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windTimeUniform;
      shader.uniforms.uWindStrength = this.windStrengthUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aPhase;
uniform float uWindTime;
uniform float uWindStrength;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float flagPin = clamp(position.x / 1.35, 0.0, 1.0);
transformed.z += sin(position.x * 5.2 - uWindTime * 3.8 + aPhase) * 0.16 * flagPin * uWindStrength;
transformed.y += cos(position.x * 3.4 - uWindTime * 2.9 + aPhase) * 0.045 * flagPin * uWindStrength;`,
        );
    };
    bannerMat.customProgramCacheKey = () => 'atlas-landmark-flag-wind-v1';

    this.banners = new THREE.InstancedMesh(bannerGeo, bannerMat, Math.max(1, flagPlacements.length));
    this.banners.name = 'atlas3:capital-banners';
    this.banners.frustumCulled = false;

    flagPlacements.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.poles.setMatrixAt(i, dummy.matrix);
      this.banners.setMatrixAt(i, dummy.matrix);
      color.setHex(f.hex);
      this.banners.setColorAt(i, color);
    });
    this.poles.instanceMatrix.needsUpdate = true;
    this.banners.instanceMatrix.needsUpdate = true;
    if (this.banners.instanceColor) this.banners.instanceColor.needsUpdate = true;

    const seamSpecs = buildSeamSpecs();
    const seamGeo = new THREE.BoxGeometry(1, 1, 1);
    const seamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.seams = new THREE.InstancedMesh(seamGeo, seamMat, Math.max(1, seamSpecs.length));
    this.seams.name = 'atlas3:landmark-hdr-seams';
    this.seams.frustumCulled = false;
    this.seams.renderOrder = 7;

    seamSpecs.forEach((sp, i) => {
      dummy.position.set(sp.x, sp.y, sp.z);
      dummy.rotation.set(0, sp.rotY, 0);
      dummy.scale.set(sp.sx, sp.sy, sp.sz);
      dummy.updateMatrix();
      this.seams.setMatrixAt(i, dummy.matrix);
      color.setRGB(sp.r, sp.g, sp.b);
      this.seams.setColorAt(i, color);
    });
    this.seams.instanceMatrix.needsUpdate = true;
    if (this.seams.instanceColor) this.seams.instanceColor.needsUpdate = true;

    this.poles.visible = false;
    this.banners.visible = false;
    this.seams.visible = false;
    this.group.add(this.poles, this.banners, this.seams);
  }

  getWindStrength(): number {
    return this.windStrengthUniform.value;
  }

  sync(params: AtlasThreeLandmarkFxSyncParams): void {
    if (this.disposed) return;
    const state = resolveLandmarkFxState(params);
    this.poles.visible = state.showFlags;
    this.banners.visible = state.showFlags;
    this.seams.visible = state.showSeams;
    this.group.visible = state.showFlags || state.showSeams;

    this.windStrengthUniform.value = state.windStrength;
    this.windTimeUniform.value = state.windStrength > 0 ? params.elapsedSec : 0;

    if (state.showSeams) {
      const pulse = params.reducedMotion ? 1.0 : 0.86 + 0.14 * Math.sin(params.elapsedSec * 2.2);
      this.seams.material.opacity = state.seamOpacity * pulse;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.poles, this.banners, this.seams);
    this.poles.dispose();
    this.poles.geometry.dispose();
    this.poles.material.dispose();
    this.banners.dispose();
    this.banners.geometry.dispose();
    this.banners.material.dispose();
    this.seams.dispose();
    this.seams.geometry.dispose();
    this.seams.material.dispose();
  }
}
