/**
 * atlas-three-world-roads — Thin Terra Cona adapter delegating all overland road,
 * bridge, farmland, and shrub rendering exclusively to Solavis Engine (`../../solavis-engine`).
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-roads.ts
 */
import type * as THREE from 'three';
import type { WorldBridgePlacement, WorldShrubScatterItem } from '../../../domains/world/atlas';
import { getTerraConaWorldRoadNetwork } from '../../../domains/world/terra-cona';
import {
  buildSolavisShrubsMesh,
  buildSolavisWorldRoadsGroup,
  disposeSolavisWorldRoadsGroup,
} from '../../solavis-engine';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';

export function buildTerraConaWorldRoadsGroup(input: {
  readonly cameraX: number;
  readonly cameraZ: number;
  readonly reachWu: number;
  readonly presetId: 'high' | 'balanced' | 'lite';
  readonly sampleY: (wx: number, wz: number) => number;
  readonly pbrMapCache?: AtlasThreePbrMapCache;
}): THREE.Group | null {
  const network = getTerraConaWorldRoadNetwork();
  const r = input.reachWu * 1.15;
  const cx = input.cameraX;
  const cz = input.cameraZ;

  const visibleRoads = network.roads.filter(
    (rd) =>
      !(cx < rd.minX - r || cx > rd.maxX + r || cz < rd.minZ - r || cz > rd.maxZ + r) &&
      (input.presetId !== 'lite' || rd.tier !== 'village_track'),
  );
  const visibleBridges: WorldBridgePlacement[] = network.bridges.filter(
    (b) => Math.hypot(b.x - cx, b.z - cz) <= r,
  );
  const visibleFarmlands =
    input.presetId === 'lite'
      ? []
      : network.farmlands.filter((f) => Math.hypot(f.x - cx, f.z - cz) <= r);

  const needsCobble =
    visibleRoads.some((rd) => rd.tier === 'imperial_trade') || visibleBridges.length > 0;
  const cobbleSet = needsCobble ? input.pbrMapCache?.loadSet('cobble') : undefined;

  const group = buildSolavisWorldRoadsGroup({
    roads: visibleRoads,
    bridges: visibleBridges,
    farmlands: visibleFarmlands,
    castBridgeShadows: input.presetId === 'high',
    sampleY: input.sampleY,
    cobbleTexture: cobbleSet?.diff ?? null,
    groupName: 'atlas3:terra-cona-world-roads',
  });
  const cache = input.pbrMapCache;
  if (group && cache && cobbleSet) {
    const placeholder = cobbleSet.diff;
    // KTX2 workshop loads swap the placeholder texture after the road materials copied it.
    cache.watchSet('cobble', () => {
      const ready = cache.loadSet('cobble');
      if (!ready) return;
      group.traverse((obj) => {
        const material = (obj as THREE.Mesh).material;
        if (!material || Array.isArray(material)) return;
        const standard = material as THREE.MeshStandardMaterial;
        if (standard.map !== placeholder && standard.map !== ready.diff) return;
        standard.map = ready.diff;
        standard.needsUpdate = true;
      });
    });
  }
  return group;
}

export function buildTerraConaShrubsMesh(
  shrubs: readonly WorldShrubScatterItem[],
  sampleY: (wx: number, wz: number) => number,
): THREE.InstancedMesh | null {
  return buildSolavisShrubsMesh(shrubs, sampleY, 'atlas3:terra-cona-edge-shrubs');
}

export function disposeTerraConaForestGroup(group: THREE.Group | null): void {
  disposeSolavisWorldRoadsGroup(group);
}
