#!/usr/bin/env node
/**
 * lorekeeper-foundation.self-test — migration + store smoke (isolated tmp DB).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const dataDir = mkdtempSync(join(tmpdir(), 'lorekeeper-st-'));
  const dbPath = join(dataDir, 'host.sqlite');
  try {
    const persistenceUrl = pathToFileURL(join(root, 'server/src/persistence/index.ts')).href;
    const storeUrl = pathToFileURL(
      join(root, 'server/src/modules/lorekeeper/internal/lorekeeper-store.ts'),
    ).href;
    const { openHostDatabase, runMigrations } = await import(persistenceUrl);
    const { createLorekeeperStore } = await import(storeUrl);

    const opened = openHostDatabase(dbPath);
    if (!opened.ok) throw new Error(opened.error);
    const migrate = runMigrations({
      db: opened.db,
      dataDir,
      migrationsDir: join(root, 'server/migrations'),
    });
    if (!migrate.ok) throw new Error(migrate.error);

    const store = createLorekeeperStore(opened.db);
    const access = { isGm: true, isMember: true, actorIds: ['actor-1'] };
    const cats = store.listCategories('proj-1', access, 'actor-1');
    if (cats.length < 10) throw new Error(`expected default categories, got ${cats.length}`);
    const article = store.createArticle('proj-1', 'actor-1', {
      title: 'König Arven',
      bodyMarkdown: 'Siehe [[König Arven]] und mehr.',
      categoryId: cats[0].id,
    });
    store.createArticle('proj-1', 'actor-1', {
      title: 'Dynastie',
      bodyMarkdown: 'Verbunden mit [[König Arven]].',
    });
    const backlinks = store.listBacklinks(article.id, 'proj-1', access);
    if (backlinks.length < 1) throw new Error('expected backlink from Dynastie');
    const rel = store.createRelationship('proj-1', 'actor-1', {
      sourceKind: 'lore_article',
      sourceId: article.id,
      targetKind: 'lore_article',
      targetId: backlinks[0].sourceArticleId,
      relationType: 'belongs_to',
    });
    if (!rel.id) throw new Error('relationship missing');
    const quest = store.createQuest('proj-1', 'actor-1', {
      title: 'Testquest',
      objectives: [{ id: 'o1', description: 'Ziel', completed: false }],
    });
    if (quest.status !== 'draft') throw new Error('quest status');
    console.log('lorekeeper-foundation.self-test: PASS');
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
