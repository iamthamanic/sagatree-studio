/**
 * atlas-three-runtime-terra-cona — Reference image, Terra Cona style, picking & lazy layer loader helpers.
 * Location: src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts
 */
import * as THREE from 'three';
import type { AtlasReferenceImageLayer } from '../../../domains/world/atlas';
import type { TerraConaMapStyle } from '../../../domains/world/terra-cona';
import type { AtlasThreeMultiMapGraph } from './atlas-three-multimap';
import type { AtlasThreeReferenceImageLayer } from './atlas-three-reference-image';
import type { AtlasThreeRuntimeConfig } from './atlas-three-runtime-shaders';
import type {
  AtlasThreeTerraConaLayer,
  TerraConaBuildingPickHit,
} from './atlas-three-terra-cona';

export type RuntimeTerraConaContext = {
  readonly config: AtlasThreeRuntimeConfig;
  readonly scene: THREE.Scene;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly referenceImageLayer: AtlasThreeReferenceImageLayer;
  readonly raycaster: THREE.Raycaster;
  readonly camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  readonly disposed: boolean;
  readonly contextLost: boolean;
  readonly terraConaEnabled: boolean;
  readonly isPlayerView: boolean;
  readonly view: import('./atlas-three-camera').AtlasThreeCameraView;
  readonly mapScale: import('../../../domains/world/atlas').AtlasMapScale;
  readonly setActiveGizmoAxis: (axis: 'x' | 'z' | null) => void;
  readonly scratchProjVec: THREE.Vector3;
  readonly updateSelectionGizmo: () => void;
  terraCona: AtlasThreeTerraConaLayer | null;
  terraConaLoad: Promise<void> | null;
  terraConaMapStyle: TerraConaMapStyle;
  terraConaSyncAt: number;
  selectedTerraConaBuildingId: string | null;
  referenceImageState: AtlasReferenceImageLayer | null;
  referenceImageUrl: string | null;
  renderDirty: boolean;
};

export function applyRuntimeReferenceImage(
  ctx: RuntimeTerraConaContext,input: {
    readonly layer: AtlasReferenceImageLayer | null | undefined;
    readonly resolvedUrl: string | null;
  }): void {
    if (ctx.disposed) return;
    ctx.referenceImageState = input.layer ?? null;
    ctx.referenceImageUrl = input.resolvedUrl;
    if (ctx.contextLost) return;
    ctx.referenceImageLayer.sync({
      layer: ctx.referenceImageState,
      resolvedUrl: ctx.referenceImageUrl,
      isPlayerView: ctx.isPlayerView,
      isSatelliteTopDown: ctx.view.mode === 'ortho-topdown',
    });
    ctx.renderDirty = true;
  }

export function applyRuntimeTerraConaMapStyle(
  ctx: RuntimeTerraConaContext,style: TerraConaMapStyle): void {
    if (ctx.disposed) return;
    if (ctx.terraConaMapStyle === style) return;
    ctx.terraConaMapStyle = style;
    if (ctx.terraConaEnabled && ctx.mapScale === 'world') {
      ctx.multiMap.worldTerrain.setTerraConaMapStyle(style);
    }
    ctx.terraConaSyncAt = 0;
    ctx.renderDirty = true;
  }


export function pickRuntimeTerraConaBuilding(
  ctx: RuntimeTerraConaContext,px: number, py: number): TerraConaBuildingPickHit | null {
    if (ctx.disposed || !ctx.terraConaEnabled || !ctx.terraCona) return null;
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    ctx.raycaster.setFromCamera(ndc, ctx.camera);
    return ctx.terraCona.pickBuilding(ctx.raycaster);
  }

export function setRuntimeTerraConaHighlight(
  ctx: RuntimeTerraConaContext,
    kind: 'hover' | 'selected',
    hit: TerraConaBuildingPickHit | null,
  ): void {
    if (ctx.disposed) return;
    if (kind === 'selected') {
      ctx.selectedTerraConaBuildingId = hit?.buildingId ?? null;
      if (!hit) ctx.setActiveGizmoAxis(null);
      ctx.updateSelectionGizmo();
    }
    if (!ctx.terraCona) return;
    if (kind === 'hover') ctx.terraCona.setHoveredBuilding(hit);
    else ctx.terraCona.setSelectedBuilding(hit);
    ctx.renderDirty = true;
  }

export function listRuntimeTerraConaBuildings(
  ctx: RuntimeTerraConaContext,capital?: string): readonly TerraConaBuildingPickHit[] {
    if (ctx.disposed || !ctx.terraConaEnabled || !ctx.terraCona) return [];
    return ctx.terraCona.listRenderedBuildings(capital);
  }

export function projectRuntimeTerraConaBuilding(
  ctx: RuntimeTerraConaContext,
    buildingId: string,
  ): { readonly px: number; readonly py: number; readonly visible: boolean } | null {
    if (ctx.disposed || !ctx.terraConaEnabled || !ctx.terraCona) return null;
    const hit = ctx.terraCona.getBuildingHitById(buildingId);
    if (!hit) return null;
    const w = Math.max(1, ctx.config.canvas.clientWidth || 1);
    const h = Math.max(1, ctx.config.canvas.clientHeight || 1);
    const projectAt = (dx: number, dy: number, dz: number) => {
      const projected = new THREE.Vector3(hit.worldX + dx, hit.worldY + dy, hit.worldZ + dz).project(
        ctx.camera,
      );
      const px = ((projected.x + 1) * 0.5) * w;
      const py = ((1 - projected.y) * 0.5) * h;
      const visible =
        projected.z >= -1 && projected.z <= 1 && px >= 0 && px <= w && py >= 0 && py <= h;
      return { px, py, visible };
    };
    const primary = projectAt(0, 1.2, 0);
    if (primary.visible && pickRuntimeTerraConaBuilding(ctx, primary.px, primary.py)?.buildingId === buildingId) {
      return primary;
    }
    const off = Math.max(0.55, Math.min(2.0, hit.radiusWu * 0.45));
    const probes: ReadonlyArray<readonly [number, number, number]> = [
      [0, 2.6, 0],
      [0, 3.8, 0],
      [0, 0.6, 0],
      [off, 1.4, 0],
      [-off, 1.4, 0],
      [0, 1.4, off],
      [0, 1.4, -off],
    ];
    for (const [dx, dy, dz] of probes) {
      const cand = projectAt(dx, dy, dz);
      if (cand.visible && pickRuntimeTerraConaBuilding(ctx, cand.px, cand.py)?.buildingId === buildingId) {
        return cand;
      }
    }
    return primary;
  }

  /** Dornhain and other non-Terra-Cona maps must not pay Meshopt/GLTF setup on mount. */
export function ensureRuntimeTerraConaLayer(ctx: RuntimeTerraConaContext): void {
    if (ctx.disposed || ctx.terraCona || ctx.terraConaLoad) return;
    ctx.terraConaLoad = import('./atlas-three-terra-cona')
      .then(({ AtlasThreeTerraConaLayer }) => {
        if (ctx.disposed || ctx.terraCona) return;
        const layer = new AtlasThreeTerraConaLayer();
        ctx.terraCona = layer;
        ctx.scene.add(layer.group);
        ctx.renderDirty = true;
      })
      .finally(() => {
        ctx.terraConaLoad = null;
      });
  }

