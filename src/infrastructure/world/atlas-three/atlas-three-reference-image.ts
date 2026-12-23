/**
 * atlas-three-reference-image — Non-pickable 3D reference map image underlay (#1238).
 * Location: src/infrastructure/world/atlas-three/atlas-three-reference-image.ts
 *
 * Strictly non-canonical (`authority: 'reference_non_canonical'`):
 * - Hidden in `isTopDown` synthetic satellite views.
 * - Never participates in raycasting / picking (`raycast = () => undefined`).
 * - Clean GPU disposal of geometry, material, and texture on hide, URL change, context loss, or dispose.
 */
import * as THREE from 'three';
import {
  shouldRenderReferenceImageLayer,
  type AtlasReferenceImageLayer,
} from '../../../domains/world/atlas';

export type AtlasThreeReferenceImageSyncInput = {
  readonly layer: AtlasReferenceImageLayer | null | undefined;
  readonly resolvedUrl: string | null;
  readonly isPlayerView: boolean;
  readonly isSatelliteTopDown: boolean;
};

export class AtlasThreeReferenceImageLayer {
  readonly group = new THREE.Group();
  private readonly loader = new THREE.TextureLoader();
  private readonly onReady: (() => void) | undefined;
  private mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private texture: THREE.Texture | null = null;
  private loadedUrl: string | null = null;
  private loadingUrl: string | null = null;
  private failedUrl: string | null = null;
  private latestLayer: AtlasReferenceImageLayer | null = null;
  private loadSeq = 0;
  private contextLost = false;
  private disposed = false;
  private disposedCount = 0;
  private maxAnisotropy = 1;

  constructor(options?: { readonly onReady?: () => void; readonly maxAnisotropy?: number }) {
    this.group.name = 'atlas3:reference-image-non-canonical';
    this.onReady = options?.onReady;
    this.maxAnisotropy = Math.max(1, Math.min(8, options?.maxAnisotropy ?? 1));
    this.loader.setCrossOrigin('use-credentials');
  }

  getDisposedCount(): number {
    return this.disposedCount;
  }

  private clearMesh(): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
      this.disposedCount += 1;
    }
    if (this.texture) {
      this.texture.dispose();
      this.texture = null;
      this.loadedUrl = null;
      this.disposedCount += 1;
    }
  }

  sync(input: AtlasThreeReferenceImageSyncInput): void {
    if (this.disposed) return;
    const visible = shouldRenderReferenceImageLayer({
      layer: input.layer,
      isPlayerView: input.isPlayerView,
      isSatelliteTopDown: input.isSatelliteTopDown,
    });
    if (!visible || !input.layer || !input.resolvedUrl) {
      this.group.visible = false;
      this.loadSeq += 1;
      this.loadingUrl = null;
      this.latestLayer = null;
      this.clearMesh();
      return;
    }

    const layer = input.layer;
    const url = input.resolvedUrl;
    this.latestLayer = layer;
    this.group.visible = true;

    if (this.contextLost) return;

    if (this.loadedUrl === url && this.texture) {
      this.applyTransform(layer, this.texture);
      return;
    }
    // Avoid infinite retry storms on permanently failing / 403 / 404 URLs.
    if (this.failedUrl === url) {
      return;
    }
    if (this.loadingUrl === url) {
      return;
    }

    // URL changed: clear previous texture so texture A is never stretched with B's transform.
    this.failedUrl = null;
    this.clearMesh();
    this.loadSeq += 1;
    const seq = this.loadSeq;
    this.loadingUrl = url;
    this.loader.load(
      url,
      (tex) => {
        if (this.disposed || this.contextLost || seq !== this.loadSeq) {
          tex.dispose();
          return;
        }
        this.loadingUrl = null;
        this.failedUrl = null;
        this.clearMesh();
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAnisotropy;
        tex.needsUpdate = true;
        this.texture = tex;
        this.loadedUrl = url;
        this.applyTransform(this.latestLayer ?? layer, tex);
        this.onReady?.();
      },
      undefined,
      () => {
        if (seq === this.loadSeq) {
          this.loadingUrl = null;
          this.failedUrl = url;
          this.clearMesh();
        }
      },
    );
  }

  private applyTransform(layer: AtlasReferenceImageLayer, tex: THREE.Texture | null): void {
    if (!this.mesh) {
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'atlas3:reference-image-plane';
      mesh.renderOrder = -2;
      mesh.raycast = () => undefined; // Strictly non-pickable reference layer.
      this.mesh = mesh;
      this.group.add(mesh);
    } else if (tex && this.mesh.material.map !== tex) {
      this.mesh.material.map = tex;
      this.mesh.material.needsUpdate = true;
    }

    const img = tex?.image as { width?: number; height?: number } | undefined;
    const aspect =
      img && typeof img.width === 'number' && typeof img.height === 'number' && img.height > 0
        ? img.width / img.height
        : 1;
    const baseSize = 600 * layer.scale;
    const width = aspect >= 1 ? baseSize : baseSize * aspect;
    const depth = aspect >= 1 ? baseSize / aspect : baseSize;

    this.mesh.position.set(layer.x, 0.05, layer.y);
    this.mesh.rotation.set(0, -(layer.rotationDeg * Math.PI) / 180, 0);
    this.mesh.scale.set(width, 1, depth);
    this.mesh.material.opacity = layer.opacity;
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.loadSeq += 1;
    this.loadingUrl = null;
    this.failedUrl = null;
    this.clearMesh();
  }

  handleContextRestored(): void {
    this.contextLost = false;
    this.failedUrl = null;
  }

  dispose(): void {
    this.disposed = true;
    this.loadSeq += 1;
    this.loadingUrl = null;
    this.failedUrl = null;
    this.latestLayer = null;
    this.clearMesh();
  }
}
