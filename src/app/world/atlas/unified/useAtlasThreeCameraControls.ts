import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  resolveContinuousZoomTransition,
  switchWorldCameraProjection,
  type AtlasMapPin,
  type AtlasMapScale,
  type AtlasWorldFocusIntent,
} from '../../../../domains/world/atlas';
import type { AtlasWebglNavNode } from '../../../../domains/world/places';
import {
  autoAtlasThreePitchForSpan,
  type AtlasThreeCameraMode,
  type AtlasThreeRuntime,
} from '../../../../infrastructure/world/atlas-three';
import type { AtlasNativeNavSelectPayload } from './AtlasNative3dEditor';

export interface UseAtlasThreeCameraControlsArgs {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly worldSceneGraphActiveRef: MutableRefObject<boolean>;
  readonly focusSeqRef: MutableRefObject<number>;
  readonly setFocusIntent: Dispatch<SetStateAction<AtlasWorldFocusIntent | null>>;
  readonly setCameraMode: Dispatch<SetStateAction<AtlasThreeCameraMode>>;
  readonly hasParentMap: boolean;
  readonly mapIdByPlaceId: ReadonlyMap<string, string | null>;
  readonly mapPins: readonly AtlasMapPin[];
  readonly mapScale: AtlasMapScale;
  readonly navNodeById: ReadonlyMap<string, AtlasWebglNavNode>;
  readonly onHierarchyBack: (() => void) | undefined;
  readonly onNavSelect: ((payload: AtlasNativeNavSelectPayload) => void) | undefined;
  readonly triggerSmoothLevelTransition: (
    direction: 'in' | 'out',
    action: () => void,
    meta?: {
      readonly label?: string | null;
      readonly kind?: string | null;
      readonly sub?: string | null;
      readonly targetX?: number;
      readonly targetZ?: number;
    },
  ) => void;
}

export function useAtlasThreeCameraControls(args: UseAtlasThreeCameraControlsArgs) {
  const {
    runtimeRef,
    canvasRef,
    worldSceneGraphActiveRef,
    focusSeqRef,
    setFocusIntent,
    setCameraMode,
    hasParentMap,
    mapIdByPlaceId,
    mapPins,
    mapScale,
    navNodeById,
    onHierarchyBack,
    onNavSelect,
    triggerSmoothLevelTransition,
  } = args;

  const switchCameraMode = useCallback((mode: AtlasThreeCameraMode) => {
    setCameraMode(mode);
    const rt = runtimeRef.current;
    if (!rt) return;
    const cur = rt.getTargetView();
    const nextCam = switchWorldCameraProjection(rt.getWorldCameraState(), mode, {
      pitchRad: autoAtlasThreePitchForSpan(mode, cur.span),
    });
    rt.setWorldCameraState(nextCam, true);
  }, []);

  const zoomByFactor = useCallback((factor: number) => {
    const rt = runtimeRef.current;
    const canvas = canvasRef.current;
    if (!rt) return;
    if (worldSceneGraphActiveRef.current) {
      focusSeqRef.current += 1;
      if (factor > 1) {
        rt.setFocusTargetMapId(null);
        setFocusIntent(null);
      }
    }
    const cx = (canvas?.clientWidth || 1280) * 0.5;
    const cy = (canvas?.clientHeight || 800) * 0.5;
    rt.zoomByFactorAtScreen(factor, cx, cy);
  }, []);

  const handleUnifiedZoomAtScreen = useCallback(
    (zoomDelta: number, px: number, py: number) => {
      const rt = runtimeRef.current;
      if (!rt) return;
      if (worldSceneGraphActiveRef.current) {
        // Free user wheel zoom takes full control — clear any prior click-focus lock!
        focusSeqRef.current += 1;
        rt.setFocusTargetMapId(null);
        setFocusIntent(null);
      }
      const target = rt.zoomAtScreen(zoomDelta, px, py);

      // Phase 1–3 Continuous-LOD Multi-Map World Space:
      // NEVER trigger legacy document-swap (`onNavSelect`) when zooming inside the shared
      // world scene graph — terrain chunks, overlay crossfade, and `zoomLayerState` track
      // the camera continuously with zero clearRoot().
      if (worldSceneGraphActiveRef.current) {
        return;
      }

      const transition = resolveContinuousZoomTransition({
        centerX: target.x,
        centerY: target.z,
        span: target.span,
        wheelDeltaY: zoomDelta,
        hasParentMap,
        pins: mapPins,
        mapScale,
      });

      if (transition.kind === 'enter-child') {
        const childMapId = mapIdByPlaceId.get(transition.pin.id) ?? null;
        if (childMapId) {
          const navNode = navNodeById.get(transition.pin.id);
          triggerSmoothLevelTransition(
            'in',
            () => {
              onNavSelect?.({
                placeId: transition.pin.id,
                mapId: childMapId,
                worldRoot: false,
              });
            },
            {
              label: transition.pin.label,
              kind: transition.pin.kind,
              sub: navNode?.sub,
              targetX: transition.pin.x,
              targetZ: transition.pin.y,
            },
          );
        }
      } else if (transition.kind === 'exit-parent' && onHierarchyBack) {
        triggerSmoothLevelTransition('out', () => {
          onHierarchyBack();
        });
      }
    },
    [hasParentMap, mapIdByPlaceId, mapPins, mapScale, navNodeById, onHierarchyBack, onNavSelect, triggerSmoothLevelTransition],
  );

  return {
    switchCameraMode,
    zoomByFactor,
    handleUnifiedZoomAtScreen,
  };
}
