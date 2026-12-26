/**
 * useAtlasThreeSpatialState — SCM-04 spatial edit preferences, breach banner,
 * and intent dispatch state extracted from AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/useAtlasThreeSpatialState.ts
 */
import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import {
  checkContainment,
  shouldPromptSpatialOperation,
  type AtlasZoomLayerState,
  type SpatialBounds2D,
  type SpatialEditIntent,
  type SpatialEditPreferences,
  type WorldOperationPlan,
} from '../../../../domains/world/atlas';
import {
  useSpatialEditPreferences,
  type AtlasSpatialContainmentAdapter,
} from './useSpatialEditPreferences';

export function useAtlasThreeSpatialState({
  spatialContainment,
  zoomLayerStateRef,
}: {
  readonly spatialContainment: AtlasSpatialContainmentAdapter | null;
  readonly zoomLayerStateRef: MutableRefObject<AtlasZoomLayerState>;
}) {
  const { prefs: spatialPrefs, setConfirmGrow, setConfirmCascade, dismissPromptFor } =
    useSpatialEditPreferences();
  const spatialPrefsRef = useRef<SpatialEditPreferences>(spatialPrefs);
  spatialPrefsRef.current = spatialPrefs;
  const spatialContainmentRef = useRef<AtlasSpatialContainmentAdapter | null>(spatialContainment);
  spatialContainmentRef.current = spatialContainment;
  const [pendingSpatialPlan, setPendingSpatialPlan] = useState<WorldOperationPlan | null>(null);
  const pendingSpatialPlanRef = useRef<WorldOperationPlan | null>(pendingSpatialPlan);
  pendingSpatialPlanRef.current = pendingSpatialPlan;
  const [spatialErrorDe, setSpatialErrorDe] = useState<string | null>(null);
  const spatialErrorDeRef = useRef<string | null>(spatialErrorDe);
  spatialErrorDeRef.current = spatialErrorDe;
  const [dragBoundaryBreach, setDragBoundaryBreach] = useState<{
    readonly entityLabelDe: string;
    readonly carrierLabelDe: string;
  } | null>(null);

  const findSpatialEntityForFeature = useCallback(
    (featureId: string) => {
      const adapter = spatialContainmentRef.current;
      if (!adapter) return null;
      const entities = Object.values(adapter.world.entities);
      const activeMap = zoomLayerStateRef.current.activeMapId;
      return (
        entities.find(
          (e) => e.status === 'active' && e.featureId === featureId && e.mapId === activeMap,
        ) ??
        entities.find((e) => e.status === 'active' && e.featureId === featureId) ??
        null
      );
    },
    [zoomLayerStateRef],
  );

  const updateDragBreachIndicator = useCallback(
    (entityId: string | null | undefined, nextBounds: SpatialBounds2D | null) => {
      if (!entityId || !nextBounds) {
        setDragBoundaryBreach(null);
        return;
      }
      const adapter = spatialContainmentRef.current;
      if (!adapter) {
        setDragBoundaryBreach(null);
        return;
      }
      const check = checkContainment(adapter.world, entityId, nextBounds);
      if (check.fits) {
        setDragBoundaryBreach(null);
        return;
      }
      const ent = adapter.world.entities[entityId];
      const carrier = check.carrierId ? adapter.world.entities[check.carrierId] : null;
      setDragBoundaryBreach({
        entityLabelDe: ent?.labelDe ?? entityId,
        carrierLabelDe: carrier?.labelDe ?? 'Grenze',
      });
    },
    [],
  );

  const dispatchSpatialIntent = useCallback((intent: SpatialEditIntent) => {
    const adapter = spatialContainmentRef.current;
    if (!adapter) {
      return {
        ok: false,
        prompted: false,
        reasonDe: 'Kein aktives Spatial-Containment-Weltmodell geladen.',
      };
    }
    const planRes = adapter.planIntent(intent);
    if ('reasonDe' in planRes) {
      setSpatialErrorDe(planRes.reasonDe);
      return { ok: false, prompted: false, reasonDe: planRes.reasonDe };
    }
    setSpatialErrorDe(null);
    if (shouldPromptSpatialOperation(planRes.plan, spatialPrefsRef.current)) {
      setPendingSpatialPlan(planRes.plan);
      return { ok: true, prompted: true, plan: planRes.plan };
    }
    void adapter.commitPlan(planRes.plan).then((res) => {
      if ('reasonDe' in res) setSpatialErrorDe(res.reasonDe);
    });
    return { ok: true, prompted: false, plan: planRes.plan };
  }, []);
  const dispatchSpatialIntentRef = useRef(dispatchSpatialIntent);
  dispatchSpatialIntentRef.current = dispatchSpatialIntent;

  return {
    spatialPrefs,
    spatialPrefsRef,
    spatialContainmentRef,
    setConfirmGrow,
    setConfirmCascade,
    dismissPromptFor,
    pendingSpatialPlan,
    setPendingSpatialPlan,
    pendingSpatialPlanRef,
    spatialErrorDe,
    setSpatialErrorDe,
    spatialErrorDeRef,
    dragBoundaryBreach,
    setDragBoundaryBreach,
    findSpatialEntityForFeature,
    updateDragBreachIndicator,
    dispatchSpatialIntentRef,
  };
}
