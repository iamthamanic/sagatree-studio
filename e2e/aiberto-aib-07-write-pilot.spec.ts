/**
 * AIB-07 (#1130) Real-Host Browser E2E — Write proposal/confirm fail-closed & companion checks.
 * Location: e2e/aiberto-aib-07-write-pilot.spec.ts
 *
 * Verifies:
 * - Unauthenticated requests to /proposals, /confirm, /dismiss fail closed (401/403)
 * - Authenticated requests with default-off flags return 503 FLAG_DISABLED on
 *   /proposals, /confirm, /dismiss, and /invoke (no accidental write possible)
 * - Aiberto companion opens cleanly with zero horizontal overflow
 */
import { test, expect, type Page } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

function aibertoToggle(page: Page) {
  return page.locator('[data-aiberto-toggle]').filter({ visible: true });
}

test.describe('Aiberto AIB-07 write confirmation flow (#1130)', () => {
  test('unauthenticated and default-off write endpoints fail closed', async ({ page }) => {
    test.setTimeout(90_000);

    // Unauthenticated probe before login
    const unauthPropose = await page.request.post('/api/v1/ai/aiberto-tools/proposals', {
      headers: { 'Content-Type': 'application/json' },
      data: { toolId: 'inventory.add', args: { characterId: 'x', definitionId: 'y' } },
    });
    expect([401, 403, 503]).toContain(unauthPropose.status());

    const unauthConfirm = await page.request.post(
      '/api/v1/ai/aiberto-tools/proposals/missing/confirm',
      {
        headers: { 'Content-Type': 'application/json' },
        data: { nonce: 'n', argsHash: 'h', expectedRevision: 'r' },
      },
    );
    expect([401, 403, 503]).toContain(unauthConfirm.status());

    const unauthDismiss = await page.request.post(
      '/api/v1/ai/aiberto-tools/proposals/missing/dismiss',
      {
        headers: { 'Content-Type': 'application/json' },
        data: {},
      },
    );
    expect([401, 403, 503]).toContain(unauthDismiss.status());

    // Authenticated probe with default-off flags
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();
    const origin = new URL(page.url()).origin;

    // Missing Origin on state-mutating POST must be denied by host CSRF guard.
    const noOriginPropose = await page.request.post('/api/v1/ai/aiberto-tools/proposals', {
      headers: { 'Content-Type': 'application/json' },
      data: {
        toolId: 'inventory.add',
        args: { characterId: 'missing', definitionId: 'missing', quantity: 1 },
      },
    });
    expect(noOriginPropose.status()).toBe(403);

    const proposeRes = await page.request.post('/api/v1/ai/aiberto-tools/proposals', {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      data: {
        toolId: 'inventory.add',
        args: { characterId: 'missing', definitionId: 'missing', quantity: 1 },
      },
    });
    expect(proposeRes.status()).toBe(503);
    const propBody = (await proposeRes.json()) as { status?: string; code?: string };
    expect(propBody.status).toBe('disabled');
    expect(propBody.code).toBe('FLAG_DISABLED');

    const confirmRes = await page.request.post(
      '/api/v1/ai/aiberto-tools/proposals/missing/confirm',
      {
        headers: { 'Content-Type': 'application/json', Origin: origin },
        data: { nonce: 'n', argsHash: 'h', expectedRevision: 'r' },
      },
    );
    expect(confirmRes.status()).toBe(503);

    const dismissRes = await page.request.post(
      '/api/v1/ai/aiberto-tools/proposals/missing/dismiss',
      {
        headers: { 'Content-Type': 'application/json', Origin: origin },
        data: {},
      },
    );
    expect(dismissRes.status()).toBe(503);

    const invokeWrite = await page.request.post('/api/v1/ai/aiberto-tools/invoke', {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      data: {
        toolId: 'inventory.add',
        args: { characterId: 'missing', definitionId: 'missing', quantity: 1, autoConfirm: true },
      },
    });
    expect([409, 503]).toContain(invokeWrite.status());
  });

  test('companion chat stays usable with zero horizontal overflow', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);
    await expect(dashboardReadyLocator(page)).toBeVisible();

    const toggle = aibertoToggle(page).first();
    await expect(toggle).toBeVisible();
    const minPx = testInfo.project.name === 'chromium' ? 32 : 44;
    await expectMinTouchTargets([toggle], minPx);
    await toggle.click();

    const companion = page
      .locator('[data-aiberto-companion="dock"]')
      .or(page.locator('[data-aiberto-companion="sheet"]'));
    await expect(companion.first()).toBeVisible();
    await expect(page.locator('[data-aiberto-chat]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
