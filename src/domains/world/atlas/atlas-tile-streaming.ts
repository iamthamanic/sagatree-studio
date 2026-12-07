/**
 * atlas-tile-streaming — #1301 (ATL3-S01 Spike) + #1319 (ATL4-S02) Streaming Budgets,
 * AuthZ-Scoped Deterministic Tile/LOD Keys & Budget Health Contracts.
 * Location: src/domains/world/atlas/atlas-tile-streaming.ts
 *
 * Pure domain TS — NO React, NO Three.js, NO DOM, NO Host SDKs.
 */
import type { AtlasGraphicsPresetId } from './atlas-renderer-target';
import type { AtlasMapScale } from './atlas-map-pins';

export const ATLAS_S01_STREAMING_DECISION = {
  issue: 1301,
  followOnIssue: 1319,
  adr: 'ADR-ST-12',
  verdict: 'GO',
  strategy: 'sws-three-virtual-tile-lod-cache',
} as const;

export interface AtlasStreamingAuthScope {
  readonly worldId: string;
  readonly isPlayerView: boolean;
  readonly sagaPublicId?: string | null;
}

function fnv64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) & 0xffff;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Injective delimiter-safe token encoder.
 * Empty/whitespace tokens collapse to `fallback` (unprefixed `'default'`/`'none'`).
 * Literal strings equal to `fallback` are prefixed with `~` (which normal percent-encoding
 * turns into `%7E`), guaranteeing zero collision between empty and literal inputs as well as
 * punctuation/long-prefix inputs.
 */
function encodeScopeToken(raw: string | null | undefined, fallback: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  const encoded = trimmed.replace(/[^a-zA-Z0-9._-]/g, (ch) => {
    const cp = ch.codePointAt(0) ?? 0;
    return `%${cp.toString(16).toUpperCase().padStart(2, '0')}`;
  });
  const disambiguated =
    encoded === fallback || encoded.startsWith('~') ? `~${encoded}` : encoded;
  if (disambiguated.length <= 96) {
    return disambiguated;
  }
  return `${disambiguated.slice(0, 76)}~${fnv64Hex(trimmed)}`;
}

/**
 * Deterministic fail-closed AuthZ cache scope key.
 * Guarantees GM caches and Party Player caches (and distinct Sagas/Worlds) NEVER alias.
 */
export function buildAtlasStreamingAuthScopeKey(scope: AtlasStreamingAuthScope): string {
  const worldTok = encodeScopeToken(scope.worldId, 'default');
  const roleTok = scope.isPlayerView ? 'player' : 'gm';
  const sagaTok = encodeScopeToken(scope.sagaPublicId, 'none');
  return `w=${worldTok}|r=${roleTok}|s=${sagaTok}`;
}

export interface AtlasStreamingPresetBudget {
  readonly presetId: AtlasGraphicsPresetId;
  readonly maxActiveMaps: number;
  readonly maxTerrainChunks: number;
  readonly maxTerrainLod: number;
  readonly terrainChunkResolution: number;
  readonly terrainSplitScreenPx: number;
  readonly maxCachedTerrainTiles: number;
  readonly maxCacheBytes: number;
  readonly maxTrianglesBudget: number;
  readonly sseRefinePx: number;
  readonly sseCoarsenPx: number;
  readonly sseReplaceParentPx: number;
}

export const ATLAS_STREAMING_PRESET_BUDGETS: Readonly<
  Record<AtlasGraphicsPresetId, AtlasStreamingPresetBudget>
> = {
  lite: {
    presetId: 'lite',
    maxActiveMaps: 5,
    maxTerrainChunks: 12,
    maxTerrainLod: 4,
    terrainChunkResolution: 16,
    terrainSplitScreenPx: 260,
    maxCachedTerrainTiles: 16,
    maxCacheBytes: 12 * 1024 * 1024,
    maxTrianglesBudget: 120_000,
    sseRefinePx: 185,
    sseCoarsenPx: 125,
    sseReplaceParentPx: 260,
  },
  balanced: {
    presetId: 'balanced',
    maxActiveMaps: 10,
    maxTerrainChunks: 22,
    maxTerrainLod: 6,
    terrainChunkResolution: 32,
    terrainSplitScreenPx: 210,
    maxCachedTerrainTiles: 40,
    maxCacheBytes: 48 * 1024 * 1024,
    maxTrianglesBudget: 350_000,
    sseRefinePx: 140,
    sseCoarsenPx: 95,
    sseReplaceParentPx: 220,
  },
  high: {
    presetId: 'high',
    maxActiveMaps: 14,
    maxTerrainChunks: 32,
    maxTerrainLod: 6,
    terrainChunkResolution: 40,
    terrainSplitScreenPx: 175,
    maxCachedTerrainTiles: 72,
    maxCacheBytes: 96 * 1024 * 1024,
    maxTrianglesBudget: 650_000,
    sseRefinePx: 115,
    sseCoarsenPx: 78,
    sseReplaceParentPx: 195,
  },
};

export function resolveAtlasStreamingBudget(
  presetId: AtlasGraphicsPresetId | undefined,
  totalMapCount: number,
): AtlasStreamingPresetBudget {
  const base =
    presetId && presetId in ATLAS_STREAMING_PRESET_BUDGETS
      ? ATLAS_STREAMING_PRESET_BUDGETS[presetId]
      : ATLAS_STREAMING_PRESET_BUDGETS.balanced;
  if (!Number.isFinite(totalMapCount) || totalMapCount <= 40) return base;
  return {
    ...base,
    maxActiveMaps: Math.min(base.maxActiveMaps, 7),
  };
}

/**
 * Deterministic CPU/GPU memory estimate (bytes) for one terrain chunk mesh
 * at grid resolution `N` (vertices + normals + vertex colors + uvs + indices + 4 skirts).
 * Matches `appendSkirtEdge` (`4 * (n + 1)` bottom skirt vertices) and Three.js `setIndex`
 * (`Uint16Array` when total vertices fit in 16 bits, else `Uint32Array`).
 */
export function estimateTerrainChunkGpuBytes(resolution: number): number {
  const n = Math.max(4, Math.min(128, Math.round(Number.isFinite(resolution) ? resolution : 32)));
  const gridVerts = (n + 1) * (n + 1);
  const skirtVerts = 4 * (n + 1);
  const totalVerts = gridVerts + skirtVerts;
  const totalTris = n * n * 2 + 4 * n * 2;
  const bytesPerVert = 44; // position(12) + normal(12) + color(12) + uv(8)
  const indexStride = totalVerts <= 65_535 ? 2 : 4;
  const indexBytes = totalTris * 3 * indexStride;
  return totalVerts * bytesPerVert + indexBytes;
}

function encodeCompoundSegment(raw: string): string {
  return encodeURIComponent(raw);
}

export function buildAtlasTerrainTileCacheKey(input: {
  readonly authScopeKey: string;
  readonly terrainSourceKey: string;
  readonly chunkId: string;
  readonly chunkResolution: number;
  readonly edgeStitchMask: number;
}): string {
  const rawRes = Number.isFinite(input.chunkResolution) ? input.chunkResolution : 32;
  const rawMask = Number.isFinite(input.edgeStitchMask) ? input.edgeStitchMask : 0;
  const res = Math.max(4, Math.min(128, Math.round(rawRes)));
  const mask = Math.round(rawMask) & 0xf;
  return [
    encodeCompoundSegment(input.authScopeKey),
    encodeCompoundSegment(input.terrainSourceKey),
    encodeCompoundSegment(input.chunkId),
    `r${res}`,
    `s${mask}`,
  ].join('::');
}

export function buildAtlasMapGroupCacheKey(input: {
  readonly authScopeKey: string;
  readonly mapId: string;
  readonly revisionKey: string;
  readonly mapScale: AtlasMapScale;
  readonly look: 'outdoor' | 'indoor';
  readonly presetId: AtlasGraphicsPresetId;
  readonly hideRoofs: boolean;
  readonly hideRoads: boolean;
  readonly activeFloorSig: string;
  readonly cutoutSig: string;
  readonly terrainSig: string;
}): string {
  return [
    input.authScopeKey,
    input.mapId,
    input.revisionKey,
    input.mapScale,
    input.look,
    input.presetId,
    input.hideRoofs ? '1' : '0',
    input.hideRoads ? '1' : '0',
    `f${input.activeFloorSig}`,
    input.cutoutSig,
    input.terrainSig,
  ]
    .map(encodeCompoundSegment)
    .join('|');
}

export interface AtlasStreamingBudgetHealth {
  readonly withinBudget: boolean;
  readonly warnings: readonly string[];
}

export function evaluateAtlasStreamingBudgetHealth(input: {
  readonly budget: AtlasStreamingPresetBudget;
  readonly activeMapCount: number;
  readonly activeChunkCount: number;
  readonly cachedTileCount: number;
  readonly cacheBytes: number;
  readonly totalTriangles: number;
}): AtlasStreamingBudgetHealth {
  const warnings: string[] = [];
  if (input.activeMapCount > input.budget.maxActiveMaps) {
    warnings.push(`activeMaps=${input.activeMapCount}>${input.budget.maxActiveMaps}`);
  }
  if (input.activeChunkCount > input.budget.maxTerrainChunks) {
    warnings.push(`terrainChunks=${input.activeChunkCount}>${input.budget.maxTerrainChunks}`);
  }
  if (input.cachedTileCount > input.budget.maxCachedTerrainTiles) {
    warnings.push(`cachedTiles=${input.cachedTileCount}>${input.budget.maxCachedTerrainTiles}`);
  }
  if (input.cacheBytes > input.budget.maxCacheBytes) {
    warnings.push(`cacheBytes=${input.cacheBytes}>${input.budget.maxCacheBytes}`);
  }
  if (input.totalTriangles > input.budget.maxTrianglesBudget) {
    warnings.push(`triangles=${input.totalTriangles}>${input.budget.maxTrianglesBudget}`);
  }
  return {
    withinBudget: warnings.length === 0,
    warnings,
  };
}
