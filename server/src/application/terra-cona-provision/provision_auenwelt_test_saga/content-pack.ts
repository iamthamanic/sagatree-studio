/**
 * Terra Cona Phase C fixture packs — lore, playable characters, NPCs & creatures.
 * Location: server/src/application/terra-cona-provision/provision_auenwelt_test_saga/content-pack.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type TerraConaLoreCategory = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly sortOrder: number;
};

export type TerraConaLoreArticle = {
  readonly id: string;
  readonly categorySlug: string;
  readonly title: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly tags: readonly string[];
  readonly placeSourceId: string | null;
};

export type TerraConaLorePack = {
  readonly categories: readonly TerraConaLoreCategory[];
  readonly articles: readonly TerraConaLoreArticle[];
};

export type TerraConaCharacterSeed = {
  readonly id: string;
  readonly displayName: string;
  readonly archetype: string;
  readonly description: string;
  readonly level: number;
  readonly homePlaceSourceId: string | null;
};

export type TerraConaNpcPlacement = 'room' | 'place' | 'building' | 'unlocated';

export type TerraConaNpcCreatureSeed = {
  readonly id: string;
  readonly kind: 'npc' | 'creature';
  readonly category: string;
  readonly displayName: string;
  readonly description: string;
  readonly level: number;
  readonly combatProfile: string;
  readonly combatRole: string;
  readonly sheetMode: string;
  readonly tags: readonly string[];
  readonly placement: TerraConaNpcPlacement;
  readonly targetSourceId: string | null;
  readonly placementNote: string;
};

export type TerraConaContentPack = {
  readonly lore: TerraConaLorePack;
  readonly characters: readonly TerraConaCharacterSeed[];
  readonly npcCreatures: readonly TerraConaNpcCreatureSeed[];
};

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function asStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return asString(value);
}

function asStringArray(value: unknown): readonly string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') return null;
    out.push(entry);
  }
  return out;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseLorePack(raw: unknown): TerraConaLorePack | null {
  if (!isRecord(raw) || !Array.isArray(raw.categories) || !Array.isArray(raw.articles)) return null;
  const categories: TerraConaLoreCategory[] = [];
  for (const row of raw.categories) {
    if (!isRecord(row)) return null;
    const id = asString(row.id);
    const slug = asString(row.slug);
    const name = asString(row.name);
    const description = typeof row.description === 'string' ? row.description : '';
    const icon = asString(row.icon) ?? 'book';
    const sortOrder = asNumber(row.sortOrder) ?? 0;
    if (!id || !slug || !name) return null;
    categories.push({ id, slug, name, description, icon, sortOrder });
  }
  const articles: TerraConaLoreArticle[] = [];
  for (const row of raw.articles) {
    if (!isRecord(row)) return null;
    const id = asString(row.id);
    const categorySlug = asString(row.categorySlug);
    const title = asString(row.title);
    const summary = typeof row.summary === 'string' ? row.summary : '';
    const bodyMarkdown = typeof row.bodyMarkdown === 'string' ? row.bodyMarkdown : '';
    const tags = asStringArray(row.tags) ?? [];
    if (!id || !categorySlug || !title || !bodyMarkdown) return null;
    articles.push({
      id,
      categorySlug,
      title,
      summary,
      bodyMarkdown,
      tags,
      placeSourceId: asStringOrNull(row.placeSourceId),
    });
  }
  if (categories.length === 0 || articles.length === 0) return null;
  return { categories, articles };
}

function parseCharacters(raw: unknown): readonly TerraConaCharacterSeed[] | null {
  if (!isRecord(raw) || !Array.isArray(raw.characters)) return null;
  const characters: TerraConaCharacterSeed[] = [];
  for (const row of raw.characters) {
    if (!isRecord(row)) return null;
    const id = asString(row.id);
    const displayName = asString(row.displayName);
    const archetype = asString(row.archetype);
    const description = typeof row.description === 'string' ? row.description : '';
    const level = asNumber(row.level) ?? 1;
    if (!id || !id.startsWith('tc-ch-') || !displayName || !archetype) return null;
    characters.push({
      id,
      displayName,
      archetype,
      description,
      level,
      homePlaceSourceId: asStringOrNull(row.homePlaceSourceId),
    });
  }
  return characters.length > 0 ? characters : null;
}

function parseNpcCreatures(raw: unknown): readonly TerraConaNpcCreatureSeed[] | null {
  if (!isRecord(raw) || !Array.isArray(raw.entries)) return null;
  const entries: TerraConaNpcCreatureSeed[] = [];
  for (const row of raw.entries) {
    if (!isRecord(row)) return null;
    const id = asString(row.id);
    const kind = row.kind === 'npc' || row.kind === 'creature' ? row.kind : null;
    const category = asString(row.category);
    const displayName = asString(row.displayName);
    const description = typeof row.description === 'string' ? row.description : '';
    const level = asNumber(row.level);
    const combatProfile = asString(row.combatProfile);
    const combatRole = asString(row.combatRole);
    const sheetMode = asString(row.sheetMode) ?? 'compact';
    const tags = asStringArray(row.tags) ?? [];
    const placement =
      row.placement === 'room' ||
      row.placement === 'place' ||
      row.placement === 'building' ||
      row.placement === 'unlocated'
        ? row.placement
        : null;
    const placementNote = typeof row.placementNote === 'string' ? row.placementNote : '';
    if (
      !id ||
      !(id.startsWith('tc-npc-') || id.startsWith('tc-cr-')) ||
      !kind ||
      !category ||
      !displayName ||
      level === null ||
      !combatProfile ||
      !combatRole ||
      !placement
    ) {
      return null;
    }
    entries.push({
      id,
      kind,
      category,
      displayName,
      description,
      level,
      combatProfile,
      combatRole,
      sheetMode,
      tags,
      placement,
      targetSourceId: asStringOrNull(row.targetSourceId),
      placementNote,
    });
  }
  return entries.length > 0 ? entries : null;
}

export function loadTerraConaContentPack(fixtureDir: string): TerraConaContentPack | null {
  const lorePath = join(fixtureDir, 'lore', 'pack.json');
  const characterPath = join(fixtureDir, 'characters', 'pack.json');
  const npcPath = join(fixtureDir, 'npc-creatures', 'pack.json');
  if (!existsSync(lorePath) || !existsSync(characterPath) || !existsSync(npcPath)) return null;
  try {
    const lore = parseLorePack(readJson(lorePath));
    const characters = parseCharacters(readJson(characterPath));
    const npcCreatures = parseNpcCreatures(readJson(npcPath));
    if (!lore || !characters || !npcCreatures) return null;
    return { lore, characters, npcCreatures };
  } catch {
    return null;
  }
}

export function terraConaNpcDefinitionPayload(
  entry: TerraConaNpcCreatureSeed,
): Record<string, unknown> {
  return {
    name: entry.displayName,
    description: entry.description,
    kind: entry.kind,
    category: entry.category,
    sheetMode: entry.sheetMode,
    level: entry.level,
    combatProfile: entry.combatProfile,
    combatRole: entry.combatRole,
    tags: [...entry.tags],
    notes: entry.placementNote,
    payloadVersion: 1,
    packageId: 'auenwelt.v1',
    nativeSourceId: entry.id,
  };
}
