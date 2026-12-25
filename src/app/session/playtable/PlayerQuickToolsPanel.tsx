/**
 * PlayerQuickToolsPanel — Player-safe zero-AI live helpers (TOOL-02 / PERFORMANCE).
 * Quick-Math check toggles, 3-point Condition Cheat-Sheet, Encumbrance check &
 * deterministic "Wo waren wir?" 3-point recap card (strictly viewerRole: 'player').
 * Location: src/app/session/playtable/PlayerQuickToolsPanel.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkSimple,
  Calculator,
  FirstAidKit,
  Scales,
} from '@phosphor-icons/react';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  buildDeterministicSessionRecap,
  calculateEncumbranceStatus,
  calculateQuickCheckMath,
  listConditionCheatSheet,
  type RecapInputEntry,
} from '../../../domains/world/live-tools';
import { computeSagaTreeExperienceBonus } from '../../../domains/rules/sagatree/derived-stats/core-formulas';
import { useLocale } from '../../../lib/i18n';

export type PlayerQuickToolsPanelProps = {
  readonly sessionName?: string | null;
  readonly locationName?: string | null;
  readonly characterLevel?: number | null;
  readonly characterStrength?: number | null;
  readonly currentLoad?: number | null;
  readonly rulesetKey?: string | null;
  /** Strictly player-projected entries only — never pass raw GM state. */
  readonly visibleKnowledgeItems?: readonly RecapInputEntry[];
  readonly visibleRollsCount?: number;
};

type ToggleKey =
  | 'advantage'
  | 'disadvantage'
  | 'opportunity'
  | 'coverHalf'
  | 'coverThreeQuarters'
  | 'exhausted';

const TOGGLE_DEFS: readonly {
  readonly key: ToggleKey;
  readonly labelKey:
    | 'common.liveTools.player.toggles.advantage'
    | 'common.liveTools.player.toggles.disadvantage'
    | 'common.liveTools.player.toggles.opportunity'
    | 'common.liveTools.player.toggles.coverHalf'
    | 'common.liveTools.player.toggles.coverThreeQuarters'
    | 'common.liveTools.player.toggles.exhausted';
}[] = [
  { key: 'advantage', labelKey: 'common.liveTools.player.toggles.advantage' },
  { key: 'disadvantage', labelKey: 'common.liveTools.player.toggles.disadvantage' },
  { key: 'opportunity', labelKey: 'common.liveTools.player.toggles.opportunity' },
  { key: 'coverHalf', labelKey: 'common.liveTools.player.toggles.coverHalf' },
  { key: 'coverThreeQuarters', labelKey: 'common.liveTools.player.toggles.coverThreeQuarters' },
  { key: 'exhausted', labelKey: 'common.liveTools.player.toggles.exhausted' },
];

const EMPTY_ITEMS: readonly RecapInputEntry[] = [];

function parseIntOr(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseFloatOr(raw: string, fallback: number): number {
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function rulesetDisplayLabel(key: string): string {
  switch (key) {
    case 'sagatree-core':
      return 'SagaTree Core';
    case 'srd-5.2':
      return 'SRD 5.2';
    default:
      return key;
  }
}

export function PlayerQuickToolsPanel({
  sessionName,
  locationName,
  characterLevel = 1,
  characterStrength = 2,
  currentLoad = 0,
  rulesetKey = 'sagatree-core',
  visibleKnowledgeItems = EMPTY_ITEMS,
  visibleRollsCount = 0,
}: PlayerQuickToolsPanelProps) {
  const { locale, t } = useLocale();
  const [targetDc, setTargetDc] = useState('14');
  const [attr, setAttr] = useState('2');
  const [skill, setSkill] = useState('2');
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({
    advantage: false,
    disadvantage: false,
    opportunity: false,
    coverHalf: false,
    coverThreeQuarters: false,
    exhausted: false,
  });
  const [conditionQuery, setConditionQuery] = useState('');
  const [strengthInput, setStrengthInput] = useState(String(Math.max(0, characterStrength ?? 2)));
  const [loadInput, setLoadInput] = useState(String(Math.max(0, currentLoad ?? 0)));
  const strengthDirtyRef = useRef(false);
  const loadDirtyRef = useRef(false);

  // Sync derived encumbrance defaults when async sheet/panel props arrive (until user edits manually).
  useEffect(() => {
    if (!strengthDirtyRef.current && typeof characterStrength === 'number' && Number.isFinite(characterStrength)) {
      setStrengthInput(String(Math.max(0, characterStrength)));
    }
  }, [characterStrength]);

  useEffect(() => {
    if (!loadDirtyRef.current && typeof currentLoad === 'number' && Number.isFinite(currentLoad)) {
      setLoadInput(String(Math.max(0, currentLoad)));
    }
  }, [currentLoad]);

  const expBonus = useMemo(
    () => computeSagaTreeExperienceBonus(Math.max(1, Math.min(20, characterLevel ?? 1))),
    [characterLevel],
  );

  const checkResult = useMemo(
    () =>
      calculateQuickCheckMath({
        attribute: parseIntOr(attr, 0),
        skill: Math.max(0, parseIntOr(skill, 0)),
        experienceBonus: expBonus,
        target: parseIntOr(targetDc, 12),
        rulesetKey: rulesetKey ?? 'sagatree-core',
        circumstances: toggles,
      }),
    [attr, skill, expBonus, targetDc, rulesetKey, toggles],
  );

  const conditions = useMemo(() => {
    const q = conditionQuery.trim().toLowerCase();
    const list = listConditionCheatSheet(locale);
    if (!q) return list;
    return list.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.bullets.some((b) => b.toLowerCase().includes(q)),
    );
  }, [locale, conditionQuery]);

  const encumbrance = useMemo(
    () =>
      calculateEncumbranceStatus({
        strength: Math.max(0, parseIntOr(strengthInput, 0)),
        currentLoad: Math.max(0, parseFloatOr(loadInput, 0)),
      }),
    [strengthInput, loadInput],
  );

  // Defense-in-depth: ALWAYS enforce viewerRole: 'player' inside PlayerQuickToolsPanel.
  // Pass recentLoreEntries: [] so visibleKnowledgeItems are not duplicated across two recap bullets.
  const recap = useMemo(
    () =>
      buildDeterministicSessionRecap({
        viewerRole: 'player',
        sessionName,
        locationName,
        recentHighlights: visibleKnowledgeItems,
        recentRollsCount: visibleRollsCount,
        recentLoreEntries: [],
        locale,
      }),
    [sessionName, locationName, visibleKnowledgeItems, visibleRollsCount, locale],
  );

  return (
    <div className="@container w-full min-w-0 space-y-3" data-player-quick-tools="tool-02">
      {/* 1) Quick-Math Check Calculator */}
      <section className="space-y-2 rounded-lg border border-border bg-background p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <Calculator className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
            {t('common.liveTools.player.quickMathTitle')}
          </h3>
          <Badge variant="outline" className="text-xs">
            {rulesetDisplayLabel(checkResult.rulesetKey)}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-1.5 @[210px]:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="pqm-attr" className="text-xs">
              {t('common.liveTools.player.attrLabel')}
            </Label>
            <Input
              id="pqm-attr"
              type="number"
              value={attr}
              onChange={(e) => setAttr(e.target.value)}
              className="min-h-11 px-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pqm-skill" className="text-xs">
              {t('common.liveTools.player.skillLabel')}
            </Label>
            <Input
              id="pqm-skill"
              type="number"
              min={0}
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              className="min-h-11 px-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pqm-dc" className="text-xs">
              {t('common.liveTools.player.targetDc')}
            </Label>
            <Input
              id="pqm-dc"
              type="number"
              value={targetDc}
              onChange={(e) => setTargetDc(e.target.value)}
              className="min-h-11 px-2 text-xs"
            />
          </div>
        </div>

        <div
          className="grid grid-cols-2 gap-1.5"
          role="group"
          aria-label={t('common.liveTools.player.quickMathTitle')}
        >
          {TOGGLE_DEFS.map((def) => {
            const pressed = toggles[def.key];
            return (
              <Button
                key={def.key}
                type="button"
                size="sm"
                variant={pressed ? 'default' : 'outline'}
                aria-pressed={pressed}
                data-pqm-toggle={def.key}
                className="min-h-11 min-w-0 px-2 text-xs leading-tight"
                onClick={() =>
                  setToggles((prev) => ({
                    ...prev,
                    [def.key]: !prev[def.key],
                  }))
                }
              >
                <span className="truncate">{t(def.labelKey)}</span>
              </Button>
            );
          })}
        </div>

        <div
          aria-live="polite"
          className="grid grid-cols-1 gap-1.5 rounded-md border border-border bg-card p-2 text-center @[240px]:grid-cols-3"
        >
          <div>
            <p className="text-xs uppercase text-muted-foreground">
              {t('common.liveTools.player.modifierLabel')}
            </p>
            <p className="font-mono text-sm font-bold text-foreground" data-pqm-modifier>
              {checkResult.finalModifier >= 0 ? `+${checkResult.finalModifier}` : checkResult.finalModifier}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">
              {t('common.liveTools.player.chance')}
            </p>
            <p className="font-mono text-sm font-bold text-foreground" data-pqm-chance>
              {checkResult.successChancePct}%
            </p>
            <p className="whitespace-nowrap font-mono text-xs text-muted-foreground" data-pqm-crit>
              {t('common.liveTools.player.critChance')}{' '}
              {new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
                checkResult.critSuccessChancePct,
              )}
              %
            </p>
          </div>
          <div>
            <p className="text-xs uppercase text-muted-foreground">
              {t('common.liveTools.player.safety')}
            </p>
            <p className="font-mono text-xs font-semibold text-foreground">
              {checkResult.safetyEligible ? (
                <>
                  {checkResult.safetyTotal}{' '}
                  <span aria-hidden="true">({checkResult.safetySucceeds ? '✓' : '×'})</span>
                  <span className="sr-only">
                    {checkResult.safetySucceeds
                      ? t('common.liveTools.player.passed')
                      : t('common.liveTools.player.failed')}
                  </span>
                </>
              ) : (
                t('common.liveTools.player.safetyIneligible')
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 2) Deterministic 3-Point Session Recap ("Wo waren wir?") */}
      <section
        className="space-y-2 rounded-lg border border-border bg-background p-2.5"
        data-player-recap-card="tool-02"
      >
        <div className="space-y-0.5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <BookmarkSimple className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
            {t('common.liveTools.player.recapTitle')}
          </h3>
          <p className="text-xs text-muted-foreground">{t('common.liveTools.player.recapZeroLlm')}</p>
        </div>
        <ol className="space-y-1.5 text-xs">
          {recap.points.map((point) => (
            <li key={point.category} className="rounded-md border border-border/70 bg-card px-2 py-1.5">
              <p className="font-semibold text-foreground">{point.heading}</p>
              <p className="text-muted-foreground">{point.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 3) Encumbrance Quick-Check */}
      <section
        className="space-y-2 rounded-lg border border-border bg-background p-2.5"
        data-player-encumbrance-check="tool-02"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <Scales className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
            {t('common.liveTools.player.encumbranceTitle')}
          </h3>
          <Badge
            variant={
              encumbrance.status === 'immobilized'
                ? 'destructive'
                : encumbrance.status === 'overloaded'
                  ? 'outline'
                  : 'secondary'
            }
            className={
              encumbrance.status === 'overloaded'
                ? 'border-accent/60 bg-accent/15 text-xs text-foreground'
                : 'text-xs'
            }
          >
            {locale === 'en' ? encumbrance.labelEn : encumbrance.labelDe}
          </Badge>
        </div>
        <div className="grid grid-cols-1 gap-1.5 @[200px]:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="pqm-str" className="text-xs">
              {t('common.liveTools.player.strengthLabel')}
            </Label>
            <Input
              id="pqm-str"
              type="number"
              min={0}
              value={strengthInput}
              onChange={(e) => {
                strengthDirtyRef.current = true;
                setStrengthInput(e.target.value);
              }}
              className="min-h-11 px-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pqm-load" className="text-xs">
              {t('common.liveTools.player.loadLabel')}
            </Label>
            <Input
              id="pqm-load"
              type="number"
              min={0}
              step="0.5"
              value={loadInput}
              onChange={(e) => {
                loadDirtyRef.current = true;
                setLoadInput(e.target.value);
              }}
              className="min-h-11 px-2 text-xs"
            />
          </div>
        </div>
        <div className="space-y-1">
          <div
            role="progressbar"
            aria-label={t('common.liveTools.player.encumbranceBarLabel')}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, encumbrance.capacity)}
            aria-valuenow={Math.max(0, encumbrance.currentLoad)}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full transition-all motion-reduce:transition-none ${
                encumbrance.status === 'immobilized'
                  ? 'bg-destructive'
                  : encumbrance.status === 'overloaded'
                    ? 'bg-accent'
                    : 'bg-primary'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, encumbrance.utilizationPct))}%` }}
            />
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            {encumbrance.currentLoad} / {encumbrance.capacity} ({encumbrance.utilizationPct}%)
          </p>
        </div>
      </section>

      {/* 4) No-Fluff 3-Point Condition Cheat-Sheet */}
      <section
        className="space-y-2 rounded-lg border border-border bg-background p-2.5"
        data-player-conditions-sheet="tool-02"
      >
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <FirstAidKit className="h-4 w-4 shrink-0 text-primary" weight="regular" aria-hidden="true" />
          {t('common.liveTools.player.conditionsTitle')}
        </h3>
        <Input
          type="search"
          value={conditionQuery}
          onChange={(e) => setConditionQuery(e.target.value)}
          placeholder={t('common.liveTools.player.conditionsFilter')}
          aria-label={t('common.liveTools.player.conditionsFilter')}
          className="min-h-11 text-xs"
        />
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {conditions.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground" role="status">
              {t('common.liveTools.player.noConditionsMatch')}
            </p>
          ) : (
            conditions.map((card) => (
              <div key={card.id} className="rounded-md border border-border/70 bg-card p-2 text-xs">
                <p className="font-semibold text-foreground">{card.label}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                  {card.bullets.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
