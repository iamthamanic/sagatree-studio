/**
 * AibertoEggCoachmark — arrow + hint pointing at the galaxy egg toggle.
 * Location: src/app/ai-assistant/mascot/AibertoEggCoachmark.tsx
 */
import { useEffect, useState } from 'react';
import { ArrowLeft } from '@phosphor-icons/react';
import { AIBERTO_EGG_HINT_EVENT } from './aiberto-tutorial';
import { readAibertoPrefs, subscribeAibertoPrefs } from '../aiberto-prefs';

type Anchor = { top: number; left: number; height: number };

function readEggAnchor(): Anchor | null {
  const el =
    document.querySelector<HTMLElement>('[data-aiberto-egg="true"]') ??
    document.querySelector<HTMLElement>('[data-aiberto-toggle]');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return { top: rect.top, left: rect.right, height: rect.height };
}

export function AibertoEggCoachmark() {
  const [visible, setVisible] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  useEffect(() => {
    let autoHide: number | undefined;
    const show = () => {
      setVisible(true);
      // Wait a frame so the egg replaces the mascot in the DOM.
      requestAnimationFrame(() => setAnchor(readEggAnchor()));
      window.clearTimeout(autoHide);
      // Hint is temporary — disappear after 30s even if unused.
      autoHide = window.setTimeout(() => setVisible(false), 30_000);
    };
    const hide = () => {
      window.clearTimeout(autoHide);
      setVisible(false);
    };
    window.addEventListener(AIBERTO_EGG_HINT_EVENT, show);
    window.addEventListener(`${AIBERTO_EGG_HINT_EVENT}:clear`, hide);
    return () => {
      window.clearTimeout(autoHide);
      window.removeEventListener(AIBERTO_EGG_HINT_EVENT, show);
      window.removeEventListener(`${AIBERTO_EGG_HINT_EVENT}:clear`, hide);
    };
  }, []);

  useEffect(() => {
    return subscribeAibertoPrefs(() => {
      if (readAibertoPrefs().hatched) setVisible(false);
    });
  }, []);

  useEffect(() => {
    if (!visible) return;
    const sync = () => setAnchor(readEggAnchor());
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    const id = window.setInterval(sync, 400);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
      window.clearInterval(id);
    };
  }, [visible]);

  if (!visible || !anchor) return null;

  return (
    <div
      className="pointer-events-none fixed z-[90] flex items-center gap-1.5 animate-in fade-in slide-in-from-left-2 duration-300"
      style={{
        top: anchor.top + anchor.height / 2,
        left: anchor.left + 10,
        transform: 'translateY(-50%)',
      }}
      data-aiberto-egg-hint
      role="status"
      aria-live="polite"
    >
      <ArrowLeft
        size={28}
        weight="bold"
        className="shrink-0 text-primary drop-shadow-[0_0_8px_rgba(6,182,212,0.65)] motion-safe:animate-pulse"
        aria-hidden
      />
      <span className="rounded-md border border-primary/40 bg-card/95 px-2.5 py-1.5 text-sm font-medium text-foreground shadow-lg backdrop-blur-sm">
        Hier klicken — Aiberto schlüpft
      </span>
    </div>
  );
}
