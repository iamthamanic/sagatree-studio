/**
 * LoreWikiPane — calm 2-column vault browser + Radix create modal (zero native <select>).
 * Location: src/app/lorekeeper/workspace/LoreWikiPane.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  At,
  Cards,
  DownloadSimple,
  Eye,
  FileText,
  ListBullets,
  MagnifyingGlass,
  MapPin,
  Plus,
  Scroll,
  Table as TableIcon,
  TreeStructure,
  UploadSimple,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../shared/ui/table';
import type {
  LoreArticle,
  LoreCategory,
  LoreEntityType,
  LoreMentionCandidate,
  LoreResolvedMention,
  LoreSagaMember,
} from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import {
  IconWell,
  PanelHead,
  StatusChip,
  VaultEmpty,
  VisibilityChip,
  categoryIcon,
} from './lore-visual';
import { LoreArticleRelationsCard } from './LoreArticleRelationsCard';
import { LoreArticleCreateModal } from './LoreArticleCreateModal';
import './lorekeeper-craft.css';

type WikiView = 'list' | 'cards' | 'table';
const NONE_CAT = '__none__';

export function LoreWikiPane({
  sagaPublicId,
  categories,
  entityTypes,
  isGm,
  members = [],
  onCategoriesChange,
  onEntityTypesChange,
}: {
  sagaPublicId: string;
  categories: LoreCategory[];
  entityTypes: LoreEntityType[];
  isGm: boolean;
  members?: readonly LoreSagaMember[];
  onCategoriesChange: (rows: LoreCategory[]) => void;
  onEntityTypesChange: (rows: LoreEntityType[]) => void;
}) {
  const { locale, t } = useLocale();
  const dateLocale = locale === 'en' ? 'en-US' : 'de-DE';
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [view, setView] = useState<WikiView>('list');
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<LoreArticle | null>(null);
  const [backlinks, setBacklinks] = useState<
    { id: string; sourceArticleId: string; sourceTitle: string; label: string }[]
  >([]);
  const [mentions, setMentions] = useState<LoreResolvedMention[]>([]);
  const [mentionCandidates, setMentionCandidates] = useState<LoreMentionCandidate[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCategoryId, setDraftCategoryId] = useState('');
  const [draftVisibility, setDraftVisibility] = useState<'party' | 'gm_only' | 'selected_players' | 'private'>('party');
  const [draftVisibleToUserIds, setDraftVisibleToUserIds] = useState<string[]>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [vaultAdminOpen, setVaultAdminOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeCategories = useMemo(() => categories.filter((c) => !c.archived), [categories]);

  const visibilityLabels = useMemo(
    () => ({
      gmOnly: t('common.lore.visibility.gmOnly'),
      selectedPlayers: t('common.lore.visibility.selectedPlayers'),
      private: t('common.lore.visibility.private'),
      party: t('common.lore.visibility.party'),
    }),
    [t],
  );

  const reload = async () => {
    const rows = await loreApi.listArticles(sagaPublicId, {
      q: q || undefined,
      categoryId: categoryFilter || undefined,
    });
    setArticles(rows);
  };

  useEffect(() => {
    let cancelled = false;
    void loreApi
      .listMentionCandidates(sagaPublicId)
      .then((rows) => { if (!cancelled) setMentionCandidates(rows); })
      .catch(() => { if (!cancelled) setMentionCandidates([]); });
    return () => { cancelled = true; };
  }, [sagaPublicId, articles]);

  useEffect(() => {
    let cancelled = false;
    void loreApi
      .listArticles(sagaPublicId, { categoryId: categoryFilter || undefined })
      .then((rows) => { if (!cancelled) setArticles(rows); })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : t('workspace.lore.wiki.loadError'));
      });
    return () => { cancelled = true; };
  }, [sagaPublicId, categoryFilter, t]);

  useEffect(() => {
    if (!selectedId) {
      setSelected(null);
      setBacklinks([]);
      setMentions([]);
      return;
    }
    let cancelled = false;
    void loreApi
      .getArticle(sagaPublicId, selectedId)
      .then((res) => {
        if (cancelled) return;
        setSelected(res.item);
        setBacklinks(res.backlinks);
        setMentions(res.mentions ?? []);
        setDraftTitle(res.item.title);
        setDraftSummary(res.item.summary ?? '');
        setDraftBody(res.item.bodyMarkdown);
        setDraftCategoryId(res.item.categoryId ?? '');
        const vis = res.item.visibility;
        setDraftVisibility(
          vis === 'gm' || vis === 'gm_only'
            ? 'gm_only'
            : vis === 'selected_players'
              ? 'selected_players'
              : vis === 'private'
                ? 'private'
                : 'party',
        );
        setDraftVisibleToUserIds([...(res.item.visibleToUserIds ?? [])]);
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : t('workspace.lore.wiki.articleLoadError'));
      });
    return () => { cancelled = true; };
  }, [sagaPublicId, selectedId, t]);

  const countByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of articles) {
      if (a.categoryId) map.set(a.categoryId, (map.get(a.categoryId) ?? 0) + 1);
    }
    return map;
  }, [articles]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const needle = mentionQuery.trim().toLowerCase();
    return mentionCandidates.filter((c) => !needle || c.label.toLowerCase().includes(needle)).slice(0, 6);
  }, [mentionCandidates, mentionQuery]);

  const handleBodyChange = (nextValue: string, caret: number) => {
    setDraftBody(nextValue);
    const match = nextValue.slice(0, caret).match(/(?:^|[\s([>])@([^\s@[\]\n]{0,40})$/);
    if (match) {
      setMentionQuery(match[1] ?? '');
      setMentionRange({ start: caret - (match[1]?.length ?? 0) - 1, end: caret });
    } else {
      setMentionQuery(null);
      setMentionRange(null);
    }
  };

  const insertMention = (candidate: LoreMentionCandidate) => {
    if (!mentionRange) return;
    setDraftBody(draftBody.slice(0, mentionRange.start) + `@[${candidate.label}] ` + draftBody.slice(mentionRange.end));
    setMentionQuery(null);
    setMentionRange(null);
    requestAnimationFrame(() => bodyRef.current?.focus());
  };

  const saveArticle = async () => {
    if (!selectedId || selected?.id !== selectedId || !draftTitle.trim()) return;
    const savingId = selectedId;
    setBusy(true);
    try {
      const item = await loreApi.updateArticle(sagaPublicId, savingId, {
        title: draftTitle.trim(),
        summary: draftSummary.trim(),
        bodyMarkdown: draftBody,
        categoryId: draftCategoryId || null,
        ...(isGm
          ? {
              visibility: draftVisibility,
              visibleToUserIds: draftVisibility === 'selected_players' ? draftVisibleToUserIds : [],
            }
          : {}),
      });
      const fresh = await loreApi.getArticle(sagaPublicId, savingId);
      if (selectedId === savingId) {
        setSelected(item);
        setMentions(fresh.mentions ?? []);
        setBacklinks(fresh.backlinks ?? []);
      }
      toast.success(t('workspace.lore.wiki.savedToast'));
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.wiki.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const revealToParty = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const item = await loreApi.revealArticle(sagaPublicId, selectedId, { visibility: 'party' });
      setSelected(item);
      setDraftVisibility('party');
      setDraftVisibleToUserIds([]);
      toast.success(t('common.lore.visibility.revealed'));
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.actions.error'));
    } finally {
      setBusy(false);
    }
  };

  const importCurrent = async () => {
    try {
      const heading = (draftTitle.trim() || 'Import').replace(/[\r\n]+/g, ' ');
      const md = `---\ntitle: ${JSON.stringify(heading)}\n---\n\n# ${heading}\n\n${draftBody}`;
      const preview = await loreApi.previewMarkdownImport(sagaPublicId, md);
      if (preview.preview.action === 'skip-conflict') {
        toast.error(t('workspace.lore.wiki.importConflict', { id: preview.preview.conflictId ?? '' }));
        return;
      }
      await loreApi.commitMarkdownImport(sagaPublicId, md);
      toast.success(t('workspace.lore.wiki.importDone'));
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.wiki.importFailed'));
    }
  };

  return (
    <div className="lore-vault" data-lorekeeper-wiki>
      <div className="lore-workstation" data-layout="wiki-two-col">
        <section className="lore-rail min-w-0 space-y-3 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <IconWell icon={TreeStructure} size={18} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{t('workspace.lore.wiki.vaultTitle')}</p>
                <p className="text-xs text-muted-foreground">{activeCategories.length} · {articles.length}</p>
              </div>
            </div>
            <Button type="button" className="min-h-11 gap-1.5" data-testid="lore-new-article-btn" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden />
              {t('workspace.lore.wiki.newArticle')}
            </Button>
          </div>

          <div className="lore-toolbar">
            <div className="lore-toolbar-grow">
              <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input aria-label={t('workspace.lore.wiki.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void reload(); }} placeholder={t('workspace.lore.wiki.searchPlaceholder')} className="min-h-11 pl-9" />
            </div>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>
              {t('workspace.lore.common.search')}
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('workspace.lore.wiki.categoryLabel')}>
            <button type="button" className="lore-filter-chip" aria-pressed={!categoryFilter} data-active={!categoryFilter ? 'true' : 'false'} title={t('workspace.lore.wiki.allCategoriesTitle')} onClick={() => setCategoryFilter('')}>
              <FileText size={13} aria-hidden />
              <span>{t('workspace.lore.wiki.allCategories')}</span>
              <span className="tabular-nums opacity-75">{articles.length}</span>
            </button>
            {activeCategories.map((cat) => {
              const Icon = categoryIcon(cat.icon, cat.slug, cat.name);
              return (
                <button key={cat.id} type="button" className="lore-filter-chip" aria-pressed={categoryFilter === cat.id} data-active={categoryFilter === cat.id ? 'true' : 'false'} onClick={() => setCategoryFilter(cat.id)}>
                  <Icon size={13} aria-hidden />
                  <span className="truncate max-w-[9rem]">{cat.name}</span>
                  <span className="tabular-nums opacity-75">{countByCat.get(cat.id) ?? 0}</span>
                </button>
              );
            })}
          </div>

          <Tabs value={view} onValueChange={(v) => setView(v as WikiView)}>
            <TabsList aria-label={t('workspace.lore.wiki.viewAria')} className="h-11 w-full">
              <TabsTrigger value="list" className="min-h-9 flex-1 gap-1.5 px-2" data-lorekeeper-view="list"><ListBullets size={15} aria-hidden /><span>{t('workspace.lore.wiki.viewList')}</span></TabsTrigger>
              <TabsTrigger value="cards" className="min-h-9 flex-1 gap-1.5 px-2" data-lorekeeper-view="cards"><Cards size={15} aria-hidden /><span>{t('workspace.lore.wiki.viewCards')}</span></TabsTrigger>
              <TabsTrigger value="table" className="min-h-9 flex-1 gap-1.5 px-2" data-lorekeeper-view="table"><TableIcon size={15} aria-hidden /><span>{t('workspace.lore.wiki.viewTable')}</span></TabsTrigger>
            </TabsList>
          </Tabs>

          {articles.length === 0 ? (
            <VaultEmpty icon={FileText} title={t('workspace.lore.wiki.emptyTitle')} hint={t('workspace.lore.wiki.emptyHint')} actionLabel={t('workspace.lore.wiki.emptyAction')} onAction={() => setCreateOpen(true)} />
          ) : view === 'table' ? (
            <div className="overflow-x-auto rounded-lg border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t('workspace.lore.wiki.colArticle')}</TableHead>
                    <TableHead>{t('workspace.lore.wiki.colStatus')}</TableHead>
                    <TableHead>{t('workspace.lore.wiki.colTags')}</TableHead>
                    <TableHead className="text-right">{t('workspace.lore.wiki.colUpdated')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {articles.map((a) => (
                    <TableRow key={a.id} className="cursor-pointer" data-state={selectedId === a.id ? 'selected' : undefined} onClick={() => setSelectedId(a.id)}>
                      <TableCell className="font-medium">{a.title}</TableCell>
                      <TableCell><VisibilityChip visibility={a.visibility} labels={visibilityLabels} /></TableCell>
                      <TableCell>{a.tags.slice(0, 2).join(', ') || t('workspace.lore.common.none')}</TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">{new Date(a.updatedAt).toLocaleDateString(dateLocale)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <ul className={view === 'cards' ? 'grid gap-2 @[28rem]:grid-cols-2' : 'space-y-1.5'}>
              {articles.map((a) => {
                const cat = categories.find((c) => c.id === a.categoryId);
                const Icon = categoryIcon(cat?.icon, cat?.slug, cat?.name);
                return (
                  <li key={a.id}>
                    <button type="button" className="lore-note-card min-h-11 w-full p-2.5 text-left" data-active={selectedId === a.id ? 'true' : 'false'} onClick={() => setSelectedId(a.id)}>
                      <div className="flex items-start gap-2.5">
                        <IconWell icon={Icon} size={15} tone={selectedId === a.id ? 'primary' : 'muted'} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold">{a.title}</span>
                            <StatusChip status={a.status} />
                            <VisibilityChip visibility={a.visibility} labels={visibilityLabels} />
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {a.summary || a.bodyMarkdown || t('workspace.lore.wiki.emptyPreview')}
                          </span>
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {isGm ? (
            <div className="space-y-2 border-t border-border/60 pt-2">
              <Button type="button" variant="ghost" className="min-h-11 w-full justify-start px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-accent" onClick={() => setVaultAdminOpen((v) => !v)} aria-expanded={vaultAdminOpen}>
                {vaultAdminOpen ? t('workspace.lore.wiki.vaultClose') : t('workspace.lore.wiki.vaultManage')}
              </Button>
              {vaultAdminOpen ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex gap-1.5">
                    <Input value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} placeholder={t('workspace.lore.wiki.newCategoryPlaceholder')} className="min-h-11" />
                    <Button type="button" variant="outline" className="min-h-11 shrink-0" disabled={!newCategoryName.trim() || busy} onClick={() => {
                      void (async () => {
                        setBusy(true);
                        try {
                          const item = await loreApi.createCategory(sagaPublicId, { name: newCategoryName.trim() });
                          onCategoriesChange([...categories, item]);
                          setNewCategoryName('');
                          toast.success(t('workspace.lore.wiki.categoryCreated'));
                        } catch (err) { toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error')); } finally { setBusy(false); }
                      })();
                    }}>
                      <Plus size={14} className="mr-1" aria-hidden />{t('workspace.lore.wiki.addCategory')}
                    </Button>
                  </div>
                  <div className="flex gap-1.5">
                    <Input value={newTypeName} onChange={(e) => setNewTypeName(e.target.value)} placeholder={t('workspace.lore.wiki.newTypePlaceholder')} className="min-h-11" />
                    <Button type="button" variant="outline" className="min-h-11 shrink-0" disabled={!newTypeName.trim() || busy} onClick={() => {
                      void (async () => {
                        setBusy(true);
                        try {
                          const item = await loreApi.createEntityType(sagaPublicId, { name: newTypeName.trim(), categoryId: categoryFilter || null, fields: [{ id: 'field-summary', label: t('workspace.lore.wiki.defaultSummaryField'), type: 'long_text' }] });
                          onEntityTypesChange([...entityTypes, item]);
                          setNewTypeName('');
                          toast.success(t('workspace.lore.wiki.typeCreated'));
                        } catch (err) { toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error')); } finally { setBusy(false); }
                      })();
                    }}>
                      <Plus size={14} className="mr-1" aria-hidden />{t('workspace.lore.wiki.addType')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <aside className="lore-rail min-w-0 space-y-3 p-3.5">
          {!selected ? (
            <VaultEmpty icon={FileText} title={t('workspace.lore.wiki.selectPromptTitle')} hint={t('workspace.lore.wiki.selectPromptHint')} actionLabel={t('workspace.lore.wiki.newArticle')} onAction={() => setCreateOpen(true)} />
          ) : (
            <>
              <PanelHead icon={FileText} title={t('workspace.lore.wiki.editArticle')} meta={t('workspace.lore.wiki.updatedAt', { date: new Date(selected.updatedAt).toLocaleString(dateLocale) })} />
              <label className="lore-field">
                <span>{t('workspace.lore.wiki.titleLabel')}</span>
                <Input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} placeholder={t('workspace.lore.wiki.titlePlaceholder')} className="min-h-11 text-base font-semibold" />
              </label>
              <div className="grid gap-3 @[26rem]:grid-cols-2">
                <div className="lore-field">
                  <span>{t('workspace.lore.wiki.categoryLabel')}</span>
                  <Select value={draftCategoryId || NONE_CAT} onValueChange={(v) => setDraftCategoryId(v === NONE_CAT ? '' : v)}>
                    <SelectTrigger className="min-h-11" aria-label={t('workspace.lore.wiki.categoryLabel')}>
                      <SelectValue placeholder={t('workspace.lore.wiki.categoryPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_CAT}>{t('workspace.lore.wiki.uncategorized')}</SelectItem>
                      {activeCategories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {isGm ? (
                  <div className="lore-field" data-testid="lore-visibility-panel">
                    <span>{t('common.lore.visibility.title')}</span>
                    <Select value={draftVisibility} onValueChange={(v) => setDraftVisibility(v as 'party' | 'gm_only' | 'selected_players' | 'private')}>
                      <SelectTrigger className="min-h-11" aria-label={t('common.lore.visibility.title')} data-testid="lore-visibility-select">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="party">{t('common.lore.visibility.party')}</SelectItem>
                        <SelectItem value="gm_only">{t('workspace.lore.wiki.gmOnlyOption')}</SelectItem>
                        <SelectItem value="selected_players">{t('common.lore.visibility.selectedPlayers')}</SelectItem>
                        <SelectItem value="private">{t('common.lore.visibility.private')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
              </div>
              {isGm && draftVisibility === 'selected_players' && members.length > 0 ? (
                <div className="space-y-1 rounded-md border border-border/70 p-2">
                  {members.map((m) => (
                    <label key={m.userId} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs">
                      <input type="checkbox" checked={draftVisibleToUserIds.includes(m.userId)} onChange={() => setDraftVisibleToUserIds((prev) => prev.includes(m.userId) ? prev.filter((id) => id !== m.userId) : [...prev, m.userId])} />
                      <span className="truncate font-mono">{m.userId}</span>
                      <Badge variant="secondary" className="ml-auto text-[10px]">{m.role}</Badge>
                    </label>
                  ))}
                </div>
              ) : null}
              <label className="lore-field">
                <span>{t('workspace.lore.wiki.summaryLabel')}</span>
                <Input value={draftSummary} onChange={(e) => setDraftSummary(e.target.value)} placeholder={t('workspace.lore.wiki.summaryPlaceholder')} className="min-h-11" />
              </label>
              <label className="lore-field">
                <span>{t('workspace.lore.wiki.bodyLabel')}</span>
                <Textarea ref={bodyRef} value={draftBody} data-testid="lore-article-body" onChange={(e) => handleBodyChange(e.target.value, e.target.selectionStart ?? e.target.value.length)} placeholder={t('common.lore.mentions.hint')} className="min-h-48 font-mono text-sm" />
              </label>
              {filteredMentions.length > 0 ? (
                <div className="rounded-md border border-primary/40 bg-background p-1.5" role="listbox" aria-label={t('common.lore.mentions.title')}>
                  {filteredMentions.map((opt) => (
                    <button key={`${opt.kind}:${opt.id}`} type="button" role="option" aria-selected={false} className="flex min-h-11 w-full items-center gap-2 rounded px-2.5 text-left text-sm hover:bg-accent/15" onClick={() => insertMention(opt)}>
                      {opt.kind === 'world_place' ? <MapPin size={14} aria-hidden /> : opt.kind === 'lore_quest' ? <Scroll size={14} aria-hidden /> : <At size={14} aria-hidden />}
                      <span className="truncate font-medium">{opt.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="min-h-11" disabled={busy || selected.id !== selectedId || !draftTitle.trim()} onClick={() => void saveArticle()}>{t('workspace.lore.common.save')}</Button>
                {isGm && (selected.visibility === 'gm' || selected.visibility === 'gm_only' || selected.visibility === 'selected_players') ? (
                  <Button type="button" variant="outline" className="min-h-11 gap-1.5" disabled={busy} data-testid="lore-reveal-party-btn" onClick={() => void revealToParty()}>
                    <Eye size={16} aria-hidden />{t('common.lore.visibility.revealParty')}
                  </Button>
                ) : null}
                <Button type="button" variant="outline" className="min-h-11" onClick={() => { const url = loreApi.articleExportUrl(sagaPublicId, selected.id); if (url) window.open(url, '_blank', 'noopener,noreferrer'); }}>
                  <DownloadSimple size={16} className="mr-1.5" aria-hidden />{t('workspace.lore.wiki.exportBtn')}
                </Button>
                {isGm ? (
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => void importCurrent()}>
                    <UploadSimple size={16} className="mr-1.5" aria-hidden />{t('workspace.lore.wiki.importBtn')}
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => setSelectedId(null)}>{t('workspace.lore.common.close')}</Button>
              </div>
              {mentions.length > 0 ? (
                <div className="space-y-2 border-t border-border/70 pt-3" data-testid="lore-resolved-mentions">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('common.lore.mentions.title')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {mentions.map((m) => m.targetKind === 'lore_article' ? (
                      <button key={m.id} type="button" className="inline-flex min-h-11 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 text-xs font-medium text-cyan-800 hover:border-accent hover:bg-accent/15 dark:text-cyan-300" onClick={() => setSelectedId(m.targetId)}>
                        <At size={12} aria-hidden />{m.resolvedTitle}
                      </button>
                    ) : (
                      <Badge key={m.id} variant="outline" className="min-h-8 gap-1">
                        {m.targetKind === 'world_place' ? <MapPin size={12} aria-hidden /> : <Scroll size={12} aria-hidden />}{m.resolvedTitle}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
              <LoreArticleRelationsCard sagaPublicId={sagaPublicId} article={selected} allArticles={articles} isGm={isGm} onSelectArticle={(id) => setSelectedId(id)} />
              {backlinks.length > 0 ? (
                <div className="space-y-2 border-t border-border/70 pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('workspace.lore.wiki.backlinks')}</p>
                  <ul className="space-y-1">
                    {backlinks.map((b) => (
                      <li key={b.id}>
                        <button type="button" className="lore-vault-item" onClick={() => setSelectedId(b.sourceArticleId)}>
                          <IconWell icon={FileText} tone="muted" size={14} />
                          <span className="truncate text-sm text-cyan-800 dark:text-cyan-300">{b.sourceTitle}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </aside>
      </div>

      <LoreArticleCreateModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        sagaPublicId={sagaPublicId}
        categories={categories}
        defaultCategoryId={categoryFilter}
        isGm={isGm}
        members={members}
        mentionCandidates={mentionCandidates}
        onCreated={(item) => {
          setSelectedId(item.id);
          void reload();
        }}
      />
    </div>
  );
}
