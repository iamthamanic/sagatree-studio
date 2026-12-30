/**
 * atlas-three-terra-cona-materials — Shared city materials (road/apron/wall/canal), contact shadows & tree resources.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona-materials.ts
 */
import * as THREE from 'three';
import type {
  TerraConaCityApronStyle,
  TerraConaCityWallStyle,
  TerraConaTreeKind,
} from '../../../domains/world/terra-cona';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { createCobblestoneTexture, type ResolvedRenderItem } from './atlas-three-terra-cona-types';
import {
  apronColorForStyle,
  crownColorForTree,
} from './atlas-three-terra-cona-meshes';
import {
  buildBranchedTreeTrunk,
  buildFoliageCardCrown,
  createBarkMaterial,
  createFoliageMaterial,
  disposeSharedNatureTextures,
} from './atlas-three-nature-kit';

// Key WeakMaps by `ctx.crownGeos` (the stable Map owned by AtlasThreeTerraConaLayer),
// NEVER by the ephemeral `ctx` wrapper object created per `materialsCtx()` call.
const branchedTrunkGeoCache = new WeakMap<
  Map<TerraConaTreeKind, THREE.BufferGeometry>,
  Map<TerraConaTreeKind, THREE.BufferGeometry>
>();
const barkMatCache = new WeakMap<
  Map<TerraConaTreeKind, THREE.BufferGeometry>,
  THREE.MeshStandardMaterial
>();
const softTreeShadowTexCache = new WeakMap<
  Map<TerraConaTreeKind, THREE.BufferGeometry>,
  THREE.CanvasTexture
>();

function createSoftRadialShadowTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx2d = c.getContext('2d');
  if (!ctx2d) return null;
  const g = ctx2d.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(8, 12, 10, 0.56)');
  g.addColorStop(0.55, 'rgba(8, 12, 10, 0.24)');
  g.addColorStop(1.0, 'rgba(8, 12, 10, 0.0)');
  ctx2d.fillStyle = g;
  ctx2d.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export type TerraConaMaterialsContext = {
  readonly pbrMapCache: AtlasThreePbrMapCache;
  readonly apronMaterials: Map<TerraConaCityApronStyle, THREE.MeshStandardMaterial>;
  readonly wallMaterials: Map<Exclude<TerraConaCityWallStyle, 'none'>, THREE.MeshStandardMaterial>;
  readonly crownGeos: Map<TerraConaTreeKind, THREE.BufferGeometry>;
  readonly crownMats: Map<TerraConaTreeKind, THREE.MeshStandardMaterial>;
  cobbleTexture: THREE.CanvasTexture | null;
  contactShadowTex: THREE.CanvasTexture | null;
  buildingShadowGeo: THREE.BufferGeometry | null;
  buildingShadowMat: THREE.MeshBasicMaterial | null;
  roadMaterial: THREE.MeshStandardMaterial | null;
  canalMaterial: THREE.MeshStandardMaterial | null;
  towerGeo: THREE.BufferGeometry | null;
  trunkGeo: THREE.BufferGeometry | null;
  palmTrunkGeo: THREE.BufferGeometry | null;
  trunkMat: THREE.MeshStandardMaterial | null;
  treeShadowGeo: THREE.BufferGeometry | null;
  treeShadowMat: THREE.MeshBasicMaterial | null;
};

export function ensureTerraConaRoadMaterial(ctx: TerraConaMaterialsContext): THREE.MeshStandardMaterial {
    if (!ctx.roadMaterial) {
      const cc0 = ctx.pbrMapCache.loadSet('cobble');
      if (cc0) {
        ctx.pbrMapCache.watchSet('cobble', () => {
          const ready = ctx.pbrMapCache.loadSet('cobble');
          if (!ready || !ctx.roadMaterial) return;
          ctx.roadMaterial.map = ready.diff;
          ctx.roadMaterial.normalMap = ready.nor;
          ctx.roadMaterial.roughnessMap = ready.rough;
          ctx.roadMaterial.needsUpdate = true;
        });
        ctx.roadMaterial = new THREE.MeshStandardMaterial({
          map: cc0.diff,
          normalMap: cc0.nor,
          roughnessMap: cc0.rough,
          normalScale: new THREE.Vector2(0.85, 0.85),
          color: 0xe6dccf,
          roughness: 0.92,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
      } else {
        ctx.cobbleTexture = createCobblestoneTexture();
        ctx.roadMaterial = new THREE.MeshStandardMaterial({
          map: ctx.cobbleTexture ?? undefined,
          color: ctx.cobbleTexture ? 0xd8cec0 : 0x8f826e,
          roughness: 0.9,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
      }
    }
    return ctx.roadMaterial;
  }

export function ensureTerraConaApronMaterial(ctx: TerraConaMaterialsContext,style: TerraConaCityApronStyle): THREE.MeshStandardMaterial {
    let mat = ctx.apronMaterials.get(style);
    if (!mat) {
      const cc0 = ctx.pbrMapCache.loadSet('cobble');
      if (!cc0 && !ctx.cobbleTexture) ctx.cobbleTexture = createCobblestoneTexture();
      if (cc0) {
        ctx.pbrMapCache.watchSet('cobble', () => {
          const ready = ctx.pbrMapCache.loadSet('cobble');
          const current = ctx.apronMaterials.get(style);
          if (!ready || !current) return;
          current.map = ready.diff;
          current.normalMap = ready.nor;
          current.roughnessMap = ready.rough;
          current.needsUpdate = true;
        });
      }
      mat = new THREE.MeshStandardMaterial({
        map: cc0 ? cc0.diff : (ctx.cobbleTexture ?? undefined),
        normalMap: cc0?.nor ?? undefined,
        roughnessMap: cc0?.rough ?? undefined,
        normalScale: cc0 ? new THREE.Vector2(0.75, 0.75) : undefined,
        color: apronColorForStyle(style),
        roughness: 0.95,
        metalness: 0.0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      // Softly feather the urban apron into surrounding terrain via per-vertex `aApronAlpha`.
      mat.customProgramCacheKey = () => 'terra-cona-apron-v1';
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
attribute float aApronAlpha;
varying float vApronAlpha;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vApronAlpha = aApronAlpha;`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
varying float vApronAlpha;`,
          )
          .replace(
            '#include <dithering_fragment>',
            `gl_FragColor.a *= clamp(vApronAlpha, 0.0, 1.0);
#include <dithering_fragment>`,
          );
      };
      ctx.apronMaterials.set(style, mat);
    }
    return mat;
  }

export function ensureTerraConaWallMaterial(ctx: TerraConaMaterialsContext,
    style: Exclude<TerraConaCityWallStyle, 'none'>,
  ): THREE.MeshStandardMaterial {
    let mat = ctx.wallMaterials.get(style);
    if (!mat) {
      const cc0 = ctx.pbrMapCache.loadSet('rock');
      if (cc0) {
        ctx.pbrMapCache.watchSet('rock', () => {
          const ready = ctx.pbrMapCache.loadSet('rock');
          const current = ctx.wallMaterials.get(style);
          if (!ready || !current) return;
          current.map = ready.diff;
          current.normalMap = ready.nor;
          current.roughnessMap = ready.rough;
          current.needsUpdate = true;
        });
      }
      const color =
        style === 'kremlin' ? 0x9c483a : style === 'basalt' ? 0x3b3d44 : 0xc0b7a8;
      mat = new THREE.MeshStandardMaterial({
        map: cc0?.diff ?? undefined,
        normalMap: cc0?.nor ?? undefined,
        roughnessMap: cc0?.rough ?? undefined,
        normalScale: cc0 ? new THREE.Vector2(0.75, 0.75) : undefined,
        color,
        roughness: style === 'basalt' ? 0.86 : 0.9,
        metalness: style === 'basalt' ? 0.06 : 0.02,
        side: THREE.DoubleSide,
      });
      ctx.wallMaterials.set(style, mat);
    }
    return mat;
  }

export function ensureTerraConaContactShadowResources(ctx: TerraConaMaterialsContext): {
    readonly geo: THREE.BufferGeometry;
    readonly mat: THREE.MeshBasicMaterial;
  } {
    if (!ctx.buildingShadowGeo) {
      const g = new THREE.CircleGeometry(1.0, 16);
      g.rotateX(-Math.PI / 2);
      ctx.buildingShadowGeo = g;
    }
    if (!ctx.buildingShadowMat) {
      if (!ctx.contactShadowTex && typeof document !== 'undefined') {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const c2d = canvas.getContext('2d');
        if (c2d) {
          const half = size / 2;
          const grad = c2d.createRadialGradient(half, half, 0, half, half, half);
          grad.addColorStop(0, 'rgba(6, 10, 12, 1.0)');
          grad.addColorStop(0.55, 'rgba(6, 10, 12, 0.65)');
          grad.addColorStop(1, 'rgba(6, 10, 12, 0.0)');
          c2d.fillStyle = grad;
          c2d.fillRect(0, 0, size, size);
          const tex = new THREE.CanvasTexture(canvas);
          tex.needsUpdate = true;
          ctx.contactShadowTex = tex;
        }
      }
      ctx.buildingShadowMat = new THREE.MeshBasicMaterial({
        map: ctx.contactShadowTex ?? undefined,
        color: 0x05080a,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }
    return { geo: ctx.buildingShadowGeo, mat: ctx.buildingShadowMat };
  }


export function mountTerraConaBuildingContactShadows(ctx: TerraConaMaterialsContext,
    city: THREE.Group,
    items: readonly ResolvedRenderItem[],
    towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    sampleY: (wx: number, wz: number) => number,
    tag: string,
    shadowRole?: 'building-shadow-blob',
  ): void {
    const total = items.length + towers.length;
    if (total === 0) return;
    const { geo, mat } = ensureTerraConaContactShadowResources(ctx);
    const shadows = new THREE.InstancedMesh(geo, mat, total);
    shadows.name = `atlas3:terra-cona-building-shadows:${tag}`;
    if (shadowRole) shadows.userData.atlasShadowRole = shadowRole;
    shadows.castShadow = false;
    shadows.receiveShadow = false;
    shadows.renderOrder = 1;
    shadows.frustumCulled = true;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const item of items) {
      const lx = item.localX * cityScale;
      const lz = item.localZ * cityScale;
      const wy = Math.max(0.05, sampleY(anchorX + lx, anchorZ + lz)) + 0.05 * cityScale;
      const r = Math.max(0.45, item.footprintRadius * 0.78) * cityScale;
      dummy.position.set(lx, wy, lz);
      dummy.rotation.set(0, item.rotationRad, 0);
      dummy.scale.set(r * (item.scaleX ?? 1), 1, r * (item.scaleZ ?? 1));
      dummy.updateMatrix();
      shadows.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
    for (const t of towers) {
      const lx = t.x * cityScale;
      const lz = t.z * cityScale;
      const wy = Math.max(0.05, sampleY(anchorX + lx, anchorZ + lz)) + 0.05 * cityScale;
      const r = Math.max(0.6, t.radius * 1.45) * cityScale;
      dummy.position.set(lx, wy, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r, 1, r);
      dummy.updateMatrix();
      shadows.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
    shadows.instanceMatrix.needsUpdate = true;
    shadows.computeBoundingSphere();
    city.add(shadows);
  }

export function ensureTerraConaCanalMaterial(ctx: TerraConaMaterialsContext): THREE.MeshStandardMaterial {
    if (!ctx.canalMaterial) {
      ctx.canalMaterial = new THREE.MeshStandardMaterial({
        color: 0x2884a6,
        roughness: 0.16,
        metalness: 0.24,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
    }
    return ctx.canalMaterial;
  }

export function ensureTerraConaTowerGeometry(ctx: TerraConaMaterialsContext): THREE.BufferGeometry {
    if (!ctx.towerGeo) {
      const geo = new THREE.CylinderGeometry(0.92, 1.06, 1.0, 8);
      geo.translate(0, 0.5, 0);
      ctx.towerGeo = geo;
    }
    return ctx.towerGeo;
  }

export function ensureTerraConaTreeResources(ctx: TerraConaMaterialsContext,kind: TerraConaTreeKind): {
    trunkGeo: THREE.BufferGeometry;
    trunkMat: THREE.MeshStandardMaterial;
    crownGeo: THREE.BufferGeometry;
    crownMat: THREE.MeshStandardMaterial;
    shadowGeo: THREE.BufferGeometry;
    shadowMat: THREE.MeshBasicMaterial;
  } {
    let trunkMap = branchedTrunkGeoCache.get(ctx.crownGeos);
    if (!trunkMap) {
      trunkMap = new Map<TerraConaTreeKind, THREE.BufferGeometry>();
      branchedTrunkGeoCache.set(ctx.crownGeos, trunkMap);
    }
    let trunkGeo = trunkMap.get(kind);
    if (!trunkGeo) {
      trunkGeo = buildBranchedTreeTrunk(kind);
      trunkMap.set(kind, trunkGeo);
    }
    let trunkMat = barkMatCache.get(ctx.crownGeos);
    if (!trunkMat) {
      trunkMat = createBarkMaterial(ctx.pbrMapCache);
      barkMatCache.set(ctx.crownGeos, trunkMat);
    }
    if (!ctx.treeShadowGeo) {
      const sGeo = new THREE.PlaneGeometry(2.6, 2.6);
      sGeo.rotateX(-Math.PI / 2);
      ctx.treeShadowGeo = sGeo;
    }
    if (!ctx.treeShadowMat) {
      let sTex = softTreeShadowTexCache.get(ctx.crownGeos);
      if (!sTex) {
        const created = createSoftRadialShadowTex();
        if (created) {
          sTex = created;
          softTreeShadowTexCache.set(ctx.crownGeos, created);
        }
      }
      ctx.treeShadowMat = new THREE.MeshBasicMaterial({
        color: sTex ? 0xffffff : 0x0b120c,
        map: sTex ?? undefined,
        transparent: true,
        opacity: sTex ? 0.62 : 0.22,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
    }
    let crownGeo = ctx.crownGeos.get(kind);
    if (!crownGeo) {
      crownGeo = buildFoliageCardCrown(kind);
      ctx.crownGeos.set(kind, crownGeo);
    }
    let crownMat = ctx.crownMats.get(kind);
    if (!crownMat) {
      crownMat = createFoliageMaterial(kind, crownColorForTree(kind));
      ctx.crownMats.set(kind, crownMat);
    }
    return {
      trunkGeo,
      trunkMat,
      crownGeo,
      crownMat,
      shadowGeo: ctx.treeShadowGeo,
      shadowMat: ctx.treeShadowMat,
    };

}

export function disposeTerraConaMaterials(ctx: TerraConaMaterialsContext): void {
  if (ctx.roadMaterial) { ctx.roadMaterial.dispose(); ctx.roadMaterial = null; }
  for (const m of ctx.apronMaterials.values()) m.dispose();
  ctx.apronMaterials.clear();
  for (const m of ctx.wallMaterials.values()) m.dispose();
  ctx.wallMaterials.clear();
  if (ctx.canalMaterial) { ctx.canalMaterial.dispose(); ctx.canalMaterial = null; }
  if (ctx.towerGeo) { ctx.towerGeo.dispose(); ctx.towerGeo = null; }
  if (ctx.treeShadowGeo) { ctx.treeShadowGeo.dispose(); ctx.treeShadowGeo = null; }
  if (ctx.treeShadowMat) { ctx.treeShadowMat.dispose(); ctx.treeShadowMat = null; }
  const sTex = softTreeShadowTexCache.get(ctx.crownGeos);
  if (sTex) { sTex.dispose(); softTreeShadowTexCache.delete(ctx.crownGeos); }
  if (ctx.cobbleTexture) { ctx.cobbleTexture.dispose(); ctx.cobbleTexture = null; }
  if (ctx.buildingShadowGeo) { ctx.buildingShadowGeo.dispose(); ctx.buildingShadowGeo = null; }
  if (ctx.buildingShadowMat) { ctx.buildingShadowMat.dispose(); ctx.buildingShadowMat = null; }
  if (ctx.contactShadowTex) { ctx.contactShadowTex.dispose(); ctx.contactShadowTex = null; }
  ctx.pbrMapCache.dispose();
  disposeSharedNatureTextures();
  const trunkMap = branchedTrunkGeoCache.get(ctx.crownGeos);
  if (trunkMap) {
    for (const g of trunkMap.values()) g.dispose();
    trunkMap.clear();
    branchedTrunkGeoCache.delete(ctx.crownGeos);
  }
  const barkMat = barkMatCache.get(ctx.crownGeos);
  if (barkMat) { barkMat.dispose(); barkMatCache.delete(ctx.crownGeos); }
  if (ctx.trunkGeo) { ctx.trunkGeo.dispose(); ctx.trunkGeo = null; }
  if (ctx.palmTrunkGeo) { ctx.palmTrunkGeo.dispose(); ctx.palmTrunkGeo = null; }
  if (ctx.trunkMat) { ctx.trunkMat.dispose(); ctx.trunkMat = null; }
  for (const g of ctx.crownGeos.values()) g.dispose();
  ctx.crownGeos.clear();
  for (const m of ctx.crownMats.values()) m.dispose();
  ctx.crownMats.clear();
}
