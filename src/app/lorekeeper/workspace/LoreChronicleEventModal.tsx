/**
 * LoreChronicleEventModal — Radix Dialog for creating, editing, and deleting timeline events.
 * Location: src/app/lorekeeper/workspace/LoreChronicleEventModal.tsx
 */
import { useEffect, useState } from 'react';
import { ClockCounterClockwise, Trash } from '@phosphor-icons/react';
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
import type { LoreAge, LoreCalendar, LoreEvent } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import { encodeChronicleSortKey, parseChronicleSortKey } from './lore-chronicle-sort';

export function LoreChronicleEventModal({
  open,
  onOpenChange,
  sagaPublicId,
  event,
  defaultLayer,
  calendars,
  ages,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sagaPublicId: string;
  event: LoreEvent | null;
  defaultLayer: 'history' | 'story';
  calendars: readonly LoreCalendar[];
  ages: readonly LoreAge[];
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [title, setTitle] = useState('');
  const [displayDate, setDisplayDate] = useState('');
  const [year, setYear] = useState('100');
  const [eventType, setEventType] = useState<string>(defaultLayer === 'story' ? 'story' : 'history');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'party' | 'gm_only' | 'private'>('party');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (event) {
      setTitle(event.title);
      setDisplayDate(event.startDisplay ?? '');
      const parsed = parseChronicleSortKey(event.startSortKey);
      setYear(String(parsed.year));
      setEventType(event.eventType || 'history');
      setDescription(event.description ?? '');
      setVisibility(
        event.visibility === 'gm' || event.visibility === 'gm_only'
          ? 'gm_only'
          : event.visibility === 'private'
            ? 'private'
            : 'party',
      );
    } else {
      setTitle('');
      setDisplayDate('');
      setYear('100');
      setEventType(defaultLayer === 'story' ? 'story' : 'history');
      setDescription('');
      setVisibility('party');
    }
  }, [open, event, defaultLayer]);

  const submit = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const y = Number.parseInt(year, 10) || 0;
      const sortKey = encodeChronicleSortKey(y, {
        isStory: eventType === 'story',
        existingKey: event?.startSortKey,
      });
      const startDisplay =
        displayDate.trim() || (eventType === 'story' ? `Session · ${y}` : String(y));

      if (event) {
        await loreApi.updateEvent(sagaPublicId, event.id, {
          title: title.trim(),
          description: description.trim(),
          startSortKey: sortKey,
          startDisplay,
          eventType,
          visibility,
        });
        toast.success(t('workspace.lore.chronicle.eventUpdated'));
      } else {
        await loreApi.createEvent(sagaPublicId, {
          title: title.trim(),
          description: description.trim() || undefined,
          startSortKey: sortKey,
          startDisplay,
          calendarId: calendars[0]?.id ?? null,
          ageId: ages[0]?.id ?? null,
          eventType,
          visibility,
        });
        toast.success(t('workspace.lore.chronicle.eventCreated'));
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!event) return;
    setBusy(true);
    try {
      await loreApi.deleteEvent(sagaPublicId, event.id);
      toast.success(t('workspace.lore.chronicle.eventDeleted'));
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-border bg-card sm:max-w-xl"
        data-testid="lore-event-modal"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <ClockCounterClockwise size={18} className="text-primary" aria-hidden />
            {event
              ? t('workspace.lore.chronicle.editEvent')
              : defaultLayer === 'story'
                ? t('workspace.lore.chronicle.newStoryNode')
                : t('workspace.lore.chronicle.newEvent')}
          </DialogTitle>
          <DialogDescription>
            {t('workspace.lore.chronicle.modalDesc')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-1">
          <label className="lore-field">
            <span>{t('workspace.lore.chronicle.fieldTitle')}</span>
            <Input
              className="min-h-11 font-semibold"
              data-testid="lore-event-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('workspace.lore.chronicle.fieldTitle')}
              autoFocus
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="lore-field">
              <span>{t('workspace.lore.chronicle.fieldDisplayDate')}</span>
              <Input
                className="min-h-11"
                data-testid="lore-event-display-input"
                value={displayDate}
                onChange={(e) => setDisplayDate(e.target.value)}
                placeholder={t('workspace.lore.chronicle.fieldDisplayPlaceholder')}
              />
            </label>
            <label className="lore-field">
              <span>{t('workspace.lore.chronicle.fieldYear')}</span>
              <Input
                type="number"
                className="min-h-11 font-mono"
                data-testid="lore-event-year-input"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </label>
          </div>

          <div className="lore-field">
            <span>{t('workspace.lore.chronicle.fieldCategory')}</span>
            <Select value={eventType} onValueChange={setEventType}>
              <SelectTrigger
                className="min-h-11"
                aria-label={t('workspace.lore.chronicle.fieldCategory')}
                data-testid="lore-event-category-select"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="history">{t('workspace.lore.chronicle.catHistory')}</SelectItem>
                <SelectItem value="founding">{t('workspace.lore.chronicle.catFounding')}</SelectItem>
                <SelectItem value="war">{t('workspace.lore.chronicle.catWar')}</SelectItem>
                <SelectItem value="discovery">{t('workspace.lore.chronicle.catDiscovery')}</SelectItem>
                <SelectItem value="milestone">{t('workspace.lore.chronicle.catMilestone')}</SelectItem>
                <SelectItem value="story">{t('workspace.lore.chronicle.catStory')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <label className="lore-field">
            <span>{t('workspace.lore.chronicle.fieldDesc')}</span>
            <Textarea
              className="min-h-28"
              data-testid="lore-event-desc-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('workspace.lore.chronicle.fieldDescPlaceholder')}
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="lore-field min-w-[12rem]">
              <span>{t('common.lore.visibility.title')}</span>
              <Select
                value={visibility}
                onValueChange={(v) => setVisibility(v as 'party' | 'gm_only' | 'private')}
              >
                <SelectTrigger className="min-h-11" aria-label={t('common.lore.visibility.title')} data-testid="lore-event-visibility-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="party">{t('common.lore.visibility.party')}</SelectItem>
                  <SelectItem value="private">{t('common.lore.visibility.private')}</SelectItem>
                  <SelectItem value="gm_only">{t('common.lore.visibility.gmOnly')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {event ? (
              confirmDelete ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-destructive">
                    {t('workspace.lore.chronicle.deleteConfirm')}
                  </span>
                  <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setConfirmDelete(false)}>
                    {t('workspace.lore.common.cancel')}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="min-h-11"
                    disabled={busy}
                    onClick={() => void remove()}
                  >
                    {t('workspace.lore.common.delete')}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmDelete(true)}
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
            data-testid="lore-event-submit"
            onClick={() => void submit()}
          >
            {event ? t('workspace.lore.common.save') : t('workspace.lore.common.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
