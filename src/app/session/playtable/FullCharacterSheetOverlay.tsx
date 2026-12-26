/**
 * FullCharacterSheetOverlay — Interactive in-game character sheet dialog + GM controls (MP-U04 / #1363).
 * Location: src/app/session/playtable/FullCharacterSheetOverlay.tsx
 *
 * Security & DS invariants:
 * - 100% SagaTree Design System (`src/shared/ui/*`, `@phosphor-icons/react`, `Darker Grotesque`,
 *   semantic theme tokens, zero hex hardcodes, zero legacy icon sets, strict typing).
 * - ALL derived vitals computed strictly by `buildCharacterSheetOverlayModel` -> SagaTree rules kernel.
 * - GM controls tab (secret GM Notes + Scene/Enemy visibility toggles) renders strictly when `role === 'gm'`.
 * - ZERO client-side RNG: every roll & resource mutation dispatches through host-authoritative commands.
 */
import * as React from 'react';
import {
  ArrowClockwise, CircleNotch, Crosshair, DiceSix, Eye, FirstAid,
  Flame, Moon, Shield, Sparkle, SunHorizon, Sword,
} from '@phosphor-icons/react';
import type { SagaTreeSkillKey } from '../../../domains/rules/sagatree/character-creation';
import { buildCharacterSheetOverlayModel } from '../../../domains/session/contracts/character-sheet-overlay';
import type { EncounterParticipant } from '../../../domains/session/contracts/combat-encounter';
import { Avatar, AvatarFallback, AvatarImage } from '../../../shared/ui/avatar';
import { Badge } from '../../../shared/ui/badge';
import { Button } from '../../../shared/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../shared/ui/dialog';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import { Switch } from '../../../shared/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../shared/ui/tabs';
import { Textarea } from '../../../shared/ui/textarea';
import { useLocale } from '../../../lib/i18n';
import { DiceConsole, type DiceConsoleRollInput } from './DiceConsole';

export type FullCharacterSheetRole = 'gm' | 'player';

export interface FullCharacterSheetOverlayProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly role: FullCharacterSheetRole;
  readonly characterId: string;
  readonly publicId: string | null;
  readonly name: string;
  readonly level: number;
  readonly portraitUrl?: string | null;
  readonly sheet: Record<string, unknown>;
  readonly resources?: {
    readonly tempHp?: number;
    readonly drive?: number | null;
    readonly driveMax?: number;
    readonly lastRest?: string | null;
  };
  readonly encounterHp?: { readonly hpCurrent: number; readonly hpMax: number } | null;
  readonly gmNotes?: string;
  readonly sceneVisible?: boolean;
  readonly encounterNpcs?: readonly EncounterParticipant[];
  readonly disabled?: boolean;
  readonly errorDetail?: string | null;
  readonly onRollCheck?: (skill: SagaTreeSkillKey) => Promise<boolean>;
  readonly onRollFormula?: (input: DiceConsoleRollInput) => Promise<boolean>;
  readonly onSheetAction?: (
    action: 'shortRest' | 'longRest' | 'resetResources' | 'setTempHp' | 'setDrive' | 'setGmNote' | 'setSceneVisible',
    extra?: Record<string, unknown>,
  ) => Promise<boolean>;
  readonly onDamage?: (amount: number, mode: 'damage' | 'heal') => Promise<boolean>;
  readonly onToggleNpcHidden?: (participantId: string, hidden: boolean) => Promise<boolean>;
}

export function FullCharacterSheetOverlay({
  open,
  onOpenChange,
  role,
  characterId,
  publicId,
  name,
  level,
  portraitUrl = null,
  sheet,
  resources,
  encounterHp = null,
  gmNotes = '',
  sceneVisible = true,
  encounterNpcs = [],
  disabled = false,
  errorDetail = null,
  onRollCheck,
  onRollFormula,
  onSheetAction,
  onDamage,
  onToggleNpcHidden,
}: FullCharacterSheetOverlayProps) {
  const { t } = useLocale();
  const idPrefix = React.useId();
  const model = React.useMemo(
    () =>
      buildCharacterSheetOverlayModel({
        id: characterId,
        publicId,
        name,
        level,
        portraitUrl,
        sheet,
        resources,
        encounterHp,
        gmNotes: role === 'gm' ? gmNotes : '',
      }),
    [characterId, publicId, name, level, portraitUrl, sheet, resources, encounterHp, gmNotes, role],
  );

  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = React.useState(false);
  const [damageAmount, setDamageAmount] = React.useState('5');
  const [damageInvalid, setDamageInvalid] = React.useState(false);
  const [tempHpInput, setTempHpInput] = React.useState(String(model.tempHp));
  const [tempHpInvalid, setTempHpInvalid] = React.useState(false);
  const [noteDraft, setNoteDraft] = React.useState(model.gmNotes);
  const noteDirtyRef = React.useRef(false);
  const tempHpDirtyRef = React.useRef(false);
  const inFlightRef = React.useRef(false);
  const errorDetailRef = React.useRef(errorDetail);
  errorDetailRef.current = errorDetail;

  React.useEffect(() => {
    setFeedback(null);
    setFeedbackIsError(false);
    setDamageInvalid(false);
    setTempHpInvalid(false);
    noteDirtyRef.current = false;
    tempHpDirtyRef.current = false;
    setNoteDraft(model.gmNotes);
    setTempHpInput(String(model.tempHp));
  }, [characterId, open]);

  React.useEffect(() => {
    if (!tempHpDirtyRef.current) {
      setTempHpInput(String(model.tempHp));
    }
  }, [model.tempHp]);

  React.useEffect(() => {
    if (!noteDirtyRef.current) {
      setNoteDraft(model.gmNotes);
    }
  }, [model.gmNotes]);

  const runAction = async (
    key: string,
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okText: string,
    failText: string,
  ): Promise<boolean> => {
    if (inFlightRef.current || disabled) return false;
    inFlightRef.current = true;
    setBusyKey(key);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      const outcome = await fn();
      if (outcome.ok) {
        setFeedbackIsError(false);
        setFeedback(okText);
        return true;
      }
      setFeedbackIsError(true);
      setFeedback(outcome.error || errorDetailRef.current || failText);
      return false;
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(err instanceof Error ? err.message : failText);
      return false;
    } finally {
      inFlightRef.current = false;
      setBusyKey(null);
    }
  };

  const initials = model.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'PC';

  const handleDamage = async (mode: 'damage' | 'heal') => {
    if (!onDamage) return;
    const raw = damageAmount.trim();
    if (!/^\d+$/.test(raw)) {
      setDamageInvalid(true);
      setFeedbackIsError(true);
      setFeedback(t('sagaSession.playtable.sheet.damageIntError'));
      return;
    }
    const n = Number.parseInt(raw, 10);
    if (n < 0 || n > 9999) {
      setDamageInvalid(true);
      setFeedbackIsError(true);
      setFeedback(t('sagaSession.playtable.carousel.amountRangeError'));
      return;
    }
    setDamageInvalid(false);
    await runAction(
      `hp:${mode}`,
      async () => ({ ok: await onDamage(n, mode) }),
      mode === 'heal'
        ? t('sagaSession.playtable.sheet.healed', { amount: n })
        : t('sagaSession.playtable.sheet.damageApplied', { amount: n }),
      mode === 'heal'
        ? t('sagaSession.playtable.carousel.healFailed')
        : t('sagaSession.playtable.carousel.damageFailed'),
    );
  };

  const handleSetTempHp = async () => {
    if (!onSheetAction) return;
    const raw = tempHpInput.trim();
    if (!/^\d+$/.test(raw)) {
      setTempHpInvalid(true);
      setFeedbackIsError(true);
      setFeedback(t('sagaSession.playtable.sheet.tempHpIntError'));
      return;
    }
    const n = Number.parseInt(raw, 10);
    if (n < 0 || n > 999) {
      setTempHpInvalid(true);
      setFeedbackIsError(true);
      setFeedback(t('sagaSession.playtable.sheet.tempHpRangeError'));
      return;
    }
    setTempHpInvalid(false);
    const ok = await runAction(
      'tempHp',
      async () => ({ ok: await onSheetAction('setTempHp', { characterId: model.id, tempHp: n }) }),
      t('sagaSession.playtable.sheet.tempHpSaved', { amount: n }),
      t('sagaSession.playtable.sheet.tempHpError'),
    );
    if (ok) tempHpDirtyRef.current = false;
  };

  const dmgInputId = `${idPrefix}-dmg`;
  const tempHpInputId = `${idPrefix}-temp-hp`;
  const gmNotesInputId = `${idPrefix}-gm-notes`;
  const sceneSwitchId = `${idPrefix}-scene-visible`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] w-full max-w-[calc(100%-1.5rem)] overflow-y-auto bg-card text-card-foreground sm:max-w-4xl"
        data-full-character-sheet-overlay="v1"
        data-full-character-sheet-role={role}
      >
        <DialogHeader className="space-y-3 border-b border-border pr-8 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar className="h-14 w-14 shrink-0 border border-primary/40">
                <AvatarImage src={model.portraitUrl ?? undefined} alt={model.name} />
                <AvatarFallback className="bg-primary/15 text-base font-bold text-primary">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <DialogTitle className="truncate text-xl font-bold text-foreground">
                  {model.name}
                </DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {model.raceLabel ? `${model.raceLabel} · ` : ''}
                    {model.classLabel}
                  </span>
                  <Badge variant="outline" className="border-accent text-xs text-foreground">
                    {t('sagaSession.playtable.sheet.levelBadge', { level: model.level })}
                  </Badge>
                  {model.publicId ? (
                    <Badge variant="outline" className="font-mono text-xs">
                      {model.publicId}
                    </Badge>
                  ) : null}
                </DialogDescription>
              </div>
            </div>

            {onSheetAction ? (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('sagaSession.playtable.sheet.restGroupAria')}>
                <Button
                  type="button" size="sm" variant="outline" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null} aria-busy={busyKey === 'shortRest' || undefined} data-sheet-rest="short"
                  onClick={() => void runAction('shortRest', async () => ({ ok: await onSheetAction('shortRest', { characterId: model.id }) }), t('sagaSession.playtable.sheet.shortRestOk'), t('sagaSession.playtable.sheet.shortRestErr'))}
                >
                  {busyKey === 'shortRest' ? <CircleNotch className="h-4 w-4 animate-spin" weight="regular" aria-hidden="true" /> : <SunHorizon className="h-4 w-4" weight="regular" aria-hidden="true" />}
                  <span>{t('sagaSession.playtable.sheet.shortRest')}</span>
                </Button>
                <Button
                  type="button" size="sm" variant="outline" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null} aria-busy={busyKey === 'longRest' || undefined} data-sheet-rest="long"
                  onClick={() => void runAction('longRest', async () => ({ ok: await onSheetAction('longRest', { characterId: model.id }) }), t('sagaSession.playtable.sheet.longRestOk'), t('sagaSession.playtable.sheet.longRestErr'))}
                >
                  {busyKey === 'longRest' ? <CircleNotch className="h-4 w-4 animate-spin" weight="regular" aria-hidden="true" /> : <Moon className="h-4 w-4" weight="regular" aria-hidden="true" />}
                  <span>{t('sagaSession.playtable.sheet.longRest')}</span>
                </Button>
                <Button
                  type="button" size="sm" variant="ghost" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null} aria-busy={busyKey === 'resetResources' || undefined} data-sheet-rest="reset"
                  onClick={() => void runAction('resetResources', async () => ({ ok: await onSheetAction('resetResources', { characterId: model.id }) }), t('sagaSession.playtable.sheet.resetOk'), t('sagaSession.playtable.sheet.resetErr'))}
                >
                  {busyKey === 'resetResources' ? <CircleNotch className="h-4 w-4 animate-spin" weight="regular" aria-hidden="true" /> : <ArrowClockwise className="h-4 w-4" weight="regular" aria-hidden="true" />}
                  <span>{t('sagaSession.playtable.sheet.reset')}</span>
                </Button>
              </div>
            ) : null}
          </div>

          {/* 6-Vitals Strip — 100% ruleset kernel derived */}
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
            data-sheet-vitals="v1"
          >
            {model.vitals.map((vital) => {
              const isInitiative = vital.key === 'initiative' && Boolean(onRollFormula);
              return isInitiative ? (
                <button
                  key={vital.key}
                  type="button"
                  title={vital.hint}
                  disabled={disabled || busyKey !== null}
                  aria-busy={busyKey === 'init-roll' || undefined}
                  data-sheet-vital={vital.key}
                  onClick={() =>
                    void runAction(
                      'init-roll',
                      async () => ({
                        ok: await onRollFormula!({
                          formula: model.initiativeBonus >= 0 ? `1d20+${model.initiativeBonus}` : `1d20${model.initiativeBonus}`,
                          mode: 'normal',
                          label: t('sagaSession.playtable.sheet.initRollLabel', { name: model.name }),
                        }),
                      }),
                      t('sagaSession.playtable.sheet.initRolled'),
                      t('sagaSession.playtable.sheet.initFailed'),
                    )
                  }
                  className="flex min-h-11 min-w-0 flex-col items-start justify-center rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2 text-left transition-colors hover:border-accent hover:bg-accent/10 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="truncate text-xs text-muted-foreground">{vital.label}</span>
                  <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                    {vital.value}
                  </span>
                </button>
              ) : (
                <div
                  key={vital.key}
                  title={vital.hint}
                  data-sheet-vital={vital.key}
                  className="flex min-h-11 min-w-0 flex-col justify-center rounded-lg border border-border bg-muted/40 px-2.5 py-2"
                >
                  <span className="truncate text-xs text-muted-foreground">{vital.label}</span>
                  <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                    {vital.value}
                  </span>
                </div>
              );
            })}
          </div>
        </DialogHeader>

        {feedback ? (
          <p
            role={feedbackIsError ? 'alert' : 'status'}
            data-sheet-feedback="v1"
            className={
              feedbackIsError
                ? 'rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive'
                : 'rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground'
            }
          >
            {feedback}
          </p>
        ) : null}

        <Tabs defaultValue="overview" className="w-full min-w-0">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1">
            <TabsTrigger value="overview" className="min-h-11 text-xs">{t('sagaSession.playtable.sheet.tabOverview')}</TabsTrigger>
            <TabsTrigger value="attacks" className="min-h-11 text-xs">{t('sagaSession.playtable.sheet.tabAttacks')}</TabsTrigger>
            <TabsTrigger value="dice" className="min-h-11 text-xs">{t('sagaSession.playtable.dock.tabDice')}</TabsTrigger>
            <TabsTrigger value="spells" className="min-h-11 text-xs" data-sheet-tab-spells="phase2">{t('sagaSession.playtable.sheet.tabSpells')}</TabsTrigger>
            {role === 'gm' ? (
              <TabsTrigger value="gm" className="min-h-11 text-xs" data-sheet-tab-gm="true">{t('sagaSession.playtable.sheet.tabGm')}</TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent value="overview" className="mt-3 space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Shield className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.sheet.hpSectionTitle')}</span>
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  {onDamage && role === 'gm' ? (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor={dmgInputId} className="text-xs">{t('sagaSession.playtable.sheet.amountLabel')}</Label>
                        <Input
                          id={dmgInputId} type="number" min={0} max={9999} aria-invalid={damageInvalid || undefined} value={damageAmount}
                          onChange={(e) => { setDamageAmount(e.target.value); setDamageInvalid(false); }}
                          className="min-h-11 w-20 font-mono text-xs tabular-nums" data-sheet-damage-input="true"
                        />
                      </div>
                      <Button type="button" size="sm" variant="outline" className="min-h-11 gap-1 text-xs" disabled={disabled || busyKey !== null} aria-busy={busyKey === 'hp:damage' || undefined} data-sheet-damage-apply="true" onClick={() => void handleDamage('damage')}>
                        <Sword className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>{t('sagaSession.playtable.dice.damage')}</span>
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="min-h-11 gap-1 text-xs" disabled={disabled || busyKey !== null} aria-busy={busyKey === 'hp:heal' || undefined} data-sheet-heal-apply="true" onClick={() => void handleDamage('heal')}>
                        <FirstAid className="h-4 w-4" weight="regular" aria-hidden="true" />
                        <span>{t('sagaSession.playtable.common.heal')}</span>
                      </Button>
                    </>
                  ) : null}
                  {onSheetAction ? (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor={tempHpInputId} className="text-xs">{t('sagaSession.playtable.sheet.tempHpLabel')}</Label>
                        <Input
                          id={tempHpInputId} type="number" min={0} max={999} aria-invalid={tempHpInvalid || undefined} value={tempHpInput}
                          onChange={(e) => { tempHpDirtyRef.current = true; setTempHpInput(e.target.value); setTempHpInvalid(false); }}
                          className="min-h-11 w-20 font-mono text-xs tabular-nums" data-sheet-temp-hp-input="true"
                        />
                      </div>
                      <Button type="button" size="sm" variant="outline" className="min-h-11 text-xs" disabled={disabled || busyKey !== null} aria-busy={busyKey === 'tempHp' || undefined} data-sheet-temp-hp-save="true" onClick={() => void handleSetTempHp()}>
                        {t('sagaSession.playtable.sheet.setButton')}
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkle className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.sheet.driveSectionTitle')}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2" data-sheet-drive-pips="v1">
                  {Array.from({ length: model.driveMax }, (_, idx) => {
                    const value = idx + 1;
                    const active = idx < model.drive;
                    return (
                      <Button
                        key={value} type="button" size="sm" variant={active ? 'default' : 'outline'} aria-pressed={active}
                        aria-label={t('sagaSession.playtable.sheet.drivePipAria', { value, max: model.driveMax })}
                        aria-busy={busyKey?.startsWith('drive:') || undefined} data-sheet-drive-pip={String(value)}
                        disabled={disabled || busyKey !== null || !onSheetAction} className="min-h-11 min-w-11 font-mono text-xs"
                        onClick={() => {
                          const nextVal = active && value === model.drive ? value - 1 : value;
                          void runAction(`drive:${nextVal}`, async () => ({ ok: await onSheetAction!('setDrive', { characterId: model.id, drive: nextVal }) }), t('sagaSession.playtable.sheet.driveSetOk', { value: nextVal, max: model.driveMax }), t('sagaSession.playtable.sheet.driveSetErr'));
                        }}
                      >
                        {value}
                      </Button>
                    );
                  })}
                  <span className="text-xs text-muted-foreground" data-sheet-drive-readout="true">
                    {model.drive}/{model.driveMax}
                  </span>
                </div>
              </div>
            </div>

            {/* 6 Attributes (1-click host rolls) */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('sagaSession.playtable.sheet.attributesTitle')}
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {model.attributes.map((attr) => (
                  <Button
                    key={attr.key} type="button" variant="outline" disabled={disabled || busyKey !== null || !onRollFormula}
                    aria-busy={busyKey === `attr:${attr.key}` || undefined} data-sheet-attribute={attr.key}
                    onClick={() => void runAction(`attr:${attr.key}`, async () => ({ ok: await onRollFormula!({ formula: attr.value >= 0 ? `1d20+${attr.value}` : `1d20${attr.value}`, mode: 'normal', label: attr.label }) }), t('sagaSession.playtable.sheet.attrRolled', { label: attr.label }), t('sagaSession.playtable.sheet.checkFailed', { label: attr.label }))}
                    className="flex h-auto min-h-11 flex-col gap-0.5 py-2 text-center"
                  >
                    <span className="text-xs text-muted-foreground">{attr.shortLabel}</span>
                    <span className="font-mono text-sm font-bold tabular-nums text-foreground">{attr.formatted}</span>
                  </Button>
                ))}
              </div>
            </div>

            {model.resistances.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('sagaSession.playtable.sheet.resistancesTitle')}
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {model.resistances.map((res) => (
                    <div key={res.key} title={res.hint} data-sheet-resistance={res.key} className="rounded-lg border border-border bg-muted/30 px-2.5 py-2 text-center">
                      <p className="truncate text-xs text-muted-foreground">{res.label}</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-foreground">{res.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('sagaSession.playtable.sheet.trainedSkillsTitle')}
              </h3>
              {model.trainedSkills.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t('sagaSession.playtable.sheet.trainedSkillsEmpty')}</p>
              ) : (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {model.trainedSkills.map((skill) => (
                    <Button
                      key={skill.key} type="button" variant="outline" disabled={disabled || busyKey !== null || !onRollCheck}
                      aria-busy={busyKey === `skill:${skill.key}` || undefined} data-sheet-skill={skill.key}
                      onClick={() => void runAction(`skill:${skill.key}`, async () => ({ ok: await onRollCheck!(skill.key) }), t('sagaSession.playtable.sheet.checkRolled', { label: skill.label }), t('sagaSession.playtable.sheet.checkFailed', { label: skill.label }))}
                      className="min-h-11 justify-between gap-2 text-xs"
                    >
                      <span className="truncate">{skill.label}</span>
                      <Badge variant="secondary" className="shrink-0 font-mono text-xs tabular-nums">
                        {skill.totalBonus >= 0 ? `+${skill.totalBonus}` : skill.totalBonus}
                      </Badge>
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="attacks" className="mt-3 space-y-3">
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="mb-2 text-xs font-semibold text-foreground">{t('sagaSession.playtable.sheet.defaultAttackTitle')}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button" size="sm" variant="default" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null || !onRollCheck || !onRollFormula} aria-busy={busyKey === 'atk-full' || undefined} data-sheet-attack="full"
                  onClick={() => void runAction('atk-full', async () => {
                    const atk = await onRollCheck!('melee');
                    if (!atk) return { ok: false, error: t('sagaSession.playtable.combat.attackFailed') };
                    const dmg = await onRollFormula!({ formula: '1d6', mode: 'normal', label: t('sagaSession.playtable.dice.damage') });
                    if (!dmg) return { ok: false, error: t('sagaSession.playtable.combat.attackDmgError') };
                    return { ok: true };
                  }, t('sagaSession.playtable.combat.fullAttackSuccess'), t('sagaSession.playtable.combat.fullAttackFailed'))}
                >
                  <Sword className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.combat.fullAttack')}</span>
                </Button>
                <Button
                  type="button" size="sm" variant="outline" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null || !onRollCheck} aria-busy={busyKey === 'atk-only' || undefined} data-sheet-attack="attack"
                  onClick={() => void runAction('atk-only', async () => ({ ok: await onRollCheck!('melee') }), t('sagaSession.playtable.combat.attackSuccess'), t('sagaSession.playtable.combat.attackFailed'))}
                >
                  <Crosshair className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.combat.attackOnly')}</span>
                </Button>
                <Button
                  type="button" size="sm" variant="outline" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null || !onRollFormula} aria-busy={busyKey === 'atk-dmg' || undefined} data-sheet-attack="damage"
                  onClick={() => void runAction('atk-dmg', async () => ({ ok: await onRollFormula!({ formula: '1d6', mode: 'normal', label: t('sagaSession.playtable.dice.damage') }) }), t('sagaSession.playtable.sheet.damageRolled'), t('sagaSession.playtable.combat.damageFailed'))}
                >
                  <Sword className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.sheet.damageBtn')}</span>
                </Button>
                <Button
                  type="button" size="sm" variant="outline" className="min-h-11 gap-1.5 text-xs"
                  disabled={disabled || busyKey !== null || !onRollFormula} aria-busy={busyKey === 'atk-crit' || undefined} data-sheet-attack="crit"
                  onClick={() => void runAction('atk-crit', async () => ({ ok: await onRollFormula!({ formula: '2d6', mode: 'normal', label: t('sagaSession.playtable.combat.critDamage') }) }), t('sagaSession.playtable.sheet.critDamageRolled'), t('sagaSession.playtable.combat.critDamageFailed'))}
                >
                  <Flame className="h-4 w-4" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.sheet.critDamageBtn')}</span>
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="dice" className="mt-3">
            {onRollFormula ? (
              <DiceConsole title={t('sagaSession.playtable.sheet.diceTitle')} compact disabled={disabled || busyKey !== null} errorDetail={errorDetail} onRollFormula={onRollFormula} />
            ) : (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <DiceSix className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                {t('sagaSession.playtable.sheet.diceReadOnly')}
              </p>
            )}
          </TabsContent>

          <TabsContent value="spells" className="mt-3">
            <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4 text-xs text-muted-foreground" data-sheet-spells-placeholder="phase2">
              {t('sagaSession.playtable.sheet.spellsPlaceholder')}
            </div>
          </TabsContent>

          {role === 'gm' ? (
            <TabsContent value="gm" className="mt-3 space-y-4" data-sheet-gm-controls="v1">
              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <Label htmlFor={gmNotesInputId} className="flex items-center gap-1.5 text-xs font-semibold">
                  <Eye className="h-4 w-4 text-primary" weight="regular" aria-hidden="true" />
                  <span>{t('sagaSession.playtable.sheet.gmNotesLabel')}</span>
                </Label>
                <Textarea
                  id={gmNotesInputId} value={noteDraft}
                  onChange={(e) => { noteDirtyRef.current = true; setNoteDraft(e.target.value); }}
                  rows={4} placeholder={t('sagaSession.playtable.sheet.gmNotesPlaceholder')} data-sheet-gm-notes-input="true"
                />
                <Button
                  type="button" size="sm" className="min-h-11 text-xs"
                  disabled={disabled || busyKey !== null || !onSheetAction} aria-busy={busyKey === 'gmNote' || undefined} data-sheet-gm-notes-save="true"
                  onClick={() => void (async () => {
                    const ok = await runAction('gmNote', async () => ({ ok: await onSheetAction!('setGmNote', { characterId: model.id, note: noteDraft }) }), t('sagaSession.playtable.sheet.gmNoteSaved'), t('sagaSession.playtable.sheet.gmNoteError'));
                    if (ok) noteDirtyRef.current = false;
                  })()}
                >
                  {t('sagaSession.playtable.sheet.gmNoteSave')}
                </Button>
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <Label htmlFor={sceneSwitchId} className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                  <span className="space-y-0.5">
                    <span className="block text-xs font-semibold text-foreground">{t('sagaSession.playtable.sheet.sceneVisibleLabel')}</span>
                    <span className="block text-xs font-normal text-muted-foreground">{t('sagaSession.playtable.sheet.sceneVisibleHint')}</span>
                  </span>
                  <Switch
                    id={sceneSwitchId} checked={sceneVisible} disabled={disabled || busyKey !== null || !onSheetAction} data-sheet-scene-visibility-toggle="true"
                    onCheckedChange={(checked) => void runAction('sceneVis', async () => ({ ok: await onSheetAction!('setSceneVisible', { visible: checked }) }), checked ? t('sagaSession.playtable.sheet.sceneShown') : t('sagaSession.playtable.sheet.sceneHidden'), t('sagaSession.playtable.board.visibilityError'))}
                  />
                </Label>

                {encounterNpcs.length > 0 && onToggleNpcHidden ? (
                  <div className="space-y-1 border-t border-border pt-2">
                    <p className="text-xs font-semibold text-foreground">{t('sagaSession.playtable.sheet.npcVisibilityTitle')}</p>
                    {encounterNpcs.map((npc) => {
                      const npcSwitchId = `${idPrefix}-npc-vis-${npc.id}`;
                      return (
                        <Label key={npc.id} htmlFor={npcSwitchId} className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-normal">
                          <span className="truncate text-xs text-foreground">{npc.name}</span>
                          <Switch
                            id={npcSwitchId} checked={npc.hidden !== true} disabled={disabled || busyKey !== null} data-sheet-npc-visibility-toggle={npc.id}
                            onCheckedChange={(visible) => void runAction(`npcVis:${npc.id}`, async () => ({ ok: await onToggleNpcHidden(npc.id, !visible) }), visible ? t('sagaSession.playtable.sheet.npcShown', { name: npc.name }) : t('sagaSession.playtable.sheet.npcHidden', { name: npc.name }), t('sagaSession.playtable.sheet.npcVisibilityError'))}
                          />
                        </Label>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </TabsContent>
          ) : null}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
