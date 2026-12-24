/**
 * AIB-T2 E2E — Hardware diagnostics popover, Scholar WebGPU consent/progress/cache-clear
 * via deterministic worker stub, and potato hardware (`navigator.gpu = undefined`).
 * Location: e2e/aiberto-tiers-scholar.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

const SCREENSHOT_DIR = process.env.SAGATREE_AIB_SCREENSHOT_DIR || '';

async function openAibertoChat(page: Page) {
  const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true });
  await expect(toggle.first()).toBeVisible({ timeout: 20_000 });
  await toggle.first().click();
  await expect(page.locator('[data-aiberto-chat]')).toBeVisible({ timeout: 15_000 });
}

test.describe('AIB-T2 hardware probe & Scholar WebGPU', () => {
  test.use({ locale: 'de-DE' });

  test('capable hardware stub: diagnostics popover, consent, progress, hybrid Recharts reply & cache clear', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
      Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true });
      Object.defineProperty(navigator, 'gpu', {
        configurable: true,
        value: {
          requestAdapter: async () => ({
            isFallbackAdapter: false,
            features: { has: (f: string) => f === 'shader-f16' },
            info: { vendor: 'Apple', description: 'Stub WebGPU M3' },
          }),
        },
      });
      (
        window as unknown as {
          __SAGATREE_AIBERTO_SCHOLAR_STUB__?: { createWorker: () => unknown };
        }
      ).__SAGATREE_AIBERTO_SCHOLAR_STUB__ = {
        createWorker: () => {
          const messageListeners = new Set<(ev: { data: unknown }) => void>();
          const emit = (data: unknown) => {
            for (const fn of messageListeners) fn({ data });
          };
          return {
            postMessage(cmd: { type: string; initId?: string; modelId?: string; sizeMb?: number; requestId?: string; prompt?: string }) {
              if (cmd.type === 'init') {
                setTimeout(() => {
                  emit({
                    type: 'progress',
                    initId: cmd.initId,
                    percent: 50,
                    phase: 'downloading',
                    loadedMb: Math.round((cmd.sizeMb || 950) / 2),
                    totalMb: cmd.sizeMb || 950,
                  });
                }, 80);
                setTimeout(() => {
                  emit({
                    type: 'progress',
                    initId: cmd.initId,
                    percent: 100,
                    phase: 'compiling',
                    loadedMb: cmd.sizeMb || 950,
                    totalMb: cmd.sizeMb || 950,
                  });
                  emit({ type: 'ready', initId: cmd.initId, modelId: cmd.modelId || 'stub-qwen-1.5b' });
                }, 180);
              } else if (cmd.type === 'generate') {
                setTimeout(() => {
                  const text = `Lokale WebGPU-Antwort (Stub) für „${cmd.prompt || ''}“ mit geprüften SagaTree-Regelfakten.`;
                  emit({ type: 'token', requestId: cmd.requestId, text });
                  emit({
                    type: 'done',
                    requestId: cmd.requestId,
                    text,
                    modelId: 'stub-qwen-1.5b',
                  });
                }, 60);
              } else if (cmd.type === 'clear-cache') {
                emit({ type: 'cache-cleared' });
              }
            },
            addEventListener(type: string, fn: (ev: { data: unknown }) => void) {
              if (type === 'message') messageListeners.add(fn);
            },
            removeEventListener(type: string, fn: (ev: { data: unknown }) => void) {
              if (type === 'message') messageListeners.delete(fn);
            },
            terminate() {
              messageListeners.clear();
            },
          };
        },
      };
    });

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    await openAibertoChat(page);

    // Open live hardware diagnostics popover.
    await page.locator('[data-aiberto-hardware-trigger]').click();
    await expect(page.locator('[data-aiberto-hardware-popover]')).toBeVisible();
    await expect(
      page.locator('[data-aiberto-hardware-popover] [data-aiberto-hw-tier="scholar"]'),
    ).toHaveAttribute('data-aiberto-hw-status', 'ready');
    await page.keyboard.press('Escape');

    // Switch to Scholar -> explicit consent card appears before any worker download.
    await page.locator('[data-aiberto-tier="scholar"]').click();
    await expect(page.locator('[data-aiberto-tier="scholar"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-aiberto-scholar-consent]')).toBeVisible();
    await expect(page.locator('[data-aiberto-scholar-consent]')).toContainText('950 MB');

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t2-scholar-consent.png` });
    }

    // Confirm download -> progress -> ready.
    await page.locator('[data-aiberto-scholar-confirm]').click();
    await expect(page.locator('[data-aiberto-scholar-ready]')).toBeVisible({ timeout: 10_000 });

    // Ask question -> Scholar badge + grounded hybrid Recharts widget.
    await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
    await page.locator('[data-aiberto-chat-send]').click();

    await expect(page.locator('[data-aiberto-mode-badge="scholar"]').first()).toContainText(
      'Gelehrter · Lokal (WebGPU)',
    );
    await expect(page.locator('[data-aiberto-widget="roll-calculator"]').first()).toBeVisible();
    await expect(
      page.locator('[data-aiberto-chart-container] svg.recharts-surface').first(),
    ).toBeVisible();

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(450);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t2-scholar-hybrid.png` });
    }

    // Clear cache -> returns to consent state.
    await page.locator('[data-aiberto-scholar-clear-cache]').click();
    await expect(page.locator('[data-aiberto-scholar-consent]')).toBeVisible();
  });

  test('potato hardware (navigator.gpu = undefined): honest unsupported notice & fallback to Novice', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
      Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true });
    });

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    await openAibertoChat(page);

    await page.locator('[data-aiberto-tier="scholar"]').click();
    await expect(page.locator('[data-aiberto-tier="scholar"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-aiberto-scholar-unsupported]')).toBeVisible();
    await expect(page.locator('[data-aiberto-scholar-unsupported]')).toContainText('WebGPU');

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t2-potato-unsupported.png` });
    }

    // 1-click fallback to Novice.
    await page.locator('[data-aiberto-scholar-fallback-novice]').click();
    await expect(page.locator('[data-aiberto-tier="novice"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('AI settings mounts live hardware diagnostics card', async ({ page }) => {
    test.setTimeout(90_000);
    await ensureLoggedIn(page);
    await page.goto('/settings/ai');
    await expect(page.locator('[data-aiberto-settings-hardware-card]')).toBeVisible({
      timeout: 20_000,
    });
  });
});
