/**
 * atlas-three-terra-cona — Terrain-grounded Terra Cona capital cities (plazas, streets,
 * Meshopt GLB buildings, biome trees).
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts
 *
 * NOTE: This layer intentionally renders NO flat basemap plane! The ONE authoritative
 * Terra Cona 3D heightfield + v8 albedo + Google-Maps PBR crossfade lives inside
 * `AtlasThreeWorldTerrain`, meeting the ONE animated 3D `infiniteOcean` seamlessly.
 */
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  fingerprintTerraConaBuildingEdits,
  fingerprintTerraConaGeometryEdits,
  type AtlasGraphicsPresetId,
  type TerraConaBuildingEditsState,
  type TerraConaBuildingOverride,
  type TerraConaInteriorOptionsFields,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  buildTerraConaCityBlueprint,
  buildTerraConaSiteBlueprint,
  listTerraConaWorldSites,
  resolveTerraConaCityLod,
  terraConaCityInstanceBudget,
  terraConaRealmByCapital,
  type TerraConaBuildingInstance,
  type TerraConaBuildingKind,
  type TerraConaCityBlueprint,
  type TerraConaLodBand,
  type TerraConaMapStyle,
  type TerraConaRealm,
  type TerraConaRoadSegment,
  type TerraConaSiteBlueprint,
  type TerraConaTreeInstance,
  type TerraConaTreeKind,
  type TerraConaWorldSite,
} from '../../../domains/world/auenwelt';

type LoadedAssetPart = {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
};

type LoadedAsset = {
  readonly parts: readonly LoadedAssetPart[];
  readonly maxHorizRadius: number;
};

export type TerraConaCityHubInfo = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly active: boolean;
};

export type TerraConaBuildingPickHit = {
  readonly capital: string;
  readonly realm: string;
  readonly buildingId: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly kind: TerraConaBuildingKind;
  readonly siteName?: string;
  readonly customName?: string;
  readonly gmNote?: string;
  readonly rotationRad: number;
  readonly scale: number;
  readonly isCustom: boolean;
  readonly hasOverride: boolean;
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  readonly radiusWu: number;
} & TerraConaInteriorOptionsFields;

type ResolvedRenderItem = {
  readonly id: string;
  readonly assetId: string;
  readonly landmark: boolean;
  readonly kind: TerraConaBuildingKind;
  readonly siteName?: string;
  readonly customName?: string;
  readonly gmNote?: string;
  readonly worldX: number;
  readonly worldZ: number;
  readonly localX: number;
  readonly localZ: number;
  readonly rotationRad: number;
  readonly scale: number;
  readonly footprintRadius: number;
  readonly isCustom: boolean;
  readonly hasOverride: boolean;
  readonly capital: string;
  readonly realm: string;
} & TerraConaInteriorOptionsFields;

export type AtlasThreeTerraConaStats = {
  readonly enabled: boolean;
  readonly lod: TerraConaLodBand;
  readonly visibleCities: number;
  readonly visibleSites: number;
  readonly customBuildingCount: number;
  readonly instanceCount: number;
  readonly roadCount: number;
  readonly treeCount: number;
  readonly loadedAssets: number;
  readonly mapReady: boolean;
  readonly highlightDisposedCount: number;
};

export type AtlasThreeTerraConaSyncInput = {
  readonly enabled: boolean;
  readonly mapScale: 'world' | 'settlement' | 'interior';
  readonly span: number;
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly settlementCapital: string | null;
  readonly buildingEdits?: TerraConaBuildingEditsState | null;
  readonly terrainRevisionKey?: string;
  readonly mapReady?: boolean;
  readonly mapStyle?: TerraConaMapStyle;
  readonly sampleGroundY?: (x: number, z: number) => number;
};

function addTex(val: unknown, out: Set<THREE.Texture>): void {
  if (val instanceof THREE.Texture) out.add(val);
}

function collectTextures(material: THREE.Material, out: Set<THREE.Texture>): void {
  if (material instanceof THREE.MeshStandardMaterial) {
    addTex(material.map, out);
    addTex(material.normalMap, out);
    addTex(material.roughnessMap, out);
    addTex(material.metalnessMap, out);
    addTex(material.emissiveMap, out);
    addTex(material.aoMap, out);
    addTex(material.alphaMap, out);
    addTex(material.bumpMap, out);
    addTex(material.lightMap, out);
    addTex(material.envMap, out);
    addTex(material.displacementMap, out);
  }
  if (material instanceof THREE.MeshPhysicalMaterial) {
    addTex(material.clearcoatMap, out);
    addTex(material.clearcoatRoughnessMap, out);
    addTex(material.clearcoatNormalMap, out);
    addTex(material.sheenColorMap, out);
    addTex(material.sheenRoughnessMap, out);
    addTex(material.specularIntensityMap, out);
    addTex(material.specularColorMap, out);
    addTex(material.transmissionMap, out);
    addTex(material.thicknessMap, out);
    addTex(material.iridescenceMap, out);
    addTex(material.iridescenceThicknessMap, out);
  }
}

function disposeMaterialList(materials: readonly THREE.Material[], disposeTextures: boolean): void {
  const textures = new Set<THREE.Texture>();
  for (const mat of materials) {
    if (disposeTextures) collectTextures(mat, textures);
    mat.dispose();
  }
  for (const tex of textures) {
    tex.dispose();
  }
}

function createCobblestoneTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#5c5346';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;
  let seed = 13862026;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let r = 0; r < rows; r += 1) {
    const shift = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const x = c * cw + shift + 2;
      const y = r * rh + 2;
      const w = cw - 4;
      const h = rh - 4;
      const shade = 108 + Math.floor((rand() - 0.5) * 34);
      const warm = Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade + warm}, ${shade + Math.floor(warm * 0.5)}, ${shade - 10})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function tuneStandardMaterial(raw: THREE.Material): THREE.Material {
  const mat = raw.clone();
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.roughness = Math.max(0.62, Math.min(0.96, mat.roughness));
    mat.metalness = Math.max(0.0, Math.min(0.28, mat.metalness));
    // Ensure crisp shading on single-walled GLBs without hiding roofs or doorways
    mat.side = THREE.DoubleSide;
    mat.envMapIntensity = 0.65;
  }
  return mat;
}

type RawPart = {
  readonly geometry: THREE.BufferGeometry;
  readonly sourceMat: THREE.Material;
};

/**
 * KHR_mesh_quantization stores GLB positions/normals/UVs as normalized Int16/Uint16 buffers.
 * Calling `applyMatrix4`, `translate`, or `scale` directly on a normalized Int16BufferAttribute
 * in Three.js clamps/wraps vertices back into [-1, 1], shredding roofs and collapsing meshes
 * into hollow shells. Always unpack quantized attributes to plain Float32Array first!
 */
function dequantizeGeometryToFloat32(geometry: THREE.BufferGeometry): void {
  const keys = Object.keys(geometry.attributes);
  for (const key of keys) {
    const attr = geometry.getAttribute(key);
    if (!attr || !('array' in attr)) continue;
    const isFloat32 = attr.array instanceof Float32Array && !attr.normalized;
    if (isFloat32) continue;
    const count = attr.count;
    const itemSize = attr.itemSize;
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i += 1) {
      if (itemSize >= 1) out[i * itemSize] = attr.getX(i);
      if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
      if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
      if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i);
    }
    geometry.setAttribute(key, new THREE.BufferAttribute(out, itemSize, false));
  }
}

function mergeRawParts(parts: readonly RawPart[]): LoadedAssetPart[] {
  const byMatUuid = new Map<string, RawPart[]>();
  for (const part of parts) {
    const key = part.sourceMat.uuid;
    const list = byMatUuid.get(key) ?? [];
    list.push(part);
    byMatUuid.set(key, list);
  }
  const merged: LoadedAssetPart[] = [];
  for (const group of byMatUuid.values()) {
    const clonedMat = tuneStandardMaterial(group[0]!.sourceMat);
    if (group.length === 1) {
      merged.push({ geometry: group[0]!.geometry, material: clonedMat });
      continue;
    }
    const geos = group.map((p) => p.geometry);
    const combined = mergeGeometries(geos, false);
    if (!combined) {
      for (const p of group) {
        merged.push({ geometry: p.geometry, material: p === group[0] ? clonedMat : clonedMat.clone() });
      }
      continue;
    }
    for (const geo of geos) geo.dispose();
    merged.push({ geometry: combined, material: clonedMat });
  }
  return merged;
}

function buildTerrainConformingPlaza(
  blueprint: TerraConaCityBlueprint,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh {
  const r = blueprint.plaza.radius * scale;
  const rings = 3;
  const segs = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cy0 = sampleY(anchorX, anchorZ) + 0.22 * scale;
  positions.push(0, cy0, 0);
  uvs.push(0.5, 0.5);

  for (let ri = 1; ri <= rings; ri += 1) {
    const rr = (ri / rings) * r;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      const lx = Math.cos(a) * rr;
      const lz = Math.sin(a) * rr;
      const wy = sampleY(anchorX + lx, anchorZ + lz) + (ri === rings ? 0.02 : 0.21) * scale;
      positions.push(lx, wy, lz);
      uvs.push(0.5 + (lx / (r * 2)) * 4, 0.5 + (lz / (r * 2)) * 4);
    }
  }
  for (let si = 0; si < segs; si += 1) {
    const n = (si + 1) % segs;
    indices.push(0, 1 + n, 1 + si);
  }
  for (let ri = 1; ri < rings; ri += 1) {
    const prevBase = 1 + (ri - 1) * segs;
    const currBase = 1 + ri * segs;
    for (let si = 0; si < segs; si += 1) {
      const n = (si + 1) % segs;
      indices.push(prevBase + si, prevBase + n, currBase + n);
      indices.push(prevBase + si, currBase + n, currBase + si);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-plaza:${blueprint.capital}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}

function subdivideRoadPoints(
  pts: readonly { readonly x: number; readonly z: number }[],
): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i]!;
    out.push({ x: cur.x, z: cur.z });
    if (i + 1 < pts.length) {
      const next = pts[i + 1]!;
      out.push({ x: (cur.x + next.x) * 0.5, z: (cur.z + next.z) * 0.5 });
    }
  }
  return out;
}

function buildTerrainConformingRoadMesh(
  road: TerraConaRoadSegment,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const pts = subdivideRoadPoints(road.points);
  if (pts.length < 2) return null;
  const halfW = road.width * 0.5 * scale;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let accLen = 0;

  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    if (i > 0) {
      accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z) * scale;
    }
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tLen;
    const nz = tx / tLen;

    const lxL = (cur.x + nx * (road.width * 0.5)) * scale;
    const lzL = (cur.z + nz * (road.width * 0.5)) * scale;
    const lxR = (cur.x - nx * (road.width * 0.5)) * scale;
    const lzR = (cur.z - nz * (road.width * 0.5)) * scale;
    const yL = sampleY(anchorX + lxL, anchorZ + lzL) + 0.19 * scale;
    const yR = sampleY(anchorX + lxR, anchorZ + lzR) + 0.19 * scale;
    const yC = sampleY(anchorX + cur.x * scale, anchorZ + cur.z * scale) + 0.22 * scale;

    positions.push(lxL, yL, lzL);
    positions.push(cur.x * scale, yC, cur.z * scale);
    positions.push(lxR, yR, lzR);
    const v = accLen / Math.max(2, halfW * 3);
    uvs.push(0, v, 0.5, v, 1, v);
  }
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const b0 = i * 3;
    const b1 = (i + 1) * 3;
    indices.push(b0, b1, b1 + 1, b0, b1 + 1, b0 + 1);
    indices.push(b0 + 1, b1 + 1, b1 + 2, b0 + 1, b1 + 2, b0 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-road:${road.id}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  return mesh;
}

function crownColorForTree(kind: TerraConaTreeKind): number {
  switch (kind) {
    case 'pine':
      return 0x264f2c;
    case 'cypress':
      return 0x2c5b34;
    case 'palm':
      return 0x4b8730;
    case 'autumn':
      return 0xc97222;
    case 'cherry':
      return 0xe99ab7;
    default:
      return 0x3f7835;
  }
}

function buildStylizedTreeCrown(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'pine') {
    // 4 stacked flared spruce tiers with slight rotational offsets
    const tiers: readonly (readonly [number, number, number, number])[] = [
      [0.88, 0.95, 0.92, 0.0],
      [0.72, 0.92, 1.44, 0.42],
      [0.54, 0.88, 1.94, 0.91],
      [0.34, 0.86, 2.40, 1.37],
    ];
    for (const [r, h, y, rot] of tiers) {
      const cone = new THREE.ConeGeometry(r, h, 7);
      cone.rotateY(rot);
      cone.translate(0, y, 0);
      parts.push(cone);
    }
  } else if (kind === 'cypress') {
    const t1 = new THREE.ConeGeometry(0.42, 1.35, 7);
    t1.translate(0, 1.25, 0);
    const t2 = new THREE.ConeGeometry(0.36, 1.40, 7);
    t2.rotateY(0.5);
    t2.translate(0, 1.95, 0);
    const t3 = new THREE.ConeGeometry(0.24, 1.05, 6);
    t3.translate(0, 2.65, 0);
    parts.push(t1, t2, t3);
  } else if (kind === 'palm') {
    // 7 arching tapered radiating palm fronds (ZERO squashed ball!)
    const frondCount = 7;
    for (let i = 0; i < frondCount; i += 1) {
      const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.14;
      const frond = new THREE.ConeGeometry(0.22, 1.55, 4);
      frond.scale(1.0, 1.0, 0.24);
      frond.translate(0, 0.72, 0);
      frond.rotateZ(-(1.05 + (i % 3) * 0.16));
      frond.rotateY(angle);
      frond.translate(0.14, 1.58, 0);
      parts.push(frond);
    }
  } else if (kind === 'cherry') {
    // Airy spreading sakura blossom clusters
    const clusters: readonly (readonly [number, number, number, number, number])[] = [
      [0.0, 1.55, 0.0, 0.62, 0.56],
      [0.44, 1.38, 0.22, 0.50, 0.45],
      [-0.42, 1.42, 0.26, 0.48, 0.44],
      [0.18, 1.34, -0.45, 0.46, 0.42],
      [-0.30, 1.62, -0.26, 0.44, 0.40],
      [0.36, 1.68, -0.10, 0.36, 0.34],
    ];
    for (const [x, y, z, rx, ry] of clusters) {
      const lobe = new THREE.IcosahedronGeometry(rx, 1);
      lobe.scale(1.08, ry / rx, 1.04);
      lobe.translate(x, y, z);
      parts.push(lobe);
    }
  } else {
    // Sculpted 5-lobe broadleaf / autumn canopy (oak/beech/maple silhouette)
    const lobes: readonly (readonly [number, number, number, number])[] = [
      [0.0, 1.58, 0.0, 0.62],
      [0.42, 1.32, 0.24, 0.46],
      [-0.38, 1.36, -0.22, 0.48],
      [-0.24, 1.42, 0.38, 0.42],
      [0.30, 1.46, -0.34, 0.40],
    ];
    for (const [x, y, z, r] of lobes) {
      const lobe = new THREE.IcosahedronGeometry(r, 1);
      lobe.scale(1.0, 0.88, 1.0);
      lobe.translate(x, y, z);
      parts.push(lobe);
    }
  }
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeVertexNormals();
  return merged;
}

export class AtlasThreeTerraConaLayer {
  readonly group = new THREE.Group();
  private loader: GLTFLoader | null = null;
  private loaderLoad: Promise<GLTFLoader> | null = null;
  private readonly cache = new Map<string, LoadedAsset>();
  private readonly inflight = new Map<string, Promise<LoadedAsset | null>>();
  private readonly cityGroups = new Map<string, THREE.Group>();
  private readonly siteGroups = new Map<string, THREE.Group>();
  private customGroup: THREE.Group | null = null;
  private readonly cityAnchors = new Map<string, { x: number; z: number; radius: number }>();
  private readonly pickableMeshes: THREE.InstancedMesh[] = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private hoverRing: THREE.Mesh | null = null;
  private selectedRing: THREE.Mesh | null = null;
  private hoverRingGeo: THREE.RingGeometry | null = null;
  private selectedRingGeo: THREE.RingGeometry | null = null;
  private hoverRingMat: THREE.MeshBasicMaterial | null = null;
  private selectedRingMat: THREE.MeshBasicMaterial | null = null;
  private hoveredCapital: string | null = null;
  private hoveredBuildingId: string | null = null;
  private selectedCapital: string | null = null;
  private selectedBuildingId: string | null = null;
  private activeSettlementTransform: {
    readonly capital: string;
    readonly worldAnchorX: number;
    readonly worldAnchorZ: number;
    readonly canvasAnchorX: number;
    readonly canvasAnchorZ: number;
    readonly cityScale: number;
  } | null = null;
  private highlightDisposedCount = 0;
  private cobbleTexture: THREE.CanvasTexture | null = null;
  private roadMaterial: THREE.MeshStandardMaterial | null = null;
  private trunkGeo: THREE.BufferGeometry | null = null;
  private palmTrunkGeo: THREE.BufferGeometry | null = null;
  private trunkMat: THREE.MeshStandardMaterial | null = null;
  private crownGeos = new Map<TerraConaTreeKind, THREE.BufferGeometry>();
  private crownMats = new Map<TerraConaTreeKind, THREE.MeshStandardMaterial>();
  private enabled = false;
  private lastLod: TerraConaLodBand = 'hidden';
  private lastInstanceCount = 0;
  private lastRoadCount = 0;
  private lastTreeCount = 0;
  private lastVisibleCities = 0;
  private lastVisibleSites = 0;
  private lastCustomBuildingCount = 0;
  private lastMapReady = false;
  private lastSyncKey = '';
  private lastMetadataFp = '';
  private disposed = false;
  private syncing = false;
  private pendingSync: AtlasThreeTerraConaSyncInput | null = null;
  private readonly hubScratch: { x: number; z: number; radius: number; active: boolean } = {
    x: 0,
    z: 0,
    radius: 0,
    active: false,
  };

  constructor() {
    this.group.name = 'atlas3:terra-cona';
  }

  private ensureHighlightRings(): void {
    if (this.disposed) return;
    if (!this.hoverRing) {
      this.hoverRingGeo = new THREE.RingGeometry(0.86, 1.08, 32);
      this.hoverRingGeo.rotateX(-Math.PI / 2);
      this.hoverRingMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b, // Gold / Amber = hover feedback (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.hoverRing = new THREE.Mesh(this.hoverRingGeo, this.hoverRingMat);
      this.hoverRing.name = 'atlas3:terra-cona-hover-ring';
      this.hoverRing.visible = false;
      this.hoverRing.renderOrder = 25;
      this.group.add(this.hoverRing);
    }
    if (!this.selectedRing) {
      this.selectedRingGeo = new THREE.RingGeometry(0.82, 1.12, 32);
      this.selectedRingGeo.rotateX(-Math.PI / 2);
      this.selectedRingMat = new THREE.MeshBasicMaterial({
        color: 0x06b6d4, // Cyan / Teal = selected / active (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.selectedRing = new THREE.Mesh(this.selectedRingGeo, this.selectedRingMat);
      this.selectedRing.name = 'atlas3:terra-cona-selected-ring';
      this.selectedRing.visible = false;
      this.selectedRing.renderOrder = 26;
      this.group.add(this.selectedRing);
    }
  }

  private disposeHighlightRings(): void {
    this.hoveredCapital = null;
    this.hoveredBuildingId = null;
    this.selectedCapital = null;
    this.selectedBuildingId = null;
    if (this.hoverRing) {
      this.group.remove(this.hoverRing);
      this.hoverRing = null;
    }
    if (this.selectedRing) {
      this.group.remove(this.selectedRing);
      this.selectedRing = null;
    }
    if (this.hoverRingGeo) {
      this.hoverRingGeo.dispose();
      this.hoverRingGeo = null;
      this.highlightDisposedCount += 1;
    }
    if (this.selectedRingGeo) {
      this.selectedRingGeo.dispose();
      this.selectedRingGeo = null;
      this.highlightDisposedCount += 1;
    }
    if (this.hoverRingMat) {
      this.hoverRingMat.dispose();
      this.hoverRingMat = null;
    }
    if (this.selectedRingMat) {
      this.selectedRingMat.dispose();
      this.selectedRingMat = null;
    }
  }

  private findInstanceWorldTransform(
    buildingId: string,
  ): { readonly x: number; readonly y: number; readonly z: number; readonly radius: number } | null {
    for (const mesh of this.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const idx = instances.findIndex((item) => item.id === buildingId);
      if (idx < 0) continue;
      const item = instances[idx]!;
      mesh.getMatrixAt(idx, this.tmpMat);
      this.tmpMat.premultiply(mesh.matrixWorld);
      this.tmpMat.decompose(this.tmpPos, this.tmpQuat, this.tmpScale);
      const assetRadius =
        typeof mesh.userData.terraConaAssetRadius === 'number'
          ? mesh.userData.terraConaAssetRadius
          : item.landmark
            ? 3.2
            : 2.1;
      const worldScale = Math.max(Math.abs(this.tmpScale.x), Math.abs(this.tmpScale.z));
      return {
        x: this.tmpPos.x,
        y: this.tmpPos.y,
        z: this.tmpPos.z,
        radius: Math.max(1.6, assetRadius * worldScale),
      };
    }
    return null;
  }

  private getCanvasRingPosForId(
    buildingId: string,
  ): { readonly x: number; readonly y: number; readonly z: number } | null {
    const tr = this.findInstanceWorldTransform(buildingId);
    return tr ? { x: tr.x, y: tr.y, z: tr.z } : null;
  }

  setHoveredBuilding(hit: TerraConaBuildingPickHit | null): void {
    if (this.disposed) return;
    if (!hit) {
      this.hoveredCapital = null;
      this.hoveredBuildingId = null;
      if (this.hoverRing) this.hoverRing.visible = false;
      return;
    }
    this.ensureHighlightRings();
    if (!this.hoverRing) return;
    this.hoveredCapital = hit.capital;
    this.hoveredBuildingId = hit.buildingId;
    const pos = this.getCanvasRingPosForId(hit.buildingId);
    this.hoverRing.position.set(
      pos ? pos.x : hit.worldX,
      (pos ? pos.y : hit.worldY) + 0.18,
      pos ? pos.z : hit.worldZ,
    );
    this.hoverRing.scale.setScalar(Math.max(1.8, hit.radiusWu));
    this.hoverRing.visible = true;
  }

  /** Convert a canvas ground point (e.g. from raycast) to canonical Terra Cona world coordinates. */
  canvasPointToWorld(canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } {
    const tr = this.activeSettlementTransform;
    if (!tr) return { x: canvasX, z: canvasZ };
    return {
      x: tr.worldAnchorX + (canvasX - tr.canvasAnchorX) / tr.cityScale,
      z: tr.worldAnchorZ + (canvasZ - tr.canvasAnchorZ) / tr.cityScale,
    };
  }

  setSelectedBuilding(hit: TerraConaBuildingPickHit | null): void {
    if (this.disposed) return;
    if (!hit) {
      this.selectedCapital = null;
      this.selectedBuildingId = null;
      if (this.selectedRing) this.selectedRing.visible = false;
      return;
    }
    this.ensureHighlightRings();
    if (!this.selectedRing) return;
    this.selectedCapital = hit.capital;
    this.selectedBuildingId = hit.buildingId;
    // Wait: highlight rings live in canvas-space (scene coords), so place them at inst world matrix position.
    if (this.selectedRing) {
      const hitMesh = this.getCanvasRingPosForId(hit.buildingId);
      const rx = hitMesh ? hitMesh.x : hit.worldX;
      const ry = hitMesh ? hitMesh.y : hit.worldY;
      const rz = hitMesh ? hitMesh.z : hit.worldZ;
      this.selectedRing.position.set(rx, ry + 0.22, rz);
      this.selectedRing.scale.setScalar(Math.max(2.0, hit.radiusWu * 1.06));
      this.selectedRing.visible = true;
    }
  }

  private toPickHit(
    inst: THREE.InstancedMesh,
    instanceId: number,
  ): TerraConaBuildingPickHit | null {
    const instances = inst.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
    if (!instances || instanceId < 0 || instanceId >= instances.length) return null;
    const item = instances[instanceId];
    if (!item) return null;
    inst.getMatrixAt(instanceId, this.tmpMat);
    this.tmpMat.premultiply(inst.matrixWorld);
    this.tmpMat.decompose(this.tmpPos, this.tmpQuat, this.tmpScale);
    const assetRadius =
      typeof inst.userData.terraConaAssetRadius === 'number'
        ? inst.userData.terraConaAssetRadius
        : item.landmark
          ? 3.2
          : 2.1;
    const worldScale = Math.max(this.tmpScale.x, this.tmpScale.z);
    const radiusWu = Math.max(1.6, assetRadius * worldScale);
    const worldPos = this.tmpPos.clone();
    return {
      capital: item.capital,
      realm: item.realm,
      buildingId: item.id,
      assetId: item.assetId,
      landmark: item.landmark,
      kind: item.kind,
      ...(item.siteName ? { siteName: item.siteName } : {}),
      ...(item.customName ? { customName: item.customName } : {}),
      ...(item.gmNote ? { gmNote: item.gmNote } : {}),
      ...(item.interiorUpperFloors !== undefined ? { interiorUpperFloors: item.interiorUpperFloors } : {}),
      ...(item.interiorHasCellar !== undefined ? { interiorHasCellar: item.interiorHasCellar } : {}),
      ...(item.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: item.interiorHasSecretDungeon } : {}),
      ...(item.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: item.interiorDungeonTheme } : {}),
      ...(item.interiorSeedOffset !== undefined ? { interiorSeedOffset: item.interiorSeedOffset } : {}),
      ...(item.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: item.interiorSecretForPlayers } : {}),
      rotationRad: item.rotationRad,
      scale: item.scale,
      isCustom: item.isCustom,
      hasOverride: item.hasOverride,
      worldX: item.worldX,
      worldY: worldPos.y,
      worldZ: item.worldZ,
      radiusWu,
    };
  }

  /** Raycast active Terra Cona InstancedMesh buildings and map instanceId → stable building ref. */
  pickBuilding(raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.enabled || this.pickableMeshes.length === 0) return null;
    this.group.updateMatrixWorld(true);
    const hits = raycaster.intersectObjects(this.pickableMeshes, false);
    for (const hit of hits) {
      if (!(hit.object instanceof THREE.InstancedMesh)) continue;
      if (typeof hit.instanceId !== 'number') continue;
      const mapped = this.toPickHit(hit.object, hit.instanceId);
      if (mapped) return mapped;
    }
    return null;
  }

  /** Deterministic list of currently rendered building hits (used by accessibility & E2E). */
  listRenderedBuildings(capital?: string): TerraConaBuildingPickHit[] {
    if (this.disposed || !this.enabled) return [];
    this.group.updateMatrixWorld(true);
    const seen = new Set<string>();
    const out: TerraConaBuildingPickHit[] = [];
    for (const mesh of this.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      for (let i = 0; i < instances.length; i += 1) {
        const item = instances[i]!;
        if (capital && item.capital !== capital) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const hit = this.toPickHit(mesh, i);
        if (hit) out.push(hit);
      }
    }
    return out;
  }

  getBuildingHitById(buildingId: string): TerraConaBuildingPickHit | null {
    if (this.disposed || !this.enabled) return null;
    this.group.updateMatrixWorld(true);
    for (const mesh of this.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const idx = instances.findIndex((item) => item.id === buildingId);
      if (idx >= 0) return this.toPickHit(mesh, idx);
    }
    return null;
  }

  /** Return exact scene/canvas transform & radius for placing the 3D transform gizmo on a selected building. */
  getBuildingCanvasTransform(
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (this.disposed || !this.enabled) return null;
    this.group.updateMatrixWorld(true);
    const tr = this.findInstanceWorldTransform(buildingId);
    return tr
      ? { canvasX: tr.x, canvasY: tr.y, canvasZ: tr.z, radius: tr.radius }
      : null;
  }

  /** Update non-geometry pick metadata (customName/gmNote/interior*) in place without disposing meshes. */
  private syncPickMetadata(edits: TerraConaBuildingEditsState | null | undefined): void {
    const overrides = edits?.overrides ?? {};
    const customById = new Map<string, TerraConaBuildingEditsState['customBuildings'][number]>();
    if (edits) {
      for (const b of edits.customBuildings) {
        customById.set(b.id, b);
      }
    }
    for (const mesh of this.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      mesh.userData.terraConaInstances = instances.map((item) => {
        if (item.isCustom) {
          const cb = customById.get(item.id);
          if (!cb) return item;
          return {
            ...item,
            customName: cb.customName,
            gmNote: cb.gmNote,
            interiorUpperFloors: cb.interiorUpperFloors,
            interiorHasCellar: cb.interiorHasCellar,
            interiorHasSecretDungeon: cb.interiorHasSecretDungeon,
            interiorDungeonTheme: cb.interiorDungeonTheme,
            interiorSeedOffset: cb.interiorSeedOffset,
            interiorSecretForPlayers: cb.interiorSecretForPlayers,
          };
        }
        const ov = Object.hasOwn(overrides, item.id) ? overrides[item.id] : undefined;
        return {
          ...item,
          customName: ov?.customName,
          gmNote: ov?.gmNote,
          interiorUpperFloors: ov?.interiorUpperFloors,
          interiorHasCellar: ov?.interiorHasCellar,
          interiorHasSecretDungeon: ov?.interiorHasSecretDungeon,
          interiorDungeonTheme: ov?.interiorDungeonTheme,
          interiorSeedOffset: ov?.interiorSeedOffset,
          interiorSecretForPlayers: ov?.interiorSecretForPlayers,
          hasOverride: Boolean(ov),
        };
      });
    }
  }

  private rebuildPickableMeshes(): void {
    this.pickableMeshes.length = 0;
    const collect = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && Array.isArray(obj.userData.terraConaInstances)) {
          this.pickableMeshes.push(obj);
        }
      });
    };
    for (const city of this.cityGroups.values()) collect(city);
    for (const site of this.siteGroups.values()) collect(site);
    if (this.customGroup) collect(this.customGroup);
  }

  private resolveOverrideItems(
    baseItems: readonly TerraConaBuildingInstance[],
    meta: {
      readonly capital: string;
      readonly realm: string;
      readonly kind: TerraConaBuildingKind;
      readonly siteName?: string;
    },
    canvasAnchorX: number,
    canvasAnchorZ: number,
    worldAnchorX: number,
    worldAnchorZ: number,
    cityScale: number,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
  ): ResolvedRenderItem[] {
    const out: ResolvedRenderItem[] = [];
    for (const item of baseItems) {
      const ov = Object.hasOwn(overrides, item.id) ? overrides[item.id] : undefined;
      if (ov?.deleted === true) continue;
      const assetId = ov?.assetId && TERRA_CONA_ASSET_BY_ID.has(ov.assetId) ? ov.assetId : item.assetId;
      // Canonical world-space coordinates persisted in overrides
      const worldX = ov?.x !== undefined ? ov.x : worldAnchorX + item.x;
      const worldZ = ov?.z !== undefined ? ov.z : worldAnchorZ + item.z;
      const localX = (worldX - worldAnchorX) * cityScale;
      const localZ = (worldZ - worldAnchorZ) * cityScale;
      out.push({
        id: item.id,
        assetId,
        landmark: item.landmark,
        kind: meta.kind,
        ...(meta.siteName ? { siteName: meta.siteName } : {}),
        ...(ov?.customName ? { customName: ov.customName } : {}),
        ...(ov?.gmNote ? { gmNote: ov.gmNote } : {}),
        ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
        ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
        ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
        ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
        ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
        ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
        worldX,
        worldZ,
        localX,
        localZ,
        rotationRad: ov?.rotationRad !== undefined ? ov.rotationRad : item.rotationRad,
        scale: ov?.scale !== undefined ? ov.scale : item.scale,
        footprintRadius: item.footprintRadius,
        isCustom: false,
        hasOverride: Boolean(ov),
        capital: meta.capital,
        realm: meta.realm,
      });
    }
    return out;
  }

  private refreshSelectedRing(): void {
    if (!this.selectedBuildingId) return;
    const updated = this.getBuildingHitById(this.selectedBuildingId);
    if (!updated) {
      this.selectedCapital = null;
      this.selectedBuildingId = null;
      if (this.selectedRing) this.selectedRing.visible = false;
      return;
    }
    this.setSelectedBuilding(updated);
  }

  private refreshHoveredRing(): void {
    if (!this.hoveredBuildingId) return;
    const updated = this.getBuildingHitById(this.hoveredBuildingId);
    if (!updated) {
      this.hoveredCapital = null;
      this.hoveredBuildingId = null;
      if (this.hoverRing) this.hoverRing.visible = false;
      return;
    }
    this.setHoveredBuilding(updated);
  }

  private ensureRoadMaterial(): THREE.MeshStandardMaterial {
    if (!this.roadMaterial) {
      this.cobbleTexture = createCobblestoneTexture();
      this.roadMaterial = new THREE.MeshStandardMaterial({
        map: this.cobbleTexture ?? undefined,
        color: this.cobbleTexture ? 0xd8cec0 : 0x8f826e,
        roughness: 0.9,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }
    return this.roadMaterial;
  }

  private ensureTreeResources(kind: TerraConaTreeKind): {
    trunkGeo: THREE.BufferGeometry;
    trunkMat: THREE.MeshStandardMaterial;
    crownGeo: THREE.BufferGeometry;
    crownMat: THREE.MeshStandardMaterial;
  } {
    if (!this.trunkGeo) {
      const geo = new THREE.CylinderGeometry(0.10, 0.18, 1.15, 6);
      geo.translate(0, 0.575, 0);
      this.trunkGeo = geo;
    }
    if (!this.palmTrunkGeo) {
      const segs: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i += 1) {
        const s = new THREE.CylinderGeometry(0.08 - i * 0.008, 0.13 - i * 0.01, 0.44, 6);
        s.rotateZ(-0.10 - i * 0.04);
        s.translate(i * 0.045, 0.22 + i * 0.40, 0);
        segs.push(s);
      }
      const curved = mergeGeometries(segs, false) ?? segs[0]!;
      for (const s of segs) {
        if (s !== curved) s.dispose();
      }
      curved.computeVertexNormals();
      this.palmTrunkGeo = curved;
    }
    if (!this.trunkMat) {
      this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c432d, roughness: 0.94, metalness: 0 });
    }
    let crownGeo = this.crownGeos.get(kind);
    if (!crownGeo) {
      crownGeo = buildStylizedTreeCrown(kind);
      this.crownGeos.set(kind, crownGeo);
    }
    let crownMat = this.crownMats.get(kind);
    if (!crownMat) {
      crownMat = new THREE.MeshStandardMaterial({
        color: crownColorForTree(kind),
        roughness: 0.86,
        metalness: 0,
      });
      this.crownMats.set(kind, crownMat);
    }
    return {
      trunkGeo: kind === 'palm' ? this.palmTrunkGeo : this.trunkGeo,
      trunkMat: this.trunkMat,
      crownGeo,
      crownMat,
    };
  }
  private ensureLoader(): Promise<GLTFLoader> {
    if (this.loader) return Promise.resolve(this.loader);
    if (!this.loaderLoad) {
      this.loaderLoad = Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]).then(([gltf, meshopt]) => {
        if (this.disposed) {
          throw new Error('TerraConaLayer disposed before GLTFLoader ready');
        }
        const loader = new gltf.GLTFLoader();
        loader.setMeshoptDecoder(meshopt.MeshoptDecoder);
        loader.crossOrigin = 'anonymous';
        this.loader = loader;
        return loader;
      });
    }
    return this.loaderLoad;
  }

  getStats(): AtlasThreeTerraConaStats {
    return {
      enabled: this.enabled,
      lod: this.lastLod,
      visibleCities: this.lastVisibleCities,
      visibleSites: this.lastVisibleSites,
      customBuildingCount: this.lastCustomBuildingCount,
      instanceCount: this.lastInstanceCount,
      roadCount: this.lastRoadCount,
      treeCount: this.lastTreeCount,
      loadedAssets: this.cache.size,
      mapReady: this.lastMapReady,
      highlightDisposedCount: this.highlightDisposedCount,
    };
  }

  getNearestCityHub(cameraX: number, cameraZ: number): TerraConaCityHubInfo {
    let bestDistSq = Infinity;
    let best: { x: number; z: number; radius: number } | null = null;
    for (const anchor of this.cityAnchors.values()) {
      const dx = anchor.x - cameraX;
      const dz = anchor.z - cameraZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = anchor;
      }
    }
    if (!best) {
      this.hubScratch.x = 0;
      this.hubScratch.z = 0;
      this.hubScratch.radius = 0;
      this.hubScratch.active = false;
      return this.hubScratch;
    }
    this.hubScratch.x = best.x;
    this.hubScratch.z = best.z;
    this.hubScratch.radius = best.radius;
    this.hubScratch.active = true;
    return this.hubScratch;
  }

  handleContextRestored(): void {
    if (this.cobbleTexture) this.cobbleTexture.needsUpdate = true;
    const seen = new Set<THREE.Texture>();
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        collectTextures(part.material, seen);
      }
    }
    for (const tex of seen) {
      tex.needsUpdate = true;
    }
  }

  async sync(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    if (this.syncing) {
      this.pendingSync = input;
      return false;
    }
    this.syncing = true;
    let changed = false;
    let current: AtlasThreeTerraConaSyncInput | null = input;
    try {
      while (current && !this.disposed) {
        const subChanged = await this.syncNow(current);
        changed = changed || subChanged;
        current = this.pendingSync;
        this.pendingSync = null;
      }
    } finally {
      this.syncing = false;
    }
    return changed;
  }

  private async syncNow(input: AtlasThreeTerraConaSyncInput): Promise<boolean> {
    if (this.disposed) return false;
    if (typeof input.mapReady === 'boolean') {
      this.lastMapReady = input.mapReady;
    }
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const hiddenForPolitical =
      mapStyle === 'political' && input.mapScale === 'world' && input.span >= 140;
    const lod =
      input.enabled && !hiddenForPolitical
        ? resolveTerraConaCityLod({ span: input.span, mapScale: input.mapScale })
        : 'hidden';
    const terrainRev = input.terrainRevisionKey ?? '';
    const geomFp = fingerprintTerraConaGeometryEdits(input.buildingEdits);
    const metaFp = fingerprintTerraConaBuildingEdits(input.buildingEdits);
    const spanBucket = Math.round(input.span / 20);
    const syncKey = input.enabled
      ? `${input.mapScale}:${mapStyle}:${lod}:${input.presetId}:${input.settlementCapital ?? ''}:${terrainRev}:${geomFp}:${spanBucket}:${Math.round(input.cameraX / 12)}:${Math.round(input.cameraZ / 12)}`
      : 'disabled';
    if (syncKey === this.lastSyncKey && this.enabled === input.enabled && this.lastLod === lod) {
      if (metaFp !== this.lastMetadataFp) {
        this.syncPickMetadata(input.buildingEdits);
        this.lastMetadataFp = metaFp;
      }
      return false;
    }
    this.enabled = input.enabled;
    this.group.visible = input.enabled;
    if (!input.enabled || lod === 'hidden') {
      const hadAny =
        this.cityGroups.size > 0 || this.siteGroups.size > 0 || this.customGroup !== null;
      this.clearCities();
      this.lastSyncKey = syncKey;
      this.lastLod = lod;
      this.lastInstanceCount = 0;
      this.lastRoadCount = 0;
      this.lastTreeCount = 0;
      this.lastVisibleCities = 0;
      this.lastVisibleSites = 0;
      this.lastCustomBuildingCount = 0;
      return hadAny;
    }

    const overrides = input.buildingEdits?.overrides ?? {};
    const cities = this.resolveVisibleRealms(input);
    const budget = terraConaCityInstanceBudget(input.presetId);
    const needed = new Set<string>();
    const neededSites = new Set<string>();
    let instanceCount = 0;
    let roadCount = 0;
    let treeCount = 0;
    let anyFailed = false;
    this.activeSettlementTransform = null;

    const finalizeSyncState = (): void => {
      this.rebuildPickableMeshes();
      this.refreshSelectedRing();
      this.refreshHoveredRing();
    };

    for (const realm of cities) {
      needed.add(realm.capital);
      const isSettlement = input.mapScale === 'settlement';
      const radius = isSettlement ? 52 : Math.max(20, realm.cityRadiusWu * 0.88);
      const blueprint = buildTerraConaCityBlueprint({
        capital: realm.capital,
        radius,
        maxInstances: budget,
        skipWorldLandCheck: isSettlement,
      });
      if (!blueprint) continue;
      let worldAnchorX = blueprint.anchorX;
      let worldAnchorZ = blueprint.anchorZ;
      if (isSettlement) {
        const worldRefBp = buildTerraConaCityBlueprint({
          capital: realm.capital,
          radius: Math.max(20, realm.cityRadiusWu * 0.88),
          maxInstances: 16,
        });
        if (worldRefBp) {
          worldAnchorX = worldRefBp.anchorX;
          worldAnchorZ = worldRefBp.anchorZ;
        }
        this.activeSettlementTransform = {
          capital: realm.capital,
          worldAnchorX,
          worldAnchorZ,
          canvasAnchorX: 500,
          canvasAnchorZ: 500,
          cityScale: 5.2,
        };
      }
      const mountedCount = await this.ensureCity(
        realm,
        blueprint,
        lod,
        input,
        overrides,
        geomFp,
        worldAnchorX,
        worldAnchorZ,
      );
      if (this.disposed) return true;
      if (this.pendingSync !== null) {
        this.lastSyncKey = '';
        finalizeSyncState();
        return true;
      }
      if (mountedCount === null) {
        anyFailed = true;
      } else if (this.cityGroups.has(realm.capital)) {
        instanceCount += mountedCount;
        roadCount += blueprint.roads.length;
        treeCount += mapStyle === 'political' ? 0 : blueprint.trees.length;
      }
    }

    // 2) Secondary towns & Dungeon/POI landmarks from terra-cona-canonical-world.ts (world scale)
    if (input.mapScale === 'world') {
      const reach = Math.max(105, input.span * 1.45);
      const reachSq = reach * reach;
      const visibleSites = listTerraConaWorldSites().filter((site) => {
        const dx = site.x - input.cameraX;
        const dz = site.z - input.cameraZ;
        return dx * dx + dz * dz <= reachSq;
      });
      for (const site of visibleSites) {
        neededSites.add(site.id);
        const bp = buildTerraConaSiteBlueprint(site.id);
        if (!bp) continue;
        const mountedSiteCount = await this.ensureWorldSite(site, bp, lod, input, overrides, geomFp);
        if (this.disposed) return true;
        if (this.pendingSync !== null) {
          this.lastSyncKey = '';
          finalizeSyncState();
          return true;
        }
        if (mountedSiteCount === null) {
          anyFailed = true;
        } else if (this.siteGroups.has(site.id)) {
          instanceCount += mountedSiteCount;
          roadCount += bp.roads.length;
          treeCount += mapStyle === 'political' ? 0 : bp.trees.length;
        }
      }
    }

    // 3) Custom GM-placed buildings using any of the 54 Meshopt assets
    const customList = (input.buildingEdits?.customBuildings ?? []).filter((b) =>
      input.mapScale === 'world' ? true : b.capital === input.settlementCapital,
    );
    const mountedCustomCount = await this.ensureCustomBuildings(customList, lod, input, geomFp);
    if (this.disposed) return true;
    if (this.pendingSync !== null) {
      this.lastSyncKey = '';
      finalizeSyncState();
      return true;
    }
    if (mountedCustomCount === null) {
      anyFailed = true;
    } else {
      instanceCount += mountedCustomCount;
    }

    for (const [capital, group] of [...this.cityGroups.entries()]) {
      if (!needed.has(capital)) {
        this.disposeCity(capital, group, false);
      }
    }
    for (const [siteId, group] of [...this.siteGroups.entries()]) {
      if (!neededSites.has(siteId)) {
        this.disposeSite(siteId, group);
      }
    }
    finalizeSyncState();
    this.lastMetadataFp = metaFp;
    this.lastLod = lod;
    // Do NOT latch syncKey if any city/site/custom group failed to mount (allows automatic retry).
    this.lastSyncKey = anyFailed ? '' : syncKey;
    this.lastVisibleCities = this.cityGroups.size;
    this.lastVisibleSites = this.siteGroups.size;
    this.lastCustomBuildingCount = mountedCustomCount ?? 0;
    this.lastInstanceCount = instanceCount;
    this.lastRoadCount = roadCount;
    this.lastTreeCount = treeCount;
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.clearCities();
    this.disposeHighlightRings();
    this.inflight.clear();
    this.pendingSync = null;
    this.loader = null;
    this.loaderLoad = null;
    const allMats: THREE.Material[] = [];
    for (const asset of this.cache.values()) {
      for (const part of asset.parts) {
        part.geometry.dispose();
        allMats.push(part.material);
      }
    }
    disposeMaterialList(allMats, true);
    this.cache.clear();
    if (this.roadMaterial) {
      this.roadMaterial.dispose();
      this.roadMaterial = null;
    }
    if (this.cobbleTexture) {
      this.cobbleTexture.dispose();
      this.cobbleTexture = null;
    }
    if (this.trunkGeo) {
      this.trunkGeo.dispose();
      this.trunkGeo = null;
    }
    if (this.palmTrunkGeo) {
      this.palmTrunkGeo.dispose();
      this.palmTrunkGeo = null;
    }
    if (this.trunkMat) {
      this.trunkMat.dispose();
      this.trunkMat = null;
    }
    for (const g of this.crownGeos.values()) g.dispose();
    this.crownGeos.clear();
    for (const m of this.crownMats.values()) m.dispose();
    this.crownMats.clear();
  }

  private resolveVisibleRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
    if (input.mapScale === 'settlement') {
      const realm = input.settlementCapital
        ? terraConaRealmByCapital(input.settlementCapital)
        : null;
      return realm ? [realm] : [];
    }
    const reach = Math.max(95, input.span * 1.4);
    return TERRA_CONA_REALMS.filter((realm) => {
      const dx = realm.capitalX - input.cameraX;
      const dy = realm.capitalY - input.cameraZ;
      return dx * dx + dy * dy <= reach * reach;
    });
  }

  private mountResolvedInstances(
    targetGroup: THREE.Group,
    items: readonly ResolvedRenderItem[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    assetLod: 'game' | 'lod1',
    sampleY: (wx: number, wz: number) => number,
    tag: string,
  ): number {
    const byAsset = new Map<string, ResolvedRenderItem[]>();
    for (const inst of items) {
      const list = byAsset.get(inst.assetId) ?? [];
      list.push(inst);
      byAsset.set(inst.assetId, list);
    }
    const dummy = new THREE.Object3D();
    let mountedMeshCount = 0;
    for (const [assetId, list] of byAsset) {
      const loaded = this.cache.get(`${assetId}:${assetLod}`);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        inst.name = `atlas3:terra-cona-inst:${tag}:${assetId}`;
        inst.userData.terraConaAssetId = assetId;
        inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
        inst.userData.terraConaInstances = list;
        list.forEach((item, index) => {
          const lx = item.localX;
          const lz = item.localZ;
          const wx = anchorX + lx;
          const wz = anchorZ + lz;
          const r = item.footprintRadius * 0.55 * cityScale;
          const centerY = sampleY(wx, wz);
          const maxCornerY = Math.max(
            centerY,
            sampleY(wx + r, wz),
            sampleY(wx - r, wz),
            sampleY(wx, wz + r),
            sampleY(wx, wz - r),
          );
          const groundY = centerY + (maxCornerY - centerY) * 0.45 + 0.04 * cityScale;
          dummy.position.set(lx, groundY, lz);
          dummy.rotation.set(0, item.rotationRad, 0);
          dummy.scale.setScalar(item.scale * cityScale);
          dummy.updateMatrix();
          inst.setMatrixAt(index, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        targetGroup.add(inst);
        mountedMeshCount += 1;
      }
    }
    return mountedMeshCount;
  }

  private async ensureCity(
    realm: TerraConaRealm,
    blueprint: TerraConaCityBlueprint,
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
    worldAnchorX: number,
    worldAnchorZ: number,
  ): Promise<number | null> {
    const isSettlement = input.mapScale === 'settlement';
    const cityScale = isSettlement ? 5.2 : 1.0;
    const anchorX = isSettlement ? 500 : blueprint.anchorX;
    const anchorZ = isSettlement ? 500 : blueprint.anchorZ;
    const resolvedItems = this.resolveOverrideItems(
      blueprint.instances,
      { capital: realm.capital, realm: realm.name, kind: 'capital_building' },
      anchorX,
      anchorZ,
      worldAnchorX,
      worldAnchorZ,
      cityScale,
      overrides,
    );
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const key = `${realm.capital}:${lod}:${mapStyle}:${input.mapScale}:${input.terrainRevisionKey ?? ''}:${editsFp}:${resolvedItems.length}:${Math.round(anchorX)}:${Math.round(anchorZ)}`;
    const existing = this.cityGroups.get(realm.capital);
    if (existing && existing.userData.terraKey === key) {
      return resolvedItems.length;
    }

    const assetLod = lod === 'game' ? 'game' : 'lod1';
    const assetIds = [...new Set(resolvedItems.map((inst) => inst.assetId))];
    await Promise.all(assetIds.map((id) => this.loadAsset(id, assetLod)));
    if (this.disposed || this.pendingSync !== null) return resolvedItems.length;

    if (existing) this.disposeCity(realm.capital, existing, false);

    const sampleY = input.sampleGroundY ?? (() => 1);
    const city = new THREE.Group();
    city.name = `atlas3:terra-cona-city:${realm.capital}`;
    city.userData.terraKey = key;
    city.position.set(anchorX, 0, anchorZ);

    // 1) Terrain-conforming central Market Plaza + radial cobblestone streets
    const roadMat = this.ensureRoadMaterial();
    city.add(buildTerrainConformingPlaza(blueprint, anchorX, anchorZ, cityScale, sampleY, roadMat));
    for (const road of blueprint.roads) {
      const mesh = buildTerrainConformingRoadMesh(road, anchorX, anchorZ, cityScale, sampleY, roadMat);
      if (mesh) city.add(mesh);
    }

    // 2) Terrain-grounded Meshopt GLB buildings aligned along streets (with persistent GM overrides)
    const mountedMeshCount = this.mountResolvedInstances(
      city,
      resolvedItems,
      anchorX,
      anchorZ,
      cityScale,
      assetLod,
      sampleY,
      realm.capital,
    );

    if (mountedMeshCount === 0 && resolvedItems.length > 0) {
      city.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }

    // 3) Biome-matched 3D trees in parks & outskirts
    if (input.mapStyle !== 'political') {
      this.mountTrees(city, blueprint.trees, realm.capital, anchorX, anchorZ, cityScale, sampleY);
    }

    this.cityGroups.set(realm.capital, city);
    this.cityAnchors.set(realm.capital, {
      x: anchorX,
      z: anchorZ,
      radius: blueprint.radius * cityScale,
    });
    this.group.add(city);
    this.group.updateMatrixWorld(true);
    return resolvedItems.length;
  }

  private mountTrees(
    target: THREE.Group,
    trees: readonly TerraConaTreeInstance[],
    tag: string,
    anchorX: number,
    anchorZ: number,
    scale: number,
    sampleY: (wx: number, wz: number) => number,
  ): void {
    if (trees.length === 0) return;
    const dummy = new THREE.Object3D();
    const byKind = new Map<TerraConaTreeKind, TerraConaTreeInstance[]>();
    for (const tree of trees) {
      const list = byKind.get(tree.kind) ?? [];
      list.push(tree);
      byKind.set(tree.kind, list);
    }
    for (const [kind, list] of byKind) {
      const res = this.ensureTreeResources(kind);
      const trunks = new THREE.InstancedMesh(res.trunkGeo, res.trunkMat, list.length);
      const crowns = new THREE.InstancedMesh(res.crownGeo, res.crownMat, list.length);
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      crowns.castShadow = true;
      crowns.receiveShadow = true;
      trunks.frustumCulled = true;
      crowns.frustumCulled = true;
      trunks.name = `atlas3:terra-cona-trunks:${tag}:${kind}`;
      crowns.name = `atlas3:terra-cona-crowns:${tag}:${kind}`;
      const autumnTints = [0xffffff, 0xe8a45c, 0xc85d3b, 0xf2c96d];
      const cherryTints = [0xffffff, 0xf7b9ce, 0xfce0ea];
      const tintColor = new THREE.Color();
      list.forEach((tree, index) => {
        const lx = tree.x * scale;
        const lz = tree.z * scale;
        const wy = sampleY(anchorX + lx, anchorZ + lz) - 0.08 * scale;
        dummy.position.set(lx, wy, lz);
        dummy.rotation.set(0, (index * 2.39996) % (Math.PI * 2), 0);
        dummy.scale.setScalar(tree.scale * scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(index, dummy.matrix);
        crowns.setMatrixAt(index, dummy.matrix);
        if (kind === 'autumn') {
          tintColor.setHex(autumnTints[index % autumnTints.length]!);
          crowns.setColorAt(index, tintColor);
        } else if (kind === 'cherry') {
          tintColor.setHex(cherryTints[index % cherryTints.length]!);
          crowns.setColorAt(index, tintColor);
        }
      });
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      target.add(trunks);
      target.add(crowns);
    }
  }

  private async ensureWorldSite(
    site: TerraConaWorldSite,
    blueprint: TerraConaSiteBlueprint,
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
  ): Promise<number | null> {
    const resolvedItems = this.resolveOverrideItems(
      blueprint.instances,
      {
        capital: site.capital,
        realm: site.realm,
        kind: site.kind,
        siteName: site.name,
      },
      site.x,
      site.z,
      site.x,
      site.z,
      1.0,
      overrides,
    );
    const mapStyle: TerraConaMapStyle = input.mapStyle ?? 'satellite';
    const key = `${site.id}:${lod}:${mapStyle}:${input.terrainRevisionKey ?? ''}:${editsFp}:${resolvedItems.length}`;
    const existing = this.siteGroups.get(site.id);
    if (existing && existing.userData.terraKey === key) return resolvedItems.length;

    // If every building at a site was tombstoned/deleted, remove its plaza/road/trees too.
    if (resolvedItems.length === 0) {
      if (existing) this.disposeSite(site.id, existing);
      return 0;
    }

    const assetLod = lod === 'game' ? 'game' : 'lod1';
    const assetIds = [...new Set(resolvedItems.map((inst) => inst.assetId))];
    await Promise.all(assetIds.map((id) => this.loadAsset(id, assetLod)));
    if (this.disposed || this.pendingSync !== null) return resolvedItems.length;

    if (existing) this.disposeSite(site.id, existing);
    const sampleY = input.sampleGroundY ?? (() => 1);
    const group = new THREE.Group();
    group.name = `atlas3:terra-cona-site:${site.id}`;
    group.userData.terraKey = key;
    group.position.set(site.x, 0, site.z);

    if (blueprint.plaza) {
      const roadMat = this.ensureRoadMaterial();
      const fakeBp = {
        capital: site.id,
        realm: site.realm,
        seed: 0,
        radius: site.radiusWu,
        anchorX: site.x,
        anchorZ: site.z,
        plaza: blueprint.plaza,
        roads: blueprint.roads,
        instances: blueprint.instances,
        trees: blueprint.trees,
      };
      group.add(buildTerrainConformingPlaza(fakeBp, site.x, site.z, 1.0, sampleY, roadMat));
      for (const road of blueprint.roads) {
        const mesh = buildTerrainConformingRoadMesh(road, site.x, site.z, 1.0, sampleY, roadMat);
        if (mesh) group.add(mesh);
      }
    }

    const mountedMeshCount = this.mountResolvedInstances(
      group,
      resolvedItems,
      site.x,
      site.z,
      1.0,
      assetLod,
      sampleY,
      site.id,
    );
    if (mountedMeshCount === 0 && resolvedItems.length > 0) {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }
    if (input.mapStyle !== 'political') {
      this.mountTrees(group, blueprint.trees, site.id, site.x, site.z, 1.0, sampleY);
    }
    this.siteGroups.set(site.id, group);
    this.group.add(group);
    this.group.updateMatrixWorld(true);
    return resolvedItems.length;
  }

  private async ensureCustomBuildings(
    customList: readonly NonNullable<AtlasThreeTerraConaSyncInput['buildingEdits']>['customBuildings'][number][],
    lod: TerraConaLodBand,
    input: AtlasThreeTerraConaSyncInput,
    editsFp: string,
  ): Promise<number | null> {
    const settlementKey = input.mapScale === 'settlement' ? (input.settlementCapital ?? '') : '';
    const key = `custom:${lod}:${input.mapScale}:${settlementKey}:${input.terrainRevisionKey ?? ''}:${editsFp}`;
    if (this.customGroup && this.customGroup.userData.terraKey === key) {
      return customList.filter((b) => TERRA_CONA_ASSET_BY_ID.has(b.assetId)).length;
    }

    const disposeCustomGroup = (): void => {
      if (!this.customGroup) return;
      this.customGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      this.group.remove(this.customGroup);
      this.customGroup = null;
    };

    const validList = customList.filter((b) => TERRA_CONA_ASSET_BY_ID.has(b.assetId));
    if (validList.length === 0) {
      disposeCustomGroup();
      return 0;
    }

    // Preload BEFORE disposing existing customGroup so buildings never flicker or vanish on pendingSync!
    const assetLod = lod === 'game' ? 'game' : 'lod1';
    const assetIds = [...new Set(validList.map((b) => b.assetId))];
    await Promise.all(assetIds.map((id) => this.loadAsset(id, assetLod)));
    if (this.disposed || this.pendingSync !== null) return validList.length;

    disposeCustomGroup();

    const tr = this.activeSettlementTransform;
    const isSettlement = input.mapScale === 'settlement' && tr !== null;
    const cityScale = isSettlement ? tr.cityScale : 1.0;
    const anchorX = isSettlement ? tr.canvasAnchorX : 0;
    const anchorZ = isSettlement ? tr.canvasAnchorZ : 0;
    const sampleY = input.sampleGroundY ?? (() => 1);
    const items: ResolvedRenderItem[] = validList.map((b) => {
      const localX = isSettlement ? (b.x - tr.worldAnchorX) * tr.cityScale : b.x;
      const localZ = isSettlement ? (b.z - tr.worldAnchorZ) * tr.cityScale : b.z;
      return {
        id: b.id,
        assetId: b.assetId,
        landmark: b.landmark,
        kind: 'custom_building' as const,
        ...(b.customName ? { customName: b.customName } : {}),
        ...(b.gmNote ? { gmNote: b.gmNote } : {}),
        ...(b.interiorUpperFloors !== undefined ? { interiorUpperFloors: b.interiorUpperFloors } : {}),
        ...(b.interiorHasCellar !== undefined ? { interiorHasCellar: b.interiorHasCellar } : {}),
        ...(b.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: b.interiorHasSecretDungeon } : {}),
        ...(b.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: b.interiorDungeonTheme } : {}),
        ...(b.interiorSeedOffset !== undefined ? { interiorSeedOffset: b.interiorSeedOffset } : {}),
        ...(b.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: b.interiorSecretForPlayers } : {}),
        worldX: b.x,
        worldZ: b.z,
        localX,
        localZ,
        rotationRad: b.rotationRad,
        scale: b.scale,
        footprintRadius: b.landmark ? 2.2 : 1.5,
        isCustom: true,
        hasOverride: false,
        capital: b.capital,
        realm: b.realm,
      };
    });
    const group = new THREE.Group();
    group.name = 'atlas3:terra-cona-custom-buildings';
    group.userData.terraKey = key;
    group.position.set(anchorX, 0, anchorZ);
    const mountedMeshCount = this.mountResolvedInstances(
      group,
      items,
      anchorX,
      anchorZ,
      cityScale,
      assetLod,
      sampleY,
      'custom',
    );
    if (mountedMeshCount === 0 && items.length > 0) {
      return null;
    }
    this.customGroup = group;
    this.group.add(group);
    this.group.updateMatrixWorld(true);
    return items.length;
  }

  private disposeSite(siteId: string, group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      } else if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
        obj.geometry.dispose();
      }
    });
    this.group.remove(group);
    this.siteGroups.delete(siteId);
  }

  private async loadAsset(assetId: string, lod: 'game' | 'lod1'): Promise<LoadedAsset | null> {
    if (this.disposed) return null;
    const cacheKey = `${assetId}:${lod}`;
    const hit = this.cache.get(cacheKey);
    if (hit) return hit;
    const pending = this.inflight.get(cacheKey);
    if (pending) return pending;
    const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
    if (!def) return null;
    const url = lod === 'game' ? def.gameUrl : def.lod1Url;
    const task = this.ensureLoader()
      .then((loader) => loader.loadAsync(url))
      .then((gltf) => {
        const rawGeosToDispose: THREE.BufferGeometry[] = [];
        const rawMatsToDispose: THREE.Material[] = [];
        if (this.disposed) {
          gltf.scene.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            rawGeosToDispose.push(obj.geometry);
            const m = obj.material;
            if (Array.isArray(m)) rawMatsToDispose.push(...m);
            else if (m) rawMatsToDispose.push(m);
          });
          for (const g of rawGeosToDispose) g.dispose();
          disposeMaterialList(rawMatsToDispose, true);
          return null;
        }
        const rawParts: RawPart[] = [];
        gltf.scene.updateWorldMatrix(true, true);
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const geometry = obj.geometry.clone();
          dequantizeGeometryToFloat32(geometry);
          geometry.applyMatrix4(obj.matrixWorld);
          if (!geometry.getAttribute('normal')) {
            geometry.computeVertexNormals();
          }
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          rawGeosToDispose.push(obj.geometry);
          if (Array.isArray(obj.material)) {
            if (obj.material[0]) rawMatsToDispose.push(obj.material[0]);
            // Dispose textures on unused secondary material slots so they never leak GPU memory.
            const unused = obj.material.slice(1).filter(Boolean);
            if (unused.length > 0) disposeMaterialList(unused, true);
          } else if (obj.material) {
            rawMatsToDispose.push(obj.material);
          }
          if (!mat) {
            geometry.dispose();
            return;
          }
          rawParts.push({ geometry, sourceMat: mat });
        });
        const merged = mergeRawParts(rawParts);
        // Dispose original GLTF scene geometries & raw materials (textures stay referenced by tuned clones).
        for (const g of rawGeosToDispose) g.dispose();
        disposeMaterialList(rawMatsToDispose, false);
        if (merged.length === 0) return null;

        // Normalize so every building sits cleanly on y=0 and matches blueprint footprint scale.
        const box = new THREE.Box3();
        for (const part of merged) {
          part.geometry.computeBoundingBox();
          if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
        }
        const size = new THREE.Vector3();
        box.getSize(size);
        const horizMax = Math.max(size.x, size.z, 0.001);
        const maxDim = Math.max(horizMax, size.y, 0.001);
        const targetExtent = def.role === 'landmark' ? 4.8 : 3.4;
        const scale = targetExtent / maxDim;
        const center = new THREE.Vector3();
        box.getCenter(center);
        for (const part of merged) {
          part.geometry.translate(-center.x, -box.min.y, -center.z);
          part.geometry.scale(scale, scale, scale);
          part.geometry.computeBoundingBox();
          part.geometry.computeBoundingSphere();
        }
        const asset: LoadedAsset = {
          parts: merged,
          maxHorizRadius: Math.hypot(size.x, size.z) * 0.5 * scale,
        };
        this.cache.set(cacheKey, asset);
        return asset;
      })
      .catch((err: unknown) => {
        if (!this.disposed) {
          console.error('[atlas] Terra Cona GLB load failed', url, err);
        }
        return null;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });
    this.inflight.set(cacheKey, task);
    return task;
  }

  private disposeCity(capital: string, group: THREE.Group, rebuild = true): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      } else if (obj instanceof THREE.Mesh && (obj.name.includes('-plaza:') || obj.name.includes('-road:'))) {
        obj.geometry.dispose();
      }
    });
    this.group.remove(group);
    this.cityGroups.delete(capital);
    this.cityAnchors.delete(capital);
    if (rebuild) {
      this.rebuildPickableMeshes();
      this.refreshHoveredRing();
      this.refreshSelectedRing();
    }
  }

  private clearCities(): void {
    for (const [capital, group] of [...this.cityGroups.entries()]) {
      this.disposeCity(capital, group, false);
    }
    for (const [siteId, group] of [...this.siteGroups.entries()]) {
      this.disposeSite(siteId, group);
    }
    if (this.customGroup) {
      this.customGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      this.group.remove(this.customGroup);
      this.customGroup = null;
    }
    this.cityAnchors.clear();
    this.pickableMeshes.length = 0;
    this.hoveredCapital = null;
    this.hoveredBuildingId = null;
    this.selectedCapital = null;
    this.selectedBuildingId = null;
    this.activeSettlementTransform = null;
    if (this.hoverRing) this.hoverRing.visible = false;
    if (this.selectedRing) this.selectedRing.visible = false;
  }
}
