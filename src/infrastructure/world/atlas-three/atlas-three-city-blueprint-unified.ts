/**
 * atlas-three-city-blueprint-unified — Clean SAT OBB city planning helpers &
 * non-clumped street/plaza/harbor secondary settlement builders (Moraport, Kuusi, etc.).
 * Location: src/infrastructure/world/atlas-three/atlas-three-city-blueprint-unified.ts
 */

import * as THREE from 'three';
import {
  TERRA_CONA_REALMS,
  TERRA_CONA_RELIEF_WATER_LEVEL,
  getTerraConaAssetPhysicalMeta,
  listTerraConaBlueprintPlaces,
  makeCityBlueprintBuildingId,
  planCleanSettlementLayout,
  resolveBlueprintInstanceTintHex,
  resolveSettlementClusterAssets,
  type TerraConaBlueprintPlace,
  type TerraConaRealm,
} from '../../../domains/world/terra-cona';
import type { TerraConaBuildingOverride } from '../../../domains/world/atlas';
import type { AtlasThreeCityBlueprintMaterialKit } from './atlas-three-city-blueprint-materials';
import { mountCityFoundationPlinths, type PlinthPlacement } from './atlas-three-city-ground-streets';
import type { CityBlueprintGlbProvider } from './atlas-three-city-blueprint-meshy';
import type { ResolvedRenderItem, TerraConaBuildingPickHit } from './atlas-three-terra-cona-types';

export function blueprintItemToPickHit(
  item: ResolvedRenderItem,
  y: number,
  isPlayerView = false,
): TerraConaBuildingPickHit {
  const meta = getTerraConaAssetPhysicalMeta(item.assetId);
  return {
    capital: item.capital, realm: item.realm, buildingId: item.id, assetId: item.assetId,
    landmark: item.landmark, kind: item.kind,
    ...(item.siteName ? { siteName: item.siteName } : {}),
    ...(item.customName ? { customName: item.customName } : {}),
    ...(isPlayerView || !item.gmNote ? {} : { gmNote: item.gmNote }),
    rotationRad: item.rotationRad, scale: item.scale,
    ...(item.scaleX !== undefined ? { scaleX: item.scaleX } : {}),
    ...(item.scaleZ !== undefined ? { scaleZ: item.scaleZ } : {}),
    isCustom: item.isCustom, hasOverride: item.hasOverride,
    worldX: item.worldX, worldY: y, worldZ: item.worldZ,
    radiusWu: item.footprintRadius * Math.max(item.scaleX ?? 1, item.scaleZ ?? 1),
    widthM: item.widthM ?? meta.widthM, depthM: item.depthM ?? meta.depthM, heightM: item.heightM ?? meta.heightM,
    archetype: item.archetype ?? meta.archetype, roofStyle: item.roofStyle ?? meta.roofStyle,
    defaultBasement: item.defaultBasement ?? meta.defaultBasement,
    ...(isPlayerView
      ? {}
      : {
          ...(item.interiorUpperFloors !== undefined ? { interiorUpperFloors: item.interiorUpperFloors } : {}),
          ...(item.interiorHasCellar !== undefined ? { interiorHasCellar: item.interiorHasCellar } : {}),
          ...(item.interiorHasSecretDungeon !== undefined ? { interiorHasSecretDungeon: item.interiorHasSecretDungeon } : {}),
          ...(item.interiorDungeonTheme !== undefined ? { interiorDungeonTheme: item.interiorDungeonTheme } : {}),
          ...(item.interiorSeedOffset !== undefined ? { interiorSeedOffset: item.interiorSeedOffset } : {}),
          ...(item.interiorSecretForPlayers !== undefined ? { interiorSecretForPlayers: item.interiorSecretForPlayers } : {}),
        }),
  };
}

const REALM_BY_NAME_STYLE = new Map(TERRA_CONA_REALMS.map((r) => [r.name, r.stylePack]));
const DRY_LAND_MIN_Y = TERRA_CONA_RELIEF_WATER_LEVEL + 0.14;

function realmForPlace(place: TerraConaBlueprintPlace): TerraConaRealm {
  return TERRA_CONA_REALMS.find((r) => r.id === place.realmId) ?? TERRA_CONA_REALMS[0]!;
}

function buildItemMeta(
  base: Omit<ResolvedRenderItem, 'widthM' | 'depthM' | 'heightM' | 'archetype' | 'roofStyle' | 'defaultBasement'>,
): ResolvedRenderItem {
  const meta = getTerraConaAssetPhysicalMeta(base.assetId);
  return {
    ...base,
    widthM: meta.widthM,
    depthM: meta.depthM,
    heightM: meta.heightM,
    archetype: meta.archetype,
    roofStyle: meta.roofStyle,
    defaultBasement: meta.defaultBasement,
  };
}

function groundY(wx: number, wz: number, radius: number, sampleY: (x: number, z: number) => number): number {
  const rawC = sampleY(wx, wz);
  const centerY = Number.isFinite(rawC) ? rawC : 0;
  const r = Math.max(0.4, radius * 0.5);
  let maxCorner = centerY;
  for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) {
    const sy = sampleY(wx + ox, wz + oz);
    if (Number.isFinite(sy) && sy > maxCorner) maxCorner = sy;
  }
  return centerY + (maxCorner - centerY) * 0.42 + 0.03;
}

/**
 * Mounts nearby secondary settlements (`Moraport`, `Kuusi`, etc.) and far-LOD capitals
 * along clean streets, cross-streets & plazas with guaranteed OBB spacing and harbor orientation.
 */
export async function buildCleanWorldSettlementsGroup(args: {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly span: number;
  readonly sampleY: (wx: number, wz: number) => number;
  readonly materials: AtlasThreeCityBlueprintMaterialKit;
  readonly glbProvider: CityBlueprintGlbProvider;
  readonly excludeSlug?: string | null;
  readonly overrides?: Readonly<Record<string, TerraConaBuildingOverride>>;
  readonly isPlayerView?: boolean;
}): Promise<{
  readonly group: THREE.Group;
  readonly pickableMeshes: THREE.InstancedMesh[];
  readonly instanceCount: number;
  readonly hadMissingAsset: boolean;
}> {
  const { cameraX, cameraZ, span, sampleY, materials, glbProvider, excludeSlug, overrides, isPlayerView = true } = args;
  const reach = Math.max(125, span * 1.45);
  const reachSq = reach * reach;
  const visible = listTerraConaBlueprintPlaces().filter((p) => {
    if (p.slug === excludeSlug) return false;
    const dx = p.x - cameraX;
    const dz = p.z - cameraZ;
    return dx * dx + dz * dz <= reachSq;
  });

  const group = new THREE.Group();
  group.name = 'atlas3:city-bp-world-settlements';
  if (visible.length === 0) return { group, pickableMeshes: [], instanceCount: 0, hadMissingAsset: false };

  type ClusterEntry = { item: ResolvedRenderItem; scale: number; tintHex: number; baseCustomName: string };
  const byAsset = new Map<string, ClusterEntry[]>();
  const neededAssets = new Set<string>();
  const shadowMatrices: THREE.Matrix4[] = [];
  const plinths: PlinthPlacement[] = [];
  const dummy = new THREE.Object3D();

  for (const place of visible) {
    const realm = realmForPlace(place);
    const isCap = place.tier === 'capital';
    const layout = planCleanSettlementLayout({
      slug: place.slug,
      centerX: place.x,
      centerZ: place.z,
      tier: place.tier,
      realmId: place.realmId,
      sampleY,
      waterLevel: TERRA_CONA_RELIEF_WATER_LEVEL,
    });

    // Subtle cobblestone village plaza pad under secondary towns (never floats on water)
    if (sampleY(layout.plazaX, layout.plazaZ) > DRY_LAND_MIN_Y) {
      const plazaGeo = new THREE.CircleGeometry(layout.plazaRadiusWu, 14);
      plazaGeo.rotateX(-Math.PI * 0.5);
      const plazaMesh = new THREE.Mesh(plazaGeo, materials.getPlazaMaterial(realm.stylePack, place.capitalName));
      plazaMesh.position.set(layout.plazaX, sampleY(layout.plazaX, layout.plazaZ) + 0.06, layout.plazaZ);
      plazaMesh.receiveShadow = true;
      plazaMesh.name = `atlas3:settlement-plaza:${place.slug}`;
      group.add(plazaMesh);
    }

    const assets = isCap
      ? [...realm.landmarkIds.slice(0, 1), ...resolveSettlementClusterAssets(realm, 'medium')]
      : resolveSettlementClusterAssets(realm, place.tier as 'medium' | 'small');

    for (const slot of layout.slots) {
      const id = makeCityBlueprintBuildingId(place.slug, `lm-${slot.slotIndex + 1}`);
      const ov = overrides && Object.hasOwn(overrides, id) ? overrides[id] : undefined;
      if (ov?.deleted === true) continue;
      const assetId = ov?.assetId ?? assets[slot.slotIndex % assets.length]!;
      neededAssets.add(assetId);
      const wx = ov?.x !== undefined ? ov.x : slot.wx;
      const wz = ov?.z !== undefined ? ov.z : slot.wz;
      const ovScale = typeof ov?.scale === 'number' && Number.isFinite(ov.scale) && ov.scale > 0 ? ov.scale : 1;
      const scale = slot.scale * ovScale;
      const rotRad = typeof ov?.rotationRad === 'number' && Number.isFinite(ov.rotationRad) ? ov.rotationRad : slot.rotRad;
      const baseCustomName =
        slot.slotIndex === 0
          ? `${place.name} (${isCap ? 'Hauptstadt' : place.tier === 'medium' ? 'Mittelstadt' : 'Dorf'})`
          : `${place.name} · Haus #${slot.slotIndex}`;
      const item = buildItemMeta({
        id,
        assetId,
        landmark: slot.isLandmark && (isCap || place.tier === 'medium'),
        kind: isCap ? 'capital_building' : 'secondary_town',
        siteName: place.name,
        customName: ov?.customName ?? baseCustomName,
        ...(isPlayerView ? {} : ov?.gmNote ? { gmNote: ov.gmNote } : {}),
        worldX: wx,
        worldZ: wz,
        localX: wx,
        localZ: wz,
        rotationRad: rotRad,
        scale: ovScale,
        ...(ov?.scaleX !== undefined ? { scaleX: ov.scaleX } : {}),
        ...(ov?.scaleZ !== undefined ? { scaleZ: ov.scaleZ } : {}),
        footprintRadius: Math.max(slot.halfW, slot.halfD) * ovScale,
        isCustom: false,
        hasOverride: Boolean(ov),
        capital: place.capitalName,
        realm: place.realmName,
      });
      const list = byAsset.get(assetId) ?? [];
      list.push({
        item,
        scale,
        tintHex: resolveBlueprintInstanceTintHex(realm, slot.role === 'harbor' ? 'market' : 'residential', undefined, slot.isLandmark, item.id),
        baseCustomName,
      });
      byAsset.set(assetId, list);
    }
  }

  const loadedResults = await Promise.all([...neededAssets].map((id) => glbProvider.loadAsset(id, 'lod1')));
  const hadMissingAsset = loadedResults.some((res) => res === null);

  const pickableMeshes: THREE.InstancedMesh[] = [];
  const color = new THREE.Color();
  let instanceCount = 0;
  for (const [assetId, list] of byAsset) {
    const loaded = glbProvider.getCachedAsset(assetId, 'lod1');
    if (!loaded) continue;
    for (const part of loaded.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.name = `atlas3:city-bp-settlement-meshy:${assetId}`;
      inst.userData.terraConaAssetId = assetId;
      inst.userData.terraConaCacheKey = `${assetId}:lod1`;
      inst.userData.terraConaAssetRadius = loaded.maxHorizRadius;
      inst.userData.terraConaInstances = list.map((e) => e.item);
      inst.userData.terraConaBaseDefaults = list.map((e) => ({
        customName: e.baseCustomName,
        gmNote: undefined,
      }));
      list.forEach((e, idx) => {
        const gy = groundY(e.item.worldX, e.item.worldZ, e.item.footprintRadius, sampleY);
        dummy.position.set(e.item.worldX, gy, e.item.worldZ);
        dummy.rotation.set(0, e.item.rotationRad, 0);
        const sx = e.item.scaleX ?? 1;
        const sz = e.item.scaleZ ?? 1;
        dummy.scale.set(e.scale * sx, e.scale, e.scale * sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        color.setHex(e.tintHex);
        inst.setColorAt(idx, color);
        if (part === loaded.parts[0]) {
          const sr = Math.max(1.1, loaded.maxHorizRadius * e.scale * 2.0);
          dummy.position.set(e.item.worldX, gy + 0.04, e.item.worldZ);
          dummy.scale.set(sr * sx, 1, sr * sz);
          dummy.updateMatrix();
          shadowMatrices.push(dummy.matrix.clone());
          plinths.push({
            x: e.item.worldX,
            y: gy,
            z: e.item.worldZ,
            rotationRad: e.item.rotationRad,
            radiusWu: Math.max(0.55, loaded.maxHorizRadius * e.scale * 1.05),
            depthWu: 1.9,
            scaleX: sx,
            scaleZ: sz,
            stylePack: REALM_BY_NAME_STYLE.get(e.item.realm) ?? 'euro-civic',
          });
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
      pickableMeshes.push(inst);
    }
    instanceCount += list.length;
  }

  if (shadowMatrices.length > 0) {
    const shadows = new THREE.InstancedMesh(materials.contactShadowGeo, materials.contactShadowMat, shadowMatrices.length);
    shadows.userData.isBlueprintSharedGeo = true;
    shadows.renderOrder = 1;
    shadows.name = 'atlas3:city-bp-settlement-shadows';
    shadowMatrices.forEach((m, i) => shadows.setMatrixAt(i, m));
    shadows.instanceMatrix.needsUpdate = true;
    shadows.computeBoundingSphere();
    group.add(shadows);
  }
  const plinthsByStyle = new Map<string, PlinthPlacement[]>();
  for (const p of plinths) {
    const sp = p.stylePack ?? 'euro-civic';
    const l = plinthsByStyle.get(sp) ?? [];
    l.push(p);
    plinthsByStyle.set(sp, l);
  }
  for (const [sp, list] of plinthsByStyle) {
    mountCityFoundationPlinths({
      group,
      name: `atlas3:city-bp-settlement-plinths:${sp}`,
      plinthGeo: materials.unitPlinthGeo,
      plinthMat: materials.getPlinthMaterial(sp),
      placements: list,
    });
  }

  group.updateMatrixWorld(true);
  return { group, pickableMeshes, instanceCount, hadMissingAsset };
}
