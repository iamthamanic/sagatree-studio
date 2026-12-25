/**
 * Shared constants, types, and label helpers for GmQuickImproToolbox sub-panels (TOOL-02).
 * Zero React imports.
 * Location: src/app/session/playtable/impro/impro-helpers.ts
 */
import type { TravelBiome, TravelMode } from '../../../../domains/world/live-tools';

export type ImproSection = 'npc' | 'shop' | 'travel' | 'encounter' | 'timer';

export const IMPRO_SECTIONS: readonly ImproSection[] = [
  'npc',
  'shop',
  'travel',
  'encounter',
  'timer',
];

export function isImproSection(value: string): value is ImproSection {
  return (IMPRO_SECTIONS as readonly string[]).includes(value);
}

export const SECTION_ITEMS: readonly {
  readonly id: ImproSection;
  readonly labelKey:
    | 'common.liveTools.gm.sections.npc'
    | 'common.liveTools.gm.sections.shopLoot'
    | 'common.liveTools.gm.sections.travel'
    | 'common.liveTools.gm.sections.encounter'
    | 'common.liveTools.gm.sections.timer';
}[] = [
  { id: 'npc', labelKey: 'common.liveTools.gm.sections.npc' },
  { id: 'shop', labelKey: 'common.liveTools.gm.sections.shopLoot' },
  { id: 'travel', labelKey: 'common.liveTools.gm.sections.travel' },
  { id: 'encounter', labelKey: 'common.liveTools.gm.sections.encounter' },
  { id: 'timer', labelKey: 'common.liveTools.gm.sections.timer' },
];

export const BIOME_OPTIONS: readonly TravelBiome[] = [
  'auto',
  'gras',
  'wald',
  'sumpf',
  'fels',
  'schnee',
  'sand',
  'wasser',
  'stadt',
  'erde',
];

export const TRAVEL_MODES: readonly TravelMode[] = [
  'foot',
  'mount',
  'wagon',
  'ship',
  'vehicle',
  'airship',
];

export const EMPTY_NAMING_TAGS: readonly string[] = [];

export const SELECT_CLS =
  'min-h-11 w-full min-w-0 rounded-md border border-input bg-input-background px-2 text-xs text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30';

export const TOOLTIP_STYLE = {
  backgroundColor: 'var(--popover)',
  borderColor: 'var(--border)',
  borderRadius: '8px',
  color: 'var(--popover-foreground)',
  fontSize: '12px',
} as const;

export const TOOLTIP_TEXT_STYLE = {
  color: 'var(--popover-foreground)',
} as const;

export function parseBoundedInt(raw: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function genreLabelKey(genre: string) {
  switch (genre) {
    case 'sci-fi':
      return 'common.liveTools.gm.genres.sci-fi' as const;
    case 'cyberpunk':
      return 'common.liveTools.gm.genres.cyberpunk' as const;
    case 'horror':
      return 'common.liveTools.gm.genres.horror' as const;
    case 'historical':
      return 'common.liveTools.gm.genres.historical' as const;
    case 'custom':
      return 'common.liveTools.gm.genres.custom' as const;
    case 'fantasy':
    default:
      return 'common.liveTools.gm.genres.fantasy' as const;
  }
}

export function biomeLabelKey(biome: TravelBiome) {
  switch (biome) {
    case 'auto':
      return 'common.liveTools.gm.travel.biomes.auto' as const;
    case 'gras':
      return 'common.liveTools.gm.travel.biomes.gras' as const;
    case 'wald':
      return 'common.liveTools.gm.travel.biomes.wald' as const;
    case 'sumpf':
      return 'common.liveTools.gm.travel.biomes.sumpf' as const;
    case 'fels':
      return 'common.liveTools.gm.travel.biomes.fels' as const;
    case 'schnee':
      return 'common.liveTools.gm.travel.biomes.schnee' as const;
    case 'sand':
      return 'common.liveTools.gm.travel.biomes.sand' as const;
    case 'wasser':
      return 'common.liveTools.gm.travel.biomes.wasser' as const;
    case 'stadt':
      return 'common.liveTools.gm.travel.biomes.stadt' as const;
    case 'erde':
      return 'common.liveTools.gm.travel.biomes.erde' as const;
  }
}

export function travelModeLabelKey(mode: TravelMode) {
  switch (mode) {
    case 'foot':
      return 'common.liveTools.gm.travel.modes.foot' as const;
    case 'mount':
      return 'common.liveTools.gm.travel.modes.mount' as const;
    case 'wagon':
      return 'common.liveTools.gm.travel.modes.wagon' as const;
    case 'ship':
      return 'common.liveTools.gm.travel.modes.ship' as const;
    case 'vehicle':
      return 'common.liveTools.gm.travel.modes.vehicle' as const;
    case 'airship':
      return 'common.liveTools.gm.travel.modes.airship' as const;
  }
}

export function enemyRoleLabelKey(role: 'standard' | 'elite' | 'boss') {
  switch (role) {
    case 'elite':
      return 'common.liveTools.gm.encounter.roles.elite' as const;
    case 'boss':
      return 'common.liveTools.gm.encounter.roles.boss' as const;
    case 'standard':
    default:
      return 'common.liveTools.gm.encounter.roles.standard' as const;
  }
}
