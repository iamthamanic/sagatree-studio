/**
 * AibertoHatchModal — guided 3-step hatch wizard (greeting/look -> tier pick -> quick check).
 * Preserves egg crack/burst/emerge intro, return-to-egg morph & body teleport poof.
 * Single instance owned by Layout (never dual ToggleButton portals).
 * Location: src/app/ai-assistant/mascot/AibertoHatchModal.tsx
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BookBookmark, CheckCircle, Cpu, Sparkle } from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { Label } from '../../../shared/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import {
  AIBERTO_TIERS,
  getAibertoTierLabel,
  type AibertoTier,
} from '../../../domains/ai-providers/aiberto-tier-contract';
import {
  getAibertoLlmProvider,
  type AibertoLlmProviderId,
} from '../../../domains/ai-providers';
import {
  probeAibertoHardware,
  resetAibertoHardwareProbeCache,
  type AibertoHardwareReport,
} from '../../../infrastructure/ai/aiberto-hardware-probe';
import { useLocale } from '../../../lib/i18n';
import { LlmProviderConnectDialog } from '../../profile';
import {
  AIBERTO_MAX_NAME_LEN,
  defaultAibertoPrefs,
  patchAibertoPrefs,
  readAibertoPrefs,
  sanitizeAibertoName,
  subscribeAibertoPrefs,
  type AibertoPrefs,
} from '../aiberto-prefs';
import { effectiveDetailColors } from './aiberto-palette';
import { InDomColorPicker } from './InDomColorPicker';
import { previewAibertoGesture } from './aiberto-mascot-engine';
import { setAibertoMotionMode } from './aiberto-runtime';
import { AIBERTO_EGG_HINT_EVENT } from './aiberto-tutorial';
import { AibertoHatchStage } from './AibertoHatchStage';
import { AibertoHatchStep3Content, tierStatusBadge } from './AibertoHatchStep3';
import {
  AIBERTO_SIDEBAR_ARRIVE_EVENT,
  AIBERTO_SIDEBAR_LANDING_EVENT,
  EGG_SHOW_HOLD_MS,
  HatchTeleportPortal,
  NO_EGG_POP_MS,
  NO_FAILSAFE_MS,
  NO_SILHOUETTE_MS,
  NO_WINDUP_MS,
  boxFromRect,
  prefersReducedMotion,
  readSidebarAnchor,
  readVisualRect,
  restoreHatchShellChrome,
  setSidebarLanding,
  type Box,
  type HatchPhase,
  type Outro,
  type TeleportSpec,
  type WizardStep,
} from './AibertoHatchTeleport';
import './aiberto-galaxy-egg.css';

export { AIBERTO_SIDEBAR_ARRIVE_EVENT, AIBERTO_SIDEBAR_LANDING_EVENT };

export type AibertoHatchModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccepted: () => void;
};

export function AibertoHatchModal({
  open,
  onOpenChange,
  onAccepted,
}: AibertoHatchModalProps) {
  const { locale, t } = useLocale();
  const [phase, setPhase] = useState<HatchPhase>('idle');
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [outro, setOutro] = useState<Outro>('idle');
  const [teleport, setTeleport] = useState<TeleportSpec | null>(null);
  const [returnEggVisible, setReturnEggVisible] = useState(false);
  const [heroGone, setHeroGone] = useState(false);
  const [silhouetteActive, setSilhouetteActive] = useState(false);
  const [lightCore, setLightCore] = useState(false);
  const [connectProviderId, setConnectProviderId] = useState<AibertoLlmProviderId | null>(null);
  const [prefs, setPrefs] = useState<AibertoPrefs>(() => readAibertoPrefs());
  const [nameDraft, setNameDraft] = useState(() => readAibertoPrefs().customName);
  const [selectedTier, setSelectedTier] = useState<AibertoTier>(() => readAibertoPrefs().tier);
  const [hardwareReport, setHardwareReport] = useState<AibertoHardwareReport | null>(null);
  const [hardwareLoading, setHardwareLoading] = useState(false);

  const heroRef = useRef<HTMLDivElement | null>(null);
  const step3MascotRef = useRef<HTMLDivElement | null>(null);
  const dialogContentRef = useRef<HTMLDivElement | null>(null);
  const eggBeamRef = useRef<HTMLDivElement | null>(null);
  const leavingRef = useRef(false);
  const finishedRef = useRef(false);
  const noStartedRef = useRef(false);
  const acceptedChoiceRef = useRef(false);
  const noSeqRef = useRef(0);
  const sessionSeqRef = useRef(0);
  const noTimersRef = useRef<number[]>([]);
  const restoreTimersRef = useRef<number[]>([]);
  const restoreRafRef = useRef<number | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const onAcceptedRef = useRef(onAccepted);
  onOpenChangeRef.current = onOpenChange;
  onAcceptedRef.current = onAccepted;

  useEffect(() => {
    return subscribeAibertoPrefs(() => setPrefs(readAibertoPrefs()));
  }, []);

  useEffect(() => {
    if (!open) {
      setHardwareLoading(false);
      return;
    }
    let active = true;
    setHardwareLoading(true);
    void probeAibertoHardware()
      .then((report) => {
        if (active) setHardwareReport(report);
      })
      .catch(() => {
        // leave report null on unexpected failure
      })
      .finally(() => {
        if (active) setHardwareLoading(false);
      });
    return () => {
      active = false;
      setHardwareLoading(false);
    };
  }, [open]);

  const clearNoTimers = useCallback(() => {
    noTimersRef.current.forEach((id) => window.clearTimeout(id));
    noTimersRef.current = [];
  }, []);

  const clearRestoreTimers = useCallback(() => {
    restoreTimersRef.current.forEach((id) => window.clearTimeout(id));
    restoreTimersRef.current = [];
    if (restoreRafRef.current != null) {
      window.cancelAnimationFrame(restoreRafRef.current);
      restoreRafRef.current = null;
    }
  }, []);

  const resetAll = useCallback(() => {
    clearNoTimers();
    clearRestoreTimers();
    noSeqRef.current += 1;
    sessionSeqRef.current += 1;
    const current = readAibertoPrefs();
    setPrefs(current);
    setNameDraft(current.customName);
    setSelectedTier(current.tier);
    setPhase('idle');
    setWizardStep(1);
    setOutro('idle');
    setTeleport(null);
    setReturnEggVisible(false);
    setHeroGone(false);
    setSilhouetteActive(false);
    setLightCore(false);
    setConnectProviderId(null);
    leavingRef.current = false;
    finishedRef.current = false;
    noStartedRef.current = false;
    acceptedChoiceRef.current = false;
    setSidebarLanding(false);
  }, [clearNoTimers, clearRestoreTimers]);

  useEffect(() => {
    if (!open) {
      sessionSeqRef.current += 1;
      clearNoTimers();
      clearRestoreTimers();
      setTeleport(null);
      setConnectProviderId(null);
      setSidebarLanding(false);
      setOutro('idle');
      setReturnEggVisible(false);
      setHeroGone(false);
      setSilhouetteActive(false);
      setLightCore(false);
      leavingRef.current = false;
      return;
    }
    resetAll();
    setAibertoMotionMode('sleep');

    if (prefersReducedMotion()) {
      setPhase('reveal');
      setAibertoMotionMode('idle');
      return;
    }

    let tBlink: number | null = null;
    const tCrack = window.setTimeout(() => setPhase('crack'), 320);
    const tBurst = window.setTimeout(() => {
      setPhase('burst');
      setAibertoMotionMode('sleep');
    }, 1380);
    const tEmerge = window.setTimeout(() => {
      setPhase('emerge');
      setAibertoMotionMode('idle');
    }, 1580);
    const tReveal = window.setTimeout(() => {
      setPhase('reveal');
      setAibertoMotionMode('idle');
      tBlink = window.setTimeout(() => previewAibertoGesture('doubleblink'), 280);
    }, 2680);

    return () => {
      window.clearTimeout(tCrack);
      window.clearTimeout(tBurst);
      window.clearTimeout(tEmerge);
      window.clearTimeout(tReveal);
      if (tBlink != null) window.clearTimeout(tBlink);
    };
  }, [open, resetAll, clearNoTimers, clearRestoreTimers]);

  const finishLeave = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const seq = sessionSeqRef.current;
    clearNoTimers();
    clearRestoreTimers();
    setConnectProviderId(null);
    setSidebarLanding(false);
    setAibertoMotionMode('idle');
    if (acceptedChoiceRef.current) {
      window.dispatchEvent(new CustomEvent(AIBERTO_SIDEBAR_ARRIVE_EVENT));
    } else {
      window.dispatchEvent(new CustomEvent(AIBERTO_EGG_HINT_EVENT));
    }

    onOpenChangeRef.current(false);
    setTeleport(null);
    leavingRef.current = false;
    restoreHatchShellChrome();
    restoreRafRef.current = window.requestAnimationFrame(() => {
      if (seq !== sessionSeqRef.current) return;
      restoreHatchShellChrome();
      restoreTimersRef.current.push(
        window.setTimeout(() => {
          if (seq === sessionSeqRef.current) restoreHatchShellChrome();
        }, 100),
      );
      restoreTimersRef.current.push(
        window.setTimeout(() => {
          if (seq === sessionSeqRef.current) restoreHatchShellChrome();
        }, 280),
      );
    });
  }, [clearNoTimers, clearRestoreTimers]);

  const onLandIn = useCallback(() => {
    setSidebarLanding(true);
    if (acceptedChoiceRef.current) {
      try {
        onAcceptedRef.current();
      } catch {
        /* prefs must not block teleport */
      }
    }
  }, []);

  const startLeave = useCallback(
    (kind: 'aiberto' | 'egg', fromEl: HTMLElement | null) => {
      if (leavingRef.current || finishedRef.current) return;
      leavingRef.current = true;
      setConnectProviderId(null);

      const fromRect =
        readVisualRect(fromEl) ??
        (fromEl ? fromEl.getBoundingClientRect() : null) ??
        readSidebarAnchor();
      const fallback: Box = { left: 8, top: 200, width: 56, height: 56 };
      const from = fromRect && fromRect.width >= 1 ? boxFromRect(fromRect) : fallback;
      const toRect = readSidebarAnchor();
      const to = toRect ? boxFromRect(toRect) : fallback;

      if (prefersReducedMotion()) {
        const seq = sessionSeqRef.current;
        setOutro('leaving');
        setTeleport(null);
        if (kind === 'aiberto') {
          try {
            onAcceptedRef.current();
          } catch {
            /* ignore */
          }
        }
        noTimersRef.current.push(
          window.setTimeout(() => {
            if (seq === sessionSeqRef.current) finishLeave();
          }, 60),
        );
        return;
      }

      setTeleport({ kind, from, to });
      setOutro('leaving');
    },
    [finishLeave],
  );

  const beginReturnToEgg = useCallback(() => {
    if (noStartedRef.current || leavingRef.current || finishedRef.current) return;
    noStartedRef.current = true;
    acceptedChoiceRef.current = false;
    clearNoTimers();
    const seq = ++noSeqRef.current;
    const reduced = prefersReducedMotion();

    setOutro('to-egg');
    setAibertoMotionMode('curious');
    previewAibertoGesture('magic');
    setReturnEggVisible(false);
    setHeroGone(false);
    setSilhouetteActive(false);
    setLightCore(true);

    const track = (id: number) => {
      noTimersRef.current.push(id);
    };

    if (reduced) {
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setReturnEggVisible(true);
          setLightCore(false);
          setHeroGone(true);
        }, 40),
      );
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          startLeave('egg', eggBeamRef.current ?? heroRef.current);
        }, 120),
      );
    } else {
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setSilhouetteActive(true);
        }, NO_WINDUP_MS),
      );
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setHeroGone(true);
          setSilhouetteActive(false);
          setReturnEggVisible(true);
        }, NO_WINDUP_MS + NO_SILHOUETTE_MS),
      );
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setLightCore(false);
        }, NO_WINDUP_MS + NO_SILHOUETTE_MS + NO_EGG_POP_MS),
      );
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          startLeave('egg', eggBeamRef.current ?? heroRef.current);
        }, NO_WINDUP_MS + NO_SILHOUETTE_MS + NO_EGG_POP_MS + EGG_SHOW_HOLD_MS),
      );
    }

    track(
      window.setTimeout(() => {
        if (seq !== noSeqRef.current || finishedRef.current) return;
        leavingRef.current = true;
        setOutro('leaving');
        finishLeave();
      }, reduced ? 400 : NO_FAILSAFE_MS),
    );
  }, [clearNoTimers, finishLeave, startLeave]);

  const completeHatch = useCallback(() => {
    if (leavingRef.current || finishedRef.current) return;
    acceptedChoiceRef.current = true;
    const cleanName = sanitizeAibertoName(nameDraft);
    setPrefs(
      patchAibertoPrefs({
        hatched: true,
        tier: selectedTier,
        customName: cleanName,
      }),
    );
    setAibertoMotionMode('curious');
    previewAibertoGesture('magic');
    startLeave('aiberto', heroRef.current ?? step3MascotRef.current ?? dialogContentRef.current);
  }, [nameDraft, selectedTier, startLeave]);

  const eggPhase =
    phase === 'idle' || phase === 'crack' ? phase : phase === 'burst' ? 'split' : 'gone';
  const leaving = outro === 'leaving';
  const curlingToEgg = outro === 'to-egg';
  const showReturnEgg = returnEggVisible && (curlingToEgg || leaving) && !teleport;
  const showHero =
    (phase === 'emerge' || phase === 'reveal') && !leaving && !heroGone && !teleport;
  const showEggDebris = phase === 'idle' || phase === 'crack' || phase === 'burst';
  const showBirthPulse = phase === 'burst' || phase === 'emerge';
  const hideDialogChrome = Boolean(teleport) || leaving;
  const connectDefinition = connectProviderId ? getAibertoLlmProvider(connectProviderId) : null;

  const details = effectiveDetailColors(prefs.colorVariant, prefs.customHex, {
    hatHex: prefs.hatHex,
    bandHex: prefs.bandHex,
    starHex: prefs.starHex,
    eyeHex: prefs.eyeHex,
  });

  const applyColor = (key: 'body' | 'hatHex', hex: string) => {
    if (key === 'body') {
      setPrefs(patchAibertoPrefs({ colorVariant: 'custom', customHex: hex }));
    } else {
      setPrefs(patchAibertoPrefs({ hatHex: hex }));
    }
  };

  const resetColor = (key: 'body' | 'hatHex') => {
    if (key === 'body') {
      setPrefs(
        patchAibertoPrefs({
          colorVariant: 'custom',
          customHex: defaultAibertoPrefs().customHex,
        }),
      );
    } else {
      setPrefs(patchAibertoPrefs({ hatHex: null }));
    }
  };

  const tierCards: Array<{
    tier: AibertoTier;
    cost: string;
    mode: string;
    privacy: string;
    can: string;
    cannot: string;
  }> = [
    {
      tier: 'novice',
      cost: t('aiberto.hatch.step2NoviceCost'),
      mode: t('aiberto.hatch.step2NoviceMode'),
      privacy: t('aiberto.hatch.step2NovicePrivacy'),
      can: t('aiberto.hatch.step2NoviceCan'),
      cannot: t('aiberto.hatch.step2NoviceCannot'),
    },
    {
      tier: 'scholar',
      cost: t('aiberto.hatch.step2ScholarCost'),
      mode: t('aiberto.hatch.step2ScholarMode'),
      privacy: t('aiberto.hatch.step2ScholarPrivacy'),
      can: t('aiberto.hatch.step2ScholarCan'),
      cannot: t('aiberto.hatch.step2ScholarCannot'),
    },
    {
      tier: 'sage',
      cost: t('aiberto.hatch.step2SageCost'),
      mode: t('aiberto.hatch.step2SageMode'),
      privacy: t('aiberto.hatch.step2SagePrivacy'),
      can: t('aiberto.hatch.step2SageCan'),
      cannot: t('aiberto.hatch.step2SageCannot'),
    },
  ];

  const wizardVisible = phase === 'reveal' && !curlingToEgg && !leaving;
  const displayName = sanitizeAibertoName(nameDraft);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (leavingRef.current || finishedRef.current || teleport || curlingToEgg) return;
          if (!next && phase !== 'reveal') return;
          if (!next) {
            restoreHatchShellChrome();
            onOpenChange(false);
          }
        }}
      >
        <DialogContent
          className={[
            'z-[80] max-h-[min(92dvh,48rem)] overflow-y-auto',
            wizardVisible && wizardStep === 2 ? 'sm:max-w-3xl' : 'sm:max-w-xl',
            !wizardVisible ? '[&>button:last-child]:hidden' : '',
            curlingToEgg ? 'aiberto-hatch-modal--to-egg overflow-visible' : '',
            hideDialogChrome ? 'aiberto-hatch-modal--teleporting' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          data-aiberto-hatch-modal
          data-aiberto-hatch-step={wizardVisible ? String(wizardStep) : 'intro'}
          data-teleport-hide={hideDialogChrome ? 'true' : undefined}
          onPointerDownOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (phase !== 'reveal' || curlingToEgg || leaving) event.preventDefault();
          }}
        >
          <div ref={dialogContentRef} className="grid gap-4">
            <DialogHeader className={wizardVisible ? 'space-y-2 text-left' : 'sr-only'}>
              <div className="flex items-center justify-between gap-3 pr-8">
                <DialogTitle className="text-lg font-bold">{displayName}</DialogTitle>
                {wizardVisible ? (
                  <span className="text-xs font-medium text-muted-foreground">
                    {t('aiberto.hatch.stepLabel', { current: wizardStep, total: 3 })}
                  </span>
                ) : null}
              </div>
              {wizardVisible ? (
                <div className="flex gap-1.5" aria-hidden>
                  {([1, 2, 3] as const).map((step) => (
                    <span
                      key={step}
                      className={`h-1.5 flex-1 rounded-full transition-colors ${
                        step <= wizardStep ? 'bg-primary' : 'bg-muted'
                      }`}
                    />
                  ))}
                </div>
              ) : null}
              <DialogDescription
                className={wizardVisible && wizardStep !== 3 ? 'text-xs text-muted-foreground' : 'sr-only'}
              >
                {wizardStep === 1
                  ? t('aiberto.hatch.step1Body')
                  : wizardStep === 2
                    ? t('aiberto.hatch.step2Subtitle')
                    : t('aiberto.hatch.step3Title')}
              </DialogDescription>
            </DialogHeader>

            {/* Animated egg / mascot stage (intro + step 1 + return-to-egg) */}
            {!wizardVisible || wizardStep === 1 ? (
              <AibertoHatchStage
                phase={phase}
                outro={outro}
                wizardVisible={wizardVisible}
                eggPhase={eggPhase}
                showEggDebris={showEggDebris}
                showBirthPulse={showBirthPulse}
                lightCore={lightCore}
                silhouetteActive={silhouetteActive}
                returnEggVisible={returnEggVisible}
                showReturnEgg={showReturnEgg}
                heroGone={heroGone}
                showHero={showHero}
                curlingToEgg={curlingToEgg}
                eggBeamRef={eggBeamRef}
                heroRef={heroRef}
              />
            ) : null}

            {!wizardVisible && !curlingToEgg && !leaving ? (
              <p className="text-center text-xs text-muted-foreground" aria-live={phase === 'crack' ? 'polite' : 'off'}>
                {phase === 'crack' ? t('aiberto.hatch.cracking') : '…'}
              </p>
            ) : null}

            {curlingToEgg ? (
              <p className="text-center text-sm text-foreground" aria-live="polite">
                {t('aiberto.hatch.noReply')}
              </p>
            ) : null}

            {/* Step 1: Greeting + optional name + live Body/Hat In-DOM color pickers */}
            {wizardVisible && wizardStep === 1 ? (
              <div className="space-y-4">
                <div className="text-center">
                  <h3 className="text-base font-bold text-foreground">
                    {t('aiberto.hatch.step1Title')}
                  </h3>
                </div>

                <div className="grid gap-3 rounded-lg border border-border bg-muted/25 p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="space-y-1.5">
                    <Label htmlFor="aiberto-hatch-name" className="text-xs font-medium">
                      {t('aiberto.hatch.step1NameLabel')}
                    </Label>
                    <Input
                      id="aiberto-hatch-name"
                      data-aiberto-hatch-name
                      value={nameDraft}
                      maxLength={AIBERTO_MAX_NAME_LEN}
                      placeholder={t('aiberto.appearance.namePlaceholder')}
                      className="h-11"
                      onChange={(event) => {
                        setNameDraft(event.target.value);
                      }}
                    />
                  </div>

                  <div className="flex items-end gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="hatch-body-picker" className="block text-xs font-medium text-muted-foreground">
                        {t('aiberto.hatch.step1BodyColor')}
                      </Label>
                      <InDomColorPicker
                        id="hatch-body"
                        label={t('aiberto.hatch.step1BodyColor')}
                        value={details.body}
                        onChange={(hex) => applyColor('body', hex)}
                        onReset={() => resetColor('body')}
                        resetLabel={t('aiberto.appearance.reset')}
                        svLabel={t('aiberto.appearance.pickerSv')}
                        hueLabel={t('aiberto.appearance.pickerHue')}
                        presetsLabel={t('aiberto.appearance.pickerPresets')}
                        triggerClassName="h-11 w-11 shrink-0 rounded-md border border-border"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="hatch-hat-picker" className="block text-xs font-medium text-muted-foreground">
                        {t('aiberto.hatch.step1HatColor')}
                      </Label>
                      <InDomColorPicker
                        id="hatch-hat"
                        label={t('aiberto.hatch.step1HatColor')}
                        value={details.hat}
                        onChange={(hex) => applyColor('hatHex', hex)}
                        onReset={() => resetColor('hatHex')}
                        resetDisabled={details.hatAuto}
                        resetLabel={t('aiberto.appearance.reset')}
                        svLabel={t('aiberto.appearance.pickerSv')}
                        hueLabel={t('aiberto.appearance.pickerHue')}
                        presetsLabel={t('aiberto.appearance.pickerPresets')}
                        triggerClassName="h-11 w-11 shrink-0 rounded-md border border-border"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Step 2: 3-tier comparison cards */}
            {wizardVisible && wizardStep === 2 ? (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-foreground">
                  {t('aiberto.hatch.step2Title')}
                </h3>
                <div
                  role="radiogroup"
                  aria-label={t('aiberto.hatch.step2Title')}
                  className="grid grid-cols-1 gap-2.5 md:grid-cols-3"
                >
                  {tierCards.map((card, idx) => {
                    const selected = selectedTier === card.tier;
                    const status = tierStatusBadge(card.tier, hardwareReport, hardwareLoading, t);
                    const TierIcon =
                      card.tier === 'novice'
                        ? BookBookmark
                        : card.tier === 'scholar'
                          ? Cpu
                          : Sparkle;
                    return (
                      <div
                        key={card.tier}
                        role="radio"
                        tabIndex={selected ? 0 : -1}
                        aria-checked={selected}
                        data-aiberto-hatch-tier={card.tier}
                        onClick={() => setSelectedTier(card.tier)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedTier(card.tier);
                          } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                            event.preventDefault();
                            const next = AIBERTO_TIERS[(idx + 1) % AIBERTO_TIERS.length]!;
                            setSelectedTier(next);
                          } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            const prev =
                              AIBERTO_TIERS[(idx - 1 + AIBERTO_TIERS.length) % AIBERTO_TIERS.length]!;
                            setSelectedTier(prev);
                          }
                        }}
                        className={`flex cursor-pointer flex-col gap-2 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          selected
                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                            : 'border-border bg-card hover:border-accent/60 hover:bg-accent/5'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                            <TierIcon size={16} weight="regular" className="shrink-0" aria-hidden />
                            {getAibertoTierLabel(card.tier, locale)}
                          </span>
                          {selected ? (
                            <CheckCircle size={16} weight="fill" className="shrink-0 text-primary" aria-hidden />
                          ) : null}
                        </div>
                        <span
                          className={`inline-flex w-fit items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${status.className}`}
                        >
                          {status.label}
                        </span>
                        <dl className="space-y-1 text-[11px] leading-snug text-muted-foreground">
                          <div>
                            <dt className="inline font-semibold text-foreground">{t('aiberto.hatch.step2Cost')}: </dt>
                            <dd className="inline">{card.cost}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-foreground">{t('aiberto.hatch.step2Mode')}: </dt>
                            <dd className="inline">{card.mode}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-foreground">{t('aiberto.hatch.step2Privacy')}: </dt>
                            <dd className="inline">{card.privacy}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-foreground">{t('aiberto.hatch.step2Can')}: </dt>
                            <dd className="inline">{card.can}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-foreground">{t('aiberto.hatch.step2Cannot')}: </dt>
                            <dd className="inline">{card.cannot}</dd>
                          </div>
                        </dl>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Step 3: Tier-specific quick check */}
            {wizardVisible && wizardStep === 3 ? (
              <div className="space-y-4" data-aiberto-hatch-quickcheck={selectedTier}>
                <AibertoHatchStep3Content
                  selectedTier={selectedTier}
                  locale={locale}
                  t={t}
                  hardwareReport={hardwareReport}
                  hardwareLoading={hardwareLoading}
                  step3MascotRef={step3MascotRef}
                  onSelectTier={setSelectedTier}
                  onConnectProvider={setConnectProviderId}
                />
              </div>
            ) : null}

            {wizardVisible ? (
              <DialogFooter className="flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
                {wizardStep === 1 ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => beginReturnToEgg()}
                      data-aiberto-hatch-no
                    >
                      {t('aiberto.hatch.step1Sleep')}
                    </Button>
                    <Button
                      type="button"
                      className="h-11"
                      onClick={() => {
                        const clean = sanitizeAibertoName(nameDraft);
                        setNameDraft(clean);
                        setPrefs(patchAibertoPrefs({ customName: clean }));
                        setWizardStep(2);
                      }}
                      data-aiberto-hatch-next
                    >
                      {t('aiberto.hatch.step1Next')}
                    </Button>
                  </>
                ) : wizardStep === 2 ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => setWizardStep(1)}
                      data-aiberto-hatch-back
                    >
                      {t('aiberto.hatch.step2Back')}
                    </Button>
                    <Button
                      type="button"
                      className="h-11"
                      onClick={() => setWizardStep(3)}
                      data-aiberto-hatch-next
                    >
                      {t('aiberto.hatch.step2Next')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => setWizardStep(2)}
                      data-aiberto-hatch-back
                    >
                      {t('aiberto.hatch.step2Back')}
                    </Button>
                    <Button
                      type="button"
                      className="h-11"
                      onClick={completeHatch}
                      data-aiberto-hatch-finish
                    >
                      {selectedTier === 'sage'
                        ? t('aiberto.hatch.step3SkipAndStart')
                        : t('aiberto.hatch.step3Start')}
                    </Button>
                  </>
                )}
              </DialogFooter>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <LlmProviderConnectDialog
        open={Boolean(connectDefinition)}
        onOpenChange={(next) => {
          if (!next) setConnectProviderId(null);
        }}
        definition={connectDefinition}
        existing={null}
        onSaved={() => {
          resetAibertoHardwareProbeCache();
          setConnectProviderId(null);
          completeHatch();
        }}
      />

      {teleport ? (
        <HatchTeleportPortal
          spec={teleport}
          onLandIn={onLandIn}
          onDone={finishLeave}
        />
      ) : null}
    </>
  );
}
