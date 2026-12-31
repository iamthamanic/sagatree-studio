/**
 * AbilitySkillTreeNode — Interactive Diablo-inspired emblem node with Keystone Gold frame
 * for Signature abilities, Petrol learned state, locked state, and high-contrast hover preview.
 * Location: src/app/library/homebrew/AbilitySkillTreeNode.tsx
 */
import { Check, Crown, Lock } from '@phosphor-icons/react';
import { useLocale } from '../../../lib/i18n';
import { AbilityEmblem } from '../../../shared/ui/icons/AbilityIcon';
import { cn } from '../../../shared/ui/utils';
import { actionTypeIcon } from './HomebrewVisualWidgets';
import type { HomebrewActionType } from '../../../domains/homebrew';

export interface SkillTreeNodeData {
  readonly id: string;
  readonly name: string;
  readonly variantName?: string;
  readonly source: string;
  readonly sourceType: 'archetype' | 'essence' | 'custom';
  readonly rank: 1 | 2 | 3 | 4 | 5;
  readonly minimumLevel: number;
  readonly minimumLowerSourceAbilities: number;
  readonly signature: boolean;
  readonly actionType: HomebrewActionType;
  readonly limitLabel: string;
  readonly checkShort?: string;
  readonly effectShort?: string;
  readonly appearanceLine: string;
}

export interface AbilitySkillTreeNodeProps {
  readonly node: SkillTreeNodeData;
  readonly learned: boolean;
  readonly locked: boolean;
  readonly lockedReason?: string;
  readonly dimmedBySearch?: boolean;
  readonly highlightedBySearch?: boolean;
  readonly alignPopover?: 'left' | 'center' | 'right';
  readonly onSelect: (node: SkillTreeNodeData) => void;
}

export function AbilitySkillTreeNode({
  node,
  learned,
  locked,
  lockedReason,
  dimmedBySearch = false,
  highlightedBySearch = false,
  alignPopover = 'center',
  onSelect,
}: AbilitySkillTreeNodeProps) {
  const { t } = useLocale();
  const ActionIcon = actionTypeIcon(node.actionType);
  const displayName = node.variantName || node.name;
  const isKeystone = node.signature;

  const surfaceClass = learned
    ? 'border-primary bg-primary/15 text-foreground hover:border-accent hover:bg-accent/10'
    : locked
      ? 'border-border/60 bg-muted/40 text-muted-foreground hover:border-accent/60 hover:bg-accent/10'
      : isKeystone
        ? 'border-accent/70 bg-card text-foreground hover:border-accent hover:bg-accent/10'
        : 'border-border bg-card text-foreground hover:border-accent hover:bg-accent/10';

  const popoverAlignClass =
    alignPopover === 'left'
      ? 'left-0'
      : alignPopover === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <div
      className={cn(
        'group/node relative flex min-w-0 flex-col items-center',
        dimmedBySearch && 'opacity-35',
      )}
    >
      <button
        type="button"
        data-skilltree-node={node.id}
        data-skilltree-learned={learned ? 'true' : undefined}
        data-skilltree-locked={locked ? 'true' : undefined}
        data-skilltree-keystone={isKeystone ? 'true' : undefined}
        aria-label={`${displayName} (${t('homebrew.rankShort', { rank: node.rank })})${learned ? ` · ${t('homebrew.skilltree.learnedBadge')}` : locked ? ` · ${t('homebrew.skilltree.lockedBadge')}` : ''}`}
        onClick={() => onSelect(node)}
        className={cn(
          'group relative flex min-h-[108px] w-full min-w-0 cursor-pointer flex-col items-center justify-start gap-2 rounded-lg border px-2 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          surfaceClass,
          highlightedBySearch && 'ring-2 ring-accent',
          locked && !learned && 'opacity-70',
        )}
      >
        {/* Status badge top-right (learned check or lock) */}
        {learned ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 inline-flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground"
          >
            <Check className="size-2.5" weight="bold" />
          </span>
        ) : locked ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 inline-flex size-4 items-center justify-center rounded-full border border-border bg-secondary text-muted-foreground"
          >
            <Lock className="size-2.5" />
          </span>
        ) : isKeystone ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 inline-flex size-4 items-center justify-center text-[#7F5109] dark:text-accent"
            title={t('homebrew.catalog.signatureBadge')}
          >
            <Crown className="size-3.5" weight="fill" />
          </span>
        ) : null}

        {/* >= 56×56 emblem frame; Keystone Signature gets diamond-rotated outer accent ring */}
        <span className="relative mt-0.5 inline-flex size-14 shrink-0 items-center justify-center">
          {isKeystone ? (
            <span
              aria-hidden
              className={cn(
                'pointer-events-none absolute inset-[5px] rotate-45 rounded-[3px] border transition-colors',
                learned
                  ? 'border-primary bg-primary/10'
                  : locked
                    ? 'border-border/70 bg-transparent'
                    : 'border-accent/80 bg-transparent group-hover:border-accent group-hover:bg-accent/10',
              )}
            />
          ) : null}
          <AbilityEmblem
            abilityId={node.id}
            source={node.source}
            sourceType={node.sourceType}
            rank={node.rank}
            size="md"
            selected={learned}
            locked={locked}
            className="relative z-10"
          />
        </span>

        {/* Label under emblem */}
        <span className="flex w-full min-w-0 flex-col items-center gap-0.5">
          <span
            className={cn(
              'line-clamp-2 w-full break-words text-xs font-bold leading-tight transition-colors',
              learned
                ? 'text-foreground group-hover:text-[#7F5109] dark:group-hover:text-accent'
                : locked
                  ? 'text-muted-foreground'
                  : 'text-foreground group-hover:text-[#7F5109] dark:group-hover:text-accent',
            )}
          >
            {displayName}
          </span>
          {locked && lockedReason ? (
            <span className="line-clamp-1 w-full font-mono text-[10px] text-muted-foreground">
              {lockedReason}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
              <ActionIcon className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{t(`homebrew.actionShort.${node.actionType}`)}</span>
            </span>
          )}
        </span>
      </button>

      {/* Compact Quick-Preview Popover on hover / focus-visible (pointer-events-none, high contrast) */}
      <div
        role="tooltip"
        data-skilltree-popover={node.id}
        className={cn(
          'pointer-events-none invisible absolute bottom-[calc(100%+8px)] z-30 hidden w-64 rounded-lg border border-border bg-popover p-3 text-left text-popover-foreground opacity-0 transition-opacity duration-150 sm:block',
          'group-hover/node:visible group-hover/node:opacity-100 group-focus-within/node:visible group-focus-within/node:opacity-100',
          popoverAlignClass,
        )}
      >
        <div className="mb-1.5 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-foreground">{displayName}</p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {t('homebrew.rankShort', { rank: node.rank })} · {t('homebrew.rankMinLevelShort', { level: node.minimumLevel })}
            </p>
          </div>
          {isKeystone ? (
            <span className="shrink-0 rounded border border-accent/60 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#7F5109] dark:text-accent">
              {t('homebrew.catalog.signatureBadge')}
            </span>
          ) : null}
        </div>
        <p className="mb-2 line-clamp-2 text-xs leading-snug text-foreground/90">
          {node.appearanceLine}
        </p>
        <div className="flex flex-wrap items-center gap-1 border-t border-border pt-1.5 text-[10px]">
          <span className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 font-medium text-foreground">
            <ActionIcon className="size-3 text-primary" aria-hidden />
            {t(`homebrew.actionShort.${node.actionType}`)}
          </span>
          {node.limitLabel ? (
            <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-foreground">
              {node.limitLabel}
            </span>
          ) : null}
        </div>
        {node.checkShort || node.effectShort ? (
          <p className="mt-1.5 line-clamp-2 font-mono text-[10px] text-muted-foreground">
            {[node.checkShort, node.effectShort].filter(Boolean).join(' · ')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
