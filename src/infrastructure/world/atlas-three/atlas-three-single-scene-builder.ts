/**
 * atlas-three-single-scene-builder — Mounts a compiled AtlasThreeScenePlan onto the
 * single-document Three.js root group (builders, water, terrain, doors, scatter, AO,
 * chimney smoke, peak mist, torches, and fog overlay).
 */
import * as THREE from 'three';
import {
  atlasGeometryLodRank,
  type AtlasGeometryLodTier,
  type AtlasGraphicsPresetId,
} from '../../../domains/world/atlas';
import {
  buildAtlasScatterGeometry,
  scatterKindHasTierGeometry,
  type AtlasThreeLook,
  type AtlasThreeScenePlan,
  type AtlasThreeSurfaceKey,
} from './atlas-three-scene';
import {
  createAtlasThreeFogOverlay,
  type AtlasThreeFogOverlayHandle,
} from './atlas-three-play-objects';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export type AtlasThreeSmokePuff = {
  readonly sprite: THREE.Sprite;
  readonly base: THREE.Vector3;
  readonly phase: number;
};

export type AtlasThreeTorchLight = {
  readonly light: THREE.PointLight;
  readonly baseIntensity: number;
  readonly phase: number;
};

export type AtlasThreeScatterTierMesh = {
  readonly mesh: THREE.InstancedMesh;
  readonly minLodTier: AtlasGeometryLodTier;
  readonly exactLodTier?: AtlasGeometryLodTier;
};

export type MountSingleDocSceneParams = {
  readonly plan: AtlasThreeScenePlan;
  readonly root: THREE.Group;
  readonly midDetailGroup: THREE.Group;
  readonly nearDetailGroup: THREE.Group;
  readonly pickables: THREE.Object3D[];
  readonly scatterTierMeshes: AtlasThreeScatterTierMesh[];
  readonly smokePuffs: AtlasThreeSmokePuff[];
  readonly torchLights: AtlasThreeTorchLight[];
  readonly getMaterial: (key: AtlasThreeSurfaceKey) => THREE.Material;
  readonly waterMat: THREE.ShaderMaterial;
  readonly aoMat: THREE.MeshBasicMaterial;
  readonly mistMat: THREE.SpriteMaterial;
  readonly haloMat: THREE.SpriteMaterial;
  readonly presetId: AtlasGraphicsPresetId;
  readonly deepIndoorFocus: boolean;
  readonly look: AtlasThreeLook;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly isPlayerView: boolean;
};

export function mountAtlasThreeSingleDocScene(params: MountSingleDocSceneParams): {
  readonly scatterInstanceCount: number;
  readonly fogOverlayHandle: AtlasThreeFogOverlayHandle | null;
} {
  const {
    plan,
    root,
    midDetailGroup,
    nearDetailGroup,
    pickables,
    scatterTierMeshes,
    smokePuffs,
    torchLights,
    getMaterial,
    waterMat,
    aoMat,
    mistMat,
    haloMat,
    presetId,
    deepIndoorFocus,
    look,
    lightingMode,
    isPlayerView,
  } = params;

  const mountBuilderMap = (
    builderMap: ReadonlyMap<
      AtlasThreeSurfaceKey,
      AtlasThreeScenePlan['builders'] extends Map<AtlasThreeSurfaceKey, infer B> ? B : never
    >,
    targetGroup: THREE.Group,
    includePickable: boolean,
    castDetailShadow = true,
  ): void => {
    for (const [surfaceKey, builder] of builderMap) {
      if (builder.triangleCount === 0) continue;
      const mesh = new THREE.Mesh(builder.build(), getMaterial(surfaceKey));
      const flat = surfaceKey.startsWith('sheet') || surfaceKey.startsWith('floor');
      mesh.castShadow = !flat && castDetailShadow;
      mesh.receiveShadow = true;
      mesh.userData.triIds = builder.triIds;
      mesh.name = `atlas3:${surfaceKey}`;
      targetGroup.add(mesh);
      if (includePickable) pickables.push(mesh);
    }
  };

  mountBuilderMap(plan.builders, root, true, true);
  root.add(midDetailGroup, nearDetailGroup);
  mountBuilderMap(plan.midDetailBuilders, midDetailGroup, true, true);
  mountBuilderMap(plan.nearDetailBuilders, nearDetailGroup, true, false);

  if (plan.water.triangleCount > 0) {
    const mesh = new THREE.Mesh(plan.water.build(), waterMat);
    mesh.userData.triIds = plan.water.triIds;
    mesh.name = 'atlas3:water';
    mesh.renderOrder = 2;
    root.add(mesh);
    pickables.push(mesh);
  }

  if (plan.terrain) {
    const mesh = new THREE.Mesh(plan.terrain, getMaterial('terrain'));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'atlas3:terrain';
    root.add(mesh);
  }

  if (plan.doorInstances.matrices.length > 0) {
    const inst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      getMaterial('wood-dark'),
      plan.doorInstances.matrices.length,
    );
    plan.doorInstances.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.userData.instanceIds = plan.doorInstances.ids;
    inst.name = 'atlas3:doors';
    root.add(inst);
    pickables.push(inst);
  }

  // Instanced suggestive scenery scatter (1 draw call per mesh part + progressive LOD tier!)
  let scatterInstanceCount = 0;
  for (const batch of plan.scatterBatches) {
    scatterInstanceCount += batch.matrices.length;
    if (scatterKindHasTierGeometry(batch.kind)) {
      const tiers = (['far', 'mid', 'near'] as const).filter(
        (t) => atlasGeometryLodRank(t) >= atlasGeometryLodRank(batch.minLodTier),
      );
      for (const tier of tiers) {
        const { parts } = buildAtlasScatterGeometry(batch.kind, tier);
        for (const part of parts) {
          const inst = new THREE.InstancedMesh(
            part.geo,
            getMaterial(part.surface),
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
          inst.name = `atlas3:scatter:${batch.kind}:${tier}`;
          root.add(inst);
          scatterTierMeshes.push({
            mesh: inst,
            minLodTier: batch.minLodTier,
            exactLodTier: tier,
          });
        }
      }
    } else {
      const { parts } = buildAtlasScatterGeometry(batch.kind, batch.minLodTier);
      for (const part of parts) {
        const inst = new THREE.InstancedMesh(
          part.geo,
          getMaterial(part.surface),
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
        inst.name = `atlas3:scatter:${batch.kind}:${batch.minLodTier}`;
        root.add(inst);
        scatterTierMeshes.push({ mesh: inst, minLodTier: batch.minLodTier });
      }
    }
  }

  // Soft Ground Contact Shadow AO Discs (single InstancedMesh draw call!)
  if (plan.aoDiscs.length > 0) {
    const discGeo = new THREE.PlaneGeometry(2, 2);
    discGeo.rotateX(-Math.PI / 2);
    const aoInst = new THREE.InstancedMesh(discGeo, aoMat, plan.aoDiscs.length);
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    plan.aoDiscs.forEach((d, i) => {
      mat4.compose(new THREE.Vector3(d.x, d.y, d.z), quat, new THREE.Vector3(d.radius, 1, d.radius));
      aoInst.setMatrixAt(i, mat4);
    });
    aoInst.instanceMatrix.needsUpdate = true;
    aoInst.computeBoundingSphere();
    aoInst.renderOrder = 2;
    aoInst.name = 'atlas3:ao';
    root.add(aoInst);
  }

  // Animated Chimney Smoke Puffs (V7/V8 Dornhain cozy life!)
  for (const base of plan.smokePoints.slice(0, 12)) {
    for (let k = 0; k < 3; k += 1) {
      const sprite = new THREE.Sprite(mistMat);
      sprite.position.copy(base);
      sprite.scale.setScalar(10);
      sprite.renderOrder = 4;
      root.add(sprite);
      smokePuffs.push({ sprite, base: base.clone(), phase: k / 3 });
    }
  }

  // Subtle Alpine Peak Mist Sprites
  for (const m of plan.mistPoints.slice(0, 14)) {
    const sprite = new THREE.Sprite(mistMat);
    sprite.position.copy(m.position);
    sprite.scale.set(m.scale * 1.4, m.scale * 0.65, 1);
    sprite.renderOrder = 3;
    root.add(sprite);
  }

  // Warm Torches, Hearth Fires, Tavern Candles & Street Lanterns
  const torchColor = new THREE.Color(0xffb154);
  const torchCap = presetId === 'high' ? 12 : presetId === 'balanced' ? 6 : 3;
  const initialTorchScale =
    deepIndoorFocus || look === 'indoor' || lightingMode === 'night'
      ? 1.18
      : lightingMode === 'evening'
        ? 0.84
        : 0.36;
  for (let ti = 0; ti < Math.min(torchCap, plan.torches.length); ti += 1) {
    const t = plan.torches[ti]!;
    const baseIntensity = 1.9 * (t.radius / 4) ** 2;
    const light = new THREE.PointLight(
      torchColor,
      baseIntensity * initialTorchScale,
      t.radius,
      2,
    );
    light.position.copy(t.position);
    root.add(light);
    torchLights.push({ light, baseIntensity, phase: ti * 1.37 });
    const sprite = new THREE.Sprite(haloMat);
    sprite.position.copy(t.position);
    sprite.scale.setScalar(t.radius * 0.24);
    sprite.renderOrder = 3;
    root.add(sprite);
  }

  let fogOverlayHandle: AtlasThreeFogOverlayHandle | null = null;
  if (plan.fogOverlay?.fogOfWar.enabled && plan.fogOverlay.fogOfWar.defaultHidden) {
    fogOverlayHandle = createAtlasThreeFogOverlay({
      fogOfWar: plan.fogOverlay.fogOfWar,
      activeFloorLevel: plan.fogOverlay.activeFloorLevel,
      elevationY: plan.fogOverlay.floorY,
      isPlayerView,
    });
    if (fogOverlayHandle) {
      root.add(fogOverlayHandle.mesh);
    }
  }

  return { scatterInstanceCount, fogOverlayHandle };
}
