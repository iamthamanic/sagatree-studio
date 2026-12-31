/**
 * AtlasThreeBottomTaskbar — Bottom-center scale, zoom, grid, snap, and rotating
 * compass taskbar extracted from AtlasThreeWorkstation.tsx.
 */
import type { MutableRefObject } from 'react';
import { GridFour, Magnet } from '@phosphor-icons/react';
import type { AtlasThreeRuntime } from '../../../../infrastructure/world/atlas-three';
import { useLocale } from '../../../../lib/i18n';
import type { DragSession } from './atlasThreeWorkstationTypes';

export function AtlasThreeBottomTaskbar(props: {
  readonly hudCoords: string;
  readonly hudYawDeg: number;
  readonly scaleHud: { readonly shortLabel: string; readonly zoomLevel: number; readonly detailTitleDe: string };
  readonly showGrid: boolean;
  readonly onToggleGrid: () => void;
  readonly canEdit: boolean;
  readonly snapEnabled: boolean;
  readonly onToggleSnap: () => void;
  readonly onZoomByFactor: (factor: number) => void;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
}) {
  const { runtimeRef, dragRef } = props;
  const { t } = useLocale();
  return (
    <div
      className="pointer-events-auto absolute bottom-16 left-1/2 z-[6] flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-xl border border-border/90 bg-card/92 px-2 py-1 shadow-xl backdrop-blur-md sm:bottom-3"
      data-atlas-bottom-taskbar
      role="region"
      aria-label="Kartenmaßstab und Navigation"
    >
      <button
        type="button"
        data-atlas-hud-coords
        className="hidden min-h-11 items-center whitespace-nowrap border-r border-border/80 pr-2.5 font-mono text-[11px] tabular-nums text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
        title={props.scaleHud.detailTitleDe}
        onClick={() => runtimeRef.current?.resetCamera()}
      >
        {props.hudCoords}
      </button>

      <button
        type="button"
        className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm font-bold text-foreground transition-colors hover:bg-accent/20 hover:text-accent"
        aria-label="Herauszoomen"
        onClick={() => props.onZoomByFactor(1.35)}
      >
        −
      </button>

      <button
        type="button"
        data-atlas-scale-readout
        data-atlas-zoom-level={props.scaleHud.zoomLevel}
        className="min-h-11 min-w-[4.2rem] rounded-md px-1.5 font-mono text-xs font-bold tabular-nums text-foreground transition-colors hover:bg-muted/60"
        title={props.scaleHud.detailTitleDe}
        onClick={() => runtimeRef.current?.resetCamera()}
      >
        {props.scaleHud.shortLabel}
      </button>

      <button
        type="button"
        className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm font-bold text-foreground transition-colors hover:bg-accent/20 hover:text-accent"
        aria-label="Hineinzoomen"
        onClick={() => props.onZoomByFactor(0.74)}
      >
        +
      </button>

      <div className="mx-0.5 h-5 w-px bg-border/80" aria-hidden />

      <button
        type="button"
        data-atlas-grid-toggle
        aria-pressed={props.showGrid}
        title="Kampfgrid ein-/ausblenden (G)"
        aria-label="Kampfgrid ein-/ausblenden"
        className={`flex min-h-11 min-w-11 items-center justify-center rounded-md transition-colors ${
          props.showGrid
            ? 'bg-primary/20 text-primary'
            : 'text-muted-foreground hover:bg-accent/20 hover:text-accent'
        }`}
        onClick={props.onToggleGrid}
      >
        <GridFour className="size-4" aria-hidden />
      </button>

      {props.canEdit ? (
        <button
          type="button"
          data-atlas-snap-toggle
          aria-pressed={props.snapEnabled}
          title="Raster- & Winkel-Snap ein-/ausschalten (M · Shift invertiert)"
          aria-label="Raster-Snap ein-/ausschalten"
          className={`flex min-h-11 min-w-11 items-center justify-center rounded-md transition-colors ${
            props.snapEnabled
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent/20 hover:text-accent'
          }`}
          onClick={props.onToggleSnap}
        >
          <Magnet className="size-4" aria-hidden />
        </button>
      ) : null}

      <button
        type="button"
        data-atlas-compass-dial
        title={t('editors.atlas.compassTouchpadTooltip')}
        aria-label={t('editors.atlas.compassAria', { deg: props.hudYawDeg })}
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
            transform: `translateX(-50%) rotate(${props.hudYawDeg}deg)`,
          }}
          aria-hidden
        />
        <span className="font-mono tabular-nums">{props.hudYawDeg}°</span>
      </button>
    </div>
  );
}
