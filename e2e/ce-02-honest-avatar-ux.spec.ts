/**
 * CE-02 E2E — Honest trait 3D-swap notice, rig-gated morph sliders (collapsed unsupported groups),
 * highlighted .vrm/VRoid Studio/ARKit52 import, and dev-gated body conversion panel.
 * Location: e2e/ce-02-honest-avatar-ux.spec.ts
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openBlankCharacterEditor } from './helpers/character-editor';

const EVIDENCE = '.qa/test-results/ce-02';

test.beforeAll(() => {
  fs.mkdirSync(EVIDENCE, { recursive: true });
});

test('CE-02: honest trait notice, collapsed unsupported morph groups, editable colors & strong VRM import', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  await openBlankCharacterEditor(page);

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (/401|Failed to load resource:.*401/i.test(text)) return;
      consoleErrors.push(text);
    }
  });

  // Wait for default preview model to load and complete rig analysis.
  await expect(page.locator('[data-avatar-surface="sheet"]').first()).toHaveAttribute(
    'data-avatar-use-webgl',
    'true',
    { timeout: 30_000 },
  );

  // 1) Look tab: honest trait status banner + collapsed unsupported morph disclosures + colors remain editable.
  await page.getByRole('tab', { name: /^Look$/i }).click();

  const traitNotice = page.getByTestId('avatar-traits-3d-status');
  await expect(traitNotice).toBeVisible({ timeout: 15_000 });
  await expect(traitNotice).toContainText(
    'Merkmale werden am Charakterbogen gespeichert — 3D-Wechsel-Meshes in Arbeit',
  );

  // Species-Preset uses themed Radix Select (not native <select>).
  const morphEditor = page.getByTestId('avatar-morph-editor');
  const speciesSelect = page.getByTestId('avatar-morph-species');
  await expect(speciesSelect).toBeVisible();
  expect(await speciesSelect.evaluate((el) => el.tagName.toLowerCase())).not.toBe('select');
  expect(await speciesSelect.getAttribute('role')).toBe('combobox');

  // On human-preview-lod-v1.vrm (no sd_body_* / sd_face_* targets), groups start collapsed with 0 active sliders.
  const bodyUnsupported = page.getByTestId('avatar-morph-body-unsupported');
  const faceUnsupported = page.getByTestId('avatar-morph-face-unsupported');
  await expect(bodyUnsupported).toBeVisible({ timeout: 60_000 });
  await expect(faceUnsupported).toBeVisible({ timeout: 60_000 });
  await expect(bodyUnsupported).toHaveAttribute('data-open', 'false');
  await expect(faceUnsupported).toHaveAttribute('data-open', 'false');
  await expect(bodyUnsupported).toContainText('vom geladenen 3D-Modell nicht unterstützt');
  await expect(faceUnsupported).toContainText('vom geladenen 3D-Modell nicht unterstützt');
  await expect(page.getByTestId('avatar-morph-preset-no-visible-effect')).toBeVisible();
  await expect(morphEditor.locator('[role="slider"]')).toHaveCount(0);

  // Verify themed Radix Select opens, picks Elf, and preset confirm dialog shows honest 0-of-N count.
  await speciesSelect.click();
  await page.getByRole('option', { name: 'Elf' }).click();
  await page.getByTestId('avatar-morph-species-apply').click();
  const confirmDialog = page.getByRole('alertdialog', { name: 'Species-Preset bestätigen' });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText('0 von ');
  await confirmDialog.getByRole('button', { name: 'Eigene Werte behalten' }).click();
  await expect(confirmDialog).toHaveCount(0);

  // Expanding both disclosures shows honest read-only parameter chips & aria-controls (still zero sliders).
  const bodyToggle = bodyUnsupported.getByRole('button');
  await expect(bodyToggle).toHaveAttribute('aria-controls', 'avatar-morph-body-unsupported-panel');
  await bodyToggle.click();
  await expect(bodyUnsupported).toHaveAttribute('data-open', 'true');
  await expect(bodyUnsupported).toContainText('enthält keine Blendshapes');

  const faceToggle = faceUnsupported.getByRole('button');
  await expect(faceToggle).toHaveAttribute('aria-controls', 'avatar-morph-face-unsupported-panel');
  await faceToggle.click();
  await expect(faceUnsupported).toHaveAttribute('data-open', 'true');
  await faceToggle.click();
  await expect(faceUnsupported).toHaveAttribute('data-open', 'false');
  await expect(morphEditor.locator('[role="slider"]')).toHaveCount(0);

  // Colors section remains active and editable (scoped to morph editor to avoid colliding with trait listbox "Haare").
  const skinColor = morphEditor.locator('input[type="color"][aria-label="Haut"]');
  const eyeColor = morphEditor.locator('input[type="color"][aria-label="Augen"]');
  const hairColor = morphEditor.locator('input[type="color"][aria-label="Haare"]');
  await expect(skinColor).toBeEnabled();
  await expect(eyeColor).toBeEnabled();
  await expect(hairColor).toBeEnabled();
  await hairColor.fill('#335577');
  await expect(hairColor).toHaveValue('#335577');

  await page.screenshot({
    path: path.join(EVIDENCE, '01-look-honest-traits-and-morphs.png'),
    fullPage: true,
  });

  // 2) Import source: highlighted VRM/GLB CTA + VRoid Studio / ARKit52 hint, no conversion panel without dev flag.
  // Editing hairColor above dirtied the SagaTree avatar, so source-switch prompts window.confirm.
  let confirmCount = 0;
  const acceptConfirm = (dialog: import('@playwright/test').Dialog) => {
    confirmCount += 1;
    void dialog.accept();
  };
  page.once('dialog', acceptConfirm);
  await page.locator('[data-avatar-source-card="import"]').click();
  const importPanel = page.locator('[data-avatar-import-panel]');
  await expect(importPanel).toBeVisible({ timeout: 10_000 });
  expect(confirmCount).toBeLessThanOrEqual(1);
  page.off('dialog', acceptConfirm);
  const vroidHint = page.getByTestId('avatar-import-vroid-hint');
  await expect(vroidHint).toBeVisible();
  await expect(vroidHint).toContainText('VRoid Studio');
  await expect(vroidHint).toContainText('ARKit52');
  await expect(vroidHint).toContainText('vorhandene Mimik-Blendshapes');
  await expect(page.locator('[data-avatar-body-conversion-panel]')).toHaveCount(0);

  await page.screenshot({
    path: path.join(EVIDENCE, '02-import-vroid-arkit-highlight.png'),
    fullPage: true,
  });

  expect(pageErrors, `unexpected pageerrors: ${pageErrors.join('\n')}`).toEqual([]);
  expect(consoleErrors, `unexpected console errors: ${consoleErrors.join('\n')}`).toEqual([]);
});
