/**
 * avatar-modular-traits-runtime — CC-03 live modular CC0-1.0 hair, beard, outfit,
 * armor (including Inventory v2 equipped armor), head-props & cyberware manager.
 * Location: src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { AvatarFaceTriangleStateV1, AvatarHornStyleV1, AvatarTraitGroupId, AvatarViewportOutfitMode, EquipmentHideRegion } from '../../../domains/character/avatar';
import { isLegacyHornEarsTraitId, resolveFacePresetTargetWeights } from '../../../domains/character/avatar';
import { applyHornStyleToSlot, attachHornPivotToClone, disposeHornClonedMaterials, prepareHornCloneMaterials } from './avatar-horn-style-runtime';
import { applyFacePresetWeightsToMesh } from './character-studio-model-helpers';
import {
  resolveModularHornAssetSpec,
  resolveModularTraitAssetSpec,
  resolveModularTraitGlbUrl,
  type ModularAssetLayerKind,
  type ModularBodyVariant,
  type ModularTraitAssetSpec,
} from './trait-asset-allowlist';

const MAX_CACHE_ENTRIES = 16;

type MorphSnapshot = {
  body: Readonly<Record<string, number>>;
  face: Readonly<Record<string, number>>;
  age?: number; heightMeters?: number;
};

interface MountedSlot {
  slotKey: string;
  assetUrl: string;
  layerKind: ModularAssetLayerKind;
  isClothingOrArmor: boolean;
  hideRegions: readonly EquipmentHideRegion[];
  root: THREE.Object3D;
}

interface BodyMaskData {
  mesh: THREE.SkinnedMesh;
  originalIndex: THREE.BufferAttribute;
  triRegions: Uint8Array;
  cachedIndices: Map<number, THREE.BufferAttribute>;
}

const REGION_BITS: Record<string, number> = {
  torso: 1,
  arms: 2,
  legs: 4,
  feet: 8,
};

function isExcludedSubtreeName(name: string): boolean {
  return (
    name.startsWith('cc03-') ||
    name.startsWith('skinned-') ||
    name.startsWith('rigid-') ||
    name === 'saga-skinned-wearables' ||
    name === 'saga-rigid-equipment'
  );
}

function isInsideExcludedSubtree(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (isExcludedSubtreeName(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

function regionForBoneName(name: string): number {
  const n = name.toLowerCase();
  if (n.includes('foot') || n.includes('toes')) return REGION_BITS.feet;
  if (n.includes('upperleg') || n.includes('lowerleg') || n.includes('thigh') || n.includes('calf')) {
    return REGION_BITS.legs;
  }
  if (
    n.includes('hand') ||
    n.includes('thumb') ||
    n.includes('index') ||
    n.includes('middle') ||
    n.includes('ring') ||
    n.includes('little')
  ) {
    return 0;
  }
  if (n.includes('upperarm') || n.includes('lowerarm') || n.includes('arm')) return REGION_BITS.arms;
  if (n.includes('head') || n.includes('neck') || n.includes('eye')) return 0;
  if (
    n.includes('hips') ||
    n.includes('spine') ||
    n.includes('chest') ||
    n.includes('shoulder') ||
    n.includes('pelvis') ||
    n.includes('clavicle')
  ) {
    return REGION_BITS.torso;
  }
  return 0;
}

function disposeObject3DGpu(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      skeletons.add(obj.skeleton);
    }
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) geometries.add(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      materials.add(mat);
      for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
        if (value instanceof THREE.Texture) {
          textures.add(value);
        }
      }
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms && typeof uniforms === 'object') {
        for (const u of Object.values(uniforms)) {
          if (u?.value instanceof THREE.Texture) textures.add(u.value);
        }
      }
    }
  });
  for (const s of skeletons) s.dispose();
  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}

function disposeCloneSkeletons(root: THREE.Object3D): void {
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) skeletons.add(obj.skeleton);
  });
  for (const s of skeletons) s.dispose();
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

async function fetchGlbArrayBuffer(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const res = await fetch(url, { method: 'GET', credentials: 'same-origin', signal });
  if (signal.aborted) {
    void res.body?.cancel().catch(() => undefined);
    throw new DOMException('Aborted', 'AbortError');
  }
  if (!res.ok) {
    void res.body?.cancel().catch(() => undefined);
    throw new Error(`HTTP ${res.status}`);
  }
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    void res.body?.cancel().catch(() => undefined);
    throw new Error('Ungültiges Dateiformat (HTML statt GLB)');
  }
  const buf = await res.arrayBuffer();
  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (buf.byteLength < 12) {
    throw new Error('Ungültiges Dateiformat (GLB zu kurz)');
  }
  const magic = new DataView(buf).getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error('Ungültiges Dateiformat (kein glTF-Header)');
  }
  return buf;
}

export type ModularTraitLoadStateEvent =
  | { groupId: AvatarTraitGroupId; status: 'idle'; traitId?: string }
  | { groupId: AvatarTraitGroupId; status: 'loading'; traitId: string }
  | { groupId: AvatarTraitGroupId; status: 'error'; traitId: string; message: string };

const MODULAR_TRAIT_GROUP_IDS: readonly AvatarTraitGroupId[] = [
  'hair',
  'ears',
  'clothing',
  'accessory',
];

function slotKeyToTraitGroupId(slotKey: string): AvatarTraitGroupId | null {
  if (slotKey === 'inv-armor') return 'clothing';
  if (slotKey === 'horns') return 'ears';
  if (slotKey === 'beard' || slotKey === 'eyebrows') return 'hair';
  return slotKey === 'hair' || slotKey === 'ears' || slotKey === 'clothing' || slotKey === 'accessory' ? slotKey : null;
}

type SlotLoadEntry =
  | { status: 'loading'; traitId: string }
  | { status: 'error'; traitId: string; message: string };

export interface ModularTraitsRuntimeCallbacks {
  onHairRootMounted?: (root: THREE.Object3D) => void;
  onHairRootUnmounted?: (root: THREE.Object3D) => void;
  onSlotMounted?: (root: THREE.Object3D, layerKind: ModularAssetLayerKind, assetUrl?: string) => void;
  onSlotUnmounted?: (root: THREE.Object3D, layerKind: ModularAssetLayerKind) => void;
  onSlotLoadStateChange?: (event: ModularTraitLoadStateEvent) => void;
  onToggleableOutfitsChanged?: (hasOutfits: boolean) => void;
}

export class AvatarModularTraitsRuntime {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, THREE.Object3D>();
  private readonly inFlight = new Map<string, Promise<THREE.Object3D>>();
  private readonly mounted = new Map<string, MountedSlot>();
  private readonly activeDesiredUrls = new Map<string, string>();
  private readonly failedUrls = new Map<string, string>();
  private readonly slotAbortControllers = new Map<string, AbortController>();
  private readonly slotLoadEntries = new Map<string, SlotLoadEntry>();
  private readonly lastEmittedGroupStatus = new Map<AvatarTraitGroupId, 'idle' | 'loading' | 'error'>();
  private readonly callbacks: ModularTraitsRuntimeCallbacks;
  private avatarRoot: THREE.Object3D | null = null;
  private hostSkeleton: THREE.Skeleton | null = null;
  private hostBonesByName = new Map<string, THREE.Bone>();
  private bodyMaskData: BodyMaskData | null = null;
  private underwearMeshes: THREE.Object3D[] = [];
  private bodyVariant: ModularBodyVariant = 'masculine';
  private outfitMode: AvatarViewportOutfitMode = 'armor';
  private captureDepth = 0;
  private generation = 0;
  private lastMorph: MorphSnapshot = { body: {}, face: {}, age: 0 };
  private lastSpeciesId: string | null = null; private lastHornStyle?: AvatarHornStyleV1; private lastFaceTriangle?: AvatarFaceTriangleStateV1;
  private lastMaskBits = -1;
  private disposed = false;

  constructor(callbacks: ModularTraitsRuntimeCallbacks = {}) {
    this.callbacks = callbacks;
    this.loader.crossOrigin = 'anonymous';
    // Shared module-level MeshoptDecoder WASM singleton — never dispose it per runtime.
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  bindAvatar(root: THREE.Object3D | null, bodyVariant: ModularBodyVariant): void {
    this.unbind();
    this.avatarRoot = root;
    this.bodyVariant = bodyVariant;
    if (!root) return;

    this.hostSkeleton = this.findHostSkeleton(root);
    this.hostBonesByName = new Map<string, THREE.Bone>();
    if (this.hostSkeleton) {
      for (const bone of this.hostSkeleton.bones) {
        this.hostBonesByName.set(bone.name, bone);
      }
    }
    root.traverse((obj) => {
      if (isInsideExcludedSubtree(obj)) return;
      if (obj instanceof THREE.Bone && obj.name && !this.hostBonesByName.has(obj.name)) {
        this.hostBonesByName.set(obj.name, obj);
      }
    });

    this.underwearMeshes = [];
    let bodyMesh: THREE.SkinnedMesh | null = null;
    root.traverse((obj) => {
      if (isInsideExcludedSubtree(obj) || !(obj instanceof THREE.Mesh)) return;
      const lower = obj.name.toLowerCase();
      if (lower.includes('underwear')) {
        this.underwearMeshes.push(obj);
      } else if (!bodyMesh && obj instanceof THREE.SkinnedMesh && lower.includes('body_base')) {
        const matName = Array.isArray(obj.material) ? '' : (obj.material?.name ?? '').toLowerCase();
        if (!matName || matName === 'skin' || matName.startsWith('skin ')) {
          bodyMesh = obj;
        }
      }
    });
    if (bodyMesh) {
      this.bodyMaskData = this.buildBodyMaskData(bodyMesh);
    }
  }

  unbind(): void {
    this.generation += 1;
    for (const ac of this.slotAbortControllers.values()) {
      ac.abort();
    }
    this.slotAbortControllers.clear();
    this.restoreBodyAndUnderwear();
    for (const slot of this.mounted.values()) {
      this.removeMountedSlot(slot);
    }
    this.mounted.clear();
    this.activeDesiredUrls.clear();
    this.failedUrls.clear();
    this.slotLoadEntries.clear();
    if (this.bodyMaskData) {
      for (const attr of this.bodyMaskData.cachedIndices.values()) {
        // Detach before GC; Three.js releases geometry's active index via VRMUtils.deepDispose.
        attr.needsUpdate = false;
      }
      this.bodyMaskData.cachedIndices.clear();
      this.bodyMaskData = null;
    }
    this.underwearMeshes = [];
    this.hostSkeleton = null;
    this.hostBonesByName.clear();
    this.avatarRoot = null;
    this.lastMorph = { body: {}, face: {}, age: 0 };
    this.lastSpeciesId = null; this.lastFaceTriangle = undefined;
    this.lastMaskBits = -1; this.lastHornStyle = undefined;
    this.captureDepth = 0;
    if (!this.disposed) {
      this.emitAllIdle();
    }
  }

  /** Clear cached desired/failed URLs for a trait group so the next sync re-attempts loading. */
  clearSlotDesiredUrl(groupId: AvatarTraitGroupId): void {
    const keys = groupId === 'clothing' ? [groupId, 'inv-armor'] : groupId === 'hair' ? [groupId, 'beard', 'eyebrows'] : [groupId];
    for (const key of keys) {
      this.slotAbortControllers.get(key)?.abort();
      this.slotAbortControllers.delete(key);
      this.activeDesiredUrls.delete(key);
      this.failedUrls.delete(key);
      this.slotLoadEntries.delete(key);
    }
    this.emitGroupStatus(groupId);
  }

  private setSlotEntry(slotKey: string, entry: SlotLoadEntry | null): void {
    if (entry) this.slotLoadEntries.set(slotKey, entry);
    else this.slotLoadEntries.delete(slotKey);
    const groupId = slotKeyToTraitGroupId(slotKey);
    if (groupId) this.emitGroupStatus(groupId);
  }

  private emitGroupStatus(groupId: AvatarTraitGroupId): void {
    if (this.disposed) return;
    const keys = groupId === 'clothing' ? ['inv-armor', 'clothing'] : groupId === 'hair' ? ['hair', 'beard', 'eyebrows'] : [groupId];
    let errorEntry: { status: 'error'; traitId: string; message: string } | null = null;
    let loadingEntry: { status: 'loading'; traitId: string } | null = null;
    for (const key of keys) {
      const entry = this.slotLoadEntries.get(key);
      if (!entry) continue;
      if (entry.status === 'error' && !errorEntry) errorEntry = entry;
      if (entry.status === 'loading' && !loadingEntry) loadingEntry = entry;
    }
    if (errorEntry) {
      this.lastEmittedGroupStatus.set(groupId, 'error');
      this.callbacks.onSlotLoadStateChange?.({ groupId, ...errorEntry });
    } else if (loadingEntry) {
      this.lastEmittedGroupStatus.set(groupId, 'loading');
      this.callbacks.onSlotLoadStateChange?.({ groupId, ...loadingEntry });
    } else if (this.lastEmittedGroupStatus.get(groupId) !== 'idle') {
      this.lastEmittedGroupStatus.set(groupId, 'idle');
      this.callbacks.onSlotLoadStateChange?.({ groupId, status: 'idle' });
    }
  }

  private emitAllIdle(): void {
    for (const groupId of MODULAR_TRAIT_GROUP_IDS) {
      if (this.lastEmittedGroupStatus.get(groupId) === 'idle') continue;
      this.lastEmittedGroupStatus.set(groupId, 'idle');
      this.callbacks.onSlotLoadStateChange?.({ groupId, status: 'idle' });
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unbind();
    this.inFlight.clear();
    for (const template of this.cache.values()) {
      disposeObject3DGpu(template);
    }
    this.cache.clear();
  }

  hasToggleableOutfitMeshes(): boolean {
    for (const slot of this.mounted.values()) {
      if (slot.isClothingOrArmor) return true;
    }
    return false;
  }

  setViewportOutfitMode(mode: AvatarViewportOutfitMode): void {
    if (this.disposed) return;
    this.outfitMode = mode;
    if (this.captureDepth === 0) {
      this.syncBodyMaskAndVisibility();
    }
  }

  /**
   * Temporarily hide mounted modular CC-03 meshes during MediaPipe base-face capture.
   */
  beginFaceMappingBaseFaceCapture(): () => void {
    this.captureDepth += 1;
    if (this.captureDepth === 1) {
      for (const slot of this.mounted.values()) {
        slot.root.visible = false;
      }
      this.restoreBodyAndUnderwear();
    }
    return () => {
      this.captureDepth = Math.max(0, this.captureDepth - 1);
      if (this.captureDepth === 0) {
        this.syncBodyMaskAndVisibility();
      }
    };
  }

  async syncDesiredTraits(input: {
    traits: Partial<Record<AvatarTraitGroupId, string | undefined>>;
    beardTraitId?: string | null; eyebrowTraitId?: string | null;
    hornTraitId?: string | null;
    equippedArmorOutfitId?: string | null;
    enabled: boolean;
  }): Promise<void> {
    if (this.disposed || !this.avatarRoot || !this.hostSkeleton) return;

    if (!input.enabled) {
      const hadAny =
        this.mounted.size > 0 ||
        this.activeDesiredUrls.size > 0 ||
        this.failedUrls.size > 0 ||
        this.slotLoadEntries.size > 0;
      if (!hadAny) return;
      this.generation += 1;
      for (const ac of this.slotAbortControllers.values()) {
        ac.abort();
      }
      this.slotAbortControllers.clear();
      for (const key of [...this.mounted.keys()]) {
        this.unmountSlotKey(key);
      }
      this.activeDesiredUrls.clear();
      this.failedUrls.clear();
      this.slotLoadEntries.clear();
      this.syncBodyMaskAndVisibility();
      this.emitAllIdle();
      this.callbacks.onToggleableOutfitsChanged?.(false);
      return;
    }

    const desired: Array<{ slotKey: string; spec: ModularTraitAssetSpec; url: string }> = [];
    const addSlot = (slotKey: string, groupId: AvatarTraitGroupId, traitId: string | undefined) => {
      if (!traitId) return;
      const spec = resolveModularTraitAssetSpec(groupId, traitId);
      if (!spec) return;
      desired.push({
        slotKey,
        spec,
        url: resolveModularTraitGlbUrl(spec, this.bodyVariant),
      });
    };

    addSlot('hair', 'hair', input.traits.hair);
    if (input.beardTraitId && input.beardTraitId !== 'none' && input.beardTraitId !== input.traits.hair) { const bSpec = resolveModularTraitAssetSpec('hair', input.beardTraitId); if (bSpec?.layerKind === 'beard') desired.push({ slotKey: 'beard', spec: bSpec, url: resolveModularTraitGlbUrl(bSpec, this.bodyVariant) }); }
    if (input.eyebrowTraitId && input.eyebrowTraitId !== 'none') { const eSpec = resolveModularTraitAssetSpec('hair', input.eyebrowTraitId); if (eSpec?.layerKind === 'eyebrows') desired.push({ slotKey: 'eyebrows', spec: eSpec, url: resolveModularTraitGlbUrl(eSpec, this.bodyVariant) }); }
    const rawHornId = input.hornTraitId ?? (isLegacyHornEarsTraitId(input.traits.ears) ? input.traits.ears : null);
    if (rawHornId && rawHornId !== 'none') { const hSpec = resolveModularHornAssetSpec(rawHornId); if (hSpec) desired.push({ slotKey: 'horns', spec: hSpec, url: resolveModularTraitGlbUrl(hSpec, this.bodyVariant) }); }
    if (!isLegacyHornEarsTraitId(input.traits.ears)) addSlot('ears', 'ears', input.traits.ears);
    addSlot('accessory', 'accessory', input.traits.accessory);

    const traitOutfitId = input.traits.clothing;
    const invArmorId = input.equippedArmorOutfitId ?? null;
    if (invArmorId) {
      addSlot('inv-armor', 'clothing', invArmorId);
      if (traitOutfitId && traitOutfitId !== invArmorId) {
        addSlot('clothing', 'clothing', traitOutfitId);
      }
    } else if (traitOutfitId) {
      addSlot('clothing', 'clothing', traitOutfitId);
    }

    // Per-slot reconciliation: changing slot B never aborts slot A.
    const desiredByKey = new Map(desired.map((d) => [d.slotKey, d]));
    let removedOrChanged = false;
    for (const existingKey of [...this.mounted.keys()]) {
      if (!desiredByKey.has(existingKey)) {
        this.unmountSlotKey(existingKey);
        this.slotAbortControllers.get(existingKey)?.abort();
        this.slotAbortControllers.delete(existingKey);
        this.activeDesiredUrls.delete(existingKey);
        this.failedUrls.delete(existingKey);
        this.setSlotEntry(existingKey, null);
        removedOrChanged = true;
      }
    }
    for (const key of [...new Set([
      ...this.activeDesiredUrls.keys(),
      ...this.failedUrls.keys(),
      ...this.slotLoadEntries.keys(),
    ])]) {
      const nextItem = desiredByKey.get(key);
      if (!nextItem) {
        this.slotAbortControllers.get(key)?.abort();
        this.slotAbortControllers.delete(key);
        this.activeDesiredUrls.delete(key);
        this.failedUrls.delete(key);
        this.setSlotEntry(key, null);
        removedOrChanged = true;
        continue;
      }
      const prevUrl = this.activeDesiredUrls.get(key);
      const prevFailed = this.failedUrls.get(key);
      if (prevUrl && prevUrl !== nextItem.url) {
        this.slotAbortControllers.get(key)?.abort();
        this.slotAbortControllers.delete(key);
        this.activeDesiredUrls.delete(key);
        this.setSlotEntry(key, null);
        removedOrChanged = true;
      }
      if (prevFailed && prevFailed !== nextItem.url) {
        this.failedUrls.delete(key);
        this.setSlotEntry(key, null);
      }
      // Clear stale error/loading if desired URL matches what is already mounted.
      const mountedSlot = this.mounted.get(key);
      if (mountedSlot && mountedSlot.assetUrl === nextItem.url && this.slotLoadEntries.has(key)) {
        this.setSlotEntry(key, null);
      }
    }

    const toLoad = desired.filter((d) => {
      const prev = this.mounted.get(d.slotKey);
      if (prev && prev.assetUrl === d.url) return false;
      if (this.failedUrls.get(d.slotKey) === d.url) return false;
      const existingAc = this.slotAbortControllers.get(d.slotKey);
      if (this.activeDesiredUrls.get(d.slotKey) === d.url && existingAc && !existingAc.signal.aborted) {
        return false; // Already loading this exact URL for this slot
      }
      return true;
    });

    if (toLoad.length === 0) {
      if (removedOrChanged) {
        this.syncBodyMaskAndVisibility();
        this.callbacks.onToggleableOutfitsChanged?.(this.hasToggleableOutfitMeshes());
      }
      return;
    }

    const gen = this.generation;
    const slotRuns = toLoad.map((item) => {
      this.slotAbortControllers.get(item.slotKey)?.abort();
      const ac = new AbortController();
      this.slotAbortControllers.set(item.slotKey, ac);
      this.activeDesiredUrls.set(item.slotKey, item.url);
      this.failedUrls.delete(item.slotKey);
      this.setSlotEntry(item.slotKey, { status: 'loading', traitId: item.spec.id });
      return { item, ac };
    });

    await Promise.all(
      slotRuns.map(async ({ item, ac }) => {
        try {
          const template = await this.loadTemplate(item.url);
          if (
            this.disposed ||
            gen !== this.generation ||
            ac.signal.aborted ||
            !this.avatarRoot ||
            !this.hostSkeleton ||
            this.activeDesiredUrls.get(item.slotKey) !== item.url
          ) {
            return;
          }
          const clone = SkeletonUtils.clone(template) as THREE.Object3D;
          clone.name = `cc03-${item.slotKey}-${item.spec.id}`;
          const rebound = this.rebindCloneToHostSkeleton(clone);
          if (!rebound) {
            disposeCloneSkeletons(clone);
            if (!this.disposed && gen === this.generation && !ac.signal.aborted) {
              if (this.activeDesiredUrls.get(item.slotKey) === item.url) {
                this.activeDesiredUrls.delete(item.slotKey);
              }
              this.failedUrls.set(item.slotKey, item.url);
              this.slotAbortControllers.delete(item.slotKey);
              console.warn('[CC-03] Failed to rebind skeleton for', item.url);
              this.setSlotEntry(item.slotKey, {
                status: 'error',
                traitId: item.spec.id,
                message: '3D-Skelett für dieses Merkmal nicht kompatibel.',
              });
            }
            return;
          }

          const isClothingOrArmor = item.slotKey === 'clothing' || item.slotKey === 'inv-armor';
          // Avoid 1-frame flash before syncBodyMaskAndVisibility / during active capture
          if (this.captureDepth > 0 || (isClothingOrArmor && this.outfitMode === 'base_underwear')) {
            clone.visible = false;
          }

          if (item.slotKey === 'horns') { attachHornPivotToClone(clone, this.hostBonesByName.get('head')); prepareHornCloneMaterials(clone); }
          this.unmountSlotKey(item.slotKey);
          this.avatarRoot.add(clone);
          const resolvedHideRegions = item.spec.hideRegionsByVariant?.[this.bodyVariant] ?? item.spec.hideRegions;
          const slot: MountedSlot = {
            slotKey: item.slotKey,
            assetUrl: item.url,
            layerKind: item.spec.layerKind,
            isClothingOrArmor,
            hideRegions: resolvedHideRegions,
            root: clone,
          };
          this.mounted.set(item.slotKey, slot);
          this.applyMorphToRoot(clone, this.lastMorph, this.lastSpeciesId, this.lastFaceTriangle);
          // Snapshot pristine material state BEFORE hair shader / horn tint / MToon mutates it.
          this.callbacks.onSlotMounted?.(clone, item.spec.layerKind, item.url);
          applyHornStyleToSlot(clone, this.lastHornStyle);
          if (item.spec.layerKind === 'hair' || item.spec.layerKind === 'beard' || item.spec.layerKind === 'eyebrows') {
            this.callbacks.onHairRootMounted?.(clone);
          }
          if (this.disposed || gen !== this.generation || ac.signal.aborted) return;
          this.slotAbortControllers.delete(item.slotKey);
          if (this.captureDepth === 0) {
            this.syncBodyMaskAndVisibility();
          }
          this.setSlotEntry(item.slotKey, null);
          this.callbacks.onToggleableOutfitsChanged?.(this.hasToggleableOutfitMeshes());
        } catch (err) {
          if (
            this.disposed ||
            gen !== this.generation ||
            ac.signal.aborted ||
            isAbortError(err)
          ) {
            return;
          }
          if (this.activeDesiredUrls.get(item.slotKey) === item.url) {
            this.activeDesiredUrls.delete(item.slotKey);
          }
          this.failedUrls.set(item.slotKey, item.url);
          this.slotAbortControllers.delete(item.slotKey);
          console.warn('[CC-03] Failed to load modular asset', item.url, err);
          this.setSlotEntry(item.slotKey, {
            status: 'error',
            traitId: item.spec.id,
            message: '3D-Merkmal konnte nicht geladen werden.',
          });
        }
      }),
    );

    if (this.disposed || gen !== this.generation) return;
    if (this.captureDepth === 0) {
      this.syncBodyMaskAndVisibility();
    }
    this.callbacks.onToggleableOutfitsChanged?.(this.hasToggleableOutfitMeshes());
  }

  syncHornStyle(style: AvatarHornStyleV1 | undefined): void { this.lastHornStyle = style; if (!this.disposed) for (const slot of this.mounted.values()) applyHornStyleToSlot(slot.root, style); }
  syncMorphState(morph: MorphSnapshot, speciesId: string | null, faceTriangle?: AvatarFaceTriangleStateV1): void {
    this.lastMorph = morph; this.lastSpeciesId = speciesId ? speciesId.trim().toLowerCase() : null;
    this.lastFaceTriangle = faceTriangle;
    if (this.disposed) return;
    for (const slot of this.mounted.values()) this.applyMorphToRoot(slot.root, morph, this.lastSpeciesId, this.lastFaceTriangle);
  }

  syncBodyMaskAndVisibility(): void {
    if (!this.avatarRoot || this.captureDepth > 0) return;
    const invArmor = this.mounted.get('inv-armor') ?? null;
    const clothing = this.mounted.get('clothing') ?? null;

    let activeGarment: MountedSlot | null = null;
    if (this.outfitMode === 'base_underwear') {
      if (invArmor) invArmor.root.visible = false;
      if (clothing) clothing.root.visible = false;
      activeGarment = null;
    } else if (this.outfitMode === 'casual') {
      if (invArmor) invArmor.root.visible = false;
      if (clothing) {
        const showClothing = clothing.layerKind !== 'armor';
        clothing.root.visible = showClothing;
        activeGarment = showClothing ? clothing : null;
      }
    } else {
      if (invArmor) {
        invArmor.root.visible = true;
        if (clothing) clothing.root.visible = false;
        activeGarment = invArmor;
      } else if (clothing) {
        clothing.root.visible = true;
        activeGarment = clothing;
      }
    }

    // Ensure non-clothing modular traits stay visible outside capture
    for (const slot of this.mounted.values()) {
      if (!slot.isClothingOrArmor) {
        slot.root.visible = true;
      }
    }

    let maskBits = 0;
    if (activeGarment) {
      for (const r of activeGarment.hideRegions) {
        maskBits |= REGION_BITS[r] ?? 0;
      }
    }

    const coverUnderwear = Boolean(maskBits & (REGION_BITS.torso | REGION_BITS.legs));
    for (const uw of this.underwearMeshes) {
      uw.visible = !coverUnderwear;
    }

    this.applyBodyMaskBits(maskBits);
  }

  private applyBodyMaskBits(maskBits: number): void {
    const data = this.bodyMaskData;
    if (!data || maskBits < 0 || maskBits === this.lastMaskBits) return;
    this.lastMaskBits = maskBits;

    const geom = data.mesh.geometry;
    if (maskBits === 0) {
      geom.setIndex(data.originalIndex);
      return;
    }

    let cached = data.cachedIndices.get(maskBits);
    if (!cached) {
      const src = data.originalIndex.array;
      const triCount = data.triRegions.length;
      const kept: number[] = [];
      for (let t = 0; t < triCount; t += 1) {
        if ((data.triRegions[t] & maskBits) !== 0) continue;
        const i = t * 3;
        kept.push(src[i], src[i + 1], src[i + 2]);
      }
      const maxIndex = Math.max(0, data.mesh.geometry.attributes.position.count - 1);
      const nextArr = maxIndex > 65535 ? new Uint32Array(kept) : new Uint16Array(kept);
      cached = new THREE.BufferAttribute(nextArr, 1);
      data.cachedIndices.set(maskBits, cached);
    }
    geom.setIndex(cached);
  }

  private restoreBodyAndUnderwear(): void {
    if (this.bodyMaskData) {
      this.bodyMaskData.mesh.geometry.setIndex(this.bodyMaskData.originalIndex);
    }
    for (const uw of this.underwearMeshes) {
      uw.visible = true;
    }
    this.lastMaskBits = 0;
  }

  private buildBodyMaskData(mesh: THREE.SkinnedMesh): BodyMaskData | null {
    const index = mesh.geometry.index;
    const skinIdx = mesh.geometry.attributes.skinIndex;
    const skinWt = mesh.geometry.attributes.skinWeight;
    const bones = mesh.skeleton?.bones;
    if (!index || !skinIdx || !skinWt || !bones?.length) return null;

    const boneRegions = bones.map((b) => regionForBoneName(b.name));
    const vertCount = mesh.geometry.attributes.position.count;
    const vertRegion = new Uint8Array(vertCount);
    for (let v = 0; v < vertCount; v += 1) {
      const idxs = [skinIdx.getX(v), skinIdx.getY(v), skinIdx.getZ(v), skinIdx.getW(v)];
      const wts = [skinWt.getX(v), skinWt.getY(v), skinWt.getZ(v), skinWt.getW(v)];
      let bestW = 0;
      let bestR = 0;
      for (let k = 0; k < 4; k += 1) {
        if (wts[k] > bestW) {
          bestW = wts[k];
          bestR = boneRegions[idxs[k]] ?? 0;
        }
      }
      vertRegion[v] = bestR;
    }

    const triCount = Math.floor(index.count / 3);
    const triRegions = new Uint8Array(triCount);
    for (let t = 0; t < triCount; t += 1) {
      const a = index.getX(t * 3);
      const b = index.getX(t * 3 + 1);
      const c = index.getX(t * 3 + 2);
      if (a >= vertCount || b >= vertCount || c >= vertCount) {
        triRegions[t] = 0;
        continue;
      }
      const ra = vertRegion[a];
      const rb = vertRegion[b];
      const rc = vertRegion[c];
      triRegions[t] = ra !== 0 && ra === rb && rb === rc ? ra : 0;
    }

    return {
      mesh,
      originalIndex: index,
      triRegions,
      cachedIndices: new Map(),
    };
  }

  /**
   * Decoupled from per-slot AbortSignals so rapid switches across slots sharing the same
   * in-flight URL never swallow AbortError for a newer caller generation (H2).
   */
  private async loadTemplate(url: string): Promise<THREE.Object3D> {
    const cached = this.cache.get(url);
    if (cached) {
      this.cache.delete(url);
      this.cache.set(url, cached);
      return cached;
    }
    const existing = this.inFlight.get(url);
    if (existing) {
      return existing;
    }
    const promise = (async () => {
      const fetchAc = new AbortController();
      const buf = await fetchGlbArrayBuffer(url, fetchAc.signal);
      const gltf = await this.loader.parseAsync(buf, '');
      if (this.disposed) {
        disposeObject3DGpu(gltf.scene);
        throw new DOMException('Disposed', 'AbortError');
      }
      gltf.scene.traverse((obj) => {
        obj.frustumCulled = false;
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.cache.set(url, gltf.scene);
      this.evictCacheIfNeeded();
      return gltf.scene;
    })();
    this.inFlight.set(url, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(url);
    }
  }

  private evictCacheIfNeeded(): void {
    if (this.cache.size <= MAX_CACHE_ENTRIES) return;
    const pinned = new Set<string>();
    for (const s of this.mounted.values()) pinned.add(s.assetUrl);
    for (const u of this.activeDesiredUrls.values()) pinned.add(u);
    for (const u of this.inFlight.keys()) pinned.add(u);
    for (const key of [...this.cache.keys()]) {
      if (this.cache.size <= MAX_CACHE_ENTRIES) break;
      if (pinned.has(key)) continue;
      const obj = this.cache.get(key);
      this.cache.delete(key);
      if (obj) disposeObject3DGpu(obj);
    }
  }

  private findHostSkeleton(root: THREE.Object3D): THREE.Skeleton | null {
    let best: THREE.Skeleton | null = null;
    root.traverse((obj) => {
      if (isInsideExcludedSubtree(obj)) return;
      if (!(obj instanceof THREE.SkinnedMesh) || !obj.skeleton?.bones?.length) return;
      const isBody = obj.name.toLowerCase().includes('body_base');
      if (isBody && (!best || obj.skeleton.bones.length >= best.bones.length)) {
        best = obj.skeleton;
      } else if (!best || obj.skeleton.bones.length > best.bones.length) {
        best = obj.skeleton;
      }
    });
    return best;
  }

  /**
   * Validate all SkinnedMesh bones BEFORE mutating any mesh; fail closed on missing host bones
   * (never pair an ancestor bone with a child's inverseBindMatrix).
   */
  private rebindCloneToHostSkeleton(clone: THREE.Object3D): boolean {
    const meshes: THREE.SkinnedMesh[] = [];
    const bindings: { mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; inverses: THREE.Matrix4[] }[] = [];
    const missing: string[] = [];
    clone.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) meshes.push(obj);
    });
    if (meshes.length === 0) return false;

    for (const mesh of meshes) {
      const nextBones: THREE.Bone[] = [];
      for (const bone of mesh.skeleton.bones) {
        const hostBone = this.hostBonesByName.get(bone.name);
        if (!hostBone) {
          missing.push(bone.name);
          break;
        }
        nextBones.push(hostBone);
      }
      if (missing.length > 0) {
        console.warn('[CC-03] Missing host bones during rebind:', missing.slice(0, 8));
        return false;
      }
      bindings.push({
        mesh,
        bones: nextBones,
        inverses: mesh.skeleton.boneInverses.map((m) => m.clone()),
      });
    }

    for (const b of bindings) {
      const nextSkel = new THREE.Skeleton(b.bones, b.inverses);
      b.mesh.bind(nextSkel, b.mesh.bindMatrix);
    }
    return true;
  }

  private applyMorphToRoot(root: THREE.Object3D, morph: MorphSnapshot, speciesId: string | null, faceTriangle?: AvatarFaceTriangleStateV1): void {
    const presetWeights = resolveFacePresetTargetWeights(faceTriangle);
    const bipolar = new Map<string, number>(); const noH = typeof morph.heightMeters === 'number' && Number.isFinite(morph.heightMeters);
    for (const [key, value] of Object.entries(morph.body)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        bipolar.set(`sd_body_${key}`, key === 'height' && noH ? 0 : Math.max(-1, Math.min(1, value)));
      }
    }
    for (const [key, value] of Object.entries(morph.face)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        bipolar.set(`sd_face_${key}`, Math.max(-1, Math.min(1, value)));
      }
    }
    const ageWeight =
      typeof morph.age === 'number' && Number.isFinite(morph.age)
        ? Math.max(0, Math.min(1, morph.age))
        : 0;
    const normalizedSpecies = speciesId ? speciesId.trim().toLowerCase() : null;
    const activeSpeciesTarget =
      normalizedSpecies && normalizedSpecies !== 'human' ? `sd_species_${normalizedSpecies}` : null;

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const dict = obj.morphTargetDictionary;
      const inf = obj.morphTargetInfluences;
      if (!dict || !inf) return;

      for (const name of Object.keys(dict)) {
        if ((name.startsWith('sd_body_') || name.startsWith('sd_face_')) && !name.startsWith('sd_face_preset_') && !name.endsWith('_neg')) {
          const val = bipolar.get(name) ?? 0;
          const negName = `${name}_neg`;
          const posIdx = dict[name];
          if (Object.prototype.hasOwnProperty.call(dict, negName)) {
            const negIdx = dict[negName];
            if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < inf.length) {
              inf[posIdx] = Math.max(0, val);
            }
            if (typeof negIdx === 'number' && negIdx >= 0 && negIdx < inf.length) {
              inf[negIdx] = Math.max(0, -val);
            }
          } else if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < inf.length) {
            inf[posIdx] = Math.max(0, val);
          }
        } else if (name === 'sd_age') {
          const ageIdx = dict[name];
          if (typeof ageIdx === 'number' && ageIdx >= 0 && ageIdx < inf.length) {
            inf[ageIdx] = ageWeight;
          }
        } else if (name.startsWith('sd_species_')) {
          const spIdx = dict[name];
          if (typeof spIdx === 'number' && spIdx >= 0 && spIdx < inf.length) {
            inf[spIdx] = activeSpeciesTarget === name ? 1 : 0;
          }
        }
      }
      applyFacePresetWeightsToMesh(obj, presetWeights);
    });
  }

  private unmountSlotKey(slotKey: string): void {
    const slot = this.mounted.get(slotKey);
    if (!slot) return;
    this.removeMountedSlot(slot);
    this.mounted.delete(slotKey);
  }

  private removeMountedSlot(slot: MountedSlot): void {
    if (slot.layerKind === 'hair' || slot.layerKind === 'beard' || slot.layerKind === 'eyebrows') {
      this.callbacks.onHairRootUnmounted?.(slot.root);
    }
    this.callbacks.onSlotUnmounted?.(slot.root, slot.layerKind);
    disposeHornClonedMaterials(slot.root); disposeCloneSkeletons(slot.root);
    slot.root.removeFromParent();
  }
}
