/**
 * aiberto-tutorial — restart hatch intro + egg coachmark signal.
 * Location: src/app/ai-assistant/mascot/aiberto-tutorial.ts
 */
import { patchAibertoPrefs, readAibertoPrefs } from '../aiberto-prefs';

export const AIBERTO_EGG_HINT_EVENT = 'sagatree:aiberto-egg-hint';
/** Play Aiberto → egg magic morph in chrome, then prefs flip. */
export const AIBERTO_EGG_TRANSFORM_EVENT = 'sagatree:aiberto-egg-transform';

/** Duration of the reverse-morph (chrome animation + prefs flip). */
/** Flip prefs near the end of the morph-out so the egg arrives without a ghost flash. */
export const AIBERTO_EGG_TRANSFORM_MS = 980;

/** Turn Aiberto back into the egg and ask chrome to point at it. */
export function startAibertoEggTutorial(): void {
  if (typeof window === 'undefined') {
    patchAibertoPrefs({ hatched: false, open: false });
    return;
  }

  window.dispatchEvent(new CustomEvent(AIBERTO_EGG_TRANSFORM_EVENT));

  // Chrome plays the morph; we flip prefs mid/late so the egg arrives with magic.
  window.setTimeout(() => {
    if (readAibertoPrefs().hatched) {
      patchAibertoPrefs({ hatched: false, open: false });
    }
    window.dispatchEvent(new CustomEvent(AIBERTO_EGG_HINT_EVENT));
  }, AIBERTO_EGG_TRANSFORM_MS);
}

export function clearAibertoEggHint(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(`${AIBERTO_EGG_HINT_EVENT}:clear`));
}
