/**
 * LorekeeperWorkspace — Saga Welt → Lorekeeper panes (wiki / relationships / chronicle / canvas / notes).
 * Location: src/app/lorekeeper/workspace/LorekeeperWorkspace.tsx
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  BookOpen,
  CirclesThree,
  ClockCounterClockwise,
  Cursor,
  HandGrabbing,
  MagnifyingGlass,
  Minus,
  NotePencil,
  Plus,
  PushPin,
  SquaresFour,
  TextT,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Textarea } from '../../../shared/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import { Badge } from '../../../shared/ui/badge';
import type {
  LoreNote,
  LoreCanvasBoard,
  LoreCanvasNode,
  LoreCanvasEdge,
  LorekeeperPaneId,
  LoreCategory,
  LoreEntityType,
  LoreSagaMember,
  LoreWorldSettings,
} from '../../../domains/lorekeeper';
import { LOREKEEPER_PANES } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { useAuth } from '../../../lib/auth-context';
import { useLocale } from '../../../lib/i18n';
import { toast } from 'sonner';
import { LoreWikiPane } from './LoreWikiPane';
import { LoreRelationshipsPane } from './LoreRelationshipsPane';
import { LoreChroniclePane } from './LoreChroniclePane';
import { LoreWorldSettingsBar } from './LoreWorldSettingsBar';
import { IconWell, PanelHead, VaultEmpty } from './lore-visual';
import './lorekeeper-craft.css';

const PANE_META: Record<
  LorekeeperPaneId,
  { label: string; icon: typeof BookOpen }
> = {
  wiki: { label: 'Wiki', icon: BookOpen },
  relationships: { label: 'Beziehungen', icon: CirclesThree },
  chronicle: { label: 'Chronik', icon: ClockCounterClockwise },
  canvas: { label: 'Canvas', icon: SquaresFour },
  notes: { label: 'Notizen', icon: NotePencil },
};

export type LorekeeperWorkspaceProps = {
  sagaPublicId: string;
  pane?: LorekeeperPaneId;
  onPaneChange?: (pane: LorekeeperPaneId) => void;
};

export function LorekeeperWorkspace({
  sagaPublicId,
  pane = 'wiki',
  onPaneChange,
}: LorekeeperWorkspaceProps) {
  const { t } = useLocale();
  const [active, setActive] = useState<LorekeeperPaneId>(pane);
  const [isGm, setIsGm] = useState(false);
  const [categories, setCategories] = useState<LoreCategory[]>([]);
  const [entityTypes, setEntityTypes] = useState<LoreEntityType[]>([]);
  const [relationTypes, setRelationTypes] = useState<string[]>([]);
  const [worldSettings, setWorldSettings] = useState<LoreWorldSettings | null>(null);
  const [members, setMembers] = useState<LoreSagaMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActive(pane);
  }, [pane]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const boot = await loreApi.fetchLoreBootstrap(sagaPublicId);
        if (cancelled) return;
        setCategories(boot.categories);
        setEntityTypes(boot.entityTypes);
        setRelationTypes(boot.relationTypes);
        setWorldSettings(boot.worldSettings ?? null);
        setMembers(boot.members ?? []);
        setIsGm(boot.access.isGm);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t('workspace.lore.loadError'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId]);

  const changePane = (next: LorekeeperPaneId) => {
    setActive(next);
    onPaneChange?.(next);
  };

  if (loading) {
    return (
      <div className="p-4 text-sm text-muted-foreground" data-lorekeeper-loading>
        {t('workspace.lore.loading')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 p-4" data-lorekeeper-error role="alert">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          {t('workspace.lore.retry')}
        </Button>
      </div>
    );
  }

  return (
    <div
      className="lore-vault flex min-h-0 flex-col gap-4"
      data-lorekeeper-workspace
      data-au-surface="lorekeeper"
    >
      <Tabs
        value={active}
        onValueChange={(v) => changePane(v as LorekeeperPaneId)}
        className="@container w-full min-w-0"
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 @[40rem]:grid-cols-5">
          {LOREKEEPER_PANES.map((id) => {
            const meta = PANE_META[id];
            const Icon = meta.icon;
            const paneLabel = t(`workspace.lore.panes.${id}`);
            return (
              <TabsTrigger
                key={id}
                value={id}
                className="min-h-11 gap-1.5"
                data-lorekeeper-pane={id}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{paneLabel}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {worldSettings ? (
        <LoreWorldSettingsBar
          sagaPublicId={sagaPublicId}
          worldSettings={worldSettings}
          onChange={setWorldSettings}
        />
      ) : null}

      {active === 'wiki' ? (
        <LoreWikiPane
          sagaPublicId={sagaPublicId}
          categories={categories}
          entityTypes={entityTypes}
          isGm={isGm}
          members={members}
          onCategoriesChange={setCategories}
          onEntityTypesChange={setEntityTypes}
        />
      ) : null}
      {active === 'relationships' ? (
        <LoreRelationshipsPane
          sagaPublicId={sagaPublicId}
          relationTypes={relationTypes}
          isGm={isGm}
        />
      ) : null}
      {active === 'chronicle' ? (
        <LoreChroniclePane sagaPublicId={sagaPublicId} isGm={isGm} />
      ) : null}
      {active === 'canvas' ? <CanvasPane sagaPublicId={sagaPublicId} /> : null}
      {active === 'notes' ? <NotesPane sagaPublicId={sagaPublicId} /> : null}
    </div>
  );
}

type NoteDateFilter = 'all' | '7d' | '30d' | 'created_desc' | 'updated_desc';

function NotesPane({ sagaPublicId }: { sagaPublicId: string }) {
  const { user } = useAuth();
  const [items, setItems] = useState<LoreNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [q, setQ] = useState('');
  const [authorFilter, setAuthorFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<NoteDateFilter>('all');
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    setItems(await loreApi.listNotes(sagaPublicId));
  };

  useEffect(() => {
    void reload().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Notizen fehlgeschlagen'),
    );
  }, [sagaPublicId]);

  const authors = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of items) {
      const label =
        n.ownerUserId === user?.id
          ? `Ich (${user.email ?? 'du'})`
          : n.ownerUserId.slice(0, 8);
      map.set(n.ownerUserId, label);
    }
    return [...map.entries()];
  }, [items, user?.email, user?.id]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const now = Date.now();
    let rows = [...items];
    if (needle) {
      rows = rows.filter(
        (n) =>
          n.title.toLowerCase().includes(needle) ||
          n.bodyMarkdown.toLowerCase().includes(needle) ||
          n.tags.some((t) => t.toLowerCase().includes(needle)),
      );
    }
    if (authorFilter !== 'all') {
      rows = rows.filter((n) => n.ownerUserId === authorFilter);
    }
    if (dateFilter === '7d' || dateFilter === '30d') {
      const days = dateFilter === '7d' ? 7 : 30;
      const min = now - days * 86400000;
      rows = rows.filter((n) => new Date(n.updatedAt).getTime() >= min);
    }
    rows.sort((a, b) => {
      if (dateFilter === 'created_desc') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return rows;
  }, [items, q, authorFilter, dateFilter]);

  const openNote = (n: LoreNote) => {
    setSelectedId(n.id);
    setTitle(n.title);
    setBody(n.bodyMarkdown);
  };

  const startNew = () => {
    setSelectedId(null);
    setTitle('');
    setBody('');
  };

  const save = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      if (selectedId) {
        const item = await loreApi.updateNote(sagaPublicId, selectedId, {
          title: title.trim(),
          bodyMarkdown: body,
        });
        setSelectedId(item.id);
        toast.success('Notiz aktualisiert');
      } else {
        const item = await loreApi.createNote(sagaPublicId, {
          title: title.trim(),
          bodyMarkdown: body,
          visibility: 'private',
        });
        setSelectedId(item.id);
        toast.success('Notiz angelegt');
      }
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler');
    } finally {
      setBusy(false);
    }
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
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Volltextsuche in Notizen…"
          />
        </div>
        <label className="lore-field min-w-[8.5rem]">
          <span className="sr-only">Autor</span>
          <select
            value={authorFilter}
            onChange={(e) => setAuthorFilter(e.target.value)}
            aria-label="Autor filtern"
          >
            <option value="all">Autor: Alle</option>
            {authors.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="lore-field min-w-[10.5rem]">
          <span className="sr-only">Zeit</span>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as NoteDateFilter)}
            aria-label="Zeit filtern"
          >
            <option value="all">Zeit: Alle</option>
            <option value="updated_desc">Zuletzt bearbeitet</option>
            <option value="created_desc">Zuletzt angelegt</option>
            <option value="7d">7 Tage</option>
            <option value="30d">30 Tage</option>
          </select>
        </label>
        <Button type="button" className="min-h-11" onClick={startNew}>
          <Plus size={16} className="mr-1.5" aria-hidden />
          Neu
        </Button>
      </div>

      <div className="lore-workstation" data-layout="notes">
        {filtered.length === 0 ? (
          <VaultEmpty
            icon={NotePencil}
            title={items.length === 0 ? 'Keine Notizen' : 'Keine Treffer'}
            hint={
              items.length === 0
                ? 'Schnelle GM-/Spieler-Notizen — später wieder bearbeiten und filtern.'
                : 'Suche oder Filter anpassen.'
            }
          />
        ) : (
          <ul className="space-y-2">
            {filtered.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="lore-sticky w-full p-3 text-left"
                  data-active={selectedId === n.id ? 'true' : 'false'}
                  onClick={() => openNote(n)}
                >
                  <div className="flex items-start justify-between gap-2">
                  <p className="flex items-center gap-2 font-semibold tracking-tight">
                    <IconWell icon={NotePencil} size={14} />
                    <span>
                      <span className="lore-vault-slash">/</span>
                      {n.title}
                    </span>
                  </p>
                    {n.pinned ? (
                      <Badge className="gap-1 shrink-0">
                        <PushPin size={12} aria-hidden />
                        Pin
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {n.bodyMarkdown || '—'}
                  </p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Angelegt {new Date(n.createdAt).toLocaleString('de-DE')} · Bearbeitet{' '}
                    {new Date(n.updatedAt).toLocaleString('de-DE')}
                    {n.ownerUserId === user?.id ? ' · du' : ''}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="lore-composer lore-pane-enter">
          <PanelHead
            icon={NotePencil}
            title={selectedId ? 'Notiz bearbeiten' : 'Notiz anlegen'}
            meta={selectedId ? 'Änderungen speichern' : 'Privat'}
          />
          <label className="lore-field">
            <span>Titel</span>
            <Input
              className="min-h-11"
              placeholder="Titel"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="lore-field">
            <span>Inhalt</span>
            <Textarea
              className="min-h-40"
              placeholder="Notiz"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <Button
            type="button"
            className="min-h-11 w-full"
            disabled={!title.trim() || busy}
            onClick={() => void save()}
          >
            {selectedId ? 'Speichern' : 'Anlegen'}
          </Button>
        </div>
      </div>
    </div>
  );
}

type CanvaTool = 'select' | 'pan' | 'text';

function CanvasPane({ sagaPublicId }: { sagaPublicId: string }) {
  const [boards, setBoards] = useState<LoreCanvasBoard[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<LoreCanvasNode[]>([]);
  const [edges, setEdges] = useState<LoreCanvasEdge[]>([]);
  const [tool, setTool] = useState<CanvaTool>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const panOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const reloadBoards = async () => {
    const rows = await loreApi.listBoards(sagaPublicId);
    setBoards(rows);
    if (!activeBoardId && rows[0]) setActiveBoardId(rows[0].id);
  };

  const reloadBoard = async (boardId: string) => {
    const bundle = await loreApi.getBoard(sagaPublicId, boardId);
    setNodes(bundle.nodes);
    setEdges(bundle.edges);
  };

  useEffect(() => {
    void reloadBoards().catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Canvas fehlgeschlagen'),
    );
  }, [sagaPublicId]);

  useEffect(() => {
    if (!activeBoardId) return;
    void reloadBoard(activeBoardId).catch((err) =>
      toast.error(err instanceof Error ? err.message : 'Board fehlgeschlagen'),
    );
  }, [activeBoardId, sagaPublicId]);

  const ensureBoard = async () => {
    if (activeBoardId) return activeBoardId;
    const board = await loreApi.createBoard(sagaPublicId, {
      title: 'Ideenboard',
      visibility: 'private',
    });
    setActiveBoardId(board.id);
    await reloadBoards();
    return board.id;
  };

  const addTextCard = async () => {
    try {
      const boardId = await ensureBoard();
      const centerX = (180 - pan.x) / zoom;
      const centerY = (140 - pan.y) / zoom;
      await loreApi.upsertCanvasNode(sagaPublicId, boardId, {
        kind: 'text',
        title: 'Karte',
        body: 'Neue Idee',
        x: centerX + nodes.length * 18,
        y: centerY + nodes.length * 12,
        width: 180,
        height: 100,
      });
      setTool('select');
      await reloadBoard(boardId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler');
    }
  };

  const onStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tool !== 'pan') return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    setPanning(true);
  };

  const onStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tool === 'pan' && panOrigin.current) {
      const dx = e.clientX - panOrigin.current.x;
      const dy = e.clientY - panOrigin.current.y;
      setPan({ x: panOrigin.current.panX + dx, y: panOrigin.current.panY + dy });
      return;
    }
    const drag = dragRef.current;
    if (tool === 'select' && drag) {
      const dx = (e.clientX - drag.startX) / zoom;
      const dy = (e.clientY - drag.startY) / zoom;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === drag.id ? { ...n, x: drag.origX + dx, y: drag.origY + dy } : n,
        ),
      );
    }
  };

  const onStagePointerUp = async () => {
    panOrigin.current = null;
    setPanning(false);
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !activeBoardId) return;
    const node = nodes.find((n) => n.id === drag.id);
    if (!node) return;
    try {
      await loreApi.upsertCanvasNode(sagaPublicId, activeBoardId, {
        id: node.id,
        kind: node.kind,
        refId: node.refId,
        title: node.title,
        body: node.body,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler');
      await reloadBoard(activeBoardId);
    }
  };

  return (
    <div className="lore-vault space-y-2" data-lorekeeper-canvas>
      <div className="flex flex-wrap items-center gap-2">
        <label className="lore-field min-w-[12rem]">
          <span className="sr-only">Board</span>
          <select
            value={activeBoardId ?? ''}
            onChange={(e) => setActiveBoardId(e.target.value || null)}
            aria-label="Board wählen"
          >
            <option value="">Board wählen…</option>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                /{b.title}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => {
            void (async () => {
              try {
                await ensureBoard();
                toast.success('Board bereit');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Fehler');
              }
            })();
          }}
        >
          <Plus size={16} className="mr-1.5" aria-hidden />
          Board
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 w-10 px-0"
            aria-label="Verkleinern"
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
          >
            <Minus size={16} />
          </Button>
          <span className="min-w-[3.5rem] text-center text-xs tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 w-10 px-0"
            aria-label="Vergrößern"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
          >
            <Plus size={16} />
          </Button>
        </div>
      </div>

      <div className="lore-canva" data-lorekeeper-canvas-surface>
        <div className="lore-canva-rail" role="toolbar" aria-label="Canvas-Werkzeuge">
          <button
            type="button"
            data-active={tool === 'select' ? 'true' : 'false'}
            aria-label="Auswählen"
            onClick={() => setTool('select')}
          >
            <Cursor size={18} />
          </button>
          <button
            type="button"
            data-active={tool === 'pan' ? 'true' : 'false'}
            aria-label="Verschieben"
            onClick={() => setTool('pan')}
          >
            <HandGrabbing size={18} />
          </button>
          <button
            type="button"
            data-active={tool === 'text' ? 'true' : 'false'}
            aria-label="Textkarte"
            onClick={() => {
              setTool('text');
              void addTextCard();
            }}
          >
            <TextT size={18} />
          </button>
        </div>

        <div
          className="lore-canva-stage"
          data-tool={tool}
          data-panning={panning ? 'true' : 'false'}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={() => void onStagePointerUp()}
          onPointerCancel={() => void onStagePointerUp()}
        >
          {!activeBoardId && nodes.length === 0 ? (
            <div className="relative z-[2] flex h-full min-h-[20rem] items-center justify-center p-6">
              <VaultEmpty
                icon={SquaresFour}
                title="Leere Fläche"
                hint="Links Werkzeuge · Textkarte anlegen · Hand zum Schieben."
                actionLabel="Board + Karte"
                onAction={() => void addTextCard()}
              />
            </div>
          ) : null}

          <div
            className="lore-canva-world z-[1]"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {nodes.map((n) => (
              <div
                key={n.id}
                className="lore-sticky absolute p-3"
                style={{
                  left: n.x,
                  top: n.y,
                  width: Math.max(n.width, 160),
                  minHeight: Math.max(n.height, 88),
                  cursor: tool === 'select' ? 'grab' : 'inherit',
                }}
                onPointerDown={(e) => {
                  if (tool !== 'select') return;
                  e.stopPropagation();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  dragRef.current = {
                    id: n.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: n.x,
                    origY: n.y,
                  };
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(n.id);
                }}
              >
                {editingId === n.id ? (
                  <div className="space-y-2" onPointerDown={(e) => e.stopPropagation()}>
                    <Input
                      className="min-h-9"
                      value={n.title}
                      onChange={(e) =>
                        setNodes((prev) =>
                          prev.map((row) =>
                            row.id === n.id ? { ...row, title: e.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Textarea
                      className="min-h-20 text-xs"
                      value={n.body}
                      onChange={(e) =>
                        setNodes((prev) =>
                          prev.map((row) =>
                            row.id === n.id ? { ...row, body: e.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-9"
                      onClick={() => {
                        if (!activeBoardId) return;
                        void loreApi
                          .upsertCanvasNode(sagaPublicId, activeBoardId, {
                            id: n.id,
                            kind: n.kind,
                            refId: n.refId,
                            title: n.title,
                            body: n.body,
                            x: n.x,
                            y: n.y,
                            width: n.width,
                            height: n.height,
                          })
                          .then(() => {
                            setEditingId(null);
                            toast.success('Karte gespeichert');
                          })
                          .catch((err) =>
                            toast.error(err instanceof Error ? err.message : 'Fehler'),
                          );
                      }}
                    >
                      Fertig
                    </Button>
                  </div>
                ) : (
                  <>
                    <p className="text-sm font-semibold">
                      <span className="lore-vault-slash">/</span>
                      {n.title || n.kind}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                      {n.body}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>

          {edges.length > 0 ? (
            <Badge variant="outline" className="absolute bottom-3 left-3 z-[2] backdrop-blur-sm">
              {edges.length} Verbindungen
            </Badge>
          ) : null}
        </div>
      </div>
    </div>
  );
}
