/**
 * Attributes sub-tab inside CharacterEditor (skills, attribute bonus cards, derived connectors).
 * Location: src/app/character/edit/CharacterAttributesTab.tsx
 */
import type { Dispatch, SetStateAction } from 'react';
import { Question } from '@phosphor-icons/react';
import { Badge } from '../../../shared/ui/badge';
import { Label } from '../../../shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select';
import { SelectItemText } from '@radix-ui/react-select';
import { Separator } from '../../../shared/ui/separator';
import { TabsContent } from '../../../shared/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../shared/ui/tooltip';
import type { CharacterAttributesDto } from '../../../domains/character';
import {
  canAssignSagaTreeAttributeAdvance,
  getSagaTreeAttributeAdvanceBudget,
  getSagaTreeAttributeBonusLevelGuide,
  SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS,
  SAGA_TREE_ATTRIBUTE_BONUS_CAP,
  SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET,
  SAGA_TREE_START_ATTRIBUTE_BONUS_CAP,
  type SagaTreeAttributeAdvanceLevel,
  type SagaTreeAttributeAdvances,
} from '../../../domains/rules/sagatree/attribute-progression';
import {
  sagaTreeAttributeDefinitions,
  sagaTreeSkillDefinitions,
  type SagaTreeAttributeKey,
  type SagaTreeSkillKey,
} from '../../../domains/rules/sagatree/character-creation';
import type {
  SagaTreeBackgroundSkillPoints,
  SagaTreeSkillAdvanceDto,
  SagaTreeSpecializationRecordDto,
} from '../../../domains/rules/sagatree';
import { CharacterSkillsPanel, RuleHelp } from '../progression';
import { DerivedStatCard } from '../shared/DerivedStatCard';
import { AttributeDerivedConnector } from '../../../shared/ui/AttributeDerivedConnector';
import { AttributeD20Icon } from '../../../shared/ui/AttributeD20Icon';
import {
  DERIVED_SELECTOR_BY_LABEL,
  getAttributeOptionExtraDerivedHint,
} from './characterEditorHelpers';

type DerivedStatEntry = Parameters<typeof DerivedStatCard>[0];

export interface CharacterAttributesTabProps {
  readonly characterArchetype: string;
  readonly characterLevel: number;
  readonly attributes: CharacterAttributesDto;
  readonly baseAttributes: CharacterAttributesDto;
  readonly freeSkillRanks: Record<SagaTreeSkillKey, number>;
  readonly onFreeRanksChange: Dispatch<SetStateAction<Record<SagaTreeSkillKey, number>>>;
  readonly selectedBackgroundPool: readonly SagaTreeSkillKey[];
  readonly backgroundSkillPoints: SagaTreeBackgroundSkillPoints;
  readonly archetypeTrainingSkill: SagaTreeSkillKey | '';
  readonly skillAdvances: SagaTreeSkillAdvanceDto[];
  readonly onSkillAdvancesChange: Dispatch<SetStateAction<SagaTreeSkillAdvanceDto[]>>;
  readonly specializations: SagaTreeSpecializationRecordDto[];
  readonly onSpecializationsChange: Dispatch<SetStateAction<SagaTreeSpecializationRecordDto[]>>;
  readonly selectedSkill: SagaTreeSkillKey | null;
  readonly onSelectedSkillChange: Dispatch<SetStateAction<SagaTreeSkillKey | null>>;
  readonly attributePointsUsed: number;
  readonly attributeAdvanceBudget: number;
  readonly attributeAdvancesUsed: number;
  readonly attributeAdvanceLevels: readonly SagaTreeAttributeAdvanceLevel[];
  readonly attributeAdvances: SagaTreeAttributeAdvances;
  readonly attributeDistributionValid: boolean;
  readonly setAttribute: (attribute: SagaTreeAttributeKey, value: string) => void;
  readonly setAttributeAdvance: (level: SagaTreeAttributeAdvanceLevel, key: SagaTreeAttributeKey) => void;
  readonly connectedAttribute: SagaTreeAttributeKey | null;
  readonly setConnectedAttribute: Dispatch<SetStateAction<SagaTreeAttributeKey | null>>;
  readonly setHoveredAttribute: Dispatch<SetStateAction<SagaTreeAttributeKey | null>>;
  readonly finalSkillRanks: Record<SagaTreeSkillKey, number>;
  readonly activeAttribute: SagaTreeAttributeKey | null;
  readonly attributeConnectorAnimated: boolean;
  readonly connectedTargetSelectors: readonly string[];
  readonly visibleDerivedCards: readonly DerivedStatEntry[];
  readonly dimmedDerivedCards: readonly DerivedStatEntry[];
}

export function CharacterAttributesTab({
  characterArchetype,
  characterLevel,
  attributes,
  baseAttributes,
  freeSkillRanks,
  onFreeRanksChange,
  selectedBackgroundPool,
  backgroundSkillPoints,
  archetypeTrainingSkill,
  skillAdvances,
  onSkillAdvancesChange,
  specializations,
  onSpecializationsChange,
  selectedSkill,
  onSelectedSkillChange,
  attributePointsUsed,
  attributeAdvanceBudget,
  attributeAdvancesUsed,
  attributeAdvanceLevels,
  attributeAdvances,
  attributeDistributionValid,
  setAttribute,
  setAttributeAdvance,
  connectedAttribute,
  setConnectedAttribute,
  setHoveredAttribute,
  finalSkillRanks,
  activeAttribute,
  attributeConnectorAnimated,
  connectedTargetSelectors,
  visibleDerivedCards,
  dimmedDerivedCards,
}: CharacterAttributesTabProps) {
  return (
    <TabsContent value="attributes" className="mt-4 space-y-7">
      <section className="space-y-4">
        <h3 className="font-semibold">Attribute</h3>
        {!characterArchetype ? (
          <div className="rounded-lg border border-dashed border-border bg-muted/10 px-4 py-3 text-sm text-muted-foreground">
            Der Archetyp-Punkt ist noch offen. Wähle unter <strong>Archetype</strong> zuerst eine Rolle und eine typische Fertigkeit.
          </div>
        ) : null}
        <CharacterSkillsPanel
          characterLevel={characterLevel}
          attributes={attributes}
          freeRanks={freeSkillRanks}
          onFreeRanksChange={onFreeRanksChange}
          backgroundPoolSkills={[...selectedBackgroundPool]}
          backgroundSkillPoints={backgroundSkillPoints}
          archetypeTrainingSkill={archetypeTrainingSkill || undefined}
          skillAdvances={skillAdvances}
          onSkillAdvancesChange={onSkillAdvancesChange}
          specializations={specializations}
          onSpecializationsChange={onSpecializationsChange}
          selectedSkill={selectedSkill}
          onSelectedSkillChange={onSelectedSkillChange}
        />
      </section>

      <Separator />

      <section className="space-y-4" data-attr-connector-section>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="font-semibold">Attributsbonus (=D20 + Bonus)</h3>
              <RuleHelp label="Attributbonus" contentClassName="max-h-[min(24rem,70vh)] max-w-[min(22rem,90vw)] overflow-y-auto">
                <div className="space-y-2 text-xs leading-relaxed">
                  <p>
                    Für jedes Grundattribut werden Bonuspunkte verteilt. Diese werden bei Attributschecks dem D20 Wurf dazu gerechnet. Auf Level 1 kannst du insgesamt {SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET} Punkte verteilen. Je Attribut kann ein Bonus auf Level 1 maximal +{SAGA_TREE_START_ATTRIBUTE_BONUS_CAP} geben. Die Basisverteilung wird beim Levelaufstieg nicht neu verteilt. Auf Level {SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS[0]} wird das Cap auf +{SAGA_TREE_ATTRIBUTE_BONUS_CAP} angehoben und du kannst einen weiteren Bonuspunkt auf ein Attribut deiner Wahl verteilen. Auf Level {SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS[1]} erhältst du einen weiteren Bonuspunkt welchen du wieder auf ein Grundattribut deiner Wahl verteilen kannst.
                  </p>
                  <p>
                    +0 bedeutet keinen positiven Bonus, nicht Handlungsunfähigkeit. Das bedeutet bei einem Check für dieses Attribut wird nur ein D20 gewürfelt und kein Bonus dazu gerechnet. Boni welche durch andere Mechaniken ausgelöst werden, sind davon nicht betroffen.
                  </p>
                  <p className="font-medium">Bonus-Obergrenzen nach Level:</p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {getSagaTreeAttributeBonusLevelGuide().map(({ levelLabel, maxBonus, description }) => (
                      <li key={levelLabel}>
                        Level {levelLabel}: Bonus max. +{maxBonus} ({description})
                      </li>
                    ))}
                  </ul>
                  <p>
                    Wird ein Charakter auf einem höheren Level mit Bonuspunktveränderung erstellt gelten die entsprechenden Bonuspunkte-Regeln. Beispiel Charakter wird auf Level {SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS[0]} erstellt -&gt; Grundattribute können jeweils einen Bonus +{SAGA_TREE_ATTRIBUTE_BONUS_CAP} bekommen. Es bleiben {SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET} Basis-Bonuspunkte (+0 bis +{SAGA_TREE_START_ATTRIBUTE_BONUS_CAP}) plus {getSagaTreeAttributeAdvanceBudget(SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS[0])} separater Entwicklungsslot — nicht {SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET + getSagaTreeAttributeAdvanceBudget(SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS[0])} frei verteilbare Punkte.
                  </p>
                </div>
              </RuleHelp>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Verteile {SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET} Bonuspunkte auf Level 1. Diese werden immer als Bonus dem D20 Wurf dazugerechnet. Für weitere Infos klick auf das Fragezeichen.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={attributePointsUsed === SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET ? 'default' : 'destructive'}>{attributePointsUsed} / {SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET} Bonuspunkte</Badge>
            {attributeAdvanceBudget > 0 ? <Badge variant={attributeAdvancesUsed === attributeAdvanceBudget ? 'default' : 'destructive'}>{attributeAdvancesUsed} / {attributeAdvanceBudget} Entwicklung</Badge> : null}
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="rounded-lg border border-border bg-muted/10 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Attributscheck</p>
            <p className="mt-1 text-base font-semibold">1W20 + Attributbonus</p>
            <p className="mt-2 text-sm text-muted-foreground">Ein Bonus von +0 bedeutet: nur der W20 zaehlt. Situative Boni und Mali kommen erst im eigentlichen Check dazu.</p>
          </div>
          <div className="rounded-lg border border-border bg-muted/10 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Startverteilung</p>
            <p className="mt-1 text-sm font-medium">Level 1: {SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET} Bonuspunkte gesamt, maximal +{SAGA_TREE_START_ATTRIBUTE_BONUS_CAP} pro Attribut.</p>
            {attributeAdvanceBudget > 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Auf Level {attributeAdvanceLevels.join(' und ')} kommt {attributeAdvanceBudget === 1 ? 'ein separater Entwicklungsslot' : `${attributeAdvanceBudget} separate Entwicklungsslots`} dazu. Diese Slots erhoehen bestehende Werte und sind keine freie Neuverteilung.</p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Spaeter kommen auf Level {SAGA_TREE_ATTRIBUTE_ADVANCE_LEVELS.join(' und ')} separate Entwicklungsslots dazu. Diese erhoehen bestehende Werte und sind keine freie Neuverteilung.</p>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {sagaTreeAttributeDefinitions.map((attribute) => (
            <div
              key={attribute.key}
              data-attr-card={attribute.key}
              role="button"
              tabIndex={0}
              onClick={() => setConnectedAttribute(attribute.key)}
              onMouseEnter={() => setHoveredAttribute(attribute.key)}
              onMouseLeave={() => setHoveredAttribute((current) => (current === attribute.key ? null : current))}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                const target = event.target;
                if (!(target instanceof Element)) return;
                if (target.closest('button, a, input, textarea, select, [role="combobox"], [role="listbox"], [data-slot="select-trigger"]')) return;
                if (target !== event.currentTarget && target.closest('[data-attr-card]') !== event.currentTarget) return;
                event.preventDefault();
                setConnectedAttribute(attribute.key);
              }}
              className={`relative flex h-full cursor-pointer flex-col pt-0.5 items-center justify-center gap-2 rounded-lg border bg-card p-3 text-center transition-colors ${connectedAttribute === attribute.key ? 'border-primary bg-primary/5' : selectedSkill && sagaTreeSkillDefinitions.find((skill) => skill.key === selectedSkill)?.attribute === attribute.key ? 'border-primary/60 bg-primary/5' : 'border-border hover:border-primary/60'}`}
            >
              <div className="flex w-full items-start justify-center"><span className="opacity-60 [&_svg]:size-3" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}><RuleHelp label={attribute.label}>{attribute.description}</RuleHelp></span></div>
              <div className="flex w-full flex-col items-center gap-1">
                <p className="text-sm font-semibold leading-tight">{attribute.label}</p>
                <span className="inline-flex items-center rounded-full border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{attribute.shortLabel}</span>
              </div>
              <AttributeD20Icon className="my-0.5" />
              <Select value={String(baseAttributes[attribute.key])} onValueChange={(value) => { setAttribute(attribute.key, value); setConnectedAttribute(attribute.key); }}>
                <SelectTrigger className="w-full min-h-11 min-w-[4.75rem] justify-center gap-1 px-2 text-xs font-medium *:data-[slot=select-value]:line-clamp-none [&_svg:not([class*='size-'])]:size-3.5" aria-label={`${attribute.label} Grundbonus`} onClick={(event) => { event.stopPropagation(); setConnectedAttribute(attribute.key); }} onPointerDown={(event) => event.stopPropagation()}>
                  <SelectValue>+{baseAttributes[attribute.key]} Bonus</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {[0, 1, 2, 3, 4].map((value) => {
                    const advanceCount = attributeAdvanceLevels.filter((advanceLevel) => attributeAdvances[advanceLevel] === attribute.key).length;
                    const finalValue = value + advanceCount;
                    const extraHint = getAttributeOptionExtraDerivedHint(attribute.key, finalValue, attributes, finalSkillRanks.athletics, finalSkillRanks.acrobatics);
                    return (
                      <SelectItem key={value} value={String(value)} textValue={`+${value} Bonus`} disabled={finalValue > SAGA_TREE_ATTRIBUTE_BONUS_CAP} className={extraHint ? 'pr-10' : undefined}>
                        <SelectItemText>+{value} Bonus</SelectItemText>
                        {extraHint ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label="Zusätzlichen abgeleiteten Wert erklären"
                                className="pointer-events-auto ml-auto inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-primary hover:bg-primary/10"
                                onClick={(event) => event.stopPropagation()}
                                onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
                              >
                                <Question className="pointer-events-none size-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={8} className="max-w-[260px] text-left leading-relaxed">
                              {extraHint}
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        {attributeAdvanceLevels.length > 0 ? (
          <div className="rounded-lg border border-border bg-muted/10 p-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h4 className="font-medium">Permanente Attributentwicklung</h4>
                <p className="text-sm text-muted-foreground">Ab Level 8 und 16 kannst du jeweils ein Attribut dauerhaft weiterentwickeln. Die Wahl erhöht deine bestehende Basis; sie erlaubt keine kostenlose Neuverteilung. Reguläres Maximum: +5.</p>
              </div>
              <Badge variant="outline">{attributeAdvanceBudget} Entwicklung durch Level</Badge>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {attributeAdvanceLevels.map((advanceLevel) => (
                <div key={advanceLevel} className="space-y-1.5">
                  <Label>Permanente Entwicklung (Level {advanceLevel})</Label>
                  <Select value={attributeAdvances[advanceLevel]} onValueChange={(value) => { if (sagaTreeAttributeDefinitions.some((entry) => entry.key === value)) setAttributeAdvance(advanceLevel, value as SagaTreeAttributeKey); }}>
                    <SelectTrigger className="min-h-11"><SelectValue placeholder="Attribut wählen" /></SelectTrigger>
                    <SelectContent>
                      {sagaTreeAttributeDefinitions.map((entry) => (
                        <SelectItem key={entry.key} value={entry.key} disabled={!canAssignSagaTreeAttributeAdvance(baseAttributes, attributeAdvances, characterLevel, advanceLevel, entry.key)}>
                          {entry.label} · aktuell +{attributes[entry.key]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            {!attributeDistributionValid && attributePointsUsed === SAGA_TREE_START_ATTRIBUTE_BONUS_BUDGET ? <p className="mt-3 text-xs text-destructive">Vergib alle verfügbaren Entwicklungspunkte und achte darauf, dass kein Endwert +5 überschreitet.</p> : null}
          </div>
        ) : null}
        {activeAttribute === 'charisma' ? (
          <p className="text-center text-[11px] text-muted-foreground">Charisma fließt in keinen abgeleiteten Wert ein.</p>
        ) : null}
        <div className="space-y-1">
          {!activeAttribute ? (
            <div className="mb-3"><h3 className="font-semibold">Abgeleitete Werte</h3><p className="text-sm text-muted-foreground">Diese Werte werden aus Attributen, Fertigkeiten und Erfahrungsbonus berechnet und nicht direkt bearbeitet. Klicke auf eine Attributkarte, um nur die relevanten Werte zu sehen.</p></div>
          ) : null}
          <AttributeDerivedConnector
            sourceAttribute={activeAttribute}
            animated={attributeConnectorAnimated}
            targetSelectors={[...connectedTargetSelectors]}
          />
          <div className={activeAttribute ? (visibleDerivedCards.length <= 1 ? 'grid gap-3 grid-cols-1 max-w-md' : visibleDerivedCards.length === 2 ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-3') : 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3'}>
            {visibleDerivedCards.map((entry) => (
              <div key={entry.label} data-derived-card={DERIVED_SELECTOR_BY_LABEL[entry.label]} className="[&>div]:h-full">
                <DerivedStatCard {...entry} highlighted={Boolean(activeAttribute)} />
              </div>
            ))}
          </div>
          {activeAttribute && dimmedDerivedCards.length > 0 ? (
            <div className="mt-4 grid gap-3 opacity-40 sm:grid-cols-2 xl:grid-cols-3">
              {dimmedDerivedCards.map((entry) => (
                <div key={entry.label} data-derived-card={DERIVED_SELECTOR_BY_LABEL[entry.label]} className="[&>div]:h-full">
                  <DerivedStatCard {...entry} />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </TabsContent>
  );
}
