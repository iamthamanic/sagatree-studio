/**
 * AtlasThreeToolsSections — Sticky 5-tool transform bar, sticky 4-tab workspace bar
 * (`Landschaft` / `Stadt & Bau` / `Spiel & Inspektor` / `Welt & Licht`), tool-to-tab
 * auto-sync, and tab-scoped tool/inspector panels inside `#atlas-tools-drawer`.
 * Location: src/app/world/atlas/unified/AtlasThreeToolsSections.tsx
 */
import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowClockwise,
  ArrowsOutCardinal,
  Buildings,
  CloudFog,
  Cursor,
  Hand,
  Mountains,
  Resize,
  Sun,
  UserCircle,
} from '@phosphor-icons/react';
import { TerraConaAssetLibraryPanel } from '../TerraConaBuildingInspector';
import type { AtlasThreeToolId } from './atlasThreeWorkstationTypes';
import { AtlasThreeWorldbuildingPanels } from './AtlasThreeWorldbuildingPanels';
import { AtlasThreePlayAndInspectors } from './AtlasThreePlayAndInspectors';
import { AtlasThreeAtmosphereAndSearch } from './AtlasThreeAtmosphereAndSearch';
import {
  drawerTabForAtlasTool,
  nextDrawerTabByKey,
  type AtlasThreeDrawerTabId,
} from './atlasThreeDrawerTabs';

export type AtlasThreeToolsSectionsProps = {
  readonly worldbuilding: Omit<ComponentProps<typeof AtlasThreeWorldbuildingPanels>, 'section'>;
  readonly playAndInspectors: ComponentProps<typeof AtlasThreePlayAndInspectors>;
  readonly atmosphereAndSearch: ComponentProps<typeof AtlasThreeAtmosphereAndSearch>;
  readonly interiorContextBar?: ReactNode;
  readonly buildingInspectorSlot?: ReactNode;
  readonly selectedTerraConaBuildingId?: string | null;
  readonly selectedObjectId?: string | null;
  readonly placingAssetId?: string | null;
  readonly setPlacingAssetId?: (id: string | null) => void;
  readonly setMovingBuildingId?: (id: string | null) => void;
  readonly toolsSlot?: ReactNode;
  readonly onResetScroll?: () => void;
};

export function AtlasThreeToolsSections({
  worldbuilding,
  playAndInspectors,
  atmosphereAndSearch,
  interiorContextBar = null,
  buildingInspectorSlot = null,
  selectedTerraConaBuildingId = null,
  selectedObjectId = null,
  placingAssetId = null,
  setPlacingAssetId,
  setMovingBuildingId,
  toolsSlot = null,
  onResetScroll,
}: AtlasThreeToolsSectionsProps) {
  const { t, activeTool, setTool, canEdit, isPlayerView, terraConaEnabled } = worldbuilding;
  const [activeTab, setActiveTab] = useState<AtlasThreeDrawerTabId>(() => {
    if (selectedTerraConaBuildingId || selectedObjectId) return 'play';
    if (placingAssetId) return 'city';
    return drawerTabForAtlasTool(activeTool) ?? 'landscape';
  });
  const tabRefs = useRef<Partial<Record<AtlasThreeDrawerTabId, HTMLButtonElement | null>>>({});
  const transformRefs = useRef<Partial<Record<AtlasThreeToolId, HTMLButtonElement | null>>>({});
  const prevActiveToolRef = useRef<AtlasThreeToolId>(activeTool);
  const prevBuildingIdRef = useRef<string | null>(selectedTerraConaBuildingId);
  const prevSelectedObjRef = useRef<string | null>(selectedObjectId);
  const prevPlacingRef = useRef<string | null>(placingAssetId);

  // Auto-sync active tab only when a tab-owned tool actually changes (preserves mount-time selection priority).
  useEffect(() => {
    if (activeTool !== prevActiveToolRef.current) {
      const ownedTab = drawerTabForAtlasTool(activeTool);
      if (ownedTab) {
        setActiveTab(ownedTab);
        onResetScroll?.();
      }
      prevActiveToolRef.current = activeTool;
    }
  }, [activeTool, onResetScroll]);

  // Auto-open Spiel & Inspektor when a new Terra Cona building or map object is selected.
  useEffect(() => {
    if (selectedTerraConaBuildingId && selectedTerraConaBuildingId !== prevBuildingIdRef.current) {
      setActiveTab('play');
      onResetScroll?.();
    }
    prevBuildingIdRef.current = selectedTerraConaBuildingId;
  }, [onResetScroll, selectedTerraConaBuildingId]);

  useEffect(() => {
    // Exclude placement-generated selections from `stamp` so consecutive prefab stamps stay in Stadt & Bau.
    if (selectedObjectId && selectedObjectId !== prevSelectedObjRef.current && activeTool !== 'stamp') {
      setActiveTab('play');
      onResetScroll?.();
    }
    prevSelectedObjRef.current = selectedObjectId;
  }, [activeTool, onResetScroll, selectedObjectId]);

  // Keep/switch to Stadt & Bau when arming placement of a Terra Cona asset.
  useEffect(() => {
    if (placingAssetId && placingAssetId !== prevPlacingRef.current) {
      setActiveTab('city');
      onResetScroll?.();
    }
    prevPlacingRef.current = placingAssetId;
  }, [onResetScroll, placingAssetId]);

  const selectTab = (next: AtlasThreeDrawerTabId, moveFocus = false) => {
    setActiveTab(next);
    if (!moveFocus) {
      onResetScroll?.();
    } else {
      tabRefs.current[next]?.focus();
    }
  };

  const handleTabKeyDown = (current: AtlasThreeDrawerTabId, ev: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextDrawerTabByKey(current, ev.key);
    if (!next) return;
    ev.preventDefault();
    selectTab(next, true);
  };

  const canUseEditTools = canEdit && !isPlayerView;
  const transformTools = [
    { id: 'hand', label: t('editors.atlas.transformView'), hint: t('editors.atlas.viewHand'), Icon: Hand, editOnly: false },
    { id: 'select', label: t('editors.atlas.selectTool'), hint: t('editors.atlas.selectTool'), Icon: Cursor, editOnly: false },
    { id: 'move', label: t('editors.atlas.transformMove'), hint: t('editors.atlas.moveTool'), Icon: ArrowsOutCardinal, editOnly: true },
    { id: 'rotate', label: t('editors.atlas.transformRotate'), hint: t('editors.atlas.rotateTool'), Icon: ArrowClockwise, editOnly: true },
    { id: 'scale', label: t('editors.atlas.transformScale'), hint: t('editors.atlas.scaleTool'), Icon: Resize, editOnly: true },
  ] as const;

  const enabledTransformIds = transformTools
    .filter((item) => !item.editOnly || canUseEditTools)
    .map((item) => item.id);
  const rovingTransformId: AtlasThreeToolId = enabledTransformIds.includes(activeTool as (typeof enabledTransformIds)[number])
    ? activeTool
    : (enabledTransformIds[0] ?? 'hand');

  const handleTransformKeyDown = (current: AtlasThreeToolId, ev: KeyboardEvent<HTMLButtonElement>) => {
    const idx = enabledTransformIds.indexOf(current as (typeof enabledTransformIds)[number]);
    if (idx < 0 || enabledTransformIds.length === 0) return;
    let nextIdx = -1;
    if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % enabledTransformIds.length;
    else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + enabledTransformIds.length) % enabledTransformIds.length;
    else if (ev.key === 'Home') nextIdx = 0;
    else if (ev.key === 'End') nextIdx = enabledTransformIds.length - 1;
    if (nextIdx < 0) return;
    ev.preventDefault();
    const nextId = enabledTransformIds[nextIdx]!;
    transformRefs.current[nextId]?.focus();
  };

  const tabs = [
    { id: 'landscape', label: t('editors.atlas.drawerTabLandscape'), shortLabel: t('editors.atlas.drawerTabLandscape'), Icon: Mountains },
    { id: 'city', label: t('editors.atlas.drawerTabCity'), shortLabel: t('editors.atlas.drawerTabCity'), Icon: Buildings },
    { id: 'play', label: t('editors.atlas.drawerTabPlay'), shortLabel: t('editors.atlas.drawerTabPlayShort'), Icon: UserCircle },
    { id: 'world', label: t('editors.atlas.drawerTabWorld'), shortLabel: t('editors.atlas.drawerTabWorld'), Icon: Sun },
  ] as const;

  const hasPlayInspectorContent = Boolean(
    buildingInspectorSlot ||
      playAndInspectors.selectedToken ||
      playAndInspectors.selectedDoor ||
      playAndInspectors.selectedObject ||
      terraConaEnabled,
  );

  return (
    <div
      id="tools"
      data-atlas-tool-source="registry"
      className="min-w-0"
      role="region"
      aria-label={t('editors.atlas.tools3dAria')}
    >
      {/* Sticky opaque Transform Bar (`Maus-Modus`) + visually distinct 4 sub-tabs (`Bereiche`) */}
      <div
        className="sticky top-0 z-20 space-y-2 border-b border-border bg-card px-2.5 py-2"
        data-atlas-drawer-sticky-header
      >
        <div className="space-y-1">
          <p className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {t('editors.atlas.mouseModeLabel')}
          </p>
          <div
            className="grid grid-cols-5 gap-1"
            role="toolbar"
            aria-label={t('editors.atlas.transformBarAria')}
            data-atlas-transform-bar
          >
          {transformTools.map(({ id, label, hint, Icon, editOnly }) => {
            const active = activeTool === id;
            const disabled = editOnly && (!canEdit || isPlayerView);
            return (
              <button
                key={id}
                ref={(el) => {
                  transformRefs.current[id] = el;
                }}
                type="button"
                disabled={disabled}
                tabIndex={rovingTransformId === id ? 0 : -1}
                aria-pressed={active}
                data-atlas-3d-tool={id}
                title={hint}
                aria-label={hint}
                className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0.5 text-[10px] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                    : 'border-border bg-background text-foreground hover:border-accent'
                }`}
                onClick={() => setTool(id)}
                onKeyDown={(ev) => handleTransformKeyDown(id, ev)}
              >
                <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                <span className="w-full max-w-full truncate text-center">{label}</span>
              </button>
            );
          })}
          </div>
        </div>

        <div className="space-y-1 border-t border-border/80 pt-2">
          <p className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {t('editors.atlas.drawerSectionsLabel')}
          </p>
          <div
            className="grid grid-cols-4 gap-1 rounded-lg bg-background p-0.5"
            role="tablist"
            aria-orientation="horizontal"
            aria-label={t('editors.atlas.drawerTabsAria')}
            data-atlas-tools-tablist
          >
            {tabs.map(({ id, label, shortLabel, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    tabRefs.current[id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`atlas-drawer-tab-${id}`}
                  data-atlas-drawer-tab={id}
                  title={label}
                  aria-label={label}
                  aria-selected={selected}
                  aria-controls={`atlas-drawer-tabpanel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0.5 text-[10px] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    selected
                      ? 'border-primary bg-primary/20 text-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                      : 'border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-accent/15 hover:text-foreground'
                  }`}
                  onClick={() => selectTab(id)}
                  onKeyDown={(ev) => handleTabKeyDown(id, ev)}
                >
                  <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                  <span className="w-full max-w-full truncate text-center">{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable workspace body */}
      <div className="space-y-3 p-3">
        {interiorContextBar}

        <div
          role="tabpanel"
          id={`atlas-drawer-tabpanel-${activeTab}`}
          aria-labelledby={`atlas-drawer-tab-${activeTab}`}
          data-atlas-drawer-panel={activeTab}
          tabIndex={0}
          className="space-y-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {activeTab === 'landscape' ? (
            <AtlasThreeWorldbuildingPanels {...worldbuilding} section="landscape" />
          ) : null}

          {activeTab === 'city' ? (
            <>
              <AtlasThreeWorldbuildingPanels {...worldbuilding} section="city" />
              {terraConaEnabled && canEdit && !isPlayerView && setPlacingAssetId && setMovingBuildingId ? (
                <div className="border-t border-border pt-3">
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
              {canEdit && !isPlayerView && toolsSlot ? (
                <div data-atlas-tools-dungeon-section>{toolsSlot}</div>
              ) : null}
            </>
          ) : null}

          {activeTab === 'play' ? (
            <>
              {buildingInspectorSlot}
              <section
                data-atlas-tool-group="playmode"
                className="space-y-2"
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
                  ).map(({ id, label, hint, Icon, editOnly }) => {
                    const active = activeTool === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={editOnly && (!canEdit || isPlayerView)}
                        aria-pressed={active}
                        data-atlas-3d-tool={id}
                        title={hint}
                        className={`flex min-h-11 min-w-0 flex-col items-start justify-center gap-0.5 rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                            : 'border-border bg-background text-foreground hover:border-accent'
                        }`}
                        onClick={() => setTool(id)}
                      >
                        <span className="flex w-full min-w-0 items-center gap-1 text-[11px] font-semibold">
                          <Icon className="size-4 shrink-0" weight="regular" aria-hidden />
                          <span className="truncate">{label}</span>
                        </span>
                        <span
                          className={`w-full max-w-full truncate pl-5 text-[10px] ${
                            active ? 'text-primary-foreground' : 'text-muted-foreground'
                          }`}
                        >
                          {hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
              <AtlasThreePlayAndInspectors {...playAndInspectors} />
              {!hasPlayInspectorContent ? (
                <p className="rounded-md border border-border bg-background px-3 py-2 text-[11px] text-muted-foreground">
                  {t('editors.atlas.playInspectorEmpty')}
                </p>
              ) : null}
            </>
          ) : null}

          {activeTab === 'world' ? (
            <AtlasThreeAtmosphereAndSearch {...atmosphereAndSearch} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
