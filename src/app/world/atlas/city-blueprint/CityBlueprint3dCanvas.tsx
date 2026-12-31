/**
 * CityBlueprint3dCanvas — Solavis-backed 3D city viewport for any compiled `CityBlueprintV1`.
 * Mounts `AtlasThreeCitySceneRuntime`, exposes `window.__sagatreeCity3d` for deterministic QA,
 * projects clickable landmark pins, and opens the building interior inspector on selection.
 * Location: src/app/world/atlas/city-blueprint/CityBlueprint3dCanvas.tsx
 */
import { useEffect, useRef, useState } from 'react';
import {
  Bridge,
  Compass,
  DoorOpen,
  EyeSlash,
  Mountains,
  X,
} from '@phosphor-icons/react';
import type { AtlasGraphicsPresetId } from '../../../../domains/world/atlas';
import type { CityBlueprintV1 } from '../../../../domains/world/city-blueprint';
import {
  AtlasThreeCitySceneRuntime,
  type City3dCameraPreset,
  type City3dProjectedPin,
  type City3dRuntimeStats,
  type TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import { Button } from '../../../../shared/ui/button';

type City3dDebugHandle = {
  readonly getStats: () => City3dRuntimeStats | null;
  readonly setCameraPreset: (preset: City3dCameraPreset, instant?: boolean) => void;
  readonly focusBlueprintPoint: (bx: number, by: number, distance?: number, pitch?: number) => void;
  readonly setCameraAngles: (params: {
    targetX?: number;
    targetY?: number;
    targetZ?: number;
    distance?: number;
    yaw?: number;
    pitch?: number;
  }) => void;
};

declare global {
  interface Window {
    __sagatreeCity3d?: City3dDebugHandle;
  }
}

export function CityBlueprint3dCanvas(props: {
  readonly blueprint: CityBlueprintV1;
  readonly isPlayerView: boolean;
  readonly graphicsPresetId?: AtlasGraphicsPresetId;
  readonly focusRequest?: { readonly x: number; readonly y: number; readonly seq: number } | null;
  readonly onEnterTerraConaBuilding?: (hit: TerraConaBuildingPickHit) => void;
}) {
  const {
    blueprint,
    isPlayerView,
    graphicsPresetId = 'balanced',
    focusRequest,
    onEnterTerraConaBuilding,
  } = props;
  const { t } = useLocale();

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<AtlasThreeCitySceneRuntime | null>(null);
  const [stats, setStats] = useState<City3dRuntimeStats | null>(null);
  const [pins, setPins] = useState<readonly City3dProjectedPin[]>([]);
  const [selectedHit, setSelectedHit] = useState<TerraConaBuildingPickHit | null>(null);
  const [activePreset, setActivePreset] = useState<City3dCameraPreset>('overview');
  const [showPins, setShowPins] = useState(true);

  const presetRef = useRef<AtlasGraphicsPresetId>(graphicsPresetId);
  presetRef.current = graphicsPresetId;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const runtime = new AtlasThreeCitySceneRuntime({
      canvas,
      presetId: presetRef.current,
      onProjectedPins: (next) => setPins(next),
      onPickBuilding: (hit) => setSelectedHit(hit),
      onStats: (next) => setStats(next),
    });
    runtimeRef.current = runtime;

    window.__sagatreeCity3d = {
      getStats: () => runtime.getStats(),
      setCameraPreset: (preset, instant) => runtime.setCameraPreset(preset, instant),
      focusBlueprintPoint: (bx, by, distance, pitch) =>
        runtime.focusBlueprintPoint(bx, by, distance, pitch),
      setCameraAngles: (params) => runtime.setCameraAngles(params),
    };

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        runtime.resize(rect.width, rect.height);
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      delete window.__sagatreeCity3d;
      runtime.dispose();
      runtimeRef.current = null;
    };
  }, []);

  useEffect(() => {
    runtimeRef.current?.setPreset(graphicsPresetId);
  }, [graphicsPresetId]);

  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    setSelectedHit(null);
    setPins([]);
    setActivePreset('overview');
    setStats((prev) => (prev ? { ...prev, ready: false } : prev));
    void rt.loadBlueprint(blueprint, isPlayerView);
  }, [blueprint, isPlayerView]);

  useEffect(() => {
    if (!focusRequest || !runtimeRef.current) return;
    runtimeRef.current.focusBlueprintPoint(focusRequest.x, focusRequest.y, 240, 0.5);
  }, [focusRequest]);

  const applyPreset = (preset: City3dCameraPreset): void => {
    setActivePreset(preset);
    runtimeRef.current?.setCameraPreset(preset, false);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-[260px] w-full min-w-0 overflow-hidden bg-[#10212a]"
      data-city-blueprint-3d-wrap
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label={t('editors.atlas.city3d.canvasAria')}
        data-city-blueprint-3d-canvas
        data-city-3d-slug={blueprint.slug}
        data-city-3d-ready={stats?.ready ? 'true' : 'false'}
        data-city-3d-bridges={String(stats?.bridgesPlaced ?? 0)}
        data-city-3d-landmarks={String(stats?.landmarksPlaced ?? 0)}
        data-city-3d-lots={String(stats?.lotsPlaced ?? 0)}
        data-city-3d-resolution={String(stats?.resolution ?? 0)}
      />

      {/* Projected landmark pins (Zero-Spoiler filtered inside compiler; never inside aria-hidden) */}
      {showPins ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {pins.map((pin) =>
            pin.visible ? (
              <button
                key={pin.id}
                type="button"
                data-city-3d-pin={pin.id}
                data-city-3d-pin-gm-only={pin.gmOnly ? 'true' : undefined}
                style={{ left: `${pin.x}px`, top: `${pin.y}px` }}
                className={`pointer-events-auto absolute flex min-h-11 -translate-x-1/2 items-center gap-1 rounded-md border border-border/90 bg-card/95 px-2 text-[10px] font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  pin.gmOnly ? 'translate-y-[42%]' : '-translate-y-full'
                }`}
                onClick={() => {
                  const lm = blueprint.landmarks.find((l) => l.id === pin.id);
                  if (lm) {
                    runtimeRef.current?.focusBlueprintPoint(lm.x, lm.y, 240, 0.48);
                  }
                }}
              >
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
                  {pin.pin}
                </span>
                <span className="max-w-[9rem] truncate">{pin.name}</span>
                {pin.gmOnly ? <EyeSlash className="size-3 shrink-0 text-accent" weight="bold" aria-hidden /> : null}
              </button>
            ) : null,
          )}
        </div>
      ) : null}

      {/* Camera preset bar (flat matte tokens, >= 44px touch targets) */}
      <div
        className="absolute bottom-3 left-3 z-[3] flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card/95 p-1"
        role="group"
        aria-label={t('editors.atlas.city3d.cameraPresetsAria')}
      >
        <button
          type="button"
          data-city-3d-preset="overview"
          aria-pressed={activePreset === 'overview'}
          onClick={() => applyPreset('overview')}
          className={`flex min-h-11 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            activePreset === 'overview'
              ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
              : 'text-foreground hover:bg-accent hover:text-accent-foreground'
          }`}
        >
          <Compass className="size-4 shrink-0" weight="regular" aria-hidden />
          <span>{t('editors.atlas.city3d.presetOverview')}</span>
        </button>
        {stats && stats.bridgesCompiled > 0 ? (
          <button
            type="button"
            data-city-3d-preset="bridge"
            aria-pressed={activePreset === 'bridge'}
            onClick={() => applyPreset('bridge')}
            className={`flex min-h-11 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              activePreset === 'bridge'
                ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                : 'text-foreground hover:bg-accent hover:text-accent-foreground'
            }`}
          >
            <Bridge className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>{t('editors.atlas.city3d.presetBridge')}</span>
          </button>
        ) : null}
        <button
          type="button"
          data-city-3d-preset="center"
          aria-pressed={activePreset === 'center'}
          onClick={() => applyPreset('center')}
          className={`flex min-h-11 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            activePreset === 'center'
              ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
              : 'text-foreground hover:bg-accent hover:text-accent-foreground'
          }`}
        >
          <Mountains className="size-4 shrink-0" weight="regular" aria-hidden />
          <span>{t('editors.atlas.city3d.presetCenter')}</span>
        </button>
        <button
          type="button"
          aria-pressed={showPins}
          onClick={() => setShowPins((v) => !v)}
          className={`flex min-h-11 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            showPins
              ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
              : 'text-foreground hover:bg-accent hover:text-accent-foreground'
          }`}
        >
          <span>{t('editors.atlas.city3d.pinsToggle')}</span>
        </button>
      </div>

      {/* Live city metrics pill */}
      {stats ? (
        <div
          className="pointer-events-none absolute right-3 top-3 z-[3] flex items-center gap-2 rounded-lg border border-border bg-card/90 px-2.5 py-1 font-mono text-[10px] text-foreground"
          data-city-3d-stats-pill
        >
          <span>{`${stats.resolution}×${stats.resolution}`}</span>
          <span>·</span>
          <span>{`${stats.bridgesPlaced}/${stats.bridgesCompiled} Br`}</span>
          <span>·</span>
          <span>{`${stats.landmarksPlaced} LM`}</span>
          <span>·</span>
          <span>{`${stats.lotsPlaced} Lots`}</span>
        </div>
      ) : null}

      {/* Selected building inspector card (positioned top-right below stats pill so it never overlaps presets) */}
      {selectedHit ? (
        <div
          className="absolute right-3 top-12 z-[4] w-72 max-w-[calc(100%-1.5rem)] rounded-lg border border-border bg-card p-3"
          data-city-3d-inspector
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">
                {selectedHit.siteName ?? selectedHit.buildingId}
              </p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {`${selectedHit.assetId} · ${selectedHit.widthM ?? 0}×${selectedHit.depthM ?? 0} m`}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('editors.atlas.city3d.closeInspector')}
              onClick={() => setSelectedHit(null)}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="size-4" weight="regular" aria-hidden />
            </button>
          </div>
          {!isPlayerView && selectedHit.gmNote ? (
            <p className="mt-2 rounded border border-accent/40 bg-accent/10 p-2 text-xs text-foreground">
              {selectedHit.gmNote}
            </p>
          ) : null}
          {onEnterTerraConaBuilding ? (
            <Button
              type="button"
              size="sm"
              className="mt-2 min-h-11 w-full gap-1.5 text-xs font-semibold"
              onClick={() => onEnterTerraConaBuilding(selectedHit)}
            >
              <DoorOpen className="size-4 shrink-0" weight="regular" aria-hidden />
              <span>{t('editors.atlas.city3d.enterInterior')}</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      {!stats?.ready ? (
        <div
          className="pointer-events-none absolute left-3 top-3 z-[3] rounded-md border border-border bg-card/95 px-2.5 py-1 text-xs font-semibold text-foreground"
          role="status"
        >
          {t('editors.atlas.city3d.loading')}
        </div>
      ) : null}
    </div>
  );
}
