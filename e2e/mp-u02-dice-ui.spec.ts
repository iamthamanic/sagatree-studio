/**
 * mp-u02-dice-ui — Real-host multi-client Playwright E2E for #1361 ([MP-U02]).
 * Location: e2e/mp-u02-dice-ui.spec.ts
 *
 * Verifies:
 * - Zero horizontal overflow on page & right rail at Desktop viewport
 * - Single authoritative GroupCheckBanner per player (no duplicate mounts)
 * - GM requests group check with secret SG (hidden in Player/Spectator DOM & raw HTTP snapshot)
 * - Player 1 answers via GroupCheckBanner; Player 2 uses 1-click skill tile
 * - Live SSE rollFeed updates across GM, Player 1, Player 2, and Spectator without reload
 * - DiceConsole quickbar roll (d20) + damage follow-up ("Schaden nachwürfeln")
 * - Direct negative AuthZ: Player cannot send gmOnly:true or promptGroupCheck (HTTP 403)
 * - GM secret roll ("Verdeckter Wurf") reveals values ONLY in GM DOM, while Player 1,
 *   Player 2 & Spectator see strictly "Verdeckter Wurf der Spielleitung" with zero leaked values
 * - Touch target height & width >= 44px on primary dice controls
 */
import { test, expect } from '@playwright/test';
import {
  hostJson,
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

test.describe('MP-U02 (#1361) Dice UI, Group Check & Live RollFeed', () => {
  test('multi-client real-host flow: group check, live feed, secret GM roll, touch targets, overflow', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';

    const fixture = await seedPlaytableSession(origin, 'mpu02');
    const gmClient = await openSignedInContext(browser, origin, fixture.gm);
    const p1Client = await openSignedInContext(browser, origin, fixture.player1);
    const p2Client = await openSignedInContext(browser, origin, fixture.player2);
    const spClient = await openSignedInContext(browser, origin, fixture.spectator);

    try {
      const gmUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/gamemaster`;
      const p1Url = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player/${fixture.pc1.publicId}`;
      const p2Url = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player/${fixture.pc2.publicId}`;
      const spUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/viewer`;

      await Promise.all([
        gmClient.page.goto(gmUrl),
        p1Client.page.goto(p1Url),
        p2Client.page.goto(p2Url),
        spClient.page.goto(spUrl),
      ]);

      await expect(gmClient.page.locator('[data-gm-topbar-group-check="true"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(p1Client.page.locator('[data-dice-console="v1"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(p2Client.page.locator('[data-dice-console="v1"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(spClient.page.locator('[data-viewer-roll-feed="v1"]')).toBeVisible({
        timeout: 30_000,
      });

      // Wait until Player 1 sees active/connected status (not loading/waiting)
      await expect(p1Client.page.locator('[data-quick-die="d20"]')).toBeEnabled({
        timeout: 15_000,
      });

      // Touch targets >= 44px on primary dice controls
      for (const selector of [
        '[data-quick-die="d20"]',
        '[data-dice-formula-submit="true"]',
        '[data-dice-mode="advantage"]',
      ]) {
        const box = await p1Client.page.locator(selector).first().boundingBox();
        expect(box, `Missing bounding box for ${selector}`).not.toBeNull();
        expect(box!.height, `${selector} height must be >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `${selector} width must be >= 44px`).toBeGreaterThanOrEqual(44);
      }

      // Container-width overflow guard (AU-CONTENT-WIDTH)
      for (const [label, page] of [
        ['gm', gmClient.page],
        ['p1', p1Client.page],
      ] as const) {
        const overflow = await page.evaluate(() => {
          const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
          const rightRail = document.querySelector('[data-slot="adaptive-live-stage-right"]');
          const railOverflow = rightRail ? rightRail.scrollWidth > rightRail.clientWidth + 2 : false;
          return {
            docOverflow,
            docScroll: document.documentElement.scrollWidth,
            docClient: document.documentElement.clientWidth,
            railOverflow,
            railScroll: rightRail?.scrollWidth ?? 0,
            railClient: rightRail?.clientWidth ?? 0,
          };
        });
        expect(overflow.docOverflow, `${label} document overflow: ${JSON.stringify(overflow)}`).toBe(false);
        expect(overflow.railOverflow, `${label} rightRail overflow: ${JSON.stringify(overflow)}`).toBe(false);
      }

      // 1) GM requests a group check with secret SG = 19
      const secretNote = 'Ueber die Bruecke sprinten';
      await gmClient.page.locator('[data-gm-topbar-group-check="true"]').click();
      const drawer = gmClient.page.locator('[data-gm-topbar-dice-drawer="group-check"]');
      await expect(drawer).toBeVisible();
      await expect(gmClient.page.locator('[data-gm-group-check-card="v1"]')).toHaveCount(1);
      await drawer.locator('[data-gm-group-check-target="true"]').fill('19');
      await drawer.locator('[data-gm-group-check-note="true"]').fill(secretNote);
      await drawer.locator('[data-gm-group-check-submit="true"]').click();

      // Exact SINGLE GroupCheckBanner per player WITHOUT SG 19
      const p1Banner = p1Client.page.locator('[data-group-check-banner="v1"]');
      const p2Banner = p2Client.page.locator('[data-group-check-banner="v1"]');
      await expect(p1Banner).toHaveCount(1, { timeout: 10_000 });
      await expect(p2Banner).toHaveCount(1, { timeout: 10_000 });
      await expect(p1Banner).toContainText(secretNote);
      await expect(p2Banner).toContainText(secretNote);
      expect(await p1Banner.innerText()).not.toMatch(/SG\s*19|\b19\b/);
      expect(await p2Banner.innerText()).not.toMatch(/SG\s*19|\b19\b/);
      expect(await spClient.page.locator('[data-roll-feed="v1"]').innerText()).not.toMatch(/SG\s*19/);

      // GM sees SG 19 in single active group check card
      await expect(gmClient.page.locator('[data-gm-group-check-sg="true"]')).toHaveCount(1);
      await expect(gmClient.page.locator('[data-gm-group-check-sg="true"]')).toContainText('19');

      // Negative AuthZ: player cannot forge gmOnly:true or promptGroupCheck
      const p1Snap = await hostJson<{
        revision?: number;
        gameplay?: {
          shared?: {
            groupCheck?: { target?: number; gmOnlyTarget?: number };
            rollFeed?: Array<{ target?: number; gmOnlyTarget?: number }>;
          };
        };
      }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime`,
        { cookie: fixture.player1.cookie },
      );
      expect(p1Snap.status).toBe(200);
      expect(p1Snap.rawText).not.toContain('gmOnlyTarget');
      expect(p1Snap.json.gameplay?.shared?.groupCheck?.target).toBeUndefined();
      expect(p1Snap.json.gameplay?.shared?.groupCheck?.gmOnlyTarget).toBeUndefined();
      for (const entry of p1Snap.json.gameplay?.shared?.rollFeed ?? []) {
        expect(entry.target).toBeUndefined();
        expect(entry.gmOnlyTarget).toBeUndefined();
      }
      const rev = p1Snap.json.revision ?? 0;
      const forgedSecret = await hostJson(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        {
          method: 'POST',
          cookie: fixture.player1.cookie,
          body: {
            expectedRevision: rev,
            kind: 'roll',
            payload: { intent: 'dice-formula', formula: '1d20', gmOnly: true },
            idempotencyKey: `neg-secret-${Date.now()}`,
          },
        },
      );
      expect(forgedSecret.status).toBe(403);
      const forgedPrompt = await hostJson(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        {
          method: 'POST',
          cookie: fixture.player1.cookie,
          body: {
            expectedRevision: rev,
            kind: 'roll',
            payload: { action: 'promptGroupCheck', skill: 'athletics', target: 10, mode: 'normal' },
            idempotencyKey: `neg-prompt-${Date.now()}`,
          },
        },
      );
      expect(forgedPrompt.status).toBe(403);

      // 2) Player 1 rolls group check via banner; verify live feed across all 4 clients
      const syncStart = Date.now();
      await p1Banner.locator('[data-group-check-roll="true"]').click();
      await expect(p1Banner.locator('[data-group-check-answered="true"]')).toBeVisible({
        timeout: 10_000,
      });

      await Promise.all([
        expect(gmClient.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="check"]').first()).toBeVisible({ timeout: 10_000 }),
        expect(p2Client.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="check"]').first()).toBeVisible({ timeout: 10_000 }),
        expect(spClient.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="check"]').first()).toBeVisible({ timeout: 10_000 }),
      ]);
      const p1SyncMs = Date.now() - syncStart;
      expect(p1SyncMs, `SSE feed sync took ${p1SyncMs}ms`).toBeLessThan(5_000);

      // While group check is still active, unrolled Player 2 & Spectator RollFeed MUST NOT display SG 19
      expect(await p2Client.page.locator('[data-roll-feed="v1"]').innerText()).not.toMatch(/SG\s*19/);
      expect(await spClient.page.locator('[data-roll-feed="v1"]').innerText()).not.toMatch(/SG\s*19/);

      // 3) Player 2 uses 1-click skill tile in Skills dock tab
      await p2Client.page.locator('[data-player-dock-tab="skills"]').click();
      const firstSkillBtn = p2Client.page.locator('[data-quick-skill-roll]').first();
      await expect(firstSkillBtn).toBeVisible({ timeout: 10_000 });
      await firstSkillBtn.click();
      await expect(
        gmClient.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="check"]').nth(1),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        spClient.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="check"]').nth(1),
      ).toBeVisible({ timeout: 10_000 });

      // 4) Player 1 rolls d20 in DiceConsole + damage follow-up
      await p1Client.page.locator('[data-quick-die="d20"]').click();
      await expect(
        p1Client.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="dice"]').first(),
      ).toBeVisible({ timeout: 10_000 });
      await expect(p1Client.page.locator('[data-damage-followup-trigger="true"]')).toBeVisible({
        timeout: 10_000,
      });
      await p1Client.page.locator('[data-damage-followup-trigger="true"]').click();
      await expect(
        gmClient.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="damage"]').first(),
      ).toBeVisible({ timeout: 10_000 });

      // 5) GM performs a SECRET roll (gmOnly: true) with distinctive formula "3d100+47"
      await gmClient.page.locator('[data-gm-topbar-secret-roll="true"]').click();
      const secretDrawer = gmClient.page.locator('[data-gm-topbar-dice-drawer="secret-roll"]');
      await expect(secretDrawer).toBeVisible();
      await expect(gmClient.page.locator('[data-dice-console="v1"]')).toHaveCount(1);
      await secretDrawer.locator('[data-dice-formula-input="true"]').fill('3d100+47');
      await secretDrawer.locator('[data-dice-formula-submit="true"]').click();

      // GM sees full secret entry with formula 3d100+47
      const gmSecretEntry = gmClient.page
        .locator('[data-roll-feed="v1"] [data-roll-secret-gm="true"]')
        .first();
      await expect(gmSecretEntry).toBeVisible({ timeout: 10_000 });
      await expect(gmSecretEntry).toContainText('3d100+47');
      const secretTotal = await gmSecretEntry.locator('[data-roll-total]').getAttribute('data-roll-total');
      expect(secretTotal).toBeTruthy();

      // Player 1, Player 2 & Spectator DOM + raw runtime snapshot omit secret formula & total
      for (const [acct, client] of [
        [fixture.player1, p1Client],
        [fixture.player2, p2Client],
        [fixture.spectator, spClient],
      ] as const) {
        const hint = client.page
          .locator('[data-roll-feed="v1"] [data-secret-roll-hint="true"]')
          .first();
        await expect(hint).toBeVisible({ timeout: 10_000 });
        await expect(hint.locator('[data-roll-total]')).toHaveCount(0);
        const hintText = await hint.innerText();
        expect(hintText).toContain('Verdeckter Wurf der Spielleitung');
        expect(hintText).not.toContain('3d100+47');
        expect(hintText).not.toContain('47');
        if (secretTotal) {
          expect(hintText).not.toContain(secretTotal);
        }
        const feedHtml = await client.page.locator('[data-roll-feed="v1"]').innerHTML();
        expect(feedHtml).not.toContain('3d100+47');
        if (secretTotal) {
          expect(feedHtml).not.toContain(`data-roll-total="${secretTotal}"`);
        }

        const rawSnap = await hostJson(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime`,
          { cookie: acct.cookie },
        );
        expect(rawSnap.status).toBe(200);
        expect(rawSnap.rawText).not.toContain('gmOnlyDetails');
        expect(rawSnap.rawText).not.toContain('gmOnlyTarget');
        expect(rawSnap.rawText).not.toContain('3d100+47');
      }

      // Spectator never mounts DiceConsole or GM controls
      await expect(spClient.page.locator('[data-dice-console="v1"]')).toHaveCount(0);
      await expect(spClient.page.locator('[data-gm-group-check-card="v1"]')).toHaveCount(0);
    } finally {
      await Promise.all([
        gmClient.context.close(),
        p1Client.context.close(),
        p2Client.context.close(),
        spClient.context.close(),
      ]);
    }
  });
});
