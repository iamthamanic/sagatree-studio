/**
 * AIB-T3 Final E2E — All 3 Aiberto tiers (Novice, Scholar stub, Sage mocked SSE),
 * dynamic `ui.render_widget` Recharts chart + comparison table, Smart-Fallback,
 * potato hardware (`navigator.gpu = undefined`), live de ↔ en switch, and upgrade CTA.
 * Location: e2e/aiberto-tiers-e2e.spec.ts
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

test.describe('AIB-T3 full 3-tier E2E acceptance', () => {
  test.use({ locale: 'de-DE' });

  test('Novice + upgrade CTA + Sage mocked SSE (Gold badge, dynamic Recharts chart & comparison) + Smart-Fallback', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    let mockMode: 'ok' | 'unavailable' = 'ok';
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
    });

    await page.route('**/api/v1/ai/aiberto-ask/stream', async (route) => {
      if (mockMode === 'unavailable') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'not-configured',
            code: 'NOT_CONFIGURED',
            message: 'Kein Provider konfiguriert.',
          }),
        });
        return;
      }

      const widgetChart = JSON.stringify({
        tool: 'ui.render_widget',
        widget: {
          type: 'chart',
          chartType: 'line',
          title: 'Schadenskurve (Weiser)',
          xKey: 'round',
          series: [{ dataKey: 'dmg', label: 'Schaden', colorToken: 'gold' }],
          data: [
            { round: 'R1', dmg: 10 },
            { round: 'R2', dmg: 18 },
            { round: 'R3', dmg: 24 },
          ],
        },
      });
      const widgetComparison = JSON.stringify({
        type: 'comparison',
        title: 'Waffenvergleich',
        columns: ['Kurzschwert', 'Langschwert'],
        rows: [
          { label: 'Schaden', values: ['1W6', '1W8'] },
          { label: 'Gewicht', values: ['1', '2'] },
        ],
      });
      const fullAnswer =
        `Hier ist dein Encounter-Vergleich [cite:stc-5-8-4].\n\n` +
        `\`\`\`aiberto-widget\n${widgetChart}\n\`\`\`\n\n` +
        `\`\`\`aiberto-widget\n${widgetComparison}\n\`\`\``;

      const body =
        [
          `event: meta\ndata: ${JSON.stringify({ provider: 'ollama', model: 'qwen2.5:7b' })}`,
          `event: token\ndata: ${JSON.stringify({ text: 'Hier ist dein Encounter-Vergleich.' })}`,
          `event: final\ndata: ${JSON.stringify({
            status: 'ok',
            answer: fullAnswer,
            citations: [{ sectionId: 'stc-5-8-4', title: 'Heimlichkeit', number: '5.8.4' }],
            indexRevision: 'mock',
            retrievedSectionIds: ['stc-5-8-4'],
            provider: 'ollama',
            model: 'qwen2.5:7b',
          })}`,
        ].join('\n\n') + '\n\n';

      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body,
      });
    });

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    await openAibertoChat(page);

    // 1) Novice works offline with roll calculator + upgrade CTA on story prompt.
    await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-mode-badge="novice"]').first()).toBeVisible();
    await expect(page.locator('[data-aiberto-widget="roll-calculator"]').first()).toBeVisible();

    await page.locator('[data-aiberto-chat-input]').fill('Schreibe eine lange Abenteuergeschichte');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-widget="upgrade-card"]').first()).toBeVisible();
    await page.locator('[data-aiberto-upgrade-cta="sage"]').first().click();
    await expect(page.locator('[data-aiberto-tier="sage"]')).toHaveAttribute('aria-pressed', 'true');

    // 2) Sage returns Gold badge + dynamic Recharts line chart + comparison table.
    await page.locator('[data-aiberto-chat-input]').fill('Vergleiche Kurzschwert und Langschwert');
    await page.locator('[data-aiberto-chat-send]').click();

    await expect(page.locator('[data-aiberto-mode-badge="sage"]').first()).toContainText(
      'Weiser · ollama · qwen2.5:7b',
      { timeout: 10_000 },
    );
    await expect(page.locator('[data-aiberto-widget="comparison"]').first()).toBeVisible();
    await expect(
      page.locator('[data-aiberto-chart-container] svg.recharts-surface').last(),
    ).toBeVisible();

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t3-sage-dynamic-widgets.png` });
    }

    // 3) Smart-Fallback when Sage provider becomes unavailable.
    mockMode = 'unavailable';
    await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-mode-badge="novice-fallback"]').first()).toContainText(
      'Novize · Fallback',
      { timeout: 10_000 },
    );

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t3-sage-smart-fallback.png` });
    }
  });

  test('Scholar stub via central orchestrator: consent, Hybrid-RAG reply & Recharts widget', async ({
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
            postMessage(cmd: {
              type: string;
              initId?: string;
              modelId?: string;
              sizeMb?: number;
              requestId?: string;
            }) {
              if (cmd.type === 'init') {
                setTimeout(() => {
                  emit({
                    type: 'progress',
                    initId: cmd.initId,
                    percent: 100,
                    phase: 'compiling',
                    loadedMb: cmd.sizeMb || 950,
                    totalMb: cmd.sizeMb || 950,
                  });
                  emit({
                    type: 'ready',
                    initId: cmd.initId,
                    modelId: cmd.modelId || 'stub-qwen-1.5b',
                  });
                }, 80);
              } else if (cmd.type === 'generate') {
                setTimeout(() => {
                  const text = 'Gelehrter-Stubantwort mit verifizierten SagaTree-Regeln.';
                  emit({ type: 'token', requestId: cmd.requestId, text });
                  emit({
                    type: 'done',
                    requestId: cmd.requestId,
                    text,
                    modelId: 'stub-qwen-1.5b',
                  });
                }, 40);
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

    await page.locator('[data-aiberto-tier="scholar"]').click();
    await expect(page.locator('[data-aiberto-scholar-consent]')).toBeVisible();
    await page.locator('[data-aiberto-scholar-confirm]').click();
    await expect(page.locator('[data-aiberto-scholar-ready]')).toBeVisible({ timeout: 10_000 });

    await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-mode-badge="scholar"]').first()).toContainText(
      'Gelehrter · Lokal (WebGPU)',
    );
    await expect(
      page.locator('[data-aiberto-chart-container] svg.recharts-surface').first(),
    ).toBeVisible();
  });

  test('live de <-> en switch via settings + potato hardware (navigator.gpu = undefined)', async ({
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

    // Switch live de -> en in language settings.
    await page.goto('/settings/language');
    await expect(page.locator('[data-settings-language-option="en"]')).toBeVisible({
      timeout: 20_000,
    });
    await page.locator('[data-settings-language-option="en"]').click();
    await expect(page.locator('[data-settings-language-option="en"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Open Aiberto and verify English labels + honest unsupported potato hardware card.
    await openAibertoChat(page);
    await expect(page.locator('[data-aiberto-tier="novice"]')).toContainText('Novice');
    await expect(page.locator('[data-aiberto-tier="scholar"]')).toContainText('Scholar');
    await expect(page.locator('[data-aiberto-tier="sage"]')).toContainText('Sage');

    await page.locator('[data-aiberto-tier="scholar"]').click();
    await expect(page.locator('[data-aiberto-scholar-unsupported]')).toBeVisible();
    await expect(page.locator('[data-aiberto-scholar-unsupported]')).toContainText('WebGPU');

    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-t3-en-potato.png` });
    }
  });
});
