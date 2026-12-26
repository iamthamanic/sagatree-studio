/**
 * atlas-three-city-blueprint-meshes — Geometry & InstancedMesh builders for CityBlueprintV1
 * world-level settlement nodes (207 places) and full city-detail views (lots, landmarks, walls,
 * bridges, canals, lakes, streets, plazas, parks & trees).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-meshes.ts
 */

import * as THREE from 'three';
import type { TerraConaBuildingOverride } from '../../../domains/world/atlas';
import {
  TERRA_CONA_ASSET_BY_ID,
  TERRA_CONA_REALMS,
  listTerraConaBlueprintPlaces,
  makeCityBlueprintBuildingId,
  type TerraConaBlueprintPlace,
} from '../../../domains/world/auenwelt';
import type {
  CityBlueprintLandmark,
  CityBlueprintLot,
  CityBlueprintPoint2D,
  CityBlueprintV1,
} from '../../../domains/world/city-blueprint';
import type { AtlasThreeCityBlueprintMaterialKit } from './atlas-three-city-blueprint-materials';
import type { ResolvedRenderItem } from './atlas-three-terra-cona-types';

const DEG2RAD = Math.PI / 180;
const MAX_PARK_TREES = 1800;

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
  const wx = anchorX + (bx / w - 0.5) * worldDiameter;
  const wz = anchorZ + (by / h - 0.5) * worldDiameter;
  return { wx, wz };
}

function resolveValidAssetId(
  candidate: string | undefined,
  place: TerraConaBlueprintPlace,
  landmark: boolean,
): string {
  if (candidate && TERRA_CONA_ASSET_BY_ID.has(candidate)) return candidate;
  const realm = TERRA_CONA_REALMS.find((r) => r.id === place.realmId);
  if (landmark) {
    return realm?.landmarkIds[0] ?? 'euro-rathaus-bavaria-v1';
  }
  return realm?.fabricIds[0] ?? realm?.landmarkIds[0] ?? 'euro-brick-townhouse';
}

function pointInPoly(x: number, y: number, poly: readonly CityBlueprintPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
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
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = Math.max(0.05, widthWu * 0.5);
  const positions: number[] = [];
  const indices: number[] = [];
  const n = points.length;

  for (let i = 0; i < n; i += 1) {
    const pCurr = blueprintToWorld(points[i]![0], points[i]![1], bp, anchorX, anchorZ, worldDiameter);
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

    const lx = pCurr.wx + nx * halfW;
    const lz = pCurr.wz + nz * halfW;
    const rx = pCurr.wx - nx * halfW;
    const rz = pCurr.wz - nz * halfW;
    const cy = sampleY(pCurr.wx, pCurr.wz) + yOffset;
    positions.push(lx - anchorX, cy, lz - anchorZ);
    positions.push(rx - anchorX, cy, rz - anchorZ);

    if (i < n - 1) {
      const base = i * 2;
  // Counter-clockwise winding viewed from +Y for overhead camera.
  indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPolygonGeometry(points: readonly CityBlueprintPoint2D[], bp: CityBlueprintV1, anchorX: number, anchorZ: number, worldDiameter: number, sampleY: (wx: number, wz: number) => number, yOffset: number): THREE.BufferGeometry | null {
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
    // Negate Z before rotateX(-PI/2) so rotateX(-PI/2) maps (lx, -lz, 0) -> (lx, 0, lz) with +Y normal!
    if (i === 0) shape.moveTo(lx, -lz);
    else shape.lineTo(lx, -lz);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI * 0.5);
  const pos = geo.getAttribute('position');
  const avgY = sampleY(sumX / points.length, sumZ / points.length);
  for (let i = 0; i < pos.count; i += 1) {
    const wx = anchorX + pos.getX(i);
    const wz = anchorZ + pos.getZ(i);
    const y = Number.isFinite(sampleY(wx, wz)) ? sampleY(wx, wz) : avgY;
    pos.setY(i, y + yOffset);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lightweight world-scale layer mounting:
 *  - 23 capital 60%-silhouette footprint rings
 *  - 69 medium + 115 small selectable dry-land settlement clusters (total 207 places!)
 */
export function buildWorldBlueprintNodesGroup(
  materials: AtlasThreeCityBlueprintMaterialKit,
  sampleY: (wx: number, wz: number) => number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'atlas3:city-bp-world-nodes';
  const places = listTerraConaBlueprintPlaces();
  const capitals = places.filter((p) => p.tier === 'capital');
  const mediums = places.filter((p) => p.tier === 'medium');
  const smalls = places.filter((p) => p.tier === 'small');

  const dummy = new THREE.Object3D();

  // 23 capital 60%-silhouette rings
  if (capitals.length > 0) {
    const capRings = new THREE.InstancedMesh(
      materials.unitRingGeo,
      materials.beaconCapitalRingMat,
      capitals.length,
    );
    capRings.name = 'atlas3:city-bp-capital-silhouettes';
    capRings.userData.isBlueprintSharedGeo = true;
    capRings.renderOrder = 3;
    capitals.forEach((cap, idx) => {
      const y = sampleY(cap.x, cap.z) + 0.14;
      dummy.position.set(cap.x, y, cap.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(cap.worldRadiusWu * 0.92, 1, cap.worldRadiusWu * 0.92);
      dummy.updateMatrix();
      capRings.setMatrixAt(idx, dummy.matrix);
    });
    capRings.instanceMatrix.needsUpdate = true;
    capRings.computeBoundingSphere();
    group.add(capRings);
  }

  const mountSettlementTier = (
    items: readonly TerraConaBlueprintPlace[],
    mat: THREE.MeshStandardMaterial,
    name: string,
    bodyW: number,
    bodyH: number,
  ): void => {
    if (items.length === 0) return;
    const mesh = new THREE.InstancedMesh(materials.unitBoxGeo, mat, items.length);
    mesh.name = name;
    mesh.userData.isBlueprintSharedGeo = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;

    const pickMeta: ResolvedRenderItem[] = [];
    items.forEach((place, idx) => {
      const y = sampleY(place.x, place.z);
      dummy.position.set(place.x, y + bodyH * 0.5, place.z);
      dummy.rotation.set(0, (place.realmId * 0.7) % Math.PI, 0);
      dummy.scale.set(bodyW, bodyH, bodyW);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);

      const id = makeCityBlueprintBuildingId(place.slug, 'center');
      pickMeta.push({
        id,
        assetId: resolveValidAssetId(undefined, place, place.tier === 'medium'),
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
      });
    });

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.userData.terraConaInstances = pickMeta;
    mesh.userData.blueprintPlaces = items;
    group.add(mesh);
  };

  mountSettlementTier(mediums, materials.beaconMediumMat, 'atlas3:city-bp-nodes-medium', 2.6, 2.2);
  mountSettlementTier(smalls, materials.beaconSmallMat, 'atlas3:city-bp-nodes-small', 1.8, 1.5);
  group.updateMatrixWorld(true);
  return group;
}

export type BuiltCityBlueprintDetail = {
  readonly group: THREE.Group;
  readonly lotCount: number;
  readonly landmarkCount: number;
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
}): BuiltCityBlueprintDetail {
  const { bp, place, anchorX, anchorZ, worldDiameter, sampleY, materials, isPlayerView, overrides } = args;
  const group = new THREE.Group();
  group.name = `atlas3:city-bp-detail:${place.slug}`;
  group.position.set(anchorX, 0, anchorZ);

  const unitPerCu = worldDiameter / Math.max(1, bp.bounds.width);
  const pickableMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();

  // 1) Parks & deterministic trees
  const treeCoords: Array<{ x: number; y: number; z: number; s: number }> = [];
  for (const park of bp.parks) {
    const geo = buildPolygonGeometry(park.points, bp, anchorX, anchorZ, worldDiameter, sampleY, 0.04);
    if (geo) {
      const m = new THREE.Mesh(geo, materials.parkMat);
      m.name = `atlas3:city-bp-park:${place.slug}:${park.id}`;
      m.receiveShadow = true;
      group.add(m);
    }
    if (treeCoords.length < MAX_PARK_TREES && park.points.length >= 3) {
      let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
      for (const [px, py] of park.points) {
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
      }
      const span = Math.max(24, (maxX - minX) * 0.16);
      for (let gx = minX; gx <= maxX && treeCoords.length < MAX_PARK_TREES; gx += span) {
        for (let gy = minY; gy <= maxY && treeCoords.length < MAX_PARK_TREES; gy += span) {
          if (!pointInPoly(gx, gy, park.points)) continue;
          const p = blueprintToWorld(gx, gy, bp, anchorX, anchorZ, worldDiameter);
          treeCoords.push({ x: p.wx - anchorX, y: sampleY(p.wx, p.wz), z: p.wz - anchorZ, s: 0.65 + ((Math.round(gx + gy) % 5) * 0.08) });
        }
      }
    }
  }
  if (treeCoords.length > 0) {
    const trunks = new THREE.InstancedMesh(materials.unitTreeTrunkGeo, materials.treeTrunkMat, treeCoords.length);
    const crowns = new THREE.InstancedMesh(materials.unitTreeCrownGeo, materials.treeCrownMat, treeCoords.length);
    trunks.userData.isBlueprintSharedGeo = true;
    crowns.userData.isBlueprintSharedGeo = true;
    treeCoords.forEach((tr, i) => {
      const h = tr.s * 1.1;
      dummy.position.set(tr.x, tr.y + h * 0.35, tr.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(tr.s * 0.35, h * 0.7, tr.s * 0.35);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tr.x, tr.y + h * 0.85, tr.z);
      dummy.scale.set(tr.s * 0.65, tr.s * 0.72, tr.s * 0.65);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    group.add(trunks, crowns);
  }

  // 2) Water (lakes & canals)
  for (const lake of bp.water.lakes) {
    const geo = buildPolygonGeometry(lake.points, bp, anchorX, anchorZ, worldDiameter, sampleY, 0.08);
    if (geo) {
      const m = new THREE.Mesh(geo, materials.waterMat);
      m.name = `atlas3:city-bp-lake:${place.slug}:${lake.id}`;
      group.add(m);
    }
  }
  for (const canal of bp.water.canals) {
    const geo = buildRibbonGeometry(canal.points, canal.width * unitPerCu, bp, anchorX, anchorZ, worldDiameter, sampleY, 0.09);
    if (geo) {
      const m = new THREE.Mesh(geo, materials.waterMat);
      m.name = `atlas3:city-bp-canal:${place.slug}:${canal.id}`;
      group.add(m);
    }
  }

  // 3) Plazas & Streets
  for (const plaza of bp.plazas) {
    const p = blueprintToWorld(plaza.cx, plaza.cy, bp, anchorX, anchorZ, worldDiameter);
    const geo = new THREE.CircleGeometry(1, 20);
    geo.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(geo, materials.plazaMat);
    m.position.set(p.wx - anchorX, sampleY(p.wx, p.wz) + 0.07, p.wz - anchorZ);
    m.scale.set(plaza.rx * unitPerCu, 1, plaza.ry * unitPerCu);
    m.rotation.y = -plaza.rot * DEG2RAD;
    m.name = `atlas3:city-bp-plaza:${place.slug}:${plaza.id}`;
    group.add(m);
  }
  for (const street of bp.streets) {
    const geo = buildRibbonGeometry(street.points, Math.max(0.18, street.width * unitPerCu), bp, anchorX, anchorZ, worldDiameter, sampleY, 0.06);
    if (geo) {
      const m = new THREE.Mesh(geo, materials.streetMat);
      m.name = `atlas3:city-bp-street:${place.slug}:${street.id}`;
      group.add(m);
    }
  }

  // 4) Bridges
  if (bp.bridges.length > 0) {
    const bridgesMesh = new THREE.InstancedMesh(materials.unitBoxGeo, materials.bridgeMat, bp.bridges.length);
    bridgesMesh.userData.isBlueprintSharedGeo = true;
    bridgesMesh.name = `atlas3:city-bp-bridges:${place.slug}`;
    bp.bridges.forEach((br, idx) => {
      const p = blueprintToWorld(br.x, br.y, bp, anchorX, anchorZ, worldDiameter);
      const y = sampleY(p.wx, p.wz) + 0.22;
      dummy.position.set(p.wx - anchorX, y, p.wz - anchorZ);
      dummy.rotation.set(0, -br.rot * DEG2RAD, 0);
      dummy.scale.set(br.len * unitPerCu, 0.26, br.width * unitPerCu);
      dummy.updateMatrix();
      bridgesMesh.setMatrixAt(idx, dummy.matrix);
    });
    bridgesMesh.instanceMatrix.needsUpdate = true;
    group.add(bridgesMesh);
  }

  // 5) Walls, Towers & Gates
  const towerPts: CityBlueprintPoint2D[] = [];
  const gateItems: Array<{ x: number; y: number }> = [];
  for (const wall of bp.walls) {
    const geo = buildRibbonGeometry(wall.points, 5.2 * unitPerCu, bp, anchorX, anchorZ, worldDiameter, sampleY, 0.45);
    if (geo) {
      const m = new THREE.Mesh(geo, materials.wallMat);
      m.name = `atlas3:city-bp-wall:${place.slug}:${wall.id}`;
      group.add(m);
    }
    if (wall.towers) towerPts.push(...wall.towers);
    if (wall.gates) gateItems.push(...wall.gates);
  }
  if (towerPts.length > 0) {
    const towers = new THREE.InstancedMesh(materials.unitCylinderGeo, materials.wallMat, towerPts.length);
    towers.userData.isBlueprintSharedGeo = true;
    towers.name = `atlas3:city-bp-towers:${place.slug}`;
    towerPts.forEach((pt, idx) => {
      const p = blueprintToWorld(pt[0], pt[1], bp, anchorX, anchorZ, worldDiameter);
      dummy.position.set(p.wx - anchorX, sampleY(p.wx, p.wz) + 0.72, p.wz - anchorZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.45, 1.45, 0.45);
      dummy.updateMatrix();
      towers.setMatrixAt(idx, dummy.matrix);
    });
    towers.instanceMatrix.needsUpdate = true;
    group.add(towers);
  }
  if (gateItems.length > 0) {
    const gates = new THREE.InstancedMesh(materials.unitBoxGeo, materials.gateMat, gateItems.length);
    gates.userData.isBlueprintSharedGeo = true;
    gates.name = `atlas3:city-bp-gates:${place.slug}`;
    gateItems.forEach((gt, idx) => {
      const p = blueprintToWorld(gt.x, gt.y, bp, anchorX, anchorZ, worldDiameter);
      dummy.position.set(p.wx - anchorX, sampleY(p.wx, p.wz) + 0.65, p.wz - anchorZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.55, 1.3, 0.55);
      dummy.updateMatrix();
      gates.setMatrixAt(idx, dummy.matrix);
    });
    gates.instanceMatrix.needsUpdate = true;
    group.add(gates);
  }

  // 6) Lots (2,500-3,200 capitals / 660-880 medium / 180-300 small) grouped by styleZone PBR material
  const lotGroups = new Map<string, CityBlueprintLot[]>();
  let visibleLotCount = 0;
  for (const lot of bp.lots) {
    if (isPlayerView && lot.gmOnly === true) continue;
    const id = makeCityBlueprintBuildingId(place.slug, lot.id);
    if (overrides && Object.hasOwn(overrides, id) && overrides[id]?.deleted === true) continue;
    const key = `${lot.styleZone ?? 'base'}|${lot.role}`;
    const list = lotGroups.get(key) ?? [];
    list.push(lot);
    lotGroups.set(key, list);
    visibleLotCount += 1;
  }

  for (const [groupKey, lots] of lotGroups) {
    const sampleLot = lots[0]!;
    const bodyMat = materials.getLotMaterial(sampleLot.styleZone, sampleLot.role, bp);
    const roofMat = materials.getRoofMaterial(sampleLot.styleZone, sampleLot.role, bp);
    const bodyMesh = new THREE.InstancedMesh(materials.unitBoxGeo, bodyMat, lots.length);
    const roofMesh = new THREE.InstancedMesh(materials.unitRoofGeo, roofMat, lots.length);
    bodyMesh.name = `atlas3:city-bp-lots:${place.slug}:${groupKey}`;
    roofMesh.name = `atlas3:city-bp-roofs:${place.slug}:${groupKey}`;
    bodyMesh.userData.isBlueprintSharedGeo = true;
    roofMesh.userData.isBlueprintSharedGeo = true;
    bodyMesh.receiveShadow = true;
    roofMesh.receiveShadow = true;

    const metaList: ResolvedRenderItem[] = [];
    lots.forEach((lot, idx) => {
      const p = blueprintToWorld(lot.x, lot.y, bp, anchorX, anchorZ, worldDiameter);
      const y = sampleY(p.wx, p.wz);
      const bw = Math.max(0.18, lot.w * unitPerCu);
      const bd = Math.max(0.18, lot.d * unitPerCu);
      const bh = Math.max(0.28, (lot.floors || 2) * 0.24 * Math.max(0.75, Math.min(1.4, worldDiameter / 40)));
      const rotRad = -lot.rot * DEG2RAD;

      dummy.position.set(p.wx - anchorX, y + bh * 0.5, p.wz - anchorZ);
      dummy.rotation.set(0, rotRad, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.wx - anchorX, y + bh, p.wz - anchorZ);
      dummy.scale.set(bw * 1.06, bh * 0.42, bd * 1.06);
      dummy.updateMatrix();
      roofMesh.setMatrixAt(idx, dummy.matrix);

      const id = makeCityBlueprintBuildingId(place.slug, lot.id);
      const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
      metaList.push({
        id,
        assetId: resolveValidAssetId(ov?.assetId ?? lot.glb, place, false),
        landmark: false,
        kind: place.tier === 'capital' ? 'capital_building' : 'secondary_town',
        ...(place.tier === 'capital' ? {} : { siteName: place.name }),
        customName: ov?.customName ?? lot.name ?? `${lot.district} · ${lot.id}`,
        ...(isPlayerView ? {} : ov?.gmNote || lot.note ? { gmNote: ov?.gmNote ?? lot.note } : {}),
        worldX: p.wx,
        worldZ: p.wz,
        localX: p.wx - anchorX,
        localZ: p.wz - anchorZ,
        rotationRad: rotRad,
        scale: 1,
        footprintRadius: Math.max(bw, bd) * 0.5,
        isCustom: lot.manual === true,
        hasOverride: Boolean(ov),
        capital: place.capitalName,
        realm: place.realmName,
        ...(isPlayerView ? {} : lot.gmOnly ? { interiorSecretForPlayers: true } : {}),
      });
    });

    bodyMesh.instanceMatrix.needsUpdate = true;
    roofMesh.instanceMatrix.needsUpdate = true;
    bodyMesh.computeBoundingSphere();
    roofMesh.computeBoundingSphere();
    bodyMesh.userData.terraConaInstances = metaList;
    pickableMeshes.push(bodyMesh);
    group.add(bodyMesh, roofMesh);
  }

  // 7) Landmarks (double Zero-Spoiler guard)
  const visibleLandmarks: CityBlueprintLandmark[] = bp.landmarks.filter(
    (lm) => !(isPlayerView && (lm.gmOnly === true || lm.role === 'secret')),
  );
  if (visibleLandmarks.length > 0) {
    visibleLandmarks.forEach((lm) => {
      const p = blueprintToWorld(lm.x, lm.y, bp, anchorX, anchorZ, worldDiameter);
      const y = sampleY(p.wx, p.wz);
      const lw = Math.max(0.45, lm.w * unitPerCu);
      const ld = Math.max(0.45, lm.d * unitPerCu);
      const lh = Math.max(0.95, Math.min(2.8, Math.max(lw, ld) * 0.72));
      const rotRad = -lm.rot * DEG2RAD;
      const mat = materials.getLandmarkMaterial(lm.role, lm.gmOnly, bp);
      const lmMesh = new THREE.InstancedMesh(materials.unitBoxGeo, mat, 1);
      lmMesh.name = `atlas3:city-bp-lm:${place.slug}:${lm.id}`;
      lmMesh.userData.isBlueprintSharedGeo = true;
      lmMesh.castShadow = true;
      lmMesh.receiveShadow = true;
      dummy.position.set(p.wx - anchorX, y + lh * 0.5, p.wz - anchorZ);
      dummy.rotation.set(0, rotRad, 0);
      dummy.scale.set(lw, lh, ld);
      dummy.updateMatrix();
      lmMesh.setMatrixAt(0, dummy.matrix);
      lmMesh.instanceMatrix.needsUpdate = true;
      lmMesh.computeBoundingSphere();

      if (lm.shape === 'dome' || lm.shape === 'spire') {
        const capGeo = lm.shape === 'dome' ? materials.unitDomeGeo : materials.unitSpireGeo;
        const cap = new THREE.Mesh(capGeo, mat);
        cap.name = `atlas3:city-bp-lm-cap:${place.slug}:${lm.id}`;
        cap.userData.isBlueprintSharedGeo = true;
        cap.position.set(p.wx - anchorX, y + lh, p.wz - anchorZ);
        cap.scale.set(Math.min(lw, ld) * 0.85, lh * 0.55, Math.min(lw, ld) * 0.85);
        group.add(cap);
      }

      const id = makeCityBlueprintBuildingId(place.slug, lm.id);
      const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
      const hitMeta: ResolvedRenderItem = {
        id,
        assetId: resolveValidAssetId(ov?.assetId ?? lm.glb, place, true),
        landmark: true,
        kind: place.tier === 'capital' ? 'capital_building' : 'secondary_town',
        ...(place.tier === 'capital' ? {} : { siteName: place.name }),
        customName: ov?.customName ?? lm.name,
        ...(isPlayerView ? {} : { gmNote: ov?.gmNote ?? lm.note }),
        worldX: p.wx,
        worldZ: p.wz,
        localX: p.wx - anchorX,
        localZ: p.wz - anchorZ,
        rotationRad: rotRad,
        scale: 1,
        footprintRadius: Math.max(lw, ld) * 0.6,
        isCustom: lm.manual === true,
        hasOverride: Boolean(ov),
        capital: place.capitalName,
        realm: place.realmName,
        ...(isPlayerView ? {} : lm.gmOnly ? { interiorSecretForPlayers: true } : {}),
      };
      lmMesh.userData.terraConaInstances = [hitMeta];
      pickableMeshes.push(lmMesh);
      group.add(lmMesh);
    });
  }

  group.updateMatrixWorld(true);
  return {
    group,
    lotCount: visibleLotCount,
    landmarkCount: visibleLandmarks.length,
    pickableMeshes,
  };
}

export function disposeBlueprintObjectGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      obj.dispose();
    } else if (obj instanceof THREE.Mesh && obj.userData.isBlueprintSharedGeo !== true) {
      obj.geometry.dispose();
    }
  });
  group.clear();
}
