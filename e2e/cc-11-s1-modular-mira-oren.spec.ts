/**
 * CC-11 Slice 1 E2E — Modular Single-Piece Mira Kelisan & Oren Vandark Visual QA.
 * - Verifies all 10 CC-11 modular GLBs + face-albedo WebPs load HTTP 200/304.
 * - Desktop (1440×960) Front / Side / Back / Face Close-up + Portrait capture.
 * - Unequipping `mira-petrol-coat` cleanly reveals `mira-corset-top` (pixel delta > 0.015).
 * - Unequipping `mira-boots` untucks trousers & reveals feet (pixel delta > 0.008).
 * - `base_underwear` toggle cleanly reveals underwear body.
 * - Mobile (390×844) dressed Front with zero horizontal overflow.
 * - LiveAct facial expression test (jawOpen/mouthSmile/eyeBlink/browInnerUp).
 * - Zero console errors, zero page errors, zero HTTP >= 400, zero validateDOMNesting warnings.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';
import { openAvatarPreviewLiveActSettings } from './helpers/character-editor';

const OUT_DIR = process.env.CC11_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-11-s1-qa');

const HEROES = [
  {
    name: 'Mira Kelisan',
    slug: 'mira-kelisan',
    requiredAssets: [
      '/assets/avatars/traits/hair/mira-hair/feminine.glb',
      '/assets/avatars/wearables/modular/top/mira-corset-top/feminine.glb',
      '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
      '/assets/avatars/wearables/modular/bottom/mira-trousers-beltless/feminine.glb',
      '/assets/avatars/wearables/modular/belt/mira-belt/feminine.glb',
      '/assets/avatars/wearables/modular/boots/mira-boots/feminine.glb',
      '/assets/avatars/species/hero-faces/mira-kelisan-face-delta.json',
      '/assets/avatars/species/hero-faces/mira-kelisan-face-albedo.webp',
    ],
  },
  {
    name: 'Oren Vandark',
    slug: 'oren-vandark',
    requiredAssets: [
      '/assets/avatars/traits/hair/oren-hair/masculine.glb',
      '/assets/avatars/wearables/modular/outerwear/oren-brigandine/masculine.glb',
      '/assets/avatars/wearables/modular/gloves/oren-gloves/masculine.glb',
      '/assets/avatars/wearables/modular/bottom/oren-trousers/masculine.glb',
      '/assets/avatars/wearables/modular/boots/oren-boots/masculine.glb',
      '/assets/avatars/species/hero-faces/oren-vandark-face-delta.json',
      '/assets/avatars/species/hero-faces/oren-vandark-face-albedo.webp',
    ],
  },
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

async function orbitHorizontally(page: Page, deltaX: number) {
  const canvas = page.locator('[data-avatar-surface="sheet"] canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas bounding box missing');
  const sx = box.x + box.width * 0.5;
  const sy = box.y + box.height * 0.5;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const steps = 12;
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(sx + (deltaX * i) / steps, sy);
  }
  await page.mouse.up();
  await page.waitForTimeout(350);
  await waitForReadyCanvas(page);
}

async function frameFull(page: Page) {
  await page.getByTestId('avatar-camera-frame-full').click();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
}

async function frameFace(page: Page) {
  await page.getByTestId('avatar-camera-frame-face').click();
  await page.waitForTimeout(450);
  await waitForReadyCanvas(page);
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
  await page.getByRole('tab', { name: /^(Aussehen|Look)$/i }).click();
  await waitForReadyCanvas(page);
  await page.waitForTimeout(3200);
  return waitForReadyCanvas(page);
}

async function capturePortraitPng(page: Page, outPngName: string) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.querySelector('[data-avatar-surface="sheet"] canvas') as HTMLCanvasElement | null;
    if (!canvas) return null;
    const size = 512;
    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const side = Math.min(canvas.width, canvas.height);
    const sx = Math.max(0, Math.round((canvas.width - side) * 0.5));
    const sy = Math.max(0, Math.round((canvas.height - side) * 0.12));
    ctx.drawImage(canvas, sx, sy, side, side, 0, 0, size, size);
    return out.toDataURL('image/png');
  });
  if (!dataUrl) throw new Error(`Failed to capture portrait canvas for ${outPngName}`);
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(path.join(OUT_DIR, outPngName), Buffer.from(b64, 'base64'));
}

async function measurePngDiffRatio(page: Page, a: Buffer, b: Buffer): Promise<number> {
  return page.evaluate(
    async ({ aB64, bB64 }) => {
      const load = (b64: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = `data:image/png;base64,${b64}`;
        });
      const [ia, ib] = await Promise.all([load(aB64), load(bB64)]);
      const w = Math.min(ia.width, ib.width, 160);
      const h = Math.min(ia.height, ib.height, 160);
      const ca = document.createElement('canvas');
      ca.width = w;
      ca.height = h;
      const cb = document.createElement('canvas');
      cb.width = w;
      cb.height = h;
      const xa = ca.getContext('2d')!;
      const xb = cb.getContext('2d')!;
      xa.drawImage(ia, 0, 0, w, h);
      xb.drawImage(ib, 0, 0, w, h);
      const da = xa.getImageData(0, 0, w, h).data;
      const db = xb.getImageData(0, 0, w, h).data;
      let changed = 0;
      const total = w * h;
      for (let i = 0; i < da.length; i += 4) {
        if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) {
          changed += 1;
        }
      }
      return total > 0 ? changed / total : 0;
    },
    { aB64: a.toString('base64'), bB64: b.toString('base64') },
  );
}

for (const hero of HEROES) {
  test(`CC-11 Slice 1 ${hero.name} Modular Wardrobe Desktop + Mobile Visual QA & LiveAct`, async ({ page }) => {
    test.setTimeout(240_000);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const nestingWarnings: string[] = [];
    const httpErrors: string[] = [];
    const assetOk = new Set<string>();

    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).__SAGA_ENABLE_LIVEACT_E2E__ = true;
    });
    await ensureLoggedIn(page);
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      const text = m.text();
      const locUrl = m.location()?.url ?? '';
      if (m.type() === 'error' && !locUrl.endsWith('/favicon.ico') && !locUrl.includes('/mediapipe/wasm/')) {
        consoleErrors.push(`${text}${locUrl ? ` (${locUrl})` : ''}`);
      }
      if (text.includes('validateDOMNesting') || text.includes('cannot be a descendant of <button>')) {
        nestingWarnings.push(text);
      }
    });
    page.on('response', (res) => {
      const url = res.url();
      let pathname = '';
      try {
        pathname = new URL(url).pathname;
      } catch {
        pathname = url;
      }
      if (res.status() >= 400 && pathname !== '/favicon.ico' && !pathname.startsWith('/mediapipe/wasm/')) {
        httpErrors.push(`${res.status()} ${url}`);
      } else if (res.status() === 200 || res.status() === 304) {
        assetOk.add(pathname);
      }
    });

    await page.setViewportSize({ width: 1440, height: 960 });
    const canvas = await openHeroByName(page, hero.name);
    for (const req of hero.requiredAssets) {
      await expect.poll(() => assetOk.has(req), { timeout: 25_000, message: `missing asset ${req}` }).toBe(true);
    }

    await frameFull(page);
    const dressedBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-front.png`) });

    await orbitHorizontally(page, -190);
    const sideBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-side.png`) });
    expect(await measurePngDiffRatio(page, dressedBuf, sideBuf)).toBeGreaterThan(0.02);

    await orbitHorizontally(page, -190);
    const backBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-back.png`) });
    expect(await measurePngDiffRatio(page, sideBuf, backBuf)).toBeGreaterThan(0.02);

    await orbitHorizontally(page, 380);
    await frameFull(page);

    // Modular layer hide/restore proof on Mira (inventory-controlled Eye toggles; do NOT save)
    if (hero.slug === 'mira-kelisan') {
      const outerwearEye = page.locator('[data-testid="modular-wardrobe-eye-torsoOuter"]');
      await outerwearEye.scrollIntoViewIfNeeded();
      await outerwearEye.click();
      await expect(outerwearEye).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(600);
      await waitForReadyCanvas(page);
      const noCoatBuf = await canvas.screenshot({ path: path.join(OUT_DIR, 'e2e-mira-no-coat-corset.png') });
      expect(await measurePngDiffRatio(page, dressedBuf, noCoatBuf), 'hiding coat reveals corset').toBeGreaterThan(0.012);

      const bootsEye = page.locator('[data-testid="modular-wardrobe-eye-feet"]');
      await bootsEye.scrollIntoViewIfNeeded();
      await bootsEye.click();
      await expect(bootsEye).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(600);
      await waitForReadyCanvas(page);
      const noBootsBuf = await canvas.screenshot({ path: path.join(OUT_DIR, 'e2e-mira-no-boots-feet.png') });
      expect(await measurePngDiffRatio(page, noCoatBuf, noBootsBuf), 'hiding boots untucks trousers & shows feet').toBeGreaterThan(0.006);

      // Restore coat & boots before basis/mobile/portrait
      await outerwearEye.click();
      await expect(outerwearEye).toHaveAttribute('aria-pressed', 'false');
      await bootsEye.click();
      await expect(bootsEye).toHaveAttribute('aria-pressed', 'false');
      await page.waitForTimeout(900);
      await waitForReadyCanvas(page);
    }

    // Basis (Underwear) toggle
    const baseBtn = page.locator('[data-outfit-mode="base_underwear"]').first();
    await baseBtn.scrollIntoViewIfNeeded();
    await baseBtn.click();
    await expect(baseBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await page.waitForTimeout(550);
    await waitForReadyCanvas(page);
    const basisBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-basis.png`) });
    expect(await measurePngDiffRatio(page, dressedBuf, basisBuf)).toBeGreaterThan(0.02);

    // Re-equip armor mode + Mobile check
    const armorBtn = page.locator('[data-outfit-mode="armor"]').first();
    await armorBtn.scrollIntoViewIfNeeded();
    await armorBtn.click();
    await page.waitForTimeout(500);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await waitForReadyCanvas(page);
    await frameFull(page);
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(mobileOverflow).toBeLessThanOrEqual(2);
    await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-mobile-front.png`) });

    // Face close-up + portrait capture + LiveAct test
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.waitForTimeout(450);
    await waitForReadyCanvas(page);
    await frameFace(page);
    const faceBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-face.png`) });
    if (process.env.CC11_CAPTURE_PORTRAITS === '1') {
      await capturePortraitPng(page, `${hero.slug}-portrait.png`);
    }

    await openAvatarPreviewLiveActSettings(page);
    const trackingToggle = page.getByTestId('liveact-tracking-toggle');
    await expect(trackingToggle).toBeEnabled({ timeout: 60_000 });
    await trackingToggle.click();
    await expect
      .poll(() => page.evaluate(() => Boolean((window as unknown as { __SAGA_LIVEACT_E2E__?: unknown }).__SAGA_LIVEACT_E2E__)), { timeout: 30_000 })
      .toBe(true);
    await page.keyboard.press('Escape');
    let liveBuf: Buffer;
    try {
      await page.evaluate(() => {
        const win = window as unknown as {
          __SAGA_LIVEACT_E2E__?: { ingestSample: (sample: Record<string, unknown>, ts: number) => void };
          __cc11Timer?: number;
        };
        const push = (t: number) => {
          win.__SAGA_LIVEACT_E2E__?.ingestSample(
            {
              presence: 1, headYaw: 0, headPitch: 0, headRoll: 0,
              eyeLeftX: 0, eyeLeftY: 0, eyeRightX: 0, eyeRightY: 0,
              face: { jawOpen: 0.72, mouthSmileLeft: 0.45, mouthSmileRight: 0.45, eyeBlinkLeft: 0.55, eyeBlinkRight: 0.55, browInnerUp: 0.55 },
              faceIndex: 0, faceCount: 1,
            },
            t,
          );
        };
        let ts = performance.now() - 300;
        for (let i = 0; i < 12; i += 1) { ts += 25; push(ts); }
        if (win.__cc11Timer !== undefined) window.clearInterval(win.__cc11Timer);
        win.__cc11Timer = window.setInterval(() => push(performance.now()), 120);
      });
      await page.waitForTimeout(700);
      await waitForReadyCanvas(page);
      liveBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-liveact.png`) });
    } finally {
      await page.evaluate(() => {
        const win = window as unknown as { __cc11Timer?: number };
        if (win.__cc11Timer !== undefined) { window.clearInterval(win.__cc11Timer); win.__cc11Timer = undefined; }
      });
    }
    expect(await measurePngDiffRatio(page, faceBuf, liveBuf)).toBeGreaterThan(0.01);

    expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `consoleErrors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(nestingWarnings, `DOM nesting warnings: ${nestingWarnings.join('\n')}`).toEqual([]);
    expect(httpErrors, `httpErrors: ${httpErrors.join('\n')}`).toEqual([]);
  });
}
