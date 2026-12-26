/**
 * UnifiedAtlas2dHeaderChrome — mobile Ebenen Sheet, 2D surface bar, demo badge,
 * and 2D pin overlay buttons extracted from UnifiedAtlasEditor.tsx.
 * Location: src/app/world/atlas/unified/UnifiedAtlas2dHeaderChrome.tsx
 */
import type { ReactNode } from 'react';
import { atlasInteractionModeLabelDe } from '../../../../domains/world/atlas';
import { Button } from '../../../../shared/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../../../../shared/ui/sheet';

export function UnifiedAtlas2dHeaderChrome({
  isDemo,
  showDemoBadge,
  layersSheetOpen,
  setLayersSheetOpen,
  renderLayersChrome,
  onSwitchTo3d,
  surfaceActions,
}: {
  readonly isDemo: boolean;
  readonly showDemoBadge: boolean;
  readonly layersSheetOpen: boolean;
  readonly setLayersSheetOpen: (open: boolean) => void;
  readonly renderLayersChrome: () => ReactNode;
  readonly onSwitchTo3d: () => void;
  readonly surfaceActions: ReactNode;
}) {
  return (
    <>
      <div
        className="flex flex-wrap items-center gap-2 @[48rem]:hidden"
        data-atlas-interaction-hint
      >
        <p className="min-w-0 flex-1 text-[11px] text-muted-foreground">
          {atlasInteractionModeLabelDe('touch')} · Werkzeuge oben rechts.
        </p>
        <Sheet open={layersSheetOpen} onOpenChange={setLayersSheetOpen}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-atlas-layers-sheet-trigger
            >
              Ebenen
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-[min(100%,20rem)] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader>
              <SheetTitle>Ebenen & Orte</SheetTitle>
            </SheetHeader>
            <div className="mt-4" data-atlas-layers-sheet data-unified-chrome>
              {renderLayersChrome()}
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {!isDemo ? (
        <div className="flex flex-wrap items-center gap-2" data-atlas-surface-bar>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            data-atlas-surface-toggle
            aria-label="Zur 3D-Ansicht wechseln"
            onClick={onSwitchTo3d}
          >
            3D-Ansicht
          </Button>
          <p className="text-xs text-muted-foreground">
            Draufsicht — dieselben Objekt-IDs wie in 3D (gespeicherter Edit-Store).
          </p>
          {surfaceActions ? (
            <div className="ml-auto flex flex-wrap items-center gap-2" data-atlas-surface-actions>
              {surfaceActions}
            </div>
          ) : null}
        </div>
      ) : null}
      {showDemoBadge ? (
        <div
          className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground"
          data-unified-atlas-demo-badge
          role="status"
        >
          Beispielwelt / Demo — Eldoria → Dornhain → Kupferlaterne (nicht kanonisch). Zeichnungen
          speichern überschreibt den Demo-Hinweis.
        </div>
      ) : null}
    </>
  );
}

export function UnifiedAtlas2dPinButtons({
  pins,
  onFocusPin,
}: {
  readonly pins: readonly {
    readonly id: string;
    readonly label: string;
    readonly left: number;
    readonly top: number;
    readonly selected: boolean;
  }[];
  readonly onFocusPin: (id: string) => void;
}) {
  return (
    <>
      {pins.map((pin) => (
        <button
          key={pin.id}
          type="button"
          className={`absolute z-[5] min-h-11 -translate-x-1/2 -translate-y-full rounded-md border px-2.5 text-sm font-semibold shadow ${
            pin.selected
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card/90 text-foreground hover:border-accent'
          }`}
          style={{ left: pin.left, top: pin.top }}
          data-atlas-map-pin={pin.id}
          data-unified-chrome
          aria-label={`${pin.label} öffnen`}
          aria-pressed={pin.selected}
          onClick={() => onFocusPin(pin.id)}
        >
          {pin.label}
        </button>
      ))}
    </>
  );
}
