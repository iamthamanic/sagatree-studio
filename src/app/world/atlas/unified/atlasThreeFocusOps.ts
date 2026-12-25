import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  classifyAtlasPortalKind,
  resolveWorldFocusTarget,
  type AtlasMapScale,
  type AtlasWorldFocusIntent,
} from '../../../../domains/world/atlas';
import type { AtlasWebglNavTree } from '../../../../domains/world/places';
import type { AtlasThreeRuntime } from '../../../../infrastructure/world/atlas-three';
import type { AtlasPortalTransitionState } from './AtlasPortalTransitionOverlay';
import type { AtlasThreeWorkstationProps } from './atlasThreeWorkstationTypes';

export interface UseAtlasThreeFocusOpsArgs {
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly isChildDocumentEditModeRef: MutableRefObject<boolean>;
  readonly worldSceneGraph: AtlasThreeWorkstationProps['worldSceneGraph'];
  readonly externalNav: AtlasWebglNavTree | null | undefined;
  readonly mapScale: AtlasMapScale;
  readonly onReturnToWorld: (() => void) | undefined;
  readonly openMapForEditing: (mapId: string, placeId: string | null) => void;
  readonly setUnlocatedFocusNotice: Dispatch<
    SetStateAction<{
      readonly mapId: string;
      readonly placeId: string | null;
      readonly labelDe: string;
      readonly reasonDe: string;
    } | null>
  >;
  readonly focusSeqRef: MutableRefObject<number>;
  readonly focusFlightRafRef: MutableRefObject<number | null>;
  readonly setFocusIntent: Dispatch<SetStateAction<AtlasWorldFocusIntent | null>>;
  readonly transitionCooldownRef: MutableRefObject<number>;
  readonly transitionSeqRef: MutableRefObject<number>;
  readonly transitionTimerRef: MutableRefObject<number | null>;
  readonly pendingArrivalDirRef: MutableRefObject<'in' | 'out' | null>;
  readonly setPortalTransition: Dispatch<SetStateAction<AtlasPortalTransitionState | null>>;
}

export function useAtlasThreeFocusOps(args: UseAtlasThreeFocusOpsArgs) {
  const {
    runtimeRef,
    isChildDocumentEditModeRef,
    worldSceneGraph,
    externalNav,
    mapScale,
    onReturnToWorld,
    openMapForEditing,
    setUnlocatedFocusNotice,
    focusSeqRef,
    focusFlightRafRef,
    setFocusIntent,
    transitionCooldownRef,
    transitionSeqRef,
    transitionTimerRef,
    pendingArrivalDirRef,
    setPortalTransition,
  } = args;

  const focusNodeInWorld = useCallback(
    (payload: {
      readonly mapId: string | null;
      readonly placeId: string | null;
      readonly labelDe: string;
      readonly worldRoot: boolean;
      readonly kind?: string | null;
      readonly sub?: string | null;
    }) => {
      const rt = runtimeRef.current;

      // In explicit single-document edit mode: clicking World Root returns cleanly to World!
      if (isChildDocumentEditModeRef.current || !worldSceneGraph || worldSceneGraph.maps.length === 0) {
        if (payload.worldRoot && onReturnToWorld) {
          onReturnToWorld();
          return;
        }
        if (payload.mapId) {
          openMapForEditing(payload.mapId, payload.placeId);
        }
        return;
      }

      const targetMapId = payload.worldRoot
        ? (externalNav?.worldPrimaryMapId ?? worldSceneGraph.maps[0]?.id ?? null)
        : payload.mapId;

      if (!targetMapId) {
        setUnlocatedFocusNotice({
          mapId: '',
          placeId: payload.placeId,
          labelDe: payload.labelDe,
          reasonDe: `Für „${payload.labelDe}“ existiert noch keine verknüpfte Karte.`,
        });
        return;
      }

      const resolved = resolveWorldFocusTarget({
        maps: worldSceneGraph.maps,
        targetMapId,
        labelDe: payload.labelDe,
      });

      if ('reasonDe' in resolved) {
        // Honest unlocated handling — NEVER fake a focus jump or invent geography!
        setUnlocatedFocusNotice({
          mapId: targetMapId,
          placeId: payload.placeId,
          labelDe: payload.labelDe,
          reasonDe: resolved.reasonDe,
        });
        return;
      }

      setUnlocatedFocusNotice(null);
      focusSeqRef.current += 1;
      const seq = focusSeqRef.current;
      if (focusFlightRafRef.current !== null) {
        window.cancelAnimationFrame(focusFlightRafRef.current);
        focusFlightRafRef.current = null;
      }

      if (!rt) return;

      // Register focus path priority (World → … → target) in scene plan so target & carriers
      // survive budget and reveal smoothly during and after flight.
      rt.setFocusTargetMapId(payload.worldRoot ? null : resolved.mapId);
      const nextIntent: AtlasWorldFocusIntent = {
        targetMapId: resolved.mapId,
        targetPlaceId: payload.worldRoot ? null : payload.placeId,
        labelDe: payload.labelDe,
        requestedAtMs: Date.now(),
        phase: 'flying',
      };
      setFocusIntent(nextIntent);

      // Brisk direct zoom if target is already visible on screen; short interruptible flight if distant.
      const projected = rt.projectWorldPointToScreen(
        resolved.centerWorld.x,
        resolved.centerWorld.y,
      );
      const durationMs = projected.visible ? 280 : 420;
      // Settlement stamps are forced on in multi-map mount (do not mutate world-doc layers —
      // that caused revision conflicts / green NEAR with Gebäude unchecked).
      rt.setView(
        {
          x: resolved.centerWorld.x,
          z: resolved.centerWorld.y,
          span: resolved.recommendedCameraSpan,
        },
        true,
        { durationMs },
      );

      const pollArrival = () => {
        if (focusSeqRef.current !== seq) return;
        const currentRt = runtimeRef.current;
        if (!currentRt || !currentRt.isFlightActive()) {
          focusFlightRafRef.current = null;
          setFocusIntent((cur) =>
            cur && cur.targetMapId === resolved.mapId ? { ...cur, phase: 'arrived' } : cur,
          );
          return;
        }
        focusFlightRafRef.current = window.requestAnimationFrame(pollArrival);
      };
      focusFlightRafRef.current = window.requestAnimationFrame(pollArrival);
    },
    [externalNav?.worldPrimaryMapId, onReturnToWorld, openMapForEditing, worldSceneGraph],
  );

  const triggerSmoothLevelTransition = useCallback(
    (
      direction: 'in' | 'out',
      action: () => void,
      meta?: {
        readonly label?: string | null;
        readonly kind?: string | null;
        readonly sub?: string | null;
        readonly targetX?: number;
        readonly targetZ?: number;
      },
    ) => {
      const now = performance.now();
      if (now < transitionCooldownRef.current) return;
      transitionCooldownRef.current = now + 820;
      pendingArrivalDirRef.current = direction;

      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        action();
        return;
      }

      const rt = runtimeRef.current;
      const portalKind = classifyAtlasPortalKind({
        direction,
        fromScale: mapScale,
        targetLabel: meta?.label,
        targetKind: meta?.kind,
        targetSub: meta?.sub,
      });

      const isPortal = portalKind === 'tavern-doors' || portalKind === 'crypt-gate';

      if (rt && direction === 'in' && meta?.targetX !== undefined && meta?.targetZ !== undefined) {
        rt.flyTo(meta.targetX, meta.targetZ, Math.max(42, rt.getView().span * 0.48));
      } else if (rt && direction === 'out') {
        const cur = rt.getView();
        rt.flyTo(cur.x, cur.z, Math.min(1800, cur.span * 1.45));
      }

      // SWS-04 (D3): NEVER show AtlasPortalTransitionOverlay fade/screenshot mask for
      // ordinary spatial transitions (Welt ↔ Kontinent ↔ Land ↔ Ort) — only real portals!
      if (!isPortal) {
        action();
        return;
      }

      transitionSeqRef.current += 1;
      const seqId = transitionSeqRef.current;
      setPortalTransition({
        id: seqId,
        kind: portalKind,
        label: meta?.label ?? null,
        snapshotUrl: null,
      });

      const swapDelayMs = 180;
      const clearDelayMs = 900;
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = window.setTimeout(() => {
        action();
        transitionTimerRef.current = window.setTimeout(() => {
          setPortalTransition((cur) => (cur?.id === seqId ? null : cur));
        }, clearDelayMs);
      }, swapDelayMs);
    },
    [mapScale],
  );


  return {
    focusNodeInWorld,
    triggerSmoothLevelTransition,
  };
}
