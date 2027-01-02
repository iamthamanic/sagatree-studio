/**
 * Wave 1 Euro/Dornell 17 reference building mappings & Meshy credit estimator (#1569).
 * Location: src/domains/bbb/euro-dornell-buildings.ts
 * Pure domain module: zero React, Three.js, DOM, HTTP, or Host SDK imports.
 */

import type { BbbBuildingArchetype, BbbRoofStyle } from './building-blueprint';
import type { BbbKitPieceSpecV1 } from './euro-dornell-kit-bom';

export type BbbReferenceBuildingMappingV1 = {
  readonly referenceAssetId: string;
  readonly labelDe: string;
  readonly archetype: BbbBuildingArchetype;
  readonly roofStyle: BbbRoofStyle;
  readonly physicalWidthM: number;
  readonly physicalDepthM: number;
  readonly physicalHeightM: number;
  readonly widthCells: number;
  readonly depthCells: number;
  readonly storyCount: number;
  readonly hasBasement: boolean;
  readonly interiorSummary: string;
  readonly requiredPieceIds: readonly string[];
};

export const BBB_WAVE1_EURO_BUILDING_MAPPINGS: readonly BbbReferenceBuildingMappingV1[] = [
  {
    referenceAssetId: 'euro-karree-straight-v1',
    labelDe: 'Gründerzeit-Altbau (Sandstein)',
    archetype: 'townhouse',
    roofStyle: 'gable',
    physicalWidthM: 13,
    physicalDepthM: 10,
    physicalHeightM: 11.2,
    widthCells: 7,
    depthCells: 5,
    storyCount: 3,
    hasBasement: true,
    interiorSummary: 'EG Ladenzeile + 2 Wohnetagen + Keller',
    requiredPieceIds: ['euro-wall-plaster-shopfront', 'euro-wall-plaster-window', 'euro-wall-plaster-solid', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-corner-90-quoin', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-gable-slope-2m'],
  },
  {
    referenceAssetId: 'euro-karree-straight-v2',
    labelDe: 'Altbau-Bürgerhaus (Balkone)',
    archetype: 'manor',
    roofStyle: 'hip',
    physicalWidthM: 13,
    physicalDepthM: 11,
    physicalHeightM: 11.8,
    widthCells: 7,
    depthCells: 6,
    storyCount: 3,
    hasBasement: true,
    interiorSummary: 'EG Kontor + 2 Balkonetagen + Keller',
    requiredPieceIds: ['euro-wall-plaster-shopfront', 'euro-wall-plaster-balcony', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-corner-90-quoin', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-hip-corner-2m', 'euro-roof-gable-slope-2m'],
  },
  {
    referenceAssetId: 'euro-karree-corner-90',
    labelDe: 'Gründerzeit-Eckhaus (90°-Ecke)',
    archetype: 'townhouse',
    roofStyle: 'hip',
    physicalWidthM: 14,
    physicalDepthM: 14,
    physicalHeightM: 12.8,
    widthCells: 7,
    depthCells: 7,
    storyCount: 4,
    hasBasement: true,
    interiorSummary: 'EG Eckladen + 3 Wohnetagen + Keller',
    requiredPieceIds: ['euro-wall-plaster-shopfront', 'euro-wall-plaster-window', 'euro-wall-plaster-balcony', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-corner-90-quoin', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-hip-corner-2m'],
  },
  {
    referenceAssetId: 'euro-karree-corner-chamfer',
    labelDe: 'Eixample-Eckblock (Abgeschrägt)',
    archetype: 'townhouse',
    roofStyle: 'hip',
    physicalWidthM: 15,
    physicalDepthM: 15,
    physicalHeightM: 13.2,
    widthCells: 8,
    depthCells: 8,
    storyCount: 4,
    hasBasement: true,
    interiorSummary: 'Innenhof-Eckblock mit 45°-Fase, EG + 3 OG',
    requiredPieceIds: ['euro-corner-chamfer-45', 'euro-wall-plaster-shopfront', 'euro-wall-plaster-balcony', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-hip-corner-2m'],
  },
  {
    referenceAssetId: 'euro-karree-haussmann-v1',
    labelDe: 'Haussmann-Stadthaus (Kalkstein)',
    archetype: 'townhouse',
    roofStyle: 'hip',
    physicalWidthM: 14,
    physicalDepthM: 11,
    physicalHeightM: 13.0,
    widthCells: 7,
    depthCells: 6,
    storyCount: 4,
    hasBasement: true,
    interiorSummary: 'EG Arkaden + 2 Balkonetagen + Mansard-DG',
    requiredPieceIds: ['euro-wall-plaster-shopfront', 'euro-wall-plaster-balcony', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-corner-90-quoin', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-mansard-dormer-2m'],
  },
  {
    referenceAssetId: 'euro-canal-brick-v1',
    labelDe: 'Grachten-Kontor (Roter Backstein)',
    archetype: 'canal_house',
    roofStyle: 'gable',
    physicalWidthM: 9,
    physicalDepthM: 14,
    physicalHeightM: 12.5,
    widthCells: 5,
    depthCells: 7,
    storyCount: 4,
    hasBasement: true,
    interiorSummary: 'Schmales Grachtenhaus: EG + 2 OG + Giebelboden',
    requiredPieceIds: ['euro-wall-brick-solid', 'euro-wall-brick-window', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-gable-stepped-brick-4m', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-gable-slope-2m'],
  },
  {
    referenceAssetId: 'euro-canal-brick-v2',
    labelDe: 'Speicherstadt-Giebelhaus (Dunkel)',
    archetype: 'warehouse',
    roofStyle: 'gable',
    physicalWidthM: 10,
    physicalDepthM: 15,
    physicalHeightM: 13.5,
    widthCells: 5,
    depthCells: 8,
    storyCount: 4,
    hasBasement: true,
    interiorSummary: 'Offene Lagerböden mit Aufzugsgiebel + Keller',
    requiredPieceIds: ['euro-wall-brick-solid', 'euro-wall-brick-window', 'euro-wall-door-portal', 'euro-gable-stepped-brick-4m', 'euro-floor-timber-2x2', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-gable-slope-2m'],
  },
  {
    referenceAssetId: 'euro-cathedral-dome-v1',
    labelDe: 'Kuppelkathedrale (Klassizistisch)',
    archetype: 'temple_cathedral',
    roofStyle: 'dome',
    physicalWidthM: 26,
    physicalDepthM: 36,
    physicalHeightM: 26.0,
    widthCells: 13,
    depthCells: 18,
    storyCount: 3,
    hasBasement: true,
    interiorSummary: 'Säulenhalle, Hauptschiff, Empore, Krypta & Kuppel',
    requiredPieceIds: ['euro-landmark-dome-drum-8m', 'euro-column-classical-arcade', 'euro-wall-plaster-solid', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-corner-90-quoin', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-terrace-parapet-2m'],
  },
  {
    referenceAssetId: 'euro-cathedral-gothic-v1',
    labelDe: 'Gotische Kathedrale (Doppelturm)',
    archetype: 'temple_cathedral',
    roofStyle: 'spire',
    physicalWidthM: 28,
    physicalDepthM: 44,
    physicalHeightM: 32.0,
    widthCells: 14,
    depthCells: 22,
    storyCount: 3,
    hasBasement: true,
    interiorSummary: 'Dreischiffiges Langhaus, Triforium, Doppeltürme & Krypta',
    requiredPieceIds: ['euro-landmark-spire-gothic-4m', 'euro-buttress-gothic-pier', 'euro-wall-plaster-solid', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-gable-slope-2m'],
  },
  {
    referenceAssetId: 'euro-rathaus-bavaria-v1',
    labelDe: 'Historisches Rathaus (Arkaden)',
    archetype: 'palace_civic',
    roofStyle: 'gable',
    physicalWidthM: 24,
    physicalDepthM: 18,
    physicalHeightM: 19.5,
    widthCells: 12,
    depthCells: 9,
    storyCount: 4,
    hasBasement: true,
    interiorSummary: 'Arkadenhalle, Ratssaal, Kanzleien, Uhrgiebel & Ratskeller',
    requiredPieceIds: ['euro-landmark-clock-gable-4m', 'euro-column-classical-arcade', 'euro-wall-plaster-shopfront', 'euro-wall-plaster-balcony', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-wall-interior-partition', 'euro-corner-90-quoin', 'euro-floor-stone-2x2', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-roof-gable-slope-2m'],
  },
  {
    referenceAssetId: 'euro-triumph-gate-v1',
    labelDe: 'Triumphbogen-Stadttor (Säulen)',
    archetype: 'fortress_gate',
    roofStyle: 'flat_terrace',
    physicalWidthM: 20,
    physicalDepthM: 9,
    physicalHeightM: 16.5,
    widthCells: 10,
    depthCells: 5,
    storyCount: 3,
    hasBasement: false,
    interiorSummary: 'Begehbare Durchfahrt, Wachstuben & Aussichtsplattform',
    requiredPieceIds: ['euro-landmark-triumph-arch-6m', 'euro-column-classical-arcade', 'euro-wall-plaster-solid', 'euro-wall-plaster-window', 'euro-corner-90-quoin', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-roof-terrace-parapet-2m'],
  },
  {
    referenceAssetId: 'p7-lm-dornell-gate',
    labelDe: 'Dornell-Stadttor (Monumental)',
    archetype: 'fortress_gate',
    roofStyle: 'flat_terrace',
    physicalWidthM: 24,
    physicalDepthM: 10,
    physicalHeightM: 18.0,
    widthCells: 12,
    depthCells: 5,
    storyCount: 4,
    hasBasement: false,
    interiorSummary: 'Haupttor-Durchfahrt, Flankentürme, Wehrgang & Torhalle',
    requiredPieceIds: ['euro-landmark-triumph-arch-6m', 'euro-buttress-gothic-pier', 'euro-wall-plaster-solid', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-corner-90-quoin', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-roof-terrace-parapet-2m'],
  },
  {
    referenceAssetId: 'p7-lm-marble-duomo',
    labelDe: 'Marmor-Dom (Fialen)',
    archetype: 'temple_cathedral',
    roofStyle: 'spire',
    physicalWidthM: 26,
    physicalDepthM: 40,
    physicalHeightM: 29.0,
    widthCells: 13,
    depthCells: 20,
    storyCount: 3,
    hasBasement: true,
    interiorSummary: 'Marmor-Hauptschiff, Seitenkapellen, Empore & Krypta',
    requiredPieceIds: ['euro-landmark-spire-gothic-4m', 'euro-landmark-dome-drum-8m', 'euro-buttress-gothic-pier', 'euro-column-classical-arcade', 'euro-wall-plaster-solid', 'euro-wall-plaster-window', 'euro-wall-door-portal', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m'],
  },
  {
    referenceAssetId: 'p7-lm-elven-spire',
    labelDe: 'Elfen-Turmspitze (Hochturm)',
    archetype: 'tower',
    roofStyle: 'spire',
    physicalWidthM: 16,
    physicalDepthM: 16,
    physicalHeightM: 30.0,
    widthCells: 8,
    depthCells: 8,
    storyCount: 5,
    hasBasement: true,
    interiorSummary: 'Vertikale Turmebenen: Halle, Bibliothek, Observatorium & Spitze',
    requiredPieceIds: ['euro-landmark-spire-gothic-4m', 'euro-buttress-gothic-pier', 'euro-wall-plaster-window', 'euro-wall-plaster-solid', 'euro-wall-door-portal', 'euro-floor-stone-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m'],
  },
  {
    referenceAssetId: 'p7-lm-portabell-harbor-crane',
    labelDe: 'Portabell-Hafenkran (Turm)',
    archetype: 'academy_guild',
    roofStyle: 'hip',
    physicalWidthM: 12,
    physicalDepthM: 12,
    physicalHeightM: 19.5,
    widthCells: 6,
    depthCells: 6,
    storyCount: 3,
    hasBasement: true,
    interiorSummary: 'Backstein-Kaisockel, Windenraum & drehbarer Holzkranaufsatz',
    requiredPieceIds: ['euro-infra-harbor-crane-top-6m', 'euro-wall-brick-solid', 'euro-wall-brick-window', 'euro-wall-door-portal', 'euro-floor-timber-2x2', 'euro-stair-straight-3m', 'euro-plinth-basement-2m', 'euro-infra-quay-wall-4m'],
  },
  {
    referenceAssetId: 'infra-city-bridge-arch',
    labelDe: 'Dreibogen-Steinbrücke (Fluss)',
    archetype: 'harbor_infra',
    roofStyle: 'open_infra',
    physicalWidthM: 28,
    physicalDepthM: 8,
    physicalHeightM: 6.5,
    widthCells: 14,
    depthCells: 4,
    storyCount: 1,
    hasBasement: false,
    interiorSummary: 'Offene, begehbare Brückendeck-Ebene (3–4 Bogenfelder)',
    requiredPieceIds: ['euro-infra-bridge-arch-6m', 'euro-floor-stone-2x2', 'euro-roof-terrace-parapet-2m'],
  },
  {
    referenceAssetId: 'infra-quay-wall-stone',
    labelDe: 'Kaimauer-Segment (Werkstein)',
    archetype: 'harbor_infra',
    roofStyle: 'open_infra',
    physicalWidthM: 20,
    physicalDepthM: 6,
    physicalHeightM: 4.5,
    widthCells: 10,
    depthCells: 3,
    storyCount: 1,
    hasBasement: false,
    interiorSummary: 'Begehbare Uferkante mit Poller-Kaimauer',
    requiredPieceIds: ['euro-infra-quay-wall-4m', 'euro-floor-stone-2x2'],
  },
];

export const MESHY_LIVE_PRICE_SNAPSHOT_2026_12_31 = {
  capturedAt: '2026-12-31',
  balance: 5292,
  geometry: {
    'meshy-t2.5': 5,
    'meshy-t3': 10,
    'meshy-7.5': 20,
  },
  texture2k: 10,
  textToImage: 9,
  imageTo3d: 30,
  remeshModel: 5,
} as const;

export type BbbMeshyCreditStrategy =
  | 'budget_t25'
  | 'hybrid_t3_75'
  | 'full_75'
  | 'hybrid_image_first_hero';

export type BbbMeshyCreditEstimate = {
  readonly strategy: BbbMeshyCreditStrategy;
  readonly pieceCount: number;
  readonly standardCount: number;
  readonly heroCount: number;
  readonly excludedProceduralCount: number;
  readonly baseCredits: number;
  readonly retryBufferPct: number;
  readonly totalWithBufferCredits: number;
  readonly remainingBalanceAfterBuffer: number;
};

export function estimateBbbKitMeshyCredits(
  pieces: readonly BbbKitPieceSpecV1[],
  options: {
    readonly strategy: BbbMeshyCreditStrategy;
    readonly retryBufferPct?: number;
    readonly excludeProceduralEligible?: boolean;
  },
): BbbMeshyCreditEstimate {
  const prices = MESHY_LIVE_PRICE_SNAPSHOT_2026_12_31;
  const retryBufferPct = options.retryBufferPct ?? 0.2;
  const billable = options.excludeProceduralEligible
    ? pieces.filter((p) => !p.proceduralAlternativeEligible)
    : pieces;
  const excludedProceduralCount = pieces.length - billable.length;
  const standardCount = billable.filter((p) => p.meshyTier === 'standard').length;
  const heroCount = billable.filter((p) => p.meshyTier === 'hero').length;

  let baseCredits = 0;
  switch (options.strategy) {
    case 'budget_t25':
      baseCredits = billable.length * (prices.geometry['meshy-t2.5'] + prices.texture2k);
      break;
    case 'hybrid_t3_75':
      baseCredits =
        standardCount * (prices.geometry['meshy-t3'] + prices.texture2k) +
        heroCount * (prices.geometry['meshy-7.5'] + prices.texture2k);
      break;
    case 'full_75':
      baseCredits = billable.length * (prices.geometry['meshy-7.5'] + prices.texture2k);
      break;
    case 'hybrid_image_first_hero':
      baseCredits =
        standardCount * (prices.geometry['meshy-t3'] + prices.texture2k) +
        heroCount * (prices.textToImage + prices.imageTo3d);
      break;
  }

  const totalWithBufferCredits = Math.ceil(baseCredits * (1 + retryBufferPct));
  return {
    strategy: options.strategy,
    pieceCount: billable.length,
    standardCount,
    heroCount,
    excludedProceduralCount,
    baseCredits,
    retryBufferPct,
    totalWithBufferCredits,
    remainingBalanceAfterBuffer: prices.balance - totalWithBufferCredits,
  };
}
