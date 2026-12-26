/**
 * atlas-three-multimap-sync — Per-group scene-plan sync, overlay cutout builds & continuous opacity damping.
 * Location: src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts
 */
import * as THREE from 'three';
import {
  DEFAULT_ATLAS_BOUNDS,
  atlasGeometryLodRank,
  buildAtlasMapGroupCacheKey,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
  type AtlasStreamingPresetBudget,
  type AtlasWorldCameraState,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldSceneGroupPlan,
  type AtlasWorldScenePlan,
} from '../../../domains/world/atlas';
import {
  ATLAS_THREE_SURFACES,
  buildAtlasScatterGeometry,
  buildAtlasThreeScenePlan,
  scatterKindHasTierGeometry,
  type AtlasThreeLook,
  type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey,
  type SharedWorldTerrainBinding,
} from './atlas-three-scene';
import type { AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import { createAtlasThreeFogOverlay } from './atlas-three-play-objects';
import type { AtlasThreeWorldTerrain } from './atlas-three-world-terrain';
import {
  OPACITY_DAMP_RATE,
  OPACITY_EXIT_EPSILON,
  applyLocalCutoutFilter,
  applyWorldTransformToGroup,
  computeMacroOverlayTargetOpacity,
  computeMacroWaterTargetOpacity,
  cutoutSignature,
  multiMapDepthLiftY,
  type AtlasThreeMapGroupNode,
  type AtlasThreeWorldMapSource,
  type ClonedGroupMaterial,
} from './atlas-three-multimap-helpers';

export type AtlasThreeMultiMapSyncInput = {
  readonly scenePlan: AtlasWorldScenePlan;
  readonly sources: ReadonlyMap<string, AtlasThreeWorldMapSource>;
  readonly presetId: AtlasGraphicsPresetId;
  readonly hideRoofs: boolean;
  /** Explore/play: suppress path/border wire ribbons. */
  readonly hideRoads?: boolean;
  readonly viewSpan: number;
  readonly camera?: AtlasWorldCameraState;
  readonly viewportPx?: { readonly width: number; readonly height: number };
  readonly dtSec?: number;
  /** When true (deep indoor focus), hide + skip Visumaxx chunk rebuilds for fill-rate. */
  readonly suspendWorldTerrain?: boolean;
  /** Active cutaway ceiling level (#1315) for interior maps. */
  readonly activeFloorLevel?: number | null;
  /** Active procedural geometry LOD tier (#1298). */
  readonly lodTier?: AtlasGeometryLodTier;
  /** Party/player view projection flag (#1316) for 3D Fog-of-War shroud opacity. */
  readonly isPlayerView?: boolean;
  /** AuthZ cache scope key (#1301/#1319). */
  readonly authScopeKey?: string;
  /** Preset-scoped streaming & terrain budgets (#1301/#1319). */
  readonly streamingBudget?: AtlasStreamingPresetBudget;
};

export type MultiMapSyncContext = {
  readonly rootGroup: THREE.Group;
  readonly worldTerrain: AtlasThreeWorldTerrain;
  readonly groups: Map<string, AtlasThreeMapGroupNode>;
  readonly getMaterial: (key: AtlasThreeSurfaceKey, seedOverride?: string) => THREE.Material;
  readonly waterMaterial: THREE.Material;
  readonly aoMaterial?: THREE.Material;
  readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry;
  readonly authScopeKey: string;
  readonly lastRootId: string | null;
  readonly lastTerrainSourceKey: string;
  readonly terraConaHeightfieldOverride: AtlasWorldHeightfieldSource | null;
  readonly lodTier: AtlasGeometryLodTier;
  readonly applyOpacityToNode: (node: AtlasThreeMapGroupNode) => void;
  readonly disposeGroupNode: (node: AtlasThreeMapGroupNode) => void;
};

export function syncMultiMapGroups(
  ctx: MultiMapSyncContext,
  input: AtlasThreeMultiMapSyncInput,
  hasSharedTerrain: boolean,
): void {
    const suspendTerrain = Boolean(input.suspendWorldTerrain);
    ctx.worldTerrain.rootGroup.visible = hasSharedTerrain && !suspendTerrain;
    if (hasSharedTerrain && !suspendTerrain && input.camera && input.viewportPx) {
      ctx.worldTerrain.sync({
        camera: input.camera,
        viewportPx: input.viewportPx,
        authScopeKey: ctx.authScopeKey,
        streamingBudget: input.streamingBudget,
      });
    }

    const wantedIds = new Set(input.scenePlan.entries.map((e) => e.mapId));
    const useSmoothDamp = typeof input.dtSec === 'number' && Number.isFinite(input.dtSec);
    const dampAlpha = useSmoothDamp
      ? 1 - Math.exp(-OPACITY_DAMP_RATE * Math.max(0.001, Math.min(0.1, input.dtSec!)))
      : 1;

    // 1) Fade out or dispose groups that left the active scene plan
    for (const [mapId, node] of [...ctx.groups.entries()]) {
      if (wantedIds.has(mapId)) continue;
      if (
        useSmoothDamp &&
        node.depth > 1 &&
        (node.currentOpacity > OPACITY_EXIT_EPSILON || node.currentWaterOpacity > OPACITY_EXIT_EPSILON)
      ) {
        node.exiting = true;
        node.targetOpacity = 0;
        node.targetWaterOpacity = 0;
        node.detailWeight = 0;
        node.currentOpacity += (0 - node.currentOpacity) * dampAlpha;
        node.currentWaterOpacity += (0 - node.currentWaterOpacity) * dampAlpha;
        ctx.applyOpacityToNode(node);
        if (
          node.currentOpacity <= OPACITY_EXIT_EPSILON &&
          node.currentWaterOpacity <= OPACITY_EXIT_EPSILON
        ) {
          ctx.disposeGroupNode(node);
          ctx.groups.delete(mapId);
        }
      } else {
        ctx.disposeGroupNode(node);
        ctx.groups.delete(mapId);
      }
    }

    // Compute highest active child detailWeight per parent so coarse outdoor parent overlays
    // (coarse land roads, world landmark icons) smoothly yield to detailed settlements/buildings
    // while the ONE shared chunked world terrain stays 100% opaque underneath!
    const maxChildWeightByParent = new Map<string, number>();
    const hasIndoorChildByParent = new Map<string, boolean>();
    let hasActiveSettlementOrDeeper = false;
    for (const e of input.scenePlan.entries) {
      if (e.depth >= 4 && e.detailWeight > 0.25) {
        hasActiveSettlementOrDeeper = true;
      }
      if (!e.parentMapId) continue;
      const prev = maxChildWeightByParent.get(e.parentMapId) ?? 0;
      if (e.detailWeight > prev) {
        maxChildWeightByParent.set(e.parentMapId, e.detailWeight);
      }
      const childSrc = input.sources.get(e.mapId);
      if (childSrc?.look === 'indoor' && e.detailWeight > 0.25) {
        hasIndoorChildByParent.set(e.parentMapId, true);
      }
    }

    // 2) Mount new groups or incrementally update transform & continuous opacity
    const worldMaterialSeed =
      input.scenePlan.rootMapId ?? ctx.lastRootId ?? 'shared-world-terrain';
    for (const entry of input.scenePlan.entries) {
      const source = input.sources.get(entry.mapId);
      if (!source) continue;

      const cSig = cutoutSignature(entry.cutoutRectsLocal);
      const rev = source.revisionKey ?? 'v0';
      const terrainSig = hasSharedTerrain ? ctx.lastTerrainSourceKey : 'local';
      // Auto roof-cutaway on a settlement when an interior building/room inside it is active!
      const effectiveHideRoofs =
        input.hideRoofs || Boolean(hasIndoorChildByParent.get(entry.mapId));
      const hideRoads = Boolean(input.hideRoads);
      const activeFloorSig =
        source.mapScale === 'interior' && input.activeFloorLevel != null
          ? String(Math.round(input.activeFloorLevel))
          : 'all';
      const sig = buildAtlasMapGroupCacheKey({
        authScopeKey: ctx.authScopeKey,
        mapId: entry.mapId,
        revisionKey: rev,
        mapScale: source.mapScale,
        look: source.look,
        presetId: input.presetId,
        hideRoofs: effectiveHideRoofs,
        hideRoads,
        activeFloorSig,
        cutoutSig: cSig,
        terrainSig,
      });

      const childWeight = maxChildWeightByParent.get(entry.mapId) ?? 0;
      // Scale-aware 2-channel handover:
      //  - Macro non-water overlays (macro landmark markers & coarse roads on depth 1..3) fade
      //    completely to exact `0` before settlement scale (ZERO `0.08` ghost geometry!).
      //  - Macro rivers (`water`) stay active on the immediate regional carrier around Liang-Barsky
      //    settlement cutouts so calibrated local settlement rivers hand off without abrupt breaks.
      const isSharedMacroOutdoor =
        hasSharedTerrain && source.look === 'outdoor' && source.mapScale === 'world';
      let targetOpacity: number;
      let targetWaterOpacity: number;
      // Deep indoor (Gastraum/Herberge): drop ALL outdoor carriers immediately.
      // Camera continuity is framing — not keeping continent/settlement meshes lit.
      // Also suppress legacy miniature settlement stamps on Terra Cona world view so
      // they never sit on top of the new terrain-grounded cobblestone plazas!
      const suppressLegacyTerraConaSettlementStamp =
        ctx.terraConaHeightfieldOverride !== null &&
        input.scenePlan.activeEditorMapId === input.scenePlan.rootMapId &&
        source.mapScale === 'settlement' &&
        entry.mapId !== input.scenePlan.activeEditorMapId &&
        !hasIndoorChildByParent.get(entry.mapId);
      if ((suspendTerrain && source.look === 'outdoor') || suppressLegacyTerraConaSettlementStamp) {
        targetOpacity = 0;
        targetWaterOpacity = 0;
      } else if (isSharedMacroOutdoor) {
        targetOpacity = computeMacroOverlayTargetOpacity({
          depth: entry.depth,
          detailWeight: entry.detailWeight,
          viewSpan: input.viewSpan,
          childWeight,
          hasActiveSettlementOrDeeper,
        });
        targetWaterOpacity = computeMacroWaterTargetOpacity({
          depth: entry.depth,
          detailWeight: entry.detailWeight,
          viewSpan: input.viewSpan,
          childWeight,
          hasActiveSettlementOrDeeper,
        });
      } else if (entry.depth === 1) {
        targetOpacity = 1;
        targetWaterOpacity = 1;
      } else if (source.look === 'outdoor' && hasIndoorChildByParent.get(entry.mapId)) {
        targetOpacity = Math.max(0.45, Math.min(1, entry.detailWeight * 0.72));
        targetWaterOpacity = targetOpacity;
      } else if (source.look === 'indoor') {
        // Snap only the focused / primary indoor room. Keep-coarse neighbors must keep
        // continuous detailWeight opacity — blanket opacity=1 made every room fully
        // pickable and stole VS-08 raycasts from the focused Schankraum table.
        const isPrimaryIndoor =
          entry.mapId === input.scenePlan.activeEditorMapId || entry.detailWeight >= 0.25;
        targetOpacity = isPrimaryIndoor
          ? entry.detailWeight > 0.001
            ? 1
            : 0
          : Math.max(0, Math.min(1, entry.detailWeight));
        targetWaterOpacity = targetOpacity;
      } else {
        targetOpacity = Math.max(0, Math.min(1, entry.detailWeight));
        targetWaterOpacity = targetOpacity;
      }

      const baseElevationY =
        hasSharedTerrain && source.look === 'indoor'
          ? ctx.worldTerrain.sampleElevation(
            entry.worldTransform.centerX,
            entry.worldTransform.centerY,
          ) + 0.003
          : 0;

      const existing = ctx.groups.get(entry.mapId);
      // Indoor rooms must be pickable as soon as LOD activates them — opacity damp
      // left pivots hidden (op≤0.005) for hundreds of ms on software-GL CI and made
      // Multi-Map raycasts miss even when scene-plan ids already listed the table.
      // Snap outdoor off when deep-indoor (don't spend 180ms fading continent meshes).
      // Settlement outdoor on the focus path snaps in — no long damp that leaves a green HF hole.
      const snapSettlementFocus =
        source.mapScale === 'settlement' &&
        source.look === 'outdoor' &&
        (entry.detailWeight >= 0.85 || entry.mapId === input.scenePlan.activeEditorMapId);
      const dampThisNode =
        useSmoothDamp &&
        source.look !== 'indoor' &&
        !(suspendTerrain && source.look === 'outdoor') &&
        !snapSettlementFocus;
      if (existing && existing.buildSignature === sig) {
        // Zero rebuild: update world transform AND smoothly ramp continuous opacity!
        existing.exiting = false;
        existing.lodState = entry.lodState;
        existing.detailWeight = entry.detailWeight;
        existing.targetOpacity = targetOpacity;
        existing.targetWaterOpacity = targetWaterOpacity;
        existing.currentOpacity =
          dampThisNode
            ? existing.currentOpacity + (targetOpacity - existing.currentOpacity) * dampAlpha
            : targetOpacity;
        existing.currentWaterOpacity =
          dampThisNode
            ? existing.currentWaterOpacity +
            (targetWaterOpacity - existing.currentWaterOpacity) * dampAlpha
            : targetWaterOpacity;
        if (Math.abs(existing.currentOpacity - targetOpacity) < 0.004) {
          existing.currentOpacity = targetOpacity;
        }
        if (Math.abs(existing.currentWaterOpacity - targetWaterOpacity) < 0.004) {
          existing.currentWaterOpacity = targetWaterOpacity;
        }
        applyWorldTransformToGroup(
          existing.pivot,
          existing.content,
          entry,
          source.bounds,
          baseElevationY,
        );
        ctx.applyOpacityToNode(existing);
        continue;
      }

      const prevOpacity = existing?.currentOpacity;
      const prevWaterOpacity = existing?.currentWaterOpacity;
      if (existing) {
        ctx.disposeGroupNode(existing);
        ctx.groups.delete(entry.mapId);
      }

      // Settlement outdoor stamps must never be gated by a world-doc "Gebäude" layer toggle.
      const settlementDoc =
        source.mapScale === 'settlement' && source.look === 'outdoor'
          ? {
              ...source.doc,
              layers: {
                ...source.doc.layers,
                objects: true,
                city: true,
                terrain: true,
                roads: source.doc.layers.roads !== false,
              },
            }
          : source.doc;
      const filteredDoc = applyLocalCutoutFilter(settlementDoc, entry.cutoutRectsLocal);
      const bounds = source.bounds ?? DEFAULT_ATLAS_BOUNDS;
      const midX = (bounds.minX + bounds.maxX) / 2;
      const midY = (bounds.minY + bounds.maxY) / 2;
      const { centerX, centerY, scaleX, scaleY, rotationRad } = entry.worldTransform;
      const cosR = Math.cos(rotationRad);
      const sinR = Math.sin(rotationRad);
      const verticalScale = Math.sqrt(Math.max(1e-8, scaleX * scaleY));
      const depthLiftY = multiMapDepthLiftY(entry.depth);

      const sharedWorldTerrain: SharedWorldTerrainBinding | undefined =
        hasSharedTerrain && source.look === 'outdoor'
          ? {
            sampleElevationWorld: (wx, wz) => ctx.worldTerrain.sampleElevation(wx, wz),
            mapToWorld: (lx, lz) => {
              const dx = (lx - midX) * scaleX;
              const dz = (lz - midY) * scaleY;
              return [centerX + dx * cosR - dz * sinR, centerY + dx * sinR + dz * cosR] as const;
            },
            verticalScale,
            depthLiftY,
            waterLevel: ctx.worldTerrain.getSource()?.waterLevel ?? 0,
          }
          : undefined;

      const plan = buildAtlasThreeScenePlan(filteredDoc, {
        mapScale: source.mapScale,
        look: source.look,
        span: Math.max(24, input.viewSpan / Math.max(1e-4, entry.worldTransform.scaleX)),
        presetId: input.presetId,
        seed: entry.mapId,
        hideRoofs: effectiveHideRoofs,
        hideRoads: Boolean(input.hideRoads),
        warmWindows: true,
        sharedWorldTerrain,
        exclusionRects: entry.cutoutRectsLocal,
        activeFloorLevel: source.mapScale === 'interior' ? input.activeFloorLevel : null,
        isPlayerView: Boolean(input.isPlayerView),
      });

      const pivot = new THREE.Group();
      pivot.name = `atlas3:map-pivot:${entry.mapId}`;
      pivot.userData.mapId = entry.mapId;
      pivot.userData.depth = entry.depth;

      const content = new THREE.Group();
      content.name = `atlas3:map-content:${entry.mapId}`;
      pivot.add(content);

      const pickables: THREE.Object3D[] = [];
      const overlayMeshes: THREE.Object3D[] = [];
      const waterMeshes: THREE.Object3D[] = [];
      const geometries: THREE.BufferGeometry[] = [];
      const materials: ClonedGroupMaterial[] = [];

      const clonedMatCache = new Map<AtlasThreeSurfaceKey, THREE.Material>();
      const cloneSurfaceMat = (surfaceKey: AtlasThreeSurfaceKey): THREE.Material => {
        const cached = clonedMatCache.get(surfaceKey);
        if (cached) return cached;
        const base = ctx.getMaterial(surfaceKey, worldMaterialSeed);
        const cloned = base.clone();
        if (
          base instanceof THREE.MeshStandardMaterial &&
          cloned instanceof THREE.MeshStandardMaterial
        ) {
          ctx.cloneRegistry?.register(base, cloned);
        }
        clonedMatCache.set(surfaceKey, cloned);
        materials.push({ material: cloned, surfaceKey });
        return cloned;
      };

      const mountBuilderSet = (
        builderMap: ReadonlyMap<AtlasThreeSurfaceKey, AtlasThreeScenePlan['builders'] extends Map<AtlasThreeSurfaceKey, infer B> ? B : never>,
        minLodTier?: AtlasGeometryLodTier,
        includeInPickables = true,
      ): void => {
        for (const [surfaceKey, builder] of builderMap) {
          if (builder.triangleCount === 0) continue;
          const geo = builder.build();
          geometries.push(geo);
          const mat = cloneSurfaceMat(surfaceKey);
          const mesh = new THREE.Mesh(geo, mat);
          const flat = surfaceKey.startsWith('sheet') || surfaceKey.startsWith('floor');
          mesh.castShadow = !flat && minLodTier !== 'near';
          mesh.receiveShadow = true;
          mesh.userData.triIds = builder.triIds;
          mesh.userData.mapId = entry.mapId;
          if (minLodTier) mesh.userData.minLodTier = minLodTier;
          mesh.name = `atlas3:${entry.mapId}:${minLodTier ?? 'base'}:${surfaceKey}`;
          content.add(mesh);
          overlayMeshes.push(mesh);
          if (includeInPickables) pickables.push(mesh);
        }
      };

      mountBuilderSet(plan.builders);
      mountBuilderSet(plan.midDetailBuilders, 'mid', true);
      mountBuilderSet(plan.nearDetailBuilders, 'near', true);

      if (plan.water.triangleCount > 0) {
        const geo = plan.water.build();
        geometries.push(geo);
        const waterClone = ctx.waterMaterial.clone();
        materials.push({ material: waterClone, surfaceKey: 'water' });
        const mesh = new THREE.Mesh(geo, waterClone);
        mesh.userData.triIds = plan.water.triIds;
        mesh.userData.mapId = entry.mapId;
        mesh.name = `atlas3:${entry.mapId}:water`;
        mesh.renderOrder = 2;
        content.add(mesh);
        waterMeshes.push(mesh);
        pickables.push(mesh);
      }

      if (plan.doorInstances.matrices.length > 0) {
        const doorGeo = new THREE.BoxGeometry(1, 1, 1);
        geometries.push(doorGeo);
        const inst = new THREE.InstancedMesh(
          doorGeo,
          cloneSurfaceMat('wood-dark'),
          plan.doorInstances.matrices.length,
        );
        plan.doorInstances.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.userData.instanceIds = plan.doorInstances.ids;
        inst.userData.mapId = entry.mapId;
        inst.name = `atlas3:${entry.mapId}:doors`;
        content.add(inst);
        overlayMeshes.push(inst);
        pickables.push(inst);
      }

      // Suggestive scatter (settlement perimeter woods/bushes/flowers & interior rubble)
      // — skip coarse world-level scatter on depth 1–3 outdoor overview maps when shared terrain
      // is active so zooming in never lingers on giant coarse trees before reaching Dornhain!
      const emitScatterForGroup =
        !hasSharedTerrain || source.mapScale === 'settlement' || source.look === 'indoor';
      if (emitScatterForGroup) {
        for (const batch of plan.scatterBatches) {
          if (scatterKindHasTierGeometry(batch.kind)) {
            const tiers = (['far', 'mid', 'near'] as const).filter(
              (t) => atlasGeometryLodRank(t) >= atlasGeometryLodRank(batch.minLodTier),
            );
            tiers.forEach((tier, tierIdx) => {
              const { parts } = buildAtlasScatterGeometry(batch.kind, tier);
              parts.forEach((part, partIdx) => {
                geometries.push(part.geo);
                const inst = new THREE.InstancedMesh(
                  part.geo,
                  cloneSurfaceMat(part.surface),
                  batch.matrices.length,
                );
                batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
                inst.instanceMatrix.needsUpdate = true;
                inst.computeBoundingSphere();
                inst.castShadow =
                  batch.kind !== 'flower' &&
                  batch.kind !== 'rubble' &&
                  batch.kind !== 'scree' &&
                  batch.kind !== 'bone_pile';
                inst.receiveShadow = true;
                inst.userData.mapId = entry.mapId;
                inst.userData.minLodTier = batch.minLodTier;
                inst.userData.exactLodTier = tier;
                if (tierIdx === 0 && partIdx === 0) {
                  inst.userData.scatterCount = batch.matrices.length;
                }
                inst.name = `atlas3:${entry.mapId}:scatter:${batch.kind}:${tier}`;
                content.add(inst);
                overlayMeshes.push(inst);
              });
            });
          } else {
            const { parts } = buildAtlasScatterGeometry(batch.kind, batch.minLodTier);
            parts.forEach((part, partIdx) => {
              geometries.push(part.geo);
              const inst = new THREE.InstancedMesh(
                part.geo,
                cloneSurfaceMat(part.surface),
                batch.matrices.length,
              );
              batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
              inst.instanceMatrix.needsUpdate = true;
              inst.computeBoundingSphere();
              inst.castShadow =
                batch.kind !== 'flower' &&
                batch.kind !== 'rubble' &&
                batch.kind !== 'scree' &&
                batch.kind !== 'bone_pile';
              inst.receiveShadow = true;
              inst.userData.mapId = entry.mapId;
              inst.userData.minLodTier = batch.minLodTier;
              if (partIdx === 0) {
                inst.userData.scatterCount = batch.matrices.length;
              }
              inst.name = `atlas3:${entry.mapId}:scatter:${batch.kind}:${batch.minLodTier}`;
              content.add(inst);
              overlayMeshes.push(inst);
            });
          }
        }
      }

      if (ctx.aoMaterial && plan.aoDiscs.length > 0 && source.mapScale !== 'world') {
        const discGeo = new THREE.PlaneGeometry(2, 2);
        discGeo.rotateX(-Math.PI / 2);
        geometries.push(discGeo);
        const aoClone = ctx.aoMaterial.clone();
        materials.push({ material: aoClone, surfaceKey: 'ao' });
        const aoInst = new THREE.InstancedMesh(discGeo, aoClone, plan.aoDiscs.length);
        const mat4 = new THREE.Matrix4();
        const quat = new THREE.Quaternion();
        plan.aoDiscs.forEach((d, i) => {
          mat4.compose(new THREE.Vector3(d.x, d.y, d.z), quat, new THREE.Vector3(d.radius, 1, d.radius));
          aoInst.setMatrixAt(i, mat4);
        });
        aoInst.instanceMatrix.needsUpdate = true;
        aoInst.computeBoundingSphere();
        aoInst.renderOrder = 2;
        aoInst.name = `atlas3:${entry.mapId}:ao`;
        content.add(aoInst);
        overlayMeshes.push(aoInst);
      }

      // Per-map terrain only if no shared world terrain source exists (legacy fallback)
      let hasOwnTerrain = false;
      if (plan.terrain) {
        hasOwnTerrain = true;
        geometries.push(plan.terrain);
        const mat = cloneSurfaceMat('terrain');
        const mesh = new THREE.Mesh(plan.terrain, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.mapId = entry.mapId;
        mesh.name = `atlas3:${entry.mapId}:terrain`;
        content.add(mesh);
        overlayMeshes.push(mesh);
      }

      applyWorldTransformToGroup(pivot, content, entry, source.bounds, baseElevationY);
      const fogOverlayHandle =
        plan.fogOverlay?.fogOfWar.enabled && plan.fogOverlay.fogOfWar.defaultHidden
          ? createAtlasThreeFogOverlay({
              fogOfWar: plan.fogOverlay.fogOfWar,
              bounds: source.bounds ?? DEFAULT_ATLAS_BOUNDS,
              activeFloorLevel: plan.fogOverlay.activeFloorLevel,
              elevationY: plan.fogOverlay.floorY,
              isPlayerView: Boolean(input.isPlayerView),
            })
          : null;
      if (fogOverlayHandle) {
        content.add(fogOverlayHandle.mesh);
      }
      ctx.rootGroup.add(pivot);

      // Outdoor: damped fade-in (may carry prevOpacity). Indoor: always snap to target —
      // never inherit a near-zero prevOpacity from a prior low-detailWeight frame.
      const dampNewNode = useSmoothDamp && source.look !== 'indoor';
      const initialOpacity =
        !dampNewNode || entry.depth === 1
          ? targetOpacity
          : prevOpacity !== undefined
            ? prevOpacity
            : targetOpacity * dampAlpha;
      const initialWaterOpacity =
        !dampNewNode || entry.depth === 1
          ? targetWaterOpacity
          : prevWaterOpacity !== undefined
            ? prevWaterOpacity
            : targetWaterOpacity * dampAlpha;

      const node: AtlasThreeMapGroupNode = {
        mapId: entry.mapId,
        depth: entry.depth,
        pivot,
        content,
        pickables,
        overlayMeshes,
        waterMeshes,
        scenePlan: plan,
        fogOverlayHandle,
        buildSignature: sig,
        geometries,
        materials,
        cutoutSignature: cSig,
        hasOwnTerrain,
        lodState: entry.lodState,
        detailWeight: entry.detailWeight,
        targetOpacity,
        currentOpacity: initialOpacity,
        targetWaterOpacity,
        currentWaterOpacity: initialWaterOpacity,
        exiting: false,
      };
      ctx.applyOpacityToNode(node);
      ctx.groups.set(entry.mapId, node);
    }
  }
