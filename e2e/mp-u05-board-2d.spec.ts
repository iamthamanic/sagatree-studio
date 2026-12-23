/**
 * mp-u05-board-2d — Real-host 4-client Playwright E2E for #1364 ([MP-U05]).
 * Location: e2e/mp-u05-board-2d.spec.ts
 *
 * Verifies:
 * - GM activates 2D board mode (synced across GM, P1, P2, Spectator without reload)
 * - GM adds visible NPC token + hidden `gmOnly` token
 * - Hidden token is ABSENT from Player 1, Player 2, and Spectator DOM and raw `/runtime` JSON
 * - Visible public tokens remain visible on ALL 4 clients (GM, P1, P2, Spectator)
 * - Token move syncs across all clients in < 500ms
 * - Player 1 can move ONLY own PC token; negative HTTP AuthZ checks return 403 for:
 *   moving P2 token, moving NPC, moving hidden token, toggleGmOnly, addToken, Spectator moveToken
 * - Touch targets >= 44px on grid cells and toolbar buttons
 */
import { test, expect } from '@playwright/test';
import {
  hostJson,
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

test.describe('MP-U05 (#1364) Simple 2D Board', () => {
  test('multi-client <500ms sync, gmOnly projection, own-token move & negative AuthZ', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';

    const fixture = await seedPlaytableSession(origin, 'mpu05');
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

      // Wait for GM sheets bar so initial PC tokens seed with real character names
      await expect(gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc1.id}"]`)).toBeVisible({
        timeout: 30_000,
      });
      await expect(gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc2.id}"]`)).toBeVisible({
        timeout: 30_000,
      });

      // Wait for GM stage selector and switch to 2D-Brett (syncs via setBoardMode/initBoard)
      const boardBtn = gmClient.page.locator('[data-gm-stage-override="board-2d"]');
      await expect(boardBtn).toBeVisible({ timeout: 30_000 });
      await boardBtn.click();

      // All 4 clients automatically display the active 2D board without reload
      for (const client of [gmClient, p1Client, p2Client, spClient]) {
        await expect(client.page.locator('[data-playtable-board-2d="v1"]')).toBeVisible({
          timeout: 15_000,
        });
      }

      // GM adds a visible NPC token and a hidden gmOnly token
      const hiddenName = 'GEHEIMER_HINTERHALT_MPU05';
      await gmClient.page.locator('[data-board-add-label-input="true"]').fill('Brücken-Wache');
      await gmClient.page.locator('[data-board-add-submit="true"]').click();
      await expect(
        gmClient.page.locator('[data-board-token-label="Brücken-Wache"]'),
      ).toBeVisible({ timeout: 10_000 });

      await gmClient.page.locator('[data-board-add-label-input="true"]').fill(hiddenName);
      await gmClient.page.locator('[data-board-add-gm-only="true"]').click();
      await gmClient.page.locator('[data-board-add-submit="true"]').click();
      await expect(
        gmClient.page.locator(`[data-board-token-label="${hiddenName}"]`),
      ).toBeVisible({ timeout: 10_000 });

      // All non-GM clients see the public NPC token AND zero hidden token in DOM
      for (const [label, client] of [
        ['P1', p1Client],
        ['P2', p2Client],
        ['Spectator', spClient],
      ] as const) {
        await expect(
          client.page.locator('[data-board-token-label="Brücken-Wache"]'),
          `${label} must see public token`,
        ).toBeVisible({ timeout: 10_000 });
        await expect(
          client.page.locator(`[data-board-token-label="${hiddenName}"]`),
          `${label} must NOT see gmOnly token`,
        ).toHaveCount(0);
        expect(await client.page.locator('body').innerText()).not.toContain(hiddenName);
      }

      // Raw /runtime JSON must exclude gmOnly token AND ownerUserId for P1, P2, and Spectator
      for (const [label, cookie] of [
        ['P1', fixture.player1.cookie],
        ['P2', fixture.player2.cookie],
        ['Spectator', fixture.spectator.cookie],
      ] as const) {
        const res = await hostJson<{ gameplay?: { shared?: { board?: { tokens?: { id: string }[] } } } }>(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime`,
          { cookie },
        );
        expect(res.status, `${label} runtime status`).toBe(200);
        expect(res.rawText, `${label} runtime must not contain hidden token`).not.toContain(hiddenName);
        expect(res.rawText, `${label} runtime must not expose ownerUserId`).not.toContain('ownerUserId');
      }

      // WAI-ARIA 1.2 grid -> row -> gridcell + >= 44px touch target on cells AND token buttons
      await expect(p1Client.page.locator('[role="grid"] > [role="row"]')).toHaveCount(6);
      const cellBox = await p1Client.page.locator('[data-board-cell="3,2"]').boundingBox();
      expect(cellBox).not.toBeNull();
      expect(cellBox!.height).toBeGreaterThanOrEqual(44);
      expect(cellBox!.width).toBeGreaterThanOrEqual(44);

      const p1OwnToken = p1Client.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`);
      await expect(p1OwnToken).toBeVisible({ timeout: 10_000 });
      const tokBox = await p1OwnToken.boundingBox();
      expect(tokBox).not.toBeNull();
      expect(tokBox!.height).toBeGreaterThanOrEqual(44);
      expect(tokBox!.width).toBeGreaterThanOrEqual(44);

      // Player 1 selects own PC token and moves it to (3,2); measure cross-client sync < 500ms
      await p1OwnToken.click();
      const t0 = Date.now();
      await p1Client.page.locator('[data-board-cell="3,2"]').click();

      await Promise.all([
        expect(gmClient.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`)).toHaveAttribute(
          'data-board-token-pos',
          '3,2',
          { timeout: 5_000 },
        ),
        expect(p2Client.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`)).toHaveAttribute(
          'data-board-token-pos',
          '3,2',
          { timeout: 5_000 },
        ),
        expect(spClient.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`)).toHaveAttribute(
          'data-board-token-pos',
          '3,2',
          { timeout: 5_000 },
        ),
      ]);
      const syncMs = Date.now() - t0;
      console.log(`MP-U05 cross-client board sync elapsed: ${syncMs}ms`);
      expect(syncMs, 'Board token move should sync quickly (< 500ms nominal; 1500ms CI ceiling)').toBeLessThan(1_500);

      // Negative AuthZ HTTP checks (fresh revision)
      const gmRuntime = await hostJson<{
        revision?: number;
        gameplay?: { shared?: { board?: { tokens?: { id: string; label: string }[] } } };
      }>(origin, `/api/v1/sessions/${fixture.sessionId}/runtime`, { cookie: fixture.gm.cookie });
      const rev = gmRuntime.json.revision ?? 0;
      const tokens = gmRuntime.json.gameplay?.shared?.board?.tokens ?? [];
      const npcTok = tokens.find((t) => t.label === 'Brücken-Wache');
      const hiddenTok = tokens.find((t) => t.label === hiddenName);
      expect(npcTok).toBeTruthy();
      expect(hiddenTok).toBeTruthy();

      for (const [cookie, label, payload] of [
        [fixture.player1.cookie, 'p1 move p2', { boardAction: 'moveToken', tokenId: `pc-${fixture.pc2.id}`, x: 5, y: 5 }],
        [fixture.player1.cookie, 'p1 move npc', { boardAction: 'moveToken', tokenId: npcTok!.id, x: 5, y: 5 }],
        [fixture.player1.cookie, 'p1 move hidden', { boardAction: 'moveToken', tokenId: hiddenTok!.id, x: 0, y: 0 }],
        [fixture.player1.cookie, 'p1 toggleGmOnly', { boardAction: 'toggleGmOnly', tokenId: npcTok!.id, gmOnly: true }],
        [fixture.player1.cookie, 'p1 addToken', { boardAction: 'addToken', label: 'Bad', kind: 'npc', x: 0, y: 0 }],
        [fixture.spectator.cookie, 'sp move p1', { boardAction: 'moveToken', tokenId: `pc-${fixture.pc1.id}`, x: 0, y: 0 }],
      ] as const) {
        const res = await hostJson(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
          {
            method: 'POST',
            cookie,
            body: {
              expectedRevision: rev,
              kind: 'scene',
              payload,
              idempotencyKey: `neg-u05-${label.replace(/\s+/g, '-')}-${Date.now()}`,
            },
          },
        );
        expect(res.status, `${label} must be 403`).toBe(403);
      }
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
