/**
 * world-road-spline-preview — Reusable Solavis 3D spline-road live ghost preview,
 * snap guide lines, control-point handles, committed road decks/verges, instanced
 * alley trees, and water-crossing bridges (delegating bridges to `world-roads.ts`).
 * Location: src/infrastructure/solavis-engine/world-road-spline-preview.ts
 *
 * Domain-agnostic: zero imports from `src/domains/**` or `src/infrastructure/world/**`.
 * Pre-allocated dynamic buffers: zero per-frame GPU allocations during cursor drag.
 */
import * as THREE from 'three';
import {
  buildSolavisWorldRoadsGroup,
  disposeSolavisWorldRoadsGroup,
  type SolavisBridgePlacementInput,
} from './world-roads';

export type SolavisRoadGuideLine = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type SolavisRoadBridgeSpan = {
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
  readonly midX: number;
  readonly midZ: number;
  readonly rotRad: number;
  readonly spanWu: number;
  readonly deckY: number;
};

export type SolavisRoadVergeKind = 'none' | 'cobble' | 'green' | 'alley_trees';

export type SolavisRoadSplinePreviewSpec = {
  readonly previewPoints: readonly (readonly [number, number])[];
  readonly controlPoints: readonly (readonly [number, number])[];
  readonly guideLines: readonly SolavisRoadGuideLine[];
  readonly bridgeSpans: readonly SolavisRoadBridgeSpan[];
  readonly widthWu: number;
  readonly verge: SolavisRoadVergeKind;
  readonly hasSharpCornerWarning?: boolean;
  readonly sampleY?: (wx: number, wz: number) => number;
};

export type SolavisCommittedSplineRoadInput = {
  readonly id: string;
  readonly points: readonly (readonly [number, number])[];
  readonly widthWu: number;
  readonly verge: SolavisRoadVergeKind;
  readonly bridgeSpans?: readonly SolavisRoadBridgeSpan[];
};

export type SolavisAlleyTreeAssets = {
  readonly trunkGeo: THREE.BufferGeometry;
  readonly crownGeo: THREE.BufferGeometry;
  readonly trunkMat?: THREE.Material;
  readonly crownMat: THREE.Material;
};

const MAX_RIBBON_POINTS = 1024;
const MAX_GUIDE_SEGS = 24;
const MAX_HANDLES = 128;
const MAX_BRIDGE_BANDS = 24;

const PETROL_DRY = 0x097d92;
const GOLD_BRIDGE = 0xdba038;
const DANGER_SPIKE = 0xd44e4a;
const VERGE_COBBLE = 0xb9b09f;
const VERGE_GREEN = 0x5c8a47;
const ROAD_DECK_STONE = 0x7b7265;

function createDynamicRibbon(color: number, opacity: number, renderOrder: number): {
  readonly mesh: THREE.Mesh;
  readonly pos: Float32Array;
  readonly geo: THREE.BufferGeometry;
  readonly mat: THREE.MeshBasicMaterial;
} {
  const pos = new Float32Array(MAX_RIBBON_POINTS * 2 * 3);
  const idx = new Uint16Array((MAX_RIBBON_POINTS - 1) * 6);
  for (let i = 0; i < MAX_RIBBON_POINTS - 1; i += 1) {
    const a = i * 2;
    const o = i * 6;
    idx[o] = a;
    idx[o + 1] = a + 1;
    idx[o + 2] = a + 2;
    idx[o + 3] = a + 1;
    idx[o + 4] = a + 3;
    idx[o + 5] = a + 2;
  }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.setDrawRange(0, 0);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = renderOrder;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, pos, geo, mat };
}

function writeRibbon(
  target: { readonly mesh: THREE.Mesh; readonly pos: Float32Array; readonly geo: THREE.BufferGeometry },
  points: readonly (readonly [number, number])[],
  halfW: number,
  lift: number,
  sampleY: (wx: number, wz: number) => number,
): void {
  const count = Math.min(MAX_RIBBON_POINTS, points.length);
  if (count < 2) {
    target.geo.setDrawRange(0, 0);
    target.mesh.visible = false;
    return;
  }
  let lastNx = 0;
  let lastNz = 1;
  for (let i = 0; i < count; i += 1) {
    const prev = points[Math.max(0, i - 1)]!;
    const cur = points[i]!;
    const next = points[Math.min(count - 1, i + 1)]!;
    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const rawLen = Math.hypot(tx, tz);
    if (rawLen > 1e-4) {
      lastNx = -tz / rawLen;
      lastNz = tx / rawLen;
    }
    const lx = cur[0] + lastNx * halfW;
    const lz = cur[1] + lastNz * halfW;
    const rx = cur[0] - lastNx * halfW;
    const rz = cur[1] - lastNz * halfW;
    const base = i * 6;
    target.pos[base] = lx;
    target.pos[base + 1] = sampleY(lx, lz) + lift;
    target.pos[base + 2] = lz;
    target.pos[base + 3] = rx;
    target.pos[base + 4] = sampleY(rx, rz) + lift;
    target.pos[base + 5] = rz;
  }
  target.geo.attributes.position!.needsUpdate = true;
  target.geo.setDrawRange(0, (count - 1) * 6);
  target.geo.computeBoundingSphere();
  target.mesh.visible = true;
}

export class SolavisRoadSplinePreview {
  readonly group = new THREE.Group();
  private readonly roadRibbon = createDynamicRibbon(PETROL_DRY, 0.56, 20);
  private readonly vergeRibbon = createDynamicRibbon(VERGE_COBBLE, 0.3, 19);
  private readonly guidesGeo: THREE.BufferGeometry;
  private readonly guidesPos: Float32Array;
  private readonly guidesMat: THREE.LineBasicMaterial;
  private readonly guidesLine: THREE.LineSegments;
  private readonly handleGeo: THREE.CylinderGeometry;
  private readonly handleMat: THREE.MeshBasicMaterial;
  private readonly handles: THREE.InstancedMesh;
  private readonly bridgeGeo: THREE.BoxGeometry;
  private readonly bridgeMat: THREE.MeshBasicMaterial;
  private readonly bridgeBands: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.group.name = 'atlas3:road-spline-preview';
    this.group.visible = false;

    this.guidesPos = new Float32Array(MAX_GUIDE_SEGS * 2 * 3);
    this.guidesGeo = new THREE.BufferGeometry();
    const gAttr = new THREE.BufferAttribute(this.guidesPos, 3);
    gAttr.setUsage(THREE.DynamicDrawUsage);
    this.guidesGeo.setAttribute('position', gAttr);
    this.guidesGeo.setDrawRange(0, 0);
    this.guidesMat = new THREE.LineBasicMaterial({
      color: GOLD_BRIDGE,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.guidesLine = new THREE.LineSegments(this.guidesGeo, this.guidesMat);
    this.guidesLine.renderOrder = 22;
    this.guidesLine.frustumCulled = false;

    this.handleGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.28, 16);
    this.handleMat = new THREE.MeshBasicMaterial({ color: GOLD_BRIDGE, transparent: true, opacity: 0.94, depthWrite: false });
    this.handles = new THREE.InstancedMesh(this.handleGeo, this.handleMat, MAX_HANDLES);
    this.handles.renderOrder = 23;
    this.handles.frustumCulled = false;
    this.handles.count = 0;

    this.bridgeGeo = new THREE.BoxGeometry(1, 0.34, 1);
    this.bridgeMat = new THREE.MeshBasicMaterial({ color: GOLD_BRIDGE, transparent: true, opacity: 0.72, depthWrite: false });
    this.bridgeBands = new THREE.InstancedMesh(this.bridgeGeo, this.bridgeMat, MAX_BRIDGE_BANDS);
    this.bridgeBands.renderOrder = 21;
    this.bridgeBands.frustumCulled = false;
    this.bridgeBands.count = 0;

    this.group.add(
      this.vergeRibbon.mesh,
      this.roadRibbon.mesh,
      this.guidesLine,
      this.bridgeBands,
      this.handles,
    );
  }

  hide(): void {
    this.group.visible = false;
    this.roadRibbon.mesh.visible = false;
    this.vergeRibbon.mesh.visible = false;
    this.guidesGeo.setDrawRange(0, 0);
    this.handles.count = 0;
    this.bridgeBands.count = 0;
  }

  update(spec: SolavisRoadSplinePreviewSpec | null, fallbackSampleY: (wx: number, wz: number) => number): void {
    if (!spec || (spec.previewPoints.length < 2 && spec.controlPoints.length < 1 && spec.guideLines.length < 1)) {
      this.hide();
      return;
    }
    const sampleY = spec.sampleY ?? fallbackSampleY;
    const halfW = Math.max(1.2, spec.widthWu * 0.5);
    this.roadRibbon.mat.color.setHex(spec.hasSharpCornerWarning ? DANGER_SPIKE : PETROL_DRY);
    writeRibbon(this.roadRibbon, spec.previewPoints, halfW, 0.55, sampleY);

    if (spec.verge !== 'none' && spec.previewPoints.length >= 2) {
      this.vergeRibbon.mat.color.setHex(spec.verge === 'cobble' ? VERGE_COBBLE : VERGE_GREEN);
      writeRibbon(this.vergeRibbon, spec.previewPoints, halfW + 1.8, 0.4, sampleY);
    } else {
      this.vergeRibbon.geo.setDrawRange(0, 0);
      this.vergeRibbon.mesh.visible = false;
    }

    const gCount = Math.min(MAX_GUIDE_SEGS, spec.guideLines.length);
    for (let i = 0; i < gCount; i += 1) {
      const g = spec.guideLines[i]!;
      const o = i * 6;
      this.guidesPos[o] = g.x1;
      this.guidesPos[o + 1] = sampleY(g.x1, g.y1) + 0.85;
      this.guidesPos[o + 2] = g.y1;
      this.guidesPos[o + 3] = g.x2;
      this.guidesPos[o + 4] = sampleY(g.x2, g.y2) + 0.85;
      this.guidesPos[o + 5] = g.y2;
    }
    this.guidesGeo.attributes.position!.needsUpdate = true;
    this.guidesGeo.setDrawRange(0, gCount * 2);
    this.guidesGeo.computeBoundingSphere();
    this.guidesLine.visible = gCount > 0;

    const hCount = Math.min(MAX_HANDLES, spec.controlPoints.length);
    for (let i = 0; i < hCount; i += 1) {
      const cp = spec.controlPoints[i]!;
      const rScale = Math.max(0.85, Math.min(2.2, spec.widthWu * 0.14));
      this.dummy.position.set(cp[0], sampleY(cp[0], cp[1]) + 0.75, cp[1]);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(rScale, 1, rScale);
      this.dummy.updateMatrix();
      this.handles.setMatrixAt(i, this.dummy.matrix);
    }
    this.handles.count = hCount;
    this.handles.instanceMatrix.needsUpdate = true;
    this.handles.visible = hCount > 0;

    const bCount = Math.min(MAX_BRIDGE_BANDS, spec.bridgeSpans.length);
    for (let i = 0; i < bCount; i += 1) {
      const bs = spec.bridgeSpans[i]!;
      this.dummy.position.set(bs.midX, bs.deckY + 0.45, bs.midZ);
      this.dummy.rotation.set(0, -bs.rotRad, 0);
      this.dummy.scale.set(Math.max(1.2, bs.spanWu), 1, Math.max(2.4, spec.widthWu + 1.2));
      this.dummy.updateMatrix();
      this.bridgeBands.setMatrixAt(i, this.dummy.matrix);
    }
    this.bridgeBands.count = bCount;
    this.bridgeBands.instanceMatrix.needsUpdate = true;
    this.bridgeBands.visible = bCount > 0;

    this.group.visible = true;
  }

  dispose(): void {
    this.roadRibbon.geo.dispose();
    this.roadRibbon.mat.dispose();
    this.vergeRibbon.geo.dispose();
    this.vergeRibbon.mat.dispose();
    this.guidesGeo.dispose();
    this.guidesMat.dispose();
    this.handleGeo.dispose();
    this.handleMat.dispose();
    this.handles.dispose();
    this.bridgeGeo.dispose();
    this.bridgeMat.dispose();
    this.bridgeBands.dispose();
  }
}

function createStaticRibbonMesh(
  points: readonly (readonly [number, number])[],
  halfW: number,
  lift: number,
  color: number,
  opacity: number,
  sampleY: (wx: number, wz: number) => number,
): THREE.Mesh | null {
  if (points.length < 2) return null;
  const count = points.length;
  const pos = new Float32Array(count * 2 * 3);
  const idx = new Uint32Array((count - 1) * 6);
  let lastNx = 0;
  let lastNz = 1;
  for (let i = 0; i < count; i += 1) {
    const prev = points[Math.max(0, i - 1)]!;
    const cur = points[i]!;
    const next = points[Math.min(count - 1, i + 1)]!;
    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const rawLen = Math.hypot(tx, tz);
    if (rawLen > 1e-4) {
      lastNx = -tz / rawLen;
      lastNz = tx / rawLen;
    }
    const lx = cur[0] + lastNx * halfW;
    const lz = cur[1] + lastNz * halfW;
    const rx = cur[0] - lastNx * halfW;
    const rz = cur[1] - lastNz * halfW;
    const base = i * 6;
    pos[base] = lx;
    pos[base + 1] = sampleY(lx, lz) + lift;
    pos[base + 2] = lz;
    pos[base + 3] = rx;
    pos[base + 4] = sampleY(rx, rz) + lift;
    pos[base + 5] = rz;
    if (i < count - 1) {
      const a = i * 2;
      const o = i * 6;
      idx[o] = a;
      idx[o + 1] = a + 1;
      idx[o + 2] = a + 2;
      idx[o + 3] = a + 1;
      idx[o + 4] = a + 3;
      idx[o + 5] = a + 2;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.userData.ownsGeometry = true;
  mesh.userData.ownsMaterial = true;
  return mesh;
}

export function buildSolavisCommittedSplineRoadsGroup(input: {
  readonly roads: readonly SolavisCommittedSplineRoadInput[];
  readonly sampleY: (wx: number, wz: number) => number;
  readonly waterLevel: number;
  readonly castShadows: boolean;
  readonly enableAlleyTrees: boolean;
  readonly createAlleyTreeAssets?: () => SolavisAlleyTreeAssets;
  readonly cobbleTexture?: THREE.Texture | null;
  readonly groupName?: string;
}): THREE.Group | null {
  const validRoads = input.roads.filter((r) => r.points.length >= 2);
  if (validRoads.length === 0) return null;

  const group = new THREE.Group();
  group.name = input.groupName ?? 'solavis:committed-spline-roads';

  const solavisBridges: SolavisBridgePlacementInput[] = [];
  const treePositions: Array<{ x: number; y: number; z: number; s: number }> = [];
  const perRoadTreeCap = Math.max(12, Math.floor(180 / Math.max(1, validRoads.length)));

  for (const r of validRoads) {
    const halfW = Math.max(1.2, r.widthWu * 0.5);
    if (r.verge !== 'none') {
      const vergeColor = r.verge === 'cobble' ? VERGE_COBBLE : VERGE_GREEN;
      const mesh = createStaticRibbonMesh(
        r.points,
        halfW + (r.verge === 'alley_trees' ? 3.2 : 1.6),
        0.26,
        vergeColor,
        r.verge === 'cobble' ? 0.78 : 0.68,
        input.sampleY,
      );
      if (mesh) {
        mesh.name = `atlas3:spline-verge:${r.id}`;
        group.add(mesh);
      }
    }
    const deck = createStaticRibbonMesh(r.points, halfW, 0.36, ROAD_DECK_STONE, 0.94, input.sampleY);
    if (deck) {
      deck.renderOrder = 3;
      deck.name = `atlas3:spline-deck:${r.id}`;
      group.add(deck);
    }

    if (r.verge === 'alley_trees' && input.enableAlleyTrees && input.createAlleyTreeAssets) {
      let acc = 0;
      let roadTrees = 0;
      const spacing = Math.max(14, r.widthWu * 1.6);
      for (let i = 1; i < r.points.length && roadTrees < perRoadTreeCap; i += 1) {
        const a = r.points[i - 1]!;
        const b = r.points[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        acc += len;
        if (acc >= spacing) {
          acc -= spacing;
          const nx = -(b[1] - a[1]) / (len || 1);
          const nz = (b[0] - a[0]) / (len || 1);
          for (const side of [-1, 1]) {
            const tx = b[0] + nx * side * (halfW + 2.6);
            const tz = b[1] + nz * side * (halfW + 2.6);
            const ty = input.sampleY(tx, tz);
            if (ty > input.waterLevel + 0.12 && treePositions.length < 180 && roadTrees < perRoadTreeCap) {
              treePositions.push({ x: tx, y: ty, z: tz, s: 0.85 + ((treePositions.length * 17) % 5) * 0.08 });
              roadTrees += 1;
            }
          }
        }
      }
    }

    for (const bs of r.bridgeSpans ?? []) {
      const my = input.sampleY(bs.midX, bs.midZ);
      const ey = input.sampleY(bs.startX, bs.startZ);
      const xy = input.sampleY(bs.endX, bs.endZ);
      if (my < input.waterLevel - 0.02 && ey > input.waterLevel + 0.1 && xy > input.waterLevel + 0.1) {
        solavisBridges.push({
          x: bs.midX,
          z: bs.midZ,
          angleRad: bs.rotRad,
          spanWu: bs.spanWu,
          widthWu: Math.max(2.6, r.widthWu + 0.8),
        });
      }
    }
  }

  if (treePositions.length > 0 && input.createAlleyTreeAssets) {
    const assets = input.createAlleyTreeAssets();
    const trunkMat = assets.trunkMat ?? new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.92, envMapIntensity: 0.55 });
    const trunks = new THREE.InstancedMesh(assets.trunkGeo, trunkMat, treePositions.length);
    const crowns = new THREE.InstancedMesh(assets.crownGeo, assets.crownMat, treePositions.length);
    trunks.userData.ownsGeometry = trunks.userData.ownsMaterial = true;
    crowns.userData.ownsGeometry = crowns.userData.ownsMaterial = true;
    trunks.castShadow = crowns.castShadow = input.castShadows;
    trunks.receiveShadow = crowns.receiveShadow = true;
    const dummy = new THREE.Object3D();
    treePositions.forEach((tp, i) => {
      dummy.position.set(tp.x, tp.y - 0.08, tp.z);
      dummy.rotation.set(0, i * 1.13, 0);
      dummy.scale.setScalar(tp.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    group.add(trunks, crowns);
  }

  if (solavisBridges.length > 0) {
    const bridgeGroup = buildSolavisWorldRoadsGroup({
      roads: [],
      bridges: solavisBridges,
      farmlands: [],
      castBridgeShadows: input.castShadows,
      sampleY: input.sampleY,
      cobbleTexture: input.cobbleTexture ?? null,
      groupName: 'atlas3:spline-road-solavis-bridges',
    });
    if (bridgeGroup) {
      bridgeGroup.userData.isSolavisRoadsGroup = true;
      group.add(bridgeGroup);
    }
  }

  return group.children.length > 0 ? group : null;
}

export function disposeSolavisCommittedSplineRoadsGroup(group: THREE.Group | null): void {
  if (!group) return;
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof THREE.Group && child.userData.isSolavisRoadsGroup) {
      disposeSolavisWorldRoadsGroup(child);
      continue;
    }
    if (child instanceof THREE.InstancedMesh) {
      if (child.userData.ownsGeometry) child.geometry.dispose();
      if (child.userData.ownsMaterial) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) m.dispose();
      }
      child.dispose();
      continue;
    }
    if (child instanceof THREE.Mesh) {
      if (child.userData.ownsGeometry) child.geometry.dispose();
      if (child.userData.ownsMaterial) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) m.dispose();
      }
    }
  }
}
