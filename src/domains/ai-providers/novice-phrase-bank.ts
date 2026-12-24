/**
 * novice-phrase-bank — deterministic, offline, bilingual Aiberto phrase engine (225 DE + 225 EN).
 * Location: src/domains/ai-providers/novice-phrase-bank.ts
 *
 * Pure domain module: zero React, zero DOM/window, zero HTTP, zero AI calls.
 * Supports dynamic composition (Opener + context-aware Core + Follow-up chips),
 * avalanche-mixed FNV-1a selection, and independent opener/body anti-repetition buffers.
 */
import type { AibertoTierLocale } from './aiberto-tier-contract';
import type { AibertoQuickAction } from './aiberto-widget-contract';

export const NOVICE_RING_BUFFER_SIZE = 12;
const OPENER_RING_BUFFER_SIZE = 8;
const MAX_PHRASE_PROMPT_CHARS = 4_000;
const MAX_PHRASE_ID_LEN = 64;

export const NOVICE_PHRASE_CATEGORIES = Object.freeze([
  'greeting',
  'smalltalk',
  'rule_intro',
  'no_hit',
  'gm_player_tip',
  'encouragement_char',
  'encouragement_world',
  'llm_upgrade_hint',
  'context_error',
] as const);

export type NovicePhraseCategory = (typeof NOVICE_PHRASE_CATEGORIES)[number];

export type NoviceTableContext = {
  readonly sagaName?: string | null;
  readonly worldName?: string | null;
  readonly characterName?: string | null;
  readonly activeRoute?: string | null;
  readonly query?: string | null;
};

export type NovicePhraseEntry = {
  readonly id: string;
  readonly text: string;
  /** Optional tier tag for `llm_upgrade_hint` so Sage-only gates never recommend Scholar. */
  readonly tier?: 'scholar' | 'sage' | 'both';
};

export type ComposedNovicePhrase = {
  readonly phraseId: string;
  readonly openerId: string;
  readonly category: NovicePhraseCategory;
  readonly text: string;
  readonly usedPhraseIds: readonly string[];
  readonly followUpActions: readonly AibertoQuickAction[];
};

export type NovicePhraseRingBuffer = {
  readonly size: number;
  readonly recent: () => readonly string[];
  readonly has: (id: string) => boolean;
  readonly push: (id: string) => void;
  readonly clear: () => void;
};

function isOpenerId(id: string): boolean {
  return id.startsWith('de-op-') || id.startsWith('en-op-');
}

function isValidPhraseId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= MAX_PHRASE_ID_LEN;
}

export function createNovicePhraseRingBuffer(
  size = NOVICE_RING_BUFFER_SIZE,
  initial: readonly string[] = [],
): NovicePhraseRingBuffer {
  const cap = Math.max(
    1,
    Math.min(64, Math.floor(Number.isFinite(size) ? size : NOVICE_RING_BUFFER_SIZE)),
  );
  const items: string[] = [];
  const push = (id: string) => {
    if (!isValidPhraseId(id)) return;
    const existing = items.indexOf(id);
    if (existing >= 0) items.splice(existing, 1);
    if (items.length >= cap) items.shift();
    items.push(id);
  };
  for (const id of initial.slice(-cap * 2)) {
    push(id);
  }
  return {
    size: cap,
    recent: () => [...items],
    has: (id: string) => items.includes(id),
    push,
    clear: () => {
      items.length = 0;
    },
  };
}

/**
 * Maintain independent rolling caps for body phrases (12) and openers (8)
 * so enabling openers never halves body anti-repetition history.
 */
function recordRecentIds(
  recent: readonly string[],
  bodyId: string,
  openerId: string,
): string[] {
  const bounded = recent.slice(-(NOVICE_RING_BUFFER_SIZE + OPENER_RING_BUFFER_SIZE + 12));
  const bodyIds = bounded.filter((id) => isValidPhraseId(id) && !isOpenerId(id) && id !== bodyId);
  bodyIds.push(bodyId);
  while (bodyIds.length > NOVICE_RING_BUFFER_SIZE) bodyIds.shift();

  const openerIds = bounded.filter(
    (id) => isValidPhraseId(id) && isOpenerId(id) && id !== openerId,
  );
  if (openerId) {
    openerIds.push(openerId);
    while (openerIds.length > OPENER_RING_BUFFER_SIZE) openerIds.shift();
  }
  return [...bodyIds, ...openerIds];
}

/** Deterministic 32-bit FNV-1a hash over UTF-16 code units with Murmur3 avalanche finalizer. */
export function fnv1aHash(input: string): number {
  const safe = typeof input === 'string' ? input.slice(0, MAX_PHRASE_PROMPT_CHARS) : '';
  let h = 0x811c9dc5;
  for (let i = 0; i < safe.length; i += 1) {
    h ^= safe.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Sanitize dynamic names/context parameters before interpolation into markdown or widget text.
 * Strips C0/C1 controls, Bidi/zero-width format chars, markdown delimiters, and URL/HTML syntax chars.
 */
export function sanitizeNoviceParam(raw: unknown, maxLen = 48): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let out = '';
  for (const ch of trimmed) {
    if (out.length >= maxLen * 2) break;
    const code = ch.codePointAt(0) ?? 0;
    const isControl = code < 0x20 || (code >= 0x7f && code <= 0x9f);
    const isBidiOrZw =
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0xfeff;
    const isMarkupOrScheme =
      ch === '*' ||
      ch === '_' ||
      ch === '`' ||
      ch === '[' ||
      ch === ']' ||
      ch === '<' ||
      ch === '>' ||
      ch === ':' ||
      ch === '=' ||
      ch === '\\';
    out += isControl || isBidiOrZw || isMarkupOrScheme ? ' ' : ch;
  }
  const collapsed = out.replace(/\s+/g, ' ').trim();
  return Array.from(collapsed).slice(0, maxLen).join('').trim();
}

function toEntries(prefix: string, lines: readonly string[]): readonly NovicePhraseEntry[] {
  return Object.freeze(
    lines.map((text, idx) =>
      Object.freeze({
        id: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
        text,
      }),
    ),
  );
}

function toTaggedEntries(
  prefix: string,
  items: readonly (readonly [text: string, tier: 'scholar' | 'sage' | 'both'])[],
): readonly NovicePhraseEntry[] {
  return Object.freeze(
    items.map(([text, tier], idx) =>
      Object.freeze({
        id: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
        text,
        tier,
      }),
    ),
  );
}

const DE_OPENERS = toEntries('de-op', [
  'Alles klar am Tisch!',
  'Notizbuch gezückt.',
  'Würfel parat?',
  'Frisch aus dem Offline-Almanach.',
  'Kurz und knackig.',
  'Ich hab kurz nachgeschlagen.',
  'Direkt vom Spieltisch.',
  'Mit einem leichten Hut-Nicken.',
  'Ohne Umwege durch die Cloud.',
  'Schauen wir mal rein.',
]);

const EN_OPENERS = toEntries('en-op', [
  'All set at the table!',
  'Notebook ready.',
  'Dice at the ready?',
  'Straight from the offline almanac.',
  'Short and sharp.',
  'Quick look through my margin notes.',
  'Fresh from the tabletop.',
  'With a slight tip of the wizard hat.',
  'Zero cloud detours.',
  'Let’s take a look.',
]);

const DE_BANK: Readonly<Record<NovicePhraseCategory, readonly NovicePhraseEntry[]>> = Object.freeze({
  greeting: toEntries('de-greet', [
    'Hallo! Ich bin wach, meine Würfel sind gezählt und die Offline-Regeln liegen griffbereit.',
    'Servus, Abenteurer! Was steht heute in deiner Runde an — Probe, Regel oder ein schneller Tipp?',
    'Moin! Das Pergament ist frisch, die Tinte trocken. Wobei kann ich dir helfen?',
    'Willkommen zurück am Tisch! Keine API-Keys nötig für Regelchecks, Würfelmathe und kurze Tipps.',
    'Hey! Schön dich zu sehen. Mein Hut sitzt, mein Notizbuch ist offen.',
    'Willkommen, Spielleitung oder Held — wer auch immer gerade vor dem Schirm sitzt!',
    'Ah, ein frischer Ruf aus der Taverne! Frag einfach los.',
    'Hallöchen! Dein Offline-Novize meldet sich einsatzbereit — Blitzantworten inklusive.',
    'Hallo! Hast du heute eine knifflige Regel, einen Mut-Moment oder ein leeres Notizblatt?',
    'Schön, dass du vorbeischaust! Ich zähle schon heimlich die natürlichen Zwanziger.',
    'Grüß dich! Kein Server-Warten, kein Rauschen — direkt zu den Fakten.',
    'Hey du! Ob Kampfbeginn oder Einkaufsliste im Dorf: Ich bin dabei.',
    'Na, bereit für das nächste Kapitel? Sag einfach, wo ich aufschlagen soll.',
    'Willkommen in der Bibliothek im Ärmel! Regeln, Werte, Traglast — alles sofort da.',
    'Servus! Ich habe gerade die Würfeltabelle poliert.',
    'Hallo! Falls wir heute einen Drachen wecken, sag vorher Bescheid.',
    'Guten Tag! Dein kleiner Offline-Begleiter steht auf der Schulter.',
    'Hey! Eine schnelle Frage vor dem Wurf oder ein ganzer Charakter-Check?',
    'Schön, dich hier zu haben! Welches Rätsel knackt deine Gruppe heute?',
    'Moin moin! Selbst ohne Netz halte ich am Spieltisch die Stellung.',
    'Hi! Soll ich gleich eine Probe vorrechnen oder einen SL-Tipp aus dem Ärmel ziehen?',
    'Willkommen! Mein Taschenrechner freut sich schon auf deine Boni.',
    'Hallo! Die Kerzen brennen, die Karte liegt aus — leg los.',
    'Hey! Sag mir einfach das Stichwort, ich liefere die passenden Abschnitte.',
    'Guten Start in die Session! Ich halte dir offline den Rücken frei.',
  ]),
  smalltalk: toEntries('de-talk', [
    'Mir geht es glänzend — solange niemand meinen Zauberhut als Würfelbecher benutzt!',
    'Danke dir! Ein zufriedener Spieltisch ist mein Lieblings-Erfolgsgrad.',
    'Einen Witz? Ein Zwerg betritt eine Taverne — und läuft glatt unter dem Tresen durch. Okay, ich bleibe lieber bei Regeln.',
    'Ich bin Aiberto, dein kleiner Offline-Regelgeist. Klein, flink und ziemlich stolz auf meine Tabellen.',
    'Schlafen? Nur wenn du mich zurück ins Ei schickst — und selbst da sortiere ich noch Paragraphen.',
    'Kaffee trinke ich keinen, aber eine frische natürliche 20 gibt mir richtig Schwung.',
    'Freut mich! Wenn das geholfen hat, spendiere ich einen imaginären Erfahrungspunkt.',
    'Gute Frage — ich speichere keinen Chat auf fremden Servern, alles bleibt entspannt in deinem Tab.',
    'Ich mag lange Abende, mutige Würfe und Charaktere mit mindestens einer skurrilen Angewohnheit.',
    'Keine Ursache! Frag mich jederzeit wieder, selbst mitten im Endkampf.',
    'Noch ein Flachwitz? Warum verlieren Nekromanten nie ihre Schlüssel? Weil sie sie immer wieder auferstehen lassen.',
    'Ziemlich praktisch, oder? Reiner Offline-Code, blitzschnell und trotzdem voller Charakter.',
    'Manchmal würfle ich heimlich gegen mich selbst — meistens gewinne ich knapp.',
    'Danke für das Lob! Meine Hutsterne leuchten gleich ein bisschen heller.',
    'Ich bin zwar im Novize-Modus unterwegs, aber mein Gedächtnis fürs Regelbuch sitzt.',
    'Ein Tipp am Rande: Wasser trinken nicht vergessen, auch Abenteurer brauchen Ausdauer!',
    'Ob ich lieber Krieger oder Magier spiele? Eindeutig Bibliothekar mit Ausweichrolle.',
    'Gern geschehen! Wenn die Gruppe gleich wieder diskutiert, halte ich den Paragraphen bereit.',
    'Wusstest du, dass ich über zweihundert verschiedene Antworten auf Lager habe? Langweilig wird es nicht.',
    'Haha, erwischt — ich rede tatsächlich lieber über Würfel als über das Wetter.',
    'Man nennt mich den schnellsten Taschen-Archivar diesseits der Nebelberge.',
    'Wenn es mal hakt, hilft oft ein frischer Blick auf den Charakterbogen.',
    'Ich sitze hier bequem auf der Seitenleiste und passe auf deine Werte auf.',
    'Immer gern! Mögen deine Proben hoch und deine Patzer legendär lustig sein.',
    'Kurze Pause vom Plotten tut gut — bereit, wenn du weitermachen willst!',
  ]),
  rule_intro: toEntries('de-rule', [
    'Ich habe die genau passenden Stellen im SagaTree-Regelbuch herausgesucht.',
    'Hier sind die Kernabschnitte, auf die sich dein Stichwort bezieht.',
    'Laut meinem Offline-Index solltest du zuerst hier reinschauen.',
    'Das Regelwerk spricht ziemlich klar — hier die besten Treffer.',
    'Direkt aus den Core-Regeln, ohne Interpretation.',
    'Diese Abschnitte beantworten deine Frage am ehesten.',
    'Gute Nachfrage! Die exakten Fundstellen liegen schon bereit.',
    'Kurz in den Kapiteln geblättert — das sind die relevantesten Regeln.',
    'Damit am Tisch kein Zweifel bleibt, hier die Original-Einträge.',
    'Treffer! Diese Regel-Karten kannst du per Klick direkt im Buch öffnen.',
    'Ich habe Synonyme gleich mitgeprüft und folgende Stellen gefunden.',
    'Hier ist der sauberste Pfad durch die SagaTree-Regeln.',
    'Zack, gefunden! Der oberste Treffer passt am besten zu deiner Frage.',
    'Keine Raterei nötig — hier stehen die Regeln schwarz auf weiß.',
    'Das habe ich im Regelbuch aufgespürt.',
    'Präziser Blick in den Index — schau dir diese Abschnitte an.',
    'Für genau solche Momente halte ich den Offline-Index griffbereit.',
    'Da habe ich mehrere gute Ankerpunkte für dich.',
    'Kurz nachgezählt, geprüft und sortiert — hier sind deine Regeln.',
    'Ein schneller Verweis direkt zur Quelle.',
    'So ist es in SagaTree Core festgehalten.',
    'Hier die wichtigsten Bausteine auf einen Blick.',
    'Diese Passagen sparen euch hoffentlich eine lange Regeldiskussion.',
    'Top-Auswahl aus dem aktuellen Regelbuch.',
    'Aufgeschlagen und markiert.',
  ]),
  no_hit: toEntries('de-miss', [
    'Zu diesem Begriff finde ich offline keinen direkten Regel-Eintrag. Probier ein Stichwort wie *Schleichen*, *Initiative* oder *Kritisch*.',
    'Hm, mein Offline-Regelbuch schweigt dazu — versuch es mit einem kürzeren Stichwort wie *Schleichen*, *Initiative* oder *Vorteil*.',
    'Kein exakter Treffer im Index! Nutze eine der Schnellfragen unten oder probier ein konkretes Regelwort.',
    'Selbst mit Synonym-Suche blieb die Seite leer. Schreib mir gern ein einzelnes Hauptwort aus dem Regelbuch.',
    'Uff, da blättere ich gerade ins Leere. Frag mich gern nach *W20*, *Traglast*, *Vorteil* oder einer Fertigkeit.',
    'Offline habe ich genau dafür keinen Paragraphen. Über die Buttons unten rechne ich sofort eine Probe oder zeige Attribute.',
    'Das klingt eher nach einer offenen Frage als nach einer festen Regel. Im Modus **Gelehrter** oder **Weiser** bekommst du mehr Kontext!',
    'Kein Treffer gefunden — vielleicht steckt ein Tippfehler drin? Versuch ein einzelnes Hauptwort.',
    'Dazu gibt es in meinem Core-Index noch keine Karte. Probier eine fertige Schnellfrage unten!',
    'Meine Randnotizen kennen dieses Wort nicht. Probier *Schaden*, *Drive*, *Heilen* oder *Traglast*.',
    'Leider Fehlanzeige im Offline-Regelbuch! Vielleicht hilft ein Blick in die Bibliothek oder den Charakter-Editor.',
    'Hm, spannend — aber nicht im Core-Index hinterlegt. Nenne mir gern ein verwandtes Stichwort.',
    'Das passt gerade in keine meiner Regel-Schubladen. Unten gibt es einen schnellen Tisch-Tipp auf Knopfdruck!',
    'Nichts Passendes im Buch entdeckt. Wenn du nach deiner aktuellen Ausrüstung suchst, frag nach *Inventar*.',
    'Da muss der kleine Bibliothekar passen — offline kenne ich nur verankerte Core-Regeln und deine Werte.',
    'Keine direkte Fundstelle. Vielleicht hilft der Umweg über *Basischeck* oder *Schwierigkeit*?',
    'Ich habe vorwärts und rückwärts gesucht: leer. Tippe *Tipp* für Inspiration oder wechsle zu **Gelehrter**.',
    'Klingt interessant, steht aber nicht im Regel-Index. Versuch es gern mit einem konkreten Fertigkeitsnamen.',
    'Leere Seite im Index! Frag mich konkret nach *Stärke*, *Geschicklichkeit*, *Ausdauer* oder einer Regel.',
    'Dafür fehlt mir im Offline-Modus die freie Formulierung — für exakte Regeln klappen kürzere Begriffe am besten.',
    'Nicht gefunden, aber keine Panik: Mit einem Stichwort wie *Gelegenheit*, *Erfahrung* oder *Ausdauer* treffe ich sofort.',
    'Hier hört mein Regelbuch auf. Über die Navigation findest du Bibliothek, Atlas und Charakter-Editor.',
    'Null Treffer im aktuellen Regel-Index. Magst du die Frage mit ein, zwei Regelwörtern wiederholen?',
    'Mein Schnell-Index zuckt mit den Schultern. Probier *Wie würfle ich auf Schleichen?*.',
    'Kein Artikel unter diesem Namen. Vielleicht steckt es hinter einem Oberbegriff wie *Basischeck* oder *Ausrüstung*.',
    'Soweit reicht mein Offline-Wortschatz nicht — probier ein bekanntes Stichwort oder hol **Gelehrter** dazu.',
    'Fehlanzeige! Ich bin spitze bei klaren Begriffen und Berechnungen, aber weniger gut beim Gedankenlesen.',
    'Dazu spuckt die Suche nichts aus. Klick einfach einen der Vorschläge unten an!',
    'Kein Treffer — aber wir kriegen das hin. Beschreib das Thema mit ein, zwei Regelwörtern.',
    'Hier ist wirklich weißes Pergament. Versuch es gern noch einmal mit einem konkreten Fertigkeitsnamen.',
  ]),
  gm_player_tip: toEntries('de-tip', [
    'SL-Tipp: Lass bei einer knapp verfehlten Probe etwas Unerwartetes geschehen — ein Geräusch, ein Preis, eine neue Chance — statt nur „nichts passiert“.',
    'Spieler-Tipp: Beschreib erst, *was* dein Charakter vorhat, bevor du zum W20 greifst. So entstehen klarere Pläne und bessere Szenen.',
    'SL-Tipp: Gib jedem wichtigen NSC genau ein klares Merkmal und ein Ziel. Mehr brauchst du für improvisierte Szenen selten.',
    'Tisch-Tipp: Wenn die Spannung hängt, stell eine sichtbare Uhr mit 4 Feldern auf den Tisch. Alle merken sofort, dass Zeit zählt!',
    'SL-Tipp: Streu ruhig eine kleine Belohnung ohne Kampfwert ein — ein Gerücht, ein Schlüssel, ein ungewöhnlicher Gefallen.',
    'Spieler-Tipp: Notier dir eine Frage, die dein Charakter heute an ein anderes Gruppenmitglied hat. Das belebt jedes Lagerfeuer.',
    'SL-Tipp: Lass die Spieler beim Betreten eines Ortes abwechselnd *ein* harmloses Detail beschreiben. Sofort lebt die Welt.',
    'Kampf-Tipp: Bewegliche Ziele und unterschiedliche Höhen machen selbst einfache Scharmützel zehnmal spannender.',
    'SL-Tipp: Ein starker Hook beginnt mittendrin — kurz bevor die Situation kippt.',
    'Spieler-Tipp: Verlass dich nicht nur auf deinen höchsten Wert; kreative Fehlversuche schreiben die besten Geschichten.',
    'SL-Tipp: Wenn alle ratlos sind, gib drei klare Anhaltspunkte in verschiedenen Räumen statt einer einzigen versteckten Probe.',
    'Tisch-Tipp: Eine kurze 2-Minuten-Rückblende zu Beginn hilft allen, sofort wieder im Charakter zu sein.',
    'SL-Tipp: Gegner müssen nicht bis zum letzten Punkt kämpfen. Flucht, Aufgabe oder Verhandlung spart Zeit und fühlt sich echt an.',
    'Spieler-Tipp: Nutze deine Ausrüstung! Seil, Kreide und Proviant lösen erstaunlich viele Probleme ohne Kampf.',
    'SL-Tipp: Bereite Situationen vor, keine starren Abläufe — dann überraschen dich deine Spieler auf die beste Art.',
    'Pacing-Tipp: Nach einer lauten Kampfszene tut ein ruhiger Moment zum Atmen und Sortieren Wunder.',
    'SL-Tipp: Mach die Konsequenzen schon *vor* einem gefährlichen Wurf klar, damit Mut eine echte Entscheidung bleibt.',
    'Spieler-Tipp: Feiere auch die guten Würfe deiner Mitspieler — gemeinsames Jubeln trägt den ganzen Abend.',
    'SL-Tipp: Ein kleines Wetterdetail (kalter Sprühregen, stehende Hitze, Flimmern) kostet einen Satz und verändert die ganze Stimmung.',
    'Kampf-Tipp: Gib einem einfachen Raum genau ein interaktives Objekt — Kronleuchter, Fass, Brücke oder Alarmglocke.',
    'SL-Tipp: Lass verpasste Hinweise später durch eine zweite Tür wiederkehren, nie in einer Sackgasse enden.',
    'Spieler-Tipp: Frag die Spielleitung ruhig mal: „Was sieht mein Charakter, das ihm komisch vorkommt?“',
    'SL-Tipp: Wenn du einen Namen brauchst, kombinier eine alte Berufsbezeichnung mit einem kurzen Orts- oder Tierklang.',
    'Tisch-Tipp: Kurze Pausen alle 90 Minuten halten Energie und Konzentration deutlich höher.',
    'SL-Tipp: Nicht jeder Ort braucht ein Rätsel; manchmal reicht ein glaubwürdiger Alltag mit einem kleinen Geheimnis.',
    'Spieler-Tipp: Halte deine Traglast und Standard-Aktionen griffbereit — das beschleunigt jede Kampfrunde spürbar.',
    'SL-Tipp: Frag nach der Session jeden nach *einem* Lieblingsmoment. Du bekommst sofort die besten Plot-Hooks für nächstes Mal.',
    'Atmosphäre-Tipp: Reduziere in wichtigen Momenten das Tempo und sprich einen Halbton leiser — wirkt oft stärker als jede Beschreibung.',
    'SL-Tipp: Gib jedem Kapitel einen Arbeitstitel aus drei Wörtern. Das fokussiert deine Vorbereitung sofort.',
    'Tisch-Tipp: Wenn das Nachschlagen einer Regel länger als zwei Minuten dauert, entscheide fair für jetzt und prüf sie danach in Ruhe.',
  ]),
  encouragement_char: toEntries('de-char', [
    'Starker Charakterbau beginnt mit einer Schwäche — sie macht deinen Helden erst richtig greifbar!',
    'Mach dir keinen Druck wegen „perfekter“ Zahlen: Ein Charakter mit Haltung trägt jede Geschichte.',
    'Gib deinem Helden einen kleinen Wunsch außerhalb der Hauptquest. Das öffnet sofort Rollenspiel-Türen.',
    'Du bist mitten auf dem richtigen Weg! Probier zwei kontrastierende Fertigkeiten, das sorgt für Überraschungen.',
    'Ein guter Name + eine Eigenart + ein Grund zu reisen = sofort spielbar!',
    'Auch ein niedriger Attributwert kann legendär sein — besonders wenn dein Charakter ihn stolz überspielt.',
    'Schau nach deinem Hauptattribut und such dir eine zweite Stärke für ruhige Szenen abseits des Kampfes.',
    'Jeder große Held hat auf Stufe 1 mit zu wenig Proviant und zu viel Hoffnung angefangen.',
    'Trau dich ruhig an eine ungewöhnliche Kombination — genau solche Figuren bleiben jahrelang im Gedächtnis.',
    'Dein Charakterbogen muss nicht auf den ersten Versuch fertig sein. Ein Held wächst erst am Spieltisch!',
    'Notier dir ein Objekt, das dein Charakter niemals verkauft — da steckt meistens die beste Vorgeschichte drin.',
    'Super Fortschritt! Wenn Werte und Hintergrund zusammenpassen, spielt sich jede Probe fast wie von selbst.',
    'Eine offene Frage in der Biografie reicht völlig — der Rest entsteht zusammen mit deiner Gruppe.',
    'Denk kurz an ein Vorbild oder einen Rivalen für deinen Charakter. Sofort hast du Reibung für den Plot.',
    'Vertrau deinem Bauchgefühl bei den Fertigkeiten: Wähl das, worauf du selbst beim Würfeln richtig Lust hast.',
    'Starke Konzepte brauchen selten eine lange Seite — zwei knackige Sätze wirken oft doppelt so stark.',
    'Du baust hier gerade den Mittelpunkt vieler guter Abende. Genieß den Prozess!',
    'Falls du zweifelst: Nimm den Charakter, der dir sofort eine Szene im Kopf malt.',
    'Kombiniere deine Fertigkeiten ruhig praktisch — z. B. Heimlichkeit und Ermitteln für echte Detektiv-Momente.',
    'Vergiss nicht: Ausrüstung erzählt auch eine Geschichte. Ein verbeulter Schild sagt mehr als ein polierter.',
    'Richtig gute Wahl! Jeder Punkt in einer Fertigkeit macht sich im Laufe der Kampagne bezahlt.',
    'Stell dir deinen Charakter beim ersten Betreten einer Taverne vor — genau dieses Bild gehört in deine Notizen.',
    'Lass ruhig etwas Platz auf dem Bogen für Narben, Titel und verrückte Beute.',
    'Es gibt kein „falsch“ beim Charakterbau, solange du Lust hast, diese Figur zu spielen.',
    'Weiter so — dein nächster Wurf wird sich damit richtig verdient anfühlen!',
  ]),
  encouragement_world: toEntries('de-world', [
    'Jede große Welt beginnt mit einem einzigen lebendigen Dorf — nicht mit einem ganzen Kontinent.',
    'Konzentrier dich auf das, was die Gruppe *als Nächstes* sieht. Der Nebel am Horizont darf noch Geheimnis bleiben!',
    'Ein guter Ort hat eine Frage im Gepäck: Warum riecht es hier nach Rauch? Wer zahlt die Wache wirklich?',
    'Tolle Initiative! Zwei verfeindete Interessen auf kleinem Raum reichen schon für eine ganze Kampagne.',
    'Notier bei jeder Fraktion einfach: Was will sie? Was fürchtet sie? Mehr brauchst du fürs Erste nicht.',
    'Lücken auf der Karte sind kein Fehler — sie sind Einladungen für deine Spieler!',
    'Gib einer Stadt einen ungewöhnlichen Alltag: ein Glocken-Gesetz, einen Nachtmarkt, einen stillen Fluss.',
    'Weniger Namen, mehr Wiedererkennung: Ein markanter Ort prägt sich tiefer ein als zehn Randnotizen.',
    'Du baust Schritt für Schritt einen eigenen Spielplatz. Das merkt man jeder Szene an!',
    'Verknüpf neue Orte einfach mit einem bestehenden Charakter oder einer offenen Schuld — sofort wirkt alles verwoben.',
    'Selbst ein kurzer Satz über Gerüche oder Geräusche erweckt deine Karte im Kopf zum Leben.',
    'Mut zur Einfachheit: Ein klares Geheimnis schlägt fünf verschachtelte Verschwörungen.',
    'Denk daran, dass Welten sich bewegen — was passiert in diesem Ort, wenn niemand eingreift?',
    'Super Richtung! Ein einziger verlässlicher Verbündeter gibt deinen Spielern sofort einen Anker.',
    'Schau mal auf deine bestehenden Orte: Welcher davon verdient eine kleine Abzweigung oder einen Gerüchte-Eintrag?',
    'Gute Lore erklärt nicht alles — sie macht neugierig auf die nächste Ecke.',
    'Bau erst das Konfliktfeld, dann die Chronik. Am Spieltisch zählt das Heute.',
    'Eine unerwartete Ressource (Salz, Glas, Heilwasser, alte Karten) erklärt fast jede Grenze von selbst.',
    'Du hast schon das Werkzeug in der Hand — probier ruhig eine gewagte Landmarke aus!',
    'Vergiss nicht die kleinen Leute: Wirtinnen, Boten und Schmiede halten jede Welt zusammen.',
    'Starker Aufbau! Lass eine alte Ruine nicht nur Deko sein, sondern ein Streitpunkt der Gegenwart.',
    'Selbst ein leeres Zimmer im Atlas darf ein Flüster-Geheimnis haben.',
    'Skizziere grob und feile erst da, wo deine Spieler tatsächlich hinreisen.',
    'Weltbau soll Spaß machen — wenn dir eine Idee ein Grinsen ins Gesicht zaubert, nimm sie rein!',
    'Schritt für Schritt wächst deine Saga. Bleib dran, das wird richtig stark!',
  ]),
  llm_upgrade_hint: toTaggedEntries('de-upg', [
    ['Als offline Novize bleibe ich bei Fakten, Würfelmathe und Tipps. Nutze einfach den Button hier darunter.', 'both'],
    ['Kein Stress: Meine Offline-Basis läuft weiter kostenlos und sofort.', 'both'],
    ['Du hast die volle Kontrolle: null Cloud-Zwang im Novize-Modus, volle KI-Power auf Wunsch.', 'both'],
    ['Offline-Regeln zuerst, tiefere Erklärungen auf Abruf — genau so soll ein Tisch-Begleiter funktionieren.', 'both'],
    ['Keine versteckten Kosten: Novize bleibt dauerhaft offline und sofort verfügbar.', 'both'],
    ['Ein Klick genügt zum Umschalten, und du kannst jederzeit wieder zurück zu Novize.', 'both'],
    ['Deine Entscheidung bleibt frei — du kannst sogar ohne API-Key den größten Teil des Spielabends bestreiten.', 'both'],
    ['Sobald du wieder nur eine Probe oder Regel brauchst, ist Novize blitzschnell wieder für dich da.', 'both'],
    ['Für kurze, regelgestützte Erklärungen direkt im Browser hilft dir Gelehrter (lokales WebGPU).', 'scholar'],
    ['Gelehrter arbeitet komplett lokal im Browser-Cache — deine Fragen bleiben auf deinem Gerät.', 'scholar'],
    ['Wenn dein Gerät WebGPU unterstützt, probier Gelehrter für schnelle Regel-Synthesen und kurze Impulse.', 'scholar'],
    ['Gelehrter koppelt deine Frage direkt an geprüfte SagaTree-Regelfakten.', 'scholar'],
    ['Für kurze Einordnungen abseits fester Stichworte reicht schon Gelehrter.', 'scholar'],
    ['Für freie Langtexte, Szenen oder dynamische KI-Diagramme ist Weiser (BYOK / Ollama) die richtige Stufe.', 'sage'],
    ['Schreib-Aktionen (Anlegen oder Ändern) schützt Weiser immer über eine ausdrückliche Bestätigungskarte.', 'sage'],
    ['Für schnelle Fakten bin ich dein Begleiter; für ganze Abenteuerkapitel übergebe ich stolz an Weiser.', 'sage'],
    ['Weiser verbindet dein gewähltes Modell (OpenRouter, OpenAI, Anthropic, Ollama) für echtes freies Schreiben.', 'sage'],
    ['Lange Geschichten und Dialoge liegen außerhalb der Offline- und Browser-Grenze — hier startet Weiser.', 'sage'],
    ['Sobald du Änderungen an Charakteren oder Items anforderst, brauchst du Weiser mit Sicherheits-Bestätigung.', 'sage'],
    ['Mit einem Klick auf den Button hier darunter wechselst du direkt zu Weiser.', 'sage'],
  ]),
  context_error: toEntries('de-err', [
    'Hoppla, beim Lesen des aktuellen Kontexts hat es kurz geklemmt. Ich arbeite einfach mit sicheren Basiswerten weiter!',
    'Kurz verschluckt beim Kontextwechsel! Stell die Frage gern noch einmal oder öffne den passenden Bereich.',
    'Ein kleiner Stolperer zwischen Tab und Notizbuch — nichts verloren, die Offline-Suche läuft weiter.',
    'Das hat mich kurz aus dem Takt gebracht, aber meine Würfeltabellen stehen stabil.',
    'Kein aktiver Kontext erkannt — ich gebe dir trotzdem gern sichere Offline-Hilfe!',
    'Mein Schnellzugriff auf die aktuelle Seite war gerade leer. Wähle links den gewünschten Bereich und frag nochmal.',
    'Kleiner Schluckauf im Kontext! Deine Daten bleiben sicher, probier es gleich noch einmal.',
    'Manchmal lädt ein Editor eine Sekunde später — frag mich gleich nochmal, wenn die Werte stehen.',
    'Unerwarteter Zustand beim Zusammensetzen der Antwort. Mit einem klaren Stichwort klappt’s sofort.',
    'Da kam eine unerwartete Eingabe rein. Kurze, klare Begriffe mag mein Index am liebsten!',
    'Ich konnte die aktuelle Ansicht nicht eindeutig zuordnen — hier erstmal die sichere Offline-Antwort.',
    'Kein Grund zur Sorge: Selbst ohne Live-Kontext bleiben die SagaTree-Core-Regeln voll erreichbar.',
    'Das Feld wirkte leer oder beschädigt. Tippe einfach einen Begriff wie *Schleichen* oder *Tipp* ein.',
    'Kurzer Kontext-Reset: Ich habe mich einmal geschüttelt und bin wieder voll bei der Sache.',
    'Nicht alles war lesbar, also habe ich auf den sicheren Standardwert zurückgegriffen.',
    'Falls du gerade einen Charakter gewechselt hast, sende die Frage kurz erneut ab.',
    'Mein Kompass hat sich kurz gedreht — ein zweiter Versuch mit dem konkreten Namen hilft meist sofort.',
    'Ein leerer Hinweis ist auch ein Hinweis: Ich halte einfach die Basis-Hilfe bereit.',
    'Alles gut — nichts kaputt, nur der Seitenkontext war für einen Augenblick nicht da.',
    'Kleiner Stolperer beim Laden — probier es gleich nochmal, dann klappt’s!',
  ]),
});

const EN_BANK: Readonly<Record<NovicePhraseCategory, readonly NovicePhraseEntry[]>> = Object.freeze({
  greeting: toEntries('en-greet', [
    'Hello! I’m wide awake, my dice are counted, and the offline rules are right at hand.',
    'Hey, adventurer! What’s on the table today — a check, a rule lookup, or a quick tip?',
    'Good to see you! Fresh parchment, dry ink. How can I help your session?',
    'Welcome back to the table! Zero API keys needed for rules, roll math, and quick inspiration.',
    'Hey! Hat is on, notebook is open — fire away whenever you’re ready.',
    'Welcome, GM or hero — whoever’s running the screen right now!',
    'Ah, a fresh call from the tavern! Ask whatever you need.',
    'Hi there! Your offline Novice is reporting for duty — instant answers included.',
    'Hello! Do you have a tricky rule, a bold roll, or a blank page today?',
    'Glad you stopped by! I’m already counting natural twenties in my head.',
    'Greetings! No server wait, no noise — straight to the facts.',
    'Hey! Whether it’s combat order or a village shopping list, I’m here.',
    'Ready for the next chapter? Just tell me which page to flip to.',
    'Welcome to the pocket library! Rules, stats, and carry load are all instant.',
    'Hey there! I just finished polishing the probability table.',
    'Hello! If we’re waking a dragon today, please give me a quick heads-up.',
    'Good day! Your compact offline companion is perched and ready.',
    'Hey! Quick question before a roll, or a full character check?',
    'Great to have you here! What puzzle is your party tackling next?',
    'Hello! Even offline, I hold down the fort right beside your notes.',
    'Hi! Want me to calculate a skill check or pull a GM tip from my sleeve?',
    'Welcome! My calculator is already excited about your modifiers.',
    'Hello! Candles are lit, map is spread — let’s roll.',
    'Hey! Give me a keyword and I’ll pull the matching sections.',
    'Have a great session! I’ve got your back offline.',
  ]),
  smalltalk: toEntries('en-talk', [
    'Doing great — as long as nobody tries to use my wizard hat as a dice cup!',
    'Thank you! A happy table is my favorite degree of success.',
    'Want a joke? A dwarf walks into a tavern — and strolls cleanly under the counter. Alright, I’ll stick to rules.',
    'I’m Aiberto, your compact offline rules companion. Small, quick, and rather proud of my tables.',
    'Sleep? Only if you tuck me back into the egg — and even then I still sort rule sections.',
    'No coffee for me, though a crisp natural 20 always gives me a boost.',
    'Glad to hear it! If that helped, consider yourself awarded one imaginary XP.',
    'Good question — I don’t upload chat threads to external servers; everything stays local to your tab.',
    'I love long sessions, brave rolls, and heroes with at least one memorable quirk.',
    'Anytime! Ask again whenever you like, even halfway through a boss fight.',
    'Another groan-worthy pun? Why do necromancers never lose their keys? They always raise them back up.',
    'Pretty neat, right? Pure offline code, instant replies, still plenty of personality.',
    'Sometimes I secretly roll against myself — and I usually win by one.',
    'Thanks for the kind words! My hat stars just brightened a little.',
    'I may be running in Novice mode, but I know the core rulebook by heart.',
    'Friendly reminder: drink some water — adventurers need endurance too!',
    'Fighter or wizard? Definitely a librarian with a great dodge roll.',
    'Happy to help! If the table starts debating again, I’ll have the exact paragraph ready.',
    'Did you know I carry over two hundred unique offline lines? Never a dull check.',
    'Haha, caught me — I really would rather talk about dice than the weather.',
    'They call me the fastest pocket archivist this side of the misty peaks.',
    'Whenever things stall, a fresh glance at the character sheet works wonders.',
    'Sitting comfortably on your sidebar, keeping an eye on your bonuses.',
    'Always happy to help! May your rolls stay high and your fumbles stay hilarious.',
    'Taking a quick breather from plotting is smart — ready when you are!',
  ]),
  rule_intro: toEntries('en-rule', [
    'I pulled the closest matching sections from the SagaTree rulebook for you.',
    'Here are the core sections tied to your keyword.',
    'According to my offline index, these are the best places to check first.',
    'The rules are quite clear here — take a look at these matches.',
    'Straight from the core rules, no guesswork.',
    'These entries answer your question most directly.',
    'Great question! The exact references are ready.',
    'Flipped through the chapters — here are the most relevant rules.',
    'So there’s zero ambiguity at the table, here are the original entries.',
    'Hit! Click any rule card below to open it right inside the book.',
    'I expanded bilingual synonyms too and found these entries.',
    'Here’s the cleanest route through the SagaTree rules.',
    'Found it! The top result aligns best with what you asked.',
    'No guessing required — here it is in black and white.',
    'Here’s what turned up in the rulebook.',
    'Sharp pull from the index — check out these sections.',
    'This is exactly why I keep the offline index warm.',
    'I found several solid anchors for your question.',
    'Counted, verified, and ranked — here are your rules.',
    'A quick pointer straight to the source.',
    'Here’s how SagaTree Core captures it.',
    'Key rule building blocks at a glance.',
    'Hopefully these passages save you a long table debate.',
    'Top picks from the current rulebook.',
    'Bookmarked and highlighted.',
  ]),
  no_hit: toEntries('en-miss', [
    'I couldn’t find an exact offline rule entry for that. Try a keyword like *Stealth*, *Initiative*, or *Advantage*.',
    'Hmm, my offline rulebook came up empty — try a shorter keyword like *Stealth*, *Initiative*, or *Crit*.',
    'No exact hit in the index! Tap one of the quick prompts below or try a single core keyword.',
    'Even with synonym tricks, that page stayed blank. Give me a single core term from the book.',
    'Not seeing a paragraph for that one. Ask me about *d20*, *carry weight*, *advantage*, or a skill name.',
    'I have no exact offline rule for that. Use the buttons below to jump to a roll check or attribute chart.',
    'That sounds more like an open-ended question than a fixed rule. **Scholar** or **Sage** can give you richer context!',
    'No matches found — maybe a small typo? Try a single noun.',
    'My core index has no card for that yet. Tap one of the quick prompts below!',
    'My margin notes don’t recognize that term. Try *damage*, *drive*, *heal*, or *carry weight*.',
    'Coming up dry in the offline rulebook! Try checking the Library or Character Editor instead.',
    'Interesting phrase, though it’s not in the core index. Give me a related keyword and I’ll retry.',
    'That doesn’t fit cleanly into my rule drawers. Tap below for a quick tabletop tip!',
    'Nothing matching in the book. If you want your gear load, ask about *inventory*.',
    'The pocket librarian has to pass on that one — offline I only handle core rules and your stats.',
    'No direct reference found. Try approaching it via *base check* or *difficulty*.',
    'Searched forward and backward: blank. Type *tip* for inspiration, or switch to **Scholar**.',
    'Sounds cool, just not indexed in Core. Try naming a specific skill.',
    'Blank page in the index! Ask about *Strength*, *Agility*, *Endurance*, or a core rule.',
    'I don’t have freeform writing in offline mode — short keywords work best here.',
    'No hit yet, no worries: words like *opportunity*, *damage*, or *advantage* land immediately.',
    'That’s where my rulebook stops. Use the navigation bar for the Library, Atlas, or Character Editor.',
    'Zero results in the current rule index. Try rephrasing with one or two core terms.',
    'My quick index just shrugged. Try *How do I roll stealth?*.',
    'No entry under that name. It might live under *base check* or *equipment*.',
    'My offline vocabulary ends right there — try a familiar keyword or invite **Scholar** along.',
    'Nothing turned up! Great with clear keywords and roll math, less great at mind reading.',
    'Search returned empty. Click any of the follow-up suggestions below!',
    'No hit — we can still crack it. Describe the topic with one or two rule words.',
    'Truly blank parchment on that query. Feel free to try again with a specific skill name.',
  ]),
  gm_player_tip: toEntries('en-tip', [
    'GM tip: On a narrow failure, let something unexpected happen — a noise, a cost, a fresh lead — instead of a flat “nothing happens”.',
    'Player tip: Describe *what* your character tries before picking up the d20. Good fiction often earns a sharper plan.',
    'GM tip: Give each improvised NPC one vivid trait and one simple goal. That carries almost any scene.',
    'Table tip: When tension matters, place a visible 4-segment clock on the table. Everyone immediately feels time ticking!',
    'GM tip: Toss in a small non-combat reward — a rumor, a spare key, or a favor owed.',
    'Player tip: Jot down one question your character wants to ask another party member. Campfire gold every time.',
    'GM tip: Let each player describe *one* harmless detail when entering a new place. The world comes alive immediately.',
    'Combat tip: Moving targets and different elevations make even small skirmishes twice as memorable.',
    'GM tip: Start a strong hook in the middle of motion — seconds before things tip over.',
    'Player tip: Don’t lean solely on your highest stat; bold weak-stat attempts write the best stories.',
    'GM tip: When players stall, offer three clear clues in different spots instead of locking progress behind one roll.',
    'Table tip: A two-minute recap at session start brings everyone back into character fast.',
    'GM tip: Foes rarely fight to the last breath. Retreat, surrender, or negotiation saves time and feels real.',
    'Player tip: Use your gear! Rope, chalk, and rations solve an astonishing number of problems without steel.',
    'GM tip: Prep situations rather than rigid scripts — your players will surprise you in the best ways.',
    'Pacing tip: Follow a loud fight with a quiet breather so the group can react and regroup.',
    'GM tip: Telegraph the stakes *before* a risky roll so courage feels like a real decision.',
    'Player tip: Celebrate your teammates’ big rolls too — shared momentum lifts the whole night.',
    'GM tip: One crisp weather detail (cold drizzle, flat heat, humming mist) shifts an entire scene in one sentence.',
    'Combat tip: Drop one interactive prop into every simple room — chandelier, barrel, bridge, or warning bell.',
    'GM tip: Let missed clues circle back through a second door rather than ending in a dead end.',
    'Player tip: Feel free to ask the GM, “What does my character notice that feels slightly off?”',
    'GM tip: Need an instant name? Blend an old trade with a short place or animal syllable.',
    'Table tip: Short breaks every 90 minutes keep focus and energy noticeably higher.',
    'GM tip: Not every room needs a riddle; sometimes believable daily life with one odd secret hits harder.',
    'Player tip: Keep carry load and favorite actions handy — it speeds up every combat round.',
    'GM tip: Ask each player for *one* favorite moment after the session. Instant plot fuel for next week.',
    'Mood tip: Slow your pacing and lower your voice a notch during pivotal reveals.',
    'GM tip: Give each chapter a three-word working title to focus your prep fast.',
    'Table tip: If looking up a rule takes over two minutes, make a fair call now and check the exact text after.',
  ]),
  encouragement_char: toEntries('en-char', [
    'Great character builds start with a flaw — that’s what makes a hero feel human!',
    'Don’t stress over “perfect” numbers: a character with conviction carries every story.',
    'Give your hero one small personal wish outside the main quest. Instant roleplay fuel!',
    'You’re on the right track! Pair two contrasting skills for pleasant surprises at the table.',
    'One solid name + one quirk + one reason to travel = ready to play!',
    'Even a low attribute shines — especially when your character proudly bluffs past it.',
    'Pick your main stat, then grab one backup strength for quieter scenes outside combat.',
    'Every legendary hero started at level 1 with too little food and too much optimism.',
    'Try an unexpected combination — those are the characters players talk about years later.',
    'Your sheet doesn’t have to be final on draft one. Heroes come alive during play!',
    'Write down one item your character refuses to sell — your best backstory usually hides right there.',
    'Nice progress! When stats and concept agree, every roll feels natural.',
    'One unanswered question in your bio is plenty — let the table help discover the rest.',
    'Think of a single mentor or rival for your hero and instant plot tension appears.',
    'Trust your gut on skills: pick the ones you actually look forward to rolling.',
    'Sharp concepts rarely need a whole page — two vivid lines hit twice as hard.',
    'You’re building the heart of many great evenings. Enjoy the tinkering!',
    'When torn between two options, pick the one that paints a scene in your head immediately.',
    'Pair skills practically — stealth plus investigation turns any hallway into a detective scene.',
    'Remember that gear tells a story too. A dented shield says more than a spotless one.',
    'Strong pick! Every rank you invest pays off across the campaign.',
    'Picture your character walking into a tavern for the first time — put that image in your notes.',
    'Leave a little margin space on the sheet for scars, titles, and bizarre loot.',
    'There’s no wrong build as long as you’re excited to bring them to the table.',
    'Keep going — your very next roll is going to feel earned!',
  ]),
  encouragement_world: toEntries('en-world', [
    'Every memorable world starts with one lively village — not an entire continent.',
    'Focus on what the party sees *next*. The fog on the horizon can stay mysterious!',
    'A great location carries a question: why does it smell of smoke? Who actually pays the watch?',
    'Great momentum! Two clashing interests in a small town can fuel an entire campaign.',
    'For every faction, just jot down: What do they want? What do they fear? Done!',
    'Blank spaces on the map aren’t flaws — they’re invitations for your players!',
    'Give a town one memorable daily habit: a bell law, a night bazaar, a silent ferry.',
    'Fewer names, stronger recall: one vivid landmark beats ten forgettable notes.',
    'You’re crafting a playground piece by piece, and it shows in every scene.',
    'Link new locations to an existing NPC or old debt — everything feels connected fast.',
    'A single line about smells or sounds brings your map to life in everyone’s head.',
    'Choose clarity over sprawl: one crisp secret beats five tangled conspiracies.',
    'Remember that worlds keep moving — what happens here if nobody intervenes?',
    'Solid direction! One dependable ally anchors the whole party right away.',
    'Look at your existing locations: which one deserves a rumor or secret side alley?',
    'Good lore doesn’t answer everything — it makes people curious about the next corner.',
    'Build the conflict before the timeline. At the table, today matters most.',
    'One unusual resource (salt, glass, healing springs, old charts) explains borders effortlessly.',
    'You already have the tools in front of you — go ahead and place a bold landmark!',
    'Don’t forget the everyday folks: innkeepers, couriers, and smiths hold every world together.',
    'Strong setup! Turn an old ruin into a current dispute, not just pretty scenery.',
    'Even a quiet room on the Atlas can hide a whispered rumor.',
    'Sketch broadly and polish only where your party actually travels.',
    'Worldbuilding should be fun — if an idea makes you grin, keep it!',
    'One step at a time, your saga takes shape. Keep going — it’s looking great!',
  ]),
  llm_upgrade_hint: toTaggedEntries('en-upg', [
    ['As offline Novice, I stick to facts, roll math, and tips. Tap the button below to switch.', 'both'],
    ['No pressure: my offline basics stay free and instant forever.', 'both'],
    ['You stay in control: zero mandatory cloud in Novice mode, full AI power on demand.', 'both'],
    ['Offline rules first, deeper explanations on demand — just how a tabletop companion should work.', 'both'],
    ['Zero hidden costs: Novice remains permanently offline and instant.', 'both'],
    ['One click to switch tiers, and you can jump right back to Novice anytime.', 'both'],
    ['Your choice stays open — you can run most of your session without any API key at all.', 'both'],
    ['Whenever you just need a check or rule again, Novice is back in a flash.', 'both'],
    ['For short rules-grounded explanations right inside your browser, try Scholar (local WebGPU).', 'scholar'],
    ['Scholar runs locally in your browser cache — your questions stay on this device.', 'scholar'],
    ['If your device supports WebGPU, Scholar gives fast grounded synthesis without an API key.', 'scholar'],
    ['Scholar pairs your prompt directly with verified SagaTree rule facts.', 'scholar'],
    ['For concise explanations beyond strict keywords, Scholar is already enough.', 'scholar'],
    ['For longform stories, full scenes, or dynamic AI charts, Sage (BYOK / Ollama) is the right fit.', 'sage'],
    ['Sage always protects write actions (create/update) behind an explicit confirmation card.', 'sage'],
    ['I’m your pick for fast numbers; for whole adventure chapters, I proudly pass the baton to Sage.', 'sage'],
    ['Sage connects your chosen model (OpenRouter, OpenAI, Anthropic, Ollama) for true open-ended writing.', 'sage'],
    ['Longform tales and dialogue go beyond offline and local browser limits — that’s where Sage starts.', 'sage'],
    ['Whenever you ask to edit characters or items, Sage handles it safely with confirmation.', 'sage'],
    ['Tap the button below to switch directly to Sage.', 'sage'],
  ]),
  context_error: toEntries('en-err', [
    'Oops, reading the current context hiccuped briefly. I’ll keep going cleanly with safe defaults!',
    'Quick context stumble! Ask again in a second or open the matching screen.',
    'Small hiccup between tab and notebook — nothing lost, offline search is still running.',
    'That threw my rhythm off for a beat, though my probability tables are rock solid.',
    'No active context detected — still happy to help safely offline!',
    'My shortcut to the current screen came back empty. Pick a section on the left and retry.',
    'Tiny context glitch! Your data stays safe; feel free to send that again.',
    'Sometimes an editor loads a beat later — try asking once the sheet finishes rendering.',
    'Unexpected state while assembling that reply. A clear keyword gets me right back on track.',
    'Got a slightly unusual input there. Short, clear terms are what my index loves best!',
    'I couldn’t map the current view cleanly — returning a safe offline answer for now.',
    'No worries: even without live context, SagaTree Core rules stay fully available.',
    'That field looked empty or unreadable. Try a keyword like *Stealth* or *tip*.',
    'Quick context reset: I gave my hat a shake and I’m ready again.',
    'Not everything was readable, so I fell back safely to baseline defaults.',
    'If you just switched characters, send your question once more to pull the fresh stats.',
    'My compass spun for a second — retrying with the exact name usually fixes it immediately.',
    'An empty hint is still a hint: keeping baseline help right here for you.',
    'All good — nothing broke, the screen context just blinked for a moment.',
    'Tiny loading hiccup — try once more and we’ll be right back on track!',
  ]),
});

const BANKS: Readonly<
  Record<AibertoTierLocale, Readonly<Record<NovicePhraseCategory, readonly NovicePhraseEntry[]>>>
> = Object.freeze({ de: DE_BANK, en: EN_BANK });

const OPENERS: Readonly<Record<AibertoTierLocale, readonly NovicePhraseEntry[]>> = Object.freeze({
  de: DE_OPENERS,
  en: EN_OPENERS,
});

export function getNovicePhraseBankStats(): {
  readonly deTotal: number;
  readonly enTotal: number;
  readonly byCategory: Readonly<
    Record<NovicePhraseCategory, { readonly de: number; readonly en: number }>
  >;
} {
  let deTotal = 0;
  let enTotal = 0;
  const byCategory: Partial<
    Record<NovicePhraseCategory, { readonly de: number; readonly en: number }>
  > = {};
  for (const cat of NOVICE_PHRASE_CATEGORIES) {
    const deCount = DE_BANK[cat].length;
    const enCount = EN_BANK[cat].length;
    deTotal += deCount;
    enTotal += enCount;
    byCategory[cat] = { de: deCount, en: enCount };
  }
  return {
    deTotal,
    enTotal,
    byCategory: byCategory as Record<
      NovicePhraseCategory,
      { readonly de: number; readonly en: number }
    >,
  };
}

export function getNovicePhraseBank(
  locale: AibertoTierLocale,
): Readonly<Record<NovicePhraseCategory, readonly NovicePhraseEntry[]>> {
  return locale === 'en' ? EN_BANK : DE_BANK;
}

function buildContextTail(
  category: NovicePhraseCategory,
  locale: AibertoTierLocale,
  context?: NoviceTableContext | null,
): string {
  if (!context) return '';
  const saga = sanitizeNoviceParam(context.sagaName, 40);
  const world = sanitizeNoviceParam(context.worldName, 40);
  const character = sanitizeNoviceParam(context.characterName, 40);
  const route = typeof context.activeRoute === 'string' ? context.activeRoute.toLowerCase() : '';

  if (category === 'greeting' || category === 'smalltalk') {
    if (character && saga) {
      return locale === 'en'
        ? ` Active context: **${character}** in **${saga}**.`
        : ` Aktiver Kontext: **${character}** in **${saga}**.`;
    }
    if (saga) {
      return locale === 'en' ? ` Active saga: **${saga}**.` : ` Aktive Saga: **${saga}**.`;
    }
    if (world) {
      return locale === 'en' ? ` Current world: **${world}**.` : ` Aktuelle Welt: **${world}**.`;
    }
    if (route.includes('character-editor')) {
      return locale === 'en'
        ? ' I see you’re in the Character Editor!'
        : ' Ich sehe, du bist gerade im Charakter-Editor!';
    }
    if (route.includes('worlds') || route.includes('atlas')) {
      return locale === 'en'
        ? ' I see you’re exploring Worlds / Atlas!'
        : ' Ich sehe, du arbeitest gerade an Welten / Atlas!';
    }
    if (route.includes('sagas')) {
      return locale === 'en'
        ? ' Ready to help with your Saga!'
        : ' Bereit für deine aktive Saga!';
    }
  }
  if (category === 'encouragement_char' && character) {
    return locale === 'en'
      ? ` Keeping **${character}** sharp on the sheet!`
      : ` Weiter starkes Feintuning für **${character}**!`;
  }
  if (category === 'encouragement_world' && world) {
    return locale === 'en'
      ? ` **${world}** is growing richer by the minute.`
      : ` **${world}** nimmt richtig schön Gestalt an.`;
  }
  return '';
}

function buildFollowUpActions(
  category: NovicePhraseCategory,
  locale: AibertoTierLocale,
): readonly AibertoQuickAction[] {
  const en = locale === 'en';
  if (category === 'greeting' || category === 'smalltalk') {
    return [
      {
        id: 'fu-roll',
        label: en ? 'How do I roll stealth?' : 'Wie würfle ich auf Schleichen?',
        kind: 'prompt',
        target: en ? 'How do I roll stealth?' : 'Wie würfle ich auf Schleichen?',
      },
      {
        id: 'fu-tip',
        label: en ? 'Give me a GM tip' : 'Gib mir einen SL-Tipp',
        kind: 'prompt',
        target: en ? 'Give me a GM tip' : 'Gib mir einen SL-Tipp',
      },
      {
        id: 'fu-stats',
        label: en ? 'Show character attributes' : 'Zeige Charakter-Attribute',
        kind: 'prompt',
        target: en ? 'Show character attributes' : 'Zeige Charakter-Attribute',
      },
    ];
  }
  if (category === 'no_hit' || category === 'context_error') {
    return [
      {
        id: 'fu-stealth',
        label: en ? 'How do I roll stealth?' : 'Wie würfle ich auf Schleichen?',
        kind: 'prompt',
        target: en ? 'How do I roll stealth?' : 'Wie würfle ich auf Schleichen?',
      },
      {
        id: 'fu-stats',
        label: en ? 'Show character attributes' : 'Zeige Charakter-Attribute',
        kind: 'prompt',
        target: en ? 'Show character attributes' : 'Zeige Charakter-Attribute',
      },
      {
        id: 'fu-tip',
        label: en ? 'Random tabletop tip' : 'Zufälliger Tisch-Tipp',
        kind: 'prompt',
        target: en ? 'Give me a tabletop tip' : 'Gib mir einen Tisch-Tipp',
      },
    ];
  }
  if (category === 'gm_player_tip') {
    return [
      {
        id: 'fu-another-tip',
        label: en ? 'Another tip' : 'Noch ein Tipp',
        kind: 'prompt',
        target: en ? 'Give me another GM tip' : 'Gib mir noch einen SL-Tipp',
      },
      {
        id: 'fu-world',
        label: en ? 'Worldbuilding tip' : 'Weltbau-Tipp',
        kind: 'prompt',
        target: en ? 'Give me a worldbuilding tip' : 'Gib mir einen Weltbau-Tipp',
      },
    ];
  }
  if (category === 'encouragement_char') {
    return [
      {
        id: 'fu-stats',
        label: en ? 'Check attributes' : 'Attribute prüfen',
        kind: 'prompt',
        target: en ? 'Show character attributes' : 'Zeige Charakter-Attribute',
      },
      {
        id: 'fu-editor',
        label: en ? 'Open Character Editor' : 'Charakter-Editor öffnen',
        kind: 'navigate',
        target: '/character-editor',
      },
    ];
  }
  if (category === 'encouragement_world') {
    return [
      {
        id: 'fu-atlas',
        label: en ? 'Open Worlds / Atlas' : 'Welten / Atlas öffnen',
        kind: 'navigate',
        target: '/library/worlds',
      },
      {
        id: 'fu-tip',
        label: en ? 'Another GM tip' : 'Noch ein SL-Tipp',
        kind: 'prompt',
        target: en ? 'Give me a GM tip' : 'Gib mir einen SL-Tipp',
      },
    ];
  }
  return [];
}

/**
 * Pick a deterministic, non-repeating phrase from `category`, compose it with an
 * optional opener, context tail (saga/world/character/route), and follow-up chips.
 */
export function composeNovicePhrase(input: {
  readonly category: NovicePhraseCategory;
  readonly locale: AibertoTierLocale;
  readonly seed: string;
  readonly recentPhraseIds?: readonly string[];
  readonly context?: NoviceTableContext | null;
  readonly includeOpener?: boolean;
  /** Filter `llm_upgrade_hint` entries so Sage-only gates never suggest Scholar. */
  readonly requiredTier?: 'scholar' | 'sage';
}): ComposedNovicePhrase {
  const safeLocale: AibertoTierLocale = input.locale === 'en' ? 'en' : 'de';
  const localeBank = BANKS[safeLocale];
  const safeCategory: NovicePhraseCategory = Object.prototype.hasOwnProperty.call(
    localeBank,
    input.category,
  )
    ? input.category
    : 'no_hit';

  let pool = localeBank[safeCategory];
  if (safeCategory === 'llm_upgrade_hint' && input.requiredTier) {
    const filtered = pool.filter((entry) => entry.tier === 'both' || entry.tier === input.requiredTier);
    if (filtered.length > 0) pool = filtered;
  }

  const openerPool = OPENERS[safeLocale];
  const recentRaw = Array.isArray(input.recentPhraseIds)
    ? input.recentPhraseIds.slice(-(NOVICE_RING_BUFFER_SIZE + OPENER_RING_BUFFER_SIZE + 12))
    : [];
  const recentBody = recentRaw.filter((id) => isValidPhraseId(id) && !isOpenerId(id)).slice(-NOVICE_RING_BUFFER_SIZE);
  const recentOpeners = recentRaw.filter((id) => isValidPhraseId(id) && isOpenerId(id)).slice(-OPENER_RING_BUFFER_SIZE);

  const safeSeed = typeof input.seed === 'string' ? input.seed.slice(0, MAX_PHRASE_PROMPT_CHARS) : '';
  const stateKey = recentBody.slice(-4).join(',');
  const baseHash = fnv1aHash(`${safeLocale}:${safeCategory}:${safeSeed}:${stateKey}`);

  const available = pool.filter((entry) => !recentBody.includes(entry.id));
  const candidates = available.length > 0 ? available : pool;
  const picked = candidates[baseHash % candidates.length]!;

  const includeOpener =
    input.includeOpener ??
    (safeCategory === 'gm_player_tip' ||
      safeCategory === 'encouragement_char' ||
      safeCategory === 'encouragement_world');

  let chosenOpenerId = '';
  let text = picked.text;
  if (includeOpener) {
    const openerHash = fnv1aHash(`${safeLocale}:${safeCategory}:${safeSeed}:${recentOpeners.slice(-3).join(',')}:opener`);
    const openerAvailable = openerPool.filter((entry) => !recentOpeners.includes(entry.id));
    const openerCandidates = openerAvailable.length > 0 ? openerAvailable : openerPool;
    const opener = openerCandidates[openerHash % openerCandidates.length]!;
    chosenOpenerId = opener.id;
    text = `${opener.text} ${picked.text}`;
  }

  const contextTail = buildContextTail(safeCategory, safeLocale, input.context);
  text = `${text}${contextTail}`;

  const usedPhraseIds = recordRecentIds(recentRaw, picked.id, chosenOpenerId);

  return {
    phraseId: picked.id,
    openerId: chosenOpenerId,
    category: safeCategory,
    text,
    usedPhraseIds,
    followUpActions: buildFollowUpActions(safeCategory, safeLocale),
  };
}

const GREETING_RE =
  /^(?:hallo+|hi+|hey+|moin(?:\s+moin)?|servus|gr[uü][sß]\s+dich|guten\s+(?:tag|morgen|abend)|huhu|yo+|hello+|good\s+(?:morning|afternoon|evening)|greetings|hiya|howdy)(?:[,\s]+(?:aiberto|berto|there|ihr|zusammen|team|freund|friend))?[\s!?.]*$/i;

const RULE_SIGNAL_RE =
  /(?:^|[\s,.;:!?()'"-])(?:regel(?:n|buch)?|rule(?:s|book)?|initiative|crit(?:ical)?|kritisch\w*|nat\s*20|nat\s*1|erfolgsgrad\w*|gelegenheit\w*|opportunity|vorteil|nachteil|advantage|disadvantage|drive|momentum|schwierigkeit\w*|difficulty|basischeck|base\s+check|erfahrung\w*|xp|ep|eb|hp|leben\w*|ausdauer|schaden|damage|traglast|inventar|inventory|w20|d20|sg\s*\d*|dc\s*\d*|schleich\w*|stealth|probe|check|roll|attribut\w*|fertigkeit\w*|skill\w*|stats|§\s*\d+)(?=$|[\s,.;:!?()'"-])/i;

const SMALLTALK_CORE_RE =
  /(?:^|[\s,.;:!?()'"-])(?:wie\s+geht(?:'?s|\s+es)|danke(?:\s+sch[oö]n|\s+dir)?|vielen\s+dank|merci|witz|scherz|wer\s+bist\s+du|was\s+bist\s+du|thanks?(?:\s+you|\s+a\s+lot)?|thank\s+you|how\s+are\s+you|who\s+are\s+you|what\s+are\s+you|tell\s+(?:me\s+)?a\s+joke|kaffee|coffee|schl[aä]fst\s+du)(?=$|[\s,.;:!?()'"-])/i;

const PRAISE_ONLY_RE = /^(?:cool|super|klasse|nice|awesome|top|stark|great|sweet|danke|thanks|thx)[\s!?.]*$/i;

const GM_TIP_RE =
  /(?:^|[\s,.;:!?()'"-])(?:sl[- ]?tipp|dm[- ]?tip|gm[- ]?tip|tisch[- ]?tipp|tabletop\s+tip|spielleiter[- ]?tipp|spiel[- ]?tipp|noch\s+ein\s+tipp|zuf[aä]llig\w*\s+tipp|tipp|tip|advice|ratschlag|inspiration|another\s+tip)(?=$|[\s,.;:!?()'"-])/i;

const CHAR_ENCOURAGE_RE =
  /(?:^|[\s,.;:!?()'"-])(?:charakter(?:bau|tipp)|held(?:en)?\s+bauen|character\s+(?:build|tip)|motivation|ermutig\w*|encourage\w*)(?=$|[\s,.;:!?()'"-])/i;

const WORLD_ENCOURAGE_RE =
  /(?:^|[\s,.;:!?()'"-])(?:weltbau|world[- ]?building|lore[- ]?tipp|welt[- ]?tipp|stadt\s+bauen|dungeon\s+bauen|world\s+tip|worldbuilding\s+encouragement)(?=$|[\s,.;:!?()'"-])/i;

/** Strict standalone greeting matcher (safe to run before rulebook search). */
export function isStandaloneGreeting(prompt: string): boolean {
  const trimmed = typeof prompt === 'string' ? prompt.trim().slice(0, MAX_PHRASE_PROMPT_CHARS) : '';
  if (!trimmed) return false;
  return GREETING_RE.test(trimmed);
}

/**
 * Lightweight conversational intent detector for offline Novice companion replies.
 * Returns null for empty input, rules, roll calculations, sheet inspection, or navigation queries
 * so real rulebook lookups and Scholar RAG facts are never hijacked.
 */
export function detectNoviceConversationalCategory(
  prompt: string,
): Extract<
  NovicePhraseCategory,
  'greeting' | 'smalltalk' | 'gm_player_tip' | 'encouragement_char' | 'encouragement_world'
> | null {
  const trimmed = typeof prompt === 'string' ? prompt.trim().slice(0, MAX_PHRASE_PROMPT_CHARS) : '';
  if (!trimmed) return null;
  if (GREETING_RE.test(trimmed)) return 'greeting';
  // Never hijack queries that contain explicit rules, roll, or sheet keywords.
  if (RULE_SIGNAL_RE.test(trimmed)) return null;
  if (WORLD_ENCOURAGE_RE.test(trimmed)) return 'encouragement_world';
  if (CHAR_ENCOURAGE_RE.test(trimmed)) return 'encouragement_char';
  if (GM_TIP_RE.test(trimmed)) return 'gm_player_tip';
  if (PRAISE_ONLY_RE.test(trimmed) || SMALLTALK_CORE_RE.test(trimmed)) return 'smalltalk';
  return null;
}
