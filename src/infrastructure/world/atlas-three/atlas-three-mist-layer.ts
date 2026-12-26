/**
 * atlas-three-mist-layer — Drifting ground-mist & volcanic ash haze cards (#1429 #10 & #25).
 * Location: src/infrastructure/world/atlas-three/atlas-three-mist-layer.ts
 *
 * Places soft horizontal/billboard atmospheric mist bands across Fontana wetlands,
 * canonical lakes, alpine mountain passes (Alpalan, Kulria), and Tomarak volcanic haze.
 */
import * as THREE from 'three';
import type { AtlasGraphicsPresetId } from '../../../domains/world/atlas';
import {
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_WORLD_SCALE,
  sampleTerraConaReliefElevation,
} from '../../../domains/world/auenwelt';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

type MistAnchor = {
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly scale: number;
  readonly speed: number;
  readonly phase: number;
  readonly isAsh: boolean;
};

function createSoftMistTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(232, 240, 246, 0.22)');
  g.addColorStop(0.42, 'rgba(218, 229, 238, 0.11)');
  g.addColorStop(1.0, 'rgba(218, 229, 238, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMistAnchors(): MistAnchor[] {
  const s = TERRA_CONA_WORLD_SCALE;
  const out: MistAnchor[] = [];
  const pushCluster = (cx: number, cz: number, count: number, spread: number, lift: number, scale: number, isAsh = false): void => {
    for (let i = 0; i < count; i += 1) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + cx * 0.03;
      const r = spread * (0.35 + ((i * 37) % 100) / 145);
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const wy = Math.max(0.2, sampleTerraConaReliefElevation(x, z));
      out.push({
        baseX: x,
        baseY: wy + lift + (i % 3) * 1.4,
        baseZ: z,
        scale: scale * (0.8 + ((i * 19) % 10) * 0.05),
        speed: 0.14 + (i % 4) * 0.04,
        phase: i * 1.37 + cz * 0.01,
        isAsh,
      });
    }
  };

  for (const lake of TERRA_CONA_CANONICAL_LAKES) {
    pushCluster(lake.cx, lake.cz, 5, lake.rx * 0.85, 2.8, 34 * s * 0.72);
  }
  // Fontana swamp basin
  pushCluster(390 * s, 610 * s, 6, 42 * s, 2.6, 38 * s * 0.72);
  // Alpalan & Kulria alpine mist
  pushCluster(195 * s, 230 * s, 5, 48 * s, 8.5, 42 * s * 0.72);
  pushCluster(760 * s, 680 * s, 4, 42 * s, 7.5, 38 * s * 0.72);
  // Tomarak volcanic ash plume
  pushCluster(670 * s, 362 * s, 7, 52 * s, 11.5, 46 * s * 0.75, true);
  // Fusai volcano haze
  pushCluster(900 * s, 370 * s, 3, 28 * s, 8.5, 30 * s * 0.72, true);
  return out;
}

export class AtlasThreeMistLayer {
  readonly group = new THREE.Group();
  private readonly anchors = buildMistAnchors();
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.PlaneGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.CanvasTexture | null;
  private readonly dummy = new THREE.Object3D();
  private disposed = false;

  constructor() {
    this.group.name = 'atlas3:terra-cona-mist-layer';
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    this.tex = createSoftMistTexture();
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.tex ?? undefined,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.anchors.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    const col = new THREE.Color();
    this.anchors.forEach((a, i) => {
      col.setHex(a.isAsh ? 0x625a55 : 0xdce8f0);
      this.mesh.setColorAt(i, col);
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.group.add(this.mesh);
  }

  sync(params: {
    readonly enabled: boolean;
    readonly political: boolean;
    readonly topDown: boolean;
    readonly presetId: AtlasGraphicsPresetId;
    readonly lightingMode: AtlasThreeLightingMode;
    readonly elapsedSec: number;
  }): void {
    if (this.disposed) return;
    const visible =
      params.enabled &&
      !params.political &&
      !params.topDown &&
      params.presetId !== 'lite';
    this.group.visible = visible;
    if (!visible) return;
    this.mat.opacity =
      params.lightingMode === 'night'
        ? 0.20
        : params.lightingMode === 'evening'
          ? 0.32
          : params.presetId === 'high'
            ? 0.32
            : 0.22;
    const t = params.elapsedSec;
    for (let i = 0; i < this.anchors.length; i += 1) {
      const a = this.anchors[i]!;
      const driftX = Math.sin(t * a.speed + a.phase) * 14;
      const driftZ = Math.cos(t * a.speed * 0.8 + a.phase) * 10;
      const liftY = a.isAsh ? ((t * 1.4 + a.phase * 4) % 10) : Math.sin(t * 0.3 + a.phase) * 0.9;
      this.dummy.position.set(a.baseX + driftX, a.baseY + liftY, a.baseZ + driftZ);
      this.dummy.rotation.set(0, a.phase + t * 0.02, 0);
      this.dummy.scale.set(a.scale * 1.25, 1, a.scale * 0.95);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.tex?.dispose();
  }
}
