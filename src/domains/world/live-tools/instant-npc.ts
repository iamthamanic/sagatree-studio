/**
 * World-adaptive deterministic Instant-NPC & name generator (TOOL-01).
 * Pure domain module — zero LLM, zero React, zero DB/HTTP imports.
 * Covers all 10 WORLD_NAMING_STYLE_TAGS and all 6 WORLD_SETTING_GENRES.
 * Location: src/domains/world/live-tools/instant-npc.ts
 */
import {
  isWorldSettingGenre,
  normalizeNamingStyleTags,
  type WorldNamingStyleTag,
  type WorldSettingGenre,
} from '../setting-presets.ts';
import {
  createLiveToolsRng,
  normalizeLiveToolsLocale,
  normalizeNameKey,
  pickOne,
  type LiveToolsLocale,
} from './rng.ts';

type BilingualText = { readonly de: string; readonly en: string };
type NamePool = {
  readonly first: readonly string[];
  readonly last: readonly string[];
};

const NAME_POOLS: Readonly<Record<WorldNamingStyleTag, NamePool>> = {
  nordic: {
    first: ['Astrid', 'Bjorn', 'Freya', 'Gunnar', 'Halvor', 'Ingrid', 'Sigrid', 'Torsten', 'Ylva', 'Soren'],
    last: ['Eisenbart', 'Frostwall', 'Sturmkamm', 'Nordwind', 'Runenblick', 'Birkental', 'Skaldson', 'Nebelstein'],
  },
  mediterranean: {
    first: ['Alessio', 'Beatrice', 'Cosimo', 'Daria', 'Elvio', 'Fiorenza', 'Lorenzo', 'Matteo', 'Nerea', 'Vittoria'],
    last: ['Bellini', 'Castelli', 'Ferrara', 'Marino', 'Monti', 'Palazzo', 'Sorelli', 'Valente'],
  },
  oriental: {
    first: ['Amira', 'Farid', 'Hana', 'Karim', 'Layla', 'Nasim', 'Omar', 'Samira', 'Tariq', 'Yasmin'],
    last: ['al-Hakim', 'al-Nadir', 'ibn-Saif', 'al-Qasim', 'Darwish', 'Haddad', 'Mansoor', 'Rashid'],
  },
  slavic: {
    first: ['Bogdan', 'Darya', 'Igor', 'Katya', 'Marek', 'Mila', 'Nadia', 'Pavel', 'Radimir', 'Zora'],
    last: ['Kovacs', 'Moroz', 'Novak', 'Orlov', 'Sokolov', 'Varga', 'Volkov', 'Zima'],
  },
  elvish: {
    first: ['Aelindra', 'Caelum', 'Elowen', 'Faelar', 'Lirael', 'Naeris', 'Sylvar', 'Thalindra', 'Vaelen', 'Ysolde'],
    last: ['Silberblatt', 'Sternenruf', 'Morgenlicht', 'Dornenwind', 'Mondlied', 'Taublatt', 'Nebelzweig', 'Goldhain'],
  },
  orcish: {
    first: ['Brug', 'Dorga', 'Grish', 'Krag', 'Morgak', 'Ruk', 'Skara', 'Thokk', 'Urzul', 'Vorg'],
    last: ['Eisenfaust', 'Knochenbrecher', 'Aschenklinge', 'Felskiefer', 'Blutnarbe', 'Gluthorn', 'Spaltaxt', 'Tiefzahn'],
  },
  'cyber-street': {
    first: ['Axle', 'Chrome', 'Glitch', 'Juno', 'Kairo', 'Nyx', 'Raze', 'Sable', 'Vex', 'Zero'],
    last: ['Byte', 'Hex', 'Kowalski', 'Neon', 'Pulse', 'Shift', 'Sparks', 'Wire'],
  },
  corpo: {
    first: ['Adrian', 'Celeste', 'Evelyn', 'Haruki', 'Julian', 'Kenji', 'Maren', 'Sloane', 'Victor', 'Wren'],
    last: ['Aether', 'Cardenas', 'Halloway', 'Kestrel', 'Mercer', 'Sato', 'Sterling', 'Vance'],
  },
  alien: {
    first: ['Arix', 'Chael', 'Ixra', 'Keln', 'Oruun', 'Qira', 'Syrak', 'Tazh', 'Vexel', 'Zhor'],
    last: ["'Kal", "'Mora", "'Nex", "'Tahl", "'Vorn", "'Xil", "of-Theta", "of-Vael"],
  },
  neutral: {
    first: ['Alden', 'Bram', 'Clara', 'Elena', 'Finn', 'Greta', 'Jonah', 'Mara', 'Nora', 'Timo'],
    last: ['Bauer', 'Brandt', 'Fuchs', 'Hartmann', 'Keller', 'Lindner', 'Richter', 'Weber'],
  },
};

const GENRE_DEFAULT_NAMING_STYLE: Readonly<Record<WorldSettingGenre, WorldNamingStyleTag>> = {
  fantasy: 'neutral',
  'sci-fi': 'alien',
  cyberpunk: 'cyber-street',
  horror: 'slavic',
  historical: 'mediterranean',
  custom: 'neutral',
};

const GENRE_PROFESSIONS: Readonly<Record<WorldSettingGenre, readonly BilingualText[]>> = {
  fantasy: [
    { de: 'Gasthaus-Wirt', en: 'Tavern Keeper' },
    { de: 'Waffenschmied', en: 'Weaponsmith' },
    { de: 'Kräuterkundige', en: 'Herbalist' },
    { de: 'Stadtwache', en: 'City Guard' },
    { de: 'Karawanenführer', en: 'Caravan Master' },
    { de: 'Schreiber', en: 'Scribe' },
    { de: 'Schleusenmeister', en: 'Lock Keeper' },
    { de: 'Kartenmacher', en: 'Cartographer' },
  ],
  'sci-fi': [
    { de: 'Dock-Ingenieur', en: 'Dock Engineer' },
    { de: 'Sternenpilot', en: 'Star Pilot' },
    { de: 'Xenobiologe', en: 'Xenobiologist' },
    { de: 'Quartiermeister', en: 'Quartermaster' },
    { de: 'Funkoffizier', en: 'Comms Officer' },
    { de: 'Schmuggler-Kurier', en: 'Smuggler Courier' },
    { de: 'Reaktor-Techniker', en: 'Reactor Technician' },
    { de: 'Stations-Arzt', en: 'Station Medic' },
  ],
  cyberpunk: [
    { de: 'Fixer', en: 'Fixer' },
    { de: 'Ripperdoc', en: 'Ripperdoc' },
    { de: 'Netrunner', en: 'Netrunner' },
    { de: 'Neon-Barkeeper', en: 'Neon Bartender' },
    { de: 'Drohnen-Händler', en: 'Drone Dealer' },
    { de: 'Konzern-Spitzel', en: 'Corpo Informant' },
    { de: 'Straßen-Sanitäter', en: 'Street Medic' },
    { de: 'Schwarzmarkt-Hehler', en: 'Black-Market Fence' },
  ],
  horror: [
    { de: 'Totengräber', en: 'Gravedigger' },
    { de: 'Archivar', en: 'Archivist' },
    { de: 'Nachtwächter', en: 'Night Watchman' },
    { de: 'Apotheker', en: 'Apothecary' },
    { de: 'Leichenbeschauer', en: 'Coroner' },
    { de: 'Dorfpfarrer', en: 'Village Priest' },
    { de: 'Antiquar', en: 'Antiquarian' },
    { de: 'Laternenanzünder', en: 'Lamplighter' },
  ],
  historical: [
    { de: 'Kaufmann', en: 'Merchant' },
    { de: 'Tuchhändler', en: 'Clothier' },
    { de: 'Rüstmeister', en: 'Armorer' },
    { de: 'Bote', en: 'Courier' },
    { de: 'Wirtin', en: 'Innkeeper' },
    { de: 'Syndikus', en: 'Town Clerk' },
    { de: 'Fährmann', en: 'Ferryman' },
    { de: 'Apotheker', en: 'Apothecary' },
  ],
  custom: [
    { de: 'Händler', en: 'Trader' },
    { de: 'Vermittler', en: 'Broker' },
    { de: 'Techniker', en: 'Technician' },
    { de: 'Wächter', en: 'Warden' },
    { de: 'Chronist', en: 'Chronicler' },
    { de: 'Gastgeber', en: 'Host' },
    { de: 'Führer', en: 'Guide' },
    { de: 'Handwerker', en: 'Artisan' },
  ],
};

const NOTABLE_TRAITS: readonly BilingualText[] = [
  { de: 'trägt eine auffällige Narbe über dem linken Auge', en: 'bears a prominent scar above the left eye' },
  { de: 'zählt ständig kleine Münzen oder Marken zwischen den Fingern', en: 'constantly rolls small coins or tokens between their fingers' },
  { de: 'riecht deutlich nach Rauch, Gewürzen oder Öl', en: 'smells distinctly of smoke, spices, or machine oil' },
  { de: 'trägt einen abgewetzten Mantel mit zu vielen Taschen', en: 'wears a worn coat with far too many pockets' },
  { de: 'hält beim Sprechen nie länger als zwei Sekunden Blickkontakt', en: 'never holds eye contact for more than two seconds while speaking' },
  { de: 'notiert sich Namen und Schulden in einem kleinen schwarzen Heft', en: 'jots down names and debts in a small black notebook' },
  { de: 'spricht unerwartet ruhig, selbst wenn es laut wird', en: 'keeps an unexpectedly calm voice even in noisy crowds' },
  { de: 'trägt ein seltsames Erbstück sichtbar am Hals oder Handgelenk', en: 'wears an unusual keepsake prominently around the neck or wrist' },
];

const SPEECH_QUIRKS: readonly BilingualText[] = [
  { de: 'beendet Sätze gern mit „… verstehst?“', en: 'often ends sentences with "… you follow?"' },
  { de: 'wiederholt den letzten Begriff, um Zeit zu gewinnen', en: 'repeats the last word to buy time to think' },
  { de: 'spricht von sich selbst fast nur über den Beruf', en: 'refers to themselves mainly by their trade' },
  { de: 'benutzt trockene Sprichwörter und knappe Vergleiche', en: 'leans on dry proverbs and terse metaphors' },
  { de: 'flüstert wichtige Zahlen immer, auch wenn niemand mithört', en: 'always whispers numbers even when alone' },
  { de: 'räuspert sich zweimal, bevor ein Preis genannt wird', en: 'clears their throat twice before quoting any price' },
  { de: 'mischt gelegentlich fremde Ortsnamen oder Slangwörter ein', en: 'mixes in occasional foreign placenames or street slang' },
  { de: 'stellt Gegenfragen, statt direkt zu antworten', en: 'answers direct questions with another question' },
];

const SECRET_MOTIVES: readonly BilingualText[] = [
  { de: 'schuldet einer rivalisierenden Fraktion einen hohen Gefallen', en: 'owes a major favor to a rival faction' },
  { de: 'sucht heimlich nach einem vermissten Familienmitglied', en: 'is secretly searching for a missing relative' },
  { de: 'deckt einen Schmuggelring, um die eigene Existenz zu retten', en: 'covers for a smuggling ring to stay afloat' },
  { de: 'sammelt Informationen über Fremde für einen ungenannten Auftraggeber', en: 'gathers intelligence on strangers for an unnamed patron' },
  { de: 'versteckt ein gestohlenes Dokument oder Beweisstück', en: 'is hiding a stolen document or piece of evidence' },
  { de: 'plant, die Stadt bei nächster Gelegenheit still zu verlassen', en: 'plans to slip out of town at the earliest opportunity' },
  { de: 'will einen alten Rivalen ohne eigenes Risiko ausstechen', en: 'wants to ruin an old rival without taking personal risk' },
  { de: 'hütet ein Geheimnis über den wahren Ursprung eines lokalen Ortes', en: 'guards a secret about the true origin of a local landmark' },
];

const EPITHETS: readonly BilingualText[] = [
  { de: 'der Jüngere', en: 'the Younger' },
  { de: 'der Stille', en: 'the Quiet' },
  { de: 'vom Hafen', en: 'of the Docks' },
  { de: 'mit dem grauen Mantel', en: 'in the Grey Coat' },
  { de: 'von der Ostseite', en: 'of the East Ward' },
  { de: 'der Wachsame', en: 'the Watchful' },
];

export type GenerateInstantNpcInput = {
  readonly settingGenre?: string | null;
  readonly namingStyleTags?: readonly string[] | null;
  readonly existingNames?: readonly string[] | null;
  readonly roleHint?: string | null;
  readonly seed?: string | number | null;
  readonly locale?: string | null;
};

export type InstantNpcDraft = {
  readonly name: string;
  readonly roleOrProfession: string;
  readonly namingStyleUsed: WorldNamingStyleTag;
  readonly settingGenre: WorldSettingGenre;
  readonly notableTrait: string;
  readonly speechQuirk: string;
  readonly secretMotive: string | null;
  readonly summaryDe: string;
  readonly summaryEn: string;
  readonly savePayload: {
    readonly name: string;
    readonly kind: 'npc';
    readonly description: string;
    readonly tags: readonly string[];
    readonly gmSecret: string | null;
  };
};

export type InstantNpcLoreDraft = {
  readonly title: string;
  readonly content: string;
  readonly visibility: 'party';
  readonly gmSecretNote: string | null;
  readonly tags: readonly string[];
};

function generateUniqueName(
  style: WorldNamingStyleTag,
  existingSet: ReadonlySet<string>,
  rng: () => number,
  locale: LiveToolsLocale,
): string {
  const pool = NAME_POOLS[style];
  // 1) Try fresh random first + last combinations
  for (let i = 0; i < 40; i += 1) {
    const candidate = `${pickOne(pool.first, rng)} ${pickOne(pool.last, rng)}`;
    if (!existingSet.has(normalizeNameKey(candidate))) {
      return candidate;
    }
  }
  // 2) Exhaustive Cartesian sweep
  for (const first of pool.first) {
    for (const last of pool.last) {
      const candidate = `${first} ${last}`;
      if (!existingSet.has(normalizeNameKey(candidate))) {
        return candidate;
      }
    }
  }
  // 3) Localized epithets across full Cartesian pool before numeric suffix
  for (const first of pool.first) {
    for (const last of pool.last) {
      for (const ep of EPITHETS) {
        const candidate = `${first} ${last} ${ep[locale]}`;
        if (!existingSet.has(normalizeNameKey(candidate))) {
          return candidate;
        }
      }
    }
  }
  // 4) Guaranteed unique numeric suffix
  const baseFirst = pickOne(pool.first, rng);
  const baseLast = pickOne(pool.last, rng);
  let idx = 2;
  while (existingSet.has(normalizeNameKey(`${baseFirst} ${baseLast} ${idx}`))) {
    idx += 1;
  }
  return `${baseFirst} ${baseLast} ${idx}`;
}

export function generateInstantNpcDraft(input: GenerateInstantNpcInput): InstantNpcDraft {
  const locale: LiveToolsLocale = normalizeLiveToolsLocale(input.locale);
  const rawGenre = typeof input.settingGenre === 'string' ? input.settingGenre.trim().toLowerCase() : '';
  const settingGenre: WorldSettingGenre = isWorldSettingGenre(rawGenre) ? rawGenre : 'fantasy';
  const normalizedTags = normalizeNamingStyleTags(input.namingStyleTags ?? []);
  const seed = input.seed ?? `${settingGenre}:${normalizedTags.join(',')}:npc`;
  const rng = createLiveToolsRng(seed);

  const namingStyleUsed: WorldNamingStyleTag =
    normalizedTags.length > 0
      ? pickOne(normalizedTags, rng)
      : GENRE_DEFAULT_NAMING_STYLE[settingGenre];

  const existingSet = new Set<string>();
  for (const existing of input.existingNames ?? []) {
    if (typeof existing === 'string' && existing.trim()) {
      existingSet.add(normalizeNameKey(existing));
    }
  }

  const name = generateUniqueName(namingStyleUsed, existingSet, rng, locale);
  const profEntry = pickOne(GENRE_PROFESSIONS[settingGenre], rng);
  const customRole = typeof input.roleHint === 'string' ? input.roleHint.trim().slice(0, 80) : '';
  const roleOrProfession = customRole || profEntry[locale];
  const traitEntry = pickOne(NOTABLE_TRAITS, rng);
  const quirkEntry = pickOne(SPEECH_QUIRKS, rng);
  const motiveEntry = pickOne(SECRET_MOTIVES, rng);

  const summaryDe = `${name} — ${customRole || profEntry.de}. Merkmal: ${traitEntry.de}. Sprache: ${quirkEntry.de}.`;
  const summaryEn = `${name} — ${customRole || profEntry.en}. Trait: ${traitEntry.en}. Speech: ${quirkEntry.en}.`;

  const description = locale === 'en' ? summaryEn : summaryDe;
  const tags = [settingGenre, namingStyleUsed, 'instant-npc'] as const;

  return {
    name,
    roleOrProfession,
    namingStyleUsed,
    settingGenre,
    notableTrait: traitEntry[locale],
    speechQuirk: quirkEntry[locale],
    secretMotive: motiveEntry[locale],
    summaryDe,
    summaryEn,
    savePayload: {
      name,
      kind: 'npc',
      description,
      tags,
      gmSecret: motiveEntry[locale],
    },
  };
}

/** Build an optional Lorekeeper draft keeping `secretMotive` strictly separated for `gm_only`. */
export function buildInstantNpcLoreDraft(
  draft: InstantNpcDraft,
  localeInput?: string | null,
): InstantNpcLoreDraft {
  const locale = normalizeLiveToolsLocale(localeInput);
  return {
    title: draft.name,
    content: locale === 'en' ? draft.summaryEn : draft.summaryDe,
    visibility: 'party',
    gmSecretNote: draft.secretMotive,
    tags: [...draft.savePayload.tags],
  };
}
