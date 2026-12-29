/**
 * terra-cona-asset-metadata — Physical building dimensions, archetypes, roof styles &
 * deterministic floor-count derivation for all 74 Terra Cona assets (54 Meshy + 20 CC0-1.0 Blender).
 * Location: src/domains/world/terra-cona/terra-cona-asset-metadata.ts
 *
 * Pure domain — no React / Three.js / Host SDKs / Math.random / Date.now.
 */

import { TERRA_CONA_REGIONAL_KIT_META } from './terra-cona-regional-kit-catalog';

export type TerraConaBuildingArchetype =
  | 'tavern'
  | 'smithy'
  | 'temple_cathedral'
  | 'townhouse'
  | 'canal_house'
  | 'warehouse'
  | 'market_hall'
  | 'palace_civic'
  | 'fortress_gate'
  | 'cottage'
  | 'tower'
  | 'manor'
  | 'academy_guild'
  | 'harbor_infra';

export type TerraConaRoofStyle =
  | 'gable'
  | 'hip'
  | 'dome'
  | 'spire'
  | 'flat_terrace'
  | 'pagoda'
  | 'thatch_felt'
  | 'stepped'
  | 'open_infra';

export type TerraConaAssetPhysicalMeta = {
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  readonly archetype: TerraConaBuildingArchetype;
  readonly roofStyle: TerraConaRoofStyle;
  readonly defaultBasement: boolean;
};

function m(
  widthM: number,
  depthM: number,
  heightM: number,
  archetype: TerraConaBuildingArchetype,
  roofStyle: TerraConaRoofStyle,
  defaultBasement: boolean,
): TerraConaAssetPhysicalMeta {
  return { widthM, depthM, heightM, archetype, roofStyle, defaultBasement };
}

/**
 * Real-world architectural proportions for the 54 Meshopt GLBs (merged with 20 CC0-1.0 Blender regional modules).
 * Used for deterministic interior floor counts, footprint sizing, and Slice 3/4 UX labels.
 */
export const TERRA_CONA_ASSET_PHYSICAL_META: Readonly<Record<string, TerraConaAssetPhysicalMeta>> = {
  // Wave 1 — Europe, Mediterranean & Desert
  'desert-windtower-house-v1': m(10, 12, 11.5, 'townhouse', 'flat_terrace', true),
  'euro-canal-brick-v1': m(9, 14, 12.5, 'canal_house', 'gable', true),
  'euro-canal-brick-v2': m(10, 15, 13.5, 'warehouse', 'gable', true),
  'euro-cathedral-dome-v1': m(26, 36, 26.0, 'temple_cathedral', 'dome', true),
  'euro-cathedral-gothic-v1': m(28, 44, 32.0, 'temple_cathedral', 'spire', true),
  'euro-karree-corner-90': m(14, 14, 12.8, 'townhouse', 'hip', true),
  'euro-karree-corner-chamfer': m(15, 15, 13.2, 'townhouse', 'hip', true),
  'euro-karree-haussmann-v1': m(14, 11, 13.0, 'townhouse', 'hip', true),
  'euro-karree-straight-v1': m(13, 10, 11.2, 'townhouse', 'gable', true),
  'euro-karree-straight-v2': m(13, 11, 11.8, 'manor', 'hip', true),
  'euro-rathaus-bavaria-v1': m(24, 18, 19.5, 'palace_civic', 'gable', true),
  'euro-triumph-gate-v1': m(20, 9, 16.5, 'fortress_gate', 'flat_terrace', false),
  'infra-city-bridge-arch': m(28, 8, 6.5, 'harbor_infra', 'open_infra', false),
  'infra-quay-wall-stone': m(20, 6, 4.5, 'harbor_infra', 'open_infra', false),
  'medit-amphitheater-v1': m(38, 32, 14.0, 'palace_civic', 'open_infra', true),
  'medit-aqueduct-segment': m(26, 4, 13.0, 'harbor_infra', 'open_infra', false),

  // Wave 2A — Japan & Steppe/Slavic
  'p2-jp-castle-keep': m(18, 18, 24.0, 'fortress_gate', 'pagoda', true),
  'p2-jp-harbor-pier': m(22, 6, 4.0, 'harbor_infra', 'open_infra', false),
  'p2-jp-machiya-corner': m(10, 10, 7.6, 'townhouse', 'gable', false),
  'p2-jp-machiya-narrow': m(7, 12, 7.2, 'townhouse', 'gable', false),
  'p2-jp-pagoda-tall': m(10, 10, 22.0, 'tower', 'pagoda', false),
  'p2-jp-teahouse-courtyard': m(13, 12, 7.5, 'tavern', 'hip', false),
  'p2-jp-torii-grand': m(12, 4, 10.5, 'harbor_infra', 'pagoda', false),
  'p3-st-boyar-manor': m(16, 13, 11.4, 'manor', 'hip', true),
  'p3-st-caravan-pavilion': m(12, 9, 5.2, 'market_hall', 'thatch_felt', false),
  'p3-st-citadel-domes': m(22, 22, 24.5, 'temple_cathedral', 'dome', true),
  'p3-st-fortress-gate': m(18, 10, 15.0, 'fortress_gate', 'gable', true),
  'p3-st-izba-small': m(7, 6, 4.2, 'cottage', 'gable', false),
  'p3-st-izba-two-story': m(9, 8, 7.8, 'tavern', 'gable', true),
  'p3-st-steppe-yurt-grand': m(9, 9, 4.5, 'cottage', 'thatch_felt', false),

  // Wave 2B — LatAm & West Africa / Desert
  'p4-la-colonial-house-ochre': m(12, 10, 8.6, 'townhouse', 'hip', true),
  'p4-la-colonial-house-teal': m(12, 11, 9.2, 'manor', 'hip', true),
  'p4-la-colonial-house-terracotta': m(13, 10, 8.8, 'tavern', 'hip', false),
  'p4-la-hill-citadel': m(24, 20, 16.5, 'fortress_gate', 'flat_terrace', true),
  'p4-la-hillside-house-a': m(10, 9, 7.4, 'townhouse', 'gable', false),
  'p4-la-hillside-house-b': m(13, 10, 9.6, 'manor', 'hip', false),
  'p4-la-lagoon-causeway': m(26, 7, 3.8, 'harbor_infra', 'open_infra', false),
  'p4-la-plaza-church': m(16, 24, 18.0, 'temple_cathedral', 'gable', true),
  'p4-la-stepped-pyramid': m(28, 28, 20.5, 'temple_cathedral', 'stepped', true),
  'p5-af-adobe-palace': m(22, 20, 16.0, 'palace_civic', 'flat_terrace', true),
  'p5-af-compound-wide': m(16, 13, 7.4, 'manor', 'flat_terrace', false),
  'p5-af-market-terrace': m(14, 10, 7.0, 'market_hall', 'flat_terrace', false),
  'p5-af-tower-house-a': m(8, 8, 12.6, 'tower', 'flat_terrace', false),
  'p5-af-tower-house-b': m(11, 10, 9.2, 'townhouse', 'flat_terrace', false),
  'p5-af-tropical-pier': m(22, 8, 5.2, 'harbor_infra', 'thatch_felt', false),

  // Wave 2C — Iconic Landmarks & Orkland
  'p7-lm-dornell-gate': m(24, 10, 18.0, 'fortress_gate', 'flat_terrace', false),
  'p7-lm-elven-spire': m(16, 16, 30.0, 'tower', 'spire', true),
  'p7-lm-gaudi-cathedral': m(28, 38, 32.0, 'temple_cathedral', 'spire', true),
  'p7-lm-marble-duomo': m(26, 40, 29.0, 'temple_cathedral', 'spire', true),
  'p7-lm-portabell-harbor-crane': m(12, 12, 19.5, 'academy_guild', 'hip', true),
  'p7-ork-basalt-citadel': m(24, 24, 24.0, 'fortress_gate', 'spire', true),
  'p7-ork-foundry-forge': m(16, 14, 9.0, 'smithy', 'gable', true),
  'p7-ork-spiked-gate': m(18, 9, 13.5, 'fortress_gate', 'spire', false),
  'p7-ork-warhall-grand': m(22, 16, 11.0, 'palace_civic', 'gable', true),
  ...TERRA_CONA_REGIONAL_KIT_META,
};

const DEFAULT_PHYSICAL_META: TerraConaAssetPhysicalMeta = m(12, 10, 9.8, 'townhouse', 'gable', true);

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getTerraConaAssetPhysicalMeta(assetId: string): TerraConaAssetPhysicalMeta {
  return TERRA_CONA_ASSET_PHYSICAL_META[assetId] ?? DEFAULT_PHYSICAL_META;
}

/**
 * Derive deterministic upper floor count (`0..4`, excluding ground floor EG)
 * from physical building height (`heightM * scale`) and archetype.
 */
export function deriveUpperFloorsFromPhysicalMeta(
  meta: TerraConaAssetPhysicalMeta,
  scale = 1,
): number {
  const safeScale = Number.isFinite(scale) ? clampNum(scale, 0.5, 2.0) : 1;
  const effectiveHeight = meta.heightM * safeScale;
  switch (meta.archetype) {
    case 'harbor_infra':
      return 0;
    case 'cottage':
      return effectiveHeight >= 7.5 ? 1 : 0;
    case 'temple_cathedral':
      return effectiveHeight >= 22 ? 2 : effectiveHeight >= 14 ? 1 : 0;
    case 'smithy':
    case 'warehouse':
    case 'market_hall':
      return clampNum(Math.floor((effectiveHeight - 4.5) / 3.8), 0, 2);
    case 'tower':
      return clampNum(Math.floor((effectiveHeight - 3.5) / 3.8), 1, 4);
    case 'palace_civic':
    case 'fortress_gate':
      return clampNum(Math.floor((effectiveHeight - 4.2) / 3.8), 1, 4);
    default:
      return clampNum(Math.floor((effectiveHeight - 3.6) / 3.2), 0, 4);
  }
}
