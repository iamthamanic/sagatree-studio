/**
 * atlas-three-city-blueprint-materials — Procedural PBR material kit & shared unit geometries
 * for 3D CityBlueprintV1 rendering (with headless-safe fallback when `document` is absent).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-materials.ts
 */

import * as THREE from 'three';
import type { CityBlueprintV1 } from '../../../domains/world/city-blueprint';

function createFacadeTextures(): {
  readonly map: THREE.CanvasTexture;
  readonly roughnessMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  if (!cCtx || !rCtx) return null;

  // Neutral bright base so material `color` tints each styleZone cleanly.
  cCtx.fillStyle = '#E8E4DA';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#CFCFCF';
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal masonry/plaster courses
  cCtx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let y = 0; y < size; y += 16) {
    cCtx.fillRect(0, y, size, 1);
  }
  // Crisp rhythmic windows with dark shutters
  for (let row = 0; row < 4; row += 1) {
    const wy = 10 + row * 30;
    for (let col = 0; col < 4; col += 1) {
      const wx = 8 + col * 30;
      cCtx.fillStyle = '#2B3544';
      cCtx.fillRect(wx, wy, 12, 16);
      cCtx.fillStyle = 'rgba(235, 224, 196, 0.22)';
      cCtx.fillRect(wx + 2, wy + 2, 3, 5);
      // Glazed glass is glossier than surrounding masonry
      rCtx.fillStyle = '#4A4A4A';
      rCtx.fillRect(wx, wy, 12, 16);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;

  return { map, roughnessMap };
}

function createRoofTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#D6D0C4';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 1.5);
    const offset = (y / 8) % 2 === 0 ? 0 : 8;
    for (let x = offset; x < size; x += 16) {
      ctx.fillRect(x, y, 1, 8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function parseHexColor(hex: string | undefined, fallback: string): THREE.Color {
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) {
    return new THREE.Color(hex);
  }
  return new THREE.Color(fallback);
}

function buildPitchedRoofGeometry(): THREE.BufferGeometry {
  // Unit prism roof spanning X: [-0.5, 0.5], Z: [-0.5, 0.5], Y: [0, 1]
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    // Front slope (+Z)
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0,
    -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
    // Back slope (-Z)
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0,
    0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    // Right gable (+X)
    0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    // Left gable (-X)
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

import { buildFoliageCardCrown } from './atlas-three-nature-kit';

function buildCityTreeCrownGeometry(): THREE.BufferGeometry {
  const geo = buildFoliageCardCrown('broadleaf');
  geo.scale(0.55, 0.52, 0.55);
  geo.translate(0, -0.58, 0);
  geo.computeBoundingSphere();
  return geo;
}

export class AtlasThreeCityBlueprintMaterialKit {
  readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  readonly unitRoofGeo = buildPitchedRoofGeometry();
  readonly unitCylinderGeo = new THREE.CylinderGeometry(0.5, 0.54, 1, 10);
  readonly unitDomeGeo = new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  readonly unitSpireGeo = new THREE.ConeGeometry(0.32, 1, 8);
  readonly unitTreeTrunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1, 6);
  readonly unitTreeCrownGeo = buildCityTreeCrownGeometry();
  readonly unitRingGeo = new THREE.RingGeometry(0.84, 1.0, 28);

  private facadeTextures:
    | {
        readonly map: THREE.CanvasTexture;
        readonly roughnessMap: THREE.CanvasTexture;
      }
    | null
    | undefined = undefined;
  private roofTexture: THREE.CanvasTexture | null | undefined = undefined;
  private readonly lotMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly roofMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly landmarkMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private disposed = false;

  readonly wallMat = new THREE.MeshStandardMaterial({
    color: '#6E6659',
    roughness: 0.9,
    metalness: 0.04,
  });
  readonly gateMat = new THREE.MeshStandardMaterial({
    color: '#8C3B30',
    roughness: 0.78,
    metalness: 0.08,
  });
  readonly bridgeMat = new THREE.MeshStandardMaterial({
    color: '#B69C72',
    roughness: 0.85,
    metalness: 0.05,
  });
  readonly waterMat = new THREE.MeshStandardMaterial({
    color: '#2A7796',
    roughness: 0.18,
    metalness: 0.25,
    transparent: true,
    opacity: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly streetMat = new THREE.MeshStandardMaterial({
    color: '#B8A88A',
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  readonly plazaMat = new THREE.MeshStandardMaterial({
    color: '#D5C6A6',
    roughness: 0.9,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  readonly parkMat = new THREE.MeshStandardMaterial({
    color: '#5F7F4D',
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly treeTrunkMat = new THREE.MeshStandardMaterial({
    color: '#5B402C',
    roughness: 0.95,
    metalness: 0.0,
  });
  readonly treeCrownMat = new THREE.MeshStandardMaterial({
    color: '#466A3E',
    roughness: 0.88,
    metalness: 0.0,
  });
  readonly beaconCapitalRingMat = new THREE.MeshBasicMaterial({
    color: '#DBA038',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  readonly beaconMediumMat = new THREE.MeshStandardMaterial({
    color: '#097D92',
    roughness: 0.55,
    metalness: 0.15,
  });
  readonly beaconSmallMat = new THREE.MeshStandardMaterial({
    color: '#C4956A',
    roughness: 0.72,
    metalness: 0.08,
  });
  readonly secretHighlightMat = new THREE.MeshStandardMaterial({
    color: '#D44E4A',
    roughness: 0.45,
    metalness: 0.15,
  });

  constructor() {
    this.unitRingGeo.rotateX(-Math.PI * 0.5);
  }

  private ensureFacadeTextures() {
    if (this.facadeTextures === undefined) {
      this.facadeTextures = createFacadeTextures();
    }
    return this.facadeTextures;
  }

  private ensureRoofTexture() {
    if (this.roofTexture === undefined) {
      this.roofTexture = createRoofTexture();
    }
    return this.roofTexture;
  }

  handleContextRestored(): void {
    if (this.disposed) return;
    if (this.facadeTextures) {
      this.facadeTextures.map.needsUpdate = true;
      this.facadeTextures.roughnessMap.needsUpdate = true;
    }
    if (this.roofTexture) {
      this.roofTexture.needsUpdate = true;
    }
  }

  resolveLotColorHex(styleZone: string | undefined, role: string, bp: CityBlueprintV1): string {
    if (role === 'civic') return bp.palette.civic || '#B8A98E';
    if (role === 'market') return bp.palette.market || '#CA8A47';
    if (styleZone && bp.zonePalettes && bp.zonePalettes[styleZone]) {
      return bp.zonePalettes[styleZone];
    }
    return bp.palette.res || '#C4956A';
  }

  getLotMaterial(
    styleZone: string | undefined,
    role: string,
    bp: CityBlueprintV1,
  ): THREE.MeshStandardMaterial {
    const hex = this.resolveLotColorHex(styleZone, role, bp);
    const key = `${styleZone ?? 'base'}:${role}:${hex}`;
    const cached = this.lotMaterials.get(key);
    if (cached) return cached;
    const facade = this.ensureFacadeTextures();
    const mat = new THREE.MeshStandardMaterial({
      color: parseHexColor(hex, '#C4956A'),
      map: facade?.map ?? null,
      roughnessMap: facade?.roughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.04,
    });
    this.lotMaterials.set(key, mat);
    return mat;
  }

  getRoofMaterial(
    styleZone: string | undefined,
    role: string,
    bp: CityBlueprintV1,
  ): THREE.MeshStandardMaterial {
    const baseHex = this.resolveLotColorHex(styleZone, role, bp);
    const key = `roof:${styleZone ?? 'base'}:${role}:${baseHex}`;
    const cached = this.roofMaterials.get(key);
    if (cached) return cached;
    const tinted = parseHexColor(baseHex, '#8C5E44').multiplyScalar(0.62);
    const mat = new THREE.MeshStandardMaterial({
      color: tinted,
      map: this.ensureRoofTexture(),
      roughness: 0.88,
      metalness: 0.05,
    });
    this.roofMaterials.set(key, mat);
    return mat;
  }

  getLandmarkMaterial(
    role: string,
    gmOnly: boolean,
    bp: CityBlueprintV1,
  ): THREE.MeshStandardMaterial {
    if (gmOnly) return this.secretHighlightMat;
    const hex = role === 'market' ? (bp.palette.market || '#CA8A47') : (bp.palette.lm || '#097D92');
    const key = `lm:${role}:${hex}`;
    const cached = this.landmarkMaterials.get(key);
    if (cached) return cached;
    const mat = new THREE.MeshStandardMaterial({
      color: parseHexColor(hex, '#097D92'),
      map: this.ensureFacadeTextures()?.map ?? null,
      roughness: 0.58,
      metalness: 0.14,
    });
    this.landmarkMaterials.set(key, mat);
    return mat;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unitBoxGeo.dispose();
    this.unitRoofGeo.dispose();
    this.unitCylinderGeo.dispose();
    this.unitDomeGeo.dispose();
    this.unitSpireGeo.dispose();
    this.unitTreeTrunkGeo.dispose();
    this.unitTreeCrownGeo.dispose();
    this.unitRingGeo.dispose();
    this.facadeTextures?.map.dispose();
    this.facadeTextures?.roughnessMap.dispose();
    this.roofTexture?.dispose();
    for (const m of this.lotMaterials.values()) m.dispose();
    this.lotMaterials.clear();
    for (const m of this.roofMaterials.values()) m.dispose();
    this.roofMaterials.clear();
    for (const m of this.landmarkMaterials.values()) m.dispose();
    this.landmarkMaterials.clear();
    this.wallMat.dispose();
    this.gateMat.dispose();
    this.bridgeMat.dispose();
    this.waterMat.dispose();
    this.streetMat.dispose();
    this.plazaMat.dispose();
    this.parkMat.dispose();
    this.treeTrunkMat.dispose();
    this.treeCrownMat.dispose();
    this.beaconCapitalRingMat.dispose();
    this.beaconMediumMat.dispose();
    this.beaconSmallMat.dispose();
    this.secretHighlightMat.dispose();
  }
}
