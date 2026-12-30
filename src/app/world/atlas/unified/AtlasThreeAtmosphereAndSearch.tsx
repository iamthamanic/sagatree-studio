/**
 * AtlasThreeAtmosphereAndSearch — Atmosphere/weather/style/roofs controls, floor
 * switcher, spatial edit prefs, feature search, Terra Cona asset library, and slots
 * extracted from AtlasThreeWorkstation.tsx.
 */
import { useEffect, useState, type Dispatch, type MutableRefObject, type ReactNode, type SetStateAction } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Cube,
  Eye,
  EyeSlash,
  MagnifyingGlass,
  Moon,
  Plus,
  SpeakerHigh,
  SpeakerSlash,
  Stack,
  Sun,
  SunHorizon,
  UserCircle,
} from '@phosphor-icons/react';
import { Button } from '../../../../shared/ui/button';
import { Input } from '../../../../shared/ui/input';
import {
  ATLAS_GRAPHICS_PRESETS,
  MAX_BUILDING_FLOOR_LEVEL,
  getAtlasPrefabById,
  type AtlasAtmosphereState,
  type AtlasFogPreset,
  type AtlasGraphicsPresetId,
  type AtlasMapScale,
  type AtlasTimeOfDayProfile,
  type AtlasWeatherPreset,
  type SpatialEditPreferences,
  type UnifiedCanvasDoc,
  type UnifiedCanvasToken,
} from '../../../../domains/world/atlas';
import type {
  AtlasThreeRuntime,
  AtlasThreeStyleMode,
} from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import { SpatialEditPreferencesSection } from './SpatialOperationConfirmDialog';

export function AtlasThreeAtmosphereAndSearch(props: {
  readonly look: 'outdoor' | 'indoor';
  readonly canEdit: boolean;
  readonly isPlayerView: boolean;
  readonly atmosphereBudget: { readonly tier: string; readonly maxRainParticles: number };
  readonly effectiveAtmosphere: AtlasAtmosphereState;
  readonly updateAtmosphere: (patch: Partial<AtlasAtmosphereState>) => void;
  readonly styleMode: AtlasThreeStyleMode;
  readonly setStyleMode: Dispatch<SetStateAction<AtlasThreeStyleMode>>;
  readonly graphicsPresetId?: AtlasGraphicsPresetId;
  readonly onGraphicsPresetChange?: (next: AtlasGraphicsPresetId) => void;
  readonly hideRoofs: boolean;
  readonly setHideRoofs: Dispatch<SetStateAction<boolean>>;
  readonly mapScale: AtlasMapScale;
  readonly floors: readonly { readonly level: number; readonly label: string }[];
  readonly activeFloorLevel: number | null;
  readonly onChangeActiveFloorLevel?: (level: number | null) => void;
  readonly onAddFloor?: () => void;
  readonly spatialPrefs: SpatialEditPreferences;
  readonly setConfirmGrow: (v: boolean) => void;
  readonly setConfirmCascade: (v: boolean) => void;
  readonly doc: UnifiedCanvasDoc;
  readonly featureQuery: string;
  readonly setFeatureQuery: Dispatch<SetStateAction<string>>;
  readonly filteredTokens: readonly UnifiedCanvasToken[];
  readonly filteredObjects: readonly UnifiedCanvasDoc['objects'][number][];
  readonly selectedId: string | null;
  readonly setSelectedId: Dispatch<SetStateAction<string | null>>;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly hudSpan: number;
  readonly referenceImageSlot?: ReactNode;
}) {
  const { t } = useLocale();
  const { canEdit, isPlayerView, effectiveAtmosphere, updateAtmosphere, runtimeRef } = props;
  const presetLabel = (id: AtlasGraphicsPresetId) =>
    id === 'high'
      ? t('editors.atlas.graphicsHigh')
      : id === 'balanced'
        ? t('editors.atlas.graphicsBalanced')
        : t('editors.atlas.graphicsLite');
  const [audioMuted, setAudioMuted] = useState(() => runtimeRef.current?.getAudioState().muted ?? true);
  const [audioVolume, setAudioVolume] = useState(() =>
    Math.round((runtimeRef.current?.getAudioState().masterVolume ?? 0.65) * 100),
  );
  useEffect(() => {
    const state = runtimeRef.current?.getAudioState();
    if (!state) return;
    setAudioMuted(state.muted);
    setAudioVolume(Math.round(state.masterVolume * 100));
  }, [runtimeRef]);
  return (
    <>
      <div className="space-y-2.5" data-atlas-atmosphere-panel>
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
            data-atlas-atmosphere-budget={props.atmosphereBudget.tier}
            className="shrink-0 rounded border border-border/80 bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
          >
            {props.atmosphereBudget.tier.toUpperCase()} · {props.atmosphereBudget.maxRainParticles}
          </span>
        </div>
        {props.look === 'outdoor' ? (
          <>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label="Lichtstimmung">
              {(
                [
                  { id: 'day', label: 'Tag', Icon: Sun },
                  { id: 'evening', label: 'Abend', Icon: SunHorizon },
                  { id: 'night', label: 'Nacht', Icon: Moon },
                ] as const satisfies readonly { readonly id: AtlasTimeOfDayProfile; readonly label: string; readonly Icon: typeof Sun }[]
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={!canEdit || isPlayerView}
                  data-atlas-lighting-mode={id}
                  aria-pressed={effectiveAtmosphere.timeOfDay === id}
                  className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded border px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    effectiveAtmosphere.timeOfDay === id
                      ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                      : 'border-border bg-background/60 text-foreground hover:border-accent'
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
                ] as const satisfies readonly { readonly id: AtlasFogPreset; readonly label: string; readonly Icon: typeof CloudFog }[]
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={!canEdit || isPlayerView}
                  data-atlas-fog-preset={id}
                  aria-pressed={effectiveAtmosphere.fogPreset === id}
                  className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded border px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    effectiveAtmosphere.fogPreset === id
                      ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                      : 'border-border bg-background/60 text-foreground hover:border-accent'
                  }`}
                  onClick={() =>
                    updateAtmosphere({ fogPreset: id, fogDensity: id === 'dense' ? 0.85 : id === 'mist' ? 0.45 : 0 })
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
                ] as const satisfies readonly { readonly id: AtlasWeatherPreset; readonly label: string; readonly Icon: typeof CloudRain }[]
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={!canEdit || isPlayerView}
                  data-atlas-weather-preset={id}
                  aria-pressed={effectiveAtmosphere.weather === id}
                  className={`flex min-h-11 min-w-0 items-center justify-center gap-1 rounded border px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    effectiveAtmosphere.weather === id
                      ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                      : 'border-border bg-background/60 text-foreground hover:border-accent'
                  }`}
                  onClick={() =>
                    updateAtmosphere({ weather: id, rainIntensity: id === 'storm' ? 0.9 : id === 'rain' ? 0.55 : 0 })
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
              aria-pressed={props.styleMode === st.id}
              className={`min-h-11 min-w-0 rounded border px-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                props.styleMode === st.id
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                  : 'border-border bg-background text-foreground hover:border-accent'
              }`}
              onClick={() => props.setStyleMode(st.id)}
            >
              {st.label}
            </button>
          ))}
        </div>
        {props.graphicsPresetId && props.onGraphicsPresetChange ? (
          <div className="space-y-1.5 border-t border-border/60 pt-2" data-atlas-drawer-graphics-quality>
            <p className="text-[11px] font-semibold text-foreground">
              {t('editors.atlas.graphicsQualityHeading')}
            </p>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label={t('editors.atlas.graphicsQualityAria')}>
              {ATLAS_GRAPHICS_PRESETS.map((p) => {
                const active = props.graphicsPresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-atlas-drawer-graphics-preset={p.id}
                    aria-pressed={active}
                    className={`min-h-11 min-w-0 rounded border px-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                        : 'border-border bg-background text-foreground hover:border-accent'
                    }`}
                    onClick={() => props.onGraphicsPresetChange?.(p.id)}
                  >
                    <span className="truncate">{presetLabel(p.id)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        <button
          type="button"
          aria-pressed={props.hideRoofs}
          className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            props.hideRoofs
              ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
              : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
          }`}
          onClick={() => props.setHideRoofs((v) => !v)}
        >
          {props.hideRoofs ? <EyeSlash className="size-4" weight="regular" aria-hidden /> : <Eye className="size-4" weight="regular" aria-hidden />}
          <span>{props.hideRoofs ? 'Innenräume sichtbar (Dächer aus)' : 'Dächer ausblenden / Innenräume'}</span>
        </button>
        <div className="flex items-center gap-2 border-t border-border/60 pt-2" data-solavis-audio-controls>
          <button
            type="button"
            data-solavis-audio-toggle
            aria-pressed={!audioMuted}
            aria-label={audioMuted ? 'Szenen-Audio einschalten' : 'Szenen-Audio stummschalten'}
            className={`flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              !audioMuted
                ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                : 'border-border bg-background/60 text-foreground hover:border-accent hover:text-accent'
            }`}
            onClick={() => {
              const nextMuted = !audioMuted;
              setAudioMuted(nextMuted);
              runtimeRef.current?.setAudioMuted(nextMuted);
            }}
          >
            {audioMuted ? (
              <SpeakerSlash className="size-4 shrink-0" weight="regular" aria-hidden />
            ) : (
              <SpeakerHigh className="size-4 shrink-0" weight="regular" aria-hidden />
            )}
            <span>{audioMuted ? 'Ton aus' : 'Ton an'}</span>
          </button>
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-[10px] font-semibold text-muted-foreground">
            <span className="sr-only">Master-Lautstärke</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={audioVolume}
              data-solavis-audio-volume
              aria-label="Master-Lautstärke"
              className="h-11 min-h-11 min-w-0 flex-1 cursor-pointer appearance-none bg-transparent accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-slider-runnable-track]:h-2 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-border [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-moz-range-track]:h-2 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-border [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary"
              onChange={(e) => {
                const next = Number(e.target.value);
                setAudioVolume(next);
                runtimeRef.current?.setAudioMasterVolume(next / 100);
              }}
            />
            <span className="w-8 shrink-0 text-right font-mono tabular-nums">{audioVolume}%</span>
          </label>
        </div>
      </div>

      {(props.mapScale === 'interior' || props.floors.length > 1) && props.onChangeActiveFloorLevel ? (
        <div className="space-y-2 border-t border-border/80 pt-3" data-atlas-floor-switcher>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <Stack className="size-3.5 text-primary" aria-hidden />
              Stockwerke ({props.floors.length})
            </span>
            {canEdit && !isPlayerView && props.onAddFloor ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 gap-1 px-2.5 text-xs hover:border-accent hover:text-accent"
                data-atlas-floor-add
                disabled={props.floors.some((f) => f.level >= MAX_BUILDING_FLOOR_LEVEL)}
                title={
                  props.floors.some((f) => f.level >= MAX_BUILDING_FLOOR_LEVEL)
                    ? `Maximal ${MAX_BUILDING_FLOOR_LEVEL}. OG erreicht`
                    : 'Nächstes Stockwerk hinzufügen'
                }
                onClick={props.onAddFloor}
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
              aria-pressed={props.activeFloorLevel === null}
              className={`min-h-11 rounded border px-2.5 text-xs font-semibold transition-colors ${
                props.activeFloorLevel === null
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background/60 text-foreground hover:border-accent'
              }`}
              onClick={() => props.onChangeActiveFloorLevel!(null)}
            >
              Alle
            </button>
            {props.floors.map((fl) => (
              <button
                key={fl.level}
                type="button"
                data-atlas-floor-btn={String(fl.level)}
                aria-pressed={props.activeFloorLevel === fl.level}
                className={`min-h-11 rounded border px-2.5 text-xs font-semibold transition-colors ${
                  props.activeFloorLevel === fl.level
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background/60 text-foreground hover:border-accent'
                }`}
                onClick={() => props.onChangeActiveFloorLevel!(fl.level)}
              >
                {fl.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <SpatialEditPreferencesSection
        prefs={props.spatialPrefs}
        onChangeConfirmGrow={props.setConfirmGrow}
        onChangeConfirmCascade={props.setConfirmCascade}
      />

      <div className="space-y-2 border-t border-border/80 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">Objekte &amp; Tokens</span>
          <span className="font-mono text-[10px] text-muted-foreground">
            {props.doc.objects.length + (props.doc.tokens?.length ?? 0)}
          </span>
        </div>
        <div className="relative">
          <MagnifyingGlass
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={props.featureQuery}
            onChange={(e) => props.setFeatureQuery(e.target.value)}
            placeholder="Elemente suchen…"
            className="min-h-11 pl-8 text-xs"
            aria-label="Kartenobjekte durchsuchen"
          />
        </div>
        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
          {props.filteredTokens.map((tk) => (
            <button
              key={tk.id}
              type="button"
              data-atlas-token-list-item={tk.id}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded border px-2 text-left text-xs ${
                props.selectedId === tk.id
                  ? 'border-primary bg-primary/15 font-semibold text-foreground'
                  : 'border-border/70 hover:border-accent'
              }`}
              onClick={() => {
                props.setSelectedId(tk.id);
                runtimeRef.current?.flyTo(tk.x, tk.y, Math.min(props.hudSpan, 145));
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
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{tk.kind}</span>
            </button>
          ))}
          {props.filteredObjects.map((obj) => {
            const objPrefabDef = obj.prefab ? getAtlasPrefabById(obj.prefab.prefabId) : null;
            return (
              <button
                key={obj.id}
                type="button"
                className={`flex min-h-11 w-full items-center justify-between gap-2 rounded border px-2 text-left text-xs ${
                  props.selectedId === obj.id
                    ? 'border-primary bg-primary/15 font-semibold text-foreground'
                    : 'border-border/70 hover:border-accent'
                }`}
                onClick={() => {
                  props.setSelectedId(obj.id);
                  runtimeRef.current?.flyTo(obj.x, obj.y, Math.min(props.hudSpan, 145));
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
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{obj.id}</span>
              </button>
            );
          })}
          {props.filteredTokens.length === 0 && props.filteredObjects.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-muted-foreground">Keine passenden Objekte gefunden.</p>
          ) : null}
        </div>
      </div>

      {props.referenceImageSlot ? (
        <div className="mt-3 border-t border-border pt-3">{props.referenceImageSlot}</div>
      ) : null}
    </>
  );
}
