/**
 * LORE-01 Real-Host Browser E2E — World settings metadata, @-mentions,
 * typed relations + mini-graph (F19), Zero-Spoilers & 1-click reveal (F27).
 * Location: e2e/lore-01-lorekeeper-upgrade.spec.ts
 */
import { test, expect } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';

test.describe('LORE-01 Lorekeeper upgrade', () => {
  test('world settings persist, @-mentions resolve, relations graph renders, and gm_only reveals to party', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    const origin = new URL(page.url()).origin;

    // Create a fresh world + saga via real host API
    const worldRes = await page.request.post(`${origin}/api/v1/library/worlds`, {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      data: {
        name: `LORE-01 Testwelt ${Date.now()}`,
        settingGenre: 'fantasy',
        currencyLabel: 'Gold',
        namingStyleTags: ['nordic'],
      },
    });
    expect(worldRes.status()).toBe(201);
    const { world } = (await worldRes.json()) as { world: { id: string } };

    const projRes = await page.request.post(`${origin}/api/v1/projects`, {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      data: {
        name: `LORE-01 Saga ${Date.now()}`,
        worldId: world.id,
      },
    });
    expect([200, 201]).toContain(projRes.status());
    const projJson = (await projRes.json()) as {
      project?: { publicId?: string; id?: string };
      publicId?: string;
    };
    const sagaPublicId = projJson.project?.publicId ?? projJson.publicId ?? '';
    expect(sagaPublicId).toMatch(/^SA-/);

    // Open Lorekeeper workspace
    await page.goto(`/sagas/${encodeURIComponent(sagaPublicId)}/lore/wiki`);
    await expect(page.locator('[data-lorekeeper-workspace]')).toBeVisible({ timeout: 20_000 });

    // 1. Update world setting metadata to Cyberpunk preset & verify reload persistence
    await expect(page.getByTestId('lore-world-settings-bar')).toBeVisible();
    await page.getByTestId('lore-world-settings-toggle').click();
    await page.getByTestId('lore-preset-cyberpunk').click();
    await page.getByTestId('lore-world-settings-save').click();
    await expect(page.getByTestId('lore-world-settings-bar')).toContainText('cyberpunk');
    await expect(page.getByTestId('lore-world-settings-bar')).toContainText('Credits');

    await page.reload();
    await expect(page.getByTestId('lore-world-settings-bar')).toContainText('cyberpunk', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('lore-world-settings-bar')).toContainText('Credits');

    // 2. Create a party target article via API so @-mention resolves immediately
    const targetRes = await page.request.post(
      `${origin}/api/v1/sagas/${encodeURIComponent(sagaPublicId)}/lorekeeper/articles`,
      {
        headers: { 'Content-Type': 'application/json', Origin: origin },
        data: {
          title: 'Stahlpakt',
          bodyMarkdown: 'Eine Fraktion in der Unterstadt.',
          visibility: 'party',
        },
      },
    );
    expect(targetRes.status()).toBe(201);

    await page.reload();
    await expect(page.locator('[data-lorekeeper-wiki]')).toBeVisible({ timeout: 20_000 });

    // 3. Create a gm_only article referencing @[Stahlpakt] via Radix Dialog modal
    await page.getByTestId('lore-new-article-btn').click();
    await expect(page.getByTestId('lore-article-create-modal')).toBeVisible();
    await page.getByTestId('lore-article-title-input').fill('Schattenprotokoll');
    await page.getByTestId('lore-article-body').fill('Geheimakte zu @[Stahlpakt].');
    await page.getByTestId('lore-article-create-modal').getByTestId('lore-visibility-select').click();
    await page.getByRole('option', { name: /Nur für Spielleiter|GM only/i }).click();
    await page.getByTestId('lore-article-submit').click();

    // Resolved @-mention chip appears
    await expect(page.getByTestId('lore-resolved-mentions')).toContainText('Stahlpakt', {
      timeout: 15_000,
    });

    // 4. Add a typed relation & verify mini-graph renders (Radix Select)
    await page.getByTestId('lore-quick-rel-target').click();
    await page.getByRole('option', { name: '/Stahlpakt' }).click();
    await page.getByTestId('lore-quick-rel-type').click();
    await page.getByRole('option', { name: 'Rivale' }).click();
    await page.getByTestId('lore-quick-rel-label').fill('Sabotage');
    await page.getByTestId('lore-quick-rel-submit').click();
    await expect(page.getByTestId('lore-mini-graph')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('lore-article-relations-card')).toContainText('Sabotage');

    // 5. 1-click Reveal to party
    await page.getByTestId('lore-reveal-party-btn').click();
    await expect(page.getByTestId('lore-visibility-select')).toContainText(/Gruppe|Party/i, {
      timeout: 15_000,
    });
    await expect(page.getByTestId('lore-reveal-party-btn')).toHaveCount(0);
  });
});
