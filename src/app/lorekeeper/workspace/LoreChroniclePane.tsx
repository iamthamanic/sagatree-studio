/**
 * LoreChroniclePane — World history + Actual-Play Storygraph (transcript ↔ 15-min chunks).
 * Location: src/app/lorekeeper/workspace/LoreChroniclePane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CalendarBlank,
  CaretDown,
  CaretUp,
  ClockCounterClockwise,
  Path,
  PencilSimple,
  Plus,
  Sparkle,
  UsersThree,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Badge } from '../../../shared/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type {
  LoreAge,
  LoreCalendar,
  LoreEvent,
  LoreStoryChunk,
  LoreStoryRosterEntry,
} from '../../../domains/lorekeeper';
import { isLoreLiveLogPayload, parseLoreLiveLog } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { toast } from 'sonner';
import { ChronicleLayerIcon, IconWell, VaultEmpty } from './lore-visual';
import { LoreRichTextEditor } from './LoreRichTextEditor';
import { LoreLiveLogView } from './LoreLiveLogView';
import './lorekeeper-craft.css';

export type ChronicleLayer = 'history' | 'story';
type StoryView = 'summary' | 'live';

function isStoryEvent(e: LoreEvent): boolean {
  const t = (e.eventType || 'history').toLowerCase();
  return t === 'story' || t === 'session' || t === 'played' || t === 'campaign';
}

function formatMinute(m: number): string {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeChunks(chunks: readonly LoreStoryChunk[] | undefined): LoreStoryChunk[] {
  return [...(chunks ?? [])].sort((a, b) => a.startMinute - b.startMinute);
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
  const [transcript, setTranscript] = useState('');
  const [year, setYear] = useState('100');
  const [calendarName, setCalendarName] = useState('Weltkalender');
  const [composerOpen, setComposerOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [storyViewById, setStoryViewById] = useState<Record<string, StoryView>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editTranscript, setEditTranscript] = useState('');
  const [editChunks, setEditChunks] = useState<LoreStoryChunk[]>([]);
  const [busy, setBusy] = useState(false);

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
        transcriptMarkdown: layer === 'story' ? transcript : undefined,
        startSortKey: sortKey,
        startDisplay: layer === 'story' ? `Session ${y}` : `Jahr ${y}`,
        calendarId: calendars[0]?.id ?? null,
        ageId: ages[0]?.id ?? null,
        eventType: layer === 'story' ? 'story' : 'history',
      });
      setTitle('');
      setDescription('');
      setTranscript('');
      setComposerOpen(false);
      toast.success(layer === 'story' ? 'Story-Knoten angelegt' : 'Weltereignis angelegt');
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler');
    }
  };

  const startEdit = (event: LoreEvent) => {
    setEditingId(event.id);
    setExpandedId(event.id);
    setEditTitle(event.title);
    setEditSummary(event.description);
    setEditTranscript(event.transcriptMarkdown || '');
    setEditChunks(
      normalizeChunks(event.storyChunks).length
        ? normalizeChunks(event.storyChunks)
        : [
            { startMinute: 0, endMinute: 15, title: 'Chunk 1', summary: '' },
            { startMinute: 15, endMinute: 30, title: 'Chunk 2', summary: '' },
            { startMinute: 30, endMinute: 45, title: 'Chunk 3', summary: '' },
            { startMinute: 45, endMinute: 60, title: 'Chunk 4', summary: '' },
          ],
    );
    setStoryViewById((prev) => ({ ...prev, [event.id]: 'live' }));
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setBusy(true);
    try {
      await loreApi.updateEvent(sagaPublicId, editingId, {
        title: editTitle.trim(),
        description: editSummary,
        transcriptMarkdown: editTranscript,
        storyChunks: editChunks,
      });
      toast.success('Session gespeichert');
      setEditingId(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  const storyView = (id: string): StoryView => storyViewById[id] ?? 'summary';

  return (
    <div className="lore-vault space-y-4" data-lorekeeper-chronicle>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconWell icon={ClockCounterClockwise} size={20} />
          <div>
            <h2 className="text-base font-semibold tracking-tight">Chronik</h2>
            <p className="max-w-xl text-sm text-muted-foreground">
              Weltgeschichte und Storygraph: Live-Log (Tisch, Würfel, GM-als-NPC) plus
              15-Minuten-Zusammenfassungen.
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
        </div>
      ) : null}

      {isGm && composerOpen ? (
        <div className="lore-doc-side lore-pane-enter space-y-3 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkle size={16} className="text-primary" aria-hidden />
            {layer === 'story' ? 'Story-Knoten anlegen' : 'Ereignis anlegen'}
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]">
            <Input
              className="min-h-11 !bg-background shadow-none dark:!bg-background"
              placeholder="Titel"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Input
              className="min-h-11 !bg-background shadow-none dark:!bg-background"
              placeholder={layer === 'story' ? 'Nr.' : 'Jahr'}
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
          </div>
          <Textarea
            className="min-h-20 !bg-background shadow-none dark:!bg-background"
            placeholder={layer === 'story' ? 'Kurzfassung der Folge' : 'Beschreibung (optional)'}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          {layer === 'story' ? (
            <div>
              <p className="mb-2 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                Live-Log
              </p>
              <LoreRichTextEditor
                value={transcript}
                onChange={setTranscript}
                placeholder="Live-Log JSON (lore-live-log-v1) oder freier Text"
                minHeightClass="min-h-[14rem]"
                ariaLabel="Session Live-Log"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {layer === 'history' ? (
        <>
          {ages.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {ages.map((a) => (
                <span key={a.id} className="lore-age-chip">
                  <ClockCounterClockwise size={14} aria-hidden />
                  {a.name}
                </span>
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
                <article key={e.id} className="lore-chronicle-card">
                  <span className="lore-chronicle-dot" aria-hidden />
                  <p className="text-xs font-semibold tracking-[0.06em] text-primary uppercase">
                    {e.startDisplay || e.startSortKey}
                  </p>
                  <h3 className="mt-1 text-base font-semibold tracking-tight">{e.title}</h3>
                  {e.description ? (
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{e.description}</p>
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
          hint="Sessions mit Spieler:innen, NPCs, Live-Log und 15-Minuten-Chunks."
          actionLabel={isGm ? 'Story-Knoten' : undefined}
          onAction={isGm ? () => setComposerOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          <ol className="lore-story-cards">
            {visible.map((e, index) => {
              const open = expandedId === e.id;
              const editing = editingId === e.id;
              const view = storyView(e.id);
              const chunks = normalizeChunks(e.storyChunks);
              const roster = (e.storyRoster ?? []) as LoreStoryRosterEntry[];
              return (
                <li key={e.id} className="lore-story-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="secondary" className="gap-1">
                      <Path size={12} aria-hidden />
                      Session {index + 1}
                    </Badge>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {e.startDisplay || e.startSortKey}
                      </span>
                      {isGm ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-9 px-2"
                          onClick={() => (editing ? setEditingId(null) : startEdit(e))}
                        >
                          <PencilSimple size={14} className="mr-1" aria-hidden />
                          {editing ? 'Abbruch' : 'Bearbeiten'}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-9 px-2"
                        onClick={() => setExpandedId(open ? null : e.id)}
                      >
                        {open ? <CaretUp size={14} aria-hidden /> : <CaretDown size={14} aria-hidden />}
                        <span className="ml-1">{open ? 'Einklappen' : 'Öffnen'}</span>
                      </Button>
                    </div>
                  </div>

                  <h3 className="mt-2 text-base font-semibold leading-snug">{e.title}</h3>
                  {e.description && !open ? (
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {e.description}
                    </p>
                  ) : null}

                  {roster.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <UsersThree size={14} className="text-muted-foreground" aria-hidden />
                      {roster
                        .filter((r) => r.role === 'gm' || r.role === 'player')
                        .map((r) => (
                          <Badge key={`${r.role}-${r.characterName}`} variant="outline" className="gap-1">
                            {r.role === 'gm'
                              ? `${r.playerName} · GM`
                              : `${r.playerName} · ${r.characterName}`}
                          </Badge>
                        ))}
                    </div>
                  ) : null}

                  {editing ? (
                    <div className="mt-3 space-y-3">
                      <Input
                        className="min-h-11 !bg-background shadow-none dark:!bg-background"
                        value={editTitle}
                        onChange={(ev) => setEditTitle(ev.target.value)}
                        aria-label="Session-Titel"
                      />
                      <label className="lore-field">
                        <span>Folgen-Kurzfassung</span>
                        <Textarea
                          className="min-h-20 !bg-background shadow-none dark:!bg-background"
                          value={editSummary}
                          onChange={(ev) => setEditSummary(ev.target.value)}
                        />
                      </label>
                      <div className="space-y-2">
                        <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                          15-Minuten-Chunks
                        </p>
                        {editChunks.map((chunk, i) => (
                          <div key={`${chunk.startMinute}-${i}`} className="lore-chunk-edit space-y-2 rounded-lg border border-border p-3">
                            <div className="grid gap-2 sm:grid-cols-[5.5rem_5.5rem_1fr]">
                              <Input
                                type="number"
                                className="min-h-11 !bg-background"
                                value={chunk.startMinute}
                                aria-label="Start Minute"
                                onChange={(ev) => {
                                  const next = [...editChunks];
                                  next[i] = { ...chunk, startMinute: Number(ev.target.value) || 0 };
                                  setEditChunks(next);
                                }}
                              />
                              <Input
                                type="number"
                                className="min-h-11 !bg-background"
                                value={chunk.endMinute}
                                aria-label="Ende Minute"
                                onChange={(ev) => {
                                  const next = [...editChunks];
                                  next[i] = { ...chunk, endMinute: Number(ev.target.value) || 0 };
                                  setEditChunks(next);
                                }}
                              />
                              <Input
                                className="min-h-11 !bg-background"
                                value={chunk.title}
                                aria-label="Chunk-Titel"
                                onChange={(ev) => {
                                  const next = [...editChunks];
                                  next[i] = { ...chunk, title: ev.target.value };
                                  setEditChunks(next);
                                }}
                              />
                            </div>
                            <Textarea
                              className="min-h-20 !bg-background"
                              value={chunk.summary}
                              placeholder="Was passierte in diesen 15 Minuten?"
                              onChange={(ev) => {
                                const next = [...editChunks];
                                next[i] = { ...chunk, summary: ev.target.value };
                                setEditChunks(next);
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <div>
                        <p className="mb-2 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                          Live-Log
                        </p>
                        {isLoreLiveLogPayload(editTranscript) ? (
                          <Textarea
                            className="min-h-[18rem] font-mono text-xs !bg-background shadow-none dark:!bg-background"
                            value={editTranscript}
                            onChange={(ev) => setEditTranscript(ev.target.value)}
                            aria-label="Session Live-Log bearbeiten"
                          />
                        ) : (
                          <LoreRichTextEditor
                            value={editTranscript}
                            onChange={setEditTranscript}
                            placeholder="Live-Log JSON (lore-live-log-v1) …"
                            minHeightClass="min-h-[18rem]"
                            ariaLabel="Session Live-Log bearbeiten"
                          />
                        )}
                      </div>
                      <Button
                        type="button"
                        className="min-h-11"
                        disabled={busy || !editTitle.trim()}
                        onClick={() => void saveEdit()}
                      >
                        Speichern
                      </Button>
                    </div>
                  ) : open ? (
                    <div className="mt-3 space-y-3">
                      {e.description ? (
                        <p className="text-sm leading-relaxed text-muted-foreground">{e.description}</p>
                      ) : null}
                      <Tabs
                        value={view}
                        onValueChange={(v) =>
                          setStoryViewById((prev) => ({ ...prev, [e.id]: v as StoryView }))
                        }
                      >
                        <TabsList aria-label="Session-Ansicht" className="h-11">
                          <TabsTrigger value="summary" className="min-h-9 px-3">
                            Zusammenfassung
                          </TabsTrigger>
                          <TabsTrigger value="live" className="min-h-9 px-3">
                            Live-Log
                          </TabsTrigger>
                        </TabsList>
                      </Tabs>

                      {view === 'summary' ? (
                        chunks.length === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            Noch keine 15-Minuten-Chunks — Bearbeiten öffnet den Editor.
                          </p>
                        ) : (
                          <ol className="lore-chunk-list space-y-2">
                            {chunks.map((chunk) => (
                              <li key={`${e.id}-${chunk.startMinute}`} className="lore-chunk-card">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-semibold tracking-[0.06em] text-primary uppercase">
                                    {formatMinute(chunk.startMinute)}–{formatMinute(chunk.endMinute)}
                                  </p>
                                  <Badge variant="secondary">{chunk.title}</Badge>
                                </div>
                                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                                  {chunk.summary}
                                </p>
                              </li>
                            ))}
                          </ol>
                        )
                      ) : (() => {
                          const live = parseLoreLiveLog(e.transcriptMarkdown);
                          if (live) {
                            return <LoreLiveLogView entries={live} roster={roster} />;
                          }
                          if (e.transcriptMarkdown?.trim()) {
                            return (
                              <div className="lore-transcript">
                                <div
                                  className="lore-rte-prose lore-transcript-body lore-transcript-lines"
                                  dangerouslySetInnerHTML={{
                                    __html: /<\/?[a-z]/i.test(e.transcriptMarkdown)
                                      ? e.transcriptMarkdown
                                      : e.transcriptMarkdown
                                          .split(/\n{2,}/)
                                          .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
                                          .join(''),
                                  }}
                                />
                              </div>
                            );
                          }
                          return (
                            <p className="text-sm text-muted-foreground">
                              Noch kein Live-Log — Bearbeiten öffnet den Editor.
                            </p>
                          );
                        })()}

                      {roster.filter((r) => r.role === 'npc').length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          <span className="text-xs text-muted-foreground">NPCs / Kreaturen:</span>
                          {roster
                            .filter((r) => r.role === 'npc')
                            .map((r) => (
                              <Badge key={r.characterName} variant="outline">
                                {r.characterName}
                              </Badge>
                            ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {visible.length > 1 ? (
            <div className="lore-story-rail" aria-hidden>
              {visible.map((e, index) => (
                <div key={e.id} className="lore-story-rail__step">
                  <span className="lore-story-rail__node">{index + 1}</span>
                  {index < visible.length - 1 ? <span className="lore-story-rail__line" /> : null}
                  <span className="lore-story-rail__label">{(e.title || '').slice(0, 22)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
