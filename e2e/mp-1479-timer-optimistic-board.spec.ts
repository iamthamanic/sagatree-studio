/**
 * mp-1479-timer-optimistic-board — Real-host multi-client Playwright E2E for #1479.
 * Location: e2e/mp-1479-timer-optimistic-board.spec.ts
 *
 * Verifies:
 * 1) Server-synced turn timer across GM, Player 1, and Spectator (start -> pause -> reload reconnect -> reset)
 * 2) Optimistic non-blocking 2D token movement (`data-board-token-pending="true"` BEFORE server responds)
 * 3) Deterministic rollback + error feedback on `STALE_REVISION` (HTTP 409)
 * 4) Glide animation runs by default and is skipped under `prefers-reduced-motion: reduce`
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import {
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const SHOT_DIR = process.env.MP1479_SHOT_DIR || '';

test.describe('#1479 Synced Turn Timer, Optimistic Token Move & Glide Animation', () => {
  test('GM/Player/Spectator timer sync + reconnect, optimistic move/rollback, reduced-motion glide', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';
    if (SHOT_DIR) mkdirSync(SHOT_DIR, { recursive: true });

    const fixture = await seedPlaytableSession(origin, 'mp1479');
    const gmClient = await openSignedInContext(browser, origin, fixture.gm);
    const p1Client = await openSignedInContext(browser, origin, fixture.player1);
    const spClient = await openSignedInContext(browser, origin, fixture.spectator);

    try {
      const gmUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/gamemaster`;
      const p1Url = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player/${fixture.pc1.publicId}`;
      const spUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/viewer`;

      await Promise.all([
        gmClient.page.goto(gmUrl),
        p1Client.page.goto(p1Url),
        spClient.page.goto(spUrl),
      ]);

      await expect(gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc1.id}"]`)).toBeVisible({ timeout: 30_000 });
      await expect(gmClient.page.locator('[data-gm-stage-override="board-2d"]')).toBeVisible({ timeout: 30_000 });

      // ── 1) Server-synced turn timer across GM, Player 1, Spectator + reload reconnect ──
      await gmClient.page.locator('[data-gm-nav-tab="impro"]').click();
      const toolbox = gmClient.page.locator('[data-gm-quick-impro-toolbox="tool-02"]');
      await expect(toolbox).toBeVisible({ timeout: 15_000 });
      await toolbox.locator('[data-impro-section="timer"]').click();
      await expect(toolbox.locator('[data-impro-timer-display]')).toContainText('60s');

      await toolbox.locator('[data-impro-timer-toggle]').click();

      const gmPill = gmClient.page.locator('[data-session-turn-timer="v1"]');
      const p1Pill = p1Client.page.locator('[data-session-turn-timer="v1"]');
      const spPill = spClient.page.locator('[data-session-turn-timer="v1"]');

      for (const pill of [gmPill, p1Pill, spPill]) {
        await expect(pill).toHaveAttribute('data-timer-status', 'running', { timeout: 10_000 });
      }
      const gmSec = Number(await gmPill.getAttribute('data-timer-seconds'));
      const p1Sec = Number(await p1Pill.getAttribute('data-timer-seconds'));
      const spSec = Number(await spPill.getAttribute('data-timer-seconds'));
      expect(Math.abs(gmSec - p1Sec), `GM=${gmSec} vs P1=${p1Sec}`).toBeLessThanOrEqual(2);
      expect(Math.abs(gmSec - spSec), `GM=${gmSec} vs SP=${spSec}`).toBeLessThanOrEqual(2);

      // Pause & verify Player reload (reconnect) preserves paused countdown
      await toolbox.locator('[data-impro-timer-toggle]').click();
      for (const pill of [gmPill, p1Pill, spPill]) {
        await expect(pill).toHaveAttribute('data-timer-status', 'paused', { timeout: 10_000 });
      }
      const pausedSec = Number(await gmPill.getAttribute('data-timer-seconds'));
      await p1Client.page.reload();
      await expect(p1Pill).toHaveAttribute('data-timer-status', 'paused', { timeout: 20_000 });
      const reloadedSec = Number(await p1Pill.getAttribute('data-timer-seconds'));
      expect(Math.abs(reloadedSec - pausedSec)).toBeLessThanOrEqual(1);

      if (SHOT_DIR) {
        await gmClient.page.screenshot({ path: join(SHOT_DIR, 'gm-timer-paused.png') });
        await p1Client.page.screenshot({ path: join(SHOT_DIR, 'p1-timer-reloaded.png') });
      }

      // Reset timer back to 60s idle
      await toolbox.locator('[data-impro-timer-reset]').click();
      for (const pill of [gmPill, p1Pill, spPill]) {
        await expect(pill).toHaveAttribute('data-timer-status', 'idle', { timeout: 10_000 });
        await expect(pill).toHaveAttribute('data-timer-seconds', '60');
      }

      // ── 2) Enable 2D board and test optimistic non-blocking move ──
      await gmClient.page.locator('[data-gm-stage-override="board-2d"]').click();
      for (const client of [gmClient, p1Client, spClient]) {
        await expect(client.page.locator('[data-playtable-board-2d="v1"]')).toBeVisible({ timeout: 15_000 });
      }

      const tokenId = `pc-${fixture.pc1.id}`;
      const p1Token = p1Client.page.locator(`[data-board-token="${tokenId}"]`);
      await expect(p1Token).toBeVisible({ timeout: 10_000 });
      await p1Token.click();

      // Delay Player 1's move POST to observe pending optimistic state before server responds
      let releaseMove!: () => void;
      const moveGate = new Promise<void>((resolve) => {
        releaseMove = resolve;
      });
      await p1Client.page.route('**/api/v1/sessions/*/runtime/commands', async (route) => {
        const body = route.request().postDataJSON() as { payload?: { boardAction?: string } } | null;
        if (body?.payload?.boardAction === 'moveToken') {
          await moveGate;
        }
        await route.continue();
      });

      await p1Client.page.locator('[data-board-cell="4,3"]').click();
      await expect(p1Token).toHaveAttribute('data-board-token-pos', '4,3', { timeout: 3_000 });
      await expect(p1Token).toHaveAttribute('data-board-token-pending', 'true');
      await expect(p1Token).toBeEnabled();

      if (SHOT_DIR) {
        await p1Client.page.screenshot({ path: join(SHOT_DIR, 'p1-token-optimistic-pending.png') });
      }

      releaseMove();
      await expect(p1Token).toHaveAttribute('data-board-token-pending', 'false', { timeout: 10_000 });
      await expect(gmClient.page.locator(`[data-board-token="${tokenId}"]`)).toHaveAttribute('data-board-token-pos', '4,3', { timeout: 10_000 });
      await expect(spClient.page.locator(`[data-board-token="${tokenId}"]`)).toHaveAttribute('data-board-token-pos', '4,3', { timeout: 10_000 });
      await p1Client.page.unroute('**/api/v1/sessions/*/runtime/commands');

      // ── 3) Deterministic rollback on STALE_REVISION (HTTP 409) ──
      await p1Client.page.route('**/api/v1/sessions/*/runtime/commands', async (route) => {
        const body = route.request().postDataJSON() as { payload?: { boardAction?: string } } | null;
        if (body?.payload?.boardAction === 'moveToken') {
          await new Promise((r) => setTimeout(r, 150));
          await route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'STALE_REVISION' }),
          });
          return;
        }
        await route.continue();
      });

      await p1Client.page.locator('[data-board-cell="5,4"]').click();
      await expect(p1Token).toHaveAttribute('data-board-token-pos', '5,4', { timeout: 3_000 });
      // After 409 rollback -> reverts cleanly to authoritative 4,3 with error feedback
      await expect(p1Token).toHaveAttribute('data-board-token-pos', '4,3', { timeout: 10_000 });
      await expect(p1Token).toHaveAttribute('data-board-token-pending', 'false');
      await expect(p1Client.page.locator('[data-board-error="true"]')).toBeVisible({ timeout: 5_000 });
      await expect(p1Client.page.locator('[data-board-error="true"]')).toHaveAttribute(
        'data-board-rollback-reason',
        'stale_revision',
      );
      if (SHOT_DIR) {
        await p1Client.page.screenshot({ path: join(SHOT_DIR, 'p1-token-rollback-stale.png') });
      }
      await p1Client.page.unroute('**/api/v1/sessions/*/runtime/commands');

      // ── 4) Glide animation runs by default and skips under prefers-reduced-motion: reduce ──
      await p1Client.page.evaluate(() => {
        const win = window as unknown as { __mp1479AnimateCalls?: number; __mp1479OrigAnimate?: typeof Element.prototype.animate };
        win.__mp1479AnimateCalls = 0;
        if (!win.__mp1479OrigAnimate) {
          win.__mp1479OrigAnimate = Element.prototype.animate;
          Element.prototype.animate = function (...args) {
            if (this instanceof HTMLElement && this.hasAttribute('data-board-token')) {
              win.__mp1479AnimateCalls = (win.__mp1479AnimateCalls ?? 0) + 1;
            }
            return win.__mp1479OrigAnimate!.apply(this, args);
          };
        }
      });

      await p1Client.page.locator('[data-board-cell="2,2"]').click();
      await expect(p1Token).toHaveAttribute('data-board-token-pos', '2,2', { timeout: 5_000 });
      const defaultAnimCalls = await p1Client.page.evaluate(
        () => (window as unknown as { __mp1479AnimateCalls?: number }).__mp1479AnimateCalls ?? 0,
      );
      expect(defaultAnimCalls, 'Token glide animation must invoke Element.animate by default').toBeGreaterThan(0);

      await p1Client.page.evaluate(() => {
        (window as unknown as { __mp1479AnimateCalls?: number }).__mp1479AnimateCalls = 0;
      });
      await p1Client.page.emulateMedia({ reducedMotion: 'reduce' });
      await p1Client.page.locator('[data-board-cell="1,1"]').click();
      await expect(p1Token).toHaveAttribute('data-board-token-pos', '1,1', { timeout: 5_000 });
      const reducedAnimCalls = await p1Client.page.evaluate(
        () => (window as unknown as { __mp1479AnimateCalls?: number }).__mp1479AnimateCalls ?? 0,
      );
      expect(reducedAnimCalls, 'Token glide animation must NOT invoke Element.animate when reducedMotion=reduce').toBe(0);
      await expect(p1Token).toHaveAttribute('data-board-token-animating', 'false');
    } finally {
      await Promise.all([
        gmClient.context.close(),
        p1Client.context.close(),
        spClient.context.close(),
      ]);
    }
  });
});
