/**
 * AtlasThreePinOverlay — Terra Cona canonical map labels & hierarchical 3D pin
 * overlays with collision declutter extracted from AtlasThreeWorkstation.tsx.
 */
import type { MutableRefObject } from 'react';
import { CaretRight, MapPin } from '@phosphor-icons/react';
import {
  computeAtlasPinZoomPresentation,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasWorldSceneMapInput,
  type TerraConaBuildingEditsState,
} from '../../../../domains/world/atlas';
import {
  filterVisibleTerraConaMapLabels,
  resolveTerraConaLabelVisibility,
  type TerraConaCanonicalMapLabel,
  type TerraConaMapStyle,
} from '../../../../domains/world/terra-cona';
import type { AtlasWebglNavNode } from '../../../../domains/world/places';
import type {
  AtlasThreeProjectedPin,
  AtlasThreeRuntime,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasThreeToolId } from './atlasThreeWorkstationTypes';

export function AtlasThreePinOverlay(props: {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly terraConaEnabled: boolean;
  readonly mapScale: AtlasMapScale;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly canonicalTerraConaLabels: readonly TerraConaCanonicalMapLabel[];
  readonly terraConaEdits: TerraConaBuildingEditsState | null;
  readonly isPlayerView: boolean;
  readonly canEdit: boolean;
  readonly hudSpan: number;
  readonly activeTool: AtlasThreeToolId;
  readonly worldSceneGraphMaps: readonly AtlasWorldSceneMapInput[] | null;
  readonly focusTargetPlaceId: string | null;
  readonly zoomActivePlaceId: string | null;
  readonly activePlaceId: string | null;
  readonly projectedPins: readonly AtlasThreeProjectedPin[];
  readonly mapPins: readonly AtlasMapPin[];
  readonly stageSize: { readonly w: number; readonly h: number };
  readonly mapIdByPlaceId: ReadonlyMap<string, string>;
  readonly navNodeById: ReadonlyMap<string, AtlasWebglNavNode>;
  readonly onFocusNodeInWorld: (payload: {
    readonly placeId: string;
    readonly mapId: string;
    readonly labelDe: string;
    readonly worldRoot: boolean;
    readonly kind?: string;
    readonly sub?: string;
  }) => void;
  readonly onOpenMapForEditing: (mapId: string, placeId: string) => void;
}) {
  const {
    runtimeRef,
    terraConaEnabled,
    mapScale,
    terraConaMapStyle,
    canonicalTerraConaLabels,
    terraConaEdits,
    isPlayerView,
    canEdit,
    hudSpan,
    activeTool,
    worldSceneGraphMaps,
    focusTargetPlaceId,
    zoomActivePlaceId,
    activePlaceId,
    projectedPins,
    mapPins,
    stageSize,
    mapIdByPlaceId,
    navNodeById,
  } = props;

  if (terraConaEnabled && mapScale === 'world') {
    const rt = runtimeRef.current;
    if (!rt) return null;
    const isPolitical = terraConaMapStyle === 'political';
    const eligible = filterVisibleTerraConaMapLabels(
      canonicalTerraConaLabels,
      terraConaEdits,
      isPlayerView || !canEdit,
    )
      .map((label) => ({ label, vis: resolveTerraConaLabelVisibility(label.kind, hudSpan) }))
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

    const priority = (kind: string): number =>
      kind === 'capital' ? 3 : kind === 'state' ? 2 : kind === 'geography' ? 1 : 0;
    for (let iter = 0; iter < 5; iter += 1) {
      let moved = false;
      for (let i = 0; i < placed.length; i += 1) {
        for (let j = i + 1; j < placed.length; j += 1) {
          const a = placed[i]!;
          const b = placed[j]!;
          const dy = b.y - a.y;
          const ox = (a.w + b.w) * 0.48 - Math.abs(b.x - a.x);
          const oy = (a.h + b.h) * 0.56 - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            moved = true;
            const dir = dy >= 0 ? 1 : -1;
            const pa = priority(a.label.kind);
            const pb = priority(b.label.kind);
            if (pa > pb) b.y += dir * oy;
            else if (pb > pa) a.y -= dir * oy;
            else {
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
                runtimeRef.current?.setView({ x: label.x, z: label.z, span: targetSpan }, true);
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

  const isWorldMode = Boolean(worldSceneGraphMaps && worldSceneGraphMaps.length > 0);
  const focusedPlaceId = focusTargetPlaceId ?? zoomActivePlaceId ?? activePlaceId;
  const visibleEntries = projectedPins
    .filter((p) => p.visible)
    .map((pin) => ({
      pin,
      pres: computeAtlasPinZoomPresentation(pin, hudSpan, mapScale, {
        activePlaceId: zoomActivePlaceId ?? activePlaceId,
        totalPins: mapPins.length,
        isWorldSceneGraph: isWorldMode,
        projectedSpanPx: pin.projectedSpanPx,
        isFocused: Boolean(focusedPlaceId && focusedPlaceId === pin.id),
      }),
    }))
    .filter((entry) => entry.pres.visible)
    .sort((a, b) => {
      if (Boolean(a.pres.locked) !== Boolean(b.pres.locked)) return a.pres.locked ? -1 : 1;
      if (a.pres.tier !== b.pres.tier) return a.pres.tier - b.pres.tier;
      if (b.pres.opacity !== a.pres.opacity) return b.pres.opacity - a.pres.opacity;
      return (b.pin.projectedSpanPx ?? 0) - (a.pin.projectedSpanPx ?? 0);
    })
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
      if (entry.w >= stageW - 24) entry.x = stageW * 0.5;
      else entry.x = Math.min(stageW - 12 - entry.w * 0.5, Math.max(12 + entry.w * 0.5, entry.x));
    }
    if (stageH > topClear + botClear + 16) {
      if (!Number.isFinite(entry.y)) entry.y = stageH * 0.5;
      if (entry.h >= stageH - topClear - botClear) entry.y = (topClear + (stageH - botClear)) * 0.5;
      else entry.y = Math.min(stageH - botClear - entry.h * 0.5, Math.max(topClear + entry.h * 0.5, entry.y));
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
            if (aFixed) b.y += dir * overlapY * 1.04;
            else if (bFixed) a.y -= dir * overlapY * 1.04;
            else {
              const push = overlapY * 0.54;
              a.y -= dir * push;
              b.y += dir * push;
            }
          } else {
            const dir = dx >= 0 ? 1 : -1;
            if (aFixed) b.x += dir * overlapX * 1.04;
            else if (bFixed) a.x -= dir * overlapX * 1.04;
            else {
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
      <svg className="pointer-events-none absolute inset-0 z-[2] h-full w-full overflow-visible" aria-hidden>
        {placed.map(({ pin, pres, x, y }) => {
          if (!pres.showText) return null;
          const dist = Math.hypot(x - pin.left, y - pin.top);
          const accent = pres.tier === 1 ? '#94a3b8' : pres.tier === 2 ? '#06b6d4' : '#64748b';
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
                    worldSceneGraphMaps?.some((m) => m.id === targetMapId),
                );
                if (worldSceneGraphMaps && worldSceneGraphMaps.length > 0 && targetMapId && isPrimaryOwnerPin) {
                  props.onFocusNodeInWorld({
                    placeId: pin.id,
                    mapId: targetMapId,
                    labelDe: pin.label,
                    worldRoot: false,
                    kind: pin.kind,
                    sub: navNode?.sub,
                  });
                  return;
                }
                if (worldSceneGraphMaps && worldSceneGraphMaps.length > 0 && sourcePin) {
                  const targetSpan = Math.max(0.8, Math.min(hudSpan, (sourcePin.worldSpan ?? 4) * 1.15));
                  runtimeRef.current?.flyTo(sourcePin.x, sourcePin.y, targetSpan);
                  return;
                }
                if (targetMapId) props.onOpenMapForEditing(targetMapId, pin.id);
                else if (sourcePin) runtimeRef.current?.flyTo(sourcePin.x, sourcePin.y, Math.max(85, hudSpan * 0.52));
              }}
            >
              <span className={`flex items-center gap-1.5 whitespace-nowrap transition-colors ${tierPillClasses}`}>
                {pres.tier === 1 ? null : (
                  <MapPin
                    className={pres.tier === 2 ? 'size-3 shrink-0 text-primary' : 'size-3 shrink-0 text-muted-foreground'}
                    aria-hidden
                  />
                )}
                {pres.showText ? <span className="max-w-[165px] truncate">{pin.label}</span> : null}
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
}
