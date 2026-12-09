/**
 * AibertoHatchModal — hatch birth + yes/no; organic morph / smoke-poof to sidebar.
 * Location: src/app/ai-assistant/mascot/AibertoHatchModal.tsx
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog';
import { AibertoMascot } from './AibertoMascot';
import { AibertoGalaxyEgg } from './AibertoGalaxyEgg';
import { getAibertoHatchCopy, resolveAibertoIntroLocale } from './aiberto-hatch-copy';
import { previewAibertoGesture } from './aiberto-mascot-engine';
import { setAibertoMotionMode } from './aiberto-runtime';
import { AIBERTO_EGG_HINT_EVENT } from './aiberto-tutorial';
import {
  AIBERTO_LLM_PROVIDERS,
  getAibertoLlmProvider,
  type AibertoLlmProviderId,
} from '../../../domains/ai-providers';
import { LlmProviderConnectDialog } from '../../profile';
import { AibertoLlmProviderMark } from './AibertoLlmProviderMark';
import './aiberto-galaxy-egg.css';

export type AibertoHatchModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccepted: () => void;
};

export const AIBERTO_SIDEBAR_ARRIVE_EVENT = 'sagatree:aiberto-sidebar-arrive';
/** Hide sidebar face while the teleport portal owns that pixel. */
export const AIBERTO_SIDEBAR_LANDING_EVENT = 'sagatree:aiberto-sidebar-landing';

type HatchPhase = 'idle' | 'crack' | 'burst' | 'emerge' | 'reveal';
type Choice = null | 'yes' | 'no';
type Outro = 'idle' | 'reply' | 'connect-ai' | 'to-egg' | 'leaving';

const HATCH_CONNECT_PROVIDERS = AIBERTO_LLM_PROVIDERS.filter((p) => p.id !== 'ollama');

type Box = { left: number; top: number; width: number; height: number };

type TeleportSpec = {
  kind: 'aiberto' | 'egg';
  from: Box;
  to: Box;
};

/** Keep CSS keyframe durations in lockstep with these. */
const POOF_OUT_MS = 520;
const POOF_GAP_MS = 70;
const POOF_IN_MS = 600;
/** Nein: charge → light-silhouette zoom → egg pops from core → hold → poof. */
const NO_WINDUP_MS = 380;
const NO_SILHOUETTE_MS = 720;
const NO_EGG_POP_MS = 520;
/** Hold with the egg clearly visible in the modal before closing. */
const EGG_SHOW_HOLD_MS = 780;
/** Ja: short beat after the service/skip line so the charge can kick, then poof. */
const YES_KICK_MS = 320;
/** Absolute ceiling so the dialog never sticks open. */
const NO_FAILSAFE_MS =
  NO_WINDUP_MS +
  NO_SILHOUETTE_MS +
  NO_EGG_POP_MS +
  EGG_SHOW_HOLD_MS +
  POOF_OUT_MS +
  POOF_GAP_MS +
  POOF_IN_MS +
  900;

function HatchMagicCharge({
  mode,
}: {
  mode: 'yes' | 'return' | 'swirl';
}) {
  return (
    <div className={`aiberto-hatch-charge aiberto-hatch-charge--${mode}`} aria-hidden>
      <span className="aiberto-hatch-charge__glow" />
      <span className="aiberto-hatch-charge__ring aiberto-hatch-charge__ring--a" />
      <span className="aiberto-hatch-charge__ring aiberto-hatch-charge__ring--b" />
      <span className="aiberto-hatch-charge__ring aiberto-hatch-charge__ring--c" />
      <span className="aiberto-hatch-charge__spark" />
      <span className="aiberto-hatch-charge__spark" />
      <span className="aiberto-hatch-charge__spark" />
      <span className="aiberto-hatch-charge__spark" />
      <span className="aiberto-hatch-charge__spark" />
      <span className="aiberto-hatch-charge__spark" />
      {mode === 'swirl' ? (
        <>
          <span className="aiberto-hatch-charge__orbit" />
          <span className="aiberto-hatch-charge__orbit aiberto-hatch-charge__orbit--b" />
          <span className="aiberto-hatch-charge__veil" />
        </>
      ) : null}
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function useStreamedText(text: string, active: boolean): { shown: string; done: boolean } {
  const [shown, setShown] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!active) {
      setShown('');
      setDone(false);
      return;
    }
    if (prefersReducedMotion()) {
      setShown(text);
      setDone(true);
      return;
    }
    setShown('');
    setDone(false);
    let i = 0;
    const tick = () => {
      i += 1;
      setShown(text.slice(0, i));
      if (i >= text.length) {
        setDone(true);
        return;
      }
      const ch = text[i - 1] ?? '';
      const delay = ch === ' ' ? 18 : ch === '—' || ch === '.' || ch === '!' || ch === '?' ? 70 : 28;
      timer = window.setTimeout(tick, delay);
    };
    let timer = window.setTimeout(tick, 80);
    return () => window.clearTimeout(timer);
  }, [text, active]);

  return { shown, done };
}

function readVisualRect(root: Element | null): DOMRect | null {
  if (!root || !(root instanceof HTMLElement)) return null;
  const inner =
    root.querySelector<HTMLElement>('.aiberto-mascot') ??
    root.querySelector<HTMLElement>('.aiberto-galaxy-egg') ??
    root;
  const rect = inner.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return rect;
}

function readSidebarAnchor(): DOMRect | null {
  const toggle =
    document.querySelector<HTMLElement>('[data-aiberto-toggle]') ??
    document.querySelector<HTMLElement>('[data-aiberto-egg="true"]');
  return readVisualRect(toggle);
}

function boxFromRect(rect: DOMRect): Box {
  const size = Math.max(rect.width, rect.height);
  return {
    left: rect.left + rect.width / 2 - size / 2,
    top: rect.top + rect.height / 2 - size / 2,
    width: size,
    height: size,
  };
}

function setSidebarLanding(active: boolean) {
  window.dispatchEvent(
    new CustomEvent(AIBERTO_SIDEBAR_LANDING_EVENT, { detail: { active } }),
  );
}

function purgeStrayPoofs() {
  document.querySelectorAll('[data-aiberto-teleport]').forEach((node) => node.remove());
}

function SmokePuffs() {
  return (
    <div className="aiberto-smoke" aria-hidden>
      <span className="aiberto-smoke__puff" />
      <span className="aiberto-smoke__puff" />
      <span className="aiberto-smoke__puff" />
      <span className="aiberto-smoke__puff" />
      <span className="aiberto-smoke__puff" />
      <span className="aiberto-smoke__puff" />
    </div>
  );
}

/** Body portal: smoke vanish at from → smoke appear at sidebar. */
function HatchTeleportPortal({
  spec,
  onLandIn,
  onDone,
}: {
  spec: TeleportSpec;
  onLandIn?: () => void;
  onDone: () => void;
}) {
  const [step, setStep] = useState<'out' | 'in'>('out');
  const [liveTo, setLiveTo] = useState<Box>(spec.to);
  const landInFired = useRef(false);
  const doneRef = useRef(onDone);
  const landRef = useRef(onLandIn);
  doneRef.current = onDone;
  landRef.current = onLandIn;

  useEffect(() => {
    if (prefersReducedMotion()) {
      landRef.current?.();
      const t = window.setTimeout(() => doneRef.current(), 60);
      return () => window.clearTimeout(t);
    }

    const goIn = () => {
      const fresh = readSidebarAnchor();
      if (fresh) setLiveTo(boxFromRect(fresh));
      if (!landInFired.current) {
        landInFired.current = true;
        landRef.current?.();
      }
      window.requestAnimationFrame(() => {
        const again = readSidebarAnchor();
        if (again) setLiveTo(boxFromRect(again));
      });
      setStep('in');
    };

    const tIn = window.setTimeout(goIn, POOF_OUT_MS + POOF_GAP_MS);
    const tDone = window.setTimeout(
      () => doneRef.current(),
      POOF_OUT_MS + POOF_GAP_MS + POOF_IN_MS,
    );
    return () => {
      window.clearTimeout(tIn);
      window.clearTimeout(tDone);
    };
  }, [spec.kind]);

  useEffect(() => () => purgeStrayPoofs(), []);

  if (typeof document === 'undefined') return null;

  const box = step === 'in' ? liveTo : spec.from;
  const size = Math.max(box.width, box.height, 48);
  const style: CSSProperties = {
    left: box.left + box.width / 2,
    top: box.top + box.height / 2,
    width: size,
    height: size,
  };

  return createPortal(
    <div
      className="aiberto-hatch-poof"
      data-aiberto-teleport
      data-step={step}
      data-kind={spec.kind}
      style={style}
      aria-hidden
    >
      <SmokePuffs key={`smoke-${step}`} />

      {spec.kind === 'aiberto' && step === 'out' ? (
        <div className="aiberto-hatch-poof__subject aiberto-hatch-poof__subject--vanish">
          <AibertoMascot open size="xl" chrome="bare" />
        </div>
      ) : null}

      {spec.kind === 'aiberto' && step === 'in' ? (
        <div className="aiberto-hatch-poof__subject aiberto-hatch-poof__subject--appear">
          <AibertoMascot open size="sm" chrome="tile" />
        </div>
      ) : null}

      {spec.kind === 'egg' && step === 'out' ? (
        <div className="aiberto-hatch-poof__subject aiberto-hatch-poof__subject--egg aiberto-hatch-poof__subject--vanish">
          <AibertoGalaxyEgg size="sm" phase="idle" framed={false} />
        </div>
      ) : null}

      {spec.kind === 'egg' && step === 'in' ? (
        <div className="aiberto-hatch-poof__subject aiberto-hatch-poof__subject--egg aiberto-hatch-poof__subject--appear">
          <AibertoGalaxyEgg size="sm" phase="idle" framed={false} />
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

export function AibertoHatchModal({ open, onOpenChange, onAccepted }: AibertoHatchModalProps) {
  const copy = getAibertoHatchCopy(resolveAibertoIntroLocale());
  const [phase, setPhase] = useState<HatchPhase>('idle');
  const [choice, setChoice] = useState<Choice>(null);
  const [outro, setOutro] = useState<Outro>('idle');
  const [teleport, setTeleport] = useState<TeleportSpec | null>(null);
  const [returnEggVisible, setReturnEggVisible] = useState(false);
  const [heroGone, setHeroGone] = useState(false);
  const [silhouetteActive, setSilhouetteActive] = useState(false);
  const [lightCore, setLightCore] = useState(false);
  const [yesLine, setYesLine] = useState<'service' | 'skip' | null>(null);
  const [connectProviderId, setConnectProviderId] = useState<AibertoLlmProviderId | null>(null);
  const magicRef = useRef<HTMLDivElement | null>(null);
  const eggBeamRef = useRef<HTMLDivElement | null>(null);
  const leavingRef = useRef(false);
  const finishedRef = useRef(false);
  const noStartedRef = useRef(false);
  const choiceRef = useRef<Choice>(null);
  const noSeqRef = useRef(0);
  const yesTimerRef = useRef<number | null>(null);
  const noTimersRef = useRef<number[]>([]);
  const onOpenChangeRef = useRef(onOpenChange);
  const onAcceptedRef = useRef(onAccepted);
  choiceRef.current = choice;
  onOpenChangeRef.current = onOpenChange;
  onAcceptedRef.current = onAccepted;

  const asking = phase === 'reveal' && choice === null && outro === 'idle';
  const replyText =
    choice === 'no'
      ? copy.noReply
      : choice === 'yes' && yesLine === 'skip'
        ? copy.skipReply
        : choice === 'yes' && yesLine === 'service'
          ? copy.yesReply
          : '';
  const rantStream = useStreamedText(copy.rant, asking && open);
  const replyStream = useStreamedText(replyText, Boolean(choice) && outro === 'reply' && open);

  const eggPhase =
    phase === 'idle' || phase === 'crack' ? phase : phase === 'burst' ? 'split' : 'gone';

  const leaving = outro === 'leaving';
  const curlingToEgg = outro === 'to-egg';
  /** Keep egg painted until the body portal owns it — never blank the dialog mid-morph. */
  const showReturnEgg = returnEggVisible && (curlingToEgg || leaving) && !teleport;
  const showHero =
    (phase === 'emerge' || phase === 'reveal') && !leaving && !heroGone && !teleport;
  const showEggDebris = phase === 'idle' || phase === 'crack' || phase === 'burst';
  const showBirthPulse = phase === 'burst' || phase === 'emerge';

  const clearNoTimers = useCallback(() => {
    noTimersRef.current.forEach((id) => window.clearTimeout(id));
    noTimersRef.current = [];
  }, []);

  const clearYesTimer = useCallback(() => {
    if (yesTimerRef.current != null) {
      window.clearTimeout(yesTimerRef.current);
      yesTimerRef.current = null;
    }
  }, []);

  const resetAll = useCallback(() => {
    clearNoTimers();
    clearYesTimer();
    noSeqRef.current += 1;
    setPhase('idle');
    setChoice(null);
    setOutro('idle');
    setTeleport(null);
    setReturnEggVisible(false);
    setHeroGone(false);
    setSilhouetteActive(false);
    setLightCore(false);
    setYesLine(null);
    setConnectProviderId(null);
    leavingRef.current = false;
    finishedRef.current = false;
    noStartedRef.current = false;
    purgeStrayPoofs();
    setSidebarLanding(false);
  }, [clearNoTimers, clearYesTimer]);

  useEffect(() => {
    if (!open) {
      resetAll();
      return;
    }
    resetAll();
    setAibertoMotionMode('sleep');

    if (prefersReducedMotion()) {
      setPhase('reveal');
      setAibertoMotionMode('idle');
      return;
    }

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
      window.setTimeout(() => previewAibertoGesture('doubleblink'), 280);
    }, 2680);

    return () => {
      window.clearTimeout(tCrack);
      window.clearTimeout(tBurst);
      window.clearTimeout(tEmerge);
      window.clearTimeout(tReveal);
    };
  }, [open, resetAll]);

  const finishLeave = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearNoTimers();
    clearYesTimer();
    setSidebarLanding(false);
    if (choiceRef.current === 'yes') {
      window.dispatchEvent(new CustomEvent(AIBERTO_SIDEBAR_ARRIVE_EVENT));
    } else {
      window.dispatchEvent(new CustomEvent(AIBERTO_EGG_HINT_EVENT));
    }
    setTeleport(null);
    purgeStrayPoofs();
    leavingRef.current = false;
    onOpenChangeRef.current(false);
  }, [clearNoTimers, clearYesTimer]);

  const onLandIn = useCallback(() => {
    setSidebarLanding(true);
    if (choiceRef.current === 'yes') onAcceptedRef.current();
  }, []);

  const startLeave = useCallback(
    (kind: 'aiberto' | 'egg', fromEl: HTMLElement | null) => {
      if (leavingRef.current || finishedRef.current) return;
      leavingRef.current = true;

      const fromRect =
        readVisualRect(fromEl) ??
        (fromEl ? fromEl.getBoundingClientRect() : null) ??
        readSidebarAnchor();

      const fallback: Box = { left: 8, top: 200, width: 56, height: 56 };
      const from =
        fromRect && fromRect.width >= 1
          ? boxFromRect(fromRect)
          : fallback;
      const toRect = readSidebarAnchor();
      const to = toRect ? boxFromRect(toRect) : fallback;

      if (prefersReducedMotion()) {
        setOutro('leaving');
        setTeleport(null);
        if (kind === 'aiberto') onAcceptedRef.current();
        window.setTimeout(finishLeave, 60);
        return;
      }

      // Measure first while egg is still in the dialog, then hand off to portal.
      setTeleport({ kind, from, to });
      setOutro('leaving');
    },
    [finishLeave],
  );

  /** Imperative Nein sequencer — light silhouette → egg pop; timers on refs. */
  const beginReturnToEgg = useCallback(() => {
    if (noStartedRef.current || leavingRef.current || finishedRef.current) return;
    noStartedRef.current = true;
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
          startLeave('egg', eggBeamRef.current ?? magicRef.current);
        }, 120),
      );
    } else {
      // Charge, then dissolve into a centered light silhouette.
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setSilhouetteActive(true);
        }, NO_WINDUP_MS),
      );

      // Silhouette collapses; egg pops from the light core.
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setHeroGone(true);
          setSilhouetteActive(false);
          setReturnEggVisible(true);
        }, NO_WINDUP_MS + NO_SILHOUETTE_MS),
      );

      // Soften the light once the egg has bloomed.
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          setLightCore(false);
        }, NO_WINDUP_MS + NO_SILHOUETTE_MS + NO_EGG_POP_MS),
      );

      // Hold the readable egg, then close + poof into the empty sidebar slot.
      track(
        window.setTimeout(() => {
          if (seq !== noSeqRef.current) return;
          startLeave('egg', eggBeamRef.current ?? magicRef.current);
        }, NO_WINDUP_MS + NO_SILHOUETTE_MS + NO_EGG_POP_MS + EGG_SHOW_HOLD_MS),
      );
    }

    // Hard close — never leave an empty dialog on screen.
    track(
      window.setTimeout(() => {
        if (seq !== noSeqRef.current) return;
        if (finishedRef.current) return;
        leavingRef.current = true;
        setOutro('leaving');
        finishLeave();
      }, reduced ? 400 : NO_FAILSAFE_MS),
    );
  }, [clearNoTimers, finishLeave, startLeave]);

  // After reply finishes: Nein morphs back; Ja (post-connect) kicks then leaves.
  useEffect(() => {
    if (!open || outro !== 'reply' || !replyStream.done || !choice) return;

    if (choice === 'no') {
      beginReturnToEgg();
      return;
    }

    clearYesTimer();
    const delay = prefersReducedMotion() ? 0 : YES_KICK_MS;
    yesTimerRef.current = window.setTimeout(() => {
      startLeave('aiberto', magicRef.current);
    }, delay);
    return () => clearYesTimer();
  }, [open, outro, replyStream.done, choice, beginReturnToEgg, clearYesTimer, startLeave]);

  /** After provider connect: stream yesReply, then kick out. */
  const beginYesServiceReply = useCallback(() => {
    setConnectProviderId(null);
    setYesLine('service');
    setOutro('reply');
    setAibertoMotionMode('idle');
    previewAibertoGesture('magic');
  }, []);

  /** “Später in Organize”: rulebook nudge + reading book, then leave kick. */
  const beginSkipOrganizeReply = useCallback(() => {
    setConnectProviderId(null);
    setYesLine('skip');
    setOutro('reply');
    setAibertoMotionMode('idle');
    previewAibertoGesture('reading');
  }, []);

  const skipConnectToOrganize = useCallback(() => {
    try {
      window.history.pushState({}, '', '/settings/ai');
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      /* ignore navigation failures — hatch still completes */
    }
    beginSkipOrganizeReply();
  }, [beginSkipOrganizeReply]);

  const onPick = (next: 'yes' | 'no') => {
    if (choice || leavingRef.current) return;
    setChoice(next);
    if (next === 'yes') {
      // Connect prompt first — service/skip lines only after connect or skip.
      setOutro('connect-ai');
      setAibertoMotionMode('curious');
      previewAibertoGesture('magic');
      return;
    }
    setOutro('reply');
    setAibertoMotionMode('idle');
    previewAibertoGesture('magic');
  };

  // Keep the book flipping while the skip line streams.
  useEffect(() => {
    if (!open || outro !== 'reply' || yesLine !== 'skip' || replyStream.done) return;
    setAibertoMotionMode('idle');
    previewAibertoGesture('reading');
    const id = window.setInterval(() => {
      previewAibertoGesture('reading');
    }, 2800);
    return () => window.clearInterval(id);
  }, [open, outro, yesLine, replyStream.done]);

  const connectingAi = outro === 'connect-ai';
  const chargingYes =
    choice === 'yes' &&
    yesLine !== 'skip' &&
    (outro === 'reply' || connectingAi) &&
    !leaving;
  const chargingNo = choice === 'no' && outro === 'reply' && !leaving;
  const yesKick = choice === 'yes' && outro === 'reply' && replyStream.done;
  const returnSwirl = curlingToEgg;
  const busyOutro =
    outro === 'reply' || outro === 'connect-ai' || outro === 'to-egg' || outro === 'leaving';
  const dialogOpen = open && !leaving;
  const connectDefinition = connectProviderId ? getAibertoLlmProvider(connectProviderId) : null;
  const magicChargeMode = returnSwirl
    ? 'swirl'
    : chargingNo
      ? 'return'
      : chargingYes
        ? 'yes'
        : null;

  return (
    <>
      <Dialog
        open={dialogOpen}
        onOpenChange={(next) => {
          if (leavingRef.current || finishedRef.current) return;
          if (curlingToEgg || connectingAi) return;
          if (!next && (choice || phase !== 'reveal')) return;
          if (!next) onOpenChange(false);
        }}
      >
        <DialogContent
          className={[
            'z-[80] overflow-hidden',
            connectingAi ? 'sm:max-w-xl' : 'sm:max-w-lg',
            curlingToEgg || (leaving && returnEggVisible) ? 'aiberto-hatch-modal--to-egg' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          data-aiberto-hatch-modal
          onPointerDownOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (phase !== 'reveal' || choice) event.preventDefault();
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.rant}</DialogDescription>
          </DialogHeader>

          <div className="aiberto-hatch-stage" data-phase={phase} data-outro={outro}>
            {showEggDebris ? (
              <div className="aiberto-hatch-egg" data-phase={phase}>
                <AibertoGalaxyEgg size="lg" phase={eggPhase} framed={false} />
              </div>
            ) : null}

            {showBirthPulse ? (
              <div className="aiberto-hatch-pulse" data-phase={phase} aria-hidden>
                <span className="aiberto-hatch-pulse__core" />
                <span className="aiberto-hatch-pulse__ring aiberto-hatch-pulse__ring--a" />
                <span className="aiberto-hatch-pulse__ring aiberto-hatch-pulse__ring--b" />
                <span className="aiberto-hatch-pulse__ring aiberto-hatch-pulse__ring--c" />
              </div>
            ) : null}

            {returnSwirl ? (
              <div className="aiberto-hatch-return-fx" aria-hidden>
                <HatchMagicCharge mode="swirl" />
              </div>
            ) : null}

            {lightCore ? (
              <div
                className={[
                  'aiberto-hatch-light-core',
                  silhouetteActive ? 'aiberto-hatch-light-core--collapse' : '',
                  returnEggVisible ? 'aiberto-hatch-light-core--bloom' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-hidden
              >
                <span className="aiberto-hatch-light-core__orb" />
                <span className="aiberto-hatch-light-core__ring" />
                <span className="aiberto-hatch-light-core__ring aiberto-hatch-light-core__ring--b" />
                <span className="aiberto-hatch-light-core__flare" />
              </div>
            ) : null}

            {showReturnEgg ? (
              <div
                ref={eggBeamRef}
                className={[
                  'aiberto-hatch-return-egg',
                  'aiberto-hatch-return-egg--from-light',
                  heroGone ? 'aiberto-hatch-return-egg--solo' : '',
                  returnSwirl ? 'aiberto-hatch-return-egg--magic' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-hidden
              >
                <AibertoGalaxyEgg size="lg" phase="idle" framed={false} />
              </div>
            ) : null}

            {showHero ? (
              <div
                ref={magicRef}
                className={[
                  'aiberto-hatch-magic',
                  curlingToEgg ? 'aiberto-hatch-magic--return' : '',
                  silhouetteActive ? 'aiberto-hatch-magic--silhouette' : '',
                  chargingYes || chargingNo ? 'aiberto-hatch-magic--charge' : '',
                  yesKick ? 'aiberto-hatch-magic--kick' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-charge={
                  chargingYes
                    ? yesKick
                      ? 'kick'
                      : 'build'
                    : chargingNo
                      ? 'return'
                      : undefined
                }
                key="hatch-magic"
                aria-hidden
              >
                {magicChargeMode === 'yes' || magicChargeMode === 'return' ? (
                  <HatchMagicCharge mode={magicChargeMode} />
                ) : null}
                <div className="aiberto-hatch-magic__subject">
                  <AibertoMascot open size="xl" chrome="bare" />
                </div>
              </div>
            ) : null}
          </div>

          {connectingAi ? (
            <div className="space-y-4" data-aiberto-hatch-connect>
              <p className="aiberto-hatch-stream text-center" data-done="true" aria-live="polite">
                {copy.connectPrompt}
              </p>
              <div
                className="aiberto-hatch-connect-row"
                role="list"
                aria-label="KI-Anbieter"
              >
                {HATCH_CONNECT_PROVIDERS.map((provider) => (
                  <button
                    key={provider.id}
                    type="button"
                    role="listitem"
                    className="aiberto-hatch-connect-tile"
                    onClick={() => setConnectProviderId(provider.id)}
                    data-aiberto-connect-provider={provider.id}
                    aria-label={`${provider.displayName} verbinden`}
                  >
                    <span className="aiberto-hatch-connect-tile__mark">
                      <AibertoLlmProviderMark id={provider.id} />
                    </span>
                    <span className="aiberto-hatch-connect-tile__name">{provider.shortLabel}</span>
                    <span className="aiberto-hatch-connect-tile__chip">{provider.hatchChipDe}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : phase === 'reveal' && !curlingToEgg && !leaving ? (
            <div className="space-y-3">
              <p
                className={[
                  'aiberto-hatch-stream',
                  yesLine === 'skip' ? 'aiberto-hatch-stream--long' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-done={(choice ? replyStream.done : rantStream.done) ? 'true' : 'false'}
                aria-live="polite"
              >
                {choice ? replyStream.shown : rantStream.shown}
                {(choice ? !replyStream.done : !rantStream.done) ? (
                  <span className="aiberto-hatch-stream__cursor" aria-hidden>
                    |
                  </span>
                ) : null}
              </p>
            </div>
          ) : curlingToEgg || leaving ? null : (
            <p className="text-center text-xs text-muted-foreground" aria-live="polite">
              {phase === 'crack' ? 'Es knackt …' : phase === 'burst' || phase === 'emerge' ? '…' : '…'}
            </p>
          )}

          <DialogFooter className="gap-2 sm:justify-center">
            {asking && rantStream.done ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-w-[7rem]"
                  disabled={busyOutro}
                  onClick={() => onPick('no')}
                  data-aiberto-hatch-no
                >
                  {copy.noLabel}
                </Button>
                <Button
                  type="button"
                  className="h-11 min-w-[7rem]"
                  disabled={busyOutro}
                  onClick={() => onPick('yes')}
                  data-aiberto-hatch-yes
                >
                  {copy.yesLabel}
                </Button>
              </>
            ) : null}
            {connectingAi ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                onClick={skipConnectToOrganize}
                data-aiberto-hatch-connect-skip
              >
                {copy.connectSkip}
              </Button>
            ) : null}
          </DialogFooter>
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
          beginYesServiceReply();
        }}
      />

      {teleport ? (
        <HatchTeleportPortal spec={teleport} onLandIn={onLandIn} onDone={finishLeave} />
      ) : null}
    </>
  );
}
