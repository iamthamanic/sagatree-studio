/**
 * world-third-person-actor — Solavis 55-Bone VRM actor loader & procedural Idle/Walk/Run
 * animator for Atlas Third-Person walk mode (`Spaziergang`).
 * Location: src/infrastructure/solavis-engine/world-third-person-actor.ts
 *
 * Loads canonical master VRM + lightweight LOD1 wearables (STRICTLY zero `showcase/` URLs
 * for `#1552` Mobile-`Lite` compliance). Provides an instant procedural silhouette fallback
 * while loading or in offline headless environments.
 * Zero React, zero `src/app/**`, zero `server/**` imports.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';
import { disposeSolavisObject3DGpuResources } from './pbr';

export type SolavisThirdPersonAvatarId = 'feminine' | 'masculine' | 'neutral';

export const SOLAVIS_THIRD_PERSON_AVATAR_URLS: Readonly<
  Record<SolavisThirdPersonAvatarId, string>
> = {
  feminine: '/assets/avatars/species/sagatree-master-feminine-v1.vrm',
  masculine: '/assets/avatars/species/sagatree-master-masculine-v1.vrm',
  neutral: '/assets/avatars/species/sagatree-master-neutral-v1.vrm',
};

function getMiraLod1WearableUrls(avatarId: SolavisThirdPersonAvatarId): readonly string[] {
  return [
    `/assets/avatars/traits/hair/mira-hair/${avatarId}.glb`,
    `/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/${avatarId}.glb`,
    `/assets/avatars/wearables/modular/top/mira-corset-top/${avatarId}.glb`,
    `/assets/avatars/wearables/modular/bottom/mira-trousers-beltless/${avatarId}.glb`,
    `/assets/avatars/wearables/modular/boots/mira-boots/${avatarId}.glb`,
  ];
}

function buildFallbackSilhouette(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'solavis:tp-fallback-actor';
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x097d92, roughness: 0.72, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdcb498, roughness: 0.65, metalness: 0.0 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.85, metalness: 0.05 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.42, 6, 12), coatMat);
  torso.position.y = 0.72;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), skinMat);
  head.position.y = 1.18;
  head.castShadow = true;
  const legGeo = new THREE.CapsuleGeometry(0.068, 0.28, 4, 8);
  const legL = new THREE.Mesh(legGeo, bootMat);
  legL.name = 'fallbackLegL';
  legL.position.set(-0.085, 0.28, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, bootMat);
  legR.name = 'fallbackLegR';
  legR.position.set(0.085, 0.28, 0);
  legR.castShadow = true;

  g.add(torso, head, legL, legR);
  return g;
}

function bindWearableToVrmSkeleton(wearableRoot: THREE.Object3D, vrmScene: THREE.Object3D): void {
  const vrmBones = new Map<string, THREE.Bone>();
  vrmScene.traverse((obj) => {
    if (obj instanceof THREE.Bone && obj.name) {
      vrmBones.set(obj.name, obj);
    }
  });
  if (vrmBones.size === 0) return;

  wearableRoot.traverse((obj) => {
    if (!(obj instanceof THREE.SkinnedMesh) || !obj.skeleton) return;
    const remapped = obj.skeleton.bones.map((b) => vrmBones.get(b.name) ?? b);
    const hasMatch = remapped.some((b, idx) => b !== obj.skeleton.bones[idx]);
    if (!hasMatch) return;
    const prevSkeleton = obj.skeleton;
    obj.bind(new THREE.Skeleton(remapped, obj.skeleton.boneInverses.slice()), obj.bindMatrix);
    prevSkeleton.dispose();
    obj.frustumCulled = false;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
}

function setBoneRot(
  vrm: VRM,
  boneName: VRMHumanBoneName,
  rx: number,
  ry: number,
  rz: number,
): void {
  const node = vrm.humanoid?.getNormalizedBoneNode(boneName);
  if (!node) return;
  node.rotation.set(rx, ry, rz);
}

export class SolavisThirdPersonActor {
  readonly group = new THREE.Group();
  private vrm: VRM | null = null;
  private vrmContainer: THREE.Group | null = null;
  private fallbackGroup: THREE.Group | null = null;
  private avatarId: SolavisThirdPersonAvatarId = 'feminine';
  private loadToken = 0;
  private disposed = false;
  private isLoaded = false;
  private readonly actorHeightScale: number;
  private readonly onLoaded?: () => void;
  private footOffsetY = 0;

  constructor(options?: { readonly actorHeightScale?: number; readonly onLoaded?: () => void }) {
    this.actorHeightScale = options?.actorHeightScale ?? 0.68;
    this.onLoaded = options?.onLoaded;
    this.group.name = 'solavis:third-person-actor';
    this.fallbackGroup = buildFallbackSilhouette();
    this.fallbackGroup.scale.setScalar(this.actorHeightScale);
    this.group.add(this.fallbackGroup);
  }

  getAvatarId(): SolavisThirdPersonAvatarId {
    return this.avatarId;
  }

  isVrmLoaded(): boolean {
    return this.isLoaded;
  }

  async loadAvatar(avatarId: SolavisThirdPersonAvatarId): Promise<boolean> {
    if (this.disposed) return false;
    this.avatarId = avatarId;
    const token = ++this.loadToken;
    this.isLoaded = false;

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.register((parser) => new VRMLoaderPlugin(parser));

    try {
      const gltf = await loader.loadAsync(SOLAVIS_THIRD_PERSON_AVATAR_URLS[avatarId]);
      if (this.disposed || token !== this.loadToken) {
        disposeSolavisObject3DGpuResources(gltf.scene);
        return false;
      }
      const vrm = gltf.userData.vrm as VRM | undefined;
      if (!vrm) {
        disposeSolavisObject3DGpuResources(gltf.scene);
        return false;
      }

      VRMUtils.removeUnnecessaryVertices(vrm.scene);
      VRMUtils.combineSkeletons(vrm.scene);
      vrm.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.name.includes('Orc_Tusks')) {
            obj.visible = false;
          }
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
        }
      });

      // Load lightweight LOD1 wearables (never `showcase/`!).
      const wearableUrls = getMiraLod1WearableUrls(avatarId);
      const wearableLoader = new GLTFLoader();
      wearableLoader.setMeshoptDecoder(MeshoptDecoder);
      const loadedWearables = await Promise.allSettled(
        wearableUrls.map((url) => wearableLoader.loadAsync(url)),
      );
      if (this.disposed || token !== this.loadToken) {
        for (const r of loadedWearables) {
          if (r.status === 'fulfilled') disposeSolavisObject3DGpuResources(r.value.scene);
        }
        disposeSolavisObject3DGpuResources(vrm.scene);
        return false;
      }

      // Hide Underwear_Base only when outerwear or bottom wearable actually fulfilled.
      const hasClothingCoverage =
        loadedWearables[1]?.status === 'fulfilled' || loadedWearables[3]?.status === 'fulfilled';
      if (hasClothingCoverage) {
        vrm.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.name.includes('Underwear_Base')) {
            obj.visible = false;
          }
        });
      }

      const container = new THREE.Group();
      container.name = `solavis:tp-vrm:${avatarId}`;
      // VRM-1.0 faces +Z; align to walk forward (+Z matches `atan2(moveX, moveZ)`).
      container.scale.setScalar(this.actorHeightScale);
      container.add(vrm.scene);

      for (const r of loadedWearables) {
        if (r.status !== 'fulfilled') continue;
        bindWearableToVrmSkeleton(r.value.scene, vrm.scene);
        container.add(r.value.scene);
      }

      container.updateMatrixWorld(true);
      const bbox = new THREE.Box3().setFromObject(container);
      this.footOffsetY = Number.isFinite(bbox.min.y) ? -bbox.min.y : 0;
      container.position.y = this.footOffsetY;

      this.clearVrm();
      if (this.fallbackGroup) {
        this.fallbackGroup.visible = false;
      }
      this.vrm = vrm;
      this.vrmContainer = container;
      this.group.add(container);
      this.isLoaded = true;
      this.onLoaded?.();
      return true;
    } catch {
      // Clear stale VRM before showing silhouette fallback so models never overlap.
      this.clearVrm();
      if (!this.disposed && token === this.loadToken && this.fallbackGroup) {
        this.fallbackGroup.visible = true;
      }
      return false;
    }
  }

  applyPoseAndTransform(args: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yawRad: number;
    readonly animPhase: number;
    readonly moving: boolean;
    readonly sprinting: boolean;
    readonly dtSec: number;
  }): void {
    // Slight street-crown lift so boots stay cleanly above cobblestone ribbons.
    this.group.position.set(args.x, args.y + 0.085, args.z);
    this.group.rotation.set(0, args.yawRad, 0);

    const stride = args.moving ? (args.sprinting ? 0.72 : 0.46) : 0.0;
    const armSwing = args.moving ? (args.sprinting ? 0.62 : 0.34) : 0.04;
    const sinP = Math.sin(args.animPhase);
    const cosP = Math.cos(args.animPhase);
    const breathe = Math.sin(args.animPhase) * 0.02;

    if (this.vrm) {
      // Arms down from T-pose + natural counter-swing
      setBoneRot(this.vrm, 'leftUpperArm', -sinP * armSwing, 0, -1.24);
      setBoneRot(this.vrm, 'rightUpperArm', sinP * armSwing, 0, 1.24);
      setBoneRot(this.vrm, 'leftLowerArm', args.moving ? -0.28 - Math.max(0, -sinP) * 0.32 : -0.1, 0, 0);
      setBoneRot(this.vrm, 'rightLowerArm', args.moving ? -0.28 - Math.max(0, sinP) * 0.32 : -0.1, 0, 0);

      // Legs
      setBoneRot(this.vrm, 'leftUpperLeg', sinP * stride, 0, 0);
      setBoneRot(this.vrm, 'rightUpperLeg', -sinP * stride, 0, 0);
      setBoneRot(this.vrm, 'leftLowerLeg', args.moving ? Math.max(0, -sinP) * stride * 0.92 : 0.02, 0, 0);
      setBoneRot(this.vrm, 'rightLowerLeg', args.moving ? Math.max(0, sinP) * stride * 0.92 : 0.02, 0, 0);

      // Subtle torso twist & breath
      setBoneRot(this.vrm, 'spine', args.sprinting ? 0.14 : breathe, -sinP * (args.moving ? 0.08 : 0), 0);
      setBoneRot(this.vrm, 'chest', breathe * 0.5, -sinP * (args.moving ? 0.05 : 0), 0);
      setBoneRot(this.vrm, 'head', args.sprinting ? -0.06 : -breathe * 0.3, sinP * (args.moving ? 0.05 : 0.02), 0);

      // Subtle vertical bounce on walk/run
      if (this.vrmContainer) {
        const bounce = args.moving ? Math.abs(cosP) * (args.sprinting ? 0.08 : 0.04) : 0;
        this.vrmContainer.position.y = this.footOffsetY + bounce;
      }
      this.vrm.update(Math.max(0, Math.min(0.1, args.dtSec)));
    } else if (this.fallbackGroup) {
      const legL = this.fallbackGroup.getObjectByName('fallbackLegL');
      const legR = this.fallbackGroup.getObjectByName('fallbackLegR');
      if (legL) legL.rotation.x = sinP * stride;
      if (legR) legR.rotation.x = -sinP * stride;
    }
  }

  private clearVrm(): void {
    if (this.vrmContainer) {
      this.group.remove(this.vrmContainer);
      disposeSolavisObject3DGpuResources(this.vrmContainer);
      this.vrmContainer = null;
    }
    this.vrm = null;
    this.isLoaded = false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadToken += 1;
    this.clearVrm();
    if (this.fallbackGroup) {
      this.group.remove(this.fallbackGroup);
      disposeSolavisObject3DGpuResources(this.fallbackGroup);
      this.fallbackGroup = null;
    }
    this.group.clear();
  }
}
