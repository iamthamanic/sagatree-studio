/**
 * AbilitySkillTreeColumn — Single Archetype or Essence 5-rank vertical skill tree with SVG connectors.
 * Location: src/app/library/homebrew/AbilitySkillTreeColumn.tsx
 */
import { useMemo } from 'react';
import { Check, Lock, ShieldCheck, Sparkle } from '@phosphor-icons/react';
import type {
  SagaTreeAbilityRank,
  SagaTreeAbilitySourceKey,
} from '../../../domains/rules/sagatree/abilities';
import {
  SAGATREE_ABILITY_RANK_TIERS,
  normalizeAbilitySourceKey,
} from '../../../domains/rules/sagatree/abilities/guided-profiles';
import { useLocale } from '../../../lib/i18n';
import { AbilityEmblem } from '../../../shared/ui/icons/AbilityIcon';
import { cn } from '../../../shared/ui/utils';
import { AbilitySkillTreeNode, type SkillTreeNodeData } from './AbilitySkillTreeNode';

export const SKILLTREE_SOURCE_I18N_KEYS = {
  fighter: 'homebrew.source.fighter',
  thinker: 'homebrew.source.thinker',
  healer: 'homebrew.source.healer',
  rebel: 'homebrew.source.rebel',
  diplomat: 'homebrew.source.diplomat',
  physical: 'homebrew.source.physical',
  mental: 'homebrew.source.mental',
  spiritual: 'homebrew.source.spiritual',
  bound: 'homebrew.source.bound',
  technological: 'homebrew.source.technological',
} as const satisfies Record<SagaTreeAbilitySourceKey, string>;

export interface SkillTreeFixedCoreMeta {
  readonly id: string;
  readonly name: string;
  readonly source: string;
  readonly effect: string;
}

function TreeRankConnector({ unlocked }: { readonly unlocked: boolean }) {
  const strokeClass = unlocked ? 'stroke-primary/70' : 'stroke-border';
  return (
    <div className="h-6 w-full" aria-hidden>
      <svg
        viewBox="0 0 300 24"
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
      >
        <line x1="150" y1="0" x2="150" y2="11" strokeWidth="1.5" className={strokeClass} />
        <line x1="50" y1="11" x2="250" y2="11" strokeWidth="1.5" className={strokeClass} />
        <line x1="50" y1="11" x2="50" y2="24" strokeWidth="1.5" className={strokeClass} />
        <line x1="150" y1="11" x2="150" y2="24" strokeWidth="1.5" className={strokeClass} />
        <line x1="250" y1="11" x2="250" y2="24" strokeWidth="1.5" className={strokeClass} />
      </svg>
    </div>
  );
}

export interface AbilitySkillTreeColumnProps {
  readonly sourceKey: SagaTreeAbilitySourceKey;
  readonly sourceKind: 'archetype' | 'essence';
  readonly items: readonly SkillTreeNodeData[];
  readonly fixedCore?: SkillTreeFixedCoreMeta;
  readonly learnedIds?: ReadonlySet<string>;
  readonly characterLevel?: number;
  readonly lockedReasons?: ReadonlyMap<string, string>;
  readonly searchQuery: string;
  readonly onSelectAbility: (node: SkillTreeNodeData) => void;
  readonly onSelectFixedCore?: (core: SkillTreeFixedCoreMeta) => void;
}

export function AbilitySkillTreeColumn({
  sourceKey,
  sourceKind,
  items,
  fixedCore,
  learnedIds,
  characterLevel,
  lockedReasons,
  searchQuery,
  onSelectAbility,
  onSelectFixedCore,
}: AbilitySkillTreeColumnProps) {
  const { t, locale } = useLocale();
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isCharacterMode = learnedIds !== undefined || typeof characterLevel === 'number';

  const sourceNodes = useMemo(
    () => items.filter((item) => normalizeAbilitySourceKey(item.source) === sourceKey),
    [items, sourceKey],
  );

  const byRank = useMemo(() => {
    const map = new Map<SagaTreeAbilityRank, SkillTreeNodeData[]>();
    for (const tier of SAGATREE_ABILITY_RANK_TIERS) {
      map.set(tier.rank, []);
    }
    for (const node of sourceNodes) {
      const bucket = map.get(node.rank);
      if (bucket) bucket.push(node);
    }
    return map;
  }, [sourceNodes]);

  const learnedInSourceCount = useMemo(() => {
    if (!learnedIds) return 0;
    return sourceNodes.filter((node) => learnedIds.has(node.id)).length;
  }, [learnedIds, sourceNodes]);

  const matchCount = useMemo(() => {
    if (!normalizedQuery) return 0;
    return sourceNodes.filter(
      (node) =>
        node.name.toLowerCase().includes(normalizedQuery) ||
        (node.variantName?.toLowerCase().includes(normalizedQuery) ?? false) ||
        node.appearanceLine.toLowerCase().includes(normalizedQuery) ||
        (node.effectShort?.toLowerCase().includes(normalizedQuery) ?? false),
    ).length;
  }, [normalizedQuery, sourceNodes]);

  const sourceLabel = t(SKILLTREE_SOURCE_I18N_KEYS[sourceKey]);

  return (
    <section
      data-skilltree-column={sourceKind}
      data-skilltree-source={sourceKey}
      className="flex min-w-0 flex-col rounded-lg border border-border bg-secondary/20 p-3 sm:p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'inline-flex size-8 shrink-0 items-center justify-center rounded-md border',
              sourceKind === 'archetype'
                ? 'border-border bg-card text-primary'
                : 'border-primary/40 bg-primary/10 text-primary',
            )}
          >
            {sourceKind === 'archetype' ? (
              <ShieldCheck className="size-4" aria-hidden />
            ) : (
              <Sparkle className="size-4" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <h4 className="truncate text-base font-bold leading-tight text-foreground">
              {sourceLabel}
            </h4>
            <p className="text-[11px] font-medium text-muted-foreground">
              {t(`homebrew.sourceType.${sourceKind}`)} · {t('homebrew.skilltree.rankSpan')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {normalizedQuery ? (
            <span className="rounded border border-accent/50 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7F5109] dark:text-accent">
              {t('homebrew.skilltree.matchesBadge', { count: matchCount })}
            </span>
          ) : null}
          {isCharacterMode ? (
            <span className="inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#085A68] dark:text-[#5CD0E3]">
              <Check className="size-3" weight="bold" aria-hidden />
              {learnedInSourceCount}/{sourceNodes.length}
            </span>
          ) : (
            <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              {sourceNodes.length}
            </span>
          )}
        </div>
      </div>

      {sourceKind === 'archetype' && fixedCore ? (
        <>
          <button
            type="button"
            data-skilltree-fixed-core={fixedCore.id}
            onClick={() => onSelectFixedCore?.(fixedCore)}
            disabled={!onSelectFixedCore}
            className={cn(
              'group flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-primary/50 bg-primary/10 px-3 py-2 text-left transition-colors',
              onSelectFixedCore
                ? 'cursor-pointer hover:border-accent hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
                : 'cursor-default',
            )}
          >
            <AbilityEmblem
              abilityId={fixedCore.id}
              source={sourceKey}
              sourceType="archetype"
              rank={1}
              size="sm"
              selected={isCharacterMode}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-bold text-foreground">
                  {fixedCore.name}
                </span>
                <span className="rounded border border-primary/40 bg-card px-1.5 py-0.5 text-[10px] font-semibold text-[#085A68] dark:text-[#5CD0E3]">
                  {t('homebrew.skilltree.fixedCoreBadge')}
                </span>
              </div>
              <p className="line-clamp-1 text-xs text-muted-foreground">{fixedCore.effect}</p>
            </div>
          </button>
          <TreeRankConnector unlocked={true} />
        </>
      ) : null}

      <div className="flex flex-col">
        {SAGATREE_ABILITY_RANK_TIERS.map((tier, idx) => {
          const nodes = byRank.get(tier.rank) ?? [];
          const lowerLearnedCount = learnedIds
            ? sourceNodes.filter((n) => n.rank < tier.rank && learnedIds.has(n.id)).length
            : 0;
          const levelBlocked =
            typeof characterLevel === 'number' && characterLevel < tier.minimumLevel;
          const prereqBlocked =
            isCharacterMode && lowerLearnedCount < tier.minimumLowerSourceAbilities;
          const tierLocked = isCharacterMode && (levelBlocked || prereqBlocked);
          const tierHasLearned = learnedIds
            ? nodes.some((n) => learnedIds.has(n.id))
            : false;
          const tierLabel = locale === 'en' ? tier.nameEn : tier.nameDe;

          return (
            <div key={tier.rank} data-skilltree-rank={tier.rank}>
              {idx > 0 ? <TreeRankConnector unlocked={!tierLocked} /> : null}

              <div
                className={cn(
                  'mb-2 flex flex-wrap items-center justify-between gap-1.5 rounded-md border px-2.5 py-1.5',
                  tierHasLearned
                    ? 'border-primary/50 bg-primary/10'
                    : tierLocked
                      ? 'border-border/60 bg-muted/40'
                      : 'border-border bg-card',
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex h-5 min-w-6 items-center justify-center rounded px-1 font-mono text-[11px] font-bold',
                      tierHasLearned
                        ? 'bg-primary text-primary-foreground'
                        : tierLocked
                          ? 'bg-muted text-muted-foreground'
                          : 'bg-secondary text-foreground',
                    )}
                  >
                    {tier.roman}
                  </span>
                  <span className="truncate text-xs font-bold uppercase tracking-wide text-foreground">
                    {t('homebrew.skilltree.rankHeading', {
                      roman: tier.roman,
                      name: tierLabel,
                    })}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                    {tier.minimumLowerSourceAbilities > 0
                      ? t('homebrew.skilltree.rankReqWithLower', {
                          level: tier.minimumLevel,
                          count: tier.minimumLowerSourceAbilities,
                        })
                      : t('homebrew.skilltree.rankReqLevelOnly', {
                          level: tier.minimumLevel,
                        })}
                  </span>
                  {tierLocked ? (
                    <span className="inline-flex items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      <Lock className="size-3 shrink-0" aria-hidden />
                      {levelBlocked
                        ? t('homebrew.rankMinLevelShort', { level: tier.minimumLevel })
                        : t('homebrew.skilltree.prereqProgress', {
                            current: lowerLearnedCount,
                            required: tier.minimumLowerSourceAbilities,
                          })}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {nodes.map((node, colIdx) => {
                  const learned = learnedIds?.has(node.id) ?? false;
                  const customReason = lockedReasons?.get(node.id);
                  const nodeLocked = isCharacterMode && !learned && (tierLocked || Boolean(customReason));
                  const fallbackReason = levelBlocked
                    ? t('homebrew.rankMinLevelShort', { level: tier.minimumLevel })
                    : prereqBlocked
                      ? t('homebrew.skilltree.prereqProgress', {
                          current: lowerLearnedCount,
                          required: tier.minimumLowerSourceAbilities,
                        })
                      : undefined;
                  const isMatch = normalizedQuery
                    ? node.name.toLowerCase().includes(normalizedQuery) ||
                      (node.variantName?.toLowerCase().includes(normalizedQuery) ?? false) ||
                      node.appearanceLine.toLowerCase().includes(normalizedQuery) ||
                      (node.effectShort?.toLowerCase().includes(normalizedQuery) ?? false)
                    : false;

                  return (
                    <AbilitySkillTreeNode
                      key={node.id}
                      node={node}
                      learned={learned}
                      locked={nodeLocked}
                      lockedReason={customReason ?? fallbackReason}
                      dimmedBySearch={Boolean(normalizedQuery) && !isMatch}
                      highlightedBySearch={isMatch}
                      alignPopover={colIdx === 0 ? 'left' : colIdx === 2 ? 'right' : 'center'}
                      onSelect={onSelectAbility}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
