/**
 * atlas-three-city-blueprint-materials — Real PBR materials & shared geometries for unified
 * Meshy CityBlueprintV1 3D city rendering (zero untextured building boxes, headless-safe).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts
 */

import * as THREE from 'three';
import type { BlueprintWallStyle } from '../../../domains/world/terra-cona';
import { buildFoliageCardCrown, createFoliageMaterial } from './atlas-three-nature-kit';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import {
  createChamferedPlinthGeometry,
  resolveCityGroundTintHex,
  resolveCityPlinthColorHex,
} from './atlas-three-city-ground-streets';
import { createCobblestoneTexture } from './atlas-three-terra-cona-types';

function createSoftContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 5, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(6, 10, 12, 0.52)');
  grad.addColorStop(0.58, 'rgba(6, 10, 12, 0.22)');
  grad.addColorStop(1.0, 'rgba(6, 10, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCityTreeCrownGeometry(): THREE.BufferGeometry {
  const geo = buildFoliageCardCrown('broadleaf');
  geo.scale(0.55, 0.52, 0.55);
  geo.translate(0, -0.58, 0);
  geo.computeBoundingSphere();
  return geo;
}

const WALL_STYLE_TINT: Readonly<Record<BlueprintWallStyle, number>> = {
  stone: 0xa69c8a,
  basalt: 0x3b3532,
  kremlin: 0x9b5442,
  sandstone: 0xceb892,
};

function parkTintForStylePack(stylePack: string): number {
  if (stylePack === 'desert-gulf' || stylePack === 'west-africa') return 0x8f9458;
  if (stylePack === 'orkland') return 0x4b463d;
  if (stylePack === 'mediterranean') return 0x627c48;
  if (stylePack === 'nordic-lakes') return 0x4f6a46;
  return 0x567441;
}

export class AtlasThreeCityBlueprintMaterialKit {
  readonly unitCylinderGeo = new THREE.CylinderGeometry(0.46, 0.54, 1, 10);
  readonly unitPlinthGeo = createChamferedPlinthGeometry();
  readonly unitTreeTrunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1, 6);
  readonly unitTreeCrownGeo = buildCityTreeCrownGeometry();
  readonly contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  /** Non-cube hexagonal prism used ONLY in headless Node tests when no GLB loader is attached. */
  readonly headlessProxyGeo = new THREE.CylinderGeometry(0.42, 0.48, 1, 6);

  private cobbleFallbackTex: THREE.CanvasTexture | null | undefined = undefined;
  private contactShadowTex: THREE.CanvasTexture | null | undefined = undefined;
  private readonly wallMaterials = new Map<BlueprintWallStyle, THREE.MeshStandardMaterial>();
  private readonly parkMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly plinthMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly streetMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly plazaMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly canalMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly pbrMapCache: AtlasThreePbrMapCache | null;
  private disposed = false;

  readonly streetMat: THREE.MeshStandardMaterial;
  readonly plazaMat: THREE.MeshStandardMaterial;
  readonly waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d637d,
    roughness: 0.22,
    metalness: 0.24,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly parkMat = new THREE.MeshStandardMaterial({
    color: 0x567441,
    roughness: 0.98,
    metalness: 0.0,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly treeTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x5b402c,
    roughness: 0.95,
    metalness: 0.0,
  });
  readonly treeCrownMat = createFoliageMaterial('broadleaf', 0x6b9857);
  readonly contactShadowMat: THREE.MeshBasicMaterial;
  readonly headlessProxyMat = new THREE.MeshStandardMaterial({
    color: 0x8f8778,
    roughness: 0.9,
    metalness: 0.04,
  });

  constructor(pbrMapCache?: AtlasThreePbrMapCache) {
    this.pbrMapCache = pbrMapCache ?? null;
    this.contactShadowGeo.rotateX(-Math.PI * 0.5);

    const cobble = this.pbrMapCache?.loadSet('cobble') ?? null;
    if (cobble) {
      this.streetMat = new THREE.MeshStandardMaterial({
        map: cobble.diff,
        normalMap: cobble.nor,
        roughnessMap: cobble.rough,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: 0xd9cfc0,
        roughness: 0.92,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.plazaMat = new THREE.MeshStandardMaterial({
        map: cobble.diff,
        normalMap: cobble.nor,
        roughnessMap: cobble.rough,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: 0xe6dccb,
        roughness: 0.9,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    } else {
      const fb = this.ensureCobbleFallback();
      this.streetMat = new THREE.MeshStandardMaterial({
        map: fb ?? null,
        color: fb ? 0xd4c8b5 : 0x8f826e,
        roughness: 0.93,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.plazaMat = new THREE.MeshStandardMaterial({
        map: fb ?? null,
        color: fb ? 0xe5dac7 : 0xa69881,
        roughness: 0.9,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }

    const shadowTex = this.ensureContactShadowTex();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex ?? null,
      color: 0x050809,
      transparent: true,
      opacity: shadowTex ? 0.58 : 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    // KTX2 workshop loads swap placeholder textures for compressed ones after this constructor.
    this.pbrMapCache?.watchSet('cobble', () => {
      this.bindPbrMaps('cobble', [
        this.streetMat,
        this.plazaMat,
        ...this.streetMaterials.values(),
        ...this.plazaMaterials.values(),
      ]);
    });
    this.pbrMapCache?.watchSet('rock', () => {
      this.bindPbrMaps('rock', [...this.wallMaterials.values(), ...this.plinthMaterials.values()]);
    });
  }

  private ensureCobbleFallback(): THREE.CanvasTexture | null {
    if (this.cobbleFallbackTex === undefined) {
      this.cobbleFallbackTex = createCobblestoneTexture();
    }
    return this.cobbleFallbackTex;
  }

  private ensureContactShadowTex(): THREE.CanvasTexture | null {
    if (this.contactShadowTex === undefined) {
      this.contactShadowTex = createSoftContactShadowTexture();
    }
    return this.contactShadowTex;
  }


  private bindPbrMaps(
    kind: 'cobble' | 'rock',
    materials: Array<THREE.MeshStandardMaterial | undefined>,
  ): void {
    const maps = this.pbrMapCache?.loadSet(kind) ?? null;
    if (!maps) return;
    for (const mat of materials) {
      if (!mat) continue;
      mat.map = maps.diff;
      mat.normalMap = maps.nor;
      mat.roughnessMap = maps.rough;
      mat.needsUpdate = true;
    }
  }

  getWallMaterial(style: BlueprintWallStyle): THREE.MeshStandardMaterial {
    const cached = this.wallMaterials.get(style);
    if (cached) return cached;
    const rock = this.pbrMapCache?.loadSet('rock') ?? null;
    const mat = new THREE.MeshStandardMaterial({
      map: rock?.diff ?? null,
      normalMap: rock?.nor ?? null,
      roughnessMap: rock?.rough ?? null,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: WALL_STYLE_TINT[style],
      roughness: style === 'basalt' ? 0.86 : 0.92,
      metalness: style === 'basalt' ? 0.06 : 0.02,
      side: THREE.DoubleSide,
    });
    this.wallMaterials.set(style, mat);
    return mat;
  }

  getParkMaterial(stylePack: string): THREE.MeshStandardMaterial {
    const cached = this.parkMaterials.get(stylePack);
    if (cached) return cached;
    const mat = new THREE.MeshStandardMaterial({
      color: parkTintForStylePack(stylePack),
      roughness: 0.98,
      metalness: 0.0,
      transparent: true,
      opacity: stylePack === 'desert-gulf' ? 0.14 : 0.18,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.parkMaterials.set(stylePack, mat);
    return mat;
  }

  getPlinthMaterial(stylePack: string, capital?: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.headlessProxyMat;
    const key = capital ? `${stylePack}:${capital}` : stylePack;
    const cached = this.plinthMaterials.get(key);
    if (cached) return cached;
    const rock = this.pbrMapCache?.loadSet('rock') ?? null;
    const mat = new THREE.MeshStandardMaterial({
      map: rock?.diff ?? null,
      normalMap: rock?.nor ?? null,
      roughnessMap: rock?.rough ?? null,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: resolveCityPlinthColorHex(stylePack, capital),
      roughness: 0.94,
      metalness: 0.02,
    });
    this.plinthMaterials.set(key, mat);
    return mat;
  }

  getStreetMaterial(stylePack: string, capital?: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.streetMat;
    const key = capital ? `${stylePack}:${capital}` : stylePack;
    const cached = this.streetMaterials.get(key);
    if (cached) return cached;
    const mat = this.streetMat.clone();
    mat.color.setHex(resolveCityGroundTintHex(stylePack, capital));
    mat.color.multiplyScalar(1.06);
    this.streetMaterials.set(key, mat);
    return mat;
  }

  getPlazaMaterial(stylePack: string, capital?: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.plazaMat;
    const key = capital ? `${stylePack}:${capital}` : stylePack;
    const cached = this.plazaMaterials.get(key);
    if (cached) return cached;
    const mat = this.plazaMat.clone();
    mat.color.setHex(resolveCityGroundTintHex(stylePack, capital));
    mat.color.multiplyScalar(1.14);
    this.plazaMaterials.set(key, mat);
    return mat;
  }

  getCanalWaterMaterial(stylePack: string): THREE.MeshStandardMaterial {
    if (this.disposed) return this.waterMat;
    const cached = this.canalMaterials.get(stylePack);
    if (cached) return cached;
    const color =
      stylePack === 'orkland'
        ? 0x263234
        : stylePack === 'steppe-slavic' || stylePack === 'desert-gulf' || stylePack === 'west-africa'
          ? 0x2a5763
          : 0x1b566c;
    const mat = this.waterMat.clone();
    mat.color.setHex(color);
    mat.opacity = stylePack === 'orkland' ? 0.68 : 0.76;
    this.canalMaterials.set(stylePack, mat);
    return mat;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    if (this.cobbleFallbackTex) this.cobbleFallbackTex.needsUpdate = true;
    if (this.contactShadowTex) this.contactShadowTex.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unitCylinderGeo.dispose();
    this.unitPlinthGeo.dispose();
    this.unitTreeTrunkGeo.dispose();
    this.unitTreeCrownGeo.dispose();
    this.contactShadowGeo.dispose();
    this.headlessProxyGeo.dispose();
    this.cobbleFallbackTex?.dispose();
    this.contactShadowTex?.dispose();
    for (const m of this.wallMaterials.values()) m.dispose();
    this.wallMaterials.clear();
    for (const m of this.parkMaterials.values()) m.dispose();
    this.parkMaterials.clear();
    for (const m of this.plinthMaterials.values()) m.dispose();
    this.plinthMaterials.clear();
    for (const m of this.streetMaterials.values()) m.dispose();
    this.streetMaterials.clear();
    for (const m of this.plazaMaterials.values()) m.dispose();
    this.plazaMaterials.clear();
    for (const m of this.canalMaterials.values()) m.dispose();
    this.canalMaterials.clear();
    this.streetMat.dispose();
    this.plazaMat.dispose();
    this.waterMat.dispose();
    this.parkMat.dispose();
    this.treeTrunkMat.dispose();
    this.treeCrownMat.dispose();
    this.contactShadowMat.dispose();
    this.headlessProxyMat.dispose();
  }
}
