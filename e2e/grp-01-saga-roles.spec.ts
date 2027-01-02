import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const EVIDENCE_DIR = '.qa/evidence/grp-01-saga-roles';

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
});

test('GRP-01: per-saga role & host badges, Host≠GM create flow, and Host & Spielleitung settings', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await ensureLoggedIn(page);

  await page.goto('/sagas');
  await expect(page.locator('[data-saga-list]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-saga-role-badge]').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-saga-host-badge]').first()).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-sagas-list-dark.png'), fullPage: true });

  // Switch to /sagas/new and verify GM assignment selector + honest DB notice
  await page.locator('[data-saga-list-create]').click();
  await expect(page.locator('[data-saga-create-form]')).toBeVisible();
  await expect(page.locator('[data-saga-create-gm-assignment]')).toBeVisible();
  await expect(page.locator('[data-saga-host-db-notice]')).toBeVisible();
  await page.locator('[data-saga-create-name]').fill('GRP-01 Host-Not-GM Test');
  await page.locator('[data-saga-create-gm-assignment]').click();
  await page.getByRole('option', { name: /Jemand anderes/i }).click();
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(page.locator('[data-saga-create-gm-user-id]')).toBeVisible();
  await page.locator('[data-saga-create-gm-user-id]').fill('external-gm-e2e');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-sagas-new-dark.png'), animations: 'disabled' });

  await page.locator('[data-saga-create-submit]').click();
  await expect(page).toHaveURL(/\/sagas\/SA-[A-Z0-9]+\/overview/, { timeout: 20_000 });
  await expect(page.locator('[data-saga-hub-role]')).toHaveAttribute('data-saga-role-badge', 'player');
  await expect(page.locator('[data-saga-host-badge]').first()).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-saga-overview-host-player-dark.png'), fullPage: true });

  // Navigate to Einstellungen -> Host & Spielleitung
  const match = page.url().match(/\/sagas\/(SA-[A-Z0-9]+)/);
  expect(match).not.toBeNull();
  const sagaPublicId = match![1];
  await page.goto(`/sagas/${sagaPublicId}/settings`);
  const hostGmSection = page.locator('[data-saga-rechte]');
  await expect(page.locator('[data-saga-host-gm-section]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-saga-host-db-notice]')).toBeVisible();
  await expect(page.locator('[data-saga-member-role]').first()).toBeVisible();
  await hostGmSection.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await hostGmSection.screenshot({ path: path.join(EVIDENCE_DIR, '04-settings-host-gm-dark.png'), animations: 'disabled' });

  // Light mode check
  await page.evaluate(() => {
    window.localStorage.setItem('sagatree-theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  });
  await page.waitForTimeout(300);
  await hostGmSection.scrollIntoViewIfNeeded();
  await hostGmSection.screenshot({ path: path.join(EVIDENCE_DIR, '04b-settings-host-gm-light.png'), animations: 'disabled' });

  // Mobile 390x844 check (no horizontal overflow)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
  await hostGmSection.scrollIntoViewIfNeeded();
  await hostGmSection.screenshot({ path: path.join(EVIDENCE_DIR, '05-settings-host-gm-mobile-light.png'), animations: 'disabled' });
});
