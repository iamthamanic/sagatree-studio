/**
 * solavis-07-world-core.self-test — Verifies Solavis-07 world rendering modules:
 * - Strict Solavis isolation (zero React / app / server / domains / atlas imports)
 * - Atlas adapter Solavis-Only compliance (zero raw geometries/materials)
 * - Ground-Bounce Light color determinism across biomes & lighting modes
 * - SolavisWorldImpostorForest ("The Bubble") caps, bubble uniforms & idempotent dispose()
 * - SolavisWorldFocusRug ("Focus Rug") lite=0, reducedMotion=0, exclusions & idempotent dispose()
 * - computeSolavisWorldAerialPerspective strictly 0 in political/top-down/indoor
 * - Terra Cona terrain shader custom sampler2D count === 9 <= 10 & scree transition present
 * - Terra Cona continental impostor exclusions (water/roads/settlements/world-sites/farmlands/slope)
 * Location: scripts/solavis-07-world-core.self-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

// 1) Solavis-07 static isolation guard
const solavisFiles = [
  'src/infrastructure/solavis-engine/ibl.ts',
  'src/infrastructure/solavis-engine/world-impostor-forest.ts',
  'src/infrastructure/solavis-engine/world-focus-rug.ts',
  'src/infrastructure/solavis-engine/world-atmosphere.ts',
  'src/infrastructure/solavis-engine/world-terrain-scree.ts',
  'src/infrastructure/solavis-engine/index.ts',
];
for (const rel of solavisFiles) {
  const src = readFileSync(join(root, rel), 'utf8');
  const imports = src.match(/^\s*(?:import|export)\b[^;]*from\s+['"][^'"]+['"]/gm) ?? [];
  for (const line of imports) {
    assert.ok(
      !/(domains\/world|atlas-three|src\/app|server\/|'react'|"react")/.test(line),
      `Solavis isolation violation in ${rel}: ${line}`,
    );
  }
}

// 2) Atlas adapter Solavis-Only Rule guard
const foliageAdapterPath = join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona-world-foliage.ts');
const foliageAdapterSrc = readFileSync(foliageAdapterPath, 'utf8');
assert.ok(foliageAdapterSrc.includes("from '../../solavis-engine'"), 'foliage adapter must import from Solavis barrel');
assert.ok(
  !/new THREE\.(BufferGeometry|BoxGeometry|PlaneGeometry|InstancedMesh|MeshLambertMaterial|MeshStandardMaterial)/.test(foliageAdapterSrc),
  'foliage adapter must not construct raw Three.js geometries/materials/meshes',
);

// 3) Terra Cona terrain shader sampler2D budget (=== 9 <= 10) & scree transition
const terrainShaderSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
  'utf8',
);
const tcSamplers = (terrainShaderSrc.match(/uniform sampler2D u(?:TerraCona|Pbr)\w+;/g) ?? []);
assert.equal(tcSamplers.length, 9, `expected exactly 9 custom Terra Cona sampler2D uniforms, got ${tcSamplers.length}: ${tcSamplers.join(', ')}`);
const allCustomSamplers = terrainShaderSrc.match(/uniform sampler2D \w+;/g) ?? [];
assert.ok(allCustomSamplers.length <= 10, `expected <= 10 total custom sampler2D uniforms, got ${allCustomSamplers.length}: ${allCustomSamplers.join(', ')}`);
assert.ok(terrainShaderSrc.includes('screeBand'), 'expected mid-slope bare-earth/scree transition in terrain shader');
assert.ok(terrainShaderSrc.includes('if (isRock > 0.01 || screeBand > 0.01)'), 'expected rockPbr branch aligned to screeBand');
const cacheKeyVerMatch = terrainShaderSrc.match(/customProgramCacheKey\s*=\s*\(\)\s*=>[\s\S]*?-v(\d+)/);
assert.ok(cacheKeyVerMatch && Number(cacheKeyVerMatch[1]) >= 20, 'expected terrain shader customProgramCacheKey >= -v20');
assert.ok(terrainShaderSrc.includes('bool matchedFallbackBounds = false;'), 'expected matchedFallbackBounds branch avoiding duplicate height fetch');
assert.ok(terrainShaderSrc.includes('all(greaterThan(atlasFallbackHeightBounds.zw, vec2(0.0)))'), 'expected zero-bounds NaN guard on atlasFallbackHeightBounds.zw');
assert.ok(terrainShaderSrc.includes('seaHeightY <= -0.5'), 'expected conservative deep-ocean threshold seaHeightY <= -0.5');
assert.ok(terrainShaderSrc.includes('vAtlasWorldPos.y > -0.04'), 'expected below-waterline clip threshold preventing pale shoreline lip');

// Verify review fixes in ibl.ts & world-impostor-forest.ts
const iblSrc = readFileSync(join(root, 'src/infrastructure/solavis-engine/ibl.ts'), 'utf8');
assert.ok(iblSrc.includes('THREE.SRGBColorSpace'), 'expected linear->sRGB packing in ground-bounce envMap');
assert.ok(iblSrc.includes('THREE.LinearFilter') && iblSrc.includes('THREE.RepeatWrapping'), 'expected LinearFilter + RepeatWrapping on envMap DataTexture');
assert.ok(iblSrc.includes('-sinPhi * Math.sin(theta)'), 'expected Three.js equirectUv Z sign match');
const impSrc = readFileSync(join(root, 'src/infrastructure/solavis-engine/world-impostor-forest.ts'), 'utf8');
assert.ok(impSrc.includes('rand(floor(gl_FragCoord.xy))'), 'expected built-in rand() dither in impostor shader');
assert.ok(impSrc.includes('if (uBubbleOuterR > 0.0)'), 'expected bubble cutout bypass when outerR <= 0');
assert.ok(impSrc.includes('strideSubsample'), 'expected even stride subsampling for impostor caps');
assert.ok(impSrc.includes('handleContextRestored'), 'expected context-loss restore hook in impostor forest');

// 4) Ground-Bounce Light determinism
const solavis = await jiti.import(join(root, 'src/infrastructure/solavis-engine/index.ts'));
for (const tint of ['#6e874a', '#c29f66', '#b7c8d6', '#3f5a30']) {
  const day = solavis.computeSolavisGroundBounceColor(tint, 'day');
  const day2 = solavis.computeSolavisGroundBounceColor(tint, 'day');
  const eve = solavis.computeSolavisGroundBounceColor(tint, 'evening');
  const night = solavis.computeSolavisGroundBounceColor(tint, 'night');
  assert.equal(day, day2, `ground bounce must be deterministic for ${tint}`);
  assert.match(day, /^#[0-9a-f]{6}$/);
  assert.notEqual(day, night, `day and night ground bounce must differ for ${tint}`);
  assert.notEqual(day, eve, `day and evening ground bounce must differ for ${tint}`);
}

// 5) Oblique Aerial Perspective strictly 0 in political / top-down / indoor
for (const bad of [
  { pitchRad: 0.45, span: 280, timeOfDay: 'day', isPoliticalOrTopDown: true, indoor: false },
  { pitchRad: 0.45, span: 280, timeOfDay: 'evening', isPoliticalOrTopDown: false, indoor: true },
  { pitchRad: 0.9, span: 500, timeOfDay: 'night', isPoliticalOrTopDown: true, indoor: true },
]) {
  const r = solavis.computeSolavisWorldAerialPerspective(bad);
  assert.equal(r.fogDensityBoost, 0, 'aerial fogDensityBoost must be 0 in political/top-down/indoor');
  assert.equal(r.horizonBlend, 0, 'aerial horizonBlend must be 0 in political/top-down/indoor');
  assert.equal(r.aerialStrength, 0, 'aerial aerialStrength must be 0 in political/top-down/indoor');
}
const oblique = solavis.computeSolavisWorldAerialPerspective({
  pitchRad: 0.48,
  span: 320,
  timeOfDay: 'day',
  isPoliticalOrTopDown: false,
  indoor: false,
});
assert.ok(oblique.aerialStrength > 0.2, `expected positive aerialStrength at oblique angle, got ${oblique.aerialStrength}`);
assert.ok(oblique.fogDensityBoost > 0, 'expected positive fogDensityBoost at oblique angle');

// 6) SolavisWorldImpostorForest ("The Bubble")
assert.deepEqual(solavis.SOLAVIS_WORLD_IMPOSTOR_CAPS, { high: 18000, balanced: 11000, lite: 4200 });
const imp = new solavis.SolavisWorldImpostorForest('test:impostor');
const synthetic = Array.from({ length: 120 }, (_, i) => ({
  x: i * 10,
  y: 2,
  z: i * 5,
  scale: 1.1,
  yawRad: i * 0.3,
  tintHex: 0x3b6a2c,
}));
assert.equal(imp.setInstances(synthetic, 50), 50, 'impostor forest must respect cap');
imp.updateBubble(100, 50, 80, 140, 0.9);
imp.setVisible(true);
const impStats = imp.getStats();
assert.equal(impStats.count, 50);
assert.equal(impStats.visible, true);
assert.equal(impStats.bubbleInnerR, 80);
assert.equal(impStats.bubbleOuterR, 140);
imp.dispose();
imp.dispose(); // idempotent
assert.equal(imp.getStats().disposed, true);
assert.equal(imp.getStats().count, 0);

// 7) SolavisWorldFocusRug ("Focus Rug")
assert.deepEqual(solavis.SOLAVIS_FOCUS_RUG_CAPS, { high: 2400, balanced: 1200, lite: 0 });
const rug = new solavis.SolavisWorldFocusRug('test:rug');
assert.equal(
  rug.sync({
    cameraX: 50,
    cameraZ: 50,
    span: 90,
    qualityTier: 'lite',
    enabled: true,
    samplePoint: () => ({ y: 2, scale: 1, tintHex: 0x5d8237, allowed: true }),
  }),
  0,
  'Focus Rug must spawn 0 tufts on lite tier',
);
assert.equal(
  rug.sync({
    cameraX: 50,
    cameraZ: 50,
    span: 240,
    qualityTier: 'high',
    enabled: true,
    samplePoint: () => ({ y: 2, scale: 1, tintHex: 0x5d8237, allowed: true }),
  }),
  0,
  'Focus Rug must spawn 0 tufts when zoomed out beyond max span',
);
let blockedChecks = 0;
const rugCount = rug.sync({
  cameraX: 50,
  cameraZ: 50,
  span: 80,
  qualityTier: 'high',
  enabled: true,
  samplePoint: (wx) => {
    blockedChecks += 1;
    if (wx < 50) return { y: 2, scale: 1, tintHex: 0x5d8237, allowed: false };
    return { y: 2, scale: 1, tintHex: 0x5d8237, allowed: true };
  },
});
assert.ok(rugCount > 20 && blockedChecks > rugCount, `expected Focus Rug tufts respecting exclusions, count=${rugCount}`);
rug.updateTime(12.5, true);
assert.equal(rug.getStats().windStrength, 0, 'reducedMotion must zero windStrength');
rug.updateTime(12.5, false);
assert.ok(rug.getStats().windStrength > 0, 'normal motion must enable windStrength');
rug.dispose();
rug.dispose(); // idempotent
assert.equal(rug.getStats().disposed, true);

// 8) Terra Cona continental impostor exclusions
const foliageMod = await jiti.import(foliageAdapterPath);
const tcRules = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-world-rules.ts'));
const hydro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-hydrology.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const atlasRules = await jiti.import(join(root, 'src/domains/world/atlas/world-rules/index.ts'));
const net = tcRules.getTerraConaWorldRoadNetwork();
const exclusions = tcRules.getTerraConaEcologyExclusions();
const tcImpostors = foliageMod.__testOnlyBuildTerraConaImpostors();
assert.ok(tcImpostors.length >= 1000, `expected >= 1000 continental impostors, got ${tcImpostors.length}`);
for (const t of tcImpostors) {
  assert.ok(t.y >= 0.75 && t.y <= 18.5, `impostor elevation out of range: ${t.y}`);
  assert.equal(hydro.isInTerraConaWaterOrBuffer(t.x, t.z, 2.0), false, `impostor in water at (${t.x}, ${t.z})`);
  const rHit = atlasRules.queryNearestWorldRoad(net, t.x, t.z);
  assert.ok(rHit.distance >= rHit.halfWidth + 1.8, `impostor encroaches road at (${t.x}, ${t.z})`);
  for (const ex of exclusions) {
    assert.ok(Math.hypot(t.x - ex.x, t.z - ex.z) >= ex.radiusWu - 0.05, `impostor in exclusion at (${t.x}, ${t.z})`);
  }
  for (const f of net.farmlands) {
    const dx = t.x - f.x;
    const dz = t.z - f.z;
    const cos = Math.cos(-f.angleRad);
    const sin = Math.sin(-f.angleRad);
    const lx = (dx * cos - dz * sin) / (f.rx + 0.75);
    const lz = (dx * sin + dz * cos) / (f.rz + 0.75);
    assert.ok(lx * lx + lz * lz > 1, `impostor inside farmland ${f.id} at (${t.x}, ${t.z})`);
  }
  const dx = (relief.sampleTerraConaReliefElevation(t.x + 2, t.z) - relief.sampleTerraConaReliefElevation(t.x - 2, t.z)) / 4;
  const dz = (relief.sampleTerraConaReliefElevation(t.x, t.z + 2) - relief.sampleTerraConaReliefElevation(t.x, t.z - 2)) / 4;
  assert.ok(Math.hypot(dx, dz) <= 0.345, `impostor on cliff at (${t.x}, ${t.z})`);
}

// Verify ocean ground-bounce tint returns deep blue over open ocean
assert.equal(foliageMod.resolveTerraConaGroundBounceTint(20, 20), '#26495c', 'ocean bounce tint expected over sea');

// 9) Verify Solavis scree helper is used by Atlas terrain shader (Solavis-Only Rule)
const shaderSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
  'utf8',
);
assert.ok(shaderSrc.includes('buildSolavisTerrainScreeGlsl'), 'terrain shader must consume buildSolavisTerrainScreeGlsl from solavis-engine');
assert.ok(shaderSrc.includes('solavisComputeScreeBand('), 'terrain shader must call solavisComputeScreeBand');
assert.ok(shaderSrc.includes('solavisBlendScree('), 'terrain shader must call solavisBlendScree');

// 10) Verify impostor resampling follows live sampleGroundY on terrainRevKey changes
const raisedImpostors = foliageMod.__testOnlyBuildTerraConaImpostors(
  (x, z) => relief.sampleTerraConaReliefElevation(x, z) + 2.5,
  false,
);
const baseSample = tcImpostors[0];
const raisedMatch = raisedImpostors.find((t) => t.x === baseSample.x && t.z === baseSample.z);
assert.ok(raisedMatch, 'expected matching impostor coordinates on shifted terrain');
assert.ok(
  Math.abs((raisedMatch.y - baseSample.y) - 2.5) < 0.03,
  `expected impostor height to shift +2.5, got ${(raisedMatch.y - baseSample.y).toFixed(3)}`,
);

// 11) Verify roadside outlier exclusion in mount bubble & active wind animation predicate in render loop
const mountSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona-mount.ts'),
  'utf8',
);
assert.ok(
  mountSrc.includes("if (t.zone === 'roadside') continue;") &&
    mountSrc.includes('maxForestCellDist') &&
    mountSrc.includes('hasForestCellTrees'),
  'mount bubble must exclude roadside outliers when sizing populatedRadius',
);
const loopSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-loop.ts'),
  'utf8',
);
const fxSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-fx.ts'),
  'utf8',
);
assert.ok(
  loopSrc.includes('ctx.fx.hasActiveAnimatedFoliage()') ||
    (loopSrc.includes('ctx.fx.hasActiveAmbientAnimation(') &&
      fxSrc.includes('this.worldFoliage.hasActiveWindAnimation()')),
  'runtime loop needsFullRate must include ctx.fx.hasActiveAnimatedFoliage() or hasActiveAmbientAnimation() backed by worldFoliage.hasActiveWindAnimation()',
);

console.log(`solavis-07-world-core.self-test: PASS (samplers=${tcSamplers.length}/${allCustomSamplers.length}, impostors=${tcImpostors.length}, focusRug=${rugCount}, aerialOblique=${oblique.aerialStrength.toFixed(2)}, 0 violations)`);
