/**
 * CC-11 Slice 2 E2E — Brenna Steelsong (137 cm Dwarf), Selino Drae (198 cm Orc),
 * Live Cross-Wear Proof (`mira-petrol-coat` on Brenna, `oren-boots` on Selino),
 * and Oren `gloves` tuck + `casual` hide verification.
 *
 * - Verifies all 10 Slice 2 modular GLBs + face-albedo WebPs + tattoo mask load HTTP 200/304.
 * - Desktop (1440×960) Front / Side / Back / Face Close-up + Portrait & Hair thumb capture.
 * - Live Cross-Wear: mounts `mira-petrol-coat` on Dwarf Brenna & `oren-boots` on Orc Selino.
 * - Oren: toggles `gloves` off/on (pixel delta verified) & `casual` mode hides `oren-brigandine` (`isArmor: true`).
 * - `base_underwear` toggle cleanly reveals underwear body (Brenna's arm/neck rune tattoos remain visible!).
 * - Mobile (390×844) dressed Front with zero horizontal overflow.
 * - LiveAct facial expression test on Brenna & Selino.
 * - Zero console errors, zero page errors, zero HTTP >= 400, zero validateDOMNesting warnings.
 */
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ensureLoggedIn } from './helpers/auth';
import { openAvatarPreviewLiveActSettings } from './helpers/character-editor';

const OUT_DIR = process.env.CC11S2_OUT_DIR ?? path.join(process.cwd(), '.qa/runs/cc-11-s2-qa');

const HEROES = [
  {
    name: 'Brenna Steelsong',
    slug: 'brenna-steelsong',
    crossSlot: 'outerwear',
    crossEquipSlot: 'torsoOuter',
    crossPiece: 'mira-petrol-coat',
    crossUrl: '/assets/avatars/wearables/modular/outerwear/mira-petrol-coat/feminine.glb',
    restorePiece: 'brenna-chestplate',
    requiredAssets: [
      '/assets/avatars/traits/hair/brenna-hair/feminine.glb',
      '/assets/avatars/wearables/modular/top/brenna-doublet/feminine.glb',
      '/assets/avatars/wearables/modular/outerwear/brenna-chestplate/feminine.glb',
      '/assets/avatars/wearables/modular/bottom/brenna-trousers/feminine.glb',
      '/assets/avatars/wearables/modular/boots/brenna-boots/feminine.glb',
      '/assets/avatars/species/hero-faces/brenna-steelsong-face-delta.json',
      '/assets/avatars/species/hero-faces/brenna-steelsong-face-albedo.webp',
      '/assets/avatars/species/tattoo-maps/dwarven-arms-neck-mask.png',
    ],
  },
  {
    name: 'Selino Drae',
    slug: 'selino-drae',
    crossSlot: 'boots',
    crossEquipSlot: 'feet',
    crossPiece: 'oren-boots',
    crossUrl: '/assets/avatars/wearables/modular/boots/oren-boots/masculine.glb',
    restorePiece: 'selino-boots',
    requiredAssets: [
      '/assets/avatars/traits/hair/selino-hair/masculine.glb',
      '/assets/avatars/wearables/modular/top/selino-tunic/masculine.glb',
      '/assets/avatars/wearables/modular/outerwear/selino-coat/masculine.glb',
      '/assets/avatars/wearables/modular/bottom/selino-trousers/masculine.glb',
      '/assets/avatars/wearables/modular/boots/selino-boots/masculine.glb',
      '/assets/avatars/species/hero-faces/selino-drae-face-delta.json',
      '/assets/avatars/species/hero-faces/selino-drae-face-albedo.webp',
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

async function flushFrames(page: Page) {
  await expect(page.getByTestId('avatar-canvas-error')).toHaveCount(0);
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

async function waitForReadyCanvas(page: Page) {
  const viewer = page.locator('[data-avatar-surface="sheet"]').first();
  await expect(viewer).toBeVisible({ timeout: 30_000 });
  await expect(viewer).toHaveAttribute('data-avatar-use-webgl', 'true', { timeout: 30_000 });
  await expect(page.getByText(/3D-Runtime wird gestartet/i)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByText(/Lade .* …/i)).toHaveCount(0, { timeout: 60_000 });
  await flushFrames(page);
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

async function frameFace(page: Page) {
  await page.getByTestId('avatar-camera-frame-face').click();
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
  await waitForReadyCanvas(page);
  await page.waitForTimeout(4500);
  await flushFrames(page);
  return page.locator('[data-avatar-surface="sheet"] canvas').first();
}

async function capturePortraitPng(page: Page, outPngName: string, size = 512) {
  const dataUrl = await page.evaluate((sz) => {
    const canvas = document.querySelector('[data-avatar-surface="sheet"] canvas') as HTMLCanvasElement | null;
    if (!canvas) return null;
    const out = document.createElement('canvas');
    out.width = sz;
    out.height = sz;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const side = Math.min(canvas.width, canvas.height);
    const sx = Math.max(0, Math.round((canvas.width - side) * 0.5));
    const sy = Math.max(0, Math.round((canvas.height - side) * 0.12));
    ctx.drawImage(canvas, sx, sy, side, side, 0, 0, sz, sz);
    return out.toDataURL('image/png');
  }, size);
  if (!dataUrl) throw new Error(`Failed to capture canvas for ${outPngName}`);
  fs.writeFileSync(path.join(OUT_DIR, outPngName), Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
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
      const ca = document.createElement('canvas'); ca.width = w; ca.height = h;
      const cb = document.createElement('canvas'); cb.width = w; cb.height = h;
      const xa = ca.getContext('2d')!; const xb = cb.getContext('2d')!;
      xa.drawImage(ia, 0, 0, w, h); xb.drawImage(ib, 0, 0, w, h);
      const da = xa.getImageData(0, 0, w, h).data;
      const db = xb.getImageData(0, 0, w, h).data;
      let changed = 0;
      for (let i = 0; i < da.length; i += 4) {
        if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) {
          changed += 1;
        }
      }
      return w * h > 0 ? changed / (w * h) : 0;
    },
    { aB64: a.toString('base64'), bB64: b.toString('base64') },
  );
}

async function setupHeroMonitors(page: Page) {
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
    try { pathname = new URL(url).pathname; } catch { pathname = url; }
    if (res.status() >= 400 && pathname !== '/favicon.ico' && !pathname.startsWith('/mediapipe/wasm/')) {
      httpErrors.push(`${res.status()} ${url}`);
    } else if (res.status() === 200 || res.status() === 304) {
      assetOk.add(pathname);
    }
  });

  return { pageErrors, consoleErrors, nestingWarnings, httpErrors, assetOk };
}

for (const hero of HEROES) {
  test(`CC-11 Slice 2 ${hero.name} Modular Wardrobe, Cross-Wear & LiveAct`, async ({ page }) => {
    test.setTimeout(240_000);
    const { pageErrors, consoleErrors, nestingWarnings, httpErrors, assetOk } = await setupHeroMonitors(page);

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

    // Live Cross-Wear verification (unequip inventory slot first so Look slot unlocks; do NOT save!)
    await page.getByRole('tab', { name: /Inventar|Inventory/i }).click();
    const equipSlotEl = page.locator(`[data-equipment-slot="${hero.crossEquipSlot}"]`).first();
    await equipSlotEl.scrollIntoViewIfNeeded();
    await equipSlotEl.hover();
    await equipSlotEl.locator('button[aria-label$="Aktionen"]').click();
    await page.getByRole('menuitem', { name: /Ablegen ins Inventar/i }).click();
    await page.getByRole('tab', { name: /^Look$/i }).click();
    const crossBtn = page.locator(`[data-testid="modular-wardrobe-slot-${hero.crossSlot}"] button[data-piece-id="${hero.crossPiece}"]`);
    await crossBtn.scrollIntoViewIfNeeded();
    await expect(crossBtn).toBeVisible({ timeout: 10_000 });
    await crossBtn.click();
    await expect(crossBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect.poll(() => assetOk.has(hero.crossUrl), { timeout: 25_000, message: `cross-wear missing ${hero.crossUrl}` }).toBe(true);
    await page.waitForTimeout(450);
    await flushFrames(page);
    const crossBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-cross-${hero.slug}-${hero.crossPiece}.png`) });
    expect(await measurePngDiffRatio(page, dressedBuf, crossBuf), `Cross-wear ${hero.crossPiece} on ${hero.name} must change rendered pixels`).toBeGreaterThan(0.01);
    // Restore original piece
    const restoreBtn = page.locator(`[data-testid="modular-wardrobe-slot-${hero.crossSlot}"] button[data-piece-id="${hero.restorePiece}"]`);
    await restoreBtn.click();
    await expect(restoreBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await page.waitForTimeout(3000);
    await flushFrames(page);

    // Basis (underwear) toggle
    const baseBtn = page.locator('[data-outfit-mode="base_underwear"]').first();
    await baseBtn.scrollIntoViewIfNeeded();
    await baseBtn.click();
    await expect(baseBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await page.waitForTimeout(350);
    await flushFrames(page);
    const basisBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-basis.png`) });
    expect(await measurePngDiffRatio(page, dressedBuf, basisBuf)).toBeGreaterThan(0.02);

    const armorBtn = page.locator('[data-outfit-mode="armor"]').first();
    await armorBtn.click();
    await expect(armorBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await page.waitForTimeout(350);
    await flushFrames(page);

    // Mobile check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await frameFull(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${hero.name} mobile horizontal overflow`).toBeLessThanOrEqual(2);
    await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-mobile-front.png`) });

    // Face close-up + optional portrait & hair thumb capture
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.waitForTimeout(250);
    await frameFace(page);
    const faceNeutralBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-face.png`) });
    if (process.env.CC11S2_CAPTURE_PORTRAITS === '1') {
      await capturePortraitPng(page, `${hero.slug}-portrait.png`, 512);
      await capturePortraitPng(page, `${hero.slug}-hair-thumb.png`, 256);
    }

    // LiveAct facial expression test
    await openAvatarPreviewLiveActSettings(page);
    const trackingToggle = page.getByTestId('liveact-tracking-toggle');
    await expect(trackingToggle).toBeEnabled({ timeout: 60_000 });
    await trackingToggle.click();
    await expect
      .poll(() => page.evaluate(() => Boolean((window as unknown as { __SAGA_LIVEACT_E2E__?: unknown }).__SAGA_LIVEACT_E2E__)), { timeout: 30_000 })
      .toBe(true);
    await page.keyboard.press('Escape');
    let faceLiveBuf: Buffer;
    try {
      await page.evaluate(() => {
        const win = window as unknown as {
          __SAGA_LIVEACT_E2E__?: { ingestSample: (sample: Record<string, unknown>, ts: number) => void };
          __cc11s2Timer?: number;
        };
        const push = (t: number) => {
          win.__SAGA_LIVEACT_E2E__?.ingestSample(
            {
              presence: 1, headYaw: 0, headPitch: 0, headRoll: 0,
              eyeLeftX: 0, eyeLeftY: 0, eyeRightX: 0, eyeRightY: 0,
              face: {
                jawOpen: 0.72, mouthSmileLeft: 0.45, mouthSmileRight: 0.45,
                eyeBlinkLeft: 0.55, eyeBlinkRight: 0.55, browInnerUp: 0.55,
              },
              faceIndex: 0, faceCount: 1,
            },
            t,
          );
        };
        let ts = performance.now() - 300;
        for (let i = 0; i < 12; i += 1) { ts += 25; push(ts); }
        if (win.__cc11s2Timer !== undefined) window.clearInterval(win.__cc11s2Timer);
        win.__cc11s2Timer = window.setInterval(() => push(performance.now()), 120);
      });
      await page.waitForTimeout(550);
      await flushFrames(page);
      faceLiveBuf = await canvas.screenshot({ path: path.join(OUT_DIR, `e2e-${hero.slug}-desk-liveact.png`) });
    } finally {
      await page.evaluate(() => {
        const win = window as unknown as { __cc11s2Timer?: number };
        if (win.__cc11s2Timer !== undefined) {
          window.clearInterval(win.__cc11s2Timer);
          win.__cc11s2Timer = undefined;
        }
      });
    }
    expect(await measurePngDiffRatio(page, faceNeutralBuf, faceLiveBuf), `${hero.name} LiveAct must visibly deform face`).toBeGreaterThan(0.01);

    expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
    expect(consoleErrors, `consoleErrors: ${consoleErrors.join('\n')}`).toEqual([]);
    expect(nestingWarnings, `DOM nesting warnings: ${nestingWarnings.join('\n')}`).toEqual([]);
    expect(httpErrors, `httpErrors: ${httpErrors.join('\n')}`).toEqual([]);
  });
}

test('CC-11 Slice 2 Oren Casual armor hide & gloves eye toggle', async ({ page }) => {
  test.setTimeout(180_000);
  const { pageErrors, consoleErrors, nestingWarnings, httpErrors } = await setupHeroMonitors(page);

  await page.setViewportSize({ width: 1440, height: 960 });
  const orenCanvas = await openHeroByName(page, 'Oren Vandark');
  await frameFull(page);
  const orenFullBuf = await orenCanvas.screenshot();
  const casualBtn = page.locator('[data-outfit-mode="casual"]').first();
  await casualBtn.scrollIntoViewIfNeeded();
  await casualBtn.click();
  await expect(casualBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await page.waitForTimeout(300);
  await flushFrames(page);
  const orenCasualBuf = await orenCanvas.screenshot({ path: path.join(OUT_DIR, 'e2e-oren-casual.png') });
  expect(await measurePngDiffRatio(page, orenFullBuf, orenCasualBuf), 'Oren casual mode must hide oren-brigandine armor').toBeGreaterThan(0.02);

  const restoreArmorBtn = page.locator('[data-outfit-mode="armor"]').first();
  await restoreArmorBtn.click();
  await expect(restoreArmorBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await page.waitForTimeout(450);
  await flushFrames(page);
  const noGlovesBtn = page.locator('[data-testid="modular-wardrobe-eye-hands"]');
  await noGlovesBtn.scrollIntoViewIfNeeded();
  await expect(noGlovesBtn).toBeVisible({ timeout: 10_000 });
  await noGlovesBtn.click();
  await expect(noGlovesBtn).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await page.waitForTimeout(350);
  await flushFrames(page);
  const orenNoGlovesBuf = await orenCanvas.screenshot({ path: path.join(OUT_DIR, 'e2e-oren-no-gloves.png') });
  expect(await measurePngDiffRatio(page, orenFullBuf, orenNoGlovesBuf), 'Unequipping oren-gloves must change rendered pixels').toBeGreaterThan(0.004);

  expect(pageErrors, `pageErrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `consoleErrors: ${consoleErrors.join('\n')}`).toEqual([]);
  expect(nestingWarnings, `DOM nesting warnings: ${nestingWarnings.join('\n')}`).toEqual([]);
  expect(httpErrors, `httpErrors: ${httpErrors.join('\n')}`).toEqual([]);
});
