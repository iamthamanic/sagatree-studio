/**
 * atlas-three-world-terrain — Shared Chunked World Terrain Renderer (Phase 1.3).
 * Location: src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts
 *
 * Renders the ONE shared world heightfield as incrementally mounted, frustum-scoped
 * quadtree chunks with Visumaxx-ready `AtlasTerrainChunkDescriptor` metadata:
 *  - ZERO per-continent / per-country / per-place landmass island meshes.
 *  - Keep-coarse: level-0 base chunk always stays mounted beneath finer LOD chunks.
 *  - Downward border skirts eliminate T-junction cracks between adjacent LOD levels.
 *  - Multi-layer PBR splatting, triplanar rock, cobblestone hubs & Fresnel rim in
 *    `atlas-three-terrain-shader.ts`.
 */
import * as THREE from 'three';
import {
  ATLAS_TERRAIN_CHUNK_MAX_LOD,
  resolveAtlasMaterialQualityTier,
  sampleCatalogWorldHeight,
  sampleWorldHeight,
  type AtlasGraphicsPresetId,
  type AtlasStreamingPresetBudget,
  type AtlasTerrainChunkDescriptor,
  type AtlasTerrainRegionCatalog,
  type AtlasWorldHeightfieldSource,
  type AtlasWorldTerrainBounds,
  type AtlasWorldTerrainChunkPlan,
} from '../../../domains/world/atlas';
import {
  buildTerraConaPoliticalMapBuffer,
  type TerraConaMapStyle,
} from '../../../domains/world/terra-cona';
import { type AtlasThreeMaterialCloneRegistry } from './atlas-three-material-kit';
import { AtlasThreePbrMapCache } from './atlas-three-pbr-maps';
import { enhanceWorldTerrainMaterial } from './atlas-three-terrain-shader';
import { applyUrbanCoreTerracing } from './atlas-three-city-ground-palettes';
import { AtlasThreeTerrainTileCache } from './atlas-three-tile-cache';
import {
  TERRAIN_LOD_LIFT_STEP,
  createPlaceholder1x1Texture,
  type AtlasThreeWorldTerrainStats,
  type TerraConaTerrainUniforms,
  type TerrainChunkNode,
} from './atlas-three-world-terrain-geometry';
import {
  buildTerrainStats,
  checkTerrainHitVisible,
  disposeTerrain,
  readTerrainHeightFieldTexture,
  releaseTerrainSceneResources,
  setTerrainCatalog,
  setTerrainSource,
  type WorldTerrainLifecycleContext,
} from './atlas-three-world-terrain-lifecycle';
import {
  rebuildWorldTerrainHeightTexture,
  syncWorldTerrainChunks,
  syncWorldTerrainFallbackMasks,
  type WorldTerrainSyncContext,
  type WorldTerrainSyncInput,
} from './atlas-three-world-terrain-sync';
import {
  patchHeightTexRChannelInPlace,
  updateWorldTerrainChunksInPlace,
} from './atlas-three-world-terrain-live-sculpt';

export {
  buildTerrainChunkGeometry,
  type AtlasThreeWorldTerrainStats,
  type TerraConaTerrainUniforms,
} from './atlas-three-world-terrain-geometry';
export { enhanceWorldTerrainMaterial } from './atlas-three-terrain-shader';

const HEIGHT_TEX_RES = 512;
export const TERRAIN_HEIGHT_TEX_RES = HEIGHT_TEX_RES;

export class AtlasThreeWorldTerrain {
  readonly rootGroup = new THREE.Group();
  private readonly chunks = new Map<string, TerrainChunkNode>();
  private source: AtlasWorldHeightfieldSource | null = null;
  private catalog: AtlasTerrainRegionCatalog | null = null;
  private regionSources = new Map<string, AtlasWorldHeightfieldSource>();
  private lastPlan: AtlasWorldTerrainChunkPlan | null = null;
  private lastActiveRegionIds: readonly string[] = [];
  private incrementalSyncCount = 0;
  private dirtyRemeshCount = 0;
  private chunkDisposeCount = 0;
  private liveInPlaceUpdateCount = 0;
  private readonly contourLinesUniform = { value: 0 };
  private readonly stitchSignatures = new Map<string, string>();
  private readonly dirtyChunkInvalidations = new Set<string>();
  private lastDirtyBounds: {
    readonly prevRevisionKey: string;
    readonly revisionKey: string;
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
  } | null = null;
  private preserveNonDirtyOnRevisionChange = false;
  private preserveCacheOnNextSync = false;
  private forceFullRemesh = false;
  private enhancedMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly fallbackHeightTexture = { value: null as THREE.DataTexture | null };
  private readonly fallbackHeightBounds = { value: new THREE.Vector4() };
  private readonly placeholderWhiteTex = createPlaceholder1x1Texture(255, 255, 255, true);
  private readonly placeholderNormalTex = createPlaceholder1x1Texture(128, 128, 255, false);
  private readonly pbrMapCache = new AtlasThreePbrMapCache(4);
  private pbrMapsRequested = false;
  private disposed = false;
  private readonly terraConaUniforms: TerraConaTerrainUniforms = {
    active: { value: 0 },
    map: { value: null },
    mapReady: { value: 0 },
    span: { value: 1200 },
    cityHub: { value: new THREE.Vector4(0, 0, 0, 0) },
    cityGroundTint: { value: new THREE.Color(0x9c9484) },
    political: { value: 0 },
    politicalMap: { value: null },
    politicalReady: { value: 0 },
    pbrGrass: { value: this.placeholderWhiteTex },
    pbrForest: { value: this.placeholderWhiteTex },
    pbrSand: { value: this.placeholderWhiteTex },
    pbrRock: { value: this.placeholderWhiteTex },
    pbrCobble: { value: this.placeholderWhiteTex },
    pbrGroundNor: { value: this.placeholderNormalTex },
    pbrRockNor: { value: this.placeholderNormalTex },
    pbrGroundRough: { value: this.placeholderWhiteTex },
    sunDir: { value: new THREE.Vector3(-12, 16, 10).normalize() },
    rimColor: { value: new THREE.Color('#dbe8f2') },
    pbrReady: { value: 0 },
  };
  private terraConaTexture: THREE.Texture | null = null;
  private terraConaPoliticalTex: THREE.DataTexture | null = null;
  private terraConaLoading = false;
  private terraConaLoadToken = 0;
  private heightTex: THREE.DataTexture | null = null;
  private heightTexRevision = '';
  private heightTexBounds: AtlasWorldTerrainBounds | null = null;
  private readonly tileCache = new AtlasThreeTerrainTileCache();
  private streamingBudget: AtlasStreamingPresetBudget | null = null;
  private presetId: AtlasGraphicsPresetId = 'balanced';

  constructor(
    private readonly getTerrainMaterial: () => THREE.Material,
    private readonly cloneRegistry?: AtlasThreeMaterialCloneRegistry,
  ) {
    this.rootGroup.name = 'atlas3:shared-world-terrain';
  }

  private disposeEnhancedMaterial(): void {
    if (!this.enhancedMaterial) return;
    this.cloneRegistry?.unregister(this.enhancedMaterial);
    this.enhancedMaterial.dispose();
    this.enhancedMaterial = null;
  }

  /** Clears cached terrain material and mounted chunk meshes so the next sync rebuilds cleanly. */
  invalidateMaterial(): void {
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.forceFullRemesh = true;
  }

  setPresetId(nextPresetId: AtlasGraphicsPresetId): void {
    if (nextPresetId === this.presetId) return;
    this.presetId = nextPresetId;
    this.disposeEnhancedMaterial();
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.forceFullRemesh = true;
  }

  setAuthScope(authScopeKey: string, force = false, clearSources = false): number {
    const prevScope = this.tileCache.getStats().authScopeKey;
    if (!force && prevScope === authScopeKey) return 0;
    const purged = this.tileCache.setAuthScope(authScopeKey, force);
    for (const node of this.chunks.values()) {
      this.disposeChunkNode(node);
    }
    this.chunks.clear();
    this.stitchSignatures.clear();
    this.dirtyChunkInvalidations.clear();
    this.disposeEnhancedMaterial();
    if (this.heightTex) {
      this.heightTex.dispose();
      this.heightTex = null;
    }
    this.fallbackHeightTexture.value = null;
    this.fallbackHeightBounds.value.set(0, 0, 0, 0);
    if (clearSources) {
      this.source = null;
      this.catalog = null;
      this.regionSources.clear();
      this.lastActiveRegionIds = [];
    }
    this.lastPlan = null;
    this.lastDirtyBounds = null;
    this.heightTexRevision = '';
    this.heightTexBounds = null;
    this.preserveNonDirtyOnRevisionChange = false;
    this.preserveCacheOnNextSync = false;
    this.forceFullRemesh = true;
    return purged;
  }

  handleContextRestored(): void {
    if (this.heightTex) this.heightTex.needsUpdate = true;
    if (this.terraConaTexture) this.terraConaTexture.needsUpdate = true;
    if (this.terraConaPoliticalTex) this.terraConaPoliticalTex.needsUpdate = true;
    this.placeholderWhiteTex.needsUpdate = true;
    this.placeholderNormalTex.needsUpdate = true;
    this.pbrMapCache.handleContextRestored();
  }

  hasTerraConaTexture(): boolean {
    return this.terraConaPoliticalTex !== null || this.terraConaUniforms.mapReady.value > 0.5;
  }

  private ensureTerraConaPoliticalTexture(): void {
    if (this.terraConaPoliticalTex) return;
    const buf = buildTerraConaPoliticalMapBuffer();
    const copy = new Uint8Array(buf.data);
    const tex = new THREE.DataTexture(copy, buf.width, buf.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    this.terraConaPoliticalTex = tex;
    this.terraConaUniforms.politicalMap.value = tex;
    this.terraConaUniforms.politicalReady.value = 1;
  }

  setTerraConaMapStyle(style: TerraConaMapStyle): void {
    const isPolitical = style === 'political';
    if (isPolitical) this.ensureTerraConaPoliticalTexture();
    this.terraConaUniforms.political.value = isPolitical ? 1 : 0;
  }

  setTerraConaLighting(sunDir: THREE.Vector3, rimHex: string | number): void {
    this.terraConaUniforms.sunDir.value.copy(sunDir).normalize();
    this.terraConaUniforms.rimColor.value.set(rimHex);
  }

  setContourLinesEnabled(enabled: boolean): void {
    this.contourLinesUniform.value = enabled ? 1 : 0;
  }

  applyLiveSculptInPlace(
    source: AtlasWorldHeightfieldSource,
    dirtyWorldBounds: AtlasWorldTerrainBounds,
  ): number {
    if (this.disposed || this.chunks.size === 0 || this.catalog) return 0;
    const prevRevKey = this.source?.revisionKey ?? source.revisionKey;
    const liveSource: AtlasWorldHeightfieldSource =
      prevRevKey === source.revisionKey ? source : { ...source, revisionKey: prevRevKey };
    this.source = liveSource;
    if (liveSource.regionId) this.regionSources.set(liveSource.regionId, liveSource);
    const updated = updateWorldTerrainChunksInPlace({
      chunks: this.chunks,
      resolveSourceForChunk: (node) => this.resolveSourceForChunk(node.descriptor),
      dirtyWorldBounds,
    });
    if (updated > 0) {
      this.tileCache.invalidateByWorldBounds(dirtyWorldBounds, 0);
      this.liveInPlaceUpdateCount += updated;
      patchHeightTexRChannelInPlace({
        heightTex: this.heightTex,
        heightTexBounds: this.heightTexBounds,
        dirtyWorldBounds,
        sample: (wx, wz) => applyUrbanCoreTerracing(liveSource, wx, wz, sampleWorldHeight(liveSource, wx, wz)),
      });
    }
    return updated;
  }

  private ensureTerraConaPbrMaps(onReady?: () => void): void {
    if (this.disposed || this.pbrMapsRequested) return;
    if (!resolveAtlasMaterialQualityTier(this.presetId).enableTerrainDetailShader) return;
    this.pbrMapsRequested = true;
    const kinds = ['grass', 'forest', 'sand', 'rock', 'cobble'] as const;
    let remaining = kinds.length;
    let allAssigned = false;
    let readyFired = false;
    const token = this.terraConaLoadToken;
    const maybeComplete = (): void => {
      if (this.disposed || token !== this.terraConaLoadToken || readyFired) return;
      if (remaining <= 0 && allAssigned) {
        readyFired = true;
        this.terraConaUniforms.pbrReady.value = 1;
        onReady?.();
      }
    };
    const markReady = (): void => {
      if (this.disposed || token !== this.terraConaLoadToken) return;
      remaining -= 1;
      maybeComplete();
    };
    const grass = this.pbrMapCache.loadSet('grass', markReady);
    const forest = this.pbrMapCache.loadSet('forest', markReady);
    const sand = this.pbrMapCache.loadSet('sand', markReady);
    const rock = this.pbrMapCache.loadSet('rock', markReady);
    const cobble = this.pbrMapCache.loadSet('cobble', markReady);
    if (!grass || !forest || !sand || !rock || !cobble) return;
    this.terraConaUniforms.pbrGrass.value = grass.diff;
    this.terraConaUniforms.pbrForest.value = forest.diff;
    this.terraConaUniforms.pbrSand.value = sand.diff;
    this.terraConaUniforms.pbrRock.value = rock.diff;
    this.terraConaUniforms.pbrCobble.value = cobble.diff;
    this.terraConaUniforms.pbrGroundNor.value = grass.nor;
    this.terraConaUniforms.pbrRockNor.value = rock.nor;
    this.terraConaUniforms.pbrGroundRough.value = grass.rough;
    allAssigned = true;
    maybeComplete();
  }

  setTerraConaEnabled(enabled: boolean, onTextureReady?: () => void): void {
    const prevActive = this.terraConaUniforms.active.value > 0.5;
    this.terraConaUniforms.active.value = enabled ? 1 : 0;
    if (prevActive !== enabled) this.invalidateMaterial();
    if (!enabled) {
      this.terraConaUniforms.cityHub.value.set(0, 0, 0, 0);
      this.terraConaUniforms.political.value = 0;
      return;
    }
    this.ensureTerraConaPoliticalTexture();
    this.ensureTerraConaPbrMaps(onTextureReady);
    this.terraConaUniforms.mapReady.value = 1;
    onTextureReady?.();
  }

  updateTerraConaFrame(
    span: number,
    cityHubX = 0,
    cityHubZ = 0,
    cityHubRadius = 0,
    cityHubActive = false,
    cityGroundTintHex?: number,
  ): void {
    this.terraConaUniforms.span.value = Number.isFinite(span) ? span : 1200;
    this.terraConaUniforms.cityHub.value.set(
      cityHubX,
      cityHubZ,
      cityHubRadius,
      cityHubActive ? 1 : 0,
    );
    if (cityGroundTintHex !== undefined && Number.isFinite(cityGroundTintHex)) {
      this.terraConaUniforms.cityGroundTint.value.setHex(cityGroundTintHex);
    }
  }

  applyStreamingBudget(budget: AtlasStreamingPresetBudget): void {
    const prev = this.streamingBudget;
    if (
      prev &&
      prev.presetId === budget.presetId &&
      prev.maxCachedTerrainTiles === budget.maxCachedTerrainTiles &&
      prev.maxCacheBytes === budget.maxCacheBytes &&
      prev.maxTerrainChunks === budget.maxTerrainChunks &&
      prev.maxTerrainLod === budget.maxTerrainLod &&
      prev.terrainChunkResolution === budget.terrainChunkResolution &&
      prev.terrainSplitScreenPx === budget.terrainSplitScreenPx
    ) {
      return;
    }
    this.streamingBudget = budget;
    this.setPresetId(budget.presetId);
    this.tileCache.applyLimits(budget.maxCachedTerrainTiles, budget.maxCacheBytes);
  }

  private createLifecycleContext(): WorldTerrainLifecycleContext {
    const s = this;
    return {
      rootGroup: s.rootGroup, chunks: s.chunks, stitchSignatures: s.stitchSignatures,
      tileCache: s.tileCache, pbrMapCache: s.pbrMapCache,
      placeholderWhiteTex: s.placeholderWhiteTex, placeholderNormalTex: s.placeholderNormalTex,
      terraConaUniforms: s.terraConaUniforms, fallbackHeightTexture: s.fallbackHeightTexture, fallbackHeightBounds: s.fallbackHeightBounds,
      dirtyChunkInvalidations: s.dirtyChunkInvalidations, regionSources: s.regionSources,
      disposeEnhancedMaterial: () => s.disposeEnhancedMaterial(),
      disposeChunkNode: (n) => s.disposeChunkNode(n),
      dispose: () => s.dispose(),
      rebuildHeightTextureFromBounds: (b, r, fn, opts) => s.rebuildHeightTextureFromBounds(b, r, fn, opts),
      get source() { return s.source; }, set source(v) { s.source = v; },
      get catalog() { return s.catalog; }, set catalog(v) { s.catalog = v; },
      get lastPlan() { return s.lastPlan; }, set lastPlan(v) { s.lastPlan = v; },
      get lastActiveRegionIds() { return s.lastActiveRegionIds; }, set lastActiveRegionIds(v) { s.lastActiveRegionIds = v; },
      get lastDirtyBounds() { return s.lastDirtyBounds; }, set lastDirtyBounds(v) { s.lastDirtyBounds = v; },
      get heightTex() { return s.heightTex; }, set heightTex(v) { s.heightTex = v; },
      get heightTexBounds() { return s.heightTexBounds; }, set heightTexBounds(v) { s.heightTexBounds = v; },
      get heightTexRevision() { return s.heightTexRevision; }, set heightTexRevision(v) { s.heightTexRevision = v; },
      get terraConaPoliticalTex() { return s.terraConaPoliticalTex; }, set terraConaPoliticalTex(v) { s.terraConaPoliticalTex = v; },
      get pbrMapsRequested() { return s.pbrMapsRequested; }, set pbrMapsRequested(v) { s.pbrMapsRequested = v; },
      get terraConaTexture() { return s.terraConaTexture; }, set terraConaTexture(v) { s.terraConaTexture = v; },
      get terraConaLoading() { return s.terraConaLoading; }, set terraConaLoading(v) { s.terraConaLoading = v; },
      get terraConaLoadToken() { return s.terraConaLoadToken; }, set terraConaLoadToken(v) { s.terraConaLoadToken = v; },
      get forceFullRemesh() { return s.forceFullRemesh; }, set forceFullRemesh(v) { s.forceFullRemesh = v; },
      get preserveCacheOnNextSync() { return s.preserveCacheOnNextSync; }, set preserveCacheOnNextSync(v) { s.preserveCacheOnNextSync = v; },
      get preserveNonDirtyOnRevisionChange() { return s.preserveNonDirtyOnRevisionChange; }, set preserveNonDirtyOnRevisionChange(v) { s.preserveNonDirtyOnRevisionChange = v; },
      get disposed() { return s.disposed; }, set disposed(v) { s.disposed = v; },
    };
  }

  setSource(
    source: AtlasWorldHeightfieldSource | null,
    dirtyBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } | null,
    options?: { readonly preserveCache?: boolean },
  ): void {
    setTerrainSource(this.createLifecycleContext(), source, dirtyBounds, options);
  }

  setCatalog(
    catalog: AtlasTerrainRegionCatalog | null,
    dirtyBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } | null,
    options?: { readonly preserveCache?: boolean },
  ): void {
    setTerrainCatalog(this.createLifecycleContext(), catalog, dirtyBounds, options);
  }

  getSource(): AtlasWorldHeightfieldSource | null { return this.source; }
  getRevisionKey(): string | null { return this.catalog?.revisionKey ?? this.source?.revisionKey ?? null; }
  getLastDirtyBounds() { return this.lastDirtyBounds ? { ...this.lastDirtyBounds } : null; }
  getCatalog(): AtlasTerrainRegionCatalog | null { return this.catalog; }
  getHeightFieldTexture() {
    return readTerrainHeightFieldTexture(this.heightTex, this.heightTexBounds, this.source, this.catalog);
  }

  private heightTexWaterLevel: number | null = null;
  private rebuildHeightTextureFromBounds(
    bounds: AtlasWorldTerrainBounds,
    revisionKey: string,
    sampleFn: (wx: number, wz: number) => number,
    options?: {
      readonly waterLevel?: number;
      readonly dirtyWorldBounds?: AtlasWorldTerrainBounds | null;
    },
  ): void {
    const state = {
      heightTex: this.heightTex,
      heightTexBounds: this.heightTexBounds,
      heightTexRevision: this.heightTexRevision,
      heightTexWaterLevel: this.heightTexWaterLevel,
      fallbackHeightTexture: this.fallbackHeightTexture,
      fallbackHeightBounds: this.fallbackHeightBounds,
    };
    rebuildWorldTerrainHeightTexture(state, bounds, revisionKey, sampleFn, options);
    this.heightTex = state.heightTex;
    this.heightTexBounds = state.heightTexBounds;
    this.heightTexRevision = state.heightTexRevision;
    this.heightTexWaterLevel = state.heightTexWaterLevel;
  }

  private ensureHeightTexture(): void {
    if (this.heightTex) return;
    if (this.catalog && this.source) {
      const catalog = this.catalog;
      const primarySource = this.source;
      let minX = primarySource.worldBounds.minX;
      let minZ = primarySource.worldBounds.minZ;
      let maxX = primarySource.worldBounds.maxX;
      let maxZ = primarySource.worldBounds.maxZ;
      for (const src of this.regionSources.values()) {
        if (src.worldBounds.minX < minX) minX = src.worldBounds.minX;
        if (src.worldBounds.minZ < minZ) minZ = src.worldBounds.minZ;
        if (src.worldBounds.maxX > maxX) maxX = src.worldBounds.maxX;
        if (src.worldBounds.maxZ > maxZ) maxZ = src.worldBounds.maxZ;
      }
      this.rebuildHeightTextureFromBounds(
        { minX, minZ, maxX, maxZ },
        catalog.revisionKey,
        (wx, wz) => {
          let src = primarySource;
          for (const candidate of this.regionSources.values()) {
            const b = candidate.worldBounds;
            if (wx >= b.minX && wx <= b.maxX && wz >= b.minZ && wz <= b.maxZ) {
              src = candidate;
              break;
            }
          }
          return applyUrbanCoreTerracing(src, wx, wz, sampleCatalogWorldHeight(catalog, wx, wz));
        },
        { waterLevel: catalog.waterLevel ?? primarySource.waterLevel },
      );
    } else if (this.source) {
      const source = this.source;
      this.rebuildHeightTextureFromBounds(
        source.worldBounds,
        source.revisionKey,
        (wx, wz) => applyUrbanCoreTerracing(source, wx, wz, sampleWorldHeight(source, wx, wz)),
        { waterLevel: source.waterLevel },
      );
    }
  }

  private resolveSourceForChunk(desc: AtlasTerrainChunkDescriptor): AtlasWorldHeightfieldSource | null {
    return desc.regionId ? (this.regionSources.get(desc.regionId) ?? this.source) : this.source;
  }

  private resolveChunkMaterial(): THREE.Material {
    if (this.enhancedMaterial) return this.enhancedMaterial;
    const base = this.getTerrainMaterial();
    if (base instanceof THREE.MeshStandardMaterial) {
      this.enhancedMaterial = enhanceWorldTerrainMaterial(
        base,
        undefined,
        this.presetId,
        this.terraConaUniforms.active.value > 0.5 ? this.terraConaUniforms : undefined,
        this.contourLinesUniform,
      );
      if (this.enhancedMaterial !== base) {
        this.cloneRegistry?.register(base, this.enhancedMaterial);
      }
      return this.enhancedMaterial;
    }
    return base;
  }

  getChunkMeshes(): readonly THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const node of this.chunks.values()) out.push(node.mesh);
    return out;
  }

  isTerrainHitVisible(object: THREE.Object3D, point: { readonly x: number; readonly y: number; readonly z: number }): boolean {
    return checkTerrainHitVisible(this.chunks, this.rootGroup.visible, this.fallbackHeightTexture, this.fallbackHeightBounds, object, point);
  }

  sampleElevation(worldX: number, worldZ: number): number {
    if (this.catalog) {
      const raw = sampleCatalogWorldHeight(this.catalog, worldX, worldZ);
      let src = this.source;
      for (const candidate of this.regionSources.values()) {
        const b = candidate.worldBounds;
        if (worldX >= b.minX && worldX <= b.maxX && worldZ >= b.minZ && worldZ <= b.maxZ) {
          src = candidate;
          break;
        }
      }
      const terraced = src ? applyUrbanCoreTerracing(src, worldX, worldZ, raw) : raw;
      return terraced + ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP;
    }
    if (!this.source) return 0;
    return applyUrbanCoreTerracing(this.source, worldX, worldZ, sampleWorldHeight(this.source, worldX, worldZ))
      + ATLAS_TERRAIN_CHUNK_MAX_LOD * TERRAIN_LOD_LIFT_STEP;
  }

  sync(input: WorldTerrainSyncInput): AtlasWorldTerrainChunkPlan | null {
    const s = this;
    const ctx: WorldTerrainSyncContext = {
      rootGroup: s.rootGroup, chunks: s.chunks, stitchSignatures: s.stitchSignatures,
      tileCache: s.tileCache, cloneRegistry: s.cloneRegistry,
      getTerrainMaterial: s.getTerrainMaterial,
      get source() { return s.source; },
      get catalog() { return s.catalog; },
      get presetId() { return s.presetId; },
      get streamingBudget() { return s.streamingBudget; },
      get terraConaUniforms() { return s.terraConaUniforms; },
      fallbackHeightTexture: s.fallbackHeightTexture, fallbackHeightBounds: s.fallbackHeightBounds,
      applyStreamingBudget: (b) => s.applyStreamingBudget(b),
      setAuthScope: (k, f) => s.setAuthScope(k, f),
      ensureHeightTexture: () => s.ensureHeightTexture(),
      resolveSourceForChunk: (d) => s.resolveSourceForChunk(d),
      resolveChunkMaterial: () => s.resolveChunkMaterial(),
      disposeChunkNode: (n) => s.disposeChunkNode(n),
      disposeChunkMaterial: (n) => s.disposeChunkMaterial(n),
      enhanceMaterial: enhanceWorldTerrainMaterial,
      contourLinesUniform: s.contourLinesUniform,
      syncFallbackMasks: () => s.syncFallbackMasks(),
      dirtyChunkInvalidations: s.dirtyChunkInvalidations,
      get dirtyRemeshCount() { return s.dirtyRemeshCount; }, set dirtyRemeshCount(v) { s.dirtyRemeshCount = v; },
      get incrementalSyncCount() { return s.incrementalSyncCount; }, set incrementalSyncCount(v) { s.incrementalSyncCount = v; },
      get lastActiveRegionIds() { return s.lastActiveRegionIds; }, set lastActiveRegionIds(v) { s.lastActiveRegionIds = v; },
      get lastPlan() { return s.lastPlan; }, set lastPlan(v) { s.lastPlan = v; },
      get forceFullRemesh() { return s.forceFullRemesh; }, set forceFullRemesh(v) { s.forceFullRemesh = v; },
      get preserveCacheOnNextSync() { return s.preserveCacheOnNextSync; }, set preserveCacheOnNextSync(v) { s.preserveCacheOnNextSync = v; },
      get preserveNonDirtyOnRevisionChange() { return s.preserveNonDirtyOnRevisionChange; }, set preserveNonDirtyOnRevisionChange(v) { s.preserveNonDirtyOnRevisionChange = v; },
    };
    return syncWorldTerrainChunks(ctx, input);
  }

  getStats(): AtlasThreeWorldTerrainStats {
    return buildTerrainStats(
      this.chunks, this.lastPlan, this.lastActiveRegionIds, this.catalog, this.source,
      this.incrementalSyncCount, this.dirtyRemeshCount,
      this.chunkDisposeCount, this.liveInPlaceUpdateCount, this.tileCache,
    );
  }

  releaseSceneResources(): void { releaseTerrainSceneResources(this.createLifecycleContext()); }
  dispose(): void { disposeTerrain(this.createLifecycleContext()); }

  private disposeChunkNode(node: TerrainChunkNode): void {
    this.chunkDisposeCount += 1;
    this.rootGroup.remove(node.mesh);
    node.geometry.dispose();
    this.disposeChunkMaterial(node);
  }

  private disposeChunkMaterial(node: TerrainChunkNode): void {
    if (node.fallbackMask) {
      if (node.mesh.material instanceof THREE.MeshStandardMaterial) {
        this.cloneRegistry?.unregister(node.mesh.material);
      }
      node.mesh.material.dispose();
    }
  }

  private syncFallbackMasks(): void {
    syncWorldTerrainFallbackMasks({ chunks: this.chunks });
  }
}
