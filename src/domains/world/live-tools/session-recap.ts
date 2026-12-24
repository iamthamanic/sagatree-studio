/**
 * Deterministic 3-point Session Recap ("Wo waren wir?") builder (TOOL-01).
 * Zero LLM. Defense-in-depth GM-spoiler filtering when viewerRole !== 'gm'.
 * Location: src/domains/world/live-tools/session-recap.ts
 */
import { normalizeLiveToolsLocale, type LiveToolsLocale } from './rng.ts';

export type RecapViewerRole = 'gm' | 'player' | 'spectator';

export type RecapInputEntry = {
  readonly id?: string;
  readonly summary: string;
  readonly visibility?: string | null;
  readonly kind?: string | null;
};

export type BuildDeterministicRecapInput = {
  readonly viewerRole: RecapViewerRole;
  readonly sessionName?: string | null;
  readonly locationName?: string | null;
  readonly recentHighlights?: readonly RecapInputEntry[] | null;
  readonly recentRollsCount?: number | null;
  readonly recentCombatsCount?: number | null;
  readonly newItems?: readonly RecapInputEntry[] | null;
  readonly recentLoreEntries?: readonly RecapInputEntry[] | null;
  readonly openDeadlines?: readonly RecapInputEntry[] | null;
  readonly locale?: string | null;
};

export type RecapPoint = {
  readonly category: 'scene' | 'action' | 'leads';
  readonly heading: string;
  readonly text: string;
};

export type DeterministicSessionRecap = {
  readonly locale: LiveToolsLocale;
  readonly viewerRole: RecapViewerRole;
  readonly locationSummary: string;
  readonly points: readonly [RecapPoint, RecapPoint, RecapPoint];
  readonly recentRollsCount: number;
  readonly recentCombatsCount: number;
  readonly newItemsCount: number;
  readonly openDeadlines: readonly string[];
};

const PLAYER_VISIBLE_SCOPES = new Set(['party', 'public', 'shared', 'public_candidate']);

function isVisibleToViewer(entry: RecapInputEntry, viewerRole: RecapViewerRole): boolean {
  if (viewerRole === 'gm') return true;
  const vis = typeof entry.visibility === 'string' ? entry.visibility.trim().toLowerCase() : 'gm_only';
  return PLAYER_VISIBLE_SCOPES.has(vis);
}

function visibleTexts(entries: readonly RecapInputEntry[] | null | undefined, viewerRole: RecapViewerRole, limit: number): string[] {
  const out: string[] = [];
  for (const entry of entries ?? []) {
    if (!entry || typeof entry.summary !== 'string' || !entry.summary.trim()) continue;
    if (!isVisibleToViewer(entry, viewerRole)) continue;
    out.push(entry.summary.trim().slice(0, 160));
    if (out.length >= limit) break;
  }
  return out;
}

export function buildDeterministicSessionRecap(
  input: BuildDeterministicRecapInput,
): DeterministicSessionRecap {
  const locale = normalizeLiveToolsLocale(input.locale);
  const role: RecapViewerRole = input.viewerRole === 'gm' ? 'gm' : input.viewerRole === 'spectator' ? 'spectator' : 'player';

  const sessionLabel = input.sessionName?.trim() || (locale === 'en' ? 'Current session' : 'Aktuelle Sitzung');
  const locationLabel = input.locationName?.trim() || '';
  const locationSummary = locationLabel
    ? locale === 'en'
      ? `${sessionLabel} · Location: ${locationLabel}`
      : `${sessionLabel} · Ort: ${locationLabel}`
    : sessionLabel;

  const highlights = visibleTexts(input.recentHighlights, role, 3);
  const items = visibleTexts(input.newItems, role, 3);
  const lore = visibleTexts(input.recentLoreEntries, role, 2);
  const deadlines = visibleTexts(input.openDeadlines, role, 3);

  const rolls = Math.max(0, Math.floor(Number.isFinite(input.recentRollsCount ?? 0) ? (input.recentRollsCount ?? 0) : 0));
  const combats = Math.max(0, Math.floor(Number.isFinite(input.recentCombatsCount ?? 0) ? (input.recentCombatsCount ?? 0) : 0));

  const sceneText =
    highlights.length > 0
      ? highlights.join(' • ')
      : locationLabel
        ? locale === 'en'
          ? `Party last stood at ${locationLabel}.`
          : `Die Gruppe stand zuletzt bei ${locationLabel}.`
        : locale === 'en'
          ? 'No recorded scene highlights yet.'
          : 'Noch keine Szenen-Highlights festgehalten.';

  const actionParts: string[] = [];
  if (rolls > 0) {
    actionParts.push(locale === 'en' ? `${rolls} roll(s)` : `${rolls} Wurf/Würfe`);
  }
  if (combats > 0) {
    actionParts.push(locale === 'en' ? `${combats} combat event(s)` : `${combats} Kampfereignis(se)`);
  }
  if (items.length > 0) {
    actionParts.push(
      locale === 'en'
        ? `New items: ${items.join(', ')}`
        : `Neue Gegenstände: ${items.join(', ')}`,
    );
  }
  const actionText =
    actionParts.length > 0
      ? actionParts.join(' · ')
      : locale === 'en'
        ? 'Calm stretch — no new combat or loot logged.'
        : 'Ruhige Phase — kein neuer Kampf oder Loot protokolliert.';

  const leadParts: string[] = [];
  if (lore.length > 0) {
    leadParts.push(locale === 'en' ? `Lore: ${lore.join(', ')}` : `Lore: ${lore.join(', ')}`);
  }
  if (deadlines.length > 0) {
    leadParts.push(
      locale === 'en'
        ? `Deadlines: ${deadlines.join(', ')}`
        : `Fristen: ${deadlines.join(', ')}`,
    );
  }
  const leadText =
    leadParts.length > 0
      ? leadParts.join(' · ')
      : locale === 'en'
        ? 'No open messenger deadlines logged.'
        : 'Keine offenen Boten-Fristen protokolliert.';

  const points: readonly [RecapPoint, RecapPoint, RecapPoint] = [
    {
      category: 'scene',
      heading: locale === 'en' ? 'Where we left off' : 'Zuletzt passiert',
      text: sceneText,
    },
    {
      category: 'action',
      heading: locale === 'en' ? 'Checks, combat & loot' : 'Würfe, Kampf & Beute',
      text: actionText,
    },
    {
      category: 'leads',
      heading: locale === 'en' ? 'Open leads & deadlines' : 'Offene Spuren & Fristen',
      text: leadText,
    },
  ];

  return {
    locale,
    viewerRole: role,
    locationSummary,
    points,
    recentRollsCount: rolls,
    recentCombatsCount: combats,
    newItemsCount: items.length,
    openDeadlines: deadlines,
  };
}
