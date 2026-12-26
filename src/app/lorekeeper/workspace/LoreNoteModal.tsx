/**
 * LoreNoteModal — Radix Dialog for creating, editing, pinning, and archiving notes.
 * Location: src/app/lorekeeper/workspace/LoreNoteModal.tsx
 */
import { useEffect, useState } from 'react';
import { NotePencil, PushPin, Trash } from '@phosphor-icons/react';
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
import { Badge } from '../../../shared/ui/badge';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import type { LoreNote } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';

export function LoreNoteModal({
  open,
  onOpenChange,
  sagaPublicId,
  note,
  isGm,
  readOnly = false,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sagaPublicId: string;
  note: LoreNote | null;
  isGm: boolean;
  readOnly?: boolean;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'party' | 'gm_only'>('private');
  const [tagsRaw, setTagsRaw] = useState('');
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmArchive(false);
    if (note) {
      setTitle(note.title);
      setBody(note.bodyMarkdown);
      const vis = note.visibility;
      setVisibility(vis === 'gm' || vis === 'gm_only' ? 'gm_only' : vis === 'party' ? 'party' : 'private');
      setTagsRaw(note.tags.join(', '));
      setPinned(note.pinned);
    } else {
      setTitle('');
      setBody('');
      setVisibility('private');
      setTagsRaw('');
      setPinned(false);
    }
  }, [open, note]);

  const parseTags = () =>
    [...new Set(tagsRaw.split(',').map((s) => s.trim()).filter(Boolean))];

  const save = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const tags = parseTags();
      if (note) {
        await loreApi.updateNote(sagaPublicId, note.id, {
          title: title.trim(),
          bodyMarkdown: body,
          visibility,
          tags,
          pinned,
        });
        toast.success(t('workspace.lore.notes.updatedToast'));
      } else {
        await loreApi.createNote(sagaPublicId, {
          title: title.trim(),
          bodyMarkdown: body,
          visibility,
          tags,
          pinned,
        });
        toast.success(t('workspace.lore.notes.createdToast'));
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    if (!note) return;
    setBusy(true);
    try {
      await loreApi.updateNote(sagaPublicId, note.id, { archived: true });
      toast.success(t('workspace.lore.notes.deletedToast'));
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    } finally {
      setBusy(false);
    }
  };

  if (readOnly && note) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-xl"
          data-testid="lore-note-modal"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <NotePencil size={18} className="text-primary" aria-hidden />
              {note.title}
            </DialogTitle>
            <DialogDescription>
              {t('workspace.lore.notes.readOnlyDesc')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="max-h-[55vh] overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-muted/20 p-3.5 text-sm leading-relaxed text-foreground">
              {note.bodyMarkdown || t('workspace.lore.common.none')}
            </div>
            {note.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {note.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-[11px] font-normal">
                    #{tag}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => onOpenChange(false)}
            >
              {t('workspace.lore.common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-xl"
        data-testid="lore-note-modal"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <NotePencil size={18} className="text-primary" aria-hidden />
            {note ? t('workspace.lore.notes.editNote') : t('workspace.lore.notes.newNote')}
          </DialogTitle>
          <DialogDescription>
            {t('workspace.lore.notes.modalDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-1">
          <label className="lore-field">
            <span>{t('workspace.lore.notes.fieldTitle')}</span>
            <Input
              className="min-h-11 font-semibold"
              data-testid="lore-note-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('workspace.lore.notes.fieldTitle')}
              autoFocus
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="lore-field">
              <span>{t('workspace.lore.notes.fieldVisibility')}</span>
              <Select
                value={visibility}
                onValueChange={(v) => setVisibility(v as 'private' | 'party' | 'gm_only')}
              >
                <SelectTrigger
                  className="min-h-11"
                  aria-label={t('workspace.lore.notes.fieldVisibility')}
                  data-testid="lore-note-visibility-select"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">{t('workspace.lore.notes.visPrivate')}</SelectItem>
                  <SelectItem value="party">{t('workspace.lore.notes.visParty')}</SelectItem>
                  {isGm ? (
                    <SelectItem value="gm_only">{t('workspace.lore.notes.visGm')}</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            <label className="lore-field">
              <span>{t('workspace.lore.notes.fieldTags')}</span>
              <Input
                className="min-h-11"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder={t('workspace.lore.notes.fieldTagsPlaceholder')}
              />
            </label>
          </div>

          <label className="lore-field">
            <span>{t('workspace.lore.notes.fieldBody')}</span>
            <Textarea
              className="min-h-40"
              data-testid="lore-note-body-input"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t('workspace.lore.notes.fieldBodyPlaceholder')}
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              aria-pressed={pinned}
              data-testid="lore-note-pin-checkbox"
              onClick={() => setPinned((p) => !p)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors ${
                pinned
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:border-accent'
              }`}
            >
              <PushPin size={15} weight={pinned ? 'fill' : 'regular'} aria-hidden />
              {pinned ? t('workspace.lore.notes.unpin') : t('workspace.lore.notes.pin')}
            </button>

            {note ? (
              confirmArchive ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-destructive">
                    {t('workspace.lore.notes.archiveConfirm')}
                  </span>
                  <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setConfirmArchive(false)}>
                    {t('workspace.lore.common.cancel')}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="min-h-11"
                    disabled={busy}
                    onClick={() => void archive()}
                  >
                    {t('workspace.lore.common.delete')}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmArchive(true)}
                >
                  <Trash size={15} aria-hidden />
                  {t('workspace.lore.common.delete')}
                </Button>
              )
            ) : null}
          </div>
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
            disabled={!title.trim() || busy}
            data-testid="lore-note-submit"
            onClick={() => void save()}
          >
            {note ? t('workspace.lore.common.save') : t('workspace.lore.common.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
