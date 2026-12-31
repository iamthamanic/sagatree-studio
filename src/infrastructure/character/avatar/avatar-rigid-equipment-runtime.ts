/**
 * avatar-rigid-equipment-runtime — attach/detach rigid GLBs to #6 anchors (#159).
 * Location: src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts
 *
 * Does not mutate Inventory. Fail-soft on missing anchor/asset. Stale loads discarded.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type {
  AvatarEquipmentVisual,
  RigidEquipmentAttachOp,
  SagaTreeHumanoidAnchorId,
} from '../../../domains/character/avatar';
import { planRigidEquipmentAttaches, resolveBuiltinEquipmentGlbUrl } from '../../../domains/character/avatar';
import type { AvatarRigAnalysisResult } from '../../../domains/character/avatar';
import { parseItemModel3dAssetKey } from '../../../domains/items/model3d-assets';
import { normalizeSafeUrl } from '../../../domains/character/use-cases/avatar-presets';
import { beginFaceMappingBaseFaceCaptureVisibility } from './face-mapping-base-face-capture-visibility';

const MAX_CACHED_GLBS = 8;

export type ResolveRigidEquipmentUrl = (assetKey: string) => string | null | Promise<string | null>;

export interface HeldWeaponHandState {
  readonly held: boolean;
  readonly gripRadiusM?: number;
}

export interface HeldWeaponState {
  readonly mainHand: HeldWeaponHandState;
  readonly offHand: HeldWeaponHandState;
}

export interface RigidEquipmentCallbacks {
  readonly onAttached?: (root: THREE.Object3D, assetUrl: string) => void;
  readonly onDetached?: (root: THREE.Object3D) => void;
  readonly onHeldWeaponsChange?: (state: HeldWeaponState) => void;
}

interface AttachedEntry {
  instanceId: string;
  cacheKey?: string;
  root: THREE.Object3D;
  hideTargets: THREE.Object3D[];
  generation: number;
}

function disposeObject3DGpuResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      skeletons.add(obj.skeleton);
    }
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        materials.add(mat);
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    }
  });
  for (const skel of skeletons) skel.dispose();
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

export class AvatarRigidEquipmentRuntime {
  private readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly attached = new Map<string, AttachedEntry>();
  private readonly cache = new Map<string, THREE.Object3D>();
  private readonly gripRadii = new Map<string, number>();
  private readonly assetUrls = new Map<string, string>();
  private readonly loadTokens = new Map<string, number>();
  private generation = 0;
  private avatarRoot: THREE.Object3D | null = null;
  private analysis: AvatarRigAnalysisResult | null = null;
  private resolveUrl: ResolveRigidEquipmentUrl;
  private readonly callbacks: RigidEquipmentCallbacks;
  private weaponsVisible = true;
  private disposed = false;

  constructor(
    resolveUrl: ResolveRigidEquipmentUrl = () => null,
    callbacks: RigidEquipmentCallbacks = {},
  ) {
    this.group.name = 'saga-rigid-equipment';
    this.resolveUrl = resolveUrl;
    this.callbacks = callbacks;
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  getGroup(): THREE.Group {
    return this.group;
  }

  /** Toggle visibility of `mainHand:` / `offHand:` weapons without mutating Inventory state. */
  setWeaponsVisible(visible: boolean): void {
    this.weaponsVisible = visible;
    for (const entry of this.attached.values()) {
      if (this.isWeaponInstance(entry.instanceId)) {
        entry.root.visible = visible;
      }
    }
    this.callbacks.onHeldWeaponsChange?.(this.getHeldWeaponState());
  }

  getWeaponsVisible(): boolean {
    return this.weaponsVisible;
  }

  getHeldWeaponState(): HeldWeaponState {
    if (!this.weaponsVisible) {
      return { mainHand: { held: false }, offHand: { held: false } };
    }
    let mainHand: HeldWeaponHandState = { held: false };
    let offHand: HeldWeaponHandState = { held: false };
    for (const [id, entry] of this.attached.entries()) {
      const radius = entry.cacheKey ? this.gripRadii.get(entry.cacheKey) : undefined;
      if (id.startsWith('mainHand:')) mainHand = { held: true, gripRadiusM: radius };
      else if (id.startsWith('offHand:')) offHand = { held: true, gripRadiusM: radius };
    }
    return { mainHand, offHand };
  }

  private isWeaponInstance(instanceId: string): boolean {
    return instanceId.startsWith('mainHand:') || instanceId.startsWith('offHand:');
  }

  /**
   * Temporarily hide attached rigid equipment and reveal hideTargets for MediaPipe capture.
   * Returns restore() — call in finally. Does not mutate visuals/traits/inventory.
   */
  beginFaceMappingBaseFaceCapture(): () => void {
    const hide: THREE.Object3D[] = [this.group];
    const reveal: THREE.Object3D[] = [];
    for (const entry of this.attached.values()) {
      hide.push(entry.root);
      for (const target of entry.hideTargets) {
        reveal.push(target);
      }
    }
    return beginFaceMappingBaseFaceCaptureVisibility({ hide, reveal });
  }

  /**
   * Test seam (#421): register a synthetic attached root without GLTF load.
   * Production Auto Mapping never calls this.
   */
  attachSyntheticForFaceMappingCaptureTest(params: {
    readonly instanceId: string;
    readonly root: THREE.Object3D;
    readonly hideTargets?: readonly THREE.Object3D[];
  }): void {
    this.detach(params.instanceId);
    this.attached.set(params.instanceId, {
      instanceId: params.instanceId,
      root: params.root,
      hideTargets: [...(params.hideTargets ?? [])],
      generation: this.generation,
    });
  }

  setUrlResolver(resolveUrl: ResolveRigidEquipmentUrl): void {
    this.resolveUrl = resolveUrl;
  }

  bindAvatar(root: THREE.Object3D | null, analysis: AvatarRigAnalysisResult | null): void {
    this.generation += 1;
    this.loadTokens.clear();
    this.clearAll(true);
    this.avatarRoot = root;
    this.analysis = analysis;
    if (root) {
      root.add(this.group);
    }
  }

  /**
   * Apply #158 visuals — only rigid+ready. Missing/incompatible skip silently.
   */
  async applyVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> {
    if (this.disposed) return;
    this.generation += 1;
    const generation = this.generation;

    const available = this.listAvailableAnchors();
    const previous = [...this.attached.keys()];
    const plan = planRigidEquipmentAttaches({
      visuals,
      previousInstanceIds: previous,
      generation,
      availableAnchors: available,
    });

    for (const instanceId of plan.detachInstanceIds) {
      this.detach(instanceId);
    }

    await Promise.all(plan.attach.map((op) => this.attachOp(op, generation)));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadTokens.clear();
    this.clearAll(true);
    for (const template of this.cache.values()) disposeObject3DGpuResources(template);
    this.cache.clear();
    this.assetUrls.clear();
    this.group.removeFromParent();
  }

  private listAvailableAnchors(): Set<SagaTreeHumanoidAnchorId> {
    const set = new Set<SagaTreeHumanoidAnchorId>();
    const anchors = this.analysis?.rig.anchors;
    if (!anchors) return set;
    for (const [key, name] of Object.entries(anchors)) {
      if (name) set.add(key as SagaTreeHumanoidAnchorId);
    }
    return set;
  }

  private findAnchorObject(anchor: SagaTreeHumanoidAnchorId): THREE.Object3D | null {
    if (!this.avatarRoot || !this.analysis) return null;
    const sourceName = this.analysis.rig.anchors[anchor];
    if (!sourceName) return null;
    let found: THREE.Object3D | null = null;
    this.avatarRoot.traverse((obj) => {
      if (found) return;
      if (obj.name === sourceName) found = obj;
    });
    return found;
  }

  private async attachOp(op: RigidEquipmentAttachOp, generation: number): Promise<void> {
    if (this.disposed || generation !== this.generation) return;
    if (!parseItemModel3dAssetKey(op.assetKey)) return;

    const token = (this.loadTokens.get(op.instanceId) ?? 0) + 1;
    this.loadTokens.set(op.instanceId, token);

    const anchorObj = this.findAnchorObject(op.anchor);
    if (!anchorObj) return;

    let template = this.cache.get(op.assetKey);
    let resolvedUrl = this.assetUrls.get(op.assetKey) ?? '';
    if (template) {
      // Refresh LRU order on cache hit
      this.cache.delete(op.assetKey);
      this.cache.set(op.assetKey, template);
    } else {
      const resolved = await this.resolveUrl(op.assetKey);
      const url = resolved && resolved.trim() ? resolved : resolveBuiltinEquipmentGlbUrl(op.assetKey);
      if (this.disposed || generation !== this.generation || this.loadTokens.get(op.instanceId) !== token) {
        return;
      }
      const safe = url ? normalizeSafeUrl(url) : undefined;
      if (!safe) return;
      resolvedUrl = safe;
      try {
        const gltf = await this.loader.loadAsync(safe);
        if (this.disposed || generation !== this.generation || this.loadTokens.get(op.instanceId) !== token) {
          disposeObject3DGpuResources(gltf.scene);
          return;
        }
        template = gltf.scene;
        const gripRadius = (
          (gltf.asset?.extras as { sagatree?: { gripAnchor?: { radiusM?: number } } } | undefined)
            ?.sagatree?.gripAnchor?.radiusM
        );
        if (typeof gripRadius === 'number' && Number.isFinite(gripRadius) && gripRadius > 0) {
          this.gripRadii.set(op.assetKey, gripRadius);
        }
        this.cache.set(op.assetKey, template);
        this.assetUrls.set(op.assetKey, safe);
        if (this.cache.size > MAX_CACHED_GLBS) {
          const liveKeys = new Set<string>();
          for (const entry of this.attached.values()) {
            if (entry.cacheKey) liveKeys.add(entry.cacheKey);
          }
          for (const [key, val] of [...this.cache.entries()]) {
            if (this.cache.size <= MAX_CACHED_GLBS) break;
            if (key === op.assetKey || liveKeys.has(key)) continue;
            this.cache.delete(key);
            this.assetUrls.delete(key);
            disposeObject3DGpuResources(val);
          }
        }
      } catch {
        return;
      }
    }

    if (this.disposed || generation !== this.generation || this.loadTokens.get(op.instanceId) !== token) {
      return;
    }

    this.detach(op.instanceId);

    const clone = template.clone(true);
    clone.name = `rigid-${op.instanceId}`;
    clone.position.set(op.position[0], op.position[1], op.position[2]);
    clone.rotation.set(op.rotationEuler[0], op.rotationEuler[1], op.rotationEuler[2], 'XYZ');
    clone.scale.set(op.scale[0], op.scale[1], op.scale[2]);
    if (this.isWeaponInstance(op.instanceId)) {
      clone.visible = this.weaponsVisible;
    }
    anchorObj.add(clone);

    const hideTargets = this.applyHideRegions(op.hideRegions);
    this.callbacks.onAttached?.(clone, resolvedUrl);
    this.attached.set(op.instanceId, {
      instanceId: op.instanceId,
      cacheKey: op.assetKey,
      root: clone,
      hideTargets,
      generation,
    });
    if (this.isWeaponInstance(op.instanceId)) {
      this.callbacks.onHeldWeaponsChange?.(this.getHeldWeaponState());
    }
  }

  private applyHideRegions(regions: readonly string[]): THREE.Object3D[] {
    if (!this.avatarRoot) return [];
    const targets: THREE.Object3D[] = [];
    const hints = regions.filter((r) => r !== 'none').map((r) => r.toLowerCase());
    if (hints.length === 0) return targets;

    this.avatarRoot.traverse((obj) => {
      const name = obj.name.toLowerCase();
      if (!hints.some((hint) => name.includes(hint))) return;
      if (!obj.visible) return;
      obj.visible = false;
      targets.push(obj);
    });
    return targets;
  }

  private detach(instanceId: string): void {
    const entry = this.attached.get(instanceId);
    if (!entry) return;
    this.callbacks.onDetached?.(entry.root);
    for (const target of entry.hideTargets) {
      target.visible = true;
    }
    entry.root.removeFromParent();
    // Do NOT dispose geometries/materials here: `.clone(true)` shares GPU buffers with `this.cache`.
    this.attached.delete(instanceId);
    if (this.isWeaponInstance(instanceId)) {
      this.callbacks.onHeldWeaponsChange?.(this.getHeldWeaponState());
    }
  }

  private clearAll(restoreHide: boolean): void {
    for (const id of [...this.attached.keys()]) {
      if (!restoreHide) {
        const entry = this.attached.get(id);
        if (entry) entry.hideTargets = [];
      }
      this.detach(id);
    }
  }
}
