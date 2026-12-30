/**
 * AtlasThreeWorldbuildingPanels — Tool registry buttons, terrain sculpt, biome brush,
 * road slope-conform, and prefab library extracted verbatim from AtlasThreeWorkstation.tsx.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  ArrowClockwise,
  ArrowFatDown,
  ArrowFatUp,
  ArrowsOutCardinal,
  CloudFog,
  Cursor,
  Equals,
  Eraser,
  Hand,
  Lamp,
  MagnifyingGlass,
  Mountains,
  PaintBrush,
  Path,
  Polygon,
  Resize,
  Stamp,
  UserCircle,
  Waves,
} from '@phosphor-icons/react';
import { AtlasThreeRoadToolPanel } from './AtlasThreeRoadToolPanel';
import { AtlasThreeZonePlannerPanel } from './AtlasThreeZonePlannerPanel';
import { AtlasThreeStreetPropsPanel } from './AtlasThreeStreetPropsPanel';
import type { AtlasThreeRoadSplineController } from './useAtlasThreeRoadSpline';
import type { AtlasThreeZonePropsController } from './useAtlasThreeZoneAndProps';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../shared/ui/select';
import {
  ATLAS_BIOME_BRUSHES,
  ATLAS_PREFAB_CATALOG,
  ATLAS_PREFAB_CATEGORIES,
  ATLAS_TERRAIN_BIOME_BRUSHES,
  ATLAS_TERRAIN_SCULPT_MODES,
  applyAtlasAllRoadsSlopeConform,
  canConformRoadsToHeightfield,
  type AtlasBiomeBrushId,
  type AtlasMapScale,
  type AtlasPrefabCategory,
  type AtlasPrefabDefinition,
  type AtlasTerrainBiomeId,
  type AtlasTerrainSculptMode,
  type UnifiedCanvasDoc,
} from '../../../../domains/world/atlas';
import {
  PrefabPreviewThumb,
  type AtlasThreeToolId,
} from './atlasThreeWorkstationTypes';

export type AtlasThreeWorldbuildingPanelsProps = {
  readonly t: (key: string) => string;
  readonly activeTool: AtlasThreeToolId;
  readonly setTool: Dispatch<SetStateAction<AtlasThreeToolId>>;
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly terraConaEnabled: boolean;
  readonly mapScale: AtlasMapScale;
  readonly doc: UnifiedCanvasDoc;
  readonly docRef: MutableRefObject<UnifiedCanvasDoc>;
  readonly onCommitDocRef: MutableRefObject<(next: UnifiedCanvasDoc, recordHistory: boolean) => void>;
  readonly sculptMode: AtlasTerrainSculptMode;
  readonly setSculptMode: Dispatch<SetStateAction<AtlasTerrainSculptMode>>;
  readonly sculptRadius: number;
  readonly setSculptRadius: Dispatch<SetStateAction<number>>;
  readonly sculptStrength: number;
  readonly setSculptStrength: Dispatch<SetStateAction<number>>;
  readonly flattenPlateauRatio: number;
  readonly setFlattenPlateauRatio: Dispatch<SetStateAction<number>>;
  readonly biomeMode: 'mask' | 'stroke';
  readonly setBiomeMode: Dispatch<SetStateAction<'mask' | 'stroke'>>;
  readonly biomeMaskId: AtlasTerrainBiomeId;
  readonly setBiomeMaskId: Dispatch<SetStateAction<AtlasTerrainBiomeId>>;
  readonly biomeMaskRadius: number;
  readonly setBiomeMaskRadius: Dispatch<SetStateAction<number>>;
  readonly biomeMaskStrength: number;
  readonly setBiomeMaskStrength: Dispatch<SetStateAction<number>>;
  readonly biomeId: AtlasBiomeBrushId;
  readonly setBiomeId: Dispatch<SetStateAction<AtlasBiomeBrushId>>;
  readonly biomeWidth: number;
  readonly setBiomeWidth: Dispatch<SetStateAction<number>>;
  readonly conformRoadOnPaint: boolean;
  readonly setConformRoadOnPaint: Dispatch<SetStateAction<boolean>>;
  readonly prefabSearch: string;
  readonly setPrefabSearch: Dispatch<SetStateAction<string>>;
  readonly prefabCategory: AtlasPrefabCategory | 'all';
  readonly setPrefabCategory: Dispatch<SetStateAction<AtlasPrefabCategory | 'all'>>;
  readonly filteredPrefabs: readonly AtlasPrefabDefinition[];
  readonly selectedPrefabId: string;
  readonly setSelectedPrefabId: Dispatch<SetStateAction<string>>;
  readonly activePrefabDef: AtlasPrefabDefinition | null;
  readonly prefabVariantId: string;
  readonly setPrefabVariantId: Dispatch<SetStateAction<string>>;
  readonly prefabSeed: number;
  readonly setPrefabSeed: Dispatch<SetStateAction<number>>;
  readonly stampSize: number;
  readonly setStampSize: Dispatch<SetStateAction<number>>;
  readonly prefabAngleDeg: number;
  readonly setPrefabAngleDeg: Dispatch<SetStateAction<number>>;
  readonly road: AtlasThreeRoadSplineController;
  readonly zoneProps: AtlasThreeZonePropsController;
};

export function AtlasThreeWorldbuildingPanels(props: AtlasThreeWorldbuildingPanelsProps) {
  const {
    t, activeTool, setTool, canEdit, isPlayerView, terraConaEnabled, mapScale, doc, docRef, onCommitDocRef,
    sculptMode, setSculptMode, sculptRadius, setSculptRadius, sculptStrength, setSculptStrength,
    flattenPlateauRatio, setFlattenPlateauRatio, biomeMode, setBiomeMode, biomeMaskId, setBiomeMaskId,
    biomeMaskRadius, setBiomeMaskRadius, biomeMaskStrength, setBiomeMaskStrength, biomeId, setBiomeId,
    biomeWidth, setBiomeWidth, conformRoadOnPaint, setConformRoadOnPaint, prefabSearch, setPrefabSearch,
    prefabCategory, setPrefabCategory, filteredPrefabs, selectedPrefabId, setSelectedPrefabId,
    activePrefabDef, prefabVariantId, setPrefabVariantId, prefabSeed, setPrefabSeed,
    stampSize, setStampSize, prefabAngleDeg, setPrefabAngleDeg, road, zoneProps,
  } = props;
  return (
    <>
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
                        {t('editors.atlas.terrainBiomesDesc')}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'height', label: t('editors.atlas.terrainTool'), Icon: Mountains, editOnly: true },
                          { id: 'biome', label: t('editors.atlas.biomeTool'), Icon: PaintBrush, editOnly: true },
                          { id: 'road', label: t('editors.atlas.roadTool'), Icon: Path, editOnly: true },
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
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'zone', label: t('editors.atlas.zone.tool'), Icon: Polygon, editOnly: true },
                          { id: 'prop', label: t('editors.atlas.props.tool'), Icon: Lamp, editOnly: true },
                        ] as const
                      ).map(({ id, label, Icon, editOnly }) => (
                        <button key={id} type="button" disabled={editOnly && (!canEdit || isPlayerView)} aria-pressed={activeTool === id} data-atlas-3d-tool={id} className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${activeTool === id ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground' : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'}`} onClick={() => setTool(id)}>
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
                        {t('editors.atlas.objectsDesc')}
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
                          hint: t('editors.atlas.tokensDesc'),
                          Icon: UserCircle,
                          editOnly: true,
                        },
                        {
                          id: 'fog',
                          label: t('editors.atlas.fog'),
                          hint: t('editors.atlas.fogDesc'),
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

              {/* Contextual Tool Options: Spline Road (#1500 / #1485) */}
              {activeTool === 'road' && canEdit && !isPlayerView ? (
                <AtlasThreeRoadToolPanel road={road} t={t} />
              ) : null}
              {activeTool === 'zone' && canEdit && !isPlayerView ? <AtlasThreeZonePlannerPanel controller={zoneProps} t={t} /> : null}
              {activeTool === 'prop' && canEdit && !isPlayerView ? <AtlasThreeStreetPropsPanel controller={zoneProps} t={t} /> : null}

              {/* Contextual Tool Options: Heightfield Sculpt */}
              {activeTool === 'height' && canEdit && !isPlayerView ? (
                <div className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5">
                  <p className="text-xs font-semibold">{t('editors.atlas.sculptTitle')}</p>
                  <div className="grid grid-cols-2 gap-1">
                    {ATLAS_TERRAIN_SCULPT_MODES.map((m) => {
                      const SculptIcon =
                        m.id === 'raise'
                          ? ArrowFatUp
                          : m.id === 'lower'
                            ? ArrowFatDown
                            : m.id === 'smooth'
                              ? Waves
                              : Equals;
                      const sculptLabel =
                        m.id === 'raise'
                          ? t('editors.atlas.sculptRaise')
                          : m.id === 'lower'
                            ? t('editors.atlas.sculptLower')
                            : m.id === 'smooth'
                              ? t('editors.atlas.sculptSmooth')
                              : t('editors.atlas.sculptFlatten');
                      return (
                        <button
                          key={m.id}
                          type="button"
                          data-atlas-sculpt-mode={m.id}
                          aria-pressed={sculptMode === m.id}
                          className={`flex min-h-11 items-center justify-center gap-1.5 rounded border px-2 text-xs font-medium ${sculptMode === m.id
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border hover:border-accent hover:text-accent'
                            }`}
                          onClick={() => setSculptMode(m.id)}
                        >
                          <SculptIcon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span>{sculptLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                  <label className="block text-[11px]">
                    {t('editors.atlas.sculptRadius')}: <strong>{sculptRadius}</strong>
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
                    {t('editors.atlas.sculptStrength')}: <strong>{sculptStrength.toFixed(1)}</strong>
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
                      {t('editors.atlas.sculptPlateauCore')}: <strong>{Math.round(flattenPlateauRatio * 100)}%</strong>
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
                        ? t('editors.atlas.sculptConformRoadsTitle')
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
                    {t('editors.atlas.sculptConformRoads')}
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
                    <p className="text-xs font-semibold">{t('editors.atlas.prefab.title')}</p>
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
                      aria-label={t('editors.atlas.prefab.searchAria')}
                      placeholder={t('editors.atlas.prefab.searchPlaceholder')}
                      className="min-h-11 w-full rounded border border-border bg-background pl-8 pr-2 text-xs text-foreground focus:border-primary focus:outline-none"
                      value={prefabSearch}
                      onChange={(e) => setPrefabSearch(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label={t('editors.atlas.prefab.categoryAria')}>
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
                      {t('editors.atlas.prefab.all')}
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
                        {t('editors.atlas.prefab.empty')}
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
                        aria-label={t('editors.atlas.prefab.randomSeed')}
                        title={t('editors.atlas.prefab.randomSeed')}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded border border-border bg-background hover:border-accent"
                        onClick={() => setPrefabSeed((prev) => ((prev * 1103515245 + 12345) >>> 16) % 90000 + 1000)}
                      >
                        <ArrowClockwise className="size-4" aria-hidden />
                      </button>
                    </div>
                    <label className="block text-[11px]">
                      {t('editors.atlas.prefab.size')}: <strong>{Math.round(stampSize * 100)}%</strong>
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
                      {t('editors.atlas.prefab.rotation')}: <strong>{Math.round(prefabAngleDeg)}°</strong>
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
                      {t('editors.atlas.prefab.placeHint')}
                    </p>
                  </div>
                </div>
              ) : null}

    </>
  );
}
