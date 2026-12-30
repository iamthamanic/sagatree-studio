/**
 * atlas-three-volcano-landmark — Sculpted 3D stratovolcano cone & recessed glowing caldera
 * for Der Fusai Vulkan (Marosan / Shima Bay).
 * Location: src/infrastructure/world/atlas-three/atlas-three-volcano-landmark.ts
 *
 * Zero BoxGeometry, zero IcosahedronGeometry, zero Meshy credits.
 * Reuses CC0-1.0 `rock` PBR maps via `AtlasThreePbrMapCache`.
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  FUSAI_VOLCANO_OUTER_RADIUS,
  FUSAI_VOLCANO_RIM_RADIUS,
  TERRA_CONA_WORLD_SCALE,
  sampleTerraConaReliefElevation,
} from '../../../domains/world/terra-cona';
import { detectPrefersReducedMotion } from '../../solavis-engine';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

const RING_SEGMENTS = 14;
const RADIAL_SEGMENTS = 36;
const CONE_RADIUS = FUSAI_VOLCANO_OUTER_RADIUS * 0.88;
const RIM_RADIUS = FUSAI_VOLCANO_RIM_RADIUS * 1.02;

function smooth01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * Builds a fluted multi-ring stratovolcano mesh conformed directly above the Terra Cona
 * relief heightfield (positive crown lift on flanks, tucked skirt at outer ring).
 * Counter-clockwise outward winding ensures upward front-facing normals everywhere.
 */
function createFusaiAlphaFeatherMap(): THREE.DataTexture {
  const width = 128;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let iy = 0; iy < height; iy += 1) {
    const v = iy / (height - 1);
    for (let ix = 0; ix < width; ix += 1) {
      const u = ix / width;
      const ang = u * Math.PI * 2;
      const fWarp = Math.sin(ang * 5 + 0.3) * 0.06 + Math.cos(ang * 9 - 0.7) * 0.04;
      const fRt = v - fWarp * 0.65;
      const alpha = Math.round((1 - smooth01((fRt - 0.36) / (0.78 - 0.36))) * 255);
      const off = (iy * width + ix) * 4;
      data[off] = alpha;
      data[off + 1] = alpha;
      data[off + 2] = alpha;
      data[off + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.channel = 1;
  tex.needsUpdate = true;
  return tex;
}

export function buildFusaiVolcanoGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const uv1s: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const stride = RADIAL_SEGMENTS + 1;

  for (let r = 0; r <= RING_SEGMENTS; r += 1) {
    const rt = r / RING_SEGMENTS;
    for (let s = 0; s <= RADIAL_SEGMENTS; s += 1) {
      const st = s / RADIAL_SEGMENTS;
      const ang = st * Math.PI * 2;
      const radWarp = rt > 0.35 ? 1 + (Math.sin(ang * 5 + 0.3) * 0.08 + Math.cos(ang * 9 - 0.7) * 0.05) * smooth01((rt - 0.35) / 0.65) : 1;
      const rad = rt * CONE_RADIUS * radWarp;
      const dx = Math.cos(ang) * rad;
      const dz = Math.sin(ang) * rad;

      const baseElev = sampleTerraConaReliefElevation(
        FUSAI_VOLCANO_CENTER_X + dx,
        FUSAI_VOLCANO_CENTER_Z + dz,
      );
      const skirtFade = 1 - smooth01((rt - 0.68) / 0.32);
      const rimCrest =
        Math.exp(-Math.pow((rad - RIM_RADIUS) / (1.8 * TERRA_CONA_WORLD_SCALE), 2)) *
        (1.6 + Math.sin(ang * 7 + 0.6) * 0.55);
      const flankLift = 0.65 * skirtFade + rimCrest - (1 - skirtFade) * 0.55;
      const y = baseElev + flankLift;

      positions.push(dx, y, dz);
      uvs.push(st * 4.0, rt * 3.0);
      uv1s.push(st, rt);

      const craterT = rad < RIM_RADIUS ? 1 - smooth01(rad / RIM_RADIUS) : 0;
      const highFactor = smooth01((y - 10) / 18);
      const edgeBlend = smooth01((rt - 0.62) / 0.38);
      const rimGlow =
        Math.exp(-Math.pow((rad - RIM_RADIUS * 0.65) / (1.6 * TERRA_CONA_WORLD_SCALE), 2)) * craterT;
      const cr = 0.16 + 0.06 * (1 - highFactor) + rimGlow * 0.35;
      const cg = 0.14 + 0.05 * (1 - highFactor) + rimGlow * 0.11;
      const cb = 0.13 + 0.05 * (1 - highFactor);
      // Feather outer volcano skirt softly toward warm mossy volcanic soil/island olive
      colors.push(
        cr * (1 - edgeBlend) + 0.20 * edgeBlend,
        cg * (1 - edgeBlend) + 0.23 * edgeBlend,
        cb * (1 - edgeBlend) + 0.14 * edgeBlend,
      );
    }
  }

  // CCW outward winding when viewed from +Y (dx=cos, dz=sin increases clockwise from above)
  for (let r = 0; r < RING_SEGMENTS; r += 1) {
    for (let s = 0; s < RADIAL_SEGMENTS; s += 1) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1s, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Fix pole center normals (+Y) and weld normals along s=0 / s=RADIAL_SEGMENTS seam
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let s = 0; s <= RADIAL_SEGMENTS; s += 1) {
    norm.setXYZ(s, 0, 1, 0);
  }
  for (let r = 1; r <= RING_SEGMENTS; r += 1) {
    const i0 = r * stride;
    const i1 = i0 + RADIAL_SEGMENTS;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  return geo;
}

export class AtlasThreeVolcanoLandmark {
  readonly group = new THREE.Group();
  readonly coneMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly calderaMesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly pbrMapCache: AtlasThreePbrMapCache | null;
  private readonly featherAlphaMap: THREE.DataTexture;
  private disposed = false;

  constructor(options?: { readonly loadTextures?: boolean }) {
    this.group.name = 'atlas3:terra-cona-fusai-volcano';
    this.group.position.set(FUSAI_VOLCANO_CENTER_X, 0, FUSAI_VOLCANO_CENTER_Z);

    const loadTex = options?.loadTextures ?? typeof window !== 'undefined';
    this.pbrMapCache = loadTex ? new AtlasThreePbrMapCache(2) : null;
    const rock = this.pbrMapCache?.loadSet('rock');
    this.pbrMapCache?.watchSet('rock', () => {
      const ready = this.pbrMapCache?.loadSet('rock');
      if (!ready || this.disposed) return;
      this.coneMesh.material.map = ready.diff;
      this.coneMesh.material.normalMap = ready.nor;
      this.coneMesh.material.roughnessMap = ready.rough;
      this.coneMesh.material.needsUpdate = true;
    });
    this.featherAlphaMap = createFusaiAlphaFeatherMap();

    const coneGeo = buildFusaiVolcanoGeometry();
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      alphaMap: this.featherAlphaMap,
      alphaTest: 0.01,
      transparent: true,
      depthWrite: true,
      ...(rock
        ? {
            map: rock.diff,
            normalMap: rock.nor,
            roughnessMap: rock.rough,
            normalScale: new THREE.Vector2(1.25, 1.25),
          }
        : {}),
      roughness: 0.9,
      metalness: 0.05,
    });
    this.coneMesh = new THREE.Mesh(coneGeo, coneMat);
    this.coneMesh.name = 'atlas3:fusai-volcano-cone';
    // Underlying sculpted terrain relief already casts the mountain shadow; skip unfeathered cone shadow.
    this.coneMesh.castShadow = false;
    this.coneMesh.receiveShadow = true;

    const craterGeo = new THREE.CircleGeometry(RIM_RADIUS * 0.56, 20);
    craterGeo.rotateX(-Math.PI / 2);
    const craterMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 0.46, 0.11),
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
    });
    this.calderaMesh = new THREE.Mesh(craterGeo, craterMat);
    this.calderaMesh.name = 'atlas3:fusai-volcano-caldera-glow';
    const centerElev = sampleTerraConaReliefElevation(FUSAI_VOLCANO_CENTER_X, FUSAI_VOLCANO_CENTER_Z) + 1.05;
    this.calderaMesh.position.set(0, centerElev, 0);

    this.group.add(this.coneMesh, this.calderaMesh);
  }

  sync(params: {
    readonly enabled: boolean;
    readonly political: boolean;
    readonly indoor: boolean;
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly elapsedSec: number;
    readonly reducedMotion?: boolean;
  }): boolean {
    if (this.disposed) return false;
    const visible = params.enabled && !params.political && !params.indoor;
    this.group.visible = visible;
    if (!visible) return false;

    this.coneMesh.castShadow = false;
    const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
    const pulse = reduced ? 1.0 : 0.88 + 0.12 * Math.sin(params.elapsedSec * 1.9);
    const baseGlow =
      params.lightingMode === 'night' ? 1.0 : params.lightingMode === 'evening' ? 0.92 : 0.72;
    this.calderaMesh.material.opacity = baseGlow * pulse;
    if (params.presetId === 'lite') {
      this.calderaMesh.material.color.setRGB(0.95 * pulse, 0.34 * pulse, 0.10 * pulse);
    } else {
      this.calderaMesh.material.color.setRGB(1.95 * pulse, 0.46 * pulse, 0.12 * pulse);
    }
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.remove(this.coneMesh, this.calderaMesh);
    this.coneMesh.geometry.dispose();
    this.coneMesh.material.dispose();
    this.calderaMesh.geometry.dispose();
    this.calderaMesh.material.dispose();
    this.featherAlphaMap.dispose();
    this.pbrMapCache?.dispose();
  }
}
