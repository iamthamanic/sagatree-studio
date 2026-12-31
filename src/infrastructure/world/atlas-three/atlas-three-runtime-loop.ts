/**
 * atlas-three-runtime-loop — Per-frame animation, camera damping, Terra Cona sync & render step.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts
 */
import type * as THREE from 'three';
import type { AtlasGraphicsPresetId, AtlasMapScale, AtlasWorldSceneMapInput, TerraConaBuildingEditsState } from '../../../domains/world/atlas';
import { sampleTerraConaReliefElevation, type TerraConaMapStyle } from '../../../domains/world/terra-cona';
import {
  dampAtlasThreeView,
  interpolateAtlasThreeView,
  type AtlasThreeCameraView,
} from './atlas-three-camera';
import type { AtlasThreeZoomAnchor } from './atlas-three-camera-ops';
import { stepAtlasThreeTerraConaSync } from './atlas-three-lighting-sync';
import type { AtlasThreeMultiMapGraph } from './atlas-three-multimap';
import { hasRuntimeSharedWorldTerrain } from './atlas-three-runtime-scene-sync';
import type { AtlasThreeTerraConaLayer } from './atlas-three-terra-cona';
import type { AtlasThreeRuntimeConfig, AtlasThreeLightingMode } from './atlas-three-runtime-shaders';
import type { AtlasThreeRuntimeFx } from './atlas-three-runtime-fx';
import type { AtlasThreeThirdPersonController } from './atlas-three-third-person';
import type { RuntimeFlight } from './atlas-three-runtime-viewport';

export type RuntimeTickContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly fx: AtlasThreeRuntimeFx;
  readonly thirdPerson: AtlasThreeThirdPersonController;
  readonly sun: THREE.DirectionalLight;
  readonly lightingCache: { readonly lastShadowHalf: number };
  readonly lightingMode: AtlasThreeLightingMode;
  readonly atmosphereState: {
    readonly weather?: 'clear' | 'rain' | 'storm';
    readonly fogPreset?: 'none' | 'mist' | 'dense';
  } | null;
  readonly look: 'outdoor' | 'indoor';
  readonly deepIndoorFocus?: boolean;
  readonly worldMaps: readonly AtlasWorldSceneMapInput[];
  readonly doc: unknown;
  readonly disposed: boolean;
  rafId: number;
  readonly contextLost: boolean;
  readonly startTime: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly mapScale: AtlasMapScale;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  readonly terraConaEnabled: boolean;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly terraConaBuildingEdits: TerraConaBuildingEditsState | null;
  readonly terraConaSettlementCapital: string | null;
  readonly isPlayerView?: boolean;
  readonly onCameraChange?: (view: AtlasThreeCameraView) => void;
  readonly ensureScene: (dtSec?: number) => void;
  readonly ensureTerraConaLayer: () => void;
  readonly syncCameraAndLighting: (w: number, h: number, elapsedSec: number) => void;
  readonly updateSelectionGizmo: () => void;
  readonly emitProjectedPins: (w: number, h: number) => void;
  lastFrameMs: number;
  lastCameraNotifyMs: number;
  lastIdleRenderMs: number;
  lastRenderAtMs: number;
  lastFps: number;
  fpsSamples: number[];
  terraConaSyncAt: number;
  renderDirty: boolean;
  view: AtlasThreeCameraView;
  targetView: AtlasThreeCameraView;
  zoomAnchor: AtlasThreeZoomAnchor | null;
  flight: RuntimeFlight | null;
};

const hiddenCanvases = new WeakSet<HTMLCanvasElement>();

export function stepRuntimeFrame(ctx: RuntimeTickContext, now: number): void {
  const IDLE_RENDER_INTERVAL_MS = 250;
      if (ctx.contextLost || !ctx.doc) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (now - ctx.lastFrameMs) / 1000));
      ctx.lastFrameMs = now;

      const w = ctx.config.canvas.clientWidth;
      const h = ctx.config.canvas.clientHeight;
      if (w < 8 || h < 8) {
        hiddenCanvases.add(ctx.config.canvas);
        return;
      }
      let resized = false;
      if (hiddenCanvases.delete(ctx.config.canvas)) {
        // Returning from hidden state (e.g. Stadtplan 2D -> 3D/Draufsicht): force immediate
        // scene check & redraw on the very first visible frame (backing buffer checked below).
        resized = true;
        ctx.renderDirty = true;
      }
      const dpr = ctx.renderer.getPixelRatio();
      if (
        ctx.config.canvas.width !== Math.floor(w * dpr) ||
        ctx.config.canvas.height !== Math.floor(h * dpr)
      ) {
        ctx.renderer.setSize(w, h, false);
        resized = true;
      }

      const hasSharedTerrain = hasRuntimeSharedWorldTerrain(ctx);

      let cameraActive = false;
      if (ctx.flight) {
        cameraActive = true;
        const t = (now - ctx.flight.startMs) / ctx.flight.durationMs;
        ctx.view = interpolateAtlasThreeView(ctx.flight.from, ctx.flight.to, t);
        if (t >= 1) {
          ctx.view = ctx.flight.to;
          ctx.targetView = { ...ctx.view };
          ctx.flight = null;
          ctx.onCameraChange?.(ctx.view);
        } else if (now - ctx.lastCameraNotifyMs > 48) {
          ctx.lastCameraNotifyMs = now;
          ctx.onCameraChange?.(ctx.view);
        }
      } else {
        const aspect = w / Math.max(1, h);
        const anchorCtx = ctx.zoomAnchor
          ? {
              anchorWorld: ctx.zoomAnchor.anchorWorld,
              targetNdcX: ctx.zoomAnchor.targetNdcX,
              targetNdcY: ctx.zoomAnchor.targetNdcY,
              aspect,
              sampleFocusElevation:
                hasSharedTerrain
                  ? (wx: number, wz: number) => ctx.multiMap.getActiveEditorElevationY(wx, wz)
                  : undefined,
            }
          : null;
        const damped = dampAtlasThreeView(ctx.view, ctx.targetView, dtSec, 12.5, anchorCtx);
        if (!damped.settled) {
          cameraActive = true;
          ctx.view = damped.next;
          if (now - ctx.lastCameraNotifyMs > 48) {
            ctx.lastCameraNotifyMs = now;
            ctx.onCameraChange?.(ctx.view);
          }
        } else {
          const changed =
            ctx.view.x !== damped.next.x ||
            ctx.view.z !== damped.next.z ||
            (ctx.view.y ?? 0) !== (damped.next.y ?? 0) ||
            ctx.view.span !== damped.next.span ||
            ctx.view.yawRad !== damped.next.yawRad ||
            ctx.view.pitchRad !== damped.next.pitchRad;
          // Always finalize both `view` and `targetView` to `damped.next` BEFORE clearing
          // `zoomAnchor` so the next frame never re-damps unanchored or suffers a Y jump!
          ctx.view = damped.next;
          ctx.targetView = { ...damped.next };
          ctx.zoomAnchor = null;
          if (changed) {
            cameraActive = true;
            ctx.onCameraChange?.(ctx.view);
          }
        }
      }

      const isPoliticalWorld =
        ctx.terraConaEnabled && ctx.mapScale === 'world' && ctx.terraConaMapStyle === 'political';
      const isIndoor = Boolean(ctx.look === 'indoor' || ctx.deepIndoorFocus);
      const isTopDown = ctx.view.mode === 'ortho-topdown';
      const tpActive = ctx.thirdPerson.isActive();
      const needsFullRate =
        (tpActive && (!ctx.fx.isSoftwareWebGl() || ctx.thirdPerson.hasActiveInput())) ||
        cameraActive ||
        resized ||
        ctx.renderDirty ||
        ctx.multiMap.hasPendingOpacityTransition() ||
        ctx.fx.hasActiveAmbientAnimation({
          presetId: ctx.presetId,
          political: isPoliticalWorld,
          indoor: isIndoor,
          topDown: isTopDown,
          weather: ctx.atmosphereState?.weather ?? 'clear',
        });
      if (!needsFullRate && now - ctx.lastIdleRenderMs < IDLE_RENDER_INTERVAL_MS) {
        ctx.fx.noteNonFullRateFrame();
        return;
      }
      ctx.renderDirty = false;

      if (tpActive) {
        const col = ctx.terraCona?.getActiveCityCollisionData() ?? {
          obstacleObbs: [],
          bridgeDecks: [],
          waterLevel: 0,
        };
        const sampleY = (x: number, z: number) =>
          hasSharedTerrain && ctx.multiMap.worldTerrain.getSource()
            ? ctx.multiMap.worldTerrain.sampleElevation(x, z)
            : sampleTerraConaReliefElevation(x, z);
        const walked = ctx.thirdPerson.step({
          dtSec,
          sampleGroundY: sampleY,
          waterLevel: col.waterLevel,
          obstacleObbs: col.obstacleObbs,
          bridgeDecks: col.bridgeDecks,
        });
        if (walked) {
          // Keep proximity LOD & terrain chunks centered on the walking hero.
          ctx.view = {
            ...ctx.view,
            x: walked.x,
            z: walked.z,
            y: walked.y,
            yawRad: walked.cameraYawRad,
            span: 14,
          };
          ctx.targetView = { ...ctx.view };
        }
      }

      ctx.ensureScene(dtSec);
      ctx.syncCameraAndLighting(w, h, (now - ctx.startTime) * 0.001);
      ctx.terraConaSyncAt = stepAtlasThreeTerraConaSync({
        now,
        lastSyncAt: ctx.terraConaSyncAt,
        terraConaEnabled: ctx.terraConaEnabled,
        terraCona: ctx.terraCona,
        mapScale: ctx.mapScale,
        view: ctx.view,
        presetId: ctx.presetId,
        terraConaSettlementCapital: ctx.terraConaSettlementCapital,
        terraConaBuildingEdits: ctx.terraConaBuildingEdits,
        terraConaMapStyle: ctx.terraConaMapStyle,
        isPlayerView: ctx.isPlayerView ?? true,
        hasWorldMaps: hasSharedTerrain,
        multiMap: ctx.multiMap,
        sampleReliefElevation: (x, z) => sampleTerraConaReliefElevation(x, z),
        ensureTerraConaLayer: () => ctx.ensureTerraConaLayer(),
        isDisposed: () => ctx.disposed,
        onChanged: (gizmoRefresh) => {
          if (gizmoRefresh) ctx.updateSelectionGizmo();
          ctx.renderDirty = true;
        },
      });
      const mountedForestObj = ctx.terraCona?.group.getObjectByName('atlas3:terra-cona-regional-forests');
      const mountedForestBubble =
        (mountedForestObj?.userData?.bubble as
          | { active: boolean; centerX: number; centerZ: number; innerR: number; outerR: number }
          | undefined) ?? { active: false, centerX: 0, centerZ: 0, innerR: 0, outerR: 0 };
      ctx.fx.syncAndRender({
        presetId: ctx.presetId,
        lightingMode: ctx.lightingMode,
        indoor: isIndoor,
        political: isPoliticalWorld,
        topDown: isTopDown,
        terraConaEnabled: ctx.terraConaEnabled,
        mapScale: ctx.mapScale,
        camera: ctx.camera,
        width: w,
        height: h,
        elapsedSec: (now - ctx.startTime) * 0.001,
        dtSec,
        weather: ctx.atmosphereState?.weather ?? 'clear',
        fogPreset: ctx.atmosphereState?.fogPreset ?? 'none',
        viewSpan: ctx.view.span,
        pitchRad: ctx.view.pitchRad,
        shadowHalf: ctx.lightingCache.lastShadowHalf,
        sun: ctx.sun,
        focusX: ctx.view.x,
        focusZ: ctx.view.z,
        terrainRevKey: hasSharedTerrain ? (ctx.multiMap.worldTerrain.getRevisionKey() ?? '') : '',
        sampleGroundY:
          hasSharedTerrain
            ? (x, z) => {
                const e = ctx.multiMap.worldTerrain.sampleElevation(x, z);
                return Number.isFinite(e) ? e : sampleTerraConaReliefElevation(x, z);
              }
            : (x, z) => sampleTerraConaReliefElevation(x, z),
        mountedForestBubble,
      });
      if (ctx.lastRenderAtMs > 0) {
        const dt = now - ctx.lastRenderAtMs;
        if (dt > 0 && dt < 250) {
          ctx.fx.recordFrameTime(dt, now, needsFullRate && !resized);
          ctx.fpsSamples.push(1000 / dt);
          if (ctx.fpsSamples.length > 45) ctx.fpsSamples.shift();
          let sum = 0;
          for (const s of ctx.fpsSamples) sum += s;
          ctx.lastFps = Math.round((sum / ctx.fpsSamples.length) * 10) / 10;
        } else {
          ctx.fx.noteNonFullRateFrame();
        }
      }
      ctx.lastRenderAtMs = now;
      ctx.lastIdleRenderMs =
        typeof performance !== 'undefined' ? Math.max(now, performance.now()) : now;
      ctx.emitProjectedPins(w, h);
}
