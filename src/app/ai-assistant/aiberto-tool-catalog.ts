/**
 * aiberto-tool-catalog — FE mirror of host Read/Nav/Write registry for settings UI.
 * Location: src/app/ai-assistant/aiberto-tool-catalog.ts
 *
 * Not an auth grant — visualization + local enable/disable prefs only.
 * Keep ids in sync with server/src/application/aiberto-tools/registry.ts.
 */

export type AibertoCatalogToolId =
  | 'rulebook.search'
  | 'rulebook.get_section'
  | 'character.list'
  | 'character.get'
  | 'character.create'
  | 'character.update'
  | 'inventory.list'
  | 'item.list'
  | 'item.get'
  | 'npc.list'
  | 'npc.get'
  | 'look.list'
  | 'look.get'
  | 'world.list'
  | 'world.get'
  | 'project.list'
  | 'project.create'
  | 'project.update'
  | 'session.list'
  | 'session.get_state'
  | 'session.create'
  | 'app.navigate'
  | 'lore.search'
  | 'lore.get_article';

export type AibertoNavRouteGroupId =
  | 'library'
  | 'saga'
  | 'lore'
  | 'session'
  | 'live'
  | 'create'
  | 'settings'
  | 'entities';

export type AibertoCapabilityGroupId =
  | 'rulebook'
  | 'characters'
  | 'items'
  | 'npcs'
  | 'looks'
  | 'worlds'
  | 'adventures'
  | 'lore'
  | 'navigation'
  | 'mcp';

export type AibertoCatalogTool = {
  readonly id: AibertoCatalogToolId;
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly kind: 'read' | 'nav' | 'write';
};

export type AibertoNavRouteExample = {
  readonly groupId: AibertoNavRouteGroupId;
  readonly labelDe: string;
  readonly example: string;
  readonly descriptionDe: string;
};

export type AibertoCapabilityGroup = {
  readonly id: AibertoCapabilityGroupId;
  readonly labelDe: string;
  readonly descriptionDe: string;
  readonly tools: readonly AibertoCatalogTool[];
  /** Informational only (e.g. MCP outside the host). */
  readonly external?: boolean;
};

export const AIBERTO_NAV_ROUTE_EXAMPLES: readonly AibertoNavRouteExample[] = [
  {
    groupId: 'library',
    labelDe: 'Bibliothek',
    example: '/library/sagas',
    descriptionDe: 'Charaktere, Sagas, Welten, Items, Looks, NPCs, Marketplace',
  },
  {
    groupId: 'saga',
    labelDe: 'Saga-Sektionen',
    example: '/sagas/SA-XXXXX/overview',
    descriptionDe: 'overview, characters, world, map, items, quests, lore, sessions, settings',
  },
  {
    groupId: 'lore',
    labelDe: 'Lore-Panes',
    example: '/sagas/SA-XXXXX/lore/wiki',
    descriptionDe: 'wiki, relationships, chronicle, canvas',
  },
  {
    groupId: 'session',
    labelDe: 'Sessions',
    example: '/sagas/SA-XXXXX/sessions/SE-XXXXX/prepare',
    descriptionDe: 'prepare, lobby, recap',
  },
  {
    groupId: 'live',
    labelDe: 'Live-Views',
    example: '/sagas/SA-XXXXX/sessions/SE-XXXXX/live/gamemaster',
    descriptionDe: 'gamemaster (Host), player, display, viewer, director',
  },
  {
    groupId: 'create',
    labelDe: 'Erstellen',
    example: '/sagas/new',
    descriptionDe: 'Neue Saga, Charakter-Editor, Items, Looks, NPCs',
  },
  {
    groupId: 'settings',
    labelDe: 'Einstellungen',
    example: '/settings/aiberto',
    descriptionDe: 'Profil, AI → Aiberto / Medien-Provider',
  },
  {
    groupId: 'entities',
    labelDe: 'Detail-Routen',
    example: '/characters/CH-XXXXX',
    descriptionDe: 'Charakter-, Item-, Look-, NPC-Detail',
  },
] as const;

export const AIBERTO_CAPABILITY_GROUPS: readonly AibertoCapabilityGroup[] = [
  {
    id: 'rulebook',
    labelDe: 'Regelbuch',
    descriptionDe: 'Core-Regelbuch suchen und Abschnitte lesen',
    tools: [
      {
        id: 'rulebook.search',
        kind: 'read',
        labelDe: 'Regelbuch suchen',
        descriptionDe: 'Suche im Core-Regelbuch',
      },
      {
        id: 'rulebook.get_section',
        kind: 'read',
        labelDe: 'Abschnitt laden',
        descriptionDe: 'Abschnitt per Section-ID',
      },
    ],
  },
  {
    id: 'characters',
    labelDe: 'Charaktere',
    descriptionDe: 'Eigene Figuren listen, laden, anlegen und patchen (Skills/Werte)',
    tools: [
      {
        id: 'character.list',
        kind: 'read',
        labelDe: 'Charaktere listen',
        descriptionDe: 'Nur eigene Charaktere',
      },
      {
        id: 'character.get',
        kind: 'read',
        labelDe: 'Charakter laden',
        descriptionDe: 'Owned get',
      },
      {
        id: 'character.create',
        kind: 'write',
        labelDe: 'Charakter anlegen',
        descriptionDe: 'Owned PC anlegen + Screen öffnen',
      },
      {
        id: 'character.update',
        kind: 'write',
        labelDe: 'Charakter aktualisieren',
        descriptionDe: 'Name, Level, Skills, Attribute mergen',
      },
      {
        id: 'inventory.list',
        kind: 'read',
        labelDe: 'Inventar listen',
        descriptionDe: 'Inventar eines eigenen Charakters',
      },
    ],
  },
  {
    id: 'items',
    labelDe: 'Gegenstände',
    descriptionDe: 'Item-Katalog und Definitionen',
    tools: [
      {
        id: 'item.list',
        kind: 'read',
        labelDe: 'Items listen',
        descriptionDe: 'Katalog für den Account',
      },
      {
        id: 'item.get',
        kind: 'read',
        labelDe: 'Item laden',
        descriptionDe: 'Definition per ID',
      },
    ],
  },
  {
    id: 'npcs',
    labelDe: 'NPCs & Kreaturen',
    descriptionDe: 'NPC-Definitionen lesen',
    tools: [
      {
        id: 'npc.list',
        kind: 'read',
        labelDe: 'NPCs listen',
        descriptionDe: 'personal / world / core',
      },
      {
        id: 'npc.get',
        kind: 'read',
        labelDe: 'NPC laden',
        descriptionDe: 'Definition per ID',
      },
    ],
  },
  {
    id: 'looks',
    labelDe: 'Looks',
    descriptionDe: 'Look-Profile lesen',
    tools: [
      {
        id: 'look.list',
        kind: 'read',
        labelDe: 'Looks listen',
        descriptionDe: 'Eigene Look-Profile',
      },
      {
        id: 'look.get',
        kind: 'read',
        labelDe: 'Look laden',
        descriptionDe: 'Profil per ID',
      },
    ],
  },
  {
    id: 'worlds',
    labelDe: 'Welten',
    descriptionDe: 'Owned Worlds listen und laden',
    tools: [
      {
        id: 'world.list',
        kind: 'read',
        labelDe: 'Welten listen',
        descriptionDe: 'Owned worlds inkl. linked solos',
      },
      {
        id: 'world.get',
        kind: 'read',
        labelDe: 'Welt laden',
        descriptionDe: 'World-Profil per ID',
      },
    ],
  },
  {
    id: 'adventures',
    labelDe: 'Abenteuer & Sessions',
    descriptionDe: 'Sagas/Sessions lesen, anlegen, hosten',
    tools: [
      {
        id: 'project.list',
        kind: 'read',
        labelDe: 'Abenteuer listen',
        descriptionDe: 'Library-Projekte',
      },
      {
        id: 'project.create',
        kind: 'write',
        labelDe: 'Abenteuer anlegen',
        descriptionDe: 'Blank-Saga + Overview öffnen',
      },
      {
        id: 'project.update',
        kind: 'write',
        labelDe: 'Abenteuer aktualisieren',
        descriptionDe: 'GM Patch title/description/status',
      },
      {
        id: 'session.list',
        kind: 'read',
        labelDe: 'Sessions listen',
        descriptionDe: 'Sessions einer Saga',
      },
      {
        id: 'session.get_state',
        kind: 'read',
        labelDe: 'Session-Status',
        descriptionDe: 'Mitgliedschaftsgeprüfter State',
      },
      {
        id: 'session.create',
        kind: 'write',
        labelDe: 'Session anlegen / hosten',
        descriptionDe: 'Prepare oder Live/GM öffnen',
      },
    ],
  },
  {
    id: 'lore',
    labelDe: 'Lorekeeper',
    descriptionDe: 'Saga-Lore suchen und Artikel lesen (Visibility enforced)',
    tools: [
      {
        id: 'lore.search',
        kind: 'read',
        labelDe: 'Lore suchen',
        descriptionDe: 'Artikel/Notizen/Events/Quests in einer Saga',
      },
      {
        id: 'lore.get_article',
        kind: 'read',
        labelDe: 'Lore-Artikel laden',
        descriptionDe: 'Volltext eines Artikels',
      },
    ],
  },
  {
    id: 'navigation',
    labelDe: 'Navigation',
    descriptionDe: 'Screens öffnen (Allowlist) — wie ein Klick in der App',
    tools: [
      {
        id: 'app.navigate',
        kind: 'nav',
        labelDe: 'Navigieren',
        descriptionDe: 'ClientAction für Allowlist-Routen',
      },
    ],
  },
  {
    id: 'mcp',
    labelDe: 'MCP (extern)',
    descriptionDe:
      'Externer MCP-Adapter auf dieselbe Tool-Registry — erst „verbunden“, nach erfolgreichem Roundtrip.',
    tools: [],
    external: true,
  },
] as const;

export function allAibertoCatalogToolIds(): AibertoCatalogToolId[] {
  const ids: AibertoCatalogToolId[] = [];
  for (const g of AIBERTO_CAPABILITY_GROUPS) {
    for (const t of g.tools) ids.push(t.id);
  }
  return ids;
}

export function allAibertoNavRouteGroupIds(): AibertoNavRouteGroupId[] {
  return AIBERTO_NAV_ROUTE_EXAMPLES.map((r) => r.groupId);
}
