/**
 * atlas-three-terra-cona-picking — Building picking, hover/selection highlight rings & edit metadata sync.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terra-cona-picking.ts
 */
import * as THREE from 'three';
import {
  fingerprintTerraConaBuildingEdits,
  type TerraConaBuildingEditsState,
  type TerraConaBuildingOverride,
} from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  getTerraConaAssetPhysicalMeta,
  sampleTerraConaReliefElevation,
  type TerraConaBuildingInstance,
  type TerraConaBuildingKind,
  type TerraConaCityBlueprint,
  type TerraConaRealm,
} from '../../../domains/world/terra-cona';
import { buildTerrainConformingRingGeometry } from './atlas-three-terra-cona-meshes';
import type {
  ResolvedRenderItem,
  TerraConaBuildingPickHit,
} from './atlas-three-terra-cona-types';

export type TerraConaSettlementTransform = {
  readonly capital: string;
  readonly worldAnchorX: number;
  readonly worldAnchorZ: number;
  readonly canvasAnchorX: number;
  readonly canvasAnchorZ: number;
  readonly cityScale: number;
};

export type TerraConaPickingContext = {
  readonly group: THREE.Group;
  readonly cityGroups: Map<string, THREE.Group>;
  readonly pickableMeshes: THREE.InstancedMesh[];
  readonly tmpMat: THREE.Matrix4;
  readonly tmpPos: THREE.Vector3;
  readonly tmpScale: THREE.Vector3;
  readonly tmpQuat: THREE.Quaternion;
  readonly disposed: boolean;
  hoverRing: THREE.Mesh | null;
  selectedRing: THREE.Mesh | null;
  hoverRingGeo: THREE.BufferGeometry | null;
  selectedRingGeo: THREE.BufferGeometry | null;
  hoverRingMat: THREE.MeshBasicMaterial | null;
  selectedRingMat: THREE.MeshBasicMaterial | null;
  hoveredCapital: string | null;
  hoveredBuildingId: string | null;
  selectedCapital: string | null;
  selectedBuildingId: string | null;
  activeSettlementTransform: TerraConaSettlementTransform | null;
  highlightDisposedCount: number;
  lastSampleGroundY: ((wx: number, wz: number) => number) | null;
  lastMetadataFp: string;
  readonly customGroup: THREE.Group | null;
  readonly cityBlueprintGroup?: THREE.Group | null;
  readonly siteGroups: Map<string, THREE.Group>;
  readonly enabled: boolean;
};

export function ensureTerraConaHighlightRings(ctx: TerraConaPickingContext): void {
    if (ctx.disposed) return;
    if (!ctx.hoverRing) {
      ctx.hoverRingGeo = new THREE.BufferGeometry();
      ctx.hoverRingMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b, // Gold / Amber = hover feedback (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      ctx.hoverRing = new THREE.Mesh(ctx.hoverRingGeo, ctx.hoverRingMat);
      ctx.hoverRing.name = 'atlas3:terra-cona-hover-ring';
      ctx.hoverRing.visible = false;
      ctx.hoverRing.renderOrder = 25;
      ctx.group.add(ctx.hoverRing);
    }
    if (!ctx.selectedRing) {
      ctx.selectedRingGeo = new THREE.BufferGeometry();
      ctx.selectedRingMat = new THREE.MeshBasicMaterial({
        color: 0x06b6d4, // Cyan / Teal = selected / active (SagaTree THEME_GUIDE)
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      ctx.selectedRing = new THREE.Mesh(ctx.selectedRingGeo, ctx.selectedRingMat);
      ctx.selectedRing.name = 'atlas3:terra-cona-selected-ring';
      ctx.selectedRing.visible = false;
      ctx.selectedRing.renderOrder = 26;
      ctx.group.add(ctx.selectedRing);
    }
  }

export function disposeTerraConaHighlightRings(ctx: TerraConaPickingContext): void {
    ctx.hoveredCapital = null;
    ctx.hoveredBuildingId = null;
    ctx.selectedCapital = null;
    ctx.selectedBuildingId = null;
    if (ctx.hoverRing) {
      ctx.group.remove(ctx.hoverRing);
      ctx.hoverRing = null;
    }
    if (ctx.selectedRing) {
      ctx.group.remove(ctx.selectedRing);
      ctx.selectedRing = null;
    }
    if (ctx.hoverRingGeo) {
      ctx.hoverRingGeo.dispose();
      ctx.hoverRingGeo = null;
      ctx.highlightDisposedCount += 1;
    }
    if (ctx.selectedRingGeo) {
      ctx.selectedRingGeo.dispose();
      ctx.selectedRingGeo = null;
      ctx.highlightDisposedCount += 1;
    }
    if (ctx.hoverRingMat) {
      ctx.hoverRingMat.dispose();
      ctx.hoverRingMat = null;
    }
    if (ctx.selectedRingMat) {
      ctx.selectedRingMat.dispose();
      ctx.selectedRingMat = null;
    }
  }

export function findTerraConaInstanceWorldTransform(ctx: TerraConaPickingContext,
    buildingId: string,
  ): { readonly x: number; readonly y: number; readonly z: number; readonly radius: number } | null {
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const idx = instances.findIndex((item) => item.id === buildingId);
      if (idx < 0) continue;
      const item = instances[idx]!;
      mesh.getMatrixAt(idx, ctx.tmpMat);
      ctx.tmpMat.premultiply(mesh.matrixWorld);
      ctx.tmpMat.decompose(ctx.tmpPos, ctx.tmpQuat, ctx.tmpScale);
      const assetRadius =
        typeof mesh.userData.terraConaAssetRadius === 'number'
          ? mesh.userData.terraConaAssetRadius
          : item.landmark
            ? 3.2
            : 2.1;
      const worldScale = Math.max(Math.abs(ctx.tmpScale.x), Math.abs(ctx.tmpScale.z));
      return {
        x: ctx.tmpPos.x,
        y: ctx.tmpPos.y,
        z: ctx.tmpPos.z,
        radius: Math.max(1.6, assetRadius * worldScale),
      };
    }
    return null;
  }

export function getTerraConaCanvasRingPosForId(ctx: TerraConaPickingContext,
    buildingId: string,
  ): { readonly x: number; readonly y: number; readonly z: number } | null {
    const tr = findTerraConaInstanceWorldTransform(ctx, buildingId);
    return tr ? { x: tr.x, y: tr.y, z: tr.z } : null;
  }

export function setTerraConaHoveredBuilding(ctx: TerraConaPickingContext,hit: TerraConaBuildingPickHit | null): void {
    if (ctx.disposed) return;
    if (!hit) {
      ctx.hoveredCapital = null;
      ctx.hoveredBuildingId = null;
      if (ctx.hoverRing) ctx.hoverRing.visible = false;
      return;
    }
    ensureTerraConaHighlightRings(ctx);
    if (!ctx.hoverRing) return;
    ctx.hoveredCapital = hit.capital;
    ctx.hoveredBuildingId = hit.buildingId;
    const pos = getTerraConaCanvasRingPosForId(ctx, hit.buildingId);
    const cityScale = ctx.activeSettlementTransform?.cityScale ?? 1.0;
    const fallbackY = pos ? pos.y : hit.worldY;
    const rx = pos ? pos.x : hit.worldX;
    const rz = pos ? pos.z : hit.worldZ;
    const baseRadius = Math.max(1.8, hit.radiusWu);
    const sampleY = pos && ctx.lastSampleGroundY ? ctx.lastSampleGroundY : () => fallbackY;
    const nextGeo = buildTerrainConformingRingGeometry(
      rx,
      rz,
      baseRadius * 0.88,
      baseRadius * 1.06,
      sampleY,
      0.24 * cityScale,
      fallbackY,
    );
    if (ctx.hoverRingGeo) {
      ctx.hoverRingGeo.dispose();
      ctx.highlightDisposedCount += 1;
    }
    ctx.hoverRingGeo = nextGeo;
    ctx.hoverRing.geometry = nextGeo;
    ctx.hoverRing.position.set(0, 0, 0);
    ctx.hoverRing.scale.set(1, 1, 1);
    ctx.hoverRing.visible = true;
  }

  /** Convert a canvas ground point (e.g. from raycast) to canonical Terra Cona world coordinates. */
export function terraConaCanvasPointToWorld(ctx: TerraConaPickingContext,canvasX: number, canvasZ: number): { readonly x: number; readonly z: number } {
    const tr = ctx.activeSettlementTransform;
    if (!tr) return { x: canvasX, z: canvasZ };
    return {
      x: tr.worldAnchorX + (canvasX - tr.canvasAnchorX) / tr.cityScale,
      z: tr.worldAnchorZ + (canvasZ - tr.canvasAnchorZ) / tr.cityScale,
    };
  }

export function setTerraConaSelectedBuilding(ctx: TerraConaPickingContext,hit: TerraConaBuildingPickHit | null): void {
    if (ctx.disposed) return;
    if (!hit) {
      ctx.selectedCapital = null;
      ctx.selectedBuildingId = null;
      if (ctx.selectedRing) ctx.selectedRing.visible = false;
      return;
    }
    ensureTerraConaHighlightRings(ctx);
    if (!ctx.selectedRing) return;
    ctx.selectedCapital = hit.capital;
    ctx.selectedBuildingId = hit.buildingId;
    const hitMesh = getTerraConaCanvasRingPosForId(ctx, hit.buildingId);
    const cityScale = ctx.activeSettlementTransform?.cityScale ?? 1.0;
    const fallbackY = hitMesh ? hitMesh.y : hit.worldY;
    const rx = hitMesh ? hitMesh.x : hit.worldX;
    const rz = hitMesh ? hitMesh.z : hit.worldZ;
    const baseRadius = Math.max(2.0, hit.radiusWu * 1.06);
    const sampleY = hitMesh && ctx.lastSampleGroundY ? ctx.lastSampleGroundY : () => fallbackY;
    const nextGeo = buildTerrainConformingRingGeometry(
      rx,
      rz,
      baseRadius * 0.85,
      baseRadius * 1.08,
      sampleY,
      0.26 * cityScale,
      fallbackY,
    );
    if (ctx.selectedRingGeo) {
      ctx.selectedRingGeo.dispose();
      ctx.highlightDisposedCount += 1;
    }
    ctx.selectedRingGeo = nextGeo;
    ctx.selectedRing.geometry = nextGeo;
    ctx.selectedRing.position.set(0, 0, 0);
    ctx.selectedRing.scale.set(1, 1, 1);
    ctx.selectedRing.visible = true;
  }

export function toTerraConaPickHit(ctx: TerraConaPickingContext,
    inst: THREE.InstancedMesh,
    instanceId: number,
  ): TerraConaBuildingPickHit | null {
    const instances = inst.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
    if (!instances || instanceId < 0 || instanceId >= instances.length) return null;
    const item = instances[instanceId];
    if (!item) return null;
    inst.getMatrixAt(instanceId, ctx.tmpMat);
    ctx.tmpMat.premultiply(inst.matrixWorld);
    ctx.tmpMat.decompose(ctx.tmpPos, ctx.tmpQuat, ctx.tmpScale);
    const assetRadius =
      typeof inst.userData.terraConaAssetRadius === 'number'
        ? inst.userData.terraConaAssetRadius
        : item.landmark
          ? 3.2
          : 2.1;
    const worldScale = Math.max(Math.abs(ctx.tmpScale.x), Math.abs(ctx.tmpScale.z));
    const radiusWu = Math.max(1.6, assetRadius * worldScale);
    const worldPos = ctx.tmpPos.clone();
    const meta = getTerraConaAssetPhysicalMeta(item.assetId);
    return {
      capital: item.capital,
      realm: item.realm,
      buildingId: item.id,
      assetId: item.assetId,
      landmark: item.landmark,
      kind: item.kind,
      ...(item.siteName ? { siteName: item.siteName } : {}),
      ...(item.customName ? { customName: item.customName } : {}),
      ...(item.gmNote ? { gmNote: item.gmNote } : {}),
      ...(item.interiorUpperFloors !== undefined ? { interiorUpperFloors: item.interiorUpperFloors } : {}),
      ...(item.interiorHasCellar !== undefined ? { interiorHasCellar: item.interiorHasCellar } : {}),
      ...(item.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: item.interiorHasSecretDungeon } : {}),
      ...(item.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: item.interiorDungeonTheme } : {}),
      ...(item.interiorSeedOffset !== undefined ? { interiorSeedOffset: item.interiorSeedOffset } : {}),
      ...(item.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: item.interiorSecretForPlayers } : {}),
      rotationRad: item.rotationRad,
      scale: item.scale,
      ...(item.scaleX !== undefined ? { scaleX: item.scaleX } : {}),
      ...(item.scaleZ !== undefined ? { scaleZ: item.scaleZ } : {}),
      isCustom: item.isCustom,
      hasOverride: item.hasOverride,
      worldX: item.worldX,
      worldY: worldPos.y,
      worldZ: item.worldZ,
      radiusWu,
      widthM: item.widthM ?? meta.widthM,
      depthM: item.depthM ?? meta.depthM,
      heightM: item.heightM ?? meta.heightM,
      archetype: item.archetype ?? meta.archetype,
      roofStyle: item.roofStyle ?? meta.roofStyle,
      defaultBasement: item.defaultBasement ?? meta.defaultBasement,
    };
  }

  /** Raycast active Terra Cona InstancedMesh buildings and map instanceId → stable building ref + distance. */
export function pickTerraConaBuildingWithDistance(
    ctx: TerraConaPickingContext,
    raycaster: THREE.Raycaster,
  ): { readonly hit: TerraConaBuildingPickHit; readonly distance: number } | null {
    if (ctx.disposed || !ctx.enabled || ctx.pickableMeshes.length === 0) return null;
    ctx.group.updateMatrixWorld(true);
    const hits = raycaster.intersectObjects(ctx.pickableMeshes, false);
    for (const hit of hits) {
      if (!(hit.object instanceof THREE.InstancedMesh)) continue;
      if (typeof hit.instanceId !== 'number') continue;
      const mapped = toTerraConaPickHit(ctx, hit.object, hit.instanceId);
      if (mapped) return { hit: mapped, distance: hit.distance };
    }
    return null;
  }

  /** Raycast active Terra Cona InstancedMesh buildings and map instanceId → stable building ref. */
export function pickTerraConaBuilding(ctx: TerraConaPickingContext,raycaster: THREE.Raycaster): TerraConaBuildingPickHit | null {
    return pickTerraConaBuildingWithDistance(ctx, raycaster)?.hit ?? null;
  }

  /** Deterministic list of currently rendered building hits (used by accessibility & E2E). */
export function listTerraConaRenderedBuildings(ctx: TerraConaPickingContext,capital?: string): TerraConaBuildingPickHit[] {
    if (ctx.disposed || !ctx.enabled) return [];
    ctx.group.updateMatrixWorld(true);
    const seen = new Set<string>();
    const out: TerraConaBuildingPickHit[] = [];
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      for (let i = 0; i < instances.length; i += 1) {
        const item = instances[i]!;
        if (capital && item.capital !== capital) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const hit = toTerraConaPickHit(ctx, mesh, i);
        if (hit) out.push(hit);
      }
    }
    return out;
  }

export function getTerraConaBuildingHitById(ctx: TerraConaPickingContext,buildingId: string): TerraConaBuildingPickHit | null {
    if (ctx.disposed || !ctx.enabled) return null;
    ctx.group.updateMatrixWorld(true);
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as readonly ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const idx = instances.findIndex((item) => item.id === buildingId);
      if (idx >= 0) return toTerraConaPickHit(ctx, mesh, idx);
    }
    return null;
  }

  /** Return exact scene/canvas transform & radius for placing the 3D transform gizmo on a selected building. */
export function getTerraConaBuildingCanvasTransform(ctx: TerraConaPickingContext,
    buildingId: string,
  ): { readonly canvasX: number; readonly canvasY: number; readonly canvasZ: number; readonly radius: number } | null {
    if (ctx.disposed || !ctx.enabled) return null;
    ctx.group.updateMatrixWorld(true);
    const tr = findTerraConaInstanceWorldTransform(ctx, buildingId);
    return tr
      ? { canvasX: tr.x, canvasY: tr.y, canvasZ: tr.z, radius: tr.radius }
      : null;
  }

  /** Update non-geometry pick metadata (customName/gmNote/interior*) in place without disposing meshes. */
export function syncTerraConaPickMetadata(ctx: TerraConaPickingContext,edits: TerraConaBuildingEditsState | null | undefined): void {
    const overrides = edits?.overrides ?? {};
    const customById = new Map<string, TerraConaBuildingEditsState['customBuildings'][number]>();
    if (edits) {
      for (const b of edits.customBuildings) {
        customById.set(b.id, b);
      }
    }
    for (const mesh of ctx.pickableMeshes) {
      const instances = mesh.userData.terraConaInstances as ResolvedRenderItem[] | undefined;
      if (!instances) continue;
      const baseDefaults = mesh.userData.terraConaBaseDefaults as
        | ReadonlyArray<{ readonly customName?: string; readonly gmNote?: string; readonly secretForPlayers?: boolean }>
        | undefined;
      mesh.userData.terraConaInstances = instances.map((item, idx) => {
        if (item.isCustom) {
          const cb = customById.get(item.id);
          if (!cb) return item;
          return {
            ...item,
            customName: cb.customName,
            gmNote: cb.gmNote,
            interiorUpperFloors: cb.interiorUpperFloors,
            interiorHasCellar: cb.interiorHasCellar,
            interiorHasSecretDungeon: cb.interiorHasSecretDungeon,
            interiorDungeonTheme: cb.interiorDungeonTheme,
            interiorSeedOffset: cb.interiorSeedOffset,
            interiorSecretForPlayers: cb.interiorSecretForPlayers,
          };
        }
        const ov = Object.hasOwn(overrides, item.id) ? overrides[item.id] : undefined;
        const base = baseDefaults?.[idx];
        return {
          ...item,
          customName: ov?.customName ?? base?.customName,
          gmNote: ov?.gmNote ?? base?.gmNote,
          interiorUpperFloors: ov?.interiorUpperFloors,
          interiorHasCellar: ov?.interiorHasCellar,
          interiorHasSecretDungeon: ov?.interiorHasSecretDungeon,
          interiorDungeonTheme: ov?.interiorDungeonTheme,
          interiorSeedOffset: ov?.interiorSeedOffset,
          interiorSecretForPlayers: ov?.interiorSecretForPlayers ?? base?.secretForPlayers,
          hasOverride: Boolean(ov),
        };
      });
    }
  }

export function rebuildTerraConaPickableMeshes(ctx: TerraConaPickingContext): void {
    ctx.pickableMeshes.length = 0;
    const collect = (group: THREE.Group): void => {
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh && Array.isArray(obj.userData.terraConaInstances)) {
          ctx.pickableMeshes.push(obj);
        }
      });
    };
    for (const city of ctx.cityGroups.values()) collect(city);
    for (const site of ctx.siteGroups.values()) collect(site);
    if (ctx.customGroup) collect(ctx.customGroup);
    if (ctx.cityBlueprintGroup) collect(ctx.cityBlueprintGroup);
  }

export function resolveTerraConaOverrideItems(ctx: TerraConaPickingContext,
    baseItems: readonly TerraConaBuildingInstance[],
    meta: {
      readonly capital: string;
      readonly realm: string;
      readonly kind: TerraConaBuildingKind;
      readonly siteName?: string;
    },
    canvasAnchorX: number,
    canvasAnchorZ: number,
    worldAnchorX: number,
    worldAnchorZ: number,
    cityScale: number,
    overrides: Readonly<Record<string, TerraConaBuildingOverride>>,
  ): ResolvedRenderItem[] {
    const out: ResolvedRenderItem[] = [];
    for (const item of baseItems) {
      const ov = Object.hasOwn(overrides, item.id) ? overrides[item.id] : undefined;
      if (ov?.deleted === true) continue;
      const assetId = ov?.assetId && TERRA_CONA_ASSET_BY_ID.has(ov.assetId) ? ov.assetId : item.assetId;
      // Canonical world-space coordinates persisted in overrides
      const worldX = ov?.x !== undefined ? ov.x : worldAnchorX + item.x;
      const worldZ = ov?.z !== undefined ? ov.z : worldAnchorZ + item.z;
      const localX = (worldX - worldAnchorX) * cityScale;
      const localZ = (worldZ - worldAnchorZ) * cityScale;
      out.push({
        id: item.id,
        assetId,
        landmark: item.landmark,
        kind: meta.kind,
        ...(meta.siteName ? { siteName: meta.siteName } : {}),
        ...(ov?.customName ? { customName: ov.customName } : {}),
        ...(ov?.gmNote ? { gmNote: ov.gmNote } : {}),
        ...(ov?.interiorUpperFloors !== undefined ? { interiorUpperFloors: ov.interiorUpperFloors } : {}),
        ...(ov?.interiorHasCellar !== undefined ? { interiorHasCellar: ov.interiorHasCellar } : {}),
        ...(ov?.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: ov.interiorHasSecretDungeon } : {}),
        ...(ov?.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: ov.interiorDungeonTheme } : {}),
        ...(ov?.interiorSeedOffset !== undefined ? { interiorSeedOffset: ov.interiorSeedOffset } : {}),
        ...(ov?.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: ov.interiorSecretForPlayers } : {}),
        worldX,
        worldZ,
        localX,
        localZ,
        rotationRad: ov?.rotationRad !== undefined ? ov.rotationRad : item.rotationRad,
        scale: ov?.scale !== undefined ? ov.scale : item.scale,
        ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}),
        ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
        footprintRadius: item.footprintRadius,
        isCustom: false,
        hasOverride: Boolean(ov),
        capital: meta.capital,
        realm: meta.realm,
      });
    }
    return out;
  }

export function refreshTerraConaSelectedRing(ctx: TerraConaPickingContext): void {
    if (!ctx.selectedBuildingId) return;
    const updated = getTerraConaBuildingHitById(ctx, ctx.selectedBuildingId);
    if (!updated) {
      ctx.selectedCapital = null;
      ctx.selectedBuildingId = null;
      if (ctx.selectedRing) ctx.selectedRing.visible = false;
      return;
    }
    setTerraConaSelectedBuilding(ctx, updated);
  }

export function refreshTerraConaHoveredRing(ctx: TerraConaPickingContext): void {
    if (!ctx.hoveredBuildingId) return;
    const updated = getTerraConaBuildingHitById(ctx, ctx.hoveredBuildingId);
    if (!updated) {
      ctx.hoveredCapital = null;
      ctx.hoveredBuildingId = null;
      if (ctx.hoverRing) ctx.hoverRing.visible = false;
      return;
    }
    setTerraConaHoveredBuilding(ctx, updated);
  }
