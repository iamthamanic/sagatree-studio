/**
 * atlas-three-picking — Raycast canonical ID picking and mesh/instance feature projection
 * helpers extracted from atlas-three-runtime.ts.
 */
import * as THREE from 'three';
import type { UnifiedCanvasDoc } from '../../../domains/world/atlas';
import type { AtlasThreeWorldMapSource } from './atlas-three-multimap';

export function projectAtlasThreeFeatureIdToScreen(params: {
  readonly featureId: string;
  readonly allPickables: readonly THREE.Object3D[];
  readonly projectWorldPointToScreen: (
    x: number,
    z: number,
    elevationY?: number,
  ) => { readonly px: number; readonly py: number; readonly visible: boolean };
}): { readonly px: number; readonly py: number; readonly visible: boolean; readonly y: number } | null {
  const { featureId, allPickables, projectWorldPointToScreen } = params;
  if (!featureId || featureId.startsWith('__')) return null;
  const worldPos = new THREE.Vector3();
  for (const obj of allPickables) {
    if (!obj.visible) continue;
    const triIds = obj.userData.triIds as string[] | undefined;
    const instIds = obj.userData.instanceIds as string[] | undefined;
    if (instIds && obj instanceof THREE.InstancedMesh) {
      let instHits = 0;
      const acc = new THREE.Vector3();
      const tmpPos = new THREE.Vector3();
      const m = new THREE.Matrix4();
      for (let i = 0; i < instIds.length; i += 1) {
        if (instIds[i] !== featureId) continue;
        obj.getMatrixAt(i, m);
        tmpPos.setFromMatrixPosition(m);
        acc.add(tmpPos);
        instHits += 1;
      }
      if (instHits === 0) continue;
      worldPos.copy(acc).multiplyScalar(1 / instHits);
      obj.localToWorld(worldPos);
      const screen = projectWorldPointToScreen(worldPos.x, worldPos.z, worldPos.y);
      return { ...screen, y: worldPos.y };
    }
    if (triIds && obj instanceof THREE.Mesh) {
      const geometry = obj.geometry;
      const position = geometry.getAttribute('position');
      if (!position) continue;
      const index = geometry.getIndex();
      const vertLimit = index ? index.count : position.count;
      let faceHits = 0;
      const acc = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      for (let faceIdx = 0; faceIdx < triIds.length; faceIdx++) {
        if (triIds[faceIdx] !== featureId) continue;
        if (faceIdx * 3 + 2 >= vertLimit) continue;
        const ia = index ? index.getX(faceIdx * 3) : faceIdx * 3;
        const ib = index ? index.getX(faceIdx * 3 + 1) : faceIdx * 3 + 1;
        const ic = index ? index.getX(faceIdx * 3 + 2) : faceIdx * 3 + 2;
        if (ia >= position.count || ib >= position.count || ic >= position.count) continue;
        tmp.set(
          (position.getX(ia) + position.getX(ib) + position.getX(ic)) / 3,
          (position.getY(ia) + position.getY(ib) + position.getY(ic)) / 3,
          (position.getZ(ia) + position.getZ(ib) + position.getZ(ic)) / 3,
        );
        acc.add(tmp);
        faceHits += 1;
      }
      if (faceHits === 0) continue;
      worldPos.copy(acc).multiplyScalar(1 / faceHits);
      obj.updateWorldMatrix(true, false);
      obj.localToWorld(worldPos);
      const screen = projectWorldPointToScreen(worldPos.x, worldPos.z, worldPos.y);
      return { ...screen, y: worldPos.y };
    }
  }
  return null;
}

export function pickAtlasThreeCanonicalId(params: {
  readonly px: number;
  readonly py: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly raycaster: THREE.Raycaster;
  readonly camera: THREE.Camera;
  readonly allPickables: THREE.Object3D[];
  readonly doc: UnifiedCanvasDoc | null;
  readonly hasWorldMaps: boolean;
  readonly worldSources: ReadonlyMap<string, AtlasThreeWorldMapSource>;
}): string | null {
  const {
    px,
    py,
    clientWidth,
    clientHeight,
    raycaster,
    camera,
    allPickables,
    doc,
    hasWorldMaps,
    worldSources,
  } = params;
  const w = clientWidth || 1;
  const h = clientHeight || 1;
  const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(allPickables, false);
  const tokenIds = new Set<string>((doc?.tokens ?? []).map((t) => t.id));
  const doorIds = new Set<string>((doc?.doors ?? []).map((d) => d.id));
  const objectIds = new Set<string>((doc?.objects ?? []).map((o) => o.id));
  if (hasWorldMaps) {
    for (const src of worldSources.values()) {
      for (const t of src.doc.tokens ?? []) tokenIds.add(t.id);
      for (const d of src.doc.doors ?? []) doorIds.add(d.id);
      for (const o of src.doc.objects) objectIds.add(o.id);
    }
  }
  let firstDoor: string | null = null;
  let firstObject: string | null = null;
  let fallback: string | null = null;
  for (const hit of hits) {
    let id: string | null = null;
    const triIds = hit.object.userData.triIds as string[] | undefined;
    const instIds = hit.object.userData.instanceIds as string[] | undefined;
    if (triIds && typeof hit.faceIndex === 'number') {
      id = triIds[hit.faceIndex] ?? null;
    } else if (instIds && typeof hit.instanceId === 'number') {
      id = instIds[hit.instanceId] ?? null;
    }
    if (!id || id.startsWith('__') || id === 'g.ocean' || id === 'w.ocean') continue;
    if (tokenIds.has(id)) return id;
    if (!firstDoor && doorIds.has(id)) firstDoor = id;
    if (!firstObject && objectIds.has(id)) firstObject = id;
    if (!fallback) fallback = id;
  }
  return firstDoor ?? firstObject ?? fallback;
}
