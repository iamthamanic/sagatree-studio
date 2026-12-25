/**
 * AtlasThreeTopHud — Top-center floating glass pill (Back/Return/Edit, topBarExtra,
 * camera mode switcher) extracted from AtlasThreeWorkstation.tsx.
 */
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowUUpLeft, PencilSimple } from '@phosphor-icons/react';
import type { AtlasMapScale, AtlasZoomLayerState } from '../../../../domains/world/atlas';
import type { AtlasThreeCameraMode } from '../../../../infrastructure/world/atlas-three';

export function AtlasThreeTopHud(props: {
  readonly layersOpen: boolean;
  readonly toolsOpen: boolean;
  readonly onBackToTerraConaCity?: () => void;
  readonly isChildDocumentEditMode: boolean;
  readonly onReturnToWorld?: () => void;
  readonly hasParentMap: boolean;
  readonly onHierarchyBack?: () => void;
  readonly onTriggerSmoothOut: () => void;
  readonly canEdit: boolean;
  readonly hasRequestEditMap: boolean;
  readonly zoomLayerState: AtlasZoomLayerState;
  readonly onOpenMapForEditing: (mapId: string, placeId: string | null) => void;
  readonly topBarExtra?: ReactNode;
  readonly forcedTopDown: boolean;
  readonly mapScale: AtlasMapScale;
  readonly terraConaEnabled: boolean;
  readonly cameraMode: AtlasThreeCameraMode;
  readonly onSwitchCameraMode: (mode: AtlasThreeCameraMode) => void;
}) {
  return (
    <div
      className={`pointer-events-none order-3 ${
        props.layersOpen || props.toolsOpen ? 'hidden lg:flex' : 'flex'
      } w-full min-w-0 items-center justify-center @[68rem]/atlas-stage:order-2 @[68rem]/atlas-stage:w-auto @[68rem]/atlas-stage:flex-1`}
      data-atlas-workstation-topbar
    >
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-border/90 bg-card/90 p-1 shadow-lg backdrop-blur-md @[68rem]/atlas-stage:flex-nowrap">
        {props.onBackToTerraConaCity ? (
          <button
            type="button"
            data-terra-cona-back-to-city
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title="Zurück zur vorherigen Stadt- und Kameraposition"
            onClick={props.onBackToTerraConaCity}
          >
            <ArrowLeft className="size-4 shrink-0" weight="regular" aria-hidden />
            <span>Zurück zur Stadt</span>
          </button>
        ) : props.isChildDocumentEditMode && props.onReturnToWorld ? (
          <button
            type="button"
            data-atlas-return-world
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground"
            title="Ohne Speichern zur Weltkarte zurückkehren und vorherige Kamera wiederherstellen"
            onClick={props.onReturnToWorld}
          >
            <ArrowUUpLeft className="size-3.5 shrink-0" aria-hidden />
            <span>Zurück zur Welt</span>
          </button>
        ) : props.hasParentMap && props.onHierarchyBack ? (
          <button
            type="button"
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-border/70 px-2 text-xs font-semibold text-foreground hover:border-accent hover:text-accent"
            title="Eine Ebene höher (oder einfach rauszoomen)"
            onClick={props.onTriggerSmoothOut}
          >
            <ArrowUUpLeft className="size-3.5 shrink-0" aria-hidden />
            <span>Hoch</span>
          </button>
        ) : null}

        {!props.isChildDocumentEditMode &&
        props.canEdit &&
        props.hasRequestEditMap &&
        !props.zoomLayerState.isWorldRoot &&
        props.zoomLayerState.activeMapId ? (
          <button
            type="button"
            data-atlas-open-edit-focused
            className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/70 bg-primary/15 px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent hover:text-accent-foreground"
            title={`„${props.zoomLayerState.activeLabelDe}“ als Einzelkarte zum Bearbeiten öffnen`}
            onClick={() =>
              props.onOpenMapForEditing(
                props.zoomLayerState.activeMapId!,
                props.zoomLayerState.activePlaceId,
              )
            }
          >
            <PencilSimple className="size-3.5 shrink-0" aria-hidden />
            <span>Bearbeiten</span>
          </button>
        ) : null}

        {props.topBarExtra}

        {!props.forcedTopDown ? (
          <>
            <div className="hidden h-5 w-px bg-border/80 sm:block" aria-hidden />

            <div
              className="flex items-center rounded-lg bg-background/60 p-0.5"
              role="group"
              aria-label="Kameramodus"
            >
              {(
                [
                  { id: 'diorama-oblique', label: 'Diorama' },
                  {
                    id: 'ortho-topdown',
                    label:
                      props.mapScale === 'interior' ||
                      (props.terraConaEnabled && props.mapScale === 'world')
                        ? 'Draufsicht'
                        : 'Satellit',
                  },
                  { id: 'perspective', label: 'Perspektive' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-atlas-camera-mode={m.id}
                  aria-pressed={props.cameraMode === m.id}
                  className={`min-h-11 min-w-11 whitespace-nowrap rounded-md px-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary @[72rem]/atlas-stage:px-2 ${
                    props.cameraMode === m.id
                      ? 'bg-primary text-primary-foreground hover:bg-accent hover:text-accent-foreground'
                      : 'text-muted-foreground hover:text-accent'
                  }`}
                  onClick={() => props.onSwitchCameraMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
