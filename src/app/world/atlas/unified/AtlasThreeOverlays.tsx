/**
 * AtlasThreeOverlays — portal transition, SCM confirm dialog, drag breach
 * badge, and spatial error toast extracted from AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/AtlasThreeOverlays.tsx
 */
import type { MutableRefObject } from 'react';
import type { WorldOperationPlan } from '../../../../domains/world/atlas';
import {
  AtlasPortalTransitionOverlay,
  type AtlasPortalTransitionState,
} from './AtlasPortalTransitionOverlay';
import { SpatialOperationConfirmDialog } from './SpatialOperationConfirmDialog';
import type { AtlasSpatialContainmentAdapter } from './useSpatialEditPreferences';

export function AtlasThreeOverlays({
  portalTransition,
  pendingSpatialPlan,
  setPendingSpatialPlan,
  dismissPromptFor,
  spatialContainmentRef,
  dragBoundaryBreach,
  spatialErrorDe,
  setSpatialErrorDe,
}: {
  readonly portalTransition: AtlasPortalTransitionState | null;
  readonly pendingSpatialPlan: WorldOperationPlan | null;
  readonly setPendingSpatialPlan: (plan: WorldOperationPlan | null) => void;
  readonly dismissPromptFor: (kind: WorldOperationPlan['requiresConfirmation']) => void;
  readonly spatialContainmentRef: MutableRefObject<AtlasSpatialContainmentAdapter | null>;
  readonly dragBoundaryBreach: {
    readonly entityLabelDe: string;
    readonly carrierLabelDe: string;
  } | null;
  readonly spatialErrorDe: string | null;
  readonly setSpatialErrorDe: (msg: string | null) => void;
}) {
  return (
    <>
      <AtlasPortalTransitionOverlay transition={portalTransition} />

      <SpatialOperationConfirmDialog
        plan={pendingSpatialPlan}
        onCancel={() => setPendingSpatialPlan(null)}
        onConfirm={({ dontAskAgain }) => {
          const plan = pendingSpatialPlan;
          setPendingSpatialPlan(null);
          if (!plan) return;
          if (dontAskAgain) dismissPromptFor(plan.requiresConfirmation);
          const adapter = spatialContainmentRef.current;
          if (!adapter) return;
          void adapter.commitPlan(plan).then((res) => {
            if ('reasonDe' in res) setSpatialErrorDe(res.reasonDe);
            else setSpatialErrorDe(null);
          });
        }}
      />

      {dragBoundaryBreach ? (
        <div
          role="status"
          data-atlas-scm-drag-breach
          className="pointer-events-none absolute top-16 left-1/2 z-[8] -translate-x-1/2 rounded-lg border border-accent bg-card/95 px-3 py-1.5 text-xs font-semibold text-accent shadow-xl backdrop-blur"
        >
          Überschreitet Grenze von „{dragBoundaryBreach.carrierLabelDe}“ — beim Loslassen bestätigen
        </div>
      ) : null}

      {spatialErrorDe ? (
        <div
          role="alert"
          data-atlas-scm-error
          className="pointer-events-auto absolute bottom-16 left-1/2 z-[8] flex max-w-md -translate-x-1/2 items-center gap-2 rounded-lg border border-destructive bg-card/95 px-3 py-2 text-xs text-destructive shadow-xl backdrop-blur"
        >
          <span>{spatialErrorDe}</span>
          <button
            type="button"
            className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded px-2.5 text-[11px] font-semibold text-foreground hover:text-accent"
            onClick={() => setSpatialErrorDe(null)}
          >
            Schließen
          </button>
        </div>
      ) : null}
    </>
  );
}
