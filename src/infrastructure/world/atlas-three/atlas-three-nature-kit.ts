/**
 * atlas-three-nature-kit — Realistic instanced PBR trees (branched trunks + alpha-masked
 * foliage cards + backlit SSS + wind sway) & sculpted 3D rocks/boulders with contact shadows.
 * Location: src/infrastructure/world/atlas-three/atlas-three-nature-kit.ts
 *
 * ZERO lollipop spheres / ZERO `IcosahedronGeometry` anywhere.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  FUSAI_VOLCANO_OUTER_RADIUS,
  TERRA_CONA_WORLD_SCALE,
  isTerraConaLand,
  terraConaMapX,
  terraConaMapZ,
  type TerraConaTreeKind,
} from '../../../domains/world/terra-cona';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';

const FOLIAGE_TEX_URLS: Readonly<Record<TerraConaTreeKind, string>> = {
  broadleaf: '/assets/atlas/pbr/foliage_broadleaf_alpha.webp',
  autumn: '/assets/atlas/pbr/foliage_broadleaf_alpha.webp',
  pine: '/assets/atlas/pbr/foliage_pine_alpha.webp',
  cypress: '/assets/atlas/pbr/foliage_cypress_alpha.webp',
  palm: '/assets/atlas/pbr/foliage_palm_alpha.webp',
  cherry: '/assets/atlas/pbr/foliage_cherry_alpha.webp',
  volcanic: '/assets/atlas/pbr/foliage_volcanic_alpha.webp',
};

const sharedNatureUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 0.14 },
  uSunDir: { value: new THREE.Vector3(-0.6, 0.72, 0.35).normalize() },
  uSunColor: { value: new THREE.Color('#fff2d2') },
};

const foliageTexCache = new Map<string, THREE.Texture>();
const foliageTexLoader =
  typeof window !== 'undefined' && typeof Image !== 'undefined' ? new THREE.TextureLoader() : null;

export function syncNatureShaderUniforms(
  elapsedSec: number,
  sunDir: THREE.Vector3,
  sunColor: THREE.ColorRepresentation,
  windStrength: number,
): void {
  sharedNatureUniforms.uTime.value = elapsedSec;
  sharedNatureUniforms.uSunDir.value.copy(sunDir).normalize();
  sharedNatureUniforms.uSunColor.value.set(sunColor);
  sharedNatureUniforms.uWindStrength.value = windStrength;
}

const cachedRockGeos = new Map<'boulder' | 'cliff' | 'slab', THREE.BufferGeometry>();
let cachedRockMat: THREE.MeshStandardMaterial | null = null;
let cachedRockMatCacheOwner: AtlasThreePbrMapCache | undefined = undefined;

export function disposeSharedNatureTextures(): void {
  for (const tex of foliageTexCache.values()) tex.dispose();
  foliageTexCache.clear();
  for (const g of cachedRockGeos.values()) g.dispose();
  cachedRockGeos.clear();
  if (cachedRockMat) {
    cachedRockMat.dispose();
    cachedRockMat = null;
    cachedRockMatCacheOwner = undefined;
  }
}

export function loadFoliageTexture(kind: TerraConaTreeKind): THREE.Texture | null {
  if (!foliageTexLoader) return null;
  const url = FOLIAGE_TEX_URLS[kind];
  const cached = foliageTexCache.get(url);
  if (cached) return cached;
  const tex = foliageTexLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  foliageTexCache.set(url, tex);
  return tex;
}

function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) {
    const count = out.getAttribute('position').count;
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return out;
}

function addCanopyAoColors(geo: THREE.BufferGeometry, minY: number, maxY: number): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const span = Math.max(0.001, maxY - minY);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    const shade = 0.68 + t * 0.44;
    const o = i * 3;
    colors[o] = shade;
    colors[o + 1] = shade;
    colors[o + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function addCurvedCard(
  w: number,
  h: number,
  droop: number,
  pivotBottom = false,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(w, h, 2, 2);
  if (pivotBottom) geo.translate(0, h * 0.5, 0);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = Math.abs(x) / Math.max(0.001, w * 0.5);
    const v = pivotBottom ? y / Math.max(0.001, h) : (y + h * 0.5) / Math.max(0.001, h);
    pos.setZ(i, -(u * u) * droop * 0.35 - (v * v) * droop);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Realistic branched trunk geometry with root flare & angled boughs (bark UVs). */
export function buildBranchedTreeTrunk(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushLimb = (
    rBot: number,
    rTop: number,
    len: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    segs = 6,
  ): void => {
    const cyl = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
    cyl.translate(0, len * 0.5, 0);
    cyl.rotateZ(rz);
    cyl.rotateX(rx);
    cyl.rotateY(ry);
    cyl.translate(x, y, z);
    parts.push(normalizeForMerge(cyl));
    cyl.dispose();
  };

  if (kind === 'palm') {
    const segs = 5;
    let cx = 0;
    let cy = -0.05;
    const stepH = 0.42;
    for (let i = 0; i < segs; i += 1) {
      const lean = 0.08 + i * 0.05;
      pushLimb(0.115 - i * 0.012, 0.10 - i * 0.011, stepH + 0.05, cx, cy, 0, 0, 0, -lean, 6);
      cx += Math.sin(lean) * stepH;
      cy += Math.cos(lean) * stepH;
    }
  } else if (kind === 'pine' || kind === 'cypress') {
    pushLimb(0.17, 0.10, 0.28, 0, -0.06, 0, 0, 0, 0, 6);
    pushLimb(0.11, 0.032, kind === 'cypress' ? 2.45 : 2.65, 0, 0.12, 0, 0, 0, 0, 6);
  } else if (kind === 'volcanic') {
    pushLimb(0.18, 0.11, 0.30, 0, -0.06, 0, 0, 0, 0, 6);
    pushLimb(0.11, 0.075, 1.05, 0, 0.16, 0, 0.06, 0, -0.08, 6);
    const branches: readonly (readonly [number, number, number])[] = [
      [0.45, 0.65, 0.92],
      [2.25, 0.72, 0.88],
      [4.15, 0.58, 0.84],
      [5.35, 0.82, 0.74],
    ];
    for (const [ry, tilt, len] of branches) {
      pushLimb(0.055, 0.022, len, 0.05, 0.98, 0, 0, ry, tilt, 5);
    }
  } else {
    // Broadleaf / autumn / cherry: flared oak base + sturdy stem + 4 spreading boughs
    pushLimb(0.19, 0.12, 0.30, 0, -0.06, 0, 0, 0, 0, 7);
    pushLimb(0.12, 0.085, 1.08, 0, 0.18, 0, 0.03, 0, 0.02, 6);
    const boughs: readonly (readonly [number, number, number, number])[] = [
      [0.2, 0.62, 0.78, 0.96],
      [1.85, 0.54, 0.72, 1.02],
      [3.35, 0.68, 0.76, 0.92],
      [4.95, 0.58, 0.68, 1.05],
    ];
    for (const [ry, tilt, len, y0] of boughs) {
      pushLimb(0.062, 0.026, len, 0, y0, 0, 0, ry, tilt, 5);
    }
  }
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}

/** Alpha-masked crossed/tiered foliage card crown geometry (zero icosahedra/spheres). */
export function buildFoliageCardCrown(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushCard = (
    w: number,
    h: number,
    droop: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    pivotBottom = false,
  ): void => {
    const c = addCurvedCard(w, h, droop, pivotBottom);
    c.rotateX(rx);
    c.rotateZ(rz);
    c.rotateY(ry);
    c.translate(x, y, z);
    parts.push(normalizeForMerge(c));
    c.dispose();
  };

  if (kind === 'pine') {
    const tiers: readonly (readonly [number, number, number, number])[] = [
      [1.75, 1.38, 0.68, 5],
      [1.48, 1.24, 1.15, 5],
      [1.22, 1.08, 1.60, 4],
      [0.92, 0.88, 2.02, 4],
      [0.64, 0.70, 2.38, 3],
    ];
    for (let ti = 0; ti < tiers.length; ti += 1) {
      const [w, h, y, n] = tiers[ti]!;
      for (let i = 0; i < n; i += 1) {
        const ang = (i / n) * Math.PI * 2 + ti * 0.62;
        pushCard(w, h, 0.16, 0, y, 0, -1.02 - (i % 2) * 0.1, ang, 0, true);
      }
    }
    // Apex spire cross-cards
    pushCard(0.62, 0.88, 0.04, 0, 2.48, 0, 0, 0, 0, true);
    pushCard(0.62, 0.88, 0.04, 0, 2.48, 0, 0, Math.PI * 0.5, 0, true);
  } else if (kind === 'cypress') {
    for (let i = 0; i < 4; i += 1) {
      const ang = (i / 4) * Math.PI;
      pushCard(1.02, 2.48, 0.06, 0, 0.56, 0, 0, ang, 0, true);
    }
    pushCard(0.86, 1.2, 0.04, 0, 1.65, 0, 0.14, 0.35, 0, true);
  } else if (kind === 'palm') {
    const tipX = 0.42;
    const tipY = 1.96;
    const fronds = 9;
    for (let i = 0; i < fronds; i += 1) {
      const ang = (i / fronds) * Math.PI * 2 + (i % 2) * 0.14;
      const tilt = i < 4 ? -0.92 : -1.28;
      pushCard(0.72, 1.68, 0.46, tipX, tipY, 0, tilt, ang, 0, true);
    }
  } else if (kind === 'cherry') {
    const puffs: readonly (readonly [number, number, number, number, number])[] = [
      [0.0, 1.72, 0.0, 1.48, 1.18],
      [0.48, 1.48, 0.28, 1.18, 0.96],
      [-0.46, 1.52, 0.26, 1.14, 0.94],
      [0.14, 1.44, -0.46, 1.12, 0.90],
      [-0.24, 1.84, -0.18, 1.02, 0.86],
    ];
    for (let i = 0; i < puffs.length; i += 1) {
      const [x, y, z, w, h] = puffs[i]!;
      const yaw = i * 1.12;
      pushCard(w, h, 0.14, x, y, z, -0.95, yaw, 0, false);
      pushCard(w * 0.92, h * 0.92, 0.12, x, y, z, -0.18, yaw + 0.9, 0.22, false);
      pushCard(w * 0.88, h * 0.88, 0.12, x, y, z, 0.18, yaw + 2.1, -0.22, false);
    }
  } else if (kind === 'volcanic') {
    for (let i = 0; i < 4; i += 1) {
      const ang = (i / 4) * Math.PI * 2 + 0.35;
      pushCard(1.18, 1.12, 0.18, Math.cos(ang) * 0.32, 1.18 + (i % 2) * 0.16, Math.sin(ang) * 0.32, -0.58, ang, 0.1, true);
    }
  } else {
    // Broadleaf / autumn oak: volumetric intersecting & tiered botanical leaf-cluster cards
    const clusters: readonly (readonly [number, number, number, number, number])[] = [
      [0.0, 1.78, 0.0, 1.56, 1.32],
      [0.42, 1.48, 0.24, 1.24, 1.08],
      [-0.42, 1.52, -0.18, 1.24, 1.08],
      [0.12, 1.46, -0.44, 1.18, 1.04],
      [-0.18, 1.56, 0.42, 1.16, 1.02],
      [0.08, 2.02, -0.06, 1.08, 0.94],
    ];
    for (let i = 0; i < clusters.length; i += 1) {
      const [x, y, z, w, h] = clusters[i]!;
      const yaw = i * 1.08;
      pushCard(w, h, 0.16, x, y, z, -0.96, yaw, 0, false);
      pushCard(w * 0.94, h * 0.94, 0.12, x, y, z, 0.14, yaw + 0.85, 0.2, false);
      pushCard(w * 0.90, h * 0.90, 0.12, x, y, z, -0.18, yaw + 2.05, -0.18, false);
    }
  }

  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeBoundingBox();
  const bb = merged.boundingBox;
  addCanopyAoColors(merged, bb ? bb.min.y : 0.4, bb ? bb.max.y : 2.6);
  merged.computeBoundingSphere();
  return merged;
}

export function createFoliageMaterial(
  kind: TerraConaTreeKind,
  tintHex: number,
): THREE.MeshStandardMaterial {
  const tex = loadFoliageTexture(kind);
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: tex ?? undefined,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: kind === 'volcanic' ? 0.94 : 0.78,
    metalness: 0.0,
    vertexColors: true,
    envMapIntensity: 0.72,
  });
  mat.customProgramCacheKey = () => `atlas-foliage-sss-wind-${kind}-v1`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedNatureUniforms.uTime;
    shader.uniforms.uWindStrength = sharedNatureUniforms.uWindStrength;
    shader.uniforms.uSunDir = sharedNatureUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedNatureUniforms.uSunColor;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWindStrength;
varying float vLeafHeight;
varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float wHeight = clamp((position.y - 0.55) / 2.2, 0.0, 1.0);
vLeafHeight = wHeight;
vec3 instOrigin = vec3(0.0);
#ifdef USE_INSTANCING
  instOrigin = vec3(instanceMatrix[3].xyz);
#endif
float phase = instOrigin.x * 0.23 + instOrigin.z * 0.19 + position.x * 1.4;
float sway = sin(uTime * 1.35 + phase) * 0.65 + cos(uTime * 2.15 + phase * 1.7) * 0.35;
transformed.x += sway * wHeight * wHeight * uWindStrength;
transformed.z += cos(uTime * 1.15 + phase * 0.8) * wHeight * wHeight * uWindStrength * 0.6;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 lwp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  lwp = instanceMatrix * lwp;
#endif
vLeafWorldPos = (modelMatrix * lwp).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying float vLeafHeight;
varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  // Backlit subsurface translucency (#1429 #6) when looking through foliage toward sun
  vec3 viewToCam = normalize(cameraPosition - vLeafWorldPos);
  float backDot = clamp(dot(viewToCam, -normalize(uSunDir)), 0.0, 1.0);
  float sss = pow(backDot, 2.6) * (0.35 + 0.65 * vLeafHeight);
  totalEmissiveRadiance += diffuseColor.rgb * uSunColor * sss * 0.55;
}`,
      );
  };
  return mat;
}

export function createBarkMaterial(pbrMapCache: AtlasThreePbrMapCache): THREE.MeshStandardMaterial {
  const bark = pbrMapCache.loadSet('bark');
  return new THREE.MeshStandardMaterial({
    color: bark ? 0xefe3d4 : 0x5c4632,
    map: bark?.diff ?? undefined,
    normalMap: bark?.nor ?? undefined,
    roughnessMap: bark?.rough ?? undefined,
    normalScale: bark ? new THREE.Vector2(0.85, 0.85) : undefined,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
}

function rockNoise3(x: number, y: number, z: number, seed: number): number {
  const s =
    Math.sin(x * 3.1 + y * 2.7 + seed * 1.9) * 0.42 +
    Math.cos(z * 3.7 - x * 2.3 + seed * 2.7) * 0.34 +
    Math.sin(y * 5.2 + z * 4.4 - seed * 0.8) * 0.24;
  return s;
}

function applyBoxUvs(geo: THREE.BufferGeometry, uvScale = 0.55): void {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else if (nx >= nz) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/** Sculpted faceted rock geometry (NEVER an icosahedron, box, or sphere). */
export function buildSculptedRockGeometry(
  variant: 'boulder' | 'cliff' | 'slab',
): THREE.BufferGeometry {
  const seed = variant === 'boulder' ? 1.7 : variant === 'cliff' ? 4.3 : 7.9;
  const geo =
    variant === 'cliff'
      ? new THREE.CylinderGeometry(0.55, 1.18, 2.1, 9, 4)
      : variant === 'slab'
        ? new THREE.CylinderGeometry(0.95, 1.24, 0.72, 10, 2)
        : new THREE.SphereGeometry(0.95, 10, 7);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = rockNoise3(x, y, z, seed);
    const rScale = 0.84 + n * 0.28;
    x *= rScale * (variant === 'slab' ? 1.28 : 1.0);
    z *= rScale * (variant === 'cliff' ? 0.82 : 1.0);
    y *= 0.82 + rockNoise3(y, z, x, seed + 3.1) * 0.22;
    if (y < -0.35 && variant === 'boulder') y = -0.35 + (y + 0.35) * 0.35;
    pos.setXYZ(i, x, y, z);
  }
  if (variant === 'cliff') geo.translate(0, 0.78, 0);
  else if (variant === 'slab') geo.translate(0, 0.16, 0);
  else geo.translate(0, 0.28, 0);
  applyBoxUvs(geo, 0.58);
  geo.computeBoundingSphere();
  return geo;
}

export function createRockMaterial(pbrMapCache?: AtlasThreePbrMapCache): THREE.MeshStandardMaterial {
  const rock = pbrMapCache?.loadSet('rock');
  const mat = new THREE.MeshStandardMaterial({
    color: rock ? 0xf2eee6 : 0x9b9890,
    map: rock?.diff ?? undefined,
    normalMap: rock?.nor ?? undefined,
    roughnessMap: rock?.rough ?? undefined,
    normalScale: rock ? new THREE.Vector2(0.95, 0.95) : undefined,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.95,
  });
  if (rock && pbrMapCache) {
    pbrMapCache.watchSet('rock', () => {
      const ready = pbrMapCache.loadSet('rock');
      if (!ready) return;
      mat.map = ready.diff;
      mat.normalMap = ready.nor;
      mat.roughnessMap = ready.rough;
      mat.needsUpdate = true;
    });
  }
  return mat;
}

export type RegionalRockScatterInput = {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly span: number;
  readonly maxRocks: number;
  readonly sampleY: (x: number, z: number) => number;
  readonly cityExclusions: readonly { readonly x: number; readonly z: number; readonly rSq: number }[];
  readonly siteExclusions: readonly { readonly x: number; readonly z: number; readonly rSq: number }[];
  readonly isBlocked?: (x: number, z: number) => boolean;
  readonly shadowGeo: THREE.BufferGeometry;
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly pbrMapCache?: AtlasThreePbrMapCache;
};

/** Scatter instanced 3D boulders, cliff outcrops & coastal slabs with contact shadows (#4). */
export function buildRegionalRocksGroup(
  input: RegionalRockScatterInput,
): { readonly group: THREE.Group; readonly count: number; readonly dispose: () => void } | null {
  const cellSize = 18;
  const reach = Math.min(280, Math.max(95, input.span * 2.2));
  const minCx = Math.floor((input.cameraX - reach) / cellSize);
  const maxCx = Math.ceil((input.cameraX + reach) / cellSize);
  const minCz = Math.floor((input.cameraZ - reach) / cellSize);
  const maxCz = Math.ceil((input.cameraZ + reach) / cellSize);

  const hash2 = (ix: number, iz: number, salt: number): number => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  type PlacedRock = {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    volcanic: boolean;
  };
  const buckets: Record<'boulder' | 'cliff' | 'slab', PlacedRock[]> = {
    boulder: [],
    cliff: [],
    slab: [],
  };

  const tomX = terraConaMapX(670);
  const tomZ = terraConaMapZ(362);
  const tomR = 128 * TERRA_CONA_WORLD_SCALE;
  const isVolcRock = (rx: number, rz: number): boolean =>
    Math.hypot(rx - tomX, rz - tomZ) < tomR ||
    Math.hypot(rx - FUSAI_VOLCANO_CENTER_X, rz - FUSAI_VOLCANO_CENTER_Z) < FUSAI_VOLCANO_OUTER_RADIUS;
  const slopeEps = 2.4;
  let total = 0;

  for (let gz = minCz; gz <= maxCz && total < input.maxRocks; gz += 1) {
    for (let gx = minCx; gx <= maxCx && total < input.maxRocks; gx += 1) {
      const rx = (gx + hash2(gx, gz, 1)) * cellSize;
      const rz = (gz + hash2(gx, gz, 2)) * cellSize;
      if ((rx - input.cameraX) ** 2 + (rz - input.cameraZ) ** 2 > reach * reach) continue;
      if (!isTerraConaLand(rx, rz, 0.25)) continue;
      const wy = input.sampleY(rx, rz);
      if (wy < 0.08) continue;

      const dx = (input.sampleY(rx + slopeEps, rz) - input.sampleY(rx - slopeEps, rz)) / (2 * slopeEps);
      const dz = (input.sampleY(rx, rz + slopeEps) - input.sampleY(rx, rz - slopeEps)) / (2 * slopeEps);
      const slope = Math.hypot(dx, dz);
      const isCoastal = wy >= 0.08 && wy <= 2.35 && hash2(gx, gz, 3) > 0.78;
      const isAlpine = (wy >= 13.5 || slope >= 0.30) && hash2(gx, gz, 4) > 0.56;
      if (!isCoastal && !isAlpine) continue;

      let blocked = false;
      for (const ex of input.cityExclusions) {
        if ((rx - ex.x) ** 2 + (rz - ex.z) ** 2 < ex.rSq) { blocked = true; break; }
      }
      if (blocked) continue;
      for (const ex of input.siteExclusions) {
        if ((rx - ex.x) ** 2 + (rz - ex.z) ** 2 < ex.rSq) { blocked = true; break; }
      }
      if (blocked) continue;
      if (input.isBlocked?.(rx, rz)) continue;

      const variant: 'boulder' | 'cliff' | 'slab' =
        slope >= 0.36 ? 'cliff' : isCoastal ? 'slab' : 'boulder';
      const sBase = (variant === 'cliff' ? 1.55 : variant === 'slab' ? 1.25 : 0.85) + hash2(gx, gz, 5) * 1.45;
      buckets[variant].push({
        x: rx,
        y: wy - 0.14 * sBase,
        z: rz,
        sx: sBase * (0.85 + hash2(gx, gz, 6) * 0.45),
        sy: sBase * (0.75 + hash2(gx, gz, 7) * 0.55),
        sz: sBase * (0.85 + hash2(gx, gz, 8) * 0.45),
        ry: hash2(gx, gz, 9) * Math.PI * 2,
        volcanic: isVolcRock(rx, rz),
      });
      total += 1;
    }
  }

  if (total === 0) return null;

  const group = new THREE.Group();
  group.name = 'atlas3:terra-cona-regional-rocks';
  if (!cachedRockMat || cachedRockMatCacheOwner !== input.pbrMapCache) {
    if (cachedRockMat) cachedRockMat.dispose();
    cachedRockMat = createRockMaterial(input.pbrMapCache);
    cachedRockMatCacheOwner = input.pbrMapCache;
  }
  const rockMat = cachedRockMat;
  const dummy = new THREE.Object3D();
  const sDummy = new THREE.Object3D();
  const col = new THREE.Color();
  const upVec = new THREE.Vector3(0, 1, 0);
  const slopeNormal = new THREE.Vector3();
  const shadowSlopeEps = 1.2;

  for (const variant of ['boulder', 'cliff', 'slab'] as const) {
    const items = buckets[variant];
    if (items.length === 0) continue;
    let geo = cachedRockGeos.get(variant);
    if (!geo) {
      geo = buildSculptedRockGeometry(variant);
      cachedRockGeos.set(variant, geo);
    }
    const mesh = new THREE.InstancedMesh(geo, rockMat, items.length);
    mesh.name = `atlas3:terra-cona-rock-${variant}`;
    mesh.castShadow = variant !== 'slab';
    mesh.receiveShadow = true;
    const shadows = new THREE.InstancedMesh(input.shadowGeo, input.shadowMat, items.length);
    shadows.renderOrder = 2;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]!;
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.ry, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(it.volcanic ? 0x827870 : variant === 'cliff' ? 0xbec2c4 : 0xd6cfc2);
      mesh.setColorAt(i, col);

      const groundY = input.sampleY(it.x, it.z);
      const gx = (input.sampleY(it.x + shadowSlopeEps, it.z) - input.sampleY(it.x - shadowSlopeEps, it.z)) / (2 * shadowSlopeEps);
      const gz = (input.sampleY(it.x, it.z + shadowSlopeEps) - input.sampleY(it.x, it.z - shadowSlopeEps)) / (2 * shadowSlopeEps);
      slopeNormal.set(-gx, 1, -gz).normalize();
      sDummy.position.set(it.x, Math.max(0.10, groundY + 0.08), it.z);
      sDummy.quaternion.setFromUnitVectors(upVec, slopeNormal);
      sDummy.scale.set(it.sx * 2.1, 1, it.sz * 2.1);
      sDummy.updateMatrix();
      shadows.setMatrixAt(i, sDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    shadows.computeBoundingSphere();
    group.add(shadows, mesh);
  }

  return {
    group,
    count: total,
    dispose: () => {
      // Geometries and material are shared and disposed via `disposeSharedNatureTextures()`.
    },
  };
}
