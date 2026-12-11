/**
 * aiberto-client-fast-path — FE intent → tools.invoke without waiting on LLM SSE.
 * Location: src/app/ai-assistant/aiberto-client-fast-path.ts
 *
 * Mirrors host chat-fast-path intents so navigation feels instant.
 */
import { invokeAibertoTool } from '../../infrastructure/ai/aiberto-tools-service';
import {
  peekActiveAibertoProject,
  prefetchAibertoProjects,
  type AibertoCachedProject,
} from './aiberto-library-cache';
import { matchOpenActiveAdventureIntent } from './aiberto-open-adventure-intent';
import { readAibertoPrefs } from './aiberto-prefs';
import type { AibertoToolActivity } from './AibertoToolActivityCard';

export type AibertoClientFastPathKind =
  | 'open-active-adventure'
  | 'open-strongest-character'
  | 'open-named-character'
  | 'create-named-character'
  | 'list-characters'
  | 'list-items'
  | 'list-npcs'
  | 'list-worlds'
  | 'list-projects'
  | 'list-sessions'
  | 'navigate-library'
  | 'navigate-library-characters'
  | 'navigate-library-items'
  | 'navigate-settings-ai'
  | 'navigate-settings-aiberto'
  | 'navigate-create-saga'
  | 'navigate-create-character'
  | 'navigate-marketplace'
  | 'host-session-live';

export type AibertoClientFastPathResult = {
  readonly kind: AibertoClientFastPathKind;
  readonly activities: readonly AibertoToolActivity[];
  readonly answer: string;
  readonly navigatePath: string | null;
};

const INTENT_HEAD_CHARS = 480;
const OPEN_VERB =
  /(^|[^A-Za-z0-9_])(öffne|offen|zeige?|wechsele?|gehe?\s+(?:zu|in)|navigate|open)(?=[^A-Za-z0-9_]|$)/i;
const CHAR_NOUN =
  /(^|[^A-Za-z0-9_])(charakter(?:e)?|characters?|held(?:in|en)?|pcs?)(?=[^A-Za-z0-9_]|$)/i;
const STRONGEST =
  /(^|[^A-Za-z0-9_])(stärkst(?:e[rn]?)?|mächtigst(?:e[rn]?)?|höchste[rn]?\s+stufe|strongest)(?=[^A-Za-z0-9_]|$)/i;
const MY_CURRENT =
  /(^|[^A-Za-z0-9_])(meine?[sn]?|aktuelle?[sn]?|jetzige[sn]?|aktive[sn]?)(?=[^A-Za-z0-9_]|$)/i;
const CREATE_CHAR =
  /(^|[^A-Za-z0-9_])((?:n(?:euen?)?|neue[nrs]?)\s+charakter|charakter\s+(?:anlegen|erstellen|machen)|(?:lege|erstell(?:e)?|mach(?:e)?)\s+(?:mir\s+)?(?:einen?\s+)?(?:n(?:euen?)?\s+|neue[nrs]?\s+)?charakter|create\s+character|new\s+character)(?=[^A-Za-z0-9_]|$)/i;

function has(q: string, re: RegExp): boolean {
  re.lastIndex = 0;
  return re.test(q);
}

function intentHead(question: string): string {
  const q = question.replace(/\s+/g, ' ').trim();
  return q.length <= INTENT_HEAD_CHARS ? q : q.slice(0, INTENT_HEAD_CHARS);
}

function extractOpenCharacterNameQuery(question: string): string | null {
  const q = intentHead(question);
  if (!q || !has(q, OPEN_VERB)) return null;
  const named = q.match(
    /(?:öffne|zeige?|open)\s+(?:mal\s+)?(?:(?:den|die|das|mein(?:e[n]?)?|den Charakter|die Heldin|den Helden)\s+)?([A-ZÄÖÜ][\wäöüßÄÖÜ-]{1,40}(?:\s+[A-ZÄÖÜ][\wäöüßÄÖÜ-]{1,40})?)/i,
  );
  if (!named?.[1]) return null;
  const name = named[1].trim();
  if (
    /^(abenteuer|saga|bibliothek|einstellungen|settings|aiberto|alberto|charakter|held|heldin|ai|mcp)$/i.test(
      name,
    )
  ) {
    return null;
  }
  if (STRONGEST.test(name)) return null;
  return name;
}

function normalizePersonName(raw: string): string {
  return raw
    .replace(/[.,;:!?]+$/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function looksLikePersonName(raw: string): boolean {
  const name = raw.replace(/[.,;:!?]+$/g, '').trim();
  if (
    !name ||
    /^(abenteuer|saga|charakter|wesen|konzept|anlegen|erstellen|machen|an|mir|bitte)$/i.test(
      name,
    )
  ) {
    return false;
  }
  if (!/^[\p{L}][\p{L}'-]{0,40}(?:\s+[\p{L}][\p{L}'-]{0,40}){0,2}$/u.test(name)) {
    return false;
  }
  return !/^(anlegen|erstellen|machen|öffnen|zeige)$/i.test(name.split(/\s+/)[0] ?? '');
}

function extractCreateCharacterName(question: string): string | null {
  const q = intentHead(question);
  if (!q) return null;
  const named = q.match(
    /(?:nämlich|namens|genannt|heißt|called|name\s*[:=])\s+([A-Za-zÄÖÜäöüß'-]+(?:\s+[A-Za-zÄÖÜäöüß'-]+){0,2})/i,
  );
  if (named?.[1] && looksLikePersonName(named[1])) {
    return normalizePersonName(named[1]);
  }
  const afterNew = q.match(
    /neue[nrs]?\s+charakter\s+([A-ZÄÖÜ][\wäöüßÄÖÜ'-]*(?:\s+[A-ZÄÖÜ][\wäöüßÄÖÜ'-]*){0,2})/,
  );
  if (afterNew?.[1] && looksLikePersonName(afterNew[1])) {
    return normalizePersonName(afterNew[1]);
  }
  return null;
}

function extractCreateCharacterDescription(question: string): string | null {
  const full = question.replace(/\r\n/g, '\n').trim();
  if (full.length < 80) return null;
  const head = intentHead(full);
  let body = full.slice(head.length).trim();
  if (!body) {
    const cut = full.search(/\n\n|WESEN DER|SERIENBIBEL|1\.\s+Kernidee/i);
    body = cut > 40 ? full.slice(cut).trim() : full.slice(Math.min(full.length, 120)).trim();
  }
  if (body.length < 40) return null;
  return body.length > 1_500 ? `${body.slice(0, 1_499)}…` : body;
}

function pickCharacter(
  characters: readonly unknown[],
  opts: { strongest?: boolean; nameQuery?: string | null },
): { publicId: string; name: string; level: number } | null {
  const rows: { publicId: string; name: string; level: number }[] = [];
  for (const raw of characters) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const row = raw as Record<string, unknown>;
    const publicId = typeof row.publicId === 'string' ? row.publicId.trim() : '';
    if (!publicId.startsWith('CH-')) continue;
    const name = typeof row.name === 'string' ? row.name.trim() : publicId;
    const level =
      typeof row.level === 'number' && Number.isFinite(row.level) ? Math.floor(row.level) : 1;
    rows.push({ publicId, name, level });
  }
  if (rows.length === 0) return null;
  const q = opts.nameQuery?.trim().toLowerCase();
  if (q) {
    const exact = rows.find((r) => r.name.toLowerCase() === q);
    if (exact) return exact;
    const starts = rows.find((r) => r.name.toLowerCase().startsWith(q));
    if (starts) return starts;
    const includes = rows.find((r) => r.name.toLowerCase().includes(q));
    if (includes) return includes;
    // Named miss must not open a different character.
    return null;
  }
  if (opts.strongest === false) return rows[0] ?? null;
  return [...rows].sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    return a.name.localeCompare(b.name, 'de');
  })[0]!;
}

function matchListIntent(q: string, nouns: RegExp): boolean {
  if (q.length > 160) return false;
  const listVerb =
    /(^|[^A-Za-z0-9_])(zeig(?:e| mir)?|liste|list|welche|was\s+habe\s+ich|meine)(?=[^A-Za-z0-9_]|$)/i;
  return has(q, listVerb) && has(q, nouns);
}

function matchNavigatePhrase(q: string, target: RegExp): boolean {
  if (q.length > 160) return false;
  return has(q, OPEN_VERB) && has(q, target);
}

function hasNegatedCreateIntent(question: string): boolean {
  const head = intentHead(question);
  if (!head) return false;
  return (
    /(^|[^A-Za-z0-9_])(nicht|kein(?:e[nrs]?)?)\s+(?:bitte\s+)?(?:(?:einen?|den|die|das)\s+)?(?:neu(?:en?)?\s+)?(?:charakter\s+)?(?:anlegen|erstellen|machen|create)(?=[^A-Za-z0-9_]|$)/i.test(
      head,
    ) ||
    /(^|[^A-Za-z0-9_])(?:anlegen|erstellen|machen)\s+nicht(?=[^A-Za-z0-9_]|$)/i.test(head) ||
    /(^|[^A-Za-z0-9_])ohne\s+(?:zu\s+)?(?:anlegen|erstellen|create)(?=[^A-Za-z0-9_]|$)/i.test(head)
  );
}

function hasAnalyzeWithoutCreateIntent(question: string): boolean {
  const head = intentHead(question);
  if (!head) return false;
  const analyze =
    /(^|[^A-Za-z0-9_])(analysier(?:e|en|t)?|analyse|bewerte(?:n)?|einordnen|vorschlagen|empfehl(?:e|en|ung)?|nur\s+prüfen)(?=[^A-Za-z0-9_]|$)/i.test(
      head,
    ) || /(^|[^A-Za-z0-9_])(zuerst|erst|nur)\s+analys/i.test(head);
  if (!analyze) return false;
  const explicitCreate =
    has(head, CREATE_CHAR) ||
    /(^|[^A-Za-z0-9_])(dann|danach|anschließend|und).{0,48}(anlegen|erstellen|create\s+character)(?=[^A-Za-z0-9_]|$)/i.test(
      head,
    );
  return !explicitCreate;
}

function matchCreateCharacterIntentClient(question: string): boolean {
  if (hasNegatedCreateIntent(question)) return false;
  if (hasAnalyzeWithoutCreateIntent(question)) return false;
  const head = intentHead(question);
  return has(head, CREATE_CHAR);
}

export function detectAibertoClientFastPath(
  question: string,
): AibertoClientFastPathKind | null {
  const full = question.replace(/\s+/g, ' ').trim();
  if (!full) return null;
  const q = intentHead(full);

  if (matchCreateCharacterIntentClient(full)) {
    return extractCreateCharacterName(full)
      ? 'create-named-character'
      : 'navigate-create-character';
  }

  if (matchOpenActiveAdventureIntent(q)) return 'open-active-adventure';

  // Never open existing PCs when the user is creating / pasting a bible (Brenna trap).
  const createish =
    matchCreateCharacterIntentClient(full) ||
    /(^|[^A-Za-z0-9_])(anlegen|erstellen|nämlich)(?=[^A-Za-z0-9_]|$)/i.test(q) ||
    full.length >= 600;

  if (
    !createish &&
    q.length <= 180 &&
    has(q, OPEN_VERB) &&
    has(q, CHAR_NOUN) &&
    has(q, STRONGEST)
  ) {
    return 'open-strongest-character';
  }
  if (
    !createish &&
    q.length <= 180 &&
    /(^|[^A-Za-z0-9_])(öffne|open)(?=[^A-Za-z0-9_]|$)/i.test(q) &&
    has(q, MY_CURRENT) &&
    /(^|[^A-Za-z0-9_])(charakter|character|held|heldin|pc)(?=[^A-Za-z0-9_]|$)/i.test(q) &&
    !/(charaktere|characters|helden)/i.test(q) &&
    !extractOpenCharacterNameQuery(q)
  ) {
    return 'open-strongest-character';
  }
  if (
    matchNavigatePhrase(q, /(^|[^A-Za-z0-9_])(aiberto|alberto)(?=[^A-Za-z0-9_]|$)/i) ||
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(einstellungen).{0,24}(aiberto|ai\s*&\s*mcp|ki)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'navigate-settings-aiberto';
  }
  if (
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(einstellungen|settings).{0,16}(ai|ki)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'navigate-settings-ai';
  }
  if (
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(charaktere|characters)(?=[^A-Za-z0-9_]|$)/i,
    ) &&
    /(bibliothek|library)/i.test(q)
  ) {
    return 'navigate-library-characters';
  }
  if (
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(items|gegenstände|inventar)(?=[^A-Za-z0-9_]|$)/i,
    ) &&
    /(bibliothek|library)/i.test(q)
  ) {
    return 'navigate-library-items';
  }
  if (matchNavigatePhrase(q, /(^|[^A-Za-z0-9_])(bibliothek|library)(?=[^A-Za-z0-9_]|$)/i)) {
    return 'navigate-library';
  }
  if (
    /(^|[^A-Za-z0-9_])(hoste|hosten|als\s+gm|gamemaster|live\s+starten|session\s+starten)(?=[^A-Za-z0-9_]|$)/i.test(
      q,
    ) ||
    (has(q, OPEN_VERB) &&
      /(^|[^A-Za-z0-9_])(gamemaster|gm-?screen|host)(?=[^A-Za-z0-9_]|$)/i.test(q))
  ) {
    return 'host-session-live';
  }
  if (
    /(^|[^A-Za-z0-9_])(neue?\s+saga|saga\s+anlegen|abenteuer\s+anlegen|create\s+saga|new\s+adventure)(?=[^A-Za-z0-9_]|$)/i.test(
      q,
    ) ||
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(saga\s+erstellen|neues\s+abenteuer)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'navigate-create-saga';
  }
  if (
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(marketplace|marktplatz)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'navigate-marketplace';
  }
  const nameQuery = extractOpenCharacterNameQuery(q);
  if (
    nameQuery &&
    /(^|[^A-Za-z0-9_])(öffne|open)(?=[^A-Za-z0-9_]|$)/i.test(q) &&
    !has(q, STRONGEST)
  ) {
    return 'open-named-character';
  }
  if (
    matchListIntent(
      q,
      /(^|[^A-Za-z0-9_])(charaktere?|characters?|helden)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'list-characters';
  }
  if (
    matchListIntent(
      q,
      /(^|[^A-Za-z0-9_])(items?|gegenstände|inventar)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'list-items';
  }
  if (matchListIntent(q, /(^|[^A-Za-z0-9_])(npcs?|kreaturen|wesen)(?=[^A-Za-z0-9_]|$)/i)) {
    return 'list-npcs';
  }
  if (matchListIntent(q, /(^|[^A-Za-z0-9_])(welten|worlds?)(?=[^A-Za-z0-9_]|$)/i)) {
    return 'list-worlds';
  }
  if (
    matchListIntent(
      q,
      /(^|[^A-Za-z0-9_])(abenteuer|sagas?|projekte|adventures?)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'list-projects';
  }
  if (
    matchListIntent(q, /(^|[^A-Za-z0-9_])(sessions?|sitzungen)(?=[^A-Za-z0-9_]|$)/i)
  ) {
    return 'list-sessions';
  }
  return null;
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function toolEnabled(toolId: string): boolean {
  return !readAibertoPrefs().disabledToolIds.includes(
    toolId as never,
  );
}

function summarizeList(toolId: string, data: unknown): string {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Liste geladen.';
  const row = data as Record<string, unknown>;
  const pick = (key: string, label: string): string | null => {
    const arr = row[key];
    if (!Array.isArray(arr)) return null;
    const names = arr
      .slice(0, 8)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const r = item as Record<string, unknown>;
        return typeof r.title === 'string'
          ? r.title
          : typeof r.name === 'string'
            ? r.name
            : typeof r.publicId === 'string'
              ? r.publicId
              : null;
      })
      .filter((n): n is string => Boolean(n));
    const more = arr.length > names.length ? ` (+${arr.length - names.length})` : '';
    return `${label}: ${names.join(', ') || '—'}${more}`;
  };
  if (toolId === 'character.list') return pick('characters', 'Charaktere') ?? 'Charaktere geladen.';
  if (toolId === 'item.list') return pick('items', 'Items') ?? 'Items geladen.';
  if (toolId === 'npc.list') return pick('npcs', 'NPCs') ?? 'NPCs geladen.';
  if (toolId === 'world.list') return pick('worlds', 'Welten') ?? 'Welten geladen.';
  if (toolId === 'project.list') return pick('projects', 'Abenteuer') ?? 'Abenteuer geladen.';
  if (toolId === 'session.list') return pick('sessions', 'Sessions') ?? 'Sessions geladen.';
  return 'Fertig.';
}

async function invokeStep(
  toolId: string,
  args: Record<string, unknown>,
  labelDe: string,
): Promise<{ activity: AibertoToolActivity; data?: unknown; path?: string } | null> {
  if (!toolEnabled(toolId)) return null;
  const id = newId(toolId);
  const result = await invokeAibertoTool(toolId, {
    ...args,
    ...(toolId === 'app.navigate'
      ? { disabledNavRouteGroups: readAibertoPrefs().disabledNavRouteGroups }
      : {}),
  });
  if (result.status !== 'ok') {
    return {
      activity: {
        id,
        toolId,
        labelDe,
        status: 'error',
        detail: result.message,
      },
    };
  }
  const path =
    result.clientAction && typeof result.clientAction.path === 'string'
      ? result.clientAction.path
      : typeof args.route === 'string'
        ? args.route
        : undefined;
  return {
    activity: {
      id,
      toolId,
      labelDe,
      status: 'ok',
      detail: path ?? summarizeList(toolId, result.data),
      clientPath: path,
    },
    data: result.data,
    path,
  };
}

function activeFromCache(projects: readonly AibertoCachedProject[]): AibertoCachedProject | null {
  return projects.find((p) => p.status === 'active' || p.status === 'paused') ?? projects[0] ?? null;
}

function needsModelEvaluation(question: string): boolean {
  const full = question.replace(/\s+/g, ' ').trim();
  if (!full) return false;
  if (full.length >= 600) return true;
  const head = intentHead(full);
  return (
    /(^|[^A-Za-z0-9_])(wie|welche[rn]?|womit|worauf|was\s+(?:wäre|soll(?:te)?|ist|passt)|traits?|werte|archetyp|spezies|klasse|skills?|attribute|einordnen|bewerte|vorschlagen|empfehl|anlegen\s+als|build)(?=[^A-Za-z0-9_]|$)/i.test(
      head,
    ) ||
    /(^|[^A-Za-z0-9_])(wie|welche[rn]?|traits?|archetyp|spezies|bewerte|einordnen)(?=[^A-Za-z0-9_]|$)/i.test(
      full.slice(0, 900),
    )
  );
}

/** Runs a known intent via tools.invoke only (no LLM). Returns null if not a fast intent. */
export async function runAibertoClientFastPath(
  question: string,
): Promise<AibertoClientFastPathResult | null> {
  const kind = detectAibertoClientFastPath(question);
  if (!kind) return null;

  // Lore + advice → Host hybrid (create tool, then model judgment). Avoid FE canned skip.
  if (
    (kind === 'create-named-character' || kind === 'navigate-create-character') &&
    needsModelEvaluation(question)
  ) {
    return null;
  }

  if (kind === 'open-active-adventure') {
    const activities: AibertoToolActivity[] = [];
    await prefetchAibertoProjects();
    let project = peekActiveAibertoProject();
    if (!project) {
      const listed = await invokeStep('project.list', {}, 'Abenteuer listen');
      if (!listed || listed.activity.status !== 'ok') {
        return {
          kind,
          activities: listed ? [listed.activity] : [],
          answer: 'Abenteuer-Liste nicht verfügbar.',
          navigatePath: null,
        };
      }
      activities.push(listed.activity);
      const projects =
        listed.data &&
        typeof listed.data === 'object' &&
        !Array.isArray(listed.data) &&
        Array.isArray((listed.data as { projects?: unknown }).projects)
          ? ((listed.data as { projects: AibertoCachedProject[] }).projects)
          : [];
      project = activeFromCache(
        projects.filter(
          (p) =>
            p &&
            typeof p === 'object' &&
            typeof (p as AibertoCachedProject).publicId === 'string',
        ) as AibertoCachedProject[],
      );
    }
    if (!project?.publicId) {
      return {
        kind,
        activities,
        answer:
          'In deiner Bibliothek finde ich kein Abenteuer zum Öffnen. Lege eines an oder prüfe die Bibliothek.',
        navigatePath: null,
      };
    }
    const route = `/sagas/${project.publicId}/overview`;
    const nav = await invokeStep('app.navigate', { route }, 'Navigieren');
    if (nav) activities.push(nav.activity);
    const path = nav?.path ?? route;
    return {
      kind,
      activities,
      answer: `Fertig — „${project.title}“ (${project.publicId}) ist in der App geöffnet.`,
      navigatePath: path,
    };
  }

  if (kind === 'create-named-character') {
    const name = extractCreateCharacterName(question) ?? 'Neuer Charakter';
    const description = extractCreateCharacterDescription(question);
    const args: Record<string, unknown> = { name };
    if (description) args.description = description;
    const created = await invokeStep('character.create', args, 'Charakter anlegen');
    const path = created?.path ?? null;
    const pub =
      (path && path.match(/\/characters\/(CH-[A-Z0-9]+)/i)?.[1]?.toUpperCase()) ||
      (created?.data &&
      typeof created.data === 'object' &&
      !Array.isArray(created.data) &&
      (created.data as { character?: { publicId?: string } }).character?.publicId) ||
      'CH-…';
    return {
      kind,
      activities: created ? [created.activity] : [],
      answer:
        created?.activity.status === 'ok'
          ? `Fertig — Charakter „${name}“ (${pub}) ist angelegt und geöffnet. Als Nächstes: Archetyp/Spezies im Editor setzen; Skills kann ich per Update nachziehen.`
          : created?.activity.detail || 'Charakter konnte nicht angelegt werden.',
      navigatePath: path,
    };
  }

  if (kind === 'open-strongest-character' || kind === 'open-named-character') {
    const activities: AibertoToolActivity[] = [];
    const listed = await invokeStep('character.list', {}, 'Charaktere listen');
    if (!listed || listed.activity.status !== 'ok') {
      return {
        kind,
        activities: listed ? [listed.activity] : [],
        answer: 'Charakterliste nicht verfügbar.',
        navigatePath: null,
      };
    }
    activities.push(listed.activity);
    const characters =
      listed.data &&
      typeof listed.data === 'object' &&
      !Array.isArray(listed.data) &&
      Array.isArray((listed.data as { characters?: unknown }).characters)
        ? ((listed.data as { characters: unknown[] }).characters)
        : [];
    const nameQuery =
      kind === 'open-named-character' ? extractOpenCharacterNameQuery(question) : null;
    const picked = pickCharacter(characters, {
      strongest: kind === 'open-strongest-character' || !nameQuery,
      nameQuery,
    });
    if (!picked) {
      return {
        kind,
        activities,
        answer: nameQuery
          ? `Ich finde keinen Charakter namens „${nameQuery}“ in deiner Bibliothek.`
          : 'In deiner Bibliothek finde ich keinen Charakter zum Öffnen.',
        navigatePath: null,
      };
    }
    const route = `/characters/${picked.publicId}`;
    const nav = await invokeStep('app.navigate', { route }, 'Navigieren');
    if (nav) activities.push(nav.activity);
    return {
      kind,
      activities,
      answer: `Fertig — „${picked.name}“ (${picked.publicId}, Stufe ${picked.level}) ist im Charakter-Screen geöffnet.`,
      navigatePath: nav?.path ?? route,
    };
  }

  const navRoutes: Partial<Record<AibertoClientFastPathKind, { route: string; label: string; fallback: string }>> = {
    'navigate-library': {
      route: '/library',
      label: 'Bibliothek',
      fallback: 'Bibliothek geöffnet.',
    },
    'navigate-library-characters': {
      route: '/library/player-characters',
      label: 'Charakter-Bibliothek',
      fallback: 'Charakter-Bibliothek geöffnet.',
    },
    'navigate-library-items': {
      route: '/library/items',
      label: 'Item-Bibliothek',
      fallback: 'Item-Bibliothek geöffnet.',
    },
    'navigate-settings-ai': {
      route: '/settings/ai',
      label: 'AI-Einstellungen',
      fallback: 'AI-Einstellungen geöffnet.',
    },
    'navigate-settings-aiberto': {
      route: '/settings/aiberto',
      label: 'Aiberto-Einstellungen',
      fallback: 'Aiberto-Einstellungen geöffnet.',
    },
    'navigate-create-saga': {
      route: '/sagas/new',
      label: 'Neue Saga',
      fallback: 'Neue-Saga-Screen geöffnet.',
    },
    'navigate-create-character': {
      route: '/character-editor',
      label: 'Charakter-Editor',
      fallback: 'Charakter-Editor geöffnet.',
    },
    'navigate-marketplace': {
      route: '/marketplace',
      label: 'Marketplace',
      fallback: 'Marketplace geöffnet.',
    },
  };

  if (kind === 'host-session-live') {
    const activities: AibertoToolActivity[] = [];
    await prefetchAibertoProjects();
    let project = peekActiveAibertoProject();
    if (!project) {
      const listed = await invokeStep('project.list', {}, 'Abenteuer listen');
      if (!listed || listed.activity.status !== 'ok') {
        return {
          kind,
          activities: listed ? [listed.activity] : [],
          answer: 'Abenteuer-Liste nicht verfügbar.',
          navigatePath: null,
        };
      }
      activities.push(listed.activity);
      const projects =
        listed.data &&
        typeof listed.data === 'object' &&
        !Array.isArray(listed.data) &&
        Array.isArray((listed.data as { projects?: unknown }).projects)
          ? ((listed.data as { projects: AibertoCachedProject[] }).projects)
          : [];
      project = activeFromCache(
        projects.filter(
          (p) =>
            p &&
            typeof p === 'object' &&
            typeof (p as AibertoCachedProject).publicId === 'string',
        ) as AibertoCachedProject[],
      );
    }
    if (!project?.publicId) {
      return {
        kind,
        activities,
        answer: 'Kein aktives Abenteuer zum Hosten.',
        navigatePath: null,
      };
    }
    const sessionsStep = await invokeStep('session.list', {}, 'Sessions listen');
    if (sessionsStep) activities.push(sessionsStep.activity);
    const sessions =
      sessionsStep?.data &&
      typeof sessionsStep.data === 'object' &&
      !Array.isArray(sessionsStep.data) &&
      Array.isArray((sessionsStep.data as { sessions?: unknown }).sessions)
        ? ((sessionsStep.data as { sessions: Array<Record<string, unknown>> }).sessions)
        : [];
    const open = sessions.find((row) => {
      const se = typeof row.publicId === 'string' ? row.publicId.trim().toUpperCase() : '';
      if (!se.startsWith('SE-') || row.status === 'completed') return false;
      if (project?.id && typeof row.projectId === 'string') return row.projectId === project.id;
      return true;
    });
    if (open && typeof open.publicId === 'string') {
      const route = `/sagas/${project.publicId}/sessions/${open.publicId}/live/gamemaster`;
      const nav = await invokeStep('app.navigate', { route }, 'Navigieren');
      if (nav) activities.push(nav.activity);
      return {
        kind,
        activities,
        answer: `Fertig — GM-Live geöffnet: ${nav?.path ?? route}`,
        navigatePath: nav?.path ?? route,
      };
    }
    if (!toolEnabled('session.create')) {
      return {
        kind,
        activities,
        answer: 'Keine offene Session und session.create ist deaktiviert.',
        navigatePath: null,
      };
    }
    const created = await invokeStep(
      'session.create',
      { projectId: project.publicId, openLive: true },
      'Session hosten',
    );
    if (created) activities.push(created.activity);
    const path =
      created?.path ??
      (created?.data &&
      typeof created.data === 'object' &&
      !Array.isArray(created.data) &&
      typeof (created.data as { path?: unknown }).path === 'string'
        ? (created.data as { path: string }).path
        : null);
    return {
      kind,
      activities,
      answer: path
        ? `Fertig — GM-Live geöffnet: ${path}`
        : created?.activity.detail || 'Session konnte nicht gehostet werden.',
      navigatePath: path,
    };
  }

  const nav = navRoutes[kind];
  if (nav) {
    const step = await invokeStep('app.navigate', { route: nav.route }, 'Navigieren');
    return {
      kind,
      activities: step ? [step.activity] : [],
      answer: step?.path ? `Fertig — geöffnet: ${step.path}` : nav.fallback,
      navigatePath: step?.path ?? nav.route,
    };
  }

  const listTools: Partial<
    Record<AibertoClientFastPathKind, { toolId: string; labelDe: string; fallback: string }>
  > = {
    'list-characters': {
      toolId: 'character.list',
      labelDe: 'Charaktere listen',
      fallback: 'Hier sind deine Charaktere.',
    },
    'list-items': { toolId: 'item.list', labelDe: 'Items listen', fallback: 'Hier sind deine Items.' },
    'list-npcs': { toolId: 'npc.list', labelDe: 'NPCs listen', fallback: 'Hier sind deine NPCs.' },
    'list-worlds': {
      toolId: 'world.list',
      labelDe: 'Welten listen',
      fallback: 'Hier sind deine Welten.',
    },
    'list-projects': {
      toolId: 'project.list',
      labelDe: 'Abenteuer listen',
      fallback: 'Hier sind deine Abenteuer.',
    },
    'list-sessions': {
      toolId: 'session.list',
      labelDe: 'Sessions listen',
      fallback: 'Hier sind deine Sessions.',
    },
  };

  const list = listTools[kind];
  if (!list) return null;
  const step = await invokeStep(list.toolId, {}, list.labelDe);
  return {
    kind,
    activities: step ? [step.activity] : [],
    answer:
      step?.activity.status === 'ok'
        ? summarizeList(list.toolId, step.data) || list.fallback
        : step?.activity.detail || list.fallback,
    navigatePath: null,
  };
}
