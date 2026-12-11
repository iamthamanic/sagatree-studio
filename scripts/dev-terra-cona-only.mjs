#!/usr/bin/env node
/**
 * Archive Dornhain starters + ensure exactly one Terra Cona / Auenwelt saga
 * for the preferred local actor (remote login wins over solo-local).
 * Location: scripts/dev-terra-cona-only.mjs
 *
 * Usage: node --experimental-strip-types scripts/dev-terra-cona-only.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(new URL('..', import.meta.url).pathname);
const dataDir = resolve(root, process.env.SAGATREE_DATA_DIR || '.sagatree-data-lorekeeper');
const fixtureDir = join(root, '.qa/fixtures/auenwelt-v1');

if (!existsSync(join(dataDir, 'host.sqlite'))) {
  console.error(`No host.sqlite in ${dataDir}`);
  process.exit(1);
}
if (!existsSync(fixtureDir)) {
  console.error(`Missing fixture ${fixtureDir}`);
  process.exit(1);
}

const persistenceUrl = pathToFileURL(join(root, 'server/src/persistence/index.ts')).href;
const cmdUrl = pathToFileURL(
  join(root, 'server/src/application/commands/provision_auenwelt_test_saga.ts'),
).href;

const { bootstrapHostPersistence } = await import(persistenceUrl);
const { provision_auenwelt_test_saga } = await import(cmdUrl);

const boot = bootstrapHostPersistence({
  dataDir,
  migrationsDir: join(root, 'server/migrations'),
});
if (!boot.ok) {
  console.error('bootstrap failed', boot);
  process.exit(1);
}

const db = boot.db;
const archivedDornhain = db
  .prepare(
    `UPDATE projects
     SET status = 'archived', updated_at = COALESCE(updated_at, created_at)
     WHERE COALESCE(status, 'active') <> 'archived'
       AND (
         title LIKE 'Dornhain%'
         OR world_id IN (SELECT id FROM worlds WHERE title = 'Dornhain')
       )`,
  )
  .run();
console.log(`archived Dornhain projects: ${archivedDornhain.changes}`);

const ownerSet = new Set();
for (const row of db.prepare(`SELECT owner_user_id AS id FROM worlds`).all()) {
  if (row.id) ownerSet.add(String(row.id));
}
for (const row of db.prepare(`SELECT gm_user_id AS id FROM projects`).all()) {
  if (row.id) ownerSet.add(String(row.id));
}
try {
  const idJson = JSON.parse(readFileSync(join(dataDir, 'host-identity.json'), 'utf8'));
  if (typeof idJson.actorId === 'string') ownerSet.add(idJson.actorId);
} catch {
  /* optional */
}

const owners = [...ownerSet];
const preferredActorId =
  owners.find((id) => !id.startsWith('solo-')) ?? owners.find((id) => id.startsWith('solo-'));

if (!preferredActorId) {
  console.error('No owner/actor id found to provision Terra Cona for');
  process.exit(1);
}

const actor = {
  kind: preferredActorId.startsWith('solo-') ? 'solo-local' : 'remote-account',
  actorId: preferredActorId,
};
const provision = provision_auenwelt_test_saga({ db });
const result = provision(actor, { dryRun: false, fixtureDir });
if (!result.ok) {
  console.error(`provision fail for ${preferredActorId}:`, result.error);
  process.exit(1);
}
console.log(
  `provision ${preferredActorId}: created=${result.value.created} project=${result.value.projectPublicId} world=${result.value.worldPublicId}`,
);

// Linked solo↔remote accounts share Library visibility — keep one Terra Cona only.
const keepPublicId = result.value.projectPublicId;
const archivedDupes = db
  .prepare(
    `UPDATE projects
     SET status = 'archived', updated_at = COALESCE(updated_at, created_at)
     WHERE COALESCE(status, 'active') <> 'archived'
       AND title LIKE 'Terra Cona%'
       AND public_id <> ?`,
  )
  .run(keepPublicId);
console.log(
  `archived duplicate Terra Cona projects: ${archivedDupes.changes} (kept ${keepPublicId})`,
);

const active = db
  .prepare(
    `SELECT title, public_id, status, gm_user_id FROM projects
     WHERE COALESCE(status,'active') <> 'archived'
     ORDER BY created_at`,
  )
  .all();
console.log('active projects:', active);
console.log('done');
