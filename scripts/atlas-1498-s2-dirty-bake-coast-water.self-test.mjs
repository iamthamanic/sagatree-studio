#!/usr/bin/env node
/**
 * Self-test: Issue #1498 Slice 2 — Incremental dirty-chunk/dirty-rect derived surface baking
 * (time-independent horizon AO, cross-chunk signed coastline SDF, cavity), bit-exact parity
 * between incremental & full rebakes, terrain near-detail/coastline shader (-v22), and
 * depth-gated Nyquist-safe SDF water shader (0 extra sampler2D units, 0 WebGL SSR).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = process.cwd();
const tmpDir = path.join(root, '.tmp-atlas-1498-s2-test');
fs.mkdirSync(tmpDir, { recursive: true });
const outFile = path.join(tmpDir, 'bake.mjs');

try {
  await esbuild.build({
    entryPoints: [path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-bake.ts')],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(outFile).href);
  const {
    bakeTerrainChunkSurfaceChannels,
    bakeWorldHeightTexDerivedChannels,
    worldBoundsToDirtyPixelRect,
    TERRAIN_BAKE_COAST_MAX_WU,
    TERRAIN_BAKE_CHUNK_COAST_MAX_WU,
  } = mod;

  // 1) Chunk bake: flat, crater bowl, peak, all-land/sea, NaN guard, sun-invariance
  const res = 16;
  const stride = res + 1;
  const heights = new Float32Array(stride * stride);
  const flat = new Float32Array(stride * stride).fill(5);
  const flatBake = bakeTerrainChunkSurfaceChannels({ heights: flat, resolution: res, stepX: 3, stepZ: 3, waterLevel: 0 });
  const flatMid = (8 * stride + 8) * 3;
  assert.ok(Math.abs(flatBake[flatMid + 2] - 0.5) < 1e-4, `flat cavity should be 0.5, got ${flatBake[flatMid + 2]}`);
  assert.ok(flatBake[flatMid + 1] === 1, 'all-land SDF should saturate at +1');

  const seaOnly = new Float32Array(stride * stride).fill(-5);
  const seaBake = bakeTerrainChunkSurfaceChannels({ heights: seaOnly, resolution: res, stepX: 3, stepZ: 3, waterLevel: 0 });
  assert.ok(seaBake[flatMid + 1] === -1, 'all-sea SDF should saturate at -1');

  for (let r = 0; r <= res; r += 1) {
    for (let c = 0; c <= res; c += 1) {
      const dx = c - 8;
      const dz = r - 8;
      const d = Math.hypot(dx, dz);
      heights[r * stride + c] =
        d < 3 ? -6 + d * 2.5 : d < 5.5 ? 10 : d < 8 ? 2 : -4;
    }
  }
  const bakeDay = bakeTerrainChunkSurfaceChannels({
    heights,
    resolution: res,
    stepX: 3,
    stepZ: 3,
    waterLevel: 0,
    sunDir: [-16, 11.5, 11.5],
  });
  const bakeNight = bakeTerrainChunkSurfaceChannels({
    heights,
    resolution: res,
    stepX: 3,
    stepZ: 3,
    waterLevel: 0,
    sunDir: [16, 11.5, -11.5],
  });
  const centerIdx = (8 * stride + 8) * 3;
  const ridgeIdx = (8 * stride + 13) * 3;
  assert.equal(bakeDay.length, stride * stride * 3);
  assert.equal(bakeDay[centerIdx], bakeNight[centerIdx], 'horizonAo must be time-of-day invariant');
  assert.ok(bakeDay[centerIdx] < bakeDay[ridgeIdx], 'crater bowl horizonAo should be lower than rim');
  assert.ok(bakeDay[centerIdx + 2] < 0.45, 'crater bowl cavity should be concave (< 0.45)');
  assert.ok(bakeDay[ridgeIdx + 2] > 0.55, 'crater rim cavity should be convex (> 0.55)');
  assert.ok(bakeDay[centerIdx + 1] < 0, 'underwater center should have negative SDF');
  assert.ok(bakeDay[ridgeIdx + 1] > 0, 'dry rim should have positive SDF');

  // 2) Cross-chunk SDF continuity via sampleOutside
  const inland = new Float32Array(stride * stride).fill(6);
  const crossBorder = bakeTerrainChunkSurfaceChannels({
    heights: inland,
    resolution: res,
    stepX: 3,
    stepZ: 3,
    waterLevel: 0,
    sampleOutside: (c) => (c >= res + 2 ? -5 : 6), // ocean 2 cells east across chunk boundary
  });
  const eastEdgeIdx = (8 * stride + res) * 3;
  assert.ok(
    crossBorder[eastEdgeIdx + 1] > 0 && crossBorder[eastEdgeIdx + 1] < 0.5,
    `cross-chunk sampleOutside should detect nearby sea across border, got ${crossBorder[eastEdgeIdx + 1]}`,
  );

  // 2b) Fine-chunk SDF radius parity (Codex P2: res=16, step=1, sea at world X>=30)
  const worldH = (wx) => (wx >= 30 ? -5 : 6);
  const leftHeights = new Float32Array(stride * stride);
  const rightHeights = new Float32Array(stride * stride);
  for (let r = 0; r <= res; r += 1) {
    for (let c = 0; c <= res; c += 1) {
      leftHeights[r * stride + c] = worldH(c);
      rightHeights[r * stride + c] = worldH(16 + c);
    }
  }
  const leftBake = bakeTerrainChunkSurfaceChannels({
    heights: leftHeights,
    resolution: res,
    stepX: 1,
    stepZ: 1,
    waterLevel: 0,
    sampleOutside: (c) => worldH(c),
  });
  const rightBake = bakeTerrainChunkSurfaceChannels({
    heights: rightHeights,
    resolution: res,
    stepX: 1,
    stepZ: 1,
    waterLevel: 0,
    sampleOutside: (c) => worldH(16 + c),
  });
  const sharedLeft = leftBake[(8 * stride + res) * 3 + 1];
  const sharedRight = rightBake[(8 * stride + 0) * 3 + 1];
  assert.ok(
    Math.abs(sharedLeft - sharedRight) < 1e-5,
    `fine-chunk shared vertex SDF mismatch at X=16: left=${sharedLeft}, right=${sharedRight}`,
  );
  assert.ok(sharedLeft < 0.85, `expected full 18wu SDF radius at X=16 (sea at X=30), got ${sharedLeft}`);

  // 2c) Lifecycle dirty-chunk invalidation covers the full bake footprint (18 wu + 4-cell AO)
  const lifecycleSrc = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain-lifecycle.ts'),
    'utf8',
  );
  assert.ok(
    lifecycleSrc.includes('TERRAIN_BAKE_CHUNK_COAST_MAX_WU') &&
      lifecycleSrc.includes('TERRAIN_BAKE_HORIZON_RADIUS_CELLS') &&
      lifecycleSrc.includes('computeDirtyTerrainChunkIds(activeDescs, dirtyWorldBounds, bakeMargin)') &&
      lifecycleSrc.includes('invalidateByWorldBounds(dirtyWorldBounds, bakeMargin)'),
    'markTerrainDirtyBounds must expand invalidation margin to cover bake footprint',
  );

  // 3) NaN / Infinity safety
  const bad = new Float32Array(stride * stride).fill(2);
  bad[8 * stride + 8] = Number.NaN;
  bad[8 * stride + 9] = Number.POSITIVE_INFINITY;
  const badBake = bakeTerrainChunkSurfaceChannels({ heights: bad, resolution: res, stepX: 3, stepZ: 3, waterLevel: 0 });
  for (let i = 0; i < badBake.length; i += 1) {
    assert.ok(Number.isFinite(badBake[i]), `non-finite bake value at ${i}: ${badBake[i]}`);
  }

  // 4) Out-of-bounds dirtyWorldBounds returns null
  const oobRect = worldBoundsToDirtyPixelRect({
    dirtyWorldBounds: { minX: 900, minZ: 900, maxX: 950, maxZ: 950 },
    textureBounds: { minX: 0, minZ: 0, maxX: 192, maxZ: 192 },
    width: 64,
    height: 64,
  });
  assert.equal(oobRect, null, 'out-of-bounds dirty rect must return null');

  // 5) BIT-EXACT parity between incremental dirty-rect rebake (RIGHT NEXT TO mainland coast!)
  // and a full-texture rebake across all 64x64 pixels (G & B channels, zero halo seam!).
  const W = 64;
  const H = 64;
  const rgba = new Uint8Array(W * H * 4);
  const hMin = -20;
  const hMax = 40;
  const invRange = 1 / (hMax - hMin);
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const h = c < 20 ? 8 : -8;
      const off = (r * W + c) * 4;
      rgba[off] = Math.round((h - hMin) * invRange * 255);
      rgba[off + 3] = 255;
    }
  }
  const fullStats = bakeWorldHeightTexDerivedChannels({
    rgba,
    width: W,
    height: H,
    heightMin: hMin,
    heightMax: hMax,
    waterLevel: 0,
    stepX: 3,
    stepZ: 3,
  });
  assert.equal(fullStats.isIncremental, false);

  // Sculpt a new island right next to the mainland coast (col 24..28) so halos overlap!
  const dirtyHeightRect = worldBoundsToDirtyPixelRect({
    dirtyWorldBounds: { minX: 24 * 3, minZ: 28 * 3, maxX: 28 * 3, maxZ: 32 * 3 },
    textureBounds: { minX: 0, minZ: 0, maxX: W * 3, maxZ: H * 3 },
    width: W,
    height: H,
    haloTexels: 1,
  });
  assert.ok(dirtyHeightRect !== null);
  for (let r = 28; r <= 32; r += 1) {
    for (let c = 24; c <= 28; c += 1) {
      rgba[(r * W + c) * 4] = Math.round((6 - hMin) * invRange * 255);
    }
  }
  const rgbaFullRef = new Uint8Array(rgba);
  const incStats = bakeWorldHeightTexDerivedChannels({
    rgba,
    width: W,
    height: H,
    heightMin: hMin,
    heightMax: hMax,
    waterLevel: 0,
    stepX: 3,
    stepZ: 3,
    dirtyRect: dirtyHeightRect,
  });
  assert.equal(incStats.isIncremental, true);
  assert.ok(incStats.rebakedPixels < incStats.totalPixels);
  bakeWorldHeightTexDerivedChannels({
    rgba: rgbaFullRef,
    width: W,
    height: H,
    heightMin: hMin,
    heightMax: hMax,
    waterLevel: 0,
    stepX: 3,
    stepZ: 3,
  });
  let mismatches = 0;
  for (let i = 0; i < rgba.length; i += 1) {
    if (rgba[i] !== rgbaFullRef[i]) mismatches += 1;
  }
  assert.equal(mismatches, 0, `incremental dirty-rect bake must have bit-exact parity with full bake, got ${mismatches} diffs`);

  // 6) Shader contracts: sampler budgets, cache key -v22, unbound fallback, Nyquist & depth gates
  const terrainShader = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
    'utf8',
  );
  const customTerrainSamplers = terrainShader.match(/uniform\s+sampler2D\s+\w+/g) ?? [];
  assert.equal(customTerrainSamplers.length, 10, `expected 9 PBR/political + 1 fallback sampler2D, got ${customTerrainSamplers.length}`);
  assert.ok(terrainShader.includes("'-v22'") || terrainShader.includes('-v22'), 'terrain shader cache key must be bumped to -v22');
  assert.ok(terrainShader.includes('dot(vAtlasBake, vAtlasBake)'), 'missing unbound aTerrainBake fallback guard');
  assert.ok(terrainShader.includes('shoreElevGate'), 'sdfBeach must be elevation-gated');
  assert.ok(terrainShader.includes('isTomarak'), 'sandBand/sdfBeach must exclude Tomarak');

  const runtimeShaders = fs.readFileSync(
    path.join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts'),
    'utf8',
  );
  const waterFrag = runtimeShaders.slice(
    runtimeShaders.indexOf('export const WATER_FRAGMENT'),
    runtimeShaders.indexOf('export const MEADOW_VERTEX'),
  );
  const waterSamplers = waterFrag.match(/uniform\s+sampler2D\s+\w+/g) ?? [];
  assert.equal(waterSamplers.length, 2, `WATER_FRAGMENT must stay at 2 sampler2D units, got ${waterSamplers.length}`);
  assert.ok(waterFrag.includes(`* ${(TERRAIN_BAKE_COAST_MAX_WU * 2).toFixed(1)}`), 'WATER_FRAGMENT SDF decode scale must equal TERRAIN_BAKE_COAST_MAX_WU * 2');
  assert.ok(waterFrag.includes('shallowDepthGate'), 'sdfTurq must be depth-gated');
  assert.ok(!/SSRPass|Reflector/.test(waterFrag), 'no WebGL SSR pass allowed');
  assert.equal((waterFrag.match(/if\s*\(\s*uPolitical\s*>\s*0\.5\s*\)/g) ?? []).length, 1, 'dead duplicate uPolitical blocks must be removed');
  assert.ok(!/pow\(\s*1\.0\s*-\s*ndv/.test(waterFrag), 'WATER_FRAGMENT fresnel pow must be epsilon-guarded');
  assert.ok(!/pow\(\s*max\(\s*dot\(reflSun,\s*v\),\s*0\.0\s*\)/.test(waterFrag), 'WATER_FRAGMENT specular pow must be epsilon-guarded');

  // 7) Forbidden-path guardrail note
  console.log(
    `[atlas-1498-s2-dirty-bake-coast-water] PASS ` +
      `(bowlAO=${bakeDay[centerIdx].toFixed(2)}<ridgeAO=${bakeDay[ridgeIdx].toFixed(2)}, ` +
      `crossSdf=${crossBorder[eastEdgeIdx + 1].toFixed(2)}, ` +
      `incPixels=${incStats.rebakedPixels}/${incStats.totalPixels}, ` +
      `bitExactDiffs=${mismatches}, coastMax=${TERRAIN_BAKE_COAST_MAX_WU}/${TERRAIN_BAKE_CHUNK_COAST_MAX_WU})`,
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
