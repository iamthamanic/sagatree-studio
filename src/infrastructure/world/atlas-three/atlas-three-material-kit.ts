/**
 * atlas-three-material-kit — ATL3-M01 (#1297) Three.js procedural PBR material kit & LRU GPU cache.
 * Location: src/infrastructure/world/atlas-three/atlas-three-material-kit.ts
 *
 * Infrastructure layer (Three.js only — NO React, NO DOM, NO Host SDKs).
 * Delegates deterministic recipe resolution and CPU PBR buffer synthesis to
 * `src/domains/world/atlas`, wraps RGBA channels in `THREE.DataTexture`s,
 * enforces AuthZ World/Owner/Visibility isolation and LRU memory budgets,
 * and supports `lite` / `balanced` / `high` preset switching + fault fallback.
 */
import * as THREE from 'three';
import {
  ATLAS_MATERIAL_VARIANTS,
  buildAtlasMaterialCacheScopeKey,
  buildAtlasMaterialRecipe,
  resolveAtlasMaterialQualityTier,
  sanitizeMaterialSeedForVisibility,
  synthesizeProceduralPbrBuffers,
  type AtlasGraphicsPresetId,
  type AtlasMaterialCacheScope,
  type AtlasMaterialCategory,
  type AtlasMaterialQualityTier,
  type AtlasPbrSurfaceKind,
} from '../../../domains/world/atlas';

export type AtlasProceduralThreeTextureSet = {
  readonly map: THREE.DataTexture;
  readonly normal: THREE.DataTexture | null;
  readonly rough: THREE.DataTexture | null;
  readonly height: THREE.DataTexture | null;
  readonly textureCount: number;
  readonly estimatedBytes: number;
  readonly digest: string;
};

export type AtlasThreeMaterialCloneRegistry = {
  readonly register: (
    base: THREE.MeshStandardMaterial,
    clone: THREE.MeshStandardMaterial,
  ) => void;
  readonly unregister: (clone: THREE.MeshStandardMaterial) => void;
};

export type AtlasThreeMaterialKitStats = {
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly scopePurges: number;
  readonly liveTextures: number;
  readonly liveMaterials: number;
  readonly estimatedBytes: number;
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly fallbackActive: boolean;
  readonly activeVariantKeys: readonly string[];
};

export type AtlasThreeSurfaceDescriptor = {
  readonly pbr: AtlasPbrSurfaceKind | null;
  readonly color: string;
  readonly roughness: number;
  readonly metalness?: number;
  readonly normalScale: number;
  readonly vertexColors?: boolean;
  readonly emissive?: string;
};

export type AtlasThreeSurfaceMaterialInput = {
  readonly kind: AtlasPbrSurfaceKind;
  readonly seed?: string;
  readonly color?: string;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly normalScale?: number;
  readonly vertexColors?: boolean;
  readonly emissive?: string;
  readonly roughnessBias?: number;
  readonly tintHex?: string;
};

export type AtlasThreeCategoryVariantInput = {
  readonly category: AtlasMaterialCategory;
  readonly seed: string | number;
  readonly slot?: 'primary' | 'secondary';
  readonly hint?: string;
  readonly vertexColors?: boolean;
};

export type AtlasThreeMaterialKitOptions = {
  readonly presetId?: AtlasGraphicsPresetId;
  readonly authScope?: AtlasMaterialCacheScope;
  readonly scope?: AtlasMaterialCacheScope;
  readonly maxAnisotropy?: number;
  readonly seed?: string;
  readonly maxCacheBytesOverride?: number;
  readonly maxEntriesOverride?: number;
  readonly injectSynthesisFault?: boolean;
};

type TextureCacheEntry = {
  readonly key: string;
  readonly set: AtlasProceduralThreeTextureSet;
};

type MaterialCacheEntry = {
  key: string;
  readonly material: THREE.MeshStandardMaterial;
  readonly surfaceKey: string;
  readonly spec: AtlasThreeSurfaceDescriptor;
  readonly effectiveSeed: string;
  readonly tintHex: string | undefined;
  readonly roughnessBias: number | undefined;
  texCacheKey: string | null;
  needsTextureBind: boolean;
};

const DEFAULT_AUTH_SCOPE: AtlasMaterialCacheScope = {
  worldId: 'default',
  ownerId: null,
  visibility: 'gm',
  sagaPublicId: null,
};

const DEFAULT_SEED = 'sagatree-default';
const HIGH_PRESET_BUMP_SCALE = 0.35;
const MAX_MATERIAL_CACHE_ENTRIES = 192;

function lenToken(raw: string): string {
  return `${raw.length}:${raw}`;
}

function disposeTextureSet(set: AtlasProceduralThreeTextureSet): void {
  set.map.dispose();
  set.normal?.dispose();
  set.rough?.dispose();
  set.height?.dispose();
}

function clearMaterialMaps(mat: THREE.MeshStandardMaterial): void {
  mat.map = null;
  mat.normalMap = null;
  mat.roughnessMap = null;
  mat.bumpMap = null;
  mat.bumpScale = 0;
  mat.needsUpdate = true;
}

function applyTextureSetToMaterial(
  mat: THREE.MeshStandardMaterial,
  set: AtlasProceduralThreeTextureSet,
  spec: AtlasThreeSurfaceDescriptor,
  tier: AtlasMaterialQualityTier,
): void {
  mat.map = set.map;

  if (tier.enableNormalMap && set.normal) {
    mat.normalMap = set.normal;
    mat.normalScale.set(spec.normalScale, spec.normalScale);
  } else {
    mat.normalMap = null;
  }

  mat.roughnessMap = tier.enableRoughnessMap && set.rough ? set.rough : null;

  if (tier.enableBumpMap && !tier.enableNormalMap && set.height) {
    mat.bumpMap = set.height;
    mat.bumpScale = HIGH_PRESET_BUMP_SCALE;
  } else {
    mat.bumpMap = null;
    mat.bumpScale = 0;
  }

  mat.needsUpdate = true;
}

/**
 * AuthZ-scoped, preset-aware Three.js procedural PBR material & texture kit.
 * Safely works in both browser WebGL and headless Node environments.
 */
export class AtlasThreeMaterialKit {
  private currentPresetId: AtlasGraphicsPresetId;
  private authScope: AtlasMaterialCacheScope;
  private authScopeKey: string;
  private readonly maxAnisotropy: number;
  private seed: string;
  private readonly maxCacheBytesOverride: number | undefined;
  private readonly maxEntriesOverride: number | undefined;
  private injectSynthesisFault: boolean;

  private readonly textureCache = new Map<string, TextureCacheEntry>();
  private readonly materialCache = new Map<string, MaterialCacheEntry>();
  private readonly materialClones = new Map<THREE.MeshStandardMaterial, Set<THREE.MeshStandardMaterial>>();
  private readonly cloneToBase = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private scopePurges = 0;
  private liveTexturesCount = 0;
  private estimatedBytes = 0;
  private fallbackActive = false;
  private mutationVersion = 0;

  constructor(options?: AtlasThreeMaterialKitOptions) {
    this.currentPresetId = options?.presetId ?? 'balanced';
    this.authScope = { ...(options?.authScope ?? options?.scope ?? DEFAULT_AUTH_SCOPE) };
    this.authScopeKey = buildAtlasMaterialCacheScopeKey(this.authScope);
    this.maxAnisotropy = Math.max(1, options?.maxAnisotropy ?? 4);
    this.seed = (options?.seed ?? DEFAULT_SEED).trim() || DEFAULT_SEED;
    this.maxCacheBytesOverride = options?.maxCacheBytesOverride;
    this.maxEntriesOverride = options?.maxEntriesOverride;
    this.injectSynthesisFault = options?.injectSynthesisFault ?? false;
  }

  /** Active graphics quality preset (`lite` | `balanced` | `high`). */
  get presetId(): AtlasGraphicsPresetId {
    return this.currentPresetId;
  }

  /**
   * Switches AuthZ cache scope. On any scope change, all cached textures and
   * materials are disposed and purged immediately to prevent cross-scope leakage.
   */
  getMutationVersion(): number {
    return this.mutationVersion;
  }

  setAuthScope(scope: AtlasMaterialCacheScope): boolean {
    const nextKey = buildAtlasMaterialCacheScopeKey(scope);
    if (nextKey === this.authScopeKey) {
      return false;
    }

    this.disposeCachedResources();
    this.scopePurges += 1;
    this.mutationVersion += 1;
    this.authScope = { ...scope };
    this.authScopeKey = nextKey;
    return true;
  }

  getAuthScope(): AtlasMaterialCacheScope {
    return this.authScope;
  }

  setSeed(seed: string): void {
    this.seed = seed.trim() || DEFAULT_SEED;
  }

  getSeed(): string {
    return this.seed;
  }

  getPresetId(): AtlasGraphicsPresetId {
    return this.currentPresetId;
  }

  setInjectSynthesisFault(enabled: boolean): void {
    this.injectSynthesisFault = enabled;
    if (!enabled) {
      this.fallbackActive = false;
    }
  }

  /**
   * Synthesizes or retrieves a cached seamless PBR `DataTexture` set for `kind`.
   * Sanitizes seeds in `player` visibility before keying/synthesis, and returns
   * `null` with `fallbackActive = true` if synthesis fails or a fault is injected.
   */
  getTextureSet(input: {
    readonly kind: AtlasPbrSurfaceKind;
    readonly seed?: string;
    readonly tintHex?: string;
    readonly roughnessBias?: number;
    readonly normalStrength?: number;
  }): AtlasProceduralThreeTextureSet | null {
    const effectiveSeed = this.resolveEffectiveSeed(input.seed);
    return this.getTextureSetForEffectiveSeed({
      kind: input.kind,
      effectiveSeed,
      tintHex: input.tintHex,
      roughnessBias: input.roughnessBias,
      normalStrength: input.normalStrength,
    });
  }

  private getTextureSetForEffectiveSeed(input: {
    readonly kind: AtlasPbrSurfaceKind;
    readonly effectiveSeed: string;
    readonly tintHex?: string;
    readonly roughnessBias?: number;
    readonly normalStrength?: number;
    readonly batchProtectedKeys?: Set<string>;
  }): AtlasProceduralThreeTextureSet | null {
    const cacheKey = this.buildTextureCacheKey(
      input.kind,
      input.effectiveSeed,
      input.tintHex,
      input.roughnessBias,
      input.normalStrength,
    );

    const existing = this.textureCache.get(cacheKey);
    if (existing) {
      this.textureCache.delete(cacheKey);
      this.textureCache.set(cacheKey, existing);
      input.batchProtectedKeys?.add(cacheKey);
      this.hits += 1;
      return existing.set;
    }

    this.misses += 1;
    if (this.injectSynthesisFault) {
      this.fallbackActive = true;
      return null;
    }

    const createdTextures: THREE.DataTexture[] = [];
    try {
      const tier = resolveAtlasMaterialQualityTier(this.currentPresetId);
      const allocNormal = tier.enableNormalMap;
      const allocRoughness = tier.enableRoughnessMap;
      const allocHeight = tier.enableBumpMap && !tier.enableNormalMap;
      const buffers = synthesizeProceduralPbrBuffers({
        kind: input.kind,
        seed: input.effectiveSeed,
        size: tier.resolution,
        tintHex: input.tintHex,
        roughnessBias: input.roughnessBias,
        normalStrength: input.normalStrength,
        channels: {
          normal: allocNormal,
          roughness: allocRoughness,
          height: allocHeight,
        },
      });

      const anisotropy = Math.min(this.maxAnisotropy, tier.anisotropy);
      const makeDataTexture = (data: Uint8ClampedArray, srgb: boolean): THREE.DataTexture => {
        const tex = new THREE.DataTexture(
          data,
          buffers.size,
          buffers.size,
          THREE.RGBAFormat,
          THREE.UnsignedByteType,
        );
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.flipY = false;
        tex.generateMipmaps = tier.mipmaps;
        tex.minFilter = tier.mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = anisotropy;
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        createdTextures.push(tex);
        return tex;
      };

      const textureCount =
        1 + (allocNormal ? 1 : 0) + (allocRoughness ? 1 : 0) + (allocHeight ? 1 : 0);
      const set: AtlasProceduralThreeTextureSet = {
        map: makeDataTexture(buffers.albedo, true),
        normal: allocNormal ? makeDataTexture(buffers.normal, false) : null,
        rough: allocRoughness ? makeDataTexture(buffers.roughness, false) : null,
        height: allocHeight ? makeDataTexture(buffers.heightRgba, false) : null,
        textureCount,
        estimatedBytes: Math.round(
          buffers.albedo.byteLength * textureCount * (tier.mipmaps ? 1.333 : 1),
        ),
        digest: buffers.digest,
      };

      this.textureCache.set(cacheKey, { key: cacheKey, set });
      this.estimatedBytes += set.estimatedBytes;
      this.liveTexturesCount += set.textureCount;
      this.fallbackActive = false;
      this.mutationVersion += 1;
      const protectedKeys = input.batchProtectedKeys ?? new Set<string>();
      protectedKeys.add(cacheKey);
      this.evictTexturesToBudget(tier, protectedKeys);
      return set;
    } catch (err) {
      for (const tex of createdTextures) {
        tex.dispose();
      }
      console.warn('[atlas-three-material-kit] Procedural texture synthesis fallback:', err);
      this.fallbackActive = true;
      return null;
    }
  }

  /**
   * Returns a cached `THREE.MeshStandardMaterial` configured for the active
   * quality preset. Falls back cleanly to untextured material on synthesis fault.
   */
  getSurfaceMaterial(
    surfaceKey: string,
    spec: AtlasThreeSurfaceDescriptor,
    options?: {
      readonly seed?: string;
      readonly roughnessBias?: number;
      readonly tintHex?: string;
    },
  ): THREE.MeshStandardMaterial;
  getSurfaceMaterial(input: AtlasThreeSurfaceMaterialInput): THREE.MeshStandardMaterial;
  getSurfaceMaterial(
    surfaceKeyOrInput: string | AtlasThreeSurfaceMaterialInput,
    specArg?: AtlasThreeSurfaceDescriptor,
    optionsArg?: {
      readonly seed?: string;
      readonly roughnessBias?: number;
      readonly tintHex?: string;
    },
  ): THREE.MeshStandardMaterial {
    const surfaceKey =
      typeof surfaceKeyOrInput === 'string' ? surfaceKeyOrInput : surfaceKeyOrInput.kind;
    const spec: AtlasThreeSurfaceDescriptor =
      typeof surfaceKeyOrInput === 'string'
        ? specArg!
        : {
            pbr: surfaceKeyOrInput.kind,
            color: surfaceKeyOrInput.color ?? '#ffffff',
            roughness: surfaceKeyOrInput.roughness ?? 0.88,
            metalness: surfaceKeyOrInput.metalness ?? 0,
            normalScale: surfaceKeyOrInput.normalScale ?? 0.72,
            vertexColors: surfaceKeyOrInput.vertexColors,
            emissive: surfaceKeyOrInput.emissive,
          };
    const options =
      typeof surfaceKeyOrInput === 'string'
        ? optionsArg
        : {
            seed: surfaceKeyOrInput.seed,
            roughnessBias: surfaceKeyOrInput.roughnessBias,
            tintHex: surfaceKeyOrInput.tintHex,
          };

    const effectiveSeed = this.resolveEffectiveSeed(options?.seed);
    const tint = options?.tintHex ?? '';
    const bias = options?.roughnessBias ?? 0;
    const matKey = this.buildMaterialCacheKey(
      surfaceKey,
      this.currentPresetId,
      effectiveSeed,
      spec,
      tint,
      bias,
    );

    const existing = this.materialCache.get(matKey);
    if (existing) {
      this.materialCache.delete(matKey);
      this.materialCache.set(matKey, existing);
      if (existing.needsTextureBind && existing.spec.pbr) {
        this.bindTexturesForEntry(existing);
      } else if (existing.texCacheKey) {
        this.touchTextureEntry(existing.texCacheKey);
      }
      return existing.material;
    }

    const material = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness ?? 0,
      vertexColors: spec.vertexColors ?? false,
    });
    if (spec.emissive) {
      material.emissive = new THREE.Color(spec.emissive);
      material.emissiveIntensity = 1.9;
      material.toneMapped = false;
    }

    const entry: MaterialCacheEntry = {
      key: matKey,
      material,
      surfaceKey,
      spec,
      effectiveSeed,
      tintHex: options?.tintHex,
      roughnessBias: options?.roughnessBias,
      texCacheKey: null,
      needsTextureBind: spec.pbr !== null,
    };

    if (spec.pbr !== null) {
      this.bindTexturesForEntry(entry);
    } else {
      entry.needsTextureBind = false;
    }

    this.materialCache.set(matKey, entry);
    this.evictExcessMaterials();
    return material;
  }

  /**
   * Resolves a seeded domain material recipe and returns the corresponding
   * cached `THREE.MeshStandardMaterial` for `category` and `slot`.
   */
  getCategoryVariantMaterial(
    category: AtlasMaterialCategory,
    seed: string | number,
    options?: {
      readonly slot?: 'primary' | 'secondary';
      readonly hint?: string;
      readonly vertexColors?: boolean;
    },
  ): THREE.MeshStandardMaterial;
  getCategoryVariantMaterial(input: AtlasThreeCategoryVariantInput): THREE.MeshStandardMaterial;
  getCategoryVariantMaterial(
    categoryOrInput: AtlasMaterialCategory | AtlasThreeCategoryVariantInput,
    seedArg?: string | number,
    optionsArg?: {
      readonly slot?: 'primary' | 'secondary';
      readonly hint?: string;
      readonly vertexColors?: boolean;
    },
  ): THREE.MeshStandardMaterial {
    const category =
      typeof categoryOrInput === 'string' ? categoryOrInput : categoryOrInput.category;
    const seed = typeof categoryOrInput === 'string' ? seedArg! : categoryOrInput.seed;
    const options =
      typeof categoryOrInput === 'string'
        ? optionsArg
        : {
            slot: categoryOrInput.slot,
            hint: categoryOrInput.hint,
            vertexColors: categoryOrInput.vertexColors,
          };

    const recipeSeed =
      this.authScope.visibility === 'player'
        ? sanitizeMaterialSeedForVisibility(String(seed), 'player', this.authScopeKey)
        : seed;
    const variantMatch = options?.hint
      ? ATLAS_MATERIAL_VARIANTS[category].find((variant) => variant === options.hint)
      : undefined;

    const recipe = buildAtlasMaterialRecipe({
      category,
      seed: recipeSeed,
      variant: variantMatch,
      presetId: this.currentPresetId,
    });

    const slot = options?.slot ?? 'primary';
    const pbrKind = slot === 'secondary' ? recipe.secondaryKind : recipe.primaryKind;
    const tintHex = slot === 'secondary' ? recipe.secondaryTintHex : recipe.tintHex;
    const roughness = Math.max(0.1, Math.min(1, 0.85 + recipe.roughnessBias));

    return this.getSurfaceMaterial(
      `cat:${category}:${recipe.variant}:${slot}`,
      {
        pbr: pbrKind,
        color: tintHex,
        roughness,
        metalness: 0,
        normalScale: recipe.normalStrength,
        vertexColors: options?.vertexColors ?? false,
      },
      {
        seed: String(recipe.seedNumber),
        roughnessBias: recipe.roughnessBias,
        tintHex,
      },
    );
  }

  /**
   * Switches quality tier (`lite` / `balanced` / `high`), disposes texture sets
   * from the prior resolution, and rebinds active cached materials + mounted clones.
   */
  applyPreset(presetId: AtlasGraphicsPresetId): void {
    if (presetId === this.currentPresetId) {
      return;
    }

    const hadLiveTexture = new Set<MaterialCacheEntry>();
    for (const entry of this.materialCache.values()) {
      if (entry.texCacheKey !== null && this.textureCache.has(entry.texCacheKey)) {
        hadLiveTexture.add(entry);
      }
    }

    this.currentPresetId = presetId;
    this.disposeTextureCache();
    this.mutationVersion += 1;

    // Preserve active mounted working set as newest in LRU over uncloned off-screen history.
    const unclonedEntries: MaterialCacheEntry[] = [];
    const clonedEntries: MaterialCacheEntry[] = [];
    for (const entry of this.materialCache.values()) {
      if ((this.materialClones.get(entry.material)?.size ?? 0) > 0) {
        clonedEntries.push(entry);
      } else {
        unclonedEntries.push(entry);
      }
    }
    const orderedEntries = [...unclonedEntries, ...clonedEntries];

    const migrated = new Map<string, MaterialCacheEntry>();
    for (const entry of orderedEntries) {
      const nextKey = this.buildMaterialCacheKey(
        entry.surfaceKey,
        presetId,
        entry.effectiveSeed,
        entry.spec,
        entry.tintHex ?? '',
        entry.roughnessBias ?? 0,
      );
      const hasActiveClones = (this.materialClones.get(entry.material)?.size ?? 0) > 0;

      if (entry.spec.pbr !== null && (hadLiveTexture.has(entry) || hasActiveClones)) {
        this.bindTexturesForEntry(entry);
      } else {
        clearMaterialMaps(entry.material);
        this.syncClonesFromBase(entry.material);
        entry.texCacheKey = null;
        entry.needsTextureBind = entry.spec.pbr !== null;
      }

      const duplicate = migrated.get(nextKey);
      if (duplicate && duplicate.material !== entry.material) {
        const dupClones = this.materialClones.get(duplicate.material);
        if (dupClones) {
          for (const clone of [...dupClones]) {
            this.registerMaterialClone(entry.material, clone);
          }
        }
        duplicate.material.dispose();
      }
      entry.key = nextKey;
      migrated.set(nextKey, entry);
    }

    this.materialCache.clear();
    for (const [k, entry] of migrated) {
      this.materialCache.set(k, entry);
    }
    this.evictTexturesToBudget(resolveAtlasMaterialQualityTier(presetId));
  }

  registerMaterialClone(
    base: THREE.MeshStandardMaterial,
    clone: THREE.MeshStandardMaterial,
  ): void {
    this.unregisterMaterialClone(clone);
    let clones = this.materialClones.get(base);
    if (!clones) {
      clones = new Set<THREE.MeshStandardMaterial>();
      this.materialClones.set(base, clones);
    }
    clones.add(clone);
    this.cloneToBase.set(clone, base);
  }

  unregisterMaterialClone(clone: THREE.MeshStandardMaterial): void {
    const base = this.cloneToBase.get(clone);
    if (!base) return;
    this.cloneToBase.delete(clone);
    const clones = this.materialClones.get(base);
    if (!clones) return;
    clones.delete(clone);
    if (clones.size === 0) {
      this.materialClones.delete(base);
    }
  }

  /** Marks every live GPU texture for re-upload after a WebGL context restore. */
  handleContextRestored(): void {
    for (const entry of this.textureCache.values()) {
      entry.set.map.needsUpdate = true;
      if (entry.set.normal) entry.set.normal.needsUpdate = true;
      if (entry.set.rough) entry.set.rough.needsUpdate = true;
      if (entry.set.height) entry.set.height.needsUpdate = true;
    }
  }

  /** Idempotently disposes all cached textures and materials and resets counters. */
  dispose(): void {
    this.disposeCachedResources();
  }

  forEachCachedSurfaceMaterial(
    visitor: (surfaceKey: string, material: THREE.MeshStandardMaterial) => void,
  ): void {
    for (const entry of this.materialCache.values()) {
      visitor(entry.surfaceKey, entry.material);
    }
  }

  getLiveMaterialCount(): number {
    return this.materialCache.size;
  }

  getStats(): AtlasThreeMaterialKitStats {
    return {
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      scopePurges: this.scopePurges,
      liveTextures: this.liveTexturesCount,
      liveMaterials: this.materialCache.size,
      estimatedBytes: this.estimatedBytes,
      presetId: this.currentPresetId,
      authScopeKey: this.authScopeKey,
      fallbackActive: this.fallbackActive,
      activeVariantKeys: Array.from(this.materialCache.keys()),
    };
  }

  private resolveEffectiveSeed(rawSeed?: string): string {
    const normalized = (rawSeed ?? this.seed).trim() || DEFAULT_SEED;
    if (this.authScope.visibility === 'player') {
      return sanitizeMaterialSeedForVisibility(normalized, 'player', this.authScopeKey);
    }
    return normalized;
  }

  private buildTextureCacheKey(
    kind: AtlasPbrSurfaceKind,
    effectiveSeed: string,
    tintHex?: string,
    roughnessBias?: number,
    normalStrength?: number,
  ): string {
    return [
      lenToken(this.authScopeKey),
      lenToken(this.currentPresetId),
      lenToken(kind),
      lenToken(effectiveSeed),
      lenToken(tintHex ?? ''),
      String(roughnessBias ?? 0),
      String(normalStrength ?? ''),
    ].join('|');
  }

  private buildMaterialCacheKey(
    surfaceKey: string,
    presetId: AtlasGraphicsPresetId,
    effectiveSeed: string,
    spec: AtlasThreeSurfaceDescriptor,
    tint: string,
    bias: number,
  ): string {
    return [
      lenToken(this.authScopeKey),
      lenToken(surfaceKey),
      lenToken(presetId),
      lenToken(effectiveSeed),
      lenToken(spec.pbr ?? 'none'),
      lenToken(spec.color),
      String(spec.roughness),
      String(spec.metalness ?? 0),
      String(spec.normalScale),
      String(spec.vertexColors ?? false),
      lenToken(spec.emissive ?? ''),
      lenToken(tint),
      String(bias),
    ].join('|');
  }

  private touchTextureEntry(cacheKey: string): void {
    const entry = this.textureCache.get(cacheKey);
    if (!entry) return;
    this.textureCache.delete(cacheKey);
    this.textureCache.set(cacheKey, entry);
  }

  private syncClonesFromBase(base: THREE.MeshStandardMaterial): void {
    const clones = this.materialClones.get(base);
    if (!clones || clones.size === 0) return;
    for (const clone of clones) {
      clone.map = base.map;
      clone.normalMap = base.normalMap;
      clone.roughnessMap = base.roughnessMap;
      clone.bumpMap = base.bumpMap;
      clone.bumpScale = base.bumpScale;
      clone.normalScale.copy(base.normalScale);
      clone.needsUpdate = true;
    }
  }

  private bindTexturesForEntry(entry: MaterialCacheEntry, batchProtectedKeys?: Set<string>): void {
    const pbrKind = entry.spec.pbr;
    if (pbrKind === null) {
      clearMaterialMaps(entry.material);
      this.syncClonesFromBase(entry.material);
      entry.texCacheKey = null;
      entry.needsTextureBind = false;
      this.mutationVersion += 1;
      return;
    }

    const tex = this.getTextureSetForEffectiveSeed({
      kind: pbrKind,
      effectiveSeed: entry.effectiveSeed,
      tintHex: entry.tintHex,
      roughnessBias: entry.roughnessBias,
      batchProtectedKeys,
    });

    if (!tex) {
      clearMaterialMaps(entry.material);
      this.syncClonesFromBase(entry.material);
      entry.texCacheKey = null;
      entry.needsTextureBind = true;
      this.mutationVersion += 1;
      return;
    }

    const tier = resolveAtlasMaterialQualityTier(this.currentPresetId);
    applyTextureSetToMaterial(entry.material, tex, entry.spec, tier);
    this.syncClonesFromBase(entry.material);
    entry.texCacheKey = this.buildTextureCacheKey(
      pbrKind,
      entry.effectiveSeed,
      entry.tintHex,
      entry.roughnessBias,
      undefined,
    );
    entry.needsTextureBind = false;
    this.mutationVersion += 1;
  }

  private evictExcessMaterials(): void {
    while (this.materialCache.size > MAX_MATERIAL_CACHE_ENTRIES) {
      let lastInsertedKey: string | undefined;
      for (const candidateKey of this.materialCache.keys()) {
        lastInsertedKey = candidateKey;
      }
      let evictKey: string | undefined;
      for (const [candidateKey, candidateEntry] of this.materialCache) {
        if (candidateKey === lastInsertedKey) continue;
        if ((this.materialClones.get(candidateEntry.material)?.size ?? 0) === 0) {
          evictKey = candidateKey;
          break;
        }
      }
      if (evictKey === undefined) {
        // Hard-cap fallback when > MAX_MATERIAL_CACHE_ENTRIES older entries all carry clones:
        // evict the oldest cloned entry without clearing mounted clone maps, sparing the newest entry.
        for (const candidateKey of this.materialCache.keys()) {
          if (candidateKey === lastInsertedKey) continue;
          evictKey = candidateKey;
          break;
        }
      }
      if (evictKey === undefined) break;
      const entry = this.materialCache.get(evictKey);
      this.materialCache.delete(evictKey);
      if (entry) {
        const clones = this.materialClones.get(entry.material);
        if (clones) {
          for (const clone of clones) {
            this.cloneToBase.delete(clone);
          }
          this.materialClones.delete(entry.material);
        }
        entry.material.dispose();
        this.evictions += 1;
      }
    }
  }

  private evictTexturesToBudget(
    tier: AtlasMaterialQualityTier,
    protectedKeys?: ReadonlySet<string>,
  ): void {
    const safeMaxEntries =
      typeof this.maxEntriesOverride === 'number' && Number.isFinite(this.maxEntriesOverride)
        ? this.maxEntriesOverride
        : tier.maxEntries;
    const safeMaxBytes =
      typeof this.maxCacheBytesOverride === 'number' && Number.isFinite(this.maxCacheBytesOverride)
        ? this.maxCacheBytesOverride
        : tier.maxCacheBytes;
    const maxEntries = Math.max(1, Math.round(safeMaxEntries));
    const maxBytes = Math.max(1, Math.round(safeMaxBytes));

    while (
      this.textureCache.size > 1 &&
      (this.textureCache.size > maxEntries || this.estimatedBytes > maxBytes)
    ) {
      let evictKey: string | undefined;
      for (const candidateKey of this.textureCache.keys()) {
        if (!protectedKeys?.has(candidateKey)) {
          evictKey = candidateKey;
          break;
        }
      }
      if (evictKey === undefined) {
        break;
      }

      const evicted = this.textureCache.get(evictKey);
      this.textureCache.delete(evictKey);
      if (!evicted) continue;

      this.detachEvictedTextureFromMaterials(evictKey);
      disposeTextureSet(evicted.set);
      this.estimatedBytes = Math.max(0, this.estimatedBytes - evicted.set.estimatedBytes);
      this.liveTexturesCount = Math.max(0, this.liveTexturesCount - evicted.set.textureCount);
      this.evictions += 1;
    }
  }

  private detachEvictedTextureFromMaterials(evictedTexKey: string): void {
    for (const entry of this.materialCache.values()) {
      if (entry.texCacheKey === evictedTexKey) {
        clearMaterialMaps(entry.material);
        this.syncClonesFromBase(entry.material);
        entry.texCacheKey = null;
        entry.needsTextureBind = entry.spec.pbr !== null;
      }
    }
  }

  private disposeTextureCache(): void {
    for (const entry of this.textureCache.values()) {
      disposeTextureSet(entry.set);
    }
    this.textureCache.clear();
    this.liveTexturesCount = 0;
    this.estimatedBytes = 0;
  }

  private disposeCachedResources(): void {
    this.disposeTextureCache();
    for (const clone of this.cloneToBase.keys()) {
      clearMaterialMaps(clone);
    }
    this.materialClones.clear();
    this.cloneToBase.clear();
    for (const entry of this.materialCache.values()) {
      entry.material.dispose();
    }
    this.materialCache.clear();
  }
}
