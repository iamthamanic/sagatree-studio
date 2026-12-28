/**
 * AtlasThreeLayersDrawer — Top-left collapsible `Ebenen` chip, Terra Cona map-style
 * switch, hierarchy tree, search, and visible-layer checkboxes extracted from
 * AtlasThreeWorkstation.tsx.
 */
import { useState, type Dispatch, type MutableRefObject, type ReactNode, type SetStateAction } from 'react';
import {
  CaretDown,
  GlobeHemisphereWest,
  MagnifyingGlass,
  MapTrifold,
  Mountains,
  PencilSimple,
  Plus,
  Stack,
} from '@phosphor-icons/react';
import { Input } from '../../../../shared/ui/input';
import {
  type AtlasMapScale,
  type AtlasWorldFocusIntent,
  type AtlasZoomLayerState,
  type UnifiedCanvasDoc,
  type UnifiedCanvasLayerId,
} from '../../../../domains/world/atlas';
import {
  sampleTerraConaBaseElevation,
  terraConaBlueprintPlaceBySlug,
  type TerraConaHierarchyBuildingNode,
  type TerraConaHierarchyGeoNode,
  type TerraConaHierarchyRealmNode,
  type TerraConaHierarchySiteNode,
  type TerraConaMapStyle,
} from '../../../../domains/world/terra-cona';
import { CityBlueprintModal } from '../city-blueprint';
import type { AtlasWebglNavTree } from '../../../../domains/world/places';
import type {
  AtlasThreeRuntime,
  AtlasThreeWorldMapSource,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import { TerraConaHierarchyTree } from './TerraConaHierarchyTree';
import { LAYER_ROWS } from './atlasThreeWorkstationTypes';

export function AtlasThreeLayersDrawer(props: {
  readonly t: (key: string) => string;
  readonly layersOpen: boolean;
  readonly layersChipLabel: string;
  readonly toggleLayersDrawer: () => void;
  readonly zoomLayerState: AtlasZoomLayerState;
  readonly terraConaEnabled: boolean;
  readonly mapScale: AtlasMapScale;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly terraConaMapStyleRef: MutableRefObject<TerraConaMapStyle>;
  readonly setTerraConaMapStyle: (style: TerraConaMapStyle) => void;
  readonly stageSize: { readonly w: number; readonly h: number };
  readonly navSearch: string;
  readonly setNavSearch: Dispatch<SetStateAction<string>>;
  readonly canEdit: boolean;
  readonly onNavAdd?: (payload: { readonly uiKind: string; readonly parentId: string }) => void;
  readonly externalNav: AtlasWebglNavTree | null;
  readonly layersScrollRef: MutableRefObject<HTMLDivElement | null>;
  readonly emptySettlementNotice: { readonly reasonDe: string } | null;
  readonly unlocatedFocusNotice: {
    readonly reasonDe: string;
    readonly mapId: string;
    readonly placeId: string | null;
  } | null;
  readonly setUnlocatedFocusNotice: (next: null) => void;
  readonly openMapForEditing: (mapId: string, placeId: string | null) => void;
  readonly doc: UnifiedCanvasDoc;
  readonly isPlayerView: boolean;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly userSelectionSeqRef: MutableRefObject<number>;
  readonly sanitizeTerraConaHitForView: (
    hit: TerraConaBuildingPickHit | null,
    allowGm: boolean,
  ) => TerraConaBuildingPickHit | null;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedTerraConaBuilding: (hit: TerraConaBuildingPickHit | null) => void;
  readonly setToolsOpen: Dispatch<SetStateAction<boolean>>;
  readonly zoomActiveMapId: string | null;
  readonly activePlaceId: string | null;
  readonly focusNodeInWorld: (payload: {
    readonly placeId: string | null;
    readonly mapId: string | null;
    readonly labelDe: string;
    readonly worldRoot: boolean;
  }) => void;
  readonly renderNavBranch: (parentId: string, depth: number) => ReactNode;
  readonly worldSceneGraphSources: readonly AtlasThreeWorldMapSource[] | null;
  readonly focusIntent: AtlasWorldFocusIntent | null;
  readonly toggleLayer: (id: UnifiedCanvasLayerId, on: boolean) => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
}) {
  const { t, layersOpen, zoomLayerState, terraConaEnabled, mapScale, externalNav } = props;
  const [blueprintModalSlug, setBlueprintModalSlug] = useState<string | null>(null);
  return (
    <div
      className="pointer-events-none order-1 flex min-w-0 max-w-[calc(100%-9.5rem)] flex-col items-start @[68rem]/atlas-stage:max-w-none @[68rem]/atlas-stage:shrink-0"
      data-atlas-three-layers
    >
      <div className="flex max-w-full flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-atlas-panel-fold="layers"
          aria-label={t('editors.atlas.layers')}
          title={`${t('editors.atlas.layers')}: ${props.layersChipLabel}`}
          aria-expanded={layersOpen}
          aria-controls={layersOpen ? 'atlas-layers-drawer' : undefined}
          className={`group pointer-events-auto flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold shadow-lg backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-2 @[72rem]/atlas-stage:px-3.5 ${
            layersOpen
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border/90 bg-card/90 text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
          }`}
          onClick={props.toggleLayersDrawer}
        >
          <Stack className="size-4 shrink-0" aria-hidden />
          <span className="shrink-0">{t('editors.atlas.layers')}</span>
          <span
            data-atlas-zoom-level-badge
            data-atlas-zoom-active-map={zoomLayerState.activeMapId ?? ''}
            data-atlas-zoom-depth={zoomLayerState.activeDepth}
            className={`hidden max-w-[5.5rem] truncate rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors @[24rem]/atlas-stage:inline @[36rem]/atlas-stage:max-w-[6.5rem] @[72rem]/atlas-stage:max-w-[9rem] ${
              layersOpen
                ? 'bg-primary-foreground/20 text-primary-foreground'
                : 'bg-primary/15 text-primary group-hover:bg-accent-foreground/15 group-hover:text-accent-foreground'
            }`}
          >
            {props.layersChipLabel}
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
              const active = props.terraConaMapStyle === id;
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
                  onClick={() => props.setTerraConaMapStyle(id)}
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
            props.stageSize.h > 0
              ? {
                  maxHeight: Math.max(
                    120,
                    props.stageSize.h - (props.stageSize.w < 640 ? 96 : props.stageSize.w < 1088 ? 204 : 144),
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
                value={props.navSearch}
                onChange={(e) => props.setNavSearch(e.target.value)}
                placeholder={t('editors.atlas.layersSearchPlaceholder')}
                className="min-h-11 pl-8 text-xs"
                aria-label={t('editors.atlas.layersSearchAria')}
              />
            </div>
            {props.canEdit && props.onNavAdd && externalNav ? (
              <button
                type="button"
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-accent hover:text-accent"
                title={t('editors.atlas.addContinent')}
                aria-label={t('editors.atlas.addContinent')}
                onClick={() => props.onNavAdd!({ uiKind: 'kontinent', parentId: externalNav.worldId })}
              >
                <Plus className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
          <div ref={props.layersScrollRef} data-atlas-layers-scroll className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
            {props.emptySettlementNotice ? (
              <div role="status" data-atlas-empty-settlement-notice className="space-y-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 text-xs text-foreground">
                <p className="leading-snug">{props.emptySettlementNotice.reasonDe}</p>
              </div>
            ) : null}
            {props.unlocatedFocusNotice ? (
              <div role="status" data-atlas-unlocated-focus-notice className="space-y-2 rounded-lg border border-accent/60 bg-accent/10 p-2.5 text-xs text-foreground">
                <p className="leading-snug">{props.unlocatedFocusNotice.reasonDe}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {props.canEdit && props.unlocatedFocusNotice.mapId ? (
                    <button
                      type="button"
                      data-atlas-unlocated-open-edit
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                      onClick={() => props.openMapForEditing(props.unlocatedFocusNotice!.mapId, props.unlocatedFocusNotice!.placeId)}
                    >
                      <PencilSimple className="size-3.5" aria-hidden />
                      <span>{t('editors.atlas.editMap')}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:border-accent hover:text-foreground"
                    onClick={() => props.setUnlocatedFocusNotice(null)}
                  >
                    {t('editors.atlas.close')}
                  </button>
                </div>
              </div>
            ) : null}
            {terraConaEnabled && mapScale === 'world' ? (
              <div data-atlas-nav-source={externalNav ? 'db' : undefined}>
                <TerraConaHierarchyTree
                  searchQuery={props.navSearch}
                  buildingEdits={props.doc.terraConaEdits ?? null}
                  isPlayerView={props.isPlayerView || !props.canEdit}
                  activeLabel={zoomLayerState.activeLabelDe}
                  onFocusWorld={() => props.runtimeRef.current?.setView({ x: 775, z: 775, span: 1650 }, true)}
                  onFocusRealm={(realm: TerraConaHierarchyRealmNode) => props.runtimeRef.current?.setView({ x: realm.realmX, z: realm.realmY, span: 240 }, true)}
                  onFocusCapital={(realm: TerraConaHierarchyRealmNode) => props.runtimeRef.current?.setView({ x: realm.capital.x, z: realm.capital.z, span: 85 }, true)}
                  onFocusBuilding={(building: TerraConaHierarchyBuildingNode) => {
                    if (props.terraConaMapStyleRef.current === 'political') props.setTerraConaMapStyle('satellite');
                    props.runtimeRef.current?.setView({ x: building.x, z: building.z, span: 48 }, true);
                    const allowGm = props.canEditRef.current && !props.isPlayerViewRef.current;
                    const existingHit = props.runtimeRef.current?.getTerraConaBuildingHitById(building.id) ?? null;
                    if (existingHit) {
                      const hit = props.sanitizeTerraConaHitForView(existingHit, allowGm);
                      if (hit) {
                        props.userSelectionSeqRef.current += 1;
                        props.setSelectedId(null);
                        props.setSelectedTerraConaBuilding(hit);
                        props.runtimeRef.current?.setTerraConaBuildingHighlight('selected', hit);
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
                      const sanitized = props.sanitizeTerraConaHitForView(synthHit, allowGm);
                      props.userSelectionSeqRef.current += 1;
                      props.setSelectedId(null);
                      props.setSelectedTerraConaBuilding(sanitized);
                      props.runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
                    }
                    props.setToolsOpen(true);
                  }}
                  onFocusSite={(site: TerraConaHierarchySiteNode) => props.runtimeRef.current?.setView({ x: site.x, z: site.z, span: 62 }, true)}
                  onFocusBlueprintSettlement={(st) => {
                    if (props.terraConaMapStyleRef.current === 'political') props.setTerraConaMapStyle('satellite');
                    props.runtimeRef.current?.setView({ x: st.x, z: st.z, span: 42 }, true);
                  }}
                  onOpenCityBlueprintModal={(slug) => setBlueprintModalSlug(slug)}
                  onFocusGeo={(geo: TerraConaHierarchyGeoNode) => props.runtimeRef.current?.setView({ x: geo.x, z: geo.z, span: 220 }, true)}
                />
              </div>
            ) : externalNav ? (
              <div className="space-y-1" data-atlas-nav-source="db">
                <button
                  type="button"
                  data-atlas-nav-root
                  data-atlas-zoom-active={zoomLayerState.isWorldRoot ? 'true' : undefined}
                  aria-current={
                    zoomLayerState.isWorldRoot || (!props.zoomActiveMapId && (!props.activePlaceId || props.activePlaceId === externalNav.worldId))
                      ? 'location'
                      : undefined
                  }
                  className={`flex min-h-11 w-full items-center gap-2 rounded-md border px-2 text-left text-xs ${
                    zoomLayerState.isWorldRoot || (!props.zoomActiveMapId && (!props.activePlaceId || props.activePlaceId === externalNav.worldId))
                      ? 'border-[#0E7490] bg-[#0E7490] text-white font-bold shadow-sm transition-none dark:border-primary dark:bg-primary dark:text-primary-foreground'
                      : 'border-primary/45 bg-primary/10 text-foreground font-medium transition-colors hover:border-accent'
                  }`}
                  onClick={() =>
                    props.focusNodeInWorld({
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
                      zoomLayerState.isWorldRoot || (!props.zoomActiveMapId && (!props.activePlaceId || props.activePlaceId === externalNav.worldId))
                        ? 'fill'
                        : 'regular'
                    }
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="block truncate">{externalNav.worldLabel}</span>
                    <span
                      className={`block truncate text-[10px] ${
                        zoomLayerState.isWorldRoot || (!props.zoomActiveMapId && (!props.activePlaceId || props.activePlaceId === externalNav.worldId))
                          ? 'font-medium text-white dark:text-primary-foreground'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {t('editors.atlas.worldMap')}
                    </span>
                  </span>
                </button>
                {props.renderNavBranch(externalNav.worldId, 1)}
              </div>
            ) : (
              <p className="px-2 py-4 text-xs text-muted-foreground">{t('editors.atlas.loadingWorldStructure')}</p>
            )}

            <div className="border-t border-border/80 pt-2">
              <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {t('editors.atlas.visibleLayers')}
              </p>
              <div className="space-y-1">
                {LAYER_ROWS.map((layer) => {
                  const settlementOutdoorActive = Boolean(
                    props.worldSceneGraphSources?.some(
                      (s) =>
                        s.mapId ===
                          (props.focusIntent?.targetMapId ?? zoomLayerState.activeMapId ?? props.zoomActiveMapId) &&
                        s.mapScale === 'settlement' &&
                        s.look === 'outdoor',
                    ),
                  );
                  const forcedOn =
                    (settlementOutdoorActive &&
                      (layer.id === 'objects' || layer.id === 'city' || layer.id === 'terrain')) ||
                    (terraConaEnabled && mapScale === 'world' && (layer.id === 'objects' || layer.id === 'terrain'));
                  return (
                    <label key={layer.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 text-xs hover:bg-muted/60">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={forcedOn || props.doc.layers[layer.id] !== false}
                        disabled={forcedOn}
                        onChange={(e) => props.toggleLayer(layer.id, e.target.checked)}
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
      {terraConaEnabled ? (
        <CityBlueprintModal
          slug={blueprintModalSlug}
          canEdit={props.canEdit}
          forcedPlayerView={props.isPlayerView || !props.canEdit}
          onClose={() => setBlueprintModalSlug(null)}
          onEnterTerraConaBuilding={props.onEnterTerraConaBuilding}
          onCenterIn3d={(slug) => {
            const place = terraConaBlueprintPlaceBySlug(slug);
            if (!place) return;
            if (props.terraConaMapStyleRef.current === 'political') props.setTerraConaMapStyle('satellite');
            const span = place.tier === 'capital' ? 85 : place.tier === 'medium' ? 52 : 36;
            props.runtimeRef.current?.setView({ x: place.x, z: place.z, span }, true);
          }}
        />
      ) : null}
    </div>
  );
}
