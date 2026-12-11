/**
 * aiberto-tools navigate allowlist — ClientAction routes only (AIB-06 / #1129).
 * Location: server/src/application/aiberto-tools/navigate-allowlist.ts
 *
 * Deny-by-default: anything not matched is INVALID_ARGS / DENY.
 * Mirrors user-clickable shell routes (library, saga sections, lore panes, create forges).
 * Canonical saga path: `/sagas/SA-XXXXX/overview` (see pathForSagaSection).
 */

export type AibertoClientNavigateAction = {
  readonly type: 'app.navigate';
  readonly path: string;
};

export type AibertoNavRouteGroupId =
  | 'library'
  | 'saga'
  | 'lore'
  | 'session'
  | 'live'
  | 'create'
  | 'settings'
  | 'entities';

export type ResolveNavigateOptions = {
  /** When route is a section shorthand (e.g. "overview"), bind to this saga. */
  readonly sagaPublicId?: string;
  /** User-disabled navigate families from Aiberto settings. */
  readonly disabledNavRouteGroups?: readonly string[];
};

export function classifyNavigateRouteGroup(path: string): AibertoNavRouteGroupId | null {
  if (
    path.startsWith('/library') ||
    path === '/sagas' ||
    path === '/character-editor' ||
    path === '/session-join' ||
    path === '/download' ||
    path === '/marketplace'
  ) {
    return 'library';
  }
  if (path.startsWith('/settings') || path === '/') return 'settings';
  if (
    path.startsWith('/items/create') ||
    path.startsWith('/looks/create') ||
    path.startsWith('/npc-creatures/create') ||
    path === '/sagas/new' ||
    path === '/story-definitions/new' ||
    path.startsWith('/story-definitions/')
  ) {
    return 'create';
  }
  if (/\/live\//i.test(path)) return 'live';
  if (/\/sessions\//i.test(path)) return 'session';
  if (/\/lore\//i.test(path)) return 'lore';
  if (path.startsWith('/sagas/')) return 'saga';
  if (
    path.startsWith('/characters/') ||
    path.startsWith('/items/') ||
    path.startsWith('/looks/') ||
    path.startsWith('/npc-creatures/') ||
    path.startsWith('/library/worlds/')
  ) {
    return 'entities';
  }
  return null;
}

const STATIC_PATHS = new Set([
  '/',
  '/library',
  '/library/player-characters',
  '/library/npc-creatures',
  '/library/sagas',
  '/library/adventures',
  '/library/worlds',
  '/library/items',
  '/library/looks',
  '/character-editor',
  '/sagas',
  '/sagas/new',
  '/story-definitions/new',
  '/items/create',
  '/looks/create',
  '/npc-creatures/create',
  '/marketplace',
  '/settings/profile',
  '/settings/appearance',
  '/settings/notifications',
  '/settings/audio-video',
  '/settings/language',
  '/settings/ai',
  '/settings/aiberto',
  '/settings/providers',
  '/settings/account',
  '/settings/danger',
  '/download',
  '/session-join',
]);

/** Legacy aliases normalized to canonical allowlisted paths. */
const ALIASES: Record<string, string> = {
  home: '/',
  dashboard: '/',
  library: '/library/player-characters',
  characters: '/library/player-characters',
  'character-editor': '/character-editor',
  'new-character': '/character-editor',
  'neuer-charakter': '/character-editor',
  sagas: '/library/sagas',
  adventures: '/library/sagas',
  'new-saga': '/sagas/new',
  'neue-saga': '/sagas/new',
  'new-adventure': '/sagas/new',
  worlds: '/library/worlds',
  items: '/library/items',
  looks: '/library/looks',
  npcs: '/library/npc-creatures',
  marketplace: '/marketplace',
  marktplatz: '/marketplace',
  profile: '/settings/profile',
  settings: '/settings/profile',
  ai: '/settings/ai',
  aiberto: '/settings/aiberto',
  organize: '/settings/ai',
};

const SAGA_SECTIONS = new Set([
  'overview',
  'characters',
  'world',
  'map',
  'npc-creatures',
  'items',
  'quests',
  'lore',
  'sessions',
  'settings',
]);

const LORE_PANES = new Set(['wiki', 'relationships', 'chronicle', 'canvas', 'notes']);
const SESSION_PHASES = new Set(['prepare', 'lobby', 'recap']);
const LIVE_VIEWS = new Set(['gamemaster', 'player', 'display', 'viewer', 'director']);

const SA_RE = /^SA-[A-Z0-9]+$/i;

function normalizeSagaPublicId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim().toUpperCase();
  return SA_RE.test(id) ? id : null;
}

function normalizePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const noHash = trimmed.split('#')[0] ?? trimmed;
  const noQuery = noHash.split('?')[0] ?? noHash;
  let path = noQuery.trim();
  if (!path.startsWith('/')) {
    const alias = ALIASES[path.toLowerCase()];
    if (alias) return alias;
    path = `/${path}`;
  }
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path;
}

/**
 * Rewrite model shorthand into canonical shell paths before allowlist match.
 * Examples:
 * - SA-ABCDE → /sagas/SA-ABCDE/overview
 * - SA-ABCDE/overview → /sagas/SA-ABCDE/overview
 * - saga/SA-ABCDE/overview → /sagas/SA-ABCDE/overview
 * - saga-sections/overview + sagaPublicId → /sagas/{id}/overview
 * - overview + sagaPublicId → /sagas/{id}/overview
 */
export function canonicalizeNavigateRoute(
  routeRaw: string,
  options: ResolveNavigateOptions = {},
): string {
  const sagaFromOpts = normalizeSagaPublicId(options.sagaPublicId);
  let raw = routeRaw.trim();
  if (!raw) return '';

  // Drop leading "route:" noise models sometimes emit.
  raw = raw.replace(/^route:\s*/i, '');

  // Bare public id → saga overview.
  if (SA_RE.test(raw)) {
    return `/sagas/${raw.toUpperCase()}/overview`;
  }

  // SA-XXX/section[/pane]
  {
    const m = raw.match(/^(SA-[A-Z0-9]+)\/([^/]+)(?:\/([^/]+))?$/i);
    if (m) {
      const id = m[1].toUpperCase();
      const section = m[2].toLowerCase();
      const pane = m[3]?.toLowerCase();
      return pane ? `/sagas/${id}/${section}/${pane}` : `/sagas/${id}/${section}`;
    }
  }

  // saga/SA-XXX[/section[/pane]] or saga-sections/SA-XXX/...
  {
    const m = raw.match(/^\/?(?:saga|sagas|saga-sections)\/(SA-[A-Z0-9]+)(?:\/([^/]+)(?:\/([^/]+))?)?$/i);
    if (m) {
      const id = m[1].toUpperCase();
      const section = (m[2] ?? 'overview').toLowerCase();
      const pane = m[3]?.toLowerCase();
      return pane ? `/sagas/${id}/${section}/${pane}` : `/sagas/${id}/${section}`;
    }
  }

  // saga/overview or saga-sections/overview (+ optional sagaPublicId)
  {
    const m = raw.match(/^\/?(?:saga|sagas|saga-sections)\/([^/]+)(?:\/([^/]+))?$/i);
    if (m && !SA_RE.test(m[1])) {
      const section = m[1].toLowerCase();
      const pane = m[2]?.toLowerCase();
      if (sagaFromOpts && (SAGA_SECTIONS.has(section) || section === 'lore')) {
        return pane ? `/sagas/${sagaFromOpts}/${section}/${pane}` : `/sagas/${sagaFromOpts}/${section}`;
      }
    }
  }

  // Bare section name with sagaPublicId: overview, characters, lore/wiki, …
  if (sagaFromOpts) {
    const bare = raw.replace(/^\//, '');
    if (SAGA_SECTIONS.has(bare.toLowerCase())) {
      return `/sagas/${sagaFromOpts}/${bare.toLowerCase()}`;
    }
    const lore = bare.match(/^lore\/([^/]+)$/i);
    if (lore && LORE_PANES.has(lore[1].toLowerCase())) {
      return `/sagas/${sagaFromOpts}/lore/${lore[1].toLowerCase()}`;
    }
    if (bare.toLowerCase() === 'map') {
      return `/sagas/${sagaFromOpts}/world/map`;
    }
  }

  return normalizePath(raw);
}

/**
 * Validate navigate target. Rejects protocol-relative, absolute URLs, and unknown paths.
 */
export function resolveNavigateAllowlist(
  routeRaw: unknown,
  options: ResolveNavigateOptions = {},
):
  | { ok: true; action: AibertoClientNavigateAction }
  | { ok: false; code: 'INVALID_ARGS'; message: string } {
  if (typeof routeRaw !== 'string') {
    return {
      ok: false,
      code: 'INVALID_ARGS',
      message: 'app.navigate erfordert route als Zeichenkette.',
    };
  }
  const raw = routeRaw.trim();
  if (!raw || raw.length > 240) {
    return { ok: false, code: 'INVALID_ARGS', message: 'Ungültige Navigations-Route.' };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) || raw.startsWith('//') || raw.includes('..')) {
    return { ok: false, code: 'INVALID_ARGS', message: 'Route nicht in der Allowlist.' };
  }

  const path = canonicalizeNavigateRoute(raw, options);
  if (!path) {
    return { ok: false, code: 'INVALID_ARGS', message: 'Ungültige Navigations-Route.' };
  }

  // Helpful deny when model forgot the saga id on a section shorthand.
  const bareSection = raw.replace(/^\//, '').toLowerCase();
  if (
    !path.startsWith('/sagas/') &&
    (SAGA_SECTIONS.has(bareSection) ||
      /^(saga|sagas|saga-sections)\//i.test(raw.replace(/^\//, '')))
  ) {
    return {
      ok: false,
      code: 'INVALID_ARGS',
      message:
        'Saga-Navigation braucht die Public-ID: route="/sagas/SA-XXXXX/overview" (oder sagaPublicId + route="overview"). Zuerst project.list nutzen.',
    };
  }

  const disabledNav = new Set(
    (options.disabledNavRouteGroups ?? [])
      .filter((g): g is string => typeof g === 'string')
      .map((g) => g.trim().toLowerCase()),
  );
  const maybeDenyNavGroup = (
    actionPath: string,
  ): { ok: true; action: AibertoClientNavigateAction } | { ok: false; code: 'INVALID_ARGS'; message: string } => {
    const group = classifyNavigateRouteGroup(actionPath);
    if (group && disabledNav.has(group)) {
      return {
        ok: false,
        code: 'INVALID_ARGS',
        message: `Routen-Gruppe „${group}“ ist in den Aiberto-Einstellungen deaktiviert.`,
      };
    }
    return { ok: true, action: { type: 'app.navigate', path: actionPath } };
  };

  if (STATIC_PATHS.has(path)) {
    return maybeDenyNavGroup(path);
  }
  if (/^\/characters\/CH-[A-Z0-9]+(?:\/edit)?$/i.test(path)) {
    return maybeDenyNavGroup(path);
  }
  if (/^\/items\/IT-[A-Z0-9]+$/i.test(path) || /^\/items\/[^/]+$/i.test(path)) {
    if (!path.startsWith('/items/create')) {
      return maybeDenyNavGroup(path);
    }
  }
  if (/^\/items\/create\/new\/[^/]+$/i.test(path)) {
    return maybeDenyNavGroup(path);
  }
  if (/^\/looks\/[^/]+$/i.test(path) && path !== '/looks/create') {
    return maybeDenyNavGroup(path);
  }
  if (/^\/npc-creatures\/NPCC?-[A-Z0-9]+$/i.test(path) || /^\/npc-creatures\/[^/]+$/i.test(path)) {
    if (!path.startsWith('/npc-creatures/create')) {
      return maybeDenyNavGroup(path);
    }
  }
  if (/^\/library\/worlds\/WO-[A-Z0-9]+\/map$/i.test(path)) {
    return maybeDenyNavGroup(path);
  }
  if (/^\/story-definitions\/[^/]+\/edit$/i.test(path)) {
    return maybeDenyNavGroup(path);
  }

  const sagaOnly = path.match(/^\/sagas\/(SA-[A-Z0-9]+)$/i);
  if (sagaOnly) {
    const id = sagaOnly[1].toUpperCase();
    return maybeDenyNavGroup(`/sagas/${id}/overview`);
  }
  const sagaSection = path.match(/^\/sagas\/(SA-[A-Z0-9]+)\/([^/]+)(?:\/([^/]+))?$/i);
  if (sagaSection) {
    const id = sagaSection[1].toUpperCase();
    const section = sagaSection[2].toLowerCase();
    const pane = sagaSection[3]?.toLowerCase();
    const canonical = pane ? `/sagas/${id}/${section}/${pane}` : `/sagas/${id}/${section}`;
    if (section === 'world' && pane === 'map') {
      return maybeDenyNavGroup(canonical);
    }
    if (section === 'lore' && pane && LORE_PANES.has(pane)) {
      return maybeDenyNavGroup(canonical);
    }
    if (SAGA_SECTIONS.has(section) && !pane) {
      return maybeDenyNavGroup(canonical);
    }
  }

  const sessionPhase = path.match(
    /^\/sagas\/(SA-[A-Z0-9]+)\/sessions\/(SE-[A-Z0-9]+)\/(prepare|lobby|recap)$/i,
  );
  if (sessionPhase && SESSION_PHASES.has(sessionPhase[3].toLowerCase())) {
    const p = `/sagas/${sessionPhase[1].toUpperCase()}/sessions/${sessionPhase[2].toUpperCase()}/${sessionPhase[3].toLowerCase()}`;
    return maybeDenyNavGroup(p);
  }
  const sessionLive = path.match(
    /^\/sagas\/(SA-[A-Z0-9]+)\/sessions\/(SE-[A-Z0-9]+)\/live\/(gamemaster|player|display|viewer|director)(?:\/(CH-[A-Z0-9]+))?$/i,
  );
  if (sessionLive && LIVE_VIEWS.has(sessionLive[3].toLowerCase())) {
    const base = `/sagas/${sessionLive[1].toUpperCase()}/sessions/${sessionLive[2].toUpperCase()}/live/${sessionLive[3].toLowerCase()}`;
    const pathOut = sessionLive[4] ? `${base}/${sessionLive[4].toUpperCase()}` : base;
    return maybeDenyNavGroup(pathOut);
  }
  const sessionRoot = path.match(/^\/sagas\/(SA-[A-Z0-9]+)\/sessions\/(SE-[A-Z0-9]+)$/i);
  if (sessionRoot) {
    return maybeDenyNavGroup(
      `/sagas/${sessionRoot[1].toUpperCase()}/sessions/${sessionRoot[2].toUpperCase()}`,
    );
  }

  return { ok: false, code: 'INVALID_ARGS', message: 'Route nicht in der Allowlist.' };
}
