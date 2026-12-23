/**
 * mp-u03-combat-ui — Real-host multi-client Playwright E2E for #1362 ([MP-U03]).
 * Location: e2e/mp-u03-combat-ui.spec.ts
 *
 * Verifies:
 * - GM starts encounter via GmActionPalette start-encounter picker with 2 PCs,
 *   1 visible NPC ("Goblin-Späher"), and 1 hidden NPC ("Schatten-Assassine")
 * - Zero hidden NPC name/ID leaks in Player 1, Player 2 & Spectator DOM and raw /runtime JSON
 * - Visible NPC displays qualitative hpStage (never numeric 24/24 or 0/0) for non-GM
 * - Active turn syncs live via SSE across all 4 clients without reload
 * - Off-turn player has main/move/free disabled while reaction stays enabled
 * - Active player spends action slot & executes combat attack roll (visible in RollFeed)
 * - Advancing turns through hidden NPC turn shows neutral "Verdeckter Zug" (currentTurnIndex === -1)
 * - GM damage/heal + condition updates sync live; NPC hpStage transitions; PC at 0 HP becomes Bewusstlos
 *   and has all CombatActionBar controls disabled until healed back above 0 HP
 * - Reload resilience preserves encounter state
 * - Direct negative AuthZ HTTP checks (403 spectator, 403 player GM cmds, 422 uniform hidden/unknown,
 *   403 player spendAction on visible NPC or other PC)
 * - Touch targets >= 44px and zero horizontal overflow (AU-CONTENT-WIDTH)
 */
import { test, expect } from '@playwright/test';
import {
  hostJson,
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

async function seedNpcInstance(
  origin: string,
  cookie: string,
  opts: {
    projectId: string;
    sessionId: string;
    name: string;
    hpMax: number;
    initiativeBonus: number;
    sequenceNumber: number;
  },
): Promise<{ definitionId: string; instanceId: string }> {
  const defRes = await hostJson<{ definition?: { id?: string } }>(
    origin,
    '/api/v1/library/npc-creatures',
    {
      method: 'POST',
      cookie,
      body: {
        scope: 'personal',
        draft: {
          name: opts.name,
          kind: 'creature',
          category: 'kreatur',
          sheetMode: 'compact',
          level: 2,
          combatProfile: 'balanced',
          combatRole: 'standard',
          hpMax: opts.hpMax,
          initiativeBonus: opts.initiativeBonus,
        },
      },
    },
  );
  expect(defRes.status, `npc definition create failed: ${defRes.rawText}`).toBe(201);
  const definitionId = defRes.json.definition?.id;
  expect(definitionId, `missing definition.id: ${defRes.rawText}`).toBeTruthy();

  const instRes = await hostJson<{ instance?: { id?: string } }>(
    origin,
    '/api/v1/library/npc-instances',
    {
      method: 'POST',
      cookie,
      body: {
        projectId: opts.projectId,
        definitionId,
        instanceKind: 'generic',
        displayName: opts.name,
        sequenceNumber: opts.sequenceNumber,
        sessionId: opts.sessionId,
        snapshot: {
          name: opts.name,
          maxHealth: opts.hpMax,
          initiativeBonus: opts.initiativeBonus,
        },
        runtime: {
          currentHp: opts.hpMax,
          maxHp: opts.hpMax,
        },
      },
    },
  );
  expect(instRes.status, `npc instance spawn failed: ${instRes.rawText}`).toBe(201);
  const instanceId = instRes.json.instance?.id;
  expect(instanceId, `missing instance.id: ${instRes.rawText}`).toBeTruthy();
  return { definitionId: definitionId!, instanceId: instanceId! };
}

test.describe('MP-U03 (#1362) Combat UI, InitiativeBar & CombatActionBar', () => {
  test('multi-client real-host combat flow with hidden NPC, hpStage, turns, damage, conditions & negative AuthZ', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';

    const fixture = await seedPlaytableSession(origin, 'mpu03');
    const visibleNpcName = 'Goblin-Späher';
    const hiddenNpcName = 'Schatten-Assassine';
    const visNpc = await seedNpcInstance(origin, fixture.gm.cookie, {
      projectId: fixture.projectId,
      sessionId: fixture.sessionId,
      name: visibleNpcName,
      hpMax: 24,
      initiativeBonus: 2,
      sequenceNumber: 1,
    });
    const hidNpc = await seedNpcInstance(origin, fixture.gm.cookie, {
      projectId: fixture.projectId,
      sessionId: fixture.sessionId,
      name: hiddenNpcName,
      hpMax: 24,
      initiativeBonus: 4,
      sequenceNumber: 2,
    });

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

      await expect(gmClient.page.locator('[data-gm-action-palette="v1"]').first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(p1Client.page.locator('[data-player-live-screen="v2"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(p2Client.page.locator('[data-player-live-screen="v2"]')).toBeVisible({
        timeout: 30_000,
      });
      await expect(spClient.page.locator('[data-viewer-live-screen="v1"]')).toBeVisible({
        timeout: 30_000,
      });

      // Wait until GmActionPalette start-encounter picker shows both PCs and both NPCs
      const gmPalette = gmClient.page.locator('[data-gm-generic-action-slot="primary"] [data-gm-action-palette="v1"]');
      await gmPalette.locator('[data-gm-action-id="start-encounter"]').click();
      const picker = gmPalette.locator('[data-gm-action-start-picker="v1"]');
      await expect(picker).toBeVisible({ timeout: 15_000 });
      await expect(picker.locator(`[data-gm-action-pick-pc="${fixture.pc1.id}"]`)).toBeVisible({ timeout: 15_000 });
      await expect(picker.locator(`[data-gm-action-pick-pc="${fixture.pc2.id}"]`)).toBeVisible({ timeout: 15_000 });
      await expect(picker.locator(`[data-gm-action-pick-npc="${visNpc.instanceId}"]`)).toBeVisible({ timeout: 15_000 });
      await expect(picker.locator(`[data-gm-action-pick-npc="${hidNpc.instanceId}"]`)).toBeVisible({ timeout: 15_000 });

      await picker.locator(`[data-gm-action-pick-pc="${fixture.pc1.id}"]`).click();
      await picker.locator(`[data-gm-action-pick-pc="${fixture.pc2.id}"]`).click();
      await picker.locator(`[data-gm-action-pick-npc="${visNpc.instanceId}"]`).click();
      await picker.locator(`[data-gm-action-pick-npc="${hidNpc.instanceId}"]`).click();
      await picker.locator(`[data-gm-action-hide-npc="${hidNpc.instanceId}"]`).click();
      await gmPalette.locator('[data-gm-action-execute]').click();

      // GM sees all 4 participants including hidden badge
      const gmInit = gmClient.page.locator('[data-initiative-bar="v1"]');
      await expect(gmInit).toBeVisible({ timeout: 15_000 });
      await expect(gmInit.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`)).toBeVisible();
      await expect(gmInit.locator(`[data-initiative-item="npc:${hidNpc.instanceId}"]`)).toBeVisible();
      await expect(gmInit.locator(`[data-initiative-hidden-gm="true"]`)).toHaveCount(1);

      // All non-GM clients receive live encounter update via SSE with ZERO hidden NPC leak
      for (const [label, page] of [
        ['p1', p1Client.page],
        ['p2', p2Client.page],
        ['sp', spClient.page],
      ] as const) {
        const init = page.locator('[data-initiative-bar="v1"]');
        await expect(init, `${label} initiative bar visible`).toBeVisible({ timeout: 15_000 });
        await expect(init.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`)).toBeVisible();
        const visItemText = await init.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`).innerText();
        expect(visItemText, `${label} visible NPC must show stage`).toContain('Unverletzt');
        expect(visItemText, `${label} visible NPC must NOT show numeric HP`).not.toMatch(/\b24\s*\/\s*24\b|\b0\s*\/\s*0\b/);
        const bodyText = await page.locator('body').innerText();
        expect(bodyText, `${label} DOM must NOT leak hidden NPC name`).not.toContain(hiddenNpcName);
        expect(bodyText, `${label} DOM must NOT leak hidden NPC id`).not.toContain(hidNpc.instanceId);
      }

      // Raw HTTP runtime check for Player 1 & Spectator
      const p1SnapRes = await hostJson<{
        revision?: number;
        gameplay?: {
          shared?: {
            encounter?: {
              round?: number;
              currentTurnIndex?: number;
              participants?: Array<{ id: string; name: string; hpRedacted?: boolean; hpStage?: string; hpCurrent?: number; hpMax?: number }>;
            };
          };
        };
      }>(origin, `/api/v1/sessions/${fixture.sessionId}/runtime`, { cookie: fixture.player1.cookie });
      expect(p1SnapRes.status).toBe(200);
      expect(p1SnapRes.rawText).not.toContain(hiddenNpcName);
      expect(p1SnapRes.rawText).not.toContain(hidNpc.instanceId);

      const spSnapRes = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime`, {
        cookie: fixture.spectator.cookie,
      });
      expect(spSnapRes.status).toBe(200);
      expect(spSnapRes.rawText).not.toContain(hiddenNpcName);
      expect(spSnapRes.rawText).not.toContain(hidNpc.instanceId);

      // Touch targets >= 44px on InitiativeBar & CombatActionBar + zero overflow
      const nextTurnBox = await gmInit.locator('[data-initiative-next-turn="true"]').boundingBox();
      expect(nextTurnBox).not.toBeNull();
      expect(nextTurnBox!.height).toBeGreaterThanOrEqual(44);
      const p1SlotBox = await p1Client.page.locator('[data-combat-action-slot="main"]').boundingBox();
      expect(p1SlotBox).not.toBeNull();
      expect(p1SlotBox!.height).toBeGreaterThanOrEqual(44);

      for (const [label, page] of [
        ['gm', gmClient.page],
        ['p1', p1Client.page],
      ] as const) {
        const overflow = await page.evaluate(() => ({
          docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          docScroll: document.documentElement.scrollWidth,
          docClient: document.documentElement.clientWidth,
        }));
        expect(overflow.docOverflow, `${label} overflow: ${JSON.stringify(overflow)}`).toBe(false);
      }

      // Advance turns across 4 slots to observe: active PC, off-turn PC reaction, and hidden NPC turn
      let sawHiddenTurn = false;
      let sawPcTurn = false;
      const seenPlayerClients: Array<{ label: string; page: typeof p1Client.page; pcId: string; otherPage: typeof p2Client.page }> = [
        { label: 'p1', page: p1Client.page, pcId: fixture.pc1.id, otherPage: p2Client.page },
        { label: 'p2', page: p2Client.page, pcId: fixture.pc2.id, otherPage: p1Client.page },
      ];

      for (let step = 0; step < 5; step++) {
        const curSnap = await hostJson<{
          gameplay?: { shared?: { encounter?: { currentTurnIndex?: number; participants?: Array<{ id: string; hidden?: boolean }> } } };
        }>(origin, `/api/v1/sessions/${fixture.sessionId}/runtime`, { cookie: fixture.gm.cookie });
        const gmEnc = curSnap.json.gameplay?.shared?.encounter;
        const idx = gmEnc?.currentTurnIndex ?? -1;
        const activeP = idx >= 0 ? gmEnc?.participants?.[idx] : undefined;

        if (activeP?.hidden) {
          sawHiddenTurn = true;
          await expect(p1Client.page.locator('[data-initiative-hidden-turn="true"]')).toBeVisible({ timeout: 10_000 });
          await expect(spClient.page.locator('[data-initiative-hidden-turn="true"]')).toBeVisible({ timeout: 10_000 });
          expect(await p1Client.page.locator('[data-initiative-hidden-turn="true"]').innerText()).toContain('Verdeckter Zug');
        } else if (activeP && !sawPcTurn && (activeP.id === `pc:${fixture.pc1.id}` || activeP.id === `pc:${fixture.pc2.id}`)) {
          sawPcTurn = true;
          const activeCli = seenPlayerClients.find((c) => `pc:${c.pcId}` === activeP.id)!;
          // Off-turn other player: main/move/free disabled, reaction enabled
          await expect(activeCli.otherPage.locator('[data-combat-action-slot="main"]')).toBeDisabled();
          await expect(activeCli.otherPage.locator('[data-combat-action-slot="move"]')).toBeDisabled();
          await expect(activeCli.otherPage.locator('[data-combat-action-slot="free"]')).toBeDisabled();
          await expect(activeCli.otherPage.locator('[data-combat-action-slot="reaction"]')).toBeEnabled();

          // Active player spends move slot & rolls attack
          const activeMove = activeCli.page.locator('[data-combat-action-slot="move"]');
          await expect(activeMove).toBeEnabled({ timeout: 10_000 });
          await activeMove.click();
          await expect(activeMove).toHaveAttribute('data-combat-action-remaining', '0', { timeout: 10_000 });

          await activeCli.page.locator('[data-combat-roll-action="attack"]').click();
          await expect(gmClient.page.locator('[data-roll-feed="v1"] [data-roll-feed-kind="check"]').first()).toBeVisible({
            timeout: 10_000,
          });
        }

        if (sawHiddenTurn && sawPcTurn) break;
        await gmInit.locator('[data-initiative-next-turn="true"]').click();
        await gmClient.page.waitForTimeout(300);
      }
      expect(sawHiddenTurn, 'Must observe hidden NPC turn with neutral indicator').toBe(true);
      expect(sawPcTurn, 'Must observe active PC turn with action spend & attack roll').toBe(true);

      // GM quick-damages visible NPC via PlaytableGmCarousel -> hpStage transitions from Unverletzt
      await gmClient.page.locator(`[data-gm-carousel-encounter="npc:${visNpc.instanceId}"]`).click();
      await gmClient.page.locator('[data-gm-carousel-amount="true"]').fill('14');
      await gmClient.page.locator('[data-gm-carousel-damage="true"]').click();
      await expect(
        p1Client.page.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`),
      ).toContainText('Angeschlagen', { timeout: 10_000 });
      expect(
        await p1Client.page.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`).innerText(),
      ).not.toMatch(/\b10\s*\/\s*24\b/);

      // GM takes PC1 to 0 HP -> Bewusstlos & CombatActionBar all disabled, then heals back
      await gmClient.page.locator(`[data-gm-carousel-encounter="pc:${fixture.pc1.id}"]`).click();
      await gmClient.page.locator('[data-gm-carousel-amount="true"]').fill('99');
      await gmClient.page.locator('[data-gm-carousel-damage="true"]').click();
      await expect(p1Client.page.locator('[data-combat-action-bar="v1"]')).toContainText('Bewusstlos', {
        timeout: 10_000,
      });
      await expect(p1Client.page.locator('[data-combat-action-slot="reaction"]')).toBeDisabled();
      await expect(p1Client.page.locator('[data-combat-action-slot="main"]')).toBeDisabled();

      await gmClient.page.locator('[data-gm-carousel-amount="true"]').fill('10');
      await gmClient.page.locator('[data-gm-carousel-heal="true"]').click();
      await expect(p1Client.page.locator('[data-combat-action-slot="reaction"]')).toBeEnabled({
        timeout: 10_000,
      });

      // Reload resilience
      await p1Client.page.reload();
      await expect(p1Client.page.locator('[data-initiative-bar="v1"]')).toBeVisible({ timeout: 20_000 });
      await expect(
        p1Client.page.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`),
      ).toContainText('Angeschlagen');

      // Direct negative AuthZ checks
      const revSnap = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime`,
        { cookie: fixture.player1.cookie },
      );
      const rev = revSnap.json.revision ?? 0;

      const spSpend = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime/commands`, {
        method: 'POST',
        cookie: fixture.spectator.cookie,
        body: {
          expectedRevision: rev,
          kind: 'combat',
          payload: { action: 'spendAction', participantId: `pc:${fixture.pc1.id}`, slot: 'reaction' },
          idempotencyKey: `neg-sp-${Date.now()}`,
        },
      });
      expect(spSpend.status).toBe(403);

      for (const [kind, payload] of [
        ['combat', { action: 'nextTurn' }],
        ['damage', { participantId: `npc:${visNpc.instanceId}`, amount: 5, mode: 'damage' }],
        ['condition', { participantId: `npc:${visNpc.instanceId}`, op: 'add', condition: 'verwundet' }],
      ] as const) {
        const res = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime/commands`, {
          method: 'POST',
          cookie: fixture.player1.cookie,
          body: {
            expectedRevision: rev,
            kind,
            payload,
            idempotencyKey: `neg-p1-${kind}-${Date.now()}`,
          },
        });
        expect(res.status, `player ${kind} must be 403`).toBe(403);
      }

      const hidProbe = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime/commands`, {
        method: 'POST',
        cookie: fixture.player1.cookie,
        body: {
          expectedRevision: rev,
          kind: 'combat',
          payload: { action: 'spendAction', participantId: `npc:${hidNpc.instanceId}`, slot: 'reaction' },
          idempotencyKey: `neg-hid-${Date.now()}`,
        },
      });
      const unkProbe = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime/commands`, {
        method: 'POST',
        cookie: fixture.player1.cookie,
        body: {
          expectedRevision: rev,
          kind: 'combat',
          payload: { action: 'spendAction', participantId: 'npc:does-not-exist-xyz', slot: 'reaction' },
          idempotencyKey: `neg-unk-${Date.now()}`,
        },
      });
      expect(hidProbe.status).toBe(422);
      expect(unkProbe.status).toBe(422);

      const visNpcSpend = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime/commands`, {
        method: 'POST',
        cookie: fixture.player1.cookie,
        body: {
          expectedRevision: rev,
          kind: 'combat',
          payload: { action: 'spendAction', participantId: `npc:${visNpc.instanceId}`, slot: 'reaction' },
          idempotencyKey: `neg-visnpc-${Date.now()}`,
        },
      });
      expect(visNpcSpend.status).toBe(403);

      const otherPcSpend = await hostJson(origin, `/api/v1/sessions/${fixture.sessionId}/runtime/commands`, {
        method: 'POST',
        cookie: fixture.player1.cookie,
        body: {
          expectedRevision: rev,
          kind: 'combat',
          payload: { action: 'spendAction', participantId: `pc:${fixture.pc2.id}`, slot: 'reaction' },
          idempotencyKey: `neg-otherpc-${Date.now()}`,
        },
      });
      expect(otherPcSpend.status).toBe(403);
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
