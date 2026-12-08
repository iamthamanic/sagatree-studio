/**
 * LorekeeperWorkspace — Saga Welt → Lorekeeper panes (wiki / relationships / chronicle / canvas / notes).
 * Location: src/app/lorekeeper/workspace/LorekeeperWorkspace.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CirclesThree,
  ClockCounterClockwise,
  NotePencil,
  Plus,
  SquaresFour,
  MagnifyingGlass,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import { Badge } from '../../../shared/ui/badge';
import type {
  LoreArticle,
  LoreCategory,
  LoreEntityType,
  LoreEvent,
  LoreNote,
  LoreRelationship,
  LoreCalendar,
  LoreAge,
  LoreCanvasBoard,
  LoreCanvasNode,
  LoreCanvasEdge,
  LorekeeperPaneId,
} from '../../../domains/lorekeeper';
import { LOREKEEPER_PANES } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { toast } from 'sonner';

const PANE_META: Record<
  LorekeeperPaneId,
  { label: string; icon: typeof BookOpen }
> = {
  wiki: { label: 'Wiki', icon: BookOpen },
  relationships: { label: 'Beziehungen', icon: CirclesThree },
  chronicle: { label: 'Chronik', icon: ClockCounterClockwise },
  canvas: { label: 'Canvas', icon: SquaresFour },
  notes: { label: 'Notizen', icon: NotePencil },
};

export type LorekeeperWorkspaceProps = {
  sagaPublicId: string;
  pane?: LorekeeperPaneId;
  onPaneChange?: (pane: LorekeeperPaneId) => void;
};

export function LorekeeperWorkspace({
  sagaPublicId,
  pane = 'wiki',
  onPaneChange,
}: LorekeeperWorkspaceProps) {
  const [active, setActive] = useState<LorekeeperPaneId>(pane);
  const [isGm, setIsGm] = useState(false);
  const [categories, setCategories] = useState<LoreCategory[]>([]);
  const [entityTypes, setEntityTypes] = useState<LoreEntityType[]>([]);
  const [relationTypes, setRelationTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActive(pane);
  }, [pane]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const boot = await loreApi.fetchLoreBootstrap(sagaPublicId);
        if (cancelled) return;
        setCategories(boot.categories);
        setEntityTypes(boot.entityTypes);
        setRelationTypes(boot.relationTypes);
        setIsGm(boot.access.isGm);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lorekeeper konnte nicht geladen werden');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId]);

  const changePane = (next: LorekeeperPaneId) => {
    setActive(next);
    onPaneChange?.(next);
  };

  if (loading) {
    return (
      <div className="p-4 text-sm text-muted-foreground" data-lorekeeper-loading>
        Lorekeeper wird geladen…
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 p-4" data-lorekeeper-error role="alert">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          Erneut versuchen
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col gap-4" data-lorekeeper-workspace data-au-surface="lorekeeper">
      <Tabs
        value={active}
        onValueChange={(v) => changePane(v as LorekeeperPaneId)}
        className="@container w-full min-w-0"
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 @[40rem]:grid-cols-5">
          {LOREKEEPER_PANES.map((id) => {
            const meta = PANE_META[id];
            const Icon = meta.icon;
            return (
              <TabsTrigger
                key={id}
                value={id}
                className="min-h-11 gap-1.5"
                data-lorekeeper-pane={id}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{meta.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {active === 'wiki' ? (
        <WikiPane
          sagaPublicId={sagaPublicId}
          categories={categories}
          entityTypes={entityTypes}
          isGm={isGm}
          onCategoriesChange={setCategories}
          onEntityTypesChange={setEntityTypes}
        />
      ) : null}
      {active === 'relationships' ? (
        <RelationshipsPane
          sagaPublicId={sagaPublicId}
          relationTypes={relationTypes}
          isGm={isGm}
        />
      ) : null}
      {active === 'chronicle' ? (
        <ChroniclePane sagaPublicId={sagaPublicId} isGm={isGm} />
      ) : null}
      {active === 'canvas' ? <CanvasPane sagaPublicId={sagaPublicId} /> : null}
      {active === 'notes' ? <NotesPane sagaPublicId={sagaPublicId} /> : null}
    </div>
  );
}

function WikiPane({
  sagaPublicId,
  categories,
  entityTypes,
  isGm,
  onCategoriesChange,
  onEntityTypesChange,
}: {
  sagaPublicId: string;
  categories: LoreCategory[];
  entityTypes: LoreEntityType[];
  isGm: boolean;
  onCategoriesChange: (rows: LoreCategory[]) => void;
  onEntityTypesChange: (rows: LoreEntityType[]) => void;
}) {
  const [view, setView] = useState<'categories' | 'list' | 'table' | 'cards'>('categories');
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<LoreArticle | null>(null);
  const [backlinks, setBacklinks] = useState<
    { id: string; sourceArticleId: string; sourceTitle: string; label: string }[]
  >([]);
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCategoryId, setDraftCategoryId] = useState<string>('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const rows = await loreApi.listArticles(sagaPublicId, {
      q: q || undefined,
      categoryId: categoryFilter || undefined,
    });
    setArticles(rows);
  };

  useEffect(() => {
    void reload().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Artikel konnten nicht geladen werden'),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sagaPublicId, categoryFilter]);

  useEffect(() => {
    if (!selectedId) {
      setSelected(null);
      setBacklinks([]);
      return;
    }
    void loreApi
      .getArticle(sagaPublicId, selectedId)
      .then((res) => {
        setSelected(res.item);
        setBacklinks(res.backlinks);
        setDraftTitle(res.item.title);
        setDraftBody(res.item.bodyMarkdown);
        setDraftCategoryId(res.item.categoryId ?? '');
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Artikel nicht geladen'));
  }, [sagaPublicId, selectedId]);

  const grouped = useMemo(() => {
    const map = new Map<string, LoreArticle[]>();
    for (const cat of categories.filter((c) => !c.archived)) {
      map.set(cat.id, []);
    }
    map.set('__none__', []);
    for (const article of articles) {
      const key = article.categoryId && map.has(article.categoryId) ? article.categoryId : '__none__';
      map.get(key)!.push(article);
    }
    return map;
  }, [articles, categories]);

  const createArticle = async () => {
    setBusy(true);
    try {
      const item = await loreApi.createArticle(sagaPublicId, {
        title: draftTitle.trim() || 'Neuer Lore-Artikel',
        bodyMarkdown: draftBody,
        categoryId: draftCategoryId || null,
        status: 'draft',
        visibility: 'party',
      });
      toast.success('Artikel erstellt');
      setSelectedId(item.id);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Anlegen fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  const saveArticle = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const item = await loreApi.updateArticle(sagaPublicId, selectedId, {
        title: draftTitle.trim(),
        bodyMarkdown: draftBody,
        categoryId: draftCategoryId || null,
      });
      setSelected(item);
      toast.success('Gespeichert');
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 @[56rem]/grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,20rem)]" data-lorekeeper-wiki>
      <aside className="space-y-3 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Kategorien</p>
          <Badge variant="secondary">{categories.filter((c) => !c.archived).length}</Badge>
        </div>
        <button
          type="button"
          className={`flex min-h-11 w-full items-center rounded-md px-2 text-left text-sm ${
            !categoryFilter ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
          }`}
          onClick={() => setCategoryFilter('')}
        >
          Alle
        </button>
        {categories
          .filter((c) => !c.archived)
          .map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`flex min-h-11 w-full flex-col items-start rounded-md px-2 py-2 text-left ${
                categoryFilter === cat.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
              }`}
              onClick={() => setCategoryFilter(cat.id)}
            >
              <span className="text-sm font-medium">{cat.name}</span>
              <span className="text-xs opacity-80 line-clamp-2">{cat.description}</span>
            </button>
          ))}
        {isGm ? (
          <div className="space-y-2 border-t border-border pt-3">
            <Input
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Neue Kategorie"
              className="min-h-11"
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              disabled={!newCategoryName.trim() || busy}
              onClick={() => {
                void (async () => {
                  setBusy(true);
                  try {
                    const item = await loreApi.createCategory(sagaPublicId, {
                      name: newCategoryName.trim(),
                    });
                    onCategoriesChange([...categories, item]);
                    setNewCategoryName('');
                    toast.success('Kategorie angelegt');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Fehler');
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              <Plus className="mr-2 size-4" aria-hidden />
              Kategorie
            </Button>
            <Input
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder="Neuer Entitätstyp"
              className="min-h-11"
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              disabled={!newTypeName.trim() || busy}
              onClick={() => {
                void (async () => {
                  setBusy(true);
                  try {
                    const item = await loreApi.createEntityType(sagaPublicId, {
                      name: newTypeName.trim(),
                      categoryId: categoryFilter || null,
                      fields: [
                        { id: 'field-summary', label: 'Kurzbeschreibung', type: 'long_text' },
                      ],
                    });
                    onEntityTypesChange([...entityTypes, item]);
                    setNewTypeName('');
                    toast.success('Entitätstyp angelegt');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Fehler');
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              <Plus className="mr-2 size-4" aria-hidden />
              Entitätstyp
            </Button>
          </div>
        ) : null}
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void reload();
              }}
              placeholder="Suche in Artikeln…"
              className="min-h-11 pl-9"
            />
          </div>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>
            Suchen
          </Button>
          {(['categories', 'list', 'table', 'cards'] as const).map((v) => (
            <Button
              key={v}
              type="button"
              size="sm"
              variant={view === v ? 'default' : 'outline'}
              className="min-h-11"
              onClick={() => setView(v)}
              data-lorekeeper-view={v}
            >
              {v === 'categories'
                ? 'Kategorien'
                : v === 'list'
                  ? 'Liste'
                  : v === 'table'
                    ? 'Tabelle'
                    : 'Karten'}
            </Button>
          ))}
        </div>

        {view === 'table' ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="p-3">Titel</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Tags</th>
                  <th className="p-3">Aktualisiert</th>
                </tr>
              </thead>
              <tbody>
                {articles.map((a) => (
                  <tr
                    key={a.id}
                    className="cursor-pointer border-b border-border hover:bg-accent/40"
                    onClick={() => setSelectedId(a.id)}
                  >
                    <td className="p-3 font-medium">{a.title}</td>
                    <td className="p-3">{a.status}</td>
                    <td className="p-3">{a.tags.join(', ')}</td>
                    <td className="p-3 text-muted-foreground">
                      {new Date(a.updatedAt).toLocaleString('de-DE')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {view === 'list' || view === 'cards' ? (
          <ul className={view === 'cards' ? 'grid gap-3 sm:grid-cols-2' : 'space-y-2'}>
            {articles.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className={`min-h-11 w-full rounded-lg border border-border p-3 text-left hover:border-primary ${
                    selectedId === a.id ? 'border-primary bg-primary/5' : 'bg-card'
                  }`}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData('application/x-sagatree-entity-kind', 'lore_article');
                    event.dataTransfer.setData('application/x-sagatree-entity-id', a.id);
                    event.dataTransfer.setData('application/x-sagatree-entity-label', a.title);
                  }}
                  onClick={() => setSelectedId(a.id)}
                >
                  <p className="font-medium">{a.title}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{a.summary || a.bodyMarkdown}</p>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {view === 'categories' ? (
          <div className="space-y-4">
            {[...grouped.entries()].map(([catId, rows]) => {
              if (rows.length === 0 && catId !== '__none__') return null;
              const cat = categories.find((c) => c.id === catId);
              return (
                <div key={catId} className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    {cat?.name ?? 'Ohne Kategorie'}
                  </h3>
                  <ul className="space-y-2">
                    {rows.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="min-h-11 w-full rounded-md border border-border bg-card px-3 py-2 text-left hover:border-primary"
                          onClick={() => setSelectedId(a.id)}
                        >
                          {a.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      <aside className="space-y-3 rounded-lg border border-border bg-card p-3">
        <p className="text-sm font-semibold">{selected ? 'Artikel bearbeiten' : 'Neuer Artikel'}</p>
        <Input
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          placeholder="Titel"
          className="min-h-11"
        />
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">Kategorie</span>
          <select
            className="min-h-11 w-full rounded-md border border-border bg-background px-3"
            value={draftCategoryId}
            onChange={(e) => setDraftCategoryId(e.target.value)}
          >
            <option value="">—</option>
            {categories
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <Textarea
          value={draftBody}
          onChange={(e) => setDraftBody(e.target.value)}
          placeholder="Inhalt (Markdown, [[Wikilinks]])"
          className="min-h-40"
        />
        <div className="flex flex-wrap gap-2">
          {selected ? (
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => void saveArticle()}>
              Speichern
            </Button>
          ) : (
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => void createArticle()}>
              Anlegen
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setSelectedId(null);
              setDraftTitle('');
              setDraftBody('');
              setDraftCategoryId(categoryFilter);
            }}
          >
            Neu
          </Button>
          {selectedId ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                window.open(
                  loreApi.articleExportUrl(sagaPublicId, selectedId),
                  '_blank',
                  'noopener,noreferrer',
                );
              }}
            >
              Markdown export
            </Button>
          ) : null}
          {isGm ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void (async () => {
                  try {
                    const md = `---\ntitle: "${draftTitle.trim() || 'Import'}"\n---\n\n# ${
                      draftTitle.trim() || 'Import'
                    }\n\n${draftBody}`;
                    const preview = await loreApi.previewMarkdownImport(sagaPublicId, md);
                    if (preview.preview.action === 'skip-conflict') {
                      toast.error(`Konflikt mit vorhandenem Artikel (${preview.preview.conflictId})`);
                      return;
                    }
                    await loreApi.commitMarkdownImport(sagaPublicId, md);
                    toast.success('Import übernommen');
                    await reload();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Import fehlgeschlagen');
                  }
                })();
              }}
            >
              MD-Import
            </Button>
          ) : null}
          {isGm ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void loreApi
                  .fetchPublishPreview(sagaPublicId)
                  .then((pkg) => {
                    toast.message(
                      `Veröffentlichungsvorschau: ${pkg.items.length} Artikel (v${pkg.packageVersion})`,
                    );
                  })
                  .catch((err) =>
                    toast.error(err instanceof Error ? err.message : 'Vorschau fehlgeschlagen'),
                  );
              }}
            >
              Publish-Preview
            </Button>
          ) : null}
        </div>
        {backlinks.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Backlinks
            </p>
            <ul className="space-y-1">
              {backlinks.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    className="text-sm text-primary underline-offset-2 hover:underline"
                    onClick={() => setSelectedId(b.sourceArticleId)}
                  >
                    {b.sourceTitle}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {entityTypes.length > 0 ? (
          <div className="space-y-1 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Entitätstypen
            </p>
            <ul className="space-y-1 text-sm">
              {entityTypes.map((t) => (
                <li key={t.id}>
                  {t.name}{' '}
                  <span className="text-muted-foreground">({t.fields.length} Felder)</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function RelationshipsPane({
  sagaPublicId,
  relationTypes,
  isGm,
}: {
  sagaPublicId: string;
  relationTypes: string[];
  isGm: boolean;
}) {
  const [items, setItems] = useState<LoreRelationship[]>([]);
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [relationType, setRelationType] = useState(relationTypes[0] ?? 'mentions');
  const [focusMode, setFocusMode] = useState<'all' | 'local'>('all');

  const reload = async () => {
    const focus =
      focusMode === 'local' && sourceId
        ? { kind: 'lore_article', id: sourceId }
        : undefined;
    const [rels, arts] = await Promise.all([
      loreApi.listRelationships(sagaPublicId, focus),
      loreApi.listArticles(sagaPublicId),
    ]);
    setItems(rels);
    setArticles(arts);
    if (!sourceId && arts[0]) setSourceId(arts[0].id);
    if (!targetId && arts[1]) setTargetId(arts[1].id);
  };

  useEffect(() => {
    void reload().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Beziehungen fehlgeschlagen'),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sagaPublicId, focusMode, sourceId]);

  const nodes = useMemo(() => {
    const ids = new Set<string>();
    for (const r of items) {
      ids.add(`${r.sourceKind}:${r.sourceId}`);
      ids.add(`${r.targetKind}:${r.targetId}`);
    }
    return [...ids];
  }, [items]);

  return (
    <div className="space-y-4" data-lorekeeper-relationships>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={focusMode === 'all' ? 'default' : 'outline'}
          className="min-h-11"
          onClick={() => setFocusMode('all')}
        >
          Gesamter Graph
        </Button>
        <Button
          type="button"
          variant={focusMode === 'local' ? 'default' : 'outline'}
          className="min-h-11"
          onClick={() => setFocusMode('local')}
        >
          Lokaler Graph
        </Button>
      </div>

      {isGm ? (
        <div className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-4">
          <select
            className="min-h-11 rounded-md border border-border bg-background px-2"
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
          >
            {articles.map((a) => (
              <option key={a.id} value={a.id}>
                Quelle: {a.title}
              </option>
            ))}
          </select>
          <select
            className="min-h-11 rounded-md border border-border bg-background px-2"
            value={relationType}
            onChange={(e) => setRelationType(e.target.value)}
          >
            {relationTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            className="min-h-11 rounded-md border border-border bg-background px-2"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          >
            {articles.map((a) => (
              <option key={a.id} value={a.id}>
                Ziel: {a.title}
              </option>
            ))}
          </select>
          <Button
            type="button"
            className="min-h-11"
            disabled={!sourceId || !targetId || sourceId === targetId}
            onClick={() => {
              void (async () => {
                try {
                  await loreApi.createRelationship(sagaPublicId, {
                    sourceKind: 'lore_article',
                    sourceId,
                    targetKind: 'lore_article',
                    targetId,
                    relationType,
                    symmetric: ['sibling_of', 'spouse_of', 'friend_of', 'ally_of'].includes(
                      relationType,
                    ),
                  });
                  toast.success('Beziehung angelegt');
                  await reload();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Fehler');
                }
              })();
            }}
          >
            Beziehung anlegen
          </Button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card p-4">
        <svg viewBox="0 0 800 420" className="h-[280px] w-full" role="img" aria-label="World Graph">
          {nodes.map((node, index) => {
            const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2;
            const cx = 400 + Math.cos(angle) * 140;
            const cy = 210 + Math.sin(angle) * 120;
            const label = node.split(':')[1] ?? node;
            const article = articles.find((a) => a.id === label);
            return (
              <g key={node}>
                <circle cx={cx} cy={cy} r={18} className="fill-primary/20 stroke-primary" />
                <text x={cx} y={cy + 32} textAnchor="middle" className="fill-foreground text-[10px]">
                  {(article?.title ?? label).slice(0, 18)}
                </text>
              </g>
            );
          })}
          {items.map((r, i) => {
            const si = nodes.indexOf(`${r.sourceKind}:${r.sourceId}`);
            const ti = nodes.indexOf(`${r.targetKind}:${r.targetId}`);
            if (si < 0 || ti < 0) return null;
            const sa = (si / Math.max(nodes.length, 1)) * Math.PI * 2;
            const ta = (ti / Math.max(nodes.length, 1)) * Math.PI * 2;
            const x1 = 400 + Math.cos(sa) * 140;
            const y1 = 210 + Math.sin(sa) * 120;
            const x2 = 400 + Math.cos(ta) * 140;
            const y2 = 210 + Math.sin(ta) * 120;
            return (
              <g key={r.id}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-border" strokeWidth={1.5} />
                <text
                  x={(x1 + x2) / 2}
                  y={(y1 + y2) / 2 - 4}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[9px]"
                >
                  {r.relationType}
                </text>
                {i < 0 ? null : null}
              </g>
            );
          })}
        </svg>
      </div>

      <ul className="space-y-2">
        {items.map((r) => (
          <li key={r.id} className="rounded-md border border-border bg-card px-3 py-2 text-sm">
            <span className="font-medium">{r.sourceId}</span> — {r.relationType} →{' '}
            <span className="font-medium">{r.targetId}</span>
            {r.description ? (
              <span className="text-muted-foreground"> · {r.description}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChroniclePane({ sagaPublicId, isGm }: { sagaPublicId: string; isGm: boolean }) {
  const [calendars, setCalendars] = useState<LoreCalendar[]>([]);
  const [ages, setAges] = useState<LoreAge[]>([]);
  const [events, setEvents] = useState<LoreEvent[]>([]);
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('100');
  const [calendarName, setCalendarName] = useState('Weltkalender');

  const reload = async () => {
    const data = await loreApi.fetchChronicle(sagaPublicId);
    setCalendars(data.calendars);
    setAges(data.ages);
    setEvents(data.events);
  };

  useEffect(() => {
    void reload().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Chronik fehlgeschlagen'),
    );
  }, [sagaPublicId]);

  return (
    <div className="space-y-4" data-lorekeeper-chronicle>
      <div className="grid gap-3 md:grid-cols-2">
        {isGm ? (
          <>
            <div className="space-y-2 rounded-lg border border-border bg-card p-3">
              <p className="text-sm font-semibold">Kalender</p>
              <Input
                className="min-h-11"
                value={calendarName}
                onChange={(e) => setCalendarName(e.target.value)}
              />
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  void (async () => {
                    try {
                      const cal = await loreApi.createCalendar(sagaPublicId, {
                        name: calendarName.trim() || 'Kalender',
                        epochLabel: 'Jahr 0',
                      });
                      await loreApi.createAge(sagaPublicId, {
                        calendarId: cal.id,
                        name: 'Erstes Zeitalter',
                        startSortKey: '00000000-001-001',
                        description: 'Beginn der bekannten Geschichte',
                      });
                      toast.success('Kalender & Zeitalter angelegt');
                      await reload();
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Fehler');
                    }
                  })();
                }}
              >
                Kalender anlegen
              </Button>
              <ul className="space-y-1 text-sm">
                {calendars.map((c) => (
                  <li key={c.id}>
                    {c.name} · {c.months.length} Monate · {c.weekdays.length} Wochentage
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-2 rounded-lg border border-border bg-card p-3">
              <p className="text-sm font-semibold">Ereignis</p>
              <Input
                className="min-h-11"
                placeholder="Titel"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Input
                className="min-h-11"
                placeholder="Jahr"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
              <Button
                type="button"
                className="min-h-11"
                disabled={!title.trim()}
                onClick={() => {
                  void (async () => {
                    try {
                      const y = Number(year) || 0;
                      const sortKey = `${String(y).padStart(8, '0')}-001-001`;
                      await loreApi.createEvent(sagaPublicId, {
                        title: title.trim(),
                        startSortKey: sortKey,
                        startDisplay: `Jahr ${y}`,
                        calendarId: calendars[0]?.id ?? null,
                        ageId: ages[0]?.id ?? null,
                      });
                      setTitle('');
                      toast.success('Ereignis angelegt');
                      await reload();
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Fehler');
                    }
                  })();
                }}
              >
                Ereignis anlegen
              </Button>
            </div>
          </>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Zeitalter</p>
        <div className="flex flex-wrap gap-2">
          {ages.map((a) => (
            <Badge key={a.id} variant="secondary">
              {a.name}
            </Badge>
          ))}
        </div>
      </div>

      <div className="relative space-y-3 border-l-2 border-primary/40 pl-4">
        {events.map((e) => (
          <div key={e.id} className="relative rounded-lg border border-border bg-card p-3">
            <span className="absolute -left-[1.4rem] top-4 size-3 rounded-full bg-primary" />
            <p className="text-xs text-muted-foreground">{e.startDisplay || e.startSortKey}</p>
            <p className="font-medium">{e.title}</p>
            {e.description ? <p className="text-sm text-muted-foreground">{e.description}</p> : null}
          </div>
        ))}
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine historischen Ereignisse.</p>
        ) : null}
      </div>
    </div>
  );
}

function NotesPane({ sagaPublicId }: { sagaPublicId: string }) {
  const [items, setItems] = useState<LoreNote[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const reload = async () => {
    setItems(await loreApi.listNotes(sagaPublicId));
  };

  useEffect(() => {
    void reload().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Notizen fehlgeschlagen'),
    );
  }, [sagaPublicId]);

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]" data-lorekeeper-notes>
      <ul className="space-y-2">
        {items.map((n) => (
          <li key={n.id} className="rounded-lg border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{n.title}</p>
              {n.pinned ? <Badge>Angepinnt</Badge> : null}
            </div>
            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{n.bodyMarkdown}</p>
            <p className="mt-1 text-xs text-muted-foreground">{n.visibility}</p>
          </li>
        ))}
      </ul>
      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <Input
          className="min-h-11"
          placeholder="Titel"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          className="min-h-32"
          placeholder="Notiz"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button
          type="button"
          className="min-h-11 w-full"
          disabled={!title.trim()}
          onClick={() => {
            void (async () => {
              try {
                await loreApi.createNote(sagaPublicId, {
                  title: title.trim(),
                  bodyMarkdown: body,
                  visibility: 'private',
                });
                setTitle('');
                setBody('');
                toast.success('Notiz gespeichert');
                await reload();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Fehler');
              }
            })();
          }}
        >
          Notiz anlegen
        </Button>
      </div>
    </div>
  );
}

function CanvasPane({ sagaPublicId }: { sagaPublicId: string }) {
  const [boards, setBoards] = useState<LoreCanvasBoard[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<LoreCanvasNode[]>([]);
  const [edges, setEdges] = useState<LoreCanvasEdge[]>([]);
  const [title, setTitle] = useState('Ideenboard');
  const [dragId, setDragId] = useState<string | null>(null);

  const reloadBoards = async () => {
    const rows = await loreApi.listBoards(sagaPublicId);
    setBoards(rows);
    if (!activeBoardId && rows[0]) setActiveBoardId(rows[0].id);
  };

  const reloadBoard = async (boardId: string) => {
    const bundle = await loreApi.getBoard(sagaPublicId, boardId);
    setNodes(bundle.nodes);
    setEdges(bundle.edges);
  };

  useEffect(() => {
    void reloadBoards().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Canvas fehlgeschlagen'),
    );
  }, [sagaPublicId]);

  useEffect(() => {
    if (!activeBoardId) return;
    void reloadBoard(activeBoardId).catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Board fehlgeschlagen'),
    );
  }, [activeBoardId, sagaPublicId]);

  return (
    <div className="space-y-3" data-lorekeeper-canvas>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-h-11 max-w-xs"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Board-Titel"
        />
        <Button
          type="button"
          className="min-h-11"
          onClick={() => {
            void (async () => {
              try {
                const board = await loreApi.createBoard(sagaPublicId, {
                  title: title.trim() || 'Ideenboard',
                  visibility: 'private',
                });
                setActiveBoardId(board.id);
                toast.success('Board angelegt');
                await reloadBoards();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Fehler');
              }
            })();
          }}
        >
          Board anlegen
        </Button>
        <select
          className="min-h-11 rounded-md border border-border bg-background px-2"
          value={activeBoardId ?? ''}
          onChange={(e) => setActiveBoardId(e.target.value || null)}
        >
          <option value="">Board wählen…</option>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
        {activeBoardId ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              void (async () => {
                try {
                  await loreApi.upsertCanvasNode(sagaPublicId, activeBoardId, {
                    kind: 'text',
                    title: 'Karte',
                    body: 'Neue Idee',
                    x: 40 + nodes.length * 24,
                    y: 40 + nodes.length * 16,
                  });
                  await reloadBoard(activeBoardId);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Fehler');
                }
              })();
            }}
          >
            Textkarte
          </Button>
        ) : null}
      </div>

      <div
        className="relative h-[360px] overflow-hidden rounded-lg border border-border bg-muted/20"
        data-lorekeeper-canvas-surface
      >
        {nodes.map((n) => (
          <div
            key={n.id}
            className="absolute cursor-grab rounded-md border border-border bg-card p-2 shadow-sm active:cursor-grabbing"
            style={{ left: n.x, top: n.y, width: n.width, minHeight: n.height }}
            draggable
            onDragStart={() => setDragId(n.id)}
            onDragEnd={(e) => {
              if (!activeBoardId || dragId !== n.id) return;
              const host = (e.target as HTMLElement).offsetParent as HTMLElement | null;
              const rect = host?.getBoundingClientRect();
              if (!rect) return;
              const x = e.clientX - rect.left - n.width / 2;
              const y = e.clientY - rect.top - 20;
              void loreApi
                .upsertCanvasNode(sagaPublicId, activeBoardId, {
                  id: n.id,
                  kind: n.kind,
                  refId: n.refId,
                  title: n.title,
                  body: n.body,
                  x: Math.max(0, x),
                  y: Math.max(0, y),
                  width: n.width,
                  height: n.height,
                })
                .then(() => reloadBoard(activeBoardId))
                .catch((err) => toast.error(err instanceof Error ? err.message : 'Fehler'));
              setDragId(null);
            }}
          >
            <p className="text-sm font-medium">{n.title || n.kind}</p>
            <p className="text-xs text-muted-foreground whitespace-pre-wrap">{n.body}</p>
          </div>
        ))}
        {activeBoardId && nodes.length >= 2 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="absolute bottom-3 right-3 min-h-11"
            onClick={() => {
              void loreApi
                .createCanvasEdge(sagaPublicId, activeBoardId, {
                  fromNodeId: nodes[0]!.id,
                  toNodeId: nodes[1]!.id,
                  label: 'verbunden',
                })
                .then(() => reloadBoard(activeBoardId))
                .catch((err) => toast.error(err instanceof Error ? err.message : 'Fehler'));
            }}
          >
            Erste beiden verbinden
          </Button>
        ) : null}
        {edges.length > 0 ? (
          <p className="absolute left-3 bottom-3 text-xs text-muted-foreground">
            {edges.length} Verbindung(en)
          </p>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground md:hidden">
        Auf dem Smartphone: Karten über Buttons anlegen; Ziehen funktioniert am besten auf Tablet/Desktop.
      </p>
    </div>
  );
}
