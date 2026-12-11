/**
 * aiberto-prefs — local layout + appearance prefs for Aiberto companion (no chat text).
 * Location: src/app/ai-assistant/aiberto-prefs.ts
 */

import {
  normalizeAibertoHex,
  type AibertoColorVariant,
} from './mascot/aiberto-palette';
import {
  allAibertoCatalogToolIds,
  allAibertoNavRouteGroupIds,
  type AibertoCatalogToolId,
  type AibertoNavRouteGroupId,
} from './aiberto-tool-catalog';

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
  /** Empty = all tools enabled (default). */
  disabledToolIds: AibertoCatalogToolId[];
  /** Empty = all navigate route groups enabled (default). */
  disabledNavRouteGroups: AibertoNavRouteGroupId[];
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
    disabledToolIds: [],
    disabledNavRouteGroups: [],
  };
}

function parseDisabledToolIds(value: unknown): AibertoCatalogToolId[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(allAibertoCatalogToolIds());
  const out: AibertoCatalogToolId[] = [];
  for (const item of value) {
    if (typeof item === 'string' && known.has(item as AibertoCatalogToolId)) {
      out.push(item as AibertoCatalogToolId);
    }
  }
  return out;
}

function parseDisabledNavGroups(value: unknown): AibertoNavRouteGroupId[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(allAibertoNavRouteGroupIds());
  const out: AibertoNavRouteGroupId[] = [];
  for (const item of value) {
    if (typeof item === 'string' && known.has(item as AibertoNavRouteGroupId)) {
      out.push(item as AibertoNavRouteGroupId);
    }
  }
  return out;
}

export function isAibertoToolEnabled(
  toolId: AibertoCatalogToolId,
  prefs: AibertoPrefs = readAibertoPrefs(),
): boolean {
  return !prefs.disabledToolIds.includes(toolId);
}

export function isAibertoNavRouteGroupEnabled(
  groupId: AibertoNavRouteGroupId,
  prefs: AibertoPrefs = readAibertoPrefs(),
): boolean {
  return !prefs.disabledNavRouteGroups.includes(groupId);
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
    const parsed = JSON.parse(raw) as Partial<AibertoPrefs>;
    const customHex = normalizeAibertoHex(String(parsed.customHex ?? defaults.customHex))
      ?? defaults.customHex;
    // Existing installs without `hatched` already know Aiberto — skip egg intro.
    const hatched = typeof parsed.hatched === 'boolean' ? parsed.hatched : true;
    return {
      open: Boolean(parsed.open),
      widthPx: clampAibertoDockWidth(
        typeof parsed.widthPx === 'number' ? parsed.widthPx : defaults.widthPx,
      ),
      hatched,
      colorVariant: parseVariant(parsed.colorVariant),
      customHex,
      hatHex: parseOptionalHex(parsed.hatHex),
      bandHex: parseOptionalHex(parsed.bandHex),
      starHex: parseOptionalHex(parsed.starHex),
      eyeHex: parseOptionalHex(parsed.eyeHex),
      playfulGestures:
        typeof parsed.playfulGestures === 'boolean'
          ? parsed.playfulGestures
          : defaults.playfulGestures,
      mouseFollow:
        typeof parsed.mouseFollow === 'boolean' ? parsed.mouseFollow : defaults.mouseFollow,
      reduceMotion:
        typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : defaults.reduceMotion,
      disabledToolIds: parseDisabledToolIds(parsed.disabledToolIds),
      disabledNavRouteGroups: parseDisabledNavGroups(parsed.disabledNavRouteGroups),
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
        disabledToolIds: parseDisabledToolIds(prefs.disabledToolIds),
        disabledNavRouteGroups: parseDisabledNavGroups(prefs.disabledNavRouteGroups),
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
