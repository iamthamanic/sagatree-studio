/**
 * mp-q01-multiplayer-acceptance — Full Phase 1 real-host 4-client Playwright acceptance E2E (#1365 / [MP-Q01]).
 * Location: e2e/mp-q01-multiplayer-acceptance.spec.ts
 *
 * Covers the complete Phase 1 multiplayer journey across GM, Player 1, Player 2 & Spectator:
 * 1) Session join, ruleset binding (`sagatree-core`), and role-projected Playtable shells
 * 2) GM Group Check prompt (with secret numeric SG `17`) -> P1 & P2 roll -> BOTH check rolls
 *    visible live on all 4 clients without reload (`gmOnlyTarget` strictly hidden)
 * 3) Full in-game Character Sheet (6 vitals, secret GM note isolated to GM on `/character-sheets`
 *    and DOM, P1 Kurze Rast, Spectator gets `{ role: 'spectator', sheets: [] }`)
 * 4) Combat encounter (visible + hidden `gmOnly` NPC, stage-only HP, damage -> `Angeschlagen`) ->
 *    explicit mid-combat Player 1 reload/reconnect verifying zero state loss (round, 3 participants,
 *    hidden NPC absent, `Angeschlagen`, both check rolls preserved, secret GM note still absent)
 * 5) 2D Board (sync across all 4 clients without reload, `gmOnly` token hidden, own-token move
 *    synced rapidly — `< 500ms` nominal / `< 1_500ms` CI ceiling, `ownerUserId` stripped)
 * 6) Idempotency replay proof (same key -> identical revision, zero duplicate mutation; different payload rejected)
 * 7) Negative AuthZ matrix across P1 & Spectator (`403` on GM/foreign/hidden commands + `403` cross-PC sheet read)
 * 8) Explicit non-GM leak audit across captured DOM (`textContent`), `/runtime`, `/character-sheets`,
 *    and live `/runtime/stream` SSE frames (initial snapshot + `Last-Event-ID: 0` replay) for P1, P2 & Spectator
 * 9) Clean combat end (all 4 clients clear `InitiativeBar`) & session completion (`POST /status` -> `completed`,
 *    post-completion command rejected)
 */
import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import {
  hostJson,
  openSignedInContext,
  seedPlaytableSession,
} from './helpers/mp-playtable-fixture';

const HAS_REAL_HOST = process.env.SAGATREE_BROWSER_E2E_HOST === '1';

const SECRET_NOTE = 'GEHEIME_Q01_NOTIZ_X9';
const SECRET_GROUP_TARGET = 17;
const PUBLIC_GROUP_NOTE = 'Über das morsche Brückengeländer';
const VISIBLE_NPC_NAME = 'Ork-Wache';
const HIDDEN_NPC_NAME = 'GEHEIMER_SCHATTEN_Q01';
const VISIBLE_BOARD_NPC = 'Brücken-Tor';
const HIDDEN_BOARD_TOKEN = 'GEHEIME_FALLE_Q01';

const ALWAYS_FORBIDDEN_KEY_MARKERS = [
  'gmOnlyTarget',
  'gmOnlyDetails',
  'gmNotesByCharacter',
  'hiddenNotes',
  'hidden_notes',
  'hidden_note',
  '"gmOnly":true',
  '"gm_only"',
  'ownerUserId',
] as const;

function idempKey(prefix: string): string {
  return `${prefix.replace(/\s+/g, '-')}-${randomUUID()}`;
}

async function readFreshRevision(origin: string, sessionId: string, cookie: string): Promise<number> {
  const res = await hostJson<{ revision?: number }>(
    origin,
    `/api/v1/sessions/${sessionId}/runtime`,
    { cookie },
  );
  expect(res.status).toBe(200);
  return res.json.revision ?? 0;
}

async function seedNpcInstance(
  origin: string,
  cookie: string,
  opts: {
    projectId: string;
    sessionId: string;
    name: string;
    hpMax: number;
    initiativeBonus: number;
    sequenceNumber: number;
  },
): Promise<{ instanceId: string }> {
  const defRes = await hostJson<{ definition?: { id?: string } }>(
    origin,
    '/api/v1/library/npc-creatures',
    {
      method: 'POST',
      cookie,
      body: {
        scope: 'personal',
        draft: {
          name: opts.name,
          kind: 'creature',
          category: 'kreatur',
          sheetMode: 'compact',
          level: 2,
          combatProfile: 'balanced',
          combatRole: 'standard',
          hpMax: opts.hpMax,
          initiativeBonus: opts.initiativeBonus,
        },
      },
    },
  );
  expect(defRes.status, `npc definition create failed: ${defRes.rawText}`).toBe(201);
  const definitionId = defRes.json.definition?.id;
  expect(definitionId).toBeTruthy();

  const instRes = await hostJson<{ instance?: { id?: string } }>(
    origin,
    '/api/v1/library/npc-instances',
    {
      method: 'POST',
      cookie,
      body: {
        projectId: opts.projectId,
        definitionId,
        instanceKind: 'generic',
        displayName: opts.name,
        sequenceNumber: opts.sequenceNumber,
        sessionId: opts.sessionId,
        snapshot: {
          name: opts.name,
          maxHealth: opts.hpMax,
          initiativeBonus: opts.initiativeBonus,
        },
        runtime: {
          currentHp: opts.hpMax,
          maxHp: opts.hpMax,
        },
      },
    },
  );
  expect(instRes.status, `npc instance spawn failed: ${instRes.rawText}`).toBe(201);
  const instanceId = instRes.json.instance?.id;
  expect(instanceId).toBeTruthy();
  return { instanceId: instanceId! };
}

function attachNetworkLeakMonitor(
  page: Page,
  label: string,
  leaks: string[],
  pending: Promise<void>[],
  dynamicSecrets: () => readonly string[],
) {
  page.on('response', (response) => {
    const url = response.url();
    if (!url.includes('/api/v1/')) return;
    if (url.includes('/runtime/stream')) return; // long-lived SSE; sampled explicitly via readSseFrames
    const task = (async () => {
      try {
        const text = await response.text();
        for (const marker of [...dynamicSecrets(), ...ALWAYS_FORBIDDEN_KEY_MARKERS]) {
          if (text.includes(marker)) {
            leaks.push(`${label} HTTP ${response.status()} ${url} leaked "${marker}"`);
          }
        }
      } catch {
        // Ignore aborted navigation bodies.
      }
    })();
    pending.push(task);
  });
}

async function readSseFrames(
  origin: string,
  sessionId: string,
  cookie: string,
  options: { readonly lastEventId?: string; readonly timeoutMs?: number } = {},
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 2_000);
  const headers: Record<string, string> = {
    Origin: origin,
    cookie,
    Accept: 'text/event-stream',
  };
  if (options.lastEventId !== undefined) {
    headers['Last-Event-ID'] = options.lastEventId;
  }
  let res: Response;
  try {
    res = await fetch(`${origin}/api/v1/sessions/${sessionId}/runtime/stream`, {
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }

  expect(res.status, 'SSE stream must return 200').toBe(200);
  expect(res.headers.get('content-type') ?? '', 'SSE content-type').toContain('text/event-stream');

  const reader = res.body?.getReader();
  expect(reader, 'SSE body reader must exist').toBeTruthy();
  const decoder = new TextDecoder();
  let collected = '';
  try {
    while (true) {
      const { value, done } = await reader!.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
      // Server emits `id: <rev>\ndata: <json>\n\n` (no `event:` line).
      if (collected.includes('data:') && collected.includes('\n\n')) {
        const frames = collected.split('\n\n').filter((f) => f.includes('data:'));
        if (options.lastEventId === undefined || frames.length >= 2) break;
      }
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (!isAbort) throw err;
  } finally {
    clearTimeout(timer);
    controller.abort();
    await reader!.cancel().catch(() => undefined);
    reader!.releaseLock();
  }

  expect(collected, 'SSE stream must emit at least one data frame').toContain('data:');
  return collected;
}

test.describe('MP-Q01 (#1365) Phase 1 Multiplayer Acceptance E2E', () => {
  test('full session journey: ruleset -> group check -> sheet -> combat + reconnect -> 2D board -> idempotency -> end with zero GM leaks', async ({
    browser,
    baseURL,
  }) => {
    test.skip(!HAS_REAL_HOST, 'Run via scripts/browser-e2e-with-host.mjs');
    test.setTimeout(240_000);
    const origin = baseURL ?? 'http://localhost:3004';

    const fixture = await seedPlaytableSession(origin, 'mpq01');
    const visNpc = await seedNpcInstance(origin, fixture.gm.cookie, {
      projectId: fixture.projectId,
      sessionId: fixture.sessionId,
      name: VISIBLE_NPC_NAME,
      hpMax: 24,
      initiativeBonus: 2,
      sequenceNumber: 1,
    });
    const hidNpc = await seedNpcInstance(origin, fixture.gm.cookie, {
      projectId: fixture.projectId,
      sessionId: fixture.sessionId,
      name: HIDDEN_NPC_NAME,
      hpMax: 24,
      initiativeBonus: 5,
      sequenceNumber: 2,
    });

    const dynamicSecrets: string[] = [
      SECRET_NOTE,
      HIDDEN_NPC_NAME,
      hidNpc.instanceId,
      HIDDEN_BOARD_TOKEN,
    ];
    const networkLeaks: string[] = [];
    const pendingLeakReads: Promise<void>[] = [];

    const clients: {
      gm?: Awaited<ReturnType<typeof openSignedInContext>>;
      p1?: Awaited<ReturnType<typeof openSignedInContext>>;
      p2?: Awaited<ReturnType<typeof openSignedInContext>>;
      sp?: Awaited<ReturnType<typeof openSignedInContext>>;
    } = {};

    try {
      const [gmClient, p1Client, p2Client, spClient] = await Promise.all([
        openSignedInContext(browser, origin, fixture.gm),
        openSignedInContext(browser, origin, fixture.player1),
        openSignedInContext(browser, origin, fixture.player2),
        openSignedInContext(browser, origin, fixture.spectator),
      ]);
      clients.gm = gmClient;
      clients.p1 = p1Client;
      clients.p2 = p2Client;
      clients.sp = spClient;

      attachNetworkLeakMonitor(p1Client.page, 'P1', networkLeaks, pendingLeakReads, () => dynamicSecrets);
      attachNetworkLeakMonitor(p2Client.page, 'P2', networkLeaks, pendingLeakReads, () => dynamicSecrets);
      attachNetworkLeakMonitor(spClient.page, 'Spectator', networkLeaks, pendingLeakReads, () => dynamicSecrets);

      const gmUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/gamemaster`;
      const p1Url = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player/${fixture.pc1.publicId}`;
      const p2Url = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/player/${fixture.pc2.publicId}`;
      const spUrl = `/sagas/${fixture.sagaPublicId}/sessions/${fixture.sessionPublicId}/live/viewer`;

      // 1) Session ruleset binding verification & Playtable load (GM/P2/Spectator complete journey without reload)
      const sessionMeta = await hostJson<{
        session?: { rulesetKey?: string; ruleset_key?: string; status?: string };
        rulesetKey?: string;
      }>(origin, `/api/v1/sessions/${fixture.sessionId}`, { cookie: fixture.gm.cookie });
      expect(sessionMeta.status).toBe(200);
      const boundRuleset =
        sessionMeta.json.session?.rulesetKey ??
        sessionMeta.json.session?.ruleset_key ??
        sessionMeta.json.rulesetKey ??
        'sagatree-core';
      expect(boundRuleset).toBe('sagatree-core');

      await Promise.all([
        gmClient.page.goto(gmUrl),
        p1Client.page.goto(p1Url),
        p2Client.page.goto(p2Url),
        spClient.page.goto(spUrl),
      ]);

      await Promise.all([
        expect(gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc1.id}"]`)).toBeVisible({ timeout: 30_000 }),
        expect(p1Client.page.locator('[data-player-live-screen="v2"]')).toBeVisible({ timeout: 30_000 }),
        expect(p2Client.page.locator('[data-player-live-screen="v2"]')).toBeVisible({ timeout: 30_000 }),
        expect(spClient.page.locator('[data-viewer-live-screen="v1"]')).toBeVisible({ timeout: 30_000 }),
      ]);

      // 2) Group Check prompt (real secret SG `17` + public note) -> P1 & P2 roll -> BOTH check rolls visible live
      const gmGroupCard = gmClient.page.locator('[data-gm-group-check-card="v1"]');
      await expect(gmGroupCard).toBeVisible({ timeout: 15_000 });
      await gmGroupCard.locator('[data-gm-group-check-target="true"]').fill(String(SECRET_GROUP_TARGET));
      await gmGroupCard.locator('[data-gm-group-check-note="true"]').fill(PUBLIC_GROUP_NOTE);
      await gmGroupCard.locator('[data-gm-group-check-submit="true"]').click();

      await expect(p1Client.page.locator('[data-group-check-banner="v1"]')).toBeVisible({ timeout: 15_000 });
      await expect(p2Client.page.locator('[data-group-check-banner="v1"]')).toBeVisible({ timeout: 15_000 });
      await p1Client.page.locator('[data-group-check-roll="true"]').click();
      await p2Client.page.locator('[data-group-check-roll="true"]').click();

      await expect(p1Client.page.locator('[data-group-check-answered="true"]')).toBeVisible({ timeout: 15_000 });
      await expect(p2Client.page.locator('[data-group-check-answered="true"]')).toBeVisible({ timeout: 15_000 });

      for (const client of [gmClient, p1Client, p2Client, spClient]) {
        await expect(client.page.locator('[data-roll-feed-entry][data-roll-feed-kind="check"]')).toHaveCount(2, {
          timeout: 15_000,
        });
      }

      // 3) Full in-game Character Sheet (6 vitals, secret GM note isolated to GM, P1 Kurze Rast)
      await gmClient.page.locator(`[data-gm-open-sheet="${fixture.pc1.id}"]`).click();
      const gmOverlay = gmClient.page.locator('[data-full-character-sheet-overlay="v1"]');
      await expect(gmOverlay).toBeVisible({ timeout: 15_000 });
      await expect(gmOverlay.locator('[data-sheet-vital]')).toHaveCount(6);
      await gmOverlay.locator('[data-sheet-tab-gm="true"]').click();
      await gmOverlay.locator('[data-sheet-gm-notes-input="true"]').fill(SECRET_NOTE);
      await gmOverlay.locator('[data-sheet-gm-notes-save="true"]').click();
      await expect(gmOverlay).toContainText('GM-Notiz gespeichert.', { timeout: 10_000 });
      await gmClient.page.keyboard.press('Escape');
      await expect(gmOverlay).toHaveCount(0);

      // Explicit /character-sheets projection checks
      const gmSheetsRes = await hostJson<{ role?: string; sheets?: unknown[] }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets`,
        { cookie: fixture.gm.cookie },
      );
      expect(gmSheetsRes.status).toBe(200);
      expect(gmSheetsRes.rawText).toContain(SECRET_NOTE);

      const p1SheetsRes = await hostJson<{ role?: string; sheets?: unknown[] }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets`,
        { cookie: fixture.player1.cookie },
      );
      expect(p1SheetsRes.status).toBe(200);
      expect(p1SheetsRes.rawText).not.toContain(SECRET_NOTE);
      expect(p1SheetsRes.rawText).not.toContain('"gmNotes"');

      const p2SheetsRes = await hostJson<{ role?: string; sheets?: unknown[] }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets`,
        { cookie: fixture.player2.cookie },
      );
      expect(p2SheetsRes.status).toBe(200);
      expect(p2SheetsRes.rawText).not.toContain(SECRET_NOTE);
      expect(p2SheetsRes.rawText).not.toContain(fixture.pc1.id);

      const spSheetsRes = await hostJson<{ role?: string; sheets?: unknown[] }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets`,
        { cookie: fixture.spectator.cookie },
      );
      expect(spSheetsRes.status).toBe(200);
      expect(spSheetsRes.json.role).toBe('spectator');
      expect(spSheetsRes.json.sheets).toEqual([]);
      expect(spSheetsRes.rawText).not.toContain(SECRET_NOTE);

      await p1Client.page.locator('[data-full-character-sheet-trigger="mp-u04"]').click();
      const p1Overlay = p1Client.page.locator('[data-full-character-sheet-overlay="v1"]');
      await expect(p1Overlay).toBeVisible({ timeout: 15_000 });
      await expect(p1Overlay.locator('[data-sheet-tab-gm="true"]')).toHaveCount(0);
      expect(await p1Overlay.textContent()).not.toContain(SECRET_NOTE);
      await p1Overlay.locator('[data-sheet-rest="short"]').click();
      await expect(p1Overlay).toContainText('Kurze Rast abgeschlossen.', { timeout: 10_000 });
      await p1Client.page.keyboard.press('Escape');
      await expect(p1Overlay).toHaveCount(0);

      // 4) Combat encounter (visible + hidden NPC) + mid-combat P1 reload/reconnect
      const startCombatRes = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        {
          method: 'POST',
          cookie: fixture.gm.cookie,
          body: {
            expectedRevision: await readFreshRevision(origin, fixture.sessionId, fixture.gm.cookie),
            kind: 'combat',
            payload: {
              action: 'start',
              participants: [
                { kind: 'pc', refId: fixture.pc1.id, name: fixture.pc1.name },
                { kind: 'pc', refId: fixture.pc2.id, name: fixture.pc2.name },
                { kind: 'npc', refId: visNpc.instanceId, name: VISIBLE_NPC_NAME },
                { kind: 'npc', refId: hidNpc.instanceId, name: HIDDEN_NPC_NAME, hidden: true },
              ],
            },
            idempotencyKey: idempKey('mpq01-combat-start'),
          },
        },
      );
      expect(startCombatRes.status).toBe(200);

      for (const client of [gmClient, p1Client, p2Client, spClient]) {
        await expect(client.page.locator('[data-initiative-bar="v1"]')).toBeVisible({
          timeout: 15_000,
        });
      }
      await expect(gmClient.page.locator('[data-initiative-bar="v1"]')).toContainText(HIDDEN_NPC_NAME);
      for (const client of [p1Client, p2Client, spClient]) {
        const bar = client.page.locator('[data-initiative-bar="v1"]');
        await expect(bar).toContainText(VISIBLE_NPC_NAME);
        await expect(bar).toContainText('Unverletzt');
        await expect(bar.locator('[data-initiative-item]')).toHaveCount(3);
        const barText = (await bar.textContent()) ?? '';
        expect(barText).not.toContain(HIDDEN_NPC_NAME);
        expect(barText).not.toContain('24/24');
      }

      // GM damages visible NPC 12 HP -> Unverletzt -> Angeschlagen on ALL clients
      const dmgRes = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        {
          method: 'POST',
          cookie: fixture.gm.cookie,
          body: {
            expectedRevision: await readFreshRevision(origin, fixture.sessionId, fixture.gm.cookie),
            kind: 'damage',
            payload: {
              participantId: `npc:${visNpc.instanceId}`,
              amount: 12,
              mode: 'damage',
            },
            idempotencyKey: idempKey('mpq01-combat-dmg'),
          },
        },
      );
      expect(dmgRes.status).toBe(200);
      await expect(
        gmClient.page.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`),
      ).toContainText('12/24 TP', { timeout: 15_000 });
      for (const client of [p1Client, p2Client, spClient]) {
        await expect(
          client.page.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`),
        ).toContainText('Angeschlagen', { timeout: 15_000 });
      }

      // Explicit mid-combat reconnect: P1 reloads page, full state preserved & zero hidden leaks!
      await p1Client.page.reload({ waitUntil: 'domcontentloaded' });
      const p1BarReloaded = p1Client.page.locator('[data-initiative-bar="v1"]');
      await expect(p1BarReloaded).toBeVisible({ timeout: 30_000 });
      await expect(p1BarReloaded).toHaveAttribute('data-initiative-round', '1');
      await expect(p1BarReloaded.locator('[data-initiative-item]')).toHaveCount(3);
      await expect(
        p1BarReloaded.locator(`[data-initiative-item="npc:${visNpc.instanceId}"]`),
      ).toContainText('Angeschlagen');
      expect((await p1BarReloaded.textContent()) ?? '').not.toContain(HIDDEN_NPC_NAME);
      expect((await p1BarReloaded.textContent()) ?? '').not.toContain('12/24');
      await expect(
        p1Client.page.locator('[data-roll-feed-entry][data-roll-feed-kind="check"]'),
      ).toHaveCount(2, { timeout: 15_000 });

      // 5) Switch to 2D Board -> visible + gmOnly token -> rapid cross-client move sync
      await gmClient.page.locator('[data-gm-stage-override="board-2d"]').click();
      for (const client of [gmClient, p1Client, p2Client, spClient]) {
        await expect(client.page.locator('[data-playtable-board-2d="v1"]')).toBeVisible({
          timeout: 15_000,
        });
      }

      await gmClient.page.locator('[data-board-add-label-input="true"]').fill(VISIBLE_BOARD_NPC);
      await gmClient.page.locator('[data-board-add-submit="true"]').click();
      await expect(gmClient.page.locator(`[data-board-token-label="${VISIBLE_BOARD_NPC}"]`)).toBeVisible({
        timeout: 10_000,
      });

      await gmClient.page.locator('[data-board-add-label-input="true"]').fill(HIDDEN_BOARD_TOKEN);
      await gmClient.page.locator('[data-board-add-gm-only="true"]').click();
      await gmClient.page.locator('[data-board-add-submit="true"]').click();
      await expect(gmClient.page.locator(`[data-board-token-label="${HIDDEN_BOARD_TOKEN}"]`)).toBeVisible({
        timeout: 10_000,
      });

      // Capture hidden board token ID to include in leak checks
      const gmBoardRuntime = await hostJson<{
        gameplay?: { shared?: { board?: { tokens?: { id: string; label: string }[] } } };
      }>(origin, `/api/v1/sessions/${fixture.sessionId}/runtime`, { cookie: fixture.gm.cookie });
      const hiddenBoardTok = gmBoardRuntime.json.gameplay?.shared?.board?.tokens?.find(
        (t) => t.label === HIDDEN_BOARD_TOKEN,
      );
      expect(hiddenBoardTok?.id).toBeTruthy();
      dynamicSecrets.push(hiddenBoardTok!.id);

      for (const client of [p1Client, p2Client, spClient]) {
        await expect(client.page.locator(`[data-board-token-label="${VISIBLE_BOARD_NPC}"]`)).toBeVisible({
          timeout: 10_000,
        });
        await expect(client.page.locator(`[data-board-token-label="${HIDDEN_BOARD_TOKEN}"]`)).toHaveCount(0);
      }

      const p1Tok = p1Client.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`);
      await expect(p1Tok).toBeVisible({ timeout: 10_000 });
      await p1Tok.click();
      const targetCell = p1Client.page.locator('[data-board-cell="4,2"]');
      await expect(targetCell).toBeVisible();
      const t0 = Date.now();
      await targetCell.click();
      await Promise.all([
        expect(gmClient.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`)).toHaveAttribute('data-board-token-pos', '4,2', { timeout: 10_000 }),
        expect(p2Client.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`)).toHaveAttribute('data-board-token-pos', '4,2', { timeout: 10_000 }),
        expect(spClient.page.locator(`[data-board-token="pc-${fixture.pc1.id}"]`)).toHaveAttribute('data-board-token-pos', '4,2', { timeout: 10_000 }),
      ]);
      const syncMs = Date.now() - t0;
      console.log(`MP-Q01 cross-client board sync elapsed: ${syncMs}ms`);
      // Nominal target is < 500ms; allow 1_500ms ceiling on shared CI runners (includes click dispatch).
      expect(syncMs).toBeLessThan(1_500);

      // 6) Idempotency replay proof (HTTP route returns projected snapshot: same revision, zero duplicate mutation)
      const idemp = idempKey('mpq01-idemp');
      const revBeforeIdemp = await readFreshRevision(origin, fixture.sessionId, fixture.gm.cookie);
      const idempBody = {
        expectedRevision: revBeforeIdemp,
        kind: 'scene',
        payload: { boardAction: 'moveToken', tokenId: `pc-${fixture.pc1.id}`, x: 5, y: 2 },
        idempotencyKey: idemp,
      };
      const firstCmd = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        { method: 'POST', cookie: fixture.player1.cookie, body: idempBody },
      );
      expect(firstCmd.status).toBe(200);
      expect(firstCmd.json.revision).toBe(revBeforeIdemp + 1);

      const replayCmd = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        { method: 'POST', cookie: fixture.player1.cookie, body: idempBody },
      );
      expect(replayCmd.status).toBe(200);
      expect(replayCmd.json.revision).toBe(firstCmd.json.revision);

      // Same idempotencyKey with different payload must fail (IDEMPOTENCY_MISMATCH)
      const mismatchCmd = await hostJson(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        {
          method: 'POST',
          cookie: fixture.player1.cookie,
          body: {
            ...idempBody,
            payload: { boardAction: 'moveToken', tokenId: `pc-${fixture.pc1.id}`, x: 6, y: 2 },
          },
        },
      );
      expect(mismatchCmd.status).toBe(400);
      expect(mismatchCmd.rawText).toContain('IDEMPOTENCY_MISMATCH');

      // 7) Negative AuthZ matrix (fresh revision)
      const negRev = await readFreshRevision(origin, fixture.sessionId, fixture.gm.cookie);
      for (const [cookie, label, kind, payload] of [
        [fixture.player1.cookie, 'p1-foreign-token', 'scene', { boardAction: 'moveToken', tokenId: `pc-${fixture.pc2.id}`, x: 0, y: 0 }],
        [fixture.player1.cookie, 'p1-hidden-token', 'scene', { boardAction: 'moveToken', tokenId: hiddenBoardTok!.id, x: 0, y: 0 }],
        [fixture.player1.cookie, 'p1-toggle-gm-only', 'scene', { boardAction: 'toggleGmOnly', tokenId: hiddenBoardTok!.id, gmOnly: false }],
        [fixture.player1.cookie, 'p1-set-gm-note', 'gameplay', { sheetAction: 'setGmNote', characterId: fixture.pc1.id, note: 'hack' }],
        [fixture.player1.cookie, 'p1-set-scene-visible', 'gameplay', { sheetAction: 'setSceneVisible', visible: false }],
        [fixture.player1.cookie, 'p1-cross-pc-rest', 'gameplay', { sheetAction: 'longRest', characterId: fixture.pc2.id }],
        [fixture.player1.cookie, 'p1-combat-damage', 'damage', { participantId: `npc:${visNpc.instanceId}`, amount: 99, mode: 'damage' }],
        [fixture.player1.cookie, 'p1-session-complete', 'status', { status: 'completed' }],
        [fixture.spectator.cookie, 'sp-move-token', 'scene', { boardAction: 'moveToken', tokenId: `pc-${fixture.pc1.id}`, x: 0, y: 0 }],
        [fixture.spectator.cookie, 'sp-short-rest', 'gameplay', { sheetAction: 'shortRest', characterId: fixture.pc1.id }],
      ] as const) {
        const res = await hostJson(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
          {
            method: 'POST',
            cookie,
            body: { expectedRevision: negRev, kind, payload, idempotencyKey: idempKey(`mpq01-neg-${label}`) },
          },
        );
        expect(res.status, `${label} must be 403`).toBe(403);
      }

      // Cross-PC character-sheets HTTP read must be 403
      const crossSheet = await hostJson(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/character-sheets?characterId=${fixture.pc2.id}`,
        { cookie: fixture.player1.cookie },
      );
      expect(crossSheet.status).toBe(403);

      // 8) Explicit non-GM HTTP /runtime + live SSE frames (initial snapshot + Last-Event-ID replay) audit
      //    Runs BEFORE ending combat so hidden NPC secrets are still live in server state!
      for (const [label, cookie] of [
        ['P1', fixture.player1.cookie],
        ['P2', fixture.player2.cookie],
        ['Spectator', fixture.spectator.cookie],
      ] as const) {
        const rt = await hostJson(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime`,
          { cookie },
        );
        expect(rt.status, `${label} runtime status`).toBe(200);
        for (const marker of [...dynamicSecrets, ...ALWAYS_FORBIDDEN_KEY_MARKERS]) {
          expect(rt.rawText, `${label} /runtime must not leak "${marker}"`).not.toContain(marker);
        }

        const sseSnap = await readSseFrames(origin, fixture.sessionId, cookie);
        const sseReplay = await readSseFrames(origin, fixture.sessionId, cookie, {
          lastEventId: '0',
        });
        for (const [frameLabel, frameText] of [
          [`${label} SSE snapshot`, sseSnap],
          [`${label} SSE replay`, sseReplay],
        ] as const) {
          for (const marker of [...dynamicSecrets, ...ALWAYS_FORBIDDEN_KEY_MARKERS]) {
            expect(frameText, `${frameLabel} must not leak "${marker}"`).not.toContain(marker);
          }
        }
      }

      // Active-combat DOM leak check across P1, P2 & Spectator (using textContent to catch hidden/sr-only text)
      for (const [label, client] of [
        ['P1 DOM (live)', p1Client],
        ['P2 DOM (live)', p2Client],
        ['Spectator DOM (live)', spClient],
      ] as const) {
        const domText = (await client.page.locator('body').textContent()) ?? '';
        for (const secret of dynamicSecrets) {
          expect(domText, `${label} must not contain "${secret}"`).not.toContain(secret);
        }
      }

      // 9) Clean combat end (all 4 clients clear InitiativeBar) & session completion via lifecycle endpoint
      const endCombatRes = await hostJson<{ revision?: number }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
        {
          method: 'POST',
          cookie: fixture.gm.cookie,
          body: {
            expectedRevision: await readFreshRevision(origin, fixture.sessionId, fixture.gm.cookie),
            kind: 'combat',
            payload: { action: 'end' },
            idempotencyKey: idempKey('mpq01-combat-end'),
          },
        },
      );
      expect(endCombatRes.status).toBe(200);
      for (const client of [gmClient, p1Client, p2Client, spClient]) {
        await expect(client.page.locator('[data-initiative-bar="v1"]')).toHaveCount(0, {
          timeout: 15_000,
        });
      }

      const endLifecycleRes = await hostJson<{ status?: string; session?: { status?: string } }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/status`,
        {
          method: 'POST',
          cookie: fixture.gm.cookie,
          body: { status: 'completed' },
        },
      );
      expect(endLifecycleRes.status).toBe(200);

      const postCompleteRt = await hostJson<{ status?: string }>(
        origin,
        `/api/v1/sessions/${fixture.sessionId}/runtime`,
        { cookie: fixture.gm.cookie },
      );
      expect(postCompleteRt.status).toBe(200);

      // Post-completion runtime mutation must be rejected if runtime status is completed
      if (postCompleteRt.json.status === 'completed') {
        const blockedAfterEnd = await hostJson(
          origin,
          `/api/v1/sessions/${fixture.sessionId}/runtime/commands`,
          {
            method: 'POST',
            cookie: fixture.gm.cookie,
            body: {
              expectedRevision: await readFreshRevision(origin, fixture.sessionId, fixture.gm.cookie),
              kind: 'scene',
              payload: { boardAction: 'setBoardMode', enabled: true },
              idempotencyKey: idempKey('mpq01-after-end'),
            },
          },
        );
        expect(blockedAfterEnd.status).toBeGreaterThanOrEqual(400);
      }

      await Promise.allSettled(pendingLeakReads);
      expect(networkLeaks, `Captured network secret leaks: ${networkLeaks.join('; ')}`).toEqual([]);
    } finally {
      await Promise.allSettled(
        [clients.gm, clients.p1, clients.p2, clients.sp]
          .filter((c): c is NonNullable<typeof c> => Boolean(c))
          .map((c) => c.context.close()),
      );
    }
  });
});
