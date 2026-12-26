/**
 * LoreArticleRelationsCard — compact Relations/Factions list + radial SVG mini-graph on an article (F19).
 * Location: src/app/lorekeeper/workspace/LoreArticleRelationsCard.tsx
 */
import { useEffect, useMemo, useState } from 'react';
import { Eye, Plus, Trash } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { useLocale } from '../../../lib/i18n';
import {
  LORE_CORE_RELATION_TYPES,
  type LoreArticle,
  type LoreRelationship,
} from '../../../domains/lorekeeper';
import * as loreApi from '../../../infrastructure/lorekeeper/lorekeeper-service';
import { RelationTypeIcon, VisibilityChip, relationLabel } from './lore-visual';

export function LoreArticleRelationsCard({
  sagaPublicId,
  article,
  allArticles,
  isGm,
  onSelectArticle,
}: {
  sagaPublicId: string;
  article: LoreArticle;
  allArticles: readonly LoreArticle[];
  isGm: boolean;
  onSelectArticle: (id: string) => void;
}) {
  const { t } = useLocale();
  const [items, setItems] = useState<LoreRelationship[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [targetId, setTargetId] = useState('');
  const [relationType, setRelationType] = useState<string>('ally');
  const [label, setLabel] = useState('');
  const [gmOnly, setGmOnly] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const load = async () => {
    try {
      setLoadError(null);
      const rows = await loreApi.listRelationships(sagaPublicId, {
        kind: 'lore_article',
        id: article.id,
      });
      setItems(rows);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('common.lore.relations.loadError'));
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    void loreApi
      .listRelationships(sagaPublicId, { kind: 'lore_article', id: article.id })
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setItems([]);
          setLoadError(err instanceof Error ? err.message : t('common.lore.relations.loadError'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sagaPublicId, article.id, t]);

  const titleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of allArticles) map.set(a.id, a.title);
    map.set(article.id, article.title);
    return map;
  }, [allArticles, article.id, article.title]);

  const targetOptions = useMemo(
    () => allArticles.filter((a) => a.id !== article.id),
    [allArticles, article.id],
  );

  const visibilityLabels = {
    gmOnly: t('common.lore.visibility.gmOnly'),
    selectedPlayers: t('common.lore.visibility.selectedPlayers'),
    private: t('common.lore.visibility.private'),
    party: t('common.lore.visibility.party'),
  };

  const peers = useMemo(() => {
    return items.slice(0, 8).map((r, index, arr) => {
      const outgoing = r.sourceKind === 'lore_article' && r.sourceId === article.id;
      const otherKind = outgoing ? r.targetKind : r.sourceKind;
      const otherId = outgoing ? r.targetId : r.sourceId;
      const otherTitle =
        otherKind === 'lore_article' ? (titleById.get(otherId) ?? otherId.slice(0, 12)) : otherId.slice(0, 12);
      const angle = (index / Math.max(arr.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const x = 140 + Math.cos(angle) * 88;
      const y = 90 + Math.sin(angle) * 58;
      const isSecret = r.gmOnly || r.visibility === 'gm' || r.visibility === 'gm_only' || r.relationType === 'secret_link';
      return { r, otherKind, otherId, otherTitle, x, y, isSecret };
    });
  }, [items, article.id, titleById]);

  const addRelation = async () => {
    if (!targetId) return;
    setBusy(true);
    try {
      await loreApi.createRelationship(sagaPublicId, {
        sourceKind: 'lore_article',
        sourceId: article.id,
        targetKind: 'lore_article',
        targetId,
        relationType,
        label: label.trim() || undefined,
        gmOnly: gmOnly || relationType === 'secret_link',
        visibility: gmOnly || relationType === 'secret_link' ? 'gm_only' : 'party',
      });
      setLabel('');
      setGmOnly(false);
      await load();
      toast.success(t('common.lore.relations.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.actions.error'));
    } finally {
      setBusy(false);
    }
  };

  const reveal = async (relId: string) => {
    setBusy(true);
    try {
      await loreApi.revealRelationship(sagaPublicId, relId, { visibility: 'party' });
      await load();
      toast.success(t('common.lore.visibility.revealed'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.actions.error'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (relId: string) => {
    setBusy(true);
    try {
      await loreApi.deleteRelationship(sagaPublicId, relId);
      toast.success(t('common.lore.relations.deleted'));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.actions.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="space-y-2.5 border-t border-border/70 pt-3"
      data-testid="lore-article-relations-card"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t('common.lore.relations.title')}
      </p>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive"
        >
          <span>{loadError}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => void load()}
          >
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : null}

      {peers.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/30 p-1">
          <svg
            viewBox="0 0 280 180"
            className="h-44 w-full"
            aria-hidden="true"
            data-testid="lore-mini-graph"
          >
            {peers.map((p) => {
              const strokeClass = p.isSecret
                ? 'stroke-amber-700 dark:stroke-amber-400'
                : p.r.relationType === 'rival'
                  ? 'stroke-destructive'
                  : 'stroke-primary';
              return (
                <g key={p.r.id}>
                  <line
                    x1={140}
                    y1={90}
                    x2={p.x}
                    y2={p.y}
                    className={strokeClass}
                    strokeWidth={1.6}
                    strokeDasharray={p.isSecret ? '4 3' : undefined}
                  />
                  <text
                    x={(140 + p.x) / 2}
                    y={(90 + p.y) / 2 - 4}
                    textAnchor="middle"
                    fontSize={8}
                    className="fill-foreground/75"
                  >
                    {(p.r.label || relationLabel(p.r.relationType, relTypeLabels)).slice(0, 14)}
                  </text>
                </g>
              );
            })}
            <g>
              <circle cx={140} cy={90} r={18} className="fill-primary/25 stroke-primary" strokeWidth={2} />
              <text
                x={140}
                y={121}
                textAnchor="middle"
                fontSize={9}
                fontWeight={700}
                className="fill-foreground"
              >
                {article.title.slice(0, 16)}
              </text>
            </g>
            {peers.map((p) => (
              <g key={`node-${p.r.id}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={12}
                  className={
                    p.isSecret
                      ? 'fill-amber-500/20 stroke-amber-700 dark:stroke-amber-400'
                      : 'fill-muted stroke-border'
                  }
                  strokeWidth={1.5}
                />
                <text
                  x={p.x}
                  y={p.y + 22}
                  textAnchor="middle"
                  fontSize={8.5}
                  className="fill-foreground"
                >
                  {p.otherTitle.slice(0, 14)}
                </text>
              </g>
            ))}
          </svg>
        </div>
      ) : !loadError ? (
        <p className="text-xs text-muted-foreground">{t('common.lore.relations.empty')}</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="space-y-1.5">
          {items.map((r) => {
            const outgoing = r.sourceKind === 'lore_article' && r.sourceId === article.id;
            const otherKind = outgoing ? r.targetKind : r.sourceKind;
            const otherId = outgoing ? r.targetId : r.sourceId;
            const otherTitle =
              otherKind === 'lore_article'
                ? (titleById.get(otherId) ?? otherId.slice(0, 12))
                : otherId.slice(0, 12);
            const isHidden = r.gmOnly || r.visibility === 'gm' || r.visibility === 'gm_only' || r.visibility === 'selected_players';
            return (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-background/40 p-2"
                data-testid={`lore-rel-item-${r.id}`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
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
                  {otherKind === 'lore_article' ? (
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center rounded text-left text-xs font-medium text-cyan-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary"
                      onClick={() => onSelectArticle(otherId)}
                    >
                      /{otherTitle}
                    </button>
                  ) : (
                    <span className="text-xs font-medium">{otherTitle}</span>
                  )}
                </div>
                {isGm ? (
                  <div className="flex items-center gap-1">
                    {isHidden ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 gap-1"
                        disabled={busy}
                        data-testid={`lore-rel-reveal-${r.id}`}
                        onClick={() => void reveal(r.id)}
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
                      disabled={busy}
                      aria-label={t('common.lore.relations.delete')}
                      onClick={() => void remove(r.id)}
                    >
                      <Trash size={14} weight="regular" aria-hidden />
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {isGm && targetOptions.length > 0 ? (
        <div className="space-y-2 rounded-md border border-border/70 p-2">
          <Select
            value={targetId || '__none__'}
            onValueChange={(v) => setTargetId(v === '__none__' ? '' : v)}
          >
            <SelectTrigger
              className="min-h-11 w-full"
              aria-label={t('common.lore.relations.add')}
              data-testid="lore-quick-rel-target"
            >
              <SelectValue placeholder={t('workspace.lore.common.none')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t('workspace.lore.common.none')}</SelectItem>
              {targetOptions.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  /{a.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="grid grid-cols-1 gap-2 @[24rem]:grid-cols-2">
            <Select
              value={relationType}
              onValueChange={(next) => {
                setRelationType(next);
                if (next === 'secret_link') setGmOnly(true);
              }}
            >
              <SelectTrigger
                className="min-h-11 w-full"
                aria-label={t('common.lore.relations.title')}
                data-testid="lore-quick-rel-type"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LORE_CORE_RELATION_TYPES.map((rt) => (
                  <SelectItem key={rt} value={rt}>
                    {relationLabel(rt, relTypeLabels)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={label}
              aria-label={t('common.lore.relations.labelPlaceholder')}
              placeholder={t('common.lore.relations.labelPlaceholder')}
              className="min-h-11 border-border"
              data-testid="lore-quick-rel-label"
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={gmOnly || relationType === 'secret_link'}
              disabled={relationType === 'secret_link'}
              data-testid="lore-quick-rel-gm-only"
              onChange={(e) => setGmOnly(e.target.checked)}
            />
            {t('common.lore.relations.gmOnly')}
          </label>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full gap-1.5"
            disabled={!targetId || busy}
            data-testid="lore-quick-rel-submit"
            onClick={() => void addRelation()}
          >
            <Plus size={14} weight="regular" aria-hidden />
            {t('common.lore.relations.add')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
