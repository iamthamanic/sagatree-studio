/**
 * aiberto-prefs — local layout + appearance prefs for Aiberto companion (no chat text).
 * Location: src/app/ai-assistant/aiberto-prefs.ts
 */

import { parseAibertoTier, type AibertoTier } from '../../domains/ai-providers/aiberto-tier-contract';
import {
  normalizeAibertoHex,
  type AibertoColorVariant,
} from './mascot/aiberto-palette';

export const AIBERTO_PREFS_KEY = 'sagatree-aiberto-prefs';

export const AIBERTO_DOCK_MIN_PX = 320;
export const AIBERTO_DOCK_MAX_PX = 520;
export const AIBERTO_DOCK_DEFAULT_PX = 380;

export type AibertoPrefs = {
  open: boolean;
  widthPx: number;
  /** First-run hatch complete — false shows galaxy egg until intro modal. */
  hatched: boolean;
  colorVariant: AibertoColorVariant;
  customHex: string;
  /** Zauberhut — null = Standard dunkelblau */
  hatHex: string | null;
  /** Hutgürtel — null = aus Körpervariante */
  bandHex: string | null;
  /** Hutsterne — null = aus Körpervariante */
  starHex: string | null;
  /** Augen — null = Standard dunkel */
  eyeHex: string | null;
  playfulGestures: boolean;
  mouseFollow: boolean;
  reduceMotion: boolean;
  /** Active Aiberto capability tier (default novice — works offline without API key). */
  tier: AibertoTier;
};

type PrefsListener = () => void;
const prefsListeners = new Set<PrefsListener>();

export function subscribeAibertoPrefs(listener: PrefsListener): () => void {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}

function emitPrefs(): void {
  for (const listener of prefsListeners) listener();
}

export function clampAibertoDockWidth(widthPx: number): number {
  if (!Number.isFinite(widthPx)) return AIBERTO_DOCK_DEFAULT_PX;
  return Math.min(AIBERTO_DOCK_MAX_PX, Math.max(AIBERTO_DOCK_MIN_PX, Math.round(widthPx)));
}

export function defaultAibertoPrefs(): AibertoPrefs {
  return {
    open: false,
    widthPx: AIBERTO_DOCK_DEFAULT_PX,
    hatched: false,
    colorVariant: 'custom',
    customHex: '#06B6D4',
    hatHex: null,
    bandHex: null,
    starHex: null,
    eyeHex: null,
    playfulGestures: true,
    mouseFollow: true,
    reduceMotion: false,
    tier: 'novice',
  };
}

function parseVariant(value: unknown): AibertoColorVariant {
  if (value === 'gold' || value === 'custom' || value === 'cyan') return value;
  return 'cyan';
}

function parseOptionalHex(value: unknown): string | null {
  if (value == null || value === '') return null;
  return normalizeAibertoHex(String(value));
}

export function readAibertoPrefs(): AibertoPrefs {
  const defaults = defaultAibertoPrefs();
  try {
    const raw = localStorage.getItem(AIBERTO_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults;
    const record = parsed as Partial<AibertoPrefs>;
    const customHex = normalizeAibertoHex(String(record.customHex ?? defaults.customHex))
      ?? defaults.customHex;
    // Existing installs without `hatched` already know Aiberto — skip egg intro.
    const hatched = typeof record.hatched === 'boolean' ? record.hatched : true;
    return {
      open: Boolean(record.open),
      widthPx: clampAibertoDockWidth(
        typeof record.widthPx === 'number' ? record.widthPx : defaults.widthPx,
      ),
      hatched,
      colorVariant: parseVariant(record.colorVariant),
      customHex,
      hatHex: parseOptionalHex(record.hatHex),
      bandHex: parseOptionalHex(record.bandHex),
      starHex: parseOptionalHex(record.starHex),
      eyeHex: parseOptionalHex(record.eyeHex),
      playfulGestures:
        typeof record.playfulGestures === 'boolean'
          ? record.playfulGestures
          : defaults.playfulGestures,
      mouseFollow:
        typeof record.mouseFollow === 'boolean' ? record.mouseFollow : defaults.mouseFollow,
      reduceMotion:
        typeof record.reduceMotion === 'boolean' ? record.reduceMotion : defaults.reduceMotion,
      tier: parseAibertoTier(record.tier),
    };
  } catch {
    return defaults;
  }
}

export function writeAibertoPrefs(prefs: AibertoPrefs): void {
  try {
    const customHex = normalizeAibertoHex(prefs.customHex) ?? defaultAibertoPrefs().customHex;
    localStorage.setItem(
      AIBERTO_PREFS_KEY,
      JSON.stringify({
        open: Boolean(prefs.open),
        widthPx: clampAibertoDockWidth(prefs.widthPx),
        hatched: Boolean(prefs.hatched),
        colorVariant: parseVariant(prefs.colorVariant),
        customHex,
        hatHex: parseOptionalHex(prefs.hatHex),
        bandHex: parseOptionalHex(prefs.bandHex),
        starHex: parseOptionalHex(prefs.starHex),
        eyeHex: parseOptionalHex(prefs.eyeHex),
        playfulGestures: Boolean(prefs.playfulGestures),
        mouseFollow: Boolean(prefs.mouseFollow),
        reduceMotion: Boolean(prefs.reduceMotion),
        tier: parseAibertoTier(prefs.tier),
      }),
    );
    emitPrefs();
  } catch {
    // private mode / quota — ignore
  }
}

export function patchAibertoPrefs(patch: Partial<AibertoPrefs>): AibertoPrefs {
  const next = { ...readAibertoPrefs(), ...patch };
  writeAibertoPrefs(next);
  return next;
}
