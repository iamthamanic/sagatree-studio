/**
 * LoreRelationshipsPane — zoomable entity graph + editable edges.
 * Location: src/app/lorekeeper/workspace/LoreRelationshipsPane.tsx
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react';
import {
  CirclesThree,
  Graph,
  LinkSimple,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Badge } from '../../../shared/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '../../../shared/ui/select';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type { LoreArticle, LoreRelationship } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { characterService } from '../../../infrastructure/character/character-service';
import { toast } from 'sonner';
import {
  IconWell,
  PanelHead,
  RelationTypeIcon,
  VaultEmpty,
  relationLabel,
} from './lore-visual';
import { LoreEntityPicker, type LoreEntityRef } from './LoreEntityPicker';
import './lorekeeper-craft.css';

const VIEW_W = 800;
const VIEW_H = 440;

export function LoreRelationshipsPane({
  sagaPublicId,
  relationTypes,
  isGm,
}: {
  sagaPublicId: string;
  relationTypes: string[];
  isGm: boolean;
}) {
  const [items, setItems] = useState<LoreRelationship[]>([]);
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [characters, setCharacters] = useState<LoreEntityRef[]>([]);
  const [source, setSource] = useState<LoreEntityRef | null>(null);
  const [target, setTarget] = useState<LoreEntityRef | null>(null);
  const [relationType, setRelationType] = useState(relationTypes[0] ?? 'mentions');
  const [focusMode, setFocusMode] = useState<'all' | 'local'>('all');
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const titleByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of articles) map.set(`lore_article:${a.id}`, a.title);
    for (const c of characters) map.set(`${c.kind}:${c.id}`, c.label);
    return map;
  }, [articles, characters]);

  const entityOptions = useMemo(() => {
    const arts: LoreEntityRef[] = articles.map((a) => ({
      kind: 'lore_article',
      id: a.id,
      label: a.title,
    }));
    return [...characters, ...arts];
  }, [articles, characters]);

  const reload = async () => {
    const focus =
      focusMode === 'local' && source
        ? { kind: source.kind, id: source.id }
        : undefined;
    const [rels, arts, chars] = await Promise.all([
      loreApi.listRelationships(sagaPublicId, focus),
      loreApi.listArticles(sagaPublicId),
      characterService.getUserCharacterSummaries().catch(() => []),
    ]);
    setItems(rels);
    setArticles(arts);
    setCharacters(
      chars.map((c) => ({
        kind: 'character' as const,
        id: c.id,
        label: c.name,
      })),
    );
  };

  useEffect(() => {
    let cancelled = false;
    const focus =
      focusMode === 'local' && source
        ? { kind: source.kind, id: source.id }
        : undefined;
    void (async () => {
      try {
        const [rels, arts, chars] = await Promise.all([
          loreApi.listRelationships(sagaPublicId, focus),
          loreApi.listArticles(sagaPublicId),
          characterService.getUserCharacterSummaries().catch(() => []),
        ]);
        if (cancelled) return;
        setItems(rels);
        setArticles(arts);
        setCharacters(
          chars.map((c) => ({
            kind: 'character' as const,
            id: c.id,
            label: c.name,
          })),
        );
      } catch (err) {
        if (cancelled) return;
        toast.error(err instanceof Error ? err.message : 'Beziehungen fehlgeschlagen');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId, focusMode, source]);

  const layout = useMemo(() => {
    const ids = new Set<string>();
    for (const r of items) {
      ids.add(`${r.sourceKind}:${r.sourceId}`);
      ids.add(`${r.targetKind}:${r.targetId}`);
    }
    const list = [...ids];
    const degree = new Map<string, number>();
    for (const id of list) degree.set(id, 0);
    for (const r of items) {
      const s = `${r.sourceKind}:${r.sourceId}`;
      const t = `${r.targetKind}:${r.targetId}`;
      degree.set(s, (degree.get(s) ?? 0) + 1);
      degree.set(t, (degree.get(t) ?? 0) + 1);
    }
    const positions = new Map<string, { x: number; y: number; r: number }>();
    const n = Math.max(list.length, 1);
    list.forEach((id, index) => {
      const angle = (index / n) * Math.PI * 2 - Math.PI / 2;
      const ring = list.length <= 2 ? 0 : 150 + Math.min(40, list.length);
      const cx = VIEW_W / 2 + Math.cos(angle) * ring;
      const cy = VIEW_H / 2 + Math.sin(angle) * (ring * 0.72);
      const r = 14 + Math.min(12, (degree.get(id) ?? 1) * 2.5);
      positions.set(id, { x: cx, y: cy, r });
    });
    return { list, positions, degree };
  }, [items]);

  const relatedToHover = useMemo(() => {
    if (!hoverNode) return null;
    const set = new Set<string>([hoverNode]);
    for (const r of items) {
      const s = `${r.sourceKind}:${r.sourceId}`;
      const t = `${r.targetKind}:${r.targetId}`;
      if (s === hoverNode) set.add(t);
      if (t === hoverNode) set.add(s);
    }
    return set;
  }, [hoverNode, items]);

  const selectedEdge = items.find((r) => r.id === selectedEdgeId) ?? null;

  const canLink =
    !!source &&
    !!target &&
    !(source.kind === target.kind && source.id === target.id);

  const shortLabel = (key: string) =>
    (titleByKey.get(key) ?? key.split(':')[1] ?? key).slice(0, 28);

  const clampZoom = (z: number) => Math.min(3.2, Math.max(0.45, z));

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const delta = event.deltaY > 0 ? -0.12 : 0.12;
    setZoom((z) => clampZoom(z + delta));
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    const targetEl = event.target as Element;
    if (targetEl.closest('[data-graph-node], [data-graph-edge]')) return;
    dragRef.current = { px: event.clientX, py: event.clientY, ox: pan.x, oy: pan.y };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    setPan({
      x: drag.ox + (event.clientX - drag.px),
      y: drag.oy + (event.clientY - drag.py),
    });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="lore-vault space-y-3" data-lorekeeper-relationships>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconWell icon={Graph} size={20} />
          <div>
            <h2 className="text-base font-semibold tracking-tight">Verbindungen</h2>
            <p className="text-sm text-muted-foreground">
              Zoomen, Knoten fokussieren, Kanten bearbeiten — Charaktere und Artikel.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={focusMode} onValueChange={(v) => setFocusMode(v as 'all' | 'local')}>
            <TabsList aria-label="Graph-Fokus" className="h-11">
              <TabsTrigger value="all" className="min-h-9 gap-1.5 px-3">
                <CirclesThree size={16} aria-hidden />
                Gesamt
              </TabsTrigger>
              <TabsTrigger value="local" className="min-h-9 gap-1.5 px-3">
                <MagnifyingGlassPlus size={16} aria-hidden />
                Lokal
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {isGm ? (
            <Button
              type="button"
              className="min-h-11"
              variant={composerOpen ? 'outline' : 'default'}
              onClick={() => setComposerOpen((v) => !v)}
            >
              <Plus size={16} className="mr-1.5" aria-hidden />
              {composerOpen ? 'Schließen' : 'Verknüpfen'}
            </Button>
          ) : null}
        </div>
      </div>

      {isGm && composerOpen ? (
        <div className="lore-doc-side lore-pane-enter p-4">
          <PanelHead
            icon={LinkSimple}
            title="Beziehung komponieren"
            meta="Charakter oder Artikel suchen"
          />
          <div className="mt-3 grid gap-3 md:grid-cols-[1fr_minmax(10rem,12rem)_1fr_auto] md:items-end">
            <LoreEntityPicker
              label="Quelle"
              value={source}
              options={entityOptions}
              onChange={setSource}
              placeholder="Charakter oder Artikel…"
            />
            <div className="lore-field">
              <span>Relation</span>
              <Select value={relationType} onValueChange={setRelationType}>
                <SelectTrigger aria-label="Relation" className="!bg-background shadow-none dark:!bg-background">
                  <span className="truncate">{relationLabel(relationType)}</span>
                </SelectTrigger>
                <SelectContent>
                  {relationTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {relationLabel(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <LoreEntityPicker
              label="Ziel"
              value={target}
              options={entityOptions}
              onChange={setTarget}
              placeholder="Charakter oder Artikel…"
            />
            <Button
              type="button"
              className="min-h-11"
              disabled={!canLink}
              onClick={() => {
                if (!source || !target) return;
                void (async () => {
                  try {
                    await loreApi.createRelationship(sagaPublicId, {
                      sourceKind: source.kind,
                      sourceId: source.id,
                      targetKind: target.kind,
                      targetId: target.id,
                      relationType,
                      symmetric: ['sibling_of', 'spouse_of', 'friend_of', 'ally_of'].includes(
                        relationType,
                      ),
                    });
                    toast.success('Beziehung angelegt');
                    setComposerOpen(false);
                    await reload();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Fehler');
                  }
                })();
              }}
            >
              <Plus size={16} className="mr-1.5" aria-hidden />
              Verknüpfen
            </Button>
          </div>
        </div>
      ) : null}

      <div
        ref={stageRef}
        className="lore-graph-stage lore-graph-stage--craft lore-graph-stage--interactive p-2"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="lore-graph-toolbar">
          <Badge variant="secondary" className="backdrop-blur-sm">
            {layout.list.length} Knoten · {items.length} Kanten
          </Badge>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 min-w-9 px-2"
              aria-label="Herauszoomen"
              onClick={() => setZoom((z) => clampZoom(z - 0.2))}
            >
              <MagnifyingGlassMinus size={16} aria-hidden />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 min-w-9 px-2"
              aria-label="Hineinzoomen"
              onClick={() => setZoom((z) => clampZoom(z + 0.2))}
            >
              <MagnifyingGlassPlus size={16} aria-hidden />
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-9 px-2 text-xs" onClick={resetView}>
              {Math.round(zoom * 100)}% · Reset
            </Button>
          </div>
        </div>
        {layout.list.length === 0 ? (
          <div className="relative z-[1] flex min-h-[16rem] items-center justify-center p-4">
            <VaultEmpty
              icon={LinkSimple}
              title="Noch keine Beziehungen"
              hint="Verknüpfen öffnet die Suche — Charaktere und Wiki-Artikel."
              actionLabel={isGm ? 'Verknüpfen' : undefined}
              onAction={isGm ? () => setComposerOpen(true) : undefined}
            />
          </div>
        ) : (
          <div className="lore-graph-viewport relative z-[1] overflow-hidden">
            <svg
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              className="h-[min(56vh,480px)] w-full touch-none"
              role="img"
              aria-label="Beziehungsgraph"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
            >
              {items.map((r) => {
                const a = layout.positions.get(`${r.sourceKind}:${r.sourceId}`);
                const b = layout.positions.get(`${r.targetKind}:${r.targetId}`);
                if (!a || !b) return null;
                const sk = `${r.sourceKind}:${r.sourceId}`;
                const tk = `${r.targetKind}:${r.targetId}`;
                const faded = relatedToHover && !relatedToHover.has(sk) && !relatedToHover.has(tk);
                const selected = selectedEdgeId === r.id;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                return (
                  <g
                    key={r.id}
                    data-graph-edge
                    opacity={faded ? 0.1 : 1}
                    className="cursor-pointer"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedEdgeId(r.id);
                    }}
                  >
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="transparent"
                      strokeWidth={14}
                    />
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="currentColor"
                      className={selected ? 'text-accent' : 'text-primary/45'}
                      strokeWidth={selected ? 2.6 : 1.8}
                    />
                    <rect
                      x={mx - 36}
                      y={my - 12}
                      width={72}
                      height={18}
                      rx={4}
                      className={selected ? 'fill-accent/20' : 'fill-card/90'}
                    />
                    <text
                      x={mx}
                      y={my + 2}
                      textAnchor="middle"
                      className="fill-foreground"
                      fontSize={9}
                      fontWeight={600}
                    >
                      {relationLabel(r.relationType)}
                    </text>
                  </g>
                );
              })}
              {layout.list.map((key) => {
                const p = layout.positions.get(key)!;
                const faded = relatedToHover ? !relatedToHover.has(key) : false;
                const active = hoverNode === key;
                return (
                  <g
                    key={key}
                    data-graph-node
                    opacity={faded ? 0.16 : 1}
                    onMouseEnter={() => setHoverNode(key)}
                    onMouseLeave={() => setHoverNode(null)}
                    onClick={(event) => {
                      event.stopPropagation();
                      const [kindRaw, ...rest] = key.split(':');
                      const id = rest.join(':');
                      const label = titleByKey.get(key) ?? id;
                      const kind =
                        kindRaw === 'character' || kindRaw === 'lore_article'
                          ? kindRaw
                          : 'lore_article';
                      setSource({ kind, id, label });
                      setFocusMode('local');
                    }}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={p.r + (active ? 5 : 0)}
                      className={
                        active ? 'fill-primary/45 stroke-accent' : 'fill-primary/25 stroke-primary'
                      }
                      strokeWidth={active ? 2.5 : 1.5}
                    />
                    <text
                      x={p.x}
                      y={p.y + p.r + 16}
                      textAnchor="middle"
                      className="fill-foreground"
                      fontSize={11}
                      fontWeight={600}
                    >
                      {shortLabel(key)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {selectedEdge && isGm ? (
        <div className="lore-doc-side lore-pane-enter flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Kante bearbeiten</p>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {titleByKey.get(`${selectedEdge.sourceKind}:${selectedEdge.sourceId}`) ??
                selectedEdge.sourceId}{' '}
              →{' '}
              {titleByKey.get(`${selectedEdge.targetKind}:${selectedEdge.targetId}`) ??
                selectedEdge.targetId}
            </p>
          </div>
          <div className="lore-field min-w-[12rem]">
            <span>Relation</span>
            <Select
              value={selectedEdge.relationType}
              onValueChange={(next) => {
                void (async () => {
                  try {
                    await loreApi.updateRelationship(sagaPublicId, selectedEdge.id, {
                      relationType: next,
                    });
                    toast.success('Beziehung aktualisiert');
                    await reload();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Fehler');
                  }
                })();
              }}
            >
              <SelectTrigger aria-label="Relation ändern" className="!bg-background shadow-none dark:!bg-background">
                <span className="truncate">{relationLabel(selectedEdge.relationType)}</span>
              </SelectTrigger>
              <SelectContent>
                {relationTypes.map((t) => (
                  <SelectItem key={t} value={t}>
                    {relationLabel(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            onClick={() => {
              void (async () => {
                try {
                  await loreApi.deleteRelationship(sagaPublicId, selectedEdge.id);
                  setSelectedEdgeId(null);
                  toast.success('Beziehung gelöscht');
                  await reload();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Fehler');
                }
              })();
            }}
          >
            <Trash size={16} className="mr-1.5" aria-hidden />
            Löschen
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setSelectedEdgeId(null)}>
            Abwählen
          </Button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <ul className="grid gap-2 md:grid-cols-2">
          {items.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className={`lore-rel-card flex w-full items-start gap-3 p-3 text-left ${
                  selectedEdgeId === r.id ? 'ring-1 ring-primary' : ''
                }`}
                onClick={() => setSelectedEdgeId(r.id)}
              >
                <span className="lore-icon-well">
                  <RelationTypeIcon type={r.relationType} size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug">
                    <span className="font-semibold">
                      {titleByKey.get(`${r.sourceKind}:${r.sourceId}`) ?? r.sourceId}
                    </span>
                    <span className="mx-1.5 text-muted-foreground">→</span>
                    <span className="font-semibold">
                      {titleByKey.get(`${r.targetKind}:${r.targetId}`) ?? r.targetId}
                    </span>
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="gap-1">
                      <RelationTypeIcon type={r.relationType} size={12} />
                      {relationLabel(r.relationType)}
                    </Badge>
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
