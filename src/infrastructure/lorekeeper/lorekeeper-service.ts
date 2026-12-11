/**
 * lorekeeper-service — FE facade for Host Lorekeeper APIs.
 * Location: src/infrastructure/lorekeeper/lorekeeper-service.ts
 */
import { getHostAuthBaseUrl } from '../../lib/hostAuthBridge';
import { isHostLibraryEnabled } from '../host/host-library-http';
import type {
  LoreArticle,
  LoreCategory,
  LoreEntityType,
  LoreEvent,
  LoreNote,
  LoreQuest,
  LoreRelationship,
  LoreCalendar,
  LoreAge,
  LoreCanvasBoard,
  LoreCanvasNode,
  LoreCanvasEdge,
} from '../../domains/lorekeeper';

export { isHostLibraryEnabled };

type EnvLike = {
  readonly VITE_SAGATREE_HOST_AUTH_URL?: string;
  readonly VITE_SAGATREE_HOST_LIBRARY?: string;
};

function defaultEnv(): EnvLike {
  try {
    return (import.meta as ImportMeta & { env?: EnvLike }).env ?? {};
  } catch {
    return {};
  }
}

function qs(params: Record<string, string | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    sp.set(key, value);
  }
  const out = sp.toString();
  return out ? `?${out}` : '';
}

async function hostJson<T>(
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
  env: EnvLike = defaultEnv(),
): Promise<T> {
  const base = getHostAuthBaseUrl(env);
  if (!base) throw new Error('Host nicht erreichbar');
  const response = await fetch(`${base}${path}`, {
    method,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    let detail = '';
    try {
      const errBody: unknown = await response.json();
      if (errBody && typeof errBody === 'object' && 'error' in errBody) {
        detail = String((errBody as { error: unknown }).error);
      }
    } catch {
      /* ignore */
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error('Kein Zugriff auf Lorekeeper');
    }
    throw new Error(detail || `Lorekeeper-Anfrage fehlgeschlagen (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function basePath(sagaPublicId: string): string {
  return `/api/v1/sagas/${encodeURIComponent(sagaPublicId)}/lorekeeper`;
}

export type LoreBootstrap = {
  categories: LoreCategory[];
  entityTypes: LoreEntityType[];
  relationTypes: string[];
  access: { isGm: boolean; isMember: boolean };
};

export async function fetchLoreBootstrap(sagaPublicId: string): Promise<LoreBootstrap> {
  return hostJson(basePath(sagaPublicId) + '/bootstrap', 'GET');
}

export async function listArticles(
  sagaPublicId: string,
  filters?: {
    categoryId?: string;
    entityTypeId?: string;
    q?: string;
    status?: string;
    tag?: string;
  },
): Promise<LoreArticle[]> {
  const data = await hostJson<{ items: LoreArticle[] }>(
    basePath(sagaPublicId) +
      '/articles' +
      qs({
        categoryId: filters?.categoryId,
        entityTypeId: filters?.entityTypeId,
        q: filters?.q,
        status: filters?.status,
        tag: filters?.tag,
      }),
    'GET',
  );
  return data.items;
}

export async function getArticle(
  sagaPublicId: string,
  id: string,
): Promise<{ item: LoreArticle; backlinks: { id: string; sourceArticleId: string; sourceTitle: string; label: string }[] }> {
  return hostJson(basePath(sagaPublicId) + `/articles/${encodeURIComponent(id)}`, 'GET');
}

export async function createArticle(
  sagaPublicId: string,
  body: Partial<LoreArticle> & { title: string },
): Promise<LoreArticle> {
  const data = await hostJson<{ item: LoreArticle }>(
    basePath(sagaPublicId) + '/articles',
    'POST',
    body,
  );
  return data.item;
}

export async function updateArticle(
  sagaPublicId: string,
  id: string,
  body: Partial<LoreArticle>,
): Promise<LoreArticle> {
  const data = await hostJson<{ item: LoreArticle }>(
    basePath(sagaPublicId) + `/articles/${encodeURIComponent(id)}`,
    'PATCH',
    body,
  );
  return data.item;
}

export async function createCategory(
  sagaPublicId: string,
  body: { name: string; description?: string; icon?: string },
): Promise<LoreCategory> {
  const data = await hostJson<{ item: LoreCategory }>(
    basePath(sagaPublicId) + '/categories',
    'POST',
    body,
  );
  return data.item;
}

export async function createEntityType(
  sagaPublicId: string,
  body: {
    name: string;
    description?: string;
    icon?: string;
    categoryId?: string | null;
    fields?: unknown[];
  },
): Promise<LoreEntityType> {
  const data = await hostJson<{ item: LoreEntityType }>(
    basePath(sagaPublicId) + '/entity-types',
    'POST',
    body,
  );
  return data.item;
}

export async function listRelationships(
  sagaPublicId: string,
  focus?: { kind: string; id: string },
): Promise<LoreRelationship[]> {
  const data = await hostJson<{ items: LoreRelationship[] }>(
    basePath(sagaPublicId) +
      '/relationships' +
      qs({ kind: focus?.kind, id: focus?.id }),
    'GET',
  );
  return data.items;
}

export async function createRelationship(
  sagaPublicId: string,
  body: {
    sourceKind: string;
    sourceId: string;
    targetKind: string;
    targetId: string;
    relationType: string;
    symmetric?: boolean;
    description?: string;
  },
): Promise<LoreRelationship> {
  const data = await hostJson<{ item: LoreRelationship }>(
    basePath(sagaPublicId) + '/relationships',
    'POST',
    body,
  );
  return data.item;
}

export async function updateRelationship(
  sagaPublicId: string,
  id: string,
  body: {
    relationType?: string;
    description?: string;
    symmetric?: boolean;
    visibility?: string;
  },
): Promise<LoreRelationship> {
  const data = await hostJson<{ item: LoreRelationship }>(
    basePath(sagaPublicId) + `/relationships/${encodeURIComponent(id)}`,
    'PATCH',
    body,
  );
  return data.item;
}

export async function deleteRelationship(sagaPublicId: string, id: string): Promise<void> {
  await hostJson<{ ok: boolean }>(
    basePath(sagaPublicId) + `/relationships/${encodeURIComponent(id)}`,
    'DELETE',
  );
}

export async function fetchChronicle(sagaPublicId: string): Promise<{
  calendars: LoreCalendar[];
  ages: LoreAge[];
  events: LoreEvent[];
}> {
  return hostJson(basePath(sagaPublicId) + '/calendars', 'GET');
}

export async function createCalendar(
  sagaPublicId: string,
  body: { name: string; epochLabel?: string; months?: unknown[]; weekdays?: string[] },
): Promise<LoreCalendar> {
  const data = await hostJson<{ item: LoreCalendar }>(
    basePath(sagaPublicId) + '/calendars',
    'POST',
    body,
  );
  return data.item;
}

export async function createAge(
  sagaPublicId: string,
  body: {
    calendarId: string;
    name: string;
    startSortKey: string;
    endSortKey?: string | null;
    description?: string;
  },
): Promise<LoreAge> {
  const data = await hostJson<{ item: LoreAge }>(basePath(sagaPublicId) + '/ages', 'POST', body);
  return data.item;
}

export async function createEvent(
  sagaPublicId: string,
  body: {
    title: string;
    startSortKey: string;
    description?: string;
    transcriptMarkdown?: string;
    storyChunks?: LoreEvent['storyChunks'];
    storyRoster?: LoreEvent['storyRoster'];
    calendarId?: string | null;
    ageId?: string | null;
    startDisplay?: string;
    sourceSessionId?: string | null;
    eventType?: string;
  },
): Promise<LoreEvent> {
  const data = await hostJson<{ item: LoreEvent }>(
    basePath(sagaPublicId) + '/events',
    'POST',
    body,
  );
  return data.item;
}

export async function updateEvent(
  sagaPublicId: string,
  id: string,
  body: {
    title?: string;
    description?: string;
    transcriptMarkdown?: string;
    storyChunks?: LoreEvent['storyChunks'];
    storyRoster?: LoreEvent['storyRoster'];
    startDisplay?: string;
    tags?: string[];
    visibility?: string;
  },
): Promise<LoreEvent> {
  const data = await hostJson<{ item: LoreEvent }>(
    basePath(sagaPublicId) + `/events/${encodeURIComponent(id)}`,
    'PATCH',
    body,
  );
  return data.item;
}

export async function listNotes(sagaPublicId: string): Promise<LoreNote[]> {
  const data = await hostJson<{ items: LoreNote[] }>(basePath(sagaPublicId) + '/notes', 'GET');
  return data.items;
}

export async function createNote(
  sagaPublicId: string,
  body: { title: string; bodyMarkdown?: string; visibility?: string; tags?: string[] },
): Promise<LoreNote> {
  const data = await hostJson<{ item: LoreNote }>(basePath(sagaPublicId) + '/notes', 'POST', body);
  return data.item;
}

/** Copies visible notes into unsorted wiki articles, then archives the notes. */
export async function adoptNotesAsUnsortedArticles(sagaPublicId: string): Promise<number> {
  const [notes, articles] = await Promise.all([
    listNotes(sagaPublicId),
    listArticles(sagaPublicId),
  ]);
  const migrated = new Set(
    articles
      .map((article) => article.properties.migratedFromNoteId)
      .filter((id): id is string => typeof id === 'string'),
  );
  let count = 0;
  for (const note of notes) {
    if (note.archived || migrated.has(note.id)) continue;
    const visibility =
      note.visibility === 'party' || note.visibility === 'gm' || note.visibility === 'private'
        ? note.visibility
        : 'private';
    await createArticle(sagaPublicId, {
      title: note.title.trim() || 'Unbenannte Notiz',
      bodyMarkdown: note.bodyMarkdown,
      tags: [...note.tags],
      categoryId: null,
      visibility,
      status: 'draft',
      properties: { migratedFromNoteId: note.id },
    });
    await updateNote(sagaPublicId, note.id, { archived: true });
    count += 1;
  }
  return count;
}

export async function updateNote(
  sagaPublicId: string,
  id: string,
  body: Partial<LoreNote>,
): Promise<LoreNote> {
  const data = await hostJson<{ item: LoreNote }>(
    basePath(sagaPublicId) + `/notes/${encodeURIComponent(id)}`,
    'PATCH',
    body,
  );
  return data.item;
}

export async function listBoards(sagaPublicId: string): Promise<LoreCanvasBoard[]> {
  const data = await hostJson<{ items: LoreCanvasBoard[] }>(
    basePath(sagaPublicId) + '/canvas',
    'GET',
  );
  return data.items;
}

export async function createBoard(
  sagaPublicId: string,
  body: { title: string; visibility?: string },
): Promise<LoreCanvasBoard> {
  const data = await hostJson<{ item: LoreCanvasBoard }>(
    basePath(sagaPublicId) + '/canvas',
    'POST',
    body,
  );
  return data.item;
}

export async function updateBoard(
  sagaPublicId: string,
  boardId: string,
  patch: { background?: string; title?: string },
): Promise<LoreCanvasBoard> {
  const data = await hostJson<{ item: LoreCanvasBoard }>(
    basePath(sagaPublicId) + `/canvas/${encodeURIComponent(boardId)}`,
    'PATCH',
    patch,
  );
  return data.item;
}

export async function getBoard(
  sagaPublicId: string,
  boardId: string,
): Promise<{ board: LoreCanvasBoard; nodes: LoreCanvasNode[]; edges: LoreCanvasEdge[] }> {
  return hostJson(basePath(sagaPublicId) + `/canvas/${encodeURIComponent(boardId)}`, 'GET');
}

export async function upsertCanvasNode(
  sagaPublicId: string,
  boardId: string,
  body: Partial<LoreCanvasNode> & { kind: string; x: number; y: number },
): Promise<LoreCanvasNode> {
  const data = await hostJson<{ item: LoreCanvasNode }>(
    basePath(sagaPublicId) + `/canvas/${encodeURIComponent(boardId)}/nodes`,
    'POST',
    body,
  );
  return data.item;
}

export async function deleteCanvasNode(
  sagaPublicId: string,
  boardId: string,
  nodeId: string,
): Promise<void> {
  await hostJson(
    basePath(sagaPublicId) +
      `/canvas/${encodeURIComponent(boardId)}/nodes/${encodeURIComponent(nodeId)}`,
    'DELETE',
  );
}

export async function createCanvasEdge(
  sagaPublicId: string,
  boardId: string,
  body: { fromNodeId: string; toNodeId: string; label?: string },
): Promise<LoreCanvasEdge> {
  const data = await hostJson<{ item: LoreCanvasEdge }>(
    basePath(sagaPublicId) + `/canvas/${encodeURIComponent(boardId)}/edges`,
    'POST',
    body,
  );
  return data.item;
}

export async function listQuests(sagaPublicId: string): Promise<LoreQuest[]> {
  const data = await hostJson<{ items: LoreQuest[] }>(basePath(sagaPublicId) + '/quests', 'GET');
  return data.items;
}

export async function createQuest(
  sagaPublicId: string,
  body: Partial<LoreQuest> & { title: string },
): Promise<LoreQuest> {
  const data = await hostJson<{ item: LoreQuest }>(
    basePath(sagaPublicId) + '/quests',
    'POST',
    body,
  );
  return data.item;
}

export async function updateQuest(
  sagaPublicId: string,
  id: string,
  body: Partial<LoreQuest>,
): Promise<LoreQuest> {
  const data = await hostJson<{ item: LoreQuest }>(
    basePath(sagaPublicId) + `/quests/${encodeURIComponent(id)}`,
    'PATCH',
    body,
  );
  return data.item;
}

export async function searchLore(sagaPublicId: string, q: string) {
  return hostJson<{
    articles: LoreArticle[];
    notes: LoreNote[];
    events: LoreEvent[];
    quests: LoreQuest[];
  }>(basePath(sagaPublicId) + '/search' + qs({ q }), 'GET');
}

export async function fetchPublishPreview(sagaPublicId: string) {
  return hostJson<{
    items: { id: string; title: string; summary: string; publishStatus: string }[];
    packageVersion: number;
    generatedAt: string;
  }>(basePath(sagaPublicId) + '/publish-preview', 'GET');
}

export async function previewMarkdownImport(
  sagaPublicId: string,
  markdown: string,
): Promise<{ preview: { title: string; action: string; conflictId: string | null } }> {
  return hostJson(basePath(sagaPublicId) + '/import/markdown', 'POST', {
    markdown,
    dryRun: true,
  });
}

export async function commitMarkdownImport(
  sagaPublicId: string,
  markdown: string,
): Promise<LoreArticle> {
  const data = await hostJson<{ item: LoreArticle }>(
    basePath(sagaPublicId) + '/import/markdown',
    'POST',
    { markdown, dryRun: false },
  );
  return data.item;
}

export function articleExportUrl(sagaPublicId: string, articleId: string): string {
  const base = getHostAuthBaseUrl(defaultEnv());
  return `${base}${basePath(sagaPublicId)}/articles/${encodeURIComponent(articleId)}/export.md`;
}
