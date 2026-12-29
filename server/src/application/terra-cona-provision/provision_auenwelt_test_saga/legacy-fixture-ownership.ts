/**
 * Phase C 1.1.0 fixture fingerprints used to refresh unmodified content during the 1.2.0 name migration.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/legacy-fixture-ownership.ts
 *
 * Ownership is proven by exact previous fixture content, not by leftover place names.
 */
export const AUENWELT_PREVIOUS_LORE_BODY_SHA256: Readonly<Record<string, string>> = {
  'tc-lore-world-terra-cona': '47a69933069aa8768947fda451277017a77d1ef20eb3c75dfb744fb6a5544e21',
  'tc-lore-place-vlonvhel': '543ac94932a450ec5da15e72b1a21e06b5f00dd98f3fb4449ba55fb628501135',
  'tc-lore-place-herberge': '86d9525df51f8141aeb1a930205764174bc208be3e86d658bf50eb546492755c',
  'tc-lore-place-gastraum': 'cf2f26d4950465a6569246d5400e5435efe8feef4053ee38f60b798dbb7847e5',
  'tc-lore-country-rhauzelyrr': '792fd8c3c4077a823399d8ebfdf323b33addf8cd32be6fa762bc33c0ad51f39a',
  'tc-lore-country-glastardh': 'ec1ea0594e82c67aaeafb2cca504a1ad99f3c609c2be1788449da0cc6a688c1f',
  'tc-lore-country-ologdurbuz': 'b9330ead7f47b62a9a09b8df129030776c6ce928ef8f5fd9e6b020d3b55671be',
  'tc-lore-politics-crowns': 'ebfcc4d5fdecd9e2b5cafe02ad9de322ea33df79ec4dd47ed9fc3984916a107a',
  'tc-lore-economy-salt-roads': '9c0c943fa448dd3a3a4d613deaba439ed74109d075d3249e063be7e4d2486dc7',
  'tc-lore-society-harbor-watch': '9ef47e6ec9da51aebac5925c1945ed33afeeff644a24c43698451ec971812746',
  'tc-lore-culture-lanterns': 'a4152918825c2a32bfcf445a9d378fc43524af48cb5647f912800a5a6a9ad1be',
  'tc-lore-history-founding': '243c07d5b3e5f9af8b5181d9ec2a7df2e98734e8d62aae43446d127c00205c2a',
  'tc-lore-religion-twin-lanterns': 'a633b0dc8c5721fc4f5c6b1bdada6a872e2addadf5992c55bd2b2d3b28adb616',
  'tc-lore-languages-coast': 'f8bbe37d7eac14b90fd91c20aeba3553a77d5d0e97f551741b49bce73254ced0',
  'tc-lore-fauna-glassfin': '34d2e831a39b364b404557baa2c63d7f33690a2a91c86fcc2c78f2b399ba1a37',
  'tc-lore-fauna-lantern-moth': 'd255ff8d634517010d6f2af9666f1597f6ab3a2ff4fdc2b053f7407e5ff24827',
  'tc-lore-faction-lantern-compact': 'f4e1e549f8fa38ef13bc1c01afd0921e86312fa9b4d30d5d54cdae255be28d60',
};

export const AUENWELT_PREVIOUS_CHARACTER_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'tc-ch-mira-kell': "Kartografin aus Vlonvhel. Zeichnet Salzwege und Terrassen, nicht fremde Startwelten.",
  'tc-ch-oren-vask': "Speerwächter aus Rhauzelyrr. Kennt die Laternensteuer und die Hafenordnung.",
  'tc-ch-selin-drae': "Gesandte zwischen Glastardh und Vlonvhel. Verhandelt Zölle, keine Throne.",
  'tc-ch-nima-holt': "Herbergsgelehrte im Glockensteg. Liest Wachsbücher der Zwillinglaternen.",
  'tc-ch-mira-kelisan': "Kartografin aus Dornell. Zeichnet Salzwege und Terrassen, nicht fremde Startwelten.",
};

export type AuenweltPreviousNpcPayload = {
  readonly name: string;
  readonly description: string;
  readonly kind: string;
  readonly category: string;
  readonly sheetMode: string;
  readonly level: number;
  readonly combatProfile: string;
  readonly combatRole: string;
  readonly tags: readonly string[];
  readonly notes: string;
  readonly payloadVersion: number;
  readonly packageId: string;
  readonly nativeSourceId: string;
};

export const AUENWELT_PREVIOUS_NPC_PAYLOADS: Readonly<Record<string, AuenweltPreviousNpcPayload>> = {
  'tc-npc-velra-oss': {
    name: "Velra Oss",
    description: "Wirtin der Herberge zum Glockensteg. Führt den Gastraum und spricht für den Laternenbund.",
    kind: "npc",
    category: "npc",
    sheetMode: "compact",
    level: 2,
    combatProfile: "noncombat",
    combatRole: "standard",
    tags: ["terra-cona", "vlonvhel", "wirtin"],
    notes: "Wirtin → Gastraum der Glockensteg-Herberge.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-npc-velra-oss",
  },
  'tc-npc-tarn-quill': {
    name: "Tarn Quill",
    description: "Hafenwache von Vlonvhel. Prüft Siegel und Frachtgewichte am Markt.",
    kind: "npc",
    category: "npc",
    sheetMode: "compact",
    level: 3,
    combatProfile: "balanced",
    combatRole: "standard",
    tags: ["terra-cona", "vlonvhel", "wache"],
    notes: "Hafenwache → Vlonvhel.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-npc-tarn-quill",
  },
  'tc-npc-sira-bell': {
    name: "Sira Bell",
    description: "Glockenmeisterin von Vlonvhel. Stimmt Marktglocke und Laternenruf aufeinander ab.",
    kind: "npc",
    category: "npc",
    sheetMode: "compact",
    level: 2,
    combatProfile: "noncombat",
    combatRole: "standard",
    tags: ["terra-cona", "vlonvhel", "glocke"],
    notes: "Glockenmeisterin → Vlonvhel.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-npc-sira-bell",
  },
  'tc-npc-kade-marr': {
    name: "Kade Marr",
    description: "Marktausrufer am oberen Markt von Vlonvhel.",
    kind: "npc",
    category: "npc",
    sheetMode: "compact",
    level: 1,
    combatProfile: "noncombat",
    combatRole: "standard",
    tags: ["terra-cona", "vlonvhel", "markt"],
    notes: "Marktausrufer → Vlonvhel.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-npc-kade-marr",
  },
  'tc-npc-lira-fen': {
    name: "Lira Fen",
    description: "Karawanenführerin der Salzwege. Kein Lager- oder Wegknoten in der aktuellen Hierarchie.",
    kind: "npc",
    category: "npc",
    sheetMode: "compact",
    level: 2,
    combatProfile: "mobile",
    combatRole: "standard",
    tags: ["terra-cona", "salzwege"],
    notes: "Salzwege ohne eigenen Hierarchieknoten — unlocated.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-npc-lira-fen",
  },
  'tc-npc-joren-pike': {
    name: "Joren Pike",
    description: "Wegelagerer zwischen ologdurbuzischen Meilensteinen und rhauzelyrrischen Wachhäusern.",
    kind: "npc",
    category: "npc",
    sheetMode: "compact",
    level: 3,
    combatProfile: "offensive",
    combatRole: "standard",
    tags: ["terra-cona", "salzwege"],
    notes: "Kein Wald-/Lagerknoten in der Terra-Cona-Hierarchie — unlocated.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-npc-joren-pike",
  },
  'tc-cr-glassfin': {
    name: "Glasflosse",
    description: "Küstenfisch mit durchscheinenden Flossen vor dem Hafen von Vlonvhel.",
    kind: "creature",
    category: "tier",
    sheetMode: "compact",
    level: 1,
    combatProfile: "mobile",
    combatRole: "standard",
    tags: ["terra-cona", "vlonvhel", "fauna"],
    notes: "Glasflossen → Hafen von Vlonvhel.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-cr-glassfin",
  },
  'tc-cr-lantern-moth': {
    name: "Laternenmotte",
    description: "Nachtfalter in den Balken der Glockensteg-Herberge.",
    kind: "creature",
    category: "tier",
    sheetMode: "compact",
    level: 1,
    combatProfile: "noncombat",
    combatRole: "standard",
    tags: ["terra-cona", "herberge", "fauna"],
    notes: "Laternenmotte → Herberge zum Glockensteg.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-cr-lantern-moth",
  },
  'tc-cr-terrace-goat': {
    name: "Terrassenziege",
    description: "Genügsame Ziege der Hochterrassen. Kein Weideknoten in der Hierarchie.",
    kind: "creature",
    category: "tier",
    sheetMode: "compact",
    level: 1,
    combatProfile: "tough",
    combatRole: "standard",
    tags: ["terra-cona", "fauna"],
    notes: "Hochterrassen ohne eigenen Ort — unlocated.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-cr-terrace-goat",
  },
  'tc-cr-salt-hound': {
    name: "Salzhund",
    description: "Karawanenhund der Salzwege. Folgt keiner Stadtbindung.",
    kind: "creature",
    category: "tier",
    sheetMode: "compact",
    level: 2,
    combatProfile: "mobile",
    combatRole: "standard",
    tags: ["terra-cona", "salzwege", "fauna"],
    notes: "Salzwege ohne Lagerknoten — unlocated.",
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: "tc-cr-salt-hound",
  },
};

export type AuenweltPreviousLoreFields = {
  readonly title: string;
  readonly summary: string;
  readonly tags: readonly string[];
};

export const AUENWELT_PREVIOUS_LORE_FIELDS: Readonly<Record<string, AuenweltPreviousLoreFields>> = {
  'tc-lore-world-terra-cona': {
    title: "Terra Cona",
    summary: "Kontinent der dreiundzwanzig Kronen, der Salzwege und der Laternenküste.",
    tags: ["terra-cona", "welt", "kontinent"],
  },
  'tc-lore-place-vlonvhel': {
    title: "Vlonvhel",
    summary: "Größte Hauptstadt Terra Conas und Sitz der Fürstentums Rhauzelyrr.",
    tags: ["vlonvhel", "hauptstadt", "rhauzelyrr"],
  },
  'tc-lore-place-herberge': {
    title: "Herberge zum Glockensteg",
    summary: "Gasthaus am oberen Markt von Vlonvhel; Indoor-Demo unter der Hauptstadt.",
    tags: ["herberge", "vlonvhel", "gasthaus"],
  },
  'tc-lore-place-gastraum': {
    title: "Gastraum der Glockensteg-Herberge",
    summary: "Schankraum der Herberge; Treffpunkt für Ankömmlinge in Vlonvhel.",
    tags: ["gastraum", "herberge"],
  },
  'tc-lore-country-rhauzelyrr': {
    title: "Principality of Rhauzelyrr",
    summary: "Fürstentum um die Hauptstadt Vlonvhel.",
    tags: ["rhauzelyrr", "staat"],
  },
  'tc-lore-country-glastardh': {
    title: "Glastardh Empire",
    summary: "Kaiserreich im Binnenland; Rivale um Salz- und Flusszölle.",
    tags: ["glastardh", "kaiserreich"],
  },
  'tc-lore-country-ologdurbuz': {
    title: "Ologdurbuz Empire",
    summary: "Südliches Kaiserreich; bekannt für schwere Karawanen und Steinstraßen.",
    tags: ["ologdurbuz", "kaiserreich"],
  },
  'tc-lore-politics-crowns': {
    title: "Die dreiundzwanzig Kronen",
    summary: "Politisches Gefüge Terra Conas ohne alleinige Zentralmacht.",
    tags: ["politik", "staaten"],
  },
  'tc-lore-economy-salt-roads': {
    title: "Salzwege von Terra Cona",
    summary: "Karawanennetz zwischen Binnenreichen und der Laternenküste.",
    tags: ["handel", "salz", "wege"],
  },
  'tc-lore-society-harbor-watch': {
    title: "Hafenwache von Vlonvhel",
    summary: "Städtische Ordnungsmacht an Kais, Markt und Toren.",
    tags: ["wache", "vlonvhel"],
  },
  'tc-lore-culture-lanterns': {
    title: "Laternenbrauch von Rhauzelyrr",
    summary: "Abendliches Entzünden der Terrassenlaternen als Bürgerpflicht und Fest.",
    tags: ["kultur", "laternen"],
  },
  'tc-lore-history-founding': {
    title: "Gründung von Vlonvhel",
    summary: "Vom Lotsendorf zur größten Hauptstadt der Laternenküste.",
    tags: ["geschichte", "vlonvhel"],
  },
  'tc-lore-religion-twin-lanterns': {
    title: "Zwillinglaternen von Rhauzelyrr",
    summary: "Küstenkult um zwei Leitlaternen: Heimkehr und Vertrag.",
    tags: ["religion", "laternen"],
  },
  'tc-lore-languages-coast': {
    title: "Hafensprache von Vlonvhel",
    summary: "Verkehrssprache aus Rhauzelyrrisch, Glastardhisch und Salzkarawanen-Lehnworten.",
    tags: ["sprache", "vlonvhel"],
  },
  'tc-lore-fauna-glassfin': {
    title: "Glasflossen-Schwarm",
    summary: "Küstenfische mit durchscheinenden Flossen; Grundlage der Hafenkost.",
    tags: ["fauna", "glasflosse"],
  },
  'tc-lore-fauna-lantern-moth': {
    title: "Laternenmotte",
    summary: "Nachtfalter der Herbergen; gilt als Zeichen ruhiger Häuser.",
    tags: ["fauna", "motte", "herberge"],
  },
  'tc-lore-faction-lantern-compact': {
    title: "Laternenbund",
    summary: "Loser Bund aus Wirten, Lotsen und Marktglocken-Leuten in Vlonvhel.",
    tags: ["fraktion", "vlonvhel"],
  },
};
