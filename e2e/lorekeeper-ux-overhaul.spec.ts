/**
 * Lorekeeper UX Overhaul E2E — Wiki Modal, full Canvas tools & arrows,
 * always-visible Timeline axis + Event Modal, Notes Radix filters + Pin, DE & EN screenshots.
 * Location: e2e/lorekeeper-ux-overhaul.spec.ts
 */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';

const SHOT_DIR = process.env.LORE_SHOT_DIR || '';
function saveShotPath(name: string): string | null {
  if (!SHOT_DIR) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  return join(SHOT_DIR, name);
}

test.describe('Lorekeeper UX Overhaul (Wiki, Canvas, Timeline, Notes)', () => {
  test('all 4 views work end-to-end in DE and EN with zero native select elements', async ({ page }) => {
    test.setTimeout(150_000);
    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    const origin = new URL(page.url()).origin;

    const worldRes = await page.request.post(`${origin}/api/v1/library/worlds`, {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      data: { name: `Lore UX Welt ${Date.now()}`, settingGenre: 'fantasy', currencyLabel: 'Gold' },
    });
    expect(worldRes.status()).toBe(201);
    const { world } = (await worldRes.json()) as { world: { id: string } };

    const projRes = await page.request.post(`${origin}/api/v1/projects`, {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      data: { name: `Lore UX Saga ${Date.now()}`, worldId: world.id },
    });
    expect([200, 201]).toContain(projRes.status());
    const projJson = (await projRes.json()) as { project?: { publicId?: string }; publicId?: string };
    const sagaPublicId = projJson.project?.publicId ?? projJson.publicId ?? '';
    expect(sagaPublicId).toMatch(/^SA-/);

    // 1. Wiki + New Article Modal (DE)
    await page.goto(`/sagas/${encodeURIComponent(sagaPublicId)}/lore/wiki`);
    await expect(page.locator('[data-lorekeeper-wiki]')).toBeVisible({ timeout: 20_000 });
    expect(await page.locator('[data-lorekeeper-workspace] select').count()).toBe(0);

    await page.getByTestId('lore-new-article-btn').click();
    await expect(page.getByTestId('lore-article-create-modal')).toBeVisible();
    await page.getByTestId('lore-article-title-input').fill('Silberturm');
    await page.getByTestId('lore-article-summary-input').fill('Alter Wachturm am Nordpass.');
    await page.getByTestId('lore-article-body').fill('Erbaut im Ersten Zeitalter.');
    const wikiModalShot = saveShotPath('lore-wiki-modal-de.png');
    if (wikiModalShot) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: wikiModalShot });
    }
    await page.getByTestId('lore-article-submit').click();
    await expect(page.getByTestId('lore-article-create-modal')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('[data-lorekeeper-wiki]')).toContainText('Silberturm', { timeout: 15_000 });
    const wikiShot = saveShotPath('lore-wiki-de.png');
    if (wikiShot) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: wikiShot });
    }

    // 2. Canvas — full toolbar, create text + sticky + frame + connect arrow + entity link
    await page.locator('[data-lorekeeper-pane="canvas"]').click();
    await expect(page.locator('[data-lorekeeper-canvas]')).toBeVisible({ timeout: 15_000 });
    expect(await page.locator('[data-lorekeeper-workspace] select').count()).toBe(0);
    await expect(page.getByTestId('canvas-tool-select')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-pan')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-text')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-sticky')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-connect')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-frame')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-draw')).toBeVisible();
    await expect(page.getByTestId('canvas-tool-entity')).toBeVisible();

    await page.getByTestId('canvas-tool-text').click();
    await expect(page.locator('[data-canvas-node-kind="text"]')).toHaveCount(1, { timeout: 10_000 });
    await page.getByTestId('canvas-tool-sticky').click();
    await expect(page.locator('[data-canvas-node-kind="sticky"]')).toHaveCount(1, { timeout: 10_000 });
    await page.getByTestId('canvas-tool-frame').click();
    await expect(page.locator('[data-canvas-node-kind="frame"]')).toHaveCount(1, { timeout: 10_000 });

    // Connect text node -> sticky node
    await page.getByTestId('canvas-tool-connect').click();
    await page.locator('[data-canvas-node-kind="text"]').first().click();
    await page.locator('[data-canvas-node-kind="sticky"]').first().click();
    await expect(page.locator('[data-lorekeeper-canvas] svg path[marker-end]')).toHaveCount(1, { timeout: 10_000 });

    // Link existing SagaTree entity
    await page.getByTestId('canvas-tool-entity').click();
    await expect(page.getByTestId('lore-canvas-entity-modal')).toBeVisible();
    await page.getByTestId('lore-canvas-entity-modal').getByRole('button', { name: /Silberturm/ }).click();
    await expect(page.getByTestId('lore-canvas-entity-modal')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('[data-canvas-node-kind="lore_article"]')).toHaveCount(1, { timeout: 10_000 });

    const canvasDeShot = saveShotPath('lore-canvas-de.png');
    if (canvasDeShot) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: canvasDeShot });
    }

    // 3. Chronicle — always-visible visual timeline axis even when empty + Event Modal
    await page.locator('[data-lorekeeper-pane="chronicle"]').click();
    await expect(page.locator('[data-lorekeeper-timeline-axis]')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('lore-timeline-first-event-cta')).toBeVisible();
    const emptyTimelineShot = saveShotPath('lore-timeline-empty-de.png');
    if (emptyTimelineShot) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: emptyTimelineShot });
    }

    await page.getByTestId('lore-timeline-first-event-cta').click();
    await expect(page.getByTestId('lore-event-modal')).toBeVisible();
    await page.getByTestId('lore-event-title-input').fill('Nacht der Funken');
    await page.getByTestId('lore-event-display-input').fill('Jahr 42 · 1. Ära');
    await page.getByTestId('lore-event-year-input').fill('42');
    await page.getByTestId('lore-event-submit').click();
    await expect(page.getByTestId('lore-event-modal')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('[data-lorekeeper-timeline-axis]')).toContainText('Nacht der Funken', { timeout: 15_000 });
    const filledTimelineShot = saveShotPath('lore-timeline-filled-de.png');
    if (filledTimelineShot) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: filledTimelineShot });
    }

    // 4. Notes — Radix Select filters + Note Modal + Pin
    await page.locator('[data-lorekeeper-pane="notes"]').click();
    await expect(page.locator('[data-lorekeeper-notes]')).toBeVisible({ timeout: 15_000 });
    expect(await page.locator('[data-lorekeeper-workspace] select').count()).toBe(0);
    await expect(page.getByTestId('lore-notes-author-filter')).toBeVisible();
    await expect(page.getByTestId('lore-notes-date-filter')).toBeVisible();

    await page.getByTestId('lore-new-note-btn').click();
    await expect(page.getByTestId('lore-note-modal')).toBeVisible();
    await page.getByTestId('lore-note-title-input').fill('Session 1 Notizen');
    await page.getByTestId('lore-note-body-input').fill('Die Gruppe trifft den Kurier im Silberturm.');
    await page.getByTestId('lore-note-pin-checkbox').click();
    await page.getByTestId('lore-note-submit').click();
    await expect(page.getByTestId('lore-note-modal')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('[data-lorekeeper-notes]')).toContainText('Session 1 Notizen', { timeout: 15_000 });
    const notesDeShot = saveShotPath('lore-notes-de.png');
    if (notesDeShot) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: notesDeShot });
    }

    // 5. Switch to EN and verify full translation on Canvas + Timeline
    await page.evaluate(() => localStorage.setItem('sagatree-locale', 'en'));
    await page.goto(`/sagas/${encodeURIComponent(sagaPublicId)}/lore/canvas`);
    await expect(page.locator('[data-lorekeeper-canvas]')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('canvas-new-board-btn')).toContainText('New board');
    const canvasEnShot = saveShotPath('lore-canvas-en.png');
    if (canvasEnShot) await page.screenshot({ path: canvasEnShot });

    await page.goto(`/sagas/${encodeURIComponent(sagaPublicId)}/lore/chronicle`);
    await expect(page.locator('[data-lorekeeper-timeline-axis]')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('lore-new-event-btn')).toContainText('Add event');
    const timelineEnShot = saveShotPath('lore-timeline-en.png');
    if (timelineEnShot) await page.screenshot({ path: timelineEnShot });
  });
});
