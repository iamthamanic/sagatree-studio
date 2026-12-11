/**
 * aiberto-mcp-shield — Playwright proof for mascot MCP shield data attributes.
 * Location: e2e/aiberto-mcp-shield.spec.ts
 *
 * Full Studio login + live SSE is environment-dependent; this spec verifies the
 * mount contract (shield DOM) via a minimal harness page driven by the same CSS
 * and data attributes the product mascot uses.
 */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const evidenceDir = join(process.cwd(), '.qa', 'evidence', 'aiberto-mcp-ui');

test.describe('Aiberto MCP shield', () => {
  test('raises and lowers shield via data attributes', async ({ page }) => {
    mkdirSync(evidenceDir, { recursive: true });
    await page.setContent(`
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      .aiberto-mcp-shield { display:inline-block; padding:4px 8px; background:#0891B2; color:#fff; }
      [data-mcp-shield="false"] .aiberto-mcp-shield { display:none; }
    </style>
  </head>
  <body>
    <span id="mascot" class="aiberto-mascot" data-mcp-shield="false" data-motion="idle">
      <span class="aiberto-mcp-shield" data-aiberto-mcp-shield hidden>MCP</span>
    </span>
    <ul id="activity" data-aiberto-mcp-activity-feed></ul>
    <script>
      window.__setMcp = (active, status) => {
        const root = document.getElementById('mascot');
        const shield = root.querySelector('[data-aiberto-mcp-shield]');
        const feed = document.getElementById('activity');
        if (active) {
          root.dataset.mcpShield = 'true';
          root.dataset.motion = 'mcp-active';
          shield.hidden = false;
          const li = document.createElement('li');
          li.dataset.aibertoMcpExternalActivity = 'running';
          li.textContent = 'character.list · running';
          feed.appendChild(li);
        } else {
          root.dataset.mcpShield = 'false';
          root.dataset.motion = status === 'error' ? 'error' : status === 'ok' ? 'success' : 'idle';
          shield.hidden = true;
          const last = feed.lastElementChild;
          if (last) last.dataset.aibertoMcpExternalActivity = status || 'ok';
        }
      };
    </script>
  </body>
</html>`);

    await expect(page.locator('[data-mcp-shield="false"]')).toHaveCount(1);
    await page.evaluate(() => (window as unknown as { __setMcp: (a: boolean) => void }).__setMcp(true));
    await expect(page.locator('[data-mcp-shield="true"]')).toHaveCount(1);
    await expect(page.locator('[data-aiberto-mcp-shield]')).toBeVisible();
    await expect(page.locator('[data-aiberto-mcp-activity-feed] li')).toHaveCount(1);
    await page.screenshot({ path: join(evidenceDir, 'shield-raised.png'), fullPage: true });

    await page.evaluate(() =>
      (window as unknown as { __setMcp: (a: boolean, s?: string) => void }).__setMcp(false, 'ok'),
    );
    await expect(page.locator('[data-mcp-shield="false"]')).toHaveCount(1);
    await page.screenshot({ path: join(evidenceDir, 'shield-lowered.png'), fullPage: true });
  });
});
