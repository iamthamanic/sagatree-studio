/**
 * UnifiedAtlasLayersChrome2d — Places navigation and layer visibility/lock switches
 * extracted from UnifiedAtlasEditor.tsx.
 */
import { Button } from '../../../../shared/ui/button';
import {
  ATLAS_PROTOTYPE_LAYER_LABELS,
  type AtlasMapPin,
  type AtlasMapScale,
  type UnifiedCanvasDoc,
  type UnifiedCanvasLayerId,
} from '../../../../domains/world/atlas';
import type { AtlasRect } from '../../../../domains/world/map';
import { ELDORIA_NODES, LAYER_LABELS } from './eldoria-scene';

export function UnifiedAtlasLayersChrome2d(props: {
  readonly isDemo: boolean;
  readonly mapScale: AtlasMapScale;
  readonly mapWorldRect: AtlasRect;
  readonly mapPins?: readonly AtlasMapPin[] | null;
  readonly activePlaceId?: string | null;
  readonly workingDoc: UnifiedCanvasDoc;
  readonly canEdit: boolean;
  readonly onGoToRect: (rect: AtlasRect) => void;
  readonly onFocusMapPin: (id: string) => void;
  readonly onSetLayer: (id: UnifiedCanvasLayerId, on: boolean) => void;
  readonly onSetLayerLocked: (id: UnifiedCanvasLayerId, locked: boolean) => void;
  readonly isLayerLocked: (id: UnifiedCanvasLayerId) => boolean;
}) {
  const { isDemo, mapScale, mapWorldRect, mapPins, activePlaceId, workingDoc, canEdit } = props;
  return (
    <div className="space-y-3" data-atlas-layers-chrome>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {isDemo ? 'Zoom-Stufen · Demo' : 'Orte auf dieser Karte'}
      </p>
      <p className="text-[11px] text-muted-foreground">
        {isDemo
          ? 'Eldoria → Dornhain → Kupferlaterne.'
          : 'Klick zoomt zum Ort. Doppelklick auf die Karte zoomt hinein.'}
      </p>
      <nav className="space-y-1" aria-label="Kartenstruktur" data-atlas-zoom-stages>
        {isDemo ? (
          <>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted"
              onClick={() => props.onGoToRect(mapWorldRect)}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-xs">
                ◎
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">Weltkarte</span>
            </button>
            {ELDORIA_NODES.filter((n) => n.id !== 'world').map((n) => (
              <button
                key={n.id}
                type="button"
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted"
                onClick={() => props.onGoToRect(n.area)}
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-xs">
                  {n.id === 'city' ? '⌂' : '◇'}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{n.label}</span>
              </button>
            ))}
          </>
        ) : mapPins && mapPins.length > 0 ? (
          mapPins.map((pin) => (
            <button
              key={pin.id}
              type="button"
              data-atlas-pin-nav={pin.id}
              aria-current={pin.id === activePlaceId ? 'true' : undefined}
              className={`flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm ${
                pin.id === activePlaceId ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
              }`}
              onClick={() => props.onFocusMapPin(pin.id)}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-xs">
                {pin.kind === 'place' || pin.kind === 'building' ? '⌂' : pin.kind === 'room' ? '▧' : '◇'}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{pin.label}</span>
            </button>
          ))
        ) : (
          <p className="px-2 text-xs text-muted-foreground">
            Noch keine Orte auf dieser Karte verortet.
          </p>
        )}
      </nav>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Ebenen · Sicht · Sperre
      </p>
      <div className="space-y-1" data-atlas-layer-switches>
        {(isDemo ? LAYER_LABELS : ATLAS_PROTOTYPE_LAYER_LABELS).map((l) => {
          const canvasId = (
            isDemo ? l.id : (l as (typeof ATLAS_PROTOTYPE_LAYER_LABELS)[number]).canvasLayer
          ) as UnifiedCanvasLayerId;
          return (
            <div
              key={l.id}
              className="flex min-h-11 items-center gap-2 text-sm"
              data-atlas-layer-row={l.id}
            >
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  data-atlas-layer={l.id}
                  checked={workingDoc.layers[canvasId]}
                  disabled={!canEdit}
                  onChange={(e) => props.onSetLayer(canvasId, e.target.checked)}
                  aria-label={`${l.label} sichtbar`}
                />
                <span className="min-w-0 flex-1 truncate">{l.label}</span>
              </label>
              <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  data-atlas-layer-lock={l.id}
                  checked={props.isLayerLocked(canvasId)}
                  disabled={!canEdit}
                  onChange={(e) => props.onSetLayerLocked(canvasId, e.target.checked)}
                  aria-label={`${l.label} sperren`}
                />
                Sperre
              </label>
            </div>
          );
        })}
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        onClick={() => props.onGoToRect(mapWorldRect)}
      >
        {isDemo || mapScale === 'world' ? 'Zur Weltkarte' : 'Ganze Karte zeigen'}
      </Button>
    </div>
  );
}
