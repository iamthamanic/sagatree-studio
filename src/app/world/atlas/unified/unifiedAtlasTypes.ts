/**
 * unifiedAtlasTypes — Shared props, drag state types, scale constants, and pure
 * helper functions extracted from UnifiedAtlasEditor.tsx.
 */
import type { ReactNode } from 'react';
import {
  DEFAULT_ATLAS_BOUNDS,
  type AtlasHierarchyLodBand,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasNavCameraView,
  type AtlasWorldCameraState,
  type AtlasWorldSceneMapInput,
  type DungeonGeneratorMeta,
  type SettlementGeneratorMeta,
  type UnifiedCanvasDoc,
  type WebglRuntimeState,
  type WorldAtlasBounds,
} from '../../../../domains/world/atlas';
import type { AtlasCamera, AtlasRect } from '../../../../domains/world/map';
import {
  placeKindForAuthor,
  type AtlasPlaceAuthorKind,
  type AtlasPlaceNavItem,
  type AtlasWebglNavTree,
  type SettlementPresetId,
} from '../../../../domains/world/places';
import {
  CITY_RECT,
  INN_RECT,
  NORTH_RECT,
  REGION_RECT,
  pointInRect,
} from './eldoria-scene';
import type { WorldNodeKind } from '../../../../domains/world/hierarchy';
import type {
  AtlasThreeWorldMapSource,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';

export type UnifiedAtlasCreatePlaceInput = {
  readonly authorKind: AtlasPlaceAuthorKind;
  readonly name: string;
  readonly settlementPresetId: SettlementPresetId | null;
  readonly x: number;
  readonly y: number;
  readonly stampSize: number;
  readonly seedKey: string;
  readonly placeKind: ReturnType<typeof placeKindForAuthor>;
};

export type UnifiedAtlasEditorProps = {
  readonly doc: UnifiedCanvasDoc;
  readonly mapBounds?: WorldAtlasBounds;
  readonly canEdit: boolean;
  readonly onDocChange: (next: UnifiedCanvasDoc) => void;
  readonly dungeonMeta?: DungeonGeneratorMeta | null;
  readonly onDungeonMetaChange?: (next: DungeonGeneratorMeta | null) => void;
  readonly settlementMeta?: SettlementGeneratorMeta | null;
  readonly onSettlementMetaChange?: (next: SettlementGeneratorMeta | null) => void;
  readonly onCreatePlace?: (input: UnifiedAtlasCreatePlaceInput) => Promise<void>;
  readonly placeNav?: readonly AtlasPlaceNavItem[];
  readonly webglNavTree?: AtlasWebglNavTree | null;
  readonly activePlaceId?: string | null;
  readonly onWebglNavSelect?: (payload: {
    readonly placeId: string | null;
    readonly mapId: string | null;
    readonly worldRoot: boolean;
    readonly located?: boolean;
    readonly drillAllowed?: boolean;
  }) => void;
  readonly onWebglNavRename?: (payload: {
    readonly placeId: string;
    readonly label: string;
  }) => void;
  readonly onWebglNavAdd?: (payload: {
    readonly uiKind: string;
    readonly parentId: string;
  }) => void;
  readonly onWebglNavDuplicate?: (payload: { readonly placeId: string }) => void;
  readonly onWebglNavArchive?: (payload: { readonly placeId: string }) => void;
  readonly onWebglNavReparent?: (payload: { readonly placeId: string }) => void;
  readonly activeNodeKind?: WorldNodeKind | null;
  readonly mapSketchStatus?: 'unlocated' | 'unsketched' | 'ready' | null;
  readonly mapScale?: AtlasMapScale;
  readonly basemapUrl?: string | null;
  readonly terraConaEnabled?: boolean;
  readonly terraConaSettlementCapital?: string | null;
  readonly persistedTerraConaBuildingKeys?: ReadonlySet<string>;
  readonly persistedTerraConaSeedOffsets?: ReadonlyMap<string, number>;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
  readonly onBackToTerraConaCity?: () => void;
  readonly onReforgePersistedTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
  readonly terraConaInteriorTitle?: string | null;
  readonly terraConaInteriorPersisted?: boolean;
  readonly restoreTerraConaBuildingId?: string | null;
  readonly onRestoreTerraConaBuildingConsumed?: () => void;
  readonly basemapTileLayer?: unknown;
  readonly atlasLabels?: readonly {
    readonly id: string;
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly kind?: string;
    readonly rank?: number;
  }[] | null;
  readonly mapPins?: readonly AtlasMapPin[] | null;
  readonly metersPerUnit?: number | null;
  readonly surfaceMode?: '3d' | '2d';
  readonly onSurfaceModeChange?: (mode: '3d' | '2d') => void;
  readonly worldSceneGraph?: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  } | null;
  readonly spatialContainment?: AtlasSpatialContainmentAdapter | null;
  readonly isChildDocumentEditMode?: boolean;
  readonly onRequestEditMap?: (payload: {
    readonly mapId: string;
    readonly placeId: string | null;
    readonly worldCamera: AtlasWorldCameraState | null;
    readonly focusedMapId: string | null;
  }) => void;
  readonly onReturnToWorld?: () => void;
  readonly restoreWorldFocus?: {
    readonly camera: AtlasWorldCameraState;
    readonly focusedMapId: string | null;
    readonly focusedPlaceId: string | null;
  } | null;
  readonly onRestoreWorldFocusConsumed?: () => void;
  readonly onRequestSave?: () => void;
  readonly onWebglMountError?: (message: string | null) => void;
  readonly surfaceActions?: ReactNode;
  readonly playerView?: boolean;
  readonly worldId?: string;
  readonly sagaPublicId?: string | null;
  readonly canvasLeftRail?: ReactNode;
  readonly mapKey?: string;
  readonly mapTitle?: string | null;
  readonly webglRuntime?: WebglRuntimeState | null;
  readonly onWebglRuntimeChange?: (next: WebglRuntimeState) => void;
  readonly locateSession?: { readonly childTitle: string } | null;
  readonly onLocateCommit?: (rect: {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
  }) => void;
  readonly onLocateCancel?: () => void;
  readonly navRestoreView?: (AtlasNavCameraView & { readonly forceRestore?: boolean }) | null;
  readonly navPendingFocus?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly onNavPendingFocusConsumed?: () => void;
  readonly onNavViewChange?: (view: AtlasNavCameraView) => void;
  readonly onHierarchyBack?: () => void;
  readonly hierarchyLodBand?: AtlasHierarchyLodBand | null;
  readonly referenceImageUrl?: string | null;
  readonly referenceImageSlot?: ReactNode;
};

export type DragState =
  | { readonly mode: 'pan'; readonly px: number; readonly py: number; readonly cam: AtlasCamera }
  | {
      readonly mode: 'locate';
      readonly start: { readonly x: number; readonly y: number };
    }
  | {
      readonly mode: 'paint';
      readonly strokeId: string;
    }
  | {
      readonly mode: 'height';
      readonly heightMode: 'raise' | 'lower' | 'smooth' | 'flatten';
      readonly flattenTargetHeight?: number;
    }
  | {
      readonly mode: 'shape';
      readonly start: { x: number; y: number };
      readonly kind: 'room' | 'wall' | 'road';
    }
  | {
      readonly mode: 'move_object';
      readonly id: string;
      readonly ox: number;
      readonly oy: number;
      readonly sx: number;
      readonly sy: number;
    }
  | {
      readonly mode: 'move_room';
      readonly id: string;
      readonly ox: number;
      readonly oy: number;
      readonly sx: number;
      readonly sy: number;
    }
  | {
      readonly mode: 'move_room_vertex';
      readonly id: string;
      readonly index: number;
    }
  | {
      readonly mode: 'move_stroke_point';
      readonly id: string;
      readonly index: number;
    }
  | {
      readonly mode: 'move_wall_endpoint';
      readonly id: string;
      readonly endpoint: 1 | 2;
    }
  | {
      readonly mode: 'resize_room';
      readonly id: string;
      readonly ox: number;
      readonly oy: number;
      readonly ow: number;
      readonly oh: number;
      readonly sx: number;
      readonly sy: number;
    }
  | {
      readonly mode: 'marquee';
      readonly start: { x: number; y: number };
    }
  | null;

export const PRODUCT_WORLD_RECT: AtlasRect = {
  x: DEFAULT_ATLAS_BOUNDS.minX,
  y: DEFAULT_ATLAS_BOUNDS.minY,
  width: DEFAULT_ATLAS_BOUNDS.maxX - DEFAULT_ATLAS_BOUNDS.minX,
  height: DEFAULT_ATLAS_BOUNDS.maxY - DEFAULT_ATLAS_BOUNDS.minY,
};

export const PRODUCT_SCALE_LABEL: Readonly<
  Record<AtlasMapScale, { readonly tag: string; readonly crumb: string }>
> = {
  world: { tag: 'WELTKARTE', crumb: 'Weltkarte' },
  settlement: { tag: 'ORTSKARTE', crumb: 'Ortskarte' },
  interior: { tag: 'INNENRAUM', crumb: 'Innenraum' },
};

export function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

export function easing(t: number): number {
  return t * t * (3 - 2 * t);
}

export type EldoriaStage = 'world' | 'north' | 'region' | 'city' | 'inn';

export function stageAt(cam: AtlasCamera, scale: number): EldoriaStage {
  const p = cam.center;
  if (pointInRect(p, INN_RECT) && scale * INN_RECT.width > 270) return 'inn';
  if (pointInRect(p, CITY_RECT) && scale * CITY_RECT.width > 360) return 'city';
  if (pointInRect(p, REGION_RECT) && scale * REGION_RECT.width > 350) return 'region';
  if (pointInRect(p, NORTH_RECT) && scale * NORTH_RECT.width > 400) return 'north';
  return 'world';
}

export const STAGE_LABEL: Record<EldoriaStage, [string, string]> = {
  world: ['WELT', 'Weltkarte'],
  north: ['LAND', 'Demo-Nordreich'],
  region: ['REGION', 'Demo-Mark'],
  city: ['STADT', 'Dornhain'],
  inn: ['INNENRAUM', 'Demo-Kupferlaterne'],
};

export const PAINT_HEIGHT: Record<EldoriaStage, number> = {
  world: 18,
  north: 6,
  region: 2.9,
  city: 1,
  inn: 0.18,
};

export function fingerprintSettlementHeightfield(
  hf: UnifiedCanvasDoc['heightfield'] | null | undefined,
): string {
  if (!hf) return 'none';
  let h = 2166136261 >>> 0;
  const mix = (n: number): void => {
    const v = Math.round(n * 1000) | 0;
    h ^= v & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 16) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 24) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
  };
  mix(hf.cols);
  mix(hf.rows);
  mix(hf.cellSize);
  mix(hf.originX);
  mix(hf.originZ);
  mix(hf.waterLevel);
  mix(hf.assetRef.version);
  mix(hf.biomeOnly ? 1 : 0);
  mix(hf.deltaMode ? 1 : 0);
  for (let i = 0; i < hf.heights.length; i += 1) mix(hf.heights[i] ?? 0);
  if (hf.biomeMask) {
    mix(hf.biomeMask.length);
    for (let i = 0; i < hf.biomeMask.length; i += 1) mix(hf.biomeMask[i] ?? 0);
  } else {
    mix(-1);
  }
  if (hf.biomeWeights) {
    mix(hf.biomeWeights.length);
    for (let i = 0; i < hf.biomeWeights.length; i += 1) mix(hf.biomeWeights[i] ?? 0);
  } else {
    mix(-1);
  }
  return `${hf.cols}x${hf.rows}:${h.toString(16)}`;
}
