/**
 * useTokenGlideAnimation — Short WAAPI FLIP glide (~150 ms) for 2D board token moves (#1479).
 * Location: src/app/session/playtable/useTokenGlideAnimation.ts
 *
 * Strictly respects `prefers-reduced-motion: reduce` (instant snap, zero animation).
 */
import * as React from 'react';
import type { Board2DToken } from '../../../domains/session/contracts/board-2d';

const GLIDE_DURATION_MS = 150;
const GLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useTokenGlideAnimation(displayTokens: readonly Board2DToken[]) {
  const tokenElRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const tokenRefCallbacks = React.useRef(new Map<string, (el: HTMLButtonElement | null) => void>());
  const tokenRectsRef = React.useRef(new Map<string, DOMRect>());
  const tokenPosRef = React.useRef(new Map<string, string>());
  const activeAnimsRef = React.useRef(new Map<string, Animation>());

  const getTokenRef = React.useCallback((tokenId: string) => {
    let cb = tokenRefCallbacks.current.get(tokenId);
    if (!cb) {
      cb = (el: HTMLButtonElement | null) => {
        if (el) {
          tokenElRefs.current.set(tokenId, el);
        } else {
          tokenElRefs.current.delete(tokenId);
        }
      };
      tokenRefCallbacks.current.set(tokenId, cb);
    }
    return cb;
  }, []);

  const captureTokenRects = React.useCallback(() => {
    for (const [id, el] of tokenElRefs.current.entries()) {
      if (el.isConnected) {
        tokenRectsRef.current.set(id, el.getBoundingClientRect());
      }
    }
  }, []);

  React.useLayoutEffect(() => {
    const reduced = prefersReducedMotion();
    const alive = new Set<string>();

    for (const tok of displayTokens) {
      alive.add(tok.id);
      const el = tokenElRefs.current.get(tok.id);
      if (!el || !el.isConnected) continue;
      const nextPos = `${tok.x},${tok.y}`;
      const prevPos = tokenPosRef.current.get(tok.id);
      const prevRect = tokenRectsRef.current.get(tok.id);
      const nextRect = el.getBoundingClientRect();

      tokenPosRef.current.set(tok.id, nextPos);
      tokenRectsRef.current.set(tok.id, nextRect);

      if (!prevPos || prevPos === nextPos || !prevRect) continue;

      const priorAnim = activeAnimsRef.current.get(tok.id);
      if (priorAnim) {
        priorAnim.cancel();
        activeAnimsRef.current.delete(tok.id);
      }

      if (reduced || typeof el.animate !== 'function') {
        el.dataset.boardTokenAnimating = 'false';
        el.style.zIndex = '';
        continue;
      }

      const dx = prevRect.left - nextRect.left;
      const dy = prevRect.top - nextRect.top;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
        el.dataset.boardTokenAnimating = 'false';
        continue;
      }

      el.dataset.boardTokenAnimating = 'true';
      el.style.zIndex = '20';
      const anim = el.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: GLIDE_DURATION_MS, easing: GLIDE_EASING },
      );
      activeAnimsRef.current.set(tok.id, anim);
      const cleanup = () => {
        if (activeAnimsRef.current.get(tok.id) === anim) {
          activeAnimsRef.current.delete(tok.id);
          el.dataset.boardTokenAnimating = 'false';
          el.style.zIndex = '';
        }
      };
      anim.addEventListener('finish', cleanup, { once: true });
      anim.addEventListener('cancel', cleanup, { once: true });
    }

    for (const id of [...tokenPosRef.current.keys()]) {
      if (!alive.has(id)) {
        tokenPosRef.current.delete(id);
        tokenRectsRef.current.delete(id);
        tokenRefCallbacks.current.delete(id);
        const anim = activeAnimsRef.current.get(id);
        if (anim) {
          anim.cancel();
          activeAnimsRef.current.delete(id);
        }
      }
    }
  }, [displayTokens]);

  React.useEffect(() => {
    const anims = activeAnimsRef.current;
    return () => {
      for (const anim of anims.values()) anim.cancel();
      anims.clear();
    };
  }, []);

  return {
    getTokenRef,
    captureTokenRects,
  };
}
