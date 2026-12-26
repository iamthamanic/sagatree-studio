/**
 * NpcCreatureStatblockPanel — compact live Statblock body for Library + Editor (#197/#198).
 * Uses deriveNpcCreaturePower + optional Advanced overrides; no Dialog chrome.
 * Location: src/app/library/npc-creatures/NpcCreatureStatblockPanel.tsx
 */
import {
  deriveNpcCreaturePower,
  librarySourceOf,
  resolveNpcCreatureEffectiveStats,
  type NpcCreatureDefinition,
} from '../../../domains/npc-creature';
import { Badge } from '../../../shared/ui/badge';
import { useLocale } from '../../../lib/i18n';

const ATTR_KEYS = ['str', 'dex', 'end', 'int', 'per', 'cha'] as const;

export interface NpcCreatureStatblockPanelProps {
  definition: NpcCreatureDefinition;
  /** When true, omit identity header (editor already shows name). */
  compactHeader?: boolean;
  className?: string;
}

function StatRow({
  label,
  value,
  recommended,
  overridden,
  overrideLabel,
  recommendedLabel,
}: {
  label: string;
  value: string | number;
  recommended?: string | number;
  overridden?: boolean;
  overrideLabel: string;
  recommendedLabel?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5 last:border-0">
      <dt className="text-xs text-muted-foreground sm:text-sm">
        {label}
        {overridden ? (
          <span className="ml-1 text-[10px] font-medium uppercase tracking-wide text-amber-600">
            {overrideLabel}
          </span>
        ) : null}
      </dt>
      <dd className="text-right font-mono text-sm tabular-nums">
        <span>{value}</span>
        {overridden && recommended !== undefined ? (
          <span className="ml-2 text-xs text-muted-foreground">({recommendedLabel})</span>
        ) : null}
      </dd>
    </div>
  );
}

export function NpcCreatureStatblockPanel({
  definition,
  compactHeader = false,
  className,
}: NpcCreatureStatblockPanelProps) {
  const { t } = useLocale();
  const derived = deriveNpcCreaturePower(definition);
  const effective = resolveNpcCreatureEffectiveStats(definition);
  const { recommended } = effective;
  const combatLine =
    definition.combatProfile === 'noncombat'
      ? t('libraryItems.npcs.combatProfile.noncombat')
      : `${t(`libraryItems.npcs.combatRole.${definition.combatRole}`)} · ${t(`libraryItems.npcs.combatProfile.${definition.combatProfile}`)}`;
  const isCompact = definition.sheetMode === 'compact';
  const overrideLabel = t('libraryItems.npcs.statblock.override');
  const rec = (value: string | number) => t('libraryItems.npcs.statblock.recommendedShort', { value });

  return (
    <div
      className={className}
      data-npc-statblock-panel
      aria-label={t('libraryItems.npcs.statblock.aria', { name: definition.name })}
    >
      {!compactHeader ? (
        <div className="mb-3 space-y-1">
          <h3 className="text-lg font-semibold leading-tight">{definition.name}</h3>
          <p className="text-sm text-muted-foreground">
            {t(`libraryItems.npcs.kind.${definition.kind}`)} ·{' '}
            {t(`libraryItems.npcs.category.${definition.category}`)} ·{' '}
            {t('libraryItems.npcs.levelMachtgrad', {
              level: definition.level,
              machtgrad: t(`libraryItems.npcs.machtgrad.${derived.machtgrad}`),
            })}
          </p>
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap gap-2" aria-label={t('libraryItems.npcs.statblock.badgesAria')}>
        <Badge variant="outline">
          {t(`libraryItems.npcs.sheetMode.${definition.sheetMode}`)}
        </Badge>
        <Badge variant="secondary">{combatLine}</Badge>
        <Badge variant="outline">{t(`libraryItems.npcs.source.${librarySourceOf(definition)}`)}</Badge>
      </div>

      {definition.description.trim() ? (
        <p className="mb-4 text-sm text-muted-foreground">{definition.description}</p>
      ) : null}

      {isCompact ? (
        <div className="space-y-5">
          <section aria-labelledby="npc-statblock-core">
            <h4
              id="npc-statblock-core"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              {t('libraryItems.npcs.statblock.coreStats')}
            </h4>
            <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              <StatRow
                label={t('libraryItems.npcs.stats.health')}
                value={effective.health}
                recommended={recommended.health}
                overridden={effective.healthOverridden}
                overrideLabel={overrideLabel}
                recommendedLabel={rec(recommended.health)}
              />
              <StatRow
                label={t('libraryItems.npcs.stats.defense')}
                value={effective.defense}
                recommended={recommended.defense}
                overridden={effective.defenseOverridden}
                overrideLabel={overrideLabel}
                recommendedLabel={rec(recommended.defense)}
              />
              <StatRow
                label={t('libraryItems.npcs.stats.movement')}
                value={`${effective.movementMeters} m`}
                recommended={`${recommended.movementMeters} m`}
                overridden={effective.movementOverridden}
                overrideLabel={overrideLabel}
                recommendedLabel={rec(`${recommended.movementMeters} m`)}
              />
              <StatRow label={t('libraryItems.npcs.statblock.primaryAttack')} value={`+${recommended.primaryModifier}`} overrideLabel={overrideLabel} />
              <StatRow label={t('libraryItems.npcs.statblock.primaryDamage')} value={recommended.primaryDamage.label} overrideLabel={overrideLabel} />
              <StatRow label={t('libraryItems.npcs.statblock.primarySkill')} value={t('libraryItems.npcs.statblock.rankValue', { rank: recommended.primarySkillRank })} overrideLabel={overrideLabel} />
            </dl>
          </section>

          <section aria-labelledby="npc-statblock-resist">
            <h4
              id="npc-statblock-resist"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              {t('libraryItems.npcs.statblock.resistances')}
            </h4>
            <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              <StatRow
                label={t('libraryItems.npcs.stats.body')}
                value={effective.resistanceHigh}
                recommended={recommended.resistances.high}
                overridden={effective.resistancesOverridden}
                overrideLabel={overrideLabel}
                recommendedLabel={rec(recommended.resistances.high)}
              />
              <StatRow
                label={t('libraryItems.npcs.stats.reflex')}
                value={effective.resistanceNormal}
                recommended={recommended.resistances.normal}
                overridden={effective.resistancesOverridden}
                overrideLabel={overrideLabel}
                recommendedLabel={rec(recommended.resistances.normal)}
              />
              <StatRow
                label={t('libraryItems.npcs.stats.mind')}
                value={effective.resistanceLow}
                recommended={recommended.resistances.low}
                overridden={effective.resistancesOverridden}
                overrideLabel={overrideLabel}
                recommendedLabel={rec(recommended.resistances.low)}
              />
            </dl>
          </section>

          <section aria-labelledby="npc-statblock-attrs">
            <h4
              id="npc-statblock-attrs"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              {t('libraryItems.npcs.statblock.attributes')}
            </h4>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              {ATTR_KEYS.map((attrKey, index) => (
                <StatRow
                  key={attrKey}
                  label={t(`libraryItems.npcs.attr.${attrKey}`)}
                  value={effective.attributes[index] ?? 0}
                  recommended={recommended.attributeDefaults[index] ?? 0}
                  overridden={effective.attributesOverridden}
                  overrideLabel={overrideLabel}
                  recommendedLabel={rec(recommended.attributeDefaults[index] ?? 0)}
                />
              ))}
            </dl>
          </section>

          {(recommended.impulsesAllowed
            || recommended.wendepunktPerCombat > 0
            || recommended.signatureAbilityBudget > 0) && (
            <section aria-labelledby="npc-statblock-role">
              <h4
                id="npc-statblock-role"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.filters.combatRole')}
              </h4>
              <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {recommended.impulsesAllowed ? (
                  <StatRow label={t('libraryItems.npcs.statblock.impulsesPerRound')} value={recommended.impulsesPerRound} overrideLabel={overrideLabel} />
                ) : null}
                {recommended.wendepunktPerCombat > 0 ? (
                  <StatRow label={t('libraryItems.npcs.statblock.turningPoint')} value={recommended.wendepunktPerCombat} overrideLabel={overrideLabel} />
                ) : null}
                <StatRow
                  label={t('libraryItems.npcs.statblock.signatureBudget')}
                  value={recommended.signatureAbilityBudget}
                  overrideLabel={overrideLabel}
                />
              </dl>
            </section>
          )}

          {definition.combatDetails?.attacks?.trim() ? (
            <section aria-labelledby="npc-statblock-attacks">
              <h4
                id="npc-statblock-attacks"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.combat.attacks')}
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.attacks}</p>
            </section>
          ) : null}

          {definition.combatDetails?.reactions?.trim() ? (
            <section aria-labelledby="npc-statblock-reactions">
              <h4
                id="npc-statblock-reactions"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.combat.reactions')}
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.reactions}</p>
            </section>
          ) : null}

          {definition.combatDetails?.signatures?.trim() ? (
            <section aria-labelledby="npc-statblock-signatures">
              <h4
                id="npc-statblock-signatures"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.combat.signatures')}
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.signatures}</p>
            </section>
          ) : null}

          {definition.combatDetails?.impulseOptions?.trim() ? (
            <section aria-labelledby="npc-statblock-impulses">
              <h4
                id="npc-statblock-impulses"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.statblock.impulses')}
              </h4>
              <p className="whitespace-pre-wrap text-sm">
                {definition.combatDetails.impulseOptions}
              </p>
            </section>
          ) : null}

          {definition.combatDetails?.wendepunkt?.trim() ? (
            <section aria-labelledby="npc-statblock-wendepunkt">
              <h4
                id="npc-statblock-wendepunkt"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.statblock.turningPoint')}
              </h4>
              <p className="whitespace-pre-wrap text-sm">{definition.combatDetails.wendepunkt}</p>
            </section>
          ) : null}

          {(definition.combatDetails?.resistancesNotes?.trim()
            || definition.combatDetails?.weaknessesNotes?.trim()
            || definition.combatDetails?.immunitiesNotes?.trim()) ? (
            <section aria-labelledby="npc-statblock-tags-notes">
              <h4
                id="npc-statblock-tags-notes"
                className="mb-2 text-sm font-semibold text-foreground"
              >
                {t('libraryItems.npcs.statblock.defensesHeading')}
              </h4>
              {definition.combatDetails.resistancesNotes?.trim() ? (
                <p className="whitespace-pre-wrap text-sm">
                  <span className="text-muted-foreground">{t('libraryItems.npcs.combat.resistancesLabel')} </span>
                  {definition.combatDetails.resistancesNotes}
                </p>
              ) : null}
              {definition.combatDetails.weaknessesNotes?.trim() ? (
                <p className="whitespace-pre-wrap text-sm">
                  <span className="text-muted-foreground">{t('libraryItems.npcs.combat.weaknessesLabel')} </span>
                  {definition.combatDetails.weaknessesNotes}
                </p>
              ) : null}
              {definition.combatDetails.immunitiesNotes?.trim() ? (
                <p className="whitespace-pre-wrap text-sm">
                  <span className="text-muted-foreground">{t('libraryItems.npcs.combat.immunitiesLabel')} </span>
                  {definition.combatDetails.immunitiesNotes}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : (
        <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
          {t('libraryItems.npcs.statblock.fullSheetNotice')}
        </p>
      )}

      {definition.tags.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-1.5" aria-label={t('libraryItems.npcs.statblock.tagsAria')}>
          {definition.tags.map((tag) => (
            <Badge key={tag} variant="outline" className="text-xs">
              {tag}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
