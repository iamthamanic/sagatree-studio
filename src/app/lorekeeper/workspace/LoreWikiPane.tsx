/**
 * LoreWikiPane — saga wiki articles.
 * Location: src/app/lorekeeper/workspace/LoreWikiPane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarBlank,
  Cards,
  DownloadSimple,
  FileText,
  Folder,
  Image as ImageIcon,
  ListBullets,
  MagnifyingGlass,
  Plus,
  Table as TableIcon,
  Tag,
  Tray,
  UploadSimple,
  type IconProps,
} from '@phosphor-icons/react';
import type { ComponentType, DragEvent } from 'react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../../../shared/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '../../../shared/ui/select';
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
import { publishHostAsset } from '../../../infrastructure/host/host-library-http';
import { toast } from 'sonner';
import { categoryIcon } from './lore-visual';
import { LoreRichTextEditor, hostAssetUrl } from './LoreRichTextEditor';
import './lorekeeper-craft.css';

type WikiMode = 'browse' | 'write';
type BrowseView = 'list' | 'table' | 'cards';
type Icon = ComponentType<IconProps>;

const BROWSE_VIEWS: { id: BrowseView; label: string; Icon: Icon }[] = [
  { id: 'list', label: 'Liste', Icon: ListBullets },
  { id: 'table', label: 'Tabelle', Icon: TableIcon },
  { id: 'cards', label: 'Karten', Icon: Cards },
];

function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  if (!year || !month || !day) return isoDate;
  return `${Number(day)}.${Number(month)}.${year}`;
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
}

function wordCount(title: string, body: string): number {
  return `${title} ${stripHtml(body)}`.trim().split(/\s+/).filter(Boolean).length;
}

function articleText(article: LoreArticle): string {
  return [article.title, article.summary, article.bodyMarkdown, ...article.tags]
    .join(' ')
    .toLowerCase();
}

export function LoreWikiPane({
  sagaPublicId,
  categories,
  entityTypes,
  isGm,
  onEntityTypesChange,
}: {
  sagaPublicId: string;
  categories: LoreCategory[];
  entityTypes: LoreEntityType[];
  isGm: boolean;
  onCategoriesChange: (rows: LoreCategory[]) => void;
  onEntityTypesChange: (rows: LoreEntityType[]) => void;
}) {
  const [mode, setMode] = useState<WikiMode>('browse');
  const [returnMode, setReturnMode] = useState<WikiMode>('browse');
  const [view, setView] = useState<BrowseView>('list');
  const [typeFilter, setTypeFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCategoryId, setDraftCategoryId] = useState('');
  const [draftTypeId, setDraftTypeId] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftCoverAssetId, setDraftCoverAssetId] = useState<string | null>(null);
  const [newTypeName, setNewTypeName] = useState('');
  const [busy, setBusy] = useState(false);
  const [backlinks, setBacklinks] = useState<
    { id: string; sourceArticleId: string; sourceTitle: string; label: string }[]
  >([]);

  const liveCategories = categories.filter((c) => !c.archived);
  const liveTypes = entityTypes.filter((t) => !t.archived);

  const reload = async () => {
    const rows = await loreApi.listArticles(sagaPublicId);
    setArticles(rows);
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const adopted = await loreApi.adoptNotesAsUnsortedArticles(sagaPublicId);
        const rows = await loreApi.listArticles(sagaPublicId);
        if (cancelled) return;
        setArticles(rows);
        if (adopted > 0) {
          toast.success(
            adopted === 1
              ? 'Eine Notiz liegt jetzt unter Unsortiert.'
              : `${adopted} Notizen liegen jetzt unter Unsortiert.`,
          );
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : 'Artikel konnten nicht geladen werden');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId]);

  useEffect(() => {
    if (!selectedId || mode !== 'write') {
      setBacklinks([]);
      return;
    }
    void loreApi
      .getArticle(sagaPublicId, selectedId)
      .then((res) => {
        setDraftTitle(res.item.title);
        setDraftBody(res.item.bodyMarkdown);
        setDraftCategoryId(res.item.categoryId ?? '');
        setDraftTypeId(res.item.entityTypeId ?? '');
        setDraftTags(res.item.tags.join(', '));
        setDraftCoverAssetId(res.item.coverAssetId);
        setBacklinks(res.backlinks);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Artikel nicht geladen'));
  }, [sagaPublicId, selectedId, mode]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const article of articles) {
      for (const tag of article.tags) set.add(tag);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'de'));
  }, [articles]);

  const visible = useMemo(() => {
    const query = q.trim().toLowerCase();
    const rows = articles.filter((article) => {
      if (categoryFilter === 'unsorted' && article.categoryId) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'unsorted' && article.categoryId !== categoryFilter) {
        return false;
      }
      if (typeFilter !== 'all' && article.entityTypeId !== typeFilter) return false;
      if (tagFilter !== 'all' && !article.tags.includes(tagFilter)) return false;
      if (dateFrom || dateTo) {
        const day = article.updatedAt.slice(0, 10);
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
      }
      if (query && !articleText(article).includes(query)) return false;
      return true;
    });
    rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return rows;
  }, [articles, categoryFilter, typeFilter, tagFilter, dateFrom, dateTo, q]);

  const openWrite = (seed?: { title?: string; body?: string; categoryId?: string }) => {
    setReturnMode(mode === 'write' ? returnMode : mode);
    setSelectedId(null);
    setDraftTitle(seed?.title ?? '');
    setDraftBody(seed?.body ?? '');
    setDraftCategoryId(seed?.categoryId ?? '');
    setDraftTypeId('');
    setDraftTags('');
    setDraftCoverAssetId(null);
    setBacklinks([]);
    setMode('write');
  };

  const openArticle = (article: LoreArticle) => {
    setReturnMode(mode === 'write' ? returnMode : mode);
    setSelectedId(article.id);
    setDraftTitle(article.title);
    setDraftBody(article.bodyMarkdown);
    setDraftCategoryId(article.categoryId ?? '');
    setDraftTypeId(article.entityTypeId ?? '');
    setDraftTags(article.tags.join(', '));
    setDraftCoverAssetId(article.coverAssetId);
    setMode('write');
  };

  const leaveWrite = () => {
    setMode(returnMode);
    setSelectedId(null);
  };

  const saveArticle = async () => {
    const title = draftTitle.trim() || draftBody.trim().split('\n')[0]?.slice(0, 80) || 'Unbenannter Artikel';
    const tags = draftTags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    const payload = {
      title,
      bodyMarkdown: draftBody,
      categoryId: draftCategoryId || null,
      entityTypeId: draftTypeId || null,
      coverAssetId: draftCoverAssetId,
      tags,
    };
    setBusy(true);
    try {
      if (selectedId) {
        await loreApi.updateArticle(sagaPublicId, selectedId, payload);
        toast.success('Gespeichert');
      } else {
        const item = await loreApi.createArticle(sagaPublicId, {
          ...payload,
          status: 'draft',
          visibility: 'party',
        });
        setSelectedId(item.id);
        toast.success('Artikel erstellt');
      }
      setDraftTitle(title);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  const selectedCategory = liveCategories.find((cat) => cat.id === categoryFilter);
  const CategoryTriggerIcon =
    categoryFilter === 'unsorted' ? Tray : selectedCategory
      ? categoryIcon(selectedCategory.icon, selectedCategory.slug, selectedCategory.name)
      : Folder;
  const dateLabel =
    dateFrom && dateTo
      ? `${formatDay(dateFrom)} – ${formatDay(dateTo)}`
      : dateFrom
        ? `ab ${formatDay(dateFrom)}`
        : dateTo
          ? `bis ${formatDay(dateTo)}`
          : 'Datum';

  const dragArticle = (event: DragEvent, article: LoreArticle) => {
    event.dataTransfer.setData('application/x-sagatree-entity-kind', 'lore_article');
    event.dataTransfer.setData('application/x-sagatree-entity-id', article.id);
    event.dataTransfer.setData('application/x-sagatree-entity-label', article.title);
  };

  return (
    <div className="lore-vault" data-lorekeeper-wiki>
      <div className="lore-knowledge">
        <div className="lore-knowledge-main">
          {mode === 'browse' ? (
            <div className="lore-wiki-toolbar mb-4">
              <div className="flex gap-1" role="group" aria-label="Darstellung">
                {BROWSE_VIEWS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className="lore-vault-item lore-view-toggle"
                    data-active={view === id ? 'true' : 'false'}
                    aria-pressed={view === id}
                    aria-label={label}
                    onClick={() => setView(id)}
                  >
                    <Icon size={16} aria-hidden />
                  </button>
                ))}
              </div>
              <div className="lore-toolbar-grow">
                <MagnifyingGlass
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={q}
                  onChange={(event) => setQ(event.target.value)}
                  placeholder="Suchen …"
                  aria-label="Artikel durchsuchen"
                  className="min-h-11 pl-9"
                />
              </div>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger
                  className="min-w-0"
                  aria-label="Kategorie filtern"
                  data-active={categoryFilter !== 'all' ? 'true' : 'false'}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                    <CategoryTriggerIcon size={16} className="shrink-0" aria-hidden />
                    <span className="truncate">
                      {categoryFilter === 'all'
                        ? 'Kategorie'
                        : categoryFilter === 'unsorted'
                          ? 'Unsortiert'
                          : selectedCategory?.name ?? 'Kategorie'}
                    </span>
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    <span className="flex items-center gap-2">
                      <Folder size={16} aria-hidden />
                      Alle Kategorien
                    </span>
                  </SelectItem>
                  <SelectItem value="unsorted">
                    <span className="flex items-center gap-2">
                      <Tray size={16} aria-hidden />
                      Unsortiert
                    </span>
                  </SelectItem>
                  {liveCategories.map((cat) => {
                    const Icon = categoryIcon(cat.icon, cat.slug, cat.name);
                    return (
                      <SelectItem key={cat.id} value={cat.id}>
                        <span className="flex items-center gap-2">
                          <Icon size={16} aria-hidden />
                          {cat.name}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {liveTypes.length > 0 ? (
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger
                    className="min-w-0"
                    aria-label="Typ filtern"
                    data-active={typeFilter !== 'all' ? 'true' : 'false'}
                  >
                    <span className="min-w-0 flex-1 truncate text-left">
                      {typeFilter === 'all'
                        ? 'Typ'
                        : liveTypes.find((type) => type.id === typeFilter)?.name ?? 'Typ'}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle Typen</SelectItem>
                    {liveTypes.map((type) => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Select value={tagFilter} onValueChange={setTagFilter}>
                <SelectTrigger
                  className="min-w-0"
                  aria-label="Schlagwort filtern"
                  data-active={tagFilter !== 'all' ? 'true' : 'false'}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                    <Tag size={16} className="shrink-0" aria-hidden />
                    <span className="truncate">{tagFilter === 'all' ? 'Schlagwort' : tagFilter}</span>
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    <span className="flex items-center gap-2">
                      <Tag size={16} aria-hidden />
                      Alle Schlagwörter
                    </span>
                  </SelectItem>
                  {tags.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      <span className="flex items-center gap-2">
                        <Tag size={16} aria-hidden />
                        {tag}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="lore-wiki-date"
                    aria-label="Datum filtern"
                    data-active={dateFrom || dateTo ? 'true' : 'false'}
                  >
                    <CalendarBlank size={16} className="shrink-0" aria-hidden />
                    <span className="truncate">{dateLabel}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-3">
                  <label className="lore-field">
                    <span>Von</span>
                    <Input
                      type="date"
                      value={dateFrom}
                      max={dateTo || undefined}
                      onChange={(event) => setDateFrom(event.target.value)}
                      aria-label="Bearbeitet von"
                      className="min-h-11"
                    />
                  </label>
                  <label className="lore-field">
                    <span>Bis</span>
                    <Input
                      type="date"
                      value={dateTo}
                      min={dateFrom || undefined}
                      onChange={(event) => setDateTo(event.target.value)}
                      aria-label="Bearbeitet bis"
                      className="min-h-11"
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full"
                    onClick={() => {
                      setDateFrom('');
                      setDateTo('');
                    }}
                  >
                    Zurücksetzen
                  </Button>
                </PopoverContent>
              </Popover>
              <Button type="button" className="min-h-11 whitespace-nowrap" onClick={() => openWrite()}>
                <Plus size={16} className="mr-1.5" aria-hidden />
                Neuer Artikel
              </Button>
            </div>
          ) : null}

          {mode === 'browse' ? (
            <Browse
              rows={visible}
              view={view}
              filtered={Boolean(
                q.trim() || categoryFilter !== 'all' || typeFilter !== 'all' || tagFilter !== 'all' || dateFrom || dateTo,
              )}
              categories={liveCategories}
              onClear={() => {
                setQ('');
                setCategoryFilter('all');
                setTypeFilter('all');
                setTagFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
              onOpen={openArticle}
              onCreate={() => openWrite()}
              onDragArticle={dragArticle}
            />
          ) : null}

          {mode === 'write' ? (
            <Writer
              isNew={!selectedId}
              title={draftTitle}
              body={draftBody}
              categoryId={draftCategoryId}
              typeId={draftTypeId}
              tags={draftTags}
              coverAssetId={draftCoverAssetId}
              categories={liveCategories}
              types={liveTypes}
              busy={busy}
              isGm={isGm}
              backlinks={backlinks}
              newTypeName={newTypeName}
              onTitle={setDraftTitle}
              onBody={setDraftBody}
              onCategory={setDraftCategoryId}
              onType={setDraftTypeId}
              onTags={setDraftTags}
              onCoverAssetId={setDraftCoverAssetId}
              onNewTypeName={setNewTypeName}
              onCreateType={() => {
                const name = newTypeName.trim();
                if (!name) return;
                setBusy(true);
                void loreApi
                  .createEntityType(sagaPublicId, {
                    name,
                    categoryId: draftCategoryId || null,
                    fields: [{ id: 'field-summary', label: 'Kurzbeschreibung', type: 'long_text' }],
                  })
                  .then((item) => {
                    onEntityTypesChange([...entityTypes, item]);
                    setDraftTypeId(item.id);
                    setNewTypeName('');
                    toast.success('Typ angelegt');
                  })
                  .catch((err) => toast.error(err instanceof Error ? err.message : 'Typ konnte nicht angelegt werden'))
                  .finally(() => setBusy(false));
              }}
              onSave={() => void saveArticle()}
              onClose={leaveWrite}
              onOpenBacklink={openArticle}
              articles={articles}
              onExport={
                selectedId
                  ? () => {
                      window.open(
                        loreApi.articleExportUrl(sagaPublicId, selectedId),
                        '_blank',
                        'noopener,noreferrer',
                      );
                    }
                  : undefined
              }
              onImport={
                isGm
                  ? () => {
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
                    }
                  : undefined
              }
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Browse({
  rows,
  view,
  filtered,
  categories,
  onClear,
  onOpen,
  onCreate,
  onDragArticle,
}: {
  rows: LoreArticle[];
  view: BrowseView;
  filtered: boolean;
  categories: LoreCategory[];
  onClear: () => void;
  onOpen: (article: LoreArticle) => void;
  onCreate: () => void;
  onDragArticle: (event: DragEvent, article: LoreArticle) => void;
}) {
  return (
    <section>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{rows.length} Artikel</span>
        {filtered ? (
          <button type="button" className="hover:text-accent" onClick={onClear}>
            Filter zurücksetzen
          </button>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-border px-4 py-8 text-center">
          <p className="font-semibold">{filtered ? 'Keine passenden Artikel' : 'Noch keine Artikel'}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {filtered
              ? 'Andere Filter oder die Suche zurücksetzen.'
              : 'Hier erscheinen Artikel, sobald du sie schreibst.'}
          </p>
          <Button type="button" className="mt-4 min-h-11" onClick={filtered ? onClear : onCreate}>
            {filtered ? 'Filter zurücksetzen' : 'Artikel schreiben'}
          </Button>
        </div>
      ) : (
        <div key={view} className="lore-pane-enter">
          {view === 'table' ? (
            <div className="mt-3 overflow-hidden rounded-lg border border-border bg-card">
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-9 w-[52%] px-3 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                      Artikel
                    </TableHead>
                    <TableHead className="h-9 w-[24%] px-3 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                      Thema
                    </TableHead>
                    <TableHead className="h-9 w-[24%] px-3 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                      Schlagwörter
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="lore-index-enter">
                  {rows.map((article) => {
                    const category = categories.find((c) => c.id === article.categoryId);
                    const Icon = category ? categoryIcon(category.icon, category.slug, category.name) : FileText;
                    return (
                      <TableRow
                        key={article.id}
                        tabIndex={0}
                        className="lore-wiki-table-row hover:bg-transparent"
                        onClick={() => onOpen(article)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onOpen(article);
                          }
                        }}
                      >
                        <TableCell className="overflow-hidden">
                          <span className="flex min-w-0 items-center gap-3">
                            <span className="lore-icon-well shrink-0" data-tone="muted">
                              <Icon size={16} aria-hidden />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{article.title || 'Unbenannter Artikel'}</span>
                              <span className="block truncate text-xs text-muted-foreground">{articleExcerpt(article)}</span>
                            </span>
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="lore-article-pill">{category?.name ?? 'Unsortiert'}</span>
                        </TableCell>
                        <TableCell>
                          {article.tags.length > 0 ? (
                            <span className="flex flex-wrap gap-1">
                              {article.tags.map((tag) => (
                                <span key={tag} className="lore-article-pill">
                                  {tag}
                                </span>
                              ))}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <ul
              className={
                view === 'cards'
                  ? 'lore-topic-grid lore-index-enter mt-3'
                  : 'lore-index-enter mt-3 overflow-hidden rounded-lg border border-border bg-card'
              }
            >
              {rows.map((article) => (
                <li
                  key={article.id}
                  className={view === 'cards' ? 'rounded-lg border border-border bg-card' : 'border-b border-border last:border-b-0'}
                >
                  <ArticleRow
                    article={article}
                    categories={categories}
                    layout={view === 'cards' ? 'card' : 'list'}
                    onOpen={onOpen}
                    onDrag={onDragArticle}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function articleExcerpt(article: LoreArticle): string {
  const raw = stripHtml(article.summary || article.bodyMarkdown || '')
    .replace(/\s+/g, ' ')
    .trim();
  return raw || 'Noch keine Beschreibung';
}

function ArticleRow({
  article,
  categories,
  layout,
  onOpen,
  onDrag,
}: {
  article: LoreArticle;
  categories: LoreCategory[];
  layout: 'list' | 'card';
  onOpen: (article: LoreArticle) => void;
  onDrag: (event: DragEvent, article: LoreArticle) => void;
}) {
  const category = categories.find((c) => c.id === article.categoryId);
  const Icon = category ? categoryIcon(category.icon, category.slug, category.name) : FileText;
  const coverUrl = article.coverAssetId ? hostAssetUrl(article.coverAssetId) : null;
  return (
    <button
      type="button"
      draggable
      onDragStart={(event) => onDrag(event, article)}
      onClick={() => onOpen(article)}
      className="lore-article-row"
      data-layout={layout}
    >
      {coverUrl ? (
        <img src={coverUrl} alt="" className="lore-article-thumb" />
      ) : (
        <span className="lore-icon-well" data-tone="muted">
          <Icon size={18} aria-hidden />
        </span>
      )}
      <span className="lore-article-copy">
        <span className="lore-article-title">{article.title || 'Unbenannter Artikel'}</span>
        <span className="lore-article-kicker">
          <span>{category?.name ?? 'Unsortiert'}</span>
          {article.tags[0] ? (
            <>
              <span aria-hidden>·</span>
              <span>{article.tags[0]}</span>
            </>
          ) : null}
        </span>
        <span className="lore-article-excerpt">{articleExcerpt(article)}</span>
      </span>
    </button>
  );
}

function Writer({
  isNew,
  title,
  body,
  categoryId,
  typeId,
  tags,
  coverAssetId,
  categories,
  types,
  busy,
  isGm,
  backlinks,
  articles,
  newTypeName,
  onTitle,
  onBody,
  onCategory,
  onType,
  onTags,
  onCoverAssetId,
  onNewTypeName,
  onCreateType,
  onSave,
  onClose,
  onOpenBacklink,
  onExport,
  onImport,
}: {
  isNew: boolean;
  title: string;
  body: string;
  categoryId: string;
  typeId: string;
  tags: string;
  coverAssetId: string | null;
  categories: LoreCategory[];
  types: LoreEntityType[];
  busy: boolean;
  isGm: boolean;
  backlinks: { id: string; sourceArticleId: string; sourceTitle: string }[];
  articles: LoreArticle[];
  newTypeName: string;
  onTitle: (value: string) => void;
  onBody: (value: string) => void;
  onCategory: (value: string) => void;
  onType: (value: string) => void;
  onTags: (value: string) => void;
  onCoverAssetId: (value: string | null) => void;
  onNewTypeName: (value: string) => void;
  onCreateType: () => void;
  onSave: () => void;
  onClose: () => void;
  onOpenBacklink: (article: LoreArticle) => void;
  onExport?: () => void;
  onImport?: () => void;
}) {
  const topic = categories.find((c) => c.id === categoryId);
  const TopicIcon = topic ? categoryIcon(topic.icon, topic.slug, topic.name) : Folder;
  const coverUrl = coverAssetId ? hostAssetUrl(coverAssetId) : null;
  return (
    <section className="lore-pane-enter lore-doc mx-auto grid w-full max-w-5xl gap-4">
      <article className="lore-doc-sheet">
        <header className="lore-doc-bar">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
              {isNew ? 'Neuer Artikel' : 'Artikel'}
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <TopicIcon size={16} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate">{topic?.name ?? 'Unsortiert'}</span>
              <span aria-hidden>·</span>
              <span>{wordCount(title, body)} Wörter</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
              Zurück
            </Button>
            <Button type="button" className="min-h-11" disabled={busy} onClick={onSave}>
              Speichern
            </Button>
          </div>
        </header>

        <div className="lore-doc-block">
          <label className="sr-only" htmlFor="wiki-title">
            Titel
          </label>
          <Input
            id="wiki-title"
            value={title}
            onChange={(event) => onTitle(event.target.value)}
            placeholder="Name des Artikels"
            className="lore-doc-title focus-visible:ring-0"
          />
        </div>

        <div className="lore-doc-block lore-doc-block--body">
          <div className="flex items-end justify-between gap-3">
            <label className="lore-doc-label">Text</label>
            <p className="pb-0.5 text-xs text-muted-foreground">[[Name]] verlinkt einen Artikel</p>
          </div>
          <LoreRichTextEditor
            value={body}
            onChange={onBody}
            placeholder="Was weißt du darüber?"
            ariaLabel="Artikeltext"
          />
        </div>

        {(onExport || onImport) && (
          <footer className="lore-doc-foot">
            {onExport ? (
              <button type="button" className="inline-flex items-center hover:text-accent" onClick={onExport}>
                <DownloadSimple size={14} className="mr-1" aria-hidden />
                Export
              </button>
            ) : null}
            {onImport ? (
              <button type="button" className="inline-flex items-center hover:text-accent" onClick={onImport}>
                <UploadSimple size={14} className="mr-1" aria-hidden />
                Import
              </button>
            ) : null}
          </footer>
        )}
      </article>

      <aside className="space-y-3">
        <div className="lore-doc-side">
          <p className="text-sm font-semibold">Vorschaubild</p>
          <p className="mt-1 text-xs text-muted-foreground">Thumbnail für Listen und Karten.</p>
          <div className="mt-3">
            {coverUrl ? (
              <img src={coverUrl} alt="" className="lore-cover-preview" />
            ) : (
              <div className="lore-cover-empty">
                <ImageIcon size={22} aria-hidden />
                <span>Kein Bild</span>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => document.getElementById('wiki-cover-file')?.click()}
              >
                Bild wählen
              </Button>
              <input
                id="wiki-cover-file"
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  void (async () => {
                    try {
                      const published = await publishHostAsset(file);
                      onCoverAssetId(published.assetId);
                      toast.success('Vorschaubild gesetzt');
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Upload fehlgeschlagen');
                    }
                  })();
                }}
              />
              {coverAssetId ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  onClick={() => onCoverAssetId(null)}
                >
                  Entfernen
                </Button>
              ) : null}
            </div>
          </div>
        </div>
        <div className="lore-doc-side">
          <p className="text-sm font-semibold">Einordnung</p>
          <p className="mt-1 text-xs text-muted-foreground">Optional. Später zuordnen geht jederzeit.</p>
          <div className="mt-4 space-y-3">
            <div className="lore-field">
              <span>Thema</span>
              <Select value={categoryId || 'none'} onValueChange={(value) => onCategory(value === 'none' ? '' : value)}>
                <SelectTrigger aria-label="Thema" className="!bg-background shadow-none dark:!bg-background">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                    <TopicIcon size={16} className="shrink-0" aria-hidden />
                    <span className="truncate">{topic?.name ?? 'Nicht zugeordnet'}</span>
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nicht zugeordnet</SelectItem>
                  {categories.map((cat) => {
                    const Icon = categoryIcon(cat.icon, cat.slug, cat.name);
                    return (
                      <SelectItem key={cat.id} value={cat.id}>
                        <span className="flex items-center gap-2">
                          <Icon size={16} aria-hidden />
                          {cat.name}
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            {types.length > 0 ? (
              <div className="lore-field">
                <span>Typ</span>
                <Select value={typeId || 'none'} onValueChange={(value) => onType(value === 'none' ? '' : value)}>
                  <SelectTrigger aria-label="Typ" className="!bg-background shadow-none dark:!bg-background">
                    <span className="truncate">
                      {typeId ? types.find((type) => type.id === typeId)?.name ?? 'Typ' : 'Freier Artikel'}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Freier Artikel</SelectItem>
                    {types.map((type) => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <label className="lore-field" htmlFor="wiki-tags">
              <span>Schlagwörter</span>
              <Input
                id="wiki-tags"
                value={tags}
                onChange={(event) => onTags(event.target.value)}
                placeholder="Handel, Küste"
                className="min-h-11 !bg-background shadow-none dark:!bg-background"
              />
            </label>
            {isGm ? (
              <form
                className="space-y-2 border-t border-border pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  onCreateType();
                }}
              >
                <Input
                  value={newTypeName}
                  onChange={(event) => onNewTypeName(event.target.value)}
                  placeholder="Neuer Typ"
                  aria-label="Neuer Typ"
                  className="min-h-11 !bg-background shadow-none dark:!bg-background"
                />
                <Button type="submit" variant="outline" className="min-h-11 w-full" disabled={!newTypeName.trim() || busy}>
                  Typ anlegen
                </Button>
              </form>
            ) : null}
          </div>
        </div>
        {backlinks.length > 0 ? (
          <div className="lore-doc-side">
            <p className="text-sm font-semibold">Verlinkt von</p>
            <ul className="mt-3 space-y-1">
              {backlinks.map((link) => (
                <li key={link.id}>
                  <button
                    type="button"
                    className="w-full truncate rounded-md px-2 py-2 text-left text-sm hover:bg-accent/10 hover:text-accent"
                    onClick={() => {
                      const article = articles.find((row) => row.id === link.sourceArticleId);
                      if (article) onOpenBacklink(article);
                    }}
                  >
                    {link.sourceTitle}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
    </section>
  );
}
