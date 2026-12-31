/**
 * atlas-three-city-blueprint-meshes — Geometry & surface builders for unified CityBlueprintV1
 * 3D rendering: PBR cobblestone streets/plazas, extruded 3D stone/basalt/kremlin city walls,
 * canals, parks & Meshy GLB delegation (zero untextured cubes, zero flat ocean patches).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts
 */

import * as THREE from 'three';
import type { AtlasGraphicsPresetId, TerraConaBuildingOverride } from '../../../domains/world/atlas';
import {
  TERRA_CONA_REALMS,
  TERRA_CONA_RELIEF_WATER_LEVEL,
  getTerraConaAssetPhysicalMeta,
  listTerraConaBlueprintPlaces,
  makeCityBlueprintBuildingId,
  resolveBlueprintInfraAssets,
  resolveBlueprintLandmarkAssetId,
  type TerraConaBlueprintPlace,
  type TerraConaRealm,
} from '../../../domains/world/terra-cona';
import type {
  CityBlueprintPoint2D,
  CityBlueprintV1,
} from '../../../domains/world/city-blueprint';
import type { AtlasThreeCityBlueprintMaterialKit } from './atlas-three-city-blueprint-materials';
import {
  buildGateToOverlandConnectors,
  buildMergedTerrainConformingRibbons,
  buildTerrainConformingPlazaGeometry,
  convertBlueprintPolylineRibbons,
} from './atlas-three-city-ground-streets';
import {
  mountCityBlueprintMeshyDetail,
  planCityBlueprintMeshyAssets,
  type CityBlueprintGlbProvider,
  type CityBlueprintMeshyPlan,
} from './atlas-three-city-blueprint-meshy';
import { getActiveCityWorldCarver } from './atlas-three-city-world-carver-state';
import type { ResolvedRenderItem } from './atlas-three-terra-cona-types';

const UV_TILE_RATE = 0.28;

export function blueprintToWorld(
  bx: number,
  by: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
): { readonly wx: number; readonly wz: number } {
  const w = Math.max(1, bp.bounds.width);
  const h = Math.max(1, bp.bounds.height);
  return {
    wx: anchorX + (bx / w - 0.5) * worldDiameter,
    wz: anchorZ + (by / h - 0.5) * worldDiameter,
  };
}

function realmForPlace(place: TerraConaBlueprintPlace): TerraConaRealm {
  return TERRA_CONA_REALMS.find((r) => r.id === place.realmId) ?? TERRA_CONA_REALMS[0]!;
}

function buildRibbonGeometry(
  points: readonly CityBlueprintPoint2D[],
  widthWu: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
  sampleY: (wx: number, wz: number) => number,
  yOffset: number,
  clipWaterY?: number,
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = Math.max(0.08, widthWu * 0.5);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const dryFlags: boolean[] = [];
  let accumLen = 0;
  let prevWx = 0;
  let prevWz = 0;
  const n = points.length;

  for (let i = 0; i < n; i += 1) {
    const pCurr = blueprintToWorld(points[i]![0], points[i]![1], bp, anchorX, anchorZ, worldDiameter);
    if (i > 0) accumLen += Math.hypot(pCurr.wx - prevWx, pCurr.wz - prevWz);
    prevWx = pCurr.wx;
    prevWz = pCurr.wz;
    const prevPt = points[Math.max(0, i - 1)]!;
    const nextPt = points[Math.min(n - 1, i + 1)]!;
    const pPrev = blueprintToWorld(prevPt[0], prevPt[1], bp, anchorX, anchorZ, worldDiameter);
    const pNext = blueprintToWorld(nextPt[0], nextPt[1], bp, anchorX, anchorZ, worldDiameter);
    let tx = pNext.wx - pPrev.wx;
    let tz = pNext.wz - pPrev.wz;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz;
    const nz = tx;
    const rawY = sampleY(pCurr.wx, pCurr.wz);
    const isDry = clipWaterY === undefined || (Number.isFinite(rawY) && rawY > clipWaterY);
    dryFlags.push(isDry);
    const cy = (Number.isFinite(rawY) ? rawY : 0) + yOffset;
    positions.push(pCurr.wx + nx * halfW - anchorX, cy, pCurr.wz + nz * halfW - anchorZ);
    positions.push(pCurr.wx - nx * halfW - anchorX, cy, pCurr.wz - nz * halfW - anchorZ);
    const u = accumLen * UV_TILE_RATE;
    uvs.push(u, 0, u, halfW * 2 * UV_TILE_RATE);
    if (i > 0 && dryFlags[i - 1] && dryFlags[i]) {
      const base = (i - 1) * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  if (indices.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildExtrudedWallMasonryGeometry(
  points: readonly CityBlueprintPoint2D[],
  widthWu: number,
  heightWu: number,
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
  sampleY: (wx: number, wz: number) => number,
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = Math.max(0.14, widthWu * 0.5);
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  let accum = 0;

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = blueprintToWorld(points[i]![0], points[i]![1], bp, anchorX, anchorZ, worldDiameter);
    const b = blueprintToWorld(points[i + 1]![0], points[i + 1]![1], bp, anchorX, anchorZ, worldDiameter);
    const segLen = Math.hypot(b.wx - a.wx, b.wz - a.wz);
    if (segLen < 0.05) continue;
    const nx = -(b.wz - a.wz) / segLen;
    const nz = (b.wx - a.wx) / segLen;
    const rawYa = sampleY(a.wx, a.wz);
    const rawYb = sampleY(b.wx, b.wz);
    const rawYm = sampleY((a.wx + b.wx) * 0.5, (a.wz + b.wz) * 0.5);
    const minWallY = TERRA_CONA_RELIEF_WATER_LEVEL + 0.06;
    if (!(Number.isFinite(rawYa) && rawYa > minWallY && Number.isFinite(rawYb) && rawYb > minWallY && Number.isFinite(rawYm) && rawYm > minWallY)) continue;
    const ya0 = rawYa - 0.15;
    const yb0 = rawYb - 0.15;
    const ya1 = ya0 + heightWu;
    const yb1 = yb0 + heightWu;
    const u0 = accum * 0.35;
    const u1 = (accum + segLen) * 0.35;
    const v1 = heightWu * 0.45;
    accum += segLen;

    for (const side of [1, -1]) {
      const base = pos.length / 3;
      const ox = nx * halfW * side;
      const oz = nz * halfW * side;
      pos.push(
        a.wx + ox - anchorX, ya0, a.wz + oz - anchorZ,
        b.wx + ox - anchorX, yb0, b.wz + oz - anchorZ,
        b.wx + ox - anchorX, yb1, b.wz + oz - anchorZ,
        a.wx + ox - anchorX, ya1, a.wz + oz - anchorZ,
      );
      uvs.push(u0, 0, u1, 0, u1, v1, u0, v1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  if (pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildPolygonGeometry(
  points: readonly CityBlueprintPoint2D[],
  bp: CityBlueprintV1,
  anchorX: number,
  anchorZ: number,
  worldDiameter: number,
  sampleY: (wx: number, wz: number) => number,
  yOffset: number,
): THREE.BufferGeometry | null {
  if (points.length < 3) return null;
  const shape = new THREE.Shape();
  let sumX = 0;
  let sumZ = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = blueprintToWorld(points[i]![0], points[i]![1], bp, anchorX, anchorZ, worldDiameter);
    const lx = p.wx - anchorX;
    const lz = p.wz - anchorZ;
    sumX += p.wx;
    sumZ += p.wz;
    if (i === 0) shape.moveTo(lx, -lz);
    else shape.lineTo(lx, -lz);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI * 0.5);
  const pos = geo.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const avgY = sampleY(sumX / points.length, sumZ / points.length);
  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const y = sampleY(anchorX + lx, anchorZ + lz);
    pos.setY(i, (Number.isFinite(y) ? y : avgY) + yOffset);
    uv[i * 2] = lx * UV_TILE_RATE;
    uv[i * 2 + 1] = lz * UV_TILE_RATE;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Headless fallback world node group (non-cube 6-sided proxies ONLY when no GLB provider is attached).
 * In the browser, `AtlasThreeCityBlueprintLayer` replaces this with real miniature Meshy GLB clusters.
 */
export function buildWorldBlueprintNodesGroup(
  materials: AtlasThreeCityBlueprintMaterialKit,
  sampleY: (wx: number, wz: number) => number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'atlas3:city-bp-world-nodes';
  const settlements = listTerraConaBlueprintPlaces().filter((p) => p.tier !== 'capital');
  if (settlements.length === 0) return group;

  const mesh = new THREE.InstancedMesh(materials.headlessProxyGeo, materials.headlessProxyMat, settlements.length);
  mesh.name = 'atlas3:city-bp-nodes-headless';
  mesh.userData.isBlueprintSharedGeo = true;
  const dummy = new THREE.Object3D();
  const pickMeta: ResolvedRenderItem[] = [];
  settlements.forEach((place, idx) => {
    const realm = realmForPlace(place);
    const centerId = makeCityBlueprintBuildingId(place.slug, 'center');
    const assetId = resolveBlueprintLandmarkAssetId(realm, { id: centerId, role: 'landmark', name: place.name, glb: undefined }, idx);
    const meta = getTerraConaAssetPhysicalMeta(assetId);
    const s = place.tier === 'medium' ? 2.1 : 1.4;
    dummy.position.set(place.x, sampleY(place.x, place.z) + s * 0.5, place.z);
    dummy.rotation.set(0, (place.realmId * 0.7) % Math.PI, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    pickMeta.push({
      id: makeCityBlueprintBuildingId(place.slug, 'center'),
      assetId,
      landmark: place.tier === 'medium',
      kind: 'secondary_town',
      siteName: place.name,
      customName: `${place.name} (${place.tier === 'medium' ? 'Mittelstadt' : 'Dorf'})`,
      worldX: place.x,
      worldZ: place.z,
      localX: place.x,
      localZ: place.z,
      rotationRad: 0,
      scale: 1,
      footprintRadius: place.worldRadiusWu * 0.4,
      isCustom: false,
      hasOverride: false,
      capital: place.capitalName,
      realm: place.realmName,
      widthM: meta.widthM,
      depthM: meta.depthM,
      heightM: meta.heightM,
      archetype: meta.archetype,
      roofStyle: meta.roofStyle,
      defaultBasement: meta.defaultBasement,
    });
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData.terraConaInstances = pickMeta;
  group.add(mesh);
  group.updateMatrixWorld(true);
  return group;
}

export type BuiltCityBlueprintDetail = {
  readonly group: THREE.Group;
  readonly lotCount: number;
  readonly landmarkCount: number;
  readonly mountedInstances: number;
  readonly roadCount: number;
  readonly treeCount: number;
  readonly allItems: ResolvedRenderItem[];
  readonly pickableMeshes: THREE.InstancedMesh[];
};

export function buildCityBlueprintDetailGroup(args: {
  readonly bp: CityBlueprintV1;
  readonly place: TerraConaBlueprintPlace;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly worldDiameter: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly isPlayerView: boolean;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly presetId?: AtlasGraphicsPresetId;
  readonly glbProvider?: CityBlueprintGlbProvider;
  readonly prebuiltPlan?: CityBlueprintMeshyPlan;
}): BuiltCityBlueprintDetail {
  const { bp, place, anchorX, anchorZ, worldDiameter, sampleY, materials, isPlayerView, overrides, glbProvider } = args;
  const group = new THREE.Group();
  group.name = `atlas3:city-bp-detail:${place.slug}`;
  group.position.set(anchorX, 0, anchorZ);

  const realm = realmForPlace(place);
  const infra = resolveBlueprintInfraAssets(realm);
  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const dummy = new THREE.Object3D();

  // 1) Soft biome-tinted park ground washes (zero neon flat wedges on sand/grass!)
  const parkMat = materials.getParkMaterial(realm.stylePack);
  for (const park of bp.parks) {
    const geo = buildPolygonGeometry(park.points, bp, anchorX, anchorZ, worldDiameter, sampleY, 0.03);
    if (geo) {
      const m = new THREE.Mesh(geo, parkMat);
      m.name = `atlas3:city-bp-park:${place.slug}:${park.id}`;
      m.receiveShadow = true;
      group.add(m);
    }
  }

  // 2) Canals use the ONE animated Solavis water shader through the carved riverbed whenever
  // a local CityWorldCarver is active (headless/non-carved fallback keeps the ribbon).
  const hasCarvedWater = getActiveCityWorldCarver()?.slug === place.slug;
  if (!hasCarvedWater && bp.water.canals.length > 0) {
    const canalGeo = buildMergedTerrainConformingRibbons({
      ribbons: convertBlueprintPolylineRibbons(bp.water.canals, bp, anchorX, anchorZ, worldDiameter, 0.68, 0.35),
      anchorX,
      anchorZ,
      sampleY,
      centerYOffset: 0.045,
      curbYOffset: 0.03,
      skirtDrop: 0.16,
    });
    if (canalGeo) {
      const m = new THREE.Mesh(canalGeo, materials.getCanalWaterMaterial(realm.stylePack));
      m.name = `atlas3:city-bp-canal:${place.slug}:merged`;
      group.add(m);
    }
  }

  // 3) Tessellated terrain-conforming plazas, merged streets & overland gate connectors
  const plazaMat = materials.getPlazaMaterial(realm.stylePack, place.capitalName);
  const streetMat = materials.getStreetMaterial(realm.stylePack, place.capitalName);
  for (const plaza of bp.plazas) {
    const geo = buildTerrainConformingPlazaGeometry({ plaza, bp, anchorX, anchorZ, worldDiameter, sampleY });
    const m = new THREE.Mesh(geo, plazaMat);
    m.receiveShadow = true;
    m.name = `atlas3:city-bp-plaza:${place.slug}:${plaza.id}`;
    group.add(m);
  }
  if (bp.streets.length > 0) {
    const streetGeo = buildMergedTerrainConformingRibbons({
      ribbons: convertBlueprintPolylineRibbons(bp.streets, bp, anchorX, anchorZ, worldDiameter, 1.0, 0.24),
      anchorX,
      anchorZ,
      sampleY,
      centerYOffset: 0.082,
      curbYOffset: 0.068,
      skirtDrop: 0.2,
      clipWaterY: TERRA_CONA_RELIEF_WATER_LEVEL + 0.05,
    });
    if (streetGeo) {
      const m = new THREE.Mesh(streetGeo, streetMat);
      m.receiveShadow = true;
      m.name = `atlas3:city-bp-street:${place.slug}:merged`;
      group.add(m);
    }
  }
  const connectorGeo = buildGateToOverlandConnectors({ bp, anchorX, anchorZ, worldDiameter, sampleY });
  if (connectorGeo) {
    const m = new THREE.Mesh(connectorGeo, streetMat);
    m.receiveShadow = true;
    m.name = `atlas3:city-bp-street:${place.slug}:connectors`;
    group.add(m);
  }

  // 4) Extruded 3D PBR City Walls (+Y battlement cap + masonry flanks + round stone bastion towers)
  const wallMat = materials.getWallMaterial(infra.wallStyle);
  const wallHeight = Math.max(0.85, Math.min(1.75, worldDiameter * 0.021));
  const wallWidth = Math.max(0.32, 5.8 * unitPerCu);
  const towerPts: CityBlueprintPoint2D[] = [];
  for (const wall of bp.walls) {
    const topGeo = buildRibbonGeometry(wall.points, wallWidth, bp, anchorX, anchorZ, worldDiameter, sampleY, wallHeight - 0.15, TERRA_CONA_RELIEF_WATER_LEVEL + 0.06);
    if (topGeo) {
      const m = new THREE.Mesh(topGeo, wallMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `atlas3:city-bp-wall:${place.slug}:${wall.id}`;
      group.add(m);
    }
    const sideGeo = buildExtrudedWallMasonryGeometry(wall.points, wallWidth, wallHeight, bp, anchorX, anchorZ, worldDiameter, sampleY);
    if (sideGeo) {
      const m = new THREE.Mesh(sideGeo, wallMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `atlas3:city-bp-wall-masonry:${place.slug}:${wall.id}`;
      group.add(m);
    }
    if (wall.towers) towerPts.push(...wall.towers);
  }
  if (towerPts.length > 0) {
    const dryTowers = towerPts.filter((pt) => {
      const p = blueprintToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
      return sampleY(p.wx, p.wz) > TERRA_CONA_RELIEF_WATER_LEVEL + 0.08;
    });
    if (dryTowers.length > 0) {
      const towers = new THREE.InstancedMesh(materials.unitCylinderGeo, wallMat, dryTowers.length);
      towers.userData.isBlueprintSharedGeo = true;
      towers.castShadow = true;
      towers.receiveShadow = true;
      towers.name = `atlas3:city-bp-towers:${place.slug}`;
      dryTowers.forEach((pt, idx) => {
        const p = blueprintToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
        const th = wallHeight * 1.65;
        dummy.position.set(p.wx - anchorX, sampleY(p.wx, p.wz) + th * 0.45, p.wz - anchorZ);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(wallWidth * 1.75, th, wallWidth * 1.75);
        dummy.updateMatrix();
        towers.setMatrixAt(idx, dummy.matrix);
      });
      towers.instanceMatrix.needsUpdate = true;
      towers.computeBoundingSphere();
      group.add(towers);
    }
  }

  const plan =
    args.prebuiltPlan ??
    planCityBlueprintMeshyAssets({
      bp,
      place,
      anchorX,
      anchorZ,
      worldDiameter,
      presetId: args.presetId ?? 'balanced',
      overrides,
      isPlayerView,
      sampleY,
    });

  // 5) Browser path: 100% real Meshy GLBs + contact shadows + biome trees
  if (glbProvider) {
    const mounted = mountCityBlueprintMeshyDetail({
      group,
      plan,
      bp,
      place,
      anchorX,
      anchorZ,
      worldDiameter,
      sampleY,
      materials,
      glbProvider,
    });
    group.updateMatrixWorld(true);
    return {
      group,
      lotCount: plan.visibleLotCount,
      landmarkCount: plan.visibleLandmarkCount,
      mountedInstances: mounted.mountedInstances,
      roadCount: bp.streets.length,
      treeCount: mounted.treeCount,
      allItems: plan.allItems,
      pickableMeshes: mounted.pickableMeshes,
    };
  }

  // 6) Headless Node test path (no GLB loader attached): non-cube 6-sided hit proxy ONLY
  const proxyMesh = new THREE.InstancedMesh(materials.headlessProxyGeo, materials.headlessProxyMat, Math.max(1, plan.allItems.length));
  proxyMesh.name = `atlas3:city-bp-headless-proxy:${place.slug}`;
  proxyMesh.userData.isBlueprintSharedGeo = true;
  plan.allItems.forEach((item, idx) => {
    const r = Math.max(0.25, item.footprintRadius);
    const h = item.landmark ? 1.8 : 0.7;
    const gx = anchorX + item.localX;
    const gz = anchorZ + item.localZ;
    dummy.position.set(item.localX, sampleY(gx, gz) + h * 0.5, item.localZ);
    dummy.rotation.set(0, item.rotationRad, 0);
    dummy.scale.set(r, h, r);
    dummy.updateMatrix();
    proxyMesh.setMatrixAt(idx, dummy.matrix);
  });
  proxyMesh.instanceMatrix.needsUpdate = true;
  proxyMesh.computeBoundingSphere();
  proxyMesh.userData.terraConaInstances = plan.allItems;
  group.add(proxyMesh);
  group.updateMatrixWorld(true);

  return {
    group,
    lotCount: plan.visibleLotCount,
    landmarkCount: plan.visibleLandmarkCount,
    mountedInstances: plan.allItems.length,
    roadCount: bp.streets.length,
    treeCount: 0,
    allItems: plan.allItems,
    pickableMeshes: plan.allItems.length > 0 ? [proxyMesh] : [],
  };
}

export function disposeBlueprintObjectGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      obj.dispose();
    } else if (
      obj instanceof THREE.Mesh &&
      obj.userData.isBlueprintSharedGeo !== true &&
      typeof obj.userData.terraConaCacheKey !== 'string'
    ) {
      obj.geometry.dispose();
    }
  });
  group.clear();
}
