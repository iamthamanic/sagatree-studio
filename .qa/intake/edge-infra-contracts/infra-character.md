# Infrastructure contract: character

**Status: SPEC; current branch source verified.** Implementation issue: **#801**.

Source baseline: `3c6c97bdeac822b8c4d1489ec4b1ef5825d6f248`. **Live backend verified: false. Successor parity verified: false.** Required acceptance tests below are specifications, not executed test results. No architecture gate is approved by this contract.

Exact AST snapshot: [infra-character.json](source-contracts/infra-character.json) (SHA-256 `07d535e37d9b1272539aef40e518ebd0aa428421dd8504540a2cb38d45c029bd`). The snapshot includes complete source declarations and operation expressions; no list is truncated.

## Facade behavior and authorization boundary

Character CRUD/presets/adventure arcs plus lore generation, portraits and owner avatar job/artifact flows; local rendering/VRM/media analysis modules stay client-side.

Current authenticated owner filters and table RLS are authoritative; no actorId/owner field promotion from client. Storage bucket paths and model artifacts remain owner-bound.

The adapter establishes request/filter behavior. Server permission and rollback guarantees require the linked effective SQL/RLS contracts and backend fixtures; a source-only adapter review does not prove a live RLS policy.

## Complete backend inventory

RPCs (0): none.

Tables (0): none.

Storage buckets (0): none.

Edge invokes (0): none.

Realtime call sites: 0. Direct fetch sites: 8. Explicit auth/helper sites: 0.

## Complete implementation dependencies

| Kind | Contract dependency | Implementation issue | Additional policy/group |
|---|---|---|---|
| infra | `inventory` | #802 |  |
| infra | `look` | #803 |  |
| infra | `media` | #805 |  |
| infra | `project` | #807 |  |
| infra | `session` | #810 |  |

## Acceptance and negative tests (required, not executed)

- Create/read/edit/delete own complete/draft character and reload; foreign owner and cross-owner FK writes denied.
- Portrait/avatar upload, generation,poll/export and lore draft retain full shapes; creator rendering utilities are not moved to server merely because under infrastructure.
- Presets/public catalog reads are preserved with current RLS; generated artifacts cannot resolve a foreign owner path.

## Observed source defects and explicit successor decisions

None in the reviewed source.

## All backend calls, arguments, filters and result handling

### fetch: url

`src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts:125` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, { method: 'GET', credentials: 'same-origin', signal })
```

Enclosing operation: `src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts:123`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: url

`src/infrastructure/character/avatar/character-avatar-export-service.ts:48` — dynamic-expression.

Exact call/query chain:
```ts
fetch(url, {
      credentials: usesHostAssetCredentials(url) ? 'include' : 'omit',
    })
```

Enclosing operation: `src/infrastructure/character/avatar/character-avatar-export-service.ts:45`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: `${base}/api/v1/ai/character-avatar-meshy`

`src/infrastructure/character/avatar/character-avatar-meshy-service.ts:99` — dynamic-expression.

Exact call/query chain:
```ts
fetch(`${base}/api/v1/ai/character-avatar-meshy`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
```

Enclosing operation: `src/infrastructure/character/avatar/character-avatar-meshy-service.ts:89`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: manifestUrl

`src/infrastructure/character/avatar/character-studio-face-mapping.ts:215` — dynamic-expression.

Exact call/query chain:
```ts
fetch(manifestUrl)
```

Enclosing operation: `src/infrastructure/character/avatar/character-studio-face-mapping.ts:198`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: safeUrl

`src/infrastructure/character/avatar/character-studio-manifest.ts:113` — dynamic-expression.

Exact call/query chain:
```ts
fetch(safeUrl, {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
```

Enclosing operation: `src/infrastructure/character/avatar/character-studio-manifest.ts:109`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: safeUrl

`src/infrastructure/character/avatar/character-studio-model-helpers.ts:142` — dynamic-expression.

Exact call/query chain:
```ts
fetch(safeUrl, { method: 'HEAD', credentials, signal })
```

Enclosing operation: `src/infrastructure/character/avatar/character-studio-model-helpers.ts:130`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: safeUrl

`src/infrastructure/character/avatar/character-studio-model-helpers.ts:150` — dynamic-expression.

Exact call/query chain:
```ts
fetch(safeUrl, {
        method: 'GET',
        credentials,
        headers: { Range: 'bytes=0-63' },
        signal,
      })
```

Enclosing operation: `src/infrastructure/character/avatar/character-studio-model-helpers.ts:130`; complete request/default/result/error logic is in the declarations below and the snapshot.
### fetch: requestUrl

`src/infrastructure/character/character-lore-service.ts:92` — dynamic-expression.

Exact call/query chain:
```ts
fetch(requestUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
```

Enclosing operation: `src/infrastructure/character/character-lore-service.ts:71`; complete request/default/result/error logic is in the declarations below and the snapshot.

## Complete public declarations and facade operation contracts

### src/infrastructure/character/avatar/avatar-animation-runtime.ts:25

```ts
export interface AvatarAnimationRuntimeState {
  support: AvatarAnimationSupportResult;
  activeAction: AvatarAnimationActionId | null;
  message: string;
}
```

### src/infrastructure/character/avatar/avatar-animation-runtime.ts:132

```ts
export class AvatarAnimationRuntime {
  private mixer?: THREE.AnimationMixer;
  private actions = new Map<AvatarAnimationActionId, THREE.AnimationAction>();
  private activeAction: AvatarAnimationActionId | null = null;
  private attachment?: THREE.Mesh;
  private attachmentParent?: THREE.Object3D;
  private root?: THREE.Object3D;
  private analysis?: AvatarRigAnalysisResult;
  private support: AvatarAnimationSupportResult = resolveAvatarAnimationSupport({
    capabilityFlags: [],
    mappedBones: {},
  });
  private prefersReducedMotion = false;
  private disposed = false;
  private suspended = false;
  private resumeAction: AvatarAnimationActionId | null = null;

  constructor(private readonly onStateChange?: AnimationStateListener) {}

  setPrefersReducedMotion(value: boolean): void {
    this.prefersReducedMotion = value;
  }

  /**
   * While suspended the mixer writes no bones: stopped actions restore the rest pose, so an
   * external driver (LiveAct head) is not overwritten by procedural clips every frame.
   */
  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      this.resumeAction = this.activeAction;
      for (const action of this.actions.values()) {
        action.stop();
      }
      this.activeAction = null;
      this.emit('Animation pausiert — LiveAct steuert den Charakter.');
      return;
    }
    const remembered = this.resumeAction;
    this.resumeAction = null;
    // Only resume what was playing before LiveAct — never auto-start idle after tracking ends.
    if (remembered && getAnimationCatalogEntry(remembered)?.loop) {
      this.play(remembered);
    } else {
      this.emit('AnimationRuntime bereit.');
    }
  }

  isSuspended(): boolean {
    return this.suspended;
  }

  /**
   * Bind to a loaded avatar root + rig analysis. Disposes prior mixer/actions.
   */
  bind(root: THREE.Object3D, analysis: AvatarRigAnalysisResult): void {
    this.disposeMixer();
    this.root = root;
    this.analysis = analysis;
    this.resumeAction = null;
    this.support = resolveAvatarAnimationSupport({
      capabilityFlags: analysis.capabilities.flags,
      mappedBones: analysis.rig.bones,
    });

    this.mixer = new THREE.AnimationMixer(root);
    this.actions.clear();
    this.activeAction = null;

    for (const entry of AVATAR_ANIMATION_CATALOG) {
      if (!this.support.supported.includes(entry.actionId)) continue;
      const clip = buildProceduralClip(entry.actionId, analysis.rig.bones);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.setLoop(entry.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      if (!entry.loop) action.clampWhenFinished = true;
      this.actions.set(entry.actionId, action);
    }

    this.ensureAttachmentFixture(analysis);
    this.emit('AnimationRuntime bereit.');
  }

  getSupport(): AvatarAnimationSupportResult {
    return this.support;
  }

  getActiveAction(): AvatarAnimationActionId | null {
    return this.activeAction;
  }

  play(actionId: AvatarAnimationActionId): boolean {
    if (this.disposed || !this.mixer) return false;
    if (!this.support.supported.includes(actionId)) {
      this.emit(this.support.unsupportedReasons[actionId] ?? 'Aktion nicht unterstützt.');
      return false;
    }
    const next = this.actions.get(actionId);
    if (!next) {
      this.emit('Clip fehlt im Katalog.');
      return false;
    }
    if (this.suspended) {
      this.resumeAction = actionId;
      this.emit('Animation pausiert, solange LiveAct läuft.');
      return false;
    }

    const fade = resolveAnimationCrossfadeSeconds(this.prefersReducedMotion);
    const previous = this.activeAction ? this.actions.get(this.activeAction) : undefined;
    if (previous && previous !== next) {
      previous.fadeOut(fade);
    }
    next.reset().fadeIn(fade).play();
    this.activeAction = actionId;

    const entry = getAnimationCatalogEntry(actionId);
    if (entry && this.analysis) {
      this.rebindAttachment(entry.attachmentAnchor);
    }
    this.emit(`Spielt ${entry?.labelDe ?? actionId}.`);
    return true;
  }

  update(delta: number): void {
    if (this.disposed || this.suspended) return;
    this.mixer?.update(delta);
  }

  stopAll(): void {
    for (const action of this.actions.values()) {
      action.stop();
    }
    this.activeAction = null;
    this.emit('Animation gestoppt.');
  }

  dispose(): void {
    this.disposed = true;
    this.disposeMixer();
    this.root = undefined;
    this.analysis = undefined;
  }

  private disposeMixer(): void {
    this.stopAll();
    this.detachAttachment();
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
      this.mixer = undefined;
    }
    this.actions.clear();
  }

  private ensureAttachmentFixture(analysis: AvatarRigAnalysisResult): void {
    this.detachAttachment();
    if (!this.root) return;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.18),
      new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.45, metalness: 0.2 }),
    );
    mesh.name = 'SagaTreeAnimationAttachmentFixture';
    mesh.visible = false;
    this.attachment = mesh;
    const defaultAnchor =
      getAnimationCatalogEntry(this.support.defaultAction ?? 'idle')?.attachmentAnchor ?? 'hips';
    this.rebindAttachment(defaultAnchor, analysis);
  }

  private rebindAttachment(
    anchorId: import('../../../domains/character/avatar/rig-contract').SagaTreeHumanoidAnchorId,
    analysis: AvatarRigAnalysisResult | undefined = this.analysis,
  ): void {
    if (!this.attachment || !this.root || !analysis) return;
    const sourceName = analysis.rig.anchors[anchorId] ?? analysis.rig.bones[anchorId as SagaTreeHumanoidBoneId];
    const parent = findBoneObject(this.root, sourceName);
    if (!parent) return;
    if (this.attachmentParent === parent) return;
    this.attachmentParent?.remove(this.attachment);
    parent.add(this.attachment);
    this.attachment.position.set(0.05, 0.02, 0);
    this.attachmentParent = parent;
  }

  private detachAttachment(): void {
    if (this.attachment) {
      this.attachmentParent?.remove(this.attachment);
      this.attachment.geometry.dispose();
      if (Array.isArray(this.attachment.material)) {
        this.attachment.material.forEach((m) => m.dispose());
      } else {
        (this.attachment.material as THREE.Material).dispose();
      }
    }
    this.attachment = undefined;
    this.attachmentParent = undefined;
  }

  private emit(message: string): void {
    this.onStateChange?.({
      support: this.support,
      activeAction: this.activeAction,
      message,
    });
  }
}
```

### src/infrastructure/character/avatar/avatar-asset-manifests.ts:15

```ts
export type AvatarAssetRepresentation =
  | { kind: 'species-specific' }
  | { kind: 'neutral-fallback'; reason: string };
```

### src/infrastructure/character/avatar/avatar-asset-manifests.ts:19

```ts
export interface AvatarAssetProvenance {
  sourceRepository: string;
  sourceOwner: string;
  sourceCommit: string;
  assetPath: string;
  licenseSpdx: 'CC0-1.0';
  licenseUrl: string;
  allowedUse: 'commercial-and-noncommercial';
}
```

### src/infrastructure/character/avatar/avatar-asset-manifests.ts:29

```ts
export interface AvatarAssetManifest {
  id: string;
  format: CharacterAvatarFormat;
  selfHostedPath: string;
  fallbackUrl: string;
  displayName: string;
  modelScale: number;
  representation: AvatarAssetRepresentation;
  provenance: AvatarAssetProvenance;
  materialHints: {
    skin: readonly string[];
    hair: readonly string[];
    clothing: readonly string[];
  };
}
```

### src/infrastructure/character/avatar/avatar-asset-manifests.ts:81

```ts
export const avatarAssetManifests: Readonly<Record<string, AvatarAssetManifest>> = {
  'humanoid-neutral': {
    id: 'humanoid-neutral',
    format: 'vrm',
    selfHostedPath: 'neutral.vrm',
    ...catalogAsset('skinnie1_5.vrm'),
    displayName: 'Neutral Humanoid',
    modelScale: 1,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Allgemeiner CC0-Humanoid als sicherer Fallback für unbekannte oder noch nicht spezialisierte Spezies.',
    },
    materialHints: sharedMaterialHints,
  },
  'fantasy-human': {
    id: 'fantasy-human',
    format: 'vrm',
    selfHostedPath: 'human.vrm',
    ...catalogAsset('skinnie1_5.vrm'),
    displayName: 'Human',
    modelScale: 1,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Der geprüfte Quellkatalog weist dieses Modell als Humanoid, nicht ausdrücklich als Mensch aus.',
    },
    materialHints: sharedMaterialHints,
  },
  'fantasy-elf': {
    id: 'fantasy-elf',
    format: 'vrm',
    selfHostedPath: 'elf.vrm',
    ...catalogAsset('skinnie3_1.vrm'),
    displayName: 'Elf',
    modelScale: 1.02,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Noch kein lizenzgeprüftes Elf-Spezialasset im kuratierten Katalog; verwendet einen CC0-Humanoid.',
    },
    materialHints: sharedMaterialHints,
  },
  'fantasy-dwarf': {
    id: 'fantasy-dwarf',
    format: 'vrm',
    selfHostedPath: 'dwarf.vrm',
    ...catalogAsset('skinnie4.vrm'),
    displayName: 'Dwarf',
    modelScale: 0.94,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Noch kein lizenzgeprüftes Zwerg-Spezialasset im kuratierten Katalog; verwendet einen CC0-Humanoid.',
    },
    materialHints: sharedMaterialHints,
  },
  'fantasy-halfling': {
    id: 'fantasy-halfling',
    format: 'vrm',
    selfHostedPath: 'halfling.vrm',
    ...catalogAsset('skinnie4.vrm'),
    displayName: 'Halfling',
    modelScale: 0.88,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Noch kein lizenzgeprüftes Halbling-Spezialasset im kuratierten Katalog; verwendet einen CC0-Humanoid.',
    },
    materialHints: sharedMaterialHints,
  },
  'fantasy-orc': {
    id: 'fantasy-orc',
    format: 'vrm',
    selfHostedPath: 'orc.vrm',
    ...catalogAsset('fantasy´/orcs/Orc 1.vrm'),
    displayName: 'Orc',
    modelScale: 1.04,
    representation: { kind: 'species-specific' },
    materialHints: sharedMaterialHints,
  },
  'scifi-cyborg': {
    id: 'scifi-cyborg',
    format: 'vrm',
    selfHostedPath: 'cyborg.vrm',
    ...catalogAsset('skinnie3_1.vrm'),
    displayName: 'Cyborg',
    modelScale: 1,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Noch kein lizenzgeprüftes Cyborg-Spezialasset mit direkter .vrm/.glb-Quelle; verwendet einen CC0-Humanoid.',
    },
    materialHints: sharedMaterialHints,
  },
  'scifi-alien': {
    id: 'scifi-alien',
    format: 'vrm',
    selfHostedPath: 'alien.vrm',
    ...catalogAsset('skinnie1_5.vrm'),
    displayName: 'Alien',
    modelScale: 1.03,
    representation: {
      kind: 'neutral-fallback',
      reason: 'Noch kein lizenzgeprüftes Alien-Spezialasset mit direkter .vrm/.glb-Quelle; verwendet einen CC0-Humanoid.',
    },
    materialHints: sharedMaterialHints,
  },
};
```

### src/infrastructure/character/avatar/avatar-asset-manifests.ts:200

```ts
export function getAvatarAssetManifest(preset: string): AvatarAssetManifest {
  return avatarAssetManifests[preset] ?? avatarAssetManifests['humanoid-neutral'];
}
```

### src/infrastructure/character/avatar/avatar-asset-manifests.ts:211

```ts
export function resolveAvatarModelUrl(avatar: CharacterAvatarDto): string | undefined {
  const explicitModelUrl = normalizeAvatarModelUrl(avatar.model_url ?? '');
  if (explicitModelUrl) {
    return remapLegacySpeciesModelUrl(explicitModelUrl, inferLegacyAvatarGenderHint(avatar)) ?? explicitModelUrl;
  }

  // Avatar V2 template path: prefer canonical body family when no external model.
  if (isCanonicalBodyFamilyId(avatar.body_family)) {
    const familyUrl = resolveBaseBodyModelUrl(undefined, avatar.body_family);
    const normalizedFamily = normalizeAvatarModelUrl(familyUrl ?? '');
    if (normalizedFamily) return normalizedFamily;
  }

  const manifest = getAvatarAssetManifest(avatar.preset);
  const selfHostedBase = import.meta.env.VITE_AVATAR_ASSET_BASE_URL as string | undefined;
  if (selfHostedBase) {
    const selfHostedUrl = joinAssetUrl(selfHostedBase, manifest.selfHostedPath);
    const normalizedSelfHostedUrl = normalizeAvatarModelUrl(selfHostedUrl ?? '');
    if (normalizedSelfHostedUrl) return normalizedSelfHostedUrl;
  }

  return normalizeAvatarModelUrl(manifest.fallbackUrl);
}
```

### src/infrastructure/character/avatar/avatar-cloth-physics-runtime.ts:34

```ts
export interface AvatarClothPhysicsStats {
  readonly activeSlots: number;
  readonly activeSolvers: number;
  readonly lastTotalStepMs: number;
  readonly maxSingleStepMs: number;
  readonly totalCollisionsResolved: number;
}
```

### src/infrastructure/character/avatar/avatar-cloth-physics-runtime.ts:60

```ts
export class AvatarClothPhysicsRuntime {
  private readonly slots = new Map<THREE.Object3D, ClothSlotBinding>();
  private capsuleRig: SolavisClothCapsuleRig | null = null;
  private springBoneManager: SolavisClothSpringBoneManagerLike | undefined;
  private lastTotalStepMs = 0;
  private maxSingleStepMs = 0;
  private totalCollisionsResolved = 0;
  private disposed = false;

  bindAvatar(root: THREE.Object3D, vrm?: VRM, _rigAnalysis?: AvatarRigAnalysisResult): void {
    this.unbind();
    if (this.disposed) return;
    this.springBoneManager = (vrm as unknown as { springBoneManager?: SolavisClothSpringBoneManagerLike } | undefined)
      ?.springBoneManager;
    const rig = new SolavisClothCapsuleRig();
    rig.bind(root);
    this.capsuleRig = rig;
  }

  /**
   * Attempt to attach XPBD cloth solvers to a mounted modular slot.
   * Returns true if at least one mesh carried `_SAGATREE_CLOTH_MAXDIST` with movable vertices.
   */
  registerSlot(root: THREE.Object3D): boolean {
    if (this.disposed) return false;
    this.unregisterSlot(root);
    const clothMeta = readClothMeta(root);
    const meshBindings: ClothMeshBinding[] = [];
    const seen = new Set<THREE.SkinnedMesh>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.SkinnedMesh) || seen.has(obj)) return;
      if ((obj.userData as { solavisOutline?: boolean } | undefined)?.solavisOutline) return;
      if (!hasClothMaxDistAttribute(obj.geometry)) return;
      seen.add(obj);

      const mask = extractSolavisClothMaxDistanceMask(obj.geometry);
      let hasMovable = false;
      for (let i = 0; i < mask.length; i += 1) {
        if (mask[i] > 1e-4) {
          hasMovable = true;
          break;
        }
      }
      if (!hasMovable) return;

      const origGeo = obj.geometry;
      const clonedGeo = origGeo.clone();
      obj.geometry = clonedGeo;
      (obj.userData as Record<string, unknown>).solavisClothOwnedGeometry = clonedGeo;
      const solver = new SolavisHybridClothSolver(obj, {
        maxDistanceMask: mask,
        config: {
          maxDistanceScaleM: clothMeta?.maxDistanceScaleM ?? 0.16,
        },
        springBoneManager: this.springBoneManager,
      });
      meshBindings.push({
        mesh: obj,
        originalGeometry: origGeo,
        clonedGeometry: clonedGeo,
        solver,
      });
    });

    if (meshBindings.length === 0) return false;
    this.slots.set(root, { root, bindings: meshBindings });
    return true;
  }

  unregisterSlot(root: THREE.Object3D): void {
    const existing = this.slots.get(root);
    if (!existing) return;
    for (const b of existing.bindings) {
      b.solver.dispose();
      delete (b.mesh.userData as Record<string, unknown>).solavisClothOwnedGeometry;
      b.mesh.geometry = b.originalGeometry;
      b.clonedGeometry.dispose();
    }
    this.slots.delete(root);
  }

  hasSlot(root: THREE.Object3D): boolean {
    return this.slots.has(root);
  }

  update(dtSec: number, quality: SolavisQualityTier, prefersReducedMotion: boolean): SolavisClothSimulationStats | null {
    if (this.disposed || this.slots.size === 0) {
      this.lastTotalStepMs = 0;
      return null;
    }
    const mode = resolveSolavisClothTierMode(quality, prefersReducedMotion);
    let capsules: readonly import('../../solavis-engine').SolavisClothCapsule[] | undefined;
    if (mode === 'xpbd' && this.capsuleRig) {
      this.capsuleRig.updateWorldCapsules();
      capsules = this.capsuleRig.getActiveCapsules();
    }
    let totalMs = 0;
    let maxMs = 0;
    let collisions = 0;
    let lastStats: SolavisClothSimulationStats | null = null;

    for (const slot of this.slots.values()) {
      if (!slot.root.visible) continue;
      for (const b of slot.bindings) {
        if (!b.mesh.visible) continue;
        const stats = b.solver.step({
          dtSec,
          quality,
          prefersReducedMotion,
          capsules,
        });
        lastStats = stats;
        totalMs += stats.lastStepMs;
        if (stats.lastStepMs > maxMs) maxMs = stats.lastStepMs;
        collisions += stats.capsuleCollisionsResolved;
      }
    }
    this.lastTotalStepMs = totalMs;
    this.maxSingleStepMs = Math.max(this.maxSingleStepMs, maxMs);
    this.totalCollisionsResolved = collisions;
    return lastStats;
  }

  resetAll(): void {
    for (const slot of this.slots.values()) {
      for (const b of slot.bindings) {
        b.solver.reset();
      }
    }
  }

  getStats(): AvatarClothPhysicsStats {
    let activeSolvers = 0;
    for (const slot of this.slots.values()) {
      activeSolvers += slot.bindings.length;
    }
    return {
      activeSlots: this.slots.size,
      activeSolvers,
      lastTotalStepMs: this.lastTotalStepMs,
      maxSingleStepMs: this.maxSingleStepMs,
      totalCollisionsResolved: this.totalCollisionsResolved,
    };
  }

  unbind(): void {
    for (const root of [...this.slots.keys()]) {
      this.unregisterSlot(root);
    }
    this.capsuleRig = null;
    this.springBoneManager = undefined;
    this.lastTotalStepMs = 0;
    this.maxSingleStepMs = 0;
    this.totalCollisionsResolved = 0;
  }

  dispose(): void {
    this.disposed = true;
    this.unbind();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-body-tattoos.ts:13

```ts
export const DWARVEN_ARMS_NECK_MASK_URL =
  '/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png';
```

### src/infrastructure/character/avatar/avatar-creator-shader-body-tattoos.ts:16

```ts
export function isBodyTattooLayer(layer: AvatarSkinLayerV1): boolean {
  return layer.kind === 'rune_tattoo' && layer.patternId === 'dwarven-arms-neck';
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-body-tattoos.ts:20

```ts
export class AvatarBodyTattooCache {
  private readonly cache = new SolavisCanvasMaskCache(DWARVEN_ARMS_NECK_MASK_URL);

  hasReadyMask(): boolean {
    return this.cache.hasReadyMask();
  }

  ensureLoaded(onReady: () => void): void {
    this.cache.ensureLoaded(onReady);
  }

  /**
   * Composite enabled dwarven arm & neck rune layers onto `skinAlbedoCtx`.
   * Subtly mixes chosen ink color toward base skin so tattoos sit naturally inside the dermis.
   */
  compositeOntoSkinAlbedo(
    ctx: CanvasRenderingContext2D,
    size: number,
    baseRgb: [number, number, number],
    layers: readonly AvatarSkinLayerV1[],
  ): void {
    const active: SolavisMaskCompositeLayer[] = [];
    for (const layer of layers) {
      if (!layer.enabled || !isBodyTattooLayer(layer) || layer.opacity <= 0.01) continue;
      active.push({
        colorRgb: mixRgb(hexToRgb(layer.color), baseRgb, 0.14),
        opacity: layer.opacity,
      });
    }
    if (active.length === 0) return;
    this.cache.compositeOntoCanvas(ctx, size, active);
  }

  reset(): void {
    this.cache.reset();
  }

  dispose(): void {
    this.cache.dispose();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:11

```ts
export const SKIN_SIZE = 1024;
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:12

```ts
export const FACE_SIZE = 768;
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:13

```ts
export const EYE_SIZE = 512;
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:14

```ts
export const HAIR_SIZE = 256;
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:17

```ts
export const EYE_LEFT_UV_CENTER = { u: 0.5126, v: 1 - 0.5405 };
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:18

```ts
export const EYE_RIGHT_UV_CENTER = { u: 0.4874, v: 1 - 0.5405 };
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:25

```ts
export function drawSoftRealFaceShading(
  ctx: CanvasRenderingContext2D,
  baseRgb: [number, number, number],
): void {
  const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
  const lumFactor = smoothstep01((lum - 0.06) / 0.58);
  const warmth = baseRgb[0] - (baseRgb[1] + baseRgb[2]) * 0.5;
  const warmGate = smoothstep01((warmth - 6) / 22);

  // Upper zone: subtle warm golden-ochre forehead lift (attenuated on very dark skin to prevent orange cast).
  const foreheadWarm = mixRgb(baseRgb, [242, 206, 152], 0.24 + 0.14 * lumFactor);
  // Mid zone: vascular blush (deep burgundy-rose on dark skins, soft peach-rose on light skins).
  const vascularTarget = mixRgb([138, 42, 46], [218, 108, 96], smoothstep01((lum - 0.14) / 0.54));
  const midWarm = mixRgb(baseRgb, vascularTarget, 0.34);
  // Lower zone: cooler desaturated jaw/under-chin/eye-socket shadow (scaled by lum so dark skin never lifts lighter).
  const coolTarget: [number, number, number] = [
    Math.round(54 * Math.max(0.18, lumFactor)),
    Math.round(62 * Math.max(0.18, lumFactor)),
    Math.round(78 * Math.max(0.18, lumFactor)),
  ];
  const coolShadow = mixRgb(
    [Math.round(baseRgb[0] * 0.62), Math.round(baseRgb[1] * 0.60), Math.round(baseRgb[2] * 0.64)],
    coolTarget,
    0.26 * Math.max(0.2, lumFactor),
  );
  const highlight = mixRgb(baseRgb, [255, 248, 238], 0.22 + 0.12 * lumFactor);

  ctx.save();

  // Zone 1 — Forehead golden warmth & gentle crown lift (wide, soft, zero blotches)
  const fhWarmAlpha = 0.08 + 0.08 * lumFactor * (0.4 + 0.6 * warmGate);
  const fhGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.25,
    FACE_SIZE * 0.05,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.30,
    FACE_SIZE * 0.30,
  );
  fhGrad.addColorStop(0, rgbCss(foreheadWarm, fhWarmAlpha));
  fhGrad.addColorStop(0.7, rgbCss(highlight, 0.035 + 0.035 * lumFactor));
  fhGrad.addColorStop(1, rgbCss(foreheadWarm, 0));
  ctx.fillStyle = fhGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Soft eye-socket orbital depth + subtle dark upper lash-line/lid-crease contrast (CC-07C)
  for (const side of [-1, 1]) {
    const sx = FACE_SIZE * (0.5 + side * 0.132);
    const sy = FACE_SIZE * 0.432;
    const g = ctx.createRadialGradient(sx, sy, FACE_SIZE * 0.015, sx, sy, FACE_SIZE * 0.115);
    g.addColorStop(0, rgbCss(coolShadow, 0.14));
    g.addColorStop(0.6, rgbCss(coolShadow, 0.05));
    g.addColorStop(1, rgbCss(coolShadow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

    const lashColor = mixRgb(baseRgb, [14, 10, 12], 0.86);
    ctx.save();
    // Soft hand-painted stylized upper lash-line with subtle outer tapered wing
    ctx.strokeStyle = rgbCss(lashColor, 0.54);
    ctx.lineWidth = 5.4 * (FACE_SIZE / 768);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx - side * FACE_SIZE * 0.046, FACE_SIZE * 0.429);
    ctx.quadraticCurveTo(sx, FACE_SIZE * 0.406, sx + side * FACE_SIZE * 0.056, FACE_SIZE * 0.420);
    ctx.stroke();

    // Subtle delicate lower outer-corner lash shadow for adult Overwatch/Palworld eye framing
    ctx.strokeStyle = rgbCss(coolShadow, 0.24);
    ctx.lineWidth = 2.1 * (FACE_SIZE / 768);
    ctx.beginPath();
    ctx.moveTo(sx + side * FACE_SIZE * 0.012, FACE_SIZE * 0.453);
    ctx.quadraticCurveTo(sx + side * FACE_SIZE * 0.036, FACE_SIZE * 0.449, sx + side * FACE_SIZE * 0.053, FACE_SIZE * 0.436);
    ctx.stroke();

    // Refined upper eyelid fold crease
    ctx.strokeStyle = rgbCss(coolShadow, 0.30);
    ctx.lineWidth = 2.4 * (FACE_SIZE / 768);
    ctx.beginPath();
    ctx.moveTo(sx - side * FACE_SIZE * 0.040, FACE_SIZE * 0.400);
    ctx.quadraticCurveTo(sx, FACE_SIZE * 0.382, sx + side * FACE_SIZE * 0.050, FACE_SIZE * 0.398);
    ctx.stroke();

    // Brow-bone subtle highlight ridge right beneath eyebrow arc
    ctx.strokeStyle = rgbCss(highlight, 0.14 * Math.max(0.25, lumFactor));
    ctx.lineWidth = 4.0 * (FACE_SIZE / 768);
    ctx.beginPath();
    ctx.moveTo(sx - side * FACE_SIZE * 0.028, FACE_SIZE * 0.376);
    ctx.quadraticCurveTo(sx + side * FACE_SIZE * 0.010, FACE_SIZE * 0.368, sx + side * FACE_SIZE * 0.048, FACE_SIZE * 0.378);
    ctx.stroke();
    ctx.restore();
  }

  // Nose-bridge side contours, nostril wing occlusion & tip vascular blush
  for (const side of [-1, 1]) {
    const nx = FACE_SIZE * (0.5 + side * 0.04);
    const g = ctx.createRadialGradient(nx, FACE_SIZE * 0.50, FACE_SIZE * 0.004, nx, FACE_SIZE * 0.50, FACE_SIZE * 0.072);
    g.addColorStop(0, rgbCss(coolShadow, 0.13));
    g.addColorStop(1, rgbCss(coolShadow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }
  const nbGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.50,
    FACE_SIZE * 0.003,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.51,
    FACE_SIZE * 0.052,
  );
  nbGrad.addColorStop(0, rgbCss(highlight, 0.11));
  nbGrad.addColorStop(1, rgbCss(highlight, 0));
  ctx.fillStyle = nbGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Zone 2 — Mid-face vascular cheeks, nose tip & alae (scaled down smoothly for cool fantasy skins)
  const vascularAlpha = (0.18 + 0.09 * lumFactor) * (0.25 + 0.75 * warmGate);
  const noseTipGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.562,
    FACE_SIZE * 0.004,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.562,
    FACE_SIZE * 0.068,
  );
  noseTipGrad.addColorStop(0, rgbCss(midWarm, vascularAlpha * 1.15));
  noseTipGrad.addColorStop(1, rgbCss(midWarm, 0));
  ctx.fillStyle = noseTipGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  for (const side of [-1, 1]) {
    const cx = FACE_SIZE * (0.5 + side * 0.175);
    const cy = FACE_SIZE * 0.555;
    const g = ctx.createRadialGradient(cx, cy, FACE_SIZE * 0.01, cx, cy, FACE_SIZE * 0.13);
    g.addColorStop(0, rgbCss(midWarm, vascularAlpha));
    g.addColorStop(1, rgbCss(midWarm, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }

  // Subtle philtrum dimple & under-nose ambient shadow
  const phGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.615,
    FACE_SIZE * 0.002,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.615,
    FACE_SIZE * 0.042,
  );
  phGrad.addColorStop(0, rgbCss(coolShadow, 0.16));
  phGrad.addColorStop(1, rgbCss(coolShadow, 0));
  ctx.fillStyle = phGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Hand-painted soft stylized lip-border ambient gradient & lower-lip bounce shadow (no hard painted edge)
  const lipHaloGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.684,
    FACE_SIZE * 0.008,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.684,
    FACE_SIZE * 0.078,
  );
  lipHaloGrad.addColorStop(0, rgbCss(midWarm, (0.14 + 0.06 * lumFactor) * (0.3 + 0.7 * warmGate)));
  lipHaloGrad.addColorStop(0.65, rgbCss(midWarm, 0.04 * (0.3 + 0.7 * warmGate)));
  lipHaloGrad.addColorStop(1, rgbCss(midWarm, 0));
  ctx.fillStyle = lipHaloGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  const underLipGrad = ctx.createRadialGradient(
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.728,
    FACE_SIZE * 0.004,
    FACE_SIZE * 0.5,
    FACE_SIZE * 0.728,
    FACE_SIZE * 0.056,
  );
  underLipGrad.addColorStop(0, rgbCss(coolShadow, 0.20));
  underLipGrad.addColorStop(1, rgbCss(coolShadow, 0));
  ctx.fillStyle = underLipGrad;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  // Zone 3 — Cooler jawline & under-chin grounding shadow
  const chinGrad = ctx.createLinearGradient(0, FACE_SIZE * 0.66, 0, FACE_SIZE);
  chinGrad.addColorStop(0, rgbCss(coolShadow, 0));
  chinGrad.addColorStop(0.65, rgbCss(coolShadow, 0.11));
  chinGrad.addColorStop(1, rgbCss(coolShadow, 0.22));
  ctx.fillStyle = chinGrad;
  ctx.fillRect(0, FACE_SIZE * 0.66, FACE_SIZE, FACE_SIZE * 0.34);

  // Subtle cheekbone highlights
  for (const side of [-1, 1]) {
    const hx = FACE_SIZE * (0.5 + side * 0.18);
    const hy = FACE_SIZE * 0.505;
    const hg = ctx.createRadialGradient(hx, hy, FACE_SIZE * 0.006, hx, hy, FACE_SIZE * 0.085);
    hg.addColorStop(0, rgbCss(highlight, 0.08 + 0.05 * lumFactor));
    hg.addColorStop(1, rgbCss(highlight, 0));
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  }

  ctx.restore();
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:234

```ts
export function buildFaceUvLut(
  skinMeshes: readonly THREE.Mesh[],
  headBoneWorldPos: THREE.Vector3,
  maxHeadY: number,
  skinSize = SKIN_SIZE,
): { lut: Int32Array; feather: Uint8Array; coveredTexels: Int32Array; hasCoverage: boolean } {
  const lut = new Int32Array(skinSize * skinSize).fill(-1);
  const feather = new Uint8Array(skinSize * skinSize);
  const headBoneY = headBoneWorldPos.y;
  const faceHeight = Math.max(0.14, maxHeadY - headBoneY + 0.045);
  const yMin = headBoneY - 0.068;
  const yMax = yMin + faceHeight * 1.15;
  const halfWidth = Math.max(0.065, faceHeight * 0.44);
  const maxUvSpan = skinSize * 0.45;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const skinMesh of skinMeshes) {
    skinMesh.updateWorldMatrix(true, false);
    const mw = skinMesh.matrixWorld;
    normalMatrix.getNormalMatrix(mw);

    const geom = skinMesh.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    if (!pos || !uv) continue;

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const maxAttrCount = Math.min(pos.count, uv.count, norm ? norm.count : pos.count);

    for (let t = 0; t < triCount; t += 1) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= maxAttrCount || i1 >= maxAttrCount || i2 >= maxAttrCount) {
        continue;
      }

      v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);

      const cz = (v0.z + v1.z + v2.z) / 3 - headBoneWorldPos.z;
      if (cz < 0.025) continue;

      const cy = (v0.y + v1.y + v2.y) / 3;
      if (cy < yMin || cy > yMax) continue;

      const cx = (v0.x + v1.x + v2.x) / 3 - headBoneWorldPos.x;
      if (Math.abs(cx) > halfWidth * 1.15) continue;

      if (norm) {
        n0.fromBufferAttribute(norm, i0).applyMatrix3(normalMatrix);
        n1.fromBufferAttribute(norm, i1).applyMatrix3(normalMatrix);
        n2.fromBufferAttribute(norm, i2).applyMatrix3(normalMatrix);
        const nz = (n0.z + n1.z + n2.z) / 3;
        if (nz < 0.08) continue;
      }

      const u0 = uv.getX(i0) * (skinSize - 1);
      const tv0 = uv.getY(i0) * (skinSize - 1);
      const u1 = uv.getX(i1) * (skinSize - 1);
      const tv1 = uv.getY(i1) * (skinSize - 1);
      const u2 = uv.getX(i2) * (skinSize - 1);
      const tv2 = uv.getY(i2) * (skinSize - 1);

      const minUf = Math.min(u0, u1, u2);
      const maxUf = Math.max(u0, u1, u2);
      const minVf = Math.min(tv0, tv1, tv2);
      const maxVf = Math.max(tv0, tv1, tv2);
      if (maxUf - minUf > maxUvSpan || maxVf - minVf > maxUvSpan) continue;

      const minU = Math.max(0, Math.floor(minUf));
      const maxU = Math.min(skinSize - 1, Math.ceil(maxUf));
      const minV = Math.max(0, Math.floor(minVf));
      const maxV = Math.min(skinSize - 1, Math.ceil(maxVf));

      const denom = (tv1 - tv2) * (u0 - u2) + (u2 - u1) * (tv0 - tv2);
      if (Math.abs(denom) < 1e-6) continue;
      const inv = 1 / denom;

      for (let py = minV; py <= maxV; py += 1) {
        for (let px = minU; px <= maxU; px += 1) {
          const w0 = ((tv1 - tv2) * (px - u2) + (u2 - u1) * (py - tv2)) * inv;
          const w1 = ((tv2 - tv0) * (px - u2) + (u0 - u2) * (py - tv2)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

          const wx = w0 * v0.x + w1 * v1.x + w2 * v2.x - headBoneWorldPos.x;
          const wy = w0 * v0.y + w1 * v1.y + w2 * v2.y;
          const wz = w0 * v0.z + w1 * v1.z + w2 * v2.z - headBoneWorldPos.z;

          const fx = 0.5 + wx / (halfWidth * 2);
          const fy = 1 - (wy - yMin) / (yMax - yMin);
          if (fx < 0 || fx > 1 || fy < 0 || fy > 1) continue;

          const distX = Math.abs(fx - 0.5) * 2;
          const edgeX = distX > 0.72 ? Math.max(0, 1 - (distX - 0.72) / 0.28) : 1;
          const edgeTop = fy < 0.08 ? fy / 0.08 : 1;
          const edgeBot = fy > 0.92 ? (1 - fy) / 0.08 : 1;
          const edgeDepth = wz < 0.055 ? Math.max(0, (wz - 0.025) / 0.03) : 1;
          const f = Math.round(255 * Math.min(edgeX, edgeTop, edgeBot, edgeDepth));
          if (f <= 2) continue;

          const fi = Math.min(FACE_SIZE - 1, Math.max(0, Math.round(fx * (FACE_SIZE - 1))));
          const fj = Math.min(FACE_SIZE - 1, Math.max(0, Math.round(fy * (FACE_SIZE - 1))));
          const idx = py * skinSize + px;
          if (f >= feather[idx]) {
            lut[idx] = fj * FACE_SIZE + fi;
            feather[idx] = f;
          }
        }
      }
    }
  }

  const coveredList: number[] = [];
  for (let i = 0; i < lut.length; i += 1) {
    if (lut[i] >= 0) coveredList.push(i);
  }
  const coveredTexels = new Int32Array(coveredList);
  return { lut, feather, coveredTexels, hasCoverage: coveredTexels.length > 50 };
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:366

```ts
export function drawWrinkles(
  ctx: CanvasRenderingContext2D,
  intensity: number,
  baseRgb: [number, number, number],
): void {
  if (!Number.isFinite(intensity) || intensity <= 0.01) return;
  const clamped = Math.min(1, Math.max(0, intensity));
  const dark = mixRgb(baseRgb, [20, 14, 12], 0.55);
  ctx.save();
  ctx.strokeStyle = rgbCss(dark, Math.min(0.65, clamped * 0.58));
  ctx.lineCap = 'round';

  ctx.lineWidth = 2.4;
  for (let i = 0; i < 3; i += 1) {
    const y = FACE_SIZE * (0.24 + i * 0.045);
    ctx.beginPath();
    ctx.moveTo(FACE_SIZE * 0.3, y);
    ctx.quadraticCurveTo(FACE_SIZE * 0.5, y - 5, FACE_SIZE * 0.7, y);
    ctx.stroke();
  }

  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    const ex = FACE_SIZE * (0.5 + side * 0.22);
    const ey = FACE_SIZE * 0.43;
    for (const dy of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(ex, ey + dy * 0.3);
      ctx.lineTo(ex + side * 22, ey + dy);
      ctx.stroke();
    }
  }

  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(FACE_SIZE * (0.5 + side * 0.07), FACE_SIZE * 0.56);
    ctx.quadraticCurveTo(
      FACE_SIZE * (0.5 + side * 0.145),
      FACE_SIZE * 0.64,
      FACE_SIZE * (0.5 + side * 0.125),
      FACE_SIZE * 0.74,
    );
    ctx.stroke();
  }
  ctx.restore();
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:414

```ts
export function drawSkinLayerOnFace(
  ctx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  layer: AvatarSkinLayerV1,
  customImage?: HTMLImageElement | null,
): boolean {
  if (!layer.enabled || layer.opacity <= 0.01) return false;
  if (layer.kind === 'makeup_lips') return false;

  const rgb = hexToRgb(layer.color);
  const cx = FACE_SIZE * (0.5 + layer.offsetX * 0.32);
  const cy = FACE_SIZE * (0.46 + layer.offsetY * 0.32);
  const rot = (layer.rotationDeg * Math.PI) / 180;
  const isEmissiveKind = layer.kind === 'rune_tattoo' || layer.kind === 'cyberware_seams';
  let wroteEmissive = false;

  const applyTransform = (c: CanvasRenderingContext2D) => {
    c.translate(cx, cy);
    c.rotate(rot);
    c.scale(layer.scale, layer.scale);
  };

  ctx.save();
  applyTransform(ctx);
  ctx.globalAlpha = layer.opacity;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isEmissiveKind) {
    emissiveCtx.save();
    applyTransform(emissiveCtx);
    emissiveCtx.globalAlpha = layer.opacity;
    emissiveCtx.lineCap = 'round';
    emissiveCtx.lineJoin = 'round';
  }

  if (
    customImage &&
    customImage.complete &&
    customImage.naturalWidth > 0 &&
    (layer.kind === 'rune_tattoo' || layer.kind === 'warpaint' || layer.kind === 'scar')
  ) {
    wroteEmissive = drawCustomDecalOnFace(ctx, emissiveCtx, customImage, layer.kind === 'rune_tattoo');
    ctx.restore();
    if (isEmissiveKind) emissiveCtx.restore();
    return wroteEmissive;
  }

  switch (layer.kind) {
    case 'scar': {
      ctx.strokeStyle = rgbCss(rgb, 1);
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-26, -86);
      ctx.lineTo(-10, -34);
      ctx.lineTo(-18, 6);
      ctx.lineTo(14, 72);
      ctx.lineTo(24, 118);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(248, 224, 214, 0.55)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-23, -86);
      ctx.lineTo(-7, -34);
      ctx.lineTo(-15, 6);
      ctx.lineTo(17, 72);
      ctx.lineTo(27, 118);
      ctx.stroke();
      break;
    }
    case 'rune_tattoo': {
      const drawRune = (c: CanvasRenderingContext2D, stroke: string, width: number) => {
        c.strokeStyle = stroke;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(0, -54);
        c.lineTo(22, -16);
        c.lineTo(0, 28);
        c.lineTo(-22, -16);
        c.closePath();
        c.moveTo(0, -76);
        c.lineTo(0, 52);
        c.moveTo(-58, 10);
        c.lineTo(-34, -8);
        c.lineTo(-42, 22);
        c.moveTo(58, 10);
        c.lineTo(34, -8);
        c.lineTo(42, 22);
        c.stroke();
      };
      drawRune(ctx, rgbCss(rgb, 1), 6);
      drawRune(emissiveCtx, rgbCss(rgb, 0.9), 5);
      wroteEmissive = true;
      break;
    }
    case 'warpaint': {
      ctx.fillStyle = rgbCss(rgb, 1);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 28, -4);
        ctx.lineTo(side * 124, -22);
        ctx.lineTo(side * 116, 12);
        ctx.lineTo(side * 24, 24);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(side * 36, 32);
        ctx.lineTo(side * 102, 26);
        ctx.lineTo(side * 96, 46);
        ctx.lineTo(side * 32, 50);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillRect(-16, -68, 32, 48);
      break;
    }
    case 'freckles': {
      ctx.fillStyle = rgbCss(rgb, 1);
      for (let i = 0; i < 42; i += 1) {
        const a = Math.sin(i * 12.9898) * 43758.5453;
        const b = Math.sin(i * 78.233) * 43758.5453;
        const fx = ((a - Math.floor(a)) * 2 - 1) * 110;
        const fy = ((b - Math.floor(b)) * 2 - 1) * 28 + 18;
        const r = 2 + (i % 3) * 1.4;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'makeup_eyeshadow': {
      drawEyeshadowOnFace(ctx, rgb);
      break;
    }
    case 'cyberware_seams': {
      drawCyberwareSeamPattern(ctx, emissiveCtx, layer.patternId, rgb);
      wroteEmissive = true;
      break;
    }
    default:
      break;
  }

  ctx.restore();
  if (isEmissiveKind) {
    emissiveCtx.restore();
  }
  return wroteEmissive;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts:566

```ts
export function drawEyeTexture(
  ctx: CanvasRenderingContext2D,
  centerU: number,
  centerV: number,
  irisHex: string,
  pupilType: AvatarCreatorStyleV1['eyes']['pupilType'],
  scleraHex: string,
  emissiveGlow: number,
  eyeProfile?: { readonly irisRadiusRatio: number; readonly pupilRadiusRatio: number; readonly lidAoStrength: number } | null,
): void {
  const cx = centerU * EYE_SIZE;
  const cy = centerV * EYE_SIZE;
  const irisR = EYE_SIZE * (eyeProfile ? eyeProfile.irisRadiusRatio : 0.171);
  const pupilR = eyeProfile ? EYE_SIZE * eyeProfile.pupilRadiusRatio : irisR * 0.44;
  const irisRgb = hexToRgb(irisHex);
  const scleraRgb = hexToRgb(scleraHex);
  const scleraLum = (0.2126 * scleraRgb[0] + 0.7152 * scleraRgb[1] + 0.0722 * scleraRgb[2]) / 255;

  // Natural sclera base with subtle outer spherical vignette
  ctx.fillStyle = scleraHex;
  ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

  const sGrad = ctx.createRadialGradient(cx, cy, irisR * 0.92, cx, cy, irisR * 2.55);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.0)');
  sGrad.addColorStop(0.55, 'rgba(20,16,20,0.08)');
  sGrad.addColorStop(1, 'rgba(12,10,16,0.42)');
  ctx.fillStyle = sGrad;
  ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

  // Delicate sclera corner warmth & micro-vascularity for light/white sclera
  if (scleraLum > 0.55) {
    for (const side of [-1, 1]) {
      const vx = cx + side * irisR * 1.95;
      const vg = ctx.createRadialGradient(vx, cy, irisR * 0.12, vx, cy, irisR * 1.15);
      vg.addColorStop(0, 'rgba(178, 86, 86, 0.24)');
      vg.addColorStop(1, 'rgba(178, 86, 86, 0)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, EYE_SIZE, EYE_SIZE);

      ctx.save();
      ctx.strokeStyle = 'rgba(165, 62, 68, 0.16)';
      ctx.lineWidth = Math.max(0.8, EYE_SIZE / 512);
      for (let i = 0; i < 6; i += 1) {
        const yOff = ((i - 2.5) / 2.5) * irisR * 0.65;
        ctx.beginPath();
        ctx.moveTo(cx + side * irisR * 2.35, cy + yOff);
        ctx.quadraticCurveTo(
          cx + side * irisR * 1.72,
          cy + yOff * 0.72 + Math.sin(i * 2.3 + side) * irisR * 0.12,
          cx + side * irisR * 1.16,
          cy + yOff * 0.38,
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Iris base gradient with deep limbal ring & inner optical warmth
  const blindMix = pupilType === 'blind' ? 0.68 : 0;
  const limbalColor = mixRgb(irisRgb, [10, 12, 18], 0.80);
  const midIris = mixRgb(irisRgb, [228, 236, 244], blindMix);
  const outerIris = mixRgb(midIris, [18, 24, 34], pupilType === 'blind' ? 0.28 : 0.42);
  const collaretteRgb = mixRgb(midIris, [225, 198, 138], 0.28 + emissiveGlow * 0.18);
  const innerIris = mixRgb(midIris, [255, 255, 255], 0.18 + emissiveGlow * 0.28);

  const iGrad = ctx.createRadialGradient(cx, cy, irisR * 0.16, cx, cy, irisR);
  iGrad.addColorStop(0, rgbCss(innerIris, 1));
  iGrad.addColorStop(0.45, rgbCss(collaretteRgb, 1));
  iGrad.addColorStop(0.68, rgbCss(midIris, 1));
  iGrad.addColorStop(0.86, rgbCss(outerIris, 1));
  iGrad.addColorStop(0.96, rgbCss(limbalColor, 1));
  iGrad.addColorStop(1, rgbCss(limbalColor, 1));

  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = iGrad;
  ctx.fill();

  // Clip fibrous stroma detail cleanly inside the iris
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.94, 0, Math.PI * 2);
  ctx.clip();

  // 84 deterministic radial iris stroma fibers (alternating bright/dark depth strands)
  for (let i = 0; i < 84; i += 1) {
    const h1 = Math.sin(i * 12.9898 + 1.7) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 3.1) * 43758.5453;
    const jitter = (h1 - Math.floor(h1) - 0.5) * 0.045;
    const lenJitter = 0.78 + (h2 - Math.floor(h2)) * 0.15;
    const a = (i / 84) * Math.PI * 2 + jitter;
    const midR = irisR * (0.48 + ((i % 5) - 2) * 0.02);
    const waveA = a + Math.sin(i * 3.17) * 0.035;
    const isLight = i % 2 === 0;
    ctx.strokeStyle = isLight
      ? rgbCss(mixRgb(innerIris, [255, 255, 255], 0.32), 0.24 + (i % 3) * 0.06)
      : rgbCss(limbalColor, 0.26);
    ctx.lineWidth = isLight ? 1.5 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * irisR * 0.22, cy + Math.sin(a) * irisR * 0.22);
    ctx.quadraticCurveTo(
      cx + Math.cos(waveA) * midR,
      cy + Math.sin(waveA) * midR,
      cx + Math.cos(a) * irisR * lenJitter,
      cy + Math.sin(a) * irisR * lenJitter,
    );
    ctx.stroke();
  }

  // Organic scalloped collarette ring (0.46–0.56 iris radius)
  ctx.strokeStyle = rgbCss(mixRgb(collaretteRgb, [255, 244, 214], 0.35), 0.36);
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  for (let i = 0; i <= 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const rr = irisR * (0.48 + Math.sin(a * 9.0) * 0.03 + Math.cos(a * 17.0) * 0.018);
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  // Ultra-subtle lower-iris caustic light scatter (optical depth — NO fake white catchlight dot!)
  if (pupilType !== 'blind') {
    const caustGrad = ctx.createRadialGradient(
      cx + irisR * 0.04,
      cy + irisR * 0.42,
      irisR * 0.05,
      cx,
      cy + irisR * 0.26,
      irisR * 0.62,
    );
    caustGrad.addColorStop(0, rgbCss(mixRgb(innerIris, [255, 252, 240], 0.45), 0.24));
    caustGrad.addColorStop(1, rgbCss(innerIris, 0));
    ctx.fillStyle = caustGrad;
    ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);
  }

  // Soft dark limbal edge feather
  const limbGrad = ctx.createRadialGradient(cx, cy, irisR * 0.78, cx, cy, irisR);
  limbGrad.addColorStop(0, 'rgba(6, 8, 14, 0)');
  limbGrad.addColorStop(1, 'rgba(6, 8, 14, 0.72)');
  ctx.fillStyle = limbGrad;
  ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);

  ctx.restore();

  // Pupil shapes
  ctx.save();
  if (pupilType === 'cat') {
    ctx.fillStyle = '#06080C';
    ctx.beginPath();
    ctx.ellipse(cx, cy, irisR * 0.16, irisR * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pupilType === 'demon') {
    ctx.strokeStyle = '#FF4D4D';
    ctx.lineWidth = 4.2;
    ctx.fillStyle = '#050507';
    ctx.beginPath();
    ctx.moveTo(cx, cy - irisR * 0.78);
    ctx.quadraticCurveTo(cx + irisR * 0.32, cy, cx, cy + irisR * 0.78);
    ctx.quadraticCurveTo(cx - irisR * 0.32, cy, cx, cy - irisR * 0.78);
    ctx.fill();
    ctx.stroke();
  } else if (pupilType === 'cyber') {
    ctx.strokeStyle = rgbCss(mixRgb(irisRgb, [255, 255, 255], 0.55), 0.95);
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - irisR * 0.86, cy);
    ctx.lineTo(cx - irisR * 0.32, cy);
    ctx.moveTo(cx + irisR * 0.32, cy);
    ctx.lineTo(cx + irisR * 0.86, cy);
    ctx.moveTo(cx, cy - irisR * 0.86);
    ctx.lineTo(cx, cy - irisR * 0.32);
    ctx.moveTo(cx, cy + irisR * 0.32);
    ctx.lineTo(cx, cy + irisR * 0.86);
    ctx.stroke();
    ctx.fillStyle = '#060B12';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (pupilType === 'blind') {
    ctx.fillStyle = 'rgba(232, 238, 244, 0.76)';
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 0.44, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Soft feathered pupil depth
    const pGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.54, cx, cy, pupilR);
    pGrad.addColorStop(0, '#040508');
    pGrad.addColorStop(0.76, '#07090F');
    pGrad.addColorStop(1, 'rgba(7, 9, 15, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Soft upper-eyelid AO across top iris third + wet lower tearline sheen (flipY=false).
  const lidTop = Math.max(0, cy - irisR * 1.65);
  const lidPeak = eyeProfile ? Math.min(0.85, eyeProfile.lidAoStrength * 1.48) : 0.68;
  const lidGrad = ctx.createLinearGradient(0, lidTop, 0, cy + irisR * 0.14);
  lidGrad.addColorStop(0, 'rgba(8, 6, 10, 0)');
  lidGrad.addColorStop(0.28, `rgba(8, 6, 10, ${lidPeak.toFixed(3)})`);
  lidGrad.addColorStop(0.62, `rgba(10, 8, 12, ${(lidPeak * 0.46).toFixed(3)})`);
  lidGrad.addColorStop(1, 'rgba(10, 8, 12, 0)');
  ctx.fillStyle = lidGrad;
  ctx.fillRect(0, lidTop, EYE_SIZE, cy + irisR * 0.14 - lidTop);
  if (pupilType !== 'blind') {
    const tearGrad = ctx.createRadialGradient(cx, cy + irisR * 0.86, irisR * 0.04, cx, cy + irisR * 0.86, irisR * 0.40);
    tearGrad.addColorStop(0, 'rgba(255, 248, 244, 0.24)');
    tearGrad.addColorStop(1, 'rgba(255, 248, 244, 0)');
    ctx.fillStyle = tearGrad;
    ctx.beginPath(); ctx.arc(cx, cy + irisR * 0.86, irisR * 0.40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 252, 246, 0.90)';
    ctx.beginPath(); ctx.arc(cx + irisR * 0.28, cy - irisR * 0.26, irisR * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 242, 0.62)';
    ctx.beginPath(); ctx.arc(cx - irisR * 0.22, cy + irisR * 0.24, irisR * 0.06, 0, Math.PI * 2); ctx.fill();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-decals.ts:13

```ts
export const LIP_ALBEDO_SIZE = 1024;
```

### src/infrastructure/character/avatar/avatar-creator-shader-decals.ts:265

```ts
export function drawCyberwareSeamPattern(
  ctx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  patternId: string | undefined,
  rgb: readonly [number, number, number],
): void {
  const id = patternId || 'netrunner-classic';
  drawCyberPatternPass(ctx, id, DARK_SEAM, rgbCss(rgb, 1), 6);
  drawCyberPatternPass(ctx, id, rgbCss(rgb, 0.72), rgbCss(rgb, 1), 2.1);
  drawCyberPatternPass(emissiveCtx, id, rgbCss(rgb, 0.48), rgbCss(rgb, 1), 3.1);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-decals.ts:282

```ts
export function drawEyeshadowOnFace(
  ctx: CanvasRenderingContext2D,
  rgb: readonly [number, number, number],
): void {
  for (const side of [-1, 1]) {
    const ex = side * 133;
    const ey = 38;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(side * -0.10);
    const grad = ctx.createRadialGradient(0, 6, 4, 0, -4, 56);
    grad.addColorStop(0, rgbCss(rgb, 0.96));
    grad.addColorStop(0.55, rgbCss(rgb, 0.62));
    grad.addColorStop(1, rgbCss(rgb, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-48, 18);
    ctx.quadraticCurveTo(0, -34, 52, 12);
    ctx.quadraticCurveTo(4, 24, -48, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-decals.ts:307

```ts
export function drawCustomDecalOnFace(
  ctx: CanvasRenderingContext2D,
  emissiveCtx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  alsoEmissive: boolean,
): boolean {
  const maxBox = 256;
  const nw = Math.max(1, img.naturalWidth || maxBox);
  const nh = Math.max(1, img.naturalHeight || maxBox);
  const scale = Math.min(maxBox / nw, maxBox / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  if (alsoEmissive) {
    emissiveCtx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    return true;
  }
  return false;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-decals.ts:331

```ts
export function drawLipAlbedoTexture(
  ctx: CanvasRenderingContext2D,
  baseRgb: [number, number, number],
  activeLipLayers: readonly AvatarSkinLayerV1[],
  imageCache: ReadonlyMap<string, HTMLImageElement>,
): void {
  const s = LIP_ALBEDO_SIZE;
  const p = LIP_PATTERN_SIZE;
  const patCanvas =
    typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (patCanvas) {
    patCanvas.width = p;
    patCanvas.height = p;
  }
  const pCtx = patCanvas?.getContext('2d') ?? null;

  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = rgbCss(baseRgb, 1);
  ctx.fillRect(0, 0, s, s);

  if (pCtx) {
    pCtx.fillStyle = rgbCss(baseRgb, 1);
    pCtx.fillRect(0, 0, p, p);
  }

  for (const layer of activeLipLayers) {
    const op = Math.max(0, Math.min(1, layer.opacity));
    if (op <= 0.01) continue;
    const c1 = hexToRgb(layer.color);
    const c2 = hexToRgb(layer.secondaryColor ?? '#3B1826');
    const customImg = layer.customDataUrl ? imageCache.get(layer.customDataUrl.trim()) : undefined;

    // Tint the rest of the atlas (including the inner-mouth UV island) with the primary lip color.
    ctx.save();
    ctx.globalAlpha = op;
    ctx.fillStyle = rgbCss(c1, 1);
    ctx.fillRect(0, 0, s, s);
    ctx.restore();

    const target = pCtx ?? ctx;
    const ts = pCtx ? p : s;
    target.save();
    target.globalAlpha = op;
    if (customImg && customImg.complete && customImg.naturalWidth > 0) {
      target.drawImage(customImg, 0, 0, ts, ts);
    } else {
      switch (layer.patternId) {
        case 'ombre': {
          const g = target.createRadialGradient(ts * 0.5, ts * 0.5, ts * 0.06, ts * 0.5, ts * 0.5, ts * 0.52);
          g.addColorStop(0, rgbCss(c1, 1));
          g.addColorStop(0.55, rgbCss(mixRgb(c1, c2, 0.55), 1));
          g.addColorStop(1, rgbCss(c2, 1));
          target.fillStyle = g;
          target.fillRect(0, 0, ts, ts);
          break;
        }
        case 'split': {
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts * 0.5);
          target.fillStyle = rgbCss(c2, 1);
          target.fillRect(0, ts * 0.5, ts, ts * 0.5);
          break;
        }
        case 'metallic-edge': {
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts);
          target.strokeStyle = rgbCss(c2, 0.95);
          target.lineWidth = ts * 0.14;
          target.strokeRect(ts * 0.07, ts * 0.07, ts * 0.86, ts * 0.86);
          break;
        }
        case 'cyber-line': {
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts);
          target.strokeStyle = rgbCss(c2, 1);
          target.lineWidth = Math.max(4, ts * 0.055);
          target.beginPath();
          target.moveTo(ts * 0.5, 0);
          target.lineTo(ts * 0.5, ts);
          target.moveTo(0, ts * 0.5);
          target.lineTo(ts, ts * 0.5);
          target.stroke();
          break;
        }
        case 'gloss-tint': {
          const g = target.createLinearGradient(0, 0, 0, ts);
          g.addColorStop(0, rgbCss(mixRgb(c1, [255, 255, 255], 0.25), 0.72));
          g.addColorStop(0.5, rgbCss(c1, 0.92));
          g.addColorStop(1, rgbCss(mixRgb(c1, [255, 240, 245], 0.2), 0.78));
          target.fillStyle = g;
          target.fillRect(0, 0, ts, ts);
          break;
        }
        case 'solid':
        default:
          target.fillStyle = rgbCss(c1, 1);
          target.fillRect(0, 0, ts, ts);
          break;
      }
    }
    target.restore();
  }

  // Stamp the normalized pattern directly into the rotated outer Lips UV island.
  if (patCanvas && pCtx) {
    const { uMin, uMax, vMin, vMax } = LIP_OUTER_UV;
    ctx.save();
    ctx.transform(
      0,
      (-(vMax - vMin) * s) / p,
      ((uMax - uMin) * s) / p,
      0,
      uMin * s,
      vMax * s,
    );
    ctx.drawImage(patCanvas, 0, 0, p, p);
    ctx.restore();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:38

```ts
export function isMeshyHairMaterial(mat: THREE.Material): boolean {
  const name = mat.name ?? '';
  if (!MESHY_HAIR_MATERIAL_RE.test(name)) return false;
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:44

```ts
export interface SolavisHairSwapEntry {
  mesh: THREE.Mesh;
  slotIndex: number;
  original: THREE.Material;
  solavisMat: THREE.MeshStandardMaterial;
  slot: SolavisHairSlot;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:52

```ts
export function isHairCardMaterial(mat: THREE.Material): boolean {
  const name = mat.name ?? '';
  if (!HAIR_CARD_MATERIAL_RE.test(name)) return false;
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:58

```ts
export function isSculptedOpaqueHairMaterial(mat: THREE.Material): boolean {
  const m = mat as THREE.Material & { alphaTest?: number; transparent?: boolean };
  const name = mat.name ?? '';
  if (!SCULPTED_OPAQUE_HAIR_RE.test(name)) return false;
  if (m.transparent || (typeof m.alphaTest === 'number' && m.alphaTest > 0)) return false;
  return mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:89

```ts
export function upgradeSculptedHairRoot(
  root: THREE.Object3D,
  swapsMap: WeakMap<THREE.Object3D, SolavisHairSwapEntry[]>,
  opts: {
    readonly mood?: SolavisSoftToonLightingMood;
    readonly softToonEnabled?: boolean;
  } = {},
): THREE.MeshStandardMaterial[] {
  const mood: SolavisSoftToonLightingMood = opts.mood ?? 'daylight';
  const strength = opts.softToonEnabled === false ? 0 : 1;
  const entries: SolavisHairSwapEntry[] = [];
  const created: THREE.MeshStandardMaterial[] = [];
  const matCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isArray = Array.isArray(obj.material);
    const mats = isArray ? (obj.material as THREE.Material[]) : [obj.material];
    const bounds = computeMeshLocalYBounds(obj);
    for (let i = 0; i < mats.length; i += 1) {
      const orig = mats[i];
      if (!orig || getSolavisHairMaterialHandle(orig)) continue;
      if (isMeshyHairMaterial(orig)) continue; // Keep baked Meshy PBR hair intact (no gradient overwrite)
      const isCard = isHairCardMaterial(orig);
      const isOpaqueSculpt = !isCard && isSculptedOpaqueHairMaterial(orig);
      if (!isCard && !isOpaqueSculpt) continue;
      const slot: SolavisHairSlot = resolveHairSlotForName(orig.name ?? '') ?? 'hair';
      let next = matCache.get(orig);
      if (!next) {
        const std = orig as THREE.MeshStandardMaterial;
        const isScalp = /scalp/i.test(orig.name ?? '');
        next = createSolavisHairMaterial({
          slot,
          alphaMode: isCard ? 'alpha-hash' : 'opaque',
          side: isCard ? THREE.DoubleSide : THREE.FrontSide,
          baseColor: std.color ? std.color.clone() : '#2B201B',
          roughness: slot === 'eyebrows' ? 0.84 : (isScalp ? 0.90 : (isCard ? 0.82 : 0.78)),
          rootAoStrength: slot === 'eyebrows' ? 0 : (isScalp ? 0.08 : (isCard ? 0.14 : 0.16)),
          rootPolarity: 'top',
          rootMinY: bounds.minY,
          rootSpanY: bounds.spanY,
          softToon: { lightingMood: mood, strength },
          outlineExcluded: isCard,
          sourceMaps: {
            map: std.map,
            normalMap: isCard ? std.normalMap : null,
            roughnessMap: isCard ? std.roughnessMap : null,
            metalnessMap: std.metalnessMap,
            aoMap: std.aoMap,
          },
        });
        next.name = orig.name;
        matCache.set(orig, next);
        created.push(next);
      }
      if (isArray) (obj.material as THREE.Material[])[i] = next;
      else obj.material = next;
      entries.push({ mesh: obj, slotIndex: isArray ? i : -1, original: orig, solavisMat: next, slot });
    }
  });

  if (entries.length > 0) {
    const prev = swapsMap.get(root) ?? [];
    swapsMap.set(root, [...prev, ...entries]);
  }
  return created;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:158

```ts
export function restoreSculptedHairRoot(
  root: THREE.Object3D,
  swapsMap: WeakMap<THREE.Object3D, SolavisHairSwapEntry[]>,
): void {
  const entries = swapsMap.get(root);
  if (!entries || entries.length === 0) return;
  const toDispose = new Set<THREE.MeshStandardMaterial>();
  for (const e of entries) {
    if (e.slotIndex >= 0 && Array.isArray(e.mesh.material)) {
      e.mesh.material[e.slotIndex] = e.original;
    } else {
      e.mesh.material = e.original;
    }
    toDispose.add(e.solavisMat);
  }
  swapsMap.delete(root);
  for (const m of toDispose) disposeSolavisHairMaterial(m);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:177

```ts
export interface HairBucketState {
  hairMaterials: THREE.Material[];
  beardMaterials: THREE.Material[];
  eyebrowMaterials: THREE.Material[];
  baselineMap: Map<THREE.Material, MaterialBaseline>;
  lastHairKey: string;
  lastBeardKey: string;
  lastEyebrowKey: string;
  hairRedrawCount: number;
  hairTex: THREE.CanvasTexture | null;
  softToonEnabled?: boolean;
  lightingMood?: SolavisSoftToonLightingMood;
  ensureHairCanvas: () => HTMLCanvasElement | null;
  ensureHairTexture: (canvas: HTMLCanvasElement) => THREE.CanvasTexture;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hair.ts:233

```ts
export function applyHairBuckets(
  state: HairBucketState,
  style: AvatarCreatorStyleV1,
  hairColorHex: string,
): void {
  const safeHairHex = sanitizeColorHex(hairColorHex, '#231D1A');
  const hairBase = sanitizeColorHex(style.hair.baseColor || safeHairHex, safeHairHex);
  const hairHi = sanitizeColorHex(style.hair.highlightColor, '#6C5442');
  const hiStrength = Number.isFinite(style.hair.highlightStrength)
    ? Math.max(0, Math.min(1, style.hair.highlightStrength))
    : 0;
  const graying = Number.isFinite(style.hair.graying)
    ? Math.max(0, Math.min(1, style.hair.graying))
    : 0;
  const softToonStrength = state.softToonEnabled === false ? 0 : 1;
  const lightingMood: SolavisSoftToonLightingMood = state.lightingMood ?? 'daylight';

  const blendedHair = mixRgb(
    mixRgb(hexToRgb(hairBase), hexToRgb(hairHi), hiStrength * 0.42),
    [208, 212, 218],
    graying * 0.78,
  );
  const hairTint = new THREE.Color().setRGB(
    blendedHair[0] / 255,
    blendedHair[1] / 255,
    blendedHair[2] / 255,
    THREE.SRGBColorSpace,
  );
  const hairShadeTint = hairTint.clone().multiplyScalar(0.68);
  const solavisBase = new THREE.Color(hairBase);
  const solavisHi = new THREE.Color(hairHi);

  const untexturedHairMats: THREE.Material[] = [];
  for (const mat of state.hairMaterials) {
    if (isMeshyHairMaterial(mat)) {
      const m = mat as MutableMat;
      const baseline = state.baselineMap.get(mat);
      let defineChanged = false;
      if (baseline?.originalMap) {
        defineChanged = setMatTextures(m, { map: baseline.originalMap, shadeMultiplyTexture: baseline.originalMap });
      }
      m.color?.setRGB(1, 1, 1);
      if (m.transparent !== false) { m.transparent = false; defineChanged = true; }
      if (m.alphaTest !== 0) { m.alphaTest = 0; defineChanged = true; }
      if (m.depthWrite !== true) m.depthWrite = true;
      if (m.side !== THREE.DoubleSide) { m.side = THREE.DoubleSide; defineChanged = true; }
      if (defineChanged) mat.needsUpdate = true;
      continue;
    }
    if (mat instanceof THREE.MeshStandardMaterial && getSolavisHairMaterialHandle(mat)) {
      const isStreakMat = /streak/i.test(mat.name ?? '');
      if (isStreakMat) {
        const streakMix = hiStrength <= 0 ? 0 : Math.min(1, hiStrength * 1.45);
        const streakRgb = mixRgb(hexToRgb(hairBase), hexToRgb(hairHi), streakMix);
        const streakBase = new THREE.Color().setRGB(
          streakRgb[0] / 255,
          streakRgb[1] / 255,
          streakRgb[2] / 255,
          THREE.SRGBColorSpace,
        );
        updateSolavisHairMaterial(mat, {
          baseColor: streakBase,
          highlightColor: solavisHi,
          highlightStrength: hiStrength <= 0 ? 0 : Math.min(0.32, hiStrength * 0.24),
          graying,
          softToon: { lightingMood, strength: softToonStrength },
        });
      } else {
        updateSolavisHairMaterial(mat, {
          baseColor: solavisBase,
          highlightColor: solavisHi,
          highlightStrength: hiStrength <= 0 ? 0 : Math.min(0.24, hiStrength * 0.16),
          graying,
          softToon: { lightingMood, strength: softToonStrength },
        });
      }
      continue;
    }
    const baseline = state.baselineMap.get(mat);
    const m = mat as MutableMat;
    if (baseline?.originalMap) {
      let defineChanged = setMatTextures(m, {
        map: baseline.originalMap,
        shadeMultiplyTexture: baseline.originalMap,
      });
      if (applyAlphaCutoutFlags(m, baseline)) defineChanged = true;
      m.color?.copy(hairTint);
      if (m.shadeColorFactor) m.shadeColorFactor.copy(hairShadeTint);
      if (defineChanged) mat.needsUpdate = true;
    } else {
      untexturedHairMats.push(mat);
    }
  }

  const hairKey = `${hairBase}|${hairHi}|${hiStrength}|${graying}|${softToonStrength}|${lightingMood}`;
  if (untexturedHairMats.length > 0 && hairKey !== state.lastHairKey) {
    state.lastHairKey = hairKey;
    state.hairRedrawCount += 1;
    const hCanvas = state.ensureHairCanvas();
    const ctx = hCanvas?.getContext('2d');
    if (hCanvas && ctx) {
      drawHairGradient(ctx, hairBase, hairHi, hiStrength, graying);
      state.hairTex = state.ensureHairTexture(hCanvas);
      state.hairTex.needsUpdate = true;
    }
  }
  if (untexturedHairMats.length > 0 && state.hairTex) {
    for (const mat of untexturedHairMats) {
      const m = mat as MutableMat;
      const defineChanged = setMatTextures(m, {
        map: state.hairTex,
        shadeMultiplyTexture: state.hairTex,
      });
      m.color?.set('#ffffff');
      if (m.shadeColorFactor) m.shadeColorFactor.copy(hairShadeTint);
      if (defineChanged) mat.needsUpdate = true;
    }
  }

  const beardHex = sanitizeColorHex(style.hair.beardColor, hairBase);
  const beardKey = `${beardHex}|${graying}|${softToonStrength}|${lightingMood}`;
  if (state.beardMaterials.length > 0 && beardKey !== state.lastBeardKey) {
    state.lastBeardKey = beardKey;
    applyBucketTint(state.beardMaterials, state.baselineMap, beardHex, graying, softToonStrength, lightingMood);
  }

  const eyebrowHex = sanitizeColorHex(style.hair.eyebrowColor, hairBase);
  const eyebrowKey = `${eyebrowHex}|${graying}|${softToonStrength}|${lightingMood}`;
  if (state.eyebrowMaterials.length > 0 && eyebrowKey !== state.lastEyebrowKey) {
    state.lastEyebrowKey = eyebrowKey;
    applyBucketTint(state.eyebrowMaterials, state.baselineMap, eyebrowHex, graying, softToonStrength, lightingMood);
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts:14

```ts
export function drawHeroFaceLipCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  safeSkinHex: string,
  heroFaceImg: HTMLImageElement,
  heroDetail: number,
): void {
  ctx.fillStyle = safeSkinHex;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = Math.max(0, Math.min(1, heroDetail));
  ctx.drawImage(heroFaceImg, 0, 0, size, size);
  ctx.globalAlpha = 1;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts:28

```ts
export function applyHeroFaceLipMaterials(lipMaterials: readonly Material[], lipAlbedoTex: Texture): void {
  for (const mat of lipMaterials) {
    const m = mat as MeshStandardMaterial & { shadeMultiplyTexture?: Texture | null };
    if (m.color) m.color.set('#ffffff');
    m.map = lipAlbedoTex;
    if ('shadeMultiplyTexture' in m) m.shadeMultiplyTexture = lipAlbedoTex;
    m.roughness = 0.42;
    m.metalness = 0;
    m.needsUpdate = true;
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts:40

```ts
export function resolveHeroFaceDeltaUrl(presetId: HeroFacePresetId): string {
  if (!isHeroFacePresetId(presetId)) {
    throw new Error(`Unsupported heroFacePresetId: ${String(presetId)}`);
  }
  return `/assets/avatars/species/hero-faces/${presetId}-face-delta.json`;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts:47

```ts
export function resolveHeroFaceAlbedoUrl(presetId: HeroFacePresetId): string {
  if (!isHeroFacePresetId(presetId)) {
    throw new Error(`Unsupported heroFacePresetId: ${String(presetId)}`);
  }
  return `/assets/avatars/species/hero-faces/${presetId}-face-albedo.webp`;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts:54

```ts
export class AvatarHeroFaceRuntime {
  private readonly deltaController = new SolavisHeroFaceController();
  private readonly albedoImages = new Map<string, HTMLImageElement>();
  private readonly failedUrls = new Set<string>();
  private activePresetId: HeroFacePresetId | null = null;
  private disposed = false;

  bind(root: Object3D | null, eyeBoneNodes?: { left?: Object3D | null; right?: Object3D | null }): void {
    this.deltaController.bind(root, eyeBoneNodes);
  }

  registerEyebrowRoot(root: Object3D): void {
    this.deltaController.registerEyebrowRoot(root);
  }

  unregisterEyebrowRoot(root: Object3D): void {
    this.deltaController.unregisterEyebrowRoot(root);
  }

  applyAaaMaterialOverrides(): void {
    this.deltaController.applyAaaMaterialOverrides();
  }

  /**
   * Ensure delta JSON and feathered albedo WebP are fetched & applied for `presetId`.
   * Scales residual geometry & returned albedo by `detailStrength` (`0..1`).
   */
  syncPreset(
    presetId: HeroFacePresetId | undefined,
    onReady?: () => void,
    detailStrength = 1,
  ): HTMLImageElement | null {
    if (this.disposed) return null;
    const clampedStrength = Number.isFinite(detailStrength) ? Math.max(0, Math.min(1, detailStrength)) : 1;
    this.deltaController.setDetailStrength(clampedStrength);
    const next = presetId && isHeroFacePresetId(presetId) ? presetId : null;
    if (!next) {
      if (this.activePresetId !== null) {
        this.activePresetId = null;
        this.deltaController.applyUrl(null);
      }
      return null;
    }
    this.activePresetId = next;
    this.deltaController.applyUrl(resolveHeroFaceDeltaUrl(next), () => {
      if (!this.disposed && this.activePresetId === next) onReady?.();
    });
    if (clampedStrength <= 1e-4) return null;
    return this.ensureAlbedoImage(resolveHeroFaceAlbedoUrl(next), next, onReady);
  }

  private ensureAlbedoImage(
    url: string,
    presetId: HeroFacePresetId,
    onReady?: () => void,
  ): HTMLImageElement | null {
    if (typeof Image === 'undefined' || this.failedUrls.has(url)) return null;
    const hit = this.albedoImages.get(url);
    if (hit) {
      return hit.complete && hit.naturalWidth > 0 ? hit : null;
    }
    const img = new Image();
    img.onload = () => {
      if (!this.disposed && this.activePresetId === presetId && this.albedoImages.get(url) === img) {
        onReady?.();
      }
    };
    img.onerror = () => {
      img.onload = null;
      img.onerror = null;
      this.albedoImages.delete(url);
      this.failedUrls.add(url);
    };
    img.src = url;
    this.albedoImages.set(url, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  reset(): void {
    this.activePresetId = null;
    this.deltaController.applyUrl(null);
    this.failedUrls.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.activePresetId = null;
    this.deltaController.dispose();
    for (const img of this.albedoImages.values()) {
      img.onload = null;
      img.onerror = null;
    }
    this.albedoImages.clear();
    this.failedUrls.clear();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:12

```ts
export const STANDARD_HERO_CANVAS_SIZE = 1024;
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:13

```ts
export const HIGH_RES_HERO_CANVAS_SIZE = 2048;
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:15

```ts
export type CreatorShaderCanvasSlot =
  | 'skinAlbedo' | 'skinEmissive' | 'skinRoughness' | 'skinAo' | 'skinNormal'
  | 'lipNormal' | 'lipAlbedo' | 'faceAlbedo' | 'faceEmissive'
  | 'eyeLeft' | 'eyeRight' | 'hair';
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:20

```ts
export type CreatorShaderTextureSlot =
  | 'skinAlbedo' | 'skinEmissive' | 'skinRoughness' | 'skinAo' | 'skinNormal'
  | 'lipNormal' | 'lipAlbedo' | 'eyeLeft' | 'eyeRight' | 'hair';
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:24

```ts
export interface CreatorShaderStyleInput {
  style: AvatarCreatorStyleV1;
  skinColorHex: string;
  hairColorHex: string;
  hairTraitId?: string | null;
  age: number;
  renderMode?: 'mtoon' | 'pbr';
  muscleWeights?: Partial<MuscleSliderWeights>;
  masterVariant?: MasterVariantId | null;
  qualityTier?: 'high' | 'balanced' | 'medium' | 'lite';
  preferHighResHero?: boolean;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:37

```ts
export interface FaceUvLutEntry {
  readonly lut: Int32Array;
  readonly feather: Uint8Array;
  readonly coveredTexels: Int32Array;
  readonly hasCoverage: boolean;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:44

```ts
export interface StubbleMaskEntry {
  readonly texels: Int32Array;
  readonly alpha: Uint8Array;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:49

```ts
export function resolveHeroSkinCanvasSize(opts: {
  readonly hasHeroFace: boolean;
  readonly heroDetailStrength: number;
  readonly qualityTier?: 'high' | 'balanced' | 'medium' | 'lite';
  readonly preferHighRes?: boolean;
}): number {
  if (!opts.hasHeroFace || opts.heroDetailStrength <= 0.01) {
    return STANDARD_HERO_CANVAS_SIZE;
  }
  if (opts.preferHighRes === true) return HIGH_RES_HERO_CANVAS_SIZE;
  if (opts.preferHighRes === false) return STANDARD_HERO_CANVAS_SIZE;
  return opts.qualityTier === 'lite' ? STANDARD_HERO_CANVAS_SIZE : HIGH_RES_HERO_CANVAS_SIZE;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:63

```ts
export function isCanvasSizeMatch(canvas: HTMLCanvasElement | null, size: number): boolean {
  return Boolean(canvas && canvas.width === size && canvas.height === size);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts:67

```ts
export function needsTextureRecreate(tex: THREE.CanvasTexture | null, canvas: HTMLCanvasElement): boolean {
  if (!tex) return true;
  return tex.image !== canvas;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:10

```ts
export interface MaterialBaseline {
  material: THREE.Material;
  originalMap: THREE.Texture | null;
  originalEmissiveMap: THREE.Texture | null;
  originalShadeMultiplyTexture: THREE.Texture | null;
  originalNormalMap: THREE.Texture | null;
  originalNormalScale: THREE.Vector2 | null;
  originalRoughnessMap: THREE.Texture | null;
  originalMetalnessMap: THREE.Texture | null;
  originalAoMap: THREE.Texture | null;
  originalAoMapIntensity: number;
  originalEnvMapIntensity: number;
  originalSheen: number;
  originalSheenRoughness: number;
  originalSheenColor: THREE.Color | null;
  originalClearcoat: number;
  originalClearcoatRoughness: number;
  originalIor: number;
  originalShadeColorFactor: THREE.Color | null;
  originalColor: THREE.Color | null;
  originalEmissive: THREE.Color | null;
  originalEmissiveIntensity: number;
  originalMetalness: number;
  originalRoughness: number;
  originalAlphaTest: number;
  originalTransparent: boolean;
  originalDepthWrite: boolean;
  originalSide: THREE.Side;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:40

```ts
export type MutableMat = THREE.Material & {
  map?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  shadeMultiplyTexture?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: THREE.Vector2;
  roughnessMap?: THREE.Texture | null;
  metalnessMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  aoMapIntensity?: number;
  envMapIntensity?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: THREE.Color;
  clearcoat?: number;
  clearcoatRoughness?: number;
  ior?: number;
  shadeColorFactor?: THREE.Color;
  color?: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
  alphaTest: number;
  transparent: boolean;
  depthWrite: boolean;
  side: THREE.Side;
};
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:69

```ts
export function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:73

```ts
export function isMtoonMaterialLike(material: THREE.Material): boolean {
  const rec = material as THREE.Material & {
    isMToonMaterial?: boolean;
    shadeColorFactor?: unknown;
    shadingToonyFactor?: unknown;
  };
  return (
    rec.isMToonMaterial === true ||
    material.type === 'MToonMaterial' ||
    ('shadeColorFactor' in rec && 'shadingToonyFactor' in rec)
  );
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:91

```ts
export function upgradeStandardToPhysicalMaterial(
  mat: THREE.Material,
): THREE.MeshPhysicalMaterial | null {
  if (isMtoonMaterialLike(mat)) return null;
  if (mat instanceof THREE.MeshPhysicalMaterial) return null;
  if (!(mat instanceof THREE.MeshStandardMaterial)) return null;

  const physical = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color.clone(),
    map: mat.map,
    normalMap: mat.normalMap,
    normalMapType: mat.normalMapType,
    normalScale: mat.normalScale.clone(),
    roughnessMap: mat.roughnessMap,
    metalnessMap: mat.metalnessMap,
    alphaMap: mat.alphaMap,
    aoMap: mat.aoMap,
    aoMapIntensity: mat.aoMapIntensity,
    emissive: mat.emissive.clone(),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity,
    roughness: mat.roughness,
    metalness: mat.metalness,
    opacity: mat.opacity,
    envMapIntensity: mat.envMapIntensity,
    side: mat.side,
    alphaTest: mat.alphaTest,
    transparent: mat.transparent,
    depthWrite: mat.depthWrite,
    vertexColors: mat.vertexColors,
    toneMapped: mat.toneMapped,
    flatShading: mat.flatShading,
    fog: mat.fog,
    visible: mat.visible,
    userData: { ...mat.userData },
  });
  return physical;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:131

```ts
export function captureBaseline(material: THREE.Material): MaterialBaseline {
  const m = material as MutableMat;
  return {
    material,
    originalMap: m.map ?? null,
    originalEmissiveMap: m.emissiveMap ?? null,
    originalShadeMultiplyTexture: m.shadeMultiplyTexture ?? null,
    originalNormalMap: m.normalMap ?? null,
    originalNormalScale: m.normalScale ? m.normalScale.clone() : null,
    originalRoughnessMap: m.roughnessMap ?? null,
    originalMetalnessMap: m.metalnessMap ?? null,
    originalAoMap: m.aoMap ?? null,
    originalAoMapIntensity: typeof m.aoMapIntensity === 'number' ? m.aoMapIntensity : 1,
    originalEnvMapIntensity: typeof m.envMapIntensity === 'number' ? m.envMapIntensity : 1,
    originalSheen: typeof m.sheen === 'number' ? m.sheen : 0,
    originalSheenRoughness: typeof m.sheenRoughness === 'number' ? m.sheenRoughness : 0.5,
    originalSheenColor: m.sheenColor ? m.sheenColor.clone() : null,
    originalClearcoat: typeof m.clearcoat === 'number' ? m.clearcoat : 0,
    originalClearcoatRoughness:
      typeof m.clearcoatRoughness === 'number' ? m.clearcoatRoughness : 0,
    originalIor: typeof m.ior === 'number' ? m.ior : 1.5,
    originalShadeColorFactor: m.shadeColorFactor ? m.shadeColorFactor.clone() : null,
    originalColor: m.color ? m.color.clone() : null,
    originalEmissive: m.emissive ? m.emissive.clone() : null,
    originalEmissiveIntensity: typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 0,
    originalMetalness: typeof m.metalness === 'number' ? m.metalness : 0,
    originalRoughness: typeof m.roughness === 'number' ? m.roughness : 0.72,
    originalAlphaTest: typeof m.alphaTest === 'number' ? m.alphaTest : 0,
    originalTransparent: Boolean(m.transparent),
    originalDepthWrite: typeof m.depthWrite === 'boolean' ? m.depthWrite : true,
    originalSide: m.side,
  };
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:165

```ts
export function restoreBaseline(b: MaterialBaseline): void {
  const m = b.material as MutableMat;
  let defineChanged = false;
  if ('map' in m) {
    if (Boolean(m.map) !== Boolean(b.originalMap)) defineChanged = true;
    m.map = b.originalMap;
  }
  if ('emissiveMap' in m) {
    if (Boolean(m.emissiveMap) !== Boolean(b.originalEmissiveMap)) defineChanged = true;
    m.emissiveMap = b.originalEmissiveMap;
  }
  if ('shadeMultiplyTexture' in m) {
    if (Boolean(m.shadeMultiplyTexture) !== Boolean(b.originalShadeMultiplyTexture)) {
      defineChanged = true;
    }
    m.shadeMultiplyTexture = b.originalShadeMultiplyTexture;
  }
  if ('normalMap' in m) {
    if (Boolean(m.normalMap) !== Boolean(b.originalNormalMap)) defineChanged = true;
    m.normalMap = b.originalNormalMap;
  }
  if (m.normalScale && b.originalNormalScale) {
    m.normalScale.copy(b.originalNormalScale);
  }
  if ('roughnessMap' in m) {
    if (Boolean(m.roughnessMap) !== Boolean(b.originalRoughnessMap)) defineChanged = true;
    m.roughnessMap = b.originalRoughnessMap;
  }
  if ('metalnessMap' in m) {
    if (Boolean(m.metalnessMap) !== Boolean(b.originalMetalnessMap)) defineChanged = true;
    m.metalnessMap = b.originalMetalnessMap;
  }
  if ('aoMap' in m) {
    if (Boolean(m.aoMap) !== Boolean(b.originalAoMap)) defineChanged = true;
    m.aoMap = b.originalAoMap;
  }
  if ('aoMapIntensity' in m) m.aoMapIntensity = b.originalAoMapIntensity;
  if ('envMapIntensity' in m) m.envMapIntensity = b.originalEnvMapIntensity;
  if ('sheen' in m) m.sheen = b.originalSheen;
  if ('sheenRoughness' in m) m.sheenRoughness = b.originalSheenRoughness;
  if (m.sheenColor && b.originalSheenColor) m.sheenColor.copy(b.originalSheenColor);
  if ('clearcoat' in m) m.clearcoat = b.originalClearcoat;
  if ('clearcoatRoughness' in m) m.clearcoatRoughness = b.originalClearcoatRoughness;
  if ('ior' in m) m.ior = b.originalIor;
  if (m.shadeColorFactor && b.originalShadeColorFactor) {
    m.shadeColorFactor.copy(b.originalShadeColorFactor);
  }
  if (m.color && b.originalColor) m.color.copy(b.originalColor);
  if (m.emissive && b.originalEmissive) m.emissive.copy(b.originalEmissive);
  if ('emissiveIntensity' in m) m.emissiveIntensity = b.originalEmissiveIntensity;
  if ('metalness' in m) m.metalness = b.originalMetalness;
  if ('roughness' in m) m.roughness = b.originalRoughness;
  if (m.alphaTest !== b.originalAlphaTest) {
    m.alphaTest = b.originalAlphaTest;
    defineChanged = true;
  }
  if (m.transparent !== b.originalTransparent) {
    m.transparent = b.originalTransparent;
    defineChanged = true;
  }
  m.depthWrite = b.originalDepthWrite;
  if (m.side !== b.originalSide) {
    m.side = b.originalSide;
    defineChanged = true;
  }
  if (defineChanged) {
    b.material.needsUpdate = true;
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:240

```ts
export function isBeardMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_BEARD_MAT_RE.test(trimmed)) return true;
  return trimmed.toLowerCase().includes('beard') && !HAIR_ACCESSORY_EXCL_RE.test(trimmed);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:247

```ts
export function isEyebrowMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_EYEBROW_MAT_RE.test(trimmed)) return true;
  return trimmed.toLowerCase().includes('eyebrow') && !HAIR_ACCESSORY_EXCL_RE.test(trimmed);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:254

```ts
export function isHairMaterialName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (EXACT_HAIR_MAT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return (lower.includes('hair') || lower.includes('beard')) && !HAIR_ACCESSORY_EXCL_RE.test(lower);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:262

```ts
export function isFacialHairMaterialName(name: string): boolean {
  return isBeardMaterialName(name) || isEyebrowMaterialName(name);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:266

```ts
export function applyAlphaCutoutFlags(
  m: MutableMat,
  baseline: MaterialBaseline | undefined,
): boolean {
  const hasAlpha = Boolean(
    baseline && (baseline.originalAlphaTest > 0 || baseline.originalTransparent),
  );
  if (!hasAlpha) return false;
  let defineChanged = false;
  if (m.alphaTest !== 0.42) {
    m.alphaTest = 0.42;
    defineChanged = true;
  }
  if (m.transparent) {
    m.transparent = false;
    defineChanged = true;
  }
  m.depthWrite = true;
  if (m.side !== THREE.DoubleSide) {
    m.side = THREE.DoubleSide;
    defineChanged = true;
  }
  return defineChanged;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:291

```ts
export function setMatTextures(
  m: MutableMat,
  next: {
    map?: THREE.Texture | null;
    emissiveMap?: THREE.Texture | null;
    shadeMultiplyTexture?: THREE.Texture | null;
    normalMap?: THREE.Texture | null;
    roughnessMap?: THREE.Texture | null;
    metalnessMap?: THREE.Texture | null;
    aoMap?: THREE.Texture | null;
  },
): boolean {
  let defineChanged = false;
  if ('map' in next && 'map' in m) {
    if (Boolean(m.map) !== Boolean(next.map)) defineChanged = true;
    m.map = next.map ?? null;
  }
  if ('emissiveMap' in next && 'emissiveMap' in m) {
    if (Boolean(m.emissiveMap) !== Boolean(next.emissiveMap)) defineChanged = true;
    m.emissiveMap = next.emissiveMap ?? null;
  }
  if ('shadeMultiplyTexture' in next && 'shadeMultiplyTexture' in m) {
    if (Boolean(m.shadeMultiplyTexture) !== Boolean(next.shadeMultiplyTexture)) {
      defineChanged = true;
    }
    m.shadeMultiplyTexture = next.shadeMultiplyTexture ?? null;
  }
  if ('normalMap' in next && 'normalMap' in m) {
    if (Boolean(m.normalMap) !== Boolean(next.normalMap)) defineChanged = true;
    m.normalMap = next.normalMap ?? null;
  }
  if ('roughnessMap' in next && 'roughnessMap' in m) {
    if (Boolean(m.roughnessMap) !== Boolean(next.roughnessMap)) defineChanged = true;
    m.roughnessMap = next.roughnessMap ?? null;
  }
  if ('metalnessMap' in next && 'metalnessMap' in m) {
    if (Boolean(m.metalnessMap) !== Boolean(next.metalnessMap)) defineChanged = true;
    m.metalnessMap = next.metalnessMap ?? null;
  }
  if ('aoMap' in next && 'aoMap' in m) {
    if (Boolean(m.aoMap) !== Boolean(next.aoMap)) defineChanged = true;
    m.aoMap = next.aoMap ?? null;
  }
  return defineChanged;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:337

```ts
export function createOffscreenCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:345

```ts
export function sanitizeColorHex(hex: string | undefined, fallback: string): string {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:351

```ts
export function hexToRgb(hex: string): [number, number, number] {
  const safe = sanitizeColorHex(hex, '#FFFFFF');
  const n = parseInt(safe.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:357

```ts
export function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:370

```ts
export function rgbCss(rgb: readonly [number, number, number], alpha = 1): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha))})`;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:374

```ts
export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:384

```ts
export function computeNaturalLipRgb(skinRgb: [number, number, number]): [number, number, number] {
  const [r, g, b] = skinRgb;
  const warmth = r - (g + b) * 0.5;
  const w = smoothstep01((warmth - 8) / 20);
  const coolTarget: [number, number, number] = [
    Math.round(r * 0.78),
    Math.round(g * 0.78),
    Math.round(b * 0.78),
  ];
  const warmTarget: [number, number, number] = [
    Math.round(r * 0.90),
    Math.round(g * 0.72),
    Math.round(b * 0.73),
  ];
  const target = mixRgb(coolTarget, warmTarget, w);
  return mixRgb(skinRgb, target, 0.42);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-materials.ts:403

```ts
export function computeNaturalNailRgb(skinRgb: [number, number, number]): [number, number, number] {
  const [r, g, b] = skinRgb;
  const warmth = r - (g + b) * 0.5;
  const w = smoothstep01((warmth - 6) / 22);
  const warmPlate = mixRgb(skinRgb, [238, 214, 202], 0.34);
  const coolPlate = mixRgb(skinRgb, [215, 220, 228], 0.24);
  return mixRgb(coolPlate, warmPlate, w);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:16

```ts
export type MasterVariantId = 'masculine' | 'feminine' | 'neutral';
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:18

```ts
export interface MuscleSliderWeights {
  muscleDefinition: number;
  chestMuscle: number;
  absDefinition: number;
  shoulderMuscle: number;
  backMuscle: number;
  upperArmMuscle: number;
  forearmMuscle: number;
  thighMuscle: number;
  calfMuscle: number;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:30

```ts
export interface MuscleRegionIntensities {
  chest: number;
  abs: number;
  shoulder: number;
  upperArm: number;
  forearm: number;
  back: number;
  glute: number;
  thigh: number;
  calf: number;
  maxActive: number;
  cacheKey: string;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:51

```ts
export function inferMasterVariantFromUrl(url: string | null | undefined): MasterVariantId | null {
  if (!url) return null;
  if (url.includes('sagatree-master-masculine-v1')) return 'masculine';
  if (url.includes('sagatree-master-feminine-v1')) return 'feminine';
  if (url.includes('sagatree-master-neutral-v1')) return 'neutral';
  return null;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:59

```ts
export function extractMuscleWeightsFromBody(
  body: Readonly<Record<string, number | undefined>> | undefined,
): Partial<MuscleSliderWeights> {
  if (!body) return {};
  return {
    muscleDefinition: body.muscleDefinition,
    chestMuscle: body.chestMuscle,
    absDefinition: body.absDefinition,
    shoulderMuscle: body.shoulderMuscle,
    backMuscle: body.backMuscle,
    upperArmMuscle: body.upperArmMuscle,
    forearmMuscle: body.forearmMuscle,
    thighMuscle: body.thighMuscle,
    calfMuscle: body.calfMuscle,
  };
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:76

```ts
export function resolveMuscleRegionIntensities(
  weights: Partial<MuscleSliderWeights> | undefined,
  variant: MasterVariantId | null,
  visibilityOverrides?: AvatarMuscleVisibilityMapV1,
): MuscleRegionIntensities {
  const inherited = resolveDefaultMuscleRegionVisibility(
    weights as Readonly<Record<string, number | undefined>> | undefined,
    variant,
  );

  // Explicit per-region visibility (0..1) overrides inherited morph relief directly with NO Math.max/min lock.
  const resolveRegion = (visKey: MuscleVisibilityKey): number => {
    if (visibilityOverrides && Object.prototype.hasOwnProperty.call(visibilityOverrides, visKey)) {
      const ov = visibilityOverrides[visKey];
      if (typeof ov === 'number' && Number.isFinite(ov)) return clamp01(ov);
    }
    return inherited[visKey];
  };

  const chest = resolveRegion('chestDefinition');
  const abs = resolveRegion('absDefinition');
  const shoulder = resolveRegion('shoulderDefinition');
  const upperArm = resolveRegion('upperArmDefinition');
  const forearm = resolveRegion('forearmDefinition');
  const back = resolveRegion('backDefinition');
  const glute = resolveRegion('gluteDefinition');
  const thigh = resolveRegion('thighDefinition');
  const calf = resolveRegion('calfDefinition');
  const maxActive = Math.max(chest, abs, shoulder, upperArm, forearm, back, glute, thigh, calf);

  const q = (v: number) => Math.round(v * 100);
  const cacheKey = `${variant ?? 'none'}|${q(chest)},${q(abs)},${q(shoulder)},${q(upperArm)},${q(forearm)},${q(back)},${q(glute)},${q(thigh)},${q(calf)}`;
  return { chest, abs, shoulder, upperArm, forearm, back, glute, thigh, calf, maxActive, cacheKey };
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts:151

```ts
export class AvatarMuscleReliefCache {
  private variant: MasterVariantId | null = null;
  private bundle: LoadedMuscleBundle | null = null;
  private loadingVariant: MasterVariantId | null = null;
  private failedVariant: MasterVariantId | null = null;
  private loadToken = 0;
  private disposed = false;

  getVariant(): MasterVariantId | null {
    return this.variant;
  }

  hasReadyBundle(variant: MasterVariantId | null): boolean {
    return Boolean(variant && this.bundle && this.bundle.variant === variant);
  }

  ensureLoaded(variant: MasterVariantId | null, onReady: () => void): void {
    if (this.disposed || !variant) return;
    if (this.variant !== variant) {
      this.failedVariant = null;
    }
    this.variant = variant;
    // Cancel any stale in-flight request when reverting to an already-loaded variant (A->B->A race).
    if (this.loadingVariant && this.loadingVariant !== variant) {
      this.loadToken += 1;
      this.loadingVariant = null;
    }
    if (this.bundle?.variant === variant || this.loadingVariant === variant || this.failedVariant === variant) {
      return;
    }
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;

    this.loadingVariant = variant;
    const token = ++this.loadToken;
    const prefix = `${MUSCLE_MAP_BASE}/sagatree-master-${variant}-muscle`;

    void Promise.all([
      loadImg(`${prefix}-normal.jpg`),
      loadImg(`${prefix}-ao.jpg`),
      loadImg(`${prefix}-mask-a.png`),
      loadImg(`${prefix}-mask-b.png`),
      loadImg(`${prefix}-mask-c.png`),
    ]).then(([normImg, aoImg, maskAImg, maskBImg, maskCImg]) => {
      if (this.disposed || token !== this.loadToken) return;
      this.loadingVariant = null;
      if (!normImg || !aoImg || !maskAImg || !maskBImg || !maskCImg) {
        this.failedVariant = variant;
        return;
      }
      const normalData = readImagePixels(normImg, 1024);
      const aoData = readImagePixels(aoImg, 1024);
      const maskAData = readImagePixels(maskAImg, 512);
      const maskBData = readImagePixels(maskBImg, 512);
      const maskCData = readImagePixels(maskCImg, 512);
      if (!normalData || !aoData || !maskAData || !maskBData || !maskCData) {
        this.failedVariant = variant;
        return;
      }
      this.failedVariant = null;
      this.bundle = {
        variant,
        normalW: 1024,
        normalH: 1024,
        normalData,
        aoData,
        maskW: 512,
        maskH: 512,
        maskAData,
        maskBData,
        maskCData,
      };
      onReady();
    });
  }

  /**
   * Composite warm anatomical crease shading directly onto `skinAlbedoCtx` (works in BOTH
   * Soft-Toon default mode & PBR mode — matches the warm peach-sienna shadows in Golden Refs).
   */
  compositeOntoSkinAlbedo(
    ctx: CanvasRenderingContext2D,
    size: number,
    baseRgb: [number, number, number],
    intensities: MuscleRegionIntensities,
    isPbrMode: boolean,
  ): void {
    const b = this.bundle;
    if (!b || intensities.maxActive < 0.01) return;

    const img = ctx.getImageData(0, 0, size, size);
    const px = img.data;
    const strength = isPbrMode ? 0.42 : 0.52;
    const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
    // Scale warmth smoothly for pale, medium, deep & fantasy skin tones without gray mud.
    const shadR = baseRgb[0] * (0.62 - 0.04 * lum);
    const shadG = baseRgb[1] * (0.44 - 0.04 * lum);
    const shadB = baseRgb[2] * (0.37 - 0.02 * lum);

    const wChest = intensities.chest;
    const wAbs = intensities.abs;
    const wShoulder = intensities.shoulder;
    const wUpperArm = intensities.upperArm;
    const wForearm = intensities.forearm;
    const wBack = intensities.back;
    const wGlute = intensities.glute;
    const wThigh = intensities.thigh;
    const wCalf = intensities.calf;

    const aoData = b.aoData;
    const ma = b.maskAData;
    const mb = b.maskBData;
    const mc = b.maskCData;
    const nStride = b.normalW;
    const mStride = b.maskW;

    for (let y = 0; y < size; y += 1) {
      const sy = size === nStride ? y : Math.min(nStride - 1, Math.floor((y * nStride) / size));
      const my = Math.min(mStride - 1, Math.floor((y * mStride) / size));
      const rowP = y * size;
      const rowN = sy * nStride;
      const rowM = my * mStride;
      for (let x = 0; x < size; x += 1) {
        const sx = size === nStride ? x : Math.min(nStride - 1, Math.floor((x * nStride) / size));
        const aoV = aoData[(rowN + sx) * 4];
        if (aoV >= 250) continue; // fast skip: peak / flat skin!

        const mx = Math.min(mStride - 1, Math.floor((x * mStride) / size));
        const mIdx = (rowM + mx) * 4;
        const localW =
          (ma[mIdx] / 255) * wChest +
          (ma[mIdx + 1] / 255) * wAbs +
          (ma[mIdx + 2] / 255) * wShoulder +
          (mb[mIdx] / 255) * wForearm +
          (mb[mIdx + 1] / 255) * wThigh +
          (mb[mIdx + 2] / 255) * wCalf +
          (mc[mIdx] / 255) * wBack +
          (mc[mIdx + 1] / 255) * wUpperArm +
          (mc[mIdx + 2] / 255) * wGlute;
        if (localW < 0.01) continue;

        const crease = 1 - aoV / 255;
        const t = Math.min(0.72, crease * Math.min(1.0, localW) * strength);
        const pIdx = (rowP + x) * 4;
        px[pIdx] = Math.round(px[pIdx] * (1 - t) + shadR * t);
        px[pIdx + 1] = Math.round(px[pIdx + 1] * (1 - t) + shadG * t);
        px[pIdx + 2] = Math.round(px[pIdx + 2] * (1 - t) + shadB * t);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /**
   * Blend per-region muscle tangent normal onto `normalCtx` (using RNM-lite additive tangent delta).
   */
  compositeOntoSkinNormal(
    ctx: CanvasRenderingContext2D,
    size: number,
    intensities: MuscleRegionIntensities,
  ): void {
    const b = this.bundle;
    if (!b || intensities.maxActive < 0.01) return;

    const img = ctx.getImageData(0, 0, size, size);
    const px = img.data;
    const nd = b.normalData;
    const ma = b.maskAData;
    const mb = b.maskBData;
    const mc = b.maskCData;
    const nStride = b.normalW;
    const mStride = b.maskW;

    const wChest = intensities.chest;
    const wAbs = intensities.abs;
    const wShoulder = intensities.shoulder;
    const wUpperArm = intensities.upperArm;
    const wForearm = intensities.forearm;
    const wBack = intensities.back;
    const wGlute = intensities.glute;
    const wThigh = intensities.thigh;
    const wCalf = intensities.calf;

    for (let y = 0; y < size; y += 1) {
      const sy = size === nStride ? y : Math.min(nStride - 1, Math.floor((y * nStride) / size));
      const my = Math.min(mStride - 1, Math.floor((y * mStride) / size));
      const rowP = y * size;
      const rowN = sy * nStride;
      const rowM = my * mStride;
      for (let x = 0; x < size; x += 1) {
        const sx = size === nStride ? x : Math.min(nStride - 1, Math.floor((x * nStride) / size));
        const nIdx = (rowN + sx) * 4;
        const dx = nd[nIdx] / 127.5 - 1;
        const dy = nd[nIdx + 1] / 127.5 - 1;
        if (Math.abs(dx) < 0.012 && Math.abs(dy) < 0.012) continue;

        const mx = Math.min(mStride - 1, Math.floor((x * mStride) / size));
        const mIdx = (rowM + mx) * 4;
        const localW = Math.min(
          1,
          (ma[mIdx] / 255) * wChest +
            (ma[mIdx + 1] / 255) * wAbs +
            (ma[mIdx + 2] / 255) * wShoulder +
            (mb[mIdx] / 255) * wForearm +
            (mb[mIdx + 1] / 255) * wThigh +
            (mb[mIdx + 2] / 255) * wCalf +
            (mc[mIdx] / 255) * wBack +
            (mc[mIdx + 1] / 255) * wUpperArm +
            (mc[mIdx + 2] / 255) * wGlute,
        );
        if (localW < 0.01) continue;

        const pIdx = (rowP + x) * 4;
        const bx = px[pIdx] / 127.5 - 1 + dx * localW * 0.82;
        const by = px[pIdx + 1] / 127.5 - 1 + dy * localW * 0.82;
        const cx = Math.max(-0.92, Math.min(0.92, bx));
        const cy = Math.max(-0.92, Math.min(0.92, by));
        const cz = Math.sqrt(Math.max(0.16, 1 - cx * cx - cy * cy));
        px[pIdx] = Math.round((cx * 0.5 + 0.5) * 255);
        px[pIdx + 1] = Math.round((cy * 0.5 + 0.5) * 255);
        px[pIdx + 2] = Math.round((cz * 0.5 + 0.5) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  reset(): void {
    this.loadToken += 1;
    this.bundle = null;
    this.loadingVariant = null;
    this.failedVariant = null;
    this.variant = null;
  }

  dispose(): void {
    this.disposed = true;
    this.reset();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:23

```ts
export const PBR_SKIN_SIZE = 1024;
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:24

```ts
export const PBR_FACE_SIZE = 768;
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:25

```ts
export const LIP_NORMAL_SIZE = 256;
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:26

```ts
export const HAIR_GRAD_SIZE = 256;
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:52

```ts
export function drawSkinRoughnessMap(
  ctx: CanvasRenderingContext2D,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
): void {
  const img = ctx.createImageData(PBR_SKIN_SIZE, PBR_SKIN_SIZE);
  const d = img.data;
  for (let i = 0; i < PBR_SKIN_SIZE * PBR_SKIN_SIZE; i += 1) {
    const px = i % PBR_SKIN_SIZE;
    const py = Math.floor(i / PBR_SKIN_SIZE);
    const grain = (hash2D(px * 0.5, py * 0.5) - 0.5) * 0.04;
    const v = Math.max(0, Math.min(255, Math.round((0.66 + grain) * 255)));
    const p = i * 4;
    d[p] = v;
    d[p + 1] = v;
    d[p + 2] = v;
    d[p + 3] = 255;
  }

  if (uvLut && uvFeather && coveredTexels) {
    for (let k = 0; k < coveredTexels.length; k += 1) {
      const i = coveredTexels[k];
      const fIdx = uvLut[i];
      if (fIdx < 0) continue;
      const fx = (fIdx % PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const fy = Math.floor(fIdx / PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const feather = uvFeather[i] / 255;

      // Calibrated cheek roughness (0.58) vs T-zone forehead/nose (0.45) vs eyelids/lips (0.35-0.36).
      let r = 0.58;
      const dxMid = Math.abs(fx - 0.5);
      const fhMask = smoothstep01(1 - dxMid / 0.24) * smoothstep01(1 - Math.abs(fy - 0.29) / 0.14);
      const noseMask = smoothstep01(1 - dxMid / 0.075) * smoothstep01(1 - Math.abs(fy - 0.50) / 0.14);
      const tZone = Math.max(fhMask * 0.78, noseMask * 0.92);
      r = r * (1 - tZone) + 0.45 * tZone;

      for (const side of [-1, 1]) {
        const edx = (fx - (0.5 + side * 0.132)) / 0.075;
        const edy = (fy - 0.432) / 0.045;
        const eyeMask = smoothstep01(1 - Math.sqrt(edx * edx + edy * edy));
        r = r * (1 - eyeMask) + 0.36 * eyeMask;
      }

      const ldx = (fx - 0.5) / 0.12;
      const ldy = (fy - 0.67) / 0.045;
      const lipMask = smoothstep01(1 - Math.sqrt(ldx * ldx + ldy * ldy));
      r = r * (1 - lipMask) + 0.35 * lipMask;

      const p = i * 4;
      const finalV = Math.max(0, Math.min(255, Math.round(((d[p] / 255) * (1 - feather) + r * feather) * 255)));
      d[p] = finalV;
      d[p + 1] = finalV;
      d[p + 2] = finalV;
    }
  }
  ctx.putImageData(img, 0, 0);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:112

```ts
export function drawSkinAoMap(
  ctx: CanvasRenderingContext2D,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
): void {
  const img = ctx.createImageData(PBR_SKIN_SIZE, PBR_SKIN_SIZE);
  const d = img.data;
  d.fill(255);

  if (uvLut && uvFeather && coveredTexels) {
    for (let k = 0; k < coveredTexels.length; k += 1) {
      const i = coveredTexels[k];
      const fIdx = uvLut[i];
      if (fIdx < 0) continue;
      const fx = (fIdx % PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const fy = Math.floor(fIdx / PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const feather = uvFeather[i] / 255;
      let occ = 1.0;

      for (const side of [-1, 1]) {
        const edx = (fx - (0.5 + side * 0.135)) / 0.10;
        const edy = (fy - 0.435) / 0.068;
        occ *= 1 - smoothstep01(1 - Math.sqrt(edx * edx + edy * edy)) * 0.34;
      }
      const ndx = (fx - 0.5) / 0.075;
      const ndy = (fy - 0.575) / 0.038;
      occ *= 1 - smoothstep01(1 - Math.sqrt(ndx * ndx + ndy * ndy)) * 0.38;
      for (const side of [-1, 1]) {
        const mdx = (fx - (0.5 + side * 0.108)) / 0.04;
        const mdy = (fy - 0.67) / 0.035;
        occ *= 1 - smoothstep01(1 - Math.sqrt(mdx * mdx + mdy * mdy)) * 0.25;
      }
      occ *= 1 - smoothstep01((fy - 0.72) / 0.22) * 0.24;

      const v = Math.max(85, Math.min(255, Math.round((1 - feather + occ * feather) * 255)));
      const p = i * 4;
      d[p] = v;
      d[p + 1] = v;
      d[p + 2] = v;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:159

```ts
export function drawSkinNormalMap(
  ctx: CanvasRenderingContext2D,
  size: number,
  bakedImage: CanvasImageSource | null,
  uvLut: Int32Array | null,
  uvFeather: Uint8Array | null,
  coveredTexels: Int32Array | null,
  wrinkleIntensity: number,
): void {
  const img = (() => {
    if (bakedImage) {
      ctx.drawImage(bakedImage, 0, 0, size, size);
      return ctx.getImageData(0, 0, size, size);
    }
    const fresh = ctx.createImageData(size, size);
    const d = fresh.data;
    for (let y = 0; y < size; y += 1) {
      const sy = y / size;
      for (let x = 0; x < size; x += 1) {
        const sx = x / size;
        const hC = smoothNoise2D(sx * 256, sy * 256, 256) * 0.45 + smoothNoise2D(sx * 512, sy * 512, 512) * 0.35 + hash2D(x, y) * 0.20;
        const hR = smoothNoise2D((sx + 1 / size) * 256, sy * 256, 256) * 0.45 + smoothNoise2D((sx + 1 / size) * 512, sy * 512, 512) * 0.35 + hash2D((x + 1) % size, y) * 0.20;
        const hD = smoothNoise2D(sx * 256, (sy + 1 / size) * 256, 256) * 0.45 + smoothNoise2D(sx * 512, (sy + 1 / size) * 512, 512) * 0.35 + hash2D(x, (y + 1) % size) * 0.20;
        const nx = Math.max(-0.28, Math.min(0.28, (hC - hR) * 0.42));
        const ny = Math.max(-0.28, Math.min(0.28, (hC - hD) * 0.42));
        const nz = Math.sqrt(Math.max(0.25, 1 - nx * nx - ny * ny));
        const p = (y * size + x) * 4;
        d[p] = Math.round((nx * 0.5 + 0.5) * 255);
        d[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        d[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        d[p + 3] = 255;
      }
    }
    return fresh;
  })();

  if (wrinkleIntensity > 0.02 && uvLut && uvFeather && coveredTexels) {
    const d = img.data;
    const scale = size / PBR_SKIN_SIZE;
    const wAmp = Math.min(1, wrinkleIntensity) * 0.42;

    for (let k = 0; k < coveredTexels.length; k += 1) {
      const lutIdx = coveredTexels[k];
      const fIdx = uvLut[lutIdx];
      if (fIdx < 0) continue;
      const fx = (fIdx % PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const fy = Math.floor(fIdx / PBR_FACE_SIZE) / PBR_FACE_SIZE;
      const feather = uvFeather[lutIdx] / 255;
      if (feather < 0.05) continue;

      let wx = 0;
      let wy = 0;
      if (fy > 0.20 && fy < 0.35 && Math.abs(fx - 0.5) < 0.24) {
        wy += Math.sin((fy - 0.22) * 185) * smoothstep01(1 - Math.abs(fx - 0.5) / 0.24) * wAmp;
      }
      if (fy > 0.33 && fy < 0.41 && Math.abs(fx - 0.5) < 0.045) {
        wx += Math.sin((fx - 0.5) * 280) * wAmp * 0.85;
      }
      for (const side of [-1, 1]) {
        const nFx = 0.5 + side * (0.065 + (fy - 0.54) * 0.52);
        if (fy > 0.53 && fy < 0.72) {
          const dist = Math.abs(fx - nFx);
          if (dist < 0.024) wx += Math.sign(fx - nFx) * Math.sin((dist / 0.024) * Math.PI) * wAmp * 1.1;
        }
        const cdx = (fx - (0.5 + side * 0.24)) / 0.065;
        const cdy = (fy - 0.44) / 0.055;
        const cDist = Math.sqrt(cdx * cdx + cdy * cdy);
        if (cDist < 1.0) wy += Math.sin(cdy * 14.0) * (1 - cDist) * wAmp * 0.75;
      }
      if (Math.abs(wx) < 0.002 && Math.abs(wy) < 0.002) continue;

      const sx0 = Math.floor((lutIdx % PBR_SKIN_SIZE) * scale);
      const sy0 = Math.floor(Math.floor(lutIdx / PBR_SKIN_SIZE) * scale);
      const p = (sy0 * size + sx0) * 4;
      const bx = (d[p] / 255) * 2 - 1;
      const by = (d[p + 1] / 255) * 2 - 1;
      const bz = Math.max(0.2, (d[p + 2] / 255) * 2 - 1);
      const ox = bx + wx * feather;
      const oy = by + wy * feather;
      const invLen = 1 / Math.sqrt(ox * ox + oy * oy + bz * bz);
      d[p] = Math.max(0, Math.min(255, Math.round((ox * invLen * 0.5 + 0.5) * 255)));
      d[p + 1] = Math.max(0, Math.min(255, Math.round((oy * invLen * 0.5 + 0.5) * 255)));
      d[p + 2] = Math.max(0, Math.min(255, Math.round((bz * invLen * 0.5 + 0.5) * 255)));
    }
  }
  ctx.putImageData(img, 0, 0);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:248

```ts
export function drawLipNormalMap(ctx: CanvasRenderingContext2D): void {
  const s = LIP_NORMAL_SIZE;
  const img = ctx.createImageData(s, s);
  const d = img.data;
  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const wave = Math.sin((x / s) * Math.PI * 52 + smoothNoise2D(x * 0.08, y * 0.08, 32) * 2.2);
      const micro = (hash2D(x * 0.7, y * 0.7) - 0.5) * 0.25;
      const nx = Math.max(-0.5, Math.min(0.5, wave * 0.22 + micro * 0.2));
      const ny = Math.max(-0.35, Math.min(0.35, micro * 0.14));
      const nz = Math.sqrt(Math.max(0.2, 1 - nx * nx - ny * ny));
      const p = (y * s + x) * 4;
      d[p] = Math.round((nx * 0.5 + 0.5) * 255);
      d[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:269

```ts
export function drawHairGradient(
  ctx: CanvasRenderingContext2D,
  baseHex: string,
  highlightHex: string,
  highlightStrength: number,
  graying: number,
): void {
  const base = hexToRgb(baseHex);
  const hi = hexToRgb(highlightHex);
  const silver: [number, number, number] = [208, 212, 218];
  const rootColor = mixRgb(base, [18, 16, 16], 0.25);
  const effectiveBase = mixRgb(base, silver, graying * 0.78);
  const effectiveRoot = mixRgb(rootColor, silver, graying * 0.6);
  const effectiveHi = mixRgb(mixRgb(effectiveBase, hi, highlightStrength), silver, graying * 0.45);

  const grad = ctx.createLinearGradient(0, 0, 0, HAIR_GRAD_SIZE);
  grad.addColorStop(0, rgbCss(effectiveRoot));
  grad.addColorStop(0.55, rgbCss(effectiveBase));
  grad.addColorStop(1, rgbCss(effectiveHi));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, HAIR_GRAD_SIZE, HAIR_GRAD_SIZE);

  for (let x = 0; x < HAIR_GRAD_SIZE; x += 6) {
    const wave = (Math.sin(x * 0.31) + 1) * 0.5;
    const isSilver = graying > 0.05 && (x * 7) % 100 < graying * 65;
    const strand = isSilver
      ? mixRgb(effectiveBase, silver, 0.72)
      : mixRgb(effectiveBase, hi, wave * highlightStrength * 0.85);
    ctx.fillStyle = rgbCss(strand, 0.45);
    ctx.fillRect(x, 0, 3, HAIR_GRAD_SIZE);
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:302

```ts
export function applySkinPbrToMaterials(args: {
  skinMaterials: THREE.Material[];
  baselineMap: Map<THREE.Material, MaterialBaseline>;
  skinAlbedoTex: THREE.CanvasTexture;
  skinEmissiveTex: THREE.CanvasTexture | null;
  hasEmissive: boolean;
  activeNormal: THREE.Texture | null;
  fallbackRoughTex: THREE.Texture | null;
  fallbackAoTex: THREE.Texture | null;
  safeSkinHex: string;
  baseRgb: [number, number, number];
  metallic: number;
  isPbrMode: boolean;
  muscleIntensity?: number;
}): void {
  const shadeTint = new THREE.Color(args.safeSkinHex).multiplyScalar(0.80);
  const sheenRgb = mixRgb(args.baseRgb, [255, 232, 212], 0.45);
  const sheenColor = new THREE.Color().setRGB(
    sheenRgb[0] / 255,
    sheenRgb[1] / 255,
    sheenRgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  const metallic = Math.max(0, Math.min(1, args.metallic));

  for (const mat of args.skinMaterials) {
    const baseline = args.baselineMap.get(mat);
    const m = mat as MutableMat;
    const aoTex = baseline?.originalAoMap ?? args.fallbackAoTex;
    const roughTex = baseline?.originalRoughnessMap ?? args.fallbackRoughTex;
    const metalTex = metallic > 0.01 ? null : (baseline?.originalMetalnessMap ?? null);

    const defineChanged = setMatTextures(m, {
      map: args.skinAlbedoTex,
      shadeMultiplyTexture: args.skinAlbedoTex,
      emissiveMap: args.hasEmissive ? args.skinEmissiveTex : null,
      normalMap: args.activeNormal,
      roughnessMap: roughTex,
      metalnessMap: metalTex,
      aoMap: aoTex,
    });
    if (m.color) m.color.set('#ffffff');
    if (m.shadeColorFactor) m.shadeColorFactor.copy(shadeTint);
    if ('metalness' in m) m.metalness = metallic;
    if ('roughness' in m) {
      // Keep minimum effective cheek/eye roughness above mirror-plastic floor when metallic rises.
      m.roughness = roughTex
        ? Math.max(0.55, 1.0 - metallic * 0.45)
        : Math.max(0.24, 0.68 - metallic * 0.44);
    }
    if (m.normalScale && args.activeNormal) {
      const mAmp = Math.max(0, Math.min(1, args.muscleIntensity ?? 0));
      const nStrength = baseline?.originalNormalMap
        ? (args.isPbrMode ? 0.65 + mAmp * 0.25 : 0.18 + mAmp * 0.42)
        : (args.isPbrMode ? 0.24 + mAmp * 0.28 : 0.18 + mAmp * 0.26);
      m.normalScale.set(nStrength, nStrength);
    }
    if ('aoMapIntensity' in m && aoTex) {
      m.aoMapIntensity = baseline?.originalAoMap ? 0.72 : 0.62;
    }
    if ('sheen' in m) {
      m.sheen = Math.max(0, (args.isPbrMode ? 0.34 : 0.22) * (1 - metallic));
    }
    if ('sheenRoughness' in m) m.sheenRoughness = 0.68;
    if (m.sheenColor) m.sheenColor.copy(sheenColor);
    if ('envMapIntensity' in m) m.envMapIntensity = args.isPbrMode ? 0.94 : 0.82;
    attachSkinSubsurfaceShader(mat);
    updateSkinSssUniforms(mat, args.baseRgb, metallic, args.isPbrMode);

    if (args.hasEmissive && args.skinEmissiveTex) {
      m.emissive?.set('#ffffff');
      m.emissiveIntensity = 1.15;
    } else {
      m.emissive?.set('#000000');
      m.emissiveIntensity = 0;
    }
    if (defineChanged) mat.needsUpdate = true;
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:382

```ts
export function applyLipPbrToMaterials(
  lipMaterials: THREE.Material[],
  baseRgb: [number, number, number],
  lipLayers: readonly AvatarSkinLayerV1[],
  lipNormalTex: THREE.Texture | null,
  isPbrMode: boolean,
  lipAlbedoTex: THREE.Texture | null = null,
): void {
  const naturalRgb = computeNaturalLipRgb(baseRgb);
  const naturalColor = new THREE.Color().setRGB(
    naturalRgb[0] / 255,
    naturalRgb[1] / 255,
    naturalRgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  const activeLipLayers = lipLayers.filter((layer) => layer.enabled);
  const usePatternTex = Boolean(
    lipAlbedoTex &&
      activeLipLayers.some(
        (l) => (l.patternId && l.patternId !== 'solid') || Boolean(l.customDataUrl),
      ),
  );
  for (const mat of lipMaterials) {
    const m = mat as MutableMat;
    if (!m.color) continue;
    const defineChanged = setMatTextures(m, {
      normalMap: lipNormalTex,
      map: usePatternTex ? lipAlbedoTex : null,
      shadeMultiplyTexture: usePatternTex ? lipAlbedoTex : null,
    });
    if (m.normalScale) m.normalScale.set(0.32, 0.32);
    if (activeLipLayers.length > 0) {
      const composite = naturalColor.clone();
      let maxOpacity = 0;
      let maxMetallic = 0;
      for (const layer of activeLipLayers) {
        const op = Math.max(0, Math.min(1, layer.opacity));
        composite.lerp(new THREE.Color(sanitizeColorHex(layer.color, '#8F2D45')), op);
        if (op > maxOpacity) maxOpacity = op;
        const met = typeof layer.metallic === 'number' && Number.isFinite(layer.metallic) ? Math.max(0, Math.min(1, layer.metallic)) : 0;
        if (met > maxMetallic) maxMetallic = met;
      }
      if (usePatternTex) {
        m.color.set('#ffffff');
        if (m.shadeColorFactor) m.shadeColorFactor.set('#d8d2d5');
      } else {
        m.color.copy(composite);
        if (m.shadeColorFactor) m.shadeColorFactor.copy(composite).multiplyScalar(0.78);
      }
      if ('metalness' in m) m.metalness = maxMetallic * 0.85;
      if ('roughness' in m) m.roughness = Math.max(0.18, 0.34 - maxOpacity * 0.10 - maxMetallic * 0.10);
      if ('clearcoat' in m) m.clearcoat = Math.min(1, 0.18 + maxOpacity * 0.35 + maxMetallic * 0.25);
      if ('clearcoatRoughness' in m) m.clearcoatRoughness = Math.max(0.10, 0.28 - maxOpacity * 0.10);
    } else {
      m.color.copy(naturalColor);
      if (m.shadeColorFactor) m.shadeColorFactor.copy(naturalColor).multiplyScalar(0.84);
      if ('metalness' in m) m.metalness = 0;
      if ('roughness' in m) m.roughness = isPbrMode ? 0.36 : 0.44;
      if ('clearcoat' in m) m.clearcoat = isPbrMode ? 0.14 : 0.05;
      if ('clearcoatRoughness' in m) m.clearcoatRoughness = 0.34;
    }
    if ('envMapIntensity' in m) m.envMapIntensity = activeLipLayers.length > 0 ? 1.05 : 0.72;
    if (defineChanged) mat.needsUpdate = true;
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:448

```ts
export function applyEyePbrToMaterials(
  mats: THREE.Material[],
  tex: THREE.CanvasTexture,
  irisHex: string,
  glow: number,
  isPbrMode: boolean,
): void {
  for (const mat of mats) {
    const m = mat as MutableMat;
    const defineChanged = setMatTextures(m, {
      map: tex,
      shadeMultiplyTexture: tex,
      emissiveMap: glow > 0.01 ? tex : null,
    });
    m.color?.set('#ffffff');
    if (m.shadeColorFactor) m.shadeColorFactor.set('#d9e0ea');
    if ('roughness' in m) m.roughness = 0.06;
    if ('metalness' in m) m.metalness = 0.0;
    if ('ior' in m) m.ior = 1.45;
    if ('clearcoat' in m) m.clearcoat = 1.0;
    if ('clearcoatRoughness' in m) m.clearcoatRoughness = 0.04;
    if ('envMapIntensity' in m) m.envMapIntensity = isPbrMode ? 1.45 : 1.32;
    if (glow > 0.01) {
      m.emissive?.set(irisHex);
      m.emissiveIntensity = glow * 1.4;
    } else {
      m.emissive?.set('#000000');
      m.emissiveIntensity = 0;
    }
    if (defineChanged) mat.needsUpdate = true;
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:481

```ts
export function isCanvasImageSource(value: unknown): value is CanvasImageSource {
  if (!value || typeof value !== 'object') return false;
  return (
    (typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement) ||
    (typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement) ||
    (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) ||
    (typeof OffscreenCanvas !== 'undefined' && value instanceof OffscreenCanvas)
  );
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts:491

```ts
export function applyNailPbrToMaterials(
  nailMaterials: THREE.Material[],
  baseRgb: [number, number, number],
): void {
  const nailRgb = computeNaturalNailRgb(baseRgb);
  const nailColor = new THREE.Color().setRGB(
    nailRgb[0] / 255,
    nailRgb[1] / 255,
    nailRgb[2] / 255,
    THREE.SRGBColorSpace,
  );
  for (const mat of nailMaterials) {
    const m = mat as MutableMat;
    m.color?.copy(nailColor);
    if ('roughness' in m) m.roughness = 0.26;
    if ('clearcoat' in m) m.clearcoat = 0.45;
    if ('clearcoatRoughness' in m) m.clearcoatRoughness = 0.14;
    if ('envMapIntensity' in m) m.envMapIntensity = 1.0;
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts:43

```ts
export class AvatarCreatorShaderRuntime {
  private skinMaterials: THREE.Material[] = [];
  private lipMaterials: THREE.Material[] = [];
  private nailMaterials: THREE.Material[] = [];
  private eyeLeftMaterials: THREE.Material[] = [];
  private eyeRightMaterials: THREE.Material[] = [];
  private hairMaterials: THREE.Material[] = [];
  private beardMaterials: THREE.Material[] = [];
  private eyebrowMaterials: THREE.Material[] = [];
  private baselineMap = new Map<THREE.Material, MaterialBaseline>();
  private physicalSwaps: PhysicalMaterialSwap[] = [];

  private uvLut: Int32Array | null = null; private uvFeather: Uint8Array | null = null; private coveredTexels: Int32Array | null = null;
  private stubbleMask: { texels: Int32Array; alpha: Uint8Array } | null = null;
  private boundSkinMeshes: THREE.Mesh[] = [];
  private boundHeadBoneWorld: THREE.Vector3 | null = null;
  private boundMaxHeadY = 1.75;
  private readonly uvLutBySize = new Map<number, FaceUvLutEntry>();
  private readonly stubbleMaskBySize = new Map<number, StubbleMaskEntry | null>();
  private skinEmissiveImageData: ImageData | null = null;

  private skinAlbedoCanvas: HTMLCanvasElement | null = null;
  private skinEmissiveCanvas: HTMLCanvasElement | null = null;
  private skinRoughnessCanvas: HTMLCanvasElement | null = null;
  private skinAoCanvas: HTMLCanvasElement | null = null;
  private skinNormalCanvas: HTMLCanvasElement | null = null;
  private lipNormalCanvas: HTMLCanvasElement | null = null;
  private lipAlbedoCanvas: HTMLCanvasElement | null = null;
  private faceAlbedoCanvas: HTMLCanvasElement | null = null;
  private faceEmissiveCanvas: HTMLCanvasElement | null = null;
  private eyeLeftCanvas: HTMLCanvasElement | null = null;
  private eyeRightCanvas: HTMLCanvasElement | null = null;
  private hairCanvas: HTMLCanvasElement | null = null;

  private skinAlbedoTex: THREE.CanvasTexture | null = null;
  private skinEmissiveTex: THREE.CanvasTexture | null = null;
  private skinRoughnessTex: THREE.CanvasTexture | null = null;
  private skinAoTex: THREE.CanvasTexture | null = null;
  private skinNormalTex: THREE.CanvasTexture | null = null;
  private lipNormalTex: THREE.CanvasTexture | null = null;
  private lipAlbedoTex: THREE.CanvasTexture | null = null;
  private eyeLeftTex: THREE.CanvasTexture | null = null;
  private eyeRightTex: THREE.CanvasTexture | null = null;
  private hairTex: THREE.CanvasTexture | null = null;
  private readonly customImages = new Map<string, HTMLImageElement>();
  private onAsyncTextureReady?: () => void;
  setOnAsyncTextureReady(cb?: () => void): void { this.onAsyncTextureReady = cb; }
  private resolveCustomImage(dataUrl: string | undefined): HTMLImageElement | null {
    const safe = sanitizeCustomDecalDataUrl(dataUrl); if (!safe || typeof Image === 'undefined') return null;
    const hit = this.customImages.get(safe);
    if (hit) { this.customImages.delete(safe); this.customImages.set(safe, hit); return hit.complete && hit.naturalWidth > 0 ? hit : null; }
    if (this.customImages.size >= 16) { const oldest = this.customImages.keys().next().value; if (oldest) { const oi = this.customImages.get(oldest); if (oi) { oi.onload = null; oi.onerror = null; } this.customImages.delete(oldest); } }
    const img = new Image();
    img.onload = () => { if (!this.disposed && this.customImages.get(safe) === img) { this.invalidateDirtyKeys(); this.onAsyncTextureReady?.(); } };
    img.onerror = () => { img.onload = null; img.onerror = null; if (this.customImages.get(safe) === img) this.customImages.delete(safe); };
    img.src = safe; this.customImages.set(safe, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  private lastSkinKey = '';
  private lastSkinWrinkleNormalKey = '';
  private skinPbrStaticReady = false;
  private lipNormalReady = false;
  private lastSkinHasEmissive = false;
  private lastLipsKey = '';
  private lastNailsKey = '';
  private lastEyeLeftKey = '';
  private lastEyeRightKey = '';
  private lastHairKey = '';
  private lastBeardKey = '';
  private lastEyebrowKey = '';
  private skinRedrawCount = 0;
  private lipRedrawCount = 0;
  private nailRedrawCount = 0;
  private eyeRedrawCount = 0;
  private hairRedrawCount = 0;
  private disposed = false;
  private readonly muscleRelief = new AvatarMuscleReliefCache();
  private readonly bodyTattoos = new AvatarBodyTattooCache();
  private readonly heroFace = new AvatarHeroFaceRuntime();
  private lastStyleInput: CreatorShaderStyleInput | null = null;

  /**
   * Register materials from a dynamically mounted modular hair/beard mesh (CC-03)
   * so CC-02's 3-color hair shader tints it live without rebuilding skin/eye/lip maps.
   */
  private readonly hairSwaps = new WeakMap<THREE.Object3D, SolavisHairSwapEntry[]>();
  private readonly upgradedHairRoots = new Set<THREE.Object3D>();
  private hairSoftToon = true;
  private hairMood: 'daylight' | 'tavern' | 'cyberpunk_neon' = 'daylight';
  /** Sync SOLAVIS-05 hair Soft-Toon strength/mood (never touches skin/eye/lip/nail caches). */
  setHairLook(softToon: boolean, mode: AvatarLightingModeId): void {
    if (this.hairSoftToon === softToon && this.hairMood === mode) return;
    this.hairSoftToon = softToon; this.hairMood = mode; this.invalidateHairDirtyKeys();
    if (this.lastStyleInput) this.applyHairOnly(this.lastStyleInput.style, this.lastStyleInput.hairColorHex);
  }

  registerAdditionalMaterials(root: THREE.Object3D): void {
    if (this.disposed) return;
    const before = this.hairSwaps.has(root);
    upgradeSculptedHairRoot(root, this.hairSwaps, { mood: this.hairMood, softToonEnabled: this.hairSoftToon });
    if (this.hairSwaps.has(root) || before) this.upgradedHairRoots.add(root);
    let addedHairTex = false; let addedBeard = false; let addedEyebrow = false; let hasEyebrow = false;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      for (const mat of materialsOf(obj)) {
        const mName = mat.name ?? '';
        if (isEyebrowMaterialName(mName)) {
          hasEyebrow = true;
          if (!this.eyebrowMaterials.includes(mat)) {
            this.eyebrowMaterials.push(mat);
            addedEyebrow = true;
          }
          if (!this.baselineMap.has(mat)) this.baselineMap.set(mat, captureBaseline(mat));
        } else if (isBeardMaterialName(mName)) {
          if (!this.beardMaterials.includes(mat)) {
            this.beardMaterials.push(mat);
            addedBeard = true;
          }
          if (!this.baselineMap.has(mat)) this.baselineMap.set(mat, captureBaseline(mat));
        } else if (isHairMaterialName(mName)) {
          if (!this.hairMaterials.includes(mat)) {
            this.hairMaterials.push(mat);
            addedHairTex = true;
          }
          if (!this.baselineMap.has(mat)) this.baselineMap.set(mat, captureBaseline(mat));
        }
      }
    });
    if (hasEyebrow) this.heroFace.registerEyebrowRoot(root);
    if ((addedHairTex || addedBeard || addedEyebrow) && this.lastStyleInput) {
      if (addedHairTex) this.lastHairKey = '';
      if (addedBeard) this.lastBeardKey = '';
      if (addedEyebrow) this.lastEyebrowKey = '';
      this.applyHairOnly(this.lastStyleInput.style, this.lastStyleInput.hairColorHex);
    }
  }

  /** Remove material references belonging to an unmounted modular hair/beard root (CC-03). */
  unregisterAdditionalRoot(root: THREE.Object3D): void {
    if (this.disposed) return;
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      for (const m of materialsOf(obj)) mats.add(m);
    });
    for (const m of mats) {
      const b = this.baselineMap.get(m);
      if (b) {
        restoreBaseline(b);
        this.baselineMap.delete(m);
      }
    }
    restoreSculptedHairRoot(root, this.hairSwaps); this.heroFace.unregisterEyebrowRoot(root); this.upgradedHairRoots.delete(root);
    if (mats.size === 0) return;
    this.hairMaterials = this.hairMaterials.filter((m) => !mats.has(m));
    this.beardMaterials = this.beardMaterials.filter((m) => !mats.has(m));
    this.eyebrowMaterials = this.eyebrowMaterials.filter((m) => !mats.has(m));
  }

  private applyHairOnly(style: AvatarCreatorStyleV1, hairColorHex: string): void {
    const state = {
      hairMaterials: this.hairMaterials,
      beardMaterials: this.beardMaterials,
      eyebrowMaterials: this.eyebrowMaterials,
      baselineMap: this.baselineMap,
      lastHairKey: this.lastHairKey,
      lastBeardKey: this.lastBeardKey,
      lastEyebrowKey: this.lastEyebrowKey,
      hairRedrawCount: this.hairRedrawCount,
      hairTex: this.hairTex,
      softToonEnabled: this.hairSoftToon,
      lightingMood: this.hairMood,
      ensureHairCanvas: () => this.ensureCanvas('hair', HAIR_SIZE),
      ensureHairTexture: (canvas: HTMLCanvasElement) =>
        this.ensureTexture('hair', canvas, THREE.SRGBColorSpace),
    };
    applyHairBuckets(state, style, hairColorHex);
    this.lastHairKey = state.lastHairKey;
    this.lastBeardKey = state.lastBeardKey;
    this.lastEyebrowKey = state.lastEyebrowKey;
    this.hairRedrawCount = state.hairRedrawCount;
    this.hairTex = state.hairTex;
  }

  private maybeUpgradeToPhysical(
    mesh: THREE.Mesh,
    slotIndex: number,
    mat: THREE.Material,
    upgradeMap: Map<THREE.Material, THREE.MeshPhysicalMaterial>,
  ): THREE.Material {
    const existing = upgradeMap.get(mat);
    if (existing) {
      this.physicalSwaps.push({ mesh, slotIndex, original: mat, physical: existing });
      if (Array.isArray(mesh.material)) mesh.material[slotIndex] = existing;
      else mesh.material = existing;
      return existing;
    }
    const upgraded = upgradeStandardToPhysicalMaterial(mat);
    if (!upgraded) return mat;
    upgradeMap.set(mat, upgraded);
    this.physicalSwaps.push({ mesh, slotIndex, original: mat, physical: upgraded });
    if (Array.isArray(mesh.material)) mesh.material[slotIndex] = upgraded;
    else mesh.material = upgraded;
    return upgraded;
  }

  bind(root: THREE.Object3D, vrm?: VRM): void {
    if (this.disposed) return;
    this.unbind();
    const hum = vrm?.humanoid as { getRawBoneNode?: (n: string) => THREE.Object3D | null } | undefined;
    this.heroFace.bind(root, { left: hum?.getRawBoneNode?.('leftEye'), right: hum?.getRawBoneNode?.('rightEye') });

    const skinMeshes: THREE.Mesh[] = [];
    const upgradeMap = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
    const registerBaseline = (mat: THREE.Material) => {
      if (!this.baselineMap.has(mat)) {
        this.baselineMap.set(mat, captureBaseline(mat));
      }
    };

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      const isArray = Array.isArray(obj.material);
      for (let i = 0; i < list.length; i += 1) {
        let mat = list[i];
        const slotIndex = isArray ? i : -1;
        const lower = (mat.name ?? '').toLowerCase();
        if (lower === 'skin' || lower.startsWith('skin ')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.skinMaterials.includes(mat)) this.skinMaterials.push(mat);
          if (!skinMeshes.includes(obj)) skinMeshes.push(obj);
          registerBaseline(mat);
        } else if (lower === 'lips' || lower.includes('lip')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.lipMaterials.includes(mat)) this.lipMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'nails' || lower.includes('nail')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.nailMaterials.includes(mat)) this.nailMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'eye_left' || lower.includes('eye_left')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.eyeLeftMaterials.includes(mat)) this.eyeLeftMaterials.push(mat);
          registerBaseline(mat);
        } else if (lower === 'eye_right' || lower.includes('eye_right')) {
          mat = this.maybeUpgradeToPhysical(obj, slotIndex, mat, upgradeMap);
          if (!this.eyeRightMaterials.includes(mat)) this.eyeRightMaterials.push(mat);
          registerBaseline(mat);
        } else if (isEyebrowMaterialName(mat.name ?? '')) {
          if (!this.eyebrowMaterials.includes(mat)) this.eyebrowMaterials.push(mat);
          registerBaseline(mat);
        } else if (isBeardMaterialName(mat.name ?? '')) {
          if (!this.beardMaterials.includes(mat)) this.beardMaterials.push(mat);
          registerBaseline(mat);
        } else if (isHairMaterialName(mat.name ?? '')) {
          if (!this.hairMaterials.includes(mat)) this.hairMaterials.push(mat);
          registerBaseline(mat);
        }
      }
    });

    if (skinMeshes.length > 0) {
      const unionBox = new THREE.Box3();
      for (const sm of skinMeshes) {
        unionBox.expandByObject(sm);
      }
      const maxHeadY = unionBox.isEmpty() ? 1.75 : unionBox.max.y;
      const headBoneWorld = new THREE.Vector3(0, maxHeadY - 0.16, 0);
      const humanoid = vrm?.humanoid as
        | { getRawBoneNode?: (n: string) => THREE.Object3D | null }
        | undefined;
      const headNode = humanoid?.getRawBoneNode?.('head');
      if (headNode) {
        headNode.updateWorldMatrix(true, false);
        headNode.getWorldPosition(headBoneWorld);
      }
      this.boundSkinMeshes = skinMeshes;
      this.boundHeadBoneWorld = headBoneWorld.clone();
      this.boundMaxHeadY = maxHeadY;
      this.uvLutBySize.clear();
      this.stubbleMaskBySize.clear();
      const baseLut = buildFaceUvLut(skinMeshes, headBoneWorld, maxHeadY, SKIN_SIZE);
      this.uvLutBySize.set(SKIN_SIZE, baseLut);
      if (baseLut.hasCoverage) {
        this.uvLut = baseLut.lut; this.uvFeather = baseLut.feather; this.coveredTexels = baseLut.coveredTexels;
      }
      this.stubbleMask = buildUndercutStubbleMask(skinMeshes, headBoneWorld, maxHeadY, SKIN_SIZE);
      this.stubbleMaskBySize.set(SKIN_SIZE, this.stubbleMask);
    }
  }

  private ensureSkinPbrStaticMaps(): void {
    if (this.skinPbrStaticReady) return;
    this.skinPbrStaticReady = true;

    const needsRough = this.skinMaterials.some((m) => !this.baselineMap.get(m)?.originalRoughnessMap);
    if (needsRough) {
      const c = this.ensureCanvas('skinRoughness', SKIN_SIZE);
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        drawSkinRoughnessMap(ctx, this.uvLut, this.uvFeather, this.coveredTexels);
        this.skinRoughnessTex = this.ensureTexture('skinRoughness', c, THREE.NoColorSpace);
        this.skinRoughnessTex.needsUpdate = true;
      }
    }

    const needsAo = this.skinMaterials.some((m) => !this.baselineMap.get(m)?.originalAoMap);
    if (needsAo) {
      const c = this.ensureCanvas('skinAo', SKIN_SIZE);
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        drawSkinAoMap(ctx, this.uvLut, this.uvFeather, this.coveredTexels);
        const tex = this.ensureTexture('skinAo', c, THREE.NoColorSpace);
        tex.channel = 0;
        tex.needsUpdate = true;
        this.skinAoTex = tex;
      }
    }
  }

  private ensureLipNormalMap(): void {
    if (this.lipNormalReady) return;
    this.lipNormalReady = true;
    const c = this.ensureCanvas('lipNormal', LIP_NORMAL_SIZE);
    const ctx = c?.getContext('2d');
    if (c && ctx) {
      drawLipNormalMap(ctx);
      this.lipNormalTex = this.ensureTexture('lipNormal', c, THREE.NoColorSpace);
      this.lipNormalTex.wrapS = THREE.RepeatWrapping;
      this.lipNormalTex.wrapT = THREE.RepeatWrapping;
      this.lipNormalTex.needsUpdate = true;
    }
  }

  private resolveSkinNormalMap(
    effectiveWrinkles: number,
    muscle: MuscleRegionIntensities,
    muscleReady: boolean,
  ): THREE.Texture | null {
    const firstSkin = this.skinMaterials[0];
    const bakedNormal = firstSkin ? this.baselineMap.get(firstSkin)?.originalNormalMap ?? null : null;
    const wBucket = Math.round(effectiveWrinkles * 20);
    const hasMuscle = muscleReady && muscle.maxActive >= 0.01;
    if (bakedNormal && wBucket === 0 && !hasMuscle) return bakedNormal;
    const key = `${Boolean(bakedNormal)}|${wBucket}|${hasMuscle ? muscle.cacheKey : 'nom'}`;
    if (key !== this.lastSkinWrinkleNormalKey || !this.skinNormalTex) {
      let bakedSrc: CanvasImageSource | null = null;
      if (bakedNormal) {
        if (!isCanvasImageSource(bakedNormal.image)) return bakedNormal;
        bakedSrc = bakedNormal.image;
      }
      this.lastSkinWrinkleNormalKey = key;
      const c = this.ensureCanvas('skinNormal', SKIN_SIZE);
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        try {
          drawSkinNormalMap(ctx, SKIN_SIZE, bakedSrc, this.uvLut, this.uvFeather, this.coveredTexels, effectiveWrinkles);
          if (hasMuscle) this.muscleRelief.compositeOntoSkinNormal(ctx, SKIN_SIZE, muscle);
          this.skinNormalTex = this.ensureTexture('skinNormal', c, THREE.NoColorSpace);
          this.skinNormalTex.needsUpdate = true;
        } catch {
          if (bakedNormal) return bakedNormal;
        }
      }
    }
    return this.skinNormalTex ?? bakedNormal;
  }

  applyStyle(input: CreatorShaderStyleInput): void {
    if (this.disposed) return;
    this.lastStyleInput = input;
    const { style } = input;
    const isPbrMode = input.renderMode === 'pbr';
    const safeSkinHex = sanitizeColorHex(input.skinColorHex, '#F5E6D3');
    const safeHairHex = sanitizeColorHex(input.hairColorHex, '#231D1A');
    const safeAge = Number.isFinite(input.age) ? Math.max(0, Math.min(1, input.age)) : 0;
    const baseRgb = hexToRgb(safeSkinHex);
    const variant = input.masterVariant ?? null;
    if (variant) this.muscleRelief.ensureLoaded(variant, () => { if (!this.disposed) { this.lastSkinKey = ''; this.lastSkinWrinkleNormalKey = ''; this.onAsyncTextureReady?.(); } });
    const muscle = resolveMuscleRegionIntensities(input.muscleWeights, variant, style.skin.muscleVisibility);
    const muscleReady = this.muscleRelief.hasReadyBundle(variant);

    // 1. Skin Albedo + Emissive + PBR Maps (AO, Zone Roughness, Micro-pore/Wrinkle/Muscle Normal) + Peach-Fuzz Sheen
    const effectiveWrinkles = Math.max(style.skin.wrinkleIntensity, safeAge * 0.85);
    const bodyTattooLayers = style.skinLayers.filter((l) => l.enabled && isBodyTattooLayer(l));
    if (this.skinMaterials.length > 0 && bodyTattooLayers.length > 0) this.bodyTattoos.ensureLoaded(() => { if (!this.disposed) { this.lastSkinKey = ''; this.onAsyncTextureReady?.(); } });
    const bodyTattoosReady = bodyTattooLayers.length > 0 && this.bodyTattoos.hasReadyMask();
    const heroDetail = style.heroFaceDetailStrength ?? 1;
    const heroFaceImg = this.skinMaterials.length > 0 ? this.heroFace.syncPreset(style.heroFacePresetId, () => { if (!this.disposed) { this.lastSkinKey = ''; this.onAsyncTextureReady?.(); } }, heroDetail) : null;
    const skinCanvasSize = resolveHeroSkinCanvasSize({
      hasHeroFace: Boolean(heroFaceImg),
      heroDetailStrength: heroDetail,
      qualityTier: input.qualityTier,
      preferHighRes: input.preferHighResHero,
    });
    const lipCanvasSize = skinCanvasSize > LIP_ALBEDO_SIZE ? skinCanvasSize : LIP_ALBEDO_SIZE;
    const faceLayers = style.skinLayers.filter((l) => l.kind !== 'makeup_lips' && !isBodyTattooLayer(l));
    const hasUndercutStubble = isUndercutHairTraitId(input.hairTraitId);
    const skinKey = JSON.stringify([skinCanvasSize, safeSkinHex, style.skin.metallic, effectiveWrinkles, style.heroFacePresetId ?? '', Math.round(heroDetail * 100), Boolean(heroFaceImg), hasUndercutStubble ? safeHairHex : '', faceLayers, bodyTattooLayers, bodyTattoosReady, isPbrMode, muscleReady ? muscle.cacheKey : 'nom']);
    if (this.skinMaterials.length > 0 && skinKey !== this.lastSkinKey) {
      this.lastSkinKey = skinKey;
      this.skinRedrawCount += 1;
      const skinCanvas = this.ensureCanvas('skinAlbedo', skinCanvasSize);
      const skinEmCanvas = this.ensureCanvas('skinEmissive', skinCanvasSize);
      const faceCanvas = this.ensureCanvas('faceAlbedo', FACE_SIZE);
      const faceEmCanvas = this.ensureCanvas('faceEmissive', FACE_SIZE);
      if (skinCanvas && skinEmCanvas && faceCanvas && faceEmCanvas) {
        const sCtx = skinCanvas.getContext('2d');
        const seCtx = skinEmCanvas.getContext('2d');
        const fCtx = faceCanvas.getContext('2d');
        const feCtx = faceEmCanvas.getContext('2d');
        if (sCtx && seCtx && fCtx && feCtx) {
          sCtx.fillStyle = safeSkinHex;
          sCtx.fillRect(0, 0, skinCanvasSize, skinCanvasSize);
          if (heroFaceImg) { sCtx.globalAlpha = Math.max(0, Math.min(1, heroDetail)); sCtx.drawImage(heroFaceImg, 0, 0, skinCanvasSize, skinCanvasSize); sCtx.globalAlpha = 1; }
          fCtx.clearRect(0, 0, FACE_SIZE, FACE_SIZE); feCtx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);

          // Suppress procedural lash/brow-crease/blush overlay over baked hero-face albedo (eliminates double eyebrows).
          const procShadeWeight = heroFaceImg ? Math.max(0, 1 - heroDetail) : 1;
          if (procShadeWeight > 0.01) {
            fCtx.save();
            fCtx.globalAlpha = procShadeWeight;
            drawSoftRealFaceShading(fCtx, baseRgb);
            fCtx.restore();
          }
          const wrinkleWeight = heroFaceImg && style.skin.wrinkleIntensity <= 0.01 ? 0 : effectiveWrinkles;
          drawWrinkles(fCtx, wrinkleWeight, baseRgb);

          let hasEmissive = false;
          for (const layer of faceLayers) {
            const customImg = this.resolveCustomImage(layer.customDataUrl);
            if (drawSkinLayerOnFace(fCtx, feCtx, layer, customImg)) {
              hasEmissive = true;
            }
          }
          this.lastSkinHasEmissive = hasEmissive;

          const activeLut = this.getOrBuildFaceUvLut(skinCanvasSize);
          if (activeLut?.hasCoverage) {
            const skinImg = sCtx.getImageData(0, 0, skinCanvasSize, skinCanvasSize);
            const faceImg = fCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE);
            const sd = skinImg.data;
            const fd = faceImg.data;
            const feImg = hasEmissive ? feCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE) : null;
            if (hasEmissive) {
              if (
                !this.skinEmissiveImageData ||
                this.skinEmissiveImageData.width !== skinCanvasSize ||
                this.skinEmissiveImageData.height !== skinCanvasSize
              ) {
                this.skinEmissiveImageData = seCtx.createImageData(skinCanvasSize, skinCanvasSize);
              } else {
                this.skinEmissiveImageData.data.fill(0);
              }
            }
            const sed = hasEmissive && this.skinEmissiveImageData ? this.skinEmissiveImageData.data : null;

            for (let k = 0; k < activeLut.coveredTexels.length; k += 1) {
              const i = activeLut.coveredTexels[k];
              const fIdx = activeLut.lut[i];
              if (fIdx < 0) continue;
              const feather = activeLut.feather[i] / 255;
              const p = i * 4;
              const fp = fIdx * 4;
              const fa = (fd[fp + 3] / 255) * feather;
              if (fa > 0.004) {
                sd[p] = Math.round(sd[p] * (1 - fa) + fd[fp] * fa);
                sd[p + 1] = Math.round(sd[p + 1] * (1 - fa) + fd[fp + 1] * fa);
                sd[p + 2] = Math.round(sd[p + 2] * (1 - fa) + fd[fp + 2] * fa);
              }
              if (feImg && sed) {
                const ea = (feImg.data[fp + 3] / 255) * feather;
                if (ea > 0.004) {
                  sed[p] = Math.round(feImg.data[fp] * ea);
                  sed[p + 1] = Math.round(feImg.data[fp + 1] * ea);
                  sed[p + 2] = Math.round(feImg.data[fp + 2] * ea);
                  sed[p + 3] = 255;
                }
              }
            }
            sCtx.putImageData(skinImg, 0, 0);
            if (hasEmissive && this.skinEmissiveImageData) {
              seCtx.putImageData(this.skinEmissiveImageData, 0, 0);
            } else {
              seCtx.clearRect(0, 0, skinCanvasSize, skinCanvasSize);
            }
          } else {
            seCtx.clearRect(0, 0, skinCanvasSize, skinCanvasSize);
          }

          if (muscleReady && muscle.maxActive >= 0.01) this.muscleRelief.compositeOntoSkinAlbedo(sCtx, skinCanvasSize, baseRgb, muscle, isPbrMode);
          if (bodyTattoosReady) this.bodyTattoos.compositeOntoSkinAlbedo(sCtx, skinCanvasSize, baseRgb, bodyTattooLayers);
          const activeStubble = hasUndercutStubble ? this.getOrBuildStubbleMask(skinCanvasSize) : null;
          if (hasUndercutStubble && activeStubble) compositeUndercutStubble(sCtx, activeStubble, baseRgb, safeHairHex, skinCanvasSize);
          this.skinAlbedoTex = this.ensureTexture('skinAlbedo', skinCanvas, THREE.SRGBColorSpace);
          this.skinAlbedoTex.needsUpdate = true;
          if (hasEmissive) {
            this.skinEmissiveTex = this.ensureTexture('skinEmissive', skinEmCanvas, THREE.SRGBColorSpace);
            this.skinEmissiveTex.needsUpdate = true;
          }
        }
      }
    }

    if (this.skinMaterials.length > 0 && this.skinAlbedoTex) {
      this.ensureSkinPbrStaticMaps();
      applySkinPbrToMaterials({
        skinMaterials: this.skinMaterials,
        baselineMap: this.baselineMap,
        skinAlbedoTex: this.skinAlbedoTex,
        skinEmissiveTex: this.skinEmissiveTex,
        hasEmissive: this.lastSkinHasEmissive,
        activeNormal: this.resolveSkinNormalMap(effectiveWrinkles, muscle, muscleReady),
        fallbackRoughTex: this.skinRoughnessTex,
        fallbackAoTex: this.skinAoTex,
        safeSkinHex,
        baseRgb,
        metallic: style.skin.metallic,
        isPbrMode,
        muscleIntensity: muscleReady ? muscle.maxActive : 0,
      });
    }

    // 2. Natural skin-derived lips (uses baked 2K hero-face albedo directly when active & un-overridden)
    const lipLayers = style.skinLayers.filter((l) => l.enabled && l.kind === 'makeup_lips');
    const useHeroFaceLips = Boolean(heroFaceImg && heroDetail > 0.01 && lipLayers.length === 0);
    const lipsKey = `${lipCanvasSize}|${safeSkinHex}|${input.renderMode ?? 'mtoon'}|${useHeroFaceLips ? `${style.heroFacePresetId}:${Math.round(heroDetail * 100)}` : 'proc'}|${JSON.stringify(lipLayers)}`;
    if (this.lipMaterials.length > 0 && lipsKey !== this.lastLipsKey) {
      this.lastLipsKey = lipsKey; this.lipRedrawCount += 1; this.ensureLipNormalMap();
      for (const l of lipLayers) this.resolveCustomImage(l.customDataUrl);
      if (useHeroFaceLips || lipLayers.some((l) => l.opacity > 0.01 && ((l.patternId && l.patternId !== 'solid') || Boolean(l.customDataUrl)))) {
        const targetLipSize = useHeroFaceLips ? lipCanvasSize : LIP_ALBEDO_SIZE;
        const lipCanvas = this.ensureCanvas('lipAlbedo', targetLipSize);
        const lCtx = lipCanvas?.getContext('2d');
        if (lipCanvas && lCtx) {
          if (useHeroFaceLips && heroFaceImg) drawHeroFaceLipCanvas(lCtx, targetLipSize, safeSkinHex, heroFaceImg, heroDetail);
          else drawLipAlbedoTexture(lCtx, baseRgb, lipLayers, this.customImages);
          this.lipAlbedoTex = this.ensureTexture('lipAlbedo', lipCanvas, THREE.SRGBColorSpace);
          this.lipAlbedoTex.needsUpdate = true;
        }
      }
    }
    if (this.lipMaterials.length > 0) {
      if (useHeroFaceLips && this.lipAlbedoTex) applyHeroFaceLipMaterials(this.lipMaterials, this.lipAlbedoTex);
      else applyLipPbrToMaterials(this.lipMaterials, baseRgb, lipLayers, this.lipNormalTex, isPbrMode, this.lipAlbedoTex);
    }

    // 2b. Natural translucent fingernails / toenails
    const nailsKey = `${safeSkinHex}|${input.renderMode ?? 'mtoon'}`;
    if (this.nailMaterials.length > 0 && nailsKey !== this.lastNailsKey) {
      this.lastNailsKey = nailsKey;
      this.nailRedrawCount += 1;
    }
    if (this.nailMaterials.length > 0) {
      applyNailPbrToMaterials(this.nailMaterials, baseRgb);
    }

    // 3. Eye Studio v2 (512×512 iris fibers + upper-lid AO + clearcoat cornea with live IBL catchlights)
    const eyeProfile = getSolavisHeroEyeProfile(style.heroFacePresetId);
    const scleraHex = eyeProfile ? eyeProfile.scleraHex : EYE_SCLERA_HEX[style.eyes.scleraColor];
    const uiLeftIris = sanitizeColorHex(style.eyes.leftIrisColor, eyeProfile?.irisHex ?? '#3B9AD9');
    const uiRightIris = style.eyes.heterochromia
      ? sanitizeColorHex(style.eyes.rightIrisColor, uiLeftIris)
      : uiLeftIris;
    const leftIris = uiRightIris;
    const rightIris = uiLeftIris;
    const profileKey = eyeProfile ? `${eyeProfile.irisRadiusRatio}|${eyeProfile.pupilRadiusRatio}|${eyeProfile.lidAoStrength}` : 'std';
    const eyeLeftKey = `${leftIris}|${style.eyes.pupilType}|${scleraHex}|${style.eyes.emissiveGlow}|${profileKey}`;
    const eyeRightKey = `${rightIris}|${style.eyes.pupilType}|${scleraHex}|${style.eyes.emissiveGlow}|${profileKey}`;

    if (this.eyeLeftMaterials.length > 0 && eyeLeftKey !== this.lastEyeLeftKey) {
      this.lastEyeLeftKey = eyeLeftKey;
      this.eyeRedrawCount += 1;
      const leftCanvas = this.ensureCanvas('eyeLeft', EYE_SIZE);
      const ctx = leftCanvas?.getContext('2d');
      if (leftCanvas && ctx) {
        drawEyeTexture(ctx, EYE_LEFT_UV_CENTER.u, EYE_LEFT_UV_CENTER.v, leftIris, style.eyes.pupilType, scleraHex, style.eyes.emissiveGlow, eyeProfile);
        this.eyeLeftTex = this.ensureTexture('eyeLeft', leftCanvas, THREE.SRGBColorSpace);
        this.eyeLeftTex.needsUpdate = true;
      }
    }
    if (this.eyeLeftMaterials.length > 0 && this.eyeLeftTex) applyEyePbrToMaterials(this.eyeLeftMaterials, this.eyeLeftTex, leftIris, style.eyes.emissiveGlow, isPbrMode);

    if (this.eyeRightMaterials.length > 0 && eyeRightKey !== this.lastEyeRightKey) {
      this.lastEyeRightKey = eyeRightKey; this.eyeRedrawCount += 1;
      const rightCanvas = this.ensureCanvas('eyeRight', EYE_SIZE);
      const ctx = rightCanvas?.getContext('2d');
      if (rightCanvas && ctx) {
        drawEyeTexture(ctx, EYE_RIGHT_UV_CENTER.u, EYE_RIGHT_UV_CENTER.v, rightIris, style.eyes.pupilType, scleraHex, style.eyes.emissiveGlow, eyeProfile);
        this.eyeRightTex = this.ensureTexture('eyeRight', rightCanvas, THREE.SRGBColorSpace);
        this.eyeRightTex.needsUpdate = true;
      }
    }
    if (this.eyeRightMaterials.length > 0 && this.eyeRightTex) applyEyePbrToMaterials(this.eyeRightMaterials, this.eyeRightTex, rightIris, style.eyes.emissiveGlow, isPbrMode);

    // Apply optional 2K baked hero-face PBR overrides (normal/ORM/sheen/cornea) AFTER procedural defaults
    this.heroFace.applyAaaMaterialOverrides();

    // 4. 3-Color Hair Shader (modular CC-03 hair/beard meshes)
    this.applyHairOnly(style, safeHairHex);
  }

  /** Invalidate only hair/beard/eyebrow keys (never triggers skin/eye/lip/nail redraws). */
  invalidateHairDirtyKeys(): void {
    this.lastHairKey = ''; this.lastBeardKey = ''; this.lastEyebrowKey = '';
  }

  /** Force re-apply after external baseline restore (e.g. Look/MToon toggle or async decal decode). */
  invalidateDirtyKeys(): void {
    this.lastSkinKey = ''; this.lastLipsKey = ''; this.lastNailsKey = '';
    this.lastEyeLeftKey = ''; this.lastEyeRightKey = '';
    this.invalidateHairDirtyKeys();
  }

  /** Read Canvas2D redraw counters for deterministic cache-separation tests. */
  getDebugRedrawCounts(): Readonly<{ skin: number; lips: number; nails: number; eyes: number; hair: number }> {
    return { skin: this.skinRedrawCount, lips: this.lipRedrawCount, nails: this.nailRedrawCount, eyes: this.eyeRedrawCount, hair: this.hairRedrawCount };
  }

  private getOrBuildFaceUvLut(skinSize: number): FaceUvLutEntry | null {
    const cached = this.uvLutBySize.get(skinSize);
    if (cached) return cached;
    if (this.boundSkinMeshes.length === 0 || !this.boundHeadBoneWorld) return null;
    const built = buildFaceUvLut(this.boundSkinMeshes, this.boundHeadBoneWorld, this.boundMaxHeadY, skinSize);
    this.uvLutBySize.set(skinSize, built);
    return built;
  }

  private getOrBuildStubbleMask(skinSize: number): StubbleMaskEntry | null {
    if (this.stubbleMaskBySize.has(skinSize)) return this.stubbleMaskBySize.get(skinSize) ?? null;
    if (this.boundSkinMeshes.length === 0 || !this.boundHeadBoneWorld) return null;
    const built = buildUndercutStubbleMask(this.boundSkinMeshes, this.boundHeadBoneWorld, this.boundMaxHeadY, skinSize);
    this.stubbleMaskBySize.set(skinSize, built);
    return built;
  }

  private ensureCanvas(slot: CreatorShaderCanvasSlot, size: number): HTMLCanvasElement | null {
    const key = `${slot}Canvas` as const;
    if (!isCanvasSizeMatch(this[key], size)) {
      this[key] = createOffscreenCanvas(size);
      if (slot === 'skinEmissive') this.skinEmissiveImageData = null;
    }
    return this[key];
  }

  private ensureTexture(slot: CreatorShaderTextureSlot, canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
    const key = `${slot}Tex` as const;
    if (needsTextureRecreate(this[key], canvas)) {
      this[key]?.dispose();
      const tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.colorSpace = colorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this[key] = tex;
    }
    return this[key]!;
  }

  unbind(): void {
    for (const r of this.upgradedHairRoots) restoreSculptedHairRoot(r, this.hairSwaps);
    this.upgradedHairRoots.clear();
    for (const b of this.baselineMap.values()) {
      restoreBaseline(b);
    }
    this.baselineMap.clear();

    // Restore original materials back onto meshes BEFORE disposing upgraded MeshPhysicalMaterials.
    const toDispose = new Set<THREE.MeshPhysicalMaterial>();
    for (const swap of this.physicalSwaps) {
      if (swap.slotIndex >= 0 && Array.isArray(swap.mesh.material)) {
        swap.mesh.material[swap.slotIndex] = swap.original;
      } else {
        swap.mesh.material = swap.original;
      }
      toDispose.add(swap.physical);
    }
    this.physicalSwaps = [];
    for (const phys of toDispose) {
      phys.dispose();
    }

    this.skinMaterials = [];
    this.lipMaterials = [];
    this.nailMaterials = [];
    this.eyeLeftMaterials = [];
    this.eyeRightMaterials = [];
    this.hairMaterials = [];
    this.beardMaterials = [];
    this.eyebrowMaterials = [];
    this.uvLut = null; this.uvFeather = null; this.coveredTexels = null; this.stubbleMask = null;
    this.boundSkinMeshes = []; this.boundHeadBoneWorld = null;
    this.uvLutBySize.clear(); this.stubbleMaskBySize.clear();
    this.skinEmissiveImageData = null;
    this.skinPbrStaticReady = false;
    this.lipNormalReady = false;
    this.lastSkinWrinkleNormalKey = '';
    for (const img of this.customImages.values()) { img.onload = null; img.onerror = null; }
    this.customImages.clear();
    this.onAsyncTextureReady = undefined;
    this.lastStyleInput = null;
    this.muscleRelief.reset();
    this.bodyTattoos.reset();
    this.heroFace.reset();
    this.invalidateDirtyKeys();
    this.disposeTextures();
  }

  private disposeTextures(): void {
    for (const key of ['skinAlbedoTex', 'skinEmissiveTex', 'skinRoughnessTex', 'skinAoTex', 'skinNormalTex', 'lipNormalTex', 'lipAlbedoTex', 'eyeLeftTex', 'eyeRightTex', 'hairTex'] as const) {
      this[key]?.dispose();
      this[key] = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.muscleRelief.dispose();
    this.bodyTattoos.dispose();
    this.heroFace.dispose();
    this.unbind();
    this.skinAlbedoCanvas = null; this.skinEmissiveCanvas = null; this.skinRoughnessCanvas = null;
    this.skinAoCanvas = null; this.skinNormalCanvas = null; this.lipNormalCanvas = null; this.lipAlbedoCanvas = null;
    this.faceAlbedoCanvas = null; this.faceEmissiveCanvas = null; this.eyeLeftCanvas = null; this.eyeRightCanvas = null; this.hairCanvas = null;
    this.customImages.clear();
  }
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-sss.ts:13

```ts
export interface SkinSssUniforms {
  uSagaSssColor: { value: THREE.Color };
  uSagaSssStrength: { value: number };
  uSagaRimStrength: { value: number };
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-sss.ts:24

```ts
export function computeSkinSubsurfaceColor(baseRgb: [number, number, number]): THREE.Color {
  const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
  const warmth = baseRgb[0] - (baseRgb[1] + baseRgb[2]) * 0.5;
  const warmGate = Math.max(0, Math.min(1, (warmth - 4) / 26));
  const scale = 0.25 + 0.75 * Math.min(1, Math.max(0, lum / 0.65));
  const baseR = baseRgb[0] / 255;
  const baseG = baseRgb[1] / 255;
  const baseB = baseRgb[2] / 255;
  // Blend warm hemoglobin shift only on warm skin hues; preserve hue on blue/green/violet fantasy skins.
  const r = Math.min(1, baseR * (0.85 + 0.25 * warmGate) + 0.30 * warmGate * scale);
  const g = Math.min(1, baseG * (0.82 - 0.16 * warmGate) + 0.08 * warmGate * scale + 0.10 * (1 - warmGate) * scale);
  const b = Math.min(1, baseB * (0.85 - 0.22 * warmGate) + 0.04 * warmGate * scale + 0.14 * (1 - warmGate) * scale);
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-sss.ts:40

```ts
export function attachSkinSubsurfaceShader(mat: THREE.Material): void {
  if (!(mat instanceof THREE.MeshPhysicalMaterial)) return;
  const ud = mat.userData as SssMaterialUserData;
  if (ud.sagaTreeSkinSss) return;

  const uniforms: SkinSssUniforms = {
    uSagaSssColor: { value: new THREE.Color(0.85, 0.32, 0.20) },
    uSagaSssStrength: { value: 0.24 },
    uSagaRimStrength: { value: 0.14 },
  };
  ud.sagaTreeSkinSss = uniforms;
  mat.customProgramCacheKey = () => SKIN_SSS_CACHE_KEY;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSagaSssColor = uniforms.uSagaSssColor;
    shader.uniforms.uSagaSssStrength = uniforms.uSagaSssStrength;
    shader.uniforms.uSagaRimStrength = uniforms.uSagaRimStrength;

    shader.fragmentShader =
      `uniform vec3 uSagaSssColor;\nuniform float uSagaSssStrength;\nuniform float uSagaRimStrength;\n` +
      shader.fragmentShader;

    const anchor = '#include <opaque_fragment>';
    if (shader.fragmentShader.includes(anchor)) {
      shader.fragmentShader = shader.fragmentShader.replace(
        anchor,
        `
        // CC-04 #1429 #6/#9: soft backlit subsurface scatter + view-dependent Fresnel skin rim
        // Assumes styleLights.key remains directionalLights[0] in scene traversal order.
        vec3 sagaN = length(normal) > 1e-4 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
        vec3 sagaV = length(vViewPosition) > 1e-4 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
        float sagaNoV = clamp(abs(dot(sagaN, sagaV)), 0.0, 1.0);
        float sagaInvNoV = 1.0 - sagaNoV;
        float sagaFresnel = sagaInvNoV * sagaInvNoV * sagaInvNoV;
        float sagaBackWarm = 0.0;
        #if NUM_DIR_LIGHTS > 0
          vec3 sagaKeyDir = length(directionalLights[0].direction) > 1e-4 ? normalize(directionalLights[0].direction) : vec3(0.0, 1.0, 0.0);
          float sagaWrap = clamp((dot(sagaN, sagaKeyDir) + 0.45) / 1.45, 0.0, 1.0);
          float sagaBackDot = max(1e-4, dot(sagaV, -sagaKeyDir));
          float sagaBack = pow(sagaBackDot, 2.2);
          sagaBackWarm = (sagaFresnel * 0.65 + sagaBack * 0.55) * (0.35 + 0.65 * (1.0 - sagaWrap));
        #else
          sagaBackWarm = sagaFresnel * 0.45;
        #endif
        outgoingLight += diffuseColor.rgb * uSagaSssColor * sagaBackWarm * uSagaSssStrength;
        outgoingLight += mix(diffuseColor.rgb, uSagaSssColor, 0.55) * (sagaFresnel * sagaFresnel) * uSagaRimStrength;
        ${anchor}`,
      );
    }
  };
  mat.needsUpdate = true;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-sss.ts:93

```ts
export function updateSkinSssUniforms(
  mat: THREE.Material,
  baseRgb: [number, number, number],
  metallic: number,
  isPbrMode: boolean,
): void {
  const ud = mat.userData as SssMaterialUserData;
  const uniforms = ud.sagaTreeSkinSss;
  if (!uniforms) return;
  const dielec = Math.max(0, 1 - Math.max(0, Math.min(1, metallic)));
  const lum = (0.2126 * baseRgb[0] + 0.7152 * baseRgb[1] + 0.0722 * baseRgb[2]) / 255;
  const rimScale = 0.45 + 0.55 * Math.min(1, lum / 0.55);
  uniforms.uSagaSssColor.value.copy(computeSkinSubsurfaceColor(baseRgb));
  uniforms.uSagaSssStrength.value = (isPbrMode ? 0.36 : 0.20) * dielec;
  uniforms.uSagaRimStrength.value = (isPbrMode ? 0.14 : 0.07) * dielec * rimScale;
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-stubble.ts:14

```ts
export function isUndercutHairTraitId(hairTraitId: string | null | undefined): boolean {
  if (!hairTraitId) return false;
  return UNDERCUT_HAIR_IDS.has(hairTraitId.trim().toLowerCase());
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-stubble.ts:28

```ts
export function buildUndercutStubbleMask(
  skinMeshes: readonly THREE.Mesh[],
  headBoneWorldPos: THREE.Vector3,
  maxHeadY: number,
  skinSize = SKIN_SIZE,
): { texels: Int32Array; alpha: Uint8Array } | null {
  const mask = new Uint8Array(skinSize * skinSize);
  const headY = headBoneWorldPos.y;
  const headH = Math.max(0.14, maxHeadY - headY + 0.045);
  const yMin = headY - 0.032;
  const yMax = maxHeadY - headH * 0.14;
  const maxUvSpan = skinSize * 0.45;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const mesh of skinMeshes) {
    mesh.updateWorldMatrix(true, false);
    const mw = mesh.matrixWorld;
    normalMatrix.getNormalMatrix(mw);
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    if (!pos || !uv) continue;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const maxAttr = Math.min(pos.count, uv.count, norm ? norm.count : pos.count);

    for (let t = 0; t < triCount; t += 1) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= maxAttr || i1 >= maxAttr || i2 >= maxAttr) continue;

      v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);

      const cy = (v0.y + v1.y + v2.y) / 3;
      if (cy < yMin || cy > yMax) continue;
      const cz = (v0.z + v1.z + v2.z) / 3 - headBoneWorldPos.z;
      const cx = (v0.x + v1.x + v2.x) / 3 - headBoneWorldPos.x;
      // Exclude front face & front cheeks completely; include only temples behind hairline and back of skull.
      if (cz > 0.032) continue;
      if (norm) {
        n0.fromBufferAttribute(norm, i0).applyMatrix3(normalMatrix);
        n1.fromBufferAttribute(norm, i1).applyMatrix3(normalMatrix);
        n2.fromBufferAttribute(norm, i2).applyMatrix3(normalMatrix);
        const nz = (n0.z + n1.z + n2.z) / 3;
        if (nz > 0.25) continue;
      }

      // Rough ear exclusion band so pinnae stay clean skin tone.
      const earDist = Math.abs(Math.abs(cx) - 0.088);
      if (Math.abs(cx) > 0.072 && earDist < 0.025 && cz > -0.022 && cz < 0.022 && cy < headY + 0.048) {
        continue;
      }

      const u0 = uv.getX(i0) * (skinSize - 1);
      const tv0 = uv.getY(i0) * (skinSize - 1);
      const u1 = uv.getX(i1) * (skinSize - 1);
      const tv1 = uv.getY(i1) * (skinSize - 1);
      const u2 = uv.getX(i2) * (skinSize - 1);
      const tv2 = uv.getY(i2) * (skinSize - 1);
      const minUf = Math.min(u0, u1, u2);
      const maxUf = Math.max(u0, u1, u2);
      const minVf = Math.min(tv0, tv1, tv2);
      const maxVf = Math.max(tv0, tv1, tv2);
      if (maxUf - minUf > maxUvSpan || maxVf - minVf > maxUvSpan) continue;
      const denom = (tv1 - tv2) * (u0 - u2) + (u2 - u1) * (tv0 - tv2);
      if (Math.abs(denom) < 1e-6) continue;
      const inv = 1 / denom;

      const minU = Math.max(0, Math.floor(minUf));
      const maxU = Math.min(skinSize - 1, Math.ceil(maxUf));
      const minV = Math.max(0, Math.floor(minVf));
      const maxV = Math.min(skinSize - 1, Math.ceil(maxVf));

      for (let py = minV; py <= maxV; py += 1) {
        for (let px = minU; px <= maxU; px += 1) {
          const w0 = ((tv1 - tv2) * (px - u2) + (u2 - u1) * (py - tv2)) * inv;
          const w1 = ((tv2 - tv0) * (px - u2) + (u0 - u2) * (py - tv2)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

          const wy = w0 * v0.y + w1 * v1.y + w2 * v2.y;
          const wz = w0 * v0.z + w1 * v1.z + w2 * v2.z - headBoneWorldPos.z;
          const wx = w0 * v0.x + w1 * v1.x + w2 * v2.x - headBoneWorldPos.x;
          // Exclude sideburn area below eye line in front of ear.
          if (wz > -0.008 && wy < headY + 0.048) continue;
          const fadeNapeT = Math.max(0, Math.min(1, (wy - yMin) / 0.095));
          const fadeNape = fadeNapeT * fadeNapeT * (3 - 2 * fadeNapeT);
          const fadeTopT = Math.max(0, Math.min(1, (yMax - wy) / 0.036));
          const fadeTop = fadeTopT * fadeTopT * (3 - 2 * fadeTopT);
          const fadeFrontT = Math.max(0, Math.min(1, (0.032 - wz) / 0.082));
          const fadeFront = fadeFrontT * fadeFrontT * (3 - 2 * fadeFrontT);
          const fadeEar =
            Math.abs(wx) > 0.066 && wz > -0.032 && wz < 0.026 && wy < headY + 0.062
              ? Math.max(0, Math.min(1, (wy - (headY + 0.036)) / 0.026))
              : 1;
          const val = Math.round(255 * fadeNape * fadeTop * fadeFront * fadeEar);
          if (val <= 2) continue;
          const idx = py * skinSize + px;
          if (val > mask[idx]) mask[idx] = val;
        }
      }
    }
  }

  const list: number[] = [];
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] > 0) list.push(i);
  }
  if (list.length < 40) return null;
  const texels = new Int32Array(list);
  const alpha = new Uint8Array(list.length);
  for (let i = 0; i < list.length; i += 1) alpha[i] = mask[list[i]];
  return { texels, alpha };
}
```

### src/infrastructure/character/avatar/avatar-creator-shader-stubble.ts:155

```ts
export function compositeUndercutStubble(
  ctx: CanvasRenderingContext2D,
  mask: { texels: Int32Array; alpha: Uint8Array },
  baseRgb: [number, number, number],
  hairHex: string,
  skinSize = SKIN_SIZE,
): void {
  const img = ctx.getImageData(0, 0, skinSize, skinSize);
  const d = img.data;
  const r = parseInt(hairHex.slice(1, 3), 16) || 40;
  const g = parseInt(hairHex.slice(3, 5), 16) || 36;
  const b = parseInt(hairHex.slice(5, 7), 16) || 38;
  // Blend hair color toward cool slate-gray so shaved roots read as soft buzzed shadow, never flat paint.
  const stubbleRgb = mixRgb([r, g, b], [104, 106, 112], 0.62);
  const skinShift = mixRgb(baseRgb, stubbleRgb, 0.28);
  for (let k = 0; k < mask.texels.length; k += 1) {
    const idx = mask.texels[k];
    const px = idx % skinSize;
    const py = Math.floor(idx / skinSize);
    const grain = 0.72 + 0.44 * hash2d(px * 1.15, py * 1.15);
    const a = Math.min(0.28, (mask.alpha[k] / 255) * 0.28 * grain);
    const p = idx * 4;
    d[p] = Math.round(d[p] * (1 - a) + skinShift[0] * a);
    d[p + 1] = Math.round(d[p + 1] * (1 - a) + skinShift[1] * a);
    d[p + 2] = Math.round(d[p + 2] * (1 - a) + skinShift[2] * a);
  }
  ctx.putImageData(img, 0, 0);
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:40

```ts
export interface FaceTrackingRuntimeState {
  status: FaceTrackingStatus;
  message: string;
  drive: FaceTrackingDrive | null;
  fpsCap: number;
  qualityProfileId: FaceTrackingQualityProfile['id'];
  qualityProfileLabelDe: string;
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:49

```ts
export type FaceTrackingStateListener = (state: FaceTrackingRuntimeState) => void;
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:52

```ts
export interface FaceTrackingDetector {
  detect(video: HTMLVideoElement, timestampMs: number): FaceTrackingSample[];
  dispose(): void;
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:57

```ts
export type FaceTrackingDetectorFactory = (
  profile: FaceTrackingQualityProfile,
) => Promise<FaceTrackingDetector>;
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:61

```ts
export interface FaceTrackingApplyTarget {
  applyFaceTrackingDrive(drive: FaceTrackingDrive): void;
  resetFaceTrackingPose(): void;
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:74

```ts
export function getActiveFaceTrackingRuntime(): AvatarFaceTrackingRuntime | null {
  return activeFaceTrackingRuntime;
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:82

```ts
export function samplesFromBlendshapeFaces(
  faces: readonly {
    presence?: number;
    headYaw?: number;
    headPitch?: number;
    headRoll?: number;
    eyeLookX?: number;
    eyeLookY?: number;
    blinkLeft?: number;
    blinkRight?: number;
    smile?: number;
    browDown?: number;
    jawOpen?: number;
  }[],
): FaceTrackingSample[] {
  return faces.map((face, index) => ({
    presence: face.presence ?? 0,
    headYaw: face.headYaw ?? 0,
    headPitch: face.headPitch ?? 0,
    headRoll: face.headRoll ?? 0,
    eyeLookX: face.eyeLookX ?? 0,
    eyeLookY: face.eyeLookY ?? 0,
    blinkLeft: face.blinkLeft ?? 0,
    blinkRight: face.blinkRight ?? 0,
    smile: face.smile ?? 0,
    browDown: face.browDown ?? 0,
    jawOpen: face.jawOpen ?? 0,
    faceIndex: index,
    faceCount: faces.length,
  }));
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:118

```ts
export async function createMediaPipeFaceTrackingDetector(
  profile: FaceTrackingQualityProfile = resolveFaceTrackingQualityProfile({}),
): Promise<FaceTrackingDetector | null> {
  if (typeof window === 'undefined') return null;
  try {
    // Dynamic import of pinned dependency — only after explicit user start.
    const mod = await import('@mediapipe/tasks-vision');
    const fileset = await mod.FilesetResolver.forVisionTasks(MEDIAPIPE_VISION_WASM_PATH);
    const landmarker = await mod.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: MEDIAPIPE_FACE_LANDMARKER_MODEL_PATH,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: profile.outputFaceBlendshapes,
      outputFacialTransformationMatrixes: profile.outputFacialTransformationMatrixes,
    });

    const scoreOf = (
      categories: Array<{ categoryName: string; score: number }> | undefined,
      name: string,
    ): number => {
      if (!categories) return 0;
      const hit = categories.find((c) => c.categoryName === name);
      return hit?.score ?? 0;
    };

    return {
      detect(video, timestampMs) {
        const result = landmarker.detectForVideo(video, timestampMs);
        const shapes = result.faceBlendshapes ?? [];
        if (shapes.length === 0) return [];
        const faces = shapes.map((shape, index) => {
          const cats = shape.categories;
          const head = profile.enableHeadPose
            ? liveActHeadPoseFromFacialTransform(result.facialTransformationMatrixes?.[index]?.data)
            : null;
          return {
            presence: 1,
            headYaw: head?.yaw ?? 0,
            headPitch: head?.pitch ?? 0,
            headRoll: head?.roll ?? 0,
            // Toward the user's left = left eye out, right eye in (In/Out are nose-relative).
            eyeLookX:
              scoreOf(cats, 'eyeLookOutLeft') -
              scoreOf(cats, 'eyeLookInLeft') +
              (scoreOf(cats, 'eyeLookInRight') - scoreOf(cats, 'eyeLookOutRight')),
            eyeLookY:
              scoreOf(cats, 'eyeLookUpLeft') +
              scoreOf(cats, 'eyeLookUpRight') -
              (scoreOf(cats, 'eyeLookDownLeft') + scoreOf(cats, 'eyeLookDownRight')),
            blinkLeft: scoreOf(cats, 'eyeBlinkLeft'),
            blinkRight: scoreOf(cats, 'eyeBlinkRight'),
            smile: Math.max(scoreOf(cats, 'mouthSmileLeft'), scoreOf(cats, 'mouthSmileRight')),
            browDown: Math.max(scoreOf(cats, 'browDownLeft'), scoreOf(cats, 'browDownRight')),
            jawOpen: scoreOf(cats, 'jawOpen'),
          };
        });
        return samplesFromBlendshapeFaces(faces);
      },
      dispose() {
        try {
          landmarker.close?.();
        } catch {
          // ignore
        }
      },
    };
  } catch (error) {
    console.warn('[face-tracking] MediaPipe unavailable', error);
    return null;
  }
}
```

### src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts:193

```ts
export class AvatarFaceTrackingRuntime {
  private status: FaceTrackingStatus = 'idle';
  private message = faceTrackingStatusLabelDe('idle');
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private detector: FaceTrackingDetector | null = null;
  private raf = 0;
  private lastFrameAt = 0;
  private drive: FaceTrackingDrive | null = null;
  private disposed = false;
  private startToken = 0;
  private visibilityHandler: (() => void) | null = null;
  private readonly limits: FaceTrackingLimits;
  private readonly qualityProfile: FaceTrackingQualityProfile;
  private readonly fpsCap: number;
  private target: FaceTrackingApplyTarget | null = null;

  constructor(
    private readonly onStateChange?: FaceTrackingStateListener,
    private readonly detectorFactory: FaceTrackingDetectorFactory = async (profile) => {
      const detector = await createMediaPipeFaceTrackingDetector(profile);
      if (!detector) {
        throw new Error('unsupported');
      }
      return detector;
    },
    limits: FaceTrackingLimits = DEFAULT_FACE_TRACKING_LIMITS,
  ) {
    this.limits = limits;
    this.qualityProfile = resolveFaceTrackingQualityProfile({
      isMobile: isMobileHint(),
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
      limits,
    });
    this.fpsCap = this.qualityProfile.fpsCap;
    this.emit();
  }

  bindTarget(target: FaceTrackingApplyTarget | null): void {
    this.target = target;
  }

  getState(): FaceTrackingRuntimeState {
    return {
      status: this.status,
      message: this.message,
      drive: this.drive,
      fpsCap: this.fpsCap,
      qualityProfileId: this.qualityProfile.id,
      qualityProfileLabelDe: this.qualityProfile.labelDe,
    };
  }

  getQualityProfile(): FaceTrackingQualityProfile {
    return this.qualityProfile;
  }

  /** Explicit user action only — never auto-start on construct/reload. */
  async start(): Promise<void> {
    if (this.disposed) return;
    const token = (this.startToken += 1);
    if (this.status === 'active' || this.status === 'starting') return;

    // Fail-closed singleton: stop the other surface before claiming the camera (#244 / #329).
    if (activeFaceTrackingRuntime && activeFaceTrackingRuntime !== this) {
      activeFaceTrackingRuntime.stop();
    }
    claimLiveActCamera(this);
    activeFaceTrackingRuntime = this;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.setStatus('unsupported', faceTrackingStatusLabelDe('unsupported'));
      this.releaseActiveClaim();
      return;
    }

    this.setStatus('starting', faceTrackingStatusLabelDe('starting'));

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: this.fpsCap, max: this.fpsCap },
        },
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        this.setStatus('denied', faceTrackingStatusLabelDe('denied'));
        this.releaseActiveClaim();
        return;
      }
      if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        this.setStatus('unsupported', 'Keine Kamera gefunden.');
        this.releaseActiveClaim();
        return;
      }
      this.setStatus('error', faceTrackingStatusLabelDe('error'));
      this.releaseActiveClaim();
      return;
    }

    if (this.disposed || token !== this.startToken || activeFaceTrackingRuntime !== this) {
      this.cleanupMedia();
      return;
    }

    try {
      this.detector = await this.detectorFactory(this.qualityProfile);
    } catch {
      this.cleanupMedia();
      this.setStatus('unsupported', faceTrackingStatusLabelDe('unsupported'));
      this.releaseActiveClaim();
      return;
    }

    if (this.disposed || token !== this.startToken || activeFaceTrackingRuntime !== this) {
      this.cleanupMedia();
      return;
    }

    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => undefined);
    if (this.disposed || token !== this.startToken || activeFaceTrackingRuntime !== this) {
      this.cleanupMedia();
      return;
    }

    this.visibilityHandler = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        if (this.status === 'active') {
          this.setStatus('paused', faceTrackingStatusLabelDe('paused'));
        }
      } else if (this.status === 'paused') {
        this.setStatus('active', faceTrackingStatusLabelDe('active'));
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);

    this.setStatus('active', faceTrackingStatusLabelDe('active'));
    this.lastFrameAt = 0;
    this.loop();
  }

  stop(): void {
    if (this.disposed) return;
    this.cancelLoop();
    this.cleanupMedia();
    this.drive = null;
    this.target?.resetFaceTrackingPose();
    this.releaseActiveClaim();
    this.setStatus('stopped', faceTrackingStatusLabelDe('stopped'));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelLoop();
    this.cleanupMedia();
    this.drive = null;
    this.target = null;
    this.releaseActiveClaim();
    this.setStatus('idle', faceTrackingStatusLabelDe('idle'));
  }

  /** Test/helper: push one sample through the same map/smooth path. */
  ingestSampleForTests(sample: FaceTrackingSample): FaceTrackingDrive {
    const mapped = mapFaceTrackingSample(sample, this.limits);
    this.drive = smoothFaceTrackingDrive(this.drive, mapped, this.limits.smooth);
    assertFaceTrackingDriveLocalOnly(this.drive);
    this.target?.applyFaceTrackingDrive(this.drive);
    if (mapped.trackingLost) {
      this.setStatus('lost', faceTrackingStatusLabelDe('lost'));
    } else if (this.status === 'lost' || this.status === 'active') {
      this.setStatus('active', faceTrackingStatusLabelDe('active'));
    }
    return this.drive;
  }

  private releaseActiveClaim(): void {
    if (activeFaceTrackingRuntime === this) {
      activeFaceTrackingRuntime = null;
    }
    releaseLiveActCamera(this);
  }

  private loop = (): void => {
    if (this.disposed || this.status === 'stopped' || this.status === 'idle') return;
    this.raf = requestAnimationFrame(this.loop);

    if (this.status === 'paused') return;
    const video = this.video;
    const detector = this.detector;
    if (!video || !detector || video.readyState < 2) return;

    const now = performance.now();
    const minDelta = 1000 / Math.max(1, this.fpsCap);
    if (now - this.lastFrameAt < minDelta) return;
    this.lastFrameAt = now;

    let faces: FaceTrackingSample[] = [];
    try {
      faces = detector.detect(video, now);
    } catch (error) {
      console.warn('[face-tracking] detect failed', error);
      this.setStatus('error', faceTrackingStatusLabelDe('error'));
      this.stop();
      return;
    }

    const primary = selectPrimaryFaceIndex(faces);
    const sample =
      primary >= 0
        ? { ...faces[primary], faceIndex: primary, faceCount: faces.length }
        : createEmptyFaceTrackingSample();

    const mapped = mapFaceTrackingSample(sample, this.limits);
    this.drive = smoothFaceTrackingDrive(this.drive, mapped, this.limits.smooth);
    assertFaceTrackingDriveLocalOnly(this.drive);
    this.target?.applyFaceTrackingDrive(this.drive);

    if (mapped.trackingLost) {
      if (this.status !== 'lost') this.setStatus('lost', faceTrackingStatusLabelDe('lost'));
    } else if (this.status === 'lost') {
      this.setStatus('active', faceTrackingStatusLabelDe('active'));
    } else {
      this.emit();
    }
  };

  private cancelLoop(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private cleanupMedia(): void {
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    try {
      this.detector?.dispose();
    } catch {
      // ignore
    }
    this.detector = null;
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private setStatus(status: FaceTrackingStatus, message: string): void {
    this.status = status;
    this.message = message;
    this.emit();
  }

  private emit(): void {
    this.onStateChange?.(this.getState());
  }
}
```

### src/infrastructure/character/avatar/avatar-facial-runtime.ts:20

```ts
export interface AvatarFacialRuntimeState {
  availability: FacialAvailability;
  weights: Readonly<Partial<Record<FacialCanonicalKey, number>>>;
  message: string;
}
```

### src/infrastructure/character/avatar/avatar-facial-runtime.ts:49

```ts
export class AvatarFacialRuntime {
  private vrm?: VRM;
  private availability: FacialAvailability = resolveFacialAvailability([]);
  private weights: Partial<Record<FacialCanonicalKey, number>> = createNeutralFacialWeights();
  private disposed = false;

  constructor(private readonly onStateChange?: FacialStateListener) {}

  bind(vrm: VRM | undefined): void {
    this.resetInternal(false);
    this.vrm = vrm;
    const present = listVrmExpressionNames(vrm);
    // Also accept preset names that setValue can resolve even if map keys differ in casing.
    const expanded = new Set(present);
    if (vrm?.expressionManager) {
      for (const key of FACIAL_CANONICAL_KEYS) {
        for (const alias of [
          key,
          key.charAt(0).toUpperCase() + key.slice(1),
          key.toUpperCase(),
        ]) {
          try {
            const expr = vrm.expressionManager.getExpression?.(alias);
            if (expr) expanded.add(alias);
          } catch {
            // ignore unknown
          }
        }
      }
      // Known VRM presets often registered even when expressionMap iteration differs.
      for (const alias of [
        'blink',
        'neutral',
        'happy',
        'angry',
        'sad',
        'aa',
        'ih',
        'ou',
        'ee',
        'oh',
        'joy',
        'anger',
        'sorrow',
        'A',
        'I',
        'U',
        'E',
        'O',
      ]) {
        try {
          if (vrm.expressionManager.getExpression?.(alias)) expanded.add(alias);
        } catch {
          // ignore
        }
      }
    }
    this.availability = resolveFacialAvailability([...expanded]);
    this.weights = createNeutralFacialWeights();
    this.applyAllWeights();
    this.emit(
      this.availability.available.length > 0
        ? `Facial bereit (${this.availability.available.length} Expressions).`
        : 'Keine VRM-Expressions erkannt — Facial fail-soft.',
    );
  }

  getAvailability(): FacialAvailability {
    return this.availability;
  }

  getWeights(): Readonly<Partial<Record<FacialCanonicalKey, number>>> {
    return this.weights;
  }

  setWeight(key: FacialCanonicalKey, weight: number): boolean {
    if (this.disposed) return false;
    if (!this.availability.available.includes(key)) {
      this.emit(this.availability.missingReasons[key] ?? 'Expression nicht verfügbar.');
      return false;
    }
    this.weights = applyFacialLayerUpdate(this.weights, key, weight);
    this.applyAllWeights();
    this.emit(`Facial: ${key}=${clampFacialWeight(weight).toFixed(2)}`);
    return true;
  }

  /**
   * LiveAct / performance capture — merge multiple weights without exclusive sibling nulling.
   * Manual preview controls keep using setWeight + applyFacialLayerUpdate.
   */
  applyWeightsBatch(updates: Readonly<Partial<Record<FacialCanonicalKey, number>>>): void {
    if (this.disposed) return;
    const next: Partial<Record<FacialCanonicalKey, number>> = { ...this.weights };
    for (const key of FACIAL_CANONICAL_KEYS) {
      const raw = updates[key];
      if (typeof raw !== 'number') continue;
      if (!this.availability.available.includes(key)) continue;
      next[key] = clampFacialWeight(raw);
    }
    this.weights = next;
    this.applyAllWeights();
    this.emit('Facial: LiveAct-Batch angewendet.');
  }

  /** Reset to Neutral; clears blink + visemes; no stuck weights. */
  resetToNeutral(): void {
    this.weights = createNeutralFacialWeights();
    this.vrm?.expressionManager?.resetValues?.();
    this.applyAllWeights();
    this.emit('Facial: Neutral');
  }

  dispose(): void {
    this.disposed = true;
    this.resetInternal(true);
    this.vrm = undefined;
  }

  private resetInternal(emit: boolean): void {
    this.vrm?.expressionManager?.resetValues?.();
    this.weights = createNeutralFacialWeights();
    this.availability = resolveFacialAvailability([]);
    if (emit) this.emit('Facial zurückgesetzt.');
  }

  private applyAllWeights(): void {
    const manager = this.vrm?.expressionManager;
    if (!manager) return;
    for (const key of FACIAL_CANONICAL_KEYS) {
      const name = this.availability.resolvedNames[key];
      if (!name) continue;
      const weight = clampFacialWeight(this.weights[key] ?? 0);
      try {
        manager.setValue(name, weight);
      } catch {
        // fail-soft per missing runtime binding
      }
    }
  }

  private emit(message: string): void {
    this.onStateChange?.({
      availability: this.availability,
      weights: this.weights,
      message,
    });
  }
}
```

### src/infrastructure/character/avatar/avatar-horn-style-runtime.ts:104

```ts
export function prepareHornCloneMaterials(root: THREE.Object3D): void {
  if (!isHornSlotRoot(root)) return;
  ensureClonedHornState(root);
}
```

### src/infrastructure/character/avatar/avatar-horn-style-runtime.ts:115

```ts
export function attachHornPivotToClone(
  clone: THREE.Object3D,
  hostHeadBone: THREE.Bone | undefined,
): void {
  if (!hostHeadBone) return;
  const prev = hornPivotMap.get(clone);
  if (prev) {
    if (prev.pivotBone.parent === hostHeadBone) return;
    prev.pivotBone.removeFromParent();
    hornPivotMap.delete(clone);
    clone.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        const bones = [...obj.skeleton.bones];
        const inverses = obj.skeleton.boneInverses.map((inv) => inv.clone());
        let restored = false;
        for (let i = 0; i < bones.length; i += 1) {
          if (bones[i] === prev.pivotBone) {
            bones[i] = hostHeadBone;
            if (prev.origHeadInv) inverses[i] = prev.origHeadInv.clone();
            restored = true;
          }
        }
        if (restored) {
          const nextSkel = new THREE.Skeleton(bones, inverses);
          obj.skeleton.dispose();
          obj.bind(nextSkel, obj.bindMatrix);
        }
      }
    });
  }
  const meshes: THREE.SkinnedMesh[] = [];
  clone.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) meshes.push(obj);
  });
  if (meshes.length === 0) return;

  const firstHeadMesh = meshes.find((m) => m.skeleton.bones.some((b) => b.name === 'head'));
  if (!firstHeadMesh) return;
  const headJointIdx = firstHeadMesh.skeleton.bones.findIndex((b) => b.name === 'head');
  const headRestInv = firstHeadMesh.skeleton.boneInverses[headJointIdx];

  hostHeadBone.updateWorldMatrix(true, false);
  clone.updateWorldMatrix(true, true);

  const bbox = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) {
      const box = m.geometry.boundingBox.clone().applyMatrix4(m.bindMatrix);
      bbox.union(box);
    }
  }
  const pivotSkelPos = bbox.isEmpty()
    ? new THREE.Vector3()
    : new THREE.Vector3(
        (bbox.min.x + bbox.max.x) * 0.5,
        bbox.min.y,
        (bbox.min.z + bbox.max.z) * 0.5,
      );
  // Use GLB rest-pose head inverseBindMatrix so live idle/LiveAct pose or stature scale
  // never displaces the pivot center on re-equip or species swap.
  const baseLocalPos = headRestInv
    ? pivotSkelPos.clone().applyMatrix4(headRestInv)
    : pivotSkelPos.clone().applyMatrix4(new THREE.Matrix4().copy(hostHeadBone.matrixWorld).invert());

  const pivotBone = new THREE.Bone();
  pivotBone.name = 'cc03-horn-pivot';
  pivotBone.position.copy(baseLocalPos);
  hostHeadBone.add(pivotBone);
  pivotBone.updateWorldMatrix(true, false);

  const pivotInvBind = new THREE.Matrix4().copy(pivotBone.matrixWorld).invert();
  for (const mesh of meshes) {
    const bones = [...mesh.skeleton.bones];
    const inverses = mesh.skeleton.boneInverses.map((inv) => inv.clone());
    let replaced = false;
    for (let i = 0; i < bones.length; i += 1) {
      if (bones[i]?.name === 'head') {
        bones[i] = pivotBone;
        const headDelta = new THREE.Matrix4()
          .copy(hostHeadBone.matrixWorld)
          .multiply(inverses[i]);
        inverses[i] = pivotInvBind.clone().multiply(headDelta);
        replaced = true;
      }
    }
    if (replaced) {
      const nextSkel = new THREE.Skeleton(bones, inverses);
      mesh.skeleton.dispose();
      mesh.bind(nextSkel, mesh.bindMatrix);
    }
  }

  hornPivotMap.set(clone, {
    pivotBone,
    baseLocalPos: baseLocalPos.clone(),
    origHeadInv: headRestInv ? headRestInv.clone() : undefined,
    isAntennae: isAntennaeRoot(clone),
  });
}
```

### src/infrastructure/character/avatar/avatar-horn-style-runtime.ts:216

```ts
export function disposeHornClonedMaterials(root: THREE.Object3D): void {
  const prev = clonedHornMap.get(root);
  if (prev) {
    for (const entry of prev.materials) {
      entry.mat.dispose();
    }
    clonedHornMap.delete(root);
  }
  const pivot = hornPivotMap.get(root);
  if (pivot) {
    pivot.pivotBone.removeFromParent();
    hornPivotMap.delete(root);
  }
}
```

### src/infrastructure/character/avatar/avatar-horn-style-runtime.ts:231

```ts
export function applyHornStyleToSlot(
  root: THREE.Object3D,
  style: AvatarHornStyleV1 | undefined,
): void {
  if (!isHornSlotRoot(root)) return;
  const pivot = hornPivotMap.get(root);
  if (!style) {
    const prev = clonedHornMap.get(root);
    if (prev) {
      for (const entry of prev.materials) {
        entry.mat.color.copy(entry.baseColor);
        if (entry.mat.shadeColorFactor && entry.baseShade) {
          entry.mat.shadeColorFactor.copy(entry.baseShade);
        }
      }
    }
    if (pivot) {
      pivot.pivotBone.position.copy(pivot.baseLocalPos);
      pivot.pivotBone.rotation.set(0, 0, 0);
      pivot.pivotBone.scale.set(1, 1, 1);
    }
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const dict = obj.morphTargetDictionary;
      const infl = obj.morphTargetInfluences;
      if (!dict || !infl) return;
      for (const name of HORN_MORPH_NAMES) {
        const idx = dict[name];
        if (typeof idx === 'number' && idx >= 0 && idx < infl.length) infl[idx] = 0;
      }
    });
    return;
  }

  const state = ensureClonedHornState(root);
  const safeScale = clampFinite(style.scale, 0.5, 1.8, 1);
  const effectiveScale = style.shape === 'small' ? 0.5 + (safeScale - 0.5) * 0.52 : safeScale;
  const ox = clampFinite(style.offsetX, -0.4, 0.4, 0);
  const oy = clampFinite(style.offsetY, -0.4, 0.4, 0);
  const tiltDeg = clampFinite(style.tilt ?? 0, -35, 35, 0);

  if (pivot) {
    pivot.pivotBone.rotation.set(THREE.MathUtils.degToRad(tiltDeg), 0, 0);
    if (pivot.isAntennae) {
      pivot.pivotBone.scale.setScalar(safeScale);
      pivot.pivotBone.position.set(
        pivot.baseLocalPos.x + ox * 0.08,
        pivot.baseLocalPos.y + oy * 0.08,
        pivot.baseLocalPos.z,
      );
    } else {
      pivot.pivotBone.scale.set(1, 1, 1);
      pivot.pivotBone.position.copy(pivot.baseLocalPos);
    }
  }

  if (typeof style.color === 'string' && HORN_HEX_RE.test(style.color.trim())) {
    const tintColor = new THREE.Color(style.color.trim());
    for (const entry of state.materials) {
      entry.mat.color.copy(tintColor);
      if (entry.mat.shadeColorFactor) {
        entry.mat.shadeColorFactor.copy(tintColor).multiplyScalar(0.72);
      }
    }
  }

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const dict = obj.morphTargetDictionary;
    const infl = obj.morphTargetInfluences;
    if (!dict || !infl) return;

    const setTarget = (name: string, weight: number) => {
      const idx = dict[name];
      if (typeof idx === 'number' && idx >= 0 && idx < infl.length) {
        infl[idx] = Math.max(0, Math.min(1, weight));
      }
    };

    const forceRam = style.traitId === 'horns-ram' || style.shape === 'ram';
    setTarget('sd_horn_swept', !forceRam && style.shape === 'swept' ? 1 : 0);
    setTarget('sd_horn_ram', forceRam ? 1 : 0);
    setTarget('sd_horn_crown', !forceRam && style.shape === 'crown' ? 1 : 0);
    setTarget('sd_horn_scale_pos', effectiveScale > 1 ? Math.min(1, (effectiveScale - 1) / 0.8) : 0);
    setTarget('sd_horn_scale_neg', effectiveScale < 1 ? Math.min(1, (1 - effectiveScale) / 0.5) : 0);
    setTarget('sd_horn_spread_pos', ox > 0 ? Math.min(1, ox / 0.4) : 0);
    setTarget('sd_horn_spread_neg', ox < 0 ? Math.min(1, -ox / 0.4) : 0);
    setTarget('sd_horn_y_pos', oy > 0 ? Math.min(1, oy / 0.4) : 0);
    setTarget('sd_horn_y_neg', oy < 0 ? Math.min(1, -oy / 0.4) : 0);
  });
}
```

### src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts:137

```ts
export type AnatomicalGripJointKey = `Thumb${ThumbSeg}` | `${NonThumbFinger}${OtherSeg}`;
```

### src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts:145

```ts
export const ANATOMICAL_GRIP_JOINTS: Readonly<Record<AnatomicalGripJointKey, JointTuple>> = {
  ThumbMetacarpal: [-0.55, 0.75, -0.5],
  ThumbProximal: [0.82, 0.0, 0.0],
  ThumbDistal: [0.76, 0.0, 0.0],
  IndexProximal: [1.02, -0.06, 0.0],
  IndexIntermediate: [1.16, 0.0, 0.0],
  IndexDistal: [0.68, 0.0, 0.0],
  MiddleProximal: [1.12, -0.02, 0.0],
  MiddleIntermediate: [1.22, 0.0, 0.0],
  MiddleDistal: [0.72, 0.0, 0.0],
  RingProximal: [1.2, 0.03, 0.0],
  RingIntermediate: [1.26, 0.0, 0.0],
  RingDistal: [0.76, 0.0, 0.0],
  LittleProximal: [1.28, 0.06, 0.0],
  LittleIntermediate: [1.32, 0.0, 0.0],
  LittleDistal: [0.8, 0.0, 0.0],
};
```

### src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts:185

```ts
export interface HeldWeaponGripInput {
  readonly mainHand: { readonly held: boolean; readonly gripRadiusM?: number };
  readonly offHand: { readonly held: boolean; readonly gripRadiusM?: number };
}
```

### src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts:234

```ts
export class AvatarIdlePoseRuntime {
  private readonly bones = new Map<SagaTreeHumanoidBoneId, BoundBone>();
  private readonly fingerBones: FingerBoneEntry[] = [];
  private readonly blinkTargets: BlinkTarget[] = [];
  private heldWeapons: HeldWeaponGripInput = {
    mainHand: { held: false },
    offHand: { held: false },
  };
  private vrm?: VRM;
  private activePose: AvatarIdlePoseId = 'relaxed';
  private prefersReducedMotion = false;
  private elapsed = 0;
  private nextBlinkAt = 2.8;
  private blinkTimer = -1;
  private idleBlinkActive = false;
  private hasVrmSplitBlink = false;
  private hasVrmMergedBlink = false;
  private wasYielded = false;
  private forceEyesClosed = false;
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpQuatAbd = new THREE.Quaternion();
  private readonly tmpQuatTw = new THREE.Quaternion();
  private readonly identity = new THREE.Quaternion();
  private readonly targetPoseQuat = new THREE.Quaternion();

  bind(
    root: THREE.Object3D,
    vrm: VRM | undefined,
    rigAnalysis: AvatarRigAnalysisResult | undefined,
  ): void {
    this.unbind();
    this.vrm = vrm;
    for (const boneId of POSED_BONES) {
      const node = findBoneNode(root, vrm, rigAnalysis, boneId);
      if (!node) continue;
      this.bones.set(boneId, {
        node,
        restQuat: node.quaternion.clone(),
        currentOffset: new THREE.Quaternion(),
      });
    }
    root.updateWorldMatrix(true, true);
    this.fingerBones.length = 0;
    const pHand = new THREE.Vector3();
    const pIndex = new THREE.Vector3();
    const pMid = new THREE.Vector3();
    const pLittle = new THREE.Vector3();
    const handFwd = new THREE.Vector3();
    const radToUln = new THREE.Vector3();
    const radOrtho = new THREE.Vector3();
    const palmInward = new THREE.Vector3();
    const pCur = new THREE.Vector3();
    const pPrev = new THREE.Vector3();
    const pNext = new THREE.Vector3();
    const boneDir = new THREE.Vector3();
    const flexWorld = new THREE.Vector3();
    const abductWorld = new THREE.Vector3();
    const abductCross = new THREE.Vector3();
    const boneWorldQuat = new THREE.Quaternion();
    const poseWorldQuat = new THREE.Quaternion();

    for (const side of ['left', 'right'] as const) {
      // Finger bones in Master VRMs are raw bones (outside the 21 normalized humanBones), so always
      // compute the palm frame from the RAW hand bone — never mix normalized T-pose with raw A-pose.
      const handNode = findBoneNode(root, vrm, rigAnalysis, `${side}Hand` as SagaTreeHumanoidBoneId, true);
      const idxNode = findBoneNode(root, vrm, rigAnalysis, `${side}IndexProximal` as SagaTreeHumanoidBoneId, true);
      const midNode = findBoneNode(root, vrm, rigAnalysis, `${side}MiddleProximal` as SagaTreeHumanoidBoneId, true);
      const litNode = findBoneNode(root, vrm, rigAnalysis, `${side}LittleProximal` as SagaTreeHumanoidBoneId, true);

      const inwardSign = side === 'right' ? 1 : -1;
      const hasFrame =
        getBoneWorldPos(handNode, pHand) &&
        getBoneWorldPos(idxNode, pIndex) &&
        getBoneWorldPos(midNode, pMid) &&
        getBoneWorldPos(litNode, pLittle);

      if (hasFrame) {
        handFwd.subVectors(pMid, pHand);
        if (handFwd.lengthSq() > 1e-8) handFwd.normalize();
        else handFwd.set(0, -1, 0);
        radToUln.subVectors(pLittle, pIndex);
        if (radToUln.lengthSq() > 1e-8) radToUln.normalize();
        else radToUln.set(0, 0, -1);
        radOrtho.copy(radToUln).addScaledVector(handFwd, -radToUln.dot(handFwd));
        if (radOrtho.lengthSq() > 1e-8) radOrtho.normalize();
        else radOrtho.copy(radToUln);
        // Right-hand rule per side gives the anatomical palmar normal independent of world pose.
        if (side === 'right') palmInward.crossVectors(handFwd, radOrtho);
        else palmInward.crossVectors(radOrtho, handFwd);
        if (palmInward.lengthSq() > 1e-8) palmInward.normalize();
        else palmInward.set(inwardSign, 0, 0);
      } else {
        handFwd.set(0, -1, 0);
        radOrtho.set(0, 0, -1);
        palmInward.set(inwardSign, 0, 0);
      }

      for (const finger of FINGER_NAMES) {
        const segs = getSegmentsForFinger(finger);
        const segNodes: Array<THREE.Object3D | null> = segs.map((seg) =>
          findBoneNode(root, vrm, rigAnalysis, `${side}${finger}${seg}` as SagaTreeHumanoidBoneId, true),
        );
        for (let si = 0; si < segs.length; si += 1) {
          const seg = segs[si];
          const node = segNodes[si];
          if (!seg || !node) continue;

          node.getWorldPosition(pCur);
          node.getWorldQuaternion(boneWorldQuat);

          const nextNode = si + 1 < segNodes.length ? segNodes[si + 1] : null;
          const prevNode = si > 0 ? segNodes[si - 1] : null;
          if (nextNode) {
            nextNode.getWorldPosition(pNext);
            boneDir.subVectors(pNext, pCur);
          } else if (prevNode) {
            prevNode.getWorldPosition(pPrev);
            boneDir.subVectors(pCur, pPrev);
          } else {
            boneDir.copy(handFwd);
          }
          if (boneDir.lengthSq() > 1e-8) boneDir.normalize();
          else boneDir.copy(handFwd);

          // Orthonormal anatomical triad (flex into palm, abduct radial->ulnar, twist along bone).
          flexWorld.crossVectors(boneDir, palmInward);
          if (flexWorld.lengthSq() > 1e-8) {
            flexWorld.normalize();
          } else {
            flexWorld.copy(radOrtho).multiplyScalar(-inwardSign);
            if (flexWorld.lengthSq() > 1e-8) flexWorld.normalize();
            else flexWorld.set(0, 1, 0);
          }
          abductWorld.copy(palmInward).addScaledVector(boneDir, -palmInward.dot(boneDir));
          if (abductWorld.lengthSq() > 1e-8) {
            abductWorld.normalize();
          } else {
            abductWorld.crossVectors(boneDir, flexWorld);
            if (abductWorld.lengthSq() > 1e-8) abductWorld.normalize();
            else abductWorld.copy(palmInward);
          }
          abductCross.crossVectors(abductWorld, boneDir);
          if (abductCross.dot(radOrtho) < 0) abductWorld.negate();

          // Pose normalized finger bone when mapped so vrm.update(delta) preserves the grip
          // on fully mapped VRMs (e.g. VRoid); fall back to raw bone on unmapped Master VRMs.
          const boneId = `${side}${finger}${seg}` as SagaTreeHumanoidBoneId;
          const poseNode = findBoneNode(root, vrm, rigAnalysis, boneId, false) ?? node;
          let invQuat: THREE.Quaternion;
          if (poseNode !== node) {
            poseNode.updateWorldMatrix(true, false);
            poseNode.getWorldQuaternion(poseWorldQuat);
            invQuat = poseWorldQuat.invert();
          } else {
            invQuat = boneWorldQuat.clone().invert();
          }

          const jointKey = `${finger}${seg}` as AnatomicalGripJointKey;
          this.fingerBones.push({
            node: poseNode,
            restQuat: poseNode.quaternion.clone(),
            localFlexAxis: flexWorld.clone().applyQuaternion(invQuat).normalize(),
            localAbductAxis: abductWorld.clone().applyQuaternion(invQuat).normalize(),
            localTwistAxis: boneDir.clone().applyQuaternion(invQuat).normalize(),
            side,
            finger,
            seg,
            jointKey,
          });
        }
      }
    }
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const dict = obj.morphTargetDictionary;
      const infl = obj.morphTargetInfluences;
      if (!dict || !infl) return;
      for (const name of ['eyeBlinkLeft', 'eyeBlinkRight']) {
        if (Object.prototype.hasOwnProperty.call(dict, name)) {
          const idx = dict[name];
          if (typeof idx === 'number' && idx >= 0 && idx < infl.length) {
            this.blinkTargets.push({ influences: infl, idx });
          }
        }
      }
    });
    const em = vrm?.expressionManager as
      | { getExpression?: (name: string) => unknown }
      | undefined;
    this.hasVrmSplitBlink = Boolean(em?.getExpression?.('blinkLeft') && em?.getExpression?.('blinkRight'));
    this.hasVrmMergedBlink = Boolean(em?.getExpression?.('blink'));
    this.elapsed = 0;
    this.nextBlinkAt = 2.8;
    this.blinkTimer = -1;
    this.idleBlinkActive = false;
    this.wasYielded = false;
  }

  setPose(poseId: AvatarIdlePoseId): void {
    this.activePose = poseId;
  }

  getPose(): AvatarIdlePoseId {
    return this.activePose;
  }

  setPrefersReducedMotion(reduced: boolean): void {
    this.prefersReducedMotion = reduced;
  }

  setHeldWeapons(state: HeldWeaponGripInput): void {
    this.heldWeapons = state;
    this.applyFingerGrips();
  }

  getBoundFingerBoneCount(): number {
    return this.fingerBones.length;
  }

  private applyFingerGrips(): void {
    for (const fb of this.fingerBones) {
      const hand = fb.side === 'right' ? this.heldWeapons.mainHand : this.heldWeapons.offHand;
      if (!hand.held) {
        fb.node.quaternion.copy(fb.restQuat);
        continue;
      }
      // Calibrate flexion inversely to handle radius; ease thumb CMC abduction identically.
      const radiusM = Math.max(0.011, Math.min(0.026, hand.gripRadiusM ?? 0.016));
      const tightness = Math.max(0.8, Math.min(1.04, 1.0 - (radiusM - 0.016) * 12));
      const [flex, abduct, twist] = ANATOMICAL_GRIP_JOINTS[fb.jointKey];
      const abdScale = fb.finger === 'Thumb' ? tightness : 1.0;
      const twSigned = fb.side === 'left' ? -twist : twist;
      // Local order matches solver & verifier: q_abd * q_tw * q_flex.
      this.tmpQuat.setFromAxisAngle(fb.localFlexAxis, flex * tightness);
      this.tmpQuatTw.setFromAxisAngle(fb.localTwistAxis, twSigned);
      this.tmpQuatAbd.setFromAxisAngle(fb.localAbductAxis, abduct * abdScale);
      fb.node.quaternion
        .copy(fb.restQuat)
        .multiply(this.tmpQuatAbd)
        .multiply(this.tmpQuatTw)
        .multiply(this.tmpQuat);
    }
  }

  /** Snap the current idle pose immediately (used in tests and reduced-motion mode). */
  applyImmediate(): void {
    const def = POSE_DEFINITIONS[this.activePose];
    for (const [boneId, entry] of this.bones.entries()) {
      const euler = def[boneId];
      if (euler) {
        this.tmpEuler.set(euler[0], euler[1], euler[2], 'YXZ');
        entry.currentOffset.setFromEuler(this.tmpEuler);
      } else {
        entry.currentOffset.copy(this.identity);
      }
      entry.node.quaternion.copy(entry.restQuat).multiply(entry.currentOffset);
    }
    this.applyFingerGrips();
    this.setBlinkWeight(0);
  }

  setForceEyesClosed(closed: boolean): void {
    if (this.forceEyesClosed === closed) return;
    this.forceEyesClosed = closed;
    this.idleBlinkActive = closed;
    this.setBlinkWeight(closed ? 1 : 0);
  }

  update(delta: number, shouldYield: boolean): void {
    if (this.bones.size === 0) return;

    if (shouldYield) {
      if (!this.wasYielded) {
        this.restoreRest(false);
        this.wasYielded = true;
      }
      return;
    }
    this.wasYielded = false;

    const safeDelta = Math.min(0.1, Math.max(0, delta));
    if (!this.prefersReducedMotion) {
      this.elapsed += safeDelta;
    }
    const def = POSE_DEFINITIONS[this.activePose];
    const blend = this.prefersReducedMotion ? 1 : 1 - Math.exp(-7.5 * safeDelta);
    const breathPhase = this.prefersReducedMotion ? 0 : Math.sin(this.elapsed * 1.9);
    const swayPhase = this.prefersReducedMotion ? 0 : Math.sin(this.elapsed * 0.95);

    for (const [boneId, entry] of this.bones.entries()) {
      const base = def[boneId] ?? [0, 0, 0];
      let bx = base[0];
      let by = base[1];
      let bz = base[2];

      if (!this.prefersReducedMotion) {
        if (boneId === 'spine') {
          bx += breathPhase * 0.018;
        } else if (boneId === 'chest') {
          bx -= breathPhase * 0.022;
          by += swayPhase * 0.012;
        } else if (boneId === 'head') {
          bx += breathPhase * 0.009;
          by -= swayPhase * 0.014;
        } else if (boneId === 'leftUpperArm') {
          bz += breathPhase * 0.018;
        } else if (boneId === 'rightUpperArm') {
          bz -= breathPhase * 0.018;
        }
      }

      this.tmpEuler.set(bx, by, bz, 'YXZ');
      this.targetPoseQuat.setFromEuler(this.tmpEuler);
      if (blend >= 1) {
        entry.currentOffset.copy(this.targetPoseQuat);
      } else {
        entry.currentOffset.slerp(this.targetPoseQuat, blend);
      }
      this.tmpQuat.copy(entry.restQuat).multiply(entry.currentOffset);
      entry.node.quaternion.copy(this.tmpQuat);
    }
    this.applyFingerGrips();

    if (this.forceEyesClosed) {
      this.setBlinkWeight(1);
      this.idleBlinkActive = true;
      return;
    }

    if (this.prefersReducedMotion) {
      if (this.idleBlinkActive) {
        this.setBlinkWeight(0);
        this.idleBlinkActive = false;
      }
      return;
    }

    // Periodic gentle blink (~160ms close/open every 3.4..5.6s).
    if (this.blinkTimer < 0) {
      if (this.elapsed >= this.nextBlinkAt) {
        this.blinkTimer = 0;
      }
    } else {
      this.blinkTimer += safeDelta;
      const dur = 0.16;
      if (this.blinkTimer >= dur) {
        this.blinkTimer = -1;
        this.nextBlinkAt = this.elapsed + 3.4 + ((Math.sin(this.elapsed * 3.1) + 1) * 1.1);
        if (this.idleBlinkActive) {
          this.setBlinkWeight(0);
          this.idleBlinkActive = false;
        }
      } else {
        const w = Math.sin((this.blinkTimer / dur) * Math.PI);
        this.idleBlinkActive = true;
        this.setBlinkWeight(w);
      }
    }
  }

  private setBlinkWeight(weight: number): void {
    const w = Math.max(0, Math.min(1, weight));
    const em = this.vrm?.expressionManager;
    if (em && this.hasVrmSplitBlink) {
      em.setValue('blinkLeft', w);
      em.setValue('blinkRight', w);
      return;
    }
    if (em && this.hasVrmMergedBlink) {
      em.setValue('blink', w);
      return;
    }
    for (const target of this.blinkTargets) {
      target.influences[target.idx] = w;
    }
  }

  restoreRest(clearBlink = true): void {
    for (const entry of this.bones.values()) {
      entry.node.quaternion.copy(entry.restQuat);
      entry.currentOffset.copy(this.identity);
    }
    for (const fb of this.fingerBones) {
      fb.node.quaternion.copy(fb.restQuat);
    }
    if (clearBlink && this.idleBlinkActive) {
      this.setBlinkWeight(0);
      this.idleBlinkActive = false;
    }
  }

  unbind(): void {
    this.restoreRest();
    this.bones.clear();
    this.fingerBones.length = 0;
    this.heldWeapons = { mainHand: { held: false }, offHand: { held: false } };
    this.blinkTargets.length = 0;
    this.vrm = undefined;
    this.wasYielded = false;
    this.forceEyesClosed = false;
  }

  dispose(): void {
    this.unbind();
  }
}
```

### src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts:153

```ts
export type ModularTraitLoadStateEvent =
  | { groupId: AvatarTraitGroupId; status: 'idle'; traitId?: string }
  | { groupId: AvatarTraitGroupId; status: 'loading'; traitId: string }
  | { groupId: AvatarTraitGroupId; status: 'error'; traitId: string; message: string };
```

### src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts:176

```ts
export interface ModularTraitsRuntimeCallbacks {
  onHairRootMounted?: (root: THREE.Object3D) => void;
  onHairRootUnmounted?: (root: THREE.Object3D) => void;
  onSlotMounted?: (root: THREE.Object3D, layerKind: ModularAssetLayerKind, assetUrl?: string) => void;
  onSlotUnmounted?: (root: THREE.Object3D, layerKind: ModularAssetLayerKind) => void;
  onSlotLoadStateChange?: (event: ModularTraitLoadStateEvent) => void;
  onToggleableOutfitsChanged?: (hasOutfits: boolean) => void;
}
```

### src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts:185

```ts
export class AvatarModularTraitsRuntime {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, THREE.Object3D>();
  private readonly inFlight = new Map<string, Promise<THREE.Object3D>>();
  private readonly mounted = new Map<string, MountedSlot>();
  private readonly activeDesiredUrls = new Map<string, string>();
  private readonly failedUrls = new Map<string, string>();
  private readonly failedShowcaseUrls = new Set<string>();
  private readonly slotAbortControllers = new Map<string, AbortController>();
  private readonly slotLoadEntries = new Map<string, SlotLoadEntry>();
  private readonly lastEmittedGroupStatus = new Map<AvatarTraitGroupId, 'idle' | 'loading' | 'error'>();
  private readonly callbacks: ModularTraitsRuntimeCallbacks;
  private avatarRoot: THREE.Object3D | null = null;
  private hostSkeleton: THREE.Skeleton | null = null;
  private hostBonesByName = new Map<string, THREE.Bone>();
  private bodyMaskController = new SolavisBodyHideMaskController();
  private layeredMaskController = new SolavisLayeredGarmentHideMaskController();
  private underwearMeshes: THREE.Mesh[] = [];
  private bodyVariant: ModularBodyVariant = 'masculine';
  private outfitMode: AvatarViewportOutfitMode = 'armor';
  private showcaseEnabled = false;
  private captureDepth = 0;
  private readonly templateFetchControllers = new Set<AbortController>();
  private generation = 0;
  private lastMorph: MorphSnapshot = { body: {}, face: {}, age: 0 };
  private lastSpeciesId: string | null = null; private lastHornStyle?: AvatarHornStyleV1; private lastFaceTriangle?: AvatarFaceTriangleStateV1;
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
    this.bodyMaskController.bind(bodyMesh, this.underwearMeshes);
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
    this.bodyMaskController.reset();
    this.layeredMaskController.reset();
    this.underwearMeshes = [];
    this.hostSkeleton = null;
    this.hostBonesByName.clear();
    this.avatarRoot = null;
    this.lastMorph = { body: {}, face: {}, age: 0 };
    this.lastSpeciesId = null; this.lastFaceTriangle = undefined;
    this.lastHornStyle = undefined;
    this.captureDepth = 0;
    if (!this.disposed) {
      this.emitAllIdle();
    }
  }

  setShowcaseEnabled(enabled: boolean): void {
    this.showcaseEnabled = enabled;
  }

  /** Clear cached desired/failed URLs for a trait group so the next sync re-attempts loading. */
  clearSlotDesiredUrl(groupId: AvatarTraitGroupId): void {
    const keys = groupId === 'clothing' ? [groupId, 'inv-armor', 'mod-top', 'mod-outerwear', 'mod-gloves', 'mod-bottom', 'mod-boots'] : groupId === 'hair' ? [groupId, 'beard', 'eyebrows'] : [groupId];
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
    const keys = groupId === 'clothing' ? ['inv-armor', 'clothing', 'mod-top', 'mod-outerwear', 'mod-gloves', 'mod-bottom', 'mod-boots'] : groupId === 'hair' ? ['hair', 'beard', 'eyebrows'] : [groupId];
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
    for (const ac of this.templateFetchControllers) ac.abort();
    this.templateFetchControllers.clear();
    this.unbind();
    this.bodyMaskController.dispose();
    this.layeredMaskController.dispose();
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
    wardrobe?: AvatarModularWardrobeV1;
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

    const modularDesired = buildDesiredModularWardrobeItems(input.wardrobe, this.bodyVariant);
    const invArmorId = input.equippedArmorOutfitId ?? null;
    if (invArmorId) {
      addSlot('inv-armor', 'clothing', invArmorId);
    }
    if (modularDesired.length > 0) {
      desired.push(...modularDesired);
    } else {
      const traitOutfitId = input.traits.clothing;
      if (traitOutfitId && traitOutfitId !== invArmorId) {
        addSlot('clothing', 'clothing', traitOutfitId);
      }
    }

    const resolvedDesired = desired.map((item) => {
      const showcaseUrl = this.showcaseEnabled ? resolveModularShowcaseGlbUrl(item.url, 'high') : item.url;
      const useUrl = showcaseUrl !== item.url && !this.failedShowcaseUrls.has(showcaseUrl) ? showcaseUrl : item.url;
      return { ...item, lod1Url: item.url, url: useUrl };
    });

    // Per-slot reconciliation: changing slot B never aborts slot A.
    const desiredByKey = new Map(resolvedDesired.map((d) => [d.slotKey, d]));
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
      if (mountedSlot && (mountedSlot.desiredUrl === nextItem.url || mountedSlot.assetUrl === nextItem.url) && this.slotLoadEntries.has(key)) {
        this.setSlotEntry(key, null);
      }
    }

    const toLoad = resolvedDesired.filter((d) => {
      const prev = this.mounted.get(d.slotKey);
      if (prev && (prev.desiredUrl === d.url || prev.assetUrl === d.url)) return false;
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
          let loadedUrl = item.url;
          let template: THREE.Object3D;
          try {
            template = await this.loadTemplate(item.url);
          } catch (showcaseErr) {
            if (isAbortError(showcaseErr) || this.disposed || gen !== this.generation || ac.signal.aborted || item.lod1Url === item.url) {
              throw showcaseErr;
            }
            console.warn('[CC-12] Showcase LOD0 fallback to LOD1:', item.url, showcaseErr);
            this.failedShowcaseUrls.add(item.url);
            loadedUrl = item.lod1Url;
            template = await this.loadTemplate(item.lod1Url);
          }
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

          const isClothingOrArmor = item.slotKey === 'clothing' || item.slotKey === 'inv-armor' || isModularSlotKey(item.slotKey);
          // Avoid 1-frame flash before syncBodyMaskAndVisibility / during active capture
          if (this.captureDepth > 0 || (isClothingOrArmor && this.outfitMode === 'base_underwear')) {
            clone.visible = false;
          }

          if (item.slotKey === 'horns') { attachHornPivotToClone(clone, this.hostBonesByName.get('head')); prepareHornCloneMaterials(clone); }
          applyModularLayerRenderOrder(clone, item.spec.layerKind);
          this.unmountSlotKey(item.slotKey);
          this.avatarRoot.add(clone);
          const resolvedHideRegions = item.spec.hideRegionsByVariant?.[this.bodyVariant] ?? item.spec.hideRegions;
          const bodyHideMask = parseSolavisBodyHideMask(
            (template.userData?.sagatree as Record<string, unknown> | undefined)?.bodyHideMask,
          );
          const slot: MountedSlot = {
            slotKey: item.slotKey,
            desiredUrl: item.url,
            assetUrl: loadedUrl,
            pieceId: item.spec.id,
            layerKind: item.spec.layerKind,
            isClothingOrArmor,
            isArmor: item.spec.isArmor === true,
            hideRegions: resolvedHideRegions,
            bodyHideMask,
            root: clone,
          };
          this.mounted.set(item.slotKey, slot);
          this.applyMorphToRoot(clone, this.lastMorph, this.lastSpeciesId, this.lastFaceTriangle);
          // Snapshot pristine material state BEFORE hair shader / horn tint / MToon mutates it.
          this.callbacks.onSlotMounted?.(clone, item.spec.layerKind, loadedUrl);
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
    if (this.captureDepth === 0) this.syncBodyMaskAndVisibility();
  }

  syncBodyMaskAndVisibility(): void {
    if (!this.avatarRoot || this.captureDepth > 0) return;
    // Ensure non-clothing modular traits stay visible outside capture
    for (const slot of this.mounted.values()) {
      if (!slot.isClothingOrArmor) {
        slot.root.visible = true;
      }
    }
    const { regions, masks, cacheKey, underwearZones } = reconcileWardrobeVisibilityAndMasks({
      mounted: this.mounted,
      outfitMode: this.outfitMode,
    });
    this.bodyMaskController.apply({ regions, masks, cacheKey, underwearZones });
    if (this.outfitMode === 'armor') {
      const layerMap: Readonly<Partial<Record<ModularAssetLayerKind, SolavisGarmentLayerSlot>>> = {
        'modular-top': 'top',
        'modular-bottom': 'bottom',
        'modular-outerwear': 'outerwear',
        'modular-gloves': 'gloves',
        'modular-boots': 'boots',
      };
      const layers: SolavisGarmentLayerInput[] = [];
      for (const slot of this.mounted.values()) {
        const layerSlot = layerMap[slot.layerKind];
        if (!layerSlot || !slot.root.visible) continue;
        layers.push({ slot: layerSlot, assetUrl: slot.assetUrl, root: slot.root });
      }
      this.layeredMaskController.apply(layers);
    } else {
      this.layeredMaskController.restore();
    }
  }

  getLayeredGarmentMaskStats() {
    return this.layeredMaskController.getStats();
  }

  private restoreBodyAndUnderwear(): void {
    this.bodyMaskController.restore();
    this.layeredMaskController.restore();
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
      this.templateFetchControllers.add(fetchAc);
      let buf: ArrayBuffer;
      try {
        buf = await fetchGlbArrayBuffer(url, fetchAc.signal);
      } finally {
        this.templateFetchControllers.delete(fetchAc);
      }
      const gltf = await this.loader.parseAsync(buf, '');
      if (this.disposed) {
        disposeObject3DGpu(gltf.scene);
        throw new DOMException('Disposed', 'AbortError');
      }
      // Prefer node/scene sagatree metadata carrying `bodyHideMask`, else fall back to root `asset.extras`
      let maskMeta: unknown;
      gltf.scene.traverse((obj) => {
        if (!maskMeta && (obj.userData?.sagatree as Record<string, unknown> | undefined)?.bodyHideMask) {
          maskMeta = obj.userData.sagatree;
        }
      });
      const rootMeta =
        maskMeta ??
        (gltf.asset?.extras as Record<string, unknown> | undefined)?.sagatree ??
        (gltf.scene.userData?.sagatree as Record<string, unknown> | undefined);
      const isHairAsset =
        (rootMeta as Record<string, unknown> | undefined)?.role === 'hair' ||
        url.includes('/traits/hair/');
      gltf.scene.traverse((obj) => {
        obj.frustumCulled = false;
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = !isHairAsset;
          obj.receiveShadow = true;
        }
      });
      if (rootMeta) {
        gltf.scene.userData = { ...gltf.scene.userData, sagatree: rootMeta };
      }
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
    for (const [key, value] of resolveEffectiveBodyMorphWeights(morph.body, speciesId)) {
      bipolar.set(`sd_body_${key}`, key === 'height' && noH ? 0 : value);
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
    this.layeredMaskController.releaseRoot(slot.root);
    if (slot.layerKind === 'hair' || slot.layerKind === 'beard' || slot.layerKind === 'eyebrows') {
      this.callbacks.onHairRootUnmounted?.(slot.root);
    }
    this.callbacks.onSlotUnmounted?.(slot.root, slot.layerKind);
    disposeHornClonedMaterials(slot.root); disposeCloneSkeletons(slot.root);
    slot.root.removeFromParent();
  }
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:30

```ts
export const MODULAR_SLOT_KEY_PREFIX = 'mod-';
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:32

```ts
export function modularSlotKey(slot: ModularWardrobeSlot): string {
  return `${MODULAR_SLOT_KEY_PREFIX}${slot}`;
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:36

```ts
export function isModularSlotKey(slotKey: string): boolean {
  return slotKey.startsWith(MODULAR_SLOT_KEY_PREFIX);
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:40

```ts
export function isModularGarmentLayerKind(kind: ModularAssetLayerKind): boolean {
  return kind.startsWith('modular-');
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:44

```ts
export function slotFromModularSlotKey(slotKey: string): ModularWardrobeSlot | null {
  if (!isModularSlotKey(slotKey)) return null;
  const raw = slotKey.slice(MODULAR_SLOT_KEY_PREFIX.length);
  return (MODULAR_WARDROBE_SLOTS as readonly string[]).includes(raw)
    ? (raw as ModularWardrobeSlot)
    : null;
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:52

```ts
export function resolveModularRenderOrder(layerKind: ModularAssetLayerKind): number {
  switch (layerKind) {
    case 'modular-top':
      return MODULAR_LAYER_PRIORITY.top;
    case 'modular-bottom':
      return MODULAR_LAYER_PRIORITY.bottom;
    case 'modular-belt':
      return MODULAR_LAYER_PRIORITY.belt;
    case 'modular-outerwear':
      return MODULAR_LAYER_PRIORITY.outerwear;
    case 'modular-gloves':
      return MODULAR_LAYER_PRIORITY.gloves;
    case 'modular-boots':
      return MODULAR_LAYER_PRIORITY.boots;
    case 'hair':
    case 'beard':
    case 'eyebrows':
      return MODULAR_LAYER_PRIORITY.hair;
    default:
      return MODULAR_LAYER_PRIORITY.outerwear;
  }
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:75

```ts
export function applyModularLayerRenderOrder(root: THREE.Object3D, layerKind: ModularAssetLayerKind): void {
  const order = resolveModularRenderOrder(layerKind);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.renderOrder = order;
    }
  });
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:84

```ts
export function buildDesiredModularWardrobeItems(
  wardrobe: AvatarModularWardrobeV1 | undefined,
  variant: ModularBodyVariant,
): Array<{ slotKey: string; spec: ModularTraitAssetSpec; url: string }> {
  if (!wardrobe) return [];
  const out: Array<{ slotKey: string; spec: ModularTraitAssetSpec; url: string }> = [];
  for (const slot of MODULAR_WARDROBE_SLOTS) {
    const pieceId = wardrobe[slot];
    if (!pieceId) continue;
    const spec = resolveModularWardrobePieceSpec(slot, pieceId);
    if (!spec) continue;
    out.push({
      slotKey: modularSlotKey(slot),
      spec,
      url: resolveModularTraitGlbUrl(spec, variant),
    });
  }
  return out;
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:104

```ts
export interface MountedModularSlotLike {
  readonly slotKey: string;
  readonly assetUrl: string;
  readonly pieceId?: string;
  readonly layerKind: ModularAssetLayerKind;
  readonly isClothingOrArmor: boolean;
  readonly isArmor?: boolean;
  readonly hideRegions: readonly EquipmentHideRegion[];
  readonly bodyHideMask: SolavisBodyHideMaskPayload | null;
  readonly root: THREE.Object3D;
}
```

### src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts:134

```ts
export function reconcileWardrobeVisibilityAndMasks(args: {
  mounted: ReadonlyMap<string, MountedModularSlotLike>;
  outfitMode: AvatarViewportOutfitMode;
}): {
  regions: readonly string[];
  masks: readonly SolavisBodyHideMaskPayload[];
  cacheKey: string;
  underwearZones?: SolavisUnderwearHideZones;
} {
  const { mounted, outfitMode } = args;
  const invArmor = mounted.get('inv-armor') ?? null;
  const clothing = mounted.get('clothing') ?? null;

  const mountedModular: MountedModularSlotLike[] = [];
  for (const slot of MODULAR_WARDROBE_SLOTS) {
    const entry = mounted.get(modularSlotKey(slot));
    if (entry) mountedModular.push(entry);
  }
  const hasAnyMountedModular = mountedModular.length > 0;
  const invArmorTakesPrecedence = outfitMode === 'armor' && invArmor !== null;

  const activeModular: MountedModularSlotLike[] = [];
  const visibleWardrobe: AvatarModularWardrobeV1 = {};

  for (const entry of mountedModular) {
    const slot = slotFromModularSlotKey(entry.slotKey);
    if (!slot) continue;
    let show = true;
    if (outfitMode === 'base_underwear' || invArmorTakesPrecedence) {
      show = false;
    } else if (outfitMode === 'casual' && entry.isArmor === true) {
      show = false;
    }
    entry.root.visible = show;
    if (show) {
      activeModular.push(entry);
      visibleWardrobe[slot] = entry.pieceId ?? slot;
    }
  }

  // Apply conditional tuck-in morphs strictly based on visible outer slots
  const tuck = resolveModularWardrobeTuckMorphs(visibleWardrobe);
  for (const entry of activeModular) {
    const slot = slotFromModularSlotKey(entry.slotKey);
    if (slot === 'bottom') setMorphWeight(entry.root, 'sd_tuck_boots', tuck.sd_tuck_boots);
    if (slot === 'top' || slot === 'belt') setMorphWeight(entry.root, 'sd_tuck_outerwear', tuck.sd_tuck_outerwear);
    if (slot === 'outerwear') setMorphWeight(entry.root, 'sd_tuck_gloves', tuck.sd_tuck_gloves);
  }

  // Inventory armor overrides modular wardrobe in 'armor' mode; otherwise mounted modular slots suppress legacy clothing.
  let activeLegacy: MountedModularSlotLike | null = null;
  if (outfitMode === 'base_underwear') {
    if (invArmor) invArmor.root.visible = false;
    if (clothing) clothing.root.visible = false;
  } else if (invArmorTakesPrecedence) {
    invArmor.root.visible = true;
    if (clothing) clothing.root.visible = false;
    activeLegacy = invArmor;
  } else if (hasAnyMountedModular) {
    if (invArmor) invArmor.root.visible = false;
    if (clothing) clothing.root.visible = false;
  } else if (outfitMode === 'casual') {
    if (invArmor) invArmor.root.visible = false;
    if (clothing) {
      const showClothing = clothing.layerKind !== 'armor';
      clothing.root.visible = showClothing;
      activeLegacy = showClothing ? clothing : null;
    }
  } else if (invArmor) {
    invArmor.root.visible = true;
    if (clothing) clothing.root.visible = false;
    activeLegacy = invArmor;
  } else if (clothing) {
    clothing.root.visible = true;
    activeLegacy = clothing;
  }

  const regions = new Set<string>();
  const masks: SolavisBodyHideMaskPayload[] = [];
  const keyParts: string[] = [];
  let underwearZones: SolavisUnderwearHideZones | undefined;

  if (activeModular.length > 0) {
    let hideUpper = false;
    let hideLower = false;
    for (const entry of activeModular) {
      const slot = slotFromModularSlotKey(entry.slotKey);
      const validMask =
        entry.bodyHideMask && decodeSolavisBodyHideMaskBitset(entry.bodyHideMask) !== null
          ? entry.bodyHideMask
          : null;
      if (validMask) {
        masks.push(validMask);
      } else {
        for (const r of entry.hideRegions) regions.add(r);
      }
      if (slot === 'top') {
        if (validMask ? validMask.coverUnderwear : entry.hideRegions.includes('torso')) {
          hideUpper = true;
        }
      } else if (slot === 'bottom') {
        if (validMask ? validMask.coverUnderwear : entry.hideRegions.includes('legs')) {
          hideLower = true;
        }
      } else if (slot === 'outerwear') {
        const covers = validMask ? validMask.coverUnderwear : entry.hideRegions.includes('torso');
        if (covers) {
          hideUpper = true;
          if (entry.hideRegions.includes('legs')) hideLower = true;
        }
      }
      keyParts.push(entry.assetUrl);
    }
    underwearZones = { upper: hideUpper, lower: hideLower };
  } else if (activeLegacy) {
    const validMask =
      activeLegacy.bodyHideMask && decodeSolavisBodyHideMaskBitset(activeLegacy.bodyHideMask) !== null
        ? activeLegacy.bodyHideMask
        : null;
    if (validMask) {
      masks.push(validMask);
    } else {
      for (const r of activeLegacy.hideRegions) regions.add(r);
    }
    keyParts.push(activeLegacy.assetUrl);
  }

  return {
    regions: [...regions],
    masks,
    cacheKey: keyParts.sort().join(','),
    ...(underwearZones ? { underwearZones } : {}),
  };
}
```

### src/infrastructure/character/avatar/avatar-piercing-runtime.ts:24

```ts
export interface PiercingVertexAnchor {
  readonly mesh: THREE.SkinnedMesh;
  readonly v0: number;
  readonly v1: number;
  readonly v2: number;
  readonly sideSign: number; // +1 left (+X), -1 right (-X), 0 center
  readonly isEar: boolean;
  readonly secondary?: {
    readonly v0: number;
    readonly v1: number;
    readonly v2: number;
  };
}
```

### src/infrastructure/character/avatar/avatar-piercing-runtime.ts:114

```ts
export function evaluateDeformedSurfaceFrame(
  mesh: THREE.SkinnedMesh,
  v0: number,
  v1: number,
  v2: number,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  readDeformedLocalVertex(mesh, v0, _p0);
  readDeformedLocalVertex(mesh, v1, _p1);
  readDeformedLocalVertex(mesh, v2, _p2);
  outPos.copy(_p0).add(_p1).add(_p2).multiplyScalar(1 / 3);
  _e1.subVectors(_p1, _p0);
  _e2.subVectors(_p2, _p0);
  outNormal.crossVectors(_e1, _e2);
  if (outNormal.lengthSq() > 1e-12) outNormal.normalize();
  else outNormal.set(0, 0, 1);
  outPos.applyMatrix4(mesh.matrixWorld);
  outNormal.transformDirection(mesh.matrixWorld).normalize();
}
```

### src/infrastructure/character/avatar/avatar-piercing-runtime.ts:342

```ts
export class AvatarPiercingRuntime {
  private readonly container = new THREE.Group();
  private readonly anchors = new Map<string, PiercingVertexAnchor>();
  private readonly mounted = new Map<string, MountedPiercingMesh>();
  private avatarRoot: THREE.Object3D | null = null;
  private bodyMesh: THREE.SkinnedMesh | null = null;
  private origIndex: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null = null;
  private headBone: THREE.Bone | null = null;
  private restEyeSpan = 0.06;
  private faceAnchorsManifest: SagaTreeFaceAnchorsManifestV1 | null = null;
  private desiredItems: readonly AvatarPiercingItemV1[] = [];
  private captureDepth = 0;
  private disposed = false;

  constructor() {
    this.container.name = 'cc03-piercings';
  }

  bindAvatar(root: THREE.Object3D | null, manifest?: SagaTreeFaceAnchorsManifestV1 | null): void {
    this.unbind();
    this.avatarRoot = root;
    if (manifest !== undefined) this.faceAnchorsManifest = manifest;
    if (!root) return;
    this.bodyMesh = findPrimaryBodyMesh(root);
    if (!this.bodyMesh) return;
    this.origIndex = this.bodyMesh.geometry.index;
    this.headBone = findHeadBones(root).headBone;
    if (root.parent) root.parent.add(this.container);
    else root.add(this.container);
    this.rebuildAnchors();
    this.syncMountedMeshes();
    this.update();
  }

  setFaceAnchorsManifest(manifest: SagaTreeFaceAnchorsManifestV1 | null): void {
    this.faceAnchorsManifest = manifest;
    if (this.avatarRoot && this.bodyMesh) {
      this.rebuildAnchors();
      this.update();
    }
  }

  syncPiercings(items: readonly AvatarPiercingItemV1[]): void {
    this.desiredItems = items.slice(0, MAX_AVATAR_PIERCINGS);
    if (this.disposed) return;
    this.syncMountedMeshes();
    this.update();
  }

  beginFaceMappingBaseFaceCapture(): () => void {
    this.captureDepth += 1;
    if (this.captureDepth === 1) this.container.visible = false;
    return () => {
      this.captureDepth = Math.max(0, this.captureDepth - 1);
      if (this.captureDepth === 0) this.container.visible = true;
    };
  }

  private resolveRestPoint(anchorId: SagaTreeFaceAnchorId, fallback: THREE.Vector3): THREE.Vector3 {
    const mesh = this.bodyMesh;
    if (!mesh) return fallback;
    const binding = this.faceAnchorsManifest?.anchors[anchorId];
    return readRestBindingLocal(mesh, this.origIndex, binding) ?? fallback;
  }

  private rebuildAnchors(): void {
    this.anchors.clear();
    const mesh = this.bodyMesh;
    if (!mesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;

    const headRest = getBoneRestLocalInMesh(mesh, 'head', new THREE.Vector3(0, 1.55, 0));
    const eyeL = getBoneRestLocalInMesh(mesh, 'lefteye', headRest.clone().add(new THREE.Vector3(0.03, 0.03, 0.075)));
    const eyeR = getBoneRestLocalInMesh(mesh, 'righteye', headRest.clone().add(new THREE.Vector3(-0.03, 0.03, 0.075)));
    const eyeMid = eyeL.clone().add(eyeR).multiplyScalar(0.5);
    const eyeSpan = Math.max(0.04, eyeL.distanceTo(eyeR));
    this.restEyeSpan = eyeSpan;
    const s = eyeSpan / 0.06;

    const yMin = eyeMid.y - 0.068 * s;
    const yMax = eyeMid.y + 0.025 * s;
    const zMax = eyeMid.z - 0.032 * s;
    const minAbsX = Math.max(0.055 * s, eyeSpan * 1.05);

    const extractEarSide = (sideSign: 1 | -1) => {
      const sideName = sideSign > 0 ? 'left' : 'right';
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let maxAbsX = 0;
      let count = 0;
      for (let i = 0; i < pos.count; i += 1) {
        _tmpRest.fromBufferAttribute(pos, i);
        if (sideSign > 0 ? _tmpRest.x < minAbsX : _tmpRest.x > -minAbsX) continue;
        if (_tmpRest.y < yMin || _tmpRest.y > yMax || _tmpRest.z > zMax) continue;
        count += 1;
        if (_tmpRest.y < minY) minY = _tmpRest.y;
        if (_tmpRest.y > maxY) maxY = _tmpRest.y;
        if (_tmpRest.z < minZ) minZ = _tmpRest.z;
        if (_tmpRest.z > maxZ) maxZ = _tmpRest.z;
        if (Math.abs(_tmpRest.x) > maxAbsX) maxAbsX = Math.abs(_tmpRest.x);
      }
      if (count === 0) return;

      const h = Math.max(0.03 * s, maxY - minY);
      const d = Math.max(0.015 * s, maxZ - minZ);
      const earBand = { yMin, yMax, zMax, minAbsX };

      const sites: Array<{ slot: PiercingSlotId; tx: number; ty: number; tz: number; sec?: [number, number, number] }> = [
        { slot: 'ear_lobe', tx: sideSign * (maxAbsX * 0.90), ty: minY + h * 0.14, tz: minZ + d * 0.62 },
        { slot: 'ear_helix', tx: sideSign * (maxAbsX * 1.00), ty: minY + h * 0.78, tz: minZ + d * 0.42 },
        { slot: 'ear_tragus', tx: sideSign * (maxAbsX * 0.86), ty: minY + h * 0.44, tz: maxZ - d * 0.10 },
        { slot: 'ear_conch', tx: sideSign * (maxAbsX * 0.91), ty: minY + h * 0.48, tz: minZ + d * 0.42 },
        {
          slot: 'ear_industrial',
          tx: sideSign * (maxAbsX * 0.98),
          ty: minY + h * 0.84,
          tz: minZ + d * 0.25,
          sec: [sideSign * (maxAbsX * 0.92), minY + h * 0.72, maxZ - d * 0.20],
        },
      ];

      for (const st of sites) {
        const tri = findNearestRestTriplet(mesh, this.origIndex, new THREE.Vector3(st.tx, st.ty, st.tz), sideSign, earBand);
        if (!tri) continue;
        const secTri = st.sec
          ? findNearestRestTriplet(mesh, this.origIndex, new THREE.Vector3(st.sec[0], st.sec[1], st.sec[2]), sideSign, earBand)
          : undefined;
        this.anchors.set(`${st.slot}:${sideName}`, { mesh, ...tri, sideSign, isEar: true, ...(secTri ? { secondary: secTri } : {}) });
      }
    };

    extractEarSide(1);
    extractEarSide(-1);

    const noseTip = this.resolveRestPoint('noseTip', eyeMid.clone().add(new THREE.Vector3(0, -0.032 * s, 0.034 * s)));
    const mouthLower = this.resolveRestPoint('mouthLower', noseTip.clone().add(new THREE.Vector3(0, -0.042 * s, -0.015 * s)));
    const mouthCornerL = this.resolveRestPoint('mouthCornerLeft', mouthLower.clone().add(new THREE.Vector3(0.022 * s, 0.008 * s, -0.006 * s)));
    const mouthCornerR = this.resolveRestPoint('mouthCornerRight', mouthLower.clone().add(new THREE.Vector3(-0.022 * s, 0.008 * s, -0.006 * s)));
    const browOuterL = this.resolveRestPoint('browLeftOuter', eyeL.clone().add(new THREE.Vector3(0.016 * s, 0.020 * s, 0.004 * s)));
    const browOuterR = this.resolveRestPoint('browRightOuter', eyeR.clone().add(new THREE.Vector3(-0.016 * s, 0.020 * s, 0.004 * s)));
    const bridgePt = eyeMid.clone().lerp(noseTip, 0.25).add(new THREE.Vector3(0, 0.004 * s, 0.014 * s));

    const mouthHalfSpan = Math.max(0.015 * s, Math.abs(mouthCornerL.x - mouthCornerR.x) * 0.5);
    const browOffsetAbs = Math.max(0.025 * s, Math.abs(browOuterL.x - browOuterR.x) * 0.5);
    const browMidY = (browOuterL.y + browOuterR.y) * 0.5;
    const browMidZ = (browOuterL.z + browOuterR.z) * 0.5;
    const lipBaseY = mouthLower.y - 0.005 * s;
    const lipBaseZ = mouthLower.z + 0.002 * s;
    const snakeX = mouthHalfSpan * 0.58;

    const addFace = (key: string, pt: THREE.Vector3, sideSign: number) => {
      const tri = findNearestRestTriplet(mesh, this.origIndex, pt, sideSign);
      if (tri) this.anchors.set(key, { mesh, ...tri, sideSign, isEar: false });
    };

    addFace('nose_nostril:left', new THREE.Vector3(noseTip.x + 0.012 * s, noseTip.y - 0.003 * s, noseTip.z - 0.010 * s), 1);
    addFace('nose_nostril:right', new THREE.Vector3(noseTip.x - 0.012 * s, noseTip.y - 0.003 * s, noseTip.z - 0.010 * s), -1);
    addFace('nose_septum:center', new THREE.Vector3(noseTip.x, noseTip.y - 0.006 * s, noseTip.z - 0.008 * s), 0);
    addFace('eyebrow:left', new THREE.Vector3(eyeMid.x + browOffsetAbs, browMidY + 0.002 * s, browMidZ + 0.003 * s), 1);
    addFace('eyebrow:right', new THREE.Vector3(eyeMid.x - browOffsetAbs, browMidY + 0.002 * s, browMidZ + 0.003 * s), -1);
    addFace('lip_labret:center', new THREE.Vector3(mouthLower.x, lipBaseY, lipBaseZ), 0);
    addFace('lip_side:left', new THREE.Vector3(mouthLower.x + snakeX, lipBaseY, lipBaseZ - 0.003 * s), 1);
    addFace('lip_side:right', new THREE.Vector3(mouthLower.x - snakeX, lipBaseY, lipBaseZ - 0.003 * s), -1);
    addFace('lip_snakebites:left', new THREE.Vector3(mouthLower.x + snakeX, lipBaseY, lipBaseZ - 0.003 * s), 1);
    addFace('lip_snakebites:right', new THREE.Vector3(mouthLower.x - snakeX, lipBaseY, lipBaseZ - 0.003 * s), -1);
    addFace('nose_bridge:center', bridgePt, 0);
  }

  private syncMountedMeshes(): void {
    const desiredMap = new Map<string, { item: AvatarPiercingItemV1; side: 'left' | 'right' | 'center' }>();
    if (this.bodyMesh) {
      for (const item of this.desiredItems) {
        const sides: Array<'left' | 'right' | 'center'> =
          item.slot === 'nose_septum' || item.slot === 'lip_labret' || item.slot === 'nose_bridge'
            ? ['center']
            : item.slot === 'lip_snakebites' || item.side === 'both'
              ? ['left', 'right']
              : [item.side];
        for (const side of sides) {
          const key = `${item.id}:${side}`;
          if (!desiredMap.has(key)) desiredMap.set(key, { item, side });
        }
      }
    }

    // Remove obsolete entries or ones whose slot/style changed
    for (const [key, entry] of [...this.mounted.entries()]) {
      const next = desiredMap.get(key);
      if (!next || next.item.slot !== entry.slot || next.item.style !== entry.style) {
        disposeGroup(entry.group);
        entry.material.dispose();
        this.mounted.delete(key);
      }
    }

    // Reuse existing GPU buffers on slider/color/glow updates; create only missing entries
    for (const [key, { item, side }] of desiredMap.entries()) {
      const existing = this.mounted.get(key);
      if (existing) {
        existing.item = item;
        applyMaterialProps(existing.material, item);
        continue;
      }
      const mat = new THREE.MeshStandardMaterial({ name: `Piercing_${item.slot}_${side}` });
      applyMaterialProps(mat, item);
      const group = createPiercingGeometryGroup(item.slot, item.style, mat);
      this.container.add(group);
      this.mounted.set(key, { key, item, side, style: item.style, slot: item.slot, group, material: mat });
    }
  }

  update(): void {
    if (this.disposed || this.mounted.size === 0 || !this.bodyMesh || !this.avatarRoot) return;
    // Update full avatar hierarchy so skeleton bones & Body_Base have current-frame matrixWorld.
    this.avatarRoot.updateMatrixWorld(true);
    const mesh = this.bodyMesh;
    if (this.headBone) {
      this.headBone.getWorldPosition(_headPos);
      this.headBone.getWorldQuaternion(_headQuat);
    } else {
      _headPos.set(0, 1.55, 0);
      _headQuat.identity();
    }
    _up.set(0, 1, 0).applyQuaternion(_headQuat).normalize();
    _fwd.set(0, 0, 1).applyQuaternion(_headQuat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_headQuat).normalize();

    const parent = this.container.parent;
    if (parent) {
      _parentInvWorld.copy(parent.matrixWorld).invert();
      parent.getWorldQuaternion(_parentWorldQuat).invert();
    } else {
      _parentInvWorld.identity();
      _parentWorldQuat.identity();
    }
    const worldScale = this.restEyeSpan / 0.06;

    for (const m of this.mounted.values()) {
      const anchor = this.anchors.get(`${m.item.slot}:${m.side}`);
      if (!anchor) {
        m.group.visible = false;
        continue;
      }
      m.group.visible = true;
      evaluateDeformedSurfaceFrame(mesh, anchor.v0, anchor.v1, anchor.v2, _mid, _normal);

      _outDir.copy(_mid).sub(_headPos);
      if (anchor.isEar) {
        _normal.copy(_right).multiplyScalar(anchor.sideSign);
      } else if (_normal.dot(_outDir) < 0) {
        _normal.negate();
      }

      if (anchor.isEar) {
        _e1.copy(_fwd);
        _e2.copy(_up);
      } else {
        _projScratch.copy(_normal).multiplyScalar(_right.dot(_normal));
        _e1.copy(_right).sub(_projScratch);
        if (_e1.lengthSq() < 1e-6) {
          _projScratch.copy(_normal).multiplyScalar(_up.dot(_normal));
          _e1.copy(_up).sub(_projScratch);
        }
        if (_e1.lengthSq() < 1e-6) _e1.set(0, 0, 1);
        _e1.normalize();
        _e2.crossVectors(_normal, _e1);
        if (_e2.lengthSq() < 1e-6) _e2.copy(_up);
        else _e2.normalize();
      }

      if (anchor.secondary && m.item.slot === 'ear_industrial') {
        evaluateDeformedSurfaceFrame(
          mesh,
          anchor.secondary.v0,
          anchor.secondary.v1,
          anchor.secondary.v2,
          _pSec,
          _projScratch,
        );
        _spanDir.subVectors(_pSec, _mid);
        if (_spanDir.lengthSq() > 1e-6) {
          _e1.copy(_spanDir).normalize();
          _e2.crossVectors(_normal, _e1);
          if (_e2.lengthSq() < 1e-6) _e2.copy(_up);
          else _e2.normalize();
        }
        _mid.add(_pSec).multiplyScalar(0.5);
      }

      const xScale = (anchor.isEar ? 0.016 : 0.014) * worldScale;
      const yScale = (anchor.isEar ? 0.018 : 0.014) * worldScale;
      const zScale = 0.010 * worldScale;
      const baseOut = (
        m.item.slot === 'ear_helix'
          ? 0.0045
          : m.item.slot === 'lip_snakebites' || m.item.slot === 'lip_side' || m.item.slot === 'lip_labret'
            ? 0.0030
            : m.item.style === 'stud'
              ? 0.0008
              : 0.0016
      ) * worldScale;
      const ox = m.item.offsetX * xScale * (m.side === 'right' && !anchor.isEar ? -1 : 1);
      const oy = m.item.offsetY * yScale;
      const oz = m.item.depth * zScale + baseOut;
      _mid.addScaledVector(_e1, ox).addScaledVector(_e2, oy).addScaledVector(_normal, oz);

      if (parent) _mid.applyMatrix4(_parentInvWorld);
      m.group.position.copy(_mid);

      _basis.makeBasis(_e1, _e2, _normal);
      m.group.quaternion.setFromRotationMatrix(_basis);
      if (parent) m.group.quaternion.premultiply(_parentWorldQuat);
      _userEuler.set(0, 0, THREE.MathUtils.degToRad(m.item.rotation));
      _userQuat.setFromEuler(_userEuler);
      m.group.quaternion.multiply(_userQuat);
      m.group.scale.setScalar(m.item.scale);
    }
  }

  getActiveCount(): number {
    return this.mounted.size;
  }

  unbind(): void {
    for (const m of this.mounted.values()) {
      disposeGroup(m.group);
      m.material.dispose();
    }
    this.mounted.clear();
    this.anchors.clear();
    this.container.removeFromParent();
    this.container.visible = true;
    this.captureDepth = 0;
    this.avatarRoot = null;
    this.bodyMesh = null;
    this.origIndex = null;
    this.headBone = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unbind();
  }
}
```

### src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts:24

```ts
export type ResolveRigidEquipmentUrl = (assetKey: string) => string | null | Promise<string | null>;
```

### src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts:26

```ts
export interface HeldWeaponHandState {
  readonly held: boolean;
  readonly gripRadiusM?: number;
}
```

### src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts:31

```ts
export interface HeldWeaponState {
  readonly mainHand: HeldWeaponHandState;
  readonly offHand: HeldWeaponHandState;
}
```

### src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts:36

```ts
export interface RigidEquipmentCallbacks {
  readonly onAttached?: (root: THREE.Object3D, assetUrl: string) => void;
  readonly onDetached?: (root: THREE.Object3D) => void;
  readonly onHeldWeaponsChange?: (state: HeldWeaponState) => void;
}
```

### src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts:77

```ts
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
```

### src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts:17

```ts
export type SecondaryMotionKind = 'cloth' | 'hair';
```

### src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts:19

```ts
export interface SecondaryMotionUniforms {
  uSecTime: { value: number };
  uSecAmp: { value: number };
  uSecSwayX: { value: number };
  uSecSwayZ: { value: number };
  uSecLockY: { value: number };
  uSecSpanY: { value: number };
  uSecPhase: { value: number };
}
```

### src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts:36

```ts
export function classifySecondaryMotionSlot(assetUrlOrName: string): SecondaryMotionKind | null {
  if (!assetUrlOrName) return null;
  if (CLOTH_SLOT_RE.test(assetUrlOrName)) return 'cloth';
  if (HAIR_SLOT_RE.test(assetUrlOrName)) return 'hair';
  return null;
}
```

### src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts:125

```ts
export class AvatarSecondaryMotionRuntime {
  private readonly bindings = new Map<THREE.Object3D, MotionBinding>();
  private time = 0;
  private lastYaw: number | null = null;
  private swayX = 0;
  private swayZ = 0;
  private velX = 0;
  private velZ = 0;
  private disposed = false;

  registerSlot(root: THREE.Object3D, assetUrlOrName: string): SecondaryMotionKind | null {
    if (this.disposed) return null;
    const kind = classifySecondaryMotionSlot(assetUrlOrName);
    if (!kind) return null;
    this.unregisterSlot(root);

    const { minY, maxY } = computeLocalYBounds(root);
    const height = Math.max(0.1, maxY - minY);
    const lockY = maxY - height * (kind === 'cloth' ? 0.42 : 0.48);
    const spanY = Math.max(0.1, lockY - minY);
    const maxAmp = kind === 'cloth' ? 0.010 : 0.0055;
    const phase = (this.bindings.size * 1.73) % (Math.PI * 2);

    const seed: SecondaryMotionUniforms = {
      uSecTime: { value: this.time },
      uSecAmp: { value: 0 },
      uSecSwayX: { value: 0 },
      uSecSwayZ: { value: 0 },
      uSecLockY: { value: lockY },
      uSecSpanY: { value: spanY },
      uSecPhase: { value: phase },
    };

    const uniformsList: SecondaryMotionUniforms[] = [];
    const seen = new Set<SecondaryMotionUniforms>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        // All primitives of the slot (including Void_Seam_HDR trims) ride the same sway curve so zero gaps open.
        const bound = getOrAttachMotionUniforms(mat, seed);
        if (bound && !seen.has(bound)) {
          seen.add(bound);
          uniformsList.push(bound);
        }
      }
    });

    this.bindings.set(root, { kind, root, uniformsList, maxAmp });
    return kind;
  }

  unregisterSlot(root: THREE.Object3D): void {
    const existing = this.bindings.get(root);
    if (existing) {
      for (const u of existing.uniformsList) {
        u.uSecAmp.value = 0;
        u.uSecSwayX.value = 0;
        u.uSecSwayZ.value = 0;
      }
      this.bindings.delete(root);
    }
  }

  getBindingCount(): number {
    return this.bindings.size;
  }

  update(delta: number, prefersReducedMotion: boolean, yawRadians = 0): void {
    if (this.disposed) return;
    if (!Number.isFinite(delta) || !Number.isFinite(yawRadians)) return;
    if (prefersReducedMotion || this.bindings.size === 0) {
      this.swayX = 0;
      this.swayZ = 0;
      this.velX = 0;
      this.velZ = 0;
      this.lastYaw = yawRadians;
      for (const b of this.bindings.values()) {
        for (const u of b.uniformsList) {
          u.uSecAmp.value = 0;
          u.uSecSwayX.value = 0;
          u.uSecSwayZ.value = 0;
        }
      }
      return;
    }

    const dt = Math.min(0.05, Math.max(0, delta));
    if (dt <= 0) return;
    this.time += dt;

    if (this.lastYaw !== null) {
      let dYaw = (yawRadians - this.lastYaw) % (Math.PI * 2);
      if (dYaw > Math.PI) dYaw -= Math.PI * 2;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const impulse = Math.max(-0.04, Math.min(0.04, dYaw * 0.14));
      this.velX = Math.max(-0.5, Math.min(0.5, this.velX + impulse * 12));
      this.velZ = Math.max(-0.5, Math.min(0.5, this.velZ + Math.abs(impulse) * 4));
    }
    this.lastYaw = yawRadians;

    // Underdamped spring-return toward rest (zeta ~ 0.71 for gentle natural settle)
    const stiffness = 28;
    const damping = 7.5;
    this.velX = Math.max(-0.5, Math.min(0.5, this.velX + (-stiffness * this.swayX - damping * this.velX) * dt));
    this.velZ = Math.max(-0.5, Math.min(0.5, this.velZ + (-stiffness * this.swayZ - damping * this.velZ) * dt));
    this.swayX = Math.max(-0.022, Math.min(0.022, this.swayX + this.velX * dt));
    this.swayZ = Math.max(-0.016, Math.min(0.016, this.swayZ + this.velZ * dt));

    for (const b of this.bindings.values()) {
      const scale = b.kind === 'cloth' ? 1.0 : 0.55;
      for (const u of b.uniformsList) {
        u.uSecTime.value = this.time;
        u.uSecAmp.value = b.maxAmp;
        u.uSecSwayX.value = this.swayX * scale;
        u.uSecSwayZ.value = this.swayZ * scale;
      }
    }
  }

  unbind(): void {
    for (const b of this.bindings.values()) {
      for (const u of b.uniformsList) {
        u.uSecAmp.value = 0;
        u.uSecSwayX.value = 0;
        u.uSecSwayZ.value = 0;
      }
    }
    this.bindings.clear();
    this.swayX = 0;
    this.swayZ = 0;
    this.velX = 0;
    this.velZ = 0;
    this.lastYaw = null;
  }

  dispose(): void {
    this.disposed = true;
    this.unbind();
  }
}
```

### src/infrastructure/character/avatar/avatar-showcase-materials.ts:16

```ts
export function resolveShowcaseTierForStudio(
  engineTier: SolavisQualityTier,
  controlMode: 'editor' | 'live',
): SolavisQualityTier {
  return controlMode === 'live' ? 'lite' : engineTier;
}
```

### src/infrastructure/character/avatar/avatar-showcase-materials.ts:33

```ts
export function classifyShowcaseSurfaceKind(
  assetUrl: string | undefined,
  mat: THREE.Material,
): SolavisShowcaseSurfaceKind {
  if (isMeshyHairMaterial(mat)) return 'hair';
  const name = mat.name ?? '';
  if (/lining_/i.test(name)) return 'fabric';
  if (mat instanceof THREE.MeshStandardMaterial && mat.metalness >= 0.45 && !mat.metalnessMap) {
    return 'metal';
  }
  // Check explicit material name first so straps/grips inside armor/weapon GLBs stay non-metallic.
  if (FABRIC_RE.test(name)) return 'fabric';
  if (LEATHER_RE.test(name)) return 'leather';
  if (METAL_RE.test(name)) return 'metal';
  const url = assetUrl ?? '';
  if (FABRIC_RE.test(url)) return 'fabric';
  if (LEATHER_RE.test(url)) return 'leather';
  if (METAL_RE.test(url)) return 'metal';
  return 'default';
}
```

### src/infrastructure/character/avatar/avatar-showcase-materials.ts:54

```ts
export function applyShowcaseMaterialsToRoot(
  root: THREE.Object3D,
  assetUrl: string | undefined,
  qualityTier: SolavisQualityTier,
): number {
  return applySolavisShowcaseMaterials(root, {
    qualityTier,
    classifySurface: (mat) => classifyShowcaseSurfaceKind(assetUrl, mat),
    enableEmissiveAccent: Boolean(assetUrl && RUNE_CRYSTAL_RE.test(assetUrl)),
    emissiveAccentHex: '#18D8D0',
    emissiveAccentMatcher: isTurquoiseCrystal,
  });
}
```

### src/infrastructure/character/avatar/avatar-showcase-materials.ts:68

```ts
export function restoreShowcaseMaterialsFromRoot(root: THREE.Object3D): void {
  restoreSolavisShowcaseMaterials(root);
}
```

### src/infrastructure/character/avatar/avatar-showcase-materials.ts:72

```ts
export function disposeSharedShowcaseMaterialResources(): void {
  disposeSolavisShowcaseMaterialResources();
}
```

### src/infrastructure/character/avatar/avatar-skinned-wearable-runtime.ts:29

```ts
export type ResolveSkinnedWearableUrl = (assetKey: string) => string | null | Promise<string | null>;
```

### src/infrastructure/character/avatar/avatar-skinned-wearable-runtime.ts:73

```ts
export class AvatarSkinnedWearableRuntime {
  private readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly attached = new Map<string, Attached>();
  private readonly cache = new Map<string, THREE.Object3D>();
  private readonly loadTokens = new Map<string, number>();
  private readonly regionMask = new BodyRegionMaskRegistry();
  private generation = 0;
  private avatarRoot: THREE.Object3D | null = null;
  private analysis: AvatarRigAnalysisResult | null = null;
  private bodyFamily: CanonicalBodyFamilyId | null = null;
  private resolveUrl: ResolveSkinnedWearableUrl;
  private disposed = false;

  constructor(resolveUrl: ResolveSkinnedWearableUrl = () => null) {
    this.group.name = 'saga-skinned-wearables';
    this.resolveUrl = resolveUrl;
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  getGroup(): THREE.Group {
    return this.group;
  }

  /**
   * Temporarily hide attached skinned wearables and reveal masked base regions for MediaPipe capture.
   * Returns restore() — call in finally. Does not mutate visuals/traits/inventory.
   */
  beginFaceMappingBaseFaceCapture(): () => void {
    const hide: THREE.Object3D[] = [this.group];
    for (const entry of this.attached.values()) {
      hide.push(entry.root);
    }
    const reveal = this.collectMaskedBaseSurfacesForCapture();
    return beginFaceMappingBaseFaceCaptureVisibility({ hide, reveal });
  }

  /**
   * Test seam (#421): register a synthetic skinned root + region mask without GLTF load.
   * Production Auto Mapping never calls this.
   */
  attachSyntheticForFaceMappingCaptureTest(params: {
    readonly instanceId: string;
    readonly root: THREE.Object3D;
    readonly maskRegions: readonly string[];
  }): void {
    this.detach(params.instanceId);
    this.applyMask(params.maskRegions);
    this.attached.set(params.instanceId, {
      instanceId: params.instanceId,
      cacheKey: '__synthetic__',
      root: params.root,
      maskRegions: params.maskRegions,
      generation: this.generation,
    });
  }

  setUrlResolver(resolveUrl: ResolveSkinnedWearableUrl): void {
    this.resolveUrl = resolveUrl;
  }

  setBodyFamily(bodyFamily: CanonicalBodyFamilyId | null): void {
    this.bodyFamily = bodyFamily;
  }

  getRegionMaskSnapshot() {
    return this.regionMask.snapshot();
  }

  bindAvatar(root: THREE.Object3D | null, analysis: AvatarRigAnalysisResult | null): void {
    this.generation += 1;
    this.loadTokens.clear();
    this.clearAll();
    this.avatarRoot = root;
    this.analysis = analysis;
    if (root) root.add(this.group);
  }

  async applyVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> {
    if (this.disposed) return;
    this.generation += 1;
    const generation = this.generation;
    const flags = this.analysis?.capabilities.flags ?? [];
    const plan = planSkinnedWearableAttaches({
      visuals,
      capabilityFlags: flags,
      previousInstanceIds: [...this.attached.keys()],
      generation,
      bodyFamily: this.bodyFamily,
    });

    for (const id of plan.detachInstanceIds) this.detach(id);
    await Promise.all(plan.attach.map((op) => this.attachOp(op, generation)));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadTokens.clear();
    this.clearAll();
    for (const template of this.cache.values()) disposeObject3DGpuResources(template);
    this.cache.clear();
    this.group.removeFromParent();
  }

  private async attachOp(op: SkinnedWearableAttachOp, generation: number): Promise<void> {
    if (this.disposed || generation !== this.generation) return;
    // Legacy model3d keys still allowed; wardrobe keys may omit model3d: prefix.
    const hasModelKey = Boolean(parseItemModel3dAssetKey(op.assetKey));
    const hasFamilyPath = Boolean(op.familyAssetPath);
    if ((!hasModelKey && !hasFamilyPath) || !this.avatarRoot) return;

    const token = (this.loadTokens.get(op.instanceId) ?? 0) + 1;
    this.loadTokens.set(op.instanceId, token);

    const cacheKey = op.familyAssetPath
      ? `family:${op.familyAssetPath}`
      : op.assetKey;

    let template = this.cache.get(cacheKey);
    if (template) {
      // Refresh LRU order on cache hit
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, template);
    } else {
      const url = await this.resolveUrl(
        op.familyAssetPath ? `wearable-path:${op.familyAssetPath}` : op.assetKey,
      );
      if (
        this.disposed ||
        generation !== this.generation ||
        this.loadTokens.get(op.instanceId) !== token
      ) {
        return;
      }
      const safe = url ? normalizeSafeUrl(url) : undefined;
      if (!safe) return;
      try {
        const gltf = await this.loader.loadAsync(safe);
        if (
          this.disposed ||
          generation !== this.generation ||
          this.loadTokens.get(op.instanceId) !== token
        ) {
          disposeObject3DGpuResources(gltf.scene);
          return;
        }
        let hasSkin = false;
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.SkinnedMesh) hasSkin = true;
        });
        if (!hasSkin) {
          disposeObject3DGpuResources(gltf.scene);
          return;
        }
        template = gltf.scene;
        this.cache.set(cacheKey, template);
        if (this.cache.size > MAX_CACHED) {
          const liveKeys = new Set<string>();
          for (const entry of this.attached.values()) liveKeys.add(entry.cacheKey);
          for (const [key, val] of [...this.cache.entries()]) {
            if (this.cache.size <= MAX_CACHED) break;
            if (key === cacheKey || liveKeys.has(key)) continue;
            this.cache.delete(key);
            disposeObject3DGpuResources(val);
          }
        }
      } catch {
        return;
      }
    }

    if (
      this.disposed ||
      generation !== this.generation ||
      this.loadTokens.get(op.instanceId) !== token
    ) {
      return;
    }

    this.detach(op.instanceId);

    // SkeletonUtils.clone preserves skinning graph; then rebind to host skeleton.
    const clone = SkeletonUtils.clone(template) as THREE.Object3D;
    clone.name = `skinned-${op.instanceId}`;

    const rebound = this.rebindToAvatarSkeleton(clone);
    if (!rebound) {
      // Rig/family mismatch — fail closed, dispose any skeletons allocated before failure.
      disposeCloneSkeletonsOnly(clone);
      return;
    }

    this.avatarRoot.add(clone);
    this.applyMask(op.bodyMaskRegions.length > 0 ? op.bodyMaskRegions : op.hideRegions);
    this.attached.set(op.instanceId, {
      instanceId: op.instanceId,
      cacheKey,
      root: clone,
      maskRegions: op.bodyMaskRegions.length > 0 ? op.bodyMaskRegions : op.hideRegions,
      generation,
    });
  }

  /**
   * Rebind wearable SkinnedMeshes onto the avatar host skeleton by bone name.
   * Returns false when host skeleton or required bones are missing.
   */
  private rebindToAvatarSkeleton(wearableRoot: THREE.Object3D): boolean {
    if (!this.avatarRoot) return false;

    const hostSkeleton = this.findHostSkeleton(this.avatarRoot);
    if (!hostSkeleton) return false;

    const hostByName = new Map<string, THREE.Bone>();
    for (const bone of hostSkeleton.bones) {
      hostByName.set(bone.name, bone);
    }

    // Also index analysis-mapped canonical → source names.
    const mapped = this.analysis?.rig.bones ?? {};
    for (const sourceName of Object.values(mapped)) {
      if (!sourceName || hostByName.has(sourceName)) continue;
      this.avatarRoot.traverse((obj) => {
        if (obj instanceof THREE.Bone && obj.name === sourceName) {
          hostByName.set(sourceName, obj);
        }
      });
    }

    let reboundAny = false;
    let failed = false;
    wearableRoot.traverse((obj) => {
      if (!(obj instanceof THREE.SkinnedMesh)) return;
      const nextBones: THREE.Bone[] = [];
      for (const bone of obj.skeleton.bones) {
        const hostBone = hostByName.get(bone.name);
        if (!hostBone) {
          failed = true;
          return;
        }
        nextBones.push(hostBone);
      }
      const skeleton = new THREE.Skeleton(nextBones, obj.skeleton.boneInverses.slice());
      obj.bind(skeleton, obj.bindMatrix);
      obj.skeleton = skeleton;
      reboundAny = true;
    });

    return reboundAny && !failed;
  }

  private findHostSkeleton(root: THREE.Object3D): THREE.Skeleton | null {
    let found: THREE.Skeleton | null = null;
    root.traverse((obj) => {
      if (found) return;
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton?.bones?.length) {
        found = obj.skeleton;
      }
    });
    return found;
  }

  /** Base meshes currently hidden by active body-region masks (for capture reveal). */
  private collectMaskedBaseSurfacesForCapture(): THREE.Object3D[] {
    if (!this.avatarRoot) return [];
    const counts = this.regionMask.snapshot().counts;
    const wanted = new Set(
      Object.entries(counts)
        .filter(([, count]) => (count ?? 0) > 0)
        .map(([region]) => region.toLowerCase()),
    );
    if (wanted.size === 0) return [];
    const out: THREE.Object3D[] = [];
    this.avatarRoot.traverse((obj) => {
      if (obj === this.group || obj.parent === this.group) return;
      if (obj.name.startsWith('skinned-') || obj.name === 'saga-skinned-wearables') return;
      if (obj.name.startsWith('rigid-') || obj.name === 'saga-rigid-equipment') return;
      if (obj.name.startsWith('cc03-') || obj.parent?.name?.startsWith('cc03-')) return;
      const tagged =
        typeof obj.userData.sdBodyRegion === 'string'
          ? String(obj.userData.sdBodyRegion).toLowerCase()
          : null;
      const name = obj.name.toLowerCase();
      const match =
        (tagged && wanted.has(tagged)) ||
        [...wanted].some((h) => h !== 'none' && name.includes(h));
      if (!match) return;
      out.push(obj);
    });
    return out;
  }

  private applyMask(regions: readonly string[]): void {
    const delta = this.regionMask.apply(regions);
    this.setRegionVisibility(delta.newlyHidden, false);
  }

  private releaseMask(regions: readonly string[]): void {
    const delta = this.regionMask.release(regions);
    this.setRegionVisibility(delta.newlyRestored, true);
  }

  /**
   * Apply visibility by V2 region contract: prefer userData.sdBodyRegion,
   * fallback to name substring (legacy meshes without region tags).
   */
  private setRegionVisibility(
    regions: readonly string[],
    visible: boolean,
  ): void {
    if (!this.avatarRoot || regions.length === 0) return;
    const wanted = new Set(regions.map((r) => r.toLowerCase()));
    this.avatarRoot.traverse((obj) => {
      if (obj === this.group || obj.parent === this.group) return;
      if (obj.name.startsWith('skinned-') || obj.name === 'saga-skinned-wearables') return;

      const tagged =
        typeof obj.userData.sdBodyRegion === 'string'
          ? String(obj.userData.sdBodyRegion).toLowerCase()
          : null;
      const name = obj.name.toLowerCase();
      const match =
        (tagged && wanted.has(tagged)) ||
        [...wanted].some((h) => h !== 'none' && name.includes(h));
      if (!match) return;
      obj.visible = visible;
    });
  }

  private detach(instanceId: string): void {
    const entry = this.attached.get(instanceId);
    if (!entry) return;
    this.releaseMask(entry.maskRegions);
    entry.root.removeFromParent();
    // Dispose rebound Skeleton bone textures allocated per clone; shared geometries/materials stay owned by `this.cache`.
    disposeCloneSkeletonsOnly(entry.root);
    this.attached.delete(instanceId);
  }

  private clearAll(): void {
    for (const id of [...this.attached.keys()]) this.detach(id);
    const leftover = this.regionMask.clear();
    this.setRegionVisibility(leftover.newlyRestored, true);
  }
}
```

### src/infrastructure/character/avatar/avatar-structure-scanner.ts:43

```ts
export async function extractAvatarStructureEvidenceFromBytes(
  bytes: Uint8Array,
): Promise<AvatarStructureEvidence> {
  const byteSize = bytes.byteLength;
  if (byteSize <= 0) {
    return emptyEvidence({ parseError: 'Leeres Asset.', byteSize });
  }
  if (byteSize > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxBytes) {
    return emptyEvidence({
      byteSize,
      truncated: true,
      parseError: 'Asset zu groß für Analyse.',
    });
  }

  // Reject obvious external URI hints in ASCII window before parse.
  const probeLen = Math.min(bytes.byteLength, 256 * 1024);
  let ascii = '';
  for (let i = 0; i < probeLen; i += 1) {
    const c = bytes[i];
    ascii += c >= 32 && c < 127 ? String.fromCharCode(c) : ' ';
  }
  const lower = ascii.toLowerCase();
  if (
    lower.includes('http://') ||
    lower.includes('https://') ||
    lower.includes('file://') ||
    /"uri"\s*:\s*"https?:/i.test(ascii)
  ) {
    return emptyEvidence({
      byteSize,
      rejectedRemoteUri: true,
      parseError: 'Remote-URI in glTF erkannt — Analyse abgelehnt.',
    });
  }

  try {
    const io = new NodeIO();
    // Do not register remote fetch — NodeIO without fetch stays local buffers only.
    const document = await io.readBinary(bytes);
    const root = document.getRoot();

    const nodes: AvatarStructureNodeEvidence[] = [];
    const meshes: AvatarStructureMeshEvidence[] = [];
    const humanoidBones: Partial<Record<SagaTreeHumanoidBoneId, string>> = {};
    let truncated = false;
    let boneCount = 0;
    let morphTargetCount = 0;
    let skinnedMeshCount = 0;

    const glNodes = root.listNodes();
    const glMeshes = root.listMeshes();
    const glSkins = root.listSkins();

    if (glNodes.length > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxNodes) {
      truncated = true;
    }
    if (glMeshes.length > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxMeshes) {
      truncated = true;
    }
    if (glSkins.length > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxSkeletons) {
      truncated = true;
    }

    const nodeLimit = Math.min(glNodes.length, AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxNodes);
    for (let i = 0; i < nodeLimit; i += 1) {
      const node = glNodes[i];
      const mesh = node.getMesh();
      const skin = node.getSkin();
      const extrasRoot = node.getExtras();

      nodes.push({
        name: node.getName() || undefined,
        extras: extrasRoot ?? undefined,
        meshIndex: mesh ? glMeshes.indexOf(mesh) : undefined,
        skinIndex: skin ? glSkins.indexOf(skin) : undefined,
      });
    }

    const meshLimit = Math.min(glMeshes.length, AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxMeshes);
    for (let i = 0; i < meshLimit; i += 1) {
      const mesh = glMeshes[i];
      const primitives = mesh.listPrimitives();
      let meshMorphs = 0;
      let isSkinned = false;
      for (const prim of primitives) {
        const targets = prim.listTargets();
        meshMorphs += targets.length;
        // Skinned if WEIGHTS_0 / JOINTS_0 present
        if (prim.getAttribute('JOINTS_0') || prim.getAttribute('WEIGHTS_0')) {
          isSkinned = true;
        }
      }
      if (isSkinned) skinnedMeshCount += 1;
      morphTargetCount += meshMorphs;
      if (morphTargetCount > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxMorphTargets) {
        truncated = true;
      }
      if (skinnedMeshCount > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxSkinnedMeshes) {
        truncated = true;
      }
      meshes.push({
        name: mesh.getName() || undefined,
        primitiveCount: primitives.length,
        morphTargetCount: meshMorphs,
        isSkinned,
      });
    }

    const skinLimit = Math.min(glSkins.length, AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxSkeletons);
    for (let i = 0; i < skinLimit; i += 1) {
      const joints = glSkins[i].listJoints();
      for (const joint of joints) {
        boneCount += 1;
        if (boneCount > AVATAR_STRUCTURE_ANALYSIS_BOUNDS.maxBones) {
          truncated = true;
          break;
        }
        const name = joint.getName();
        const canonical = resolveCanonicalBoneId(name);
        if (canonical && !humanoidBones[canonical]) {
          humanoidBones[canonical] = name;
        }
      }
      if (truncated) break;
    }

    return {
      byteSize,
      nodeCount: glNodes.length,
      meshCount: glMeshes.length,
      skinnedMeshCount,
      skeletonCount: glSkins.length,
      boneCount,
      morphTargetCount,
      humanoidBones,
      nodes,
      meshes,
      truncated,
      rejectedRemoteUri: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unbekannter Parse-Fehler';
    return emptyEvidence({ byteSize, parseError: message });
  }
}
```

### src/infrastructure/character/avatar/avatar-structure-scanner.ts:190

```ts
export async function analyzeAvatarGlbBytesAuthoritative(
  bytes: Uint8Array,
): Promise<AvatarStructureAnalysisResultV2> {
  const evidence = await extractAvatarStructureEvidenceFromBytes(bytes);
  return authoritativeAnalyzeAvatarStructure(evidence);
}
```

### src/infrastructure/character/avatar/avatar-structure-scanner.ts:198

```ts
export async function previewAnalyzeAvatarGlbBytes(
  bytes: Uint8Array,
): Promise<AvatarStructureAnalysisResultV2> {
  const evidence = await extractAvatarStructureEvidenceFromBytes(bytes);
  return previewAnalyzeAvatarStructure(evidence);
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:26

```ts
export function getSagaTreeBaseBodyManifest(
  familyId: CanonicalBodyFamilyId = 'standard',
): SagaTreeBaseBodyManifestV1 {
  return toSagaTreeBaseBodyManifest(createCanonicalBodyFamilyManifest(familyId));
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:33

```ts
export function getLegacySagaTreeBaseBodyManifest(): SagaTreeBaseBodyManifestV1 {
  return createSagaTreeBaseBodyManifestV1();
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:37

```ts
export function isAllowlistedBaseBodyPath(path: string): boolean {
  const normalized = path.replace(/^\.\//, '').replace(/^\//, '');
  return ALLOWLISTED_BASE_BODY_PATHS.has(normalized);
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:42

```ts
export function resolveBaseBodyFamilyFromPath(path: string): CanonicalBodyFamilyId | null {
  const normalized = path.replace(/^\.\//, '').replace(/^\//, '').replace(/\.vrm$/i, '');
  return resolveCanonicalBodyFamilyId(normalized);
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:51

```ts
export function resolveBaseBodyModelUrl(
  assetBaseUrl: string | undefined = import.meta.env.VITE_AVATAR_ASSET_BASE_URL as
    | string
    | undefined,
  familyId: CanonicalBodyFamilyId = 'standard',
): string | undefined {
  const manifest = getSagaTreeBaseBodyManifest(familyId);
  if (!isAllowlistedBaseBodyPath(manifest.selfHostedPath)) return undefined;
  if (!assetBaseUrl) return undefined;

  const base = normalizeSafeUrl(assetBaseUrl);
  if (!base) return undefined;

  if (base.startsWith('/')) {
    return `${base.replace(/\/$/, '')}/${manifest.selfHostedPath}`;
  }

  try {
    return new URL(manifest.selfHostedPath, base.endsWith('/') ? base : `${base}/`).toString();
  } catch {
    return undefined;
  }
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:75

```ts
export function evaluateBaseBodyMorphReadiness(
  presentMorphTargetNames: readonly string[],
  familyId: CanonicalBodyFamilyId = 'standard',
): BaseBodyMorphCapabilityReport {
  return resolveBaseBodyMorphCapabilities({
    manifest: getSagaTreeBaseBodyManifest(familyId),
    presentMorphTargetNames,
  });
}
```

### src/infrastructure/character/avatar/base-body-catalog.ts:86

```ts
export function simulateCompleteMorphTargetEvidence(
  familyId: CanonicalBodyFamilyId = 'standard',
): readonly string[] {
  return listRequiredMorphTargetNames(getSagaTreeBaseBodyManifest(familyId).morphTargets);
}
```

### src/infrastructure/character/avatar/body-profile-metrics.ts:24

```ts
export function estimateHumanoidMetricsFromStructureAnalysis(
  analysis: AvatarStructureAnalysisResultV2,
): HumanoidMetricLengthsV1 | null {
  if (analysis.anatomy !== 'humanoid') return null;
  if (analysis.humanoidBoneCount < 8) return null;

  // Canonical adult height in meters; limb ratios vary by bone coverage proxy.
  const height = 1.7;
  const coverage = Math.min(1, analysis.humanoidBoneCount / 17);
  const skinnedBoost = analysis.evidence.skinnedMeshCount > 0 ? 1 : 0.9;

  return {
    height,
    shoulderWidth: 0.44 * coverage * skinnedBoost,
    hipWidth: 0.34 * coverage,
    torsoLength: 0.51 * coverage,
    legLength: 0.82 * coverage,
    armLength: 0.75 * coverage,
    headHeight: 0.22,
  };
}
```

### src/infrastructure/character/avatar/body-profile-metrics.ts:46

```ts
export function resolveFamilyCompatibilityFromAnalysis(
  analysis: AvatarStructureAnalysisResultV2,
  metricsOverride?: HumanoidMetricLengthsV1,
): { profile: BodyProfileV1; compatibility: FamilyCompatibilityResultV1 } {
  const metrics =
    metricsOverride ?? estimateHumanoidMetricsFromStructureAnalysis(analysis);

  if (!metrics) {
    const profile = bodyProfileFromMetricLengths({
      height: 0,
      shoulderWidth: 0,
      hipWidth: 0,
      torsoLength: 0,
      legLength: 0,
      armLength: 0,
      headHeight: 0,
    });
    return {
      profile,
      compatibility: resolveFamilyCompatibility({
        profile,
        anatomy: analysis.anatomy,
      }),
    };
  }

  const profile = bodyProfileFromMetricLengths(metrics);
  return {
    profile,
    compatibility: resolveFamilyCompatibility({
      profile,
      anatomy: analysis.anatomy,
    }),
  };
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:96

```ts
export async function createAvatarArtifact(
  artifact: AvatarArtifactV2,
): Promise<AvatarArtifactV2> {
  assertHost();
  if (artifact.isActive) {
    throw new Error('Neues Artefakt darf nicht direkt aktiv sein — activate verwenden.');
  }
  return parseHostArtifact(await createHostLibraryAvatarArtifact(artifact));
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:106

```ts
export async function getAvatarArtifactById(
  artifactId: string,
): Promise<AvatarArtifactV2 | null> {
  assertHost();
  const raw = await fetchHostLibraryAvatarArtifactById(artifactId);
  return raw ? parseHostArtifact(raw) : null;
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:114

```ts
export async function findAvatarArtifactByIdempotencyKey(
  ownerUserId: string,
  idempotencyKey: string,
): Promise<AvatarArtifactV2 | null> {
  assertHost();
  const listed = await fetchHostLibraryAvatarArtifacts();
  for (const raw of listed) {
    const artifact = parseHostArtifact(raw);
    if (artifact.ownerUserId === ownerUserId && artifact.idempotencyKey === idempotencyKey) {
      return artifact;
    }
  }
  return null;
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:129

```ts
export async function listAvatarArtifacts(options: {
  characterId?: string | null;
} = {}): Promise<readonly AvatarArtifactV2[]> {
  assertHost();
  const listed = await fetchHostLibraryAvatarArtifacts({
    characterId: options.characterId,
  });
  return listed.map(parseHostArtifact);
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:142

```ts
export async function activateAvatarArtifact(
  artifactId: string,
): Promise<AvatarArtifactActivateResult> {
  assertHost();
  const result = await activateHostLibraryAvatarArtifact(artifactId);
  if (result.ok === false) {
    return { ok: false, reasonDe: result.reasonDe };
  }
  return { ok: true, artifact: parseHostArtifact(result.artifact) };
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:154

```ts
export async function materializeArtifactFromImportAsset(input: {
  importAssetId: string;
  characterId?: string | null;
  storagePath: string;
  format: 'vrm' | 'glb';
}): Promise<AvatarArtifactV2> {
  assertHost();
  const ownerFromPath = input.storagePath.split('/')[0] ?? '';
  if (!ownerFromPath) {
    throw new Error('Storage-Pfad muss owner-scoped sein.');
  }
  const draft = materializeAvatarArtifact(
    mapImportAssetToArtifactInput({
      importAssetId: input.importAssetId,
      ownerUserId: ownerFromPath,
      characterId: input.characterId,
      storagePath: input.storagePath,
      format: input.format,
    }),
  );
  return createAvatarArtifact(draft);
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:178

```ts
export async function materializeArtifactFromGenerateJob(input: {
  generateJobId: string;
  characterId?: string | null;
  storagePath: string;
  providerId?: string;
}): Promise<AvatarArtifactV2> {
  assertHost();
  const ownerFromPath = input.storagePath.split('/')[0] ?? '';
  const draft = materializeAvatarArtifact(
    mapGenerateJobToArtifactInput({
      generateJobId: input.generateJobId,
      ownerUserId: ownerFromPath || 'host-pending',
      characterId: input.characterId,
      storagePath: input.storagePath,
      providerId: input.providerId,
    }),
  );
  return createAvatarArtifact(draft);
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:199

```ts
export async function materializeArtifactFromTemplate(input: {
  artifactId: string;
  templateId: string;
  characterId?: string | null;
  storagePath: string;
}): Promise<AvatarArtifactV2> {
  assertHost();
  const ownerFromPath = input.storagePath.split('/')[0] ?? '';
  const draft = materializeAvatarArtifact(
    mapTemplateToArtifactInput({
      artifactId: input.artifactId,
      ownerUserId: ownerFromPath || 'host-pending',
      characterId: input.characterId,
      templateId: input.templateId,
      storagePath: input.storagePath,
    }),
  );
  return createAvatarArtifact(draft);
}
```

### src/infrastructure/character/avatar/character-avatar-artifact-service.ts:223

```ts
export async function persistAuthoritativeArtifactAnalysis(input: {
  artifactId: string;
  result: AvatarStructureAnalysisResultV2;
}): Promise<void> {
  void input;
  assertHost();
  throw new Error(
    'Autoritative Avatar-Analyse ist im Host-Modus nur serverseitig verfügbar.',
  );
}
```

### src/infrastructure/character/avatar/character-avatar-export-service.ts:22

```ts
export interface AvatarSaveExportProgress {
  status: AvatarSaveExportUiStatus;
  message: string;
  artifact?: AvatarSaveExportArtifact;
}
```

### src/infrastructure/character/avatar/character-avatar-export-service.ts:63

```ts
export async function materializeAvatarSaveExport(
  input: {
    avatar: CharacterAvatarDto;
    characterId?: string | null;
    runtimeOverlays?: readonly RuntimeTraitOverlay[];
    sourceModelUrl?: string;
    onProgress?: (progress: AvatarSaveExportProgress) => void;
  },
): Promise<AvatarSaveExportArtifact> {
  assertHost();
  const report = (
    status: AvatarSaveExportUiStatus,
    message: string,
    artifact?: AvatarSaveExportArtifact,
  ) => {
    input.onProgress?.({ status, message, artifact });
  };

  report('preparing', 'Avatar-Export wird vorbereitet …');

  const sourceUrl = input.sourceModelUrl ?? input.avatar.model_url ?? resolveBaseBodyModelUrl();
  const sourceBytes = await tryFetchSourceMeshBytes(sourceUrl);
  const embedsSourceMesh = Boolean(sourceBytes && sourceBytes.byteLength > 12);

  const payload = buildAvatarSaveExportPayload({
    avatar: input.avatar,
    runtimeOverlays: input.runtimeOverlays,
    embedsSourceMesh,
    catalogBasePath: embedsSourceMesh ? undefined : 'sagatree-base-humanoid-v1.vrm',
  });

  const bytes = encodeAvatarExportGlb({
    payload,
    sourceMeshBytes: sourceBytes,
  });

  report('uploading', 'Avatar-Artefakt wird gespeichert …');
  const artifactId = crypto.randomUUID();

  if (bytes.byteLength > HOST_AVATAR_MODEL_MAX_BYTES) {
    report('error', 'Avatar-Export zu groß für den Host-Speicher.');
    throw new Error(
      `Avatar-Export zu groß für den Host-Speicher (max. ${HOST_AVATAR_MODEL_MAX_BYTES} Bytes).`,
    );
  }
  const blob = new File([new Uint8Array(bytes)], `avatar-export-${artifactId}.glb`, {
    type: 'model/gltf-binary',
  });
  let published;
  try {
    published = await publishHostAvatarModel(blob, { assetId: artifactId });
  } catch (error) {
    report('error', 'Avatar-Export fehlgeschlagen. Bitte erneut speichern.');
    throw new Error(
      error instanceof Error ? error.message : 'Avatar-Export-Upload fehlgeschlagen',
    );
  }
  report('activating', 'Export wird aktiviert …');
  const artifact: AvatarSaveExportArtifact = {
    artifactId,
    storagePath: published.storagePath,
    modelUrl: published.url,
    byteSize: bytes.byteLength,
    format: 'glb',
    payload,
  };
  report('success', 'Avatar-Export materialisiert.', artifact);
  return artifact;
}
```

### src/infrastructure/character/avatar/character-avatar-import-service.ts:40

```ts
export interface AvatarImportProgress {
  status: AvatarImportUiStatus;
  message: string;
  artifact?: AvatarImportArtifact;
  summary?: ImportAnalysisSummaryV1;
}
```

### src/infrastructure/character/avatar/character-avatar-import-service.ts:47

```ts
export interface AvatarImportDraftV2 {
  importAssetId: string;
  artifactId: string;
  format: AvatarImportArtifact['format'];
  byteSize: number;
  storagePath: string;
  modelUrl: string;
  /** Non-authoritative preview analysis for UX — never escalate capabilities. */
  summary: ImportAnalysisSummaryV1;
  keepSeed: ImportOriginalKeepSeedV1;
}
```

### src/infrastructure/character/avatar/character-avatar-import-service.ts:200

```ts
export async function uploadAndAnalyzeCharacterAvatarModel(
  file: File,
  options: {
    characterId?: string | null;
    onProgress?: (progress: AvatarImportProgress) => void;
  } = {},
): Promise<AvatarImportDraftV2> {
  assertHost();
  const report: ProgressReporter = (status, message, extra) => {
    options.onProgress?.({ status, message, artifact: extra?.artifact, summary: extra?.summary });
  };

  report('validating', 'Datei wird geprüft …');
  if (file.size > HOST_AVATAR_MODEL_MAX_BYTES) {
    const message = `Datei zu groß für den Host-Import (max. ${HOST_AVATAR_MODEL_MAX_BYTES} Bytes).`;
    report('failed', message);
    throw new Error(message);
  }
  const early = earlyCheckAvatarImportFile({ fileName: file.name, byteSize: file.size });
  if (!early.ok) {
    report('failed', early.message ?? 'Datei ungültig.');
    throw new Error(early.message ?? 'Datei ungültig.');
  }

  const bytes = await readFileBytes(file);
  let format: AvatarImportArtifact['format'];
  let mime: string;
  try {
    const validated = validateAvatarImportBytes({
      bytes,
      fileName: file.name,
      claimedMime: file.type,
    });
    format = validated.format;
    mime = validated.mime;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Validierung fehlgeschlagen.';
    report('failed', message);
    throw new Error(message);
  }

  return uploadAndAnalyzeHost(file, bytes, format, mime, {
    characterId: options.characterId,
    report,
  });
}
```

### src/infrastructure/character/avatar/character-avatar-import-service.ts:251

```ts
export async function keepOriginalImportedAvatar(input: {
  draft: AvatarImportDraftV2;
  characterId?: string | null;
}): Promise<ImportOriginalKeepSeedV1> {
  assertHost();
  void input.characterId;
  if (!input.draft.summary.canKeepOriginal || input.draft.summary.flowStatus === 'failed') {
    throw new Error('Original behalten ist für dieses Analyseergebnis nicht verfügbar.');
  }

  try {
    const activated = await activateAvatarArtifact(input.draft.artifactId);
    if (activated.ok === false) {
      throw new Error(activated.reasonDe);
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Import konnte nicht aktiviert werden.';
    throw new Error(message);
  }
  return input.draft.keepSeed;
}
```

### src/infrastructure/character/avatar/character-avatar-import-service.ts:278

```ts
export async function importCharacterAvatarModel(
  file: File,
  options: {
    characterId?: string | null;
    onProgress?: (progress: AvatarImportProgress) => void;
  } = {},
): Promise<AvatarImportArtifact> {
  const draft = await uploadAndAnalyzeCharacterAvatarModel(file, options);
  if (draft.summary.flowStatus === 'failed') {
    throw new Error(draft.summary.detailDe);
  }
  const seed = await keepOriginalImportedAvatar({
    draft,
    characterId: options.characterId,
  });
  options.onProgress?.({
    status: 'success',
    message: '3D-Charakter importiert. Rig-Analyse folgt automatisch.',
    artifact: {
      artifactId: draft.importAssetId,
      format: draft.format,
      byteSize: draft.byteSize,
      storagePath: draft.storagePath,
      modelUrl: seed.modelUrl,
      rigAnalysisStatus: 'pending',
    },
    summary: draft.summary,
  });
  return {
    artifactId: draft.importAssetId,
    format: draft.format,
    byteSize: draft.byteSize,
    storagePath: draft.storagePath,
    modelUrl: seed.modelUrl,
    rigAnalysisStatus: 'pending',
  };
}
```

### src/infrastructure/character/avatar/character-avatar-import-service.ts:316

```ts
export function avatarImportLimits() {
  return {
    maxBytes: isHostLibraryEnabled() ? HOST_AVATAR_MODEL_MAX_BYTES : AVATAR_IMPORT_MAX_BYTES,
    accept: '.vrm,.glb,model/gltf-binary,application/octet-stream',
  };
}
```

### src/infrastructure/character/avatar/character-avatar-meshy-service.ts:28

```ts
export interface MeshyAvatarConfig {
  meshyConfigured: boolean;
  /** False when the Edge Function invoke itself failed (network/500) — not the same as missing BYOK. */
  edgeReachable: boolean;
  promptMinChars: number;
  promptMaxChars: number;
  imageMaxBytes: number;
  supportsImageTo3d: boolean;
  costHintDe: string;
  wiredProviderIds: string[];
  defaultProviderId: string;
  defaultPresetId: string;
}
```

### src/infrastructure/character/avatar/character-avatar-meshy-service.ts:121

```ts
export async function fetchMeshyAvatarConfig(): Promise<MeshyAvatarConfig> {
  const response = await invoke({ action: 'config' });
  if (response.status !== 'ok') {
    return {
      meshyConfigured: false,
      edgeReachable: false,
      promptMinChars: MESHY_AVATAR_PROMPT_MIN_CHARS,
      promptMaxChars: MESHY_AVATAR_PROMPT_MAX_CHARS,
      imageMaxBytes: MESHY_AVATAR_IMAGE_MAX_BYTES,
      supportsImageTo3d: true,
      costHintDe: 'KI-Server derzeit nicht erreichbar. Bitte Seite neu laden oder später erneut versuchen.',
      wiredProviderIds: ['meshy'],
      defaultProviderId: 'meshy',
      defaultPresetId: 'recommended',
    };
  }
  return {
    meshyConfigured: Boolean(response.meshyConfigured),
    edgeReachable: true,
    promptMinChars:
      typeof response.promptMinChars === 'number'
        ? response.promptMinChars
        : MESHY_AVATAR_PROMPT_MIN_CHARS,
    promptMaxChars:
      typeof response.promptMaxChars === 'number'
        ? response.promptMaxChars
        : MESHY_AVATAR_PROMPT_MAX_CHARS,
    imageMaxBytes:
      typeof response.imageMaxBytes === 'number'
        ? response.imageMaxBytes
        : MESHY_AVATAR_IMAGE_MAX_BYTES,
    supportsImageTo3d: response.supportsImageTo3d !== false,
    costHintDe:
      typeof response.costHintDe === 'string'
        ? response.costHintDe
        : 'Externe KI. Es entstehen Provider-Kosten.',
    wiredProviderIds: Array.isArray(response.wiredProviderIds)
      ? response.wiredProviderIds.filter((id): id is string => typeof id === 'string')
      : ['meshy'],
    defaultProviderId:
      typeof response.defaultProviderId === 'string' ? response.defaultProviderId : 'meshy',
    defaultPresetId:
      typeof response.defaultPresetId === 'string' ? response.defaultPresetId : 'recommended',
  };
}
```

### src/infrastructure/character/avatar/character-avatar-meshy-service.ts:167

```ts
export async function startMeshyAvatarJob(input: {
  mode: MeshyAvatarGenerationMode;
  prompt?: string;
  texturePrompt?: string;
  imageDataUri?: string;
  clientNonce: string;
  characterId?: string | null;
  providerId?: Avatar3dGenerationProviderId;
  presetId?: GenerationPresetId | 'custom';
  presetVersion?: number;
  presetDirty?: boolean;
  settings?: Avatar3dGenerationSettings;
}): Promise<MeshyAvatarJobSnapshot> {
  const mode = input.mode === 'image' ? 'image' : 'text';
  const texturePrompt = input.texturePrompt ?? '';
  const promptResolved = resolveMeshyAvatarJobPrompt({
    mode,
    prompt: input.prompt ?? '',
    texturePrompt,
  });
  if (promptResolved.ok === false) {
    throw new Error(promptResolved.message);
  }

  let imageDataUri: string | undefined;
  if (mode === 'image') {
    const imageCheck = validateMeshyAvatarImageDataUri(input.imageDataUri ?? '');
    if (!imageCheck.ok) {
      throw new Error(imageCheck.message ?? 'Bild ungültig.');
    }
    imageDataUri = imageCheck.normalized;
  }

  const response = await invoke({
    action: 'start',
    generationMode: mode,
    prompt: mode === 'text' ? promptResolved.prompt : undefined,
    texturePrompt: mode === 'image' ? texturePrompt : undefined,
    imageDataUri,
    clientNonce: input.clientNonce,
    characterId: input.characterId ?? null,
    providerId: input.providerId ?? 'meshy',
    presetId: input.presetId ?? 'recommended',
    presetVersion: input.presetVersion ?? 1,
    presetDirty: input.presetDirty === true,
    settings: input.settings,
  });
  if (response.status === 'not-configured') {
    return {
      jobId: '',
      status: 'provider-unavailable',
      progress: 0,
      prompt: promptResolved.prompt,
      idempotencyKey: '',
      errorMessage: response.message,
      rigAnalysisStatus: 'pending',
    };
  }
  if (response.status !== 'ok' || !isRecord(response.job)) {
    throw new Error(response.status === 'error' ? response.message : 'Start fehlgeschlagen.');
  }
  return mapJob(response.job as Record<string, unknown>);
}
```

### src/infrastructure/character/avatar/character-avatar-meshy-service.ts:231

```ts
export async function pollMeshyAvatarJob(jobId: string): Promise<MeshyAvatarJobSnapshot> {
  const response = await invoke({ action: 'poll', jobId });
  if (response.status !== 'ok' || !isRecord(response.job)) {
    throw new Error(response.status === 'error' ? response.message : 'Poll fehlgeschlagen.');
  }
  const modelUrl = browserModelUrl(response.modelUrl);
  return mapJob(response.job as Record<string, unknown>, modelUrl);
}
```

### src/infrastructure/character/avatar/character-avatar-meshy-service.ts:240

```ts
export async function retryMeshyAvatarJob(jobId: string): Promise<MeshyAvatarJobSnapshot> {
  const response = await invoke({ action: 'retry', jobId });
  if (response.status === 'not-configured') {
    return {
      jobId,
      status: 'provider-unavailable',
      progress: 0,
      prompt: '',
      idempotencyKey: '',
      errorMessage: response.message,
      rigAnalysisStatus: 'pending',
    };
  }
  if (response.status !== 'ok' || !isRecord(response.job)) {
    throw new Error(response.status === 'error' ? response.message : 'Retry fehlgeschlagen.');
  }
  const modelUrl = browserModelUrl(response.modelUrl);
  return mapJob(response.job as Record<string, unknown>, modelUrl);
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:9

```ts
export type AvatarCameraFrameId = 'full' | 'portrait' | 'face' | 'feet';
```

### src/infrastructure/character/avatar/character-studio-camera.ts:11

```ts
export function applyStudioOrbitLimits(
  controls: OrbitControls,
  mode: 'default' | 'inspect',
): void {
  if (mode === 'inspect') {
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 0.35;
    controls.maxDistance = 18;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI - 0.08;
    return;
  }
  controls.enablePan = false;
  controls.screenSpacePanning = false;
  controls.minDistance = 1.4;
  controls.maxDistance = 16;
  controls.minPolarAngle = Math.PI * 0.18;
  controls.maxPolarAngle = Math.PI * 0.72;
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:32

```ts
export function applyFaceMappingOrbitLimits(
  controls: OrbitControls,
  draggingMarker: boolean,
): void {
  controls.enabled = true;
  controls.enableRotate = false;
  controls.enableZoom = !draggingMarker;
  controls.enablePan = !draggingMarker;
  controls.screenSpacePanning = true;
  controls.minDistance = 0.06;
  controls.maxDistance = 2.5;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI - 0.05;
  controls.update();
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:48

```ts
export function dollyCameraForFaceMapping(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  deltaY: number,
): void {
  if (!Number.isFinite(deltaY) || deltaY === 0) return;
  const offset = camera.position.clone().sub(controls.target);
  const distance = offset.length();
  if (!(distance > 1e-6)) return;

  const factor = Math.exp(deltaY * 0.0015);
  const next = Math.min(2.5, Math.max(0.06, distance * factor));
  offset.multiplyScalar(next / distance);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:65

```ts
export function panCameraForFaceMapping(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  canvas: HTMLCanvasElement,
  deltaXPx: number,
  deltaYPx: number,
): void {
  if (!Number.isFinite(deltaXPx) || !Number.isFinite(deltaYPx)) return;
  if (deltaXPx === 0 && deltaYPx === 0) return;

  const height = Math.max(1, canvas.clientHeight);
  const distance = camera.position.distanceTo(controls.target);
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const worldPerPixel = (2 * Math.tan(fov / 2) * distance) / height;

  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

  const move = right
    .multiplyScalar(-deltaXPx * worldPerPixel)
    .addScaledVector(up, -deltaYPx * worldPerPixel);

  camera.position.add(move);
  controls.target.add(move);
  controls.update();
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:94

```ts
export function fitFullBodyCamera(
  modelContainer: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
): void {
  modelContainer.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(modelContainer);
  if (bounds.isEmpty()) return;

  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const distance = Math.max(1.4, (size.y * 0.62) / Math.tan(verticalFov / 2));
  controls.maxDistance = Math.max(controls.maxDistance, distance * 1.35);
  controls.target.set(center.x, center.y * 0.96, center.z);
  camera.position.set(center.x, center.y * 0.98, center.z + distance * 1.1);
  camera.near = Math.max(0.01, distance / 100);
  camera.far = Math.max(30, distance * 8);
  camera.updateProjectionMatrix();
  controls.update();
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:116

```ts
export function fitRegionCamera(
  modelContainer: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  options: {
    bandMin: number;
    bandMax: number;
    heightScale: number;
    preferBone: THREE.Object3D | null;
    boneYBias: number;
    minDistance?: number;
  },
): void {
  modelContainer.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(modelContainer);
  if (bounds.isEmpty()) return;

  const size = bounds.getSize(new THREE.Vector3());
  const fullCenter = bounds.getCenter(new THREE.Vector3());
  const regionMinY = bounds.min.y + size.y * options.bandMin;
  const regionMaxY = bounds.min.y + size.y * options.bandMax;
  const regionHeight = Math.max(0.2, regionMaxY - regionMinY);
  const center = new THREE.Vector3(fullCenter.x, (regionMinY + regionMaxY) / 2, fullCenter.z);

  if (options.preferBone) {
    const boneWorld = new THREE.Vector3();
    options.preferBone.getWorldPosition(boneWorld);
    center.x = boneWorld.x;
    center.z = boneWorld.z;
    center.y = boneWorld.y + regionHeight * options.boneYBias;
  }

  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const distance = Math.max(
    options.minDistance ?? 0.45,
    (regionHeight * options.heightScale) / Math.tan(verticalFov / 2),
  );
  controls.target.copy(center);
  camera.position.set(center.x, center.y + regionHeight * 0.02, center.z + distance);
  camera.near = Math.max(0.01, distance / 100);
  camera.far = Math.max(30, distance * 8);
  camera.updateProjectionMatrix();
  controls.update();
}
```

### src/infrastructure/character/avatar/character-studio-camera.ts:161

```ts
export function resizeStudioRenderer(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  maxPixelRatio = 2,
): void {
  const canvas = renderer.domElement;
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  const pixelRatio = Math.min(window.devicePixelRatio || 1, Math.max(0.5, maxPixelRatio));
  const targetWidth = Math.round(width * pixelRatio);
  const targetHeight = Math.round(height * pixelRatio);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:29

```ts
export function beginExcludedMarkerCapture(root: THREE.Object3D): () => void {
  const hide: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.userData?.sagatreeExcludeFaceMapping === true) {
      hide.push(obj);
    }
  });
  if (hide.length === 0) return () => undefined;
  return beginFaceMappingBaseFaceCaptureVisibility({ hide, reveal: [] });
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:40

```ts
export function evaluateBindingWorld(
  root: THREE.Object3D,
  binding: SagaTreeFaceAnchorTriangleBinding,
  anchorId: SagaTreeFaceAnchorId = 'noseTip',
): { x: number; y: number; z: number } | null {
  const index = buildFaceAnchorNodeIndex(root);
  const result = evaluateFaceAnchorWorldPosition(index, anchorId, binding);
  if (result.status !== 'available') return null;
  return { x: result.x, y: result.y, z: result.z };
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:51

```ts
export function listRaycastCandidatesAtCanvas(args: {
  camera: THREE.PerspectiveCamera;
  root: THREE.Object3D;
  canvas: HTMLCanvasElement;
  canvasX: number;
  canvasY: number;
}): FaceMappingRaycastCandidateV1[] {
  const width = Math.max(1, Math.round(args.canvas.clientWidth));
  const height = Math.max(1, Math.round(args.canvas.clientHeight));
  return listFaceMappingRaycastCandidates({
    camera: args.camera,
    root: args.root,
    canvasWidth: width,
    canvasHeight: height,
    canvasX: args.canvasX,
    canvasY: args.canvasY,
  });
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:70

```ts
export function resolveFaceWidthWorldHelper(args: {
  camera: THREE.PerspectiveCamera;
  root: THREE.Object3D;
  canvas: HTMLCanvasElement;
  leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  leftOuterCanvas?: { readonly x: number; readonly y: number } | null;
  rightOuterCanvas?: { readonly x: number; readonly y: number } | null;
}): number | null {
  if (args.leftOuterBinding && args.rightOuterBinding) {
    const lp = evaluateBindingWorld(args.root, args.leftOuterBinding, 'eyeLeftOuter');
    const rp = evaluateBindingWorld(args.root, args.rightOuterBinding, 'eyeRightOuter');
    const fromBindings = computeFaceMappingFaceWidthWorld(lp, rp);
    if (fromBindings != null) return fromBindings;
  }
  if (args.leftOuterCanvas && args.rightOuterCanvas) {
    const lHits = listRaycastCandidatesAtCanvas({
      camera: args.camera,
      root: args.root,
      canvas: args.canvas,
      canvasX: args.leftOuterCanvas.x,
      canvasY: args.leftOuterCanvas.y,
    });
    const rHits = listRaycastCandidatesAtCanvas({
      camera: args.camera,
      root: args.root,
      canvas: args.canvas,
      canvasX: args.rightOuterCanvas.x,
      canvasY: args.rightOuterCanvas.y,
    });
    return computeFaceMappingFaceWidthWorld(
      lHits[0]?.worldPoint ?? null,
      rHits[0]?.worldPoint ?? null,
    );
  }
  return null;
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:108

```ts
export function raycastFaceMappingAtCanvasHelper(args: {
  camera: THREE.PerspectiveCamera;
  root: THREE.Object3D;
  canvas: HTMLCanvasElement;
  canvasX: number;
  canvasY: number;
  anchorId?: SagaTreeFaceAnchorId;
  faceWidthWorld?: number | null;
  leftOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
  rightOuterBinding?: SagaTreeFaceAnchorTriangleBinding | null;
}): FaceMappingRaycastHitV1 | null {
  const width = Math.max(1, Math.round(args.canvas.clientWidth));
  const height = Math.max(1, Math.round(args.canvas.clientHeight));
  const faceWidthWorld =
    args.faceWidthWorld !== undefined
      ? args.faceWidthWorld
      : resolveFaceWidthWorldHelper({
          camera: args.camera,
          root: args.root,
          canvas: args.canvas,
          leftOuterBinding: args.leftOuterBinding,
          rightOuterBinding: args.rightOuterBinding,
        });
  return raycastFaceMappingPointer({
    camera: args.camera,
    root: args.root,
    canvasWidth: width,
    canvasHeight: height,
    canvasX: args.canvasX,
    canvasY: args.canvasY,
    selectCandidate: args.anchorId
      ? (candidates) => {
          const selection = selectFaceMappingSurfaceAwareCandidate(
            candidates.map((c) => ({
              order: c.order,
              distance: c.distance,
              nodeIdentity: c.nodeIdentity,
            })),
            args.anchorId!,
            {
              faceWidthWorld,
              allowSameRayExpandedDepth: false,
            },
          );
          if (selection.selectedIndex == null) return null;
          return candidates[selection.selectedIndex] ?? null;
        }
      : undefined,
  });
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:159

```ts
export function projectWorldPointToCanvas(
  scratch: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  z: number,
): { x: number; y: number } | null {
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  scratch.set(x, y, z).project(camera);
  if (!Number.isFinite(scratch.x) || !Number.isFinite(scratch.y) || scratch.z > 1) {
    return null;
  }
  return {
    x: (scratch.x * 0.5 + 0.5) * width,
    y: (-scratch.y * 0.5 + 0.5) * height,
  };
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:179

```ts
export function captureCanvasFrameFromRenderer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
): { image: HTMLCanvasElement; canvasWidth: number; canvasHeight: number } | null {
  renderer.render(scene, camera);
  const src = renderer.domElement;
  const canvasWidth = Math.max(1, Math.round(src.clientWidth));
  const canvasHeight = Math.max(1, Math.round(src.clientHeight));
  if (!(src.width > 0) || !(src.height > 0)) return null;
  const image = document.createElement('canvas');
  image.width = src.width;
  image.height = src.height;
  const ctx = image.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0);
  return { image, canvasWidth, canvasHeight };
}
```

### src/infrastructure/character/avatar/character-studio-face-mapping.ts:198

```ts
export async function fetchFaceAnchorsManifestForModel(args: {
  modelUrl: string;
  characterOverride: SagaTreeFaceAnchorsManifestV1 | null;
  isCurrent: () => boolean;
  onBind: (manifest: SagaTreeFaceAnchorsManifestV1 | null) => void;
}): Promise<void> {
  if (args.characterOverride) {
    const parsed = parseFaceAnchorsManifestV1(args.characterOverride);
    if (parsed.ok && args.isCurrent()) {
      args.onBind(parsed.manifest);
      return;
    }
  }
  args.onBind(null);
  const candidates = listFaceAnchorsManifestUrlCandidates(args.modelUrl);
  for (const manifestUrl of candidates) {
    try {
      const response = await fetch(manifestUrl);
      if (!response.ok || !args.isCurrent()) continue;
      const payload: unknown = await response.json();
      if (!args.isCurrent()) return;
      const parsed = parseFaceAnchorsManifestV1(payload);
      if (parsed.ok) {
        args.onBind(parsed.manifest);
        return;
      }
    } catch {
      // Try next candidate — mapping stays unavailable if all fail (#400).
    }
  }
}
```

### src/infrastructure/character/avatar/character-studio-lighting.ts:126

```ts
export class StudioEnvironmentIblManager {
  private readonly cache: SolavisSceneIblCache<AvatarLightingModeId>;

  constructor(renderer: THREE.WebGLRenderer) {
    this.cache = new SolavisSceneIblCache<AvatarLightingModeId>(
      renderer,
      (mode) => buildStudioIblEnvScene(STUDIO_IBL_PALETTES[mode]),
      { sigma: 0.04, near: 0.1, far: 100, position: new THREE.Vector3(0, 1.3, 0) },
    );
  }

  apply(scene: THREE.Scene, mode: AvatarLightingModeId, intensityOverride?: number): void {
    const palette = STUDIO_IBL_PALETTES[mode];
    const intensity = typeof intensityOverride === 'number' ? intensityOverride : palette.envIntensity;
    this.cache.apply(scene, mode, intensity);
  }

  resetForContextRestore(scene?: THREE.Scene): void {
    this.cache.handleContextRestored(scene);
  }

  dispose(scene?: THREE.Scene): void {
    this.cache.dispose(scene);
  }
}
```

### src/infrastructure/character/avatar/character-studio-lighting.ts:187

```ts
export function createStudioFloorAndRing(scene: THREE.Scene): {
  floorMaterial: THREE.MeshStandardMaterial;
  floorRingMaterial: THREE.MeshBasicMaterial;
  contactShadowMaterial?: THREE.MeshBasicMaterial;
} {
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: '#101A2C',
    roughness: 0.82,
    metalness: 0.12,
    envMapIntensity: 0.35,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.8, 64), floorMaterial);
  floor.name = 'studio-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let contactShadowMaterial: THREE.MeshBasicMaterial | undefined;
  const shadowTex = createContactShadowTexture();
  if (shadowTex) {
    contactShadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.78), contactShadowMaterial);
    contactShadow.name = 'studio-contact-shadow';
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.003;
    contactShadow.renderOrder = 1;
    scene.add(contactShadow);
  }

  const floorRingMaterial = new THREE.MeshBasicMaterial({
    color: '#097D92',
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.57, 96), floorRingMaterial);
  ring.name = 'studio-floor-ring';
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  scene.add(ring);

  return { floorMaterial, floorRingMaterial, contactShadowMaterial };
}
```

### src/infrastructure/character/avatar/character-studio-lighting.ts:236

```ts
export function applyStudioLightingRig(args: {
  mode: AvatarLightingModeId;
  themeMode?: 'dark' | 'light';
  qualityTier?: SolavisQualityTier;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  styleLights: MtoonStyleLights;
  iblManager?: StudioEnvironmentIblManager;
  floorMaterial?: THREE.MeshStandardMaterial;
  floorRingMaterial?: THREE.MeshBasicMaterial;
  contactShadowMaterial?: THREE.MeshBasicMaterial;
  bgColorScratch: THREE.Color;
  fogScratch: THREE.Fog;
}): void {
  const isLite = args.qualityTier === 'lite';
  const isLightTheme = args.themeMode === 'light';
  const envMult = isLite ? 0.74 : 1.0;
  const applyBgAndFog = (hex: string, near: number, far: number) => {
    args.bgColorScratch.set(hex);
    args.scene.background = args.bgColorScratch;
    args.fogScratch.color.set(hex);
    args.fogScratch.near = near;
    args.fogScratch.far = far;
    args.scene.fog = args.fogScratch;
  };
  if (args.mode === 'tavern') {
    applyBgAndFog('#19110B', 7, 22);
    args.styleLights.hemisphere.color.set('#E2B57B');
    args.styleLights.hemisphere.groundColor.set('#2B190E');
    args.styleLights.hemisphere.intensity = 0.52;
    args.styleLights.key.color.set('#FFBA70');
    args.styleLights.key.intensity = 1.92;
    args.styleLights.key.position.set(2.2, 3.2, 2.8);
    args.styleLights.fill.color.set('#966341');
    args.styleLights.fill.intensity = 0.62;
    args.styleLights.fill.position.set(-2.5, 2.1, 2.4);
    args.styleLights.rim.color.set('#F59E0B');
    args.styleLights.rim.intensity = 1.32;
    args.styleLights.rim.position.set(-2.0, 2.7, -3.2);
    args.floorMaterial?.color.set('#1F150E');
    args.floorRingMaterial?.color.set('#DBA038');
    if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.56;
    args.renderer.toneMappingExposure = 1.08;
    args.iblManager?.apply(args.scene, 'tavern', STUDIO_IBL_PALETTES.tavern.envIntensity * envMult);
    return;
  }
  if (args.mode === 'cyberpunk_neon') {
    applyBgAndFog('#070614', 6, 20);
    args.styleLights.hemisphere.color.set('#4338CA');
    args.styleLights.hemisphere.groundColor.set('#180828');
    args.styleLights.hemisphere.intensity = 0.58;
    args.styleLights.key.color.set('#22D3EE');
    args.styleLights.key.intensity = 1.88;
    args.styleLights.key.position.set(-2.4, 3.0, 2.8);
    args.styleLights.fill.color.set('#F43F5E');
    args.styleLights.fill.intensity = 0.98;
    args.styleLights.fill.position.set(2.5, 2.1, 2.4);
    args.styleLights.rim.color.set('#E879F9');
    args.styleLights.rim.intensity = 1.82;
    args.styleLights.rim.position.set(2.2, 2.6, -3.2);
    args.floorMaterial?.color.set('#0B0A1F');
    args.floorRingMaterial?.color.set('#22D3EE');
    if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.58;
    args.renderer.toneMappingExposure = 1.12;
    args.iblManager?.apply(args.scene, 'cyberpunk_neon', STUDIO_IBL_PALETTES.cyberpunk_neon.envIntensity * envMult);
    return;
  }
  if (isLightTheme) {
    applyBgAndFog('#ECE8DF', 9, 26);
    args.styleLights.hemisphere.color.set('#FAF6EE');
    args.styleLights.hemisphere.groundColor.set('#CFC6B6');
    args.styleLights.hemisphere.intensity = 0.62;
    args.styleLights.key.color.set('#FFF6EA');
    args.styleLights.key.intensity = 1.52;
    args.styleLights.key.position.set(2.2, 3.2, 3.4);
    args.styleLights.fill.color.set('#C8D9EE');
    args.styleLights.fill.intensity = 0.72;
    args.styleLights.fill.position.set(-2.5, 2.1, 2.7);
    args.styleLights.rim.color.set('#FFF4DF');
    args.styleLights.rim.intensity = 0.84;
    args.styleLights.rim.position.set(-2.0, 2.7, -3.2);
    args.floorMaterial?.color.set('#E2DDD1');
    args.floorRingMaterial?.color.set('#0A7385');
    if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.36;
    args.renderer.toneMappingExposure = 1.04;
    args.iblManager?.apply(args.scene, 'daylight', STUDIO_IBL_PALETTES.daylight.envIntensity * (isLite ? 0.68 : 0.78));
    return;
  }
  applyBgAndFog('#0A1120', 8, 24);
  args.styleLights.hemisphere.color.set('#E8F0FA');
  args.styleLights.hemisphere.groundColor.set('#1C2434');
  args.styleLights.hemisphere.intensity = 0.82;
  args.styleLights.key.color.set('#FFF5E8');
  args.styleLights.key.intensity = 1.82;
  args.styleLights.key.position.set(2.2, 3.2, 3.4);
  args.styleLights.fill.color.set('#C2D8F2');
  args.styleLights.fill.intensity = 0.88;
  args.styleLights.fill.position.set(-2.5, 2.1, 2.7);
  args.styleLights.rim.color.set('#CBE6FF');
  args.styleLights.rim.intensity = 1.15;
  args.styleLights.rim.position.set(-2.0, 2.7, -3.2);
  args.floorMaterial?.color.set('#101A2C');
  args.floorRingMaterial?.color.set('#097D92');
  if (args.contactShadowMaterial) args.contactShadowMaterial.opacity = 0.52;
  args.renderer.toneMappingExposure = 1.10;
  args.iblManager?.apply(args.scene, 'daylight', STUDIO_IBL_PALETTES.daylight.envIntensity * envMult);
}
```

### src/infrastructure/character/avatar/character-studio-manifest.ts:8

```ts
export interface CharacterStudioTraitAsset {
  id: string;
  name: string;
  modelUrl: string;
}
```

### src/infrastructure/character/avatar/character-studio-manifest.ts:14

```ts
export interface CharacterStudioTraitGroup {
  id: string;
  name: string;
  required: boolean;
  initial: boolean;
  assets: CharacterStudioTraitAsset[];
}
```

### src/infrastructure/character/avatar/character-studio-manifest.ts:22

```ts
export interface CharacterStudioManifest {
  format: CharacterAvatarFormat;
  groups: CharacterStudioTraitGroup[];
}
```

### src/infrastructure/character/avatar/character-studio-manifest.ts:59

```ts
export function normalizeCharacterStudioManifest(input: unknown, sourceUrl: string): CharacterStudioManifest {
  if (!isRecord(input)) throw new Error('CharacterStudio manifest must be a JSON object');

  const formatValue = readString(input, 'format')?.toLowerCase();
  const format: CharacterAvatarFormat = formatValue === 'glb' ? 'glb' : 'vrm';
  const assetsLocation = readString(input, 'assetsLocation');
  const traitsDirectory = readString(input, 'traitsDirectory') ?? '';
  const requiredTraits = new Set(readStringArray(input, 'requiredTraits'));
  const initialTraits = new Set(readStringArray(input, 'initialTraits'));
  const rawTraits = input.traits;
  if (!Array.isArray(rawTraits)) return { format, groups: [] };

  const groups: CharacterStudioTraitGroup[] = [];

  for (const rawTrait of rawTraits) {
    if (!isRecord(rawTrait)) continue;
    const id = readString(rawTrait, 'trait');
    if (!id) continue;
    const name = readString(rawTrait, 'name') ?? id;
    const rawCollection = rawTrait.collection;
    const assets: CharacterStudioTraitAsset[] = [];

    if (Array.isArray(rawCollection)) {
      for (const rawAsset of rawCollection) {
        if (!isRecord(rawAsset)) continue;
        const assetId = readString(rawAsset, 'id');
        const directory = readString(rawAsset, 'directory');
        if (!assetId || !directory) continue;
        const modelUrl = resolveModelUrl(sourceUrl, assetsLocation, traitsDirectory, directory);
        if (!modelUrl) continue;
        assets.push({
          id: assetId,
          name: readString(rawAsset, 'name') ?? assetId,
          modelUrl,
        });
      }
    }

    groups.push({
      id,
      name,
      required: requiredTraits.has(id),
      initial: initialTraits.has(id),
      assets,
    });
  }

  return { format, groups };
}
```

### src/infrastructure/character/avatar/character-studio-manifest.ts:109

```ts
export async function loadCharacterStudioManifest(url: string, signal?: AbortSignal): Promise<CharacterStudioManifest> {
  const safeUrl = normalizeSafeUrl(url);
  if (!safeUrl) throw new Error('CharacterStudio manifest URL is not allowed');

  const response = await fetch(safeUrl, {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error(`CharacterStudio manifest could not be loaded (${response.status})`);

  const payload: unknown = await response.json();
  return normalizeCharacterStudioManifest(payload, safeUrl);
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:24

```ts
export function isFirstPartyMasterModelUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.split(/[?#]/)[0] ?? '';
  return /(^|\/)assets\/avatars\/species\/sagatree-master-[a-z0-9-]+-v\d+\.vrm$/i.test(clean);
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:30

```ts
export function isInsideCc03Subtree(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name.startsWith('cc03-')) return true;
    cur = cur.parent;
  }
  return false;
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:39

```ts
export function includesHint(value: string, hints: readonly string[]): boolean {
  const normalized = value.toLowerCase();
  return hints.some((hint) => normalized.includes(hint));
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:44

```ts
export function clothingTint(clothing: string | undefined): string {
  switch (clothing) {
    case 'robe':
      return '#315985';
    case 'armor':
      return '#667586';
    case 'leather':
      return '#744B32';
    case 'noble':
      return '#71508C';
    default:
      return '#465A70';
  }
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:59

```ts
export function getSpeciesStatureScale(speciesId: string | null): number {
  switch (speciesId) {
    case 'dwarf':
      return 0.78;
    case 'halfling':
      return 0.68;
    case 'elf':
      return 1.02;
    case 'orc':
    case 'alien':
      return 1.05;
    default:
      return 1.0;
  }
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:75

```ts
export function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:79

```ts
export function prepareModel(root: THREE.Object3D): void {
  root.traverse((object) => {
    object.frustumCulled = false;
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:88

```ts
export function centerModel(root: THREE.Object3D): void {
  root.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= bounds.min.y;
  root.updateWorldMatrix(true, true);
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:99

```ts
export function getVrm(gltfUserData: unknown): VRM | undefined {
  if (typeof gltfUserData !== 'object' || gltfUserData === null || !('vrm' in gltfUserData)) {
    return undefined;
  }
  const candidate = gltfUserData.vrm;
  return candidate instanceof VRM ? candidate : undefined;
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:107

```ts
export class AvatarModelPrecheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarModelPrecheckError';
  }
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:119

```ts
export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:130

```ts
export async function assertAvatarModelResponseIsNotHtml(
  safeUrl: string,
  needsCredentials: boolean,
  signal: AbortSignal,
): Promise<void> {
  if (typeof fetch !== 'function') return;
  if (safeUrl.startsWith('blob:') || safeUrl.startsWith('data:')) return;

  const credentials: RequestCredentials = needsCredentials ? 'include' : 'same-origin';
  let response: Response;
  let usedRangeGet = false;
  try {
    response = await fetch(safeUrl, { method: 'HEAD', credentials, signal });
    if (
      response.status === 400 ||
      response.status === 403 ||
      response.status === 405 ||
      response.status === 501
    ) {
      usedRangeGet = true;
      response = await fetch(safeUrl, {
        method: 'GET',
        credentials,
        headers: { Range: 'bytes=0-63' },
        signal,
      });
    }
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      throw error;
    }
    return;
  }

  if (signal.aborted) {
    void response.body?.cancel().catch(() => undefined);
    throw new DOMException('Aborted', 'AbortError');
  }

  if (!response.ok && response.status !== 416) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 404 || response.status === 410) {
      throw new AvatarModelPrecheckError('Das 3D-Modell konnte nicht gefunden werden.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new AvatarModelPrecheckError('Kein Zugriff auf dieses 3D-Modell.');
    }
    throw new AvatarModelPrecheckError(
      `Das 3D-Modell konnte nicht geladen werden (HTTP ${response.status}).`,
    );
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    void response.body?.cancel().catch(() => undefined);
    throw new AvatarModelPrecheckError(
      'Das angeforderte 3D-Modell ist derzeit nicht verfügbar (ungültiges Dateiformat).',
    );
  }

  if (usedRangeGet && response.ok) {
    try {
      const sample = await response.text();
      if (looksLikeHtmlPrefix(sample)) {
        throw new AvatarModelPrecheckError(
          'Das angeforderte 3D-Modell ist derzeit nicht verfügbar (ungültiges Dateiformat).',
        );
      }
    } catch (error) {
      if (error instanceof AvatarModelPrecheckError || isAbortError(error) || signal.aborted) {
        throw error;
      }
    }
  } else {
    void response.body?.cancel().catch(() => undefined);
  }
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:208

```ts
export async function fetchAndPrepareAvatarModel(args: {
  loader: GLTFLoader;
  safeUrl: string;
  needsCredentials: boolean;
  signal: AbortSignal;
  isStale: () => boolean;
  precheck?: (safeUrl: string, needsCredentials: boolean, signal: AbortSignal) => Promise<void>;
  rotateVrm0?: (vrm: VRM) => void;
}): Promise<{ root: THREE.Object3D; vrm: VRM | undefined } | null> {
  await (args.precheck ?? assertAvatarModelResponseIsNotHtml)(args.safeUrl, args.needsCredentials, args.signal);
  if (args.isStale() || args.signal.aborted) return null;

  args.loader.setWithCredentials(args.needsCredentials);
  const gltf = await args.loader.loadAsync(args.safeUrl);
  if (args.isStale() || args.signal.aborted) {
    const staleVrm = getVrm(gltf.userData as unknown);
    VRMUtils.deepDispose(staleVrm?.scene ?? gltf.scene);
    return null;
  }

  const vrm = getVrm(gltf.userData as unknown);
  if (vrm) {
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    // CRITICAL (CC-01): VRMUtils.combineMorphs strips every morph target not registered
    // in VRMC_vrm.expressions (all sd_body_*, sd_face_*, sd_age, sd_species_*, eyeLook*).
    let hasSagaTreeMorphs = false;
    gltf.scene.traverse((obj) => {
      if (hasSagaTreeMorphs || !(obj instanceof THREE.Mesh) || !obj.morphTargetDictionary) return;
      for (const key of Object.keys(obj.morphTargetDictionary)) {
        if (key.startsWith('sd_')) {
          hasSagaTreeMorphs = true;
          break;
        }
      }
    });
    if (!hasSagaTreeMorphs) {
      VRMUtils.combineMorphs(vrm);
    }
    if (args.rotateVrm0) args.rotateVrm0(vrm);
    else VRMUtils.rotateVRM0(vrm);
  }

  const root = vrm?.scene ?? gltf.scene;
  prepareModel(root);
  centerModel(root);

  if (args.isStale() || args.signal.aborted) {
    VRMUtils.deepDispose(root);
    return null;
  }
  return { root, vrm };
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:262

```ts
export function hideOrcTusksIfNonOrc(root: THREE.Object3D, speciesId: string | null): void {
  const isOrc = speciesId === 'orc';
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && (obj.name === 'Orc_Tusks' || obj.name.startsWith('Orc_Tusks'))) {
      obj.visible = isOrc;
    }
  });
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:271

```ts
export function computeAvatarStatureScale(args: {
  heightMeters?: number;
  referenceHeightMeters?: number;
  speciesId: string | null;
  hasNativeHeightMorph: boolean;
  hasNativeBuildMorph: boolean;
  hasMorphState: boolean;
  legacyHeightSlider: number;
  legacySizeSlider: number;
  isFirstPartyMaster: boolean;
  manifestScale: number;
}): { scaleX: number; scaleY: number; scaleZ: number } {
  const widthScale =
    args.hasNativeBuildMorph && args.hasMorphState ? 1 : 0.88 + args.legacySizeSlider * 0.0024;
  if (
    args.hasMorphState &&
    typeof args.heightMeters === 'number' &&
    Number.isFinite(args.heightMeters) &&
    args.isFirstPartyMaster
  ) {
    const refHeight =
      typeof args.referenceHeightMeters === 'number' &&
      Number.isFinite(args.referenceHeightMeters) &&
      args.referenceHeightMeters > 0.2
        ? args.referenceHeightMeters
        : HEIGHT_METERS_DEFAULT;
    const uniformHeight = clampHeightMeters(args.heightMeters) / refHeight;
    return {
      scaleX: uniformHeight * widthScale,
      scaleY: uniformHeight,
      scaleZ: uniformHeight * widthScale,
    };
  }
  const heightScale =
    args.hasNativeHeightMorph && args.hasMorphState ? 1 : 0.88 + args.legacyHeightSlider * 0.0024;
  const baseScale = args.isFirstPartyMaster
    ? getSpeciesStatureScale(args.speciesId)
    : args.manifestScale;
  return {
    scaleX: baseScale * widthScale,
    scaleY: baseScale * heightScale,
    scaleZ: baseScale * widthScale,
  };
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:316

```ts
export function applyMorphStateToRoot(args: {
  root: THREE.Object3D;
  morph: {
    body: Readonly<Record<string, number>>;
    face: Readonly<Record<string, number>>;
    age?: number;
    ageYears?: number;
    heightMeters?: number;
  };
  speciesId: string | null;
  earsTraitId?: string | null;
  faceTriangle: AvatarFaceTriangleStateV1 | undefined;
  suppressBodyHeight?: boolean;
}): void {
  const bipolar = new Map<string, number>();
  const suppressHeightMorph =
    Boolean(args.suppressBodyHeight) &&
    typeof args.morph.heightMeters === 'number' &&
    Number.isFinite(args.morph.heightMeters);
  for (const [key, value] of resolveEffectiveBodyMorphWeights(args.morph.body, args.speciesId)) {
    // Avoid double scaling only when uniform stature heightMeters replaces sd_body_height on modelContainer.scale.
    bipolar.set(
      `sd_body_${key}`,
      key === 'height' && suppressHeightMorph ? 0 : value,
    );
  }
  for (const [key, value] of Object.entries(args.morph.face)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      bipolar.set(`sd_face_${key}`, Math.max(-1, Math.min(1, value)));
    }
  }
  // Apply ear-preset baseline only when user hasn't customized ear morph sliders yet.
  const speciesLower = args.speciesId?.trim().toLowerCase() ?? '';
  const earsId = args.earsTraitId?.trim().toLowerCase() ?? '';
  const hasUserEarMorph = (args.morph.face.earSize ?? 0) !== 0 || (args.morph.face.earPoint ?? 0) !== 0;
  if (!hasUserEarMorph) {
    if (earsId === 'elf-long' && speciesLower !== 'elf') {
      bipolar.set('sd_face_earSize', 0.72);
      bipolar.set('sd_face_earPoint', 0.85);
    } else if (earsId === 'orc-pointed' && speciesLower !== 'orc') {
      bipolar.set('sd_face_earSize', 0.58);
      bipolar.set('sd_face_earPoint', 0.55);
    }
  }
  const hasAgeYears = typeof args.morph.ageYears === 'number' && Number.isFinite(args.morph.ageYears);
  const ageWeight = hasAgeYears
    ? ageYearsToMorphWeight(args.morph.ageYears as number)
    : typeof args.morph.age === 'number' && Number.isFinite(args.morph.age)
      ? Math.max(0, Math.min(1, args.morph.age))
      : 0;
  const activeSpeciesTarget =
    args.speciesId && args.speciesId !== 'human' ? `sd_species_${args.speciesId}` : null;
  const presetWeights = resolveFacePresetTargetWeights(args.faceTriangle);

  args.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (isInsideCc03Subtree(object)) return;
    if (object.name === 'Orc_Tusks' || object.name.startsWith('Orc_Tusks')) {
      object.visible = activeSpeciesTarget === 'sd_species_orc';
    }
    const dictionary = object.morphTargetDictionary;
    const influences = object.morphTargetInfluences;
    if (!dictionary || !influences) return;

    for (const name of Object.keys(dictionary)) {
      if (
        (name.startsWith('sd_body_') || name.startsWith('sd_face_')) &&
        !name.startsWith('sd_face_preset_') &&
        !name.endsWith('_neg')
      ) {
        const val = bipolar.get(name) ?? 0;
        const negName = `${name}_neg`;
        const hasNeg = Object.prototype.hasOwnProperty.call(dictionary, negName);
        const posIdx = dictionary[name];
        if (hasNeg) {
          const negIdx = dictionary[negName];
          if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < influences.length) {
            influences[posIdx] = Math.max(0, val);
          }
          if (typeof negIdx === 'number' && negIdx >= 0 && negIdx < influences.length) {
            influences[negIdx] = Math.max(0, -val);
          }
        } else if (typeof posIdx === 'number' && posIdx >= 0 && posIdx < influences.length) {
          influences[posIdx] = Math.max(0, val);
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(dictionary, 'sd_age')) {
      const ageIdx = dictionary.sd_age;
      if (typeof ageIdx === 'number' && ageIdx >= 0 && ageIdx < influences.length) {
        influences[ageIdx] = ageWeight;
      }
    }

    for (const name of Object.keys(dictionary)) {
      if (!name.startsWith('sd_species_')) continue;
      const spIdx = dictionary[name];
      if (typeof spIdx === 'number' && spIdx >= 0 && spIdx < influences.length) {
        influences[spIdx] = activeSpeciesTarget === name ? 1 : 0;
      }
    }

    applyFacePresetWeightsToMesh(object, presetWeights);
  });
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:423

```ts
export function applyFacePresetWeightsToMesh(
  mesh: THREE.Mesh,
  presetWeights: Readonly<Record<string, number>>,
): void {
  const dictionary = mesh.morphTargetDictionary;
  const influences = mesh.morphTargetInfluences;
  if (!dictionary || !influences) return;
  for (const [targetName, weight] of Object.entries(presetWeights)) {
    if (!Object.prototype.hasOwnProperty.call(dictionary, targetName)) continue;
    const pIdx = dictionary[targetName];
    if (typeof pIdx === 'number' && pIdx >= 0 && pIdx < influences.length) {
      influences[pIdx] = Math.max(0, Math.min(1, weight));
    }
  }
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:439

```ts
export function applyViewportOutfitVisibilityToRoot(
  root: THREE.Object3D | undefined,
  outfitMode: AvatarViewportOutfitMode,
  initialFound: boolean,
): boolean {
  let foundToggleable = initialFound;
  if (!root) return foundToggleable;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (isInsideCc03Subtree(obj)) return;
    const lower = obj.name.toLowerCase();
    if (lower.includes('underwear')) return;
    if (
      lower.includes('armor') ||
      lower.includes('outfit') ||
      lower.includes('wearable') ||
      lower.includes('robe') ||
      lower.includes('jacket') ||
      lower.includes('cloak') ||
      lower.includes('helmet')
    ) {
      foundToggleable = true;
      if (outfitMode === 'base_underwear') {
        obj.visible = false;
      } else if (outfitMode === 'casual') {
        obj.visible = !lower.includes('armor') && !lower.includes('helmet');
      } else {
        obj.visible = true;
      }
    }
  });
  return foundToggleable;
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:473

```ts
export function resolveHumanoidBones(
  root: THREE.Object3D | undefined,
  vrm: VRM | undefined,
  rigAnalysis: AvatarRigAnalysisResult | undefined,
): {
  headBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
} {
  const humanoid = vrm?.humanoid as
    | {
        getNormalizedBoneNode?: (name: string) => THREE.Object3D | null;
        getRawBoneNode?: (name: string) => THREE.Object3D | null;
      }
    | undefined;
  if (humanoid) {
    const pick = (name: string): THREE.Object3D | null =>
      humanoid.getNormalizedBoneNode?.(name) ?? humanoid.getRawBoneNode?.(name) ?? null;
    return {
      headBone: pick('head'),
      leftFootBone: pick('leftFoot') ?? pick('leftToes'),
      rightFootBone: pick('rightFoot') ?? pick('rightToes'),
    };
  }
  const headBoneName = rigAnalysis?.rig.bones.head;
  const headBone = headBoneName && root ? (root.getObjectByName(headBoneName) ?? null) : null;
  return { headBone, leftFootBone: null, rightFootBone: null };
}
```

### src/infrastructure/character/avatar/character-studio-model-helpers.ts:502

```ts
export function applyStudioLookProfileHelper(args: {
  lookRuntime: LookRuntime;
  version: LookProfileVersion;
  executionMode: LookExecutionMode;
  root: THREE.Object3D;
  scene: THREE.Scene;
  styleLights: MtoonStyleLights;
  materialSnapshots: MaterialStyleSnapshot[];
  postFx?: LookPostFxController | null;
  avatar: CharacterAvatarDto;
  isFirstPartyMaster: boolean;
}): LookRuntimeApplyResult {
  const isImportModel = Boolean(args.avatar.model_url) && !args.isFirstPartyMaster;
  return args.lookRuntime.applyLookProfile(
    args.version,
    {
      root: args.root,
      scene: args.scene,
      styleLights: args.styleLights,
      materialSnapshots: args.materialSnapshots,
      postFx: args.postFx ?? null,
      isImportModel,
      colors: {
        skin: args.avatar.colors.skin,
        hair: args.avatar.colors.hair,
        clothing: clothingTint(args.avatar.traits.clothing),
        eyes: args.avatar.colors.eyes,
      },
    },
    args.executionMode,
  );
}
```

### src/infrastructure/character/avatar/character-studio-postfx.ts:25

```ts
export class CharacterStudioPostFx implements LookPostFxController {
  private readonly pipeline: SolavisPostFxPipeline;
  private readonly softwareRenderer: boolean;
  private explicitEnabled = true;
  private prefersReducedMotion = false;
  private contextLost = false;
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    softwareOverride?: boolean,
  ) {
    this.softwareRenderer =
      typeof softwareOverride === 'boolean'
        ? softwareOverride
        : detectSoftwareWebGlRenderer(renderer);
    this.pipeline = new SolavisPostFxPipeline(renderer, scene, {
      defaultBloom: BLOOM_TUNING.daylight,
      preserveRendererInfo: true,
      selectiveEmissiveOnly: true,
    });
  }

  getActiveSamples(): number {
    return this.pipeline.getActiveSamples();
  }

  isSoftwareBypassed(): boolean {
    return this.softwareRenderer;
  }

  isEnabled(): boolean {
    return this.pipeline.isActive();
  }

  setEnabled(enabled: boolean): LookPostFxApplyOutcome {
    return this.setExplicitEnabled(enabled);
  }

  setExplicitEnabled(enabled: boolean): LookPostFxApplyOutcome {
    this.explicitEnabled = enabled;
    if (!enabled) {
      this.pipeline.disable();
      return { status: 'applied', noticeDe: null };
    }
    if (this.disposed) {
      return { status: 'partial', noticeDe: 'PostFX-Pipeline bereits freigegeben.' };
    }
    if (this.contextLost) {
      return { status: 'partial', noticeDe: 'PostFX wartet auf WebGL-Kontextwiederherstellung.' };
    }
    if (this.softwareRenderer) {
      return {
        status: 'partial',
        noticeDe: 'Selective Bloom auf Software-WebGL (SwiftShader/Low-Perf) umgangen.',
      };
    }
    if (this.prefersReducedMotion) {
      return {
        status: 'partial',
        noticeDe: 'Selective Bloom wegen reduzierter Bewegung deaktiviert.',
      };
    }
    return { status: 'applied', noticeDe: null };
  }

  sync(params: {
    readonly camera: THREE.Camera;
    readonly mode: AvatarLightingModeId;
    readonly prefersReducedMotion: boolean;
    readonly qualityAllowsPostFx?: boolean;
    readonly width: number;
    readonly height: number;
  }): void {
    this.prefersReducedMotion = params.prefersReducedMotion;
    const enabled =
      !this.disposed &&
      !this.contextLost &&
      !this.softwareRenderer &&
      !params.prefersReducedMotion &&
      params.qualityAllowsPostFx !== false &&
      this.explicitEnabled;
    this.pipeline.sync({
      enabled,
      camera: params.camera,
      width: params.width,
      height: params.height,
      bloom: BLOOM_TUNING[params.mode],
    });
  }

  render(): boolean {
    return this.pipeline.render();
  }

  handleContextLost(): void {
    this.contextLost = true;
    this.pipeline.handleContextLost();
  }

  handleContextRestored(): void {
    this.contextLost = false;
    this.pipeline.handleContextRestored();
  }

  dispose(): void {
    this.disposed = true;
    this.pipeline.dispose();
  }
}
```

### src/infrastructure/character/avatar/character-studio-runtime.ts:58

```ts
export type AvatarRuntimeState =
  | { status: 'loading'; message: string }
  | { status: 'ready'; message: string }
  | { status: 'error'; message: string };
```

### src/infrastructure/character/avatar/character-studio-runtime.ts:73

```ts
export class CharacterStudioRuntime {
  private readonly solavisEngine: SolavisEngine;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  private readonly controls: OrbitControls;
  private readonly loader = new GLTFLoader();
  private readonly modelContainer = new THREE.Group();
  private readonly overlaysGroup = new THREE.Group();
  private readonly clock = new THREE.Clock();
  private readonly traitLifecycle: TraitLifecycleThreeAdapter;
  private currentRoot?: THREE.Object3D;
  private currentVrm?: VRM;
  private currentAvatar?: CharacterAvatarDto;
  private currentManifest?: AvatarAssetManifest;
  private currentSpeciesId: string | null = null;
  private pendingMorph: MorphInput | null = null;
  private loadedModelIsFirstPartyMaster = false;
  private lastFramedSpeciesId: string | null = null; private lastFramedScaleY = 1; private loadedModelBaseHeight = 1.75;
  private hasNativeHeightMorph = false; private hasNativeBuildMorph = false;
  private runtimeOverlays: RuntimeTraitOverlay[] = [];
  private lastRigAnalysis?: AvatarRigAnalysisResult; private loadVersion = 0; private disposed = false;
  private readonly styleProfile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1();
  private readonly styleLights: MtoonStyleLights;
  private readonly iblManager: StudioEnvironmentIblManager;
  private readonly postFx: CharacterStudioPostFx;
  private readonly secondaryMotion = new CharacterStudioSolavisActorsBridge(); private readonly clothPhysics = new AvatarClothPhysicsRuntime(); private readonly solavisLook = new CharacterStudioSolavisLookController();
  private readonly detachContextLoss: () => void;
  private styleCompatibility: MtoonStyleCompatibility = { path: 'pbr-fallback', noticeDe: null };
  private mtoonStyleEnabled = false;
  private materialStyleSnapshots: MaterialStyleSnapshot[] = [];
  private readonly cc03MaterialSnapshots = new Map<THREE.Object3D, MaterialStyleSnapshot[]>();
  private readonly lookRuntime: LookRuntime = createLookRuntime();
  private lastLookApply: LookRuntimeApplyResult | null = null;
  private readonly animationRuntime: AvatarAnimationRuntime;
  private readonly facialRuntime: AvatarFacialRuntime;
  private readonly creatorShaderRuntime = new AvatarCreatorShaderRuntime();
  private readonly idlePoseRuntime = new AvatarIdlePoseRuntime();
  private readonly modularTraitsRuntime: AvatarModularTraitsRuntime;
  private readonly rigidEquipmentRuntime: AvatarRigidEquipmentRuntime; private readonly piercingRuntime = new AvatarPiercingRuntime();
  private readonly skinnedWearableRuntime = new AvatarSkinnedWearableRuntime();
  private readonly controlMode: 'editor' | 'live';
  private themeMode: 'dark' | 'light';
  private readonly showcaseTier: SolavisQualityTier;
  private equippedArmorOutfitId: string | null = null;
  private readonly onToggleableOutfitsChange?: (hasOutfits: boolean) => void;
  private lightingMode: AvatarLightingModeId = 'daylight';
  private outfitMode: AvatarViewportOutfitMode = 'armor';
  private hasToggleableOutfits = false;
  private prefersReducedMotion = false;
  private floorMaterial?: THREE.MeshStandardMaterial;
  private floorRingMaterial?: THREE.MeshBasicMaterial;
  private contactShadowMaterial?: THREE.MeshBasicMaterial;
  private readonly bgColorScratch = new THREE.Color('#0B1424');
  private readonly fogScratch = new THREE.Fog('#0B1424', 8, 24);
  private isModelLoading = false;
  private lastFaceTrackingDriveAt = -Infinity;
  private cameraTween: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null = null;
  private readonly onCameraFrameChange?: (frame: AvatarCameraFrameId, inspectMode: boolean) => void;
  private readonly handleControlsStart = () => { this.cameraTween = null; };
  private headBone: THREE.Object3D | null = null;
  private leftFootBone: THREE.Object3D | null = null;
  private rightFootBone: THREE.Object3D | null = null;
  private inspectMode = false;
  private readonly headRestQuaternion = new THREE.Quaternion();
  private readonly headScratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly headScratchQuaternion = new THREE.Quaternion();
  private readonly eyeLookTarget = new THREE.Vector3();
  private liveActAvatarOutput: LiveActAvatarOutput | null = null;
  private readonly liveActRigDebug: LiveActRigDebugController;
  private readonly liveActCharacterFaceDebug: LiveActCharacterFaceDebugController;
  private faceAnchorManifestLoadToken = 0;
  private loadAbortController: AbortController | null = null;
  private faceAnchorsModelUrl: string | null = null;
  private faceAnchorsOverrideSource: SagaTreeFaceAnchorsManifestV1 | null = null;
  private faceMappingAuthoringActive = false;
  private faceMappingBaseFaceCaptureDepth = 0;
  private faceMappingBaseFaceCaptureRestore: (() => void) | null = null;
  private liveActDriveSuspendReason = false;
  private faceMappingSuspendReason = false;
  private readonly faceMappingProjectScratch = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly onStateChange: RuntimeStateListener,
    private readonly onRigAnalysis?: RigAnalysisListener,
    private readonly onAnimationState?: AnimationStateListener,
    private readonly onFacialState?: FacialStateListener,
    onCameraFrameChange?: (frame: AvatarCameraFrameId, inspectMode: boolean) => void,
    onToggleableOutfitsChange?: (hasOutfits: boolean) => void,
    private readonly onModularTraitLoadState?: (event: ModularTraitLoadStateEvent) => void,
    options?: { readonly controlMode?: 'editor' | 'live'; readonly themeMode?: 'dark' | 'light' },
  ) {
    this.onCameraFrameChange = onCameraFrameChange;
    this.onToggleableOutfitsChange = onToggleableOutfitsChange;
    this.controlMode = options?.controlMode ?? 'editor';
    this.themeMode = options?.themeMode ?? 'dark';
    this.solavisEngine = createSolavisRenderer({
      canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    this.renderer = this.solavisEngine.renderer;
    this.showcaseTier = resolveShowcaseTierForStudio(this.solavisEngine.getQualityTier(), this.controlMode);
    this.rigidEquipmentRuntime = new AvatarRigidEquipmentRuntime(() => null, {
      onAttached: (r, url) => { applyShowcaseMaterialsToRoot(r, url, this.showcaseTier); }, onDetached: (r) => { restoreShowcaseMaterialsFromRoot(r); },
      onHeldWeaponsChange: (state) => { this.idlePoseRuntime.setHeldWeapons(state); this.renderNow(); },
    });
    this.modularTraitsRuntime = new AvatarModularTraitsRuntime({
      onSlotMounted: (slotRoot, _layerKind, assetUrl) => {
        applyShowcaseMaterialsToRoot(slotRoot, assetUrl, this.showcaseTier); this.cc03MaterialSnapshots.set(slotRoot, captureMaterialStyleSnapshots(slotRoot));
        if (this.mtoonStyleEnabled && this.currentAvatar) applyMtoonProfileToModel({ root: slotRoot, profile: this.styleProfile, isImportModel: false, colors: {} });
        if (!this.clothPhysics.registerSlot(slotRoot) && assetUrl) this.secondaryMotion.registerSlot(slotRoot, assetUrl);
        this.solavisLook.attachSlot(slotRoot, this.lookOpts()); this.renderNow();
      },
      onSlotUnmounted: (slotRoot) => {
        this.clothPhysics.unregisterSlot(slotRoot); this.secondaryMotion.unregisterSlot(slotRoot); this.solavisLook.detachSlot(slotRoot);
        const snaps = this.cc03MaterialSnapshots.get(slotRoot); if (snaps) { restoreMaterialStyleSnapshots(snaps); this.cc03MaterialSnapshots.delete(slotRoot); }
        restoreShowcaseMaterialsFromRoot(slotRoot);
      },
      onSlotLoadStateChange: (event) => this.onModularTraitLoadState?.(event),
      onHairRootMounted: (hairRoot) => { this.creatorShaderRuntime.registerAdditionalMaterials(hairRoot); this.solavisLook.syncVisibility(); this.renderNow(); },
      onHairRootUnmounted: (hairRoot) => this.creatorShaderRuntime.unregisterAdditionalRoot(hairRoot),
      onToggleableOutfitsChanged: (hasModular) => { const next = hasModular || this.overlaysGroup.children.length > 0; this.hasToggleableOutfits = next; this.onToggleableOutfitsChange?.(next); this.renderNow(); },
    });
    this.animationRuntime = new AvatarAnimationRuntime(this.onAnimationState);
    this.facialRuntime = new AvatarFacialRuntime(this.onFacialState);
    if (typeof window !== 'undefined' && window.matchMedia) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.prefersReducedMotion = reduced;
      this.animationRuntime.setPrefersReducedMotion(reduced);
      this.idlePoseRuntime.setPrefersReducedMotion(reduced);
    }
    this.modularTraitsRuntime.setShowcaseEnabled(this.showcaseTier !== 'lite');
    const isLiteShowcase = this.showcaseTier === 'lite';
    const dprCap = isLiteShowcase ? 1 : this.solavisEngine.getQualityProfile().maxPixelRatio;
    applyMtoonProfileToRenderer(this.renderer, this.styleProfile, undefined, dprCap, isLiteShowcase ? false : undefined);
    this.iblManager = new StudioEnvironmentIblManager(this.renderer);
    this.postFx = new CharacterStudioPostFx(this.renderer, this.scene); this.secondaryMotion.attachVfxToScene(this.scene);
    this.detachContextLoss = attachStudioContextLossHandlers({ canvas, scene: this.scene, iblManager: this.iblManager, postFx: this.postFx, getLightingMode: () => this.lightingMode, onRestored: () => this.renderNow() });
    this.modelContainer.add(this.overlaysGroup);
    this.scene.add(this.modelContainer);
    this.liveActRigDebug = createLiveActRigDebugController(this.scene);
    this.liveActCharacterFaceDebug = createLiveActCharacterFaceDebugController({
      camera: this.camera,
      getCanvasSize: () => ({
        width: Math.max(1, Math.round(this.renderer.domElement.clientWidth)),
        height: Math.max(1, Math.round(this.renderer.domElement.clientHeight)),
      }),
    });
    this.traitLifecycle = createTraitLifecycleThreeAdapter(this.overlaysGroup);
    this.styleLights = createMtoonStyleLights(this.styleProfile);
    this.scene.add(this.styleLights.hemisphere, this.styleLights.key, this.styleLights.fill, this.styleLights.rim);
    applyMtoonProfileToScene(this.scene, this.styleLights, this.styleProfile, undefined, this.showcaseTier === 'high' ? 2048 : 1024);
    this.solavisEngine.applySoftwareShadowGuard(this.styleLights.key);
    const floor = createStudioFloorAndRing(this.scene);
    this.floorMaterial = floor.floorMaterial;
    this.floorRingMaterial = floor.floorRingMaterial;
    this.contactShadowMaterial = floor.contactShadowMaterial;
    this.applyLightingRig(this.lightingMode);
    this.camera.position.set(0, 1.2, 4.2);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.addEventListener('start', this.handleControlsStart);
    applyStudioOrbitLimits(this.controls, 'default');
    this.controls.target.set(0, 1, 0);
    this.controls.update();
    this.loader.crossOrigin = 'anonymous';
    this.loader.register((parser) => new VRMLoaderPlugin(parser));
    this.renderer.setAnimationLoop(this.tickFrame);
  }

  private resize(): void {
    const cap = this.showcaseTier === 'lite' ? 1 : this.solavisEngine.getQualityProfile().maxPixelRatio;
    resizeStudioRenderer(this.renderer, this.camera, cap);
  }

  private readonly tickFrame = (): void => {
    if (this.disposed || (!this.cameraTween && !this.solavisEngine.shouldRenderContinuousFrame())) return;
    stepSolavisClampedDelta(this.clock.getDelta(), (delta) => {
      this.idlePoseRuntime.update(delta, this.shouldYieldIdlePose());
      this.animationRuntime.update(delta);
      this.secondaryMotion.update(delta, this.solavisEngine.getQualityTier(), this.prefersReducedMotion, this.controls.getAzimuthalAngle(), this.currentVrm, this.shouldYieldIdlePose(false));
      this.currentVrm?.update(delta);
      this.clothPhysics.update(delta, this.solavisEngine.getQualityTier(), this.prefersReducedMotion);
      this.piercingRuntime.update();
      this.cameraTween = stepCameraTween({ tween: this.cameraTween, camera: this.camera, controls: this.controls, delta, prefersReducedMotion: this.prefersReducedMotion });
    });
    this.controls.update();
    this.resize();
    renderStudioFrame({ renderer: this.renderer, scene: this.scene, camera: this.camera, postFx: this.postFx, mode: this.lightingMode, prefersReducedMotion: this.prefersReducedMotion, qualityAllowsPostFx: this.showcaseTier !== 'lite' && this.solavisEngine.getQualityProfile().enablePostFx, look: this.solavisLook });
  };

  private shouldYieldIdlePose(includeActiveAction = true): boolean {
    const faceDriveActive = typeof performance !== 'undefined' && performance.now() - this.lastFaceTrackingDriveAt < 1500;
    return (
      (includeActiveAction && this.animationRuntime.getActiveAction() !== null) ||
      this.liveActDriveSuspendReason ||
      this.faceMappingSuspendReason ||
      this.faceMappingAuthoringActive ||
      faceDriveActive
    );
  }

  getImplicitHeightMeters(speciesId?: string | null): number | undefined { return this.loadedModelIsFirstPartyMaster ? Math.round(this.loadedModelBaseHeight * getSpeciesStatureScale(speciesId ?? this.currentSpeciesId) * 100) / 100 : undefined; }
  private syncModelContainerScale(): void {
    const avatar = this.currentAvatar; const manifest = this.currentManifest;
    if (!avatar || !manifest) return;
    const s = computeAvatarStatureScale({
      heightMeters: this.pendingMorph?.heightMeters ?? avatar.morph?.heightMeters, referenceHeightMeters: this.loadedModelBaseHeight, speciesId: this.currentSpeciesId,
      hasNativeHeightMorph: this.hasNativeHeightMorph, hasNativeBuildMorph: this.hasNativeBuildMorph,
      hasMorphState: Boolean(avatar.morph), legacyHeightSlider: avatar.body.height,
      legacySizeSlider: avatar.body.size, isFirstPartyMaster: this.loadedModelIsFirstPartyMaster,
      manifestScale: manifest.modelScale,
    });
    this.modelContainer.scale.set(s.scaleX, s.scaleY, s.scaleZ); this.modelContainer.updateMatrixWorld(true);
    if (this.currentRoot && Math.abs(s.scaleY - this.lastFramedScaleY) > 0.06) this.applyCameraFrame(this.lastCameraFrame);
  }

  async loadModel(
    url: string,
    avatar: CharacterAvatarDto,
    manifest: AvatarAssetManifest,
    initialRigidVisuals?: readonly AvatarEquipmentVisual[],
  ): Promise<void> {
    if (this.disposed) return;
    const version = ++this.loadVersion; this.loadAbortController?.abort();
    const abortController = new AbortController(); this.loadAbortController = abortController;
    this.isModelLoading = true; this.lastCameraFrame = 'full';
    this.currentAvatar = avatar;
    this.currentManifest = manifest;
    this.faceAnchorsModelUrl = null;
    const safeUrl = normalizeAvatarModelUrl(url);
    if (!safeUrl) {
      this.isModelLoading = false;
      this.removeCurrentModel();
      this.onStateChange({
        status: 'error',
        message: 'Die 3D-Modell-URL ist nicht zulässig. Erlaubt sind lokale oder HTTPS-VRM/GLB-Dateien.',
      });
      return;
    }
    this.lastRigAnalysis = undefined;
    this.onRigAnalysis?.(null);
    this.onStateChange({ status: 'loading', message: `Lade ${manifest.displayName} …` });
    try {
      const loaded = await fetchAndPrepareAvatarModel({
        loader: this.loader,
        safeUrl,
        needsCredentials: /\/api\/v1\/assets\//.test(safeUrl),
        signal: abortController.signal,
        isStale: () => this.disposed || version !== this.loadVersion,
        precheck: assertAvatarModelResponseIsNotHtml,
        rotateVrm0: (vrm) => VRMUtils.rotateVRM0(vrm),
      });
      if (!loaded) return;
      await this.mountLoadedModel(loaded.root, loaded.vrm, safeUrl, avatar, manifest, version, initialRigidVisuals);
    } catch (error) {
      if (this.disposed || version !== this.loadVersion || isAbortError(error)) return;
      this.isModelLoading = false;
      this.lastRigAnalysis = undefined;
      this.onRigAnalysis?.(null);
      const message = error instanceof AvatarModelPrecheckError
        ? error.message
        : `3D-Modell konnte nicht geladen werden: ${error instanceof Error ? error.message : 'Unbekannter Ladefehler'}`;
      this.onStateChange({ status: 'error', message });
    }
  }

  private async mountLoadedModel(
    root: THREE.Object3D,
    vrm: VRM | undefined,
    safeUrl: string,
    avatar: CharacterAvatarDto,
    manifest: AvatarAssetManifest,
    version: number,
    initialRigidVisuals?: readonly AvatarEquipmentVisual[],
  ): Promise<void> {
    const queuedPendingMorph = this.pendingMorph;
    const queuedSpeciesId = this.currentSpeciesId;
    this.removeCurrentModel();
    this.pendingMorph = queuedPendingMorph;
    this.currentSpeciesId = queuedSpeciesId;
    this.isModelLoading = false;
    this.currentRoot = root;
    this.currentVrm = vrm;
    // Zero-Underwear-Pop-In: keep avatar hidden until VRM + all modular slots + bodyHideMask + rigid gear resolve.
    this.modelContainer.visible = false;
    hideOrcTusksIfNonOrc(root, this.currentSpeciesId);
    this.modelContainer.scale.set(1, 1, 1); this.modelContainer.add(root); this.modelContainer.updateWorldMatrix(true, true); const bb = new THREE.Box3().setFromObject(root.getObjectByName('Body_Base') ?? root); this.loadedModelBaseHeight = bb.max.y - bb.min.y > 0.2 ? bb.max.y - bb.min.y : 1.75;
    this.mtoonStyleEnabled = Boolean(vrm);
    this.lastRigAnalysis = analyzeAvatarRigFromObject3D(root, { vrm });
    const morphSet = new Set(this.lastRigAnalysis.presentMorphTargetNames ?? []);
    this.hasNativeHeightMorph = morphSet.has('sd_body_height');
    this.hasNativeBuildMorph = morphSet.has('sd_body_build');
    const isMasterVrm = isFirstPartyMasterModelUrl(safeUrl);
    this.loadedModelIsFirstPartyMaster = isMasterVrm;
    if (isMasterVrm) {
      this.creatorShaderRuntime.bind(root, vrm); // Bind before snapshot so snapshots track MeshPhysicalMaterials.
      this.creatorShaderRuntime.setOnAsyncTextureReady(() => { if (!this.disposed && this.loadedModelIsFirstPartyMaster && this.currentAvatar) { this.applyCreatorStyle(this.currentAvatar); this.solavisEngine.requestImmediateFrame(); } });
      this.modularTraitsRuntime.bindAvatar(root, resolveModularBodyVariantFromModelUrl(safeUrl)); this.piercingRuntime.bindAvatar(root);
      this.clothPhysics.bindAvatar(root, vrm, this.lastRigAnalysis);
    } else {
      this.creatorShaderRuntime.unbind(); this.modularTraitsRuntime.unbind(); this.piercingRuntime.unbind(); this.clothPhysics.unbind();
    }
    this.materialStyleSnapshots = captureMaterialStyleSnapshots(root);
    this.bindHumanoidBones(vrm, this.lastRigAnalysis);
    this.rebuildLiveActAvatarOutput();
    this.idlePoseRuntime.bind(root, vrm, this.lastRigAnalysis);
    if (!this.shouldYieldIdlePose(false)) {
      this.idlePoseRuntime.applyImmediate();
      this.currentVrm?.update(0);
    }
    const morphToApply = this.pendingMorph ?? this.currentAvatar?.morph ?? { body: {}, face: {}, age: 0 };
    const avatarWithAge = this.currentAvatar ?? avatar;
    this.currentAvatar =
      morphToApply.age !== undefined && avatarWithAge.morph
        ? { ...avatarWithAge, morph: { ...avatarWithAge.morph, age: morphToApply.age } }
        : avatarWithAge;
    this.rigidEquipmentRuntime.bindAvatar(root, this.lastRigAnalysis);
    this.skinnedWearableRuntime.bindAvatar(root, this.lastRigAnalysis);
    try {
      const appearanceTask = this.applyAppearance(this.currentAvatar ?? avatar, this.currentManifest ?? manifest);
      const rigidTask = initialRigidVisuals?.length
        ? this.rigidEquipmentRuntime.applyVisuals(initialRigidVisuals)
        : Promise.resolve();
      await Promise.all([appearanceTask, rigidTask]);
    } finally {
      if (!this.disposed && version === this.loadVersion) {
        this.modelContainer.visible = true;
      }
    }
    if (this.disposed || version !== this.loadVersion) return;
    this.solavisLook.attachModel(root, this.lookOpts());
    this.applyMorphState(morphToApply, this.currentSpeciesId);
    this.idlePoseRuntime.setHeldWeapons(this.rigidEquipmentRuntime.getHeldWeaponState());
    if (!this.shouldYieldIdlePose(false)) { this.idlePoseRuntime.applyImmediate(); this.currentVrm?.update(0); }
    this.setInspectMode(false);
    this.fitCamera();
    this.onRigAnalysis?.(this.lastRigAnalysis);
    this.animationRuntime.bind(root, this.lastRigAnalysis); this.facialRuntime.bind(vrm);
    this.liveActRigDebug.bindModelRoot(root); this.liveActCharacterFaceDebug.bindModelRoot(root);
    this.faceAnchorsModelUrl = safeUrl; this.syncCharacterFaceAnchors(this.currentAvatar ?? avatar, true);
    this.onStateChange({ status: 'ready', message: vrm ? `${manifest.displayName} · VRM` : `${manifest.displayName} · glTF` });
  }

  setRuntimeOverlays(overlays: readonly RuntimeTraitOverlay[]): void {
    this.runtimeOverlays = [...overlays];
    if (this.currentAvatar && this.currentManifest) this.applyAppearance(this.currentAvatar, this.currentManifest);
  }
  setRigidEquipmentUrlResolver(resolveUrl: ResolveRigidEquipmentUrl): void { this.rigidEquipmentRuntime.setUrlResolver(resolveUrl); }
  async applyRigidEquipmentVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> { await this.rigidEquipmentRuntime.applyVisuals(visuals); }
  setSkinnedWearableUrlResolver(resolveUrl: ResolveSkinnedWearableUrl): void { this.skinnedWearableRuntime.setUrlResolver(resolveUrl); }
  async applySkinnedWearableVisuals(visuals: readonly AvatarEquipmentVisual[]): Promise<void> { await this.skinnedWearableRuntime.applyVisuals(visuals); }
  getRigidEquipmentRuntime(): AvatarRigidEquipmentRuntime { return this.rigidEquipmentRuntime; }
  getSkinnedWearableRuntime(): AvatarSkinnedWearableRuntime { return this.skinnedWearableRuntime; }
  getLastRigAnalysis(): AvatarRigAnalysisResult | undefined { return this.lastRigAnalysis; }
  getTraitLifecycle(): TraitLifecycleThreeAdapter { return this.traitLifecycle; }
  getStyleCompatibility(): MtoonStyleCompatibility { return this.styleCompatibility; }
  getStyleProfile(): SagaTreeMToonProfileV1 { return this.styleProfile; }
  isMtoonStyleEnabled(): boolean { return this.mtoonStyleEnabled; }
  getLookRuntime(): LookRuntime { return this.lookRuntime; }
  getLastLookApplyResult(): LookRuntimeApplyResult | null { return this.lastLookApply; }
  getAnimationRuntime(): AvatarAnimationRuntime { return this.animationRuntime; }
  getLightingMode(): AvatarLightingModeId { return this.lightingMode; }
  getShowcaseRuntimeInfo() { return { qualityTier: this.solavisEngine.getQualityTier(), showcaseTier: this.showcaseTier, controlMode: this.controlMode, themeMode: this.themeMode, pixelRatio: this.renderer.getPixelRatio(), shadowMapSize: this.styleLights.key.shadow.mapSize.x, postFxEnabled: this.postFx.isEnabled() }; }
  getTelemetrySnapshot() { return this.solavisLook.getTelemetrySnapshot(); } getSolavisLookState() { return this.solavisLook.getState(); } private lookOpts() { return { enabled: this.mtoonStyleEnabled, lightingMode: this.lightingMode, qualityTier: this.solavisEngine.getQualityTier() }; }
  getIdlePose(): AvatarIdlePoseId { return this.idlePoseRuntime.getPose(); }
  hasToggleableOutfitMeshes(): boolean { return this.hasToggleableOutfits; }
  getFacialRuntime(): AvatarFacialRuntime { return this.facialRuntime; }
  playAnimation(actionId: AvatarAnimationActionId): boolean { return this.animationRuntime.play(actionId); }
  setFacialWeight(key: FacialCanonicalKey, weight: number): boolean { return this.facialRuntime.setWeight(key, weight); }
  resetFacialToNeutral(): void { this.facialRuntime.resetToNeutral(); }
  getLiveActAvatarCapabilities(): LiveActAvatarCapabilities | null { return this.liveActAvatarOutput?.getAvatarCapabilities() ?? null; }
  hasLiveActSkeleton(): boolean { return this.liveActRigDebug.hasSkeleton(); }
  hasLiveActCharacterFaceMapping(): boolean { return this.liveActCharacterFaceDebug.isMappingAvailable(); }
  getLiveActCharacterFaceDebugHandle(): LiveActCharacterFaceDebugHandle { return this.liveActCharacterFaceDebug.getHandle(); }
  getFaceAnchorsManifest(): SagaTreeFaceAnchorsManifestV1 | null { return this.liveActCharacterFaceDebug.getManifest(); }
  isFaceMappingAuthoringActive(): boolean { return this.faceMappingAuthoringActive; }
  getFaceMappingCanvasElement(): HTMLCanvasElement { return this.renderer.domElement; }
  isPortraitReady(): boolean { return !this.disposed && Boolean(this.currentRoot) && this.modelContainer.visible; }
  isInspectMode(): boolean { return this.inspectMode; }
  resetLiveActPose(): void { this.liveActAvatarOutput?.resetLiveActPose(); }
  setLiveActRigDebugEnabled(enabled: boolean): void { if (!this.disposed) this.liveActRigDebug.setEnabled(enabled); }
  setLiveActCharacterFaceDebugEnabled(enabled: boolean): void { if (!this.disposed) this.liveActCharacterFaceDebug.setEnabled(enabled); }
  bindFaceAnchorsManifestSession(manifest: SagaTreeFaceAnchorsManifestV1 | null): void { if (!this.disposed) this.liveActCharacterFaceDebug.bindManifest(manifest); }
  getLiveActAvatarOutput(): LiveActAvatarOutput | null { return this.faceMappingAuthoringActive ? null : this.liveActAvatarOutput; }
  setLiveActDriveActive(active: boolean): void { this.liveActDriveSuspendReason = active; this.syncAnimationSuspendReasons(); }
  private syncAnimationSuspendReasons(): void { this.animationRuntime.setSuspended(this.liveActDriveSuspendReason || this.faceMappingSuspendReason); }

  setMtoonStyleEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.mtoonStyleEnabled = enabled;
    if (this.currentAvatar && this.currentManifest) { this.creatorShaderRuntime.invalidateDirtyKeys(); this.applyAppearance(this.currentAvatar, this.currentManifest); }
  }

  retryModularTraitLoad(groupId: AvatarTraitGroupId, traitIdOverride?: string): void {
    if (this.disposed || this.isModelLoading || !this.currentRoot || !this.currentAvatar) return;
    this.modularTraitsRuntime.clearSlotDesiredUrl(groupId);
    const effective = resolveEffectiveTraits(
      { ...this.currentAvatar.traits, ...(traitIdOverride ? { [groupId]: traitIdOverride } : {}) },
      this.runtimeOverlays,
    );
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      beardTraitId: this.currentAvatar?.creator_style?.hair.beardTraitId ?? null, eyebrowTraitId: this.currentAvatar?.creator_style?.hair.eyebrowTraitId ?? null, hornTraitId: this.currentAvatar?.creator_style?.horns?.traitId ?? null,
      equippedArmorOutfitId: this.equippedArmorOutfitId, wardrobe: this.currentAvatar?.creator_style?.wardrobe,
      enabled: this.loadedModelIsFirstPartyMaster,
    });
  }

  private getAllMaterialStyleSnapshots(): MaterialStyleSnapshot[] {
    if (this.cc03MaterialSnapshots.size === 0) return this.materialStyleSnapshots;
    const out = [...this.materialStyleSnapshots];
    for (const snaps of this.cc03MaterialSnapshots.values()) out.push(...snaps);
    return out;
  }

  applyLookProfile(version: LookProfileVersion, executionMode: LookExecutionMode = 'realtime'): LookRuntimeApplyResult {
    if (this.disposed || !this.currentRoot || !this.currentAvatar) {
      return (this.lastLookApply = emptyLookApplyResult(version.profileId, version.version, executionMode));
    }
    const result = applyStudioLookProfileHelper({
      lookRuntime: this.lookRuntime,
      version,
      executionMode,
      root: this.currentRoot,
      scene: this.scene,
      styleLights: this.styleLights,
      materialSnapshots: this.getAllMaterialStyleSnapshots(),
      postFx: this.postFx,
      avatar: this.currentAvatar,
      isFirstPartyMaster: this.loadedModelIsFirstPartyMaster,
    });
    this.lastLookApply = result;
    this.mtoonStyleEnabled = isLookApplySupported(result);
    this.applyLightingRig(this.lightingMode); this.solavisLook.syncModeAndLighting(this.lookOpts());
    if (this.loadedModelIsFirstPartyMaster) this.applyCreatorStyle(this.currentAvatar, true);
    this.renderNow();
    return result;
  }

  restorePbrNeutralLook(): LookRuntimeApplyResult {
    if (this.disposed || !this.currentRoot) return (this.lastLookApply = emptyLookApplyResult(null, null, null));
    const result = restorePbrNeutralLookHelper({
      lookRuntime: this.lookRuntime,
      root: this.currentRoot,
      scene: this.scene,
      styleLights: this.styleLights,
      materialSnapshots: this.getAllMaterialStyleSnapshots(),
      postFx: this.postFx,
      isImportModel: Boolean(this.currentAvatar?.model_url),
    });
    this.lastLookApply = result;
    this.mtoonStyleEnabled = false; this.solavisLook.syncModeAndLighting(this.lookOpts());
    if (this.currentAvatar && this.currentManifest) { this.creatorShaderRuntime.invalidateDirtyKeys(); this.applyAppearance(this.currentAvatar, this.currentManifest); }
    else this.renderNow();
    return result;
  }

  setPrefersReducedMotion(value: boolean): void {
    this.prefersReducedMotion = value;
    this.animationRuntime.setPrefersReducedMotion(value);
    this.idlePoseRuntime.setPrefersReducedMotion(value);
  }

  setLightingMode(mode: AvatarLightingModeId): void {
    if (this.disposed) return;
    this.lightingMode = mode;
    this.applyLightingRig(mode); this.creatorShaderRuntime.setHairLook(this.mtoonStyleEnabled, mode); this.solavisLook.syncModeAndLighting(this.lookOpts());
    this.renderNow();
  }

  setThemeMode(themeMode: 'dark' | 'light'): void {
    if (this.disposed || this.themeMode === themeMode) return;
    this.themeMode = themeMode;
    this.applyLightingRig(this.lightingMode);
    this.renderNow();
  }

  private applyLightingRig(mode: AvatarLightingModeId): void {
    applyStudioLightingRig({ mode, themeMode: this.themeMode, qualityTier: this.showcaseTier, scene: this.scene, renderer: this.renderer, styleLights: this.styleLights, iblManager: this.iblManager, floorMaterial: this.floorMaterial, floorRingMaterial: this.floorRingMaterial, contactShadowMaterial: this.contactShadowMaterial, bgColorScratch: this.bgColorScratch, fogScratch: this.fogScratch });
  }

  setIdlePose(poseId: AvatarIdlePoseId): void {
    if (this.disposed) return;
    if (this.animationRuntime.getActiveAction() !== null) this.animationRuntime.stopAll();
    this.idlePoseRuntime.setPose(poseId);
    if (!this.shouldYieldIdlePose()) {
      this.idlePoseRuntime.applyImmediate();
      this.currentVrm?.update(0);
      this.renderNow();
    }
  }

  setEquippedArmorOutfitId(outfitId: string | null): void {
    if (this.disposed || this.equippedArmorOutfitId === outfitId) return;
    this.equippedArmorOutfitId = outfitId;
    if (this.isModelLoading || !this.currentAvatar || !this.currentRoot) return;
    const effective = resolveEffectiveTraits(this.currentAvatar.traits, this.runtimeOverlays);
    void this.modularTraitsRuntime.syncDesiredTraits({
      traits: effective.traits,
      beardTraitId: this.currentAvatar?.creator_style?.hair.beardTraitId ?? null, eyebrowTraitId: this.currentAvatar?.creator_style?.hair.eyebrowTraitId ?? null, hornTraitId: this.currentAvatar?.creator_style?.horns?.traitId ?? null,
      equippedArmorOutfitId: this.equippedArmorOutfitId, wardrobe: this.currentAvatar?.creator_style?.wardrobe,
      enabled: this.loadedModelIsFirstPartyMaster,
    });
  }

  setViewportOutfitMode(mode: AvatarViewportOutfitMode): void { if (this.disposed) return; this.outfitMode = mode; this.applyViewportOutfitVisibility(); this.renderNow(); }
  setShowWeapons(visible: boolean): void { if (!this.disposed) { this.rigidEquipmentRuntime.setWeaponsVisible(visible); this.renderNow(); } }
  getShowWeapons(): boolean { return this.rigidEquipmentRuntime.getWeaponsVisible(); }
  getClothPhysicsStats() { return this.clothPhysics.getStats(); }
  getLayeredGarmentMaskStats() { return this.modularTraitsRuntime.getLayeredGarmentMaskStats(); }

  private applyViewportOutfitVisibility(): void {
    if (this.faceMappingBaseFaceCaptureDepth > 0) return;
    this.overlaysGroup.visible = this.outfitMode !== 'base_underwear';
    const initial = this.overlaysGroup.children.length > 0 || this.modularTraitsRuntime.hasToggleableOutfitMeshes();
    this.modularTraitsRuntime.setViewportOutfitMode(this.outfitMode);
    this.hasToggleableOutfits = applyViewportOutfitVisibilityToRoot(this.currentRoot, this.outfitMode, initial); this.solavisLook.syncModeAndLighting(this.lookOpts());
  }

  animateCameraToFrame(frame: AvatarCameraFrameId): void {
    if (this.disposed || !this.currentRoot) return;
    const prevPos = this.camera.position.clone();
    const prevTarget = this.controls.target.clone();
    this.applyCameraFrame(frame);
    const goalPos = this.camera.position.clone();
    const goalTarget = this.controls.target.clone();
    if (this.prefersReducedMotion) { this.cameraTween = null; return; }
    this.camera.position.copy(prevPos);
    this.controls.target.copy(prevTarget);
    this.controls.update();
    this.cameraTween = { targetPos: goalPos, targetLook: goalTarget };
  }

  private applyFaceMappingOrbitMode(draggingMarker: boolean): void {
    this.controls.enableRotate = false;
    applyFaceMappingOrbitLimits(this.controls, draggingMarker);
  }

  setFaceMappingAuthoringActive(active: boolean): void {
    if (this.disposed) return;
    this.faceMappingAuthoringActive = active;
    this.faceMappingSuspendReason = active;
    this.syncAnimationSuspendReasons();
    if (active) {
      this.cameraTween = null;
      this.resetLiveActPose();
      this.resetFaceTrackingPose();
      this.setLiveActCharacterFaceDebugEnabled(false);
      this.setLiveActRigDebugEnabled(false);
      this.applyCameraFrame('face');
      this.applyFaceMappingOrbitMode(false);
    } else {
      this.controls.enableRotate = true;
      this.controls.enabled = true;
      applyStudioOrbitLimits(this.controls, this.inspectMode ? 'inspect' : 'default');
    }
  }

  setOrbitControlsEnabled(enabled: boolean): void {
    if (this.disposed) return;
    if (this.faceMappingAuthoringActive) { this.applyFaceMappingOrbitMode(!enabled); return; }
    this.controls.enabled = enabled;
  }

  dollyFaceMappingCamera(deltaY: number): void {
    if (!this.disposed && this.faceMappingAuthoringActive) dollyCameraForFaceMapping(this.camera, this.controls, deltaY);
  }
  panFaceMappingCamera(deltaXPx: number, deltaYPx: number): void {
    if (!this.disposed && this.faceMappingAuthoringActive) panCameraForFaceMapping(this.camera, this.controls, this.renderer.domElement, deltaXPx, deltaYPx);
  }
  resolveFaceMappingFaceWidthWorld(
    input?: OuterBindings & { readonly leftOuterCanvas?: { readonly x: number; readonly y: number } | null; readonly rightOuterCanvas?: { readonly x: number; readonly y: number } | null },
  ): number | null {
    return this.disposed || !this.currentRoot ? null : resolveFaceWidthWorldHelper({ camera: this.camera, root: this.currentRoot, canvas: this.renderer.domElement, ...input });
  }
  raycastFaceMappingAtCanvas(
    canvasX: number,
    canvasY: number,
    options?: OuterBindings & { readonly anchorId?: SagaTreeFaceAnchorId; readonly faceWidthWorld?: number | null },
  ): FaceMappingRaycastHitV1 | null {
    return this.disposed || !this.currentRoot ? null : raycastFaceMappingAtCanvasHelper({ camera: this.camera, root: this.currentRoot, canvas: this.renderer.domElement, canvasX, canvasY, ...options });
  }
  listFaceMappingRaycastCandidatesAtCanvas(canvasX: number, canvasY: number): FaceMappingRaycastCandidateV1[] {
    return this.disposed || !this.currentRoot ? [] : listRaycastCandidatesAtCanvas({ camera: this.camera, root: this.currentRoot, canvas: this.renderer.domElement, canvasX, canvasY });
  }
  projectWorldToFaceMappingCanvas(x: number, y: number, z: number): { x: number; y: number } | null {
    return this.disposed ? null : projectWorldPointToCanvas(this.faceMappingProjectScratch, this.camera, this.renderer.domElement, x, y, z);
  }
  evaluateFaceMappingBindingWorld(binding: SagaTreeFaceAnchorTriangleBinding, anchorId: SagaTreeFaceAnchorId = 'noseTip'): { x: number; y: number; z: number } | null {
    return this.disposed || !this.currentRoot ? null : evaluateBindingWorld(this.currentRoot, binding, anchorId);
  }
  applyFaceMappingAutoCameraState(): void {
    if (this.disposed) return;
    this.resetLiveActPose();
    this.resetFaceTrackingPose();
    this.applyCameraFrame('face');
    this.controls.update();
  }

  private endFaceMappingBaseFaceCaptureScope(): void {
    this.faceMappingBaseFaceCaptureDepth = Math.max(0, this.faceMappingBaseFaceCaptureDepth - 1);
    if (this.faceMappingBaseFaceCaptureDepth === 0 && this.faceMappingBaseFaceCaptureRestore) {
      const restore = this.faceMappingBaseFaceCaptureRestore;
      this.faceMappingBaseFaceCaptureRestore = null;
      restore();
    }
  }

  withFaceMappingBaseFaceCapture<T>(fn: () => T): T {
    if (this.faceMappingBaseFaceCaptureDepth === 0) {
      if (!this.currentRoot || this.disposed) {
        this.faceMappingBaseFaceCaptureRestore = () => undefined;
      } else {
        const restoreRigid = this.rigidEquipmentRuntime.beginFaceMappingBaseFaceCapture();
        const restoreSkinned = this.skinnedWearableRuntime.beginFaceMappingBaseFaceCapture();
        const restoreModular = this.modularTraitsRuntime.beginFaceMappingBaseFaceCapture(); const restorePiercing = this.piercingRuntime.beginFaceMappingBaseFaceCapture();
        const restoreExcluded = beginExcludedMarkerCapture(this.currentRoot); this.solavisLook.setCaptureSuspended(true);
        this.faceMappingBaseFaceCaptureRestore = () => { restoreExcluded(); restorePiercing(); restoreModular(); restoreSkinned(); restoreRigid(); this.solavisLook.setCaptureSuspended(false); };
      }
    }
    this.faceMappingBaseFaceCaptureDepth += 1;
    try { return fn(); } finally { this.endFaceMappingBaseFaceCaptureScope(); }
  }

  captureFaceMappingAutoFrame(): { image: HTMLCanvasElement; canvasWidth: number; canvasHeight: number } | null {
    if (this.disposed || !this.currentRoot) return null;
    return this.withFaceMappingBaseFaceCapture(() => {
      this.applyFaceMappingAutoCameraState();
      return captureCanvasFrameFromRenderer(this.renderer, this.scene, this.camera);
    });
  }

  applyFaceTrackingDrive(drive: FaceTrackingDrive): void {
    if (this.disposed || this.faceMappingAuthoringActive) return;
    if (typeof performance !== 'undefined') this.lastFaceTrackingDriveAt = performance.now();
    applyFaceTrackingDriveHelper({
      drive,
      headBone: this.headBone,
      headRestQuaternion: this.headRestQuaternion,
      headScratchEuler: this.headScratchEuler,
      headScratchQuaternion: this.headScratchQuaternion,
      vrm: this.currentVrm,
      eyeLookTarget: this.eyeLookTarget,
      facialRuntime: this.facialRuntime,
    });
  }

  resetFaceTrackingPose(): void {
    if (this.headBone) this.headBone.quaternion.copy(this.headRestQuaternion);
    this.facialRuntime.resetToNeutral();
  }

  setEyesClosedPreview(closed: boolean): void { if (this.disposed) return; this.idlePoseRuntime.setForceEyesClosed(closed); this.solavisEngine.requestImmediateFrame(); }
  setInspectMode(enabled: boolean): void {
    if (this.disposed) return;
    this.inspectMode = enabled;
    applyStudioOrbitLimits(this.controls, enabled ? 'inspect' : 'default');
    this.controls.update();
  }

  private lastCameraFrame: AvatarCameraFrameId = 'full';
  applyCameraFrame(frame: AvatarCameraFrameId): void {
    if (this.disposed || !this.currentRoot) return;
    this.lastCameraFrame = frame; this.lastFramedScaleY = this.modelContainer.scale.y; this.cameraTween = null;
    if (frame === 'face' || frame === 'feet' || frame === 'portrait') this.setInspectMode(true);
    this.onCameraFrameChange?.(frame, this.inspectMode);
    applyStudioCameraFrameHelper({
      frame,
      modelContainer: this.modelContainer,
      camera: this.camera,
      controls: this.controls,
      headBone: this.headBone,
      leftFootBone: this.leftFootBone,
      rightFootBone: this.rightFootBone,
      fitFull: () => this.fitCamera(),
      fitPortrait: () => this.fitPortraitCamera(),
    });
  }

  resetCamera(): void {
    if (this.disposed) return;
    this.lastCameraFrame = 'full'; this.cameraTween = null;
    this.setInspectMode(false);
    this.onCameraFrameChange?.('full', false);
    this.fitCamera();
  }

  capturePortraitDataUrl(): string {
    this.cameraTween = null;
    return withPreservedPortraitCamera({
      camera: this.camera,
      controls: this.controls,
      fitPortrait: () => this.fitPortraitCamera(),
      render: () => this.renderNow(),
      capture: () =>
        this.liveActCharacterFaceDebug.runWithoutSampling(() =>
          this.liveActRigDebug.runWithoutHelper(() => {
            this.renderNow();
            return capturePortraitFromRenderer(this.renderer);
          }),
        ),
    });
  }

  private applyCreatorStyle(avatar: CharacterAvatarDto, forceInvalidate = false): void {
    if (forceInvalidate) this.creatorShaderRuntime.invalidateDirtyKeys(); this.creatorShaderRuntime.setHairLook(this.mtoonStyleEnabled, this.lightingMode);
    this.creatorShaderRuntime.applyStyle({
      style: validateAvatarCreatorStyle(avatar.creator_style),
      skinColorHex: avatar.colors.skin || '#F5E6D3', hairColorHex: avatar.colors.hair || '#231D1A', hairTraitId: avatar.traits.hair ?? null,
      age: this.pendingMorph?.age ?? avatar.morph?.age ?? 0, renderMode: this.mtoonStyleEnabled ? 'mtoon' : 'pbr',
      muscleWeights: extractMuscleWeightsFromBody(this.pendingMorph?.body ?? avatar.morph?.body),
      masterVariant: inferMasterVariantFromUrl(this.faceAnchorsModelUrl ?? avatar.model_url),
      qualityTier: this.solavisEngine.getQualityTier(),
    });
  }

  applyAppearance(avatar: CharacterAvatarDto, manifest: AvatarAssetManifest): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.currentAvatar = avatar;
    this.currentManifest = manifest;
    if (this.isModelLoading) return Promise.resolve();
    this.syncCharacterFaceAnchors(avatar);
    const root = this.currentRoot;
    if (!root) return Promise.resolve();
    const effective = resolveEffectiveTraits(avatar.traits, this.runtimeOverlays);
    const hairHidden = effective.hiddenGroups.includes('hair') || effective.traits.hair === 'bald';
    this.syncModelContainerScale();
    root.traverse((object) => {
      if (object instanceof THREE.Mesh && includesHint(`${object.name}`.toLowerCase(), manifest.materialHints.hair)) {
        object.visible = !hairHidden;
      }
    });
    const allSnapshots = this.getAllMaterialStyleSnapshots();
    if (allSnapshots.length > 0) restoreMaterialStyleSnapshots(allSnapshots);
    const isFirstPartyMaster = this.loadedModelIsFirstPartyMaster;
    const isImportModel = Boolean(avatar.model_url) && !isFirstPartyMaster;
    if (this.mtoonStyleEnabled) {
      applyMtoonProfileToScene(this.scene, this.styleLights, this.styleProfile, undefined, this.showcaseTier === 'high' ? 2048 : 1024);
      this.solavisEngine.applySoftwareShadowGuard(this.styleLights.key);
      const compat = applyMtoonProfileToModel({
        root,
        profile: this.styleProfile,
        isImportModel,
        colors: { skin: avatar.colors.skin, hair: avatar.colors.hair, clothing: clothingTint(effective.traits.clothing ?? avatar.traits.clothing), eyes: avatar.colors.eyes },
      });
      this.styleCompatibility = isFirstPartyMaster ? { ...compat, noticeDe: null } : compat;
      this.applyLightingRig(this.lightingMode);
    } else {
      if (this.lightingMode !== 'daylight' || this.themeMode === 'light') {
        this.applyLightingRig(this.lightingMode);
      } else {
        applyNeutralPreviewLights(this.scene, this.styleLights);
        this.renderer.toneMappingExposure = 0.98;
        this.iblManager.apply(this.scene, 'daylight', 0.75);
      }
      this.styleCompatibility = { path: 'pbr-fallback', noticeDe: null };
    }
    if (isFirstPartyMaster) this.applyCreatorStyle(avatar);
    else this.creatorShaderRuntime.unbind();
    this.modularTraitsRuntime.syncHornStyle(avatar.creator_style?.horns);
    this.piercingRuntime.syncPiercings(isFirstPartyMaster ? resolveEffectiveAvatarPiercings(avatar.creator_style?.piercings, effective.traits.accessory ?? avatar.traits.accessory) : []);
    const modPromise = this.modularTraitsRuntime.syncDesiredTraits({ traits: effective.traits, beardTraitId: avatar.creator_style?.hair.beardTraitId ?? null, eyebrowTraitId: avatar.creator_style?.hair.eyebrowTraitId ?? null, hornTraitId: avatar.creator_style?.horns?.traitId ?? null, equippedArmorOutfitId: this.equippedArmorOutfitId, wardrobe: avatar.creator_style?.wardrobe, enabled: isFirstPartyMaster });
    if (isFirstPartyMaster) { applyMorphStateToRoot({ root, morph: this.pendingMorph ?? avatar.morph ?? { body: {}, face: {}, age: 0 }, speciesId: this.currentSpeciesId, earsTraitId: effective.traits.ears ?? avatar.traits.ears ?? null, faceTriangle: avatar.creator_style?.faceTriangle, suppressBodyHeight: true }); this.modularTraitsRuntime.syncMorphState(this.pendingMorph ?? avatar.morph ?? { body: {}, face: {}, age: 0 }, this.currentSpeciesId, avatar.creator_style?.faceTriangle); this.piercingRuntime.update(); }
    this.applyViewportOutfitVisibility(); this.solavisLook.syncModeAndLighting(this.lookOpts());
    return modPromise;
  }

  renderNow(): void {
    if (this.disposed) return;
    this.resize();
    this.controls.update();
    renderStudioFrame({ renderer: this.renderer, scene: this.scene, camera: this.camera, postFx: this.postFx, mode: this.lightingMode, prefersReducedMotion: this.prefersReducedMotion, qualityAllowsPostFx: this.showcaseTier !== 'lite' && this.solavisEngine.getQualityProfile().enablePostFx, look: this.solavisLook });
    this.solavisEngine.noteRenderedFrame();
  }

  applyMorphState(morph: MorphInput, speciesId?: string | null): void {
    if (this.disposed) return;
    this.pendingMorph = morph;
    const prevSpecies = this.currentSpeciesId;
    if (speciesId !== undefined) this.currentSpeciesId = speciesId ? speciesId.trim().toLowerCase() : null;
    if (this.isModelLoading || !this.currentRoot) return;
    const speciesChanged = prevSpecies !== this.currentSpeciesId || this.lastFramedSpeciesId !== this.currentSpeciesId;
    const earsTraitId = this.currentAvatar ? (resolveEffectiveTraits(this.currentAvatar.traits, this.runtimeOverlays).traits.ears ?? this.currentAvatar.traits.ears ?? null) : null;
    applyMorphStateToRoot({ root: this.currentRoot, morph, speciesId: this.currentSpeciesId, earsTraitId, faceTriangle: this.currentAvatar?.creator_style?.faceTriangle, suppressBodyHeight: this.loadedModelIsFirstPartyMaster }); this.solavisLook.syncVisibility();
    this.modularTraitsRuntime.syncMorphState(morph, this.currentSpeciesId, this.currentAvatar?.creator_style?.faceTriangle); this.piercingRuntime.update();
    if (this.loadedModelIsFirstPartyMaster && this.currentAvatar) this.applyCreatorStyle(this.currentAvatar); this.syncModelContainerScale();
    if (speciesChanged && !this.inspectMode && !this.faceMappingAuthoringActive) {
      this.lastFramedSpeciesId = this.currentSpeciesId; this.lastCameraFrame = 'full';
      this.fitCamera();
    }
    this.solavisEngine.requestImmediateFrame();
  }

  private fitCamera(): void {
    if (!this.currentRoot) return;
    this.lastFramedScaleY = this.modelContainer.scale.y; this.cameraTween = null;
    fitFullBodyCamera(this.modelContainer, this.camera, this.controls);
  }

  private fitPortraitCamera(): void {
    if (!this.currentRoot) return;
    fitRegionCamera(this.modelContainer, this.camera, this.controls, {
      bandMin: 0.45, bandMax: 1, heightScale: 0.72, preferBone: this.headBone, boneYBias: -0.18, minDistance: 0.85,
    });
  }

  private syncCharacterFaceAnchors(avatar: CharacterAvatarDto, force = false): void {
    const modelUrl = this.faceAnchorsModelUrl;
    if (!modelUrl) return;
    const override = avatar.face_anchors ?? null;
    if (!force && override === this.faceAnchorsOverrideSource) return;
    this.faceAnchorsOverrideSource = override;
    const token = ++this.faceAnchorManifestLoadToken;
    void fetchFaceAnchorsManifestForModel({
      modelUrl,
      characterOverride: override,
      isCurrent: () => token === this.faceAnchorManifestLoadToken,
      onBind: (manifest) => { this.liveActCharacterFaceDebug.bindManifest(manifest); this.piercingRuntime.setFaceAnchorsManifest(manifest); },
    });
  }

  private bindHumanoidBones(vrm: VRM | undefined, rigAnalysis: AvatarRigAnalysisResult | undefined): void {
    const bones = resolveHumanoidBones(this.currentRoot, vrm, rigAnalysis);
    const head = bones.headBone;
    this.headBone = head;
    this.leftFootBone = bones.leftFootBone;
    this.rightFootBone = bones.rightFootBone;
    if (head) this.headRestQuaternion.copy(head.quaternion);
  }

  private rebuildLiveActAvatarOutput(): void {
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = this.currentRoot
      ? createLiveActAvatarOutput({
          root: this.currentRoot,
          vrm: this.currentVrm,
          headBone: this.headBone,
          headRestQuaternion: this.headRestQuaternion,
          headScratchEuler: this.headScratchEuler,
          headScratchQuaternion: this.headScratchQuaternion,
        })
      : null;
  }

  private removeCurrentModel(): void {
    this.animationRuntime.stopAll();
    this.idlePoseRuntime.unbind();
    this.clothPhysics.unbind();
    this.modularTraitsRuntime.unbind(); this.piercingRuntime.unbind();
    this.secondaryMotion.unbind();
    if (this.currentRoot) this.solavisLook.detachModel(this.currentRoot);
    this.creatorShaderRuntime.unbind();
    this.cameraTween = null;
    this.facialRuntime.resetToNeutral();
    this.liveActRigDebug.bindModelRoot(null);
    this.faceAnchorManifestLoadToken += 1;
    this.faceAnchorsModelUrl = null;
    this.faceAnchorsOverrideSource = null;
    this.liveActCharacterFaceDebug.bindModelRoot(null);
    this.liveActCharacterFaceDebug.bindManifest(null);
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = null;
    this.headBone = this.leftFootBone = this.rightFootBone = null;
    this.materialStyleSnapshots = [];
    this.cc03MaterialSnapshots.clear();
    this.hasNativeHeightMorph = this.hasNativeBuildMorph = this.loadedModelIsFirstPartyMaster = false;
    this.pendingMorph = null;
    this.currentSpeciesId = this.lastFramedSpeciesId = null;
    this.lastRigAnalysis = undefined;
    this.onRigAnalysis?.(null);
    this.rigidEquipmentRuntime.bindAvatar(null, null);
    this.skinnedWearableRuntime.bindAvatar(null, null);
    if (!this.currentRoot) return;
    this.modelContainer.remove(this.currentRoot);
    VRMUtils.deepDispose(this.currentRoot);
    this.currentRoot = undefined;
    this.currentVrm = undefined;
    this.modelContainer.scale.set(1, 1, 1);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadVersion += 1;
    this.loadAbortController?.abort();
    this.loadAbortController = null;
    this.renderer.setAnimationLoop(null);
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();
    this.animationRuntime.dispose();
    this.idlePoseRuntime.dispose();
    this.clothPhysics.dispose();
    this.modularTraitsRuntime.dispose(); this.piercingRuntime.dispose();
    this.creatorShaderRuntime.dispose();
    this.facialRuntime.dispose();
    this.rigidEquipmentRuntime.dispose();
    this.skinnedWearableRuntime.dispose();
    this.liveActAvatarOutput?.dispose();
    this.liveActAvatarOutput = null;
    this.liveActRigDebug.dispose();
    this.liveActCharacterFaceDebug.dispose();
    this.traitLifecycle.dispose();
    this.runtimeOverlays = [];
    this.headBone = null;
    this.removeCurrentModel();
    this.detachContextLoss();
    this.secondaryMotion.dispose(); this.solavisLook.dispose();
    this.postFx.dispose();
    this.iblManager.dispose(this.scene);
    disposeStudioSceneResources(this.scene, this.styleLights);
    this.solavisEngine.dispose({ forceContextLoss: true });
  }
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:23

```ts
export function emptyLookApplyResult(
  profileId: string | null,
  version: number | null,
  executionMode: LookExecutionMode | null,
): LookRuntimeApplyResult {
  return {
    status: 'unsupported',
    providerId: 'none',
    profileId,
    version,
    executionMode,
    capabilities: [],
    noticeDe: 'Kein Avatar geladen.',
  };
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:39

```ts
export function restorePbrNeutralLookHelper(args: {
  lookRuntime: LookRuntime;
  root: THREE.Object3D;
  scene: THREE.Scene;
  styleLights: MtoonStyleLights;
  materialSnapshots: MaterialStyleSnapshot[];
  postFx?: LookPostFxController | null;
  isImportModel: boolean;
}): LookRuntimeApplyResult {
  return args.lookRuntime.restorePbrNeutral({
    root: args.root,
    scene: args.scene,
    styleLights: args.styleLights,
    materialSnapshots: args.materialSnapshots,
    postFx: args.postFx ?? null,
    isImportModel: args.isImportModel,
    colors: {},
  });
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:59

```ts
export function applyFaceTrackingDriveHelper(args: {
  drive: FaceTrackingDrive;
  headBone: THREE.Object3D | null;
  headRestQuaternion: THREE.Quaternion;
  headScratchEuler: THREE.Euler;
  headScratchQuaternion: THREE.Quaternion;
  vrm: VRM | undefined;
  eyeLookTarget: THREE.Vector3;
  facialRuntime: AvatarFacialRuntime;
}): void {
  if (args.headBone) {
    args.headScratchEuler.set(args.drive.head.pitch, args.drive.head.yaw, args.drive.head.roll, 'YXZ');
    args.headScratchQuaternion.setFromEuler(args.headScratchEuler);
    args.headBone.quaternion.copy(args.headRestQuaternion).multiply(args.headScratchQuaternion);
  }
  if (args.vrm?.lookAt) {
    args.eyeLookTarget.set(args.drive.eyeLookX * 0.35, 1.55 + args.drive.eyeLookY * 0.2, 1.2);
    args.vrm.lookAt.lookAt(args.eyeLookTarget);
  }
  const batch: Partial<Record<FacialCanonicalKey, number>> = {};
  for (const [key, weight] of Object.entries(args.drive.facialWeights)) {
    batch[key as FacialCanonicalKey] = weight ?? 0;
  }
  args.facialRuntime.applyWeightsBatch(batch);
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:85

```ts
export function applyStudioCameraFrameHelper(args: {
  frame: AvatarCameraFrameId;
  modelContainer: THREE.Object3D;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  headBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
  fitFull: () => void;
  fitPortrait: () => void;
}): void {
  if (args.frame === 'full') return args.fitFull();
  if (args.frame === 'portrait') return args.fitPortrait();
  if (args.frame === 'face') {
    fitRegionCamera(args.modelContainer, args.camera, args.controls, {
      bandMin: 0.78,
      bandMax: 1,
      heightScale: 0.70,
      preferBone: args.headBone,
      boneYBias: 0.01,
    });
    return;
  }
  fitRegionCamera(args.modelContainer, args.camera, args.controls, {
    bandMin: 0,
    bandMax: 0.18,
    heightScale: 0.5,
    preferBone: args.leftFootBone ?? args.rightFootBone,
    boneYBias: 0.06,
  });
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:117

```ts
export function stepCameraTween(args: {
  tween: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  delta: number;
  prefersReducedMotion: boolean;
}): { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null {
  if (!args.tween) return null;
  const lerpAlpha = args.prefersReducedMotion ? 1 : 1 - Math.exp(-6.5 * args.delta);
  args.camera.position.lerp(args.tween.targetPos, lerpAlpha);
  args.controls.target.lerp(args.tween.targetLook, lerpAlpha);
  if (
    args.camera.position.distanceTo(args.tween.targetPos) < 0.008 &&
    args.controls.target.distanceTo(args.tween.targetLook) < 0.008
  ) {
    args.camera.position.copy(args.tween.targetPos);
    args.controls.target.copy(args.tween.targetLook);
    return null;
  }
  return args.tween;
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:139

```ts
export function withPreservedPortraitCamera<T>(args: {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  fitPortrait: () => void;
  render: () => void;
  capture: () => T;
}): T {
  const prevTarget = args.controls.target.clone();
  const prevPosition = args.camera.position.clone();
  const prevNear = args.camera.near;
  const prevFar = args.camera.far;
  const prevMinDistance = args.controls.minDistance;
  try {
    args.controls.minDistance = 0.2;
    args.fitPortrait();
    return args.capture();
  } finally {
    args.controls.minDistance = prevMinDistance;
    args.controls.target.copy(prevTarget);
    args.camera.position.copy(prevPosition);
    args.camera.near = prevNear;
    args.camera.far = prevFar;
    args.camera.updateProjectionMatrix();
    args.controls.update();
    args.render();
  }
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:167

```ts
export function disposeStudioSceneResources(
  scene: THREE.Scene,
  styleLights: MtoonStyleLights,
): void {
  scene.environment = null;
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of materialsOf(object)) {
      if (object.name === 'studio-contact-shadow' && 'map' in material) {
        const tex = (material as THREE.MeshBasicMaterial).map;
        tex?.dispose();
      }
      material.dispose();
    }
  });
  styleLights.hemisphere.dispose();
  styleLights.key.dispose();
  styleLights.fill.dispose();
  styleLights.rim.dispose();
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:189

```ts
export function isLookApplySupported(result: LookRuntimeApplyResult): boolean {
  return result.status === 'applied' || result.status === 'partial';
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:193

```ts
export function renderStudioFrame(args: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  postFx: CharacterStudioPostFx;
  mode: AvatarLightingModeId;
  prefersReducedMotion: boolean;
  qualityAllowsPostFx?: boolean;
  look?: CharacterStudioSolavisLookController;
}): void {
  const el = args.renderer.domElement;
  const dpr = Math.max(1, args.renderer.getPixelRatio());
  args.postFx.sync({
    camera: args.camera,
    mode: args.mode,
    prefersReducedMotion: args.prefersReducedMotion,
    qualityAllowsPostFx: args.qualityAllowsPostFx,
    width: el.clientWidth > 0 ? el.clientWidth : Math.floor((el.width || 0) / dpr),
    height: el.clientHeight > 0 ? el.clientHeight : Math.floor((el.height || 0) / dpr),
  });
  if (!args.postFx.render()) {
    args.renderer.render(args.scene, args.camera);
  }
  args.look?.recordFrame(args.renderer.info, args.postFx.getActiveSamples());
}
```

### src/infrastructure/character/avatar/character-studio-scene-ops.ts:219

```ts
export function attachStudioContextLossHandlers(args: {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  iblManager: StudioEnvironmentIblManager;
  postFx: CharacterStudioPostFx;
  getLightingMode: () => AvatarLightingModeId;
  onRestored: () => void;
}): () => void {
  const onLost = (e: Event) => {
    e.preventDefault();
    args.postFx.handleContextLost();
  };
  const onRestored = () => {
    args.postFx.handleContextRestored();
    args.iblManager.resetForContextRestore(args.scene);
    args.iblManager.apply(args.scene, args.getLightingMode());
    args.onRestored();
  };
  args.canvas.addEventListener('webglcontextlost', onLost, false);
  args.canvas.addEventListener('webglcontextrestored', onRestored, false);
  return () => {
    args.canvas.removeEventListener('webglcontextlost', onLost, false);
    args.canvas.removeEventListener('webglcontextrestored', onRestored, false);
  };
}
```

### src/infrastructure/character/avatar/character-studio-solavis-actors.ts:26

```ts
export interface CharacterStudioSolavisActorsSnapshot {
  readonly quality: SolavisQualityTier;
  readonly lodTier: SolavisCharacterLodTier;
  readonly secondaryMotionEnabled: boolean;
  readonly jawOpen: number;
  readonly lipSyncSource: 'webcam' | 'audio' | 'none';
  readonly gazeActive: boolean;
  readonly vfx: SolavisVfxPoolSnapshot;
}
```

### src/infrastructure/character/avatar/character-studio-solavis-actors.ts:36

```ts
export class CharacterStudioSolavisActorsBridge {
  private readonly secondaryMotion = new AvatarSecondaryMotionRuntime();
  private readonly actorRig: SolavisActorRigController;
  private readonly lodManager = new SolavisCharacterLodManager();
  private readonly vfxPool = new SolavisVfxPool({ quality: 'high', prefersReducedMotion: false });
  private readonly boundRoots = new Set<THREE.Object3D>();
  private lastQuality: SolavisQualityTier = 'high';
  private lastLodTier: SolavisCharacterLodTier = 'LOD0';
  private lastAppliedLodTier: SolavisCharacterLodTier | null = null;
  private lastDistanceM = 2;
  private lastGazeTarget: SolavisGazeTarget | null = null;
  private lastAudioLevel = 0;
  private lastSecondaryEnabled = true;
  private lastJawOpen = 0;
  private lastLipSyncSource: 'webcam' | 'audio' | 'none' = 'none';
  private lastGazeActive = false;
  private disposed = false;

  constructor(actorId = 'studio-avatar', kind: SolavisActorKind = 'pc') {
    this.actorRig = new SolavisActorRigController(actorId, kind);
  }

  attachVfxToScene(scene: THREE.Scene): void {
    if (this.disposed) return;
    this.vfxPool.attachToScene(scene);
  }

  registerSlot(root: THREE.Object3D, assetUrlOrName: string): void {
    if (this.disposed) return;
    this.boundRoots.add(root);
    this.secondaryMotion.registerSlot(root, assetUrlOrName);
    if (this.lastLodTier !== 'LOD0') {
      this.lodManager.applyLodToObject3D(root, this.lastLodTier);
    }
  }

  unregisterSlot(root: THREE.Object3D): void {
    if (this.disposed) return;
    this.secondaryMotion.unregisterSlot(root);
    this.lodManager.restoreObject3D(root);
    this.boundRoots.delete(root);
  }

  setSocialGazeTarget(target: SolavisGazeTarget | null): void {
    this.lastGazeTarget = target;
  }

  setAudioLipSyncLevel(level: number): void {
    this.lastAudioLevel = Number.isFinite(level) ? level : 0;
  }

  setLodDistance(distanceM: number): void {
    if (Number.isFinite(distanceM)) this.lastDistanceM = Math.max(0, distanceM);
  }

  triggerCoreOutcomeVfx(outcome: SolavisCoreOutcomeEvent): number {
    if (this.disposed) return 0;
    return this.vfxPool.spawnFromCoreOutcome(outcome);
  }

  update(
    delta: number,
    quality: SolavisQualityTier,
    prefersReducedMotion: boolean,
    orbitAzimuthRad: number,
    vrm?: VRM,
    liveActWebcamActive = false,
  ): void {
    if (this.disposed) return;
    this.lastQuality = quality;
    const secondaryEnabled = resolveSolavisSecondaryMotionEnabled(quality, prefersReducedMotion);
    this.lastSecondaryEnabled = secondaryEnabled;
    this.secondaryMotion.update(delta, !secondaryEnabled, orbitAzimuthRad);

    const assignment = this.lodManager.evaluateAll(
      [
        {
          actorId: this.actorRig.actorId,
          kind: this.actorRig.kind,
          distanceM: this.lastDistanceM,
          isSpeaker: this.lastAudioLevel > 0.08,
          isFocused: true,
        },
      ],
      quality,
    )[0];
    if (assignment) {
      this.lastLodTier = assignment.tier;
      if (this.lastAppliedLodTier !== assignment.tier) {
        this.lastAppliedLodTier = assignment.tier;
        for (const root of this.boundRoots) {
          if (assignment.tier !== 'LOD0') {
            this.lodManager.applyLodToObject3D(root, assignment.tier);
          } else {
            this.lodManager.restoreObject3D(root);
          }
        }
      }
    }

    const prevJawOpen = this.lastJawOpen;
    const frame = this.actorRig.step({
      dtSec: delta,
      selfWorldPos: { x: 0, y: 1.5, z: 0 },
      gazeTarget: this.lastGazeTarget,
      audioLevel: this.lastAudioLevel,
      liveActWebcamActive,
      quality,
      prefersReducedMotion,
    });
    this.lastJawOpen = frame.jawOpen;
    this.lastLipSyncSource = frame.lipSyncSource;
    this.lastGazeActive = frame.gaze.active;

    if (
      assignment?.updateArkitPerFrame &&
      (this.lastGazeTarget !== null || this.lastAudioLevel > 0 || frame.jawOpen > 0 || prevJawOpen > 0)
    ) {
      this.actorRig.applyToVrm(vrm, frame);
    }

    this.vfxPool.setMode(quality, prefersReducedMotion);
    this.vfxPool.step(delta);
  }

  getSnapshot(): CharacterStudioSolavisActorsSnapshot {
    return {
      quality: this.lastQuality,
      lodTier: this.lastLodTier,
      secondaryMotionEnabled: this.lastSecondaryEnabled,
      jawOpen: this.lastJawOpen,
      lipSyncSource: this.lastLipSyncSource,
      gazeActive: this.lastGazeActive,
      vfx: this.vfxPool.snapshot(),
    };
  }

  unbind(): void {
    for (const root of this.boundRoots) {
      this.lodManager.restoreObject3D(root);
    }
    this.boundRoots.clear();
    this.lastAppliedLodTier = null;
    this.secondaryMotion.unbind();
    this.actorRig.reset();
    this.vfxPool.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.boundRoots.clear();
    this.lastAppliedLodTier = null;
    this.secondaryMotion.dispose();
    this.lodManager.dispose();
    this.vfxPool.dispose();
  }
}
```

### src/infrastructure/character/avatar/character-studio-solavis-look.ts:27

```ts
export interface CharacterStudioSolavisLookState {
  readonly mode: SolavisSoftToonMode;
  readonly lightingMood: SolavisSoftToonLightingMood;
  readonly outlineEnabled: boolean;
  readonly outlineStats: SolavisOutlineStats;
  readonly softToonMeshCount: number;
}
```

### src/infrastructure/character/avatar/character-studio-solavis-look.ts:106

```ts
export class CharacterStudioSolavisLookController {
  private readonly outline: SolavisSilhouetteOutlineController;
  private readonly telemetry = new SolavisFrameTelemetry(60);
  private readonly trackedRoots = new Set<THREE.Object3D>();
  private mode: SolavisSoftToonMode = 'pbr';
  private mood: SolavisSoftToonLightingMood = 'daylight';
  private qualityTier: SolavisQualityTier = 'high';
  private outlineEnabled = false;
  private captureSuspended = false;
  private lastFrameTimestampMs = 0;
  private disposed = false;

  constructor(initialQualityTier: SolavisQualityTier = 'high') {
    this.qualityTier = initialQualityTier;
    this.outline = new SolavisSilhouetteOutlineController({
      ...DEFAULT_OUTLINE_OPTIONS,
      qualityTier: initialQualityTier,
      enabled: true,
    });
  }

  private applySoftToonToSubtree(root: THREE.Object3D): number {
    const mode = this.mode;
    const mood = this.mood;
    const skinTuning = skinOverridesForMood(mood);
    let touched = 0;
    const seen = new Set<THREE.Material>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || seen.has(mat)) continue;
        seen.add(mat);
        const surfaceKind = classifySurfaceKind(obj.name ?? '', mat);
        if (!surfaceKind || surfaceKind === 'hair') continue;
        if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshPhysicalMaterial)) {
          continue;
        }
        const extra = surfaceKind === 'skin' ? skinTuning : {};
        const res = applySolavisSoftToonShading(mat, {
          mode,
          lightingMood: mood,
          surfaceKind,
          ...extra,
        });
        touched += res.length;
      }
    });

    return touched;
  }

  attachModel(
    root: THREE.Object3D,
    options: {
      readonly enabled: boolean;
      readonly lightingMode: AvatarLightingModeId;
      readonly qualityTier: SolavisQualityTier;
    },
  ): void {
    if (this.disposed) return;
    this.mode = options.enabled ? 'soft-toon' : 'pbr';
    this.mood = toSolavisMood(options.lightingMode);
    this.qualityTier = options.qualityTier;
    this.outlineEnabled = options.enabled;
    this.trackedRoots.add(root);
    this.applySoftToonToSubtree(root);
    this.outline.attach(root, {
      ...DEFAULT_OUTLINE_OPTIONS,
      enabled: this.outlineEnabled,
      qualityTier: this.qualityTier,
    });
    this.syncVisibility();
  }

  attachSlot(
    slotRoot: THREE.Object3D,
    options: {
      readonly enabled: boolean;
      readonly lightingMode: AvatarLightingModeId;
      readonly qualityTier: SolavisQualityTier;
    },
  ): void {
    if (this.disposed) return;
    this.mode = options.enabled ? 'soft-toon' : 'pbr';
    this.mood = toSolavisMood(options.lightingMode);
    this.qualityTier = options.qualityTier;
    this.outlineEnabled = options.enabled;
    this.trackedRoots.add(slotRoot);
    this.applySoftToonToSubtree(slotRoot);
    this.outline.attach(slotRoot, {
      ...DEFAULT_OUTLINE_OPTIONS,
      enabled: this.outlineEnabled,
      qualityTier: this.qualityTier,
    });
    this.syncVisibility();
  }

  detachSlot(slotRoot: THREE.Object3D): void {
    if (this.disposed) return;
    this.outline.detach(slotRoot);
    disposeSolavisSoftToonShading(slotRoot);
    this.trackedRoots.delete(slotRoot);
  }

  detachModel(root: THREE.Object3D): void {
    if (this.disposed) return;
    this.outline.detach(root);
    disposeSolavisSoftToonShading(root);
    this.trackedRoots.delete(root);
  }

  syncModeAndLighting(options: {
    readonly enabled: boolean;
    readonly lightingMode: AvatarLightingModeId;
    readonly qualityTier: SolavisQualityTier;
  }): void {
    if (this.disposed) return;
    this.mode = options.enabled ? 'soft-toon' : 'pbr';
    this.mood = toSolavisMood(options.lightingMode);
    this.qualityTier = options.qualityTier;
    this.outlineEnabled = options.enabled;
    const skinTuning = skinOverridesForMood(this.mood);

    for (const root of this.trackedRoots) {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const surfaceKind = classifySurfaceKind(obj.name ?? '', mat);
          if (!surfaceKind || surfaceKind === 'hair') continue;
          updateSolavisSoftToonShading(mat, {
            mode: this.mode,
            lightingMood: this.mood,
            ...(surfaceKind === 'skin' ? skinTuning : {}),
          });
        }
      });
    }

    this.outline.update({
      ...DEFAULT_OUTLINE_OPTIONS,
      enabled: this.outlineEnabled,
      qualityTier: this.qualityTier,
    });
    this.syncVisibility();
  }

  /** Temporarily hide outline hulls during base-face capture without changing user toggle. */
  setCaptureSuspended(suspended: boolean): void {
    if (this.disposed || this.captureSuspended === suspended) return;
    this.captureSuspended = suspended;
    if (suspended) {
      for (const root of this.trackedRoots) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData?.solavisOutline === true) obj.visible = false;
        });
      }
      return;
    }
    this.syncVisibility();
  }

  /** Hide outline hulls whose source mesh or ancestor group is hidden (underwear, tusks, outfits). */
  syncVisibility(): void {
    if (this.disposed) return;
    if (this.captureSuspended) {
      for (const root of this.trackedRoots) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData?.solavisOutline === true) obj.visible = false;
        });
      }
      return;
    }
    this.outline.update();
    if (!this.outlineEnabled || this.qualityTier === 'lite') return;
    for (const root of this.trackedRoots) {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.userData?.solavisOutline === true && obj.parent) {
          if (!isObjectEffectivelyVisible(obj.parent)) {
            obj.visible = false;
          }
        }
      });
    }
  }

  recordFrame(
    rendererInfo: THREE.WebGLInfo | null | undefined,
    activeSamples: number,
  ): void {
    if (this.disposed) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtMs = this.lastFrameTimestampMs > 0 ? now - this.lastFrameTimestampMs : 16.67;
    this.lastFrameTimestampMs = now;
    this.telemetry.recordFrame({
      frameTimeMs: dtMs > 0 && dtMs < 5000 ? dtMs : 16.67,
      rendererInfo,
      activeSamples,
    });
  }

  getTelemetrySnapshot(): SolavisFrameTelemetrySnapshot {
    return this.telemetry.snapshot();
  }

  getState(): CharacterStudioSolavisLookState {
    let softToonMeshCount = 0;
    for (const root of this.trackedRoots) {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats.some((m) => (m?.userData as { solavisSoftToon?: unknown } | undefined)?.solavisSoftToon !== undefined)) {
          softToonMeshCount += 1;
        }
      });
    }
    return {
      mode: this.mode,
      lightingMood: this.mood,
      outlineEnabled: this.outlineEnabled,
      outlineStats: this.outline.getStats(),
      softToonMeshCount,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const root of Array.from(this.trackedRoots)) {
      this.outline.detach(root);
      disposeSolavisSoftToonShading(root);
    }
    this.trackedRoots.clear();
    this.outline.dispose();
    this.telemetry.reset();
  }
}
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:16

```ts
export type FaceAnchorEvaluationStatus = 'available' | 'unavailable';
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:18

```ts
export interface FaceAnchorWorldPositionV1 {
  readonly status: 'available';
  readonly anchorId: SagaTreeFaceAnchorId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:26

```ts
export interface FaceAnchorUnavailableV1 {
  readonly status: 'unavailable';
  readonly anchorId: SagaTreeFaceAnchorId;
}
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:31

```ts
export type FaceAnchorEvaluationV1 = FaceAnchorWorldPositionV1 | FaceAnchorUnavailableV1;
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:33

```ts
export interface FaceAnchorRuntimeSnapshotV1 {
  readonly evaluations: Readonly<Partial<Record<SagaTreeFaceAnchorId, FaceAnchorEvaluationV1>>>;
}
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:78

```ts
export function buildFaceAnchorNodeIndex(root: THREE.Object3D): ReadonlyMap<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>();
  root.traverse((object) => {
    if (isExcludedWearableOrOutline(object)) return;
    const name = object.name.trim();
    if (!name || map.has(name)) return;
    if (object instanceof THREE.Mesh) {
      map.set(name, object);
      return;
    }
    if (object instanceof THREE.Group && directMeshChildren(object).length > 0) {
      map.set(name, object);
    }
  });
  return map;
}
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:210

```ts
export function evaluateFaceAnchorWorldPosition(
  nodeIndex: ReadonlyMap<string, THREE.Object3D>,
  anchorId: SagaTreeFaceAnchorId,
  binding: SagaTreeFaceAnchorTriangleBinding,
  target?: THREE.Vector3,
): FaceAnchorEvaluationV1 {
  const validated = validateFaceAnchorTriangleBinding(binding, anchorId);
  if (!validated.ok) {
    return { status: 'unavailable', anchorId };
  }

  const resolved = resolveMeshForBinding(nodeIndex, binding);
  if (!resolved) {
    return { status: 'unavailable', anchorId };
  }

  const { mesh, primitiveIndex } = resolved;
  const geometry = mesh.geometry;
  if (!geometry) {
    return { status: 'unavailable', anchorId };
  }

  const indices = triangleVertexIndices(mesh, primitiveIndex, binding.triangleIndex);
  if (!indices) {
    return { status: 'unavailable', anchorId };
  }

  readDeformedVertex(mesh, indices[0], _vertex);
  readDeformedVertex(mesh, indices[1], _vertexB);
  readDeformedVertex(mesh, indices[2], _vertexC);

  const { u, v, w } = binding.barycentric;
  _world.copy(_vertex).multiplyScalar(u);
  _world.addScaledVector(_vertexB, v);
  _world.addScaledVector(_vertexC, w);

  mesh.localToWorld(_world);

  const out = target ?? new THREE.Vector3();
  out.copy(_world);

  return {
    status: 'available',
    anchorId,
    x: out.x,
    y: out.y,
    z: out.z,
  };
}
```

### src/infrastructure/character/avatar/face-anchor-runtime.ts:260

```ts
export function evaluateFaceAnchorsManifest(
  root: THREE.Object3D,
  manifest: SagaTreeFaceAnchorsManifestV1,
): FaceAnchorRuntimeSnapshotV1 {
  root.updateMatrixWorld(true);
  const nodeIndex = buildFaceAnchorNodeIndex(root);
  const evaluations: Partial<Record<SagaTreeFaceAnchorId, FaceAnchorEvaluationV1>> = {};

  for (const [id, binding] of Object.entries(manifest.anchors)) {
    if (!binding) continue;
    const anchorId = id as SagaTreeFaceAnchorId;
    evaluations[anchorId] = evaluateFaceAnchorWorldPosition(nodeIndex, anchorId, binding);
  }

  return { evaluations };
}
```

### src/infrastructure/character/avatar/face-mapping-auto-pipeline.ts:29

```ts
export interface FaceMappingAutoPipelineInput {
  readonly landmarks: readonly NormalizedLandmark2dLike[];
  readonly faceCount: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  /**
   * Ordered allowlisted hits for one canvas point (same path as Manual Mapping).
   * Prefer this over a single-hit raycast so Auto can surface-select.
   */
  readonly listRaycastCandidates: (
    canvasX: number,
    canvasY: number,
  ) => readonly FaceMappingRaycastCandidateV1[];
  /** Optional presence score 0..1 (defaults from landmark availability). */
  readonly presenceConfidence?: number;
  /** Optional world-space face width for depth gate (when known). */
  readonly faceWidthWorld?: number | null;
}
```

### src/infrastructure/character/avatar/face-mapping-auto-pipeline.ts:101

```ts
export function runFaceMappingAutoPipeline(
  input: FaceMappingAutoPipelineInput,
): FaceMappingAutoSessionResultV1 {
  const { faceCount, canvasWidth, canvasHeight, listRaycastCandidates } = input;

  if (faceCount === 0) {
    return {
      contractVersion: FACE_MAPPING_AUTO_CONTRACT_VERSION,
      status: 'no_face',
      faceCount: 0,
      messageDe: messageForStatus('no_face', 0),
      anchors: [],
      mapVersion: MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_VERSION,
    };
  }

  if (faceCount > 1) {
    return {
      contractVersion: FACE_MAPPING_AUTO_CONTRACT_VERSION,
      status: 'multi_face',
      faceCount,
      messageDe: messageForStatus('multi_face', 0),
      anchors: [],
      mapVersion: MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_VERSION,
    };
  }

  if (!(canvasWidth > 0) || !(canvasHeight > 0) || input.landmarks.length === 0) {
    return {
      contractVersion: FACE_MAPPING_AUTO_CONTRACT_VERSION,
      status: 'failed',
      faceCount,
      messageDe: messageForStatus('failed', 0),
      anchors: [],
      mapVersion: MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_VERSION,
    };
  }

  const samples = resolveAllMediaPipeAnchorSamples(input.landmarks);
  const byId = new Map(samples.map((s) => [s.anchorId, s]));
  const leftOuter = byId.get('eyeLeftOuter');
  const rightOuter = byId.get('eyeRightOuter');
  let interocularPx: number | null = null;
  if (
    leftOuter?.available &&
    rightOuter?.available &&
    leftOuter.x != null &&
    rightOuter.x != null
  ) {
    interocularPx =
      Math.hypot(
        (leftOuter.x - rightOuter.x) * canvasWidth,
        (leftOuter.y - rightOuter.y) * canvasHeight,
      ) || null;
  }

  let faceWidthWorld = input.faceWidthWorld ?? null;
  if (
    faceWidthWorld == null &&
    leftOuter?.available &&
    rightOuter?.available
  ) {
    const lHits = listRaycastCandidates(
      leftOuter.x * canvasWidth,
      leftOuter.y * canvasHeight,
    );
    const rHits = listRaycastCandidates(
      rightOuter.x * canvasWidth,
      rightOuter.y * canvasHeight,
    );
    faceWidthWorld = computeFaceMappingFaceWidthWorld(
      lHits[0]?.worldPoint ?? null,
      rHits[0]?.worldPoint ?? null,
    );
  }

  const anchors: FaceMappingAutoAnchorResultV1[] = [];
  let mapped = 0;

  for (const sample of samples) {
    if (!sample.available) {
      anchors.push({
        anchorId: sample.anchorId,
        outcome: 'missing_landmark',
        binding: null,
        confidence: null,
        landmarkAvailability: sample.availability,
        screenX: null,
        screenY: null,
        meshNodeIdentity: null,
        laterality: sample.laterality,
      });
      continue;
    }

    if (sample.availability < 0.34) {
      anchors.push({
        anchorId: sample.anchorId,
        outcome: 'low_confidence',
        binding: null,
        confidence: sample.availability,
        landmarkAvailability: sample.availability,
        screenX: null,
        screenY: null,
        meshNodeIdentity: null,
        laterality: sample.laterality,
      });
      continue;
    }

    const screenX = sample.x * canvasWidth;
    const screenY = sample.y * canvasHeight;
    const confidence = sample.availability * (input.presenceConfidence ?? 1);
    const primaryCandidates = listRaycastCandidates(screenX, screenY);

    if (primaryCandidates.length === 0) {
      // Screen snap neighborhood before giving up as miss.
      const bias = faceMappingScreenSnapBiasForAnchor(sample.anchorId);
      const offsets = buildFaceMappingScreenSnapOffsets({
        bias,
        interocularPx,
      });
      let snapped: FaceMappingRaycastCandidateV1 | null = null;
      let snapEvidence: FaceMappingAutoSurfaceSelectionEvidenceV1 | null = null;
      for (const off of offsets) {
        const sx = screenX + off.dx;
        const sy = screenY + off.dy;
        if (sx < 0 || sy < 0 || sx > canvasWidth || sy > canvasHeight) continue;
        const cands = listRaycastCandidates(sx, sy);
        const attempt = trySelectFromCandidates(
          cands,
          sample.anchorId,
          faceWidthWorld,
        );
        if (attempt.candidate) {
          const snapDistancePx = Math.hypot(off.dx, off.dy);
          snapped = attempt.candidate;
          snapEvidence = {
            ...attempt.evidence,
            strategy: 'screen_snap',
            originalScreenX: screenX,
            originalScreenY: screenY,
            resolvedScreenX: sx,
            resolvedScreenY: sy,
            snapDistancePx,
            normalizedSnapDistance:
              interocularPx != null && interocularPx > 1e-6
                ? snapDistancePx / interocularPx
                : null,
            selectedSurface: attempt.candidate.nodeIdentity,
          };
          break;
        }
      }

      if (snapped && snapEvidence) {
        mapped += 1;
        anchors.push({
          anchorId: sample.anchorId,
          outcome: 'mapped',
          binding: snapped.binding,
          confidence,
          landmarkAvailability: sample.availability,
          screenX: snapEvidence.resolvedScreenX,
          screenY: snapEvidence.resolvedScreenY,
          meshNodeIdentity: snapped.nodeIdentity,
          laterality: sample.laterality,
          surfaceSelection: snapEvidence,
        });
        continue;
      }

      anchors.push({
        anchorId: sample.anchorId,
        outcome: 'raycast_miss',
        binding: null,
        confidence,
        landmarkAvailability: sample.availability,
        screenX,
        screenY,
        meshNodeIdentity: null,
        laterality: sample.laterality,
        surfaceSelection: {
          strategy: 'raycast_miss',
          originalScreenX: screenX,
          originalScreenY: screenY,
          resolvedScreenX: null,
          resolvedScreenY: null,
          snapDistancePx: null,
          normalizedSnapDistance: null,
          maxDepthDelta: null,
          selectedSurface: null,
          candidates: [],
        },
      });
      continue;
    }

    const primary = trySelectFromCandidates(
      primaryCandidates,
      sample.anchorId,
      faceWidthWorld,
    );
    const primaryEvidence: FaceMappingAutoSurfaceSelectionEvidenceV1 = {
      ...primary.evidence,
      originalScreenX: screenX,
      originalScreenY: screenY,
      resolvedScreenX: primary.candidate ? screenX : null,
      resolvedScreenY: primary.candidate ? screenY : null,
    };

    if (primary.candidate) {
      mapped += 1;
      anchors.push({
        anchorId: sample.anchorId,
        outcome: 'mapped',
        binding: primary.candidate.binding,
        confidence,
        landmarkAvailability: sample.availability,
        screenX,
        screenY,
        meshNodeIdentity: primary.candidate.nodeIdentity,
        laterality: sample.laterality,
        surfaceSelection: primaryEvidence,
      });
      continue;
    }

    // Same-ray had no depth-gated allowed hit → local semantic screen snap.
    const bias = faceMappingScreenSnapBiasForAnchor(sample.anchorId);
    const offsets = buildFaceMappingScreenSnapOffsets({
      bias,
      interocularPx,
    });
    let snapped: FaceMappingRaycastCandidateV1 | null = null;
    let snapEvidence: FaceMappingAutoSurfaceSelectionEvidenceV1 | null = null;
    for (const off of offsets) {
      const sx = screenX + off.dx;
      const sy = screenY + off.dy;
      if (sx < 0 || sy < 0 || sx > canvasWidth || sy > canvasHeight) continue;
      const cands = listRaycastCandidates(sx, sy);
      const attempt = trySelectFromCandidates(
        cands,
        sample.anchorId,
        faceWidthWorld,
      );
      if (attempt.candidate) {
        const snapDistancePx = Math.hypot(off.dx, off.dy);
        snapped = attempt.candidate;
        snapEvidence = {
          ...attempt.evidence,
          strategy: 'screen_snap',
          originalScreenX: screenX,
          originalScreenY: screenY,
          resolvedScreenX: sx,
          resolvedScreenY: sy,
          snapDistancePx,
          normalizedSnapDistance:
            interocularPx != null && interocularPx > 1e-6
              ? snapDistancePx / interocularPx
              : null,
          selectedSurface: attempt.candidate.nodeIdentity,
        };
        break;
      }
    }

    if (snapped && snapEvidence) {
      mapped += 1;
      anchors.push({
        anchorId: sample.anchorId,
        outcome: 'mapped',
        binding: snapped.binding,
        confidence,
        landmarkAvailability: sample.availability,
        screenX: snapEvidence.resolvedScreenX,
        screenY: snapEvidence.resolvedScreenY,
        meshNodeIdentity: snapped.nodeIdentity,
        laterality: sample.laterality,
        surfaceSelection: snapEvidence,
      });
      continue;
    }

    anchors.push({
      anchorId: sample.anchorId,
      outcome: 'surface_mismatch',
      binding: null,
      confidence,
      landmarkAvailability: sample.availability,
      screenX,
      screenY,
      meshNodeIdentity: primaryCandidates[0]?.nodeIdentity ?? null,
      laterality: sample.laterality,
      surfaceSelection: primaryEvidence,
    });
  }

  const status = mapped === 21 ? 'proposed' : mapped > 0 ? 'incomplete' : 'incomplete';
  return {
    contractVersion: FACE_MAPPING_AUTO_CONTRACT_VERSION,
    status,
    faceCount: 1,
    messageDe: messageForStatus(status, mapped),
    anchors,
    mapVersion: MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_VERSION,
  };
}
```

### src/infrastructure/character/avatar/face-mapping-base-face-capture-visibility.ts:14

```ts
export interface FaceMappingVisibilitySnapshotEntry {
  readonly object: THREE.Object3D;
  readonly visible: boolean;
}
```

### src/infrastructure/character/avatar/face-mapping-base-face-capture-visibility.ts:23

```ts
export function beginFaceMappingBaseFaceCaptureVisibility(params: {
  readonly hide: readonly THREE.Object3D[];
  readonly reveal: readonly THREE.Object3D[];
}): () => void {
  const saved: FaceMappingVisibilitySnapshotEntry[] = [];
  const seen = new Set<THREE.Object3D>();

  const remember = (object: THREE.Object3D): void => {
    if (seen.has(object)) return;
    seen.add(object);
    saved.push({ object, visible: object.visible });
  };

  for (const object of params.hide) {
    remember(object);
    object.visible = false;
  }
  for (const object of params.reveal) {
    remember(object);
    object.visible = true;
  }

  return () => {
    for (let i = saved.length - 1; i >= 0; i -= 1) {
      const entry = saved[i];
      if (!entry) continue;
      entry.object.visible = entry.visible;
    }
  };
}
```

### src/infrastructure/character/avatar/face-mapping-base-face-capture-visibility.ts:57

```ts
export function withFaceMappingBaseFaceCaptureVisibility<T>(
  params: {
    readonly hide: readonly THREE.Object3D[];
    readonly reveal: readonly THREE.Object3D[];
  },
  fn: () => T,
): T {
  const restore = beginFaceMappingBaseFaceCaptureVisibility(params);
  try {
    return fn();
  } finally {
    restore();
  }
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:47

```ts
export function isUnderFaceMappingExcludedAncestor(object: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = object;
  while (cur) {
    if (cur.userData?.sagatreeExcludeFaceMapping === true) return true;
    if (cur.userData?.isHelper === true) return true;
    if (isFaceMappingExcludedEquipmentAncestorName(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:58

```ts
export function isFaceMappingAllowlistedMesh(object: THREE.Object3D): object is THREE.Mesh {
  if (!(object instanceof THREE.Mesh)) return false;
  if (!object.visible) return false;
  if (!(object instanceof THREE.SkinnedMesh) && !(object instanceof THREE.Mesh)) return false;
  const name = object.name.trim();
  if (!name) return false;
  if (EXCLUDE_NAME_RE.test(name)) return false;
  if (isUnderFaceMappingExcludedAncestor(object)) return false;
  const geom = object.geometry;
  if (!(geom instanceof THREE.BufferGeometry)) return false;
  if (!geom.getAttribute('position')) return false;
  return true;
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:73

```ts
export function collectFaceMappingRaycastMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (isFaceMappingAllowlistedMesh(object)) meshes.push(object);
  });
  return meshes;
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:96

```ts
export function normalizeFaceMappingBarycentric(
  u: number,
  v: number,
  w: number,
): { u: number; v: number; w: number } {
  let uu = Number.isFinite(u) ? Math.max(0, u) : 0;
  let vv = Number.isFinite(v) ? Math.max(0, v) : 0;
  let ww = Number.isFinite(w) ? Math.max(0, w) : 0;
  const sum = uu + vv + ww;
  if (!(sum > 1e-8)) {
    return { u: 1 / 3, v: 1 / 3, w: 1 / 3 };
  }
  return { u: uu / sum, v: vv / sum, w: ww / sum };
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:111

```ts
export interface FaceMappingRaycastHitV1 {
  readonly binding: SagaTreeFaceAnchorTriangleBinding;
  readonly worldPoint: { readonly x: number; readonly y: number; readonly z: number };
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:117

```ts
export interface FaceMappingRaycastCandidateV1 extends FaceMappingRaycastHitV1 {
  readonly order: number;
  readonly distance: number;
  readonly nodeIdentity: string;
  readonly triangleIndex: number;
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:175

```ts
export function listFaceMappingRaycastCandidates(input: {
  camera: THREE.Camera;
  root: THREE.Object3D;
  canvasWidth: number;
  canvasHeight: number;
  canvasX: number;
  canvasY: number;
}): FaceMappingRaycastCandidateV1[] {
  const { camera, root, canvasWidth, canvasHeight, canvasX, canvasY } = input;
  if (canvasWidth <= 0 || canvasHeight <= 0) return [];

  _pointerNdc.x = (canvasX / canvasWidth) * 2 - 1;
  _pointerNdc.y = -(canvasY / canvasHeight) * 2 + 1;
  _raycaster.setFromCamera(_pointerNdc, camera);

  const meshes = collectFaceMappingRaycastMeshes(root);
  if (meshes.length === 0) return [];

  const hits = _raycaster.intersectObjects(meshes, false);
  const out: FaceMappingRaycastCandidateV1[] = [];
  for (let i = 0; i < hits.length; i += 1) {
    const candidate = hitToCandidate(hits[i]!, i);
    if (candidate) out.push(candidate);
  }
  return out;
}
```

### src/infrastructure/character/avatar/face-mapping-raycast.ts:206

```ts
export function raycastFaceMappingPointer(input: {
  camera: THREE.Camera;
  root: THREE.Object3D;
  canvasWidth: number;
  canvasHeight: number;
  canvasX: number;
  canvasY: number;
  /**
   * Optional Auto selector over ordered candidates.
   * Return the chosen candidate (or null to miss). Defaults to first hit.
   */
  selectCandidate?: (
    candidates: readonly FaceMappingRaycastCandidateV1[],
  ) => FaceMappingRaycastCandidateV1 | null;
}): FaceMappingRaycastHitV1 | null {
  const candidates = listFaceMappingRaycastCandidates(input);
  if (candidates.length === 0) return null;
  const selected = input.selectCandidate
    ? input.selectCandidate(candidates)
    : (candidates[0] ?? null);
  if (!selected) return null;
  return {
    binding: selected.binding,
    worldPoint: selected.worldPoint,
  };
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:20

```ts
export interface MtoonStyleLights {
  hemisphere: THREE.HemisphereLight;
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:57

```ts
export function detectHasMtoonMaterials(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((object) => {
    if (found || !(object instanceof THREE.Mesh)) return;
    for (const material of materialsOf(object)) {
      if (isMtoonMaterial(material)) found = true;
    }
  });
  return found;
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:86

```ts
export function createMtoonStyleLights(
  profile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1(),
): MtoonStyleLights {
  const light = profile.light;
  const hemisphere = new THREE.HemisphereLight(
    light.hemisphereSky,
    light.hemisphereGround,
    light.hemisphereIntensity,
  );
  const key = new THREE.DirectionalLight(light.keyColor, light.keyIntensity);
  key.position.set(...light.keyPosition);
  key.castShadow = true;
  configureCharacterShadowFrustum(key, light.shadowMapSize, light.shadowBias);

  const fill = new THREE.DirectionalLight(light.fillColor, light.fillIntensity);
  fill.position.set(...light.fillPosition);

  const rim = new THREE.DirectionalLight(light.rimColor, light.rimIntensity);
  rim.position.set(...light.rimPosition);

  return { hemisphere, key, fill, rim };
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:109

```ts
export function applyMtoonProfileToRenderer(
  renderer: THREE.WebGLRenderer,
  profile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1(),
  performancePreset: MtoonPerformancePreset = resolveMtoonPerformancePreset(),
  maxPixelRatioOverride?: number,
  shadowEnabledOverride?: boolean,
): void {
  const perf = profile.performance[performancePreset];
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = profile.light.exposure;
  renderer.shadowMap.enabled = shadowEnabledOverride ?? renderer.shadowMap.enabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dprCap =
    typeof maxPixelRatioOverride === 'number' && Number.isFinite(maxPixelRatioOverride)
      ? Math.min(perf.maxPixelRatio, maxPixelRatioOverride)
      : perf.maxPixelRatio;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Math.max(0.5, dprCap)));
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:129

```ts
export function applyMtoonProfileToScene(
  scene: THREE.Scene,
  lights: MtoonStyleLights,
  profile: SagaTreeMToonProfileV1 = createSagaTreeMToonProfileV1(),
  performancePreset: MtoonPerformancePreset = resolveMtoonPerformancePreset(),
  shadowMapSizeOverride?: number,
): void {
  const perf = profile.performance[performancePreset];
  const light = profile.light;
  scene.background = new THREE.Color(profile.background);
  scene.fog = new THREE.Fog(profile.background, profile.fogNear, profile.fogFar);

  lights.hemisphere.color.set(light.hemisphereSky);
  lights.hemisphere.groundColor.set(light.hemisphereGround);
  lights.hemisphere.intensity = light.hemisphereIntensity;

  lights.key.color.set(light.keyColor);
  lights.key.intensity = light.keyIntensity;
  lights.key.position.set(...light.keyPosition);
  const shadowSize =
    typeof shadowMapSizeOverride === 'number' && Number.isFinite(shadowMapSizeOverride)
      ? shadowMapSizeOverride
      : perf.shadowMapSize;
  configureCharacterShadowFrustum(lights.key, shadowSize, -0.0003);

  lights.fill.color.set(light.fillColor);
  lights.fill.intensity = light.fillIntensity * perf.rimIntensityScale;
  lights.fill.position.set(...light.fillPosition);

  lights.rim.color.set(light.rimColor);
  lights.rim.intensity = light.rimIntensity * perf.rimIntensityScale;
  lights.rim.position.set(...light.rimPosition);
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:268

```ts
export function applyMtoonProfileToModel(input: {
  root: THREE.Object3D;
  profile?: SagaTreeMToonProfileV1;
  performancePreset?: MtoonPerformancePreset;
  isImportModel?: boolean;
  colors?: { skin?: string; hair?: string; clothing?: string; eyes?: string };
}): MtoonStyleCompatibility {
  const profile = input.profile ?? createSagaTreeMToonProfileV1();
  const perfPreset =
    input.performancePreset ??
    resolveMtoonPerformancePreset({
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
    });
  const perf = profile.performance[perfPreset];
  const hasMtoon = detectHasMtoonMaterials(input.root);
  const compatibility = resolveMtoonRenderPath({
    hasMtoonMaterials: hasMtoon,
    isImportModel: input.isImportModel,
  });

  input.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const isCc03Mesh = isInsideCc03Subtree(object);
    for (const material of materialsOf(object)) {
      const matName = material.name ?? '';
      const isNonTintableDetail = NON_TINTABLE_FACIAL_MATERIAL_RE.test(matName);
      // Classify by material name first so `Body_Base Teeth/Lips/Tongue/Nails/Tusks`
      // never match `body` and get overwritten with skin tint.
      const classId =
        matName && isNonTintableDetail
          ? classifyMtoonMaterialClass(matName, profile)
          : classifyMtoonMaterialClass(matName || object.name, profile);
      let baseColor: string | undefined;
      if (isCc03Mesh) {
        // CC-03 modular assets ship bespoke authored multi-material PBR finishes
        // (e.g. petrol robe + gold trim, burgundy skirt, obsidian suit + cyan LEDs).
        // Preserve PBR color/roughness/metalness untouched; only adjust native MToon fields if present.
        if (!isMtoonMaterial(material)) continue;
        baseColor = undefined;
      } else if (isNonTintableDetail) {
        baseColor = undefined;
      } else if (classId === 'skin') {
        baseColor = !matName || isExactSkinMaterial(matName) ? input.colors?.skin : undefined;
      } else if (classId === 'hair') {
        baseColor = input.colors?.hair;
      } else if (classId === 'eyes') {
        baseColor = input.colors?.eyes;
      } else if (classId === 'cloth' || classId === 'leather') {
        baseColor = input.colors?.clothing;
      }
      applyMtoonClassToMaterial(material, classId, profile, perf, baseColor);
    }
  });

  return compatibility;
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:326

```ts
export function capturePortraitFromRenderer(renderer: THREE.WebGLRenderer): string {
  return renderer.domElement.toDataURL('image/png');
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:331

```ts
export interface MaterialStyleSnapshot {
  material: THREE.Material;
  color?: string;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: string;
  clearcoat?: number;
  clearcoatRoughness?: number;
  shadeColorFactor?: string;
  shadingToonyFactor?: number;
  shadingShiftFactor?: number;
  outlineWidthMode?: string;
  outlineWidthFactor?: number;
  outlineColorFactor?: string;
  parametricRimColorFactor?: string;
  parametricRimFresnelPowerFactor?: number;
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:356

```ts
export function captureMaterialStyleSnapshots(root: THREE.Object3D): MaterialStyleSnapshot[] {
  const snapshots: MaterialStyleSnapshot[] = [];
  const seen = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of materialsOf(object)) {
      if (seen.has(material)) continue;
      seen.add(material);
      const record = material as THREE.Material & {
        color?: THREE.Color;
        roughness?: number;
        metalness?: number;
        envMapIntensity?: number;
        sheen?: number;
        sheenRoughness?: number;
        sheenColor?: THREE.Color;
        clearcoat?: number;
        clearcoatRoughness?: number;
        shadeColorFactor?: THREE.Color;
        shadingToonyFactor?: number;
        shadingShiftFactor?: number;
        outlineWidthMode?: string;
        outlineWidthFactor?: number;
        outlineColorFactor?: THREE.Color;
        parametricRimColorFactor?: THREE.Color;
        parametricRimFresnelPowerFactor?: number;
      };
      snapshots.push({
        material,
        color: record.color instanceof THREE.Color ? `#${record.color.getHexString()}` : undefined,
        roughness: typeof record.roughness === 'number' ? record.roughness : undefined,
        metalness: typeof record.metalness === 'number' ? record.metalness : undefined,
        envMapIntensity:
          typeof record.envMapIntensity === 'number' ? record.envMapIntensity : undefined,
        sheen: typeof record.sheen === 'number' ? record.sheen : undefined,
        sheenRoughness:
          typeof record.sheenRoughness === 'number' ? record.sheenRoughness : undefined,
        sheenColor:
          record.sheenColor instanceof THREE.Color ? `#${record.sheenColor.getHexString()}` : undefined,
        clearcoat: typeof record.clearcoat === 'number' ? record.clearcoat : undefined,
        clearcoatRoughness:
          typeof record.clearcoatRoughness === 'number' ? record.clearcoatRoughness : undefined,
        shadeColorFactor:
          record.shadeColorFactor instanceof THREE.Color
            ? `#${record.shadeColorFactor.getHexString()}`
            : undefined,
        shadingToonyFactor:
          typeof record.shadingToonyFactor === 'number' ? record.shadingToonyFactor : undefined,
        shadingShiftFactor:
          typeof record.shadingShiftFactor === 'number' ? record.shadingShiftFactor : undefined,
        outlineWidthMode:
          typeof record.outlineWidthMode === 'string' ? record.outlineWidthMode : undefined,
        outlineWidthFactor:
          typeof record.outlineWidthFactor === 'number' ? record.outlineWidthFactor : undefined,
        outlineColorFactor:
          record.outlineColorFactor instanceof THREE.Color
            ? `#${record.outlineColorFactor.getHexString()}`
            : undefined,
        parametricRimColorFactor:
          record.parametricRimColorFactor instanceof THREE.Color
            ? `#${record.parametricRimColorFactor.getHexString()}`
            : undefined,
        parametricRimFresnelPowerFactor:
          typeof record.parametricRimFresnelPowerFactor === 'number'
            ? record.parametricRimFresnelPowerFactor
            : undefined,
      });
    }
  });
  return snapshots;
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:428

```ts
export function restoreMaterialStyleSnapshots(snapshots: readonly MaterialStyleSnapshot[]): void {
  for (const snap of snapshots) {
    const material = snap.material;
    if (!material) continue;
    const record = material as THREE.Material & {
      color?: THREE.Color;
      roughness?: number;
      metalness?: number;
      envMapIntensity?: number;
      sheen?: number;
      sheenRoughness?: number;
      sheenColor?: THREE.Color;
      clearcoat?: number;
      clearcoatRoughness?: number;
      shadeColorFactor?: THREE.Color;
      shadingToonyFactor?: number;
      shadingShiftFactor?: number;
      outlineWidthMode?: string;
      outlineWidthFactor?: number;
      outlineColorFactor?: THREE.Color;
      parametricRimColorFactor?: THREE.Color;
      parametricRimFresnelPowerFactor?: number;
      needsUpdate: boolean;
    };
    if (snap.color && record.color instanceof THREE.Color) record.color.set(snap.color);
    if (typeof snap.roughness === 'number' && typeof record.roughness === 'number') {
      record.roughness = snap.roughness;
    }
    if (typeof snap.metalness === 'number' && typeof record.metalness === 'number') {
      record.metalness = snap.metalness;
    }
    if (typeof snap.envMapIntensity === 'number' && typeof record.envMapIntensity === 'number') {
      record.envMapIntensity = snap.envMapIntensity;
    }
    if (typeof snap.sheen === 'number' && typeof record.sheen === 'number') {
      record.sheen = snap.sheen;
    }
    if (typeof snap.sheenRoughness === 'number' && typeof record.sheenRoughness === 'number') {
      record.sheenRoughness = snap.sheenRoughness;
    }
    if (snap.sheenColor && record.sheenColor instanceof THREE.Color) {
      record.sheenColor.set(snap.sheenColor);
    }
    if (typeof snap.clearcoat === 'number' && typeof record.clearcoat === 'number') {
      record.clearcoat = snap.clearcoat;
    }
    if (
      typeof snap.clearcoatRoughness === 'number' &&
      typeof record.clearcoatRoughness === 'number'
    ) {
      record.clearcoatRoughness = snap.clearcoatRoughness;
    }
    if (snap.shadeColorFactor && record.shadeColorFactor instanceof THREE.Color) {
      record.shadeColorFactor.set(snap.shadeColorFactor);
    }
    if (typeof snap.shadingToonyFactor === 'number' && typeof record.shadingToonyFactor === 'number') {
      record.shadingToonyFactor = snap.shadingToonyFactor;
    }
    if (typeof snap.shadingShiftFactor === 'number' && typeof record.shadingShiftFactor === 'number') {
      record.shadingShiftFactor = snap.shadingShiftFactor;
    }
    if (typeof snap.outlineWidthMode === 'string' && typeof record.outlineWidthMode === 'string') {
      record.outlineWidthMode = snap.outlineWidthMode;
    }
    if (typeof snap.outlineWidthFactor === 'number' && typeof record.outlineWidthFactor === 'number') {
      record.outlineWidthFactor = snap.outlineWidthFactor;
    }
    if (snap.outlineColorFactor && record.outlineColorFactor instanceof THREE.Color) {
      record.outlineColorFactor.set(snap.outlineColorFactor);
    }
    if (snap.parametricRimColorFactor && record.parametricRimColorFactor instanceof THREE.Color) {
      record.parametricRimColorFactor.set(snap.parametricRimColorFactor);
    }
    if (
      typeof snap.parametricRimFresnelPowerFactor === 'number' &&
      typeof record.parametricRimFresnelPowerFactor === 'number'
    ) {
      record.parametricRimFresnelPowerFactor = snap.parametricRimFresnelPowerFactor;
    }
    record.needsUpdate = true;
  }
}
```

### src/infrastructure/character/avatar/mtoon-style-applier.ts:512

```ts
export function applyNeutralPreviewLights(scene: THREE.Scene, lights: MtoonStyleLights): void {
  const bg = '#10141c';
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 16, 36);
  lights.hemisphere.color.set('#e8eef6');
  lights.hemisphere.groundColor.set('#1c222c');
  lights.hemisphere.intensity = 0.48;
  lights.key.color.set('#fff6ea');
  lights.key.intensity = 1.55;
  lights.key.position.set(2.0, 3.8, 2.6);
  lights.fill.color.set('#d5dde8');
  lights.fill.intensity = 0.55;
  lights.fill.position.set(-2.2, 2.0, 1.8);
  lights.rim.color.set('#c8d0dc');
  lights.rim.intensity = 0.75;
  lights.rim.position.set(-1.0, 2.6, -3.0);
}
```

### src/infrastructure/character/avatar/rig-analyzer.ts:56

```ts
export function analyzeAvatarRigFromObject3D(
  root: THREE.Object3D,
  options: { vrm?: VRM; claimedProviderSuccess?: boolean } = {},
): AvatarRigAnalysisResult {
  // claimedProviderSuccess is intentionally ignored (fail-closed against client/provider lies).
  void options.claimedProviderSuccess;

  const mappedBones: Partial<Record<SagaTreeHumanoidBoneId, string>> = {};
  const morphTargetNames = new Set<string>();
  const priorityMorphTargetNames = new Set<string>();
  let morphTargetsTruncated = false;
  let boneCount = 0;
  let nodeCount = 0;
  let hasSkinnedMesh = false;
  let truncated = false;

  root.traverse((object) => {
    if (truncated) return;
    nodeCount += 1;
    if (nodeCount > RIG_ANALYSIS_MAX_NODES) {
      truncated = true;
      return;
    }
    if (
      object instanceof THREE.Mesh &&
      object.morphTargetDictionary &&
      Array.isArray(object.morphTargetInfluences)
    ) {
      const dictionary = object.morphTargetDictionary;
      const influenceCount = object.morphTargetInfluences.length;
      for (const name of Object.keys(dictionary)) {
        const index = dictionary[name];
        if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= influenceCount) {
          continue;
        }
        if (isPriorityMorphTarget(name)) {
          if (priorityMorphTargetNames.size < RIG_ANALYSIS_MAX_PRIORITY_MORPH_TARGETS) {
            priorityMorphTargetNames.add(name);
          } else {
            morphTargetsTruncated = true;
          }
          continue;
        }
        if (morphTargetNames.size >= RIG_ANALYSIS_MAX_MORPH_TARGETS) {
          morphTargetsTruncated = true;
          continue;
        }
        morphTargetNames.add(name);
      }
    }
    if (object instanceof THREE.SkinnedMesh) {
      hasSkinnedMesh = true;
      const bones = object.skeleton?.bones ?? [];
      for (const bone of bones) {
        boneCount += 1;
        if (boneCount > RIG_ANALYSIS_MAX_BONES) {
          truncated = true;
          break;
        }
        const canonical = resolveCanonicalBoneId(bone.name);
        if (!canonical) continue;
        if (!mappedBones[canonical]) {
          mappedBones[canonical] = bone.name;
        }
      }
    }
    if (object instanceof THREE.Bone) {
      boneCount += 1;
      const canonical = resolveCanonicalBoneId(object.name);
      if (canonical && !mappedBones[canonical]) {
        mappedBones[canonical] = object.name;
      }
    }
  });

  const vrm = options.vrm;
  const hasVrmHumanoid = Boolean(vrm?.humanoid);
  if (vrm?.humanoid) {
    const humanoid = vrm.humanoid;
    const vrmMap: Array<[SagaTreeHumanoidBoneId, string]> = [
      ['hips', 'hips'],
      ['spine', 'spine'],
      ['chest', 'chest'],
      ['neck', 'neck'],
      ['head', 'head'],
      ['leftUpperArm', 'leftUpperArm'],
      ['leftLowerArm', 'leftLowerArm'],
      ['leftHand', 'leftHand'],
      ['rightUpperArm', 'rightUpperArm'],
      ['rightLowerArm', 'rightLowerArm'],
      ['rightHand', 'rightHand'],
      ['leftUpperLeg', 'leftUpperLeg'],
      ['leftLowerLeg', 'leftLowerLeg'],
      ['leftFoot', 'leftFoot'],
      ['rightUpperLeg', 'rightUpperLeg'],
      ['rightLowerLeg', 'rightLowerLeg'],
      ['rightFoot', 'rightFoot'],
    ];
    for (const [canonical, vrmBone] of vrmMap) {
      const node = humanoid.getNormalizedBoneNode(
        vrmBone as 'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'leftUpperArm' | 'leftLowerArm' | 'leftHand' | 'rightUpperArm' | 'rightLowerArm' | 'rightHand' | 'leftUpperLeg' | 'leftLowerLeg' | 'leftFoot' | 'rightUpperLeg' | 'rightLowerLeg' | 'rightFoot',
      );
      if (node && !mappedBones[canonical]) {
        mappedBones[canonical] = node.name || vrmBone;
        boneCount = Math.max(boneCount, 1);
      }
    }
  }

  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());
  const heightMeters = Math.max(size.y, 0.001);
  // Target ~1.7m adult; clamp extreme scales in capability layer.
  const scaleFactor = 1.7 / heightMeters;

  const capabilities = resolveAvatarRigCapabilities({
    boneCount,
    mappedBones,
    hasVrmHumanoid,
    hasSkinnedMesh,
    scaleFactor,
  });
  const limitations = [...capabilities.limitations];
  if (truncated) {
    limitations.push('Analyse abgebrochen (Knoten-/Knochen-Limit) — Ergebnis eingeschränkt.');
  }
  if (morphTargetsTruncated) {
    limitations.push(
      `Morph-Target-Liste gekürzt (Limit: ${RIG_ANALYSIS_MAX_MORPH_TARGETS} Nicht-SagaTree-Targets); SagaTree-Morphs blieben priorisiert erhalten.`,
    );
  }
  const finalCapabilities = { ...capabilities, limitations };

  const rig: SagaTreeHumanoidRigV1 = {
    contractVersion: RIG_CONTRACT_VERSION,
    bones: mappedBones,
    anchors: deriveAnchors(mappedBones),
    upAxis: 'y',
    forwardAxis: 'z',
    unit: 'meter',
    scaleFactor: Math.min(20, Math.max(0.05, scaleFactor)),
  };

  const status = summarizeRigAnalysisStatus(finalCapabilities);
  const message =
    status === 'ready'
      ? 'Rig-Analyse abgeschlossen.'
      : status === 'limited'
        ? 'Rig erkannt — einige Fähigkeiten sind eingeschränkt.'
        : status === 'analyzing'
          ? 'Rig-Analyse läuft …'
          : 'Rig-Analyse fehlgeschlagen.';

  const combinedMorphTargetNames = new Set<string>([
    ...priorityMorphTargetNames,
    ...morphTargetNames,
  ]);

  return {
    status,
    capabilities: finalCapabilities,
    rig,
    message,
    presentMorphTargetNames: [...combinedMorphTargetNames].sort(),
  };
}
```

### src/infrastructure/character/avatar/rig-bone-aliases.ts:11

```ts
export const BONE_ALIAS_TABLE: Readonly<Record<string, SagaTreeHumanoidBoneId>> = {
  // VRM / UniVRM
  hips: 'hips',
  j_hips: 'hips',
  spine: 'spine',
  j_spine: 'spine',
  chest: 'chest',
  j_chest: 'chest',
  upperchest: 'chest',
  neck: 'neck',
  j_neck: 'neck',
  head: 'head',
  j_head: 'head',
  leftupperarm: 'leftUpperArm',
  left_upper_arm: 'leftUpperArm',
  j_leftupperarm: 'leftUpperArm',
  leftlowerarm: 'leftLowerArm',
  left_lower_arm: 'leftLowerArm',
  lefthand: 'leftHand',
  left_hand: 'leftHand',
  rightupperarm: 'rightUpperArm',
  right_upper_arm: 'rightUpperArm',
  rightlowerarm: 'rightLowerArm',
  right_lower_arm: 'rightLowerArm',
  righthand: 'rightHand',
  right_hand: 'rightHand',
  leftupperleg: 'leftUpperLeg',
  left_upper_leg: 'leftUpperLeg',
  leftlowerleg: 'leftLowerLeg',
  left_lower_leg: 'leftLowerLeg',
  leftfoot: 'leftFoot',
  left_foot: 'leftFoot',
  rightupperleg: 'rightUpperLeg',
  right_upper_leg: 'rightUpperLeg',
  rightlowerleg: 'rightLowerLeg',
  right_lower_leg: 'rightLowerLeg',
  rightfoot: 'rightFoot',
  right_foot: 'rightFoot',
  // Mixamo / Blender
  'mixamorig:hips': 'hips',
  'mixamorig:spine': 'spine',
  'mixamorig:spine1': 'chest',
  'mixamorig:spine2': 'chest',
  'mixamorig:neck': 'neck',
  'mixamorig:head': 'head',
  'mixamorig:leftarm': 'leftUpperArm',
  'mixamorig:leftforearm': 'leftLowerArm',
  'mixamorig:lefthand': 'leftHand',
  'mixamorig:rightarm': 'rightUpperArm',
  'mixamorig:rightforearm': 'rightLowerArm',
  'mixamorig:righthand': 'rightHand',
  'mixamorig:leftupleg': 'leftUpperLeg',
  'mixamorig:leftleg': 'leftLowerLeg',
  'mixamorig:leftfoot': 'leftFoot',
  'mixamorig:rightupleg': 'rightUpperLeg',
  'mixamorig:rightleg': 'rightLowerLeg',
  'mixamorig:rightfoot': 'rightFoot',
  // Meshy / SkinTokens-ish
  pelvis: 'hips',
  hip: 'hips',
  torso: 'spine',
  chest_bone: 'chest',
  l_upperarm: 'leftUpperArm',
  l_forearm: 'leftLowerArm',
  l_hand: 'leftHand',
  r_upperarm: 'rightUpperArm',
  r_forearm: 'rightLowerArm',
  r_hand: 'rightHand',
  l_thigh: 'leftUpperLeg',
  l_calf: 'leftLowerLeg',
  l_foot: 'leftFoot',
  r_thigh: 'rightUpperLeg',
  r_calf: 'rightLowerLeg',
  r_foot: 'rightFoot',
  armature: 'root',
  root: 'root',
};
```

### src/infrastructure/character/avatar/rig-bone-aliases.ts:101

```ts
export function normalizeBoneName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '_');
}
```

### src/infrastructure/character/avatar/rig-bone-aliases.ts:105

```ts
export function shouldIgnoreBoneName(name: string): boolean {
  const n = normalizeBoneName(name);
  return IGNORE_SUBSTRINGS.some((token) => n.includes(token));
}
```

### src/infrastructure/character/avatar/rig-bone-aliases.ts:110

```ts
export function resolveCanonicalBoneId(sourceName: string): SagaTreeHumanoidBoneId | undefined {
  if (shouldIgnoreBoneName(sourceName)) return undefined;
  const key = normalizeBoneName(sourceName);
  return BONE_ALIAS_TABLE[key];
}
```

### src/infrastructure/character/avatar/rig-bone-aliases.ts:117

```ts
export const RIG_ANALYSIS_MAX_BONES = 512;
```

### src/infrastructure/character/avatar/rig-bone-aliases.ts:118

```ts
export const RIG_ANALYSIS_MAX_NODES = 4096;
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:8

```ts
export const TOONLAB_SPIKE_ID = 'toonlab-compatibility-spike' as const;
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:9

```ts
export const TOONLAB_SPIKE_PACKAGE = '@call-me-sensei/toonlab' as const;
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:10

```ts
export const TOONLAB_SPIKE_EVALUATED_VERSION = '0.5.0' as const;
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:12

```ts
export type ToonLabSpikeVerdict = 'GO' | 'BLOCKED';
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:14

```ts
export type ToonLabSpikeCheckId =
  | 'peer-three'
  | 'peer-three-vrm'
  | 'peer-react'
  | 'renderer-stack'
  | 'skinned-mesh'
  | 'morph-targets'
  | 'alpha-transparency'
  | 'pbr-maps'
  | 'animation-skeleton'
  | 'portrait-capture'
  | 'silent-upgrade';
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:27

```ts
export interface ToonLabSpikeHostVersions {
  three: string;
  threeVrm: string;
  react: string;
  avatarRenderer: 'WebGLRenderer' | 'WebGPURenderer' | 'unknown';
  materialPath: 'mtoon-glsl' | 'pbr' | 'tsl-node' | 'mixed';
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:35

```ts
export interface ToonLabSpikePeerRequirements {
  three: string;
  threeVrm: string;
  react: string;
  rendererDefault: 'WebGPURenderer';
  materialStack: 'TSL/NodeMaterial';
  glslPathRemoved: boolean;
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:45

```ts
export const SAGATREE_AVATAR_HOST_AT_SPIKE: ToonLabSpikeHostVersions = {
  three: '0.183.2',
  threeVrm: '3.5.1',
  react: '18.3.1',
  avatarRenderer: 'WebGLRenderer',
  materialPath: 'mtoon-glsl',
};
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:54

```ts
export const TOONLAB_PEERS_AT_SPIKE: ToonLabSpikePeerRequirements = {
  three: '^0.185.1',
  threeVrm: '^3.5.4',
  react: '^19.0.0',
  rendererDefault: 'WebGPURenderer',
  materialStack: 'TSL/NodeMaterial',
  glslPathRemoved: true,
};
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:63

```ts
export interface ToonLabSpikeFixtureAsset {
  id: string;
  kind: 'glb-pbr' | 'vrm-mtoon';
  relativePath: string;
  role: 'human-male-body' | 'human-male-vrm-face';
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:71

```ts
export const TOONLAB_SPIKE_FIXTURES: readonly ToonLabSpikeFixtureAsset[] = [
  {
    id: 'human-male-glb',
    kind: 'glb-pbr',
    relativePath: 'public/assets/avatars/species/human-male-quality-20260921-m5.glb',
    role: 'human-male-body',
  },
  {
    id: 'human-male-vrm',
    kind: 'vrm-mtoon',
    relativePath: 'public/assets/avatars/species/human-male-quality-20260921-m5-face1.vrm',
    role: 'human-male-vrm-face',
  },
];
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:86

```ts
export interface ToonLabSpikeCheckRow {
  id: ToonLabSpikeCheckId;
  label: string;
  pbrOrMtoonBaseline: 'pass' | 'fail' | 'n/a';
  toonLabPath: 'pass' | 'fail' | 'blocked' | 'n/a';
  notes: string;
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:94

```ts
export interface ToonLabSpikeFinding {
  id: string;
  severity: 'blocker' | 'risk' | 'info';
  detail: string;
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:100

```ts
export interface ToonLabSpikeDecision {
  verdict: ToonLabSpikeVerdict;
  packageName: typeof TOONLAB_SPIKE_PACKAGE;
  packageVersion: typeof TOONLAB_SPIKE_EVALUATED_VERSION;
  findings: ToonLabSpikeFinding[];
  matrix: ToonLabSpikeCheckRow[];
  /** Concrete path if a later ticket unblocks integration — never a silent upgrade. */
  minimalIntegrationPath: readonly string[];
  performanceRisks: readonly string[];
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:135

```ts
export function buildToonLabSpikeMatrix(
  host: ToonLabSpikeHostVersions = SAGATREE_AVATAR_HOST_AT_SPIKE,
  peers: ToonLabSpikePeerRequirements = TOONLAB_PEERS_AT_SPIKE,
): ToonLabSpikeCheckRow[] {
  const threeOk = satisfiesCaret(host.three, peers.three);
  const vrmOk = satisfiesCaret(host.threeVrm, peers.threeVrm);
  const reactOk = satisfiesCaret(host.react, peers.react);
  const rendererOk =
    host.avatarRenderer === 'WebGPURenderer' || host.materialPath === 'tsl-node';

  return [
    {
      id: 'peer-three',
      label: 'three peer range',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: threeOk ? 'pass' : 'blocked',
      notes: `host ${host.three} vs peer ${peers.three}`,
    },
    {
      id: 'peer-three-vrm',
      label: '@pixiv/three-vrm peer range',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: vrmOk ? 'pass' : 'blocked',
      notes: `host ${host.threeVrm} vs peer ${peers.threeVrm}`,
    },
    {
      id: 'peer-react',
      label: 'react peer (package declares; avatar runtime itself is React-free)',
      pbrOrMtoonBaseline: 'n/a',
      toonLabPath: reactOk ? 'pass' : 'blocked',
      notes: `host ${host.react} vs peer ${peers.react}`,
    },
    {
      id: 'renderer-stack',
      label: 'Renderer / material stack',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: rendererOk ? 'pass' : 'blocked',
      notes: `host ${host.avatarRenderer}+${host.materialPath}; ToonLab ${peers.rendererDefault}+${peers.materialStack}; GLSL removed=${peers.glslPathRemoved}`,
    },
    {
      id: 'skinned-mesh',
      label: 'SkinnedMesh / skeleton present on fixtures',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: threeOk && rendererOk ? 'pass' : 'blocked',
      notes: 'Fixtures are skinned; Toon apply path cannot run until renderer peers clear.',
    },
    {
      id: 'morph-targets',
      label: 'Morph targets / VRM expressions',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: threeOk && rendererOk ? 'pass' : 'blocked',
      notes: 'VRM fixture carries expression morphs; Toon conversion must not strip them — unverified until executable.',
    },
    {
      id: 'alpha-transparency',
      label: 'Alpha / cutout / transparency (hair)',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: 'blocked',
      notes: 'Risk called out by ToonLab docs for imported materials; blocked until TSL path runs on fixtures.',
    },
    {
      id: 'pbr-maps',
      label: 'BaseColor / Normal / MetallicRoughness bindings',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: 'blocked',
      notes: 'PBR maps inventory on GLB; ToonLab must preserve maps — not executable on current stack.',
    },
    {
      id: 'animation-skeleton',
      label: 'Animation / skeleton binding',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: 'blocked',
      notes: 'CharacterStudioRuntime animation path OK; ToonLab character retarget is separate and blocked by peers.',
    },
    {
      id: 'portrait-capture',
      label: 'Portrait capture parity (identical camera)',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: 'blocked',
      notes: 'PBR/MToon capture exists via mtoon-style-applier; Toon side-by-side capture requires WebGPU/TSL harness.',
    },
    {
      id: 'silent-upgrade',
      label: 'Silent three/renderer upgrade forbidden',
      pbrOrMtoonBaseline: 'pass',
      toonLabPath: 'fail',
      notes: 'Acceptance forbids silent renderer upgrades; unblocking needs an explicit version+regression PR.',
    },
  ];
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:226

```ts
export function evaluateToonLabCompatibilitySpike(
  host: ToonLabSpikeHostVersions = SAGATREE_AVATAR_HOST_AT_SPIKE,
  peers: ToonLabSpikePeerRequirements = TOONLAB_PEERS_AT_SPIKE,
): ToonLabSpikeDecision {
  const matrix = buildToonLabSpikeMatrix(host, peers);
  const findings: ToonLabSpikeFinding[] = [];

  if (!satisfiesCaret(host.three, peers.three)) {
    findings.push({
      id: 'three-peer-gap',
      severity: 'blocker',
      detail: `SagaTree three@${host.three} does not satisfy ToonLab peer ${peers.three}.`,
    });
  }
  if (!satisfiesCaret(host.threeVrm, peers.threeVrm)) {
    findings.push({
      id: 'vrm-peer-gap',
      severity: 'blocker',
      detail: `SagaTree @pixiv/three-vrm@${host.threeVrm} does not satisfy ToonLab peer ${peers.threeVrm}.`,
    });
  }
  if (!satisfiesCaret(host.react, peers.react)) {
    findings.push({
      id: 'react-peer-gap',
      severity: 'risk',
      detail: `Package peers react ${peers.react}; host is ${host.react}. Avatar runtime is React-free, but installing ToonLab as a dep still advertises the peer conflict.`,
    });
  }
  if (host.avatarRenderer !== 'WebGPURenderer' && host.materialPath !== 'tsl-node') {
    findings.push({
      id: 'renderer-mismatch',
      severity: 'blocker',
      detail:
        'CharacterStudioRuntime uses THREE.WebGLRenderer + MToon/GLSL. ToonLab 0.5 is TSL/NodeMaterial WebGPU-first with GLSL path removed — not a drop-in on the current avatar renderer.',
    });
  }
  findings.push({
    id: 'mtoon-parallel-path',
    severity: 'info',
    detail:
      'SagaTree already has an allowlisted MToon style profile. ToonLab must not silently replace that contract; Look runtime (#342) should keep provider-neutral adapters.',
  });

  const blockers = findings.filter((f) => f.severity === 'blocker');
  const verdict: ToonLabSpikeVerdict = blockers.length === 0 ? 'GO' : 'BLOCKED';

  return {
    verdict,
    packageName: TOONLAB_SPIKE_PACKAGE,
    packageVersion: TOONLAB_SPIKE_EVALUATED_VERSION,
    findings,
    matrix,
    minimalIntegrationPath: [
      'Open a dedicated version-bump PR: three ≥ 0.185.1 and @pixiv/three-vrm ≥ 3.5.4 with LiveAct/avatar regression suite green — no silent bump inside a Look feature PR.',
      'Add an isolated Look preview surface using WebGPURenderer (or documented TSL WebGL2 fallback), leaving CharacterStudioRuntime on WebGL/MToon until proven.',
      'Introduce provider-neutral Look runtime adapter (#342) that calls applyToonShader only behind LookExecutionMode; never import ToonLab types into domains/look.',
      'Re-run this spike harness with side-by-side portrait capture on human-male GLB + VRM fixtures (identical camera) before declaring GO.',
      'Gate alpha/hair and morph-target regressions explicitly; fail closed if maps or morphs are dropped.',
    ],
    performanceRisks: [
      'WebGPU/TSL path + outline/post passes may exceed mobile GPU budget vs current MToon performance presets.',
      'Dual renderer maintenance (WebGL CharacterStudio + WebGPU Look preview) increases bundle and QA surface.',
      'three minor bump (183 → 185+) can regress VRM/MToon and LiveAct face retarget — requires full avatar gate before merge.',
    ],
  };
}
```

### src/infrastructure/character/avatar/toonlab-compatibility-spike.ts:293

```ts
export function assertToonLabSpikeInvariants(decision: ToonLabSpikeDecision = evaluateToonLabCompatibilitySpike()): {
  ok: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  if (decision.verdict !== 'BLOCKED' && decision.verdict !== 'GO') {
    issues.push('verdict must be GO or BLOCKED');
  }
  if (decision.matrix.length < 8) issues.push('matrix incomplete');
  if (!decision.minimalIntegrationPath.length) issues.push('missing integration path');
  if (decision.verdict === 'BLOCKED' && !decision.findings.some((f) => f.severity === 'blocker')) {
    issues.push('BLOCKED without blocker findings');
  }
  if (TOONLAB_SPIKE_FIXTURES.length < 2) issues.push('need glb + vrm fixtures');
  return { ok: issues.length === 0, issues };
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:21

```ts
export type TraitAssetKey = `trait:${AvatarTraitGroupId}:${string}`;
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:23

```ts
export type ModularBodyVariant = 'masculine' | 'feminine' | 'neutral';
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:25

```ts
export type ModularAssetLayerKind =
  | 'hair'
  | 'beard'
  | 'eyebrows'
  | 'outfit'
  | 'armor'
  | 'head-prop'
  | 'cyberware'
  | 'modular-top'
  | 'modular-outerwear'
  | 'modular-gloves'
  | 'modular-belt'
  | 'modular-bottom'
  | 'modular-boots';
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:40

```ts
export interface ModularTraitAssetSpec {
  readonly id: string;
  readonly groupId: AvatarTraitGroupId;
  readonly layerKind: ModularAssetLayerKind;
  readonly pathTemplate: string;
  readonly hideRegions: readonly EquipmentHideRegion[];
  readonly hideRegionsByVariant?: Partial<Record<ModularBodyVariant, readonly EquipmentHideRegion[]>>;
  readonly isArmor?: boolean;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:141

```ts
export const MODULAR_TRAIT_3D_GROUPS: readonly AvatarTraitGroupId[] = [
  'hair',
  'ears',
  'clothing',
  'accessory',
];
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:157

```ts
export const SHOWCASE_HERO_MODULAR_PATHS: ReadonlySet<string> = new Set([
  // Mira Kelisan (feminine, 6 pieces)
  'traits/hair/mira-hair/feminine.glb',
  'wearables/modular/top/mira-corset-top/feminine.glb',
  'wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
  'wearables/modular/belt/mira-belt/feminine.glb',
  'wearables/modular/bottom/mira-trousers-beltless/feminine.glb',
  'wearables/modular/boots/mira-boots/feminine.glb',
  // Oren Vandark (masculine, 6 pieces)
  'traits/hair/oren-hair/masculine.glb',
  'wearables/modular/top/oren-shirt/masculine.glb',
  'wearables/modular/outerwear/oren-brigandine/masculine.glb',
  'wearables/modular/gloves/oren-gloves/masculine.glb',
  'wearables/modular/bottom/oren-trousers/masculine.glb',
  'wearables/modular/boots/oren-boots/masculine.glb',
  // Brenna Steelsong (feminine, 5 pieces)
  'traits/hair/brenna-hair/feminine.glb',
  'wearables/modular/top/brenna-doublet/feminine.glb',
  'wearables/modular/outerwear/brenna-chestplate/feminine.glb',
  'wearables/modular/bottom/brenna-trousers/feminine.glb',
  'wearables/modular/boots/brenna-boots/feminine.glb',
  // Selino Drae (masculine, 6 pieces)
  'traits/hair/selino-hair/masculine.glb',
  'wearables/modular/top/selino-tunic/masculine.glb',
  'wearables/modular/outerwear/selino-coat/masculine.glb',
  'wearables/modular/belt/selino-sash/masculine.glb',
  'wearables/modular/bottom/selino-trousers/masculine.glb',
  'wearables/modular/boots/selino-boots/masculine.glb',
]);
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:187

```ts
export function resolveModularShowcaseGlbUrl(
  baseLod1Url: string,
  qualityTier: 'high' | 'balanced' | 'lite',
): string {
  if (qualityTier === 'lite') return baseLod1Url;
  const prefix = '/assets/avatars/';
  if (!baseLod1Url.startsWith(prefix)) return baseLod1Url;
  const rel = baseLod1Url.slice(prefix.length);
  if (!SHOWCASE_HERO_MODULAR_PATHS.has(rel)) return baseLod1Url;
  return `${prefix}showcase/${rel}`;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:199

```ts
export function isShowcaseModularGlbUrl(url: string): boolean {
  const prefix = '/assets/avatars/showcase/';
  if (!url.startsWith(prefix)) return false;
  return SHOWCASE_HERO_MODULAR_PATHS.has(url.slice(prefix.length));
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:221

```ts
export function resolveModularBodyVariantFromModelUrl(
  modelUrl: string | null | undefined,
): ModularBodyVariant {
  if (!modelUrl) return 'masculine';
  const pathname = (modelUrl.split(/[?#]/)[0] ?? '').toLowerCase();
  const match = /(^|\/)assets\/avatars\/species\/sagatree-master-(feminine|neutral|masculine)-v\d+\.vrm$/.exec(
    pathname,
  );
  if (match?.[2] === 'feminine') return 'feminine';
  if (match?.[2] === 'neutral') return 'neutral';
  return 'masculine';
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:234

```ts
export function hasModular3dAsset(
  groupId: AvatarTraitGroupId,
  traitId: string,
): boolean {
  return resolveModularTraitAssetSpec(groupId, traitId) !== null;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:241

```ts
export function resolveModularTraitAssetSpec(
  groupId: AvatarTraitGroupId,
  traitId: string,
): ModularTraitAssetSpec | null {
  const id = traitId.trim().toLowerCase();
  if (!id || id === 'none' || id === 'bald') return null;

  if (groupId === 'hair') {
    if (HAIR_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'hair',
        pathTemplate: `/assets/avatars/traits/hair/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    if (BEARD_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'beard',
        pathTemplate: `/assets/avatars/traits/beard/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    if (EYEBROW_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'eyebrows',
        pathTemplate: `/assets/avatars/traits/eyebrows/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    return null;
  }

  if (groupId === 'clothing') {
    const outfit = Object.prototype.hasOwnProperty.call(OUTFIT_SPECS, id) ? OUTFIT_SPECS[id] : undefined;
    if (!outfit) return null;
    return {
      id,
      groupId,
      layerKind: outfit.isArmor ? 'armor' : 'outfit',
      pathTemplate: `/assets/avatars/wearables/outfits/${id}/{variant}.glb`,
      hideRegions: outfit.hideRegions,
      ...(outfit.hideRegionsByVariant ? { hideRegionsByVariant: outfit.hideRegionsByVariant } : {}),
      isArmor: Boolean(outfit.isArmor),
    };
  }

  if (groupId === 'ears' && HEAD_PROP_SET.has(id)) {
    return resolveModularHornAssetSpec(id);
  }

  if (groupId === 'accessory') {
    if (ACCESSORY_PROP_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'head-prop',
        pathTemplate: `/assets/avatars/traits/head-props/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
    if (CYBERWARE_SET.has(id)) {
      return {
        id,
        groupId,
        layerKind: 'cyberware',
        pathTemplate: `/assets/avatars/traits/cyberware/${id}/{variant}.glb`,
        hideRegions: [],
      };
    }
  }

  return null;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:321

```ts
export function resolveModularHornAssetSpec(
  hornTraitId: string | null | undefined,
): ModularTraitAssetSpec | null {
  const id = hornTraitId?.trim().toLowerCase() ?? '';
  if (!id || id === 'none' || !HEAD_PROP_SET.has(id)) return null;
  const folderId = id === 'horns-ram' ? 'horns-curved' : id;
  return {
    id,
    groupId: 'ears',
    layerKind: 'head-prop',
    pathTemplate: `/assets/avatars/traits/head-props/${folderId}/{variant}.glb`,
    hideRegions: [],
  };
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:345

```ts
export function resolveModularWardrobePieceSpec(
  slot: ModularWardrobeSlot,
  pieceId: string | null | undefined,
): ModularTraitAssetSpec | null {
  const id = pieceId?.trim().toLowerCase() ?? '';
  if (!id || id === 'none' || !isAllowedModularWardrobePieceId(slot, id)) return null;
  const hideRegions: readonly EquipmentHideRegion[] =
    id === 'oren-brigandine'
      ? ['torso', 'arms']
      : id === 'brenna-chestplate'
        ? ['torso']
        : MODULAR_HIDE_REGIONS_BY_SLOT[slot];
  return {
    id,
    groupId: 'clothing',
    layerKind: `modular-${slot}`,
    pathTemplate: `/assets/avatars/wearables/modular/${slot}/${id}/{variant}.glb`,
    hideRegions,
    isArmor: slot === 'outerwear' && (id === 'oren-brigandine' || id === 'brenna-chestplate'),
  };
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:367

```ts
export function resolveModularTraitGlbUrl(
  spec: ModularTraitAssetSpec,
  variant: ModularBodyVariant,
): string {
  const safeVariant: ModularBodyVariant = VALID_VARIANTS.has(variant) ? variant : 'masculine';
  const resolved = spec.pathTemplate.replace('{variant}', safeVariant);
  if (!ALLOWED_GLB_URL_RE.test(resolved)) {
    throw new Error(`Disallowed modular asset URL: ${resolved}`);
  }
  return resolved;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:383

```ts
export function resolveInventoryArmorOutfitId(item: {
  id?: string;
  name?: string;
  category?: string;
  tags?: readonly string[];
}): string | null {
  const cat = (item.category ?? '').trim().toLowerCase();
  if (cat && NON_ARMOR_CATEGORIES.has(cat)) return null;

  const exactId = (item.id ?? '').trim().toLowerCase();
  if (exactId.startsWith('hero.')) return null;
  if (exactId && Object.prototype.hasOwnProperty.call(CORE_ARMOR_ID_MAP, exactId)) {
    return CORE_ARMOR_ID_MAP[exactId];
  }

  const hay = [item.id ?? '', item.name ?? '', ...(item.tags ?? [])]
    .join(' ')
    .toLowerCase();
  if (!hay.trim()) return null;

  if (/\b(void[- ]?mantel|void[- ]?cloak)\b/.test(hay)) return 'void-cloak';
  if (/\b(street[- ]?synth)\b/.test(hay)) return 'street-synth';
  if (/\b(corpo[- ]?suit|corpo[- ]?anzug)\b/.test(hay)) return 'corpo-suit';
  if (/\b(flight[- ]?suit|fluganzug)\b/.test(hay)) return 'flight-suit';
  if (/\b(lab[- ]?coat|laborkittel)\b/.test(hay)) return 'lab-coat';
  if (/\b(marine|exo[- ]?armor|power[- ]?armor|sci[- ]?fi[- ]?armor|raumrüstung|panzeranzug)\b/.test(hay)) {
    return 'marine-armor';
  }
  if (/\b(plate|plattenrüstung|platten|kettenhemd|kettenrüstung|ritter|stahlrüstung|cuirass|brustpanzer)\b/.test(hay)) {
    return 'armor';
  }
  if (/\b(leather|lederrüstung|lederwams|leder|brigandine|wams)\b/.test(hay)) {
    return 'leather';
  }
  if (/\b(robe|magierrobe|mantel|cloak|gewand|tunic|tunika)\b/.test(hay)) {
    return 'robe';
  }
  if (cat === 'armor' || /\b(armor|rüstung)\b/.test(hay)) {
    return 'armor';
  }
  return null;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:426

```ts
export function listAllShippedModularAssetSpecs(): readonly ModularTraitAssetSpec[] {
  const out: ModularTraitAssetSpec[] = [];
  for (const id of HAIR_IDS) {
    const s = resolveModularTraitAssetSpec('hair', id);
    if (s) out.push(s);
  }
  for (const id of BEARD_IDS) {
    const s = resolveModularTraitAssetSpec('hair', id);
    if (s) out.push(s);
  }
  for (const id of EYEBROW_IDS) {
    const s = resolveModularTraitAssetSpec('hair', id);
    if (s) out.push(s);
  }
  for (const id of Object.keys(OUTFIT_SPECS)) {
    const s = resolveModularTraitAssetSpec('clothing', id);
    if (s) out.push(s);
  }
  for (const id of HEAD_PROP_IDS) {
    const s = resolveModularTraitAssetSpec('ears', id);
    if (s) out.push(s);
  }
  for (const id of [...ACCESSORY_PROP_IDS, ...CYBERWARE_IDS]) {
    const s = resolveModularTraitAssetSpec('accessory', id);
    if (s) out.push(s);
  }
  for (const p of MODULAR_WARDROBE_PIECES) {
    const s = resolveModularWardrobePieceSpec(p.slot, p.id);
    if (s) out.push(s);
  }
  return out;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:459

```ts
export function toTraitAssetKey(
  groupId: AvatarTraitGroupId,
  traitId: string,
): TraitAssetKey | undefined {
  const trimmed = traitId.trim();
  if (!isAllowedTraitId(groupId, trimmed)) return undefined;
  return `trait:${groupId}:${trimmed}`;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:468

```ts
export function parseTraitAssetKey(
  assetKey: string,
): { groupId: AvatarTraitGroupId; traitId: string } | undefined {
  const match = /^trait:(head|ears|hair|clothing|accessory):([a-z0-9-]+)$/.exec(assetKey.trim());
  if (!match) return undefined;
  const groupId = match[1] as AvatarTraitGroupId;
  const traitId = match[2];
  if (!isAllowedTraitId(groupId, traitId)) return undefined;
  return { groupId, traitId };
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:479

```ts
export type TraitThumbnailGroup = 'hair' | 'beard' | 'eyebrows' | 'ears' | 'clothing' | 'accessory';
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:481

```ts
export function resolveTraitThumbnailUrl(group: TraitThumbnailGroup, traitId: string): string | null {
  const clean = traitId.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(clean)) return null;
  return `/assets/avatars/thumbs/${group}/${clean}.webp`;
}
```

### src/infrastructure/character/avatar/trait-asset-allowlist.ts:487

```ts
export function resolveTraitDisplayName(
  groupId: AvatarTraitGroupId,
  traitId: string,
): string {
  return getTraitOption(groupId, traitId)?.label ?? traitId;
}
```

### src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts:16

```ts
export interface TraitGpuHandle {
  root: THREE.Object3D;
}
```

### src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts:20

```ts
export interface TraitLifecycleThreeAdapter {
  port: TraitLifecyclePort;
  /** Attach a freshly loaded root for an instance; no-op when generation is stale. */
  attachLoadedRoot(
    instanceId: string,
    generation: number,
    root: THREE.Object3D,
  ): boolean;
  getAttachedRoot(instanceId: string): THREE.Object3D | undefined;
  dispose(): void;
}
```

### src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts:37

```ts
export function disposeObject3DTreeOnce(
  root: THREE.Object3D,
  disposedRoots: WeakSet<THREE.Object3D>,
): void {
  if (disposedRoots.has(root)) return;
  disposedRoots.add(root);

  const skeletons = new Set<THREE.Skeleton>();
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh && object.skeleton) {
      skeletons.add(object.skeleton);
    }
    if (object instanceof THREE.Mesh) {
      if (object.geometry) geometries.add(object.geometry);
      for (const material of materialsOf(object)) {
        materials.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    }
  });
  for (const skel of skeletons) skel.dispose();
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();

  if (root.parent) root.parent.remove(root);
}
```

### src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts:74

```ts
export function createTraitLifecycleThreeAdapter(
  overlayParent: THREE.Object3D,
): TraitLifecycleThreeAdapter {
  const gpuByInstance = new Map<string, TraitGpuHandle>();
  const disposedRoots = new WeakSet<THREE.Object3D>();

  const port = createTraitLifecycleRegistry({
    onDisposeInstance(instance: CharacterTraitInstance) {
      const handle = gpuByInstance.get(instance.instanceId);
      if (!handle) return;
      disposeObject3DTreeOnce(handle.root, disposedRoots);
      gpuByInstance.delete(instance.instanceId);
    },
  });

  return {
    port,
    attachLoadedRoot(instanceId, generation, root) {
      if (!port.commitAsyncLoad(instanceId, generation)) {
        disposeObject3DTreeOnce(root, disposedRoots);
        return false;
      }
      const previous = gpuByInstance.get(instanceId);
      if (previous) {
        disposeObject3DTreeOnce(previous.root, disposedRoots);
      }
      overlayParent.add(root);
      gpuByInstance.set(instanceId, { root });
      return true;
    },
    getAttachedRoot(instanceId) {
      return gpuByInstance.get(instanceId)?.root;
    },
    dispose() {
      for (const groupId of port.listOverlays().map((o) => o.groupId)) {
        port.removeOverlay(groupId);
      }
      for (const [instanceId, handle] of [...gpuByInstance.entries()]) {
        disposeObject3DTreeOnce(handle.root, disposedRoots);
        gpuByInstance.delete(instanceId);
      }
    },
  };
}
```

### src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts:123

```ts
export function toCharacterTraitManifest(input: {
  format: 'vrm' | 'glb';
  groups: readonly {
    id: string;
    name: string;
    required: boolean;
    initial: boolean;
    assets: readonly { id: string; name: string; modelUrl: string }[];
  }[];
}): import('../../../domains/character/avatar').CharacterTraitManifest {
  return {
    format: input.format,
    groups: input.groups.map((group) => ({
      id: group.id,
      name: group.name,
      required: group.required,
      initial: group.initial,
      assets: group.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        assetKey: asset.modelUrl,
      })),
    })),
  };
}
```

### src/infrastructure/character/character-adventure-arc-service.ts:137

```ts
export const characterAdventureArcService = new CharacterAdventureArcService();
```

### src/infrastructure/character/character-lore-service.ts:136

```ts
export const characterLoreService = new CharacterLoreService();
```

### src/infrastructure/character/character-preset-service.ts:72

```ts
export function assertValidSnapshot(snapshot: CharacterPresetSnapshot): void {
  if (snapshot.schemaVersion !== 1) {
    throw new Error('Ungültiger Preset-Snapshot (Schema).');
  }
  if (snapshot.ruleset_key !== 'sagatree-core') {
    throw new Error('Presets sind derzeit nur für SagaTree Core verfügbar.');
  }
  if (!snapshot.name.trim()) {
    throw new Error('Preset-Snapshot braucht einen Charakternamen.');
  }
  if (!isGenderReading(snapshot.appearance?.gender_reading)) {
    throw new Error('Preset-Snapshot braucht eine gültige Geschlechts-Lesart.');
  }
  const level = snapshot.level;
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new Error('Preset-Level muss zwischen 1 und 20 liegen.');
  }

  const profile = snapshot.sagatree_profile;
  if (!profile) {
    throw new Error('Preset-Snapshot braucht ein SagaTree-Profil.');
  }
  if (!isSagaTreeEssenceKey(profile.essence)) {
    throw new Error('Preset-Snapshot braucht eine Essenz.');
  }

  const bg = profile.background;
  if (!bg?.name?.trim()) {
    throw new Error('Preset-Snapshot: Hintergrund braucht einen Namen.');
  }
  if (![bg.milieuAccess, bg.contact, bg.complication, bg.communication].every((field) => typeof field === 'string' && field.trim())) {
    throw new Error('Preset-Snapshot: Hintergrund-Felder (Milieu/Kontakt/Komplikation/Kommunikation) unvollständig.');
  }

  const traitKeys = (profile.speciesTraitInstances ?? []).map((instance) => instance.trait);
  if (getSagaTreeSpeciesTraitCost(traitKeys) !== SAGA_TREE_SPECIES_TRAIT_BUDGET) {
    throw new Error(`Preset-Snapshot: Speziesmerkmale müssen genau ${SAGA_TREE_SPECIES_TRAIT_BUDGET} Punkte ergeben.`);
  }
  if (snapshot.race === 'alien' && !profile.speciesProfile?.name?.trim()) {
    throw new Error('Preset-Snapshot: Alien-Speziesprofil braucht einen Namen.');
  }
  if (!profile.baseAttributes) {
    throw new Error('Preset-Snapshot: baseAttributes fehlen.');
  }

  assertValidSagaTreeCharacterPersistence(snapshot.attributes, snapshot.skills, profile, level);
}
```

### src/infrastructure/character/character-preset-service.ts:339

```ts
export const characterPresetService = new CharacterPresetService();
```

### src/infrastructure/character/character-service.ts:143

```ts
export type UploadPortraitOptions = {
  readonly alreadyOptimized?: boolean;
  readonly signal?: AbortSignal;
};
```

### src/infrastructure/character/character-service.ts:148

```ts
export async function prepareCharacterPortraitFile(
  file: File,
  signal?: AbortSignal,
): Promise<File> {
  const { optimizeMedia } = await import('../media/optimizer');
  let optimizedBytes: Uint8Array | undefined;
  const result = await optimizeMedia({
    kind: 'image',
    profileId: 'character-portrait',
    mimeType: file.type || 'application/octet-stream',
    byteSize: file.size,
    bytes: file,
    signal,
    onOptimizedBytes: (bytes) => {
      optimizedBytes = bytes;
    },
  });

  if (result.status === 'unchanged') {
    return file;
  }

  if (result.status === 'optimized') {
    if (!optimizedBytes || optimizedBytes.byteLength === 0) {
      throw new Error('Portrait-Optimierung lieferte keine Bytes (kein stilles Original).');
    }
    const copy = new Uint8Array(optimizedBytes.byteLength);
    copy.set(optimizedBytes);
    const base = file.name.replace(/\.[^.]+$/, '') || 'portrait';
    const ext = result.outputMimeType === 'image/webp' ? 'webp' : 'bin';
    return new File([copy], `${base}.${ext}`, { type: result.outputMimeType });
  }

  if (result.status === 'aborted') {
    throw new Error(result.message || 'Portrait-Optimierung abgebrochen.');
  }

  const message =
    'message' in result && typeof result.message === 'string'
      ? result.message
      : 'Portrait-Optimierung fehlgeschlagen.';
  throw new Error(message);
}
```

### src/infrastructure/character/character-service.ts:466

```ts
export const characterService = new CharacterService();
```

### src/infrastructure/character/character.persistence.ts:16

```ts
export interface CharacterDto {
  id: string;
  /** Immutable public character id (CH-XXXXX). */
  public_id?: string;
  owner_user_id: string;
  world_id?: string;
  project_id?: string;
  parent_character_id?: string;
  character_type: 'pc' | 'npc' | 'companion' | 'monster' | 'gm_presence';
  ruleset_id?: string;
  ruleset_key?: CharacterRulesetKey;
  name: string;
  description: string;
  class: string;
  race: string;
  level: number;
  background_story?: string;
  dnd_background?: string | null;
  notes?: string | null;
  appearance: CharacterAppearanceDto;
  portrait_url?: string;
  token_url?: string;
  attributes: CharacterAttributeStorageDto;
  derived_stats?: Record<string, unknown>;
  skills?: Partial<Record<SagaTreeSkillKey, number>>;
  proficiencies?: string[];
  languages?: string[];
  hp_current?: number;
  hp_max?: number;
  armor_class?: number;
  initiative_bonus?: number;
  speed?: number;
  resources?: Record<string, unknown>;
  conditions?: string[];
  /** Canonical SagaTree Core profile column (073+). */
  sagatree_profile?: Partial<SagaTreeProfileDto> | null;
  personality_traits?: string[];
  ideals?: string[];
  bonds?: string[];
  flaws?: string[];
  abilities: AbilityDto[];
  inventory: ItemDto[];
  /** Present when inventory_schema_version === 2; authoritative Inventory v2 state. */
  inventory_v2?: unknown | null;
  inventory_schema_version?: 1 | 2;
  emotion_profiles: EmotionProfileDto[];
  /** complete | incomplete — drafts may skip full SagaTree build asserts. */
  sheet_status?: 'complete' | 'incomplete';
  is_marketplace_item?: boolean;
  downloads_count?: number;
  rating?: number;
  created_at: string;
  updated_at: string;
}
```

### src/infrastructure/character/host-character-adapter.ts:12

```ts
export type HostCharacterAdapter = HostCharacterPorts & {
  readonly transport: 'host';
  readonly ops: typeof HOST_CHARACTER_OPS;
};
```

### src/infrastructure/character/host-character-adapter.ts:21

```ts
export function createHostCharacterAdapter(ports: HostCharacterPorts): HostCharacterAdapter {
  return {
    transport: 'host',
    ops: HOST_CHARACTER_OPS,
    listOwnedCharacters: (actorId) => ports.listOwnedCharacters(actorId),
    getOwnedCharacter: (actorId, characterId) => ports.getOwnedCharacter(actorId, characterId),
    createOwnedCharacter: (actorId, draft) => ports.createOwnedCharacter(actorId, draft),
    updateOwnedCharacter: (actorId, characterId, draft) =>
      ports.updateOwnedCharacter(actorId, characterId, draft),
    deleteOwnedCharacter: (actorId, characterId) =>
      ports.deleteOwnedCharacter(actorId, characterId),
    listReadablePresets: (actorId) => ports.listReadablePresets(actorId),
    resolveOwnedArtifact: (actorId, storagePath) =>
      ports.resolveOwnedArtifact(actorId, storagePath),
  };
}
```

### src/infrastructure/character/host-character-ports.contract.ts:10

```ts
export type HostCharacterResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };
```

### src/infrastructure/character/host-character-ports.contract.ts:14

```ts
export type HostCharacterSheetRecord = {
  readonly id: string;
  readonly publicId: string;
  readonly ownerUserId: string;
  readonly characterType: 'pc' | 'npc' | 'gm_presence';
  readonly sheetStatus: 'complete' | 'incomplete' | 'draft';
  readonly name: string;
  readonly description: string;
  readonly level: number;
  readonly sheet: Readonly<Record<string, unknown>>;
  readonly portraitStoragePath: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};
```

### src/infrastructure/character/host-character-ports.contract.ts:29

```ts
export type HostCharacterPresetRecord = {
  readonly id: string;
  readonly publicId: string;
  readonly slug: string;
  readonly displayName: string;
  readonly visibility: 'public' | 'owner';
  readonly ownerUserId: string | null;
  readonly sheet: Readonly<Record<string, unknown>>;
};
```

### src/infrastructure/character/host-character-ports.contract.ts:39

```ts
export type HostCharacterDraft = {
  readonly name?: unknown;
  readonly description?: unknown;
  readonly level?: unknown;
  readonly sheetStatus?: unknown;
  readonly sheet?: unknown;
  readonly portraitStoragePath?: unknown;
  readonly characterType?: unknown;
};
```

### src/infrastructure/character/host-character-ports.contract.ts:53

```ts
export type HostCharacterPorts = {
  readonly listOwnedCharacters: (
    actorId: string,
  ) => Promise<HostCharacterResult<readonly HostCharacterSheetRecord[]>>;
  readonly getOwnedCharacter: (
    actorId: string,
    characterId: string,
  ) => Promise<HostCharacterResult<HostCharacterSheetRecord | null>>;
  readonly createOwnedCharacter: (
    actorId: string,
    draft: HostCharacterDraft,
  ) => Promise<HostCharacterResult<HostCharacterSheetRecord>>;
  readonly updateOwnedCharacter: (
    actorId: string,
    characterId: string,
    draft: HostCharacterDraft,
  ) => Promise<HostCharacterResult<HostCharacterSheetRecord>>;
  readonly deleteOwnedCharacter: (
    actorId: string,
    characterId: string,
  ) => Promise<HostCharacterResult<{ readonly id: string }>>;
  readonly listReadablePresets: (
    actorId: string,
  ) => Promise<HostCharacterResult<readonly HostCharacterPresetRecord[]>>;
  readonly resolveOwnedArtifact: (
    actorId: string,
    storagePath: string,
  ) => Promise<
    HostCharacterResult<{ readonly storagePath: string; readonly characterId: string }>
  >;
};
```

### src/infrastructure/character/host-character-ports.contract.ts:85

```ts
export const HOST_CHARACTER_OPS = [
  'listOwnedCharacters',
  'getOwnedCharacter',
  'createOwnedCharacter',
  'updateOwnedCharacter',
  'deleteOwnedCharacter',
  'listReadablePresets',
  'resolveOwnedArtifact',
] as const;
```

### src/infrastructure/character/liveact/face-anchors-manifest-url.ts:24

```ts
export function listFaceAnchorsManifestUrlCandidates(modelUrl: string): string[] {
  const trimmed = modelUrl.trim();
  if (!trimmed) return [];
  try {
    const base =
      typeof globalThis !== 'undefined' && 'location' in globalThis
        ? globalThis.location.href
        : 'http://localhost/';
    const url = new URL(trimmed, base);
    // Keep search for cache-bust consistency; drop hash (fragment is never fetched).
    url.hash = '';
    const cacheBustSearch = url.search;
    const path = url.pathname;
    const slash = path.lastIndexOf('/');
    if (slash < 0) return [];
    const dir = path.slice(0, slash + 1);
    const stem = modelStemFromPathname(path);
    const out: string[] = [];
    if (stem) {
      url.pathname = `${dir}${stem}-face-anchors.json`;
      url.search = cacheBustSearch;
      out.push(url.href);
    }
    url.pathname = `${dir}face-anchors.json`;
    url.search = cacheBustSearch;
    out.push(url.href);
    return out;
  } catch {
    return [];
  }
}
```

### src/infrastructure/character/liveact/face-anchors-manifest-url.ts:57

```ts
export function resolveFaceAnchorsManifestUrlFromModelUrl(modelUrl: string): string | null {
  const candidates = listFaceAnchorsManifestUrlCandidates(modelUrl);
  return candidates[0] ?? null;
}
```

### src/infrastructure/character/liveact/gltf-liveact-avatar-output.ts:42

```ts
export interface GltfLiveActAvatarOutputDeps {
  root: THREE.Object3D;
  headBone: THREE.Object3D | null;
  headRestQuaternion: THREE.Quaternion;
  headScratchEuler: THREE.Euler;
  headScratchQuaternion: THREE.Quaternion;
}
```

### src/infrastructure/character/liveact/gltf-liveact-avatar-output.ts:50

```ts
export class GltfLiveActAvatarOutput implements LiveActAvatarOutput {
  private readonly morphIndex: LiveActMorphTargetIndex;
  private readonly resolved: Readonly<Partial<Record<LiveActFaceChannelId, string>>>;
  private readonly faceSupported: ReadonlySet<LiveActFaceChannelId>;
  private readonly avatarCapabilities: LiveActAvatarCapabilities;
  private readonly leftEyeBone: THREE.Object3D | null;
  private readonly rightEyeBone: THREE.Object3D | null;
  private readonly leftEyeRest = new THREE.Quaternion();
  private readonly rightEyeRest = new THREE.Quaternion();
  private readonly gazePath: LiveActGazeDrivePath;
  private readonly performanceFaceReport: PerformanceFaceValidationReportV1;
  private disposed = false;
  private applied: LiveActDiagnosticsV2AppliedValues = createUnavailableLiveActAppliedValues();

  constructor(private readonly deps: GltfLiveActAvatarOutputDeps) {
    this.morphIndex = buildLiveActMorphTargetIndex(deps.root);
    const present = listLiveActMorphTargetNames(this.morphIndex);
    const resolution = resolveLiveActChannelTargets(present);
    this.resolved = resolution.resolvedNames;

    const eyes = resolveLiveActEyeBones(deps.root);
    this.leftEyeBone = eyes.left;
    this.rightEyeBone = eyes.right;
    if (this.leftEyeBone) this.leftEyeRest.copy(this.leftEyeBone.quaternion);
    if (this.rightEyeBone) this.rightEyeRest.copy(this.rightEyeBone.quaternion);

    const hasEyeLookMorphs = LIVEACT_FACE_CHANNELS.some(
      (id) => isLiveActEyeLookFaceChannel(id) && Boolean(this.resolved[id]),
    );
    this.gazePath = resolveLiveActGazeDrivePath({
      hasEyeBones: Boolean(this.leftEyeBone && this.rightEyeBone),
      hasLookAt: false,
      hasEyeLookMorphs,
    });
    const skipEyeLook = liveActGazePathSkipsEyeLookMorphs(this.gazePath);
    this.faceSupported = new Set(
      LIVEACT_FACE_CHANNELS.filter((id) => {
        if (!this.resolved[id]) return false;
        if (skipEyeLook && isLiveActEyeLookFaceChannel(id)) return false;
        return true;
      }),
    );

    this.avatarCapabilities = createLiveActAvatarCapabilities({
      headBone: Boolean(deps.headBone),
      leftEyeBone: Boolean(this.leftEyeBone),
      rightEyeBone: Boolean(this.rightEyeBone),
      avatarFace: resolution.faceSupport,
      gazeDrivePath: this.gazePath,
      runtimeKind: 'gltf',
    });
    const arkitPresentChannels = LIVEACT_FACE_CHANNELS.filter(
      (id) => resolution.faceSupport[id],
    );
    this.performanceFaceReport = validatePerformanceFaceV2({
      presentTargetNames: present,
      hasHumanoid: Boolean(deps.headBone),
      hasHead: Boolean(deps.headBone),
      gazeDrivePath: this.gazePath,
      arkitPresentChannels,
    });
    this.recordNeutralApplied();
  }

  getAvatarCapabilities(): LiveActAvatarCapabilities {
    return this.avatarCapabilities;
  }

  getPerformanceFaceReport(): PerformanceFaceValidationReportV1 {
    return this.performanceFaceReport;
  }

  applyPerformanceFaceWeights(
    weights: Readonly<Partial<Record<PerformanceFaceControlId, number>>>,
  ): void {
    if (this.disposed || !this.performanceFaceReport.premiumEligible) return;
    writePerformanceFaceWeights({
      writeWeight: (targetName, weight) => {
        const bindings = this.morphIndex.get(targetName);
        if (!bindings?.length) return;
        for (const binding of bindings) {
          const influences = binding.mesh.morphTargetInfluences;
          if (!influences) continue;
          influences[binding.index] = weight;
        }
      },
      resolvedNames: this.performanceFaceReport.resolvedTargetNames,
      weights,
    });
  }

  getAppliedDiagnostics(): LiveActDiagnosticsV2AppliedValues {
    return this.applied;
  }

  applyLiveActFrame(frame: LiveActFrameV1): void {
    if (this.disposed || frame.trackingLost) {
      this.resetLiveActPose();
      return;
    }

    applyLiveActHeadRotation(
      this.deps.headBone,
      this.deps.headRestQuaternion,
      frame.head,
      this.deps.headScratchEuler,
      this.deps.headScratchQuaternion,
    );
    const usePoseGaze = liveActGazePathUsesPoseDriver(this.gazePath);
    if (usePoseGaze) {
      applyLiveActEyeBoneGaze(
        this.leftEyeBone,
        this.rightEyeBone,
        this.leftEyeRest,
        this.rightEyeRest,
        frame.eyeLeft,
        frame.eyeRight,
        this.deps.headScratchEuler,
        this.deps.headScratchQuaternion,
      );
    } else {
      resetLiveActEyeBoneGaze(
        this.leftEyeBone,
        this.rightEyeBone,
        this.leftEyeRest,
        this.rightEyeRest,
      );
    }

    const skipEyeLook = liveActGazePathSkipsEyeLookMorphs(this.gazePath);
    const faceApplied: Partial<Record<LiveActFaceChannelId, number>> = {};
    for (const id of LIVEACT_FACE_CHANNELS) {
      const targetName = this.resolved[id];
      if (!targetName) continue;
      if (skipEyeLook && isLiveActEyeLookFaceChannel(id)) {
        // Keep morphs at neutral when bones own gaze (#403 exclusivity).
        const bindings = this.morphIndex.get(targetName);
        if (bindings?.length) {
          for (const binding of bindings) {
            const influences = binding.mesh.morphTargetInfluences;
            if (!influences) continue;
            influences[binding.index] = 0;
          }
        }
        continue;
      }
      const bindings = this.morphIndex.get(targetName);
      if (!bindings?.length) continue;
      const weight = clampLiveActChannel(frame.face[id]);
      for (const binding of bindings) {
        const influences = binding.mesh.morphTargetInfluences;
        if (!influences) continue;
        influences[binding.index] = weight;
      }
      faceApplied[id] = weight;
    }

    this.applied = buildLiveActAppliedValuesFromFace({
      headSupported: Boolean(this.deps.headBone),
      eyeLeftSupported: usePoseGaze && Boolean(this.leftEyeBone),
      eyeRightSupported: usePoseGaze && Boolean(this.rightEyeBone),
      faceSupported: this.faceSupported,
      face: faceApplied,
      head: frame.head,
      eyeLeft: frame.eyeLeft,
      eyeRight: frame.eyeRight,
      mode: 'driven',
    });
  }

  resetLiveActPose(): void {
    resetLiveActHeadRotation(this.deps.headBone, this.deps.headRestQuaternion);
    resetLiveActEyeBoneGaze(
      this.leftEyeBone,
      this.rightEyeBone,
      this.leftEyeRest,
      this.rightEyeRest,
    );
    for (const id of LIVEACT_FACE_CHANNELS) {
      const targetName = this.resolved[id];
      if (!targetName) continue;
      const bindings = this.morphIndex.get(targetName);
      if (!bindings?.length) continue;
      const neutral = id === '_neutral' ? 1 : 0;
      for (const binding of bindings) {
        const influences = binding.mesh.morphTargetInfluences;
        if (!influences) continue;
        influences[binding.index] = neutral;
      }
    }
    this.recordNeutralApplied();
  }

  dispose(): void {
    this.disposed = true;
    this.resetLiveActPose();
    this.applied = createUnavailableLiveActAppliedValues();
  }

  private recordNeutralApplied(): void {
    const face: Partial<Record<LiveActFaceChannelId, number>> = {};
    for (const id of this.faceSupported) {
      face[id] = id === '_neutral' ? 1 : 0;
    }
    const usePoseGaze = liveActGazePathUsesPoseDriver(this.gazePath);
    this.applied = buildLiveActAppliedValuesFromFace({
      headSupported: Boolean(this.deps.headBone),
      eyeLeftSupported: usePoseGaze && Boolean(this.leftEyeBone),
      eyeRightSupported: usePoseGaze && Boolean(this.rightEyeBone),
      faceSupported: this.faceSupported,
      face,
      head: { yaw: 0, pitch: 0, roll: 0 },
      eyeLeft: { x: 0, y: 0 },
      eyeRight: { x: 0, y: 0 },
      mode: 'neutral',
    });
  }
}
```

### src/infrastructure/character/liveact/liveact-avatar-output.ts:21

```ts
export interface LiveActAvatarOutput {
  applyLiveActFrame(frame: LiveActFrameV1): void;
  resetLiveActPose(): void;
  /** Asset/bone/morph support only — never camera/input flags (#381). */
  getAvatarCapabilities(): LiveActAvatarCapabilities;
  /**
   * Read-only APPLIED stage for Diagnostics V2 (#397).
   * Reflects values actually written by the last apply/reset — not desired retarget.
   */
  getAppliedDiagnostics(): LiveActDiagnosticsV2AppliedValues;
  /** Performance Face V2 bind-time report (#450) — Premium gaps never block bind. */
  getPerformanceFaceReport(): PerformanceFaceValidationReportV1;
  /** Apply Premium PerformanceFace weights when asset is Premium-eligible (#451). */
  applyPerformanceFaceWeights(
    weights: Readonly<Partial<Record<PerformanceFaceControlId, number>>>,
  ): void;
  dispose(): void;
}
```

### src/infrastructure/character/liveact/liveact-avatar-output.ts:40

```ts
export interface CreateLiveActAvatarOutputInput {
  root: THREE.Object3D;
  vrm: VRM | undefined;
  headBone: THREE.Object3D | null;
  headRestQuaternion: THREE.Quaternion;
  headScratchEuler: THREE.Euler;
  headScratchQuaternion: THREE.Quaternion;
}
```

### src/infrastructure/character/liveact/liveact-avatar-output.ts:49

```ts
export function createLiveActAvatarOutput(
  input: CreateLiveActAvatarOutputInput,
): LiveActAvatarOutput | null {
  if (input.vrm) {
    return new VrmLiveActAvatarOutput({
      vrm: input.vrm,
      headBone: input.headBone,
      headRestQuaternion: input.headRestQuaternion,
      headScratchEuler: input.headScratchEuler,
      headScratchQuaternion: input.headScratchQuaternion,
    });
  }
  return new GltfLiveActAvatarOutput({
    root: input.root,
    headBone: input.headBone,
    headRestQuaternion: input.headRestQuaternion,
    headScratchEuler: input.headScratchEuler,
    headScratchQuaternion: input.headScratchQuaternion,
  });
}
```

### src/infrastructure/character/liveact/liveact-camera-claim.ts:8

```ts
export type LiveActCameraClaimStoppable = {
  stop(): void;
};
```

### src/infrastructure/character/liveact/liveact-camera-claim.ts:14

```ts
export function claimLiveActCamera(owner: LiveActCameraClaimStoppable): void {
  if (activeClaim && activeClaim !== owner) {
    activeClaim.stop();
  }
  activeClaim = owner;
}
```

### src/infrastructure/character/liveact/liveact-camera-claim.ts:21

```ts
export function releaseLiveActCamera(owner: LiveActCameraClaimStoppable): void {
  if (activeClaim === owner) {
    activeClaim = null;
  }
}
```

### src/infrastructure/character/liveact/liveact-camera-claim.ts:27

```ts
export function getActiveLiveActCameraClaim(): LiveActCameraClaimStoppable | null {
  return activeClaim;
}
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:18

```ts
export interface LiveActCharacterFaceScreenPoint {
  readonly x: number;
  readonly y: number;
}
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:23

```ts
export interface LiveActCharacterFaceDebugContours {
  readonly lips: readonly LiveActCharacterFaceScreenPoint[];
  readonly leftEye: readonly LiveActCharacterFaceScreenPoint[];
  readonly rightEye: readonly LiveActCharacterFaceScreenPoint[];
  readonly leftEyebrow: readonly LiveActCharacterFaceScreenPoint[];
  readonly rightEyebrow: readonly LiveActCharacterFaceScreenPoint[];
}
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:31

```ts
export interface LiveActCharacterFaceDebugSnapshot {
  readonly available: boolean;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly contours: LiveActCharacterFaceDebugContours | null;
  /** Individual projected anchors (partial maps still draw). */
  readonly points: Readonly<Partial<Record<SagaTreeFaceAnchorId, LiveActCharacterFaceScreenPoint>>>;
  readonly metrics: LiveActFaceMetricsV1;
}
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:42

```ts
export const LIVEACT_CHARACTER_FACE_OVERLAY_ANCHOR_IDS = [
  'mouthUpper',
  'mouthLower',
  'mouthCornerLeft',
  'mouthCornerRight',
  'eyeLeftInner',
  'eyeLeftOuter',
  'eyeLeftUpper',
  'eyeLeftLower',
  'eyeRightInner',
  'eyeRightOuter',
  'eyeRightUpper',
  'eyeRightLower',
  'browLeftInner',
  'browLeftCenter',
  'browLeftOuter',
  'browRightInner',
  'browRightCenter',
  'browRightOuter',
] as const satisfies readonly SagaTreeFaceAnchorId[];
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:64

```ts
export interface LiveActCharacterFaceDebugHandle {
  /** In-place snapshot updated by {@link sample}. */
  readonly snapshot: LiveActCharacterFaceDebugSnapshot;
  sample(): void;
  isMappingAvailable(): boolean;
}
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:71

```ts
export interface LiveActCharacterFaceDebugController {
  bindModelRoot(root: THREE.Object3D | null): void;
  bindManifest(manifest: SagaTreeFaceAnchorsManifestV1 | null): void;
  /** Currently bound manifest (session-local; may be null). */
  getManifest(): SagaTreeFaceAnchorsManifestV1 | null;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
  isMappingAvailable(): boolean;
  getHandle(): LiveActCharacterFaceDebugHandle;
  /** Hide overlay sampling during portrait capture (no WebGL side effects). */
  runWithoutSampling<T>(fn: () => T): T;
  dispose(): void;
}
```

### src/infrastructure/character/liveact/liveact-character-face-debug.ts:183

```ts
export function createLiveActCharacterFaceDebugController(deps: {
  camera: THREE.PerspectiveCamera;
  getCanvasSize: () => { width: number; height: number };
}): LiveActCharacterFaceDebugController {
  let modelRoot: THREE.Object3D | null = null;
  let manifest: SagaTreeFaceAnchorsManifestV1 | null = null;
  let enabled = false;
  let suppressSampling = false;

  let snapshot: LiveActCharacterFaceDebugSnapshot = {
    available: false,
    canvasWidth: 1,
    canvasHeight: 1,
    contours: null,
    points: {},
    metrics: EMPTY_METRICS,
  };

  const handle: LiveActCharacterFaceDebugHandle = {
    get snapshot() {
      return snapshot;
    },
    sample() {
      if (suppressSampling || !enabled || !modelRoot || !manifest) {
        const { width, height } = deps.getCanvasSize();
        snapshot = {
          available: false,
          canvasWidth: width,
          canvasHeight: height,
          contours: null,
          points: {},
          metrics: EMPTY_METRICS,
        };
        return;
      }

      const { width, height } = deps.getCanvasSize();
      const evaluated = evaluateFaceAnchorsManifest(modelRoot, manifest);

      const screen: Partial<Record<SagaTreeFaceAnchorId, LiveActCharacterFaceScreenPoint>> = {};
      for (const id of OVERLAY_POINT_IDS) {
        const ev = evaluated.evaluations[id];
        if (!ev || ev.status !== 'available') continue;
        const projected = projectWorldToCanvas(
          deps.camera,
          ev.x,
          ev.y,
          ev.z,
          width,
          height,
        );
        if (projected) screen[id] = projected;
      }

      const pointCount = Object.keys(screen).length;
      if (pointCount === 0) {
        snapshot = {
          available: false,
          canvasWidth: width,
          canvasHeight: height,
          contours: null,
          points: {},
          metrics: EMPTY_METRICS,
        };
        return;
      }

      const contours = buildContours(screen);

      const normalized: Partial<Record<SagaTreeFaceAnchorId, LiveActFaceLandmark2d>> = {};
      for (const id of LIVEACT_CHARACTER_FACE_OVERLAY_ANCHOR_IDS) {
        const pt = screen[id];
        if (pt) normalized[id] = toNormalizedLandmark(pt, width, height);
      }
      const landmarks = buildLiveActFaceLandmarksFromAnchorScreenPoints(normalized);
      const metrics = computeLiveActFaceMetrics(landmarks);

      snapshot = {
        available: true,
        canvasWidth: width,
        canvasHeight: height,
        contours,
        points: screen,
        metrics,
      };
    },
    isMappingAvailable() {
      return Boolean(manifest && modelRoot);
    },
  };

  return {
    bindModelRoot(root) {
      modelRoot = root;
    },
    bindManifest(next) {
      manifest = next;
    },
    getManifest() {
      return manifest;
    },
    setEnabled(next) {
      enabled = next;
    },
    isEnabled() {
      return enabled;
    },
    isMappingAvailable() {
      return handle.isMappingAvailable();
    },
    getHandle() {
      return handle;
    },
    runWithoutSampling(fn) {
      suppressSampling = true;
      try {
        return fn();
      } finally {
        suppressSampling = false;
      }
    },
    dispose() {
      enabled = false;
      modelRoot = null;
      manifest = null;
      snapshot = {
        available: false,
        canvasWidth: 1,
        canvasHeight: 1,
        contours: null,
        points: {},
        metrics: EMPTY_METRICS,
      };
    },
  };
}
```

### src/infrastructure/character/liveact/liveact-engine-calibration.ts:54

```ts
export interface LiveActCalibrationHost {
  readonly limits: LiveActLimits;
  readonly qualityProfile: LiveActQualityProfile;
  readonly pausedMessageDe: string;
  readonly sessionOnlyMessageDe: string;
  getNeutralBaseline(): LiveActNeutralBaselineV1 | null;
  setNeutralBaseline(value: LiveActNeutralBaselineV1 | null): void;
  setRangeCalibration(value: LiveActRangeCalibrationV1 | null): void;
  clearPersonalProfile(): void;
  applyPersonalProfile(profile: LiveActCalibrationProfileV2): void;
  getPersonalScope(): LiveActPersonalCalibrationScopeV1 | null;
  emitStatus(force: boolean): void;
}
```

### src/infrastructure/character/liveact/liveact-engine-calibration.ts:68

```ts
export class LiveActCalibrationController {
  private personalSession: LiveActPersonalCalibrationSessionV2 | null = null;
  private personalCalibrating = false;
  private personalCapturePaused = false;
  private calibrating = false;
  private calibrationPhase: 'neutral' | 'range' = 'neutral';
  private calibrationAccumulator: LiveActCalibrationAccumulator =
    createLiveActCalibrationAccumulator();
  private rangeAccumulator: LiveActRangeCalibrationAccumulator =
    createLiveActRangeCalibrationAccumulator();
  private rangeStepIndex = 0;
  private rangeStepStartedAtMs = 0;
  private rangeStepFrameCount = 0;
  private rangeStepHoldMs: number = LIVEACT_RANGE_STEP_MIN_MS;
  private rangeStepPhase: LiveActRangeStepPhase = 'armed';
  private rangeStepPeakMax: Partial<Record<LiveActFaceChannelId, number>> = {};
  private rangeStepPeaks: LiveActCalibrationStepPeakV1[] = [];
  private lastEmittedCountdownSec: number | null = null;
  private calibrationStartedAtMs = 0;
  private calibrationResolve: ((result: LiveActCalibrationResult) => void) | null = null;
  private calibrationStatus: LiveActCalibrationStatus = 'idle';
  private calibrationMessage = '';

  constructor(private readonly host: LiveActCalibrationHost) {}

  isRunning(): boolean {
    return this.calibrating || this.personalCalibrating;
  }

  getSnapshot(): {
    calibrationStatus: LiveActCalibrationStatus;
    calibrationMessage: string;
    canAdvanceCalibration: boolean;
    calibrationAdvanceLabelDe: 'Weiter' | 'Fertig' | null;
    calibrationStepPhase: LiveActRangeStepPhase | null;
    canStartCalibrationHold: boolean;
    canRetryCalibrationHold: boolean;
    calibrationStepPeaks: readonly LiveActCalibrationStepPeakV1[];
    calibrationCountdownSec: number | null;
    personalCalibrationActive: boolean;
    personalCalibrationPhaseLabelDe: string | null;
    canSkipPersonalCalibrationPhase: boolean;
  } {
    return {
      calibrationStatus: this.calibrationStatus,
      calibrationMessage: this.calibrationMessage,
      canAdvanceCalibration: this.computeCanAdvanceCalibration(),
      calibrationAdvanceLabelDe: this.computeCalibrationAdvanceLabel(),
      calibrationStepPhase:
        this.calibrating && this.calibrationPhase === 'range' ? this.rangeStepPhase : null,
      canStartCalibrationHold: this.computeCanStartCalibrationHold(),
      canRetryCalibrationHold: this.computeCanRetryCalibrationHold(),
      calibrationStepPeaks: this.rangeStepPeaks,
      calibrationCountdownSec: this.computeCalibrationCountdownSec(),
      personalCalibrationActive: this.personalCalibrating,
      personalCalibrationPhaseLabelDe: this.computePersonalPhaseLabelDe(),
      canSkipPersonalCalibrationPhase: this.computeCanSkipPersonalPhase(),
    };
  }

  startClassic(neutralPromptDe: string): Promise<LiveActCalibrationResult> {
    return new Promise((resolve) => {
      // Classic session override: disable Personal apply for this session.
      // Persisted Premium profile is NOT deleted — reload may restore it.
      this.host.clearPersonalProfile();
      this.calibrating = true;
      this.calibrationPhase = 'neutral';
      this.rangeStepIndex = 0;
      this.rangeStepFrameCount = 0;
      this.rangeStepPhase = 'armed';
      this.rangeStepPeaks = [];
      this.rangeStepPeakMax = {};
      this.lastEmittedCountdownSec = Math.ceil(LIVEACT_CALIBRATION_TIMEOUT_MS / 1000);
      this.calibrationAccumulator = createLiveActCalibrationAccumulator();
      this.calibrationStartedAtMs =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.calibrationResolve = resolve;
      this.setCalibrationUi('running', neutralPromptDe);
      this.host.emitStatus(true);
    });
  }

  startPersonalV2(): Promise<LiveActCalibrationResult> {
    return new Promise((resolve) => {
      this.personalCalibrating = true;
      this.personalCapturePaused = false;
      this.personalSession = createLiveActPersonalCalibrationSessionV2(
        this.host.getPersonalScope(),
      );
      this.calibrationResolve = resolve;
      const phase0 = LIVEACT_PERSONAL_CALIBRATION_PHASES[0];
      this.setCalibrationUi(
        'running',
        phase0 ? `${phase0.labelDe}: ${phase0.holdDe}` : 'Premium-Kalibrierung…',
      );
      this.host.emitStatus(true);
    });
  }

  skipPersonalPhase(): void {
    if (!this.personalCalibrating || !this.personalSession) return;
    if (!this.computeCanSkipPersonalPhase()) return;
    this.personalCapturePaused = false;
    const advanced = skipLiveActPersonalCalibrationPhase(this.personalSession);
    if (!advanced) {
      this.completePersonalCalibration();
      return;
    }
    this.emitPersonalPhasePrompt();
    this.host.emitStatus(true);
  }

  startHold(): void {
    if (!this.computeCanStartCalibrationHold()) return;
    this.rangeStepPhase = 'holding';
    this.rangeStepFrameCount = 0;
    this.rangeStepPeakMax = {};
    this.rangeStepPeaks = [];
    this.rangeStepStartedAtMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastEmittedCountdownSec = Math.ceil(this.rangeStepHoldMs / 1000);
    this.host.emitStatus(true);
  }

  retryHold(): void {
    if (!this.computeCanRetryCalibrationHold()) return;
    this.beginRangeStep(this.rangeStepIndex);
    this.host.emitStatus(true);
  }

  advance(stepCount: number): void {
    if (!this.calibrating || this.calibrationPhase !== 'range') return;
    if (!this.computeCanAdvanceCalibration()) return;
    const next = this.rangeStepIndex + 1;
    if (next >= stepCount) {
      this.completeRangeCalibration();
      return;
    }
    this.beginRangeStep(next);
    this.host.emitStatus(true);
  }

  tick(sample: LiveActSourceSample): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.personalCalibrating) {
      this.tickPersonalCalibration(sample, now);
      return;
    }
    if (!this.calibrating) return;

    if (this.calibrationPhase === 'range') {
      this.tickRangeCalibration(sample, now);
      return;
    }
    this.emitCountdownIfChanged();
    if (now - this.calibrationStartedAtMs > LIVEACT_CALIBRATION_TIMEOUT_MS) {
      this.fail('Kalibrierung fehlgeschlagen — zu wenig gültige Frames.');
      return;
    }

    const pushed = pushLiveActCalibrationSample(this.calibrationAccumulator, sample, {
      headPoseSupported: this.host.qualityProfile.enableHeadPose,
      limits: this.host.limits,
    });
    if (!pushed) {
      this.fail('Gesicht verloren — Kalibrierung abgebrochen.');
      return;
    }
    if (this.calibrationAccumulator.count >= LIVEACT_CALIBRATION_FRAME_TARGET) {
      this.completeCalibration();
    }
  }

  cancel(messageDe: string): void {
    if (!this.calibrating && !this.personalCalibrating) return;
    this.calibrating = false;
    this.personalCalibrating = false;
    this.personalSession = null;
    this.calibrationPhase = 'neutral';
    this.rangeStepPhase = 'armed';
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    this.setCalibrationUi('idle', messageDe);
    resolve?.({ ok: false, messageDe });
  }

  resetForDispose(): void {
    this.personalSession = null;
    this.personalCalibrating = false;
    this.setCalibrationUi('idle', '');
  }

  private completeCalibration(): void {
    const next = finalizeLiveActCalibration(this.calibrationAccumulator);
    if (!next) {
      this.fail('Kalibrierung fehlgeschlagen.');
      return;
    }
    this.host.setNeutralBaseline(next);
    // Range gains are spans above the neutral pose — a new baseline invalidates them.
    this.host.setRangeCalibration(null);
    this.calibrationPhase = 'range';
    this.rangeAccumulator = createLiveActRangeCalibrationAccumulator();
    this.beginRangeStep(0);
    this.host.emitStatus(true);
  }

  private beginRangeStep(stepIndex: number): void {
    this.rangeStepIndex = stepIndex;
    this.rangeStepFrameCount = 0;
    this.rangeStepHoldMs = liveActRangeStepHoldMs(stepIndex);
    this.rangeStepPhase = 'armed';
    this.rangeStepPeakMax = {};
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    this.setCalibrationUi('running', liveActRangeCalibrationStepPrompt(stepIndex));
  }

  private computeCanStartCalibrationHold(): boolean {
    return (
      this.calibrating &&
      this.calibrationPhase === 'range' &&
      this.rangeStepPhase === 'armed'
    );
  }

  private computeCanRetryCalibrationHold(): boolean {
    return (
      this.calibrating &&
      this.calibrationPhase === 'range' &&
      this.rangeStepPhase === 'review'
    );
  }

  private computeCanAdvanceCalibration(): boolean {
    return (
      this.calibrating &&
      this.calibrationPhase === 'range' &&
      this.rangeStepPhase === 'review'
    );
  }

  private computeCalibrationAdvanceLabel(): 'Weiter' | 'Fertig' | null {
    if (!this.computeCanAdvanceCalibration()) return null;
    return this.rangeStepIndex >= LIVEACT_RANGE_CALIBRATION_STEPS.length - 1
      ? 'Fertig'
      : 'Weiter';
  }

  private computeCalibrationCountdownSec(): number | null {
    if (this.calibrationStatus !== 'running') return null;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.personalCalibrating && this.personalSession) {
      return liveActPersonalCalibrationPhaseRemainingSec(this.personalSession);
    }
    if (!this.calibrating) return null;
    if (this.calibrationPhase === 'neutral') {
      const remaining = LIVEACT_CALIBRATION_TIMEOUT_MS - (now - this.calibrationStartedAtMs);
      return Math.max(0, Math.ceil(remaining / 1000));
    }
    if (this.rangeStepPhase !== 'holding') return null;
    const remaining = this.rangeStepHoldMs - (now - this.rangeStepStartedAtMs);
    return Math.max(0, Math.ceil(remaining / 1000));
  }

  private emitCountdownIfChanged(): void {
    const sec = this.computeCalibrationCountdownSec();
    if (sec === this.lastEmittedCountdownSec) return;
    this.lastEmittedCountdownSec = sec;
    this.host.emitStatus(true);
  }

  private tickRangeCalibration(sample: LiveActSourceSample, now: number): void {
    if (this.rangeStepPhase !== 'holding') return;

    const pushed = pushLiveActRangeCalibrationSample(
      this.rangeAccumulator,
      sample,
      this.host.limits,
    );
    if (pushed) {
      this.rangeStepFrameCount += 1;
      for (const channel of liveActRangeStepChannels(this.rangeStepIndex)) {
        const value = sample.face[channel];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        const prev = this.rangeStepPeakMax[channel] ?? 0;
        if (value > prev) this.rangeStepPeakMax[channel] = value;
      }
    }
    this.emitCountdownIfChanged();

    const holdDone =
      this.rangeStepFrameCount >= LIVEACT_RANGE_STEP_MIN_FRAMES &&
      now - this.rangeStepStartedAtMs >= this.rangeStepHoldMs;

    if (!holdDone) return;

    this.rangeStepPeaks = liveActRangeStepChannels(this.rangeStepIndex).map((channel) => ({
      channel,
      max: Math.round((this.rangeStepPeakMax[channel] ?? 0) * 1000) / 1000,
    }));
    this.rangeStepPhase = 'review';
    this.lastEmittedCountdownSec = 0;
    this.host.emitStatus(true);
  }

  private completeRangeCalibration(): void {
    const baseline = this.host.getNeutralBaseline();
    const range = baseline
      ? finalizeLiveActRangeCalibration(this.rangeAccumulator, baseline)
      : null;
    this.host.setRangeCalibration(range);
    this.calibrating = false;
    this.calibrationPhase = 'neutral';
    this.rangeStepPhase = 'armed';
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    const channelCount = range ? Object.keys(range.gain).length : 0;
    const messageDe = range
      ? `Kalibriert: Neutral + Maximal (${channelCount} Kanäle, nur diese Sitzung).`
      : 'Neutral gespeichert — Maximal-Schritt ohne genug Bewegung, Ausschlag bleibt 1:1.';
    if (!range) {
      console.warn('[liveact] range calibration skipped', {
        frames: this.rangeAccumulator.count,
      });
    }
    this.setCalibrationUi('success', messageDe);
    resolve?.({ ok: true, messageDe });
    this.host.emitStatus(true);
  }

  private tickPersonalCalibration(sample: LiveActSourceSample, now: number): void {
    const session = this.personalSession;
    if (!session) return;

    const pushed = pushLiveActPersonalCalibrationSample(session, sample, {
      headPoseSupported: this.host.qualityProfile.enableHeadPose,
      limits: this.host.limits,
      nowMs: now,
    });
    if (!pushed) {
      // Tracking lost / invalid sample: pause valid-capture clock (no wall-clock advance).
      if (!this.personalCapturePaused) {
        this.personalCapturePaused = true;
        this.setCalibrationUi('running', this.host.pausedMessageDe);
      }
      this.emitCountdownIfChanged();
      return;
    }

    if (this.personalCapturePaused) {
      this.personalCapturePaused = false;
      this.emitPersonalPhasePrompt();
    }

    this.emitCountdownIfChanged();
    if (!isLiveActPersonalCalibrationPhaseComplete(session, now)) return;

    const hasNext = advanceLiveActPersonalCalibrationPhase(session);
    if (!hasNext) {
      this.completePersonalCalibration();
      return;
    }
    this.emitPersonalPhasePrompt();
    this.host.emitStatus(true);
  }

  private completePersonalCalibration(): void {
    const session = this.personalSession;
    if (!session || !hasLiveActPersonalCalibrationEnoughValidSamples(session)) {
      this.fail('Premium-Kalibrierung unvollständig — zu wenig gültige Samples.');
      return;
    }
    const createdAt =
      typeof performance !== 'undefined' ? Date.now() : 1_700_000_000_000;
    const profile = finalizeLiveActPersonalCalibrationProfile(session, createdAt);
    if (profile.status !== 'valid') {
      this.fail('Premium-Kalibrierung unvollständig — zu wenig gültige Samples.');
      return;
    }
    // Persist only with complete owner+character scope; otherwise session-only.
    // Persistence lives in the domain store (not inline in the engine stack).
    const persisted = saveLiveActPersonalCalibrationProfile(profile);
    this.host.applyPersonalProfile(profile);
    this.personalCalibrating = false;
    this.personalCapturePaused = false;
    this.personalSession = null;
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    const messageDe = persisted
      ? 'Premium-Kalibrierung gespeichert (lokal) — Neutral, Range, Noise Floor aktiv.'
      : this.host.sessionOnlyMessageDe;
    this.setCalibrationUi('success', messageDe);
    resolve?.({ ok: true, messageDe, persisted });
    this.host.emitStatus(true);
  }

  private computePersonalPhaseLabelDe(): string | null {
    if (!this.personalCalibrating || !this.personalSession) return null;
    const id = currentLiveActPersonalPhaseId(this.personalSession);
    const phase = LIVEACT_PERSONAL_CALIBRATION_PHASES.find((p) => p.id === id);
    return phase?.labelDe ?? null;
  }

  private computeCanSkipPersonalPhase(): boolean {
    if (!this.personalCalibrating || !this.personalSession) return false;
    const id = currentLiveActPersonalPhaseId(this.personalSession);
    const phase = LIVEACT_PERSONAL_CALIBRATION_PHASES.find((p) => p.id === id);
    return Boolean(phase?.skipAllowed);
  }

  private emitPersonalPhasePrompt(): void {
    if (!this.personalSession) return;
    const id = currentLiveActPersonalPhaseId(this.personalSession);
    const phase = LIVEACT_PERSONAL_CALIBRATION_PHASES.find((p) => p.id === id);
    if (!phase) return;
    this.setCalibrationUi('running', `${phase.labelDe}: ${phase.holdDe}`);
  }

  private fail(messageDe: string): void {
    this.calibrating = false;
    this.personalCalibrating = false;
    this.personalSession = null;
    this.calibrationPhase = 'neutral';
    this.rangeStepPhase = 'armed';
    this.rangeStepPeaks = [];
    this.lastEmittedCountdownSec = null;
    const resolve = this.calibrationResolve;
    this.calibrationResolve = null;
    this.setCalibrationUi('failed', messageDe);
    resolve?.({ ok: false, messageDe });
    this.host.emitStatus(true);
  }

  private setCalibrationUi(status: LiveActCalibrationStatus, message: string): void {
    this.calibrationStatus = status;
    this.calibrationMessage = message;
  }
}
```

### src/infrastructure/character/liveact/liveact-engine-helpers.ts:20

```ts
export function isMobileHint(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mobi|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints ?? 0) > 1;
}
```

### src/infrastructure/character/liveact/liveact-engine-helpers.ts:25

```ts
export function notifySet<T>(listeners: Set<(value: T) => void>, value: T): void {
  for (const listener of listeners) {
    listener(value);
  }
}
```

### src/infrastructure/character/liveact/liveact-engine-helpers.ts:31

```ts
export function createMutedPreviewVideo(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;
  return video;
}
```

### src/infrastructure/character/liveact/liveact-engine-helpers.ts:40

```ts
export function classifyCameraOpenError(
  error: unknown,
): { status: LiveActStatus; customMessage?: string } {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { status: 'denied' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return { status: 'unsupported', customMessage: 'Keine Kamera gefunden.' };
  }
  return { status: 'error' };
}
```

### src/infrastructure/character/liveact/liveact-engine-helpers.ts:53

```ts
export function buildLiveActSideChannels(args: {
  sequence: number;
  timestampMs: number;
  trackingLost: boolean;
  sample: LiveActSourceSample;
  diagnosticsSeed: LiveActFaceDiagnosticsFrameV1 | null;
  denseSeed: LiveActDenseFaceFeaturesV1 | null;
  irisSeed: LiveActIrisGazeV1 | null;
}): {
  diagnostics: LiveActFaceDiagnosticsFrameV1;
  dense: LiveActDenseFaceFeaturesV1;
  iris: LiveActIrisGazeV1;
} {
  const diagnostics: LiveActFaceDiagnosticsFrameV1 = args.diagnosticsSeed
    ? {
        ...args.diagnosticsSeed,
        timestampMs: args.timestampMs,
        sequence: args.sequence,
        trackingLost: args.trackingLost,
        faceIndex: args.sample.faceIndex,
        faceCount: args.sample.faceCount,
      }
    : createEmptyLiveActFaceDiagnosticsFrame({
        timestampMs: args.timestampMs,
        sequence: args.sequence,
      });

  const dense: LiveActDenseFaceFeaturesV1 = args.denseSeed
    ? {
        ...args.denseSeed,
        sequence: args.sequence,
        timestampMs: args.timestampMs,
        presence: args.denseSeed.presence && !args.trackingLost,
      }
    : createEmptyDenseFaceFeatures({
        sequence: args.sequence,
        timestampMs: args.timestampMs,
        faceConfidence: 0,
        normalizationStatus: 'unavailable',
      });
  assertDenseFaceFeaturesLocalOnly(dense);

  const irisBase =
    args.irisSeed ??
    createEmptyIrisGaze({ sequence: args.sequence, timestampMs: args.timestampMs });
  const irisOriented = LIVEACT_MIRROR_AVATAR ? mirrorIrisGaze(irisBase) : irisBase;
  const iris: LiveActIrisGazeV1 = {
    ...irisOriented,
    sequence: args.sequence,
    timestampMs: args.timestampMs,
  };
  assertIrisGazeLocalOnly(iris);

  return { diagnostics, dense, iris };
}
```

### src/infrastructure/character/liveact/liveact-engine.ts:112

```ts
export function getActiveLiveActEngine(): LiveActEngine | null {
  return activeLiveActEngine;
}
```

### src/infrastructure/character/liveact/liveact-engine.ts:116

```ts
export class LiveActEngine {
  private status: LiveActStatus = 'idle';
  private message = liveActStatusLabelDe('idle');
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private source: LiveActFaceSource | null = null;
  private raf = 0;
  private lastFrameAt = 0;
  private frame: LiveActFrameV1 | null = null;
  private pipelineStep: LiveActCalibratedStepV1 | null = null;
  private sequence = 0;
  private disposed = false;
  private visibilityHandler: (() => void) | null = null;
  private readonly limits: LiveActLimits;
  private readonly qualityProfile: LiveActQualityProfile;
  private readonly fpsCap: number;
  private output: LiveActAvatarOutput | null = null;
  private readonly statusListeners = new Set<LiveActStatusListener>();
  private readonly frameListeners = new Set<LiveActFrameListener>();
  private readonly diagnosticsListeners = new Set<LiveActDiagnosticsListener>();
  private readonly diagnosticsV2Listeners = new Set<LiveActDiagnosticsV2Listener>();
  private readonly denseFaceFeaturesListeners = new Set<LiveActDenseFaceFeaturesListener>();
  private readonly irisGazeListeners = new Set<LiveActIrisGazeListener>();
  private readonly hybridFaceListeners = new Set<LiveActHybridFaceListener>();
  private diagnosticsV2: LiveActDiagnosticsV2Snapshot | null = null;
  private denseFaceFeatures: LiveActDenseFaceFeaturesV1 | null = null;
  private irisGaze: LiveActIrisGazeV1 | null = null;
  private hybridFace: LiveActHybridFaceV1 | null = null;
  private neutralBaseline: LiveActNeutralBaselineV1 | null = null;
  private rangeCalibration: LiveActRangeCalibrationV1 | null = null;
  private personalProfile: LiveActCalibrationProfileV2 | null = null;
  /** Owner + character scope for Profile V2; incomplete ⇒ no persistent load/save. */
  private personalCalibrationScope: LiveActPersonalCalibrationScopeV1 | null = null;
  private readonly calibration: LiveActCalibrationController;
  private startGeneration = 0;
  private inferenceInFlight = 0;
  private droppedInferenceFrames = 0;
  private lastStatusEmitMs = 0;
  private pendingStatusCoalesce = false;
  private statusCoalesceTimer: ReturnType<typeof setTimeout> | null = null;
  private preferredDeviceId: string | undefined;
  private deviceChangeHandler: (() => void) | null = null;
  private retargetProfile: LiveActRetargetProfileV1 = DEFAULT_LIVEACT_RETARGET_PROFILE;

  constructor(
    private readonly sourceFactory: LiveActFaceSourceFactory = async (profile) => {
      const source = await createMediaPipeLiveActFaceSource(profile);
      if (!source) {
        throw new Error('unsupported');
      }
      return source;
    },
    limits: LiveActLimits = DEFAULT_LIVEACT_LIMITS,
  ) {
    this.limits = limits;
    this.qualityProfile = resolveLiveActQualityProfile({
      isMobile: isMobileHint(),
      maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
      limits,
    });
    this.fpsCap = this.qualityProfile.fpsCap;
    this.calibration = new LiveActCalibrationController({
      limits: this.limits,
      qualityProfile: this.qualityProfile,
      pausedMessageDe: PERSONAL_CALIBRATION_PAUSED_DE,
      sessionOnlyMessageDe: PERSONAL_CALIBRATION_SESSION_ONLY_DE,
      getNeutralBaseline: () => this.neutralBaseline,
      setNeutralBaseline: (value) => {
        this.neutralBaseline = value;
      },
      setRangeCalibration: (value) => {
        this.rangeCalibration = value;
      },
      clearPersonalProfile: () => {
        this.personalProfile = null;
      },
      applyPersonalProfile: (profile) => {
        this.applyPersonalProfile(profile);
      },
      getPersonalScope: () => this.personalCalibrationScope,
      emitStatus: (force) => {
        this.emitStatus(force);
      },
    });
    // No scope yet — fail closed (no shared `_default` profile load).
    this.emitStatus(true);
  }

  /**
   * Bind Personal Calibration persistence to authenticated owner + character.
   * Incomplete scope clears runtime personal profile and never loads `_default`.
   */
  setPersonalCalibrationScope(scope: LiveActPersonalCalibrationScopeV1 | null): void {
    const next =
      scope && isLiveActPersonalCalibrationScopeComplete(scope)
        ? {
            ownerLocalId: scope.ownerLocalId.trim(),
            characterLocalId: scope.characterLocalId.trim(),
          }
        : null;
    const prev = this.personalCalibrationScope;
    if (
      prev?.ownerLocalId === next?.ownerLocalId &&
      prev?.characterLocalId === next?.characterLocalId
    ) {
      return;
    }
    // Detach prior scoped profile immediately on switch / clear.
    this.personalProfile = null;
    this.personalCalibrationScope = next;
    this.reloadPersonalProfileFromStore();
    this.emitStatus(true);
  }

  /** @deprecated Use {@link setPersonalCalibrationScope}. Character-only is insufficient. */
  setCharacterLocalId(characterLocalId: string | null): void {
    if (!characterLocalId) {
      this.setPersonalCalibrationScope(null);
      return;
    }
    const owner = this.personalCalibrationScope?.ownerLocalId ?? '';
    this.setPersonalCalibrationScope(owner ? { ownerLocalId: owner, characterLocalId } : null);
  }

  getPersonalCalibrationProfile(): LiveActCalibrationProfileV2 | null {
    return this.personalProfile;
  }

  getPersonalCalibrationScope(): LiveActPersonalCalibrationScopeV1 | null {
    return this.personalCalibrationScope;
  }

  private reloadPersonalProfileFromStore(): void {
    if (!isLiveActPersonalCalibrationScopeComplete(this.personalCalibrationScope)) {
      this.personalProfile = null;
      return;
    }
    const loaded = loadLiveActPersonalCalibrationProfile(this.personalCalibrationScope);
    if (loaded.status === 'valid' && loaded.profile) {
      this.applyPersonalProfile(loaded.profile);
      return;
    }
    // Invalid/mismatched profiles must not apply silently.
    this.personalProfile = null;
  }

  private applyPersonalProfile(profile: LiveActCalibrationProfileV2): void {
    this.personalProfile = profile;
    const set = liveActCalibrationSetFromPersonalProfile(profile);
    this.neutralBaseline = set.neutral;
    this.rangeCalibration = set.range;
  }

  bindOutput(output: LiveActAvatarOutput | null): void {
    const swapped = output !== this.output;
    this.output = output;
    // Model swap must not leak prior applied values or #448 temporal state.
    if (!output) {
      this.diagnosticsV2 = null;
    }
    if (swapped) {
      // Temporal reset only — calibration baselines are product-owned separately.
      this.pipelineStep = null;
    }
  }

  /** First-party retarget profile (identity by default; no filename-based selection). */
  setRetargetProfile(profile: LiveActRetargetProfileV1 | null | undefined): void {
    this.retargetProfile = profile ?? DEFAULT_LIVEACT_RETARGET_PROFILE;
  }

  subscribeStatus(listener: LiveActStatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.getState());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  subscribeFrame(listener: LiveActFrameListener): () => void {
    this.frameListeners.add(listener);
    if (this.frame) listener(this.frame);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  subscribeDiagnostics(listener: LiveActDiagnosticsListener): () => void {
    this.diagnosticsListeners.add(listener);
    return () => {
      this.diagnosticsListeners.delete(listener);
    };
  }

  /** Diagnostics V2 stage trace (#397) — ref-friendly; no hot-path React state. */
  subscribeDiagnosticsV2(listener: LiveActDiagnosticsV2Listener): () => void {
    this.diagnosticsV2Listeners.add(listener);
    if (this.diagnosticsV2) listener(this.diagnosticsV2);
    return () => {
      this.diagnosticsV2Listeners.delete(listener);
    };
  }

  /**
   * Dense face features side-channel (#445).
   * Single access point for future #446/#447 — not part of LiveActFrameV1.
   */
  subscribeDenseFaceFeatures(listener: LiveActDenseFaceFeaturesListener): () => void {
    this.denseFaceFeaturesListeners.add(listener);
    if (this.denseFaceFeatures) listener(this.denseFaceFeatures);
    return () => {
      this.denseFaceFeaturesListeners.delete(listener);
    };
  }

  getDenseFaceFeatures(): LiveActDenseFaceFeaturesV1 | null {
    return this.denseFaceFeatures;
  }

  subscribeIrisGaze(listener: LiveActIrisGazeListener): () => void {
    this.irisGazeListeners.add(listener);
    if (this.irisGaze) listener(this.irisGaze);
    return () => {
      this.irisGazeListeners.delete(listener);
    };
  }

  getIrisGaze(): LiveActIrisGazeV1 | null {
    return this.irisGaze;
  }

  /**
   * Hybrid mouth/cheek/nose face side-channel (#447).
   * Semantic controls only — raw dense geometry stays out of LiveActFrameV1.
   */
  subscribeHybridFace(listener: LiveActHybridFaceListener): () => void {
    this.hybridFaceListeners.add(listener);
    if (this.hybridFace) listener(this.hybridFace);
    return () => {
      this.hybridFaceListeners.delete(listener);
    };
  }

  getHybridFace(): LiveActHybridFaceV1 | null {
    return this.hybridFace;
  }

  getDiagnosticsV2(): LiveActDiagnosticsV2Snapshot | null {
    return this.diagnosticsV2;
  }

  /** Session range gains from the last successful max pass; null until then. */
  getRangeCalibration(): LiveActRangeCalibrationV1 | null {
    return this.rangeCalibration;
  }

  getState(): LiveActEngineState {
    const cal = this.calibration.getSnapshot();
    return {
      status: this.status,
      message: this.message,
      frame: this.frame,
      fpsCap: this.fpsCap,
      qualityProfileId: this.qualityProfile.id,
      qualityProfileLabelDe: this.qualityProfile.labelDe,
      calibrationStatus: cal.calibrationStatus,
      calibrationMessage: cal.calibrationMessage,
      hasNeutralBaseline: this.neutralBaseline !== null,
      hasRangeCalibration: this.rangeCalibration !== null,
      canAdvanceCalibration: cal.canAdvanceCalibration,
      calibrationAdvanceLabelDe: cal.calibrationAdvanceLabelDe,
      calibrationStepPhase: cal.calibrationStepPhase,
      canStartCalibrationHold: cal.canStartCalibrationHold,
      canRetryCalibrationHold: cal.canRetryCalibrationHold,
      calibrationStepPeaks: cal.calibrationStepPeaks,
      calibrationCountdownSec: cal.calibrationCountdownSec,
      personalCalibrationActive: cal.personalCalibrationActive,
      personalCalibrationPhaseLabelDe: cal.personalCalibrationPhaseLabelDe,
      canSkipPersonalCalibrationPhase: cal.canSkipPersonalCalibrationPhase,
      hasPersonalCalibrationProfile: this.personalProfile !== null,
      droppedInferenceFrames: this.droppedInferenceFrames,
    };
  }

  /** Switch active camera device without releasing the global claim. */
  async switchCameraDevice(deviceId: string | undefined): Promise<void> {
    if (this.disposed) return;
    const sameDevice =
      deviceId === this.preferredDeviceId &&
      Boolean(this.stream?.getVideoTracks().some((track) => track.readyState === 'live'));
    if (sameDevice) return;
    this.preferredDeviceId = deviceId;
    if (this.status !== 'active' && this.status !== 'lost' && this.status !== 'paused') {
      return;
    }
    const gen = this.startGeneration;
    await this.reopenCameraStream(gen);
  }

  getQualityProfile(): LiveActQualityProfile {
    return this.qualityProfile;
  }

  /**
   * Engine/face-source input support only (#381) — never derived from avatar mesh.
   * Available before tracking starts (quality profile); face always true for MediaPipe Face.
   */
  getInputCapabilities(): LiveActInputCapabilities {
    return createLiveActInputCapabilities({
      face: true,
      headPose: this.qualityProfile.enableHeadPose,
      eyeGaze: true,
    });
  }

  /** Preview video element while tracking (engine remains stream owner). */
  getPreviewVideo(): HTMLVideoElement | null {
    return this.video;
  }

  private guardCalibrationStart(): LiveActCalibrationResult | null {
    if (this.disposed) {
      return { ok: false, messageDe: 'LiveAct ist nicht verfügbar.' };
    }
    if (this.status !== 'active' && this.status !== 'lost') {
      return { ok: false, messageDe: 'Kalibrierung erfordert aktives Tracking.' };
    }
    if (this.calibration.isRunning()) {
      return { ok: false, messageDe: 'Kalibrierung läuft bereits.' };
    }
    return null;
  }

  /**
   * Step 1: 30 valid neutral frames within 2 s (on failure the previous calibration is kept).
   * Then one max-pass expression at a time; the user advances with {@link advanceCalibration}.
   * Classic V1 / fallback path — prefer {@link calibratePersonalV2} for Premium Fidelity.
   */
  calibrate(): Promise<LiveActCalibrationResult> {
    const blocked = this.guardCalibrationStart();
    if (blocked) return Promise.resolve(blocked);
    return this.calibration.startClassic(liveActNeutralCalibrationPrompt());
  }

  /**
   * Premium Personal Calibration V2 (#449) — compact auto-advancing ~20–40 s session.
   * Persists a local fingerprint-bound profile (result carries `persisted`); V1 classic {@link calibrate} remains.
   */
  calibratePersonalV2(): Promise<LiveActCalibrationResult> {
    const blocked = this.guardCalibrationStart();
    if (blocked) return Promise.resolve(blocked);
    return this.calibration.startPersonalV2();
  }

  /** Skip current Personal V2 phase when allowed (motor limitation / N/A). */
  skipPersonalCalibrationPhase(): void {
    this.calibration.skipPersonalPhase();
  }

  /** Begin the countdown/hold for the current armed expression. */
  startCalibrationHold(): void {
    this.calibration.startHold();
  }

  /** Discard the last hold and wait for Start again. */
  retryCalibrationHold(): void {
    this.calibration.retryHold();
  }

  /**
   * Advance from review to the next expression, or finish after the last.
   * No-op until the hold is complete and reviewed.
   */
  advanceCalibration(): void {
    this.calibration.advance(LIVEACT_RANGE_CALIBRATION_STEPS.length);
  }

  /** Explicit user action only — never auto-start on construct/reload. */
  async start(deviceId?: string): Promise<void> {
    if (this.disposed) return;
    if (this.status === 'active' || this.status === 'starting') return;

    if (typeof deviceId === 'string' && deviceId.length > 0) {
      this.preferredDeviceId = deviceId;
    }

    const generation = ++this.startGeneration;

    if (activeLiveActEngine && activeLiveActEngine !== this) {
      activeLiveActEngine.stop();
    }
    claimLiveActCamera(this);
    activeLiveActEngine = this;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.setStatus('unsupported', liveActStatusLabelDe('unsupported'));
      this.releaseActiveClaim();
      return;
    }

    this.setStatus('starting', liveActStatusLabelDe('starting'));

    try {
      this.stream = await this.openCameraStream();
    } catch (error) {
      if (generation !== this.startGeneration) return;
      const classified = classifyCameraOpenError(error);
      this.setStatus(classified.status, classified.customMessage ?? liveActStatusLabelDe(classified.status));
      this.releaseActiveClaim();
      return;
    }

    if (this.disposed || activeLiveActEngine !== this || generation !== this.startGeneration) {
      this.cleanupMedia();
      return;
    }

    try {
      this.source = await this.sourceFactory(this.qualityProfile);
    } catch {
      this.cleanupMedia();
      this.setStatus('unsupported', liveActStatusLabelDe('unsupported'));
      this.releaseActiveClaim();
      return;
    }

    if (this.disposed || activeLiveActEngine !== this || generation !== this.startGeneration) {
      this.cleanupMedia();
      return;
    }

    this.video = createMutedPreviewVideo(this.stream);
    await this.video.play().catch(() => undefined);

    if (generation !== this.startGeneration) {
      this.cleanupMedia();
      return;
    }

    this.attachRuntimeListeners();

    this.setStatus('active', liveActStatusLabelDe('active'));
    this.lastFrameAt = 0;
    this.droppedInferenceFrames = 0;
    this.loop();
  }

  stop(): void {
    if (this.disposed) return;
    this.startGeneration += 1;
    this.calibration.cancel('LiveAct gestoppt.');
    this.cancelLoop();
    this.cleanupMedia();
    this.clearRuntimeSamples();
    this.output?.resetLiveActPose();
    this.releaseActiveClaim();
    this.setStatus('stopped', liveActStatusLabelDe('stopped'));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.startGeneration += 1;
    this.calibration.cancel('LiveAct beendet.');
    this.neutralBaseline = null;
    this.rangeCalibration = null;
    this.personalProfile = null;
    this.calibration.resetForDispose();
    this.cancelLoop();
    this.cleanupMedia();
    this.clearRuntimeSamples();
    this.output = null;
    this.statusListeners.clear();
    this.frameListeners.clear();
    this.diagnosticsListeners.clear();
    this.diagnosticsV2Listeners.clear();
    this.denseFaceFeaturesListeners.clear();
    this.irisGazeListeners.clear();
    this.hybridFaceListeners.clear();
    this.releaseActiveClaim();
    this.setStatus('idle', liveActStatusLabelDe('idle'));
  }

  /** Test helper: push one sample through map/smooth without camera. */
  ingestSampleForTests(sample: LiveActSourceSample, timestampMs = 0): LiveActFrameV1 {
    return this.processSample(sample, timestampMs, null, null, null);
  }

  /** Test helper: inject dense features without MediaPipe (#445). */
  ingestDenseFaceFeaturesForTests(frame: LiveActDenseFaceFeaturesV1): void {
    assertDenseFaceFeaturesLocalOnly(frame);
    this.denseFaceFeatures = frame;
    notifySet(this.denseFaceFeaturesListeners, frame);
  }

  private clearRuntimeSamples(): void {
    this.frame = null;
    this.pipelineStep = null;
    this.diagnosticsV2 = null;
    this.denseFaceFeatures = null;
    this.irisGaze = null;
    this.hybridFace = null;
  }

  private releaseActiveClaim(): void {
    if (activeLiveActEngine === this) {
      activeLiveActEngine = null;
    }
    releaseLiveActCamera(this);
  }

  private loop = (): void => {
    if (this.disposed || this.status === 'stopped' || this.status === 'idle') return;
    this.raf = requestAnimationFrame(this.loop);

    if (this.status === 'paused') return;
    const video = this.video;
    const source = this.source;
    if (!video || !source || video.readyState < 2) return;

    const now = performance.now();
    const minDelta = 1000 / Math.max(1, this.fpsCap);
    if (now - this.lastFrameAt < minDelta) return;
    this.lastFrameAt = now;

    if (shouldDropLiveActInferenceTick(this.inferenceInFlight)) {
      this.droppedInferenceFrames += 1;
      this.scheduleCoalescedStatusEmit();
      return;
    }

    this.inferenceInFlight += 1;
    let detect;
    try {
      detect = source.detect(video, now);
    } catch (error) {
      console.warn('[liveact] detect failed', error);
      this.setStatus('error', liveActStatusLabelDe('error'));
      this.stop();
      return;
    } finally {
      this.inferenceInFlight = Math.max(0, this.inferenceInFlight - 1);
    }

    const primary = selectPrimaryLiveActFaceIndex(detect.samples);
    const sample =
      primary >= 0
        ? { ...detect.samples[primary], faceIndex: primary, faceCount: detect.samples.length }
        : createEmptyLiveActSourceSample();

    const diagnosticsRaw =
      primary >= 0 && detect.diagnostics[primary]
        ? detect.diagnostics[primary]
        : createEmptyLiveActFaceDiagnosticsFrame({ timestampMs: now, sequence: this.sequence + 1 });

    const denseRaw =
      primary >= 0 && detect.denseFeatures[primary] ? detect.denseFeatures[primary] : null;

    const irisRaw =
      primary >= 0 && detect.irisGaze[primary] ? detect.irisGaze[primary] : null;

    this.processSample(sample, now, diagnosticsRaw, denseRaw, irisRaw);
  };

  private tickCalibration(sample: LiveActSourceSample): void {
    this.calibration.tick(sample);
  }

  private processSample(
    sample: LiveActSourceSample,
    timestampMs: number,
    diagnosticsSeed: LiveActFaceDiagnosticsFrameV1 | null,
    denseSeed: LiveActDenseFaceFeaturesV1 | null,
    irisSeed: LiveActIrisGazeV1 | null,
  ): LiveActFrameV1 {
    this.sequence += 1;

    // #447 Orientation authority = anatomical.
    // Fuse RAW anatomical semantic + RAW anatomical dense, then mirror ONCE.
    // Never fuse mirrored semantic against unmirrored dense (L/R mismatch).
    const denseForHybrid: LiveActDenseFaceFeaturesV1 | null = denseSeed
      ? {
          ...denseSeed,
          sequence: this.sequence,
          timestampMs,
          presence: denseSeed.presence,
        }
      : null;
    const hybrid = solveHybridFace({
      semanticFace: sample.face,
      dense: denseForHybrid,
      sequence: this.sequence,
      timestampMs,
      denseSequence: denseForHybrid?.sequence ?? null,
    });
    assertHybridFaceLocalOnly(hybrid);
    this.hybridFace = hybrid;
    notifySet(this.hybridFaceListeners, hybrid);

    const anatomicalFused: LiveActSourceSample = {
      ...sample,
      face: applyHybridFaceToSemantic(sample.face, hybrid),
    };
    // Single mirror point — avatar orientation for map/calibrate/output.
    const oriented = LIVEACT_MIRROR_AVATAR
      ? mirrorLiveActSourceSample(anatomicalFused)
      : anatomicalFused;

    const mapped = mapLiveActSourceSample(oriented, {
      timestampMs,
      sequence: this.sequence,
      limits: this.limits,
    });

    this.tickCalibration(oriented);

    const step = stepLiveActCalibratedFrame(
      this.pipelineStep,
      mapped,
      { neutral: this.neutralBaseline, range: this.rangeCalibration },
      this.limits,
      'adaptive',
      this.personalProfile,
    );
    this.pipelineStep = step;
    const { smoothed, calibrated } = step;
    assertLiveActFrameLocalOnly(calibrated);
    this.frame = calibrated;
    const retargeted = applyLiveActRetargetProfile(calibrated, this.retargetProfile);
    this.output?.applyLiveActFrame(retargeted);
    // #451 Premium PerformanceFace — only writes when bind report is premiumEligible.
    const performanceWeights = drivePerformanceFaceWeights({
      hybrid: this.hybridFace,
      face: retargeted.face,
    });
    this.output?.applyPerformanceFaceWeights(performanceWeights);
    notifySet(this.frameListeners, calibrated);

    const applied = this.output
      ? this.output.getAppliedDiagnostics()
      : createUnavailableLiveActAppliedValues();

    const diagnosticsV2 = createLiveActDiagnosticsV2Snapshot({
      timestampMs,
      sequence: this.sequence,
      trackingLost: mapped.trackingLost,
      // RAW remains pre-hybrid tracker sample; mapped includes hybrid face controls.
      raw: snapshotLiveActDiagnosticsV2FromSample(sample),
      mapped: snapshotLiveActDiagnosticsV2FromFrame(mapped),
      smoothed: snapshotLiveActDiagnosticsV2FromFrame(smoothed),
      calibrated: snapshotLiveActDiagnosticsV2FromFrame(calibrated),
      retargeted: snapshotLiveActDiagnosticsV2FromFrame(retargeted),
      applied,
    });
    assertLiveActDiagnosticsV2LocalOnly(diagnosticsV2);
    this.diagnosticsV2 = diagnosticsV2;
    notifySet(this.diagnosticsV2Listeners, diagnosticsV2);

    const { diagnostics, dense, iris } = buildLiveActSideChannels({
      sequence: this.sequence,
      timestampMs,
      trackingLost: mapped.trackingLost,
      sample,
      diagnosticsSeed,
      denseSeed,
      irisSeed,
    });
    notifySet(this.diagnosticsListeners, diagnostics);
    assertLiveActFrameLocalOnly(calibrated);
    this.denseFaceFeatures = dense;
    notifySet(this.denseFaceFeaturesListeners, dense);
    this.irisGaze = iris;
    notifySet(this.irisGazeListeners, iris);

    if (mapped.trackingLost) {
      if (this.status !== 'lost') this.setStatus('lost', liveActStatusLabelDe('lost'));
    } else if (this.status === 'lost') {
      this.setStatus('active', liveActStatusLabelDe('active'));
    } else {
      this.emitStatus(false);
    }

    return calibrated;
  }

  private async openCameraStream(): Promise<MediaStream> {
    const videoConstraints: MediaTrackConstraints = {
      facingMode: 'user',
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: this.fpsCap, max: this.fpsCap },
    };
    if (this.preferredDeviceId) {
      videoConstraints.deviceId = { exact: this.preferredDeviceId };
      delete videoConstraints.facingMode;
    }
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: videoConstraints,
    });
  }

  private async reopenCameraStream(generation: number): Promise<void> {
    this.cleanupStreamOnly();
    if (generation !== this.startGeneration || this.disposed) return;
    try {
      this.stream = await this.openCameraStream();
    } catch {
      this.setStatus('unsupported', 'Kamera nicht verfügbar.');
      this.stop();
      return;
    }
    if (generation !== this.startGeneration || this.disposed) {
      this.cleanupStreamOnly();
      return;
    }
    this.video = createMutedPreviewVideo(this.stream);
    await this.video.play().catch(() => undefined);
    if (generation !== this.startGeneration) {
      this.cleanupStreamOnly();
    }
  }

  private attachRuntimeListeners(): void {
    if (typeof document !== 'undefined' && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (typeof document === 'undefined') return;
        if (document.visibilityState === 'hidden') {
          if (this.status === 'active') {
            this.setStatus('paused', liveActStatusLabelDe('paused'));
          }
        } else if (this.status === 'paused') {
          this.setStatus('active', liveActStatusLabelDe('active'));
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && !this.deviceChangeHandler) {
      this.deviceChangeHandler = () => {
        if (this.status !== 'active' && this.status !== 'lost' && this.status !== 'paused') {
          return;
        }
        void this.switchCameraDevice(this.preferredDeviceId);
      };
      navigator.mediaDevices.addEventListener('devicechange', this.deviceChangeHandler);
    }
  }

  private cleanupStreamOnly(): void {
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private cancelLoop(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private cleanupMedia(): void {
    if (this.statusCoalesceTimer !== null) {
      clearTimeout(this.statusCoalesceTimer);
      this.statusCoalesceTimer = null;
    }
    this.pendingStatusCoalesce = false;
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.deviceChangeHandler && typeof navigator !== 'undefined' && navigator.mediaDevices) {
      navigator.mediaDevices.removeEventListener('devicechange', this.deviceChangeHandler);
      this.deviceChangeHandler = null;
    }
    try {
      this.source?.dispose();
    } catch {
      // ignore
    }
    this.source = null;
    this.cleanupStreamOnly();
    this.inferenceInFlight = 0;
  }

  private setStatus(status: LiveActStatus, message: string): void {
    this.status = status;
    this.message = message;
    this.emitStatus(true);
  }

  private scheduleCoalescedStatusEmit(): void {
    if (this.pendingStatusCoalesce || this.statusCoalesceTimer !== null) return;
    this.pendingStatusCoalesce = true;
    const delay = Math.max(50, 1000 / 5);
    this.statusCoalesceTimer = setTimeout(() => {
      this.statusCoalesceTimer = null;
      this.pendingStatusCoalesce = false;
      this.emitStatus(false);
    }, delay);
  }

  private emitStatus(force: boolean): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && shouldThrottleLiveActUiStatus(this.lastStatusEmitMs, now)) {
      this.scheduleCoalescedStatusEmit();
      return;
    }
    this.lastStatusEmitMs = now;
    notifySet(this.statusListeners, this.getState());
  }
}
```

### src/infrastructure/character/liveact/liveact-engine.ts:938

```ts
export function createIdleLiveActFrame(): LiveActFrameV1 {
  return createNeutralLiveActFrame({ timestampMs: 0, sequence: 0, trackingLost: true });
}
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:19

```ts
export type LiveActCalibrationStatus = 'idle' | 'running' | 'success' | 'failed';
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:21

```ts
export interface LiveActCalibrationResult {
  ok: boolean;
  messageDe: string;
  /**
   * Premium V2 only: whether device-local profile persistence succeeded.
   * `false` = capture applied for this session only (no false “gespeichert”).
   */
  persisted?: boolean;
}
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:31

```ts
export interface LiveActEngineState {
  status: LiveActStatus;
  message: string;
  frame: LiveActFrameV1 | null;
  fpsCap: number;
  qualityProfileId: LiveActQualityProfile['id'];
  qualityProfileLabelDe: string;
  calibrationStatus: LiveActCalibrationStatus;
  calibrationMessage: string;
  hasNeutralBaseline: boolean;
  /** Max pass succeeded — at least one face channel carries a range gain. */
  hasRangeCalibration: boolean;
  /** True while review phase — Weiter / Fertig unlocked. */
  canAdvanceCalibration: boolean;
  /** Label for the advance control while in review; null otherwise. */
  calibrationAdvanceLabelDe: 'Weiter' | 'Fertig' | null;
  /** armed = wait for Start; holding = countdown; review = show peaks. Null outside range steps. */
  calibrationStepPhase: LiveActRangeStepPhase | null;
  /** True when Start is available for the current expression. */
  canStartCalibrationHold: boolean;
  /** True when Wiederholen is available (review). */
  canRetryCalibrationHold: boolean;
  /** Peak RAW values for the focus channels of the current step (after hold). */
  calibrationStepPeaks: readonly LiveActCalibrationStepPeakV1[];
  /**
   * Whole seconds left in the current hold (neutral or holding). Null when not counting down.
   */
  calibrationCountdownSec: number | null;
  /** Premium Personal Calibration V2 (#449) in progress. */
  personalCalibrationActive: boolean;
  /** Current V2 phase label (DE), null when inactive. */
  personalCalibrationPhaseLabelDe: string | null;
  /** True when Skip is available for the current V2 phase. */
  canSkipPersonalCalibrationPhase: boolean;
  /** Valid local Profile V2 loaded or just captured. */
  hasPersonalCalibrationProfile: boolean;
  /** Inference ticks dropped due to in-flight backpressure (UI-throttled metric). */
  droppedInferenceFrames: number;
}
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:71

```ts
export type LiveActStatusListener = (state: LiveActEngineState) => void;
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:72

```ts
export type LiveActFrameListener = (frame: LiveActFrameV1) => void;
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:73

```ts
export type LiveActDiagnosticsListener = (frame: LiveActFaceDiagnosticsFrameV1) => void;
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:74

```ts
export type LiveActDiagnosticsV2Listener = (snapshot: LiveActDiagnosticsV2Snapshot) => void;
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:76

```ts
export type LiveActDenseFaceFeaturesListener = (frame: LiveActDenseFaceFeaturesV1) => void;
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:78

```ts
export type LiveActIrisGazeListener = (gaze: LiveActIrisGazeV1) => void;
```

### src/infrastructure/character/liveact/liveact-engine.types.ts:79

```ts
export type LiveActHybridFaceListener = (frame: LiveActHybridFaceV1) => void;
```

### src/infrastructure/character/liveact/liveact-eye-bone-aliases.ts:30

```ts
export function resolveLiveActEyeBones(root: THREE.Object3D): {
  left: THREE.Object3D | null;
  right: THREE.Object3D | null;
} {
  const leftSet = new Set<string>(LEFT_EYE_ALIASES);
  const rightSet = new Set<string>(RIGHT_EYE_ALIASES);
  let left: THREE.Object3D | null = null;
  let right: THREE.Object3D | null = null;

  root.traverse((object) => {
    if (!(object instanceof THREE.Bone)) return;
    const key = normalizeBoneName(object.name);
    if (!left && leftSet.has(key)) left = object;
    if (!right && rightSet.has(key)) right = object;
  });

  return { left, right };
}
```

### src/infrastructure/character/liveact/liveact-face-diagnostics.ts:44

```ts
export function mapMediaPipeLandmarksToLiveActDiagnostics(input: {
  landmarks: readonly NormalizedLandmarkLike[] | undefined;
  connections: {
    faceOval: readonly ConnectionLike[];
    lips: readonly ConnectionLike[];
    leftEye: readonly ConnectionLike[];
    rightEye: readonly ConnectionLike[];
    leftEyebrow: readonly ConnectionLike[];
    rightEyebrow: readonly ConnectionLike[];
  };
  timestampMs: number;
  sequence: number;
  faceIndex: number;
  faceCount: number;
  trackingLost: boolean;
}): LiveActFaceDiagnosticsFrameV1 {
  if (input.trackingLost || !input.landmarks || input.landmarks.length === 0) {
    return createEmptyLiveActFaceDiagnosticsFrame({
      timestampMs: input.timestampMs,
      sequence: input.sequence,
    });
  }

  const landmarks: LiveActFaceLandmark2d[] = input.landmarks.map((lm) => ({
    x: typeof lm.x === 'number' && Number.isFinite(lm.x) ? lm.x : 0,
    y: typeof lm.y === 'number' && Number.isFinite(lm.y) ? lm.y : 0,
  }));

  const contours: LiveActFaceDiagnosticsContours = {
    faceOval: polylineFromConnections(input.landmarks, input.connections.faceOval),
    lips: polylineFromConnections(input.landmarks, input.connections.lips),
    leftEye: polylineFromConnections(input.landmarks, input.connections.leftEye),
    rightEye: polylineFromConnections(input.landmarks, input.connections.rightEye),
    leftEyebrow: polylineFromConnections(input.landmarks, input.connections.leftEyebrow),
    rightEyebrow: polylineFromConnections(input.landmarks, input.connections.rightEyebrow),
  };

  const frame: LiveActFaceDiagnosticsFrameV1 = {
    contractVersion: 'SagaTreeLiveActFaceDiagnosticsV1',
    timestampMs: input.timestampMs,
    sequence: input.sequence,
    trackingLost: false,
    faceIndex: input.faceIndex,
    faceCount: input.faceCount,
    landmarks,
    contours,
  };
  assertLiveActFaceDiagnosticsLocalOnly(frame);
  return frame;
}
```

### src/infrastructure/character/liveact/liveact-morph-target-index.ts:8

```ts
export interface LiveActMorphTargetBinding {
  mesh: THREE.Mesh;
  index: number;
}
```

### src/infrastructure/character/liveact/liveact-morph-target-index.ts:13

```ts
export type LiveActMorphTargetIndex = ReadonlyMap<string, readonly LiveActMorphTargetBinding[]>;
```

### src/infrastructure/character/liveact/liveact-morph-target-index.ts:16

```ts
export function buildLiveActMorphTargetIndex(root: THREE.Object3D): LiveActMorphTargetIndex {
  const map = new Map<string, LiveActMorphTargetBinding[]>();

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const dictionary = object.morphTargetDictionary;
    const influences = object.morphTargetInfluences;
    if (!dictionary || !influences) return;
    for (const [name, index] of Object.entries(dictionary)) {
      if (typeof index !== 'number') continue;
      const list = map.get(name) ?? [];
      list.push({ mesh: object, index });
      map.set(name, list);
    }
  });

  return map;
}
```

### src/infrastructure/character/liveact/liveact-morph-target-index.ts:35

```ts
export function listLiveActMorphTargetNames(index: LiveActMorphTargetIndex): string[] {
  return [...index.keys()].sort();
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:20

```ts
export interface LiveActLookAtGazeScaleDeg {
  horizontal: number;
  up: number;
  down: number;
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:35

```ts
export function liveActLookAtGazeScaleDeg(applier: VRMLookAtApplier): LiveActLookAtGazeScaleDeg {
  const fallback = LIVEACT_LOOKAT_FALLBACK_INPUT_MAX_DEG;
  const inputMax = (map: VRMLookAtRangeMap): number => positiveOr(map.inputMaxValue, fallback);
  if (applier instanceof VRMLookAtBoneApplier) {
    // three-vrm's bone applier reads rangeMapVerticalDown for pitch < 0 (up) and
    // rangeMapVerticalUp for pitch > 0 (down); pinned by scripts/liveact-fidelity-check.mjs.
    return {
      horizontal: inputMax(applier.rangeMapHorizontalOuter),
      up: inputMax(applier.rangeMapVerticalDown),
      down: inputMax(applier.rangeMapVerticalUp),
    };
  }
  if (applier instanceof VRMLookAtExpressionApplier) {
    const fullWeightInput = (map: VRMLookAtRangeMap): number =>
      inputMax(map) * Math.min(1, 1 / positiveOr(map.outputScale, 1));
    return {
      horizontal: fullWeightInput(applier.rangeMapHorizontalOuter),
      up: fullWeightInput(applier.rangeMapVerticalUp),
      down: fullWeightInput(applier.rangeMapVerticalDown),
    };
  }
  return { horizontal: fallback, up: fallback, down: fallback };
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:59

```ts
export function applyLiveActHeadRotation(
  headBone: THREE.Object3D | null,
  restQuaternion: THREE.Quaternion,
  head: LiveActHeadPose,
  scratchEuler: THREE.Euler,
  scratchQuaternion: THREE.Quaternion,
): void {
  if (!headBone) return;
  scratchEuler.set(head.pitch, head.yaw, head.roll, 'YXZ');
  scratchQuaternion.setFromEuler(scratchEuler);
  headBone.quaternion.copy(restQuaternion).multiply(scratchQuaternion);
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:79

```ts
export function applyLiveActVrmEyeLookAt(
  vrm: VRM | undefined,
  eyeLeft: LiveActEyeGaze,
  eyeRight: LiveActEyeGaze,
): void {
  const lookAt = vrm?.lookAt;
  if (!lookAt) return;
  const x = (eyeLeft.x + eyeRight.x) * 0.5;
  const y = (eyeLeft.y + eyeRight.y) * 0.5;
  const scale = liveActLookAtGazeScaleDeg(lookAt.applier);
  lookAt.yaw = x * scale.horizontal;
  lookAt.pitch = -y * (y >= 0 ? scale.up : scale.down);
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:93

```ts
export function applyLiveActEyeBoneGaze(
  leftEye: THREE.Object3D | null,
  rightEye: THREE.Object3D | null,
  leftRest: THREE.Quaternion,
  rightRest: THREE.Quaternion,
  eyeLeft: LiveActEyeGaze,
  eyeRight: LiveActEyeGaze,
  scratchEuler: THREE.Euler,
  scratchQuaternion: THREE.Quaternion,
): void {
  if (leftEye) {
    scratchEuler.set(eyeLeft.y * 0.35, eyeLeft.x * 0.35, 0, 'YXZ');
    scratchQuaternion.setFromEuler(scratchEuler);
    leftEye.quaternion.copy(leftRest).multiply(scratchQuaternion);
  }
  if (rightEye) {
    scratchEuler.set(eyeRight.y * 0.35, eyeRight.x * 0.35, 0, 'YXZ');
    scratchQuaternion.setFromEuler(scratchEuler);
    rightEye.quaternion.copy(rightRest).multiply(scratchQuaternion);
  }
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:115

```ts
export function resetLiveActHeadRotation(
  headBone: THREE.Object3D | null,
  restQuaternion: THREE.Quaternion,
): void {
  if (!headBone) return;
  headBone.quaternion.copy(restQuaternion);
}
```

### src/infrastructure/character/liveact/liveact-pose-drive.ts:123

```ts
export function resetLiveActEyeBoneGaze(
  leftEye: THREE.Object3D | null,
  rightEye: THREE.Object3D | null,
  leftRest: THREE.Quaternion,
  rightRest: THREE.Quaternion,
): void {
  if (leftEye) leftEye.quaternion.copy(leftRest);
  if (rightEye) rightEye.quaternion.copy(rightRest);
}
```

### src/infrastructure/character/liveact/liveact-retarget-profile-registry.ts:15

```ts
export interface LiveActRetargetProfileSelectionInput {
  /** Validated avatar capability matrix from the bound output adapter. */
  avatarCapabilities: LiveActAvatarCapabilities | null;
  /**
   * Optional evidence note for future QA-documented overrides.
   * Unused while identity is the shipped default (#403).
   */
  evidenceNote?: string | null;
}
```

### src/infrastructure/character/liveact/liveact-retarget-profile-registry.ts:29

```ts
export function resolveLiveActRetargetProfile(
  _input: LiveActRetargetProfileSelectionInput,
): LiveActRetargetProfileV1 {
  return createIdentityLiveActRetargetProfile();
}
```

### src/infrastructure/character/liveact/liveact-rig-debug.ts:11

```ts
export interface LiveActRigDebugController {
  /** Rebind after model load/swap; pass null when model removed. */
  bindModelRoot(root: THREE.Object3D | null): void;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
  hasSkeleton(): boolean;
  /** Hide helper during portrait capture (restores prior visibility after). */
  runWithoutHelper<T>(fn: () => T): T;
  dispose(): void;
}
```

### src/infrastructure/character/liveact/liveact-rig-debug.ts:36

```ts
export function createLiveActRigDebugController(scene: THREE.Scene): LiveActRigDebugController {
  let modelRoot: THREE.Object3D | null = null;
  let helper: SkeletonHelper | null = null;
  let enabled = false;

  const removeHelper = (): void => {
    if (!helper) return;
    scene.remove(helper);
    helper.geometry.dispose();
    if (helper.material instanceof THREE.Material) {
      helper.material.dispose();
    }
    helper = null;
  };

  const rebuildHelper = (): void => {
    removeHelper();
    if (!modelRoot) return;
    const skinned = findPrimarySkinnedMesh(modelRoot);
    if (!skinned || !skinned.skeleton?.bones?.length) return;
    helper = new SkeletonHelper(skinned);
    helper.userData.sagatreeLiveActRigDebug = true;
    // Draw through the mesh so the debug overlay is actually visible.
    const materials = Array.isArray(helper.material) ? helper.material : [helper.material];
    for (const mat of materials) {
      if (mat && 'depthTest' in mat) {
        mat.depthTest = false;
        mat.depthWrite = false;
      }
    }
    helper.renderOrder = 10;
    helper.visible = enabled;
    scene.add(helper);
  };

  return {
    bindModelRoot(root) {
      modelRoot = root;
      rebuildHelper();
    },
    setEnabled(next) {
      enabled = next;
      if (helper) {
        helper.visible = next;
        return;
      }
      if (next && modelRoot) rebuildHelper();
    },
    isEnabled() {
      return enabled;
    },
    hasSkeleton() {
      if (!modelRoot) return false;
      return Boolean(findPrimarySkinnedMesh(modelRoot));
    },
    runWithoutHelper(fn) {
      if (helper) helper.visible = false;
      try {
        return fn();
      } finally {
        if (helper) helper.visible = enabled;
      }
    },
    dispose() {
      enabled = false;
      modelRoot = null;
      removeHelper();
    },
  };
}
```

### src/infrastructure/character/liveact/liveact-session-transport.ts:26

```ts
export type LiveActRemoteApplyTarget = {
  applyLiveActFrame(frame: LiveActFrameV1): void;
  resetLiveActPose(): void;
};
```

### src/infrastructure/character/liveact/liveact-session-transport.ts:31

```ts
export type LiveActSessionTransportOptions = {
  readonly mediaPlane: SessionMediaPlane;
  /** Subscribe calibrated frames from LiveActEngine.subscribeFrame. */
  readonly subscribeLocalFrame: (listener: (frame: LiveActFrameV1) => void) => () => void;
  /** Authoritative userId → characterId. */
  readonly getRosterByUserId: () => Readonly<Record<string, string>>;
  /** Resolve avatar output for a character (remote apply). */
  readonly getOutputForCharacter: (characterId: string) => LiveActRemoteApplyTarget | null;
  readonly canPublish: boolean;
  readonly nowMs?: () => number;
  readonly maxSendHz?: number;
};
```

### src/infrastructure/character/liveact/liveact-session-transport.ts:44

```ts
export class LiveActSessionTransport {
  private unsubLocal: (() => void) | null = null;
  private unsubData: (() => void) | null = null;
  private lastSendMs = 0;
  private lastSentSequence = 0;
  private readonly remoteByIdentity = new Map<string, LiveActRemoteConsumerState>();
  private readonly nowMs: () => number;
  private readonly minSendIntervalMs: number;

  constructor(private readonly options: LiveActSessionTransportOptions) {
    this.nowMs = options.nowMs ?? (() => Date.now());
    const hz = options.maxSendHz ?? LIVEACT_NETWORK_MAX_SEND_HZ;
    this.minSendIntervalMs = Math.max(1, Math.floor(1000 / hz));
  }

  start(): void {
    this.stop();
    if (this.options.canPublish) {
      this.unsubLocal = this.options.subscribeLocalFrame((frame) => {
        void this.publishFrame(frame);
      });
    }
    this.unsubData = this.options.mediaPlane.subscribeLiveActData((message) => {
      if (message.topic !== LIVEACT_NETWORK_TOPIC) return;
      this.onRemotePayload(message.publisherIdentity, message.payload);
    });
  }

  stop(): void {
    this.unsubLocal?.();
    this.unsubLocal = null;
    this.unsubData?.();
    this.unsubData = null;
    for (const [identity, state] of this.remoteByIdentity) {
      this.clearPublisher(identity, state);
    }
    this.remoteByIdentity.clear();
  }

  private async publishFrame(frame: LiveActFrameV1): Promise<void> {
    if (!this.options.canPublish) return;
    const now = this.nowMs();
    if (now - this.lastSendMs < this.minSendIntervalMs) return;
    if (frame.sequence <= this.lastSentSequence && !frame.trackingLost) return;
    const network = encodeLiveActNetworkFrame(frame);
    const ok = await this.options.mediaPlane.publishLiveActData(
      serializeLiveActNetworkFrame(network),
    );
    if (ok) {
      this.lastSendMs = now;
      this.lastSentSequence = frame.sequence;
    }
  }

  private onRemotePayload(publisherIdentity: string, payload: string): void {
    const decoded = parseLiveActNetworkFrameJson(payload);
    if (!decoded.ok) return;

    const characterId = resolveRemoteLiveActCharacterId({
      publisherIdentity,
      rosterByUserId: this.options.getRosterByUserId(),
    });
    if (!characterId) return;

    const output = this.options.getOutputForCharacter(characterId);
    if (!output) return;

    let state =
      this.remoteByIdentity.get(publisherIdentity) ?? createLiveActRemoteConsumerState();
    const accepted = acceptLiveActRemoteFrame({
      state,
      network: decoded.frame,
      liveAct: decoded.liveAct,
      nowWallMs: this.nowMs(),
    });
    this.remoteByIdentity.set(publisherIdentity, accepted.state);

    if (accepted.result.action === 'drop') return;
    if (accepted.result.action === 'neutral') {
      output.resetLiveActPose();
      output.applyLiveActFrame(accepted.result.frame);
      return;
    }
    output.applyLiveActFrame(accepted.result.frame);
  }

  private clearPublisher(
    identity: string,
    state: LiveActRemoteConsumerState,
  ): void {
    const cleared = clearLiveActRemoteConsumer(state);
    const characterId = resolveRemoteLiveActCharacterId({
      publisherIdentity: identity,
      rosterByUserId: this.options.getRosterByUserId(),
    });
    if (!characterId) return;
    const output = this.options.getOutputForCharacter(characterId);
    if (!output) return;
    output.resetLiveActPose();
    if (cleared.result.action === 'neutral' || cleared.result.action === 'apply') {
      output.applyLiveActFrame(cleared.result.frame);
    }
  }
}
```

### src/infrastructure/character/liveact/mediapipe-dense-semantic-points-v1.ts:24

```ts
export const MEDIAPIPE_DENSE_SEMANTIC_POINTS_VERSION =
  'MediaPipeDenseSemanticPointsV1' as const;
```

### src/infrastructure/character/liveact/mediapipe-dense-semantic-points-v1.ts:58

```ts
export interface MediaPipeDenseExtensionEntryV1 {
  readonly pointId: DenseSemanticPointId;
  readonly landmarkIndices: readonly number[];
  readonly kind: MediaPipeFaceAnchorMapEntryV1['kind'];
}
```

### src/infrastructure/character/liveact/mediapipe-dense-semantic-points-v1.ts:64

```ts
export const MEDIAPIPE_DENSE_EXTENSION_MAP_V1: readonly MediaPipeDenseExtensionEntryV1[] = [
  // Upper lip stations (anatomical left → right)
  { pointId: 'lipUpperOuterLeft', landmarkIndices: [291, 312], kind: 'midpoint' },
  { pointId: 'lipUpperInnerLeft', landmarkIndices: [311, 312], kind: 'midpoint' },
  { pointId: 'lipUpperInnerRight', landmarkIndices: [81, 82], kind: 'midpoint' },
  { pointId: 'lipUpperOuterRight', landmarkIndices: [61, 82], kind: 'midpoint' },
  // Lower lip stations
  { pointId: 'lipLowerOuterLeft', landmarkIndices: [291, 321], kind: 'midpoint' },
  { pointId: 'lipLowerInnerLeft', landmarkIndices: [321, 405], kind: 'midpoint' },
  { pointId: 'lipLowerInnerRight', landmarkIndices: [91, 181], kind: 'midpoint' },
  { pointId: 'lipLowerOuterRight', landmarkIndices: [61, 91], kind: 'midpoint' },
  // Nose bridge / alar (tip already from anchors)
  { pointId: 'noseBridge', landmarkIndices: [6, 168], kind: 'midpoint' },
  { pointId: 'noseAlarLeft', landmarkIndices: [129, 358], kind: 'midpoint' },
  { pointId: 'noseAlarRight', landmarkIndices: [102, 49], kind: 'midpoint' },
  // Cheeks
  { pointId: 'cheekLeft', landmarkIndices: [425, 427], kind: 'midpoint' },
  { pointId: 'cheekRight', landmarkIndices: [205, 207], kind: 'midpoint' },
  // Nasolabial proxies
  { pointId: 'nasolabialLeft', landmarkIndices: [410, 287], kind: 'midpoint' },
  { pointId: 'nasolabialRight', landmarkIndices: [186, 57], kind: 'midpoint' },
  // Jaw
  { pointId: 'jawLeft', landmarkIndices: [397, 365], kind: 'midpoint' },
  { pointId: 'jawRight', landmarkIndices: [172, 136], kind: 'midpoint' },
] as const;
```

### src/infrastructure/character/liveact/mediapipe-dense-semantic-points-v1.ts:154

```ts
export function mapMediaPipeLandmarksToDenseSemanticGeometry(input: {
  landmarks: readonly NormalizedLandmark2dLike[] | undefined;
  faceConfidence?: number;
}): DenseSemanticGeometryV1 {
  const points = {} as Record<DenseSemanticPointId, DenseSemanticPoint3>;
  for (const id of DENSE_SEMANTIC_POINT_IDS) {
    points[id] = emptyPoint();
  }

  const landmarks = input.landmarks;
  if (!landmarks || landmarks.length === 0) {
    return {
      contractVersion: LIVEACT_DENSE_SEMANTIC_GEOMETRY_CONTRACT,
      points,
      faceConfidence: 0,
    };
  }

  for (const entry of MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_V1) {
    const denseId = ANCHOR_TO_DENSE[entry.anchorId];
    if (!denseId) continue;
    points[denseId] = resolveAnchorPoint(landmarks, entry);
  }

  for (const entry of MEDIAPIPE_DENSE_EXTENSION_MAP_V1) {
    points[entry.pointId] = resolveExtension(landmarks, entry);
  }

  const faceConfidence =
    typeof input.faceConfidence === 'number' && Number.isFinite(input.faceConfidence)
      ? Math.min(1, Math.max(0, input.faceConfidence))
      : 1;

  return {
    contractVersion: LIVEACT_DENSE_SEMANTIC_GEOMETRY_CONTRACT,
    points,
    faceConfidence,
  };
}
```

### src/infrastructure/character/liveact/mediapipe-face-image-landmarker.ts:14

```ts
export interface MediaPipeImageLandmark2d {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
```

### src/infrastructure/character/liveact/mediapipe-face-image-landmarker.ts:20

```ts
export interface MediaPipeFaceImageDetectResult {
  readonly faceCount: number;
  /** Normalized landmarks for face 0 (empty when faceCount !== 1). */
  readonly landmarks: readonly MediaPipeImageLandmark2d[];
}
```

### src/infrastructure/character/liveact/mediapipe-face-image-landmarker.ts:26

```ts
export interface MediaPipeFaceImageLandmarker {
  detect(image: HTMLCanvasElement | HTMLImageElement | ImageBitmap): MediaPipeFaceImageDetectResult;
  dispose(): void;
}
```

### src/infrastructure/character/liveact/mediapipe-face-image-landmarker.ts:35

```ts
export async function createMediaPipeFaceImageLandmarker(): Promise<MediaPipeFaceImageLandmarker | null> {
  if (typeof window === 'undefined') return null;
  try {
    const mod = await import('@mediapipe/tasks-vision');
    const fileset = await mod.FilesetResolver.forVisionTasks(MEDIAPIPE_VISION_WASM_PATH);
    // CPU: still frames + avoids GPU context fights with the Three.js renderer.
    const landmarker = await mod.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: MEDIAPIPE_FACE_LANDMARKER_MODEL_PATH,
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      numFaces: 2,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });

    return {
      detect(image) {
        const result = landmarker.detect(image);
        const raw = result.faceLandmarks ?? [];
        const faceCount = raw.length;
        if (faceCount !== 1 || !raw[0]) {
          return { faceCount, landmarks: [] };
        }
        const landmarks = raw[0].map((p) => ({
          x: p.x,
          y: p.y,
          z: typeof p.z === 'number' ? p.z : 0,
        }));
        return { faceCount, landmarks };
      },
      dispose() {
        try {
          landmarker.close?.();
        } catch {
          // ignore
        }
      },
    };
  } catch (error) {
    console.warn('[face-mapping-auto] MediaPipe IMAGE landmarker unavailable', error);
    return null;
  }
}
```

### src/infrastructure/character/liveact/mediapipe-face-source.ts:31

```ts
export const MEDIAPIPE_VISION_WASM_PATH = '/mediapipe/wasm';
```

### src/infrastructure/character/liveact/mediapipe-face-source.ts:32

```ts
export const MEDIAPIPE_FACE_LANDMARKER_MODEL_PATH =
  '/mediapipe/models/face_landmarker.task';
```

### src/infrastructure/character/liveact/mediapipe-face-source.ts:35

```ts
export interface LiveActFaceDetectResult {
  samples: LiveActSourceSample[];
  diagnostics: LiveActFaceDiagnosticsFrameV1[];
  /** Provider-neutral dense features — side-channel; not part of LiveActFrameV1. */
  denseFeatures: LiveActDenseFaceFeaturesV1[];
  /** Iris geometric gaze — side-channel; blendshape remains fallback evidence. */
  irisGaze: LiveActIrisGazeV1[];
}
```

### src/infrastructure/character/liveact/mediapipe-face-source.ts:44

```ts
export interface LiveActFaceSource {
  detect(video: HTMLVideoElement, timestampMs: number): LiveActFaceDetectResult;
  dispose(): void;
}
```

### src/infrastructure/character/liveact/mediapipe-face-source.ts:49

```ts
export type LiveActFaceSourceFactory = (
  profile: LiveActQualityProfile,
) => Promise<LiveActFaceSource>;
```

### src/infrastructure/character/liveact/mediapipe-face-source.ts:57

```ts
export async function createMediaPipeLiveActFaceSource(
  profile: LiveActQualityProfile = resolveLiveActQualityProfile({}),
): Promise<LiveActFaceSource | null> {
  if (typeof window === 'undefined') return null;
  try {
    const mod = await import('@mediapipe/tasks-vision');
    const fileset = await mod.FilesetResolver.forVisionTasks(MEDIAPIPE_VISION_WASM_PATH);
    const landmarker = await mod.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: MEDIAPIPE_FACE_LANDMARKER_MODEL_PATH,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: profile.outputFaceBlendshapes,
      outputFacialTransformationMatrixes: profile.outputFacialTransformationMatrixes,
    });

    const connections = {
      faceOval: mod.FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
      lips: mod.FaceLandmarker.FACE_LANDMARKS_LIPS,
      leftEye: mod.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
      rightEye: mod.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
      leftEyebrow: mod.FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
      rightEyebrow: mod.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
    };

    return {
      detect(video, timestampMs) {
        const result = landmarker.detectForVideo(video, timestampMs);
        const shapes = result.faceBlendshapes ?? [];
        const rawLandmarks = result.faceLandmarks ?? [];
        if (shapes.length === 0) {
          return { samples: [], diagnostics: [], denseFeatures: [], irisGaze: [] };
        }
        const blendshapeSamples: LiveActSourceSample[] = shapes.map((shape, index) =>
          mapMediaPipeFaceToLiveActSample({
            categories: shape.categories,
            matrix: result.facialTransformationMatrixes?.[index]?.data,
            enableHeadPose: profile.enableHeadPose,
            faceIndex: index,
            faceCount: shapes.length,
          }),
        );

        const diagnostics = shapes.map((_, index) =>
          mapMediaPipeLandmarksToLiveActDiagnostics({
            landmarks: rawLandmarks[index],
            connections,
            timestampMs,
            sequence: 0,
            faceIndex: index,
            faceCount: shapes.length,
            trackingLost: false,
          }),
        );

        // Dense features side-channel (#445): landmarks → semantic points → extract.
        // Raw landmark arrays are not retained on the returned dense frame.
        const denseFeatures = shapes.map((_, index) => {
          const geometry = mapMediaPipeLandmarksToDenseSemanticGeometry({
            landmarks: rawLandmarks[index],
            faceConfidence: 1,
          });
          return extractDenseFaceFeatures({
            geometry,
            sequence: 0,
            timestampMs,
          });
        });

        // Iris gaze (#446): geometry → head-local solve → arbitrate vs blendshape eyeLook*.
        const irisGaze: LiveActIrisGazeV1[] = [];
        const samples: LiveActSourceSample[] = blendshapeSamples.map((sample, index) => {
          const irisGeom = mapMediaPipeLandmarksToIrisGeometry({
            landmarks: rawLandmarks[index],
            faceConfidence: 1,
          });
          const solved = solveIrisGaze({
            geometry: irisGeom,
            sequence: 0,
            timestampMs,
          });
          const arb = arbitrateLiveActGaze({
            iris: solved,
            blendshape: {
              eyeLeftX: sample.eyeLeftX,
              eyeLeftY: sample.eyeLeftY,
              eyeRightX: sample.eyeRightX,
              eyeRightY: sample.eyeRightY,
            },
          });
          irisGaze.push(arb.iris ?? solved);
          return {
            ...sample,
            eyeLeftX: arb.eyeLeftX,
            eyeLeftY: arb.eyeLeftY,
            eyeRightX: arb.eyeRightX,
            eyeRightY: arb.eyeRightY,
          };
        });

        return { samples, diagnostics, denseFeatures, irisGaze };
      },
      dispose() {
        try {
          landmarker.close?.();
        } catch {
          // ignore
        }
      },
    };
  } catch (error) {
    console.warn('[liveact] MediaPipe face source unavailable', error);
    return null;
  }
}
```

### src/infrastructure/character/liveact/mediapipe-iris-geometry-v1.ts:25

```ts
export const MEDIAPIPE_IRIS_GEOMETRY_VERSION = 'MediaPipeIrisGeometryV1' as const;
```

### src/infrastructure/character/liveact/mediapipe-iris-geometry-v1.ts:31

```ts
export const MEDIAPIPE_LEFT_IRIS_CONTOUR_INDICES = [474, 475, 476, 477] as const;
```

### src/infrastructure/character/liveact/mediapipe-iris-geometry-v1.ts:32

```ts
export const MEDIAPIPE_RIGHT_IRIS_CONTOUR_INDICES = [469, 470, 471, 472] as const;
```

### src/infrastructure/character/liveact/mediapipe-iris-geometry-v1.ts:113

```ts
export function mapMediaPipeLandmarksToIrisGeometry(input: {
  landmarks: readonly NormalizedLandmark2dLike[] | undefined;
  faceConfidence?: number;
}): IrisBinocularGeometryV1 {
  const landmarks = input.landmarks;
  const faceConfidence =
    typeof input.faceConfidence === 'number' && Number.isFinite(input.faceConfidence)
      ? Math.min(1, Math.max(0, input.faceConfidence))
      : 1;

  if (!landmarks || landmarks.length === 0) {
    const emptyEye: IrisEyeGeometryV1 = {
      innerCorner: emptyPoint(),
      outerCorner: emptyPoint(),
      upperLid: emptyPoint(),
      lowerLid: emptyPoint(),
      irisCenter: emptyPoint(),
      irisContourAvailableCount: 0,
    };
    return {
      contractVersion: LIVEACT_IRIS_EYE_GEOMETRY_CONTRACT,
      left: emptyEye,
      right: emptyEye,
      forehead: emptyPoint(),
      noseBridge: emptyPoint(),
      noseTip: emptyPoint(),
      faceConfidence: 0,
    };
  }

  return {
    contractVersion: LIVEACT_IRIS_EYE_GEOMETRY_CONTRACT,
    left: resolveEye(landmarks, 'left'),
    right: resolveEye(landmarks, 'right'),
    forehead: resolveAnchor(landmarks, 'forehead'),
    noseBridge: (() => {
      // Dense extension uses nose bridge; fall back to midpoint noseTip/forehead if missing
      const tip = resolveAnchor(landmarks, 'noseTip');
      const fh = resolveAnchor(landmarks, 'forehead');
      if (tip.available && fh.available) {
        return {
          available: true,
          x: (tip.x + fh.x) * 0.5,
          y: (tip.y + fh.y) * 0.5,
          z: (tip.z + fh.z) * 0.5,
        };
      }
      return tip.available ? tip : fh;
    })(),
    noseTip: resolveAnchor(landmarks, 'noseTip'),
    faceConfidence,
  };
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:21

```ts
export const MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_VERSION =
  'MediaPipeSagaTreeFaceAnchorMapV1' as const;
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:24

```ts
export type MediaPipeFaceAnchorSampleKind = 'single' | 'centroid' | 'midpoint';
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:26

```ts
export interface MediaPipeFaceAnchorMapEntryV1 {
  readonly anchorId: SagaTreeFaceAnchorId;
  /** MediaPipe Face Mesh / Face Landmarker landmark index(es). */
  readonly landmarkIndices: readonly number[];
  readonly kind: MediaPipeFaceAnchorSampleKind;
  /** Anatomical / authoring rationale (DE/EN ok). */
  readonly rationale: string;
  /** Expected surface region for QA. */
  readonly expectedRegion:
    | 'mouth'
    | 'eye_left'
    | 'eye_right'
    | 'brow_left'
    | 'brow_right'
    | 'midline';
  /** Anatomical laterality relative to the subject (not screen). */
  readonly laterality: 'left' | 'right' | 'center';
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:49

```ts
export function mediapipeAnatomicalLeftLandmarkIndicesForTests(): readonly number[] {
  return [
    291, // mouth corner left
    362, // eye left inner (LEFT_EYE)
    263, // eye left outer (LEFT_EYE)
    386, // eye left upper lid (LEFT_EYE)
    385,
    387,
    374, // eye left lower lid
    380,
    373,
    336, // brow left inner
    334, // brow left (in LEFT_EYEBROW centroid set)
    300, // brow left outer
    296,
    295,
    293,
    285,
    283,
    282,
    276,
  ] as const;
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:77

```ts
export const MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_V1: readonly MediaPipeFaceAnchorMapEntryV1[] = [
  {
    anchorId: 'noseTip',
    landmarkIndices: [1],
    kind: 'single',
    rationale: 'Face Mesh tip of nose (stable midline). Keep unless new evidence.',
    expectedRegion: 'midline',
    laterality: 'center',
  },
  {
    anchorId: 'chin',
    landmarkIndices: [175, 199],
    kind: 'midpoint',
    rationale:
      'Chin pad center: midpoint of tesselation chin-pad landmarks 175+199 — not FACE_OVAL bottom 152.',
    expectedRegion: 'midline',
    laterality: 'center',
  },
  {
    anchorId: 'forehead',
    landmarkIndices: [151, 10],
    kind: 'midpoint',
    rationale:
      'Visible forehead center: midpoint of mid-forehead 151 and oval-top 10 — not hairline-only 10.',
    expectedRegion: 'midline',
    laterality: 'center',
  },
  {
    anchorId: 'mouthUpper',
    landmarkIndices: [0, 13],
    kind: 'midpoint',
    rationale:
      'Upper lip body: midpoint of outer upper lip 0 and inner upper 13 (FACE_LANDMARKS_LIPS). Not seam-only 13.',
    expectedRegion: 'mouth',
    laterality: 'center',
  },
  {
    anchorId: 'mouthLower',
    landmarkIndices: [14, 17],
    kind: 'midpoint',
    rationale:
      'Lower lip body: midpoint of inner lower 14 and outer lower 17 (FACE_LANDMARKS_LIPS). Not seam-only 14.',
    expectedRegion: 'mouth',
    laterality: 'center',
  },
  {
    anchorId: 'mouthCornerLeft',
    landmarkIndices: [291],
    kind: 'single',
    rationale:
      "Anatomical left mouth corner (291). Paired with FACE_LANDMARKS_LEFT_EYE laterality — not LiveAct mouthLeft=61.",
    expectedRegion: 'mouth',
    laterality: 'left',
  },
  {
    anchorId: 'mouthCornerRight',
    landmarkIndices: [61],
    kind: 'single',
    rationale:
      "Anatomical right mouth corner (61). Paired with FACE_LANDMARKS_RIGHT_EYE laterality — not LiveAct mouthRight=291.",
    expectedRegion: 'mouth',
    laterality: 'right',
  },
  {
    anchorId: 'eyeLeftInner',
    landmarkIndices: [362],
    kind: 'single',
    rationale:
      "Subject's left eye inner canthus — FaceLandmarker.FACE_LANDMARKS_LEFT_EYE (362).",
    expectedRegion: 'eye_left',
    laterality: 'left',
  },
  {
    anchorId: 'eyeLeftOuter',
    landmarkIndices: [263],
    kind: 'single',
    rationale:
      "Subject's left eye outer canthus — FaceLandmarker.FACE_LANDMARKS_LEFT_EYE (263).",
    expectedRegion: 'eye_left',
    laterality: 'left',
  },
  {
    anchorId: 'eyeLeftUpper',
    landmarkIndices: [386, 385, 387],
    kind: 'centroid',
    rationale:
      'Left upper lid centroid from FACE_LANDMARKS_LEFT_EYE (386+neighbors) — single lid index alone jitters.',
    expectedRegion: 'eye_left',
    laterality: 'left',
  },
  {
    anchorId: 'eyeLeftLower',
    landmarkIndices: [374, 380, 373],
    kind: 'centroid',
    rationale:
      'Left lower lid centroid from FACE_LANDMARKS_LEFT_EYE neighborhood (374+neighbors).',
    expectedRegion: 'eye_left',
    laterality: 'left',
  },
  {
    anchorId: 'eyeRightInner',
    landmarkIndices: [133],
    kind: 'single',
    rationale:
      "Subject's right eye inner canthus — FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE (133).",
    expectedRegion: 'eye_right',
    laterality: 'right',
  },
  {
    anchorId: 'eyeRightOuter',
    landmarkIndices: [33],
    kind: 'single',
    rationale:
      "Subject's right eye outer canthus — FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE (33).",
    expectedRegion: 'eye_right',
    laterality: 'right',
  },
  {
    anchorId: 'eyeRightUpper',
    landmarkIndices: [159, 158, 157],
    kind: 'centroid',
    rationale:
      'Right upper lid centroid from FACE_LANDMARKS_RIGHT_EYE (159+neighbors).',
    expectedRegion: 'eye_right',
    laterality: 'right',
  },
  {
    anchorId: 'eyeRightLower',
    landmarkIndices: [145, 144, 153],
    kind: 'centroid',
    rationale:
      'Right lower lid centroid from FACE_LANDMARKS_RIGHT_EYE neighborhood (145+neighbors).',
    expectedRegion: 'eye_right',
    laterality: 'right',
  },
  {
    anchorId: 'browLeftInner',
    landmarkIndices: [336],
    kind: 'single',
    rationale:
      "Subject's left brow near glabella — FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW (336).",
    expectedRegion: 'brow_left',
    laterality: 'left',
  },
  {
    anchorId: 'browLeftCenter',
    landmarkIndices: [296, 334, 282],
    kind: 'centroid',
    rationale:
      "Visible left brow centerline mid — centroid of LEFT_EYEBROW mid-arc 296/334/282 (between inner 336 and outer 300).",
    expectedRegion: 'brow_left',
    laterality: 'left',
  },
  {
    anchorId: 'browLeftOuter',
    landmarkIndices: [300],
    kind: 'single',
    rationale:
      "Subject's left brow temple end — FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW (300).",
    expectedRegion: 'brow_left',
    laterality: 'left',
  },
  {
    anchorId: 'browRightInner',
    landmarkIndices: [107],
    kind: 'single',
    rationale:
      "Subject's right brow near glabella — FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW (107).",
    expectedRegion: 'brow_right',
    laterality: 'right',
  },
  {
    anchorId: 'browRightCenter',
    landmarkIndices: [66, 105, 52],
    kind: 'centroid',
    rationale:
      "Visible right brow centerline mid — centroid of RIGHT_EYEBROW mid-arc 66/105/52 (between inner 107 and outer 70).",
    expectedRegion: 'brow_right',
    laterality: 'right',
  },
  {
    anchorId: 'browRightOuter',
    landmarkIndices: [70],
    kind: 'single',
    rationale:
      "Subject's right brow temple end — FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW (70).",
    expectedRegion: 'brow_right',
    laterality: 'right',
  },
] as const;
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:268

```ts
export const FACE_ANCHOR_MAP_V1_LIMITATIONS = [
  'no_full_upper_lip_curve',
  'no_full_lower_lip_curve',
  'no_detailed_cheek_surface',
  'no_nasolabial_curve',
  'no_iris_pupil_representation',
  'no_detailed_lid_curve',
] as const;
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:277

```ts
export interface NormalizedLandmark2dLike {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:283

```ts
export interface ResolvedMediaPipeAnchorSampleV1 {
  readonly anchorId: SagaTreeFaceAnchorId;
  readonly available: boolean;
  readonly x: number;
  readonly y: number;
  /** Fraction of required landmarks present (0..1). */
  readonly availability: number;
  readonly laterality: 'left' | 'right' | 'center';
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:304

```ts
export function resolveMediaPipeAnchorSample(
  landmarks: readonly NormalizedLandmark2dLike[],
  entry: MediaPipeFaceAnchorMapEntryV1,
): ResolvedMediaPipeAnchorSampleV1 {
  const points: NormalizedLandmark2dLike[] = [];
  for (const index of entry.landmarkIndices) {
    const p = at(landmarks, index);
    if (p) points.push(p);
  }
  const availability =
    entry.landmarkIndices.length === 0 ? 0 : points.length / entry.landmarkIndices.length;
  if (points.length === 0) {
    return {
      anchorId: entry.anchorId,
      available: false,
      x: Number.NaN,
      y: Number.NaN,
      availability: 0,
      laterality: entry.laterality,
    };
  }
  // single / midpoint / centroid all use equal-weight mean of present indices.
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  x /= points.length;
  y /= points.length;
  return {
    anchorId: entry.anchorId,
    available: true,
    x,
    y,
    availability,
    laterality: entry.laterality,
  };
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:344

```ts
export function resolveAllMediaPipeAnchorSamples(
  landmarks: readonly NormalizedLandmark2dLike[],
): readonly ResolvedMediaPipeAnchorSampleV1[] {
  return MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_V1.map((entry) =>
    resolveMediaPipeAnchorSample(landmarks, entry),
  );
}
```

### src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts:353

```ts
export function assertMediaPipeSagaTreeFaceAnchorMapComplete(): void {
  const ids = new Set(MEDIAPIPE_SAGATREE_FACE_ANCHOR_MAP_V1.map((e) => e.anchorId));
  if (ids.size !== 21) {
    throw new Error(`MediaPipe map must cover 21 unique anchors (got ${ids.size}).`);
  }
}
```

### src/infrastructure/character/liveact/vrm-liveact-avatar-output.ts:59

```ts
export interface VrmLiveActAvatarOutputDeps {
  vrm: VRM;
  headBone: THREE.Object3D | null;
  headRestQuaternion: THREE.Quaternion;
  headScratchEuler: THREE.Euler;
  headScratchQuaternion: THREE.Quaternion;
}
```

### src/infrastructure/character/liveact/vrm-liveact-avatar-output.ts:67

```ts
export class VrmLiveActAvatarOutput implements LiveActAvatarOutput {
  private readonly resolved: Readonly<Partial<Record<LiveActFaceChannelId, string>>>;
  private readonly faceSupported: ReadonlySet<LiveActFaceChannelId>;
  private readonly avatarCapabilities: LiveActAvatarCapabilities;
  private readonly hasLookAt: boolean;
  private readonly gazePath: LiveActGazeDrivePath;
  private readonly performanceFaceReport: PerformanceFaceValidationReportV1;
  private disposed = false;
  private applied: LiveActDiagnosticsV2AppliedValues = createUnavailableLiveActAppliedValues();

  constructor(private readonly deps: VrmLiveActAvatarOutputDeps) {
    const present = listVrmExpressionNames(deps.vrm);
    const resolution = resolveLiveActChannelTargets(present);
    this.resolved = resolution.resolvedNames;
    this.hasLookAt = Boolean(deps.vrm.lookAt);
    const hasEyeLookMorphs = LIVEACT_FACE_CHANNELS.some(
      (id) => isLiveActEyeLookFaceChannel(id) && Boolean(this.resolved[id]),
    );
    this.gazePath = resolveLiveActGazeDrivePath({
      hasEyeBones: false,
      hasLookAt: this.hasLookAt,
      hasEyeLookMorphs,
    });
    const skipEyeLook = liveActGazePathSkipsEyeLookMorphs(this.gazePath);
    this.faceSupported = new Set(
      LIVEACT_FACE_CHANNELS.filter((id) => {
        if (!this.resolved[id]) return false;
        if (skipEyeLook && isLiveActEyeLookFaceChannel(id)) return false;
        return true;
      }),
    );
    this.avatarCapabilities = createLiveActAvatarCapabilities({
      headBone: Boolean(deps.headBone),
      leftEyeBone: this.hasLookAt,
      rightEyeBone: this.hasLookAt,
      avatarFace: resolution.faceSupport,
      gazeDrivePath: this.gazePath,
      runtimeKind: 'vrm',
    });
    const arkitPresentChannels = LIVEACT_FACE_CHANNELS.filter(
      (id) => resolution.faceSupport[id],
    );
    this.performanceFaceReport = validatePerformanceFaceV2({
      presentTargetNames: present,
      hasHumanoid: Boolean(deps.headBone || deps.vrm.humanoid),
      hasHead: Boolean(deps.headBone),
      gazeDrivePath: this.gazePath,
      arkitPresentChannels,
    });
    this.recordNeutralApplied();
  }

  getAvatarCapabilities(): LiveActAvatarCapabilities {
    return this.avatarCapabilities;
  }

  getPerformanceFaceReport(): PerformanceFaceValidationReportV1 {
    return this.performanceFaceReport;
  }

  applyPerformanceFaceWeights(
    weights: Readonly<Partial<Record<PerformanceFaceControlId, number>>>,
  ): void {
    if (this.disposed || !this.performanceFaceReport.premiumEligible) return;
    const manager = this.deps.vrm.expressionManager;
    if (!manager) return;
    writePerformanceFaceWeights({
      writeWeight: (targetName, weight) => {
        try {
          manager.setValue(targetName, weight);
        } catch {
          // fail-soft — expression may be absent despite name resolution
        }
      },
      resolvedNames: this.performanceFaceReport.resolvedTargetNames,
      weights,
    });
  }

  getAppliedDiagnostics(): LiveActDiagnosticsV2AppliedValues {
    return this.applied;
  }

  applyLiveActFrame(frame: LiveActFrameV1): void {
    if (this.disposed || frame.trackingLost) {
      this.resetLiveActPose();
      return;
    }

    applyLiveActHeadRotation(
      this.deps.headBone,
      this.deps.headRestQuaternion,
      frame.head,
      this.deps.headScratchEuler,
      this.deps.headScratchQuaternion,
    );
    const usePoseGaze = liveActGazePathUsesPoseDriver(this.gazePath);
    if (usePoseGaze && this.hasLookAt) {
      applyLiveActVrmEyeLookAt(this.deps.vrm, frame.eyeLeft, frame.eyeRight);
    } else {
      this.deps.vrm.lookAt?.reset?.();
    }

    const skipEyeLook = liveActGazePathSkipsEyeLookMorphs(this.gazePath);
    const manager = this.deps.vrm.expressionManager;
    const faceApplied: Partial<Record<LiveActFaceChannelId, number>> = {};
    if (manager) {
      for (const id of LIVEACT_FACE_CHANNELS) {
        const name = this.resolved[id];
        if (!name) continue;
        if (skipEyeLook && isLiveActEyeLookFaceChannel(id)) {
          try {
            manager.setValue(name, 0);
          } catch {
            // fail-soft
          }
          continue;
        }
        const weight = clampLiveActChannel(frame.face[id]);
        try {
          manager.setValue(name, weight);
          faceApplied[id] = weight;
        } catch {
          // fail-soft per binding
        }
      }
    }

    this.applied = buildLiveActAppliedValuesFromFace({
      headSupported: Boolean(this.deps.headBone),
      eyeLeftSupported: usePoseGaze && this.hasLookAt,
      eyeRightSupported: usePoseGaze && this.hasLookAt,
      faceSupported: this.faceSupported,
      face: faceApplied,
      head: frame.head,
      eyeLeft: frame.eyeLeft,
      eyeRight: frame.eyeRight,
      mode: 'driven',
    });
  }

  resetLiveActPose(): void {
    resetLiveActHeadRotation(this.deps.headBone, this.deps.headRestQuaternion);
    this.deps.vrm.lookAt?.reset?.();
    this.deps.vrm.expressionManager?.resetValues?.();
    for (const id of LIVEACT_FACE_CHANNELS) {
      const name = this.resolved[id];
      if (!name || !this.deps.vrm.expressionManager) continue;
      const neutral = id === '_neutral' ? 1 : 0;
      try {
        this.deps.vrm.expressionManager.setValue(name, neutral);
      } catch {
        // ignore
      }
    }
    this.recordNeutralApplied();
  }

  dispose(): void {
    this.disposed = true;
    this.resetLiveActPose();
    this.applied = createUnavailableLiveActAppliedValues();
  }

  private recordNeutralApplied(): void {
    const face: Partial<Record<LiveActFaceChannelId, number>> = {};
    for (const id of this.faceSupported) {
      face[id] = id === '_neutral' ? 1 : 0;
    }
    const usePoseGaze = liveActGazePathUsesPoseDriver(this.gazePath);
    this.applied = buildLiveActAppliedValuesFromFace({
      headSupported: Boolean(this.deps.headBone),
      eyeLeftSupported: usePoseGaze && this.hasLookAt,
      eyeRightSupported: usePoseGaze && this.hasLookAt,
      faceSupported: this.faceSupported,
      face,
      head: { yaw: 0, pitch: 0, roll: 0 },
      eyeLeft: { x: 0, y: 0 },
      eyeRight: { x: 0, y: 0 },
      mode: 'neutral',
    });
  }
}
```


## Remaining backend helper operations

### src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts:123

```ts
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
```

### src/infrastructure/character/avatar/character-avatar-export-service.ts:45

```ts
async function tryFetchSourceMeshBytes(url: string | undefined): Promise<Uint8Array | undefined> {
  if (!url) return undefined;
  try {
    const response = await fetch(url, {
      credentials: usesHostAssetCredentials(url) ? 'include' : 'omit',
    });
    if (!response.ok) return undefined;
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return undefined;
  }
}
```

### src/infrastructure/character/avatar/character-avatar-meshy-service.ts:89

```ts
async function invokeHost(body: Record<string, unknown>): Promise<FunctionResponse> {
  if (!isHostLibraryEnabled()) {
    return { status: 'error', message: 'Avatar-3D-Dienst nicht erreichbar.' };
  }
  const base = getHostAuthBaseUrl()?.replace(/\/$/, '') ?? '';
  if (!base) {
    return { status: 'error', message: 'Avatar-3D-Dienst nicht erreichbar.' };
  }
  let response: Response;
  try {
    response = await fetch(`${base}/api/v1/ai/character-avatar-meshy`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: 'error', message: 'Avatar-3D-Dienst nicht erreichbar.' };
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { status: 'error', message: 'Avatar-3D-Dienst nicht erreichbar.' };
  }
  return parseResponse(data);
}
```

### src/infrastructure/character/character-lore-service.ts:71

```ts
async function invokeHostCharacterLore(
  body: Record<string, unknown>,
): Promise<CharacterLoreFunctionResponse> {
  if (!isHostLibraryEnabled()) {
    return {
      status: 'error',
      message:
        'Hintergrundgeschichte konnte nicht generiert werden. Host-Anmeldung fehlt (VITE_SAGATREE_HOST_AUTH_URL).',
    };
  }
  const base = getHostAuthBaseUrl();
  if (base === null) {
    return {
      status: 'error',
      message:
        'Hintergrundgeschichte konnte nicht generiert werden. Bitte versuche es erneut.',
    };
  }
  const requestUrl = base === '' ? '/api/v1/ai/character-lore' : `${base}/api/v1/ai/character-lore`;
  let response: Response;
  try {
    response = await fetch(requestUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return {
      status: 'error',
      message:
        'Hintergrundgeschichte konnte nicht generiert werden. Bitte versuche es erneut.',
    };
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return {
      status: 'error',
      message:
        'Hintergrundgeschichte konnte nicht generiert werden. Bitte versuche es erneut.',
    };
  }
  return parseFunctionResponse(data);
}
```


## Verification source manifest

| Path | SHA-256 |
|---|---|
| `src/domains/character/avatar/animation-contract.ts` | `33b20efada16c48167e86bc5cf07ec29039162a706930e1297ac5ceb3a79c759` |
| `src/domains/character/avatar/asset-authoring-contract-v1.ts` | `04cdfc70d0760b668179b3091b214abbbae437eeaae0a3e9f7ad28c3bbc4a72c` |
| `src/domains/character/avatar/avatar-artifact-contract-v2.ts` | `40c846babdc34cd397c26d381b70a4e11e20178e1352a95ee5760caffc3cfc29` |
| `src/domains/character/avatar/avatar-import.ts` | `64907a2a32d029949496267211fbe7c2d0796494f5e1c5b730246d893a5bff48` |
| `src/domains/character/avatar/avatar-save-export.ts` | `723555abf953885005eb277de17ad37e0c74a39689fcf99b25afb89461e41dac` |
| `src/domains/character/avatar/avatar-source.ts` | `8de1e469716b722f17e157e0e2297960ea92a94471b284670b7298f8f410f507` |
| `src/domains/character/avatar/avatar-structure-analyzer-v2.ts` | `0aa35307f1895ec321898139ec2e6bc0ac932e93b498e7c1f3ddefd2741b5de7` |
| `src/domains/character/avatar/base-body-contract.ts` | `d2715d053f03ebe68a72cc2c96ce3911af07d11ee82d09f58d9eaeb8c4234333` |
| `src/domains/character/avatar/body-conversion-flow-v1.ts` | `efd2053102e6da8490ba7cfe94c44124450afeebfccb5fd6d68ee7bd9e895896` |
| `src/domains/character/avatar/body-family-variant-resolver-v1.ts` | `ccbd4f02afefd7116ec37b386a73d938765d4d80bede0b7f4424884a4850b755` |
| `src/domains/character/avatar/body-morph-balance.ts` | `e38c10278563b05eca01a556642298a4151e3c48661f59b19cb61420e58b37ef` |
| `src/domains/character/avatar/body-profile-contract-v1.ts` | `4db146c3b7effc7146d64574711fea862331c7f8f67d21f4a9421fcb17f672d9` |
| `src/domains/character/avatar/body-region-mask-v1.ts` | `2f925a51bd534f23ce7c8bef812130a2f8009e233b28a2556db8ab80352e8eb9` |
| `src/domains/character/avatar/canonical-body-families-v1.ts` | `0640921ac722240e6ac203a057601c6cc006b9bcc5603986f0b2307b7ae5f76f` |
| `src/domains/character/avatar/composition-contract-v2.ts` | `cc0380a11897fbbec3f7d3fabb7050c4d5ed236e223718e24411aaa7f580b930` |
| `src/domains/character/avatar/content-pack-v1.ts` | `27dbaacc73fa22bfa53de82b413ae7ea9b44ce42e21b3231747a085e1244934b` |
| `src/domains/character/avatar/creator-style-catalog.ts` | `4bb6a399f518a7b4c8e9debe954f18428ac612a3ccebf71987aab729c0c07a37` |
| `src/domains/character/avatar/creator-style-contract.ts` | `db431c6a8296e3b2ac71ac24f7b4236dd74e28f060191854a66f9ee60c9319cd` |
| `src/domains/character/avatar/custom-creature-flow-v1.ts` | `96ce926dd9ef900abf22e268827ad07726111afa6c9051ba118cead980c8cbda` |
| `src/domains/character/avatar/custom-rig-decision-v1.ts` | `2e55886058007be9d24275f1de43025cc97fab5d0fb8e257dcabfc93483bc790` |
| `src/domains/character/avatar/editor-surface-resolver-v1.ts` | `f4e882a343eccf7568912b7919d100f9e55231d31c6129f2395e021b8f15ac18` |
| `src/domains/character/avatar/equipment-visual-contract.ts` | `fe87ab08eee117b3dbaa88cc03cd8fa4221b6b5e809a519c5da88223e411bcce` |
| `src/domains/character/avatar/face-anchor-agent-review-v1.ts` | `c9655ff898b5f74d006221415a52eb2bbd15e529e8359dbc63ffc045bec6d5ba` |
| `src/domains/character/avatar/face-anchor-contract.ts` | `e302f0b6ab5827217a8bd30aa0a77fa8b0147c429b32a48b15c312f4cd778b5a` |
| `src/domains/character/avatar/face-mapping-authoring-contract.ts` | `a1a947ff31b6415767eb531a6c89f5064b431d19638def08a093636e42090d5e` |
| `src/domains/character/avatar/face-mapping-auto-surface-select-v1.ts` | `0570266232e960c90fd1beea5972c42292c1fa3b761ed7181fef1820e0f5e8dc` |
| `src/domains/character/avatar/face-mapping-auto-v1.ts` | `da3d8081ddfdb1e149d2542aed01f7545f246e9d5ae86a3d5a257f07fe92ab45` |
| `src/domains/character/avatar/face-mapping-draft-v1.ts` | `855ccc2c4c0c233c48e4e532c01f79115bf7b1c9a5084b91bdf2a23cdd26ee4b` |
| `src/domains/character/avatar/face-mapping-guide-geometry.ts` | `bbb6e5b280d776d8d2e4e1da10c5f536ec9069962aa87b6e02bba82bb8e62fcb` |
| `src/domains/character/avatar/face-mapping-surface-semantics-v1.ts` | `bed23c8e68d516b377b814f945afa5636a1a9fa0a8ead96d2addea7f98c48455` |
| `src/domains/character/avatar/face-tracking-contract.ts` | `6eecc53ae87de2ed4226a471584586c7df6f78a90320fb317980a92dd2132c85` |
| `src/domains/character/avatar/facial-contract.ts` | `78c283731f333f0016b7b9125ac8fba69bd752cd7bb776dd65061a191f1c2c39` |
| `src/domains/character/avatar/final-acceptance-matrix-v1.ts` | `c068168a243d789946354b8e70771ba909f7e397dc543b646522c37f48206f28` |
| `src/domains/character/avatar/fit-range-contract.ts` | `a81ded1d49b3b35da6e0efe4f68bf3c4bbc822d382612da141741734fb622775` |
| `src/domains/character/avatar/generate-product-flow-v1.ts` | `e38747b16be855a561cf8f2e0352673633206cf705c3ffcd262ba668916367f2` |
| `src/domains/character/avatar/generation/index.ts` | `da7b8ca8f2972d00a7e7ca821883922154a249175c5f37d06ee61f30b0b6e2d7` |
| `src/domains/character/avatar/generation/meshy-adapter.ts` | `eac4b4f1534e1055528fa983ff1ee1a8445e938349712bf6699964c6cf300b00` |
| `src/domains/character/avatar/generation/resolve-settings.ts` | `22e0592bf5b50162126ad2298c91fbe02ecc263ca48cfc266a4f3efcc4ad03ed` |
| `src/domains/character/avatar/generation/types.ts` | `2ec5ffd3bd6cbbb70fe2073c1352745b18c14c34bb750308094908b71c5ec201` |
| `src/domains/character/avatar/identity-transfer-v1.ts` | `c35cf3acf1c11934ba067d6fb65509bc71a40ce3a270299e1928f06264a321ab` |
| `src/domains/character/avatar/import-original-flow-v1.ts` | `da4ad959cfab4ecbc6cab718ff582a37c5a828778aa8350a6f6d8e7c22c14e60` |
| `src/domains/character/avatar/index.ts` | `f7faa8053719861a6352d04afaac502ef7f0a1cd45e1a883f3eb13ecf85b9f40` |
| `src/domains/character/avatar/inventory-avatar-bridge.ts` | `5539751173395591eac645ff6db40abb4329bb759886519d818d86dd644f4f84` |
| `src/domains/character/avatar/item-avatar-fit-defaults.ts` | `fc92309fabedece2358d84418e0e1782bbec44c876a60f5440dffa0f1bb8e1cc` |
| `src/domains/character/avatar/liveact-golden-reference-avatar-v1.ts` | `e15fba59900d4225d2bd9db53e753eef9b6e12d1e0b7bcf287ce7d1967510566` |
| `src/domains/character/avatar/meshy-avatar-job.ts` | `43ee0bed91a257d0b7e585ec047f59ec9bf62b64491951f1b86ebe331861545e` |
| `src/domains/character/avatar/modular-generate-decomposition-v1.ts` | `3c152565d112e155022b4817d58256d4bb2e81332c1719f8847a7460a52a00a5` |
| `src/domains/character/avatar/modular-generate-flow-v1.ts` | `26ff65f437d4563b11e335fe07ef611261fd68a79c7cdd1c8df7fc00999bed26` |
| `src/domains/character/avatar/modular-glb-contract-v1.ts` | `03f700ffb59f1b00f4d5cef92083845a6795269b9af757c3c17589e3f09b1731` |
| `src/domains/character/avatar/modular-wardrobe-contract.ts` | `3001181117357ac5f2a21c05a5c4604c4dddbb9873091c8ba2e94f085e432021` |
| `src/domains/character/avatar/morph-contract.ts` | `5b630c4d4cd2017b12102827785bcec22a909957d448c613008dffc1a6e0668b` |
| `src/domains/character/avatar/morph-sculptor-catalog.ts` | `d2b14ffaff9c449d8347dd32fd2a758e633d885f74926e383c5d5cead2491749` |
| `src/domains/character/avatar/mtoon-profile.ts` | `cfefa9d2592ff8a3152b3cf096413423f64a2dfe27916dbd72eb5d44f06385be` |
| `src/domains/character/avatar/piercing-contract.ts` | `620a108c2b0ecbf63ba885d593690065bf00e2e1ec72cb18830f6b39653ee455` |
| `src/domains/character/avatar/rig-capability-contract-v2.ts` | `930f6a1f526ace01315b6fd0ec168adcb5ed85efd97c60f1dfccfcd1f381dab7` |
| `src/domains/character/avatar/rig-contract.ts` | `8fdf89af0d124517928f96b037d865833c2636911cc67590fa684a5a3104bcbb` |
| `src/domains/character/avatar/rigging-provider-contract.ts` | `c66dc56cf750e02b1844f26bed1b54944b9a82a93523116c1681b411dd0a32c3` |
| `src/domains/character/avatar/rigid-equipment-plan.ts` | `dc06bdd8fc982ec18b0d2961559d028496ba830c6d1531c2c79680af24d6313a` |
| `src/domains/character/avatar/saga-human-canonical-v1.ts` | `49b2e32ee2d84739adea7c3709946b9110a9aa4508c4de5be8ced02c123cbf1d` |
| `src/domains/character/avatar/shared-avatar-surface.ts` | `38389f5af9aa5640c970eea4814a095a88947ae0409f518fba1130df677bf876` |
| `src/domains/character/avatar/skinned-wearable-plan.ts` | `97d99a7f7b1a026abcd7ac4ca25e656d2101ec6b61ca6cfa398e39bab7ffa028` |
| `src/domains/character/avatar/species-template-ingress-v1.ts` | `647c6b3d96756a7a800fc9d548cf3da4eddd88da669f8d1d73687564cfdd2710` |
| `src/domains/character/avatar/species-template-models-v1.ts` | `56cf153be50c1a92ac8731695cf261a5d047350919ce1149dddebd3576480474` |
| `src/domains/character/avatar/species-template-pack-v1.ts` | `e67e69b747215bc11b3a36239224f899e6033ae93cb09b8e098c5d3b6b18d2fb` |
| `src/domains/character/avatar/starter-outfit-stats.ts` | `e10dd4a751eef283d5fa8f8c04baa996240b78be9b9c820048a79750fe79116f` |
| `src/domains/character/avatar/starter-wardrobe-manifest-v1.ts` | `4f4257437c54c6fed93a7f271d9583032831284a7aa00d11515c870554accae3` |
| `src/domains/character/avatar/trait-catalog.ts` | `488ed58954fcb7b07057bebb2d2718e7e19ada71f074b1bcf1774d805b623110` |
| `src/domains/character/avatar/trait-layers.ts` | `5817ec2ebc94700e618d0539853585f4c0d1ac25aea7781b10c11b0d28f4680a` |
| `src/domains/character/avatar/trait-lifecycle-registry.ts` | `795e0fc147296467e9741c363b515051030d1ea083b7ee01a58c8ccff5e65e4b` |
| `src/domains/character/avatar/types.ts` | `1d1984cc20e3bbbc2476a8ab5c04ddd6c6f65be37e0e665c9ce37e0bf0b76aeb` |
| `src/domains/character/contracts/character-adventure-arc.types.ts` | `603c8531f6856ce058fe6025f649aeb15ba2d7a112889fe53188e61b16e1e696` |
| `src/domains/character/contracts/character-lore.types.ts` | `9b8ee74cb51251a6719bbee8ed9803fa445a1e24c0a6b1863f8943b0ac325b09` |
| `src/domains/character/contracts/character-preset.types.ts` | `0ddf8611dd2686eedd2b9b7bb5708bca900c250397d5c7beb5a3cefc01d89aa5` |
| `src/domains/character/contracts/character.commands.ts` | `b186af193502c4be7c0d0dc5b5ad53ac3955f4be87fc65ff7439b1c27d17fce9` |
| `src/domains/character/contracts/character.views.ts` | `719d6744010c3ae71c84a0c36c186284d53bbd7c8a91ab21ab6775670acaba1f` |
| `src/domains/character/domain/character.entity.ts` | `2c6031358c3628cb43a7d2b1c26937a2b09751e5f1b88942c545a14459a8e0e4` |
| `src/domains/character/domain/sagatree-profile.entity.ts` | `9f8865fb212aa85ab894613996fdc37eab3056544528f76dd0784af825f67ec4` |
| `src/domains/character/index.ts` | `7cd01341945c32463c762f0cda627d7af7dacb4c1cd6a7dfd9fcf4d353f15ef3` |
| `src/domains/character/inventory-v2/catalog.ts` | `60d8dcc83bf535993ce4e7a515db45dc1326e238a6d7405eb02f937b994a4ed9` |
| `src/domains/character/inventory-v2/core-catalog.ts` | `9af9481e0768ba85b95aad21926f1ac132e461fcf43b0a00dea9fe1ef300452b` |
| `src/domains/character/inventory-v2/hero-modular-catalog.ts` | `5090f310d58536d13db0bd9040283fc28baae5fb91180f3837af3d58b3043975` |
| `src/domains/character/inventory-v2/index.ts` | `19057539453468dd0a36440cadb39cfcd4b3879f817da4a2da747bf5069a0764` |
| `src/domains/character/inventory-v2/migrate-legacy.ts` | `f0a0058affc819a4a5ce6cead392567b872584a86de661ad0c2b2bf4974f41b6` |
| `src/domains/character/inventory-v2/operations.ts` | `a2e704b8a6c9d0f734d0c2f8db4fd5fcd7f419ddf2468ad7ac210d5c4d5c62d9` |
| `src/domains/character/inventory-v2/primitives.ts` | `7b86d9aadbc7c89dca6633dce3ad034d6981193b0000de644a1b99942af52143` |
| `src/domains/character/inventory-v2/state.ts` | `ae78277b9feed71056ce0b42132456fd42665ad3998fd347b09f0f444fb2026d` |
| `src/domains/character/inventory-v2/types.ts` | `24e3be0b0c5937966984f8585686c09dc93767e7c00fc4af24f0b0377b972cd5` |
| `src/domains/character/inventory-v2/validation.ts` | `5bbaf60a343688c5fe13c5a3a152c1cb818cb748f29aeb25014498c1ca8ead02` |
| `src/domains/character/liveact/index.ts` | `ef08477100fe4e25dd199df7b395914c1bd0e0639f61d3fb16c593ccb7960800` |
| `src/domains/character/liveact/liveact-calibration.ts` | `fde3b77fa8a055ddeb503d88b59570d23014ce05d9d041ab919b57556a388c06` |
| `src/domains/character/liveact/liveact-capabilities.ts` | `e266a4282dddc3ae735be152e62c53d237342d76322f8f98f699718011282cbd` |
| `src/domains/character/liveact/liveact-capability-inspector.ts` | `c4e3b50257db68373c30f8f9a88b4e182cbdeffdccc7fc3670865e08fbdc3fc3` |
| `src/domains/character/liveact/liveact-channel-target-aliases.ts` | `df7a746fa1e0ec7481b3dd2639eb0d1bf2bbe4869cc3c620333ccec938461928` |
| `src/domains/character/liveact/liveact-contract.ts` | `3f4e7474711e9ef69e0609e0938fa39ad5da61be69cb05a1b201bc01653882ed` |
| `src/domains/character/liveact/liveact-dense-face-features-contour-metric.ts` | `86641f7ea12392494eeba94e895d1610ab5e447d07372e8d07ff446fc859b603` |
| `src/domains/character/liveact/liveact-dense-face-features-contract.ts` | `bad40c94a474fb5e24ba71e1aa97dcc412c8d5adcd7b50fdca458bc9941d817b` |
| `src/domains/character/liveact/liveact-dense-face-features-extract.ts` | `62f87df9609da5f4b966a4bf15a27d9b1cde7577110f6ad66590c2d0211a26ec` |
| `src/domains/character/liveact/liveact-dense-face-features-fixtures.ts` | `07526a067b5fadcd75a20c42611502bc40f05c9d109197090e7cea4c45580f21` |
| `src/domains/character/liveact/liveact-dense-face-features-normalize.ts` | `5964628e94a4724ce5fc7117c010047cc742982fd6653c817e7e0d0444c51e43` |
| `src/domains/character/liveact/liveact-diagnostics-peaks.ts` | `5d2ded3d128fd75c3b245ea3f9a2dbd61daf26d8d327b5456ff3f53a9576b6ef` |
| `src/domains/character/liveact/liveact-diagnostics-v2.ts` | `479eea88e545156aef5aa870671ed0832a518f611a8212c9ab35bc0cc7a64d99` |
| `src/domains/character/liveact/liveact-face-asset-contract.ts` | `830240cf234c2d0b7c62bf48fc9e54b7b9a5f7fad0dcf2b5ebbd713dd3e7e922` |
| `src/domains/character/liveact/liveact-face-contract.ts` | `88fe38ab1e2aa26cbc0a0296f36f17204389dfcbb92a820adcdea3357cbfdaac` |
| `src/domains/character/liveact/liveact-face-diagnostics.ts` | `94069279dff9f82f49190703b12decf2b0ef1544eaf0cb36026983f917a88261` |
| `src/domains/character/liveact/liveact-face-metrics.ts` | `ea1e385a9f2c0089388b156165ae6c0319dcb1848aacb98c6977bd2fc82eb6f7` |
| `src/domains/character/liveact/liveact-gaze-path.ts` | `85cbabb5bffc9c25f6ff2adda9aaf115c0800c05d0d8dc6f186d3dde5a5689a5` |
| `src/domains/character/liveact/liveact-hybrid-face-ab.ts` | `6a78877e092c1ffbd2bec581a95c727b57558ff21e2147284b56d2e04921168d` |
| `src/domains/character/liveact/liveact-hybrid-face-contract.ts` | `7aac3709478ca4d7ce039ae0b120dfe93f6a2da15750d5446762a98706b16181` |
| `src/domains/character/liveact/liveact-hybrid-face-fixtures.ts` | `1df200405d7c63d7034cab4674735f0d4b2d36de983c14b241bfbc9d8edc4abe` |
| `src/domains/character/liveact/liveact-hybrid-face-fusion.ts` | `f6167eea60cc6514675c02db585a38f9238b57e45d1daf636ada1e68ba6d52e8` |
| `src/domains/character/liveact/liveact-hybrid-face-solve.ts` | `c32d9cca218a06f89413f6cc1abe76d9a267b903651706308612c29109eed39a` |
| `src/domains/character/liveact/liveact-iris-gaze-ab.ts` | `4325a4c600967ebd4faba6a2fa182aeaba45033f67290543d472dd9fe392131c` |
| `src/domains/character/liveact/liveact-iris-gaze-contract.ts` | `18bce38e47aa498325827d096e2d4f8ee01d36bc8974dee737deb549e45a9052` |
| `src/domains/character/liveact/liveact-iris-gaze-fixtures.ts` | `68d30a2a873345ba18ea6597a3fe401866e1d06ff4089644f92ab0ad75fb6da8` |
| `src/domains/character/liveact/liveact-iris-gaze-solve.ts` | `40943a5e0902b15bc908b7a3873117c4f9bc138b88e60c19272ca8237a4d7ae6` |
| `src/domains/character/liveact/liveact-iris-gaze-sphere.ts` | `0474dd45eed8a95b9d1f7025c1b4ff8f8c84422ff44d6c3a8142f38f9211974a` |
| `src/domains/character/liveact/liveact-mediapipe-sample.ts` | `080f76930772b76fe8c4104da7cbc9fc6e221bbcce27a03bfcd8e21d63543356` |
| `src/domains/character/liveact/liveact-motion-test.ts` | `aa6d64d99d79f2b411286d2f008a6358e1d6fd34adeeec717198356227da0442` |
| `src/domains/character/liveact/liveact-network-frame.ts` | `5df6009112f465d8b0e6e79e4465e99524413466daf6e038171e8f0d2a2f7ff8` |
| `src/domains/character/liveact/liveact-perfect-fidelity-capture.ts` | `ef2761e06a3b705fd846c7d42efc38e7f3cedc27e6b7e4976939cb7b7f1e9ef1` |
| `src/domains/character/liveact/liveact-perfect-fidelity-contract.ts` | `1248d6c0840e9ba8888462e972b3a0ec581e53d397c17b492265dd7806cc841b` |
| `src/domains/character/liveact/liveact-perfect-fidelity-evaluate.ts` | `4db50963ae0a546688481ce0e534df7ce59a064f87658a067b28382088499cd6` |
| `src/domains/character/liveact/liveact-perfect-fidelity-fixtures.ts` | `d1264df10313fc1a0bc670439ca52e85e1e40510b2b341f6bc3fa1136ce3930f` |
| `src/domains/character/liveact/liveact-perfect-fidelity-math.ts` | `cf86d1a02a39b4714e221623a862a4faaf4a9528d0e9b301b41b222470d0641f` |
| `src/domains/character/liveact/liveact-perfect-fidelity-v2-e2e.ts` | `1cacc9128ec20c190438dcd694fc4909fd232ea2723906e40cb67c5fe294ef40` |
| `src/domains/character/liveact/liveact-performance-face-aliases.ts` | `11d48947074474063ba2c6fb6a6e001ef6b9e1c5282ec22884c3315b028acb2a` |
| `src/domains/character/liveact/liveact-performance-face-contract.ts` | `644f0f4c921be37015e0f4da5ee7de53f3733e2d65ed8a063ea1f0b77a25af31` |
| `src/domains/character/liveact/liveact-performance-face-drive.ts` | `c6f5c30dfcd4a19e47f2e3925cd5b415a7bb88e24fbfd92d829076d67f8d0bb9` |
| `src/domains/character/liveact/liveact-performance-face-validate.ts` | `21475e854875d2c4f94b52c6545178372cc394ef2b331a802bddb08b6d1537d9` |
| `src/domains/character/liveact/liveact-personal-calibration-ab.ts` | `e51cf66b978e8058f6b22d660746a9b5b18cd03493a0e6fd3245a6f0d93ae14e` |
| `src/domains/character/liveact/liveact-personal-calibration-contract.ts` | `fa229564df38933262c5e23c2596b24054fc1ccf4cf6d76f4c331e8806aa8345` |
| `src/domains/character/liveact/liveact-personal-calibration-fixtures.ts` | `e6668efa27ba993b34373ea904647640ef58f17d99db0f3445cdd5e72185a56a` |
| `src/domains/character/liveact/liveact-personal-calibration-solve.ts` | `fcf3f40a60769a9c917719865c087e11250102283e5a0ce49f0ae963ea7c90ea` |
| `src/domains/character/liveact/liveact-personal-calibration-store.ts` | `886c6a27fdfd3d50216c9d4f8477238a51398edb9aa5997dae06ce25ca57bea4` |
| `src/domains/character/liveact/liveact-remote-consumer.ts` | `af48f4b7213e7ce4cbef83678972ac7c839d917d341abafdf08260cf06853552` |
| `src/domains/character/liveact/liveact-retarget-profile.ts` | `a50d599bc07f441601322e36b84fae3542385c9a00244acdd4057d571f70f657` |
| `src/domains/character/liveact/liveact-runtime-policy.ts` | `ce4e5de733a4c22a47f286bff89f63071d1d176449916ff29865fadfff5f5220` |
| `src/domains/character/liveact/liveact-temporal-ab.ts` | `d12ee8aed4ca8fa0da58404a08deeee0605751081c2dee79ed559370a151598d` |
| `src/domains/character/liveact/liveact-temporal-contract.ts` | `8fea6f590878906999a12429251dbceb0a604e6499df2eea303d951684b13a52` |
| `src/domains/character/liveact/liveact-temporal-fixtures.ts` | `4797e70ff26464b81e461ee636497bc27937dbd925b9638d75dc2848ad9d1cec` |
| `src/domains/character/liveact/liveact-temporal-solve.ts` | `eb38b7c31bdd52f5cab3c8db0ba09aee7f3a002d0b46e43cadfefb529072ad92` |
| `src/domains/character/liveact/liveact-video-viewport-transform.ts` | `859550400ba76a025998d7d72b31e2e5025211d81b1c08b708840ab3005e1a88` |
| `src/domains/character/use-cases/assert-character-persistence.ts` | `d4e700ef5d5b083114b2b5873f05db31853f1c64776eb49edc1f5efadb57b081` |
| `src/domains/character/use-cases/avatar-presets.ts` | `b60afdfd7e6ced2f6007079f14f6f94a2c8717222b3c2ff7569bce2c6749970e` |
| `src/domains/character/use-cases/character-lore-examples.ts` | `df79463c8ceadd59ca98b67286fb9e1c336c27ab32a84b1ab0a140a6ee84f590` |
| `src/domains/character/use-cases/character-lore-traits.ts` | `6620c55286f3275387a3e86dbe072855d60a5b38f0807e9ea8d4002d4cb7fba0` |
| `src/domains/character/use-cases/dornhain-pregen-sheets.ts` | `9b709aa879dab1630e11256e3cfab3607acb577117f439378049845d85ec491a` |
| `src/domains/character/use-cases/genderReading.ts` | `d138d9b83399edbe8fa12e7a1b44b28eb020063c19aea9143c24cd9d36c83f8a` |
| `src/domains/character/use-cases/normalize-character.ts` | `06eebcb87d6930a296d413c20ce12422c08f61a4ec80273e3ead2f79771f1da2` |
| `src/domains/character/use-cases/sagatree-native-gm-presence.ts` | `05252b6954b433b7bc017930a5b4ec3cb430a036b8cafe4fa0a370290eb49675` |
| `src/domains/items/assets.ts` | `531258cd09a5e29affafb2d52d7154400cd17a19a7e4a0e1f05dffa26461ae24` |
| `src/domains/items/definition.ts` | `d32629e228c9fc2644fed22dead05cbfa3f3137b7c01175fb80ca43b29dc9c17` |
| `src/domains/items/fork.ts` | `6440d39ce6dd7b350936e7683b31094b5699c16d8375c8b53758053394660e38` |
| `src/domains/items/icon-assets.ts` | `afa9813b79e9cbd36e56c0ab1b378a07e055f531cac8091ccdb93f45230c0079` |
| `src/domains/items/index.ts` | `554c17a0e8e0674e038f7653823490e6fd10295c75ce27e371b6606991dc23d1` |
| `src/domains/items/library-query.ts` | `57f4db7917e453ce007afac8b34a32d821f254d0673e33f01f9ff10b71642580` |
| `src/domains/items/model3d-assets.ts` | `389043b61b7b9cea94ccc7e2c14a871b6e755d3bf428a205b3a3a278fe5fef2c` |
| `src/domains/items/normalize.ts` | `fb2f502996447402758c8258e29d042eaacd8f65e9f2603482c0210ebc1d8d04` |
| `src/domains/items/pack.ts` | `3214e2a3cbe1db088fb0eaca3d52503911f3c3601c6b01ed08bb75ef2707d975` |
| `src/domains/items/packs/build-standard-item.ts` | `2a1e5d1be8c243ca648cc0d93a182cddaac5fb95f1b69bfcd16defeca9e19127` |
| `src/domains/items/packs/contemporary-basic.ts` | `784cedfa4648b1e8392efdb96b5323c0b56f27439ca6b987e97e2704cfbefffe` |
| `src/domains/items/packs/context-packs.ts` | `768e1cf834ea03ecb0b6b3e2335da8e4356682da34bf045df5ba18a1dd9df6fb` |
| `src/domains/items/packs/core-snapshots.ts` | `2d57884388dd3e79b8e181173f37ca8e29c1489b87129d6d582af3c2b4af42f4` |
| `src/domains/items/packs/fantasy-basic.ts` | `afc389722e734df2bfe7d756387eb221a2d7137c4d9acea0244c291c436e43d5` |
| `src/domains/items/packs/index.ts` | `6c3277a688e4efe73ab6c1c3cd18b6707d8e07824d41fc5d30e24cbd581eae29` |
| `src/domains/items/packs/scifi-basic.ts` | `c23c12957c30563e47f98e972d8e3225cc74ddc1e8f714af1001be8c01586be3` |
| `src/domains/items/packs/terra-cona-starter.ts` | `ddc0265da09b611eb87d0c9b661e410cd1c29e357472e9f9a3be057060a4c4d6` |
| `src/domains/items/payload.ts` | `cca377861fecbee054a248d6df16baa630a1cedc496fac0fd34b0dc58e575efc` |
| `src/domains/items/taxonomy.ts` | `bcb214621ad07ec084ad6eae6a3f204a0388a4514d013d31a7ad77e2fd02510b` |
| `src/domains/items/validate.ts` | `9f0ec890c76e5d0207463ded01fe9d007370b374eaed35155003093f30eb6928` |
| `src/domains/items/world-catalog.ts` | `fc39966cc6290f6c59bfdef799cd9e972e7799978299b8fe83a6a8b4b1162941` |
| `src/domains/look/advanced-adaption.ts` | `c90df8e1dea1b4f641677cab0beec580b0904c3bdb272e7f6fa4cf42730770d5` |
| `src/domains/look/advanced-look-capability-status.ts` | `8812db0fc1121ffec2e1985650d4968e0c82e201d2db20363e6e248c1ea1c9dd` |
| `src/domains/look/advanced-look-provider-registry.ts` | `915dc569d7dac9a4fa0e79a8b5a5e4738e6a7ac90db9d41f4c9d6bd344277529` |
| `src/domains/look/capability-metadata.ts` | `2f0902e0e4f29931f8fc066251c234326af7d7b9e553713507f3adf7ba85dad2` |
| `src/domains/look/index.ts` | `e667f9f85e3f658bd33b596e73fbdb75bda168eadec2ffdd1c778d173337bc59` |
| `src/domains/look/invariants.ts` | `52acc9213f3b5a65b6e9cc76fadd47368b2f8d6d7e0d5ae73ccfa4d460df8a9d` |
| `src/domains/look/library-query.ts` | `ac9712635bf88db68a6b849454b5f18657ebc21f7e56140377f697e30cb23ac3` |
| `src/domains/look/parse.ts` | `087a08665705c6d82c92ddee83e40b19a7243c4f08d1a08d8744c2e0c5cc1306` |
| `src/domains/look/persistence-contracts.ts` | `fce690cdfa0bded2ae00b62f9db2043ae3b01fb0d9db7b489bc82e22c62dc97c` |
| `src/domains/look/personal-look-override.ts` | `c3d95da0d51245da6df9ae735297e025213d806a648f1ca6d822c2955b77df32` |
| `src/domains/look/reference-analysis.ts` | `e1157c73b47a86cf3d5115aff751807775cd6056e7f254b2b5fbf7278ced1e51` |
| `src/domains/look/resolve.ts` | `80e29915c579fbc187741192cc38e6f67154246ae1b97ee666b6e0d610baa584` |
| `src/domains/look/system-default.ts` | `eca9aacce5aa2f3e879ededa648b8c41eea133be4da9f37d0fbf8399c201fc19` |
| `src/domains/look/types.ts` | `50f245351c3f2168038a45831a0cb0c35ed5c15488aeacb3aff7f9ccc3d87262` |
| `src/domains/look/write-draft.ts` | `7c8b04b229269b73a26b64d68f0656dc5ada2048e75cd29d5a53887fc6f29e58` |
| `src/domains/media/index.ts` | `768ded2d0f0fd1d510d660924e787817673955dbeff021d7de9e0a8d8e38bdec` |
| `src/domains/media/optimization-contract.ts` | `ba9216dab79a9c03f66a16b77dedf1c26d4d00d6ae2693cc5a68919d1647846d` |
| `src/domains/media/optimization-policy.ts` | `6145574bc08d1eb94f54d488ebc1f8bc030c2a956e3e3fd24cb15a7c8e50c5ec` |
| `src/domains/project/contracts/project.types.ts` | `1777f75b3bd865b09e3fba61324b7331439f5846c98dea1230e27b6f976a0ca8` |
| `src/domains/resource-id/index.ts` | `0ba8da924c8d9d62250e0428d4acfed48b0055205d3e256808a3f6ac4d045c0b` |
| `src/domains/resource-id/public-resource-id.ts` | `6df4fbe9cc3c7c1705ab88c1fba8baea8e7daef9b3869b96dcef8ce1e547a9ca` |
| `src/domains/resource-id/screen-vs-modal.ts` | `3a4b3a3cbfba83eccd410cb08fdbe73c02c9b911effb3ff7918fdf703816ecb1` |
| `src/domains/resource-id/session-routing.ts` | `8a471af964126b08e663785fec8c260762629d673747ec8b72cec0369b963400` |
| `src/domains/rules/sagatree/abilities/catalog.ts` | `862ddd04f83553be069ef79f8384e272d4af5bad305eac7038ed3df12dfea794` |
| `src/domains/rules/sagatree/abilities/index.ts` | `362fdd9d91de45e97e0e639526a3af75683ba6b934f5a81470331b358d6aae01` |
| `src/domains/rules/sagatree/abilities/resolver.ts` | `908255c5ca8416fd624a932f82f7a094c3c57a3f561a42ae3a306664b7585ee9` |
| `src/domains/rules/sagatree/abilities/types.ts` | `0216183e5d2467ffea33798ebe0065149e1f9685bdb96aff38ac4ecd05f1a5d6` |
| `src/domains/rules/sagatree/attribute-progression/index.ts` | `1f7ef073a45fd01150c4a90c7b711953f9e0c9efe4ba235bb2cf93e5b6523ae3` |
| `src/domains/rules/sagatree/background-templates/index.ts` | `4f912284953deae8f0b241899e77c02a5e6c33d5b3b9003cab3e702d4e69fa96` |
| `src/domains/rules/sagatree/character-creation/index.ts` | `9e032fe110c4665ec6744e0750d07c57a5d6b083fb292b2bd6441e21db7cdb07` |
| `src/domains/rules/sagatree/items/carry-capacity.ts` | `1ea1910d07cbfcbbe5373a78a9256e79a746273f16a3c2e2e82693f1a17037df` |
| `src/domains/rules/sagatree/items/index.ts` | `ab296a0e5462aecb9c94a1e5b530a1afac2b1556d793c09eab631cad6bd62822` |
| `src/domains/rules/sagatree/items/resource-affordability.ts` | `ed42c8faa66a711bd8c7be240df38530bb2d02fff435d1f3aa200538f9388a09` |
| `src/domains/rules/sagatree/items/tool-rules.ts` | `3026c3797388370309b0ea33d1366969abc05b803654cf99c68c4eff42832f18` |
| `src/domains/rules/sagatree/items/types.ts` | `af76e6a5ebcec4a5e8acc3d3fd6461abfe083065c025080ef0b2ca851fdc6ff2` |
| `src/domains/rules/sagatree/items/validators.ts` | `257732bceab776a0afc34f01340eb7e47a94b5c9d984ebf3fff8e0bb7c8ff543` |
| `src/domains/rules/sagatree/skill-progression/index.ts` | `7b4f5f109d49785497b4639a154b6e3856d58e52421befa7fa0ba0a278967cb7` |
| `src/domains/rules/sagatree/species-trait-options/index.ts` | `b21687494d66c5e5b3e1b791eadf3aa1ecabb9094695768a7961bba8b36730c4` |
| `src/domains/session/contracts/live-session-access.ts` | `5c5fea67625237d0ae703e54e07dceb52d1694df8fe7bab6248b13810f4df411` |
| `src/domains/session/contracts/session-lifecycle.ts` | `c70eb365aa31906dc8cd8f7a3cc2c5ed1141b5bab8489a1d56ced8a41c1ce5be` |
| `src/domains/session/media/media-plane-contract.ts` | `7cba204291a86a1159b961048280899541f95c102abad8e2c8f61e7662ba8c1b` |
| `src/infrastructure/character/avatar/avatar-animation-runtime.ts` | `89675e644b5905e6b63f2fe0c13ae24c4733d9312d3853ce97f11d0b675bfc70` |
| `src/infrastructure/character/avatar/avatar-asset-manifests.ts` | `c0e4474978e3a23da83aaac0fd67ce67662f853dd41f90fb64f27032379258b9` |
| `src/infrastructure/character/avatar/avatar-cloth-physics-runtime.ts` | `bcd98577f43a537b5040fb26eb43ab3e6cf60bd088716c14a3bc18848ce0d7f3` |
| `src/infrastructure/character/avatar/avatar-creator-shader-body-tattoos.ts` | `afbde90ccf42e3e597a6d5faa332166f472a4fe2adc3fa785d724ea715f79f63` |
| `src/infrastructure/character/avatar/avatar-creator-shader-canvas.ts` | `a3a9c37096d9ff1625557b60dc2ab1c9f8baffa57c1cbd26c763445ab711258e` |
| `src/infrastructure/character/avatar/avatar-creator-shader-decals.ts` | `bb370bcc5b409b9dd4d579e4e68f806c0a75c7a2783bec384d59691ca21c46af` |
| `src/infrastructure/character/avatar/avatar-creator-shader-hair.ts` | `03f7ad632221075643219b589c53621a280cc52c52d5cf12723bdcaa0a634655` |
| `src/infrastructure/character/avatar/avatar-creator-shader-hero-face.ts` | `0bfc8b788f2684df702025d3806ebad29c02f863699ffdcf0fd990f2580e60b0` |
| `src/infrastructure/character/avatar/avatar-creator-shader-hero-res.ts` | `44b9d5be735174986a979a7316428183b6ed48b1b423152cffcc9e64ffa5ba75` |
| `src/infrastructure/character/avatar/avatar-creator-shader-materials.ts` | `5d986368f20f70b035a2cfee91dd894a5ec0a6935abe4e26a96b9a2b0336b2f4` |
| `src/infrastructure/character/avatar/avatar-creator-shader-muscle.ts` | `def82edf8404fdafea88955d3e04b1155f9ceca09e6e56975333ccf6e606319c` |
| `src/infrastructure/character/avatar/avatar-creator-shader-pbr-maps.ts` | `42367f62d8c2eb79016197704971b0b1b9bdbf036ad952774abdc44519b066d5` |
| `src/infrastructure/character/avatar/avatar-creator-shader-runtime.ts` | `0945d372997210125dbf8fd14a459fdb73d0a8dd1d9521e531d9f6bc979ddde9` |
| `src/infrastructure/character/avatar/avatar-creator-shader-sss.ts` | `46c8028cd5e2399941181e6c13e7f3d5579ed8183d66d9635b7266cdbaa68db7` |
| `src/infrastructure/character/avatar/avatar-creator-shader-stubble.ts` | `44ec5a2051b1a54d2ce371281d83431c6360331109c64dc3c85fe8243e9a1ad5` |
| `src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts` | `2ae2bbe97985692d1339549ca5730e4fc11c7ff66446dded468ee91abe276e91` |
| `src/infrastructure/character/avatar/avatar-facial-runtime.ts` | `ba34da83b2659525ffa523f9302b475682141d9908e4e962ba11395eebce2eec` |
| `src/infrastructure/character/avatar/avatar-horn-style-runtime.ts` | `b1c5db5d04886545a606887e17a340c50fd8063b714c99e0c1e982286eeae9b1` |
| `src/infrastructure/character/avatar/avatar-idle-pose-runtime.ts` | `6635b957014995498a38886a4b5fc272b4421c3e7b33f7278b7525acf30eb430` |
| `src/infrastructure/character/avatar/avatar-modular-traits-runtime.ts` | `8da79074c5aa8e05de3516259d42f65a4c93e56c481c83a56543c8bd2795c742` |
| `src/infrastructure/character/avatar/avatar-modular-wardrobe-helpers.ts` | `a7003eca3a3fcf4f1360272a43cc25ba00bd4341919075d8378dfdc58c766866` |
| `src/infrastructure/character/avatar/avatar-piercing-runtime.ts` | `fb68014224327c48e846d1a046b0625231b1e485c7292ada96d125ac58a1b545` |
| `src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts` | `20fc36187227725328dfd1142ebbce9c42f83b5ff8b20bfbdcbeb31c9e409d34` |
| `src/infrastructure/character/avatar/avatar-secondary-motion-runtime.ts` | `7e5afb11b23b4ba327d1c7eb5769b24e98ec9cc4184dd2926a1a0a3b9f6da279` |
| `src/infrastructure/character/avatar/avatar-showcase-materials.ts` | `49a607ea7f306e9f217d737fdb5c0fd334439e5dfc33a9d8b0c8bbe1354af241` |
| `src/infrastructure/character/avatar/avatar-skinned-wearable-runtime.ts` | `c8d73799025eb41c19deb58a717945068070783d3a0f43d11c2d6b4e985ee156` |
| `src/infrastructure/character/avatar/avatar-structure-scanner.ts` | `9b824439400cd99d35ecca9cabb9f1b945870a7b28feaf1d999f9ea85c41d6c1` |
| `src/infrastructure/character/avatar/base-body-catalog.ts` | `b2ddcc05a3b83c54312ea0eb669deff02b0f058a41b5c1f6b833c48475f9f499` |
| `src/infrastructure/character/avatar/body-profile-metrics.ts` | `327e1d33b62844c3819cbfdb6985ab2a4093842c596c633f086de6a4357e2e3a` |
| `src/infrastructure/character/avatar/character-avatar-artifact-service.ts` | `ff032c7a696b3e59715ff1e82c44f24ea65e6167a94cc79c08aa9fc87eca7e12` |
| `src/infrastructure/character/avatar/character-avatar-export-service.ts` | `d62fbbc1856d319a3d21ac786652634a081610bc207533f3da8b90f7df1ed591` |
| `src/infrastructure/character/avatar/character-avatar-import-service.ts` | `4710e74cf60e361730d8e5da3f8b9a3345603303ba06fffb2c43397b9c4ebaed` |
| `src/infrastructure/character/avatar/character-avatar-meshy-service.ts` | `512bc38f16d2815218a36901738a02bea9c38c9746c603ebffc418d0d1900064` |
| `src/infrastructure/character/avatar/character-studio-camera.ts` | `e18479ca96e083ba7c2611a4f1430ac02f70c5d8564e5161e4d2fbfe6514ca30` |
| `src/infrastructure/character/avatar/character-studio-face-mapping.ts` | `a9cc0c6175c9e89504178e895e599dea711417db28fefcc25c676ecaa3a7703e` |
| `src/infrastructure/character/avatar/character-studio-lighting.ts` | `226263364c49ef1904302d983008027223f4b6360747f22b91f723eb88649044` |
| `src/infrastructure/character/avatar/character-studio-manifest.ts` | `af5409910fb6f8a18ea2f5928dca2366b7574c19b7087aa2230add5989dfe77f` |
| `src/infrastructure/character/avatar/character-studio-model-helpers.ts` | `eea9be2edbd84fc129b60a25b0b54883344f71da3e9a7cb1d1df401db61f1ac2` |
| `src/infrastructure/character/avatar/character-studio-postfx.ts` | `b70c4984dabf1312c67f1a19d8605f69adcc01f4e061403319fb41cd41a75fb6` |
| `src/infrastructure/character/avatar/character-studio-runtime.ts` | `9a1eb4f73f8d3d303841ff581a6f3aae1f17f8467c0d5b9220bcc592abc3e5dc` |
| `src/infrastructure/character/avatar/character-studio-scene-ops.ts` | `354bd90deb6ab8c68e58af9fc51d3755e183e4b0b2c9108c057955f81e8f1d6c` |
| `src/infrastructure/character/avatar/character-studio-solavis-actors.ts` | `251557505c834e2bf1ab607070d9d0b03718f312af0af82af9474dff7904766d` |
| `src/infrastructure/character/avatar/character-studio-solavis-look.ts` | `6b8c108910a69d4ab2e204ce5bdf9c8a92736ce8722cb2478f000ca426a3f46c` |
| `src/infrastructure/character/avatar/face-anchor-runtime.ts` | `cbf8232fe4c3f79c5c9aed202abb45f0417a70d09e66dcbdfce27d98e4ebbaec` |
| `src/infrastructure/character/avatar/face-mapping-auto-pipeline.ts` | `a122b68f6bdd7430a27645a648ad0c964c6978a3f291983d21327d2f23ae3002` |
| `src/infrastructure/character/avatar/face-mapping-base-face-capture-visibility.ts` | `1c0db64fe1cf71890d86428b7c8d1102402ee7c117df09a53bfee0e2e887c516` |
| `src/infrastructure/character/avatar/face-mapping-raycast.ts` | `b5539da8ede65e334c68db68ed526c788253725773e06c4b992246b5ed322bc6` |
| `src/infrastructure/character/avatar/mtoon-style-applier.ts` | `7dc222a1d19977723ddb477e6f9a5818c9b5858a26dae127aca1f2ff9804effb` |
| `src/infrastructure/character/avatar/rig-analyzer.ts` | `2ad984e2e1f026d9684defd4d8941824b2ca2ca1e7d2e24f6cb1a9d479e18de6` |
| `src/infrastructure/character/avatar/rig-bone-aliases.ts` | `350285728959b192ee514de5379df638c28db9e665cfa88cff43915c4871c508` |
| `src/infrastructure/character/avatar/toonlab-compatibility-spike.ts` | `e896927b2a2fa4c4ad74550b0909a681596d41bdc356980a31afd42b493f5d30` |
| `src/infrastructure/character/avatar/trait-asset-allowlist.ts` | `e4a6c777ff25b413e79aec1d3398832f547cb6787aaddc5ad7fb932b46389a22` |
| `src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts` | `da44eee29e78afc90d29e4bfa439a340f5581e91344516e6ec29f6b0128121ad` |
| `src/infrastructure/character/character-adventure-arc-service.ts` | `b26c41bca40e5198bf295e4d3a01ebb34dc37674c5f1f744cccaff3d6fa69f2b` |
| `src/infrastructure/character/character-lore-service.ts` | `6f60bee2791fe2c313db260d72a66c9c1fe712732e5fe09c46807d1eba912880` |
| `src/infrastructure/character/character-preset-service.ts` | `f69c938c0445cc39f8339649d88199ef562b7561f127a745a4cfd7d71fe810b2` |
| `src/infrastructure/character/character-service.ts` | `b7d4693f30ada0c021246425bbf3289cbc847a8e384c37213b8a86bfff6753cb` |
| `src/infrastructure/character/character.persistence.ts` | `5ed5f363555b9c4a3922507e01a227f74aee706764065641eb27ac9510024bd5` |
| `src/infrastructure/character/host-character-adapter.ts` | `13f20441555da88736aa75337568f69c2e2d516ca2a1193f0fe3d4da83317fa8` |
| `src/infrastructure/character/host-character-ports.contract.ts` | `a731a0dd97b4e55beee4c08600f69d50112efec738935d93aafab65c4c223dfc` |
| `src/infrastructure/character/liveact/face-anchors-manifest-url.ts` | `e7d40a0bffeb9b24fd3cd472acc3ef6927d25635f1dbfa9b585a3a28413619ff` |
| `src/infrastructure/character/liveact/gltf-liveact-avatar-output.ts` | `2d97b650a5c7002ed43f72b853e861ba511a47bb8c2c737fc9462e02d1273577` |
| `src/infrastructure/character/liveact/index.ts` | `3e3ce524563528a2a6ab6b6940cbae21f2d3de43960af335bc7134cc32fa6046` |
| `src/infrastructure/character/liveact/liveact-avatar-output.ts` | `eef7c6414b56b555ab59ebfa8d1afefdcfa45712f0b1ccb07a545d9ad94a2555` |
| `src/infrastructure/character/liveact/liveact-camera-claim.ts` | `d5a618f0b3a1f6a6c50765672eb9e6641582b2396fae85fbf2745cf207f4efe7` |
| `src/infrastructure/character/liveact/liveact-character-face-debug.ts` | `c621a058728205ef614a4fabae4d9bfbb4bdeeb6fdc0caddddbc481d03ef5c16` |
| `src/infrastructure/character/liveact/liveact-engine-calibration.ts` | `de0c417889e6efd72ee5910c20d94026d28470072b216ed81adb9486b5f828ed` |
| `src/infrastructure/character/liveact/liveact-engine-helpers.ts` | `45a018db847059c0277b9c9053979f28bfd6e94565e01a2fd30edc3ee26616b2` |
| `src/infrastructure/character/liveact/liveact-engine.ts` | `4ae439957b0719f861d4c74b4f6ad905325ac24f5003d3261aceb7279aa52900` |
| `src/infrastructure/character/liveact/liveact-engine.types.ts` | `9503cccc36b8a9410b89663a687f380f36b182735f8a3ba9a9aeb9dff89a704a` |
| `src/infrastructure/character/liveact/liveact-eye-bone-aliases.ts` | `06dc05df830f8282f73d9252daa784c4a487ee2ea35d068fc888cda46a5e99ff` |
| `src/infrastructure/character/liveact/liveact-face-diagnostics.ts` | `f0161f4a9da643965e322086fbc52ef00c51710504c6c5cc2539aba5a0f7afc8` |
| `src/infrastructure/character/liveact/liveact-morph-target-index.ts` | `6698cea3bd02cad7eb5910e2126d33c1bcd55731edc07f439cebc6a04522623f` |
| `src/infrastructure/character/liveact/liveact-pose-drive.ts` | `03180a19b25c2959133f5d75cfc5a69a958044bb60c865258c033fc7e2f8a2da` |
| `src/infrastructure/character/liveact/liveact-retarget-profile-registry.ts` | `1933bed1da24853a8aac552a630a220f6924505db0af2fc77a7e1c1552e2a9d8` |
| `src/infrastructure/character/liveact/liveact-rig-debug.ts` | `0e58eeadc2186016d515d1d9125873e0250367daf9cf124cd51748510b54cdfc` |
| `src/infrastructure/character/liveact/liveact-session-transport.ts` | `edd2d7390e168b6bbf08015236671de118d4f33b49e3522d2b1d2d701d2e3499` |
| `src/infrastructure/character/liveact/mediapipe-dense-semantic-points-v1.ts` | `2584b01e048b95a5a5f82245cb49e76ea674171447100290a792a52a45bbd2ac` |
| `src/infrastructure/character/liveact/mediapipe-face-image-landmarker.ts` | `0bc4ecbd1b925bf86fb56535a0c6e91ffefd8f893a548f88686490a178eb20ed` |
| `src/infrastructure/character/liveact/mediapipe-face-source.ts` | `ae4ad98f7d39c27797d4421162a7f866b144a80f19f3b028422dcd6eefddcc2a` |
| `src/infrastructure/character/liveact/mediapipe-iris-geometry-v1.ts` | `5c097d026beeb882e78bbd2fb277555a6b47553ac7e0c41a665647e0421772df` |
| `src/infrastructure/character/liveact/mediapipe-sagatree-face-anchor-map-v1.ts` | `b092e31c50b885b9dbeb396ef2bdbfa39a953df717da7e0042e081849c173d9a` |
| `src/infrastructure/character/liveact/vrm-liveact-avatar-output.ts` | `f5ef95d582ee0f3a2ec47748e8d958306f3833d45a5e8e1b250d1eecfba5d9a6` |
| `src/infrastructure/host/host-library-assets-http.ts` | `a0e00943d53279f4679d1257f72bc0f407d6e98e2c9a14edb6fd6d90fa9f954b` |
| `src/infrastructure/host/host-library-http-core.ts` | `f458452461d6472158ea16b2c397196cfd5928eab8566153301e0d137dfce037` |
| `src/infrastructure/host/host-library-http.ts` | `fe3635145f4fe397715516e54d92cc37a35e6e884ea4c844749724b53cfa7bc4` |
| `src/infrastructure/host/host-library-npcs-http.ts` | `f572ebf558947a638d958108113287b87bdc0a3beb8b0864b16fe8a5f64fffb4` |
| `src/infrastructure/host/host-library-presets-avatars-http.ts` | `cce953554c01e253b066d7eeb8ace9e8017f24b8d61ac6ec02b0f8e7623d775f` |
| `src/infrastructure/host/host-project-http.ts` | `9ca2bcd19cd03aa9ec2a491dff462c594d9defb9d683ff851bae3201b9fbc172` |
| `src/infrastructure/host/host-session-http.ts` | `f0e603ecf93151669c7b809cb63aea3d0a98ed2ca17ae8f2768a5444bb9cab56` |
| `src/infrastructure/inventory/inventory-persistence.ts` | `5f2a560d1538ab72f24fb4a6742709444b8a0a13a26cc0a301b735569cc958b8` |
| `src/infrastructure/inventory/item-catalog-service.ts` | `736b6c08aba7a76c02cf2528f108d3faa718c0a962e6c21e5377c072db010f32` |
| `src/infrastructure/inventory/item-catalog.persistence.ts` | `a68903ba909af8030e81d28555a65798800c9a32a790a4281e96f52b1550c566` |
| `src/infrastructure/look/adapters/host-mtoon-look-adapter.ts` | `ed94a34dd656ecb9ca8ddf2f389dd2589b5c78d8100453f6648371ac6c539be4` |
| `src/infrastructure/look/adapters/toonlab-look-adapter.ts` | `4edeab261bda3b114a4a9c9d7dcdb16a1cc73c24df0db23539480aa3a0834acb` |
| `src/infrastructure/look/host-look-adapter.ts` | `f1c8129f9ff83fb5e586da01b59cf26e3d6e54385f20e631ee353d0802c409c1` |
| `src/infrastructure/look/host-look-ports.contract.ts` | `f815bac34628b904e1c813d4929872b688d6dc140bebdf2a17a586c11556cf0f` |
| `src/infrastructure/look/index.ts` | `9459251bdf2ae00dab0a11fdd0d77cc113264577367b61273e3a04c658aec47f` |
| `src/infrastructure/look/look-material-roles.ts` | `2e8161b18a046bb073664a586bb645dc1428c5796d04ade0b625c9339f8cfcdb` |
| `src/infrastructure/look/look-reference-analysis-service.ts` | `6d7aa8c45fd62cd4448f273eb642f681279613a88c2216b95a2f3fa74a8599fd` |
| `src/infrastructure/look/look-runtime-types.ts` | `f342a11b7eaddf755594cda1bddec8db03f87f906b1ab4c15e4b936ec2231669` |
| `src/infrastructure/look/look-runtime.ts` | `64487d02f2831514e86b721d41b0964ac8e99b37faf1a33b8771b4fa7b955d23` |
| `src/infrastructure/look/look-service.ts` | `3cfd97ccbc21d072865088cf1a0fe5f61e0a43e574f895d869ac80451cc25188` |
| `src/infrastructure/look/look.persistence.ts` | `ed0a97cba6560930610fc032bd7679b5a7e4b49f837e401cd5a872974598f482` |
| `src/infrastructure/media/optimizer/engines/audio/index.ts` | `7585190a705085692bff0896e08b4d78f791895b47e24d57deeaaa10bb669d4e` |
| `src/infrastructure/media/optimizer/engines/image/image.worker.ts` | `d34793b4de682556d9306194cfbcd05fdafdf215da25393f955d2669c7499276` |
| `src/infrastructure/media/optimizer/engines/image/index.ts` | `4944001b7e0f7784d487da2e60d06d845aa564e9ddd7516ff50633af1591a322` |
| `src/infrastructure/media/optimizer/engines/image/optimize-image.ts` | `bf73e826651227f704aff5ed584546a087f22f26c68a4c45ba918dfefbe7ce3e` |
| `src/infrastructure/media/optimizer/engines/image/raster-decode.ts` | `8ba5eda07565b10d1fb3d4090d068d12b1415399088c6c6b4a2aadc3fe4d290c` |
| `src/infrastructure/media/optimizer/engines/image/resource-limits.ts` | `1178fc226c85aee4f4989a7bd650d0b9830b37657c7499c1cec174b4aa9af364` |
| `src/infrastructure/media/optimizer/engines/image/types.ts` | `501095579c8bf1cc3af3a93147f4ab9fe1f280909c02e759d3d95c0f7151d45d` |
| `src/infrastructure/media/optimizer/engines/image/webp-budget.ts` | `7e7a1669b42c38b713f35952517260a61ca636cc6f84f29c76b949e3bcc2f70c` |
| `src/infrastructure/media/optimizer/engines/image/webp-worker-client.ts` | `718b74e3146c6723862f0a4639eb5b7905a35f70a8c0e3c6e33d530a4ef80b84` |
| `src/infrastructure/media/optimizer/engines/model3d/index.ts` | `bcc13ca0c9f7bfa1a68e6c893509b21e682fe2c44732945fba85215042ac6d62` |
| `src/infrastructure/media/optimizer/engines/video/index.ts` | `d8c6aaaabb2ad762d4c15f9ef4aa9bc016f5968b2512cfe52f71cb09655dd842` |
| `src/infrastructure/media/optimizer/index.ts` | `c1b162af47239195707de742a8991bea14d85f2238108968613c3bad3d91cf02` |
| `src/infrastructure/media/optimizer/media-optimizer.ts` | `7d58424f12b7855ccb3c0153270628850e03afc15c285b1fc2b47218918255d9` |
| `src/infrastructure/project/project-member-service.ts` | `40fc648e091c11dcdcf4535747d9db0cd6dc5da9e475663c3ff60dff9a53e594` |
| `src/infrastructure/project/project-service.ts` | `c7aa5aa25fa8fff3760028032e44d988007499276602cb8a9d66fc5587a40f21` |
| `src/infrastructure/session/media/livekit-media-plane-adapter.ts` | `ba41c95f3816b79818a9c312c056ec896ac75fd4633dba27954cdcdb797b381d` |
| `src/infrastructure/session/media/media-plane-adapter.ts` | `1dbdf0f7c75c1edc435fb629d5029a1c04806a5a6cbcf9b037ad8a620dcc34cd` |
| `src/infrastructure/session/media/media-token-client.ts` | `c554cc7bdddcf519de1aba83c9804ff8edf62e75f95c409aebb771fad023c7dd` |
| `src/infrastructure/session/media/memory-media-plane-adapter.ts` | `31fc7cee75c49c1e3af09b784e4a8dad3446bbe5ae5ddd6f7b2c9aee142dc5be` |
| `src/infrastructure/session/media/memory-media-plane-bus.ts` | `1616d229067f513a12c67319aec28649e3a0afdf77779f9071b595dc024ff193` |
| `src/infrastructure/session/media/session-media-plane.ts` | `ce8d3ec690f83745646400443d7870cd96383e341628a2d8f017e2d391fbb225` |
| `src/infrastructure/solavis-engine/actors.ts` | `991d008302e1db82a3c76d953493a60d2e60f22cc3d41dd42f0854b9064afeb0` |
| `src/infrastructure/solavis-engine/audio-presets.ts` | `144cfbb811fd6e97c12ab2bb7d7e54080037afadcc0519c3c9e1627cad81cb4f` |
| `src/infrastructure/solavis-engine/audio-types.ts` | `c55347db55103169f9143f4bef75356f86cae113c02cc69c789ae75315fbbb14` |
| `src/infrastructure/solavis-engine/audio.ts` | `75eec45491eac91c4ab55deb7e6b6f4eb2c25a6e0e2914e42f4c177e67961130` |
| `src/infrastructure/solavis-engine/body-hide-mask.ts` | `10273f914efe67a5be72c4d30b6bd26c3cb342e0999731aea894c9f62dae408e` |
| `src/infrastructure/solavis-engine/canvas-mask-compositor.ts` | `5a6460b61ae4f94b41a101f45077a9f9fa0d33a2ef01f0a641ce2178def26bb1` |
| `src/infrastructure/solavis-engine/character-lod.ts` | `adadaf398c16468564993a360a25b9be57636127711d8a5cf81c3d6d1771e178` |
| `src/infrastructure/solavis-engine/cloth-capsule-colliders.ts` | `90af3361a99f5cc859f47d7b02cb20c1332df0675c9c5e16d8e09921ea8b2e4b` |
| `src/infrastructure/solavis-engine/cloth-xpbd-solver.ts` | `9154c995ab1f0da3016fbe660e0da4e8e63350329b785a9e0cab2d37b5b19acc` |
| `src/infrastructure/solavis-engine/cloth-xpbd-topology.ts` | `4c55e48f5ffac86c0ea1927413e21f45fd14ecb53d7f7d728d6715e0bce82070` |
| `src/infrastructure/solavis-engine/cloud-shadows.ts` | `919a10bd4ef32560068791689bfa97794451dc837d96d8132e6f6fbbaa9cf152` |
| `src/infrastructure/solavis-engine/director.ts` | `9b98009252b32aca54db7669ab538493d6476df01abd08ebf1c842d0095f1671` |
| `src/infrastructure/solavis-engine/dynamic-resolution.ts` | `a73782e93ecfcab9d4ebdc0f4c50de136124dc2e8a0d65eb6f5274634a33c721` |
| `src/infrastructure/solavis-engine/engine.ts` | `f792ca9a010d84594c8ef2a960421e0e1f83360ae570c80c8ac3a993c3745ba5` |
| `src/infrastructure/solavis-engine/face-aaa-materials.ts` | `58c6ca9647d7a035a2e880bc8a86e305b41d45b795a2a4fa0b79252159620433` |
| `src/infrastructure/solavis-engine/hair-material.ts` | `c4fb11b7122bbe5ab5f54382948d075b029b40e31a433cd8d2c84c73eab6c548` |
| `src/infrastructure/solavis-engine/hero-face-transfer-math.ts` | `674b666415bad41e6f17946224a105b9077d4176e5de717902ab46a20361e34c` |
| `src/infrastructure/solavis-engine/hero-face-transfer.ts` | `cea6e721535b1f6b9f2e42f99d092aadfe5459129fd331acc3cd26b1f5713310` |
| `src/infrastructure/solavis-engine/ibl.ts` | `46eea1dace144237097514f14aef5c75159e4cbbb35d10b6cc8ad11c63a9b9d7` |
| `src/infrastructure/solavis-engine/impostor-shaders.ts` | `0a8cab134f281c7f45a2e78baf3cfa1a7f105d07ca0d23a10ea100e2a663d7cd` |
| `src/infrastructure/solavis-engine/impostor.ts` | `8c55cb1671c142c68231f21a52f165bc2cd8d314441c59ae1faf8e940c19cde6` |
| `src/infrastructure/solavis-engine/index.ts` | `97bf7a64652edde9f743788036e5085e2c3d56483907fd4656b40ae28eb3b207` |
| `src/infrastructure/solavis-engine/layered-garment-hide-mask.ts` | `7489154d90ffb87d94e7b17d84ec3f48511edc08579588ceb57fbedf1028ab70` |
| `src/infrastructure/solavis-engine/moods.ts` | `3c5ce7bce5c26ef0cce8358885651d473c04c3f1b1ee21ef143da6d47fa60621` |
| `src/infrastructure/solavis-engine/outline.ts` | `2e2b671d43bef02b1877e52bf3a947448dd43629f6537251b031fd4739f1a47b` |
| `src/infrastructure/solavis-engine/pbr.ts` | `4237e1d60acf9f86b497526de1d0f1288b47d8684350fdd441dda12d50fd6f8a` |
| `src/infrastructure/solavis-engine/postfx-emissive-bloom.ts` | `b9578dc1f327b1a32358548ea6014fd6d98306a522150648d51def4ddfbdb118` |
| `src/infrastructure/solavis-engine/postfx-grading.ts` | `d665bcc95e10d32ae8bc752ecb29809990ce7c0f1e48499cc5dd4548e8a6aa7f` |
| `src/infrastructure/solavis-engine/postfx.ts` | `743713eb9054790dd7ec289e8b2379502f5ef5c99a2ff5bb211bc41a3c163df8` |
| `src/infrastructure/solavis-engine/quality.ts` | `691a7d12e7aacf89f7d65fc178febcd14d7886fc57c4cd0c2f52c2ab85134ced` |
| `src/infrastructure/solavis-engine/shadows-helpers.ts` | `0530fb293d96ebdf420d5ce215046143ed170e6135d3301d119e5998e78758f6` |
| `src/infrastructure/solavis-engine/shadows.ts` | `13ef415b92fe3d51dbc4eb61d789b0e3eb97470a0fdfdbdb98f91e19b7a4f950` |
| `src/infrastructure/solavis-engine/showcase-materials.ts` | `cc6b412b68f5542934e3471a76903815d1f88838f05dc10ed4c0a87a66abb133` |
| `src/infrastructure/solavis-engine/soft-toon.ts` | `d2bc1b67060727ab16f9b8adc682fcfa269172fe6c0365223f518a863f3d6e9d` |
| `src/infrastructure/solavis-engine/stage.ts` | `f37155eded3c88a26c409a66d833cb29754455f2ac189bc1f2294850b3e65470` |
| `src/infrastructure/solavis-engine/telemetry.ts` | `2c3124831598ad28c56e179226d4af57fb129ff3280d394cb471570fa027d662` |
| `src/infrastructure/solavis-engine/vfx-pool.ts` | `d8ee9d5380a941544c5e6899384aa0dfba346fda68ccd3040014a57f744e6d3d` |
| `src/infrastructure/solavis-engine/world-atmosphere.ts` | `71fbc6d3b2edb114320dff1eb61fe61a7d2e20dc0bcff3e7559d8baa1990a0cb` |
| `src/infrastructure/solavis-engine/world-city-surface-shader.ts` | `5971a5fe05fbea349498081feb9d8b1da62eecbf989bfedf557985ed38543bc3` |
| `src/infrastructure/solavis-engine/world-focus-rug.ts` | `aaf83f646f4781b29d2074f01b1fac7f93f364272cee27c90b3bc9b59851fb48` |
| `src/infrastructure/solavis-engine/world-impostor-forest.ts` | `b23bcf88a7d0152647567da32a42d288ab12bbfed8a628a3a049e7ced5dfdddb` |
| `src/infrastructure/solavis-engine/world-road-spline-preview.ts` | `decfe9cc867ace4fc79e2be4d28c8561b68355246af8c242f905f344dac75fb2` |
| `src/infrastructure/solavis-engine/world-roads.ts` | `1c64ab8ef13d29f272fb89ba0ccbb2ba513fcb3977836e670d472b9cc1317354` |
| `src/infrastructure/solavis-engine/world-terrain-contours.ts` | `ad63c301e36dee50c74eab287161b58bbe4cafa74c7f8c8fcaad551952882268` |
| `src/infrastructure/solavis-engine/world-terrain-live-sculpt.ts` | `22e688d79d7eaa2a0c3173a60411b5ecb15d34cc5ceb7eaa7e21ce51e0bf4787` |
| `src/infrastructure/solavis-engine/world-terrain-scree.ts` | `686870c2aea01b112e74ad16e8f4fb58d2cf45b87fb89a2b205da19819a858ce` |
| `src/infrastructure/solavis-engine/world-third-person-actor.ts` | `d321f5e152bd0d13874b2cb51806a0abfa77da97ecf0352b533041a760b296f3` |
| `src/infrastructure/solavis-engine/world-zone-prop-preview.ts` | `7c55aa737647074263c95a859c9c30c894484cff3bad4f12cd41b4017e2a22e2` |
| `src/lib/authenticatedUser.ts` | `1f43db6ca10752b282e52649876cac78400672cfb998ec41a3ee77c23e93617b` |
| `src/lib/entityCache.ts` | `02b7a3d41ae651c6562d4523a1c94a395608aa13785f0849cfc9acd834aecd61` |
| `src/lib/hostAuthBridge.ts` | `83145595ddfda4a835910eda38614cf05fcec6a024bc1d63a67a345cbcb13e0f` |
| `src/lib/localAdmin.ts` | `103feaea892b0582022557ff81cef61105f3d9ed4eb421a20d8b0b415c2de498` |
| `src/lib/networkTimeout.ts` | `835466d4cd28abcdd579116b13a14e23b50f7308cd1e9aedf114d851f6aef851` |

