/**
 * useAtlasThreeTerraConaLifecycle — stage ResizeObserver, drag unmount cancel,
 * Terra Cona building reset, and post-interior selection restore extracted from
 * AtlasThreeWorkstation.tsx.
 * Location: src/app/world/atlas/unified/useAtlasThreeTerraConaLifecycle.ts
 */
import { useEffect, useState, type MutableRefObject, type RefObject } from 'react';
import type {
  AtlasThreeRuntime,
  TerraConaBuildingPickHit,
} from '../../../../infrastructure/world/atlas-three';
import { sanitizeTerraConaHitForViewPure } from './atlasThreeTerraConaEdits';
import type { DragSession } from './atlasThreeWorkstationTypes';

export function useAtlasThreeStageSize(stageRef: RefObject<HTMLDivElement | null>): {
  readonly w: number;
  readonly h: number;
} {
  const [stageSize, setStageSize] = useState<{ readonly w: number; readonly h: number }>({
    w: 0,
    h: 0,
  });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = (): void => {
      const nextW = Math.round(el.clientWidth);
      const nextH = Math.round(el.clientHeight);
      setStageSize((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sync);
      return () => window.removeEventListener('resize', sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageRef]);
  return stageSize;
}

export function useAtlasThreeTerraConaLifecycle(deps: {
  readonly terraConaEnabled: boolean;
  readonly mapKey: string;
  readonly terraConaSettlementCapital: string | null;
  readonly restoreTerraConaBuildingId: string | null;
  readonly runtimeRef: MutableRefObject<AtlasThreeRuntime | null>;
  readonly dragRef: MutableRefObject<DragSession | null>;
  readonly hoveredBuildingIdRef: MutableRefObject<string | null>;
  readonly userSelectionSeqRef: MutableRefObject<number>;
  readonly canEditRef: MutableRefObject<boolean>;
  readonly isPlayerViewRef: MutableRefObject<boolean>;
  readonly onCancelEditBatchRef: MutableRefObject<(() => void) | undefined>;
  readonly openToolsForBuildingInspectorRef: MutableRefObject<() => void>;
  readonly onRestoreTerraConaBuildingConsumedRef: MutableRefObject<(() => void) | undefined>;
  readonly setHoveredTerraConaBuilding: (hit: TerraConaBuildingPickHit | null) => void;
  readonly setSelectedTerraConaBuilding: (hit: TerraConaBuildingPickHit | null) => void;
  readonly setPlacingAssetId: (id: string | null) => void;
  readonly setMovingBuildingId: (id: string | null) => void;
  readonly setSelectedId: (id: string | null) => void;
}) {
  useEffect(() => {
    deps.hoveredBuildingIdRef.current = null;
    deps.setHoveredTerraConaBuilding(null);
    deps.setSelectedTerraConaBuilding(null);
    deps.setPlacingAssetId(null);
    deps.setMovingBuildingId(null);
    deps.runtimeRef.current?.setTerraConaBuildingHighlight('hover', null);
    deps.runtimeRef.current?.setTerraConaBuildingHighlight('selected', null);
  }, [deps.terraConaEnabled, deps.mapKey, deps.terraConaSettlementCapital]);

  useEffect(() => {
    return () => {
      const drag = deps.dragRef.current;
      if (
        drag &&
        (drag.kind === 'move-terra-cona-building' ||
          drag.kind === 'move-object' ||
          drag.kind === 'move-token' ||
          drag.kind === 'rotate-object' ||
          drag.kind === 'scale-object' ||
          drag.kind === 'height' ||
          drag.kind === 'biome')
      ) {
        deps.dragRef.current = null;
        deps.onCancelEditBatchRef.current?.();
      }
    };
  }, []);

  useEffect(() => {
    if (!deps.restoreTerraConaBuildingId) return;
    if (!deps.terraConaEnabled) {
      deps.onRestoreTerraConaBuildingConsumedRef.current?.();
      return;
    }
    const startSeq = deps.userSelectionSeqRef.current;
    const deadlineMs = Date.now() + 30_000;
    let cancelled = false;
    let timerId: number | null = null;
    const tryRestore = () => {
      if (cancelled) return;
      if (deps.userSelectionSeqRef.current !== startSeq) {
        deps.onRestoreTerraConaBuildingConsumedRef.current?.();
        return;
      }
      const rt = deps.runtimeRef.current;
      const rawHit = rt?.getTerraConaBuildingHitById(deps.restoreTerraConaBuildingId!) ?? null;
      if (rawHit) {
        const hit = sanitizeTerraConaHitForViewPure(
          rawHit,
          deps.canEditRef.current && !deps.isPlayerViewRef.current,
        );
        deps.setSelectedId(null);
        deps.setSelectedTerraConaBuilding(hit);
        rt?.setTerraConaBuildingHighlight('selected', hit);
        deps.openToolsForBuildingInspectorRef.current();
        deps.onRestoreTerraConaBuildingConsumedRef.current?.();
        return;
      }
      if (Date.now() < deadlineMs) {
        timerId = window.setTimeout(tryRestore, 100);
      } else {
        deps.onRestoreTerraConaBuildingConsumedRef.current?.();
      }
    };
    tryRestore();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [
    deps.restoreTerraConaBuildingId,
    deps.terraConaEnabled,
    deps.mapKey,
    deps.terraConaSettlementCapital,
  ]);
}
