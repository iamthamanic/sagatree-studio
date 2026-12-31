import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const EVIDENCE_DIR = '.qa/evidence/mods-library';

async function openModsTab(page: Page) {
  await page.getByRole('button', { name: 'Bibliothek' }).first().click();
  await expect(page.getByRole('heading', { name: 'Meine Bibliothek' })).toBeVisible();
  await page.getByRole('tab', { name: 'Mods' }).click();
  await expect(page.locator('[data-mod-library-browser]')).toBeVisible({ timeout: 20_000 });
}

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
});

test('mods tab replaces looks, rejects extension fail-closed, imports valid rules mod on desktop & mobile', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await ensureLoggedIn(page);
  await openModsTab(page);

  await expect(page).toHaveURL(/\/library\/mods$/);
  await expect(page.locator('[data-mod-filter-pill="all"]')).toBeVisible();
  await expect(page.locator('[data-mod-filter-pill="look"]')).toBeVisible();
  await expect(page.locator('[data-mod-filter-pill="assets"]')).toBeVisible();
  await expect(page.locator('[data-mod-filter-pill="rules"]')).toBeVisible();
  await expect(page.locator('[data-mod-filter-pill="bundle"]')).toBeVisible();
  await expect(page.locator('[data-mod-extension-notice]')).toBeVisible();

  await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-mods-desktop-dark.png'), fullPage: true });

  await page.mouse.move(0, 0);
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '01b-mods-desktop-light.png'), fullPage: true });
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'dark');
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
  });
  await page.waitForTimeout(350);

  // Open import dialog and verify extension is rejected fail-closed
  await page.locator('[data-mod-import-open]').click();
  await expect(page.locator('[data-mod-import-dialog]')).toBeVisible();

  const extensionManifest = {
    schemaVersion: 1,
    id: 'stmod.e2e.blocked-ext',
    name: 'Blocked Script Extension',
    kind: 'extension',
    version: '1.0.0',
    sagatreeApi: '^1.0.0',
    author: 'E2E',
    license: 'MIT',
    provenance: 'original',
    dependencies: [],
    entrypoints: { script: 'main.js' },
    sha256: 'b'.repeat(64),
  };
  await page.locator('[data-mod-import-input]').setInputFiles({
    name: 'blocked-extension.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(extensionManifest), 'utf8'),
  });
  await expect(page.locator('[data-mod-import-issues]')).toContainText('extension-disabled-phase1');
  await expect(page.locator('[data-mod-import-submit]')).toBeDisabled();

  // Upload valid rules manifest, verify preview, and import
  const validManifest = {
    schemaVersion: 1,
    id: 'stmod.e2e.night-rules',
    name: 'Nachtkampf-Regelmod',
    kind: 'rules',
    version: '1.0.0',
    sagatreeApi: '^1.0.0',
    author: 'E2E Studio',
    license: 'CC0-1.0',
    provenance: 'original',
    description: 'Optionale Sicht- und Lichtregeln für Nachtszenen.',
    dependencies: [],
    entrypoints: { rules: 'rules.json' },
    sha256: 'c'.repeat(64),
  };
  await page.locator('[data-mod-import-input]').setInputFiles({
    name: 'night-rules.stmod.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(validManifest), 'utf8'),
  });
  await expect(page.locator('[data-mod-import-preview]')).toContainText('stmod.e2e.night-rules');
  await expect(page.locator('[data-mod-import-submit]')).toBeEnabled();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-mods-import-preview.png'), animations: 'disabled' });

  await page.locator('[data-mod-import-submit]').click();
  await expect(page.locator('[data-mod-import-dialog]')).toBeHidden();
  const card = page.locator('[data-mod-library-card]').filter({ hasText: 'Nachtkampf-Regelmod' });
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-mod-kind', 'rules');
  await expect(card).toHaveAttribute('data-mod-enabled', 'true');
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '02b-mods-desktop-card.png'), fullPage: true });

  // Toggle disabled and verify persistence across reload
  await card.locator('[data-mod-action="toggle"]').click();
  await expect(card).toHaveAttribute('data-mod-enabled', 'false');
  await page.reload();
  await expect(page.locator('[data-mod-library-browser]')).toBeVisible({ timeout: 20_000 });
  const reloadedCard = page.locator('[data-mod-library-card]').filter({ hasText: 'Nachtkampf-Regelmod' });
  await expect(reloadedCard).toHaveAttribute('data-mod-enabled', 'false');

  // Verify mobile 390x844 Dark & Light without horizontal overflow
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-mods-mobile-dark.png'), fullPage: true });

  await page.mouse.move(0, 0);
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '03b-mods-mobile-light.png'), fullPage: true });
});
