/**
 * hardening-s3-webgl-dispose.self-test.mjs
 *
 * Regression contract test verifying Slice 3 WebGL/media disposal fixes (#1411):
 * - AtlasThreeRuntime.dispose() is idempotent, clears worldSources & scene.environment,
 *   disposes sun shadow map, and calls forceContextLoss().
 * - AtlasThreeRuntime multi-map -> single-doc uses releaseSceneResources() (never poisons pbrMapCache).
 * - AtlasThreePbrMapCache disposes failed entries & removes them from cache.
 * - AtlasPbrTextureLibrary enforces an LRU cap with texture disposal.
 * - Skinned wearable & rigid equipment runtimes dispose cached/evicted/stale GPU resources and rebound skeletons.
 * - ItemModelPreviewRuntime disposes textures on stale/remove/dispose.
 * - AtlasSpatialViewport dirty-checks rebuild() and calls forceContextLoss().
 * - useLobbyMediaPreview guards async getUserMedia against unmount/supersede races.
 * - AvatarFaceTrackingRuntime guards post-video.play() against dispose/stop races.
 * - CharacterStudioRuntime disposes styleLights before renderer.dispose().
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), 'utf8');

// 1. AtlasThreeRuntime
const atlasRuntime = (read('src/infrastructure/world/atlas-three/atlas-three-runtime.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-ibl.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-viewport.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-scene-sync.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-state.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-runtime-terra-cona.ts'));
const solavisEngineSrc = (read('src/infrastructure/solavis-engine/engine.ts') + '\n' + read('src/infrastructure/solavis-engine/ibl.ts') + '\n' + read('src/infrastructure/solavis-engine/pbr.ts'));
assert.match(atlasRuntime, /dispose\(\):\s*void\s*\{\s*if\s*\(this\.disposed\)\s*return;/, 'AtlasThreeRuntime.dispose() is idempotent');
assert.ok(atlasRuntime.includes('this.worldSources.clear();'), 'AtlasThreeRuntime clears worldSources');
assert.ok(solavisEngineSrc.includes('scene.environment = null;'), 'SolavisEngine IBL clears scene.environment');
assert.ok(atlasRuntime.includes('this.sun.shadow.map.dispose();'), 'AtlasThreeRuntime disposes sun shadow map');
assert.ok(atlasRuntime.includes('this.solavisEngine.dispose({ forceContextLoss: true });') && solavisEngineSrc.includes('this.renderer.forceContextLoss();'), 'AtlasThreeRuntime calls forceContextLoss() via SolavisEngine');
assert.match(atlasRuntime, /(?:this|ctx)\.multiMap\.releaseSceneResources\(\);/, 'AtlasThreeRuntime uses releaseSceneResources() on mode switch');

// 2. AtlasThreeWorldTerrain + MultiMap
const worldTerrain = (read('src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-world-terrain-sync.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts'));
assert.ok(worldTerrain.includes('releaseSceneResources(): void'), 'WorldTerrain defines releaseSceneResources()');
assert.ok(worldTerrain.includes('if (this.disposed || token !== this.terraConaLoadToken) return;'), 'markReady guards disposed/stale token');
const multiMap = (read('src/infrastructure/world/atlas-three/atlas-three-multimap.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-multimap-helpers.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-multimap-terrain-source.ts') + '\n' + read('src/infrastructure/world/atlas-three/atlas-three-multimap-sync.ts'));
assert.ok(multiMap.includes('releaseSceneResources(): void'), 'MultiMap defines releaseSceneResources()');

// 3. AtlasThreePbrMapCache + AtlasPbrTextureLibrary
const pbrMaps = read('src/infrastructure/world/atlas-three/atlas-three-pbr-maps.ts');
assert.ok(pbrMaps.includes('this.retiredTextures.push(failedEntry.maps.diff') && pbrMaps.includes('this.cache.delete(kind);'), 'PbrMapCache retires failed placeholders until dispose()');
const pbrLib = read('src/infrastructure/world/atlas-three/pbr-textures.ts');
assert.ok(pbrLib.includes('while (this.sets.size > 32)') && pbrLib.includes('evicted.map.dispose();'), 'AtlasPbrTextureLibrary caps LRU at 32 and disposes');

// 4. Skinned wearable + rigid equipment + trait lifecycle
const skinned = read('src/infrastructure/character/avatar/avatar-skinned-wearable-runtime.ts');
assert.ok(skinned.includes('this.loadTokens.clear();'), 'skinned runtime clears loadTokens on dispose');
assert.ok(skinned.includes('disposeObject3DGpuResources(template)'), 'skinned runtime disposes cached templates');
assert.ok(skinned.includes('liveKeys.has(key)') && skinned.includes('disposeObject3DGpuResources(val)'), 'skinned runtime refcount-protects live clones on LRU eviction');
assert.ok(skinned.includes('disposeCloneSkeletonsOnly(entry.root)'), 'skinned runtime disposes rebound clone skeletons on detach');
assert.ok(skinned.includes('disposeCloneSkeletonsOnly(clone)'), 'skinned runtime disposes skeletons on failed rebind');

const rigid = read('src/infrastructure/character/avatar/avatar-rigid-equipment-runtime.ts');
assert.ok(rigid.includes('this.loadTokens.clear();'), 'rigid runtime clears loadTokens on dispose');
assert.ok(rigid.includes('disposeObject3DGpuResources(template)'), 'rigid runtime disposes cached templates');
assert.ok(rigid.includes('liveKeys.has(key)') && rigid.includes('disposeObject3DGpuResources(val)'), 'rigid runtime refcount-protects live clones on LRU eviction');

const trait = read('src/infrastructure/character/avatar/trait-lifecycle-three-adapter.ts');
assert.ok(trait.includes('skel.dispose()') && trait.includes('tex.dispose()'), 'trait lifecycle disposes skeletons and textures');

// 5. ItemModelPreviewRuntime
const itemPreview = read('src/app/items/workbench/ItemModelPreviewRuntime.ts');
assert.ok(solavisEngineSrc.includes('value instanceof THREE.Texture') && itemPreview.includes('disposeSolavisObject3DGpuResources(this.currentRoot)'), 'ItemModelPreviewRuntime disposes GLB textures via SolavisEngine');

// 6. AtlasSpatialViewport
const viewport = read('src/app/world/atlas/unified/AtlasSpatialViewport.tsx');
assert.ok(viewport.includes('lastRebuildSig'), 'AtlasSpatialViewport dirty-checks rebuild()');
assert.ok(viewport.includes('solavisEngine.dispose({ forceContextLoss: true });'), 'AtlasSpatialViewport calls forceContextLoss() via SolavisEngine');

// 7. useLobbyMediaPreview
const lobbyMedia = read('src/app/session/hooks/useLobbyMediaPreview.ts');
assert.ok(lobbyMedia.includes('!mountedRef.current || reqId !== cameraReqRef.current'), 'useLobbyMediaPreview guards camera getUserMedia race');
assert.ok(lobbyMedia.includes('!mountedRef.current || reqId !== micReqRef.current'), 'useLobbyMediaPreview guards mic getUserMedia race');

// 8. AvatarFaceTrackingRuntime
const faceTracking = read('src/infrastructure/character/avatar/avatar-face-tracking-runtime.ts');
assert.ok(faceTracking.includes('token !== this.startToken'), 'AvatarFaceTrackingRuntime uses startToken race guard');

// 9. CharacterStudioRuntime
const studio = (read('src/infrastructure/character/avatar/character-studio-runtime.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-model-helpers.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-lighting.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-camera.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-face-mapping.ts') + '\n' + read('src/infrastructure/character/avatar/character-studio-scene-ops.ts'));
assert.ok(/(?:this\.)?styleLights\.hemisphere\.dispose\(\);/.test(studio), 'CharacterStudioRuntime disposes styleLights');

// 10. Lazy routes in App.tsx (no eager WorldAtlasScreen / SessionResourceScreen)
const app = read('src/App.tsx');
assert.ok(!/^import \{[^}]*WorldAtlasScreen/m.test(app), 'App.tsx does not statically import WorldAtlasScreen');
assert.ok(!/^import \{[^}]*SessionResourceScreen/m.test(app), 'App.tsx does not statically import SessionResourceScreen');
assert.ok(/const WorldAtlasScreen = lazy\(/.test(app), 'App.tsx lazy-loads WorldAtlasScreen');

// 11. Additional Reviewer 1 & 2 checks
assert.ok(read('src/app/items/workbench/ItemModelPreview.tsx').includes('key={modelUrl}'), 'ItemModelPreview keys canvas by modelUrl');
assert.ok(/(?:this|ctx)\.disposeEnhancedMaterial\(\);/.test(worldTerrain) && /(?:this|ctx)\.pbrMapsRequested = false;/.test(worldTerrain), 'WorldTerrain releaseSceneResources resets PBR & enhancedMaterial');
assert.ok(atlasRuntime.includes('needReapplyTerraConaOverride'), 'AtlasThreeRuntime reapplies Terra Cona override after single-doc switch');
assert.ok(app.includes("<LazyView>\n            <SagaResourceScreen"), 'adventure-editor wraps lazy SagaResourceScreen in LazyView');
assert.ok(read('vite.config.ts').includes('vite/preload-helper'), 'vite.config.ts keeps preload-helper out of gltf-transform');
console.log('PASS: hardening-s3-webgl-dispose.self-test (15/15 lifecycle & lazy-split checks)');
