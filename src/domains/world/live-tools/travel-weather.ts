/**
 * Deterministic travel time, rations, weather & biome event calculator (TOOL-01).
 * Uses real 3D Atlas coordinates, map scale & biomes when supplied.
 * Pure domain module — zero LLM, zero React, zero DB/HTTP imports.
 * Location: src/domains/world/live-tools/travel-weather.ts
 */
import { isWorldSettingGenre, type WorldSettingGenre } from '../setting-presets.ts';
import {
  createLiveToolsRng,
  normalizeLiveToolsLocale,
  pickOne,
  type LiveToolsLocale,
} from './rng.ts';

export type TravelMapScale = 'world' | 'region' | 'settlement' | 'scene';
export type TravelBiome = 'gras' | 'wald' | 'sumpf' | 'fels' | 'schnee' | 'sand' | 'erde' | 'wasser' | 'stadt' | 'auto';
export type TravelMode = 'foot' | 'mount' | 'wagon' | 'ship' | 'vehicle' | 'airship';
export type TravelPace = 'cautious' | 'normal' | 'forced';

export type TravelPoint = {
  readonly name?: string | null;
  readonly x: number;
  readonly y: number;
};

export type TravelWeatherInput = {
  readonly from: TravelPoint;
  readonly to: TravelPoint;
  readonly mapScale?: TravelMapScale | string | null;
  readonly unitsPerKm?: number | null;
  readonly biome?: TravelBiome | string | null;
  readonly mode?: TravelMode | string | null;
  readonly pace?: TravelPace | string | null;
  readonly partySize?: number | null;
  readonly settingGenre?: string | null;
  readonly includeEvent?: boolean | null;
  readonly seed?: string | number | null;
  readonly locale?: string | null;
};

export type TravelEvent = {
  readonly title: string;
  readonly detail: string;
  readonly mechanicalHint: string;
};

export type TravelWeatherResult = {
  readonly fromName: string;
  readonly toName: string;
  readonly mapUnits: number;
  readonly distanceKm: number;
  readonly mapScale: TravelMapScale;
  readonly biome: TravelBiome;
  readonly mode: TravelMode;
  readonly pace: TravelPace;
  readonly effectiveSpeedKmPerHour: number;
  readonly durationHours: number;
  readonly durationDays: number;
  readonly rationsNeeded: number;
  readonly weather: string;
  readonly weatherSeverity: 'calm' | 'moderate' | 'harsh';
  readonly incompatibleModeBiome: boolean;
  readonly event: TravelEvent | null;
};

type BilingualText = { readonly de: string; readonly en: string };

/** Matches canonical SagaTree Atlas continuous-zoom scale heuristics. */
const DEFAULT_KM_PER_UNIT: Readonly<Record<TravelMapScale, number>> = {
  world: 2.4,
  region: 0.4,
  settlement: 0.0012,
  scene: 0.00015,
};

const BASE_SPEED_KMH: Readonly<Record<TravelMode, number>> = {
  foot: 4,
  mount: 8,
  wagon: 5,
  ship: 10,
  vehicle: 45,
  airship: 28,
};

const PACE_MULT: Readonly<Record<TravelPace, number>> = {
  cautious: 0.75,
  normal: 1.0,
  forced: 1.35,
};

const BIOME_SPEED_MULT: Readonly<Record<TravelBiome, number>> = {
  auto: 1.0,
  gras: 1.0,
  stadt: 1.1,
  erde: 0.95,
  wald: 0.75,
  sand: 0.65,
  sumpf: 0.55,
  fels: 0.6,
  schnee: 0.5,
  wasser: 1.0,
};

const WEATHER_BY_BIOME: Readonly<Record<TravelBiome, readonly { readonly text: BilingualText; readonly severity: 'calm' | 'moderate' | 'harsh' }[]>> = {
  auto: [
    { text: { de: 'Klarer Himmel, leichte Brise', en: 'Clear skies, light breeze' }, severity: 'calm' },
    { text: { de: 'Wechselnd bewölkt, kühle Böen', en: 'Partly cloudy, cool gusts' }, severity: 'calm' },
    { text: { de: 'Anhaltender Nieselregen, schlechte Sicht', en: 'Steady drizzle, reduced visibility' }, severity: 'moderate' },
  ],
  gras: [
    { text: { de: 'Sonnig, hoher Horizont', en: 'Sunny with wide visibility' }, severity: 'calm' },
    { text: { de: 'Kräftiger Seitenwind über der Ebene', en: 'Strong crosswind across the plains' }, severity: 'moderate' },
  ],
  wald: [
    { text: { de: 'Feuchtes Unterholz, dichtes Laubdach', en: 'Damp undergrowth, dense canopy' }, severity: 'calm' },
    { text: { de: 'Schwerer Walddunst, Sicht unter 40 m', en: 'Thick forest mist, visibility under 40 m' }, severity: 'moderate' },
  ],
  sumpf: [
    { text: { de: 'Stehende Schwüle und Mückenschwärme', en: 'Stagnant humidity and biting swarms' }, severity: 'moderate' },
    { text: { de: 'Giftig-grüner Bodennebel, rutschige Pfade', en: 'Sickly low fog, treacherous footing' }, severity: 'harsh' },
  ],
  fels: [
    { text: { de: 'Trockener Bergwind, klare Sicht', en: 'Dry mountain wind, crisp visibility' }, severity: 'calm' },
    { text: { de: 'Steinschlag-Risiko durch böige Schauer', en: 'Rockfall hazard amid gusty showers' }, severity: 'harsh' },
  ],
  schnee: [
    { text: { de: 'Klirrende Kälte, blendender Schnee', en: 'Biting frost, glaring snow' }, severity: 'moderate' },
    { text: { de: 'Schneesturm, weiße Wand', en: 'Blizzard, whiteout conditions' }, severity: 'harsh' },
  ],
  sand: [
    { text: { de: 'Sengende Mittagshitze, flimmernde Luft', en: 'Scorching midday heat, shimmering air' }, severity: 'moderate' },
    { text: { de: 'Sandsturm drückt in Ausrüstung und Augen', en: 'Sandstorm driving grit into gear and eyes' }, severity: 'harsh' },
  ],
  erde: [
    { text: { de: 'Trocken und staubig, feste Wege', en: 'Dry and dusty, firm tracks' }, severity: 'calm' },
    { text: { de: 'Aufgeweichter Lehm nach Platzregen', en: 'Waterlogged clay after a sudden downpour' }, severity: 'moderate' },
  ],
  wasser: [
    { text: { de: 'Ruhige Dünung, günstiger Rückenwind', en: 'Calm swell, favorable tailwind' }, severity: 'calm' },
    { text: { de: 'Sturmfront mit hohen Brechern', en: 'Squall line with heavy whitecaps' }, severity: 'harsh' },
  ],
  stadt: [
    { text: { de: 'Trockenes Pflaster, lebhafte Straßen', en: 'Dry cobbles, bustling streets' }, severity: 'calm' },
    { text: { de: 'Abendnebel über Gassen und Dächern', en: 'Evening haze over alleys and rooftops' }, severity: 'moderate' },
  ],
};

const GENRE_WEATHER_OVERRIDE: Partial<Readonly<Record<WorldSettingGenre, readonly { readonly text: BilingualText; readonly severity: 'calm' | 'moderate' | 'harsh' }[]>>> = {
  cyberpunk: [
    { text: { de: 'Leichter Säureregen und Neon-Smog', en: 'Light acid rain and neon smog' }, severity: 'moderate' },
    { text: { de: 'Dichter Smog-Alarm, Sicht stark eingeschränkt', en: 'Heavy smog alert, visibility severely limited' }, severity: 'harsh' },
  ],
  'sci-fi': [
    { text: { de: 'Ionendunst stört Kurzstrecken-Sensoren', en: 'Ion haze degrades short-range sensors' }, severity: 'moderate' },
    { text: { de: 'Sonnensturm-Warnung, Abschirmung empfohlen', en: 'Solar flare warning, shielding advised' }, severity: 'harsh' },
  ],
  horror: [
    { text: { de: 'Knochenkalter Nebel, kein Vogelgesang', en: 'Bone-chilling mist, eerie silence' }, severity: 'moderate' },
    { text: { de: 'Schweres Unwetter, blasse Blitze', en: 'Oppressive storm, pale lightning' }, severity: 'harsh' },
  ],
};

const TRAVEL_EVENTS: readonly { readonly title: BilingualText; readonly detail: BilingualText; readonly hint: BilingualText }[] = [
  {
    title: { de: 'Blockierter Weg', en: 'Blocked Route' },
    detail: { de: 'Ein Hindernis versperrt die direkte Passage.', en: 'An obstacle blocks the direct path.' },
    hint: { de: 'Umweg (+1 Std.) oder Probe auf Athletik/Technik.', en: 'Detour (+1 hr) or Athletics/Tech check.' },
  },
  {
    title: { de: 'Begegnung mit Reisenden', en: 'Passing Travelers' },
    detail: { de: 'Eine kleine Gruppe teilt Neuigkeiten aus dem Zielort.', en: 'A small group shares news from the destination.' },
    hint: { de: 'Hinweis oder Gerücht für den nächsten Halt freischalten.', en: 'Unlock a lead or rumor for the next stop.' },
  },
  {
    title: { de: 'Unerwartetes Fundstück', en: 'Unexpected Find' },
    detail: { de: 'Am Rand der Route liegt verlassene Ausrüstung.', en: 'Abandoned gear rests along the route edge.' },
    hint: { de: 'Wahrnehmungsprobe für brauchbares Material.', en: 'Perception check for salvageable supplies.' },
  },
  {
    title: { de: 'Spuren im Gelände', en: 'Fresh Tracks' },
    detail: { de: 'Jemand war vor weniger als zwei Stunden hier.', en: 'Someone passed through less than two hours ago.' },
    hint: { de: 'Wahl: folgen, ausweichen oder Hinterhalt vorbereiten.', en: 'Choice: track, bypass, or prepare an ambush.' },
  },
];

function sanitizeFinite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function calculateTravelAndWeather(input: TravelWeatherInput): TravelWeatherResult {
  const locale: LiveToolsLocale = normalizeLiveToolsLocale(input.locale);
  const rawGenre = typeof input.settingGenre === 'string' ? input.settingGenre.trim().toLowerCase() : '';
  const settingGenre: WorldSettingGenre = isWorldSettingGenre(rawGenre) ? rawGenre : 'fantasy';

  const rawScale = typeof input.mapScale === 'string' ? input.mapScale.trim().toLowerCase() : 'world';
  const mapScale: TravelMapScale =
    rawScale === 'world' || rawScale === 'region' || rawScale === 'settlement' || rawScale === 'scene'
      ? rawScale
      : 'world';

  const rawBiome = typeof input.biome === 'string' ? input.biome.trim().toLowerCase() : 'auto';
  const biome: TravelBiome = (
    rawBiome === 'gras' || rawBiome === 'wald' || rawBiome === 'sumpf' || rawBiome === 'fels' ||
    rawBiome === 'schnee' || rawBiome === 'sand' || rawBiome === 'erde' || rawBiome === 'wasser' ||
    rawBiome === 'stadt' || rawBiome === 'auto'
  ) ? rawBiome : 'auto';

  const rawMode = typeof input.mode === 'string' ? input.mode.trim().toLowerCase() : 'foot';
  const mode: TravelMode = (
    rawMode === 'foot' || rawMode === 'mount' || rawMode === 'wagon' ||
    rawMode === 'ship' || rawMode === 'vehicle' || rawMode === 'airship'
  ) ? rawMode : 'foot';

  const rawPace = typeof input.pace === 'string' ? input.pace.trim().toLowerCase() : 'normal';
  const pace: TravelPace = rawPace === 'cautious' || rawPace === 'normal' || rawPace === 'forced' ? rawPace : 'normal';

  const clampCoord = (v: unknown) => Math.max(-1_000_000, Math.min(1_000_000, sanitizeFinite(v, 0)));
  const fromX = clampCoord(input.from?.x);
  const fromY = clampCoord(input.from?.y);
  const toX = clampCoord(input.to?.x);
  const toY = clampCoord(input.to?.y);
  const dx = toX - fromX;
  const dy = toY - fromY;
  const rawMapUnits = Math.hypot(dx, dy);
  const mapUnits = Number(rawMapUnits.toFixed(2));

  const explicitUnitsPerKm = input.unitsPerKm;
  const kmPerUnit =
    typeof explicitUnitsPerKm === 'number' && Number.isFinite(explicitUnitsPerKm) && explicitUnitsPerKm > 0
      ? 1 / Math.max(0.0001, Math.min(100_000, explicitUnitsPerKm))
      : DEFAULT_KM_PER_UNIT[mapScale];

  const rawDistanceKm = rawMapUnits * kmPerUnit;
  const distanceKm = Number(rawDistanceKm.toFixed(2));
  const incompatibleModeBiome =
    (mode === 'ship' && biome !== 'wasser' && biome !== 'auto') ||
    (biome === 'wasser' && mode !== 'ship' && mode !== 'airship');
  const terrainMult = mode === 'airship' ? 1.0 : mode === 'ship' && biome === 'wasser' ? 1.0 : BIOME_SPEED_MULT[biome];
  const rawSpeed = Math.max(0.5, BASE_SPEED_KMH[mode] * PACE_MULT[pace] * terrainMult);
  const effectiveSpeedKmPerHour = Number(rawSpeed.toFixed(2));

  const rawHours = rawDistanceKm <= 0 ? 0 : rawDistanceKm / rawSpeed;
  const durationHours = Number(rawHours.toFixed(2));
  const travelHoursPerDay = pace === 'forced' ? 10 : 8;
  const rawDays = rawHours <= 0 ? 0 : rawHours / travelHoursPerDay;
  const durationDays = Number(rawDays.toFixed(2));
  const partySize = Math.max(1, Math.min(20, Math.floor(sanitizeFinite(input.partySize, 4))));
  const rationsNeeded = rawDays <= 0 ? 0 : Math.ceil(rawDays) * partySize;

  const seed = input.seed ?? `${fromX},${fromY}->${toX},${toY}:${biome}:${settingGenre}`;
  const rng = createLiveToolsRng(seed);

  const weatherPool =
    GENRE_WEATHER_OVERRIDE[settingGenre] && rng() < 0.5
      ? GENRE_WEATHER_OVERRIDE[settingGenre]!
      : WEATHER_BY_BIOME[biome];
  const chosenWeather = pickOne(weatherPool, rng);

  let event: TravelEvent | null = null;
  if (input.includeEvent !== false && rawDistanceKm > 0) {
    const picked = pickOne(TRAVEL_EVENTS, rng);
    event = {
      title: picked.title[locale],
      detail: picked.detail[locale],
      mechanicalHint: picked.hint[locale],
    };
  }

  return {
    fromName: input.from?.name?.trim() || 'Start',
    toName: input.to?.name?.trim() || (locale === 'en' ? 'Destination' : 'Ziel'),
    mapUnits,
    distanceKm,
    mapScale,
    biome,
    mode,
    pace,
    effectiveSpeedKmPerHour,
    durationHours,
    durationDays,
    rationsNeeded,
    weather: chosenWeather.text[locale],
    weatherSeverity: chosenWeather.severity,
    incompatibleModeBiome,
    event,
  };
}
