/**
 * aiberto-tools registry — static Read/Nav/Write catalog (AIB-06 / #1129 + AIB-07 / #1130).
 * Location: server/src/application/aiberto-tools/registry.ts
 *
 * Capabilities advertise tools; they are not authorization grants.
 * Write tools require proposal -> explicit confirm + AIBERTO_TOOLS_WRITE_ENABLED + allowlist.
 */

export const AIBERTO_TOOL_IDS = [
  'rulebook.search',
  'rulebook.get_section',
  'character.list',
  'character.get',
  'inventory.list',
  'inventory.add',
  'world.get',
  'atlas.list_maps',
  'atlas.get_map',
  'atlas.list_places',
  'atlas.upsert_map_metadata',
  'atlas.update_fog_of_war',
  'atlas.upsert_building_override',
  'atlas.add_pin_or_poi',
  'session.get_state',
  'live_tools.instant_npc',
  'live_tools.shop_or_loot',
  'live_tools.travel_weather',
  'live_tools.quick_math',
  'live_tools.session_recap',
  'lorekeeper.search',
  'app.navigate',
] as const;

export type AibertoToolId = (typeof AIBERTO_TOOL_IDS)[number];

export type AibertoToolKind = 'read' | 'nav' | 'write';

export type AibertoToolDef = {
  readonly id: AibertoToolId;
  readonly kind: AibertoToolKind;
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly argsSchema: Readonly<Record<string, string>>;
};

export const AIBERTO_TOOL_REGISTRY: readonly AibertoToolDef[] = [
  {
    id: 'rulebook.search',
    kind: 'read',
    labelDe: 'Regelbuch suchen',
    descriptionDe: 'Suche im Core-Regelbuch (nur Lesen).',
    argsSchema: { query: 'string', limit: 'number?' },
  },
  {
    id: 'rulebook.get_section',
    kind: 'read',
    labelDe: 'Regelabschnitt laden',
    descriptionDe: 'Einen Abschnitt per stabiler Section-ID laden.',
    argsSchema: { sectionId: 'string' },
  },
  {
    id: 'character.list',
    kind: 'read',
    labelDe: 'Eigene Charaktere listen',
    descriptionDe: 'Nur Owned-Ports — keine Cross-Owner-Liste.',
    argsSchema: {},
  },
  {
    id: 'character.get',
    kind: 'read',
    labelDe: 'Eigenen Charakter laden',
    descriptionDe: 'Owned get; fremde IDs → DENY.',
    argsSchema: { characterId: 'string' },
  },
  {
    id: 'inventory.list',
    kind: 'read',
    labelDe: 'Inventar listen',
    descriptionDe: 'Owned Inventory des eigenen Charakters.',
    argsSchema: { characterId: 'string' },
  },
  {
    id: 'inventory.add',
    kind: 'write',
    labelDe: 'Gegenstand zum Inventar hinzufügen',
    descriptionDe:
      'Erstellt einen bestätigungspflichtigen Vorschlag, um ein sichtbares Katalog-Item hinzuzufügen.',
    argsSchema: {
      characterId: 'string',
      definitionId: 'string',
      quantity: 'number?',
      notes: 'string?',
    },
  },
  {
    id: 'world.get',
    kind: 'read',
    labelDe: 'Welt lesen',
    descriptionDe: 'Policy world.read + öffentliche/ID-Ports.',
    argsSchema: { worldId: 'string?', publicId: 'string?' },
  },
  {
    id: 'atlas.list_maps',
    kind: 'read',
    labelDe: 'Atlas-Karten auflisten',
    descriptionDe:
      'Listet Atlas-Karten einer Welt (Welt-Owner sieht alle; andere Mitglieder nur freigegebene Party-Karten).',
    argsSchema: {
      worldProfileId: 'string',
      playerView: 'boolean?',
      sagaPublicId: 'string?',
    },
  },
  {
    id: 'atlas.get_map',
    kind: 'read',
    labelDe: 'Atlas-Karte laden',
    descriptionDe:
      'Lädt eine Atlas-Karte über den World-Port (inkl. strikter Owner-/Party-Redaktion).',
    argsSchema: {
      mapId: 'string',
      playerView: 'boolean?',
      sagaPublicId: 'string?',
    },
  },
  {
    id: 'atlas.list_places',
    kind: 'read',
    labelDe: 'Atlas-Orte auflisten',
    descriptionDe:
      'Listet Orte einer Welt (Welt-Owner sieht nicht-archivierte Orte; Party-Ansicht nur freigegebene kanonische Orte).',
    argsSchema: {
      worldProfileId: 'string',
      playerView: 'boolean?',
      sagaPublicId: 'string?',
    },
  },
  {
    id: 'atlas.upsert_map_metadata',
    kind: 'write',
    labelDe: 'Atlas-Kartenmetadaten ändern',
    descriptionDe:
      'Erstellt einen bestätigungspflichtigen Vorschlag (nur Welt-Owner), um Titel, Typ oder Sortierung einer Karte anzupassen.',
    argsSchema: {
      worldProfileId: 'string',
      mapId: 'string',
      title: 'string?',
      kind: 'string?',
      sortOrder: 'number?',
    },
  },
  {
    id: 'atlas.update_fog_of_war',
    kind: 'write',
    labelDe: 'Fog-of-War aktualisieren',
    descriptionDe:
      'Erstellt einen bestätigungspflichtigen Vorschlag (nur Welt-Owner), um Fog-of-War-Zonen einer Atlas-Karte zu aktualisieren.',
    argsSchema: {
      worldProfileId: 'string',
      mapId: 'string',
      enabled: 'boolean',
      defaultHidden: 'boolean?',
      revealedZones: 'array?',
    },
  },
  {
    id: 'atlas.upsert_building_override',
    kind: 'write',
    labelDe: 'Gebäude-Override setzen',
    descriptionDe:
      'Erstellt einen bestätigungspflichtigen Vorschlag (nur Welt-Owner), um ein Terra-Cona-Gebäude-Override reversibel zu setzen oder weich auszublenden.',
    argsSchema: {
      worldProfileId: 'string',
      mapId: 'string',
      buildingId: 'string',
      deleted: 'boolean?',
      x: 'number?',
      z: 'number?',
      rotationRad: 'number?',
      scale: 'number?',
      assetId: 'string?',
      customName: 'string?',
    },
  },
  {
    id: 'atlas.add_pin_or_poi',
    kind: 'write',
    labelDe: 'Atlas-Pin oder POI hinzufügen',
    descriptionDe:
      'Erstellt einen bestätigungspflichtigen Vorschlag (nur Welt-Owner), um einen GeoJSON-Pin/POI auf einer Atlas-Karte anzulegen.',
    argsSchema: {
      worldProfileId: 'string',
      mapId: 'string',
      name: 'string',
      x: 'number',
      y: 'number',
      category: 'string?',
      description: 'string?',
      pinId: 'string?',
      discovered: 'boolean?',
      secret: 'boolean?',
    },
  },
  {
    id: 'session.get_state',
    kind: 'read',
    labelDe: 'Session-Status',
    descriptionDe: 'Mitgliedschaftsgeprüft; rollenspezifische Projektion (Server-Rolle).',
    argsSchema: { sessionId: 'string' },
  },
  {
    id: 'live_tools.instant_npc',
    kind: 'read',
    labelDe: 'Instant-NPC entwerfen',
    descriptionDe:
      'Deterministischer, welt-adaptiver NPC-Entwurf ohne LLM (duplikatfrei; GM-Geheimnis für Spieler redaktiert).',
    argsSchema: {
      worldProfileId: 'string?',
      sagaPublicId: 'string?',
      placeId: 'string?',
      settingGenre: 'string?',
      namingStyleTags: 'array?',
      roleHint: 'string?',
      playerView: 'boolean?',
      seed: 'string?',
      locale: 'string?',
    },
  },
  {
    id: 'live_tools.shop_or_loot',
    kind: 'read',
    labelDe: 'Laden oder Loot generieren',
    descriptionDe:
      'Deterministischer Laden-/Kneipen- oder Gefahrenstufen-Loot-Entwurf mit Live-Weltkatalog & Setting-Währung.',
    argsSchema: {
      mode: 'string?',
      worldProfileId: 'string?',
      sagaPublicId: 'string?',
      settingGenre: 'string?',
      currencyLabel: 'string?',
      tier: 'string?',
      stockSize: 'number?',
      seed: 'string?',
      locale: 'string?',
    },
  },
  {
    id: 'live_tools.travel_weather',
    kind: 'read',
    labelDe: 'Reisezeit & Wetter berechnen',
    descriptionDe:
      'Berechnet Reisezeit, Proviant, Wetter & optionales Ereignis anhand echter Atlas-Koordinaten & Biome.',
    argsSchema: {
      worldProfileId: 'string?',
      sagaPublicId: 'string?',
      fromPlaceId: 'string?',
      toPlaceId: 'string?',
      fromName: 'string?',
      toName: 'string?',
      fromX: 'number?',
      fromY: 'number?',
      toX: 'number?',
      toY: 'number?',
      mapScale: 'string?',
      unitsPerKm: 'number?',
      biome: 'string?',
      mode: 'string?',
      pace: 'string?',
      partySize: 'number?',
      settingGenre: 'string?',
      includeEvent: 'boolean?',
      playerView: 'boolean?',
      seed: 'string?',
      locale: 'string?',
    },
  },
  {
    id: 'live_tools.quick_math',
    kind: 'read',
    labelDe: 'Quick-Math & Regel-Rechner',
    descriptionDe:
      'Deterministische Probenwahrscheinlichkeit, Encounter-Balance, Zustands-Spickzettel, Würfel-Roller, Orakel & Traglast.',
    argsSchema: {
      mode: 'string',
      characterId: 'string?',
      attribute: 'number?',
      skill: 'number?',
      experienceBonus: 'number?',
      specialization: 'number?',
      target: 'number?',
      rulesetKey: 'string?',
      circumstances: 'object?',
      party: 'array?',
      enemies: 'array?',
      conditionId: 'string?',
      expression: 'string?',
      odds: 'string?',
      strength: 'number?',
      currentLoad: 'number?',
      seed: 'string?',
      locale: 'string?',
    },
  },
  {
    id: 'live_tools.session_recap',
    kind: 'read',
    labelDe: 'Session-Rückblick (Wo waren wir?)',
    descriptionDe:
      'Deterministische 3-Punkte-Rückblick-Karte ohne LLM (rollenspezifisch spoilerfrei gefiltert).',
    argsSchema: {
      sessionId: 'string',
      sagaPublicId: 'string?',
      sessionName: 'string?',
      locale: 'string?',
    },
  },
  {
    id: 'lorekeeper.search',
    kind: 'read',
    labelDe: 'Lorekeeper durchsuchen',
    descriptionDe:
      'Sucht über Artikel, Notizen, Ereignisse & Quests einer Saga (serverseitig fail-closed spoiler-gefiltert).',
    argsSchema: {
      sagaPublicId: 'string',
      query: 'string',
    },
  },
  {
    id: 'app.navigate',
    kind: 'nav',
    labelDe: 'Navigieren',
    descriptionDe: 'ClientAction nur für Allowlist-Routen.',
    argsSchema: { route: 'string' },
  },
] as const;

export function isAibertoToolId(value: string): value is AibertoToolId {
  return (AIBERTO_TOOL_IDS as readonly string[]).includes(value);
}

export function getAibertoToolDef(id: string): AibertoToolDef | null {
  if (!isAibertoToolId(id)) return null;
  return AIBERTO_TOOL_REGISTRY.find((t) => t.id === id) ?? null;
}

/** Public capabilities payload — not a permission grant. */
export function listAibertoToolCapabilities(): readonly {
  readonly id: AibertoToolId;
  readonly kind: AibertoToolKind;
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly argsSchema: Readonly<Record<string, string>>;
}[] {
  return AIBERTO_TOOL_REGISTRY.map((t) => ({
    id: t.id,
    kind: t.kind,
    labelDe: t.labelDe,
    descriptionDe: t.descriptionDe,
    argsSchema: t.argsSchema,
  }));
}

/** Runtime-filtered capabilities: write tools appear only when flag + allowlist permit them. */
export function listAibertoToolCapabilitiesFiltered(options?: {
  readonly includeWrite?: boolean;
  readonly writeAllowlist?: ReadonlySet<string>;
}): readonly {
  readonly id: AibertoToolId;
  readonly kind: AibertoToolKind;
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly argsSchema: Readonly<Record<string, string>>;
}[] {
  const includeWrite = options?.includeWrite === true;
  const allowlist = options?.writeAllowlist ?? new Set<string>();
  return AIBERTO_TOOL_REGISTRY.filter(
    (t) => t.kind !== 'write' || (includeWrite && allowlist.has(t.id)),
  ).map((t) => ({
    id: t.id,
    kind: t.kind,
    labelDe: t.labelDe,
    descriptionDe: t.descriptionDe,
    argsSchema: t.argsSchema,
  }));
}
