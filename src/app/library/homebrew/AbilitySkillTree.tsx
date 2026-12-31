/**
 * AbilitySkillTree — Reusable Diablo-inspired 5-rank dual skill tree (Archetype × Essence)
 * following SagaTree Core §11.2 (`stc-11-2`) and all 25 §11.4 (`stc-11-4`) guided profiles.
 * Location: src/app/library/homebrew/AbilitySkillTree.tsx
 */
import { useState } from 'react';
import { Compass, Crown, ShieldCheck, Sparkle } from '@phosphor-icons/react';
import {
  SAGATREE_ARCHETYPE_SOURCE_KEYS,
  SAGATREE_ESSENCE_SOURCE_KEYS,
  getGuidedProfileCombination,
  normalizeAbilityArchetypeKey,
  normalizeAbilityEssenceKey,
  type SagaTreeAbilityArchetypeKey,
  type SagaTreeAbilityEssenceKey,
} from '../../../domains/rules/sagatree/abilities/guided-profiles';
import { useLocale } from '../../../lib/i18n';
import { cn } from '../../../shared/ui/utils';
import {
  AbilitySkillTreeColumn,
  SKILLTREE_SOURCE_I18N_KEYS,
  type SkillTreeFixedCoreMeta,
} from './AbilitySkillTreeColumn';
import type { SkillTreeNodeData } from './AbilitySkillTreeNode';

export type { SkillTreeFixedCoreMeta, SkillTreeNodeData };

export interface AbilitySkillTreeProps {
  readonly items: readonly SkillTreeNodeData[];
  readonly fixedCoreByArchetype?: Readonly<Record<string, SkillTreeFixedCoreMeta>>;
  readonly archetype?: string | null;
  readonly essence?: string | null;
  readonly onArchetypeChange?: (next: SagaTreeAbilityArchetypeKey) => void;
  readonly onEssenceChange?: (next: SagaTreeAbilityEssenceKey | undefined) => void;
  readonly hideSourcePickers?: boolean;
  readonly learnedIds?: ReadonlySet<string>;
  readonly characterLevel?: number;
  readonly lockedReasons?: ReadonlyMap<string, string>;
  readonly searchQuery?: string;
  readonly onSelectAbility: (node: SkillTreeNodeData) => void;
  readonly onSelectFixedCore?: (core: SkillTreeFixedCoreMeta) => void;
}

export function AbilitySkillTree({
  items,
  fixedCoreByArchetype,
  archetype,
  essence,
  onArchetypeChange,
  onEssenceChange,
  hideSourcePickers = false,
  learnedIds,
  characterLevel,
  lockedReasons,
  searchQuery = '',
  onSelectAbility,
  onSelectFixedCore,
}: AbilitySkillTreeProps) {
  const { t, locale } = useLocale();
  const [internalArch, setInternalArch] = useState<SagaTreeAbilityArchetypeKey>('fighter');
  const [internalEss, setInternalEss] = useState<SagaTreeAbilityEssenceKey | undefined>('bound');
  const [mobilePane, setMobilePane] = useState<'archetype' | 'essence'>('archetype');

  const activeArch = normalizeAbilityArchetypeKey(archetype) ?? internalArch;
  const activeEss =
    essence === null
      ? undefined
      : (normalizeAbilityEssenceKey(essence) ?? (onEssenceChange ? undefined : internalEss));

  const setArch = (next: SagaTreeAbilityArchetypeKey) => {
    setInternalArch(next);
    onArchetypeChange?.(next);
  };

  const setEss = (next: SagaTreeAbilityEssenceKey | undefined) => {
    setInternalEss(next);
    onEssenceChange?.(next);
    if (!next) setMobilePane('archetype');
  };

  const combo = getGuidedProfileCombination(activeArch, activeEss);
  const archLabel = t(SKILLTREE_SOURCE_I18N_KEYS[activeArch]);
  const essLabel = activeEss ? t(SKILLTREE_SOURCE_I18N_KEYS[activeEss]) : null;
  const fixedCore = fixedCoreByArchetype?.[activeArch];

  return (
    <div className="@container/skilltree w-full min-w-0 space-y-4" data-ability-skilltree>
      <div className="space-y-3 rounded-lg border border-border bg-card p-3.5 sm:p-4">
        {!hideSourcePickers ? (
          <div className="grid gap-3 @[760px]/skilltree:grid-cols-2">
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <ShieldCheck className="size-3.5 text-primary" aria-hidden />
                {t('homebrew.skilltree.archetypeLabel')}
              </p>
              <div
                role="radiogroup"
                aria-label={t('homebrew.skilltree.archetypeLabel')}
                className="flex flex-wrap gap-1.5"
              >
                {SAGATREE_ARCHETYPE_SOURCE_KEYS.map((key) => {
                  const active = activeArch === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-skilltree-arch-btn={key}
                      onClick={() => setArch(key)}
                      className={cn(
                        'min-h-11 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-secondary/40 text-foreground hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent',
                      )}
                    >
                      {t(SKILLTREE_SOURCE_I18N_KEYS[key])}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <Sparkle className="size-3.5 text-primary" aria-hidden />
                {t('homebrew.skilltree.essenceLabel')}
              </p>
              <div
                role="radiogroup"
                aria-label={t('homebrew.skilltree.essenceLabel')}
                className="flex flex-wrap gap-1.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={activeEss === undefined}
                  data-skilltree-ess-btn="none"
                  onClick={() => setEss(undefined)}
                  className={cn(
                    'min-h-11 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    activeEss === undefined
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/40 text-foreground hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent',
                  )}
                >
                  {t('homebrew.skilltree.noEssence')}
                </button>
                {SAGATREE_ESSENCE_SOURCE_KEYS.map((key) => {
                  const active = activeEss === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-skilltree-ess-btn={key}
                      onClick={() => setEss(key)}
                      className={cn(
                        'min-h-11 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-secondary/40 text-foreground hover:border-accent hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent',
                      )}
                    >
                      {t(SKILLTREE_SOURCE_I18N_KEYS[key])}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        <div
          data-skilltree-profile-banner
          className="flex flex-col gap-1.5 rounded-md border border-accent/45 bg-accent/10 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Compass className="size-4 shrink-0 text-[#7F5109] dark:text-accent" aria-hidden />
              <p className="text-base font-bold leading-tight text-foreground">
                {combo
                  ? `${locale === 'en' ? combo.titleEn : combo.titleDe} · ${archLabel} × ${essLabel}`
                  : archLabel}
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {combo
                ? t('homebrew.skilltree.comboHint', {
                    archetype: archLabel,
                    essence: essLabel ?? '',
                  })
                : t('homebrew.skilltree.singleArchHint', { archetype: archLabel })}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <Crown className="size-3.5 text-[#7F5109] dark:text-accent" weight="fill" aria-hidden />
            <span>{t('homebrew.skilltree.keystoneLegend')}</span>
          </div>
        </div>
      </div>

      {activeEss ? (
        <div
          className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-muted p-1 @[860px]/skilltree:hidden"
          role="tablist"
          aria-label={t('homebrew.skilltree.mobileSwitchAria')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'archetype'}
            data-skilltree-mobile-tab="archetype"
            onClick={() => setMobilePane('archetype')}
            className={cn(
              'min-h-11 rounded-md border px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              mobilePane === 'archetype'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-transparent text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent',
            )}
          >
            {archLabel}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'essence'}
            data-skilltree-mobile-tab="essence"
            onClick={() => setMobilePane('essence')}
            className={cn(
              'min-h-11 rounded-md border px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              mobilePane === 'essence'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-transparent text-muted-foreground hover:border-accent/40 hover:bg-accent/10 hover:text-[#7F5109] dark:hover:text-accent',
            )}
          >
            {essLabel}
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          'grid grid-cols-1 gap-4',
          activeEss && '@[860px]/skilltree:grid-cols-2',
        )}
      >
        <div className={cn(activeEss && mobilePane !== 'archetype' && 'hidden @[860px]/skilltree:block')}>
          <AbilitySkillTreeColumn
            sourceKey={activeArch}
            sourceKind="archetype"
            items={items}
            fixedCore={fixedCore}
            learnedIds={learnedIds}
            characterLevel={characterLevel}
            lockedReasons={lockedReasons}
            searchQuery={searchQuery}
            onSelectAbility={onSelectAbility}
            onSelectFixedCore={onSelectFixedCore}
          />
        </div>
        {activeEss ? (
          <div className={cn(mobilePane !== 'essence' && 'hidden @[860px]/skilltree:block')}>
            <AbilitySkillTreeColumn
              sourceKey={activeEss}
              sourceKind="essence"
              items={items}
              learnedIds={learnedIds}
              characterLevel={characterLevel}
              lockedReasons={lockedReasons}
              searchQuery={searchQuery}
              onSelectAbility={onSelectAbility}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
