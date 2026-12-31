import { test, expect, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const EVIDENCE_DIR = '.qa/evidence/item-library-browser';
const VIEW_MODE_STORAGE_KEY = 'sagatree_library_items_view_mode';


function json(route: Route, value: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(value),
  });
}

async function openItemsTab(page: Page) {
  await page.getByRole('button', { name: 'Bibliothek' }).first().click();
  await expect(page.getByRole('heading', { name: 'Meine Bibliothek' })).toBeVisible();
  await page.getByRole('tab', { name: 'Items' }).click();
  await expect(page.locator('[data-item-library-browser]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-item-library-results], [data-item-library-empty], [data-item-library-error]')).toBeVisible({
    timeout: 20_000,
  });
}

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
});

test('library items tab lists catalog with search, filters, and create navigation', async ({
  page,
}) => {
  test.setTimeout(90_000);

  await page.route('**/rest/v1/inventory_item_definitions*', async (route) => {
    if (route.request().method() === 'GET') {
      await json(route, []);
      return;
    }
    await route.fallback();
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await ensureLoggedIn(page);
  await openItemsTab(page);

  await expect(page.getByText(/\d+ Gegenst(?:and|ände)/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Neues Item erstellen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Listenansicht' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('[data-item-library-card]').first()).toBeVisible();
  await expect(page.locator('[data-item-rule-template="true"]')).toHaveCount(0);
  await expect(page.getByText('Allgemeiner Verbrauch')).toHaveCount(0);

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '01-items-list-desktop.png'),
    fullPage: true,
  });

  // Verify Light theme (Warmes Papier)
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  });
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '01b-items-list-light.png'),
    fullPage: true,
  });
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'dark');
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
  });
  await page.waitForTimeout(150);

  // Toggle rule templates on → verify abstract Core templates appear
  const templateToggle = page.locator('[data-item-library-toggle-templates]');
  await expect(templateToggle).toHaveAttribute('aria-pressed', 'false');
  await templateToggle.click();
  await page.mouse.move(0, 0);
  await expect(templateToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-item-rule-template="true"]').first()).toBeVisible();
  await expect(templateToggle).toHaveCSS('background-color', 'rgb(9, 125, 146)');
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '02b-items-rule-templates-on.png'),
    fullPage: true,
  });
  await templateToggle.click();
  await expect(page.locator('[data-item-rule-template="true"]')).toHaveCount(0);

  await page.locator('[data-item-library-search]').fill('smart');
  await page.getByLabel('Setting hinzufügen').click();
  await page.getByRole('option', { name: 'Gegenwart' }).click();
  await page.getByLabel('Typ hinzufügen').click();
  await page.getByRole('option', { name: /Gerät/ }).click();
  await page.getByLabel('Interaktion hinzufügen').click();
  await page.getByRole('option', { name: 'Nutzen (Hand)' }).click();

  await expect(page.getByText(/von \d+ Gegenständen/).first()).toBeVisible();
  await expect(page.getByText('Setting: Gegenwart').first()).toBeVisible();
  await expect(page.getByText('Typ: Gerät').first()).toBeVisible();
  await expect(page.getByText('Interaktion: Nutzen (Hand)').first()).toBeVisible();

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '02-items-search-filter.png'),
    fullPage: true,
  });

  const firstCard = page.locator('[data-item-library-card]').first();
  const itemId = await firstCard.getAttribute('data-item-library-card');
  expect(itemId).toBeTruthy();
  await firstCard.click();
  await expect(page).toHaveURL(new RegExp(`/items/${encodeURIComponent(itemId!)}$`));
  await page.goBack();
  // Library tabs use slash paths (`/library/items`).
  await expect(page).toHaveURL(/\/library\/items$/);
  await openItemsTab(page);

  await page.getByRole('button', { name: 'Neues Item erstellen' }).click();
  await expect(page).toHaveURL(/\/items\/create$/);
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '04-items-create-nav.png'),
    fullPage: true,
  });
});

test('library items filters Terra Cona starter pack in dark and light themes', async ({
  page,
}) => {
  test.setTimeout(90_000);

  await page.route('**/rest/v1/inventory_item_definitions*', async (route) => {
    if (route.request().method() === 'GET') {
      await json(route, []);
      return;
    }
    await route.fallback();
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await ensureLoggedIn(page);
  await openItemsTab(page);

  await page.getByLabel('Pack hinzufügen').click();
  await page.getByRole('option', { name: 'Terra Cona · Helden-Starterpack' }).click();

  await expect(page.getByText('26 von 146 Gegenständen').first()).toBeVisible();
  await expect(page.getByText('Salzwege-Mantel').first()).toBeVisible();
  await expect(page.getByText('Runen-Kriegshammer').first()).toBeVisible();
  await expect(page.getByText('Leder-Reiserucksack').first()).toBeVisible();
  await expect(page.locator('[data-item-3d-chip]').first()).toBeVisible();
  await expect(page.locator('[data-item-dyeable-chip]').first()).toBeVisible();

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '05-items-terra-cona-dark.png'),
    fullPage: true,
  });

  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  });
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '05b-items-terra-cona-light.png'),
    fullPage: true,
  });

  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'dark');
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
  });
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).first().click();
  await expect(page.getByText('146 Gegenstände').first()).toBeVisible();
});

test('library items grid persists on mobile and search-empty stays actionable', async ({
  page,
}) => {
  test.setTimeout(90_000);

  await page.route('**/rest/v1/inventory_item_definitions*', async (route) => {
    if (route.request().method() === 'GET') {
      await json(route, []);
      return;
    }
    await route.fallback();
  });

  // Authenticate on desktop chrome, then resize (mobile nav labels "Home").
  await page.setViewportSize({ width: 1440, height: 900 });
  await ensureLoggedIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openItemsTab(page);

  // Phone default is carousel; grid remains selectable and persists.
  await expect(page.getByRole('button', { name: 'Karussell-Ansicht' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.locator('[data-item-library-results] [data-view-mode="carousel"]'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Grid-Ansicht' }).click();
  await expect(page.getByRole('button', { name: 'Grid-Ansicht' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.locator('[data-item-library-results] [data-view-mode="grid"]'),
  ).toBeVisible();

  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth > doc.clientWidth + 1;
  });
  expect(overflow).toBe(false);

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, '03-items-grid-mobile.png'),
    fullPage: true,
  });

  const stored = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    VIEW_MODE_STORAGE_KEY,
  );
  expect(stored).toBe('grid');

  await page.locator('[data-item-library-search]').fill('zzzz-kein-treffer-xyz');
  await expect(page.getByText('Keine Treffer für Suche und Filter')).toBeVisible();
  await page
    .locator('[data-item-library-empty]')
    .getByRole('button', { name: 'Filter zurücksetzen' })
    .click();
  await expect(page.locator('[data-item-library-results]')).toBeVisible();
});
