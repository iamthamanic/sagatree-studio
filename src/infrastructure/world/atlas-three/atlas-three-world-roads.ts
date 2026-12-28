/**
 * atlas-three-world-roads — Renders sunlit, terrain-conforming overland road ribbons,
 * bank-anchored 3D stone arch river bridges, terrain-tilted farmland aprons, and
 * crossed leaf-card forest-edge shrubs.
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-roads.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  WorldBridgePlacement,
  WorldFarmlandPatch,
  WorldFarmlandStyle,
  WorldRoadSegment,
  WorldRoadTier,
  WorldShrubScatterItem,
} from '../../../domains/world/atlas';
import { getTerraConaWorldRoadNetwork } from '../../../domains/world/terra-cona';
import type { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';

const FARMLAND_COLORS: Readonly<Record<WorldFarmlandStyle, number>> = {
  wheat: 0xc2aa68,
  pasture: 0x869a58,
  orchard: 0x6f874c,
  terraced: 0xa49669,
};

// Subtle sunlit earth lanes & weathered limestone cobble (blends naturally into biome terrain).
const ROAD_COLORS: Readonly<Record<WorldRoadTier, number>> = {
  imperial_trade: 0xb1a48a,
  realm_road: 0x9c8b68,
  village_track: 0x8c7d5f,
};

const SHRUB_COLORS = {
  fern: 0x456f38,
  bush: 0x4e793e,
  heather: 0x776b55,
  reed: 0x74854d,
} as const;

function markOwned<T extends THREE.Object3D>(obj: T, ownsGeo: boolean, ownsMat: boolean): T {
  obj.userData.ownsGeometry = ownsGeo;
  obj.userData.ownsMaterial = ownsMat;
  return obj;
}

function buildRoadRibbonGeometry(
  roads: readonly WorldRoadSegment[],
  sampleY: (wx: number, wz: number) => number,
): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  for (let r = 0; r < roads.length; r += 1) {
    const road = roads[r]!;
    const pts = road.points;
    if (pts.length < 2) continue;

    // Dense subdivision (<= 3.5 wu) so road ribbons hug ridges & valleys with zero clipping.
    const dense: Array<[number, number]> = [];
    for (let i = 0; i < pts.length; i += 1) {
      const cur = pts[i]!;
      dense.push([cur[0], cur[1]]);
      if (i + 1 < pts.length) {
        const nxt = pts[i + 1]!;
        const segLen = Math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]);
        const sub = Math.max(1, Math.ceil(segLen / 3.5));
        for (let k = 1; k < sub; k += 1) {
          const f = k / sub;
          dense.push([cur[0] + (nxt[0] - cur[0]) * f, cur[1] + (nxt[1] - cur[1]) * f]);
        }
      }
    }

    const halfW = road.widthWu * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accLen = 0;

    for (let i = 0; i < dense.length; i += 1) {
      const cur = dense[i]!;
      const prev = dense[Math.max(0, i - 1)]!;
      const next = dense[Math.min(dense.length - 1, i + 1)]!;
      if (i > 0) accLen += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      const tx = next[0] - prev[0];
      const tz = next[1] - prev[1];
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      const lx = cur[0] + nx * halfW;
      const lz = cur[1] + nz * halfW;
      const rx = cur[0] - nx * halfW;
      const rz = cur[1] - nz * halfW;
      const lift = road.tier === 'imperial_trade' ? 0.24 : road.tier === 'realm_road' ? 0.20 : 0.16;
      const yC = Math.max(0.28, sampleY(cur[0], cur[1])) + lift;
      const yL = Math.max(0.22, sampleY(lx, lz)) + lift * 0.85;
      const yR = Math.max(0.22, sampleY(rx, rz)) + lift * 0.85;

      positions.push(lx, yL, lz, cur[0], yC, cur[1], rx, yR, rz);
      const v = accLen / Math.max(3, road.widthWu * 2.0);
      uvs.push(0, v, 0.5, v, 1, v);
    }

    for (let i = 0; i + 1 < dense.length; i += 1) {
      const b0 = i * 3;
      const b1 = (i + 1) * 3;
      indices.push(b0, b1, b1 + 1, b0, b1 + 1, b0 + 1);
      indices.push(b0 + 1, b1 + 1, b1 + 2, b0 + 1, b1 + 2, b0 + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    parts.push(geo);
  }
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0]!;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function buildStoneBridgeUnitGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Arched stone deck segments (gentle camber across the river channel).
  const deckL = new THREE.BoxGeometry(0.36, 0.16, 1.0);
  deckL.translate(-0.33, 0.10, 0);
  parts.push(deckL);
  const deckC = new THREE.BoxGeometry(0.38, 0.18, 1.0);
  deckC.translate(0, 0.20, 0);
  parts.push(deckC);
  const deckR = new THREE.BoxGeometry(0.36, 0.16, 1.0);
  deckR.translate(0.33, 0.10, 0);
  parts.push(deckR);

  // Twin stone parapets along the deck sides.
  const parapetN = new THREE.BoxGeometry(1.02, 0.24, 0.14);
  parapetN.translate(0, 0.34, 0.44);
  parts.push(parapetN);
  const parapetS = new THREE.BoxGeometry(1.02, 0.24, 0.14);
  parapetS.translate(0, 0.34, -0.44);
  parts.push(parapetS);

  // Deep riverbank abutment piers extending well below deck into riverbed (never float).
  const pierW = new THREE.BoxGeometry(0.20, 5.2, 1.08);
  pierW.translate(-0.44, -2.55, 0);
  parts.push(pierW);
  const pierE = new THREE.BoxGeometry(0.20, 5.2, 1.08);
  pierE.translate(0.44, -2.55, 0);
  parts.push(pierE);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return new THREE.BoxGeometry(1.0, 0.3, 1.0);
  merged.computeVertexNormals();
  return merged;
}

function buildShrubUnitGeometry(): THREE.BufferGeometry {
  // Crossed angled leaf-card tufts (zero sphere/dodecahedron lollipop blobs).
  const parts: THREE.BufferGeometry[] = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  for (const ang of angles) {
    const plane = new THREE.PlaneGeometry(0.95, 0.62);
    plane.translate(0, 0.28, 0);
    plane.rotateY(ang);
    parts.push(plane);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return new THREE.PlaneGeometry(0.8, 0.6);
  merged.computeVertexNormals();
  return merged;
}

function buildFarmlandPatchMesh(
  patches: readonly WorldFarmlandPatch[],
  sampleY: (wx: number, wz: number) => number,
): THREE.Group | null {
  if (patches.length === 0) return null;
  const grp = new THREE.Group();
  grp.name = 'atlas3:terra-cona-farmlands';
  const unitGeo = new THREE.CircleGeometry(1, 16);
  unitGeo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  const inst = new THREE.InstancedMesh(unitGeo, mat, patches.length);
  inst.name = 'atlas3:terra-cona-farmland-patches';
  inst.receiveShadow = true;
  inst.castShadow = false;
  inst.renderOrder = 0;
  markOwned(inst, true, true);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const yawQ = new THREE.Quaternion();
  const tiltQ = new THREE.Quaternion();
  const eps = 2.5;
  for (let i = 0; i < patches.length; i += 1) {
    const p = patches[i]!;
    const gy = Math.max(0.28, sampleY(p.x, p.z)) + 0.12;
    const dx = (sampleY(p.x + eps, p.z) - sampleY(p.x - eps, p.z)) / (2 * eps);
    const dz = (sampleY(p.x, p.z + eps) - sampleY(p.x, p.z - eps)) / (2 * eps);
    normal.set(-dx, 1, -dz).normalize();
    tiltQ.setFromUnitVectors(up, normal);
    yawQ.setFromAxisAngle(up, -p.angleRad);
    dummy.position.set(p.x, gy, p.z);
    dummy.quaternion.copy(tiltQ).multiply(yawQ);
    dummy.scale.set(p.rx, 1, p.rz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    color.setHex(FARMLAND_COLORS[p.style]);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  grp.add(inst);
  return grp;
}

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

  if (visibleRoads.length === 0 && visibleBridges.length === 0 && visibleFarmlands.length === 0) {
    return null;
  }

  const group = new THREE.Group();
  group.name = 'atlas3:terra-cona-world-roads';

  // 1) Terrain-conforming sunlit sandy/cobble road ribbons grouped by tier (at most 3 draw calls).
  const needsCobble =
    visibleRoads.some((rd) => rd.tier === 'imperial_trade') || visibleBridges.length > 0;
  const cobbleSet = needsCobble ? input.pbrMapCache?.loadSet('cobble') : undefined;
  for (const tier of ['imperial_trade', 'realm_road', 'village_track'] as const) {
    const list = visibleRoads.filter((rd) => rd.tier === tier);
    if (list.length === 0) continue;
    const geo = buildRoadRibbonGeometry(list, input.sampleY);
    if (!geo) continue;
    const mat = new THREE.MeshStandardMaterial({
      color: ROAD_COLORS[tier],
      map: tier === 'imperial_trade' ? (cobbleSet?.diff ?? null) : null,
      roughness: 0.96,
      metalness: 0.0,
      transparent: tier !== 'imperial_trade',
      opacity: tier === 'imperial_trade' ? 1.0 : tier === 'realm_road' ? 0.65 : 0.55,
      depthWrite: tier === 'imperial_trade',
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = markOwned(new THREE.Mesh(geo, mat), true, true);
    mesh.name = `atlas3:terra-cona-roads:${tier}`;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  // 2) Instanced 3D stone arch bridges anchored cleanly to flanking riverbanks.
  const bridgeEntries: Array<{ b: WorldBridgePlacement; deckY: number }> = [];
  for (let i = 0; i < visibleBridges.length; i += 1) {
    const b = visibleBridges[i]!;
    const ux = Math.cos(b.angleRad);
    const uz = Math.sin(b.angleRad);
    const bankA = input.sampleY(b.x - ux * b.spanWu * 0.5, b.z - uz * b.spanWu * 0.5);
    const bankB = input.sampleY(b.x + ux * b.spanWu * 0.5, b.z + uz * b.spanWu * 0.5);
    const maxBank = Math.max(bankA, bankB);
    if (maxBank < 0.05) continue;
    const minBank = Math.max(0.25, Math.min(bankA, bankB));
    const deckY = Math.max(1.15, Math.min(maxBank, minBank + 2.2) + 0.15);
    bridgeEntries.push({ b, deckY });
  }
  if (bridgeEntries.length > 0) {
    const bridgeGeo = buildStoneBridgeUnitGeometry();
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0xa79f91,
      map: cobbleSet?.diff ?? null,
      roughness: 0.88,
      metalness: 0.02,
    });
    const inst = markOwned(new THREE.InstancedMesh(bridgeGeo, bridgeMat, bridgeEntries.length), true, true);
    inst.name = 'atlas3:terra-cona-river-bridges';
    inst.castShadow = input.presetId === 'high';
    inst.receiveShadow = true;
    inst.renderOrder = 3;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bridgeEntries.length; i += 1) {
      const { b, deckY } = bridgeEntries[i]!;
      dummy.position.set(b.x, deckY, b.z);
      dummy.rotation.set(0, -b.angleRad, 0);
      dummy.scale.set(b.spanWu, 1.15, b.widthWu);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // 3) Subtle terrain-tilted farmland aprons around capitals & medium towns.
  const farmGrp = buildFarmlandPatchMesh(visibleFarmlands, input.sampleY);
  if (farmGrp) group.add(farmGrp);

  return group.children.length > 0 ? group : null;
}

export function buildTerraConaShrubsMesh(
  shrubs: readonly WorldShrubScatterItem[],
  sampleY: (wx: number, wz: number) => number,
): THREE.InstancedMesh | null {
  if (shrubs.length === 0) return null;
  const geo = buildShrubUnitGeometry();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const inst = markOwned(new THREE.InstancedMesh(geo, mat, shrubs.length), true, true);
  inst.name = 'atlas3:terra-cona-edge-shrubs';
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.frustumCulled = true;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < shrubs.length; i += 1) {
    const s = shrubs[i]!;
    const gy = sampleY(s.x, s.z);
    dummy.position.set(s.x, gy - 0.03, s.z);
    dummy.rotation.set(0, (((i * 2654435761) >>> 0) % 360) * (Math.PI / 180), 0);
    dummy.scale.set(s.scale, s.variant === 'reed' ? s.scale * 1.45 : s.scale, s.scale);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setHex(SHRUB_COLORS[s.variant]);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

/** Disposes every InstancedMesh and every owned Mesh geometry/material under a forest group. */
export function disposeTerraConaForestGroup(group: THREE.Group | null): void {
  if (!group) return;
  group.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      if (obj.userData.ownsGeometry) obj.geometry.dispose();
      if (obj.userData.ownsMaterial) {
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
      obj.dispose();
    } else if (obj instanceof THREE.Mesh) {
      if (obj.userData.ownsGeometry) obj.geometry.dispose();
      if (obj.userData.ownsMaterial) {
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }
  });
}
