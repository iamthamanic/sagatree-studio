/**
 * CityBlueprintV1 — World-agnostic city blueprint domain contracts.
 * Location: src/domains/world/city-blueprint/types.ts
 *
 * Pure domain module: no React, Three.js, DOM, HTTP, or Host SDK imports.
 */

export type CityBlueprintPoint2D = readonly [number, number];

export type CityBlueprintSizeTier = 'large' | 'medium' | 'small';

export type CityBlueprintLotRole = 'residential' | 'market' | 'civic' | string;

export type CityBlueprintLandmarkRole =
  | 'landmark'
  | 'market'
  | 'harbor'
  | 'civic'
  | 'secret'
  | string;

export type CityBlueprintLandmarkShape = 'dome' | 'spire' | 'rect' | string;

export type CityBlueprintStreetKind =
  | 'boulevard'
  | 'avenue'
  | 'canal_street'
  | 'alley'
  | string;

export type CityBlueprintBounds = {
  width: number;
  height: number;
  unit: string;
  scaleHint?: string;
};

export type CityBlueprintWorldScaleHint = {
  worldMultiplier: number;
  recommendedWorldMode: string;
  cityDiameterKm?: number;
};

export type CityBlueprintPalette = {
  res: string;
  civic: string;
  market: string;
  west?: string;
  lm: string;
  park: string;
  [key: string]: string | undefined;
};

export type CityBlueprintOsmMeta = {
  source?: string;
  osmDir?: string;
  realKeys?: string[];
  center?: { lat: number; lon: number };
  note?: string;
  attribution?: string;
  [key: string]: unknown;
};

export type CityBlueprintWaterIsland = {
  id?: string;
  name?: string;
  points: CityBlueprintPoint2D[];
};

export type CityBlueprintLake = {
  id: string;
  name?: string;
  points: CityBlueprintPoint2D[];
  islands?: CityBlueprintWaterIsland[];
};

export type CityBlueprintCanal = {
  id: string;
  name: string;
  kind?: string;
  width: number;
  points: CityBlueprintPoint2D[];
};

export type CityBlueprintWater = {
  lakes: CityBlueprintLake[];
  canals: CityBlueprintCanal[];
};

export type CityBlueprintPark = {
  id: string;
  name?: string;
  kind?: string;
  points: CityBlueprintPoint2D[];
};

export type CityBlueprintCliff = {
  id: string;
  name?: string;
  points: CityBlueprintPoint2D[];
};

export type CityBlueprintPlaza = {
  id: string;
  name?: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
};

export type CityBlueprintWallGate = {
  id?: string;
  name?: string;
  x: number;
  y: number;
  rot?: number;
};

export type CityBlueprintWall = {
  id: string;
  name?: string;
  points: CityBlueprintPoint2D[];
  gates?: CityBlueprintWallGate[];
  towers?: CityBlueprintPoint2D[];
};

export type CityBlueprintBridge = {
  id: string;
  name?: string;
  x: number;
  y: number;
  len: number;
  width: number;
  rot: number;
};

export type CityBlueprintStreet = {
  id: string;
  name: string;
  kind: CityBlueprintStreetKind;
  width: number;
  source?: string;
  points: CityBlueprintPoint2D[];
};

export type CityBlueprintDistrict = {
  id: string;
  name: string;
  x: number;
  y: number;
  style?: string;
};

export type CityBlueprintLandmark = {
  id: string;
  pin: number;
  name: string;
  role: CityBlueprintLandmarkRole;
  district: string;
  x: number;
  y: number;
  w: number;
  d: number;
  rot: number;
  glb?: string;
  gmOnly: boolean;
  note: string;
  shape?: CityBlueprintLandmarkShape;
  manual?: boolean;
};

export type CityBlueprintLot = {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
  rot: number;
  role: CityBlueprintLotRole;
  styleZone?: string;
  district: string;
  glb?: string;
  floors: number;
  manual?: boolean;
  gmOnly?: boolean;
  name?: string;
  note?: string;
};

export type CityBlueprintLotTables = {
  roles: string[];
  styleZones: string[];
  districts: string[];
  glbs: string[];
  scale: number;
};

export type CityBlueprintLotCompactExtra = {
  id?: string;
  name?: string;
  note?: string;
  x?: number;
  y?: number;
  w?: number;
  d?: number;
  rot?: number;
  roleIdx?: number;
  styleIdx?: number;
  distIdx?: number;
  glbIdx?: number;
  floors?: number;
};

export type CityBlueprintLotCompactTuple =
  | readonly [number, number, number, number, number, number]
  | readonly [number, number, number, number, number, number, CityBlueprintLotCompactExtra];

export type CityBlueprintBase = {
  schemaVersion: 'CityBlueprintV1';
  blueprintEngine?: string;
  isCapital?: boolean;
  isPilot6040?: boolean;
  sizeMultiplier?: number;
  worldScaleHint?: CityBlueprintWorldScaleHint;
  id: string;
  number?: number;
  slug: string;
  realmSlug?: string;
  name: string;
  realm?: string;
  sizeTier: CityBlueprintSizeTier;
  geoType?: string;
  biome?: string;
  factions?: string;
  architecture?: string;
  subTowns?: string[];
  regionPois?: string[];
  presetId?: string;
  presetLabel?: string;
  reusableAsPreset?: boolean;
  originWorld?: string;
  inspiration?: string;
  inspirationShort?: string;
  tagline?: string;
  culture?: string;
  palette: CityBlueprintPalette;
  zonePalettes?: Record<string, string>;
  referenceImage?: string;
  bounds: CityBlueprintBounds;
  osm?: CityBlueprintOsmMeta;
  water: CityBlueprintWater;
  parks: CityBlueprintPark[];
  cliffs: CityBlueprintCliff[];
  plazas: CityBlueprintPlaza[];
  walls: CityBlueprintWall[];
  bridges: CityBlueprintBridge[];
  streets: CityBlueprintStreet[];
  districts: CityBlueprintDistrict[];
  landmarks: CityBlueprintLandmark[];
};

export type CityBlueprintV1 = CityBlueprintBase & {
  lots: CityBlueprintLot[];
  lotTables?: undefined;
  lotsCompact?: undefined;
};

export type CityBlueprintCompactV1 = CityBlueprintBase & {
  lots?: undefined;
  lotTables: CityBlueprintLotTables;
  lotsCompact: CityBlueprintLotCompactTuple[];
};

export type CityBlueprintWireV1 = CityBlueprintV1 | CityBlueprintCompactV1;

export type CityBlueprintIndexStats = {
  streets: number;
  canals?: number;
  lots: number;
  landmarks: number;
  gmOnly: number;
};

export type CityBlueprintSettlementIndexEntry = {
  slug: string;
  name: string;
  realm: string;
  realmSlug: string;
  tier: 'medium' | 'small';
  realCity?: string;
  realCountry?: string;
  inspiration?: string;
  inspirationShort?: string;
  roleNote?: string;
  osmLive?: boolean;
  file: string;
  stats: CityBlueprintIndexStats;
  referenceImage?: string;
};

export type CityBlueprintCapitalIndexEntry = {
  number: number;
  slug: string;
  name: string;
  realm: string;
  inspiration?: string;
  inspirationShort?: string;
  presetLabel?: string;
  archetype?: string;
  osmLive?: boolean;
  osmSource?: string;
  referenceImage?: string;
  file: string;
  sizeKb?: number;
  stats: CityBlueprintIndexStats;
  topLandmarks?: string[];
  isPilot6040?: boolean;
  sizeMultiplier?: number;
  settlements?: CityBlueprintSettlementIndexEntry[];
};

export type CityBlueprintCatalogIndex = {
  schemaVersion: 'CityBlueprintV1';
  originWorld?: string;
  totalCities: number;
  osmLiveCities?: number;
  pilots6040?: number;
  all23Upgraded6040?: boolean;
  totalSettlements?: number;
  totalPlaces?: number;
  cities: CityBlueprintCapitalIndexEntry[];
};

export type CityBlueprintSettlementsCatalogIndex = {
  schemaVersion: 'CityBlueprintV1';
  total: number;
  osmLive?: number;
  totalLots?: number;
  settlements: CityBlueprintSettlementIndexEntry[];
};

export type CityBlueprintViewerOptions = {
  isPlayerView: boolean;
};

export type CityBlueprintSnapResult = {
  x: number;
  y: number;
  snappedX: number;
  snappedY: number;
  angleDeg: number;
  distance: number;
  streetId: string | null;
  streetName: string;
  streetWidth: number;
  district: string;
};

export type AddManualLotInput = {
  x: number;
  y: number;
  w?: number;
  d?: number;
  rot?: number;
  role?: CityBlueprintLotRole;
  styleZone?: string;
  district?: string;
  glb?: string;
  floors?: number;
  gmOnly?: boolean;
  name?: string;
  note?: string;
  snapPosition?: boolean;
  snapMaxDistance?: number;
};

export type AddManualLandmarkInput = {
  x: number;
  y: number;
  name: string;
  note?: string;
  role?: CityBlueprintLandmarkRole;
  shape?: CityBlueprintLandmarkShape;
  district?: string;
  w?: number;
  d?: number;
  rot?: number;
  glb?: string;
  gmOnly?: boolean;
};

export type CloneCityBlueprintPresetInput = {
  id: string;
  slug: string;
  name: string;
  originWorld: string;
  realm?: string;
  tagline?: string;
  palette?: CityBlueprintPalette;
  isCapital?: boolean;
};

export type GenerateCustomCityBlueprintInput = {
  name: string;
  slug?: string;
  id?: string;
  originWorld: string;
  realm?: string;
  sizeTier?: CityBlueprintSizeTier;
  seed?: number | string;
  hasWater?: boolean;
  hasWalls?: boolean;
  includeSecretPin?: boolean;
  culture?: string;
  tagline?: string;
  palette?: CityBlueprintPalette;
};
