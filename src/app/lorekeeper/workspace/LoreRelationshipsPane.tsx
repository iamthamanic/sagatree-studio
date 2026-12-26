/**
 * LoreRelationshipsPane — searchable entity links + graph (styleguide Tabs).
 * Location: src/app/lorekeeper/workspace/LoreRelationshipsPane.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CirclesThree,
  Eye,
  Graph,
  LinkSimple,
  MagnifyingGlassPlus,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Badge } from '../../../shared/ui/badge';
import { Input } from '../../../shared/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { Tabs, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import type { LoreArticle, LoreRelationship } from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { characterService } from '../../../infrastructure/character/character-service';
import { useLocale } from '../../../lib/i18n';
import { toast } from 'sonner';
import {
  IconWell,
  PanelHead,
  RelationTypeIcon,
  VaultEmpty,
  VisibilityChip,
  relationLabel,
} from './lore-visual';
import { LoreEntityPicker, type LoreEntityRef } from './LoreEntityPicker';
import './lorekeeper-craft.css';

export function LoreRelationshipsPane({
  sagaPublicId,
  relationTypes,
  isGm,
}: {
  sagaPublicId: string;
  relationTypes: string[];
  isGm: boolean;
}) {
  const { t } = useLocale();
  const [items, setItems] = useState<LoreRelationship[]>([]);
  const [articles, setArticles] = useState<LoreArticle[]>([]);
  const [characters, setCharacters] = useState<LoreEntityRef[]>([]);
  const [source, setSource] = useState<LoreEntityRef | null>(null);
  const [target, setTarget] = useState<LoreEntityRef | null>(null);
  const [relationType, setRelationType] = useState(relationTypes[0] ?? 'ally');
  const [customLabel, setCustomLabel] = useState('');
  const [gmOnly, setGmOnly] = useState(false);
  const [focusMode, setFocusMode] = useState<'all' | 'local'>('all');
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const visibilityLabels = useMemo(
    () => ({
      gmOnly: t('common.lore.visibility.gmOnly'),
      selectedPlayers: t('common.lore.visibility.selectedPlayers'),
      private: t('common.lore.visibility.private'),
      party: t('common.lore.visibility.party'),
    }),
    [t],
  );
  const relTypeLabels = useMemo(
    () => ({
      ally: t('common.lore.relations.types.ally'),
      rival: t('common.lore.relations.types.rival'),
      member_of: t('common.lore.relations.types.member_of'),
      located_in: t('common.lore.relations.types.located_in'),
      owns: t('common.lore.relations.types.owns'),
      secret_link: t('common.lore.relations.types.secret_link'),
    }),
    [t],
  );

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
    list.forEach((id, index) => {
      const angle = (index / Math.max(list.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const ring = list.length <= 2 ? 0 : 150;
      const cx = 400 + Math.cos(angle) * ring;
      const cy = 220 + Math.sin(angle) * (ring * 0.78);
      const r = 16 + Math.min(14, (degree.get(id) ?? 1) * 3);
      positions.set(id, { x: cx, y: cy, r });
    });
    return { list, positions };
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

  const canLink =
    !!source &&
    !!target &&
    !(source.kind === target.kind && source.id === target.id);

  return (
    <div className="lore-vault space-y-3" data-lorekeeper-relationships>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconWell icon={Graph} size={20} />
          <div>
            <h2 className="text-base font-semibold tracking-tight">Beziehungsgraph</h2>
            <p className="text-sm text-muted-foreground">
              Charaktere und Artikel verknüpfen — suchen, wählen, verbinden.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={focusMode}
            onValueChange={(v) => setFocusMode(v as 'all' | 'local')}
          >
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
          {isGm && (composerOpen || items.length > 0) ? (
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
        <div className="lore-composer lore-pane-enter">
          <PanelHead
            icon={LinkSimple}
            title="Beziehung komponieren"
            meta="Charakter oder Artikel suchen"
          />
          <div className="grid gap-3 md:grid-cols-[1fr_minmax(10rem,12rem)_1fr_auto] md:items-end">
            <LoreEntityPicker
              label="Quelle"
              value={source}
              options={entityOptions}
              onChange={setSource}
              placeholder="Charakter oder Artikel…"
            />
            <div className="lore-field">
              <span>Relation</span>
              <Select
                value={relationType}
                onValueChange={(next) => {
                  setRelationType(next);
                  if (next === 'secret_link') setGmOnly(true);
                }}
              >
                <SelectTrigger className="min-h-11" aria-label="Relation">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {relationTypes.map((tOpt) => (
                    <SelectItem key={tOpt} value={tOpt}>
                      {relationLabel(tOpt, relTypeLabels)}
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
                    const secret = gmOnly || relationType === 'secret_link';
                    await loreApi.createRelationship(sagaPublicId, {
                      sourceKind: source.kind,
                      sourceId: source.id,
                      targetKind: target.kind,
                      targetId: target.id,
                      relationType,
                      label: customLabel.trim() || undefined,
                      gmOnly: secret,
                      visibility: secret ? 'gm_only' : 'party',
                      symmetric: ['sibling_of', 'spouse_of', 'friend_of', 'ally_of', 'ally'].includes(
                        relationType,
                      ),
                    });
                    toast.success('Beziehung angelegt');
                    setCustomLabel('');
                    setGmOnly(false);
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
          <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:items-center">
            <Input
              value={customLabel}
              aria-label={t('common.lore.relations.labelPlaceholder')}
              placeholder={t('common.lore.relations.labelPlaceholder')}
              className="min-h-11 border-border"
              onChange={(e) => setCustomLabel(e.target.value)}
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={gmOnly || relationType === 'secret_link'}
                disabled={relationType === 'secret_link'}
                onChange={(e) => setGmOnly(e.target.checked)}
              />
              {t('common.lore.relations.gmOnly')}
            </label>
          </div>
        </div>
      ) : null}

      <div className="lore-graph-stage p-2">
        <div className="lore-graph-toolbar">
          <Badge variant="secondary" className="backdrop-blur-sm">
            {layout.list.length} Knoten · {items.length} Kanten
          </Badge>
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
          <svg
            viewBox="0 0 800 440"
            className="relative z-[1] h-[min(48vh,400px)] w-full"
            role="img"
            aria-label="World Graph"
          >
            {items.map((r) => {
              const a = layout.positions.get(`${r.sourceKind}:${r.sourceId}`);
              const b = layout.positions.get(`${r.targetKind}:${r.targetId}`);
              if (!a || !b) return null;
              const sk = `${r.sourceKind}:${r.sourceId}`;
              const tk = `${r.targetKind}:${r.targetId}`;
              const faded = relatedToHover && !relatedToHover.has(sk) && !relatedToHover.has(tk);
              const isSecret =
                r.gmOnly ||
                r.visibility === 'gm' ||
                r.visibility === 'gm_only' ||
                r.relationType === 'secret_link';
              return (
                <g key={r.id} opacity={faded ? 0.12 : 1}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="currentColor"
                    className={isSecret ? 'text-amber-700 dark:text-amber-400' : 'text-primary/45'}
                    strokeWidth={1.8}
                    strokeDasharray={isSecret ? '5 4' : undefined}
                  />
                  <text
                    x={(a.x + b.x) / 2}
                    y={(a.y + b.y) / 2 - 6}
                    textAnchor="middle"
                    className="fill-foreground/80"
                    fontSize={9}
                  >
                    {r.label || relationLabel(r.relationType, relTypeLabels)}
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
                  opacity={faded ? 0.18 : 1}
                  onMouseEnter={() => setHoverNode(key)}
                  onMouseLeave={() => setHoverNode(null)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={p.r + (active ? 4 : 0)}
                    className={
                      active ? 'fill-primary/40 stroke-amber-400' : 'fill-primary/25 stroke-primary'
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
                    /{(titleByKey.get(key) ?? key.split(':')[1] ?? key).slice(0, 20)}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {items.length > 0 ? (
        <ul className="grid gap-2 md:grid-cols-2">
          {items.map((r) => (
            <li key={r.id} className="lore-note-card flex flex-wrap items-start gap-3 p-3">
              <span className="lore-icon-well">
                <RelationTypeIcon type={r.relationType} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug">
                  <span className="font-semibold">
                    <span className="lore-vault-slash">/</span>
                    {titleByKey.get(`${r.sourceKind}:${r.sourceId}`) ?? r.sourceId}
                  </span>
                  <span className="mx-1.5 text-muted-foreground">→</span>
                  <span className="font-semibold">
                    <span className="lore-vault-slash">/</span>
                    {titleByKey.get(`${r.targetKind}:${r.targetId}`) ?? r.targetId}
                  </span>
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="gap-1">
                    <RelationTypeIcon type={r.relationType} size={12} />
                    {relationLabel(r.relationType, relTypeLabels)}
                  </Badge>
                  {r.label ? (
                    <span className="text-xs text-muted-foreground">({r.label})</span>
                  ) : null}
                  <VisibilityChip
                    visibility={r.visibility}
                    gmOnly={r.gmOnly}
                    labels={visibilityLabels}
                  />
                </div>
              </div>
              {isGm ? (
                <div className="flex shrink-0 items-center gap-1">
                  {r.gmOnly ||
                  r.visibility === 'gm' ||
                  r.visibility === 'gm_only' ||
                  r.visibility === 'selected_players' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 gap-1"
                      onClick={() => {
                        void loreApi
                          .revealRelationship(sagaPublicId, r.id, { visibility: 'party' })
                          .then(() => {
                            toast.success(t('common.lore.visibility.revealed'));
                            return reload();
                          })
                          .catch((err) =>
                            toast.error(err instanceof Error ? err.message : t('common.actions.error')),
                          );
                      }}
                    >
                      <Eye size={14} weight="regular" aria-hidden />
                      {t('common.lore.relations.reveal')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="min-h-11 min-w-11 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={t('common.lore.relations.delete')}
                    onClick={() => {
                      void loreApi
                        .deleteRelationship(sagaPublicId, r.id)
                        .then(() => {
                          toast.success(t('common.lore.relations.deleted'));
                          return reload();
                        })
                        .catch((err) =>
                          toast.error(err instanceof Error ? err.message : t('common.actions.error')),
                        );
                    }}
                  >
                    <Trash size={14} weight="regular" aria-hidden />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
