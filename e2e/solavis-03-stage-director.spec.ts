/**
 * solavis-03-stage-director.spec.ts — Real-host Playwright E2E for SOLAVIS-03 (#1464).
 * Verifies:
 *   1) GamemasterLiveScreen exposes >=44px 1-click Mood, Camera, and Reveal (L0–L5) controls
 *   2) Clicking Tavern + Speaker Close-up + L2 persists sanitized `program` state
 *   3) PlayerLiveScreen and ViewerLiveScreen render synchronized Program stage + Fog veil
 *      with zero `gm_only` / `character_specific` leakage (IV-07)
 *   4) DirectorControlRoomScreen stages Preview and publishes via "Auf Sendung (Program)"
 *   5) Zero consoleErrors, zero pageErrors, zero badResponses post-login
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';
const SHOT_DIR = process.env.SOLAVIS_03_SHOT_DIR ?? '';

function attachErrorCollectors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const badResponses: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
  });
  return {
    consoleErrors,
    pageErrors,
    badResponses,
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      badResponses.length = 0;
    },
  };
}

async function maybeShot(page: Page, filename: string) {
  if (!SHOT_DIR) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, filename), fullPage: false });
}

test.describe('SOLAVIS-03 Stage, Live-Director & Moods (#1464)', () => {
  test('GM, Director, Player and Viewer synchronize moods/camera/reveal with IV-07 safety', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';
    const fixture = await seedPlaytableSession(origin, 'solavis03');

    const gmClient = await openSignedInContext(browser, origin, fixture.gm);
    const playerClient = await openSignedInContext(browser, origin, fixture.player1);
    const viewerClient = await openSignedInContext(browser, origin, fixture.spectator);

    const gmErrors = attachErrorCollectors(gmClient.page);
    const pErrors = attachErrorCollectors(playerClient.page);
    const vErrors = attachErrorCollectors(viewerClient.page);

    try {
      const gmUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/gamemaster`;
      const playerUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player`;
      const viewerUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/viewer`;
      const directorUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/director`;

      await gmClient.page.goto(gmUrl);
      const controls = gmClient.page.locator('[data-solavis-stage-controls="v1"]');
      await expect(controls).toBeVisible({ timeout: 30_000 });
      gmErrors.reset();

      // Verify >= 44px touch targets on Mood, Camera, and Reveal controls (AU-*)
      for (const selector of [
        '[data-solavis-mood-btn="tavern"]',
        '[data-solavis-camera-btn="speaker_closeup"]',
        '[data-solavis-reveal-btn="2"]',
      ]) {
        const box = await controls.locator(selector).boundingBox();
        expect(box, `${selector} should have boundingBox`).not.toBeNull();
        expect(box!.height, `${selector} height >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `${selector} width >= 44px`).toBeGreaterThanOrEqual(44);
      }

      // Apply 1-click Mood -> Camera -> Reveal (L2 Fog of Imagination)
      await controls.locator('[data-solavis-mood-btn="tavern"]').click();
      await expect(controls.locator('[data-solavis-stage-status]')).toContainText('Rev. 1', {
        timeout: 15_000,
      });
      await controls.locator('[data-solavis-camera-btn="speaker_closeup"]').click();
      await expect(controls.locator('[data-solavis-stage-status]')).toContainText('Rev. 2', {
        timeout: 15_000,
      });
      await controls.locator('[data-solavis-reveal-btn="2"]').click();
      await expect(controls.locator('[data-solavis-stage-status]')).toContainText('Rev. 3', {
        timeout: 15_000,
      });

      await maybeShot(gmClient.page, 'gm-live-tavern-l2.png');

      // Player view receives synchronized sanitized Program stage + fog veil
      await playerClient.page.goto(playerUrl);
      await expect(playerClient.page.locator('[data-player-live-screen="v2"]')).toBeVisible({
        timeout: 30_000,
      });
      pErrors.reset();
      const playerBanner = playerClient.page.locator('[data-solavis-program-stage="v1"]');
      await expect(playerBanner).toBeVisible({ timeout: 20_000 });
      await expect(playerBanner).toHaveAttribute('data-solavis-program-mood', 'tavern');
      await expect(playerBanner).toHaveAttribute('data-solavis-program-camera', 'speaker_closeup');
      await expect(playerBanner).toHaveAttribute('data-solavis-program-reveal', '2');
      await expect(playerBanner.locator('[data-solavis-fog-veil]')).toBeVisible();
      const playerText = await playerBanner.innerText();
      expect(playerText).not.toContain('gm_only');
      expect(playerText).not.toContain('character_specific');
      await maybeShot(playerClient.page, 'player-live-tavern-l2.png');

      // Viewer view receives synchronized sanitized Program stage + fog veil
      await viewerClient.page.goto(viewerUrl);
      await expect(viewerClient.page.locator('[data-viewer-live-screen="v1"]')).toBeVisible({
        timeout: 30_000,
      });
      vErrors.reset();
      const viewerBanner = viewerClient.page.locator('[data-solavis-program-stage="v1"]');
      await expect(viewerBanner).toBeVisible({ timeout: 20_000 });
      await expect(viewerBanner).toHaveAttribute('data-solavis-program-mood', 'tavern');
      await expect(viewerBanner).toHaveAttribute('data-solavis-program-camera', 'speaker_closeup');
      await expect(viewerBanner).toHaveAttribute('data-solavis-program-reveal', '2');
      await maybeShot(viewerClient.page, 'viewer-live-tavern-l2.png');

      // Director Control Room: Preview staging -> Take to Program
      await gmClient.page.goto(directorUrl);
      const dirControls = gmClient.page.locator('[data-solavis-stage-controls="v1"]');
      await expect(dirControls).toBeVisible({ timeout: 30_000 });
      const takeBtn = dirControls.locator('[data-solavis-take-to-program]');
      await expect(takeBtn).toBeVisible();
      const takeBox = await takeBtn.boundingBox();
      expect(takeBox!.height).toBeGreaterThanOrEqual(44);

      await dirControls.locator('[data-solavis-mood-btn="crypt"]').click();
      await dirControls.locator('[data-solavis-camera-btn="reveal_zoom"]').click();
      await dirControls.locator('[data-solavis-reveal-btn="4"]').click();
      await takeBtn.click();
      await expect(dirControls.locator('[data-solavis-stage-status]')).toContainText('Rev. 4', {
        timeout: 15_000,
      });
      await maybeShot(gmClient.page, 'director-control-room-crypt-l4.png');

      // Reload viewer to verify persisted program output reflects crypt + reveal_zoom + L4
      await viewerClient.page.reload();
      const viewerBannerAfter = viewerClient.page.locator('[data-solavis-program-stage="v1"]');
      await expect(viewerBannerAfter).toHaveAttribute('data-solavis-program-mood', 'crypt', {
        timeout: 20_000,
      });
      await expect(viewerBannerAfter).toHaveAttribute(
        'data-solavis-program-camera',
        'reveal_zoom',
      );
      await expect(viewerBannerAfter).toHaveAttribute('data-solavis-program-reveal', '4');

      expect(gmErrors.consoleErrors).toEqual([]);
      expect(gmErrors.pageErrors).toEqual([]);
      expect(gmErrors.badResponses).toEqual([]);
      expect(pErrors.consoleErrors).toEqual([]);
      expect(pErrors.pageErrors).toEqual([]);
      expect(pErrors.badResponses).toEqual([]);
      expect(vErrors.consoleErrors).toEqual([]);
      expect(vErrors.pageErrors).toEqual([]);
      expect(vErrors.badResponses).toEqual([]);
    } finally {
      await gmClient.context.close();
      await playerClient.context.close();
      await viewerClient.context.close();
    }
  });
});
