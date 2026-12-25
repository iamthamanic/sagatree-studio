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
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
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
  findNearestTerraConaDryLand,
  getTerraConaCityMorphology,
  isTerraConaLand,
  listTerraConaWorldSites,
  resolveTerraConaCityLod,
  sampleTerraConaCanonicalBiomeCode,
  sampleTerraConaReliefElevation,
  terraConaCityInstanceBudget,
  terraConaCityWorldRadius,
  terraConaRealmByCapital,
  type TerraConaBuildingInstance,
  type TerraConaBuildingKind,
  type TerraConaCanalSegment,
  type TerraConaCityApronStyle,
  type TerraConaCityBlueprint,
  type TerraConaCityWall,
  type TerraConaCityWallStyle,
  type TerraConaLodBand,
  type TerraConaMapStyle,
  type TerraConaRealm,
  type TerraConaRoadSegment,
  type TerraConaSiteBlueprint,
  type TerraConaStylePackId,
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

export type AtlasThreeTerraConaDirtyBounds = {
  readonly prevRevisionKey: string;
  readonly revisionKey: string;
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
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
  readonly terrainDirtyBounds?: AtlasThreeTerraConaDirtyBounds | null;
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

function apronColorForStyle(style: TerraConaCityApronStyle): number {
  switch (style) {
    case 'sandstone':
      return 0xb69c77;
    case 'slate':
      return 0x5c6068;
    case 'terracotta':
      return 0x9f755d;
    case 'earth':
      return 0x7c664e;
    default:
      return 0x7a7367;
  }
}

function buildTerrainConformingApron(
  blueprint: TerraConaCityBlueprint,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const maxR = blueprint.apronRadius * scale;
  if (maxR < 4) return null;
  const rings = 4;
  const segs = 32;
  const positions: number[] = [];
  const uvs: number[] = [];
  const alphas: number[] = [];
  const indices: number[] = [];
  const ringAlphas = [1.0, 0.88, 0.62, 0.28, 0.0];
  const probeStep = Math.max(0.5, scale);

  const isDryFlat = (wx: number, wz: number): boolean => {
    const y = sampleY(wx, wz);
    if (!Number.isFinite(y) || y < 0.55) return false;
    const dx = Math.abs(sampleY(wx + probeStep, wz) - sampleY(wx - probeStep, wz)) / (2 * probeStep);
    const dz = Math.abs(sampleY(wx, wz + probeStep) - sampleY(wx, wz - probeStep)) / (2 * probeStep);
    return dx + dz <= 0.34;
  };

  // Clamp each angular sector strictly to dry, flat land so the apron never overhangs cliffs or water.
  const safeRadii: number[] = [];
  for (let si = 0; si < segs; si += 1) {
    const a = (si / segs) * Math.PI * 2;
    const wobble = 1 + 0.08 * Math.sin(a * 3 + blueprint.seed * 0.001) + 0.05 * Math.cos(a * 2);
    const targetR = maxR * wobble;
    let safeR = 0;
    const steps = 8;
    for (let st = 1; st <= steps; st += 1) {
      const candR = (st / steps) * targetR;
      const wx = anchorX + Math.cos(a) * candR;
      const wz = anchorZ + Math.sin(a) * candR;
      if (isDryFlat(wx, wz)) {
        safeR = candR;
      } else {
        break;
      }
    }
    safeRadii.push(safeR);
  }

  const centerLift = 0.08 * scale;
  positions.push(0, sampleY(anchorX, anchorZ) + centerLift, 0);
  uvs.push(0.5, 0.5);
  alphas.push(ringAlphas[0]!);
  for (let ri = 1; ri <= rings; ri += 1) {
    const frac = ri / rings;
    const alpha = ringAlphas[ri] ?? 0;
    for (let si = 0; si < segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      const rr = frac * safeRadii[si]!;
      const lx = Math.cos(a) * rr;
      const lz = Math.sin(a) * rr;
      // Uniform positive lift avoids brown/green Z-fighting on the outer rim.
      positions.push(lx, sampleY(anchorX + lx, anchorZ + lz) + 0.08 * scale, lz);
      uvs.push(0.5 + (lx / (maxR * 2)) * 8, 0.5 + (lz / (maxR * 2)) * 8);
      alphas.push(alpha);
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
  geo.setAttribute('aApronAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-apron:${blueprint.capital}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

function buildTerrainConformingCanalMesh(
  canal: TerraConaCanalSegment,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const pts = subdivideRoadPoints(canal.points);
  if (pts.length < 2) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = canal.width * 0.5 * scale;
  let accLen = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const cur = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    if (i > 0) accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z) * scale;
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tLen;
    const nz = tx / tLen;
    const lxL = (cur.x + nx * (canal.width * 0.5)) * scale;
    const lzL = (cur.z + nz * (canal.width * 0.5)) * scale;
    const lxR = (cur.x - nx * (canal.width * 0.5)) * scale;
    const lzR = (cur.z - nz * (canal.width * 0.5)) * scale;
    const yL = sampleY(anchorX + lxL, anchorZ + lzL) + 0.26 * scale;
    const yR = sampleY(anchorX + lxR, anchorZ + lzR) + 0.26 * scale;
    positions.push(lxL, yL, lzL, lxR, yR, lzR);
    const v = accLen / Math.max(2, halfW * 4);
    uvs.push(0, v, 1, v);
  }
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const b0 = i * 2;
    const b1 = (i + 1) * 2;
    indices.push(b0, b1, b1 + 1, b0, b1 + 1, b0 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `atlas3:terra-cona-canal:${canal.id}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 4;
  return mesh;
}

function buildTerrainConformingWallMesh(
  capital: string,
  wall: TerraConaCityWall,
  anchorX: number,
  anchorZ: number,
  scale: number,
  sampleY: (wx: number, wz: number) => number,
  material: THREE.Material,
): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const seg of wall.segments) {
    const pts = seg.points;
    if (pts.length < 2) continue;
    const hw = seg.width * 0.5 * scale;
    const hh = seg.height * scale;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accLen = 0;
    const uvScale = Math.max(2.5, 4.2 * scale);
    for (let i = 0; i < pts.length; i += 1) {
      const cur = pts[i]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      if (i > 0) accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z) * scale;
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;
      const lxL = cur.x * scale + nx * hw;
      const lzL = cur.z * scale + nz * hw;
      const lxR = cur.x * scale - nx * hw;
      const lzR = cur.z * scale - nz * hw;
      const yBase = Math.min(
        sampleY(anchorX + lxL, anchorZ + lzL),
        sampleY(anchorX + lxR, anchorZ + lzR),
      ) - 0.35 * scale;
      const yTop = Math.max(
        sampleY(anchorX + lxL, anchorZ + lzL),
        sampleY(anchorX + lxR, anchorZ + lzR),
      ) + hh;
      positions.push(
        lxL, yBase, lzL,
        lxL, yTop, lzL,
        lxR, yTop, lzR,
        lxR, yBase, lzR,
      );
      const u = accLen / uvScale;
      const vTop = (yTop - yBase) / uvScale;
      uvs.push(u, 0, u, vTop, u, vTop + (hw * 2) / uvScale, u, 0);
    }
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // Verified outward CCW winding for left outer, top walkway, and right inner faces
      indices.push(a, b + 1, a + 1, a, b, b + 1);
      indices.push(a + 1, b + 2, a + 2, a + 1, b + 1, b + 2);
      indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
    }
    // End caps at gate openings so ramparts are watertight
    const last = (pts.length - 1) * 4;
    indices.push(0, 1, 2, 0, 2, 3);
    indices.push(last, last + 2, last + 1, last, last + 3, last + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    parts.push(g);
  }
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = `atlas3:terra-cona-wall:${capital}`;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function boundsOverlapCircle(
  bounds: AtlasThreeTerraConaDirtyBounds,
  cx: number,
  cz: number,
  radius: number,
): boolean {
  const closestX = Math.max(bounds.minX, Math.min(cx, bounds.maxX));
  const closestZ = Math.max(bounds.minZ, Math.min(cz, bounds.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz <= radius * radius;
}

const SELECTION_RING_SEGMENTS = 48;
const WATER_RING_FLOOR_Y = 0.18;

/**
 * Terrain-conforming world-space ring ribbon clamped above water level so selection/hover
 * rings never clip into sloped hills or turn into buried half-circles (S6).
 */
function buildTerrainConformingRingGeometry(
  centerX: number,
  centerZ: number,
  innerRadius: number,
  outerRadius: number,
  sampleY: (wx: number, wz: number) => number,
  liftY: number,
  fallbackY = 0,
): THREE.BufferGeometry {
  const safeCx = Number.isFinite(centerX) ? centerX : 0;
  const safeCz = Number.isFinite(centerZ) ? centerZ : 0;
  const safeInner = Math.max(0.1, Number.isFinite(innerRadius) ? innerRadius : 1.0);
  const safeOuter = Math.max(safeInner + 0.15, Number.isFinite(outerRadius) ? outerRadius : safeInner + 0.25);
  const safeFallbackY = Number.isFinite(fallbackY) ? fallbackY : 0;
  const sampleSafe = (wx: number, wz: number): number => {
    const v = sampleY(wx, wz);
    return Number.isFinite(v) ? v : safeFallbackY;
  };
  const segs = SELECTION_RING_SEGMENTS;
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i <= segs; i += 1) {
    const theta = i === segs ? 0 : (i / segs) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const ix = safeCx + cos * safeInner;
    const iz = safeCz + sin * safeInner;
    const ox = safeCx + cos * safeOuter;
    const oz = safeCz + sin * safeOuter;
    const iy = Math.max(WATER_RING_FLOOR_Y, sampleSafe(ix, iz) + liftY);
    const oy = Math.max(WATER_RING_FLOOR_Y, sampleSafe(ox, oz) + liftY);
    const base = i * 6;
    positions[base] = ix;
    positions[base + 1] = iy;
    positions[base + 2] = iz;
    positions[base + 3] = ox;
    positions[base + 4] = oy;
    positions[base + 5] = oz;
    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function crownColorForTree(kind: TerraConaTreeKind): number {
  switch (kind) {
    case 'pine':
      return 0x2b5531;
    case 'cypress':
      return 0x2f5e36;
    case 'palm':
      return 0x4f8434;
    case 'autumn':
      return 0xc67428;
    case 'cherry':
      return 0xe69eb9;
    default:
      return 0x427539;
  }
}

function applyCrownVerticalShading(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    // Gentle canopy shading (0.86 base → 1.06 sunlit top) so dark conifers stay rich green, never black
    const shade = 0.86 + t * 0.20;
    const o = i * 3;
    colors[o] = shade;
    colors[o + 1] = shade;
    colors[o + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function buildStylizedTreeCrown(kind: TerraConaTreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'pine') {
    // 5 stacked flared spruce tiers with slight rotational offsets for soft conifer silhouette
    const tiers: readonly (readonly [number, number, number, number])[] = [
      [0.94, 0.88, 0.84, 0.0],
      [0.80, 0.90, 1.28, 0.48],
      [0.64, 0.86, 1.72, 0.95],
      [0.46, 0.84, 2.16, 1.41],
      [0.28, 0.78, 2.58, 1.92],
    ];
    for (const [r, h, y, rot] of tiers) {
      const cone = new THREE.ConeGeometry(r, h, 8);
      cone.rotateY(rot);
      cone.translate(0, y, 0);
      parts.push(cone);
    }
  } else if (kind === 'cypress') {
    const t1 = new THREE.ConeGeometry(0.44, 1.35, 8);
    t1.translate(0, 1.22, 0);
    const t2 = new THREE.ConeGeometry(0.38, 1.40, 8);
    t2.rotateY(0.5);
    t2.translate(0, 1.94, 0);
    const t3 = new THREE.ConeGeometry(0.24, 1.08, 7);
    t3.translate(0, 2.66, 0);
    parts.push(t1, t2, t3);
  } else if (kind === 'palm') {
    // 7 arching tapered radiating palm fronds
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
    // Sculpted 7-lobe organic oak/beech/maple cluster
    const lobes: readonly (readonly [number, number, number, number])[] = [
      [0.0, 1.62, 0.0, 0.60],
      [0.44, 1.34, 0.26, 0.46],
      [-0.40, 1.38, -0.20, 0.48],
      [-0.26, 1.42, 0.40, 0.44],
      [0.32, 1.48, -0.36, 0.42],
      [0.16, 1.88, 0.14, 0.38],
      [-0.18, 1.80, -0.16, 0.36],
    ];
    for (const [x, y, z, r] of lobes) {
      const lobe = new THREE.IcosahedronGeometry(r, 1);
      lobe.scale(1.04, 0.88, 1.02);
      lobe.translate(x, y, z);
      parts.push(lobe);
    }
  }
  const merged = mergeGeometries(parts, false) ?? parts[0]!;
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeVertexNormals();
  applyCrownVerticalShading(merged);
  return merged;
}

/**
 * High-poly Meshy fabric assets whose `lod1` GLBs exceed ~15k tris (e.g. `p2-jp-machiya-corner`
 * = 35,822 tris in lod1). Substitute lightweight textured `p2-jp-machiya-narrow` for outer
 * non-overridden fabric so ZERO untextured boxes ever render while keeping true `item.assetId`
 * in pick metadata; GM overrides still load the exact asset's `game-glb`.
 */
const HEAVY_FABRIC_ASSET_IDS = new Set([
  'p2-jp-machiya-corner',
  'p2-jp-teahouse-courtyard',
]);
const HEAVY_FABRIC_SUBSTITUTE_ASSET = 'p2-jp-machiya-narrow';

function resolveRenderAssetId(item: ResolvedRenderItem): string {
  if (!item.hasOverride && !item.isCustom && HEAVY_FABRIC_ASSET_IDS.has(item.assetId)) {
    return HEAVY_FABRIC_SUBSTITUTE_ASSET;
  }
  return item.assetId;
}

export class AtlasThreeTerraConaLayer {
  private static readonly MAX_CACHED_ASSETS = 28;
  readonly group = new THREE.Group();
  private loader: GLTFLoader | null = null;
  private loaderLoad: Promise<GLTFLoader> | null = null;
  private readonly cache = new Map<string, LoadedAsset>();
  private readonly inflight = new Map<string, Promise<LoadedAsset | null>>();
  private readonly cityGroups = new Map<string, THREE.Group>();
  private readonly siteGroups = new Map<string, THREE.Group>();
  private customGroup: THREE.Group | null = null;
  private forestGroup: THREE.Group | null = null;
  private lastForestKey = '';
  private readonly cityAnchors = new Map<string, { x: number; z: number; radius: number }>();
  private readonly pickableMeshes: THREE.InstancedMesh[] = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private hoverRing: THREE.Mesh | null = null;
  private selectedRing: THREE.Mesh | null = null;
  private hoverRingGeo: THREE.BufferGeometry | null = null;
  private selectedRingGeo: THREE.BufferGeometry | null = null;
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
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private buildingShadowGeo: THREE.BufferGeometry | null = null;
  private buildingShadowMat: THREE.MeshBasicMaterial | null = null;
  private roadMaterial: THREE.MeshStandardMaterial | null = null;
  private apronMaterials = new Map<TerraConaCityApronStyle, THREE.MeshStandardMaterial>();
  private wallMaterials = new Map<Exclude<TerraConaCityWallStyle, 'none'>, THREE.MeshStandardMaterial>();
  private canalMaterial: THREE.MeshStandardMaterial | null = null;
  private towerGeo: THREE.BufferGeometry | null = null;
  private trunkGeo: THREE.BufferGeometry | null = null;
  private palmTrunkGeo: THREE.BufferGeometry | null = null;
  private trunkMat: THREE.MeshStandardMaterial | null = null;
  private treeShadowGeo: THREE.BufferGeometry | null = null;
  private treeShadowMat: THREE.MeshBasicMaterial | null = null;
  private lastSampleGroundY: ((wx: number, wz: number) => number) | null = null;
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
  private cachedCityExclusions: readonly { x: number; z: number; rSq: number }[] | null = null;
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
      this.hoverRingGeo = new THREE.BufferGeometry();
      this.hoverRingMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b, // Gold / Amber = hover feedback (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      this.hoverRing = new THREE.Mesh(this.hoverRingGeo, this.hoverRingMat);
      this.hoverRing.name = 'atlas3:terra-cona-hover-ring';
      this.hoverRing.visible = false;
      this.hoverRing.renderOrder = 25;
      this.group.add(this.hoverRing);
    }
    if (!this.selectedRing) {
      this.selectedRingGeo = new THREE.BufferGeometry();
      this.selectedRingMat = new THREE.MeshBasicMaterial({
        color: 0x06b6d4, // Cyan / Teal = selected / active (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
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
    const cityScale = this.activeSettlementTransform?.cityScale ?? 1.0;
    const fallbackY = pos ? pos.y : hit.worldY;
    const rx = pos ? pos.x : hit.worldX;
    const rz = pos ? pos.z : hit.worldZ;
    const baseRadius = Math.max(1.8, hit.radiusWu);
    const sampleY = pos && this.lastSampleGroundY ? this.lastSampleGroundY : () => fallbackY;
    const nextGeo = buildTerrainConformingRingGeometry(
      rx,
      rz,
      baseRadius * 0.88,
      baseRadius * 1.06,
      sampleY,
      0.24 * cityScale,
      fallbackY,
    );
    if (this.hoverRingGeo) {
      this.hoverRingGeo.dispose();
      this.highlightDisposedCount += 1;
    }
    this.hoverRingGeo = nextGeo;
    this.hoverRing.geometry = nextGeo;
    this.hoverRing.position.set(0, 0, 0);
    this.hoverRing.scale.set(1, 1, 1);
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
    const hitMesh = this.getCanvasRingPosForId(hit.buildingId);
    const cityScale = this.activeSettlementTransform?.cityScale ?? 1.0;
    const fallbackY = hitMesh ? hitMesh.y : hit.worldY;
    const rx = hitMesh ? hitMesh.x : hit.worldX;
    const rz = hitMesh ? hitMesh.z : hit.worldZ;
    const baseRadius = Math.max(2.0, hit.radiusWu * 1.06);
    const sampleY = hitMesh && this.lastSampleGroundY ? this.lastSampleGroundY : () => fallbackY;
    const nextGeo = buildTerrainConformingRingGeometry(
      rx,
      rz,
      baseRadius * 0.85,
      baseRadius * 1.08,
      sampleY,
      0.26 * cityScale,
      fallbackY,
    );
    if (this.selectedRingGeo) {
      this.selectedRingGeo.dispose();
      this.highlightDisposedCount += 1;
    }
    this.selectedRingGeo = nextGeo;
    this.selectedRing.geometry = nextGeo;
    this.selectedRing.position.set(0, 0, 0);
    this.selectedRing.scale.set(1, 1, 1);
    this.selectedRing.visible = true;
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
      const cc0 = this.pbrMapCache.loadSet('cobble');
      if (cc0) {
        this.roadMaterial = new THREE.MeshStandardMaterial({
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
    }
    return this.roadMaterial;
  }

  private ensureApronMaterial(style: TerraConaCityApronStyle): THREE.MeshStandardMaterial {
    let mat = this.apronMaterials.get(style);
    if (!mat) {
      const cc0 = this.pbrMapCache.loadSet('cobble');
      if (!cc0 && !this.cobbleTexture) this.cobbleTexture = createCobblestoneTexture();
      mat = new THREE.MeshStandardMaterial({
        map: cc0 ? cc0.diff : (this.cobbleTexture ?? undefined),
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
      this.apronMaterials.set(style, mat);
    }
    return mat;
  }

  private ensureWallMaterial(
    style: Exclude<TerraConaCityWallStyle, 'none'>,
  ): THREE.MeshStandardMaterial {
    let mat = this.wallMaterials.get(style);
    if (!mat) {
      const cc0 = this.pbrMapCache.loadSet('rock');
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
      this.wallMaterials.set(style, mat);
    }
    return mat;
  }

  private ensureContactShadowResources(): {
    readonly geo: THREE.BufferGeometry;
    readonly mat: THREE.MeshBasicMaterial;
  } {
    if (!this.buildingShadowGeo) {
      const g = new THREE.CircleGeometry(1.0, 16);
      g.rotateX(-Math.PI / 2);
      this.buildingShadowGeo = g;
    }
    if (!this.buildingShadowMat) {
      if (!this.contactShadowTex && typeof document !== 'undefined') {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const half = size / 2;
          const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
          grad.addColorStop(0, 'rgba(6, 10, 12, 1.0)');
          grad.addColorStop(0.55, 'rgba(6, 10, 12, 0.65)');
          grad.addColorStop(1, 'rgba(6, 10, 12, 0.0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, size, size);
          const tex = new THREE.CanvasTexture(canvas);
          tex.needsUpdate = true;
          this.contactShadowTex = tex;
        }
      }
      this.buildingShadowMat = new THREE.MeshBasicMaterial({
        map: this.contactShadowTex ?? undefined,
        color: 0x05080a,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }
    return { geo: this.buildingShadowGeo, mat: this.buildingShadowMat };
  }

  private mountBuildingContactShadows(
    city: THREE.Group,
    items: readonly ResolvedRenderItem[],
    towers: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
    anchorX: number,
    anchorZ: number,
    cityScale: number,
    sampleY: (wx: number, wz: number) => number,
    tag: string,
  ): void {
    const total = items.length + towers.length;
    if (total === 0) return;
    const { geo, mat } = this.ensureContactShadowResources();
    const shadows = new THREE.InstancedMesh(geo, mat, total);
    shadows.name = `atlas3:terra-cona-building-shadows:${tag}`;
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
      dummy.scale.set(r, 1, r);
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

  private ensureCanalMaterial(): THREE.MeshStandardMaterial {
    if (!this.canalMaterial) {
      this.canalMaterial = new THREE.MeshStandardMaterial({
        color: 0x2884a6,
        roughness: 0.16,
        metalness: 0.24,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
    }
    return this.canalMaterial;
  }

  private ensureTowerGeometry(): THREE.BufferGeometry {
    if (!this.towerGeo) {
      const geo = new THREE.CylinderGeometry(0.92, 1.06, 1.0, 8);
      geo.translate(0, 0.5, 0);
      this.towerGeo = geo;
    }
    return this.towerGeo;
  }

  private ensureTreeResources(kind: TerraConaTreeKind): {
    trunkGeo: THREE.BufferGeometry;
    trunkMat: THREE.MeshStandardMaterial;
    crownGeo: THREE.BufferGeometry;
    crownMat: THREE.MeshStandardMaterial;
    shadowGeo: THREE.BufferGeometry;
    shadowMat: THREE.MeshBasicMaterial;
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
      this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x563f2a, roughness: 0.94, metalness: 0 });
    }
    if (!this.treeShadowGeo) {
      const sGeo = new THREE.CircleGeometry(1.05, 14);
      sGeo.rotateX(-Math.PI / 2);
      this.treeShadowGeo = sGeo;
    }
    if (!this.treeShadowMat) {
      this.treeShadowMat = new THREE.MeshBasicMaterial({
        color: 0x0b120c,
        transparent: true,
        opacity: 0.20,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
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
        roughness: 0.88,
        metalness: 0,
        vertexColors: true,
      });
      this.crownMats.set(kind, crownMat);
    }
    return {
      trunkGeo: kind === 'palm' ? this.palmTrunkGeo : this.trunkGeo,
      trunkMat: this.trunkMat,
      crownGeo,
      crownMat,
      shadowGeo: this.treeShadowGeo,
      shadowMat: this.treeShadowMat,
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
    this.lastSampleGroundY = input.sampleGroundY ?? null;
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
        this.cityGroups.size > 0 ||
        this.siteGroups.size > 0 ||
        this.customGroup !== null ||
        this.forestGroup !== null;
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

    // Determine single nearest focused capital so peripheral cities stay fast (landmarks + capped lod1 fabric).
    let focusedCapital: string | null = input.settlementCapital;
    if (input.mapScale !== 'settlement' && cities.length > 0) {
      let bestDistSq = Infinity;
      for (const r of cities) {
        const dx = r.capitalX - input.cameraX;
        const dz = r.capitalY - input.cameraZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          focusedCapital = r.capital;
        }
      }
    }

    for (const realm of cities) {
      needed.add(realm.capital);
      const isFocused = realm.capital === focusedCapital;
      const isSettlement = input.mapScale === 'settlement';
      const morph = getTerraConaCityMorphology(realm.capital);
      const budget = terraConaCityInstanceBudget(input.presetId, morph.sizeTier);
      const worldRadius = terraConaCityWorldRadius(realm);
      const radius = isSettlement ? 64 : worldRadius;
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
          radius: worldRadius,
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
          cityScale: 4.5,
        };
      }
      const mountedCount = await this.ensureCity(
        realm,
        blueprint,
        lod,
        isFocused,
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

    // 4) Lush regional 3D forest clusters on forested biomes near the camera (span < 420, satellite mode)
    const regionalTreeCount = this.syncRegionalForests(input, mapStyle, terrainRev);
    treeCount += regionalTreeCount;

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
    this.evictUnusedCachedAssets();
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
    for (const m of this.apronMaterials.values()) m.dispose();
    this.apronMaterials.clear();
    for (const m of this.wallMaterials.values()) m.dispose();
    this.wallMaterials.clear();
    if (this.canalMaterial) {
      this.canalMaterial.dispose();
      this.canalMaterial = null;
    }
    if (this.towerGeo) {
      this.towerGeo.dispose();
      this.towerGeo = null;
    }
    this.lastSampleGroundY = null;
    if (this.treeShadowGeo) {
      this.treeShadowGeo.dispose();
      this.treeShadowGeo = null;
    }
    if (this.treeShadowMat) {
      this.treeShadowMat.dispose();
      this.treeShadowMat = null;
    }
    if (this.cobbleTexture) {
      this.cobbleTexture.dispose();
      this.cobbleTexture = null;
    }
    if (this.buildingShadowGeo) {
      this.buildingShadowGeo.dispose();
      this.buildingShadowGeo = null;
    }
    if (this.buildingShadowMat) {
      this.buildingShadowMat.dispose();
      this.buildingShadowMat = null;
    }
    if (this.contactShadowTex) {
      this.contactShadowTex.dispose();
      this.contactShadowTex = null;
    }
    this.pbrMapCache.dispose();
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
    this.group.clear();
  }

  private resolveVisibleRealms(input: AtlasThreeTerraConaSyncInput): TerraConaRealm[] {
    if (input.mapScale === 'settlement') {
      const realm = input.settlementCapital
        ? terraConaRealmByCapital(input.settlementCapital)
        : null;
      return realm ? [realm] : [];
    }
    const reach = Math.max(105, input.span * 1.15);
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
    castShadows = false,
  ): number {
    const byAsset = new Map<string, ResolvedRenderItem[]>();
    for (const inst of items) {
      const renderAssetId = resolveRenderAssetId(inst);
      const list = byAsset.get(renderAssetId) ?? [];
      list.push(inst);
      byAsset.set(renderAssetId, list);
    }
    const dummy = new THREE.Object3D();
    let mountedMeshCount = 0;
    for (const [assetId, list] of byAsset) {
      const loaded = this.cache.get(`${assetId}:${assetLod}`);
      if (!loaded) continue;
      for (const part of loaded.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        inst.castShadow = castShadows;
        inst.receiveShadow = true;
        inst.frustumCulled = true;
        inst.name = `atlas3:terra-cona-inst:${tag}:${assetLod}:${assetId}`;
        inst.userData.terraConaAssetId = assetId;
        inst.userData.terraConaCacheKey = `${assetId}:${assetLod}`;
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
    isFocused: boolean,
    input: AtlasThreeTerraConaSyncInput,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
    editsFp: string,
    worldAnchorX: number,
    worldAnchorZ: number,
  ): Promise<number | null> {
    const isSettlement = input.mapScale === 'settlement';
    const cityScale = isSettlement ? 4.5 : 1.0;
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
    const focusTag = isFocused ? 'focus' : 'bg';
    const baseKey = `${realm.capital}:${lod}:${focusTag}:${input.presetId}:${mapStyle}:${input.mapScale}:${editsFp}:${resolvedItems.length}:${Math.round(anchorX)}:${Math.round(anchorZ)}`;
    const revKey = input.terrainRevisionKey ?? '';
    const key = `${baseKey}:${revKey}`;
    const existing = this.cityGroups.get(realm.capital);
    if (existing) {
      if (existing.userData.terraKey === key) {
        return resolvedItems.length;
      }
      // Skip remounting distant cities ONLY when `dirty` chains strictly from the city's last terrain revision,
      // misses the full outer-tree radius, and misses every GM-moved overridden building!
      const dirty = input.terrainDirtyBounds;
      const movedOverrideHit =
        dirty !== null &&
        dirty !== undefined &&
        resolvedItems.some(
          (item) =>
            item.hasOverride &&
            boundsOverlapCircle(dirty, item.worldX, item.worldZ, item.footprintRadius + 4),
        );
      if (
        !isSettlement &&
        existing.userData.terraBaseKey === baseKey &&
        dirty &&
        dirty.revisionKey === revKey &&
        dirty.prevRevisionKey === existing.userData.terraRevKey &&
        !movedOverrideHit &&
        !boundsOverlapCircle(dirty, anchorX, anchorZ, blueprint.radius * 1.2 + 4)
      ) {
        existing.userData.terraKey = key;
        existing.userData.terraRevKey = revKey;
        return resolvedItems.length;
      }
    }

    // 2-Tier 100%-Textured Meshy LOD (ZERO untextured placeholder boxes — S6!):
    //  - Tier 1 (`game-glb`, castShadow on hero/custom/override): landmarks + GM-edited overrides + tight inner core on focused capital
    //  - Tier 2 (`lod1-glb`, castShadow=false): dense radial city blocks (heavy fabric substituted with lightweight textured GLB)
    const gameItems: ResolvedRenderItem[] = [];
    const lod1Items: ResolvedRenderItem[] = [];

    const fabricCandidates: Array<{ item: ResolvedRenderItem; distSq: number }> = [];
    const focusRefX = isSettlement ? 0 : (input.cameraX - anchorX);
    const focusRefZ = isSettlement ? 0 : (input.cameraZ - anchorZ);
    const maxGameFabric = input.presetId === 'high' ? 36 : input.presetId === 'lite' ? 12 : 22;
    const maxLod1FocusedGame = input.presetId === 'high' ? 180 : input.presetId === 'lite' ? 56 : 110;
    const maxLod1FocusedLod1 = input.presetId === 'high' ? 140 : input.presetId === 'lite' ? 44 : 88;
    const maxLod1Unfocused = input.presetId === 'high' ? 72 : input.presetId === 'lite' ? 20 : 44;

    for (const item of resolvedItems) {
      if (item.hasOverride) {
        gameItems.push(item);
      } else if (item.landmark) {
        if (lod === 'game' && isFocused) gameItems.push(item);
        else lod1Items.push(item);
      } else {
        const dx = item.localX - focusRefX;
        const dz = item.localZ - focusRefZ;
        const plazaDistSq = item.localX * item.localX + item.localZ * item.localZ;
        fabricCandidates.push({ item, distSq: Math.min(dx * dx + dz * dz, plazaDistSq) });
      }
    }
    fabricCandidates.sort((a, b) => a.distSq - b.distSq);

    if (lod === 'game' && isFocused) {
      let gameFabricUsed = 0;
      let lod1FabricUsed = 0;
      for (let i = 0; i < fabricCandidates.length; i += 1) {
        const candidate = fabricCandidates[i]!.item;
        if (gameFabricUsed < maxGameFabric && !HEAVY_FABRIC_ASSET_IDS.has(candidate.assetId)) {
          gameItems.push(candidate);
          gameFabricUsed += 1;
        } else if (lod1FabricUsed < maxLod1FocusedGame) {
          lod1Items.push(candidate);
          lod1FabricUsed += 1;
        }
      }
    } else if (lod === 'lod1' && isFocused) {
      const cap = Math.min(fabricCandidates.length, maxLod1FocusedLod1);
      for (let i = 0; i < cap; i += 1) {
        lod1Items.push(fabricCandidates[i]!.item);
      }
    } else {
      const cap = Math.min(fabricCandidates.length, maxLod1Unfocused);
      for (let i = 0; i < cap; i += 1) {
        lod1Items.push(fabricCandidates[i]!.item);
      }
    }

    const gameAssetIds = [...new Set(gameItems.map((inst) => resolveRenderAssetId(inst)))];
    const lod1AssetIds = [...new Set(lod1Items.map((inst) => resolveRenderAssetId(inst)))];
    await Promise.all([
      ...gameAssetIds.map((id) => this.loadAsset(id, 'game')),
      ...lod1AssetIds.map((id) => this.loadAsset(id, 'lod1')),
    ]);
    if (this.disposed || this.pendingSync !== null) return resolvedItems.length;

    if (existing) this.disposeCity(realm.capital, existing, false);

    const sampleY = input.sampleGroundY ?? (() => 1);
    const city = new THREE.Group();
    city.name = `atlas3:terra-cona-city:${realm.capital}`;
    city.userData.terraKey = key;
    city.userData.terraBaseKey = baseKey;
    city.userData.terraRevKey = revKey;
    city.position.set(anchorX, 0, anchorZ);

    // 1) Grounding urban apron + central Market Plaza + radial/ring/grid cobblestone streets
    const apronMat = this.ensureApronMaterial(blueprint.morphology.apronStyle);
    const apronMesh = buildTerrainConformingApron(blueprint, anchorX, anchorZ, cityScale, sampleY, apronMat);
    if (apronMesh) city.add(apronMesh);

    const roadMat = this.ensureRoadMaterial();
    city.add(buildTerrainConformingPlaza(blueprint, anchorX, anchorZ, cityScale, sampleY, roadMat));
    for (const road of blueprint.roads) {
      const mesh = buildTerrainConformingRoadMesh(road, anchorX, anchorZ, cityScale, sampleY, roadMat);
      if (mesh) city.add(mesh);
    }

    // 2) Urban canals (Dornell compact Amsterdam quarter, Lanthir, Kuputh, Kapontano, Shima Bay, Qasab)
    if (blueprint.canals.length > 0 && input.mapStyle !== 'political') {
      const canalMat = this.ensureCanalMaterial();
      for (const canal of blueprint.canals) {
        const mesh = buildTerrainConformingCanalMesh(canal, anchorX, anchorZ, cityScale, sampleY, canalMat);
        if (mesh) city.add(mesh);
      }
    }

    // 3) Fortified ring walls & bastion watchtowers (kremlin / basalt / stone)
    if (blueprint.ringWall && input.mapStyle !== 'political') {
      const wallMat = this.ensureWallMaterial(blueprint.ringWall.style);
      const wallMesh = buildTerrainConformingWallMesh(
        realm.capital,
        blueprint.ringWall,
        anchorX,
        anchorZ,
        cityScale,
        sampleY,
        wallMat,
      );
      if (wallMesh) city.add(wallMesh);
      if (blueprint.ringWall.towers.length > 0) {
        const towerGeo = this.ensureTowerGeometry();
        const towers = new THREE.InstancedMesh(towerGeo, wallMat, blueprint.ringWall.towers.length);
        towers.name = `atlas3:terra-cona-wall-towers:${realm.capital}`;
        towers.castShadow = false;
        towers.receiveShadow = true;
        const dummy = new THREE.Object3D();
        blueprint.ringWall.towers.forEach((t, idx) => {
          const lx = t.x * cityScale;
          const lz = t.z * cityScale;
          const wy = sampleY(anchorX + lx, anchorZ + lz) - 0.3 * cityScale;
          dummy.position.set(lx, wy, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(t.radius * cityScale, t.height * cityScale, t.radius * cityScale);
          dummy.updateMatrix();
          towers.setMatrixAt(idx, dummy.matrix);
        });
        towers.instanceMatrix.needsUpdate = true;
        towers.computeBoundingSphere();
        city.add(towers);
      }
    }

    // 4) 2-tier 100%-textured Meshy InstancedMesh buildings (ALL mounted tiers pickable/editable/enterable!)
    // Only landmarks & GM-edited overrides cast shadows; fabric buildings receiveShadow only (~95% fewer shadow tris!).
    const heroGameItems = gameItems.filter((item) => item.landmark || item.hasOverride || item.isCustom);
    const fabricGameItems = gameItems.filter((item) => !item.landmark && !item.hasOverride && !item.isCustom);
    const mountedGameHeroCount =
      heroGameItems.length > 0
        ? this.mountResolvedInstances(city, heroGameItems, anchorX, anchorZ, cityScale, 'game', sampleY, realm.capital, true)
        : 0;
    const mountedGameFabricCount =
      fabricGameItems.length > 0
        ? this.mountResolvedInstances(city, fabricGameItems, anchorX, anchorZ, cityScale, 'game', sampleY, realm.capital, false)
        : 0;
    const mountedLod1Count =
      lod1Items.length > 0
        ? this.mountResolvedInstances(city, lod1Items, anchorX, anchorZ, cityScale, 'lod1', sampleY, realm.capital, false)
        : 0;

    if (mountedGameHeroCount + mountedGameFabricCount + mountedLod1Count === 0 && resolvedItems.length > 0) {
      city.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          (obj.name.includes('-plaza:') ||
            obj.name.includes('-road:') ||
            obj.name.includes('-apron:') ||
            obj.name.includes('-canal:') ||
            obj.name.includes('-wall:'))
        ) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      return null;
    }

    // 5) Instanced contact shadows (#1429 #4) + biome-matched 3D trees in parks & outskirts
    if (input.mapStyle !== 'political') {
      this.mountBuildingContactShadows(
        city,
        [...heroGameItems, ...fabricGameItems, ...lod1Items],
        blueprint.ringWall?.towers ?? [],
        anchorX,
        anchorZ,
        cityScale,
        sampleY,
        realm.capital,
      );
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
    return gameItems.length + lod1Items.length;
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
      const shadows = new THREE.InstancedMesh(res.shadowGeo, res.shadowMat, list.length);
      trunks.castShadow = false;
      trunks.receiveShadow = true;
      crowns.castShadow = false;
      crowns.receiveShadow = true;
      shadows.castShadow = false;
      shadows.receiveShadow = false;
      shadows.renderOrder = 1;
      trunks.frustumCulled = true;
      crowns.frustumCulled = true;
      shadows.frustumCulled = true;
      trunks.name = `atlas3:terra-cona-trunks:${tag}:${kind}`;
      crowns.name = `atlas3:terra-cona-crowns:${tag}:${kind}`;
      shadows.name = `atlas3:terra-cona-tree-shadows:${tag}:${kind}`;
      const autumnTints = [0xffffff, 0xf2b574, 0xd9734e, 0xf7d882];
      const cherryTints = [0xffffff, 0xfbc7d9, 0xffe8f0];
      const pineTints = [0xffffff, 0xe8f2e5, 0xf2f7ef, 0xdbe8d8];
      const broadleafTints = [0xffffff, 0xeef5e4, 0xf7f3de, 0xe0ecd2];
      const cypressTints = [0xffffff, 0xe6eee2, 0xf0f4ec];
      const palmTints = [0xffffff, 0xf0f5df, 0xf8f3d8];
      const tintColor = new THREE.Color();
      const shadowDummy = new THREE.Object3D();
      const slopeNormal = new THREE.Vector3();
      const upVec = new THREE.Vector3(0, 1, 0);
      const hashTreeId = (id: string): number => {
        let h = 2166136261;
        for (let i = 0; i < id.length; i += 1) {
          h ^= id.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return h >>> 0;
      };
      list.forEach((tree, index) => {
        const lx = tree.x * scale;
        const lz = tree.z * scale;
        const wx = anchorX + lx;
        const wz = anchorZ + lz;
        const groundY = sampleY(wx, wz);
        const wy = groundY - 0.08 * scale;
        const h = hashTreeId(tree.id);
        const sVar = tree.scale * scale;
        dummy.position.set(lx, wy, lz);
        dummy.rotation.set(0, ((h % 3600) / 3600) * Math.PI * 2, 0);
        dummy.scale.set(sVar * (0.92 + (h % 17) * 0.01), sVar * (0.90 + ((h >>> 5) % 21) * 0.01), sVar * (0.92 + ((h >>> 9) % 17) * 0.01));
        dummy.updateMatrix();
        trunks.setMatrixAt(index, dummy.matrix);
        crowns.setMatrixAt(index, dummy.matrix);
        const eps = 1.2 * scale;
        const sx = (sampleY(wx + eps, wz) - sampleY(wx - eps, wz)) / (2 * eps);
        const sz = (sampleY(wx, wz + eps) - sampleY(wx, wz - eps)) / (2 * eps);
        slopeNormal.set(-sx, 1, -sz).normalize();
        shadowDummy.position.set(lx, Math.max(0.10, groundY + 0.085 * scale), lz);
        shadowDummy.quaternion.setFromUnitVectors(upVec, slopeNormal);
        shadowDummy.scale.setScalar(sVar * (kind === 'cypress' ? 0.62 : 0.90));
        shadowDummy.updateMatrix();
        shadows.setMatrixAt(index, shadowDummy.matrix);
        if (kind === 'autumn') tintColor.setHex(autumnTints[h % autumnTints.length]!);
        else if (kind === 'cherry') tintColor.setHex(cherryTints[h % cherryTints.length]!);
        else if (kind === 'pine') tintColor.setHex(pineTints[h % pineTints.length]!);
        else if (kind === 'cypress') tintColor.setHex(cypressTints[h % cypressTints.length]!);
        else if (kind === 'palm') tintColor.setHex(palmTints[h % palmTints.length]!);
        else tintColor.setHex(broadleafTints[h % broadleafTints.length]!);
        crowns.setColorAt(index, tintColor);
      });
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      shadows.instanceMatrix.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      shadows.computeBoundingSphere();
      target.add(shadows);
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
    const baseKey = `${site.id}:${lod}:${mapStyle}:${editsFp}:${resolvedItems.length}`;
    const revKey = input.terrainRevisionKey ?? '';
    const key = `${baseKey}:${revKey}`;
    const existing = this.siteGroups.get(site.id);
    if (existing) {
      if (existing.userData.terraKey === key) return resolvedItems.length;
      const dirty = input.terrainDirtyBounds;
      const movedOverrideHit =
        dirty !== null &&
        dirty !== undefined &&
        resolvedItems.some(
          (item) =>
            item.hasOverride &&
            boundsOverlapCircle(dirty, item.worldX, item.worldZ, item.footprintRadius + 4),
        );
      if (
        existing.userData.terraBaseKey === baseKey &&
        dirty &&
        dirty.revisionKey === revKey &&
        dirty.prevRevisionKey === existing.userData.terraRevKey &&
        !movedOverrideHit &&
        !boundsOverlapCircle(dirty, site.x, site.z, site.radiusWu + 12)
      ) {
        existing.userData.terraKey = key;
        existing.userData.terraRevKey = revKey;
        return resolvedItems.length;
      }
    }

    // If every building at a site was tombstoned/deleted, remove its plaza/road/trees too.
    if (resolvedItems.length === 0) {
      if (existing) this.disposeSite(site.id, existing);
      return 0;
    }

    const distToCam = Math.hypot(site.x - input.cameraX, site.z - input.cameraZ);
    const assetLod = lod === 'game' && input.span <= 65 && distToCam <= 55 ? 'game' : 'lod1';
    const assetIds = [...new Set(resolvedItems.map((inst) => resolveRenderAssetId(inst)))];
    await Promise.all(assetIds.map((id) => this.loadAsset(id, assetLod)));
    if (this.disposed || this.pendingSync !== null) return resolvedItems.length;

    if (existing) this.disposeSite(site.id, existing);
    const sampleY = input.sampleGroundY ?? (() => 1);
    const group = new THREE.Group();
    group.name = `atlas3:terra-cona-site:${site.id}`;
    group.userData.terraKey = key;
    group.userData.terraBaseKey = baseKey;
    group.userData.terraRevKey = revKey;
    group.position.set(site.x, 0, site.z);

    if (blueprint.plaza) {
      const roadMat = this.ensureRoadMaterial();
      const fakeBp: TerraConaCityBlueprint = {
        capital: site.id,
        realm: site.realm,
        seed: 0,
        radius: site.radiusWu,
        anchorX: site.x,
        anchorZ: site.z,
        morphology: getTerraConaCityMorphology(site.capital),
        apronRadius: 0,
        plaza: blueprint.plaza,
        roads: blueprint.roads,
        ringWall: null,
        canals: [],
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

    // Preload BEFORE disposing existing customGroup so buildings never flicker or vanish on pendingSync/failure!
    // Custom buildings (`isCustom: true`) always render their exact chosen asset (never substituted).
    const assetLod = lod === 'game' ? 'game' : 'lod1';
    const assetIds = [...new Set(validList.map((b) => b.assetId))];
    await Promise.all(assetIds.map((id) => this.loadAsset(id, assetLod)));
    if (this.disposed || this.pendingSync !== null) return validList.length;

    const anyLoaded = assetIds.some((id) => this.cache.has(`${id}:${assetLod}`));
    if (!anyLoaded && validList.length > 0) {
      return null;
    }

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
      true,
    );
    if (mountedMeshCount === 0 && items.length > 0) {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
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

  private evictUnusedCachedAssets(): void {
    if (this.cache.size <= AtlasThreeTerraConaLayer.MAX_CACHED_ASSETS) return;
    const inUse = new Set<string>();
    const collect = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && typeof obj.userData.terraConaCacheKey === 'string') {
          inUse.add(obj.userData.terraConaCacheKey);
        }
      });
    };
    for (const city of this.cityGroups.values()) collect(city);
    for (const site of this.siteGroups.values()) collect(site);
    if (this.customGroup) collect(this.customGroup);

    const keys = [...this.cache.keys()];
    for (const cacheKey of keys) {
      if (this.cache.size <= AtlasThreeTerraConaLayer.MAX_CACHED_ASSETS) break;
      if (inUse.has(cacheKey)) continue;
      const asset = this.cache.get(cacheKey);
      if (!asset) continue;
      const mats: THREE.Material[] = [];
      for (const part of asset.parts) {
        part.geometry.dispose();
        mats.push(part.material);
      }
      disposeMaterialList(mats, true);
      this.cache.delete(cacheKey);
    }
  }

  private async loadAsset(assetId: string, lod: 'game' | 'lod1'): Promise<LoadedAsset | null> {
    if (this.disposed) return null;
    const cacheKey = `${assetId}:${lod}`;
    const hit = this.cache.get(cacheKey);
    if (hit) {
      // Touch entry to maintain true LRU order in Map iteration.
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, hit);
      return hit;
    }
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
            // Avoid disposing textures shared with slot 0; dispose material wrapper only.
            const unused = obj.material.slice(1).filter(Boolean);
            if (unused.length > 0) disposeMaterialList(unused, false);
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
      } else if (
        obj instanceof THREE.Mesh &&
        (obj.name.includes('-plaza:') ||
          obj.name.includes('-road:') ||
          obj.name.includes('-apron:') ||
          obj.name.includes('-canal:') ||
          obj.name.includes('-wall:'))
      ) {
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

  private disposeForests(): void {
    if (this.forestGroup) {
      this.forestGroup.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      this.group.remove(this.forestGroup);
      this.forestGroup = null;
    }
    this.lastForestKey = '';
  }

  /**
   * Deterministic lush regional 3D forest cluster scatter around visible wooded biomes
   * (`span < 420`, `Satellit` mode only). Excludes all water, steep peaks, capitals & world sites.
   */
  private syncRegionalForests(
    input: AtlasThreeTerraConaSyncInput,
    mapStyle: TerraConaMapStyle,
    terrainRev: string,
  ): number {
    if (input.mapScale !== 'world' || mapStyle === 'political' || input.span >= 420) {
      this.disposeForests();
      return 0;
    }
    const maxTrees =
      input.presetId === 'high' ? 1100 : input.presetId === 'balanced' ? 620 : 220;
    const reach = Math.min(260, Math.max(95, input.span * 0.92));
    const cellSize = 18;
    const cxCell = Math.round(input.cameraX / cellSize);
    const czCell = Math.round(input.cameraZ / cellSize);
    const forestKey = `${input.presetId}:${terrainRev}:${Math.round(reach / 45)}:${cxCell}:${czCell}`;
    if (forestKey === this.lastForestKey && this.forestGroup) {
      let existing = 0;
      this.forestGroup.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && o.name.includes('-crowns:')) existing += o.count;
      });
      return existing;
    }

    this.disposeForests();
    const minCellX = Math.floor((input.cameraX - reach) / cellSize);
    const maxCellX = Math.ceil((input.cameraX + reach) / cellSize);
    const minCellZ = Math.floor((input.cameraZ - reach) / cellSize);
    const maxCellZ = Math.ceil((input.cameraZ + reach) / cellSize);

    if (!this.cachedCityExclusions) {
      this.cachedCityExclusions = TERRA_CONA_REALMS.map((r) => {
        const dry = findNearestTerraConaDryLand(r.capitalX, r.capitalY);
        const ax = dry ? dry.x : r.capitalX;
        const az = dry ? dry.z : r.capitalY;
        return {
          x: ax,
          z: az,
          rSq: Math.pow(terraConaCityWorldRadius(r) + 4.5, 2),
        };
      });
    }
    const cityExclusions = this.cachedCityExclusions;
    const siteExclusions = listTerraConaWorldSites().map((s) => ({
      x: s.x,
      z: s.z,
      rSq: Math.pow(s.radiusWu + 3.0, 2),
    }));

    const hash2 = (ix: number, iz: number, salt: number): number => {
      let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };

    // Sort candidate cells radially around camera so maxTrees never biases to NW corner
    const candidateCells: { gx: number; gz: number; baseX: number; baseZ: number; dSq: number }[] = [];
    const reachSq = reach * reach;
    for (let gz = minCellZ; gz <= maxCellZ; gz += 1) {
      for (let gx = minCellX; gx <= maxCellX; gx += 1) {
        const baseX = (gx + 0.5) * cellSize;
        const baseZ = (gz + 0.5) * cellSize;
        const dSq = (baseX - input.cameraX) ** 2 + (baseZ - input.cameraZ) ** 2;
        if (dSq <= reachSq) candidateCells.push({ gx, gz, baseX, baseZ, dSq });
      }
    }
    candidateCells.sort((a, b) => a.dSq - b.dSq);

    const sampleY = input.sampleGroundY ?? sampleTerraConaReliefElevation;
    const trees: TerraConaTreeInstance[] = [];
    const slopeEps = 2.0;
    for (let c = 0; c < candidateCells.length && trees.length < maxTrees; c += 1) {
      const { gx, gz, baseX, baseZ } = candidateCells[c]!;
      const biome = sampleTerraConaCanonicalBiomeCode(baseX, baseZ);
      const clusterCount =
        biome === 2
          ? 3 + Math.floor(hash2(gx, gz, 1) * 4)
          : biome === 1 && hash2(gx, gz, 2) > 0.58
            ? 2
            : 0;
      if (clusterCount === 0) continue;

      for (let k = 0; k < clusterCount && trees.length < maxTrees; k += 1) {
        const ox = (hash2(gx, gz, 10 + k * 3) - 0.5) * cellSize * 0.92;
        const oz = (hash2(gx, gz, 11 + k * 3) - 0.5) * cellSize * 0.92;
        const wx = baseX + ox;
        const wz = baseZ + oz;
        if (!isTerraConaLand(wx, wz, 0.55)) continue;
        const wy = sampleY(wx, wz);
        if (wy < 0.65 || wy > 18.5) continue;
        // Skip vertical cliffs via local finite-difference slope check
        const dx = (sampleY(wx + slopeEps, wz) - sampleY(wx - slopeEps, wz)) / (2 * slopeEps);
        const dz = (sampleY(wx, wz + slopeEps) - sampleY(wx, wz - slopeEps)) / (2 * slopeEps);
        if (Math.hypot(dx, dz) > 0.34) continue;

        let blocked = false;
        for (let i = 0; i < cityExclusions.length; i += 1) {
          const ex = cityExclusions[i]!;
          if ((wx - ex.x) ** 2 + (wz - ex.z) ** 2 < ex.rSq) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        for (let i = 0; i < siteExclusions.length; i += 1) {
          const ex = siteExclusions[i]!;
          if ((wx - ex.x) ** 2 + (wz - ex.z) ** 2 < ex.rSq) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const pick = hash2(gx, gz, 12 + k * 3);
        const kind: TerraConaTreeKind =
          wz < 260 ? (pick > 0.25 ? 'pine' : 'broadleaf') : pick > 0.55 ? 'pine' : pick > 0.14 ? 'broadleaf' : 'autumn';
        trees.push({
          id: `reg:${gx}:${gz}:${k}`,
          x: wx,
          z: wz,
          kind,
          scale: 0.95 + hash2(gx, gz, 40 + k) * 0.85,
        });
      }
    }

    if (trees.length === 0) {
      this.lastForestKey = forestKey;
      return 0;
    }
    const group = new THREE.Group();
    group.name = 'atlas3:terra-cona-regional-forests';
    this.mountTrees(group, trees, 'regional', 0, 0, 1.0, sampleY);
    this.group.add(group);
    this.forestGroup = group;
    this.lastForestKey = forestKey;
    return trees.length;
  }

  private clearCities(): void {
    this.disposeForests();
    this.lastSampleGroundY = null;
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
