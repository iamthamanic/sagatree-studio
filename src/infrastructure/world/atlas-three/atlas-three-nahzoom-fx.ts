/**
 * atlas-three-nahzoom-fx — Storm cloud sky canopy (#1429 #18) & pooled local Nahzoom particles (#1429 #19).
 * Location: src/infrastructure/world/atlas-three/atlas-three-nahzoom-fx.ts
 *
 * Strictly gated to graphics preset `high` (completely off in `balanced` / `lite` / political / indoor):
 *   - Storm Cloud Dome (#18): non-occluding upper-hemisphere FBM cloud canopy during `rain` / `storm`.
 *   - Local Nahzoom Particles (#19): zero-per-frame-alloc pooled `THREE.Points` emitting:
 *       * Tomarak / Fusai forge & volcano HDR embers (catches selective UnrealBloomPass),
 *       * alpine / northern snow crystals over high ridges & Raudanor / Nordgrat,
 *       * coastal / cliff sea-spray wisps along low shorelines.
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  TERRA_CONA_WORLD_SCALE,
  sampleTerraConaReliefElevation,
  terraConaMapX,
  terraConaMapZ,
} from '../../../domains/world/terra-cona';
import { detectPrefersReducedMotion } from '../../solavis-engine';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export const ATLAS_NAHZ_PARTICLE_MAX_SPAN = 260;
const MAX_PARTICLES = 180;
const STORM_DOME_RADIUS = 18500;

export type AtlasThreeNahzoomParticleKind = 'none' | 'ember' | 'snow' | 'spray';

export type AtlasThreeNahzoomFxSyncParams = {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly weather: 'clear' | 'rain' | 'storm';
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
  readonly elapsedSec: number;
  readonly reducedMotion?: boolean;
};

export function resolveStormCloudVisibility(params: {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly weather: 'clear' | 'rain' | 'storm';
}): boolean {
  return (
    params.enabled &&
    params.presetId === 'high' &&
    !params.political &&
    !params.indoor &&
    !params.topDown &&
    (params.weather === 'rain' || params.weather === 'storm')
  );
}

export function resolveNahzoomParticleBudget(params: {
  readonly enabled: boolean;
  readonly presetId: AtlasGraphicsPresetId;
  readonly political: boolean;
  readonly indoor: boolean;
  readonly topDown: boolean;
  readonly viewSpan: number;
  readonly focusX: number;
  readonly focusZ: number;
}): { readonly count: number; readonly kind: AtlasThreeNahzoomParticleKind } {
  if (
    !params.enabled ||
    params.presetId !== 'high' ||
    params.political ||
    params.indoor ||
    params.topDown ||
    !Number.isFinite(params.viewSpan) ||
    params.viewSpan > ATLAS_NAHZ_PARTICLE_MAX_SPAN
  ) {
    return { count: 0, kind: 'none' };
  }
  const s = TERRA_CONA_WORLD_SCALE;
  const dTomarak = Math.hypot(params.focusX - terraConaMapX(670), params.focusZ - terraConaMapZ(362));
  const dFusai = Math.hypot(params.focusX - FUSAI_VOLCANO_CENTER_X, params.focusZ - FUSAI_VOLCANO_CENTER_Z);
  const fade = Math.max(0.25, Math.min(1, (ATLAS_NAHZ_PARTICLE_MAX_SPAN - params.viewSpan) / 140));
  if (dTomarak <= 155 * s || dFusai <= 70 * s) {
    return { count: Math.round(MAX_PARTICLES * fade), kind: 'ember' };
  }
  const focusY = sampleTerraConaReliefElevation(params.focusX, params.focusZ);
  if (focusY > 15 || params.focusZ < terraConaMapZ(440)) {
    return { count: Math.round(MAX_PARTICLES * 0.9 * fade), kind: 'snow' };
  }
  if (focusY >= -1.0 && focusY <= 4.2) {
    return { count: Math.round(MAX_PARTICLES * 0.65 * fade), kind: 'spray' };
  }
  return { count: 0, kind: 'none' };
}

const STORM_VERT = /* glsl */ `
varying vec3 vLocalDir;
void main() {
  vLocalDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STORM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uStormIntensity;
uniform vec3 uCloudColor;
uniform vec3 uCloudHighlight;
varying vec3 vLocalDir;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);
float fbm2(vec2 p) {
  float v = 0.56 * vnoise(p);
  p = ROT * p * 2.13 + vec2(7.3, -4.1);
  v += 0.30 * vnoise(p);
  p = ROT * p * 2.07 + vec2(-3.2, 9.7);
  v += 0.14 * vnoise(p);
  return v;
}

void main() {
  float elev = clamp(vLocalDir.y, 0.0, 1.0);
  vec2 uv = vLocalDir.xz / max(0.32, elev + 0.22);
  vec2 drift = vec2(uTime * 0.045, uTime * 0.022);
  float n1 = fbm2(uv * 1.45 + drift);
  float n2 = fbm2(uv * 2.85 - drift * 0.65 + vec2(4.2, -1.9));
  float billow = smoothstep(0.28, 0.78, n1 * 0.68 + n2 * 0.32);
  float horizonFade = smoothstep(0.05, 0.34, elev);
  float zenithFade = 1.0 - smoothstep(0.90, 1.0, elev) * 0.18;
  float alpha = billow * horizonFade * zenithFade * (0.34 + uStormIntensity * 0.38);
  vec3 col = mix(uCloudColor, uCloudHighlight, smoothstep(0.42, 0.85, n2));
  gl_FragColor = vec4(col, alpha);
}
`;

const PARTICLE_VERT = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * (260.0 / max(10.0, -mvPosition.z)), 1.5, 16.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const PARTICLE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = dot(d, d) * 4.0;
  if (r > 1.0) discard;
  float soft = (1.0 - r);
  soft *= soft;
  gl_FragColor = vec4(vColor, vAlpha * soft);
}
`;

export class AtlasThreeNahzoomFx {
  readonly group = new THREE.Group();
  readonly stormDome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly particles: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly seeds = new Float32Array(MAX_PARTICLES * 4);
  private readonly offsets = new Float32Array(MAX_PARTICLES * 2);
  private activeKind: AtlasThreeNahzoomParticleKind = 'none';
  private lastAnchorX = Number.NaN;
  private lastAnchorZ = Number.NaN;
  private lastElapsed = 0;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-nahzoom-fx';

    const domeGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.49);
    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStormIntensity: { value: 0.6 },
        uCloudColor: { value: new THREE.Color('#2d3744') },
        uCloudHighlight: { value: new THREE.Color('#7a8797') },
      },
      vertexShader: STORM_VERT,
      fragmentShader: STORM_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    this.stormDome = new THREE.Mesh(domeGeo, domeMat);
    this.stormDome.name = 'atlas3:storm-cloud-dome';
    this.stormDome.frustumCulled = false;
    // Right after skyDome (-10) and strictly before infiniteOcean (1), terrain, and cities.
    this.stormDome.renderOrder = -9;
    this.stormDome.visible = false;

    const positions = new Float32Array(MAX_PARTICLES * 3);
    const colors = new Float32Array(MAX_PARTICLES * 3);
    const sizes = new Float32Array(MAX_PARTICLES);
    const alphas = new Float32Array(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const a = i * 2.3999632297;
      const r = Math.sqrt((i + 0.5) / MAX_PARTICLES);
      this.offsets[i * 2] = Math.cos(a) * r;
      this.offsets[i * 2 + 1] = Math.sin(a) * r;
      this.seeds[i * 4] = ((i * 73) % 997) / 997;
      this.seeds[i * 4 + 1] = ((i * 191) % 997) / 997;
      this.seeds[i * 4 + 2] = ((i * 313) % 997) / 997;
      this.seeds[i * 4 + 3] = ((i * 457) % 997) / 997;
    }

    const pGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.colAttr = new THREE.BufferAttribute(colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1);
    pGeo.setAttribute('position', this.posAttr);
    pGeo.setAttribute('aColor', this.colAttr);
    pGeo.setAttribute('aSize', this.sizeAttr);
    pGeo.setAttribute('aAlpha', this.alphaAttr);
    pGeo.setDrawRange(0, 0);

    const pMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.particles = new THREE.Points(pGeo, pMat);
    this.particles.name = 'atlas3:nahzoom-local-particles';
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 8;
    this.particles.visible = false;

    this.group.add(this.stormDome, this.particles);
  }

  private updateStormDome(params: AtlasThreeNahzoomFxSyncParams, reduced: boolean): void {
    const show = resolveStormCloudVisibility(params);
    this.stormDome.visible = show;
    if (!show) return;
    const u = this.stormDome.material.uniforms;
    const isStorm = params.weather === 'storm';
    this.stormDome.position.set(params.focusX, 0, params.focusZ);
    this.stormDome.scale.setScalar(STORM_DOME_RADIUS);
    if (u.uTime) u.uTime.value = reduced ? 0 : params.elapsedSec;
    if (u.uStormIntensity) u.uStormIntensity.value = isStorm ? 1.0 : 0.45;
    if (u.uCloudColor?.value instanceof THREE.Color && u.uCloudHighlight?.value instanceof THREE.Color) {
      if (params.lightingMode === 'night') {
        u.uCloudColor.value.set('#0f1622');
        u.uCloudHighlight.value.set('#28364a');
      } else if (params.lightingMode === 'evening') {
        u.uCloudColor.value.set('#2d2934');
        u.uCloudHighlight.value.set('#806658');
      } else {
        u.uCloudColor.value.set(isStorm ? '#26303d' : '#4a5869');
        u.uCloudHighlight.value.set(isStorm ? '#657384' : '#9aa8b8');
      }
    }
  }

  private updateParticles(params: AtlasThreeNahzoomFxSyncParams, reduced: boolean): void {
    const budget = resolveNahzoomParticleBudget(params);
    const show = budget.count > 0 && budget.kind !== 'none';
    this.particles.visible = show;
    if (!show) {
      this.particles.geometry.setDrawRange(0, 0);
      this.activeKind = 'none';
      return;
    }

    const pos = this.posAttr.array as Float32Array;
    const col = this.colAttr.array as Float32Array;
    const size = this.sizeAttr.array as Float32Array;
    const alpha = this.alphaAttr.array as Float32Array;
    const spread = Math.max(40, Math.min(180, params.viewSpan * 0.72));
    const t = reduced ? 0 : params.elapsedSec;
    const kindChanged = budget.kind !== this.activeKind;
    const anchorMoved =
      !Number.isFinite(this.lastAnchorX) ||
      Math.hypot(params.focusX - this.lastAnchorX, params.focusZ - this.lastAnchorZ) > spread * 0.25;

    if (kindChanged || anchorMoved || Math.abs(t - this.lastElapsed) > 0.0001 || reduced) {
      const baseElev = Math.max(0.2, sampleTerraConaReliefElevation(params.focusX, params.focusZ));
      for (let i = 0; i < budget.count; i += 1) {
        const s0 = this.seeds[i * 4]!;
        const s1 = this.seeds[i * 4 + 1]!;
        const s2 = this.seeds[i * 4 + 2]!;
        const s3 = this.seeds[i * 4 + 3]!;
        const ox = this.offsets[i * 2]! * spread;
        const oz = this.offsets[i * 2 + 1]! * spread;
        let px = params.focusX + ox;
        let pz = params.focusZ + oz;
        let py = baseElev;
        if (budget.kind === 'ember') {
          const cycle = (t * (0.14 + s0 * 0.16) + s1) % 1;
          px += Math.sin(t * 0.9 + s2 * 12.0) * (2.5 + s3 * 3.0);
          pz += Math.cos(t * 0.7 + s0 * 9.0) * (2.5 + s3 * 3.0);
          py = baseElev + 1.5 + cycle * 26.0;
          col[i * 3] = 2.15;
          col[i * 3 + 1] = 0.62 + (1 - cycle) * 0.35;
          col[i * 3 + 2] = 0.16;
          size[i] = 2.0 + s2 * 2.4;
          alpha[i] = Math.sin(cycle * Math.PI) * 0.85;
        } else if (budget.kind === 'snow') {
          const cycle = (t * (0.10 + s0 * 0.08) + s1) % 1;
          px += Math.sin(t * 0.55 + s2 * 10.0) * 4.5;
          pz += Math.cos(t * 0.42 + s3 * 8.0) * 3.5;
          py = baseElev + 28.0 * (1 - cycle) + 0.5;
          col[i * 3] = 0.88;
          col[i * 3 + 1] = 0.93;
          col[i * 3 + 2] = 1.0;
          size[i] = 1.6 + s2 * 1.8;
          alpha[i] = Math.sin(cycle * Math.PI) * 0.55;
        } else {
          const cycle = (t * (0.16 + s0 * 0.12) + s1) % 1;
          px += Math.sin(t * 0.6 + s2 * 6.0) * 2.8;
          pz += Math.cos(t * 0.5 + s3 * 6.0) * 2.8;
          py = 0.35 + cycle * 4.2;
          col[i * 3] = 0.72;
          col[i * 3 + 1] = 0.86;
          col[i * 3 + 2] = 0.94;
          size[i] = 2.6 + s2 * 2.4;
          alpha[i] = Math.sin(cycle * Math.PI) * 0.34;
        }
        pos[i * 3] = px;
        pos[i * 3 + 1] = py;
        pos[i * 3 + 2] = pz;
      }
      this.posAttr.needsUpdate = true;
      if (kindChanged) {
        this.colAttr.needsUpdate = true;
        this.sizeAttr.needsUpdate = true;
      }
      this.alphaAttr.needsUpdate = true;
      this.activeKind = budget.kind;
      this.lastAnchorX = params.focusX;
      this.lastAnchorZ = params.focusZ;
      this.lastElapsed = t;
    }
    this.particles.geometry.setDrawRange(0, budget.count);
  }

  sync(params: AtlasThreeNahzoomFxSyncParams): void {
    if (this.disposed) return;
    const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
    this.updateStormDome(params, reduced);
    this.updateParticles(params, reduced);
    this.group.visible = this.stormDome.visible || this.particles.visible;
  }

  handleContextLost(): void {
    this.lastAnchorX = Number.NaN;
    this.lastAnchorZ = Number.NaN;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.stormDome, this.particles);
    this.stormDome.geometry.dispose();
    this.stormDome.material.dispose();
    this.particles.geometry.dispose();
    this.particles.material.dispose();
  }
}
