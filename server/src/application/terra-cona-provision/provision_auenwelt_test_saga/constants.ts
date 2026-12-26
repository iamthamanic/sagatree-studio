/**
 * Host-side Auenwelt package constants (mirrors FE domain; no FE import).
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/constants.ts
 */

export const AUENWELT_PACKAGE_ID = 'auenwelt.v1' as const;
/** Package data version (crosswalk key). Do not bump solely for canvas art refreshes. */
export const AUENWELT_DATA_VERSION = '1.2.0' as const;
/** Prior provision version; display-name refresh copies its crosswalk forward instead of duplicating worlds. */
export const AUENWELT_PREVIOUS_DATA_VERSION = '1.1.0' as const;
/** Older installs may still only have a 1.0.0 crosswalk. */
export const AUENWELT_LEGACY_DATA_VERSIONS = ['1.1.0', '1.0.0'] as const;
/** Bump when Terra Cona parent canvases / hierarchy must refresh existing installs. */
export const AUENWELT_CANVAS_REVISION = 12 as const;
/** Display world title — Terra Cona map (package id remains auenwelt.v1). */
export const AUENWELT_WORLD_TITLE = 'Terra Cona' as const;
export const AUENWELT_SAGA_TITLE = 'Terra Cona' as const;
export const AUENWELT_SAGA_SLUG = 'auenwelt.v1' as const;
export const AUENWELT_PROJECT_TITLE = 'Terra Cona — Testabenteuer' as const;

/** Fallback journey when hierarchy fixture is missing (converter overwrites via meta). */
export const AUENWELT_JOURNEY = [
  'Terra Cona',
  'Dornell',
  'Herberge (Demo)',
  'Gastraum',
] as const;

export const AUENWELT_SOURCE = {
  world: 'auenwelt-v1',
  continent: 'terra-cona',
  /** Demo indoor under largest capital (Dornell) — stable Phase-B sourceIds. */
  building: 'p01-b01',
  roomGastraum: 'p01-b01-f0-r01',
  /** @deprecated Phase-B fantasy placeholders — archived on hierarchy refresh. */
  legacyContinent: 'westbogen',
  legacyCountry: 'lindenmark',
  legacyPlace: 'p01',
} as const;

export const AUENWELT_SEED = {
  continent: 'auenwelt.v1.continent.terra-cona',
  building: 'auenwelt.v1.building.herberge',
  roomGastraum: 'auenwelt.v1.room.gastraum',
  mapWorld: 'auenwelt.v1.map.world',
  mapContinent: 'auenwelt.v1.map.continent.terra-cona',
  mapBuilding: 'auenwelt.v1.map.building.herberge',
  mapGastraum: 'auenwelt.v1.map.room.gastraum',
} as const;
