/**
 * atlas-three-camera-ops — World-point raycasting, projection-anchored zoom math,
 * and projected pin helpers extracted from atlas-three-runtime.ts.
 */
import * as THREE from 'three';
import type { AtlasMapPin } from '../../../domains/world/atlas';
import {
  autoAtlasThreePitchForSpan,
  solveAnchoredCameraFocus,
  type AtlasThreeCameraView,
  type AtlasThreeWorldPoint3,
} from './atlas-three-camera';
import type { AtlasThreeMultiMapGraph } from './atlas-three-multimap';
import type { AtlasThreeProjectedPin } from './atlas-three-runtime-shaders';

export type AtlasThreeZoomAnchor = {
  readonly anchorWorld: AtlasThreeWorldPoint3;
  readonly targetNdcX: number;
  readonly targetNdcY: number;
  readonly screenPx: number;
  readonly screenPy: number;
};

export function pickAtlasThreeWorldPointAtScreen(params: {
  readonly px: number;
  readonly py: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly raycaster: THREE.Raycaster;
  readonly camera: THREE.Camera;
  readonly groundPlane: THREE.Plane;
  readonly hasWorldMaps: boolean;
  readonly hasSharedTerrain?: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly activePickables: THREE.Object3D[];
}): {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly hitKind: 'surface' | 'terrain' | 'plane';
} | null {
  const {
    px,
    py,
    clientWidth,
    clientHeight,
    raycaster,
    camera,
    groundPlane,
    hasWorldMaps,
    hasSharedTerrain,
    multiMap,
    activePickables,
  } = params;
  const w = Math.max(1, clientWidth || 1);
  const h = Math.max(1, clientHeight || 1);
  const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);

  const useSharedTerrain = hasSharedTerrain ?? hasWorldMaps;
  if (hasWorldMaps || useSharedTerrain) {
    const targets: THREE.Object3D[] = [
      ...(hasWorldMaps ? multiMap.getAllPickables() : activePickables),
      ...multiMap.worldTerrain.getChunkMeshes(),
    ];
    if (targets.length > 0) {
      const hits = raycaster.intersectObjects(targets, false);
      for (const hit of hits) {
        const name = hit.object.name || '';
        if (name.includes('ocean') || name.includes('water')) continue;
        const terrainHit = name.startsWith('atlas3:terrain-chunk:');
        if (terrainHit && !multiMap.worldTerrain.isTerrainHitVisible(hit.object, hit.point)) {
          continue;
        }
        return {
          x: hit.point.x,
          y: hit.point.y,
          z: hit.point.z,
          hitKind: terrainHit ? 'terrain' : 'surface',
        };
      }
    }
  } else if (activePickables.length > 0) {
    const hits = raycaster.intersectObjects(activePickables, false);
    for (const hit of hits) {
      if (hit.object.name === 'atlas3:water') continue;
      return { x: hit.point.x, y: hit.point.y, z: hit.point.z, hitKind: 'surface' };
    }
  }

  const out = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, out)) return null;
  const sampledY = useSharedTerrain ? multiMap.getActiveEditorElevationY(out.x, out.z) : out.y;
  return { x: out.x, y: sampledY, z: out.z, hitKind: 'plane' };
}

export function solveAtlasThreeZoomByFactor(params: {
  readonly factor: number;
  readonly px: number;
  readonly py: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly targetView: AtlasThreeCameraView;
  readonly currentZoomAnchor: AtlasThreeZoomAnchor | null;
  readonly hasWorldMaps: boolean;
  readonly terraConaEnabled: boolean;
  readonly mapScale: string;
  readonly manualPitchOverride: boolean;
  readonly pickWorldPoint: (px: number, py: number) => AtlasThreeWorldPoint3 | null;
  readonly sampleFocusElevation?: (wx: number, wz: number) => number;
}): {
  readonly nextTargetView: AtlasThreeCameraView;
  readonly nextZoomAnchor: AtlasThreeZoomAnchor | null;
} {
  const {
    factor,
    px,
    py,
    clientWidth,
    clientHeight,
    targetView,
    currentZoomAnchor,
    hasWorldMaps,
    terraConaEnabled,
    mapScale,
    manualPitchOverride,
    pickWorldPoint,
    sampleFocusElevation,
  } = params;
  const w = Math.max(1, clientWidth || 1280);
  const h = Math.max(1, clientHeight || 800);
  const aspect = w / h;
  const ndcX = (px / w) * 2 - 1;
  const ndcY = -(py / h) * 2 + 1;

  let anchorWorld: AtlasThreeWorldPoint3 | null = null;
  if (
    currentZoomAnchor &&
    Math.hypot(px - currentZoomAnchor.screenPx, py - currentZoomAnchor.screenPy) <= 4
  ) {
    anchorWorld = currentZoomAnchor.anchorWorld;
  } else {
    const picked = pickWorldPoint(px, py);
    if (picked) {
      anchorWorld = { x: picked.x, y: picked.y, z: picked.z };
    }
  }

  const minSpan = hasWorldMaps ? 0.08 : 16;
  const maxSpan = terraConaEnabled && mapScale === 'world' ? 3600 : 2400;
  const safeFactor = Math.max(0.45, Math.min(2.2, Number.isFinite(factor) ? factor : 1));
  const nextSpan = Math.max(minSpan, Math.min(maxSpan, targetView.span * safeFactor));

  const nextPitch =
    targetView.mode === 'ortho-topdown'
      ? Math.PI / 2
      : manualPitchOverride
        ? targetView.pitchRad
        : autoAtlasThreePitchForSpan(targetView.mode, nextSpan);

  let nextX = targetView.x;
  let nextZ = targetView.z;
  let nextY = targetView.y ?? 0;
  let nextZoomAnchor: AtlasThreeZoomAnchor | null = currentZoomAnchor;

  if (anchorWorld) {
    const candidate: AtlasThreeCameraView = {
      ...targetView,
      span: nextSpan,
      pitchRad: nextPitch,
    };
    const solved = solveAnchoredCameraFocus({
      view: candidate,
      anchorWorld,
      targetNdcX: ndcX,
      targetNdcY: ndcY,
      aspect,
      sampleFocusElevation,
    });
    nextX = solved.x;
    nextZ = solved.z;
    nextY = solved.y;
    nextZoomAnchor = {
      anchorWorld,
      targetNdcX: ndcX,
      targetNdcY: ndcY,
      screenPx: px,
      screenPy: py,
    };
  }

  return {
    nextTargetView: {
      ...targetView,
      x: nextX,
      z: nextZ,
      y: nextY,
      span: nextSpan,
      pitchRad: nextPitch,
    },
    nextZoomAnchor,
  };
}

export function projectAtlasThreePins(params: {
  readonly pins: readonly AtlasMapPin[];
  readonly w: number;
  readonly h: number;
  readonly camera: THREE.Camera;
  readonly viewSpan: number;
  readonly isWorldMode: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
}): { readonly projected: AtlasThreeProjectedPin[]; readonly key: string } {
  const { pins, w, h, camera, viewSpan, isWorldMode, multiMap } = params;
  const projected: AtlasThreeProjectedPin[] = [];
  const v = new THREE.Vector3();
  const terrainSrc = isWorldMode ? multiMap.worldTerrain.getSource() : null;
  const pinLift = isWorldMode ? Math.min(7.5, Math.max(0.05, viewSpan * 0.032)) : 14;
  const denom = Math.max(1e-6, viewSpan * 2);

  for (const pin of pins) {
    let pinY = pinLift;
    if (terrainSrc) {
      const groundY = multiMap.worldTerrain.sampleElevation(pin.x, pin.y);
      pinY = (Number.isFinite(groundY) ? Math.max(terrainSrc.waterLevel, groundY) : 0) + pinLift;
    }
    v.set(pin.x, pinY, pin.y).project(camera);
    const visible = v.z >= -1 && v.z <= 1;
    const left = Math.round(((v.x + 1) * 0.5) * w);
    const top = Math.round(((1 - v.y) * 0.5) * h);
    const projectedSpanPx =
      typeof pin.worldSpan === 'number' && Number.isFinite(pin.worldSpan) && pin.worldSpan > 0
        ? Math.round(((pin.worldSpan / denom) * h) * 10) / 10
        : undefined;
    projected.push({
      id: pin.id,
      label: pin.label,
      kind: pin.kind ?? 'place',
      left,
      top,
      visible: visible && left >= -80 && left <= w + 80 && top >= -40 && top <= h + 40,
      ...(projectedSpanPx !== undefined ? { projectedSpanPx } : {}),
    });
  }
  const key = projected
    .map((p) => `${p.id}:${p.left},${p.top},${p.visible ? 1 : 0},${p.projectedSpanPx ?? ''}`)
    .join('|');
  return { projected, key };
}
