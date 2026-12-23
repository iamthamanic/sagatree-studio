/**
 * Reusable real-host multi-user Playtable E2E fixture (MP-U02..MP-Q01).
 * Location: e2e/helpers/mp-playtable-fixture.ts
 *
 * Uses strictly documented Better Auth + Host HTTP endpoints (no DB hacks, no mocks).
 */
import type { Browser, BrowserContext, Page } from '@playwright/test';

export interface PlaytableAccountFixture {
  readonly email: string;
  readonly password: string;
  readonly name: string;
  readonly cookie: string;
  readonly userId: string;
}

export interface PlaytableCharacterFixture {
  readonly id: string;
  readonly publicId: string;
  readonly name: string;
}

export interface PlaytableSessionFixture {
  readonly projectId: string;
  readonly sagaPublicId: string;
  readonly sessionId: string;
  readonly sessionPublicId: string;
  readonly joinCode: string;
  readonly gm: PlaytableAccountFixture;
  readonly player1: PlaytableAccountFixture;
  readonly player2: PlaytableAccountFixture;
  readonly spectator: PlaytableAccountFixture;
  readonly pc1: PlaytableCharacterFixture;
  readonly pc2: PlaytableCharacterFixture;
}

function extractCookieHeader(headers: Headers): string {
  const raw = headers.getSetCookie?.() ?? [];
  if (raw.length > 0) return raw.map((c) => c.split(';')[0]).join('; ');
  const single = headers.get('set-cookie');
  if (!single) return '';
  return single
    .split(',')
    .map((part) => part.trim().split(';')[0])
    .join('; ');
}

export async function hostJson<T = Record<string, unknown>>(
  baseURL: string,
  path: string,
  options: {
    readonly method?: string;
    readonly cookie?: string;
    readonly body?: unknown;
  } = {},
): Promise<{ readonly status: number; readonly json: T; readonly cookie: string; readonly rawText: string }> {
  const headers: Record<string, string> = {
    Origin: baseURL,
  };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${baseURL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const rawText = await res.text();
  let json = {} as T;
  try {
    json = (rawText ? JSON.parse(rawText) : {}) as T;
  } catch {
    json = {} as T;
  }
  return {
    status: res.status,
    json,
    cookie: extractCookieHeader(res.headers),
    rawText,
  };
}

export async function createSignedInAccount(
  baseURL: string,
  tag: string,
  name: string,
): Promise<PlaytableAccountFixture> {
  const email = `${tag}@sagatree.local`;
  const password = 'TestPassword123!';
  let auth = await hostJson<{ user?: { id?: string } }>(baseURL, '/api/auth/sign-up/email', {
    method: 'POST',
    body: { email, password, name },
  });
  if (auth.status >= 400 || !auth.cookie) {
    auth = await hostJson<{ user?: { id?: string } }>(baseURL, '/api/auth/sign-in/email', {
      method: 'POST',
      body: { email, password },
    });
  }
  if (auth.status >= 400 || !auth.cookie) {
    throw new Error(`Account auth failed for ${email}: ${auth.status} ${auth.rawText}`);
  }
  const userId = auth.json.user?.id ?? '';
  if (!userId) {
    const me = await hostJson<{ user?: { id?: string } }>(baseURL, '/api/auth/get-session', {
      cookie: auth.cookie,
    });
    const resolvedId = me.json.user?.id ?? '';
    if (!resolvedId) {
      throw new Error(`Could not resolve userId for ${email}`);
    }
    return { email, password, name, cookie: auth.cookie, userId: resolvedId };
  }
  return { email, password, name, cookie: auth.cookie, userId };
}

export async function createCompletePc(
  baseURL: string,
  account: PlaytableAccountFixture,
  name: string,
): Promise<PlaytableCharacterFixture> {
  const res = await hostJson<{
    character?: { id?: string; public_id?: string; publicId?: string; name?: string };
  }>(baseURL, '/api/v1/library/characters', {
    method: 'POST',
    cookie: account.cookie,
    body: {
      name,
      class: 'Krieger',
      race: 'Mensch',
      level: 3,
      sheet_status: 'complete',
      sheet: {
        ruleset_key: 'sagatree-core',
        class: 'Krieger',
        race: 'Mensch',
        classLabel: 'Krieger',
        raceLabel: 'Mensch',
        attributes: {
          strength: 3,
          dexterity: 2,
          endurance: 2,
          mind: 1,
          perception: 2,
          charisma: 1,
        },
        skills: {
          athletics: 2,
          perception: 1,
          melee: 2,
          persuasion: 1,
        },
        // Include both keys: host validator checks `sagatree_profile` while FE reads `sagatreeProfile`.
        sagatree_profile: {
          drive: 3,
          momentum: 0,
        },
        sagatreeProfile: {
          drive: 3,
          momentum: 0,
          freeSkillRanks: {
            athletics: 2,
            perception: 1,
            melee: 2,
            persuasion: 1,
          },
          background: {
            backgroundSkillPoints: {},
            skillPool: [],
          },
          skillAdvances: [],
          specializations: [],
        },
      },
    },
  });
  if (res.status >= 400 || !res.json.character?.id) {
    throw new Error(`Create PC failed for ${name}: ${res.status} ${res.rawText}`);
  }
  const c = res.json.character;
  return {
    id: c.id ?? '',
    publicId: c.public_id ?? c.publicId ?? '',
    name: c.name ?? name,
  };
}

export async function seedPlaytableSession(
  baseURL: string,
  prefix: string,
): Promise<PlaytableSessionFixture> {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const gm = await createSignedInAccount(baseURL, `${prefix}-gm-${suffix}`, 'GM Test');
  const player1 = await createSignedInAccount(baseURL, `${prefix}-p1-${suffix}`, 'Spieler Eins');
  const player2 = await createSignedInAccount(baseURL, `${prefix}-p2-${suffix}`, 'Spieler Zwei');
  const spectator = await createSignedInAccount(baseURL, `${prefix}-sp-${suffix}`, 'Zuschauer');

  const projRes = await hostJson<{
    project?: { id?: string; publicId?: string; public_id?: string };
  }>(baseURL, '/api/v1/projects', {
    method: 'POST',
    cookie: gm.cookie,
    body: { name: `Playtable ${prefix} ${suffix}` },
  });
  if (projRes.status >= 400 || !projRes.json.project?.id) {
    throw new Error(`Create project failed: ${projRes.status} ${projRes.rawText}`);
  }
  const projectId = projRes.json.project.id;
  const sagaPublicId = projRes.json.project.publicId ?? projRes.json.project.public_id ?? '';

  const sessRes = await hostJson<{
    session?: {
      id?: string;
      sessionId?: string;
      publicId?: string;
      public_id?: string;
      joinCode?: string;
      join_code?: string;
    };
  }>(baseURL, '/api/v1/sessions', {
    method: 'POST',
    cookie: gm.cookie,
    body: {
      projectId,
      name: `Session ${prefix}`,
      rulesetKey: 'sagatree-core',
    },
  });
  const sessionId = sessRes.json.session?.sessionId ?? sessRes.json.session?.id ?? '';
  if (sessRes.status >= 400 || !sessionId) {
    throw new Error(`Create session failed: ${sessRes.status} ${sessRes.rawText}`);
  }
  const sessionPublicId =
    sessRes.json.session?.publicId ?? sessRes.json.session?.public_id ?? '';
  const joinCode = sessRes.json.session?.joinCode ?? sessRes.json.session?.join_code ?? '';
  if (!joinCode || !sagaPublicId || !sessionPublicId) {
    throw new Error(`Missing publicIds/joinCode: ${JSON.stringify(sessRes.json.session)}`);
  }

  const pc1 = await createCompletePc(baseURL, player1, 'Arin');
  const pc2 = await createCompletePc(baseURL, player2, 'Bera');

  for (const [acct, pc] of [
    [player1, pc1],
    [player2, pc2],
  ] as const) {
    const joinRes = await hostJson(baseURL, '/api/v1/sessions/join', {
      method: 'POST',
      cookie: acct.cookie,
      body: { code: joinCode, characterId: pc.id },
    });
    if (joinRes.status >= 400) {
      throw new Error(`Join failed for ${acct.email}: ${joinRes.status} ${joinRes.rawText}`);
    }
  }

  // Spectator joins session with no character bound (read-only viewer role).
  const specJoin = await hostJson(baseURL, '/api/v1/sessions/join', {
    method: 'POST',
    cookie: spectator.cookie,
    body: { code: joinCode, characterId: null },
  });
  if (specJoin.status >= 400) {
    throw new Error(`Spectator join failed: ${specJoin.status} ${specJoin.rawText}`);
  }

  // Activate session so live rolls/commands are accepted.
  const startRes = await hostJson(baseURL, `/api/v1/sessions/${sessionId}/status`, {
    method: 'POST',
    cookie: gm.cookie,
    body: { status: 'active' },
  });
  if (startRes.status >= 400) {
    throw new Error(`Activate session failed: ${startRes.status} ${startRes.rawText}`);
  }

  return {
    projectId,
    sagaPublicId,
    sessionId,
    sessionPublicId,
    joinCode,
    gm,
    player1,
    player2,
    spectator,
    pc1,
    pc2,
  };
}

export async function openSignedInContext(
  browser: Browser,
  baseURL: string,
  account: PlaytableAccountFixture,
  viewport = { width: 1440, height: 900 },
): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const signIn = await page.request.post(`${baseURL}/api/auth/sign-in/email`, {
    headers: { Origin: baseURL },
    data: { email: account.email, password: account.password },
  });
  if (!signIn.ok()) {
    throw new Error(`Browser context sign-in failed for ${account.email}: ${signIn.status()}`);
  }
  return { context, page };
}
