/**
 * CityBlueprintPanel — Adaptive 2D Stadtplan workstation panel orchestrating toolbar,
 * lazy blueprint loading, Zero-Spoiler GM/Spieler projection, +Haus street-snap, +Pin,
 * SVG handout export, Preset-Picker modal, and 3D interior linking.
 * Location: src/app/world/atlas/city-blueprint/CityBlueprintPanel.tsx
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowsInSimple, ArrowsOutSimple, Buildings, Compass, DownloadSimple, Eye, EyeSlash,
  GridFour, HouseLine, MapPin, SlidersHorizontal,
} from '@phosphor-icons/react';
import {
  addManualLandmark, addManualLot, projectCityBlueprintForViewer, snapBuildingToNearestStreet,
  type CityBlueprintCapitalIndexEntry, type CityBlueprintV1,
} from '../../../../domains/world/city-blueprint';
import {
  TERRA_CONA_REALMS, getTerraConaAssetPhysicalMeta, makeCityBlueprintBuildingId,
  resolveBlueprintLandmarkAssetId, resolveBlueprintLotAssetId, terraConaBlueprintPlaceBySlug,
} from '../../../../domains/world/terra-cona';
import type { TerraConaBuildingPickHit } from '../../../../infrastructure/world/atlas-three';
import { cityBlueprintLoader } from '../../../../infrastructure/world/city-blueprint';
import { useLocale } from '../../../../lib/i18n';
import { Button } from '../../../../shared/ui/button';
import { CityBlueprintCanvas2d, type CityBlueprintSelectionHit } from './CityBlueprintCanvas2d';
import {
  DEFAULT_CITY_BLUEPRINT_LAYERS,
  type CityBlueprintEditMode,
  type CityBlueprintLayerFlags,
  type CityBlueprintMapTheme,
} from './city-blueprint-palette';
import { CityBlueprintPresetPicker } from './CityBlueprintPresetPicker';
import { CityBlueprintLeftSidebar, CityBlueprintRightSidebar } from './CityBlueprintSidebars';
import { downloadCityBlueprintSvg } from './city-blueprint-svg-export';

export function CityBlueprintPanel(props: {
  readonly initialSlug?: string;
  readonly originWorld?: string;
  readonly canEdit: boolean;
  readonly forcedPlayerView: boolean;
  readonly compact?: boolean;
  readonly editedBySlug?: Record<string, CityBlueprintV1>;
  readonly onEditedBySlugChange?: (updater: (prev: Record<string, CityBlueprintV1>) => Record<string, CityBlueprintV1>) => void;
  readonly toolbarLead?: ReactNode;
  readonly onActiveSlugChange?: (slug: string) => void;
  readonly onOpen3dCity?: (slug: string) => void;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
  readonly expanded2d?: boolean;
  readonly onToggleExpand2d?: () => void;
}) {
  const {
    initialSlug = '16-dornell', originWorld = 'Terra Cona', canEdit, forcedPlayerView, compact = false,
    editedBySlug: controlledEdits, onEditedBySlugChange, toolbarLead, onActiveSlugChange, onOpen3dCity,
    onEnterTerraConaBuilding, expanded2d = false, onToggleExpand2d,
  } = props;
  const { t } = useLocale();

  const [capitals, setCapitals] = useState<readonly CityBlueprintCapitalIndexEntry[]>([]);
  const [realmSlug, setRealmSlug] = useState('16-dornell');
  const [activeSlug, setActiveSlug] = useState(initialSlug);
  const [baseBp, setBaseBp] = useState<CityBlueprintV1 | null>(null);
  const [localEdits, setLocalEdits] = useState<Record<string, CityBlueprintV1>>({});
  const editedBySlug = controlledEdits ?? localEdits;
  const updateEditedBySlug = useCallback(
    (updater: (prev: Record<string, CityBlueprintV1>) => Record<string, CityBlueprintV1>) => {
      if (onEditedBySlugChange) onEditedBySlugChange(updater);
      else setLocalEdits(updater);
    },
    [onEditedBySlugChange],
  );
  const editedBySlugRef = useRef(editedBySlug);
  editedBySlugRef.current = editedBySlug;
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gmPlayerPreview, setGmPlayerPreview] = useState(false);
  const [editMode, setEditMode] = useState<CityBlueprintEditMode>('inspect');
  const [mapTheme, setMapTheme] = useState<CityBlueprintMapTheme>('parchment');
  const [layers, setLayers] = useState<CityBlueprintLayerFlags>(DEFAULT_CITY_BLUEPRINT_LAYERS);
  const [selection, setSelection] = useState<CityBlueprintSelectionHit | null>(null);
  const [lastSnapText, setLastSnapText] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number; seq: number } | null>(null);
  const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoomPct, setZoomPct] = useState(100);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'map' | 'places' | 'inspector'>('map');

  const bootSlugRef = useRef(initialSlug);
  const onActiveSlugChangeRef = useRef(onActiveSlugChange);
  onActiveSlugChangeRef.current = onActiveSlugChange;
  const activeLoadAcRef = useRef<AbortController | null>(null);
  const effectivePlayerView = forcedPlayerView || !canEdit || gmPlayerPreview;
  const activeMode: CityBlueprintEditMode = canEdit && !effectivePlayerView ? editMode : 'inspect';

  const loadPlace = useCallback(
    (file: string, slug: string, nextRealmSlug: string, externalSignal?: AbortSignal) => {
      activeLoadAcRef.current?.abort();
      const localAc = new AbortController();
      activeLoadAcRef.current = localAc;
      if (externalSignal) {
        if (externalSignal.aborted) localAc.abort();
        else externalSignal.addEventListener('abort', () => localAc.abort(), { once: true });
      }
      setLoading(true);
      setErrorMsg(null);
      cityBlueprintLoader
        .loadBlueprintByFile(file, { signal: localAc.signal, isPlayerView: forcedPlayerView })
        .then((bp) => {
          if (localAc.signal.aborted) return;
          setBaseBp(bp); setActiveSlug(slug); setRealmSlug(nextRealmSlug);
          setSelection(null); setLastSnapText(null);
          const half = Math.round((bp.bounds.width || 1000) * 0.5);
          setHoverCoord({ x: half, y: half });
          onActiveSlugChangeRef.current?.(slug);
        })
        .catch((err: unknown) => {
          if (localAc.signal.aborted) return;
          setErrorMsg(err instanceof Error ? err.message : 'Stadtplan konnte nicht geladen werden.');
        })
        .finally(() => {
          if (!localAc.signal.aborted) setLoading(false);
        });
    },
    [forcedPlayerView],
  );

  const applyLocalBlueprint = useCallback((bp: CityBlueprintV1, slug: string, nextRealmSlug?: string) => {
    setBaseBp(bp);
    setActiveSlug(slug);
    if (nextRealmSlug) setRealmSlug(nextRealmSlug);
    setSelection(null);
    setLastSnapText(null);
    const half = Math.round((bp.bounds.width || 1000) * 0.5);
    setHoverCoord({ x: half, y: half });
  }, []);

  const findPlace = (list: readonly CityBlueprintCapitalIndexEntry[], slug: string, fallback = false) => {
    const cap = list.find((c) => c.slug === slug) ?? list.find((c) => c.settlements?.some((s) => s.slug === slug)) ?? (fallback ? list.find((c) => c.slug === '16-dornell') ?? list[0] : undefined);
    if (!cap) return null;
    const sett = cap.settlements?.find((s) => s.slug === slug);
    return { cap, file: sett ? sett.file : cap.file, slug: sett ? sett.slug : cap.slug };
  };

  useEffect(() => {
    const ac = new AbortController();
    const targetSlug = bootSlugRef.current;
    cityBlueprintLoader
      .loadCatalogIndex({ signal: ac.signal, isPlayerView: forcedPlayerView })
      .then((cat) => {
        if (ac.signal.aborted) return;
        setCapitals(cat.cities);
        const existingCustom = editedBySlugRef.current[targetSlug];
        if (existingCustom) { applyLocalBlueprint(existingCustom, targetSlug, existingCustom.realmSlug); setLoading(false); return; }
        const hit = findPlace(cat.cities, targetSlug, true);
        if (hit) loadPlace(hit.file, hit.slug, hit.cap.slug, ac.signal);
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : 'Index konnte nicht geladen werden.');
        setLoading(false);
      });
    return () => { ac.abort(); activeLoadAcRef.current?.abort(); };
  }, [applyLocalBlueprint, forcedPlayerView, loadPlace]);

  // Keep Split 2D panel synced when initialSlug prop actually changes (never override modal-internal switching).
  const prevInitialSlugRef = useRef(initialSlug);
  useEffect(() => {
    if (prevInitialSlugRef.current === initialSlug) return;
    prevInitialSlugRef.current = initialSlug;
    if (!initialSlug || initialSlug === activeSlug || capitals.length === 0) return;
    const edited = editedBySlugRef.current[initialSlug];
    if (edited) { applyLocalBlueprint(edited, initialSlug, edited.realmSlug); return; }
    const hit = findPlace(capitals, initialSlug);
    if (hit) loadPlace(hit.file, hit.slug, hit.cap.slug);
  }, [initialSlug, activeSlug, capitals, applyLocalBlueprint, loadPlace]);

  const rawActiveBp = editedBySlug[activeSlug] ?? baseBp;
  const visibleBp = useMemo(
    () => (rawActiveBp ? projectCityBlueprintForViewer(rawActiveBp, { isPlayerView: effectivePlayerView }) : null),
    [rawActiveBp, effectivePlayerView],
  );

  useEffect(() => {
    if (!effectivePlayerView || !selection) return;
    const stillVisible =
      selection.kind === 'landmark'
        ? visibleBp?.landmarks.some((l) => l.id === selection.item.id)
        : visibleBp?.lots.some((l) => l.id === selection.item.id);
    if (!stillVisible) {
      setSelection(null);
      setLastSnapText(null);
    }
  }, [effectivePlayerView, selection, visibleBp]);

  const activeRealmCap = useMemo(() => capitals.find((c) => c.slug === realmSlug) ?? capitals[0] ?? null, [capitals, realmSlug]);
  const mediumSetts = useMemo(() => (activeRealmCap?.settlements ?? []).filter((s) => s.tier === 'medium'), [activeRealmCap]);
  const smallSetts = useMemo(() => (activeRealmCap?.settlements ?? []).filter((s) => s.tier === 'small'), [activeRealmCap]);

  const stepCapital = (delta: -1 | 1) => {
    if (capitals.length === 0) return;
    const idx = Math.max(0, capitals.findIndex((c) => c.slug === realmSlug));
    const next = capitals[(idx + delta + capitals.length) % capitals.length]!;
    loadPlace(next.file, next.slug, next.slug);
  };

  const handlePlaceAt = (wx: number, wy: number) => {
    if (!rawActiveBp || !canEdit || effectivePlayerView) return;
    if (activeMode === 'house') {
      const snap = snapBuildingToNearestStreet(rawActiveBp, wx, wy);
      const { blueprint: nextBp, lot } = addManualLot(rawActiveBp, { x: wx, y: wy });
      updateEditedBySlug((prev) => ({ ...prev, [activeSlug]: nextBp }));
      setSelection({ kind: 'lot', item: lot });
      setLastSnapText(`${snap.streetName} · ${snap.angleDeg}°`);
      return;
    }
    if (activeMode === 'landmark') {
      const nextPin = rawActiveBp.landmarks.reduce((m, l) => Math.max(m, l.pin), 0) + 1;
      const { blueprint: nextBp, landmark } = addManualLandmark(rawActiveBp, {
        x: wx,
        y: wy,
        name: `Neues Gebäude #${nextPin}`,
        gmOnly: false,
      });
      updateEditedBySlug((prev) => ({ ...prev, [activeSlug]: nextBp }));
      setSelection({ kind: 'landmark', item: landmark });
      setLastSnapText(null);
    }
  };

  const handleClearEdits = () => {
    updateEditedBySlug((prev) => {
      if (!(activeSlug in prev)) return prev;
      const next = { ...prev };
      delete next[activeSlug];
      return next;
    });
    setSelection(null);
    setLastSnapText(null);
  };

  const handleEnterInterior = () => {
    if (!visibleBp || !selection || !onEnterTerraConaBuilding) return;
    const item = selection.item;
    if (effectivePlayerView && item.gmOnly) return;
    const parentPlace = terraConaBlueprintPlaceBySlug(visibleBp.slug);
    const parentCapital = parentPlace?.capitalName ?? activeRealmCap?.name ?? visibleBp.name;
    const realm = TERRA_CONA_REALMS.find((r) => r.id === parentPlace?.realmId) ?? TERRA_CONA_REALMS.find((r) => r.capital === parentCapital) ?? TERRA_CONA_REALMS[0]!;
    const resolvedAssetId = selection.kind === 'landmark'
      ? resolveBlueprintLandmarkAssetId(realm, selection.item, Math.max(0, visibleBp.landmarks.findIndex((l) => l.id === item.id)))
      : resolveBlueprintLotAssetId(realm, selection.item, Math.max(0, visibleBp.lots.findIndex((l) => l.id === item.id)));
    const physMeta = getTerraConaAssetPhysicalMeta(resolvedAssetId);
    const hit: TerraConaBuildingPickHit = {
      capital: parentCapital, realm: parentPlace?.realmName ?? visibleBp.realm ?? originWorld,
      buildingId: makeCityBlueprintBuildingId(visibleBp.slug, item.id), assetId: resolvedAssetId,
      landmark: selection.kind === 'landmark', kind: parentPlace?.tier === 'capital' || visibleBp.isCapital ? 'capital_building' : 'secondary_town',
      ...(parentPlace && parentPlace.tier !== 'capital' ? { siteName: parentPlace.name } : {}),
      customName: selection.kind === 'landmark' ? item.name : item.name ?? `Parzelle ${item.id}`,
      rotationRad: (item.rot * Math.PI) / 180, scale: 1, isCustom: Boolean(item.manual), hasOverride: false,
      worldX: item.x, worldY: 0, worldZ: item.y, radiusWu: Math.max(2, Math.max(item.w, item.d) * 0.5),
      widthM: physMeta.widthM, depthM: physMeta.depthM, heightM: physMeta.heightM,
      archetype: physMeta.archetype, roofStyle: physMeta.roofStyle, defaultBasement: physMeta.defaultBasement,
      ...(item.gmOnly ? { interiorSecretForPlayers: true } : {}),
    };
    onEnterTerraConaBuilding(hit);
  };

  return (
    <div
      data-city-blueprint-panel
      data-city-blueprint-compact={compact ? 'true' : undefined}
      className="@container/city-bp flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground"
    >
      <header className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card px-2 py-1.5">
        {toolbarLead}
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <button type="button" className="flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border bg-background text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Vorherige Hauptstadt" onClick={() => stepCapital(-1)}>
            <ArrowLeft className="size-4" aria-hidden />
          </button>
          <select aria-label="Hauptstadt wählen" value={realmSlug} onChange={(e) => { const next = capitals.find((c) => c.slug === e.target.value); if (next) loadPlace(next.file, next.slug, next.slug); }} className="h-11 max-w-[13rem] truncate rounded-md border border-border bg-background px-2 text-xs font-bold text-foreground hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {capitals.map((c) => (<option key={c.slug} value={c.slug}>{String(c.number).padStart(2, '0')} {c.name}</option>))}
          </select>
          <button type="button" className="flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border bg-background text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Nächste Hauptstadt" onClick={() => stepCapital(1)}>
            <ArrowRight className="size-4" aria-hidden />
          </button>
          <Button type="button" variant="outline" data-city-blueprint-open-presets className="min-h-11 gap-1 px-2.5 text-xs" onClick={() => setPresetsOpen(true)}>
            <GridFour className="size-4" aria-hidden />
            {t('editors.atlas.cityBlueprint.presetsButton')}
          </Button>
          {onToggleExpand2d ? (
            <Button
              type="button"
              variant="outline"
              data-city-blueprint-expand-2d
              aria-pressed={expanded2d}
              className="min-h-11 gap-1 px-2.5 text-xs"
              onClick={onToggleExpand2d}
            >
              {expanded2d ? <ArrowsInSimple className="size-4" aria-hidden /> : <ArrowsOutSimple className="size-4" aria-hidden />}
              {expanded2d ? t('editors.atlas.cityBlueprint.splitMode') : t('editors.atlas.cityBlueprint.expand2d')}
            </Button>
          ) : null}
          {onOpen3dCity ? (
            <Button type="button" variant="default" data-city-blueprint-open-3d-city className="min-h-11 gap-1 px-2.5 text-xs font-semibold" onClick={() => onOpen3dCity(activeSlug)}>
              <Buildings className="size-4" aria-hidden />
              {t('editors.atlas.open3dCity')}
            </Button>
          ) : null}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {!forcedPlayerView && canEdit ? (
            <button
              type="button"
              data-city-blueprint-view-toggle
              aria-pressed={gmPlayerPreview}
              onClick={() => setGmPlayerPreview((v) => !v)}
              className={`flex min-h-11 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                gmPlayerPreview
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:border-accent hover:text-accent'
              }`}
            >
              {gmPlayerPreview ? <EyeSlash className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              {gmPlayerPreview ? t('editors.atlas.cityBlueprint.viewPlayer') : t('editors.atlas.cityBlueprint.viewGm')}
            </button>
          ) : null}

          {canEdit && !effectivePlayerView ? (
            <div className="flex items-center rounded-md border border-border bg-background p-0.5" role="group" aria-label="Bau-Modus">
              {(
                [
                  { id: 'inspect', label: t('editors.atlas.cityBlueprint.modeInspect'), icon: Compass },
                  { id: 'house', label: t('editors.atlas.cityBlueprint.modeHouse'), icon: HouseLine },
                  { id: 'landmark', label: t('editors.atlas.cityBlueprint.modeLandmark'), icon: MapPin },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  data-city-blueprint-mode={id}
                  aria-pressed={activeMode === id}
                  onClick={() => setEditMode(id)}
                  className={`flex min-h-11 items-center gap-1 rounded px-2 text-xs font-semibold transition-colors ${
                    activeMode === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-accent'
                  }`}
                >
                  <Icon className="size-3.5" aria-hidden />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="flex items-center rounded-md border border-border bg-background p-0.5" role="group" aria-label="Kartenstil">
            {(['parchment', 'dark'] as const).map((th) => (
              <button
                key={th}
                type="button"
                data-city-blueprint-theme={th}
                aria-pressed={mapTheme === th}
                onClick={() => setMapTheme(th)}
                className={`min-h-11 rounded px-2 text-xs font-semibold transition-colors ${
                  mapTheme === th ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-accent'
                }`}
              >
                {th === 'parchment' ? t('editors.atlas.cityBlueprint.themeParchment') : t('editors.atlas.cityBlueprint.themeDark')}
              </button>
            ))}
          </div>

          <Button
            type="button" variant="outline" data-city-blueprint-export-svg disabled={!visibleBp} className="min-h-11 gap-1 px-2.5 text-xs"
            onClick={() => { if (visibleBp) downloadCityBlueprintSvg(visibleBp, { theme: mapTheme, isPlayerView: effectivePlayerView, layers }); }}
          >
            <DownloadSimple className="size-4" aria-hidden />
            {t('editors.atlas.cityBlueprint.exportSvg')}
          </Button>
        </div>
      </header>

      {!compact ? (
        <div className="flex items-center gap-1 border-b border-border bg-card px-2 py-1 @[56rem]/city-bp:hidden">
          {(['map', 'places', 'inspector'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={mobilePane === tab}
              onClick={() => setMobilePane(tab)}
              className={`min-h-11 flex-1 rounded-md text-xs font-semibold ${
                mobilePane === tab ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-accent'
              }`}
            >
              {tab === 'map' ? t('editors.atlas.cityBlueprint.modeBlueprint2d') : tab === 'places' ? t('editors.atlas.cityBlueprint.placesInRealm') : t('editors.atlas.cityBlueprint.inspectorTitle')}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={`grid min-h-0 flex-1 overflow-hidden ${
          compact ? 'grid-cols-1' : 'grid-cols-1 @[56rem]/city-bp:grid-cols-[13.5rem_minmax(0,1fr)_14.5rem]'
        }`}
      >
        {!compact ? (
          <aside className={`${mobilePane === 'places' ? 'flex' : 'hidden'} min-h-0 flex-col border-r border-border bg-background @[56rem]/city-bp:flex`}>
            <CityBlueprintLeftSidebar
              visibleBp={visibleBp}
              originWorld={originWorld}
              activeRealmCap={activeRealmCap}
              mediumSetts={mediumSetts}
              smallSetts={smallSetts}
              activeSlug={activeSlug}
              layers={layers}
              canClearEdits={canEdit && !effectivePlayerView && activeSlug in editedBySlug}
              onLoadPlace={loadPlace}
              onToggleLayer={(key, checked) => setLayers((prev) => ({ ...prev, [key]: checked }))}
              onResetView={() => setResetSignal((n) => n + 1)}
              onClearEdits={handleClearEdits}
            />
          </aside>
        ) : null}

        <main className={`${compact || mobilePane === 'map' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col @[56rem]/city-bp:flex`}>
          <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
            {loading && !visibleBp ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Stadtplan wird geladen…</div>
            ) : errorMsg ? (
              <div className="flex h-full items-center justify-center p-4 text-sm text-destructive" role="alert">{errorMsg}</div>
            ) : visibleBp ? (
              <CityBlueprintCanvas2d
                blueprint={visibleBp}
                theme={mapTheme}
                isPlayerView={effectivePlayerView}
                canEdit={canEdit}
                mode={activeMode}
                layers={layers}
                selectedId={selection?.item.id ?? null}
                resetSignal={resetSignal}
                focusPoint={focusPoint}
                onSelect={(hit) => {
                  setSelection(hit);
                  setLastSnapText(null);
                  if (hit && !compact && mobilePane === 'map') setMobilePane('inspector');
                }}
                onPlaceAt={handlePlaceAt}
                onHoverCoord={(x, y) => setHoverCoord({ x: Math.round(x), y: Math.round(y) })}
                onZoomChange={setZoomPct}
              />
            ) : null}
          </div>
          <footer className="flex items-center justify-between gap-2 border-t border-border bg-card px-3 py-1 font-mono text-[10px] text-muted-foreground">
            <span>X {hoverCoord.x} · Z {hoverCoord.y}</span>
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="size-3" aria-hidden />
              {zoomPct} % · © OpenStreetMap contributors
            </span>
          </footer>
        </main>

        {!compact ? (
          <aside className={`${mobilePane === 'inspector' ? 'flex' : 'hidden'} min-h-0 flex-col border-l border-border bg-background @[56rem]/city-bp:flex`}>
            <CityBlueprintRightSidebar
              visibleBp={visibleBp}
              selection={selection}
              lastSnapText={lastSnapText}
              canEnterInterior={Boolean(onEnterTerraConaBuilding)}
              onEnterInterior={handleEnterInterior}
              onSelectLandmark={(lm) => {
                setSelection({ kind: 'landmark', item: lm });
                setLastSnapText(null);
                setFocusPoint({ x: lm.x, y: lm.y, seq: Date.now() });
              }}
            />
          </aside>
        ) : null}
      </div>

      <CityBlueprintPresetPicker
        open={presetsOpen} onOpenChange={setPresetsOpen} activeSlug={activeSlug} originWorld={originWorld}
        isPlayerView={effectivePlayerView} canCreateCustom={canEdit && !effectivePlayerView}
        onSelectTemplate={(entry) => loadPlace(entry.file, entry.slug, entry.realmSlug)}
        onCreateFromBlueprint={(bp) => {
          activeLoadAcRef.current?.abort(); applyLocalBlueprint(bp, bp.slug);
          updateEditedBySlug((prev) => ({ ...prev, [bp.slug]: bp }));
          setLoading(false); setErrorMsg(null); setResetSignal((n) => n + 1);
          onActiveSlugChangeRef.current?.(bp.slug);
        }}
      />
    </div>
  );
}
