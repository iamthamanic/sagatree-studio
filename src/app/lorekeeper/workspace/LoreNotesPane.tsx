/**
 * LoreNotesPane — extracted Notes view with Radix Select filters, visibility chips, pin toggle, and modal.
 * Location: src/app/lorekeeper/workspace/LoreNotesPane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  MagnifyingGlass,
  NotePencil,
  PencilSimple,
  Plus,
  PushPin,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Badge } from '../../../shared/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import type { LoreNote } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useAuth } from '../../../lib/auth-context';
import { useLocale } from '../../../lib/i18n';
import { IconWell, VaultEmpty, VisibilityChip } from './lore-visual';
import { LoreNoteModal } from './LoreNoteModal';

type NoteDateFilter = 'all' | '7d' | '30d' | 'created_desc' | 'updated_desc';
type NoteVisFilter = 'all' | 'pinned' | 'private' | 'party' | 'gm_only';

export function LoreNotesPane({
  sagaPublicId,
  isGm,
}: {
  sagaPublicId: string;
  isGm: boolean;
}) {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const dateLocale = locale === 'en' ? 'en-US' : 'de-DE';
  const [items, setItems] = useState<LoreNote[]>([]);
  const [q, setQ] = useState('');
  const [authorFilter, setAuthorFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<NoteDateFilter>('all');
  const [visFilter, setVisFilter] = useState<NoteVisFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LoreNote | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);

  const reload = async () => {
    setItems(await loreApi.listNotes(sagaPublicId));
  };

  useEffect(() => {
    let cancelled = false;
    void loreApi.listNotes(sagaPublicId)
      .then((rows) => { if (!cancelled) setItems(rows); })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : t('workspace.lore.notes.loadError'));
      });
    return () => { cancelled = true; };
  }, [sagaPublicId, t]);

  const visibilityLabels = useMemo(
    () => ({
      gmOnly: t('workspace.lore.notes.visGm'),
      selectedPlayers: t('common.lore.visibility.selectedPlayers'),
      private: t('workspace.lore.notes.visPrivate'),
      party: t('workspace.lore.notes.visParty'),
    }),
    [t],
  );

  const authors = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of items) {
      const label =
        n.ownerUserId === user?.id
          ? t('workspace.lore.notes.meLabel', { label: user.email ?? 'du' })
          : n.ownerUserId.slice(0, 8);
      map.set(n.ownerUserId, label);
    }
    return [...map.entries()];
  }, [items, user?.email, user?.id, t]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const now = Date.now();
    let rows = [...items];
    if (needle) {
      rows = rows.filter(
        (n) =>
          n.title.toLowerCase().includes(needle) ||
          n.bodyMarkdown.toLowerCase().includes(needle) ||
          n.tags.some((tag) => tag.toLowerCase().includes(needle)),
      );
    }
    if (authorFilter !== 'all') {
      rows = rows.filter((n) => n.ownerUserId === authorFilter);
    }
    if (visFilter === 'pinned') {
      rows = rows.filter((n) => n.pinned);
    } else if (visFilter === 'gm_only') {
      rows = rows.filter((n) => n.visibility === 'gm' || n.visibility === 'gm_only');
    } else if (visFilter !== 'all') {
      rows = rows.filter((n) => n.visibility === visFilter);
    }
    if (dateFilter === '7d' || dateFilter === '30d') {
      const days = dateFilter === '7d' ? 7 : 30;
      const min = now - days * 86400000;
      rows = rows.filter((n) => new Date(n.updatedAt).getTime() >= min);
    }
    rows.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (dateFilter === 'created_desc') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return rows;
  }, [items, q, authorFilter, visFilter, dateFilter]);

  const togglePin = async (note: LoreNote) => {
    setPinningId(note.id);
    try {
      await loreApi.updateNote(sagaPublicId, note.id, { pinned: !note.pinned });
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    } finally {
      setPinningId(null);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (note: LoreNote) => {
    setEditing(note);
    setModalOpen(true);
  };

  return (
    <div className="lore-vault space-y-3" data-lorekeeper-notes>
      <div className="lore-toolbar">
        <div className="lore-toolbar-grow">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="min-h-11 pl-9"
            aria-label={t('workspace.lore.notes.searchPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('workspace.lore.notes.searchPlaceholder')}
          />
        </div>

        <Select value={authorFilter} onValueChange={setAuthorFilter}>
          <SelectTrigger
            className="min-h-11 w-full sm:w-44"
            aria-label={t('workspace.lore.notes.authorAria')}
            data-testid="lore-notes-author-filter"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('workspace.lore.notes.authorAll')}</SelectItem>
            {authors.map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={dateFilter}
          onValueChange={(v) => setDateFilter(v as NoteDateFilter)}
        >
          <SelectTrigger
            className="min-h-11 w-full sm:w-48"
            aria-label={t('workspace.lore.notes.dateAria')}
            data-testid="lore-notes-date-filter"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('workspace.lore.notes.dateAll')}</SelectItem>
            <SelectItem value="updated_desc">{t('workspace.lore.notes.dateUpdated')}</SelectItem>
            <SelectItem value="created_desc">{t('workspace.lore.notes.dateCreated')}</SelectItem>
            <SelectItem value="7d">{t('workspace.lore.notes.date7d')}</SelectItem>
            <SelectItem value="30d">{t('workspace.lore.notes.date30d')}</SelectItem>
          </SelectContent>
        </Select>

        <Button
          type="button"
          className="min-h-11 gap-1.5"
          data-testid="lore-new-note-btn"
          onClick={openCreate}
        >
          <Plus size={16} aria-hidden />
          {t('workspace.lore.notes.newNote')}
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('workspace.lore.notes.fieldVisibility')}>
        {(
          [
            ['all', t('workspace.lore.notes.visAll')],
            ['pinned', t('workspace.lore.notes.visPinned')],
            ['private', t('workspace.lore.notes.visPrivate')],
            ['party', t('workspace.lore.notes.visParty')],
            ...(isGm ? ([['gm_only', t('workspace.lore.notes.visGm')]] as const) : []),
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="lore-filter-chip"
            aria-pressed={visFilter === id}
            data-active={visFilter === id ? 'true' : 'false'}
            onClick={() => setVisFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <VaultEmpty
          icon={NotePencil}
          title={
            items.length === 0
              ? t('workspace.lore.notes.emptyTitle')
              : t('workspace.lore.notes.noMatchTitle')
          }
          hint={
            items.length === 0
              ? t('workspace.lore.notes.emptyHint')
              : t('workspace.lore.notes.noMatchHint')
          }
          actionLabel={items.length === 0 ? t('workspace.lore.notes.newNote') : undefined}
          onAction={items.length === 0 ? openCreate : undefined}
        />
      ) : (
        <ul className="grid gap-3 @[40rem]:grid-cols-2">
          {filtered.map((n) => (
            <li
              key={n.id}
              className="lore-note-card flex flex-col justify-between gap-3 p-3.5"
              data-testid={`lore-note-card-${n.id}`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <IconWell icon={NotePencil} size={15} tone={n.pinned ? 'primary' : 'muted'} />
                    <h3 className="truncate text-sm font-semibold tracking-tight">
                      {n.title}
                    </h3>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {n.pinned ? (
                      <Badge className="gap-1">
                        <PushPin size={11} weight="fill" aria-hidden />
                        {t('workspace.lore.notes.pinnedBadge')}
                      </Badge>
                    ) : null}
                    <VisibilityChip visibility={n.visibility} labels={visibilityLabels} />
                  </div>
                </div>

                <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                  {n.bodyMarkdown || t('workspace.lore.common.none')}
                </p>

                {n.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {n.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-[11px] font-normal">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                <p className="text-[11px] text-muted-foreground">
                  {t('workspace.lore.notes.metaCreated', {
                    created: new Date(n.createdAt).toLocaleDateString(dateLocale),
                    updated: new Date(n.updatedAt).toLocaleDateString(dateLocale),
                  })}
                </p>
                {isGm || n.ownerUserId === user?.id ? (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11"
                      disabled={pinningId === n.id}
                      aria-pressed={n.pinned}
                      aria-label={n.pinned ? t('workspace.lore.notes.unpin') : t('workspace.lore.notes.pin')}
                      data-testid={`lore-note-pin-${n.id}`}
                      onClick={() => void togglePin(n)}
                    >
                      <PushPin size={15} weight={n.pinned ? 'fill' : 'regular'} aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 gap-1 px-3"
                      onClick={() => openEdit(n)}
                    >
                      <PencilSimple size={14} aria-hidden />
                      {t('workspace.lore.common.edit')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 gap-1 px-3"
                    data-testid={`lore-note-read-${n.id}`}
                    onClick={() => openEdit(n)}
                  >
                    <Eye size={14} aria-hidden />
                    {t('workspace.lore.notes.read')}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <LoreNoteModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        sagaPublicId={sagaPublicId}
        note={editing}
        isGm={isGm}
        readOnly={Boolean(editing && !isGm && editing.ownerUserId !== user?.id)}
        onSaved={() => void reload()}
      />
    </div>
  );
}
