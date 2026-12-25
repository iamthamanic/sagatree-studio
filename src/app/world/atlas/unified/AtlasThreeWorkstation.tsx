/**
 * AtlasThreeWorkstation — Full-Bleed Map-First SagaTree Three.js 3D Workstation.
 * Location: src/app/world/atlas/unified/AtlasThreeWorkstation.tsx
 *
 * Preserves SagaTree's original full-bleed Google-Maps / Figma spatial chrome:
 *  - 100 % full-bleed Three.js canvas with infinite ocean/meadow/sky & FogExp2
 *  - Top-left floating collapsible `Ebenen` glass chip → hierarchy + layer panel
 *    (starts collapsed; leaves bottom-left open for `Vollansicht` & `Golden`)
 *  - Top-center minimal floating glass pill (3D/Split/2D · Diorama/Satellit · Quality)
 *  - Top-right floating collapsible `Werkzeuge` glass chip → 3D tools, Darstellung
 *    (Tag/Abend/Nacht, PBR/Illustrativ/Cel, Dächer), Feature Search & Dungeon-Generator
 *  - Bottom-center floating Scale/HUD Taskbar (X · Z | − 100% + | ▦ Grid | ○ 0° Compass)
 *  - Butter-smooth Google-Maps inertia zoom with automatic cross-scale LOD transitions
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  ArrowsOutCardinal,
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowUUpLeft,
  CaretDown,
  CaretRight,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Copy,
  Cube,
  Cursor,
  Door,
  Eraser,
  Eye,
  EyeSlash,
  GlobeHemisphereWest,
  GridFour,
  Hand,
  Magnet,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  Moon,
  Mountains,
  PaintBrush,
  PencilSimple,
  Plus,
  Resize,
  Stack,
  Stamp,
  Sun,
  SunHorizon,
  Trash,
  UserCircle,
  Wrench,
  X,
} from '@phosphor-icons/react';
import {
  ATLAS_ATMOSPHERE_BUDGETS,
  ATLAS_BIOME_BRUSHES,
  ATLAS_PREFAB_CATALOG,
  ATLAS_PREFAB_CATEGORIES,
  ATLAS_TERRAIN_BIOME_BRUSHES,
  ATLAS_TERRAIN_SCULPT_MODES,
  ATLAS_TOKEN_DEFAULT_RADIUS,
  ATLAS_TOKEN_MAX_RADIUS,
  ATLAS_TOKEN_MIN_RADIUS,
  DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
  DEFAULT_ATLAS_3D_GRID_STEP,
  applyAtlasAllRoadsSlopeConform,
  applyAtlasTerrainSculptDab,
  atlasTerrainBiomeFromCode,
  canConformRoadsToHeightfield,
  createAtlasPrefabObject,
  createAtlasToken,
  defaultAtlasAtmosphereState,
  getAtlasPrefabById,
  normalizeAtlasAtmosphere,
  resolveAtlasAtmosphereBudgetTier,
  resolveAtlasPrefabFootprint2d,
  resolveAtlasPrefabInstanceParams,
  searchAtlasPrefabs,
  serializeAtlasPrefabInstanceRef,
  MAX_BUILDING_FLOOR_LEVEL,
  applyMapEdit,
  buildAtlasMaterialCacheScopeKey,
  buildAtlasStreamingAuthScopeKey,
  checkContainment,
  classifyAtlasPortalKind,
  computeAtlasPinZoomPresentation,
  createAtlasWorldCameraState,
  deriveZoomLayerHierarchyState,
  floorElevationY,
  formatAtlasSpanLabelDe,
  heightfieldContentFingerprint,
  isAtlasConformableRoadStroke,
  isAtlasWorldError,
  localToWorld,
  resolveAtlasStreamingBudget,
  resolveContinuousZoomTransition,
  resolveWorldCalibrationMetersPerUnit,
  resolveWorldFocusTarget,
  sampleHeightfield,
  shouldPromptSpatialOperation,
  snapAtlasAngleDeg,
  snapAtlasWorldPoint,
  switchWorldCameraProjection,
  worldToLocal,
  type AtlasAtmosphereState,
  type AtlasFogPreset,
  type AtlasGeometryLodTier,
  type AtlasTerrainBiomeId,
  type AtlasTimeOfDayProfile,
  type AtlasWeatherPreset,
  type AtlasWorldFocusIntent,
  type AtlasZoomLayerState,
  type SpatialBounds2D,
  type SpatialEditIntent,
  type SpatialEditPreferences,
  type WorldOperationPlan,
  type AtlasBiomeBrushId,
  type AtlasDoorState,
  type AtlasGraphicsPresetId,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasPrefabCategory,
  type AtlasPrefabPreviewKind,
  addTerraConaCustomBuilding,
  fingerprintTerraConaBuildingEdits,
  isTerraConaBuildingEditsEmpty,
  markTerraConaBuildingDeleted,
  restoreTerraConaBuilding,
  updateTerraConaCustomBuilding,
  upsertTerraConaBuildingOverride,
  type AtlasPrefabRoofStyle,
  type AtlasStreamingPresetBudget,
  type AtlasTerrainSculptMode,
  type AtlasTokenKind,
  type AtlasWorldCameraState,
  type AtlasWorldSceneMapInput,
  type TerraConaBuildingEditsState,
  type UnifiedCanvasDoc,
  type UnifiedCanvasLayerId,
  type UnifiedCanvasToken,
} from '../../../../domains/world/atlas';
import type { AtlasWebglNavNode, AtlasWebglNavTree } from '../../../../domains/world/places';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  emptyTerraConaDeltaHeightfield,
  filterVisibleTerraConaMapLabels,
  listTerraConaCanonicalMapLabels,
  resolveTerraConaLabelVisibility,
  sampleTerraConaBaseElevation,
  sampleTerraConaCombinedElevation,
  terraConaBuildingKey,
  type TerraConaHierarchyBuildingNode,
  type TerraConaHierarchyGeoNode,
  type TerraConaHierarchyRealmNode,
  type TerraConaHierarchySiteNode,
  type TerraConaMapStyle,
} from '../../../../domains/world/auenwelt';
import { TerraConaHierarchyTree } from './TerraConaHierarchyTree';
import { TerraConaInspectorPanel } from './TerraConaInspectorPanel';
import {
  TerraConaAssetLibraryPanel,
  TerraConaBuildingCard,
  TerraConaInteriorContextBar,
  type TerraConaBuildingEditPatch,
} from '../TerraConaBuildingInspector';
import {
  AtlasThreeRuntime,
  autoAtlasThreePitchForSpan,
  bindAtlasUnifiedInput,
  defaultAtlasThreePitch,
  formatAtlasTruthfulScaleHud,
  type AtlasThreeCameraMode,
  type AtlasThreeCameraView,
  type AtlasThreeLightingMode,
  type AtlasThreeMultiMapStats,
  type AtlasThreeProjectedPin,
  type AtlasThreeStyleMode,
  type AtlasThreeWorldMapSource,
  type AtlasThreeWorldTerrainStats,
  type TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import { useAuth } from '../../../../lib/auth-context';
import { useLocale } from '../../../../lib/i18n';
import type { AtlasNativeNavSelectPayload } from './AtlasNative3dEditor';
import {
  AtlasPortalTransitionOverlay,
  type AtlasPortalTransitionState,
} from './AtlasPortalTransitionOverlay';
import {
  SpatialEditPreferencesSection,
  SpatialOperationConfirmDialog,
} from './SpatialOperationConfirmDialog';
import {
  useSpatialEditPreferences,
  type AtlasSpatialContainmentAdapter,
} from './useSpatialEditPreferences';

export type AtlasThreeToolId =
  | 'hand'
  | 'select'
  | 'move'
  | 'rotate'
  | 'scale'
  | 'height'
  | 'biome'
  | 'stamp'
  | 'token'
  | 'fog'
  | 'eraser';

function PrefabPreviewThumb({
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

const LAYER_ROWS: readonly { readonly id: UnifiedCanvasLayerId; readonly label: string }[] = [
  { id: 'terrain', label: 'Gelände & Relief' },
  { id: 'roads', label: 'Flüsse & Wege' },
  { id: 'objects', label: 'Gebäude & Objekte' },
  { id: 'interior', label: 'Innenräume' },
];

const NEXT_CHILD_KIND: Readonly<Record<string, { readonly uiKind: string; readonly label: string }>> = {
  world: { uiKind: 'kontinent', label: 'Kontinent' },
  kontinent: { uiKind: 'land', label: 'Land' },
  land: { uiKind: 'ort', label: 'Ort' },
  ort: { uiKind: 'gebaeude', label: 'Gebäude / Dungeon' },
  gebaeude: { uiKind: 'raum', label: 'Raum' },
};

function uid(): string {
  return `a3-${Math.random().toString(36).slice(2, 10)}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function defaultSpanForScale(scale: AtlasMapScale): number {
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
  readonly externalNav: AtlasWebglNavTree | null;
  readonly activePlaceId: string | null;
  readonly mapPins: readonly AtlasMapPin[];
  /** Terra Cona painted world + Meshopt capital cities. */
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
  /** Explicit physical calibration (`metersPerUnit`) for the active map/world, or null if uncalibrated. */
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
  /** Atomic unmasked atmosphere updater (avoids persisting LOD-masked display `layers`). */
  readonly onCommitAtmosphere?: (atmosphere: AtlasAtmosphereState) => void;
  /** SWS-08: batched 3D edit history hooks (atlas-edit-history parity with 2D). */
  readonly onBeginEditBatch?: () => void;
  readonly onCommitEditBatch?: () => void;
  readonly onCancelEditBatch?: () => void;
  /** SWS-05: shared World Camera state synced across 2D + 3D projections (E1/E2). */
  readonly sharedWorldCamera?: AtlasWorldCameraState | null;
  readonly onSharedWorldCameraChange?: (next: AtlasWorldCameraState) => void;
  /** SWS-04: optional Multi-Map Scene Graph payload (located world hierarchy). */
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

type DragSession =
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
    readonly origWorldX: number;
    readonly origWorldZ: number;
    readonly axisLock: 'x' | 'z';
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
    readonly targetHeight?: number;
  }
  | {
    readonly kind: 'biome';
    readonly subMode: 'mask' | 'stroke';
    readonly strokeId?: string;
    readonly planeY?: number;
  };

export function AtlasThreeWorkstation({
  doc,
  activeFloorLevel = null,
  floors = [],
  onChangeActiveFloorLevel,
  onAddFloor,
  canEdit,
  isPlayerView = false,
  worldId = 'default',
  ownerId,
  sagaPublicId = null,
  mapKey,
  mapScale,
  graphicsPresetId,
  externalNav,
  activePlaceId,
  mapPins,
  terraConaEnabled = false,
  terraConaSettlementCapital = null,
  persistedTerraConaBuildingKeys,
  persistedTerraConaSeedOffsets,
  onEnterTerraConaBuilding,
  onBackToTerraConaCity,
  onReforgePersistedTerraConaBuilding,
  terraConaInteriorTitle = null,
  terraConaInteriorPersisted = false,
  restoreTerraConaBuildingId = null,
  onRestoreTerraConaBuildingConsumed,
  metersPerUnit = null,
  navRestoreView = null,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCommitDoc,
  onCommitAtmosphere,
  onBeginEditBatch,
  onCommitEditBatch,
  onCancelEditBatch,
  sharedWorldCamera = null,
  onSharedWorldCameraChange,
  worldSceneGraph = null,
  onNavSelect,
  onNavAdd,
  onNavViewChange,
  onHierarchyBack,
  onWebglMountError,
  forcedTopDown = false,
  toolsSlot = null,
  referenceImageUrl = null,
  referenceImageSlot = null,
  topBarExtra = null,
  spatialContainment = null,
  isChildDocumentEditMode = false,
  onRequestEditMap,
  onReturnToWorld,
  restoreWorldFocus = null,
  onRestoreWorldFocusConsumed,
}: AtlasThreeWorkstationProps) {
  const { t } = useLocale();
  const { user } = useAuth();
  const resolvedOwnerId = ownerId ?? user?.id ?? null;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<AtlasThreeRuntime | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const isPlayerViewRef = useRef(isPlayerView);
  isPlayerViewRef.current = isPlayerView;
  const terraConaEnabledRef = useRef(terraConaEnabled);
  terraConaEnabledRef.current = terraConaEnabled;
  const mapScaleRef = useRef(mapScale);
  mapScaleRef.current = mapScale;
  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;
  const onEnterTerraConaBuildingRef = useRef(onEnterTerraConaBuilding);
  onEnterTerraConaBuildingRef.current = onEnterTerraConaBuilding;
  const terraConaClickDownRef = useRef<{ px: number; py: number; pointerId: number } | null>(null);
  const [hoveredTerraConaBuilding, setHoveredTerraConaBuilding] =
    useState<TerraConaBuildingPickHit | null>(null);
  const [selectedTerraConaBuilding, setSelectedTerraConaBuilding] =
    useState<TerraConaBuildingPickHit | null>(null);
  const selectedTerraConaBuildingRef = useRef(selectedTerraConaBuilding);
  selectedTerraConaBuildingRef.current = selectedTerraConaBuilding;
  const [placingAssetId, setPlacingAssetId] = useState<string | null>(null);
  const placingAssetIdRef = useRef(placingAssetId);
  placingAssetIdRef.current = placingAssetId;
  const [movingBuildingId, setMovingBuildingId] = useState<string | null>(null);
  const movingBuildingIdRef = useRef(movingBuildingId);
  movingBuildingIdRef.current = movingBuildingId;
  const hoveredBuildingIdRef = useRef<string | null>(null);
  useEffect(() => {
    hoveredBuildingIdRef.current = null;
    setHoveredTerraConaBuilding(null);
    setSelectedTerraConaBuilding(null);
    setPlacingAssetId(null);
    setMovingBuildingId(null);
    runtimeRef.current?.setTerraConaBuildingHighlight('hover', null);
    runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
  }, [terraConaEnabled, mapKey, terraConaSettlementCapital]);

  const sanitizeTerraConaHitForView = useCallback(
    (hit: TerraConaBuildingPickHit | null, allowGm: boolean): TerraConaBuildingPickHit | null => {
      if (!hit) return null;
      if (allowGm) return hit;
      if (
        hit.gmNote === undefined &&
        hit.interiorUpperFloors === undefined &&
        hit.interiorHasCellar === undefined &&
        hit.interiorHasSecretDungeon === undefined &&
        hit.interiorDungeonTheme === undefined &&
        hit.interiorSeedOffset === undefined &&
        hit.interiorSecretForPlayers === undefined
      ) {
        return hit;
      }
      return {
        ...hit,
        gmNote: undefined,
        interiorUpperFloors: undefined,
        interiorHasCellar: undefined,
        interiorHasSecretDungeon: undefined,
        interiorDungeonTheme: undefined,
        interiorSeedOffset: undefined,
        interiorSecretForPlayers: undefined,
      };
    },
    [],
  );

  // Clear edit modes and strip GM-only selection fields immediately when edit rights drop or player view activates.
  useEffect(() => {
    if (!canEdit || isPlayerView) {
      setPlacingAssetId(null);
      setMovingBuildingId(null);
      setTool((prev) => (prev === 'hand' || prev === 'select' ? prev : 'hand'));
      setSelectedTerraConaBuilding((prev) => sanitizeTerraConaHitForView(prev, false));
    }
  }, [canEdit, isPlayerView, sanitizeTerraConaHitForView]);

  // Keep selectedTerraConaBuilding synced with doc.terraConaEdits across Undo/Redo, deletes & reloads.
  useEffect(() => {
    const sel = selectedTerraConaBuildingRef.current;
    if (!sel) return;
    const allowGm = canEdit && !isPlayerView;
    const edits = doc.terraConaEdits;
    if (sel.isCustom) {
      const b = edits?.customBuildings.find((item) => item.id === sel.buildingId);
      if (!b) {
        setSelectedTerraConaBuilding(null);
        setMovingBuildingId(null);
        runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
        return;
      }
      if (
        b.assetId !== sel.assetId ||
        b.x !== sel.worldX ||
        b.z !== sel.worldZ ||
        b.rotationRad !== sel.rotationRad ||
        b.scale !== sel.scale ||
        b.customName !== sel.customName ||
        (allowGm && b.gmNote !== sel.gmNote) ||
        (allowGm &&
          (b.interiorUpperFloors !== sel.interiorUpperFloors ||
            b.interiorHasCellar !== sel.interiorHasCellar ||
            b.interiorHasSecretDungeon !== sel.interiorHasSecretDungeon ||
            b.interiorDungeonTheme !== sel.interiorDungeonTheme ||
            b.interiorSeedOffset !== sel.interiorSeedOffset ||
            b.interiorSecretForPlayers !== sel.interiorSecretForPlayers))
      ) {
        setSelectedTerraConaBuilding(
          sanitizeTerraConaHitForView(
            {
              ...sel,
              assetId: b.assetId,
              worldX: b.x,
              worldZ: b.z,
              rotationRad: b.rotationRad,
              scale: b.scale,
              customName: b.customName,
              gmNote: allowGm ? b.gmNote : undefined,
              interiorUpperFloors: allowGm ? b.interiorUpperFloors : undefined,
              interiorHasCellar: allowGm ? b.interiorHasCellar : undefined,
              interiorHasSecretDungeon: allowGm ? b.interiorHasSecretDungeon : undefined,
              interiorDungeonTheme: allowGm ? b.interiorDungeonTheme : undefined,
              interiorSeedOffset: allowGm ? b.interiorSeedOffset : undefined,
              interiorSecretForPlayers: allowGm ? b.interiorSecretForPlayers : undefined,
            },
            allowGm,
          ),
        );
      }
      return;
    }
    const ov =
      edits && Object.hasOwn(edits.overrides, sel.buildingId)
        ? edits.overrides[sel.buildingId]
        : undefined;
    if (ov?.deleted === true) {
      setSelectedTerraConaBuilding(null);
      setMovingBuildingId(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
      return;
    }
    // Read override fields directly from doc.terraConaEdits so Undo/Redo & metadata edits never wait on async 80ms sync.
    const liveHit = runtimeRef.current?.getTerraConaBuildingHitById(sel.buildingId) ?? null;
    const baseHit = liveHit ?? sel;
    const nextAssetId = ov?.assetId ?? baseHit.assetId;
    const nextWorldX = ov?.x ?? baseHit.worldX;
    const nextWorldZ = ov?.z ?? baseHit.worldZ;
    const nextRotationRad = ov?.rotationRad ?? baseHit.rotationRad;
    const nextScale = ov?.scale ?? baseHit.scale;
    const nextCustomName = ov?.customName;
    const nextHasOverride = Boolean(ov);
    const nextGmNote = allowGm ? ov?.gmNote : undefined;
    const nextUpper = allowGm ? ov?.interiorUpperFloors : undefined;
    const nextCellar = allowGm ? ov?.interiorHasCellar : undefined;
    const nextSecretDungeon = allowGm ? ov?.interiorHasSecretDungeon : undefined;
    const nextTheme = allowGm ? ov?.interiorDungeonTheme : undefined;
    const nextSeedOffset = allowGm ? ov?.interiorSeedOffset : undefined;
    const nextSecretForPlayers = allowGm ? ov?.interiorSecretForPlayers : undefined;
    if (
      nextAssetId !== sel.assetId ||
      nextWorldX !== sel.worldX ||
      nextWorldZ !== sel.worldZ ||
      nextRotationRad !== sel.rotationRad ||
      nextScale !== sel.scale ||
      nextCustomName !== sel.customName ||
      nextHasOverride !== sel.hasOverride ||
      (allowGm && nextGmNote !== sel.gmNote) ||
      (allowGm &&
        (nextUpper !== sel.interiorUpperFloors ||
          nextCellar !== sel.interiorHasCellar ||
          nextSecretDungeon !== sel.interiorHasSecretDungeon ||
          nextTheme !== sel.interiorDungeonTheme ||
          nextSeedOffset !== sel.interiorSeedOffset ||
          nextSecretForPlayers !== sel.interiorSecretForPlayers))
    ) {
      setSelectedTerraConaBuilding(
        sanitizeTerraConaHitForView(
          {
            ...baseHit,
            assetId: nextAssetId,
            worldX: nextWorldX,
            worldZ: nextWorldZ,
            rotationRad: nextRotationRad,
            scale: nextScale,
            customName: nextCustomName,
            hasOverride: nextHasOverride,
            gmNote: nextGmNote,
            interiorUpperFloors: nextUpper,
            interiorHasCellar: nextCellar,
            interiorHasSecretDungeon: nextSecretDungeon,
            interiorDungeonTheme: nextTheme,
            interiorSeedOffset: nextSeedOffset,
            interiorSecretForPlayers: nextSecretForPlayers,
          },
          allowGm,
        ),
      );
    }
  }, [canEdit, doc.terraConaEdits, isPlayerView, sanitizeTerraConaHitForView]);

  const applyTerraConaEdits = useCallback(
    (nextEdits: TerraConaBuildingEditsState, recordHistory = true) => {
      if (!canEditRef.current || isPlayerViewRef.current) return false;
      const current = docRef.current;
      const prevFp = fingerprintTerraConaBuildingEdits(current.terraConaEdits);
      const nextFp = fingerprintTerraConaBuildingEdits(nextEdits);
      if (prevFp === nextFp) return false;
      const nextDoc = isTerraConaBuildingEditsEmpty(nextEdits)
        ? (() => {
            const { terraConaEdits: _dropped, ...rest } = current;
            void _dropped;
            return rest;
          })()
        : { ...current, terraConaEdits: nextEdits };
      docRef.current = nextDoc;
      onCommitDocRef.current(nextDoc, recordHistory);
      return true;
    },
    [],
  );

  const handleUpdateTerraConaBuilding = useCallback(
    (
      hit: TerraConaBuildingPickHit,
      patch: TerraConaBuildingEditPatch,
      recordHistory = true,
    ) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const currentEdits = docRef.current.terraConaEdits;
      const nextEdits = hit.isCustom
        ? updateTerraConaCustomBuilding(currentEdits, hit.buildingId, patch)
        : upsertTerraConaBuildingOverride(currentEdits, hit.buildingId, patch);
      if (!applyTerraConaEdits(nextEdits, recordHistory)) return;
      if (hit.isCustom) {
        const updated = nextEdits.customBuildings.find((b) => b.id === hit.buildingId);
        if (updated) {
          setSelectedTerraConaBuilding((prev) =>
            prev && prev.buildingId === hit.buildingId
              ? {
                  ...prev,
                  assetId: updated.assetId,
                  worldX: updated.x,
                  worldZ: updated.z,
                  rotationRad: updated.rotationRad,
                  scale: updated.scale,
                  customName: updated.customName,
                  gmNote: updated.gmNote,
                  interiorUpperFloors: updated.interiorUpperFloors,
                  interiorHasCellar: updated.interiorHasCellar,
                  interiorHasSecretDungeon: updated.interiorHasSecretDungeon,
                  interiorDungeonTheme: updated.interiorDungeonTheme,
                  interiorSeedOffset: updated.interiorSeedOffset,
                  interiorSecretForPlayers: updated.interiorSecretForPlayers,
                }
              : prev,
          );
        }
      } else {
        const ov = Object.hasOwn(nextEdits.overrides, hit.buildingId)
          ? nextEdits.overrides[hit.buildingId]
          : undefined;
        setSelectedTerraConaBuilding((prev) =>
          prev && prev.buildingId === hit.buildingId
            ? {
                ...prev,
                assetId: ov?.assetId ?? prev.assetId,
                worldX: ov?.x ?? prev.worldX,
                worldZ: ov?.z ?? prev.worldZ,
                rotationRad: ov?.rotationRad ?? prev.rotationRad,
                scale: ov?.scale ?? prev.scale,
                customName: ov?.customName,
                gmNote: ov?.gmNote,
                interiorUpperFloors: ov?.interiorUpperFloors,
                interiorHasCellar: ov?.interiorHasCellar,
                interiorHasSecretDungeon: ov?.interiorHasSecretDungeon,
                interiorDungeonTheme: ov?.interiorDungeonTheme,
                interiorSeedOffset: ov?.interiorSeedOffset,
                interiorSecretForPlayers: ov?.interiorSecretForPlayers,
                hasOverride: Boolean(ov),
              }
            : prev,
        );
      }
    },
    [applyTerraConaEdits],
  );

  const handleDeleteTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const nextEdits = markTerraConaBuildingDeleted(docRef.current.terraConaEdits, hit.buildingId);
      applyTerraConaEdits(nextEdits);
      setMovingBuildingId(null);
      setSelectedTerraConaBuilding(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
    },
    [applyTerraConaEdits],
  );

  const handleRestoreTerraConaBuilding = useCallback(
    (hit: TerraConaBuildingPickHit) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const nextEdits = restoreTerraConaBuilding(docRef.current.terraConaEdits, hit.buildingId);
      applyTerraConaEdits(nextEdits);
      setSelectedTerraConaBuilding(null);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
    },
    [applyTerraConaEdits],
  );

  const handlePlaceCustomTerraConaBuilding = useCallback(
    (assetId: string, worldX: number, worldZ: number) => {
      if (!canEditRef.current || isPlayerViewRef.current) return;
      const def = TERRA_CONA_ASSET_BY_ID.get(assetId);
      if (!def) return;
      let nearest = TERRA_CONA_REALMS[0]!;
      let bestDistSq = Infinity;
      for (const r of TERRA_CONA_REALMS) {
        const dx = r.capitalX - worldX;
        const dz = r.capitalY - worldZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = r;
        }
      }
      const { state, building } = addTerraConaCustomBuilding(docRef.current.terraConaEdits, {
        assetId,
        x: worldX,
        z: worldZ,
        rotationRad: 0,
        scale: 1,
        capital: terraConaSettlementCapital ?? nearest.capital,
        realm: nearest.name,
        landmark: def.role === 'landmark',
      });
      if (!building) return;
      if (!applyTerraConaEdits(state)) return;
      setPlacingAssetId(null);
      const nextHit: TerraConaBuildingPickHit = {
        capital: building.capital,
        realm: building.realm,
        buildingId: building.id,
        assetId: building.assetId,
        landmark: building.landmark,
        kind: 'custom_building',
        rotationRad: building.rotationRad,
        scale: building.scale,
        isCustom: true,
        hasOverride: false,
        worldX: building.x,
        worldY: 0,
        worldZ: building.z,
        radiusWu: building.landmark ? 2.4 : 1.8,
      };
      userSelectionSeqRef.current += 1;
      setSelectedId(null);
      setSelectedTerraConaBuilding(nextHit);
      runtimeRef.current?.setTerraConaBuildingHighlight('selected', nextHit);
      openToolsForBuildingInspectorRef.current();
    },
    [applyTerraConaEdits, terraConaSettlementCapital],
  );
  const handlePlaceCustomTerraConaBuildingRef = useRef(handlePlaceCustomTerraConaBuilding);
  handlePlaceCustomTerraConaBuildingRef.current = handlePlaceCustomTerraConaBuilding;
  const handleUpdateTerraConaBuildingRef = useRef(handleUpdateTerraConaBuilding);
  handleUpdateTerraConaBuildingRef.current = handleUpdateTerraConaBuilding;
  const worldIdRef = useRef(worldId);
  worldIdRef.current = worldId;
  const ownerIdRef = useRef<string | null>(resolvedOwnerId);
  ownerIdRef.current = resolvedOwnerId;
  const sagaPublicIdRef = useRef(sagaPublicId);
  sagaPublicIdRef.current = sagaPublicId;
  const graphicsPresetIdRef = useRef(graphicsPresetId);
  graphicsPresetIdRef.current = graphicsPresetId;
  const onCommitDocRef = useRef(onCommitDoc);
  onCommitDocRef.current = onCommitDoc;
  const onBeginEditBatchRef = useRef(onBeginEditBatch);
  onBeginEditBatchRef.current = onBeginEditBatch;
  const onCommitEditBatchRef = useRef(onCommitEditBatch);
  onCommitEditBatchRef.current = onCommitEditBatch;
  const onCancelEditBatchRef = useRef(onCancelEditBatch);
  onCancelEditBatchRef.current = onCancelEditBatch;
  const onSharedWorldCameraChangeRef = useRef(onSharedWorldCameraChange);
  onSharedWorldCameraChangeRef.current = onSharedWorldCameraChange;
  const onNavViewChangeRef = useRef(onNavViewChange);
  onNavViewChangeRef.current = onNavViewChange;
  const onWebglMountErrorRef = useRef(onWebglMountError);
  onWebglMountErrorRef.current = onWebglMountError;
  const transitionCooldownRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const transitionSeqRef = useRef(0);
  const pendingArrivalDirRef = useRef<'in' | 'out' | null>(null);
  const prevTopDownRef = useRef(forcedTopDown);

  // Map-First: both Ebenen & Werkzeuge start collapsed as floating frosted-glass chips!
  const [stageSize, setStageSize] = useState<{ readonly w: number; readonly h: number }>({
    w: 0,
    h: 0,
  });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = (): void => {
      const nextW = Math.round(el.clientWidth);
      const nextH = Math.round(el.clientHeight);
      setStageSize((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sync);
      return () => window.removeEventListener('resize', sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [layersOpen, setLayersOpen] = useState(false);
  const layersOpenRef = useRef(layersOpen);
  layersOpenRef.current = layersOpen;
  const layersScrollRef = useRef<HTMLDivElement | null>(null);
  const prevLayersOpenRef = useRef(false);
  const lastAutoScrolledPlaceRef = useRef<string | null>(null);
  const [zoomActiveMapId, setZoomActiveMapId] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsScrollRef = useRef<HTMLDivElement | null>(null);
  const userSelectionSeqRef = useRef(0);
  const openToolsForBuildingInspector = useCallback(() => {
    setToolsOpen(true);
    if (stageSize.w > 0 && stageSize.w < 896) {
      setLayersOpen(false);
    }
    window.requestAnimationFrame(() => {
      toolsScrollRef.current?.scrollTo({ top: 0 });
    });
  }, [stageSize.w]);
  const openToolsForBuildingInspectorRef = useRef(openToolsForBuildingInspector);
  openToolsForBuildingInspectorRef.current = openToolsForBuildingInspector;
  const onRestoreTerraConaBuildingConsumedRef = useRef(onRestoreTerraConaBuildingConsumed);
  onRestoreTerraConaBuildingConsumedRef.current = onRestoreTerraConaBuildingConsumed;

  // Cancel any open edit batch if the workstation unmounts mid-drag.
  useEffect(() => {
    return () => {
      const drag = dragRef.current;
      if (
        drag &&
        (drag.kind === 'move-terra-cona-building' ||
          drag.kind === 'move-object' ||
          drag.kind === 'move-token' ||
          drag.kind === 'rotate-object' ||
          drag.kind === 'scale-object' ||
          drag.kind === 'height' ||
          drag.kind === 'biome')
      ) {
        dragRef.current = null;
        onCancelEditBatchRef.current?.();
      }
    };
  }, []);

  // Restore previously selected Terra Cona building after returning from its interior/dungeon.
  useEffect(() => {
    if (!restoreTerraConaBuildingId) return;
    if (!terraConaEnabled) {
      onRestoreTerraConaBuildingConsumedRef.current?.();
      return;
    }
    const startSeq = userSelectionSeqRef.current;
    let cancelled = false;
    let timerId: number | null = null;
    let attempts = 0;
    const tryRestore = () => {
      if (cancelled || userSelectionSeqRef.current !== startSeq) return;
      const rt = runtimeRef.current;
      const rawHit = rt?.getTerraConaBuildingHitById(restoreTerraConaBuildingId) ?? null;
      if (rawHit) {
        const hit = sanitizeTerraConaHitForView(rawHit, canEditRef.current && !isPlayerViewRef.current);
        setSelectedId(null);
        setSelectedTerraConaBuilding(hit);
        rt?.setTerraConaBuildingHighlight('selected', hit);
        openToolsForBuildingInspectorRef.current();
        onRestoreTerraConaBuildingConsumedRef.current?.();
        return;
      }
      attempts += 1;
      if (attempts < 40) {
        timerId = window.setTimeout(tryRestore, 100);
      } else {
        onRestoreTerraConaBuildingConsumedRef.current?.();
      }
    };
    tryRestore();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [restoreTerraConaBuildingId, terraConaEnabled, sanitizeTerraConaHitForView]);
  const toggleLayersDrawer = useCallback(() => {
    setLayersOpen((prev) => {
      const next = !prev;
      if (next && stageSize.w > 0 && stageSize.w < 896) {
        setToolsOpen(false);
      }
      return next;
    });
  }, [stageSize.w]);
  const toggleToolsDrawer = useCallback(() => {
    setToolsOpen((prev) => {
      const next = !prev;
      if (next && stageSize.w > 0 && stageSize.w < 896) {
        setLayersOpen(false);
      }
      return next;
    });
  }, [stageSize.w]);
  const [navSearch, setNavSearch] = useState('');
  const [tool, setTool] = useState<AtlasThreeToolId>('hand');
  const [cameraMode, setCameraMode] = useState<AtlasThreeCameraMode>('diorama-oblique');
  const [lightingMode, setLightingMode] = useState<AtlasThreeLightingMode>(
    doc.atmosphere?.timeOfDay ?? 'day',
  );
  useEffect(() => {
    setLightingMode(doc.atmosphere?.timeOfDay ?? 'day');
  }, [doc.atmosphere?.timeOfDay, mapKey]);
  const effectiveAtmosphere = useMemo<AtlasAtmosphereState>(
    () =>
      normalizeAtlasAtmosphere({
        ...(doc.atmosphere ?? defaultAtlasAtmosphereState()),
        timeOfDay: doc.atmosphere?.timeOfDay ?? lightingMode,
      }),
    [doc.atmosphere, lightingMode],
  );
  const latestAtmosphereRef = useRef<AtlasAtmosphereState>(effectiveAtmosphere);
  latestAtmosphereRef.current = effectiveAtmosphere;
  const atmosphereBudget = useMemo(
    () => ATLAS_ATMOSPHERE_BUDGETS[resolveAtlasAtmosphereBudgetTier(graphicsPresetId)],
    [graphicsPresetId],
  );
  const updateAtmosphere = useCallback(
    (patch: Partial<Omit<AtlasAtmosphereState, 'authority'>>) => {
      if (!canEdit || isPlayerView) return;
      const next = normalizeAtlasAtmosphere({
        ...latestAtmosphereRef.current,
        ...patch,
      });
      latestAtmosphereRef.current = next;
      setLightingMode(next.timeOfDay);
      if (onCommitAtmosphere) {
        onCommitAtmosphere(next);
      } else {
        onCommitDoc({ ...doc, atmosphere: next }, true);
      }
    },
    [canEdit, isPlayerView, doc, onCommitAtmosphere, onCommitDoc],
  );
  const [styleMode, setStyleMode] = useState<AtlasThreeStyleMode>('pbr');
  const [showGrid, setShowGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(false);
  const snapEnabledRef = useRef(snapEnabled);
  snapEnabledRef.current = snapEnabled;
  const [hideRoofs, setHideRoofs] = useState(false);
  const [sculptMode, setSculptMode] = useState<AtlasTerrainSculptMode>('raise');
  const [sculptRadius, setSculptRadius] = useState(64);
  const [sculptStrength, setSculptStrength] = useState(3.2);
  const [flattenPlateauRatio, setFlattenPlateauRatio] = useState(0.5);
  const [biomeMode, setBiomeMode] = useState<'mask' | 'stroke'>('mask');
  const [biomeMaskId, setBiomeMaskId] = useState<AtlasTerrainBiomeId>('wald');
  const [biomeMaskRadius, setBiomeMaskRadius] = useState(60);
  const [biomeMaskStrength, setBiomeMaskStrength] = useState(0.85);
  const [biomeId, setBiomeId] = useState<AtlasBiomeBrushId>('gras');
  const [biomeWidth, setBiomeWidth] = useState(26);
  const [conformRoadOnPaint, setConformRoadOnPaint] = useState(true);
  const [prefabSearch, setPrefabSearch] = useState('');
  const [prefabCategory, setPrefabCategory] = useState<AtlasPrefabCategory | 'all'>('all');
  const [selectedPrefabId, setSelectedPrefabId] = useState<string>('house-fachwerk');
  const [prefabVariantId, setPrefabVariantId] = useState<string>('rot-giebel');
  const [prefabSeed, setPrefabSeed] = useState<number>(4101);
  const [prefabAngleDeg, setPrefabAngleDeg] = useState<number>(0);
  const [stampSize, setStampSize] = useState(0.72);
  const [tokenLabel, setTokenLabel] = useState('Held');
  const [tokenKind, setTokenKind] = useState<AtlasTokenKind>('pc');
  const [tokenRadius, setTokenRadius] = useState<number>(ATLAS_TOKEN_DEFAULT_RADIUS);
  const [tokenRefId, setTokenRefId] = useState('');
  const [tokenSecret, setTokenSecret] = useState(false);
  const [fogRevealRadius, setFogRevealRadius] = useState(85);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tokenLabelDraft, setTokenLabelDraft] = useState<string>('');
  const [featureQuery, setFeatureQuery] = useState('');
  const [projectedPins, setProjectedPins] = useState<readonly AtlasThreeProjectedPin[]>([]);
  const [hudCoords, setHudCoords] = useState('X 500.0 · Z 500.0');
  const [hudSpan, setHudSpan] = useState(() => defaultSpanForScale(mapScale));
  const [hudPitchRad, setHudPitchRad] = useState(() =>
    autoAtlasThreePitchForSpan('diorama-oblique', defaultSpanForScale(mapScale)),
  );
  const [hudYawDeg, setHudYawDeg] = useState(24);
  const [terraConaMapStyle, setTerraConaMapStyleState] = useState<TerraConaMapStyle>('satellite');
  const terraConaMapStyleRef = useRef<TerraConaMapStyle>('satellite');
  terraConaMapStyleRef.current = terraConaMapStyle;
  const setTerraConaMapStyle = useCallback((style: TerraConaMapStyle) => {
    terraConaMapStyleRef.current = style;
    setTerraConaMapStyleState(style);
    runtimeRef.current?.setTerraConaMapStyle(style);
  }, []);
  const canonicalTerraConaLabels = useMemo(() => listTerraConaCanonicalMapLabels(), []);
  const [ready, setReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [portalTransition, setPortalTransition] = useState<AtlasPortalTransitionState | null>(null);
  const portalTransitionRef = useRef(portalTransition);
  portalTransitionRef.current = portalTransition;
  const canUndoRef = useRef(canUndo);
  canUndoRef.current = canUndo;
  const canRedoRef = useRef(canRedo);
  canRedoRef.current = canRedo;
  const activeFloorLevelRef = useRef(activeFloorLevel);
  activeFloorLevelRef.current = activeFloorLevel;
  const floorsRef = useRef(floors);
  floorsRef.current = floors;

  // SCM-04: Persistent spatial edit confirmation preferences (`spatialEdit.confirmGrow/Cascade`)
  const {
    prefs: spatialPrefs,
    setConfirmGrow,
    setConfirmCascade,
    dismissPromptFor,
  } = useSpatialEditPreferences();
  const spatialPrefsRef = useRef<SpatialEditPreferences>(spatialPrefs);
  spatialPrefsRef.current = spatialPrefs;
  const spatialContainmentRef = useRef<AtlasSpatialContainmentAdapter | null>(spatialContainment);
  spatialContainmentRef.current = spatialContainment;
  const [pendingSpatialPlan, setPendingSpatialPlan] = useState<WorldOperationPlan | null>(null);
  const pendingSpatialPlanRef = useRef<WorldOperationPlan | null>(pendingSpatialPlan);
  pendingSpatialPlanRef.current = pendingSpatialPlan;
  const [spatialErrorDe, setSpatialErrorDe] = useState<string | null>(null);
  const spatialErrorDeRef = useRef<string | null>(spatialErrorDe);
  spatialErrorDeRef.current = spatialErrorDe;
  const [dragBoundaryBreach, setDragBoundaryBreach] = useState<{
    readonly entityLabelDe: string;
    readonly carrierLabelDe: string;
  } | null>(null);
  const worldSceneGraphActiveRef = useRef<boolean>(false);
  worldSceneGraphActiveRef.current = Boolean(worldSceneGraph && worldSceneGraph.maps.length > 0);
  const isChildDocumentEditModeRef = useRef<boolean>(isChildDocumentEditMode);
  isChildDocumentEditModeRef.current = isChildDocumentEditMode;
  const focusSeqRef = useRef<number>(0);
  const focusFlightRafRef = useRef<number | null>(null);
  const [focusIntent, setFocusIntent] = useState<AtlasWorldFocusIntent | null>(null);
  const focusIntentRef = useRef<AtlasWorldFocusIntent | null>(focusIntent);
  focusIntentRef.current = focusIntent;
  const [unlocatedFocusNotice, setUnlocatedFocusNotice] = useState<{
    readonly mapId: string;
    readonly placeId: string | null;
    readonly labelDe: string;
    readonly reasonDe: string;
  } | null>(null);
  const unlocatedFocusNoticeRef = useRef(unlocatedFocusNotice);
  unlocatedFocusNoticeRef.current = unlocatedFocusNotice;
  const restoreWorldFocusRef = useRef(restoreWorldFocus);
  restoreWorldFocusRef.current = restoreWorldFocus;
  const onRestoreWorldFocusConsumedRef = useRef(onRestoreWorldFocusConsumed);
  onRestoreWorldFocusConsumedRef.current = onRestoreWorldFocusConsumed;

  const findSpatialEntityForFeature = useCallback((featureId: string) => {
    const adapter = spatialContainmentRef.current;
    if (!adapter) return null;
    const entities = Object.values(adapter.world.entities);
    const activeMap = zoomLayerStateRef.current.activeMapId;
    return (
      entities.find((e) => e.status === 'active' && e.featureId === featureId && e.mapId === activeMap) ??
      entities.find((e) => e.status === 'active' && e.featureId === featureId) ??
      null
    );
  }, []);

  const updateDragBreachIndicator = useCallback(
    (entityId: string | null | undefined, nextBounds: SpatialBounds2D | null) => {
      if (!entityId || !nextBounds) {
        setDragBoundaryBreach(null);
        return;
      }
      const adapter = spatialContainmentRef.current;
      if (!adapter) {
        setDragBoundaryBreach(null);
        return;
      }
      const check = checkContainment(adapter.world, entityId, nextBounds);
      if (check.fits) {
        setDragBoundaryBreach(null);
        return;
      }
      const ent = adapter.world.entities[entityId];
      const carrier = check.carrierId ? adapter.world.entities[check.carrierId] : null;
      setDragBoundaryBreach({
        entityLabelDe: ent?.labelDe ?? entityId,
        carrierLabelDe: carrier?.labelDe ?? 'Grenze',
      });
    },
    [],
  );

  const dispatchSpatialIntent = useCallback((intent: SpatialEditIntent) => {
    const adapter = spatialContainmentRef.current;
    if (!adapter) {
      return {
        ok: false,
        prompted: false,
        reasonDe: 'Kein aktives Spatial-Containment-Weltmodell geladen.',
      };
    }
    const planRes = adapter.planIntent(intent);
    if ('reasonDe' in planRes) {
      setSpatialErrorDe(planRes.reasonDe);
      return { ok: false, prompted: false, reasonDe: planRes.reasonDe };
    }
    setSpatialErrorDe(null);
    if (shouldPromptSpatialOperation(planRes.plan, spatialPrefsRef.current)) {
      setPendingSpatialPlan(planRes.plan);
      return { ok: true, prompted: true, plan: planRes.plan };
    }
    void adapter.commitPlan(planRes.plan).then((res) => {
      if ('reasonDe' in res) setSpatialErrorDe(res.reasonDe);
    });
    return { ok: true, prompted: false, plan: planRes.plan };
  }, []);
  const dispatchSpatialIntentRef = useRef(dispatchSpatialIntent);
  dispatchSpatialIntentRef.current = dispatchSpatialIntent;

  const look: 'outdoor' | 'indoor' = mapScale === 'interior' ? 'indoor' : 'outdoor';
  const activeTool: AtlasThreeToolId = canEdit && !isPlayerView ? tool : 'hand';
  const activeToolRef = useRef<AtlasThreeToolId>(activeTool);
  activeToolRef.current = activeTool;
  const mapIdByPlaceId = useMemo(
    () => new Map((externalNav?.nodes ?? []).map((n) => [n.id, n.primaryMapId] as const)),
    [externalNav],
  );
  const navNodeById = useMemo(
    () => new Map((externalNav?.nodes ?? []).map((n) => [n.id, n] as const)),
    [externalNav],
  );
  // SCM-05 / SCM-07: camera-/LOD-driven layer indicator derived purely from AtlasWorldScenePlan.
  // In explicit single-document edit mode (`isChildDocumentEditMode`), lock strictly to the
  // edited map document's true owner (`activeDocMapId`) so child landmarks sharing the same map
  // (e.g. Whisper Road / Marktplatz) can NEVER hijack the `Ebenen` badge.
  const activeDocMapId = useMemo(() => mapKey.split(':')[0] || null, [mapKey]);
  const zoomLayerState: AtlasZoomLayerState = useMemo(
    () =>
      deriveZoomLayerHierarchyState({
        activeEditorMapId: isChildDocumentEditMode ? activeDocMapId : zoomActiveMapId,
        worldRootMapId: externalNav?.worldPrimaryMapId ?? null,
        worldLabelDe: externalNav?.worldLabel ?? 'Welt',
        nodes: (externalNav?.nodes ?? []).map((n) => ({
          id: n.id,
          label: n.label,
          sub: n.sub,
          parentId: n.parentId,
          primaryMapId: n.primaryMapId,
        })),
        fallbackPlaceId: activePlaceId,
      }),
    [activeDocMapId, activePlaceId, externalNav, isChildDocumentEditMode, zoomActiveMapId],
  );
  const zoomLayerStateRef = useRef<AtlasZoomLayerState>(zoomLayerState);
  zoomLayerStateRef.current = zoomLayerState;

  /** Honest empty/generating gate: settlement map with no stamps (world-HF stand-in). */
  const emptySettlementNotice = useMemo(() => {
    if (terraConaEnabled) return null;
    if (!worldSceneGraph || worldSceneGraph.sources.length === 0) return null;
    if (hudSpan > 160) return null;
    const targetMapId =
      focusIntent?.targetMapId ?? zoomLayerState.activeMapId ?? zoomActiveMapId ?? null;
    if (!targetMapId) return null;
    const src = worldSceneGraph.sources.find((s) => s.mapId === targetMapId);
    if (!src || src.mapScale !== 'settlement' || src.look !== 'outdoor') return null;
    const hausCount = src.doc.objects.filter((o) => o.type === 'haus' || o.type === 'turm').length;
    const worldSizedHf = Boolean(
      src.doc.heightfield && !src.doc.heightfield.biomeOnly && src.doc.heightfield.cols >= 64,
    );
    const sourceTag = (src.doc as { _auenweltSource?: string })._auenweltSource;
    const isStub =
      hausCount === 0 ||
      worldSizedHf ||
      (typeof sourceTag === 'string' && sourceTag.includes('terra-cona-world'));
    if (!isStub) return null;
    const labelDe = focusIntent?.labelDe ?? zoomLayerState.activeLabelDe ?? 'Ort';
    return {
      mapId: targetMapId,
      labelDe,
      reasonDe: `„${labelDe}“ hat noch keine Siedlungsgenerierung. Die grüne Fläche ist kein Stadtplan — derzeit erzeugt UA-SETTLE-GEN nur Dornell (Straßen/Parzellen/Gebäude inkl. Herberge).`,
    };
  }, [
    focusIntent?.labelDe,
    focusIntent?.targetMapId,
    hudSpan,
    terraConaEnabled,
    worldSceneGraph,
    zoomActiveMapId,
    zoomLayerState.activeLabelDe,
    zoomLayerState.activeMapId,
  ]);

  const zoomAncestorPlaceSet = useMemo(
    () => new Set(zoomLayerState.activeBreadcrumbPlaceIds),
    [zoomLayerState.activeBreadcrumbPlaceIds],
  );
  const layersChipLabel =
    onBackToTerraConaCity && terraConaInteriorTitle
      ? terraConaInteriorTitle
      : zoomLayerState.activeLabelDe;
  const scaleHud = useMemo(() => {
    const c = canvasRef.current;
    const aspect = c && c.clientHeight > 0 ? c.clientWidth / c.clientHeight : 16 / 10;
    const isWorld =
      mapScale === 'world' && Boolean(worldSceneGraph && worldSceneGraph.maps.length > 0);
    const rawMetersPerUnit = isWorld
      ? resolveWorldCalibrationMetersPerUnit({
          maps: worldSceneGraph!.maps,
          rootMetersPerUnit: metersPerUnit ?? null,
          activeMapId: zoomLayerState.activeMapId,
        })
      : (metersPerUnit ?? null);
    const effectiveMetersPerUnit =
      mapScale === 'interior' && rawMetersPerUnit === null ? 0.05 : rawMetersPerUnit;
    return formatAtlasTruthfulScaleHud(hudSpan, {
      isWorldSceneGraph: isWorld,
      metersPerUnit: effectiveMetersPerUnit,
      mode: cameraMode,
      pitchRad: hudPitchRad,
      aspect,
    });
  }, [cameraMode, hudPitchRad, hudSpan, mapScale, metersPerUnit, worldSceneGraph, zoomLayerState.activeMapId]);

  // C: Keep the scrollable `Ebenen` drawer aligned with the active place ONLY when
  // the drawer opens or `zoomLayerState.activePlaceId` actually changes (never per frame,
  // never scrolls the outer page, never steals keyboard focus, never alters `navSearch`).
  useEffect(() => {
    const justOpened = layersOpen && !prevLayersOpenRef.current;
    prevLayersOpenRef.current = layersOpen;
    if (!layersOpen) return;

    const targetPlaceId = zoomLayerState.activePlaceId;
    if (!targetPlaceId) return;
    if (!justOpened && lastAutoScrolledPlaceRef.current === targetPlaceId) return;

    const container = layersScrollRef.current;
    if (!container) return;

    const findActiveNode = (): HTMLElement | null => {
      const nodes = container.querySelectorAll<HTMLElement>('[data-atlas-nav-node]');
      for (const node of nodes) {
        if (node.getAttribute('data-atlas-nav-node') === targetPlaceId) {
          return node;
        }
      }
      return null;
    };

    const el = findActiveNode();
    if (!el) return;
    lastAutoScrolledPlaceRef.current = targetPlaceId;

    // Container-only `block: 'nearest'` scroll so the outer document NEVER scrolls!
    if (typeof container.getBoundingClientRect === 'function' && typeof el.getBoundingClientRect === 'function') {
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const pad = 8;
      if (cRect.height > 0 && eRect.height > 0) {
        if (eRect.top < cRect.top + pad) {
          container.scrollTop += eRect.top - (cRect.top + pad);
        } else if (eRect.bottom > cRect.bottom - pad) {
          container.scrollTop += eRect.bottom - (cRect.bottom - pad);
        }
        return;
      }
    }
    // Defensive fallback (e.g. jsdom without layout geometry)
    if (typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        /* ignore unsupported scroll options */
      }
    }
  }, [layersOpen, zoomLayerState.activePlaceId]);
  const hasParentMap = Boolean(activePlaceId && activePlaceId !== externalNav?.worldId);

  useEffect(() => {
    if (activeFloorLevel === null) return;
    setSelectedId((prev) => {
      if (!prev) return prev;
      const obj = docRef.current.objects.find((o) => o.id === prev);
      if (!obj) return null;
      const fl =
        typeof obj.floorLevel === 'number' && Number.isFinite(obj.floorLevel)
          ? Math.round(obj.floorLevel)
          : 0;
      const visible = activeFloorLevel >= 0 ? fl >= 0 && fl <= activeFloorLevel : fl === activeFloorLevel;
      return visible ? prev : null;
    });
  }, [activeFloorLevel]);

  useEffect(
    () => () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (focusFlightRafRef.current !== null) {
        window.cancelAnimationFrame(focusFlightRafRef.current);
      }
    },
    [],
  );

  /** Open an explicit single-map document editor while saving the live world camera for clean return. */
  const openMapForEditing = useCallback(
    (mapId: string, placeId: string | null) => {
      const rt = runtimeRef.current;
      const worldCamera =
        !isChildDocumentEditModeRef.current && rt ? rt.getWorldCameraState() : null;
      const focusedMapId =
        focusIntentRef.current?.targetMapId ?? zoomLayerStateRef.current.activeMapId ?? mapId;
      setUnlocatedFocusNotice(null);
      if (onRequestEditMap) {
        onRequestEditMap({ mapId, placeId, worldCamera, focusedMapId });
        return;
      }
      onNavSelect?.({ placeId, mapId, worldRoot: false });
    },
    [onNavSelect, onRequestEditMap],
  );

  /**
   * Focus a hierarchy node inside the SAME continuous shared World Scene Graph:
   * - Computes real World-Space position & framing span strictly from ParentSpatialAnchors.
   * - Keeps canvas, Three.js runtime, shared world terrain, and focus chain intact (zero remount).
   * - Rejects unlocated maps honestly with a German notice + explicit "Karte bearbeiten" option.
   */
  const focusNodeInWorld = useCallback(
    (payload: {
      readonly mapId: string | null;
      readonly placeId: string | null;
      readonly labelDe: string;
      readonly worldRoot: boolean;
      readonly kind?: string | null;
      readonly sub?: string | null;
    }) => {
      const rt = runtimeRef.current;

      // In explicit single-document edit mode: clicking World Root returns cleanly to World!
      if (isChildDocumentEditModeRef.current || !worldSceneGraph || worldSceneGraph.maps.length === 0) {
        if (payload.worldRoot && onReturnToWorld) {
          onReturnToWorld();
          return;
        }
        if (payload.mapId) {
          openMapForEditing(payload.mapId, payload.placeId);
        }
        return;
      }

      const targetMapId = payload.worldRoot
        ? (externalNav?.worldPrimaryMapId ?? worldSceneGraph.maps[0]?.id ?? null)
        : payload.mapId;

      if (!targetMapId) {
        setUnlocatedFocusNotice({
          mapId: '',
          placeId: payload.placeId,
          labelDe: payload.labelDe,
          reasonDe: `Für „${payload.labelDe}“ existiert noch keine verknüpfte Karte.`,
        });
        return;
      }

      const resolved = resolveWorldFocusTarget({
        maps: worldSceneGraph.maps,
        targetMapId,
        labelDe: payload.labelDe,
      });

      if ('reasonDe' in resolved) {
        // Honest unlocated handling — NEVER fake a focus jump or invent geography!
        setUnlocatedFocusNotice({
          mapId: targetMapId,
          placeId: payload.placeId,
          labelDe: payload.labelDe,
          reasonDe: resolved.reasonDe,
        });
        return;
      }

      setUnlocatedFocusNotice(null);
      focusSeqRef.current += 1;
      const seq = focusSeqRef.current;
      if (focusFlightRafRef.current !== null) {
        window.cancelAnimationFrame(focusFlightRafRef.current);
        focusFlightRafRef.current = null;
      }

      if (!rt) return;

      // Register focus path priority (World → … → target) in scene plan so target & carriers
      // survive budget and reveal smoothly during and after flight.
      rt.setFocusTargetMapId(payload.worldRoot ? null : resolved.mapId);
      const nextIntent: AtlasWorldFocusIntent = {
        targetMapId: resolved.mapId,
        targetPlaceId: payload.worldRoot ? null : payload.placeId,
        labelDe: payload.labelDe,
        requestedAtMs: Date.now(),
        phase: 'flying',
      };
      setFocusIntent(nextIntent);

      // Brisk direct zoom if target is already visible on screen; short interruptible flight if distant.
      const projected = rt.projectWorldPointToScreen(
        resolved.centerWorld.x,
        resolved.centerWorld.y,
      );
      const durationMs = projected.visible ? 280 : 420;
      // Settlement stamps are forced on in multi-map mount (do not mutate world-doc layers —
      // that caused revision conflicts / green NEAR with Gebäude unchecked).
      rt.setView(
        {
          x: resolved.centerWorld.x,
          z: resolved.centerWorld.y,
          span: resolved.recommendedCameraSpan,
        },
        true,
        { durationMs },
      );

      const pollArrival = () => {
        if (focusSeqRef.current !== seq) return;
        const currentRt = runtimeRef.current;
        if (!currentRt || !currentRt.isFlightActive()) {
          focusFlightRafRef.current = null;
          setFocusIntent((cur) =>
            cur && cur.targetMapId === resolved.mapId ? { ...cur, phase: 'arrived' } : cur,
          );
          return;
        }
        focusFlightRafRef.current = window.requestAnimationFrame(pollArrival);
      };
      focusFlightRafRef.current = window.requestAnimationFrame(pollArrival);
    },
    [externalNav?.worldPrimaryMapId, onReturnToWorld, openMapForEditing, worldSceneGraph],
  );

  const triggerSmoothLevelTransition = useCallback(
    (
      direction: 'in' | 'out',
      action: () => void,
      meta?: {
        readonly label?: string | null;
        readonly kind?: string | null;
        readonly sub?: string | null;
        readonly targetX?: number;
        readonly targetZ?: number;
      },
    ) => {
      const now = performance.now();
      if (now < transitionCooldownRef.current) return;
      transitionCooldownRef.current = now + 820;
      pendingArrivalDirRef.current = direction;

      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        action();
        return;
      }

      const rt = runtimeRef.current;
      const portalKind = classifyAtlasPortalKind({
        direction,
        fromScale: mapScale,
        targetLabel: meta?.label,
        targetKind: meta?.kind,
        targetSub: meta?.sub,
      });

      const isPortal = portalKind === 'tavern-doors' || portalKind === 'crypt-gate';

      if (rt && direction === 'in' && meta?.targetX !== undefined && meta?.targetZ !== undefined) {
        rt.flyTo(meta.targetX, meta.targetZ, Math.max(42, rt.getView().span * 0.48));
      } else if (rt && direction === 'out') {
        const cur = rt.getView();
        rt.flyTo(cur.x, cur.z, Math.min(1800, cur.span * 1.45));
      }

      // SWS-04 (D3): NEVER show AtlasPortalTransitionOverlay fade/screenshot mask for
      // ordinary spatial transitions (Welt ↔ Kontinent ↔ Land ↔ Ort) — only real portals!
      if (!isPortal) {
        action();
        return;
      }

      transitionSeqRef.current += 1;
      const seqId = transitionSeqRef.current;
      setPortalTransition({
        id: seqId,
        kind: portalKind,
        label: meta?.label ?? null,
        snapshotUrl: null,
      });

      const swapDelayMs = 180;
      const clearDelayMs = 900;
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = window.setTimeout(() => {
        action();
        transitionTimerRef.current = window.setTimeout(() => {
          setPortalTransition((cur) => (cur?.id === seqId ? null : cur));
        }, clearDelayMs);
      }, swapDelayMs);
    },
    [mapScale],
  );

  // Mount Three.js runtime once per canvas lifetime.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rt: AtlasThreeRuntime | null = null;
    let unregisterBridge: (() => void) | null = null;
    try {
      rt = new AtlasThreeRuntime({
        canvas,
        presetId: graphicsPresetId,
        onCameraChange: (v) => {
          setHudSpan(v.span);
          setHudPitchRad(v.pitchRad);
          setHudCoords(`X ${v.x.toFixed(1)} · Z ${v.z.toFixed(1)}`);
          const deg = ((Math.round((v.yawRad * 180) / Math.PI) % 360) + 360) % 360;
          setHudYawDeg(deg);
          onNavViewChangeRef.current?.({
            centerX: v.x,
            centerY: v.z,
            span: v.span,
            mode: v.mode,
          });
          onSharedWorldCameraChangeRef.current?.(
            createAtlasWorldCameraState({
              focusWorld: { x: v.x, y: v.z, z: 0 },
              span: v.span,
              yawRad: v.yawRad,
              pitchRad: v.pitchRad,
              projection: v.mode,
            }),
          );
        },
        onProjectedPins: (pins) => setProjectedPins(pins),
        onContextLostChange: (lost) => setContextLost(lost),
        onActiveEditorMapChange: (mapId) => setZoomActiveMapId(mapId),
      });
      runtimeRef.current = rt;
      setReady(true);
      onWebglMountErrorRef.current?.(null);

      const win = window as Window & {
        __sagatreeAtlas?: {
          getState: () => {
            mode: 'webgl';
            renderer: 'three-js';
            camera: AtlasThreeCameraView;
            worldCamera: AtlasWorldCameraState;
            rooms: number;
            calls: number;
            triangles: number;
            geometries: number;
            textures: number;
            contextLost: boolean;
            clearRootCount: number;
            activeMapCount: number;
            lodTier: AtlasGeometryLodTier;
            scatterInstances: number;
            cameraMode: AtlasThreeCameraMode;
            pitchRad: number;
            yawRad: number;
            fogExpDensity: number;
            atmosphere: ReturnType<AtlasThreeRuntime['getAtmosphereStats']> | null;
            shadowHalf: number;
            visibleGroundSpanWu: number;
            snapEnabled: boolean;
            multiMap: AtlasThreeMultiMapStats;
            terrain: AtlasThreeWorldTerrainStats;
            portalTransitionVisible: boolean;
            activeFloorLevel: number | null;
            floorLevels: readonly number[];
            canUndo: boolean;
            canRedo: boolean;
            layersOpen: boolean;
            zoomLayer: AtlasZoomLayerState;
            focusIntent: AtlasWorldFocusIntent | null;
            editMode: 'world-focus' | 'document-edit';
            unlocatedNotice: {
              readonly mapId: string;
              readonly placeId: string | null;
              readonly labelDe: string;
              readonly reasonDe: string;
            } | null;
            ids: string[];
          };
          setCameraMode: (m: AtlasThreeCameraMode) => void;
          setYaw: (rad: number) => void;
          setView: (next: Partial<AtlasThreeCameraView>, animate?: boolean) => void;
          /** E2E / bridge: pin SSE focus path so deep indoor maps mount without document-edit. */
          setFocusTargetMapId: (mapId: string | null) => void;
          projectWorldToScreen: (
            x: number,
            z: number,
            y?: number,
          ) => { readonly px: number; readonly py: number; readonly visible: boolean };
          projectFeatureIdToScreen: (
            featureId: string,
          ) => {
            readonly px: number;
            readonly py: number;
            readonly visible: boolean;
            readonly y: number;
          } | null;
          pickWorldPointAtScreen: (
            px: number,
            py: number,
          ) => {
            readonly x: number;
            readonly y: number;
            readonly z: number;
            readonly hitKind: 'surface' | 'terrain' | 'plane';
          } | null;
          listTerraConaBuildings: (capital?: string) => readonly TerraConaBuildingPickHit[];
          setTerraConaMapStyle?: (style: TerraConaMapStyle) => void;
          projectTerraConaBuildingToScreen: (
            buildingId: string,
          ) => { readonly px: number; readonly py: number; readonly visible: boolean } | null;
          getStats: () => {
            readonly calls: number;
            readonly triangles: number;
            readonly geometries: number;
            readonly textures: number;
            readonly contextLost: boolean;
            readonly rooms: number;
            readonly clearRootCount: number;
            readonly activeMapCount: number;
            readonly lodTier: AtlasGeometryLodTier;
            readonly scatterInstances: number;
          };
          setSnapEnabled: (enabled: boolean) => void;
          pickAt: (px: number, py: number) => string | null;
          getRendererInfo: () => {
            readonly webglRenderer: string;
            readonly webglVendor: string;
            readonly isSoftwareWebgl: boolean;
          };
          getDocObject: (
            id: string,
          ) => {
            readonly id: string;
            readonly type: string;
            readonly x: number;
            readonly y: number;
            readonly size: number;
            readonly angle?: number;
            readonly prefabId?: string;
            readonly variantId?: string;
            readonly seed?: number;
          } | null;
          getPrefabSummary: () => {
            readonly totalObjects: number;
            readonly prefabCount: number;
            readonly instances: ReadonlyArray<{
              readonly id: string;
              readonly type: string;
              readonly x: number;
              readonly y: number;
              readonly size: number;
              readonly angle: number;
              readonly secret: boolean;
              readonly prefabId: string | null;
              readonly prefabVersion: number | null;
              readonly variantId: string | null;
              readonly seed: number | null;
              readonly roofStyle: string | null;
              readonly heightScale: number | null;
            }>;
          };
          getPlayStateSummary: () => {
            readonly tokenCount: number;
            readonly tokens: ReadonlyArray<{
              readonly id: string;
              readonly label: string;
              readonly kind: AtlasTokenKind;
              readonly x: number;
              readonly y: number;
              readonly radius: number;
              readonly angle: number;
              readonly floorLevel: number;
              readonly secret: boolean;
            }>;
            readonly doorCount: number;
            readonly doors: ReadonlyArray<{
              readonly id: string;
              readonly wallId: string;
              readonly doorState: AtlasDoorState;
              readonly secret: boolean;
            }>;
            readonly fogEnabled: boolean;
            readonly defaultHidden: boolean;
            readonly revealedZoneCount: number;
            readonly isPlayerView: boolean;
          };
          getHeightfieldSummary: () => {
            readonly present: boolean;
            readonly version: number;
            readonly cols: number;
            readonly rows: number;
            readonly nonZeroHeights: number;
            readonly paintedBiomeCells: number;
            readonly biomeCounts: Readonly<Record<string, number>>;
            readonly minH: number;
            readonly maxH: number;
            readonly fingerprint: string;
            readonly dirtyRemeshCount: number;
            readonly chunkCount: number;
          };
          getStreamingSummary: () => {
            readonly presetId: AtlasGraphicsPresetId;
            readonly authScopeKey: string;
            readonly budget: AtlasStreamingPresetBudget;
            readonly activeMapCount: number;
            readonly activeChunkCount: number;
            readonly maxActiveLod: number;
            readonly scopePurgeCount: number;
            readonly excludedUnlocatedIds: readonly string[];
            readonly totalTriangles: number;
            readonly terrainCache: {
              readonly authScopeKey: string;
              readonly hits: number;
              readonly misses: number;
              readonly evictions: number;
              readonly scopePurges: number;
              readonly invalidations: number;
              readonly cachedCount: number;
              readonly estimatedBytes: number;
              readonly maxEntries: number;
              readonly maxBytes: number;
            };
            readonly withinBudget: boolean;
            readonly warnings: readonly string[];
          };
          getMaterialSummary: () => {
            readonly presetId: AtlasGraphicsPresetId;
            readonly authScopeKey: string;
            readonly fallbackActive: boolean;
            readonly liveTextures: number;
            readonly liveMaterials: number;
            readonly scopePurges: number;
            readonly hits: number;
            readonly misses: number;
          };
          getSpatialPrefs: () => SpatialEditPreferences;
          getSpatialState: () => {
            readonly ready: boolean;
            readonly entityCount: number;
            readonly activeCount: number;
            readonly archivedCount: number;
            readonly canUndo: boolean;
            readonly canRedo: boolean;
            readonly pendingConfirmKind: string | null;
            readonly pendingSummaryDe: string | null;
            readonly lastErrorDe: string | null;
            readonly entities: Readonly<
              Record<
                string,
                {
                  readonly id: string;
                  readonly labelDe: string;
                  readonly role: string;
                  readonly status: string;
                  readonly carrierId: string | null;
                  readonly boundsWorld: {
                    readonly minX: number;
                    readonly minY: number;
                    readonly maxX: number;
                    readonly maxY: number;
                  };
                }
              >
            >;
          };
          requestSpatialIntent: (intent: SpatialEditIntent) => {
            readonly ok: boolean;
            readonly prompted: boolean;
            readonly reasonDe?: string;
            readonly plan?: WorldOperationPlan;
          };
          undoSpatial: () => Promise<boolean>;
          redoSpatial: () => Promise<boolean>;
        };
      };
      win.__sagatreeAtlas = {
        getState: () => {
          const stats = rt?.getStats() ?? {
            calls: 0,
            triangles: 0,
            geometries: 0,
            textures: 0,
            contextLost: false,
            rooms: 0,
            clearRootCount: 0,
            activeMapCount: 0,
            lodTier: 'mid' as AtlasGeometryLodTier,
            scatterInstances: 0,
            cameraMode: 'diorama-oblique' as AtlasThreeCameraMode,
            pitchRad: defaultAtlasThreePitch('diorama-oblique'),
            yawRad: 0.42,
            fogExpDensity: 0,
            shadowHalf: 0,
            visibleGroundSpanWu: 0,
          };
          const emptyTerrain: AtlasThreeWorldTerrainStats = {
            enabled: false,
            revisionKey: null,
            chunkCount: 0,
            maxActiveLod: 0,
            coarseBaseCount: 0,
            totalTriangles: 0,
            liveGeometryCount: 0,
            incrementalSyncCount: 0,
            dirtyRemeshCount: 0,
            activeRegionIds: [],
            chunks: [],
            cache: {
              authScopeKey: buildAtlasStreamingAuthScopeKey({
                worldId,
                isPlayerView,
                sagaPublicId,
              }),
              hits: 0,
              misses: 0,
              evictions: 0,
              scopePurges: 0,
              invalidations: 0,
              cachedCount: 0,
              estimatedBytes: 0,
              maxEntries: 40,
              maxBytes: 48 * 1024 * 1024,
            },
          };
          const multiMap: AtlasThreeMultiMapStats = rt?.getMultiMapStats() ?? {
            activeMapIds: [],
            activeEditorMapId: null,
            groupCount: 0,
            liveGeometryCount: 0,
            clearRootCount: 0,
            incrementalSyncCount: 0,
            ownPerMapTerrainCount: 0,
            terrain: emptyTerrain,
            groupOpacities: {},
            authScopeKey: emptyTerrain.cache.authScopeKey,
            scopePurgeCount: 0,
            excludedUnlocatedIds: [],
          };
          const view = rt?.getView() ?? {
            mode: 'diorama-oblique' as const,
            x: 500,
            z: 500,
            span: 430,
            yawRad: 0.42,
            pitchRad: 0.94,
          };
          return {
            mode: 'webgl',
            renderer: 'three-js',
            camera: view,
            worldCamera:
              rt?.getWorldCameraState() ??
              createAtlasWorldCameraState({
                focusWorld: { x: view.x, y: view.z, z: 0 },
                span: view.span,
                yawRad: view.yawRad,
                pitchRad: view.pitchRad,
                projection: view.mode,
              }),
            rooms: stats.rooms,
            calls: stats.calls,
            triangles: stats.triangles,
            geometries: stats.geometries,
            textures: stats.textures,
            contextLost: stats.contextLost,
            clearRootCount: stats.clearRootCount,
            activeMapCount: stats.activeMapCount,
            lodTier: stats.lodTier,
            scatterInstances: stats.scatterInstances,
            terraCona: {
              ...(rt?.getTerraConaStats() ?? {
                enabled: false,
                lod: 'hidden',
                visibleCities: 0,
                visibleSites: 0,
                customBuildingCount: 0,
                instanceCount: 0,
                roadCount: 0,
                treeCount: 0,
                loadedAssets: 0,
                mapReady: false,
                highlightDisposedCount: 0,
              }),
              mapStyle: terraConaMapStyleRef.current,
            },
            cameraMode: stats.cameraMode,
            pitchRad: stats.pitchRad,
            yawRad: stats.yawRad,
            fogExpDensity: stats.fogExpDensity,
            atmosphere: rt?.getAtmosphereStats() ?? null,
            shadowHalf: stats.shadowHalf,
            visibleGroundSpanWu: stats.visibleGroundSpanWu,
            snapEnabled: snapEnabledRef.current,
            multiMap,
            terrain: multiMap.terrain,
            portalTransitionVisible: Boolean(portalTransitionRef.current),
            activeFloorLevel: activeFloorLevelRef.current,
            floorLevels: floorsRef.current.map((f) => f.level),
            canUndo: canUndoRef.current,
            canRedo: canRedoRef.current,
            layersOpen: layersOpenRef.current,
            zoomLayer: zoomLayerStateRef.current,
            focusIntent: focusIntentRef.current,
            editMode: isChildDocumentEditModeRef.current ? 'document-edit' : 'world-focus',
            unlocatedNotice: unlocatedFocusNoticeRef.current,
            ids: rt?.getRenderedIds() ?? [],
          };
        },
        setCameraMode: (m) => {
          setCameraMode(m);
          if (!rt) return;
          const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), m, {
            pitchRad: defaultAtlasThreePitch(m),
          });
          rt.setWorldCameraState(nextCam, false);
        },
        setYaw: (rad) => {
          rt?.setView({ yawRad: rad }, false);
        },
        setView: (next, animate = false) => {
          if (next.mode) setCameraMode(next.mode);
          rt?.setView(next, animate);
        },
        setFocusTargetMapId: (mapId) => {
          rt?.setFocusTargetMapId(mapId);
        },
        projectWorldToScreen: (x, z, y) =>
          rt?.projectWorldPointToScreen(x, z, y) ?? { px: 0, py: 0, visible: false },
        projectFeatureIdToScreen: (featureId) => rt?.projectFeatureIdToScreen(featureId) ?? null,
        pickWorldPointAtScreen: (px, py) => rt?.pickWorldPointAtScreen(px, py) ?? null,
        listTerraConaBuildings: (capital) => rt?.listTerraConaBuildings(capital) ?? [],
        setTerraConaMapStyle: (style) => setTerraConaMapStyle(style),
        projectTerraConaBuildingToScreen: (buildingId) =>
          rt?.projectTerraConaBuildingToScreen(buildingId) ?? null,
        getStats: () =>
          rt?.getStats() ?? {
            calls: 0,
            triangles: 0,
            geometries: 0,
            textures: 0,
            contextLost: false,
            rooms: 0,
            clearRootCount: 0,
            activeMapCount: 0,
            lodTier: 'mid' as AtlasGeometryLodTier,
            scatterInstances: 0,
          },
        setSnapEnabled: (enabled) => setSnapEnabled(enabled),
        pickAt: (px, py) => rt?.pickCanonicalId(px, py) ?? null,
        getRendererInfo: () =>
          rt?.getRendererInfo() ?? {
            webglRenderer: 'unknown',
            webglVendor: 'unknown',
            isSoftwareWebgl: true,
          },
        getDocObject: (id) => {
          const hit = docRef.current.objects.find((o) => o.id === id);
          if (!hit) return null;
          return {
            id: hit.id,
            type: hit.type,
            x: hit.x,
            y: hit.y,
            size: hit.size,
            angle: hit.angle,
            prefabId: hit.prefab?.prefabId,
            variantId: hit.prefab?.variantId,
            seed: hit.prefab?.seed,
          };
        },
        getPrefabSummary: () => {
          const objs = docRef.current.objects;
          const instances = objs.map((o) => ({
            id: o.id,
            type: o.type,
            x: o.x,
            y: o.y,
            size: o.size,
            angle: o.angle ?? 0,
            secret: o.secret === true,
            prefabId: o.prefab?.prefabId ?? null,
            prefabVersion: o.prefab?.prefabVersion ?? null,
            variantId: o.prefab?.variantId ?? null,
            seed: o.prefab?.seed ?? null,
            roofStyle: o.prefab?.overrides?.roofStyle ?? null,
            heightScale: o.prefab?.overrides?.heightScale ?? null,
          }));
          return {
            totalObjects: objs.length,
            prefabCount: instances.filter((i) => i.prefabId !== null).length,
            instances,
          };
        },
        getPlayStateSummary: () => {
          const cur = docRef.current;
          return {
            tokenCount: (cur.tokens ?? []).length,
            tokens: (cur.tokens ?? []).map((t) => ({
              id: t.id,
              label: t.label,
              kind: t.kind,
              x: t.x,
              y: t.y,
              radius: t.radius,
              angle: t.angle ?? 0,
              floorLevel: t.floorLevel ?? 0,
              secret: t.secret === true,
            })),
            doorCount: (cur.doors ?? []).length,
            doors: (cur.doors ?? []).map((d) => ({
              id: d.id,
              wallId: d.wallId,
              doorState: d.doorState ?? 'closed',
              secret: d.secret === true,
            })),
            fogEnabled: cur.fogOfWar?.enabled === true,
            defaultHidden: cur.fogOfWar?.defaultHidden !== false,
            revealedZoneCount: cur.fogOfWar?.revealedZones.length ?? 0,
            isPlayerView: isPlayerViewRef.current,
          };
        },
        getHeightfieldSummary: () => {
          const hf = docRef.current.heightfield;
          const terrainStats = rt?.getMultiMapStats().terrain;
          if (!hf) {
            return {
              present: false,
              version: 0,
              cols: 0,
              rows: 0,
              nonZeroHeights: 0,
              paintedBiomeCells: 0,
              biomeCounts: {},
              minH: 0,
              maxH: 0,
              fingerprint: heightfieldContentFingerprint(null),
              dirtyRemeshCount: terrainStats?.dirtyRemeshCount ?? 0,
              chunkCount: terrainStats?.chunkCount ?? 0,
            };
          }
          let nonZeroHeights = 0;
          let minH = Infinity;
          let maxH = -Infinity;
          for (const h of hf.heights) {
            if (Math.abs(h) > 1e-4) nonZeroHeights += 1;
            if (h < minH) minH = h;
            if (h > maxH) maxH = h;
          }
          let paintedBiomeCells = 0;
          const biomeCounts: Record<string, number> = {};
          if (hf.biomeMask && hf.biomeWeights) {
            for (let i = 0; i < hf.biomeMask.length; i += 1) {
              const code = hf.biomeMask[i] ?? 0;
              const weight = hf.biomeWeights[i] ?? 0;
              if (code > 0 && weight > 0) {
                paintedBiomeCells += 1;
                const bid = atlasTerrainBiomeFromCode(code);
                biomeCounts[bid] = (biomeCounts[bid] ?? 0) + 1;
              }
            }
          }
          return {
            present: true,
            version: hf.assetRef.version,
            cols: hf.cols,
            rows: hf.rows,
            nonZeroHeights,
            paintedBiomeCells,
            biomeCounts,
            minH: Number.isFinite(minH) ? minH : 0,
            maxH: Number.isFinite(maxH) ? maxH : 0,
            fingerprint: heightfieldContentFingerprint(hf),
            dirtyRemeshCount: terrainStats?.dirtyRemeshCount ?? 0,
            chunkCount: terrainStats?.chunkCount ?? 0,
          };
        },
        getSpatialPrefs: () => ({ ...spatialPrefsRef.current }),
        getSpatialState: () => {
          const adapter = spatialContainmentRef.current;
          const pending = pendingSpatialPlanRef.current;
          if (!adapter) {
            return {
              ready: false,
              entityCount: 0,
              activeCount: 0,
              archivedCount: 0,
              canUndo: false,
              canRedo: false,
              pendingConfirmKind: pending?.requiresConfirmation ?? null,
              pendingSummaryDe: pending?.summaryDe ?? null,
              lastErrorDe: spatialErrorDeRef.current,
              entities: {},
            };
          }
          const list = Object.values(adapter.world.entities);
          const entities: Record<
            string,
            {
              readonly id: string;
              readonly labelDe: string;
              readonly role: string;
              readonly status: string;
              readonly carrierId: string | null;
              readonly boundsWorld: {
                readonly minX: number;
                readonly minY: number;
                readonly maxX: number;
                readonly maxY: number;
              };
            }
          > = {};
          let activeCount = 0;
          let archivedCount = 0;
          for (const e of list) {
            if (e.status === 'archived') archivedCount += 1;
            else activeCount += 1;
            entities[e.id] = {
              id: e.id,
              labelDe: e.labelDe,
              role: e.role,
              status: e.status,
              carrierId: e.carrierId,
              boundsWorld: e.boundsWorld,
            };
          }
          return {
            ready: true,
            entityCount: list.length,
            activeCount,
            archivedCount,
            canUndo: adapter.canUndo,
            canRedo: adapter.canRedo,
            pendingConfirmKind: pending?.requiresConfirmation ?? null,
            pendingSummaryDe: pending?.summaryDe ?? null,
            lastErrorDe: spatialErrorDeRef.current,
            entities,
          };
        },
        requestSpatialIntent: (intent) => dispatchSpatialIntentRef.current(intent),
        undoSpatial: async () => (await spatialContainmentRef.current?.undo()) ?? false,
        redoSpatial: async () => (await spatialContainmentRef.current?.redo()) ?? false,
        getStreamingSummary: () => {
          if (rt) return rt.getStreamingStats();
          const curPreset = graphicsPresetIdRef.current;
          const fallbackScope = buildAtlasStreamingAuthScopeKey({
            worldId: worldIdRef.current,
            isPlayerView: isPlayerViewRef.current,
            sagaPublicId: sagaPublicIdRef.current,
          });
          const fallbackBudget = resolveAtlasStreamingBudget(curPreset, 1);
          return {
            presetId: curPreset,
            authScopeKey: fallbackScope,
            budget: fallbackBudget,
            activeMapCount: 1,
            activeChunkCount: 0,
            maxActiveLod: 0,
            scopePurgeCount: 0,
            excludedUnlocatedIds: [],
            totalTriangles: 0,
            terrainCache: {
              authScopeKey: fallbackScope,
              hits: 0,
              misses: 0,
              evictions: 0,
              scopePurges: 0,
              invalidations: 0,
              cachedCount: 0,
              estimatedBytes: 0,
              maxEntries: fallbackBudget.maxCachedTerrainTiles,
              maxBytes: fallbackBudget.maxCacheBytes,
            },
            withinBudget: true,
            warnings: [],
          };
        },
        getMaterialSummary: () => {
          if (rt) return rt.getMaterialKitStats();
          return {
            presetId: graphicsPresetIdRef.current,
            authScopeKey: buildAtlasMaterialCacheScopeKey({
              worldId: worldIdRef.current,
              ownerId: ownerIdRef.current,
              visibility: isPlayerViewRef.current ? 'player' : 'gm',
              sagaPublicId: sagaPublicIdRef.current,
            }),
            fallbackActive: false,
            liveTextures: 0,
            liveMaterials: 0,
            scopePurges: 0,
            hits: 0,
            misses: 0,
          };
        },
      };
      const mountedBridge = win.__sagatreeAtlas;
      unregisterBridge = () => {
        if (win.__sagatreeAtlas === mountedBridge) {
          delete win.__sagatreeAtlas;
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Three.js WebGL konnte nicht gestartet werden.';
      onWebglMountErrorRef.current?.(msg);
      setReady(false);
    }
    return () => {
      unregisterBridge?.();
      unregisterBridge = null;
      runtimeRef.current = null;
      rt?.dispose();
    };
  }, []);

  useEffect(() => {
    runtimeRef.current?.applyQualityProfile(graphicsPresetId);
  }, [graphicsPresetId]);

  // SWS-04: sync located world hierarchy into Multi-Map Scene Graph (incremental, zero clearRoot).
  // Also applies any pending post-edit world camera restore once the world scene graph is mounted!
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (worldSceneGraph && worldSceneGraph.maps.length > 0) {
      rt.setWorldSceneGraph(worldSceneGraph);
      const savedRestore = restoreWorldFocusRef.current;
      if (savedRestore && !isChildDocumentEditModeRef.current) {
        setCameraMode(savedRestore.camera.projection);
        rt.setFocusTargetMapId(savedRestore.focusedMapId);
        rt.setWorldCameraState(savedRestore.camera, false, { preserveMinSpan: true });
        onRestoreWorldFocusConsumedRef.current?.();
      }
    } else {
      rt.setWorldSceneGraph({ maps: [], sources: [] });
    }
  }, [worldSceneGraph, restoreWorldFocus]);

  // Unified Draufsicht toggle (SWS-05 E2): preserve focus, yawRad, and span across 2D ↔ 3D switch!
  useEffect(() => {
    if (prevTopDownRef.current === forcedTopDown) return;
    prevTopDownRef.current = forcedTopDown;
    const rt = runtimeRef.current;
    if (!rt) return;
    const nextMode: AtlasThreeCameraMode = forcedTopDown ? 'ortho-topdown' : 'diorama-oblique';
    const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), nextMode, {
      pitchRad: forcedTopDown
        ? Math.PI / 2
        : autoAtlasThreePitchForSpan('diorama-oblique', rt.getTargetView().span),
    });
    setCameraMode(nextMode);
    rt.setWorldCameraState(nextCam, true);
  }, [forcedTopDown]);

  // Push live canonical document + pins + visual modes into Three.js runtime.
  useEffect(() => {
    runtimeRef.current?.setStreamingAuthScope({
      worldId,
      ownerId: resolvedOwnerId,
      sagaPublicId,
      isPlayerView,
    });
    runtimeRef.current?.setSceneState({
      doc,
      mapScale,
      look,
      seed: mapKey,
      hideRoofs,
      activeFloorLevel,
      // Hand tool = play/explore: hide path/border wire clutter.
      hideRoads: activeTool === 'hand' || !canEdit,
      lightingMode: effectiveAtmosphere.timeOfDay,
      atmosphere: effectiveAtmosphere,
      styleMode,
      showGrid,
      pins: mapPins,
      selectedId,
      isPlayerView,
      gizmoVisible:
        canEdit &&
        !isPlayerView &&
        ((Boolean(selectedId) &&
          (activeTool === 'select' ||
            activeTool === 'move' ||
            activeTool === 'rotate' ||
            activeTool === 'scale')) ||
          (!selectedId &&
            terraConaEnabled &&
            Boolean(selectedTerraConaBuilding) &&
            (activeTool === 'select' || activeTool === 'move'))),
    });
    runtimeRef.current?.setTerraConaPresentation({
      enabled: terraConaEnabled,
      settlementCapital: terraConaSettlementCapital,
      buildingEdits: doc.terraConaEdits ?? null,
    });
    if (terraConaEnabled) {
      runtimeRef.current?.setTerraConaMapStyle(terraConaMapStyleRef.current);
    }
    runtimeRef.current?.setReferenceImagePresentation({
      layer: doc.referenceImage,
      resolvedUrl: referenceImageUrl ?? null,
    });
  }, [
    doc,
    mapScale,
    look,
    mapKey,
    hideRoofs,
    activeFloorLevel,
    effectiveAtmosphere,
    styleMode,
    showGrid,
    mapPins,
    selectedId,
    isPlayerView,
    referenceImageUrl,
    worldId,
    resolvedOwnerId,
    sagaPublicId,
    canEdit,
    activeTool,
    terraConaEnabled,
    terraConaSettlementCapital,
    selectedTerraConaBuilding,
  ]);

  // Smooth Google-Maps Flyover framing onto exact content center whenever active map changes!
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    setSelectedId(null);
    const arrivalDir = pendingArrivalDirRef.current;
    pendingArrivalDirRef.current = null;

    // Journey 4: when returning from single-map edit mode to the shared World Scene Graph,
    // restore the exact saved world camera + focus target instead of resetting to world overview!
    const savedRestore = restoreWorldFocusRef.current;
    if (savedRestore && !isChildDocumentEditModeRef.current) {
      setCameraMode(savedRestore.camera.projection);
      rt.setFocusTargetMapId(savedRestore.focusedMapId);
      rt.setWorldCameraState(savedRestore.camera, false, { preserveMinSpan: true });
      if (worldSceneGraphActiveRef.current) {
        onRestoreWorldFocusConsumedRef.current?.();
      }
      return;
    }

    if (forcedTopDown) {
      setCameraMode('ortho-topdown');
      rt.setView({ mode: 'ortho-topdown', pitchRad: Math.PI / 2 }, false);
      rt.frameContentBounds({ animateFrom: arrivalDir ?? 'in' });
      return;
    }

    // Always frame child single-document edit views cleanly onto their own local contentBounds
    // (never inherit a tiny world-space span like 3.5 onto a 0..1000 local settlement doc!).
    const isDefaultUnseenNavView =
      navRestoreView !== null &&
      navRestoreView.centerX === 500 &&
      navRestoreView.centerY === 500 &&
      navRestoreView.span === 530 &&
      navRestoreView.mode === 'ortho-topdown';
    if (
      (!isChildDocumentEditModeRef.current || navRestoreView?.forceRestore === true) &&
      navRestoreView &&
      !isDefaultUnseenNavView &&
      Number.isFinite(navRestoreView.centerX) &&
      Number.isFinite(navRestoreView.centerY) &&
      navRestoreView.span >= 0.08 &&
      navRestoreView.span <= 3600 &&
      !arrivalDir &&
      mapScale !== 'interior'
    ) {
      const targetMode: AtlasThreeCameraMode =
        navRestoreView.mode === 'perspective'
          ? 'perspective'
          : navRestoreView.mode === 'ortho-topdown'
            ? 'ortho-topdown'
            : 'diorama-oblique';
      setCameraMode(targetMode);
      const clampedSpan =
        navRestoreView.forceRestore === true
          ? Math.max(0.08, Math.min(navRestoreView.span, 3600))
          : Math.min(navRestoreView.span, defaultSpanForScale(mapScale) * 1.35);
      rt.setView(
        {
          mode: targetMode,
          x: navRestoreView.centerX,
          z: navRestoreView.centerY,
          span: clampedSpan,
          yawRad: sharedWorldCamera?.yawRad ?? rt.getTargetView().yawRad,
          pitchRad: autoAtlasThreePitchForSpan(targetMode, clampedSpan),
        },
        false,
      );
      return;
    }

    setCameraMode('diorama-oblique');
    rt.setView({ mode: 'diorama-oblique' }, false);
    rt.frameContentBounds({ animateFrom: arrivalDir ?? 'in' });
  }, [mapKey, mapScale]);

  // Explicit same-city return restore (e.g. exiting a Terra Cona building interior back to Dornell).
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt || !navRestoreView || navRestoreView.forceRestore !== true || mapScale === 'interior') {
      return;
    }
    if (
      !Number.isFinite(navRestoreView.centerX) ||
      !Number.isFinite(navRestoreView.centerY) ||
      !Number.isFinite(navRestoreView.span) ||
      navRestoreView.span < 0.08 ||
      navRestoreView.span >= 1200
    ) {
      return;
    }
    const targetMode: AtlasThreeCameraMode =
      navRestoreView.mode === 'perspective'
        ? 'perspective'
        : navRestoreView.mode === 'ortho-topdown'
          ? 'ortho-topdown'
          : 'diorama-oblique';
    const clampedSpan = Math.max(0.08, Math.min(navRestoreView.span, 1200));
    setCameraMode(targetMode);
    rt.setView(
      {
        mode: targetMode,
        x: navRestoreView.centerX,
        z: navRestoreView.centerY,
        span: clampedSpan,
        yawRad: sharedWorldCamera?.yawRad ?? rt.getTargetView().yawRad,
        pitchRad: autoAtlasThreePitchForSpan(targetMode, clampedSpan),
      },
      false,
    );
  }, [navRestoreView, mapScale, sharedWorldCamera?.yawRad]);

  // Keyboard shortcuts (W/E/T/Q, G=Grid, Cmd/Ctrl+Z, Escape, Delete)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const targetEl = ev.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) {
        return;
      }
      const meta = ev.metaKey || ev.ctrlKey;
      const k = ev.key.toLowerCase();
      if (meta && k === 'z') {
        if (!canEdit || isPlayerViewRef.current) return;
        ev.preventDefault();
        if (ev.shiftKey) onRedo();
        else onUndo();
        return;
      }
      if (meta && k === 'y') {
        if (!canEdit || isPlayerViewRef.current) return;
        ev.preventDefault();
        onRedo();
        return;
      }
      if (ev.key === 'Escape') {
        const activeDrag = dragRef.current;
        if (
          activeDrag &&
          (activeDrag.kind === 'move-terra-cona-building' ||
            activeDrag.kind === 'move-object' ||
            activeDrag.kind === 'move-token' ||
            activeDrag.kind === 'rotate-object' ||
            activeDrag.kind === 'scale-object' ||
            activeDrag.kind === 'height' ||
            activeDrag.kind === 'biome')
        ) {
          onCancelEditBatchRef.current?.();
        }
        dragRef.current = null;
        runtimeRef.current?.setActiveGizmoAxis(null);
        userSelectionSeqRef.current += 1;
        setSelectedId(null);
        setPlacingAssetId(null);
        setMovingBuildingId(null);
        setSelectedTerraConaBuilding(null);
        runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
        setTool('hand');
        return;
      }
      if (meta || ev.altKey) return;
      if (k === 'g') {
        setShowGrid((v) => !v);
        return;
      }
      if (k === 'm') {
        setSnapEnabled((v) => !v);
        return;
      }
      if (!canEdit || isPlayerViewRef.current) return;
      if (k === 'q') setTool('hand');
      else if (k === 'w') setTool('move');
      else if (k === 'e') setTool('rotate');
      else if (k === 't') setTool('scale');
      else if (k === 'r' && !ev.shiftKey && selectedId) {
        const current = docRef.current;
        const selTok = (current.tokens ?? []).find((tk) => tk.id === selectedId);
        if (selTok) {
          const nextAngle = snapAtlasAngleDeg(
            (selTok.angle ?? 0) + DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
            DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
            true,
          );
          onCommitDocRef.current(
            applyMapEdit(current, {
              op: 'update_token',
              id: selTok.id,
              patch: { angle: nextAngle },
            }),
            true,
          );
          return;
        }
        const selObj = current.objects.find((o) => o.id === selectedId);
        if (selObj) {
          const nextAngle = snapAtlasAngleDeg(
            (selObj.angle ?? 0) + DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
            DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
            true,
          );
          onCommitDocRef.current(
            applyMapEdit(current, {
              op: 'transform_object',
              id: selObj.id,
              patch: { angle: nextAngle },
            }),
            true,
          );
        }
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedId) {
        const current = docRef.current;
        const cutoff = activeFloorLevelRef.current;
        const targetTok = (current.tokens ?? []).find((tk) => tk.id === selectedId);
        if (targetTok && (cutoff === null || (targetTok.floorLevel ?? 0) <= cutoff)) {
          onCommitDocRef.current(applyMapEdit(current, { op: 'remove_token', id: selectedId }), true);
          setSelectedId(null);
          return;
        }
        const targetDoor = (current.doors ?? []).find((dr) => dr.id === selectedId);
        if (targetDoor) {
          const parentWall = current.walls.find((w) => w.id === targetDoor.wallId);
          const doorFl = targetDoor.floorLevel ?? parentWall?.floorLevel ?? 0;
          if (cutoff === null || doorFl <= cutoff) {
            onCommitDocRef.current(applyMapEdit(current, { op: 'remove_door', id: selectedId }), true);
            setSelectedId(null);
            return;
          }
        }
        const target = current.objects.find((o) => o.id === selectedId);
        if (target && (cutoff === null || (target.floorLevel ?? 0) <= cutoff)) {
          onCommitDocRef.current(applyMapEdit(current, { op: 'remove_object', id: selectedId }), true);
          setSelectedId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, onRedo, onUndo, selectedId]);

  // SWS-05 (E2): mode switch preserves focusWorld, yawRad, and span — NEVER resets yaw to 0!
  const switchCameraMode = useCallback((mode: AtlasThreeCameraMode) => {
    setCameraMode(mode);
    const rt = runtimeRef.current;
    if (!rt) return;
    const cur = rt.getTargetView();
    const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), mode, {
      pitchRad: autoAtlasThreePitchForSpan(mode, cur.span),
    });
    rt.setWorldCameraState(nextCam, true);
  }, []);

  const zoomByFactor = useCallback((factor: number) => {
    const rt = runtimeRef.current;
    const canvas = canvasRef.current;
    if (!rt) return;
    if (worldSceneGraphActiveRef.current) {
      focusSeqRef.current += 1;
      if (factor > 1) {
        rt.setFocusTargetMapId(null);
        setFocusIntent(null);
      }
    }
    const cx = (canvas?.clientWidth || 1280) * 0.5;
    const cy = (canvas?.clientHeight || 800) * 0.5;
    rt.zoomByFactorAtScreen(factor, cx, cy);
  }, []);

  const handleUnifiedZoomAtScreen = useCallback(
    (zoomDelta: number, px: number, py: number) => {
      const rt = runtimeRef.current;
      if (!rt) return;
      if (worldSceneGraphActiveRef.current) {
        // Free user wheel zoom takes full control — clear any prior click-focus lock!
        focusSeqRef.current += 1;
        rt.setFocusTargetMapId(null);
        setFocusIntent(null);
      }
      const target = rt.zoomAtScreen(zoomDelta, px, py);

      // Phase 1–3 Continuous-LOD Multi-Map World Space:
      // NEVER trigger legacy document-swap (`onNavSelect`) when zooming inside the shared
      // world scene graph — terrain chunks, overlay crossfade, and `zoomLayerState` track
      // the camera continuously with zero clearRoot().
      if (worldSceneGraphActiveRef.current) {
        return;
      }

      const transition = resolveContinuousZoomTransition({
        centerX: target.x,
        centerY: target.z,
        span: target.span,
        wheelDeltaY: zoomDelta,
        hasParentMap,
        pins: mapPins,
        mapScale,
      });

      if (transition.kind === 'enter-child') {
        const childMapId = mapIdByPlaceId.get(transition.pin.id) ?? null;
        if (childMapId) {
          const navNode = navNodeById.get(transition.pin.id);
          triggerSmoothLevelTransition(
            'in',
            () => {
              onNavSelect?.({
                placeId: transition.pin.id,
                mapId: childMapId,
                worldRoot: false,
              });
            },
            {
              label: transition.pin.label,
              kind: transition.pin.kind,
              sub: navNode?.sub,
              targetX: transition.pin.x,
              targetZ: transition.pin.y,
            },
          );
        }
      } else if (transition.kind === 'exit-parent' && onHierarchyBack) {
        triggerSmoothLevelTransition('out', () => {
          onHierarchyBack();
        });
      }
    },
    [hasParentMap, mapIdByPlaceId, mapPins, mapScale, navNodeById, onHierarchyBack, onNavSelect, triggerSmoothLevelTransition],
  );

  // SWS-06 (E3–E5): Non-passive wheel + Safari gesturestart/change/end listener for
  // MacBook Trackpad Pinch (ctrlKey+wheel / Safari gesture), Two-Finger Pan, Shift+Wheel Orbit,
  // and deltaMode normalization without browser-zoom conflicts.
  // Bound to `stageRef` (canvas + pin overlay layer) so wheel-zooming while hovering ANY map pin
  // label zooms straight into the 3D world like Google Maps (without intercepting drawer scroll!).
  useEffect(() => {
    const stage = stageRef.current ?? canvasRef.current;
    if (!stage) return;
    return bindAtlasUnifiedInput(stage, {
      onZoomAtScreen: handleUnifiedZoomAtScreen,
      onPanByScreen: (dx, dy) => {
        focusSeqRef.current += 1;
        runtimeRef.current?.panByScreenDelta(dx, dy);
      },
      onOrbitByDelta: (deltaYawRad, deltaPitchRad) => {
        focusSeqRef.current += 1;
        const rt = runtimeRef.current;
        if (!rt) return;
        const next = rt.orbitByDelta(deltaYawRad, deltaPitchRad);
        if (next.mode !== cameraMode) setCameraMode(next.mode);
      },
    });
  }, [cameraMode, handleUnifiedZoomAtScreen]);

  const handlePointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) => {
      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      if (!rt || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const cur = rt.getTargetView();

      // Right-click or Alt+drag smoothly orbits from anywhere; Shift+drag orbits when not actively authoring.
      if (ev.button === 2 || ev.altKey || (ev.shiftKey && (!canEdit || activeTool === 'hand'))) {
        dragRef.current = {
          kind: 'orbit',
          startPx: px,
          startPy: py,
          startYaw: cur.yawRad,
          startPitch: cur.pitchRad,
        };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }
      if (ev.button === 1 || activeTool === 'hand') {
        if (ev.button === 0 && terraConaEnabledRef.current && rt.getTerraConaStats().visibleCities > 0) {
          terraConaClickDownRef.current = { px, py, pointerId: ev.pointerId };
        }
        dragRef.current = {
          kind: 'pan',
          startPx: px,
          startPy: py,
          startX: cur.x,
          startZ: cur.z,
          span: cur.span,
          yawRad: cur.yawRad,
        };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      const isTerraConaWorld = terraConaEnabledRef.current && mapScaleRef.current === 'world';
      const ground =
        rt.screenToGround(px, py) ??
        (isTerraConaWorld && (activeTool === 'height' || activeTool === 'biome')
          ? rt.screenToGround(px, py, 0)
          : null);
      if (!ground) return;
      const activeFloor = activeFloorLevelRef.current;
      const activeFloorPlaneY =
        activeFloor !== null && activeFloor !== 0
          ? floorElevationY(docRef.current.floors ?? [], activeFloor)
          : undefined;
      const editGround =
        activeFloorPlaneY !== undefined ? rt.screenToGround(px, py, activeFloorPlaneY) : ground;

      if (activeTool === 'stamp' && canEdit && !isPlayerViewRef.current) {
        if (!editGround) return;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(editGround.x, editGround.z, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const snappedAngle = snapAtlasAngleDeg(prefabAngleDeg, DEFAULT_ATLAS_3D_ANGLE_STEP_DEG, effectiveSnap);
        const objId = uid();
        const created = createAtlasPrefabObject({
          id: objId,
          prefabId: selectedPrefabId,
          x: snapped.x,
          y: snapped.y,
          size: stampSize,
          angle: snappedAngle,
          variantId: prefabVariantId,
          seed: prefabSeed,
          ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
        });
        if (!created) return;
        const next = applyMapEdit(docRef.current, {
          op: 'add_object',
          object: created,
        });
        onCommitDocRef.current(next, true);
        setSelectedId(objId);
        return;
      }

      if (activeTool === 'token' && canEdit && !isPlayerViewRef.current) {
        if (!editGround) return;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(editGround.x, editGround.z, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const tkId = uid();
        const created = createAtlasToken({
          id: tkId,
          label: tokenLabel.trim() || 'Token',
          kind: tokenKind,
          x: snapped.x,
          y: snapped.y,
          radius: tokenRadius,
          refId: tokenRefId.trim() || undefined,
          secret: tokenSecret,
          ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
        });
        if (!created) return;
        onCommitDocRef.current(applyMapEdit(docRef.current, { op: 'add_token', token: created }), true);
        setSelectedId(tkId);
        return;
      }

      if (activeTool === 'fog' && canEdit && !isPlayerViewRef.current) {
        if (!editGround) return;
        const curDoc = docRef.current;
        let next = curDoc;
        if (!curDoc.fogOfWar?.enabled) {
          next = applyMapEdit(next, { op: 'set_fog_of_war', enabled: true, defaultHidden: true });
        }
        next = applyMapEdit(next, {
          op: 'add_fog_reveal_zone',
          zone: {
            id: uid(),
            shape: 'circle',
            x: Math.round(editGround.x * 10) / 10,
            y: Math.round(editGround.z * 10) / 10,
            radius: Math.max(20, fogRevealRadius),
            ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
          },
        });
        onCommitDocRef.current(next, true);
        return;
      }

      if (activeTool === 'height' && canEdit && !isPlayerViewRef.current) {
        // SWS-08 (F1/F2): batch entire height sculpt stroke as ONE undoable entry
        onBeginEditBatchRef.current?.();
        const effectiveRadius = isTerraConaWorld ? sculptRadius : Math.min(180, sculptRadius);
        const op: AtlasTerrainSculptMode = ev.shiftKey ? 'lower' : sculptMode;
        const lockedTarget =
          op === 'flatten'
            ? isTerraConaWorld
              ? sampleTerraConaCombinedElevation(docRef.current.heightfield, ground.x, ground.z)
              : docRef.current.heightfield
                ? sampleHeightfield(docRef.current.heightfield, ground.x, ground.z)
                : 0
            : undefined;
        const next = applyAtlasTerrainSculptDab(docRef.current, {
          x: ground.x,
          y: ground.z,
          radius: effectiveRadius,
          strength: sculptStrength,
          op,
          ...(isTerraConaWorld
            ? {
              defaultHeightfield: emptyTerraConaDeltaHeightfield(),
              baseElevationSampler: sampleTerraConaBaseElevation,
            }
            : {}),
          ...(lockedTarget !== undefined
            ? { targetHeight: lockedTarget, plateauRatio: flattenPlateauRatio }
            : {}),
        });
        docRef.current = next;
        onCommitDocRef.current(next, !onBeginEditBatchRef.current);
        dragRef.current = { kind: 'height', targetHeight: lockedTarget };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      if (activeTool === 'biome' && canEdit && !isPlayerViewRef.current) {
        if (biomeMode === 'mask') {
          onBeginEditBatchRef.current?.();
          const effectiveBiomeRadius = isTerraConaWorld
            ? biomeMaskRadius
            : Math.min(180, biomeMaskRadius);
          const next = applyMapEdit(docRef.current, {
            op: 'paint_biome_mask',
            brush: {
              x: ground.x,
              y: ground.z,
              radius: effectiveBiomeRadius,
              strength: biomeMaskStrength,
              biome: biomeMaskId,
              ...(isTerraConaWorld ? { defaultHeightfield: emptyTerraConaDeltaHeightfield() } : {}),
            },
          });
          docRef.current = next;
          onCommitDocRef.current(next, !onBeginEditBatchRef.current);
          dragRef.current = { kind: 'biome', subMode: 'mask' };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
        if (!editGround) return;
        // SWS-08 (F1/F2): batch entire biome stroke as ONE undoable entry
        onBeginEditBatchRef.current?.();
        const spec = ATLAS_BIOME_BRUSHES.find((b) => b.id === biomeId) ?? ATLAS_BIOME_BRUSHES[0]!;
        const strokeId = uid();
        const next = applyMapEdit(docRef.current, {
          op: 'add_stroke',
          stroke: {
            id: strokeId,
            material: spec.material,
            width: biomeWidth,
            points: [
              [Math.round(editGround.x * 10) / 10, Math.round(editGround.z * 10) / 10],
              [Math.round((editGround.x + 1) * 10) / 10, Math.round((editGround.z + 1) * 10) / 10],
            ],
            ...(activeFloor !== null && activeFloor !== 0 ? { floorLevel: activeFloor } : {}),
          },
        });
        onCommitDocRef.current(next, !onBeginEditBatchRef.current);
        dragRef.current = {
          kind: 'biome',
          subMode: 'stroke',
          strokeId,
          planeY: activeFloorPlaneY,
        };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      const pickedGizmoAxis =
        canEdit &&
        !isPlayerViewRef.current &&
        ((selectedId && (activeTool === 'move' || activeTool === 'select')) ||
          (!selectedId &&
            terraConaEnabledRef.current &&
            Boolean(selectedTerraConaBuildingRef.current) &&
            (activeTool === 'move' || activeTool === 'select')))
          ? rt.pickGizmoAxis(px, py)
          : null;
      if (pickedGizmoAxis && !selectedId && terraConaEnabledRef.current && selectedTerraConaBuildingRef.current) {
        const curTc = selectedTerraConaBuildingRef.current;
        const bt = rt.getTerraConaBuildingCanvasTransform(curTc.buildingId);
        const planeY = bt ? bt.canvasY + 1.2 : curTc.worldY;
        const startPt = rt.screenToGround(px, py, planeY);
        if (startPt) {
          setMovingBuildingId(null);
          rt.setActiveGizmoAxis(pickedGizmoAxis);
          onBeginEditBatchRef.current?.();
          dragRef.current = {
            kind: 'move-terra-cona-building',
            buildingId: curTc.buildingId,
            hit: curTc,
            planeY,
            startCanvasX: startPt.x,
            startCanvasZ: startPt.z,
            origWorldX: curTc.worldX,
            origWorldZ: curTc.worldZ,
            axisLock: pickedGizmoAxis,
          };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }
      if (pickedGizmoAxis && selectedId) {
        const selectedObj = docRef.current.objects.find((o) => o.id === selectedId);
        if (selectedObj) {
          const objFloor = selectedObj.floorLevel ?? 0;
          const objPlaneY =
            objFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], objFloor) : undefined;
          const objHit =
            objPlaneY !== undefined ? (rt.screenToGround(px, py, objPlaneY) ?? ground) : ground;
          const spatialEntity = findSpatialEntityForFeature(selectedObj.id);
          rt.setActiveGizmoAxis(pickedGizmoAxis);
          onBeginEditBatchRef.current?.();
          dragRef.current = {
            kind: 'move-object',
            id: selectedObj.id,
            startGroundX: objHit.x,
            startGroundZ: objHit.z,
            origX: selectedObj.x,
            origY: selectedObj.y,
            origSize: selectedObj.size,
            planeY: objPlaneY,
            axisLock: pickedGizmoAxis,
            spatialEntityId: spatialEntity?.id ?? null,
            spatialMapId: spatialEntity?.mapId ?? null,
            origBoundsWorld: spatialEntity?.boundsWorld ?? null,
            lastBoundsWorld: null,
          };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
        const selectedTk = (docRef.current.tokens ?? []).find((tk) => tk.id === selectedId);
        if (selectedTk) {
          const tkFloor = selectedTk.floorLevel ?? 0;
          const tkPlaneY =
            tkFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], tkFloor) : undefined;
          const tkHit =
            tkPlaneY !== undefined ? (rt.screenToGround(px, py, tkPlaneY) ?? ground) : ground;
          rt.setActiveGizmoAxis(pickedGizmoAxis);
          onBeginEditBatchRef.current?.();
          dragRef.current = {
            kind: 'move-token',
            id: selectedTk.id,
            startGroundX: tkHit.x,
            startGroundZ: tkHit.z,
            origX: selectedTk.x,
            origY: selectedTk.y,
            planeY: tkPlaneY,
            axisLock: pickedGizmoAxis,
          };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }

      const picked = rt.pickCanonicalId(px, py);
      if (activeTool === 'eraser' && canEdit && picked) {
        const curDoc = docRef.current;
        if (curDoc.objects.some((o) => o.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_object', id: picked }), true);
          if (selectedId === picked) setSelectedId(null);
        } else if ((curDoc.tokens ?? []).some((tk) => tk.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_token', id: picked }), true);
          if (selectedId === picked) setSelectedId(null);
        } else if ((curDoc.doors ?? []).some((dr) => dr.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_door', id: picked }), true);
          if (selectedId === picked) setSelectedId(null);
        } else if (curDoc.strokes.some((s) => s.id === picked)) {
          onCommitDocRef.current(applyMapEdit(curDoc, { op: 'remove_stroke', id: picked }), true);
        }
        return;
      }

      if (picked) {
        const tokenHit = (docRef.current.tokens ?? []).find((tk) => tk.id === picked);
        if (tokenHit) {
          setSelectedId(tokenHit.id);
          if (canEdit && (activeTool === 'move' || activeTool === 'select')) {
            const tkFloor = tokenHit.floorLevel ?? 0;
            const tkPlaneY =
              tkFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], tkFloor) : undefined;
            const tkHit = tkPlaneY !== undefined ? (rt.screenToGround(px, py, tkPlaneY) ?? ground) : ground;
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'move-token',
              id: tokenHit.id,
              startGroundX: tkHit.x,
              startGroundZ: tkHit.z,
              origX: tokenHit.x,
              origY: tokenHit.y,
              planeY: tkPlaneY,
            };
            canvas.setPointerCapture(ev.pointerId);
          }
          return;
        }
        const doorHit = (docRef.current.doors ?? []).find((dr) => dr.id === picked);
        if (doorHit) {
          setSelectedId(doorHit.id);
          return;
        }
        const obj = docRef.current.objects.find((o) => o.id === picked);
        const spatialEntity = findSpatialEntityForFeature(picked);
        setSelectedId(picked);
        if (obj && canEdit) {
          if (activeTool === 'rotate') {
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'rotate-object',
              id: obj.id,
              startPx: px,
              origAngle: obj.angle ?? 0,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
          if (activeTool === 'scale') {
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'scale-object',
              id: obj.id,
              startPx: px,
              origSize: obj.size,
              origX: obj.x,
              origY: obj.y,
              spatialEntityId: spatialEntity?.id ?? null,
              spatialMapId: spatialEntity?.mapId ?? null,
              origBoundsWorld: spatialEntity?.boundsWorld ?? null,
              lastBoundsWorld: null,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
          if (activeTool === 'move' || activeTool === 'select') {
            const objFloor = obj.floorLevel ?? 0;
            const objPlaneY =
              objFloor !== 0 ? floorElevationY(docRef.current.floors ?? [], objFloor) : undefined;
            const objHit = objPlaneY !== undefined ? (rt.screenToGround(px, py, objPlaneY) ?? ground) : ground;
            onBeginEditBatchRef.current?.();
            dragRef.current = {
              kind: 'move-object',
              id: obj.id,
              startGroundX: objHit.x,
              startGroundZ: objHit.z,
              origX: obj.x,
              origY: obj.y,
              origSize: obj.size,
              planeY: objPlaneY,
              spatialEntityId: spatialEntity?.id ?? null,
              spatialMapId: spatialEntity?.mapId ?? null,
              origBoundsWorld: spatialEntity?.boundsWorld ?? null,
              lastBoundsWorld: null,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
        } else if (spatialEntity && canEdit) {
          // SCM M-1: Cross-map drag directly in Multi-Map World Space (e.g. dragging a house inside Dornhain)
          if (activeTool === 'scale') {
            dragRef.current = {
              kind: 'scale-spatial-entity',
              id: picked,
              spatialEntityId: spatialEntity.id,
              startPx: px,
              origBoundsWorld: spatialEntity.boundsWorld,
              lastBoundsWorld: null,
              moved: false,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
          if (activeTool === 'move' || activeTool === 'select') {
            dragRef.current = {
              kind: 'move-spatial-entity',
              id: picked,
              spatialEntityId: spatialEntity.id,
              startGroundX: ground.x,
              startGroundZ: ground.z,
              origBoundsWorld: spatialEntity.boundsWorld,
              lastBoundsWorld: null,
              moved: false,
            };
            canvas.setPointerCapture(ev.pointerId);
            return;
          }
        }
      } else {
        setSelectedId(null);
        dragRef.current = ev.shiftKey
          ? {
              kind: 'orbit',
              startPx: px,
              startPy: py,
              startYaw: cur.yawRad,
              startPitch: cur.pitchRad,
            }
          : {
              kind: 'pan',
              startPx: px,
              startPy: py,
              startX: cur.x,
              startZ: cur.z,
              span: cur.span,
              yawRad: cur.yawRad,
            };
        canvas.setPointerCapture(ev.pointerId);
      }
    },
    [
      activeTool,
      biomeId,
      biomeMaskId,
      biomeMaskRadius,
      biomeMaskStrength,
      biomeMode,
      biomeWidth,
      canEdit,
      findSpatialEntityForFeature,
      flattenPlateauRatio,
      prefabAngleDeg,
      prefabSeed,
      prefabVariantId,
      sculptMode,
      sculptRadius,
      sculptStrength,
      selectedId,
      selectedPrefabId,
      stampSize,
      tokenKind,
      tokenLabel,
      tokenRadius,
      tokenRefId,
      tokenSecret,
      fogRevealRadius,
    ],
  );

  const handlePointerMove = useCallback(
    (ev: ReactPointerEvent<HTMLCanvasElement>) => {
      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      if (!rt || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const ground = rt.screenToGround(px, py);
      const activeFloor = activeFloorLevelRef.current;
      const activeFloorPlaneY =
        activeFloor !== null && activeFloor !== 0
          ? floorElevationY(docRef.current.floors ?? [], activeFloor)
          : undefined;
      const hudGround =
        activeTool !== 'height' && activeFloorPlaneY !== undefined
          ? (rt.screenToGround(px, py, activeFloorPlaneY) ?? ground)
          : ground;
      if (hudGround) {
        setHudCoords(`X ${hudGround.x.toFixed(1)} · Z ${hudGround.z.toFixed(1)}`);
      }
      const drag = dragRef.current;
      if (!drag) {
        if (activeTool === 'stamp' && canEdit && hudGround) {
          const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
          const snapped = snapAtlasWorldPoint(
            hudGround.x,
            hudGround.z,
            DEFAULT_ATLAS_3D_GRID_STEP,
            effectiveSnap,
          );
          const snappedAngle = snapAtlasAngleDeg(
            prefabAngleDeg,
            DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
            effectiveSnap,
          );
          const activeDef = getAtlasPrefabById(selectedPrefabId);
          const previewRef = activeDef
            ? {
                prefabId: activeDef.id,
                prefabVersion: activeDef.version,
                variantId: prefabVariantId,
                seed: prefabSeed,
              }
            : null;
          const resolvedVar = previewRef ? resolveAtlasPrefabInstanceParams(previewRef) : null;
          const footprint2d = previewRef ? resolveAtlasPrefabFootprint2d(previewRef, stampSize) : null;
          rt.setPlacementPreview({
            x: snapped.x,
            z: snapped.y,
            ...(activeFloorPlaneY !== undefined ? { y: activeFloorPlaneY } : {}),
            radius: Math.max(8, stampSize * 28),
            angleDeg: snappedAngle,
            widthScale: resolvedVar?.widthScale ?? 1,
            ...(footprint2d ? { width: footprint2d.width, depth: footprint2d.depth } : {}),
          });
        } else if (activeTool === 'token' && canEdit && hudGround) {
          const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
          const snapped = snapAtlasWorldPoint(
            hudGround.x,
            hudGround.z,
            DEFAULT_ATLAS_3D_GRID_STEP,
            effectiveSnap,
          );
          rt.setPlacementPreview({
            x: snapped.x,
            z: snapped.y,
            ...(activeFloorPlaneY !== undefined ? { y: activeFloorPlaneY } : {}),
            radius: tokenRadius,
            angleDeg: 0,
            width: tokenRadius * 2,
            depth: tokenRadius * 2,
          });
        } else if (activeTool === 'fog' && canEdit && hudGround) {
          rt.setPlacementPreview({
            x: hudGround.x,
            z: hudGround.z,
            ...(activeFloorPlaneY !== undefined ? { y: activeFloorPlaneY } : {}),
            radius: fogRevealRadius,
            angleDeg: 0,
            width: fogRevealRadius * 1.4,
            depth: fogRevealRadius * 1.4,
          });
        } else {
          rt.setPlacementPreview(null);
        }
        const pickToolOk = activeToolRef.current === 'hand' || activeToolRef.current === 'select';
        const tcStats = rt.getTerraConaStats();
        const hasPickable =
          tcStats.visibleCities > 0 || tcStats.visibleSites > 0 || tcStats.customBuildingCount > 0;
        if (pickToolOk && terraConaEnabledRef.current && hasPickable) {
          const hit = rt.pickTerraConaBuildingAtScreen(px, py);
          const nextId = hit?.buildingId ?? null;
          if (nextId !== hoveredBuildingIdRef.current) {
            hoveredBuildingIdRef.current = nextId;
            setHoveredTerraConaBuilding(hit);
            rt.setTerraConaBuildingHighlight('hover', hit);
          }
        } else if (hoveredBuildingIdRef.current !== null) {
          hoveredBuildingIdRef.current = null;
          setHoveredTerraConaBuilding(null);
          rt.setTerraConaBuildingHighlight('hover', null);
        }
        return;
      }

      if (drag.kind === 'orbit') {
        const dx = px - drag.startPx;
        const dy = py - drag.startPy;
        const nextMode = cameraMode === 'ortho-topdown' ? 'diorama-oblique' : cameraMode;
        if (nextMode !== cameraMode) setCameraMode(nextMode);
        rt.setView(
          {
            mode: nextMode,
            yawRad: drag.startYaw - dx * 0.006,
            pitchRad: drag.startPitch + dy * 0.005,
          },
          false,
          { manualPitch: true },
        );
        return;
      }

      if (drag.kind === 'pan') {
        if (worldSceneGraphActiveRef.current) {
          focusSeqRef.current += 1;
          rt.setFocusTargetMapId(null);
          if (focusIntentRef.current) setFocusIntent(null);
        }
        const h = Math.max(1, canvas.clientHeight);
        const worldPerPx = (drag.span * 2) / h;
        const dx = (px - drag.startPx) * worldPerPx;
        const dy = (py - drag.startPy) * worldPerPx;
        const cos = Math.cos(drag.yawRad);
        const sin = Math.sin(drag.yawRad);
        rt.setView(
          {
            x: drag.startX - (dx * cos + dy * sin),
            z: drag.startZ - (-dx * sin + dy * cos),
          },
          false,
        );
        return;
      }

      // Defense-in-depth AuthZ guard: abort any mutating drag immediately if edit rights or GM view revoked mid-drag
      if (!canEditRef.current || isPlayerViewRef.current) {
        return;
      }

      const moveGround =
        (drag.kind === 'move-object' || drag.kind === 'move-token') && drag.planeY !== undefined
          ? rt.screenToGround(px, py, drag.planeY)
          : ground;
      if (drag.kind === 'move-token' && moveGround) {
        let rawX = drag.origX + (moveGround.x - drag.startGroundX);
        let rawY = drag.origY + (moveGround.z - drag.startGroundZ);
        if (drag.axisLock === 'x') rawY = drag.origY;
        else if (drag.axisLock === 'z') rawX = drag.origX;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(rawX, rawY, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const nx = drag.axisLock === 'z' ? drag.origX : snapped.x;
        const ny = drag.axisLock === 'x' ? drag.origY : snapped.y;
        onCommitDocRef.current(
          applyMapEdit(docRef.current, { op: 'move_token', id: drag.id, x: nx, y: ny }),
          false,
        );
        return;
      }
      if (drag.kind === 'move-object' && moveGround) {
        const mapNodes = spatialContainmentRef.current?.world.mapNodes;
        let rawX = drag.origX + (moveGround.x - drag.startGroundX);
        let rawY = drag.origY + (moveGround.z - drag.startGroundZ);
        if (worldSceneGraphActiveRef.current && mapNodes && drag.spatialMapId) {
          const curLocal = worldToLocal(mapNodes, drag.spatialMapId, {
            x: moveGround.x,
            y: moveGround.z,
          });
          const startLocal = worldToLocal(mapNodes, drag.spatialMapId, {
            x: drag.startGroundX,
            y: drag.startGroundZ,
          });
          if (!isAtlasWorldError(curLocal) && !isAtlasWorldError(startLocal)) {
            rawX = drag.origX + (curLocal.value.x - startLocal.value.x);
            rawY = drag.origY + (curLocal.value.y - startLocal.value.y);
          }
        }
        if (drag.axisLock === 'x') rawY = drag.origY;
        else if (drag.axisLock === 'z') rawX = drag.origX;
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const snapped = snapAtlasWorldPoint(rawX, rawY, DEFAULT_ATLAS_3D_GRID_STEP, effectiveSnap);
        const nx = drag.axisLock === 'z' ? drag.origX : snapped.x;
        const ny = drag.axisLock === 'x' ? drag.origY : snapped.y;
        onCommitDocRef.current(
          applyMapEdit(docRef.current, { op: 'move_object', id: drag.id, x: nx, y: ny }),
          false,
        );
        if (drag.spatialEntityId && drag.origBoundsWorld) {
          let nextBounds: SpatialBounds2D | null = null;
          if (worldSceneGraphActiveRef.current) {
            let dx = nx - drag.origX;
            let dz = ny - drag.origY;
            if (mapNodes && drag.spatialMapId) {
              const origWorld = localToWorld(mapNodes, drag.spatialMapId, {
                x: drag.origX,
                y: drag.origY,
              });
              const nextWorld = localToWorld(mapNodes, drag.spatialMapId, {
                x: nx,
                y: ny,
              });
              if (!isAtlasWorldError(origWorld) && !isAtlasWorldError(nextWorld)) {
                dx = nextWorld.value.x - origWorld.value.x;
                dz = nextWorld.value.y - origWorld.value.y;
              }
            }
            nextBounds = {
              minX: drag.origBoundsWorld.minX + dx,
              minY: drag.origBoundsWorld.minY + dz,
              maxX: drag.origBoundsWorld.maxX + dx,
              maxY: drag.origBoundsWorld.maxY + dz,
            };
          } else if (mapNodes && drag.spatialMapId) {
            const half = Math.max(4, (drag.origSize || 0.5) * 18);
            // Project all four local corners so rotated child anchor chains never collapse an axis.
            const localCorners = [
              { x: nx - half, y: ny - half },
              { x: nx + half, y: ny - half },
              { x: nx + half, y: ny + half },
              { x: nx - half, y: ny + half },
            ] as const;
            let minX = Number.POSITIVE_INFINITY;
            let minY = Number.POSITIVE_INFINITY;
            let maxX = Number.NEGATIVE_INFINITY;
            let maxY = Number.NEGATIVE_INFINITY;
            let allProjected = true;
            for (const c of localCorners) {
              const projected = localToWorld(mapNodes, drag.spatialMapId, c);
              if (isAtlasWorldError(projected)) {
                allProjected = false;
                break;
              }
              if (projected.value.x < minX) minX = projected.value.x;
              if (projected.value.x > maxX) maxX = projected.value.x;
              if (projected.value.y < minY) minY = projected.value.y;
              if (projected.value.y > maxY) maxY = projected.value.y;
            }
            if (allProjected) {
              nextBounds = { minX, minY, maxX, maxY };
            }
          }
          drag.lastBoundsWorld = nextBounds;
          updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        }
        return;
      }

      if (drag.kind === 'move-terra-cona-building') {
        const curPt = rt.screenToGround(px, py, drag.planeY);
        if (curPt) {
          const startW = rt.terraConaCanvasPointToWorld(drag.startCanvasX, drag.startCanvasZ);
          const curW = rt.terraConaCanvasPointToWorld(curPt.x, curPt.z);
          const dx = drag.axisLock === 'z' ? 0 : curW.x - startW.x;
          const dz = drag.axisLock === 'x' ? 0 : curW.z - startW.z;
          const curHit = selectedTerraConaBuildingRef.current;
          if (curHit && curHit.buildingId === drag.buildingId) {
            handleUpdateTerraConaBuildingRef.current(
              curHit,
              {
                x: drag.origWorldX + dx,
                z: drag.origWorldZ + dz,
              },
              false,
            );
          }
        }
        return;
      }

      if (drag.kind === 'move-spatial-entity' && ground) {
        const dx = ground.x - drag.startGroundX;
        const dz = ground.z - drag.startGroundZ;
        if (Math.hypot(dx, dz) > 1e-4) drag.moved = true;
        const nextBounds: SpatialBounds2D = {
          minX: drag.origBoundsWorld.minX + dx,
          minY: drag.origBoundsWorld.minY + dz,
          maxX: drag.origBoundsWorld.maxX + dx,
          maxY: drag.origBoundsWorld.maxY + dz,
        };
        drag.lastBoundsWorld = nextBounds;
        updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        return;
      }

      if (drag.kind === 'rotate-object') {
        const effectiveSnap = ev.shiftKey ? !snapEnabledRef.current : snapEnabledRef.current;
        const nextAngle = snapAtlasAngleDeg(
          drag.origAngle + (px - drag.startPx) * 0.8,
          DEFAULT_ATLAS_3D_ANGLE_STEP_DEG,
          effectiveSnap,
        );
        onCommitDocRef.current(
          applyMapEdit(docRef.current, {
            op: 'transform_object',
            id: drag.id,
            patch: { angle: nextAngle },
          }),
          false,
        );
        return;
      }

      if (drag.kind === 'scale-object') {
        const nextSize = Math.round(clamp(drag.origSize * (1 + (px - drag.startPx) / 140), 0.15, 6) * 100) / 100;
        onCommitDocRef.current(
          applyMapEdit(docRef.current, {
            op: 'transform_object',
            id: drag.id,
            patch: { size: nextSize },
          }),
          false,
        );
        if (drag.spatialEntityId && drag.origBoundsWorld) {
          const factor = nextSize / Math.max(0.05, drag.origSize);
          const cx = (drag.origBoundsWorld.minX + drag.origBoundsWorld.maxX) / 2;
          const cy = (drag.origBoundsWorld.minY + drag.origBoundsWorld.maxY) / 2;
          const halfW = ((drag.origBoundsWorld.maxX - drag.origBoundsWorld.minX) / 2) * factor;
          const halfH = ((drag.origBoundsWorld.maxY - drag.origBoundsWorld.minY) / 2) * factor;
          const nextBounds: SpatialBounds2D = {
            minX: cx - halfW,
            minY: cy - halfH,
            maxX: cx + halfW,
            maxY: cy + halfH,
          };
          drag.lastBoundsWorld = nextBounds;
          updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        }
        return;
      }

      if (drag.kind === 'scale-spatial-entity') {
        const factor = clamp(1 + (px - drag.startPx) / 140, 0.25, 5);
        if (Math.abs(factor - 1) > 1e-3) drag.moved = true;
        const cx = (drag.origBoundsWorld.minX + drag.origBoundsWorld.maxX) / 2;
        const cy = (drag.origBoundsWorld.minY + drag.origBoundsWorld.maxY) / 2;
        const halfW = ((drag.origBoundsWorld.maxX - drag.origBoundsWorld.minX) / 2) * factor;
        const halfH = ((drag.origBoundsWorld.maxY - drag.origBoundsWorld.minY) / 2) * factor;
        const nextBounds: SpatialBounds2D = {
          minX: cx - halfW,
          minY: cy - halfH,
          maxX: cx + halfW,
          maxY: cy + halfH,
        };
        drag.lastBoundsWorld = nextBounds;
        updateDragBreachIndicator(drag.spatialEntityId, nextBounds);
        return;
      }

      if (drag.kind === 'height') {
        const isTerraConaWorld = terraConaEnabledRef.current && mapScaleRef.current === 'world';
        const sculptGround = ground ?? (isTerraConaWorld ? rt.screenToGround(px, py, 0) : null);
        if (!sculptGround) return;
        const effectiveRadius = isTerraConaWorld ? sculptRadius : Math.min(180, sculptRadius);
        const op: AtlasTerrainSculptMode = ev.shiftKey ? 'lower' : sculptMode;
        const next = applyAtlasTerrainSculptDab(docRef.current, {
          x: sculptGround.x,
          y: sculptGround.z,
          radius: effectiveRadius,
          strength: op === 'flatten' ? sculptStrength : sculptStrength * 0.45,
          op,
          ...(isTerraConaWorld
            ? {
              defaultHeightfield: emptyTerraConaDeltaHeightfield(),
              baseElevationSampler: sampleTerraConaBaseElevation,
            }
            : {}),
          ...(op === 'flatten'
            ? {
              targetHeight: drag.targetHeight,
              plateauRatio: flattenPlateauRatio,
            }
            : {}),
        });
        docRef.current = next;
        onCommitDocRef.current(next, false);
        return;
      }

      if (drag.kind === 'biome' && drag.subMode === 'mask') {
        const isTerraConaWorld = terraConaEnabledRef.current && mapScaleRef.current === 'world';
        const biomeGroundMask = ground ?? (isTerraConaWorld ? rt.screenToGround(px, py, 0) : null);
        if (!biomeGroundMask) return;
        const effectiveBiomeRadius = isTerraConaWorld
          ? biomeMaskRadius
          : Math.min(180, biomeMaskRadius);
        const next = applyMapEdit(docRef.current, {
          op: 'paint_biome_mask',
          brush: {
            x: biomeGroundMask.x,
            y: biomeGroundMask.z,
            radius: effectiveBiomeRadius,
            strength: biomeMaskStrength * 0.55,
            biome: biomeMaskId,
            ...(isTerraConaWorld ? { defaultHeightfield: emptyTerraConaDeltaHeightfield() } : {}),
          },
        });
        docRef.current = next;
        onCommitDocRef.current(next, false);
        return;
      }

      const biomeGround =
        drag.kind === 'biome' && drag.subMode === 'stroke' && drag.planeY !== undefined
          ? rt.screenToGround(px, py, drag.planeY)
          : ground;
      if (drag.kind === 'biome' && drag.subMode === 'stroke' && drag.strokeId && biomeGround) {
        const curDoc = docRef.current;
        const target = curDoc.strokes.find((s) => s.id === drag.strokeId);
        if (!target) return;
        const last = target.points[target.points.length - 1];
        if (last && Math.hypot(biomeGround.x - last[0], biomeGround.z - last[1]) < 6) return;
        const nextStrokes = curDoc.strokes.map((s) =>
          s.id === drag.strokeId
            ? {
              ...s,
              points: [
                ...s.points,
                [
                  Math.round(biomeGround.x * 10) / 10,
                  Math.round(biomeGround.z * 10) / 10,
                ] as const,
              ],
            }
            : s,
        );
        onCommitDocRef.current({ ...curDoc, strokes: nextStrokes, demoSeed: false }, false);
      }
    },
    [
      activeTool,
      biomeMaskId,
      biomeMaskRadius,
      biomeMaskStrength,
      cameraMode,
      canEdit,
      flattenPlateauRatio,
      prefabAngleDeg,
      prefabSeed,
      prefabVariantId,
      sculptMode,
      sculptRadius,
      sculptStrength,
      selectedPrefabId,
      stampSize,
      updateDragBreachIndicator,
    ],
  );

  const handlePointerUp = useCallback((ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setDragBoundaryBreach(null);
    runtimeRef.current?.setActiveGizmoAxis(null);

    // SCM M-1: Cross-map drag (move/scale) routed through SCM pipeline at drag-end
    if (drag.kind === 'move-spatial-entity' || drag.kind === 'scale-spatial-entity') {
      if (drag.moved && drag.lastBoundsWorld) {
        dispatchSpatialIntentRef.current({
          kind: 'resize_or_move',
          entityId: drag.spatialEntityId,
          nextBoundsWorld: drag.lastBoundsWorld,
        });
      }
      dragRef.current = null;
      try {
        canvasRef.current?.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      return;
    }

    // SCM M-1: Local object move/scale — fast direct commit if within bounds;
    // route through SCM pipeline (confirm dialog + auto-grow) ONLY if boundary breached!
    if (
      (drag.kind === 'move-object' || drag.kind === 'scale-object') &&
      drag.spatialEntityId &&
      drag.lastBoundsWorld &&
      spatialContainmentRef.current
    ) {
      const check = checkContainment(
        spatialContainmentRef.current.world,
        drag.spatialEntityId,
        drag.lastBoundsWorld,
      );
      if (!check.fits) {
        onCancelEditBatchRef.current?.();
        dispatchSpatialIntentRef.current({
          kind: 'resize_or_move',
          entityId: drag.spatialEntityId,
          nextBoundsWorld: drag.lastBoundsWorld,
        });
        dragRef.current = null;
        try {
          canvasRef.current?.releasePointerCapture(ev.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }
    }

    const isEditDrag =
      drag.kind === 'move-object' ||
      drag.kind === 'move-token' ||
      drag.kind === 'move-terra-cona-building' ||
      drag.kind === 'rotate-object' ||
      drag.kind === 'scale-object' ||
      drag.kind === 'height' ||
      drag.kind === 'biome';
    if (isEditDrag && canEditRef.current && !isPlayerViewRef.current) {
      if (
        drag.kind === 'biome' &&
        drag.subMode === 'stroke' &&
        drag.strokeId &&
        conformRoadOnPaint &&
        docRef.current.heightfield &&
        !docRef.current.heightfield.biomeOnly &&
        !docRef.current.heightfield.deltaMode
      ) {
        const finishedStroke = docRef.current.strokes.find((s) => s.id === drag.strokeId);
        if (finishedStroke && isAtlasConformableRoadStroke(finishedStroke)) {
          const graded = applyMapEdit(docRef.current, {
            op: 'conform_path_slope',
            points: finishedStroke.points,
            width: finishedStroke.width,
          });
          if (graded !== docRef.current) {
            docRef.current = graded;
            onCommitDocRef.current(graded, false);
          }
        }
      }
      if (onCommitEditBatchRef.current) {
        onCommitEditBatchRef.current();
      } else {
        onCommitDocRef.current(docRef.current, true);
      }
    }
    const clickDown = terraConaClickDownRef.current;
    terraConaClickDownRef.current = null;
    if (
      clickDown &&
      clickDown.pointerId === ev.pointerId &&
      drag.kind === 'pan' &&
      terraConaEnabledRef.current
    ) {
      const rt = runtimeRef.current;
      const canvas = canvasRef.current;
      if (rt && canvas) {
        const rect = canvas.getBoundingClientRect();
        const px = ev.clientX - rect.left;
        const py = ev.clientY - rect.top;
        if (Math.hypot(px - clickDown.px, py - clickDown.py) <= 12) {
          const activePlaceAsset = placingAssetIdRef.current;
          const activeMoveId = movingBuildingIdRef.current;
          if (activePlaceAsset && canEditRef.current && !isPlayerViewRef.current) {
            const pt = rt.pickWorldPointAtScreen(px, py);
            if (pt) {
              const worldPt = rt.terraConaCanvasPointToWorld(pt.x, pt.z);
              handlePlaceCustomTerraConaBuildingRef.current(activePlaceAsset, worldPt.x, worldPt.z);
            }
          } else if (activeMoveId && canEditRef.current && !isPlayerViewRef.current) {
            const pt = rt.pickWorldPointAtScreen(px, py);
            const cur = selectedTerraConaBuildingRef.current;
            if (pt && cur && cur.buildingId === activeMoveId) {
              const worldPt = rt.terraConaCanvasPointToWorld(pt.x, pt.z);
              handleUpdateTerraConaBuildingRef.current(cur, { x: worldPt.x, z: worldPt.z });
              setMovingBuildingId(null);
            }
          } else {
            const rawHit = rt.pickTerraConaBuildingAtScreen(px, py);
            const hit = sanitizeTerraConaHitForView(rawHit, canEditRef.current && !isPlayerViewRef.current);
            userSelectionSeqRef.current += 1;
            if (hit) setSelectedId(null);
            setSelectedTerraConaBuilding(hit);
            setMovingBuildingId(null);
            rt.setTerraConaBuildingHighlight('selected', hit);
            if (hit) {
              openToolsForBuildingInspectorRef.current();
            }
          }
        }
      }
    }
    dragRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
  }, [conformRoadOnPaint, sanitizeTerraConaHitForView]);

  const handlePointerCancel = useCallback((ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setDragBoundaryBreach(null);
    runtimeRef.current?.setActiveGizmoAxis(null);
    if (
      drag.kind === 'move-terra-cona-building' ||
      drag.kind === 'move-object' ||
      drag.kind === 'move-token' ||
      drag.kind === 'rotate-object' ||
      drag.kind === 'scale-object' ||
      drag.kind === 'height' ||
      drag.kind === 'biome'
    ) {
      onCancelEditBatchRef.current?.();
    }
    terraConaClickDownRef.current = null;
    dragRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
  }, []);

  const isFloorVisible = useCallback(
    (lvl: number): boolean => {
      if (activeFloorLevel === null) return true;
      if (activeFloorLevel >= 0) return lvl >= 0 && lvl <= activeFloorLevel;
      return lvl === activeFloorLevel;
    },
    [activeFloorLevel],
  );

  const visibleObjects = useMemo(
    () =>
      activeFloorLevel === null
        ? doc.objects
        : doc.objects.filter((o) => isFloorVisible(o.floorLevel ?? 0)),
    [activeFloorLevel, doc.objects, isFloorVisible],
  );

  const selectedObject = useMemo(
    () => (selectedId ? visibleObjects.find((o) => o.id === selectedId) ?? null : null),
    [selectedId, visibleObjects],
  );

  const visibleTokens = useMemo<readonly UnifiedCanvasToken[]>(
    () =>
      activeFloorLevel === null
        ? (doc.tokens ?? [])
        : (doc.tokens ?? []).filter((tk) => isFloorVisible(tk.floorLevel ?? 0)),
    [activeFloorLevel, doc.tokens, isFloorVisible],
  );

  const selectedToken = useMemo<UnifiedCanvasToken | null>(
    () => (selectedId ? visibleTokens.find((tk) => tk.id === selectedId) ?? null : null),
    [selectedId, visibleTokens],
  );

  useEffect(() => {
    setTokenLabelDraft(selectedToken?.label ?? '');
  }, [selectedToken?.id, selectedToken?.label]);

  const selectedDoor = useMemo(() => {
    if (!selectedId) return null;
    const dr = (doc.doors ?? []).find((d) => d.id === selectedId);
    if (!dr) return null;
    if (activeFloorLevel === null) return dr;
    const parentWall = doc.walls.find((w) => w.id === dr.wallId);
    const fl = dr.floorLevel ?? parentWall?.floorLevel ?? 0;
    return isFloorVisible(fl) ? dr : null;
  }, [activeFloorLevel, doc.doors, doc.walls, isFloorVisible, selectedId]);

  const filteredPrefabs = useMemo(
    () => searchAtlasPrefabs(prefabSearch, prefabCategory),
    [prefabCategory, prefabSearch],
  );

  const activePrefabDef = useMemo(
    () => getAtlasPrefabById(selectedPrefabId) ?? ATLAS_PREFAB_CATALOG[0]!,
    [selectedPrefabId],
  );

  const selectedPrefabDef = useMemo(
    () => (selectedObject?.prefab ? getAtlasPrefabById(selectedObject.prefab.prefabId) : null),
    [selectedObject],
  );

  const selectedPrefabResolved = useMemo(
    () => (selectedObject?.prefab ? resolveAtlasPrefabInstanceParams(selectedObject.prefab) : null),
    [selectedObject],
  );

  useEffect(() => {
    if ((activeTool !== 'stamp' && activeTool !== 'token' && activeTool !== 'fog') || !canEdit) {
      runtimeRef.current?.setPlacementPreview(null);
    }
  }, [activeTool, canEdit]);

  const inspectorBatchRef = useRef(false);

  const filteredTokens = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    if (!q) return visibleTokens.slice(0, 24);
    return visibleTokens
      .filter(
        (tk) =>
          tk.id.toLowerCase().includes(q) ||
          tk.label.toLowerCase().includes(q) ||
          tk.kind.toLowerCase().includes(q) ||
          Boolean(tk.refId && tk.refId.toLowerCase().includes(q)),
      )
      .slice(0, 40);
  }, [featureQuery, visibleTokens]);

  const filteredObjects = useMemo(() => {
    const q = featureQuery.trim().toLowerCase();
    if (!q) return visibleObjects.slice(0, 24);
    return visibleObjects
      .filter((o) => {
        const prefabLabel = o.prefab ? getAtlasPrefabById(o.prefab.prefabId)?.labelDe : undefined;
        return (
          o.id.toLowerCase().includes(q) ||
          o.type.toLowerCase().includes(q) ||
          Boolean(prefabLabel && prefabLabel.toLowerCase().includes(q)) ||
          Boolean(o.prefab && o.prefab.prefabId.toLowerCase().includes(q))
        );
      })
      .slice(0, 40);
  }, [featureQuery, visibleObjects]);

  const toggleLayer = useCallback(
    (layerId: UnifiedCanvasLayerId, checked: boolean) => {
      onCommitDoc(
        {
          ...doc,
          layers: { ...doc.layers, [layerId]: checked },
        },
        true,
      );
    },
    [doc, onCommitDoc],
  );

  const renderNavBranch = (parentId: string, depth: number): ReactNode => {
    if (!externalNav) return null;
    const childIds = externalNav.childrenByParentId[parentId] ?? [];
    if (childIds.length === 0) return null;
    const byId = new Map<string, AtlasWebglNavNode>(externalNav.nodes.map((n) => [n.id, n]));
    const q = navSearch.trim().toLowerCase();
    return childIds.map((cid) => {
      const node = byId.get(cid);
      if (!node) return null;
      const matches = !q || node.label.toLowerCase().includes(q) || node.sub.toLowerCase().includes(q);
      const branch = renderNavBranch(node.id, depth + 1);
      if (!matches && !branch) return null;
      const isZoomActive = zoomLayerState.activePlaceId === node.id;
      const isZoomAncestor = !isZoomActive && zoomAncestorPlaceSet.has(node.id);
      const isFocusRequested = Boolean(
        focusIntent && focusIntent.phase === 'flying' && focusIntent.targetPlaceId === node.id,
      );
      const active = isZoomActive || (!zoomActiveMapId && activePlaceId === node.id);
      const addSpec = NEXT_CHILD_KIND[node.kind];
      const worldMapMeta =
        worldSceneGraph && node.primaryMapId
          ? worldSceneGraph.maps.find((m) => m.id === node.primaryMapId)
          : undefined;
      const isUnlocatedInWorld = Boolean(
        worldSceneGraph &&
        node.primaryMapId &&
        worldMapMeta &&
        (worldMapMeta.status === 'unlocated' ||
          (worldMapMeta.parentAnchor === null &&
            node.primaryMapId !== externalNav.worldPrimaryMapId)),
      );
      return (
        <div key={node.id} className="space-y-0.5">
          {matches ? (
            <div className="flex items-center gap-1" style={{ paddingLeft: `${depth * 10}px` }}>
              <button
                type="button"
                data-atlas-nav-node={node.id}
                data-atlas-nav-unlocated={isUnlocatedInWorld ? 'true' : undefined}
                data-atlas-zoom-active={isZoomActive ? 'true' : undefined}
                data-atlas-zoom-ancestor={isZoomAncestor ? 'true' : undefined}
                aria-current={active ? 'location' : undefined}
                className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-left text-xs ${active
                  ? 'border-[#0E7490] bg-[#0E7490] text-white font-bold shadow-sm transition-none dark:border-primary dark:bg-primary dark:text-primary-foreground'
                  : isFocusRequested
                    ? 'border-accent bg-accent/15 text-foreground font-semibold transition-colors'
                    : isZoomAncestor
                      ? 'border-primary/45 bg-primary/10 text-foreground font-medium transition-colors hover:border-accent'
                      : 'border-transparent text-foreground transition-colors hover:border-accent hover:bg-muted/70'
                  }`}
                onClick={() =>
                  focusNodeInWorld({
                    placeId: node.id,
                    mapId: node.primaryMapId,
                    labelDe: node.label,
                    worldRoot: false,
                    kind: node.kind,
                    sub: node.sub,
                  })
                }
              >
                <MapPin className="size-3.5 shrink-0" weight={active ? 'fill' : 'regular'} aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  <span className="block truncate">{node.label}</span>
                  <span
                    className={`block truncate text-[10px] ${active ? 'font-medium text-white dark:text-primary-foreground' : 'text-muted-foreground'
                      }`}
                  >
                    {isUnlocatedInWorld ? `${node.sub} · Unverortet` : node.sub}
                  </span>
                </span>
              </button>
              {canEdit && node.primaryMapId ? (
                <button
                  type="button"
                  data-atlas-edit-map={node.primaryMapId}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-accent hover:text-accent"
                  title={`${node.label} bearbeiten`}
                  aria-label={`${node.label} bearbeiten`}
                  onClick={() => openMapForEditing(node.primaryMapId!, node.id)}
                >
                  <PencilSimple className="size-4" aria-hidden />
                </button>
              ) : null}
              {canEdit && onNavAdd && addSpec ? (
                <button
                  type="button"
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-accent hover:text-accent"
                  title={`${addSpec.label} unter ${node.label} anlegen`}
                  aria-label={`${addSpec.label} anlegen`}
                  onClick={() => onNavAdd({ uiKind: addSpec.uiKind, parentId: node.id })}
                >
                  <Plus className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>
          ) : null}
          {branch}
        </div>
      );
    });
  };

  return (
    <div
      className="@container/atlas-stage relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-[#10252f]"
      data-atlas-three-workstation
      data-atlas-ready={ready ? 'true' : undefined}
      data-atlas-surface-ready={ready ? 'true' : undefined}
      data-atlas-chrome-ready={ready ? 'true' : undefined}
    >
      {/* 100% Full-Bleed Three.js Spatial Stage (canvas + map pin overlay share unified wheel/pinch input) */}
      <div ref={stageRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className={`block h-full w-full touch-none ${hoveredTerraConaBuilding
            ? 'cursor-pointer'
            : activeTool === 'hand'
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
            }`}
          aria-label="Interaktive Three.js 3D-Weltkarte"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={(ev) => {
            const rt = runtimeRef.current;
            const canvas = canvasRef.current;
            const pickToolOk = activeToolRef.current === 'hand' || activeToolRef.current === 'select';
            if (!rt || !canvas || !pickToolOk || !terraConaEnabledRef.current || !onEnterTerraConaBuildingRef.current) return;
            const rect = canvas.getBoundingClientRect();
            const rawHit = rt.pickTerraConaBuildingAtScreen(
              ev.clientX - rect.left,
              ev.clientY - rect.top,
            );
            if (!rawHit) return;
            const allowGm = canEditRef.current && !isPlayerViewRef.current;
            const hit = sanitizeTerraConaHitForView(rawHit, allowGm)!;
            userSelectionSeqRef.current += 1;
            setSelectedId(null);
            setSelectedTerraConaBuilding(hit);
            rt.setTerraConaBuildingHighlight('selected', hit);
            if (isPlayerViewRef.current && hit.interiorSecretForPlayers === true) return;
            onEnterTerraConaBuildingRef.current(hit);
          }}
          onPointerLeave={() => {
            runtimeRef.current?.setPlacementPreview(null);
            if (hoveredBuildingIdRef.current !== null) {
              hoveredBuildingIdRef.current = null;
              setHoveredTerraConaBuilding(null);
              runtimeRef.current?.setTerraConaBuildingHighlight('hover', null);
            }
          }}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerCancel}
        />

      {/* Google-Maps Hierarchical Zoom-Tier Progressive Pin Labels + Smart 2D Collision Declutter */}
      {(() => {
        if (terraConaEnabled && mapScale === 'world') {
          const rt = runtimeRef.current;
          if (!rt) return null;
          const isPolitical = terraConaMapStyle === 'political';
          const eligible = filterVisibleTerraConaMapLabels(
            canonicalTerraConaLabels,
            doc.terraConaEdits ?? null,
            isPlayerView || !canEdit,
          )
            .map((label) => ({
              label,
              vis: resolveTerraConaLabelVisibility(label.kind, hudSpan),
            }))
            .filter((entry) => entry.vis.visible);
          if (eligible.length === 0) return null;
          const projected = rt.projectWorldPoints(
            eligible.map((entry) => ({ id: entry.label.id, x: entry.label.x, z: entry.label.z })),
          );
          const projById = new Map(projected.map((p) => [p.id, p]));
          const placed = eligible
            .map(({ label, vis }) => {
              const p = projById.get(label.id);
              if (!p || !p.visible) return null;
              const estW =
                label.kind === 'state'
                  ? Math.max(58, label.text.length * 8.2)
                  : label.kind === 'capital'
                    ? Math.max(54, label.text.length * 7.2 + 16)
                    : Math.max(60, label.text.length * 6.2);
              const estH = label.kind === 'state' ? 20 : 18;
              return { label, vis, x: p.left, y: p.top, w: estW, h: estH };
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

          // Gentle collision nudge only — NEVER drops a canonical realm, capital, or geography label!
          const priority = (kind: string): number =>
            kind === 'capital' ? 3 : kind === 'state' ? 2 : kind === 'geography' ? 1 : 0;
          for (let iter = 0; iter < 5; iter += 1) {
            let moved = false;
            for (let i = 0; i < placed.length; i += 1) {
              for (let j = i + 1; j < placed.length; j += 1) {
                const a = placed[i]!;
                const b = placed[j]!;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const ox = (a.w + b.w) * 0.48 - Math.abs(dx);
                const oy = (a.h + b.h) * 0.56 - Math.abs(dy);
                if (ox > 0 && oy > 0) {
                  moved = true;
                  const dir = dy >= 0 ? 1 : -1;
                  const pa = priority(a.label.kind);
                  const pb = priority(b.label.kind);
                  if (pa > pb) {
                    b.y += dir * oy;
                  } else if (pb > pa) {
                    a.y -= dir * oy;
                  } else {
                    a.y -= dir * oy * 0.52;
                    b.y += dir * oy * 0.52;
                  }
                }
              }
            }
            if (!moved) break;
          }

          return (
            <div
              className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
              data-terra-cona-label-layer={terraConaMapStyle}
            >
              {placed.map(({ label, vis, x, y }) => {
                const textClass =
                  label.kind === 'state'
                    ? isPolitical
                      ? 'text-[11px] font-bold uppercase tracking-[0.11em] text-slate-900 [text-shadow:0_1px_2px_rgba(255,255,255,0.95),0_0_5px_rgba(255,255,255,0.9)]'
                      : 'text-[11px] font-bold uppercase tracking-[0.11em] text-white [text-shadow:0_1px_3px_rgba(15,23,42,0.96),0_0_8px_rgba(15,23,42,0.88)]'
                    : label.kind === 'capital'
                      ? isPolitical
                        ? 'text-[11px] font-semibold text-slate-950 [text-shadow:0_1px_2px_rgba(255,255,255,0.95),0_0_5px_rgba(255,255,255,0.9)]'
                        : 'text-[11px] font-semibold text-cyan-50 [text-shadow:0_1px_3px_rgba(15,23,42,0.98),0_0_7px_rgba(15,23,42,0.9)]'
                      : label.kind === 'geography'
                        ? isPolitical
                          ? 'text-[10px] font-medium italic tracking-wide text-sky-900/90 [text-shadow:0_1px_2px_rgba(255,255,255,0.95),0_0_4px_rgba(255,255,255,0.9)]'
                          : 'text-[10px] font-medium italic tracking-wide text-sky-100/90 [text-shadow:0_1px_3px_rgba(15,23,42,0.96),0_0_6px_rgba(15,23,42,0.88)]'
                        : isPolitical
                          ? 'text-[10px] font-medium text-slate-800 [text-shadow:0_1px_2px_rgba(255,255,255,0.95)]'
                          : 'text-[10px] font-medium text-amber-100 [text-shadow:0_1px_3px_rgba(15,23,42,0.96)]';

                return (
                  <button
                    key={label.id}
                    type="button"
                    data-terra-cona-label={label.text}
                    data-terra-cona-label-kind={label.kind}
                    tabIndex={activeTool === 'hand' ? 0 : -1}
                    aria-hidden={activeTool !== 'hand'}
                    className={`${activeTool === 'hand' ? 'pointer-events-auto' : 'pointer-events-none'} group absolute inline-flex min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-1 whitespace-nowrap bg-transparent px-1.5 py-0.5 transition-opacity duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                    style={{
                      left: Math.round(x),
                      top: Math.round(y),
                      opacity: activeTool === 'hand' ? vis.opacity : vis.opacity * 0.5,
                    }}
                    onClick={() => {
                      const targetSpan =
                        label.kind === 'state'
                          ? 240
                          : label.kind === 'capital'
                            ? 85
                            : label.kind === 'geography'
                              ? 220
                              : 60;
                      runtimeRef.current?.setView(
                        { x: label.x, z: label.z, span: targetSpan },
                        true,
                      );
                    }}
                  >
                    {vis.showDot ? (
                      <span
                        className={`size-2 shrink-0 rounded-full border shadow-sm ${
                          label.kind === 'capital'
                            ? isPolitical
                              ? 'border-white bg-slate-900 group-hover:bg-accent'
                              : 'border-slate-950 bg-primary group-hover:bg-accent'
                            : 'border-slate-950 bg-accent'
                        }`}
                        aria-hidden
                      />
                    ) : null}
                    <span className={`${textClass} group-hover:text-accent`}>{label.text}</span>
                  </button>
                );
              })}
            </div>
          );
        }

        const isWorldMode = Boolean(worldSceneGraph && worldSceneGraph.maps.length > 0);
        const focusedPlaceId =
          focusIntent?.targetPlaceId ?? zoomLayerState.activePlaceId ?? activePlaceId;
        const visibleEntries = projectedPins
          .filter((p) => p.visible)
          .map((pin) => ({
            pin,
            pres: computeAtlasPinZoomPresentation(pin, hudSpan, mapScale, {
              activePlaceId: zoomLayerState.activePlaceId ?? activePlaceId,
              totalPins: mapPins.length,
              isWorldSceneGraph: isWorldMode,
              projectedSpanPx: pin.projectedSpanPx,
              isFocused: Boolean(focusedPlaceId && focusedPlaceId === pin.id),
            }),
          }))
          .filter((entry) => entry.pres.visible)
          // Hard density cap — Maps never dumps a sticker wall of equal-weight names.
          .sort((a, b) => {
            if (Boolean(a.pres.locked) !== Boolean(b.pres.locked)) {
              return a.pres.locked ? -1 : 1;
            }
            if (a.pres.tier !== b.pres.tier) return a.pres.tier - b.pres.tier;
            if (b.pres.opacity !== a.pres.opacity) return b.pres.opacity - a.pres.opacity;
            return (b.pin.projectedSpanPx ?? 0) - (a.pin.projectedSpanPx ?? 0);
          })
          // Maps-quiet OUT: a handful of state names, not a sticker wall.
          .slice(0, hudSpan >= 820 ? 5 : hudSpan >= 340 ? 9 : 10);

        if (visibleEntries.length === 0) return null;

        const placed = visibleEntries.map(({ pin, pres }) => {
          const scaleFactor = Number.isFinite(pres.scale) ? Math.max(0.5, pres.scale) : 1;
          const rawW = !pres.showText
            ? 44
            : pres.tier === 1
              ? Math.min(220, Math.max(122, pin.label.length * 7.8 + 50))
              : pres.tier === 2
                ? Math.min(220, Math.max(106, pin.label.length * 7 + 44))
                : Math.min(220, Math.max(92, pin.label.length * 6.4 + 34));
          const rawH = !pres.showText ? 44 : pres.tier === 1 ? 38 : pres.tier === 2 ? 32 : 28;
          return {
            pin,
            pres,
            locked: Boolean(pres.locked),
            x: pin.left,
            y: pin.top - (pres.tier === 1 ? 22 : pres.tier === 2 ? 16 : 12),
            w: rawW * scaleFactor,
            h: rawH * scaleFactor,
          };
        });

        const stageW = stageSize.w;
        const stageH = stageSize.h;
        const topClear = stageW > 0 && stageW < 896 ? 116 : 68;
        const botClear = stageW > 0 && stageW < 640 ? 118 : 78;
        const clampPlaced = (entry: (typeof placed)[number]): void => {
          if (stageW > 48) {
            if (!Number.isFinite(entry.x)) entry.x = stageW * 0.5;
            if (entry.w >= stageW - 24) {
              entry.x = stageW * 0.5;
            } else {
              const minX = 12 + entry.w * 0.5;
              const maxX = stageW - 12 - entry.w * 0.5;
              entry.x = Math.min(maxX, Math.max(minX, entry.x));
            }
          }
          if (stageH > topClear + botClear + 16) {
            if (!Number.isFinite(entry.y)) entry.y = stageH * 0.5;
            if (entry.h >= stageH - topClear - botClear) {
              entry.y = (topClear + (stageH - botClear)) * 0.5;
            } else {
              const minY = topClear + entry.h * 0.5;
              const maxY = stageH - botClear - entry.h * 0.5;
              entry.y = Math.min(maxY, Math.max(minY, entry.y));
            }
          }
        };

        for (const entry of placed) clampPlaced(entry);
        for (let iter = 0; iter < 12; iter += 1) {
          let moved = false;
          for (let i = 0; i < placed.length; i += 1) {
            for (let j = i + 1; j < placed.length; j += 1) {
              const a = placed[i]!;
              const b = placed[j]!;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const overlapX = (a.w + b.w) * 0.5 + 8 - Math.abs(dx);
              const overlapY = (a.h + b.h) * 0.5 + 6 - Math.abs(dy);
              if (overlapX > 0 && overlapY > 0) {
                moved = true;
                const aFixed = a.locked && !b.locked;
                const bFixed = b.locked && !a.locked;
                if (overlapY <= overlapX) {
                  const dir = dy >= 0 ? 1 : -1;
                  if (aFixed) {
                    b.y += dir * overlapY * 1.04;
                  } else if (bFixed) {
                    a.y -= dir * overlapY * 1.04;
                  } else {
                    const push = overlapY * 0.54;
                    a.y -= dir * push;
                    b.y += dir * push;
                  }
                } else {
                  const dir = dx >= 0 ? 1 : -1;
                  if (aFixed) {
                    b.x += dir * overlapX * 1.04;
                  } else if (bFixed) {
                    a.x -= dir * overlapX * 1.04;
                  } else {
                    const push = overlapX * 0.54;
                    a.x -= dir * push;
                    b.x += dir * push;
                  }
                }
                clampPlaced(a);
                clampPlaced(b);
              }
            }
          }
          if (!moved) break;
        }
        for (const entry of placed) clampPlaced(entry);

        return (
          <>
            <svg
              className="pointer-events-none absolute inset-0 z-[2] h-full w-full overflow-visible"
              aria-hidden
            >
              {placed.map(({ pin, pres, x, y }) => {
                if (!pres.showText) return null;
                const dist = Math.hypot(x - pin.left, y - pin.top);
                const accent =
                  pres.tier === 1 ? '#94a3b8' : pres.tier === 2 ? '#06b6d4' : '#64748b';
                return (
                  <g key={`stem-${pin.id}`} style={{ opacity: Math.min(0.72, pres.opacity) }}>
                    {dist > 14 && hudSpan < 820 ? (
                      <line
                        x1={pin.left}
                        y1={pin.top}
                        x2={x}
                        y2={y + (pres.tier === 1 ? 12 : 10)}
                        stroke={accent}
                        strokeOpacity={pres.tier === 3 ? 0.4 : 0.5}
                        strokeWidth={pres.tier === 1 ? 1.15 : 1}
                        strokeDasharray="3 3"
                      />
                    ) : null}
                    <circle
                      cx={pin.left}
                      cy={pin.top}
                      r={pres.tier === 1 ? 2.8 : pres.tier === 2 ? 2.6 : 2.2}
                      fill={accent}
                      stroke="#0f172a"
                      strokeWidth={1.1}
                    />
                  </g>
                );
              })}
            </svg>
            {placed.map(({ pin, pres, x, y }) => {
              const targetMapId = mapIdByPlaceId.get(pin.id) ?? null;
              const navNode = navNodeById.get(pin.id);
              const tierPillClasses =
                pres.tier === 1
                  ? 'min-h-8 rounded-md border border-white/15 bg-slate-950/55 px-2.5 py-1 text-[12px] font-semibold tracking-wide text-slate-100/90 shadow-sm backdrop-blur-sm group-hover:border-accent/60 group-hover:bg-accent/80 group-hover:text-accent-foreground group-focus-visible:ring-2 group-focus-visible:ring-primary'
                  : pres.tier === 2
                    ? 'min-h-8 rounded-md border border-primary/40 bg-card/70 px-2 py-0.5 text-[11px] font-medium text-foreground/90 shadow-sm backdrop-blur-sm group-hover:border-accent group-hover:bg-accent group-hover:text-accent-foreground group-focus-visible:ring-2 group-focus-visible:ring-primary'
                    : 'min-h-7 rounded-md border border-border/50 bg-card/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shadow-sm backdrop-blur-sm group-hover:border-accent group-hover:bg-accent group-hover:text-accent-foreground group-focus-visible:ring-2 group-focus-visible:ring-primary';
              return (
                <div
                  key={pin.id}
                  className={`${activeTool === 'hand' ? 'pointer-events-auto' : 'pointer-events-none'} absolute ${pres.locked ? 'z-[4]' : 'z-[3]'} transition-[opacity,transform] duration-200 ease-out`}
                  data-atlas-pin-tier={pres.tier}
                  data-atlas-pin-locked={pres.locked ? 'true' : undefined}
                  style={{
                    left: Math.round(x),
                    top: Math.round(y),
                    opacity: activeTool === 'hand' ? pres.opacity : pres.opacity * 0.55,
                    transform: `translate(-50%, -50%) scale(${pres.scale})`,
                  }}
                >
                  <button
                    type="button"
                    data-atlas-3d-pin={pin.id}
                    className="group inline-flex min-h-11 min-w-11 items-center justify-center p-1.5 focus-visible:outline-none"
                    onClick={() => {
                      const sourcePin = mapPins.find((p) => p.id === pin.id);
                      const isPrimaryOwnerPin = Boolean(
                        targetMapId &&
                          sourcePin?.mapId === targetMapId &&
                          sourcePin.depth !== undefined &&
                          worldSceneGraph?.maps.some((m) => m.id === targetMapId),
                      );
                      if (worldSceneGraph && worldSceneGraph.maps.length > 0 && targetMapId && isPrimaryOwnerPin) {
                        focusNodeInWorld({
                          placeId: pin.id,
                          mapId: targetMapId,
                          labelDe: pin.label,
                          worldRoot: false,
                          kind: pin.kind,
                          sub: navNode?.sub,
                        });
                        return;
                      }
                      if (worldSceneGraph && worldSceneGraph.maps.length > 0 && sourcePin) {
                        const targetSpan = Math.max(
                          0.8,
                          Math.min(hudSpan, (sourcePin.worldSpan ?? 4) * 1.15),
                        );
                        runtimeRef.current?.flyTo(sourcePin.x, sourcePin.y, targetSpan);
                        return;
                      }
                      if (targetMapId) {
                        openMapForEditing(targetMapId, pin.id);
                      } else if (sourcePin) {
                        runtimeRef.current?.flyTo(sourcePin.x, sourcePin.y, Math.max(85, hudSpan * 0.52));
                      }
                    }}
                  >
                    <span className={`flex items-center gap-1.5 whitespace-nowrap transition-colors ${tierPillClasses}`}>
                      {pres.tier === 1 ? null : (
                        <MapPin
                          className={
                            pres.tier === 2
                              ? 'size-3 shrink-0 text-primary'
                              : 'size-3 shrink-0 text-muted-foreground'
                          }
                          aria-hidden
                        />
                      )}
                      {pres.showText ? (
                        <span className="max-w-[165px] truncate">{pin.label}</span>
                      ) : null}
                      {targetMapId && pres.showText && pres.tier !== 1 ? (
                        <CaretRight className="size-3 shrink-0 opacity-60" aria-hidden />
                      ) : null}
                    </span>
                  </button>
                </div>
              );
            })}
          </>
        );
      })()}
      </div>

      {/* Thematic 3D Portal & Atmospheric Flight Overlay (Oak Tavern Doors, Crypt Portcullis, Google-Earth Flight) */}
      <AtlasPortalTransitionOverlay transition={portalTransition} />

      {/* SCM-04: German Confirmation Dialog for Auto-Grow & Soft-Cascade operations */}
      <SpatialOperationConfirmDialog
        plan={pendingSpatialPlan}
        onCancel={() => setPendingSpatialPlan(null)}
        onConfirm={({ dontAskAgain }) => {
          const plan = pendingSpatialPlan;
          setPendingSpatialPlan(null);
          if (!plan) return;
          if (dontAskAgain) {
            dismissPromptFor(plan.requiresConfirmation);
          }
          const adapter = spatialContainmentRef.current;
          if (!adapter) return;
          void adapter.commitPlan(plan).then((res) => {
            if ('reasonDe' in res) setSpatialErrorDe(res.reasonDe);
            else setSpatialErrorDe(null);
          });
        }}
      />

      {dragBoundaryBreach ? (
        <div
          role="status"
          data-atlas-scm-drag-breach
          className="pointer-events-none absolute top-16 left-1/2 z-[8] -translate-x-1/2 rounded-lg border border-accent bg-card/95 px-3 py-1.5 text-xs font-semibold text-accent shadow-xl backdrop-blur"
        >
          Überschreitet Grenze von „{dragBoundaryBreach.carrierLabelDe}“ — beim Loslassen bestätigen
        </div>
      ) : null}

      {spatialErrorDe ? (
        <div
          role="alert"
          data-atlas-scm-error
          className="pointer-events-auto absolute bottom-16 left-1/2 z-[8] flex max-w-md -translate-x-1/2 items-center gap-2 rounded-lg border border-destructive bg-card/95 px-3 py-2 text-xs text-destructive shadow-xl backdrop-blur"
        >
          <span>{spatialErrorDe}</span>
          <button
            type="button"
            className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded px-2.5 text-[11px] font-semibold text-foreground hover:text-accent"
            onClick={() => setSpatialErrorDe(null)}
          >
            Schließen
          </button>
        </div>
      ) : null}

      {/* TOP CHROME ROW: Non-overlapping flex layout keeps Ebenen, Topbar & Werkzeuge separated at every stage width */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[7] flex flex-wrap items-start justify-between gap-2 @[68rem]/atlas-stage:flex-nowrap">
      {/* TOP-LEFT Floating Collapsible `Ebenen` Chip & Frosted-Glass Drawer (leaves bottom-left open for Vollansicht/Golden!) */}
      <div
        className="pointer-events-none order-1 flex min-w-0 max-w-[calc(100%-9.5rem)] flex-col items-start @[68rem]/atlas-stage:max-w-none @[68rem]/atlas-stage:shrink-0"
        data-atlas-three-layers
      >
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-atlas-panel-fold="layers"
          aria-label={t('editors.atlas.layers')}
          title={`${t('editors.atlas.layers')}: ${layersChipLabel}`}
          aria-expanded={layersOpen}
          aria-controls={layersOpen ? 'atlas-layers-drawer' : undefined}
          className={`group pointer-events-auto flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold shadow-lg backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-2 @[72rem]/atlas-stage:px-3.5 ${layersOpen
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border/90 bg-card/90 text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
            }`}
          onClick={toggleLayersDrawer}
        >
          <Stack className="size-4 shrink-0" aria-hidden />
          <span className="shrink-0">{t('editors.atlas.layers')}</span>
          <span
            data-atlas-zoom-level-badge
            data-atlas-zoom-active-map={zoomLayerState.activeMapId ?? ''}
            data-atlas-zoom-depth={zoomLayerState.activeDepth}
            className={`hidden max-w-[5.5rem] truncate rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors @[24rem]/atlas-stage:inline @[36rem]/atlas-stage:max-w-[6.5rem] @[72rem]/atlas-stage:max-w-[9rem] ${layersOpen
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-primary/15 text-primary group-hover:bg-accent-foreground/15 group-hover:text-accent-foreground'
              }`}
          >
            {layersChipLabel}
          </span>
          <CaretDown
            className={`size-3.5 shrink-0 transition-transform duration-200 ${layersOpen ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>

        {terraConaEnabled && mapScale === 'world' ? (
          <div
            role="group"
            aria-label={t('editors.atlas.mapStyleAria')}
            className="pointer-events-auto flex shrink-0 items-center rounded-lg border border-border/90 bg-card/90 p-0.5 shadow-lg backdrop-blur-md"
            data-terra-cona-map-style-toggle
          >
            {(
              [
                { id: 'political', label: t('editors.atlas.modeMap'), aria: t('editors.atlas.modeMapAria'), Icon: MapTrifold },
                { id: 'satellite', label: t('editors.atlas.modeSatellite'), aria: t('editors.atlas.modeSatelliteAria'), Icon: Mountains },
              ] as const
            ).map(({ id, label, aria, Icon }) => {
              const active = terraConaMapStyle === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-terra-cona-map-style={id}
                  aria-label={aria}
                  aria-pressed={active}
                  className={`flex min-h-11 min-w-11 items-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[72rem]/atlas-stage:px-2.5 ${
                    active
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-muted-foreground hover:text-accent'
                  }`}
                  onClick={() => setTerraConaMapStyle(id)}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        </div>

        {layersOpen ? (
          <aside
            id="atlas-layers-drawer"
            className="pointer-events-auto absolute left-0 top-full mt-2 flex min-h-0 w-[min(18rem,calc(100cqw-1.5rem))] max-w-[calc(100cqw-1.5rem)] flex-col overflow-hidden rounded-xl border border-border/90 bg-card/92 shadow-2xl backdrop-blur-md"
            style={
              stageSize.h > 0
                ? {
                    maxHeight: Math.max(
                      120,
                      stageSize.h - (stageSize.w < 640 ? 96 : stageSize.w < 1088 ? 204 : 144),
                    ),
                  }
                : undefined
            }
            aria-label={t('editors.atlas.layersAria')}
          >
            <div className="flex shrink-0 items-center gap-1.5 border-b border-border/80 p-2">
              <div className="relative min-w-0 flex-1">
                <MagnifyingGlass
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={navSearch}
                  onChange={(e) => setNavSearch(e.target.value)}
                  placeholder={t('editors.atlas.layersSearchPlaceholder')}
                  className="min-h-11 pl-8 text-xs"
                  aria-label={t('editors.atlas.layersSearchAria')}
                />
              </div>
              {canEdit && onNavAdd && externalNav ? (
                <button
                  type="button"
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-accent hover:text-accent"
                  title="Neuen Kontinent anlegen"
                  aria-label="Neuen Kontinent anlegen"
                  onClick={() => onNavAdd({ uiKind: 'kontinent', parentId: externalNav.worldId })}
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
            <div
              ref={layersScrollRef}
              data-atlas-layers-scroll
              className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2"
            >
              {emptySettlementNotice ? (
                <div
                  role="status"
                  data-atlas-empty-settlement-notice
                  className="space-y-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 text-xs text-foreground"
                >
                  <p className="leading-snug">{emptySettlementNotice.reasonDe}</p>
                </div>
              ) : null}
              {unlocatedFocusNotice ? (
                <div
                  role="status"
                  data-atlas-unlocated-focus-notice
                  className="space-y-2 rounded-lg border border-accent/60 bg-accent/10 p-2.5 text-xs text-foreground"
                >
                  <p className="leading-snug">{unlocatedFocusNotice.reasonDe}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEdit && unlocatedFocusNotice.mapId ? (
                      <button
                        type="button"
                        data-atlas-unlocated-open-edit
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                        onClick={() =>
                          openMapForEditing(
                            unlocatedFocusNotice.mapId,
                            unlocatedFocusNotice.placeId,
                          )
                        }
                      >
                        <PencilSimple className="size-3.5" aria-hidden />
                        <span>Karte bearbeiten</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:border-accent hover:text-foreground"
                      onClick={() => setUnlocatedFocusNotice(null)}
                    >
                      Schließen
                    </button>
                  </div>
                </div>
              ) : null}
              {terraConaEnabled && mapScale === 'world' ? (
                <TerraConaHierarchyTree
                  searchQuery={navSearch}
                  buildingEdits={doc.terraConaEdits ?? null}
                  isPlayerView={isPlayerView || !canEdit}
                  activeLabel={zoomLayerState.activeLabelDe}
                  onFocusWorld={() => {
                    runtimeRef.current?.setView(
                      { x: 500, z: 500, span: 1380 },
                      true,
                    );
                  }}
                  onFocusRealm={(realm: TerraConaHierarchyRealmNode) => {
                    runtimeRef.current?.setView(
                      { x: realm.realmX, z: realm.realmY, span: 240 },
                      true,
                    );
                  }}
                  onFocusCapital={(realm: TerraConaHierarchyRealmNode) => {
                    runtimeRef.current?.setView(
                      { x: realm.capital.x, z: realm.capital.z, span: 85 },
                      true,
                    );
                  }}
                  onFocusBuilding={(building: TerraConaHierarchyBuildingNode) => {
                    if (terraConaMapStyleRef.current === 'political') {
                      setTerraConaMapStyle('satellite');
                    }
                    runtimeRef.current?.setView(
                      { x: building.x, z: building.z, span: 48 },
                      true,
                    );
                    const allowGm = canEditRef.current && !isPlayerViewRef.current;
                    const existingHit = runtimeRef.current?.getTerraConaBuildingHitById(building.id) ?? null;
                    if (existingHit) {
                      const hit = sanitizeTerraConaHitForView(existingHit, allowGm);
                      if (hit) {
                        userSelectionSeqRef.current += 1;
                        setSelectedId(null);
                        setSelectedTerraConaBuilding(hit);
                        runtimeRef.current?.setTerraConaBuildingHighlight('selected', hit);
                      }
                    } else {
                      const synthHit: TerraConaBuildingPickHit = {
                        buildingId: building.id,
                        capital: building.capital,
                        realm: building.realmName,
                        assetId: building.assetId,
                        landmark: building.landmark,
                        kind: building.isCustom ? 'custom_building' : 'capital_building',
                        worldX: building.x,
                        worldY: Math.max(0.5, sampleTerraConaBaseElevation(building.x, building.z)),
                        worldZ: building.z,
                        rotationRad: 0,
                        scale: 1,
                        radiusWu: 3,
                        customName: building.label,
                        isCustom: building.isCustom,
                        hasOverride: building.isEdited,
                        interiorUpperFloors: building.upperFloors,
                        interiorHasCellar: building.hasCellar,
                        interiorSecretForPlayers: allowGm ? building.hasSecretInterior : false,
                      };
                      const sanitized = sanitizeTerraConaHitForView(synthHit, allowGm);
                      userSelectionSeqRef.current += 1;
                      setSelectedId(null);
                      setSelectedTerraConaBuilding(sanitized);
                      runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
                    }
                    setToolsOpen(true);
                  }}
                  onFocusSite={(site: TerraConaHierarchySiteNode) => {
                    runtimeRef.current?.setView(
                      { x: site.x, z: site.z, span: 62 },
                      true,
                    );
                  }}
                  onFocusGeo={(geo: TerraConaHierarchyGeoNode) => {
                    runtimeRef.current?.setView(
                      { x: geo.x, z: geo.z, span: 220 },
                      true,
                    );
                  }}
                />
              ) : externalNav ? (
                <div className="space-y-1" data-atlas-nav-source="db">
                  <button
                    type="button"
                    data-atlas-nav-root
                    data-atlas-zoom-active={zoomLayerState.isWorldRoot ? 'true' : undefined}
                    aria-current={
                      zoomLayerState.isWorldRoot || (!zoomActiveMapId && (!activePlaceId || activePlaceId === externalNav.worldId))
                        ? 'location'
                        : undefined
                    }
                    className={`flex min-h-11 w-full items-center gap-2 rounded-md border px-2 text-left text-xs ${zoomLayerState.isWorldRoot || (!zoomActiveMapId && (!activePlaceId || activePlaceId === externalNav.worldId))
                      ? 'border-[#0E7490] bg-[#0E7490] text-white font-bold shadow-sm transition-none dark:border-primary dark:bg-primary dark:text-primary-foreground'
                      : 'border-primary/45 bg-primary/10 text-foreground font-medium transition-colors hover:border-accent'
                      }`}
                    onClick={() =>
                      focusNodeInWorld({
                        placeId: null,
                        mapId: externalNav.worldPrimaryMapId,
                        labelDe: externalNav.worldLabel,
                        worldRoot: true,
                      })
                    }
                  >
                    <GlobeHemisphereWest
                      className="size-4 shrink-0"
                      weight={
                        zoomLayerState.isWorldRoot || (!zoomActiveMapId && (!activePlaceId || activePlaceId === externalNav.worldId))
                          ? 'fill'
                          : 'regular'
                      }
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="block truncate">{externalNav.worldLabel}</span>
                      <span
                        className={`block truncate text-[10px] ${zoomLayerState.isWorldRoot || (!zoomActiveMapId && (!activePlaceId || activePlaceId === externalNav.worldId))
                          ? 'font-medium text-white dark:text-primary-foreground'
                          : 'text-muted-foreground'
                          }`}
                      >
                        Weltkarte
                      </span>
                    </span>
                  </button>
                  {renderNavBranch(externalNav.worldId, 1)}
                </div>
              ) : (
                <p className="px-2 py-4 text-xs text-muted-foreground">Weltstruktur wird geladen…</p>
              )}

              <div className="border-t border-border/80 pt-2">
                <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Sichtbare Ebenen
                </p>
                <div className="space-y-1">
                  {LAYER_ROWS.map((layer) => {
                    // Settlement outdoor stamps always render — keep Gebäude honest in the panel.
                    const settlementOutdoorActive = Boolean(
                      worldSceneGraph?.sources.some(
                        (s) =>
                          s.mapId ===
                            (focusIntent?.targetMapId ??
                              zoomLayerState.activeMapId ??
                              zoomActiveMapId) &&
                          s.mapScale === 'settlement' &&
                          s.look === 'outdoor',
                      ),
                    );
                    const forcedOn =
                      (settlementOutdoorActive &&
                        (layer.id === 'objects' || layer.id === 'city' || layer.id === 'terrain')) ||
                      (terraConaEnabled &&
                        mapScale === 'world' &&
                        (layer.id === 'objects' || layer.id === 'terrain'));
                    return (
                    <label
                      key={layer.id}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 text-xs hover:bg-muted/60"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={forcedOn || doc.layers[layer.id] !== false}
                        disabled={forcedOn}
                        onChange={(e) => toggleLayer(layer.id, e.target.checked)}
                      />
                      <span>{layer.label}</span>
                    </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>
        ) : null}
      </div>

      {/* TOP-CENTER Minimal Floating Glass Pill (single-row beside chips when stage >= 68rem; clean row 2 below chips when narrower!) */}
      <div
        className={`pointer-events-none order-3 ${layersOpen || toolsOpen ? 'hidden lg:flex' : 'flex'} w-full min-w-0 items-center justify-center @[68rem]/atlas-stage:order-2 @[68rem]/atlas-stage:w-auto @[68rem]/atlas-stage:flex-1`}
        data-atlas-workstation-topbar
      >
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-border/90 bg-card/90 p-1 shadow-lg backdrop-blur-md @[68rem]/atlas-stage:flex-nowrap">
          {onBackToTerraConaCity ? (
            <button
              type="button"
              data-terra-cona-back-to-city
              className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Zurück zur vorherigen Stadt- und Kameraposition"
              onClick={onBackToTerraConaCity}
            >
              <ArrowLeft className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>Zurück zur Stadt</span>
            </button>
          ) : isChildDocumentEditMode && onReturnToWorld ? (
            <button
              type="button"
              data-atlas-return-world
              className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground"
              title="Ohne Speichern zur Weltkarte zurückkehren und vorherige Kamera wiederherstellen"
              onClick={onReturnToWorld}
            >
              <ArrowUUpLeft className="size-3.5 shrink-0" aria-hidden />
              <span>Zurück zur Welt</span>
            </button>
          ) : hasParentMap && onHierarchyBack ? (
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-border/70 px-2 text-xs font-semibold text-foreground hover:border-accent hover:text-accent"
              title="Eine Ebene höher (oder einfach rauszoomen)"
              onClick={() => triggerSmoothLevelTransition('out', () => onHierarchyBack())}
            >
              <ArrowUUpLeft className="size-3.5 shrink-0" aria-hidden />
              <span>Hoch</span>
            </button>
          ) : null}

          {!isChildDocumentEditMode &&
            canEdit &&
            onRequestEditMap &&
            !zoomLayerState.isWorldRoot &&
            zoomLayerState.activeMapId ? (
            <button
              type="button"
              data-atlas-open-edit-focused
              className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground"
              title={`„${zoomLayerState.activeLabelDe}“ als Einzelkarte zum Bearbeiten öffnen`}
              onClick={() =>
                openMapForEditing(zoomLayerState.activeMapId!, zoomLayerState.activePlaceId)
              }
            >
              <PencilSimple className="size-3.5 shrink-0" aria-hidden />
              <span>Bearbeiten</span>
            </button>
          ) : null}

          {topBarExtra}

          {!forcedTopDown ? (
            <>
              <div className="hidden h-5 w-px bg-border/80 sm:block" aria-hidden />

              <div
                className="flex items-center rounded-lg bg-background/60 p-0.5"
                role="group"
                aria-label="Kameramodus"
              >
                {(
                  [
                    { id: 'diorama-oblique', label: 'Diorama' },
                    { id: 'ortho-topdown', label: mapScale === 'interior' || (terraConaEnabled && mapScale === 'world') ? 'Draufsicht' : 'Satellit' },
                    { id: 'perspective', label: 'Perspektive' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-atlas-camera-mode={m.id}
                    aria-pressed={cameraMode === m.id}
                    className={`min-h-11 min-w-11 whitespace-nowrap rounded-md px-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[72rem]/atlas-stage:px-2 ${cameraMode === m.id
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-muted-foreground hover:text-accent'
                      }`}
                    onClick={() => switchCameraMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* TOP-RIGHT Floating Collapsible `Werkzeuge` Chip & Frosted-Glass Drawer */}
      <div
        className="pointer-events-none order-2 flex shrink-0 flex-col items-end @[68rem]/atlas-stage:order-3"
        data-atlas-three-tools
      >
        <button
          type="button"
          data-atlas-panel-fold="tools"
          aria-expanded={toolsOpen}
          aria-controls={toolsOpen ? 'atlas-tools-drawer' : undefined}
          className={`pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold shadow-lg backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-2 @[72rem]/atlas-stage:px-3.5 ${toolsOpen
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-border/90 bg-card/90 text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
            }`}
          onClick={toggleToolsDrawer}
        >
          <Wrench className="size-4 shrink-0" aria-hidden />
          <span>{t('editors.atlas.tools')}</span>
          <CaretDown
            className={`size-3.5 shrink-0 transition-transform duration-200 ${toolsOpen ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>

        {toolsOpen ? (
          <aside
            id="atlas-tools-drawer"
            className="pointer-events-auto absolute right-0 top-full mt-2 flex min-h-0 w-[min(20rem,calc(100cqw-1.5rem))] max-w-[calc(100cqw-1.5rem)] flex-col overflow-hidden rounded-xl border border-border/90 bg-card/94 shadow-2xl backdrop-blur-md"
            style={
              stageSize.h > 0
                ? {
                    maxHeight: Math.max(
                      120,
                      stageSize.h - (stageSize.w < 640 ? 96 : stageSize.w < 1088 ? 204 : 144),
                    ),
                  }
                : undefined
            }
            aria-label={t('editors.atlas.toolsAria')}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border/80 px-3 py-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t('editors.atlas.toolsHeading')}
              </span>
              {canEdit ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border/80 text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35"
                    disabled={!canUndo}
                    title={`${t('editors.atlas.undo')} (⌘Z)`}
                    aria-label={t('editors.atlas.undo')}
                    onClick={onUndo}
                  >
                    <ArrowCounterClockwise className="size-3.5" weight="regular" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border/80 text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35"
                    disabled={!canRedo}
                    title={`${t('editors.atlas.redo')} (⇧⌘Z)`}
                    aria-label={t('editors.atlas.redo')}
                    onClick={onRedo}
                  >
                    <ArrowClockwise className="size-3.5" weight="regular" aria-hidden />
                  </button>
                </div>
              ) : null}
            </div>

            <div
              ref={toolsScrollRef}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3"
            >
              {/* Interior/Dungeon Context Bar inside Werkzeuge while editing a Terra Cona building */}
              {onBackToTerraConaCity ? (
                <TerraConaInteriorContextBar
                  title={terraConaInteriorTitle ?? 'Gebäude-Innenraum'}
                  isPersisted={terraConaInteriorPersisted}
                  onBackToCity={onBackToTerraConaCity}
                />
              ) : null}

              {/* Embedded Terra Cona Building + Interior/Dungeon Context Inspector inside Werkzeuge */}
              {terraConaEnabled && selectedTerraConaBuilding ? (
                <TerraConaBuildingCard
                  key={selectedTerraConaBuilding.buildingId}
                  hit={selectedTerraConaBuilding}
                  isPersisted={Boolean(
                    persistedTerraConaBuildingKeys?.has(
                      terraConaBuildingKey(selectedTerraConaBuilding),
                    ),
                  )}
                  persistedSeedOffset={persistedTerraConaSeedOffsets?.get(
                    terraConaBuildingKey(selectedTerraConaBuilding),
                  )}
                  canEdit={canEdit}
                  isPlayerView={isPlayerView}
                  isMoving={movingBuildingId === selectedTerraConaBuilding.buildingId}
                  onClose={() => {
                    setMovingBuildingId(null);
                    setSelectedTerraConaBuilding(null);
                    runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
                  }}
                  onEnter={onEnterTerraConaBuilding}
                  onUpdate={handleUpdateTerraConaBuilding}
                  onDelete={handleDeleteTerraConaBuilding}
                  onRestore={handleRestoreTerraConaBuilding}
                  onReforgePersisted={onReforgePersistedTerraConaBuilding}
                  onToggleMoveMode={(id) => {
                    setMovingBuildingId(id);
                    if (id) setPlacingAssetId(null);
                  }}
                  onBatchStart={() => onBeginEditBatchRef.current?.()}
                  onBatchEnd={() => onCommitEditBatchRef.current?.()}
                />
              ) : null}

              {/* 3D Tool Groups: Worldbuilding vs. Spiel-Modus */}
              <div
                id="tools"
                data-atlas-tool-source="registry"
                className="space-y-3"
                role="region"
                aria-label={t('editors.atlas.tools3dAria')}
              >
                {/* Section 1: Worldbuilding */}
                <section
                  data-atlas-tool-group="worldbuilding"
                  className="space-y-2"
                  aria-label={t('editors.atlas.worldbuilding')}
                >
                  <div>
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                      {t('editors.atlas.worldbuilding')}
                    </h3>
                    <p className="text-[10px] text-muted-foreground">
                      {t('editors.atlas.worldbuildingDesc')}
                    </p>
                  </div>

                  {/* Navigation & Transform */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'hand', label: t('editors.atlas.viewHand'), Icon: Hand, editOnly: false },
                        { id: 'select', label: t('editors.atlas.selectTool'), Icon: Cursor, editOnly: false },
                        { id: 'move', label: t('editors.atlas.moveTool'), Icon: ArrowsOutCardinal, editOnly: true },
                        { id: 'rotate', label: t('editors.atlas.rotateTool'), Icon: ArrowClockwise, editOnly: true },
                        { id: 'scale', label: t('editors.atlas.scaleTool'), Icon: Resize, editOnly: true },
                      ] as const
                    ).map(({ id, label, Icon, editOnly }) => (
                      <button
                        key={id}
                        type="button"
                        disabled={editOnly && (!canEdit || isPlayerView)}
                        aria-pressed={activeTool === id}
                        data-atlas-3d-tool={id}
                        className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-md border px-1 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${activeTool === id
                          ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                          : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                          }`}
                        onClick={() => setTool(id)}
                      >
                        <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                        <span className="w-full max-w-full truncate text-center">{label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Gelände & Biome */}
                  <div className="space-y-1">
                    <div>
                      <p className="text-[11px] font-semibold text-foreground">
                        {t('editors.atlas.terrainBiomes')}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Land anheben/absenken, Küsten &amp; Biome malen
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'height', label: t('editors.atlas.terrainTool'), Icon: Mountains, editOnly: true },
                          { id: 'biome', label: t('editors.atlas.biomeTool'), Icon: PaintBrush, editOnly: true },
                        ] as const
                      ).map(({ id, label, Icon, editOnly }) => (
                        <button
                          key={id}
                          type="button"
                          disabled={editOnly && (!canEdit || isPlayerView)}
                          aria-pressed={activeTool === id}
                          data-atlas-3d-tool={id}
                          className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${activeTool === id
                            ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                            : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                            }`}
                          onClick={() => setTool(id)}
                        >
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Gebäude & Deko */}
                  <div className="space-y-1">
                    <div>
                      <p className="text-[11px] font-semibold text-foreground">
                        {t('editors.atlas.objects')}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        54 Gebäude-Assets platzieren, anpassen &amp; entfernen
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'stamp', label: t('editors.atlas.objects'), Icon: Stamp, editOnly: true },
                          { id: 'eraser', label: t('editors.atlas.eraserTool'), Icon: Eraser, editOnly: true },
                        ] as const
                      ).map(({ id, label, Icon, editOnly }) => (
                        <button
                          key={id}
                          type="button"
                          disabled={editOnly && (!canEdit || isPlayerView)}
                          aria-pressed={activeTool === id}
                          data-atlas-3d-tool={id}
                          className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${activeTool === id
                            ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                            : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                            }`}
                          onClick={() => setTool(id)}
                        >
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Section 2: Spiel-Modus */}
                <section
                  data-atlas-tool-group="playmode"
                  className="space-y-2 border-t border-border/80 pt-3"
                  aria-label={t('editors.atlas.playMode')}
                >
                  <div>
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                      {t('editors.atlas.playMode')}
                    </h3>
                    <p className="text-[10px] text-muted-foreground">
                      {t('editors.atlas.playModeDesc')}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'token',
                          label: t('editors.atlas.tokens'),
                          hint: 'Helden, NPCs & Gegner',
                          Icon: UserCircle,
                          editOnly: true,
                        },
                        {
                          id: 'fog',
                          label: t('editors.atlas.fog'),
                          hint: 'Fog-of-War für Spieler',
                          Icon: CloudFog,
                          editOnly: true,
                        },
                      ] as const
                    ).map(({ id, label, hint, Icon, editOnly }) => (
                      <button
                        key={id}
                        type="button"
                        disabled={editOnly && (!canEdit || isPlayerView)}
                        aria-pressed={activeTool === id}
                        data-atlas-3d-tool={id}
                        className={`flex min-h-11 min-w-0 flex-col items-start justify-center gap-0.5 rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${activeTool === id
                          ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                          : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                          }`}
                        onClick={() => setTool(id)}
                      >
                        <span className="flex w-full min-w-0 items-center gap-1 text-[11px] font-semibold">
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </span>
                        <span
                          className={`w-full max-w-full truncate pl-5 text-[10px] ${activeTool === id
                            ? 'text-primary-foreground/80'
                            : 'text-muted-foreground'
                            }`}
                        >
                          {hint}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>

              {/* Contextual Tool Options: Heightfield Sculpt */}
              {activeTool === 'height' && canEdit && !isPlayerView ? (
                <div className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5">
                  <p className="text-xs font-semibold">Gelände formen (Höhenfeld)</p>
                  <div className="grid grid-cols-2 gap-1">
                    {ATLAS_TERRAIN_SCULPT_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        data-atlas-sculpt-mode={m.id}
                        aria-pressed={sculptMode === m.id}
                        className={`min-h-11 rounded border px-2 text-xs font-medium ${sculptMode === m.id
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border hover:border-accent'
                          }`}
                        onClick={() => setSculptMode(m.id)}
                      >
                        {m.labelDe}
                      </button>
                    ))}
                  </div>
                  <label className="block text-[11px]">
                    Radius: <strong>{sculptRadius}</strong>
                    <input
                      type="range"
                      className="mt-1 min-h-11 w-full accent-primary"
                      min={18}
                      max={terraConaEnabled && mapScale === 'world' ? 360 : 180}
                      value={sculptRadius}
                      onChange={(e) => setSculptRadius(Number(e.target.value))}
                    />
                  </label>
                  <label className="block text-[11px]">
                    Stärke: <strong>{sculptStrength.toFixed(1)}</strong>
                    <input
                      type="range"
                      className="mt-1 min-h-11 w-full accent-primary"
                      min={0.5}
                      max={10}
                      step={0.5}
                      value={sculptStrength}
                      onChange={(e) => setSculptStrength(Number(e.target.value))}
                    />
                  </label>
                  {sculptMode === 'flatten' ? (
                    <label className="block text-[11px]">
                      Plateau-Kern: <strong>{Math.round(flattenPlateauRatio * 100)}%</strong>
                      <input
                        type="range"
                        className="mt-1 min-h-11 w-full accent-primary"
                        min={0.2}
                        max={0.85}
                        step={0.05}
                        value={flattenPlateauRatio}
                        onChange={(e) => setFlattenPlateauRatio(Number(e.target.value))}
                      />
                    </label>
                  ) : null}
                  <button
                    type="button"
                    data-atlas-conform-roads-btn
                    disabled={!canConformRoadsToHeightfield(doc)}
                    title={
                      !doc.heightfield || doc.heightfield.biomeOnly
                        ? 'Benötigt zuerst ein bearbeitbares Terrain-Heightfield (z. B. über Terrain-Pinsel erzeugt)'
                        : undefined
                    }
                    className="min-h-11 w-full rounded border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={() => {
                      const next = applyAtlasAllRoadsSlopeConform(docRef.current);
                      if (next !== docRef.current) {
                        onCommitDocRef.current(next, true);
                      }
                    }}
                  >
                    Wege an Hang anpassen
                  </button>
                </div>
              ) : null}

              {/* Contextual Tool Options: Biome Paint */}
              {activeTool === 'biome' && canEdit && !isPlayerView ? (
                <div className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="text-xs font-semibold">Biome &amp; Wege</p>
                    <div className="flex rounded border border-border p-0.5 text-[11px]">
                      <button
                        type="button"
                        data-atlas-biome-mode="mask"
                        aria-pressed={biomeMode === 'mask'}
                        className={`min-h-11 rounded px-2.5 font-medium transition-colors ${biomeMode === 'mask'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-accent'
                          }`}
                        onClick={() => setBiomeMode('mask')}
                      >
                        Terrain-Biom
                      </button>
                      <button
                        type="button"
                        data-atlas-biome-mode="stroke"
                        aria-pressed={biomeMode === 'stroke'}
                        className={`min-h-11 rounded px-2.5 font-medium transition-colors ${biomeMode === 'stroke'
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-accent'
                          }`}
                        onClick={() => setBiomeMode('stroke')}
                      >
                        Wege &amp; Pinsel
                      </button>
                    </div>
                  </div>
                  {biomeMode === 'mask' ? (
                    <>
                      <div className="grid grid-cols-2 gap-1">
                        {ATLAS_TERRAIN_BIOME_BRUSHES.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            data-atlas-biome-mask-btn={b.id}
                            aria-pressed={biomeMaskId === b.id}
                            className={`flex min-h-11 items-center gap-2 rounded border px-2 text-left text-xs transition-colors ${biomeMaskId === b.id
                              ? 'border-primary bg-primary/15 font-semibold text-foreground'
                              : 'border-border hover:border-accent'
                              }`}
                            onClick={() => setBiomeMaskId(b.id)}
                          >
                            <span
                              className="size-3.5 shrink-0 rounded-sm border border-border"
                              style={{ backgroundColor: b.swatchHex }}
                            />
                            <span className="truncate">{b.labelDe}</span>
                          </button>
                        ))}
                      </div>
                      <label className="block text-[11px]">
                        Biom-Radius: <strong>{biomeMaskRadius}</strong>
                        <input
                          type="range"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={18}
                          max={terraConaEnabled && mapScale === 'world' ? 360 : 180}
                          value={biomeMaskRadius}
                          onChange={(e) => setBiomeMaskRadius(Number(e.target.value))}
                        />
                      </label>
                      <label className="block text-[11px]">
                        Deckkraft: <strong>{Math.round(biomeMaskStrength * 100)}%</strong>
                        <input
                          type="range"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={0.2}
                          max={1}
                          step={0.05}
                          value={biomeMaskStrength}
                          onChange={(e) => setBiomeMaskStrength(Number(e.target.value))}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-1">
                        {ATLAS_BIOME_BRUSHES.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            aria-pressed={biomeId === b.id}
                            className={`flex min-h-11 items-center gap-2 rounded border px-2 text-left text-xs ${biomeId === b.id
                              ? 'border-primary bg-primary/15 font-semibold text-foreground'
                              : 'border-border hover:border-accent'
                              }`}
                            onClick={() => setBiomeId(b.id)}
                          >
                            <span
                              className="size-3.5 shrink-0 rounded-sm border border-border"
                              style={{ backgroundColor: b.swatchHex }}
                            />
                            <span className="truncate">{b.labelDe}</span>
                          </button>
                        ))}
                      </div>
                      <label className="block text-[11px]">
                        Pinselbreite: <strong>{biomeWidth}</strong>
                        <input
                          type="range"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={8}
                          max={90}
                          value={biomeWidth}
                          onChange={(e) => setBiomeWidth(Number(e.target.value))}
                        />
                      </label>
                      <label className="flex min-h-11 items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          data-atlas-road-conform-toggle
                          checked={conformRoadOnPaint}
                          onChange={(e) => setConformRoadOnPaint(e.target.checked)}
                        />
                        <span>Wege an Hang anpassen</span>
                      </label>
                    </>
                  )}
                </div>
              ) : null}

              {/* Contextual Tool Options: Searchable 3D Prefab Library & Placement Editor (#1313) */}
              {activeTool === 'stamp' && canEdit && !isPlayerView ? (
                <div
                  className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
                  data-atlas-prefab-library
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">Prefab-Bibliothek &amp; 3D-Platzierung</p>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {filteredPrefabs.length}/{ATLAS_PREFAB_CATALOG.length}
                    </span>
                  </div>
                  <div className="relative">
                    <MagnifyingGlass
                      className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <input
                      type="search"
                      data-atlas-prefab-search
                      aria-label="Prefabs suchen"
                      placeholder="Prefab suchen (Haus, Mauer, Eiche…)"
                      className="min-h-11 w-full rounded border border-border bg-background pl-8 pr-2 text-xs text-foreground focus:border-primary focus:outline-none"
                      value={prefabSearch}
                      onChange={(e) => setPrefabSearch(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Prefab-Kategorie">
                    <button
                      type="button"
                      data-atlas-prefab-category="all"
                      aria-pressed={prefabCategory === 'all'}
                      className={`min-h-11 rounded border px-2 text-[11px] font-medium transition-colors ${prefabCategory === 'all'
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background/70 hover:border-accent'
                        }`}
                      onClick={() => setPrefabCategory('all')}
                    >
                      Alle
                    </button>
                    {ATLAS_PREFAB_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        data-atlas-prefab-category={cat.id}
                        aria-pressed={prefabCategory === cat.id}
                        className={`min-h-11 rounded border px-2 text-[11px] font-medium transition-colors ${prefabCategory === cat.id
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background/70 hover:border-accent'
                          }`}
                        onClick={() => setPrefabCategory(cat.id)}
                      >
                        {cat.labelDe}
                      </button>
                    ))}
                  </div>
                  <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5">
                    {filteredPrefabs.length === 0 ? (
                      <p className="rounded border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                        Kein passendes Prefab gefunden.
                      </p>
                    ) : (
                      filteredPrefabs.map((def) => {
                        const isSelected = selectedPrefabId === def.id;
                        return (
                          <button
                            key={def.id}
                            type="button"
                            data-atlas-prefab-card={def.id}
                            aria-pressed={isSelected}
                            className={`flex min-h-11 items-center gap-2 rounded border px-2 py-1.5 text-left text-xs transition-colors ${isSelected
                              ? 'border-primary bg-primary/15 text-foreground font-semibold'
                              : 'border-border bg-background/70 hover:border-accent'
                              }`}
                            onClick={() => {
                              setSelectedPrefabId(def.id);
                              setStampSize(def.defaultSize);
                              setPrefabSeed(def.defaultSeed);
                              setPrefabVariantId(def.variants[0]?.id ?? '');
                            }}
                          >
                            <PrefabPreviewThumb
                              kind={def.previewKind}
                              primaryHex={def.previewPrimaryHex}
                              accentHex={def.previewAccentHex}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold">{def.labelDe}</div>
                              <div className="truncate text-[10px] text-muted-foreground">
                                v{def.version} · ~{def.budget.balancedTris} Tris
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Active Prefab Placement Configuration */}
                  <div className="space-y-2 border-t border-border/70 pt-2">
                    <label className="block text-[11px]">
                      Variante:
                      <select
                        data-atlas-prefab-variant
                        aria-label="Prefab-Variante"
                        className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                        value={prefabVariantId}
                        onChange={(e) => setPrefabVariantId(e.target.value)}
                      >
                        {activePrefabDef.variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.labelDe}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-end gap-1.5">
                      <label className="min-w-0 flex-1 text-[11px]">
                        Seed:
                        <input
                          type="number"
                          data-atlas-prefab-seed
                          aria-label="Prefab-Seed"
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                          value={prefabSeed}
                          onChange={(e) => {
                            if (e.target.value.trim() === '') return;
                            const next = Number(e.target.value);
                            if (Number.isFinite(next)) setPrefabSeed(Math.round(next));
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        data-atlas-prefab-seed-random
                        aria-label="Zufälliger Seed"
                        title="Zufälliger Seed"
                        className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border bg-background hover:border-accent"
                        onClick={() => setPrefabSeed((prev) => ((prev * 1103515245 + 12345) >>> 16) % 90000 + 1000)}
                      >
                        <ArrowClockwise className="size-4" aria-hidden />
                      </button>
                    </div>
                    <label className="block text-[11px]">
                      Größe: <strong>{Math.round(stampSize * 100)}%</strong>
                      <input
                        type="range"
                        data-atlas-prefab-size
                        className="mt-1 min-h-11 w-full accent-primary"
                        min={25}
                        max={200}
                        step={5}
                        value={Math.round(stampSize * 100)}
                        onChange={(e) => setStampSize(Number(e.target.value) / 100)}
                      />
                    </label>
                    <label className="block text-[11px]">
                      Ausrichtung: <strong>{Math.round(prefabAngleDeg)}°</strong>
                      <input
                        type="range"
                        data-atlas-prefab-angle
                        className="mt-1 min-h-11 w-full accent-primary"
                        min={0}
                        max={345}
                        step={15}
                        value={Math.round(prefabAngleDeg)}
                        onChange={(e) => setPrefabAngleDeg(Number(e.target.value))}
                      />
                    </label>
                    <p className="text-[10px] text-muted-foreground">
                      Klick auf die 3D-Szene platziert das gewählte Prefab (mit Raster-/Winkel-Snap).
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Contextual Tool Options: 3D Token Tool (#1316) */}
              {activeTool === 'token' && canEdit && !isPlayerView ? (
                <div
                  className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
                  data-atlas-token-panel
                >
                  <p className="text-xs font-semibold">3D-Token platzieren</p>
                  <label className="block text-[11px]">
                    Name:
                    <input
                      type="text"
                      data-atlas-token-label-input
                      aria-label="Token-Name"
                      maxLength={80}
                      className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                      value={tokenLabel}
                      onChange={(e) => setTokenLabel(e.target.value)}
                    />
                  </label>
                  <div className="block text-[11px]">
                    <span>Typ:</span>
                    <Select
                      value={tokenKind}
                      onValueChange={(v) => setTokenKind(v as AtlasTokenKind)}
                    >
                      <SelectTrigger
                        data-atlas-token-kind-select
                        aria-label="Token-Typ"
                        className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pc" className="min-h-11 text-xs">
                          Spielercharakter (Cyan)
                        </SelectItem>
                        <SelectItem value="npc" className="min-h-11 text-xs">
                          NPC / Verbündeter (Gold)
                        </SelectItem>
                        <SelectItem value="creature" className="min-h-11 text-xs">
                          Kreatur / Gegner (Rot)
                        </SelectItem>
                        <SelectItem value="marker" className="min-h-11 text-xs">
                          Hinweis / Marker (Silber)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="block text-[11px]">
                    Radius: <strong>{tokenRadius}</strong>
                    <input
                      type="range"
                      data-atlas-token-radius-input
                      aria-label="Token-Radius"
                      className="mt-1 min-h-11 w-full accent-primary"
                      min={ATLAS_TOKEN_MIN_RADIUS}
                      max={ATLAS_TOKEN_MAX_RADIUS}
                      step={2}
                      value={tokenRadius}
                      onChange={(e) => setTokenRadius(Number(e.target.value))}
                    />
                  </label>
                  <label className="block text-[11px]">
                    Charakter-/Encounter-Ref (optional):
                    <input
                      type="text"
                      data-atlas-token-ref-input
                      aria-label="Token-Referenz"
                      maxLength={128}
                      placeholder="z.B. CH-00012"
                      className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                      value={tokenRefId}
                      onChange={(e) => setTokenRefId(e.target.value)}
                    />
                  </label>
                  <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                    <input
                      type="checkbox"
                      data-atlas-token-secret-checkbox
                      checked={tokenSecret}
                      onChange={(e) => setTokenSecret(e.target.checked)}
                    />
                    <span>Nur für GM sichtbar (Geheim)</span>
                  </label>
                  <p className="text-[10px] text-muted-foreground">
                    Klick auf die 3D-Szene platziert den Token (mit Raster-Snap).
                  </p>
                </div>
              ) : null}

              {/* Contextual Tool Options: Authoritative Fog-of-War (#1316) */}
              {activeTool === 'fog' && canEdit && !isPlayerView ? (
                <div
                  className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5"
                  data-atlas-fog-panel
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">Nebel des Krieges (Fog-of-War)</p>
                    <span
                      className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary"
                      data-atlas-fog-count
                    >
                      {doc.fogOfWar?.revealedZones.length ?? 0} Zonen
                    </span>
                  </div>
                  <button
                    type="button"
                    data-atlas-fog-toggle
                    aria-pressed={doc.fogOfWar?.enabled === true}
                    className={`min-h-11 w-full rounded-lg border px-3 text-xs font-semibold transition-colors ${doc.fogOfWar?.enabled
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background hover:border-accent hover:text-accent'
                      }`}
                    onClick={() =>
                      onCommitDoc(
                        applyMapEdit(doc, {
                          op: 'set_fog_of_war',
                          enabled: !(doc.fogOfWar?.enabled === true),
                          defaultHidden: true,
                        }),
                        true,
                      )
                    }
                  >
                    {doc.fogOfWar?.enabled ? 'Nebel aktiv (unaufgedeckt verborgen)' : 'Nebel aktivieren'}
                  </button>
                  <label className="block text-[11px]">
                    Aufdeck-Radius: <strong>{fogRevealRadius}</strong>
                    <input
                      type="range"
                      data-atlas-fog-radius
                      aria-label="Nebel Aufdeck-Radius"
                      className="mt-1 min-h-11 w-full accent-primary"
                      min={24}
                      max={240}
                      step={4}
                      value={fogRevealRadius}
                      onChange={(e) => setFogRevealRadius(Number(e.target.value))}
                    />
                  </label>
                  <button
                    type="button"
                    data-atlas-fog-clear
                    disabled={(doc.fogOfWar?.revealedZones.length ?? 0) === 0}
                    className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:border-accent disabled:opacity-40"
                    onClick={() =>
                      onCommitDoc(
                        applyMapEdit(doc, {
                          op: 'clear_fog_reveal_zones',
                          ...(activeFloorLevel !== null ? { floorLevel: activeFloorLevel } : {}),
                        }),
                        true,
                      )
                    }
                  >
                    Sichtzonen zurücksetzen
                  </button>
                  <p className="text-[10px] text-muted-foreground">
                    Klick in die 3D-Szene deckt den Bereich für Spieler autoritativ auf.
                  </p>
                </div>
              ) : null}

              {terraConaEnabled ? (
                <TerraConaInspectorPanel
                  activeLabel={
                    (activePlaceId
                      ? mapPins.find((p) => p.id === activePlaceId)?.label
                      : null) ??
                    terraConaSettlementCapital
                  }
                />
              ) : null}

              {/* Selected Token Inspector (#1316) */}
              {selectedToken ? (
                <div
                  className="space-y-2 rounded-lg border border-primary/50 bg-primary/5 p-2.5"
                  data-atlas-token-inspector
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-primary">
                      Token: {selectedToken.label}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {selectedToken.id}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    X {Math.round(selectedToken.x)} · Z {Math.round(selectedToken.y)} · R {selectedToken.radius}
                  </p>
                  {canEdit ? (
                    <>
                      <label className="block text-[11px]">
                        Name:
                        <input
                          type="text"
                          data-atlas-token-inspector-label
                          aria-label="Token-Name bearbeiten"
                          maxLength={80}
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                          value={tokenLabelDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTokenLabelDraft(val);
                            const trimmed = val.trim();
                            if (trimmed.length === 0) return;
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { label: trimmed },
                              }),
                              true,
                            );
                          }}
                          onBlur={() => {
                            if (tokenLabelDraft.trim().length === 0) {
                              setTokenLabelDraft(selectedToken.label);
                            }
                          }}
                        />
                      </label>
                      <label className="block text-[11px]">
                        Referenz-ID:
                        <input
                          type="text"
                          data-atlas-token-inspector-ref
                          aria-label="Token-Referenz bearbeiten"
                          maxLength={128}
                          placeholder="z.B. CH-00012"
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                          value={selectedToken.refId ?? ''}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { refId: e.target.value.trim() || undefined },
                              }),
                              true,
                            )
                          }
                        />
                      </label>
                      <label className="block text-[11px]">
                        Typ:
                        <select
                          data-atlas-token-inspector-kind
                          aria-label="Token-Typ bearbeiten"
                          className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                          value={selectedToken.kind}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { kind: e.target.value as AtlasTokenKind },
                              }),
                              true,
                            )
                          }
                        >
                          <option value="pc">Spielercharakter</option>
                          <option value="npc">NPC</option>
                          <option value="creature">Kreatur</option>
                          <option value="marker">Marker</option>
                        </select>
                      </label>
                      <label className="block text-[11px]">
                        Blickrichtung: <strong>{Math.round(selectedToken.angle ?? 0)}°</strong>
                        <input
                          type="range"
                          data-atlas-token-inspector-angle
                          aria-label="Token-Blickrichtung bearbeiten"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={0}
                          max={355}
                          step={5}
                          value={((Math.round(selectedToken.angle ?? 0) % 360) + 360) % 360}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { angle: Number(e.target.value) },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      <label className="block text-[11px]">
                        Radius: <strong>{selectedToken.radius}</strong>
                        <input
                          type="range"
                          data-atlas-token-inspector-radius
                          aria-label="Token-Radius bearbeiten"
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={ATLAS_TOKEN_MIN_RADIUS}
                          max={ATLAS_TOKEN_MAX_RADIUS}
                          step={2}
                          value={selectedToken.radius}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { radius: Number(e.target.value) },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                        <input
                          type="checkbox"
                          data-atlas-token-inspector-secret
                          checked={selectedToken.secret === true}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'update_token',
                                id: selectedToken.id,
                                patch: { secret: e.target.checked },
                              }),
                              true,
                            )
                          }
                        />
                        <span>Nur für GM sichtbar (Geheim)</span>
                      </label>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        data-atlas-token-inspector-delete
                        className="min-h-11 w-full gap-1"
                        onClick={() => {
                          onCommitDoc(
                            applyMapEdit(doc, { op: 'remove_token', id: selectedToken.id }),
                            true,
                          );
                          setSelectedId(null);
                        }}
                      >
                        <Trash className="size-3.5" aria-hidden />
                        Token löschen
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : null}

              {/* Selected Door Inspector (#1316) */}
              {selectedDoor ? (
                <div
                  className="space-y-2 rounded-lg border border-primary/50 bg-primary/5 p-2.5"
                  data-atlas-door-inspector
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Door className="size-3.5" aria-hidden />
                      Tür / Durchgang
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {selectedDoor.id}
                    </span>
                  </div>
                  {canEdit ? (
                    <>
                      <div
                        className="grid grid-cols-3 gap-1"
                        role="group"
                        aria-label="Türzustand"
                      >
                        {(
                          [
                            { id: 'closed', label: 'Geschlossen' },
                            { id: 'open', label: 'Offen' },
                            { id: 'locked', label: 'Verschlossen' },
                          ] as const
                        ).map((st) => {
                          const curState = selectedDoor.doorState ?? 'closed';
                          const active = curState === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              data-atlas-door-state={st.id}
                              aria-pressed={active}
                              className={`min-h-11 rounded border px-1.5 text-[11px] font-semibold transition-colors ${active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border bg-background hover:border-accent hover:text-accent'
                                }`}
                              onClick={() =>
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'set_door_state',
                                    id: selectedDoor.id,
                                    doorState: st.id,
                                  }),
                                  true,
                                )
                              }
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                      <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                        <input
                          type="checkbox"
                          data-atlas-door-secret
                          checked={selectedDoor.secret === true}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'set_door_state',
                                id: selectedDoor.id,
                                secret: e.target.checked,
                              }),
                              true,
                            )
                          }
                        />
                        <span>Geheimtür (nur GM sichtbar)</span>
                      </label>
                    </>
                  ) : null}
                </div>
              ) : null}

              {/* Selected Object / Prefab Instance Inspector (#1313) */}
              {selectedObject ? (
                <div
                  className="space-y-2 rounded-lg border border-primary/50 bg-primary/5 p-2.5"
                  data-atlas-object-inspector
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-primary">
                      {selectedPrefabDef ? selectedPrefabDef.labelDe : `Auswahl: ${selectedObject.type}`}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {selectedObject.prefab
                        ? `${selectedObject.prefab.prefabId}@v${selectedObject.prefab.prefabVersion}`
                        : selectedObject.id}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    X {Math.round(selectedObject.x)} · Z {Math.round(selectedObject.y)} · ID {selectedObject.id}
                  </p>
                  {canEdit ? (
                    <>
                      <label className="block text-[11px]">
                        Drehung:{' '}
                        <strong>
                          {((Math.round(selectedObject.angle ?? 0) % 360) + 360) % 360}°
                        </strong>
                        <input
                          type="range"
                          data-atlas-inspector-angle
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={0}
                          max={355}
                          step={5}
                          value={((Math.round(selectedObject.angle ?? 0) % 360) + 360) % 360}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'transform_object',
                                id: selectedObject.id,
                                patch: { angle: Number(e.target.value) },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      <label className="block text-[11px]">
                        Größe: <strong>{Math.round(selectedObject.size * 100)}%</strong>
                        <input
                          type="range"
                          data-atlas-inspector-size
                          className="mt-1 min-h-11 w-full accent-primary"
                          min={20}
                          max={250}
                          step={5}
                          value={Math.round(selectedObject.size * 100)}
                          onPointerDown={() => {
                            if (!inspectorBatchRef.current) {
                              inspectorBatchRef.current = true;
                              onBeginEditBatch?.();
                            }
                          }}
                          onPointerUp={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onPointerCancel={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onBlur={() => {
                            if (inspectorBatchRef.current) {
                              inspectorBatchRef.current = false;
                              onCommitEditBatch?.();
                            }
                          }}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'transform_object',
                                id: selectedObject.id,
                                patch: { size: Number(e.target.value) / 100 },
                              }),
                              !inspectorBatchRef.current || !onBeginEditBatch,
                            )
                          }
                        />
                      </label>
                      {selectedObject.prefab && selectedPrefabDef ? (
                        <div className="space-y-2 border-t border-primary/25 pt-2">
                          <label className="block text-[11px]">
                            Variante:
                            <select
                              data-atlas-inspector-variant
                              aria-label="Instanz-Variante"
                              className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                              value={selectedObject.prefab.variantId ?? selectedPrefabDef.variants[0]?.id ?? ''}
                              onChange={(e) => {
                                if (!selectedObject.prefab) return;
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'transform_object',
                                    id: selectedObject.id,
                                    patch: {
                                      prefab: serializeAtlasPrefabInstanceRef({
                                        ...selectedObject.prefab,
                                        variantId: e.target.value,
                                      }),
                                    },
                                  }),
                                  true,
                                );
                              }}
                            >
                              {selectedPrefabDef.variants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.labelDe}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="flex items-end gap-1.5">
                            <label className="min-w-0 flex-1 text-[11px]">
                              Seed:
                              <input
                                type="number"
                                data-atlas-inspector-seed
                                aria-label="Instanz-Seed"
                                className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                                value={selectedObject.prefab.seed}
                                onChange={(e) => {
                                  if (e.target.value.trim() === '') return;
                                  const nextSeed = Number(e.target.value);
                                  if (!Number.isFinite(nextSeed) || !selectedObject.prefab) return;
                                  onCommitDoc(
                                    applyMapEdit(doc, {
                                      op: 'transform_object',
                                      id: selectedObject.id,
                                      patch: {
                                        prefab: serializeAtlasPrefabInstanceRef({
                                          ...selectedObject.prefab,
                                          seed: Math.round(nextSeed),
                                        }),
                                      },
                                    }),
                                    true,
                                  );
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              data-atlas-inspector-seed-random
                              aria-label="Seed neu würfeln"
                              title="Seed neu würfeln"
                              className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border bg-background hover:border-accent"
                              onClick={() => {
                                if (!selectedObject.prefab) return;
                                const nextSeed =
                                  ((selectedObject.prefab.seed * 1103515245 + 12345) >>> 16) % 90000 + 1000;
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'transform_object',
                                    id: selectedObject.id,
                                    patch: {
                                      prefab: serializeAtlasPrefabInstanceRef({
                                        ...selectedObject.prefab,
                                        seed: nextSeed,
                                      }),
                                    },
                                  }),
                                  true,
                                );
                              }}
                            >
                              <ArrowClockwise className="size-4" aria-hidden />
                            </button>
                          </div>
                          {selectedPrefabDef.category === 'gebaeude' ||
                          selectedPrefabDef.previewKind === 'gate' ? (
                            <label className="block text-[11px]">
                              Dachstil-Override:
                              <select
                                data-atlas-inspector-roof-style
                                aria-label="Dachstil-Override"
                                className="mt-1 min-h-11 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
                                value={selectedPrefabResolved?.roofStyle ?? selectedPrefabDef.defaultRoofStyle}
                                onChange={(e) => {
                                  if (!selectedObject.prefab) return;
                                  onCommitDoc(
                                    applyMapEdit(doc, {
                                      op: 'transform_object',
                                      id: selectedObject.id,
                                      patch: {
                                        prefab: serializeAtlasPrefabInstanceRef({
                                          ...selectedObject.prefab,
                                          overrides: {
                                            ...selectedObject.prefab.overrides,
                                            roofStyle: e.target.value as AtlasPrefabRoofStyle,
                                          },
                                        }),
                                      },
                                    }),
                                    true,
                                  );
                                }}
                              >
                                <option value="red">Ziegelrot</option>
                                <option value="slate">Schiefergrau</option>
                                <option value="thatch">Reet / Stroh</option>
                              </select>
                            </label>
                          ) : null}
                          <label className="block text-[11px]">
                            Höhenfaktor: <strong>{Math.round((selectedPrefabResolved?.heightScale ?? 1) * 100)}%</strong>
                            <input
                              type="range"
                              data-atlas-inspector-height-scale
                              className="mt-1 min-h-11 w-full accent-primary"
                              min={50}
                              max={200}
                              step={5}
                              value={Math.round((selectedPrefabResolved?.heightScale ?? 1) * 100)}
                              onPointerDown={() => {
                                if (!inspectorBatchRef.current) {
                                  inspectorBatchRef.current = true;
                                  onBeginEditBatch?.();
                                }
                              }}
                              onPointerUp={() => {
                                if (inspectorBatchRef.current) {
                                  inspectorBatchRef.current = false;
                                  onCommitEditBatch?.();
                                }
                              }}
                              onPointerCancel={() => {
                                if (inspectorBatchRef.current) {
                                  inspectorBatchRef.current = false;
                                  onCommitEditBatch?.();
                                }
                              }}
                              onBlur={() => {
                                if (inspectorBatchRef.current) {
                                  inspectorBatchRef.current = false;
                                  onCommitEditBatch?.();
                                }
                              }}
                              onChange={(e) => {
                                if (!selectedObject.prefab) return;
                                onCommitDoc(
                                  applyMapEdit(doc, {
                                    op: 'transform_object',
                                    id: selectedObject.id,
                                    patch: {
                                      prefab: serializeAtlasPrefabInstanceRef({
                                        ...selectedObject.prefab,
                                        overrides: {
                                          ...selectedObject.prefab.overrides,
                                          heightScale: Number(e.target.value) / 100,
                                        },
                                      }),
                                    },
                                  }),
                                  !inspectorBatchRef.current || !onBeginEditBatch,
                                );
                              }}
                            />
                          </label>
                        </div>
                      ) : null}
                      <label className="flex min-h-11 items-center gap-2 rounded border border-border/70 bg-background/60 px-2.5 text-xs">
                        <input
                          type="checkbox"
                          data-atlas-inspector-secret
                          checked={selectedObject.secret === true}
                          onChange={(e) =>
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'transform_object',
                                id: selectedObject.id,
                                patch: { secret: e.target.checked },
                              }),
                              true,
                            )
                          }
                        />
                        <span>Nur für GM sichtbar (Geheim)</span>
                      </label>
                      <div className="flex gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 flex-1 gap-1"
                          onClick={() => {
                            const copyId = uid();
                            onCommitDoc(
                              applyMapEdit(doc, {
                                op: 'add_object',
                                object: {
                                  ...selectedObject,
                                  id: copyId,
                                  x: selectedObject.x + 24,
                                  y: selectedObject.y + 24,
                                },
                              }),
                              true,
                            );
                            setSelectedId(copyId);
                          }}
                        >
                          <Copy className="size-3.5" aria-hidden />
                          Duplizieren
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="min-h-11 flex-1 gap-1"
                          onClick={() => {
                            onCommitDoc(
                              applyMapEdit(doc, { op: 'remove_object', id: selectedObject.id }),
                              true,
                            );
                            setSelectedId(null);
                          }}
                        >
                          <Trash className="size-3.5" aria-hidden />
                          Löschen
                        </Button>
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}

              {/* Atmosphäre & Wetter (ATL4-L01 Time of Day, Fog, Rain & Budgets) */}
              <div className="space-y-2.5 border-t border-border/80 pt-3" data-atlas-atmosphere-panel>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                      Atmosphäre &amp; Wetter
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      Tageszeit, Nebel, Regen &amp; Lichtprofile
                    </p>
                  </div>
                  <span
                    data-atlas-atmosphere-budget={atmosphereBudget.tier}
                    className="shrink-0 rounded border border-border/80 bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                  >
                    {atmosphereBudget.tier.toUpperCase()} · {atmosphereBudget.maxRainParticles}
                  </span>
                </div>
                {look === 'outdoor' ? (
                  <>
                    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Lichtstimmung">
                      {(
                        [
                          { id: 'day', label: 'Tag', Icon: Sun },
                          { id: 'evening', label: 'Abend', Icon: SunHorizon },
                          { id: 'night', label: 'Nacht', Icon: Moon },
                        ] as const satisfies readonly {
                          readonly id: AtlasTimeOfDayProfile;
                          readonly label: string;
                          readonly Icon: typeof Sun;
                        }[]
                      ).map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          disabled={!canEdit || isPlayerView}
                          data-atlas-lighting-mode={id}
                          aria-pressed={effectiveAtmosphere.timeOfDay === id}
                          className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded border px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${effectiveAtmosphere.timeOfDay === id
                            ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                            : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                            }`}
                          onClick={() => updateAtmosphere({ timeOfDay: id })}
                        >
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Nebelprofil">
                      {(
                        [
                          { id: 'none', label: 'Klar', Icon: Sun },
                          { id: 'mist', label: 'Nebel', Icon: CloudFog },
                          { id: 'dense', label: 'Dicht', Icon: Cloud },
                        ] as const satisfies readonly {
                          readonly id: AtlasFogPreset;
                          readonly label: string;
                          readonly Icon: typeof CloudFog;
                        }[]
                      ).map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          disabled={!canEdit || isPlayerView}
                          data-atlas-fog-preset={id}
                          aria-pressed={effectiveAtmosphere.fogPreset === id}
                          className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded border px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${effectiveAtmosphere.fogPreset === id
                            ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                            : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                            }`}
                          onClick={() =>
                            updateAtmosphere({
                              fogPreset: id,
                              fogDensity: id === 'dense' ? 0.85 : id === 'mist' ? 0.45 : 0,
                            })
                          }
                        >
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Wetter">
                      {(
                        [
                          { id: 'clear', label: 'Trocken', Icon: Sun },
                          { id: 'rain', label: 'Regen', Icon: CloudRain },
                          { id: 'storm', label: 'Sturm', Icon: CloudLightning },
                        ] as const satisfies readonly {
                          readonly id: AtlasWeatherPreset;
                          readonly label: string;
                          readonly Icon: typeof CloudRain;
                        }[]
                      ).map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          disabled={!canEdit || isPlayerView}
                          data-atlas-weather-preset={id}
                          aria-pressed={effectiveAtmosphere.weather === id}
                          className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded border px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${effectiveAtmosphere.weather === id
                            ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                            : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                            }`}
                          onClick={() =>
                            updateAtmosphere({
                              weather: id,
                              rainIntensity: id === 'storm' ? 0.9 : id === 'rain' ? 0.55 : 0,
                            })
                          }
                        >
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
                <div className="grid grid-cols-3 gap-1" role="group" aria-label="Darstellungsstil">
                  {(
                    [
                      { id: 'pbr', label: 'PBR' },
                      { id: 'illustrated', label: 'Illustrativ' },
                      { id: 'cel', label: 'Cel' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      data-atlas-style-mode={st.id}
                      aria-pressed={styleMode === st.id}
                      className={`min-h-11 min-w-0 rounded border px-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${styleMode === st.id
                        ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                        : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                        }`}
                      onClick={() => setStyleMode(st.id)}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  aria-pressed={hideRoofs}
                  className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${hideRoofs
                    ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                    : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                    }`}
                  onClick={() => setHideRoofs((v) => !v)}
                >
                  {hideRoofs ? <EyeSlash className="size-4" weight="regular" aria-hidden /> : <Eye className="size-4" weight="regular" aria-hidden />}
                  <span>{hideRoofs ? 'Innenräume sichtbar (Dächer aus)' : 'Dächer ausblenden / Innenräume'}</span>
                </button>
              </div>

              {/* #1315 Multi-Floor Switcher & Floor Creator */}
              {(mapScale === 'interior' || floors.length > 1) && onChangeActiveFloorLevel ? (
                <div className="space-y-2 border-t border-border/80 pt-3" data-atlas-floor-switcher>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <Stack className="size-3.5 text-primary" aria-hidden />
                      Stockwerke ({floors.length})
                    </span>
                    {canEdit && !isPlayerView && onAddFloor ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 gap-1 px-2.5 text-xs hover:border-accent hover:text-accent"
                        data-atlas-floor-add
                        disabled={floors.some((f) => f.level >= MAX_BUILDING_FLOOR_LEVEL)}
                        title={
                          floors.some((f) => f.level >= MAX_BUILDING_FLOOR_LEVEL)
                            ? `Maximal ${MAX_BUILDING_FLOOR_LEVEL}. OG erreicht`
                            : 'Nächstes Stockwerk hinzufügen'
                        }
                        onClick={onAddFloor}
                      >
                        <Plus className="size-3.5" aria-hidden />
                        Stockwerk
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Stockwerk wählen">
                    <button
                      type="button"
                      data-atlas-floor-btn="all"
                      aria-pressed={activeFloorLevel === null}
                      className={`min-h-11 rounded border px-2.5 text-xs font-semibold transition-colors ${activeFloorLevel === null
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                        }`}
                      onClick={() => onChangeActiveFloorLevel(null)}
                    >
                      Alle
                    </button>
                    {floors.map((fl) => (
                      <button
                        key={fl.level}
                        type="button"
                        data-atlas-floor-btn={String(fl.level)}
                        aria-pressed={activeFloorLevel === fl.level}
                        className={`min-h-11 rounded border px-2.5 text-xs font-semibold transition-colors ${activeFloorLevel === fl.level
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
                          }`}
                        onClick={() => onChangeActiveFloorLevel(fl.level)}
                      >
                        {fl.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* SCM-04: Persistent Werkzeug-Einstellungen for Auto-Grow & Soft-Cascade prompts */}
              <SpatialEditPreferencesSection
                prefs={spatialPrefs}
                onChangeConfirmGrow={setConfirmGrow}
                onChangeConfirmCascade={setConfirmCascade}
              />

              {/* Feature Search & Catalog */}
              <div className="space-y-2 border-t border-border/80 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Objekte &amp; Tokens</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {doc.objects.length + (doc.tokens?.length ?? 0)}
                  </span>
                </div>
                <div className="relative">
                  <MagnifyingGlass
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    value={featureQuery}
                    onChange={(e) => setFeatureQuery(e.target.value)}
                    placeholder="Elemente suchen…"
                    className="min-h-11 pl-8 text-xs"
                    aria-label="Kartenobjekte durchsuchen"
                  />
                </div>
                <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                  {filteredTokens.map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      data-atlas-token-list-item={tk.id}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded border px-2 text-left text-xs ${selectedId === tk.id
                        ? 'border-primary bg-primary/15 font-semibold text-foreground'
                        : 'border-border/70 hover:border-accent'
                        }`}
                      onClick={() => {
                        setSelectedId(tk.id);
                        runtimeRef.current?.flyTo(tk.x, tk.y, Math.min(hudSpan, 145));
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <UserCircle className="size-3.5 shrink-0 text-primary" aria-hidden />
                        <span className="truncate">{tk.label}</span>
                        {tk.secret === true ? (
                          <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-400">
                            Geheim
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {tk.kind}
                      </span>
                    </button>
                  ))}
                  {filteredObjects.map((obj) => {
                    const objPrefabDef = obj.prefab
                      ? getAtlasPrefabById(obj.prefab.prefabId)
                      : null;
                    return (
                      <button
                        key={obj.id}
                        type="button"
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded border px-2 text-left text-xs ${selectedId === obj.id
                          ? 'border-primary bg-primary/15 font-semibold text-foreground'
                          : 'border-border/70 hover:border-accent'
                          }`}
                        onClick={() => {
                          setSelectedId(obj.id);
                          runtimeRef.current?.flyTo(obj.x, obj.y, Math.min(hudSpan, 145));
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Cube className="size-3.5 shrink-0 text-primary" aria-hidden />
                          <span className="truncate">{objPrefabDef?.labelDe ?? obj.type}</span>
                          {obj.secret === true ? (
                            <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-400">
                              Geheim
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {obj.id}
                        </span>
                      </button>
                    );
                  })}
                  {filteredTokens.length === 0 && filteredObjects.length === 0 ? (
                    <p className="py-2 text-center text-[11px] text-muted-foreground">
                      Keine passenden Objekte gefunden.
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Terra Cona 54-Asset Meshopt Prefab Library */}
              {terraConaEnabled && canEdit && !isPlayerView ? (
                <div className="mt-3 border-t border-border/80 pt-3">
                  <TerraConaAssetLibraryPanel
                    placingAssetId={placingAssetId}
                    onSelectAssetToPlace={(assetId) => {
                      setPlacingAssetId(assetId);
                      if (assetId) {
                        setMovingBuildingId(null);
                        setTool('hand');
                      }
                    }}
                  />
                </div>
              ) : null}

              {/* Dungeon-Generator cleanly nested inside Werkzeuge */}
              {toolsSlot ? (
                <div data-atlas-tools-dungeon-section>{toolsSlot}</div>
              ) : null}
              {referenceImageSlot ? (
                <div className="mt-3 border-t border-border pt-3">{referenceImageSlot}</div>
              ) : null}
            </div>
          </aside>
        ) : null}
      </div>
      </div>

      {/* BOTTOM-CENTER Floating Scale & Navigation Taskbar (hidden on narrow phone while a drawer is open) */}
      {!(stageSize.w > 0 && stageSize.w < 640 && (toolsOpen || layersOpen)) ? (
      <div
        className="pointer-events-auto absolute bottom-16 left-1/2 z-[6] flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-xl border border-border/90 bg-card/92 px-2 py-1 shadow-xl backdrop-blur-md sm:bottom-3"
        data-atlas-bottom-taskbar
        role="region"
        aria-label="Kartenmaßstab und Navigation"
      >
        <button
          type="button"
          className="hidden min-h-9 items-center whitespace-nowrap border-r border-border/80 pr-2.5 font-mono text-[11px] tabular-nums text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
          title={scaleHud.detailTitleDe}
          onClick={() => runtimeRef.current?.resetCamera()}
        >
          {hudCoords}
        </button>

        <button
          type="button"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm font-bold text-foreground transition-colors hover:bg-accent/20 hover:text-accent"
          aria-label="Herauszoomen"
          onClick={() => zoomByFactor(1.35)}
        >
          −
        </button>

        <button
          type="button"
          data-atlas-scale-readout
          data-atlas-zoom-level={scaleHud.zoomLevel}
          className="min-h-11 min-w-[4.2rem] rounded-md px-1.5 font-mono text-xs font-bold tabular-nums text-foreground transition-colors hover:bg-muted/60"
          title={scaleHud.detailTitleDe}
          onClick={() => runtimeRef.current?.resetCamera()}
        >
          {scaleHud.shortLabel}
        </button>

        <button
          type="button"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm font-bold text-foreground transition-colors hover:bg-accent/20 hover:text-accent"
          aria-label="Hineinzoomen"
          onClick={() => zoomByFactor(0.74)}
        >
          +
        </button>

        <div className="mx-0.5 h-5 w-px bg-border/80" aria-hidden />

        <button
          type="button"
          data-atlas-grid-toggle
          aria-pressed={showGrid}
          title="Kampfgrid ein-/ausblenden (G)"
          aria-label="Kampfgrid ein-/ausblenden"
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-md transition-colors ${showGrid
            ? 'bg-primary/20 text-primary'
            : 'text-muted-foreground hover:bg-accent/20 hover:text-accent'
            }`}
          onClick={() => setShowGrid((v) => !v)}
        >
          <GridFour className="size-4" aria-hidden />
        </button>

        {canEdit ? (
          <button
            type="button"
            data-atlas-snap-toggle
            aria-pressed={snapEnabled}
            title="Raster- & Winkel-Snap ein-/ausschalten (M · Shift invertiert)"
            aria-label="Raster-Snap ein-/ausschalten"
            className={`flex min-h-11 min-w-11 items-center justify-center rounded-md transition-colors ${snapEnabled
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent/20 hover:text-accent'
              }`}
            onClick={() => setSnapEnabled((v) => !v)}
          >
            <Magnet className="size-4" aria-hidden />
          </button>
        ) : null}

        {/* Interactive 360° Rotating Compass Dial — drag to rotate, click to snap smoothly to 0° North! */}
        <button
          type="button"
          data-atlas-compass-dial
          title="Ziehen: Karte drehen · Klick: Norden (0°)"
          aria-label={`Kartendrehung ${hudYawDeg} Grad — Klick für Norden`}
          className="relative ml-0.5 flex size-11 shrink-0 cursor-grab items-center justify-center rounded-full border border-muted-foreground/60 text-[10px] font-bold text-foreground transition-colors hover:border-accent hover:text-accent active:cursor-grabbing"
          onPointerDown={(ev) => {
            const cur = runtimeRef.current?.getTargetView();
            if (!cur) return;
            dragRef.current = {
              kind: 'compass',
              startPx: ev.clientX,
              startYaw: cur.yawRad,
              moved: false,
            };
            ev.currentTarget.setPointerCapture(ev.pointerId);
          }}
          onPointerMove={(ev) => {
            const drag = dragRef.current;
            if (!drag || drag.kind !== 'compass') return;
            const dx = ev.clientX - drag.startPx;
            if (Math.abs(dx) > 3) {
              dragRef.current = { ...drag, moved: true };
            }
            runtimeRef.current?.setView({ yawRad: drag.startYaw + dx * 0.014 }, false);
          }}
          onPointerUp={(ev) => {
            const drag = dragRef.current;
            if (!drag || drag.kind !== 'compass') return;
            const moved = drag.moved;
            dragRef.current = null;
            try {
              ev.currentTarget.releasePointerCapture(ev.pointerId);
            } catch {
              /* ignore */
            }
            if (!moved) {
              runtimeRef.current?.setYawAnimated(0);
            }
          }}
        >
          <span
            className="pointer-events-none absolute top-0.5 left-1/2 h-2 w-0.5 -translate-x-1/2 rounded-full bg-primary"
            style={{
              transformOrigin: '50% 1rem',
              transform: `translateX(-50%) rotate(${hudYawDeg}deg)`,
            }}
            aria-hidden
          />
          <span className="font-mono tabular-nums">{hudYawDeg}°</span>
        </button>
      </div>
      ) : null}

      {contextLost ? (
        <div
          className="absolute inset-0 z-[10] flex items-center justify-center bg-background/80 p-4 text-sm font-semibold text-foreground"
          role="alert"
          data-atlas-context-lost="true"
        >
          WebGL-Kontext wird wiederhergestellt…
        </div>
      ) : null}
    </div>
  );
}
