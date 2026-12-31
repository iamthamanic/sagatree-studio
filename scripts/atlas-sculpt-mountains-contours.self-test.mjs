#!/usr/bin/env node
/**
 * Self-test: Flicker-free in-place GPU sculpt, -120..450 m mountain height bounds,
 * HalfFloat heightTex precision + Uint8Array backward parity, top-down/shadow clearance,
 * HUD height formatter, and anti-aliased fwidth contour shader injection.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = path.join(root, '.tmp-atlas-sculpt-mountains-test');
fs.mkdirSync(tmpDir, { recursive: true });
const outFile = path.join(tmpDir, 'bundle.mjs');

try {
  await esbuild.build({
    stdin: {
      contents: `
        export * from './src/domains/world/atlas/atlas-heightfield.ts';
        export * from './src/domains/world/atlas/atlas-biome-brush.ts';
        export * from './src/domains/world/atlas/atlas-satellite-view.ts';
        export * from './src/domains/world/atlas/atlas-world-terrain-chunks.ts';
        export * from './src/domains/world/atlas/atlas-world-camera.ts';
        export * from './src/infrastructure/world/atlas-three/atlas-three-camera.ts';
        export * from './src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts';
        export * from './src/infrastructure/world/atlas-three/atlas-three-world-terrain-geometry.ts';
        export * from './src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts';
        export { finishHeightSculptDrag, formatAtlasHudCoordsWithHeight } from './src/app/world/atlas/unified/atlasThreeInteractiveTools.ts';
        import * as THREE from 'three';
        export { THREE };
      `,
      resolveDir: root,
      sourcefile: 'entry.ts',
      loader: 'ts',
    },
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });

  const mod = await import(pathToFileURL(outFile).href);
  const {
    THREE,
    ATLAS_HEIGHT_MIN,
    ATLAS_HEIGHT_MAX,
    ATLAS_SCULPT_STRENGTH_PRESETS,
    HEIGHT_TEX_MIN,
    HEIGHT_TEX_MAX,
    applyAtlasTerrainSculptDab,
    buildAtlasThreeCameraRig,
    bakeWorldHeightTexDerivedChannels,
    createAtlasWorldCameraState,
    createAtlasWorldHeightfieldSource,
    emptyAtlasHeightfield,
    enhanceWorldTerrainMaterial,
    finishHeightSculptDrag,
    formatAtlasHudCoordsWithHeight,
    parseAtlasHeightfield,
    resolveAtlasSatelliteRenderProfile,
    AtlasThreeWorldTerrain,
  } = mod;

  // 1) Bounds & legacy save backward compatibility
  assert.equal(ATLAS_HEIGHT_MIN, -120);
  assert.equal(ATLAS_HEIGHT_MAX, 450);
  assert.equal(HEIGHT_TEX_MIN, -120);
  assert.equal(HEIGHT_TEX_MAX, 450);
  assert.deepEqual(ATLAS_SCULPT_STRENGTH_PRESETS, { fine: 1.5, normal: 6.0, mountain: 22.0 });

  const legacy = emptyAtlasHeightfield({ cols: 8, rows: 8, cellSize: 20, originX: 0, originZ: 0 });
  const legacyMutated = {
    ...legacy,
    heights: legacy.heights.map((_, i) => (i === 0 ? -80 : i === 1 ? 120 : 12)),
  };
  const parsedLegacy = parseAtlasHeightfield(legacyMutated);
  assert.ok(parsedLegacy, 'legacy -80..120 heightfield must parse cleanly');
  assert.equal(parsedLegacy.heights[0], -80);
  assert.equal(parsedLegacy.heights[1], 120);
  assert.equal(parseAtlasHeightfield({ ...legacy, heights: legacy.heights.map((_, i) => (i === 0 ? -121 : 0)) }), null, 'below -120 must be rejected');
  assert.equal(parseAtlasHeightfield({ ...legacy, heights: legacy.heights.map((_, i) => (i === 0 ? 451 : 0)) }), null, 'above +450 must be rejected');

  // 2) Mountain raising > +200 m and strict -120..450 clamping
  let doc = {
    format: 'sagatree-atlas-canvas-v1',
    version: 1,
    layers: { terrain: true, walls: true, objects: true, labels: true, grid: false },
    layerLocks: { terrain: false, walls: false, objects: false, labels: false },
    rooms: [],
    walls: [],
    doors: [],
    objects: [],
    strokes: [],
    heightfield: emptyAtlasHeightfield({ cols: 16, rows: 16, cellSize: 20, originX: 0, originZ: 0 }),
  };
  for (let i = 0; i < 14; i += 1) {
    doc = applyAtlasTerrainSculptDab(doc, {
      x: 160,
      y: 160,
      radius: 80,
      strength: ATLAS_SCULPT_STRENGTH_PRESETS.mountain,
      op: 'raise',
    });
  }
  const maxRaised = Math.max(...doc.heightfield.heights);
  assert.ok(maxRaised > 200, `expected raised mountain > +200 m, got ${maxRaised}`);
  assert.ok(maxRaised <= 450, `expected mountain clamped <= 450 m, got ${maxRaised}`);

  let highClampDoc = doc;
  for (let i = 0; i < 30; i += 1) {
    highClampDoc = applyAtlasTerrainSculptDab(highClampDoc, {
      x: 160,
      y: 160,
      radius: 120,
      strength: 48,
      op: 'raise',
    });
  }
  assert.equal(Math.max(...highClampDoc.heightfield.heights), 450, 'upper clamp must be exact +450 m');

  let lowClampDoc = doc;
  for (let i = 0; i < 40; i += 1) {
    lowClampDoc = applyAtlasTerrainSculptDab(lowClampDoc, {
      x: 40,
      y: 40,
      radius: 120,
      strength: 48,
      op: 'lower',
    });
  }
  assert.equal(Math.min(...lowClampDoc.heightfield.heights), -120, 'lower clamp must be exact -120 m');

  // 3) Camera & shadow clearance for +450 m summits
  const topDownProfile = resolveAtlasSatelliteRenderProfile({
    mode: 'ortho-topdown',
    span: 100,
    aspect: 1.6,
    distance: 300,
    indoor: false,
    mapScale: 'world',
    focusElevation: 420,
    maxTerrainElevation: 450,
  });
  assert.ok(topDownProfile.gridElevationY >= 450, `gridElevationY should clear +450 m, got ${topDownProfile.gridElevationY}`);
  assert.ok(topDownProfile.sunDist >= 450 * 3, `sunDist should scale for +450 m peaks, got ${topDownProfile.sunDist}`);
  assert.ok(topDownProfile.shadowFar > topDownProfile.sunDist * 2, 'shadowFar must clear peak depth');

  const obliqueProfile = resolveAtlasSatelliteRenderProfile({
    mode: 'diorama-oblique',
    span: 100,
    aspect: 1.6,
    distance: 300,
    indoor: false,
    mapScale: 'world',
    focusElevation: 420,
    maxTerrainElevation: 450,
  });
  assert.ok(obliqueProfile.sunDist >= 450 * 2.6, `oblique sunDist should scale for +450 m peaks, got ${obliqueProfile.sunDist}`);

  const rig = buildAtlasThreeCameraRig(
    { mode: 'ortho-topdown', x: 100, z: 100, y: 0, span: 40, yawRad: 0, pitchRad: Math.PI / 2 },
    1.6,
  );
  assert.ok(rig.eye[1] >= ATLAS_HEIGHT_MAX + 220, `top-down eye Y must clear +450 m peaks, got ${rig.eye[1]}`);

  // 4) HalfFloatType Uint16Array bake precision + Uint8Array backward parity
  const w = 16;
  const h = 16;
  const halfBuf = new Uint16Array(w * h * 4);
  const byteBuf = new Uint8Array(w * h * 4);
  const range = HEIGHT_TEX_MAX - HEIGHT_TEX_MIN;
  for (let r = 0; r < h; r += 1) {
    for (let c = 0; c < w; c += 1) {
      const elev = c < 8 ? -20 : 280;
      const norm = (elev - HEIGHT_TEX_MIN) / range;
      const off = (r * w + c) * 4;
      halfBuf[off] = THREE.DataUtils.toHalfFloat(norm);
      halfBuf[off + 3] = THREE.DataUtils.toHalfFloat(1);
      byteBuf[off] = Math.round(norm * 255);
      byteBuf[off + 3] = 255;
    }
  }
  const halfStats = bakeWorldHeightTexDerivedChannels({
    rgba: halfBuf, width: w, height: h,
    heightMin: HEIGHT_TEX_MIN, heightMax: HEIGHT_TEX_MAX,
    waterLevel: 0, stepX: 4, stepZ: 4,
  });
  const byteStats = bakeWorldHeightTexDerivedChannels({
    rgba: byteBuf, width: w, height: h,
    heightMin: HEIGHT_TEX_MIN, heightMax: HEIGHT_TEX_MAX,
    waterLevel: 0, stepX: 4, stepZ: 4,
  });
  assert.equal(halfStats.rebakedPixels, w * h);
  assert.equal(byteStats.rebakedPixels, w * h);
  const decodedPeakNorm = THREE.DataUtils.fromHalfFloat(halfBuf[(8 * w + 12) * 4]);
  const decodedPeakElev = HEIGHT_TEX_MIN + decodedPeakNorm * range;
  assert.ok(Math.abs(decodedPeakElev - 280) < 0.5, `HalfFloat peak roundtrip error too high: ${decodedPeakElev}`);
  assert.ok(THREE.DataUtils.fromHalfFloat(halfBuf[(8 * w + 12) * 4 + 3]) === 1, 'HalfFloat alpha must remain 1.0');
  assert.equal(byteBuf[(8 * w + 12) * 4 + 3], 255, 'Uint8 alpha must remain 255');

  // 5) In-place GPU sculpt: 0 chunkDisposeCount during drag AND across mid-drag sync()
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const terrain = new AtlasThreeWorldTerrain(() => baseMat);
  const src0 = createAtlasWorldHeightfieldSource({
    rootHeightfield: emptyAtlasHeightfield({ cols: 16, rows: 16, cellSize: 20, originX: 0, originZ: 0 }),
    overlays: [],
  });
  terrain.setSource(src0);
  const syncInput = {
    camera: createAtlasWorldCameraState({
      focusWorld: { x: 160, z: 160 },
      span: 180,
      projection: 'ortho',
      pitchRad: 0.9,
      yawRad: 0,
    }),
    viewportPx: { width: 1280, height: 800 },
  };
  terrain.sync(syncInput);
  const stats0 = terrain.getStats();
  assert.ok(stats0.chunkCount > 0, 'expected mounted terrain chunks');
  const heightTex = terrain.getHeightFieldTexture().texture;
  assert.ok(heightTex, 'expected heightFieldTexture');
  assert.equal(heightTex.type, THREE.HalfFloatType, 'heightTex must use HalfFloatType');
  assert.ok(heightTex.image.data instanceof Uint16Array, 'heightTex backing array must be Uint16Array');

  const heightTexBefore = new Uint16Array(heightTex.image.data);
  const raisedSrc = createAtlasWorldHeightfieldSource({
    rootHeightfield: doc.heightfield,
    overlays: [],
  });
  assert.notEqual(raisedSrc.revisionKey, src0.revisionKey);
  const updatedChunks = terrain.applyLiveSculptInPlace(raisedSrc, {
    minX: 80, maxX: 240, minZ: 80, maxZ: 240,
  });
  assert.ok(updatedChunks > 0, 'expected at least 1 chunk updated in place');
  let patchedTexels = 0;
  for (let i = 0; i < heightTex.image.data.length; i += 4) {
    if (heightTex.image.data[i] !== heightTexBefore[i]) patchedTexels += 1;
  }
  assert.ok(patchedTexels > 0, 'expected live sculpt to patch heightTex R channel in place');
  terrain.sync(syncInput);
  const statsAfter = terrain.getStats();
  assert.equal(statsAfter.chunkDisposeCount, stats0.chunkDisposeCount, 'in-place sculpt must dispose 0 chunks mid-drag');
  assert.ok(statsAfter.liveInPlaceUpdateCount > 0, 'liveInPlaceUpdateCount must increment');
  let maxMeshY = -Infinity;
  for (const obj of terrain.getChunkMeshes()) {
    const pos = obj.geometry.getAttribute('position');
    for (let i = 1; i < pos.array.length; i += 3) {
      if (pos.array[i] > maxMeshY) maxMeshY = pos.array[i];
    }
  }
  assert.ok(maxMeshY > 200, `expected GPU mesh vertex Y > +200 m, got ${maxMeshY}`);
  terrain.dispose();
  baseMat.dispose();

  // 6) HUD coords height formatter & contour shader injection
  assert.equal(formatAtlasHudCoordsWithHeight(650.94, 367.5, 48.2, 0), 'X 650.9 · Z 367.5 · H +48 m');
  assert.equal(formatAtlasHudCoordsWithHeight(10, 20, -12.4, 0), 'X 10.0 · Z 20.0 · H -12 m');
  assert.equal(formatAtlasHudCoordsWithHeight(10, 20, 5, 10), 'X 10.0 · Z 20.0 · H -5 m');
  assert.equal(formatAtlasHudCoordsWithHeight(0, 0, -0.4, null), 'X 0.0 · Z 0.0 · H +0 m');

  const contourUniform = { value: 1 };
  const matDetail = enhanceWorldTerrainMaterial(new THREE.MeshStandardMaterial(), undefined, 'high', undefined, contourUniform);
  const fakeShaderDetail = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
  matDetail.onBeforeCompile(fakeShaderDetail, {});
  assert.equal(fakeShaderDetail.uniforms.uContourLines, contourUniform);
  assert.match(fakeShaderDetail.fragmentShader, /fwidth\(wy\)/);
  assert.match(fakeShaderDetail.fragmentShader, /solavisApplyTerrainContours/);
  assert.match(matDetail.customProgramCacheKey(), /-v\d+$/);

  const matLite = enhanceWorldTerrainMaterial(new THREE.MeshStandardMaterial(), undefined, 'lite', undefined, contourUniform);
  const fakeShaderLite = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
  matLite.onBeforeCompile(fakeShaderLite, {});
  assert.equal(fakeShaderLite.uniforms.uContourLines, contourUniform);
  assert.match(fakeShaderLite.fragmentShader, /fwidth\(wyC?\)/);
  assert.match(fakeShaderLite.fragmentShader, /solavisApplyTerrainContours/);
  matDetail.dispose();
  matLite.dispose();

  // 7) Concurrent edit preservation: deleting an object mid-drag must survive finishHeightSculptDrag
  let committedConcurrent = null;
  const docWithConcurrentDelete = { ...doc, objects: [] };
  const docRefConcurrent = { current: docWithConcurrentDelete };
  finishHeightSculptDrag({
    drag: {
      kind: 'height',
      initialHeightfield: emptyAtlasHeightfield({ cols: 16, rows: 16, cellSize: 20, originX: 0, originZ: 0 }),
      workingHeightfield: doc.heightfield,
      isTerraConaWorld: false,
      startElevation: 0,
      anchorElevation: 0,
      dirtyMinX: 0, dirtyMaxX: 160, dirtyMinZ: 0, dirtyMaxZ: 160,
      lastPx: 0, lastPy: 0, shiftKey: false, lastGroundX: 0, lastGroundZ: 0,
      lastDabAt: 0, rafId: null,
    },
    rt: null,
    docRef: docRefConcurrent,
    onCommitDocRef: { current: (next) => { committedConcurrent = next; } },
    onCommitEditBatchRef: { current: undefined },
  });
  assert.ok(committedConcurrent, 'finishHeightSculptDrag must commit once');
  assert.equal(committedConcurrent.objects.length, 0, 'concurrent deletion during sculpt must be preserved');
  assert.equal(committedConcurrent.heightfield, doc.heightfield, 'sculpted heightfield must be committed');

  console.log('atlas-sculpt-mountains-contours.self-test: OK', {
    maxRaised: Math.round(maxRaised * 10) / 10,
    maxMeshY: Math.round(maxMeshY * 10) / 10,
    updatedChunks,
    chunkDisposeDuringDrag: statsAfter.chunkDisposeCount - stats0.chunkDisposeCount,
    decodedPeakElev: Math.round(decodedPeakElev * 100) / 100,
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
