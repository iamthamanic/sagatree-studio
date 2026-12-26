/**
 * LoreChroniclePane — always-visible visual timeline axis + Storygraph + Event Modal.
 * Location: src/app/lorekeeper/workspace/LoreChroniclePane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CalendarBlank,
  ClockCounterClockwise,
  MagnifyingGlass,
  PencilSimple,
  Plus,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Badge } from '../../../shared/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type { LoreAge, LoreCalendar, LoreEvent } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useLocale } from '../../../lib/i18n';
import { ChronicleLayerIcon, IconWell, VisibilityChip } from './lore-visual';
import { LoreChronicleEventModal } from './LoreChronicleEventModal';
import { compareChronicleSortKeys } from './lore-chronicle-sort';
import './lorekeeper-craft.css';

export type ChronicleLayer = 'history' | 'story';

function isStoryEvent(e: LoreEvent): boolean {
  const type = (e.eventType || 'history').toLowerCase();
  return type === 'story' || type === 'session' || type === 'played' || type === 'campaign';
}

function eventDotClass(eventType: string): string {
  switch (eventType) {
    case 'war':
      return 'bg-destructive border-destructive/40';
    case 'founding':
      return 'bg-primary border-primary/40';
    case 'discovery':
      return 'bg-accent border-accent/40';
    default:
      return 'bg-primary border-primary/40';
  }
}

export function LoreChroniclePane({
  sagaPublicId,
  isGm,
}: {
  sagaPublicId: string;
  isGm: boolean;
}) {
  const { t } = useLocale();
  const [calendars, setCalendars] = useState<LoreCalendar[]>([]);
  const [ages, setAges] = useState<LoreAge[]>([]);
  const [events, setEvents] = useState<LoreEvent[]>([]);
  const [layer, setLayer] = useState<ChronicleLayer>('history');
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LoreEvent | null>(null);

  const reload = async () => {
    const data = await loreApi.fetchChronicle(sagaPublicId);
    setCalendars(data.calendars);
    setAges(data.ages);
    setEvents(data.events);
  };

  useEffect(() => {
    let cancelled = false;
    void loreApi.fetchChronicle(sagaPublicId)
      .then((data) => {
        if (cancelled) return;
        setCalendars(data.calendars);
        setAges(data.ages);
        setEvents(data.events);
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : t('workspace.lore.chronicle.loadError'));
      });
    return () => { cancelled = true; };
  }, [sagaPublicId, t]);

  const catLabels: Record<string, string> = useMemo(
    () => ({
      history: t('workspace.lore.chronicle.catHistory'),
      founding: t('workspace.lore.chronicle.catFounding'),
      war: t('workspace.lore.chronicle.catWar'),
      discovery: t('workspace.lore.chronicle.catDiscovery'),
      milestone: t('workspace.lore.chronicle.catMilestone'),
      story: t('workspace.lore.chronicle.catStory'),
    }),
    [t],
  );

  const visibilityLabels = useMemo(
    () => ({
      gmOnly: t('common.lore.visibility.gmOnly'),
      selectedPlayers: t('common.lore.visibility.selectedPlayers'),
      private: t('common.lore.visibility.private'),
      party: t('common.lore.visibility.party'),
    }),
    [t],
  );

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return events
      .filter((e) => (layer === 'story' ? isStoryEvent(e) : !isStoryEvent(e)))
      .filter((e) => categoryFilter === 'all' || e.eventType === categoryFilter)
      .filter(
        (e) =>
          !needle ||
          e.title.toLowerCase().includes(needle) ||
          e.description.toLowerCase().includes(needle) ||
          (e.startDisplay ?? '').toLowerCase().includes(needle),
      )
      .sort((a, b) => compareChronicleSortKeys(a.startSortKey, b.startSortKey));
  }, [events, layer, categoryFilter, q]);

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (ev: LoreEvent) => {
    setEditing(ev);
    setModalOpen(true);
  };

  const createCalendar = async () => {
    try {
      const cal = await loreApi.createCalendar(sagaPublicId, {
        name: t('workspace.lore.chronicle.defaultCalendar'),
        epochLabel: '0',
      });
      await loreApi.createAge(sagaPublicId, {
        calendarId: cal.id,
        name: t('workspace.lore.chronicle.firstAge'),
        startSortKey: '00000000-001-001',
        description: t('workspace.lore.chronicle.firstAgeDesc'),
      });
      toast.success(t('workspace.lore.chronicle.calendarCreated'));
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('workspace.lore.common.error'));
    }
  };

  return (
    <div className="lore-vault space-y-4" data-lorekeeper-chronicle>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconWell icon={ClockCounterClockwise} size={20} />
          <div>
            <h2 className="text-base font-bold tracking-tight">
              {t('workspace.lore.chronicle.title')}
            </h2>
            <p className="max-w-xl text-sm text-muted-foreground">
              {t('workspace.lore.chronicle.subtitle')}
            </p>
          </div>
        </div>
        <Tabs value={layer} onValueChange={(v) => { setLayer(v as ChronicleLayer); setCategoryFilter('all'); }}>
          <TabsList aria-label={t('workspace.lore.chronicle.layerAria')} className="h-11">
            <TabsTrigger value="history" className="min-h-9 gap-1.5 px-3" data-chronicle-layer="history">
              <ChronicleLayerIcon layer="history" />
              {t('workspace.lore.chronicle.layerHistory')}
            </TabsTrigger>
            <TabsTrigger value="story" className="min-h-9 gap-1.5 px-3" data-chronicle-layer="story">
              <ChronicleLayerIcon layer="story" />
              {t('workspace.lore.chronicle.layerStory')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="lore-toolbar">
        <div className="lore-toolbar-grow">
          <MagnifyingGlass
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            className="min-h-11 pl-9"
            aria-label={t('workspace.lore.chronicle.searchPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('workspace.lore.chronicle.searchPlaceholder')}
          />
        </div>
        {isGm && layer === 'history' && calendars.length === 0 ? (
          <Button type="button" variant="outline" className="min-h-11 gap-1.5" onClick={() => void createCalendar()}>
            <CalendarBlank size={16} aria-hidden />
            {t('workspace.lore.chronicle.createCalendar')}
          </Button>
        ) : null}
        {isGm ? (
          <Button type="button" className="min-h-11 gap-1.5" data-testid="lore-new-event-btn" onClick={openCreate}>
            <Plus size={16} aria-hidden />
            {layer === 'story'
              ? t('workspace.lore.chronicle.newStoryNode')
              : t('workspace.lore.chronicle.newEvent')}
          </Button>
        ) : null}
      </div>

      {layer === 'history' ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('workspace.lore.chronicle.fieldCategory')}>
          <button type="button" className="lore-filter-chip" aria-pressed={categoryFilter === 'all'} data-active={categoryFilter === 'all' ? 'true' : 'false'} onClick={() => setCategoryFilter('all')}>
            {t('workspace.lore.chronicle.filterAll')}
          </button>
          {(['history', 'founding', 'war', 'discovery', 'milestone'] as const).map((cat) => (
            <button key={cat} type="button" className="lore-filter-chip" aria-pressed={categoryFilter === cat} data-active={categoryFilter === cat ? 'true' : 'false'} onClick={() => setCategoryFilter(cat)}>
              {catLabels[cat]}
            </button>
          ))}
        </div>
      ) : null}

      {ages.length > 0 && layer === 'history' ? (
        <div className="flex flex-wrap gap-2">
          {ages.map((a) => (
            <Badge key={a.id} variant="secondary" className="gap-1.5 py-1.5">
              <ClockCounterClockwise size={12} aria-hidden />
              {a.name}
            </Badge>
          ))}
        </div>
      ) : null}

      <section
        className="lore-timeline-axis rounded-xl border border-border/80 bg-card/60 p-4 sm:p-6"
        aria-label={t('workspace.lore.chronicle.axisAria')}
        data-lorekeeper-timeline-axis
      >
        <div className="lore-timeline-spine" aria-hidden />

        {visible.length === 0 ? (
          <div className="space-y-6">
            <div className="lore-timeline-row" data-side="left">
              <div className="lore-timeline-node border-dashed border-border bg-card" aria-hidden />
              <div className="rounded-lg border border-dashed border-border/90 bg-background/50 p-3 text-xs font-medium text-muted-foreground">
                {t('workspace.lore.chronicle.epochOne')}
              </div>
            </div>

            <div className="lore-timeline-row" data-side="right">
              <div className="lore-timeline-node border-primary bg-primary" aria-hidden />
              <div className="lore-note-card space-y-2.5 border-primary/40 p-4">
                <p className="text-sm text-muted-foreground">
                  {layer === 'story'
                    ? t('workspace.lore.chronicle.emptyStoryHint')
                    : t('workspace.lore.chronicle.emptyHint')}
                </p>
                {isGm ? (
                  <Button
                    type="button"
                    className="min-h-11 gap-1.5"
                    data-testid="lore-timeline-first-event-cta"
                    onClick={openCreate}
                  >
                    <Plus size={16} aria-hidden />
                    {t('workspace.lore.chronicle.firstEventCta')}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="lore-timeline-row" data-side="left">
              <div className="lore-timeline-node border-dashed border-border bg-card" aria-hidden />
              <div className="rounded-lg border border-dashed border-border/90 bg-background/50 p-3 text-xs font-medium text-muted-foreground">
                {t('workspace.lore.chronicle.epochTwo')}
              </div>
            </div>

            <div className="lore-timeline-row" data-side="right">
              <div className="lore-timeline-node border-dashed border-border bg-card" aria-hidden />
              <div className="rounded-lg border border-dashed border-border/90 bg-background/50 p-3 text-xs font-medium text-muted-foreground">
                {t('workspace.lore.chronicle.epochNow')}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {visible.map((e, idx) => (
              <article
                key={e.id}
                className="lore-timeline-row"
                data-side={idx % 2 === 0 ? 'left' : 'right'}
                data-testid={`lore-event-card-${e.id}`}
              >
                <span className={`lore-timeline-node ${eventDotClass(e.eventType)}`} aria-hidden />
                <div className="lore-note-card space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold uppercase tracking-wide text-cyan-800 dark:text-cyan-300">
                        {e.startDisplay || e.startSortKey}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold tracking-tight">{e.title}</h3>
                    </div>
                    {isGm ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 gap-1"
                        data-testid={`lore-event-edit-${e.id}`}
                        onClick={() => openEdit(e)}
                      >
                        <PencilSimple size={14} aria-hidden />
                        {t('workspace.lore.common.edit')}
                      </Button>
                    ) : null}
                  </div>
                  {e.description ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                      {e.description}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">
                      {catLabels[e.eventType] ?? e.eventType}
                    </Badge>
                    <VisibilityChip visibility={e.visibility} labels={visibilityLabels} />
                    {e.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">#{tag}</Badge>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {layer === 'story' && visible.length > 0 ? (
        <div className="lore-graph-stage overflow-x-auto p-4">
          <svg
            viewBox={`0 0 ${Math.max(400, visible.length * 130)} 140`}
            style={{ minWidth: `${Math.max(400, visible.length * 130)}px` }}
            className="relative z-[1] h-32 w-full"
            aria-hidden
          >
            {visible.map((e, index) => {
              const x = 65 + index * 130;
              const next = visible[index + 1];
              const x2 = next ? 65 + (index + 1) * 130 : x;
              return (
                <g key={e.id}>
                  {next ? (
                    <line x1={x + 14} y1={60} x2={x2 - 14} y2={60} className="stroke-primary/55" strokeWidth={2} strokeDasharray="4 4" />
                  ) : null}
                  <circle cx={x} cy={60} r={13} className="fill-primary/25 stroke-primary" strokeWidth={2} />
                  <text x={x} y={92} textAnchor="middle" className="fill-foreground" fontSize={10}>
                    {(e.title || '').slice(0, 14)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : null}

      <LoreChronicleEventModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        sagaPublicId={sagaPublicId}
        event={editing}
        defaultLayer={layer}
        calendars={calendars}
        ages={ages}
        onSaved={() => void reload()}
      />
    </div>
  );
}
