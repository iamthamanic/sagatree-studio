import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { waitAtlas3dReady } from './helpers/atlas-host';
import { ensureLoggedIn } from './helpers/auth';

const SHOT_DIR = process.env.ATLAS_UX_SHOT_DIR
  ? path.resolve(process.env.ATLAS_UX_SHOT_DIR)
  : null;

async function setThemeMode(page: Page, mode: 'dark' | 'light'): Promise<void> {
  await page.evaluate((m) => {
    window.localStorage.setItem('sagatree-theme', m);
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(m);
  }, mode);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function assertStickyHeaderPinnedAfterScroll(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const scrollEl = document.querySelector<HTMLElement>('[data-atlas-tools-scroll]');
    const stickyEl = document.querySelector<HTMLElement>('[data-atlas-drawer-sticky-header]');
    const transformBar = document.querySelector<HTMLElement>('[data-atlas-transform-bar]');
    const tabList = document.querySelector<HTMLElement>('[data-atlas-tools-tablist]');
    if (!scrollEl || !stickyEl || !transformBar || !tabList) return null;
    scrollEl.scrollTop = scrollEl.scrollHeight;
    const sRect = scrollEl.getBoundingClientRect();
    const hRect = stickyEl.getBoundingClientRect();
    const tRect = transformBar.getBoundingClientRect();
    const lRect = tabList.getBoundingClientRect();
    const bg = getComputedStyle(stickyEl).backgroundColor;
    return {
      maxScroll: scrollEl.scrollHeight - scrollEl.clientHeight,
      scrollTop: scrollEl.scrollTop,
      scrollTopEdge: sRect.top,
      stickyTopEdge: hRect.top,
      transformTopEdge: tRect.top,
      transformBottomEdge: tRect.bottom,
      tabListTopEdge: lRect.top,
      tabListBottomEdge: lRect.bottom,
      stickyBg: bg,
    };
  });
  expect(result, `${label}: sticky header elements must exist`).not.toBeNull();
  expect(result!.maxScroll, `${label}: panel must be genuinely scrollable`).toBeGreaterThan(20);
  expect(result!.scrollTop, `${label}: scroll must advance`).toBeGreaterThan(10);
  expect(
    Math.abs(result!.stickyTopEdge - result!.scrollTopEdge),
    `${label}: sticky header must stay pinned at drawer top edge`,
  ).toBeLessThanOrEqual(2);
  expect(
    result!.transformTopEdge,
    `${label}: transform bar must stay visible inside drawer top`,
  ).toBeGreaterThanOrEqual(result!.scrollTopEdge - 2);
  expect(
    result!.tabListTopEdge,
    `${label}: tablist must sit below transform bar`,
  ).toBeGreaterThanOrEqual(result!.transformBottomEdge - 2);
  expect(
    result!.stickyBg.startsWith('rgb(') ||
      (result!.stickyBg.startsWith('rgba(') && /,\s*1\)$/.test(result!.stickyBg)),
    `${label}: sticky header background must be opaque (got ${result!.stickyBg})`,
  ).toBe(true);
}

async function captureIfRequested(page: Page, fileName: string): Promise<void> {
  if (!SHOT_DIR) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({
    path: path.join(SHOT_DIR, fileName),
    fullPage: false,
    animations: 'disabled',
    timeout: 60_000,
  });
}

test('Atlas tools drawer UX: sticky transform & 4 work tabs, shortcuts, Top-HUD, Dark/Light & Mobile AU gates', async ({
  page,
}) => {
  test.skip(process.env.SAGATREE_BROWSER_E2E_HOST !== '1', 'Requires isolated host (npm run test:e2e)');
  test.setTimeout(240_000);

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      errors.push(`HTTP ${res.status()}: ${res.url()}`);
    }
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await ensureLoggedIn(page);
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  const origin = new URL(page.url()).origin;
  const provRes = await page.request.post('/api/v1/projects/provision-auenwelt', {
    headers: { Origin: origin },
    data: {},
  });
  expect([200, 201], await provRes.text()).toContain(provRes.status());
  const saga = (await provRes.json()) as { projectPublicId: string };

  await page.goto(`/sagas/${encodeURIComponent(saga.projectPublicId)}/world/map`, {
    waitUntil: 'domcontentloaded',
  });
  await waitAtlas3dReady(page);
  await setThemeMode(page, 'dark');

  // 1) Top-HUD must show `Draufsicht` once (no duplicate between surface & camera controls)
  const topBar = page.locator('[data-atlas-workstation-topbar]').first();
  await expect(topBar).toBeVisible();
  const topDownTexts = await topBar.getByRole('button', { name: 'Draufsicht', exact: true }).count();
  expect(topDownTexts, 'Top-HUD must show Draufsicht exactly once').toBe(1);

  // 2) Open #atlas-tools-drawer and verify sticky transform bar (5 tools) + 4 tabs
  await page.locator('[data-atlas-panel-fold="tools"]').first().click();
  const drawer = page.locator('#atlas-tools-drawer');
  await expect(drawer).toBeVisible({ timeout: 10_000 });

  const transformBar = drawer.locator('[data-atlas-transform-bar]');
  const tabList = drawer.locator('[data-atlas-tools-tablist]');
  await expect(transformBar).toBeVisible();
  await expect(tabList).toBeVisible();
  for (const id of ['hand', 'select', 'move', 'rotate', 'scale']) {
    const b = await transformBar.locator(`[data-atlas-3d-tool="${id}"]`).boundingBox();
    expect(b, `transform tool ${id}`).not.toBeNull();
    expect(b!.height, `transform tool ${id} >= 44px`).toBeGreaterThanOrEqual(44);
    expect(b!.width, `transform tool ${id} width >= 44px`).toBeGreaterThanOrEqual(44);
  }
  for (const tabId of ['landscape', 'city', 'play', 'world']) {
    const b = await tabList.locator(`[data-atlas-drawer-tab="${tabId}"]`).boundingBox();
    expect(b, `tab ${tabId}`).not.toBeNull();
    expect(b!.height, `tab ${tabId} >= 44px`).toBeGreaterThanOrEqual(44);
    expect(b!.width, `tab ${tabId} width >= 44px`).toBeGreaterThanOrEqual(44);
  }

  // 3) Click through all 4 tabs & verify expected content in each
  await expect(drawer.locator('[data-atlas-drawer-panel="landscape"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="height"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="road"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="zone"]')).toHaveCount(0);

  await tabList.locator('[data-atlas-drawer-tab="city"]').click();
  await expect(drawer.locator('[data-atlas-drawer-panel="city"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="zone"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="prop"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="stamp"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="eraser"]')).toBeVisible();
  await expect(drawer.locator('[data-terra-cona-asset-library]')).toBeVisible();
  await assertStickyHeaderPinnedAfterScroll(page, 'desktop-dark-city');
  await captureIfRequested(page, 'desktop-dark-city-scrolled.png');

  // Stamp placement must keep Stadt & Bau open instead of jumping to Spiel & Inspektor (Codex P2).
  await drawer.locator('[data-atlas-3d-tool="stamp"]').click();
  const canvasBox = await page.locator('canvas').first().boundingBox();
  if (canvasBox) {
    await page.mouse.click(canvasBox.x + canvasBox.width * 0.32, canvasBox.y + canvasBox.height * 0.52);
    await expect(drawer.locator('[data-atlas-drawer-panel="city"]')).toBeVisible();
    await expect(drawer.locator('[data-atlas-3d-tool="stamp"]')).toHaveAttribute('aria-pressed', 'true');
  }
  await transformBar.locator('[data-atlas-3d-tool="hand"]').click();

  await tabList.locator('[data-atlas-drawer-tab="play"]').click();
  await expect(drawer.locator('[data-atlas-drawer-panel="play"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="token"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-3d-tool="fog"]')).toBeVisible();

  await tabList.locator('[data-atlas-drawer-tab="world"]').click();
  await expect(drawer.locator('[data-atlas-drawer-panel="world"]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-atmosphere-panel]')).toBeVisible();
  await expect(drawer.locator('[data-atlas-drawer-graphics-quality]')).toBeVisible();

  // Switch graphics preset via drawer button & verify top-bar Radix Select stays in sync
  await drawer.locator('[data-atlas-drawer-graphics-preset="high"]').click();
  await expect(page.locator('[data-atlas-graphics-preset-select]').first()).toHaveAttribute(
    'data-atlas-graphics-preset-value',
    'high',
  );
  await drawer.locator('[data-atlas-drawer-graphics-preset="balanced"]').click({ timeout: 45_000 });
  await assertStickyHeaderPinnedAfterScroll(page, 'desktop-dark-world');
  await captureIfRequested(page, 'desktop-dark-world-scrolled.png');

  // 4) Keyboard tablist navigation (Home / ArrowRight / ArrowLeft / wrap / End) + shortcuts Q/W/E/T keep active tab
  const worldTab = tabList.locator('[data-atlas-drawer-tab="world"]');
  const landscapeTab = tabList.locator('[data-atlas-drawer-tab="landscape"]');
  const cityTab = tabList.locator('[data-atlas-drawer-tab="city"]');
  await worldTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(landscapeTab).toHaveAttribute('aria-selected', 'true');
  await expect(landscapeTab).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(worldTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(landscapeTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(cityTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(worldTab).toHaveAttribute('aria-selected', 'true');

  // Roving tabindex on transform toolbar
  const handBtn = transformBar.locator('[data-atlas-3d-tool="hand"]');
  await handBtn.focus();
  await page.keyboard.press('ArrowRight');
  await expect(transformBar.locator('[data-atlas-3d-tool="select"]')).toBeFocused();

  // Transform shortcuts must NOT jump away from `world` tab
  await page.keyboard.press('w');
  await expect(transformBar.locator('[data-atlas-3d-tool="move"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(worldTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('e');
  await expect(transformBar.locator('[data-atlas-3d-tool="rotate"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(worldTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('t');
  await expect(transformBar.locator('[data-atlas-3d-tool="scale"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(worldTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('q');
  await expect(handBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(worldTab).toHaveAttribute('aria-selected', 'true');

  // Still clickable after scrolling to bottom
  await transformBar.locator('[data-atlas-3d-tool="select"]').click();
  await expect(transformBar.locator('[data-atlas-3d-tool="select"]')).toHaveAttribute('aria-pressed', 'true');

  // 5) Desktop Light theme (`Warmes Papier`) scrolled check
  await setThemeMode(page, 'light');
  await cityTab.click();
  await assertStickyHeaderPinnedAfterScroll(page, 'desktop-light-city');
  await captureIfRequested(page, 'desktop-light-city-scrolled.png');

  // 6) Narrow pane (900x720) & 320px floor overflow check
  await page.setViewportSize({ width: 900, height: 720 });
  await page.waitForTimeout(250);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'narrow viewport must have zero horizontal overflow',
  ).toBe(true);

  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(200);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    '320px narrow floor must have zero horizontal overflow',
  ).toBe(true);

  // 7) Mobile (390x844) Dark + Light sticky & overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await setThemeMode(page, 'dark');
  await assertStickyHeaderPinnedAfterScroll(page, 'mobile-dark-city');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'mobile dark viewport must have zero horizontal overflow',
  ).toBe(true);
  await captureIfRequested(page, 'mobile-dark-city.png');

  await setThemeMode(page, 'light');
  await tabList.locator('[data-atlas-drawer-tab="world"]').click();
  await assertStickyHeaderPinnedAfterScroll(page, 'mobile-light-world');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'mobile light viewport must have zero horizontal overflow',
  ).toBe(true);
  await captureIfRequested(page, 'mobile-light-world.png');

  expect(errors, errors.join('\n')).toEqual([]);
});
