/**
 * aiberto-tools registry — static Read/Nav/Write catalog (AIB-06 + write surface).
 * Location: server/src/application/aiberto-tools/registry.ts
 *
 * Capabilities advertise tools; they are not authorization grants.
 * Writes always go through Owned-Ports / Policy — never client-elevated identity.
 */

export const AIBERTO_TOOL_IDS = [
  'rulebook.search',
  'rulebook.get_section',
  'character.list',
  'character.get',
  'character.create',
  'character.update',
  'inventory.list',
  'item.list',
  'item.get',
  'npc.list',
  'npc.get',
  'look.list',
  'look.get',
  'world.list',
  'world.get',
  'project.list',
  'project.create',
  'project.update',
  'session.list',
  'session.get_state',
  'session.create',
  'app.navigate',
  'lore.search',
  'lore.get_article',
] as const;

export type AibertoToolId = (typeof AIBERTO_TOOL_IDS)[number];

export type AibertoToolDef = {
  readonly id: AibertoToolId;
  readonly kind: 'read' | 'nav' | 'write';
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
    id: 'character.create',
    kind: 'write',
    labelDe: 'Charakter anlegen',
    descriptionDe:
      'Owned PC anlegen (Name Pflicht). Optional description/level/sheet. Öffnet den Charakter-Screen.',
    argsSchema: {
      name: 'string',
      description: 'string?',
      level: 'number?',
      sheet: 'object?',
      idempotencyKey: 'string?',
    },
  },
  {
    id: 'character.update',
    kind: 'write',
    labelDe: 'Charakter aktualisieren',
    descriptionDe:
      'Owned Patch: name/description/level; skills/attributes/sheet werden in das bestehende Sheet gemerged (nicht ersetzt).',
    argsSchema: {
      characterId: 'string',
      name: 'string?',
      description: 'string?',
      level: 'number?',
      skills: 'object?',
      attributes: 'object?',
      sheet: 'object?',
      sheetStatus: 'string?',
    },
  },
  {
    id: 'inventory.list',
    kind: 'read',
    labelDe: 'Inventar listen',
    descriptionDe: 'Owned Inventory des eigenen Charakters.',
    argsSchema: { characterId: 'string' },
  },
  {
    id: 'item.list',
    kind: 'read',
    labelDe: 'Gegenstandskatalog listen',
    descriptionDe: 'Item-Definitionen (personal/world/standard) für den Account.',
    argsSchema: { query: 'string?', worldProfileId: 'string?' },
  },
  {
    id: 'item.get',
    kind: 'read',
    labelDe: 'Gegenstand laden',
    descriptionDe: 'Eine Item-Definition per ID (auch archiviert lesbar).',
    argsSchema: { definitionId: 'string' },
  },
  {
    id: 'npc.list',
    kind: 'read',
    labelDe: 'NPCs listen',
    descriptionDe: 'NPC-/Kreatur-Definitionen (personal/world/core).',
    argsSchema: { scope: 'string?', worldProfileId: 'string?' },
  },
  {
    id: 'npc.get',
    kind: 'read',
    labelDe: 'NPC laden',
    descriptionDe: 'Eine NPC-Definition per ID.',
    argsSchema: { definitionId: 'string' },
  },
  {
    id: 'look.list',
    kind: 'read',
    labelDe: 'Looks listen',
    descriptionDe: 'Look-Profile des Accounts.',
    argsSchema: {},
  },
  {
    id: 'look.get',
    kind: 'read',
    labelDe: 'Look laden',
    descriptionDe: 'Ein Look-Profil per ID.',
    argsSchema: { profileId: 'string' },
  },
  {
    id: 'world.list',
    kind: 'read',
    labelDe: 'Eigene Welten listen',
    descriptionDe: 'Owned worlds des Accounts (inkl. linked solos).',
    argsSchema: {},
  },
  {
    id: 'world.get',
    kind: 'read',
    labelDe: 'Welt lesen',
    descriptionDe: 'Policy world.read + öffentliche/ID-Ports.',
    argsSchema: { worldId: 'string?', publicId: 'string?' },
  },
  {
    id: 'project.list',
    kind: 'read',
    labelDe: 'Abenteuer / Sagas listen',
    descriptionDe:
      'Eigene Abenteuer-Projekte (GM oder aktives Mitglied) — Titel, publicId, Status.',
    argsSchema: {},
  },
  {
    id: 'project.create',
    kind: 'write',
    labelDe: 'Abenteuer anlegen',
    descriptionDe:
      'Blank-Saga anlegen (title Pflicht). worldId Pflicht bei mehreren Welten (kein First-Fallback). idempotencyKey empfohlen.',
    argsSchema: {
      title: 'string',
      worldId: 'string?',
      description: 'string?',
      idempotencyKey: 'string?',
    },
  },
  {
    id: 'project.update',
    kind: 'write',
    labelDe: 'Abenteuer aktualisieren',
    descriptionDe: 'GM-only Patch (title/description/status). projectId = UUID oder SA-…',
    argsSchema: {
      projectId: 'string',
      title: 'string?',
      description: 'string?',
      status: 'string?',
    },
  },
  {
    id: 'session.list',
    kind: 'read',
    labelDe: 'Sessions listen',
    descriptionDe:
      'Zugängliche Play-Sessions (nicht completed). Optional nach projectId filtern.',
    argsSchema: { projectId: 'string?' },
  },
  {
    id: 'session.get_state',
    kind: 'read',
    labelDe: 'Session-Status',
    descriptionDe: 'Mitgliedschaftsgeprüft; rollenspezifische Projektion (Server-Rolle).',
    argsSchema: { sessionId: 'string' },
  },
  {
    id: 'session.create',
    kind: 'write',
    labelDe: 'Session anlegen / hosten',
    descriptionDe:
      'GM: createProjectSession für projectId (UUID oder SA-…). openLive=true → Live/GM, sonst Prepare.',
    argsSchema: {
      projectId: 'string',
      name: 'string?',
      openLive: 'boolean?',
      idempotencyKey: 'string?',
    },
  },
  {
    id: 'app.navigate',
    kind: 'nav',
    labelDe: 'Navigieren',
    descriptionDe:
      'Öffnet einen Allowlist-Screen. Saga: /sagas/SA-…/overview; Charakter: /characters/CH-…; Create: /sagas/new, /character-editor; Host: …/live/gamemaster; Marketplace; Settings.',
    argsSchema: { route: 'string', sagaPublicId: 'string?' },
  },
  {
    id: 'lore.search',
    kind: 'read',
    labelDe: 'Lore suchen',
    descriptionDe:
      'Artikel/Notizen/Events/Quests in einer Saga suchen (sagaPublicId Pflicht). Sichtbarkeit/Ownership über Lorekeeper.',
    argsSchema: { sagaPublicId: 'string', query: 'string', limit: 'number?' },
  },
  {
    id: 'lore.get_article',
    kind: 'read',
    labelDe: 'Lore-Artikel laden',
    descriptionDe: 'Vollständigen Lore-Artikel per ID in einer Saga laden (Visibility enforced).',
    argsSchema: { sagaPublicId: 'string', articleId: 'string' },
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
  readonly kind: 'read' | 'nav' | 'write';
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
