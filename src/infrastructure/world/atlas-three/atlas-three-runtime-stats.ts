/**
 * atlas-three-runtime-stats — Read-only telemetry builders (WebGL renderer info,
 * atmosphere stats, streaming budget stats) extracted from atlas-three-runtime.ts.
 */
import type * as THREE from 'three';
import {
  evaluateAtlasStreamingBudgetHealth,
  resolveAtlasAtmosphereRenderSpec,
  resolveAtlasStreamingBudget,
  type AtlasAtmosphereRenderSpec,
  type AtlasAtmosphereState,
  type AtlasGraphicsPresetId,
  type AtlasMapScale,
  type AtlasStreamingPresetBudget,
} from '../../../domains/world/atlas';
import type { AtlasThreeRainStats } from './atlas-three-atmosphere';
import type { AtlasThreeMultiMapStats } from './atlas-three-multimap';
import type { AtlasThreeLook } from './atlas-three-scene';
import type { AtlasThreeLightingMode } from './atlas-three-runtime-shaders';

export type AtlasThreeRendererInfo = {
  readonly webglRenderer: string;
  readonly webglVendor: string;
  readonly isSoftwareWebgl: boolean;
  readonly fps: number;
  readonly deepIndoorFocus: boolean;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
  readonly pixelRatio: number;
};

export function readAtlasThreeRendererInfo(params: {
  readonly renderer: THREE.WebGLRenderer;
  readonly contextLost: boolean;
  readonly fps: number;
  readonly deepIndoorFocus: boolean;
  readonly mapScale: AtlasMapScale;
  readonly look: AtlasThreeLook;
}): AtlasThreeRendererInfo {
  const { renderer, contextLost, fps, deepIndoorFocus, mapScale, look } = params;
  const gl = renderer.getContext();
  if (contextLost || gl.isContextLost()) {
    return {
      webglRenderer: 'context-lost',
      webglVendor: 'unknown',
      isSoftwareWebgl: false,
      fps: 0,
      deepIndoorFocus,
      mapScale,
      look,
      pixelRatio: renderer.getPixelRatio(),
    };
  }
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const webglRenderer = String(
    dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  );
  const webglVendor = String(
    dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
  );
  const isSoftwareWebgl = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(webglRenderer);
  return {
    webglRenderer,
    webglVendor,
    isSoftwareWebgl,
    fps,
    deepIndoorFocus,
    mapScale,
    look,
    pixelRatio: renderer.getPixelRatio(),
  };
}

export type AtlasThreeAtmosphereStats = {
  readonly timeOfDay: AtlasThreeLightingMode;
  readonly fogPreset: AtlasAtmosphereRenderSpec['fogPreset'];
  readonly weather: AtlasAtmosphereRenderSpec['weather'];
  readonly budgetTier: AtlasAtmosphereRenderSpec['budgetTier'];
  readonly authority: 'atmospheric';
  readonly fogEnabled: boolean;
  readonly fogExpDensity: number;
  readonly rain: AtlasThreeRainStats;
};

export function buildAtlasThreeAtmosphereStats(params: {
  readonly cachedSpec: AtlasAtmosphereRenderSpec | null;
  readonly atmosphereState: AtlasAtmosphereState | null;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly indoor: boolean;
  readonly isTopDown: boolean;
  readonly lastFogExpDensity: number;
  readonly rain: AtlasThreeRainStats;
}): AtlasThreeAtmosphereStats {
  const spec =
    params.cachedSpec ??
    resolveAtlasAtmosphereRenderSpec({
      state: params.atmosphereState ?? {
        timeOfDay: params.lightingMode,
        fogPreset: 'none',
        fogDensity: 0,
        weather: 'clear',
        rainIntensity: 0,
        authority: 'atmospheric',
      },
      presetId: params.presetId,
      sceneSeed: params.seed,
      indoor: params.indoor,
      isTopDown: params.isTopDown,
    });
  return {
    timeOfDay: spec.timeOfDay,
    fogPreset: spec.fogPreset,
    weather: spec.weather,
    budgetTier: spec.budgetTier,
    authority: 'atmospheric',
    fogEnabled:
      spec.fogDensityMultiplier > 1 || spec.fogMinExpDensity > 0 || spec.fogTintBlend > 0,
    fogExpDensity: params.lastFogExpDensity,
    rain: params.rain,
  };
}

export type AtlasThreeStreamingStats = {
  readonly presetId: AtlasGraphicsPresetId;
  readonly authScopeKey: string;
  readonly budget: AtlasStreamingPresetBudget;
  readonly activeMapCount: number;
  readonly activeChunkCount: number;
  readonly maxActiveLod: number;
  readonly scopePurgeCount: number;
  readonly excludedUnlocatedIds: readonly string[];
  readonly totalTriangles: number;
  readonly terrainCache: AtlasThreeMultiMapStats['terrain']['cache'];
  readonly withinBudget: boolean;
  readonly warnings: readonly string[];
};

export function buildAtlasThreeStreamingStats(params: {
  readonly presetId: AtlasGraphicsPresetId;
  readonly worldMapCount: number;
  readonly authScopeKey: string;
  readonly multiMapStats: AtlasThreeMultiMapStats;
  readonly contextLost: boolean;
  readonly renderTriangles: number;
}): AtlasThreeStreamingStats {
  const budget = resolveAtlasStreamingBudget(params.presetId, params.worldMapCount);
  const mm = params.multiMapStats;
  const activeMapCount = params.worldMapCount > 0 ? mm.groupCount : 1;
  const totalTriangles = params.contextLost ? 0 : params.renderTriangles;
  const health = evaluateAtlasStreamingBudgetHealth({
    budget,
    activeMapCount,
    activeChunkCount: mm.terrain.chunkCount,
    cachedTileCount: mm.terrain.cache.cachedCount,
    cacheBytes: mm.terrain.cache.estimatedBytes,
    totalTriangles,
  });
  return {
    presetId: params.presetId,
    authScopeKey: params.authScopeKey,
    budget,
    activeMapCount,
    activeChunkCount: mm.terrain.chunkCount,
    maxActiveLod: mm.terrain.maxActiveLod,
    scopePurgeCount: mm.scopePurgeCount,
    excludedUnlocatedIds: mm.excludedUnlocatedIds,
    totalTriangles,
    terrainCache: mm.terrain.cache,
    withinBudget: health.withinBudget,
    warnings: health.warnings,
  };
}
