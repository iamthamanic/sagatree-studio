/**
 * atlas-three-scene-surfaces — Surface material palette, GeoBuilder & scene plan types.
 * Location: src/infrastructure/world/atlas-three/atlas-three-scene-surfaces.ts
 */
import * as THREE from 'three';
import type { AtlasPbrKind } from './pbr-textures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  resolveAtlasMaterialVariant,
  type AtlasDungeonMaterialVariant,
  type AtlasFogOfWarState,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
  type AtlasHeightfield,
  type AtlasMapScale,
  type AtlasScatterKind,
  type AtlasWorldHeightfieldSource,
  type UnifiedCanvasMaterial,
} from '../../../domains/world/atlas';

export type AtlasThreeLook = 'outdoor' | 'indoor';

export type AtlasThreeSurfaceSpec = {
  readonly pbr: AtlasPbrKind | null;
  readonly color: string;
  readonly roughness: number;
  readonly normalScale: number;
  readonly tile: number;
  readonly emissive?: string;
  readonly metalness?: number;
  readonly vertexColors?: boolean;
};

export const ATLAS_THREE_SURFACES = {
  terrain: {
    pbr: 'grass',
    color: '#ffffff',
    roughness: 0.94,
    normalScale: 0.72,
    tile: 74,
    vertexColors: true,
  },
  'sheet-outdoor': { pbr: 'grass', color: '#bdd0a8', roughness: 0.96, normalScale: 0.52, tile: 74 },
  'sheet-indoor': { pbr: 'rock', color: '#465056', roughness: 0.95, normalScale: 0.7, tile: 54 },
  'floor-cobble': { pbr: 'cobble', color: '#e2d7be', roughness: 0.86, normalScale: 0.72, tile: 20 },
  'floor-stone': { pbr: 'cobble', color: '#b0aca0', roughness: 0.88, normalScale: 0.74, tile: 18 },
  'floor-wood': { pbr: 'wood', color: '#deb486', roughness: 0.72, normalScale: 0.58, tile: 34 },
  'floor-dirt': { pbr: 'dirt', color: '#c8b28d', roughness: 0.96, normalScale: 0.58, tile: 42 },
  'floor-sand': { pbr: 'sand', color: '#e4d5af', roughness: 0.9, normalScale: 0.54, tile: 46 },
  'floor-grass': { pbr: 'grass', color: '#d7e2c2', roughness: 0.95, normalScale: 0.65, tile: 62 },
  'floor-moss': { pbr: 'moss', color: '#9fc29b', roughness: 0.94, normalScale: 0.6, tile: 42 },
  wall: { pbr: 'wall', color: '#ded7c2', roughness: 0.92, normalScale: 0.62, tile: 26 },
  'wall-indoor': { pbr: 'wall', color: '#b6b09f', roughness: 0.94, normalScale: 0.7, tile: 22 },
  plaster: { pbr: 'plaster', color: '#f2e3c7', roughness: 0.95, normalScale: 0.36, tile: 22 },
  'roof-tile': { pbr: 'roofTile', color: '#e69b78', roughness: 0.82, normalScale: 0.88, tile: 16 },
  'roof-slate': { pbr: 'roofSlate', color: '#90a3b5', roughness: 0.74, normalScale: 0.82, tile: 16 },
  'roof-moss': { pbr: 'roofMoss', color: '#a5bd88', roughness: 0.88, normalScale: 0.84, tile: 16 },
  wood: { pbr: 'wood', color: '#c8986b', roughness: 0.84, normalScale: 0.62, tile: 15 },
  'wood-dark': { pbr: 'wood', color: '#5c412c', roughness: 0.86, normalScale: 0.66, tile: 14 },
  'bark-birch': { pbr: 'plaster', color: '#dfd8c8', roughness: 0.86, normalScale: 0.44, tile: 14 },
  rock: { pbr: 'rock', color: '#9ea89e', roughness: 0.92, normalScale: 0.9, tile: 30 },
  snow: { pbr: 'snow', color: '#f2f7fa', roughness: 0.74, normalScale: 0.36, tile: 34 },
  leaf: { pbr: 'moss', color: '#5f9458', roughness: 0.9, normalScale: 0.6, tile: 16 },
  'leaf-sun': { pbr: 'moss', color: '#8fbe65', roughness: 0.88, normalScale: 0.56, tile: 16 },
  'leaf-birch': { pbr: 'moss', color: '#9bc46e', roughness: 0.88, normalScale: 0.52, tile: 16 },
  'leaf-pine': { pbr: 'moss', color: '#3b6f54', roughness: 0.92, normalScale: 0.62, tile: 16 },
  'gold-accent': { pbr: null, color: '#eab95a', roughness: 0.28, normalScale: 0, tile: 1, metalness: 0.72 },
  'iron-dark': { pbr: null, color: '#394048', roughness: 0.42, normalScale: 0, tile: 1, metalness: 0.68 },
  'fabric-crimson': { pbr: 'fabric', color: '#d85852', roughness: 0.92, normalScale: 0.35, tile: 32 },
  'bottle-emerald': { pbr: null, color: '#2b8a64', roughness: 0.14, normalScale: 0, tile: 1, metalness: 0.12 },
  flower: { pbr: null, color: '#f3d474', roughness: 0.85, normalScale: 0, tile: 1 },
  window: { pbr: null, color: '#2b3e4f', roughness: 0.22, normalScale: 0, tile: 1, metalness: 0.18 },
  'window-warm': {
    pbr: null,
    color: '#ffd584',
    roughness: 0.35,
    normalScale: 0,
    tile: 1,
    emissive: '#ffae45',
  },
  flame: { pbr: null, color: '#ffbe66', roughness: 1, normalScale: 0, tile: 1, emissive: '#ffa342' },
  'token-pc': { pbr: null, color: '#06b6d4', roughness: 0.35, normalScale: 0, tile: 1, emissive: '#0891b2' },
  'token-npc': { pbr: null, color: '#f59e0b', roughness: 0.38, normalScale: 0, tile: 1, emissive: '#b45309' },
  'token-creature': { pbr: null, color: '#ef4444', roughness: 0.42, normalScale: 0, tile: 1, emissive: '#991b1b' },
  'token-marker': { pbr: null, color: '#94a3b8', roughness: 0.5, normalScale: 0, tile: 1 },
  'floor-dungeon-moss': { pbr: 'cobble', color: '#86977d', roughness: 0.92, normalScale: 0.78, tile: 20 },
  'wall-dungeon-moss': { pbr: 'moss', color: '#7d9b76', roughness: 0.95, normalScale: 0.78, tile: 20 },
  'floor-dungeon-basalt': { pbr: 'cobble', color: '#5d4f4b', roughness: 0.84, normalScale: 0.84, tile: 22 },
  'wall-dungeon-basalt': { pbr: 'rock', color: '#6e605b', roughness: 0.88, normalScale: 0.86, tile: 22 },
  'floor-dungeon-frost': { pbr: 'cobble', color: '#a3b5c4', roughness: 0.76, normalScale: 0.7, tile: 20 },
  'wall-dungeon-frost': { pbr: 'snow', color: '#8ea4b5', roughness: 0.8, normalScale: 0.7, tile: 20 },
} as const satisfies Record<string, AtlasThreeSurfaceSpec>;

export type AtlasThreeSurfaceKey = keyof typeof ATLAS_THREE_SURFACES;

const DUNGEON_SURFACE_MAP: Readonly<
  Record<AtlasDungeonMaterialVariant, { readonly wall: AtlasThreeSurfaceKey; readonly floor: AtlasThreeSurfaceKey }>
> = {
  'ancient-ashlar': { wall: 'wall-indoor', floor: 'floor-stone' },
  'mossy-crypt': { wall: 'wall-dungeon-moss', floor: 'floor-dungeon-moss' },
  'basalt-forge': { wall: 'wall-dungeon-basalt', floor: 'floor-dungeon-basalt' },
  'frost-vault': { wall: 'wall-dungeon-frost', floor: 'floor-dungeon-frost' },
};

export function resolveDungeonSurfaceKeys(
  seed: string | number,
): { readonly wall: AtlasThreeSurfaceKey; readonly floor: AtlasThreeSurfaceKey } {
  const variant = resolveAtlasMaterialVariant('dungeon', seed);
  return DUNGEON_SURFACE_MAP[variant];
}

export function atlasThreeFloorSurface(
  material: string | undefined,
  scale: AtlasMapScale,
): AtlasThreeSurfaceKey | 'water' {
  const m = (material ?? '').toLowerCase();
  if (m === 'wasser' || m === 'water') return 'water';
  if (m === 'holz' || m === 'wood') return 'floor-wood';
  if (m === 'pflaster' || m === 'paving') return 'floor-cobble';
  if (m === 'stein' || m === 'stone') return scale === 'interior' ? 'floor-stone' : 'rock';
  if (m === 'erde' || m === 'earth') return 'floor-dirt';
  if (m === 'sand') return 'floor-sand';
  if (m === 'moos' || m === 'moss') return 'floor-moss';
  if (m === 'schnee' || m === 'snow') return 'snow';
  return 'floor-grass';
}

export class AtlasThreeGeoBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly triIds: string[] = [];

  constructor(private readonly tile: number) { }

  get triangleCount(): number {
    return this.triIds.length;
  }

  tri(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    id: string,
    normal?: THREE.Vector3,
  ): void {
    const n =
      normal ??
      new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      if (ay >= ax && ay >= az) this.uvs.push(p.x / this.tile, p.z / this.tile);
      else if (az >= ax) this.uvs.push(p.x / this.tile, p.y / this.tile);
      else this.uvs.push(p.z / this.tile, p.y / this.tile);
    }
    this.triIds.push(id);
  }

  geometry(source: THREE.BufferGeometry, matrix: THREE.Matrix4, id: string): void {
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.applyMatrix4(matrix);
    const pos = g.getAttribute('position');
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i);
      const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
      const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
      this.tri(a, b, c, id);
    }
    g.dispose();
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.computeBoundingSphere();
    return g;
  }
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

function composeMatrix(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  rotY = 0,
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(cx, cy, cz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(Math.max(1e-3, sx), Math.max(1e-3, sy), Math.max(1e-3, sz)),
  );
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export type AtlasThreeScatterBatch = {
  readonly kind: AtlasScatterKind;
  readonly minLodTier: AtlasGeometryLodTier;
  readonly matrices: readonly THREE.Matrix4[];
};

export type AtlasThreeAoDisc = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
};

export type AtlasThreeContentBounds = {
  readonly centerX: number;
  readonly centerZ: number;
  readonly fitSpan: number;
};

export type AtlasThreeScenePlan = {
  readonly builders: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>;
  readonly midDetailBuilders: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>;
  readonly nearDetailBuilders: Map<AtlasThreeSurfaceKey, AtlasThreeGeoBuilder>;
  readonly initialLodTier: AtlasGeometryLodTier;
  readonly water: AtlasThreeGeoBuilder;
  readonly terrain: THREE.BufferGeometry | null;
  readonly waterLevel: number;
  readonly contentBounds: AtlasThreeContentBounds;
  readonly doorInstances: { readonly matrices: THREE.Matrix4[]; readonly ids: string[] };
  readonly scatterBatches: readonly AtlasThreeScatterBatch[];
  readonly aoDiscs: readonly AtlasThreeAoDisc[];
  readonly smokePoints: readonly THREE.Vector3[];
  readonly mistPoints: readonly { readonly position: THREE.Vector3; readonly scale: number }[];
  readonly torches: readonly {
    readonly id: string;
    readonly position: THREE.Vector3;
    readonly radius: number;
  }[];
  readonly ids: ReadonlySet<string>;
  readonly look: AtlasThreeLook;
  readonly mapScale: AtlasMapScale;
  readonly fogOverlay?: {
    readonly fogOfWar: AtlasFogOfWarState;
    readonly activeFloorLevel: number;
    readonly floorY: number;
  } | null;
};


export type SharedWorldTerrainBinding = {
  /** Sample the single authoritative world elevation at `(worldX, worldZ)`. */
  readonly sampleElevationWorld: (worldX: number, worldZ: number) => number;
  /** Map this map's local `(x, z)` into World Space `(worldX, worldZ)`. */
  readonly mapToWorld: (localX: number, localZ: number) => readonly [number, number];
  /** Group pivot's vertical scale factor and Y lift so local Y lands flush on the world terrain. */
  readonly verticalScale: number;
  readonly depthLiftY: number;
  readonly waterLevel: number;
};

export type BuildAtlasThreeSceneOptions = {
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly span: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly hideRoofs?: boolean;
  /** Play / explore mode: hide path/border wire ribbons (keep water). */
  readonly hideRoads?: boolean;
  readonly warmWindows?: boolean;
  /** Active cutaway story ceiling (#1315): null = show all stories; integer = cut above level. */
  readonly activeFloorLevel?: number | null;
  /** When true, strips `secret === true` entities before derived scatter & exclusions (ATL3-D01 #1327). */
  readonly isPlayerView?: boolean;
  /**
   * Phase 1.3: When present (Multi-Map outdoor maps), this map renders ONLY overlays
   * (borders, roads, rivers, plazas, buildings, props) sampled onto the single shared
   * chunked world terrain — NEVER generating a second separate landmass terrain mesh.
   */
  readonly sharedWorldTerrain?: SharedWorldTerrainBinding;
  /** Local-space rects occupied by active child maps (keeps coarse parent scatter clear of settlements). */
  readonly exclusionRects?: ReadonlyArray<{
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
    readonly oriented?: {
      readonly centerX: number;
      readonly centerY: number;
      readonly extentX: number;
      readonly extentY: number;
      readonly rotationRad: number;
    };
  }>;
};

export { UNIT_BOX, composeMatrix, hashId };
