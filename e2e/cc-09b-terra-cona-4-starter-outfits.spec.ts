/**
 * CC-09B E2E — Terra Cona 4 Canonical Heroes Removable Starter Outfits Visual QA & Contract Spec.
 * - Verifies all 4 starter outfits load via HTTP 200/304 with zero console/page/HTTP errors:
 *   - Mira Kelisan -> `mira-coat/feminine.glb`
 *   - Oren Vandark -> `oren-brigandine/masculine.glb`
 *   - Brenna Steelsong -> `brenna-cuirass/feminine.glb` (keeps arm & neck rune tattoos visible!)
 *   - Selino Drae -> `selino-diplomat/masculine.glb`
 * - Captures Front (0°), 3/4 (~45°), Back (180°) DRESSED + Undressed (`data-outfit-mode="base_underwear"`)
 *   screenshots for all 4 heroes plus `/library/player-characters`.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';

const OUT_DIR =
  process.env.CC09B_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-09b-qa');

const HEROES = [
  { name: 'Mira Kelisan', slug: 'mira-kelisan', outfitUrl: '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb' },
  { name: 'Oren Vandark', slug: 'oren-vandark', outfitUrl: '/assets/avatars/wearables/modular/outerwear/oren-brigandine/masculine.glb' },
  { name: 'Brenna Steelsong', slug: 'brenna-steelsong', outfitUrl: '/assets/avatars/wearables/modular/outerwear/brenna-chestplate/feminine.glb' },
  { name: 'Selino Drae', slug: 'selino-drae', outfitUrl: '/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb' },
] as const;

test.use({
  viewport: { width: 1440, height: 960 },
  contextOptions: { permissions: ['camera'] },
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--enable-unsafe-swiftshader',
    ],
  },
});

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      ),
  );
  return viewer.locator('canvas').first();
}

async function flushFrames(page: Page) {
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

async function orbitHorizontally(page: Page, deltaX: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  const sx = box.x + box.width * 0.5;
  const sy = box.y + box.height * 0.5;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = 4;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / steps, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(150);
  await flushFrames(page);
}

async function frameFull(page: Page) {
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(200);
  await flushFrames(page);
}

async function openHeroByName(page: Page, targetName: string) {
  await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(targetName).first()).toBeVisible({ timeout: 30_000 });
  const opened = await page.evaluate((name) => {
    const btns = Array.from(document.querySelectorAll('[data-library-character-open]')) as HTMLElement[];
    for (const btn of btns) {
      let cur: HTMLElement | null = btn.parentElement;
      let card: HTMLElement | null = null;
      while (cur && cur !== document.body) {
        if (cur.querySelectorAll('[data-library-character-open]').length === 1) card = cur;
        else break;
        cur = cur.parentElement;
      }
      if (card?.textContent?.includes(name)) {
        btn.click();
        return true;
      }
    }
    return false;
  }, targetName);
  expect(opened, `open button missing for ${targetName}`).toBe(true);
  await expect(page.locator('#name')).toHaveValue(targetName, { timeout: 30_000 });
  await page.getByRole('tab', { name: /^(Aussehen|Look)$/i }).click({ timeout: 30_000 });
  const canvas = await waitForReadyCanvas(page);
  await page.waitForTimeout(800);
  return canvas;
}

async function runHeroBatch(
  page: Page,
  heroes: ReadonlyArray<(typeof HEROES)[number]>,
  includeLibrary: boolean,
) {
  test.setTimeout(240_000);
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const httpErrors: string[] = [];
  const assetOk = new Set<string>();

  await ensureLoggedIn(page);
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('response', (res) => {
    const url = res.url();
    let pathname = '';
    try {
      pathname = new URL(url).pathname;
    } catch {
      pathname = url;
    }
    if (res.status() >= 400 && pathname !== '/favicon.ico') {
      httpErrors.push(`${res.status()} ${url}`);
    } else if (res.status() === 200 || res.status() === 304) {
      assetOk.add(pathname);
    }
  });

  if (includeLibrary) {
    // Library screenshot
    await page.goto('/library/player-characters', { waitUntil: 'domcontentloaded' });
    for (const hero of HEROES) {
      await expect(page.getByText(hero.name).first()).toBeVisible({ timeout: 30_000 });
    }
    await expect
      .poll(
        async () =>
          page.evaluate((slugs) => {
            const imgs = Array.from(document.querySelectorAll('img')).filter(
              (i) => i.complete && i.naturalWidth > 0,
            );
            return slugs.every((slug) =>
              imgs.some((i) => i.src.includes(`/portraits/${slug}.webp`)),
            );
          }, HEROES.map((h) => h.slug)),
        { timeout: 15_000 },
      )
      .toBe(true);
    await page.screenshot({ path: path.join(OUT_DIR, 'library-4-heroes.png') });
  }

  for (const hero of heroes) {
    const canvas = await openHeroByName(page, hero.name);
    await expect
      .poll(() => assetOk.has(hero.outfitUrl), { timeout: 20_000 })
      .toBe(true);
    if (hero.slug === 'brenna-steelsong') {
      await expect
        .poll(() => assetOk.has('/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png'), {
          timeout: 15_000,
        })
        .toBe(true);
    }

    // Dressed Front (0°)
    await frameFull(page);
    const dressedBuf = await canvas.screenshot({
      path: path.join(OUT_DIR, `${hero.slug}-dressed-000.png`),
    });

    // Dressed 3/4 (~45°)
    await orbitHorizontally(page, -95);
    await canvas.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-dressed-045.png`) });

    // Dressed Back (~180°)
    await orbitHorizontally(page, -285);
    await canvas.screenshot({ path: path.join(OUT_DIR, `${hero.slug}-dressed-180.png`) });

    // Reset front + toggle Undressed (`base_underwear` mode)
    await orbitHorizontally(page, 380);
    await frameFull(page);
    const baseBtn = page.locator('[data-outfit-mode="base_underwear"]').first();
    await baseBtn.scrollIntoViewIfNeeded();
    await expect(baseBtn).toBeVisible({ timeout: 10_000 });
    await baseBtn.click();
    await expect(baseBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await page.waitForTimeout(300);
    await flushFrames(page);
    const undressedBuf = await canvas.screenshot({
      path: path.join(OUT_DIR, `${hero.slug}-undressed-000.png`),
    });
    expect(
      Buffer.compare(dressedBuf, undressedBuf),
      `${hero.name} undressed screenshot must differ from dressed screenshot`,
    ).not.toBe(0);

    expect(pageErrors, `${hero.name} pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `${hero.name} consoleErrors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(httpErrors, `${hero.name} httpErrors: ${httpErrors.join('\n')}`).toEqual([]);
  }
}

test('CC-09B Terra Cona starter outfits (Library, Mira & Oren)', async ({ page }) => {
  await runHeroBatch(page, HEROES.slice(0, 2), true);
});

test('CC-09B Terra Cona starter outfits (Brenna & Selino)', async ({ page }) => {
  await runHeroBatch(page, HEROES.slice(2, 4), false);
});
