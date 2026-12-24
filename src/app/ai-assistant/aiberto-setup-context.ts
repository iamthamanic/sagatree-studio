/**
 * Pure helper resolving Aiberto SETUP vs PERFORMANCE shortcut bar context and @-mention parsing (TOOL-02).
 * Zero React imports — safe under Node `--experimental-strip-types`.
 * Location: src/app/ai-assistant/aiberto-setup-context.ts
 */

export type AibertoSetupSurface = 'live' | 'gm-prep' | 'character-build' | 'general';

export type AibertoSetupShortcutId =
  | 'gm-npc'
  | 'gm-shop'
  | 'gm-loot'
  | 'gm-travel'
  | 'gm-encounter'
  | 'char-probe'
  | 'char-chart'
  | 'char-load'
  | 'char-rule';

export type AibertoSetupShortcutDef = {
  readonly id: AibertoSetupShortcutId;
  readonly labelKey:
    | 'aiberto.setupShortcuts.gmNpc'
    | 'aiberto.setupShortcuts.gmShop'
    | 'aiberto.setupShortcuts.gmLoot'
    | 'aiberto.setupShortcuts.gmTravel'
    | 'aiberto.setupShortcuts.gmEncounter'
    | 'aiberto.setupShortcuts.charProbe'
    | 'aiberto.setupShortcuts.charChart'
    | 'aiberto.setupShortcuts.charLoad'
    | 'aiberto.setupShortcuts.charRule';
  readonly promptDe: string;
  readonly promptEn: string;
};

const LIVE_VIEWS = new Set([
  'gamemaster',
  'player',
  'player-resolve',
  'display',
  'viewer',
  'director',
  'session-live',
]);

const GM_PREP_ROUTE_KINDS = new Set([
  'saga-section',
  'saga-new',
  'saga-list',
  'saga-definition-create',
  'saga-definition-edit',
  'world-atlas',
  'npc-creature-create',
  'npc-creature-edit',
  'item-create',
  'item-detail',
  'look-create',
  'look-edit',
  'session-phase',
  'world',
  'saga',
  'lorekeeper',
]);

const GM_PREP_VIEWS = new Set([
  'world-atlas',
  'adventure-editor',
  'saga-section',
  'saga-new',
  'saga-list',
  'saga-definition-create',
  'saga-definition-edit',
  'npc-creature-create',
  'npc-creature-edit',
  'item-create',
  'item-detail',
  'look-create',
  'look-edit',
  'world-map',
  'world-view',
  'world-builder',
  'lorekeeper',
  'saga-editor',
  'project-detail',
  'npc-creator',
  'item-creator',
  'worlds',
  'sagas',
]);

const CHARACTER_BUILD_VIEWS = new Set([
  'character-editor',
  'character-public',
  'character-detail',
  'character-creator',
  'characters',
]);

export type AibertoSetupContextInput = {
  readonly routeKind?: string | null;
  readonly currentView?: string | null;
  readonly sagaSection?: string | null;
  readonly sessionPhase?: string | null;
  readonly liveView?: string | null;
  readonly characterMode?: string | null;
  /**
   * Authoritative GM check for saga-scoped routes (`fetchLoreBootstrap(...).access.isGm`).
   * - `true`: GM -> exposes `gm-prep` shortcuts.
   * - `false` / `null` (loading or denied): fail-closed to `general` (no GM-prep shortcuts).
   * - `undefined`: standalone route with no active saga -> keeps `gm-prep` shortcuts.
   */
  readonly isSagaGm?: boolean | null;
};

export function resolveAibertoSetupMode(
  input: AibertoSetupContextInput,
): { readonly isLiveSession: boolean; readonly surface: AibertoSetupSurface } {
  const routeKind = (input.routeKind ?? '').trim().toLowerCase();
  const view = (input.currentView ?? '').trim().toLowerCase();
  const sagaSection = (input.sagaSection ?? '').trim().toLowerCase();
  const sessionPhase = (input.sessionPhase ?? '').trim().toLowerCase();
  const liveView = (input.liveView ?? '').trim().toLowerCase();

  // Strictly suppress SETUP shortcut bar during any live PERFORMANCE route.
  if (
    routeKind === 'session-live' ||
    (routeKind === 'session-phase' && sessionPhase === 'live') ||
    LIVE_VIEWS.has(view) ||
    (liveView !== '' && LIVE_VIEWS.has(liveView))
  ) {
    return { isLiveSession: true, surface: 'live' };
  }
  if (
    routeKind === 'character-public' ||
    routeKind === 'character' ||
    routeKind === 'character-edit' ||
    routeKind === 'character-create' ||
    (routeKind === 'saga-section' && sagaSection === 'characters') ||
    CHARACTER_BUILD_VIEWS.has(view)
  ) {
    return { isLiveSession: false, surface: 'character-build' };
  }
  if (GM_PREP_ROUTE_KINDS.has(routeKind) || GM_PREP_VIEWS.has(view)) {
    // Phase 'auto' may resolve to a live PERFORMANCE route — fail closed until phase resolves.
    if (routeKind === 'session-phase' && sessionPhase === 'auto') {
      return { isLiveSession: false, surface: 'general' };
    }
    const isSagaScoped =
      (routeKind === 'saga-section' && sagaSection !== 'characters') ||
      (routeKind === 'session-phase' && sessionPhase !== 'live') ||
      routeKind === 'lorekeeper' ||
      routeKind === 'saga' ||
      routeKind === 'world';
    if (isSagaScoped && input.isSagaGm !== true) {
      return { isLiveSession: false, surface: 'general' };
    }
    return { isLiveSession: false, surface: 'gm-prep' };
  }
  return { isLiveSession: false, surface: 'general' };
}

const GM_PREP_SHORTCUTS: readonly AibertoSetupShortcutDef[] = [
  {
    id: 'gm-npc',
    labelKey: 'aiberto.setupShortcuts.gmNpc',
    promptDe: 'Entwirf mir sofort einen passenden NPC für die aktive Welt.',
    promptEn: 'Draft an instant NPC tailored to the active world.',
  },
  {
    id: 'gm-shop',
    labelKey: 'aiberto.setupShortcuts.gmShop',
    promptDe: 'Generiere einen spontanen Laden oder eine Taverne mit Preisen.',
    promptEn: 'Generate a quick shop or tavern with prices.',
  },
  {
    id: 'gm-loot',
    labelKey: 'aiberto.setupShortcuts.gmLoot',
    promptDe: 'Erzeuge einen ausgewogenen Loot-Wurf für eine Standard-Begegnung.',
    promptEn: 'Generate balanced loot for a standard encounter.',
  },
  {
    id: 'gm-travel',
    labelKey: 'aiberto.setupShortcuts.gmTravel',
    promptDe: 'Berechne Reisezeit, Proviant und Wetter für die nächste Etappe.',
    promptEn: 'Calculate travel time, rations, and weather for the next leg.',
  },
  {
    id: 'gm-encounter',
    labelKey: 'aiberto.setupShortcuts.gmEncounter',
    promptDe: 'Prüfe die Encounter-Schwierigkeit für 4 Helden auf Stufe 3.',
    promptEn: 'Check encounter balance for 4 level-3 heroes.',
  },
];

const CHARACTER_BUILD_SHORTCUTS: readonly AibertoSetupShortcutDef[] = [
  {
    id: 'char-probe',
    labelKey: 'aiberto.setupShortcuts.charProbe',
    promptDe: 'Teste meine Proben-Wahrscheinlichkeit gegen Zielwert 14.',
    promptEn: 'Test my check success probability against target 14.',
  },
  {
    id: 'char-chart',
    labelKey: 'aiberto.setupShortcuts.charChart',
    promptDe: 'Zeige mir ein kompaktes Stärken-Diagramm meines Charakters.',
    promptEn: 'Show a compact strengths chart for my character.',
  },
  {
    id: 'char-load',
    labelKey: 'aiberto.setupShortcuts.charLoad',
    promptDe: 'Wie hoch ist meine maximale Traglast (5 + 2 × Stärke)?',
    promptEn: 'What is my maximum carry capacity (5 + 2 × Strength)?',
  },
  {
    id: 'char-rule',
    labelKey: 'aiberto.setupShortcuts.charRule',
    promptDe: 'Erkläre kurz Vorteil, Nachteil und sicheres Arbeiten.',
    promptEn: 'Briefly explain advantage, disadvantage, and safety checks.',
  },
];

export function getSetupShortcuts(surface: AibertoSetupSurface): readonly AibertoSetupShortcutDef[] {
  if (surface === 'gm-prep') return GM_PREP_SHORTCUTS;
  if (surface === 'character-build') return CHARACTER_BUILD_SHORTCUTS;
  return [];
}

export type ActiveAtMention = {
  readonly start: number;
  readonly end: number;
  readonly query: string;
};

const EMAIL_PRECEDING_CHAR_RE = /[\p{L}\p{N}._%+-]/u;

function stripControlAndBidiChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (
      code <= 0x1f ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    ) {
      continue;
    }
    out += input[i];
  }
  return out;
}

/** Detect an active `@query` or `@[query` token directly left of the caret (ignores email addresses). */
export function extractActiveAtMentionQuery(draft: string, caretIndex: number): ActiveAtMention | null {
  const caret = Math.max(0, Math.min(draft.length, caretIndex));
  const before = draft.slice(0, caret);
  const bracketMatch = /@\[([^\]\n]{0,60})$/.exec(before);
  if (bracketMatch) {
    const start = caret - bracketMatch[0].length;
    if (start > 0 && EMAIL_PRECEDING_CHAR_RE.test(draft[start - 1]!)) return null;
    return { start, end: caret, query: bracketMatch[1]!.trimStart() };
  }
  const plainMatch = /@([\p{L}\p{N}_-]{0,40})$/u.exec(before);
  if (plainMatch) {
    const start = caret - plainMatch[0].length;
    if (start > 0 && EMAIL_PRECEDING_CHAR_RE.test(draft[start - 1]!)) return null;
    return { start, end: caret, query: plainMatch[1]! };
  }
  return null;
}

/** Insert a mention token matching LORE-01 parseMentionTokens (`@Name` or `@[Multi Word Name]`). */
export function insertAtMention(
  draft: string,
  match: { readonly start: number; readonly end: number },
  label: string,
): { readonly nextDraft: string; readonly nextCaret: number } {
  const cleanLabel = stripControlAndBidiChars(label.replace(/[\r\n\t]+/g, ' '))
    .replace(/[[\]@]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!cleanLabel) {
    return { nextDraft: draft, nextCaret: match.end };
  }
  const token = /\s/.test(cleanLabel) ? `@[${cleanLabel}]` : `@${cleanLabel}`;
  const suffix = draft.slice(match.end);
  const needsSpace = suffix.length === 0 || !/^\s/.test(suffix);
  const spacer = needsSpace ? ' ' : '';
  const nextDraft = `${draft.slice(0, match.start)}${token}${spacer}${suffix}`;
  const nextCaret = match.start + token.length + spacer.length;
  return { nextDraft, nextCaret };
}
