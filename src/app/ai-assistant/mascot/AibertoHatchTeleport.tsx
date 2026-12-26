/**
 * AibertoHatchTeleport — Portal smoke/teleport transition and DOM anchor helpers
 * for AibertoHatchModal.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { readAibertoPrefs } from '../aiberto-prefs';
import { AibertoMascot } from './AibertoMascot';
import { AibertoGalaxyEgg } from './AibertoGalaxyEgg';

export const AIBERTO_SIDEBAR_ARRIVE_EVENT = 'sagatree:aiberto-sidebar-arrive';
/** Hide sidebar face while hatch morph / teleport owns that pixel. */
export const AIBERTO_SIDEBAR_LANDING_EVENT = 'sagatree:aiberto-sidebar-landing';

export type HatchPhase = 'idle' | 'crack' | 'burst' | 'emerge' | 'reveal';
export type WizardStep = 1 | 2 | 3;
export type Outro = 'idle' | 'to-egg' | 'leaving';
export type Box = { left: number; top: number; width: number; height: number };
export type TeleportSpec = {
  kind: 'aiberto' | 'egg';
  from: Box;
  to: Box;
};

export const POOF_OUT_MS = 520;
export const POOF_GAP_MS = 70;
export const POOF_IN_MS = 600;
export const NO_WINDUP_MS = 380;
export const NO_SILHOUETTE_MS = 720;
export const NO_EGG_POP_MS = 520;
export const EGG_SHOW_HOLD_MS = 780;
export const NO_FAILSAFE_MS =
  NO_WINDUP_MS +
  NO_SILHOUETTE_MS +
  NO_EGG_POP_MS +
  EGG_SHOW_HOLD_MS +
  POOF_OUT_MS +
  POOF_GAP_MS +
  POOF_IN_MS +
  900;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      readAibertoPrefs().reduceMotion)
  );
}

export function setSidebarLanding(active: boolean) {
  window.dispatchEvent(
    new CustomEvent(AIBERTO_SIDEBAR_LANDING_EVENT, { detail: { active } }),
  );
}

export function readVisualRect(root: Element | null): DOMRect | null {
  if (!root || !(root instanceof HTMLElement)) return null;
  const inner =
    root.querySelector<HTMLElement>('.aiberto-mascot') ??
    root.querySelector<HTMLElement>('.aiberto-galaxy-egg') ??
    root;
  const rect = inner.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return rect;
}

export function readSidebarAnchor(): DOMRect | null {
  const toggle =
    document.querySelector<HTMLElement>('[data-aiberto-toggle]') ??
    document.querySelector<HTMLElement>('[data-aiberto-egg="true"]');
  return readVisualRect(toggle);
}

export function boxFromRect(rect: DOMRect): Box {
  const size = Math.max(rect.width, rect.height);
  return {
    left: rect.left + rect.width / 2 - size / 2,
    top: rect.top + rect.height / 2 - size / 2,
    width: size,
    height: size,
  };
}

export function restoreHatchShellChrome() {
  try {
    // Never strip overlay/focus guards if another Radix Dialog is currently open.
    const otherOpenDialog = Array.from(
      document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"][data-state="open"]'),
    ).some((el) => !el.hasAttribute('data-aiberto-hatch-modal'));
    if (otherOpenDialog) return;

    document.querySelectorAll<HTMLElement>('[data-aiberto-hatch-modal]').forEach((el) => {
      el.style.pointerEvents = 'none';
    });
    document.body.style.removeProperty('pointer-events');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('padding-right');
    document.body.style.removeProperty('margin-right');
    document.body.removeAttribute('data-scroll-locked');
    document.body.removeAttribute('data-aria-hidden');
    document.documentElement.style.removeProperty('overflow');
    document.documentElement.style.removeProperty('padding-right');
    document.documentElement.style.removeProperty('pointer-events');
    const root = document.getElementById('root');
    if (root) {
      root.removeAttribute('aria-hidden');
      root.removeAttribute('inert');
      root.removeAttribute('data-aria-hidden');
      root.style.removeProperty('pointer-events');
      root.style.removeProperty('opacity');
      root.style.removeProperty('visibility');
    }
    document.querySelectorAll<HTMLElement>('[aria-hidden="true"]').forEach((el) => {
      if (
        el.id === 'root' ||
        el.hasAttribute('data-app-shell') ||
        el.hasAttribute('data-aiberto-companion')
      ) {
        el.removeAttribute('aria-hidden');
        el.removeAttribute('inert');
        el.removeAttribute('data-aria-hidden');
      }
    });
  } catch {
    /* ignore DOM cleanup failures */
  }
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

export function HatchTeleportPortal({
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

    let rafId: number | null = null;
    const goIn = () => {
      const fresh = readSidebarAnchor();
      if (fresh) setLiveTo(boxFromRect(fresh));
      if (!landInFired.current) {
        landInFired.current = true;
        landRef.current?.();
      }
      rafId = window.requestAnimationFrame(() => {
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
      if (rafId != null) window.cancelAnimationFrame(rafId);
    };
  }, [spec.kind]);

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
