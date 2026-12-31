/**
 * CityBlueprintV1 — Zero-Spoiler viewer projection (pure, non-mutating).
 * Location: src/domains/world/city-blueprint/projection.ts
 */

import type {
  CityBlueprintCatalogIndex,
  CityBlueprintIndexStats,
  CityBlueprintLandmark,
  CityBlueprintSettlementsCatalogIndex,
  CityBlueprintV1,
  CityBlueprintViewerOptions,
} from './types.ts';

export function isSecretLandmark(landmark: CityBlueprintLandmark): boolean {
  return landmark.gmOnly === true || landmark.role === 'secret';
}

function redactIndexStats(stats: CityBlueprintIndexStats): CityBlueprintIndexStats {
  const hidden = Math.max(0, stats.gmOnly || 0);
  return {
    ...stats,
    landmarks: Math.max(0, stats.landmarks - hidden),
    gmOnly: 0,
  };
}

export function projectCityBlueprintForViewer(
  bp: CityBlueprintV1,
  options: CityBlueprintViewerOptions,
): CityBlueprintV1 {
  const landmarks = options.isPlayerView
    ? bp.landmarks.filter((lm) => !isSecretLandmark(lm)).map((lm) => ({ ...lm }))
    : bp.landmarks.map((lm) => ({ ...lm }));

  const lots = options.isPlayerView
    ? bp.lots.filter((lot) => lot.gmOnly !== true && lot.role !== 'secret').map((lot) => ({ ...lot }))
    : bp.lots.map((lot) => ({ ...lot }));

  return {
    ...bp,
    bounds: { ...bp.bounds },
    palette: { ...bp.palette },
    ...(bp.zonePalettes ? { zonePalettes: { ...bp.zonePalettes } } : {}),
    ...(bp.worldScaleHint ? { worldScaleHint: { ...bp.worldScaleHint } } : {}),
    ...(bp.osm ? { osm: { ...bp.osm } } : {}),
    water: {
      lakes: bp.water.lakes.map((lake) => ({ ...lake })),
      canals: bp.water.canals.map((canal) => ({ ...canal })),
    },
    parks: bp.parks.map((park) => ({ ...park })),
    cliffs: bp.cliffs.map((cliff) => ({ ...cliff })),
    plazas: bp.plazas.map((plaza) => ({ ...plaza })),
    walls: bp.walls.map((wall) => ({ ...wall })),
    bridges: bp.bridges.map((bridge) => ({ ...bridge })),
    streets: bp.streets.map((street) => ({ ...street })),
    districts: bp.districts.map((district) => ({ ...district })),
    landmarks,
    lots,
  };
}

export function projectCityBlueprintIndexForViewer(
  index: CityBlueprintCatalogIndex,
  options: CityBlueprintViewerOptions,
): CityBlueprintCatalogIndex {
  return {
    ...index,
    cities: index.cities.map((capital) => ({
      ...capital,
      stats: options.isPlayerView ? redactIndexStats(capital.stats) : { ...capital.stats },
      ...(capital.topLandmarks ? { topLandmarks: [...capital.topLandmarks] } : {}),
      ...(capital.settlements
        ? {
            settlements: capital.settlements.map((settlement) => ({
              ...settlement,
              stats: options.isPlayerView
                ? redactIndexStats(settlement.stats)
                : { ...settlement.stats },
            })),
          }
        : {}),
    })),
  };
}

export function projectCityBlueprintSettlementsIndexForViewer(
  index: CityBlueprintSettlementsCatalogIndex,
  options: CityBlueprintViewerOptions,
): CityBlueprintSettlementsCatalogIndex {
  return {
    ...index,
    settlements: index.settlements.map((settlement) => ({
      ...settlement,
      stats: options.isPlayerView
        ? redactIndexStats(settlement.stats)
        : { ...settlement.stats },
    })),
  };
}
