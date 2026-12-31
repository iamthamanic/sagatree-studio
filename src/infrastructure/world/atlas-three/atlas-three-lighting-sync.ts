/**
 * atlas-three-lighting-sync — Synchronizes sky dome, exponential fog, rain, reference
 * image, infinite ocean/meadow planes, tactical grid, directional/hemi/torch lights,
 * water uniforms, and chimney smoke animation for a rendered frame.
 */
import * as THREE from 'three';
import {
  resolveAtlasAtmosphereRenderSpec,
  resolveAtlasGridOverlayStep,
  resolveAtlasSatelliteRenderProfile,
  sampleHeightfield,
  type AtlasAtmosphereRenderSpec,
  type AtlasAtmosphereState,
  type AtlasGraphicsPresetId,
  type AtlasMapScale,
  type AtlasReferenceImageLayer,
  type UnifiedCanvasDoc,
} from '../../../domains/world/atlas';
import type { TerraConaMapStyle } from '../../../domains/world/terra-cona';
import {
  computeSolavisGroundBounceColor,
  computeSolavisWorldAerialPerspective,
} from '../../solavis-engine';
import {
  computeVisibleGroundSpanWu,
  type AtlasThreeCameraView,
} from './atlas-three-camera';
import { resolveTerraConaGroundBounceTint } from './atlas-three-terra-cona-world-foliage';

const groundBounceColorCache = new Map<string, string>();
function getCachedGroundBounceColor(biomeTint: string, mode: AtlasThreeLightingMode): string {
  const key = `${biomeTint}:${mode}`;
  let cached = groundBounceColorCache.get(key);
  if (!cached) {
    cached = computeSolavisGroundBounceColor(biomeTint, mode);
    groundBounceColorCache.set(key, cached);
  }
  return cached;
}
import type { AtlasThreeRainSystem } from './atlas-three-atmosphere';
import type { AtlasThreeMultiMapGraph } from './atlas-three-multimap';
import type { AtlasThreeReferenceImageLayer } from './atlas-three-reference-image';
import type { AtlasThreeScenePlan } from './atlas-three-scene';
import { syncNatureShaderUniforms } from './atlas-three-nature-kit';
import { syncActiveCityWaterHeightTexture } from './atlas-three-city-world-carver-state';
import {
  INDOOR_LIGHTING,
  OUTDOOR_LIGHTING,
  type AtlasThreeLightingMode,
  type AtlasThreeStyleMode,
} from './atlas-three-runtime-shaders';
import type {
  AtlasThreeSmokePuff,
  AtlasThreeTorchLight,
} from './atlas-three-single-scene-builder';

export type LightingSyncCache = {
  cachedWorldElevKey: string;
  cachedWorldFocusElev: number;
  cachedWorldMaxElev: number;
  lastAtmosphereKey: string;
  lastAtmosphereSpec: AtlasAtmosphereRenderSpec | null;
  lastFogExpDensity: number;
  lastShadowHalf: number;
  lastVisibleGroundSpanWu: number;
};

export type SyncLightingParams = {
  readonly w: number;
  readonly h: number;
  readonly elapsedSec: number;
  readonly rigAt: readonly [number, number, number];
  readonly rigEye: readonly [number, number, number];
  readonly rigDistance: number;
  readonly view: AtlasThreeCameraView;
  readonly hasWorldMaps: boolean;
  readonly doc: UnifiedCanvasDoc | null;
  readonly singleDocMaxElevation: number;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly plan: AtlasThreeScenePlan | null;
  readonly indoor: boolean;
  readonly look: 'outdoor' | 'indoor';
  readonly mapScale: AtlasMapScale;
  readonly showGrid: boolean;
  readonly lightingMode: AtlasThreeLightingMode;
  readonly styleMode: AtlasThreeStyleMode;
  readonly presetId: AtlasGraphicsPresetId;
  readonly seed: string;
  readonly atmosphereState: AtlasAtmosphereState | null;
  readonly referenceImageState: AtlasReferenceImageLayer | null;
  readonly referenceImageUrl: string | null;
  readonly isPlayerView: boolean;
  readonly terraConaEnabled: boolean;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly sceneBg: THREE.Color;
  readonly sceneFog: THREE.FogExp2;
  readonly tmpHorizon: THREE.Color;
  readonly tmpMist: THREE.Color;
  readonly skyDome: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly infiniteOcean: THREE.Mesh;
  readonly infiniteMeadow: THREE.Mesh;
  readonly meadowMat: THREE.ShaderMaterial;
  readonly gridMesh: THREE.Mesh;
  readonly gridMat: THREE.ShaderMaterial;
  readonly waterMat: THREE.ShaderMaterial;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly fill: THREE.DirectionalLight;
  readonly rainSystem: AtlasThreeRainSystem;
  readonly referenceImageLayer: AtlasThreeReferenceImageLayer;
  readonly smokePuffs: readonly AtlasThreeSmokePuff[];
  readonly torchLights: readonly AtlasThreeTorchLight[];
  readonly cache: LightingSyncCache;
};

export function syncAtlasThreeLightingAndSurfaces(params: SyncLightingParams): {
  readonly rainDirty: boolean;
} {
  const {
    w,
    h,
    elapsedSec,
    rigAt,
    rigEye,
    rigDistance,
    view,
    hasWorldMaps,
    doc,
    singleDocMaxElevation,
    multiMap,
    plan,
    indoor,
    look,
    mapScale,
    showGrid,
    lightingMode,
    styleMode,
    presetId,
    seed,
    atmosphereState,
    referenceImageState,
    referenceImageUrl,
    isPlayerView,
    terraConaEnabled,
    terraConaMapStyle,
    scene,
    renderer,
    sceneBg,
    sceneFog,
    tmpHorizon,
    tmpMist,
    skyDome,
    skyMat,
    infiniteOcean,
    infiniteMeadow,
    meadowMat,
    gridMesh,
    gridMat,
    waterMat,
    hemi,
    sun,
    fill,
    rainSystem,
    referenceImageLayer,
    smokePuffs,
    torchLights,
    cache,
  } = params;

  const spec = indoor ? INDOOR_LIGHTING : OUTDOOR_LIGHTING[lightingMode];
  const at = new THREE.Vector3(rigAt[0], rigAt[1], rigAt[2]);
  const sunDir = new THREE.Vector3(spec.sunDir[0], spec.sunDir[1], spec.sunDir[2]).normalize();
  const fillDir = new THREE.Vector3(7, 6, -7).normalize();
  const aspect = h > 0 ? w / h : 16 / 10;
  const hfTex = hasWorldMaps ? multiMap.worldTerrain.getHeightFieldTexture() : null;
  const isTopDownMode = view.mode === 'ortho-topdown';
  let focusElevation = 0;
  let maxTerrainElevation = 0;

  if (!indoor && (isTopDownMode || showGrid || hasWorldMaps)) {
    if (hasWorldMaps) {
      const wtStats = multiMap.worldTerrain.getStats();
      const revKey = multiMap.worldTerrain.getRevisionKey() ?? '';
      const halfSample = isTopDownMode ? Math.max(10, view.span * Math.max(1, aspect) * 0.5) : 0;
      const posBucket = Math.max(0.5, view.span * 0.02);
      const elevCacheKey = `${revKey}|${wtStats.liveInPlaceUpdateCount}|${isTopDownMode ? 1 : 0}|${Math.round(view.x / posBucket)}|${Math.round(view.z / posBucket)}|${Math.round(halfSample * 2)}`;
      if (elevCacheKey !== cache.cachedWorldElevKey) {
        const rawFocus = multiMap.worldTerrain.sampleElevation(view.x, view.z);
        const safeFocus = Number.isFinite(rawFocus) ? rawFocus : 0;
        let sampledMax = Math.max(0, safeFocus);
        if (isTopDownMode) {
          const sx = view.x;
          const sz = view.z;
          const c1 = multiMap.worldTerrain.sampleElevation(sx - halfSample, sz - halfSample);
          const c2 = multiMap.worldTerrain.sampleElevation(sx + halfSample, sz - halfSample);
          const c3 = multiMap.worldTerrain.sampleElevation(sx - halfSample, sz + halfSample);
          const c4 = multiMap.worldTerrain.sampleElevation(sx + halfSample, sz + halfSample);
          if (Number.isFinite(c1) && c1 > sampledMax) sampledMax = c1;
          if (Number.isFinite(c2) && c2 > sampledMax) sampledMax = c2;
          if (Number.isFinite(c3) && c3 > sampledMax) sampledMax = c3;
          if (Number.isFinite(c4) && c4 > sampledMax) sampledMax = c4;
        }
        cache.cachedWorldElevKey = elevCacheKey;
        cache.cachedWorldFocusElev = safeFocus;
        cache.cachedWorldMaxElev = sampledMax;
      }
      focusElevation = cache.cachedWorldFocusElev;
      maxTerrainElevation = cache.cachedWorldMaxElev;
    } else {
      const rawFocus =
        doc?.heightfield && !doc.heightfield.biomeOnly
          ? (sampleHeightfield(doc.heightfield, view.x, view.z) ?? 0)
          : 0;
      focusElevation = Number.isFinite(rawFocus) ? rawFocus : 0;
      maxTerrainElevation = Math.max(0, singleDocMaxElevation, focusElevation);
    }
  }

  const satelliteProfile = resolveAtlasSatelliteRenderProfile({
    mode: view.mode,
    span: view.span,
    aspect,
    distance: rigDistance,
    indoor,
    maxTerrainElevation,
    focusElevation,
    mapScale,
  });

  const atm = atmosphereState;
  const atmKey = `${lightingMode}|${atm?.timeOfDay ?? ''}|${atm?.fogPreset ?? 'none'}|${atm?.fogDensity ?? 0}|${atm?.weather ?? 'clear'}|${atm?.rainIntensity ?? 0}|${atm?.seed ?? ''}|${presetId}|${seed}|${indoor ? 1 : 0}|${satelliteProfile.isTopDown ? 1 : 0}`;
  let atmSpec = cache.lastAtmosphereSpec;
  if (!atmSpec || atmKey !== cache.lastAtmosphereKey) {
    atmSpec = resolveAtlasAtmosphereRenderSpec({
      state: atm ?? {
        timeOfDay: lightingMode,
        fogPreset: 'none',
        fogDensity: 0,
        weather: 'clear',
        rainIntensity: 0,
        authority: 'atmospheric',
      },
      presetId,
      sceneSeed: seed,
      indoor,
      isTopDown: satelliteProfile.isTopDown,
    });
    cache.lastAtmosphereSpec = atmSpec;
    cache.lastAtmosphereKey = atmKey;
  }

  const isPoliticalWorld = terraConaEnabled && mapScale === 'world' && terraConaMapStyle === 'political';
  const aerial = computeSolavisWorldAerialPerspective({
    pitchRad: view.pitchRad,
    span: view.span,
    timeOfDay: lightingMode,
    isPoliticalOrTopDown: isPoliticalWorld || satelliteProfile.isTopDown,
    indoor,
  });
  const baseFogDensity = satelliteProfile.isTopDown
    ? satelliteProfile.fogExpDensity
    : Math.max(
        atmSpec.fogMinExpDensity,
        satelliteProfile.fogExpDensity * atmSpec.fogDensityMultiplier,
      );
  const effectiveFogDensity = baseFogDensity + aerial.fogDensityBoost;
  cache.lastFogExpDensity = effectiveFogDensity;
  cache.lastShadowHalf = satelliteProfile.shadowHalf;
  cache.lastVisibleGroundSpanWu = computeVisibleGroundSpanWu(view, aspect);

  // Seamless Exponential Fog + Sky Dome matched 1:1 (zero per-frame allocations)
  const effectiveHorizon = tmpHorizon.set(spec.skyHorizon);
  if (atmSpec.fogTintBlend > 0) {
    const mistHex =
      atmSpec.timeOfDay === 'night'
        ? '#263448'
        : atmSpec.timeOfDay === 'evening'
          ? '#7d737a'
          : '#a5b5bd';
    effectiveHorizon.lerp(tmpMist.set(mistHex), atmSpec.fogTintBlend);
  }
  if (aerial.horizonBlend > 0) {
    effectiveHorizon.lerp(tmpMist.set(aerial.tintHex), aerial.horizonBlend);
  }
  sceneBg.copy(effectiveHorizon);
  sceneFog.color.copy(effectiveHorizon);
  sceneFog.density = effectiveFogDensity;
  if (scene.background !== sceneBg) scene.background = sceneBg;
  if (scene.fog !== sceneFog) scene.fog = sceneFog;
  skyDome.position.set(rigEye[0], 0, rigEye[2]);
  skyMat.uniforms.uZenith!.value.set(spec.skyZenith);
  skyMat.uniforms.uHorizon!.value.copy(effectiveHorizon);
  skyMat.uniforms.uSunGlow!.value.set(spec.sunGlow);
  skyMat.uniforms.uSunDir!.value.copy(sunDir);

  // Seed-driven GPU rain streaks (strictly 0 indoors, on clear weather, or low/lite budget)
  rainSystem.sync(atmSpec);
  referenceImageLayer.sync({
    layer: referenceImageState,
    resolvedUrl: referenceImageUrl,
    isPlayerView,
    isSatelliteTopDown: view.mode === 'ortho-topdown',
  });
  let rainDirty = false;
  if (atmSpec.enableAnimatedRain && atmSpec.rainParticleCount > 0) {
    rainSystem.update(elapsedSec, at, view.span, atmSpec);
    rainDirty = true;
  }

  // Lock INFINITE surround planes to camera target X/Z — zero borders at ANY zoom!
  // Indoor rooms must NOT keep the meadow plane (fill-rate + shadow receivers).
  const isWorldOcean = !indoor && look === 'outdoor' && mapScale === 'world';
  const isOutdoorLand = !indoor && look === 'outdoor' && mapScale !== 'world';
  infiniteOcean.visible = isWorldOcean;
  infiniteMeadow.visible = isOutdoorLand;
  const wy = hasWorldMaps && hfTex ? hfTex.waterLevel : plan ? plan.waterLevel : -0.52;
  infiniteOcean.position.set(view.x, wy, view.z);
  infiniteMeadow.position.set(view.x, -0.54, view.z);
  meadowMat.uniforms.uLight!.value.set(spec.meadowLight);
  meadowMat.uniforms.uDark!.value.set(spec.meadowDark);
  meadowMat.uniforms.uFogColor!.value.copy(effectiveHorizon);
  meadowMat.uniforms.uFocus!.value.set(view.x, view.z);
  meadowMat.uniforms.uSpan!.value = view.span;
  meadowMat.uniforms.uIndoor!.value = indoor ? 1 : 0;
  meadowMat.uniforms.uTopDown!.value = satelliteProfile.meadowTopDownFactor;

  // Tactical grid follows camera target and clears Dornhain/world terrain peaks in ortho-topdown
  gridMesh.position.set(view.x, satelliteProfile.gridElevationY, view.z);
  gridMat.uniforms.uStep!.value = resolveAtlasGridOverlayStep(view.span);
  gridMat.uniforms.uFocus!.value.set(view.x, view.z);
  gridMat.uniforms.uSpan!.value = view.span;
  gridMat.uniforms.uColor!.value.set(lightingMode === 'evening' ? '#fde68a' : '#22d3ee');

  // Style-aware lighting & exposure (+ biome-tinted ground-bounce hemisphere fill on Terra Cona)
  const styleExp = styleMode === 'illustrated' ? 1.06 : styleMode === 'cel' ? 0.96 : 1.0;
  hemi.color.set(spec.hemiSky);
  if (terraConaEnabled && mapScale === 'world' && !indoor && !isPoliticalWorld && !satelliteProfile.isTopDown) {
    const bounceTint = resolveTerraConaGroundBounceTint(view.x, view.z);
    hemi.groundColor.set(getCachedGroundBounceColor(bounceTint, lightingMode));
  } else {
    hemi.groundColor.set(spec.hemiGround);
  }
  hemi.intensity = spec.hemiIntensity * atmSpec.hemiIntensityScale;
  sun.color.set(spec.sunColor);
  sun.intensity =
    spec.sunIntensity * (styleMode === 'cel' ? 1.15 : 1.0) * atmSpec.sunIntensityScale;

  // Dynamic aspect-aware shadow frustum (covers full 16:10 / 16:9 viewport in ortho-topdown).
  const { shadowHalf, sunDist, shadowNear, shadowFar, shadowNormalBias } = satelliteProfile;
  sun.position.copy(at).addScaledVector(sunDir, sunDist);
  sun.target.position.copy(at);
  sun.shadow.camera.left = -shadowHalf;
  sun.shadow.camera.right = shadowHalf;
  sun.shadow.camera.top = shadowHalf;
  sun.shadow.camera.bottom = -shadowHalf;
  sun.shadow.camera.near = shadowNear;
  sun.shadow.camera.far = shadowFar;
  // Scale shadow bias & normalBias with shadow texel world size to prevent diagonal shadow acne on wide plains
  const shadowRes = Math.max(512, sun.shadow.mapSize.x || 1024);
  const texelWu = (2 * shadowHalf) / shadowRes;
  sun.shadow.bias = -Math.min(0.0018, Math.max(0.00045, texelWu * 0.0012));
  sun.shadow.normalBias = Math.min(0.45, Math.max(shadowNormalBias, texelWu * 0.65));
  sun.shadow.camera.updateProjectionMatrix();

  fill.color.set(spec.fillColor);
  fill.intensity = spec.fillIntensity;
  fill.position.copy(at).addScaledVector(fillDir, Math.max(20, view.span * 1.8));
  fill.target.position.copy(at);

  renderer.toneMappingExposure = spec.exposure * styleExp;
  waterMat.uniforms.uTime!.value = elapsedSec;
  waterMat.uniforms.uTopDown!.value = satelliteProfile.waterTopDownFactor;
  waterMat.uniforms.uPolitical!.value =
    terraConaEnabled && mapScale === 'world' && terraConaMapStyle === 'political' ? 1.0 : 0.0;

  // OUT overview (oblique/perspective): pull deep/shallow toward horizon; ortho-topdown keeps bathymetry crisp.
  if (view.span > 700 && !indoor && !satelliteProfile.isTopDown) {
    const deep = new THREE.Color(spec.waterDeep).lerp(new THREE.Color(spec.skyHorizon), 0.28);
    const shallow = deep.clone().lerp(new THREE.Color(spec.waterShallow), 0.22);
    waterMat.uniforms.uDeep!.value.copy(deep);
    waterMat.uniforms.uShallow!.value.copy(shallow);
  } else {
    waterMat.uniforms.uDeep!.value.set(spec.waterDeep);
    waterMat.uniforms.uShallow!.value.set(spec.waterShallow);
  }
  waterMat.uniforms.uSky!.value.set(spec.waterSky);
  waterMat.uniforms.uHorizonColor?.value.copy(effectiveHorizon);
  waterMat.uniforms.uZenithColor?.value.set(spec.skyZenith);
  if (waterMat.uniforms.uWaterQuality) {
    waterMat.uniforms.uWaterQuality.value =
      presetId === 'high' ? 2.0 : presetId === 'balanced' ? 1.0 : 0.0;
  }
  waterMat.uniforms.uSunDir!.value.copy(sunDir);
  syncNatureShaderUniforms(elapsedSec, sunDir, spec.sunColor, presetId === 'lite' ? 0 : 0.14);
  if (terraConaEnabled) {
    const rimHex = lightingMode === 'evening' ? '#ffc492' : lightingMode === 'night' ? '#8ab2e6' : '#dceaf5';
    multiMap.worldTerrain.setTerraConaLighting(sunDir, rimHex);
  }
  waterMat.uniforms.uFogColor!.value.copy(effectiveHorizon);
  waterMat.uniforms.uFocus!.value.set(view.x, view.z);
  waterMat.uniforms.uSpan!.value = view.span;
  if (hfTex) {
    waterMat.uniforms.uWorldHeightTex!.value = hfTex.texture;
    waterMat.uniforms.uHasWorldHeight!.value = hfTex.texture ? 1.0 : 0.0;
    waterMat.uniforms.uHeightMin!.value = hfTex.minH;
    waterMat.uniforms.uHeightMax!.value = hfTex.maxH;
    waterMat.uniforms.uWaterLevel!.value = hfTex.waterLevel;
    waterMat.uniforms.uWorldMin!.value.set(hfTex.worldMinX, hfTex.worldMinZ);
    waterMat.uniforms.uWorldExtent!.value.set(hfTex.worldExtentX, hfTex.worldExtentZ);
  } else {
    waterMat.uniforms.uHasWorldHeight!.value = 0.0;
  }
  if (hasWorldMaps) {
    multiMap.syncWaterUniforms(waterMat);
  }
  const cityWater = syncActiveCityWaterHeightTexture(
    Number(waterMat.uniforms.uHeightMin?.value ?? -120),
    Number(waterMat.uniforms.uHeightMax?.value ?? 450),
  );
  if (waterMat.uniforms.uCityWaterActive) {
    waterMat.uniforms.uCityWaterActive.value = cityWater.active ? 1.0 : 0.0;
  }
  if (waterMat.uniforms.uCityWaterHeightTex) {
    waterMat.uniforms.uCityWaterHeightTex.value = cityWater.active ? cityWater.texture : null;
  }
  if (waterMat.uniforms.uCityWaterBounds) {
    waterMat.uniforms.uCityWaterBounds.value.set(
      cityWater.bounds[0],
      cityWater.bounds[1],
      cityWater.bounds[2],
      cityWater.bounds[3],
    );
  }

  // Gentle rising chimney smoke animation
  for (const puff of smokePuffs) {
    const cycle = (elapsedSec * 0.22 + puff.phase) % 1;
    puff.sprite.position.set(
      puff.base.x + Math.sin(elapsedSec * 0.7 + puff.phase * 6) * 4 + cycle * 12,
      puff.base.y + cycle * 26,
      puff.base.z + cycle * 6,
    );
    const s = 6 + cycle * 14;
    puff.sprite.scale.setScalar(s);
  }

  // Subtle organic firelight flicker on hearth fires, candles & dungeon torches
  const torchScale =
    indoor || lightingMode === 'night' ? 1.18 : lightingMode === 'evening' ? 0.84 : 0.36;
  for (const tl of torchLights) {
    const wave =
      Math.sin(elapsedSec * 6.4 + tl.phase) * 0.055 +
      Math.sin(elapsedSec * 11.3 + tl.phase * 2.1) * 0.03;
    tl.light.intensity = tl.baseIntensity * torchScale * (1 + wave);
  }

  // Adjust IBL bounce for CC0 HDRI sky vs warm tavern/crypt interior
  scene.environmentIntensity = indoor
    ? 0.72
    : lightingMode === 'night'
      ? 0.34
      : lightingMode === 'evening'
        ? 0.74
        : 0.76;

  return { rainDirty };
}

export function applyAtlasThreeStyleToMaterialKit(params: {
  readonly materialKit: {
    forEachCachedSurfaceMaterial: (
      cb: (surfaceKey: string, mat: THREE.MeshStandardMaterial) => void,
    ) => void;
  };
  readonly surfaceSpecByKey: ReadonlyMap<
    string,
    { readonly roughness: number; readonly normalScale: number }
  >;
  readonly styleMode: AtlasThreeStyleMode;
  readonly applyToMultiMap: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
}): void {
  const { materialKit, surfaceSpecByKey, styleMode, applyToMultiMap, multiMap } = params;
  materialKit.forEachCachedSurfaceMaterial((surfaceKey, mat) => {
    const spec = surfaceSpecByKey.get(surfaceKey);
    if (!spec) return;
    if (styleMode === 'cel') {
      mat.roughness = Math.min(1, spec.roughness + 0.08);
      mat.normalScale.set(spec.normalScale * 0.35, spec.normalScale * 0.35);
    } else if (styleMode === 'illustrated') {
      mat.roughness = Math.min(1, spec.roughness + 0.03);
      mat.normalScale.set(spec.normalScale * 0.72, spec.normalScale * 0.72);
    } else {
      mat.roughness = spec.roughness;
      mat.normalScale.set(spec.normalScale, spec.normalScale);
    }
  });
  if (applyToMultiMap) {
    multiMap.applyStyleMode(styleMode);
  }
}

export function stepAtlasThreeTerraConaSync(params: {
  readonly now: number;
  readonly lastSyncAt: number;
  readonly terraConaEnabled: boolean;
  readonly terraCona: {
    getNearestCityHub: (
      x: number,
      z: number,
    ) => { readonly x: number; readonly z: number; readonly radius: number; readonly active: boolean; readonly tintHex?: number };
    getStats: () => { readonly enabled: boolean };
    sync: (input: {
      enabled: boolean;
      mapScale: AtlasMapScale;
      span: number;
      cameraX: number;
      cameraZ: number;
      presetId: AtlasGraphicsPresetId;
      settlementCapital: string | null;
      buildingEdits?: import('../../../domains/world/atlas').TerraConaBuildingEditsState | null;
      terrainRevisionKey?: string;
      terrainDirtyBounds?: {
        readonly minX: number;
        readonly maxX: number;
        readonly minZ: number;
        readonly maxZ: number;
      } | null;
      mapReady?: boolean;
      mapStyle?: TerraConaMapStyle;
      sampleGroundY?: (x: number, z: number) => number;
      isPlayerView?: boolean;
      activeBlueprintSlug?: string | null;
    }) => Promise<boolean>;
  } | null;
  readonly mapScale: AtlasMapScale;
  readonly view: AtlasThreeCameraView;
  readonly presetId: AtlasGraphicsPresetId;
  readonly terraConaSettlementCapital: string | null;
  readonly terraConaBuildingEdits: import('../../../domains/world/atlas').TerraConaBuildingEditsState | null;
  readonly terraConaMapStyle: TerraConaMapStyle;
  readonly isPlayerView?: boolean;
  readonly hasWorldMaps: boolean;
  readonly multiMap: AtlasThreeMultiMapGraph;
  readonly sampleReliefElevation: (x: number, z: number) => number;
  readonly ensureTerraConaLayer: () => void;
  readonly isDisposed: () => boolean;
  readonly onChanged: (gizmoRefresh: boolean) => void;
}): number {
  const {
    now,
    lastSyncAt,
    terraConaEnabled,
    terraCona,
    mapScale,
    view,
    presetId,
    terraConaSettlementCapital,
    terraConaBuildingEdits,
    terraConaMapStyle,
    isPlayerView,
    hasWorldMaps,
    multiMap,
    sampleReliefElevation,
    ensureTerraConaLayer,
    isDisposed,
    onChanged,
  } = params;
  if (terraConaEnabled && mapScale === 'world') {
    const hub = terraCona?.getNearestCityHub(view.x, view.z) ?? {
      x: 0,
      z: 0,
      radius: 0,
      active: false,
      tintHex: 0x9c9484,
    };
    multiMap.worldTerrain.updateTerraConaFrame(view.span, hub.x, hub.z, hub.radius, hub.active, hub.tintHex);
  }
  if (terraConaEnabled && now - lastSyncAt > 80) {
    if (!terraCona) {
      ensureTerraConaLayer();
    } else {
      void terraCona
        .sync({
          enabled: true,
          mapScale,
          span: view.span,
          cameraX: view.x,
          cameraZ: view.z,
          presetId,
          settlementCapital: terraConaSettlementCapital,
          buildingEdits: terraConaBuildingEdits,
          terrainRevisionKey: hasWorldMaps
            ? (multiMap.worldTerrain.getRevisionKey() ?? '')
            : 'fallback',
          terrainDirtyBounds: hasWorldMaps ? multiMap.worldTerrain.getLastDirtyBounds() : null,
          mapReady: multiMap.worldTerrain.hasTerraConaTexture(),
          mapStyle: terraConaMapStyle,
          isPlayerView: isPlayerView ?? true,
          sampleGroundY: (x, z) => {
            if (hasWorldMaps) return multiMap.worldTerrain.sampleElevation(x, z);
            if (mapScale === 'world') return sampleReliefElevation(x, z);
            return 0;
          },
        })
        .then((changed) => {
          if (!isDisposed() && changed) onChanged(true);
        });
    }
    return now;
  }
  if (!terraConaEnabled && terraCona?.getStats().enabled) {
    void terraCona
      .sync({
        enabled: false,
        mapScale,
        span: view.span,
        cameraX: view.x,
        cameraZ: view.z,
        presetId,
        settlementCapital: null,
      })
      .then((changed) => {
        if (!isDisposed() && changed) onChanged(false);
      });
  }
  return lastSyncAt;
}
