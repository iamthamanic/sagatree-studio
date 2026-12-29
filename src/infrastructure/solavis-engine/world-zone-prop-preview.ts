/**
 * world-zone-prop-preview — Reusable Solavis 3D live ghost preview for district zones
 * (polygon/road-strip outline + parcel rects), street-prop placement ring, and committed
 * street-prop meshes (lantern, fountain, bench, market_stall, roadside_tree, hedge).
 * Location: src/infrastructure/solavis-engine/world-zone-prop-preview.ts
 *
 * Domain-agnostic: zero imports from `src/domains/**` or `src/infrastructure/world/**`.
 * Pre-allocated dynamic buffers: zero per-frame GPU allocations during cursor drag.
 */
import * as THREE from 'three';

export type SolavisStreetPropKind =
  | 'lantern'
  | 'fountain'
  | 'bench'
  | 'market_stall'
  | 'roadside_tree'
  | 'hedge';

export type SolavisZonePreviewLot = {
  readonly x: number;
  readonly z: number;
  readonly rotationRad: number;
  readonly widthWu: number;
  readonly depthWu: number;
  readonly valid: boolean;
};

export type SolavisZonePropPreviewSpec = {
  readonly zoneOutlinePoints?: readonly (readonly [number, number])[];
  readonly zoneClosed?: boolean;
  readonly zoneLots?: readonly SolavisZonePreviewLot[];
  readonly propMarker?: {
    readonly x: number;
    readonly z: number;
    readonly radiusWu: number;
    readonly valid: boolean;
  } | null;
  readonly sampleY?: (wx: number, wz: number) => number;
};

export type SolavisCommittedStreetPropInput = {
  readonly id: string;
  readonly kind: SolavisStreetPropKind;
  readonly x: number;
  readonly z: number;
  readonly angleDeg: number;
  readonly size: number;
};

export type SolavisPropTreeAssets = {
  readonly trunkGeo: THREE.BufferGeometry;
  readonly crownGeo: THREE.BufferGeometry;
  readonly trunkMat?: THREE.Material;
  readonly crownMat: THREE.Material;
};

const MAX_OUTLINE_PTS = 128;
const MAX_ZONE_LOT_QUADS = 64;
const PETROL_VALID = 0x097d92;
const GOLD_ACCENT = 0xdba038;
const DANGER_INVALID = 0xd44e4a;

/** Pre-allocated live preview rig for district zone planning & street-prop placement. */
export class SolavisZonePropPreview {
  readonly group = new THREE.Group();
  private readonly outlinePos = new Float32Array(MAX_OUTLINE_PTS * 3);
  private readonly outlineGeo = new THREE.BufferGeometry();
  private readonly outlineMat: THREE.LineBasicMaterial;
  private readonly outlineLine: THREE.Line;
  private readonly lotGeo: THREE.PlaneGeometry;
  private readonly lotMat: THREE.MeshBasicMaterial;
  private readonly lotMesh: THREE.InstancedMesh;
  private readonly markerGeo: THREE.RingGeometry;
  private readonly markerMat: THREE.MeshBasicMaterial;
  private readonly markerMesh: THREE.Mesh;
  private readonly dummy = new THREE.Object3D();
  private readonly colorValid = new THREE.Color(PETROL_VALID);
  private readonly colorInvalid = new THREE.Color(DANGER_INVALID);
  private disposed = false;

  constructor() {
    this.group.name = 'solavis:zone-prop-preview';
    this.group.visible = false;

    const attr = new THREE.BufferAttribute(this.outlinePos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    this.outlineGeo.setAttribute('position', attr);
    this.outlineGeo.setDrawRange(0, 0);
    this.outlineMat = new THREE.LineBasicMaterial({
      color: GOLD_ACCENT,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.outlineLine = new THREE.Line(this.outlineGeo, this.outlineMat);
    this.outlineLine.renderOrder = 32;
    this.outlineLine.frustumCulled = false;

    this.lotGeo = new THREE.PlaneGeometry(1, 1);
    this.lotGeo.rotateX(-Math.PI / 2);
    this.lotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    this.lotMesh = new THREE.InstancedMesh(this.lotGeo, this.lotMat, MAX_ZONE_LOT_QUADS);
    this.lotMesh.count = 0;
    this.lotMesh.renderOrder = 30;
    this.lotMesh.frustumCulled = false;
    this.lotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.markerGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    this.markerGeo.rotateX(-Math.PI / 2);
    this.markerMat = new THREE.MeshBasicMaterial({
      color: PETROL_VALID,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.markerMesh = new THREE.Mesh(this.markerGeo, this.markerMat);
    this.markerMesh.renderOrder = 33;
    this.markerMesh.visible = false;

    this.group.add(this.lotMesh, this.outlineLine, this.markerMesh);
  }

  update(spec: SolavisZonePropPreviewSpec, sampleY: (wx: number, wz: number) => number): void {
    if (this.disposed) return;
    const pts = spec.zoneOutlinePoints ?? [];
    const lots = spec.zoneLots ?? [];
    const marker = spec.propMarker ?? null;

    if (pts.length === 0 && lots.length === 0 && !marker) {
      this.hide();
      return;
    }
    this.group.visible = true;

    const wantClose = spec.zoneClosed === true && pts.length >= 3;
    const rawCount = Math.min(MAX_OUTLINE_PTS - (wantClose ? 1 : 0), pts.length);
    let outCount = 0;
    for (let i = 0; i < rawCount; i += 1) {
      const [px, pz] = pts[i]!;
      const o = outCount * 3;
      this.outlinePos[o] = px;
      this.outlinePos[o + 1] = sampleY(px, pz) + 0.55;
      this.outlinePos[o + 2] = pz;
      outCount += 1;
    }
    if (wantClose && rawCount >= 3) {
      const [px, pz] = pts[0]!;
      const o = outCount * 3;
      this.outlinePos[o] = px;
      this.outlinePos[o + 1] = sampleY(px, pz) + 0.55;
      this.outlinePos[o + 2] = pz;
      outCount += 1;
    }
    this.outlineGeo.attributes.position!.needsUpdate = true;
    this.outlineGeo.setDrawRange(0, outCount >= 2 ? outCount : 0);
    this.outlineLine.visible = outCount >= 2;
    if (outCount >= 2) this.outlineGeo.computeBoundingSphere();

    const lotCount = Math.min(MAX_ZONE_LOT_QUADS, lots.length);
    this.lotMesh.count = lotCount;
    for (let i = 0; i < lotCount; i += 1) {
      const lot = lots[i]!;
      this.dummy.position.set(lot.x, sampleY(lot.x, lot.z) + 0.42, lot.z);
      this.dummy.rotation.set(0, lot.rotationRad, 0);
      this.dummy.scale.set(Math.max(1.2, lot.widthWu), 1, Math.max(1.2, lot.depthWu));
      this.dummy.updateMatrix();
      this.lotMesh.setMatrixAt(i, this.dummy.matrix);
      this.lotMesh.setColorAt(i, lot.valid ? this.colorValid : this.colorInvalid);
    }
    this.lotMesh.visible = lotCount > 0;
    if (lotCount > 0) {
      this.lotMesh.instanceMatrix.needsUpdate = true;
      if (this.lotMesh.instanceColor) this.lotMesh.instanceColor.needsUpdate = true;
      this.lotMesh.computeBoundingSphere();
    }

    if (marker) {
      const r = Math.max(0.8, marker.radiusWu);
      this.markerMesh.position.set(marker.x, sampleY(marker.x, marker.z) + 0.52, marker.z);
      this.markerMesh.scale.set(r, 1, r);
      this.markerMat.color.setHex(marker.valid ? PETROL_VALID : DANGER_INVALID);
      this.markerMesh.visible = true;
    } else {
      this.markerMesh.visible = false;
    }
  }

  hide(): void {
    this.group.visible = false;
    this.outlineLine.visible = false;
    this.lotMesh.visible = false;
    this.lotMesh.count = 0;
    this.markerMesh.visible = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hide();
    this.outlineGeo.dispose();
    this.outlineMat.dispose();
    this.lotGeo.dispose();
    this.lotMat.dispose();
    this.lotMesh.dispose();
    this.markerGeo.dispose();
    this.markerMat.dispose();
    this.group.clear();
  }
}

function addInstancedPropBatch(
  group: THREE.Group,
  name: string,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: readonly SolavisCommittedStreetPropInput[],
  sampleY: (wx: number, wz: number) => number,
  configure: (dummy: THREE.Object3D, item: SolavisCommittedStreetPropInput, groundY: number) => void,
  opts?: { readonly castShadow?: boolean; readonly ownsGeo?: boolean; readonly ownsMat?: boolean },
): void {
  if (items.length === 0) {
    if (opts?.ownsGeo) geo.dispose();
    if (opts?.ownsMat) mat.dispose();
    return;
  }
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = name;
  mesh.castShadow = opts?.castShadow === true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = true;
  mesh.userData.ownsGeometry = opts?.ownsGeo !== false;
  mesh.userData.ownsMaterial = opts?.ownsMat !== false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]!;
    configure(dummy, it, sampleY(it.x, it.z));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  group.add(mesh);
}

/** Build instanced 3D street-prop meshes for all 6 prop kinds (real nature-kit foliage for trees/hedges). */
export function buildSolavisCommittedStreetPropsGroup(input: {
  readonly props: readonly SolavisCommittedStreetPropInput[];
  readonly sampleY: (wx: number, wz: number) => number;
  readonly castShadows?: boolean;
  readonly isNight?: boolean;
  readonly createTreeAssets?: () => SolavisPropTreeAssets | null;
  readonly groupName?: string;
}): THREE.Group | null {
  if (input.props.length === 0) return null;
  const group = new THREE.Group();
  group.name = input.groupName ?? 'solavis:committed-street-props';
  const cs = input.castShadows === true;
  const night = input.isNight === true;

  const byKind = (k: SolavisStreetPropKind) => input.props.filter((p) => p.kind === k);
  const lanterns = byKind('lantern');
  const fountains = byKind('fountain');
  const benches = byKind('bench');
  const stalls = byKind('market_stall');
  const trees = byKind('roadside_tree');
  const hedges = byKind('hedge');
  const deg = Math.PI / 180;

  if (lanterns.length > 0) {
    const postGeo = new THREE.CylinderGeometry(0.08, 0.14, 3.2, 6);
    postGeo.translate(0, 1.6, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.55, metalness: 0.72 });
    addInstancedPropBatch(group, 'solavis:prop:lantern-post', postGeo, postMat, lanterns, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.6, it.size / 1.4);
      d.position.set(it.x, gy - 0.15, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
    }, { castShadow: cs });
    const globeGeo = new THREE.OctahedronGeometry(0.26, 0);
    globeGeo.translate(0, 3.25, 0);
    const globeMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: new THREE.Color(night ? 0xffb347 : 0xe59d3a),
      emissiveIntensity: night ? 2.4 : 0.65,
      roughness: 0.25,
      metalness: 0.05,
    });
    addInstancedPropBatch(group, 'solavis:prop:lantern-globe', globeGeo, globeMat, lanterns, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.6, it.size / 1.4);
      d.position.set(it.x, gy - 0.15, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
    });
  }

  if (fountains.length > 0) {
    const basinGeo = new THREE.CylinderGeometry(1.55, 1.32, 0.85, 12);
    basinGeo.translate(0, 0.42, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xa6a095, roughness: 0.86, metalness: 0.04 });
    addInstancedPropBatch(group, 'solavis:prop:fountain-basin', basinGeo, stoneMat, fountains, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.55, it.size / 3.4);
      d.position.set(it.x, gy - 0.18, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
    }, { castShadow: cs });
    const waterGeo = new THREE.CircleGeometry(1.22, 12);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.translate(0, 0.78, 0);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x2a889c, roughness: 0.14, metalness: 0.15 });
    addInstancedPropBatch(group, 'solavis:prop:fountain-water', waterGeo, waterMat, fountains, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.55, it.size / 3.4);
      d.position.set(it.x, gy - 0.18, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
    });
  }

  if (benches.length > 0) {
    const benchGeo = new THREE.BoxGeometry(1.85, 0.45, 0.62);
    benchGeo.translate(0, 0.46, 0);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4f32, roughness: 0.84, metalness: 0.03 });
    addInstancedPropBatch(group, 'solavis:prop:bench', benchGeo, woodMat, benches, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.6, it.size / 2.0);
      d.position.set(it.x, gy - 0.08, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
    }, { castShadow: cs });
  }

  if (stalls.length > 0) {
    const tableGeo = new THREE.BoxGeometry(2.8, 0.95, 1.5);
    tableGeo.translate(0, 0.48, 0);
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x7c5836, roughness: 0.85, metalness: 0.02 });
    addInstancedPropBatch(group, 'solavis:prop:stall-base', tableGeo, tableMat, stalls, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.6, it.size / 3.6);
      d.position.set(it.x, gy - 0.12, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
    }, { castShadow: cs });
    const canopyGeo = new THREE.ConeGeometry(2.05, 0.95, 4);
    canopyGeo.rotateY(Math.PI / 4);
    canopyGeo.translate(0, 2.35, 0);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xc88a3a, roughness: 0.9, metalness: 0.0 });
    addInstancedPropBatch(group, 'solavis:prop:stall-canopy', canopyGeo, canopyMat, stalls, input.sampleY, (d, it, gy) => {
      const s = Math.max(0.6, it.size / 3.6);
      d.position.set(it.x, gy - 0.12, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.set(s * 1.15, s, s * 0.72);
    }, { castShadow: cs });
  }

  if ((trees.length > 0 || hedges.length > 0) && input.createTreeAssets) {
    const assets = input.createTreeAssets();
    if (assets) {
      const trunkMat = assets.trunkMat ?? new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.92, metalness: 0.0 });
      const ownsTrunkMat = !assets.trunkMat;
      if (trees.length > 0) {
        addInstancedPropBatch(group, 'solavis:prop:tree-trunk', assets.trunkGeo, trunkMat, trees, input.sampleY, (d, it, gy) => {
          const s = Math.max(0.5, it.size / 3.2) * 0.9;
          d.position.set(it.x, gy - 0.12, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
        }, { castShadow: cs, ownsGeo: true, ownsMat: ownsTrunkMat });
        addInstancedPropBatch(group, 'solavis:prop:tree-crown', assets.crownGeo, assets.crownMat, trees, input.sampleY, (d, it, gy) => {
          const s = Math.max(0.5, it.size / 3.2) * 0.9;
          d.position.set(it.x, gy - 0.12, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.setScalar(s);
        }, { castShadow: cs, ownsGeo: true, ownsMat: true });
      }
      if (hedges.length > 0) {
        const hedgeCrownGeo = assets.crownGeo.clone();
        hedgeCrownGeo.translate(0, -1.65, 0);
        // Share original material when trees also exist so custom wind-sway/SSS shaders stay intact (avoid Material.clone()).
        addInstancedPropBatch(group, 'solavis:prop:hedge', hedgeCrownGeo, assets.crownMat, hedges, input.sampleY, (d, it, gy) => {
          const s = Math.max(0.45, it.size / 2.2) * 0.52;
          d.position.set(it.x, gy - 0.05, it.z); d.rotation.set(0, it.angleDeg * deg, 0); d.scale.set(s * 1.45, s * 0.48, s * 0.72);
        }, { castShadow: cs, ownsGeo: true, ownsMat: trees.length === 0 });
        if (trees.length === 0) {
          assets.trunkGeo.dispose();
          assets.crownGeo.dispose();
          if (ownsTrunkMat) trunkMat.dispose();
        }
      }
    }
  }

  return group.children.length > 0 ? group : null;
}

export function disposeSolavisCommittedStreetPropsGroup(group: THREE.Group | null): void {
  if (!group) return;
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof THREE.Group) {
      disposeSolavisCommittedStreetPropsGroup(child);
    } else if (child instanceof THREE.InstancedMesh) {
      if (child.userData.ownsGeometry !== false) child.geometry.dispose();
      if (child.userData.ownsMaterial !== false) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) m.dispose();
      }
      child.dispose();
    }
  }
}
