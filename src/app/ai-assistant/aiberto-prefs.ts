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
export const AIBERTO_DEFAULT_NAME = 'Aiberto';
export const AIBERTO_MAX_NAME_LEN = 32;

export function sanitizeAibertoName(raw: unknown): string {
  if (typeof raw !== 'string') return AIBERTO_DEFAULT_NAME;
  const bounded = raw.slice(0, 512);
  let cleaned = '';
  for (const ch of bounded) {
    const code = ch.codePointAt(0) ?? 0;
    const isControl = code < 0x20 || (code >= 0x7f && code <= 0x9f);
    const isBidiOrZw =
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0xfeff;
    if (!isControl && !isBidiOrZw) cleaned += ch;
  }
  const trimmed = Array.from(cleaned.trim()).slice(0, AIBERTO_MAX_NAME_LEN).join('').trim();
  return trimmed || AIBERTO_DEFAULT_NAME;
}

export type AibertoPrefs = {
  open: boolean;
  widthPx: number;
  /** First-run hatch complete — false shows galaxy egg until intro modal. */
  hatched: boolean;
  /** Optional user-chosen display name (sanitized, max 32 chars). */
  customName: string;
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
    customName: AIBERTO_DEFAULT_NAME,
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
  if (typeof value !== 'string' || value === '' || value.length > 32) return null;
  return normalizeAibertoHex(value);
}

export function readAibertoPrefs(): AibertoPrefs {
  const defaults = defaultAibertoPrefs();
  try {
    const raw = localStorage.getItem(AIBERTO_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults;
    const record = parsed as Partial<AibertoPrefs>;
    const rawCustomHex = typeof record.customHex === 'string' && record.customHex.length <= 32
      ? record.customHex
      : defaults.customHex;
    const customHex = normalizeAibertoHex(rawCustomHex) ?? defaults.customHex;
    // Existing installs without `hatched` already know Aiberto — skip egg intro.
    const hatched =
      record.hatched === undefined
        ? true
        : typeof record.hatched === 'boolean'
          ? record.hatched
          : defaults.hatched;
    return {
      open: Boolean(record.open),
      widthPx: clampAibertoDockWidth(
        typeof record.widthPx === 'number' ? record.widthPx : defaults.widthPx,
      ),
      hatched,
      customName: sanitizeAibertoName(record.customName),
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

export function writeAibertoPrefs(prefs: AibertoPrefs): AibertoPrefs {
  const sanitized: AibertoPrefs = {
    open: Boolean(prefs.open),
    widthPx: clampAibertoDockWidth(prefs.widthPx),
    hatched: Boolean(prefs.hatched),
    customName: sanitizeAibertoName(prefs.customName),
    colorVariant: parseVariant(prefs.colorVariant),
    customHex: normalizeAibertoHex(prefs.customHex) ?? defaultAibertoPrefs().customHex,
    hatHex: parseOptionalHex(prefs.hatHex),
    bandHex: parseOptionalHex(prefs.bandHex),
    starHex: parseOptionalHex(prefs.starHex),
    eyeHex: parseOptionalHex(prefs.eyeHex),
    playfulGestures: Boolean(prefs.playfulGestures),
    mouseFollow: Boolean(prefs.mouseFollow),
    reduceMotion: Boolean(prefs.reduceMotion),
    tier: parseAibertoTier(prefs.tier),
  };
  try {
    localStorage.setItem(AIBERTO_PREFS_KEY, JSON.stringify(sanitized));
    emitPrefs();
  } catch {
    // private mode / quota — ignore
  }
  return sanitized;
}

export function patchAibertoPrefs(patch: Partial<AibertoPrefs>): AibertoPrefs {
  const next = { ...readAibertoPrefs(), ...patch };
  return writeAibertoPrefs(next);
}
