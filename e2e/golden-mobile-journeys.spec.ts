/**
 * Golden Mobile Journeys — Phone/Tablet/Desktop AU reference flows (#484).
 * Location: e2e/golden-mobile-journeys.spec.ts
 *
 * Invoked by `npm run test:e2e:golden-mobile` and by mobile/tablet Playwright projects.
 * #378 may call the same npm script as its Adaptive/Mobile dependency gate.
 */
import { test, expect, type Page, type Route } from '@playwright/test';
import { ensureLoggedIn, dashboardReadyLocator } from './helpers/auth';
import {
  expectAccessiblePrimaryControls,
  expectMinTouchTargets,
  expectNoHorizontalOverflow,
} from './helpers/adaptive-ui-quality';

const USER_ID = '00000000-0000-4000-8000-000000000001';

/** Valid public-id alphabet bodies (no I/O/0/1). */
const SAGA_PUBLIC_ID = 'SA-K7M4Q';
const SESSION_PUBLIC_ID = 'SE-K7M4Q';
const CHARACTER_PUBLIC_ID = 'CH-K7M4Q';

const MOCK_CHARACTER = {
  id: 'char-golden-1',
  public_id: CHARACTER_PUBLIC_ID,
  owner_user_id: USER_ID,
  name: 'Kara Sturmklinge',
  description: null,
  class: 'Wanderer',
  race: 'Mensch',
  ruleset_key: 'sagatree-core',
  level: 1,
  portrait_url: null,
  sheet_status: 'ready',
  created_at: '2026-08-28T10:00:00.000Z',
  updated_at: '2026-08-28T10:00:00.000Z',
};

function json(route: Route, value: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(value),
  });
}

async function stubCharacters(page: Page) {
  await page.route('**/rest/v1/characters*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await json(route, [MOCK_CHARACTER]);
  });
}

function minTouchPx(projectName: string) {
  return projectName === 'chromium' ? 32 : 44;
}

test.describe('Golden Mobile Journeys (#484)', () => {
  test('login-dashboard: unauthenticated login surface AU', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await expect(page.locator('[data-au-surface="login"]')).toBeVisible({ timeout: 15_000 });
    await expectNoHorizontalOverflow(page);
    const loginTab = page.getByRole('tab', { name: 'Login' });
    const loginButton = page.getByRole('button', { name: 'Einloggen' });
    await expect(loginTab).toBeVisible();
    await expectMinTouchTargets([loginTab, loginButton], minTouchPx(testInfo.project.name));
  });

  test('login-dashboard: authenticated dashboard AU', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await ensureLoggedIn(page);
    await expect(page.locator('[data-au-surface="dashboard"]')).toBeVisible({ timeout: 15_000 });
    await expect(dashboardReadyLocator(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectMinTouchTargets(
      [page.getByRole('button', { name: 'Bibliothek' }).first()],
      minTouchPx(testInfo.project.name),
    );
  });

  test('dashboard-character: create entry is touch-reachable', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await stubCharacters(page);
    await ensureLoggedIn(page);
    await expect(page.locator('[data-au-surface="dashboard"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const createCard = page.locator('[data-dashboard-character-create]');
    await expect(createCard).toBeVisible();
    await expectMinTouchTargets([createCard], minTouchPx(testInfo.project.name));
    await createCard.click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  });

  test('session-join-assignment: adaptive join + character pick', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await stubCharacters(page);
    await ensureLoggedIn(page);
    await page.goto(`/session-join?intent=join&saga=${SAGA_PUBLIC_ID}`);
    await expect(page.locator('[data-au-surface="session-join"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-character-assignment="v1"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-join-with-character]')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const joinTab = page.getByRole('tab', { name: /Session beitreten|Beitreten/i });
    const joinButton = page.locator('[data-join-with-character]');
    await expectMinTouchTargets([joinTab, joinButton], minTouchPx(testInfo.project.name));
    await expectAccessiblePrimaryControls(page);
  });

  test('session-lobby-preflight: lobby AU + explicit media probes', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await ensureLoggedIn(page);
    await page.goto(`/sagas/${SAGA_PUBLIC_ID}/sessions/${SESSION_PUBLIC_ID}/lobby`);
    await expect(page.locator('[data-au-surface="session-lobby"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-session-lobby="v1"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const leave = page.getByRole('button', { name: 'Verlassen' });
    await expect(leave).toBeVisible();
    await expectMinTouchTargets([leave], minTouchPx(testInfo.project.name));
    await expect(page.locator('[data-session-lobby-probe-camera]')).toBeVisible();
    await expect(page.locator('[data-session-lobby-probe-mic]')).toBeVisible();
    await expect(page.locator('[data-session-lobby-probe-liveact]')).toBeVisible();
  });

  test('session-prepare-recap: prepare + recap AU surfaces', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await ensureLoggedIn(page);

    await page.goto(`/sagas/${SAGA_PUBLIC_ID}/sessions/${SESSION_PUBLIC_ID}/prepare`);
    await expect(page.locator('[data-au-surface="session-prepare"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-session-prepare="v1"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const prepareBack = page.getByRole('button', { name: 'Zurück' }).first();
    await expect(prepareBack).toBeVisible();
    await expectMinTouchTargets([prepareBack], minTouchPx(testInfo.project.name));
    await expect(page.locator('[data-session-prepare-primary]')).toBeVisible();

    await page.goto(`/sagas/${SAGA_PUBLIC_ID}/sessions/${SESSION_PUBLIC_ID}/recap`);
    await expect(page.locator('[data-au-surface="session-recap"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('[data-session-recap="v1"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const recapPrimary = page.locator('[data-session-recap-primary]');
    await expect(recapPrimary).toBeVisible();
    await expectMinTouchTargets([recapPrimary], minTouchPx(testInfo.project.name));
    await expect(page.locator('[data-session-recap-highlights]')).toBeVisible();
  });

  test('player-live-private: LiveStage + private tabs playable', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await ensureLoggedIn(page);

    let actualUserId = USER_ID;
    try {
      const authResp = await page.request.get('/api/auth/get-session');
      if (authResp.ok()) {
        const authBody = (await authResp.json()) as { user?: { id?: string } };
        if (typeof authBody?.user?.id === 'string' && authBody.user.id.length > 0) {
          actualUserId = authBody.user.id;
        }
      }
    } catch {
      /* fallback to USER_ID */
    }

    const sessionId = 'sess-golden-1';
    const projectId = 'proj-golden-1';
    const nowIso = '2026-08-28T10:00:00.000Z';
    const mockSessionDto = {
      sessionId,
      projectId,
      publicId: SESSION_PUBLIC_ID,
      joinCode: null,
      status: 'active',
      rulesetKey: 'sagatree-core',
      rulesetDisplayName: 'SagaTree Core',
      sessionNumber: 1,
      name: 'Golden Session',
      createdAt: nowIso,
      startedAt: nowIso,
      endedAt: null,
      gmUserId: 'gm-golden-other',
      players: [
        {
          id: `${sessionId}:${actualUserId}`,
          sessionId,
          userId: actualUserId,
          characterId: MOCK_CHARACTER.id,
          isOnline: true,
          joinedAt: null,
        },
      ],
    };

    await page.route('**/api/v1/library/projects*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await json(route, {
        projects: [
          {
            id: projectId,
            publicId: SAGA_PUBLIC_ID,
            name: 'Golden Saga',
            gmUserId: 'gm-golden-other',
            status: 'active',
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ],
      });
    });

    await page.route(`**/api/v1/projects/${projectId}/members*`, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await json(route, {
        members: [
          {
            id: `pm-${actualUserId}`,
            projectId,
            userId: actualUserId,
            role: 'player',
            active: true,
            joinedAt: nowIso,
          },
        ],
      });
    });

    await page.route('**/api/v1/sessions', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await json(route, { sessions: [mockSessionDto] });
    });

    await page.route(`**/api/v1/sessions/${sessionId}`, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await json(route, { session: mockSessionDto });
    });

    await page.route(`**/api/v1/sessions/${sessionId}/runtime*`, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      if (route.request().url().includes('/stream')) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
        return;
      }
      await json(route, {
        sessionId,
        revision: 1,
        status: 'active',
        roster: [
          {
            userId: actualUserId,
            characterId: MOCK_CHARACTER.id,
            isOnline: true,
            joinedAt: nowIso,
          },
        ],
        gameplay: {
          sceneId: null,
          combatActive: false,
          shared: {},
        },
        updatedAt: nowIso,
      });
    });

    await page.route(`**/api/v1/library/characters/${MOCK_CHARACTER.id}*`, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await json(route, {
        character: {
          id: MOCK_CHARACTER.id,
          publicId: CHARACTER_PUBLIC_ID,
          name: MOCK_CHARACTER.name,
          class: MOCK_CHARACTER.class,
          race: MOCK_CHARACTER.race,
          level: MOCK_CHARACTER.level,
          sheetStatus: 'complete',
          portraitUrl: null,
          sheet: {
            attributes: { body: 2, mind: 2, soul: 2 },
            skills: { perception: 2, athletics: 1 },
          },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    });

    await page.goto(
      `/sagas/${SAGA_PUBLIC_ID}/sessions/${SESSION_PUBLIC_ID}/live/player/${CHARACTER_PUBLIC_ID}`,
    );
    await expect(page.locator('[data-player-live-screen="v2"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-au-surface="player-live"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const playTab = page.locator('[data-player-live-tab="play"]');
    await expect(playTab).toBeVisible();
    await expectMinTouchTargets([playTab], minTouchPx(testInfo.project.name));
    await playTab.click();
    await expect(page.locator('[data-player-panel="v1"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-shared-rolls="v1"]')).toBeVisible();
    await expect(page.locator('[data-live-inventory-slot="v1"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const phoneRail = page.locator('[data-player-live-rail="mobile"]');
    const desktopRail = page.locator('[data-player-live-rail="desktop"]');
    if (testInfo.project.name === 'mobile-chrome') {
      await expect(phoneRail).toBeVisible();
      const dockSwitcher = page.getByRole('button', { name: 'Charakter & Docks' });
      if (await dockSwitcher.isVisible()) {
        await dockSwitcher.click();
        await expectNoHorizontalOverflow(page);
      }
    } else {
      await expect(desktopRail.or(phoneRail).first()).toBeVisible();
    }
  });
});
