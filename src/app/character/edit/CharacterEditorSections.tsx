/**
 * CharacterEditorSections — Focused leaf JSX sections extracted from CharacterEditor.
 * Location: src/app/character/edit/CharacterEditorSections.tsx
 */
import type { CharacterAttributesDto } from '../../../domains/character';
import type { NpcPromotionPlan } from '../../../domains/npc-creature';
import {
  sagaTreeAttributeDefinitions,
  type SagaTreeArchetypeKey,
  type SagaTreeEssenceKey,
} from '../../../domains/rules/sagatree/character-creation';
import { Separator } from '../../../shared/ui/separator';
import { useLocale } from '../../../lib/i18n';
import { IdentityPreviewPills } from '../shared/IdentityPreviewPills';

export function NpcPromotionUnresolvedBanner({ plan }: { plan: NpcPromotionPlan }) {
  const { t } = useLocale();
  return (
    <>
      <p className="font-medium">{t('editors.character.unresolvedChoices', { count: plan.unresolvedChoices.length })}</p>
      <p className="mt-1 text-muted-foreground">
        {t('editors.character.unresolvedChoicesDesc')}
      </p>
      <ul className="mt-2 list-inside list-disc text-muted-foreground">
        {plan.unresolvedChoices.map((choice) => (
          <li key={choice.key}>
            <span className="text-foreground">{choice.labelDe}</span>
            {' — '}
            {choice.reason}
          </li>
        ))}
      </ul>
    </>
  );
}

export function CharacterStageStatsSummary({
  showIdentityPills,
  essenceProfile,
  essenceLabel,
  characterArchetype,
  archetypeLabel,
  health,
  defense,
  movement,
  recovery,
  attributes,
  totalStartSkillPoints,
  inventoryLoad,
  carryCapacity,
  overloaded,
  labels,
}: {
  showIdentityPills: boolean;
  essenceProfile: SagaTreeEssenceKey | undefined;
  essenceLabel: string | undefined;
  characterArchetype: SagaTreeArchetypeKey | undefined;
  archetypeLabel: string | undefined;
  health: number;
  defense: number;
  movement: number;
  recovery: number;
  attributes: CharacterAttributesDto;
  totalStartSkillPoints: number;
  inventoryLoad: number;
  carryCapacity: number;
  overloaded: boolean;
  labels: {
    health: string;
    defense: string;
    movement: string;
    recovery: string;
    startSkills: string;
    inventoryLoad: string;
  };
}) {
  const { t } = useLocale();
  return (
    <>
      {showIdentityPills ? (
        <IdentityPreviewPills
          essenceKey={essenceProfile}
          essenceLabel={essenceLabel}
          archetypeKey={characterArchetype}
          archetypeLabel={archetypeLabel}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t('editors.character.chooseArchetypeEssence')}</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">{labels.health}</p>
          <p className="mt-1 text-lg font-semibold">{health}</p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">{labels.defense}</p>
          <p className="mt-1 text-lg font-semibold">{defense}</p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">{labels.movement}</p>
          <p className="mt-1 text-lg font-semibold">{movement} m</p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-xs text-muted-foreground">{labels.recovery}</p>
          <p className="mt-1 text-lg font-semibold">{recovery}</p>
        </div>
      </div>
      <Separator />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {sagaTreeAttributeDefinitions.map((attribute) => (
          <div key={attribute.key} className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{attribute.shortLabel}</span>
            <span className="font-semibold">+{attributes[attribute.key]}</span>
          </div>
        ))}
      </div>
      <Separator />
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{labels.startSkills}</span>
        <span className="font-semibold">{totalStartSkillPoints} / 10</span>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{labels.inventoryLoad}</span>
        <span className={overloaded ? 'font-semibold text-destructive' : 'font-semibold'}>
          {inventoryLoad} / {carryCapacity}
        </span>
      </div>
    </>
  );
}
