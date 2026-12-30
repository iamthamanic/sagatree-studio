/**
 * AtlasThreeRoadToolPanel — Contextual spline-road authoring panel (#1500 / #1485).
 * Location: src/app/world/atlas/unified/AtlasThreeRoadToolPanel.tsx
 *
 * Uses Tief-Obsidian / Warmes Papier tokens, filled Petrol active tabs, Gold hover,
 * Phosphor icons only, >= 44px touch targets, and full DE/EN i18n.
 */
import { ArrowUUpLeft, Check, Magnet, Path, SquareHalf, Tree, Warning, X } from '@phosphor-icons/react';
import {
  ATLAS_ROAD_KINDS,
  ATLAS_ROAD_PRESETS,
  ATLAS_ROAD_VERGE_KINDS,
  type AtlasRoadKind,
  type AtlasRoadVergeKind,
} from '../../../../domains/world/atlas';
import type { AtlasThreeRoadSplineController } from './useAtlasThreeRoadSpline';

function roadKindLabel(kind: AtlasRoadKind, t: (k: string) => string): string {
  if (kind === 'alley') return t('editors.atlas.roadKindAlley');
  if (kind === 'avenue') return t('editors.atlas.roadKindAvenue');
  return t('editors.atlas.roadKindStreet');
}

function vergeLabel(verge: AtlasRoadVergeKind, t: (k: string) => string): string {
  if (verge === 'cobble') return t('editors.atlas.roadVergeCobble');
  if (verge === 'green') return t('editors.atlas.roadVergeGreen');
  if (verge === 'alley_trees') return t('editors.atlas.roadVergeAlleyTrees');
  return t('editors.atlas.roadVergeNone');
}

export function AtlasThreeRoadToolPanel({
  road,
  t,
}: {
  readonly road: AtlasThreeRoadSplineController;
  readonly t: (key: string) => string;
}) {
  const { preview } = road;
  return (
    <div
      data-atlas-road-panel
      className="space-y-2.5 rounded-lg border border-border bg-background/60 p-2.5"
    >
      <div className="flex items-center gap-1.5">
        <Path className="size-4 shrink-0 text-primary" weight="regular" aria-hidden />
        <p className="text-xs font-semibold text-foreground">{t('editors.atlas.roadTitle')}</p>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">{t('editors.atlas.roadHint')}</p>

      {/* Road Type & Width Presets */}
      <div className="grid grid-cols-3 gap-1">
        {ATLAS_ROAD_KINDS.map((kind) => {
          const preset = ATLAS_ROAD_PRESETS[kind];
          const active = road.roadKind === kind;
          return (
            <button
              key={kind}
              type="button"
              data-atlas-road-kind={kind}
              aria-pressed={active}
              className={`flex min-h-11 flex-col items-center justify-center rounded border px-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
              }`}
              onClick={() => road.setRoadKind(kind)}
            >
              <span className="truncate">{roadKindLabel(kind, t)}</span>
              <span className={`font-mono text-[10px] ${active ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>
                {preset.widthM} m
              </span>
            </button>
          );
        })}
      </div>

      {/* Curve Mode */}
      <div className="grid grid-cols-2 gap-1">
        {(['curve', 'straight'] as const).map((mode) => {
          const active = road.curveMode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-atlas-road-curve={mode}
              aria-pressed={active}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                  : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
              }`}
              onClick={() => road.setCurveMode(mode)}
            >
              {mode === 'curve' ? <Path className="size-3.5" aria-hidden /> : <SquareHalf className="size-3.5" aria-hidden />}
              <span>{mode === 'curve' ? t('editors.atlas.roadCurveMode') : t('editors.atlas.roadStraightMode')}</span>
            </button>
          );
        })}
      </div>

      {/* Side Verges */}
      <div className="space-y-1">
        <p className="text-[11px] font-medium text-muted-foreground">{t('editors.atlas.roadVergeLabel')}</p>
        <div className="grid grid-cols-2 gap-1">
          {ATLAS_ROAD_VERGE_KINDS.map((v) => {
            const active = road.verge === v;
            return (
              <button
                key={v}
                type="button"
                data-atlas-road-verge={v}
                aria-pressed={active}
                className={`flex min-h-11 items-center justify-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
                    : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
                }`}
                onClick={() => road.setVerge(v)}
              >
                {v === 'alley_trees' ? <Tree className="size-3.5" aria-hidden /> : null}
                <span className="truncate">{vergeLabel(v, t)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Snap Toggles */}
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          data-atlas-road-snap="ortho"
          aria-pressed={road.orthoSnap}
          className={`flex min-h-11 items-center justify-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            road.orthoSnap
              ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
              : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
          }`}
          onClick={() => road.setOrthoSnap(!road.orthoSnap)}
        >
          <span>{t('editors.atlas.roadSnapOrtho')}</span>
        </button>
        <button
          type="button"
          data-atlas-road-snap="junction"
          aria-pressed={road.junctionSnap}
          className={`flex min-h-11 items-center justify-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            road.junctionSnap
              ? 'border-primary bg-primary text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground'
              : 'border-border bg-card text-foreground hover:border-accent hover:text-accent'
          }`}
          onClick={() => road.setJunctionSnap(!road.junctionSnap)}
        >
          <Magnet className="size-3.5" aria-hidden />
          <span className="truncate">{t('editors.atlas.roadSnapJunction')}</span>
        </button>
      </div>

      {/* Live Ghost Preview Readout */}
      {preview ? (
        <div
          data-atlas-road-preview-hud
          className="space-y-1 rounded border border-border/80 bg-card px-2.5 py-2 font-mono text-[11px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{t('editors.atlas.roadLengthLabel')}</span>
            <span className="font-semibold text-foreground">{preview.lengthM.toFixed(1)} m</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{t('editors.atlas.roadBridgesLabel')}</span>
            <span className="font-semibold text-foreground">{preview.bridgeSpans.length}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{t('editors.atlas.roadCostLabel')}</span>
            <span className="font-semibold text-foreground">~{preview.estimatedCost}</span>
          </div>
          {preview.hasSharpCornerWarning ? (
            <div className="flex items-center gap-1 pt-1 font-sans text-[11px] text-destructive">
              <Warning className="size-3.5 shrink-0" aria-hidden />
              <span>{t('editors.atlas.roadSharpCornerHint')}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Draft Actions */}
      {road.draftPoints.length > 0 ? (
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            data-atlas-road-commit
            disabled={!road.canCommit}
            className="flex min-h-11 items-center justify-center gap-1 rounded border border-primary bg-primary px-2 text-xs font-semibold text-primary-foreground hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40"
            onClick={() => road.commitDraft()}
          >
            <Check className="size-3.5" aria-hidden />
            <span className="truncate">{t('editors.atlas.roadBuild')}</span>
          </button>
          <button
            type="button"
            data-atlas-road-undo-pt
            className="flex min-h-11 items-center justify-center gap-1 rounded border border-border bg-card px-2 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => road.undoDraftPoint()}
          >
            <ArrowUUpLeft className="size-3.5" aria-hidden />
            <span className="truncate">{t('editors.atlas.roadUndoPoint')}</span>
          </button>
          <button
            type="button"
            data-atlas-road-cancel
            className="flex min-h-11 items-center justify-center gap-1 rounded border border-border bg-card px-2 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => road.cancelDraft()}
          >
            <X className="size-3.5" aria-hidden />
            <span className="truncate">{t('editors.atlas.roadCancel')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
