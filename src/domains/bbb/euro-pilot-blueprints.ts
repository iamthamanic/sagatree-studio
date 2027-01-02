/**
 * Wave 1 Euro/Dornell 8-piece pilot catalog and two complete deterministic
 * BuildingBlueprintV1 assemblies using all 8 normalized Meshy-7.5 pilot GLBs (#1569).
 * Location: src/domains/bbb/euro-pilot-blueprints.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

import {
  BBB_BUILDING_SCHEMA_VERSION,
  type BbbBuildingStoryV1,
  type BbbPlacedPieceV1,
  type BuildingBlueprintV1,
} from './building-blueprint';
import type { BbbKitPieceSpecV1 } from './euro-dornell-kit-bom';
import { BBB_GRID_CONTRACT_V1 } from './grid-and-sockets';

export const BBB_EURO_PILOT_KIT_ID = 'euro-dornell-pilot-v1' as const;

export const BBB_EURO_PILOT_PIECE_IDS = [
  'euro-plinth-2x1',
  'euro-wall-timber-solid-2x3',
  'euro-wall-timber-window-2x3',
  'euro-wall-timber-door-2x3',
  'euro-corner-pillar-03x3',
  'euro-roof-slope-2x2',
  'euro-gable-timber-4x2',
  'euro-staircase-wood-2x3',
] as const;

export type BbbEuroPilotPieceId = (typeof BBB_EURO_PILOT_PIECE_IDS)[number];

export const BBB_EURO_PILOT_ASSET_PATHS: Readonly<
  Record<BbbEuroPilotPieceId, { readonly lod0: string; readonly lod1: string }>
> = {
  'euro-plinth-2x1': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-plinth-2x1.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-plinth-2x1.glb',
  },
  'euro-wall-timber-solid-2x3': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-wall-timber-solid-2x3.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-wall-timber-solid-2x3.glb',
  },
  'euro-wall-timber-window-2x3': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-wall-timber-window-2x3.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-wall-timber-window-2x3.glb',
  },
  'euro-wall-timber-door-2x3': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-wall-timber-door-2x3.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-wall-timber-door-2x3.glb',
  },
  'euro-corner-pillar-03x3': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-corner-pillar-03x3.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-corner-pillar-03x3.glb',
  },
  'euro-roof-slope-2x2': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-roof-slope-2x2.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-roof-slope-2x2.glb',
  },
  'euro-gable-timber-4x2': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-gable-timber-4x2.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-gable-timber-4x2.glb',
  },
  'euro-staircase-wood-2x3': {
    lod0: '/assets/bbb/euro-pilot/lod0/euro-staircase-wood-2x3.glb',
    lod1: '/assets/bbb/euro-pilot/lod1/euro-staircase-wood-2x3.glb',
  },
};

const wallSockets = (h: number) => [
  { id: 'left', kind: 'wall_left' as const, position: [-1.0, h / 2, 0.0] as const, normal: [-1, 0, 0] as const },
  { id: 'right', kind: 'wall_right' as const, position: [1.0, h / 2, 0.0] as const, normal: [1, 0, 0] as const },
  { id: 'top', kind: 'wall_top' as const, position: [0.0, h, 0.0] as const, normal: [0, 1, 0] as const },
  { id: 'bottom', kind: 'wall_bottom' as const, position: [0.0, 0.0, 0.0] as const, normal: [0, -1, 0] as const },
];

export const BBB_EURO_PILOT_PIECES: readonly BbbKitPieceSpecV1[] = [
  {
    pieceId: 'euro-plinth-2x1',
    labelDe: 'Naturstein-Sockel (2×1 m)',
    category: 'floor_stair',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [2.0, 1.0, 0.3],
    footprintUnits: [1, 1, 1],
    pivotRule: 'bottom_center_front_flush',
    uniformScale: false,
    materialPreset: 'plaster_stone',
    lod0MaxTris: 2400,
    lod1MaxTris: 958,
    sockets: wallSockets(1.0),
    materialZones: [{ zoneId: 'ashlar', preset: 'plaster_stone', defaultHex: '#9A968F' }],
    meshyPromptSummary: 'Normalized 2x1x0.3m limestone ashlar plinth base.',
  },
  {
    pieceId: 'euro-wall-timber-solid-2x3',
    labelDe: 'Fachwerk-Wandmodul (geschlossen)',
    category: 'wall',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [2.0, 3.0, 0.25],
    footprintUnits: [1, 1, 1],
    pivotRule: 'bottom_center_front_flush',
    uniformScale: false,
    materialPreset: 'civic_mixed',
    lod0MaxTris: 2400,
    lod1MaxTris: 802,
    sockets: wallSockets(3.0),
    materialZones: [
      { zoneId: 'plaster', preset: 'plaster_stone', defaultHex: '#E3DAC8' },
      { zoneId: 'timber', preset: 'timber_wood', defaultHex: '#5B4634' },
    ],
    meshyPromptSummary: 'Normalized 2x3x0.25m half-timbered plaster wall panel.',
  },
  {
    pieceId: 'euro-wall-timber-window-2x3',
    labelDe: 'Fachwerk-Wandmodul (Fensterläden)',
    category: 'wall',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [2.0, 3.0, 0.25],
    footprintUnits: [1, 1, 1],
    pivotRule: 'bottom_center_front_flush',
    uniformScale: false,
    materialPreset: 'civic_mixed',
    lod0MaxTris: 3200,
    lod1MaxTris: 1088,
    sockets: [
      ...wallSockets(3.0),
      { id: 'window', kind: 'opening_frame', position: [0.0, 1.55, 0.0], normal: [0, 0, 1] },
    ],
    materialZones: [
      { zoneId: 'plaster', preset: 'plaster_stone', defaultHex: '#E3DAC8' },
      { zoneId: 'timber', preset: 'timber_wood', defaultHex: '#5B4634' },
    ],
    meshyPromptSummary: 'Normalized 2x3x0.25m half-timbered window wall with shutters.',
  },
  {
    pieceId: 'euro-wall-timber-door-2x3',
    labelDe: 'Fachwerk-Wandmodul (Torbogen-Tür)',
    category: 'wall',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [2.0, 3.0, 0.25],
    footprintUnits: [1, 1, 1],
    pivotRule: 'bottom_center_front_flush',
    uniformScale: false,
    materialPreset: 'civic_mixed',
    lod0MaxTris: 3400,
    lod1MaxTris: 1058,
    sockets: [
      ...wallSockets(3.0),
      { id: 'door', kind: 'opening_frame', position: [0.0, 1.15, 0.0], normal: [0, 0, 1] },
    ],
    materialZones: [
      { zoneId: 'plaster', preset: 'plaster_stone', defaultHex: '#E3DAC8' },
      { zoneId: 'door', preset: 'timber_wood', defaultHex: '#4A3423' },
    ],
    meshyPromptSummary: 'Normalized 2x3x0.25m arched oak door wall panel.',
  },
  {
    pieceId: 'euro-corner-pillar-03x3',
    labelDe: 'Fachwerk-Eckpfeiler (0,3×3 m)',
    category: 'corner_pier',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [0.3, 3.0, 0.3],
    footprintUnits: [1, 1, 1],
    pivotRule: 'bottom_center',
    uniformScale: false,
    materialPreset: 'civic_mixed',
    lod0MaxTris: 1800,
    lod1MaxTris: 805,
    sockets: [
      { id: 'edge_a', kind: 'corner_outer', position: [0.0, 1.5, -0.15], normal: [0, 0, -1] },
      { id: 'edge_b', kind: 'corner_outer', position: [0.15, 1.5, 0.0], normal: [1, 0, 0] },
      { id: 'top', kind: 'wall_top', position: [0.0, 3.0, 0.0], normal: [0, 1, 0] },
      { id: 'bottom', kind: 'wall_bottom', position: [0.0, 0.0, 0.0], normal: [0, -1, 0] },
    ],
    materialZones: [
      { zoneId: 'timber', preset: 'timber_wood', defaultHex: '#5B4634' },
      { zoneId: 'stone_base', preset: 'plaster_stone', defaultHex: '#9A968F' },
    ],
    meshyPromptSummary: 'Normalized 0.3x3x0.3m timber corner post with ashlar base.',
  },
  {
    pieceId: 'euro-roof-slope-2x2',
    labelDe: 'Biberschwanz-Dachmodul (2×2 m)',
    category: 'roof_gable',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [2.0, 2.0, 2.0],
    footprintUnits: [1, 1, 1],
    pivotRule: 'bottom_center',
    uniformScale: false,
    materialPreset: 'brick_masonry',
    lod0MaxTris: 2800,
    lod1MaxTris: 1241,
    sockets: [
      { id: 'eave', kind: 'roof_eave', position: [0.0, 0.0, 1.0], normal: [0, -1, 0] },
      { id: 'ridge', kind: 'roof_ridge', position: [0.0, 2.0, -1.0], normal: [0, 1, 0] },
      { id: 'left', kind: 'wall_left', position: [-1.0, 1.0, 0.0], normal: [-1, 0, 0] },
      { id: 'right', kind: 'wall_right', position: [1.0, 1.0, 0.0], normal: [1, 0, 0] },
    ],
    materialZones: [{ zoneId: 'tiles', preset: 'brick_masonry', defaultHex: '#A65B3F' }],
    meshyPromptSummary: 'Normalized 2x2x2m clay beaver-tail roof slope segment.',
  },
  {
    pieceId: 'euro-gable-timber-4x2',
    labelDe: 'Fachwerk-Giebelmodul (4×2 m)',
    category: 'roof_gable',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [4.0, 2.0, 0.25],
    footprintUnits: [2, 1, 1],
    pivotRule: 'bottom_center_front_flush',
    uniformScale: false,
    materialPreset: 'civic_mixed',
    lod0MaxTris: 3200,
    lod1MaxTris: 1085,
    sockets: [
      { id: 'bottom', kind: 'wall_bottom', position: [0.0, 0.0, 0.0], normal: [0, -1, 0] },
      { id: 'ridge', kind: 'roof_ridge', position: [0.0, 2.0, -0.125], normal: [0, 1, 0] },
    ],
    materialZones: [
      { zoneId: 'plaster', preset: 'plaster_stone', defaultHex: '#E3DAC8' },
      { zoneId: 'timber', preset: 'timber_wood', defaultHex: '#5B4634' },
    ],
    meshyPromptSummary: 'Normalized 4x2x0.25m half-timbered gable triangle with attic window.',
  },
  {
    pieceId: 'euro-staircase-wood-2x3',
    labelDe: 'Holztreppe (2×3×3 m)',
    category: 'floor_stair',
    meshyTier: 'hero',
    proceduralAlternativeEligible: false,
    nominalSizeM: [2.0, 3.0, 3.0],
    footprintUnits: [1, 1, 2],
    pivotRule: 'bottom_center',
    uniformScale: false,
    materialPreset: 'timber_wood',
    lod0MaxTris: 3400,
    lod1MaxTris: 1444,
    sockets: [
      { id: 'bottom_step', kind: 'stair_connect', position: [0.0, 0.0, 1.5], normal: [0, 0, 1] },
      { id: 'top_landing', kind: 'stair_connect', position: [0.0, 3.0, -1.5], normal: [0, 0, -1] },
    ],
    materialZones: [{ zoneId: 'timber', preset: 'timber_wood', defaultHex: '#6A4E37' }],
    meshyPromptSummary: 'Normalized 2x3x3m straight oak staircase with balustrades.',
  },
];

function buildPerimeterPlinth(prefix: string, widthCells: number, depthCells: number): BbbPlacedPieceV1[] {
  const widthM = widthCells * 2;
  const depthM = depthCells * 2;
  const pieces: BbbPlacedPieceV1[] = [];
  for (let i = 0; i < widthCells; i += 1) {
    const x = i * 2 + 1;
    pieces.push({
      instanceId: `${prefix}-p-s-${i}`,
      pieceId: 'euro-plinth-2x1',
      position: [x, 0, depthM],
      rotationYDeg: 0,
    });
    pieces.push({
      instanceId: `${prefix}-p-n-${i}`,
      pieceId: 'euro-plinth-2x1',
      position: [x, 0, 0],
      rotationYDeg: 180,
    });
  }
  // Sub-millimeter depth inset prevents coplanar Z-fighting at perpendicular plinth corners.
  for (let j = 0; j < depthCells; j += 1) {
    const z = j * 2 + 1;
    pieces.push({
      instanceId: `${prefix}-p-e-${j}`,
      pieceId: 'euro-plinth-2x1',
      position: [widthM, 0, z],
      rotationYDeg: 90,
      scale: [0.9995, 1, 0.998],
    });
    pieces.push({
      instanceId: `${prefix}-p-w-${j}`,
      pieceId: 'euro-plinth-2x1',
      position: [0, 0, z],
      rotationYDeg: -90,
      scale: [0.9995, 1, 0.998],
    });
  }
  return pieces;
}

function buildCornerPillars(prefix: string, widthM: number, depthM: number, y: number): BbbPlacedPieceV1[] {
  const inset = 0.125;
  return [
    { instanceId: `${prefix}-c-nw`, pieceId: 'euro-corner-pillar-03x3', position: [inset, y, inset], rotationYDeg: 0 },
    { instanceId: `${prefix}-c-ne`, pieceId: 'euro-corner-pillar-03x3', position: [widthM - inset, y, inset], rotationYDeg: 90 },
    { instanceId: `${prefix}-c-se`, pieceId: 'euro-corner-pillar-03x3', position: [widthM - inset, y, depthM - inset], rotationYDeg: 180 },
    { instanceId: `${prefix}-c-sw`, pieceId: 'euro-corner-pillar-03x3', position: [inset, y, depthM - inset], rotationYDeg: -90 },
  ];
}

function buildWallRing(
  prefix: string,
  y: number,
  south: readonly BbbEuroPilotPieceId[],
  north: readonly BbbEuroPilotPieceId[],
  east: readonly BbbEuroPilotPieceId[],
  west: readonly BbbEuroPilotPieceId[],
): BbbPlacedPieceV1[] {
  const widthM = south.length * 2;
  const depthM = east.length * 2;
  const pieces: BbbPlacedPieceV1[] = [];
  south.forEach((pieceId, i) => {
    const id = `${prefix}-s-${i}`;
    pieces.push({
      instanceId: id,
      pieceId,
      position: [i * 2 + 1, y, depthM],
      rotationYDeg: 0,
      ...(i < south.length - 1
        ? { socketBindings: [{ sourceSocketId: 'right', targetInstanceId: `${prefix}-s-${i + 1}`, targetSocketId: 'left' }] }
        : {}),
    });
  });
  north.forEach((pieceId, i) => {
    const id = `${prefix}-n-${i}`;
    pieces.push({
      instanceId: id,
      pieceId,
      position: [i * 2 + 1, y, 0],
      rotationYDeg: 180,
      ...(i < north.length - 1
        ? { socketBindings: [{ sourceSocketId: 'left', targetInstanceId: `${prefix}-n-${i + 1}`, targetSocketId: 'right' }] }
        : {}),
    });
  });
  east.forEach((pieceId, j) => {
    pieces.push({ instanceId: `${prefix}-e-${j}`, pieceId, position: [widthM, y, j * 2 + 1], rotationYDeg: 90 });
  });
  west.forEach((pieceId, j) => {
    pieces.push({ instanceId: `${prefix}-w-${j}`, pieceId, position: [0, y, j * 2 + 1], rotationYDeg: -90 });
  });
  pieces.push(...buildCornerPillars(prefix, widthM, depthM, y));
  return pieces;
}

function buildGableRoof(prefix: string, widthM: number, depthCells: number, eaveY: number): BbbPlacedPieceV1[] {
  const depthM = depthCells * 2;
  const pieces: BbbPlacedPieceV1[] = [
    { instanceId: `${prefix}-g-s`, pieceId: 'euro-gable-timber-4x2', position: [widthM / 2, eaveY, depthM], rotationYDeg: 0 },
    { instanceId: `${prefix}-g-n`, pieceId: 'euro-gable-timber-4x2', position: [widthM / 2, eaveY, 0], rotationYDeg: 180 },
  ];
  for (let j = 0; j < depthCells; j += 1) {
    const z = j * 2 + 1;
    pieces.push({ instanceId: `${prefix}-r-w-${j}`, pieceId: 'euro-roof-slope-2x2', position: [1, eaveY, z], rotationYDeg: -90 });
    pieces.push({ instanceId: `${prefix}-r-e-${j}`, pieceId: 'euro-roof-slope-2x2', position: [3, eaveY, z], rotationYDeg: 90 });
  }
  return pieces;
}

const TOWNHOUSE_STORIES: readonly BbbBuildingStoryV1[] = [
  {
    level: -1,
    label: 'Sockel',
    heightM: 1.0,
    cutawayGroupId: 'story--1',
    rooms: [{ id: 'th-cellar', label: 'Kellersockel', kind: 'cellar', x: 0.3, z: 0.3, w: 3.4, d: 5.4, connectedRoomIds: ['th-hall'] }],
    pieces: buildPerimeterPlinth('th', 2, 3),
    floorPlan2d: { boundsM: [4, 6], wallThicknessM: 0.3, walkableAreaM2: 18.36, doors: [] },
  },
  {
    level: 0,
    label: 'EG',
    heightM: 3.0,
    cutawayGroupId: 'story-0',
    rooms: [
      { id: 'th-hall', label: 'Diele & Stube', kind: 'hall', x: 0.25, z: 0.25, w: 3.5, d: 5.5, connectedRoomIds: ['th-cellar', 'th-upper'] },
    ],
    pieces: [
      ...buildWallRing(
        'th-l0',
        1.0,
        ['euro-wall-timber-door-2x3', 'euro-wall-timber-window-2x3'],
        ['euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
        ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
        ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3'],
      ),
      {
        instanceId: 'th-l0-stair',
        pieceId: 'euro-staircase-wood-2x3',
        position: [2.0, 1.0, 2.75],
        rotationYDeg: 0,
      },
    ],
    floorPlan2d: {
      boundsM: [4, 6],
      wallThicknessM: 0.25,
      walkableAreaM2: 19.25,
      doors: [{ id: 'th-door-main', position: [1, 6], rotationDeg: 0, widthM: 1.0 }],
    },
  },
  {
    level: 1,
    label: '1. OG',
    heightM: 3.0,
    cutawayGroupId: 'story-1',
    rooms: [{ id: 'th-upper', label: 'Wohnstube', kind: 'chamber', x: 0.25, z: 0.25, w: 3.5, d: 5.5, connectedRoomIds: ['th-hall'] }],
    pieces: buildWallRing(
      'th-l1',
      4.0,
      ['euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3'],
      ['euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
      ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
      ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3'],
    ),
    floorPlan2d: { boundsM: [4, 6], wallThicknessM: 0.25, walkableAreaM2: 19.25, doors: [] },
  },
];

export const DORNELL_PILOT_TOWNHOUSE_V1: BuildingBlueprintV1 = {
  schemaVersion: BBB_BUILDING_SCHEMA_VERSION,
  id: 'bbb-dornell-pilot-townhouse-v1',
  name: 'Dornell Fachwerk-Bürgerhaus (Pilot)',
  styleKitId: BBB_EURO_PILOT_KIT_ID,
  archetype: 'townhouse',
  referenceMeshyAssetId: 'euro-karree-straight-v1',
  grid: BBB_GRID_CONTRACT_V1,
  footprint: { widthCells: 2, depthCells: 3 },
  stories: TOWNHOUSE_STORIES,
  roof: {
    style: 'gable',
    ridgeAxis: 'z',
    eaveHeightM: 7.0,
    peakHeightM: 9.0,
    pieces: buildGableRoof('th', 4, 3, 7.0),
  },
  navigation: {
    walkable: true,
    hasBasement: true,
    entryPoints: [{ id: 'main', storyLevel: 0, position: [1.0, 1.0, 6.0], label: 'Haupteingang' }],
    stairLinks: [{ fromLevel: 0, toLevel: 1, pieceInstanceId: 'th-l0-stair' }],
  },
  provenance: {
    source: 'meshy-rebuild',
    notes: 'Wave 1 8-piece Euro-Pilot rebuild of euro-karree-straight-v1 (4x6x9 m).',
  },
};

const WAREHOUSE_STORIES: readonly BbbBuildingStoryV1[] = [
  {
    level: -1,
    label: 'Sockel',
    heightM: 1.0,
    cutawayGroupId: 'story--1',
    rooms: [{ id: 'wh-cellar', label: 'Lagersockel', kind: 'cellar', x: 0.3, z: 0.3, w: 3.4, d: 7.4, connectedRoomIds: ['wh-eg'] }],
    pieces: buildPerimeterPlinth('wh', 2, 4),
    floorPlan2d: { boundsM: [4, 8], wallThicknessM: 0.3, walkableAreaM2: 25.16, doors: [] },
  },
  {
    level: 0,
    label: 'EG',
    heightM: 3.0,
    cutawayGroupId: 'story-0',
    rooms: [{ id: 'wh-eg', label: 'Kontor & Ladetor', kind: 'warehouse_bay', x: 0.25, z: 0.25, w: 3.5, d: 7.5, connectedRoomIds: ['wh-cellar', 'wh-og1'] }],
    pieces: [
      ...buildWallRing(
        'wh-l0',
        1.0,
        ['euro-wall-timber-door-2x3', 'euro-wall-timber-window-2x3'],
        ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3'],
        ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
        ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
      ),
      { instanceId: 'wh-l0-stair', pieceId: 'euro-staircase-wood-2x3', position: [2.0, 1.0, 3.0], rotationYDeg: 0 },
    ],
    floorPlan2d: {
      boundsM: [4, 8],
      wallThicknessM: 0.25,
      walkableAreaM2: 26.25,
      doors: [{ id: 'wh-door-main', position: [1, 8], rotationDeg: 0, widthM: 1.0 }],
    },
  },
  {
    level: 1,
    label: '1. OG',
    heightM: 3.0,
    cutawayGroupId: 'story-1',
    rooms: [{ id: 'wh-og1', label: 'Lagerboden 1', kind: 'warehouse_bay', x: 0.25, z: 0.25, w: 3.5, d: 7.5, connectedRoomIds: ['wh-eg', 'wh-og2'] }],
    pieces: [
      ...buildWallRing(
        'wh-l1',
        4.0,
        ['euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3'],
        ['euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
        ['euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
        ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3'],
      ),
      { instanceId: 'wh-l1-stair', pieceId: 'euro-staircase-wood-2x3', position: [2.0, 4.0, 5.0], rotationYDeg: 180 },
    ],
    floorPlan2d: { boundsM: [4, 8], wallThicknessM: 0.25, walkableAreaM2: 26.25, doors: [] },
  },
  {
    level: 2,
    label: '2. OG',
    heightM: 3.0,
    cutawayGroupId: 'story-2',
    rooms: [{ id: 'wh-og2', label: 'Lagerboden 2', kind: 'warehouse_bay', x: 0.25, z: 0.25, w: 3.5, d: 7.5, connectedRoomIds: ['wh-og1'] }],
    pieces: buildWallRing(
      'wh-l2',
      7.0,
      ['euro-wall-timber-window-2x3', 'euro-wall-timber-window-2x3'],
      ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3'],
      ['euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3'],
      ['euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3', 'euro-wall-timber-window-2x3', 'euro-wall-timber-solid-2x3'],
    ),
    floorPlan2d: { boundsM: [4, 8], wallThicknessM: 0.25, walkableAreaM2: 26.25, doors: [] },
  },
];

export const DORNELL_PILOT_CANAL_WAREHOUSE_V1: BuildingBlueprintV1 = {
  schemaVersion: BBB_BUILDING_SCHEMA_VERSION,
  id: 'bbb-dornell-pilot-warehouse-v1',
  name: 'Dornell Grachten-Speicherhaus (Pilot)',
  styleKitId: BBB_EURO_PILOT_KIT_ID,
  archetype: 'warehouse',
  referenceMeshyAssetId: 'euro-canal-brick-v1',
  grid: BBB_GRID_CONTRACT_V1,
  footprint: { widthCells: 2, depthCells: 4 },
  stories: WAREHOUSE_STORIES,
  roof: {
    style: 'gable',
    ridgeAxis: 'z',
    eaveHeightM: 10.0,
    peakHeightM: 12.0,
    pieces: buildGableRoof('wh', 4, 4, 10.0),
  },
  navigation: {
    walkable: true,
    hasBasement: true,
    entryPoints: [{ id: 'main', storyLevel: 0, position: [1.0, 1.0, 8.0], label: 'Ladetür' }],
    stairLinks: [
      { fromLevel: 0, toLevel: 1, pieceInstanceId: 'wh-l0-stair' },
      { fromLevel: 1, toLevel: 2, pieceInstanceId: 'wh-l1-stair' },
    ],
  },
  provenance: {
    source: 'meshy-rebuild',
    notes: 'Wave 1 8-piece Euro-Pilot rebuild of euro-canal-brick-v1 (4x8x12 m).',
  },
};

export const BBB_WAVE1_PILOT_BUILDINGS: readonly BuildingBlueprintV1[] = [
  DORNELL_PILOT_TOWNHOUSE_V1,
  DORNELL_PILOT_CANAL_WAREHOUSE_V1,
];
