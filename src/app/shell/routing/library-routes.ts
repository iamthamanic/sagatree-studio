/**
 * Library tab & Homebrew route helpers — extracted from routes.ts to keep routes.ts under 800 LOC.
 * Location: src/app/shell/routing/library-routes.ts
 */

/** Library entity tabs — `adventures` is the Sagas tab in the UI. */
export type LibraryTabId =
  | 'characters'
  | 'npcs'
  | 'adventures'
  | 'worlds'
  | 'items'
  | 'looks'
  | 'homebrew';

/** Canonical slash segments under `/library/…` (History API router). */
export const LIBRARY_TAB_PATH_SEGMENTS: Record<LibraryTabId, string> = {
  characters: 'player-characters',
  npcs: 'npc-creatures',
  adventures: 'sagas',
  worlds: 'worlds',
  items: 'items',
  looks: 'mods',
  homebrew: 'homebrew',
};

/** Path segment + legacy query aliases (`?tab=` / old names). */
const LIBRARY_TAB_ALIASES: Record<string, LibraryTabId> = {
  characters: 'characters',
  charaktere: 'characters',
  'player-characters': 'characters',
  'player-character': 'characters',
  npcs: 'npcs',
  'npc-creatures': 'npcs',
  adventures: 'adventures',
  sagas: 'adventures',
  worlds: 'worlds',
  welten: 'worlds',
  items: 'items',
  looks: 'looks',
  mods: 'looks',
  homebrew: 'homebrew',
};

function normalizeLibraryPathname(pathname: string): string {
  const raw = pathname.trim() || '/';
  return raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

export function parseLibraryTabParam(raw: string | null | undefined): LibraryTabId | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  // Own-property only — avoid Object.prototype keys like `constructor`.
  if (!Object.prototype.hasOwnProperty.call(LIBRARY_TAB_ALIASES, key)) {
    return null;
  }
  return LIBRARY_TAB_ALIASES[key] ?? null;
}

/**
 * Resolve library tab from pathname (`/library`, `/library/sagas`, …).
 * Returns null when the path is not a library route.
 */
export function parseLibraryTabFromPathname(pathname: string): LibraryTabId | null {
  const path = normalizeLibraryPathname(pathname);
  if (path === '/library') return 'characters';
  const match = path.match(/^\/library\/([^/]+)$/);
  if (!match) return null;
  return parseLibraryTabParam(match[1] ?? '');
}

/** Deep-link into Bibliothek tab via slash path (e.g. `/library/player-characters`). */
export function pathForLibraryTab(tab: LibraryTabId = 'characters'): string {
  return `/library/${LIBRARY_TAB_PATH_SEGMENTS[tab]}`;
}

/** Library → Homebrew → Pack editor (#1502 HB-03). */
export function pathForHomebrewEdit(packPublicId: string): string {
  const safe = encodeURIComponent(packPublicId.trim());
  return `/library/homebrew/${safe}/edit`;
}
