/**
 * E2E verification for Issue #1552:
 *  - GM Session Lobby LAN-QR card (local-only -> open -> SVG QR #FFFFFF quiet zone -> enlarged dialog -> close)
 *  - Desktop 1440×900 (Dark Tief-Obsidian & Light Warmes Papier)
 *  - Mobile 390×844 touch/coarse: /join/:code prefill + zero overflow + >=44px touch targets
 *  - Mobile /settings/appearance: automatic Lite default + manual override persistence across reload
 *
 * Location: e2e/lan-qr-join-mobile-lite.spec.ts
 */
import { test, expect, type Page } from '@playwright/test';
import { ensureLoggedIn } from './helpers/auth';
import { expectMinTouchTargets, expectNoHorizontalOverflow } from './helpers/adaptive-ui-quality';
import { seedAibertoHatched } from './helpers/aiberto-prefs';

async function applyTheme(page: Page, theme: 'dark' | 'light') {
  await page.evaluate((next) => {
    localStorage.setItem('sagatree-theme', next);
    localStorage.setItem('theme', next);
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(next);
    root.setAttribute('data-theme', next);
  }, theme);
  await page.waitForTimeout(200);
}

test.describe('LAN QR Join & Mobile Lite (#1552)', () => {
  test.use({ locale: 'de-DE' });

  test('desktop lobby LAN QR lifecycle + mobile /join/:code & automatic Lite settings', async ({
    browser,
    page,
  }, testInfo) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedAibertoHatched(page);
    await ensureLoggedIn(page);

    // 1. Provision a real remote-owned saga + play session via Host API (MIG-015 GM parity).
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const lobbyRoute = await page.evaluate(async () => {
      const ts = Date.now();
      const projRes = await fetch('/api/v1/projects', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: `WLAN QR Saga ${ts}` }),
      });
      if (!projRes.ok) {
        throw new Error(`POST /api/v1/projects failed: ${projRes.status} ${await projRes.text()}`);
      }
      const projJson = (await projRes.json()) as {
        project: { id?: string; projectId?: string; publicId?: string };
      };
      const projectId = projJson.project.id ?? projJson.project.projectId ?? '';
      const sagaPublicId = projJson.project.publicId ?? '';
      if (!projectId || !sagaPublicId) {
        throw new Error(`Missing projectId/publicId: ${JSON.stringify(projJson)}`);
      }
      const sessRes = await fetch('/api/v1/sessions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectId, name: `WLAN QR E2E ${ts}` }),
      });
      if (!sessRes.ok) {
        throw new Error(`POST /api/v1/sessions failed: ${sessRes.status} ${await sessRes.text()}`);
      }
      const sessJson = (await sessRes.json()) as {
        session: { sessionId: string; publicId: string };
      };
      return {
        sessionId: sessJson.session.sessionId,
        sagaPublicId,
        sessionPublicId: sessJson.session.publicId,
      };
    });

    const lobbyUrl = `/sagas/${lobbyRoute.sagaPublicId}/sessions/${lobbyRoute.sessionPublicId}/lobby`;
    await page.goto(lobbyUrl, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-au-surface="session-lobby"]')).toBeVisible({ timeout: 25_000 });
    const lanCard = page.locator('[data-session-lan-join-card]');
    await expect(lanCard).toBeVisible({ timeout: 15_000 });
    await expect(lanCard).toHaveAttribute('data-lan-join-status', 'local-only');
    await expect(lanCard).toContainText('Nur lokal');

    // 1b. Real loopback host (127.0.0.1) fails closed with actionable guidance & 409 on /open
    await expect(lanCard.locator('[data-lan-join-config-guidance]')).toBeVisible();
    await expect(lanCard.locator('[data-lan-join-open]')).toBeDisabled();
    const loopbackOpenStatus = await page.evaluate(async (sid) => {
      const r = await fetch(`/api/v1/ops/lan-join/${encodeURIComponent(sid)}/open`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      return { status: r.status, body: await r.json() };
    }, lobbyRoute.sessionId);
    expect(loopbackOpenStatus.status).toBe(409);
    expect(loopbackOpenStatus.body.error).toBe('LAN_LISTENER_LOCAL_ONLY');

    // 2. Simulate LAN-reachable host (0.0.0.0 + RFC-1918 IP) to verify full QR lifecycle & visuals
    const simCodeRaw = 'SSXU2VNS';
    const simCodeFmt = 'SSXU-2VNS';
    const simIp = '192.168.178.42';
    let simOpen = false;
    await page.route(`**/api/v1/ops/lan-join/${lobbyRoute.sessionId}**`, async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (method === 'POST' && url.endsWith('/open')) simOpen = true;
      if (method === 'POST' && url.endsWith('/close')) simOpen = false;
      const expiresAt = simOpen ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: simOpen ? 'lan-open' : 'local-only',
          sessionId: lobbyRoute.sessionId,
          joinCode: simOpen ? simCodeFmt : null,
          joinUrl: simOpen ? `http://${simIp}:3004/join/${simCodeRaw}` : null,
          localUrl: simOpen ? `http://localhost:3004/join/${simCodeRaw}` : null,
          lanIp: simIp,
          availableIps: [{ interfaceName: 'en0', address: simIp, virtual: false }],
          port: 3004,
          expiresAt,
          ttlSecondsRemaining: simOpen ? 900 : null,
          lanReachable: true,
          bindHost: '0.0.0.0',
          unavailableReason: null,
        }),
      });
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(lanCard).toBeVisible({ timeout: 20_000 });
    await expect(lanCard.locator('[data-lan-join-open]')).toBeEnabled();

    // Open LAN join -> verify SVG QR with white quiet zone, formatted code, URL
    await lanCard.locator('[data-lan-join-open]').click();
    await expect(lanCard).toHaveAttribute('data-lan-join-status', 'lan-open', { timeout: 15_000 });
    await expect(lanCard).toContainText('Im WLAN offen');

    const qrSvg = lanCard.locator('[data-qr-code-svg]');
    await expect(qrSvg).toBeVisible();
    await expect(qrSvg.locator('[data-qr-quiet-rect]')).toHaveAttribute('fill', '#FFFFFF');

    const codeText = (await lanCard.locator('[data-lan-join-code]').innerText()).trim();
    expect(codeText).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const urlText = (await lanCard.locator('[data-lan-join-url]').innerText()).trim();
    expect(urlText).toContain(`/join/${codeText.replace('-', '')}`);

    await lanCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: testInfo.outputPath('desktop-dark-lan-open.png'),
      fullPage: false,
    });

    // 3. Expand QR dialog -> verify large 260px QR SVG
    await lanCard.locator('[data-lan-join-expand]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const bigQr = dialog.locator('[data-qr-code-svg]');
    await expect(bigQr).toHaveAttribute('width', '260');
    await expect(bigQr.locator('[data-qr-quiet-rect]')).toHaveAttribute('fill', '#FFFFFF');
    await page.waitForTimeout(200);
    await page.screenshot({
      path: testInfo.outputPath('desktop-dark-qr-dialog.png'),
      fullPage: false,
    });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // 4. Light theme (Warmes Papier) check — QR quiet zone stays #FFFFFF
    await applyTheme(page, 'light');
    await lanCard.scrollIntoViewIfNeeded();
    await expect(qrSvg.locator('[data-qr-quiet-rect]')).toHaveAttribute('fill', '#FFFFFF');
    await page.screenshot({
      path: testInfo.outputPath('desktop-light-lan-open.png'),
      fullPage: false,
    });

    // 5. Close access -> returns to local-only
    await lanCard.locator('[data-lan-join-close]').click();
    await expect(lanCard).toHaveAttribute('data-lan-join-status', 'local-only', { timeout: 15_000 });
    await expect(lanCard).toContainText('Nur lokal');

    // 6. Mobile 390x844 touch + coarse pointer context reusing GM auth state
    const storageState = await page.context().storageState();
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: 'de-DE',
      storageState,
    });
    const mobilePage = await mobileContext.newPage();
    try {
      await mobilePage.addInitScript(() => {
        const origMatchMedia = window.matchMedia.bind(window);
        window.matchMedia = (query: string) => {
          if (query === '(pointer: coarse)') {
            return {
              matches: true,
              media: query,
              onchange: null,
              addListener: () => {},
              removeListener: () => {},
              addEventListener: () => {},
              removeEventListener: () => {},
              dispatchEvent: () => false,
            } as MediaQueryList;
          }
          return origMatchMedia(query);
        };
      });
      await seedAibertoHatched(mobilePage);

      const joinPathCode = codeText.replace('-', '');
      await mobilePage.goto(`/join/${joinPathCode}`, { waitUntil: 'domcontentloaded' });
      await expect(mobilePage.locator('[data-au-surface="session-join"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(mobilePage.locator('#code')).toHaveValue(joinPathCode);
      await expectNoHorizontalOverflow(mobilePage);
      await expectMinTouchTargets(
        [
          mobilePage.locator('[data-session-join-tab="join"]'),
          mobilePage.locator('[data-join-with-character]'),
        ],
        44,
      );
      await applyTheme(mobilePage, 'dark');
      await mobilePage.screenshot({
        path: testInfo.outputPath('mobile-dark-join-prefilled.png'),
        fullPage: false,
      });

      // Mobile /settings/appearance: automatic Lite default + manual override persistence
      await mobilePage.goto('/settings/appearance', { waitUntil: 'domcontentloaded' });
      await expect(mobilePage.locator('[data-graphics-quality-settings]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(mobilePage.locator('[data-graphics-quality-resolved]')).toHaveAttribute(
        'data-graphics-quality-resolved',
        'lite',
      );
      await expect(mobilePage.locator('[data-graphics-quality-mobile-detected]')).toBeVisible();
      await expectNoHorizontalOverflow(mobilePage);
      await expectMinTouchTargets(
        [
          mobilePage.locator('[data-graphics-quality-option="auto"]'),
          mobilePage.locator('[data-graphics-quality-option="lite"]'),
          mobilePage.locator('[data-graphics-quality-option="balanced"]'),
          mobilePage.locator('[data-graphics-quality-option="high"]'),
        ],
        44,
      );
      await applyTheme(mobilePage, 'light');
      await mobilePage.locator('[data-graphics-quality-settings]').scrollIntoViewIfNeeded();
      await mobilePage.waitForTimeout(200);
      await mobilePage.screenshot({
        path: testInfo.outputPath('mobile-light-appearance-lite.png'),
        fullPage: false,
      });

      // Manual override persists across reload
      await mobilePage.locator('[data-graphics-quality-option="balanced"]').click();
      await expect(mobilePage.locator('[data-graphics-quality-resolved]')).toHaveAttribute(
        'data-graphics-quality-resolved',
        'balanced',
      );
      await mobilePage.reload({ waitUntil: 'domcontentloaded' });
      await expect(mobilePage.locator('[data-graphics-quality-resolved]')).toHaveAttribute(
        'data-graphics-quality-resolved',
        'balanced',
        { timeout: 20_000 },
      );
    } finally {
      await mobileContext.close();
    }
  });
});
