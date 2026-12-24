/**
 * TOOL-02 Real-Host Browser E2E — PERFORMANCE playtable toolboxes (GM Schnell-Impro + Player Quick-Tools),
 * Quick Spoiler-Reveal server reduction, spoiler isolation, and Aiberto SETUP shortcuts + @-autocomplete.
 * Location: e2e/tool-02-live-toolbox-and-setup-shortcuts.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import { seedAibertoHatched } from './helpers/aiberto-prefs';
import {
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

async function openAibertoChat(page: Page) {
  const input = page.locator('[data-aiberto-chat-input]');
  if (await input.isVisible().catch(() => false)) {
    return input;
  }
  const toggle = page.locator('[data-aiberto-toggle]').filter({ visible: true }).first();
  await expect(toggle).toBeVisible({ timeout: 15_000 });
  await toggle.click();
  const chatTab = page.locator('[data-aiberto-tab="chat"]');
  if (await chatTab.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await chatTab.click();
  }
  await expect(input).toBeVisible({ timeout: 10_000 });
  return input;
}

test.describe('TOOL-02 Live Playtable Toolbox & Aiberto SETUP Shortcuts', () => {
  test('GM Schnell-Impro, Player Quick-Tools, spoiler isolation, and Aiberto SETUP vs PERFORMANCE', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(180_000);
    const origin = baseURL ?? 'http://localhost:3004';

    const fixture = await seedPlaytableSession(origin, 'tool02');
    const gmClient = await openSignedInContext(browser, origin, fixture.gm);
    const p1Client = await openSignedInContext(browser, origin, fixture.player1);
    await seedAibertoHatched(gmClient.page);
    await seedAibertoHatched(p1Client.page);

    try {
      // Seed one party article and one gm_only article in Lorekeeper for @-autocomplete spoiler test
      const partyArt = await gmClient.page.request.post(
        `${origin}/api/v1/sagas/${encodeURIComponent(fixture.sagaPublicId)}/lorekeeper/articles`,
        {
          headers: { 'Content-Type': 'application/json', Origin: origin },
          data: {
            title: 'Stahlpakt Public',
            bodyMarkdown: 'Sichtbare Fraktion.',
            visibility: 'party',
          },
        },
      );
      expect(partyArt.status()).toBe(201);

      const secretArt = await gmClient.page.request.post(
        `${origin}/api/v1/sagas/${encodeURIComponent(fixture.sagaPublicId)}/lorekeeper/articles`,
        {
          headers: { 'Content-Type': 'application/json', Origin: origin },
          data: {
            title: 'GM_SECRET_FACTION_TOOL02',
            bodyMarkdown: 'Top secret GM note.',
            visibility: 'gm_only',
          },
        },
      );
      expect(secretArt.status()).toBe(201);

      // 1) GM Live (PERFORMANCE): open Schnell-Impro, save NPC, switch shop/travel/encounter/timer, quick reveal
      const gmUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/gamemaster`;
      await gmClient.page.goto(gmUrl);
      const improTab = gmClient.page.locator('[data-gm-nav-tab="impro"]');
      await expect(improTab).toBeVisible({ timeout: 30_000 });
      await improTab.click();

      const toolbox = gmClient.page.locator('[data-gm-quick-impro-toolbox="tool-02"]');
      await expect(toolbox).toBeVisible();
      const generatedName = (await toolbox.locator('[data-impro-npc-name]').innerText()).trim();
      expect(generatedName.length).toBeGreaterThan(2);

      // Save NPC directly into world/personal catalog
      await toolbox.locator('[data-impro-save-npc]').click();
      await expect(toolbox.locator('[data-impro-save-status="saved"]')).toBeVisible({ timeout: 15_000 });

      // Shop / Loot
      await toolbox.locator('[data-impro-section="shop"]').click();
      await expect(toolbox.locator('[data-impro-panel="shop"]')).toBeVisible();

      // Travel / Weather
      await toolbox.locator('[data-impro-section="travel"]').click();
      await expect(toolbox.locator('[data-impro-panel="travel"]')).toBeVisible();

      // Encounter Check with Recharts SVG
      await toolbox.locator('[data-impro-section="encounter"]').click();
      await expect(toolbox.locator('[data-impro-encounter-chart] svg')).toBeVisible({ timeout: 10_000 });

      // 60s Turn Timer
      await toolbox.locator('[data-impro-section="timer"]').click();
      await expect(toolbox.locator('[data-impro-timer-display]')).toContainText('60s');
      await toolbox.locator('[data-impro-timer-toggle]').click();
      await expect(toolbox.locator('[data-impro-timer-display]')).toContainText(/5[89]s/, { timeout: 5_000 });
      await toolbox.locator('[data-impro-timer-reset]').click();
      await expect(toolbox.locator('[data-impro-timer-display]')).toContainText('60s');

      // Quick Spoiler-Reveal pushes a real server-persisted fact to players
      const clueText = 'Geheime Falltür unter dem Teppich';
      await toolbox.locator('#impro-quick-reveal').fill(clueText);
      await toolbox.locator('[data-impro-reveal-button]').click();
      await expect(toolbox.locator('[data-impro-reveal-status="done"]')).toBeVisible({ timeout: 10_000 });

      // Aiberto SETUP shortcut bar MUST be hidden during live session (PERFORMANCE)
      if (await gmClient.page.locator('[data-aiberto-toggle]').first().isVisible().catch(() => false)) {
        await openAibertoChat(gmClient.page);
        await expect(gmClient.page.locator('[data-aiberto-setup-shortcuts]')).toHaveCount(0);
      }

      // 2) Player Live (PERFORMANCE): open Tools tab -> Quick-Math, Recap (contains revealed clue!), Encumbrance, Conditions
      const p1Url = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player/${fixture.pc1.publicId}`;
      await p1Client.page.goto(p1Url);
      const toolsTab = p1Client.page.locator('[data-player-dock-tab="tools"]');
      await expect(toolsTab).toBeVisible({ timeout: 30_000 });
      await toolsTab.click();

      const quickTools = p1Client.page.locator('[data-player-quick-tools="tool-02"]');
      await expect(quickTools).toBeVisible();
      const beforeChance = await quickTools.locator('[data-pqm-chance]').innerText();
      await quickTools.locator('[data-pqm-toggle="advantage"]').click();
      const afterChance = await quickTools.locator('[data-pqm-chance]').innerText();
      expect(afterChance).not.toBe(beforeChance);

      const recapCard = quickTools.locator('[data-player-recap-card="tool-02"]');
      await expect(recapCard).toBeVisible();
      await expect(recapCard).toContainText(clueText, { timeout: 10_000 });
      await expect(quickTools.locator('[data-player-encumbrance-check="tool-02"]')).toBeVisible();
      await expect(quickTools.locator('[data-player-conditions-sheet="tool-02"]')).toBeVisible();
      expect(await quickTools.innerText()).not.toContain('GM_SECRET_FACTION_TOOL02');

      // 3) SETUP Mode (Lorekeeper gm-prep): GM sees GM shortcuts + @-autocomplete
      await gmClient.page.goto(`/sagas/${encodeURIComponent(fixture.sagaPublicId)}/lore/wiki`);
      await expect(gmClient.page.locator('[data-lorekeeper-workspace]')).toBeVisible({ timeout: 25_000 });
      const gmChatInput = await openAibertoChat(gmClient.page);
      await expect(gmClient.page.locator('[data-aiberto-setup-shortcuts]')).toBeVisible();
      await expect(gmClient.page.locator('[data-aiberto-setup-shortcut="gm-npc"]')).toBeVisible();
      await gmChatInput.fill('@');
      const gmMentionMenu = gmClient.page.locator('[data-aiberto-mention-menu]');
      await expect(gmMentionMenu).toBeVisible({ timeout: 10_000 });
      await expect(gmMentionMenu).toContainText('Stahlpakt Public', { timeout: 10_000 });

      // Player @-autocomplete in Lorekeeper MUST show public article and MUST NOT show gm_only secret article
      await p1Client.page.goto(`/sagas/${encodeURIComponent(fixture.sagaPublicId)}/lore/wiki`);
      await expect(p1Client.page.locator('[data-lorekeeper-workspace]')).toBeVisible({ timeout: 25_000 });
      const p1ChatInput = await openAibertoChat(p1Client.page);
      await p1ChatInput.fill('@');
      const p1MentionMenu = p1Client.page.locator('[data-aiberto-mention-menu]');
      await expect(p1MentionMenu).toBeVisible({ timeout: 10_000 });
      await expect(p1MentionMenu).toContainText('Stahlpakt Public', { timeout: 10_000 });
      await expect(p1MentionMenu).not.toContainText('GM_SECRET_FACTION_TOOL02');

      // 4) SETUP Mode (Character Editor character-build): shows Character shortcuts
      await p1Client.page.goto(`/characters/${encodeURIComponent(fixture.pc1.publicId)}/edit`);
      await openAibertoChat(p1Client.page);
      await expect(p1Client.page.locator('[data-aiberto-setup-shortcut="char-probe"]')).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      await gmClient.context.close();
      await p1Client.context.close();
    }
  });
});
