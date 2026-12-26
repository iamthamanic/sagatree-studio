/**
 * Aiberto live streaming E2E — verifies ChatGPT-style streaming & Stop button across ALL 3 tiers:
 * Novice (chunk stream), Scholar (WebLLM worker stub + selective RAG), and Sage (SSE stream).
 * Location: e2e/aiberto-live-streaming.spec.ts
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

test.describe('Aiberto live streaming across all 3 tiers', () => {
  test.use({ locale: 'de-DE' });

  test('Novice streams chunks cleanly and completes with cursor cleared', async ({ page }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'de');
    });

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    await openAibertoChat(page);

    await page.locator('[data-aiberto-tier="novice"]').click();
    await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
    await page.locator('[data-aiberto-chat-send]').click();

    await expect(page.locator('[data-aiberto-chat-role="assistant"]').first()).toBeVisible();
    // Wait for stream completion & widget reveal
    await expect(page.locator('[data-aiberto-widget="roll-calculator"]').first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('[data-aiberto-streaming-cursor]')).toHaveCount(0);
    await expect(page.locator('[data-aiberto-mode-badge="novice"]').first()).toBeVisible();
  });

  test('Scholar streams tokens, skips RAG on casual chat, attaches RAG on rules, and Stop aborts cleanly', async ({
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
          const aborted = new Set<string>();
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
              prompt?: string;
              ruleFacts?: string;
            }) {
              if (cmd.type === 'init') {
                setTimeout(() => {
                  emit({
                    type: 'progress',
                    initId: cmd.initId,
                    percent: 50,
                    phase: 'downloading',
                    loadedMb: 475,
                    totalMb: cmd.sizeMb || 950,
                    detailText: 'Fetching param cache: 475MB / 950MB',
                  });
                }, 40);
                setTimeout(() => {
                  emit({
                    type: 'ready',
                    initId: cmd.initId,
                    modelId: cmd.modelId || 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
                  });
                }, 120);
              } else if (cmd.type === 'abort' && cmd.requestId) {
                aborted.add(cmd.requestId);
                emit({
                  type: 'error',
                  requestId: cmd.requestId,
                  code: 'ABORTED',
                  message: 'Antwort gestoppt.',
                });
              } else if (cmd.type === 'generate' && cmd.requestId) {
                const reqId = cmd.requestId;
                const p = (cmd.prompt || '').trim().toLowerCase();
                if (p === 'stop-test') {
                  const words = Array.from({ length: 40 }, (_, i) => `Token${i + 1} `);
                  let i = 0;
                  const step = () => {
                    if (aborted.has(reqId)) return;
                    if (i >= words.length) {
                      emit({
                        type: 'done',
                        requestId: reqId,
                        text: words.join(''),
                        modelId: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
                      });
                      return;
                    }
                    emit({ type: 'token', requestId: reqId, text: words[i] });
                    i += 1;
                    setTimeout(step, 80);
                  };
                  setTimeout(step, 20);
                  return;
                }
                const hasRag = Boolean(cmd.ruleFacts && cmd.ruleFacts.trim().length > 0);
                const reply = hasRag
                  ? 'Für Schleichen würfelst du W20 plus deinen Geschicklichkeits- und Rangbonus.'
                  : 'Hey! Alles startklar — was hecken wir heute für deine Runde aus?';
                const parts = reply.match(/\S+\s*/g) || [reply];
                parts.forEach((part, idx) => {
                  setTimeout(() => {
                    if (aborted.has(reqId)) return;
                    emit({ type: 'token', requestId: reqId, text: part });
                    if (idx === parts.length - 1) {
                      emit({
                        type: 'done',
                        requestId: reqId,
                        text: reply,
                        modelId: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
                      });
                    }
                  }, 30 * (idx + 1));
                });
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
    await page.locator('[data-aiberto-scholar-confirm]').click();
    await expect(page.locator('[data-aiberto-scholar-ready]')).toBeVisible({ timeout: 10_000 });

    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-webllm-scholar-ready.png` });
    }

    // 1. Casual greeting -> natural chat, ZERO rule widgets/citations
    await page.locator('[data-aiberto-chat-input]').fill('hallo');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-chat-role="assistant"]').first()).toContainText(
      'was hecken wir heute',
      { timeout: 10_000 },
    );
    await expect(page.locator('[data-aiberto-widget]')).toHaveCount(0);
    await expect(page.locator('[data-aiberto-citations]')).toHaveCount(0);

    // 2. Rules question -> live tokens + verified roll calculator widget
    await page.locator('[data-aiberto-chat-input]').fill('Wie würfle ich auf Schleichen?');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-widget="roll-calculator"]').first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.locator('[data-aiberto-streaming-cursor]')).toHaveCount(0);

    // 3. Stop button mid-stream preserves partial text
    await page.locator('[data-aiberto-chat-input]').fill('stop-test');
    await page.locator('[data-aiberto-chat-send]').click();
    await expect(page.locator('[data-aiberto-chat-stop]')).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('[data-aiberto-streaming-cursor]')).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('[data-aiberto-chat-role="assistant"]').nth(2)).toContainText(
      'Token1',
      { timeout: 5_000 },
    );
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/aib-webllm-streaming-de.png` });
    }
    await page.locator('[data-aiberto-chat-stop]').click();
    await expect(page.locator('[data-aiberto-streaming-cursor]')).toHaveCount(0, {
      timeout: 5_000,
    });
    await expect(page.locator('[data-aiberto-chat-role="assistant"]').nth(2)).toContainText('Token1');
    await expect(page.locator('[data-aiberto-chat-role="assistant"]').nth(2)).not.toContainText(
      'Token40',
    );
  });

  test('Sage streams SSE tokens live', async ({ page }) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('sagatree-locale', 'en');
    });
    await page.route('**/api/v1/ai/aiberto-ask/stream', async (route) => {
      const sse = [
        `event: meta\ndata: ${JSON.stringify({ provider: 'MockLLM', model: 'sage-test' })}\n\n`,
        `event: token\ndata: ${JSON.stringify({ text: 'A tavern ' })}\n\n`,
        `event: token\ndata: ${JSON.stringify({ text: 'at dusk.' })}\n\n`,
        `event: final\ndata: ${JSON.stringify({
          status: 'ok',
          answer: 'A tavern at dusk.',
          citations: [],
          indexRevision: 'v1',
          retrievedSectionIds: [],
          provider: 'MockLLM',
          model: 'sage-test',
        })}\n\n`,
      ].join('');
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream; charset=utf-8',
        body: sse,
      });
    });

    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    await openAibertoChat(page);

    await page.locator('[data-aiberto-tier="sage"]').click();
    await page.locator('[data-aiberto-chat-input]').fill('Describe a tavern');
    await page.locator('[data-aiberto-chat-send]').click();

    await expect(page.locator('[data-aiberto-chat-role="assistant"]').first()).toContainText(
      'A tavern at dusk.',
      { timeout: 10_000 },
    );
    await expect(page.locator('[data-aiberto-streaming-cursor]')).toHaveCount(0);
  });
});
