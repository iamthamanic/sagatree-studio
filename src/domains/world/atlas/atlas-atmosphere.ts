/**
 * atlas-atmosphere — Seed- & scene-driven time-of-day, fog, rain & lighting profile contract (ATL4-L01 / #1317).
 * Location: src/domains/world/atlas/atlas-atmosphere.ts
 *
 * Pure domain (NO React, NO Three.js, NO Host/HTTP imports).
 * Strictly `authority: 'atmospheric'` per Imagination-First Visualization Contract —
 * never creates, modifies, or promotes canonical geography or WorldCanon.
 */

export const ATLAS_ATMOSPHERE_AUTHORITY = 'atmospheric' as const;

export type AtlasTimeOfDayProfile = 'day' | 'evening' | 'night';
export type AtlasFogPreset = 'none' | 'mist' | 'dense';
export type AtlasWeatherPreset = 'clear' | 'rain' | 'storm';
export type AtlasAtmosphereBudgetTier = 'low' | 'balanced' | 'high';

export const ATLAS_TIME_OF_DAY_PROFILES: readonly AtlasTimeOfDayProfile[] = [
  'day',
  'evening',
  'night',
] as const;

export const ATLAS_FOG_PRESETS: readonly AtlasFogPreset[] = [
  'none',
  'mist',
  'dense',
] as const;

export const ATLAS_WEATHER_PRESETS: readonly AtlasWeatherPreset[] = [
  'clear',
  'rain',
  'storm',
] as const;

export type AtlasAtmosphereState = {
  readonly timeOfDay: AtlasTimeOfDayProfile;
  readonly fogPreset: AtlasFogPreset;
  /** Normalized fog intensity in [0, 1]. */
  readonly fogDensity: number;
  readonly weather: AtlasWeatherPreset;
  /** Normalized rain/storm intensity in [0, 1]. */
  readonly rainIntensity: number;
  /** Optional deterministic non-negative integer seed for wind/rain placement. */
  readonly seed?: number;
  /** Strictly non-canonical presentation authority. */
  readonly authority: typeof ATLAS_ATMOSPHERE_AUTHORITY;
};

export type AtlasAtmosphereBudget = {
  readonly tier: AtlasAtmosphereBudgetTier;
  readonly maxRainParticles: number;
  readonly enableAnimatedRain: boolean;
  readonly enableFog: boolean;
  readonly maxFogMultiplier: number;
};

/**
 * Documented Low / Balanced / High resource budgets (#1317).
 * `lite` maps to `low` (0 GPU rain particles so software/mobile stays smooth).
 */
export const ATLAS_ATMOSPHERE_BUDGETS: Readonly<
  Record<AtlasAtmosphereBudgetTier, AtlasAtmosphereBudget>
> = Object.freeze({
  low: Object.freeze({
    tier: 'low',
    maxRainParticles: 0,
    enableAnimatedRain: false,
    enableFog: true,
    maxFogMultiplier: 0.75,
  }),
  balanced: Object.freeze({
    tier: 'balanced',
    maxRainParticles: 360,
    enableAnimatedRain: true,
    enableFog: true,
    maxFogMultiplier: 1.0,
  }),
  high: Object.freeze({
    tier: 'high',
    maxRainParticles: 900,
    enableAnimatedRain: true,
    enableFog: true,
    maxFogMultiplier: 1.15,
  }),
});

export type AtlasAtmosphereRenderSpec = {
  readonly timeOfDay: AtlasTimeOfDayProfile;
  readonly fogPreset: AtlasFogPreset;
  readonly weather: AtlasWeatherPreset;
  readonly budgetTier: AtlasAtmosphereBudgetTier;
  readonly authority: typeof ATLAS_ATMOSPHERE_AUTHORITY;
  readonly effectiveSeed: number;
  /** Multiplier applied to base `satelliteProfile.fogExpDensity` (oblique/perspective only). */
  readonly fogDensityMultiplier: number;
  /** Absolute minimum FogExp2 density in oblique/perspective when fog preset is active. */
  readonly fogMinExpDensity: number;
  /** Fog color tint blend toward overcast/mist tone in [0, 1]. */
  readonly fogTintBlend: number;
  /** Overcast sky/sun dimming factor in [0.45, 1.0]. */
  readonly sunIntensityScale: number;
  /** Ambient/hemisphere boost under cloudy rain/storm conditions. */
  readonly hemiIntensityScale: number;
  /** Active GPU rain particle count (always 0 for indoor, clear, or low budget). */
  readonly rainParticleCount: number;
  readonly rainOpacity: number;
  readonly rainFallSpeed: number;
  readonly rainWindSlantX: number;
  readonly rainWindSlantZ: number;
  readonly rainStreakLength: number;
  readonly enableAnimatedRain: boolean;
};

const TIME_SET: ReadonlySet<string> = new Set(ATLAS_TIME_OF_DAY_PROFILES);
const FOG_SET: ReadonlySet<string> = new Set(ATLAS_FOG_PRESETS);
const WEATHER_SET: ReadonlySet<string> = new Set(ATLAS_WEATHER_PRESETS);

const ALLOWED_ATMOSPHERE_KEYS: ReadonlySet<string> = new Set([
  'timeOfDay',
  'fogPreset',
  'fogDensity',
  'weather',
  'rainIntensity',
  'seed',
  'authority',
]);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return Math.round(value * 1000) / 1000;
}

export function resolveAtlasAtmosphereBudgetTier(
  presetId: string | undefined | null,
): AtlasAtmosphereBudgetTier {
  if (presetId === 'high') return 'high';
  if (presetId === 'balanced') return 'balanced';
  return 'low';
}

export function defaultAtlasAtmosphereState(): AtlasAtmosphereState {
  return {
    timeOfDay: 'day',
    fogPreset: 'none',
    fogDensity: 0,
    weather: 'clear',
    rainIntensity: 0,
    authority: ATLAS_ATMOSPHERE_AUTHORITY,
  };
}

export function normalizeAtlasAtmosphere(
  input: Partial<Omit<AtlasAtmosphereState, 'authority'>>,
): AtlasAtmosphereState {
  const timeOfDay: AtlasTimeOfDayProfile =
    input.timeOfDay && TIME_SET.has(input.timeOfDay) ? input.timeOfDay : 'day';
  const fogPreset: AtlasFogPreset =
    input.fogPreset && FOG_SET.has(input.fogPreset) ? input.fogPreset : 'none';
  const weather: AtlasWeatherPreset =
    input.weather && WEATHER_SET.has(input.weather) ? input.weather : 'clear';

  const defaultFog = fogPreset === 'dense' ? 0.85 : fogPreset === 'mist' ? 0.45 : 0;
  const fogDensity =
    fogPreset === 'none'
      ? 0
      : input.fogDensity !== undefined && Number.isFinite(input.fogDensity)
        ? clamp01(input.fogDensity)
        : defaultFog;

  const defaultRain = weather === 'storm' ? 0.9 : weather === 'rain' ? 0.55 : 0;
  const rainIntensity =
    weather === 'clear'
      ? 0
      : input.rainIntensity !== undefined && Number.isFinite(input.rainIntensity)
        ? clamp01(input.rainIntensity)
        : defaultRain;

  const seed =
    typeof input.seed === 'number' && Number.isFinite(input.seed) && input.seed >= 0
      ? Math.floor(input.seed) >>> 0
      : undefined;

  return {
    timeOfDay,
    fogPreset,
    fogDensity,
    weather,
    rainIntensity,
    ...(seed !== undefined ? { seed } : {}),
    authority: ATLAS_ATMOSPHERE_AUTHORITY,
  };
}

export function parseAtlasAtmosphere(raw: unknown): AtlasAtmosphereState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const timeOfDay =
    typeof row.timeOfDay === 'string' && TIME_SET.has(row.timeOfDay)
      ? (row.timeOfDay as AtlasTimeOfDayProfile)
      : null;
  const fogPreset =
    typeof row.fogPreset === 'string' && FOG_SET.has(row.fogPreset)
      ? (row.fogPreset as AtlasFogPreset)
      : null;
  const weather =
    typeof row.weather === 'string' && WEATHER_SET.has(row.weather)
      ? (row.weather as AtlasWeatherPreset)
      : null;
  if (!timeOfDay || !fogPreset || !weather) return null;
  if (row.fogDensity !== undefined && (typeof row.fogDensity !== 'number' || !Number.isFinite(row.fogDensity))) {
    return null;
  }
  if (row.rainIntensity !== undefined && (typeof row.rainIntensity !== 'number' || !Number.isFinite(row.rainIntensity))) {
    return null;
  }
  if (row.seed !== undefined && (typeof row.seed !== 'number' || !Number.isFinite(row.seed) || row.seed < 0)) {
    return null;
  }
  return normalizeAtlasAtmosphere({
    timeOfDay,
    fogPreset,
    fogDensity: typeof row.fogDensity === 'number' ? row.fogDensity : undefined,
    weather,
    rainIntensity: typeof row.rainIntensity === 'number' ? row.rainIntensity : undefined,
    seed: typeof row.seed === 'number' ? row.seed : undefined,
  });
}

export function serializeAtlasAtmosphere(state: AtlasAtmosphereState): AtlasAtmosphereState {
  return normalizeAtlasAtmosphere(state);
}

/** True if raw atmosphere object contains any non-allowlisted key (potential secret leak). */
export function atmosphereHasUnknownKeys(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  for (const key of Object.keys(raw as Record<string, unknown>)) {
    if (!ALLOWED_ATMOSPHERE_KEYS.has(key)) return true;
  }
  return false;
}

/** Deterministic FNV-1a 32-bit hash for string or numeric scene seeds. */
export function hashAtmosphereSeed(seed: string | number | undefined | null): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const u = Math.floor(Math.abs(seed)) >>> 0;
    return seed < 0 ? ((u ^ 0x9e3779b9) >>> 0) || 1 : u;
  }
  const text = typeof seed === 'string' && seed.length > 0 ? seed : 'sagatree-default-atmosphere';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/** Deterministic Mulberry32 PRNG for reproducible atmospheric scatter. */
export function createAtmospherePrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolve deterministic Three.js atmosphere & particle parameters from state + quality budget.
 * Strictly respects `low` / `balanced` / `high` ceilings and disables rain indoors.
 */
export function resolveAtlasAtmosphereRenderSpec(input: {
  readonly state: AtlasAtmosphereState | null | undefined;
  readonly presetId: string | undefined | null;
  readonly sceneSeed?: string | number | null;
  readonly indoor: boolean;
  /** Keep ortho-topdown satellite view crisp (never blanket-fog satellite maps). */
  readonly isTopDown?: boolean;
}): AtlasAtmosphereRenderSpec {
  const normalized = input.state ? normalizeAtlasAtmosphere(input.state) : defaultAtlasAtmosphereState();
  const budgetTier = resolveAtlasAtmosphereBudgetTier(input.presetId);
  const budget = ATLAS_ATMOSPHERE_BUDGETS[budgetTier];
  const effectiveSeed = hashAtmosphereSeed(normalized.seed ?? input.sceneSeed);
  const rng = createAtmospherePrng(effectiveSeed);

  const windAngle = rng() * Math.PI * 2;
  const rainActive = !input.indoor && normalized.weather !== 'clear' && budget.maxRainParticles > 0;
  const weatherWeight =
    normalized.weather === 'storm' ? 1.0 : normalized.weather === 'rain' ? 0.65 : 0;
  const intensityScale = Math.max(0, Math.min(1, normalized.rainIntensity));
  const rainParticleCount =
    rainActive && intensityScale > 0
      ? Math.max(
          1,
          Math.min(
            budget.maxRainParticles,
            Math.round(budget.maxRainParticles * Math.min(1, weatherWeight * (0.45 + 0.55 * intensityScale))),
          ),
        )
      : 0;

  let fogDensityMultiplier = 1.0;
  let fogMinExpDensity = 0;
  let fogTintBlend = 0;
  if (!input.indoor && !input.isTopDown && budget.enableFog) {
    if (normalized.fogPreset === 'mist' && normalized.fogDensity > 0) {
      const strength = Math.max(0.05, Math.min(1, normalized.fogDensity));
      fogDensityMultiplier = 1.0 + 1.65 * strength * budget.maxFogMultiplier;
      fogMinExpDensity = 0.0022 * strength * budget.maxFogMultiplier;
      fogTintBlend = 0.35 * strength;
    } else if (normalized.fogPreset === 'dense' && normalized.fogDensity > 0) {
      const strength = Math.max(0.05, Math.min(1, normalized.fogDensity));
      fogDensityMultiplier = 1.0 + 3.2 * strength * budget.maxFogMultiplier;
      fogMinExpDensity = 0.0052 * strength * budget.maxFogMultiplier;
      fogTintBlend = 0.62 * strength;
    }
    if (normalized.weather === 'storm') {
      fogDensityMultiplier = Math.max(fogDensityMultiplier, 1.0 + 0.85 * budget.maxFogMultiplier);
      fogTintBlend = Math.min(0.75, fogTintBlend + 0.2);
    } else if (normalized.weather === 'rain') {
      fogDensityMultiplier = Math.max(fogDensityMultiplier, 1.0 + 0.35 * budget.maxFogMultiplier);
      fogTintBlend = Math.min(0.6, fogTintBlend + 0.1);
    }
  }

  const overcastSun = input.indoor
    ? 1.0
    : normalized.weather === 'storm'
      ? 0.62
      : normalized.weather === 'rain'
        ? 0.78
        : normalized.fogPreset === 'dense'
          ? 0.82
          : 1.0;
  const overcastHemi = input.indoor
    ? 1.0
    : normalized.weather === 'storm'
      ? 1.12
      : normalized.weather === 'rain'
        ? 1.06
        : 1.0;

  const windMag = normalized.weather === 'storm' ? 0.36 : 0.11;

  return {
    timeOfDay: normalized.timeOfDay,
    fogPreset: normalized.fogPreset,
    weather: normalized.weather,
    budgetTier,
    authority: ATLAS_ATMOSPHERE_AUTHORITY,
    effectiveSeed,
    fogDensityMultiplier,
    fogMinExpDensity,
    fogTintBlend,
    sunIntensityScale: overcastSun,
    hemiIntensityScale: overcastHemi,
    rainParticleCount,
    rainOpacity: normalized.weather === 'storm' ? 0.56 : 0.42,
    rainFallSpeed: normalized.weather === 'storm' ? 1.55 : 1.05,
    rainWindSlantX: Math.cos(windAngle) * windMag,
    rainWindSlantZ: Math.sin(windAngle) * windMag,
    rainStreakLength: normalized.weather === 'storm' ? 1.25 : 0.85,
    enableAnimatedRain: rainActive && budget.enableAnimatedRain,
  };
}
