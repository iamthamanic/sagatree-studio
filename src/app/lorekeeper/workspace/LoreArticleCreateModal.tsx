/**
 * LoreArticleCreateModal — Radix Dialog for creating a new Wiki article.
 * Location: src/app/lorekeeper/workspace/LoreArticleCreateModal.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { At, MapPin, Plus, Scroll } from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import type {
  LoreArticle,
  LoreCategory,
  LoreMentionCandidate,
  LoreSagaMember,
} from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import { categoryIcon } from './lore-visual';

const NONE_CAT = '__none__';

export function LoreArticleCreateModal({
  open,
  onOpenChange,
  sagaPublicId,
  categories,
  defaultCategoryId,
  isGm,
  members,
  mentionCandidates,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sagaPublicId: string;
  categories: readonly LoreCategory[];
  defaultCategoryId: string;
  isGm: boolean;
  members: readonly LoreSagaMember[];
  mentionCandidates: readonly LoreMentionCandidate[];
  onCreated: (article: LoreArticle) => void;
}) {
  const { t } = useLocale();
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [visibility, setVisibility] = useState<'party' | 'gm_only' | 'selected_players' | 'private'>('party');
  const [visibleToUserIds, setVisibleToUserIds] = useState<string[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setSummary('');
    setBody('');
    setCategoryId(defaultCategoryId);
    setVisibility('party');
    setVisibleToUserIds([]);
    setMentionQuery(null);
    setMentionRange(null);
  }, [open, defaultCategoryId]);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived),
    [categories],
  );

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const needle = mentionQuery.trim().toLowerCase();
    return mentionCandidates
      .filter((c) => !needle || c.label.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [mentionCandidates, mentionQuery]);

  const handleBodyChange = (nextValue: string, caret: number) => {
    setBody(nextValue);
    const before = nextValue.slice(0, caret);
    const match = before.match(/(?:^|[\s([>])@([^\s@[\]\n]{0,40})$/);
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
    const token = `@[${candidate.label}] `;
    setBody(body.slice(0, mentionRange.start) + token + body.slice(mentionRange.end));
    setMentionQuery(null);
    setMentionRange(null);
    requestAnimationFrame(() => bodyRef.current?.focus());
  };

  const togglePlayerGrant = (userId: string) => {
    setVisibleToUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const submit = async () => {
    setBusy(true);
    try {
      const item = await loreApi.createArticle(sagaPublicId, {
        title: title.trim() || t('workspace.lore.wiki.defaultTitle'),
        summary: summary.trim(),
        bodyMarkdown: body,
        categoryId: categoryId || null,
        status: 'draft',
        visibility: isGm ? visibility : 'party',
        visibleToUserIds:
          isGm && visibility === 'selected_players' ? visibleToUserIds : [],
      });
      toast.success(t('workspace.lore.wiki.createdToast'));
      onOpenChange(false);
      onCreated(item);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.wiki.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-2xl"
        data-testid="lore-article-create-modal"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Plus size={18} className="text-primary" aria-hidden />
            {t('workspace.lore.wiki.newArticle')}
          </DialogTitle>
          <DialogDescription>
            {t('workspace.lore.wiki.newArticleDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-1">
          <label className="lore-field">
            <span>{t('workspace.lore.wiki.titleLabel')}</span>
            <Input
              value={title}
              data-testid="lore-article-title-input"
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('workspace.lore.wiki.titlePlaceholder')}
              className="min-h-11 text-base font-semibold"
              autoFocus
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="lore-field">
              <span>{t('workspace.lore.wiki.categoryLabel')}</span>
              <Select
                value={categoryId || NONE_CAT}
                onValueChange={(v) => setCategoryId(v === NONE_CAT ? '' : v)}
              >
                <SelectTrigger
                  className="min-h-11"
                  aria-label={t('workspace.lore.wiki.categoryLabel')}
                  data-testid="lore-article-category-select"
                >
                  <SelectValue placeholder={t('workspace.lore.wiki.categoryPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_CAT}>{t('workspace.lore.common.none')}</SelectItem>
                  {activeCategories.map((cat) => {
                    const Icon = categoryIcon(cat.icon, cat.slug, cat.name);
                    return (
                      <SelectItem key={cat.id} value={cat.id}>
                        <span className="flex items-center gap-2">
                          <Icon size={14} aria-hidden />
                          <span>{cat.name}</span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {isGm ? (
              <div className="lore-field">
                <span>{t('common.lore.visibility.title')}</span>
                <Select
                  value={visibility}
                  onValueChange={(v) =>
                    setVisibility(v as 'party' | 'gm_only' | 'selected_players' | 'private')
                  }
                >
                  <SelectTrigger
                    className="min-h-11"
                    aria-label={t('common.lore.visibility.title')}
                    data-testid="lore-visibility-select"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="party">{t('common.lore.visibility.party')}</SelectItem>
                    <SelectItem value="gm_only">{t('workspace.lore.wiki.gmOnlyOption')}</SelectItem>
                    <SelectItem value="selected_players">
                      {t('common.lore.visibility.selectedPlayers')}
                    </SelectItem>
                    <SelectItem value="private">{t('common.lore.visibility.private')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {isGm && visibility === 'selected_players' ? (
            <div className="space-y-1.5 rounded-md border border-border/70 bg-background/40 p-2.5">
              {members.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('common.lore.visibility.noMembers')}
                </p>
              ) : (
                members.map((m) => (
                  <label
                    key={m.userId}
                    className="flex min-h-11 cursor-pointer items-center gap-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={visibleToUserIds.includes(m.userId)}
                      onChange={() => togglePlayerGrant(m.userId)}
                    />
                    <span className="truncate font-mono">{m.userId}</span>
                    <Badge variant="secondary" className="ml-auto text-[10px]">
                      {m.role}
                    </Badge>
                  </label>
                ))
              )}
            </div>
          ) : null}

          <label className="lore-field">
            <span>{t('workspace.lore.wiki.summaryLabel')}</span>
            <Input
              value={summary}
              data-testid="lore-article-summary-input"
              onChange={(e) => setSummary(e.target.value)}
              placeholder={t('workspace.lore.wiki.summaryPlaceholder')}
              className="min-h-11"
            />
          </label>

          <label className="lore-field">
            <span>{t('workspace.lore.wiki.bodyLabel')}</span>
            <Textarea
              ref={bodyRef}
              value={body}
              data-testid="lore-article-body"
              onChange={(e) =>
                handleBodyChange(e.target.value, e.target.selectionStart ?? e.target.value.length)
              }
              placeholder={t('common.lore.mentions.hint')}
              className="min-h-44 font-mono text-sm"
            />
          </label>

          {filteredMentions.length > 0 ? (
            <div
              className="rounded-md border border-primary/40 bg-background p-1.5"
              role="listbox"
              aria-label={t('common.lore.mentions.title')}
              data-testid="lore-mention-suggestions"
            >
              {filteredMentions.map((opt) => (
                <button
                  key={`${opt.kind}:${opt.id}`}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="flex min-h-11 w-full items-center gap-2 rounded px-2.5 text-left text-sm hover:bg-accent/15 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => insertMention(opt)}
                >
                  {opt.kind === 'world_place' ? (
                    <MapPin size={14} weight="regular" aria-hidden />
                  ) : opt.kind === 'lore_quest' ? (
                    <Scroll size={14} weight="regular" aria-hidden />
                  ) : (
                    <At size={14} weight="regular" aria-hidden />
                  )}
                  <span className="truncate font-medium">{opt.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => onOpenChange(false)}
          >
            {t('workspace.lore.common.cancel')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            data-testid="lore-article-submit"
            onClick={() => void submit()}
          >
            <Plus size={16} className="mr-1.5" aria-hidden />
            {t('workspace.lore.common.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
