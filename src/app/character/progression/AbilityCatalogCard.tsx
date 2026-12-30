/**
 * AbilityCatalogCard — Renders a single SagaTree v0.1 catalog ability card with setting variant.
 * Location: src/app/character/progression/AbilityCatalogCard.tsx
 */
import { Check, Lock, Sparkle } from '@phosphor-icons/react';
import {
  getAbilityVariant,
  toRomanAbilityRank,
  type SagaTreeAbilityActionType,
  type SagaTreeAbilityEligibilityResult,
  type SagaTreeAbilitySettingKey,
  type SagaTreeSelectableAbility,
} from '../../../domains/rules/sagatree/abilities';
import { useLocale } from '../../../lib/i18n';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { AbilityEmblem } from '../../../shared/ui/icons/AbilityIcon';

export const ABILITY_SOURCE_LABEL_KEYS = {
  fighter: 'editors.character.abilities.source.fighter',
  thinker: 'editors.character.abilities.source.thinker',
  healer: 'editors.character.abilities.source.healer',
  rebel: 'editors.character.abilities.source.rebel',
  diplomat: 'editors.character.abilities.source.diplomat',
  physical: 'editors.character.abilities.source.physical',
  mental: 'editors.character.abilities.source.mental',
  spiritual: 'editors.character.abilities.source.spiritual',
  bound: 'editors.character.abilities.source.bound',
  technological: 'editors.character.abilities.source.technological',
} as const;

export const ABILITY_ACTION_LABEL_KEYS = {
  Passiv: 'editors.character.abilities.action.passive',
  Reaktion: 'editors.character.abilities.action.reaction',
  Hauptaktion: 'editors.character.abilities.action.main',
  Bewegung: 'editors.character.abilities.action.movement',
  Erkundungsaktion: 'editors.character.abilities.action.exploration',
} as const satisfies Record<SagaTreeAbilityActionType, string>;

interface AbilityCatalogCardProps {
  ability: SagaTreeSelectableAbility;
  setting: SagaTreeAbilitySettingKey;
  selected?: boolean;
  eligibility?: SagaTreeAbilityEligibilityResult;
  onSelect?: () => void;
  selectLabel?: string;
  compact?: boolean;
  testId?: string;
}

export function AbilityCatalogCard({
  ability,
  setting,
  selected = false,
  eligibility,
  onSelect,
  selectLabel,
  compact = false,
  testId,
}: AbilityCatalogCardProps) {
  const { t } = useLocale();
  const variant = getAbilityVariant(ability, setting);
  const rankLabel = t('editors.character.abilities.rankBadge', {
    rank: toRomanAbilityRank(ability.rank),
  });
  const sourceLabel = t(ABILITY_SOURCE_LABEL_KEYS[ability.source]);
  const actionLabel = t(ABILITY_ACTION_LABEL_KEYS[ability.actionType]);
  const locked = eligibility !== undefined && !eligibility.eligible;
  const reasonId = locked ? `${testId ?? ability.id}-prereq` : undefined;

  return (
    <article
      data-testid={testId}
      data-ability-id={ability.id}
      className={`${onSelect ? 'group ' : ''}min-w-0 rounded-lg border p-3.5 transition-colors ${
        selected
          ? 'border-primary bg-primary/10'
          : locked
            ? 'border-border/70 bg-muted/15'
            : 'border-border bg-card hover:border-accent'
      }`}
    >
      <div className="flex flex-col gap-2.5 @[420px]/controls:flex-row @[420px]/controls:items-start @[420px]/controls:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <AbilityEmblem
            abilityId={ability.id}
            source={ability.source}
            sourceType={ability.sourceType}
            rank={ability.rank}
            selected={selected}
            locked={locked}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h5 className="text-sm font-bold text-foreground">{variant.name}</h5>
              {variant.name !== ability.name ? (
                <span className="font-mono text-xs text-muted-foreground">({ability.name})</span>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline" className="text-xs">
                {sourceLabel}
              </Badge>
              <Badge variant={selected ? 'default' : 'secondary'} className="text-xs">
                {rankLabel}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {actionLabel}
              </Badge>
              <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left text-xs">
                {ability.limit}
              </Badge>
              {ability.signature ? (
                <Badge variant="outline" className="gap-1 border-accent/60 text-xs text-foreground">
                  <Sparkle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                  {t('editors.character.abilities.signature')}
                </Badge>
              ) : null}
              <Badge variant="outline" className="font-mono text-xs">
                {t('editors.character.abilities.minLevel', { level: ability.minimumLevel })}
              </Badge>
              {selected && !onSelect ? (
                <Badge variant="default" className="gap-1 text-xs">
                  <Check className="h-3.5 w-3.5 shrink-0" weight="bold" aria-hidden />
                  {t('editors.character.abilities.selected')}
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
        {onSelect ? (
          <Button
            type="button"
            variant={selected ? 'default' : 'outline'}
            className="min-h-11 shrink-0 gap-1.5 text-xs"
            aria-pressed={selected}
            aria-describedby={reasonId}
            disabled={locked && !selected}
            onClick={onSelect}
          >
            {selected ? (
              <Check className="h-4 w-4 shrink-0" weight="bold" aria-hidden />
            ) : locked ? (
              <Lock className="h-4 w-4 shrink-0" aria-hidden />
            ) : null}
            <span>
              {selected
                ? t('editors.character.abilities.selected')
                : (selectLabel ?? t('editors.character.abilities.choose'))}
            </span>
          </Button>
        ) : null}
      </div>

      {eligibility && !eligibility.eligible ? (
        <p
          id={reasonId}
          role="status"
          className="mt-2 rounded-md border border-accent/50 bg-accent/10 px-2.5 py-1.5 text-xs text-foreground"
        >
          {eligibility.reason === 'rank-prerequisites'
            ? t('editors.character.abilities.prereqHint', {
                current: eligibility.currentLowerCount ?? 0,
                required: eligibility.requiredLowerCount ?? ability.minimumLowerSourceAbilities,
                source: sourceLabel,
                rank: toRomanAbilityRank(ability.rank),
              })
            : eligibility.reason === 'level-locked'
              ? t('editors.character.abilities.minLevel', { level: ability.minimumLevel })
              : eligibility.reason === 'duplicate'
                ? t('editors.character.abilities.alreadyChosen')
                : t('editors.character.abilities.sourceLocked')}
        </p>
      ) : null}

      <div className="mt-2.5 space-y-1.5 text-xs leading-relaxed">
        {ability.checkDescription ? (
          <p className="text-muted-foreground">
            <strong className="font-semibold text-foreground">
              {t('editors.character.abilities.checkLabel')}:
            </strong>{' '}
            {ability.checkDescription}
          </p>
        ) : null}
        <p className="text-foreground">
          <strong className="font-semibold">{t('editors.character.abilities.effectLabel')}:</strong>{' '}
          {ability.effect}
        </p>
        {!compact ? (
          <>
            <p className="text-muted-foreground">
              <strong className="font-semibold text-foreground">
                {t('editors.character.abilities.failureLabel')}:
              </strong>{' '}
              {ability.failure}
            </p>
            {ability.requirements.length > 0 ? (
              <p className="text-muted-foreground">
                <strong className="font-semibold text-foreground">
                  {t('editors.character.abilities.requirementsLabel')}:
                </strong>{' '}
                {ability.requirements.join(' · ')}
              </p>
            ) : null}
            <p className="italic text-muted-foreground">{variant.interpretation}</p>
          </>
        ) : null}
      </div>
    </article>
  );
}
