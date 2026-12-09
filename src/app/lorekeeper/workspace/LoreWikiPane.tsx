/**
 * LoreWikiPane — Scriptony-style vault browser for lore articles.
 * Location: src/app/lorekeeper/workspace/LoreWikiPane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Cards,
  DownloadSimple,
  FileText,
  Folder,
  ListBullets,
  MagnifyingGlass,
  Plus,
  Table as TableIcon,
  TreeStructure,
  UploadSimple,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../shared/ui/table';
import type { LoreArticle, LoreCategory, LoreEntityType } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { toast } from 'sonner';
import { VaultEmpty, StatusChip, categoryIcon, IconWell, PanelHead } from './lore-visual';
import './lorekeeper-craft.css';

type WikiView = 'categories' | 'list' | 'table' | 'cards';

const VIEW_META: { id: WikiView; label: string; Icon: typeof ListBullets }[] = [
  { id: 'categories', label: 'Ordner', Icon: TreeStructure },
  { id: 'list', label: 'Liste', Icon: ListBullets },
  { id: 'table', label: 'Tabelle', Icon: TableIcon },
  { id: 'cards', label: 'Karten', Icon: Cards },
];

export function LoreWikiPane({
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
  const [view, setView] = useState<WikiView>('categories');
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<LoreArticle | null>(null);
  const [backlinks, setBacklinks] = useState<
    { id: string; sourceArticleId: string; sourceTitle: string; label: string }[]
  >([]);
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCategoryId, setDraftCategoryId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [vaultAdminOpen, setVaultAdminOpen] = useState(false);
  const showEditor = composing || !!selectedId;

  const reload = async () => {
    const rows = await loreApi.listArticles(sagaPublicId, {
      q: q || undefined,
      categoryId: categoryFilter || undefined,
    });
    setArticles(rows);
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await loreApi.listArticles(sagaPublicId, {
          categoryId: categoryFilter || undefined,
        });
        if (cancelled) return;
        setArticles(rows);
      } catch (err) {
        if (cancelled) return;
        toast.error(err instanceof Error ? err.message : 'Artikel konnten nicht geladen werden');
      }
    })();
    return () => {
      cancelled = true;
    };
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
    for (const cat of categories.filter((c) => !c.archived)) map.set(cat.id, []);
    map.set('__none__', []);
    for (const article of articles) {
      const key = article.categoryId && map.has(article.categoryId) ? article.categoryId : '__none__';
      map.get(key)!.push(article);
    }
    return map;
  }, [articles, categories]);

  const articleCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of articles) {
      if (!a.categoryId) continue;
      map.set(a.categoryId, (map.get(a.categoryId) ?? 0) + 1);
    }
    return map;
  }, [articles]);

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
    <div className="lore-vault" data-lorekeeper-wiki>
      <div className="lore-workstation" data-layout={showEditor ? 'wiki-edit' : 'wiki'}>
      <aside className="lore-rail flex min-h-0 flex-col gap-1 p-3">
        <PanelHead
          icon={TreeStructure}
          title="Vault"
          meta={`${categories.filter((c) => !c.archived).length} · ${articles.length}`}
        />

        <button
          type="button"
          className="lore-vault-item"
          data-active={!categoryFilter ? 'true' : 'false'}
          onClick={() => setCategoryFilter('')}
          title="Alle Artikel"
        >
          <IconWell icon={FileText} size={16} tone={!categoryFilter ? 'primary' : 'muted'} />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
            <span className="lore-vault-slash">/</span>Alle
          </span>
          <Badge
            variant="secondary"
            className={
              !categoryFilter
                ? 'shrink-0 border-0 bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary'
                : 'shrink-0 border-0 px-1.5 py-0.5 text-[10px] text-muted-foreground'
            }
          >
            {articles.length}
          </Badge>
        </button>

        {categories
          .filter((c) => !c.archived)
          .map((cat) => {
            const Icon = categoryIcon(cat.icon, cat.slug, cat.name);
            const count = articleCountByCategory.get(cat.id) ?? 0;
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className="lore-vault-item"
                data-active={active ? 'true' : 'false'}
                title={cat.description || cat.name}
                onClick={() => setCategoryFilter(cat.id)}
              >
                <IconWell icon={Icon} size={16} tone={active ? 'primary' : 'muted'} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  <span className="lore-vault-slash">/</span>
                  {cat.name}
                </span>
                <Badge
                  variant="secondary"
                  className={
                    active
                      ? 'shrink-0 border-0 bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary'
                      : 'shrink-0 border-0 px-1.5 py-0.5 text-[10px] text-muted-foreground'
                  }
                >
                  {count}
                </Badge>
              </button>
            );
          })}

        {isGm ? (
          <div className="mt-auto space-y-2 border-t border-border/60 pt-3">
            <Button
              type="button"
              variant="ghost"
              className="h-9 w-full justify-start px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-accent"
              onClick={() => setVaultAdminOpen((v) => !v)}
              aria-expanded={vaultAdminOpen}
            >
              {vaultAdminOpen ? 'Vault schließen' : 'Vault verwalten'}
            </Button>
            {vaultAdminOpen ? (
              <div className="space-y-2">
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
          </div>
        ) : null}
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="lore-toolbar">
          <div className="lore-toolbar-grow">
            <MagnifyingGlass
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void reload();
              }}
              placeholder="Volltextsuche…"
              className="min-h-11 pl-9"
            />
          </div>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>
            Suchen
          </Button>
          <Button
            type="button"
            className="min-h-11"
            onClick={() => {
              setSelectedId(null);
              setSelected(null);
              setDraftTitle('');
              setDraftBody('');
              setDraftCategoryId(categoryFilter);
              setComposing(true);
            }}
          >
            <Plus size={16} className="mr-1.5" aria-hidden />
            Neu
          </Button>
        </div>
        <Tabs value={view} onValueChange={(v) => setView(v as WikiView)}>
          <TabsList aria-label="Wiki-Ansicht" className="h-11 w-full max-w-md">
            {VIEW_META.map(({ id, label, Icon }) => (
              <TabsTrigger
                key={id}
                value={id}
                className="min-h-9 gap-1.5 px-2.5"
                data-lorekeeper-view={id}
              >
                <Icon size={16} weight="regular" aria-hidden />
                <span className="hidden sm:inline">{label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {articles.length === 0 ? (
          <VaultEmpty
            icon={FileText}
            title="Noch keine Artikel"
            hint="Lege den ersten Wikieintrag an — [[Wikilinks]] verbinden die Welt."
            actionLabel="Artikel starten"
            onAction={() => {
              setSelectedId(null);
              setDraftTitle('');
              setDraftBody('');
              setDraftCategoryId(categoryFilter);
              setComposing(true);
            }}
          />
        ) : null}

        {view === 'table' && articles.length > 0 ? (
          <div className="lore-note-card overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="min-w-[12rem]">Artikel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead className="text-right">Aktualisiert</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {articles.map((a) => {
                  const cat = categories.find((c) => c.id === a.categoryId);
                  const Icon = categoryIcon(cat?.icon, cat?.slug, cat?.name);
                  return (
                    <TableRow
                      key={a.id}
                      className="cursor-pointer"
                      data-state={selectedId === a.id ? 'selected' : undefined}
                      onClick={() => {
                        setComposing(false);
                        setSelectedId(a.id);
                      }}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <IconWell icon={Icon} size={16} />
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              <span className="lore-vault-slash">/</span>
                              {a.title}
                            </p>
                            {a.summary ? (
                              <p className="truncate text-xs text-muted-foreground">{a.summary}</p>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusChip status={a.status} />
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {a.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="secondary" className="font-normal">
                              #{tag}
                            </Badge>
                          ))}
                          {a.tags.length === 0 ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {new Date(a.updatedAt).toLocaleString('de-DE')}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}

        {(view === 'list' || view === 'cards') && articles.length > 0 ? (
          <ul className={view === 'cards' ? 'grid gap-3 sm:grid-cols-2' : 'space-y-2'}>
            {articles.map((a) => {
              const cat = categories.find((c) => c.id === a.categoryId);
              const Icon = categoryIcon(cat?.icon, cat?.slug, cat?.name);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    className="lore-note-card min-h-11 w-full p-3 text-left"
                    data-active={selectedId === a.id ? 'true' : 'false'}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData('application/x-sagatree-entity-kind', 'lore_article');
                      event.dataTransfer.setData('application/x-sagatree-entity-id', a.id);
                      event.dataTransfer.setData('application/x-sagatree-entity-label', a.title);
                    }}
                    onClick={() => {
                      setComposing(false);
                      setSelectedId(a.id);
                    }}
                  >
                    <div className="flex items-start gap-3">
                      <IconWell icon={Icon} size={18} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">
                            <span className="lore-vault-slash">/</span>
                            {a.title}
                          </span>
                          <StatusChip status={a.status} />
                        </span>
                        <span className="mt-1 block text-xs text-muted-foreground line-clamp-2">
                          {a.summary || a.bodyMarkdown || 'Leerer Artikel'}
                        </span>
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

        {view === 'categories' && articles.length > 0 ? (
          <div className="space-y-4">
            {[...grouped.entries()].map(([catId, rows]) => {
              if (rows.length === 0) return null;
              const cat = categories.find((c) => c.id === catId);
              const Icon = categoryIcon(cat?.icon, cat?.slug, cat?.name);
              return (
                <div key={catId} className="lore-note-card space-y-2 p-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <IconWell icon={cat ? Icon : Folder} size={16} tone="muted" />
                    <span>
                      <span className="lore-vault-slash">/</span>
                      {cat?.name ?? 'Ohne Kategorie'}
                    </span>
                    <Badge variant="secondary" className="ml-auto text-[10px] text-muted-foreground">
                      {rows.length}
                    </Badge>
                  </h3>
                  <ul className="space-y-1.5">
                    {rows.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="lore-vault-item"
                          data-active={selectedId === a.id ? 'true' : 'false'}
                          onClick={() => {
                            setComposing(false);
                            setSelectedId(a.id);
                          }}
                        >
                          <IconWell icon={FileText} tone="muted" size={14} />
                          <span className="truncate text-sm font-medium">
                            <span className="lore-vault-slash">/</span>
                            {a.title}
                          </span>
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

      {showEditor ? (
      <aside className="lore-rail space-y-3 p-3">
        <PanelHead
          icon={FileText}
          title={selected ? 'Artikel bearbeiten' : 'Neuer Artikel'}
          meta={
            selected
              ? `Aktualisiert ${new Date(selected.updatedAt).toLocaleString('de-DE')}`
              : 'Markdown + [[Wikilinks]]'
          }
        />
        <label className="lore-field">
          <span>Titel</span>
          <Input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Titel"
            className="min-h-11 text-base font-semibold"
          />
        </label>
        <label className="lore-field">
          <span>Kategorie</span>
          <select value={draftCategoryId} onChange={(e) => setDraftCategoryId(e.target.value)}>
            <option value="">—</option>
            {categories
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  /{c.name}
                </option>
              ))}
          </select>
        </label>
        <label className="lore-field">
          <span>Inhalt</span>
          <Textarea
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            placeholder="Inhalt (Markdown, [[Wikilinks]])"
            className="min-h-48 font-mono text-sm"
          />
        </label>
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
              setSelected(null);
              setComposing(false);
              setDraftTitle('');
              setDraftBody('');
            }}
          >
            Schließen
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
              <DownloadSimple size={16} className="mr-1.5" aria-hidden />
              Export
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
              <UploadSimple size={16} className="mr-1.5" aria-hidden />
              Import
            </Button>
          ) : null}
        </div>
        {backlinks.length > 0 ? (
          <div className="space-y-2 border-t border-border/70 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Backlinks
            </p>
            <ul className="space-y-1">
              {backlinks.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    className="lore-vault-item"
                    onClick={() => {
                      setComposing(false);
                      setSelectedId(b.sourceArticleId);
                    }}
                  >
                    <IconWell icon={FileText} tone="muted" size={14} />
                    <span className="truncate text-sm text-primary">
                      <span className="lore-vault-slash">/</span>
                      {b.sourceTitle}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
      ) : null}
      </div>
    </div>
  );
}
