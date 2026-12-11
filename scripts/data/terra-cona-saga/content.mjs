/**
 * Terra Cona full-saga content pack — articles, relationships, chronicle, boards.
 * Tag: seed:terra-cona-v2
 */
import { ARTICLE_BODIES } from './high-end-expansions.mjs';
import { ACTUAL_PLAY_SESSIONS, ACTUAL_PLAY_ROSTER } from './actual-play-sessions.mjs';

export const SEED_TAG = 'seed:terra-cona-v2';
export { ARTICLE_BODIES, ACTUAL_PLAY_SESSIONS, ACTUAL_PLAY_ROSTER };

/** @deprecated Prefer ACTUAL_PLAY_SESSIONS — kept for older seed helpers */
export const SESSION_TRANSCRIPTS = ACTUAL_PLAY_SESSIONS;

/** English Azgaar name → German display + capital + type blurb */
export const REALMS = [
  { en: 'Principality of Rhauzelyrr', de: 'Fürstentum Rhauzelyrr', capital: 'Vlonvhel', type: 'Flussreich / Monarchie', focus: true },
  { en: 'Raudnoran Theocracy', de: 'Theokratie von Raudnor', capital: 'Nurgond', type: 'Theokratie', focus: true },
  { en: 'Republic of Ledsland', de: 'Republik Ledsland', capital: 'Depbury', type: 'See-Reich / Republik', focus: true },
  { en: 'Emirate of Turiyya', de: 'Emirat Turiyya', capital: 'Al Jawf', type: 'Jagd-Reich / Emirat', focus: true },
  { en: 'Grand Duchy of Leofwinia', de: 'Großherzogtum Leofwinia', capital: 'Canutebury', type: 'See-Reich / Großherzogtum', focus: true },
  { en: 'Ologdurbuz Empire', de: 'Ologdurbuz-Imperium', capital: 'Shulkrag', type: 'Imperium' },
  { en: 'Glastardh Empire', de: 'Glastardh-Imperium', capital: 'Caras Mith', type: 'Imperium' },
  { en: 'Shadish Theocracy', de: 'Shadish-Theokratie', capital: 'Whaleholt', type: 'Theokratie' },
  { en: 'Kingdom of Bilad Al Dardar', de: 'Königreich Bilad Al Dardar', capital: 'Madinat Al Qasab', type: 'Königreich' },
  { en: 'Kingdom of Horsland', de: 'Königreich Horsland', capital: 'Applewater Haven', type: 'Königreich' },
  { en: 'Principality of Terra Lutei', de: 'Fürstentum Terra Lutei', capital: 'Ad Burgum', type: 'Fürstentum' },
  { en: 'Kingdom of Margrund', de: 'Königreich Margrund', capital: 'Haukmo', type: 'Königreich' },
  { en: 'Fontanan Theocracy', de: 'Fontanan-Theokratie', capital: 'Capontano', type: 'Theokratie' },
  { en: 'Kingdom of Posuzg', de: 'Königreich Posuzg', capital: 'Durbagoi', type: 'Königreich' },
  { en: 'Principality of Romica', de: 'Fürstentum Romica', capital: 'Portus', type: 'Fürstentum' },
  { en: 'Servanian Theocracy', de: 'Servanian-Theokratie', capital: 'Margheritano', type: 'Theokratie' },
  { en: 'Grand Duchy of Warwold', de: 'Großherzogtum Warwold', capital: 'Bittertor', type: 'Großherzogtum' },
  { en: 'Duchy of Elfricia', de: 'Herzogtum Elfricia', capital: 'Elfricton', type: 'Herzogtum' },
  { en: 'Duchy of Fishland', de: 'Herzogtum Fishland', capital: 'Lowport', type: 'Herzogtum / See' },
  { en: 'Duchy of Nimfalas', de: 'Herzogtum Nimfalas', capital: 'Lanthirost', type: 'Herzogtum' },
  { en: 'Grand Duchy of Singnor', de: 'Großherzogtum Singnor', capital: 'Draughub', type: 'Großherzogtum' },
  { en: 'Grand Duchy of Rhimuzgar', de: 'Großherzogtum Rhimuzgar', capital: 'Rukhuputh', type: 'Großherzogtum' },
  { en: 'Diocese of Beornland', de: 'Diözese Beornland', capital: 'Porton', type: 'Kirchenstaat' },
];

function realmBody(r) {
  const deep = r.focus
    ? `

## Macht und Alltag
${r.de} gilt unter den dreiundzwanzig Reichen als ${r.type}. Die Residenzstadt [[${r.capital}]] bündelt Verwaltung, Glauben und Handel. Gesandte anderer Höfe – besonders aus [[Fürstentum Rhauzelyrr]], [[Theokratie von Raudnor]] und [[Republik Ledsland]] – kreuzen hier Routen und Gerüchte.

## Bezug zur Kampagne
Am Tisch spielt der Relikt-Streit „Unter der Herberge“: Was unter [[Vlonvhel]] versiegelt liegt, interessiert auch ${r.de}.`
    : `

Die Residenz liegt in [[${r.capital}]]. Im großen Spiel der [[Die dreiundzwanzig Reiche|dreiundzwanzig Reiche]] zählt ${r.de} zu den ${r.type}-Mächten. Handels- und Glaubensströme berühren früher oder später [[Vlonvhel]] und den Flussweg durch [[Fürstentum Rhauzelyrr]].`;

  return `# ${r.de}

**Typ:** ${r.type}  
**Hauptstadt:** [[${r.capital}]]  
**Kartenname (Azgaar):** ${r.en}

${r.de} ist eines der dreiundzwanzig Herrschaftsgebiete auf [[Terra Cona]].${deep}
`;
}

/** Hand-authored deep articles (titles must be unique). */
export const DEEP_ARTICLES = [
  {
    title: 'Terra Cona',
    category: 'geography',
    tags: ['Welt', 'Karte'],
    summary: 'Der Kontinent und Schauplatz der Saga.',
    body: `# Terra Cona

Terra Cona ist der kontinentale Schauplatz dieser Saga: ein Flickenteppich aus [[Die dreiundzwanzig Reiche|dreiundzwanzig Reichen]], Flüssen, Küsten und Glaubensgrenzen. Die Karte stammt aus dem Azgaar-Atlas (Seed 803099696); die Spielhandlung konzentriert sich auf [[Fürstentum Rhauzelyrr]] und seine Hauptstadt [[Vlonvhel]].

## Was Spieler merken sollen
- Reiche sind nicht austauschbar: Monarchien, Theokratien und eine Republik [[Republik Ledsland|Ledsland]] ziehen an unterschiedlichen Seilen.
- Flüsse sind Straßen. Wer [[Flussschifffahrt in Rhauzelyrr|den Fluss]] kontrolliert, kontrolliert Nachrichten und Relikte.
- Unter [[Die Herberge von Vlonvhel|der Herberge]] beginnt der Bogen „Unter der Herberge“.
`,
  },
  {
    title: 'Die dreiundzwanzig Reiche',
    category: 'history',
    tags: ['Politik', 'Karte'],
    summary: 'Überblick über alle Herrschaftsgebiete der Karte.',
    body: `# Die dreiundzwanzig Reiche

Die Karte von [[Terra Cona]] verzeichnet **23 Herrschaftsgebiete**: Monarchien, Theokratien, Herzogtümer und eine Republik. Sie sind keine dekorativen Labels – Gesandte, Zölle und Glaubenskonflikte zwischen ihnen treiben die Kampagne.

## Fokus für die Tischrunde
- [[Fürstentum Rhauzelyrr]] (Fluss, [[Vlonvhel]])
- [[Theokratie von Raudnor]] ([[Nurgond]])
- [[Republik Ledsland]] ([[Depbury]])
- [[Emirat Turiyya]] ([[Al Jawf]])
- [[Großherzogtum Leofwinia]] ([[Canutebury]])

Die übrigen Reiche erscheinen als Handelspartner, Rivalen oder Hintergrunddruck – siehe einzelne Reichsartikel.
`,
  },
  {
    title: 'Vlonvhel',
    category: 'geography',
    tags: ['Hauptstadt', 'Rhauzelyrr'],
    summary: 'Hauptstadt des Fürstentums Rhauzelyrr.',
    body: `# Vlonvhel

Vlonvhel ist die Hauptstadt des [[Fürstentum Rhauzelyrr|Fürstentums Rhauzelyrr]] und der Demo-Host der Atlas-Hierarchie (Burg 16). Auf der Karte sitzt sie am Flusskorridor; unter der Stadt liegt die [[Die Herberge von Vlonvhel|Herberge]] – gesellschaftlicher und kampagnentechnischer Anker.

## Schauplätze
- [[Die Herberge von Vlonvhel]] / [[Gastraum der Herberge]]
- Flusskai und Zoll (siehe [[Flusszoll von Rhauzelyrr]])
- Hofnahe Gassen, in denen [[Stadtwache Torm]] patrouilliert

## Kampagne
Hier landet die Gruppe in Session 1. Gerüchte über einen **versiegelten Flussgang** und ein Relikt ziehen Fäden nach [[Nurgond]] und [[Depbury]].
`,
  },
  {
    title: 'Die Herberge von Vlonvhel',
    category: 'society',
    tags: ['Herberge', 'Treffpunkt'],
    summary: 'Gesellschaftlicher Anker unter der Hauptstadt.',
    body: `# Die Herberge von Vlonvhel

Unter [[Vlonvhel]] steht die Herberge: Gastraum, Schlafsaal, Gerüchtebörse. Wirtin ist [[Wirtin Mara]]. Hier beginnt „Unter der Herberge“ – nicht als Dungeon-Tourismus, sondern als soziales Nadelöhr.

## Was hier passiert
- Session 1: Ankunft, Mara, erstes Gerücht
- Später: Treffen mit Agenten aus [[Theokratie von Raudnor|Raudnor]] und Händlern aus [[Republik Ledsland|Ledsland]]
- Der Keller führt (angeblich) zum versiegelten Gang – siehe [[Der versiegelte Flussgang]]
`,
  },
  {
    title: 'Gastraum der Herberge',
    category: 'society',
    tags: ['Herberge', 'Szene'],
    summary: 'Der öffentliche Raum der Herberge.',
    body: `# Gastraum der Herberge

Der Gastraum der [[Die Herberge von Vlonvhel|Herberge]] ist laut, warm und voller Halbwahrheiten. [[Wirtin Mara]] kennt Namen; [[Stadtwache Torm]] schaut vorbei, wenn es kracht. Ideal für Exposition, Deals und die erste Spur zum [[Das Relikt unter Vlonvhel|Relikt]].
`,
  },
  {
    title: 'Flussschifffahrt in Rhauzelyrr',
    category: 'tech-magic',
    tags: ['Fluss', 'Handel'],
    summary: 'Wege und Waren folgen dem Wasser.',
    body: `# Flussschifffahrt in Rhauzelyrr

[[Fürstentum Rhauzelyrr|Rhauzelyrr]] ist als Flussreich angelegt. Lastkähne, Lotsen und der [[Flusszoll von Rhauzelyrr|Flusszoll]] bestimmen Tempo und Preis. Session 2 nutzt ein Flussschiff als bewegliche Szene – Spuren nach [[Nurgond]] und rivalisierende Händler aus [[Depbury]].
`,
  },
  {
    title: 'Flusszoll von Rhauzelyrr',
    category: 'economy',
    tags: ['Zoll', 'Fraktion'],
    summary: 'Wer den Fluss zählt, zählt Macht.',
    body: `# Flusszoll von Rhauzelyrr

Der Flusszoll ist eine Hofbehörde in [[Vlonvhel]]: Siegel, Quittungen, Bestechung. Verbündet mit dem Fürstenhof, misstrauisch gegenüber [[Händlerkompanie Ledsland|Ledsland-Händlern]] und wachsam gegenüber Reliquienjägern aus [[Theokratie von Raudnor|Raudnor]].
`,
  },
  {
    title: 'Namen auf Terra Cona',
    category: 'languages',
    tags: ['Namen', 'Sprachen'],
    summary: 'Ortsnamen aus mehreren Namensfamilien.',
    body: `# Namen auf Terra Cona

Die Ortsnamen der Karte stammen aus mehreren Familien: Rhauzelyrr und Vlonvhel, arabisch klingende Namen wie Turiyya, Bilad Al Dardar und Madinat Al Qasab, sowie nördliche und elbenhafte Formen (Nimfalas, Lanthirost). Im Spiel hilft das, Kulturräume hörbar zu machen, ohne jeden Namen zu „übersetzen“.
`,
  },
  {
    title: 'Glaubenslinien Terra Conas',
    category: 'religion',
    tags: ['Religion', 'Konflikt'],
    summary: 'Theokratien und Höfe ziehen an unterschiedlichen Seilen.',
    body: `# Glaubenslinien Terra Conas

Mehrere Theokratien – [[Theokratie von Raudnor|Raudnor]], Shadish, Fontanan, Servanian, Beornland – prägen Recht und Tabu. Der Relikt-Streit unter [[Vlonvhel]] ist deshalb nie nur Diebstahl: Es geht um Heiligkeit, Besitzanspruch und Deutungshoheit.
`,
  },
  {
    title: 'Handel zwischen den Reichen',
    category: 'economy',
    tags: ['Handel', 'See', 'Fluss'],
    summary: 'See- und Flussrouten verbinden die Höfe.',
    body: `# Handel zwischen den Reichen

[[Republik Ledsland|Ledsland]] und See-Reiche wie [[Großherzogtum Leofwinia|Leofwinia]] denken in Häfen; [[Fürstentum Rhauzelyrr|Rhauzelyrr]] in Flusskilometern. Zölle, Geleitbriefe und Gerüchte über Relikte bewegen mehr Silber als offene Kriege – bis jemand den [[Der versiegelte Flussgang|versiegelten Gang]] öffnet.
`,
  },
  {
    title: 'Wildnis und Jagdgründe',
    category: 'flora-fauna',
    tags: ['Jagd', 'Wildnis'],
    summary: 'Wälder und Jagd als Machtzeichen.',
    body: `# Wildnis und Jagdgründe

[[Emirat Turiyya|Turiyya]] und andere Binnenreiche pflegen Jagd als Status und Versorgung. Für die Kampagne: Wildhüter und Spurenleser können Reliktjäger entlarven – oder selbst welche sein.
`,
  },
  {
    title: 'Kalender von Terra Cona',
    category: 'history',
    tags: ['Zeit', 'Chronik'],
    summary: 'Wie die Welt Zeit zählt.',
    body: `# Kalender von Terra Cona

Die Chronik nutzt einen Weltkalender mit Epochen (Erstes / Zweites / Drittes Zeitalter). Spieljahr der laufenden Kampagne: **Jahr 842** des Dritten Zeitalters – parallel zum Storygraph der drei gespielten Sessions.
`,
  },
  {
    title: 'Zeitalter der Reiche',
    category: 'history',
    tags: ['Epochen'],
    summary: 'Grobe Epochengliederung.',
    body: `# Zeitalter der Reiche

1. **Erstes Zeitalter** — Mythen, erste Burgen, Flussgeister  
2. **Zweites Zeitalter** — Reichsbildung, Theokratien, Seehandel  
3. **Drittes Zeitalter** — Jetztzeit: Relikt-Streit, fragile Bündnisse  

Siehe Chronik-Weltgeschichte für kanonische Ereignisse.
`,
  },
  {
    title: 'Der versiegelte Flussgang',
    category: 'tech-magic',
    tags: ['Relikt', 'Dungeon', 'Kampagne'],
    summary: 'Versiegelter Gang unter Vlonvhel.',
    body: `# Der versiegelte Flussgang

Unter [[Die Herberge von Vlonvhel|der Herberge]] soll ein alter Flussgang versiegelt sein – älter als der heutige Zoll, älter vielleicht als [[Fürstentum Rhauzelyrr|Rhauzelyrr]] selbst. Siegel tragen Marken, die [[Raudnor-Gesandte|Raudnor]] als sakral und [[Händlerkompanie Ledsland|Ledsland]] als „Wertgegenstand“ lesen.

## Tisch
Session 3 führt zur Konfrontation im Gang. Cliffhanger: Das Siegel bricht – und etwas antwortet.
`,
  },
  {
    title: 'Das Relikt unter Vlonvhel',
    category: 'religion',
    tags: ['Relikt', 'MacGuffin'],
    summary: 'Gegenstand des Streits zwischen Hof, Glauben und Handel.',
    body: `# Das Relikt unter Vlonvhel

Niemand hat es öffentlich gezeigt. Beschreibungen widersprechen sich: Knochenanker, Flussherz, Kronensplitter. [[Hof von Rhauzelyrr|Der Hof]] will Kontrolle, [[Raudnor-Gesandte|Raudnor]] Heiligkeit, [[Händlerkompanie Ledsland|Ledsland]] Verkaufswert. Die Gruppe entscheidet in Session 3, wessen Hand es berührt – oder ob niemand.
`,
  },
  {
    title: 'Wirtin Mara',
    category: 'society',
    tags: ['NPC', 'Herberge'],
    summary: 'Wirtin der Herberge von Vlonvhel.',
    body: `# Wirtin Mara

Mara führt [[Die Herberge von Vlonvhel|die Herberge]]. Sie hört mehr als sie sagt, verkauft Wein und Informationen, und kennt den Keller besser als der Zoll. Verbündete: pragmatisch. Feinde: wer Gäste bedroht. Start-NPC Session 1.
`,
  },
  {
    title: 'Stadtwache Torm',
    category: 'politics',
    tags: ['NPC', 'Wache'],
    summary: 'Stadtwache in Vlonvhel.',
    body: `# Stadtwache Torm

Torm patrouilliert [[Vlonvhel]]. Loyal zum [[Hof von Rhauzelyrr|Hof]], misstrauisch gegenüber fremden Reliquienjägern. Kann Geleit geben – oder die Gruppe festsetzen, wenn der Gang auffliegt.
`,
  },
  {
    title: 'Hof von Rhauzelyrr',
    category: 'politics',
    tags: ['Fraktion', 'Hof'],
    summary: 'Fürstenhof und Kanzlei.',
    body: `# Hof von Rhauzelyrr

Der Hof in [[Vlonvhel]] will Stabilität am Fluss. Das Relikt ist für ihn Staatssache, keine Wallfahrt. Verbündet mit dem [[Flusszoll von Rhauzelyrr|Flusszoll]], rivalisiert mit [[Raudnor-Gesandte|Raudnor]] um Deutung.
`,
  },
  {
    title: 'Raudnor-Gesandte',
    category: 'religion',
    tags: ['Fraktion', 'Raudnor'],
    summary: 'Glaubensgesandte aus Nurgond.',
    body: `# Raudnor-Gesandte

Aus [[Nurgond]] / [[Theokratie von Raudnor]]. Sie suchen das Relikt als heilige Sache und verdächtigen die Herberge der Häresie. In Session 2 taucht eine Spur ihrer Agenten am Fluss auf.
`,
  },
  {
    title: 'Händlerkompanie Ledsland',
    category: 'economy',
    tags: ['Fraktion', 'Handel'],
    summary: 'Kaufleute aus der Republik Ledsland.',
    body: `# Händlerkompanie Ledsland

Kaufleute aus [[Depbury]] / [[Republik Ledsland]]. Sie finanzieren Späher und bieten der Gruppe Silber für „Funde“. Freundlich, bis der Preis stimmt.
`,
  },
  {
    title: 'Unter der Herberge (Kampagne)',
    category: 'history',
    tags: ['Kampagne', 'Plot'],
    summary: 'Kampagnenbogen der drei Sessions.',
    body: `# Unter der Herberge (Kampagne)

## Prämisse
Ein versiegelter Flussgang unter [[Vlonvhel]] birgt [[Das Relikt unter Vlonvhel|ein Relikt]]. Hof, Glauben und Handel ziehen daran.

## Sessions
1. Ankunft in der [[Die Herberge von Vlonvhel|Herberge]], Mara, Gerücht  
2. Flussschiff, Spur nach [[Nurgond]] / Raudnor-Agenten  
3. Konfrontation im [[Der versiegelte Flussgang|Gang]], Cliffhanger  

Siehe Storygraph in der Chronik.
`,
  },
  {
    title: 'Gerüchte in Vlonvhel',
    category: 'society',
    tags: ['Gerüchte', 'Hook'],
    summary: 'Tischbare Hooks und Halbwahrheiten.',
    body: `# Gerüchte in Vlonvhel

- Unter der Herberge höre man nachts Wasser, obwohl der Keller trocken sei.  
- Ein Raudnor-Siegel sei im Flusszoll „verloren“ gegangen.  
- Ledsland zahle dreifach für Knochen mit Flussmarken.  
- Torm habe Befehl, den Keller nicht zu betreten – „noch nicht“.
`,
  },
  {
    title: 'Nurgond',
    category: 'geography',
    tags: ['Hauptstadt', 'Raudnor'],
    summary: 'Hauptstadt der Theokratie von Raudnor.',
    body: `# Nurgond

Hauptstadt der [[Theokratie von Raudnor]]. Von hier aus reisen die [[Raudnor-Gesandte|Gesandten]]. Für Session 2 ist Nurgond Zielrichtung der Spur – nicht zwingend Reiseschauplatz.
`,
  },
  {
    title: 'Depbury',
    category: 'geography',
    tags: ['Hafen', 'Ledsland'],
    summary: 'Hauptstadt und Hafen der Republik Ledsland.',
    body: `# Depbury

Hauptstadt der [[Republik Ledsland]], Seehafen und Sitz der [[Händlerkompanie Ledsland|Händlerkompanie]]. Silber und Schiffe – und Interesse am Relikt.
`,
  },
  {
    title: 'Al Jawf',
    category: 'geography',
    tags: ['Hauptstadt', 'Turiyya'],
    summary: 'Hauptstadt des Emirats Turiyya.',
    body: `# Al Jawf

Hauptstadt des [[Emirat Turiyya|Emirats Turiyya]]. Jagd und Karawanen. Ein Ort für Wildnis-Hooks, falls die Gruppe den Fluss verlässt.
`,
  },
  {
    title: 'Canutebury',
    category: 'geography',
    tags: ['Hauptstadt', 'Leofwinia'],
    summary: 'Hauptstadt des Großherzogtums Leofwinia.',
    body: `# Canutebury

Hauptstadt von [[Großherzogtum Leofwinia]]. See-Kultur, Bündnisse über Wasser – möglicher späterer Schauplatz, wenn Ledsland und Leofwinia an einem Strang ziehen.
`,
  },
  {
    title: 'Technologie und Siegelmagie',
    category: 'tech-magic',
    tags: ['Magie', 'Siegel'],
    summary: 'Wie Siegel und Flussmagie funktionieren.',
    body: `# Technologie und Siegelmagie

Auf [[Terra Cona]] ist „Magie“ oft Handwerk: Siegel, Flussriten, Reliquienbindung. Der [[Der versiegelte Flussgang|versiegelte Gang]] nutzt alte Marken, die moderne Theokratien als heilig und Höfe als Infrastruktur lesen.
`,
  },
];

export function buildArticles() {
  // Deep pack (~27) + all 23 realms ≈ 50. Focus capitals already in DEEP_ARTICLES.
  const articles = [...DEEP_ARTICLES];

  for (const r of REALMS) {
    articles.push({
      title: r.de,
      category: 'politics',
      tags: ['Reich', r.type.split('/')[0].trim()],
      summary: `${r.type}. Hauptstadt ${r.capital}.`,
      body: realmBody(r),
      focus: r.focus,
    });
  }

  return articles.map((a) => {
    const expanded = ARTICLE_BODIES[a.title];
    return {
      ...a,
      body: expanded || a.body,
      tags: [...new Set([...(a.tags || []), SEED_TAG])],
      status: 'canon',
    };
  });
}

/** Relationships as title pairs — resolved to IDs after upsert. */
export const RELATIONSHIPS = [
  ['Vlonvhel', 'belongs_to', 'Fürstentum Rhauzelyrr'],
  ['Die Herberge von Vlonvhel', 'belongs_to', 'Vlonvhel'],
  ['Gastraum der Herberge', 'belongs_to', 'Die Herberge von Vlonvhel'],
  ['Wirtin Mara', 'member_of', 'Die Herberge von Vlonvhel'],
  ['Stadtwache Torm', 'member_of', 'Hof von Rhauzelyrr'],
  ['Stadtwache Torm', 'belongs_to', 'Vlonvhel'],
  ['Flusszoll von Rhauzelyrr', 'belongs_to', 'Fürstentum Rhauzelyrr'],
  ['Flusszoll von Rhauzelyrr', 'ally_of', 'Hof von Rhauzelyrr'],
  ['Hof von Rhauzelyrr', 'belongs_to', 'Fürstentum Rhauzelyrr'],
  ['Raudnor-Gesandte', 'member_of', 'Theokratie von Raudnor'],
  ['Raudnor-Gesandte', 'opposes', 'Hof von Rhauzelyrr'],
  ['Händlerkompanie Ledsland', 'member_of', 'Republik Ledsland'],
  ['Händlerkompanie Ledsland', 'ally_of', 'Depbury'],
  ['Nurgond', 'belongs_to', 'Theokratie von Raudnor'],
  ['Depbury', 'belongs_to', 'Republik Ledsland'],
  ['Al Jawf', 'belongs_to', 'Emirat Turiyya'],
  ['Canutebury', 'belongs_to', 'Großherzogtum Leofwinia'],
  ['Das Relikt unter Vlonvhel', 'involved_in', 'Unter der Herberge (Kampagne)'],
  ['Der versiegelte Flussgang', 'belongs_to', 'Vlonvhel'],
  ['Der versiegelte Flussgang', 'mentions', 'Das Relikt unter Vlonvhel'],
  ['Flussschifffahrt in Rhauzelyrr', 'belongs_to', 'Fürstentum Rhauzelyrr'],
  ['Raudnor-Gesandte', 'enemy_of', 'Händlerkompanie Ledsland'],
  ['Wirtin Mara', 'friend_of', 'Stadtwache Torm'],
  ['Fürstentum Rhauzelyrr', 'ally_of', 'Großherzogtum Leofwinia'],
  ['Fürstentum Rhauzelyrr', 'opposes', 'Theokratie von Raudnor'],
  ['Republik Ledsland', 'ally_of', 'Großherzogtum Leofwinia'],
  ['Emirat Turiyya', 'mentions', 'Wildnis und Jagdgründe'],
  ['Terra Cona', 'mentions', 'Die dreiundzwanzig Reiche'],
];

export const CHRONICLE = {
  calendar: { name: 'Weltkalender Terra Cona', epochLabel: 'Jahr 0' },
  ages: [
    { name: 'Erstes Zeitalter', startSortKey: '00000001-001-001', description: 'Mythen, erste Burgen, Flussgeister' },
    { name: 'Zweites Zeitalter', startSortKey: '00000400-001-001', description: 'Reichsbildung, Theokratien, Seehandel' },
    { name: 'Drittes Zeitalter', startSortKey: '00000800-001-001', description: 'Jetztzeit der Kampagne' },
  ],
  historyEvents: [
    { title: 'Die Flussgeister-Sage', year: 12, age: 0, description: 'Erste Erzählungen von Wesen im Fluss unter dem späteren Vlonvhel.' },
    { title: 'Gründung der frühen Burgen', year: 180, age: 0, description: 'Holzburg-Linien an Fluss und Küste; Vorläufer der Reiche.' },
    { title: 'Aufstieg der Theokratien', year: 420, age: 1, description: 'Raudnor und verwandte Kirchenstaaten konsolidieren Sakralrecht.' },
    { title: 'Seehandelskonvent von Depbury', year: 510, age: 1, description: 'Ledsland und See-Reiche vereinbaren Geleitregeln.' },
    { title: 'Rhauzelyrr wird Fürstentum', year: 602, age: 1, description: 'Der Flusskorridor wird unter einem Fürstenhaus gebündelt; Vlonvhel Residenz.' },
    { title: 'Siegelkrieg am Oberlauf', year: 688, age: 1, description: 'Kurzer Konflikt Hof vs. Reliquienorden – Gang wird versiegelt.' },
    { title: 'Ledsland wird Republik', year: 714, age: 1, description: 'Kaufleute übernehmen die Hafenregierung in Depbury.' },
    { title: 'Friede der Flusszölle', year: 801, age: 2, description: 'Zollabkommen zwischen Rhauzelyrr und Nachbarn; fragile Ruhe.' },
    { title: 'Gerücht vom gebrochenen Siegel', year: 840, age: 2, description: 'In Vlonvhel kursiert, das alte Siegel im Gang schwächele.' },
    { title: 'Gesandte aus Nurgond erreichen den Hof', year: 841, age: 2, description: 'Offizielle Relikt-Ansprüche; Beginn der aktuellen Spannung.' },
  ],
  storyEvents: ACTUAL_PLAY_SESSIONS.map((row, index) => ({
    title: row.matchTitle,
    session: index + 1,
    description: row.summary,
    transcriptMarkdown: row.transcriptMarkdown,
    storyChunks: row.chunks,
    storyRoster: row.storyRoster || ACTUAL_PLAY_ROSTER,
  })),
};

export const SESSIONS = [
  {
    name: 'Ankunft in der Herberge',
    recap:
      'Die Helden kamen in Vlonvhel an und quartierten sich in Maras Herberge ein. Gerüchte über einen versiegelten Flussgang und ein Relikt. Torm beobachtete die Gäste.',
  },
  {
    name: 'Spur am Fluss',
    recap:
      'Auf dem Fluss stellte der Zoll Fragen. Eine Spur führte zu Raudnor-Agenten; Ledsland-Händler boten Geld. Die Gruppe sicherte Hinweise auf den Keller der Herberge.',
  },
  {
    name: 'Unter Vlonvhel',
    recap:
      'Abstieg in den versiegelten Gang. Konfrontation mit rivalisierenden Fraktionen. Das Siegel brach – Cliffhanger unter der Stadt.',
  },
];

export const BOARDS = [
  {
    title: 'Intrige Rhauzelyrr',
    nodes: [
      { title: 'Hof von Rhauzelyrr', kind: 'note', x: 80, y: 80, body: 'Will Kontrolle über Relikt' },
      { title: 'Raudnor-Gesandte', kind: 'note', x: 320, y: 60, body: 'Heiliger Anspruch' },
      { title: 'Händlerkompanie Ledsland', kind: 'note', x: 520, y: 120, body: 'Silber für Funde' },
      { title: 'Flusszoll', kind: 'note', x: 200, y: 240, body: 'Siegel & Quittungen' },
      { title: 'Herberge / Mara', kind: 'note', x: 400, y: 280, body: 'Informationsnadelöhr' },
    ],
    edges: [
      [0, 3, 'befehligt'],
      [1, 0, 'fordert'],
      [2, 4, 'bezahlt Späher'],
      [3, 4, 'überwacht'],
      [1, 2, 'rivalisiert'],
    ],
  },
  {
    title: 'Session-Spuren',
    nodes: [
      { title: 'Wassergeräusch im Keller', kind: 'note', x: 60, y: 100, body: 'Session 1 Hook' },
      { title: 'Verlorenes Raudnor-Siegel', kind: 'note', x: 280, y: 80, body: 'Zoll / Gerücht' },
      { title: 'Ledsland zahlt dreifach', kind: 'note', x: 500, y: 140, body: 'Angebot' },
      { title: 'Offen: Gang öffnen?', kind: 'note', x: 200, y: 280, body: 'Entscheidung Session 3' },
      { title: 'Cliffhanger: Antwort aus dem Wasser', kind: 'note', x: 420, y: 300, body: 'Session 3 Ende' },
    ],
    edges: [
      [0, 3, 'führt zu'],
      [1, 3, 'motiviert'],
      [2, 3, 'verführt'],
      [3, 4, 'öffnet'],
    ],
  },
  {
    title: 'Fluss & Reiche',
    nodes: [
      { title: 'Vlonvhel', kind: 'note', x: 300, y: 160, body: 'Rhauzelyrr' },
      { title: 'Depbury', kind: 'note', x: 80, y: 80, body: 'Ledsland See' },
      { title: 'Nurgond', kind: 'note', x: 520, y: 60, body: 'Raudnor' },
      { title: 'Canutebury', kind: 'note', x: 100, y: 280, body: 'Leofwinia' },
      { title: 'Al Jawf', kind: 'note', x: 520, y: 280, body: 'Turiyya' },
    ],
    edges: [
      [1, 0, 'Handel'],
      [0, 2, 'Spannung'],
      [3, 0, 'See/Fluss'],
      [4, 0, 'Karawanen'],
    ],
  },
];
