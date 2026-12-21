/**
 * atlas-three-tile-cache — AuthZ-Scoped LRU GPU Tile Cache for Chunked World Terrain (#1301 / #1319).
 * Location: src/infrastructure/world/atlas-three/atlas-three-tile-cache.ts
 *
 * Infrastructure only — NO React, NO DOM, NO Host SDKs.
 * Disposes evicted, invalidated, superseded, and auth-scope-purged THREE.BufferGeometry instances.
 */
import * as THREE from 'three';
import {
  buildAtlasTerrainTileCacheKey,
  estimateTerrainChunkGpuBytes,
} from '../../../domains/world/atlas';

export { buildAtlasTerrainTileCacheKey };

const DEFAULT_AUTH_SCOPE_KEY = 'w=default|r=gm|s=none';
const DEFAULT_MAX_ENTRIES = 40;
const DEFAULT_MAX_BYTES = 48 * 1024 * 1024;
const MIN_MAX_ENTRIES = 1;
const MIN_MAX_BYTES = 64_000;

export interface AtlasThreeTileWorldBounds {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
}

export interface AtlasThreeTileCacheEntryInput {
  readonly key: string;
  readonly authScopeKey: string;
  readonly terrainSourceKey: string;
  readonly chunkId: string;
  readonly chunkResolution: number;
  readonly geometry: THREE.BufferGeometry;
  readonly worldBounds?: AtlasThreeTileWorldBounds;
}

export interface AtlasThreeTileCacheStats {
  readonly authScopeKey: string;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly scopePurges: number;
  readonly invalidations: number;
  readonly cachedCount: number;
  readonly estimatedBytes: number;
  readonly maxEntries: number;
  readonly maxBytes: number;
}

interface InternalCacheEntry {
  readonly key: string;
  readonly authScopeKey: string;
  readonly terrainSourceKey: string;
  readonly chunkId: string;
  readonly chunkResolution: number;
  readonly byteSize: number;
  readonly geometry: THREE.BufferGeometry;
  readonly worldBounds?: AtlasThreeTileWorldBounds;
}

function clampMaxEntries(value: number): number {
  const finite = Number.isFinite(value) ? value : DEFAULT_MAX_ENTRIES;
  return Math.max(MIN_MAX_ENTRIES, Math.round(finite));
}

function clampMaxBytes(value: number): number {
  const finite = Number.isFinite(value) ? value : DEFAULT_MAX_BYTES;
  return Math.max(MIN_MAX_BYTES, Math.round(finite));
}

function estimateGeometryBytes(
  geometry: THREE.BufferGeometry,
  chunkResolution: number,
): number {
  let total = 0;
  const attrNames = ['position', 'normal', 'color', 'uv'] as const;
  for (const name of attrNames) {
    const attr = geometry.getAttribute(name);
    if (attr && 'array' in attr && attr.array) {
      total += attr.array.byteLength;
    }
  }
  const indexAttr = geometry.getIndex();
  if (indexAttr?.array) {
    total += indexAttr.array.byteLength;
  }
  return total > 0 ? total : estimateTerrainChunkGpuBytes(chunkResolution);
}

/**
 * AuthZ-scoped LRU cache for detached terrain chunk `THREE.BufferGeometry` instances.
 * Ownership of `geometry` transfers into the cache on `put()` and back to the caller on `take()`.
 */
export class AtlasThreeTerrainTileCache {
  private authScopeKey: string;
  private maxEntries: number;
  private maxBytes: number;
  private readonly entries = new Map<string, InternalCacheEntry>();
  private estimatedBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private scopePurges = 0;
  private invalidations = 0;

  constructor(opts?: {
    readonly authScopeKey?: string;
    readonly maxEntries?: number;
    readonly maxBytes?: number;
  }) {
    this.authScopeKey = opts?.authScopeKey ?? DEFAULT_AUTH_SCOPE_KEY;
    this.maxEntries = clampMaxEntries(opts?.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.maxBytes = clampMaxBytes(opts?.maxBytes ?? DEFAULT_MAX_BYTES);
  }

  /**
   * Switches the active AuthZ cache scope. When the scope changes or `force` is true
   * (e.g. owner-only isolation purge), all cached geometries are immediately disposed.
   */
  setAuthScope(nextAuthScopeKey: string, force = false): number {
    if (!force && nextAuthScopeKey === this.authScopeKey) {
      return 0;
    }
    const purged = this.disposeAllEntries();
    this.scopePurges += purged;
    this.authScopeKey = nextAuthScopeKey;
    return purged;
  }

  /**
   * Updates cache capacity limits (clamped to safe minimums) and evicts LRU entries to fit.
   */
  applyLimits(maxEntries: number, maxBytes: number): number {
    this.maxEntries = clampMaxEntries(maxEntries);
    this.maxBytes = clampMaxBytes(maxBytes);
    return this.evictToFit();
  }

  /**
   * Takes ownership of a cached geometry if present and matching the active AuthZ scope.
   * Returns `null` on miss or scope mismatch; callers own disposal of returned geometries.
   */
  take(key: string, expectedAuthScopeKey?: string): THREE.BufferGeometry | null {
    if (expectedAuthScopeKey !== undefined && expectedAuthScopeKey !== this.authScopeKey) {
      this.misses += 1;
      return null;
    }
    const entry = this.entries.get(key);
    if (!entry || entry.authScopeKey !== this.authScopeKey) {
      this.misses += 1;
      return null;
    }
    this.entries.delete(key);
    this.estimatedBytes = Math.max(0, this.estimatedBytes - entry.byteSize);
    this.hits += 1;
    return entry.geometry;
  }

  /**
   * Stores a terrain tile geometry under LRU eviction limits.
   * Fails closed (disposes geometry and returns `false`) on AuthZ scope mismatch or oversize entry.
   */
  put(input: AtlasThreeTileCacheEntryInput): boolean {
    if (input.authScopeKey !== this.authScopeKey) {
      input.geometry.dispose();
      return false;
    }
    const existing = this.entries.get(input.key);
    if (existing) {
      this.entries.delete(input.key);
      if (existing.geometry !== input.geometry) {
        existing.geometry.dispose();
      }
      this.estimatedBytes = Math.max(0, this.estimatedBytes - existing.byteSize);
    }

    const byteSize = estimateGeometryBytes(input.geometry, input.chunkResolution);
    if (byteSize > this.maxBytes) {
      input.geometry.dispose();
      return false;
    }

    this.entries.set(input.key, {
      key: input.key,
      authScopeKey: input.authScopeKey,
      terrainSourceKey: input.terrainSourceKey,
      chunkId: input.chunkId,
      chunkResolution: input.chunkResolution,
      byteSize,
      geometry: input.geometry,
      ...(input.worldBounds ? { worldBounds: input.worldBounds } : {}),
    });
    this.estimatedBytes += byteSize;
    this.evictToFit();
    return true;
  }

  /**
   * Disposes and removes cached tiles matching any of the given chunk IDs.
   */
  invalidateByChunkIds(chunkIds: Iterable<string>): number {
    const targetIds = new Set(chunkIds);
    if (targetIds.size === 0) {
      return 0;
    }
    return this.invalidateWhere((entry) => targetIds.has(entry.chunkId));
  }

  /**
   * Disposes and removes cached tiles whose world AABB intersects `bounds` (#1311 parked tiles).
   */
  invalidateByWorldBounds(bounds: AtlasThreeTileWorldBounds, pad = 0.5): number {
    const minX = bounds.minX - pad;
    const minZ = bounds.minZ - pad;
    const maxX = bounds.maxX + pad;
    const maxZ = bounds.maxZ + pad;
    return this.invalidateWhere((entry) => {
      const b = entry.worldBounds;
      if (!b) return false;
      return b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ;
    });
  }

  /**
   * Disposes and removes cached tiles whose terrainSourceKey differs from `activeTerrainSourceKey`.
   */
  invalidateByTerrainSourceKeyNot(activeTerrainSourceKey: string): number {
    return this.invalidateWhere((entry) => entry.terrainSourceKey !== activeTerrainSourceKey);
  }

  /**
   * Disposes all cached geometries and empties the cache.
   */
  dispose(): void {
    this.disposeAllEntries();
  }

  /**
   * Returns a point-in-time snapshot of cache counters and memory estimates.
   */
  getStats(): AtlasThreeTileCacheStats {
    return {
      authScopeKey: this.authScopeKey,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      scopePurges: this.scopePurges,
      invalidations: this.invalidations,
      cachedCount: this.entries.size,
      estimatedBytes: this.estimatedBytes,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
    };
  }

  private invalidateWhere(predicate: (entry: InternalCacheEntry) => boolean): number {
    let count = 0;
    for (const [key, entry] of this.entries) {
      if (!predicate(entry)) {
        continue;
      }
      this.entries.delete(key);
      entry.geometry.dispose();
      this.estimatedBytes = Math.max(0, this.estimatedBytes - entry.byteSize);
      count += 1;
    }
    this.invalidations += count;
    return count;
  }

  private evictToFit(): number {
    let evicted = 0;
    while (this.entries.size > this.maxEntries || this.estimatedBytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        this.estimatedBytes = 0;
        break;
      }
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) {
        oldest.geometry.dispose();
        this.estimatedBytes = Math.max(0, this.estimatedBytes - oldest.byteSize);
        this.evictions += 1;
        evicted += 1;
      }
    }
    return evicted;
  }

  private disposeAllEntries(): number {
    let count = 0;
    for (const entry of this.entries.values()) {
      entry.geometry.dispose();
      count += 1;
    }
    this.entries.clear();
    this.estimatedBytes = 0;
    return count;
  }
}
