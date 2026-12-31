/**
 * atlas-three-environment-rig — Sky dome, infinite ocean/meadow planes, tactical grid,
 * selection gizmo, placement ghost, and atmospheric sprite textures/materials.
 */
import * as THREE from 'three';
import {
  GRID_FRAGMENT,
  GRID_VERTEX,
  MEADOW_FRAGMENT,
  MEADOW_VERTEX,
  SKY_FRAGMENT,
  SKY_VERTEX,
  WATER_FRAGMENT,
  WATER_VERTEX,
  createRadialSoftTexture,
} from './atlas-three-runtime-shaders';

import { AtlasThreeTerrainBrushOverlay } from './atlas-three-terrain-brush';
import { AtlasThreeRoadSplinePreview, disposeCommittedSplineRoadExtrasGroup } from './atlas-three-road-spline-preview';
import { AtlasThreeZonePropPreview, disposeCommittedStreetPropsGroup } from './atlas-three-zone-prop-preview';

export type AtlasThreeEnvironmentRig = {
  readonly skyDome: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly infiniteOcean: THREE.Mesh;
  readonly waterMat: THREE.ShaderMaterial;
  readonly infiniteMeadow: THREE.Mesh;
  readonly meadowMat: THREE.ShaderMaterial;
  readonly gridMesh: THREE.Mesh;
  readonly gridMat: THREE.ShaderMaterial;
  readonly gizmoGroup: THREE.Group;
  readonly selectionRing: THREE.Mesh;
  readonly gizmoAxisX: THREE.Mesh;
  readonly gizmoAxisZ: THREE.Mesh;
  readonly placementGhostGroup: THREE.Group;
  readonly placementGhostRing: THREE.Mesh;
  readonly placementGhostFootprint: THREE.Mesh;
  readonly placementGhostArrow: THREE.Mesh;
  readonly terrainBrush: AtlasThreeTerrainBrushOverlay;
  readonly roadSplinePreview: AtlasThreeRoadSplinePreview;
  readonly committedSplineRoadsHost: THREE.Group;
  readonly zonePropPreview: AtlasThreeZonePropPreview;
  readonly committedStreetPropsHost: THREE.Group;
  readonly haloTex: THREE.CanvasTexture;
  readonly haloMat: THREE.SpriteMaterial;
  readonly aoTex: THREE.CanvasTexture;
  readonly aoMat: THREE.MeshBasicMaterial;
  readonly mistTex: THREE.CanvasTexture;
  readonly mistMat: THREE.SpriteMaterial;
};

export function createAtlasThreeEnvironmentRig(): AtlasThreeEnvironmentRig {
  // 1) Atmospheric Sky Dome (follows camera — seamless horizon!)
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#3e748c') },
      uHorizon: { value: new THREE.Color('#9ec2c6') },
      uSunGlow: { value: new THREE.Color('#fff1d1') },
      uSunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
      uPostFxActive: { value: 0.0 },
    },
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(22000, 32, 16), skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;

  // 2) Infinite Ocean Plane (36,000×36,000, locked to camera X/Z every frame — ZERO square borders!)
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTile: { value: 28 },
      uDeep: { value: new THREE.Color('#0d3b54') },
      uShallow: { value: new THREE.Color('#1f8a96') },
      uSky: { value: new THREE.Color('#a8cfd4') },
      uHorizonColor: { value: new THREE.Color('#9ec2c6') },
      uZenithColor: { value: new THREE.Color('#3e748c') },
      uWaterQuality: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
      uFogColor: { value: new THREE.Color('#9ec2c6') },
      uFocus: { value: new THREE.Vector2(775, 775) },
      uSpan: { value: 660 },
      uOpacity: { value: 1.0 },
      uTopDown: { value: 0.0 },
      uPolitical: { value: 0.0 },
      uPostFxActive: { value: 0.0 },
      uWorldHeightTex: { value: null },
      uHasWorldHeight: { value: 0.0 },
      uHeightMin: { value: -16.0 },
      uHeightMax: { value: 72.0 },
      uWaterLevel: { value: 0.0 },
      uWorldMin: { value: new THREE.Vector2(-1450, -1450) },
      uWorldExtent: { value: new THREE.Vector2(4450, 4450) },
      uCloudShadowMap: { value: null },
      uHasCloudShadowMap: { value: 0.0 },
      uCloudShadowOffset: { value: new THREE.Vector2(0, 0) },
      uCloudShadowScale: { value: 0.0014 },
      uCloudShadowIntensity: { value: 0.0 },
      uCloudShadowZoomFade: { value: 0.0 },
      uCloudShadowSoftness: { value: 1.05 },
      uCloudShadowTint: { value: new THREE.Color('#b8cae0') },
      uCityWaterHeightTex: { value: null },
      uCityWaterActive: { value: 0.0 },
      uCityWaterBounds: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
  });
  const oceanGeo = new THREE.PlaneGeometry(36000, 36000, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const infiniteOcean = new THREE.Mesh(oceanGeo, waterMat);
  infiniteOcean.frustumCulled = false;
  infiniteOcean.renderOrder = 1;

  // 3) Infinite Meadow / Cavern Horizon Plane (for settlement / interior scales — zero edges!)
  const meadowMat = new THREE.ShaderMaterial({
    vertexShader: MEADOW_VERTEX,
    fragmentShader: MEADOW_FRAGMENT,
    side: THREE.DoubleSide,
    uniforms: {
      uLight: { value: new THREE.Color('#8bb562') },
      uDark: { value: new THREE.Color('#5d874a') },
      uFogColor: { value: new THREE.Color('#9ec2c6') },
      uFocus: { value: new THREE.Vector2(775, 775) },
      uSpan: { value: 220 },
      uIndoor: { value: 0 },
      uTopDown: { value: 0.0 },
      uPostFxActive: { value: 0.0 },
    },
  });
  const meadowGeo = new THREE.PlaneGeometry(36000, 36000, 1, 1);
  meadowGeo.rotateX(-Math.PI / 2);
  const infiniteMeadow = new THREE.Mesh(meadowGeo, meadowMat);
  infiniteMeadow.frustumCulled = false;
  infiniteMeadow.receiveShadow = true;

  // 4) Interactive 3D Tactical Battle Grid (toggled via bottom taskbar ▦ button!)
  const gridMat = new THREE.ShaderMaterial({
    vertexShader: GRID_VERTEX,
    fragmentShader: GRID_FRAGMENT,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uStep: { value: 40 },
      uColor: { value: new THREE.Color('#06b6d4') },
      uFocus: { value: new THREE.Vector2(500, 500) },
      uSpan: { value: 220 },
      uPostFxActive: { value: 0.0 },
    },
  });
  const gridGeo = new THREE.PlaneGeometry(8000, 8000, 1, 1);
  gridGeo.rotateX(-Math.PI / 2);
  const gridMesh = new THREE.Mesh(gridGeo, gridMat);
  gridMesh.frustumCulled = false;
  gridMesh.renderOrder = 4;
  gridMesh.visible = false;

  // 5) 3D Selection Ring + Transform Gizmo handles (SagaTree Cyan + Gold)
  const gizmoGroup = new THREE.Group();
  const ringGeo = new THREE.RingGeometry(0.85, 1.0, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const selectionRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: true,
      opacity: 0.94,
    }),
  );
  const axisGeoX = new THREE.BoxGeometry(1.0, 0.14, 0.14);
  axisGeoX.translate(0.5, 0, 0);
  const gizmoAxisX = new THREE.Mesh(
    axisGeoX,
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  gizmoAxisX.renderOrder = 100;
  const axisGeoZ = new THREE.BoxGeometry(0.14, 0.14, 1.0);
  axisGeoZ.translate(0, 0, 0.5);
  const gizmoAxisZ = new THREE.Mesh(
    axisGeoZ,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  gizmoAxisZ.renderOrder = 100;
  gizmoGroup.add(selectionRing, gizmoAxisX, gizmoAxisZ);
  gizmoGroup.visible = false;

  // 5b) Translucent 3D Prefab Placement Ghost Preview (#1313)
  const placementGhostGroup = new THREE.Group();
  const ghostRingGeo = new THREE.RingGeometry(0.84, 1.0, 36);
  ghostRingGeo.rotateX(-Math.PI / 2);
  const placementGhostRing = new THREE.Mesh(
    ghostRingGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const ghostFootGeo = new THREE.BoxGeometry(1, 0.25, 1);
  ghostFootGeo.translate(0, 0.14, 0);
  const placementGhostFootprint = new THREE.Mesh(
    ghostFootGeo,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      depthWrite: false,
      transparent: true,
      opacity: 0.24,
    }),
  );
  const ghostArrowGeo = new THREE.ConeGeometry(0.24, 0.52, 4);
  ghostArrowGeo.rotateX(Math.PI / 2);
  const placementGhostArrow = new THREE.Mesh(
    ghostArrowGeo,
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthWrite: false,
      transparent: true,
      opacity: 0.85,
    }),
  );
  placementGhostGroup.add(placementGhostRing, placementGhostFootprint, placementGhostArrow);
  placementGhostGroup.visible = false;

  // 6) Atmospheric sprite & contact-shadow textures
  const haloTex = createRadialSoftTexture(
    'rgba(255,240,198,1)',
    'rgba(255,178,94,0.52)',
    'rgba(255,140,60,0)',
  );
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffb86c,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const aoTex = createRadialSoftTexture(
    'rgba(10,18,14,0.52)',
    'rgba(10,18,14,0.22)',
    'rgba(10,18,14,0)',
  );
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mistTex = createRadialSoftTexture(
    'rgba(232,242,244,0.38)',
    'rgba(220,235,238,0.16)',
    'rgba(210,228,232,0)',
  );
  const mistMat = new THREE.SpriteMaterial({
    map: mistTex,
    transparent: true,
    depthWrite: false,
    fog: true,
  });

  const committedSplineRoadsHost = new THREE.Group();
  committedSplineRoadsHost.name = 'atlas3:committed-spline-roads-host';
  const committedStreetPropsHost = new THREE.Group();
  committedStreetPropsHost.name = 'atlas3:committed-street-props-host';

  return {
    skyDome,
    skyMat,
    infiniteOcean,
    waterMat,
    infiniteMeadow,
    meadowMat,
    gridMesh,
    gridMat,
    gizmoGroup,
    selectionRing,
    gizmoAxisX,
    gizmoAxisZ,
    placementGhostGroup,
    placementGhostRing,
    placementGhostFootprint,
    placementGhostArrow,
    terrainBrush: new AtlasThreeTerrainBrushOverlay(),
    roadSplinePreview: new AtlasThreeRoadSplinePreview(),
    committedSplineRoadsHost,
    zonePropPreview: new AtlasThreeZonePropPreview(),
    committedStreetPropsHost,
    haloTex,
    haloMat,
    aoTex,
    aoMat,
    mistTex,
    mistMat,
  };
}

export function disposeAtlasThreeEnvironmentRig(rig: AtlasThreeEnvironmentRig): void {
  rig.skyDome.geometry.dispose();
  rig.skyMat.dispose();
  rig.infiniteOcean.geometry.dispose();
  rig.waterMat.dispose();
  rig.infiniteMeadow.geometry.dispose();
  rig.meadowMat.dispose();
  rig.gridMesh.geometry.dispose();
  rig.gridMat.dispose();
  rig.haloTex.dispose();
  rig.haloMat.dispose();
  rig.aoTex.dispose();
  rig.aoMat.dispose();
  rig.mistTex.dispose();
  rig.mistMat.dispose();
  rig.selectionRing.geometry.dispose();
  (rig.selectionRing.material as THREE.Material).dispose();
  rig.gizmoAxisX.geometry.dispose();
  (rig.gizmoAxisX.material as THREE.Material).dispose();
  rig.gizmoAxisZ.geometry.dispose();
  (rig.gizmoAxisZ.material as THREE.Material).dispose();
  rig.placementGhostRing.geometry.dispose();
  (rig.placementGhostRing.material as THREE.Material).dispose();
  rig.placementGhostFootprint.geometry.dispose();
  (rig.placementGhostFootprint.material as THREE.Material).dispose();
  rig.placementGhostArrow.geometry.dispose();
  (rig.placementGhostArrow.material as THREE.Material).dispose();
  rig.terrainBrush.dispose();
  rig.roadSplinePreview.dispose();
  rig.zonePropPreview.dispose();
  for (const child of [...rig.committedSplineRoadsHost.children]) {
    rig.committedSplineRoadsHost.remove(child);
    if (child instanceof THREE.Group) disposeCommittedSplineRoadExtrasGroup(child);
  }
  rig.committedSplineRoadsHost.userData.sig = '';
  for (const child of [...rig.committedStreetPropsHost.children]) {
    rig.committedStreetPropsHost.remove(child);
    if (child instanceof THREE.Group) disposeCommittedStreetPropsGroup(child);
  }
  rig.committedStreetPropsHost.userData.sig = '';
}
