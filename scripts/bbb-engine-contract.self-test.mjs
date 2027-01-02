/**
 * bbb-engine-contract.self-test — Validates BBB-Engine schemas, fail-closed validators,
 * 28-piece Euro/Dornell BOM, 17-building catalog cross-check, credit estimator,
 * and Blender fit_modular_kit_piece.py synthetic smoke test (#1569).
 * Location: scripts/bbb-engine-contract.self-test.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);

const bbb = jiti(join(root, 'src/domains/bbb/index.ts'));
const terraWorld = jiti(join(root, 'src/domains/world/terra-cona/terra-cona-canonical-world.ts'));
const terraMeta = jiti(join(root, 'src/domains/world/terra-cona/terra-cona-asset-metadata.ts'));

const {
  BBB_ASSET_SCHEMA_VERSION,
  BBB_BUILDING_SCHEMA_VERSION,
  BBB_CANONICAL_RIG_CONTRACT,
  BBB_GARMENT_SCHEMA_VERSION,
  BBB_GLTF_PIECE_CONTRACT_VERSION,
  BBB_GRID_CONTRACT_V1,
  BBB_WAVE1_EURO_BUILDING_MAPPINGS,
  BBB_WAVE1_EURO_KIT_PIECES,
  BBB_WAVE1_KIT_ID,
  deriveBbbFootprintCells,
  estimateBbbKitMeshyCredits,
  isWithinGridTolerance,
  measureGridDeviationMm,
  snapMetersToGrid,
  validateAssetBlueprintV1,
  validateBbbBlueprint,
  validateBbbGltfPieceExtrasV1,
  validateBuildingBlueprintV1,
  validateGarmentBlueprintV1,
} = bbb;

// 1. Grid math helpers
assert.equal(BBB_GRID_CONTRACT_V1.wallWidthM, 2.0);
assert.equal(BBB_GRID_CONTRACT_V1.storyHeightM, 3.0);
assert.equal(BBB_GRID_CONTRACT_V1.wallThicknessM, 0.25);
assert.equal(BBB_GRID_CONTRACT_V1.toleranceMm, 1.0);
assert.equal(snapMetersToGrid(2.24, 0.5), 2.0);
assert.equal(snapMetersToGrid(2.26, 0.5), 2.5);
assert.equal(measureGridDeviationMm([2.0, 3.0, 0.2505], [2.0, 3.0, 0.25]), 0.5);
assert.equal(isWithinGridTolerance(0.5), true);
assert.equal(isWithinGridTolerance(1.01), false);
assert.deepEqual(deriveBbbFootprintCells(13, 10), { widthCells: 7, depthCells: 5 });

// 2. Valid & invalid glTF piece extras
const validExtras = {
  contractVersion: BBB_GLTF_PIECE_CONTRACT_VERSION,
  pieceId: 'euro-wall-plaster-window',
  kitId: BBB_WAVE1_KIT_ID,
  pillar: 'building',
  category: 'wall',
  footprintUnits: [1, 1, 1],
  nominalSizeM: [2.0, 3.0, 0.25],
  pivotRule: 'bottom_center_front_flush',
  snapToleranceMm: 1.0,
  measuredMaxErrorMm: 0.2,
  sockets: [
    { id: 'left', kind: 'wall_left', position: [-1, 1.5, 0], normal: [-1, 0, 0] },
    { id: 'right', kind: 'wall_right', position: [1, 1.5, 0], normal: [1, 0, 0] },
  ],
  materialZones: [{ zoneId: 'plaster', preset: 'plaster_stone', defaultHex: '#D9D0BF' }],
  lods: { lod0Tris: 2200, lod1Tris: 550, maxLod0Tris: 2600, maxLod1Tris: 650 },
  provenance: 'synthetic-smoke-test',
};
assert.equal(validateBbbGltfPieceExtrasV1(validExtras).ok, true);
assert.equal(
  validateBbbGltfPieceExtrasV1({ ...validExtras, measuredMaxErrorMm: 1.2 }).ok,
  false,
  'must reject > 1.0 mm grid deviation',
);
assert.equal(
  validateBbbGltfPieceExtrasV1({
    ...validExtras,
    lods: { lod0Tris: 400, lod1Tris: 500, maxLod0Tris: 2600, maxLod1Tris: 650 },
  }).ok,
  false,
  'must reject lod1Tris > lod0Tris',
);

// 3. BuildingBlueprintV1 golden + negative cases
const validBuilding = {
  schemaVersion: BBB_BUILDING_SCHEMA_VERSION,
  id: 'bbb-dornell-townhouse-1',
  name: 'Dornell Bürgerhaus Pilot',
  styleKitId: BBB_WAVE1_KIT_ID,
  archetype: 'townhouse',
  referenceMeshyAssetId: 'euro-karree-straight-v1',
  grid: BBB_GRID_CONTRACT_V1,
  footprint: { widthCells: 7, depthCells: 5 },
  stories: [
    {
      level: 0,
      label: 'EG',
      heightM: 3.0,
      cutawayGroupId: 'story-0',
      rooms: [
        {
          id: 'room-shop',
          label: 'Ladenzeile',
          kind: 'shop',
          x: 0,
          z: 0,
          w: 14,
          d: 10,
          connectedRoomIds: [],
        },
      ],
      pieces: [
        {
          instanceId: 'w-1',
          pieceId: 'euro-wall-door-portal',
          position: [1, 0, 0],
          rotationYDeg: 0,
          socketBindings: [{ sourceSocketId: 'right', targetInstanceId: 'w-2', targetSocketId: 'left' }],
        },
        {
          instanceId: 'w-2',
          pieceId: 'euro-wall-plaster-shopfront',
          position: [3, 0, 0],
          rotationYDeg: 0,
        },
      ],
      floorPlan2d: {
        boundsM: [14, 10],
        wallThicknessM: 0.25,
        walkableAreaM2: 128,
        doors: [{ id: 'd-1', position: [1, 0], rotationDeg: 0, widthM: 1.4 }],
      },
    },
  ],
  roof: { style: 'gable', ridgeAxis: 'x', eaveHeightM: 3.0, peakHeightM: 5.2, pieces: [] },
  navigation: {
    walkable: true,
    hasBasement: true,
    entryPoints: [{ id: 'main', storyLevel: 0, position: [1, 0, 0], label: 'Haupteingang' }],
    stairLinks: [],
  },
  provenance: { source: 'meshy-rebuild' },
};
assert.equal(validateBuildingBlueprintV1(validBuilding).ok, true);
assert.equal(validateBbbBlueprint(validBuilding).ok, true);
assert.equal(
  validateBuildingBlueprintV1({ ...validBuilding, schemaVersion: 'BuildingBlueprintV9' }).ok,
  false,
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    navigation: { ...validBuilding.navigation, walkable: true, entryPoints: [] },
  }).ok,
  false,
  'walkable building must require >= 1 entryPoint',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    stories: [{ level: 0, label: 'EG', heightM: 3.0, cutawayGroupId: 's0', rooms: [], floorPlan2d: validBuilding.stories[0].floorPlan2d }],
  }).ok,
  false,
  'must reject missing story.pieces',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    stories: [{ level: 0, label: 'EG', heightM: 3.0, cutawayGroupId: 's0', pieces: [], floorPlan2d: validBuilding.stories[0].floorPlan2d }],
  }).ok,
  false,
  'must reject missing story.rooms',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    roof: { style: 'gable', ridgeAxis: 'x', eaveHeightM: 3.0, peakHeightM: 5.2 },
  }).ok,
  false,
  'must reject missing roof.pieces',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    stories: [
      {
        ...validBuilding.stories[0],
        pieces: [{ instanceId: 'w-bad-rot', pieceId: 'euro-wall-door-portal', position: [1, 0, 0] }],
      },
    ],
  }).ok,
  false,
  'must reject missing rotationYDeg',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    stories: [
      {
        ...validBuilding.stories[0],
        pieces: [{ instanceId: 'w-bad-scale', pieceId: 'euro-wall-door-portal', position: [1, 0, 0], rotationYDeg: 0, scale: [1, 0, 1] }],
      },
    ],
  }).ok,
  false,
  'must reject zero component in scale',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    stories: [
      {
        ...validBuilding.stories[0],
        pieces: [{ instanceId: 'w-refl-scale', pieceId: 'euro-wall-door-portal', position: [1, 0, 0], rotationYDeg: 0, scale: [-1, 1, 1] }],
      },
    ],
  }).ok,
  false,
  'must reject reflected scale with negative determinant',
);
assert.equal(
  validateBuildingBlueprintV1({
    ...validBuilding,
    stories: [
      {
        ...validBuilding.stories[0],
        pieces: [
          {
            instanceId: 'w-1',
            pieceId: 'euro-wall-door-portal',
            position: [1, 0, 0],
            rotationYDeg: 0,
            socketBindings: [{ sourceSocketId: 'right', targetInstanceId: 'ghost', targetSocketId: 'left' }],
          },
        ],
      },
    ],
  }).ok,
  false,
  'must reject dangling socket binding',
);

// 4. AssetBlueprintV1 golden + cycle detection
const validAsset = {
  schemaVersion: BBB_ASSET_SCHEMA_VERSION,
  id: 'bbb-weapon-longsword-1',
  name: 'Dorneller Langschwert',
  assetClass: 'weapon',
  styleKitId: 'iron-guild-v1',
  boundsM: [0.22, 1.12, 0.05],
  rootPartId: 'grip-1',
  parts: [
    { partInstanceId: 'grip-1', pieceId: 'grip-leather-wrapped', role: 'grip' },
    {
      partInstanceId: 'guard-1',
      pieceId: 'guard-cruciform',
      role: 'guard',
      attachTo: { parentPartInstanceId: 'grip-1', parentSocketId: 'top', selfSocketId: 'bottom' },
    },
    {
      partInstanceId: 'blade-1',
      pieceId: 'blade-fullered-steel',
      role: 'blade',
      attachTo: { parentPartInstanceId: 'guard-1', parentSocketId: 'top', selfSocketId: 'tang' },
    },
  ],
  materialZones: [{ zoneId: 'steel', preset: 'wrought_iron', hexColor: '#AEB4BC' }],
  provenance: { source: 'hand-authored' },
};
assert.equal(validateAssetBlueprintV1(validAsset).ok, true);
assert.equal(validateBbbBlueprint(validAsset).ok, true);
assert.equal(
  validateAssetBlueprintV1({
    ...validAsset,
    parts: [
      {
        partInstanceId: 'a',
        pieceId: 'x',
        role: 'grip',
        attachTo: { parentPartInstanceId: 'b', parentSocketId: 's', selfSocketId: 's' },
      },
      {
        partInstanceId: 'b',
        pieceId: 'y',
        role: 'guard',
        attachTo: { parentPartInstanceId: 'a', parentSocketId: 's', selfSocketId: 's' },
      },
    ],
    rootPartId: 'a',
  }).ok,
  false,
  'must reject cyclic attachment graph',
);

// 5. GarmentBlueprintV1 golden + negative cases
const validGarment = {
  schemaVersion: BBB_GARMENT_SCHEMA_VERSION,
  id: 'bbb-coat-salzwege-1',
  name: 'Salzwege-Mantel (Pattern Kit)',
  slot: 'outerwear',
  rigContract: BBB_CANONICAL_RIG_CONTRACT,
  bodyVariants: ['feminine', 'masculine', 'neutral'],
  styleKitId: 'cc11-starter-v1',
  patternPieces: [
    {
      pieceInstanceId: 'torso-1',
      pieceId: 'pattern-coat-bodice',
      patternZone: 'bodice',
      fabricZone: 'wool_petrol',
      clearanceMm: 17,
      doubleSided: true,
      rimCap: true,
      hideRegions: ['arms'],
      tuckKey: 'sd_tuck_gloves',
    },
  ],
  fabricZones: [
    {
      zoneId: 'wool_petrol',
      fabricPreset: 'wool',
      hexColor: '#1F5C66',
      roughnessRange: [0.8, 0.92],
      metallicMax: 0.04,
    },
  ],
  tuckKeys: ['sd_tuck_gloves'],
  referenceCc11PieceId: 'mira-petrol-coat',
  provenance: { source: 'hand-authored' },
};
assert.equal(validateGarmentBlueprintV1(validGarment).ok, true);
assert.equal(validateBbbBlueprint(validGarment).ok, true);
assert.equal(
  validateGarmentBlueprintV1({
    ...validGarment,
    fabricZones: [{ ...validGarment.fabricZones[0], roughnessRange: [0.9, 0.4] }],
  }).ok,
  false,
  'must reject inverted roughnessRange',
);
assert.equal(
  validateGarmentBlueprintV1({
    ...validGarment,
    patternPieces: [{ ...validGarment.patternPieces[0], fabricZone: 'missing_zone' }],
  }).ok,
  false,
  'must reject undeclared fabricZone',
);
assert.equal(
  validateGarmentBlueprintV1({ ...validGarment, fabricZones: [null], patternPieces: [null] }).ok,
  false,
  'must reject null entries in fabricZones and patternPieces',
);

// 6. Wave 1 28-piece BOM & 17-building catalog cross-check
assert.equal(BBB_WAVE1_EURO_KIT_PIECES.length, 28, 'expected 28 Wave 1 Euro kit pieces');
const pieceIds = new Set(BBB_WAVE1_EURO_KIT_PIECES.map((p) => p.pieceId));
assert.equal(pieceIds.size, 28, 'pieceIds must be unique');
const heroPieces = BBB_WAVE1_EURO_KIT_PIECES.filter((p) => p.meshyTier === 'hero');
const stdPieces = BBB_WAVE1_EURO_KIT_PIECES.filter((p) => p.meshyTier === 'standard');
assert.equal(heroPieces.length, 7, 'expected 7 hero pieces');
assert.equal(stdPieces.length, 21, 'expected 21 standard pieces');
for (const piece of BBB_WAVE1_EURO_KIT_PIECES) {
  assert.ok(piece.sockets.length >= 1, `${piece.pieceId} needs >= 1 socket`);
  assert.ok(piece.lod1MaxTris <= piece.lod0MaxTris, `${piece.pieceId} lod order`);
}

assert.equal(BBB_WAVE1_EURO_BUILDING_MAPPINGS.length, 17, 'expected 17 Euro/Dornell reference buildings');
const catalogIds = new Set(terraWorld.TERRA_CONA_ASSET_CATALOG.map((a) => a.id));
const usedPieceIds = new Set();
for (const b of BBB_WAVE1_EURO_BUILDING_MAPPINGS) {
  assert.ok(catalogIds.has(b.referenceAssetId), `${b.referenceAssetId} must exist in TERRA_CONA_ASSET_CATALOG`);
  const meta = terraMeta.TERRA_CONA_ASSET_PHYSICAL_META[b.referenceAssetId];
  assert.ok(meta, `missing physical meta for ${b.referenceAssetId}`);
  assert.equal(b.physicalWidthM, meta.widthM, `${b.referenceAssetId} widthM mismatch`);
  assert.equal(b.physicalDepthM, meta.depthM, `${b.referenceAssetId} depthM mismatch`);
  assert.equal(b.physicalHeightM, meta.heightM, `${b.referenceAssetId} heightM mismatch`);
  assert.equal(b.archetype, meta.archetype, `${b.referenceAssetId} archetype mismatch`);
  assert.equal(b.roofStyle, meta.roofStyle, `${b.referenceAssetId} roofStyle mismatch`);
  for (const pid of b.requiredPieceIds) {
    assert.ok(pieceIds.has(pid), `${b.referenceAssetId} references unknown piece ${pid}`);
    usedPieceIds.add(pid);
  }
}
for (const pid of pieceIds) {
  assert.ok(usedPieceIds.has(pid), `BOM piece ${pid} is unused by all 17 buildings`);
}

// 7. Meshy credit estimator exact math (live get_balance snapshot 2026-12-31)
const estA = estimateBbbKitMeshyCredits(BBB_WAVE1_EURO_KIT_PIECES, { strategy: 'budget_t25' });
const estB = estimateBbbKitMeshyCredits(BBB_WAVE1_EURO_KIT_PIECES, { strategy: 'hybrid_t3_75' });
const estC = estimateBbbKitMeshyCredits(BBB_WAVE1_EURO_KIT_PIECES, { strategy: 'full_75' });
const estD = estimateBbbKitMeshyCredits(BBB_WAVE1_EURO_KIT_PIECES, { strategy: 'hybrid_image_first_hero' });
assert.equal(estA.baseCredits, 420);
assert.equal(estA.totalWithBufferCredits, 504);
assert.equal(estB.baseCredits, 630);
assert.equal(estB.totalWithBufferCredits, 756);
assert.equal(estC.baseCredits, 840);
assert.equal(estC.totalWithBufferCredits, 1008);
assert.equal(estD.baseCredits, 693);
assert.equal(estD.totalWithBufferCredits, 832);
const estBNoProc = estimateBbbKitMeshyCredits(BBB_WAVE1_EURO_KIT_PIECES, {
  strategy: 'hybrid_t3_75',
  excludeProceduralEligible: true,
});
assert.equal(estBNoProc.excludedProceduralCount, 3);
assert.equal(estBNoProc.baseCredits, 570);

// 8. Python syntax check on Blender normalizer
const scriptPath = join(root, 'scripts/blender/fit_modular_kit_piece.py');
execFileSync('python3', ['-m', 'py_compile', scriptPath], { stdio: 'inherit' });

// 9. Optional live Blender synthetic smoke test (always runs on macOS dev box with Blender)
const blenderCandidates = ['/Applications/Blender.app/Contents/MacOS/Blender', 'blender'];
let blenderBin = null;
for (const candidate of blenderCandidates) {
  if (candidate.startsWith('/') && existsSync(candidate)) {
    blenderBin = candidate;
    break;
  }
  try {
    execFileSync('which', [candidate], { stdio: 'ignore' });
    blenderBin = candidate;
    break;
  } catch {
    // not on PATH
  }
}

function readGlbJsonChunk(glbPath) {
  const buf = readFileSync(glbPath);
  const jlen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
}

if (blenderBin) {
  const tmpOut = mkdtempSync(join(tmpdir(), 'sagatree-bbb-smoke-'));
  try {
    const fixtureSrc = join(root, 'public/assets/bbb/euro-pilot/lod0/euro-wall-timber-window-2x3.glb');
    const decodedFixture = join(tmpOut, 'fixture.glb');
    execFileSync(
      process.execPath,
      [join(root, 'scripts/blender/decode-glb-meshopt.mjs'), fixtureSrc, decodedFixture],
      { stdio: 'inherit' },
    );
    execFileSync(
      blenderBin,
      [
        '--background',
        '--python',
        scriptPath,
        '--',
        '--fixture-smoke-test',
        decodedFixture,
        '--out-dir',
        tmpOut,
      ],
      { stdio: 'inherit' },
    );
    const lod0Path = join(tmpOut, 'lod0', 'fixture-euro-wall-window.glb');
    const lod1Path = join(tmpOut, 'lod1', 'fixture-euro-wall-window.glb');
    const qaPath = join(tmpOut, 'fixture-euro-wall-window.qa.json');
    assert.ok(existsSync(lod0Path), 'lod0 GLB missing');
    assert.ok(existsSync(lod1Path), 'lod1 GLB missing');
    assert.ok(existsSync(qaPath), 'QA JSON missing');

    const gltf0 = readGlbJsonChunk(lod0Path);
    const gltf1 = readGlbJsonChunk(lod1Path);
    const extras0 = gltf0.asset?.extras?.sagatree?.bbb;
    const extras1 = gltf1.asset?.extras?.sagatree?.bbb;
    const v0 = validateBbbGltfPieceExtrasV1(extras0);
    const v1 = validateBbbGltfPieceExtrasV1(extras1);
    assert.equal(v0.ok, true, `lod0 extras invalid: ${JSON.stringify(v0)}`);
    assert.equal(v1.ok, true, `lod1 extras invalid: ${JSON.stringify(v1)}`);
    assert.ok(extras0.measuredMaxErrorMm < 1.0, `lod0 error ${extras0.measuredMaxErrorMm}mm >= 1.0mm`);
    assert.ok(extras1.measuredMaxErrorMm < 1.0, `lod1 error ${extras1.measuredMaxErrorMm}mm >= 1.0mm`);
    assert.ok(extras0.lods.lod0Tris <= extras0.lods.maxLod0Tris, 'lod0 exceeds budget');
    assert.ok(extras0.lods.lod1Tris <= extras0.lods.maxLod1Tris, 'lod1 exceeds budget');
    assert.ok(extras0.lods.lod1Tris < extras0.lods.lod0Tris, 'expected lod1Tris < lod0Tris');
    const qa = JSON.parse(readFileSync(qaPath, 'utf8'));
    assert.equal(qa.passed, true);
    assert.ok(qa.materialCalibration.clampedRoughness >= 0.78, 'roughness must be matte-clamped');
    assert.ok(qa.materialCalibration.clampedMetallic <= 0.05, 'metallic must be clamped for plaster');
    console.log(
      `[bbb-self-test] Blender smoke PASS: maxErr=${qa.measuredMaxErrorMm}mm, lod0=${qa.lod0.tris}t, lod1=${qa.lod1.tris}t, rough=${qa.materialCalibration.clampedRoughness}`,
    );
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }
} else {
  console.log('[bbb-self-test] Blender binary not found — skipped live smoke subprocess (py_compile + TS contracts passed).');
}

console.log('BBB-Engine contract self-test PASS (28 pieces, 17 Euro buildings, 4 credit tiers).');
