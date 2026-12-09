/**
 * E2E helper — seed Aiberto prefs so Phase-A tests skip the first-run hatch.
 * Location: e2e/helpers/aiberto-prefs.ts
 */
import type { Page } from '@playwright/test';

/** Matches `AIBERTO_PREFS_KEY` in src/app/ai-assistant/aiberto-prefs.ts */
export const E2E_AIBERTO_PREFS_KEY = 'sagatree-aiberto-prefs';

/**
 * Install before first navigation: hatched companion (no egg modal), panel closed,
 * reduceMotion for stable screenshots.
 */
export async function seedAibertoHatched(page: Page): Promise<void> {
  await page.addInitScript((key: string) => {
    const defaults = {
      open: false,
      widthPx: 380,
      hatched: true,
      colorVariant: 'custom',
      customHex: '#06B6D4',
      hatHex: null,
      bandHex: null,
      starHex: null,
      eyeHex: null,
      playfulGestures: true,
      mouseFollow: true,
      reduceMotion: true,
    };
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        localStorage.setItem(
          key,
          JSON.stringify({
            ...defaults,
            ...parsed,
            hatched: true,
            open: false,
            reduceMotion: true,
          }),
        );
        return;
      }
    } catch {
      /* fall through */
    }
    localStorage.setItem(key, JSON.stringify(defaults));
  }, E2E_AIBERTO_PREFS_KEY);
}
