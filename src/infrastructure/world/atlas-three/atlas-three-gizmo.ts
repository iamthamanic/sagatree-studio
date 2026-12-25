/**
 * atlas-three-gizmo — Computes and applies the 3D selection ring / X-Z transform gizmo
 * state for Terra Cona buildings, objects, tokens, and doors.
 */
import type * as THREE from 'three';
import {
  floorElevationY,
  wallPointAt,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import type { AtlasThreeTerraConaLayer } from './atlas-three-terra-cona';

export type UpdateSelectionGizmoParams = {
  readonly gizmoGroup: THREE.Group;
  readonly selectionRing: THREE.Mesh;
  readonly gizmoAxisX: THREE.Mesh;
  readonly gizmoAxisZ: THREE.Mesh;
  readonly gizmoVisible: boolean;
  readonly selectedId: string | null;
  readonly terraConaEnabled: boolean;
  readonly selectedTerraConaBuildingId: string | null;
  readonly terraCona: AtlasThreeTerraConaLayer | null;
  readonly doc: UnifiedCanvasDoc | null;
  readonly activeFloorLevel: number | null;
};

export function updateAtlasThreeSelectionGizmo(params: UpdateSelectionGizmoParams): void {
  const {
    gizmoGroup,
    selectionRing,
    gizmoAxisX,
    gizmoAxisZ,
    gizmoVisible,
    selectedId,
    terraConaEnabled,
    selectedTerraConaBuildingId,
    terraCona,
    doc,
    activeFloorLevel,
  } = params;

  // Terra Cona selected building 3D transform gizmo (X=Gold, Z=Cyan; Cyan ring owned by Terra Cona layer)
  if (!selectedId && terraConaEnabled && selectedTerraConaBuildingId && terraCona) {
    const bt = terraCona.getBuildingCanvasTransform(selectedTerraConaBuildingId);
    if (bt && gizmoVisible) {
      const axisLen = Math.max(6, Math.min(28, bt.radius * 1.15));
      const thick = Math.max(1.2, Math.min(5, axisLen * 0.16));
      gizmoGroup.position.set(bt.canvasX, bt.canvasY + 1.2, bt.canvasZ);
      selectionRing.visible = false;
      gizmoAxisX.scale.set(axisLen, thick, thick);
      gizmoAxisZ.scale.set(thick, thick, axisLen);
      gizmoAxisX.visible = true;
      gizmoAxisZ.visible = true;
      gizmoGroup.visible = true;
      return;
    }
    gizmoGroup.visible = false;
    return;
  }

  if (!selectedId || !doc) {
    gizmoGroup.visible = false;
    return;
  }

  selectionRing.visible = true;
  const isFloorVisible = (lvl: number): boolean => {
    if (activeFloorLevel === null) return true;
    if (activeFloorLevel >= 0) return lvl >= 0 && lvl <= activeFloorLevel;
    return lvl === activeFloorLevel;
  };

  const obj = doc.objects.find((o) => o.id === selectedId);
  if (obj) {
    const objFloor = obj.floorLevel ?? 0;
    if (!isFloorVisible(objFloor)) {
      gizmoGroup.visible = false;
      return;
    }
    const floorY = floorElevationY(doc.floors ?? [], objFloor);
    const radius = Math.max(16, obj.size * 44);
    gizmoGroup.position.set(obj.x, floorY + (obj.z ?? 0) + 1.2, obj.y);
    selectionRing.scale.set(radius, 1, radius);
    gizmoAxisX.scale.set(radius * 1.45, 1, 1);
    gizmoAxisZ.scale.set(1, 1, radius * 1.45);
    gizmoAxisX.visible = gizmoVisible;
    gizmoAxisZ.visible = gizmoVisible;
    gizmoGroup.visible = true;
    return;
  }

  const token = (doc.tokens ?? []).find((t) => t.id === selectedId);
  if (token) {
    const tkFloor = token.floorLevel ?? 0;
    if (!isFloorVisible(tkFloor)) {
      gizmoGroup.visible = false;
      return;
    }
    const floorY = floorElevationY(doc.floors ?? [], tkFloor);
    const radius = Math.max(12, token.radius * 1.45);
    gizmoGroup.position.set(token.x, floorY + (token.z ?? 0) + 1.2, token.y);
    selectionRing.scale.set(radius, 1, radius);
    gizmoAxisX.scale.set(radius * 1.45, 1, 1);
    gizmoAxisZ.scale.set(1, 1, radius * 1.45);
    gizmoAxisX.visible = gizmoVisible;
    gizmoAxisZ.visible = gizmoVisible;
    gizmoGroup.visible = true;
    return;
  }

  const door = (doc.doors ?? []).find((d) => d.id === selectedId);
  if (door) {
    const wall = doc.walls.find((w) => w.id === door.wallId);
    if (wall) {
      const doorFloor = door.floorLevel ?? wall.floorLevel ?? 0;
      if (!isFloorVisible(doorFloor)) {
        gizmoGroup.visible = false;
        return;
      }
      const [dx, dz] = wallPointAt(wall, door.t);
      const floorY = floorElevationY(doc.floors ?? [], doorFloor);
      const radius = Math.max(14, door.width * 0.85);
      gizmoGroup.position.set(dx, floorY + 1.2, dz);
      selectionRing.scale.set(radius, 1, radius);
      gizmoAxisX.visible = false;
      gizmoAxisZ.visible = false;
      gizmoGroup.visible = true;
      return;
    }
  }

  gizmoGroup.visible = false;
}
