#!/usr/bin/env node
/**
 * Seed Terra Cona (SA-KD3K3) as a fleshed-out saga demo:
 * ~50 wiki articles, relationships, chronicle, 3 boards, 3 completed sessions + storygraph.
 *
 * Usage: node scripts/seed-terra-cona-full-saga.mjs
 * Requires local host on :8788 and admin@sagatree.local / 1234
 */
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SEED_TAG,
  buildArticles,
  RELATIONSHIPS,
  CHRONICLE,
  SESSIONS,
  BOARDS,
  ARTICLE_BODIES,
} from './data/terra-cona-saga/content.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.SAGATREE_HOST || 'http://127.0.0.1:8788';
const ORIGIN = process.env.SAGATREE_ORIGIN || 'http://localhost:3014';
const SAGA = process.env.SAGATREE_SAGA || 'SA-KD3K3';
const PROJECT_ID = process.env.SAGATREE_PROJECT_ID || 'aw-155426efe6535fd4';
const EMAIL = process.env.SAGATREE_SEED_EMAIL || 'admin@sagatree.local';
const PASSWORD = process.env.SAGATREE_SEED_PASSWORD || '1234';
const DATA_DIR =
  process.env.SAGATREE_DATA_DIR || path.join(ROOT, '.sagatree-data-lorekeeper');

const cookieJar = new Map();

function storeCookies(res) {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const list = raw.length ? raw : [res.headers.get('set-cookie')].filter(Boolean);
  for (const line of list) {
    const part = String(line).split(';')[0];
    const eq = part.indexOf('=');
    if (eq > 0) cookieJar.set(part.slice(0, eq), part.slice(eq + 1));
  }
}

function cookieHeader() {
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function api(pathname, method = 'GET', body) {
  const res = await fetch(`${HOST}${pathname}`, {
    method,
    headers: {
      Accept: 'application/json',
      Origin: ORIGIN,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookieJar.size ? { Cookie: cookieHeader() } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  storeCookies(res);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`${method} ${pathname} → ${res.status} ${JSON.stringify(data)}`);
  }
  return data;
}

async function main() {
  console.log(`Seeding ${SAGA} via ${HOST} …`);

  await api('/api/auth/sign-in/email', 'POST', { email: EMAIL, password: PASSWORD });
  const boot = await api(`/api/v1/sagas/${SAGA}/lorekeeper/bootstrap`);
  const catBySlug = Object.fromEntries((boot.categories || []).map((c) => [c.slug, c.id]));

  const existing = await api(`/api/v1/sagas/${SAGA}/lorekeeper/articles`);
  const byTitle = new Map((existing.items || []).map((a) => [a.title, a]));

  const articles = buildArticles();
  console.log(`Articles in pack: ${articles.length}`);

  const idByTitle = new Map();
  for (const art of articles) {
    const categoryId = catBySlug[art.category] || null;
    const payload = {
      title: art.title,
      summary: art.summary || '',
      bodyMarkdown: art.body,
      categoryId,
      tags: art.tags,
      status: 'canon',
      visibility: 'party',
      properties: { seed: SEED_TAG },
    };
    const prev = byTitle.get(art.title);
    let item;
    if (prev) {
      item = (await api(`/api/v1/sagas/${SAGA}/lorekeeper/articles/${prev.id}`, 'PATCH', payload)).item;
      console.log(`  update ${art.title}`);
    } else {
      item = (await api(`/api/v1/sagas/${SAGA}/lorekeeper/articles`, 'POST', payload)).item;
      console.log(`  create ${art.title}`);
    }
    idByTitle.set(art.title, item.id);
    byTitle.set(art.title, item);
  }

  // Relationships (skip duplicates by scanning existing)
  const relData = await api(`/api/v1/sagas/${SAGA}/lorekeeper/relationships`);
  const relKeys = new Set(
    (relData.items || []).map(
      (r) => `${r.sourceKind}:${r.sourceId}|${r.relationType}|${r.targetKind}:${r.targetId}`,
    ),
  );
  let relCreated = 0;
  for (const [srcTitle, type, tgtTitle] of RELATIONSHIPS) {
    const sid = idByTitle.get(srcTitle) || byTitle.get(srcTitle)?.id;
    const tid = idByTitle.get(tgtTitle) || byTitle.get(tgtTitle)?.id;
    if (!sid || !tid) {
      console.warn(`  skip rel missing titles: ${srcTitle} → ${tgtTitle}`);
      continue;
    }
    const key = `lore_article:${sid}|${type}|lore_article:${tid}`;
    if (relKeys.has(key)) continue;
    await api(`/api/v1/sagas/${SAGA}/lorekeeper/relationships`, 'POST', {
      sourceKind: 'lore_article',
      sourceId: sid,
      targetKind: 'lore_article',
      targetId: tid,
      relationType: type,
      symmetric: ['sibling_of', 'spouse_of', 'friend_of', 'ally_of'].includes(type),
    });
    relKeys.add(key);
    relCreated += 1;
  }
  console.log(`Relationships created: ${relCreated}`);

  // Chronicle
  const chron = await api(`/api/v1/sagas/${SAGA}/lorekeeper/calendars`);
  let calendar = (chron.calendars || []).find((c) => c.name === CHRONICLE.calendar.name);
  if (!calendar) {
    calendar = (
      await api(`/api/v1/sagas/${SAGA}/lorekeeper/calendars`, 'POST', CHRONICLE.calendar)
    ).item;
    console.log('Calendar created');
  }
  const ages = [...(chron.ages || [])];
  for (const ageDef of CHRONICLE.ages) {
    if (ages.some((a) => a.name === ageDef.name)) continue;
    const age = (
      await api(`/api/v1/sagas/${SAGA}/lorekeeper/ages`, 'POST', {
        calendarId: calendar.id,
        ...ageDef,
      })
    ).item;
    ages.push(age);
    console.log(`  age ${ageDef.name}`);
  }
  // refresh ages after create
  const chron2 = await api(`/api/v1/sagas/${SAGA}/lorekeeper/calendars`);
  const agesFresh = chron2.ages || ages;
  const ageByName = Object.fromEntries(agesFresh.map((a) => [a.name, a.id]));

  const existingEvents = chron2.events || chron.events || [];
  const eventTitles = new Set(existingEvents.map((e) => e.title));

  for (const ev of CHRONICLE.historyEvents) {
    if (eventTitles.has(ev.title)) continue;
    const ageName = CHRONICLE.ages[ev.age]?.name;
    await api(`/api/v1/sagas/${SAGA}/lorekeeper/events`, 'POST', {
      title: ev.title,
      description: ev.description,
      startSortKey: `${String(ev.year).padStart(8, '0')}-001-001`,
      startDisplay: `Jahr ${ev.year}`,
      calendarId: calendar.id,
      ageId: ageByName[ageName] || agesFresh[0]?.id || null,
      eventType: 'history',
      tags: [SEED_TAG],
    });
    eventTitles.add(ev.title);
    console.log(`  history ${ev.title}`);
  }

  // Sessions + storygraph
  const sessionIds = [];
  for (const sess of SESSIONS) {
    const created = await api('/api/v1/sessions', 'POST', {
      projectId: PROJECT_ID,
      name: sess.name,
    });
    const session = created.session;
    if (!session?.sessionId) throw new Error('session create failed');
    // advance to completed (scheduled → active → completed)
    for (const st of ['active', 'completed']) {
      try {
        await api(`/api/v1/sessions/${session.sessionId}/status`, 'POST', { status: st });
      } catch (err) {
        console.warn(`  status ${st}: ${err.message}`);
      }
    }
    try {
      await api(`/api/v1/sessions/${session.sessionId}/recap`, 'PUT', {
        summaryText: sess.recap,
        status: 'approved',
      });
    } catch (err) {
      console.warn(`  recap: ${err.message}`);
    }
    sessionIds.push(session.sessionId);
    console.log(`Session ${session.sessionNumber ?? '?'} ${sess.name} → ${session.sessionId}`);
  }

  for (let i = 0; i < CHRONICLE.storyEvents.length; i++) {
    const ev = CHRONICLE.storyEvents[i];
    if (eventTitles.has(ev.title)) continue;
    await api(`/api/v1/sagas/${SAGA}/lorekeeper/events`, 'POST', {
      title: ev.title,
      description: ev.description,
      transcriptMarkdown: ev.transcriptMarkdown || '',
      storyChunks: ev.storyChunks || [],
      storyRoster: ev.storyRoster || [],
      startSortKey: `${String(842).padStart(8, '0')}-900-${String(i + 1).padStart(3, '0')}`,
      startDisplay: `Session ${ev.session}`,
      calendarId: calendar.id,
      ageId: ageByName['Drittes Zeitalter'] || agesFresh[agesFresh.length - 1]?.id || null,
      eventType: 'session',
      sourceSessionId: sessionIds[i] || null,
      tags: [SEED_TAG, `session-${ev.session}`],
    });
    eventTitles.add(ev.title);
    console.log(`  story ${ev.title}`);
  }

  // Patch existing story events with transcripts + deepen selected wiki articles
  const chron3 = await api(`/api/v1/sagas/${SAGA}/lorekeeper/calendars`);
  for (const ev of CHRONICLE.storyEvents) {
    const existing = (chron3.events || []).find((e) => e.title === ev.title);
    if (!existing) continue;
    await api(`/api/v1/sagas/${SAGA}/lorekeeper/events/${existing.id}`, 'PATCH', {
      description: ev.description,
      transcriptMarkdown: ev.transcriptMarkdown || '',
      storyChunks: ev.storyChunks || [],
      storyRoster: ev.storyRoster || [],
    });
    console.log(`  patched transcript+chunks ${ev.title}`);
  }

  const arts = await api(`/api/v1/sagas/${SAGA}/lorekeeper/articles`);
  for (const item of arts.items || []) {
    const body = ARTICLE_BODIES[item.title];
    if (!body) continue;
    await api(`/api/v1/sagas/${SAGA}/lorekeeper/articles/${item.id}`, 'PATCH', {
      bodyMarkdown: body,
      summary: item.summary || undefined,
    });
    console.log(`  deepened article ${item.title}`);
  }

  // Boards — rename junk, create/refresh seed boards
  const boardsRes = await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas`);
  const boards = boardsRes.items || [];
  for (const b of boards) {
    if (b.title === 'lol' || b.title === 'Board 2') {
      await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas/${b.id}`, 'PATCH', {
        title: `Archiv · ${b.title}`,
      });
    }
  }

  // SQL cleanup of archived junk boards for a clean 3-board UX
  try {
    const dbPath = path.join(DATA_DIR, 'host.sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec('BEGIN');
    const junk = db
      .prepare(
        `SELECT id FROM lore_canvas_boards WHERE project_id = ? AND (title LIKE 'Archiv ·%' OR title IN ('lol','Board 2'))`,
      )
      .all(PROJECT_ID);
    for (const row of junk) {
      db.prepare(`DELETE FROM lore_canvas_edges WHERE board_id = ?`).run(row.id);
      db.prepare(`DELETE FROM lore_canvas_nodes WHERE board_id = ?`).run(row.id);
      db.prepare(`DELETE FROM lore_canvas_boards WHERE id = ?`).run(row.id);
    }
    db.exec('COMMIT');
    db.close();
    console.log(`Junk boards removed: ${junk.length}`);
  } catch (err) {
    console.warn(`SQLite junk cleanup skipped: ${err.message}`);
  }

  const boardsAfter = (await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas`)).items || [];
  for (const boardDef of BOARDS) {
    let board = boardsAfter.find((b) => b.title === boardDef.title);
    if (!board) {
      board = (
        await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas`, 'POST', {
          title: boardDef.title,
          visibility: 'party',
        })
      ).item;
      console.log(`Board ${boardDef.title}`);
    }
    const detail = await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas/${board.id}`);
    if ((detail.nodes || []).length > 0) {
      console.log(`  board ${boardDef.title} already has nodes — skip`);
      continue;
    }
    const nodeIds = [];
    for (const n of boardDef.nodes) {
      const node = (
        await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas/${board.id}/nodes`, 'POST', {
          kind: n.kind || 'note',
          x: n.x,
          y: n.y,
          title: n.title,
          body: n.body || '',
          width: 200,
          height: 100,
        })
      ).item;
      nodeIds.push(node.id);
    }
    for (const [from, to, label] of boardDef.edges || []) {
      await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas/${board.id}/edges`, 'POST', {
        fromNodeId: nodeIds[from],
        toNodeId: nodeIds[to],
        label: label || '',
      });
    }
  }

  // Counts
  const finalArts = await api(`/api/v1/sagas/${SAGA}/lorekeeper/articles`);
  const finalRels = await api(`/api/v1/sagas/${SAGA}/lorekeeper/relationships`);
  const finalChron = await api(`/api/v1/sagas/${SAGA}/lorekeeper/calendars`);
  const finalBoards = await api(`/api/v1/sagas/${SAGA}/lorekeeper/canvas`);
  const hist = (finalChron.events || []).filter((e) => !['story', 'session', 'played', 'campaign'].includes((e.eventType || '').toLowerCase()));
  const story = (finalChron.events || []).filter((e) => ['story', 'session', 'played', 'campaign'].includes((e.eventType || '').toLowerCase()));

  console.log('\n=== DONE ===');
  console.log(`articles: ${finalArts.items?.length}`);
  console.log(`relationships: ${finalRels.items?.length}`);
  console.log(`ages: ${finalChron.ages?.length}`);
  console.log(`history events: ${hist.length}`);
  console.log(`story events: ${story.length}`);
  console.log(`boards: ${finalBoards.items?.length}`);
  console.log(`sessions seeded this run: ${sessionIds.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
