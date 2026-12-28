#!/usr/bin/env node
/**
 * terra-cona-s10-pbr-ground-geometry.self-test — Regression tests for PR S10:
 *   - All 21 CC0-1.0 Poly Haven 512x512 WebP PBR maps exist, are valid RIFF/WEBP,
 *     and stay <= 250 KB each; PROVENANCE.md documents all 7 Poly Haven asset IDs.
 *   - For all 23 capitals: every ring-wall vertex AND intermediate ray samples
 *     from (anchorX, anchorZ) to the vertex are on connected dry land; Durgai has
 *     at least 1 connected ring-wall segment.
 *   - Static shader & geometry guards: 512px bathymetry, triplanar cliff blending,
 *     real PBR bindings, light biome haze, shallow-water caustics, tightened foam,
 *     feathered aprons (no -0.05 skirt rim), building contact shadows, and PBR
 *     cobblestone/rock/wood materials.
 * Location: scripts/terra-cona-s10-pbr-ground-geometry.self-test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { esmResolve: true });

// 1) CC0 PBR WebP asset integrity & provenance
const pbrDir = join(root, 'public/assets/atlas/pbr');
const prefixes = ['grass', 'forest', 'sand', 'rock', 'snow', 'cobble', 'wood'];
const suffixes = ['diff', 'nor', 'rough'];
const polyHavenIds = [
  'aerial_grass_rock',
  'forest_leaves_02',
  'aerial_sand',
  'rock_face',
  'snow_02',
  'cobblestone_floor_04',
  'wood_floor_deck',
];
const maxBytes = 250 * 1024;

let totalPbrBytes = 0;
for (const prefix of prefixes) {
  for (const suffix of suffixes) {
    const fileName = `${prefix}_${suffix}.webp`;
    const filePath = join(pbrDir, fileName);
    assert.ok(existsSync(filePath), `missing PBR texture: ${fileName}`);
    const size = statSync(filePath).size;
    assert.ok(size > 256, `${fileName} unexpectedly tiny (${size} bytes)`);
    assert.ok(size <= maxBytes, `${fileName} exceeds 250 KB (${size} bytes)`);
    const header = readFileSync(filePath).subarray(0, 12);
    assert.equal(header.subarray(0, 4).toString('ascii'), 'RIFF', `${fileName} RIFF header`);
    assert.equal(header.subarray(8, 12).toString('ascii'), 'WEBP', `${fileName} WEBP header`);
    totalPbrBytes += size;
  }
}

const provenancePath = join(pbrDir, 'PROVENANCE.md');
assert.ok(existsSync(provenancePath), 'PROVENANCE.md exists');
const provenance = readFileSync(provenancePath, 'utf8');
for (const id of polyHavenIds) {
  assert.ok(provenance.includes(id), `PROVENANCE.md documents Poly Haven ID ${id}`);
}
assert.ok(provenance.includes('CC0-1.0'), 'PROVENANCE.md states CC0-1.0 license');

// 2) Connected dry-land ring walls across all 23 capitals
const world = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const relief = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-v8-relief.ts'));
const metro = await jiti.import(join(root, 'src/domains/world/terra-cona/terra-cona-metropolis.ts'));

const { TERRA_CONA_REALMS } = world;
const { isTerraConaLand } = relief;
const {
  buildTerraConaCityBlueprint,
  getTerraConaCityMorphology,
  terraConaCityInstanceBudget,
  terraConaCityWorldRadius,
} = metro;

let durgaiWallSegments = 0;
let totalWallVertices = 0;
for (const r of TERRA_CONA_REALMS) {
  const morph = getTerraConaCityMorphology(r.capital);
  const bp = buildTerraConaCityBlueprint({
    capital: r.capital,
    radius: terraConaCityWorldRadius(r),
    maxInstances: terraConaCityInstanceBudget('high', morph.sizeTier),
  });
  if (!bp.ringWall) continue;
  if (r.capital === 'Durgai') {
    durgaiWallSegments = bp.ringWall.segments.length;
  }
  for (const seg of bp.ringWall.segments) {
    assert.ok(seg.points.length >= 3, `${r.capital} wall segment ${seg.id} has >= 3 vertices`);
    for (const pt of seg.points) {
      totalWallVertices += 1;
      const wx = bp.anchorX + pt.x;
      const wz = bp.anchorZ + pt.z;
      assert.ok(
        isTerraConaLand(wx, wz),
        `${r.capital} wall ${seg.id} vertex in water (${wx.toFixed(1)}, ${wz.toFixed(1)})`,
      );
      // Intermediate ray from plaza anchor to wall vertex must stay connected on dry land
      for (let s = 1; s <= 6; s += 1) {
        const t = s / 7;
        const rx = bp.anchorX + pt.x * t;
        const rz = bp.anchorZ + pt.z * t;
        assert.ok(
          isTerraConaLand(rx, rz),
          `${r.capital} wall ${seg.id} crosses water at ray t=${t.toFixed(2)} (${rx.toFixed(1)}, ${rz.toFixed(1)})`,
        );
      }
    }
  }
}
assert.ok(durgaiWallSegments >= 1, `Durgai has >= 1 connected ring-wall segment (got ${durgaiWallSegments})`);

// 3) Static shader & renderer guards
const terrainSrc =
  readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-world-terrain.ts'),
    'utf8',
  ) +
  '\n' +
  readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-terrain-shader.ts'),
    'utf8',
  );
assert.ok(
  terrainSrc.includes('HEIGHT_TEX_RES = 512'),
  'world terrain uses 512px bathymetry height texture',
);
assert.ok(terrainSrc.includes('sampleTriplanar'), 'world terrain uses triplanar rock projection');
assert.ok(
  terrainSrc.includes('uPbrGrass') &&
    terrainSrc.includes('uPbrRock') &&
    terrainSrc.includes('uPbrRockNor'),
  'world terrain binds CC0 PBR albedo and normal uniforms',
);
assert.ok(
  terrainSrc.includes('uPbrReady') && terrainSrc.includes('ensureTerraConaPbrMaps'),
  'world terrain gates PBR shader blend behind loaded maps',
);
assert.ok(
  terrainSrc.includes('hazeCol') && terrainSrc.includes('hazeAmt'),
  'world terrain applies light biome-tinted atmospheric haze',
);

const runtimeSrc =
  readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime.ts'),
    'utf8',
  ) +
  '\n' +
  readFileSync(
    join(root, 'src/infrastructure/world/atlas-three/atlas-three-runtime-shaders.ts'),
    'utf8',
  );
assert.ok(runtimeSrc.includes('col_caustics'), 'shallow water renders animated caustics');
assert.ok(
  runtimeSrc.includes('surfBreakup'),
  'shoreline foam uses tightened surf breakup',
);
assert.ok(
  runtimeSrc.includes('interiorPbrCache'),
  'runtime binds CC0 PBR interior floor materials',
);

const terraConaSrc = readFileSync(
  join(root, 'src/infrastructure/world/atlas-three/atlas-three-terra-cona.ts'),
  'utf8',
);
assert.ok(terraConaSrc.includes('aApronAlpha'), 'urban apron uses feathered vertex alpha');
assert.ok(
  !terraConaSrc.includes('ri === rings ? -0.05 : 0.07'),
  'urban apron removed broken -0.05 downward rim',
);
assert.ok(
  terraConaSrc.includes('mountBuildingContactShadows'),
  'Terra Cona mounts instanced building contact shadows',
);
assert.ok(
  terraConaSrc.includes('pbrMapCache') && terraConaSrc.includes("loadSet('cobble'") && terraConaSrc.includes("loadSet('rock'"),
  'Terra Cona binds CC0 PBR cobble and rock textures',
);

console.log(
  JSON.stringify({
    ok: true,
    pbrFiles: prefixes.length * suffixes.length,
    totalPbrKB: Math.round((totalPbrBytes / 1024) * 10) / 10,
    durgaiWallSegments,
    totalWallVertices,
  }),
);
