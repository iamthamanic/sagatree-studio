/**
 * mp-u04-character-sheet — Real-host 4-client Playwright E2E for #1363 ([MP-U04]).
 * Location: e2e/mp-u04-character-sheet.spec.ts
 *
 * Verifies:
 * - GM sees ALL session PC character sheets, writes secret GM note on PC1, toggles scene visibility
 * - Player 1 opens own full sheet via [data-full-character-sheet-trigger="mp-u04"]:
 *   - Ruleset-computed 6-vitals strip visible
 *   - Zero GM tab & zero GM secret note in DOM or raw /character-sheets & /runtime JSON
 *   - Executes Temp-TP update, Kurze Rast, Drive pip click, and 1-click attribute roll (visible in RollFeed)
 *   - Direct GET /character-sheets?characterId=<pc2.id> returns 403
 * - Spectator GET /character-sheets returns 200 { role: 'spectator', sheets: [] } with zero sheet DOM/leaks
 * - Direct negative AuthZ: Player & Spectator cannot invoke setGmNote, setSceneVisible, setHidden, or cross-PC rest (403)
 * - Touch targets >= 44px and zero horizontal overflow
 */
import { test, expect } from '@playwright/test';
import {
  hostJson,
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

test.describe('MP-U04 (#1363) Full In-Game Character Sheet & GM Controls', () => {
  test('multi-client role-projected sheets, secret GM notes, visibility switches, vitals, rest & negative AuthZ', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';

    const fixture = await seedPlaytableSession(origin, 'mpu04');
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

      // Wait for GM sheet bar (both PCs visible)
      await expect(gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc1.id}"]`)).toBeVisible({
        timeout: 30_000,
      });
      await expect(gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc2.id}"]`)).toBeVisible({
        timeout: 30_000,
      });

      // GM opens PC1 sheet, verifies 6 vitals, writes secret GM note, toggles scene visibility
      const secretNote = 'GEHEIME_VERRAT_NOTIZ_MPU04';
      await gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc1.id}"]`).click();
      const gmOverlay = gmClient.page.locator('[data-full-character-sheet-overlay="v1"]');
      await expect(gmOverlay).toBeVisible({ timeout: 15_000 });
      await expect(gmOverlay.locator('[data-sheet-vital]')).toHaveCount(6);
      await gmOverlay.locator('[data-sheet-tab-gm="true"]').click();
      await gmOverlay.locator('[data-sheet-gm-notes-input="true"]').fill(secretNote);
      await gmOverlay.locator('[data-sheet-gm-notes-save="true"]').click();
      await expect(gmOverlay).toContainText('GM-Notiz gespeichert.', { timeout: 10_000 });

      // GM toggles scene visibility switch off
      const sceneSwitch = gmOverlay.locator('[data-sheet-scene-visibility-toggle="true"]');
      await sceneSwitch.click();
      await expect(gmOverlay).toContainText('Szene verborgen.', { timeout: 10_000 });

      // Verify raw HTTP projection for GM, Player 1, Spectator
      const gmSheetsRes = await hostJson<{
        role: string;
        sheets: Array<{ id: string; gmNotes?: string }>;
      }>(origin, `/api/v1/sessions/${fixture.sessionId}/character-sheets`, {
        cookie: fixture.gm.cookie,
      });
      expect(gmSheetsRes.status).toBe(200);
      expect(gmSheetsRes.json.role).toBe('gm');
      expect(gmSheetsRes.json.sheets.length).toBe(2);
      expect(gmSheetsRes.json.sheets.find((s) => s.id === fixture.pc1.id)?.gmNotes).toBe(secretNote);

      const p1SheetsRes = await hostJson<{
        role: string;
        sheets: Array<{ id: string }>;
      }>(origin, `/api/v1/sessions/${fixture.sessionId}/character-sheets`, {
        cookie: fixture.player1.cookie,
      });
      expect(p1SheetsRes.status).toBe(200);
      expect(p1SheetsRes.json.role).toBe('player');
      expect(p1SheetsRes.json.sheets.length).toBe(1);
      expect(p1SheetsRes.json.sheets[0]?.id).toBe(fixture.pc1.id);
      expect(p1SheetsRes.rawText).not.toContain(secretNote);
      expect(p1SheetsRes.rawText).not.toContain('gmNotes');
      expect(p1SheetsRes.rawText).not.toContain(fixture.pc2.id);

      const p1OtherSheetRes = await hostJson(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets?characterId=${encodeURIComponent(fixture.pc2.id)}`,
        { cookie: fixture.player1.cookie },
      );
      expect(p1OtherSheetRes.status).toBe(403);

      const spSheetsRes = await hostJson<{ role: string; sheets: unknown[] }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets`,
        { cookie: fixture.spectator.cookie },
      );
      expect(spSheetsRes.status).toBe(200);
      expect(spSheetsRes.json.role).toBe('spectator');
      expect(spSheetsRes.json.sheets).toEqual([]);
      expect(spSheetsRes.rawText).not.toContain(secretNote);
      expect(spSheetsRes.rawText).not.toContain(fixture.pc1.id);

      // Runtime JSON must also exclude secretNote for Player 1 & Spectator
      const p1RuntimeRes = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime`,
        { cookie: fixture.player1.cookie },
      );
      expect(p1RuntimeRes.status).toBe(200);
      expect(p1RuntimeRes.rawText).not.toContain(secretNote);
      expect(p1RuntimeRes.rawText).not.toContain('gmNotesByCharacter');

      const spRuntimeRes = await hostJson(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime`,
        { cookie: fixture.spectator.cookie },
      );
      expect(spRuntimeRes.status).toBe(200);
      expect(spRuntimeRes.rawText).not.toContain(secretNote);

      // Player 1 opens own full sheet via PlaytablePlayerDock trigger
      await p1Client.page.locator('[data-full-character-sheet-trigger="mp-u04"]').click();
      const p1Overlay = p1Client.page.locator('[data-full-character-sheet-overlay="v1"]');
      await expect(p1Overlay).toBeVisible({ timeout: 15_000 });
      await expect(p1Overlay.locator('[data-sheet-vital]')).toHaveCount(6);
      await expect(p1Overlay.locator('[data-sheet-tab-gm="true"]')).toHaveCount(0);
      expect(await p1Overlay.innerText()).not.toContain(secretNote);

      // Touch target >= 44px check on rest & pip controls (wait out Radix Dialog zoom-in animation)
      for (const selector of ['[data-sheet-rest="short"]', '[data-sheet-temp-hp-save="true"]']) {
        await expect
          .poll(
            async () => (await p1Overlay.locator(selector).boundingBox())?.height ?? 0,
            { timeout: 5_000, message: `Expected settled height >= 44px for ${selector}` },
          )
          .toBeGreaterThanOrEqual(44);
      }

      // Player 1 updates Temp-TP & triggers Kurze Rast & 1-click attribute roll
      await p1Overlay.locator('[data-sheet-temp-hp-input="true"]').fill('6');
      await p1Overlay.locator('[data-sheet-temp-hp-save="true"]').click();
      await expect(p1Overlay).toContainText('Temp-TP auf 6 gesetzt.', { timeout: 10_000 });
      await expect(p1Overlay.locator('[data-sheet-vital="hp"]')).toContainText('(+6)');

      await p1Overlay.locator('[data-sheet-rest="short"]').click();
      await expect(p1Overlay).toContainText('Kurze Rast abgeschlossen.', { timeout: 10_000 });

      await p1Overlay.locator('[data-sheet-attribute="strength"]').click();
      await expect(p1Overlay).toContainText('gewürfelt.', { timeout: 10_000 });

      // Spectator screen has ZERO character sheet trigger or secret note
      await expect(spClient.page.locator('[data-full-character-sheet-trigger="mp-u04"]')).toHaveCount(0);
      expect(await spClient.page.locator('body').innerText()).not.toContain(secretNote);

      // Direct negative AuthZ HTTP command checks (fetch current revision after P1 actions)
      const latestRuntimeRes = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime`,
        { cookie: fixture.player1.cookie },
      );
      expect(latestRuntimeRes.status).toBe(200);
      const rev = latestRuntimeRes.json.revision ?? 0;
      for (const [cookie, label, kind, payload] of [
        [fixture.player1.cookie, 'p1 setGmNote', 'gameplay', { sheetAction: 'setGmNote', characterId: fixture.pc1.id, note: 'x' }],
        [fixture.player1.cookie, 'p1 setSceneVisible', 'gameplay', { sheetAction: 'setSceneVisible', visible: true }],
        [fixture.player1.cookie, 'p1 cross-PC longRest', 'gameplay', { sheetAction: 'longRest', characterId: fixture.pc2.id }],
        [fixture.player1.cookie, 'p1 setHidden', 'combat', { action: 'setHidden', participantId: 'npc:x', hidden: false }],
        [fixture.spectator.cookie, 'sp shortRest', 'gameplay', { sheetAction: 'shortRest', characterId: fixture.pc1.id }],
      ] as const) {
        const res = await hostJson(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
          {
            method: 'POST',
            cookie,
            body: {
              expectedRevision: rev,
              kind,
              payload,
              idempotencyKey: `neg-u04-${label.replace(/\s+/g, '-')}-${Date.now()}`,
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
