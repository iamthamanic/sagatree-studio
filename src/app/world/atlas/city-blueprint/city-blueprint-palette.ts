/**
 * city-blueprint-palette — Shared visual palettes, layer flags & edit mode types
 * for the Canvas2D CityBlueprintV1 renderer and SVG handout exporter.
 * Location: src/app/world/atlas/city-blueprint/city-blueprint-palette.ts
 */

export type CityBlueprintMapTheme = 'parchment' | 'dark';

export type CityBlueprintEditMode = 'inspect' | 'house' | 'landmark';

export type CityBlueprintLayerFlags = {
  readonly labels: boolean;
  readonly streets: boolean;
  readonly water: boolean;
  readonly lots: boolean;
  readonly walls: boolean;
  readonly parks: boolean;
  readonly districts: boolean;
};

export const DEFAULT_CITY_BLUEPRINT_LAYERS: CityBlueprintLayerFlags = {
  labels: true,
  streets: true,
  water: true,
  lots: true,
  walls: true,
  parks: true,
  districts: true,
};

export type CityBlueprintThemePalette = {
  readonly bg: string;
  readonly outerBg: string;
  readonly water: string;
  readonly waterEdge: string;
  readonly island: string;
  readonly cliff: string;
  readonly cliffStroke: string;
  readonly parkFill: string;
  readonly parkStroke: string;
  readonly plaza: string;
  readonly plazaStroke: string;
  readonly streetBlvd: string;
  readonly streetMajor: string;
  readonly streetMinor: string;
  readonly streetCasing: string;
  readonly wall: string;
  readonly bridge: string;
  readonly bridgeStroke: string;
  readonly lotStroke: string;
  readonly lotRidge: string;
  readonly landmarkStroke: string;
  readonly districtText: string;
  readonly waterText: string;
  readonly labelBg: string;
  readonly labelBorder: string;
  readonly labelText: string;
  readonly pinBg: string;
  readonly pinSecret: string;
  readonly pinManual: string;
  readonly frame: string;
  readonly compass: string;
};

export const CITY_BLUEPRINT_PALETTES: Readonly<Record<CityBlueprintMapTheme, CityBlueprintThemePalette>> = {
  parchment: {
    bg: '#EDE2C9',
    outerBg: '#E0D3B5',
    water: '#7FAEC4',
    waterEdge: '#4A7287',
    island: '#E6D9BA',
    cliff: '#8C8375',
    cliffStroke: '#4F483E',
    parkFill: '#B9C89A',
    parkStroke: '#7E8F60',
    plaza: '#E3D4B2',
    plazaStroke: '#9A845C',
    streetBlvd: '#D7C39A',
    streetMajor: '#DECFA9',
    streetMinor: '#E8DEC5',
    streetCasing: '#867252',
    wall: '#4A3F32',
    bridge: '#B69C72',
    bridgeStroke: '#4E3E2A',
    lotStroke: '#4A3828',
    lotRidge: '#6E5238',
    landmarkStroke: '#2F1410',
    districtText: '#473723',
    waterText: '#1E4559',
    labelBg: 'rgba(250, 244, 228, 0.94)',
    labelBorder: '#7B6749',
    labelText: '#2B2014',
    pinBg: '#097D92',
    pinSecret: '#B83531',
    pinManual: '#C48828',
    frame: '#5C4B36',
    compass: '#4A3B28',
  },
  dark: {
    bg: '#0A1019',
    outerBg: '#050910',
    water: '#122B3B',
    waterEdge: '#27647D',
    island: '#162231',
    cliff: '#272F3C',
    cliffStroke: '#4B586B',
    parkFill: '#12241E',
    parkStroke: '#24473A',
    plaza: '#131C2B',
    plazaStroke: '#2F435E',
    streetBlvd: '#213047',
    streetMajor: '#182436',
    streetMinor: '#131C2B',
    streetCasing: '#3A4E6B',
    wall: '#94A3B8',
    bridge: '#2A3A52',
    bridgeStroke: '#8EA4C2',
    lotStroke: '#526D8C',
    lotRidge: '#8AA5C4',
    landmarkStroke: '#67E8F9',
    districtText: '#9EB2CC',
    waterText: '#67B7D1',
    labelBg: 'rgba(6, 11, 20, 0.92)',
    labelBorder: '#2D435F',
    labelText: '#E8EDF5',
    pinBg: '#097D92',
    pinSecret: '#D44E4A',
    pinManual: '#DBA038',
    frame: '#223147',
    compass: '#9EB2CC',
  },
};

export const CITY_BLUEPRINT_ZONE_DARK_COLORS: Readonly<Record<string, string>> = {
  'amsterdam-west': '#3E2625',
  'berlin-center': '#263345',
  'mosaic-oldtown': '#1E3A57',
  'eixample-plateau': '#2A3342',
  'speicher-brick': '#472522',
  'mudbrick-palace': '#3E3121',
  'left-polish': '#422723',
  'right-baghdad': '#3D3122',
  'citadel-black': '#22252E',
  'ash-slums': '#2E2C30',
};
