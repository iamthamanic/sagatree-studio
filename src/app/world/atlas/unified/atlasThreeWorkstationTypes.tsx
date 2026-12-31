/**
 * atlasThreeWorkstationTypes — Shared types, layer/hierarchy tables, small helpers,
 * and PrefabPreviewThumb extracted from AtlasThreeWorkstation.tsx.
 */
import type { ReactNode } from 'react';
import type {
  AtlasAtmosphereState,
  AtlasGraphicsPresetId,
  AtlasHeightfield,
  AtlasMapPin,
  AtlasMapScale,
  AtlasPrefabPreviewKind,
  AtlasWorldCameraState,
  AtlasWorldSceneMapInput,
  SpatialBounds2D,
  UnifiedCanvasDoc,
  UnifiedCanvasLayerId,
} from '../../../../domains/world/atlas';
import type { AtlasWebglNavTree } from '../../../../domains/world/places';
import type {
  AtlasThreeCameraMode,
  AtlasThreeWorldMapSource,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasNativeNavSelectPayload } from './AtlasNative3dEditor';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';

export type AtlasThreeToolId =
  | 'hand'
  | 'select'
  | 'move'
  | 'rotate'
  | 'scale'
  | 'height'
  | 'biome'
  | 'road'
  | 'zone'
  | 'prop'
  | 'stamp'
  | 'token'
  | 'fog'
  | 'eraser';

export function PrefabPreviewThumb({
  kind,
  primaryHex,
  accentHex,
}: {
  readonly kind: AtlasPrefabPreviewKind;
  readonly primaryHex: string;
  readonly accentHex: string;
}) {
  return (
    <svg viewBox="0 0 36 36" className="size-7 shrink-0 rounded border border-border/60 bg-slate-900/80 p-0.5" aria-hidden>
      {kind === 'house' ? (
        <>
          <rect x="7" y="16" width="22" height="14" rx="1" fill={primaryHex} />
          <polygon points="4,17 18,6 32,17" fill={accentHex} />
          <rect x="15" y="22" width="6" height="8" fill="#4b3423" />
        </>
      ) : kind === 'tower' ? (
        <>
          <rect x="11" y="13" width="14" height="18" fill={primaryHex} />
          <polygon points="8,14 18,4 28,14" fill={accentHex} />
          <rect x="16" y="23" width="4" height="8" fill="#4b3423" />
        </>
      ) : kind === 'wall' || kind === 'gate' ? (
        <>
          <rect x="4" y="14" width="28" height="14" rx="1" fill={primaryHex} />
          <rect x="5" y="10" width="5" height="4" fill={accentHex} />
          <rect x="15" y="10" width="6" height="4" fill={accentHex} />
          <rect x="26" y="10" width="5" height="4" fill={accentHex} />
          {kind === 'gate' ? <path d="M13,28 V19 A5,5 0 0,1 23,19 V28 Z" fill="#1e293b" /> : null}
        </>
      ) : kind === 'tree' ? (
        <>
          <rect x="15" y="21" width="6" height="10" fill={accentHex} />
          <circle cx="18" cy="14" r="9" fill={primaryHex} />
        </>
      ) : kind === 'pine' ? (
        <>
          <rect x="15" y="23" width="6" height="8" fill={accentHex} />
          <polygon points="18,4 7,20 29,20" fill={primaryHex} />
          <polygon points="18,10 6,25 30,25" fill={primaryHex} />
        </>
      ) : kind === 'pillar' || kind === 'altar' ? (
        <>
          <rect x="8" y="24" width="20" height="6" fill={primaryHex} />
          <rect x="12" y="9" width="12" height="15" fill={primaryHex} />
          <rect x="10" y="7" width="16" height="4" fill={accentHex} />
        </>
      ) : kind === 'stairs' ? (
        <>
          <rect x="6" y="24" width="24" height="5" fill={primaryHex} />
          <rect x="10" y="18" width="20" height="6" fill={primaryHex} />
          <rect x="15" y="12" width="15" height="6" fill={accentHex} />
          <rect x="20" y="7" width="10" height="5" fill={primaryHex} />
        </>
      ) : kind === 'lamp' ? (
        <>
          <rect x="15" y="14" width="6" height="16" fill={primaryHex} />
          <polygon points="18,4 13,12 18,15 23,12" fill={accentHex} />
        </>
      ) : (
        <>
          <rect x="7" y="13" width="22" height="13" rx="2" fill={primaryHex} />
          <circle cx="24" cy="14" r="4" fill={accentHex} />
        </>
      )}
    </svg>
  );
}

export const LAYER_ROWS: readonly { readonly id: UnifiedCanvasLayerId; readonly label: string }[] = [
  { id: 'terrain', label: 'Gelände & Relief' },
  { id: 'roads', label: 'Flüsse & Wege' },
  { id: 'objects', label: 'Gebäude & Objekte' },
  { id: 'interior', label: 'Innenräume' },
];

export const NEXT_CHILD_KIND: Readonly<Record<string, { readonly uiKind: string; readonly label: string }>> = {
  world: { uiKind: 'kontinent', label: 'Kontinent' },
  kontinent: { uiKind: 'land', label: 'Land' },
  land: { uiKind: 'ort', label: 'Ort' },
  ort: { uiKind: 'gebaeude', label: 'Gebäude / Dungeon' },
  gebaeude: { uiKind: 'raum', label: 'Raum' },
};

export function uid(): string {
  return `a3-${Math.random().toString(36).slice(2, 10)}`;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function defaultSpanForScale(scale: AtlasMapScale): number {
  if (scale === 'world') return 430;
  if (scale === 'settlement') return 195;
  return 130;
}

export type AtlasThreeWorkstationProps = {
  readonly doc: UnifiedCanvasDoc;
  readonly activeFloorLevel?: number | null;
  readonly floors?: readonly { readonly level: number; readonly label: string }[];
  readonly onChangeActiveFloorLevel?: (level: number | null) => void;
  readonly onAddFloor?: () => void;
  readonly canEdit: boolean;
  readonly isPlayerView?: boolean;
  readonly worldId?: string;
  readonly ownerId?: string | null;
  readonly sagaPublicId?: string | null;
  readonly mapKey: string;
  readonly mapScale: AtlasMapScale;
  readonly graphicsPresetId: AtlasGraphicsPresetId;
  readonly onGraphicsPresetChange?: (next: AtlasGraphicsPresetId) => void;
  readonly externalNav: AtlasWebglNavTree | null;
  readonly activePlaceId: string | null;
  readonly mapPins: readonly AtlasMapPin[];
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
  readonly metersPerUnit?: number | null;
  readonly navRestoreView?: {
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
    readonly mode: AtlasThreeCameraMode;
    readonly forceRestore?: boolean;
  } | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onCommitDoc: (next: UnifiedCanvasDoc, recordHistory: boolean) => void;
  readonly onCommitAtmosphere?: (atmosphere: AtlasAtmosphereState) => void;
  readonly onBeginEditBatch?: () => void;
  readonly onCommitEditBatch?: () => void;
  readonly onCancelEditBatch?: () => void;
  readonly sharedWorldCamera?: AtlasWorldCameraState | null;
  readonly onSharedWorldCameraChange?: (next: AtlasWorldCameraState) => void;
  readonly worldSceneGraph?: {
    readonly maps: readonly AtlasWorldSceneMapInput[];
    readonly sources: readonly AtlasThreeWorldMapSource[];
  } | null;
  readonly onNavSelect?: (payload: AtlasNativeNavSelectPayload) => void;
  readonly onNavAdd?: (payload: { readonly uiKind: string; readonly parentId: string }) => void;
  readonly onNavViewChange?: (view: {
    readonly centerX: number;
    readonly centerY: number;
    readonly span: number;
    readonly mode: AtlasThreeCameraMode;
  }) => void;
  readonly onHierarchyBack?: () => void;
  readonly onWebglMountError?: (message: string | null) => void;
  readonly forcedTopDown?: boolean;
  readonly toolsSlot?: ReactNode;
  readonly referenceImageUrl?: string | null;
  readonly referenceImageSlot?: ReactNode;
  readonly topBarExtra?: ReactNode;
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
};

export type DragSession =
  | {
      readonly kind: 'pan';
      readonly startPx: number;
      readonly startPy: number;
      readonly startX: number;
      readonly startZ: number;
      readonly span: number;
      readonly yawRad: number;
    }
  | {
      readonly kind: 'orbit';
      readonly startPx: number;
      readonly startPy: number;
      readonly startYaw: number;
      readonly startPitch: number;
      lastPx?: number;
      lastPy?: number;
      readonly thirdPerson?: boolean;
    }
  | {
      readonly kind: 'compass';
      readonly startPx: number;
      readonly startYaw: number;
      readonly moved: boolean;
    }
  | {
      readonly kind: 'move-object';
      readonly id: string;
      readonly startGroundX: number;
      readonly startGroundZ: number;
      readonly origX: number;
      readonly origY: number;
      readonly origSize: number;
      readonly planeY?: number;
      readonly axisLock?: 'x' | 'z' | null;
      readonly spatialEntityId?: string | null;
      readonly spatialMapId?: string | null;
      readonly origBoundsWorld?: SpatialBounds2D | null;
      lastBoundsWorld?: SpatialBounds2D | null;
    }
  | {
      readonly kind: 'move-spatial-entity';
      readonly id: string;
      readonly spatialEntityId: string;
      readonly startGroundX: number;
      readonly startGroundZ: number;
      readonly origBoundsWorld: SpatialBounds2D;
      lastBoundsWorld: SpatialBounds2D | null;
      moved: boolean;
    }
  | {
      readonly kind: 'move-terra-cona-building';
      readonly buildingId: string;
      readonly hit: TerraConaBuildingPickHit;
      readonly planeY: number;
      readonly startCanvasX: number;
      readonly startCanvasZ: number;
      readonly startPx: number;
      readonly startPy: number;
      dragActivated: boolean;
      readonly origWorldX: number;
      readonly origWorldZ: number;
      readonly origRotationRad: number;
      curWorldX: number;
      curWorldZ: number;
      curRotationRad: number;
      readonly axisLock: 'x' | 'z' | null;
      streetSnapped?: boolean;
    }
  | {
      readonly kind: 'rotate-object';
      readonly id: string;
      readonly startPx: number;
      readonly origAngle: number;
    }
  | {
      readonly kind: 'scale-object';
      readonly id: string;
      readonly startPx: number;
      readonly origSize: number;
      readonly origX: number;
      readonly origY: number;
      readonly spatialEntityId?: string | null;
      readonly spatialMapId?: string | null;
      readonly origBoundsWorld?: SpatialBounds2D | null;
      lastBoundsWorld?: SpatialBounds2D | null;
    }
  | {
      readonly kind: 'scale-spatial-entity';
      readonly id: string;
      readonly spatialEntityId: string;
      readonly startPx: number;
      readonly origBoundsWorld: SpatialBounds2D;
      lastBoundsWorld: SpatialBounds2D | null;
      moved: boolean;
    }
  | {
      readonly kind: 'move-token';
      readonly id: string;
      readonly startGroundX: number;
      readonly startGroundZ: number;
      readonly origX: number;
      readonly origY: number;
      readonly planeY?: number;
      readonly axisLock?: 'x' | 'z' | null;
    }
  | {
      readonly kind: 'height';
      readonly initialHeightfield: AtlasHeightfield | undefined;
      workingHeightfield: AtlasHeightfield | undefined;
      readonly isTerraConaWorld: boolean;
      readonly startElevation: number;
      readonly targetHeight?: number;
      anchorElevation: number;
      dirtyMinX: number;
      dirtyMaxX: number;
      dirtyMinZ: number;
      dirtyMaxZ: number;
      lastPx: number;
      lastPy: number;
      shiftKey: boolean;
      lastGroundX: number;
      lastGroundZ: number;
      lastDabAt: number;
      rafId: number | null;
    }
  | {
      readonly kind: 'biome';
      readonly subMode: 'mask' | 'stroke';
      readonly strokeId?: string;
      readonly planeY?: number;
    };
