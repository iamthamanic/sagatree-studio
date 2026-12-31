/**
 * atlas-three-terrain-brush — Live terrain-conforming 3D sculpting brush overlay.
 * Renders exact configured world-unit Radius, inner Stärke falloff ring, intensity fill disc,
 * and center mode/strength indicator (raise/lower 3D arrow, flatten plateau disc, smooth ripple).
 * Pre-allocated dynamic BufferGeometries: zero per-frame GPU buffer allocations.
 * Location: src/infrastructure/world/atlas-three/atlas-three-terrain-brush.ts
 */
import * as THREE from 'three';
import type { AtlasTerrainSculptMode } from '../../../domains/world/atlas';

export type AtlasThreeTerrainBrushSpec = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly strength: number;
  readonly mode: AtlasTerrainSculptMode;
  readonly active?: boolean;
  readonly sampleY?: (wx: number, wz: number) => number;
};

const SEGMENTS = 64;
const RING_VERTS = (SEGMENTS + 1) * 2;
const DISC_VERTS = SEGMENTS + 1;

const MODE_COLORS: Readonly<Record<AtlasTerrainSculptMode, number>> = {
  raise: 0x14b8a6,
  lower: 0xe06c4e,
  flatten: 0xdba038,
  smooth: 0x38bdf8,
};

function buildRingGeo(): {
  readonly geo: THREE.BufferGeometry;
  readonly pos: Float32Array;
} {
  const pos = new Float32Array(RING_VERTS * 3);
  const idx = new Uint16Array(SEGMENTS * 6);
  for (let i = 0; i < SEGMENTS; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    const o = i * 6;
    idx[o] = a;
    idx[o + 1] = b;
    idx[o + 2] = c;
    idx[o + 3] = b;
    idx[o + 4] = d;
    idx[o + 5] = c;
  }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geo, pos };
}

function buildDiscGeo(): {
  readonly geo: THREE.BufferGeometry;
  readonly pos: Float32Array;
} {
  const pos = new Float32Array(DISC_VERTS * 3);
  const idx = new Uint16Array(SEGMENTS * 3);
  for (let i = 0; i < SEGMENTS; i += 1) {
    const o = i * 3;
    idx[o] = 0;
    idx[o + 1] = i + 1;
    idx[o + 2] = i === SEGMENTS - 1 ? 1 : i + 2;
  }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geo, pos };
}

function writeTerrainRing(
  pos: Float32Array,
  geo: THREE.BufferGeometry,
  cx: number,
  cz: number,
  innerR: number,
  outerR: number,
  lift: number,
  sampleY: (x: number, z: number) => number,
): void {
  for (let i = 0; i <= SEGMENTS; i += 1) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const ix = cx + cos * innerR;
    const iz = cz + sin * innerR;
    const ox = cx + cos * outerR;
    const oz = cz + sin * outerR;
    const iy = sampleY(ix, iz) + lift;
    const oy = sampleY(ox, oz) + lift;
    const vi = i * 6;
    pos[vi] = ix;
    pos[vi + 1] = iy;
    pos[vi + 2] = iz;
    pos[vi + 3] = ox;
    pos[vi + 4] = oy;
    pos[vi + 5] = oz;
  }
  geo.attributes.position!.needsUpdate = true;
  geo.computeBoundingSphere();
}

function writeTerrainDisc(
  pos: Float32Array,
  geo: THREE.BufferGeometry,
  cx: number,
  cz: number,
  radius: number,
  lift: number,
  sampleY: (x: number, z: number) => number,
): void {
  pos[0] = cx;
  pos[1] = sampleY(cx, cz) + lift;
  pos[2] = cz;
  for (let i = 0; i < SEGMENTS; i += 1) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    const px = cx + Math.cos(a) * radius;
    const pz = cz + Math.sin(a) * radius;
    const o = (i + 1) * 3;
    pos[o] = px;
    pos[o + 1] = sampleY(px, pz) + lift;
    pos[o + 2] = pz;
  }
  geo.attributes.position!.needsUpdate = true;
  geo.computeBoundingSphere();
}

export class AtlasThreeTerrainBrushOverlay {
  readonly group = new THREE.Group();
  private readonly outerRingBuf = buildRingGeo();
  private readonly innerRingBuf = buildRingGeo();
  private readonly discBuf = buildDiscGeo();
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly innerRingMat: THREE.MeshBasicMaterial;
  private readonly discMat: THREE.MeshBasicMaterial;
  private readonly arrowGroup = new THREE.Group();
  private readonly shaftGeo: THREE.CylinderGeometry;
  private readonly headGeo: THREE.ConeGeometry;
  private readonly arrowMat: THREE.MeshBasicMaterial;
  private readonly shaftMesh: THREE.Mesh;
  private readonly headMesh: THREE.Mesh;
  private readonly levelPlateGeo: THREE.CylinderGeometry;
  private readonly levelPlateMat: THREE.MeshBasicMaterial;
  private readonly levelPlateMesh: THREE.Mesh;
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terrain-brush-overlay';
    this.group.visible = false;

    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
    });
    const outerMesh = new THREE.Mesh(this.outerRingBuf.geo, this.outerRingMat);
    outerMesh.renderOrder = 92;
    outerMesh.frustumCulled = false;

    this.innerRingMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      depthTest: false,
    });
    const innerMesh = new THREE.Mesh(this.innerRingBuf.geo, this.innerRingMat);
    innerMesh.renderOrder = 91;
    innerMesh.frustumCulled = false;

    this.discMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const discMesh = new THREE.Mesh(this.discBuf.geo, this.discMat);
    discMesh.renderOrder = 90;
    discMesh.frustumCulled = false;

    this.shaftGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 10);
    this.headGeo = new THREE.ConeGeometry(0.46, 1, 12);
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.raise,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: false,
    });
    this.shaftMesh = new THREE.Mesh(this.shaftGeo, this.arrowMat);
    this.headMesh = new THREE.Mesh(this.headGeo, this.arrowMat);
    this.arrowGroup.add(this.shaftMesh, this.headMesh);
    this.arrowGroup.renderOrder = 94;

    this.levelPlateGeo = new THREE.CylinderGeometry(1, 1, 0.18, 24);
    this.levelPlateMat = new THREE.MeshBasicMaterial({
      color: MODE_COLORS.flatten,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      depthTest: false,
    });
    this.levelPlateMesh = new THREE.Mesh(this.levelPlateGeo, this.levelPlateMat);
    this.levelPlateMesh.renderOrder = 93;

    this.group.add(discMesh, innerMesh, outerMesh, this.arrowGroup, this.levelPlateMesh);
  }

  update(
    spec: AtlasThreeTerrainBrushSpec | null,
    sampleY: (wx: number, wz: number) => number,
  ): void {
    if (this.disposed) return;
    if (!spec || !Number.isFinite(spec.x) || !Number.isFinite(spec.z) || spec.radius <= 0) {
      this.group.visible = false;
      return;
    }
    const r = Math.max(2, spec.radius);
    // UI slider `sculptStrength` spans 0.5..30.0 (presets: 1.5 / 6.0 / 22.0).
    const normStrength = Math.max(0.05, Math.min(1, spec.strength / 30));
    const color = MODE_COLORS[spec.mode] ?? MODE_COLORS.raise;
    const lift = Math.max(0.45, Math.min(1.8, r * 0.018));
    const outerThick = Math.max(0.6, Math.min(r * 0.075, 4.2));
    const innerR = r * (spec.mode === 'smooth' ? 0.52 : 0.22 + 0.5 * normStrength);
    const innerThick = Math.max(0.42, outerThick * 0.72);

    this.outerRingMat.color.setHex(color);
    this.outerRingMat.opacity = spec.active ? 1.0 : 0.9;
    this.innerRingMat.color.setHex(color);
    this.innerRingMat.opacity = spec.active ? 0.9 : 0.45 + 0.4 * normStrength;
    this.discMat.color.setHex(color);
    this.discMat.opacity = (spec.active ? 0.14 : 0.08) + 0.28 * normStrength;
    this.arrowMat.color.setHex(color);

    writeTerrainRing(
      this.outerRingBuf.pos, this.outerRingBuf.geo, spec.x, spec.z,
      Math.max(0.5, r - outerThick), r, lift, sampleY,
    );
    writeTerrainRing(
      this.innerRingBuf.pos, this.innerRingBuf.geo, spec.x, spec.z,
      Math.max(0.2, innerR - innerThick), innerR, lift + 0.08, sampleY,
    );
    writeTerrainDisc(
      this.discBuf.pos, this.discBuf.geo, spec.x, spec.z,
      r - outerThick * 0.5, lift * 0.65, sampleY,
    );

    const centerY = sampleY(spec.x, spec.z) + lift;
    if (spec.mode === 'raise' || spec.mode === 'lower') {
      const arrowH = Math.max(6, Math.min(48, r * 0.34)) * (0.45 + 1.15 * normStrength);
      const shaftH = arrowH * 0.62;
      const headH = arrowH * 0.38;
      const rad = Math.max(0.95, Math.min(4.8, r * 0.06));
      this.arrowGroup.visible = true;
      this.levelPlateMesh.visible = true;
      this.levelPlateMat.color.setHex(color);
      this.levelPlateMesh.position.set(spec.x, centerY + 0.12, spec.z);
      const baseR = Math.max(1.2, Math.min(6.0, r * 0.065));
      this.levelPlateMesh.scale.set(baseR, 1, baseR);
      this.arrowGroup.position.set(spec.x, centerY, spec.z);
      if (spec.mode === 'raise') {
        this.shaftMesh.scale.set(rad, shaftH, rad);
        this.shaftMesh.position.set(0, shaftH * 0.5, 0);
        this.headMesh.scale.set(rad * 1.45, headH, rad * 1.45);
        this.headMesh.position.set(0, shaftH + headH * 0.5, 0);
        this.headMesh.rotation.set(0, 0, 0);
      } else {
        this.shaftMesh.scale.set(rad, shaftH, rad);
        this.shaftMesh.position.set(0, headH + shaftH * 0.5 + 1.0, 0);
        this.headMesh.scale.set(rad * 1.45, headH, rad * 1.45);
        this.headMesh.position.set(0, headH * 0.5 + 1.0, 0);
        this.headMesh.rotation.set(Math.PI, 0, 0);
      }
    } else if (spec.mode === 'flatten') {
      const plateR = Math.max(1.8, Math.min(r * 0.32, 18)) * (0.6 + 0.5 * normStrength);
      this.arrowGroup.visible = false;
      this.levelPlateMesh.visible = true;
      this.levelPlateMat.color.setHex(color);
      this.levelPlateMesh.position.set(spec.x, centerY + 0.45, spec.z);
      this.levelPlateMesh.scale.set(plateR, 1, plateR);
    } else {
      this.arrowGroup.visible = false;
      this.levelPlateMesh.visible = false;
    }
    this.group.visible = true;
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.outerRingBuf.geo.dispose();
    this.innerRingBuf.geo.dispose();
    this.discBuf.geo.dispose();
    this.shaftGeo.dispose();
    this.headGeo.dispose();
    this.levelPlateGeo.dispose();
    this.outerRingMat.dispose();
    this.innerRingMat.dispose();
    this.discMat.dispose();
    this.arrowMat.dispose();
    this.levelPlateMat.dispose();
    this.group.clear();
  }
}
