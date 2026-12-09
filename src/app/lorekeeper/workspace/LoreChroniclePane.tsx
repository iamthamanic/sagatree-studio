/**
 * LoreChroniclePane — World history timeline + played Storygraph (VVD-like).
 * Location: src/app/lorekeeper/workspace/LoreChroniclePane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CalendarBlank,
  ClockCounterClockwise,
  Path,
  Plus,
  Sparkle,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type { LoreAge, LoreCalendar, LoreEvent } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { toast } from 'sonner';
import { ChronicleLayerIcon, IconWell, PanelHead, VaultEmpty } from './lore-visual';
import './lorekeeper-craft.css';

export type ChronicleLayer = 'history' | 'story';

function isStoryEvent(e: LoreEvent): boolean {
  const t = (e.eventType || 'history').toLowerCase();
  return t === 'story' || t === 'session' || t === 'played' || t === 'campaign';
}

export function LoreChroniclePane({
  sagaPublicId,
  isGm,
}: {
  sagaPublicId: string;
  isGm: boolean;
}) {
  const [calendars, setCalendars] = useState<LoreCalendar[]>([]);
  const [ages, setAges] = useState<LoreAge[]>([]);
  const [events, setEvents] = useState<LoreEvent[]>([]);
  const [layer, setLayer] = useState<ChronicleLayer>('history');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [year, setYear] = useState('100');
  const [calendarName, setCalendarName] = useState('Weltkalender');
  const [composerOpen, setComposerOpen] = useState(false);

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

  const historyEvents = useMemo(
    () => events.filter((e) => !isStoryEvent(e)).sort((a, b) => a.startSortKey.localeCompare(b.startSortKey)),
    [events],
  );
  const storyEvents = useMemo(
    () => events.filter((e) => isStoryEvent(e)).sort((a, b) => a.startSortKey.localeCompare(b.startSortKey)),
    [events],
  );

  const visible = layer === 'history' ? historyEvents : storyEvents;

  const createEvent = async () => {
    if (!title.trim()) return;
    try {
      const y = Number(year) || 0;
      const sortKey = `${String(y).padStart(8, '0')}-${layer === 'story' ? '900' : '001'}-001`;
      await loreApi.createEvent(sagaPublicId, {
        title: title.trim(),
        description: description.trim() || undefined,
        startSortKey: sortKey,
        startDisplay: layer === 'story' ? `Session / Jahr ${y}` : `Jahr ${y}`,
        calendarId: calendars[0]?.id ?? null,
        ageId: ages[0]?.id ?? null,
        eventType: layer === 'story' ? 'story' : 'history',
      });
      setTitle('');
      setDescription('');
      setComposerOpen(false);
      toast.success(layer === 'story' ? 'Story-Knoten angelegt' : 'Weltereignis angelegt');
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler');
    }
  };

  return (
    <div className="lore-vault space-y-4" data-lorekeeper-chronicle>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconWell icon={ClockCounterClockwise} size={20} />
          <div>
            <h2 className="text-base font-semibold tracking-tight">Chronik</h2>
            <p className="max-w-xl text-sm text-muted-foreground">
              Zwei Schichten: die kanonische Weltgeschichte und der Storygraph dessen, was am Tisch
              wirklich passiert ist.
            </p>
          </div>
        </div>
        <Tabs value={layer} onValueChange={(v) => setLayer(v as ChronicleLayer)}>
          <TabsList aria-label="Chronik-Schicht" className="h-11">
            <TabsTrigger value="history" className="min-h-9 gap-1.5 px-3" data-chronicle-layer="history">
              <ChronicleLayerIcon layer="history" />
              Weltgeschichte
            </TabsTrigger>
            <TabsTrigger value="story" className="min-h-9 gap-1.5 px-3" data-chronicle-layer="story">
              <ChronicleLayerIcon layer="story" />
              Storygraph
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isGm ? (
        <div className="lore-toolbar">
          {layer === 'history' && calendars.length === 0 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void (async () => {
                  try {
                    const cal = await loreApi.createCalendar(sagaPublicId, {
                      name: calendarName.trim() || 'Weltkalender',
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
              <CalendarBlank size={16} className="mr-1.5" aria-hidden />
              Kalender anlegen
            </Button>
          ) : null}
          {composerOpen || visible.length > 0 ? (
            <Button
              type="button"
              className="min-h-11"
              variant={composerOpen ? 'outline' : 'default'}
              onClick={() => setComposerOpen((v) => !v)}
            >
              <Plus size={16} className="mr-1.5" aria-hidden />
              {composerOpen
                ? 'Schließen'
                : layer === 'story'
                  ? 'Story-Knoten'
                  : 'Ereignis anlegen'}
            </Button>
          ) : null}
        </div>
      ) : null}

      {isGm && composerOpen ? (
        <div className="lore-composer lore-pane-enter">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Sparkle size={16} className="text-primary" aria-hidden />
            {layer === 'story' ? 'Story-Knoten anlegen' : 'Ereignis anlegen'}
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]">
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
              onClick={() => void createEvent()}
            >
              <Plus size={16} className="mr-1.5" aria-hidden />
              Anlegen
            </Button>
            <Textarea
              className="min-h-20 sm:col-span-3"
              placeholder="Beschreibung (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      {layer === 'history' ? (
        <>
          {ages.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {ages.map((a) => (
                <Badge key={a.id} variant="secondary" className="gap-1.5 py-1.5">
                  <ClockCounterClockwise size={12} aria-hidden />
                  {a.name}
                </Badge>
              ))}
            </div>
          ) : null}

          {visible.length === 0 ? (
            <VaultEmpty
              icon={ClockCounterClockwise}
              title="Weltgeschichte ist leer"
              hint="Lege Epochen und kanonische Ereignisse an — Mythen, Kriege, Gründungen."
              actionLabel={isGm ? 'Ereignis anlegen' : undefined}
              onAction={isGm ? () => setComposerOpen(true) : undefined}
            />
          ) : (
            <div className="lore-timeline-rail space-y-3">
              {visible.map((e) => (
                <article key={e.id} className="lore-note-card relative p-4">
                  <span className="absolute -left-[1.35rem] top-5 size-3 rounded-full border-2 border-background bg-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_25%,transparent)]" />
                  <p className="text-xs font-medium uppercase tracking-wide text-primary">
                    {e.startDisplay || e.startSortKey}
                  </p>
                  <h3 className="mt-1 text-base font-semibold tracking-tight">
                    <span className="lore-vault-slash">/</span>
                    {e.title}
                  </h3>
                  {e.description ? (
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {e.description}
                    </p>
                  ) : null}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <Badge variant="outline">Weltgeschichte</Badge>
                    {e.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : visible.length === 0 ? (
        <VaultEmpty
          icon={Path}
          title="Storygraph ist leer"
          hint="Was ist am Tisch passiert? Sessions und Wendepunkte werden hier zur erzählten Spur."
        />
      ) : (
        <div className="space-y-3">
          <div className="lore-story-flow">
            {visible.map((e, index) => (
              <article key={e.id} className="lore-story-node">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <Badge variant="secondary" className="gap-1">
                    <Path size={12} aria-hidden />
                    #{index + 1}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {e.startDisplay || e.startSortKey}
                  </span>
                </div>
                <h3 className="font-semibold leading-snug">
                  <span className="lore-vault-slash">/</span>
                  {e.title}
                </h3>
                {e.description ? (
                  <p className="mt-1 text-sm text-muted-foreground line-clamp-4">{e.description}</p>
                ) : null}
              </article>
            ))}
          </div>
          <div className="lore-graph-stage p-4">
            <svg viewBox="0 0 800 160" className="relative z-[1] h-36 w-full" aria-hidden>
              {visible.map((e, index) => {
                const x = 60 + index * Math.min(140, 680 / Math.max(visible.length - 1, 1));
                const next = visible[index + 1];
                const x2 = next
                  ? 60 + (index + 1) * Math.min(140, 680 / Math.max(visible.length - 1, 1))
                  : x;
                return (
                  <g key={e.id}>
                    {next ? (
                      <line
                        x1={x + 16}
                        y1={70}
                        x2={x2 - 16}
                        y2={70}
                        className="stroke-primary/50"
                        strokeWidth={2}
                        strokeDasharray="4 4"
                      />
                    ) : null}
                    <circle cx={x} cy={70} r={14} className="fill-primary/25 stroke-primary" strokeWidth={2} />
                    <text x={x} y={100} textAnchor="middle" className="fill-foreground" fontSize={10}>
                      /{(e.title || '').slice(0, 14)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
