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
  FUSAI_VOLCANO_CENTER_X,
  FUSAI_VOLCANO_CENTER_Z,
  FUSAI_VOLCANO_RIM_RADIUS,
  TERRA_CONA_CANONICAL_LAKES,
  TERRA_CONA_WORLD_SCALE,
  sampleTerraConaReliefElevation,
  terraConaMapX,
  terraConaMapZ,
} from '../../../domains/world/terra-cona';
import { detectPrefersReducedMotion } from '../../solavis-engine';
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
  g.addColorStop(0.0, 'rgba(206, 222, 232, 0.12)');
  g.addColorStop(0.46, 'rgba(196, 212, 224, 0.05)');
  g.addColorStop(1.0, 'rgba(196, 212, 224, 0.0)');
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
    // Keep Mora See (east/south-east of Palier) to subtle wisps so it never creates a white fog blob
    const count = lake.id === 'geo-mora-see' ? 3 : 4;
    const scale = lake.id === 'geo-mora-see' ? 24 * s * 0.65 : 28 * s * 0.68;
    pushCluster(lake.cx, lake.cz, count, lake.rx * 0.85, 2.6, scale);
  }
  // Fontana wetland wisps (de-duplicated against Mora See to avoid stacked opaque cards)
  pushCluster(terraConaMapX(390), terraConaMapZ(610), 3, 46 * s, 2.4, 24 * s * 0.65);
  // Alpalan & Kulria alpine mist
  pushCluster(terraConaMapX(195), terraConaMapZ(225), 4, 48 * s, 8.5, 34 * s * 0.68);
  pushCluster(terraConaMapX(692), terraConaMapZ(665), 3, 42 * s, 7.5, 30 * s * 0.68);
  // Tomarak volcanic ash plume
  pushCluster(terraConaMapX(670), terraConaMapZ(362), 6, 52 * s, 11.5, 42 * s * 0.72, true);
  // Fusai volcano caldera smoke rising cleanly above the actual carved rim height
  const fusaiRimY = sampleTerraConaReliefElevation(
    FUSAI_VOLCANO_CENTER_X + FUSAI_VOLCANO_RIM_RADIUS,
    FUSAI_VOLCANO_CENTER_Z,
  );
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const r = 3.2 + (i % 2) * 3.0;
    out.push({
      baseX: FUSAI_VOLCANO_CENTER_X + Math.cos(a) * r,
      baseY: fusaiRimY + 2.2 + (i % 3) * 1.4,
      baseZ: FUSAI_VOLCANO_CENTER_Z + Math.sin(a) * r,
      scale: (20 + (i % 2) * 5) * s * 0.65,
      speed: 0.14 + (i % 3) * 0.04,
      phase: i * 1.57,
      isAsh: true,
    });
  }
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
      opacity: 0.19,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.anchors.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    const col = new THREE.Color();
    this.anchors.forEach((a, i) => {
      col.setHex(a.isAsh ? 0x5c544f : 0xb8ccd8);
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
    readonly fogPreset?: 'none' | 'mist' | 'dense';
    readonly hazeFade?: number;
    readonly reducedMotion?: boolean;
  }): void {
    if (this.disposed) return;
    const hazeFade =
      params.hazeFade === undefined
        ? 1
        : Number.isFinite(params.hazeFade)
          ? Math.max(0, Math.min(1, params.hazeFade))
          : 0;
    const visible =
      params.enabled &&
      !params.political &&
      !params.topDown &&
      params.presetId !== 'lite' &&
      hazeFade > 0.005;
    this.group.visible = visible;
    if (!visible) return;
    const valleyMistBoost =
      params.fogPreset === 'dense' ? 1.45 : params.fogPreset === 'mist' ? 1.25 : 1.0;
    const baseOpacity =
      params.lightingMode === 'night'
        ? 0.12
        : params.lightingMode === 'evening'
          ? 0.19
          : params.presetId === 'high'
            ? 0.19
            : 0.13;
    this.mat.opacity = baseOpacity * valleyMistBoost * hazeFade;
    const reduced = params.reducedMotion ?? detectPrefersReducedMotion();
    const t = reduced ? 0 : params.elapsedSec;
    for (let i = 0; i < this.anchors.length; i += 1) {
      const a = this.anchors[i]!;
      const driftX = Math.sin(t * a.speed + a.phase) * 14;
      const driftZ = Math.cos(t * a.speed * 0.8 + a.phase) * 10;
      const liftY = a.isAsh ? Math.sin(t * 0.35 + a.phase) * 2.2 : Math.sin(t * 0.3 + a.phase) * 0.9;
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
    this.group.remove(this.mesh);
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.tex?.dispose();
  }
}
