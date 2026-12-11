/**
 * chat-fast-path — deterministic Aiberto intents that skip the LLM tool loop.
 * Location: server/src/application/aiberto-ask/chat-fast-path.ts
 *
 * Strategy: regex intent table → fixed tool chain → canned DE answer.
 * JS `\b` breaks on umlauts — use explicit boundaries instead.
 */

export type AibertoChatFastPathKind =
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

export type AibertoCharacterPick = {
  readonly id: string;
  readonly publicId: string;
  readonly name: string;
  readonly level: number;
};

export type AibertoFastPathPlan =
  | {
      readonly kind: 'open-active-adventure';
      readonly steps: readonly [
        { readonly toolId: 'project.list'; readonly args: Record<string, never> },
        {
          readonly toolId: 'app.navigate';
          readonly argsFrom: 'active-project-overview';
        },
      ];
    }
  | {
      readonly kind: 'open-strongest-character' | 'open-named-character';
      readonly nameQuery: string | null;
      readonly steps: readonly [
        { readonly toolId: 'character.list'; readonly args: Record<string, never> },
        {
          readonly toolId: 'app.navigate';
          readonly argsFrom: 'character-public';
        },
      ];
    }
  | {
      readonly kind: 'create-named-character';
      readonly name: string;
      readonly description: string | null;
      readonly steps: readonly [
        {
          readonly toolId: 'character.create';
          readonly argsFrom: 'create-named';
        },
      ];
    }
  | {
      readonly kind: 'host-session-live';
      readonly steps: readonly [
        { readonly toolId: 'project.list'; readonly args: Record<string, never> },
        { readonly toolId: 'session.list'; readonly args: Record<string, never> },
        {
          readonly toolId: 'app.navigate' | 'session.create';
          readonly argsFrom: 'active-session-live-gm';
        },
      ];
    }
  | {
      readonly kind: Exclude<
        AibertoChatFastPathKind,
        | 'open-active-adventure'
        | 'open-strongest-character'
        | 'open-named-character'
        | 'create-named-character'
        | 'host-session-live'
      >;
      readonly steps: readonly {
        readonly toolId: string;
        readonly args: Record<string, unknown>;
      }[];
      readonly answerFrom: 'list-preview' | 'navigate-confirm';
      readonly answerFallback: string;
    };

/** Only the command head — long lore pastes must not flip open/create intents. */
export const AIBERTO_FAST_PATH_INTENT_HEAD_CHARS = 480;

export function intentHead(question: string): string {
  const q = question.replace(/\s+/g, ' ').trim();
  if (q.length <= AIBERTO_FAST_PATH_INTENT_HEAD_CHARS) return q;
  return q.slice(0, AIBERTO_FAST_PATH_INTENT_HEAD_CHARS);
}

const OPEN_VERB =
  /(^|[^A-Za-z0-9_])(öffne|offen|zeige?|wechsele?|gehe?\s+(?:zu|in)|navigate|open)(?=[^A-Za-z0-9_]|$)/i;
const OPEN_TARGET =
  /(^|[^A-Za-z0-9_])(abenteuer|saga|adventure|projekt|terra\s*cona)(?=[^A-Za-z0-9_]|$)/i;
const MY_CURRENT =
  /(^|[^A-Za-z0-9_])(meine?[sn]?|aktuelle?[sn]?|jetzige[sn]?|aktive[sn]?)(?=[^A-Za-z0-9_]|$)/i;
const CHAR_NOUN =
  /(^|[^A-Za-z0-9_])(charakter(?:e)?|characters?|held(?:in|en)?|pcs?)(?=[^A-Za-z0-9_]|$)/i;
/** Do not match „am besten“ / „was wäre best“ — only rank adjectives for characters. */
const STRONGEST =
  /(^|[^A-Za-z0-9_])(stärkst(?:e[rn]?)?|mächtigst(?:e[rn]?)?|höchste[rn]?\s+stufe|strongest)(?=[^A-Za-z0-9_]|$)/i;
const CREATE_CHAR =
  /(^|[^A-Za-z0-9_])((?:n(?:euen?)?|neue[nrs]?)\s+charakter|charakter\s+(?:anlegen|erstellen|machen)|(?:lege|erstell(?:e)?|mach(?:e)?)\s+(?:mir\s+)?(?:einen?\s+)?(?:n(?:euen?)?\s+|neue[nrs]?\s+)?charakter|create\s+character|new\s+character)(?=[^A-Za-z0-9_]|$)/i;

function has(q: string, re: RegExp): boolean {
  re.lastIndex = 0;
  return re.test(q);
}

/** True when the user clearly wants their (current) adventure opened in-app. */
export function matchOpenActiveAdventureIntent(question: string): boolean {
  const q = question.replace(/\s+/g, ' ').trim();
  if (!q || q.length > 180) return false;
  if (!has(q, OPEN_VERB) || !has(q, OPEN_TARGET)) return false;
  if (has(q, MY_CURRENT)) return true;
  if (/(^|[^A-Za-z0-9_])(terra\s*cona|testabenteuer)(?=[^A-Za-z0-9_]|$)/i.test(q)) {
    return true;
  }
  if (
    /^(öffne|zeige?|open)(?=[^A-Za-z0-9_]|$)/i.test(q) &&
    /(^|[^A-Za-z0-9_])(abenteuer|saga|adventure)(?=[^A-Za-z0-9_]|$)/i.test(q)
  ) {
    return true;
  }
  return false;
}

export function matchOpenStrongestCharacterIntent(question: string): boolean {
  const q = question.replace(/\s+/g, ' ').trim();
  if (!q || q.length > 180) return false;
  if (!has(q, OPEN_VERB) || !has(q, CHAR_NOUN)) return false;
  return has(q, STRONGEST) || has(q, MY_CURRENT);
}

/** Extract a likely character name after open-verbs, e.g. „öffne Brenna“. */
export function extractOpenCharacterNameQuery(question: string): string | null {
  const q = intentHead(question);
  if (!q) return null;
  if (!has(q, OPEN_VERB)) return null;
  // „öffne [mal] [den/die/mein] Charakter Brenna“ / „öffne Brenna Steelsong“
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

const NAME_STOP =
  /^(abenteuer|saga|bibliothek|einstellungen|settings|aiberto|alberto|charakter|held|heldin|ai|mcp|wesen|konzept|anlegen|erstellen|machen|an|mir|bitte)$/i;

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
  if (!name || NAME_STOP.test(name)) return false;
  // Reject command verbs / fillers even if capitalized by accident.
  if (/^(Anlegen|Erstellen|Machen|An|Mir|Bitte)$/i.test(name)) return false;
  // Letters only (allow hyphen/apostrophe); „anlegen“ after „Charakter“ is not a name.
  if (!/^[\p{L}][\p{L}'-]{0,40}(?:\s+[\p{L}][\p{L}'-]{0,40}){0,2}$/u.test(name)) {
    return false;
  }
  return !/^(anlegen|erstellen|machen|öffnen|zeige|zeige)$/i.test(name.split(/\s+/)[0] ?? '');
}

/** „nämlich Kamara Alboinette“ / „namens …“ / „neuen Charakter Kamara …“. */
export function extractCreateCharacterName(question: string): string | null {
  const q = intentHead(question);
  if (!q) return null;
  const named = q.match(
    /(?:nämlich|namens|genannt|heißt|called|name\s*[:=])\s+([A-Za-zÄÖÜäöüß'-]+(?:\s+[A-Za-zÄÖÜäöüß'-]+){0,2})/i,
  );
  if (named?.[1] && looksLikePersonName(named[1])) {
    return normalizePersonName(named[1]);
  }
  // Only treat token after „Charakter“ as name when it looks like a proper noun (capitalized).
  const afterNew = q.match(/neue[nrs]?\s+charakter\s+([A-ZÄÖÜ][\wäöüßÄÖÜ'-]*(?:\s+[A-ZÄÖÜ][\wäöüßÄÖÜ'-]*){0,2})/);
  if (afterNew?.[1] && looksLikePersonName(afterNew[1])) {
    return normalizePersonName(afterNew[1]);
  }
  return null;
}

/** Lore/body after the command head — capped for character.create description. */
export function extractCreateCharacterDescription(question: string): string | null {
  const full = question.replace(/\r\n/g, '\n').trim();
  if (full.length < 80) return null;
  const head = intentHead(full);
  let body = full.slice(head.length).trim();
  if (!body) {
    // Command + lore in one block: drop the first sentence-ish command.
    const cut = full.search(/\n\n|WESEN DER|SERIENBIBEL|1\.\s+Kernidee/i);
    body = cut > 40 ? full.slice(cut).trim() : full.slice(Math.min(full.length, 120)).trim();
  }
  if (body.length < 40) return null;
  const capped = body.length > 1_500 ? `${body.slice(0, 1_499)}…` : body;
  return capped;
}

/** „nicht anlegen / nicht erstellen / keinen Charakter“ — never auto-write. */
export function hasNegatedCreateIntent(question: string): boolean {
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

/**
 * Analyse / Empfehlung ohne klare Create-Handlung → kein Write-Fast-Path.
 * „analysiere und lege dann an“ bleibt Create (beide Signale).
 */
export function hasAnalyzeWithoutCreateIntent(question: string): boolean {
  const head = intentHead(question);
  if (!head) return false;
  const analyze =
    /(^|[^A-Za-z0-9_])(analysier(?:e|en|t)?|analyse|bewerte(?:n)?|einordnen|vorschlagen|empfehl(?:e|en|ung)?|nur\s+prüfen)(?=[^A-Za-z0-9_]|$)/i.test(
      head,
    ) ||
    /(^|[^A-Za-z0-9_])(zuerst|erst|nur)\s+analys/i.test(head);
  if (!analyze) return false;
  const explicitCreate =
    has(head, CREATE_CHAR) ||
    /(^|[^A-Za-z0-9_])(dann|danach|anschließend|und).{0,48}(anlegen|erstellen|create\s+character)(?=[^A-Za-z0-9_]|$)/i.test(
      head,
    );
  return !explicitCreate;
}

export function matchCreateCharacterIntent(question: string): boolean {
  if (hasNegatedCreateIntent(question)) return false;
  if (hasAnalyzeWithoutCreateIntent(question)) return false;
  return has(intentHead(question), CREATE_CHAR);
}

/**
 * True when the user wants judgment / build advice, not only a silent tool action.
 * Long lore pastes and „wie/traits/archetyp …“ must reach the model after tools.
 */
export function needsModelEvaluation(question: string): boolean {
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

export function detectAibertoChatFastPath(
  question: string,
): AibertoChatFastPathKind | null {
  const full = question.replace(/\s+/g, ' ').trim();
  if (!full) return null;
  // Route verbs from the command head only — lore pastes contain „beste“, „Charakter“, „öffnen“.
  const q = intentHead(full);

  // Create BEFORE open-strongest — „neuen Charakter anlegen … was am besten …“ must not open Brenna.
  if (matchCreateCharacterIntent(full)) {
    return extractCreateCharacterName(full)
      ? 'create-named-character'
      : 'navigate-create-character';
  }

  if (matchOpenActiveAdventureIntent(q)) return 'open-active-adventure';

  // Never open existing PCs when creating / pasting lore (Brenna trap on „am besten“).
  const createish =
    matchCreateCharacterIntent(full) ||
    /(^|[^A-Za-z0-9_])(anlegen|erstellen|nämlich)(?=[^A-Za-z0-9_]|$)/i.test(q) ||
    full.length >= 600;

  // „öffne meinen stärksten Charakter“ before bare list/name intents.
  if (
    !createish &&
    q.length <= 180 &&
    has(q, OPEN_VERB) &&
    has(q, CHAR_NOUN) &&
    has(q, STRONGEST)
  ) {
    return 'open-strongest-character';
  }
  // „öffne meinen Charakter“ (singular) without name → primary pick. Not „zeig meine Charaktere“.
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
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(aiberto|alberto)(?=[^A-Za-z0-9_]|$)/i,
    ) ||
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
    /(bibliothek|library|\/library)/i.test(q)
  ) {
    return 'navigate-library-characters';
  }

  if (
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(items|gegenstände|inventar)(?=[^A-Za-z0-9_]|$)/i,
    ) &&
    /(bibliothek|library|\/library)/i.test(q)
  ) {
    return 'navigate-library-items';
  }

  if (
    matchNavigatePhrase(
      q,
      /(^|[^A-Za-z0-9_])(bibliothek|library)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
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
    matchNavigatePhrase(q, /(^|[^A-Za-z0-9_])(saga\s+erstellen|neues\s+abenteuer)(?=[^A-Za-z0-9_]|$)/i)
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
  if (
    matchListIntent(
      q,
      /(^|[^A-Za-z0-9_])(npcs?|kreaturen|wesen)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'list-npcs';
  }
  if (
    matchListIntent(
      q,
      /(^|[^A-Za-z0-9_])(welten|worlds?)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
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
    matchListIntent(
      q,
      /(^|[^A-Za-z0-9_])(sessions?|sitzungen)(?=[^A-Za-z0-9_]|$)/i,
    )
  ) {
    return 'list-sessions';
  }

  return null;
}

export function planAibertoChatFastPath(
  kind: AibertoChatFastPathKind,
  question = '',
): AibertoFastPathPlan {
  switch (kind) {
    case 'open-active-adventure':
      return {
        kind,
        steps: [
          { toolId: 'project.list', args: {} },
          { toolId: 'app.navigate', argsFrom: 'active-project-overview' },
        ],
      };
    case 'open-strongest-character':
      return {
        kind,
        nameQuery: null,
        steps: [
          { toolId: 'character.list', args: {} },
          { toolId: 'app.navigate', argsFrom: 'character-public' },
        ],
      };
    case 'open-named-character':
      return {
        kind,
        nameQuery: extractOpenCharacterNameQuery(question),
        steps: [
          { toolId: 'character.list', args: {} },
          { toolId: 'app.navigate', argsFrom: 'character-public' },
        ],
      };
    case 'create-named-character': {
      const name = extractCreateCharacterName(question) ?? 'Neuer Charakter';
      return {
        kind,
        name,
        description: extractCreateCharacterDescription(question),
        steps: [{ toolId: 'character.create', argsFrom: 'create-named' }],
      };
    }
    case 'list-characters':
      return {
        kind,
        steps: [{ toolId: 'character.list', args: {} }],
        answerFrom: 'list-preview',
        answerFallback: 'Hier sind deine Charaktere.',
      };
    case 'list-items':
      return {
        kind,
        steps: [{ toolId: 'item.list', args: {} }],
        answerFrom: 'list-preview',
        answerFallback: 'Hier sind deine Items.',
      };
    case 'list-npcs':
      return {
        kind,
        steps: [{ toolId: 'npc.list', args: {} }],
        answerFrom: 'list-preview',
        answerFallback: 'Hier sind deine NPCs.',
      };
    case 'list-worlds':
      return {
        kind,
        steps: [{ toolId: 'world.list', args: {} }],
        answerFrom: 'list-preview',
        answerFallback: 'Hier sind deine Welten.',
      };
    case 'list-projects':
      return {
        kind,
        steps: [{ toolId: 'project.list', args: {} }],
        answerFrom: 'list-preview',
        answerFallback: 'Hier sind deine Abenteuer.',
      };
    case 'list-sessions':
      return {
        kind,
        steps: [{ toolId: 'session.list', args: {} }],
        answerFrom: 'list-preview',
        answerFallback: 'Hier sind deine Sessions.',
      };
    case 'navigate-library':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/library' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Bibliothek geöffnet.',
      };
    case 'navigate-library-characters':
      return {
        kind,
        steps: [
          { toolId: 'app.navigate', args: { route: '/library/player-characters' } },
        ],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Charakter-Bibliothek geöffnet.',
      };
    case 'navigate-library-items':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/library/items' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Item-Bibliothek geöffnet.',
      };
    case 'navigate-settings-ai':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/settings/ai' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'AI-Einstellungen geöffnet.',
      };
    case 'navigate-settings-aiberto':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/settings/aiberto' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Aiberto-Einstellungen geöffnet.',
      };
    case 'navigate-create-saga':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/sagas/new' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Neue-Saga-Screen geöffnet.',
      };
    case 'navigate-create-character':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/character-editor' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Charakter-Editor geöffnet.',
      };
    case 'navigate-marketplace':
      return {
        kind,
        steps: [{ toolId: 'app.navigate', args: { route: '/marketplace' } }],
        answerFrom: 'navigate-confirm',
        answerFallback: 'Marketplace geöffnet.',
      };
    case 'host-session-live':
      return {
        kind,
        steps: [
          { toolId: 'project.list', args: {} },
          { toolId: 'session.list', args: {} },
          { toolId: 'app.navigate', argsFrom: 'active-session-live-gm' },
        ],
      };
  }
}

export function pickCharacterFromList(
  characters: readonly unknown[],
  opts: { readonly strongest?: boolean; readonly nameQuery?: string | null },
): AibertoCharacterPick | null {
  const rows: AibertoCharacterPick[] = [];
  for (const raw of characters) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const row = raw as Record<string, unknown>;
    const publicId = typeof row.publicId === 'string' ? row.publicId.trim() : '';
    if (!publicId.startsWith('CH-')) continue;
    const name = typeof row.name === 'string' ? row.name.trim() : publicId;
    const id = typeof row.id === 'string' ? row.id : publicId;
    const level =
      typeof row.level === 'number' && Number.isFinite(row.level) ? Math.floor(row.level) : 1;
    rows.push({ id, publicId, name, level });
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
    // Named miss must not open a different character (no strongest/first fallback).
    return null;
  }

  if (opts.strongest !== false) {
    return [...rows].sort((a, b) => {
      if (b.level !== a.level) return b.level - a.level;
      return a.name.localeCompare(b.name, 'de');
    })[0]!;
  }
  return rows[0] ?? null;
}

export function formatOpenAdventureConfirm(input: {
  readonly title: string;
  readonly publicId: string;
  readonly path: string;
}): string {
  return `Fertig — „${input.title}“ (${input.publicId}) ist in der App geöffnet.`;
}

export function formatOpenCharacterConfirm(input: {
  readonly name: string;
  readonly publicId: string;
  readonly level: number;
  readonly path: string;
}): string {
  return `Fertig — „${input.name}“ (${input.publicId}, Stufe ${input.level}) ist im Charakter-Screen geöffnet.`;
}

export function formatCreateCharacterConfirm(input: {
  readonly name: string;
  readonly publicId: string;
  readonly path: string;
}): string {
  return (
    `Fertig — Charakter „${input.name}“ (${input.publicId}) ist angelegt und geöffnet. ` +
    'Als Nächstes: Archetyp/Spezies im Editor setzen; Skills und Attribute kann ich per character.update nachziehen.'
  );
}

export function formatNavigateConfirm(path: string, fallback: string): string {
  return path ? `Fertig — geöffnet: ${path}` : fallback;
}
