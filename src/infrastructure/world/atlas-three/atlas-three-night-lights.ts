/**
 * atlas-three-night-lights — HDR warm lantern/window glow & volcanic caldera embers (#1429 #23 & #11).
 * Location: src/infrastructure/world/atlas-three/atlas-three-night-lights.ts
 *
 * Uses `toneMapped: false` HDR emissive colors so selective UnrealBloomPass (`threshold ~0.86-0.96`)
 * makes capital windows, harbor lanterns, and Tomarak volcanic embers glow warmly in evening/night.
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  TERRA_CONA_REALMS,
  TERRA_CONA_WORLD_SCALE,
  findNearestTerraConaDryLand,
  sampleTerraConaReliefElevation,
  terraConaMapX,
  terraConaMapZ,
} from '../../../domains/world/terra-cona';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

type GlowNode = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly phase: number;
  readonly isEmber: boolean;
};

function createGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(255, 245, 210, 1.0)');
  g.addColorStop(0.35, 'rgba(255, 195, 105, 0.72)');
  g.addColorStop(1.0, 'rgba(255, 140, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGlowNodes(): GlowNode[] {
  const nodes: GlowNode[] = [];
  for (const r of TERRA_CONA_REALMS) {
    const dry = findNearestTerraConaDryLand(r.capitalX, r.capitalY);
    const cx = dry.x;
    const cz = dry.z;
    const rad = r.cityRadiusWu;
    const count = 18;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + r.id * 0.41;
      const dist = rad * (0.18 + ((i * 29) % 100) / 135);
      const lx = cx + Math.cos(a) * dist;
      const lz = cz + Math.sin(a) * dist;
      const ly = Math.max(0.4, sampleTerraConaReliefElevation(lx, lz)) + 2.2 + (i % 3) * 0.9;
      nodes.push({
        x: lx,
        y: ly,
        z: lz,
        scale: 1.55 + (i % 4) * 0.55,
        phase: i * 1.13 + r.id * 0.7,
        isEmber: false,
      });
    }
  }
  // Tomarak & Fusai volcanic caldera embers
  const s = TERRA_CONA_WORLD_SCALE;
  const volcs: readonly (readonly [number, number, number])[] = [
    [terraConaMapX(670), terraConaMapZ(362), 10],
    [FUSAI_VOLCANO_CENTER_X, FUSAI_VOLCANO_CENTER_Z, 5],
  ];
  for (const [vx, vz, count] of volcs) {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const dist = 4 + (i % 4) * 9 * s;
      const ex = vx + Math.cos(a) * dist;
      const ez = vz + Math.sin(a) * dist;
      const ey = Math.max(12, sampleTerraConaReliefElevation(ex, ez)) + 1.8;
      nodes.push({
        x: ex,
        y: ey,
        z: ez,
        scale: 3.6 + (i % 3) * 1.4,
        phase: i * 0.9,
        isEmber: true,
      });
    }
  }
  return nodes;
}

export class AtlasThreeNightLightsLayer {
  readonly group = new THREE.Group();
  private readonly nodes = buildGlowNodes();
  private readonly cityMesh: THREE.InstancedMesh;
  private readonly emberMesh: THREE.InstancedMesh;
  private readonly geo: THREE.PlaneGeometry;
  private readonly cityMat: THREE.MeshBasicMaterial;
  private readonly emberMat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.CanvasTexture | null;
  private readonly dummy = new THREE.Object3D();
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-night-lights';
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    this.tex = createGlowTexture();
    this.cityMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 1.35, 0.55),
      map: this.tex ?? undefined,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.emberMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.5, 0.58, 0.16),
      map: this.tex ?? undefined,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const cityNodes = this.nodes.filter((n) => !n.isEmber);
    const emberNodes = this.nodes.filter((n) => n.isEmber);
    this.cityMesh = new THREE.InstancedMesh(this.geo, this.cityMat, Math.max(1, cityNodes.length));
    this.emberMesh = new THREE.InstancedMesh(this.geo, this.emberMat, Math.max(1, emberNodes.length));
    this.cityMesh.frustumCulled = false;
    this.emberMesh.frustumCulled = false;
    this.cityMesh.renderOrder = 7;
    this.emberMesh.renderOrder = 7;
    cityNodes.forEach((n, i) => {
      this.dummy.position.set(n.x, n.y, n.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(n.scale);
      this.dummy.updateMatrix();
      this.cityMesh.setMatrixAt(i, this.dummy.matrix);
    });
    emberNodes.forEach((n, i) => {
      this.dummy.position.set(n.x, n.y, n.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(n.scale);
      this.dummy.updateMatrix();
      this.emberMesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.cityMesh.instanceMatrix.needsUpdate = true;
    this.emberMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.cityMesh, this.emberMesh);
  }

  sync(params: {
    readonly enabled: boolean;
    readonly political: boolean;
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly elapsedSec: number;
  }): void {
    if (this.disposed) return;
    const visible = params.enabled && !params.political && params.presetId !== 'lite';
    this.group.visible = visible;
    if (!visible) return;
    const pulse = 0.88 + 0.12 * Math.sin(params.elapsedSec * 2.1);
    if (params.lightingMode === 'night') {
      this.cityMat.opacity = 0.92 * pulse;
      this.emberMat.opacity = 0.95 * pulse;
    } else if (params.lightingMode === 'evening') {
      this.cityMat.opacity = 0.56 * pulse;
      this.emberMat.opacity = 0.68 * pulse;
    } else {
      this.cityMat.opacity = 0.0;
      this.emberMat.opacity = 0.28 * pulse;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cityMesh.dispose();
    this.emberMesh.dispose();
    this.geo.dispose();
    this.cityMat.dispose();
    this.emberMat.dispose();
    this.tex?.dispose();
  }
}
